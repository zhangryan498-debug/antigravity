import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AiRequestBudget } from "../src/modules/ai/providers.js";
import { randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";
import { readAiStartupConfig } from "../src/startup-config.js";

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close(); vi.restoreAllMocks(); });
const first = { modelId: "synthetic-first", displayName: "First fixture" };
const second = { modelId: "synthetic-second", displayName: "Second fixture" };
const paths = ["/suggestions/generate", "/suggestions/batch-generate"];
const providers = ["openai", "anthropic", "gemini"] as const;

async function fixture(shape = "ordinary", provider: typeof providers[number] = "openai") {
  const dir = await mkdtemp(join(tmpdir(), "b3-acceptance-"));
  cleanup.push(() => rm(dir, { recursive: true, force: true }));
  const dbPath = join(dir, "acceptance.sqlite");
  const repo = new SqliteRepository(dbPath);
  cleanup.push(() => repo.close());
  const { user, tenant } = await repo.registerUserWithTenant({ email: "b3@fixture.invalid", password: "synthetic-password", displayName: "B3", tenantName: "B3" });
  const token = await repo.createSession(user.id, tenant.id);
  const scope = { tenantId: tenant.id, userId: user.id, provider, region: "global" };
  const ws = await repo.getWorkspace(tenant.id);
  for (const product of ws.state.products) { product.description = ""; product.seoTitle = ""; }
  await repo.saveWorkspace({ tenantId: tenant.id, state: ws.state, actorId: user.id, eventType: "fixture", traceId: "fixture" });
  const key = `${shape === "ordinary" ? "sk-" : "sk-sp-"}${randomBytes(24).toString("hex")}`;
  const startup = readAiStartupConfig({ [provider.toUpperCase() + "_MODEL"]: first.modelId,
    AI_TENANT_ROUTES: JSON.stringify({ [tenant.id]: { provider, region: "global" } }),
    AI_CREDENTIAL_KEYS: JSON.stringify({ "1": randomBytes(32).toString("hex") }) },
  [{ provider, region: "global", models: [first, second] }]);
  const models: string[] = [];
  let deny = 0;
  let identity: "exact" | "missing" | "mismatch" = "exact";
  let responseBody: ((model: string) => unknown) | undefined;
  let onCall: (() => Promise<void>) | undefined;
  const transport = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    const model = provider === "gemini" ? decodeURIComponent(String(url).split("/models/")[1].split(":")[0]) : body.model;
    expect(String(url)).toBe(provider === "openai" ? "https://api.openai.com/v1/chat/completions" : provider === "anthropic" ? "https://api.anthropic.com/v1/messages" : `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`);
    expect(new Headers(init?.headers).get(provider === "openai" ? "Authorization" : provider === "anthropic" ? "x-api-key" : "x-goog-api-key") === (provider === "openai" ? `Bearer ${key}` : key)).toBe(true);
    models.push(model);
    const pin = await repo.getAiModelPreference(scope);
    expect(pin?.modelId ?? null).toBe(model === second.modelId ? second.modelId : null);
    await onCall?.();
    if (responseBody) return Response.json(responseBody(model));
    return deny ? new Response("denied", { status: deny }) : Response.json({ ...(identity === "missing" ? {} : { model: identity === "mismatch" ? "untrusted-identity" : model }),
      choices: [{ message: { content: JSON.stringify({ content: "Fixture result", rationale: "Fixture" }) } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 } });
  });
  const nativeFetch = globalThis.fetch;
  const external = vi.fn();
  vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
    if (new URL(String(url)).hostname !== "127.0.0.1") { external(); throw new Error("External egress blocked"); }
    return nativeFetch(url, init);
  });
  const server = createBusinessHubServer({ repo, ...startup, providerConfig: { allowMockFallback: false }, fetchImpl: transport });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  cleanup.push(async () => { await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }); expect(external).not.toHaveBeenCalled(); });
  const request = async (path: string, body: unknown, auth = token) => {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant.id}${path}`, {
      method: path === "/ai/settings" ? "PATCH" : "POST",
      headers: { Authorization: `Bearer ${auth}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const payload = await response.json();
    expect(JSON.stringify(payload).includes(key)).toBe(false);
    return { status: response.status, body: payload };
  };
  expect((await request("/ai/settings", { provider, region: "global", apiKey: key })).status).toBe(200);
  expect(transport).not.toHaveBeenCalled();
  const input = (path: string, model?: unknown) => ({ ...(path === paths[0] ? { target: { kind: "site", field: "headline" } } : { maxProducts: 1 }),
    ...(model === undefined ? {} : { model }) });
  return { repo, dbPath, scope, tenant, transport, models, request, input, set deny(value: number) { deny = value; },
    set identity(value: "exact" | "missing" | "mismatch") { identity = value; },
    set responseBody(value: (model: string) => unknown) { responseBody = value; },
    set onCall(value: (() => Promise<void>) | undefined) { onCall = value; } };
}

