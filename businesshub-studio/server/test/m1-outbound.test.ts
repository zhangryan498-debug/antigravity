import { afterEach, describe, expect, it, vi } from "vitest";
import { OutboundClient, OUTBOUND_LIMITS, OUTBOUND_MAX_BYTES, isPublicAddress } from "../src/modules/outbound.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

const notification = { kind: "notification", tenantId: "tenant-a", method: "POST", body: "synthetic" } as const;
const shopify = { kind: "shopify", tenantId: "tenant-a", headers: { "X-Shopify-Access-Token": "synthetic-only" } } as const;
afterEach(() => vi.useRealTimers());

describe("U-04 destinations, DNS and pinned native transport", () => {
  it.each(["0.0.0.0", "10.1.2.3", "100.100.100.200", "127.0.0.2", "169.254.169.254", "172.31.1.2",
    "192.0.0.9", "192.0.2.10", "192.88.99.1", "192.168.2.1", "198.18.0.1", "198.51.100.1", "203.0.113.1",
    "224.0.0.1", "255.255.255.255", "168.63.129.16", "::", "::1", "::ffff:127.0.0.1", "::ffff:5db8:d822",
    "::127.0.0.1", "fc00::1", "fd00:ec2::254", "fe80::1", "ff02::1", "64:ff9b::a00:1", "2001::1", "2001:db8::1", "2002:7f00:1::1", "3fff::1"])(
    "rejects special address %s", async address => {
      expect(isPublicAddress(address)).toBe(false);
      const fixture = outboundFixture();
      fixture.lookup.mockResolvedValue([{ address, family: address.includes(":") ? 6 : 4 }]);
      await expect(fixture.client.request("https://hooks.example/notify", notification)).rejects.toMatchObject({ code: "OUTBOUND_DESTINATION_DENIED" });
      expect(fixture.request).not.toHaveBeenCalled();
    },
  );

  it.each(["https://2130706433/", "http://0177.0.0.1/", "http://0x7f000001/", "http://[::ffff:127.0.0.1]/",
    "https://localhost/", "https://notify.local/", "https://notify.internal/", "https://user:secret@hooks.example/", "https://hooks.example:8080/", "ftp://hooks.example/", "https://hooks.example/#fragment"])(
    "rejects URL parsing bypass %s before DNS", async url => {
      const fixture = outboundFixture();
      await expect(fixture.client.request(url, notification)).rejects.toMatchObject({ code: "OUTBOUND_DESTINATION_DENIED" });
      expect(fixture.lookup).not.toHaveBeenCalled();
      expect(fixture.request).not.toHaveBeenCalled();
    },
  );

  it.each(["93.184.216.34", "2606:4700:4700::1111"])("pins allowed IPv4/IPv6 address %s with original Host and TLS name", async address => {
    const fixture = outboundFixture();
    fixture.lookup.mockResolvedValue([{ address, family: address.includes(":") ? 6 : 4 }]);
    const response = await fixture.client.request("https://fixture.myshopify.com/admin/api/products.json?limit=50", shopify);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({});
    expect(fixture.calls[0].options).toMatchObject({ hostname: address, servername: "fixture.myshopify.com", agent: false,
      path: "/admin/api/products.json?limit=50", headers: { Host: "fixture.myshopify.com", "X-Shopify-Access-Token": "synthetic-only", "Accept-Encoding": "identity" } });
    expect(fixture.lookup).toHaveBeenCalledExactlyOnceWith("fixture.myshopify.com");
  });

  it("allows public literals and HTTP notification targets on default ports", async () => {
    for (const url of ["http://hooks.example/notify", "https://93.184.216.34/", "https://[2606:4700:4700::1111]:443/"]) {
      const fixture = outboundFixture();
      expect((await fixture.client.request(url, notification)).ok).toBe(true);
      expect(fixture.calls[0].options.port).toBe(url.startsWith("http:") ? 80 : 443);
    }
  });

  it("rejects mixed public/private DNS answers and empty or malformed answers", async () => {
    for (const addresses of [[], [{ address: "93.184.216.34", family: 4 }, { address: "::1", family: 6 }],
      [{ address: "93.184.216.34", family: 6 }], [{ address: "not-an-address", family: 4 }]]) {
      const fixture = outboundFixture();
      fixture.lookup.mockResolvedValue(addresses);
      await expect(fixture.client.request("https://fixture.myshopify.com/", shopify)).rejects.toMatchObject({ code: "OUTBOUND_DESTINATION_DENIED" });
      expect(fixture.request).not.toHaveBeenCalled();
    }
  });

  it("rechecks DNS each time and never resolves again when connecting", async () => {
    const fixture = outboundFixture();
    fixture.lookup.mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }]).mockResolvedValueOnce([{ address: "127.0.0.1", family: 4 }]);
    await fixture.client.request("https://fixture.myshopify.com/", shopify);
    await expect(fixture.client.request("https://fixture.myshopify.com/", shopify)).rejects.toMatchObject({ code: "OUTBOUND_DESTINATION_DENIED" });
    expect(fixture.request).toHaveBeenCalledTimes(1);
    expect(fixture.calls[0].options.hostname).toBe("93.184.216.34");
  });

  it("maps DNS errors to a safe response without leaking the target or credentials", async () => {
    const fixture = outboundFixture();
    fixture.lookup.mockRejectedValue(new Error("synthetic-secret.example lookup detail"));
    await expect(fixture.client.request("https://hooks.example/", notification)).rejects.toMatchObject({ code: "OUTBOUND_NETWORK_ERROR", statusCode: 502, message: "Outbound request failed" });
  });

  it.each([301, 302, 303, 307, 308])("never follows redirect %i or forwards Shopify tokens", async status => {
    for (const location of ["http://169.254.169.254/", "https://[::1]/", "https://other.example/", "/same-origin"]) {
      const fixture = outboundFixture({ status, headers: { location } });
      await expect(fixture.client.request("https://fixture.myshopify.com/", shopify)).rejects.toMatchObject({ code: "OUTBOUND_REDIRECT_DENIED" });
      expect(fixture.lookup).toHaveBeenCalledTimes(1);
      expect(fixture.request).toHaveBeenCalledTimes(1);
      expect(fixture.calls[0].destroyed).toBe(true);
    }
  });
});

