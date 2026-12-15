import { randomBytes, timingSafeEqual } from "node:crypto";
import { dispatchNative } from "./cliAdapters";
import { cliCatalog, type CatalogEntry } from "./cliCatalog";
import { parseLimits, validReply, validRequest, type CliId, type Limits, type Request, type Reply,
  type WireContext, type PairSuccess, BRIDGE_PROTOCOL_VERSION, sameSessionContext, type Refusal, type InvokeFailure } from "./cliContract";

interface Launcher { localAccountId: string; bootstrapCode: string; holderUserId?: string }
type BoundSnapshot = WireContext & { localAccountId: string; holder: boolean; origin: string };
type Dispatch = (request: Request, entry: CatalogEntry, limits: Limits, signal: AbortSignal) => Promise<Reply>;
type FaultCode = Refusal["code"] | InvokeFailure["code"];
export class BridgeFault extends Error {
  constructor(readonly code: FaultCode, readonly status: number, readonly correlation?: Pick<Request, "cli" | "op" | "requestId">) { super(code); }
}

const nonce = () => randomBytes(32).toString("base64url");
function matches(secret: string, supplied: unknown) {
  if (typeof supplied !== "string" || supplied.length !== secret.length) return false;
  const bytes = Buffer.from(supplied);
  const expected = Buffer.from(secret);
  return bytes.length === expected.length && timingSafeEqual(bytes, expected);
}

