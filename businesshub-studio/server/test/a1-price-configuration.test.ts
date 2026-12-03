import { expect, it } from "vitest";
import { readAiRouteConfiguration } from "../src/modules/ai/configuration.js";
import { captureModelPrice, runValidatedSuggestionGeneration, AiRequestBudget } from "../src/modules/ai/providers.js";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { syntheticPricedModels } from "./synthetic-model-prices.js";

it("keeps production unqualified and isolates rates for an identical model across regions", () => {
  expect(readAiRouteConfiguration({}).every(route => route.eligibleModels.length === 0)).toBe(true);
  const [option] = syntheticPricedModels("openai", [{ modelId: "same-name", displayName: "Synthetic" }]);
  expect(captureModelPrice(option.price, "openai", "other-region", "same-name")).toBeUndefined();
  const other = { ...option.price, region: "other-region", inputUsdMicrosPerMillionTokens: 123 };
  expect(captureModelPrice(other, "openai", "other-region", "same-name")?.inputUsdMicrosPerMillionTokens).toBe(123);
  expect(readAiRouteConfiguration({}, [{ provider: "openai", region: "global", models: [{ ...option, price: other }] }])[0].eligibleModels).toEqual([]);
  expect(readAiRouteConfiguration({}, [{ provider: "openai", region: "global", models: [{ modelId: "same-name", displayName: "Unpriced" }] }])[0].eligibleModels).toEqual([]);
});

it("rounds once using exact arithmetic and accepts the safe token boundary", async () => {
  const [option] = syntheticPricedModels("openai", [{ modelId: "synthetic", displayName: "Synthetic" }]);
  for (const [input, output, inputRate, outputRate, expected] of [[1, 1, 250000, 250000, 1], [1, 1, 200000, 200000, 0], [Number.MAX_SAFE_INTEGER, 0, 1000000, 0, Number.MAX_SAFE_INTEGER]]) {
    const result = await runValidatedSuggestionGeneration("openai", { kind: "site", field: "headline" }, createDefaultStudioSeed(), {
      openaiApiKey: "synthetic-only", openaiModel: "synthetic", modelRegion: "global",
      modelPrice: { ...option.price, inputUsdMicrosPerMillionTokens: inputRate, outputUsdMicrosPerMillionTokens: outputRate },
    }, { tenantId: "rounding-fixture", requestBudget: new AiRequestBudget(), fetchImpl: async () => Response.json({ model: "synthetic", choices: [{ message: { content: JSON.stringify({ content: "Fixture", rationale: "Synthetic" }) } }], usage: { prompt_tokens: input, completion_tokens: output } }) });
    expect(result.estimatedUsdMicros).toBe(expected);
  }
});
