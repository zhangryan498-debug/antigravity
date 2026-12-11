import { syntheticPricedModels } from "./synthetic-model-prices.js";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";
import type { TenantAiModelContext } from "../src/modules/ai/models.js";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => { vi.restoreAllMocks(); for (const close of cleanups.splice(0).reverse()) await close(); });
const first = { modelId: "fixture-model-1", displayName: "Fixture One" };
const second = { modelId: "fixture-model-2", displayName: "Fixture Two" };

async function fixture() {
  const repo = new SqliteRepository(); cleanups.push(() => repo.close());
  const a = await repo.registerUserWithTenant({ email: "a@models.invalid", password: "synthetic-password", displayName: "A", tenantName: "A" });
  const b = await repo.registerUserWithTenant({ email: "b@models.invalid", password: "synthetic-password", displayName: "B", tenantName: "B" });
  await repo.upsertMemberRole({ tenantId: a.tenant.id, email: b.user.email, role: "editor" });
  const tokens = { a: await repo.createSession(a.user.id, a.tenant.id), b: await repo.createSession(b.user.id, b.tenant.id) };
  const context: TenantAiModelContext = { provider: "fixture-provider", region: "fixture-region", serverModel: first.modelId, eligibleModels: syntheticPricedModels("fixture-provider", [first, second], "fixture-region") };
  const contexts = { [a.tenant.id]: context, [b.tenant.id]: { ...context, eligibleModels: syntheticPricedModels("fixture-provider", [second], "fixture-region") } };
  const transport = vi.fn(async () => { throw new Error("External transport forbidden"); });
  const server = createBusinessHubServer({ repo, appEnv: "development", providerConfig: {}, aiModelContexts: contexts, fetchImpl: transport });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(() => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const scope = { tenantId: a.tenant.id, userId: a.user.id, provider: context.provider, region: context.region };
  async function request(path = "/ai/models", method = "GET", body?: unknown, who: "a" | "b" = "a", tenantId = a.tenant.id) {
    const response = await fetch(`${base}/api/v1/tenants/${tenantId}${path}`, { method,
      headers: { Authorization: `Bearer ${tokens[who]}`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() };
  }
  return { repo, a, b, context, contexts, transport, scope, request };
}

describe("A1 B2 authorized model reads and default settings (offline)", () => {
  it("returns exact IDs/labels and server fallback with zero discovery and zero SQL writes", async () => {
    const f = await fixture(); const prepare = f.repo.db.prepare.bind(f.repo.db); const sql: string[] = [];
    vi.spyOn(f.repo.db, "prepare").mockImplementation(s => { sql.push(s); return prepare(s); });
    const result = await f.request(); expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ eligibleModels: [first, second], effectiveDefault: { ...first, source: "server" }, rememberedModel: null, rememberedUnavailable: false });
    expect(sql.every(s => /^SELECT\b/i.test(s.trim()))).toBe(true); expect(f.transport).not.toHaveBeenCalled();
  });

  it("edits and resets the default without changing either user's accepted pin", async () => {
    const f = await fixture(); const other = { ...f.scope, userId: f.b.user.id };
    for (const scope of [f.scope, other]) await f.repo.acceptAiModelPreference({ ...scope, model: first });
    const result = await f.request("/ai/settings", "PATCH", { defaultModel: second.modelId });
    expect(result.status).toBe(200); expect(result.body.effectiveDefault).toEqual({ ...second, source: "tenant" });
    expect(result.body.rememberedModel).toEqual({ ...first, selectable: true });
    for (const scope of [f.scope, other]) expect(await f.repo.getAiModelPreference(scope)).toEqual({ ...scope, ...first });
    const reset = await f.request("/ai/settings", "PATCH", { defaultModel: null });
    expect(reset.status).toBe(200); expect(reset.body.effectiveDefault.source).toBe("server");
  });

  it("names a retired pin separately, never substitutes or writes, and restores re-eligibility", async () => {
    const f = await fixture(); await f.repo.acceptAiModelPreference({ ...f.scope, model: second });
    f.context.eligibleModels = syntheticPricedModels("fixture-provider", [first], "fixture-region"); const write = vi.spyOn(f.repo, "acceptAiModelPreference");
    const result = await f.request();
    expect(result.body.rememberedModel).toEqual({ ...second, selectable: false });
    expect(result.body.rememberedUnavailable).toBe(true); expect(result.body.eligibleModels).toEqual([first]);
    expect(write).not.toHaveBeenCalled();
    f.context.eligibleModels = syntheticPricedModels("fixture-provider", [first, second], "fixture-region");
    expect((await f.request()).body).toMatchObject({ rememberedModel: { ...second, selectable: true }, rememberedUnavailable: false });
    expect(await f.repo.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...second });
  });

  it("derives every dimension from authorization and server context", async () => {
    const f = await fixture(); await f.repo.acceptAiModelPreference({ ...f.scope, model: second });
    expect((await f.request("/ai/models", "GET", undefined, "b")).body.rememberedModel).toBeNull();
    expect((await f.request("/ai/models", "GET", undefined, "b", f.b.tenant.id)).body.rememberedModel).toBeNull();
    f.context.provider = "other-provider"; expect((await f.request()).body.rememberedModel).toBeNull();
    f.context.provider = f.scope.provider; f.context.region = "other-region";
    expect((await f.request()).body.rememberedModel).toBeNull();
    f.context.region = f.scope.region; expect((await f.request()).body.rememberedModel.modelId).toBe(second.modelId);
    for (const query of ["userId=foreign", "tenantId=foreign", "provider=foreign", "region=foreign"]) {
      expect((await f.request(`/ai/models?${query}`)).status).toBe(422);
    }
    expect((await f.request("/ai/models", "GET", undefined, "a", f.b.tenant.id)).status).toBe(403);
  });

  it.each(["viewer", "reviewer"] as const)("denies list reads for %s before preference access", async role => {
    const f = await fixture(); await f.repo.upsertMemberRole({ tenantId: f.a.tenant.id, email: f.b.user.email, role });
    const read = vi.spyOn(f.repo, "getAiModelPreference");
    expect((await f.request("/ai/models", "GET", undefined, "b")).status).toBe(403); expect(read).not.toHaveBeenCalled();
  });

  it("denies a valid editor settings write before persistence", async () => {
    const f = await fixture(); const write = vi.spyOn(f.repo, "setTenantDefaultModel");
    expect((await f.request("/ai/settings", "PATCH", { defaultModel: second.modelId }, "b")).status).toBe(403);
    expect(write).not.toHaveBeenCalled(); expect(f.transport).not.toHaveBeenCalled();
  });

  it.each(["foreign-model", "fixture-model-1 ", "auto", ""])("rejects unauthorized default %j without persistence or input echo", async model => {
    const f = await fixture(); const write = vi.spyOn(f.repo, "setTenantDefaultModel");
    const result = await f.request("/ai/settings", "PATCH", { defaultModel: model });
    expect(result.status).toBe(422); expect(write).not.toHaveBeenCalled(); expect(f.transport).not.toHaveBeenCalled();
    if (model) expect(JSON.stringify(result.body)).not.toContain(model);
  });

  it("stops stale defaults, empty lists, unconfigured routes and Bailian without selecting another model", async () => {
    const f = await fixture(); await f.repo.setTenantDefaultModel(f.a.tenant.id, "retired-default");
    expect((await f.request()).body).toMatchObject({ effectiveDefault: null, defaultUnavailable: true });
    f.context.eligibleModels = []; expect((await f.request()).body.eligibleModels).toEqual([]);
    f.context.eligibleModels = [first]; f.context.provider = "bailian";
    expect((await f.request()).body.eligibleModels).toEqual([]);
    expect((await f.request("/ai/settings", "PATCH", { defaultModel: first.modelId })).status).toBe(422);
    delete f.contexts[f.a.tenant.id]; expect((await f.request()).body.error.code).toBe("LLM_ROUTE_UNSUPPORTED");
    expect(f.transport).not.toHaveBeenCalled();
  });

  it("has no preference-write endpoint and rejects identity or credential fields on default writes", async () => {
    const f = await fixture(); expect((await f.request("/ai/preference", "PUT", { model: first.modelId })).status).toBe(404);
    for (const field of ["userId", "tenantId", "provider", "region", "apiKey"]) {
      const result = await f.request("/ai/settings", "PATCH", { defaultModel: first.modelId, [field]: "untrusted-marker" });
      expect(result.status).toBe(422); expect(JSON.stringify(result.body)).not.toContain("untrusted-marker");
    }
  });
});
