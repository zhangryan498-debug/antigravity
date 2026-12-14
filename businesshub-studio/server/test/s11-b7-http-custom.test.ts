import { OutboundRequestError } from "../src/modules/outbound.js";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

it("rejects unauthenticated generation without outbound traffic", async () => {
  const repo = new SqliteRepository();
  const wire = outboundFixture();
  const fetchImpl = vi.fn(async () => { throw new Error("Unexpected external fetch"); });
  const server = createBusinessHubServer({ repo, outboundClient: wire.client, fetchImpl });
  try {
    const { tenant } = await repo.registerUserWithTenant({ email: "b7@fixture.invalid", password: randomUUID(),
      displayName: "Owner", tenantName: "HTTP" });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const response = await fetch(`${root}/api/v1/tenants/${tenant.id}/suggestions/generate`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "mock", target: { kind: "site", field: "headline" } }),
    });
    expect(response.status).toBe(401);
    expect(wire.lookup).not.toHaveBeenCalled();
    expect(wire.calls).toHaveLength(0);
    expect(fetchImpl).not.toHaveBeenCalled();
  } finally {
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    await repo.close();
  }
});

async function authenticated(reply: Record<string, unknown>, local?: { host: string; answers: { address: string; family: number }[]; allow?: boolean }) {
  const repo = new SqliteRepository();
  const keys = { activeVersion: "1", keys: { "1": randomUUID() } };
  const wire = outboundFixture({ chunks: [Buffer.from(JSON.stringify(reply))] });
  const fetchImpl = vi.fn(async () => { throw new Error("Unexpected external fetch"); });
  if (local) wire.lookup.mockResolvedValue(local.answers);
  const server = createBusinessHubServer({ repo, aiCredentialKeys: keys, outboundClient: wire.client, fetchImpl,
    customTestTransport: local && { lookup: wire.lookup, allowCustomLoopback: local.allow,
      httpRequest: wire.request as unknown as typeof import("node:http").request } });
  const { tenant, user } = await repo.registerUserWithTenant({ email: "owner@fixture.invalid", password: randomUUID(), displayName: "Owner", tenantName: "HTTP" });
  const actor = { tenantId: tenant.id, userId: user.id };
  const call = (action: Parameters<typeof repo.customAi>[0]["action"]) => repo.customAi({ ...actor, action }, keys);
  await call({ kind: "policy", enabled: true, ceilingMicros: 5, timezone: "UTC" });
  const config = { name: "Gateway", protocol: "openai-compatible", baseUrl: local ? "http://" + local.host : "https://gateway.example", defaultModelId: "alpha", supportsReasoningEffort: true, apiKey: randomUUID() };
  const ref = { configRef: String((await call({ kind: "create", ...config })).configRef), revision: 1 };
  await call({ kind: "consent", ...ref, category: "site" });
  await call({ kind: "price", ...ref, model: "alpha", input: 1, output: 2 });
  const token = await repo.createSession(user.id, tenant.id);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const send = async (body: Record<string, unknown>, tenantId = tenant.id, bearer = token, idemKey = "") => {
    const response = await fetch(`${root}/api/v1/tenants/${tenantId}/suggestions/generate`, { method: "POST", headers: { "Idempotency-Key": idemKey, Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  const close = async () => { await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }); await repo.close(); };
  return { repo, call, config, ref, wire, fetchImpl, send, close, actor };
}

const target = { kind: "site", field: "headline" };
const content = { choices: [{ message: { content: '{"content":"Copy"}' } }] };

it.each([
  ["alpha", 200, "verified"], ["different", 200, "unverified_model_identity"],
  [undefined, 502, "PROVIDER_IDENTITY_INVALID"], ["", 502, "PROVIDER_IDENTITY_INVALID"],
] as const)("returns identity outcome for %s", async (model, status, outcome) => {
  const f = await authenticated({ ...content, model, usage: { prompt_tokens: 1, completion_tokens: 2 } });
  try {
    const result = await f.send({ target, ...f.ref, model: "alpha" });
    expect(result.status).toBe(status);
    if (status === 502) expect(result.body.error.code).toBe(outcome);
    else {
      expect(result.body).toMatchObject({ suggestion: { generatedBy: "custom:openai-compatible" }, custom: { identityStatus: outcome, usageStatus: "returned", spendCalculated: true } });
      if (model !== "alpha") expect(result.body.custom.identityNotice).toBe("unverified model identity");
    }
    expect(f.wire.calls).toHaveLength(1);
    expect(f.fetchImpl).not.toHaveBeenCalled();
  } finally { await f.close(); }
});

it("replays a mismatch from restricted audit with one provider call", async () => {
  const f = await authenticated({ ...content, model: "different" });
  try {
    const key = randomUUID();
    const send = () => f.send({ target, ...f.ref, model: "alpha" }, undefined, undefined, key);
    const initial = await send();
    const replay = await send();
    for (const response of [initial, replay]) {
      expect(response).toMatchObject({ status: 200, body: { custom: {
        identityStatus: "unverified_model_identity", requestedModel: "alpha", returnedModel: "different",
        usageStatus: "absent", spendCalculated: false,
      } } });
      expect(response.body).not.toHaveProperty("auditRef");
    }
    expect(replay.body.suggestion).toEqual(initial.body.suggestion);
    const cached = await f.repo.getIdempotencyRecord(f.actor.tenantId, key);
    expect(cached?.response).toHaveProperty("auditRef");
    expect(JSON.stringify(cached)).not.toMatch(/alpha|different/);
    expect(JSON.stringify(await f.repo.listSuggestions(f.actor.tenantId, 50))).not.toMatch(/alpha|different/);
    expect(f.wire.calls).toHaveLength(1);
  } finally { await f.close(); }
});

it.each([[undefined, "absent"], [{ prompt_tokens: -1 }, "malformed_usage"]] as const)("reports usage %s", async (usage, status) => {
  const f = await authenticated({ ...content, model: "alpha", usage });
  try {
    const result = await f.send({ target, ...f.ref, model: "alpha" });
    expect(result.status).toBe(200);
    expect(result.body.custom).toMatchObject({ identityStatus: "verified", usageStatus: status, spendCalculated: false });
    if (usage) expect(result.body.custom.usageNotice).toBe("malformed usage");
  } finally { await f.close(); }
});

it("validates inputs and rejects unavailable references without outbound traffic", async () => {
  const f = await authenticated({ ...content, model: "alpha" });
  try {
    for (const body of [{ target, ...f.ref, provider: "mock", model: "alpha" }, { target, ...f.ref, unexpected: true }, { target, ...f.ref, model: "" }]) {
      expect((await f.send(body)).status).toBe(422);
    }
    for (const ref of [{ ...f.ref, configRef: "tampered" }, { ...f.ref, revision: 2 }]) expect((await f.send({ target, ...ref, model: "alpha" })).status).toBeGreaterThanOrEqual(400);
    const other = await f.repo.registerUserWithTenant({ email: "other@fixture.invalid", password: randomUUID(), displayName: "Other", tenantName: "Other" });
    const token = await f.repo.createSession(other.user.id, other.tenant.id);
    expect((await f.send({ target, ...f.ref, model: "alpha" }, other.tenant.id, token)).status).toBeGreaterThanOrEqual(400);
    await f.call({ kind: "revoke", ...f.ref });
    expect((await f.send({ target, ...f.ref, model: "alpha" })).status).toBeGreaterThanOrEqual(400);
    expect(f.wire.lookup).not.toHaveBeenCalled();
    expect(f.wire.calls).toHaveLength(0);
    expect(f.fetchImpl).not.toHaveBeenCalled();
  } finally { await f.close(); }
});

it("pins explicit model, clears it for default, and revalidates revisions", async () => {
  const f = await authenticated({ ...content, model: "alpha" });
  try {
    f.repo.db.prepare("INSERT INTO ai_model_preferences (tenant_id,user_id,provider,region,model_id,display_name) VALUES (?,?,?,?,?,?)").run(f.actor.tenantId, f.actor.userId, "openai", "global", "official", "Official");
    expect((await f.send({ target, ...f.ref, model: "alpha" })).status).toBe(200);
    expect((await f.call({ kind: "settings", ...f.ref })).pin).toMatchObject({ model_id: "alpha" });
    expect((await f.send({ target, ...f.ref })).status).toBe(200);
    expect((await f.call({ kind: "settings", ...f.ref })).pin).toBeNull();
    await f.call({ kind: "edit", ...f.config, ...f.ref, name: "Edited", apiKey: undefined });
    expect((await f.send({ target, ...f.ref, model: "alpha" })).status).toBeGreaterThanOrEqual(400);
    expect(f.wire.calls).toHaveLength(2);
    expect((await f.send({ target, ...f.ref, revision: 2, model: "alpha" })).status).toBe(200);
    expect((await f.call({ kind: "settings", ...f.ref, revision: 2 })).pin).toMatchObject({ model_id: "alpha" });
    expect(f.wire.calls).toHaveLength(3);
    expect(f.repo.db.prepare("SELECT model_id FROM ai_model_preferences").all()).toEqual([{ model_id: "official" }]);
  } finally { await f.close(); }
});

it("isolates official budget enforcement", async () => {
  const f = await authenticated({ ...content, model: "alpha" });
  try {
    await f.repo.updateTenantBudget(f.actor.tenantId, { dailyBudgetUsdMicros: 0 });
    const spend = vi.spyOn(f.repo, "getTodayAiSpendMicros");
    expect(await f.send({ target, provider: "mock" })).toMatchObject({ status: 429, body: { error: { code: "BUDGET_EXCEEDED" } } });
    expect(f.wire.calls).toHaveLength(0);
    expect(f.fetchImpl).not.toHaveBeenCalled();
    expect((await f.send({ target, ...f.ref })).status).toBe(200);
    expect(spend).toHaveBeenCalledTimes(1);
    expect(f.wire.calls).toHaveLength(1);
  } finally { await f.close(); }
});

const ipv4 = { address: "127.0.0.1", family: 4 };
const ipv6 = { address: "::1", family: 6 };
const denied = { address: "10.0.0.1", family: 4 };
it.each([
  ...["127.0.0.1", "[::1]", "localhost"].flatMap(host => [false, true].map(enabled =>
    ({ host, answers: [ipv4, ipv6], enabled, allow: undefined, status: enabled ? 200 : 422 }))),
  { host: "localhost", answers: [ipv4], enabled: false, allow: true, status: 200 },
  { host: "localhost", answers: [ipv4, denied], enabled: true, allow: undefined, status: 422 },
  { host: "localhost", answers: [denied], enabled: true, allow: undefined, status: 422 },
])("checks $host with $answers (enabled $enabled)", async ({ host, answers, enabled, allow, status }) => {
  vi.stubEnv("ALLOW_CUSTOM_AI_LOOPBACK", enabled ? "1" : "");
  const f = await authenticated({ ...content, model: "alpha" }, { host, answers, allow });
  try {
    const response = await f.send({ target, ...f.ref });
    expect(response.status).toBe(status);
    if (status === 422) expect(response.body.error).toMatchObject({ code: "OUTBOUND_DESTINATION_DENIED", retryable: false });
    expect(f.wire.calls).toHaveLength(status === 200 ? 1 : 0);
  } finally { vi.unstubAllEnvs(); await f.close(); }
});

it.each([
  [504, "PROVIDER_TIMEOUT", true], [502, "OUTBOUND_NETWORK_ERROR", true],
  [422, "OUTBOUND_DESTINATION_DENIED", false], [502, "OUTBOUND_REDIRECT_DENIED", false],
  [502, "OUTBOUND_ENCODING_DENIED", false], [502, "PROVIDER_BODY_TOO_LARGE", false],
] as const)("maps %i %s after recording one attempt", async (status, code, retryable) => {
  const f = await authenticated({ ...content, model: "alpha" });
  try {
    const send = vi.spyOn(f.wire.client, "requestCustom").mockRejectedValue(new OutboundRequestError(code, status, code));
    expect(await f.send({ target, ...f.ref })).toMatchObject({ status, body: { error: { code, retryable } } });
    expect(send).toHaveBeenCalledTimes(1);
    expect((await f.call({ kind: "audit" })).rows).toHaveLength(1);
  } finally { await f.close(); }
});

it.each([
  ["mixed", 422, "OUTBOUND_DESTINATION_DENIED", false, 1],
  ["lookup error", 502, "OUTBOUND_NETWORK_ERROR", true, 1],
  ["opt-out", 422, "OUTBOUND_DESTINATION_DENIED", false, 0],
  ["invalid selection", 422, "VALIDATION_FAILED", false, 0],
] as const)("records only runtime localhost DNS failures: %s", async (mode, status, code, retryable, attempts) => {
  const f = await authenticated({ ...content, model: "alpha" }, {
    host: "localhost:9999", answers: [ipv4, denied], allow: mode !== "opt-out",
  });
  try {
    if (mode === "lookup error") f.wire.lookup.mockRejectedValue(new Error("offline lookup failure"));
    const operations = vi.spyOn(f.repo, "customAi");
    const response = await f.send({ target, ...f.ref, ...(mode === "invalid selection" && { reasoningEffort: "invalid" }) });
    expect(response).toMatchObject({ status, body: { error: { code, retryable } } });
    const actions = operations.mock.calls.map(([input]) => input.action).filter(action => action.kind === "attempt");
    expect(actions).toHaveLength(attempts);
    if (mode === "mixed") {
      expect(actions[0]).toMatchObject({ inputTokens: 0, outputTokens: 0 });
      expect(f.repo.db.prepare("SELECT spend_units FROM custom_ai_daily_spend").all()).toEqual([{ spend_units: "0" }]);
    }
    expect(f.repo.db.prepare("SELECT id FROM ai_attempts").all()).toHaveLength(attempts);
    expect((await f.call({ kind: "audit" })).rows).toHaveLength(attempts);
    expect(f.repo.db.prepare("SELECT t.status,t.error_code,a.requested_id FROM ai_attempts t " +
      "JOIN custom_ai_attempt_refs r ON t.id=r.attempt_id JOIN custom_ai_audit a ON a.audit_ref=r.audit_ref").all())
      .toEqual(attempts ? [{ status: "failed", error_code: code, requested_id: "alpha" }] : []);
    expect(f.wire.lookup).toHaveBeenCalledTimes(attempts);
    expect(f.wire.calls).toHaveLength(0);
  } finally { await f.close(); }
});
