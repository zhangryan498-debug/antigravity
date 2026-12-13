import { afterEach, expect, it, vi } from "vitest";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { discoverCustomModels, generateCustomOpenAi } from "../src/modules/ai/custom.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

const config = { configName: "fixture", baseUrl: "https://provider.example/api/v1", apiKey: "dummy",
  defaultModelId: "alpha", prices: [{ model: "alpha", inputUsdPerMillion: 1, outputUsdPerMillion: 2 }] };
const request = { configRef: "fixture", revision: 1 };
const context = { target: { kind: "site", field: "headline" } as const, state: createDefaultStudioSeed() };
const envelope = { model: "alpha", choices: [{ message: { content: JSON.stringify({ content: "Copy" }) } }] };
const wire = (value: unknown) => outboundFixture({ chunks: [Buffer.from(JSON.stringify(value))] });
const run = (value: unknown) => generateCustomOpenAi(config, request, context, wire(value).client);
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

it("POSTs /chat/completions under baseUrl with one fixed Bearer, no response_format, reasoning_effort or vendor extensions including enable_thinking", async () => {
  const f = wire(envelope);
  await generateCustomOpenAi(config, request, context, f.client);
  const [{ options, body }] = f.calls;
  expect(options).toMatchObject({ method: "POST", path: "/api/v1/chat/completions" });
  expect(options.headers).toEqual({ Host: "provider.example", "Accept-Encoding": "identity",
    Authorization: "Bearer dummy", "Content-Type": "application/json" });
  expect(JSON.parse(body!)).toEqual({ model: "alpha", max_tokens: 512, messages: [
    { role: "system", content: expect.any(String) }, { role: "user", content: expect.any(String) }] });
});

it.each(["low", "medium", "high"])("sends declared reasoning_effort %s", async effort => {
  const f = wire(envelope);
  await generateCustomOpenAi({ ...config, supportsReasoningEffort: true }, { ...request, reasoningEffort: effort }, context, f.client);
  expect(JSON.parse(f.calls[0].body!).reasoning_effort).toBe(effort);
});

it("GETs /models under baseUrl with one fixed Bearer and accepts IDs without suggestion fields while skipping invalid entries", async () => {
  const f = wire({ data: [{ id: "alpha" }, null, { id: "bad?" }, { id: 8 }] });
  await expect(discoverCustomModels(config, f.client)).resolves.toEqual(["alpha"]);
  expect(f.calls).toHaveLength(1);
  expect(f.calls[0].options).toMatchObject({ method: "GET", path: "/api/v1/models" });
  expect(f.calls[0].options.headers).toEqual({ Host: "provider.example", Authorization: "Bearer dummy", "Accept-Encoding": "identity" });
});

it("sends zero credentials only for explicitly opted-in keyless loopback generation and discovery", async () => {
  vi.stubEnv("ALLOW_CUSTOM_AI_LOOPBACK", "1");
  const local = { ...config, apiKey: undefined, baseUrl: "http://127.0.0.1:9000/api" };
  const f = wire({ ...envelope, data: [{ id: "alpha" }] });
  await expect(discoverCustomModels(local, f.client)).rejects.toMatchObject({ statusCode: 422 });
  await expect(generateCustomOpenAi({ ...config, apiKey: undefined }, request, context, f.client)).rejects.toMatchObject({ statusCode: 422 });
  expect(f.calls).toHaveLength(0);
  await discoverCustomModels(local, f.client, { allowLoopback: true });
  await generateCustomOpenAi(local, request, context, f.client, { allowLoopback: true });
  expect(f.calls.map(call => Object.keys(call.options.headers!).sort())).toEqual([
    ["Accept-Encoding", "Host"], ["Accept-Encoding", "Content-Type", "Host"] ]);
});

it("reports 422 PROVIDER_MODEL_LIST_EMPTY when zero valid IDs remain", async () => {
  await expect(discoverCustomModels(config, wire({ data: [{ id: "" }] }).client)).rejects.toMatchObject({ code: "PROVIDER_MODEL_LIST_EMPTY", statusCode: 422 });
});
it("reports 502 PROVIDER_MODEL_LIST_INVALID for malformed list envelopes and invalid JSON", async () => {
  for (const f of [wire({ data: {} }), outboundFixture({ chunks: [Buffer.from("{")] })]) {
    await expect(discoverCustomModels(config, f.client)).rejects.toMatchObject({ code: "PROVIDER_MODEL_LIST_INVALID", statusCode: 502 });
  }
});

