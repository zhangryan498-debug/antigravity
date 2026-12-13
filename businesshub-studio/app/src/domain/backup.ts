import {
  DEFAULT_SITE_ID,
  checkSiteCapacity,
  normalizeLocalState,
  stateSchema,
  type StudioState,
} from "./model";
import { pruneSiteMetadataReferences, reconcileLocalSites } from "./store";

export type SiteBackupImportResult = BackupParseResult;

type SiteGuardRefusal = {
  ok: false;
  reason: string;
  code: "SITE_LIMIT_EXCEEDED" | "DUPLICATE_SITE_ID";
};

/**
 * Q2=B raw identity and capacity guard shared by parseBackup and
 * importBackupForSites. It reads the backup as written, before
 * normalizeLocalState drops duplicates, so nothing is silently truncated.
 */
function checkBackupSites(raw: unknown, state: StudioState): SiteGuardRefusal | null {
  const sites = (raw as { sites?: unknown }).sites;
  const ids = Array.isArray(sites)
    ? sites.map((entry: unknown) => (entry as { id?: unknown } | null)?.id)
    : [];
  if (ids.includes(DEFAULT_SITE_ID) || new Set(ids).size !== ids.length)
    return {
      ok: false,
      code: "DUPLICATE_SITE_ID",
      reason: "备份包含重复或保留的站点 ID，已拒绝导入",
    };
  const capacity = checkSiteCapacity(state, 0);
  if (!capacity.ok)
    return {
      ok: false,
      code: capacity.code,
      reason: `备份包含 ${capacity.count} 个未归档站点，超过上限 ${capacity.limit}`,
    };
  return null;
}

/**
 * M2-S6b import path (Q2=B). parseBackup already refuses duplicate or reserved
 * sibling ids and more than SITE_LIMIT non-archived sites, with zero
 * truncation; the caller's current state is untouched on refusal. Accepted
 * imports always run local reconciliation.
 */
export function importBackupForSites(
  text: string,
  now: string = new Date().toISOString(),
): SiteBackupImportResult {
  const parsed = parseBackup(text, now);
  if (!parsed.ok) return parsed;
  return { ok: true, state: reconcileLocalSites(parsed.state, now) };
}

/**
 * O2 数据安全：全量 JSON 导出/导入与损坏/旧版数据的显式保护。
 * 设计口径（#13 thread seq2 主理人批准）：loadState 签名与行为保持不动，
 * 判别式读取与保护逻辑集中在本模块，由 App 启动路径使用；
 * 用户确认前绝不把演示种子写入 localStorage。
 */

/** 与 store.ts 的 STORAGE_KEY 保持一致（互操作单测钉住，防漂移）。 */
export const STORAGE_KEY = "businesshub-studio:v1";

/** N2 备份边界显式说明（#40 规格 §8.1 / D-N2-2 提案 A / AC-N2-11）。 */
export const BACKUP_MEDIA_NOTICE =
  "备份不含图片文件，换设备恢复后需要重新上传";

/**
 * 收集当前全部商品与历史快照中引用的本地图片 ID（供孤儿清理与缺图检查使用）。
 * M2-S6a：releases 跨全部站点共存（含未激活的兄弟站点快照），站点草稿只引用商品 ID，
 * 因此仅被兄弟站点引用的图片同样计入，不会被清理。
 */
export function collectReferencedMediaIds(state: StudioState): Set<string> {
  const ids = new Set<string>();
  for (const product of state.products) {
    for (const ref of product.media ?? []) {
      ids.add(ref.id);
    }
  }
  for (const release of state.releases) {
    for (const product of release.products) {
      for (const ref of product.media ?? []) {
        ids.add(ref.id);
      }
    }
  }
  return ids;
}

export interface MissingProductMedia {
  productId: string;
  productName: string;
  missingIds: string[];
}

