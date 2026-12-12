import { describe, expect, it, vi } from "vitest";
import { discoverCustomModels, validateCustomConfig, validateCustomGeneration } from "../src/modules/ai/custom.js";

const base = { configName: "Example", baseUrl: "https://api.example.com/gateway", apiKey: "fixture" };
const ref = { configRef: "cfg_1", revision: 1 };
const protocols = ["openai-compatible", "anthropic-messages", "gemini-generate-content"] as const;

describe("S11-B1 custom input", () => {
  it("defaults to OpenAI and trims only ASCII spaces while preserving case", () => {
    expect(validateCustomConfig({ ...base, baseUrl: " " + base.baseUrl + "/ ", apiKey: " \u00a0Key ",
      defaultModelId: " Acme/One " })).toMatchObject({ protocol: protocols[0], baseUrl: base.baseUrl,
      apiKey: "\u00a0Key", defaultModelId: "Acme/One" });
  });
  it.each(protocols)("uses the %s GET contract, skips invalid entries and merges exact IDs", async protocol => {
    const gemini = protocol === protocols[2];
    const fetch = vi.fn().mockResolvedValue(gemini
      ? { models: [{ name: "models/One" }, { name: "models/one" }, { name: "models/not/one" }] }
      : { data: [{ id: "One" }, { id: "one" }, {}, { id: "#bad" }] });
    expect(await discoverCustomModels({ ...base, protocol, presetModels: ["One"] }, fetch)).toEqual(["One", "one"]);
    const anthropic = protocol === protocols[1];
    expect(fetch.mock.calls).toEqual([[{ method: "GET", url: base.baseUrl + (anthropic ? "/v1/models" : "/models"),
      headers: { "Accept-Encoding": "identity", ...(anthropic ? { "anthropic-version": "2023-06-01", "x-api-key": "fixture" }
        : gemini ? { "x-goog-api-key": "fixture" } : { Authorization: "Bearer fixture" }) } }]]);
  });
  it.each([null, {}, { data: {} }])("maps malformed list to 502", async payload => {
    await expect(discoverCustomModels(base, async () => payload)).rejects.toMatchObject({ statusCode: 502, code: "PROVIDER_MODEL_LIST_INVALID" });
  });
  it("maps zero valid fetched IDs to 422 even with saved presets", async () => {
    await expect(discoverCustomModels({ ...base, presetModels: ["prior"] }, async () => ({ data: [{ id: "\n" }] })))
      .rejects.toMatchObject({ statusCode: 422, code: "PROVIDER_MODEL_LIST_EMPTY" });
  });
  it.each(["low", "medium", "high"])("accepts declared %s effort and freehand scoped overrides", effort => {
    const config = validateCustomConfig({ ...base, supportsReasoningEffort: true, defaultModelId: "old" });
    expect(validateCustomGeneration({ ...ref, model: " New/ID ", reasoningEffort: effort }, config))
      .toEqual({ ...ref, model: "New/ID", reasoningEffort: effort });
    expect(validateCustomGeneration(ref, config)).toEqual({ ...ref, model: "old" });
  });
  it("requires an effective model and enforces the generation field allowlist", () => {
    const config = validateCustomConfig(base);
    expect(() => validateCustomGeneration(ref, config)).toThrow("VALIDATION_FAILED");
    for (const extra of [{ apiKey: "x" }, { baseUrl: base.baseUrl }, { reasoningEffort: "low" }, { routeMode: "official" }])
      expect(() => validateCustomGeneration({ ...ref, model: "id", ...extra }, config)).toThrow("VALIDATION_FAILED");
    expect(() => validateCustomGeneration({ ...ref, model: ".." }, config)).toThrow("LLM_MODEL_NOT_ALLOWED");
  });
  it("preserves split zero and unknown USD prices per million tokens", () => {
    const prices = [{ model: "A", inputUsdPerMillion: 0, outputUsdPerMillion: null },
      { model: "B", inputUsdPerMillion: null, outputUsdPerMillion: 2 }];
    expect(validateCustomConfig({ ...base, prices }).prices).toEqual(prices);
  });
  it("accepts exact byte and character bounds", () => {
    const prefix = base.baseUrl + "/";
    expect(validateCustomConfig({ ...base, baseUrl: prefix.padEnd(2048, "x"), apiKey: "é".repeat(4096),
      defaultModelId: "é".repeat(200) }).defaultModelId).toHaveLength(200);
  });
  it.each([1, 65535])("allows public HTTPS and opted-in keyless loopback on port %i", async port => {
    validateCustomConfig({ ...base, baseUrl: "https://example.com:" + port });
    for (const host of ["127.0.0.1", "[::1]", "localhost"]) {
      const config = { ...base, baseUrl: "http://" + host + ":" + port, apiKey: undefined };
      const fetch = vi.fn().mockResolvedValue({ data: [{ id: "id" }] });
      expect(() => validateCustomConfig(config)).toThrow("OUTBOUND_DESTINATION_DENIED");
      await discoverCustomModels(config, fetch, { allowLoopback: true, localhostAnswers: [{ address: "::1", family: 6 }] });
      expect(fetch.mock.calls[0][0].headers).toEqual({ "Accept-Encoding": "identity" });
    }
  });
  it("denies empty, non-loopback, mixed, and family-mismatched localhost answers", () => {
    for (const answers of [[], [{ address: "1.1.1.1", family: 4 }], [{ address: "::1", family: 4 }],
      [{ address: "127.0.0.1", family: 4 }, { address: "192.168.1.1", family: 4 }]])
      expect(() => validateCustomConfig({ ...base, baseUrl: "http://localhost" }, { allowLoopback: true, localhostAnswers: answers }))
        .toThrow("OUTBOUND_DESTINATION_DENIED");
  });
  it("revalidates a stored Unicode gateway identically at the canonical byte limit", () => {
    const prefix = (base.baseUrl + "/caf").padEnd(2042, "a");
    const saved = validateCustomConfig({ ...base, baseUrl: prefix + "é" });
    expect(saved.baseUrl).toBe(prefix + "%C3%A9");
    expect(Buffer.byteLength(saved.baseUrl)).toBe(2048);
    expect(validateCustomConfig(saved).baseUrl).toBe(saved.baseUrl);
  });
  it("rejects ambiguous, malformed and oversized canonical paths before fetch or write", async () => {
    const fetch = vi.fn(), write = vi.fn();
    for (const path of ["%2F", "%2e%2e", "%252F", "%", "%C3", "%FF", "é".repeat(350)]) {
      await expect(discoverCustomModels({ ...base, baseUrl: base.baseUrl + "/" + path }, fetch).then(write))
        .rejects.toThrow("VALIDATION_FAILED");
    }
    expect(fetch).toHaveBeenCalledTimes(0);
    expect(write).toHaveBeenCalledTimes(0);
  });
  it.each(protocols)("sends one protocol-fixed auth header for credentialed %s loopback", async protocol => {
    const fetch = vi.fn().mockResolvedValue({ data: [{ id: "id" }], models: [{ name: "models/id" }] });
    await discoverCustomModels({ ...base, protocol, baseUrl: "http://127.0.0.1" }, fetch, { allowLoopback: true });
    const expected = protocol === protocols[0] ? { Authorization: "Bearer fixture" }
      : protocol === protocols[1] ? { "x-api-key": "fixture", "anthropic-version": "2023-06-01" }
      : { "x-goog-api-key": "fixture" };
    expect(fetch.mock.calls[0][0].headers).toEqual({ "Accept-Encoding": "identity", ...expected });
  });
  it("rejects missing or invalid configRef and revision", () => {
    const config = validateCustomConfig({ ...base, defaultModelId: "model" });
    for (const request of [{ revision: 1 }, { configRef: ref.configRef }, { ...ref, configRef: "" },
      { ...ref, configRef: "a/b" }, { ...ref, revision: 0 }, { ...ref, revision: 1.5 }, { ...ref, revision: "1" }])
      expect(() => validateCustomGeneration(request, config)).toThrow("VALIDATION_FAILED");
  });
  it("omits reasoning effort when the configuration has no support", () => {
    const config = validateCustomConfig({ ...base, defaultModelId: "model", supportsReasoningEffort: false });
    expect(validateCustomGeneration(ref, config)).not.toHaveProperty("reasoningEffort");
  });
  it("rejects invalid input before any fetch or write", async () => {
    const fetch = vi.fn(), write = vi.fn();
    const invalid = [
      { protocol: "other" }, { apiKey: undefined }, { apiKey: " " }, { apiKey: "é".repeat(4097) },
      { baseUrl: base.baseUrl.padEnd(2049, "x") }, { defaultModelId: "x".repeat(201) },
      { protocol: protocols[2], defaultModelId: "a/b" }, { reasoningEffort: "low" },
      { supportsReasoningEffort: true, reasoningEffort: "max" },
      { prices: [{ model: "A", inputUsdPerMillion: -1, outputUsdPerMillion: 0 }] },
      ...["\r", "\n", "\0", "\x1f", "\x7f", "\t"].flatMap(control =>
        [{ apiKey: control + "key" }, { baseUrl: base.baseUrl + control }, { defaultModelId: "id" + control }]),
      ...["http://example.com", "https://example.com:0", "https://example.com:65536",
        "https://u@example.com", base.baseUrl + "?", base.baseUrl + "#", base.baseUrl + "/../x", base.baseUrl + "/%2f",
        ...["10.0.0.1", "169.254.169.254", "168.63.129.16", "[fe80::1]"].map(host => "https://" + host)].map(baseUrl => ({ baseUrl })),
    ];
    for (const patch of invalid) await expect(discoverCustomModels({ ...base, ...patch }, fetch).then(write)).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(0);
    expect(write).toHaveBeenCalledTimes(0);
  });
});
