import { captureModelPrice, type ModelPrice } from "./providers.js";
import type { AiModelSelection, Repository } from "../../db/repository.js";

// Server-owned, tenant-bound configuration. Only qualified models enter this list;
// no provider discovery or user-supplied provider/region overrides are accepted.
export type TenantAiModelContext = {
  provider: string;
  region: string;
  serverModel: string;
  eligibleModels: readonly (AiModelSelection & { price?: ModelPrice })[];
};

export function selectableAiModels(context: TenantAiModelContext) {
  // Recheck mutable runtime configuration; qualification alone does not imply an applicable price.
  return context.provider === "bailian" ? [] : context.eligibleModels.flatMap(option => {
    const price = captureModelPrice(option.price, context.provider, context.region, option.modelId);
    return price ? [{ ...option, price }] : [];
  });
}

export async function readAiModels(
  repo: Repository,
  tenantId: string,
  userId: string,
  context: TenantAiModelContext,
) {
  // Bailian remains closed until its separately authorized condition 5 passes.
  const eligibleModels = selectableAiModels(context).map(
    ({ modelId, displayName }) => ({ modelId, displayName }),
  );
  const tenantDefault = await repo.getTenantDefaultModel(tenantId);
  const defaultId = tenantDefault ?? context.serverModel;
  const defaultOption = eligibleModels.find(model => model.modelId === defaultId);
  const remembered = await repo.getAiModelPreference({ tenantId, userId, provider: context.provider, region: context.region });
  const rememberedOption = remembered && eligibleModels.find(model => model.modelId === remembered.modelId);
  return {
    provider: context.provider,
    region: context.region,
    eligibleModels,
    effectiveDefault: defaultOption ? { ...defaultOption, source: tenantDefault === undefined ? "server" : "tenant" } : null,
    defaultUnavailable: !defaultOption,
    rememberedModel: remembered ? { modelId: remembered.modelId,
      displayName: rememberedOption?.displayName ?? remembered.displayName, selectable: Boolean(rememberedOption) } : null,
    rememberedUnavailable: Boolean(remembered && !rememberedOption),
  };
}
