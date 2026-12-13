import { DatabaseSync } from "node:sqlite";
import { syntheticPricedModels } from "./synthetic-model-prices.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AiRequestBudget } from "../src/modules/ai/providers.js";
import { randomBytes } from "node:crypto";
import { IncomingMessage, ServerResponse, type RequestListener } from "node:http";
import { Socket, type AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { beginAiModelGeneration, SqliteRepository } from "../src/db/repository.js";
import { readAiStartupConfig } from "../src/startup-config.js";

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close(); vi.restoreAllMocks(); });
const first = { modelId: "synthetic-first", displayName: "First fixture" };
const second = { modelId: "synthetic-second", displayName: "Second fixture" };
const paths = ["/suggestions/generate", "/suggestions/batch-generate"];
const providers = ["openai", "anthropic", "gemini"] as const;

describe("B3-S3 round 3 startup route parity (offline)", () => {
  it.each(["missing", "foreign-region"])("shares current rates across tenant modes: %s", async kind => {
    const dir = await mkdtemp(join(tmpdir(), "b3-tenant-parity-"));
    cleanup.push(() => rm(dir, { recursive: true, force: true }));
    const dbPath = join(dir, "parity.sqlite");
    const repo = new SqliteRepository(dbPath);
    cleanup.push(() => repo.close());
    const tenants = [];
    for (const mode of ["env-only", "stored-settings", "unconfigured"]) {
      const { user, tenant } = await repo.registerUserWithTenant({ email: `${mode}@fixture.invalid`,
        password: "synthetic-password", displayName: mode, tenantName: mode });
      const token = await repo.createSession(user.id, tenant.id);
      const workspace = await repo.getWorkspace(tenant.id);
      for (const product of workspace.state.products) product.description = "";
      await repo.saveWorkspace({ tenantId: tenant.id, state: workspace.state, actorId: user.id, eventType: "fixture", traceId: "fixture" });
      tenants.push({ mode, id: tenant.id, token });
    }
    const startup = readAiStartupConfig({ OPENAI_MODEL: first.modelId,
      AI_TENANT_ROUTES: JSON.stringify({ [tenants[0].id]: { provider: "openai", region: "global" } }),
      AI_CREDENTIAL_KEYS: JSON.stringify({ "1": randomBytes(32).toString("hex") }) },
    [{ provider: "openai", region: "global", models: syntheticPricedModels("openai", [first, second]) }]);
    const route = startup.aiConfiguredRoutes!.find(item => item.provider === "openai")!;
    expect(startup.aiModelConfiguration![tenants[0].id]).toBe(route);
    expect(Object.hasOwn(startup.aiModelConfiguration!, tenants[2].id)).toBe(false);
    const option = route.eligibleModels.find(item => item.modelId === second.modelId)!;
    const originalPrice = option.price!;
    const serverKey = randomBytes(24).toString("hex"), tenantKey = randomBytes(24).toString("hex");
    const credentials: string[] = [];
    let onCall: (() => void) | undefined;
    const transport = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(String(url)).toBe("https://api.openai.com/v1/chat/completions");
      const auth = new Headers(init?.headers).get("Authorization");
      const mode = auth === `Bearer ${serverKey}` ? "env-only" : auth === `Bearer ${tenantKey}` ? "stored-settings" : "unknown";
      expect(mode).not.toBe("unknown"); credentials.push(mode);
      onCall?.();
      return Response.json(usageEnvelope("openai", JSON.parse(String(init?.body)).model, 13, 29));
    });
    const server = createBusinessHubServer({ repo, ...startup, appEnv: "development",
      providerConfig: { allowMockFallback: false, openaiApiKey: serverKey, openaiModel: first.modelId,
        openaiBaseUrl: "https://api.openai.com/v1" }, fetchImpl: transport });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    cleanup.push(() => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const nativeFetch = globalThis.fetch;
    const external = vi.fn();
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      if (new URL(String(url)).origin !== origin) { external(); throw new Error("External egress blocked"); }
      return nativeFetch(url, init);
    });
    const request = async (tenant: typeof tenants[number], path: string, body?: unknown) => {
      const result = await fetch(`${origin}/api/v1/tenants/${tenant.id}${path}`, {
        method: body === undefined ? "GET" : path === "/ai/settings" ? "PATCH" : "POST",
        headers: { Authorization: `Bearer ${tenant.token}`, "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const payload = await result.json();
      expect(JSON.stringify(payload)).not.toContain(serverKey); expect(JSON.stringify(payload)).not.toContain(tenantKey);
      return { status: result.status, body: payload };
    };
    const single = { target: { kind: "site", field: "headline" } };
    const batch = { maxProducts: 2, fields: ["description"] };
    expect((await request(tenants[2], "/ai/models")).body.error.code).toBe("LLM_ROUTE_UNSUPPORTED");
    expect((await request(tenants[2], paths[0], { ...single, model: second.modelId })).body.error.code).toBe("LLM_MODEL_NOT_ALLOWED");
    expect(transport).not.toHaveBeenCalled();
    expect((await request(tenants[1], "/ai/settings", { provider: "openai", region: "global", apiKey: tenantKey })).status).toBe(200);
    for (const tenant of tenants.slice(0, 2)) {
      Object.assign(option, { price: originalPrice });
      expect((await request(tenant, "/ai/settings", { defaultModel: second.modelId })).status).toBe(200);
      const initial = await request(tenant, paths[0], { ...single, model: second.modelId });
      expect(initial.status).toBe(201); expect(initial.body.suggestion.cost.estimatedUsdMicros).toBe(358);
      onCall = () => { Object.assign(option, { price: { ...originalPrice, inputUsdMicrosPerMillionTokens: 6_000_000 } }); };
      const inflight = await request(tenant, paths[1], { ...batch, model: second.modelId });
      onCall = undefined;
      expect(inflight.status).toBe(201);
      expect(inflight.body.suggestions.map((s: { cost: { estimatedUsdMicros: number } }) => s.cost.estimatedUsdMicros)).toEqual([358, 358]);
    }
    for (const tenant of tenants.slice(0, 2)) {
      const changed = await request(tenant, paths[0], { ...single, model: second.modelId });
      expect(changed.status).toBe(201); expect(changed.body.suggestion.cost.estimatedUsdMicros).toBe(397);
      const disk = new DatabaseSync(dbPath, { readOnly: true });
      try {
        const rows = disk.prepare("SELECT estimated_usd_micros, pricing_json FROM ai_attempts WHERE tenant_id = ? ORDER BY rowid").all(tenant.id);
        expect(rows.map(row => row.estimated_usd_micros)).toEqual([358, 358, 358, 397]);
        expect(rows.map(row => JSON.parse(String(row.pricing_json)).inputUsdMicrosPerMillionTokens)).toEqual([3_000_000, 3_000_000, 3_000_000, 6_000_000]);
      } finally { disk.close(); }
    }
    Object.assign(option, { price: kind === "missing" ? undefined : { ...originalPrice, region: "other-region" } });
    const beforeCalls = transport.mock.calls.length;
    const beforeRows = repo.db.prepare("SELECT COUNT(*) AS n FROM ai_attempts").get()!.n;
    for (const tenant of tenants.slice(0, 2)) {
      const list = await request(tenant, "/ai/models");
      expect(list.status).toBe(200);
      expect(list.body).toMatchObject({ eligibleModels: [first], rememberedModel: { ...second, selectable: false },
        rememberedUnavailable: true, defaultUnavailable: true, effectiveDefault: null });
      const patch = await request(tenant, "/ai/settings", { defaultModel: second.modelId });
      expect(patch.status).toBe(422); expect(patch.body.error.code).toBe("LLM_MODEL_NOT_ALLOWED");
      for (const [path, input] of [[paths[0], single], [paths[1], batch]] as const) for (const explicit of [true, false]) {
        const result = await request(tenant, path, { ...input, ...(explicit ? { model: second.modelId } : {}) });
        expect(result.status).toBe(409);
        expect(result.body.error.code).toBe(explicit ? "LLM_MODEL_NOT_ALLOWED" : "LLM_MODEL_UNAVAILABLE");
      }
    }
    expect(transport).toHaveBeenCalledTimes(beforeCalls);
    expect(repo.db.prepare("SELECT COUNT(*) AS n FROM ai_attempts").get()!.n).toBe(beforeRows);
    Object.assign(option, { price: originalPrice });
    for (const tenant of tenants.slice(0, 2)) {
      expect((await request(tenant, "/ai/models")).body).toMatchObject({ rememberedModel: { ...second, selectable: true }, defaultUnavailable: false });
      expect((await request(tenant, "/ai/settings", { defaultModel: second.modelId })).status).toBe(200);
      for (const [path, input] of [[paths[0], single], [paths[1], batch]] as const) for (const explicit of [true, false]) {
        expect((await request(tenant, path, { ...input, ...(explicit ? { model: second.modelId } : {}) })).status).toBe(201);
      }
    }
    expect(await repo.getTenantAiSettings(tenants[0].id)).toBeNull();
    expect(await repo.getTenantAiSettings(tenants[1].id)).not.toBeNull();
    expect(credentials.slice(0, 6)).toEqual(["env-only", "env-only", "env-only", "stored-settings", "stored-settings", "stored-settings"]);
    expect(external).not.toHaveBeenCalled();
    console.log("B3_R3_TENANT_PARITY " + JSON.stringify({ kind, modes: ["env-only", "stored-settings"],
      inflightCosts: [358, 358], newAcceptanceMicros: 397, rejectedRequests: 10, additionalTransports: 0,
      additionalAttempts: 0, restored: true, credentialIsolation: true, unconfiguredDenied: true, externalCalls: 0 }));
  });
});

