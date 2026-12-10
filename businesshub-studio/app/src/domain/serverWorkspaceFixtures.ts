// U-13 client half of the U-A1 parity fixtures: server workspace payloads the
// client must accept (valid) or reject before replacing local state (invalid).
// All values are synthetic; nothing here is a real tenant or credential.
import { createSeed } from "./seed";
import type { WorkspaceRejectReason } from "./serverWorkspace";

export const FIXTURE_TENANT_ID = "tenant-fixture-a";
export const FIXTURE_OTHER_TENANT_ID = "tenant-fixture-b";

const tenant = (id: string) => ({
  id,
  slug: `${id}-slug`,
  name: `Fixture ${id}`,
  dailyBudgetUsdMicros: 5_000_000,
  aiCircuitOpen: false,
});

/** A complete, valid GET /workspace response for FIXTURE_TENANT_ID (schemaVersion 1). */
export function validWorkspaceRead(): Record<string, unknown> {
  return {
    tenant: tenant(FIXTURE_TENANT_ID),
    tenantId: FIXTURE_TENANT_ID,
    role: "owner",
    permissions: ["workspace:read", "workspace:write"],
    revision: 3,
    updatedAt: "2026-12-01T00:00:00.000Z",
    state: createSeed(),
  };
}

/** A complete, valid write response ({tenantId, revision, updatedAt, state}). */
export function validWorkspaceWrite(): Record<string, unknown> {
  return {
    tenantId: FIXTURE_TENANT_ID,
    revision: 4,
    updatedAt: "2026-12-01T00:00:00.000Z",
    state: createSeed(),
  };
}

type Fixture = {
  name: string;
  payload: () => unknown;
  reason: WorkspaceRejectReason;
};

const withState =
  (
    base: () => Record<string, unknown>,
    patch: (state: Record<string, unknown>) => void,
  ) =>
  () => {
    const p = base();
    const state = structuredClone(p.state) as Record<string, unknown>;
    patch(state);
    return { ...p, state };
  };

export const VALID_WORKSPACE_READ_FIXTURES: {
  name: string;
  payload: () => unknown;
}[] = [
  { name: "seed state, schemaVersion 1", payload: validWorkspaceRead },
  {
    name: "v1 state with only required fields (no restoreBackup/onboarding)",
    payload: withState(validWorkspaceRead, (s) => {
      delete s.restoreBackup;
      delete s.onboarding;
    }),
  },
  {
    name: "empty catalog",
    payload: withState(validWorkspaceRead, (s) => {
      s.products = [];
      s.releases = [];
    }),
  },
];

export const INVALID_WORKSPACE_READ_FIXTURES: Fixture[] = [
  {
    name: "other tenant (tenant.id and tenantId both name it)",
    payload: () => ({
      ...validWorkspaceRead(),
      tenant: tenant(FIXTURE_OTHER_TENANT_ID),
      tenantId: FIXTURE_OTHER_TENANT_ID,
    }),
    reason: "tenant",
  },
  {
    name: "tenant and tenantId missing",
    payload: () => {
      const p = validWorkspaceRead();
      delete p.tenant;
      delete p.tenantId;
      return p;
    },
    reason: "tenant",
  },
  {
    name: "tenantId missing (tenant.id correct)",
    payload: () => {
      const p = validWorkspaceRead();
      delete p.tenantId;
      return p;
    },
    reason: "tenant",
  },
  {
    name: "tenant.id correct but tenantId names another tenant",
    payload: () => ({
      ...validWorkspaceRead(),
      tenantId: FIXTURE_OTHER_TENANT_ID,
    }),
    reason: "tenant",
  },
  {
    name: "tenantId correct but tenant.id names another tenant",
    payload: () => ({
      ...validWorkspaceRead(),
      tenant: tenant(FIXTURE_OTHER_TENANT_ID),
    }),
    reason: "tenant",
  },
  {
    name: "schemaVersion 2",
    payload: withState(validWorkspaceRead, (s) => {
      s.schemaVersion = 2;
    }),
    reason: "version",
  },
  {
    name: "schemaVersion 0 (legacy)",
    payload: withState(validWorkspaceRead, (s) => {
      s.schemaVersion = 0;
    }),
    reason: "version",
  },
  {
    name: "state missing products",
    payload: withState(validWorkspaceRead, (s) => {
      delete s.products;
    }),
    reason: "schema",
  },
  {
    name: "product with negative stock",
    payload: withState(validWorkspaceRead, (s) => {
      const products = s.products as Record<string, unknown>[];
      products[0] = { ...products[0], stock: -1 };
    }),
    reason: "schema",
  },
  {
    name: "state is null",
    payload: () => ({ ...validWorkspaceRead(), state: null }),
    reason: "schema",
  },
  {
    name: "revision 0",
    payload: () => ({ ...validWorkspaceRead(), revision: 0 }),
    reason: "schema",
  },
  {
    name: "unknown role",
    payload: () => ({ ...validWorkspaceRead(), role: "superuser" }),
    reason: "schema",
  },
  {
    name: "not an object",
    payload: () => "<html>502</html>",
    reason: "schema",
  },
  { name: "null body", payload: () => null, reason: "schema" },
];

export const INVALID_WORKSPACE_WRITE_FIXTURES: Fixture[] = [
  {
    name: "write result tenantId missing",
    payload: () => {
      const p = validWorkspaceWrite();
      delete p.tenantId;
      return p;
    },
    reason: "tenant",
  },
  {
    name: "write result tenantId empty",
    payload: () => ({ ...validWorkspaceWrite(), tenantId: "" }),
    reason: "tenant",
  },
  {
    name: "write result tenant.id differs from tenantId",
    payload: () => ({
      ...validWorkspaceWrite(),
      tenant: { id: FIXTURE_OTHER_TENANT_ID },
    }),
    reason: "tenant",
  },
  {
    name: "write result names another tenant",
    payload: () => ({
      ...validWorkspaceWrite(),
      tenantId: FIXTURE_OTHER_TENANT_ID,
    }),
    reason: "tenant",
  },
  {
    name: "write result state schemaVersion 2",
    payload: withState(validWorkspaceWrite, (s) => {
      s.schemaVersion = 2;
    }),
    reason: "version",
  },
  {
    name: "write result missing state",
    payload: () => ({
      tenantId: FIXTURE_TENANT_ID,
      revision: 5,
      updatedAt: "2026-12-01T00:00:00.000Z",
    }),
    reason: "schema",
  },
  {
    name: "write result revision not an integer",
    payload: () => ({ ...validWorkspaceWrite(), revision: "5" }),
    reason: "schema",
  },
];
