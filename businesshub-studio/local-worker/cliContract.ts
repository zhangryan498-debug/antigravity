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
