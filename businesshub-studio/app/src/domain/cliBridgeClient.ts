/// <reference lib="es2022" />
import {
  BRIDGE_PROTOCOL_VERSION,
  SESSION_CONTEXT_HEADER,
  BRIDGE_TOKEN_HEADER,
  encodeSessionContext,
  validHealthResponse,
  validPairSuccess,
  validRequest,
  validReply,
  validSessionContext,
  sameSessionContext,
  closed,
  failureHttpStatus,
  ingressFailure,
  parseLimits,
  type Invoke,
  type Request,
  type ReadQuota,
  type PairSessionContext,
  type SessionContext,
  type PairSuccess,
  type Generated,
  type QuotaReply,
  type LocalFailure,
  type InvokeFailure,
  type Limits,
  type WireContext,
  type ContextRoute,
  type AiGeneratePermissionList,
} from "../../../local-worker/cliContract";
import {
  cliCatalog,
  type CatalogEntry,
} from "../../../local-worker/cliCatalog";
import type { CloudSession, SuggestionTarget } from "./cloudClient";
import { resolveSiteId } from "./model";
import { cliSelectionError } from "./modelSelector";
import { quotaAllowed } from "./cliQuota";

export type LiveSession = {
  sessionEpoch: string;
  session: Pick<CloudSession, "role" | "permissions" | "siteRoles"> & {
    user: { id: string };
    tenant: { id: string };
  };
  activeSiteId?: string;
  activeMode: string;
  localAccountId?: string;
  // Must check membership and current selection in the live workspace.
  owns: (target: SuggestionTarget) => boolean;
};
export type BridgeError = {
  ok: false;
  error: LocalFailure | InvokeFailure;
  status?: number;
  delivery?: "unsent" | "unknown";
};
type ResponseData = { status: number; body: unknown };
type Call = {
  path: ContextRoute | "/health" | "/catalog";
  headers: Record<string, string>;
  body?: string;
  signal: AbortSignal;
};
export type Exchange = (call: Call) => Promise<ResponseData>;
type Options =
  | {
      host?: "127.0.0.1" | "::1";
      port?: number;
      exchange?: never;
      catalog?: never;
      now?: never;
    }
  | {
      exchange: Exchange;
      catalog?: readonly CatalogEntry[];
      now?: () => number;
      host?: never;
      port?: never;
    };
type ResetReason = "expired" | "cleared" | "denied";
type Binding = PairSuccess & {
  frozenSnapshot: SessionContext;
  limits: Limits;
  seen: Set<string>;
};
const fail = (error: BridgeError["error"], status?: number): BridgeError => ({
  ok: false,
  error,
  ...(status ? { status } : {}),
  ...(["CLI_TIMEOUT", "CLI_CANCELLED"].includes(error.code)
    ? { delivery: "unknown" as const }
    : {}),
});
const unavailable = (delivery: "unsent" | "unknown" = "unsent") =>
  fail({ code: "BRIDGE_UNAVAILABLE", delivery });
