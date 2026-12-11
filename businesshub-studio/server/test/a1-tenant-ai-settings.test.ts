import { syntheticPricedModels } from "./synthetic-model-prices.js";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";
import { readAiStartupConfig } from "../src/startup-config.js";
import type { QualifiedModelList } from "../src/modules/ai/configuration.js";
import { resolveTenantAiCredential } from "../src/modules/ai/settings.js";

const closes: Array<() => Promise<void>> = [];
afterEach(async () => { for (const close of closes.splice(0).reverse()) await close(); vi.restoreAllMocks(); });
const model = { modelId: "synthetic-1", displayName: "Synthetic One" };
const catalog = [{ provider: "openai", region: "global", models: syntheticPricedModels("openai", [model]) }];

async function fixture(withKeys = true, models: readonly QualifiedModelList[] = catalog, serverModel?: string) {
  const dir = mkdtempSync(join(tmpdir(), "b2-s2b-"));
  closes.push(async () => { rmSync(dir, { recursive: true, force: true }); });
  const path = join(dir, "settings.sqlite");
  let repo = new SqliteRepository(path);
  const a = await repo.registerUserWithTenant({ email: "a@settings.invalid", password: "synthetic-password", displayName: "A", tenantName: "A" });
  const b = await repo.registerUserWithTenant({ email: "b@settings.invalid", password: "synthetic-password", displayName: "B", tenantName: "B" });
  await repo.upsertMemberRole({ tenantId: a.tenant.id, email: b.user.email, role: "editor" });
  const tokens = { a: await repo.createSession(a.user.id, a.tenant.id), b: await repo.createSession(b.user.id, b.tenant.id) };
  const env: NodeJS.ProcessEnv = { AI_TENANT_ROUTES: JSON.stringify({ [a.tenant.id]: { provider: "openai", region: "global" }, [b.tenant.id]: { provider: "anthropic", region: "global" } }), OPENAI_MODEL: serverModel,
    ...(withKeys ? { AI_CREDENTIAL_KEYS: JSON.stringify({ "1": randomBytes(32).toString("hex") }) } : {}) };
  const transport = vi.fn(async () => { throw new Error("External traffic forbidden"); });
  const nativeFetch = globalThis.fetch;
  const external = vi.fn();
  vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
    if (new URL(String(url)).hostname !== "127.0.0.1") { external(); throw new Error("External traffic forbidden"); }
    return nativeFetch(url, init);
  });
  let startup = readAiStartupConfig(env, models);
  let server = createBusinessHubServer({ repo, ...startup, fetchImpl: transport, providerConfig: {} });
  const start = async () => { await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve)); };
  const stop = () => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
  await start();
  closes.push(async () => { await stop(); await repo.close(); });
  const request = async (body?: unknown, who: "a" | "b" = "a", tenant = a.tenant.id, suffix = "/ai/settings") => {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant}${suffix}`, {
      method: body === undefined ? "GET" : "PATCH", headers: { Authorization: `Bearer ${tokens[who]}`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  };
  return { a, b, env, tokens, request, transport, external, get repo() { return repo; }, get startup() { return startup; }, path,
    restart: async () => { await stop(); await repo.close(); repo = new SqliteRepository(path);
      startup = readAiStartupConfig(env, models);
      server = createBusinessHubServer({ repo, ...startup, fetchImpl: transport, providerConfig: {} }); await start(); } };
}

describe("B2 S2b normal HTTP settings and encrypted SQLite restart (offline)", () => {
  it("matches the live HTTP model context when resolving a supported credential route", async () => {
    const f = await fixture(true, catalog, model.modelId);
    const key = randomBytes(24).toString("hex");
    expect((await f.request({ provider: "openai", region: "global", apiKey: key })).status).toBe(200);
    await f.restart();
    const settings = await f.request();
    const list = await f.request(undefined, "a", f.a.tenant.id, "/ai/models");
    for (const response of [settings, list]) {
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ provider: "openai", region: "global", eligibleModels: [model],
        effectiveDefault: { ...model, source: "server" }, defaultUnavailable: false });
      expect(JSON.stringify(response).includes(key)).toBe(false);
    }
    const resolved = await resolveTenantAiCredential(f.repo, f.a.tenant.id, f.startup.aiCredentialKeys, f.startup.aiConfiguredRoutes!);
    expect(resolved?.apiKey === key).toBe(true);
    expect(resolved && { ...resolved, apiKey: undefined }).toEqual({
      provider: list.body.provider, region: list.body.region, baseUrl: "https://api.openai.com/v1",
      serverModel: list.body.effectiveDefault.modelId, eligibleModels: syntheticPricedModels("openai", list.body.eligibleModels), apiKey: undefined,
    });
    expect(f.transport).not.toHaveBeenCalled(); expect(f.external).not.toHaveBeenCalled();
  });

  it("rejects a saved credential after its route is disabled in the live startup configuration", async () => {
    const f = await fixture(true, catalog, model.modelId);
    const key = randomBytes(24).toString("hex");
    expect((await f.request({ provider: "openai", region: "global", apiKey: key })).status).toBe(200);
    const stored = await f.repo.getTenantAiSettings(f.a.tenant.id);
    f.env.OPENAI_BASE_URL = "https://disabled-route.invalid/v1";
    await f.restart();
    expect(f.startup.aiConfiguredRoutes?.some(route => route.provider === "openai")).toBe(false);
    for (const suffix of ["/ai/settings", "/ai/models"]) {
      const response = await f.request(undefined, "a", f.a.tenant.id, suffix);
      expect(response.status).toBe(409); expect(response.body.error.code).toBe("LLM_ROUTE_UNSUPPORTED");
      expect(JSON.stringify(response).includes(key)).toBe(false);
    }
    const outcome = await resolveTenantAiCredential(f.repo, f.a.tenant.id, f.startup.aiCredentialKeys, f.startup.aiConfiguredRoutes!)
      .then(() => "resolved", (error: Error) => error.message);
    expect(outcome).toBe("LLM_CREDENTIAL_UNAVAILABLE");
    expect(await f.repo.getTenantAiSettings(f.a.tenant.id)).toEqual(stored);
    expect(f.transport).not.toHaveBeenCalled(); expect(f.external).not.toHaveBeenCalled();
  });

  it.each([false, true])("keeps the configured server default through credential-only save and restart (builtin eligible: %s)", async includeBuiltin => {
    const configured = { modelId: "configured-fixture", displayName: "Configured fixture" };
    const models = [{ provider: "openai", region: "global", models: syntheticPricedModels("openai", [configured,
      ...(includeBuiltin ? [{ modelId: "gpt-4o-mini", displayName: "Builtin fixture" }] : [])]) }];
    const f = await fixture(true, models, configured.modelId);
    const expected = { effectiveDefault: { ...configured, source: "server" }, defaultUnavailable: false };
    const before = await f.request(); expect(before.status).toBe(200); expect(before.body).toMatchObject(expected);
    const saved = await f.request({ provider: "openai", region: "global", apiKey: randomBytes(24).toString("hex") });
    expect(saved.status).toBe(200); expect(saved.body).toMatchObject(expected);
    expect(await f.repo.getTenantDefaultModel(f.a.tenant.id)).toBeUndefined();
    await f.restart();
    const after = await f.request(); expect(after.status).toBe(200); expect(after.body).toMatchObject(expected);
    expect(await f.repo.getTenantDefaultModel(f.a.tenant.id)).toBeUndefined();
    expect(f.transport).not.toHaveBeenCalled(); expect(f.external).not.toHaveBeenCalled();
  });

  it.each([false, true])("rejects an old-route admin write after a new route commits (persisted old route: %s)", async persisted => {
    const other = { modelId: "synthetic-anthropic", displayName: "Synthetic Anthropic" };
    const f = await fixture(true, [...catalog, { provider: "anthropic", region: "global", models: syntheticPricedModels("anthropic", [other]) }], model.modelId);
    if (persisted) expect((await f.request({ provider: "openai", region: "global", apiKey: randomBytes(24).toString("hex") })).status).toBe(200);
    await f.repo.upsertMemberRole({ tenantId: f.a.tenant.id, email: f.b.user.email, role: "admin" });
    f.tokens.b = await f.repo.createSession(f.b.user.id, f.a.tenant.id);
    let release!: () => void;
    let reached!: () => void;
    const paused = new Promise<void>(resolve => { reached = resolve; });
    const resume = new Promise<void>(resolve => { release = resolve; });
    const original = f.repo.setTenantDefaultModel.bind(f.repo);
    vi.spyOn(f.repo, "setTenantDefaultModel").mockImplementationOnce(async (...args) => {
      reached(); await resume; return original(...args);
    });
    const stale = f.request({ defaultModel: model.modelId });
    await paused;
    try {
      const changed = await f.request({ provider: "anthropic", region: "global", apiKey: randomBytes(24).toString("hex"), defaultModel: other.modelId }, "b");
      expect(changed.status).toBe(200); expect(changed.body.effectiveDefault).toEqual({ ...other, source: "tenant" });
    } finally { release(); }
    const rejected = await stale;
    expect(rejected.status).toBe(409); expect(rejected.body.error.code).toBe("LLM_ROUTE_CHANGED");
    expect((await f.repo.getTenantAiSettings(f.a.tenant.id))?.provider).toBe("anthropic");
    expect(await f.repo.getTenantDefaultModel(f.a.tenant.id)).toBe(other.modelId);
    expect((await f.request({ defaultModel: other.modelId })).status).toBe(200);
    expect((await f.request()).body.effectiveDefault).toEqual({ ...other, source: "tenant" });
    expect(f.transport).not.toHaveBeenCalled(); expect(f.external).not.toHaveBeenCalled();
  });

  it.each(["ordinary", "token-plan"])("persists and resolves %s shape equally without plaintext readback or external calls", async shape => {
    const f = await fixture();
    const key = `${shape === "ordinary" ? "sk-" : "sk-sp-"}${randomBytes(24).toString("hex")}`;
    const saved = await f.request({ provider: "openai", region: "global", apiKey: key, defaultModel: model.modelId });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ credential: { configured: true, masked: "********" }, eligibleModels: [model] });
    expect(JSON.stringify(saved).includes(key)).toBe(false);
    const stored = await f.repo.getTenantAiSettings(f.a.tenant.id);
    expect(stored?.encryptedCredential.startsWith("v2:1:")).toBe(true);
    expect(JSON.stringify(stored).includes(key)).toBe(false);
    await f.restart();
    const read = await f.request(); expect(read.status).toBe(200);
    expect(read.body).toMatchObject({ credential: { configured: true, masked: "********" }, eligibleModels: [model], effectiveDefault: { ...model, source: "tenant" } });
    expect(JSON.stringify(read).includes(key)).toBe(false);
    const resolved = await resolveTenantAiCredential(f.repo, f.a.tenant.id, f.startup.aiCredentialKeys, f.startup.aiConfiguredRoutes!);
    expect(resolved?.apiKey === key).toBe(true);
    expect(resolved?.baseUrl).toBe("https://api.openai.com/v1");
    expect(readFileSync(f.path).includes(Buffer.from(key))).toBe(false);
    expect(await f.repo.getTenantAiSettings(f.b.tenant.id)).toBeNull();
    expect(await resolveTenantAiCredential(f.repo, f.b.tenant.id, f.startup.aiCredentialKeys, f.startup.aiConfiguredRoutes!)).toBeUndefined();
    const legacy = await f.request(undefined, "b", f.b.tenant.id, "/ai/models");
    expect(legacy.body.provider).toBe("anthropic");
    const before = await f.repo.getTenantAiSettings(f.a.tenant.id);
    const patch = { provider: "openai", region: "global", apiKey: randomBytes(24).toString("hex"), defaultModel: null };
    expect((await f.request(patch, "b")).status).toBe(403);
    expect((await f.request(patch, "a", f.b.tenant.id)).status).toBe(403);
    expect(await f.repo.getTenantAiSettings(f.a.tenant.id)).toEqual(before);
    expect(await f.repo.getTenantDefaultModel(f.a.tenant.id)).toBe(model.modelId);
    const list = await f.request(undefined, "a", f.a.tenant.id, "/ai/models");
    expect(list.body.eligibleModels).toEqual([model]); expect(JSON.stringify(list).includes(key)).toBe(false);
    expect(f.transport).not.toHaveBeenCalled(); expect(f.external).not.toHaveBeenCalled();
  });

  it("rejects missing encryption, unsupported routes, blank credentials and forged fields without persistence", async () => {
    const f = await fixture(false);
    const valid = { provider: "openai", region: "global", apiKey: randomBytes(24).toString("hex") };
    const unavailable = await f.request(valid);
    expect(unavailable.status).toBe(503); expect(unavailable.body.error.code).toBe("LLM_CREDENTIAL_KEY_UNAVAILABLE");
    for (const change of [{ region: "foreign" }, { provider: "unknown" }]) expect((await f.request({ ...valid, ...change })).status).toBe(409);
    for (const change of [{ apiKey: " " }, { baseUrl: "https://foreign.invalid" }, { tenantId: f.b.tenant.id }]) {
      expect((await f.request({ ...valid, ...change })).status).toBe(422);
    }
    expect(await f.repo.getTenantAiSettings(f.a.tenant.id)).toBeNull();
    expect(f.transport).not.toHaveBeenCalled(); expect(f.external).not.toHaveBeenCalled();
  });

  it("rolls back route, ciphertext and default together, binds decryption to the tenant and keeps Bailian empty", async () => {
    const f = await fixture(); const key = randomBytes(24).toString("hex");
    const patch = { provider: "openai", region: "global", apiKey: key, defaultModel: model.modelId };
    expect((await f.request(patch)).status).toBe(200);
    const before = await f.repo.getTenantAiSettings(f.a.tenant.id);
    f.repo.db.exec("CREATE TRIGGER reject_ai_default BEFORE UPDATE OF default_model ON tenants BEGIN SELECT RAISE(ABORT, 'synthetic-storage-failure'); END;");
    expect((await f.request({ ...patch, provider: "bailian", region: "cn-beijing", defaultModel: null })).status).toBe(500);
    expect(await f.repo.getTenantAiSettings(f.a.tenant.id)).toEqual(before);
    expect(await f.repo.getTenantDefaultModel(f.a.tenant.id)).toBe(model.modelId);
    f.repo.db.exec("DROP TRIGGER reject_ai_default");
    await f.repo.saveTenantAiSettings(f.b.tenant.id, before!);
    await expect(resolveTenantAiCredential(f.repo, f.b.tenant.id, f.startup.aiCredentialKeys, f.startup.aiConfiguredRoutes!)).rejects.toThrow("LLM_CREDENTIAL_UNAVAILABLE");
    await expect(resolveTenantAiCredential(f.repo, f.a.tenant.id, { activeVersion: "1", keys: { "1": randomBytes(32).toString("hex") } }, f.startup.aiConfiguredRoutes!)).rejects.toThrow("LLM_CREDENTIAL_UNAVAILABLE");
    const bailian = await f.request({ ...patch, provider: "bailian", region: "cn-beijing", defaultModel: null });
    expect(bailian.status).toBe(200); expect(bailian.body.eligibleModels).toEqual([]);
    expect((await f.request(undefined, "a", f.a.tenant.id, "/ai/models")).body.eligibleModels).toEqual([]);
    expect(f.transport).not.toHaveBeenCalled(); expect(f.external).not.toHaveBeenCalled();
  });
});
