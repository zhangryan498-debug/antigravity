import type { AiModelSelection } from "../src/db/repository.js";
import type { ModelPrice } from "../src/modules/ai/providers.js";

/** Offline arithmetic fixture, not an official price or production qualification. */
export function syntheticPricedModels(provider: string, models: readonly AiModelSelection[], region = "global") {
  return models.map((model, index) => ({ ...model, price: {
    provider, region, modelId: model.modelId,
    inputUsdMicrosPerMillionTokens: index === 0 ? 2_000_000 : 3_000_000,
    outputUsdMicrosPerMillionTokens: index === 0 ? 7_000_000 : 11_000_000,
    evidence: { kind: "synthetic", reference: "B3 offline fixture only; no official price claim" },
  } satisfies ModelPrice }));
}
