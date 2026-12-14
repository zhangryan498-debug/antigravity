import { isIP } from "node:net";
import type { LookupAddress } from "node:dns";
import { TARGET_FIELD_MAX_LENGTH, customModelSchema, customConfigSchema, customGenerationSchema, customTestRequestSchema, type CustomConfig, type CustomProtocol } from "../../contracts.js";
import { buildSafePrompts, MAX_OUTPUT_TOKENS, validateSuggestionOutput, type GenerationContext } from "./providers.js";
import { isPublicAddress, type OutboundClient } from "../outbound.js";

export class CustomInputError extends Error {
  constructor(readonly statusCode: number, readonly code: string, readonly retryable = false,
    readonly failedCheck?: "json_parse" | "ok_field_mismatch") { super(code); }
}

function reject(code = "VALIDATION_FAILED"): never { throw new CustomInputError(422, code); }

type CustomAction = "save" | "discovery" | "test" | "generation";

export function customActionAllowed(action: CustomAction, restrictedHost: boolean,
  evidence: { cleared: boolean; discovered: boolean }): boolean {
  return !restrictedHost || action === "save" ||
    (evidence.cleared && (action !== "generation" || evidence.discovered));
}

export async function qualifyCustomAction(baseUrl: string, action: CustomAction) {
  // models imports discovery from this module. Resolve its host policy after initialization.
  const { heldCustomHost } = await import("./models.js");
  if (!customActionAllowed(action, heldCustomHost(baseUrl), { cleared: false, discovered: false })) {
    reject("OUTBOUND_DESTINATION_DENIED");
  }
}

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
export async function discoverCustomModels(input: unknown, fetchList: ModelListFetcher | OutboundClient, policy: LocalPolicy = {}) {
  const config = validateCustomConfig(input, policy);
  await qualifyCustomAction(config.baseUrl, "discovery");
  const gemini = config.protocol === "gemini-generate-content";
  const response = typeof fetchList === "function"
    ? await legacyList(config, fetchList)
    : await checkedCustomList(config, fetchList);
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

function legacyList(config: CustomConfig, fetchList: ModelListFetcher) {
  const anthropic = config.protocol === "anthropic-messages";
  const gemini = config.protocol === "gemini-generate-content";
  const headers: Record<string, string> = { "Accept-Encoding": "identity" };
  if (anthropic) headers["anthropic-version"] = "2023-06-01";
  if (config.apiKey) {
    if (anthropic) headers["x-api-key"] = config.apiKey;
    else if (gemini) headers["x-goog-api-key"] = config.apiKey;
    else headers.Authorization = "Bearer " + config.apiKey;
  }
  return fetchList({ method: "GET", url: config.baseUrl + (anthropic ? "/v1/models" : "/models"), headers });
}

async function readCustomJson(response: Response, action: "generation" | "discovery" | "test"): Promise<unknown> {
  if (!response.ok) {
    const status = response.status;
    if (action !== "discovery" && [400, 404, 422].includes(status)) {
      // The checked transport has already bounded the body. Only the exact indicator is public.
      const body: unknown = await response.json().catch(() => undefined);
      if (field(field(body, "error"), "code") === "model_not_found") {
        throw new CustomInputError(502, "PROVIDER_MODEL_NOT_FOUND");
      }
    }
    throw new CustomInputError(502, "PROVIDER_HTTP_ERROR", status === 429 || status >= 500);
  }
  const invalidCode = action === "generation" ? "OUTPUT_SCHEMA_INVALID" : "PROVIDER_MODEL_LIST_INVALID";
  try { return await response.json(); }
  catch {
    if (action === "test") throw new CustomInputError(502, "TEST_RESPONSE_INVALID", false, "json_parse");
    throw new CustomInputError(502, invalidCode);
  }
}

async function checkedCustomList(config: CustomConfig, client: OutboundClient) {
  const response = await client.requestCustom({
    baseUrl: config.baseUrl, path: config.protocol === "anthropic-messages" ? "v1/models" : "models", protocol: config.protocol,
    action: "discovery", apiKey: config.apiKey ?? null,
  });
  return readCustomJson(response, "discovery");
}

interface CustomUsage {
  usageStatus: "absent" | "malformed_usage" | "returned";
  spendCalculated: boolean;
  usageReturned?: boolean;
  usageNotice?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
}

function customUsage(value: unknown, config: CustomConfig, model: string): CustomUsage {
  const countFields = {
    "openai-compatible": ["prompt_tokens", "completion_tokens"],
    "anthropic-messages": ["input_tokens", "output_tokens"],
    "gemini-generate-content": ["promptTokenCount", "candidatesTokenCount"],
  }[config.protocol];
  const input = field(value, countFields[0]);
  const output = field(value, countFields[1]);
  if ((value === undefined || (value !== null && typeof value === "object" && !Array.isArray(value))) &&
      input === undefined && output === undefined) {
    return { usageStatus: "absent", usageReturned: false, spendCalculated: false };
  }
  if (typeof input !== "number" || !Number.isSafeInteger(input) || input < 0 ||
      typeof output !== "number" || !Number.isSafeInteger(output) || output < 0) {
    return { usageStatus: "malformed_usage", usageNotice: "malformed usage", spendCalculated: false };
  }
  const price = config.prices.find(row => row.model === model);
  const counts = { usageStatus: "returned" as const, usageReturned: true, inputTokens: input, outputTokens: output };
  if (price?.inputUsdPerMillion == null || price.outputUsdPerMillion == null) {
    return { ...counts, spendCalculated: false };
  }
  const costUsd = input / 1e6 * price.inputUsdPerMillion + output / 1e6 * price.outputUsdPerMillion;
  return Number.isFinite(costUsd) ? { ...counts, spendCalculated: true, costUsd } : { ...counts, spendCalculated: false };
}

export async function generateCustomOpenAi(configInput: unknown, generationInput: unknown,
  context: Omit<GenerationContext, "maxChars">, client: OutboundClient, policy: LocalPolicy = {},
  recordReply?: (id: string | null, usage: CustomUsage) => void) {
  return generateCustom("openai-compatible", configInput, generationInput, context, client, policy, recordReply);
}

export async function generateCustomAnthropic(configInput: unknown, generationInput: unknown,
  context: Omit<GenerationContext, "maxChars">, client: OutboundClient, policy: LocalPolicy = {},
  recordReply?: (id: string | null, usage: CustomUsage) => void) {
  return generateCustom("anthropic-messages", configInput, generationInput, context, client, policy, recordReply);
}

export async function generateCustomGemini(configInput: unknown, generationInput: unknown,
  context: Omit<GenerationContext, "maxChars">, client: OutboundClient, policy: LocalPolicy = {},
  recordReply?: (id: string | null, usage: CustomUsage) => void) {
  return generateCustom("gemini-generate-content", configInput, generationInput, context, client, policy, recordReply);
}

async function generateCustom(protocol: CustomProtocol, configInput: unknown, generationInput: unknown,
  context: Omit<GenerationContext, "maxChars">, client: OutboundClient, policy: LocalPolicy = {},
  recordReply?: (id: string | null, usage: CustomUsage) => void) {
  const config = validateCustomConfig(configInput, policy);
  await qualifyCustomAction(config.baseUrl, "generation");
  if (config.protocol !== protocol) return reject();
  const { model, reasoningEffort } = validateCustomGeneration(generationInput, config);
  const maxChars = TARGET_FIELD_MAX_LENGTH[context.target.kind + "." + context.target.field];
  const { systemPrompt, userPrompt } = buildSafePrompts({ ...context, maxChars });
  const anthropic = protocol === "anthropic-messages";
  const userMessage = { role: "user", content: userPrompt };
  const gemini = protocol === "gemini-generate-content";
  const fields = anthropic
    ? { system: systemPrompt, messages: [userMessage], ...(reasoningEffort && { output_config: { effort: reasoningEffort } }) }
    : { messages: [{ role: "system", content: systemPrompt }, userMessage], ...(reasoningEffort && { reasoning_effort: reasoningEffort }) };
  const body = gemini ? {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: "user", parts: [{ text: userPrompt }] }],
    generationConfig: {
      temperature: 0.4, maxOutputTokens: MAX_OUTPUT_TOKENS, responseMimeType: "application/json",
      ...(reasoningEffort && { thinkingConfig: { thinkingLevel: reasoningEffort } }),
    },
  } : { model, max_tokens: MAX_OUTPUT_TOKENS, ...fields };
  const path = gemini ? "models/" + encodeURIComponent(model) + ":generateContent"
    : anthropic ? "v1/messages" : "chat/completions";
  const response = await client.requestCustom({
    baseUrl: config.baseUrl, protocol, apiKey: config.apiKey ?? null,
    action: "generation", path, body: JSON.stringify(body),
  });
  const data = await readCustomJson(response, "generation");
  const returnedModel = field(data, gemini ? "modelVersion" : "model");
  const usage = customUsage(field(data, gemini ? "usageMetadata" : "usage"), config, model);
  recordReply?.(typeof returnedModel === "string" ? returnedModel : null, usage);
  if (typeof returnedModel !== "string" || !returnedModel.trim()) throw new CustomInputError(502, "PROVIDER_IDENTITY_INVALID");
  const raw = parseCustomContent(data, protocol);
  const output = validateSuggestionOutput(raw, maxChars);
  return { output, requestedModel: model, returnedModel,
    identityStatus: model === returnedModel ? "verified" : "unverified_model_identity",
    ...(model !== returnedModel && { identityNotice: "unverified model identity" }),
    ...usage,
  };
}

