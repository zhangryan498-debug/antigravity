import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createBridge, BridgeFault, type TrustedHost } from "./cliBridge";
import { closed, failureHttpStatus, ingressFailure, parseLimits } from "./cliContract";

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
  const url = new URL(origin);
  if ((host !== "127.0.0.1" && host !== "::1") || !/^[1-9]\d*$/.test(portText)
      || port < 1024 || port > 65535 || port === 4173 || port === 4180
      || url.origin !== origin || url.protocol !== "http:" || !["127.0.0.1", "[::1]"].includes(url.hostname))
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

async function readJson(req: IncomingMessage, cap: number) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const buffer = Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > cap) reject(413);
    chunks.push(buffer);
  }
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
      if (res.destroyed || res.writableEnded) return;
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(value));
    };
    try {
      if (socket.remoteAddress !== config.host || socket.remoteFamily !== (ipv6 ? "IPv6" : "IPv4")) reject(403);
      if (header(req, "host") !== authority || header(req, "origin") !== config.origin) reject(403);
      res.setHeader("Access-Control-Allow-Origin", config.origin);
      const path = req.url ?? "";
      if (!/^\/(?:[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*)?$/.test(path)) reject(400);
      const method = methods.get(path);
      if (!method) reject(404);
      if (req.method === "OPTIONS") {
        const requested = header(req, "access-control-request-method");
        if (!requested) reject(400);
        if (requested !== method) reject(405);
        const names = req.headersDistinct["access-control-request-headers"] ?? [];
        const rawNames = req.rawHeaders.filter((_, i) => i % 2 === 0 && req.rawHeaders[i].toLowerCase() === "access-control-request-headers");
        const requestedHeaders = header(req, "access-control-request-headers");
        if (rawNames.length > 1 || names.length > 1 || (requestedHeaders !== undefined &&
            requestedHeaders.split(",").some(name => !allowedLower.includes(name.trim().toLowerCase())))) reject(403);
        res.writeHead(204, { "Access-Control-Allow-Methods": method, "Access-Control-Allow-Headers": allowedHeaders.join(", ") });
        res.end();
        return;
      }
      if (req.method !== method) reject(405);
      if (path === "/health") return send(200, bridge.health());
      if (path === "/catalog") return send(200, { ok: true, entries: bridge.catalog() });
      const token = header(req, "x-businesshub-bridge-token");
      if (path !== "/pair") bridge.verifyToken(token);
      if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(header(req, "content-type") ?? "")) reject(415);
      const body = await readJson(req, config.limits.maxRequestBodyBytes);
      if (cancellation.signal.aborted) throw new BridgeFault("CLI_CANCELLED", 499);
      if (path === "/pair") {
        if (!closed(body, ["bootstrapCode"])) reject(400);
        return send(200, { ok: true, ...bridge.pair(body.bootstrapCode) });
      }
      if (path === "/pair/revoke") {
        if (!closed(body, [])) reject(400);
        bridge.revoke(token);
        return send(200, { ok: true });
      }
      if (body === null || typeof body !== "object" || !("op" in body)
          || body.op !== (path === "/invoke" ? "invoke" : "readQuota")) reject(400);
      const reply = await bridge.operate(token, body, cancellation.signal);
      return send(reply.ok ? 200 : failureHttpStatus[reply.error.code], reply);
    } catch (err) {
      const fault = cancellation.signal.aborted ? new BridgeFault("CLI_CANCELLED", 499)
        : err instanceof BridgeFault ? err : new BridgeFault("CLI_PROCESS_ERROR", 502);
      if (fault.status === 413) res.setHeader("Connection", "close");
      send(fault.status, { ok: false, error: { code: fault.code } });
    } finally {
      req.off("aborted", cancel);
      res.off("close", cancel);
      socket.off("close", cancel);
    }
  };
}

export function startWorker(env: NodeJS.ProcessEnv, host: TrustedHost) {
  const config = startupConfig(env);
  if (host.origin !== config.origin) throw new Error("INVALID_REQUEST");
  const bridge = createBridge(host, config.limits, config.host === "::1" ? "ipv6" : "ipv4");
  const server = createServer(createHandler(config, bridge));
  server.once("close", bridge.invalidate);
  server.listen(config.port, config.host);
  return { server, bridge };
}

if (typeof require !== "undefined" && require.main === module) {
  const config = startupConfig(process.env);
  // Until the launcher supplies an authenticated host, health and catalog alone are public.
  startWorker(process.env, { origin: config.origin, localAccountId: "", currentSession: () => undefined,
    permitsTarget: () => false });
}
