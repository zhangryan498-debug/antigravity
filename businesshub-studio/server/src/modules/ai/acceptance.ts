import type { LlmProviderId } from "../../contracts.js";
import type { AiModelAcceptance, Repository } from "../../db/repository.js";
import type { AiModelConfiguration, AiRouteConfiguration, QualifiedModelList } from "./configuration.js";
import { AiSettingsError, readTenantAiContext, resolveTenantAiCredential } from "./settings.js";
import { captureModelPrice, selectProviderAdapter, type ProviderEnvConfig } from "./providers.js";
import type { CredentialKeys } from "../shopify/credentials.js";

export class AiGenerationSelectionError extends Error {
  constructor(readonly code: "LLM_MODEL_NOT_ALLOWED" | "LLM_MODEL_UNAVAILABLE" | "LLM_ROUTE_UNSUPPORTED" | "LLM_ROUTE_CHANGED") { super(code); }
}

/** Resolve once before acceptance. A saved pin is a client preset, never a server fallback. */
export async function prepareAiGeneration(repo: Repository, tenantId: string, userId: string,
  input: { provider: LlmProviderId; model?: unknown }, config: ProviderEnvConfig,
  options: { aiModelConfiguration?: AiModelConfiguration; aiConfiguredRoutes?: AiRouteConfiguration;
    aiQualifiedModels?: readonly QualifiedModelList[]; aiCredentialKeys?: CredentialKeys }) {
  const { settings, context } = await readTenantAiContext(repo, tenantId, options.aiModelConfiguration ?? {},
    options.aiQualifiedModels, options.aiConfiguredRoutes);
  if (!context) {
    if (settings) throw new AiGenerationSelectionError("LLM_ROUTE_UNSUPPORTED");
    if (input.model !== undefined) throw new AiGenerationSelectionError("LLM_MODEL_NOT_ALLOWED");
    // Existing server-managed callers retain their route until administrator opt-in.
    return { provider: input.provider, config, acceptance: undefined };
  }
  if (input.provider !== "auto" && input.provider !== context.provider) throw new AiGenerationSelectionError("LLM_MODEL_NOT_ALLOWED");
  const explicit = input.model !== undefined;
  if (explicit && (typeof input.model !== "string" || !input.model.trim())) throw new AiGenerationSelectionError("LLM_MODEL_NOT_ALLOWED");
  const selectedId = explicit ? input.model : await repo.getTenantDefaultModel(tenantId) ?? context.serverModel;
  const model = context.provider === "bailian" ? undefined : context.eligibleModels.find(item => item.modelId === selectedId);
  if (!model) throw new AiGenerationSelectionError(explicit ? "LLM_MODEL_NOT_ALLOWED" : "LLM_MODEL_UNAVAILABLE");
  const price = captureModelPrice(model.price, context.provider, context.region, model.modelId);
  if (!price) throw new AiGenerationSelectionError("LLM_MODEL_UNAVAILABLE");
  const route = options.aiConfiguredRoutes?.find(item => item.provider === context.provider && item.region === context.region);
  if (!route || !["openai", "anthropic", "gemini"].includes(context.provider)) throw new AiGenerationSelectionError("LLM_ROUTE_UNSUPPORTED");
  const credential = settings ? await resolveTenantAiCredential(repo, tenantId, options.aiCredentialKeys, options.aiConfiguredRoutes!) : undefined;
  if (settings && !credential) throw new AiSettingsError("LLM_CREDENTIAL_UNAVAILABLE");
  if (credential && (credential.provider !== context.provider || credential.region !== context.region)) throw new AiGenerationSelectionError("LLM_ROUTE_CHANGED");
  const provider = context.provider as LlmProviderId;
  const captured: ProviderEnvConfig = { ...config, allowMockFallback: false, modelPrice: price, modelRegion: context.region,
    [`${provider}BaseUrl`]: route.baseUrl, [`${provider}Model`]: model.modelId,
    ...(credential ? { [`${provider}ApiKey`]: credential.apiKey } : {}) };
  selectProviderAdapter(provider, captured);
  const acceptance: AiModelAcceptance = { tenantId, userId, provider: context.provider, region: context.region,
    ...(explicit ? { model: { modelId: model.modelId, displayName: model.displayName } } : {}) };
  return { provider, config: captured, acceptance };
}
