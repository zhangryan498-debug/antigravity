import { CliForm, CliPreview, CliQuotaDashboard, failureMessage } from "../CliQuotaDashboard";
import { GenerationModelField } from "../GenerationModelField";
import { Catalog } from "../features";
import type { BridgeError, createBridge } from "./cliBridgeClient";
import type { CliSelection } from "./modelSelectorCli";
import type { Generated } from "../../../local-worker/cliContract";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import {
  createElement,
  Fragment,
  isValidElement,
  type FunctionComponent,
  type ReactElement,
  type ReactNode,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  SITE_FALLBACK_ERROR_COPY,
  SITE_MANAGER_PERMISSION_DENIED_COPY,
  SITE_NETWORK_ERROR_COPY,
  renderSiteErrorCopy,
} from "../p14ErrorCopy";
import {
  CloudApiError,
  actOnSuggestion,
  createSiteReleaseOnServer,
  deleteSiteMemberRoleOnServer,
  delistSiteOnServer,
  fetchAiBudget,
  fetchSiteManifestOnServer,
  fetchAuthMe,
  fetchHealth,
  fetchSchedulerConfigApi,
  fetchShopifyState,
  fetchSiteDetail,
  fetchWorkspace,
  batchGenerateSuggestions,
  generateSuggestion,
  getAiModels,
  listAuditLogs,
  listSiteMembersOnServer,
  listSuggestions,
  putSiteMemberRoleOnServer,
  relistSiteOnServer,
  restoreSiteReleaseOnServer,
  patchSiteOnServer,
  type CloudSession,
  type Role,
  type SuggestionRecord,
} from "./cloudClient";
import { CloudWorkbench, SiteRoleGrantsPanel } from "../cloudFeatures";
import {
  applyServerSite,
  Builder,
  cloudDefaultRevisionBump,
  cloudSiteViewKey,
  createCloudSite,
  editPatchBody,
  createCloudHydrationGate,
  hydrateCloudSites,
  runAppCloudHydration,
  mergeReleaseHistoryRows,
  patchCloudSiteDraft,
  runCloudSiteRestore,
  serverListingFields,
  SiteOverviewSummary,
  SiteWorkspace,
} from "../features";
import {
  SiteDirectoryPanel,
  buildSiteDirectoryRows,
  clearCloudSiteViews,
  cloudSiteView,
} from "../SiteDirectoryPanel";
import { createSeed } from "./seed";
import { archiveLocalSite, createLocalSite, delistLocalSite } from "./store";
import { findSiteMetadata, type Release, type StudioState } from "./model";
import { resetSessionModelController } from "./modelSelectorWiring";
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

// ---------------------------------------------------------------------------
// Component harness for the L154 clause blocks below. The unit suite runs in
// node without jsdom, so (as in useGenerationModelSelector.w1s10f01.test.ts)
// `react` hooks are routed to a minimal harness while a component function is
// being called directly: state is kept per mount, effects run after render in
// declaration order and re-run when a dependency changes, cleanups run before
// a re-run and on unmount. Outside the harness every hook is React's own, so
// renderToStaticMarkup (React SSR) renders the returned element tree as usual.
// ---------------------------------------------------------------------------

const hk = vi.hoisted(() => {
  type Frame = {
    cells: unknown[];
    cursor: number;
    queue: Array<() => void>;
    effects: Array<{ cleanup: unknown }>;
    unsubs: Array<() => void>;
    dirty: boolean;
    dead: boolean;
  };
  const st = { active: null as Frame | null, ids: 0 };
  const changed = (prev: readonly unknown[] | undefined, next: readonly unknown[] | undefined) =>
    !prev || !next || prev.length !== next.length || next.some((dep, i) => !Object.is(dep, prev[i]));
  const current = (): Frame => {
    if (!st.active) throw new Error("hook called outside the harness");
    return st.active;
  };
  const cell = <T>(frame: Frame, init: () => T): T => {
    const index = frame.cursor++;
    if (index === frame.cells.length) frame.cells.push(init());
    return frame.cells[index] as T;
  };
  return {
    st,
    newFrame: (): Frame => ({ cells: [], cursor: 0, queue: [], effects: [], unsubs: [], dirty: false, dead: false }),
    useState(initial: unknown) {
      const frame = current();
      const slot = cell(frame, () => {
        const s = {
          value: typeof initial === "function" ? (initial as () => unknown)() : initial,
          set: (next: unknown) => {
            if (frame.dead) return;
            const value = typeof next === "function" ? (next as (prev: unknown) => unknown)(s.value) : next;
            if (Object.is(value, s.value)) return;
            s.value = value;
            frame.dirty = true;
          },
        };
        return s;
      });
      return [slot.value, slot.set];
    },
    useEffect(effect: () => unknown, deps?: readonly unknown[]) {
      const frame = current();
      let fresh = false;
      const slot = cell(frame, () => {
        fresh = true;
        const s = { deps: undefined as readonly unknown[] | undefined, cleanup: undefined as unknown };
        frame.effects.push(s);
        return s;
      });
      if (!fresh && !changed(slot.deps, deps)) return;
      slot.deps = deps;
      frame.queue.push(() => {
        if (typeof slot.cleanup === "function") (slot.cleanup as () => void)();
        slot.cleanup = effect();
      });
    },
    useRef(initial: unknown) {
      return cell(current(), () => ({ current: initial }));
    },
    useMemo(factory: () => unknown, deps?: readonly unknown[]) {
      let fresh = false;
      const slot = cell(current(), () => {
        fresh = true;
        return { deps, value: factory() };
      });
      if (!fresh && changed(slot.deps, deps)) {
        slot.deps = deps;
        slot.value = factory();
      }
      return slot.value;
    },
    useId() {
      return cell(current(), () => ({ id: `:h${++st.ids}:` })).id;
    },
    useSyncExternalStore(subscribe: (listener: () => void) => () => void, getSnapshot: () => unknown) {
      const frame = current();
      cell(frame, () => {
        frame.unsubs.push(
          subscribe(() => {
            if (!frame.dead) frame.dirty = true;
          }),
        );
        return {};
      });
      return getSnapshot();
    },
  };
});

vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  const table = real as unknown as Record<string, (...args: unknown[]) => unknown>;
  const own = hk as unknown as Record<string, (...args: unknown[]) => unknown>;
  const route =
    (name: string) =>
    (...args: unknown[]) =>
      hk.st.active ? own[name](...args) : table[name](...args);
  return {
    ...real,
    useState: route("useState"),
    useEffect: route("useEffect"),
    useLayoutEffect: (...args: unknown[]) => hk.st.active ? own.useEffect(...args) : table.useLayoutEffect(...args),
    useRef: route("useRef"),
    useMemo: route("useMemo"),
    useId: route("useId"),
    // SSR needs a server snapshot; the client snapshot is the same value here.
    useSyncExternalStore: (...args: unknown[]) =>
      hk.st.active
        ? own.useSyncExternalStore(...args)
        : table.useSyncExternalStore(args[0], args[1], args[2] ?? args[1]),
  };
});

vi.mock("react-dom", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, createPortal: (node: unknown) => node };
});

// No raw fetch: every server call the components make is a vi.fn.
vi.mock("./cloudClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./cloudClient")>();
  const names = [
    "fetchHealth",
    "fetchWorkspace",
    "fetchAiBudget",
    "getAiModels",
    "listSuggestions",
    "batchGenerateSuggestions",
    "generateSuggestion",
    "actOnSuggestion",
    "listAuditLogs",
    "fetchShopifyState",
    "fetchSchedulerConfigApi",
    "fetchAuthMe",
    "fetchSiteDetail",
    "delistSiteOnServer",
    "relistSiteOnServer",
    "listSiteMembersOnServer",
    "putSiteMemberRoleOnServer",
    "deleteSiteMemberRoleOnServer",
    "createSiteReleaseOnServer",
    "restoreSiteReleaseOnServer",
    "fetchSiteManifestOnServer",
  ];
  // M2-S8b Slice 1e: spies that run the real client unless a test overrides them.
  const passThrough = [
    "listSitesOnServer",
    "createSiteOnServer",
    "createSiteWithRetry",
    "patchSiteOnServer",
    "archiveSiteOnServer",
    "restoreSiteOnServer",
    "fetchListingSourceOnServer",
    "putListingSourceOnServer",
    "migrateLocalBackupToServer",
  ];
  const real = actual as unknown as Record<string, (...args: unknown[]) => unknown>;
  return {
    ...actual,
    ...Object.fromEntries(passThrough.map((name) => [name, vi.fn(real[name])])),
    ...Object.fromEntries(names.map((name) => [name, vi.fn()])),
  };
});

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

// ===========================================================================
// Spec L154 clauses 1-7 at component level (hook harness + React SSR, no DOM).
// ===========================================================================

const NOW = "2026-12-12T00:00:00.000Z";
const m = (fn: unknown) => fn as Mock;
/** Round 2 item 1: the live server revision GET /sites/:siteId reports. */
const SERVER_REVISION = 7;

type El = ReactElement<Record<string, unknown>>;
type Handle<P> = {
  readonly tree: ReactNode;
  readonly props: P;
  html: () => string;
  flush: () => void;
  settle: () => Promise<void>;
  /** Re-renders with the (mutated) props object, as a parent re-render would. */
  rerender: () => void;
  unmount: () => void;
};

const mounts: Array<{ unmount: () => void }> = [];

const decode = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
const plain = (html: string) => decode(html.replace(/<[^>]+>/g, ""));
const markup = (node: ReactNode) =>
  renderToStaticMarkup(createElement(Fragment, null, node)).replace(/<!-- -->/g, "");
const ssr = <P extends object>(component: (props: P) => ReactNode, props: P) =>
  markup(createElement(component as unknown as FunctionComponent<P>, props));

/** Mounts a component in the hook harness; `tree` is its latest returned element tree. */
function mount<P>(component: (props: P) => ReactNode, props: P): Handle<P> {
  const frame = hk.newFrame();
  let tree: ReactNode = null;
  const render = () => {
    frame.cursor = 0;
    frame.dirty = false;
    hk.st.active = frame;
    try {
      tree = component(props);
    } finally {
      hk.st.active = null;
    }
    for (const run of frame.queue.splice(0)) run();
  };
  const flush = () => {
    for (let i = 0; frame.dirty; i++) {
      if (i > 50) throw new Error("render loop");
      render();
    }
  };
  render();
  flush();
  const handle: Handle<P> = {
    get tree() {
      return tree;
    },
    props,
    html: () => markup(tree),
    flush,
    async settle() {
      for (let i = 0; i < 12; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        flush();
      }
    },
    rerender() {
      render();
      flush();
    },
    unmount() {
      if (frame.dead) return;
      frame.dead = true;
      for (const effect of frame.effects) {
        if (typeof effect.cleanup === "function") (effect.cleanup as () => void)();
      }
      for (const unsubscribe of frame.unsubs) unsubscribe();
    },
  };
  mounts.push(handle);
  return handle;
}

function walk(node: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
  } else if (isValidElement(node)) {
    const el = node as El;
    out.push(el);
    for (const [key, value] of Object.entries(el.props)) {
      if (key === "children" || isValidElement(value) || Array.isArray(value)) walk(value, out);
    }
  }
  return out;
}
const nodes = (root: unknown) =>
  walk(root !== null && typeof root === "object" && "tree" in root ? (root as { tree: unknown }).tree : root);
const textOf = (node: unknown) => plain(markup(node as ReactNode)).trim();
function find(root: unknown, pred: (el: El) => boolean, what: string): El {
  const el = nodes(root).find(pred);
  if (!el) throw new Error(`element not found: ${what}`);
  return el;
}
const byLabel = (root: unknown, label: string) =>
  find(root, (el) => el.props["aria-label"] === label, `[aria-label="${label}"]`);
const byTestId = (root: unknown, id: string) =>
  find(root, (el) => el.props["data-testid"] === id, `[data-testid="${id}"]`);
/** BusyLabel renders the idle and the busy text, so a busy-capable button matches by prefix. */
const buttonIn = (root: unknown, text: string) =>
  find(
    root,
    (el) => {
      if (el.type !== "button") return false;
      const t = textOf(el.props.children);
      return t === text || t.startsWith(text);
    },
    `button "${text}"`,
  );
const formWith = (root: unknown, label: string) =>
  find(
    root,
    (el) => el.type === "form" && walk(el.props.children).some((c) => c.props["aria-label"] === label),
    `form containing "${label}"`,
  );
const fire = (el: El, name: string, event: unknown) => (el.props[name] as (e: unknown) => unknown)(event);
const change = (el: El, value: string) => fire(el, "onChange", { target: { value } });
const click = (el: El) => fire(el, "onClick", { preventDefault: () => undefined });
function submit(el: El) {
  const preventDefault = vi.fn();
  fire(el, "onSubmit", { preventDefault });
  return preventDefault;
}

/** The element whose opening tag holds `marker`, through its balanced closing tag. */
function block(html: string, marker: string): string {
  const at = html.indexOf(marker);
  if (at < 0) return "";
  const start = html.lastIndexOf("<", at);
  const tag = /^<([a-z0-9]+)/.exec(html.slice(start))?.[1] ?? "div";
  const re = new RegExp(`<${tag}[\\s>/]|</${tag}>`, "g");
  re.lastIndex = start;
  let depth = 0;
  for (let hit = re.exec(html); hit; hit = re.exec(html)) {
    depth += hit[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return html.slice(start, hit.index + hit[0].length);
  }
  return html.slice(start);
}
const openTag = (html: string, marker: string) => {
  const at = html.indexOf(marker);
  return at < 0 ? "" : html.slice(html.lastIndexOf("<", at), html.indexOf(">", at) + 1);
};
type Btn = { attrs: string; text: string; disabled: boolean };
const buttons = (html: string): Btn[] =>
  [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, inner]) => ({
    attrs,
    text: plain(inner).trim(),
    disabled: /\sdisabled=""/.test(attrs),
  }));
const findButton = (html: string, text: string) =>
  buttons(html).find((b) => b.text === text || b.text.startsWith(text));
