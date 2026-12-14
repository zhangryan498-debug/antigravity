import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { customConfigSchema, customProtocolSchema } from "../../contracts.js";
import { CustomInputError, validateCustomConfig } from "./custom.js";
import { heldCustomHost, listModelsForCustomSave } from "./models.js";
import { OutboundRequestError, type OutboundClient } from "../outbound.js";
import { decryptCredential, encryptCredential, validateCredentialKeys, type CredentialKeys } from "../shopify/credentials.js";
import type { Repository, StoredTenantAiSettings } from "../../db/repository.js";
import { configuredAiRoute, resolveTenantAiModelContext, type AiModelConfiguration, type AiRouteConfiguration, type QualifiedModelList } from "./configuration.js";

export class AiSettingsError extends Error {
  constructor(readonly code: string) { super(code); }
}

export function readAiCredentialKeys(env: Record<string, string | undefined>): CredentialKeys | undefined {
  if (env.AI_CREDENTIAL_KEYS === undefined) return undefined;
  try {
    return validateCredentialKeys({ activeVersion: env.AI_CREDENTIAL_KEY_VERSION ?? "1", keys: JSON.parse(env.AI_CREDENTIAL_KEYS) });
  } catch { throw new AiSettingsError("LLM_CREDENTIAL_KEY_INVALID"); }
}

export function sealAiCredential(tenantId: string, provider: string, region: string, apiKey: string, keys?: CredentialKeys): string {
  try { return encryptCredential(JSON.stringify({ tenantId, provider, region, apiKey }), keys); }
  catch { throw new AiSettingsError("LLM_CREDENTIAL_KEY_UNAVAILABLE"); }
}

/** Internal only: callers supply an authenticated tenant ID and the server's current startup routes. */
export async function resolveTenantAiCredential(repo: Repository, tenantId: string, keys: CredentialKeys | undefined,
  routes: AiRouteConfiguration) {
  const settings = await repo.getTenantAiSettings(tenantId);
  if (!settings) return undefined;
  try {
    const value = JSON.parse(decryptCredential(settings.encryptedCredential, keys));
    if (value.tenantId !== tenantId || value.provider !== settings.provider || value.region !== settings.region ||
        typeof value.apiKey !== "string" || !value.apiKey.trim()) throw new Error();
    const route = routes.find(item => item.provider === settings.provider && item.region === settings.region);
    if (!route) throw new Error();
    return { ...route, apiKey: value.apiKey };
  } catch { throw new AiSettingsError("LLM_CREDENTIAL_UNAVAILABLE"); }
}

export async function readTenantAiContext(repo: Repository, tenantId: string, configuration: AiModelConfiguration,
  catalog?: readonly QualifiedModelList[], routes?: AiRouteConfiguration) {
  const settings = await repo.getTenantAiSettings(tenantId);
  return { settings, context: settings ? configuredAiRoute(settings.provider, settings.region, catalog, routes)
    : resolveTenantAiModelContext(configuration, tenantId) };
}

export function maskedAiCredential(settings: StoredTenantAiSettings | null) {
  return { configured: Boolean(settings), masked: settings ? "********" : null };
}

export type CustomCredentialContext = {
  tenantId: string;
  userId: string;
  configRef: string;
  revision: number;
  protocol: string;
  baseUrl: string;
};

export function sealCustomCredential(context: CustomCredentialContext, apiKey: string, keys?: CredentialKeys) {
  if (!apiKey.trim()) throw new AiSettingsError("LLM_CREDENTIAL_UNAVAILABLE");
  try { return encryptCredential(JSON.stringify({ purpose: "custom-ai", ...context, apiKey }), keys); }
  catch { throw new AiSettingsError("LLM_CREDENTIAL_KEY_UNAVAILABLE"); }
}

export function openCustomCredential(context: CustomCredentialContext, encrypted: string, keys?: CredentialKeys): string {
  try {
    const value = JSON.parse(decryptCredential(encrypted, keys));
    if (value.purpose !== "custom-ai" || value.tenantId !== context.tenantId ||
        value.userId !== context.userId || value.configRef !== context.configRef ||
        value.revision !== context.revision || value.protocol !== context.protocol ||
        value.baseUrl !== context.baseUrl || typeof value.apiKey !== "string" || !value.apiKey.trim()) {
      throw new Error();
    }
    return value.apiKey;
  } catch { throw new AiSettingsError("LLM_CREDENTIAL_UNAVAILABLE"); }
}

