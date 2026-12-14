import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createBridge, BridgeFault } from "./cliBridge";
import { closed, decodeSessionContext, validAccountId, validContextId, type ContextRoute, type Request, failureHttpStatus, ingressFailure, parseLimits } from "./cliContract";

const methods = new Map([
  ["/health", "GET"], ["/catalog", "GET"], ["/pair", "POST"],
  ["/pair/revoke", "POST"], ["/invoke", "POST"], ["/read-quota", "POST"],
]);
const allowedHeaders = ["Content-Type", "X-BusinessHub-Bridge-Token", "X-BusinessHub-Session-Context"];
const allowedLower = allowedHeaders.map(name => name.toLowerCase());

function reject(status: keyof typeof ingressFailure): never {
  throw new BridgeFault(ingressFailure[status], status);
}

export function startupConfig(env: NodeJS.ProcessEnv) {
  const host = env.BH_LOCAL_WORKER_HOST ?? "127.0.0.1";
  const portText = env.BH_LOCAL_WORKER_PORT ?? "4181";
  const port = Number(portText);
  const origin = env.BH_LOCAL_WORKER_ORIGIN ?? "http://127.0.0.1:4173";

  if ((host !== "127.0.0.1" && host !== "::1") || !/^[1-9]\d*$/.test(portText)
      || port < 1024 || port > 65535 || port === 4173 || port === 4180
      || !["http://127.0.0.1:4173", "http://[::1]:4173"].includes(origin))
    throw new Error("INVALID_REQUEST");
  const fields = new Map(Object.keys(parseLimits()).map(key =>
    ["BH_BRIDGE_" + key.replace(/[A-Z]/g, char => "_" + char).toUpperCase(), key]));
  const settings: Record<string, number> = {};
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith("BH_BRIDGE_")) continue;
    const key = fields.get(name);
    if (!key || !value || !/^[1-9]\d*$/.test(value)) throw new Error("INVALID_REQUEST");
    settings[key] = Number(value);
  }
  return { host, port, origin, limits: parseLimits(settings) };
}

function header(req: IncomingMessage, name: string): string | undefined {
  let result: string | undefined;
  for (let i = 0; i < req.rawHeaders.length; i += 2) {
    if (req.rawHeaders[i].toLowerCase() !== name) continue;
    if (result !== undefined) return undefined;
    result = req.rawHeaders[i + 1];
  }
  return result;
}

async function readJson(req: IncomingMessage, cap: number, signal: AbortSignal) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  await new Promise<void>((resolve, fail) => {
    function cleanup() {
      req.off("data", onData);
      req.off("end", onEnd);
      req.off("error", onError);
      signal.removeEventListener("abort", onAbort);
    }
    function onEnd() { cleanup(); resolve(); }
    function onError(error: Error) { cleanup(); fail(error); }
    function onAbort() { onError(new BridgeFault("CLI_CANCELLED", 499)); }
    function onData(chunk: Buffer) {
      bytes += chunk.length;
      if (bytes > cap) {
        req.pause();
        onError(new BridgeFault("BRIDGE_BODY_TOO_LARGE", 413));
      } else chunks.push(chunk);
    }
    if (signal.aborted || req.aborted || req.socket.destroyed) return onAbort();
    req.once("end", onEnd);
    req.once("error", onError);
    signal.addEventListener("abort", onAbort, { once: true });
    req.on("data", onData);
  });
  if (signal.aborted) throw new BridgeFault("CLI_CANCELLED", 499);
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))) as unknown; }
  catch { return reject(400); }
}

