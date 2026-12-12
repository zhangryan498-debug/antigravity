import { z } from "zod";
import { stateSchema, type Run, type StudioState, DEFAULT_SITE_ID } from "./model";

/**
 * U-13: every server workspace payload is validated here BEFORE it may replace
 * the local workspace. A payload is rejected when
 * - its tenant does not match the tenant of the session that requested it,
 * - its state is not schemaVersion 1 (the only version this client reads), or
 * - it does not pass the same zod StudioState schema used for local storage.
 * On rejection callers keep local state untouched and show the error message.
 */

export const cloudRoleSchema = z.enum([
  "owner",
  "admin",
  "merchandiser",
  "editor",
  "operator",
  "reviewer",
  "viewer",
]);

export const tenantInfoSchema = z.object({
  id: z.string().min(1),
  slug: z.string(),
  name: z.string(),
  dailyBudgetUsdMicros: z.number(),
  aiCircuitOpen: z.boolean(),
});

const revisionSchema = z.number().int().positive();

/** GET /api/v1/tenants/:tenantId/workspace */
export const serverWorkspaceSchema = z.object({
  tenant: tenantInfoSchema,
  tenantId: z.string().min(1),
  role: cloudRoleSchema,
  permissions: z.array(z.string()),
  revision: revisionSchema,
  updatedAt: z.string(),
  state: stateSchema,
});

/**
 * Workspace returned by writes (PUT /workspace, migrate, suggestion accept or
 * revoke, Shopify pull/resolve/retry, scheduler run-now). The server returns
 * the authorized tenantId on every write; it is required and must match the
 * session (and tenant.id, if a tenant object is also present).
 */
export const serverWorkspaceWriteSchema = z.object({
  tenantId: z.string().min(1),
  revision: revisionSchema,
  updatedAt: z.string().optional(),
  state: stateSchema,
  tenant: z.object({ id: z.string() }).passthrough().optional(),
});

export type ServerWorkspace = Omit<
  z.input<typeof serverWorkspaceSchema>,
  "state"
> & { state: StudioState };
export type ServerWorkspaceWrite = {
  tenantId: string;
  revision: number;
  updatedAt?: string;
  state: StudioState;
};

export const WORKSPACE_REJECTED_PREFIX =
  "服务端工作区未通过校验，已保留本地数据";

export type WorkspaceRejectReason = "tenant" | "version" | "schema";

export class WorkspaceRejectedError extends Error {
  readonly code = "WORKSPACE_REJECTED";
  readonly reason: WorkspaceRejectReason;

  constructor(reason: WorkspaceRejectReason, detail: string) {
    super(`${WORKSPACE_REJECTED_PREFIX}：${detail}`);
    this.name = "WorkspaceRejectedError";
    this.reason = reason;
  }
}

export type WorkspaceValidation<T> =
  { ok: true; workspace: T } | { ok: false; error: WorkspaceRejectedError };

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === "object" && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

/** tenantId (top level) is the required claim; tenant.id, when present, must agree. */
function payloadTenantId(
  p: Record<string, unknown>,
): { ok: true; id: unknown } | { ok: false; detail: string } {
  const tenant = asRecord(p.tenant);
  const nested = tenant && "id" in tenant ? tenant.id : undefined;
  const top = "tenantId" in p ? p.tenantId : undefined;
  if (nested !== undefined && top !== undefined && nested !== top) {
    return {
      ok: false,
      detail: `租户标识不一致（tenant.id ${String(nested)}，tenantId ${String(top)}）`,
    };
  }
  return { ok: true, id: top };
}

