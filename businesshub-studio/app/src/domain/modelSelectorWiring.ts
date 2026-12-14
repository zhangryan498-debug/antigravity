// A1r2 F2-S2: wires the F2-S1 selector state (./modelSelector) to the B2/B3
// API. One controller per signed-in (user, tenant) at session scope, shared by
// the cloud form (single + batch buttons) and the inline product editor, so a
// tab switch never drops a pending or unknown submission (CF-6). Only batch
// submissions lock, and only the cloud form shows that lock. No storage and no
// preference writes: the server commits the preference at acceptance.
import { CloudApiError, type AiModelsResponse } from "./cloudClient";
import {
  type CliSelection,
  contextKey,
  deriveSelectorView,
  enterContext,
  generationAccepted,
  generationRejected,
  generationSubmitted,
  initialSelectorState,
  loadFailed,
  loadSucceeded,
  lockBatch,
  openForm,
  reconcileCurrent,
  reloadCurrent,
  selectModel,
  type FailureOutcome,
  type GenerationModelField,
  type ModelContext,
  type ModelSelectorServerState,
  type SelectorEffect,
  type SelectorState,
  type SelectorView,
} from "./modelSelector";

/** Copy-1 (`d4-copy.md`, accepted round 3) generation-surface rows, verbatim. */
export const D4 = {
  "D4-02A": "使用租户默认",
  "D4-02B": "当前生效默认模型：{model}",
  "D4-03": "已选模型 {model} 不可用。请选择符合条件的模型；若当前默认模型可用，也可选择「使用租户默认」。",
  "D4-04": "生成请求受理后将记住本次模型选择（包括切回「使用租户默认」）；仅切换选项而不发起生成不会更改已保存的选择。",
  "D4-05": "唯一符合条件的模型：{model}；仍可重置为「使用租户默认」。",
  "D4-06A": "所选模型 {model} 不在当前租户、服务商与区域的已授权列表中；请从列表中改选可用模型后重试。",
  "D4-06B": "模型 {model} 当前不可用；请从列表中改选可用模型后重试。",
  "D4-07A": "缺少 AI 生成权限，当前用户无法执行 AI 生成；请联系租户管理员授权。",
  "D4-08": "已授权模型列表加载失败，请刷新或重新加载后重试。",
  "D4-09A": "当前服务商和区域没有符合条件的可用模型，已禁用生成。",
  "D4-09B": "因已记住的模型不可用，已禁用生成。请选择符合条件的模型以重新启用提交；若当前默认模型可用，也可选择「使用租户默认」。",
  "D4-09C": "当前有批量生成正在运行；选择器已锁定，已捕获的模型 {model} 在整个批量生成期间保持固定。",
  "D4-09D": "当前生效默认模型 {model} 不可用，按默认模型提交已暂停；请选择符合条件的模型，或待管理员更新默认模型后再试。",
  "D4-10": "命令行模式不提供模型选择器；模型由命令行环境所有者设置，任何指定模型的请求均会被拒绝。",
  "D4-11": "服务商 {provider} 拒绝了模型 {model} 的调用请求；请检查当前租户已配置的 API 凭据是否具备该服务商、区域与模型的调用权限（已保存的模型选择保持不变）。",
  "D4-12": "模型列表加载失败时仅可使用租户默认模型 {model} 提交；该生成请求受理后，将清除你在当前租户、服务商与区域下已记住的模型选择。",
} as const;

/**
 * Copy-1A addendum (`d4-copy-addendum-1a.md`, accepted) generation-surface rows,
 * verbatim. None takes `{model}` or `{provider}`.
 */
export const D4_ADDENDUM = {
  "D4-A-01": "服务商：",
  "D4-A-02": "重新加载模型列表",
  "D4-A-03": "模型",
  "D4-A-04": "正在加载模型列表…",
  "D4-A-05": "正在确认已保存的模型选择…",
  "D4-A-18": "当前租户配置的服务商与区域路由不受支持（仅保存 API 凭据无法启用该路由）；请由管理员改用受支持的服务商与区域后重试。",
  "D4-A-19": "当前租户的服务商或区域路由已变更；请重新加载最新模型列表并确认选择后重试。",
  "D4-A-20": "当前租户已配置的 API 凭据不可用；请由管理员检查并重新保存当前服务商与区域的 API 凭据后重试。",
} as const;