export function createHandler(config: ReturnType<typeof startupConfig>, bridge: ReturnType<typeof createBridge>) {
  const ipv6 = config.host === "::1";
  const authority = (ipv6 ? "[::1]" : config.host) + ":" + config.port;
  return async (req: IncomingMessage, res: ServerResponse) => {
    const cancellation = new AbortController();
    const socket = req.socket;
    const cancel = () => cancellation.abort();
    req.once("aborted", cancel);
    res.once("close", cancel);
    socket.once("close", cancel);
    res.setHeader("Cache-Control", "no-store");
    const send = (status: number, value: unknown) => {
      if (socket.destroyed || res.destroyed || res.writableEnded) return;
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(value));
    };
    let pairAttempt = false;
    try {
      if (socket.remoteAddress !== config.host || socket.remoteFamily !== (ipv6 ? "IPv6" : "IPv4")) reject(403);
      if (header(req, "host") !== authority || header(req, "origin") !== config.origin) reject(403);
      res.setHeader("Access-Control-Allow-Origin", config.origin);
      const path = req.url ?? "";
      if (!/^\/(?:[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*)?$/.test(path)) reject(400);
      const method = methods.get(path);
      if (!method) reject(404);
      const headerNames = req.rawHeaders.filter((_, i) => i % 2 === 0).map(name => name.toLowerCase());
      const unsolicited = headerNames.some(name => name === allowedLower[1] || name === allowedLower[2]);
      if (req.method === "OPTIONS") {
        const requested = header(req, "access-control-request-method");
        if (!requested || !/^[!#$%&'*+.^_`|~a-zA-Z0-9-]+$/.test(requested)) reject(400);
        if (requested !== method) reject(405);
        const requestedHeaders = header(req, "access-control-request-headers");
        const names = requestedHeaders?.split(",").map(name => name.replace(/^[ \t]+|[ \t]+$/g, "").toLowerCase()) ?? [];
        if (headerNames.filter(name => name === "access-control-request-headers").length > 1
            || new Set(names).size !== names.length || names.some(name => !allowedLower.includes(name))
            || unsolicited) reject(403);
        res.writeHead(204, { "Access-Control-Allow-Methods": method, "Access-Control-Allow-Headers": allowedHeaders.join(", ") });
        res.end();
        return;
      }
      if (req.method !== method) reject(405);
      if (req.method === "GET" && unsolicited) reject(403);
      if (path === "/health") return send(200, bridge.health());
      if (path === "/catalog") return send(200, { ok: true, entries: bridge.catalog() });
      const token = header(req, "x-businesshub-bridge-token");
      if (path !== "/pair") bridge.verifyToken(token);
      else {
        pairAttempt = true;
        if (headerNames.includes(allowedLower[1])) reject(403);
      }
      let ctx;
      try { ctx = decodeSessionContext(header(req, allowedLower[2]), path as ContextRoute); }
      catch (err) { return reject(err instanceof Error && err.message === "ACCESS_DENIED" ? 403 : 400); }
      if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(header(req, "content-type") ?? "")) reject(415);
      const body = await readJson(req, config.limits.maxRequestBodyBytes, cancellation.signal);
      if (path !== "/pair") bridge.verifyToken(token);
      if (cancellation.signal.aborted) throw new BridgeFault("CLI_CANCELLED", 499);
      if (path === "/pair") {
        if (!closed(body, ["bootstrapCode"]) || typeof body.bootstrapCode !== "string" || !body.bootstrapCode.length) reject(400);
        return send(200, bridge.pair(body.bootstrapCode, ctx, config.origin));
      }
      if (path === "/pair/revoke") {
        if (!closed(body, [])) reject(400);
        await bridge.revoke(token, ctx, config.origin);
        return send(200, { ok: true });
      }
      if (body === null || typeof body !== "object" || !("op" in body)
          || body.op !== (path === "/invoke" ? "invoke" : "readQuota")) reject(400);
      let reply;
      try {
        reply = await bridge.operate(token, ctx, config.origin, body, cancellation.signal);
      } catch (err) {
        if (err instanceof BridgeFault && err.correlation)
          bridge.verifyDelivery(token, ctx, config.origin, body as Request, cancellation.signal);
        throw err;
      }
      bridge.verifyDelivery(token, ctx, config.origin, body as Request, cancellation.signal);
      return send(reply.ok ? 200 : failureHttpStatus[reply.error.code], reply);
    } catch (err) {
      if (pairAttempt) bridge.recordPairFailure();
      const fault = err instanceof BridgeFault ? err
        : cancellation.signal.aborted ? new BridgeFault("CLI_CANCELLED", 499) : new BridgeFault("CLI_PROCESS_ERROR", 502);
      if (fault.status === 413) res.setHeader("Connection", "close");
      send(fault.status, { ...fault.correlation, ok: false, error: { code: fault.code } });
    } finally {
      req.off("aborted", cancel);
      res.off("close", cancel);
      socket.off("close", cancel);
    }
  };
}

export function composeWorker(env: NodeJS.ProcessEnv, offline?: Parameters<typeof createBridge>[3]) {
  const localAccountId = env.BH_LOCAL_WORKER_ACCOUNT_ID;
  const bootstrapCode = env.BH_LOCAL_WORKER_BOOTSTRAP_CODE;
  const holderUserId = env.BH_LOCAL_WORKER_HOLDER_USER_ID;
  delete env.BH_LOCAL_WORKER_ACCOUNT_ID;
  delete env.BH_LOCAL_WORKER_BOOTSTRAP_CODE;
  delete env.BH_LOCAL_WORKER_HOLDER_USER_ID;
  if (!validAccountId(localAccountId) || !bootstrapCode || bootstrapCode.length < 43 || bootstrapCode.length > 128
      || Buffer.from(bootstrapCode, "base64url").toString("base64url") !== bootstrapCode
      || (holderUserId !== undefined && !validContextId(holderUserId))) throw new Error("INVALID_REQUEST");
  const config = startupConfig(env);
  const bridge = createBridge({ localAccountId, bootstrapCode, holderUserId }, config.limits,
    config.host === "::1" ? "ipv6" : "ipv4", offline);
  return { config, bridge, handle: createHandler(config, bridge), close: bridge.invalidate };
}

export function startWorker(env: NodeJS.ProcessEnv) {
  const worker = composeWorker(env);
  const server = createServer(worker.handle);
  server.once("close", worker.close);
  server.listen(worker.config.port, worker.config.host);
  return { server, bridge: worker.bridge };
}

if (typeof require !== "undefined" && require.main === module) startWorker(process.env);
