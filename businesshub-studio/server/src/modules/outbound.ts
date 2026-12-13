import type { CustomProtocol } from "../contracts.js";
import { lookup as dnsLookup } from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import { request as httpRequest } from "node:http";
import { request as httpsRequest, type RequestOptions } from "node:https";
import { BlockList, isIP } from "node:net";

// Implementation defaults, not newly locked product requirements. See docs/outbound-requests.md.
export const OUTBOUND_MAX_BYTES = 6 * 1024 * 1024;
export const OUTBOUND_LIMITS = {
  shopify: { timeoutMs: 20_000, perMinute: 60 },
  notification: { timeoutMs: 5000, perMinute: 10 },
} as const;
const MAX_BUCKETS = 1024;

export class OutboundRequestError extends Error {
  constructor(readonly code: string, readonly statusCode: number, message: string) {
    super(message);
  }
}

export function isShopifyHost(host: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com$/i.test(host);
}

const blockedV4 = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blockedV4.addSubnet(network, prefix, "ipv4");
blockedV4.addAddress("168.63.129.16", "ipv4"); // Azure platform virtual address.
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
const blockedV6 = new BlockList();
for (const [network, prefix] of [
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20],
] as const) blockedV6.addSubnet(network, prefix, "ipv6");

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blockedV4.check(address, "ipv4");
  // Reject mapped, compatible and translation forms too; they are outside native global unicast.
  return family === 6 && globalV6.check(address, "ipv6") && !blockedV6.check(address, "ipv6");
}

function destinationError(): never {
  throw new OutboundRequestError("OUTBOUND_DESTINATION_DENIED", 422, "Outbound destination is not allowed");
}

function destination(raw: string, kind: keyof typeof OUTBOUND_LIMITS): URL {
  let url: URL;
  try { url = new URL(raw); } catch { return destinationError(); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash || url.port) destinationError();
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (kind === "shopify" && (url.protocol !== "https:" || !isShopifyHost(host))) destinationError();
  if (isIP(host)) {
    if (!isPublicAddress(host)) destinationError();
  } else {
    const labels = host.split(".");
    if (labels.length < 2 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) ||
      /\.(localhost|local|internal|lan|home|test|invalid)$/i.test(host)) destinationError();
  }
  return url;
}

export function isNotificationUrl(raw: string): boolean {
  try { destination(raw, "notification"); return true; } catch { return false; }
}

type RequestInput = {
  kind: keyof typeof OUTBOUND_LIMITS;
  tenantId: string;
  method?: "GET" | "POST" | "PUT";
  headers?: Record<string, string>;
  body?: string;
};

export interface CustomRequest {
  baseUrl: string;
  path: string;
  protocol: CustomProtocol;
  apiKey: string | null;
  action: "generation" | "discovery" | "test";
  body?: string;
}

function loopback(host: string): boolean {
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

function hasAsciiControl(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 31 || code === 127) return true;
  }
  return false;
}

