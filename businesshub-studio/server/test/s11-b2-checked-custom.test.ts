import { afterEach, expect, it, vi } from "vitest";
import { OUTBOUND_MAX_BYTES, type CustomRequest } from "../src/modules/outbound.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

import { createDefaultStudioSeed } from "../src/contracts.js";
import { AiRequestBudget, runValidatedSuggestionGeneration } from "../src/modules/ai/providers.js";
import { syntheticPricedModels } from "./synthetic-model-prices.js";

const base: CustomRequest = { baseUrl: "https://gateway.example:8443/prefix", path: "models",
  action: "discovery", protocol: "openai-compatible", apiKey: "fixture" };
const denied = { code: "OUTBOUND_DESTINATION_DENIED", statusCode: 422 };
const publicAnswer = { address: "93.184.216.34", family: 4 };
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

it.each(["10.0.0.1", "172.16.1.1", "192.168.0.1", "169.254.169.254", "168.63.129.16", "::1", "malformed"])(
  "rejects mixed public and unsafe DNS including %s before connecting", async address => {
    vi.stubEnv("ALLOW_CUSTOM_AI_LOOPBACK", "1");
    const f = outboundFixture();
    f.lookup.mockResolvedValue([publicAnswer, { address, family: address.includes(":") ? 6 : 4 }]);
    await expect(f.client.requestCustom(base)).rejects.toMatchObject(denied);
    expect(f.calls).toHaveLength(0);
  });

it("rejects empty and wrong-family DNS and maps lookup failure without connecting", async () => {
  const f = outboundFixture();
  f.lookup.mockResolvedValueOnce([]).mockResolvedValueOnce([{ ...publicAnswer, family: 6 }])
    .mockRejectedValueOnce(new Error("fixture"));
  for (const error of [denied, denied, { code: "OUTBOUND_NETWORK_ERROR", statusCode: 502 }]) {
    await expect(f.client.requestCustom(base)).rejects.toMatchObject(error);
  }
  expect(f.calls).toHaveLength(0);
});

it("pins the first safe IP under rebinding, preserving Host, TLS SNI, certificate checks and prefix", async () => {
  const f = outboundFixture();
  f.lookup.mockResolvedValueOnce([publicAnswer, { address: "1.1.1.1", family: 4 }])
    .mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
  await f.client.requestCustom(base);
  expect(f.calls[0].options).toMatchObject({ hostname: publicAnswer.address, protocol: "https:", port: 8443,
    servername: "gateway.example", agent: false, path: "/prefix/models", headers: { Host: "gateway.example:8443" } });
  expect(f.calls[0].options.rejectUnauthorized).not.toBe(false);
  expect(f.lookup).toHaveBeenCalledTimes(1);
  await expect(f.client.requestCustom(base)).rejects.toMatchObject(denied);
  expect(f.calls).toHaveLength(1);
});

it("defaults loopback off and rejects invalid local ports, aliases and escaping paths", async () => {
  const f = outboundFixture();
  vi.stubEnv("ALLOW_CUSTOM_AI_LOOPBACK", undefined);
  for (const host of ["127.0.0.1", "[::1]", "localhost"]) {
    await expect(f.client.requestCustom({ ...base, baseUrl: "http://" + host })).rejects.toMatchObject(denied);
  }
  vi.stubEnv("ALLOW_CUSTOM_AI_LOOPBACK", "1");
  for (const host of ["localhost:0", "localhost:65536", "127.1", "10.0.0.1", "168.63.129.16"]) {
    await expect(f.client.requestCustom({ ...base, baseUrl: "http://" + host })).rejects.toMatchObject(denied);
  }
  for (const path of ["//other.example", "../escape", "%2e%2e/escape", "models?key=x"]) {
    await expect(f.client.requestCustom({ ...base, path })).rejects.toMatchObject(denied);
  }
  expect(f.lookup).not.toHaveBeenCalled();
  expect(f.calls).toHaveLength(0);
});

