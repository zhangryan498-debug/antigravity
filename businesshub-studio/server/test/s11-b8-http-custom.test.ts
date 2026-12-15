import { OUTBOUND_MAX_BYTES, OutboundRequestError } from "../src/modules/outbound.js";
import { AiSettingsError } from "../src/modules/ai/settings.js";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";
import { setupCustomFixture } from "./s11-b8-fixture-custom.test.js";

it.each([
  { provider: "mock" },
  { baseUrl: "https://unexpected.invalid" },
  { apiKey: "unexpected-key" },
  { unexpected: true },
])("rejects custom batch selection with forbidden field %j before sending", async (extra) => {
  const repo = new SqliteRepository();
  const wire = outboundFixture();
  const fetchImpl = vi.fn(async () => { throw new Error("Unexpected external fetch"); });
  const fixture = await setupCustomFixture(repo);
  const server = createBusinessHubServer({ repo, aiCredentialKeys: fixture.keys, outboundClient: wire.client, fetchImpl });
  try {
    const token = await repo.createSession(fixture.userId, fixture.tenantId);
    const before = await repo.listSuggestions(fixture.tenantId, 50);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const response = await fetch(`${root}/api/v1/tenants/${fixture.tenantId}/suggestions/batch-generate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify({ ...fixture.ref, model: "fixture", fields: ["description"], maxProducts: 1, ...extra }),
    });
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "VALIDATION_FAILED" } });
    expect(await repo.listSuggestions(fixture.tenantId, 50)).toEqual(before);
    expect(wire.lookup).not.toHaveBeenCalled();
    expect(wire.calls).toHaveLength(0);
    expect(fetchImpl).not.toHaveBeenCalled();
  } finally {
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    await repo.close();
  }
});

const scenarios = [
  ["usage", "completed", 200, 3], ["timeout", "halted", 504, 1], ["adopt", "completed", 200, 3], ["pin", "paused", 409, 1], ["consent", "paused", 403, 1],
  ["revoke", "halted", 409, 1], ["rotate", "halted", 409, 1], ["recipient", "halted", 409, 1],
  ["membership and edit", "halted", 403, 1], ["denial", "halted", 422, 1],
  ["oversize", "halted", 413, 1], ["failure", "halted", 502, 2],
] as const;

it.each(scenarios)("persists completed suggestions across %s", async (scenario, state, status, sends) => {
  const repo = new SqliteRepository();
  const f = await setupCustomFixture(repo);
  const chunks = [Buffer.from(JSON.stringify({ model: "returned-" + "x".repeat(270), choices: [{ message: { content: '{"content":"Copy"}' } }],
    usage: { prompt_tokens: 1, completion_tokens: 2 } }))];
  const wire = outboundFixture({ chunks });
  const server = createBusinessHubServer({ repo, aiCredentialKeys: f.keys, outboundClient: wire.client });
  try {
    const ref = { ...f.ref };
    const config = { kind: "edit", name: "Fixture", protocol: "openai-compatible", baseUrl: "https://gateway.example/v1",
      defaultModelId: "fixture" } as const;
    const updated = await f.call({ ...config, ...ref });
    ref.revision = Number(updated.revision);
    await f.call({ kind: "price", ...ref, model: "fixture", input: 1, output: 2 });
    const ws = await repo.getWorkspace(f.tenantId);
    ws.state.products = ws.state.products.slice(0, 3).map((p, i) => ({ ...p, description: "",
      name: scenario === "oversize" && i === 1 ? "x".repeat(OUTBOUND_MAX_BYTES) : p.name }));
    vi.spyOn(repo, "getWorkspace").mockResolvedValue(ws);
    const customAi = repo.customAi.bind(repo);
    let saved = 0;
    const actions = vi.spyOn(repo, "customAi").mockImplementation(async (input, keys) => {
      const result = await customAi(input, keys);
      if (saved && scenario === "consent" && input.action.kind === "settings") return { ...result, consentCategories: [] };
      return result;
    });
    const persist = repo.createSuggestion.bind(repo);
    vi.spyOn(repo, "createSuggestion").mockImplementation(async (...args) => {
      const suggestion = await persist(...args);
      saved++;
      if (scenario === "usage") chunks[0] = Buffer.from(JSON.stringify({ model: "fixture",
        choices: [{ message: { content: '{"content":"Copy"}' } }],
        ...(saved === 2 && { usage: { prompt_tokens: -1 } }),
      }));
      if (saved === 1) {
        if (scenario === "timeout") wire.lookup.mockImplementationOnce(async () => {
          throw new OutboundRequestError("PROVIDER_TIMEOUT", 504, "Timed out");
        });
        if (scenario === "adopt" || scenario === "pin") await f.call({ ...config, ...ref, name: "Renamed" });
        if (scenario === "revoke") await f.call({ kind: "revoke", ...ref });
        if (scenario === "rotate" || scenario === "recipient") await f.call({ ...config, ...ref, apiKey: randomUUID(),
          ...(scenario === "recipient" && { baseUrl: "https://other.invalid" }) });
        if (scenario === "membership and edit") {
          await f.call({ kind: "beginEdit", ...ref });
          await repo.removeMembership(f.tenantId, f.userId);
        }
        if (scenario === "denial") wire.lookup.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
        if (scenario === "failure") chunks[0] = Buffer.from("{}");
      }
      return suggestion;
    });
    const token = await repo.createSession(f.userId, f.tenantId);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const response = await fetch(`${root}/api/v1/tenants/${f.tenantId}/suggestions/batch-generate`, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...ref, ...(scenario !== "adopt" && { model: "fixture" }), fields: ["description"], maxProducts: 3 }),
    });
    const body = await response.json();
    expect(response.status, JSON.stringify(body)).toBe(status);
    const completed = state === "completed" ? 3 : 1;
    expect(body).toMatchObject({ state, createdCount: completed });
    expect(await repo.listSuggestions(f.tenantId, 50)).toHaveLength(completed);
    expect(wire.calls).toHaveLength(sends);
    expect(actions.mock.calls.filter(([{ action }]) => ["pin", "clearPin"].includes(action.kind))).toHaveLength(1);
    if (scenario === "membership and edit") expect(body.causes).toEqual(["membership_removed", "non_halting_edit"]);
    if (scenario === "membership and edit") expect(body.suggestions).toBeUndefined();
    else {
      expect(body.suggestions).toHaveLength(completed);
      expect(body.suggestions[0].custom).toMatchObject({ identityStatus: "unverified_model_identity",
        requestedModel: "fixture", returnedModel: ("returned-" + "x".repeat(270)).slice(0, 256) });
    }
    if (scenario === "failure") expect(body.error).toMatchObject({ code: "PROVIDER_IDENTITY_INVALID", retryable: false });
    if (scenario === "timeout") expect(body.error).toMatchObject({ code: "PROVIDER_TIMEOUT", retryable: true });
    if (scenario === "usage") {
      expect(body.suggestions[1].custom).toMatchObject({ identityStatus: "verified", usageReturned: false, spendCalculated: false });
      expect(body.suggestions[2].custom).toMatchObject({ usageStatus: "malformed_usage", spendCalculated: false });
      expect(body.suggestions.map((s: {cost: {estimatedUsdMicros: number}}) => s.cost.estimatedUsdMicros)).toEqual([5, 0, 0]);
    }
    if (scenario === "oversize") expect(body.error.code).toBe("PROVIDER_BODY_TOO_LARGE");
    if (scenario === "pin") expect(body.error.code).toBe("PIN_REVALIDATION_REQUIRED");
    if (scenario === "consent") expect(body.error.code).toBe("CUSTOM_CONSENT_REQUIRED");
  } finally {
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    await repo.close();
  }
});

it.each([
  ["localhost", 200, ""],
  ["localhost lookup failure", 502, "OUTBOUND_NETWORK_ERROR"],
  ["mixed localhost", 422, "OUTBOUND_DESTINATION_DENIED"],
  ["invalid localhost path", 422, "VALIDATION_FAILED"],
  ["valid", 200, ""],
  ["opted out", 403, "PERMISSION_DENIED"],
  ["foreign", 409, "CONFIG_UNAVAILABLE"],
  ["revoked", 409, "CONFIG_UNAVAILABLE"],
  ["stale", 409, "CONFIG_UNAVAILABLE"],
  ["held", 422, "OUTBOUND_DESTINATION_DENIED"],
  ["consent", 403, "CUSTOM_CONSENT_REQUIRED"],
  ["missing default", 422, "VALIDATION_FAILED"],
  ["static destination", 422, "OUTBOUND_DESTINATION_DENIED"],
  ["item resolution", 503, "LLM_CREDENTIAL_UNAVAILABLE"],
  ["item resolution", 422, "VALIDATION_FAILED"],
  ["item resolution", 422, "CREDENTIAL_REENTRY_REQUIRED"],
] as const)("checks %s before sending (%i %s)", async (scenario, status, code) => {
  const repo = new SqliteRepository();
  const f = await setupCustomFixture(repo);
  const wire = outboundFixture();
  const local = scenario.includes("localhost");
  if (local) wire.lookup.mockResolvedValue([{ address: "127.0.0.1", family: 4 },
    { address: scenario === "mixed localhost" ? "192.0.2.1" : "::1", family: scenario === "mixed localhost" ? 4 : 6 }]);
  if (scenario === "localhost lookup failure") wire.lookup.mockRejectedValue(new Error("DNS unavailable"));
  const server = createBusinessHubServer({ repo, aiCredentialKeys: f.keys, outboundClient: wire.client,
    ...(local && { customTestTransport: { allowCustomLoopback: true, lookup: wire.lookup } }) });
  try {
    let ref = f.ref;
    if (scenario === "foreign") ref = (await setupCustomFixture(repo)).ref;
    if (scenario === "opted out") await f.call({ kind: "policy", enabled: false, timezone: "UTC", ceilingMicros: null });
    if (scenario === "revoked") await f.call({ kind: "revoke", ...ref });
    if (scenario === "stale") ref = { ...ref, revision: ref.revision + 1 };
    if (local || scenario === "held" || scenario === "consent" || scenario === "static destination") {
      const baseUrl = local ? "http://localhost" + (scenario === "invalid localhost path" ? "/a/../b" : "") :
        scenario === "held" ? "https://dashscope.aliyuncs.com" :
        scenario === "consent" ? "https://other.example" : "https://10.0.0.1";
      const created = await f.call({ kind: "create", name: "Other", protocol: "openai-compatible", baseUrl, apiKey: "synthetic" });
      ref = { configRef: String(created.configRef), revision: 1 };
      if (scenario !== "consent") await f.call({ kind: "consent", ...ref, category: "products" });
    }
    const ws = await repo.getWorkspace(f.tenantId);
    ws.state.products = scenario === "item resolution" ? ws.state.products.slice(0, 1).map(p => ({ ...p, description: "" })) : [];
    vi.spyOn(repo, "getWorkspace").mockResolvedValue(ws);
    const call = repo.customAi.bind(repo);
    const actions = vi.spyOn(repo, "customAi").mockImplementation((request, keys) => {
      if (scenario === "item resolution" && request.action.kind === "resolve") throw new AiSettingsError(code);
      return call(request, keys);
    });
    const persist = vi.spyOn(repo, "createSuggestion");
    const token = await repo.createSession(f.userId, f.tenantId);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    const response = await fetch(`http://127.0.0.1:${port}/api/v1/tenants/${f.tenantId}/suggestions/batch-generate`, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...ref, ...(scenario !== "missing default" && { model: "fixture" }), fields: ["description"], maxProducts: 1 }),
    });
    const body = await response.json();
    expect(response.status, JSON.stringify(body)).toBe(status);
    expect(body).toMatchObject(code ? { error: { code } } : { state: "completed", createdCount: 0, skippedCount: 0, suggestions: [] });
    expect(actions.mock.calls.map(([request]) => request.action.kind)).toEqual(
      expect.arrayContaining(["settings"]));
    expect(actions.mock.calls.every(([request]) => ["settings", "resolve"].includes(request.action.kind))).toBe(true);
    expect(persist).not.toHaveBeenCalled();
    if (scenario === "localhost lookup failure") {
      expect(actions.mock.calls.map(([request]) => request.action.kind)).toEqual(["settings", "resolve"]);
      expect(body.error.retryable).toBe(true);
    }
    if (local && scenario !== "invalid localhost path") expect(wire.lookup.mock.calls).toEqual([["localhost"]]);
    else expect(wire.lookup).not.toHaveBeenCalled();
    expect(wire.calls).toHaveLength(0);
  } finally {
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    await repo.close();
  }
});
