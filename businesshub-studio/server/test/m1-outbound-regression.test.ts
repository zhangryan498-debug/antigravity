import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { schedulerConfigSchema, shopifyConnectInputSchema } from "../src/contracts.js";
import { SqliteRepository } from "../src/db/repository.js";

// No fixture resolves a real hostname, even when exercising the unpatched server.
vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(async () => [{ address: "127.0.0.1", family: 4 }]),
}));

afterEach(() => vi.restoreAllMocks());

describe("U-04 boundary regressions (same fixtures before/after)", () => {
  it.each(["attacker.example", "fixture.myshopify.com.attacker.example", "nested.fixture.myshopify.com", "fixture..myshopify.com", "-fixture.myshopify.com"])(
    "rejects unsupported Shopify host %s", shopDomain => {
      expect(shopifyConnectInputSchema.safeParse({ shopDomain, sandboxMode: false }).success).toBe(false);
    },
  );

  it.each(["https://127.0.0.1/notify", "http://[::1]/", "https://user:pass@hooks.example/notify", "https://hooks.example:8443/notify", "file:///tmp/notify"])(
    "rejects unsafe notification configuration %s", notifyWebhookUrl => {
      expect(schedulerConfigSchema.safeParse({ enabled: true, notifyWebhookUrl }).success).toBe(false);
    },
  );

  it("retains supported store domains and empty/public notification settings", () => {
    expect(shopifyConnectInputSchema.parse({ shopDomain: " Fixture-Shop.myshopify.com " }).shopDomain).toBe("fixture-shop.myshopify.com");
    for (const notifyWebhookUrl of ["", "https://hooks.example/notify", "http://hooks.example/notify"]) {
      expect(schedulerConfigSchema.safeParse({ enabled: false, notifyWebhookUrl }).success).toBe(true);
    }
  });

  it.each(["https://127.0.0.1/notify", "https://hooks.example/notify"])(
    "blocks a stored notification at execution time without losing the saved run: %s", async notifyWebhookUrl => {
      const repo = new SqliteRepository(":memory:");
      const unsafeFetch = vi.fn<typeof fetch>(async () => new Response("ok"));
      const server = createBusinessHubServer({ repo, appEnv: "development", providerConfig: {}, fetchImpl: unsafeFetch });
      await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      try {
        const demo = await (await fetch(`${base}/api/v1/auth/demo-session`, { method: "POST" })).json();
        const tenantId = demo.tenant.id;
        await repo.saveSchedulerConfig(tenantId, { enabled: true, intervalMinutes: 60, lowStockThreshold: 10,
          timezone: "UTC", notifyWebhookUrl });
        const before = await repo.getWorkspace(tenantId);
        const response = await fetch(`${base}/api/v1/tenants/${tenantId}/scheduler/run-now`, {
          method: "POST", headers: { Authorization: `Bearer ${demo.token}` },
        });
        expect(response.status).toBe(200);
        const result = await response.json();
        expect(result.createdTasks + result.autoResolvedTasks).toBeGreaterThan(0);
        expect(result.workspace.revision).toBeGreaterThan(before.revision);
        expect((await repo.getSchedulerConfig(tenantId)).lastRunAt).toBeTruthy();
        expect(unsafeFetch).not.toHaveBeenCalled();
      } finally {
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        await repo.close();
      }
    },
  );
});