describe("B3 authenticated acceptance and captured generation (offline)", () => {
  const failures = ["null-envelope", "array-envelope", "primitive-envelope", "missing-identity", "mismatched-identity", "malformed-content", "non-string-content", "non-numeric-usage", "negative-usage"];
  it.each(providers.flatMap(provider => paths.flatMap(path => [true, false].flatMap(explicit => failures.map(failure => ({ provider, path, explicit, failure }))))))(
    "SQLite attributes one safe 502: $provider $path explicit=$explicit $failure", async ({ provider, path, explicit, failure }) => {
      const f = await fixture("ordinary", provider);
      await f.repo.acceptAiModelPreference({ ...f.scope, model: explicit ? first : second });
      f.responseBody = model => {
        if (failure === "null-envelope") return null;
        if (failure === "array-envelope") return [];
        if (failure === "primitive-envelope") return "untrusted-upstream-content";
        const text = failure === "non-string-content" ? 123 : JSON.stringify({ content: "Fixture result", rationale: "Fixture" });
        const usage = failure === "non-numeric-usage" ? {} : failure === "negative-usage" ? -1 : 10;
        const identityValue = failure === "missing-identity" ? undefined : failure === "mismatched-identity" ? "untrusted-upstream-content" : model;
        return provider === "openai" ? { model: identityValue, choices: failure === "malformed-content" ? [null] : [{ message: { content: text } }], usage: { prompt_tokens: usage, completion_tokens: 5 } }
          : provider === "anthropic" ? { model: identityValue, content: failure === "malformed-content" ? [null] : [{ type: "text", text }], usage: { input_tokens: usage, output_tokens: 5 } }
            : { modelVersion: identityValue, candidates: failure === "malformed-content" ? [null] : [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: usage, candidatesTokenCount: 5 } };
      };
      const response = await f.request(path, f.input(path, explicit ? second.modelId : undefined));
      const code = failure.endsWith("identity") ? "PROVIDER_IDENTITY_INVALID" : "OUTPUT_SCHEMA_INVALID";
      expect(response.status).toBe(502); expect(response.body.error.code).toBe(code);
      expect(response.body.suggestion).toBeUndefined(); expect(response.body.suggestions).toBeUndefined();
      expect(JSON.stringify(response.body)).not.toContain("untrusted-upstream-content");
      const reopened = new SqliteRepository(f.dbPath);
      try {
        expect(await reopened.getAiModelPreference(f.scope)).toEqual(explicit ? { ...f.scope, ...second } : null);
        expect(await reopened.listSuggestions(f.tenant.id, 50)).toHaveLength(0);
        const rows = reopened.db.prepare("SELECT provider, model, status, error_code, input_tokens, output_tokens, estimated_usd_micros FROM ai_attempts WHERE tenant_id = ?").all(f.tenant.id);
        expect(rows).toHaveLength(1);
        expect({ ...rows[0] }).toEqual({ provider, model: explicit ? second.modelId : first.modelId, status: "failed", error_code: code, input_tokens: 0, output_tokens: 0, estimated_usd_micros: 0 });
        console.log(JSON.stringify({ scope: "sqlite-attribution", provider, path, explicit, failure, status: response.status, stubCalls: f.transport.mock.calls.length, pin: explicit ? second.modelId : null, rows, suggestions: 0, externalCalls: 0 }));
      } finally { await reopened.close(); }
      expect(f.transport).toHaveBeenCalledTimes(1);
      expect(f.models).toEqual([explicit ? second.modelId : first.modelId]);
    });

  it.each(["ordinary", "token-plan"])("accepts %s credentials equally for single, batch, remembered pin and reset", async shape => {
    const f = await fixture(shape);
    for (const path of paths) {
      const accept = vi.spyOn(f.repo, "acceptAiModelPreference");
      for (let repeat = 0; repeat < 2; repeat++) {
        expect((await f.request(path, f.input(path, second.modelId))).status).toBe(201);
        expect(await f.repo.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...second });
      }
      for (let repeat = 0; repeat < 2; repeat++) {
        expect((await f.request(path, f.input(path))).status).toBe(201);
        expect(await f.repo.getAiModelPreference(f.scope)).toBeNull();
      }
      expect(accept).toHaveBeenCalledTimes(4); accept.mockRestore();
    }
  });

  it.each(paths)("pins an explicit default and resets to the tenant default at %s", async path => {
    const f = await fixture();
    // This fixture's transport checks the committed selection before returning a response.
    await f.repo.setTenantDefaultModel(f.tenant.id, second.modelId);
    expect((await f.request(path, f.input(path, second.modelId))).status).toBe(201);
    await f.repo.setTenantDefaultModel(f.tenant.id, first.modelId);
    expect((await f.request(path, f.input(path))).status).toBe(201);
    expect(await f.repo.getAiModelPreference(f.scope)).toBeNull();
    expect(f.models).toContain(first.modelId);
  });

  it.each(paths)("rejects invalid models, stale defaults, budget, circuit and unauthorized requests before acceptance at %s", async path => {
    const f = await fixture();
    await f.repo.acceptAiModelPreference({ ...f.scope, model: second });
    const accept = vi.spyOn(f.repo, "acceptAiModelPreference");
    const attempt = vi.spyOn(f.repo, "recordAiAttempt");
    for (const model of [null, "", " ", 7, {}, [], "retired", "other-region"]) {
      const response = await f.request(path, f.input(path, model));
      expect(response.status).toBe(409); expect(response.body.error.code).toBe("LLM_MODEL_NOT_ALLOWED");
    }
    await f.repo.setTenantDefaultModel(f.tenant.id, "stale-default");
    expect((await f.request(path, f.input(path))).body.error.code).toBe("LLM_MODEL_UNAVAILABLE");
    expect((await f.request(path, f.input(path, second.modelId), "invalid-token")).status).toBe(401);
    expect(accept).not.toHaveBeenCalled();
    await f.repo.updateTenantBudget(f.tenant.id, { dailyBudgetUsdMicros: 0 });
    expect((await f.request(path, f.input(path, second.modelId))).body.error.code).toBe("BUDGET_EXCEEDED");
    await f.repo.updateTenantBudget(f.tenant.id, { dailyBudgetUsdMicros: 2000000, aiCircuitOpen: true });
    expect((await f.request(path, f.input(path, second.modelId))).body.error.code).toBe("AI_CIRCUIT_OPEN");
    expect(await f.repo.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...second });
    expect(await f.repo.getTodayAiSpendMicros(f.tenant.id)).toBe(0);
    expect(attempt).not.toHaveBeenCalled(); expect(f.transport).not.toHaveBeenCalled();
  });

  it.each(paths.flatMap(path => [true, false].map(explicit => ({ path, explicit }))))("rolls back SQLite and reuses the last slot: $path explicit=$explicit", async ({ path, explicit }) => {
    const f = await fixture();
    await f.repo.acceptAiModelPreference({ ...f.scope, model: second });
    const budget = new AiRequestBudget();
    for (let i = 0; i < 59; i++) budget.consume(f.tenant.id);
    const reserve = budget.reserve.bind(budget);
    vi.spyOn(AiRequestBudget.prototype, "reserve").mockImplementation(reserve);
    const attempt = vi.spyOn(f.repo, "recordAiAttempt");
    const exec = f.repo.db.exec.bind(f.repo.db);
    const statements: string[] = [];
    const fault = vi.spyOn(f.repo.db, "exec").mockImplementation(sql => {
      statements.push(sql); if (sql === "COMMIT") throw new Error("Synthetic commit fault"); exec(sql);
    });
    expect((await f.request(path, f.input(path, explicit ? first.modelId : undefined))).status).toBe(500);
    fault.mockRestore();
    expect(statements).toEqual(["BEGIN IMMEDIATE", "COMMIT", "ROLLBACK"]);
    expect(f.repo.db.isTransaction).toBe(false);
    const reopened = new SqliteRepository(f.dbPath);
    try { expect(await reopened.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...second }); } finally { await reopened.close(); }
    expect(await f.repo.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...second });
    expect(await f.repo.getTodayAiSpendMicros(f.tenant.id)).toBe(0);
    expect(attempt).not.toHaveBeenCalled(); expect(f.transport).not.toHaveBeenCalled();
    expect((await f.request(path, { ...f.input(path), fields: ["description"] })).status).toBe(201);
    expect(f.transport).toHaveBeenCalledTimes(1);
    expect(() => reserve(f.tenant.id)).toThrow("limit reached");
  });

  it.each(["tenant", "global"].flatMap(limit => paths.flatMap(path => [true, false].map(explicit => ({ limit, path, explicit })))))("rejects local $limit 429 before acceptance: $path explicit=$explicit", async ({ limit, path, explicit }) => {
    const f = await fixture();
    await f.repo.acceptAiModelPreference({ ...f.scope, model: first });
    const budget = new AiRequestBudget();
    const reserve = budget.reserve.bind(budget);
    if (limit === "tenant") for (let i = 0; i < 59; i++) budget.consume(f.tenant.id);
    else for (let i = 0; i < 1023; i++) budget.consume(`occupied-${i}`);
    const freeOne = reserve(limit === "tenant" ? f.tenant.id : "last-occupied");
    vi.spyOn(AiRequestBudget.prototype, "reserve").mockImplementation(reserve);
    const accept = vi.spyOn(f.repo, "acceptAiModelPreference");
    const attempt = vi.spyOn(f.repo, "recordAiAttempt");
    const response = await f.request(path, f.input(path, explicit ? second.modelId : undefined));
    expect(response.status).toBe(429); expect(response.body.error.code).toBe("PROVIDER_RATE_LIMITED");
    expect(await f.repo.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...first });
    expect(await f.repo.getTodayAiSpendMicros(f.tenant.id)).toBe(0);
    expect(accept).not.toHaveBeenCalled(); expect(attempt).not.toHaveBeenCalled(); expect(f.transport).not.toHaveBeenCalled();
    freeOne();
    expect(() => reserve(f.tenant.id)).not.toThrow();
    expect(() => reserve(limit === "tenant" ? f.tenant.id : "new-tenant")).toThrow();
  });

  it("releases only its reservation, once, and never deletes a replacement window", () => {
    const budget = new AiRequestBudget();
    const release = budget.reserve("concurrent");
    budget.consume("concurrent"); release(); release();
    for (let i = 1; i < 60; i++) budget.consume("concurrent");
    expect(() => budget.consume("concurrent")).toThrow("limit reached");
    const now = Date.now(); const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    const stale = budget.reserve("expired"); clock.mockReturnValue(now + 60_001);
    budget.consume("expired"); stale();
    for (let i = 1; i < 60; i++) budget.consume("expired");
    expect(() => budget.consume("expired")).toThrow("limit reached");
  });

  it.each([403, 429, 503].flatMap(status => paths.flatMap(path => [true, false].map(explicit => ({ status, path, explicit })))))("preserves acceptance after upstream $status: $path explicit=$explicit", async ({ status, path, explicit }) => {
    const f = await fixture(); f.deny = status;
    const attempt = vi.spyOn(f.repo, "recordAiAttempt");
    await f.repo.acceptAiModelPreference({ ...f.scope, model: first });
    const response = await f.request(path, f.input(path, explicit ? second.modelId : undefined));
    expect(attempt).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ provider: "openai", model: explicit ? second.modelId : first.modelId, status: "failed" }));
    expect(response.status).toBe(502); expect(response.body.error.code).toBe("PROVIDER_HTTP_ERROR");
    expect(response.body.suggestion).toBeUndefined(); expect(response.body.suggestions).toBeUndefined();
    expect(await f.repo.getAiModelPreference(f.scope)).toEqual(explicit ? { ...f.scope, ...second } : null);
    expect(f.transport).toHaveBeenCalledTimes(1);
  });

  it.each(paths.flatMap(path => ["ordinary", "token-plan"].flatMap(shape => ["missing", "mismatch"].map(identity => ({ path, shape, identity })))))("rejects $identity upstream identity at $path with $shape credential", async ({ path, shape, identity }) => {
    const f = await fixture(shape); f.identity = identity as "missing" | "mismatch";
    const attempt = vi.spyOn(f.repo, "recordAiAttempt");
    const response = await f.request(path, f.input(path, second.modelId));
    expect(response.status).toBe(502); expect(response.body.error.code).toBe("PROVIDER_IDENTITY_INVALID");
    expect(response.body.suggestion).toBeUndefined(); expect(response.body.suggestions).toBeUndefined();
    expect(await f.repo.listSuggestions(f.tenant.id, 50)).toHaveLength(0);
    expect(await f.repo.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...second });
    expect(attempt).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ provider: "openai", model: second.modelId, status: "failed", errorCode: "PROVIDER_IDENTITY_INVALID" }));
    expect(JSON.stringify(response.body)).not.toContain("untrusted-identity");
    expect(f.transport).toHaveBeenCalledTimes(1);
  });

  it("preserves no-op batch acceptance without a request reservation", async () => {
    const f = await fixture();
    const ws = await f.repo.getWorkspace(f.tenant.id);
    for (const product of ws.state.products) { product.description = "filled"; product.seoTitle = "filled"; }
    await f.repo.saveWorkspace({ tenantId: f.tenant.id, state: ws.state, actorId: f.scope.userId, eventType: "fixture", traceId: "fixture" });
    const accept = vi.spyOn(f.repo, "acceptAiModelPreference");
    const reserve = vi.spyOn(AiRequestBudget.prototype, "reserve");
    expect((await f.request(paths[1], { model: second.modelId })).status).toBe(201);
    expect(await f.repo.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...second });
    expect(accept).toHaveBeenCalledTimes(1); expect(reserve).not.toHaveBeenCalled(); expect(f.transport).not.toHaveBeenCalled();
  });

  it("keeps acceptance when a later batch item fails", async () => {
    const f = await fixture();
    const accept = vi.spyOn(f.repo, "acceptAiModelPreference");
    const reserve = vi.spyOn(AiRequestBudget.prototype, "reserve");
    f.onCall = async () => { if (f.models.length === 2) f.deny = 503; };
    const response = await f.request(paths[1], { maxProducts: 2, model: second.modelId });
    expect(response.status).toBe(502);
    expect(await f.repo.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...second });
    expect(f.transport).toHaveBeenCalledTimes(2); expect(reserve).toHaveBeenCalledTimes(2);
    expect(accept).toHaveBeenCalledTimes(1);
    expect(await f.repo.listSuggestions(f.tenant.id, 50)).toHaveLength(1);
  });

  it("captures one model and performs one preference operation while the batch default changes", async () => {
    const f = await fixture();
    const accept = vi.spyOn(f.repo, "acceptAiModelPreference");
    const settings = vi.spyOn(f.repo, "saveTenantAiSettings");
    const reserve = vi.spyOn(AiRequestBudget.prototype, "reserve");
    f.onCall = async () => { await f.repo.setTenantDefaultModel(f.tenant.id, second.modelId); };
    expect((await f.request(paths[1], { maxProducts: 2 })).status).toBe(201);
    expect(f.models.length).toBeGreaterThan(1); expect(new Set(f.models)).toEqual(new Set([first.modelId]));
    expect(accept).toHaveBeenCalledTimes(1); expect(settings).not.toHaveBeenCalled();
    expect(reserve).toHaveBeenCalledTimes(f.transport.mock.calls.length);
  });
});
