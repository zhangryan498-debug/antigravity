export type CliId =
  | "codex" | "antigravity" | "claude-code" | "workbuddy" | "qoder"
  | "kimi-code" | "opencode" | "command-code" | "hermes";

export type Base = { requestId: string; cli: CliId };

export type ProductTarget = {
  kind: "product";
  productId: string; // local correlation/authorization only; never serialized into CLI prompt
  field: "description" | "seoTitle";
};
export type SiteTarget = {
  kind: "site";
  field: "kicker" | "headline" | "description" | "cta";
  // local siteId stays strictly in client/host binding context; never sent in outbound CLI prompt
};
export type Target = ProductTarget | SiteTarget;

/** Strictly minimum single-item prompt fields (OQ-C3; zero tenant/customer/secret data). */
export type PromptDraft = { name: string; category: string }; // product target only, bounded
export type Prompt = {
  target: Target;
  maxChars: number;
  draft?: PromptDraft; // permitted only when target.kind === "product"
  tone?: string;       // trimmed <= 80 chars
  language?: string;   // trimmed <= 20 chars
};

export type Invoke = Base & {
  op: "invoke";
  prompt: Prompt;
  model?: string;           // omitted => cli_default; present => S1 exact catalog match
  reasoningEffort?: string; // omitted => omit override flag; present => exact per-(cli, model|default) match
};
export type ReadQuota = Base & { op: "readQuota"; trigger: "manual" };
export type Request = Invoke | ReadQuota;

export type Suggestion = { content: string; rationale?: string };
export type Resolution =
  | { modelResolution: "explicit_static"; requestedModel: string }
  | { modelResolution: "cli_default"; requestedModel: null };

export type Generated = Base & Resolution & {
  op: "invoke";
  ok: true;
  suggestion: Suggestion;
  outputSource: "native_structured";
  effectiveModel?: string; // present only when natively reported & validated; M2 governs missing/mismatch
};

export type Amount = { value: number; unit: string };
export type WindowUsage = {
  status: "ok";
  window: string;
  usage: Amount;
  remaining: Amount;
  resetsAt?: string;
};
export type Reason =
  | "cli_not_installed"
  | "cli_not_authenticated"
  | "native_quota_unsupported"
  | "timeout"
  | "parse_error"
  | "process_error"
  | "output_too_large"
  | "missing_data";
export type Unreadable = { status: "unreadable"; unreadableReason: Reason };
/** E2: exhausted window keeps fresh neutral window/resetsAt (+ reading.refreshedAt) with zero usage/remaining counts. */
export type Exhausted = { status: "exhausted"; window?: string; resetsAt?: string };
export type WindowResult = WindowUsage | Exhausted | (Unreadable & { window: string });
export type Reading = { submissionBlocked: false; refreshedAt: string } & (
  | { outputSource: "native_structured"; windows: [WindowResult, ...WindowResult[]] }
  | (Unreadable & { outputSource: "none" })
);
export type QuotaReply = Base & { op: "readQuota"; ok: true; reading: Reading };

export type Refusal = {
  code: "INVALID_REQUEST" | "ACCESS_DENIED" | "BRIDGE_BODY_TOO_LARGE" | "CLI_CONCURRENCY_LIMITED";
};
export type InvokeFailure =
  | {
      code:
        | "LLM_MODEL_NOT_ALLOWED"
        | "CLI_REASONING_EFFORT_NOT_ALLOWED"
        | "CLI_NATIVE_OUTPUT_UNSUPPORTED"
        | "CLI_NOT_INSTALLED"
        | "CLI_NOT_AUTHENTICATED"
        | "CLI_PROCESS_ERROR"
        | "CLI_TIMEOUT"
        | "CLI_OUTPUT_TOO_LARGE"
        | "CLI_CANCELLED";
    }
  | { code: "CLI_OUTPUT_SCHEMA_INVALID"; failedCheck: "json_parse" | "output_schema" | "max_length" };