it("allows HTTP loopback at boundary and interior ports, only when all localhost answers are loopback", async () => {
  vi.stubEnv("ALLOW_CUSTOM_AI_LOOPBACK", "1");
  const f = outboundFixture();
  f.lookup.mockResolvedValue([{ address: "::1", family: 6 }, { address: "127.0.0.1", family: 4 }]);
  for (const host of ["127.0.0.1", "[::1]", "localhost"]) {
    for (const port of [1, 4312, 65535]) {
      await f.client.requestCustom({ ...base, baseUrl: "http://" + host + ":" + port, apiKey: null });
      expect(f.calls.at(-1)?.options).toMatchObject({ protocol: "http:", port });
      expect(f.calls.at(-1)?.options.headers).toEqual({ Host: host + ":" + port, "Accept-Encoding": "identity" });
    }
  }
  f.lookup.mockResolvedValue([publicAnswer]);
  await expect(f.client.requestCustom({ ...base, baseUrl: "https://localhost" })).rejects.toMatchObject(denied);
  expect(f.calls).toHaveLength(9);
});

it.each([["anthropic-messages", "x-api-key"], ["gemini-generate-content", "x-goog-api-key"],
  ["openai-compatible", "Authorization"]] as const)("sends exactly one fixed credential for %s", async (protocol, name) => {
  vi.stubEnv("ALLOW_CUSTOM_AI_LOOPBACK", "1");
  const f = outboundFixture();
  for (const baseUrl of [base.baseUrl, "http://127.0.0.1:8000"]) {
    await f.client.requestCustom({ ...base, protocol, baseUrl });
    const headers = f.calls.at(-1)?.options.headers ?? {};
    expect(Object.keys(headers).filter(k => ["x-api-key", "x-goog-api-key", "Authorization"].includes(k))).toEqual([name]);
  }
  await expect(f.client.requestCustom({ ...base, apiKey: null })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
});

it.each([301, 302, 307, 308])("denies redirect %i without following", async status => {
  const f = outboundFixture({ status, headers: { location: "/other" } });
  await expect(f.client.requestCustom(base)).rejects.toMatchObject({ code: "OUTBOUND_REDIRECT_DENIED", statusCode: 502 });
  expect(f.calls).toHaveLength(1);
});

it("denies gzip and destroys the response", async () => {
  const f = outboundFixture({ headers: { "content-encoding": "gzip" } });
  await expect(f.client.requestCustom(base)).rejects.toMatchObject({ code: "OUTBOUND_ENCODING_DENIED", statusCode: 502 });
  expect(f.calls[0].response.destroyed).toBe(true);
});

it("rejects request over 6 MiB before DNS or TCP", async () => {
  const f = outboundFixture();
  await expect(f.client.requestCustom({ ...base, action: "generation", body: "x".repeat(OUTBOUND_MAX_BYTES) + "x" }))
    .rejects.toMatchObject({ statusCode: 413, code: "PROVIDER_BODY_TOO_LARGE" });
  expect(f.lookup).not.toHaveBeenCalled();
  expect(f.calls).toHaveLength(0);
});

it("destroys declared and streamed responses over 6 MiB", async () => {
  for (const reply of [{ headers: { "content-length": String(OUTBOUND_MAX_BYTES + 1) } },
    { chunks: [Buffer.alloc(OUTBOUND_MAX_BYTES), Buffer.alloc(1)] }]) {
    const f = outboundFixture(reply);
    await expect(f.client.requestCustom(base)).rejects.toMatchObject({ statusCode: 502, code: "PROVIDER_BODY_TOO_LARGE" });
    expect(f.calls[0].response.destroyed).toBe(true);
    expect(f.calls[0].destroyed).toBe(true);
  }
});

it.each(["generation", "test", "discovery"] as const)("aborts a stalled %s at its total deadline", async action => {
  vi.useFakeTimers();
  const f = outboundFixture({ hang: "body" });
  const check = expect(f.client.requestCustom({ ...base, action })).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT", statusCode: 504 });
  await vi.advanceTimersByTimeAsync(action === "test" ? 15_000 : 25_000);
  await check;
  expect(f.calls[0].destroyed).toBe(true);
});

it("admits checked custom and provider bursts across host, mode and tenant switches", async () => {
  const custom = outboundFixture({ status: 503 });
  const transport = vi.fn<typeof fetch>(async () => new Response(null, { status: 429 }));
  const seed = createDefaultStudioSeed();
  const [model] = syntheticPricedModels("openai", [{ modelId: "fixture", displayName: "Fixture" }]);
  const reserve = vi.spyOn(AiRequestBudget.prototype, "reserve");
  const consume = vi.spyOn(AiRequestBudget.prototype, "consume");
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now());
  try {
    // 61 rounds for tenant 0, then one round each for tenants 1..1024.
    for (let i = 0; i < 1085; i++) {
      const tenantId = "tenant-" + Math.max(0, i - 60);
      for (const action of ["generation", "discovery"] as const) {
        const response = await custom.client.requestCustom({ ...base, action,
          baseUrl: "https://gateway" + (i % 2) + ".example", path: action === "generation" ? "chat/completions" : "models" });
        expect(response.status).toBe(503);
      }
      for (const official of [true, false]) {
        const cfg = official ? { modelRegion: "global", modelPrice: model.price } : { openaiBaseUrl: "https://legacy.example" };
        await expect(runValidatedSuggestionGeneration("openai", { kind: "site", field: "headline" }, seed,
          { ...cfg, openaiApiKey: "fixture", openaiModel: model.modelId }, { tenantId, fetchImpl: transport }))
          .rejects.toMatchObject({ errorCode: "PROVIDER_HTTP_ERROR", statusCode: 502, retryable: true });
      }
    }
    expect(custom.calls).toHaveLength(2170);
    expect(transport).toHaveBeenCalledTimes(2170);
    expect(reserve).not.toHaveBeenCalled();
    expect(consume).not.toHaveBeenCalled();
  } finally {
    clock.mockRestore();
    consume.mockRestore();
    reserve.mockRestore();
  }
});

