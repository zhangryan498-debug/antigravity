import {
  approveProductOnServer,
  CloudApiError,
  fetchWorkspace,
  type CloudSession,
} from "./cloudClient";
import type { StudioState } from "./model";
import { WorkspaceRejectedError } from "./serverWorkspace";

/**
 * U-01: cloud-mode product approval. The server decides; the client never
 * relaxes a permission and never applies an unvalidated workspace.
 */

export const APPROVAL_MESSAGES = {
  UNAUTHENTICATED: "审核失败：登录已失效，请重新登录云端租户后再试",
  TENANT_ACCESS_DENIED: "审核失败：当前账号无权访问该租户，未做任何修改",
  PERMISSION_DENIED: "审核失败：当前角色没有商品审核权限，未做任何修改",
  PRODUCT_NOT_FOUND: "审核失败：服务端找不到该商品（可能已被删除），请拉取最新工作区",
  VERSION_CONFLICT:
    "审核失败：服务端工作区已被其他人更新（版本冲突），请先拉取最新工作区再审核",
  VALIDATION_FAILED: "审核失败：请求未通过服务端校验，未做任何修改",
  PRODUCT_NOT_APPROVABLE:
    "审核失败：该商品当前状态或内容不满足审核条件，请补齐商品信息后再试",
  RELEASE_HISTORY_IMMUTABLE:
    "审核失败：服务端拒绝修改既有发布历史（历史快照不可变），未做任何修改",
  UNKNOWN: "审核失败：服务端返回未知错误，未做任何修改",
} as const;

/** Server permission names that may appear in `error.details.deniedAreas`. */
const AREA_LABELS: Record<string, string> = {
  "workspace:read": "读取工作区",
  "workspace:write": "写入工作区",
  "catalog:write": "编辑商品",
  "catalog:approve": "商品审核",
  "catalog:delete": "删除商品",
  "site:write": "编辑站点",
  "release:publish": "发布版本",
  "release:rollback": "恢复历史版本",
  "automation:run": "运行自动化",
  "ai:generate": "生成 AI 建议",
  "ai:accept": "采纳 AI 建议",
  "channel:sync": "渠道同步",
  "tenant:manage": "管理租户",
};

function deniedAreasOf(err: CloudApiError): string[] {
  const raw = err.details?.deniedAreas;
  if (!Array.isArray(raw)) return [];
  return raw.filter((a): a is string => typeof a === "string" && a.length > 0);
}

/** Maps an approval failure to the one user-facing message for its code. */
export function approvalErrorMessage(err: unknown): string {
  if (err instanceof WorkspaceRejectedError) return err.message;
  if (!(err instanceof CloudApiError)) {
    return err instanceof Error && err.message
      ? `审核失败：${err.message}`
      : APPROVAL_MESSAGES.UNKNOWN;
  }
  if (err.statusCode === 401) return APPROVAL_MESSAGES.UNAUTHENTICATED;
  switch (`${err.statusCode} ${err.code}`) {
    case "403 TENANT_ACCESS_DENIED":
      return APPROVAL_MESSAGES.TENANT_ACCESS_DENIED;
    case "403 PERMISSION_DENIED": {
      const areas = deniedAreasOf(err);
      if (!areas.length) return APPROVAL_MESSAGES.PERMISSION_DENIED;
      const named = areas.map((a) => AREA_LABELS[a] ?? a).join("、");
      return `审核失败：当前角色缺少以下权限：${named}，未做任何修改`;
    }
    case "403 RELEASE_HISTORY_IMMUTABLE":
      return APPROVAL_MESSAGES.RELEASE_HISTORY_IMMUTABLE;
    case "404 PRODUCT_NOT_FOUND":
      return APPROVAL_MESSAGES.PRODUCT_NOT_FOUND;
    case "409 VERSION_CONFLICT":
      return APPROVAL_MESSAGES.VERSION_CONFLICT;
    case "422 VALIDATION_FAILED":
      return APPROVAL_MESSAGES.VALIDATION_FAILED;
    case "422 PRODUCT_NOT_APPROVABLE":
      return APPROVAL_MESSAGES.PRODUCT_NOT_APPROVABLE;
    default:
      return err.statusCode === 0
        ? err.message
        : `${APPROVAL_MESSAGES.UNKNOWN}（${err.code}）`;
  }
}

