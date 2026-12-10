import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { type Role, stateSchema } from "../src/contracts.js";
import { SqliteRepository } from "../src/db/repository.js";

// U-A1 baseline-compatible server suite. The SAME checked-in fixture bytes
// drive this suite and the client suites. Only APIs that exist at locked
// baseline 5aec980 are imported (stateSchema, Role, createBusinessHubServer,
// SqliteRepository); the post-baseline workspaceResponseSchema envelope
// coverage lives in the separate candidate-only contract-v1-envelope.test.ts.
// The identical file is copied to the baseline worktree for behavioral
// fail-before evidence (real HTTP approval / member / tenant assertions).

const FIX = fileURLToPath(new URL("../../fixtures/contract/v1/", import.meta.url));
const load = <T>(name: string): T => JSON.parse(readFileSync(join(FIX, name), "utf8")) as T;
const baseState = load<Record<string, unknown>>("base-state.json");

type StateCase = { id: string; path: string; value?: unknown; remove?: boolean; valid: boolean; transform?: { path: string; equals: unknown }; note?: string };
type ApprovalCase = { id: string; role: Role; auth: "owner" | "cross" | "none"; productId: string; body: Record<string, unknown>; expect: { status: number; code?: string; success?: boolean; noop?: boolean } };
type MemberCase = { id: string; mode: "new" | "existing"; email: string; password?: string; role: Role; expect: { status: number; code?: string; success?: boolean }; login?: { original: string; originalOk: boolean; alternate?: string; alternateOk?: boolean } };

const stateCases = load<StateCase[]>("state-cases.json");
const http = load<{ approval: ApprovalCase[]; members: MemberCase[] }>("http-cases.json");

const clone = <T>(v: T): T => structuredClone(v);
function getPath(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => (acc as Record<string, unknown>)?.[key], obj);
}
function setPath(obj: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split(".");
  let cur: Record<string, unknown> = obj;
  for (const key of keys.slice(0, -1)) cur = cur[key] as Record<string, unknown>;
  cur[keys[keys.length - 1]] = value;
}
function removePath(obj: Record<string, unknown>, path: string): void {
  const keys = path.split(".");
  let cur: Record<string, unknown> = obj;
  for (const key of keys.slice(0, -1)) cur = cur[key] as Record<string, unknown>;
  delete cur[keys[keys.length - 1]];
}
function applyStateCase(c: StateCase): Record<string, unknown> {
  const state = clone(baseState);
  if (c.remove) removePath(state, c.path);
  else setPath(state, c.path, clone(c.value));
  return state;
}
function resolveBody(body: Record<string, unknown>, rev: number): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) {
    out[k] = v === "@rev" ? rev : v === "@revMinus1" ? rev - 1 : v === "@base" ? clone(baseState) : clone(v);
  }
  return out;
}
// The only established state transform is SKU uppercase; the fixture already
// stores uppercase SKUs, so the expected full state equals the fixture bytes.
function expectedFullState(): Record<string, unknown> {
  const s = clone(baseState);
  for (const p of s.products as Array<{ sku: string }>) p.sku = p.sku.toUpperCase();
  return s;
}
function assertCompatFields(state: unknown): void {
  expect(getPath(state, "products.0.media.0.mime")).toBe("image/webp");
  expect(getPath(state, "products.0.media.0.bytes")).toBe(20480);
  expect(getPath(state, "products.0.media.0.width")).toBe(800);
  expect(getPath(state, "products.0.media.0.height")).toBe(600);
  expect(getPath(state, "products.0.compareAtCents")).toBe(3000);
  expect(getPath(state, "site.radiusStyle")).toBe("soft");
  expect(getPath(state, "site.density")).toBe("balanced");
  expect(getPath(state, "site.trustBadges")).toEqual(["Small batch", "Synthetic"]);
  expect(getPath(state, "site.brandStory")).toBe(getPath(baseState, "site.brandStory"));
  expect(getPath(state, "site.faqItems.0.q")).toBe("Is this real?");
  expect(getPath(state, "site.shippingPolicy")).toBe(getPath(baseState, "site.shippingPolicy"));
  expect(getPath(state, "site.externalStoreUrl")).toBe("https://example.test/store");
  expect(getPath(state, "tasks.0.linkedProductId")).toBe("p-draft");
  expect(getPath(state, "tasks.0.linkedView")).toBe("products");
  expect(getPath(state, "tasks.0.dueAt")).toBe("2026-01-02T00:00:00.000Z");
  expect(getPath(state, "runs.0.scannedCount")).toBe(4);
  expect(getPath(state, "runs.0.triggerSource")).toBe("manual");
  expect(getPath(state, "workflows.0.config.lowStockThreshold")).toBe(5);
  expect(getPath(state, "workflows.0.config.intervalMinutes")).toBe(30);
  expect(getPath(state, "releases.0.version")).toBe(1);
  expect(getPath(state, "restoreBackup.targetVersion")).toBe(1);
  expect(getPath(state, "onboarding.completedAt")).toBe("2026-01-01T00:00:00.000Z");
}

