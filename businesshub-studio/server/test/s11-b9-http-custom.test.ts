import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { expect, it } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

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

async function fixture(rateLimitPerMinute = 600) {
  const repo = new SqliteRepository();
  const keys = { activeVersion: "1", keys: { "1": randomUUID() } };
  const wire = outboundFixture({ chunks: [Buffer.from(JSON.stringify({ model: "alpha", choices: [{ message: { content: '{"ok":true}' } }] }))] });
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
    action: { kind: "create", name: "Gateway", protocol: "openai-compatible", baseUrl, apiKey: randomUUID() } }, keys)).configRef);
  const ref = await create();
  const token = await repo.createSession(user.id, tenant.id);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const send = async (method: "GET" | "POST", target = ref, body: unknown = { model: "alpha", confirmed: true }, auth = token) => {
    const response = await fetch(`${root}/api/v1/tenants/${tenant.id}/ai/custom-configs/${target}/1/test`, { method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth}` },
      ...(method === "POST" ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json() };
  };
  const close = async () => {
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    await repo.close();
  };
  return { repo, actor, user, tenant, policy, create, ref, token, root, send, wire, close };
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