export type Failed = Base & { ok: false } & (
  | { op: "invoke"; error: Refusal | InvokeFailure }
  | { op: "readQuota"; error: Refusal | { code: "CLI_CANCELLED" } }
);
export type Reply = Generated | QuotaReply | Failed;

export type LocalFailure =
  | { code: "INVALID_REQUEST" | "CLI_UNSUPPORTED" | "ACCESS_DENIED" | "BRIDGE_BODY_TOO_LARGE" | "CLI_CONCURRENCY_LIMITED" }
  | { code: "BRIDGE_UNAVAILABLE"; delivery: "unsent" | "unknown" };

import { cliCatalog } from "./cliCatalog";

export const TARGET_FIELD_MAX_LENGTH = Object.freeze({
  "product.description": 3000, "product.seoTitle": 70,
  "site.kicker": 100, "site.headline": 160, "site.description": 600, "site.cta": 60,
});

const bounds = {
  maxRequestIdChars: [32, 128, 256], maxIdentifierChars: [64, 128, 256],
  maxPromptContextChars: [512, 4096, 16384], maxRequestBodyBytes: [4096, 65536, 262144],
  maxOutputBytes: [65536, 1048576, 6291456], invokeTimeoutMs: [5000, 120000, 300000],
  quotaTimeoutMs: [2000, 15000, 60000], maxConcurrentInvokePerCli: [1, 1, 2],
  maxConcurrentInvokeGlobal: [1, 3, 9], maxConcurrentQuotaPerCli: [1, 1, 2],
  maxConcurrentQuotaGlobal: [1, 3, 9], pairingBootstrapTtlMs: [60000, 300000, 600000],
  pairingTokenTtlMs: [300000, 28800000, 43200000],
} as const;
export type Limits = Readonly<Record<keyof typeof bounds, number>>;

export function closed(value: unknown, required: readonly string[], optional: readonly string[] = []):
    value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return required.every(key => Object.hasOwn(value, key)) && Reflect.ownKeys(value).every(key => {
    if (typeof key !== "string" || (!required.includes(key) && !optional.includes(key))) return false;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor?.enumerable && Object.hasOwn(descriptor, "value") && descriptor.value !== undefined;
  });
}

export function parseLimits(input: unknown = {}): Limits {
  const keys = Object.keys(bounds) as (keyof Limits)[];
  if (!closed(input, [], keys)) throw new Error("INVALID_REQUEST");
  const result = {} as Record<keyof Limits, number>;
  for (const key of keys) {
    const [min, fallback, max] = bounds[key];
    const value = Object.hasOwn(input, key) ? input[key] : fallback;
    if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max)
      throw new Error("INVALID_REQUEST");
    result[key] = value;
  }
  return Object.freeze(result);
}

function controls(value: string, allowNewline = false): boolean {
  return Array.from(value).some(c => {
    const code = c.charCodeAt(0);
    return code === 127 || (code < 32 && !(allowNewline && code === 10));
  });
}
function identifier(value: unknown, limit: number, allowEmpty = false): value is string {
  return typeof value === "string" && (allowEmpty || value.trim().length > 0)
    && value.length <= limit && !controls(value);
}
function boundedText(value: unknown, min: number, max: number): boolean {
  return typeof value === "string" && !controls(value)
    && value.trim().length >= min && value.trim().length <= max;
}
function validPrompt(value: unknown, limits: Limits): boolean {
  if (!closed(value, ["target", "maxChars"], ["draft", "tone", "language"])) return false;
  const target = value.target;
  if (closed(target, ["kind", "productId", "field"])) {
    if (target.kind !== "product" || !identifier(target.productId, limits.maxIdentifierChars)) return false;
  } else if (!closed(target, ["kind", "field"]) || target.kind !== "site") return false;
  if (typeof target.field !== "string") return false;
  const field = String(target.kind) + "." + target.field;
  if (!Object.hasOwn(TARGET_FIELD_MAX_LENGTH, field) ||
      value.maxChars !== TARGET_FIELD_MAX_LENGTH[field as keyof typeof TARGET_FIELD_MAX_LENGTH]) return false;
  if ("draft" in value && (target.kind !== "product" || !closed(value.draft, ["name", "category"])
      || !boundedText(value.draft.name, 2, 120) || !boundedText(value.draft.category, 1, 80))) return false;
  return (!("tone" in value) || boundedText(value.tone, 0, 80))
    && (!("language" in value) || boundedText(value.language, 0, 20))
    && JSON.stringify(value).length <= limits.maxPromptContextChars;
}

