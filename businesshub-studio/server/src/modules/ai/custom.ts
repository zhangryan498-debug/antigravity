import { isIP } from "node:net";
import type { LookupAddress } from "node:dns";
import { customModelSchema, customConfigSchema, customGenerationSchema, type CustomConfig, type CustomProtocol } from "../../contracts.js";
import { isPublicAddress } from "../outbound.js";

export class CustomInputError extends Error {
  constructor(readonly statusCode: number, readonly code: string) { super(code); }
}

function reject(code = "VALIDATION_FAILED"): never { throw new CustomInputError(422, code); }

function validSegment(protocol: CustomProtocol, id: string): boolean {
  return protocol !== "gemini-generate-content" || (!id.includes("/") && id !== ".");
}

type LocalPolicy = { allowLoopback?: boolean; localhostAnswers?: readonly LookupAddress[] };

function canonicalBase(raw: string, policy: LocalPolicy): { base: string; local: boolean } {
  if (!/^https?:\/\/[^/]/i.test(raw) || /[\\?#\s]/u.test(raw) ||
      /\/\.{1,2}(?:\/|$)/.test(raw) || /[@%]/.test(raw.split("/")[2])) reject();
  let url: URL;
  try { url = new URL(raw); } catch { return reject(); }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const local = host === "127.0.0.1" || host === "::1" || host === "localhost";
  if (url.port === "0") reject();
  if (local) {
    if (!/^(127\.0\.0\.1|\[::1\]|localhost)(:\d+)?$/i.test(raw.split("/")[2]) || !policy.allowLoopback) reject("OUTBOUND_DESTINATION_DENIED");
    if (host === "localhost" && (!policy.localhostAnswers?.length ||
      !policy.localhostAnswers.every(({ address, family }) => isIP(address) === family &&
        (address === "127.0.0.1" || address === "::1")))) reject("OUTBOUND_DESTINATION_DENIED");
  } else {
    const publicHost = isIP(host) ? isPublicAddress(host) : host.includes(".") &&
      !/\.(localhost|local|internal|lan|home|test|invalid)$/i.test(host) &&
      host.split(".").every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
    if (!publicHost || url.protocol !== "https:") reject("OUTBOUND_DESTINATION_DENIED");
  }
  const base = url.href.replace(/\/+$/, "");
  // Admit only valid UTF-8 escapes for non-ASCII path characters.
  if (Buffer.byteLength(base) > 2048 || /%(?![89a-f][0-9a-f])/i.test(base)) reject();
  let path: string;
  try { path = decodeURIComponent(url.pathname); } catch { return reject(); }
  if (/\s/u.test(path) || /%(?![89a-f][0-9a-f])/i.test(raw)) reject();
  return { base, local };
}

export function validateCustomConfig(input: unknown, policy: LocalPolicy = {}): CustomConfig {
  const result = customConfigSchema.safeParse(input);
  if (!result.success) return reject();
  const config = result.data;
  const { base, local } = canonicalBase(config.baseUrl, policy);
  if (!local && !config.apiKey) reject();
  if (!config.supportsReasoningEffort && config.reasoningEffort !== undefined) reject();
  const models = [...config.presetModels, ...config.prices.map(price => price.model)];
  if (config.defaultModelId) models.push(config.defaultModelId);
  if (models.some(id => !validSegment(config.protocol, id))) reject();
  if (config.protocol === "anthropic-messages" && base.endsWith("/v1")) reject();
  if (new Set(config.prices.map(price => price.model)).size !== config.prices.length) reject();
  return { ...config, baseUrl: base };
}

export function validateCustomGeneration(input: unknown, config: CustomConfig) {
  const result = customGenerationSchema.safeParse(input);
  if (!result.success) return reject(result.error.issues.some(i => i.path[0] === "model")
    ? "LLM_MODEL_NOT_ALLOWED" : "VALIDATION_FAILED");
  const model = result.data.model ?? config.defaultModelId;
  if (!model) return reject();
  if (!validSegment(config.protocol, model)) reject("LLM_MODEL_NOT_ALLOWED");
  if (!config.supportsReasoningEffort && result.data.reasoningEffort !== undefined) reject();
  const effort = result.data.reasoningEffort ?? config.reasoningEffort;
  return { configRef: result.data.configRef, revision: result.data.revision, model,
    ...(config.supportsReasoningEffort && effort ? { reasoningEffort: effort } : {}) };
}

export interface ModelListFetcher {
  (request: { method: "GET"; url: string; headers: Readonly<Record<string, string>> }): Promise<unknown>;
}

// The caller supplies the checked transport and handles persistence after success.
export async function discoverCustomModels(input: unknown, fetchList: ModelListFetcher, policy: LocalPolicy = {}) {
  const config = validateCustomConfig(input, policy);
  const anthropic = config.protocol === "anthropic-messages";
  const gemini = config.protocol === "gemini-generate-content";
  const headers: Record<string, string> = { "Accept-Encoding": "identity" };
  if (anthropic) headers["anthropic-version"] = "2023-06-01";
  if (config.apiKey) {
    if (anthropic) headers["x-api-key"] = config.apiKey;
    else if (gemini) headers["x-goog-api-key"] = config.apiKey;
    else headers.Authorization = "Bearer " + config.apiKey;
  }
  const response = await fetchList({ method: "GET", url: config.baseUrl + (anthropic ? "/v1/models" : "/models"), headers });
  const entries = field(response, gemini ? "models" : "data");
  if (!Array.isArray(entries)) throw new CustomInputError(502, "PROVIDER_MODEL_LIST_INVALID");
  const ids = new Set<string>();
  for (const entry of entries) {
    const name = field(entry, gemini ? "name" : "id");
    if (typeof name !== "string") continue;
    const result = customModelSchema.safeParse(gemini ? name.replace(/^models\//, "") : name);
    if (result.success && validSegment(config.protocol, result.data)) ids.add(result.data);
  }
  if (!ids.size) reject("PROVIDER_MODEL_LIST_EMPTY");
  return [...new Set([...config.presetModels, ...ids])];
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null && Object.hasOwn(value, key)
    ? (value as Record<string, unknown>)[key] : undefined;
}
