import { randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { request as httpRequest, type RequestOptions, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { OUTBOUND_MAX_BYTES, OutboundClient, OutboundRequestError } from "../outbound.js";
import { customConfigSchema, customTestRequestSchema, customTestResponseSchema, customGenerationSchema } from "../../contracts.js";
import { CustomInputError, generateCustomAnthropic, generateCustomGemini, generateCustomOpenAi,
  sendCustomTest, qualifyCustomAction, validateCustomConfig, validateCustomGeneration } from "./custom.js";
import { selectableAiModels } from "./models.js";
import type { LlmProviderId } from "../../contracts.js";
import type { AiModelAcceptance, Repository } from "../../db/repository.js";
import type { AiModelConfiguration, AiRouteConfiguration, QualifiedModelList } from "./configuration.js";
import { AiSettingsError, readTenantAiContext, resolveTenantAiCredential } from "./settings.js";
import { LlmSuggestionError, selectProviderAdapter, type ProviderEnvConfig } from "./providers.js";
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
  selection: unknown, context: Parameters<typeof generateCustomOpenAi>[2], transport: OutboundClient | TestTransport,
  keys?: CredentialKeys, policy?: Parameters<typeof validateCustomConfig>[1]) {
  return runCustomItem(repo, actor, selection, context, transport, keys, policy);
}

async function prepareCustomSelection(repo: Repository, actor: TestActor, selection: unknown,
  category: "products" | "site", keys?: CredentialKeys) {
  const parsed = customGenerationSchema.safeParse(selection);
  if (!parsed.success) throw new CustomInputError(422,
    parsed.error.issues.some(issue => issue.path[0] === "model") ? "LLM_MODEL_NOT_ALLOWED" : "VALIDATION_FAILED");
  const { configRef, revision } = parsed.data;
  const settings = await repo.customAi({ ...actor, action: { kind: "settings", configRef, revision } });
  if (!Array.isArray(settings.consentCategories) || !settings.consentCategories.includes(category)) {
    throw new CustomInputError(403, "CUSTOM_CONSENT_REQUIRED");
  }
  await qualifyCustomAction(String(settings.baseUrl), "generation");
  // Resolve rechecks ownership, revision and workspace opt-in before decrypting the credential.
  const resolved = await repo.customAi({ ...actor, action: { kind: "resolve", configRef, revision } }, keys);
  const stored = customConfigSchema.safeParse({ configName: settings.name, protocol: resolved.protocol, baseUrl: resolved.baseUrl,
    apiKey: resolved.apiKey ?? undefined, defaultModelId: settings.defaultModelId ?? undefined,
    reasoningEffort: settings.reasoningEffort ?? undefined, supportsReasoningEffort: settings.supportsReasoningEffort,
    prices: settings.prices, presetModels: settings.presetModels });
  if (!stored.success) throw new CustomInputError(422, "VALIDATION_FAILED");
  const config = stored.data;
  const selected = validateCustomGeneration(parsed.data, config);
  return { config, selected, input: parsed.data };
}

async function customGenerationPolicy(config: ReturnType<typeof customConfigSchema.parse>,
  transport: OutboundClient | TestTransport, policy?: Parameters<typeof validateCustomConfig>[1]) {
  const dependencies = "requestCustom" in transport ? undefined : transport;
  const allowLoopback = policy?.allowLoopback ?? dependencies?.allowCustomLoopback ?? (process.env.ALLOW_CUSTOM_AI_LOOPBACK === "1");
  const localPolicy = { ...policy, allowLoopback };
  const resolveLocalhost = allowLoopback && !localPolicy.localhostAnswers &&
    /^https?:\/\/localhost(?::[0-9]+)?(?:\/|$)/i.test(config.baseUrl) && URL.canParse(config.baseUrl) &&
    new URL(config.baseUrl).port !== "0";
  if (!resolveLocalhost) return { policy: localPolicy, resolvedLocalhost: false };
  // Check static rules on the equivalent loopback literal before looking up the original host.
  validateCustomConfig({ ...config, baseUrl: config.baseUrl.replace(/^(https?:\/\/)localhost/i, (_, scheme: string) => scheme + "127.0.0.1") }, localPolicy);
  const resolve = dependencies?.lookup ?? (host => lookup(host, { all: true, verbatim: true }));
  try {
    localPolicy.localhostAnswers = await resolve("localhost");
  } catch {
    throw new OutboundRequestError("OUTBOUND_NETWORK_ERROR", 502, "Localhost lookup failed");
  }
  return { policy: localPolicy, resolvedLocalhost: true };
}

async function runCustomItem(repo: Repository, actor: { tenantId: string; userId: string },
  selection: unknown, context: Parameters<typeof generateCustomOpenAi>[2], transport: OutboundClient | TestTransport,
  keys?: CredentialKeys, policy?: Parameters<typeof validateCustomConfig>[1],
  batch?: {ref:string; index:number; previousRevision?:number; dispatched:boolean}) {
  const { config, selected, input } = await prepareCustomSelection(repo, actor, selection,
    context.target.kind === "product" ? "products" : "site", keys);
  const { configRef, revision } = input;
  const generate = { "openai-compatible": generateCustomOpenAi, "anthropic-messages": generateCustomAnthropic,
    "gemini-generate-content": generateCustomGemini }[config.protocol];
  let replyObserved = false;
  const client = "requestCustom" in transport ? transport : new OutboundClient(transport);
  // Each protocol passes its final serialized body to this boundary.
  let batchToken: string | undefined;
  const acceptedClient = new class extends OutboundClient {
    override async requestCustom(request: Parameters<OutboundClient["requestCustom"]>[0]) {
      if (Buffer.byteLength(request.body ?? "", "utf8") > OUTBOUND_MAX_BYTES) {
        throw new CustomInputError(413, "PROVIDER_BODY_TOO_LARGE");
      }
      if (!batch || batch.index === 0) await repo.customAi({ ...actor, action: input.model !== undefined || input.reasoningEffort !== undefined
        ? { kind: "pin", configRef, revision, model: selected.model, effort: selected.reasoningEffort ?? null }
        : { kind: "clearPin", configRef, revision } });
      if (batch) {
        const admitted = await repo.customAi({...actor,action:{kind:"resolveBatch",configRef,revision,
          model:selected.model,batch:{ref:batch.ref,index:batch.index},previousRevision:batch.previousRevision}},keys);
        if (typeof admitted.token !== "string") throw new AiSettingsError("VALIDATION_FAILED");
        batchToken = admitted.token;
        batch.dispatched = true;
      }
      return client.requestCustom(request);
    }
  }();
  let returned: string | null = null;
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  const attempt = () => ({ kind: "attempt", configRef, revision, requested: selected.model,
    ...(batch && {batch:{ref:batch.ref,index:batch.index}}), ...(batchToken && {batchToken}) } as const);
  const release = async () => {
    if (batchToken) await repo.customAi({...actor,action:{kind:"releaseBatch",token:batchToken}});
  };
  let resolvedLocalhost = false;
  let result: Awaited<ReturnType<typeof generate>>;
  try {
    const local = await customGenerationPolicy(config, transport, policy);
    resolvedLocalhost = local.resolvedLocalhost;
    result = await generate(config, input, context, acceptedClient, local.policy, (id, usage) => {
      replyObserved = true;
      returned = id?.slice(0, 256) ?? null;
      inputTokens = usage.inputTokens ?? null;
      outputTokens = usage.outputTokens ?? null;
    });
  } catch (err) {
    // DNS, connection and timeout failures are auditable attempts even without an HTTP reply.
    const transportFailure = err instanceof OutboundRequestError && (err.statusCode === 502 || err.statusCode === 504);
    const destinationDenied = (err instanceof OutboundRequestError || (resolvedLocalhost && err instanceof CustomInputError)) &&
      err.statusCode === 422 && err.code === "OUTBOUND_DESTINATION_DENIED";
    if (destinationDenied || transportFailure || (err instanceof CustomInputError && err.statusCode === 502) ||
        (replyObserved && err instanceof LlmSuggestionError)) {
      await repo.customAi({ ...actor, action: { ...attempt(), returned,
        inputTokens: destinationDenied ? 0 : inputTokens, outputTokens: destinationDenied ? 0 : outputTokens,
        status: "failed", errorCode: err.code } });
    } else await release();
    if (err instanceof OutboundRequestError) {
      throw new CustomInputError(err.statusCode, err.code, ["PROVIDER_TIMEOUT", "OUTBOUND_NETWORK_ERROR"].includes(err.code));
    }
    throw err;
  }
  const receipt = await repo.customAi({ ...actor, action: { ...attempt(), returned, inputTokens, outputTokens } });
  // A price can change during generation. Return the cost committed by the repository.
  const { costUsd: _estimate, ...output } = result;
  return typeof receipt.spendMicros === "number"
    ? { ...output, auditRef: receipt.auditRef, spendCalculated: true, costUsd: receipt.spendMicros / 1e6 }
    : { ...output, auditRef: receipt.auditRef, spendCalculated: false };
}

/** Execute sequentially so every queued send sees the last committed settings and retirement evidence. */
export async function runAcceptedCustomBatch(repo: Repository, actor: TestActor, input: unknown,
  contexts: readonly Parameters<typeof generateCustomOpenAi>[2][], transport: OutboundClient | TestTransport,
  keys?: CredentialKeys, policy?: Parameters<typeof validateCustomConfig>[1],
  persistItem?: (context: Parameters<typeof generateCustomOpenAi>[2], item: Awaited<ReturnType<typeof runCustomItem>>) => Promise<void>) {
  const parsed = customGenerationSchema.safeParse(input);
  if (!parsed.success) throw new CustomInputError(422,
    parsed.error.issues.some(issue => issue.path[0] === "model") ? "LLM_MODEL_NOT_ALLOWED" : "VALIDATION_FAILED");
  if (!contexts.length) {
    const { config } = await prepareCustomSelection(repo, actor, parsed.data, "products", keys);
    try {
      const local = await customGenerationPolicy(config, transport, policy);
      validateCustomConfig(config, local.policy);
    } catch (err) {
      if (err instanceof OutboundRequestError) {
        throw new CustomInputError(err.statusCode, err.code, ["PROVIDER_TIMEOUT", "OUTBOUND_NETWORK_ERROR"].includes(err.code));
      }
      throw err;
    }
  }
  const batchRef = randomBytes(16).toString("hex");
  const {configRef} = parsed.data;
  let selection = parsed.data;
  const completed: {output:Awaited<ReturnType<typeof runCustomItem>>["output"];auditRef:string}[] = [];
  for (const [index,context] of contexts.entries()) {
    const previousRevision = selection.revision;
    const inspect = () => repo.inspectCustomBatchRetirement({...actor,configRef,revision:previousRevision,batchRef,itemIndex:index-1});
    const batch = {ref:batchRef,index,previousRevision,dispatched:false};
    // Re-read retirement and revision once if queued admission lost a race with an edit.
    for (const retry of [false,true]) {
      try {
        if (index > 0) {
          const {causes} = await inspect();
          if (causes.length) return {state:"halted",completed,causes} as const;
          const {rows} = await repo.customAi({...actor,action:{kind:"list"}});
          const revision = Array.isArray(rows) && rows.find(r => r.config_ref === configRef)?.revision;
          if (!revision) throw new AiSettingsError("CONFIG_UNAVAILABLE");
          if (retry && Number(revision) === selection.revision) throw new AiSettingsError("CONFIG_UNAVAILABLE");
          if (Number(revision) !== selection.revision) {
            const settings = await repo.customAi({...actor,action:{kind:"settings",configRef,revision:Number(revision)}});
            const pin = settings.pin as {model_id:string; reasoning_effort?:"low"|"medium"|"high"} | null;
            if ((selection.model || selection.reasoningEffort) && !pin) return {state:"paused",completed,code:"PIN_REVALIDATION_REQUIRED"} as const;
            selection = {configRef,revision:Number(revision),...(pin && {model:pin.model_id,reasoningEffort:pin.reasoning_effort ?? undefined})};
          }
        }
        const item = await runCustomItem(repo,actor,selection,context,transport,keys,policy,batch);
        await persistItem?.(context, item);
        completed.push({output:item.output,auditRef:String(item.auditRef)});
        break;
      } catch (error) {
        if (!(error instanceof AiSettingsError || error instanceof CustomInputError || error instanceof LlmSuggestionError)) throw error;
        if (index && !retry && !batch.dispatched && error instanceof AiSettingsError && error.code === "CONFIG_UNAVAILABLE") continue;
        if (index && error instanceof AiSettingsError) {
          const {causes} = await inspect();
          if (causes.length) return {state:"halted",completed,causes} as const;
        }
        return {state:error.code === "CUSTOM_CONSENT_REQUIRED" ? "paused" : "halted",completed,code:error.code,
          ...(!(error instanceof AiSettingsError) && {statusCode:error.statusCode,retryable:error.retryable})} as const;
      }
    }
  }
  return {state:"completed",completed} as const;
}

type SpendAlertChannel = "in-app" | "modal";
type SpendAlertRoute = { tenantId: string; userId: string; localDay: string; threshold: number; channel: SpendAlertChannel };

/** Each sink atomically delivers once per route across retries and concurrent consumers. */
export type SpendAlertSinks = Record<SpendAlertChannel,
  (route: SpendAlertRoute, display: { totalSpendUsd: number }) => Promise<void>>;

const alertDeliveries = new WeakMap<Repository, Map<string, Promise<void>>>();

export async function dispatchCustomSpendAlerts(repo: Repository, actor: { tenantId: string; userId: string },
  sinks: SpendAlertSinks) {
  const { rows } = await repo.customAi({ ...actor, action: { kind: "alerts" } });
  if (!Array.isArray(rows)) throw new Error("Invalid spend alert receipt");
  const deliveries = alertDeliveries.get(repo) ?? new Map<string, Promise<void>>();
  alertDeliveries.set(repo, deliveries);
  for (const row of rows) {
    const route = { tenantId: actor.tenantId, userId: actor.userId, localDay: String(row.local_day), threshold: Number(row.threshold) };
    const display = { totalSpendUsd: Number(row.total_usd_micros) / 1e6 };
    for (const channel of ["in-app", "modal"] as const) {
      const key = JSON.stringify([route.tenantId, route.userId, route.localDay, route.threshold, channel]);
      let delivery = deliveries.get(key);
      if (!delivery) {
        delivery = Promise.resolve().then(() => sinks[channel]({ ...route, channel }, display)).catch(error => {
          deliveries.delete(key);
          throw error;
        });
        deliveries.set(key, delivery);
      }
      await delivery;
    }
  }
}

type TestActor = { tenantId: string; userId: string };
type TestTransport = NonNullable<ConstructorParameters<typeof OutboundClient>[0]>;
type TestSuccess = ReturnType<typeof customTestResponseSchema.parse>;
type TestOutcome = TestSuccess | { testPassed: false; code: string; failedCheck?: string; billing?: "unknown" };
type TestBucket = { busy: boolean; sent: number[]; last?: { revision: number; expires: number; result: TestOutcome } };
const hourMs = 3_600_000;

// Observe a flushed request or an early HTTP response. DNS and connection failures before send do not debit.
function observedClient(options: TestTransport, sent: () => void) {
  const observe = (request: typeof httpRequest) =>
    (url: RequestOptions, callback: (response: IncomingMessage) => void) => {
      const req = request(url, response => { sent(); callback(response); });
      req.once("finish", sent);
      return req;
    };
  return new OutboundClient({ ...options,
    httpRequest: observe(options.httpRequest ?? httpRequest) as typeof httpRequest,
    httpsRequest: observe(options.httpsRequest ?? httpsRequest) as typeof httpsRequest });
}

/** One instance per server. Only the explicit Test route calls run. */
export class CustomTestAction {
  private readonly buckets = new Map<string, TestBucket>();
  constructor(private readonly repo: Repository, private readonly transport: TestTransport = {},
    private readonly now: () => number = Date.now) {}

  private key(actor: TestActor, ref: string) { return JSON.stringify([actor.tenantId, actor.userId, ref]); }

  private prune(now: number) {
    for (const [key, bucket] of this.buckets) {
      bucket.sent = bucket.sent.filter(time => time > now - hourMs);
      if (bucket.last && bucket.last.expires <= now) delete bucket.last;
      if (!bucket.busy && !bucket.sent.length && !bucket.last) this.buckets.delete(key);
    }
  }

  async lastResult(actor: TestActor, configRef: string, revision: number) {
    return (await this.lastResultWithExpiry(actor, configRef, revision)).lastResult;
  }

  async lastResultWithExpiry(actor: TestActor, configRef: string, revision: number) {
    await this.repo.customAi({ ...actor, action: { kind: "settings", configRef, revision } });
    const now = this.now();
    this.prune(now);
    const last = this.buckets.get(this.key(actor, configRef))?.last;
    if (!last || last.revision !== revision) return { lastResult: null, expiresAt: null, expiresInMs: null };
    return {
      lastResult: last.result,
      expiresAt: new Date(last.expires).toISOString(),
      expiresInMs: Math.max(0, last.expires - now),
    };
  }

  async run(actor: TestActor, input: unknown, keys?: CredentialKeys, policy?: Parameters<typeof validateCustomConfig>[1]) {
    const request = customTestRequestSchema.safeParse(input);
    if (!request.success) throw new CustomInputError(422, "VALIDATION_FAILED");
    const { configRef, revision } = request.data;
    const settings = await this.repo.customAi({ ...actor, action: { kind: "settings", configRef, revision } });
    await qualifyCustomAction(String(settings.baseUrl), "test");
    this.prune(this.now());
    const key = this.key(actor, configRef);
    const bucket: TestBucket = this.buckets.get(key) ?? { busy: false, sent: [] };
    if (bucket.busy || bucket.sent.length >= 10) throw new CustomInputError(429, "TEST_RATE_LIMITED", true);
    this.buckets.set(key, bucket);
    bucket.busy = true;
    let sent = false;
    const client = observedClient(this.transport, () => {
      if (!sent) bucket.sent.push(this.now());
      sent = true;
    });
    const remember = (result: TestOutcome) => {
      bucket.last = { revision, expires: this.now() + 24 * hourMs, result };
    };
    let token: string | undefined;
    try {
      const requested = request.data.model ?? settings.defaultModelId;
      if (typeof requested !== "string" || !requested) throw new CustomInputError(422, "VALIDATION_FAILED");
      const resolved = await this.repo.customAi({ ...actor, action: { kind: "resolve", configRef, revision, testModel: requested } }, keys);
      if (typeof resolved.token !== "string") throw new AiSettingsError("VALIDATION_FAILED");
      token = resolved.token;
      const config = validateCustomConfig({ configName: settings.name, protocol: resolved.protocol, baseUrl: resolved.baseUrl,
        apiKey: resolved.apiKey ?? undefined, defaultModelId: settings.defaultModelId ?? undefined,
        prices: settings.prices, presetModels: settings.presetModels }, policy);
      let returned: string | null = null;
      let inputTokens: number | null = null;
      let outputTokens: number | null = null;
      let wire: Awaited<ReturnType<typeof sendCustomTest>>;
      try {
        wire = await sendCustomTest(config, request.data, client, (id, usage) => {
          returned = id;
          inputTokens = usage.inputTokens ?? null;
          outputTokens = usage.outputTokens ?? null;
        });
      } catch (err) {
        if (err instanceof OutboundRequestError || (sent && err instanceof CustomInputError)) {
          const deniedBeforeSend = !sent && err.code === "OUTBOUND_DESTINATION_DENIED";
          await this.repo.customAi({ ...actor, action: { kind: "attempt", token, configRef, revision, requested, returned, status: "failed",
            errorCode: err.code, failedCheck: err instanceof CustomInputError ? err.failedCheck : undefined,
            inputTokens: deniedBeforeSend ? 0 : inputTokens, outputTokens: deniedBeforeSend ? 0 : outputTokens } });
          token = undefined;
          remember({ testPassed: false, code: err.code, ...(err instanceof CustomInputError && err.failedCheck && { failedCheck: err.failedCheck }),
            ...(err.code === "PROVIDER_TIMEOUT" && { billing: "unknown" as const }) });
        }
        if (err instanceof OutboundRequestError) {
          throw new CustomInputError(err.statusCode, err.code, ["PROVIDER_TIMEOUT", "OUTBOUND_NETWORK_ERROR"].includes(err.code));
        }
        throw err;
      }
      const receipt = await this.repo.customAi({ ...actor, action: { kind: "attempt", token, configRef, revision, requested,
        returned: wire.returnedModel, inputTokens: wire.inputTokens ?? null, outputTokens: wire.outputTokens ?? null } });
      token = undefined;
      const result = customTestResponseSchema.parse({ testPassed: true, requestedModel: requested, returnedModel: wire.returnedModel,
        identityStatus: requested === wire.returnedModel ? "verified" : "unverified_model_identity", usageStatus: wire.usageStatus,
        ...(wire.usageStatus === "returned" && { inputTokens: wire.inputTokens, outputTokens: wire.outputTokens }),
        ...(typeof receipt.spendMicros === "number" ? { spendCalculated: true, costUsd: receipt.spendMicros / 1e6 } : { spendCalculated: false }) });
      remember(result);
      return result;
    } finally {
      bucket.busy = false;
      if (!bucket.sent.length && !bucket.last) this.buckets.delete(key);
      if (token) await this.repo.customAi({ ...actor, action: { kind: "releaseTest", token } });
    }
  }
}