/** Copy-1 `{model}` fallback when server metadata has no label (CF-4). */
export const UNKNOWN_MODEL_LABEL = "（未识别）";

/**
 * `{model}` only ever comes from server-returned metadata, never caller input.
 * Single pass with a replacer function: `$` patterns or a `{provider}` inside a
 * label are inserted literally.
 */
export function fillModel(template: string, label: string | null | undefined, provider?: string): string {
  return template.replace(/\{model\}|\{provider\}/g, (token) =>
    token === "{model}" ? (label ? label : UNKNOWN_MODEL_LABEL) : (provider ?? ""),
  );
}

const PROVIDER_DISPLAY: Record<string, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  gemini: "Google Gemini",
  bailian: "Bailian",
};
export const providerDisplay = (provider: string): string => PROVIDER_DISPLAY[provider] ?? provider;

/** CF-1: the locked B2 read (`server/src/modules/ai/models.ts:36-45`) to the F2-S1 adapter type. */
export function toServerState(read: AiModelsResponse): ModelSelectorServerState {
  const remembered = read.rememberedModel;
  return {
    eligible: read.eligibleModels.map((m) => ({ id: m.modelId, label: m.displayName })),
    effectiveDefault: read.effectiveDefault
      ? { id: read.effectiveDefault.modelId, label: read.effectiveDefault.displayName, source: read.effectiveDefault.source }
      : null,
    rememberedModel: remembered && remembered.selectable && !read.rememberedUnavailable ? remembered.modelId : null,
    rememberedUnavailable:
      remembered && read.rememberedUnavailable
        ? { id: remembered.modelId, lastLabel: remembered.displayName, rememberedUnavailable: true }
        : null,
  };
}

/** W-1: the tuple comes from the read itself; the server owns provider and region. */
export const contextFromModels = (userId: string, tenantId: string, read: AiModelsResponse): ModelContext => ({
  userId,
  tenantId,
  provider: read.provider,
  region: read.region,
});

const FORBIDDEN_CODES = new Set(["PERMISSION_DENIED", "TENANT_ACCESS_DENIED", "MEMBERSHIP_REQUIRED"]);

/**
 * G-1: `409 LLM_ROUTE_UNSUPPORTED` on the read means a legacy server-managed
 * tenant (no A1 model context); the forms keep their pre-A1 behaviour.
 */
export function classifyModelsReadError(error: unknown): "legacy" | "forbidden" | "failed" {
  if (!(error instanceof CloudApiError)) return "failed";
  if (error.statusCode === 409 && error.code === "LLM_ROUTE_UNSUPPORTED") return "legacy";
  if (error.statusCode === 403) return "forbidden";
  return "failed";
}

/** Definite pre-acceptance refusals (B3 `app.ts`, `acceptance.ts`): nothing was committed. */
const REFUSED_CODES = new Set([
  ...FORBIDDEN_CODES,
  "CSRF_ORIGIN_MISMATCH",
  "LLM_MODEL_NOT_ALLOWED",
  "LLM_MODEL_UNAVAILABLE",
  "LLM_ROUTE_UNSUPPORTED",
  "LLM_ROUTE_CHANGED",
  "VALIDATION_FAILED",
  "LLM_CREDENTIAL_UNAVAILABLE",
  "AI_CIRCUIT_OPEN",
  "BUDGET_EXCEEDED",
]);

export type FormKind = "single" | "batch" | "inline";
export type SubmitFailure = { outcome: FailureOutcome; reconcileNow: boolean };

/**
 * CF-6. A server JSON error envelope means the handler has settled, so an
 * "unknown" outcome may be reconciled at once. Without one (network drop,
 * abort, proxy 502/504) the server may still be working: no reconcile now.
 */
export function classifySubmitError(error: unknown, kind: FormKind): SubmitFailure {
  if (!(error instanceof CloudApiError) || error.statusCode === 0 || error.code.startsWith("HTTP_")) {
    return { outcome: "unknown", reconcileNow: false };
  }
  if (REFUSED_CODES.has(error.code)) return { outcome: "refused", reconcileNow: false };
  // Single: the request budget is reserved before acceptance. Batch: a later
  // item can hit it after the first item committed the preference.
  if (error.code === "PROVIDER_RATE_LIMITED" && kind !== "batch") return { outcome: "refused", reconcileNow: false };
  return { outcome: "unknown", reconcileNow: true };
}

