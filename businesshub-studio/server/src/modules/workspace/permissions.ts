import { isDeepStrictEqual } from "node:util";
import { hasPermission, type Permission, type Role, type StudioState } from "../../contracts.js";

export class WorkspaceChangeError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly deniedAreas?: Permission[],
  ) { super(message); }
}

/** Authorize parsed state differences; client action labels are audit hints only. */
export function authorizeWorkspaceChange(role: Role, current: StudioState, next: StudioState): void {
  for (const items of [next.products, next.releases]) {
    if (new Set(items.map(item => item.id)).size !== items.length) {
      throw new WorkspaceChangeError(422, "VALIDATION_FAILED", "商品与发布快照 ID 不得重复");
    }
  }
  // Releases are newest-first: additions precede the unchanged historical suffix.
  const addedCount = next.releases.length - current.releases.length;
  if (addedCount < 0 || !isDeepStrictEqual(next.releases.slice(addedCount), current.releases)) {
    throw new WorkspaceChangeError(403, "RELEASE_HISTORY_IMMUTABLE", "云端历史快照不可修改、删除或重排；新快照必须放在列表开头");
  }

  const required = new Set<Permission>();
  const oldProducts = new Map(current.products.map(product => [product.id, product]));
  const newProducts = new Map(next.products.map(product => [product.id, product]));
  const existingSiteProducts = new Set(current.site.productIds);
  if (next.site.productIds.some(id => !existingSiteProducts.has(id) && !newProducts.has(id))) {
    throw new WorkspaceChangeError(422, "VALIDATION_FAILED", "新增的站点商品必须属于当前工作区");
  }
  if (current.products.some(product => !newProducts.has(product.id))) required.add("catalog:delete");
  for (const product of next.products) {
    const previous = oldProducts.get(product.id);
    if (isDeepStrictEqual(previous, product)) continue;
    if (!previous) {
      required.add("catalog:write");
      if (product.status === "ready") required.add("catalog:approve");
      continue;
    }
    const { status: oldStatus, updatedAt: _oldTime, ...oldContent } = previous;
    const { status: newStatus, updatedAt: _newTime, ...newContent } = product;
    const contentChanged = !isDeepStrictEqual(oldContent, newContent);
    if (contentChanged || (oldStatus !== newStatus && newStatus !== "ready")) required.add("catalog:write");
    if (newStatus === "ready" && (oldStatus !== "ready" || contentChanged)) required.add("catalog:approve");
    if (!contentChanged && oldStatus === newStatus) required.add("catalog:write");
  }
  const survivingOrder = current.products.filter(p => newProducts.has(p.id)).map(p => p.id);
  const nextExistingOrder = next.products.filter(p => oldProducts.has(p.id)).map(p => p.id);
  if (!isDeepStrictEqual(survivingOrder, nextExistingOrder)) required.add("catalog:write");

  const siteChanged = !isDeepStrictEqual(current.site, next.site);
  if (siteChanged) required.add("site:write");
  if (addedCount > 0) required.add("release:publish");
  if (!isDeepStrictEqual(current.restoreBackup, next.restoreBackup)) {
    required.add("release:rollback");
  }
  if (!isDeepStrictEqual(current.workflows, next.workflows) || !isDeepStrictEqual(current.runs, next.runs)) {
    required.add("automation:run");
  }
  const deniedAreas = [...required].filter(permission => !hasPermission(role, permission));
  if (deniedAreas.length) {
    throw new WorkspaceChangeError(403, "PERMISSION_DENIED", "当前角色不能执行这些工作区变更", deniedAreas);
  }
}