const hasButton = (html: string, text: string) => findButton(html, text) !== undefined;
const firstP = (html: string) => plain(/<p[^>]*>([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "").trim();
const siteIds = (html: string) => [...html.matchAll(/data-site-id="([^"]+)"/g)].map(([, id]) => id).sort();

// ---- fixtures -------------------------------------------------------------

type CommandResult = { ok: boolean; state?: StudioState; code?: string };
const okState = (result: CommandResult): StudioState => {
  if (!result.ok || !result.state) throw new Error(String(result.code));
  return result.state;
};
const revisionOf = (state: StudioState, siteId: string) => findSiteMetadata(state, siteId)?.siteRevision ?? 0;

/** Default site + site-a, site-b, a hidden site and an archived site; one default-site release. */
function fixture(): StudioState {
  const seed = createSeed();
  const products = seed.products.map((p, i) => (i < 3 ? { ...p, status: "ready" as const } : p));
  const first = products[0].id;
  let state: StudioState = { ...seed, products, site: { ...seed.site, productIds: [first], generated: true } };
  const sites = [
    ["site-a", "a-store", "A 店"],
    ["site-b", "b-store", "B 店"],
    ["site-hidden-9", "hidden-store", "隐藏九号店"],
    ["site-arch", "arch-store", "归档店"],
  ] as const;
  for (const [id, slug, name] of sites) {
    const draft = { ...structuredClone(state.site), productIds: [first], generated: true };
    state = okState(createLocalSite(state, { id, slug, name, draft }, NOW));
  }
  state = okState(archiveLocalSite(state, "site-arch", NOW));
  const release: Release = {
    id: "rel-1",
    version: 1,
    createdAt: NOW,
    site: structuredClone(state.site),
    products: state.products.filter((p) => p.status === "ready"),
  };
  return { ...state, releases: [release] };
}
const heldOnB = (state: StudioState) =>
  okState(delistLocalSite(state, "site-b", revisionOf(state, "site-b"), NOW));

const cloud = (role: Role, siteRoles?: CloudSession["siteRoles"]): CloudSession => ({
  ...session(role, siteRoles),
  revision: 1,
});
const MIXED = () => cloud("viewer", [grant("site-default", "viewer"), grant("site-a", "viewer"), grant("site-b", "editor")]);
const OPERATOR_B = () => cloud("viewer", [grant("site-default", "viewer"), grant("site-b", "operator")]);
const EDITOR_B = () => cloud("viewer", [grant("site-default", "viewer"), grant("site-b", "editor")]);
const MERCHANDISER = () => cloud("merchandiser", [grant("site-default", "merchandiser")]);

function suggestion(id: string, siteId: string, reviewStatus: SuggestionRecord["reviewStatus"]): SuggestionRecord {
  return {
    id,
    tenantId: "tenant-1",
    target: { kind: "site", field: "headline", siteId },
    content: "新标题",
    generatedBy: "mock-model",
    source: "llm_suggestion",
    promptVersion: "v1",
    reviewStatus,
    cost: { inputTokens: 1, outputTokens: 1, estimatedUsdMicros: 1 },
    createdBy: "u1",
    createdAt: NOW,
    ...(reviewStatus === "accepted" ? { previousValue: "旧标题", decidedBy: "u1", decidedAt: NOW } : {}),
  } as SuggestionRecord;
}

const MEMBERS = {
  members: [
    { userId: "u2", role: "editor" },
    { userId: "u-owner", role: "owner" },
    { userId: "u-admin", role: "admin" },
  ],
  revision: 3,
};

const CLIENT_FNS = [
  fetchHealth,
  fetchWorkspace,
  fetchAiBudget,
  getAiModels,
  listSuggestions,
  generateSuggestion,
  actOnSuggestion,
  listAuditLogs,
  fetchShopifyState,
  fetchSchedulerConfigApi,
  fetchAuthMe,
  fetchSiteDetail,
  delistSiteOnServer,
  relistSiteOnServer,
  listSiteMembersOnServer,
  putSiteMemberRoleOnServer,
  deleteSiteMemberRoleOnServer,
  createSiteReleaseOnServer,
  restoreSiteReleaseOnServer,
];

beforeEach(() => {
  for (const fn of CLIENT_FNS) m(fn).mockReset();
  resetSessionModelController();
  m(fetchHealth).mockRejectedValue(new Error("offline"));
  // Older server: the generation form falls back to the legacy provider select.
  m(getAiModels).mockRejectedValue(apiError(409, "LLM_ROUTE_UNSUPPORTED"));
  m(fetchWorkspace).mockImplementation(async (s: CloudSession) => ({
    state: createSeed(),
    tenant: { id: "tenant-1", name: "T", slug: "t" },
    role: s.role,
    permissions: s.permissions,
    revision: 1,
  }));
  m(fetchAiBudget).mockResolvedValue(null);
  m(listSuggestions).mockResolvedValue({ suggestions: [] });
  m(listAuditLogs).mockResolvedValue({ logs: [] });
  m(fetchShopifyState).mockResolvedValue({ connection: null, mappings: [], webhookJobs: [] });
  m(fetchSchedulerConfigApi).mockResolvedValue({
    config: { enabled: false, intervalMinutes: 60, lowStockThreshold: 10, timezone: "Asia/Shanghai", notifyWebhookUrl: "" },
  });
  m(fetchAuthMe).mockRejectedValue(new Error("auth/me unavailable"));
  m(generateSuggestion).mockResolvedValue({ suggestion: suggestion("sug-new", "site-b", "pending") });
  m(actOnSuggestion).mockResolvedValue({});
  m(listSiteMembersOnServer).mockResolvedValue(MEMBERS);
  m(putSiteMemberRoleOnServer).mockResolvedValue({});
  m(deleteSiteMemberRoleOnServer).mockResolvedValue({});
  m(createSiteReleaseOnServer).mockResolvedValue({});
  m(delistSiteOnServer).mockResolvedValue({});
  m(relistSiteOnServer).mockResolvedValue({});
  m(fetchSiteDetail).mockImplementation(async () => ({ siteRevision: SERVER_REVISION, draft: {} }));
});

afterEach(() => {
  for (const handle of mounts.splice(0)) handle.unmount();
  vi.unstubAllGlobals();
});

// ---- per-component mounts ------------------------------------------------------

type PanelProps = Parameters<typeof SiteRoleGrantsPanel>[0];
function stubWindowTimers() {
  // The panel's slow-load timer is the only window access; node has no window.
  vi.stubGlobal("window", {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  });
}

async function mountPanel(overrides: Partial<PanelProps> = {}) {
  stubWindowTimers();
  const props: PanelProps = {
    session: session("owner"),
    sites: [
      { id: "site-default", name: "默认站点" },
      { id: "site-b", name: "B 店" },
    ],
    initialSiteId: "site-b",
    knownMembers: { "u-known-admin": { email: "admin@example.test", role: "admin" } },
    onToast: vi.fn(),
    onRefreshAccess: vi.fn(async () => undefined),
    onSiteRevoked: vi.fn(),
    ...overrides,
  };
  const h = mount(SiteRoleGrantsPanel, props);
  await h.settle();
  return h;
}
const userInput = (root: unknown) =>
  find(root, (el) => el.type === "input" && String(el.props.id ?? "").endsWith("-user"), "成员用户 ID input");
const grantForm = (root: unknown) =>
  find(root, (el) => el.type === "form" && el.props["aria-label"] === "授予站点角色", "授予站点角色 form");
async function grantVia(h: Handle<PanelProps>, userId: string, role: string) {
  change(userInput(h), userId);
  h.flush();
  change(byLabel(h, "授予的站点角色"), role);
  h.flush();
  const preventDefault = submit(grantForm(h));
  await h.settle();
  return preventDefault;
}

type WorkbenchProps = Parameters<typeof CloudWorkbench>[0];
async function mountWorkbench(s: CloudSession, overrides: Partial<WorkbenchProps> = {}) {
  const props: WorkbenchProps = {
    localState: fixture(),
    onLocalDraft: vi.fn(),
    session: s,
    onSessionChange: vi.fn(),
    serverSnapshot: "",
    onServerSnapshot: vi.fn(),
    onApplyServerState: vi.fn(),
    onToast: vi.fn(),
    onRefreshCloudAccess: vi.fn(async () => undefined),
    onSiteRevoked: vi.fn(),
    ...overrides,
  };
  const h = mount(CloudWorkbench, props);
  await h.settle();
  return h;
}
function aimAt(h: Handle<WorkbenchProps>, siteId: string) {
  change(byLabel(h, "建议目标类型"), "site");
  h.flush();
  change(byLabel(h, "目标站点"), siteId);
  h.flush();
}
const generateButton = (root: unknown) =>
  find(
    root,
    (el) => el.type === "button" && el.props.type === "submit" && textOf(el.props.children).startsWith("生成文案建议"),
    "生成文案建议",
  );
async function generate(h: Handle<WorkbenchProps>) {
  const preventDefault = submit(formWith(h, "建议目标类型"));
  await h.settle();
  return preventDefault;
}
const optionValues = (el: El) => walk(el.props.children).filter((o) => o.type === "option").map((o) => o.props.value);

type BuilderProps = Parameters<typeof Builder>[0];
const builderProps = (
  state: StudioState,
  siteId: string,
  cloudSession: CloudSession | null,
  overrides: Partial<BuilderProps> = {},
): BuilderProps => ({
  state,
  siteId,
  cloudSession,
  onSave: () => true,
  onRelease: vi.fn(),
  onRestoreRelease: vi.fn(),
  onRevertBackup: vi.fn(),
  onRefreshCloudAccess: vi.fn(async () => undefined),
  onCloudSiteRevoked: vi.fn(),
  ...overrides,
});

type WorkspaceProps = Parameters<typeof SiteWorkspace>[0];
const workspaceProps = (
  state: StudioState,
  activeSiteId: string,
  cloudSession: CloudSession | null,
  overrides: Partial<WorkspaceProps> = {},
): WorkspaceProps => ({
  state,
  activeSiteId,
  cloudSession,
  focus: null,
  onCommit: vi.fn(() => true),
  onToast: vi.fn(),
  onAddProducts: vi.fn(),
  onActiveSiteChange: vi.fn(),
  pendingOrder: null,
  onPendingOrderChange: vi.fn(),
  builderPending: null,
  onDiscardBuilder: vi.fn(),
  buildDefaultSite: (s: StudioState) => s,
  onReplaceBuilderPending: vi.fn(),
  onRefreshCloudAccess: vi.fn(async () => undefined),
  onCloudSiteRevoked: vi.fn(),
  ...overrides,
});
const directoryPanel = (root: unknown) => find(root, (el) => el.type === SiteDirectoryPanel, "SiteDirectoryPanel");
/** The directory hides archived rows until 显示已归档站点 is ticked; tick it and render the directory. */
function directoryShowingArchived(props: WorkspaceProps): string {
  const ws = mount(SiteWorkspace, props);
  const dir = mount(SiteDirectoryPanel, directoryPanel(ws).props as Parameters<typeof SiteDirectoryPanel>[0]);
  const toggle = find(dir, (el) => el.type === "label" && textOf(el.props.children) === "显示已归档站点", "显示已归档站点");
  const box = find(toggle.props.children, (el) => el.type === "input", "archive checkbox");
  fire(box, "onChange", { target: { checked: true } });
  dir.flush();
  return dir.html();
}
const textareaAfter = (html: string, label: string) =>
  new RegExp(`${label}[^<]*<textarea[^>]*>`).exec(html)?.[0] ?? "";

// ---- clause 1 -----------------------------------------------------------------

describe("L154 clause 1: SiteRoleGrantsPanel / CloudWorkbench keyboard, a11y and CRUD", () => {
  it("loads the binding list through listSiteMembersOnServer for the selected site", async () => {
    const h = await mountPanel();
    expect(m(listSiteMembersOnServer)).toHaveBeenCalledTimes(1);
    expect(m(listSiteMembersOnServer)).toHaveBeenCalledWith(h.props.session, "site-b");
    const html = h.html();
    expect(html).toContain('aria-label="站点成员角色列表"');
    expect(html).toContain('data-testid="site-role-row-u2"');
  });

  it("uses only native controls with accessible labels and no negative tabIndex", async () => {
    const h = await mountPanel();
    const html = h.html();
    expect(html).not.toMatch(/tabindex="-/);
    expect(html).not.toContain('role="button"');
    const all = buttons(html);
    expect(all.length).toBeGreaterThan(0);
    for (const b of all) expect(b.attrs).toMatch(/\stype="(button|submit)"/);
    for (const tag of html.match(/<select[^>]*>/g) ?? []) expect(tag).toMatch(/aria-label="[^"]+"/);
    for (const label of ["选择站点", "搜索成员", "按角色筛选", "调整 u2 的站点角色", "授予的站点角色"]) {
      expect(html).toContain(`aria-label="${label}"`);
    }
    // The member id input is named by its wrapping <label> (no aria-label in source).
    const unlabelled = (html.match(/<input[^>]*>/g) ?? []).filter((tag) => !tag.includes("aria-label="));
    expect(unlabelled).toHaveLength(1);
    expect(html).toMatch(/<label><span>成员用户 ID<\/span><input[^>]*type="text"/);
  });

  it("Enter in the grant form (onSubmit) calls putSiteMemberRoleOnServer with role and expectedRevision", async () => {
    const h = await mountPanel();
    const preventDefault = await grantVia(h, "u3", "editor");
    expect(preventDefault).toHaveBeenCalled();
    expect(m(putSiteMemberRoleOnServer)).toHaveBeenCalledTimes(1);
    expect(m(putSiteMemberRoleOnServer)).toHaveBeenCalledWith(h.props.session, "site-b", "u3", "editor", 3);
    expect(m(h.props.onToast)).toHaveBeenCalledWith(`已为成员 u3 授予站点角色「${SITE_ROLE_LABELS.editor}」`);
    expect(m(listSiteMembersOnServer)).toHaveBeenCalledTimes(2);
    expect(m(h.props.onRefreshAccess)).toHaveBeenCalledTimes(1);
    expect(userInput(h).props.value).toBe("");
  });

  it("a field error sets aria-invalid and aria-describedby to a role=alert message", async () => {
    const h = await mountPanel();
    expect(userInput(h).props["aria-invalid"]).toBeUndefined();
    submit(grantForm(h));
    await h.settle();
    const input = userInput(h);
    const error = find(h, (el) => el.type === "p" && el.props.className === "field-error", "field error");
    expect(input.props["aria-invalid"]).toBe(true);
    expect(input.props["aria-describedby"]).toBe(error.props.id);
    expect(error.props.role).toBe("alert");
    expect(textOf(error.props.children)).toBe(renderSiteErrorCopy("VALIDATION_FAILED"));
    expect(m(putSiteMemberRoleOnServer)).not.toHaveBeenCalled();
  });

  it("update calls put with the row's new role; remove calls deleteSiteMemberRoleOnServer with the revision", async () => {
    const h = await mountPanel();
    const row = () => byTestId(h, "site-role-row-u2");
    expect(buttonIn(row(), "更新站点角色").props.disabled).toBe(true);
    change(byLabel(row(), "调整 u2 的站点角色"), "operator");
    h.flush();
    expect(buttonIn(row(), "更新站点角色").props.disabled).toBe(false);
    click(buttonIn(row(), "更新站点角色"));
    await h.settle();
    expect(m(putSiteMemberRoleOnServer)).toHaveBeenCalledWith(h.props.session, "site-b", "u2", "operator", 3);
    click(buttonIn(row(), "移除站点角色"));
    await h.settle();
    expect(m(deleteSiteMemberRoleOnServer)).toHaveBeenCalledTimes(1);
    expect(m(deleteSiteMemberRoleOnServer)).toHaveBeenCalledWith(h.props.session, "site-b", "u2", 3);
    expect(m(h.props.onToast)).toHaveBeenCalledWith("已移除成员 u2 的站点角色");
  });

  it("an empty binding list shows site-role-empty", async () => {
    m(listSiteMembersOnServer).mockResolvedValue({ members: [], revision: 1 });
    const html = (await mountPanel()).html();
    expect(html).toContain('data-testid="site-role-empty"');
    expect(plain(block(html, 'data-testid="site-role-empty"'))).toContain("暂无单站权限配置");
    expect(html).not.toContain('aria-label="站点成员角色列表"');
  });

  it("a filter without matches shows site-role-no-match with 清空筛选条件, which restores the list", async () => {
    const h = await mountPanel();
    change(byLabel(h, "搜索成员"), "nobody-here");
    h.flush();
    let html = h.html();
    expect(html).toContain('data-testid="site-role-no-match"');
    expect(plain(block(html, 'data-testid="site-role-no-match"'))).toContain("未找到匹配成员");
    click(buttonIn(byTestId(h, "site-role-no-match"), "清空筛选条件"));
    h.flush();
    expect(h.html()).toContain('aria-label="站点成员角色列表"');
    change(byLabel(h, "按角色筛选"), "reviewer");
    h.flush();
    html = h.html();
    expect(html).toContain('data-testid="site-role-no-match"');
    expect(hasButton(block(html, 'data-testid="site-role-no-match"'), "清空筛选条件")).toBe(true);
  });

  it("CloudWorkbench mounts the panel for a manager; AI form controls are labelled, no negative tabIndex", async () => {
    const h = await mountWorkbench(cloud("owner"));
    const html = h.html();
    expect(html).not.toMatch(/tabindex="-/);
    expect(html).toContain('data-testid="site-role-panel"');
    const panel = find(h, (el) => el.type === SiteRoleGrantsPanel, "SiteRoleGrantsPanel");
    expect(panel.props.session).toBe(h.props.session);
    const ai = block(html, 'data-testid="ai-suggestion-workbench"');
    for (const tag of ai.match(/<select[^>]*>/g) ?? []) expect(tag).toMatch(/aria-label="[^"]+"/);
    for (const b of buttons(ai)) expect(b.attrs).toMatch(/\stype="(button|submit)"/);
    expect(ai).toContain('aria-label="品牌语气要求"');
  });
});

// ---- clause 2 -----------------------------------------------------------------

describe("L154 clause 2: owner/admin protections", () => {
  it("offers exactly ASSIGNABLE_SITE_ROLES in every role picker", async () => {
    const h = await mountPanel();
    expect(optionValues(byLabel(h, "授予的站点角色"))).toEqual([...ASSIGNABLE_SITE_ROLES]);
    expect(optionValues(byLabel(h, "调整 u2 的站点角色"))).toEqual([...ASSIGNABLE_SITE_ROLES]);
    expect(optionValues(byLabel(h, "按角色筛选"))).toEqual(["all", ...ASSIGNABLE_SITE_ROLES]);
  });

  it("owner/admin rows show a protected chip and have no edit or remove controls", async () => {
    const html = (await mountPanel()).html();
    for (const [userId, chip] of [
      ["u-owner", "租户所有者"],
      ["u-admin", "租户管理员"],
    ] as const) {
      const row = block(html, `data-testid="site-role-row-${userId}"`);
      expect(row).toContain(`<span class="status-chip">${chip}</span>`);
      expect(row).not.toContain("<select");
      expect(row).not.toContain("<button");
    }
    const editable = block(html, 'data-testid="site-role-row-u2"');
    expect(hasButton(editable, "更新站点角色") && hasButton(editable, "移除站点角色")).toBe(true);
  });

  it.each([
    ["yourself", "u1"],
    ["an owner binding", "u-owner"],
    ["a known tenant admin", "u-known-admin"],
  ])("rejects targeting %s with SITE_ROLE_ANTI_LOCKOUT_COPY and sends nothing", async (_label, userId) => {
    const h = await mountPanel();
    await grantVia(h, userId, "viewer");
    const error = find(h, (el) => el.type === "p" && el.props.className === "field-error", "field error");
    expect(textOf(error.props.children)).toBe(SITE_ROLE_ANTI_LOCKOUT_COPY);
    expect(error.props.role).toBe("alert");
    expect(m(putSiteMemberRoleOnServer)).not.toHaveBeenCalled();
  });

  it("non-managers see site-role-denied with no list, no form and no request", async () => {
    const h = await mountPanel({ session: session("viewer", [grant("site-default", "viewer")]) });
    const html = h.html();
    expect(html).toContain('data-testid="site-role-denied"');
    expect(html).toContain("单站成员权限管理不可用");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<select");
    expect(html).not.toContain("站点成员角色列表");
    expect(m(listSiteMembersOnServer)).not.toHaveBeenCalled();
  });

  it("CloudWorkbench for a non-manager: site-role-denied and no tenant member upsert card", async () => {
    const html = (await mountWorkbench(OPERATOR_B())).html();
    expect(html).toContain('data-testid="site-role-denied"');
    expect(html).not.toContain('aria-label="授予站点角色"');
    expect(html).not.toContain('aria-label="成员角色权限管理"');
    expect(html).not.toContain("添加或调整租户成员角色");
    expect(m(listSiteMembersOnServer)).not.toHaveBeenCalled();
  });
});

// ---- clause 3 -----------------------------------------------------------------

describe("L154 clause 3: viewer on site-a, editor on site-b (same user)", () => {
  it("site-a: 只读 chip, no 编辑站点信息, read-only assortment and Builder", () => {
    const state = fixture();
    const s = MIXED();
    const ws = ssr(SiteWorkspace, workspaceProps(state, "site-a", s));
    const rowA = block(ws, 'data-site-id="site-a"');
    expect(plain(rowA)).toContain("只读");
    expect(hasButton(rowA, "编辑站点信息")).toBe(false);
    expect(ws).toContain('data-testid="site-assortment-read-only"');
    const b = ssr(Builder, builderProps(state, "site-a", s));
    expect(b).toContain('data-testid="builder-read-only"');
    expect(findButton(b, "生成并保存草稿")?.disabled).toBe(true);
    expect(textareaAfter(b, "品牌故事长文")).toContain('disabled=""');
    const picks = block(b, 'aria-label="站点商品选择"').match(/<input[^>]*>/g) ?? [];
    expect(picks.length).toBeGreaterThan(0);
    for (const tag of picks) expect(tag).toContain('disabled=""');
  });

  it("site-b: no 只读 chip, 编辑站点信息 offered, writable assortment and Builder", () => {
    const state = fixture();
    const s = MIXED();
    const ws = ssr(SiteWorkspace, workspaceProps(state, "site-b", s));
    const rowB = block(ws, 'data-site-id="site-b"');
    expect(plain(rowB)).not.toContain("只读");
    expect(findButton(rowB, "编辑站点信息")?.disabled).toBe(false);
    expect(ws).toContain('data-testid="site-assortment"');
    expect(ws).not.toContain('data-testid="site-assortment-read-only"');
    const b = ssr(Builder, builderProps(state, "site-b", s));
    expect(b).not.toContain('data-testid="builder-read-only"');
    expect(findButton(b, "生成并保存草稿")?.disabled).toBe(false);
    expect(textareaAfter(b, "品牌故事长文")).not.toBe("");
    expect(textareaAfter(b, "品牌故事长文")).not.toContain('disabled=""');
    for (const tag of block(b, 'aria-label="站点商品选择"').match(/<input[^>]*>/g) ?? []) {
      expect(tag).not.toContain('disabled=""');
    }
  });
});

// ---- clause 4 -----------------------------------------------------------------

describe("L154 clause 4: viewer on site-default, operator on site-b", () => {
  it("site-b offers 手动暂停收录 / 确认重新收录, never 新建站点 / 归档站点 / 恢复站点; listing source is denied", () => {
    const state = fixture();
    const s = OPERATOR_B();
    const live = ssr(SiteWorkspace, workspaceProps(state, "site-b", s));
    expect(findButton(block(live, 'data-site-id="site-b"'), "手动暂停收录")?.disabled).toBe(false);
    const held = ssr(SiteWorkspace, workspaceProps(heldOnB(state), "site-b", s));
    expect(findButton(block(held, 'data-site-id="site-b"'), "确认重新收录")?.disabled).toBe(false);
    // Even with a visible archived site, lifecycle stays with tenant managers.
    const withArchived = cloud("viewer", [grant("site-default", "viewer"), grant("site-b", "operator"), grant("site-arch", "operator")]);
    const arch = directoryShowingArchived(workspaceProps(state, "site-b", withArchived));
    expect(siteIds(arch)).toContain("site-arch");
    for (const label of ["新建站点", "归档站点", "恢复站点"]) expect(hasButton(arch, label)).toBe(false);
    for (const html of [live, held]) {
      for (const label of ["新建站点", "归档站点", "恢复站点"]) expect(hasButton(html, label)).toBe(false);
      expect(html).toContain('data-testid="listing-source-denied"');
      expect(html).not.toContain('data-testid="listing-source-input"');
    }
  });

  it("the listing actions call delistSiteOnServer / relistSiteOnServer with the site revision", async () => {
    const s = OPERATOR_B();
    const state = fixture();
    const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s));
    expect(directoryPanel(h).props.permissions).toEqual({ canCreate: false, canManageLifecycle: false, canManageListing: true });
    (directoryPanel(h).props.onDelist as (id: string) => void)("site-b");
    await h.settle();
    expect(m(delistSiteOnServer)).toHaveBeenCalledWith(s, "site-b", SERVER_REVISION);
    const heldState = heldOnB(state);
    const h2 = mount(SiteWorkspace, workspaceProps(heldState, "site-b", s));
    (directoryPanel(h2).props.onRelist as (id: string, body: { confirm: true }) => void)("site-b", { confirm: true });
    await h2.settle();
    expect(m(relistSiteOnServer)).toHaveBeenCalledWith(s, "site-b", SERVER_REVISION, { confirm: true });
  });

  it("Builder: 发布站点版本 (builder-cloud-publish) enabled on site-b; restore absent there and disabled on site-default", () => {
    const state = fixture();
    const s = OPERATOR_B();
    const b = ssr(Builder, builderProps(state, "site-b", s));
    expect(b).toContain('data-testid="builder-cloud-publish"');
    expect(openTag(b, 'data-testid="builder-cloud-publish"')).not.toContain('disabled=""');
    expect(findButton(b, "发布站点版本")?.disabled).toBe(false);
    // M2-S8b F2: site-b has its own (empty) history panel; no restore without a snapshot.
    expect(b).toContain('data-testid="release-history-panel"');
    expect(buttons(b).some((x) => x.text.startsWith("恢复版本"))).toBe(false);
    const d = ssr(Builder, builderProps(state, "site-default", s));
    expect(findButton(d, "恢复版本 #1")?.disabled).toBe(true);
  });

  it("CloudWorkbench: site AI generate enabled on site-b; AI accept/reject/revoke absent; site-role-denied shown", async () => {
    m(listSuggestions).mockResolvedValue({
      suggestions: [suggestion("sug-p", "site-b", "pending"), suggestion("sug-a", "site-b", "accepted")],
    });
    const h = await mountWorkbench(OPERATOR_B());
    aimAt(h, "site-b");
    expect(generateButton(h).props.disabled).toBe(false);
    const html = h.html();
    expect(html).not.toContain('data-testid="site-ai-denied"');
    expect(html).toContain('data-testid="site-role-denied"');
    for (const id of ["sug-p", "sug-a"]) {
      const item = block(html, `data-testid="suggestion-item-${id}"`);
      expect(item).not.toBe("");
      for (const label of ["采纳写入", "驳回", "撤销采纳（恢复原文）"]) expect(hasButton(item, label)).toBe(false);
    }
    aimAt(h, "site-default");
    expect(generateButton(h).props.disabled).toBe(true);
    expect(h.html()).toContain('data-testid="site-ai-denied"');
  });
});

// ---- clause 5 -----------------------------------------------------------------

describe("L154 clause 5: role matrix", () => {
  it("merchandiser on site-default: every site action is denied", async () => {
    const state = fixture();
    const s = MERCHANDISER();
    const ws = ssr(SiteWorkspace, workspaceProps(state, "site-default", s));
    expect(ws).toContain('data-testid="site-directory-read-only"');
    expect(ws).toContain('data-testid="site-assortment-read-only"');
    expect(ws).toContain('data-testid="listing-source-denied"');
    expect(plain(block(ws, 'data-site-id="site-default"'))).toContain("只读");
    for (const label of ["编辑站点信息", "手动暂停收录", "确认重新收录", "新建站点", "归档站点", "恢复站点"]) {
      expect(hasButton(ws, label)).toBe(false);
    }
    const b = ssr(Builder, builderProps(state, "site-default", s));
    expect(b).toContain('data-testid="builder-read-only"');
    for (const label of ["生成并保存草稿", "发布前检查", "恢复版本 #1"]) expect(findButton(b, label)?.disabled).toBe(true);
    m(listSuggestions).mockResolvedValue({ suggestions: [suggestion("sug-d", "site-default", "pending")] });
    const h = await mountWorkbench(s);
    aimAt(h, "site-default");
    expect(generateButton(h).props.disabled).toBe(true);
    const html = h.html();
    expect(html).toContain('data-testid="site-ai-denied"');
    const item = block(html, 'data-testid="suggestion-item-sug-d"');
    for (const label of ["采纳写入", "驳回"]) expect(hasButton(item, label)).toBe(false);
  });

  it("editor on site-b: AI generate and accept/reject/revoke enabled; listing, publish and restore unavailable", async () => {
    const state = fixture();
    const s = EDITOR_B();
    m(listSuggestions).mockResolvedValue({
      suggestions: [suggestion("sug-p", "site-b", "pending"), suggestion("sug-a", "site-b", "accepted")],
    });
    const h = await mountWorkbench(s);
    aimAt(h, "site-b");
    expect(generateButton(h).props.disabled).toBe(false);
    const html = h.html();
    const pending = block(html, 'data-testid="suggestion-item-sug-p"');
    expect(findButton(pending, "采纳写入")?.disabled).toBe(false);
    expect(findButton(pending, "驳回")?.disabled).toBe(false);
    expect(findButton(block(html, 'data-testid="suggestion-item-sug-a"'), "撤销采纳（恢复原文）")?.disabled).toBe(false);
    click(buttonIn(byTestId(h, "suggestion-item-sug-p"), "驳回"));
    await h.settle();
    expect(m(actOnSuggestion)).toHaveBeenCalledWith(s, "sug-p", "reject", { force: false });
    expect(m(h.props.onToast)).toHaveBeenCalledWith("已驳回该条文案建议");

    for (const ws of [ssr(SiteWorkspace, workspaceProps(state, "site-b", s)), ssr(SiteWorkspace, workspaceProps(heldOnB(state), "site-b", s))]) {
      expect(hasButton(ws, "手动暂停收录")).toBe(false);
      expect(hasButton(ws, "确认重新收录")).toBe(false);
    }
    const b = ssr(Builder, builderProps(state, "site-b", s));
    expect(openTag(b, 'data-testid="builder-cloud-publish"')).toContain('disabled=""');
    expect(buttons(b).some((x) => x.text.startsWith("恢复版本"))).toBe(false);
    expect(findButton(ssr(Builder, builderProps(state, "site-default", s)), "恢复版本 #1")?.disabled).toBe(true);
  });

  it.each(["owner", "admin"] as const)("%s: every site action is enabled", async (role) => {
    const state = fixture();
    const s = cloud(role);
    const ws = ssr(SiteWorkspace, workspaceProps(state, "site-b", s));
    expect(ws).toContain('data-testid="listing-source-input"');
    expect(ws).not.toContain('data-testid="listing-source-denied"');
    expect(findButton(ws, "新建站点")?.disabled).toBe(false);
    const rowB = block(ws, 'data-site-id="site-b"');
    for (const label of ["编辑站点信息", "手动暂停收录", "归档站点"]) expect(findButton(rowB, label)?.disabled).toBe(false);
    const arch = directoryShowingArchived(workspaceProps(state, "site-b", s));
    expect(findButton(block(arch, 'data-site-id="site-arch"'), "恢复站点")?.disabled).toBe(false);
    const held = ssr(SiteWorkspace, workspaceProps(heldOnB(state), "site-b", s));
    expect(findButton(block(held, 'data-site-id="site-b"'), "确认重新收录")?.disabled).toBe(false);
    const d = ssr(Builder, builderProps(state, "site-default", s));
    expect(d).not.toContain('data-testid="builder-read-only"');
    for (const label of ["生成并保存草稿", "发布前检查", "恢复版本 #1"]) expect(findButton(d, label)?.disabled).toBe(false);
    expect(openTag(ssr(Builder, builderProps(state, "site-b", s)), 'data-testid="builder-cloud-publish"')).not.toContain('disabled=""');
    m(listSuggestions).mockResolvedValue({
      suggestions: [suggestion("sug-p", "site-b", "pending"), suggestion("sug-a", "site-b", "accepted")],
    });
    const h = await mountWorkbench(s);
    aimAt(h, "site-b");
    expect(generateButton(h).props.disabled).toBe(false);
    const html = h.html();
    expect(findButton(block(html, 'data-testid="suggestion-item-sug-p"'), "采纳写入")?.disabled).toBe(false);
    expect(findButton(block(html, 'data-testid="suggestion-item-sug-a"'), "撤销采纳（恢复原文）")?.disabled).toBe(false);
    expect(html).toContain('aria-label="成员角色权限管理"');
    expect(html).toContain('data-testid="site-role-panel"');
  });
});

// ---- clause 6 -----------------------------------------------------------------

describe("L154 clause 6: revoked or hidden sites never render", () => {
  it("SiteWorkspace omits hidden sites with no fallback, and is denied when access is revoked", () => {
    const state = fixture();
    const s = EDITOR_B();
    const html = ssr(SiteWorkspace, workspaceProps(state, "site-hidden-9", s));
    expect(siteIds(html)).toEqual(["site-b", "site-default"]);
    expect(html).not.toContain("site-hidden-9");
    expect(html).not.toContain("隐藏九号店");
    expect(html).not.toContain('data-testid="site-assortment"');
    const denied = ssr(SiteWorkspace, workspaceProps(state, "site-b", s, { cloudAccessDenied: true }));
    expect(denied).toContain('data-testid="site-directory-denied"');
    expect(siteIds(denied)).toEqual([]);
    expect(denied).not.toContain("site-hidden-9");
    expect(denied).not.toContain('data-testid="site-assortment"');
    const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s, { cloudAccessDenied: true }));
    expect(directoryPanel(h).props.status).toBe("denied");
  });

  it("SiteOverviewSummary counts and links only visible sites", () => {
    const state = fixture();
    const html = ssr(SiteOverviewSummary, { state, onOpenSite: vi.fn(), cloudSession: EDITOR_B() });
    expect(html).toContain('data-testid="site-overview"');
    expect(html).not.toContain("site-hidden-9");
    expect(html).not.toContain("隐藏九号店");
    for (const [, id] of html.matchAll(/data-site-overview-opener="readiness:([^"]+)"/g)) {
      expect(["site-default", "site-b"]).toContain(id);
    }
    const denied = ssr(SiteOverviewSummary, { state, onOpenSite: vi.fn(), cloudSession: EDITOR_B(), cloudAccessDenied: true });
    expect(denied).not.toContain("data-site-overview-opener");
    expect(denied).not.toContain("site-hidden-9");
    expect(/<dd>(\d+)<\/dd>/.exec(denied)?.[1]).toBe("0");
  });

  it("Builder on a hidden site shows builder-cloud-denied only (no site id, no fallback)", () => {
    const state = fixture();
    for (const [siteId, extra] of [
      ["site-hidden-9", {}],
      ["site-b", { cloudAccessDenied: true }],
    ] as const) {
      const html = ssr(Builder, builderProps(state, siteId, EDITOR_B(), extra));
      expect(html).toContain('data-testid="builder-cloud-denied"');
      expect(plain(html)).toContain("无法访问所选站点");
      for (const absent of ["site-hidden-9", "隐藏九号店", "builder-default-only-note", "release-history-panel", "builder-cloud-publish"]) {
        expect(html).not.toContain(absent);
      }
      expect(hasButton(html, "生成并保存草稿")).toBe(false);
    }
  });

  it("CloudWorkbench offers only visible sites to the AI form and the role panel", async () => {
    const h = await mountWorkbench(EDITOR_B());
    aimAt(h, "site-b");
    expect(optionValues(byLabel(h, "目标站点"))).toEqual(["site-default", "site-b"]);
    const panel = find(h, (el) => el.type === SiteRoleGrantsPanel, "SiteRoleGrantsPanel");
    expect((panel.props.sites as Array<{ id: string }>).map((x) => x.id)).toEqual(["site-default", "site-b"]);
    const html = h.html();
    expect(html).not.toContain("site-hidden-9");
    expect(html).not.toContain("隐藏九号店");
  });

  it("404 SITE_NOT_FOUND calls onSiteRevoked / onCloudSiteRevoked with the site", async () => {
    const notFound = () => apiError(404, "SITE_NOT_FOUND");
    const state = fixture();
    // Builder publish
    m(createSiteReleaseOnServer).mockRejectedValue(notFound());
    const b = mount(Builder, builderProps(state, "site-b", OPERATOR_B()));
    click(byTestId(b, "builder-cloud-publish"));
    await b.settle();
    expect(m(b.props.onCloudSiteRevoked)).toHaveBeenCalledWith("site-b");
    // SiteWorkspace listing
    m(delistSiteOnServer).mockRejectedValue(notFound());
    const w = mount(SiteWorkspace, workspaceProps(state, "site-b", OPERATOR_B()));
    (directoryPanel(w).props.onDelist as (id: string) => void)("site-b");
    await w.settle();
    expect(m(w.props.onCloudSiteRevoked)).toHaveBeenCalledWith("site-b");
    expect(directoryPanel(w).props.actionError).toBe(renderSiteErrorCopy("SITE_NOT_FOUND"));
    // Site AI generate
    m(generateSuggestion).mockRejectedValue(notFound());
    const h = await mountWorkbench(EDITOR_B());
    aimAt(h, "site-b");
    await generate(h);
    expect(m(h.props.onSiteRevoked)).toHaveBeenCalledWith("site-b");
    // Role panel load
    m(listSiteMembersOnServer).mockRejectedValue(notFound());
    const p = await mountPanel();
    expect(m(p.props.onSiteRevoked)).toHaveBeenCalledWith("site-b");
    expect(firstP(block(p.html(), 'data-testid="site-role-error"'))).toBe(renderSiteErrorCopy("SITE_NOT_FOUND"));
  });
});

