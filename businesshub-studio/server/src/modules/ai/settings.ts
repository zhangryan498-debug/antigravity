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
