import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";

/**
 * M1 U-02 regression gate: member credential lifecycle.
 *
 * Target API: POST /api/v1/tenants/:tenantId/memberships
 *   body { email, displayName?, password?, role }
 *
 * Required behaviour (locked M1 decision):
 *  - NEW account + omitted password      -> 422 MEMBER_PASSWORD_REQUIRED,
 *    no user row and no membership row created.
 *  - empty / too-short / all-whitespace password -> 422 VALIDATION_FAILED,
 *    no user row and no membership row created.
 *  - EXISTING account + omitted password or a valid alternate password
 *    -> succeeds, but the stored password is NEVER replaced.
 *  - repository-level upsertMemberRole without a password must reject
 *    (no silent default-password bypass).
 *
 * Baseline classification at 5aec980 (production source unmodified):
 *  - U-02-D1/D2/D3 are EXPECTED TO FAIL: src/db/repository.ts falls back to
 *    hashPassword(input.password || "ChangeMe123!") for new users and the
 *    route schema accepts any >=8-char string, including all-whitespace.
 *  - U-02-C1..C7 are controls that already pass at baseline (schema min(8),
 *    existing-user hash preservation, email case normalization, auth/RBAC
 *    and tenant isolation guards).
 *
 * Harness rules: in-memory SqliteRepository, ephemeral 127.0.0.1 server,
 * synthetic credentials only, explicit empty providerConfig, and a fetchImpl
 * that throws if any outbound provider call is attempted. No .env reads.
 */

const OWNER_PASSWORD = "OwnerPass123!";
const MEMBER_PASSWORD = "MemberPass123!";
const ALTERNATE_PASSWORD = "AlternatePass456!";
// The silent fallback password present in baseline repository.ts:710.
const LEGACY_DEFAULT_PASSWORD = "ChangeMe123!";
const ALL_WHITESPACE_PASSWORD = "        "; // 8 spaces: passes zod min(8) at baseline

