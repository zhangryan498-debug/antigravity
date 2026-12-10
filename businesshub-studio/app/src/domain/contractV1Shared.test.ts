import { describe, expect, it } from "vitest";
import { stateSchema } from "./model";
import {
  CloudApiError,
  fetchWorkspace,
  loginTenant,
  upsertMember,
  type CloudSession,
} from "./cloudClient";
import baseStateJson from "../../../fixtures/contract/v1/base-state.json";
import stateCasesJson from "../../../fixtures/contract/v1/state-cases.json";
import wsCasesJson from "../../../fixtures/contract/v1/workspace-cases.json";
import httpCasesJson from "../../../fixtures/contract/v1/http-cases.json";

// U-A1 shared client suite (baseline-compatible). Imports ONLY APIs that exist
// at locked baseline 5aec980 (model.stateSchema; cloudClient fetchWorkspace /
// upsertMember / loginTenant / CloudApiError) and the SAME checked-in fixture
// bytes as the server suite, via direct JSON imports (resolveJsonModule). The
// identical file is copied to the baseline worktree for behavioral fail-before
// evidence. State/version/tenant cases are behavioral regressions (baseline
// fetchWorkspace does not validate); pure compatibility rows are controls.

const baseState = baseStateJson as unknown as Record<string, unknown>;
type StateCase = { id: string; path: string; value?: unknown; remove?: boolean; valid: boolean; transform?: { path: string; equals: unknown }; note?: string };
type WsCase = { id: string; kind: "read" | "write"; expectedTenantId: string; client: { ok: boolean; reason?: string }; server: { ok: boolean }; payload: Record<string, unknown> };
type ApprovalCase = { id: string; role: string; auth: string; productId: string; body: Record<string, unknown>; expect: { status: number; code?: string; success?: boolean; noop?: boolean } };
type MemberCase = { id: string; mode: "new" | "existing"; email: string; password?: string; role: string; expect: { status: number; code?: string; success?: boolean } };
const stateCases = stateCasesJson as unknown as StateCase[];
const wsCases = wsCasesJson as unknown as WsCase[];
const http = httpCasesJson as unknown as { approval: ApprovalCase[]; members: MemberCase[] };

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
function resolveWsPayload(c: WsCase): Record<string, unknown> {
  const payload = clone(c.payload);
  const state = payload.state;
  if (state === "@base") payload.state = clone(baseState);
  else if (state && typeof state === "object" && "fromCase" in (state as Record<string, unknown>)) {
    const ref = state as { fromCase: string };
    const sc = stateCases.find(x => x.id === ref.fromCase);
    if (!sc) throw new Error(`unknown state case ${ref.fromCase}`);
    payload.state = applyStateCase(sc);
  }
  return payload;
}
function session(tenantId: string): CloudSession {
  return {
    token: "synthetic-token",
    user: { id: "u-syn", email: "owner@example.test", displayName: "Owner" },
    tenant: { id: tenantId, slug: "syn", name: "Synthetic", dailyBudgetUsdMicros: 0, aiCircuitOpen: false },
    role: "owner",
    permissions: ["workspace:read", "tenant:manage"],
  };
}
function fakeFetch(status: number, payload: unknown): typeof fetch {
  return (async () => ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => payload,
  })) as unknown as typeof fetch;
}