it("accepts equal identity with valid output and prices returned counts", async () => {
  await expect(run({ ...envelope, usage: { prompt_tokens: 2, completion_tokens: 4 } })).resolves.toMatchObject({
    identityStatus: "verified", output: { content: "Copy" }, inputTokens: 2, outputTokens: 4, spendCalculated: true, costUsd: expect.closeTo(0.00001, 12) });
});
it("labels nonempty mismatch unverified model identity and preserves both IDs", async () => {
  await expect(run({ ...envelope, model: "other" })).resolves.toMatchObject({ requestedModel: "alpha", returnedModel: "other",
    identityStatus: "unverified_model_identity", identityNotice: "unverified model identity" });
});
it.each([undefined, "", "  "])("rejects missing or blank model %j with 502 PROVIDER_IDENTITY_INVALID", async model => {
  await expect(run({ ...envelope, model })).rejects.toMatchObject({ statusCode: 502, code: "PROVIDER_IDENTITY_INVALID" });
});
it("accepts absent counts without estimating usage or spend", async () => {
  const result = await run(envelope);
  expect(result).toMatchObject({ output: { content: "Copy" }, usageReturned: false, spendCalculated: false });
  for (const key of ["costUsd", "inputTokens", "outputTokens"]) expect(result).not.toHaveProperty(key);
});
it.each([["partial", undefined], ["negative", -1], ["decimal", 0.5], ["nonnumeric", "1"]])(
  "accepts %s token counts with malformed usage and no cost", async (_name, completion_tokens) => {
    const result = await run({ ...envelope, usage: { prompt_tokens: 1, completion_tokens } });
    expect(result).toMatchObject({ output: { content: "Copy" }, usageStatus: "malformed_usage", usageNotice: "malformed usage", spendCalculated: false });
    expect(result).not.toHaveProperty("costUsd");
  });
it("leaves unclear timeout uncounted after one attempt", async () => {
  vi.useFakeTimers();
  const f = outboundFixture({ hang: "headers" });
  const failed = expect(generateCustomOpenAi(config, request, context, f.client)).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT", statusCode: 504 });
  await vi.advanceTimersByTimeAsync(25000);
  await failed;
  expect(f.calls).toHaveLength(1);
});
it.each([["JSON", "{"], ["schema", "{}"], ["length", JSON.stringify({ content: "x".repeat(161) })]])(
  "rejects generation %s violation with 502 OUTPUT_SCHEMA_INVALID", async (_name, content) => {
    await expect(run({ ...envelope, choices: [{ message: { content } }] })).rejects.toMatchObject({ statusCode: 502,
      errorCode: "OUTPUT_SCHEMA_INVALID" });
  });

const privateDetail = "private upstream diagnostic";

async function checkWireError(operation: "generation" | "discovery", status: number, body: string,
  code: string, retryable: boolean) {
  const fixture = outboundFixture({ status, chunks: [Buffer.from(body)] });
  const call = operation === "generation"
    ? generateCustomOpenAi(config, request, context, fixture.client)
    : discoverCustomModels(config, fixture.client);
  const error = await call.then(() => { throw new Error("Expected provider failure"); }, reason => reason);
  expect(error).toMatchObject({ statusCode: 502, code, retryable, message: code });
  expect(JSON.stringify(error)).not.toContain(privateDetail);
  expect(fixture.calls).toHaveLength(1);
}

it("classifies explicit structured generation model_not_found without exposing upstream text", async () => {
  const body = JSON.stringify({ error: { code: "model_not_found", message: privateDetail } });
  await checkWireError("generation", 404, body, "PROVIDER_MODEL_NOT_FOUND", false);
});
it("keeps text-only generation 404 generic despite model_not_found in its body", async () => {
  await checkWireError("generation", 404, "model_not_found " + privateDetail, "PROVIDER_HTTP_ERROR", false);
});
it("keeps discovery 404 generic even for a structured model_not_found", async () => {
  await checkWireError("discovery", 404, JSON.stringify({ error: { code: "model_not_found" } }), "PROVIDER_HTTP_ERROR", false);
});

for (const operation of ["generation", "discovery"] as const) {
  it.each([[400, false], [401, false], [403, false], [404, false], [422, false], [429, true],
    [500, true], [503, true], [599, true]] as const)(
    operation + " maps HTTP %i to generic 502 with retryable=%s, one send and no upstream detail", async (status, retryable) => {
      const body = JSON.stringify({ error: { code: "other", message: "model_not_found " + privateDetail } });
      await checkWireError(operation, status, body, "PROVIDER_HTTP_ERROR", retryable);
    });
}