// ---- clause 7 -----------------------------------------------------------------

const COPY_CASES = [
  {
    name: "403 PERMISSION_DENIED",
    error: () => apiError(403, "PERMISSION_DENIED"),
    grant: SITE_MANAGER_PERMISSION_DENIED_COPY,
    site: renderSiteErrorCopy("PERMISSION_DENIED"),
  },
  {
    name: "404 SITE_NOT_FOUND",
    error: () => apiError(404, "SITE_NOT_FOUND"),
    grant: renderSiteErrorCopy("SITE_NOT_FOUND"),
    site: renderSiteErrorCopy("SITE_NOT_FOUND"),
  },
  {
    name: "409 VERSION_CONFLICT",
    error: () => apiError(409, "VERSION_CONFLICT"),
    grant: renderSiteErrorCopy("VERSION_CONFLICT"),
    site: renderSiteErrorCopy("VERSION_CONFLICT"),
  },
  {
    name: "409 REVOKE_CONFLICT",
    error: () => apiError(409, "REVOKE_CONFLICT"),
    grant: renderSiteErrorCopy("REVOKE_CONFLICT"),
    site: renderSiteErrorCopy("REVOKE_CONFLICT"),
  },
  {
    name: "422 VALIDATION_FAILED",
    error: () => apiError(422, "VALIDATION_FAILED"),
    grant: renderSiteErrorCopy("VALIDATION_FAILED"),
    site: renderSiteErrorCopy("VALIDATION_FAILED"),
  },
  {
    name: "network failure",
    error: () => apiError(0, "NETWORK_UNREACHABLE"),
    grant: SITE_NETWORK_ERROR_COPY,
    site: SITE_NETWORK_ERROR_COPY,
  },
];
const LEAKS = /secret|site-hidden-9|site-b/;

describe("L154 clause 7: error copy and explicit recovery", () => {
  it.each(COPY_CASES)("site-role-error shows the exact $name copy (manager-only for 403)", async ({ error, grant: copy }) => {
    m(putSiteMemberRoleOnServer).mockRejectedValue(error());
    const h = await mountPanel();
    await grantVia(h, "u3", "editor");
    const banner = block(h.html(), 'data-testid="site-role-error"');
    expect(banner).toContain('role="alert"');
    expect(firstP(banner)).toBe(copy);
    expect(plain(banner)).not.toMatch(LEAKS);
    const view = formatCloudRoleError(error(), "grant");
    expect(hasButton(banner, "重新加载")).toBe(view.canRefresh);
    expect(hasButton(banner, "重试")).toBe(view.canRetry);
  });

  it.each(COPY_CASES)("site-ai-error shows the exact $name copy (site copy for 403)", async ({ error, site: copy }) => {
    m(generateSuggestion).mockRejectedValue(error());
    const h = await mountWorkbench(EDITOR_B());
    aimAt(h, "site-b");
    await generate(h);
    const banner = block(h.html(), 'data-testid="site-ai-error"');
    expect(banner).toContain('role="alert"');
    expect(firstP(banner)).toBe(copy);
    expect(plain(banner)).not.toMatch(LEAKS);
    const view = formatCloudRoleError(error(), "site");
    expect(hasButton(banner, "重试")).toBe(view.canRetry);
    expect(hasButton(banner, "刷新站点权限与建议")).toBe(view.canRefresh);
  });

  it.each(COPY_CASES)("builder-cloud-error shows the exact $name copy", async ({ error, site: copy }) => {
    m(createSiteReleaseOnServer).mockRejectedValue(error());
    const h = mount(Builder, builderProps(fixture(), "site-b", OPERATOR_B()));
    click(byTestId(h, "builder-cloud-publish"));
    await h.settle();
    const banner = block(h.html(), 'data-testid="builder-cloud-error"');
    expect(banner).toContain('role="alert"');
    expect(plain(banner).trim()).toContain(copy);
    expect(plain(banner)).not.toMatch(LEAKS);
    const view = formatCloudRoleError(error(), "site");
    expect(banner.includes('data-testid="builder-cloud-refresh"')).toBe(view.canRefresh);
    expect(banner.includes('data-testid="builder-cloud-retry"')).toBe(view.canRetry);
  });

  it("role panel: 重试 replays only the failed PUT and keeps the typed input; nothing retries on its own", async () => {
    m(putSiteMemberRoleOnServer).mockRejectedValue(apiError(0, "NETWORK_UNREACHABLE"));
    const h = await mountPanel();
    await grantVia(h, "u3", "editor");
    await h.settle();
    expect(m(putSiteMemberRoleOnServer)).toHaveBeenCalledTimes(1);
    expect(userInput(h).props.value).toBe("u3");
    click(buttonIn(byTestId(h, "site-role-error"), "重试"));
    await h.settle();
    expect(m(putSiteMemberRoleOnServer)).toHaveBeenCalledTimes(2);
    expect(m(putSiteMemberRoleOnServer).mock.calls[1]).toEqual(m(putSiteMemberRoleOnServer).mock.calls[0]);
    expect(m(listSiteMembersOnServer)).toHaveBeenCalledTimes(1);
    expect(m(h.props.onRefreshAccess)).not.toHaveBeenCalled();
    expect(userInput(h).props.value).toBe("u3");
  });

  it("role panel: 重新加载 after a 409 re-reads the list and access without re-sending the PUT", async () => {
    m(putSiteMemberRoleOnServer).mockRejectedValue(apiError(409, "VERSION_CONFLICT"));
    const h = await mountPanel();
    await grantVia(h, "u3", "editor");
    expect(hasButton(block(h.html(), 'data-testid="site-role-error"'), "重试")).toBe(false);
    click(buttonIn(byTestId(h, "site-role-error"), "重新加载"));
    await h.settle();
    expect(m(listSiteMembersOnServer)).toHaveBeenCalledTimes(2);
    expect(m(h.props.onRefreshAccess)).toHaveBeenCalledTimes(1);
    expect(m(putSiteMemberRoleOnServer)).toHaveBeenCalledTimes(1);
    expect(userInput(h).props.value).toBe("u3");
    expect(h.html()).not.toContain('data-testid="site-role-error"');
  });

  it("site AI: 重试 replays the same generate request with the kept input; nothing else is re-sent", async () => {
    m(generateSuggestion).mockRejectedValue(apiError(0, "NETWORK_UNREACHABLE"));
    const h = await mountWorkbench(EDITOR_B());
    aimAt(h, "site-b");
    change(byLabel(h, "品牌语气要求"), "温和语气");
    h.flush();
    await generate(h);
    const reads = m(fetchWorkspace).mock.calls.length;
    await h.settle();
    expect(m(generateSuggestion)).toHaveBeenCalledTimes(1);
    expect(m(generateSuggestion)).toHaveBeenCalledWith(
      h.props.session,
      expect.objectContaining({ target: { kind: "site", field: "headline", siteId: "site-b" }, tone: "温和语气", language: "zh-CN" }),
    );
    click(buttonIn(byTestId(h, "site-ai-error"), "重试"));
    await h.settle();
    expect(m(generateSuggestion)).toHaveBeenCalledTimes(2);
    expect(m(generateSuggestion).mock.calls[1]).toEqual(m(generateSuggestion).mock.calls[0]);
    expect(m(fetchWorkspace).mock.calls.length).toBe(reads);
    expect(byLabel(h, "品牌语气要求").props.value).toBe("温和语气");
    expect(byLabel(h, "目标站点").props.value).toBe("site-b");
  });

  it("site AI: 刷新站点权限与建议 after a 409 reloads suggestions and access without re-generating", async () => {
    m(generateSuggestion).mockRejectedValue(apiError(409, "VERSION_CONFLICT"));
    const h = await mountWorkbench(EDITOR_B());
    aimAt(h, "site-b");
    await generate(h);
    const reads = m(fetchWorkspace).mock.calls.length;
    click(buttonIn(byTestId(h, "site-ai-error"), "刷新站点权限与建议"));
    await h.settle();
    expect(m(fetchWorkspace).mock.calls.length).toBe(reads + 1);
    expect(m(h.props.onRefreshCloudAccess)).toHaveBeenCalledTimes(1);
    expect(m(generateSuggestion)).toHaveBeenCalledTimes(1);
  });

  it("site AI: 409 REVOKE_CONFLICT on revoke shows revoke-conflict-banner with the canonical copy and explicit refresh", async () => {
    m(listSuggestions).mockResolvedValue({ suggestions: [suggestion("sug-a", "site-b", "accepted")] });
    m(actOnSuggestion).mockRejectedValue(apiError(409, "REVOKE_CONFLICT"));
    const s = EDITOR_B();
    const h = await mountWorkbench(s);
    click(buttonIn(byTestId(h, "suggestion-item-sug-a"), "撤销采纳（恢复原文）"));
    await h.settle();
    expect(m(actOnSuggestion)).toHaveBeenCalledWith(s, "sug-a", "revoke", { force: false });
    const html = h.html();
    const banner = block(html, 'data-testid="revoke-conflict-banner"');
    expect(firstP(banner)).toBe(renderSiteErrorCopy("REVOKE_CONFLICT"));
    expect(plain(banner)).not.toMatch(LEAKS);
    expect(html).not.toContain('data-testid="site-ai-error"');
    await h.settle();
    expect(m(actOnSuggestion)).toHaveBeenCalledTimes(1);
    const reads = m(fetchWorkspace).mock.calls.length;
    click(buttonIn(byTestId(h, "revoke-conflict-banner"), "刷新站点权限与建议"));
    await h.settle();
    expect(m(fetchWorkspace).mock.calls.length).toBe(reads + 1);
    expect(m(h.props.onRefreshCloudAccess)).toHaveBeenCalledTimes(1);
    expect(m(actOnSuggestion)).toHaveBeenCalledTimes(1);
  });

  it("site AI: a failed reject offers 重试, which replays the same action", async () => {
    m(listSuggestions).mockResolvedValue({ suggestions: [suggestion("sug-p", "site-b", "pending")] });
    m(actOnSuggestion).mockRejectedValue(apiError(0, "NETWORK_UNREACHABLE"));
    const s = EDITOR_B();
    const h = await mountWorkbench(s);
    click(buttonIn(byTestId(h, "suggestion-item-sug-p"), "驳回"));
    await h.settle();
    expect(firstP(block(h.html(), 'data-testid="site-ai-error"'))).toBe(SITE_NETWORK_ERROR_COPY);
    click(buttonIn(byTestId(h, "site-ai-error"), "重试"));
    await h.settle();
    expect(m(actOnSuggestion)).toHaveBeenCalledTimes(2);
    expect(m(actOnSuggestion)).toHaveBeenNthCalledWith(2, s, "sug-p", "reject", { force: false });
  });

  it("Builder: builder-cloud-retry replays only the release and keeps the pending draft", async () => {
    const state = fixture();
    const draft = state.sites?.find((x) => x.id === "site-b")?.draft;
    if (!draft) throw new Error("site-b draft missing");
    const pending = { ...structuredClone(draft), headline: "待保存的新标题" };
    m(createSiteReleaseOnServer).mockRejectedValue(apiError(0, "NETWORK_UNREACHABLE"));
    const h = mount(Builder, builderProps(state, "site-b", OPERATOR_B(), { initialPending: pending }));
    expect(h.html()).toContain("待保存的新标题");
    click(byTestId(h, "builder-cloud-publish"));
    await h.settle();
    await h.settle();
    expect(m(createSiteReleaseOnServer)).toHaveBeenCalledTimes(1);
    expect(h.html()).toContain("待保存的新标题");
    click(byTestId(h, "builder-cloud-retry"));
    await h.settle();
    expect(m(createSiteReleaseOnServer)).toHaveBeenCalledTimes(2);
    expect(m(createSiteReleaseOnServer).mock.calls[1]).toEqual(m(createSiteReleaseOnServer).mock.calls[0]);
    expect(m(h.props.onRelease)).not.toHaveBeenCalled();
    expect(m(h.props.onRefreshCloudAccess)).not.toHaveBeenCalled();
    expect(h.html()).toContain("待保存的新标题");
  });

  it("Builder: builder-cloud-refresh after a 409 re-reads access without re-publishing", async () => {
    m(createSiteReleaseOnServer).mockRejectedValue(apiError(409, "VERSION_CONFLICT"));
    const h = mount(Builder, builderProps(fixture(), "site-b", OPERATOR_B()));
    click(byTestId(h, "builder-cloud-publish"));
    await h.settle();
    expect(h.html()).not.toContain('data-testid="builder-cloud-retry"');
    click(byTestId(h, "builder-cloud-refresh"));
    await h.settle();
    expect(m(h.props.onRefreshCloudAccess)).toHaveBeenCalledTimes(1);
    expect(m(createSiteReleaseOnServer)).toHaveBeenCalledTimes(1);
    expect(h.html()).not.toContain('data-testid="builder-cloud-error"');
  });

  // M2-S8b Slice 2d (F2): replaces the Slice 3a "sibling release leaves history untouched"
  // expectation; a sibling cloud release now records the server release id per site.
  it("cloud non-default site: builder-cloud-publish records the server release id and reconciles GET /sites/:id", async () => {
    const state = fixture();
    const s = OPERATOR_B();
    const ref = { id: "rel-srv-7", version: 7, createdAt: "2026-12-12T00:00:00.000Z" };
    m(createSiteReleaseOnServer).mockResolvedValue({ release: ref });
    const onApplyCloudSiteDetail = vi.fn();
    const h = mount(Builder, builderProps(state, "site-b", s, { onApplyCloudSiteDetail }));
    click(byTestId(h, "builder-cloud-publish"));
    await h.settle();
    await h.settle();
    expect(findSiteMetadata(state, "site-b")).toBeDefined();
    expect(m(createSiteReleaseOnServer)).toHaveBeenCalledTimes(1);
    expect(m(createSiteReleaseOnServer)).toHaveBeenCalledWith(s, "site-b", SERVER_REVISION);
    expect(m(h.props.onRelease)).toHaveBeenCalledTimes(1);
    expect(m(h.props.onRelease)).toHaveBeenCalledWith(ref);
    const detailCalls = m(fetchSiteDetail).mock.calls;
    expect(detailCalls[detailCalls.length - 1]?.slice(0, 2)).toEqual([s, "site-b"]);
    expect(onApplyCloudSiteDetail).toHaveBeenCalledTimes(1);
    expect(onApplyCloudSiteDetail).toHaveBeenCalledWith(s, expect.objectContaining({ siteRevision: SERVER_REVISION }));
    expect(h.html()).not.toContain('data-testid="builder-cloud-error"');
  });

  it("Slice 2d: local mode makes zero server calls for release/restore", () => {
    ssr(Builder, builderProps(fixture(), "site-b", null));
    expect(m(createSiteReleaseOnServer)).not.toHaveBeenCalled();
    expect(m(restoreSiteReleaseOnServer)).not.toHaveBeenCalled();
    expect(m(fetchSiteDetail)).not.toHaveBeenCalled();
  });

  it("Slice 2d: runCloudSiteRelease drops a late answer after a session/site switch", async () => {
    const { runCloudSiteRelease } = await import("../features");
    let current = true;
    m(createSiteReleaseOnServer).mockImplementation(async () => {
      current = false;
      return { release: { id: "rel-late", version: 4 } };
    });
    const record = vi.fn();
    const applyDetail = vi.fn();
    const out = await runCloudSiteRelease(OPERATOR_B(), "site-b", { isCurrent: () => current, record, applyDetail });
    expect(out).toBe("dropped");
    expect(record).not.toHaveBeenCalled();
    expect(applyDetail).not.toHaveBeenCalled();
    expect(m(fetchSiteDetail)).toHaveBeenCalledTimes(1);
  });

  it("Slice 2d: runCloudSiteRestore sends the exact server release id, applies the appended release, reconciles", async () => {
    const { runCloudSiteRestore } = await import("../features");
    const s = OPERATOR_B();
    const appended = { id: "rel-srv-9", version: 9, createdAt: "2026-12-12T03:00:00.000Z" };
    m(restoreSiteReleaseOnServer).mockResolvedValue({ release: appended });
    const restore = vi.fn(() => true);
    const applyDetail = vi.fn();
    const out = await runCloudSiteRestore(s, "site-b", "rel-srv-3", { isCurrent: () => true, restore, applyDetail });
    expect(out).toBe("applied");
    expect(m(restoreSiteReleaseOnServer)).toHaveBeenCalledWith(s, "site-b", "rel-srv-3", SERVER_REVISION);
    expect(restore).toHaveBeenCalledWith(appended);
    expect(applyDetail).toHaveBeenCalledTimes(1);
    let late = true;
    m(restoreSiteReleaseOnServer).mockImplementation(async () => {
      late = false;
      return { release: appended };
    });
    const dropped = await runCloudSiteRestore(s, "site-b", "rel-srv-3", { isCurrent: () => late, restore, applyDetail });
    expect(dropped).toBe("dropped");
    expect(restore).toHaveBeenCalledTimes(1);
    expect(applyDetail).toHaveBeenCalledTimes(1);
  });

  it("Slice 2d: createSiteRelease/restoreSiteRelease with serverRelease keep isolation and dedupe by id", async () => {
    const rh = await import("./releaseHistory");
    const state = fixture();
    const own = (st: StudioState) => st.releases.filter((r) => (r.siteId || "site-default") === "site-b");
    const others = (st: StudioState) => st.releases.filter((r) => (r.siteId || "site-default") !== "site-b");
    const ref = { id: "rel-srv-5", version: 5, createdAt: "2026-12-12T01:00:00.000Z" };
    const first = rh.createSiteRelease(state, "site-b", ref);
    expect(first.outcome.ok).toBe(true);
    const again = rh.createSiteRelease(first.state, "site-b", ref);
    expect(own(again.state).filter((r) => r.id === ref.id)).toHaveLength(1);
    expect(own(again.state)[0]).toMatchObject({ id: ref.id, version: 5, createdAt: ref.createdAt });
    expect(others(again.state)).toEqual(others(state));
    expect(again.state.products).toEqual(state.products);
    expect(again.state.site).toEqual(state.site);
    const restored = rh.restoreSiteRelease(again.state, "site-b", ref.id, { id: "rel-srv-6", version: 6 });
    expect(restored.outcome.ok).toBe(true);
    expect(own(restored.state)[0]).toMatchObject({ id: "rel-srv-6", version: 6 });
    expect(own(restored.state).filter((r) => r.id === "rel-srv-6")).toHaveLength(1);
    expect(others(restored.state)).toEqual(others(state));
    expect(restored.state.products).toEqual(state.products);
    expect(restored.state.site).toEqual(state.site);
  });

  it("Slice 2d: applyServerSite syncs answer.releases for the target site only and keeps known snapshots", async () => {
    const rh = await import("./releaseHistory");
    const known = { id: "rel-known", version: 2, createdAt: "2026-12-12T01:00:00.000Z" };
    const local = rh.createSiteRelease(fixture(), "site-b", known).state;
    const draft = local.sites?.find((x) => x.id === "site-b")?.draft;
    if (!draft) throw new Error("site-b draft missing");
    const answer = {
      site: { id: "site-b", slug: "site-b", name: "B 店" },
      draft,
      siteRevision: 4,
      releases: [known, { id: "rel-remote", version: 3, createdAt: "2026-12-12T02:00:00.000Z" }],
    };
    const next = applyServerSite(local, answer as never, "2026-12-12T02:30:00.000Z", null);
    const own = (st: StudioState) => st.releases.filter((r) => (r.siteId || "site-default") === "site-b");
    const others = (st: StudioState) => st.releases.filter((r) => (r.siteId || "site-default") !== "site-b");
    // Role 1 r2 Item 2: rel-remote has no local snapshot here, so none is fabricated.
    expect(own(next).map((r) => r.id)).toEqual(["rel-known"]);
    expect(own(next)[0]).toEqual(own(local).find((r) => r.id === "rel-known"));
    expect(others(next)).toEqual(others(local));
    expect(next.tasks).toBe(local.tasks);
  });

  it("local non-default site: no builder-cloud-publish; F2 export and history shown, no default-only note", () => {
    const html = ssr(Builder, builderProps(fixture(), "site-b", null));
    expect(html).not.toContain('data-testid="builder-cloud-publish"');
    expect(html).not.toContain('data-testid="builder-default-only-note"');
    expect(html).toContain('data-testid="export-static-site"');
    expect(html).toContain('data-testid="release-history-panel"');
    expect(m(createSiteReleaseOnServer)).not.toHaveBeenCalled();
  });
});

// ---- M2-S8 Round 2 remediation (Role 2 r1, C3625844) -------------------------------

const withoutMetadata = (state: StudioState, siteId: string): StudioState => ({
  ...state,
  siteMetadata: state.siteMetadata?.filter((meta) => meta.siteId !== siteId),
});
const atRevisionZero = (state: StudioState, siteId: string): StudioState => ({
  ...state,
  siteMetadata: state.siteMetadata?.map((meta) => (meta.siteId === siteId ? { ...meta, siteRevision: 0 } : meta)),
});
const LOCAL_REVISION_STATES = [
  ["siteMetadata undefined (seed state)", withoutMetadata],
  ["siteRevision 0", atRevisionZero],
] as const;

/** The 4 site mutations run the real cloudClient (requireRevision included) over a stubbed transport. */
async function realSiteMutations() {
  const real = await vi.importActual<typeof import("./cloudClient")>("./cloudClient");
  const transport = vi.fn<(input: unknown, init?: RequestInit) => Promise<Response>>(
    async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } }),
  );
  vi.stubGlobal("fetch", transport);
  m(createSiteReleaseOnServer).mockImplementation(real.createSiteReleaseOnServer);
  m(restoreSiteReleaseOnServer).mockImplementation(real.restoreSiteReleaseOnServer);
  m(delistSiteOnServer).mockImplementation(real.delistSiteOnServer);
  m(relistSiteOnServer).mockImplementation(real.relistSiteOnServer);
  return transport;
}
async function expectServerRevision(fn: unknown, revisionArg: number, transport: Mock) {
  expect(m(fn)).toHaveBeenCalledTimes(1);
  expect(m(fn).mock.calls[0][revisionArg]).toBe(SERVER_REVISION);
  await expect(m(fn).mock.results[0].value).resolves.toEqual({});
  const init = transport.mock.calls[transport.mock.calls.length - 1]?.[1] as RequestInit;
  expect(JSON.parse(String(init.body)).expectedRevision).toBe(SERVER_REVISION);
}