function check<T>(
  schema: z.ZodTypeAny,
  payload: unknown,
  expectedTenantId: string,
  tenantRequired: boolean,
): WorkspaceValidation<T> {
  const p = asRecord(payload);
  if (!p) {
    return {
      ok: false,
      error: new WorkspaceRejectedError("schema", "响应不是工作区对象"),
    };
  }
  const claim = payloadTenantId(p);
  if (!claim.ok) {
    return { ok: false, error: new WorkspaceRejectedError("tenant", claim.detail) };
  }
  const tenantId = claim.id;
  if (tenantId === undefined && tenantRequired) {
    return {
      ok: false,
      error: new WorkspaceRejectedError("tenant", "响应缺少租户标识"),
    };
  }
  if (tenantId !== undefined && tenantId !== expectedTenantId) {
    return {
      ok: false,
      error: new WorkspaceRejectedError(
        "tenant",
        `租户不匹配（当前会话 ${expectedTenantId}，响应 ${String(tenantId)}）`,
      ),
    };
  }
  const state = asRecord(p.state);
  if (state && "schemaVersion" in state && state.schemaVersion !== 1) {
    return {
      ok: false,
      error: new WorkspaceRejectedError(
        "version",
        `数据版本不受支持（schemaVersion=${String(state.schemaVersion)}，当前为 1）`,
      ),
    };
  }
  const result = schema.safeParse(payload);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue?.path.join(".") || "根节点";
    return {
      ok: false,
      error: new WorkspaceRejectedError(
        "schema",
        `${where} ${issue?.message ?? "结构不合法"}`,
      ),
    };
  }
  // Return the payload as received (not zod's output) so field values stay
  // byte-identical to what the server persisted (P0-A read-back relies on it).
  return { ok: true, workspace: payload as T };
}

export function validateServerWorkspace(
  payload: unknown,
  expectedTenantId: string,
): WorkspaceValidation<ServerWorkspace> {
  return check(serverWorkspaceSchema, payload, expectedTenantId, true);
}

export function validateServerWorkspaceWrite(
  payload: unknown,
  expectedTenantId: string,
): WorkspaceValidation<ServerWorkspaceWrite> {
  return check(serverWorkspaceWriteSchema, payload, expectedTenantId, true);
}

/** Throwing form for the cloud client: callers' catch blocks keep local state. */
export function parseServerWorkspace(
  payload: unknown,
  expectedTenantId: string,
): ServerWorkspace {
  const v = validateServerWorkspace(payload, expectedTenantId);
  if (!v.ok) throw v.error;
  return v.workspace;
}

const LOCAL_MULTI_SITE_KEYS = [
  "listingSource",
  "siteMetadata",
  "sites",
  "restoreBackupsBySite",
] as const;

const SITE_SCOPED_KEY_PREFIXES = ["readiness:site:", "listing:site:"] as const;

/** A site id that names a sibling (anything but the legacy default site). */
function isSiblingSiteId(siteId: unknown): boolean {
  return siteId !== undefined && siteId !== DEFAULT_SITE_ID;
}

/** A task or run tied to a sibling site by link, site id or site-scoped dedupe key. */
function isSiblingScopedRow(row: object): boolean {
  const r = row as { linkedSiteId?: unknown; siteId?: unknown; dedupeKey?: unknown };
  if (isSiblingSiteId(r.linkedSiteId) || isSiblingSiteId(r.siteId)) return true;
  if (typeof r.dedupeKey !== "string") return false;
  const key = r.dedupeKey;
  return SITE_SCOPED_KEY_PREFIXES.some(
    (prefix) => key.startsWith(prefix) && key.slice(prefix.length) !== DEFAULT_SITE_ID,
  );
}

/** A release or restore snapshot that is sibling-scoped or carries local flags. */
function isSiteScopedSnapshot(row: { siteId?: unknown; productFlags?: unknown }): boolean {
  return isSiblingSiteId(row.siteId) || row.productFlags !== undefined;
}

function withoutProductFlags<T extends { productFlags?: unknown }>(row: T): T {
  if (row.productFlags === undefined) return row;
  const copy = { ...row };
  delete copy.productFlags;
  return copy;
}

/**
 * M2-S6b (A1 L44, L93): true when the local state carries anything beyond a
 * pure legacy v1 single site: the four multi-site keys, sibling or flagged
 * release/restore snapshots, or sibling-scoped tasks and runs.
 */
