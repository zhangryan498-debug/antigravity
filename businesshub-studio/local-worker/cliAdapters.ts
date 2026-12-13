import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { closed, decodeSuggestion, isoTimestamp, type Amount, type CliId, type Invoke, type Limits,
  type Reading, type Reason, type Reply, type Request, type WindowResult } from "./cliContract";
import type { CatalogEntry } from "./cliCatalog";

export const privatePorts: Readonly<Record<CliId, AdmittedPort | null>> = Object.freeze({
  codex: null, antigravity: null, "claude-code": null, workbuddy: null, qoder: null,
  "kimi-code": null, opencode: null, "command-code": null, hermes: null,
} satisfies Record<CliId, null>);

function label(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 &&
    !Array.from(value).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);
}

function amount(value: unknown): value is Amount {
  return closed(value, ["value", "unit"]) && typeof value.value === "number" && Number.isFinite(value.value)
    && value.value >= 0 && label(value.unit) && (!["%", "percent"].includes(value.unit) || value.value <= 100);
}

const reasons: readonly Reason[] = ["cli_not_installed", "cli_not_authenticated", "native_quota_unsupported",
  "timeout", "parse_error", "process_error", "output_too_large", "missing_data"];

function windowResult(value: unknown): WindowResult | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const window = "window" in value && label(value.window) ? value.window : undefined;
  const resets = "resetsAt" in value && isoTimestamp(value.resetsAt) ? { resetsAt: value.resetsAt } : {};
  if (closed(value, ["status"], ["window", "resetsAt"]) && value.status === "exhausted"
      && (!("window" in value) || window) && (!("resetsAt" in value) || resets.resetsAt))
    return { status: "exhausted", ...(window ? { window } : {}), ...resets };
  if (!window) return undefined;
  if (closed(value, ["window", "status", "usage", "remaining"], ["resetsAt"]) && value.status === "ok"
      && amount(value.usage) && amount(value.remaining) && value.usage.unit === value.remaining.unit
      && (!("resetsAt" in value) || resets.resetsAt)) {
    if (value.remaining.value === 0) return { status: "exhausted", window, ...resets };
    return { status: "ok", window, usage: value.usage, remaining: value.remaining, ...resets };
  }
  if (closed(value, ["window", "status", "unreadableReason"]) && value.status === "unreadable"
      && reasons.includes(value.unreadableReason as Reason))
    return { status: "unreadable", window, unreadableReason: value.unreadableReason as Reason };
  return { status: "unreadable", window, unreadableReason: "parse_error" };
}

function unavailable(reason: Reason): Reading {
  return { submissionBlocked: false, outputSource: "none", status: "unreadable", unreadableReason: reason,
    refreshedAt: new Date().toISOString() };
}

export function decodeQuota(value: unknown, started: number, now = Date.now()): Reading {
  if (!closed(value, ["refreshedAt", "windows"]) || !isoTimestamp(value.refreshedAt) || !Array.isArray(value.windows)
      || !value.windows.length || Date.parse(value.refreshedAt) < started || Date.parse(value.refreshedAt) > now)
    return unavailable("parse_error");
  // An unidentified fragment cannot be labeled without inventing a window.
  const [first, ...rest] = value.windows.map(windowResult).filter((item): item is WindowResult => item !== undefined);
  if (!first) return unavailable("parse_error");
  return { submissionBlocked: false, outputSource: "native_structured", refreshedAt: value.refreshedAt,
    windows: [first, ...rest] };
}

export function outboundPrompt({ prompt }: Invoke): string {
  const { target, maxChars, tone, language, draft } = prompt;
  return JSON.stringify({ target: { kind: target.kind, field: target.field }, maxChars,
    ...(tone === undefined ? {} : { tone: tone.trim() }),
    ...(language === undefined ? {} : { language: language.trim() }),
    ...(target.kind === "product" && draft ? { draft: { name: draft.name.trim(), category: draft.category.trim() } } : {}) });
}

