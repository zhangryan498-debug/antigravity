import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";
import { readAiStartupConfig } from "../src/startup-config.js";
import { syntheticPricedModels } from "./synthetic-model-prices.js";

it.each(["GET", "POST"] as const)("requires authentication and rejects query context on Test %s", async method => {
  const repo = new SqliteRepository();
  const keys = { activeVersion: "1", keys: { "1": randomUUID() } };
  const wire = outboundFixture();
  const server = createBusinessHubServer({ repo, outboundClient: wire.client, aiCredentialKeys: keys, customTestTransport: {
    lookup: wire.lookup, httpsRequest: wire.request as unknown as typeof import("node:https").request,
    httpRequest: wire.request as unknown as typeof import("node:http").request } });
  try {
    const { tenant, user } = await repo.registerUserWithTenant({ email: "owner@fixture.invalid", password: randomUUID(),
      displayName: "Owner", tenantName: "Test HTTP" });
    const token = await repo.createSession(user.id, tenant.id);
    const actor = { tenantId: tenant.id, userId: user.id };
    await repo.customAi({ ...actor, action: { kind: "policy", enabled: true, timezone: "UTC", ceilingMicros: null } });
    const created = await repo.customAi({ ...actor, action: { kind: "create", protocol: "openai-compatible",
      name: "Held", baseUrl: "https://dashscope.aliyuncs.com", apiKey: randomUUID() } }, keys);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant.id}/ai/custom-configs/${created.configRef}/1/test`;
    const send = (suffix: string, auth: string) => fetch(base + suffix, { method,
      headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
      ...(method === "POST" ? { body: JSON.stringify({ model: "alpha", confirmed: true }) } : {}) });
    expect((await send("", "")).status).toBe(401);
    const response = await send("?userId=other", token);
    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe("INVALID_AI_CONTEXT");
    expect(wire.calls).toHaveLength(0);
  } finally {
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    await repo.close();
  }
});

async function fixture(rateLimitPerMinute = 600, protocol: import("../src/contracts.js").CustomProtocol = "openai-compatible") {
  const repo = new SqliteRepository();
  const keys = { activeVersion: "1", keys: { "1": randomUUID() } };
  const reply: { chunks: Buffer[]; status: number; hang?: "headers" } = { chunks: [Buffer.from(JSON.stringify({ model: "alpha", choices: [{ message: { content: '{"ok":true}' } }] }))], status: 200 };
  const wire = outboundFixture(reply);
  const native = (...args: Parameters<typeof wire.request>) => {
    const req = wire.request(...args);
    queueMicrotask(() => req.emit("finish"));
    return req;
  };
  const transport = { lookup: wire.lookup, httpsRequest: native as unknown as typeof import("node:https").request,
    httpRequest: native as unknown as typeof import("node:http").request };
  const server = createBusinessHubServer({ repo, aiCredentialKeys: keys, customTestTransport: transport, rateLimitPerMinute });
  const { tenant, user } = await repo.registerUserWithTenant({ email: "owner@fixture.invalid", password: randomUUID(),
    displayName: "Owner", tenantName: "HTTP" });
  const actor = { tenantId: tenant.id, userId: user.id };
  const policy = (enabled: boolean) => repo.customAi({ ...actor, action: { kind: "policy", enabled, timezone: "UTC", ceilingMicros: null } });
  await policy(true);
  const create = async (baseUrl = "https://gateway.example") => String((await repo.customAi({ ...actor,
    action: { kind: "create", name: "Gateway", protocol, baseUrl, apiKey: randomUUID() } }, keys)).configRef);
  const ref = await create();
  const token = await repo.createSession(user.id, tenant.id);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const send = async (method: "GET" | "POST", target = ref, body: unknown = { model: "alpha", confirmed: true }, auth = token, revision = 1) => {
    const response = await fetch(`${root}/api/v1/tenants/${tenant.id}/ai/custom-configs/${target}/${revision}/test`, { method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth}` },
      ...(method === "POST" ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json() };
  };
  const close = async () => {
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    await repo.close();
  };
  return { repo, keys, actor, user, tenant, policy, create, ref, token, root, send, wire, reply, close };
}