describe("U-A1 shared v1 state cases (server schema)", () => {
  for (const c of stateCases) {
    it(`${c.id}: server stateSchema ${c.valid ? "accepts" : "rejects"}`, () => {
      const result = stateSchema.safeParse(applyStateCase(c));
      expect(result.success).toBe(c.valid);
      if (result.success) {
        if (c.transform) expect(getPath(result.data, c.transform.path)).toEqual(c.transform.equals);
        else if (!c.remove) expect(getPath(result.data, c.path)).toEqual(c.value);
        else expect(getPath(result.data, c.path)).toBeUndefined();
      }
    });
  }
});

describe("U-A1 full valid-state compatibility (server parsing)", () => {
  it("stateSchema.parse preserves every fixture field (SKU uppercase transform)", () => {
    const parsed = stateSchema.parse(clone(baseState));
    expect(parsed).toEqual(expectedFullState());
    assertCompatFields(parsed);
  });
});

describe("U-A1 shared HTTP cases against the real server", () => {
  let repo: SqliteRepository;
  let base: string;
  let tenantId: string;
  let actorId: string;
  let token: string;
  let crossToken: string;
  let close: () => Promise<void>;
  let initial: Awaited<ReturnType<SqliteRepository["getWorkspace"]>>;

  beforeEach(async () => {
    repo = new SqliteRepository(":memory:");
    const account = await repo.registerUserWithTenant({
      email: "owner@example.test", password: "SyntheticOwner123!", displayName: "Owner", tenantName: "Synthetic",
    });
    tenantId = account.tenant.id;
    actorId = account.user.id;
    token = await repo.createSession(actorId, tenantId);
    const other = await repo.registerUserWithTenant({
      email: "other@example.test", password: "OtherSynthetic123!", displayName: "Other", tenantName: "Other",
    });
    crossToken = await repo.createSession(other.user.id, other.tenant.id);
    initial = await repo.saveWorkspace({ tenantId, state: clone(baseState) as never, actorId, eventType: "fixture", traceId: "fixture" });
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

  const counts = (tables: string[]) => tables.map(t => repo.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get());
  async function request(path: string, method: string, body: unknown, auth: string) {
    return fetch(`${base}/api/v1/tenants/${tenantId}${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
      body: JSON.stringify(body),
    });
  }
  async function login(email: string, password: string) {
    return fetch(`${base}/api/v1/auth/login`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }),
    });
  }

  it("real HTTP GET /workspace returns the full fixture state (round trip)", async () => {
    expect(initial.state).toEqual(expectedFullState());
    const res = await fetch(`${base}/api/v1/tenants/${tenantId}/workspace`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.revision).toBe(initial.revision);
    expect(json.state).toEqual(expectedFullState());
    assertCompatFields(json.state);
    expect((await repo.getWorkspace(tenantId)).state).toEqual(expectedFullState());
  });

  for (const c of http.approval) {
    it(`approval ${c.id}`, async () => {
      await repo.upsertMemberRole({ tenantId, email: "owner@example.test", role: c.role });
      const auth = c.auth === "owner" ? token : c.auth === "cross" ? crossToken : "";
      const before = counts(["outbox_events", "audit_logs"]);
      const res = await request(`/catalog/products/${c.productId}/approve`, "POST", resolveBody(c.body, initial.revision), auth);
      expect(res.status).toBe(c.expect.status);
      const json = await res.json();
      if (c.expect.code) expect(json.error.code).toBe(c.expect.code);
      if (c.expect.success) {
        if (c.expect.noop) {
          expect(json.revision).toBe(initial.revision);
          expect(await repo.getWorkspace(tenantId)).toEqual(initial);
        } else {
          expect(json.revision).toBe(initial.revision + 1);
          expect(json.state.products.find((p: { id: string }) => p.id === c.productId).status).toBe("ready");
        }
      } else {
        expect(await repo.getWorkspace(tenantId)).toEqual(initial);
        expect(counts(["outbox_events", "audit_logs"])).toEqual(before);
      }
    });
  }

  for (const c of http.members) {
    it(`member ${c.id}`, async () => {
      if (c.mode === "existing") {
        await repo.upsertMemberRole({ tenantId, email: c.email, password: "OriginalPass123!", role: "viewer" });
      }
      const before = counts(["users", "memberships"]);
      const input: Record<string, unknown> = { email: c.email, displayName: "Synthetic Member", role: c.role };
      if ("password" in c) input.password = c.password;
      const res = await request("/memberships", "POST", input, token);
      expect(res.status).toBe(c.expect.status);
      const json = await res.json();
      if (c.expect.code) expect(json.error.code).toBe(c.expect.code);
      if (c.expect.success) {
        if (c.login) {
          expect((await login(c.email, c.login.original)).status).toBe(c.login.originalOk ? 200 : 401);
          if (c.login.alternate !== undefined) {
            expect((await login(c.email, c.login.alternate)).status).toBe(c.login.alternateOk ? 200 : 401);
          }
        }
      } else {
        expect(counts(["users", "memberships"])).toEqual(before);
      }
    });
  }
});