interface Vector {
  executable: string;
  args: readonly string[];
  modelFlag?: string;
  effortFlag?: string;
}
interface Child {
  // Resolves after every owned descendant exits, including on termination.
  finished: Promise<"ok" | "not_authenticated" | "not_installed" | "process_error">;
  terminateTree(): void;
}
interface Execution {
  start(executable: string, argv: readonly string[], options: {
    shell: false; windowsHide: true; env: Readonly<Record<string, string>>; stdin: string;
  }, onData: (stream: "stdout" | "stderr", bytes: Uint8Array) => void): Child;
}

type ExecutionFault = "CLI_CANCELLED" | "CLI_TIMEOUT" | "CLI_OUTPUT_TOO_LARGE" | "CLI_PROCESS_ERROR"
  | "CLI_NOT_INSTALLED" | "CLI_NOT_AUTHENTICATED";
const quotaReason = { CLI_TIMEOUT: "timeout", CLI_OUTPUT_TOO_LARGE: "output_too_large",
  CLI_PROCESS_ERROR: "process_error", CLI_NOT_INSTALLED: "cli_not_installed",
  CLI_NOT_AUTHENTICATED: "cli_not_authenticated" } as const;

function makeAdapter(vectors: (request: Request) => Vector, execution: Execution) {
  return async (request: Request, entry: CatalogEntry, limits: Limits, signal: AbortSignal): Promise<Reply> => {
    const { op, cli, requestId } = request;
    const base = { cli, requestId };
    if (entry.cli !== cli) throw new Error("INVALID_REQUEST");
    if (op === "readQuota" && !entry.nativeQuotaSupported)
      return { ...base, op, ok: true, reading: unavailable("native_quota_unsupported") };
    if (op === "invoke" && !entry.nativeInvokeSupported)
      return { ...base, op, ok: false, error: { code: "CLI_NATIVE_OUTPUT_UNSUPPORTED" } };
    const vector = vectors(request);
    const argv = [...vector.args];
    if (op === "invoke") {
      if (request.model !== undefined) {
        if (!entry.models.includes(request.model) || !vector.modelFlag)
          return { ...base, op, ok: false, error: { code: "LLM_MODEL_NOT_ALLOWED" } };
        argv.push(vector.modelFlag, request.model);
      }
      if (request.reasoningEffort !== undefined) {
        const efforts = request.model === undefined ? entry.defaultEfforts : entry.perModelEfforts[request.model];
        if (!efforts?.includes(request.reasoningEffort) || !vector.effortFlag)
          return { ...base, op, ok: false, error: { code: "CLI_REASONING_EFFORT_NOT_ALLOWED" } };
        argv.push(vector.effortFlag, request.reasoningEffort);
      }
    }
    const started = Date.now();
    const chunks: Buffer[] = [];
    let bytes = 0;
    let child: Child | undefined;
    let fault: ExecutionFault | undefined;
    const stop = (reason: ExecutionFault) => {
      if (fault) return;
      fault = reason;
      child?.terminateTree();
    };
    const cancel = () => stop("CLI_CANCELLED");
    const timeout = setTimeout(() => stop("CLI_TIMEOUT"), op === "invoke" ? limits.invokeTimeoutMs : limits.quotaTimeoutMs);
    signal.addEventListener("abort", cancel, { once: true });
    try {
      if (signal.aborted) cancel();
      else {
        child = execution.start(vector.executable, argv, { shell: false, windowsHide: true, env: {},
          stdin: op === "invoke" ? outboundPrompt(request) : "" }, (stream, chunk) => {
          bytes += chunk.byteLength;
          if (bytes > limits.maxOutputBytes) stop("CLI_OUTPUT_TOO_LARGE");
          else if (!fault && stream === "stdout") chunks.push(Buffer.from(chunk));
        });
        if (fault) child.terminateTree();
        const result = await child.finished;
        if (!fault && result !== "ok") fault = result === "not_authenticated" ? "CLI_NOT_AUTHENTICATED"
          : result === "not_installed" ? "CLI_NOT_INSTALLED" : "CLI_PROCESS_ERROR";
      }
    } catch {
      fault ??= "CLI_PROCESS_ERROR";
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
    }
    if (fault) {
      if (op === "invoke") return { ...base, op, ok: false, error: { code: fault } };
      if (fault === "CLI_CANCELLED") return { ...base, op, ok: false, error: { code: fault } };
      return { ...base, op, ok: true, reading: unavailable(quotaReason[fault]) };
    }
    let decoded: unknown;
    try { decoded = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))); }
    catch {
      return op === "invoke" ? { ...base, op, ok: false, error: { code: "CLI_OUTPUT_SCHEMA_INVALID", failedCheck: "json_parse" } }
        : { ...base, op, ok: true, reading: unavailable("parse_error") };
    }
    if (op === "readQuota") return { ...base, op, ok: true, reading: decodeQuota(decoded, started) };
    try {
      if (!closed(decoded, ["suggestion"], ["effectiveModel"]) ||
          ("effectiveModel" in decoded && !label(decoded.effectiveModel))) throw new Error("output_schema");
      const suggestion = decodeSuggestion(decoded.suggestion, request.prompt.maxChars);
      const resolution = request.model === undefined ? { modelResolution: "cli_default" as const, requestedModel: null }
        : { modelResolution: "explicit_static" as const, requestedModel: request.model };
      return { ...base, op, ok: true, ...resolution, suggestion, outputSource: "native_structured",
        ...(typeof decoded.effectiveModel === "string" ? { effectiveModel: decoded.effectiveModel } : {}) };
    } catch (err) {
      return { ...base, op, ok: false, error: { code: "CLI_OUTPUT_SCHEMA_INVALID",
        failedCheck: err instanceof Error && err.message === "max_length" ? "max_length" : "output_schema" } };
    }
  };
}

