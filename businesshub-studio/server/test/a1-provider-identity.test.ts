import { afterEach, describe, expect, it, vi } from "vitest";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { AiRequestBudget, LlmSuggestionError, runValidatedSuggestionGeneration } from "../src/modules/ai/providers.js";

const providers = ["openai", "anthropic", "gemini"] as const;
afterEach(() => vi.restoreAllMocks());
describe("B3-S3 upstream identity subset (offline, no snapshot mapping)", () => {
  it.each(providers.flatMap(provider => ["exact", "missing", "mismatch", "non-string", "invalid-json"].map(identity => ({ provider, identity }))))("$provider $identity", async ({ provider, identity }) => {
    const secret = "synthetic-credential-do-not-print";
    const model = "synthetic-exact-id";
    const content = JSON.stringify({ content: "Offline identity result", rationale: "Synthetic facts" });
    const returned = identity === "exact" ? model : identity === "non-string" ? 42 : secret;
    const body = provider === "openai" ? { choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }
      : provider === "anthropic" ? { content: [{ type: "text", text: content }], usage: { input_tokens: 10, output_tokens: 5 } }
        : { candidates: [{ content: { parts: [{ text: content }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } };
    if (identity !== "missing") Object.assign(body, { [provider === "gemini" ? "modelVersion" : "model"]: returned });
    vi.spyOn(globalThis, "fetch").mockImplementation(() => { throw new Error("External egress blocked"); });
    const transport = vi.fn<typeof fetch>(async (url, init) => {
      expect(String(url)).toBe(provider === "openai" ? "https://api.openai.com/v1/chat/completions" : provider === "anthropic" ? "https://api.anthropic.com/v1/messages" : "https://generativelanguage.googleapis.com/v1beta/models/synthetic-exact-id:generateContent");
      const header = new Headers(init?.headers).get(provider === "openai" ? "Authorization" : provider === "anthropic" ? "x-api-key" : "x-goog-api-key");
      expect(header === (provider === "openai" ? "Bearer " + secret : secret)).toBe(true);
      if (provider !== "gemini") expect(JSON.parse(String(init?.body)).model).toBe(model);
      expect(JSON.parse(String(init?.body))).not.toHaveProperty("enable_thinking");
      return identity === "invalid-json" ? new Response("{") : Response.json(body);
    });
    const pending = runValidatedSuggestionGeneration(provider, { kind: "site", field: "headline" }, createDefaultStudioSeed(),
      { [provider + "ApiKey"]: secret, [provider + "Model"]: model, allowMockFallback: false }, { tenantId: "identity-fixture", fetchImpl: transport });
    if (identity === "exact") expect(await pending).toMatchObject({ provider, model, inputTokens: 10, outputTokens: 5, output: { content: "Offline identity result" } });
    else {
      const error = await pending.catch((value: unknown) => value);
      expect(error).toMatchObject({ errorCode: identity === "invalid-json" ? "OUTPUT_SCHEMA_INVALID" : "PROVIDER_IDENTITY_INVALID", statusCode: 502, attempt: { provider, model } });
      expect(String(error)).not.toContain(secret);
    }
    expect(transport).toHaveBeenCalledTimes(1); expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});

const validText = JSON.stringify({ content: "Offline result", rationale: "Fixture" });
function envelope(provider: typeof providers[number], text: unknown = validText): Record<string, unknown> {
  return provider === "openai" ? { model: "synthetic-exact-id", choices: [{ message: { content: text } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }
    : provider === "anthropic" ? { model: "synthetic-exact-id", content: [{ type: "text", text }], usage: { input_tokens: 10, output_tokens: 5 } }
      : { modelVersion: "synthetic-exact-id", candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } };
}

const invalidResponses = providers.flatMap(provider => {
  const collection = provider === "openai" ? "choices" : provider === "anthropic" ? "content" : "candidates";
  const usage = provider === "gemini" ? "usageMetadata" : "usage";
  const fields = provider === "openai" ? ["prompt_tokens", "completion_tokens"] : provider === "anthropic" ? ["input_tokens", "output_tokens"] : ["promptTokenCount", "candidatesTokenCount"];
  const cases: Array<{ label: string; body: unknown; code?: string }> = [];
  for (const [index, value] of [null, [], true, 123, "untrusted-upstream-content"].entries()) cases.push({ label: `top-level-${index}`, body: value });
  for (const [index, value] of [undefined, null, {}, [], [null], [42], [true], ["text"], [{}]].entries()) {
    cases.push({ label: `collection-${index}`, body: { ...envelope(provider), [collection]: value } });
  }
  for (const [index, text] of [null, 123, true, {}, []].entries()) cases.push({ label: `text-${index}`, body: envelope(provider, text) });
  for (const [index, value] of [null, [], true, 123, "untrusted-upstream-content"].entries()) cases.push({ label: `usage-container-${index}`, body: { ...envelope(provider), [usage]: value } });
  for (const field of fields) for (const [index, value] of [null, {}, [], true, "10", -1, 1.5, 1e100].entries()) {
    const body = envelope(provider);
    body[usage] = { ...(body[usage] as Record<string, unknown>), [field]: value };
    cases.push({ label: `${field}-${index}`, body });
  }
  for (const [label, identity] of [["missing", undefined], ["mismatch", "untrusted-upstream-content"], ["non-string", 42]] as const) {
    cases.push({ label: `identity-first-${label}`, body: { ...envelope(provider), [provider === "gemini" ? "modelVersion" : "model"]: identity, [collection]: [null] }, code: "PROVIDER_IDENTITY_INVALID" });
  }
  if (provider === "openai") for (const message of [null, [], { content: null }]) cases.push({ label: `message-${JSON.stringify(message)}`, body: { ...envelope(provider), choices: [{ message }] } });
  if (provider === "anthropic") cases.push({ label: "null-after-valid-text", body: { ...envelope(provider), content: [{ type: "text", text: validText }, null] } });
  if (provider === "gemini") for (const parts of [null, {}, [], [null], [{}]]) cases.push({ label: `parts-${JSON.stringify(parts)}`, body: { ...envelope(provider), candidates: [{ content: { parts } }] } });
  return cases.map(value => ({ provider, ...value }));
});

describe("B3-S3 untrusted response boundary", () => {
  it.each(invalidResponses)("$provider $label returns an attributed safe 502", async ({ provider, body, code }) => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => { throw new Error("External egress blocked"); });
    const transport = vi.fn<typeof fetch>(async () => Response.json(body));
    const error = await runValidatedSuggestionGeneration(provider, { kind: "site", field: "headline" }, createDefaultStudioSeed(),
      { [provider + "ApiKey"]: "synthetic-only", [provider + "Model"]: "synthetic-exact-id", allowMockFallback: false },
      { tenantId: "boundary-fixture", requestBudget: new AiRequestBudget(), fetchImpl: transport }).catch((value: unknown) => value);
    expect(error).toBeInstanceOf(LlmSuggestionError);
    expect(error).toMatchObject({ errorCode: code ?? "OUTPUT_SCHEMA_INVALID", statusCode: 502, retryable: false, attempt: { provider, model: "synthetic-exact-id" } });
    expect(String(error)).not.toContain("untrusted-upstream-content");
    expect(transport).toHaveBeenCalledTimes(1); expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it.each(providers)("$provider keeps missing-usage estimates and valid zero counts", async provider => {
    const fields = provider === "openai" ? ["prompt_tokens", "completion_tokens"] : provider === "anthropic" ? ["input_tokens", "output_tokens"] : ["promptTokenCount", "candidatesTokenCount"];
    for (const usageValue of [undefined, {}, { [fields[0]]: 0, [fields[1]]: 0 }]) {
      const body = envelope(provider); body[provider === "gemini" ? "usageMetadata" : "usage"] = usageValue;
      const result = await runValidatedSuggestionGeneration(provider, { kind: "site", field: "headline" }, createDefaultStudioSeed(),
        { [provider + "ApiKey"]: "synthetic-only", [provider + "Model"]: "synthetic-exact-id", allowMockFallback: false },
        { tenantId: "usage-fixture", requestBudget: new AiRequestBudget(), fetchImpl: vi.fn(async () => Response.json(body)) });
      if (usageValue && fields[0] in usageValue) expect([result.inputTokens, result.outputTokens]).toEqual([0, 0]);
      else { expect(result.inputTokens).toBeGreaterThan(0); expect(result.outputTokens).toBeGreaterThan(0); }
    }
  });

  it("uses editorial-local-v1 for both successful and failed mock attempts", async () => {
    const state = createDefaultStudioSeed();
    const success = await runValidatedSuggestionGeneration("mock", { kind: "site", field: "headline" }, state, {}, { tenantId: "mock-fixture" });
    expect(success).toMatchObject({ provider: "mock", model: "editorial-local-v1", generatedBy: "mock:editorial-local-v1" });
    await expect(runValidatedSuggestionGeneration("mock", { kind: "product", productId: "missing", field: "description" }, state, {}, { tenantId: "mock-fixture" }))
      .rejects.toMatchObject({ errorCode: "TARGET_NOT_FOUND", attempt: { provider: "mock", model: "editorial-local-v1" } });
  });
});
