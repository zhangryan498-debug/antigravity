import {
  batchCopy, generationCopy as copy, fillTemplate, isHeldCustomHost, validateModelId, REASONING_EFFORTS,
  type ReasoningEffort, type StoredCustomConfig, type DataCategory,
} from "./customEndpoint";
import { CloudApiError, customSettingsClient, generateCustomSuggestion, type CustomBatch, type CloudSession, type SuggestionRecord, type SuggestionTarget } from "./cloudClient";

export type Choice = { model: string; reasoningEffort?: ReasoningEffort };
export type CustomReceipt = {
  identityStatus: "verified" | "unverified_model_identity";
  requestedModel?: string;
  returnedModel?: string;
  identityNotice?: string;
  usageStatus: "returned" | "absent" | "malformed_usage";
  usageReturned?: boolean;
  usageNotice?: string;
  inputTokens?: number;
  outputTokens?: number;
  spendCalculated: boolean;
  costUsd?: number;
};

export function customSelection(config: StoredCustomConfig, category: DataCategory, choice: Choice, retired = false) {
  const { revision, id: configRef } = config;
  const fail = (error: string) => ({ ok: false as const, error });
  if (!revision || !Number.isSafeInteger(revision) || revision < 1 || !/^[a-f0-9]{32}$/.test(configRef) ||
      config.credential === "none") return fail(copy.revoked);
  if (config.inactive || isHeldCustomHost(config.baseUrl)) return fail(copy.held);
  if (retired) return fail(copy.retired[0]);
  const raw = choice.model || config.defaultModelId;
  if (!raw) return fail(copy.missing);
  const model = validateModelId(raw, config.protocol);
  if (!model.ok || /:\/\//.test(raw)) return fail(copy.LLM_MODEL_NOT_ALLOWED);
  const effort = config.supportsReasoningEffort ? choice.reasoningEffort : undefined;
  if (effort && !REASONING_EFFORTS.includes(effort)) return fail(copy.VALIDATION_FAILED);
  if (!config.consentCategories?.includes(category)) {
    return fail(fillTemplate(copy.CUSTOM_CONSENT_REQUIRED, { endpointOrigin: new URL(config.baseUrl).origin }));
  }
  return { ok: true as const, model: model.value, body: { configRef, revision,
    ...(choice.model && { model: model.value }), ...(effort && { reasoningEffort: effort }) } };
}

export function generationError(error: unknown, config: StoredCustomConfig, modelId: string, target: SuggestionTarget) {
  const e = error as { code?: string; statusCode?: number; retryable?: boolean; details?: { upstreamStatus?: number } };
  const limits = { product: { description: 3000, seoTitle: 70 }, site: { kicker: 100, headline: 160, description: 600, cta: 60 } };
  const maxChars = target.kind === "site" ? limits.site[target.field] : limits.product[target.field];
  const status = e?.details?.upstreamStatus ?? 0;
  const code = e?.code;
  if (code === "PROVIDER_BODY_TOO_LARGE" && e.statusCode === 413) return copy.oversize;
  if (code === "OUTBOUND_DESTINATION_DENIED" && (config.inactive || isHeldCustomHost(config.baseUrl))) return copy.held;
  if (code === "PROVIDER_HTTP_ERROR") {
    if (status === 401 || status === 403) return copy.auth;
    if (status === 429 || status >= 500 || e.retryable) return copy.busy;
  }
  const key = code === "NETWORK_UNREACHABLE" ? "OUTBOUND_NETWORK_ERROR" : code;
  const message = key && /^[A-Z_]+$/.test(key) ? copy[key as keyof typeof copy] : undefined;
  return fillTemplate(typeof message === "string" ? message : copy.VALIDATION_FAILED,
    { modelId, endpointOrigin: new URL(config.baseUrl).origin, maxChars: String(maxChars) });
}

export function resultWarnings(receipt: CustomReceipt) {
  const warnings: { badge: string; message: string }[] = [];
  if (receipt.identityStatus === "unverified_model_identity") {
    const [badge, template, pricing] = copy.identity;
    const message = fillTemplate(template, {
      requestedModelId: receipt.requestedModel ?? "", returnedModelId: receipt.returnedModel ?? "",
    });
    warnings.push({ badge, message: receipt.spendCalculated ? message + " " + pricing : message });
  }
  if (receipt.usageStatus === "absent" || receipt.usageStatus === "malformed_usage") {
    const [badge, message] = copy[receipt.usageStatus];
    warnings.push({ badge, message });
  }
  return warnings;
}

export type SpendNotice = {
  title: string;
  message: string;
  notification: string;
  dismiss: string;
};

export async function deliverSpendAlerts(
  client: Pick<ReturnType<typeof customSettingsClient>, "alerts" | "ackAlert">,
  ready: () => boolean,
  present: (notice: SpendNotice) => Promise<void>,
  observeDay: (current: () => boolean) => void,
) {
  const usd = (micros: number) => "$" + (micros / 1e6).toLocaleString("en-US", {
    minimumFractionDigits: 2, maximumFractionDigits: 6,
  });
  for (let attempt = 0; attempt < 2 && ready(); attempt++) {
    const { enabled, localDay, timezone, ceilingMicros, alerts } = await client.alerts();
    if (!ready() || !enabled || !localDay || !timezone || !ceilingMicros) return;
    const clock = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    });
    // The server owns the claim day. The client clock only detects rollover.
    const observedClientDay = clock.format(new Date());
    const current = () => clock.format(new Date()) === observedClientDay;
    observeDay(current);
    try {
      for (const { threshold } of [...alerts].sort((a, b) => a.threshold - b.threshold)) {
        if (!ready() || !current()) return;
        const result = await client.ackAlert(localDay, threshold);
        if (!ready() || !current()) return;
        if (!result.claimed) continue;
        const values = {
          totalSpendUsd: usd(result.alert.totalUsdMicros), dailyCeilingUsd: usd(ceilingMicros),
          workspaceTimezone: timezone,
        };
        const [title, body, dismiss] = threshold === 80 ? copy.popup80 : copy.popup100;
        await present({ title, dismiss, message: fillTemplate(body, values),
          notification: fillTemplate(threshold === 80 ? copy.notice80 : copy.notice100, values) });
      }
      return;
    } catch (error) {
      if (!(error instanceof CloudApiError && error.statusCode === 409 && error.code === "ALERT_NOT_ACTIVE")) throw error;
    }
  }
}