it("rejects every ASCII control in the base, path or credential before DNS or transport", async () => {
  const f = outboundFixture();
  for (const code of [...Array(32).keys(), 127]) {
    const control = String.fromCharCode(code);
    await expect(f.client.requestCustom({ ...base, baseUrl: base.baseUrl + control })).rejects.toMatchObject(denied);
    await expect(f.client.requestCustom({ ...base, path: "mod" + control + "els" })).rejects.toMatchObject(denied);
    await expect(f.client.requestCustom({ ...base, apiKey: "a" + control + "b" }))
      .rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 422 });
  }
  expect(f.lookup).not.toHaveBeenCalled();
  expect(f.calls).toHaveLength(0);
});

it.each([
  ["gemini-2.5:preview", "/prefix/models/gemini-2.5%3Apreview:generateContent"],
  ["model+v1", "/prefix/models/model%2Bv1:generateContent"],
  ["org@model", "/prefix/models/org%40model:generateContent"],
  ["my model", "/prefix/models/my%20model:generateContent"],
])("preserves the encoded wire path for %s", async (model, expectedPath) => {
  const f = outboundFixture();
  const path = `models/${encodeURIComponent(model)}:generateContent`;
  await f.client.requestCustom({ ...base, path, action: "generation", protocol: "gemini-generate-content" });
  expect(f.calls.map(call => call.options.path)).toEqual([expectedPath]);
});

it("denies unsafe paths before DNS or network", async () => {
  const f = outboundFixture();
  const escapes = ["%2e", "%2f", "%5c", "%25", "%3f", "%23", "%00", "%1f", "%7f"];
  const paths = [...escapes, ...escapes.map(escape => escape.toUpperCase()), "%", "%2", "%GG", "%C3%28",
    "\u0001", "a b", "a\\b", "a?b", "a#b", "", "/models", "models/", "a//b", "a/./b", "a/../b"];
  for (const path of paths) {
    await expect(f.client.requestCustom({ ...base, path })).rejects.toMatchObject(denied);
  }
  expect(f.lookup).not.toHaveBeenCalled();
  expect(f.calls).toHaveLength(0);
});
