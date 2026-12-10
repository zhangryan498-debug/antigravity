import { EventEmitter } from "node:events";
import type { LookupAddress } from "node:dns";
import { IncomingMessage, type ClientRequest } from "node:http";
import type { RequestOptions } from "node:https";
import { Socket } from "node:net";
import { vi } from "vitest";
import { OutboundClient } from "../../src/modules/outbound.js";

// Native request boundary, without DNS, TCP or TLS. All lifecycle events belong to this fixture.
export function outboundFixture(reply: {
  status?: number;
  headers?: Record<string, string>;
  chunks?: Buffer[];
  hang?: "headers" | "body";
} = {}, now?: () => number) {
  const lookup = vi.fn(async (_host: string): Promise<LookupAddress[]> => [{ address: "93.184.216.34", family: 4 }]);
  const calls: Array<{ options: RequestOptions; body?: string; destroyed: boolean; response: IncomingMessage }> = [];
  const request = vi.fn((options: RequestOptions, callback: (response: IncomingMessage) => void) => {
    const req = new EventEmitter() as ClientRequest;
    const response = new IncomingMessage(new Socket());
    response.statusCode = reply.status ?? 200;
    response.headers = reply.headers ?? { "content-type": "application/json" };
    const call = { options, body: undefined as string | undefined, destroyed: false, response };
    calls.push(call);
    const onAbort = () => req.destroy(options.signal?.reason);
    options.signal?.addEventListener("abort", onAbort, { once: true });
    response.on("close", () => options.signal?.removeEventListener("abort", onAbort));
    req.destroy = (error?: Error) => {
      call.destroyed = true;
      response.destroy();
      options.signal?.removeEventListener("abort", onAbort);
      if (error) queueMicrotask(() => req.emit("error", error));
      return req;
    };
    req.end = ((body?: string) => {
      call.body = body;
      queueMicrotask(() => {
        if (reply.hang === "headers") return;
        callback(response);
        for (const chunk of reply.chunks ?? [Buffer.from("{}")]) {
          if (!response.destroyed) response.push(chunk);
        }
        if (reply.hang !== "body" && !response.destroyed) {
          response.complete = true;
          response.push(null);
        }
      });
      return req;
    }) as ClientRequest["end"];
    return req;
  });
  const client = new OutboundClient({ lookup, httpRequest: request as unknown as typeof import("node:http").request,
    httpsRequest: request as unknown as typeof import("node:https").request, now });
  return { client, lookup, request, calls };
}
