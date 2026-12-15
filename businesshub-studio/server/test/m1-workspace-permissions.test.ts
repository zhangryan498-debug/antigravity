import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { type Role, type StudioState } from "../src/contracts.js";
import { SqliteRepository } from "../src/db/repository.js";

import { authorizeWorkspaceChange } from "../src/modules/workspace/permissions.js";

const roles: Role[] = ["owner", "admin", "merchandiser", "editor", "operator", "reviewer", "viewer"];
const managers: Role[] = ["owner", "admin"];
const writers: Role[] = [...managers, "merchandiser", "editor", "operator"];
const catalogWriters: Role[] = [...managers, "merchandiser", "editor"];
const approvers: Role[] = [...managers, "merchandiser"];
const siteWriters: Role[] = [...managers, "editor", "operator"];
const publishers: Role[] = [...managers, "operator"];
const clone = <T>(value: T): T => structuredClone(value);

describe("M1 U-01 semantic workspace authorization", () => {
  let repo: SqliteRepository;
  let base: string;
  let tenantId: string;
  let actorId: string;
  let token: string;
  let close: () => Promise<void>;
  let initial: Awaited<ReturnType<SqliteRepository["getWorkspace"]>>;

  beforeEach(async () => {
    repo = new SqliteRepository(":memory:");
    const account = await repo.registerUserWithTenant({
      email: "gate@example.test", password: "SyntheticOwner123!", displayName: "Gate", tenantName: "Gate",
    });
    tenantId = account.tenant.id;
    actorId = account.user.id;
    token = await repo.createSession(actorId, tenantId);
    const seed = (await repo.getWorkspace(tenantId)).state;
    seed.releases = [2, 1].map(version => ({
      id: `release-${version}`, version, createdAt: "2026-01-01T00:00:00.000Z",
      site: { ...clone(seed.site), brand: `Historical ${version}`, generated: true },
      products: clone(seed.products.filter(p => p.status === "ready")),
    }));
    initial = await repo.saveWorkspace({ tenantId, state: seed, actorId, eventType: "fixture", traceId: "fixture" });
    const server = createBusinessHubServer({
      repo, appEnv: "development", providerConfig: {},
      fetchImpl: async () => { throw new Error("Outbound calls forbidden"); },
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = async () => {
      await new Promise<void>(resolve => server.close(() => resolve()));
      await repo.close();
    };
  });
  afterEach(async () => { await close(); });

  async function asRole(role: Role) {
    await repo.upsertMemberRole({ tenantId, email: "gate@example.test", role });
  }
  async function request(path: string, method: string, body: unknown, auth = token) {
    return fetch(`${base}/api/v1/tenants/${tenantId}${path}`, {
      method, headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
      body: JSON.stringify(body),
    });
  }
  function counts() {
    return ["outbox_events", "audit_logs"].map(table => repo.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get());
  }

  function write(path: string, state: StudioState, revision: number) {
    return path === "/workspace"
      ? request(path, "PUT", { state, expectedRevision: revision })
      : request(path, "POST", { state });
  }

  async function fixture(state: StudioState) {
    return repo.saveWorkspace({ tenantId, actorId, state, eventType: "fixture", traceId: "fixture" });
  }

  function duplicateTasks(state: StudioState) {
    return ["missing-a", "missing-b"].map(linkedProductId => ({ ...state.tasks[0], linkedProductId }));
  }

  it("allows each stored stale assignment once when task IDs collide", () => {
    const current = clone(initial.state);
    current.tasks = duplicateTasks(current);
    const next = clone(current);
    next.tasks.reverse();
    expect(() => authorizeWorkspaceChange("owner", current, next)).not.toThrow();
    for (const task of current.tasks) {
      expect(() => authorizeWorkspaceChange("owner", current, { ...next, tasks: [...next.tasks, task] }))
        .toThrowError(expect.objectContaining({ statusCode: 422, code: "VALIDATION_FAILED" }));
    }
  });

  for (const path of ["/workspace", "/migrate/import-backup"]) {
    it(`${path} rejects new and retargeted absent product IDs, including empty IDs`, async () => {
      for (const id of ["outside-catalog", ""]) {
        for (const newTask of [true, false]) {
          const state = clone(initial.state);
          const task = newTask ? { ...state.tasks[0], id: "additional-task" } : state.tasks[0];
          task.linkedProductId = id;
          if (newTask) state.tasks.push(task);
          const response = await write(path, state, initial.revision);
          expect(response.status).toBe(422);
          expect((await response.json()).error.code).toBe("VALIDATION_FAILED");
          expect(await repo.getWorkspace(tenantId)).toEqual(initial);
        }
      }
    });

    it(`${path} denies duplicate rows before product validation`, async () => {
      const state = clone(initial.state);
      state.tasks = duplicateTasks(state);
      const stored = await fixture(state);
      for (const tasks of [state.tasks, [...state.tasks, state.tasks[0]]]) {
        const response = await write(path, { ...state, tasks }, stored.revision);
        expect(response.status).toBe(403);
        expect((await response.json()).error).toMatchObject({ code: "PERMISSION_DENIED", message: "Scoped records are read-only" });
        expect(await repo.getWorkspace(tenantId)).toEqual(stored);
      }
    });
  }

  it("accepts draft, same-write and empty product IDs, and clearing a link", async () => {
    const state = clone(initial.state);
    const draft = state.products.find(product => product.status === "draft")!;
    let revision = initial.revision;
    for (const id of [draft.id, "new-product", "", undefined]) {
      if (id !== undefined && id !== draft.id) state.products.push({ ...draft, id });
      if (id === undefined) delete state.tasks[0].linkedProductId;
      else state.tasks[0].linkedProductId = id;
      const response = await write("/workspace", state, revision);
      expect(response.status).toBe(200);
      expect(await repo.getWorkspace(tenantId)).toMatchObject({ revision: ++revision });
      expect((await repo.getWorkspace(tenantId)).state).toEqual(state);
    }
  });

  it("preserves stored sibling tasks and historical references across deletion and unrelated edits", async () => {
    const state = clone(initial.state);
    const id = state.releases[0].products[0].id;
    state.tasks[0].linkedProductId = id;
    state.tasks.push({ ...state.tasks[0], id: "sibling-task", linkedSiteId: "sibling" });
    state.runs.push({ id: "history", title: "History", workflowId: "deleted-workflow", taskIds: ["deleted-task"],
      createdAt: "2026-01-01", createdTasks: 1 });
    state.restoreBackup = { savedAt: "2026-01-01", targetVersion: 1, site: { ...clone(state.site), productIds: [id] } };
    const stored = await fixture(state);
    const expected = clone(stored.state);
    expected.products = expected.products.filter(product => product.id !== id);
    expected.site.productIds = expected.site.productIds.filter(productId => productId !== id);
    let revision = stored.revision;
    for (const editTitle of [false, true]) {
      if (editTitle) expected.tasks[0].title = "Unrelated edit";
      const submitted = clone(expected);
      submitted.tasks = submitted.tasks.filter(task => task.id !== "sibling-task");
      const response = await write("/workspace", submitted, revision);
      expect(response.status).toBe(200);
      const actual = await repo.getWorkspace(tenantId);
      expect(actual.revision).toBe(++revision);
      expect(actual.state).toEqual(expected);
    }
  });

  it("preserves permission and immutable-history errors for edits with invalid links", async () => {
    const state = clone(initial.state);
    state.tasks[0].linkedProductId = "outside-catalog";
    state.releases[0].site.brand = "Tampered";
    const immutable = await write("/workspace", state, initial.revision);
    expect(immutable.status).toBe(403);
    expect((await immutable.json()).error.code).toBe("RELEASE_HISTORY_IMMUTABLE");
    expect(await repo.getWorkspace(tenantId)).toEqual(initial);
    state.releases = clone(initial.state.releases);
    await asRole("operator");
    state.products.find(product => product.status === "review")!.status = "ready";
    const forbidden = await write("/workspace", state, initial.revision);
    expect(forbidden.status).toBe(403);
    expect((await forbidden.json()).error.code).toBe("PERMISSION_DENIED");
    expect(await repo.getWorkspace(tenantId)).toEqual(initial);
  });

  const cases: Array<{ name: string; allowed: Role[]; mutate: (state: StudioState) => void }> = [
    { name: "unchanged workspace", allowed: writers, mutate: () => {} },
    { name: "draft content", allowed: catalogWriters, mutate: s => { s.products.find(p => p.status === "draft")!.name = "Edited draft"; } },
    { name: "new draft", allowed: catalogWriters, mutate: s => { s.products.push({ ...s.products[0], id: "new", sku: "NEW", status: "draft" }); } },
    { name: "approval", allowed: approvers, mutate: s => { s.products.find(p => p.status === "review")!.status = "ready"; } },
    { name: "ready content stays approved", allowed: approvers, mutate: s => { s.products.find(p => p.status === "ready")!.priceCents++; } },
    { name: "new already-approved product", allowed: approvers, mutate: s => { s.products.push({ ...s.products[0], id: "new", sku: "NEW", status: "ready" }); } },
    { name: "same-length replacement", allowed: managers, mutate: s => { s.products[0] = { ...s.products[0], id: "replacement" }; } },
    { name: "product removal", allowed: managers, mutate: s => { s.products.pop(); } },
    { name: "product order", allowed: catalogWriters, mutate: s => { s.products.reverse(); } },
    { name: "site edit", allowed: siteWriters, mutate: s => { s.site.headline = "Edited headline"; } },
    { name: "newest-first publish", allowed: publishers, mutate: s => { s.releases.unshift({ ...clone(s.releases[0]), id: "release-3", version: 3, site: clone(s.site) }); } },
    { name: "rollback backup marker", allowed: managers, mutate: s => { s.restoreBackup = { savedAt: "2026-01-01", targetVersion: 1, site: clone(s.site) }; } },
    { name: "site content matching a historical release", allowed: siteWriters, mutate: s => { s.site = clone(s.releases[1].site); } },
    { name: "workflow edit", allowed: publishers, mutate: s => { s.workflows[0].enabled = false; } },
    { name: "run edit", allowed: publishers, mutate: s => { s.runs.push({ id: "run", workflowId: "stock", title: "Run", createdAt: "2026-01-01", createdTasks: 0 }); } },
    { name: "task edit", allowed: writers, mutate: s => { s.tasks[0].state = "done"; } },
  ];
  for (const testCase of cases) {
    for (const role of roles) {
      it(`${role}: ${testCase.name}`, async () => {
        await asRole(role);
        const state = clone(initial.state);
        testCase.mutate(state);
        const beforeCounts = counts();
        const response = await request("/workspace", "PUT", { expectedRevision: initial.revision, state, action: "harmless.label" });
        const allowed = testCase.allowed.includes(role);
        expect(response.status).toBe(allowed ? 200 : 403);
        if (allowed) {
          if (testCase.name === "same-length replacement" || testCase.name === "product removal") {
            const expected = clone(state);
            const submittedIds = new Set(state.products.map(product => product.id));
            const deletedIds = initial.state.products.map(product => product.id).filter(id => !submittedIds.has(id));
            expected.site.productIds = expected.site.productIds.filter(id => !deletedIds.includes(id));
            expect((await response.json()).state).toEqual(expected);
            expect((await repo.getWorkspace(tenantId)).state).toEqual(expected);
          } else {
            expect((await response.json()).state).toEqual(state);
          }
          expect((await repo.getWorkspace(tenantId)).revision).toBe(initial.revision + 1);
        } else {
          const error = (await response.json()).error;
          expect(error.code).toBe("PERMISSION_DENIED");
          if (testCase.name === "rollback backup marker" && writers.includes(role)) {
            expect(error.details.deniedAreas).toContain("release:rollback");
          }
          expect(await repo.getWorkspace(tenantId)).toEqual(initial);
          expect(counts()).toEqual(beforeCounts);
        }
      });
    }
  }

  for (const role of ["editor", "operator"] as const) {
    it(`${role}: can undo own site edit after publishing`, async () => {
      const published = clone(initial.state);
      published.releases.unshift({
        ...clone(published.releases[0]), id: "release-3", version: 3, site: clone(published.site),
      });
      const publishResponse = await request("/workspace", "PUT", {
        expectedRevision: initial.revision, state: published,
      });
      expect(publishResponse.status).toBe(200);
      const publishResult = await publishResponse.json();

      await asRole(role);
      const edited = clone(published);
      edited.site.headline = "Edited after publishing";
      const editResponse = await request("/workspace", "PUT", {
        expectedRevision: publishResult.revision, state: edited,
      });
      expect(editResponse.status).toBe(200);
      const editResult = await editResponse.json();

      const undoResponse = await request("/workspace", "PUT", {
        expectedRevision: editResult.revision, state: published,
      });
      expect(undoResponse.status).toBe(200);
      const undoResult = await undoResponse.json();
      expect(undoResult.state).toEqual(published);
      expect(undoResult.revision).toBe(initial.revision + 3);
      expect((await repo.getWorkspace(tenantId)).state).toEqual(published);
    });
  }

  for (const change of ["rewrite", "remove", "reorder", "append-at-end"] as const) {
    it(`owner cannot ${change} historical releases`, async () => {
      const state = clone(initial.state);
      if (change === "rewrite") state.releases[0].site.brand = "Tampered";
      if (change === "remove") state.releases.pop();
      if (change === "reorder") state.releases.reverse();
      if (change === "append-at-end") state.releases.push({ ...clone(state.releases[0]), id: "third", version: 3 });
      const response = await request("/workspace", "PUT", { expectedRevision: initial.revision, state });
      expect(response.status).toBe(403);
      expect((await response.json()).error.code).toBe("RELEASE_HISTORY_IMMUTABLE");
      expect(await repo.getWorkspace(tenantId)).toEqual(initial);
    });
  }
  it("backup import cannot bypass immutable release history", async () => {
    const state = clone(initial.state);
    state.releases = [];
    const response = await request("/migrate/import-backup", "POST", { state });
    expect(response.status).toBe(403);
    expect(await repo.getWorkspace(tenantId)).toEqual(initial);
  });
  it("reports denied permission areas without trusting the action label", async () => {
    await asRole("operator");
    const state = clone(initial.state);
    state.products.find(p => p.status === "review")!.status = "ready";
    const response = await request("/workspace", "PUT", { expectedRevision: initial.revision, state, action: "site.updated" });
    expect(response.status).toBe(403);
    expect((await response.json()).error.details.deniedAreas).toEqual(["catalog:approve"]);
  });
  it("rejects duplicate product and release IDs", async () => {
    for (const area of ["products", "releases"] as const) {
      const state = clone(initial.state);
      state[area][1].id = state[area][0].id;
      expect((await request("/workspace", "PUT", { expectedRevision: initial.revision, state })).status).toBe(422);
      expect(await repo.getWorkspace(tenantId)).toEqual(initial);
    }
  });

  for (const role of roles) {
    it(`${role}: dedicated approval requires only catalog:approve`, async () => {
      await asRole(role);
      const target = initial.state.products.find(p => p.status === "review")!;
      const response = await request(`/catalog/products/${target.id}/approve`, "POST", { expectedRevision: initial.revision });
      const allowed = [...approvers, "reviewer"].includes(role);
      expect(response.status).toBe(allowed ? 200 : 403);
      if (allowed) {
        const result = await response.json();
        const expected = clone(initial.state);
        const product = expected.products.find(p => p.id === target.id)!;
        product.status = "ready";
        product.updatedAt = result.state.products.find((p: { id: string }) => p.id === target.id).updatedAt;
        expect(result.state).toEqual(expected);
        expect(result.revision).toBe(initial.revision + 1);
        expect(typeof result.updatedAt).toBe("string");
      } else expect(await repo.getWorkspace(tenantId)).toEqual(initial);
    });
  }
  it("approval rejects missing authentication, cross-tenant sessions, stale revisions, extra fields and unapprovable products", async () => {
    const path = "/catalog/products/p-kuro/approve";
    expect((await request(path, "POST", { expectedRevision: initial.revision }, "")).status).toBe(401);
    const other = await repo.registerUserWithTenant({ email: "other@example.test", password: "OtherSynthetic123!", displayName: "Other", tenantName: "Other" });
    const otherToken = await repo.createSession(other.user.id, other.tenant.id);
    const cross = await request(path, "POST", { expectedRevision: initial.revision }, otherToken);
    expect(cross.status).toBe(403);
    expect((await cross.json()).error.code).toBe("TENANT_ACCESS_DENIED");
    const target = initial.state.products.find(p => p.status === "review")!.id;
    const realPath = `/catalog/products/${target}/approve`;
    const stale = await request(realPath, "POST", { expectedRevision: initial.revision - 1 });
    expect(stale.status).toBe(409);
    expect((await stale.json()).error.currentRevision).toBe(initial.revision);
    for (const body of [{}, { expectedRevision: 0 }, { expectedRevision: 1.5 }, { expectedRevision: initial.revision, status: "ready" }, { expectedRevision: initial.revision, state: initial.state }]) {
      expect((await request(realPath, "POST", body)).status).toBe(422);
    }
    const missing = await request("/catalog/products/missing/approve", "POST", { expectedRevision: initial.revision });
    expect(missing.status).toBe(404);
    expect((await missing.json()).error.code).toBe("PRODUCT_NOT_FOUND");
    const invalid = await request("/catalog/products/p-shirt/approve", "POST", { expectedRevision: initial.revision });
    expect(invalid.status).toBe(422);
    expect((await invalid.json()).error.code).toBe("PRODUCT_NOT_APPROVABLE");
    expect(await repo.getWorkspace(tenantId)).toEqual(initial);
  });
  it("parallel approvals use compare-and-swap; a repeated ready approval is a no-op", async () => {
    const id = initial.state.products.find(p => p.status === "review")!.id;
    const path = `/catalog/products/${id}/approve`;
    const responses = await Promise.all([1, 2].map(() => request(path, "POST", { expectedRevision: initial.revision })));
    expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
    const approved = await repo.getWorkspace(tenantId);
    const beforeCounts = counts();
    expect((await request(path, "POST", { expectedRevision: approved.revision })).status).toBe(200);
    expect(await repo.getWorkspace(tenantId)).toEqual(approved);
    expect(counts()).toEqual(beforeCounts);
  });
});