it("enforces owner and active membership for GET and POST without upstream calls", async () => {
  const f = await fixture();
  try {
    const other = await f.repo.upsertMemberRole({ tenantId: f.tenant.id, email: "other@fixture.invalid", role: "admin", password: randomUUID() });
    const otherToken = await f.repo.createSession(other.userId, f.tenant.id);
    for (const method of ["GET", "POST"] as const) {
      expect(await f.send(method, f.ref, undefined, otherToken)).toMatchObject({ status: 409, body: { error: { code: "CONFIG_UNAVAILABLE" } } });
    }
    await f.repo.removeMembership(f.tenant.id, other.userId);
    for (const method of ["GET", "POST"] as const) {
      expect(await f.send(method, f.ref, undefined, otherToken)).toMatchObject({ status: 401, body: { error: { code: "SESSION_EXPIRED" } } });
    }
    expect(f.wire.calls).toHaveLength(0);
    expect(f.wire.lookup).toHaveBeenCalledTimes(0);
  } finally { await f.close(); }
});

it("requires opt-in, separate confirmation and an explicit or saved model", async () => {
  const f = await fixture();
  try {
    for (const body of [{ model: "alpha" }, { model: "alpha", confirmed: false }, { confirmed: true }]) {
      expect(await f.send("POST", f.ref, body)).toMatchObject({ status: 422, body: { error: { code: "VALIDATION_FAILED" } } });
    }
    await f.policy(false);
    expect(await f.send("POST")).toMatchObject({ status: 403, body: { error: { code: "PERMISSION_DENIED" } } });
    expect(f.wire.calls).toHaveLength(0);
    expect(f.wire.lookup).toHaveBeenCalledTimes(0);
  } finally { await f.close(); }
});

it.each(["https://dashscope.aliyuncs.com", "https://dashscope-intl.aliyuncs.com"])("holds Test for %s without upstream calls", async host => {
  const f = await fixture();
  try {
    const held = await f.create(host);
    expect(await f.send("POST", held)).toMatchObject({ status: 422, body: { error: { code: "OUTBOUND_DESTINATION_DENIED" } } });
    expect(f.wire.calls).toHaveLength(0);
    expect(f.wire.lookup).toHaveBeenCalledTimes(0);
  } finally { await f.close(); }
});

it("limits concurrent and ten sent Tests per config while isolating another config", async () => {
  const f = await fixture();
  try {
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    f.wire.lookup.mockImplementationOnce(async () => { entered.resolve(); await release.promise; return [{ address: "93.184.216.34", family: 4 }]; });
    const pending = f.send("POST");
    await entered.promise;
    expect(await f.send("POST")).toMatchObject({ status: 429, body: { error: { code: "TEST_RATE_LIMITED", retryable: true } } });
    expect(f.wire.calls).toHaveLength(0);
    release.resolve();
    expect((await pending).status).toBe(200);
    for (let i = 1; i < 10; i++) expect((await f.send("POST")).status).toBe(200);
    expect(await f.send("POST")).toMatchObject({ status: 429, body: { error: { code: "TEST_RATE_LIMITED", retryable: true } } });
    expect(f.wire.calls).toHaveLength(10);
    const second = await f.create();
    expect((await f.send("POST", second)).status).toBe(200);
    expect(f.wire.calls).toHaveLength(11);
    expect(await f.send("GET")).toMatchObject({ status: 200, body: { lastResult: { testPassed: true, requestedModel: "alpha" } } });
  } finally { await f.close(); }
});

it("does not debit the shared IP limiter for Test POST", async () => {
  const f = await fixture(1);
  try {
    expect((await f.send("POST")).status).toBe(200);
    expect((await fetch(`${f.root}/api/v1/health`)).status).toBe(200);
    expect((await f.send("POST")).status).toBe(200);
    expect(f.wire.calls).toHaveLength(2);
    expect((await fetch(`${f.root}/api/v1/health`)).status).toBe(429);
  } finally { await f.close(); }
});

it("does not debit the shared IP limiter for Test GET with query rejection", async () => {
  const f = await fixture(1);
  try {
    expect(await f.send("GET")).toMatchObject({ status: 200, body: { lastResult: null } });
    expect((await fetch(`${f.root}/api/v1/health`)).status).toBe(200);
    const rejected = await fetch(`${f.root}/api/v1/tenants/${f.tenant.id}/ai/custom-configs/${f.ref}/1/test?userId=other`,
      { headers: { Authorization: `Bearer ${f.token}` } });
    expect(rejected.status).toBe(422);
    expect((await rejected.json()).error.code).toBe("INVALID_AI_CONTEXT");
    expect(f.wire.calls).toHaveLength(0);
  } finally { await f.close(); }
});