export const isUpstreamDenial = (error: CloudApiError): boolean =>
  error.code === "PROVIDER_HTTP_ERROR" && /\bHTTP\s*(?:401|403)\b/.test(error.message);

/** Copy-1A rows for the route and credential refusals (D4-A-18..20), else null. */
export function describeRouteOrCredentialError(error: CloudApiError): string | null {
  if (error.code === "LLM_ROUTE_UNSUPPORTED") return D4_ADDENDUM["D4-A-18"];
  if (error.code === "LLM_ROUTE_CHANGED") return D4_ADDENDUM["D4-A-19"];
  if (error.code === "LLM_CREDENTIAL_UNAVAILABLE") return D4_ADDENDUM["D4-A-20"];
  return null;
}

/**
 * W1-S1-F07: submit-surface rows for server codes outside Copy-1 / Copy-1A.
 * Never echo the server message or credential details.
 */
export const SUBMIT_ERROR_COPY = {
  AI_CIRCUIT_OPEN: "当前租户已开启 AI 成本熔断开关，已暂停 AI 生成；请由管理员关闭熔断开关后重试。",
  BUDGET_EXCEEDED: "当前租户今日 AI 生成预算已达上限；请明日再试，或由管理员调整每日预算后重试。",
  LLM_CREDENTIAL_KEY_INVALID: "服务端 API 凭据加密配置无效，无法执行本次生成；请由管理员检查服务端加密配置后重试。",
  LLM_CREDENTIAL_KEY_UNAVAILABLE: "服务端 API 凭据加密配置当前不可用，无法执行本次生成；请稍后重试，若持续失败请联系管理员。",
  PROVIDER_NOT_CONFIGURED: "当前 AI 服务商尚未完成可用配置，无法执行本次生成；请由管理员检查服务商、区域与 API 凭据配置后重试。",
  PROVIDER_HTTP_ERROR: "服务商 {provider} 暂时无法处理模型 {model} 的请求，请稍后重试。",
  PROVIDER_IDENTITY_INVALID: "服务商 {provider} 返回的响应未通过校验，本次生成未完成；请稍后重试。",
  PROVIDER_TIMEOUT: "服务商 {provider} 响应超时，本次生成未完成；请稍后重试。",
  PROVIDER_BODY_TOO_LARGE: "本次生成请求或返回内容超出服务端大小上限；请精简输入内容后重试，若持续失败请联系管理员。",
  PROVIDER_RATE_LIMITED: "当前租户的 AI 生成请求已触发服务端频率限制；请稍后重试。",
} as const;

const isSubmitErrorCopyCode = (code: string): code is keyof typeof SUBMIT_ERROR_COPY =>
  Object.prototype.hasOwnProperty.call(SUBMIT_ERROR_COPY, code);

/** Copy-1 / Copy-1A text for a failed submission, or null to keep the existing message. */
export function describeSubmitError(
  error: unknown,
  facts: { modelLabel: string | undefined; provider: string },
): string | null {
  if (!(error instanceof CloudApiError)) return null;
  if (error.statusCode === 403 && FORBIDDEN_CODES.has(error.code)) return D4["D4-07A"];
  if (error.code === "LLM_MODEL_NOT_ALLOWED") return fillModel(D4["D4-06A"], facts.modelLabel);
  if (error.code === "LLM_MODEL_UNAVAILABLE") return fillModel(D4["D4-06B"], facts.modelLabel);
  const routeOrCredential = describeRouteOrCredentialError(error);
  if (routeOrCredential !== null) return routeOrCredential;
  if (isUpstreamDenial(error)) return fillModel(D4["D4-11"], facts.modelLabel, providerDisplay(facts.provider));
  if (isSubmitErrorCopyCode(error.code)) {
    return fillModel(SUBMIT_ERROR_COPY[error.code], facts.modelLabel, providerDisplay(facts.provider));
  }
  return null;
}

export type WiringMode = "probing" | "legacy" | "forbidden" | "failed" | "a1" | "cli";
export type WiringSnapshot = {
  mode: WiringMode;
  cliBatchLocked?: boolean;
  /** Cloud form view: shows the batch lock (D4-09C). */
  view: SelectorView;
  /** Inline editor view: never locked by a running batch. */
  inlineView: SelectorView;
  provider: string | null;
};
export type ModelsLoader = () => Promise<AiModelsResponse>;
export type SubmitResult<T> =
  | { status: "ok"; value: T }
  | { status: "blocked" }
  | { status: "error"; error: unknown; message: string | null };
