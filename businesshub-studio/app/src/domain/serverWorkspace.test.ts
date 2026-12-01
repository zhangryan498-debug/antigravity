import { describe, expect, it } from "vitest";
import {
  actOnSuggestion,
  fetchWorkspace,
  pullShopifyCatalogApi,
  pushWorkspace,
  type CloudSession,
} from "./cloudClient";
import { createSeed } from "./seed";
import {
  validateServerWorkspace,
  validateServerWorkspaceWrite,
  WORKSPACE_REJECTED_PREFIX,
  WorkspaceRejectedError,
} from "./serverWorkspace";
import {
  FIXTURE_OTHER_TENANT_ID,
  FIXTURE_TENANT_ID,
  INVALID_WORKSPACE_READ_FIXTURES,
  INVALID_WORKSPACE_WRITE_FIXTURES,
  VALID_WORKSPACE_READ_FIXTURES,
  validWorkspaceRead,
  validWorkspaceWrite,
} from "./serverWorkspaceFixtures";

const session: CloudSession = {
  token: "fixture-token",
  user: { id: "u1", email: "owner@fixture.example", displayName: "Owner" },
  tenant: {
    id: FIXTURE_TENANT_ID,
    slug: "a",
    name: "A",
    dailyBudgetUsdMicros: 1,
    aiCircuitOpen: false,
  },
  role: "owner",
  permissions: ["workspace:read", "workspace:write"],
  revision: 3,
};

const fetchReturning = (body: unknown): typeof fetch =>
  (async () =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })) as typeof fetch;

describe("U-13 validateServerWorkspace (fixtures)", () => {
  it.each(VALID_WORKSPACE_READ_FIXTURES)("accepts: $name", ({ payload }) => {
    const p = payload();
    const v = validateServerWorkspace(p, FIXTURE_TENANT_ID);
    expect(v.ok).toBe(true);
    // Accepted payload is returned as received (byte-for-byte state).
    if (v.ok) expect(JSON.stringify(v.workspace)).toBe(JSON.stringify(p));
  });

  it.each(INVALID_WORKSPACE_READ_FIXTURES)(
    "rejects ($reason): $name",
    ({ payload, reason }) => {
      const v = validateServerWorkspace(payload(), FIXTURE_TENANT_ID);
      expect(v.ok).toBe(false);
      if (!v.ok) {
        expect(v.error.reason).toBe(reason);
        expect(v.error.message.startsWith(WORKSPACE_REJECTED_PREFIX)).toBe(
          true,
        );
      }
    },
  );

  it("accepts a valid write result and rejects bad ones", () => {
    expect(
      validateServerWorkspaceWrite(validWorkspaceWrite(), FIXTURE_TENANT_ID).ok,
    ).toBe(true);
    // tenant.id alongside tenantId is accepted when both name the session's tenant.
    expect(
      validateServerWorkspaceWrite(
        { ...validWorkspaceWrite(), tenant: { id: FIXTURE_TENANT_ID } },
        FIXTURE_TENANT_ID,
      ).ok,
    ).toBe(true);
    for (const f of INVALID_WORKSPACE_WRITE_FIXTURES) {
      const v = validateServerWorkspaceWrite(f.payload(), FIXTURE_TENANT_ID);
      expect(v.ok, f.name).toBe(false);
      if (!v.ok) expect(v.error.reason, f.name).toBe(f.reason);
    }
  });
});

describe("U-13 cloud client validates before returning a workspace", () => {
  it("fetchWorkspace rejects a workspace that belongs to another tenant", async () => {
    const other = {
      ...validWorkspaceRead(),
      tenant: { ...session.tenant, id: FIXTURE_OTHER_TENANT_ID },
      tenantId: FIXTURE_OTHER_TENANT_ID,
    };
    await expect(
      fetchWorkspace(session, "", fetchReturning(other)),
    ).rejects.toBeInstanceOf(WorkspaceRejectedError);
  });

  it("fetchWorkspace rejects a schema-invalid state", async () => {
    const bad = { ...validWorkspaceRead(), state: { schemaVersion: 1 } };
    await expect(
      fetchWorkspace(session, "", fetchReturning(bad)),
    ).rejects.toMatchObject({ reason: "schema" });
  });

  it("fetchWorkspace returns a valid v1 workspace unchanged", async () => {
    const ok = validWorkspaceRead();
    const ws = await fetchWorkspace(session, "", fetchReturning(ok));
    expect(ws.revision).toBe(3);
    expect(ws.state.products.length).toBe(createSeed().products.length);
  });

  it("pushWorkspace rejects an invalid write result", async () => {
    await expect(
      pushWorkspace(
        session,
        createSeed(),
        3,
        "sync",
        "",
        fetchReturning({
          tenantId: FIXTURE_TENANT_ID,
          revision: 4,
          state: { schemaVersion: 2 },
        }),
      ),
    ).rejects.toMatchObject({ reason: "version" });
  });

  it("actOnSuggestion validates an attached workspace", async () => {
    await expect(
      actOnSuggestion(session, "s1", "accept", {
        fetchImpl: fetchReturning({
          suggestion: { id: "s1" },
          workspace: { tenantId: FIXTURE_TENANT_ID, revision: 4, state: null },
        }),
      }),
    ).rejects.toBeInstanceOf(WorkspaceRejectedError);
  });

  it("pushWorkspace rejects a write result without tenantId", async () => {
    const noTenant = validWorkspaceWrite();
    delete noTenant.tenantId;
    await expect(
      pushWorkspace(session, createSeed(), 3, "sync", "", fetchReturning(noTenant)),
    ).rejects.toMatchObject({ reason: "tenant" });
  });

  it("pushWorkspace accepts a write result with the session's tenantId", async () => {
    const ws = await pushWorkspace(
      session,
      createSeed(),
      3,
      "sync",
      "",
      fetchReturning(validWorkspaceWrite()),
    );
    expect(ws.tenantId).toBe(FIXTURE_TENANT_ID);
    expect(ws.revision).toBe(4);
  });

  it("Shopify pull validates its workspace", async () => {
    await expect(
      pullShopifyCatalogApi(
        session,
        "",
        fetchReturning({
          importedCount: 0,
          updatedCount: 0,
          conflictCount: 0,
          mappings: [],
          workspace: {
            ...validWorkspaceWrite(),
            tenantId: FIXTURE_OTHER_TENANT_ID,
          },
        }),
      ),
    ).rejects.toMatchObject({ reason: "tenant" });
  });
});