async function requestInProcess(
  server: ReturnType<typeof createBusinessHubServer>,
  path: string,
  method: string,
  token: string,
  body: unknown,
) {
  const req = new IncomingMessage(new Socket());
  req.url = path;
  req.method = method;
  req.headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  if (body !== undefined) req.push(Buffer.from(JSON.stringify(body)));
  req.push(null);

  const res = new ServerResponse(req);
  const end = vi.spyOn(res, "end").mockReturnValue(res);
  const handler = server.listeners("request")[0] as RequestListener;
  await handler.call(server, req, res);
  return { status: res.statusCode, body: JSON.parse(String(end.mock.calls[0]?.[0])) };
}

async function fixture(shape = "ordinary", provider: typeof providers[number] = "openai", mode: "http" | "in-process" = "http") {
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
  [{ provider, region: "global", models: syntheticPricedModels(provider, [first, second]) }]);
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
  const server = createBusinessHubServer({ repo, ...startup, providerConfig: { allowMockFallback: false }, fetchImpl: transport });
  if (mode === "http") {
    const nativeFetch = globalThis.fetch;
    const external = vi.fn();
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      if (new URL(String(url)).hostname !== "127.0.0.1") { external(); throw new Error("External egress blocked"); }
      return nativeFetch(url, init);
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    cleanup.push(async () => { await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }); expect(external).not.toHaveBeenCalled(); });
  }
  const request = async (path: string, body?: unknown, auth = token) => {
    const url = `/api/v1/tenants/${tenant.id}${path}`;
    const method = path === "/ai/models" ? "GET" : path === "/ai/settings" ? "PATCH" : "POST";
    if (mode === "in-process") {
      const result = await requestInProcess(server, url, method, auth, body);
      expect(JSON.stringify(result.body).includes(key)).toBe(false);
      return result;
    }
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${url}`, {
      method,
      headers: { Authorization: `Bearer ${auth}`, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const payload = await response.json();
    expect(JSON.stringify(payload).includes(key)).toBe(false);
    return { status: response.status, body: payload };
  };
  expect((await request("/ai/settings", { provider, region: "global", apiKey: key })).status).toBe(200);
  expect(transport).not.toHaveBeenCalled();
  const input = (path: string, model?: unknown) => ({ ...(path === paths[0] ? { target: { kind: "site", field: "headline" } } : { maxProducts: 1 }),
    ...(model === undefined ? {} : { model }) });
  return { repo, dbPath, scope, tenant, startup, transport, models, request, input, set deny(value: number) { deny = value; },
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

  it.each(paths.flatMap(path => [true, false].map(explicit => ({ path, explicit }))))("rolls back SQLite and accepts the retry: $path explicit=$explicit", async ({ path, explicit }) => {
    const f = await fixture();
    await f.repo.acceptAiModelPreference({ ...f.scope, model: second });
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
  });

  it.each(["tenant", "global"].flatMap(limit => paths.flatMap(path => [true, false].map(explicit => ({ limit, path, explicit })))))("accepts past the former $limit limit: $path explicit=$explicit", async ({ limit, path, explicit }) => {
    const providersModule = await import("../src/modules/ai/providers.js");
    const budget = new AiRequestBudget();
    vi.spyOn(providersModule, "AiRequestBudget").mockImplementation(function () { return budget; });
    const generate = vi.spyOn(providersModule, "runValidatedSuggestionGeneration");
    const reserve = vi.spyOn(budget, "reserve");
    const consume = vi.spyOn(budget, "consume");
    const f = await fixture("ordinary", "openai", "in-process");
    vi.spyOn(Date, "now").mockReturnValue(Date.now());

    const count = limit === "tenant" ? 60 : 1024;
    const priorSend = vi.fn(async () => Response.json(usageEnvelope("openai", first.modelId, 10, 5)));
    const { state } = await f.repo.getWorkspace(f.tenant.id);
    for (let i = 0; i < count; i++) {
      if (limit === "tenant") {
        expect((await f.request(paths[0], f.input(paths[0]))).status).toBe(201);
      } else {
        await providersModule.runValidatedSuggestionGeneration("openai", { kind: "site", field: "headline" }, state,
          { openaiApiKey: "fixture", openaiModel: first.modelId }, { tenantId: "occupied-" + i, requestBudget: budget, fetchImpl: priorSend });
      }
    }
    const sent = f.transport.mock.calls.length;
    expect(sent + priorSend.mock.calls.length).toBe(limit === "tenant" ? 60 : 1024);
    const priorIds = new Set(generate.mock.calls.map(call => call[4].tenantId));
    expect(priorIds.size).toBe(limit === "tenant" ? 1 : 1024);
    expect(priorIds.has(f.tenant.id)).toBe(limit === "tenant");
    const spend = await f.repo.getTodayAiSpendMicros(f.tenant.id);
    const response = await f.request(path, { ...f.input(path, explicit ? second.modelId : undefined), fields: ["description"] });
    expect(response.status).toBe(201);
    expect(generate.mock.lastCall?.[4]).toMatchObject({ tenantId: f.tenant.id });
    expect(generate.mock.lastCall?.[4].requestBudget).toBe(budget);
    expect(await f.repo.getAiModelPreference(f.scope)).toEqual(explicit ? { ...f.scope, ...second } : null);
    expect(await f.repo.getTodayAiSpendMicros(f.tenant.id) - spend).toBe(explicit ? 85 : 55);
    expect(f.transport.mock.calls.length - sent).toBe(1);
    expect(reserve).not.toHaveBeenCalled();
    expect(consume).not.toHaveBeenCalled();
  });

  it("keeps legacy reserve and release calls usable", () => {
    const budget = new AiRequestBudget();
    const release = budget.reserve("tenant");
    budget.consume("tenant");
    release();
    release();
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

  it.each([true, false].flatMap(explicit => [true, false].map(prefilled => ({ explicit, prefilled }))))(
    "rejects unaccepted batches after a concurrent SQLite charge: explicit=$explicit prefilled=$prefilled", async ({ explicit, prefilled }) => {
      const f = await fixture();
      const other = new SqliteRepository(f.dbPath);
      cleanup.push(() => other.close());
      if (prefilled) {
        const ws = await f.repo.getWorkspace(f.tenant.id);
        ws.state.products[0].description = "Already filled";
        await f.repo.saveWorkspace({ tenantId: f.tenant.id, state: ws.state, actorId: f.scope.userId, eventType: "fixture", traceId: "fixture" });
      }
      // The competing request costs 13*2 + 29*7 = 229 microdollars.
      await f.repo.updateTenantBudget(f.tenant.id, { dailyBudgetUsdMicros: 229 });
      await f.repo.acceptAiModelPreference({ ...f.scope, model: first });
      let entered!: () => void, resume!: () => void;
      const reachedTransport = new Promise<void>(resolve => { entered = resolve; });
      const resumeTransport = new Promise<void>(resolve => { resume = resolve; });
      const transport = vi.fn(async () => {
        entered(); await resumeTransport;
        return Response.json(usageEnvelope("openai", first.modelId, 13, 29));
      });
      const server = createBusinessHubServer({ repo: other, ...f.startup, providerConfig: { allowMockFallback: false }, fetchImpl: transport });
      await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
      cleanup.push(() => new Promise<void>(resolve => { resume(); server.close(() => resolve()); server.closeAllConnections(); }));
      const token = await other.createSession(f.scope.userId, f.tenant.id);
      const competing = fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${f.tenant.id}${paths[0]}`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(f.input(paths[0], first.modelId)),
      }).then(async response => ({ status: response.status, body: await response.json() }));
      await Promise.race([reachedTransport, competing.then(result => { throw new Error(`Single returned before transport: ${result.status}`); })]);
      const accept = vi.spyOn(f.repo, "acceptAiModelPreference");
      const attempt = vi.spyOn(f.repo, "recordAiAttempt");
      const reserve = vi.spyOn(AiRequestBudget.prototype, "reserve");
      const readSpend = f.repo.getTodayAiSpendMicros.bind(f.repo);
      const reads: number[] = [];
      const spend = vi.spyOn(f.repo, "getTodayAiSpendMicros").mockImplementation(async tenantId => {
        const measured = await readSpend(tenantId);
        reads.push(measured);
        if (reads.length === 1) {
          // Commit a normal HTTP request between the batch's two real balance reads.
          resume(); expect((await competing).status).toBe(201);
        }
        return measured;
      });
      const input = { maxProducts: prefilled ? 2 : 1, fields: prefilled ? ["description", "seoTitle"] : ["description"],
        ...(explicit ? { model: second.modelId } : {}) };
      const result = await f.request(paths[1], input);
      spend.mockRestore();
      expect(reads).toEqual([0, 229]);
      expect(result.status).toBe(429); expect(result.body.error.code).toBe("BUDGET_EXCEEDED");
      expect(accept).not.toHaveBeenCalled(); expect(attempt).not.toHaveBeenCalled();
      expect(reserve).not.toHaveBeenCalled(); expect(f.transport).not.toHaveBeenCalled();
      expect(transport).toHaveBeenCalledTimes(1);
      const single = await competing;
      const disk = new DatabaseSync(f.dbPath, { readOnly: true });
      try {
        const rows = disk.prepare("SELECT model, status, estimated_usd_micros FROM ai_attempts WHERE tenant_id = ?").all(f.tenant.id);
        expect(rows.map(row => ({ ...row }))).toEqual([{ model: first.modelId, status: "succeeded", estimated_usd_micros: 229 }]);
        expect(disk.prepare("SELECT id FROM suggestions WHERE tenant_id = ?").all(f.tenant.id).map(row => row.id)).toEqual([single.body.suggestion.id]);
        expect(disk.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE tenant_id = ? AND action = 'ai.suggestions_batch_generated'").get(f.tenant.id)!.n).toBe(0);
      } finally { disk.close(); }
      expect(await other.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...first });
      expect(await other.getTodayAiSpendMicros(f.tenant.id)).toBe(229);

      f.responseBody = model => usageEnvelope("openai", model, 13, 29);
      await f.repo.updateTenantBudget(f.tenant.id, { dailyBudgetUsdMicros: 229 + (explicit ? 358 : 229) });
      const partial = await f.request(paths[1], { ...input, fields: ["description", "seoTitle"] });
      expect(partial.status).toBe(201); expect(partial.body.createdCount).toBe(1);
      expect(partial.body.skippedCount).toBe(prefilled ? 2 : 1);
      expect(accept).toHaveBeenCalledTimes(1); expect(attempt).toHaveBeenCalledTimes(1);
      expect(f.transport).toHaveBeenCalledTimes(1);
      expect(await other.getAiModelPreference(f.scope)).toEqual(explicit ? { ...f.scope, ...second } : null);
    });

  it("W1-S6-F01 keeps the newer generation's remembered model when an older write resumes", async () => {
    const f = await fixture("ordinary", "openai", "in-process");
    const path = paths[0];
    f.transport.mockImplementation(async (_url, init) => {
      const { model } = JSON.parse(String(init?.body));
      return Response.json(usageEnvelope("openai", model, 13, 29));
    });
    const accept = f.repo.acceptAiModelPreference.bind(f.repo);
    let newerStatus: number | undefined;
    vi.spyOn(f.repo, "acceptAiModelPreference").mockImplementationOnce(async input => {
      // Let the newer request commit while the older acceptance is paused.
      newerStatus = (await f.request(path, f.input(path, second.modelId))).status;
      await accept(input);
    });

    const older = await f.request(path, f.input(path, first.modelId));
    expect(newerStatus).toBe(201);
    expect(older.status).toBe(201);
    expect(f.transport).toHaveBeenCalledTimes(2);
    expect(await f.repo.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...second });
  });

  it("evicts completed preference scopes during rolling generation overlap", async () => {
    const repo = new SqliteRepository();
    cleanup.push(() => repo.close());
    const { tenant, user } = await repo.registerUserWithTenant({
      email: "rolling-overlap@fixture.invalid", password: "synthetic-password",
      displayName: "Rolling overlap", tenantName: "Rolling overlap",
    });
    const deleted = vi.spyOn(Map.prototype, "delete");
    let current = beginAiModelGeneration(repo, tenant.id);
    for (let index = 0; index < 6; index++) {
      const next = beginAiModelGeneration(repo, tenant.id);
      const scope = { tenantId: tenant.id, userId: user.id, provider: "fixture", region: `region-${index}` };
      const key = JSON.stringify([scope.userId, scope.provider, scope.region]);
      await repo.acceptAiModelPreference({ ...scope, model: first, generationOrder: current.order });
      expect(deleted).not.toHaveBeenCalledWith(key);
      current.finish();
      expect(deleted).toHaveBeenCalledWith(key);
      expect(deleted).not.toHaveBeenCalledWith(tenant.id);
      expect(await repo.getAiModelPreference(scope)).toEqual({ ...scope, ...first });
      current = next;
    }
    current.finish();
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
    expect(f.transport).toHaveBeenCalledTimes(2); expect(reserve).not.toHaveBeenCalled();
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
    expect(reserve).not.toHaveBeenCalled();
  });
});

