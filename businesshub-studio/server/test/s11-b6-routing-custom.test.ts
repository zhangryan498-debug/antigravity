import { expect, it, vi } from "vitest";
import { AiRequestBudget, runValidatedSuggestionGeneration } from "../src/modules/ai/providers.js";
import { syntheticPricedModels } from "./synthetic-model-prices.js";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { discoverCustomModels, generateCustomOpenAi } from "../src/modules/ai/custom.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

const config = { configName: "fixture", apiKey: "dummy", presetModels: ["listed"] };
const input = { configRef: "fixture", revision: 1, model: "vendor/freehand" };
const context = { target: { kind: "site", field: "headline" } as const, state: createDefaultStudioSeed() };
const result = { data: [{ id: "listed" }], model: input.model, choices: [{ message: { content: '{"content":"Copy"}' } }] };

it("stops held-host generation and direct discovery before DNS", async () => {
  const held = { ...config, baseUrl: "https://dashscope-intl.aliyuncs.com/api" };
  const fake = outboundFixture();
  const denied = { code: "OUTBOUND_DESTINATION_DENIED", statusCode: 422 };
  await expect(generateCustomOpenAi(held, input, context, fake.client)).rejects.toMatchObject(denied);
  await expect(discoverCustomModels(held, fake.client)).rejects.toMatchObject(denied);
  expect(fake.lookup).toHaveBeenCalledTimes(0);
  expect(fake.calls).toHaveLength(0);
});

it("generates with a freehand ID and discovers models across a burst and 1025 public hosts", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(123456);
  const reserve = vi.spyOn(AiRequestBudget.prototype, "reserve");
  const consume = vi.spyOn(AiRequestBudget.prototype, "consume");
  const [priced] = syntheticPricedModels("openai", [{ modelId: "fixture", displayName: "Fixture" }]);
  const reply = { ...result, model: priced.modelId, usage: { prompt_tokens: 2, completion_tokens: 3 } };
  const official = vi.fn(async () => Response.json(reply));
  const legacy = vi.fn(async () => Response.json(reply));
  const fake = outboundFixture({ chunks: [Buffer.from(JSON.stringify(result))] }, () => 0);
  try {
    for (let i = 0; i < 1085; i++) {
      const tenantId = "tenant-" + Math.max(0, i - 60);
      for (const catalog of [true, false]) {
        const route = catalog ? { modelRegion: "global", modelPrice: priced.price } : { openaiBaseUrl: "https://legacy.example" };
        const generated = await runValidatedSuggestionGeneration("openai", context.target, context.state,
          { ...route, openaiApiKey: "dummy", openaiModel: priced.modelId },
          { tenantId, fetchImpl: catalog ? official : legacy });
        expect(generated).toMatchObject({ provider: "openai", model: priced.modelId, output: { content: "Copy" } });
      }
      const gateway = { ...config, baseUrl: `https://gateway-${Math.max(0, i - 60)}.example/api` };
      await expect(discoverCustomModels(gateway, fake.client)).resolves.toEqual(["listed"]);
      const generated = await generateCustomOpenAi(gateway, input, context, fake.client);
      expect(generated).toMatchObject({ requestedModel: input.model, returnedModel: input.model, output: { content: "Copy" } });
      expect(JSON.parse(fake.calls[2 * i + 1].body!).model).toBe(input.model);
    }
    expect(fake.calls).toHaveLength(2170);
    expect(official).toHaveBeenCalledTimes(1085);
    expect(legacy).toHaveBeenCalledTimes(1085);
    expect(reserve).not.toHaveBeenCalled();
    expect(consume).not.toHaveBeenCalled();
  } finally {
    clock.mockRestore();
    reserve.mockRestore();
    consume.mockRestore();
  }
});