export function hasLocalMultiSiteData(state: StudioState): boolean {
  if (LOCAL_MULTI_SITE_KEYS.some((key) => state[key] !== undefined)) return true;
  if (state.releases.some((release) => isSiteScopedSnapshot(release))) return true;
  if (state.restoreBackup !== undefined && isSiteScopedSnapshot(state.restoreBackup))
    return true;
  const siblingTaskIds = siblingScopedTaskIds(state);
  return (
    siblingTaskIds.size > 0 ||
    state.runs.some(
      (run) =>
        isSiblingScopedRow(run) ||
        (run.taskIds ?? []).some((id) => siblingTaskIds.has(id)),
    )
  );
}

/** Ids of tasks tied to a sibling site; collected before any task is filtered. */
function siblingScopedTaskIds(state: StudioState): Set<string> {
  return new Set(state.tasks.filter((task) => isSiblingScopedRow(task)).map((task) => task.id));
}

/** Readiness counts in a legacy upload cover site-default only (at most 1 site). */
function clampLegacyReadinessCounts(run: Run): Run {
  if (run.workflowId !== "readiness") return run;
  const scanned = run.scannedCount;
  const deduped = run.dedupedCount;
  const clampScanned = scanned !== undefined && scanned > 1;
  const clampDeduped = deduped !== undefined && deduped > 1;
  if (!clampScanned && !clampDeduped) return run;
  return {
    ...run,
    ...(clampScanned ? { scannedCount: 1 } : {}),
    ...(clampDeduped ? { dedupedCount: 1 } : {}),
  };
}

/**
 * M2-S6b Role 1 R2 item 3: a run is owned by a sibling when it says so, or
 * when every task it created was a sibling task. A mixed run keeps only its
 * site-default task ids; readiness counts never carry sibling sites.
 */
function legacyRuns(state: StudioState): Run[] {
  const siblingTaskIds = siblingScopedTaskIds(state);
  const multiSite = (state.sites?.length ?? 0) > 0;
  const kept: Run[] = [];
  for (const run of state.runs) {
    if (isSiblingScopedRow(run)) continue;
    const taskIds = run.taskIds ?? [];
    if (!taskIds.some((id) => siblingTaskIds.has(id))) {
      kept.push(multiSite ? clampLegacyReadinessCounts(run) : run);
      continue;
    }
    const keptTaskIds = taskIds.filter((id) => !siblingTaskIds.has(id));
    if (keptTaskIds.length === 0) continue; // sibling-only run
    kept.push(
      clampLegacyReadinessCounts({ ...run, taskIds: keptTaskIds, createdTasks: keptTaskIds.length }),
    );
  }
  return kept;
}

/**
 * A1 L44: local multi-site data never goes into the legacy cloud PUT /workspace.
 * A pure legacy state is returned as is (same object, same bytes). Otherwise
 * the four local keys, sibling releases/tasks/runs and every snapshot's
 * productFlags are removed; site-default and tenant-shared rows stay.
 */
export function stripLocalMultiSiteFields(state: StudioState): StudioState {
  if (!hasLocalMultiSiteData(state)) return state;
  const legacy: Partial<StudioState> = { ...state };
  for (const key of LOCAL_MULTI_SITE_KEYS) delete legacy[key];
  legacy.releases = state.releases
    .filter((release) => !isSiblingSiteId(release.siteId))
    .map((release) => withoutProductFlags(release));
  legacy.tasks = state.tasks.filter((task) => !isSiblingScopedRow(task));
  legacy.runs = legacyRuns(state);
  if (state.restoreBackup !== undefined) {
    if (isSiblingSiteId(state.restoreBackup.siteId)) delete legacy.restoreBackup;
    else legacy.restoreBackup = withoutProductFlags(state.restoreBackup);
  }
  return legacy as StudioState;
}

export function parseServerWorkspaceWrite(
  payload: unknown,
  expectedTenantId: string,
): ServerWorkspaceWrite {
  const v = validateServerWorkspaceWrite(payload, expectedTenantId);
  if (!v.ok) throw v.error;
  return v.workspace;
}