describe("M2-S8 R2 item 1: cloud site mutations send the live server revision (>= 1)", () => {
  for (const [label, variant] of LOCAL_REVISION_STATES) {
    it(`R2-1 ${label}: createSiteReleaseOnServer gets the server revision and passes requireRevision`, async () => {
      const transport = await realSiteMutations();
      const state = variant(fixture(), "site-b");
      expect(revisionOf(state, "site-b")).toBe(0);
      const s = cloud("owner");
      const h = mount(Builder, builderProps(state, "site-b", s));
      click(byTestId(h, "builder-cloud-publish"));
      await h.settle();
      expect(m(fetchSiteDetail)).toHaveBeenCalledWith(s, "site-b");
      await expectServerRevision(createSiteReleaseOnServer, 2, transport);
      expect(h.html()).not.toContain('data-testid="builder-cloud-error"');
    });

    it(`R2-1 ${label}: restoreSiteReleaseOnServer gets the server revision and passes requireRevision`, async () => {
      const transport = await realSiteMutations();
      const state = variant(fixture(), "site-default");
      expect(revisionOf(state, "site-default")).toBe(0);
      const s = cloud("owner");
      const h = mount(
        Builder,
        builderProps(state, "site-default", s, { onRestoreRelease: vi.fn(() => ({ ok: true as const, version: 2, trimmedTotal: 0, nearQuota: false })) }),
      );
      click(buttonIn(h, "恢复版本 #1"));
      h.flush();
      const confirm = find(h, (el) => typeof el.props.onConfirm === "function" && "target" in el.props, "restore confirm");
      (confirm.props.onConfirm as () => void)();
      await h.settle();
      expect(m(fetchSiteDetail)).toHaveBeenCalledWith(s, "site-default");
      await expectServerRevision(restoreSiteReleaseOnServer, 3, transport);
      // Slice 2d: the second argument is the server release ref (absent in this mocked answer).
      expect(m(h.props.onRestoreRelease)).toHaveBeenCalledTimes(1);
      expect(m(h.props.onRestoreRelease).mock.calls[0]?.[0]).toBe("rel-1");
    });

    it(`R2-1 ${label}: delistSiteOnServer gets the server revision and passes requireRevision`, async () => {
      const transport = await realSiteMutations();
      const state = variant(fixture(), "site-b");
      expect(revisionOf(state, "site-b")).toBe(0);
      const s = cloud("owner");
      const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s));
      (directoryPanel(h).props.onDelist as (id: string) => void)("site-b");
      await h.settle();
      expect(m(fetchSiteDetail)).toHaveBeenCalledWith(s, "site-b");
      await expectServerRevision(delistSiteOnServer, 2, transport);
    });

    it(`R2-1 ${label}: relistSiteOnServer gets the server revision and passes requireRevision`, async () => {
      const transport = await realSiteMutations();
      const state = variant(heldOnB(fixture()), "site-b");
      expect(revisionOf(state, "site-b")).toBe(0);
      const s = cloud("owner");
      const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s));
      (directoryPanel(h).props.onRelist as (id: string, body: { confirm: true }) => void)("site-b", { confirm: true });
      await h.settle();
      expect(m(fetchSiteDetail)).toHaveBeenCalledWith(s, "site-b");
      await expectServerRevision(relistSiteOnServer, 2, transport);
    });
  }

  it("R2-1 a failed server revision lookup maps like the mutation and keeps manual retry", async () => {
    m(fetchSiteDetail).mockRejectedValueOnce(apiError(0, "NETWORK_UNREACHABLE"));
    const h = mount(SiteWorkspace, workspaceProps(fixture(), "site-b", OPERATOR_B()));
    (directoryPanel(h).props.onDelist as (id: string) => void)("site-b");
    await h.settle();
    expect(m(delistSiteOnServer)).not.toHaveBeenCalled();
    expect(directoryPanel(h).props.actionError).toBe(SITE_NETWORK_ERROR_COPY);
    click(byTestId(h, "site-workspace-cloud-retry").props.children as El);
    await h.settle();
    expect(m(delistSiteOnServer)).toHaveBeenCalledTimes(1);
    expect(m(delistSiteOnServer)).toHaveBeenCalledWith(expect.anything(), "site-b", SERVER_REVISION);
  });
});

describe("M2-S8 R2 item 2: SiteWorkspace renders an explicit cloud retry control", () => {
  it("R2-2 NETWORK_UNREACHABLE on delist shows site-workspace-cloud-retry; one click replays the call once and clears it", async () => {
    m(delistSiteOnServer).mockRejectedValueOnce(apiError(0, "NETWORK_UNREACHABLE")).mockResolvedValueOnce({});
    const s = OPERATOR_B();
    const h = mount(SiteWorkspace, workspaceProps(fixture(), "site-b", s));
    (directoryPanel(h).props.onDelist as (id: string) => void)("site-b");
    await h.settle();
    await h.settle();
    expect(h.html()).toContain('data-testid="site-workspace-cloud-retry"');
    const control = byTestId(h, "site-workspace-cloud-retry");
    const button = find(control, (el) => el.type === "button", "retry button");
    expect(textOf(button.props.children)).toBe("重试");
    expect(m(delistSiteOnServer)).toHaveBeenCalledTimes(1);
    click(button);
    await h.settle();
    expect(m(delistSiteOnServer)).toHaveBeenCalledTimes(2);
    expect(m(delistSiteOnServer).mock.calls[1]).toEqual(m(delistSiteOnServer).mock.calls[0]);
    expect(h.html()).not.toContain('data-testid="site-workspace-cloud-retry"');
    expect(directoryPanel(h).props.actionError).toBeNull();
    expect(m(h.props.onCommit)).toHaveBeenCalledTimes(1);
  });

  it("R2-2 a 409 conflict is not retryable: no site-workspace-cloud-retry", async () => {
    m(relistSiteOnServer).mockRejectedValueOnce(apiError(409, "VERSION_CONFLICT"));
    const state = heldOnB(fixture());
    const h = mount(SiteWorkspace, workspaceProps(state, "site-b", OPERATOR_B()));
    (directoryPanel(h).props.onRelist as (id: string, body: { confirm: true }) => void)("site-b", { confirm: true });
    await h.settle();
    expect(directoryPanel(h).props.actionError).toBeTruthy();
    expect(h.html()).not.toContain('data-testid="site-workspace-cloud-retry"');
  });
});

const grantSubmit = (root: unknown) =>
  find(grantForm(root), (el) => el.type === "button" && el.props.type === "submit", "grant submit");
const enabledRowActions = (root: unknown) =>
  nodes(root).filter(
    (el) =>
      el.type === "button" &&
      ["更新站点角色", "移除站点角色"].includes(textOf(el.props.children)) &&
      !el.props.disabled,
  );
const SITES_AB = [
  { id: "site-a", name: "A 店" },
  { id: "site-b", name: "B 店" },
];
const B_MEMBERS = { members: [{ userId: "u7", role: "viewer" }], revision: 5 };

describe("M2-S8 R2 item 3: SiteRoleGrantsPanel resets per site and guards loading", () => {
  it("R2-3a switching A (r3) -> B with B's list in flight clears A's rows and disables submit and row actions", async () => {
    const h = await mountPanel({ sites: SITES_AB, initialSiteId: "site-a" });
    expect(h.html()).toContain('data-testid="site-role-row-u2"');
    expect(grantSubmit(h).props.disabled).toBe(false);
    let resolveB: (value: unknown) => void = () => undefined;
    m(listSiteMembersOnServer).mockImplementationOnce(() => new Promise((resolve) => (resolveB = resolve)));
    change(byLabel(h, "选择站点"), "site-b");
    await h.settle();
    expect(m(listSiteMembersOnServer)).toHaveBeenLastCalledWith(expect.anything(), "site-b");
    expect(h.html()).not.toContain('data-testid="site-role-row-u2"');
    expect(grantSubmit(h).props.disabled).toBe(true);
    expect(enabledRowActions(h)).toEqual([]);
    change(userInput(h), "u9");
    h.flush();
    submit(grantForm(h));
    await h.settle();
    expect(m(putSiteMemberRoleOnServer)).not.toHaveBeenCalled();
    resolveB(B_MEMBERS);
    await h.settle();
    expect(h.html()).toContain('data-testid="site-role-row-u7"');
    expect(h.html()).not.toContain('data-testid="site-role-row-u2"');
    expect(grantSubmit(h).props.disabled).toBe(false);
  });

  it("R2-3b a failed load on B never brings back A's rows; submit stays disabled until a successful reload", async () => {
    const h = await mountPanel({ sites: SITES_AB, initialSiteId: "site-a" });
    expect(h.html()).toContain('data-testid="site-role-row-u2"');
    m(listSiteMembersOnServer).mockRejectedValueOnce(apiError(0, "NETWORK_UNREACHABLE"));
    change(byLabel(h, "选择站点"), "site-b");
    await h.settle();
    expect(h.html()).toContain('data-testid="site-role-error"');
    expect(h.html()).not.toContain('data-testid="site-role-row-u2"');
    expect(grantSubmit(h).props.disabled).toBe(true);
    expect(enabledRowActions(h)).toEqual([]);
    m(listSiteMembersOnServer).mockResolvedValueOnce(B_MEMBERS);
    click(buttonIn(h, "刷新权限列表"));
    await h.settle();
    expect(m(listSiteMembersOnServer)).toHaveBeenLastCalledWith(expect.anything(), "site-b");
    expect(h.html()).toContain('data-testid="site-role-row-u7"');
    expect(grantSubmit(h).props.disabled).toBe(false);
  });

  it("R2-3c a late response for site A after switching to B is ignored", async () => {
    let resolveA: (value: unknown) => void = () => undefined;
    m(listSiteMembersOnServer).mockImplementationOnce(() => new Promise((resolve) => (resolveA = resolve)));
    const h = await mountPanel({ sites: SITES_AB, initialSiteId: "site-a" });
    m(listSiteMembersOnServer).mockResolvedValueOnce(B_MEMBERS);
    change(byLabel(h, "选择站点"), "site-b");
    await h.settle();
    resolveA(MEMBERS);
    await h.settle();
    expect(h.html()).toContain('data-testid="site-role-row-u7"');
    expect(h.html()).not.toContain('data-testid="site-role-row-u2"');
  });
});

// ---- M2-S8 Round 3 (Role 1 r2 remediation items 1-4) -----------------------------

describe("M2-S8 R3 item 1: listing controls follow each row's own capability", () => {
  it("R3-1 only site-b offers 手动暂停收录 / 确认重新收录 under either active site; unauthorized callbacks make zero requests", async () => {
    const s = OPERATOR_B();
    const live = fixture();
    const heldB = heldOnB(live);
    const heldBoth = okState(delistLocalSite(heldB, "site-default", revisionOf(heldB, "site-default"), NOW));
    for (const active of ["site-b", "site-default"]) {
      const liveHtml = ssr(SiteWorkspace, workspaceProps(live, active, s));
      expect(hasButton(block(liveHtml, 'data-site-id="site-b"'), "手动暂停收录")).toBe(true);
      expect(hasButton(block(liveHtml, 'data-site-id="site-default"'), "手动暂停收录")).toBe(false);
      const heldHtml = ssr(SiteWorkspace, workspaceProps(heldBoth, active, s));
      expect(hasButton(block(heldHtml, 'data-site-id="site-b"'), "确认重新收录")).toBe(true);
      expect(hasButton(block(heldHtml, 'data-site-id="site-default"'), "确认重新收录")).toBe(false);
      expect(hasButton(block(heldHtml, 'data-site-id="site-default"'), "手动暂停收录")).toBe(false);
      const h = mount(SiteWorkspace, workspaceProps(heldBoth, active, s));
      const calls = () => [delistSiteOnServer, relistSiteOnServer, fetchSiteDetail].map((fn) => m(fn).mock.calls.length);
      const before = calls();
      (directoryPanel(h).props.onDelist as (id: string) => void)("site-default");
      (directoryPanel(h).props.onRelist as (id: string, body: { confirm: true }) => void)("site-default", { confirm: true });
      await h.settle();
      expect(calls()).toEqual(before);
      expect(m(h.props.onCommit)).not.toHaveBeenCalled();
    }
  });
});

describe("M2-S8 R3 item 2: SiteRoleGrantsPanel invalidates on every same-site reload", () => {
  it("R3-2 rejected and malformed same-site refreshes leave no writable r3 rows or requests; recovery writes at r5", async () => {
    const h = await mountPanel({ sites: SITES_AB, initialSiteId: "site-a" });
    expect(h.html()).toContain('data-testid="site-role-row-u2"');
    expect(grantSubmit(h).props.disabled).toBe(false);
    for (const failure of [
      () => m(listSiteMembersOnServer).mockRejectedValueOnce(apiError(0, "NETWORK_UNREACHABLE")),
      () => m(listSiteMembersOnServer).mockResolvedValueOnce({ members: "malformed", revision: "r?" }),
    ]) {
      failure();
      click(buttonIn(h, "刷新权限列表"));
      await h.settle();
      expect(m(listSiteMembersOnServer)).toHaveBeenLastCalledWith(expect.anything(), "site-a");
      expect(h.html()).toContain('data-testid="site-role-error"');
      expect(h.html()).not.toContain('data-testid="site-role-row-u2"');
      expect(grantSubmit(h).props.disabled).toBe(true);
      expect(enabledRowActions(h)).toEqual([]);
      change(userInput(h), "u9");
      h.flush();
      submit(grantForm(h));
      await h.settle();
      expect(m(putSiteMemberRoleOnServer)).not.toHaveBeenCalled();
      expect(m(deleteSiteMemberRoleOnServer)).not.toHaveBeenCalled();
    }
    m(listSiteMembersOnServer).mockResolvedValueOnce({ members: [{ userId: "u2", role: "editor" }], revision: 5 });
    click(buttonIn(h, "刷新权限列表"));
    await h.settle();
    expect(h.html()).toContain('data-testid="site-role-row-u2"');
    expect(grantSubmit(h).props.disabled).toBe(false);
    change(userInput(h), "u9");
    h.flush();
    submit(grantForm(h));
    await h.settle();
    expect(m(putSiteMemberRoleOnServer)).toHaveBeenCalledTimes(1);
    expect(m(putSiteMemberRoleOnServer).mock.calls[0][1]).toBe("site-a");
    expect(m(putSiteMemberRoleOnServer).mock.calls[0][4]).toBe(5);
  });
});

describe("M2-S8 R3 item 3: a new cloud sibling resolves against its own draft", () => {
  const DEFAULT_MARK = "默认站点标记标题";
  const B_MARK = "B 店自有草稿标题";
  const onlyDefault = (): StudioState => {
    const seed = createSeed();
    const products = seed.products.map((p, i) => (i < 3 ? { ...p, status: "ready" as const } : p));
    return { ...seed, products, site: { ...seed.site, headline: DEFAULT_MARK, productIds: [products[0].id], generated: true } };
  };
  const withB = (state: StudioState) =>
    okState(
      createLocalSite(
        state,
        { id: "site-b", slug: "b-store", name: "B 店", draft: { ...structuredClone(state.site), headline: B_MARK } },
        NOW,
      ),
    );
  const ONLY_B = () => cloud("viewer", [grant("site-b", "editor")]);

  it("R3-3 Builder shows no default text or actions while site-b is unresolved, then only B's draft", () => {
    const state = onlyDefault();
    const pending = ssr(Builder, builderProps(state, "site-b", ONLY_B()));
    expect(pending).toContain('data-testid="builder-cloud-unresolved"');
    expect(decode(pending)).not.toContain(DEFAULT_MARK);
    for (const absent of ["builder-default-only-note", "release-history-panel", "builder-cloud-publish"]) {
      expect(pending).not.toContain(absent);
    }
    expect(hasButton(pending, "生成并保存草稿")).toBe(false);
    const loaded = ssr(Builder, builderProps(withB(state), "site-b", ONLY_B()));
    expect(loaded).not.toContain('data-testid="builder-cloud-unresolved"');
    expect(decode(loaded)).toContain(B_MARK);
    expect(decode(loaded)).not.toContain(DEFAULT_MARK);
    expect(findButton(loaded, "生成并保存草稿")?.disabled).toBe(false);
  });

  it("R3-3 a mounted Builder starts from B's own draft once it arrives (no default carry-over)", () => {
    const props = builderProps(onlyDefault(), "site-b", ONLY_B());
    const h = mount(Builder, props);
    expect(decode(h.html())).not.toContain(DEFAULT_MARK);
    props.state = withB(props.state);
    h.rerender();
    expect(decode(h.html())).toContain(B_MARK);
    expect(decode(h.html())).not.toContain(DEFAULT_MARK);
  });

  it("R3-3 the transition render that brings B's draft never paints the default site, before effects flush", () => {
    const props = builderProps(onlyDefault(), "site-b", ONLY_B());
    const trees: ReactNode[] = [];
    // Records every returned tree, including the one rendered before its queued effects run.
    const Spy = (p: typeof props) => {
      const tree = Builder(p);
      trees.push(tree);
      return tree;
    };
    const h = mount(Spy, props);
    expect(decode(h.html())).not.toContain(DEFAULT_MARK);
    const first = trees.length;
    props.state = withB(props.state);
    h.rerender();
    const transition = decode(markup(trees[first]));
    expect(transition).not.toContain('data-testid="builder-cloud-unresolved"');
    expect(transition).toContain(B_MARK);
    expect(transition).not.toContain(DEFAULT_MARK);
    for (const tree of trees.slice(first)) expect(decode(markup(tree))).not.toContain(DEFAULT_MARK);
  });
});

describe("M2-S8 R3 item 4: cloud manifest download is GET /sites/manifest only", () => {
  function stubDownload() {
    const blobs: Blob[] = [];
    const created = vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return "blob:m2-s8-r3";
    });
    const revoked = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    vi.stubGlobal("document", {
      createElement: () => ({ click: () => undefined, remove: () => undefined }),
      body: { appendChild: () => undefined },
    });
    return { blobs, restore: () => (created.mockRestore(), revoked.mockRestore()) };
  }
  const BYTES = '{"schemaVersion":1,"sites":[{"siteId":"site-b"}]}\n';
  const served = { bytes: BYTES, manifest: { schemaVersion: 1, sites: [{ siteId: "site-b" }] } };
  // Round 4 item 2: found by its visible label, which predates the data-testid.
  const EXPORT_LABEL = "导出站点清单（sites-index.json）";
  const exportButton = (root: unknown) =>
    nodes(root).find((el) => el.type === "button" && textOf(el).includes(EXPORT_LABEL));

  it("R3-4 downloads only current server bytes; denied offers nothing; late bytes after a switch or revocation are dropped", async () => {
    const dl = stubDownload();
    try {
      const state = fixture(); // site-hidden-9 is listed locally but hidden from this member
      const s = EDITOR_B();
      m(fetchSiteManifestOnServer).mockResolvedValueOnce(served);
      const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s));
      click(exportButton(h) as El);
      await h.settle();
      expect(m(fetchSiteManifestOnServer)).toHaveBeenCalledWith(s, { download: true });
      expect(dl.blobs).toHaveLength(1);
      const text = await dl.blobs[0].text();
      expect(text).toBe(BYTES);
      expect(text).not.toContain("site-hidden-9");
      expect(text).not.toContain("hidden-store");

      const denied = mount(SiteWorkspace, workspaceProps(state, "site-b", s, { cloudAccessDenied: true }));
      expect(exportButton(denied)).toBeUndefined();
      expect(denied.html()).not.toContain("site-hidden-9");

      for (const mutate of [
        (p: WorkspaceProps) => (p.activeSiteId = "site-default"),
        (p: WorkspaceProps) => (p.cloudSession = cloud("viewer", [grant("site-default", "viewer")])),
      ]) {
        let resolveLate: (value: unknown) => void = () => undefined;
        m(fetchSiteManifestOnServer).mockImplementationOnce(() => new Promise((resolve) => (resolveLate = resolve)));
        const props = workspaceProps(state, "site-b", s);
        const late = mount(SiteWorkspace, props);
        click(exportButton(late) as El);
        await late.settle();
        mutate(props);
        late.rerender();
        resolveLate({ bytes: "LATE-SITE-B\n", manifest: { sites: [{ siteId: "site-b" }] } });
        await late.settle();
        expect(dl.blobs).toHaveLength(1);
      }
      expect(m(fetchSiteManifestOnServer)).toHaveBeenCalledTimes(3);
    } finally {
      dl.restore();
    }
  });

  it("R3-4 revoking a server-only grant while the manifest is in flight drops the late bytes", async () => {
    const dl = stubDownload();
    try {
      // site-server-only is granted on the server but has no local directory row.
      const s = cloud("viewer", [
        grant("site-default", "viewer"),
        grant("site-b", "editor"),
        grant("site-server-only", "editor"),
      ]);
      let resolveLate: (value: unknown) => void = () => undefined;
      m(fetchSiteManifestOnServer).mockImplementationOnce(() => new Promise((resolve) => (resolveLate = resolve)));
      const props = workspaceProps(fixture(), "site-b", s);
      const h = mount(SiteWorkspace, props);
      click(exportButton(h) as El);
      await h.settle();
      expect(m(fetchSiteManifestOnServer)).toHaveBeenCalledWith(s, { download: true });
      props.cloudSession = { ...s, siteRoles: (s.siteRoles ?? []).filter((g) => g.siteId !== "site-server-only") };
      h.rerender();
      resolveLate(served);
      await h.settle();
      expect(dl.blobs).toHaveLength(0);
    } finally {
      dl.restore();
    }
  });

  it("R3-4 a rejected cloud manifest request shows the error, downloads nothing and has no local fallback", async () => {
    const dl = stubDownload();
    try {
      for (const err of [apiError(403, "PERMISSION_DENIED"), new TypeError("Failed to fetch")]) {
        m(fetchSiteManifestOnServer).mockRejectedValueOnce(err);
        const h = mount(SiteWorkspace, workspaceProps(fixture(), "site-b", EDITOR_B()));
        click(exportButton(h) as El);
        await h.settle();
        expect(decode(h.html())).toContain(formatCloudRoleError(err, "site").message);
      }
      expect(dl.blobs).toHaveLength(0);
    } finally {
      dl.restore();
    }
  });

  it("R3-4 local mode still downloads the serialized local manifest", async () => {
    const dl = stubDownload();
    try {
      const calls = m(fetchSiteManifestOnServer).mock.calls.length;
      const h = mount(SiteWorkspace, workspaceProps(fixture(), "site-b", null));
      click(exportButton(h) as El);
      await h.settle();
      expect(m(fetchSiteManifestOnServer).mock.calls.length).toBe(calls);
      expect(dl.blobs).toHaveLength(1);
      const local = JSON.parse(await dl.blobs[0].text()) as { sites?: unknown };
      expect(Array.isArray(local.sites)).toBe(true);
    } finally {
      dl.restore();
    }
  });
});

describe("M2-S8b F1: cloud site hydration and server writes", () => {
  const session = {
    token: "tok-s8b",
    tenant: { id: "t-s8b", name: "Tenant" },
    user: { id: "u-s8b", displayName: "U", email: "u@example.test" },
    role: "owner",
    permissions: ["tenant:manage"],
    revision: 1,
  } as never;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const detail = (id: string, draft: unknown, siteRevision: number, extra: object = {}) => ({
    site: { id, name: `N-${id}`, slug: `${id}-slug`, lifecycleStatus: "active", ...extra },
    draft,
    siteRevision,
    productFlags: [],
    blockers: [],
    canRelist: false,
    effectiveProductIds: [],
    capabilities: {},
    releases: [],
  });
  const at = "2026-12-12T00:00:00.000Z";

  it("pages GET /sites and hydrates a server-only sibling via GET /sites/:id", async () => {
    const seed = createSeed();
    const siblingDraft = { ...structuredClone(seed.site), productIds: [], headline: "Server sibling" };
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: unknown) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("/sites?limit=50&cursor=c2"))
        return json({ sites: [{ id: "site-srv", name: "Srv", slug: "site-srv-slug" }], nextCursor: null });
      if (url.endsWith("/sites?limit=50"))
        return json({ sites: [{ id: "site-default", name: "Main", slug: "main" }], nextCursor: "c2" });
      if (url.endsWith("/sites/site-srv")) return json(detail("site-srv", siblingDraft, 7));
      if (url.endsWith("/sites/site-default")) return json(detail("site-default", seed.site, 3));
      return json({ code: "NOT_FOUND" }, 404);
    });
    const client = await import("./cloudClient");
    vi.mocked(client.fetchSiteDetail).mockImplementation(async (...args: unknown[]) =>
      (args[1] === "site-srv"
        ? detail("site-srv", siblingDraft, 7)
        : detail("site-default", seed.site, 3)) as never,
    );
    const { state: next } = await hydrateCloudSites(session, seed, at, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(calls.filter((u) => /\/sites(\?|$)/.test(u))).toHaveLength(2);
    expect(vi.mocked(client.fetchSiteDetail)).toHaveBeenCalledWith(session, "site-srv", expect.anything());
    expect(next.sites?.find((e) => e.id === "site-srv")?.draft.headline).toBe("Server sibling");
    expect(findSiteMetadata(next, "site-srv")?.siteRevision).toBe(7);
    expect(findSiteMetadata(next, "site-default")?.siteRevision).toBe(3);
    expect(seed.sites ?? []).toHaveLength(0);
  });

  it("applyServerSite folds lifecycle, revision and selected-only flags; ignores site-less answers", () => {
    const seed = createSeed();
    const productId = seed.site.productIds[0];
    const draft = { ...structuredClone(seed.site), productIds: productId ? [productId] : [] };
    const answer = {
      ...detail("site-x", draft, 4, { lifecycleStatus: "archived" }),
      productFlags: [
        ...(productId ? [{ productId, publicationState: "published", featured: true }] : []),
        { productId: "not-selected", publicationState: "published", featured: false },
      ],
    } as never;
    const next = applyServerSite(seed, answer, at);
    expect(next.sites?.find((e) => e.id === "site-x")?.archived).toBe(true);
    const meta = findSiteMetadata(next, "site-x");
    expect(meta?.siteRevision).toBe(4);
    expect(meta?.lifecycleStatus).toBe("archived");
    expect(meta?.productFlags.map((f) => f.productId)).toEqual(productId ? [productId] : []);
    expect(applyServerSite(seed, {} as never, at)).toBe(seed);
  });

  it("createCloudSite sends an Idempotency-Key and completes a draft-less answer with GET detail", async () => {
    const seed = createSeed();
    const seen: Array<{ url: string; method: string; key: string | null }> = [];
    const fetchImpl = vi.fn(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      seen.push({ url, method: init?.method ?? "GET", key: headers.get("Idempotency-Key") });
      if (init?.method === "POST") return json({ site: { id: "site-new", name: "New", slug: "new-site" } }, 201);
      return json(detail("site-new", { ...structuredClone(seed.site), productIds: [] }, 1));
    });
    const client = await import("./cloudClient");
    vi.mocked(client.fetchSiteDetail).mockImplementation(
      async () => detail("site-new", { ...structuredClone(seed.site), productIds: [] }, 1) as never,
    );
    const answer = await createCloudSite(
      session,
      { name: "New", slug: "new-site" },
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(seen[0].method).toBe("POST");
    expect(seen[0].key).toBeTruthy();
    expect(vi.mocked(client.fetchSiteDetail)).toHaveBeenCalledWith(session, "site-new", expect.anything());
    expect(findSiteMetadata(applyServerSite(seed, answer, at), "site-new")?.siteRevision).toBe(1);
  });

  it("SiteWorkspace routes cloud create/rename/archive/restore/flags to the server before local fallbacks", async () => {
    const fs = (await import(/* @vite-ignore */ ["node", "fs"].join(":"))) as {
      readFileSync(path: URL, encoding: "utf8"): string;
    };
    const source = fs.readFileSync(new URL("../features.tsx", import.meta.url), "utf8");
    const body = source.slice(source.indexOf("export function SiteWorkspace("));
    const order = (server: string, local: string) => {
      const s = body.indexOf(server);
      const l = body.indexOf(local);
      expect(s).toBeGreaterThan(-1);
      expect(l).toBeGreaterThan(s);
    };
    order("createCloudSite(session", "m2Store.createLocalSite(");
    order("cloudSites.patchSiteOnServer(session, siteId, { ...editPatchBody(", "renameLocalSite(state");
    order("cloudSites.archiveSiteOnServer(session, id, revision)", "m2Store.archiveLocalSite(");
    order("cloudSites.restoreSiteOnServer(session, id, revision)", "m2Store.restoreLocalSite(");
    order("productFlags: [", "m2Store.setSiteProductFlag(");
    // Local mode: cloudSiteWrite returns false without a session, so the local path runs unchanged.
    expect(body).toMatch(/const session = cloudSession;\s+if \(!session\) return false;/);
    // Stale answers after a scope change are dropped.
    expect(body).toMatch(/if \(epoch !== scopeEpoch\.current\) return;/);
  });
});