function usageEnvelope(provider: typeof providers[number], model: string, input: unknown, output: unknown) {
  const text = JSON.stringify({ content: "Priced offline result", rationale: "Synthetic arithmetic fixture" });
  return provider === "openai" ? { model, choices: [{ message: { content: text } }], usage: { prompt_tokens: input, completion_tokens: output } }
    : provider === "anthropic" ? { model, content: [{ type: "text", text }], usage: { input_tokens: input, output_tokens: output } }
      : { modelVersion: model, candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: input, candidatesTokenCount: output } };
}

describe("B3-S3 actual usage and synthetic applicable rates (no production qualification)", () => {
  it.each(providers.flatMap(provider => paths.flatMap(path => [first, second].map(model => ({ provider, path, model })))))(
    "$provider $path $model.modelId persists independently computed usage and cost", async ({ provider, path, model }) => {
      const f = await fixture("ordinary", provider);
      // Hand calculation: A = 13*2 + 29*7 = 229; B = 13*3 + 29*11 = 358 microdollars.
      const expected = model.modelId === first.modelId ? 229 : 358;
      f.responseBody = id => usageEnvelope(provider, id, 13, 29);
      const accept = vi.spyOn(f.repo, "acceptAiModelPreference");
      const result = await f.request(path, { ...f.input(path, model.modelId === second.modelId ? second.modelId : undefined), fields: ["description"], maxProducts: 2 });
      expect(result.status).toBe(201);
      const count = path === paths[0] ? 1 : 2;
      const reopened = new SqliteRepository(f.dbPath);
      try {
        const rows = reopened.db.prepare("SELECT provider, model, status, input_tokens, output_tokens, estimated_usd_micros FROM ai_attempts WHERE tenant_id = ?").all(f.tenant.id);
        expect(rows).toHaveLength(count);
        for (const row of rows) expect({ ...row }).toEqual({ provider, model: model.modelId, status: "succeeded", input_tokens: 13, output_tokens: 29, estimated_usd_micros: expected });
        const audits = reopened.db.prepare("SELECT resource_id, metadata_json FROM audit_logs WHERE tenant_id = ? AND action = 'ai.suggestion_generated'").all(f.tenant.id);
        expect(audits).toHaveLength(count);
        for (const audit of audits) {
          const metadata = JSON.parse(String(audit.metadata_json));
          expect(metadata.pricing).toMatchObject({ provider, region: "global", modelId: model.modelId, evidence: { kind: "synthetic" },
            inputUsdMicrosPerMillionTokens: model.modelId === first.modelId ? 2_000_000 : 3_000_000,
            outputUsdMicrosPerMillionTokens: model.modelId === first.modelId ? 7_000_000 : 11_000_000 });
        }
        const suggestions = await reopened.listSuggestions(f.tenant.id, 50);
        expect(suggestions).toHaveLength(count);
        for (const suggestion of suggestions) expect(suggestion.cost).toEqual({ inputTokens: 13, outputTokens: 29, estimatedUsdMicros: expected });
        expect(await reopened.getAiModelPreference(f.scope)).toEqual(model.modelId === second.modelId ? { ...f.scope, ...second } : null);
        console.log("B3_USAGE_SQLITE " + JSON.stringify({ provider, path, model: model.modelId, synthetic: true, expected, rows, audits, suggestions: suggestions.map(s => ({ id: s.id, generatedBy: s.generatedBy, cost: s.cost })), stubCalls: f.transport.mock.calls.length, externalCalls: 0 }));
      } finally { await reopened.close(); }
      expect(f.transport).toHaveBeenCalledTimes(count); expect(accept).toHaveBeenCalledTimes(1);
    });

  const invalid = [
    { label: "missing-both", input: undefined, output: undefined },
    { label: "missing-input", input: undefined, output: 29 },
    { label: "missing-output", input: 13, output: undefined },
    { label: "null", input: null, output: 29 },
    { label: "string", input: "13", output: 29 },
    { label: "negative", input: -1, output: 29 },
    { label: "fraction", input: 1.5, output: 29 },
    { label: "unsafe-token", input: Number.MAX_SAFE_INTEGER + 1, output: 29 },
    { label: "amount-overflow", input: Number.MAX_SAFE_INTEGER, output: 29 },
  ];
  it.each(providers.flatMap(provider => paths.flatMap(path => invalid.map(value => ({ provider, path, ...value })))))(
    "$provider $path rejects $label after acceptance with one attributed attempt", async ({ provider, path, input, output }) => {
      const f = await fixture("ordinary", provider);
      f.responseBody = model => usageEnvelope(provider, model, input, output);
      const result = await f.request(path, f.input(path, second.modelId));
      expect(result.status).toBe(502); expect(result.body.error.code).toBe("OUTPUT_SCHEMA_INVALID");
      expect(await f.repo.getAiModelPreference(f.scope)).toEqual({ ...f.scope, ...second });
      expect(await f.repo.listSuggestions(f.tenant.id, 50)).toHaveLength(0);
      const rows = f.repo.db.prepare("SELECT provider, model, status, input_tokens, output_tokens, estimated_usd_micros FROM ai_attempts WHERE tenant_id = ?").all(f.tenant.id);
      expect(rows.map(row => ({ ...row }))).toEqual([{ provider, model: second.modelId, status: "failed", input_tokens: 0, output_tokens: 0, estimated_usd_micros: 0 }]);
      expect(f.transport).toHaveBeenCalledTimes(1);
    });

  it.each(providers)("$provider accepts actual zero usage and zero cost", async provider => {
    const f = await fixture("ordinary", provider);
    f.responseBody = model => usageEnvelope(provider, model, 0, 0);
    expect((await f.request(paths[0], f.input(paths[0], second.modelId))).body.suggestion.cost).toEqual({ inputTokens: 0, outputTokens: 0, estimatedUsdMicros: 0 });
    expect(await f.repo.getTodayAiSpendMicros(f.tenant.id)).toBe(0);
  });

  it.each(["missing", "foreign-region", "foreign-provider", "unsafe-rate", "foreign-model"])("rejects %s price before acceptance, reservation or traffic", async kind => {
    const f = await fixture();
    const route = f.startup.aiConfiguredRoutes!.find(route => route.provider === "openai")!;
    const option = route.eligibleModels.find(option => option.modelId === second.modelId)!;
    const price = option.price!;
    Object.assign(option, { price: kind === "missing" ? undefined : { ...price,
      ...(kind === "foreign-region" ? { region: "other-region" } : {}),
      ...(kind === "foreign-provider" ? { provider: "anthropic" } : {}),
      ...(kind === "unsafe-rate" ? { inputUsdMicrosPerMillionTokens: Number.MAX_SAFE_INTEGER + 1 } : {}),
      ...(kind === "foreign-model" ? { modelId: first.modelId } : {}) } });
    const accept = vi.spyOn(f.repo, "acceptAiModelPreference"); const reserve = vi.spyOn(AiRequestBudget.prototype, "reserve");
    for (const path of paths) expect((await f.request(path, f.input(path, second.modelId))).status).toBe(409);
    expect(accept).not.toHaveBeenCalled(); expect(reserve).not.toHaveBeenCalled(); expect(f.transport).not.toHaveBeenCalled();
    expect(f.repo.db.prepare("SELECT count(*) AS n FROM ai_attempts").get()!.n).toBe(0);
  });

  it("captures rates and model once while defaults and the catalog change during a batch", async () => {
    const f = await fixture();
    f.responseBody = model => usageEnvelope("openai", model, 13, 29);
    f.onCall = async () => {
      await f.repo.setTenantDefaultModel(f.tenant.id, second.modelId);
      const option = f.startup.aiConfiguredRoutes!.find(route => route.provider === "openai")!.eligibleModels[0];
      Object.assign(option, { price: { ...option.price!, inputUsdMicrosPerMillionTokens: 999_000_000 } });
    };
    const result = await f.request(paths[1], { maxProducts: 2, fields: ["description"] });
    expect(result.status).toBe(201); expect(f.models).toEqual([first.modelId, first.modelId]);
    expect(result.body.suggestions.map((suggestion: { cost: { estimatedUsdMicros: number } }) => suggestion.cost.estimatedUsdMicros)).toEqual([229, 229]);
  });
});