describe("U-A1 shared v1 state cases (client schema)", () => {
  for (const c of stateCases) {
    it(`${c.id}: client stateSchema ${c.valid ? "accepts" : "rejects"}`, () => {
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

describe("U-A1 shared member error cases (client error mapping)", () => {
  for (const c of http.members) {
    it(`${c.id}: upsertMember maps ${c.expect.status}`, async () => {
      const input: { email: string; displayName?: string; password?: string; role: CloudSession["role"] } = {
        email: c.email, displayName: "Synthetic Member", role: c.role as CloudSession["role"],
      };
      if ("password" in c) input.password = c.password;
      const payload = c.expect.success
        ? { member: { userId: "u-syn", email: c.email, displayName: "Synthetic Member", role: c.role } }
        : { error: { code: c.expect.code ?? "UNKNOWN", message: "synthetic fixture error" } };
      const call = upsertMember(session("t-syn"), input, "", fakeFetch(c.expect.status, payload));
      if (c.expect.success) {
        await expect(call).resolves.toMatchObject({ member: { email: c.email } });
      } else {
        const err = await call.catch((e: unknown) => e);
        expect(err).toBeInstanceOf(CloudApiError);
        expect((err as CloudApiError).statusCode).toBe(c.expect.status);
        expect((err as CloudApiError).code).toBe(c.expect.code);
      }
    });
  }
});

describe("U-A1 shared workspace cases (client fetchWorkspace validation)", () => {
  for (const c of wsCases.filter(x => x.kind === "read")) {
    it(`${c.id}: fetchWorkspace ${c.client.ok ? "accepts" : "rejects"}`, async () => {
      const payload = resolveWsPayload(c);
      const call = fetchWorkspace(session(c.expectedTenantId), "", fakeFetch(200, payload));
      if (c.client.ok) {
        const ws = await call;
        expect(ws.state).toEqual(payload.state);
        expect(ws.revision).toBe(payload.revision);
      } else {
        await expect(call).rejects.toThrow();
      }
    });
  }
});

describe("U-A1 full valid-state compatibility (client consumer)", () => {
  it("fetchWorkspace returns every fixture field unchanged", async () => {
    const payload = {
      tenantId: "t-syn",
      tenant: { id: "t-syn", slug: "syn", name: "Synthetic", dailyBudgetUsdMicros: 0, aiCircuitOpen: false },
      role: "owner", permissions: ["workspace:read"], revision: 3,
      updatedAt: "2026-01-01T00:00:00.000Z", state: clone(baseState),
    };
    const ws = await fetchWorkspace(session("t-syn"), "", fakeFetch(200, payload));
    expect(ws.state).toEqual(baseState);
    expect(ws.revision).toBe(3);
    // Named compatibility fields survive the client consumer path.
    expect(getPath(ws.state, "products.0.media.0.bytes")).toBe(20480);
    expect(getPath(ws.state, "site.faqItems.0.q")).toBe("Is this real?");
    expect(getPath(ws.state, "site.brandStory")).toBe(getPath(baseState, "site.brandStory"));
    expect(getPath(ws.state, "site.shippingPolicy")).toBe(getPath(baseState, "site.shippingPolicy"));
    expect(getPath(ws.state, "tasks.0.linkedProductId")).toBe("p-draft");
    expect(getPath(ws.state, "tasks.0.dueAt")).toBe("2026-01-02T00:00:00.000Z");
    expect(getPath(ws.state, "runs.0.scannedCount")).toBe(4);
    expect(getPath(ws.state, "runs.0.triggerSource")).toBe("manual");
    expect(getPath(ws.state, "workflows.0.config.intervalMinutes")).toBe(30);
    expect(getPath(ws.state, "releases.0.version")).toBe(1);
    expect(getPath(ws.state, "restoreBackup.targetVersion")).toBe(1);
    expect(getPath(ws.state, "onboarding.completedAt")).toBe("2026-01-01T00:00:00.000Z");
  });
});

describe("U-A1 shared approval error contract (client error mapping)", () => {
  // Synthetic client response mapping driven by the SAME checked-in approval
  // rows the server suite exercises over real HTTP. The client error mapper is
  // endpoint-agnostic; here it is fed the batch's status/code pairs through a
  // baseline-existing call (loginTenant). This is NOT proof the server produced
  // these responses from a real approval request -- that proof lives in
  // server/test/contract-v1.test.ts.
  for (const c of http.approval.filter(x => x.expect.code)) {
    it(`${c.id}: client maps ${c.expect.code} (${c.expect.status})`, async () => {
      const payload = { error: { code: c.expect.code, message: "synthetic fixture error" } };
      const err = await loginTenant(
        { email: "owner@example.test", password: "SyntheticOwner123!" },
        "",
        fakeFetch(c.expect.status, payload),
      ).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(CloudApiError);
      expect((err as CloudApiError).statusCode).toBe(c.expect.status);
      expect((err as CloudApiError).code).toBe(c.expect.code);
    });
  }
});

describe("U-A1 shared role coverage (fixture cross-check)", () => {
  it("approval batch covers every valid workspace role", () => {
    const wsRoles = wsCases
      .filter(c => c.id.startsWith("ws-role-") && c.client.ok)
      .map(c => (c.payload as { role: string }).role);
    const approvalRoles = new Set(http.approval.map(c => c.role));
    expect(new Set(wsRoles).size).toBe(7);
    for (const role of wsRoles) expect(approvalRoles.has(role)).toBe(true);
  });
});