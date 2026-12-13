import { formatSiteError } from "../p14ErrorCopy";
import {
  CloudApiError,
  type CloudSession,
  type Role,
  type SiteDetailResponse,
  type SiteRoleGrant,
} from "./cloudClient";

/**
 * U-02 client rules for POST /api/v1/tenants/:tenantId/memberships.
 * Server contract (Backend Lead, final):
 * - new email + no password      -> 422 MEMBER_PASSWORD_REQUIRED, nothing created
 * - empty / <8 / all-whitespace  -> 422 VALIDATION_FAILED
 * - existing email               -> 200, membership updated, password never reset
 *   (there is no `passwordIgnored` flag; the UI must not depend on one)
 */
export const MEMBER_PASSWORD_MIN_LENGTH = 8;

export const MEMBER_PASSWORD_TOO_SHORT = `初始密码至少 ${MEMBER_PASSWORD_MIN_LENGTH} 位`;

/** Specific prompt for MEMBER_PASSWORD_REQUIRED ("a new member needs a password"). */
export const MEMBER_PASSWORD_REQUIRED_PROMPT =
  "新成员需要设置初始密码（至少 8 位）";

export type MemberUpsertInput = {
  email: string;
  role: Role;
  password?: string;
};

export type MemberFormResult =
  | { ok: true; input: MemberUpsertInput }
  | { ok: false; field: "email" | "password"; error: string };

/**
 * Builds the add/adjust-member request from raw form values.
 * A password that is empty after trim counts as "left out" and is dropped from
 * the request. A non-blank value is sent exactly as typed (never trimmed: that
 * would change the credential) and must be at least 8 characters.
 */
export function buildMemberUpsertInput(form: {
  email: string;
  role: Role;
  password: string;
}): MemberFormResult {
  const email = form.email.trim();
  if (!email) {
    return { ok: false, field: "email", error: "请填写成员邮箱" };
  }
  if (form.password.trim().length === 0) {
    return { ok: true, input: { email, role: form.role } };
  }
  if (form.password.length < MEMBER_PASSWORD_MIN_LENGTH) {
    return { ok: false, field: "password", error: MEMBER_PASSWORD_TOO_SHORT };
  }
  return {
    ok: true,
    input: { email, role: form.role, password: form.password },
  };
}

/**
 * Maps a failed membership save to an inline password-field error, or null
 * when the error is not about the password (caller shows the generic banner).
 */
export function memberPasswordErrorFromApi(err: unknown): string | null {
  if (err instanceof CloudApiError && err.code === "MEMBER_PASSWORD_REQUIRED") {
    return MEMBER_PASSWORD_REQUIRED_PROMPT;
  }
  return null;
}

// ---------------------------------------------------------------------------
// M2-S8 (A1 L154): per-site role grants. Server contract @ 3925280d:
// - GET    /tenants/:t/sites/:s/members            -> { members: [{ userId, role }], revision }
// - GET    /tenants/:t/sites/:s/members/:u/role    -> { binding: { userId, role } | null, revision }
// - PUT    .../members/:u/role { role, expectedRevision? } (+ optional If-Match "N")
// - DELETE .../members/:u/role  revision only via If-Match "N" (no JSON body is read)
//   -> { binding: { userId, role } | null, revision }
// All need tenant:manage (403 PERMISSION_DENIED); 404 SITE_NOT_FOUND / MEMBER_NOT_FOUND;
// 422 VALIDATION_FAILED for owner/admin targets or roles; 409 VERSION_CONFLICT;
// 400 MISSING_REVISION / INVALID_REVISION. Copy: m2-ui-copy-spec.md §1.6, §3.6, §4.
// ---------------------------------------------------------------------------

export const SITE_DEFAULT_ID = "site-default";

export const ASSIGNABLE_SITE_ROLES = [
  "viewer",
  "reviewer",
  "merchandiser",
  "editor",
  "operator",
] as const;
export type AssignableSiteRole = (typeof ASSIGNABLE_SITE_ROLES)[number];

/** Anti-lockout: never assigned or restricted through a per-site grant. */
export const PROTECTED_MANAGER_ROLES = ["owner", "admin"] as const;

