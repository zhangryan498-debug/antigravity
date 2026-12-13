import { customGenerationSchema } from "../../contracts.js";
import { CustomInputError, generateCustomAnthropic, generateCustomGemini, generateCustomOpenAi,
  qualifyCustomAction, validateCustomConfig } from "./custom.js";
import { selectableAiModels } from "./models.js";
import type { LlmProviderId } from "../../contracts.js";
import type { AiModelAcceptance, Repository } from "../../db/repository.js";
import type { AiModelConfiguration, AiRouteConfiguration, QualifiedModelList } from "./configuration.js";
import { AiSettingsError, readTenantAiContext, resolveTenantAiCredential } from "./settings.js";
import { selectProviderAdapter, type ProviderEnvConfig } from "./providers.js";
import type { CredentialKeys } from "../shopify/credentials.js";

export class AiGenerationSelectionError extends Error {
  constructor(readonly code: "LLM_MODEL_NOT_ALLOWED" | "LLM_MODEL_UNAVAILABLE" | "LLM_ROUTE_UNSUPPORTED" | "LLM_ROUTE_CHANGED") { super(code); }
}

/** Resolve once before acceptance. A saved pin is a client preset, never a server fallback. */
export async function prepareAiGeneration(repo: Repository, tenantId: string, userId: string, generationOrder: number,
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
  const model = selectableAiModels(context).find(item => item.modelId === selectedId);
  if (!model) throw new AiGenerationSelectionError(explicit ? "LLM_MODEL_NOT_ALLOWED" : "LLM_MODEL_UNAVAILABLE");
  const price = model.price;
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
  const acceptance: AiModelAcceptance = { tenantId, userId, provider: context.provider, region: context.region, generationOrder,
    ...(explicit ? { model: { modelId: model.modelId, displayName: model.displayName } } : {}) };
  return { provider, config: captured, acceptance };
}

/** B7/B8 supply the authorized target and workspace state separately from the client selection. */
export async function runAcceptedCustomGeneration(repo: Repository, actor: { tenantId: string; userId: string },
  selection: unknown, context: Parameters<typeof generateCustomOpenAi>[2], client: Parameters<typeof generateCustomOpenAi>[3],
  keys?: CredentialKeys, policy?: Parameters<typeof validateCustomConfig>[1]) {
  const parsed = customGenerationSchema.safeParse(selection);
  if (!parsed.success) throw new CustomInputError(422,
    parsed.error.issues.some(issue => issue.path[0] === "model") ? "LLM_MODEL_NOT_ALLOWED" : "VALIDATION_FAILED");
  const { configRef, revision } = parsed.data;
  const settings = await repo.customAi({ ...actor, action: { kind: "settings", configRef, revision } });
  const category = context.target.kind === "product" ? "products" : "site";
  if (!Array.isArray(settings.consentCategories) || !settings.consentCategories.includes(category)) {
    throw new CustomInputError(403, "CUSTOM_CONSENT_REQUIRED");
  }
  await qualifyCustomAction(String(settings.baseUrl), "generation");
  // Resolve rechecks ownership, revision and workspace opt-in before decrypting the credential.
  const resolved = await repo.customAi({ ...actor, action: { kind: "resolve", configRef, revision } }, keys);
  const config = validateCustomConfig({ configName: settings.name, protocol: resolved.protocol, baseUrl: resolved.baseUrl,
    apiKey: resolved.apiKey ?? undefined, defaultModelId: settings.defaultModelId ?? undefined,
    reasoningEffort: settings.reasoningEffort ?? undefined, supportsReasoningEffort: settings.supportsReasoningEffort,
    prices: settings.prices, presetModels: settings.presetModels }, policy);
  const generate = { "openai-compatible": generateCustomOpenAi, "anthropic-messages": generateCustomAnthropic,
    "gemini-generate-content": generateCustomGemini }[config.protocol];
  const result = await generate(config, parsed.data, context, client, policy);
  const receipt = await repo.customAi({ ...actor, action: { kind: "attempt", configRef, revision,
    requested: result.requestedModel, returned: result.returnedModel,
    inputTokens: result.inputTokens ?? null, outputTokens: result.outputTokens ?? null } });
  // A price can change during generation. Return the cost committed by the repository.
  const { costUsd: _estimate, ...output } = result;
  return typeof receipt.spendMicros === "number"
    ? { ...output, spendCalculated: true, costUsd: receipt.spendMicros / 1e6 }
    : { ...output, spendCalculated: false };
}

type SpendAlertChannel = "in-app" | "modal";
type SpendAlertRoute = { tenantId: string; userId: string; localDay: string; threshold: number; channel: SpendAlertChannel };

/** Each sink atomically delivers once per route across retries and concurrent consumers. */
export type SpendAlertSinks = Record<SpendAlertChannel,
  (route: SpendAlertRoute, display: { totalSpendUsd: number }) => Promise<void>>;

export async function dispatchCustomSpendAlerts(repo: Repository, actor: { tenantId: string; userId: string },
  sinks: SpendAlertSinks) {
  const { rows } = await repo.customAi({ ...actor, action: { kind: "alerts" } });
  if (!Array.isArray(rows)) throw new Error("Invalid spend alert receipt");
  for (const row of rows) {
    const route = { tenantId: actor.tenantId, userId: actor.userId, localDay: String(row.local_day), threshold: Number(row.threshold) };
    const display = { totalSpendUsd: Number(row.total_usd_micros) / 1e6 };
    for (const channel of ["in-app", "modal"] as const) {
      await sinks[channel]({ ...route, channel }, display);
    }
  }
}