// A signed port must provide containment before launch. Its supervisor owns
// this invocation and its descendants until empty, including after pipe close.
interface AdmittedPort {
  vectors: Partial<Record<Request["op"], Vector>>;
  startOwned(launch: () => ChildProcessWithoutNullStreams): {
    empty: Promise<void>;
    terminateTree(graceMs: number): void;
  };
}

function nativeExecution(port: AdmittedPort): Execution {
  return { start(executable, argv, options, onData) {
    let settle!: (value: Awaited<Child["finished"]>) => void;
    const status = new Promise<Awaited<Child["finished"]>>(resolve => { settle = resolve; });
    let ioFailure = false;
    const tree = port.startOwned(() => {
      const child = spawn(executable, argv, {
        shell: false, windowsHide: true, env: options.env, stdio: "pipe",
      });
      child.once("error", (error: NodeJS.ErrnoException) =>
        settle(error.code === "ENOENT" ? "not_installed" : "process_error"));
      child.once("close", code => settle(code === 0 && !ioFailure ? "ok" : "process_error"));
      for (const stream of [child.stdin, child.stdout, child.stderr])
        stream.on("error", () => { ioFailure = true; });
      child.stdout.on("data", (chunk: Buffer) => onData("stdout", chunk));
      child.stderr.on("data", (chunk: Buffer) => onData("stderr", chunk));
      child.stdin.end(options.stdin);
      return child;
    });
    return {
      finished: Promise.all([status, tree.empty]).then(([result]) => result),
      terminateTree: () => tree.terminateTree(1000),
    };
  } };
}

export const fixtureAdapter = makeAdapter;

export async function dispatchNative(request: Request, entry: CatalogEntry, limits: Limits,
    signal: AbortSignal): Promise<Reply> {
  const port = privatePorts[request.cli];
  const vector = port?.vectors[request.op];
  if (!port || !vector) {
    const { cli, op, requestId } = request;
    return op === "invoke"
      ? { cli, op, requestId, ok: false, error: { code: "CLI_NATIVE_OUTPUT_UNSUPPORTED" } }
      : { cli, op, requestId, ok: true, reading: unavailable("native_quota_unsupported") };
  }
  return makeAdapter(() => vector, nativeExecution(port))(request, entry, limits, signal);
}
