import { expect, it } from "vitest";
import { validateCustomConfig, validateCustomGeneration } from "../src/modules/ai/custom.js";
import { listModelsForCustomSave } from "../src/modules/ai/models.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

const base = { configName: "fixture", protocol: "openai-compatible", baseUrl: "https://provider.example/api",
  apiKey: "dummy", presetModels: ["preset-model"] };
const ref = { configRef: "cfg_1", revision: 1 };

it("accepts a freehand model outside presets and preserves the chosen ID", () => {
  const config = validateCustomConfig(base);
  expect(config.presetModels).toEqual(["preset-model"]);
  expect(validateCustomGeneration({ ...ref, model: "Vendor/Freehand-1" }, config))
    .toEqual({ ...ref, model: "Vendor/Freehand-1" });
});

it("rejects invalid freehand model syntax", () => {
  const config = validateCustomConfig(base);
  expect(() => validateCustomGeneration({ ...ref, model: "bad?model" }, config))
    .toThrow("LLM_MODEL_NOT_ALLOWED");
});

it.each(["dashscope.aliyuncs.com", "dashscope-intl.aliyuncs.com"])("holds %s offline when saving with either endpoint state", async host => {
  const config = validateCustomConfig({ ...base, baseUrl: `https://${host}/compatible-mode/v1` });
  expect(config.baseUrl).toBe(`https://${host}/compatible-mode/v1`);
  for (const endpointChanged of [false, true]) {
    const fake = outboundFixture({ chunks: [Buffer.from('{"data":[{"id":"new"}]}')] });
    await expect(listModelsForCustomSave(config, fake.client, endpointChanged)).resolves.toBeNull();
    expect(fake.lookup).not.toHaveBeenCalled();
    expect(fake.calls).toHaveLength(0);
  }
});
