import { expect, it } from "vitest";
import { validateCustomConfig } from "../src/modules/ai/custom.js";
import { listModelsForCustomSave } from "../src/modules/ai/models.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

const cases = [
  { protocol: "openai-compatible", path: "/api/models", headers: { Authorization: "Bearer dummy" }, field: "data", key: "id", prefix: "" },
  { protocol: "anthropic-messages", path: "/api/v1/models", headers: { "x-api-key": "dummy", "anthropic-version": "2023-06-01" }, field: "data", key: "id", prefix: "" },
  { protocol: "gemini-generate-content", path: "/api/models", headers: { "x-goog-api-key": "dummy" }, field: "models", key: "name", prefix: "models/" },
] as const;

const wire = (value: unknown) => outboundFixture({ chunks: [Buffer.from(JSON.stringify(value))] });
const config = (protocol: string) => validateCustomConfig({ configName: "fixture", protocol,
  baseUrl: "https://provider.example/api", apiKey: "dummy", presetModels: ["old", "Alpha"] });

it.each(cases)("discovers $protocol through checked transport and appends valid unique IDs", async ({ protocol, path, headers, field, key, prefix }) => {
  const f = wire({ [field]: [{ [key]: prefix + "Alpha" }, { [key]: prefix + "alpha" },
    null, { [key]: 4 }, { [key]: prefix + "bad?" }, { [key]: prefix + "beta" }, { [key]: prefix + "alpha" }] });
  await expect(listModelsForCustomSave(config(protocol), f.client, false)).resolves.toEqual(["old", "Alpha", "alpha", "beta"]);
  expect(f.calls).toHaveLength(1);
  expect(f.calls[0].options).toMatchObject({ method: "GET", path, headers: { Host: "provider.example", "Accept-Encoding": "identity", ...headers } });
});

it.each(cases)("clears old presets when $protocol endpoint changes", async ({ protocol, field, key, prefix }) => {
  const f = wire({ [field]: [{ [key]: prefix + "new" }] });
  await expect(listModelsForCustomSave(config(protocol), f.client, true)).resolves.toEqual(["new"]);
  expect(f.calls).toHaveLength(1);
});

it.each(cases)("returns 502 for malformed $protocol lists", async ({ protocol, field }) => {
  for (const f of [wire({ [field]: {} }), outboundFixture({ chunks: [Buffer.from("{")] })]) {
    await expect(listModelsForCustomSave(config(protocol), f.client, false)).rejects.toMatchObject({ statusCode: 502, code: "PROVIDER_MODEL_LIST_INVALID" });
  }
});

it.each(cases)("returns 422 when $protocol has no valid models, even with presets", async ({ protocol, field, key, prefix }) => {
  const f = wire({ [field]: [null, { [key]: prefix + "bad?" }] });
  await expect(listModelsForCustomSave(config(protocol), f.client, false)).rejects.toMatchObject({ statusCode: 422, code: "PROVIDER_MODEL_LIST_EMPTY" });
});

it.each(["dashscope.aliyuncs.com", "dashscope-intl.aliyuncs.com"])("keeps discovery offline for held host %s", async host => {
  for (const endpointChanged of [false, true]) {
    const f = wire({ data: [{ id: "new" }] });
    const heldConfig = validateCustomConfig({ configName: "fixture", protocol: "openai-compatible",
      baseUrl: `https://${host}/compatible-mode/v1`, apiKey: "dummy", presetModels: ["old"] });
    await expect(listModelsForCustomSave(heldConfig, f.client, endpointChanged)).resolves.toBeNull();
    expect(f.calls).toHaveLength(0);
    expect(f.lookup).not.toHaveBeenCalled();
  }
});

it("allows 61 consecutive discoveries in one rate window", async () => {
  const f = outboundFixture({ chunks: [Buffer.from('{"data":[{"id":"one"}]}')] }, () => 0);
  const candidate = config("openai-compatible");
  for (let i = 0; i < 61; i++) {
    await expect(listModelsForCustomSave(candidate, f.client, true)).resolves.toEqual(["one"]);
  }
  expect(f.calls).toHaveLength(61);
});
