import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBusinessHubServer, executeServerAutomationRun } from "../src/app.js";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { SqliteRepository } from "../src/db/repository.js";
import { fetchShopifyRemoteCatalog, pushProductToShopifyRemote } from "../src/modules/shopify/connector.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

const closes: Array<() => Promise<void>> = [];
afterEach(async () => { for (const close of closes.splice(0).reverse()) await close(); });

async function harness(fixture = outboundFixture()) {
  const repo = new SqliteRepository(":memory:");
  closes.push(() => repo.close());
  const server = createBusinessHubServer({ repo, appEnv: "development", providerConfig: {}, realShopifyEnabled: true,
    tokenEncryptionSecret: "synthetic-u04-encryption-key-not-a-credential", outboundClient: fixture.client });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  closes.push(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const demo = await (await fetch(`${base}/api/v1/auth/demo-session`, { method: "POST" })).json();
  const tenantId: string = demo.tenant.id;
  const request = (path: string, method = "GET", body?: unknown) => fetch(`${base}/api/v1/tenants/${tenantId}${path}`, {
    method, headers: { Authorization: `Bearer ${demo.token}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const configure = () => request("/shopify/connection", "PUT", {
    shopDomain: "fixture.myshopify.com", sandboxMode: false, accessToken: "synthetic-shopify-token",
  });
  return { repo, request, configure, tenantId, fixture };
}

describe("U-04 SQLite HTTP and connector compatibility", () => {
  it("rejects unsupported connection/OAuth hosts, keeps supported OAuth link generation offline", async () => {
    const h = await harness();
    for (const path of ["/shopify/connection", "/shopify/oauth/start"]) {
      const bad = await h.request(path, path.endsWith("connection") ? "PUT" : "POST", {
        shopDomain: "attacker.example", sandboxMode: false, accessToken: "synthetic-token",
      });
      expect(bad.status).toBe(422);
      expect((await bad.json()).error.code).toBe("VALIDATION_FAILED");
    }
    const link = await h.request("/shopify/oauth/start", "POST", { shopDomain: "Fixture.myshopify.com" });
    expect(link.status).toBe(200);
    expect((await link.json()).authorizeUrl).toMatch(/^https:\/\/fixture\.myshopify\.com\/admin\/oauth\/authorize\?/);
    expect(h.fixture.lookup).not.toHaveBeenCalled();
    expect(h.fixture.request).not.toHaveBeenCalled();
  });

  it("allows real-mode pull through synthetic public transport and persists mappings", async () => {
    const fixture = outboundFixture({ chunks: [Buffer.from(JSON.stringify({ products: [{ id: 101, title: "Synthetic catalog item",
      body_html: "<p>Fixture description</p>", updated_at: "2026-12-01T00:00:00.000Z", variants: [{ id: 102, sku: "SYNTHETIC-1", price: "12.34", inventory_quantity: 9 }] }] }))] });
    const h = await harness(fixture);
    expect((await h.configure()).status).toBe(200);
    const response = await h.request("/shopify/pull", "POST");
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.workspace.tenantId).toBe(h.tenantId);
    expect(result.workspace.state.products.some((p: { sku: string }) => p.sku === "SYNTHETIC-1")).toBe(true);
    expect((await h.repo.listShopifyMappings(h.tenantId)).some(m => m.shopifyProductId === "101")).toBe(true);
    expect(fixture.calls[0].options.headers).toMatchObject({ "X-Shopify-Access-Token": "synthetic-shopify-token", Host: "fixture.myshopify.com" });
  });

  it("supports approved product POST and mapped PUT with escaped product ids", async () => {
    const fixture = outboundFixture({ chunks: [Buffer.from(JSON.stringify({ product: { id: 101, variants: [{ id: 102, inventory_item_id: 103 }] } }))] });
    const product = createDefaultStudioSeed().products.find(p => p.status === "ready")!;
    const options = { shopDomain: "fixture.myshopify.com", accessToken: "synthetic-token", sandboxMode: false,
      tenantId: "tenant-a", product, outboundClient: fixture.client };
    expect((await pushProductToShopifyRemote(options)).shopifyProductId).toBe("101");
    await pushProductToShopifyRemote({ ...options, existingMapping: { id: "m-1", tenantId: "tenant-a", localProductId: product.id,
      sku: product.sku, shopifyProductId: "101/?x", shopifyVariantId: "102", shopifyInventoryItemId: "103", syncStatus: "synced" } });
    expect(fixture.calls[0].options.method).toBe("POST");
    expect(fixture.calls[1].options).toMatchObject({ method: "PUT", path: "/admin/api/2024-10/products/101%2F%3Fx.json" });
    expect(JSON.parse(fixture.calls[0].body!).product.title).toBe(product.name);
  });

  it("rejects a stored unsupported Shopify hostname before credentials leave the server", async () => {
    const h = await harness();
    await h.configure();
    const conn = await h.repo.getShopifyConnection(h.tenantId);
    await h.repo.saveShopifyConnection({ ...conn!, shopDomain: "attacker.example" });
    const response = await h.request("/shopify/pull", "POST");
    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe("OUTBOUND_DESTINATION_DENIED");
    expect(h.fixture.request).not.toHaveBeenCalled();
  });

  it.each(["private-dns", "redirect", "response-size", "dns-failure"])("failed pull (%s) leaves the workspace unchanged and gives a typed error", async failure => {
    const fixture = outboundFixture(failure === "redirect" ? { status: 302, headers: { location: "http://127.0.0.1/" } } :
      failure === "response-size" ? { headers: { "content-length": "6291457" } } : {});
    if (failure === "private-dns") fixture.lookup.mockResolvedValue([{ address: "192.168.1.1", family: 4 }]);
    if (failure === "dns-failure") fixture.lookup.mockRejectedValue(new Error("synthetic DNS error"));
    const h = await harness(fixture);
    await h.configure();
    const before = await h.repo.getWorkspace(h.tenantId);
    const response = await h.request("/shopify/pull", "POST");
    expect(response.status).toBe(failure === "private-dns" ? 422 : 502);
    expect((await response.json()).error.code).toBe({ "private-dns": "OUTBOUND_DESTINATION_DENIED", redirect: "OUTBOUND_REDIRECT_DENIED",
      "response-size": "OUTBOUND_BODY_TOO_LARGE", "dns-failure": "OUTBOUND_NETWORK_ERROR" }[failure]);
    expect(await h.repo.getWorkspace(h.tenantId)).toEqual(before);
  });

  it("keeps sandbox mode offline and preserves unapproved-product refusal", async () => {
    const fixture = outboundFixture();
    expect((await fetchShopifyRemoteCatalog({ shopDomain: "fixture.myshopify.com", sandboxMode: true,
      tenantId: "tenant-a", outboundClient: fixture.client })).length).toBeGreaterThan(0);
    const product = { ...createDefaultStudioSeed().products[0], status: "draft" as const };
    await expect(pushProductToShopifyRemote({ shopDomain: "fixture.myshopify.com", sandboxMode: true,
      tenantId: "tenant-a", product, outboundClient: fixture.client })).rejects.toThrow("禁止直接推送");
    expect(fixture.lookup).not.toHaveBeenCalled();
    expect(fixture.request).not.toHaveBeenCalled();
  });

  it.each([200, 500, 302])("notification HTTP %i preserves the main result and sends only once", async status => {
    const fixture = outboundFixture({ status, headers: { location: "http://169.254.169.254/" } });
    const h = await harness(fixture);
    expect((await h.request("/scheduler", "PUT", { enabled: true, notifyWebhookUrl: "https://hooks.example/notify" })).status).toBe(200);
    const response = await h.request("/scheduler/run-now", "POST");
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.createdTasks).toBeGreaterThan(0);
    expect((await h.repo.getSchedulerConfig(h.tenantId)).lastRunSummary).toBe(result.summary);
    expect(fixture.calls).toHaveLength(1);
    expect(JSON.parse(fixture.calls[0].body!)).toMatchObject({ tenantId: h.tenantId, event: "businesshub.automation.completed" });
  });

  it("a 5000ms notification timeout preserves the background run and summary", async () => {
    const fixture = outboundFixture({ hang: "body" });
    const h = await harness(fixture);
    await h.request("/scheduler", "PUT", { enabled: true, notifyWebhookUrl: "https://hooks.example/notify" });
    const before = await h.repo.getWorkspace(h.tenantId);
    vi.useFakeTimers();
    try {
      const pending = executeServerAutomationRun({ repo: h.repo, tenantId: h.tenantId, actorId: "system:scheduler",
        triggerSource: "scheduler", outboundClient: fixture.client });
      await vi.advanceTimersByTimeAsync(5000);
      const result = await pending;
      expect(result.createdTasks).toBeGreaterThan(0);
      expect(result.revision).toBeGreaterThan(before.revision);
      expect((await h.repo.getSchedulerConfig(h.tenantId)).lastRunSummary).toBe(result.summary);
      expect(fixture.calls[0].destroyed).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it("manual/background runs use the same notification budget and rate rejection still persists the run", async () => {
    const fixture = outboundFixture();
    const h = await harness(fixture);
    await h.request("/scheduler", "PUT", { enabled: true, notifyWebhookUrl: "https://hooks.example/notify" });
    const seed = (await h.repo.getWorkspace(h.tenantId)).state;
    for (let i = 0; i < 11; i++) {
      const ws = await h.repo.getWorkspace(h.tenantId);
      await h.repo.saveWorkspace({ tenantId: h.tenantId, expectedRevision: ws.revision, state: seed, actorId: "synthetic", eventType: "fixture.reset", traceId: "fixture" });
      if (i % 2) {
        const run = await executeServerAutomationRun({ repo: h.repo, tenantId: h.tenantId, actorId: "system:scheduler", triggerSource: "scheduler", outboundClient: fixture.client });
        expect(run.createdTasks).toBeGreaterThan(0);
      } else {
        const response = await h.request("/scheduler/run-now", "POST");
        expect(response.status).toBe(200);
        expect((await response.json()).createdTasks).toBeGreaterThan(0);
      }
    }
    expect(fixture.calls).toHaveLength(10);
    expect((await h.repo.getSchedulerConfig(h.tenantId)).lastRunAt).toBeTruthy();
  });
});