export function validRequest(value: unknown, limits: Limits): value is Request {
  if (closed(value, ["op", "cli", "requestId", "trigger"])) {
    if (value.op !== "readQuota" || value.trigger !== "manual") return false;
  } else if (closed(value, ["op", "cli", "requestId", "prompt"], ["model", "reasoningEffort"])) {
    if (value.op !== "invoke" || !validPrompt(value.prompt, limits)) return false;
    for (const key of ["model", "reasoningEffort"]) {
      if (Object.hasOwn(value, key) && !identifier(value[key], limits.maxIdentifierChars, true)) return false;
    }
  } else return false;
  return identifier(value.requestId, limits.maxRequestIdChars) && typeof value.cli === "string"
    && !controls(value.cli) && cliCatalog.some(entry => entry.cli === value.cli);
}

export function decodeSuggestion(value: unknown, maxChars: number): Suggestion {
  if (!closed(value, ["content"], ["rationale"]) || typeof value.content !== "string"
      || controls(value.content, true) || !value.content.trim()) throw new Error("output_schema");
  if (value.content.trim().length > maxChars) throw new Error("max_length");
  const content = value.content.trim();
  if (!("rationale" in value)) return { content };
  if (typeof value.rationale !== "string" || controls(value.rationale, true)
      || value.rationale.trim().length > 300) throw new Error("output_schema");
  return { content, rationale: value.rationale.trim() };
}

export const failureHttpStatus = Object.freeze({
  INVALID_REQUEST: 400, ACCESS_DENIED: 403, BRIDGE_BODY_TOO_LARGE: 413,
  LLM_MODEL_NOT_ALLOWED: 422, CLI_REASONING_EFFORT_NOT_ALLOWED: 422,
  CLI_NATIVE_OUTPUT_UNSUPPORTED: 422, CLI_CONCURRENCY_LIMITED: 429, CLI_CANCELLED: 499,
  CLI_OUTPUT_SCHEMA_INVALID: 502, CLI_OUTPUT_TOO_LARGE: 502, CLI_PROCESS_ERROR: 502,
  CLI_NOT_AUTHENTICATED: 502, CLI_NOT_INSTALLED: 503, CLI_TIMEOUT: 504,
} satisfies Record<Refusal["code"] | InvokeFailure["code"], number>);

export const ingressFailure = Object.freeze({
  400: "INVALID_REQUEST", 401: "ACCESS_DENIED", 403: "ACCESS_DENIED",
  404: "INVALID_REQUEST", 405: "INVALID_REQUEST", 413: "BRIDGE_BODY_TOO_LARGE", 415: "INVALID_REQUEST",
} as const);

export function isoTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 19) === value.slice(0, 19);
}

const quotaReasons: readonly Reason[] = ["cli_not_installed", "cli_not_authenticated", "native_quota_unsupported",
  "timeout", "parse_error", "process_error", "output_too_large", "missing_data"];