describe("M2-S8b Slice 1c: fixes A-D, cloud hydration and cloud saves", () => {
  const at = "2026-12-12T00:00:00.000Z";
  const sessionFor = (user: string, token: string) =>
    ({
      token,
      tenant: { id: "t-1c", name: "Tenant" },
      user: { id: user, displayName: user, email: user + "@example.test" },
      role: "owner",
      permissions: ["tenant:manage"],
      revision: 1,
    }) as unknown as CloudSession;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const detail = (id: string, draft: unknown, siteRevision: number, site: object = {}, extra: object = {}) => ({
    site: { id, name: "N-" + id, slug: id + "-slug", lifecycleStatus: "active", ...site },
    draft,
    siteRevision,
    productFlags: [],
    blockers: [],
    canRelist: false,
    effectiveProductIds: [],
    capabilities: {},
    releases: [],
    ...extra,
  });
  const blankDraft = (seed: StudioState) => ({ ...structuredClone(seed.site), productIds: [] });
  afterEach(() => {
    clearCloudSiteViews();
    vi.unstubAllGlobals();
  });

  it("fix A: flat listingState/listingReason become listingFieldsSchema fields", () => {
    const seed = createSeed();
    const fold = (site: object) =>
      findSiteMetadata(applyServerSite(seed, detail("site-a", blankDraft(seed), 2, site) as never, at), "site-a");
    expect(fold({ listingState: "delisted", listingReason: "MANUAL_HOLD" })?.listing).toEqual({
      state: "delisted",
      source: "manual",
      automatic: false,
      reason: "MANUAL_HOLD",
      listedAt: null,
    });
    expect(fold({ listingState: "delisted", listingReason: "NO_READY_PRODUCT" })?.listing.source).toBe("auto");
    expect(fold({ listingState: "listed", listingReason: null })?.listing).toMatchObject({
      state: "listed",
      source: null,
      automatic: true,
      listedAt: at,
    });
    const nested = { state: "unlisted" };
    expect(serverListingFields({ id: "x", name: "", slug: "", listing: nested }, undefined, at)).toBe(nested);
  });

  it("fix B: cloud rows skip local reconcile and never leak another session's cached view", () => {
    const seed = createSeed();
    const alice = sessionFor("alice", "tok-a");
    const bob = sessionFor("bob", "tok-b");
    const state = applyServerSite(
      seed,
      detail("site-b", blankDraft(seed), 2, { listingState: "delisted", listingReason: "NO_READY_PRODUCT" }, {
        blockers: ["NO_READY_PRODUCT"],
      }) as never,
      at,
      cloudSiteViewKey(alice),
    );
    const row = (cloud?: string) =>
      buildSiteDirectoryRows(state, at, cloud ? { cloud } : {}).find((r) => r.id === "site-b");
    expect(row(cloudSiteViewKey(alice))?.lifecycle).toBe("active");
    expect(row(cloudSiteViewKey(alice))?.blockers).toEqual(["NO_READY_PRODUCT"]);
    expect(row(cloudSiteViewKey(bob))?.blockers).toEqual([]);
    // Local mode still reconciles (no saved release locally, so the lifecycle is draft).
    expect(row()?.lifecycle).toBe("draft");
    clearCloudSiteViews();
    expect(row(cloudSiteViewKey(alice))?.blockers).toEqual([]);
  });

  it("fix C: GET /sites uses limit=50 and prunes siblings the server did not list", async () => {
    const seed = createSeed();
    const stale = applyServerSite(seed, detail("site-stale", blankDraft(seed), 1) as never, at);
    expect(stale.sites?.some((e) => e.id === "site-stale")).toBe(true);
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (input: unknown) => {
      urls.push(String(input));
      return json({
        sites: [
          { id: "site-default", name: "Main", slug: "main" },
          { id: "site-keep", name: "K", slug: "site-keep-slug" },
        ],
        nextCursor: null,
      });
    });
    const client = await import("./cloudClient");
    vi.mocked(client.fetchSiteDetail).mockImplementation(async (...args: unknown[]) =>
      (args[1] === "site-keep" ? detail("site-keep", blankDraft(seed), 5) : detail("site-default", seed.site, 3)) as never,
    );
    let reads = 0;
    const { state: next } = await hydrateCloudSites(
      sessionFor("u", "tok-c"),
      () => {
        reads += 1;
        return stale;
      },
      at,
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(urls[0]).toMatch(/\/sites\?limit=50$/);
    expect(reads).toBe(1);
    const ids = (next.sites ?? []).map((e) => e.id);
    expect(ids).toContain("site-keep");
    expect(ids).not.toContain("site-stale");
    expect(findSiteMetadata(next, "site-stale")).toBeUndefined();
    expect(findSiteMetadata(next, "site-keep")?.siteRevision).toBe(5);
  });

  it("fix D: editPatchBody omits an empty or unchanged slug", () => {
    const seed = createSeed();
    const state = applyServerSite(seed, detail("site-d", blankDraft(seed), 1) as never, at);
    expect(editPatchBody(state, "site-d", "New", "")).toEqual({ name: "New" });
    expect(editPatchBody(state, "site-d", "New", "site-d-slug")).toEqual({ name: "New" });
    expect(editPatchBody(state, "site-d", "New", "fresh-slug")).toEqual({ name: "New", slug: "fresh-slug" });
  });

  it("patchCloudSiteDraft PATCHes the draft at the live server revision; 409/403/404/422 reject", async () => {
    const seed = createSeed();
    const client = await import("./cloudClient");
    vi.mocked(client.fetchSiteDetail).mockImplementation(async () => detail("site-p", seed.site, 9) as never);
    const seen: Array<{ method?: string; body: unknown }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: unknown, init?: RequestInit) => {
        seen.push({ method: init?.method, body: JSON.parse(String(init?.body ?? "null")) });
        return json(detail("site-p", seed.site, 10));
      }),
    );
    const answer = await patchCloudSiteDraft(sessionFor("u", "tok-p"), "site-p", blankDraft(seed));
    expect(seen[0].method).toBe("PATCH");
    expect(seen[0].body).toMatchObject({ expectedRevision: 9, draft: { productIds: [] } });
    expect(answer.siteRevision).toBe(10);
    for (const [status, code] of [
      [409, "SITE_REVISION_CONFLICT"],
      [403, "SITE_PERMISSION_DENIED"],
      [404, "SITE_NOT_FOUND"],
      [422, "VALIDATION_ERROR"],
    ] as const) {
      vi.stubGlobal("fetch", vi.fn(async () => json({ code, message: code }, status)));
      await expect(patchCloudSiteDraft(sessionFor("u", "tok-p"), "site-p", seed.site)).rejects.toBeTruthy();
    }
  });

  it("Builder on a server-only sibling leaves 正在载入所选站点 once hydration folds its draft", () => {
    const seed = createSeed();
    const props = {
      siteId: "site-h",
      onSave: vi.fn(() => true),
      onRelease: vi.fn(),
      cloudSession: session("owner", [grant("site-h", "owner")]),
    };
    expect(renderToStaticMarkup(createElement(Builder, { ...props, state: seed }))).toContain("正在载入所选站点");
    const hydrated = applyServerSite(seed, detail("site-h", blankDraft(seed), 2) as never, at);
    expect(renderToStaticMarkup(createElement(Builder, { ...props, state: hydrated }))).not.toContain(
      "正在载入所选站点",
    );
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it("App, Builder and SiteWorkspace route cloud hydration and saves to the server; local mode unchanged", async () => {
    const fs = (await import(/* @vite-ignore */ ["node", "fs"].join(":"))) as {
      readFileSync(path: URL, encoding: "utf8"): string;
    };
    const features = fs.readFileSync(new URL("../features.tsx", import.meta.url), "utf8");
    const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
    // App: hydrate on session / unresolved selection / refreshCloudAccess; stale answers dropped.
    // Role 1 r4 Item 2: App owns one hydration gate, hydrates through runAppCloudHydration and
    // hands the same gate to SiteWorkspace.
    expect(app).toMatch(/const hydrationGateRef = useRef<CloudHydrationGate>\(createCloudHydrationGate\(\)\);/);
    expect(app).toMatch(/await runAppCloudHydration\(\{\s+gate: hydrationGateRef\.current,\s+started,\s+read: \(\) => studioRef\.current,/);
    expect(app).toMatch(/currentSession: \(\) => cloudSessionRef\.current,/);
    expect(app.match(/cloudHydrationGate=\{hydrationGateRef\.current\}/g)?.length).toBe(1);
    expect(app).not.toMatch(/hydrateSeq/);
    // Slice 2b: passive hydration is gated to the Sites view / multi-site state and stays in memory.
    expect(app).toMatch(/handleCloudSessionChange\(merged\);\s+if \(siteHydrationWantedRef\.current\(\)\) void hydrateSitesRef\.current\(\);/);
    expect(app).toMatch(/view === "site" \|\| siteActiveId !== DEFAULT_SITE_ID \|\| activeSiteUnresolved/);
    expect(app).toMatch(/if \(!siteHydrationWanted\) return;/);
    expect(app).toMatch(/\[cloudSession, siteActiveId, activeSiteUnresolved, siteHydrationWanted\]/);
    expect(app).toMatch(/studioRef\.current = next;\s+setStudio\(next\);/);
    // Only the state declaration and the synchronous helper may use the raw setter.
    expect(app.match(/\bsetStudio\b/g)).toHaveLength(2);
    expect(app).toMatch(/if \(explicit\) \{\s+commitPersistFirst\(next\);/);
    expect(app.match(/onRefreshCloudAccess=\{refreshCloudSites\}/g)?.length).toBe(2);
    expect(app).toMatch(/clearCloudSession\(\);\s+clearCloudSiteViews\(\);/);
    // Builder save goes to the server only in cloud mode; local mode keeps onSave.
    expect(app).toMatch(/onCloudSave=\{cloudSession \? saveCloudSiteDraft : undefined\}/);
    expect(features.match(/if \(cloudSaving\) \{\s+cloudSave\(savedSite/g)?.length).toBe(3);
    expect(features).toMatch(/const cloudSaving = Boolean\(cloudSession && onCloudSave\);/);
    // SiteWorkspace saveOrder and the dirty-switch Save PATCH first; pending clears in onApplied.
    const ws = features.slice(features.indexOf("export function SiteWorkspace("));
    expect(ws).toMatch(/if \(cloudSession\) \{\s+cloudSaveOrder\(/);
    expect(ws).toMatch(/cloudSession && choice === "save" && dirty/);
    expect(ws).toMatch(/patchCloudSiteDraft\(session, siteId, draft\), \{\s+onApplied: \(\) => \{\s+setPendingOrder\(null\);/);
  });
});

describe("M2-S8b Slice 1d: listing source, delist/relist reconcile, pull preservation", () => {
  const at = "2026-12-12T00:00:00.000Z";
  const mk = (permissions: string[]) =>
    ({
      token: "tok-1d",
      tenant: { id: "t-1d", name: "Tenant" },
      user: { id: "u-1d", displayName: "U", email: "u-1d@example.test" },
      role: permissions.includes("tenant:manage") ? "owner" : "viewer",
      permissions,
      revision: 1,
    }) as unknown as CloudSession;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const source = { schemaVersion: 1, revision: 3, sites: [{ siteId: "site-default", allowListing: false }] };
  const detail = (id: string, draft: unknown, siteRevision: number, site: object = {}) => ({
    site: { id, name: "N-" + id, slug: id + "-slug", lifecycleStatus: "active", ...site },
    draft,
    siteRevision,
    productFlags: [],
    blockers: [],
    releases: [],
  });
  afterEach(() => {
    clearCloudSiteViews();
    vi.unstubAllGlobals();
  });

  it("a manager GETs /sites/listing-source and folds the server source", async () => {
    const f = await import("../features");
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown, init?: RequestInit) => {
        calls.push(`${init?.method ?? "GET"} ${String(input)}`);
        return json({ listingSource: source });
      }),
    );
    const next = await f.hydrateCloudListingSource(mk(["tenant:manage"]), createSeed());
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatch(/^GET .*\/sites\/listing-source$/);
    expect(next.listingSource).toEqual(source);
  });

  it("a non-manager makes zero listing-source requests and keeps the state", async () => {
    const f = await import("../features");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const seed = createSeed();
    const viewer = mk(["workspace:read"]);
    expect(f.isCloudTenantManager(viewer)).toBe(false);
    expect(await f.hydrateCloudListingSource(viewer, seed)).toBe(seed);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("applyServerListingSource reads wrapped or bare answers; an invalid one keeps state or fallback", async () => {
    const f = await import("../features");
    const seed = createSeed();
    expect(f.applyServerListingSource(seed, source).listingSource).toEqual(source);
    expect(f.applyServerListingSource(seed, { source }).listingSource).toEqual(source);
    expect(f.applyServerListingSource(seed, { listingSource: { ...source, revision: 0 } })).toBe(seed);
    expect(f.applyServerListingSource(seed, { ok: true }, source as never).listingSource).toEqual(source);
  });

  it("CloudWorkbench pull/push keeps hydrated siblings, their metadata and the listing source", async () => {
    const f = await import("../features");
    const seed = createSeed();
    const hydrated = {
      ...applyServerSite(seed, detail("site-x", { ...structuredClone(seed.site), productIds: [] }, 4) as never, at),
      listingSource: source,
    } as StudioState;
    const pulled = { ...structuredClone(seed), site: { ...seed.site, brand: "Pulled" } } as StudioState;
    const merged = f.preserveCloudSites(hydrated, pulled);
    expect(merged.site.brand).toBe("Pulled");
    expect(merged.sites?.map((e) => e.id)).toContain("site-x");
    expect(findSiteMetadata(merged, "site-x")?.siteRevision).toBe(4);
    expect(merged.listingSource).toEqual(source);
  });

  it("Role 1 r2 item 1: a default-only pull keeps sibling backups/releases; revert after detail refresh", async () => {
    const f = await import("../features");
    const rh = await import("./releaseHistory");
    const own = (st: StudioState, id: string) =>
      st.releases.filter((r) => (r.siteId || "site-default") === id);
    const draftOf = (st: StudioState, id: string) => (st.sites ?? []).find((e) => e.id === id)?.draft;
    let state = rh.createSiteRelease(fixture(), "site-b", { id: "rel-b1", version: 1, createdAt: at }).state;
    const relB1 = own(state, "site-b").find((r) => r.id === "rel-b1");
    const draftA = draftOf(state, "site-a");
    if (!relB1 || !draftA) throw new Error("fixture lacks site-a/site-b");
    state = {
      ...state,
      releases: [...state.releases, { ...structuredClone(relB1), id: "rel-a1", siteId: "site-a" }],
      restoreBackupsBySite: {
        "site-a": { savedAt: at, targetVersion: 1, site: { ...structuredClone(draftA), headline: "A 备份" }, siteId: "site-a" },
      },
      sites: (state.sites ?? []).map((e) =>
        e.id === "site-b" ? { ...e, draft: { ...e.draft, headline: "B edited" } } : e,
      ),
    } as StudioState;
    const preB = structuredClone(draftOf(state, "site-b"));
    state = rh.restoreSiteRelease(state, "site-b", "rel-b1", { id: "rel-b2", version: 2, createdAt: at }).state;
    const backupB = structuredClone(state.restoreBackupsBySite?.["site-b"]);
    expect(backupB?.site).toEqual(preB);
    const siteA = () => [draftOf(state, "site-a"), state.restoreBackupsBySite?.["site-a"], own(state, "site-a")];
    const snapA = structuredClone(siteA());
    // GET /workspace: site-default only (no sites, metadata or sibling backups), new master products.
    const pulled = structuredClone(state) as StudioState;
    delete pulled.sites;
    delete pulled.siteMetadata;
    delete pulled.restoreBackupsBySite;
    pulled.site = { ...pulled.site, brand: "Pulled" };
    pulled.releases = own(state, "site-default");
    const merged = f.preserveCloudSites(state, pulled);
    expect(own(merged, "site-b").map((r) => r.id)).toEqual(["rel-b2", "rel-b1"]);
    expect(merged.restoreBackupsBySite?.["site-b"]).toEqual(backupB);
    expect(own(merged, "site-default")).toEqual(own(pulled, "site-default"));
    expect(merged.restoreBackup).toEqual(pulled.restoreBackup);
    expect(merged.products).toBe(pulled.products);
    state = merged;
    expect(siteA()).toEqual(snapA);
    // Detail refresh for site-b, then revert its restore backup.
    const refreshed = applyServerSite(
      merged,
      {
        ...detail("site-b", draftOf(merged, "site-b"), 7),
        releases: [
          { id: "rel-b2", version: 2, createdAt: at },
          { id: "rel-b1", version: 1, createdAt: at },
        ],
      } as never,
      at,
    );
    state = rh.revertSiteRestoreBackup(refreshed, "site-b");
    expect(draftOf(state, "site-b")).toEqual(preB);
    if (backupB?.productFlags !== undefined)
      expect(findSiteMetadata(state, "site-b")?.productFlags).toEqual(backupB.productFlags);
    expect(state.restoreBackupsBySite?.["site-b"]).toBeUndefined();
    expect(own(state, "site-b").map((r) => r.id)).toEqual(["rel-b2", "rel-b1"]);
    expect(state.site.brand).toBe("Pulled");
    expect(own(state, "site-default")).toEqual(own(pulled, "site-default"));
    expect(state.products).toEqual(pulled.products);
    expect(siteA()).toEqual(snapA);
  });

  it("Slice 2b: applyServerSite injects no tasks and keeps other sites' metadata and revisions", () => {
    const seed = createSeed();
    const base = applyServerSite(seed, detail("site-x", { ...structuredClone(seed.site), productIds: [] }, 4) as never, at);
    const next = applyServerSite(base, detail("site-y", { ...structuredClone(seed.site), productIds: [] }, 9) as never, at);
    expect(base.tasks).toBe(seed.tasks);
    expect(next.tasks).toBe(seed.tasks);
    expect(next.tasks.some((task) => /^listing:/.test((task as { dedupeKey?: string }).dedupeKey ?? ""))).toBe(false);
    expect(next.products).toBe(seed.products);
    expect(findSiteMetadata(next, "site-x")).toEqual(findSiteMetadata(base, "site-x"));
    expect(findSiteMetadata(next, "site-x")?.siteRevision).toBe(4);
    expect(findSiteMetadata(next, "site-y")?.siteRevision).toBe(9);
    const metaCount = next.siteMetadata?.length ?? 0;
    const again = applyServerSite(next, detail("site-y", { ...structuredClone(seed.site), productIds: [] }, 10) as never, at);
    expect(again.siteMetadata?.length).toBe(metaCount);
    expect(findSiteMetadata(again, "site-y")?.siteRevision).toBe(10);
    expect(again.tasks).toBe(seed.tasks);
  });

  it("Builder cloud save PATCHes a draft with generated: true", async () => {
    const seed = createSeed();
    const client = await import("./cloudClient");
    vi.mocked(client.fetchSiteDetail).mockImplementation(async () => detail("site-g", seed.site, 2) as never);
    const bodies: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: unknown, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body ?? "null")));
        return json(detail("site-g", seed.site, 3));
      }),
    );
    await patchCloudSiteDraft(mk(["tenant:manage"]), "site-g", { ...structuredClone(seed.site), generated: true });
    expect(bodies[0]).toMatchObject({ expectedRevision: 2, draft: { generated: true } });
  });

  it("delist/relist fold the server answer, completing a bare command answer with GET /sites/:id", async () => {
    const seed = createSeed();
    const client = await import("./cloudClient");
    const base = applyServerSite(seed, detail("site-l", { ...structuredClone(seed.site), productIds: [] }, 1) as never, at);
    const answer = detail("site-l", { ...structuredClone(seed.site), productIds: [] }, 2, {
      listingState: "delisted",
      listingReason: "MANUAL_HOLD",
    });
    vi.mocked(client.fetchSiteDetail).mockImplementation(async () => answer as never);
    const bare = { siteRevision: 2 } as never;
    const completed = await Promise.resolve(bare as { site?: unknown; draft?: unknown }).then((a) =>
      a.site && a.draft ? a : client.fetchSiteDetail(mk(["tenant:manage"]), "site-l"),
    );
    const next = applyServerSite(base, completed as never, at);
    expect(findSiteMetadata(next, "site-l")).toMatchObject({ siteRevision: 2, listing: { state: "delisted", source: "manual" } });
  });

  it("source guards: confirmSource PUTs then re-hydrates; App folds listing source and preserves pulls", async () => {
    const fs = (await import(/* @vite-ignore */ ["node", "fs"].join(":"))) as {
      readFileSync(path: URL, encoding: "utf8"): string;
    };
    const features = fs.readFileSync(new URL("../features.tsx", import.meta.url), "utf8");
    const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
    const ws = features.slice(features.indexOf("export function SiteWorkspace("));
    // Cloud listing commands fold the server answer; local mode keeps the local command.
    expect(ws).toMatch(/answer\.site && answer\.draft \? answer : fetchSiteDetail\(session, siteId\)/);
    expect(ws).toMatch(/if \(epoch !== scopeEpoch\.current\) return;\s+const folded = applyServerSite\(stateRef\.current, answer[^\n]*\s+if \(!onCommit\(folded\)\) return;/);
    // confirmSource: manager-only, PUT first, fold, then hydrateCloudSites under scopeEpoch.
    expect(ws).toMatch(/const confirmSource = \(\) => \{\s+if \(!canManageTenant\) return;/);
    expect(ws).toMatch(/\.putListingSourceOnServer\(session, source\)/);
    expect(ws).toMatch(/hydrateCloudSites\(session, \(\) => stateRef\.current, now\(\)\)/);
    expect(ws).not.toMatch(/fetchListingSourceOnServer/);
    // Role 1 r3 Item 2: hydration stages its site views; App and confirmSource publish them only
    // after the sequence and session (or scope epoch) checks, right before the commit.
    const hydrate = features.slice(
      features.indexOf("export async function hydrateCloudSites("),
      features.indexOf("export async function createCloudSite("),
    );
    expect(hydrate).toMatch(/applyServerSite\(next, answer, now, viewKey, staged\)/);
    expect(hydrate).not.toMatch(/rememberCloudSiteView/);
    expect(hydrate).toMatch(/return \{ state: next, publishViews \};/);
    // Role 1 r4 Item 2: the App runner and confirmSource both require the newest shared ticket.
    const runner = features.slice(
      features.indexOf("export async function runAppCloudHydration("),
      features.indexOf("export async function hydrateCloudSites("),
    );
    expect(runner).toMatch(/const ticket = gate\.issue\(\);/);
    expect(runner).toMatch(/return gate\.isLatest\(ticket\) && current && isSameCloudSession\(started, current\) \? current : null;/);
    expect(runner).toMatch(
      /if \(!current\) return false;\s+if \(cloudSiteViewKey\(current\) === cloudSiteViewKey\(started\)\) hydrated\.publishViews\(\);\s+accept\(next\);/,
    );
    expect(runner).toMatch(/if \(live\(\)\) fail\?\.\(err\);/);
    expect(app).not.toMatch(/publishViews/);
    expect(features).toMatch(/const hydrationGate = cloudHydrationGate \?\? localHydrationGate;/);
    expect(features).not.toMatch(/sourceHydrateSeq/);
    expect(ws).toMatch(/const mine = hydrationGate\.issue\(\);/);
    expect(ws).toMatch(
      /if \(epoch !== scopeEpoch\.current \|\| !hydrationGate\.isLatest\(mine\)\) return;\s+publishViews\(\);\s+if \(next !== stateRef\.current && onCommit\(next\)\) stateRef\.current = next;/,
    );
    expect(ws).toMatch(/if \(epoch !== scopeEpoch\.current \|\| \(ticket !== null && !hydrationGate\.isLatest\(ticket\)\)\) return;/);
    expect(ws.match(/publishViews\(\)/g)?.length).toBe(1);
    // App: listing source hydration is manager-gated inside hydrateCloudListingSource.
    expect(app).toMatch(/extend: \(sites\) => hydrateCloudListingSource\(started, sites\),/);
    expect(app).toMatch(/cloudSessionRef\.current && hasSiblings\s+\? preserveCloudSites\(studioRef\.current, nextState\)/);
    expect(app).toMatch(/cloudSessionRef\.current && \(siteActiveId !== DEFAULT_SITE_ID \|\| hasSiblings\)\)\s+void hydrateSitesRef\.current\(\);/);
  });
});

// ---- M2-S8b Slice 1e: F1 SiteWorkspace cloud flows through the hook harness ----------------

describe("M2-S8b Slice 1e: SiteWorkspace F1 cloud flows (hook harness)", () => {
  beforeEach(stubWindowTimers);
  const R = 7;
  let c = {} as typeof import("./cloudClient");
  const passThrough = () => [
    c.listSitesOnServer,
    c.createSiteOnServer,
    c.createSiteWithRetry,
    c.patchSiteOnServer,
    c.archiveSiteOnServer,
    c.restoreSiteOnServer,
    c.fetchListingSourceOnServer,
    c.putListingSourceOnServer,
  ];
  const siteApis = () => [
    ...passThrough(),
    c.fetchSiteDetail,
    c.delistSiteOnServer,
    c.relistSiteOnServer,
    c.createSiteReleaseOnServer,
    c.restoreSiteReleaseOnServer,
    c.fetchSiteManifestOnServer,
  ];
  const answer = (state: StudioState, id: string, rev: number, site: object = {}, extra: object = {}) =>
    ({
      site: { id, name: `N-${id}`, slug: `${id}-slug`, lifecycleStatus: "active", ...site },
      draft: { ...structuredClone(state.site), productIds: [] },
      siteRevision: rev,
      productFlags: [],
      blockers: [],
      canRelist: false,
      effectiveProductIds: [],
      capabilities: {},
      releases: [],
      ...extra,
    }) as never;
  // replaceListingSource only accepts the next revision after the current snapshot.
  const SOURCE_REVISION = (fixture().listingSource?.revision ?? 0) + 1;
  const SOURCE = {
    schemaVersion: 1,
    revision: SOURCE_REVISION,
    sites: [
      { siteId: "site-a", allowListing: true },
      { siteId: "site-b", allowListing: false },
    ],
  };
  const sourceFile = () => ({
    name: "listing-source.json",
    arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(SOURCE)).buffer,
  });
  function deferred<T>() {
    let resolve: (value: T) => void = () => undefined;
    let reject: (reason: unknown) => void = () => undefined;
    const promise = new Promise<T>((ok, fail) => {
      resolve = ok;
      reject = fail;
    });
    return { promise, resolve, reject };
  }
  type H = Handle<WorkspaceProps>;
  const commits = (h: H) => m(h.props.onCommit).mock.calls.map(([next]) => next as StudioState);
  const lastCommit = (h: H): StudioState => {
    const all = commits(h);
    const last = all[all.length - 1];
    if (!last) throw new Error("nothing committed");
    return last;
  };
  const dirCall = (h: H, name: string, ...args: unknown[]) =>
    (directoryPanel(h).props[name] as (...a: unknown[]) => void)(...args);
  const assortment = (h: H) =>
    find(
      h,
      (el) => typeof el.props.onFlagChange === "function" && typeof el.props.onReorder === "function",
      "SiteAssortmentPanel",
    );
  const flag = (h: H, productId: string) =>
    (assortment(h).props.onFlagChange as (id: string, patch: object) => void)(productId, { featured: true });
  const saveOrder = (h: H) => (assortment(h).props.onSave as () => void)();
  const siteForm = (h: H) =>
    find(h, (el) => el.type === "form" && el.props.className === "m2-site-form", "site form");
  const formInput = (h: H, index: number): El => {
    const el = walk(siteForm(h).props.children).filter((n) => n.type === "input")[index];
    if (!el) throw new Error(`site form input ${index}`);
    return el;
  };
  const hasForm = (h: H) => nodes(h).some((el) => el.type === "form" && el.props.className === "m2-site-form");
  const formError = (h: H) => nodes(h).find((el) => el.type === "p" && el.props.className === "field-error");
  async function fillAndSubmit(h: H, name: string, slug?: string) {
    change(formInput(h, 0), name);
    h.flush();
    if (slug !== undefined) {
      change(formInput(h, 1), slug);
      h.flush();
    }
    submit(siteForm(h));
    await h.settle();
  }
  // Walk the element tree: html() would server-render SiteDialog's document.body portal.
  const hasRetry = (h: H) => nodes(h).some((el) => el.props['data-testid'] === "site-workspace-cloud-retry");
  async function clickRetry(h: H) {
    click(find(byTestId(h, "site-workspace-cloud-retry"), (el) => el.type === "button", "retry button"));
    await h.settle();
  }
  async function stageSource(h: H) {
    fire(byTestId(h, "listing-source-input"), "onChange", { currentTarget: { files: [sourceFile()], value: "x" } });
    await h.settle();
    const dialog = find(
      h,
      (el) => "staged" in el.props && typeof el.props.onConfirm === "function",
      "listing source confirm dialog",
    );
    return () => (dialog.props.onConfirm as () => void)();
  }
  function dirtySwitchSave(h: H) {
    const dialog = find(
      h,
      (el) => typeof el.type === "function" && (el.type as { name?: string }).name === "SiteDirtySwitchDialog",
      "SiteDirtySwitchDialog",
    );
    const props = dialog.props as Record<string, unknown>;
    const pick = ["onChoose", "onChoice", "onResolve", "onSelect"]
      .map((key) => props[key])
      .find((value) => typeof value === "function") as ((choice: string) => void) | undefined;
    if (pick) pick("save");
    else (props.onSave as () => void)();
  }
  const siteBDraft = (state: StudioState) =>
    state.sites?.find((entry) => entry.id === "site-b")?.draft ?? state.site;
  const edited = (state: StudioState) => ({ ...structuredClone(siteBDraft(state)), headline: "已编辑标题" });
  const firstB = (state: StudioState) => String(siteBDraft(state).productIds[0]);

  beforeEach(async () => {
    c = await import("./cloudClient");
    for (const fn of passThrough()) m(fn).mockReset();
    // Not in the global CLIENT_FNS reset; clear history so earlier describes do not leak calls.
    m(c.fetchSiteManifestOnServer).mockClear();
    m(c.fetchSiteDetail).mockImplementation(async (_s: unknown, id: unknown) => answer(fixture(), String(id), R));
  });
  afterEach(() => {
    for (const fn of passThrough()) m(fn).mockReset();
    clearCloudSiteViews();
  });

  it("create: createSiteWithRetry gets the typed name/slug; a draft-less answer is completed by GET detail and committed", async () => {
    const s = cloud("owner");
    m(c.createSiteWithRetry).mockResolvedValue({ result: { site: { id: "site-new", name: "新店", slug: "new-shop" } } });
    const h = mount(SiteWorkspace, workspaceProps(fixture(), "site-b", s));
    dirCall(h, "onCreate");
    h.flush();
    await fillAndSubmit(h, "新店", "new-shop");
    expect(m(c.createSiteWithRetry)).toHaveBeenCalledTimes(1);
    expect(m(c.createSiteWithRetry).mock.calls[0][0]).toBe(s);
    expect(m(c.createSiteWithRetry).mock.calls[0][1]).toEqual({ name: "新店", slug: "new-shop" });
    expect(m(c.fetchSiteDetail)).toHaveBeenCalledWith(s, "site-new", expect.anything());
    const next = lastCommit(h);
    expect(next.sites?.some((entry) => entry.id === "site-new")).toBe(true);
    expect(findSiteMetadata(next, "site-new")?.siteRevision).toBe(R);
    expect(hasForm(h)).toBe(false);
  });

  it("edit: patchSiteOnServer gets editPatchBody (unchanged slug omitted) at the live revision; the answer is committed", async () => {
    const s = cloud("owner");
    const state = fixture();
    m(c.patchSiteOnServer).mockResolvedValue(answer(state, "site-b", R + 1, { name: "B 店二", slug: "b-store" }));
    const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s));
    dirCall(h, "onEdit", "site-b");
    h.flush();
    await fillAndSubmit(h, "B 店二");
    expect(m(c.fetchSiteDetail)).toHaveBeenCalledWith(s, "site-b");
    expect(m(c.patchSiteOnServer)).toHaveBeenCalledWith(s, "site-b", { name: "B 店二", expectedRevision: R });
    expect(findSiteMetadata(lastCommit(h), "site-b")?.siteRevision).toBe(R + 1);
    expect(hasForm(h)).toBe(false);
    m(c.patchSiteOnServer).mockClear();
    dirCall(h, "onEdit", "site-b");
    h.flush();
    await fillAndSubmit(h, "B 店三", "b-three");
    expect(m(c.patchSiteOnServer)).toHaveBeenCalledWith(s, "site-b", {
      name: "B 店三",
      slug: "b-three",
      expectedRevision: R,
    });
  });

  it("archive / restore: archiveSiteOnServer / restoreSiteOnServer get the live revision; the folded lifecycle is committed", async () => {
    const s = cloud("owner");
    const state = fixture();
    m(c.archiveSiteOnServer).mockResolvedValue(answer(state, "site-a", R + 1, { lifecycleStatus: "archived" }));
    m(c.restoreSiteOnServer).mockResolvedValue(answer(state, "site-arch", R + 1, { lifecycleStatus: "active" }));
    const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s));
    dirCall(h, "onArchive", "site-a");
    await h.settle();
    expect(m(c.archiveSiteOnServer)).toHaveBeenCalledWith(s, "site-a", R);
    const archived = lastCommit(h);
    expect(findSiteMetadata(archived, "site-a")?.lifecycleStatus).toBe("archived");
    expect(archived.sites?.find((e) => e.id === "site-a")?.archived).toBe(true);
    dirCall(h, "onRestore", "site-arch");
    await h.settle();
    expect(m(c.restoreSiteOnServer)).toHaveBeenCalledWith(s, "site-arch", R);
    expect(directoryPanel(h).props.actionError).toBeNull();
    expect(commits(h)).toHaveLength(2);
    const restored = lastCommit(h);
    expect(findSiteMetadata(restored, "site-arch")?.lifecycleStatus).toBe("active");
    expect(restored.sites?.find((e) => e.id === "site-arch")?.archived).toBeFalsy();
    expect(findSiteMetadata(restored, "site-arch")?.siteRevision).toBe(R + 1);
  });

  it("product flags: patchSiteOnServer gets productFlags at the live revision; the selected flag is committed", async () => {
    const s = cloud("owner");
    const state = fixture();
    const first = firstB(state);
    m(c.patchSiteOnServer).mockResolvedValue(
      answer(state, "site-b", R + 1, {}, {
        draft: structuredClone(siteBDraft(state)),
        productFlags: [{ productId: first, publicationState: "published", featured: true }],
      }),
    );
    const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s));
    flag(h, first);
    await h.settle();
    const [, siteId, body] = m(c.patchSiteOnServer).mock.calls[0] as [
      unknown,
      string,
      { productFlags: unknown[]; expectedRevision: number },
    ];
    expect(siteId).toBe("site-b");
    expect(body.expectedRevision).toBe(R);
    expect(body.productFlags).toContainEqual(expect.objectContaining({ productId: first, featured: true }));
    expect(findSiteMetadata(lastCommit(h), "site-b")?.productFlags).toContainEqual(
      expect.objectContaining({ productId: first, featured: true }),
    );
  });

  it("saveOrder: the staged Builder draft is PATCHed at the live revision; pending edits clear only after the commit", async () => {
    const s = cloud("owner");
    const state = fixture();
    const late = deferred<unknown>();
    m(c.patchSiteOnServer).mockReturnValue(late.promise);
    const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s, { builderPending: edited(state) }));
    saveOrder(h);
    await h.settle();
    expect(m(c.patchSiteOnServer).mock.calls[0][1]).toBe("site-b");
    const body = m(c.patchSiteOnServer).mock.calls[0][2] as { draft: unknown; expectedRevision: number };
    expect(body.expectedRevision).toBe(R);
    expect(JSON.stringify(body.draft)).toContain("已编辑标题");
    expect(m(h.props.onCommit)).not.toHaveBeenCalled();
    expect(m(h.props.onDiscardBuilder)).not.toHaveBeenCalled();
    late.resolve(answer(state, "site-b", R + 1));
    await h.settle();
    expect(findSiteMetadata(lastCommit(h), "site-b")?.siteRevision).toBe(R + 1);
    expect(m(h.props.onPendingOrderChange)).toHaveBeenCalledWith(null);
    expect(m(h.props.onDiscardBuilder)).toHaveBeenCalledTimes(1);
  });

  it("dirty-switch Save: PATCHes the pending draft first, then switches to the target", async () => {
    const s = cloud("owner");
    const state = fixture();
    m(c.patchSiteOnServer).mockResolvedValue(answer(state, "site-b", R + 1));
    const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s, { builderPending: edited(state) }));
    dirCall(h, "onSwitch", "site-a");
    h.flush();
    expect(m(h.props.onActiveSiteChange)).not.toHaveBeenCalled();
    dirtySwitchSave(h);
    await h.settle();
    expect(m(c.patchSiteOnServer)).toHaveBeenCalledTimes(1);
    expect((m(c.patchSiteOnServer).mock.calls[0][2] as { expectedRevision: number }).expectedRevision).toBe(R);
    expect(m(h.props.onActiveSiteChange)).toHaveBeenCalledWith("site-a");
    expect(m(c.patchSiteOnServer).mock.invocationCallOrder[0]).toBeLessThan(
      m(h.props.onActiveSiteChange).mock.invocationCallOrder[0],
    );
    expect(findSiteMetadata(commits(h)[0], "site-b")?.siteRevision).toBe(R + 1);
  });

  it("onDelist: delistSiteOnServer at the live revision; a site-less answer is completed by GET detail and folded", async () => {
    const s = cloud("owner");
    const state = fixture();
    m(c.fetchSiteDetail)
      .mockResolvedValueOnce(answer(state, "site-b", R))
      .mockResolvedValueOnce(answer(state, "site-b", R + 1, { listingState: "delisted", listingReason: "MANUAL_HOLD" }));
    m(c.delistSiteOnServer).mockResolvedValue({});
    const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s));
    dirCall(h, "onDelist", "site-b");
    await h.settle();
    expect(m(c.delistSiteOnServer)).toHaveBeenCalledWith(s, "site-b", R);
    expect(m(c.fetchSiteDetail)).toHaveBeenCalledTimes(2);
    const meta = findSiteMetadata(lastCommit(h), "site-b");
    expect(meta?.siteRevision).toBe(R + 1);
    expect(meta?.listing).toMatchObject({ state: "delisted", source: "manual", reason: "MANUAL_HOLD" });
    expect(directoryPanel(h).props.actionError).toBeNull();
  });

  it("onRelist: relistSiteOnServer with confirm; a full answer is folded without a second GET", async () => {
    const s = cloud("owner");
    const state = heldOnB(fixture());
    m(c.relistSiteOnServer).mockResolvedValue(
      answer(state, "site-b", R + 1, { listingState: "listed", listingReason: null }),
    );
    const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s));
    dirCall(h, "onRelist", "site-b", { confirm: true });
    await h.settle();
    expect(m(c.relistSiteOnServer)).toHaveBeenCalledWith(s, "site-b", R, { confirm: true });
    expect(m(c.fetchSiteDetail)).toHaveBeenCalledTimes(1);
    const meta = findSiteMetadata(lastCommit(h), "site-b");
    expect(meta?.listing.state).toBe("listed");
    expect(meta?.siteRevision).toBe(R + 1);
  });

  it("confirmSource (cloud): PUT first, fold the returned source, then re-hydrate through GET /sites", async () => {
    const s = cloud("owner");
    const state = fixture();
    m(c.putListingSourceOnServer).mockImplementation(async (_s: unknown, source: unknown) => source);
    m(c.listSitesOnServer).mockResolvedValue({
      sites: [
        { id: "site-default", name: "Main", slug: "main" },
        { id: "site-b", name: "B", slug: "b-store" },
      ],
      nextCursor: null,
    });
    const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s));
    const confirm = await stageSource(h);
    expect(m(c.putListingSourceOnServer)).not.toHaveBeenCalled();
    confirm();
    await h.settle();
    expect(m(c.putListingSourceOnServer)).toHaveBeenCalledTimes(1);
    expect(m(c.putListingSourceOnServer).mock.calls[0][0]).toBe(s);
    expect(m(c.putListingSourceOnServer).mock.calls[0][1]).toMatchObject({ revision: SOURCE_REVISION });
    expect(m(c.listSitesOnServer)).toHaveBeenCalled();
    expect(m(c.putListingSourceOnServer).mock.invocationCallOrder[0]).toBeLessThan(
      m(c.listSitesOnServer).mock.invocationCallOrder[0],
    );
    const all = commits(h);
    expect(all).toHaveLength(2);
    expect(all[0]?.listingSource).toMatchObject({ revision: SOURCE_REVISION });
    expect(all[1]?.sites?.some((e) => e.id === "site-a")).toBe(false);
    expect(findSiteMetadata(all[1], "site-b")?.siteRevision).toBe(R);
  });

  it("confirmSource (cloud): a failed PUT leaves local state untouched and offers 重试, which replays only the PUT", async () => {
    const s = cloud("owner");
    m(c.putListingSourceOnServer)
      .mockRejectedValueOnce(apiError(0, "NETWORK_UNREACHABLE"))
      .mockImplementationOnce(async (_s: unknown, source: unknown) => source);
    m(c.listSitesOnServer).mockResolvedValue({ sites: [], nextCursor: null });
    const h = mount(SiteWorkspace, workspaceProps(fixture(), "site-b", s));
    const confirm = await stageSource(h);
    confirm();
    await h.settle();
    expect(m(h.props.onCommit)).not.toHaveBeenCalled();
    expect(m(c.listSitesOnServer)).not.toHaveBeenCalled();
    expect(directoryPanel(h).props.actionError).toBe(SITE_NETWORK_ERROR_COPY);
    expect(hasRetry(h)).toBe(true);
    await clickRetry(h);
    expect(m(c.putListingSourceOnServer)).toHaveBeenCalledTimes(2);
    expect(m(c.putListingSourceOnServer).mock.calls[1]).toEqual(m(c.putListingSourceOnServer).mock.calls[0]);
    expect(commits(h)[0]?.listingSource).toMatchObject({ revision: SOURCE_REVISION });
    expect(hasRetry(h)).toBe(false);
  });

  it("a session change while create / delist / confirmSource is in flight drops the late answer (no onCommit, no error)", async () => {
    const state = fixture();
    async function expectDropped(start: (h: H) => Promise<void>, release: () => void) {
      const s = cloud("owner");
      const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s));
      await start(h);
      h.props.cloudSession = { ...s, token: "t-next" };
      h.rerender();
      release();
      await h.settle();
      expect(m(h.props.onCommit)).not.toHaveBeenCalled();
      expect(directoryPanel(h).props.actionError).toBeNull();
      expect(hasRetry(h)).toBe(false);
    }
    const created = deferred<unknown>();
    m(c.createSiteWithRetry).mockReturnValueOnce(created.promise);
    await expectDropped(
      async (h) => {
        dirCall(h, "onCreate");
        h.flush();
        await fillAndSubmit(h, "迟到店", "late-shop");
        expect(m(c.createSiteWithRetry)).toHaveBeenCalledTimes(1);
      },
      () => created.resolve({ result: { site: { id: "site-late", name: "迟到店", slug: "late-shop" }, draft: structuredClone(state.site) } }),
    );
    const delisted = deferred<unknown>();
    m(c.delistSiteOnServer).mockReturnValueOnce(delisted.promise);
    await expectDropped(
      async (h) => {
        dirCall(h, "onDelist", "site-b");
        await h.settle();
        expect(m(c.delistSiteOnServer)).toHaveBeenCalledTimes(1);
      },
      () => delisted.reject(apiError(0, "NETWORK_UNREACHABLE")),
    );
    const put = deferred<unknown>();
    m(c.putListingSourceOnServer).mockReturnValueOnce(put.promise);
    await expectDropped(
      async (h) => {
        const confirm = await stageSource(h);
        confirm();
        await h.settle();
        expect(m(c.putListingSourceOnServer)).toHaveBeenCalledTimes(1);
      },
      () => put.resolve(SOURCE),
    );
    expect(m(c.listSitesOnServer)).not.toHaveBeenCalled();
  });

  it("403 / 422 SLUG_DUPLICATE / 422 SITE_LIMIT_EXCEEDED keep the open form and its typed input; nothing is committed or retried", async () => {
    const s = cloud("owner");
    const cases = [
      ["edit", apiError(403, "PERMISSION_DENIED")],
      ["create", apiError(422, "SLUG_DUPLICATE")],
      ["create", apiError(422, "SITE_LIMIT_EXCEEDED")],
    ] as const;
    for (const [mode, error] of cases) {
      m(c.patchSiteOnServer).mockRejectedValueOnce(error);
      m(c.createSiteWithRetry).mockRejectedValueOnce(error);
      const h = mount(SiteWorkspace, workspaceProps(fixture(), "site-b", s));
      if (mode === "edit") dirCall(h, "onEdit", "site-b");
      else dirCall(h, "onCreate");
      h.flush();
      await fillAndSubmit(h, "保留的名称", "kept-slug");
      expect(mode === "edit" ? m(c.patchSiteOnServer) : m(c.createSiteWithRetry)).toHaveBeenCalledTimes(1);
      expect(hasForm(h), error.code).toBe(true);
      expect(formInput(h, 0).props.value).toBe("保留的名称");
      expect(formInput(h, 1).props.value).toBe("kept-slug");
      expect(formError(h), error.code).toBeDefined();
      expect(m(h.props.onCommit)).not.toHaveBeenCalled();
      expect(hasRetry(h), error.code).toBe(false);
      m(c.patchSiteOnServer).mockReset();
      m(c.createSiteWithRetry).mockReset();
    }
  });

  it("404 SITE_NOT_FOUND on archive calls onCloudSiteRevoked; 409 VERSION_CONFLICT on saveOrder keeps pendingOrder and Builder edits", async () => {
    const s = cloud("owner");
    const state = fixture();
    m(c.archiveSiteOnServer).mockRejectedValueOnce(apiError(404, "SITE_NOT_FOUND"));
    const a = mount(SiteWorkspace, workspaceProps(state, "site-b", s));
    dirCall(a, "onArchive", "site-a");
    await a.settle();
    expect(m(a.props.onCloudSiteRevoked)).toHaveBeenCalledWith("site-a");
    expect(m(a.props.onCommit)).not.toHaveBeenCalled();
    expect(directoryPanel(a).props.actionError).toBeTruthy();
    expect(hasRetry(a)).toBe(false);

    m(c.patchSiteOnServer).mockRejectedValueOnce(apiError(409, "VERSION_CONFLICT"));
    const order = [...siteBDraft(state).productIds];
    const b = mount(
      SiteWorkspace,
      workspaceProps(state, "site-b", s, { builderPending: edited(state), pendingOrder: order }),
    );
    saveOrder(b);
    await b.settle();
    expect(m(c.patchSiteOnServer)).toHaveBeenCalledTimes(1);
    expect(m(b.props.onCommit)).not.toHaveBeenCalled();
    expect(m(b.props.onPendingOrderChange)).not.toHaveBeenCalled();
    expect(m(b.props.onDiscardBuilder)).not.toHaveBeenCalled();
    expect(directoryPanel(b).props.actionError).toBeTruthy();
    expect(hasRetry(b)).toBe(false);
  });

  it("NETWORK_UNREACHABLE on a product flag shows 重试; one click replays the same PATCH and commits", async () => {
    const s = cloud("owner");
    const state = fixture();
    const first = firstB(state);
    m(c.patchSiteOnServer)
      .mockRejectedValueOnce(apiError(0, "NETWORK_UNREACHABLE"))
      .mockResolvedValueOnce(answer(state, "site-b", R + 1));
    const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s));
    flag(h, first);
    await h.settle();
    expect(m(h.props.onCommit)).not.toHaveBeenCalled();
    expect(directoryPanel(h).props.actionError).toBe(SITE_NETWORK_ERROR_COPY);
    await clickRetry(h);
    expect(m(c.patchSiteOnServer)).toHaveBeenCalledTimes(2);
    expect(m(c.patchSiteOnServer).mock.calls[1]).toEqual(m(c.patchSiteOnServer).mock.calls[0]);
    expect(m(h.props.onCommit)).toHaveBeenCalledTimes(1);
    expect(hasRetry(h)).toBe(false);
  });

  it("keeps local upload UTC through cloned site commands only for the same scope and source", async () => {
    const h = mount(SiteWorkspace, workspaceProps(fixture(), "site-default", null));
    const confirm = await stageSource(h);
    confirm();
    await h.settle();
    h.props.state = lastCommit(h);
    h.rerender();
    const stamp = h.html().match(/更新时间（UTC）[0-9T:.Z-]+/)?.[0];
    expect(stamp).toBeTruthy();

    async function check(action: string, id: string, ...args: unknown[]) {
      const previous = h.props.state;
      dirCall(h, action, id, ...args);
      if (action === "onEdit") {
        h.flush();
        await fillAndSubmit(h, "A 店本地", "a-local");
      }
      await h.settle();
      h.props.state = lastCommit(h);
      expect(h.props.state.listingSource, action).not.toBe(previous.listingSource);
      h.rerender();
      expect(h.html(), action).toContain(stamp);
    }
    await check("onDelist", "site-default");
    await check("onRelist", "site-default", { confirm: true });
    await check("onEdit", "site-a");
    await check("onArchive", "site-a");
    await check("onRestore", "site-a");

    const { preserveSourceDetails } = await import("../features");
    const source = h.props.state.listingSource!;
    for (const mismatch of ["scope", "revision", "site", "permission"]) {
      const next = structuredClone(source);
      if (mismatch === "revision") next.revision++;
      if (mismatch === "site") next.sites[0].siteId = "site-default";
      if (mismatch === "permission") next.sites[0].allowListing = false;
      preserveSourceDetails(source, next, mismatch === "scope" ? "other" : null);
      h.props.state = { ...h.props.state, listingSource: next };
      h.rerender();
      expect(h.html(), mismatch).toContain("更新时间（UTC）—");
    }
  });

  it("local mode (cloudSession null): every SiteWorkspace write runs locally with zero site/listing-source server calls", async () => {
    const transport = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", transport);
    const state = fixture();
    const h = mount(SiteWorkspace, workspaceProps(state, "site-b", null, { builderPending: edited(state) }));
    const committed = () => m(h.props.onCommit).mock.calls.length;
    async function step(label: string, act: () => unknown) {
      const before = committed();
      await act();
      await h.settle();
      expect(committed(), label).toBe(before + 1);
      expect(directoryPanel(h).props.actionError, label).toBeNull();
    }
    await step("create", async () => {
      dirCall(h, "onCreate");
      h.flush();
      await fillAndSubmit(h, "本地新店", "local-shop");
    });
    await step("edit", async () => {
      dirCall(h, "onEdit", "site-b");
      h.flush();
      await fillAndSubmit(h, "B 店本地", "b-local");
    });
    await step("archive", () => dirCall(h, "onArchive", "site-a"));
    await step("restore", () => dirCall(h, "onRestore", "site-arch"));
    await step("delist", () => dirCall(h, "onDelist", "site-b"));
    await step("flags", () => flag(h, firstB(state)));
    await step("saveOrder", () => saveOrder(h));
    await step("confirmSource", async () => {
      const confirm = await stageSource(h);
      confirm();
    });
    // site-default carries the fixture's release, so its manual hold has no live blocker.
    const base = fixture();
    const heldDefault = okState(delistLocalSite(base, "site-default", revisionOf(base, "site-default"), NOW));
    const held = mount(SiteWorkspace, workspaceProps(heldDefault, "site-default", null));
    dirCall(held, "onRelist", "site-default", { confirm: true });
    await held.settle();
    expect(m(held.props.onCommit), `relist: ${String(directoryPanel(held).props.actionError)}`).toHaveBeenCalledTimes(1);
    for (const fn of siteApis()) expect(m(fn)).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });

  // ---- Role 1 r4 Item 2: App and confirmSource hydrations share App's ticket gate ----------
  describe("Role 1 r4 Item 2: mixed App / SiteWorkspace hydration order (shared gate)", () => {
    const rows = (versions: number[]) => versions.map((v) => ({ id: `rel-${v}`, version: v, createdAt: NOW }));
    const listingB = { sites: [{ id: "site-b", name: "B", slug: "b-store" }], nextCursor: null };
    const versionsOf = (s: CloudSession) =>
      cloudSiteView(cloudSiteViewKey(s), "site-b")
        ?.releases?.map((r) => r.version)
        .sort((x, y) => y - x);
    const tick = () => new Promise<void>((done) => setTimeout(done, 0));
    function setup() {
      const s = cloud("owner");
      const state = fixture();
      const gate = createCloudHydrationGate();
      m(c.putListingSourceOnServer).mockImplementation(async (_s: unknown, source: unknown) => source);
      m(c.listSitesOnServer).mockResolvedValue(listingB);
      const a = deferred<unknown>();
      const b = deferred<unknown>();
      m(c.fetchSiteDetail)
        .mockImplementationOnce(() => a.promise)
        .mockImplementationOnce(() => b.promise);
      const h = mount(SiteWorkspace, workspaceProps(state, "site-b", s, { cloudHydrationGate: gate }));
      let appStudio = state;
      const appAccepted: StudioState[] = [];
      // The production App runner on the same gate App passes to SiteWorkspace.
      const app = () =>
        runAppCloudHydration({
          gate,
          started: s,
          read: () => appStudio,
          now: NOW,
          currentSession: () => s,
          accept: (next) => {
            appStudio = next;
            appAccepted.push(next);
          },
        });
      const answerB = (rev: number, versions: number[]) =>
        answer(state, "site-b", rev, {}, { releases: rows(versions) });
      const detailCalls = () => m(c.fetchSiteDetail).mock.calls.length;
      return { s, h, a, b, app, appAccepted, appStudio: () => appStudio, answerB, detailCalls };
    }

    it("App A held -> SiteWorkspace B accepted -> late App A is dropped: rev 2, views [2, 1]", async () => {
      const t = setup();
      const calls0 = t.detailCalls();
      const appA = t.app();
      await tick();
      expect(t.detailCalls()).toBe(calls0 + 1);
      const confirm = await stageSource(t.h);
      confirm();
      await t.h.settle();
      expect(t.detailCalls()).toBe(calls0 + 2);
      t.b.resolve(t.answerB(2, [2, 1]));
      await t.h.settle();
      expect(commits(t.h)).toHaveLength(2);
      expect(findSiteMetadata(lastCommit(t.h), "site-b")?.siteRevision).toBe(2);
      expect(versionsOf(t.s)).toEqual([2, 1]);
      t.a.resolve(t.answerB(1, [1]));
      const lateA = await appA;
      await t.h.settle();
      expect(versionsOf(t.s)).toEqual([2, 1]);
      expect(t.appAccepted).toHaveLength(0);
      expect(lateA).toBe(false);
      expect(commits(t.h)).toHaveLength(2);
      expect(findSiteMetadata(lastCommit(t.h), "site-b")?.siteRevision).toBe(2);
    });

    it("SiteWorkspace A held -> App B accepted -> late SiteWorkspace A is dropped: rev 2, views [2, 1]", async () => {
      const t = setup();
      const calls0 = t.detailCalls();
      const confirm = await stageSource(t.h);
      confirm();
      await t.h.settle();
      expect(t.detailCalls()).toBe(calls0 + 1);
      expect(commits(t.h)).toHaveLength(1);
      const appB = t.app();
      await tick();
      expect(t.detailCalls()).toBe(calls0 + 2);
      t.b.resolve(t.answerB(2, [2, 1]));
      expect(await appB).toBe(true);
      expect(findSiteMetadata(t.appStudio(), "site-b")?.siteRevision).toBe(2);
      expect(versionsOf(t.s)).toEqual([2, 1]);
      t.a.resolve(t.answerB(1, [1]));
      await t.h.settle();
      expect(versionsOf(t.s)).toEqual([2, 1]);
      expect(commits(t.h)).toHaveLength(1);
      expect(t.appAccepted).toHaveLength(1);
      expect(findSiteMetadata(t.appStudio(), "site-b")?.siteRevision).toBe(2);
      expect(directoryPanel(t.h).props.actionError).toBeNull();
    });
  });
});