const denied = () => fail({ code: "ACCESS_DENIED" });
const healthDenied = (): BridgeError => ({ ...fail({ code: "ACCESS_DENIED" }, 403), delivery: "unsent" });
const invalid = () => fail({ code: "INVALID_REQUEST" });
const oversized = () => fail({ code: "BRIDGE_BODY_TOO_LARGE" });
const size = (body: string) => new TextEncoder().encode(body).length;
function ingress({ status, body }: ResponseData) {
  const code = ingressFailure[status as keyof typeof ingressFailure];
  if (
    code &&
    closed(body, ["ok", "error"]) &&
    body.ok === false &&
    closed(body.error, ["code"]) &&
    body.error.code === code
  )
    return fail({ code }, status);
  return unavailable("unknown");
}
function http(host = "127.0.0.1", port = 4181): Exchange {
  if (
    !["127.0.0.1", "::1"].includes(host) ||
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    [4173, 4180].includes(port)
  )
    throw Error("INVALID_REQUEST");
  const root = "http://" + (host === "::1" ? "[::1]" : host) + ":" + port;
  return async ({ path, body, headers, signal }) => {
    const response = await fetch(root + path, {
      method: body === undefined ? "GET" : "POST",
      headers,
      body,
      signal,
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
    });
    return {
      status: response.status,
      body: await response.json().catch(() => null),
    };
  };
}
function project(live: LiveSession | null): PairSessionContext | null {
  if (!live || live.activeMode !== "cli") return null;
  const { sessionEpoch, session, activeSiteId } = live;
  const grant = session.siteRoles?.find((g) => g.siteId === activeSiteId);
  const ai = (permissions: string[]): AiGeneratePermissionList =>
    permissions.includes("ai:generate")
      ? Object.freeze(["ai:generate"] as const)
      : Object.freeze([] as const);
  const ctx: PairSessionContext = {
    sessionEpoch,
    userId: session.user.id,
    tenantId: session.tenant.id,
    workspaceRole: session.role,
    permissions: ai(session.permissions),
    activeMode: "cli",
    ...(activeSiteId === undefined
      ? {}
      : {
          activeSiteId,
          sitePermissions: ai(grant?.permissions ?? []),
          ...(grant?.role ? { siteRole: grant.role } : {}),
        }),
  };
  return validSessionContext(ctx, "/pair") ? Object.freeze(ctx) : null;
}
function owned(live: LiveSession | null, target: SuggestionTarget) {
  if (!live) return false;
  if (target.kind === "product") return live.owns(target);
  if (
    target.siteId !== undefined &&
    (typeof target.siteId !== "string" || !target.siteId.trim())
  )
    return false;
  const siteId =
    target.siteId === undefined ? resolveSiteId(undefined) : target.siteId;
  return siteId === live.activeSiteId && live.owns({ ...target, siteId });
}
function allowed(
  b: Binding,
  live: LiveSession | null,
  r: Request,
  siteId?: string,
) {
  const ctx = b.frozenSnapshot;
  if (r.op === "readQuota") return quotaAllowed(ctx, b.holder);
  const t = r.prompt.target;
  return t.kind === "product"
    ? siteId === undefined && !!ctx.permissions.length && owned(live, t)
    : !!(ctx.permissions.length || ctx.sitePermissions?.length) &&
        owned(live, { ...t, siteId });
}