type ProductTarget = Extract<SuggestionTarget, { kind: "product" }>;
export type BatchProgress = {
  state: CustomBatch["state"];
  targets: ProductTarget[];
  workspaceRevision: number;
  tone: string;
  choice: Choice;
  items: (SuggestionRecord & { custom: CustomReceipt })[];
  createdCount: number;
  message?: string;
  pause?: "consent" | "pin";
  reviewedRevision?: number;
  reviewedRecipient?: Pick<StoredCustomConfig, "id" | "baseUrl" | "protocol" | "credential">;
  renewConsent?: boolean;
};

export function batchTargets(products: readonly { id: string; status: string; description: string; seoTitle: string }[]): ProductTarget[] {
  return products.filter(p => p.status !== "archived" && (!p.description.trim() || !p.seoTitle.trim()))
    .slice(0, 10).flatMap(p => (["description", "seoTitle"] as const)
      .filter(field => !p[field].trim()).map(field => ({ kind: "product" as const, productId: p.id, field })));
}

export function remainingTargets(batch: BatchProgress) {
  if (batch.items.length !== batch.createdCount || batch.items.some(({ target }, index) =>
    target.kind !== "product" || batch.targets[index]?.productId !== target.productId ||
    batch.targets[index]?.field !== target.field)) return [];
  return batch.targets.slice(batch.createdCount);
}

export function canResumeBatch(batch: BatchProgress, workspaceRevision: number, revision: number | undefined) {
  return batch.state === "paused" && batch.workspaceRevision === workspaceRevision &&
    revision !== undefined && batch.reviewedRevision === revision && remainingTargets(batch).length > 0;
}

export function canResumeConfig(config: StoredCustomConfig, batch: BatchProgress) {
  if (batch.state !== "paused" || !batch.pause || config.inactive || config.revision !== batch.reviewedRevision ||
      !remainingTargets(batch).length || (batch.choice.reasoningEffort && !config.supportsReasoningEffort)) return false;
  const recipient = batch.reviewedRecipient;
  if (!recipient || recipient.id !== config.id || recipient.baseUrl !== config.baseUrl ||
      recipient.protocol !== config.protocol || recipient.credential !== config.credential) return false;
  // Validate the proposed choice before allowing a consent write.
  return customSelection(batch.renewConsent ? { ...config, consentCategories: ["products"] } : config,
    "products", batch.choice).ok;
}

export function haltMessage(error: unknown, causes: string[], progress: BatchProgress, config: StoredCustomConfig) {
  const e = error as { code?: string; statusCode?: number };
  const target = progress.targets[progress.createdCount];
  const removed = causes.includes("membership_removed");
  const template = removed ? (causes.includes("non_halting_edit") ? batchCopy.both : batchCopy.removed)
    : causes.includes("revoked") || causes.includes("credential_replaced") ? batchCopy.credential
    : e?.code === "OUTBOUND_DESTINATION_DENIED" ? batchCopy.denied
    : e?.code === "PROVIDER_BODY_TOO_LARGE" && e.statusCode === 413 ? batchCopy.oversize : batchCopy.failed;
  return fillTemplate(template, {
    completedCount: String(progress.createdCount),
    itemLabel: target ? target.productId + " · " + target.field : String(progress.createdCount + 1),
    mappedErrorSummary: generationError(error, config, progress.choice.model || config.defaultModelId || "",
      target ?? { kind: "product", productId: "", field: "description" }),
  });
}

// Batch admission has no cursor. Reposting would bill completed fields again.
export async function resumeCustomBatch(session: CloudSession, config: StoredCustomConfig, progress: BatchProgress,
  productsApproved: boolean, signal: AbortSignal, live: () => boolean, publish: (next: BatchProgress) => void) {
  if (!live() || signal.aborted || !canResumeConfig(config, progress)) return;
  const targets = remainingTargets(progress);
  let current = progress;
  try {
    if (progress.renewConsent) {
      if (!productsApproved) return;
      const consentCategories = await customSettingsClient(session, signal).consent(config, "products");
      config = { ...config, consentCategories };
    }
    const checked = customSelection(config, "products", progress.choice);
    if (!checked.ok) throw new Error(copy.VALIDATION_FAILED);
    for (const target of targets) {
      if (!live() || signal.aborted) return;
      const { suggestion, custom } = await generateCustomSuggestion(session,
        { target, tone: progress.tone, language: "zh-CN" }, checked.body, signal);
      if (!live() || signal.aborted) return;
      current = { ...current, items: [...current.items, { ...suggestion, custom }],
        createdCount: current.createdCount + 1, pause: undefined, message: undefined };
      publish(current);
    }
    return { ...current, state: "completed" as const };
  } catch (error) {
    if (!live() || signal.aborted) return;
    return { ...current, state: "halted" as const, pause: undefined, message: haltMessage(error, [], current, config) };
  }
}