export type SubmitSend<T> = (model: GenerationModelField, provider: string | null) => Promise<T>;

/** The view a form shows: only the cloud form (single + batch) carries the lock. */
export const viewFor = (snapshot: WiringSnapshot, kind: FormKind): SelectorView =>
  kind === "inline" ? snapshot.inlineView : snapshot.view;

/** Whether the form's submit control may send (legacy and CLI keep their old path). */
export function canSubmitFor(snapshot: WiringSnapshot, kind: FormKind): boolean {
  if (snapshot.mode === "cli") return kind === "inline" || !snapshot.cliBatchLocked;
  if (snapshot.mode === "legacy") return true;
  if (snapshot.mode !== "a1") return false;
  return viewFor(snapshot, kind).canSubmit;
}

/** Returns the value, null when blocked (zero requests sent), or throws. */
export function submitValue<T>(result: SubmitResult<T>): T | null {
  if (result.status === "ok") return result.value;
  if (result.status === "blocked") return null;
  if (result.message !== null) throw new Error(result.message);
  throw result.error;
}

const withoutLocks = (state: SelectorState): SelectorState => ({ ...state, lockedBatches: {} });
/** The disabled loading view of the first probe: no options, nothing submittable. */
const PROBING_VIEW: SelectorView = deriveSelectorView(initialSelectorState("cloud"));
type Step = ReturnType<typeof enterContext>;

export class GenerationModelController {
  private state: SelectorState;
  private mode: WiringMode;
  private identity: string | null = null;
  /** Bumped on every identity change; a reply for an older identity never touches state. */
  private identitySeq = 0;
  private loader: ModelsLoader | null = null;
  private probeSeq = 0;
  private probing: Promise<void> | null = null;
  private readonly contexts = new Map<string, ModelContext>();
  private lastContext: ModelContext | null = null;
  private nextSubmissionId = 1;
  /**
   * CF-6: unknown outcomes whose server processing has settled (a JSON error
   * reply), per tuple key: submissionId -> settle order. Any read issued after
   * a settlement may reconcile it, so the next read that wins covers it even
   * when the first reconciliation read was superseded or failed. Unsettled
   * unknown outcomes are never recorded here.
   */
  private readonly settledUnknown = new Map<string, Map<number, number>>();
  private settleClock = 0;
  /**
   * Per tuple key: the settle-clock tick of the latest accepted generation. A
   * read started before that tick may carry the pre-commit choice.
   */
  private readonly acceptedAt = new Map<string, number>();
  private readonly listeners = new Set<() => void>();
  private cliBatch: symbol | null = null;
  private snapshot: WiringSnapshot;

