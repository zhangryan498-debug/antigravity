import { z } from "zod";
import { stateSchema, type StudioState } from "./model";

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
  role: cloudRoleSchema,
  permissions: z.array(z.string()),
  revision: revisionSchema,
  updatedAt: z.string(),
  state: stateSchema,
});

/**
 * Workspace returned by writes (PUT /workspace, migrate, suggestion accept or
 * revoke, Shopify pull/resolve/retry, scheduler run-now). The server does not
 * include a tenant here today; if it ever does, it must match too.
 */
export const serverWorkspaceWriteSchema = z.object({
  revision: revisionSchema,
  updatedAt: z.string().optional(),
  state: stateSchema,
  tenant: z.object({ id: z.string() }).passthrough().optional(),
  tenantId: z.string().optional(),
});

export type ServerWorkspace = Omit<
  z.input<typeof serverWorkspaceSchema>,
  "state"
> & { state: StudioState };
export type ServerWorkspaceWrite = {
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

function payloadTenantId(p: Record<string, unknown>): unknown {
  const tenant = asRecord(p.tenant);
  if (tenant && "id" in tenant) return tenant.id;
  if ("tenantId" in p) return p.tenantId;
  return undefined;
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
  const tenantId = payloadTenantId(p);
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
  return check(serverWorkspaceWriteSchema, payload, expectedTenantId, false);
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

export function parseServerWorkspaceWrite(
  payload: unknown,
  expectedTenantId: string,
): ServerWorkspaceWrite {
  const v = validateServerWorkspaceWrite(payload, expectedTenantId);
  if (!v.ok) throw v.error;
  return v.workspace;
}