function readableLabel(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && !controls(value);
}
export function validAmount(value: unknown): value is Amount {
  return closed(value, ["unit", "value"]) && readableLabel(value.unit) && typeof value.value === "number"
    && Number.isFinite(value.value) && value.value >= 0 && (!["%", "percent"].includes(value.unit) || value.value <= 100);
}
export function consistentQuotaAmounts(usage: Amount, remaining: Amount): boolean {
  return usage.unit === remaining.unit
    && (!["%", "percent"].includes(usage.unit) || usage.value + remaining.value === 100);
}
function validWindow(value: unknown): boolean {
  if (closed(value, ["status", "window", "unreadableReason"]))
    return value.status === "unreadable" && readableLabel(value.window) && quotaReasons.includes(value.unreadableReason as Reason);
  if (closed(value, ["status"], ["window", "resetsAt"]))
    return value.status === "exhausted" && (!("window" in value) || readableLabel(value.window))
      && (!("resetsAt" in value) || isoTimestamp(value.resetsAt));
  return closed(value, ["status", "window", "usage", "remaining"], ["resetsAt"]) && value.status === "ok"
    && readableLabel(value.window) && validAmount(value.usage) && validAmount(value.remaining)
    && consistentQuotaAmounts(value.usage, value.remaining) && value.remaining.value > 0
    && (!("resetsAt" in value) || isoTimestamp(value.resetsAt));
}

export function validReply(value: unknown, request: Request, limits: Limits): value is Reply {
  const base = ["requestId", "op", "cli", "ok"];
  if (!closed(value, base, ["error", "reading", "modelResolution", "requestedModel", "outputSource", "suggestion", "effectiveModel"])
      || value.requestId !== request.requestId || value.cli !== request.cli || value.op !== request.op) return false;
  if (value.ok === false) {
    if (!closed(value, [...base, "error"])) return false;
    const error = value.error;
    if (closed(error, ["code", "failedCheck"])) return request.op === "invoke" && error.code === "CLI_OUTPUT_SCHEMA_INVALID"
      && typeof error.failedCheck === "string" && ["json_parse", "output_schema", "max_length"].includes(error.failedCheck);
    return closed(error, ["code"]) && typeof error.code === "string" && Object.hasOwn(failureHttpStatus, error.code)
      && error.code !== "CLI_OUTPUT_SCHEMA_INVALID" && (request.op === "invoke" ||
        ["INVALID_REQUEST", "ACCESS_DENIED", "BRIDGE_BODY_TOO_LARGE", "CLI_CONCURRENCY_LIMITED", "CLI_CANCELLED"].includes(error.code));
  }
  if (request.op === "readQuota") {
    if (!closed(value, [...base, "reading"]) || value.ok !== true) return false;
    const r = value.reading;
    const keys = ["submissionBlocked", "refreshedAt", "outputSource"];
    if (closed(r, [...keys, "windows"])) return r.submissionBlocked === false && isoTimestamp(r.refreshedAt)
      && r.outputSource === "native_structured" && Array.isArray(r.windows) && r.windows.length > 0 && r.windows.every(validWindow);
    return closed(r, [...keys, "status", "unreadableReason"]) && r.submissionBlocked === false && isoTimestamp(r.refreshedAt)
      && r.status === "unreadable" && r.outputSource === "none" && quotaReasons.includes(r.unreadableReason as Reason);
  }
  if (!closed(value, [...base, "modelResolution", "requestedModel", "outputSource", "suggestion"], ["effectiveModel"])
      || value.ok !== true || value.outputSource !== "native_structured" || value.requestedModel !== (request.model ?? null)
      || value.modelResolution !== (request.model === undefined ? "cli_default" : "explicit_static")
      || ("effectiveModel" in value && !identifier(value.effectiveModel, limits.maxIdentifierChars))) return false;
  try {
    decodeSuggestion(value.suggestion, request.prompt.maxChars);
    return true;
  } catch { return false; }
}
export const BRIDGE_PROTOCOL_VERSION = "q13c-r5" as const;
export const SESSION_CONTEXT_HEADER = "X-BusinessHub-Session-Context" as const;
export const BRIDGE_TOKEN_HEADER = "X-BusinessHub-Bridge-Token" as const;
export const MAX_SESSION_CONTEXT_HEADER_BYTES = 4096 as const;
export const MAX_SESSION_CONTEXT_DECODED_BYTES = 3072 as const;
export const MAX_SESSION_CONTEXT_ID_BYTES = 256 as const;