  constructor(private readonly options: { cli?: boolean } = {}) {
    this.state = initialSelectorState(options.cli ? "cli" : "cloud");
    this.mode = options.cli ? "cli" : "legacy";
    this.snapshot = this.compute();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getSnapshot = (): WiringSnapshot => this.snapshot;

  get identityKey(): string | null {
    return this.identity;
  }

  get isCli(): boolean {
    return Boolean(this.options.cli);
  }

  private compute(): WiringSnapshot {
    // A same-identity re-probe keeps the in-memory state (CF-6) but shows the
    // first-probe loading view on both surfaces until the read lands, so no
    // option looks actionable while select() ignores picks.
    if (this.mode === "probing") return { mode: "probing", view: PROBING_VIEW, inlineView: PROBING_VIEW, provider: null };
    const context = this.currentContext();
    return {
      mode: this.mode,
      ...(this.cliBatch && { cliBatchLocked: true }),
      view: deriveSelectorView(this.state),
      inlineView: deriveSelectorView(withoutLocks(this.state)),
      provider: this.mode === "a1" && context ? context.provider : null,
    };
  }

  private emit(): void {
    this.snapshot = this.compute();
    for (const listener of this.listeners) listener();
  }

  private currentContext(): ModelContext | null {
    return this.state.current ? (this.contexts.get(this.state.current) ?? null) : null;
  }

  /** Signed-in user and tenant (W-1 probe key). A switch or sign-out discards all older state and replies. */
  readonly setIdentity = (identity: { userId: string; tenantId: string } | null, loader: ModelsLoader | null): void => {
    this.loader = loader;
    if (this.options.cli) return;
    const next = identity ? JSON.stringify([identity.userId, identity.tenantId]) : null;
    if (next === this.identity) return;
    this.identity = next;
    this.identitySeq += 1;
    this.resetTo(next ? "probing" : "legacy");
  };

  /** Identity switch or sign-out only: every record of the previous identity is dropped. */
  private resetTo(mode: WiringMode): void {
    this.cliBatch = null;
    this.lastContext = null;
    this.contexts.clear();
    this.settledUnknown.clear();
    this.acceptedAt.clear();
    this.state = initialSelectorState(mode === "cli" ? "cli" : "cloud");
    this.mode = mode;
    this.probeSeq += 1;
    const seq = this.probeSeq;
    this.probing = mode === "probing" && this.loader ? this.probe(seq, this.loader) : null;
    this.emit();
  }

  /**
   * Same identity after a failed or forbidden read: probe again, keeping pending
   * submissions, unknown outcomes, batch locks and the settled/accepted records
   * (CF-6). Nothing is submittable until the probe lands.
   */
  private reprobe(): void {
    if (!this.identity || !this.loader) return;
    if (this.mode === "cli") this.state = initialSelectorState("cloud");
    this.mode = "probing";
    this.probeSeq += 1;
    this.probing = this.probe(this.probeSeq, this.loader);
    this.emit();
  }

  private recordSettled(key: string, submissionId: number): void {
    const settled = this.settledUnknown.get(key) ?? new Map<number, number>();
    this.settleClock += 1;
    settled.set(submissionId, this.settleClock);
    this.settledUnknown.set(key, settled);
  }

  /**
   * Settled unknown outcomes still open on `key` in `state`, settled no later
   * than `settledBy`. Outcomes a read already cleared are forgotten.
   */
  private settledIds(key: string, state: SelectorState = this.state, settledBy = Number.POSITIVE_INFINITY): number[] {
    const settled = this.settledUnknown.get(key);
    if (!settled) return [];
    const open = new Set((state.entries[key]?.unknown ?? []).map((u) => u.id));
    const ids: number[] = [];
    for (const [id, at] of settled) {
      if (!open.has(id)) settled.delete(id);
      else if (at <= settledBy) ids.push(id);
    }
    if (settled.size === 0) this.settledUnknown.delete(key);
    return ids;
  }

  /** A read issued now starts after every recorded settlement, so it also reconciles them (one GET). */
  private withSettled(step: Step, context: ModelContext, extra: number[] = []): Step {
    const ids = this.settledIds(contextKey(context), step.state);
    return ids.length > 0 ? reconcileCurrent(step.state, context, [...ids, ...extra]) : step;
  }

  private async probe(seq: number, loader: ModelsLoader): Promise<void> {
    const started = this.settleClock;
    try {
      const read = await loader();
      if (seq !== this.probeSeq) return;
      this.applyFresh(read, started);
    } catch (error) {
      if (seq !== this.probeSeq) return;
      this.applyProbeError(error);
    }
    this.emit();
  }

  /**
   * Enter the tuple the read names and apply that same read to its load token.
   * The read started after every settlement up to `startedSettleSeq`, so it
   * also clears those unknown outcomes on this tuple; one settled after it
   * started gets its own reconciliation read at once.
   */
  private applyFresh(read: AiModelsResponse, startedSettleSeq: number): void {
    // Only an explicit mode from the models read can switch a cloud controller.
    if ("mode" in read && read.mode === "cli") {
      this.resetTo("cli");
      return;
    }
    const [userId, tenantId] = JSON.parse(this.identity ?? "[]") as [string, string];
    const context = contextFromModels(userId, tenantId, read);
    const key = contextKey(context);
    this.contexts.set(key, context);
    this.lastContext = context;
    let step = enterContext(this.state, context);
    const covered = this.settledIds(key, step.state, startedSettleSeq);
    if (covered.length > 0) step = reconcileCurrent(step.state, context, covered);
    const token = step.effects[0]?.token;
    this.state = token ? loadSucceeded(step.state, token, toServerState(read)) : step.state;
    this.mode = "a1";
    if ((this.acceptedAt.get(key) ?? 0) > startedSettleSeq) {
      // A generation on this tuple was accepted after the read started, so the read may
      // predate that commit: reread once (loading, not submittable) before trusting it.
      const refresh = this.withSettled(enterContext(this.state, context), context);
      this.state = refresh.state;
      this.runEffects(refresh.effects);
      return;
    }
    const later = this.settledIds(key);
    if (later.length > 0) {
      const reconcile = reconcileCurrent(this.state, context, later);
      this.state = reconcile.state;
      this.runEffects(reconcile.effects);
    }
  }

  private applyProbeError(error: unknown): void {
    const kind = classifyModelsReadError(error);
    if (kind !== "failed") {
      // Authorisation unconfirmed: a later transient failure must not fall back to a cached default.
      if (kind === "forbidden") this.lastContext = null;
      this.mode = kind;
      return;
    }
    const context = this.lastContext;
    if (!context) {
      this.mode = "failed";
      return;
    }
    const step = enterContext(this.state, context);
    const token = step.effects[0]?.token;
    this.state = token ? loadFailed(step.state, token) : step.state;
    this.mode = "a1";
  }

  private runEffects(effects: SelectorEffect[]): void {
    const loader = this.loader;
    const seq = this.probeSeq;
    if (!loader) return;
    for (const effect of effects) {
      // Only the latest read of the active context may touch the shared state:
      // a superseded read, or one for a context already left, is discarded
      // whether it succeeds or fails (a late 403 never disables a newer context).
      const isCurrentLatest = () =>
        seq === this.probeSeq &&
        this.mode === "a1" &&
        this.state.current === effect.token.key &&
        this.state.latestLoad[effect.token.key] === effect.token.seq;
      const started = this.settleClock;
      loader().then(
        (read) => {
          if (!isCurrentLatest()) return;
          if (("mode" in read && read.mode === "cli") || read.provider !== effect.context.provider || read.region !== effect.context.region) {
            // The server moved this tenant to another tuple: a context switch.
            this.applyFresh(read, started);
          } else {
            this.state = loadSucceeded(this.state, effect.token, toServerState(read));
          }
          this.emit();
        },
        (error: unknown) => {
          if (!isCurrentLatest()) return;
          // `ai:generate` revoked: block outright; a cached default must not stay submittable.
          if (classifyModelsReadError(error) === "forbidden") {
            this.mode = "forbidden";
            this.lastContext = null;
          } else {
            this.state = loadFailed(this.state, effect.token);
          }
          this.emit();
        },
      );
    }
  }

  /**
   * Reread (clears only server-settled unknown outcomes, never an unsettled
   * one); after a failed or forbidden read, re-probes keeping in-flight state.
   */
  readonly reload = (): void => {
    if (this.mode === "failed" || this.mode === "forbidden" || (this.mode === "cli" && !this.options.cli)) {
      this.reprobe();
      return;
    }
    const context = this.currentContext();
    if (this.mode !== "a1" || !context) return;
    const settled = this.settledIds(contextKey(context));
    const step = reloadCurrent(this.state, context, settled.length > 0 ? { reconcile: settled } : undefined);
    this.state = step.state;
    this.emit();
    this.runEffects(step.effects);
  };

  /** The inline editor is never locked by a running batch: its pick bypasses the lock and keeps it. */
  readonly select = (value: string, kind: FormKind = "single"): void => {
    if (this.mode !== "a1") return;
    if (kind === "inline") {
      const next = selectModel(withoutLocks(this.state), value);
      this.state = { ...next, lockedBatches: this.state.lockedBatches };
    } else {
      this.state = selectModel(this.state, value);
    }
    this.emit();
  };

  /**
   * A form genuinely (re)opens: the unsubmitted pick is dropped and the saved
   * choice is reread from the server (read-only). Until that read lands the
   * entry is loading, so a stale preset cannot be submitted; pending, unknown
   * outcomes and batch locks carry over. During the first probe this is a
   * no-op (one GET on the first open after sign-in).
   */
  readonly reopen = (): void => {
    if (this.options.cli || this.mode === "legacy" || this.mode === "probing") return;
    if (this.mode === "failed" || this.mode === "forbidden" || this.mode === "cli") {
      this.reprobe();
      return;
    }
    const context = this.currentContext();
    if (this.mode !== "a1" || !context) return;
    const step = this.withSettled(enterContext(this.state, context), context);
    this.state = step.state;
    this.emit();
    this.runEffects(step.effects);
  };

  readonly submit = async <T>(
    send: SubmitSend<T>,
    kind: FormKind = "single",
    covered?: {
      snapshot: WiringSnapshot;
      selection: CliSelection;
      run: (choice: ReturnType<CliSelection["getSnapshot"]>) => Promise<T>;
    },
  ): Promise<SubmitResult<T>> => {
    const idSeq = this.identitySeq;
    if (this.mode === "probing" && this.probing) await this.probing;
    // Signed out or switched while the probe ran: the caller's session is stale.
    if (idSeq !== this.identitySeq) return { status: "blocked" };
    if (covered) {
      const { snapshot, selection, run } = covered;
      if (this.mode !== "cli" || snapshot !== this.snapshot || !canSubmitFor(snapshot, kind))
        return { status: "blocked" };
      const choice = selection.getSnapshot();
      selection.reset();
      const lock = kind === "batch" ? Symbol() : null;
      if (lock) {
        this.cliBatch = lock;
        this.emit();
      }
      try {
        const value = await run(choice);
        if (idSeq !== this.identitySeq || this.mode !== "cli") return { status: "blocked" };
        return { status: "ok", value };
      } catch (error) {
        return { status: "error", error, message: null };
      } finally {
        if (lock && this.cliBatch === lock) {
          this.cliBatch = null;
          this.emit();
        }
      }
    }
    if (this.mode === "legacy" || this.mode === "cli") {
      const mode = this.mode;
      try {
        return { status: "ok", value: await send({}, null) };
      } catch (error) {
        // Legacy tenants still get the Copy-1A route/credential rows (D4-A-18..20); CLI keeps null.
        const message = mode === "legacy" && error instanceof CloudApiError ? describeRouteOrCredentialError(error) : null;
        return { status: "error", error, message };
      }
    }
    const view = deriveSelectorView(kind === "inline" ? withoutLocks(this.state) : this.state);
    const key = this.state.current;
    const context = this.currentContext();
    if (this.mode !== "a1" || !view.canSubmit || view.request === null || key === null || context === null || this.identity === null) {
      return { status: "blocked" };
    }
    const request = view.request;
    const revision = view.formRevision;
    const submissionId = this.nextSubmissionId++;
    const batch = kind === "batch";
    // CF-6: registered before any reply can arrive.
    this.state = generationSubmitted(this.state, key, submissionId);
    const captured = request.model ?? view.effectiveDefault?.id ?? null;
    if (batch && captured !== null) this.state = lockBatch(this.state, captured, key);
    this.emit();
    try {
      const value = await send(request, context.provider);
      // Signed out or switched while this request was in flight: the new identity owns the state.
      if (idSeq !== this.identitySeq) return { status: "ok", value };
      this.settleClock += 1;
      this.acceptedAt.set(key, this.settleClock);
      const accepted = generationAccepted(this.state, key, request, revision, submissionId);
      // The one post-acceptance reread also reconciles earlier settled unknown outcomes on this tuple.
      const step = accepted.effects.length > 0 ? this.withSettled(accepted, context, [submissionId]) : accepted;
      this.state = step.state;
      this.runEffects(step.effects);
      return { status: "ok", value };
    } catch (error) {
      if (idSeq !== this.identitySeq) return { status: "error", error, message: null };
      const failure = classifySubmitError(error, kind);
      this.state = generationRejected(this.state, key, failure.outcome, submissionId);
      if (failure.outcome === "unknown" && failure.reconcileNow) {
        // Server processing has settled: remembered, so whichever read wins next reconciles it.
        this.recordSettled(key, submissionId);
        const step = reconcileCurrent(this.state, context, this.settledIds(key));
        this.state = step.state;
        this.runEffects(step.effects);
      }
      const entry = this.state.entries[key];
      const modelId = request.model ?? entry?.server?.effectiveDefault?.id;
      const modelLabel = modelId === undefined ? undefined : entry?.labels[modelId];
      return { status: "error", error, message: describeSubmitError(error, { modelLabel, provider: context.provider }) };
    } finally {
      if (batch && idSeq === this.identitySeq) this.state = lockBatch(this.state, null, key);
      this.emit();
    }
  };
}

let sessionController: GenerationModelController | null = null;

/** The session-scoped store: one controller for every generation form in this tab. */
export function sessionModelController(): GenerationModelController {
  sessionController ??= new GenerationModelController();
  return sessionController;
}

/** Test helper: forget the session-scoped store. */
export function resetSessionModelController(): void {
  sessionController = null;
}
