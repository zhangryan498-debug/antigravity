import { afterEach, expect, it, vi } from "vitest";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { discoverCustomModels, generateCustomGemini } from "../src/modules/ai/custom.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

const config = { configName: "fixture", protocol: "gemini-generate-content", baseUrl: "https://provider.example/api/", apiKey: "dummy", defaultModelId: "alpha", prices: [{ model: "alpha", inputUsdPerMillion: 1, outputUsdPerMillion: 2 }] };
const request = { configRef: "fixture", revision: 1 };
const context = { target: { kind: "site", field: "headline" } as const, state: createDefaultStudioSeed() };
const envelope = { modelVersion: "alpha", candidates: [{ content: { parts: [{ text: JSON.stringify({ content: "Copy" }) }] } }] };
const wire = (value: unknown) => outboundFixture({ chunks: [Buffer.from(JSON.stringify(value))] });
const run = (value: unknown) => generateCustomGemini(config, request, context, wire(value).client);
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

it("uses one encoded model segment, JSON MIME, fixed header and no extensions", async () => {
  const f = wire({ ...envelope, modelVersion: "alpha:preview" });
  await generateCustomGemini(config, { ...request, model: "alpha:preview" }, context, f.client);
  expect(f.calls).toHaveLength(1);
  const { options, body } = f.calls[0];
  expect(options).toMatchObject({ method: "POST", path: "/api/models/alpha%3Apreview:generateContent" });
  expect(options.headers).toEqual({ Host: "provider.example", "Accept-Encoding": "identity", "x-goog-api-key": "dummy", "Content-Type": "application/json" });
  expect(JSON.parse(body!)).toEqual({ systemInstruction: { parts: [{ text: expect.any(String) }] }, contents: [{ role: "user", parts: [{ text: expect.any(String) }] }], generationConfig: { temperature: 0.4, maxOutputTokens: 512, responseMimeType: "application/json" } });
});
it.each(["low", "medium", "high"])("sends declared thinking level %s only when supported", async effort => {
  const f = wire(envelope);
  await generateCustomGemini({ ...config, supportsReasoningEffort: true }, { ...request, reasoningEffort: effort }, context, f.client);
  expect(JSON.parse(f.calls[0].body!).generationConfig.thinkingConfig).toEqual({ thinkingLevel: effort });
});
it.each(["a/b", "a%2Fb", "..", "a?b", "a#b"])("rejects unsafe model segment %s before send", async model => {
  const f = wire(envelope);
  await expect(generateCustomGemini(config, { ...request, model }, context, f.client)).rejects.toMatchObject({ statusCode: 422 });
  expect(f.calls).toHaveLength(0);
});
it("discovers models, strips prefix, deduplicates and skips invalid entries", async () => {
  const f = wire({ models: [{ name: "models/alpha" }, { name: "models/alpha" }, { name: "models/beta" }, null, { name: "models/bad/path" }] });
  await expect(discoverCustomModels(config, f.client)).resolves.toEqual(["alpha", "beta"]);
  expect(f.calls[0].options).toMatchObject({ method: "GET", path: "/api/models", headers: { Host: "provider.example", "Accept-Encoding": "identity", "x-goog-api-key": "dummy" } });
  expect(f.calls[0].options.headers).not.toHaveProperty("Authorization");
});
it("allows no key only on opted-in loopback for both operations", async () => {
  vi.stubEnv("ALLOW_CUSTOM_AI_LOOPBACK", "1");
  const local = { ...config, baseUrl: "http://127.0.0.1:9000/api", apiKey: undefined };
  const f = wire({ ...envelope, models: [{ name: "models/alpha" }] });
  await expect(discoverCustomModels(local, f.client)).rejects.toMatchObject({ statusCode: 422 });
  await expect(generateCustomGemini({ ...config, apiKey: undefined }, request, context, f.client)).rejects.toMatchObject({ statusCode: 422 });
  expect(f.calls).toHaveLength(0);
  await discoverCustomModels(local, f.client, { allowLoopback: true });
  await generateCustomGemini(local, request, context, f.client, { allowLoopback: true });
  for (const call of f.calls) expect(call.options.headers).not.toHaveProperty("x-goog-api-key");
});
it.each([{ models: [] }, { models: [{ name: "models/bad/path" }] }])("returns empty-list error when no valid models remain", async ({ models }) => {
  await expect(discoverCustomModels(config, wire({ models }).client)).rejects.toMatchObject({ statusCode: 422, code: "PROVIDER_MODEL_LIST_EMPTY", retryable: false });
});
it("returns invalid-list error for malformed envelope or JSON", async () => {
  for (const f of [wire({ models: {} }), outboundFixture({ chunks: [Buffer.from("{")] })])
    await expect(discoverCustomModels(config, f.client)).rejects.toMatchObject({ statusCode: 502, code: "PROVIDER_MODEL_LIST_INVALID", retryable: false });
});
it("verifies matching identity and calculates valid usage", async () => {
  await expect(run({ ...envelope, usageMetadata: { promptTokenCount: 2, candidatesTokenCount: 4 } })).resolves.toMatchObject({ identityStatus: "verified", output: { content: "Copy" }, inputTokens: 2, outputTokens: 4, spendCalculated: true, costUsd: expect.closeTo(0.00001, 12) });
});
it("labels a different identity unverified", async () => {
  await expect(run({ ...envelope, modelVersion: "other" })).resolves.toMatchObject({ requestedModel: "alpha", returnedModel: "other", identityStatus: "unverified_model_identity", identityNotice: "unverified model identity" });
});
it.each([undefined, "", "  "])("rejects missing or empty identity %j", async modelVersion => {
  await expect(run({ ...envelope, modelVersion })).rejects.toMatchObject({ statusCode: 502, code: "PROVIDER_IDENTITY_INVALID", retryable: false });
});
it("does not estimate absent usage", async () => {
  const result = await run(envelope);
  expect(result).toMatchObject({ usageReturned: false, spendCalculated: false });
  for (const key of ["costUsd", "inputTokens", "outputTokens"]) expect(result).not.toHaveProperty(key);
});
it.each([null, { promptTokenCount: 1 }, { promptTokenCount: 1, candidatesTokenCount: -1 }, { promptTokenCount: 1, candidatesTokenCount: 0.5 }, { promptTokenCount: 1, candidatesTokenCount: "1" }])("marks malformed usage %j without cost", async usageMetadata => {
  const result = await run({ ...envelope, usageMetadata });
  expect(result).toMatchObject({ output: { content: "Copy" }, usageStatus: "malformed_usage", usageNotice: "malformed usage", spendCalculated: false });
  expect(result).not.toHaveProperty("costUsd");
});
it("reports unclear timeout after one send", async () => {
  vi.useFakeTimers();
  const f = outboundFixture({ hang: "headers" });
  const failed = expect(generateCustomGemini(config, request, context, f.client)).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT", statusCode: 504 });
  await vi.advanceTimersByTimeAsync(25000);
  await failed;
  expect(f.calls).toHaveLength(1);
});
it.each(["{", "{}", JSON.stringify({ content: "x".repeat(161) })])("rejects invalid JSON, schema or length", async text => {
  await expect(run({ ...envelope, candidates: [{ content: { parts: [{ text }] } }] })).rejects.toMatchObject({ statusCode: 502, code: "OUTPUT_SCHEMA_INVALID" });
});
for (const operation of ["generation", "discovery"] as const) {
  it.each([[400, false], [401, false], [403, false], [404, false], [422, false], [429, true], [500, true], [503, true]] as const)(operation + " HTTP %i has bounded generic error", async (status, retryable) => {
    const f = outboundFixture({ status, chunks: [Buffer.from('{"error":{"message":"private upstream diagnostic"}}')] });
    const call = operation === "generation" ? generateCustomGemini(config, request, context, f.client) : discoverCustomModels(config, f.client);
    const error = await call.then(() => { throw new Error("Expected failure"); }, reason => reason);
    expect(error).toMatchObject({ statusCode: 502, code: "PROVIDER_HTTP_ERROR", retryable, message: "PROVIDER_HTTP_ERROR" });
    expect(JSON.stringify(error)).not.toContain("private upstream diagnostic");
    expect(f.calls).toHaveLength(1);
  });
}
