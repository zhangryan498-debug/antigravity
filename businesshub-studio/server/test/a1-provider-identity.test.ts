import { afterEach, describe, expect, it, vi } from "vitest";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { runValidatedSuggestionGeneration } from "../src/modules/ai/providers.js";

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