/** §1.6 role labels. */
export const SITE_ROLE_LABELS: Readonly<Record<AssignableSiteRole, string>> = {
  viewer: "只读访客",
  reviewer: "审核员",
  merchandiser: "商品运营",
  editor: "编辑员",
  operator: "站点运营",
};

/** The 6 non-administrative site permissions (OQ-6 = B). */
export const SITE_PERMISSIONS = [
  "workspace:read",
  "site:write",
  "site:list_manage",
  "release:publish",
  "ai:generate",
  "ai:accept",
] as const;
export type SitePermission = (typeof SITE_PERMISSIONS)[number];

/** §1.6 permission labels. */
export const SITE_PERMISSION_LABELS: Readonly<Record<SitePermission, string>> = {
  "workspace:read": "查看站点",
  "site:write": "编辑站点",
  "site:list_manage": "管理收录状态",
  "release:publish": "发布站点版本",
  "ai:generate": "生成站点 AI 内容",
  "ai:accept": "采纳/撤销站点 AI 建议",
};

/** §2b site capability matrix with Q1 = A (mirrors server siteProjection). */
export const SITE_ROLE_PERMISSIONS: Readonly<
  Record<AssignableSiteRole, readonly SitePermission[]>
> = {
  viewer: ["workspace:read"],
  reviewer: ["workspace:read"],
  merchandiser: ["workspace:read"],
  editor: ["workspace:read", "site:write", "ai:generate", "ai:accept"],
  operator: [
    "workspace:read",
    "site:write",
    "site:list_manage",
    "release:publish",
    "ai:generate",
  ],
};

/** §3.6 anti-lockout note, shown when an owner/admin would be assigned or restricted. */
export const SITE_ROLE_ANTI_LOCKOUT_COPY =
  "租户所有者与管理员受防锁定保护，不可通过单站权限受限或降级；停用成员将立即失去全部站点访问权限。";

export function isAssignableSiteRole(role: unknown): role is AssignableSiteRole {
  return (
    typeof role === "string" &&
    (ASSIGNABLE_SITE_ROLES as readonly string[]).includes(role)
  );
}

export function isProtectedManagerRole(role: unknown): role is "owner" | "admin" {
  return role === "owner" || role === "admin";
}

type SessionAccess = Pick<CloudSession, "role" | "permissions" | "siteRoles">;

/**
 * Effective permissions for one site. Owner/admin keep their full tenant set
 * everywhere. Otherwise the site's own entry decides (an explicit binding
 * replaces the tenant projection, never unions with it); a site missing from
 * `siteRoles` is hidden. Older servers without `siteRoles` project the tenant
 * role onto `site-default` only (OQ-5 = B).
 */
export function resolveSitePermissions(
  session: SessionAccess,
  siteId: string,
): string[] {
  if (isProtectedManagerRole(session.role)) return [...session.permissions];
  if (!session.siteRoles) {
    return siteId === SITE_DEFAULT_ID && isAssignableSiteRole(session.role)
      ? [...SITE_ROLE_PERMISSIONS[session.role]]
      : [];
  }
  const entry = session.siteRoles.find((grant) => grant.siteId === siteId);
  if (!entry) return [];
  if (isAssignableSiteRole(entry.role)) return [...SITE_ROLE_PERMISSIONS[entry.role]];
  // Unknown or missing role: keep only the scoped site permissions the server sent.
  return entry.permissions.filter((p) =>
    (SITE_PERMISSIONS as readonly string[]).includes(p),
  );
}

export type SiteCapabilities = {
  permissions: string[];
  canReadSite: boolean;
  canEditSite: boolean;
  canManageListing: boolean;
  canPublishRelease: boolean;
  canRestoreRelease: boolean;
  canGenerateSiteAi: boolean;
  canAcceptOrRevokeSiteAi: boolean;
  /** tenant:manage: create/archive/restore sites, role grants, listing source. */
  canManageTenant: boolean;
};

/**
 * UI control gates for one site. An archived site is read-only (A1 L113): the
 * S5b server rejects draft writes, delist/relist, release publish/restore and
 * AI generate/accept on it, so those gates close too. Lifecycle restore stays
 * with tenant:manage (`canManageTenant`).
 */
