import { randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { createDefaultStudioSeed, TARGET_FIELD_MAX_LENGTH } from "../src/contracts.js";
import { SqliteRepository } from "../src/db/repository.js";
import { readAiRouteConfiguration } from "../src/modules/ai/configuration.js";
import { selectableAiModels } from "../src/modules/ai/models.js";
import { AiRequestBudget, runValidatedSuggestionGeneration, type ModelPrice, type ProviderEnvConfig } from "../src/modules/ai/providers.js";
import { readAiStartupConfig } from "../src/startup-config.js";

const model = "qwen3.8-max";
const routes = [
  { region: "cn-beijing", host: "dashscope.aliyuncs.com" },
  { region: "ap-southeast-1", host: "dashscope-intl.aliyuncs.com" },
];
const cases = routes.flatMap(route => ["ordinary", "plan-shaped"].map(shape => ({ ...route, shape })));
const cleanup: Array<() => Promise<void>> = [];
beforeEach(() => { vi.spyOn(globalThis, "fetch").mockImplementation(() => { throw new Error("External egress blocked"); }); });
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close(); expect(globalThis.fetch).not.toHaveBeenCalled(); vi.restoreAllMocks(); });
function fixture(region: string, shape = "ordinary") {
  const secret = (shape === "plan-shaped" ? "sk-sp-" : "sk-") + randomBytes(24).toString("hex");
  const price: ModelPrice = { provider: "bailian", region, modelId: model,
    inputUsdMicrosPerMillionTokens: 3_000_000, outputUsdMicrosPerMillionTokens: 11_000_000,
    evidence: { kind: "synthetic", reference: "offline-bailian-contract-only-not-qualification" } };
  const config: ProviderEnvConfig = { bailianApiKey: secret, bailianModel: model, modelRegion: region,
    modelPrice: price, allowMockFallback: false, requestTimeoutMs: 10 };
  return { secret, config, price };
}
function envelope() {
  return { model, choices: [{ message: { content: JSON.stringify({ content: "Offline fixture", rationale: "Synthetic only" }) } }],
    usage: { prompt_tokens: 13, completion_tokens: 29 } };
}
function generate(config: ProviderEnvConfig, transport: typeof fetch, provider: "bailian" | "openai" | "auto" = "bailian") {
  return runValidatedSuggestionGeneration(provider, { kind: "site", field: "headline" }, createDefaultStudioSeed(), config,
    { tenantId: "bailian-offline", requestBudget: new AiRequestBudget(), fetchImpl: transport });
}

