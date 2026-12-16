import { isDeepStrictEqual } from "node:util";
import { ROLE_PERMISSIONS, hasPermission, type Permission, type Role, type StudioState } from "../../contracts.js";

export class WorkspaceChangeError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly deniedAreas?: Permission[],
    readonly blockers?: string[],
  ) { super(message); }
}

/** Authorize parsed state differences; client action labels are audit hints only. */
export function authorizeWorkspaceChange(role: Role, current: StudioState, next: StudioState, sitePermissions: readonly Permission[] = ROLE_PERMISSIONS[role]): void {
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
  if (new Set(next.site.productIds).size !== next.site.productIds.length) {
    throw new WorkspaceChangeError(422, "VALIDATION_FAILED", "站点商品 ID 不得重复");
  }
  if (next.site.productIds.some(id => !existingSiteProducts.has(id) && newProducts.get(id)?.status !== "ready")) {
    throw new WorkspaceChangeError(422, "VALIDATION_FAILED", "新增的站点商品必须属于当前工作区且已就绪");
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
  const deniedAreas = [...required].filter(permission => ["site:write", "release:publish", "release:rollback"].includes(permission)
    ? !sitePermissions.includes(permission) : !hasPermission(role, permission));
  if (deniedAreas.length) {
    throw new WorkspaceChangeError(403, "PERMISSION_DENIED", "当前角色不能执行这些工作区变更", deniedAreas);
  }

  // A stored stale assignment can survive once per occurrence, including legacy ID collisions.
  const staleAssignments = new Map<string, number>();
  for (const { id, linkedProductId } of current.tasks) {
    if (linkedProductId === undefined || newProducts.has(linkedProductId)) continue;
    const key = JSON.stringify([id, linkedProductId]);
    staleAssignments.set(key, (staleAssignments.get(key) ?? 0) + 1);
  }
  for (const { id, linkedProductId } of next.tasks) {
    if (linkedProductId === undefined || newProducts.has(linkedProductId)) continue;
    const key = JSON.stringify([id, linkedProductId]);
    const remaining = staleAssignments.get(key) ?? 0;
    if (remaining === 0) {
      throw new WorkspaceChangeError(422, "VALIDATION_FAILED", "Task product must belong to this workspace");
    }
    staleAssignments.set(key, remaining - 1);
  }
}

const sitePermissions: Record<Exclude<Role, "owner" | "admin">, readonly Permission[]> = {
  viewer: ["workspace:read"],
  reviewer: ["workspace:read"],
  merchandiser: ["workspace:read"],
  editor: ["workspace:read", "site:write", "ai:generate", "ai:accept"],
  operator: ["workspace:read", "site:write", "site:list_manage", "release:publish", "ai:generate"],
};

export function siteProjection(tenantRole: Role, siteId: string, binding?: Role) {
  if (tenantRole === "owner" || tenantRole === "admin") {
    return { siteId, role: tenantRole, permissions: ROLE_PERMISSIONS[tenantRole] };
  }
  const role = binding ?? (siteId === "site-default" ? tenantRole : undefined);
  if (!role || role === "admin" || role === "owner") return undefined;
  return { siteId, role, permissions: sitePermissions[role] };
}

type LinkedRow = { id: string; linkedSiteId?: string; siteId?: string; dedupeKey?: string; taskIds?: string[] };

function scopeOf(row: LinkedRow, tasks: Map<string, string[]>): string[] {
  const keySite = /^(?:readiness|listing):site:(.+)$/.exec(row.dedupeKey ?? "")?.[1];
  return [row.siteId,row.linkedSiteId, keySite, ...(row.taskIds ?? []).flatMap(id => tasks.get(id) ?? [])]
    .filter((id): id is string => !!id && id !== "site-default");
}

export function legacyRows(current: StudioState, visible: Set<string>, next?: StudioState): StudioState {
  const refuse = () => { throw new WorkspaceChangeError(403, "PERMISSION_DENIED", "Scoped records are read-only"); };
  const tasks = new Map(current.tasks.map(t => [t.id, scopeOf(t, new Map())]));
  function rows<T extends LinkedRow>(stored: T[], supplied?: T[]): T[] {
    const protectedRow = (row: T) => scopeOf(row, tasks).length > 0 || row.dedupeKey?.startsWith("listing:site:");
    const protectedRows = new Map(stored.filter(protectedRow).map(row => [row.id, row]));
    const readable = (row: T) => scopeOf(row, tasks).every(id => visible.has(id));
    if (!supplied) return stored.filter(readable);
    const seen = new Set<string>();
    for (const row of supplied) {
      const original = protectedRows.get(row.id);
      if (seen.has(row.id) || (original ? !readable(original) || !isDeepStrictEqual(original, row) : protectedRow(row))) refuse();
      seen.add(row.id);
    }
    // Keep persisted sibling positions and order while replacing the editable rows in client order.
    const editable = supplied.filter(row => !protectedRows.has(row.id));
    let i = 0;
    return stored.flatMap(row => protectedRows.has(row.id) ? [row] : i < editable.length ? [editable[i++]] : [])
      .concat(editable.slice(i));
  }
  const state = next ?? current;
  if (next && [...next.releases, ...(next.restoreBackup ? [next.restoreBackup] : [])].some(r => r.siteId && r.siteId !== "site-default")) refuse();
  return { ...state, tasks: rows(current.tasks, next?.tasks), runs: rows(current.runs, next?.runs) };
}

export function permitsSiteReferences(value: unknown, visible: Set<string>): boolean {
  if (Array.isArray(value)) return value.every(item => permitsSiteReferences(item,visible));
  if (!value || typeof value !== "object") return true;
  return Object.entries(value).every(([key,item]) => {
    if (["siteId","linkedSiteId","sourceSiteId","targetSiteId","site_id","target_site_id"].includes(key) && typeof item === "string") return visible.has(item);
    return permitsSiteReferences(item,visible);
  });
}

const readHosting = ["hosting:read", "hosting:preview"] as const;
const editHosting = [...readHosting, "hosting:upload", "hosting:stage", "hosting:submit"] as const;
const manageHosting = [...editHosting, "hosting:approve", "hosting:publish", "hosting:rollback",
  "hosting:domain_manage", "hosting:unpublish", "hosting:revoke"] as const;
export type HostingPermission = typeof manageHosting[number];
export const hostedPermissions: Record<Role, readonly HostingPermission[]> = {
  viewer: readHosting, merchandiser: readHosting, editor: editHosting,
  reviewer: [...readHosting, "hosting:approve"], operator: [...editHosting, "hosting:publish"],
  owner: manageHosting, admin: manageHosting,
};
