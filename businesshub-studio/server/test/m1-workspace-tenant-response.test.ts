import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import type { SuggestionTarget } from "../src/contracts.js";
import { SqliteRepository } from "../src/db/repository.js";

describe("M1 U-13 authorized workspace response identity (SQLite HTTP)", () => {
  let repo: SqliteRepository;
  let base: string;
  let close: () => Promise<void>;
  let sessionTenant: string;
  let target: string;
  let actor: string;
  let token: string;
  let targetToken: string;
  let untouched: Awaited<ReturnType<SqliteRepository["getWorkspace"]>>;

  beforeEach(async () => {
    repo = new SqliteRepository(":memory:");
    const a = await repo.registerUserWithTenant({ email: "a@example.test", password: "SyntheticPass123!", displayName: "A", tenantName: "A" });
    const b = await repo.registerUserWithTenant({ email: "b@example.test", password: "SyntheticPass123!", displayName: "B", tenantName: "B" });
    sessionTenant = a.tenant.id;
    target = b.tenant.id;
    actor = a.user.id;
    token = await repo.createSession(actor, sessionTenant);
    targetToken = await repo.createSession(b.user.id, target);
    // A is authorized in B, but the session's default tenant is still A.
    await repo.upsertMemberRole({ tenantId: target, email: "a@example.test", role: "owner" });
    for (const tenantId of [sessionTenant, target]) {
      const ws = await repo.getWorkspace(tenantId);
      ws.state.site.brand = tenantId === target ? "Target B" : "Private A";
      ws.state.products.find(p => p.status === "review")!.id = `${tenantId}-review`;
      await repo.saveWorkspace({ tenantId, state: ws.state, actorId: actor, eventType: "fixture", traceId: "fixture" });
    }
    untouched = await repo.getWorkspace(sessionTenant);
    const server = createBusinessHubServer({
      repo, appEnv: "development", providerConfig: { allowMockFallback: true },
      fetchImpl: async () => { throw new Error("External calls forbidden in U-13 fixtures"); },
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = async () => {
      await new Promise<void>(resolve => server.close(() => resolve()));
      await repo.close();
    };
  });
  afterEach(async () => {
    try { expect(await repo.getWorkspace(sessionTenant)).toEqual(untouched); }
    finally { await close(); }
  });

  async function request(path: string, method = "POST", body?: unknown, key?: string, tenantId = target, auth = token) {
    const response = await fetch(`${base}/api/v1/tenants/${tenantId}${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}), ...(key ? { "Idempotency-Key": key } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }

  async function assertWorkspace(result: Awaited<ReturnType<typeof request>>, nested = false) {
    expect(result.status).toBe(200);
    const value = nested ? result.body.workspace : result.body;
    const stored = await repo.getWorkspace(target);
    expect(value).toEqual({ tenantId: target, revision: stored.revision, updatedAt: stored.updatedAt, state: stored.state });
    expect(value.state.schemaVersion).toBe(1);
    if (nested) expect(result.body).not.toHaveProperty("tenantId");
  }

  async function createSuggestion(tenantId: string, kind: "product" | "site") {
    const target: SuggestionTarget = kind === "product"
      ? { kind, productId: `${tenantId}-review`, field: "description" }
      : { kind, field: "headline" };
    return repo.createSuggestion({
      tenantId, target, content: "Synthetic replacement text", generatedBy: "mock:fixture", source: "llm_suggestion",
      promptVersion: "fixture-v1", reviewStatus: "pending", createdBy: actor,
      cost: { inputTokens: 0, outputTokens: 0, estimatedUsdMicros: 0 },
    });
  }

  async function connectShopify() {
    expect((await request("/shopify/connection", "PUT", { shopDomain: "fixture.myshopify.com", sandboxMode: true })).status).toBe(200);
  }

  async function createConflict() {
    await connectShopify();
    expect((await request("/shopify/push", "POST", {})).status).toBe(200);
    const ws = await repo.getWorkspace(target);
    ws.state.products.find(p => p.id === "p-tote")!.priceCents = 13500;
    ws.state.products.find(p => p.id === "p-tote")!.updatedAt = new Date(Date.now() + 5000).toISOString();
    await repo.saveWorkspace({ tenantId: target, state: ws.state, actorId: actor, eventType: "fixture", traceId: "fixture" });
    expect((await request("/shopify/sandbox/simulate-remote-edit", "POST", { sku: "AST-TOTE-001", priceCents: 14900 })).status).toBe(200);
    const pull = await request("/shopify/pull");
    expect(pull.status).toBe(200);
    expect(pull.body.conflictCount).toBe(1);
  }

  async function createJob(tenantId: string, topic = "products/update") {
    return (await repo.recordShopifyWebhookJob({
      tenantId, webhookId: "fixture-webhook", topic, status: "retrying", attempts: 1, payloadSummary: "fixture",
      payload: { id: "fixture-product", title: "Fixture product", variants: [{ sku: "FIXTURE", price: "12", inventory_quantity: 9 }] },
    })).job;
  }

  it("read identifies the authorized target rather than the session default tenant", async () => {
    const result = await request("/workspace", "GET");
    expect(result.status).toBe(200);
    expect(result.body.tenantId).toBe(target);
    expect(result.body.tenant.id).toBe(target);
    expect(result.body.state.site.brand).toBe("Target B");
  });

  for (const endpoint of ["push", "import-direct", "import-v1"] as const) {
    it(`${endpoint}: direct workspace contains authorized tenantId and ignores forged body identity`, async () => {
      const ws = await repo.getWorkspace(target);
      ws.state.site.headline = "Updated B";
      const path = endpoint === "push" ? "/workspace" : "/migrate/import-backup";
      const body = endpoint === "import-v1"
        ? { format: "businesshub-backup-v1", exportedAt: "2026-01-01", state: ws.state, tenantId: sessionTenant }
        : { state: ws.state, expectedRevision: ws.revision, tenantId: sessionTenant };
      await assertWorkspace(await request(path, endpoint === "push" ? "PUT" : "POST", body));
    });
  }

  it("imports authenticated backup JSON larger than 6 MiB", async () => {
    const { state, revision } = await repo.getWorkspace(target);
    state.site.brand = "Large backup import";
    // JSON whitespace exercises the wire size without changing the backup schema.
    const body = " ".repeat(7 * 1024 * 1024) + JSON.stringify({ state });
    const response = await fetch(`${base}/api/v1/tenants/${target}/migrate/import-backup`, {
      method: "POST",
      headers: { Authorization: `Bearer ${targetToken}`, "Content-Type": "application/json" },
      body,
    });
    const result = await response.json();
    expect(response.status, result.error?.code).toBe(200);
    expect(result.revision).toBe(revision + 1);
    expect(result.state.site.brand).toBe("Large backup import");
  });

  for (const ready of [false, true]) {
    it(`approve: ${ready ? "already-ready no-op" : "new approval"} identifies B`, async () => {
      const ws = await repo.getWorkspace(target);
      const path = `/catalog/products/${ready ? "p-tote" : `${target}-review`}/approve`;
      await assertWorkspace(await request(path, "POST", { expectedRevision: ws.revision }));
      const approved = await repo.getWorkspace(target);
      expect(approved.revision).toBe(ws.revision + (ready ? 0 : 1));
      const auditCount = (await repo.listAuditLogs(target)).length;
      await assertWorkspace(await request(path, "POST", { expectedRevision: approved.revision }));
      expect(await repo.getWorkspace(target)).toEqual(approved);
      expect((await repo.listAuditLogs(target)).length).toBe(auditCount);
    });
  }

  for (const kind of ["product", "site"] as const) {
    for (const action of ["accept", "revoke"] as const) {
      it(`suggestion ${kind} ${action}: identity stays inside workspace`, async () => {
        const suggestion = await createSuggestion(target, kind);
        if (action === "revoke") expect((await request(`/suggestions/${suggestion.id}/accept`, "POST", {})).status).toBe(200);
        const result = await request(`/suggestions/${suggestion.id}/${action}`, "POST", { tenantId: sessionTenant });
        expect(result.body.suggestion.reviewStatus).toBe(action === "accept" ? "accepted" : "revoked");
        await assertWorkspace(result, true);
      });
    }
  }

  it("Shopify pull: retains counts/mappings and puts identity inside workspace", async () => {
    await connectShopify();
    const result = await request("/shopify/pull", "POST", { tenantId: sessionTenant });
    expect(result.body).toHaveProperty("importedCount");
    expect(result.body).toHaveProperty("mappings");
    await assertWorkspace(result, true);
  });

  for (const strategy of ["accept_remote", "keep_local"] as const) {
    it(`Shopify conflict ${strategy}: nested workspace identity`, async () => {
      await createConflict();
      const result = await request("/shopify/conflicts/p-tote/resolve", "POST", { strategy, tenantId: sessionTenant });
      expect(result.body.mappings.find((m: { localProductId: string }) => m.localProductId === "p-tote").syncStatus).toBe(strategy === "accept_remote" ? "synced" : "pending_push");
      await assertWorkspace(result, true);
    });
  }

  for (const topic of ["products/update", "inventory_levels/update"] as const) {
    it(`Shopify retry ${topic}: nested identity, including no workspace change`, async () => {
      const job = await createJob(target, topic);
      const before = await repo.getWorkspace(target);
      const result = await request(`/shopify/webhooks/${job.id}/retry`);
      expect(result.body.job.status).toBe("processed");
      await assertWorkspace(result, true);
      if (topic === "inventory_levels/update") expect(await repo.getWorkspace(target)).toEqual(before);
    });
  }

  it("Shopify inventory retry with a mapping updates only B and identifies its workspace", async () => {
    await connectShopify();
    expect((await request("/shopify/push", "POST", {})).status).toBe(200);
    const mapping = (await repo.listShopifyMappings(target)).find(m => m.localProductId === "p-tote")!;
    const { job } = await repo.recordShopifyWebhookJob({
      tenantId: target, webhookId: "inventory-fixture", topic: "inventory_levels/update", status: "retrying", attempts: 1,
      payloadSummary: "fixture", payload: { inventory_item_id: mapping.shopifyInventoryItemId, available: 42, simulateFailure: true },
    });
    const result = await request(`/shopify/webhooks/${job.id}/retry`);
    expect(result.body.workspace.state.products.find((p: { id: string }) => p.id === "p-tote").stock).toBe(42);
    await assertWorkspace(result, true);
  });

  it("scheduler run-now: retains summary/config and puts identity inside workspace", async () => {
    const result = await request("/scheduler/run-now", "POST", { tenantId: sessionTenant });
    expect(result.body).toHaveProperty("summary");
    expect(result.body).toHaveProperty("config");
    await assertWorkspace(result, true);
  });

  for (const endpoint of ["/workspace", "/migrate/import-backup"] as const) {
    const method = endpoint === "/workspace" ? "PUT" : "POST";
    for (const legacy of [false, true]) {
      it(`${endpoint}: ${legacy ? "legacy missing-id" : "new"} replay preserves original response without another write`, async () => {
        const ws = await repo.getWorkspace(target);
        ws.state.site.headline = "Cached B";
        const body = { expectedRevision: ws.revision, state: ws.state };
        const first = await request(endpoint, method, body, "replay");
        expect(first.status).toBe(200);
        const cached = { ...first.body };
        if (legacy) {
          delete cached.tenantId;
          repo.db.prepare("UPDATE idempotency_keys SET response_json = ? WHERE tenant_id = ? AND idem_key = ?").run(JSON.stringify(cached), target, "replay");
        }
        const newer = await repo.getWorkspace(target);
        newer.state.site.headline = "Newer B";
        await repo.saveWorkspace({ tenantId: target, expectedRevision: newer.revision, state: newer.state, actorId: actor, eventType: "fixture", traceId: "fixture" });
        const before = await repo.getWorkspace(target);
        const auditCount = (await repo.listAuditLogs(target)).length;
        const replay = await request(endpoint, method, body, "replay");
        expect(replay.status).toBe(200);
        expect(replay.body).toEqual({ ...cached, tenantId: target });
        expect(await repo.getWorkspace(target)).toEqual(before);
        expect((await repo.listAuditLogs(target)).length).toBe(auditCount);
        // Legacy compatibility normalizes only the response; it does not migrate cache rows.
        expect((await repo.getIdempotencyRecord(target, "replay"))!.response).toEqual(cached);
      });
    }

    it(`${endpoint}: rejects explicitly wrong-tenant cache instead of relabeling private state`, async () => {
      const privateWs = await repo.getWorkspace(sessionTenant);
      await repo.saveIdempotencyRecord({ tenantId: target, idemKey: "wrong", method, path: `/api/v1/tenants/${target}${endpoint}`, statusCode: 200,
        response: { tenantId: sessionTenant, revision: privateWs.revision, updatedAt: privateWs.updatedAt, state: privateWs.state } });
      const before = await repo.getWorkspace(target);
      const result = await request(endpoint, method, {}, "wrong");
      expect(result.status).toBe(409);
      expect(result.body.error.code).toBe("IDEMPOTENCY_RESPONSE_INVALID");
      expect(JSON.stringify(result.body)).not.toContain("Private A");
      expect(await repo.getWorkspace(target)).toEqual(before);
    });

    for (const corruption of ["null-id", "malformed-state", "nested-foreign-workspace"] as const) {
      it(`${endpoint}: rejects ${corruption} cache without writes or private data`, async () => {
        const ws = await repo.getWorkspace(target);
        const valid = { revision: ws.revision, updatedAt: ws.updatedAt, state: ws.state };
        const response = corruption === "null-id" ? { ...valid, tenantId: null }
          : corruption === "malformed-state" ? { ...valid, state: { schemaVersion: 2 } }
          : { ...valid, workspace: { tenantId: sessionTenant, state: untouched.state } };
        await repo.saveIdempotencyRecord({ tenantId: target, idemKey: "corrupt", method, path: `/api/v1/tenants/${target}${endpoint}`, statusCode: 200, response });
        const result = await request(endpoint, method, {}, "corrupt");
        expect(result.status).toBe(409);
        expect(result.body.error.code).toBe("IDEMPOTENCY_RESPONSE_INVALID");
        expect(JSON.stringify(result.body)).not.toContain("Private A");
        expect(await repo.getWorkspace(target)).toEqual(ws);
      });
    }

    it(`${endpoint}: rechecks membership and permission before legacy replay`, async () => {
      const ws = await repo.getWorkspace(target);
      await repo.saveIdempotencyRecord({ tenantId: target, idemKey: "legacy", method, path: `/api/v1/tenants/${target}${endpoint}`, statusCode: 200,
        response: { revision: ws.revision, updatedAt: ws.updatedAt, state: ws.state } });
      await repo.upsertMemberRole({ tenantId: target, email: "a@example.test", role: "viewer" });
      expect((await request(endpoint, method, {}, "legacy")).status).toBe(403);
      expect((await request(endpoint, method, {}, "legacy", target, "")).status).toBe(401);
      // B has no membership in A, even if an identical cache key exists there.
      await repo.saveIdempotencyRecord({ tenantId: sessionTenant, idemKey: "legacy", method, path: `/api/v1/tenants/${sessionTenant}${endpoint}`, statusCode: 200,
        response: { revision: untouched.revision, updatedAt: untouched.updatedAt, state: untouched.state } });
      expect((await request(endpoint, method, {}, "legacy", sessionTenant, targetToken)).status).toBe(403);
      expect(await repo.getWorkspace(target)).toEqual(ws);
    });
  }

  it("a key cannot replay a different endpoint's or method's response", async () => {
    const ws = await repo.getWorkspace(target);
    for (const [method, path] of [["POST", `/api/v1/tenants/${target}/migrate/import-backup`], ["POST", `/api/v1/tenants/${target}/workspace`]]) {
      const key = `${method}:${path}`;
      await repo.saveIdempotencyRecord({ tenantId: target, idemKey: key, method, path, statusCode: 200,
        response: { revision: ws.revision, updatedAt: ws.updatedAt, state: ws.state } });
      const result = await request("/workspace", "PUT", {}, key);
      expect(result.status).toBe(409);
      expect(result.body.error.code).toBe("IDEMPOTENCY_KEY_CONFLICT");
      expect(result.body).not.toHaveProperty("state");
    }
    expect(await repo.getWorkspace(target)).toEqual(ws);
  });

  it("identical keys are tenant-scoped and cannot replay another tenant's state", async () => {
    await repo.saveIdempotencyRecord({ tenantId: sessionTenant, idemKey: "same", method: "PUT", path: `/api/v1/tenants/${sessionTenant}/workspace`, statusCode: 200,
      response: { revision: untouched.revision, updatedAt: untouched.updatedAt, state: untouched.state } });
    const ws = await repo.getWorkspace(target);
    await assertWorkspace(await request("/workspace", "PUT", { expectedRevision: ws.revision, state: ws.state }, "same"));
  });

  it("cross-tenant HTTP writes cannot read a workspace or use another tenant's object IDs", async () => {
    const paths = ["/workspace", "/migrate/import-backup", `/catalog/products/${sessionTenant}-review/approve`, "/shopify/pull", "/shopify/conflicts/p-tote/resolve", "/scheduler/run-now"];
    const suggestion = await createSuggestion(sessionTenant, "product");
    const job = await createJob(sessionTenant);
    paths.push(`/suggestions/${suggestion.id}/accept`, `/suggestions/${suggestion.id}/revoke`, `/shopify/webhooks/${job.id}/retry`);
    const before = await repo.getWorkspace(target);
    for (const path of paths) {
      const result = await request(path, path === "/workspace" ? "PUT" : "POST", { tenantId: target, state: before.state }, undefined, sessionTenant, targetToken);
      expect(result.status, path).toBe(403);
      expect(JSON.stringify(result.body)).not.toContain("Private A");
    }
    for (const path of [`/catalog/products/${sessionTenant}-review/approve`, `/suggestions/${suggestion.id}/accept`, `/suggestions/${suggestion.id}/revoke`, `/shopify/webhooks/${job.id}/retry`]) {
      const result = await request(path, "POST", path.includes("approve") ? { expectedRevision: before.revision } : {});
      expect(result.status, path).toBe(404);
      expect(JSON.stringify(result.body)).not.toContain("Private A");
    }
    expect(await repo.getWorkspace(target)).toEqual(before);
  });

  it("parallel target-tenant pushes keep optimistic locking and the other tenant untouched", async () => {
    const ws = await repo.getWorkspace(target);
    const results = await Promise.all(["one", "two"].map(headline => request("/workspace", "PUT", {
      expectedRevision: ws.revision, state: { ...ws.state, site: { ...ws.state.site, headline } }, tenantId: sessionTenant,
    })));
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    await assertWorkspace(results.find(r => r.status === 200)!);
    expect((await repo.getWorkspace(target)).revision).toBe(ws.revision + 1);
  });
});