export function createBridge(launcher: Launcher, settings: unknown = {}, hostFamily: "ipv4" | "ipv6" = "ipv4",
    offline?: { catalog: readonly CatalogEntry[]; dispatch: Dispatch }) {
  const limits = parseLimits(settings);
  const catalog = offline?.catalog ?? cliCatalog;
  const bootstrapDeadline = Date.now() + limits.pairingBootstrapTtlMs;
  let spent = false;
  let failures = 0;
  let pairing: { token: string; pairingId: string; session: BoundSnapshot; expires: number } | undefined;
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  const seen = new Set<string>();
  const pending = new Map<AbortController, { cli: CliId; op: Request["op"]; stopped: Promise<void> }>();

  function invalidate() {
    pairing = undefined;
    seen.clear();
    clearTimeout(expiryTimer);
    for (const controller of pending.keys()) controller.abort();
  }
  function active() {
    if (pairing && pairing.expires <= Date.now()) invalidate();
    return pairing;
  }
  function verifyToken(token: unknown) {
    const bound = active();
    if (!bound || !matches(bound.token, token)) throw new BridgeFault("ACCESS_DENIED", 401);
    return bound;
  }
  function recordPairFailure() {
    if (!spent && failures < 5 && Date.now() < bootstrapDeadline) failures++;
  }
  function pair(code: string, ctx: WireContext, origin: string): PairSuccess {
    const now = Date.now();
    if (spent || failures >= 5 || now >= bootstrapDeadline || !matches(launcher.bootstrapCode, code))
      throw new BridgeFault("ACCESS_DENIED", 401);
    const { localAccountId } = launcher;
    if (ctx.activeMode !== "cli" || (ctx.localAccountId !== undefined && ctx.localAccountId !== localAccountId))
      throw new BridgeFault("ACCESS_DENIED", 403);
    const holder = ctx.userId === launcher.holderUserId;
    const session = structuredClone({ ...ctx, origin, localAccountId, holder });
    Object.freeze(session.permissions);
    Object.freeze(session.sitePermissions);
    spent = true;
    const expires = now + limits.pairingTokenTtlMs;
    pairing = { token: nonce(), pairingId: nonce(), session: Object.freeze(session), expires };
    expiryTimer = setTimeout(invalidate, limits.pairingTokenTtlMs);
    expiryTimer.unref();
    return { ok: true, holder, localAccountId, token: pairing.token, pairingId: pairing.pairingId, bindingEpoch: session.sessionEpoch,
      expiresAt: new Date(expires).toISOString() };
  }
  function authorized(session: BoundSnapshot, ctx: WireContext, request: Request) {
    if (request.op === "invoke")
      return ctx.targetOwned === true && (request.prompt.target.kind === "site"
        ? Boolean(session.activeSiteId?.trim())
          && (session.permissions[0] === "ai:generate" || session.sitePermissions?.[0] === "ai:generate")
        : session.permissions[0] === "ai:generate");
    const privileged = (role?: string) => role === "owner" || role === "admin";
    return session.holder || privileged(session.workspaceRole) || (Boolean(session.activeSiteId) && privileged(session.siteRole));
  }
  async function operate(token: unknown, ctx: WireContext, origin: string, body: unknown, signal?: AbortSignal): Promise<Reply> {
    const bound = verifyToken(token);
    if (!validRequest(body, limits)) throw new BridgeFault("INVALID_REQUEST", 400);
    const session = bound.session;
    verifyBinding(session, ctx, origin);
    const { cli, op, requestId } = body;
    if (!authorized(session, ctx, body)) throw new BridgeFault("ACCESS_DENIED", 403);
    if (seen.has(requestId)) throw new BridgeFault("INVALID_REQUEST", 400);
    seen.add(requestId);
    const correlation = { cli, op, requestId };
    const entry = catalog.find(item => item.cli === cli);
    if (!entry) throw new BridgeFault("INVALID_REQUEST", 400, correlation);
    if (op === "invoke") {
      if (!entry.nativeInvokeSupported) throw new BridgeFault("CLI_NATIVE_OUTPUT_UNSUPPORTED", 422, correlation);
      if (body.model !== undefined && !entry.models.includes(body.model))
        throw new BridgeFault("LLM_MODEL_NOT_ALLOWED", 422, correlation);
      const efforts = body.model === undefined ? entry.defaultEfforts : entry.perModelEfforts[body.model] ?? [];
      if (body.reasoningEffort !== undefined && !efforts.includes(body.reasoningEffort))
        throw new BridgeFault("CLI_REASONING_EFFORT_NOT_ALLOWED", 422, correlation);
    } else if (!entry.nativeQuotaSupported) {
      return { cli, op, requestId, ok: true, reading: { status: "unreadable", outputSource: "none",
        unreadableReason: "native_quota_unsupported", submissionBlocked: false, refreshedAt: new Date().toISOString() } };
    }
    const scope = [...pending.values()].filter(call => call.op === op);
    const invoke = op === "invoke";
    if (scope.length >= (invoke ? limits.maxConcurrentInvokeGlobal : limits.maxConcurrentQuotaGlobal)
        || scope.filter(call => call.cli === cli).length >=
          (invoke ? limits.maxConcurrentInvokePerCli : limits.maxConcurrentQuotaPerCli))
      throw new BridgeFault("CLI_CONCURRENCY_LIMITED", 429, correlation);
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (signal?.aborted) throw new BridgeFault("CLI_CANCELLED", 499, correlation);
    signal?.addEventListener("abort", cancel, { once: true });
    let markStopped!: () => void;
    const stopped = new Promise<void>(resolve => { markStopped = resolve; });
    pending.set(controller, { cli, op, stopped });
    try {
      const expected = structuredClone(body);
      verifyDelivery(token, ctx, origin, expected, controller.signal);
      let reply: unknown;
      try {
        reply = await (offline?.dispatch ?? dispatchNative)(structuredClone(expected), entry, limits, controller.signal);
      } catch {
        reply = undefined;
      }
      verifyDelivery(token, ctx, origin, expected, controller.signal);
      if (!validReply(reply, expected, limits)) {
        if (op === "readQuota") return { cli, op, requestId, ok: true, reading: { status: "unreadable",
          outputSource: "none", unreadableReason: "parse_error", submissionBlocked: false, refreshedAt: new Date().toISOString() } };
        throw new BridgeFault("CLI_PROCESS_ERROR", 502, correlation);
      }
      return reply;
    } finally {
      signal?.removeEventListener("abort", cancel);
      pending.delete(controller);
      markStopped();
    }
  }
  function verifyBinding(session: BoundSnapshot, ctx: WireContext, origin: string) {
    if (origin !== session.origin || !sameSessionContext(session, ctx)) throw new BridgeFault("ACCESS_DENIED", 403);
  }
  function verifyDelivery(token: unknown, ctx: WireContext, origin: string, request: Request, signal?: AbortSignal) {
    const bound = active();
    const { cli, op, requestId } = request;
    if (signal?.aborted || !bound || !matches(bound.token, token))
      throw new BridgeFault("CLI_CANCELLED", 499, { cli, op, requestId });
    verifyBinding(bound.session, ctx, origin);
    if (!authorized(bound.session, ctx, request)) throw new BridgeFault("ACCESS_DENIED", 403);
  }
  async function revoke(token: unknown, ctx: WireContext, origin: string) {
    verifyBinding(verifyToken(token).session, ctx, origin);
    const stops = Array.from(pending.values(), call => call.stopped);
    invalidate();
    if (!stops.length) return;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([Promise.all(stops), new Promise<never>((_, reject) => {
        deadline = setTimeout(() => reject(new BridgeFault("CLI_PROCESS_ERROR", 502)), 1000);
      })]);
    } finally {
      clearTimeout(deadline);
    }
  }
  return { recordPairFailure, pair, verifyToken(token: unknown) { verifyToken(token); },
    revoke, invalidate, operate, verifyDelivery,
    health: () => ({ ok: true, protocolVersion: BRIDGE_PROTOCOL_VERSION, transport: "loopback_http",
      hostFamily, paired: Boolean(active()), limits }), catalog: () => catalog };
}