// ===== Role 2 r1 (M2-S8b) remediation R1-R5 =====

// Role 1 r2 Item 2 replaces the fabricated-H2 expectation: server versions without a local
// snapshot stay metadata-only (session site view), never cloned from the current draft.
describe("Role 1 r2 Item 2: server release metadata is never fabricated into a local snapshot", () => {
  const setup = () => {
    clearCloudSiteViews();
    const s = cloud("owner");
    const viewKey = cloudSiteViewKey(s);
    const base: StudioState = { ...fixture(), releases: [] as Release[] };
    const siteB = (base.sites ?? []).find((e) => e.id === "site-b");
    if (!siteB) throw new Error("fixture has no site-b");
    const H1 = { ...structuredClone(siteB.draft), headline: "H1" };
    const H2 = { ...structuredClone(siteB.draft), headline: "H2" };
    const record = { id: "site-b", slug: "b-store", name: "B 店", lifecycleStatus: "draft" };
    const listed = [
      { id: "rel-2", version: 2, createdAt: NOW },
      { id: "rel-1", version: 1, createdAt: NOW },
    ];
    const state = applyServerSite(
      base,
      { site: record, draft: H2, siteRevision: 3, releases: listed } as never,
      NOW,
      viewKey,
    );
    return { s, viewKey, base, H1, H2, record, listed, state };
  };

  it("Item 2 v1/v2 stay metadata-only; restoring v1 applies server H1 and records one genuine v3", async () => {
    const { restoreSiteRelease } = await import("./releaseHistory");
    const { buildStaticSite } = await import("./staticExport");
    const { s, viewKey, base, H1, record, listed, state: hydrated } = setup();
    let state = hydrated;
    const priorDefault = structuredClone(base.site);
    const priorProducts = structuredClone(base.products);
    expect(state.releases).toHaveLength(0);
    expect(cloudSiteView(viewKey, "site-b")?.releases).toEqual(listed);
    const before = mergeReleaseHistoryRows([], cloudSiteView(viewKey, "site-b")?.releases ?? []);
    expect(before.map((r) => [r.id, r.version, r.snapshot])).toEqual([
      ["rel-2", 2, null],
      ["rel-1", 1, null],
    ]);
    const draftBuild = buildStaticSite(state, "", undefined, "site-b");
    expect(draftBuild.isDraft).toBe(true);
    const serverFlags = (findSiteMetadata(base, "site-b")?.productFlags ?? []).map((f, i) =>
      i === 0 ? { ...f, featured: !f.featured } : f,
    );
    const v3 = { id: "rel-3", version: 3, createdAt: NOW };
    m(fetchSiteDetail).mockResolvedValue({
      site: record,
      draft: H1,
      siteRevision: 4,
      productFlags: serverFlags,
      releases: [v3, ...listed],
    });
    m(restoreSiteReleaseOnServer).mockResolvedValue({
      siteRevision: 4,
      release: v3,
      draft: H1,
      productFlags: serverFlags,
    });
    const outcome = await runCloudSiteRestore(s, "site-b", "rel-1", {
      isCurrent: () => true,
      restore: (release) => {
        const res = restoreSiteRelease(state, "site-b", "rel-1", release, 1);
        state = res.state;
        return res.outcome.ok;
      },
      applyDetail: (answer) => {
        state = applyServerSite(state, answer, NOW, viewKey);
      },
    });
    expect(outcome).toBe("applied");
    expect(m(restoreSiteReleaseOnServer).mock.lastCall?.[2]).toBe("rel-1");
    expect((state.sites ?? []).find((e) => e.id === "site-b")?.draft.headline).toBe("H1");
    expect(findSiteMetadata(state, "site-b")?.productFlags).toEqual(serverFlags);
    const own = state.releases.filter((r) => r.siteId === "site-b");
    expect(own.map((r) => [r.id, r.version, r.site.headline])).toEqual([["rel-3", 3, "H1"]]);
    expect(state.releases).toHaveLength(1);
    expect(state.restoreBackupsBySite?.["site-b"]?.targetVersion).toBe(1);
    expect(state.restoreBackupsBySite?.["site-b"]?.site.headline).toBe("H2");
    const after = mergeReleaseHistoryRows(own, cloudSiteView(viewKey, "site-b")?.releases ?? []);
    expect(after.map((r) => [r.id, r.snapshot !== null])).toEqual([
      ["rel-3", true],
      ["rel-2", false],
      ["rel-1", false],
    ]);
    const built = buildStaticSite(state, "", undefined, "site-b");
    expect(built.isDraft).toBe(false);
    expect(built.version).toBe(3);
    expect(state.site).toEqual(priorDefault);
    expect(state.products).toEqual(priorProducts);
  });

  it("Item 2 a rejected or draft-less metadata-only restore leaves state intact", async () => {
    const { restoreSiteRelease } = await import("./releaseHistory");
    const { s, state } = setup();
    const snapshot = structuredClone(state);
    m(fetchSiteDetail).mockResolvedValue({ siteRevision: 3 });
    m(restoreSiteReleaseOnServer).mockRejectedValue(apiError(404, "RELEASE_NOT_FOUND"));
    const restore = vi.fn(() => true);
    await expect(
      runCloudSiteRestore(s, "site-b", "rel-1", {
        isCurrent: () => true,
        restore,
        applyDetail: () => undefined,
      }),
    ).rejects.toBeTruthy();
    m(restoreSiteReleaseOnServer).mockReset();
    expect(restore).not.toHaveBeenCalled();
    expect(state).toEqual(snapshot);
    // An answer without res.draft never substitutes the current draft: it fails cleanly.
    expect(() =>
      restoreSiteRelease(state, "site-b", "rel-1", { id: "rel-3", version: 3, createdAt: NOW }, 1),
    ).toThrow();
    expect(state).toEqual(snapshot);
  });
});