describe("B3 Bailian production adapter offline contract (synthetic rates only)", () => {
  it.each(cases)("$region $shape uses the production validation path", async ({ region, host, shape }) => {
    const f = fixture(region, shape);
    const transport = vi.fn<typeof fetch>(async (url, init) => {
      expect(String(url)).toBe(`https://${host}/compatible-mode/v1/chat/completions`);
      expect(init?.method).toBe("POST");
      const auth = new Headers(init?.headers).get("Authorization");
      expect(auth === `Bearer ${f.secret}`).toBe(true);
      const body = JSON.parse(String(init?.body));
      expect(body).toMatchObject({ model, enable_thinking: false, response_format: { type: "json_object" } });
      expect(body.messages[0].content).toContain("JSON");
      expect(String(init?.body).includes(f.secret)).toBe(false);
      return Response.json(envelope());
    });
    const result = await generate(f.config, transport);
    expect(result).toMatchObject({ provider: "bailian", model, generatedBy: `bailian:${model}`,
      output: { content: "Offline fixture", rationale: "Synthetic only" }, inputTokens: 13, outputTokens: 29, estimatedUsdMicros: 358 });
    expect(JSON.stringify(result).includes(f.secret)).toBe(false);
    expect(transport).toHaveBeenCalledTimes(1);
    console.log("BAILIAN_OFFLINE " + JSON.stringify({ provider: "bailian", model, region, shape, host,
      authHeaderPresent: true, thinking: false, jsonMode: true, priceEvidence: "synthetic", inputTokens: 13,
      outputTokens: 29, usdMicros: 358, transportCalls: 1, externalCalls: 0, qualification: false }));
  });

  const failures = ["identity-missing", "identity-mismatch", "identity-type", "wire-json", "text-json", "schema", "length",
    "usage-missing", "input-missing", "output-missing", "usage-null", "input-negative", "output-string", "input-fraction", "output-unsafe",
    "401", "403", "404-unknown-model", "429", "500", "503", "timeout"];
  it.each(cases.flatMap(value => failures.map(failure => ({ ...value, failure }))))("$region $shape rejects $failure without substitution or leaks", async ({ region, shape, failure }) => {
    const f = fixture(region, shape);
    const body: Record<string, unknown> = envelope();
    if (failure.startsWith("identity-")) body.model = failure === "identity-missing" ? undefined : failure === "identity-type" ? 42 : f.secret;
    if (failure === "text-json") body.choices = [{ message: { content: f.secret } }];
    if (failure === "schema") body.choices = [{ message: { content: JSON.stringify({ content: "Fixture", rationale: "Synthetic", extra: f.secret }) } }];
    if (failure === "length") body.choices = [{ message: { content: JSON.stringify({ content: "x".repeat(TARGET_FIELD_MAX_LENGTH["site.headline"] + 1), rationale: "Synthetic" }) } }];
    if (failure === "usage-missing") delete body.usage;
    if (failure === "usage-null") body.usage = null;
    if (failure.startsWith("input-") || failure.startsWith("output-")) {
      const usage = body.usage as Record<string, unknown>;
      usage[failure.startsWith("input-") ? "prompt_tokens" : "completion_tokens"] = failure.endsWith("missing") ? undefined
        : failure.endsWith("negative") ? -1 : failure.endsWith("string") ? "29" : failure.endsWith("fraction") ? 1.5 : Number.MAX_SAFE_INTEGER + 1;
    }
    const status = Number.parseInt(failure);
    const transport = vi.fn<typeof fetch>(async () => {
      if (failure === "timeout") return new Promise<Response>(() => {});
      if (Number.isInteger(status)) return new Response(f.secret, { status });
      return failure === "wire-json" ? new Response("{") : Response.json(body);
    });
    const error = await generate(f.config, transport).catch((value: unknown) => value);
    expect(error).toMatchObject({ errorCode: failure === "timeout" ? "PROVIDER_TIMEOUT" : Number.isInteger(status) ? "PROVIDER_HTTP_ERROR"
      : failure.startsWith("identity-") ? "PROVIDER_IDENTITY_INVALID" : "OUTPUT_SCHEMA_INVALID",
      statusCode: failure === "timeout" ? 504 : 502, attempt: { provider: "bailian", model } });
    expect(JSON.stringify(error).includes(f.secret) || String(error).includes(f.secret)).toBe(false);
    expect(error).not.toHaveProperty("output"); expect(transport).toHaveBeenCalledTimes(1);
  });

  it.each(routes.flatMap(route => ["missing", "provider", "region", "model", "invalid-rate"].map(failure => ({ ...route, failure }))))("$region rejects $failure price before reservation", async ({ region, failure }) => {
    const f = fixture(region);
    if (failure === "missing") delete f.config.modelPrice;
    else if (failure === "invalid-rate") f.price.inputUsdMicrosPerMillionTokens = -1;
    else Object.assign(f.price, { [failure === "model" ? "modelId" : failure]: "wrong" });
    const reserve = vi.spyOn(AiRequestBudget.prototype, "reserve"), transport = vi.fn<typeof fetch>();
    await expect(generate(f.config, transport)).rejects.toMatchObject({ errorCode: "PROVIDER_NOT_CONFIGURED" });
    expect(reserve).not.toHaveBeenCalled(); expect(transport).not.toHaveBeenCalled();
  });

  it.each(routes)("blocks legacy OpenAI and auto routing to $host", async ({ region, host }) => {
    const f = fixture(region), transport = vi.fn<typeof fetch>();
    for (const provider of ["openai", "auto"] as const) await expect(generate({ openaiApiKey: f.secret,
      openaiModel: model, openaiBaseUrl: `https://${host}/compatible-mode/v1`, allowMockFallback: false }, transport, provider))
      .rejects.toMatchObject({ errorCode: "PROVIDER_NOT_CONFIGURED" });
    expect(transport).not.toHaveBeenCalled();
  });

  it.each(cases)("keeps $region $shape customer single/batch closed even with an injected catalog", async ({ region, shape }) => {
    const f = fixture(region, shape), repo = new SqliteRepository(); cleanup.push(() => repo.close());
    const actor = await repo.registerUserWithTenant({ email: "offline@bailian.invalid", password: "synthetic-password", displayName: "Offline", tenantName: "Offline" });
    const token = await repo.createSession(actor.user.id, actor.tenant.id);
    const catalog = [{ provider: "bailian", region, models: [{ modelId: model, displayName: "Synthetic candidate", price: f.price }] }];
    const startup = readAiStartupConfig({ AI_CREDENTIAL_KEYS: JSON.stringify({ "1": randomBytes(32).toString("hex") }) }, catalog);
    const route = readAiRouteConfiguration({}, catalog).find(value => value.provider === "bailian" && value.region === region)!;
    expect(route.eligibleModels).toEqual([]);
    expect(selectableAiModels({ ...route, eligibleModels: catalog[0].models })).toEqual([]);
    const transport = vi.fn<typeof fetch>();
    const server = createBusinessHubServer({ repo, ...startup, providerConfig: { allowMockFallback: false }, fetchImpl: transport });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    cleanup.push(() => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${actor.tenant.id}`;
    const request = async (path: string, body?: unknown) => {
      // Local HTTP is deliberately separate from the blocked global provider fetch.
      const { request: send } = await import("node:http");
      return new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
        const req = send(base + path, { method: body === undefined ? "GET" : path === "/ai/settings" ? "PATCH" : "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } }, res => {
          let text = ""; res.setEncoding("utf8"); res.on("data", chunk => { text += chunk; });
          res.on("end", () => { expect(text.includes(f.secret)).toBe(false); resolve({ status: res.statusCode!, body: JSON.parse(text) }); });
        }); req.on("error", reject); req.end(body === undefined ? undefined : JSON.stringify(body));
      });
    };
    expect((await request("/ai/settings", { provider: "bailian", region, apiKey: f.secret })).status).toBe(200);
    expect((await request("/ai/models")).body.eligibleModels).toEqual([]);
    const accept = vi.spyOn(repo, "acceptAiModelPreference"), reserve = vi.spyOn(AiRequestBudget.prototype, "reserve"), attempt = vi.spyOn(repo, "recordAiAttempt");
    for (const path of ["/suggestions/generate", "/suggestions/batch-generate"]) for (const variant of ["auto", "model", "legacy", "explicit-provider"]) {
      const body = path.endsWith("batch-generate") ? { maxProducts: 1, fields: ["description"] } : { target: { kind: "site", field: "headline" } };
      const result = await request(path, { ...body, ...(variant === "model" ? { model } : {}),
        ...(variant === "auto" ? { provider: "auto" } : variant === "explicit-provider" ? { provider: "bailian" } : {}) });
      expect(result.status).toBeGreaterThanOrEqual(400); expect(result.body).not.toHaveProperty("suggestion"); expect(result.body).not.toHaveProperty("suggestions");
    }
    expect(accept).not.toHaveBeenCalled(); expect(reserve).not.toHaveBeenCalled(); expect(attempt).not.toHaveBeenCalled(); expect(transport).not.toHaveBeenCalled();
    expect(await repo.getTodayAiSpendMicros(actor.tenant.id)).toBe(0);
  });
});