describe("B3-S3 round 2 runtime price consistency and atomic persistence (offline)", () => {
  it.each(providers.flatMap(provider => ["missing", "foreign-region"].map(kind => ({ provider, kind }))))(
    "$provider $kind invalidates reads, settings and both generation entries until restored", async ({ provider, kind }) => {
      const f = await fixture("ordinary", provider);
      f.responseBody = model => usageEnvelope(provider, model, 13, 29);
      expect((await f.request(paths[0], f.input(paths[0], second.modelId))).status).toBe(201);
      expect((await f.request("/ai/settings", { defaultModel: second.modelId })).status).toBe(200);
      const option = f.startup.aiConfiguredRoutes!.find(route => route.provider === provider)!.eligibleModels.find(m => m.modelId === second.modelId)!;
      const price = option.price!;
      Object.assign(option, { price: kind === "missing" ? undefined : { ...price, region: "other-region" } });
      const accept = vi.spyOn(f.repo, "acceptAiModelPreference");
      const reserve = vi.spyOn(AiRequestBudget.prototype, "reserve");
      const record = vi.spyOn(f.repo, "recordAiAttempt");
      const list = await f.request("/ai/models");
      expect(list.status).toBe(200);
      expect(list.body).toMatchObject({ eligibleModels: [first], rememberedModel: { ...second, selectable: false },
        rememberedUnavailable: true, effectiveDefault: null, defaultUnavailable: true });
      const patch = await f.request("/ai/settings", { defaultModel: second.modelId });
      expect(patch.status).toBe(422); expect(patch.body.error.code).toBe("LLM_MODEL_NOT_ALLOWED");
      for (const path of paths) for (const explicit of [true, false]) {
        const result = await f.request(path, f.input(path, explicit ? second.modelId : undefined));
        expect(result.status).toBe(409);
        expect(result.body.error.code).toBe(explicit ? "LLM_MODEL_NOT_ALLOWED" : "LLM_MODEL_UNAVAILABLE");
      }
      expect(accept).not.toHaveBeenCalled(); expect(reserve).not.toHaveBeenCalled(); expect(record).not.toHaveBeenCalled();
      expect(f.transport).toHaveBeenCalledTimes(1);
      const disk = new DatabaseSync(f.dbPath, { readOnly: true });
      try {
        expect(disk.prepare("SELECT default_model FROM tenants WHERE id = ?").get(f.tenant.id)!.default_model).toBe(second.modelId);
        expect(disk.prepare("SELECT model_id FROM ai_model_preferences WHERE tenant_id = ?").get(f.tenant.id)!.model_id).toBe(second.modelId);
        expect(disk.prepare("SELECT COUNT(*) AS n, SUM(estimated_usd_micros) AS cost FROM ai_attempts WHERE tenant_id = ?").get(f.tenant.id)).toMatchObject({ n: 1, cost: 358 });
      } finally { disk.close(); }
      console.log("B3_R2_INVALIDATION " + JSON.stringify({ provider, kind, defaultPreserved: second.modelId, preferencePreserved: second.modelId, rejectedRequests: 5, additionalTransports: 0, attempts: 1, cost: 358, externalCalls: 0 }));
      Object.assign(option, { price });
      expect((await f.request("/ai/models")).body).toMatchObject({ rememberedModel: { ...second, selectable: true }, defaultUnavailable: false });
      expect((await f.request("/ai/settings", { defaultModel: second.modelId })).status).toBe(200);
      for (const path of paths) expect((await f.request(path, f.input(path, second.modelId))).status).toBe(201);
    });

  it.each([first, second].flatMap(model => [
    { label: "single", path: paths[0], completed: 0 },
    { label: "batch-first", path: paths[1], completed: 0 },
    { label: "batch-later", path: paths[1], completed: 1 },
  ].map(scenario => ({ ...scenario, model }))))(
    "$label $model.modelId preserves charged attempts and rolls back only the failed item's suggestion/audit", async ({ path, completed, model, label }) => {
      const f = await fixture();
      f.responseBody = id => usageEnvelope("openai", id, 13, 29);
      const option = f.startup.aiConfiguredRoutes!.find(route => route.provider === "openai")!.eligibleModels.find(m => m.modelId === model.modelId)!;
      const captured = option.price!;
      f.onCall = async () => { Object.assign(option, { price: { ...captured, inputUsdMicrosPerMillionTokens: 999_000_000 } }); };
      f.repo.db.exec(`CREATE TRIGGER reject_generation_audit BEFORE INSERT ON audit_logs
        WHEN NEW.action = 'ai.suggestion_generated' AND
          (SELECT COUNT(*) FROM audit_logs WHERE action = 'ai.suggestion_generated') = ${completed}
        BEGIN SELECT RAISE(ABORT, 'synthetic generation audit failure'); END`);
      const response = await f.request(path, { ...f.input(path, model.modelId === second.modelId ? second.modelId : undefined), maxProducts: 3, fields: ["description"] });
      expect(response.status).toBe(500); expect(response.body.error.code).toBe("INTERNAL_ERROR");
      expect(f.transport).toHaveBeenCalledTimes(completed + 1);
      const disk = new DatabaseSync(f.dbPath, { readOnly: true });
      try {
        const attempts = disk.prepare("SELECT provider, model, status, input_tokens, output_tokens, estimated_usd_micros, pricing_json FROM ai_attempts WHERE tenant_id = ?").all(f.tenant.id);
        expect(attempts).toHaveLength(completed + 1);
        const expected = model.modelId === first.modelId ? 229 : 358;
        for (const attempt of attempts) {
          expect(attempt).toMatchObject({ provider: "openai", model: model.modelId, status: "succeeded", input_tokens: 13, output_tokens: 29, estimated_usd_micros: expected });
          const pricing = JSON.parse(String(attempt.pricing_json)); expect(pricing).toEqual(captured);
          const recomputed = (13n * BigInt(pricing.inputUsdMicrosPerMillionTokens) + 29n * BigInt(pricing.outputUsdMicrosPerMillionTokens) + 500_000n) / 1_000_000n;
          expect(Number(recomputed)).toBe(expected);
        }
        const suggestions = disk.prepare("SELECT id, estimated_usd_micros FROM suggestions WHERE tenant_id = ?").all(f.tenant.id);
        const audits = disk.prepare("SELECT resource_id, metadata_json FROM audit_logs WHERE tenant_id = ? AND action = 'ai.suggestion_generated'").all(f.tenant.id);
        expect(suggestions).toHaveLength(completed); expect(audits).toHaveLength(completed);
        for (const suggestion of suggestions) {
          expect(suggestion.estimated_usd_micros).toBe(expected);
          const audit = audits.find(a => a.resource_id === suggestion.id)!; expect(audit).toBeDefined();
          expect(JSON.parse(String(audit.metadata_json)).pricing).toEqual(captured);
        }
        const pin = disk.prepare("SELECT model_id FROM ai_model_preferences WHERE tenant_id = ?").get(f.tenant.id);
        expect(pin?.model_id ?? null).toBe(model.modelId === second.modelId ? second.modelId : null);
        expect(await f.repo.getTodayAiSpendMicros(f.tenant.id)).toBe((completed + 1) * expected);
        console.log("B3_R2_AUDIT_FAILURE " + JSON.stringify({ label, model: model.modelId, status: response.status, stubCalls: f.transport.mock.calls.length, attempts, suggestions, audits, pin, externalCalls: 0 }));
      } finally { disk.close(); }
    });
});