export function resolveSiteCapabilities(
  session: SessionAccess,
  siteId: string,
  detail?: Pick<SiteDetailResponse, "site">,
): SiteCapabilities {
  const permissions = resolveSitePermissions(session, siteId);
  const has = (p: string) => permissions.includes(p);
  const canReadSite = has("workspace:read");
  const archived = detail?.site.lifecycleStatus === "archived";
  const write = canReadSite && has("site:write");
  const live = canReadSite && !archived;
  return {
    permissions,
    canReadSite,
    canEditSite: write && !archived,
    canManageListing: live && has("site:list_manage"),
    canPublishRelease: live && has("release:publish"),
    canRestoreRelease: write && !archived && has("release:rollback"),
    canGenerateSiteAi: write && !archived && has("ai:generate"),
    canAcceptOrRevokeSiteAi: write && !archived && has("ai:accept"),
    canManageTenant: session.permissions.includes("tenant:manage"),
  };
}

export type ActiveSiteResolution = {
  /** True when the selected site is no longer visible to this account. */
  revoked: boolean;
  /** The site to show next: the selection, else site-default, else the first visible, else null. */
  activeSiteId: string | null;
};

/**
 * After a refreshed `siteRoles` (or a 404 SITE_NOT_FOUND on the selected
 * site), decides whether the selection was revoked and where to fall back.
 * Only IDs from the visible list are ever returned, so hidden IDs never leak.
 */
export function resolveActiveSiteAfterRefresh(
  selectedSiteId: string | null,
  siteRoles: readonly SiteRoleGrant[],
  options: { notFound?: boolean } = {},
): ActiveSiteResolution {
  const visible = siteRoles
    .filter((grant) => grant.permissions.includes("workspace:read"))
    .map((grant) => grant.siteId);
  const stillVisible =
    selectedSiteId !== null && !options.notFound && visible.includes(selectedSiteId);
  if (stillVisible) return { revoked: false, activeSiteId: selectedSiteId };
  // A 404'd site may still sit in stale siteRoles: never fall back to it.
  const candidates =
    options.notFound && selectedSiteId !== null
      ? visible.filter((id) => id !== selectedSiteId)
      : visible;
  const fallback = candidates.includes(SITE_DEFAULT_ID)
    ? SITE_DEFAULT_ID
    : (candidates[0] ?? null);
  return { revoked: selectedSiteId !== null, activeSiteId: fallback };
}

export type SiteMemberBinding = { userId: string; role: Role };

export type SiteMemberBindingsResult =
  | { ok: true; members: SiteMemberBinding[]; revision: number }
  | { ok: false };

const ALL_ROLES: readonly string[] = [...PROTECTED_MANAGER_ROLES, ...ASSIGNABLE_SITE_ROLES];

function parseBinding(raw: unknown): SiteMemberBinding | null {
  if (raw === null || typeof raw !== "object") return null;
  const { userId, role } = raw as { userId?: unknown; role?: unknown };
  if (typeof userId !== "string" || userId.trim() === "") return null;
  if (typeof role !== "string" || !ALL_ROLES.includes(role)) return null;
  return { userId, role: role as Role };
}