export function createBridge(
  current: () => LiveSession | null,
  options: Options = {},
) {
  const exchange = options.exchange ?? http(options.host, options.port);
  const entries = options.exchange
    ? (options.catalog ?? cliCatalog)
    : cliCatalog;
  const now = options.now ?? Date.now;
  let bound: Binding | undefined;
  let pending: PairSessionContext | null = null;
  let pendingAccount: string | undefined;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const calls = new Set<AbortController>();
  const resets = new Set<(reason: ResetReason) => void>();
  async function send(call: Call): Promise<ResponseData> {
    try {
      return await exchange(call);
    } catch {
      return { status: 0, body: null };
    }
  }
  function post(
    path: ContextRoute,
    context: WireContext,
    body: string,
    signal: AbortSignal,
    token?: string,
  ) {
    return send({
      path,
      body,
      signal,
      headers: {
        "Content-Type": "application/json",
        [SESSION_CONTEXT_HEADER]: encodeSessionContext(context),
        ...(token ? { [BRIDGE_TOKEN_HEADER]: token } : {}),
      },
    });
  }
  async function revoke(b: Binding) {
    const { status, body } = await post(
      "/pair/revoke",
      b.frozenSnapshot,
      "{}",
      new AbortController().signal,
      b.token,
    );
    return status === 200 && closed(body, ["ok"]) && body.ok === true ? true : status;
  }
  function clear(notify = true, reason: ResetReason = "cleared") {
    const old = bound;
    const turn = ++generation;
    pending = null;
    pendingAccount = undefined;
    bound = undefined;
    clearTimeout(timer);
    for (const call of calls) call.abort();
    calls.clear();
    old?.seen.clear();
    const ack = old && notify ? revoke(old) : Promise.resolve(false);
    for (const reset of resets) reset(reason);
    return ack.then(result => ({
      acknowledged: result === true && turn === generation,
      ...(turn === generation && (result === 401 || result === 403) ? { status: result } : {}),
    }));
  }
  function invalidation() {
    const live = current();
    const snapshot = bound?.frozenSnapshot ?? pending;
    if (!snapshot) return;
    const next = project(live);
    if (bound && now() >= Date.parse(bound.expiresAt)) {
      return "expired";
    }
    if (
      (pending && pendingAccount !== live?.localAccountId) ||
      !next ||
      !sameSessionContext(
        snapshot,
        bound
          ? {
              ...next,
              localAccountId: live?.localAccountId ?? bound.localAccountId,
            }
          : next,
      )
    )
      return "cleared";
  }
  // Call synchronously from every session, account, permission or mode change.
  function sync() {
    const reason = invalidation();
    if (reason) void clear(reason !== "expired", reason);
  }
  function state() {
    sync();
    return pairedState();
  }
  // Rendering may hide invalid readings, but must never initiate network work.
  function peek() {
    return invalidation() ? null : pairedState();
  }
  function pairedState() {
    if (!bound) return null;
    const { holder, limits, frozenSnapshot } = bound;
    return {
      holder,
      limits,
      visible: quotaAllowed(frozenSnapshot, holder),
      generation,
    };
  }
  async function health(signal = new AbortController().signal) {
    const turn = generation;
    const { status, body } = await send({
      path: "/health",
      headers: {},
      signal,
    });
    if (turn !== generation || signal.aborted) return null;
    if (status === 403) return "denied" as const;
    if (
      status !== 200 ||
      !validHealthResponse(body) ||
      body.protocolVersion !== BRIDGE_PROTOCOL_VERSION ||
      body.hostFamily !== (options.host === "::1" ? "ipv6" : "ipv4")
    ) {
      void clear(false);
      return null;
    }
    return parseLimits(body.limits);
  }
  async function catalog() {
    const turn = generation;
    const limits = await health();
    if (!limits || limits === "denied") return null;
    const { status, body } = await send({
      path: "/catalog",
      headers: {},
      signal: new AbortController().signal,
    });
    return generation === turn &&
      status === 200 &&
      closed(body, ["ok", "entries"]) &&
      body.ok === true &&
      JSON.stringify(body.entries) === JSON.stringify(entries)
      ? entries
      : null;
  }
  async function pair(form: { value: string }, target?: SuggestionTarget) {
    const bootstrapCode = form.value;
    form.value = "";
    sync();
    if (bound || pending) return denied();
    const ctx = project(current());
    if (!ctx || (target && !owned(current(), target))) return denied();
    if (typeof bootstrapCode !== "string") return invalid();
    pending = ctx;
    pendingAccount = current()?.localAccountId;
    const turn = ++generation;
    try {
      const limits = await health();
      sync();
      if (!limits || turn !== generation) return unavailable();
      if (limits === "denied") return healthDenied();
      if (target && !owned(current(), target)) return denied();
      const payload = JSON.stringify({ bootstrapCode });
      if (size(payload) > limits.maxRequestBodyBytes) return oversized();
      // Keep listening for a late token so a discarded pairing can be revoked.
      const reply = await post(
        "/pair",
        ctx,
        payload,
        new AbortController().signal,
      );
      const data = reply.body;
      if (reply.status !== 200) return ingress(reply);
      if (!validPairSuccess(data)) return unavailable("unknown");
      const frozenSnapshot = Object.freeze({
        ...ctx,
        localAccountId: data.localAccountId,
      });
      const candidate: Binding = {
        ...data,
        frozenSnapshot,
        limits,
        seen: new Set(),
      };
      sync();
      const live = current();
      const ttl = Date.parse(data.expiresAt) - now();
      if (
        turn !== generation ||
        data.bindingEpoch !== ctx.sessionEpoch ||
        ttl <= 0 ||
        ttl > limits.pairingTokenTtlMs ||
        (live?.localAccountId !== undefined &&
          live.localAccountId !== data.localAccountId) ||
        (target && !owned(live, target))
      ) {
        void revoke(candidate);
        return denied();
      }
      bound = candidate;
      timer = setTimeout(sync, ttl);
      return { ok: true } as const;
    } finally {
      if (turn === generation) {
        pending = null;
        pendingAccount = undefined;
      }
    }
  }

  async function operate(
    input: Request,
    op: Request["op"],
    signal?: AbortSignal,
    siteId?: string,
  ): Promise<Generated | QuotaReply | BridgeError> {
    sync();
    const b = bound;
    if (!b || signal?.aborted) return unavailable();
    let body: string;
    try {
      body = JSON.stringify(input);
    } catch {
      return invalid();
    }
    if (!body) return invalid();
    if (size(body) > b.limits.maxRequestBodyBytes) return oversized();
    if (!input || input.op !== op) return invalid();
    if (!validRequest(input, b.limits)) {
      // Isolate B3 membership only after checking every other field, including controls.
      const raw: unknown = input;
      if (
        closed(
          raw,
          ["cli", "op", "requestId"],
          ["trigger", "prompt", "model", "reasoningEffort"],
        ) &&
        typeof raw.cli === "string" &&
        !Array.from(raw.cli).some(
          (c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127,
        ) &&
        validRequest({ ...raw, cli: "codex" }, b.limits)
      )
        return fail({ code: "CLI_UNSUPPORTED" });
      return invalid();
    }
    const r: Request = JSON.parse(body);
    if (!allowed(b, current(), r, siteId)) return denied();
    if (b.seen.has(r.requestId)) return invalid();
    b.seen.add(r.requestId);
    const entry = entries.find((e) => e.cli === r.cli);
    if (!entry) return fail({ code: "CLI_UNSUPPORTED" });
    if (r.op === "invoke") {
      if (!entry.nativeInvokeSupported)
        return fail({ code: "CLI_NATIVE_OUTPUT_UNSUPPORTED" });
      const code = cliSelectionError(entry, r);
      if (code) return fail({ code });
    }
    const controller = new AbortController();
    const abort = () => controller.abort();
    calls.add(controller);
    signal?.addEventListener("abort", abort);
    let dispatched = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const cancelled = new Promise<null>((resolve) =>
      controller.signal.addEventListener("abort", () => resolve(null), {
        once: true,
      }),
    );
    try {
      timeout = setTimeout(abort, 5000);
      const limits = await Promise.race([health(controller.signal), cancelled]);
      clearTimeout(timeout);
      sync();
      if (!limits || controller.signal.aborted || bound !== b)
        return unavailable();
      if (limits === "denied") return healthDenied();
      if (JSON.stringify(limits) !== JSON.stringify(b.limits)) {
        void clear();
        return unavailable();
      }
      if (!allowed(b, current(), r, siteId)) return denied();
      clearTimeout(timeout);
      const invoke = r.op === "invoke";
      const ctx = invoke
        ? { ...b.frozenSnapshot, targetOwned: true as const }
        : b.frozenSnapshot;
      const started = now();
      timeout = setTimeout(
        abort,
        (invoke ? limits.invokeTimeoutMs : limits.quotaTimeoutMs) + 1000,
      );
      dispatched = true;
      const result = await Promise.race([
        post(
          invoke ? "/invoke" : "/read-quota",
          ctx,
          body,
          controller.signal,
          b.token,
        ),
        cancelled,
      ]);
      sync();
      if (
        !result ||
        controller.signal.aborted ||
        b !== bound ||
        !allowed(b, current(), r, siteId)
      )
        return unavailable("unknown");
      if (result.status === 401) void clear(false, "expired");
      const reply = result.body;
      if (!validReply(reply, r, limits)) return ingress(result);
      if (!reply.ok)
        return failureHttpStatus[reply.error.code] === result.status
          ? fail(reply.error, result.status)
          : unavailable("unknown");
      if (result.status !== 200) return unavailable("unknown");
      if (reply.op === "readQuota") {
        const at = Date.parse(reply.reading.refreshedAt);
        if (at < started || at > now()) return unavailable("unknown");
        if (
          !entry.nativeQuotaSupported &&
          (reply.reading.outputSource !== "none" ||
            reply.reading.unreadableReason !== "native_quota_unsupported")
        )
          return unavailable("unknown");
      }
      return reply;
    } catch {
      return unavailable(dispatched ? "unknown" : "unsent");
    } finally {
      clearTimeout(timeout);
      calls.delete(controller);
      signal?.removeEventListener("abort", abort);
    }
  }
  return {
    pair,
    health,
    catalog,
    state,
    peek,
    sync,
    disconnect: () => clear(),
    onReset(fn: (reason: ResetReason) => void) {
      resets.add(fn);
      return () => {
        resets.delete(fn);
      };
    },
    invoke: (r: Invoke, siteId?: string, signal?: AbortSignal) =>
      operate(r, "invoke", signal, siteId) as Promise<Generated | BridgeError>,
    readQuota: (r: ReadQuota, signal?: AbortSignal) =>
      operate(r, "readQuota", signal) as Promise<QuotaReply | BridgeError>,
  };
}