/** U-01 round 2: local edits not yet on the server block the approve request. */
export const UNSYNCED_LOCAL_CHANGES_MESSAGE =
  "审核未发送：本地有尚未同步到服务端的改动。请先到「云端与 AI」同步当前改动或拉取服务端工作区，再审核；本地改动已保留";

/** U-01 round 2 (U-11 rule): never report success after a failed local save. */
export const APPROVED_BUT_LOCAL_SAVE_FAILED_MESSAGE =
  "商品已在云端审核通过，但本地保存失败，当前页面未更新。请到「云端与 AI」重新拉取服务端工作区";

/**
 * U-01 round 3/4: a local edit saved while the approve was in flight is kept;
 * the local sync base stays at the pre-approve revision.
 */
export const APPROVED_BUT_LOCAL_EDITS_KEPT_MESSAGE =
  "商品已在云端审核通过，服务端版本已更新；审核期间本地有新的改动，本地改动未被覆盖。下次同步时会提示版本冲突，请在冲突提示中选择保留哪一方";

/** Token + tenant: a response belongs to the session with the same identity. */
export function cloudSessionIdentity(session: {
  token: string;
  tenant: { id: string };
}): string {
  return `${session.token}\u0000${session.tenant.id}`;
}

/**
 * U-01 round 2: true only when `current` is non-null and has the same token and
 * tenant as the session the request was started for.
 */
export function isSameCloudSession(
  started: { token: string; tenant: { id: string } },
  current: { token: string; tenant: { id: string } } | null,
): boolean {
  return (
    current !== null &&
    cloudSessionIdentity(current) === cloudSessionIdentity(started)
  );
}

/** Stable JSON (sorted keys, undefined dropped) so key order never counts as a change. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((v) => (v === undefined ? "null" : stableJson(v))).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const entries = Object.keys(value as Record<string, unknown>)
      .sort()
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .map(
        (k) =>
          `${JSON.stringify(k)}:${stableJson((value as Record<string, unknown>)[k])}`,
      );
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * The part of a workspace that counts for "is local in sync with the server".
 * `onboarding` is client-side UI metadata stamped on every local commit, so it
 * is left out; everything else must match.
 */
export function syncComparableJson(state: StudioState): string {
  const { onboarding: _onboarding, ...rest } = state;
  return stableJson(rest);
}

/** True when the local workspace differs from the last server snapshot. */
export function hasUnsyncedLocalChanges(
  local: StudioState,
  serverSnapshot: string,
): boolean {
  return syncComparableJson(local) !== serverSnapshot;
}

export type CloudApprovalResult =
  | { kind: "noop" }
  | { kind: "applied"; state: StudioState; revision: number }
  | { kind: "error"; message: string }
  /** The session changed while the request was in flight; nothing applied, nothing shown. */
  | { kind: "discarded" };

/**
 * Approves one product on the server. A product already `ready` locally is a
 * no-op (no request). If the local workspace differs from the last server
 * snapshot (`deps.serverSnapshot`, from {@link syncComparableJson}; fetched
 * from the server when unknown) NO approve request is sent. On success the
 * validated server state and revision are returned for the caller to apply;
 * on any failure nothing is applied. `serverState` carries the newest server
 * workspace this call saw, so the caller can update its snapshot.
 */
export async function approveProductInCloud(
  session: CloudSession,
  state: StudioState,
  productId: string,
  deps: {
    baseUrl?: string;
    fetchImpl?: typeof fetch;
    serverSnapshot?: string;
  } = {},
): Promise<CloudApprovalResult & { serverState?: StudioState }> {
  const product = state.products.find((p) => p.id === productId);
  if (product?.status === "ready") return { kind: "noop" };
  let serverState: StudioState | undefined;
  try {
    let snapshot = deps.serverSnapshot;
    if (!snapshot) {
      const current = await fetchWorkspace(
        session,
        deps.baseUrl,
        deps.fetchImpl,
      );
      serverState = current.state;
      snapshot = syncComparableJson(current.state);
    }
    if (hasUnsyncedLocalChanges(state, snapshot)) {
      return {
        kind: "error",
        message: UNSYNCED_LOCAL_CHANGES_MESSAGE,
        serverState,
      };
    }
    const ws = await approveProductOnServer(
      session,
      productId,
      session.revision ?? 1,
      deps.baseUrl,
      deps.fetchImpl,
    );
    return {
      kind: "applied",
      state: ws.state,
      revision: ws.revision,
      serverState: ws.state,
    };
  } catch (err) {
    return { kind: "error", message: approvalErrorMessage(err), serverState };
  }
}
