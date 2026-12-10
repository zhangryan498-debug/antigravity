import { describe, expect, it } from "vitest";
import { cloudRoleSchema, validateServerWorkspace, validateServerWorkspaceWrite } from "./serverWorkspace";
import { approveProductOnServer, CloudApiError, upsertMember, type CloudSession } from "./cloudClient";
import baseStateJson from "../../../fixtures/contract/v1/base-state.json";
import stateCasesJson from "../../../fixtures/contract/v1/state-cases.json";
import wsCasesJson from "../../../fixtures/contract/v1/workspace-cases.json";
import httpCasesJson from "../../../fixtures/contract/v1/http-cases.json";

// U-A1 CANDIDATE-ONLY client suite. serverWorkspace validation and
// approveProductOnServer were introduced AFTER baseline 5aec980 (U-13 / U-01),
// so this file is NOT part of the fail-before copy: copying it to the baseline
// would fail on absent modules, which the acceptance forbids. It consumes the
// SAME checked-in fixture bytes as the shared suites. Approval success/error
// expectations and the seven-role coverage are driven by the shared JSON rows,
// not hardcoded here. The approveProductOnServer responses below are SYNTHETIC
// (a recording fetch returns the batch's status/code); real approval HTTP
// behavior is proven separately by server/test/contract-v1.test.ts.

const baseState = baseStateJson as unknown as Record<string, unknown>;
type StateCase = { id: string; path: string; value?: unknown; remove?: boolean; valid: boolean };
type WsCase = { id: string; kind: "read" | "write"; expectedTenantId: string; client: { ok: boolean; reason?: string }; server: { ok: boolean }; payload: Record<string, unknown> };
type ApprovalCase = { id: string; role: string; auth: string; productId: string; body: Record<string, unknown>; expect: { status: number; code?: string; success?: boolean; noop?: boolean } };
type MemberCase = { id: string; mode: "new" | "existing"; email: string; password?: string; role: string; expect: { status: number; code?: string; success?: boolean } };
const stateCases = stateCasesJson as unknown as StateCase[];
const wsCases = wsCasesJson as unknown as WsCase[];
const http = httpCasesJson as unknown as { approval: ApprovalCase[]; members: MemberCase[] };

const clone = <T>(v: T): T => structuredClone(v);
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
    role: "reviewer",
    permissions: ["workspace:read", "catalog:approve"],
  };
}

describe("U-A1 workspace envelope cases (client validation)", () => {
  for (const c of wsCases) {
    it(`${c.id}: client ${c.kind} validation ${c.client.ok ? "accepts" : "rejects"}`, () => {
      const payload = resolveWsPayload(c);
      const result = c.kind === "read"
        ? validateServerWorkspace(payload, c.expectedTenantId)
        : validateServerWorkspaceWrite(payload, c.expectedTenantId);
      expect(result.ok).toBe(c.client.ok);
      if (!result.ok && c.client.reason) expect(result.error.reason).toBe(c.client.reason);
    });
  }
});

describe("U-A1 seven roles (client cloudRoleSchema, fixture-driven)", () => {
  const validRoles = wsCases
    .filter(c => c.id.startsWith("ws-role-") && c.client.ok)
    .map(c => (c.payload as { role: string }).role);
  const invalidRoles = wsCases
    .filter(c => c.id.startsWith("ws-role-") && !c.client.ok)
    .map(c => (c.payload as { role: string }).role);
  for (const role of validRoles) {
    it(`accepts ${role}`, () => {
      expect(cloudRoleSchema.safeParse(role).success).toBe(true);
    });
  }
  for (const role of invalidRoles) {
    it(`rejects ${role}`, () => {
      expect(cloudRoleSchema.safeParse(role).success).toBe(false);
    });
  }
});

describe("U-A1 approval client (approveProductOnServer, shared rows)", () => {
  function recordingFetch(status: number, payload: unknown, seen: { body?: unknown }) {
    return (async (_url: string, init?: { body?: string }) => {
      seen.body = init?.body === undefined ? undefined : JSON.parse(init.body);
      return { ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => payload };
    }) as unknown as typeof fetch;
  }
  const writePayload = { tenantId: "t-syn", revision: 4, updatedAt: "2026-01-01T00:00:00.000Z", state: clone(baseState) };
  const expectedRevision = 3;

  it("sends a strict {expectedRevision} body and validates the write", async () => {
    const seen: { body?: unknown } = {};
    const ws = await approveProductOnServer(session("t-syn"), "p-review", expectedRevision, "", recordingFetch(200, writePayload, seen));
    expect(seen.body).toEqual({ expectedRevision });
    expect(ws.state).toEqual(writePayload.state);
    expect(ws.revision).toBe(4);
  });
  it("rejects a write whose tenant does not match the session", async () => {
    const seen: { body?: unknown } = {};
    await expect(approveProductOnServer(session("t-syn"), "p-review", expectedRevision, "", recordingFetch(200, { ...writePayload, tenantId: "t-other" }, seen))).rejects.toThrow();
  });

  // Every checked-in approval row drives the synthetic client mapping. Success
  // rows must resolve and still send the strict body; error rows must surface as
  // CloudApiError with the batch's status/code. Responses are synthetic fixtures.
  for (const c of http.approval) {
    it(`${c.id}: client ${c.expect.success ? "resolves" : `maps ${c.expect.code}`}`, async () => {
      const seen: { body?: unknown } = {};
      const payload = c.expect.success
        ? writePayload
        : { error: { code: c.expect.code, message: "synthetic fixture error", ...(c.expect.code === "VERSION_CONFLICT" ? { currentRevision: writePayload.revision } : {}) } };
      const call = approveProductOnServer(session("t-syn"), c.productId, expectedRevision, "", recordingFetch(c.expect.status, payload, seen));
      expect(seen.body).toEqual({ expectedRevision });
      if (c.expect.success) {
        const ws = await call;
        expect(ws.state).toEqual(writePayload.state);
        expect(ws.revision).toBe(writePayload.revision);
      } else {
        const err = await call.catch((e: unknown) => e);
        expect(err).toBeInstanceOf(CloudApiError);
        expect((err as CloudApiError).statusCode).toBe(c.expect.status);
        expect((err as CloudApiError).code).toBe(c.expect.code);
        if (c.expect.code === "VERSION_CONFLICT") expect((err as CloudApiError).currentRevision).toBe(writePayload.revision);
      }
    });
  }
});

describe("U-A1 shared member error cases (candidate client mapping)", () => {
  function fakeFetch(status: number, payload: unknown): typeof fetch {
    return (async () => ({ ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => payload })) as unknown as typeof fetch;
  }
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