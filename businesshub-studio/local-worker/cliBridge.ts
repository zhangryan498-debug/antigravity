import { randomBytes, timingSafeEqual } from "node:crypto";
import { dispatchNative } from "./cliAdapters";
import { cliCatalog, type CatalogEntry } from "./cliCatalog";
import { parseLimits, validReply, validRequest, type CliId, type Limits, type Request, type Reply,
  type Target, type Refusal, type InvokeFailure } from "./cliContract";

export interface HostSession {
  origin: string;
  sessionEpoch: string;
  userId: string;
  tenantId: string;
  activeSiteId?: string;
  workspaceRole: string;
  siteRole?: string;
  permissions: readonly string[];
  activeMode: string;
  localAccountId: string;
  holder: boolean;
}

export interface TrustedHost {
  readonly localAccountId: string;
  readonly origin: string;
  currentSession(): HostSession | undefined;
  permitsTarget(session: HostSession, target: Target): boolean;
}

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

const bindingKeys = ["origin", "sessionEpoch", "userId", "tenantId", "activeSiteId", "workspaceRole",
  "siteRole", "activeMode", "localAccountId"] as const;
function sameSession(old: HostSession, current: HostSession) {
  return bindingKeys.every(key => old[key] === current[key]);
}

export function createBridge(host: TrustedHost, settings: unknown = {}, hostFamily: "ipv4" | "ipv6" = "ipv4",
    offline?: { catalog: readonly CatalogEntry[]; dispatch: Dispatch }, launcherCode?: string) {
  const limits = parseLimits(settings);
  const catalog = offline?.catalog ?? cliCatalog;
  const bootstrapCode = launcherCode ?? (offline ? nonce() : "");
  const bootstrapDeadline = Date.now() + limits.pairingBootstrapTtlMs;
  let spent = false;
  let failures = 0;
  let pairing: { token: string; pairingId: string; session: HostSession; expires: number } | undefined;
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  const seen = new Set<string>();
  const pending = new Map<AbortController, { cli: CliId; op: Request["op"] }>();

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
  function pair(code: unknown) {
    const session = host.currentSession();
    if (!bootstrapCode || spent || failures >= 5 || Date.now() >= bootstrapDeadline || !matches(bootstrapCode, code)
        || !session || session.origin !== host.origin || !host.localAccountId
        || session.localAccountId !== host.localAccountId || !session.userId || !session.tenantId
        || !session.sessionEpoch || session.activeMode !== "cli") {
      failures++;
      throw new BridgeFault("ACCESS_DENIED", 401);
    }
    spent = true;
    const expires = Date.now() + limits.pairingTokenTtlMs;
    pairing = { token: nonce(), pairingId: nonce(), session: { ...session }, expires };
    expiryTimer = setTimeout(invalidate, limits.pairingTokenTtlMs);
    expiryTimer.unref();
    return { token: pairing.token, pairingId: pairing.pairingId, bindingEpoch: session.sessionEpoch,
      expiresAt: new Date(expires).toISOString() };
  }
  function authorized(session: HostSession, request: Request) {
    if (request.op === "invoke")
      return session.permissions.includes("ai:generate") && host.permitsTarget(session, request.prompt.target);
    const privileged = (role?: string) => role === "owner" || role === "admin";
    return session.holder || privileged(session.workspaceRole) || (Boolean(session.activeSiteId) && privileged(session.siteRole));
  }
  async function operate(token: unknown, body: unknown, signal?: AbortSignal): Promise<Reply> {
    const bound = verifyToken(token);
    if (!validRequest(body, limits)) throw new BridgeFault("INVALID_REQUEST", 400);
    const session = host.currentSession();
    if (!session || !sameSession(bound.session, session)) {
      invalidate();
      throw new BridgeFault("ACCESS_DENIED", 403);
    }
    const { cli, op, requestId } = body;
    if (!authorized(session, body)) throw new BridgeFault("ACCESS_DENIED", 403);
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
    pending.set(controller, { cli, op });
    try {
      const expected = structuredClone(body);
      let reply: unknown;
      try {
        reply = await (offline?.dispatch ?? dispatchNative)(structuredClone(expected), entry, limits, controller.signal);
      } catch {
        reply = undefined;
      }
      const fresh = host.currentSession();
      if (!fresh || !sameSession(bound.session, fresh)) invalidate();
      if (controller.signal.aborted || active() !== bound) throw new BridgeFault("CLI_CANCELLED", 499, correlation);
      if (!fresh || !authorized(fresh, expected)) throw new BridgeFault("ACCESS_DENIED", 403, correlation);
      if (!validReply(reply, expected, limits)) {
        if (op === "readQuota") return { cli, op, requestId, ok: true, reading: { status: "unreadable",
          outputSource: "none", unreadableReason: "parse_error", submissionBlocked: false, refreshedAt: new Date().toISOString() } };
        throw new BridgeFault("CLI_PROCESS_ERROR", 502, correlation);
      }
      return reply;
    } finally {
      signal?.removeEventListener("abort", cancel);
      pending.delete(controller);
    }
  }
  return { bootstrapCode, pair, verifyToken(token: unknown) { verifyToken(token); },
    revoke(token: unknown) { verifyToken(token); invalidate(); }, invalidate, operate,
    health: () => ({ ok: true, protocolVersion: "q13c-r4", transport: "loopback_http",
      hostFamily, paired: Boolean(active()), limits }), catalog: () => catalog };
}