describe("Role 2 r1 R2: site-default's siteRevision raises session.revision monotonically", () => {
  const withRev = (state: StudioState, siteId: string, rev: number): StudioState => ({
    ...state,
    siteMetadata: (state.siteMetadata ?? []).map((meta) =>
      meta.siteId === siteId ? { ...meta, siteRevision: rev } : meta,
    ),
  });
  it("R2 bumps for site-default only, never lowers, and ignores sibling revisions", () => {
    const s = cloud("owner");
    expect(s.revision).toBe(1);
    const base = fixture();
    expect(findSiteMetadata(base, "site-default")).toBeDefined();
    expect(cloudDefaultRevisionBump(s, withRev(base, "site-default", 5))?.revision).toBe(5);
    expect(cloudDefaultRevisionBump({ ...s, revision: 6 }, withRev(base, "site-default", 5))).toBeNull();
    expect(cloudDefaultRevisionBump({ ...s, revision: 5 }, withRev(base, "site-default", 5))).toBeNull();
    expect(
      cloudDefaultRevisionBump(s, withRev(withRev(base, "site-default", 1), "site-b", 9)),
    ).toBeNull();
  });
});

describe("Role 2 r1 R3: a late cloud Save answer after a scope switch is dropped", () => {
  for (const outcome of ["resolve", "reject"] as const) {
    for (const change of ["siteId", "cloudSession"] as const) {
      it(`R3 late ${outcome} after a ${change} switch runs no after() and shows no builder-cloud-error`, async () => {
        let settleSave: (v: boolean) => void = () => undefined;
        let failSave: (e: unknown) => void = () => undefined;
        const onCloudSave = vi.fn(
          () =>
            new Promise<boolean>((resolve, reject) => {
              settleSave = resolve;
              failSave = reject;
            }),
        );
        const onPendingChange = vi.fn();
        const h = mount(
          Builder,
          builderProps(fixture(), "site-b", cloud("owner"), { onCloudSave, onPendingChange }),
        );
        click(buttonIn(h, "生成并保存草稿"));
        h.flush();
        expect(onCloudSave).toHaveBeenCalledTimes(1);
        if (change === "siteId") h.props.siteId = "site-a";
        else h.props.cloudSession = { ...cloud("owner"), token: "other-token" };
        h.rerender();
        onPendingChange.mockClear();
        if (outcome === "resolve") settleSave(true);
        else failSave(apiError(0, "NETWORK_UNREACHABLE"));
        await h.settle();
        expect(onPendingChange).not.toHaveBeenCalled();
        expect(h.html()).not.toContain('data-testid="builder-cloud-error"');
      });
    }
  }
});

describe("Role 2 r1 R4: cloud backup revert PATCHes the server before the local commit", () => {
  const withBackupB = (): StudioState => {
    const base = fixture();
    const siteB = (base.sites ?? []).find((e) => e.id === "site-b");
    if (!siteB) throw new Error("fixture has no site-b");
    const flags = findSiteMetadata(base, "site-b")?.productFlags;
    return {
      ...base,
      restoreBackupsBySite: {
        "site-b": {
          savedAt: NOW,
          targetVersion: 1,
          site: { ...structuredClone(siteB.draft), headline: "备份草稿" },
          siteId: "site-b",
          ...(flags !== undefined ? { productFlags: structuredClone(flags) } : {}),
        },
      },
    } as StudioState;
  };

  it("R4 cloud: PATCH at the live revision with the backup draft/flags, then App gets the answer", async () => {
    m(patchSiteOnServer).mockClear();
    const state = withBackupB();
    const backup = state.restoreBackupsBySite?.["site-b"];
    const s = cloud("owner");
    m(fetchSiteDetail).mockResolvedValue({ siteRevision: SERVER_REVISION });
    const answer = { site: { id: "site-b" }, draft: backup?.site, siteRevision: SERVER_REVISION + 1 };
    m(patchSiteOnServer).mockResolvedValueOnce(answer as never);
    const h = mount(Builder, builderProps(state, "site-b", s));
    click(buttonIn(h, "回退到恢复前草稿"));
    await h.settle();
    expect(m(patchSiteOnServer)).toHaveBeenCalledTimes(1);
    const [, siteArg, body] = m(patchSiteOnServer).mock.calls[0] as [
      unknown,
      string,
      { draft: unknown; productFlags?: unknown; expectedRevision: number },
    ];
    expect(siteArg).toBe("site-b");
    expect(body.expectedRevision).toBe(SERVER_REVISION);
    expect(body.draft).toEqual(backup?.site);
    expect(body.productFlags).toEqual(backup?.productFlags);
    expect(m(h.props.onRevertBackup)).toHaveBeenCalledWith({ session: s, answer });
    expect(m(h.props.onRevertBackup).mock.invocationCallOrder[0]).toBeGreaterThan(
      m(patchSiteOnServer).mock.invocationCallOrder[0],
    );
  });

  it("R4 cloud: an answer that lands after a site switch is dropped (no revert, no error)", async () => {
    m(patchSiteOnServer).mockClear();
    const state = withBackupB();
    m(fetchSiteDetail).mockResolvedValue({ siteRevision: SERVER_REVISION });
    let resolvePatch: (v: unknown) => void = () => undefined;
    m(patchSiteOnServer).mockImplementationOnce(
      () => new Promise((resolve) => (resolvePatch = resolve)) as never,
    );
    const h = mount(Builder, builderProps(state, "site-b", cloud("owner")));
    click(buttonIn(h, "回退到恢复前草稿"));
    await h.settle();
    expect(m(patchSiteOnServer)).toHaveBeenCalledTimes(1);
    h.props.siteId = "site-a";
    h.rerender();
    resolvePatch({ site: { id: "site-b" }, siteRevision: SERVER_REVISION + 1 });
    await h.settle();
    expect(m(h.props.onRevertBackup)).not.toHaveBeenCalled();
    expect(h.html()).not.toContain('data-testid="builder-cloud-error"');
  });

  it("R4 local: the revert stays local-only with zero server calls", async () => {
    m(patchSiteOnServer).mockClear();
    const h = mount(Builder, builderProps(withBackupB(), "site-b", null));
    click(buttonIn(h, "回退到恢复前草稿"));
    await h.settle();
    expect(m(h.props.onRevertBackup)).toHaveBeenCalledTimes(1);
    expect(m(h.props.onRevertBackup).mock.calls[0]).toEqual([]);
    expect(m(fetchSiteDetail)).not.toHaveBeenCalled();
    expect(m(patchSiteOnServer)).not.toHaveBeenCalled();
  });
});

describe("Role 2 r1 R5: the mounted cloud restore hands the server release + draft to App", () => {
  it("R5 onRestoreRelease gets releaseId and the ServerReleaseRef; onApplyCloudSiteDetail gets the refresh", async () => {
    const state = fixture();
    const s = cloud("owner");
    const restoredDraft = { ...structuredClone(state.site), headline: "服务端恢复" };
    m(fetchSiteDetail).mockResolvedValue({
      site: { id: "site-default" },
      draft: restoredDraft,
      siteRevision: SERVER_REVISION,
      releases: [],
    });
    m(restoreSiteReleaseOnServer).mockResolvedValue({
      siteRevision: SERVER_REVISION + 1,
      release: { id: "rel-2", version: 2, createdAt: NOW },
      draft: restoredDraft,
    });
    const onApplyCloudSiteDetail = vi.fn();
    const h = mount(
      Builder,
      builderProps(state, "site-default", s, {
        onRestoreRelease: vi.fn(() => ({ ok: true as const, version: 2, trimmedTotal: 0, nearQuota: false })),
        onApplyCloudSiteDetail,
      }),
    );
    click(buttonIn(h, "恢复版本 #1"));
    h.flush();
    const confirm = find(h, (el) => typeof el.props.onConfirm === "function" && "target" in el.props, "restore confirm");
    (confirm.props.onConfirm as () => void)();
    await h.settle();
    expect(m(restoreSiteReleaseOnServer).mock.calls[0]?.[3]).toBe(SERVER_REVISION);
    expect(m(h.props.onRestoreRelease)).toHaveBeenCalledWith("rel-1", {
      id: "rel-2",
      version: 2,
      createdAt: NOW,
      draft: restoredDraft,
    });
    expect(onApplyCloudSiteDetail).toHaveBeenCalledWith(s, expect.objectContaining({ draft: restoredDraft }));
  });
});

describe("Role 1 r2 Item 2: the mounted Builder lists metadata-only versions and restores by exact id", () => {
  it("Item 2 two server versions render two rows without preview/diff; 恢复版本 #1 restores rel-1 at version 1", async () => {
    clearCloudSiteViews();
    const s = cloud("owner");
    const base: StudioState = { ...fixture(), releases: [] as Release[] };
    const siteB = (base.sites ?? []).find((e) => e.id === "site-b");
    if (!siteB) throw new Error("fixture has no site-b");
    const H1 = { ...structuredClone(siteB.draft), headline: "H1" };
    const record = { id: "site-b", slug: "b-store", name: "B 店", lifecycleStatus: "draft" };
    const listed = [
      { id: "rel-2", version: 2, createdAt: NOW },
      { id: "rel-1", version: 1, createdAt: NOW },
    ];
    const state = applyServerSite(
      base,
      { site: record, draft: structuredClone(siteB.draft), siteRevision: SERVER_REVISION, releases: listed } as never,
      NOW,
      cloudSiteViewKey(s),
    );
    expect(state.releases.filter((r) => r.siteId === "site-b")).toHaveLength(0);
    m(fetchSiteDetail).mockResolvedValue({ site: record, draft: H1, siteRevision: SERVER_REVISION, releases: listed });
    m(restoreSiteReleaseOnServer).mockResolvedValue({
      siteRevision: SERVER_REVISION + 1,
      release: { id: "rel-3", version: 3, createdAt: NOW },
      draft: H1,
    });
    const onRestoreRelease = vi.fn(() => ({ ok: true as const, version: 3, trimmedTotal: 0, nearQuota: false }));
    const h = mount(Builder, builderProps(state, "site-b", s, { onRestoreRelease }));
    const html = h.html();
    expect(html).toContain('data-testid="release-row-2"');
    expect(html).toContain('data-testid="release-row-1"');
    expect(html).not.toContain("查看快照");
    expect(html).not.toContain('data-testid="release-readonly-preview"');
    click(buttonIn(h, "恢复版本 #1"));
    h.flush();
    const confirm = find(h, (el) => typeof el.props.onConfirm === "function" && "target" in el.props, "restore confirm");
    const target = confirm.props.target as { version: number; site?: unknown; products?: unknown };
    expect(target.version).toBe(1);
    expect(target.site).toBeUndefined();
    expect(target.products).toBeUndefined();
    (confirm.props.onConfirm as () => void)();
    await h.settle();
    expect(m(restoreSiteReleaseOnServer).mock.lastCall?.[2]).toBe("rel-1");
    expect(onRestoreRelease).toHaveBeenCalledWith("rel-1", { id: "rel-3", version: 3, createdAt: NOW, draft: H1 }, 1);
  });
});