it("does not consume Test allowance for pre-send denials", async () => {
  const f = await fixture();
  try {
    expect(await f.send("POST", f.ref, { model: "alpha", confirmed: false })).toMatchObject({ status: 422, body: { error: { code: "VALIDATION_FAILED" } } });
    await f.policy(false);
    expect(await f.send("POST")).toMatchObject({ status: 403, body: { error: { code: "PERMISSION_DENIED" } } });
    await f.policy(true);
    f.wire.lookup.mockResolvedValueOnce([{ address: "10.0.0.1", family: 4 }]);
    expect(await f.send("POST")).toMatchObject({ status: 422, body: { error: { code: "OUTBOUND_DESTINATION_DENIED" } } });
    expect(f.wire.calls).toHaveLength(0);
    for (let i = 0; i < 10; i++) {
      expect((await f.send("POST")).status).toBe(200);
      expect(f.wire.calls).toHaveLength(i + 1);
    }
    expect(await f.send("POST")).toMatchObject({ status: 429, body: { error: { code: "TEST_RATE_LIMITED" } } });
    expect(f.wire.calls).toHaveLength(10);
  } finally { await f.close(); }
});
it.each(["openai-compatible", "anthropic-messages", "gemini-generate-content"] as const)(
  "returns bounded Test and audit results for %s", async protocol => {
    const f = await fixture(600, protocol);
    const audit = async (auth = f.token) => {
      const res = await fetch(`${f.root}/api/v1/tenants/${f.tenant.id}/ai/custom-audit`, { headers: { Authorization: `Bearer ${auth}` } });
      return { status: res.status, body: await res.json() };
    };
    try {
      const cases = [
        { model: "alpha", text: '{"ok":true}', identityStatus: "verified" },
        { model: "beta", text: '{"ok":true}', identityStatus: "unverified_model_identity" },
        ...[undefined, "", "  "].map(model => ({ model, text: '{"ok":true}', code: "PROVIDER_IDENTITY_INVALID" })),
        { model: "alpha", text: "raw-fixture-marker", code: "TEST_RESPONSE_INVALID", failedCheck: "json_parse" },
        { model: "alpha", text: '{"ok":"raw-fixture-marker"}', code: "TEST_RESPONSE_INVALID", failedCheck: "ok_field_mismatch" },
      ];
      for (const [index, item] of cases.entries()) {
        const { model, text } = item;
        const upstream = protocol === "anthropic-messages" ? { model, content: [{ type: "text", text }] }
          : protocol === "gemini-generate-content" ? { modelVersion: model, candidates: [{ content: { parts: [{ text }] } }] }
          : { model, choices: [{ message: { content: text } }] };
        f.reply.chunks[0] = Buffer.from(JSON.stringify(upstream));
        const response = await f.send("POST");
        const result = "code" in item ? { status: 502, body: { error: { code: item.code, retryable: false,
          ...("failedCheck" in item && { failedCheck: item.failedCheck }) } } }
          : { status: 200, body: { testPassed: true, identityStatus: item.identityStatus } };
        expect(response).toMatchObject(result);
        expect(JSON.stringify([response, await f.send("GET")])).not.toContain("raw-fixture-marker");
        expect(f.wire.calls).toHaveLength(index + 1);
        const prompt = 'Reply with {"ok":true}.';
        expect(JSON.parse(f.wire.calls[index].body!)).toEqual(protocol === "gemini-generate-content"
          ? { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 16, responseMimeType: "application/json" } }
          : { model: "alpha", messages: [{ role: "user", content: prompt }], max_tokens: 16 });
      }
      const result = await audit();
      expect(result.status).toBe(200);
      const rows = result.body.rows as Record<string, unknown>[];
      expect(rows).toHaveLength(cases.length);
      expect(JSON.stringify(rows)).not.toContain("raw-fixture-marker");
      expect(rows.flatMap(row => row.failed_check ? [row.failed_check] : []).sort()).toEqual(["json_parse", "ok_field_mismatch"]);
      for (const row of rows) expect(Object.keys(row).sort()).toEqual([
        "audit_ref", "config_ref", "endpoint_origin", "identity_status", "requested_id", "returned_id",
        ...(row.failed_check ? ["failed_check"] : []),
      ].sort());
      const member = await f.repo.upsertMemberRole({ tenantId: f.tenant.id, email: "viewer@fixture.invalid", role: "viewer", password: randomUUID() });
      expect((await audit(await f.repo.createSession(member.userId, f.tenant.id))).status).toBe(403);
    } finally { await f.close(); }
  });

