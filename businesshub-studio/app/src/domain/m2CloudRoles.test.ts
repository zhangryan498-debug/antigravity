import { describe, expect, it } from "vitest";
import {
  SITE_FALLBACK_ERROR_COPY,
  SITE_MANAGER_PERMISSION_DENIED_COPY,
  SITE_NETWORK_ERROR_COPY,
  renderSiteErrorCopy,
} from "../p14ErrorCopy";
import { CloudApiError, type CloudSession, type Role } from "./cloudClient";
import {
  ASSIGNABLE_SITE_ROLES,
  MEMBER_PASSWORD_REQUIRED_PROMPT,
  SITE_PERMISSIONS,
  SITE_PERMISSION_LABELS,
  SITE_ROLE_ANTI_LOCKOUT_COPY,
  SITE_ROLE_LABELS,
  SITE_ROLE_PERMISSIONS,
  buildMemberUpsertInput,
  buildSiteRoleDeleteInput,
  buildSiteRoleGrantInput,
  formatCloudRoleError,
  memberPasswordErrorFromApi,
  nextRoleRequestState,
  parseSiteMemberBindingsResponse,
  parseSiteRoleBindingResponse,
  resolveActiveSiteAfterRefresh,
  resolveSiteCapabilities,
  resolveSitePermissions,
  type RoleRequestState,
} from "./memberForm";

const ALL_16 = [
  "workspace:read",
  "workspace:write",
  "catalog:write",
  "catalog:delete",
  "catalog:approve",
  "site:write",
  "site:list_manage",
  "site:create",
  "release:publish",
  "release:rollback",
  "ai:generate",
  "ai:accept",
  "automation:run",
  "channel:sync",
  "tenant:manage",
  "audit:read",
];

function session(role: Role, siteRoles?: CloudSession["siteRoles"]): CloudSession {
  const manager = role === "owner" || role === "admin";
  return {
    token: "t",
    user: { id: "u1", email: "u1@example.test", displayName: "U1" } as CloudSession["user"],
    tenant: { id: "tenant-1", name: "T" } as CloudSession["tenant"],
    role,
    permissions: manager ? ALL_16 : ["workspace:read"],
    siteRoles,
  };
}

const grant = (siteId: string, role: Role) => ({
  siteId,
  role,
  permissions:
    role === "owner" || role === "admin"
      ? ALL_16
      : [...SITE_ROLE_PERMISSIONS[role as keyof typeof SITE_ROLE_PERMISSIONS]],
});

const apiError = (statusCode: number, code: string, message = "secret site-hidden-9") =>
  new CloudApiError({ statusCode, code, message });

describe("U-02 memberForm behavior is unchanged", () => {
  it("still builds upserts and maps MEMBER_PASSWORD_REQUIRED", () => {
    expect(buildMemberUpsertInput({ email: " a@b.c ", role: "editor", password: "" })).toEqual({
      ok: true,
      input: { email: "a@b.c", role: "editor" },
    });
    expect(
      buildMemberUpsertInput({ email: "a@b.c", role: "editor", password: "short" }).ok,
    ).toBe(false);
    expect(memberPasswordErrorFromApi(apiError(422, "MEMBER_PASSWORD_REQUIRED"))).toBe(
      MEMBER_PASSWORD_REQUIRED_PROMPT,
    );
  });
});

describe("site role constants (§1.6)", () => {
  it("has 5 assignable roles with labels and 6 scoped permissions", () => {
    expect(ASSIGNABLE_SITE_ROLES).toEqual(["viewer", "reviewer", "merchandiser", "editor", "operator"]);
    expect(SITE_ROLE_LABELS.merchandiser).toBe("商品运营");
    expect(SITE_ROLE_LABELS.operator).toBe("站点运营");
    expect(SITE_PERMISSIONS).toHaveLength(6);
    expect(Object.keys(SITE_PERMISSION_LABELS)).toEqual([...SITE_PERMISSIONS]);
    for (const perms of Object.values(SITE_ROLE_PERMISSIONS)) {
      for (const p of perms) expect(SITE_PERMISSIONS).toContain(p);
      expect(perms).not.toContain("tenant:manage");
      expect(perms).not.toContain("release:rollback");
    }
  });
});

