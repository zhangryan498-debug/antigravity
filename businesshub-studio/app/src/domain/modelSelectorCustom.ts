import {
  generationCopy as copy, fillTemplate, isHeldCustomHost, validateModelId, REASONING_EFFORTS,
  type ReasoningEffort, type StoredCustomConfig, type DataCategory,
} from "./customEndpoint";
import type { CloudSession, CustomPolicy, SuggestionTarget } from "./cloudClient";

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

// Mirrors dispatchCustomSpendAlerts. No workspace totals are exposed by GET custom-policy.
export type SpendDelivery = {
  route: { tenantId: string; userId: string; localDay: string; threshold: 80 | 100; channel: "in-app" | "modal" };
  display: { totalSpendUsd: number };
};

export function spendNotice(session: CloudSession, policy: CustomPolicy, { route, display }: SpendDelivery, seen: Set<string>) {
  const { tenantId, userId, localDay, threshold, channel } = route;
  if (!["owner", "admin"].includes(session.role) || !session.permissions.includes("tenant:manage") ||
      session.tenant.id !== tenantId || session.user.id !== userId || !policy.timezone || !policy.ceilingMicros ||
      ![80, 100].includes(threshold) || !Number.isFinite(display.totalSpendUsd) || display.totalSpendUsd < 0) return;
  const key = JSON.stringify([tenantId, userId, localDay, threshold, channel]);
  if (seen.has(key)) return;
  seen.add(key);
  const usd = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
  const values = { totalSpendUsd: usd(display.totalSpendUsd), dailyCeilingUsd: usd(policy.ceilingMicros / 1e6),
    workspaceTimezone: policy.timezone };
  const [title, body, dismiss] = threshold === 80 ? copy.popup80 : copy.popup100;
  return channel === "modal" ? { title, message: fillTemplate(body, values), dismiss }
    : { message: fillTemplate(threshold === 80 ? copy.notice80 : copy.notice100, values) };
}
