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