/** Real 7-member workspace/site role union matching app/src/domain/cloudClient.ts L21-L28. */
export const BRIDGE_ROLES = [
  "owner",
  "admin",
  "merchandiser",
  "editor",
  "operator",
  "reviewer",
  "viewer",
] as const;
export type BridgeRole = (typeof BRIDGE_ROLES)[number];

/** Minimal "ai:generate"-only projection (never transmits unrelated permissions). */
export type AiGeneratePermissionList = readonly [] | readonly ["ai:generate"];

/**
 * Closed browser session-context assertion transmitted exclusively via the single
 * `X-BusinessHub-Session-Context` header in exact declaration order below.
 * - HTTP `Origin` is the sole origin source of truth (never duplicated as a JSON key).
 * - `holder` is strictly worker-derived (never client-supplied in JSON).
 * - `sitePermissions` is present if and only if `activeSiteId` is present;
 *   `siteRole` is optional and permitted only when `activeSiteId` is present.
 * - `localAccountId` is optional on `POST /pair` (`PairSessionContext`, omitted normally)
 *   and strictly required on `/invoke`, `/read-quota`, and `/pair/revoke` (`SessionContext`).
 * - Runtime wire decoding accepts syntactically valid `1-64` UTF-8 byte `activeMode` strings
 *   so non-`"cli"` modes fail closed with `403 ACCESS_DENIED` (authority) rather than `400`.
 */
export type PairSessionContext = {
  sessionEpoch: string;
  userId: string;
  tenantId: string;
  activeSiteId?: string;
  workspaceRole: BridgeRole;
  siteRole?: BridgeRole;
  permissions: AiGeneratePermissionList;
  sitePermissions?: AiGeneratePermissionList;
  activeMode: "cli";
  localAccountId?: string;
};

export type SessionContext = Omit<PairSessionContext, "localAccountId"> & {
  localAccountId: string;
};

/** Invoke-only wire assertion (`targetOwned: true` serialized strictly last; excluded from BoundSnapshot). */
export type InvokeContext = SessionContext & { targetOwned: true };

export type PairBody = { bootstrapCode: string };
export type PairSuccess = {
  ok: true;
  token: string;
  pairingId: string;
  bindingEpoch: string;
  expiresAt: string;
  localAccountId: string;
  holder: boolean;
};
export type RevokeBody = Record<string, never>;
export type RevokeSuccess = { ok: true };

export type ContextRoute = "/pair" | "/invoke" | "/read-quota" | "/pair/revoke";
// The decoder accepts a non-CLI mode so the authority check can return 403.
export type WireContext = Omit<PairSessionContext, "activeMode"> & { activeMode: string; targetOwned?: true };
export type HealthResponse = {
  ok: true; protocolVersion: typeof BRIDGE_PROTOCOL_VERSION; transport: "loopback_http";
  hostFamily: "ipv4" | "ipv6"; paired: boolean; limits: Limits;
};

export function validContextId(value: unknown, maxBytes = MAX_SESSION_CONTEXT_ID_BYTES as number): value is string {
  return typeof value === "string" && value.length > 0 && value.trim() === value && !controls(value)
    && !/[\uD800-\uDFFF]/u.test(value) && new TextEncoder().encode(value).length <= maxBytes;
}

export function validAccountId(value: unknown): value is string {
  return typeof value === "string" && value.length === 22 && /^[A-Za-z0-9_-]{21}[AQgw]$/.test(value);
}

const requiredContextKeys = ["sessionEpoch", "userId", "tenantId", "workspaceRole", "permissions", "activeMode"];
const contextOrder = ["sessionEpoch", "userId", "tenantId", "activeSiteId", "workspaceRole", "siteRole",
  "permissions", "sitePermissions", "activeMode", "localAccountId", "targetOwned"] as const;