describe("U-04 bounded time, bytes and per-tenant traffic", () => {
  it.each(["notification", "shopify"] as const)("%s deadline includes stalled DNS", async kind => {
    vi.useFakeTimers();
    let finishLookup!: (value: Array<{ address: string; family: number }>) => void;
    const lookup = vi.fn(() => new Promise<Array<{ address: string; family: number }>>(resolve => { finishLookup = resolve; }));
    const fixture = outboundFixture();
    const client = new OutboundClient({ lookup, httpsRequest: fixture.request as unknown as typeof import("node:https").request });
    const result = expect(client.request("https://fixture.myshopify.com/", { ...notification, kind })).rejects.toMatchObject({ code: "OUTBOUND_TIMEOUT", statusCode: 504 });
    await vi.advanceTimersByTimeAsync(OUTBOUND_LIMITS[kind].timeoutMs);
    await result;
    finishLookup([{ address: "93.184.216.34", family: 4 }]);
    await Promise.resolve();
    expect(fixture.request).not.toHaveBeenCalled();
  });

  it.each(["headers", "body"] as const)("5000ms notification deadline aborts stalled %s and releases the transport", async hang => {
    vi.useFakeTimers();
    const fixture = outboundFixture({ hang });
    let settled = false;
    const pending = fixture.client.request("https://hooks.example/", notification);
    void pending.finally(() => { settled = true; }).catch(() => {});
    const result = expect(pending).rejects.toMatchObject({ code: "OUTBOUND_TIMEOUT" });
    await vi.advanceTimersByTimeAsync(4999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await result;
    expect(fixture.calls[0].destroyed).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("accepts exactly 6MiB, rejects one extra byte, counts UTF-8 request bytes", async () => {
    const exact = outboundFixture({ chunks: [Buffer.alloc(OUTBOUND_MAX_BYTES)] });
    const response = await exact.client.request("https://hooks.example/", { ...notification, body: "x".repeat(OUTBOUND_MAX_BYTES) });
    expect((await response.arrayBuffer()).byteLength).toBe(OUTBOUND_MAX_BYTES);
    const tooLarge = outboundFixture();
    for (const body of ["x".repeat(OUTBOUND_MAX_BYTES + 1), "界".repeat(OUTBOUND_MAX_BYTES / 3 + 1)]) {
      await expect(tooLarge.client.request("https://hooks.example/", { ...notification, body })).rejects.toMatchObject({ code: "OUTBOUND_BODY_TOO_LARGE", statusCode: 413 });
    }
    expect(tooLarge.lookup).not.toHaveBeenCalled();
    expect(tooLarge.request).not.toHaveBeenCalled();
  });

  it("limits a chunked response without trusting Content-Length", async () => {
    const fixture = outboundFixture({ chunks: [Buffer.alloc(OUTBOUND_MAX_BYTES), Buffer.from("x")] });
    await expect(fixture.client.request("https://hooks.example/", notification)).rejects.toMatchObject({ code: "OUTBOUND_BODY_TOO_LARGE", statusCode: 502 });
    expect(fixture.calls[0].destroyed).toBe(true);
  });

  it.each([{ "content-length": String(OUTBOUND_MAX_BYTES + 1) }, { "content-encoding": "gzip" }])(
    "rejects oversized declared bodies and compressed responses", async headers => {
      const fixture = outboundFixture({ headers });
      await expect(fixture.client.request("https://hooks.example/", notification)).rejects.toBeInstanceOf(Error);
      expect(fixture.calls[0].destroyed).toBe(true);
    },
  );

  it("accepts empty 204 responses and leaves nonredirect error statuses to callers", async () => {
    for (const status of [204, 429, 500]) {
      const fixture = outboundFixture({ status, chunks: status === 204 ? [] : [Buffer.from("failure")] });
      expect((await fixture.client.request("https://hooks.example/", notification)).status).toBe(status);
    }
  });

  it.each([100, 600, 999])("rejects invalid final upstream status %i without throwing from a stream callback", async status => {
    const fixture = outboundFixture({ status });
    await expect(fixture.client.request("https://hooks.example/", notification)).rejects.toMatchObject({ code: "OUTBOUND_NETWORK_ERROR", statusCode: 502 });
    expect(fixture.calls[0].destroyed).toBe(true);
  });

  it.each(["notification", "shopify"] as const)("enforces the %s minute boundary, without hostname rotation bypass", async kind => {
    let now = 0;
    const fixture = outboundFixture({}, () => now);
    const options = { ...notification, kind };
    for (let i = 0; i < OUTBOUND_LIMITS[kind].perMinute; i++) {
      await fixture.client.request(`https://fixture-${i}.myshopify.com/`, options);
    }
    await expect(fixture.client.request("https://rotated.myshopify.com/", options)).rejects.toMatchObject({ code: "OUTBOUND_RATE_LIMITED", statusCode: 429 });
    expect((await fixture.client.request("https://fixture.myshopify.com/", { ...options, tenantId: "tenant-b" })).ok).toBe(true);
    now = 59_999;
    await expect(fixture.client.request("https://fixture.myshopify.com/", options)).rejects.toMatchObject({ code: "OUTBOUND_RATE_LIMITED" });
    now = 60_000;
    expect((await fixture.client.request("https://fixture.myshopify.com/", options)).ok).toBe(true);
  });

  it("separates purpose budgets and caps live buckets without evicting existing limits", async () => {
    let now = 0;
    const fixture = outboundFixture({}, () => now);
    for (let i = 0; i < 10; i++) await fixture.client.request("https://hooks.example/", notification);
    expect((await fixture.client.request("https://fixture.myshopify.com/", shopify)).ok).toBe(true);
    for (let i = 0; i < 1022; i++) await fixture.client.request("https://hooks.example/", { ...notification, tenantId: `tenant-${i}` });
    await expect(fixture.client.request("https://hooks.example/", { ...notification, tenantId: "overflow" })).rejects.toMatchObject({ code: "OUTBOUND_RATE_LIMITED" });
    await expect(fixture.client.request("https://hooks.example/", notification)).rejects.toMatchObject({ code: "OUTBOUND_RATE_LIMITED" });
    now = 60_000;
    expect((await fixture.client.request("https://hooks.example/", { ...notification, tenantId: "overflow" })).ok).toBe(true);
  });
});