// ===== Role 1 r3 Item 2: hydration stages site views; only an accepted answer publishes =====

describe("Role 1 r3 Item 2: a discarded hydration never publishes or evicts cloud site views", () => {
  const record = { id: "site-b", slug: "b-store", name: "B 店", lifecycleStatus: "draft" };
  const listing = { sites: [{ id: "site-b", name: "B 店", slug: "b-store" }], nextCursor: null };
  const rows = (versions: number[]) => versions.map((v) => ({ id: `rel-${v}`, version: v, createdAt: NOW }));
  const answerFor = (state: StudioState, siteRevision: number, versions: number[] | null) =>
    ({
      site: record,
      draft: structuredClone((state.sites ?? []).find((e) => e.id === "site-b")?.draft),
      siteRevision,
      ...(versions ? { releases: rows(versions) } : {}),
    }) as never;
  const versionsOf = (s: CloudSession) =>
    cloudSiteView(cloudSiteViewKey(s), "site-b")
      ?.releases?.map((r) => r.version)
      .sort((x, y) => y - x);
  const revisionB = (state: StudioState) => findSiteMetadata(state, "site-b")?.siteRevision;
  const tick = () => new Promise<void>((done) => setTimeout(done, 0));
  function deferred() {
    let resolve: (value: unknown) => void = () => undefined;
    const promise = new Promise<unknown>((ok) => {
      resolve = ok;
    });
    return { promise, resolve };
  }
  // Role 1 r4 Item 2: drives the production App runner (runAppCloudHydration) on a shared gate.
  function appShell(initial: StudioState, signedIn: CloudSession, gate = createCloudHydrationGate()) {
    let studio = initial;
    let current: CloudSession | null = signedIn;
    return {
      studio: () => studio,
      switchTo: (next: CloudSession | null) => {
        current = next;
      },
      hydrate: (started: CloudSession) =>
        runAppCloudHydration({
          gate,
          started,
          read: () => studio,
          now: NOW,
          currentSession: () => current,
          accept: (next) => {
            studio = next;
          },
        }),
    };
  }
  async function primeOverlap() {
    const c = await import("./cloudClient");
    m(c.listSitesOnServer).mockResolvedValueOnce(listing).mockResolvedValueOnce(listing);
    const a = deferred();
    const b = deferred();
    m(fetchSiteDetail)
      .mockImplementationOnce(() => a.promise)
      .mockImplementationOnce(() => b.promise);
    return { a, b };
  }
  beforeEach(() => clearCloudSiteViews());

  it.each([false, true])("folds sites onto concurrent edits when the source GET fails=%s", async (failed) => {
    const s = cloud("owner");
    const base = fixture();
    let studio = base;
    const c = await import("./cloudClient");
    m(c.listSitesOnServer).mockResolvedValueOnce(listing);
    m(fetchSiteDetail).mockResolvedValueOnce(answerFor(base, 7, [2, 1]));
    const status = vi.fn();
    const workflows = base.workflows.map((flow) => ({ ...flow, enabled: !flow.enabled }));
    const source = { schemaVersion: 1 as const, revision: 3, sites: [] };
    const accepted = await runAppCloudHydration({
      gate: createCloudHydrationGate(), started: s, now: NOW,
      read: () => studio, currentSession: () => s, onSourceLoad: status,
      extend: async (snapshot) => {
        studio = { ...studio, workflows };
        if (failed) throw new Error("source unavailable");
        return { ...snapshot, listingSource: source };
      },
      accept: (next) => { studio = next; },
    });
    expect(accepted).toBe(true);
    expect(studio.workflows).toEqual(workflows);
    expect(revisionB(studio)).toBe(7);
    expect(studio.listingSource).toEqual(failed ? base.listingSource : source);
    expect(status).toHaveBeenCalledWith(failed ? "failed" : "ready");
  });

  it("hydrateCloudSites writes no view until publishViews; an answer without releases keeps the published rows", async () => {
    const s = cloud("owner");
    const base = fixture();
    const c = await import("./cloudClient");
    m(c.listSitesOnServer).mockResolvedValueOnce(listing).mockResolvedValueOnce(listing);
    m(fetchSiteDetail)
      .mockResolvedValueOnce(answerFor(base, 2, [2, 1]))
      .mockResolvedValueOnce(answerFor(base, 3, null));
    const first = await hydrateCloudSites(s, base, NOW);
    expect(cloudSiteView(cloudSiteViewKey(s), "site-b")).toBeUndefined();
    first.publishViews();
    expect(versionsOf(s)).toEqual([2, 1]);
    const second = await hydrateCloudSites(s, first.state, NOW);
    expect(revisionB(second.state)).toBe(3);
    expect(cloudSiteView(cloudSiteViewKey(s), "site-b")?.releaseCount).toBe(2);
    second.publishViews();
    expect(versionsOf(s)).toEqual([2, 1]);
    expect(cloudSiteView(cloudSiteViewKey(s), "site-b")?.releaseCount).toBeNull();
  });

  it("same session: request A (rev 1, [r1]) resolving after accepted B (rev 2, [r2, r1]) is discarded; views stay [2, 1], revision 2", async () => {
    const s = cloud("owner");
    const base = fixture();
    const { a, b } = await primeOverlap();
    const shell = appShell(base, s);
    const requestA = shell.hydrate(s);
    await tick();
    const requestB = shell.hydrate(s);
    await tick();
    b.resolve(answerFor(base, 2, [2, 1]));
    expect(await requestB).toBe(true);
    expect(versionsOf(s)).toEqual([2, 1]);
    expect(revisionB(shell.studio())).toBe(2);
    a.resolve(answerFor(base, 1, [1]));
    expect(await requestA).toBe(false);
    expect(versionsOf(s)).toEqual([2, 1]);
    expect(revisionB(shell.studio())).toBe(2);
  });

  it("session switch: session 1's late hydration neither writes its view nor evicts session 2's accepted rows", async () => {
    const s1 = cloud("owner");
    const s2: CloudSession = {
      ...cloud("owner"),
      token: "t2",
      user: { ...s1.user, id: "u2" } as CloudSession["user"],
    };
    const base = fixture();
    const { a, b } = await primeOverlap();
    const shell = appShell(base, s1);
    const requestA = shell.hydrate(s1);
    await tick();
    shell.switchTo(s2);
    const requestB = shell.hydrate(s2);
    await tick();
    b.resolve(answerFor(base, 2, [2, 1]));
    expect(await requestB).toBe(true);
    a.resolve(answerFor(base, 1, [1]));
    expect(await requestA).toBe(false);
    expect(versionsOf(s2)).toEqual([2, 1]);
    expect(cloudSiteView(cloudSiteViewKey(s1), "site-b")).toBeUndefined();
    expect(revisionB(shell.studio())).toBe(2);
  });

  it("sign-out: a hydration resolving after sign-out publishes no view and commits nothing", async () => {
    const s = cloud("owner");
    const base = fixture();
    const c = await import("./cloudClient");
    m(c.listSitesOnServer).mockResolvedValueOnce(listing);
    const a = deferred();
    m(fetchSiteDetail).mockImplementationOnce(() => a.promise);
    const shell = appShell(base, s);
    const requestA = shell.hydrate(s);
    await tick();
    shell.switchTo(null);
    a.resolve(answerFor(base, 1, [1]));
    expect(await requestA).toBe(false);
    expect(cloudSiteView(cloudSiteViewKey(s), "site-b")).toBeUndefined();
    expect(shell.studio()).toBe(base);
  });
});

describe("DEF-COPY-02: default site upload copy uses 默认站点 and preserves protocol DEFAULT_SITE_ID", () => {
  it("confirm, success toast, and 409 conflict banner show 默认站点 without site-default while keeping protocol params", async () => {
    const c = await import("./cloudClient");
    const s = cloud("owner");
    const onToast = vi.fn();
    const confirmSpy = vi.fn((_message?: string) => true);
    vi.stubGlobal("window", { confirm: confirmSpy });
    try {
      m(fetchSiteDetail).mockResolvedValue({
        site: { id: "site-default", name: "默认站点", slug: "default" },
        draft: structuredClone(fixture().site),
        siteRevision: 7,
        releases: [],
      });
      m(c.migrateLocalBackupToServer).mockResolvedValueOnce({
        revision: 8,
        siteRevision: 8,
      });

      const h = await mountWorkbench(s, { onToast });
      click(buttonIn(h, "将当前本地数据迁入服务端"));
      await h.settle();

      expect(m(fetchSiteDetail)).toHaveBeenCalledWith(s, "site-default");
      expect(confirmSpy).toHaveBeenCalledTimes(1);
      const confirmMsg = confirmSpy.mock.calls[0]?.[0] ?? "";
      expect(confirmMsg).toContain("默认站点");
      expect(confirmMsg).toContain("r7");
      expect(confirmMsg).not.toContain("site-default");

      expect(m(c.migrateLocalBackupToServer)).toHaveBeenCalledWith(
        s,
        expect.anything(),
        undefined,
        undefined,
        { destinationSiteId: "site-default", expectedRevision: 7, confirmed: true },
      );

      const toastMsg = String(onToast.mock.calls[onToast.mock.calls.length - 1]?.[0] ?? "");
      expect(toastMsg).toContain("默认站点");
      expect(toastMsg).toContain("r8");
      expect(toastMsg).not.toContain("site-default");

      m(c.migrateLocalBackupToServer).mockRejectedValueOnce(apiError(409, "VERSION_CONFLICT"));
      click(buttonIn(h, "将当前本地数据迁入服务端"));
      await h.settle();

      const banner = find(h, (el) => el.props["data-testid"] === "cloud-error-banner", "error banner");
      const conflictMsg = textOf(banner.props.children);
      expect(conflictMsg).toContain("默认站点");
      expect(conflictMsg).not.toContain("site-default");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

const COPY: Record<number, string> = {
  "12": "Generating locally with <cliName> (<completedCount> of <totalCount> completed). Each item runs as an independent local request.",
  "15": "Batch finished: <completedCount> of <totalCount> local preview items are ready for review. Your one-shot model and reasoning-effort selection has been cleared.",
  "16": "Batch halted because item \"<itemLabel>\" failed. Remaining <remainingCount> unstarted items were not started, <completedCount> completed local preview items were preserved, no automatic retries will run, and your one-shot model and reasoning-effort selection was cleared.",
  "17": "Batch halted after cancellation. Remaining <remainingCount> unstarted items were not started, <completedCount> completed local preview items were preserved, no automatic retries will run, and your one-shot model and reasoning-effort selection was cleared.",
  "18": "Batch halted after the local worker connection dropped or returned an unparseable reply. Remaining <remainingCount> unstarted items were not started, <completedCount> completed local preview items were preserved, no automatic retries will run, and your one-shot model and reasoning-effort selection was cleared.",
  "19": "Local draft preview",
  "20": "Local preview (unsaved)",
  "21": "Rationale (read-only)",
  "22": "Editable preview text",
  "23": "Apply to local draft",
  "24": "Discard preview",
  "25": "This preview stays in your browser until you apply it to your local draft. Changes are persisted only when you use the normal workspace save action; no separate suggestion record is created on the server.",
  "26": "Applied to your local draft. Use the normal workspace save action to persist this change.",
  "30": "The selected reasoning effort is not allowed for <cliName> with this model selection. Choose an enabled option or leave reasoning effort unset to use the CLI default.",
  "51": "Generation was cancelled and termination was requested for the local <cliName> process. Because the request was already dispatched, delivery, execution, and usage outcome may be uncertain. No automatic retry will run; submit again manually if needed.",
  "53": "Local generation with <cliName> timed out and the local process was stopped. Because the request was already dispatched, delivery, execution, and usage outcome may be uncertain. No automatic retry will run; submit again manually if needed.",
  "54": "The local CLI worker connection was lost or returned an unparseable reply after dispatch. Delivery, execution, process state, and usage outcome for <cliName> are uncertain. No automatic retry or cloud fallback will run; check local worker status before trying again manually.",
  "56": "The selected CLI is not supported by the local worker bridge. Choose one of the covered CLIs and try again.",
  "61": "Generation failed because <cliName> returned output that could not be parsed as valid JSON. Raw CLI output is not displayed; no draft was changed.",
  "62": "Generation failed because <cliName> returned output that did not match the required copy schema. Raw CLI output is not displayed; no draft was changed.",
  "63": "Generation failed because <cliName> returned copy exceeding the <maxChars>-character limit. Raw CLI output is not displayed; no draft was changed.",
  "64": "Generation failed because the output from <cliName> exceeded the local worker output size limit and the process was stopped. Raw CLI output is not displayed.",
  "65": "Generation failed because the local <cliName> process exited with an error. Raw CLI output is not displayed; try again manually.",
  "66": "<cliName> is not authenticated on this workstation. Sign in to <cliName> locally, then submit again manually.",
  "67": "<cliName> is not installed or is unavailable on this workstation. Install the CLI locally or ensure the local worker is running; BusinessHub Studio does not fall back to a cloud server.",
  "462": "Model \"<modelId>\" is not on the reviewed static model list for <cliName>. Choose an allowed model from the list, or leave the model unset to use <cliName>'s default model."
};

describe("S11-F5 controller-owned local generation", () => {
  type Props = Parameters<typeof CliForm>[0];
  const formProps = (root: unknown) =>
    find(root, el => el.type === CliForm, "CLI form").props as Props;
  const results = (root: unknown) => nodes(root).filter(el => el.type === CliPreview);
  const banners = (root: unknown) => nodes(root).filter(el => el.type === "p").map(el => textOf(el.props.children));
  const success = (requestId: string): Generated => ({
    ok: true, op: "invoke", cli: "codex", requestId, modelResolution: "cli_default", requestedModel: null,
    suggestion: { content: "initial", rationale: "reason" }, outputSource: "native_structured",
  });

  async function setup() {
    m(getAiModels).mockResolvedValue({ mode: "cli" });
    let state = fixture();
    state.products = state.products.slice(0, 2).map(p => ({ ...p, description: "", seoTitle: "" }));
    const h = await mountWorkbench(cloud("owner"), {
      localState: state,
      onLocalDraft(update) { state = update(state); return true; },
    });
    const props = formProps(h);
    expect(props.snapshot).toBe(props.controller.getSnapshot());
    expect(props.snapshot.mode).toBe("cli");
    const form = mount(CliForm, { ...props });
    const bridge = find(form, el => el.type === CliQuotaDashboard, "dashboard").props.bridge as ReturnType<typeof createBridge>;
    const selection = find(form, el => el.type === GenerationModelField, "model").props.cliSelection as CliSelection;
    const invoke = vi.spyOn(bridge, "invoke").mockImplementation(async r => success(r.requestId));
    return { h, form, bridge, invoke, selection, state: () => state };
  }

  it.each(["a1", "legacy", "probing", "failed", "forbidden"] as const)("hides CLI in %s and tears down on exit", async mode => {
    const { form, bridge, invoke, h } = await setup();
    expect(nodes(h).some(el => el.type === "label" && el.props.children?.toString().includes("Local CLI"))).toBe(false);
    const disconnect = vi.spyOn(bridge, "disconnect");
    click(buttonIn(form, "\u751f\u6210\u6587\u6848\u5efa\u8bae"));
    form.props.snapshot = { ...form.props.snapshot, mode };
    form.rerender();
    expect(form.tree).toBeNull();
    expect(invoke.mock.calls[0][2]?.aborted).toBe(true);
    expect(disconnect).toHaveBeenCalledOnce();
    await form.settle();
    expect(results(form)).toHaveLength(0);
  });

  it.each(["token change", "unmount"])("aborts the active generation on %s", async reason => {
    const { form, invoke } = await setup();
    click(buttonIn(form, "\u751f\u6210\u6587\u6848\u5efa\u8bae"));
    const signal = invoke.mock.calls[0][2];
    expect(signal?.aborted).toBe(false);
    if (reason === "unmount") form.unmount();
    else {
      form.props.session = { ...form.props.session, token: "replacement" };
      form.rerender();
    }
    expect(signal?.aborted).toBe(true);
  });

  it("leaves CLI on a cloud reread without leaking CLI selector state", async () => {
    const { h } = await setup();
    const { controller } = formProps(h);
    m(getAiModels).mockResolvedValue({ provider: "openai", region: "global", eligibleModels: [],
      effectiveDefault: null, rememberedModel: null, rememberedUnavailable: false, defaultUnavailable: false });
    controller.reload();
    expect(controller.getSnapshot().mode).toBe("probing");
    await h.settle();
    expect(controller.getSnapshot().mode).toBe("a1");
    expect(nodes(h).some(el => el.type === CliForm)).toBe(false);
  });

  it("applies edited product and site text locally and discards without mutation", async () => {
    const { h, form, state } = await setup();
    const initial = state();
    click(buttonIn(form, "\u751f\u6210\u6587\u6848\u5efa\u8bae"));
    await form.settle();
    const card = () => mount(CliPreview, results(form)[0].props as Parameters<typeof CliPreview>[0]);
    const first = card();
    expect(textOf(find(form, el => el.type === "h3", "heading").props.children)).toBe(COPY[19]);
    for (const i of [20, 21, 22, 23, 24, 25]) expect(textOf(first.tree)).toContain(COPY[i]);
    click(buttonIn(first, COPY[24]));
    form.flush();
    expect(results(form)).toHaveLength(0);
    expect(state()).toBe(initial);
    click(buttonIn(form, "\u751f\u6210\u6587\u6848\u5efa\u8bae"));
    await form.settle();
    const second = card();
    change(find(second, el => el.type === "textarea", "text"), "edited");
    second.flush();
    click(buttonIn(second, COPY[23]));
    form.flush();
    expect(textOf(card().tree)).toContain(COPY[26]);
    expect(state().products[0].description).toBe("edited");
    for (const id of ["site-default", "site-b"]) {
      aimAt(h, id);
      const props = formProps(h);
      const target = props.items[0].target;
      if (target.kind !== "site") throw Error("expected site");
      expect(props.apply(target, id)).toBe(true);
      expect(state().site[target.field]).toBe("site-default");
      if (id === "site-b") expect(state().sites?.find(s => s.id === id)?.draft[target.field]).toBe(id);
    }
    expect(generateSuggestion).not.toHaveBeenCalled();
    expect(batchGenerateSuggestions).not.toHaveBeenCalled();
    expect(h.props.onApplyServerState).not.toHaveBeenCalled();
  });

  it("Catalog writes only the matching form fields and keeps archived controls visible", async () => {
    vi.stubGlobal("document", { activeElement: null });
    class Field { value = ""; }
    for (const name of ["HTMLElement", "HTMLInputElement", "HTMLTextAreaElement"]) vi.stubGlobal(name, Field);
    m(getAiModels).mockResolvedValue({ mode: "cli" });
    const state = fixture();
    const h = mount(Catalog, { state, cloudSession: cloud("owner"), onAdd: vi.fn(), onEdit: vi.fn(),
      onApprove: vi.fn(), onImportBatch: vi.fn(), onApply: vi.fn() });
    await h.settle();
    click(byLabel(h, "\u7f16\u8f91 " + state.products[0].name));
    await h.settle();
    const form = find(h, el => el.type === "form" && "ref" in el && !!el.ref, "product form");
    const fields = { description: new Field(), seoTitle: new Field() };
    if (!("ref" in form)) throw Error("missing form ref");
    (form.ref as { current: unknown }).current = { elements: { namedItem: (k: keyof typeof fields) => fields[k] } };
    const props = formProps(h);
    for (const { target } of props.items) expect(props.apply(target, target.field)).toBe(true);
    expect(fields).toMatchObject({ description: { value: "description" }, seoTitle: { value: "seoTitle" } });
    expect(props.apply({ kind: "product", productId: "other", field: "description" }, "bad")).toBe(false);
    expect(h.props.onEdit).not.toHaveBeenCalled();
    expect(generateSuggestion).not.toHaveBeenCalled();
    state.products[0].status = "archived";
    h.rerender();
    expect(nodes(h).some(el => el.type === CliForm)).toBe(false);
    expect(nodes(h).some(el => el.props.className === "inline-ai-actions")).toBe(true);
  });

  const cases: [number, number, BridgeError["error"] | null][] = [
    [15, 0, null], [16, 65, { code: "CLI_PROCESS_ERROR" }], [16, 53, { code: "CLI_TIMEOUT" }],
    [17, 51, { code: "CLI_CANCELLED" }], [18, 54, { code: "BRIDGE_UNAVAILABLE", delivery: "unknown" }],
  ];
  it.each(cases)("batch row %i with detail %i preserves completed previews", async (row, detail, error) => {
    const { form, invoke, selection, state } = await setup();
    const name = selection.getSnapshot().entry.displayName;
    selection.selectModel("reviewed");
    selection.selectEffort("low");
    invoke.mockResolvedValueOnce(success("one"));
    if (error) invoke.mockResolvedValueOnce({ ok: false, error });
    click(buttonIn(form, "\u4e00\u952e\u6279\u91cf"));
    form.flush();
    const fill = (i: number) => COPY[i].replace("<cliName>", name).replace("<totalCount>", "4")
      .replace("<completedCount>", i === 12 ? "0" : error ? "1" : "4")
      .replace("<remainingCount>", "2").replace("<itemLabel>", state().products[0].name);
    expect(banners(form)).toContain(fill(12));
    await form.settle();
    expect(banners(form)).toContain(fill(row));
    if (detail) expect(banners(form)).toContain(fill(detail));
    expect(invoke).toHaveBeenCalledTimes(error ? 2 : 4);
    expect(results(form)).toHaveLength(error ? 1 : 4);
    expect(selection.getSnapshot()).toMatchObject({ model: undefined, reasoningEffort: undefined });
    if (!error) {
      for (const [index, el] of results(form).entries()) {
        const p = el.props as Parameters<typeof CliPreview>[0];
        expect(p.apply(p.preview.item.target, String(index))).toBe(true);
      }
      expect(state().products).toMatchObject([{ description: "0", seoTitle: "1" }, { description: "2", seoTitle: "3" }]);
      expect(batchGenerateSuggestions).not.toHaveBeenCalled();
      expect(generateSuggestion).not.toHaveBeenCalled();
    }
  });

  it.each(["unlisted", "catalog drift"])("keeps the bounded model ID after %s rejection and reset", async reason => {
    const { form, invoke, selection } = await setup();
    const entry = { ...selection.getSnapshot().entry, nativeInvokeSupported: true, models: ["reviewed"] };
    const selectCli = selection.selectCli;
    vi.spyOn(selection, "selectCli").mockImplementationOnce(() => selectCli(entry));
    change(find(form, el => el.props["aria-label"] === "CLI", "CLI"), entry.cli);
    form.flush();
    const unlisted = reason === "unlisted";
    selection.selectModel(unlisted ? "  bad\n\u0000id\u007f" + "x".repeat(150) : "reviewed");
    invoke.mockResolvedValueOnce({ ok: false, error: { code: "LLM_MODEL_NOT_ALLOWED" } });
    click(buttonIn(form, "\u751f\u6210\u6587\u6848\u5efa\u8bae"));
    await form.settle();
    expect(invoke).toHaveBeenCalledTimes(unlisted ? 0 : 1);
    expect(selection.getSnapshot().model).toBeUndefined();
    expect(banners(form)).toContain(COPY[462].replaceAll("<cliName>", entry.displayName)
      .replace("<modelId>", unlisted ? "badid" + "x".repeat(123) : "reviewed"));
  });

  const failures: [number, BridgeError["error"]][] = [
    [56, { code: "CLI_UNSUPPORTED" }],
    [61, { code: "CLI_OUTPUT_SCHEMA_INVALID", failedCheck: "json_parse" }],
    [62, { code: "CLI_OUTPUT_SCHEMA_INVALID", failedCheck: "output_schema" }],
    [63, { code: "CLI_OUTPUT_SCHEMA_INVALID", failedCheck: "max_length" }],
    [64, { code: "CLI_OUTPUT_TOO_LARGE" }], [65, { code: "CLI_PROCESS_ERROR" }],
    [66, { code: "CLI_NOT_AUTHENTICATED" }], [67, { code: "CLI_NOT_INSTALLED" }],
    [30, { code: "CLI_REASONING_EFFORT_NOT_ALLOWED" }], [462, { code: "LLM_MODEL_NOT_ALLOWED" }],
  ];
  it.each(failures)("renders refusal row %i without raw diagnostics", (i, error) => {
    const failure = { ok: false, error, stderr: "private", stdout: "private" } as const;
    expect(failureMessage(failure, "Example", 75, "approved")).toBe(COPY[i].replaceAll("<cliName>", "Example")
      .replace("<maxChars>", "75").replace("<modelId>", "approved"));
  });
});