/** One synthetic operation. The caller owns authorization, accounting and the Test allowance. */
export async function sendCustomTest(config: CustomConfig, selection: unknown, client: OutboundClient,
  recordReply: (id: string | null, usage: CustomUsage) => void) {
  const parsed = customTestRequestSchema.safeParse(selection);
  if (!parsed.success) return reject();
  const { confirmed: _confirmed, ...input } = parsed.data;
  const { model } = validateCustomGeneration(input, config);
  await qualifyCustomAction(config.baseUrl, "test");
  const { protocol } = config;
  const prompt = 'Reply with {"ok":true}.';
  const gemini = protocol === "gemini-generate-content";
  const path = gemini ? "models/" + encodeURIComponent(model) + ":generateContent"
    : protocol === "anthropic-messages" ? "v1/messages" : "chat/completions";
  const body = gemini ? { contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { maxOutputTokens: 16, responseMimeType: "application/json" } }
    : { model, messages: [{ role: "user", content: prompt }], max_tokens: 16 };
  const response = await client.requestCustom({ baseUrl: config.baseUrl, protocol, apiKey: config.apiKey ?? null,
    action: "test", path, body: JSON.stringify(body) });
  const data = await readCustomJson(response, "test");
  const returnedModel = field(data, gemini ? "modelVersion" : "model");
  const usage = customUsage(field(data, gemini ? "usageMetadata" : "usage"), config, model);
  recordReply(typeof returnedModel === "string" ? returnedModel : null, usage);
  if (typeof returnedModel !== "string" || !returnedModel.trim()) throw new CustomInputError(502, "PROVIDER_IDENTITY_INVALID");
  const content = parseCustomContent(data, protocol);
  if (content === null || typeof content !== "object" || Array.isArray(content))
    throw new CustomInputError(502, "TEST_RESPONSE_INVALID", false, "json_parse");
  if (field(content, "ok") !== true) throw new CustomInputError(502, "TEST_RESPONSE_INVALID", false, "ok_field_mismatch");
  return { requestedModel: model, returnedModel, ...usage };
}

function parseCustomContent(data: unknown, protocol: CustomProtocol): unknown {
  const gemini = protocol === "gemini-generate-content";
  const anthropic = protocol === "anthropic-messages";
  const blocks = field(data, gemini ? "candidates" : anthropic ? "content" : "choices");
  let content: unknown;
  if (Array.isArray(blocks)) {
    if (gemini) {
      const parts = field(field(blocks[0], "content"), "parts");
      if (Array.isArray(parts)) {
        const texts = parts.filter(part => field(part, "thought") !== true).map(part => field(part, "text"));
        if (texts.every(text => typeof text === "string")) content = texts.join("");
      }
    } else if (anthropic) {
      const texts = blocks.filter(block => field(block, "type") === "text").map(block => field(block, "text"));
      if (texts.every(text => typeof text === "string")) content = texts.join("");
    } else {
      content = field(field(blocks[0], "message"), "content");
    }
  }
  let raw: unknown;
  if (typeof content === "string") {
    try { raw = JSON.parse(content); }
    catch { /* The shared validator rejects malformed content. */ }
  }
  return raw;
}
