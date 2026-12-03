import { syntheticPricedModels } from "./synthetic-model-prices.js";
import { randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";
import { AiRequestBudget } from "../src/modules/ai/providers.js";
import { sealAiCredential } from "../src/modules/ai/settings.js";
import { readAiStartupConfig } from "../src/startup-config.js";

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close(); vi.restoreAllMocks(); });
const first = { modelId: "route-server-model", displayName: "Server fixture" };
const second = { modelId: "route-tenant-model", displayName: "Tenant fixture" };
const foreign = { modelId: "route-foreign-model", displayName: "Foreign fixture" };
const paths = ["/suggestions/generate", "/suggestions/batch-generate"];
const input = (path: string, model?: string) => ({ ...(path === paths[0]
  ? { target: { kind: "site", field: "headline" } } : { maxProducts: 2, fields: ["description"] }),
  ...(model === undefined ? {} : { model }) });

async function fixture() {
  const repo = new SqliteRepository(); cleanup.push(() => repo.close());
  const actors = await Promise.all(["a", "b", "c"].map(async name => {
    const actor = await repo.registerUserWithTenant({ email: `${name}@b3-routes.invalid`, password: "synthetic-password", displayName: name, tenantName: name });
    return { ...actor, token: await repo.createSession(actor.user.id, actor.tenant.id) };
  }));
  const [a, b, c] = actors;
  const startup = readAiStartupConfig({ OPENAI_MODEL: first.modelId, ANTHROPIC_MODEL: foreign.modelId,
    AI_TENANT_ROUTES: JSON.stringify(Object.fromEntries(actors.map(actor => [actor.tenant.id,
      { provider: actor === c ? "anthropic" : "openai", region: "global" }]))),
    AI_CREDENTIAL_KEYS: JSON.stringify({ "1": randomBytes(32).toString("hex") }) }, [
    { provider: "openai", region: "global", models: syntheticPricedModels("openai", [first, second]) },
    { provider: "anthropic", region: "global", models: syntheticPricedModels("anthropic", [foreign]) },
    { provider: "openai", region: "other-region", models: [{ modelId: "regional-only", displayName: "Regional fixture" }] },
  ]);
  const keys = actors.map(() => randomBytes(24).toString("hex"));
  const scope = { tenantId: a.tenant.id, userId: a.user.id, provider: "openai", region: "global" };
  const calls: Array<{ owner: number; model: string; host: string }> = [];
  let onCall: (() => Promise<void>) | undefined;
  const transport = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const host = String(url); const anthropic = host === "https://api.anthropic.com/v1/messages";
    expect(anthropic || host === "https://api.openai.com/v1/chat/completions").toBe(true);
    const headers = new Headers(init?.headers);
    const owner = keys.findIndex(key => anthropic ? headers.get("x-api-key") === key : headers.get("Authorization") === `Bearer ${key}`);
    expect(owner >= 0 && (anthropic ? owner === 2 : owner < 2)).toBe(true);
    const body = JSON.parse(String(init?.body)); calls.push({ owner, model: body.model, host });
    await onCall?.();
    const content = JSON.stringify({ content: "Route fixture", rationale: "Offline fixture" });
    return Response.json(anthropic ? { model: body.model, content: [{ type: "text", text: content }], usage: { input_tokens: 10, output_tokens: 5 } }
      : { model: body.model, choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
  });
  const nativeFetch = globalThis.fetch; const external = vi.fn();
  vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
    if (new URL(String(url)).origin !== base) { external(); throw new Error("External egress blocked"); }
    return nativeFetch(url, init);
  });
  const server = createBusinessHubServer({ repo, ...startup, providerConfig: { allowMockFallback: false }, fetchImpl: transport });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  cleanup.push(async () => { await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }); expect(external).not.toHaveBeenCalled(); });
  async function request(path: string, body?: unknown, actor = a, tenantId = actor.tenant.id) {
    const response = await fetch(`${base}/api/v1/tenants/${tenantId}${path}`, {
      method: body === undefined ? "GET" : path === "/ai/settings" ? "PATCH" : "POST",
      headers: { Authorization: `Bearer ${actor.token}`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const payload = await response.json();
    expect(keys.some(key => JSON.stringify(payload).includes(key))).toBe(false);
    return { status: response.status, body: payload };
  }
  for (const [i, actor] of actors.entries()) {
    expect((await request("/ai/settings", { provider: i === 2 ? "anthropic" : "openai", region: "global", apiKey: keys[i] }, actor)).status).toBe(200);
    const ws = await repo.getWorkspace(actor.tenant.id);
    for (const product of ws.state.products) product.description = "";
    await repo.saveWorkspace({ tenantId: actor.tenant.id, state: ws.state, actorId: actor.user.id, eventType: "fixture", traceId: "fixture" });
  }
  expect(transport).not.toHaveBeenCalled();
  return { repo, a, b, c, startup, scope, request, calls, transport,
    set onCall(value: (() => Promise<void>) | undefined) { onCall = value; } };
}

describe("B3-S2 authenticated route boundaries (offline)", () => {
  it.each(paths)("uses distinct tenant/server defaults and resets legacy omitted model at %s", async path => {
    const f = await fixture();
    await f.repo.acceptAiModelPreference({ ...f.scope, model: first });
    expect((await f.request("/ai/settings", { defaultModel: second.modelId })).status).toBe(200);
    const accept = vi.spyOn(f.repo, "acceptAiModelPreference");
    const settings = vi.spyOn(f.repo, "saveTenantAiSettings");
    expect((await f.request("/ai/models")).body.effectiveDefault).toEqual({ ...second, source: "tenant" });
    for (let i = 0; i < 2; i++) {
      expect((await f.request(path, input(path))).status).toBe(201);
      expect(await f.repo.getAiModelPreference(f.scope)).toBeNull();
    }
    expect((await f.request("/ai/settings", { defaultModel: null })).status).toBe(200);
    expect((await f.request("/ai/models")).body.effectiveDefault).toEqual({ ...first, source: "server" });
    expect((await f.request(path, input(path))).status).toBe(201);
    expect(f.calls.map(call => call.model)).toEqual(path === paths[0]
      ? [second.modelId, second.modelId, first.modelId]
      : [second.modelId, second.modelId, second.modelId, second.modelId, first.modelId, first.modelId]);
    expect(accept).toHaveBeenCalledTimes(3);
    expect(accept.mock.calls.every(([value]) => !Object.hasOwn(value, "model"))).toBe(true);
    expect(settings).not.toHaveBeenCalled();
  });

  it.each(paths.flatMap(path => ["select", "reset"].map(recovery => ({ path, recovery }))))("retains a retired pin until accepted $recovery at $path", async ({ path, recovery }) => {
    const f = await fixture(); await f.repo.acceptAiModelPreference({ ...f.scope, model: second });
    f.startup.aiConfiguredRoutes!.find(route => route.provider === "openai")!.eligibleModels = syntheticPricedModels("openai", [first]);
    const accept = vi.spyOn(f.repo, "acceptAiModelPreference");
    const reserve = vi.spyOn(AiRequestBudget.prototype, "reserve");
    const attempt = vi.spyOn(f.repo, "recordAiAttempt");
    const sql: string[] = []; const prepare = f.repo.db.prepare.bind(f.repo.db);
    const statement = vi.spyOn(f.repo.db, "prepare").mockImplementation(value => { sql.push(value); return prepare(value); });
    for (let i = 0; i < 2; i++) {
      const read = await f.request("/ai/models"); expect(read.status).toBe(200);
      expect(read.body).toMatchObject({ rememberedModel: { ...second, selectable: false }, rememberedUnavailable: true, eligibleModels: [first] });
    }
    expect(sql.every(value => /^SELECT\b/i.test(value.trim()))).toBe(true); statement.mockRestore();
    for (const entry of paths) {
      const rejected = await f.request(entry, input(entry, second.modelId));
      expect(rejected.status).toBe(409); expect(rejected.body.error.code).toBe("LLM_MODEL_NOT_ALLOWED");
    }
    expect(await f.repo.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...second });
    expect(await f.repo.getTodayAiSpendMicros(f.a.tenant.id)).toBe(0);
    expect(accept).not.toHaveBeenCalled(); expect(reserve).not.toHaveBeenCalled();
    expect(attempt).not.toHaveBeenCalled(); expect(f.transport).not.toHaveBeenCalled();
    expect((await f.request(path, input(path, recovery === "select" ? first.modelId : undefined))).status).toBe(201);
    expect(await f.repo.getAiModelPreference(f.scope)).toEqual(recovery === "select" ? { ...f.scope, ...first } : null);
    expect(accept).toHaveBeenCalledTimes(1);
  });

  it.each(paths)("keeps a captured batch after a later accepted pin via %s", async laterPath => {
    const f = await fixture(); const accept = vi.spyOn(f.repo, "acceptAiModelPreference");
    f.onCall = async () => {
      f.onCall = undefined;
      expect(await f.repo.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...second });
      expect((await f.request(laterPath, input(laterPath, first.modelId))).status).toBe(201);
    };
    expect((await f.request(paths[1], input(paths[1], second.modelId))).status).toBe(201);
    expect(f.calls.map(call => call.model)).toEqual(laterPath === paths[0]
      ? [second.modelId, first.modelId, second.modelId]
      : [second.modelId, first.modelId, first.modelId, second.modelId]);
    expect(accept.mock.calls.map(([value]) => value.model?.modelId)).toEqual([second.modelId, first.modelId]);
    expect(await f.repo.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...first });
  });

  it.each(["viewer", "reviewer"] as const)("denies an authenticated %s before preference or budget access", async role => {
    const f = await fixture(); await f.repo.upsertMemberRole({ tenantId: f.a.tenant.id, email: f.b.user.email, role });
    const read = vi.spyOn(f.repo, "getAiModelPreference"); const accept = vi.spyOn(f.repo, "acceptAiModelPreference");
    const reserve = vi.spyOn(AiRequestBudget.prototype, "reserve"); const attempt = vi.spyOn(f.repo, "recordAiAttempt");
    const spend = vi.spyOn(f.repo, "getTodayAiSpendMicros");
    for (const path of paths) expect((await f.request(path, input(path, second.modelId), f.b, f.a.tenant.id)).status).toBe(403);
    expect(read).not.toHaveBeenCalled(); expect(accept).not.toHaveBeenCalled(); expect(reserve).not.toHaveBeenCalled();
    expect(attempt).not.toHaveBeenCalled(); expect(spend).not.toHaveBeenCalled(); expect(f.transport).not.toHaveBeenCalled();
  });

  it("rejects foreign models and access, drops forged scope, and binds each tenant's own credential and official host", async () => {
    const f = await fixture(); const accept = vi.spyOn(f.repo, "acceptAiModelPreference");
    const reserve = vi.spyOn(AiRequestBudget.prototype, "reserve"); const attempt = vi.spyOn(f.repo, "recordAiAttempt");
    for (const path of paths) {
      expect((await f.request(path, input(path, second.modelId), f.b, f.a.tenant.id)).status).toBe(403);
      for (const model of [foreign.modelId, "regional-only"]) {
        const denied = await f.request(path, input(path, model));
        expect(denied.status).toBe(409); expect(denied.body.error.code).toBe("LLM_MODEL_NOT_ALLOWED");
      }
      expect((await f.request(path, { ...input(path, second.modelId), provider: "anthropic" })).status).toBe(409);
    }
    expect(accept).not.toHaveBeenCalled(); expect(reserve).not.toHaveBeenCalled(); expect(attempt).not.toHaveBeenCalled(); expect(f.transport).not.toHaveBeenCalled();
    for (const path of paths) for (const [i, actor] of [f.a, f.b, f.c].entries()) {
      const model = i === 2 ? foreign : second;
      expect((await f.request(path, { ...input(path, model.modelId), tenantId: "forged", userId: "forged", region: "other-region", apiKey: "discarded", baseUrl: "https://foreign.invalid" }, actor)).status).toBe(201);
      const count = path === paths[0] ? 1 : 2;
      expect(f.calls.slice(-count).every(call => call.owner === i && call.model === model.modelId)).toBe(true);
      expect(await f.repo.getAiModelPreference({ tenantId: actor.tenant.id, userId: actor.user.id, provider: i === 2 ? "anthropic" : "openai", region: "global" })).toEqual({ tenantId: actor.tenant.id, userId: actor.user.id, provider: i === 2 ? "anthropic" : "openai", region: "global", ...model });
    }
  });

  it.each(["tenant", "region"])("rejects a credential envelope bound to another %s before acceptance", async dimension => {
    const f = await fixture(); const original = (await f.repo.getTenantAiSettings(f.a.tenant.id))!;
    const encryptedCredential = dimension === "tenant" ? original.encryptedCredential
      : sealAiCredential(f.b.tenant.id, "openai", "other-region", randomBytes(24).toString("hex"), f.startup.aiCredentialKeys);
    await f.repo.saveTenantAiSettings(f.b.tenant.id, { ...original, encryptedCredential });
    const accept = vi.spyOn(f.repo, "acceptAiModelPreference"); const reserve = vi.spyOn(AiRequestBudget.prototype, "reserve");
    const attempt = vi.spyOn(f.repo, "recordAiAttempt");
    for (const path of paths) {
      const result = await f.request(path, input(path, second.modelId), f.b);
      expect(result.status).toBe(503); expect(result.body.error.code).toBe("LLM_CREDENTIAL_UNAVAILABLE");
    }
    expect(accept).not.toHaveBeenCalled(); expect(reserve).not.toHaveBeenCalled(); expect(attempt).not.toHaveBeenCalled(); expect(f.transport).not.toHaveBeenCalled();
    expect(await f.repo.getTodayAiSpendMicros(f.b.tenant.id)).toBe(0);
  });
});