it("preserves the initial last-result expiry across pricing and preset edits", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const f = await fixture();
  try {
    const start = Date.now();
    vi.setSystemTime(start);
    const result = await f.send("POST");
    expect(result.status).toBe(200);
    const ref = { configRef: f.ref, revision: 1 };
    vi.setSystemTime(start + 12 * 3600000);
    await f.repo.customAi({ ...f.actor, action: { kind: "price", ...ref, model: "alpha", input: 3, output: 4 } });
    const edit = { kind: "edit", ...ref, name: "Gateway", protocol: "openai-compatible", baseUrl: "https://gateway.example" } as const;
    await f.repo.customAi({ ...f.actor, action: { ...edit, presetModels: ["beta"] } }, f.keys);
    vi.setSystemTime(start + 86400000 - 1);
    expect((await f.send("GET")).body.lastResult).toEqual(result.body);
    vi.setSystemTime(start + 86400000);
    expect(await f.send("GET")).toMatchObject({ status: 200, body: { lastResult: null } });
    expect((await f.send("POST")).status).toBe(200);
    await f.repo.customAi({ ...f.actor, action: { ...edit, name: "Renamed" } }, f.keys);
    expect(await f.send("GET", f.ref, undefined, f.token, 2)).toMatchObject({ status: 200, body: { lastResult: null } });
  } finally { vi.useRealTimers(); await f.close(); }
});

it("maps transport failures and returns unknown billing after the Test deadline", async () => {
  const f = await fixture();
  try {
    f.wire.lookup.mockResolvedValueOnce([{ address: "10.0.0.1", family: 4 }]);
    expect(await f.send("POST")).toMatchObject({ status: 422, body: { error: { code: "OUTBOUND_DESTINATION_DENIED" } } });
    expect(f.wire.calls).toHaveLength(0);
    f.reply.status = 503;
    expect(await f.send("POST")).toMatchObject({ status: 502, body: { error: { code: "PROVIDER_HTTP_ERROR" } } });
    f.reply.hang = "headers";
    const start = performance.now();
    expect(await f.send("POST")).toMatchObject({ status: 504, body: { error: { code: "PROVIDER_TIMEOUT" } } });
    expect(performance.now() - start).toBeGreaterThanOrEqual(14950);
    expect(f.wire.calls).toHaveLength(2);
    expect(await f.send("GET")).toMatchObject({ status: 200, body: { lastResult: { testPassed: false, billing: "unknown" } } });
  } finally { await f.close(); }
}, 25_000);

it.each(["edit", "revoke"] as const)("settles an authorized HTTP Test after concurrent %s", async change => {
  const f = await fixture();
  const release = Promise.withResolvers<void>();
  try {
    const ref = { configRef: f.ref, revision: 1 };
    const price = { ...ref, kind: "price", model: "alpha", input: 1, output: 2 } as const;
    await f.repo.customAi({ ...f.actor, action: price });
    f.reply.chunks[0] = Buffer.from(JSON.stringify({ model: "alpha", choices: [{ message: { content: '{"ok":true}' } }],
      usage: { prompt_tokens: 3, completion_tokens: 4 } }));
    const started = Promise.withResolvers<void>();
    f.wire.lookup.mockImplementationOnce(async () => {
      started.resolve();
      await release.promise;
      return [{ address: "93.184.216.34", family: 4 }];
    });
    const pending = f.send("POST");
    await started.promise;
    await f.repo.customAi({ ...f.actor, action: { ...price, input: 99, output: 99 } });
    if (change === "revoke") await f.repo.customAi({ ...f.actor, action: { ...ref, kind: "revoke" } });
    else await f.repo.customAi({ ...f.actor, action: { ...ref, kind: "edit", baseUrl: "https://new.example",
      protocol: "openai-compatible", name: "Changed", apiKey: randomUUID() } }, f.keys);
    release.resolve();
    expect(await pending).toMatchObject({ status: 200, body: { testPassed: true, costUsd: 0.000011 } });
    const audit = await f.repo.customAi({ ...f.actor, action: { kind: "audit" } });
    expect(audit.rows.filter(row => row.requested_id === "alpha")).toEqual([expect.objectContaining({ config_ref: f.ref, returned_id: "alpha", endpoint_origin: "https://gateway.example" })]);
  } finally { release.resolve(); await f.close(); }
});