const privateEdit = customConfigSchema.omit({ prices: true }).extend({
  protocol: customConfigSchema.shape.protocol.removeDefault(),
  presetModels: customConfigSchema.shape.presetModels.removeDefault(),
  supportsReasoningEffort: customConfigSchema.shape.supportsReasoningEffort.removeDefault(),
}).partial().extend({
  apiKey: customConfigSchema.shape.apiKey.nullable(),
  reconnect: z.literal(true).optional(),
}).strict();
const priceEdit = z.object({ price: customConfigSchema.shape.prices.removeDefault().element }).strict();

// Discovery runs outside this per-config commit queue. Repository revocation remains immediate.
const pendingWrites = new Map<string, Promise<void>>();

async function withSettingsWrite<T>(configRef: string, write: () => Promise<T>): Promise<T> {
  const previous = pendingWrites.get(configRef) ?? Promise.resolve();
  const result = previous.then(write);
  const finished = result.then(() => {}, () => {});
  pendingWrites.set(configRef, finished);
  try {
    return await result;
  } finally {
    if (pendingWrites.get(configRef) === finished) pendingWrites.delete(configRef);
  }
}

async function requireOwnedConfig(repo: Repository, tenantId: string, userId: string, configRef: string) {
  const owned = await repo.customAi({tenantId, userId, action: {kind: "list"}});
  if (!(owned.rows as Array<{config_ref: string}>).some(row => row.config_ref === configRef))
    throw new AiSettingsError("PERMISSION_DENIED");
}

const consentBody = z.object({category: z.enum(["products", "site"])}).strict();

export async function recordCustomConsent(repo: Repository, tenantId: string, userId: string,
  configRef: string, revision: number, body: unknown) {
  const actor = {tenantId, userId};
  await requireOwnedConfig(repo, tenantId, userId, configRef);
  if (!(await repo.customAi({...actor, action: {kind: "readPolicy"}})).enabled)
    throw new AiSettingsError("PERMISSION_DENIED");
  const parsed = consentBody.safeParse(body);
  if (!parsed.success) throw new AiSettingsError("VALIDATION_FAILED");
  return withSettingsWrite(configRef, async () => {
    await repo.customAi({...actor, action: {kind: "consent", configRef, revision, category: parsed.data.category}});
    const {consentCategories} = await repo.customAi({...actor, action: {kind: "settings", configRef, revision}});
    return {consentCategories};
  });
}