function isRevision(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

/** Parses `GET /sites/:siteId/members`; any malformed row fails the whole list. */
export function parseSiteMemberBindingsResponse(raw: unknown): SiteMemberBindingsResult {
  if (raw === null || typeof raw !== "object") return { ok: false };
  const { members, revision } = raw as { members?: unknown; revision?: unknown };
  if (!Array.isArray(members) || !isRevision(revision)) return { ok: false };
  const parsed: SiteMemberBinding[] = [];
  for (const row of members) {
    const binding = parseBinding(row);
    if (!binding) return { ok: false };
    parsed.push(binding);
  }
  return { ok: true, members: parsed, revision };
}

export type SiteRoleBindingResult =
  | { ok: true; binding: SiteMemberBinding | null; revision: number }
  | { ok: false };

/** Parses the GET/PUT/DELETE `.../members/:memberId/role` response. */
export function parseSiteRoleBindingResponse(raw: unknown): SiteRoleBindingResult {
  if (raw === null || typeof raw !== "object") return { ok: false };
  const { binding, revision } = raw as { binding?: unknown; revision?: unknown };
  if (!isRevision(revision)) return { ok: false };
  if (binding === null) return { ok: true, binding: null, revision };
  const parsed = parseBinding(binding);
  return parsed ? { ok: true, binding: parsed, revision } : { ok: false };
}

export type SiteRoleRequest = {
  method: "PUT" | "DELETE";
  /** Path below `/api/v1`, each segment URI-encoded. */
  path: string;
  headers: { "If-Match": string };
  body?: { role: AssignableSiteRole; expectedRevision: number };
};

type SiteRoleInputFailure = {
  ok: false;
  field: "userId" | "role" | "expectedRevision";
  error: string;
};

/**
 * Validated arguments ride alongside `request` so callers can use the existing
 * cloudClient transport (`deleteSiteMemberRoleOnServer(session, siteId, userId,
 * expectedRevision)`) instead of re-implementing fetch.
 */
export type SiteRoleDeleteInputResult =
  | { ok: true; request: SiteRoleRequest; userId: string; expectedRevision: number }
  | SiteRoleInputFailure;

/** As above, for `putSiteMemberRoleOnServer(session, siteId, userId, role, expectedRevision)`. */
export type SiteRoleGrantInputResult =
  | {
      ok: true;
      request: SiteRoleRequest;
      userId: string;
      role: AssignableSiteRole;
      expectedRevision: number;
    }
  | SiteRoleInputFailure;

export type SiteRoleInputResult = SiteRoleGrantInputResult | SiteRoleDeleteInputResult;

type SiteRoleTarget = {
  tenantId: string;
  siteId: string;
  userId: string;
  expectedRevision: number;
  /** The member's tenant role, when known: owner/admin targets are protected. */
  targetTenantRole?: Role;
};

function rolePath(tenantId: string, siteId: string, userId: string): string {
  return `/tenants/${encodeURIComponent(tenantId)}/sites/${encodeURIComponent(
    siteId,
  )}/members/${encodeURIComponent(userId)}/role`;
}

function checkTarget(input: SiteRoleTarget): SiteRoleInputFailure | null {
  if (input.userId.trim() === "") {
    return { ok: false, field: "userId", error: formatSiteError("VALIDATION_FAILED") };
  }
  if (isProtectedManagerRole(input.targetTenantRole)) {
    return { ok: false, field: "userId", error: SITE_ROLE_ANTI_LOCKOUT_COPY };
  }
  if (!isRevision(input.expectedRevision)) {
    return {
      ok: false,
      field: "expectedRevision",
      error: formatSiteError("VALIDATION_FAILED"),
    };
  }
  return null;
}

/** Builds the PUT that grants or changes a member's role on one site (by userId). */
export function buildSiteRoleGrantInput(
  input: SiteRoleTarget & { role: Role | string },
): SiteRoleGrantInputResult {
  if (isProtectedManagerRole(input.role)) {
    return { ok: false, field: "role", error: SITE_ROLE_ANTI_LOCKOUT_COPY };
  }
  const failed = checkTarget(input);
  if (failed) return failed;
  if (!isAssignableSiteRole(input.role)) {
    return { ok: false, field: "role", error: formatSiteError("VALIDATION_FAILED") };
  }
  const userId = input.userId.trim();
  const { role, expectedRevision } = input;
  return {
    ok: true,
    request: {
      method: "PUT",
      path: rolePath(input.tenantId, input.siteId, userId),
      headers: { "If-Match": `"${expectedRevision}"` },
      body: { role, expectedRevision },
    },
    userId,
    role,
    expectedRevision,
  };
}

/** Builds the DELETE that removes a member's binding; the revision travels in If-Match. */
export function buildSiteRoleDeleteInput(input: SiteRoleTarget): SiteRoleDeleteInputResult {
  const failed = checkTarget(input);
  if (failed) return failed;
  const userId = input.userId.trim();
  const { expectedRevision } = input;
  return {
    ok: true,
    request: {
      method: "DELETE",
      path: rolePath(input.tenantId, input.siteId, userId),
      headers: { "If-Match": `"${expectedRevision}"` },
    },
    userId,
    expectedRevision,
  };
}

export type CloudRoleErrorView = {
  message: string;
  /** Offer "refresh" (reload bindings / siteRoles / site detail). */
  canRefresh: boolean;
  /** Offer an explicit "retry" of the same request without refreshing first. */
  canRetry: boolean;
  /** The pending form or edit stays on screen (always true on failure). */
  keepPendingForm: true;
  /** The selected site is no longer visible: run resolveActiveSiteAfterRefresh. */
  siteRevoked: boolean;
};

/** 409s with a known cause: refresh to pick up server state, never blind retry. */
const KNOWN_CONFLICT_CODES: readonly string[] = [
  "VERSION_CONFLICT",
  "REVOKE_CONFLICT",
  "SITE_ALREADY_LISTED",
  "IDEMPOTENCY_KEY_CONFLICT",
];

/** Known 4xx rejections (S5b server): retrying the same request cannot succeed. */
const KNOWN_REJECTION_CODES: readonly string[] = [
  "VALIDATION_FAILED",
  "SITE_NOT_ELIGIBLE_FOR_LISTING",
  "SITE_LIMIT_EXCEEDED",
  "SLUG_DUPLICATE",
];

function errorCode(err: unknown): { code?: string; statusCode?: number } {
  if (err instanceof CloudApiError) return { code: err.code, statusCode: err.statusCode };
  if (typeof err === "string") return { code: err };
  if (err !== null && typeof err === "object") {
    const { code, statusCode } = err as { code?: unknown; statusCode?: unknown };
    return {
      code: typeof code === "string" ? code : undefined,
      statusCode: typeof statusCode === "number" ? statusCode : undefined,
    };
  }
  return {};
}

/**
 * Error copy plus refresh/retry guidance. `grant` = role-grant CRUD
 * (manager-only copy for 403); `site` = site/listing/AI/release actions.
 * Never reads `err.message`.
 */
export function formatCloudRoleError(
  err: unknown,
  action: "grant" | "site",
): CloudRoleErrorView {
  const { code, statusCode } = errorCode(err);
  const message = formatSiteError(err, { managerOnly: action === "grant" });
  const network = code === "NETWORK_UNREACHABLE" || statusCode === 0;
  const conflict = code !== undefined && KNOWN_CONFLICT_CODES.includes(code);
  const notFound = code === "SITE_NOT_FOUND" || code === "MEMBER_NOT_FOUND";
  const known =
    code === "PERMISSION_DENIED" ||
    (code !== undefined && KNOWN_REJECTION_CODES.includes(code)) ||
    conflict ||
    notFound;
  return {
    message,
    canRefresh: network || conflict || notFound || code === "PERMISSION_DENIED",
    canRetry: network || !known,
    keepPendingForm: true,
    siteRevoked: code === "SITE_NOT_FOUND",
  };
}

export type RoleRequestState<T> =
  | { status: "idle" }
  | { status: "pending"; input: T }
  | { status: "failed"; input: T; error: CloudRoleErrorView }
  | { status: "done" };

export type RoleRequestEvent<T> =
  | { type: "submit"; input: T }
  | { type: "fail"; error: CloudRoleErrorView }
  | { type: "succeed" }
  | { type: "retry" }
  | { type: "reset" };

/** Explicit retry keeps the failed input; nothing retries on its own. */
export function nextRoleRequestState<T>(
  state: RoleRequestState<T>,
  event: RoleRequestEvent<T>,
): RoleRequestState<T> {
  switch (event.type) {
    case "submit":
      return state.status === "pending" ? state : { status: "pending", input: event.input };
    case "fail":
      return state.status === "pending"
        ? { status: "failed", input: state.input, error: event.error }
        : state;
    case "succeed":
      return state.status === "pending" ? { status: "done" } : state;
    case "retry":
      return state.status === "failed" && state.error.canRetry
        ? { status: "pending", input: state.input }
        : state;
    case "reset":
      return { status: "idle" };
  }
}