export function validSessionContext(value: unknown, route: ContextRoute): value is WireContext {
  if (!closed(value, requiredContextKeys, contextOrder)) return false;
  const role = (v: unknown) => BRIDGE_ROLES.some(r => r === v);
  const permissions = (v: unknown) => Array.isArray(v) && (v.length === 0 || (v.length === 1 && v[0] === "ai:generate"));
  return validContextId(value.sessionEpoch) && validContextId(value.userId) && validContextId(value.tenantId)
    && validContextId(value.activeMode, 64) && role(value.workspaceRole) && permissions(value.permissions)
    && (value.activeSiteId === undefined ? value.sitePermissions === undefined && value.siteRole === undefined
      : validContextId(value.activeSiteId) && permissions(value.sitePermissions) && (value.siteRole === undefined || role(value.siteRole)))
    && (value.localAccountId === undefined ? route === "/pair" : validAccountId(value.localAccountId))
    && (route === "/invoke" ? value.targetOwned === true : value.targetOwned === undefined);
}

function packed(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  if (bytes.length > MAX_SESSION_CONTEXT_DECODED_BYTES) throw new Error("INVALID_REQUEST");
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function encodeSessionContext(ctx: WireContext) {
  return packed(Object.fromEntries(contextOrder.filter(k => Object.hasOwn(ctx, k)).map(k => [k, ctx[k]])));
}

export function decodeSessionContext(raw: string | undefined, route: ContextRoute): WireContext {
  if (!raw || raw.length > MAX_SESSION_CONTEXT_HEADER_BYTES || raw.length % 4 === 1 || /[^A-Za-z0-9_-]/.test(raw))
    throw new Error("INVALID_REQUEST");
  let parsed: unknown;
  try {
    const bytes = Uint8Array.from(atob(raw.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes));
  } catch { throw new Error("INVALID_REQUEST"); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || packed(parsed) !== raw) throw new Error("INVALID_REQUEST");
  const v = parsed as Record<string, unknown>;
  if (Object.hasOwn(v, "holder") || (typeof v.activeSiteId === "string" && !v.activeSiteId.trim())
      || (v.activeSiteId === undefined && (Object.hasOwn(v, "siteRole") || Object.hasOwn(v, "sitePermissions")))
      || (route === "/invoke" && (!Object.hasOwn(v, "targetOwned") || v.targetOwned === false))) throw new Error("ACCESS_DENIED");
  if (!validSessionContext(v, route) || encodeSessionContext(v) !== raw) throw new Error("INVALID_REQUEST");
  return v;
}

export function sameSessionContext(a: WireContext, b: WireContext) {
  return contextOrder.every(k => k === "targetOwned" || (Object.hasOwn(a, k) === Object.hasOwn(b, k)
    && (k === "permissions" || k === "sitePermissions" ? JSON.stringify(a[k]) === JSON.stringify(b[k]) : a[k] === b[k])));
}

export function validPairSuccess(value: unknown): value is PairSuccess {
  if (!closed(value, ["ok", "token", "pairingId", "bindingEpoch", "expiresAt", "localAccountId", "holder"])) return false;
  const nonce = (v: unknown) => typeof v === "string" && v.length === 43 && /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(v);
  const time = typeof value.expiresAt === "string" ? Date.parse(value.expiresAt) : NaN;
  return value.ok === true && nonce(value.token) && nonce(value.pairingId) && validContextId(value.bindingEpoch)
    && Number.isFinite(time) && new Date(time).toISOString() === value.expiresAt
    && validAccountId(value.localAccountId) && typeof value.holder === "boolean";
}

export function validHealthResponse(value: unknown): value is HealthResponse {
  if (!closed(value, ["ok", "protocolVersion", "transport", "hostFamily", "paired", "limits"])
      || value.ok !== true || value.protocolVersion !== BRIDGE_PROTOCOL_VERSION || value.transport !== "loopback_http"
      || (value.hostFamily !== "ipv4" && value.hostFamily !== "ipv6") || typeof value.paired !== "boolean"
      || !closed(value.limits, Object.keys(bounds))) return false;
  try { parseLimits(value.limits); return true; } catch { return false; }
}
