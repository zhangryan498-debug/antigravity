import { describe, expect, it } from "vitest";
import type { CloudSession } from "./cloudClient";
import {
  approveProductInCloud,
  hasUnsyncedLocalChanges,
  isSameCloudSession,
  syncComparableJson,
  UNSYNCED_LOCAL_CHANGES_MESSAGE,
} from "./cloudApproval";
import { createSeed } from "./seed";
import { approveProduct, updateProduct } from "./store";

// U-01 round 2: approve only runs on a synced workspace, and its result
// belongs to the session (token + tenant) it was started for.

const session: CloudSession = {
  token: "test-token",
  user: { id: "u1", email: "fixture@example.test", displayName: "F" },
  tenant: {
    id: "tenant-a",
    slug: "a",
    name: "A",
    dailyBudgetUsdMicros: 0,
    aiCircuitOpen: false,
  },
  role: "reviewer",
  permissions: ["workspace:read", "catalog:approve"],
  revision: 4,
};

type Call = { url: string; method: string; body: unknown };
function routedFetch(
  routes: Record<string, { status: number; body: unknown }>,
  calls: Call[],
) {
  return (async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    calls.push({
      url,
      method,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    });
    const key = Object.keys(routes).find((k) => url.endsWith(k));
    const r = key ? routes[key] : { status: 404, body: {} };
    return new Response(JSON.stringify(r.body), {
      status: r.status,
      headers: { "Content-Type": "application/json" },
    });
  }) as unknown as typeof fetch;
}

function editedLocally() {
  const seed = createSeed();
  const p = seed.products.find((x) => x.id === "p-ceramic")!;
  return updateProduct(seed, "p-ceramic", {
    name: p.name,
    sku: p.sku,
    category: p.category,
    priceCents: p.priceCents + 100,
    stock: p.stock,
    description: p.description,
    seoTitle: p.seoTitle,
  });
}

const workspaceBody = (state: unknown) => ({
  tenant: session.tenant,
  tenantId: session.tenant.id,
  role: "reviewer",
  permissions: session.permissions,
  revision: 4,
  updatedAt: "2026-12-02T00:00:00.000Z",
  state,
});

describe("U-01 round 2: sync comparison", () => {
  it("ignores key order and client-only onboarding metadata", () => {
    const seed = createSeed();
    const reverseKeys = (v: unknown): unknown =>
      Array.isArray(v)
        ? v.map(reverseKeys)
        : v && typeof v === "object"
          ? Object.fromEntries(
              Object.entries(v as Record<string, unknown>)
                .reverse()
                .map(([k, x]) => [k, reverseKeys(x)]),
            )
          : v;
    const reordered = reverseKeys(seed) as ReturnType<typeof createSeed>;
    expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(seed));
    const stamped = { ...seed, onboarding: { seenAt: "2026-12-02T00:00:00Z" } };
    expect(syncComparableJson(stamped)).toBe(syncComparableJson(seed));
    expect(hasUnsyncedLocalChanges(reordered, syncComparableJson(seed))).toBe(
      false,
    );
  });

  it("a local product edit counts as unsynced", () => {
    expect(
      hasUnsyncedLocalChanges(editedLocally(), syncComparableJson(createSeed())),
    ).toBe(true);
  });
});

describe("U-01 round 2: approve is blocked on unsynced local edits", () => {
  it("known snapshot + local edit: no request at all, distinct message", async () => {
    const calls: Call[] = [];
    const res = await approveProductInCloud(session, editedLocally(), "p-ceramic", {
      serverSnapshot: syncComparableJson(createSeed()),
      fetchImpl: routedFetch({}, calls),
    });
    expect(calls).toEqual([]);
    expect(res).toMatchObject({
      kind: "error",
      message: UNSYNCED_LOCAL_CHANGES_MESSAGE,
    });
  });

  it("unknown snapshot: reads the workspace, then blocks without POSTing approve", async () => {
    const calls: Call[] = [];
    const res = await approveProductInCloud(session, editedLocally(), "p-ceramic", {
      fetchImpl: routedFetch(
        { "/workspace": { status: 200, body: workspaceBody(createSeed()) } },
        calls,
      ),
    });
    expect(calls.map((c) => c.method)).toEqual(["GET"]);
    expect(calls.some((c) => c.url.endsWith("/approve"))).toBe(false);
    expect(res.kind).toBe("error");
    if (res.kind === "error") expect(res.message).toBe(UNSYNCED_LOCAL_CHANGES_MESSAGE);
    expect(res.serverState).toBeDefined();
  });

  it("unknown snapshot but in sync: reads the workspace, then approves", async () => {
    const local = createSeed();
    const calls: Call[] = [];
    const res = await approveProductInCloud(session, local, "p-ceramic", {
      fetchImpl: routedFetch(
        {
          "/workspace": { status: 200, body: workspaceBody(local) },
          "/approve": {
            status: 200,
            body: {
              tenantId: session.tenant.id,
              revision: 5,
              updatedAt: "2026-12-02T00:00:00Z",
              state: approveProduct(local, "p-ceramic"),
            },
          },
        },
        calls,
      ),
    });
    expect(calls.map((c) => c.method)).toEqual(["GET", "POST"]);
    expect(calls[1].body).toEqual({ expectedRevision: 4 });
    expect(res.kind).toBe("applied");
  });
});

describe("U-01 round 2: a response belongs to its session", () => {
  const other = { token: "test-token", tenant: { id: "tenant-b" } };
  it("same token and tenant only", () => {
    const bumped: CloudSession = { ...session, revision: 9 };
    expect(isSameCloudSession(session, bumped)).toBe(true);
    expect(isSameCloudSession(session, null)).toBe(false);
    expect(isSameCloudSession(session, other)).toBe(false);
    expect(
      isSameCloudSession(session, { token: "new", tenant: session.tenant }),
    ).toBe(false);
  });
});
