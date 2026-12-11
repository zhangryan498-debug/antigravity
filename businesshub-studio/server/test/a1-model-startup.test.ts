import { syntheticPricedModels } from "./synthetic-model-prices.js";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";
import { readAiModelConfiguration, resolveTenantAiModelContext, type QualifiedModelList } from "../src/modules/ai/configuration.js";
import { readAiStartupConfig } from "../src/startup-config.js";

const closes: Array<() => Promise<void>> = [];
afterEach(async () => { vi.restoreAllMocks(); for (const close of closes.splice(0).reverse()) await close(); });
const first = { modelId: "synthetic-1", displayName: "Synthetic One" };
const second = { modelId: "synthetic-2", displayName: "Synthetic Two" };
const catalog: QualifiedModelList[] = [{ provider: "openai", region: "global", models: syntheticPricedModels("openai", [first, second]) }];

async function fixture(productionCatalog = false, overrides: Record<string, string> = {}) {
  const repo = new SqliteRepository(); closes.push(() => repo.close());
  const a = await repo.registerUserWithTenant({ email: "a@startup.invalid", password: "synthetic-password", displayName: "A", tenantName: "A" });
  const b = await repo.registerUserWithTenant({ email: "b@startup.invalid", password: "synthetic-password", displayName: "B", tenantName: "B" });
  await repo.upsertMemberRole({ tenantId: a.tenant.id, email: b.user.email, role: "editor" });
  const tokens = { a: await repo.createSession(a.user.id, a.tenant.id), b: await repo.createSession(b.user.id, b.tenant.id) };
  const env = { AI_TENANT_ROUTES: JSON.stringify({ [a.tenant.id]: { provider: "openai", region: "global" },
    [b.tenant.id]: { provider: "bailian", region: "cn-beijing" } }), OPENAI_MODEL: first.modelId, ...overrides };
  // The parser/resolver is the normal startup path. Only the qualification
  // catalog is synthetic; the production catalog deliberately remains empty.
  const configuration = productionCatalog ? readAiStartupConfig(env) : { aiModelConfiguration: readAiModelConfiguration(env, catalog) };
  const transport = vi.fn(async () => { throw new Error("External traffic forbidden"); });
  const server = createBusinessHubServer({ repo, appEnv: "development", providerConfig: {}, ...configuration, fetchImpl: transport });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  closes.push(() => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  async function request(path = "/ai/models", method = "GET", body?: unknown, who: "a" | "b" = "a", tenant = a.tenant.id) {
    const response = await fetch(`${base}/api/v1/tenants/${tenant}${path}`, { method,
      headers: { Authorization: `Bearer ${tokens[who]}`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() };
  }
  const scope = { tenantId: a.tenant.id, userId: a.user.id, provider: "openai", region: "global" };
  return { repo, a, b, env, request, scope, transport };
}

describe("B2 S2a normal startup configuration and HTTP reads (offline)", () => {
  it.each(["https://synthetic.invalid/v1", "/", "///"])("rejects explicit unsupported base %s on HTTP reads and resets without losing the stored default", async base => {
    const f = await fixture(true, { OPENAI_BASE_URL: base });
    await f.repo.setTenantDefaultModel(f.a.tenant.id, second.modelId);
    const write = vi.spyOn(f.repo, "setTenantDefaultModel");
    const read = await f.request(); expect(read.status).toBe(409);
    expect(read.body.error.code).toBe("LLM_ROUTE_UNSUPPORTED");
    expect(await f.repo.getTenantDefaultModel(f.a.tenant.id)).toBe(second.modelId);
    const reset = await f.request("/ai/settings", "PATCH", { defaultModel: null });
    expect(reset.status).toBe(409); expect(reset.body.error.code).toBe("LLM_ROUTE_UNSUPPORTED");
    expect(await f.repo.getTenantDefaultModel(f.a.tenant.id)).toBe(second.modelId);
    expect(write).not.toHaveBeenCalled(); expect(f.transport).not.toHaveBeenCalled();
  });

  it.each([undefined, " \t ", " https://api.openai.com/v1/// "])("preserves supported HTTP reads and resets for base %s", async base => {
    const f = await fixture(true, base === undefined ? {} : { OPENAI_BASE_URL: base });
    await f.repo.setTenantDefaultModel(f.a.tenant.id, second.modelId);
    expect((await f.request()).status).toBe(200);
    expect(await f.repo.getTenantDefaultModel(f.a.tenant.id)).toBe(second.modelId);
    expect((await f.request("/ai/settings", "PATCH", { defaultModel: null })).status).toBe(200);
    expect(await f.repo.getTenantDefaultModel(f.a.tenant.id)).toBeUndefined();
    expect(f.transport).not.toHaveBeenCalled();
  });

  it("assembles the normal entrypoint with supported empty lists, without promoting unqualified models", async () => {
    const f = await fixture(true);
    const result = await f.request(); expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ provider: "openai", region: "global", eligibleModels: [], effectiveDefault: null, defaultUnavailable: true });
    const bailian = await f.request("/ai/models", "GET", undefined, "b", f.b.tenant.id);
    expect(bailian.status).toBe(200); expect(bailian.body).toMatchObject({ provider: "bailian", region: "cn-beijing", eligibleModels: [] });
    expect(f.transport).not.toHaveBeenCalled();
  });

  it("reads the server default, authorized list and exact four-dimensional pin without SQL writes", async () => {
    const f = await fixture();
    for (const scope of [{ ...f.scope, userId: f.b.user.id }, { ...f.scope, provider: "other" }, { ...f.scope, region: "other" }]) {
      await f.repo.acceptAiModelPreference({ ...scope, model: second });
    }
    const prepare = f.repo.db.prepare.bind(f.repo.db); const sql: string[] = [];
    vi.spyOn(f.repo.db, "prepare").mockImplementation(s => { sql.push(s); return prepare(s); });
    const result = await f.request(); expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ eligibleModels: [first, second], effectiveDefault: { ...first, source: "server" }, rememberedModel: null });
    expect(sql.every(s => /^SELECT\b/i.test(s.trim()))).toBe(true);
    vi.restoreAllMocks(); await f.repo.acceptAiModelPreference({ ...f.scope, model: second });
    expect((await f.request()).body.rememberedModel).toEqual({ ...second, selectable: true });
    expect(f.transport).not.toHaveBeenCalled();
  });

  it("preserves a stale pin on reads and default changes until an accepted explicit re-selection", async () => {
    const f = await fixture(); const stale = { modelId: "retired", displayName: "Retired label" };
    await f.repo.acceptAiModelPreference({ ...f.scope, model: stale });
    const read = await f.request();
    expect(read.body.rememberedModel).toEqual({ ...stale, selectable: false });
    expect(read.body.rememberedUnavailable).toBe(true); expect(read.body.eligibleModels).not.toContainEqual(stale);
    const edit = await f.request("/ai/settings", "PATCH", { defaultModel: second.modelId });
    expect(edit.status).toBe(200); expect(edit.body.effectiveDefault).toEqual({ ...second, source: "tenant" });
    expect(await f.repo.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...stale });
    // Generation acceptance remains B3; use the existing repository transaction
    // here solely to establish the next read's committed state.
    await f.repo.acceptAiModelPreference({ ...f.scope, model: first });
    expect((await f.request()).body).toMatchObject({ rememberedModel: { ...first, selectable: true }, rememberedUnavailable: false });
  });

  it("rejects foreign IDs and editor writes before any persistence and isolates tenants", async () => {
    const f = await fixture(); const write = vi.spyOn(f.repo, "setTenantDefaultModel");
    expect((await f.request("/ai/settings", "PATCH", { defaultModel: first.modelId }, "b")).status).toBe(403);
    expect((await f.request("/ai/settings", "PATCH", { defaultModel: "outside-list" })).status).toBe(422);
    expect((await f.request("/ai/models?provider=bailian")).status).toBe(422);
    expect((await f.request("/ai/models", "GET", undefined, "a", f.b.tenant.id)).status).toBe(403);
    expect(write).not.toHaveBeenCalled(); expect(f.transport).not.toHaveBeenCalled();
  });

  it("uses only fixed official paths and exact provider/region matches, with no plan hosts at launch", () => {
    const env = (provider: string, region: string) => ({ AI_TENANT_ROUTES: JSON.stringify({ tenant: { provider, region } }) });
    for (const provider of ["openai", "anthropic", "gemini"]) {
      expect(resolveTenantAiModelContext(readAiModelConfiguration(env(provider, "global")), "tenant")?.provider).toBe(provider);
      expect(resolveTenantAiModelContext(readAiModelConfiguration(env(provider, "foreign-region")), "tenant")).toBeUndefined();
    }
    for (const region of ["cn-beijing", "ap-southeast-1"]) {
      const config = readAiModelConfiguration(env("bailian", region), [{ provider: "bailian", region, models: [first] }]);
      expect(config.tenant.eligibleModels).toEqual([]);
      expect(config.tenant.baseUrl).toMatch(/^https:\/\/dashscope(?:-intl)?\.aliyuncs\.com\/compatible-mode\/v1$/);
    }
    for (const base of ["https://foreign.invalid/v1", "https://api.openai.com.evil.invalid/v1", "https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1"]) {
      expect(readAiModelConfiguration({ ...env("openai", "global"), OPENAI_BASE_URL: base }).tenant).toBeUndefined();
    }
    expect(resolveTenantAiModelContext(readAiModelConfiguration({}), "toString")).toBeUndefined();
    expect(readAiModelConfiguration({ ...env("openai", "global"), OPENAI_BASE_URL: "https://api.openai.com/v1/" }).tenant.baseUrl).toBe("https://api.openai.com/v1");
  });

  it("rejects malformed startup data without echoing fields and never mutates server configuration", () => {
    for (const raw of ["synthetic-invalid", "null", "[]", '{"tenant":{"provider":"openai","region":"global","apiKey":"synthetic-marker"}}']) {
      expect(() => readAiStartupConfig({ AI_TENANT_ROUTES: raw })).toThrow("AI_CONFIGURATION_INVALID: Invalid tenant route configuration");
    }
    const env = { AI_TENANT_ROUTES: '{"tenant":{"provider":"openai","region":"global"}}', OPENAI_MODEL: "server-choice" };
    const before = { ...env }; expect(readAiStartupConfig(env).aiModelConfiguration?.tenant.serverModel).toBe("server-choice");
    expect(env).toEqual(before);
  });
});
