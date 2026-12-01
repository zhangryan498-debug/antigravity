import {
  approveProductOnServer,
  CloudApiError,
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

export type CloudApprovalResult =
  | { kind: "noop" }
  | { kind: "applied"; state: StudioState; revision: number }
  | { kind: "error"; message: string };

/**
 * Approves one product on the server. A product already `ready` locally is a
 * no-op (no request). On success the validated server state and revision are
 * returned for the caller to apply; on any failure nothing is applied.
 */
export async function approveProductInCloud(
  session: CloudSession,
  state: StudioState,
  productId: string,
  deps: { baseUrl?: string; fetchImpl?: typeof fetch } = {},
): Promise<CloudApprovalResult> {
  const product = state.products.find((p) => p.id === productId);
  if (product?.status === "ready") return { kind: "noop" };
  try {
    const ws = await approveProductOnServer(
      session,
      productId,
      session.revision ?? 1,
      deps.baseUrl,
      deps.fetchImpl,
    );
    return { kind: "applied", state: ws.state, revision: ws.revision };
  } catch (err) {
    return { kind: "error", message: approvalErrorMessage(err) };
  }
}