describe("resolveSitePermissions / capabilities across all 7 roles", () => {
  it("owner/admin keep all 16 permissions and tenant:manage on every site", () => {
    for (const role of ["owner", "admin"] as const) {
      const s = session(role, [grant("site-default", role), grant("site-b", role)]);
      for (const siteId of ["site-default", "site-b", "site-unbound"]) {
        expect(resolveSitePermissions(s, siteId)).toEqual(ALL_16);
        const caps = resolveSiteCapabilities(s, siteId);
        expect(caps.canManageTenant).toBe(true);
        expect(caps.canRestoreRelease).toBe(true);
        expect(caps.canAcceptOrRevokeSiteAi).toBe(true);
      }
    }
  });

  it("projects the tenant role onto site-default only and hides other sites (OQ-5 = B)", () => {
    for (const role of ASSIGNABLE_SITE_ROLES) {
      const s = session(role, [grant("site-default", role)]);
      expect(resolveSitePermissions(s, "site-default")).toEqual([...SITE_ROLE_PERMISSIONS[role]]);
      expect(resolveSitePermissions(s, "site-b")).toEqual([]);
      expect(resolveSiteCapabilities(s, "site-b").canReadSite).toBe(false);
      // Older server without siteRoles: same projection.
      const legacy = session(role);
      expect(resolveSitePermissions(legacy, "site-default")).toEqual([...SITE_ROLE_PERMISSIONS[role]]);
      expect(resolveSitePermissions(legacy, "site-b")).toEqual([]);
    }
  });

  it("an explicit binding replaces the projection instead of unioning", () => {
    const s = session("operator", [grant("site-default", "viewer")]);
    expect(resolveSitePermissions(s, "site-default")).toEqual(["workspace:read"]);
    expect(resolveSiteCapabilities(s, "site-default").canPublishRelease).toBe(false);
  });

  it("read-only site A vs editable site B for the same user", () => {
    const s = session("viewer", [grant("site-a", "viewer"), grant("site-b", "editor")]);
    const a = resolveSiteCapabilities(s, "site-a");
    const b = resolveSiteCapabilities(s, "site-b");
    expect([a.canReadSite, a.canEditSite, a.canGenerateSiteAi]).toEqual([true, false, false]);
    expect([b.canReadSite, b.canEditSite, b.canGenerateSiteAi, b.canAcceptOrRevokeSiteAi]).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  it("operator elevation on site B grants no tenant management, rollback or AI accept (OQ-6 = B)", () => {
    const s = session("viewer", [grant("site-default", "viewer"), grant("site-b", "operator")]);
    const b = resolveSiteCapabilities(s, "site-b");
    expect(b.canEditSite && b.canManageListing && b.canPublishRelease && b.canGenerateSiteAi).toBe(true);
    expect(b.canManageTenant).toBe(false);
    expect(b.canRestoreRelease).toBe(false);
    expect(b.canAcceptOrRevokeSiteAi).toBe(false);
    for (const p of ["tenant:manage", "release:rollback", "site:create", "catalog:write", "workspace:write", "channel:sync", "automation:run"]) {
      expect(b.permissions).not.toContain(p);
    }
  });

  it("matches the listing/AI/release gate matrix for every assignable role (Q1 = A)", () => {
    const expected: Record<string, [boolean, boolean, boolean, boolean, boolean]> = {
      // edit, listing, publish, generate, accept/revoke
      viewer: [false, false, false, false, false],
      reviewer: [false, false, false, false, false],
      merchandiser: [false, false, false, false, false],
      editor: [true, false, false, true, true],
      operator: [true, true, true, true, false],
    };
    for (const role of ASSIGNABLE_SITE_ROLES) {
      const c = resolveSiteCapabilities(session(role, [grant("site-x", role)]), "site-x");
      expect([c.canEditSite, c.canManageListing, c.canPublishRelease, c.canGenerateSiteAi, c.canAcceptOrRevokeSiteAi]).toEqual(expected[role]);
      expect(c.canRestoreRelease).toBe(false);
      expect(c.canManageTenant).toBe(false);
      expect(c.canReadSite).toBe(true);
    }
  });

  it("freezes edit and generation on an archived site", () => {
    const s = session("editor", [grant("site-default", "editor")]);
    const detail = { site: { id: "site-default", name: "D", slug: "d", lifecycleStatus: "archived" } };
    const c = resolveSiteCapabilities(s, "site-default", detail);
    expect(c.canReadSite).toBe(true);
    expect(c.canEditSite).toBe(false);
    expect(c.canGenerateSiteAi).toBe(false);
  });

  it("closes listing, publish, restore and AI accept on an archived site (server rejects them)", () => {
    const archived = { site: { id: "site-b", name: "B", slug: "b", lifecycleStatus: "archived" } };
    const live = { site: { id: "site-b", name: "B", slug: "b", lifecycleStatus: "active" } };
    for (const role of ["owner", "admin"] as const) {
      const s = session(role, [grant("site-b", role)]);
      const open = resolveSiteCapabilities(s, "site-b", live);
      expect([open.canManageListing, open.canPublishRelease, open.canRestoreRelease, open.canAcceptOrRevokeSiteAi]).toEqual([true, true, true, true]);
      const c = resolveSiteCapabilities(s, "site-b", archived);
      expect([c.canEditSite, c.canManageListing, c.canPublishRelease, c.canRestoreRelease, c.canGenerateSiteAi, c.canAcceptOrRevokeSiteAi]).toEqual([false, false, false, false, false, false]);
      // Lifecycle restore stays with tenant:manage; reading stays open.
      expect([c.canReadSite, c.canManageTenant]).toEqual([true, true]);
    }
    const op = resolveSiteCapabilities(session("viewer", [grant("site-b", "operator")]), "site-b", archived);
    expect([op.canReadSite, op.canManageListing, op.canPublishRelease]).toEqual([true, false, false]);
    const ed = resolveSiteCapabilities(session("viewer", [grant("site-b", "editor")]), "site-b", archived);
    expect(ed.canAcceptOrRevokeSiteAi).toBe(false);
  });
});

describe("revoked visibility and active-site fallback", () => {
  it("keeps a still-visible selection", () => {
    expect(resolveActiveSiteAfterRefresh("site-b", [grant("site-default", "viewer"), grant("site-b", "editor")])).toEqual({ revoked: false, activeSiteId: "site-b" });
  });
  it("falls back to site-default when the selection was revoked", () => {
    const r = resolveActiveSiteAfterRefresh("site-hidden-9", [grant("site-b", "viewer"), grant("site-default", "viewer")]);
    expect(r).toEqual({ revoked: true, activeSiteId: "site-default" });
  });
  it("falls back to the first visible site, then null, on 404", () => {
    expect(resolveActiveSiteAfterRefresh("site-b", [grant("site-b", "viewer"), grant("site-c", "viewer")], { notFound: true })).toEqual({ revoked: true, activeSiteId: "site-c" });
    expect(resolveActiveSiteAfterRefresh("site-b", [])).toEqual({ revoked: true, activeSiteId: null });
  });
  it("never falls back to a 404'd site-default still listed in stale siteRoles", () => {
    expect(resolveActiveSiteAfterRefresh("site-default", [grant("site-default", "viewer"), grant("site-b", "viewer")], { notFound: true })).toEqual({ revoked: true, activeSiteId: "site-b" });
    expect(resolveActiveSiteAfterRefresh("site-default", [grant("site-default", "viewer")], { notFound: true })).toEqual({ revoked: true, activeSiteId: null });
  });
  it("never returns a hidden site ID", () => {
    const r = resolveActiveSiteAfterRefresh("site-hidden-9", []);
    expect(JSON.stringify(r)).not.toContain("site-hidden-9");
  });
});

describe("binding list and role responses (S5b @ 3925280d)", () => {
  it("parses { members: [{ userId, role }], revision }", () => {
    expect(parseSiteMemberBindingsResponse({ members: [{ userId: "u2", role: "editor" }], revision: 3 })).toEqual({
      ok: true,
      members: [{ userId: "u2", role: "editor" }],
      revision: 3,
    });
    expect(parseSiteMemberBindingsResponse({ members: [], revision: 1 })).toEqual({ ok: true, members: [], revision: 1 });
  });
  it("rejects malformed lists", () => {
    for (const raw of [null, {}, { members: [], revision: 0 }, { members: [{ userId: "", role: "editor" }], revision: 1 }, { members: [{ userId: "u", role: "boss" }], revision: 1 }]) {
      expect(parseSiteMemberBindingsResponse(raw)).toEqual({ ok: false });
    }
  });
  it("parses single-binding responses, including null after DELETE", () => {
    expect(parseSiteRoleBindingResponse({ binding: { userId: "u2", role: "operator" }, revision: 4 })).toEqual({ ok: true, binding: { userId: "u2", role: "operator" }, revision: 4 });
    expect(parseSiteRoleBindingResponse({ binding: null, revision: 5 })).toEqual({ ok: true, binding: null, revision: 5 });
    expect(parseSiteRoleBindingResponse({ binding: null })).toEqual({ ok: false });
  });
});

describe("role CRUD builders by userId", () => {
  const base = { tenantId: "tenant-1", siteId: "site b", userId: "u/2", expectedRevision: 7 };
  it("builds PUT with role, expectedRevision and a matching If-Match", () => {
    const r = buildSiteRoleGrantInput({ ...base, role: "editor" });
    expect(r).toEqual({
      ok: true,
      request: {
        method: "PUT",
        path: "/tenants/tenant-1/sites/site%20b/members/u%2F2/role",
        headers: { "If-Match": '"7"' },
        body: { role: "editor", expectedRevision: 7 },
      },
      userId: "u/2",
      role: "editor",
      expectedRevision: 7,
    });
  });
  it("builds DELETE with the revision only in If-Match", () => {
    const r = buildSiteRoleDeleteInput(base);
    expect(r).toEqual({
      ok: true,
      request: { method: "DELETE", path: "/tenants/tenant-1/sites/site%20b/members/u%2F2/role", headers: { "If-Match": '"7"' } },
      userId: "u/2",
      expectedRevision: 7,
    });
  });
  it("trims a padded userId in both the path and the cloudClient arguments", () => {
    const put = buildSiteRoleGrantInput({ ...base, userId: " u2 ", role: "viewer" });
    expect(put.ok && [put.request.path, put.userId]).toEqual(["/tenants/tenant-1/sites/site%20b/members/u2/role", "u2"]);
    const del = buildSiteRoleDeleteInput({ ...base, userId: "\tu2  " });
    expect(del.ok && [del.request.path, del.userId]).toEqual(["/tenants/tenant-1/sites/site%20b/members/u2/role", "u2"]);
  });
  it("anti-lockout: rejects assigning owner/admin and restricting an owner/admin member", () => {
    for (const role of ["owner", "admin"] as const) {
      expect(buildSiteRoleGrantInput({ ...base, role })).toEqual({ ok: false, field: "role", error: SITE_ROLE_ANTI_LOCKOUT_COPY });
      expect(buildSiteRoleGrantInput({ ...base, role: "viewer", targetTenantRole: role })).toEqual({ ok: false, field: "userId", error: SITE_ROLE_ANTI_LOCKOUT_COPY });
      expect(buildSiteRoleDeleteInput({ ...base, targetTenantRole: role })).toEqual({ ok: false, field: "userId", error: SITE_ROLE_ANTI_LOCKOUT_COPY });
    }
  });
  it("rejects a blank userId, an unknown role and a non-positive-integer revision", () => {
    const invalid = renderSiteErrorCopy("VALIDATION_FAILED");
    expect(buildSiteRoleGrantInput({ ...base, userId: "  ", role: "viewer" })).toEqual({ ok: false, field: "userId", error: invalid });
    expect(buildSiteRoleGrantInput({ ...base, role: "boss" })).toEqual({ ok: false, field: "role", error: invalid });
    for (const expectedRevision of [0, -1, 1.5, Number.NaN]) {
      expect(buildSiteRoleDeleteInput({ ...base, expectedRevision })).toEqual({ ok: false, field: "expectedRevision", error: invalid });
    }
  });
});

describe("formatCloudRoleError: 403/404/409/422/network copy, refresh and retry", () => {
  it("grant 403 uses the manager-only copy; site 403 uses site copy", () => {
    expect(formatCloudRoleError(apiError(403, "PERMISSION_DENIED"), "grant").message).toBe(SITE_MANAGER_PERMISSION_DENIED_COPY);
    expect(formatCloudRoleError(apiError(403, "PERMISSION_DENIED"), "site").message).toBe(renderSiteErrorCopy("PERMISSION_DENIED"));
  });
  it("404 SITE_NOT_FOUND marks the site revoked and offers refresh, not retry", () => {
    const v = formatCloudRoleError(apiError(404, "SITE_NOT_FOUND"), "site");
    expect(v).toEqual({ message: renderSiteErrorCopy("SITE_NOT_FOUND"), canRefresh: true, canRetry: false, keepPendingForm: true, siteRevoked: true });
  });
  it("409 VERSION_CONFLICT and REVOKE_CONFLICT keep the form and require refresh first", () => {
    for (const code of ["VERSION_CONFLICT", "REVOKE_CONFLICT"] as const) {
      const v = formatCloudRoleError(apiError(409, code), "grant");
      expect(v.message).toBe(renderSiteErrorCopy(code));
      expect([v.canRefresh, v.canRetry, v.keepPendingForm]).toEqual([true, false, true]);
    }
  });
  it("422 VALIDATION_FAILED neither refreshes nor retries", () => {
    const v = formatCloudRoleError(apiError(422, "VALIDATION_FAILED"), "grant");
    expect([v.message, v.canRefresh, v.canRetry]).toEqual([renderSiteErrorCopy("VALIDATION_FAILED"), false, false]);
  });
  it("network failure offers refresh and explicit retry; unknown errors use fallback copy", () => {
    const net = formatCloudRoleError(apiError(0, "NETWORK_UNREACHABLE"), "site");
    expect([net.message, net.canRefresh, net.canRetry]).toEqual([SITE_NETWORK_ERROR_COPY, true, true]);
    const other = formatCloudRoleError(apiError(500, "INTERNAL"), "site");
    expect([other.message, other.canRetry]).toEqual([SITE_FALLBACK_ERROR_COPY, true]);
  });
  it("409 SITE_ALREADY_LISTED / IDEMPOTENCY_KEY_CONFLICT are known conflicts: refresh, no retry", () => {
    for (const code of ["SITE_ALREADY_LISTED", "IDEMPOTENCY_KEY_CONFLICT"]) {
      const v = formatCloudRoleError(apiError(409, code), "site");
      expect([v.canRefresh, v.canRetry, v.keepPendingForm, v.siteRevoked]).toEqual([true, false, true, false]);
      expect(formatCloudRoleError(code, "site").canRetry).toBe(false);
    }
  });
  it("known 422 site rejections neither refresh nor retry", () => {
    for (const code of ["SITE_NOT_ELIGIBLE_FOR_LISTING", "SITE_LIMIT_EXCEEDED", "SLUG_DUPLICATE"]) {
      const v = formatCloudRoleError(apiError(422, code), "site");
      expect([v.canRefresh, v.canRetry, v.keepPendingForm]).toEqual([false, false, true]);
    }
  });
  it("never echoes the raw message or a hidden site ID", () => {
    for (const code of ["PERMISSION_DENIED", "SITE_NOT_FOUND", "VERSION_CONFLICT", "INTERNAL"]) {
      expect(formatCloudRoleError(apiError(404, code), "grant").message).not.toContain("site-hidden-9");
    }
  });
});

describe("explicit retry state keeps the pending input", () => {
  it("submit -> fail keeps input; retry only when allowed; success clears", () => {
    let s: RoleRequestState<string> = { status: "idle" };
    s = nextRoleRequestState(s, { type: "submit", input: "u2:editor" });
    s = nextRoleRequestState(s, { type: "fail", error: formatCloudRoleError(apiError(0, "NETWORK_UNREACHABLE"), "grant") });
    expect(s).toMatchObject({ status: "failed", input: "u2:editor" });
    s = nextRoleRequestState(s, { type: "retry" });
    expect(s).toEqual({ status: "pending", input: "u2:editor" });
    s = nextRoleRequestState(s, { type: "fail", error: formatCloudRoleError(apiError(409, "VERSION_CONFLICT"), "grant") });
    expect(nextRoleRequestState(s, { type: "retry" })).toBe(s);
    s = nextRoleRequestState(nextRoleRequestState(s, { type: "submit", input: "u2:editor" }), { type: "succeed" });
    expect(s).toEqual({ status: "done" });
  });
});