export async function privateSettings(repo: Repository, tenantId: string, userId: string,
  method: string, target: { configRef: string; revision: number } | undefined, body: unknown,
  client: OutboundClient, keys?: CredentialKeys) {
  const run = (action: Parameters<Repository["customAi"]>[0]["action"]) =>
    repo.customAi({ tenantId, userId, action }, keys);
  if (!target && method === "GET") return run({kind: "list"});
  if (target) await requireOwnedConfig(repo, tenantId, userId, target.configRef);
  const old = target ? await run({kind: "settings", ...target}) : undefined;
  if (old && method === "GET") return {...old, inactive: heldCustomHost(String(old.baseUrl))};
  if (target && method === "DELETE") return run({kind: "revoke", ...target});
  if (!(await run({kind: "readPolicy"})).enabled) throw new AiSettingsError("PERMISSION_DENIED");
  async function nonHaltingEdit<T>(current: NonNullable<typeof target>, write: () => Promise<T>) {
    const editRef = randomUUID();
    await run({kind: "beginEdit", ...current, editRef});
    try {
      return await write();
    } finally {
      await run({kind: "cancelEdit", ...current, editRef}).catch(cleanup => {
        if (!(cleanup instanceof AiSettingsError && ["CONFIG_UNAVAILABLE","PERMISSION_DENIED"].includes(cleanup.code))) throw cleanup;
      });
    }
  }
  const price = priceEdit.safeParse(body);
  if (target && price.success) {
    const {model, inputUsdPerMillion: input, outputUsdPerMillion: output} = price.data.price;
    return nonHaltingEdit(target, () => withSettingsWrite(target.configRef,
      () => run({kind: "price", ...target, model, input, output})));
  }
  const raw = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const parsed = privateEdit.safeParse(body);
  const candidate = parsed.success ? parsed.data : raw;
  const baseUrl = candidate.baseUrl === undefined ? old?.baseUrl : candidate.baseUrl;
  const protocol = candidate.protocol === undefined ? old?.protocol : candidate.protocol;
  const changed = !!old && (baseUrl !== old.baseUrl || protocol !== old.protocol);
  const discover = !old || changed || candidate.reconnect === true || candidate.apiKey !== undefined;
  async function recordFailure(error: CustomInputError) {
    if (!discover) return;
    const url = typeof baseUrl === "string" && URL.canParse(baseUrl) ? new URL(baseUrl) : null;
    const origin = url && ["http:", "https:"].includes(url.protocol) ? url.origin : "";
    const known = customProtocolSchema.safeParse(protocol ?? "openai-compatible");
    await run({kind: "failedDiscovery", ...target, origin, protocol: known.success ? known.data : "unknown", errorCode: error.code});
  }
  if (!parsed.success) {
    const error = new CustomInputError(422, "VALIDATION_FAILED");
    await recordFailure(error);
    throw error;
  }
  const input = parsed.data;
  if (changed && input.apiKey === undefined) throw new AiSettingsError("CREDENTIAL_REENTRY_REQUIRED");
  const saved = target && input.apiKey === undefined && old?.hasCredential
    ? await run({kind: "resolve", ...target}) : undefined;
  let config: ReturnType<typeof validateCustomConfig>;
  try {
    config = validateCustomConfig({
      configName: input.configName ?? old?.name, baseUrl, protocol,
      apiKey: input.apiKey === undefined ? saved?.apiKey : input.apiKey ?? undefined,
      defaultModelId: input.defaultModelId ?? old?.defaultModelId ?? undefined,
      supportsReasoningEffort: input.supportsReasoningEffort ?? old?.supportsReasoningEffort,
      reasoningEffort: input.reasoningEffort ?? (input.supportsReasoningEffort === false ? undefined : old?.reasoningEffort ?? undefined),
      presetModels: changed ? [] : input.presetModels ?? old?.presetModels,
    });
  } catch (error) {
    if (error instanceof CustomInputError) await recordFailure(error);
    throw error;
  }
  const discoverAndSave = async () => {
    let models: string[] | null;
    try {
      models = discover ? await listModelsForCustomSave(config, client, changed) : config.presetModels;
    } catch (cause) {
      const error = cause instanceof OutboundRequestError
        ? new CustomInputError(cause.statusCode, cause.code, cause.code === "PROVIDER_TIMEOUT" || cause.code === "OUTBOUND_NETWORK_ERROR")
        : cause;
      if (error instanceof CustomInputError) await recordFailure(error);
      throw error;
    }
    if (target && input.apiKey !== undefined && models === null) throw new AiSettingsError("CONFIG_UNAVAILABLE");
    const save = () => run({kind: target ? "edit" : "create", ...target, name: config.configName,
      protocol: config.protocol, baseUrl: config.baseUrl, defaultModelId: config.defaultModelId,
      apiKey: input.apiKey === undefined && target ? undefined : config.apiKey ?? null,
      supportsReasoningEffort: config.supportsReasoningEffort, reasoningEffort: config.reasoningEffort,
      presetModels: models ?? config.presetModels});
    if (!target) return save();
    return withSettingsWrite(target.configRef, async () => {
      const current = await run({kind: "settings", ...target});
      if (!isDeepStrictEqual(old, current)) throw new AiSettingsError("CONFIG_UNAVAILABLE");
      return save();
    });
  };
  return target && (input.apiKey === undefined || (input.apiKey === null && !old?.hasCredential))
    ? nonHaltingEdit(target, discoverAndSave) : discoverAndSave();
}