/** AC-N2-12：比对商品媒体引用与本地 IndexedDB 实存集合，检出缺失 blob 的商品列表。 */
export function findMissingMediaRefs(
  state: StudioState,
  existingIds: ReadonlySet<string>,
): MissingProductMedia[] {
  const missing: MissingProductMedia[] = [];
  for (const product of state.products) {
    const missingIds = (product.media ?? [])
      .filter((ref) => !existingIds.has(ref.id))
      .map((ref) => ref.id);
    if (missingIds.length > 0) {
      missing.push({
        productId: product.id,
        productName: product.name,
        missingIds,
      });
    }
  }
  return missing;
}

export type StorageInspection =
  | { kind: "ok"; state: StudioState }
  | { kind: "empty" }
  | { kind: "corrupt"; raw: string; reason: string }
  | { kind: "legacy"; raw: string; version: unknown };

function readRaw(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function legacyVersion(parsed: unknown): unknown | undefined {
  if (
    typeof parsed === "object" &&
    parsed !== null &&
    "schemaVersion" in parsed &&
    (parsed as { schemaVersion: unknown }).schemaVersion !== 1
  ) {
    return (parsed as { schemaVersion: unknown }).schemaVersion;
  }
  return undefined;
}

/** 判别式读取本地存储：ok/empty/corrupt/legacy，损坏与旧版保留原始串。 */
export function inspectStorage(): StorageInspection {
  const raw = readRaw();
  if (raw === null || raw === "") return { kind: "empty" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { kind: "corrupt", raw, reason: "JSON 解析失败" };
  }
  const version = legacyVersion(parsed);
  if (version !== undefined) return { kind: "legacy", raw, version };
  const result = stateSchema.safeParse(parsed);
  if (result.success)
    return { kind: "ok", state: normalizeLocalState(result.data) };
  const issue = result.error.issues[0];
  return {
    kind: "corrupt",
    raw,
    reason: issue
      ? `${issue.path.join(".") || "根节点"}：${issue.message}`
      : "schema 校验失败",
  };
}

/** 全量备份序列化（包含 schemaVersion 与全部状态）。 */
export function serializeBackup(state: StudioState): string {
  // Orphaned flags would fail stateSchema reference checks on re-import.
  return JSON.stringify(pruneSiteMetadataReferences(state), null, 2);
}

export type BackupParseResult =
  | { ok: true; state: StudioState }
  | { ok: false; reason: string; code?: "SITE_LIMIT_EXCEEDED" | "DUPLICATE_SITE_ID" };

/**
 * 导入解析：先 JSON.parse 再 Zod 校验，绝不 eval；非法备份拒绝并给出原因。
 * M2-S6b Q2=B: raw site identity and the 50-site cap are checked before
 * normalization. A pure v1 single-site backup comes back byte-identical; one
 * that carries siteMetadata or listingSource is reconciled at `now`.
 */
export function parseBackup(
  text: string,
  now: string = new Date().toISOString(),
): BackupParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, reason: "备份文件不是合法 JSON" };
  }
  const version = legacyVersion(parsed);
  if (version !== undefined) {
    return {
      ok: false,
      reason: `备份版本不受支持（schemaVersion=${String(version)}），当前版本为 1`,
    };
  }
  const result = stateSchema.safeParse(parsed);
  if (!result.success) {
    const issue = result.error.issues[0];
    return {
      ok: false,
      reason: `备份内容校验失败：${issue ? `${issue.path.join(".") || "根节点"} ${issue.message}` : "未知错误"}`,
    };
  }
  const refusal = checkBackupSites(parsed, result.data);
  if (refusal) return refusal;
  const state = normalizeLocalState(result.data);
  if (state.siteMetadata === undefined && state.listingSource === undefined)
    return { ok: true, state };
  return { ok: true, state: reconcileLocalSites(state, now) };
}

/** 浏览器端文本下载（导出备份/导出原始数据共用）。 */
export function downloadTextFile(filename: string, text: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** 带时间戳的备份文件名。 */
export function backupFilename(prefix = "businesshub-backup"): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${prefix}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.json`;
}