describe("M1 U-02 member credentials (regression against baseline 5aec980)", () => {
  let repo: SqliteRepository;
  let baseUrl: string;
  let closeOwned: (() => Promise<void>) | null = null;
  let outboundFetchCalls: string[] = [];

  const throwingFetch: typeof fetch = async (input) => {
    outboundFetchCalls.push(typeof input === "string" ? input : input.toString());
    throw new Error("U-02 suite forbids outbound provider fetch calls");
  };

  async function postJson(
    path: string,
    body: unknown,
    token?: string,
  ): Promise<Response> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  }

  async function registerOwner(
    suffix: string,
  ): Promise<{ token: string; tenantId: string }> {
    const res = await postJson("/api/v1/auth/register", {
      email: `owner-${suffix}@example.com`,
      password: OWNER_PASSWORD,
      displayName: `Owner ${suffix}`,
      tenantName: `Tenant ${suffix}`,
    });
    expect(res.status).toBe(201);
    const data = await res.json();
    return { token: data.token, tenantId: data.tenant.id };
  }

  async function login(
    email: string,
    password: string,
    tenantId: string,
  ): Promise<Response> {
    return postJson("/api/v1/auth/login", { email, password, tenantId });
  }

  function userCount(email: string): number {
    const row = repo.db
      .prepare("SELECT COUNT(*) AS n FROM users WHERE email = ?")
      .get(email.trim().toLowerCase()) as { n: number };
    return Number(row.n);
  }

  function membershipCount(tenantId: string, email: string): number {
    const row = repo.db
      .prepare(
        `SELECT COUNT(*) AS n FROM memberships m
         JOIN users u ON u.id = m.user_id
         WHERE m.tenant_id = ? AND u.email = ?`,
      )
      .get(tenantId, email.trim().toLowerCase()) as { n: number };
    return Number(row.n);
  }

  beforeEach(async () => {
    outboundFetchCalls = [];
    closeOwned = null;
    repo = new SqliteRepository(":memory:");
    const srv = createBusinessHubServer({
      repo,
      appEnv: "development",
      providerConfig: {},
      fetchImpl: throwingFetch,
    });
    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    closeOwned = async () => {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
      await repo.close();
    };
  });

  afterEach(async () => {
    const close = closeOwned;
    closeOwned = null;
    if (close) await close();
    expect(outboundFetchCalls).toEqual([]);
  });

  it("U-02-D1 (expected baseline FAIL): new member with omitted password is 422 MEMBER_PASSWORD_REQUIRED and creates nothing", async () => {
    const owner = await registerOwner("d1");
    const email = "new.member.d1@example.com";
    const res = await postJson(
      `/api/v1/tenants/${owner.tenantId}/memberships`,
      { email, role: "viewer" },
      owner.token,
    );
    expect(res.status).toBe(422);
    expect((await res.json()).error.code).toBe("MEMBER_PASSWORD_REQUIRED");
    expect(userCount(email)).toBe(0);
    expect(membershipCount(owner.tenantId, email)).toBe(0);
    // The baseline silent default password must never become a login.
    const legacyLogin = await login(email, LEGACY_DEFAULT_PASSWORD, owner.tenantId);
    expect(legacyLogin.status).toBe(401);
  });

  it("U-02-D2 (expected baseline FAIL): all-whitespace password is 422 VALIDATION_FAILED and creates nothing", async () => {
    const owner = await registerOwner("d2");
    const email = "whitespace.d2@example.com";
    const res = await postJson(
      `/api/v1/tenants/${owner.tenantId}/memberships`,
      { email, password: ALL_WHITESPACE_PASSWORD, role: "viewer" },
      owner.token,
    );
    expect(res.status).toBe(422);
    expect((await res.json()).error.code).toBe("VALIDATION_FAILED");
    expect(userCount(email)).toBe(0);
    expect(membershipCount(owner.tenantId, email)).toBe(0);
    const wsLogin = await login(email, ALL_WHITESPACE_PASSWORD, owner.tenantId);
    expect(wsLogin.status).toBe(401);
  });

  it("U-02-D3 (expected baseline FAIL): repository upsertMemberRole without password rejects and creates nothing", async () => {
    const owner = await registerOwner("d3");
    const email = "bypass.d3@example.com";
    // Deliberately no new error-class import: only generic rejection is asserted.
    await expect(
      repo.upsertMemberRole({
        tenantId: owner.tenantId,
        email,
        role: "viewer",
      }),
    ).rejects.toThrow();
    expect(userCount(email)).toBe(0);
    expect(membershipCount(owner.tenantId, email)).toBe(0);
  });

  it("U-02-C1 (control): empty and too-short passwords are 422 VALIDATION_FAILED with no rows created", async () => {
    const owner = await registerOwner("c1");
    const email = "short.c1@example.com";
    for (const badPassword of ["", "Ab1!"]) {
      const res = await postJson(
        `/api/v1/tenants/${owner.tenantId}/memberships`,
        { email, password: badPassword, role: "viewer" },
        owner.token,
      );
      expect(res.status).toBe(422);
      expect((await res.json()).error.code).toBe("VALIDATION_FAILED");
      expect(userCount(email)).toBe(0);
      expect(membershipCount(owner.tenantId, email)).toBe(0);
    }
  });

  it("U-02-C2 (control): existing member re-upserted without password keeps the original password", async () => {
    const owner = await registerOwner("c2");
    const email = "keep.c2@example.com";
    const created = await postJson(
      `/api/v1/tenants/${owner.tenantId}/memberships`,
      { email, password: MEMBER_PASSWORD, role: "viewer" },
      owner.token,
    );
    expect(created.status).toBe(200);
    const again = await postJson(
      `/api/v1/tenants/${owner.tenantId}/memberships`,
      { email, role: "editor" },
      owner.token,
    );
    expect(again.status).toBe(200);
    expect((await again.json()).member.role).toBe("editor");
    const originalLogin = await login(email, MEMBER_PASSWORD, owner.tenantId);
    expect(originalLogin.status).toBe(200);
    const legacyLogin = await login(email, LEGACY_DEFAULT_PASSWORD, owner.tenantId);
    expect(legacyLogin.status).toBe(401);
    expect(userCount(email)).toBe(1);
  });

  it("U-02-C3 (control): existing member upserted with a valid alternate password never replaces the stored password", async () => {
    const owner = await registerOwner("c3");
    const email = "alternate.c3@example.com";
    const created = await postJson(
      `/api/v1/tenants/${owner.tenantId}/memberships`,
      { email, password: MEMBER_PASSWORD, role: "viewer" },
      owner.token,
    );
    expect(created.status).toBe(200);
    const withAlternate = await postJson(
      `/api/v1/tenants/${owner.tenantId}/memberships`,
      { email, password: ALTERNATE_PASSWORD, role: "viewer" },
      owner.token,
    );
    expect(withAlternate.status).toBe(200);
    const originalLogin = await login(email, MEMBER_PASSWORD, owner.tenantId);
    expect(originalLogin.status).toBe(200);
    const alternateLogin = await login(email, ALTERNATE_PASSWORD, owner.tenantId);
    expect(alternateLogin.status).toBe(401);
    expect((await alternateLogin.json()).error.code).toBe("INVALID_CREDENTIALS");
  });

  it("U-02-C4 (control): email case normalization reuses one account across membership upserts and login", async () => {
    const owner = await registerOwner("c4");
    const created = await postJson(
      `/api/v1/tenants/${owner.tenantId}/memberships`,
      { email: "Case.C4@Example.com", password: MEMBER_PASSWORD, role: "viewer" },
      owner.token,
    );
    expect(created.status).toBe(200);
    expect((await created.json()).member.email).toBe("case.c4@example.com");
    const again = await postJson(
      `/api/v1/tenants/${owner.tenantId}/memberships`,
      { email: "case.c4@example.com", role: "viewer" },
      owner.token,
    );
    expect(again.status).toBe(200);
    expect(userCount("case.c4@example.com")).toBe(1);
    const mixedCaseLogin = await login(
      "CASE.C4@EXAMPLE.COM",
      MEMBER_PASSWORD,
      owner.tenantId,
    );
    expect(mixedCaseLogin.status).toBe(200);
  });

  it("U-02-C5 (control): unauthenticated and cross-tenant membership writes are refused with no effects", async () => {
    const tenantA = await registerOwner("c5a");
    const tenantB = await registerOwner("c5b");
    const email = "ghost.c5@example.com";
    const body = { email, password: MEMBER_PASSWORD, role: "viewer" };
    const unauth = await postJson(
      `/api/v1/tenants/${tenantA.tenantId}/memberships`,
      body,
    );
    expect(unauth.status).toBe(401);
    expect((await unauth.json()).error.code).toBe("UNAUTHENTICATED");
    const cross = await postJson(
      `/api/v1/tenants/${tenantA.tenantId}/memberships`,
      body,
      tenantB.token,
    );
    expect(cross.status).toBe(403);
    expect((await cross.json()).error.code).toBe("TENANT_ACCESS_DENIED");
    expect(userCount(email)).toBe(0);
    expect(membershipCount(tenantA.tenantId, email)).toBe(0);
    expect(membershipCount(tenantB.tenantId, email)).toBe(0);
  });

  it("U-02-C6 (control): viewer role cannot manage memberships (403 PERMISSION_DENIED, no effects)", async () => {
    const owner = await registerOwner("c6");
    const email = "viewer.c6@example.com";
    const created = await postJson(
      `/api/v1/tenants/${owner.tenantId}/memberships`,
      { email, password: MEMBER_PASSWORD, role: "viewer" },
      owner.token,
    );
    expect(created.status).toBe(200);
    const viewerLogin = await login(email, MEMBER_PASSWORD, owner.tenantId);
    expect(viewerLogin.status).toBe(200);
    const viewerToken = (await viewerLogin.json()).token;
    const denied = await postJson(
      `/api/v1/tenants/${owner.tenantId}/memberships`,
      { email: "rbac.c6@example.com", password: MEMBER_PASSWORD, role: "viewer" },
      viewerToken,
    );
    expect(denied.status).toBe(403);
    expect((await denied.json()).error.code).toBe("PERMISSION_DENIED");
    expect(userCount("rbac.c6@example.com")).toBe(0);
  });

  it("U-02-C7 (control): new member with a valid password is created and can log in with exactly that password", async () => {
    const owner = await registerOwner("c7");
    const email = "valid.c7@example.com";
    const created = await postJson(
      `/api/v1/tenants/${owner.tenantId}/memberships`,
      { email, displayName: "Valid Member", password: MEMBER_PASSWORD, role: "viewer" },
      owner.token,
    );
    expect(created.status).toBe(200);
    const member = (await created.json()).member;
    expect(member.email).toBe(email);
    expect(member.role).toBe("viewer");
    expect(userCount(email)).toBe(1);
    expect(membershipCount(owner.tenantId, email)).toBe(1);
    const goodLogin = await login(email, MEMBER_PASSWORD, owner.tenantId);
    expect(goodLogin.status).toBe(200);
    expect((await goodLogin.json()).role).toBe("viewer");
    const badLogin = await login(email, ALTERNATE_PASSWORD, owner.tenantId);
    expect(badLogin.status).toBe(401);
    expect((await badLogin.json()).error.code).toBe("INVALID_CREDENTIALS");
  });
});