it.each(["official", "legacy"] as const)("preserves discovery and %s HTTP generation after Test exhaustion", async mode => {
  const repo = new SqliteRepository();
  const keys = { activeVersion: "1", keys: { "1": randomUUID() } };
  const testWire = outboundFixture({ chunks: [Buffer.from('{"model":"alpha","choices":[{"message":{"content":"{\\"ok\\":true}"}}]}')] });
  const discovery = outboundFixture({ chunks: [Buffer.from('{"data":[{"id":"listed"}]}')] });
  const native = (...args: Parameters<typeof testWire.request>) => {
    const req = testWire.request(...args); queueMicrotask(() => req.emit("finish")); return req;
  };
  const transport = vi.fn<typeof fetch>(async () => Response.json({ model: "fixture-model",
    choices: [{ message: { content: '{"content":"Fixture copy","rationale":"Fixture reason"}' } }],
    usage: { prompt_tokens: 1, completion_tokens: 1 } }));
  const { tenant, user } = await repo.registerUserWithTenant({ email: `${mode}@fixture.invalid`, password: randomUUID(),
    displayName: "Owner", tenantName: "Compatibility" });
  const actor = { tenantId: tenant.id, userId: user.id };
  await repo.customAi({ ...actor, action: { kind: "policy", enabled: true, timezone: "UTC", ceilingMicros: null } });
  const config = await repo.customAi({ ...actor, action: { kind: "create", name: "Test", protocol: "openai-compatible",
    baseUrl: "https://gateway.example", apiKey: randomUUID() } }, keys);
  const model = { modelId: "fixture-model", displayName: "Fixture model" };
  const startup = mode === "official" ? readAiStartupConfig({ OPENAI_MODEL: model.modelId,
    AI_TENANT_ROUTES: JSON.stringify({ [tenant.id]: { provider: "openai", region: "global" } }) },
    [{ provider: "openai", region: "global", models: syntheticPricedModels("openai", [model]) }]) : {};
  const server = createBusinessHubServer({ repo, ...startup, aiCredentialKeys: keys, outboundClient: discovery.client,
    providerConfig: { allowMockFallback: false, openaiApiKey: "synthetic", openaiModel: model.modelId,
      openaiBaseUrl: mode === "legacy" ? "https://legacy.example/v1" : "https://api.openai.com/v1" },
    fetchImpl: transport, customTestTransport: { lookup: testWire.lookup,
      httpsRequest: native as unknown as typeof import("node:https").request,
      httpRequest: native as unknown as typeof import("node:http").request } });
  const token = await repo.createSession(user.id, tenant.id);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant.id}`;
  const call = async (path: string, body: unknown) => {
    const response = await fetch(root + path, { method: "POST", headers: { Authorization: `Bearer ${token}`,
      "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  const test = () => call(`/ai/custom-configs/${config.configRef}/1/test`, { model: "alpha", confirmed: true });
  const compatible = async (count: number) => {
    if (mode === "official") {
      const catalog = await fetch(`${root}/ai/models`, { headers: { Authorization: `Bearer ${token}` } });
      expect(catalog.status).toBe(200);
      expect(await catalog.json()).toMatchObject({ provider: "openai", region: "global", eligibleModels: [model] });
      expect(transport).toHaveBeenCalledTimes(count - 1);
    }
    const found = await call("/ai/custom-configs", { configName: `Discovery ${count}`, baseUrl: "https://discovery.example", apiKey: "fixture" });
    expect(found).toMatchObject({ status: 201, body: { configRef: expect.any(String), revision: 1 } });
    const details = await fetch(`${root}/ai/custom-configs/${found.body.configRef}/1`, { headers: { Authorization: `Bearer ${token}` } });
    expect(details.status).toBe(200);
    expect(await details.json()).toMatchObject({ presetModels: ["listed"] });
    expect(discovery.calls).toHaveLength(count);
    const generated = await call("/suggestions/generate", { provider: "openai", target: { kind: "site", field: "headline" } });
    expect(generated).toMatchObject({ status: 201, body: { suggestion: { content: "Fixture copy", generatedBy: "openai:fixture-model" } } });
    expect(transport).toHaveBeenCalledTimes(count);
    expect(String(transport.mock.calls[count - 1][0])).toBe(mode === "official"
      ? "https://api.openai.com/v1/chat/completions" : "https://legacy.example/v1/chat/completions");
  };
  try {
    await compatible(1);
    for (let i = 0; i < 10; i++) expect((await test()).status).toBe(200);
    expect(testWire.calls).toHaveLength(10);
    expect(await test()).toMatchObject({ status: 429, body: { error: { code: "TEST_RATE_LIMITED" } } });
    expect(testWire.calls).toHaveLength(10);
    await compatible(2);
  } finally {
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    await repo.close();
  }
});