function customDestination(base: string, path: string, allowLoopback: boolean): URL {
  // Inspect raw components before URL parsing normalizes aliases and dot segments.
  if (!/^https?:\/\/[^/]/i.test(base) || /[\\?#\s]/u.test(base + path) || hasAsciiControl(base + path) ||
      /[@%]/.test(base.split("/")[2]) || /\/\.{1,2}(?:\/|$)/.test(base) ||
      /%(?![89a-f][0-9a-f])/i.test(base) || /%(?:[01][0-9a-f]|7f|23|25|2e|2f|3f|5c)/i.test(path) ||
      path.split("/").some(part => !part || part === "." || part === "..")) destinationError();
  let url: URL;
  try { decodeURIComponent(base); decodeURIComponent(path); url = new URL(base); } catch { return destinationError(); }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.port === "0") destinationError();
  if (loopback(host)) {
    if (!allowLoopback || !/^(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?$/i.test(base.split("/")[2])) destinationError();
  } else {
    if (url.protocol !== "https:") destinationError();
    destination("https://" + url.hostname, "notification");
  }
  url.pathname = url.pathname.replace(/\/+$/, "") + "/" + path;
  return url;
}

export class OutboundClient {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();
  constructor(private readonly dependencies: {
    lookup?: (hostname: string) => Promise<LookupAddress[]>;
    httpRequest?: typeof httpRequest;
    httpsRequest?: typeof httpsRequest;
    allowCustomLoopback?: boolean;
    now?: () => number;
  } = {}) {}

  private consume(kind: RequestInput["kind"], tenantId: string): void {
    const now = (this.dependencies.now ?? Date.now)();
    const key = `${kind}:${tenantId}`;
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      // Bounded state; never evict live buckets (which would reset an attacker's allowance).
      for (const [id, value] of this.buckets) if (value.resetAt <= now) this.buckets.delete(id);
      if (this.buckets.size >= MAX_BUCKETS) {
        throw new OutboundRequestError("OUTBOUND_RATE_LIMITED", 429, "Outbound rate bucket capacity reached");
      }
      bucket = { count: 0, resetAt: now + 60_000 };
      this.buckets.set(key, bucket);
    }
    if (++bucket.count > OUTBOUND_LIMITS[kind].perMinute) {
      throw new OutboundRequestError("OUTBOUND_RATE_LIMITED", 429, "Outbound request limit reached; retry later");
    }
  }

  async request(raw: string, input: RequestInput): Promise<Response> {
    const url = destination(raw, input.kind);
    if (Buffer.byteLength(input.body ?? "", "utf8") > OUTBOUND_MAX_BYTES) {
      throw new OutboundRequestError("OUTBOUND_BODY_TOO_LARGE", 413, "Outbound request body exceeds 6 MiB");
    }
    this.consume(input.kind, input.tenantId);
    return this.timedSend(url, input, OUTBOUND_LIMITS[input.kind].timeoutMs, false);
  }

  async requestCustom(input: CustomRequest): Promise<Response> {
    const allow = this.dependencies.allowCustomLoopback ?? (process.env.ALLOW_CUSTOM_AI_LOOPBACK === "1");
    const url = customDestination(input.baseUrl, input.path, allow);
    const local = loopback(url.hostname.replace(/^\[|\]$/g, ""));
    const headers: Record<string, string> = {};
    const key = input.apiKey;
    if (key === null ? !local : typeof key !== "string" || !key.trim() || hasAsciiControl(key)) {
      throw new OutboundRequestError("VALIDATION_FAILED", 422, "Invalid custom provider credential");
    }
    switch (input.protocol) {
      case "anthropic-messages":
        headers["anthropic-version"] = "2023-06-01";
        if (key) headers["x-api-key"] = key;
        break;
      case "gemini-generate-content":
        if (key) headers["x-goog-api-key"] = key;
        break;
      case "openai-compatible":
        if (key) headers.Authorization = "Bearer " + key;
        break;
      default: throw new OutboundRequestError("VALIDATION_FAILED", 422, "Invalid custom provider protocol");
    }
    if (Buffer.byteLength(input.body ?? "") > OUTBOUND_MAX_BYTES) {
      throw new OutboundRequestError("PROVIDER_BODY_TOO_LARGE", 413, "Provider request body exceeds 6 MiB");
    }
    if (input.body !== undefined) headers["Content-Type"] = "application/json";
    return this.timedSend(url, { headers, body: input.body, method: input.action === "discovery" ? "GET" : "POST" },
      input.action === "test" ? 15_000 : 25_000, true);
  }

  private async timedSend(url: URL, input: Pick<RequestInput, "method" | "body" | "headers">, timeoutMs: number, custom: boolean): Promise<Response> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = new OutboundRequestError(custom ? "PROVIDER_TIMEOUT" : "OUTBOUND_TIMEOUT", 504, "Outbound request timed out");
        reject(error);
        controller.abort(error);
      }, timeoutMs);
    });
    try {
      return await Promise.race([this.send(url, input, controller.signal, custom), deadline]);
    } catch (error) {
      if (error instanceof OutboundRequestError) throw error;
      throw new OutboundRequestError("OUTBOUND_NETWORK_ERROR", 502, "Outbound request failed");
    } finally {
      clearTimeout(timer!);
    }
  }

  private async send(url: URL, input: Pick<RequestInput, "method" | "body" | "headers">, signal: AbortSignal, custom: boolean): Promise<Response> {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const literalFamily = isIP(host);
    const addresses = literalFamily ? [{ address: host, family: literalFamily }] :
      await (this.dependencies.lookup ?? (hostname => dnsLookup(hostname, { all: true, verbatim: true })))(host);
    const allowed = custom && loopback(host) ? (ip: string) => ip === "::1" || ip === "127.0.0.1" : isPublicAddress;
    if (!addresses.length || addresses.some(entry => !allowed(entry.address) || isIP(entry.address) !== entry.family)) destinationError();
    signal.throwIfAborted();
    const address = addresses[0];
    const secure = url.protocol === "https:";
    const send = secure ? this.dependencies.httpsRequest ?? httpsRequest : this.dependencies.httpRequest ?? httpRequest;
    return new Promise<Response>((resolve, reject) => {
      // Connect to the checked address itself. Preserve Host, SNI and certificate validation for the original hostname.
      const options: RequestOptions = {
        protocol: url.protocol, hostname: address.address, family: address.family,
        port: Number(url.port) || (secure ? 443 : 80), path: `${url.pathname}${url.search}`, method: input.method ?? "GET",
        headers: { ...input.headers, Host: url.host, "Accept-Encoding": "identity" },
        agent: false, signal,
        ...(secure ? { servername: literalFamily ? "" : host } : {}),
      };
      const req = send(options, res => {
        const fail = (error: OutboundRequestError) => { reject(error); res.destroy(); req.destroy(); };
        res.on("error", reject);
        const status = res.statusCode ?? 502;
        if (status < 200 || status > 599) {
          fail(new OutboundRequestError("OUTBOUND_NETWORK_ERROR", 502, "Outbound request failed"));
          return;
        }
        // Never forward tokens or notification bodies to a Location, including same-origin redirects.
        if (status >= 300 && status < 400) {
          fail(new OutboundRequestError("OUTBOUND_REDIRECT_DENIED", 502, "Outbound redirects are not allowed"));
          return;
        }
        if (res.headers["content-encoding"] && res.headers["content-encoding"] !== "identity") {
          fail(new OutboundRequestError("OUTBOUND_ENCODING_DENIED", 502, "Compressed outbound responses are not accepted"));
          return;
        }
        if (Number(res.headers["content-length"]) > OUTBOUND_MAX_BYTES) {
          fail(new OutboundRequestError(custom ? "PROVIDER_BODY_TOO_LARGE" : "OUTBOUND_BODY_TOO_LARGE", 502, "Outbound response body exceeds 6 MiB"));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > OUTBOUND_MAX_BYTES) {
            fail(new OutboundRequestError(custom ? "PROVIDER_BODY_TOO_LARGE" : "OUTBOUND_BODY_TOO_LARGE", 502, "Outbound response body exceeds 6 MiB"));
          } else chunks.push(chunk);
        });
        res.on("end", () => {
          if (!res.complete) { reject(new Error("Incomplete response")); return; }
          const headers = new Headers();
          for (const [name, value] of Object.entries(res.headers)) {
            if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
          }
          resolve(new Response([204, 205, 304].includes(status) ? null : Buffer.concat(chunks), { status, headers }));
        });
      });
      req.on("error", reject);
      req.end(input.body);
    });
  }
}

// Manual runs and the scheduler share budgets, keyed by tenant and outbound purpose.
export const outboundClient = new OutboundClient();
