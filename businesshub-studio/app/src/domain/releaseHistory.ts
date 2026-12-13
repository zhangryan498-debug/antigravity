import {
  DEFAULT_SITE_ID,
  findSite,
  findSiteMetadata,
  effectiveProductIds,
  pruneProductFlags,
  type SiteProductFlag,
  money,
  resolveSiteId,
  statusLabels,
  type Product,
  type Release,
  type RestoreBackup,
  type SiteDraft,
  type StudioState,
} from "./model";
import type { SaveOutcome } from "./saveOutcome";

// ===== O8 发布历史与安全恢复领域引擎（#29 规格 + #39 有效口径 U1–U5）=====
// U5 保留上限与字节维度守卫参数（实测 Chromium localStorage 配额 ≈ 5,177,344 UTF-16 units；
// 单商品 worst-case ≈ 6,413 UTF-16 units / 12,993 UTF-8 bytes，临界规模 ≈ 16 商品 UTF-16 / ≈ 10 商品 UTF-8）。
export const RELEASES_STORAGE_LIMIT = 50;
export const LOCAL_STORAGE_SOFT_WARN_UNITS = 3_800_000;
export const LOCAL_STORAGE_BUDGET_UNITS = 4_600_000;
export const CRITICAL_CATALOG_UTF16_PRODUCTS = 16;
export const CRITICAL_CATALOG_UTF8_PRODUCTS = 10;

export type DiffState = "same" | "added" | "modified" | "removed";

export const diffStateMeta: Record<
  DiffState,
  { symbol: string; label: string }
> = {
  same: { symbol: "=", label: "相同" },
  added: { symbol: "+", label: "新增" },
  modified: { symbol: "~", label: "修改" },
  removed: { symbol: "-", label: "缺失" },
};

export type FieldDiffItem = {
  scope: "site" | "selection" | "product";
  key: string;
  label: string;
  state: DiffState;
  oldValue?: string;
  newValue?: string;
  productId?: string;
  productName?: string;
};

export type ReleaseDiffSummary = {
  baseVersion: number;
  targetVersion: number;
  counts: Record<DiffState, number>;
  siteDiffs: FieldDiffItem[];
  selectionDiffs: FieldDiffItem[];
  productDiffs: FieldDiffItem[];
  allItems: FieldDiffItem[];
};

export type BlockingProductIssue = {
  id: string;
  name: string;
  sku: string;
  status: Product["status"] | "missing";
  reason: string;
};

export type RestorePrecheckResult =
  | { ok: true; target: Release; readyProducts: Product[] }
  | { ok: false; reason: string; blockingProducts: BlockingProductIssue[] };

export type ReleaseStorageEnforcement = {
  state: StudioState;
  trimmedByCount: number;
  trimmedByBytes: number;
  trimmedTotal: number;
  utf16Units: number;
  nearQuota: boolean;
  /** U-01: cloud mode only. Serialized state exceeds the local budget; nothing was dropped. */
  overBudget: boolean;
};

/**
 * U-01: "local" trims history (count + byte budget) exactly as before.
 * "cloud" never drops or changes an existing release: the server requires the
 * stored list to be an unchanged suffix of the uploaded one.
 */
export type ReleaseHistoryMode = "local" | "cloud";

export const CLOUD_HISTORY_OVER_BUDGET_ERROR =
  "保存失败：云端发布历史超出浏览器本地存储预算，未删除任何历史快照，本次操作未写入本地。请导出备份或清理空间后重试";

/** U-01: converts an enforcement result into the U-11 save outcome shape. */
export function releaseSaveOutcome(
  enforced: Pick<ReleaseStorageEnforcement, "overBudget">,
): SaveOutcome {
  return enforced.overBudget
    ? { ok: false, error: CLOUD_HISTORY_OVER_BUDGET_ERROR }
    : { ok: true };
}

export const LOCAL_BUDGET_REFUSED_ERROR =
  "保存失败：本地数据超出浏览器本地存储预算，未删除任何历史快照，本次修改仍保留在当前页面。请导出备份或清理空间后重试";

/** M2-S6a: checks the actual serialized size; never trims anything. */
export function budgetSaveOutcome(
  state: StudioState,
  maxUtf16Units = LOCAL_STORAGE_BUDGET_UNITS,
): SaveOutcome {
  return estimateStateUtf16Units(state) > maxUtf16Units
    ? { ok: false, error: LOCAL_BUDGET_REFUSED_ERROR }
    : { ok: true };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** 计算序列化后的 UTF-16 code units 长度（对应浏览器 localStorage 真实配额计法）。 */
export function estimateStateUtf16Units(state: StudioState): number {
  return JSON.stringify(state).length;
}

/**
 * U5 数量与字节双维度存储守卫：
 * 1. 先按最多 50 份裁剪最旧快照（保护副本 restoreBackup 独立存放，不计入 releases）；
 * 2. 若序列化后仍超过 LOCAL_STORAGE_BUDGET_UNITS 且 releases 超过 1 份，继续淘汰最旧历史快照，
 *    确保最新生成的版本能安全落盘，避免大目录（≥16 商品 worst-case）直接触发 QuotaExceededError。
 */
export function enforceReleaseStorageLimits(
  state: StudioState,
  maxCount = RELEASES_STORAGE_LIMIT,
  maxUtf16Units = LOCAL_STORAGE_BUDGET_UNITS,
  options: { mode?: ReleaseHistoryMode; siteId?: string } = {},
): ReleaseStorageEnforcement {
  const next = clone(state);
  if (options.mode === "cloud") {
    const utf16Units = estimateStateUtf16Units(next);
    return {
      state: next,
      trimmedByCount: 0,
      trimmedByBytes: 0,
      trimmedTotal: 0,
      utf16Units,
      nearQuota: utf16Units >= LOCAL_STORAGE_SOFT_WARN_UNITS,
      overBudget: utf16Units > maxUtf16Units,
    };
  }
  // M2-S6a: trimming is scoped to one site (default: site-default); a
  // sibling site's snapshots are never evicted. Releases are newest-first.
  const targetSiteId = resolveSiteId(options.siteId);
  const isTarget = (release: Release) =>
    resolveSiteId(release.siteId) === targetSiteId;
  let trimmedByCount = 0;
  let kept = 0;
  next.releases = next.releases.filter((release) => {
    if (!isTarget(release)) return true;
    kept += 1;
    if (kept <= maxCount) return true;
    trimmedByCount += 1;
    return false;
  });
  let targetCount = kept - trimmedByCount;
  let trimmedByBytes = 0;
  let utf16Units = estimateStateUtf16Units(next);
  while (utf16Units > maxUtf16Units && targetCount > 1) {
    let oldest = next.releases.length - 1;
    while (oldest >= 0 && !isTarget(next.releases[oldest] as Release))
      oldest -= 1;
    next.releases.splice(oldest, 1);
    targetCount -= 1;
    trimmedByBytes += 1;
    utf16Units = estimateStateUtf16Units(next);
  }
  return {
    state: next,
    trimmedByCount,
    trimmedByBytes,
    trimmedTotal: trimmedByCount + trimmedByBytes,
    utf16Units,
    nearQuota: utf16Units >= LOCAL_STORAGE_SOFT_WARN_UNITS,
    overBudget: false,
  };
}

const siteFieldLabels: Array<{ key: keyof SiteDraft; label: string }> = [
  { key: "brand", label: "品牌名" },
  { key: "template", label: "视觉模板" },
  { key: "kicker", label: "小标题" },
  { key: "headline", label: "主标题" },
  { key: "description", label: "品牌描述" },
  { key: "cta", label: "按钮文案" },
  { key: "generated", label: "草稿已生成" },
  { key: "productIds", label: "上站商品选择集" },
];

function formatSiteFieldValue(key: keyof SiteDraft, site: SiteDraft): string {
  const val = site[key];
  if (key === "generated") return val ? "是" : "否";
  if (key === "productIds") return (val as string[]).join(", ") || "（空）";
  return String(val ?? "");
}

const productCompareFields: Array<{
  key: Exclude<keyof Product, "id" | "updatedAt" | "media">;
  label: string;
  format?: (p: Product) => string;
}> = [
  { key: "name", label: "名称" },
  { key: "sku", label: "SKU" },
  { key: "category", label: "分类" },
  { key: "priceCents", label: "价格", format: (p) => money(p.priceCents) },
  { key: "stock", label: "库存", format: (p) => String(p.stock) },
  { key: "description", label: "商品描述" },
  { key: "seoTitle", label: "SEO 标题" },
  {
    key: "status",
    label: "审核状态",
    format: (p) => statusLabels[p.status],
  },
  { key: "palette", label: "色板" },
];

/**
 * 两版本字段级差异对比（#29 §2，AC-O8-2 / AC-O8-5）：
 * - 覆盖 site 全部字段、productIds 选择集增删项、products 按 id 对齐（忽略 updatedAt 噪声）；
 * - 明确产出 same / added / modified / removed 四态与旧值→新值。
 */
export function diffReleases(
  baseRelease: Release,
  targetRelease: Release,
): ReleaseDiffSummary {
  const siteDiffs: FieldDiffItem[] = siteFieldLabels.map(({ key, label }) => {
    const oldValue = formatSiteFieldValue(key, baseRelease.site);
    const newValue = formatSiteFieldValue(key, targetRelease.site);
    const state: DiffState = oldValue === newValue ? "same" : "modified";
    return {
      scope: "site",
      key: `site.${key}`,
      label: `站点 · ${label}`,
      state,
      oldValue,
      newValue,
    };
  });

  const selectionDiffs: FieldDiffItem[] = [];
  const baseIds = new Set(baseRelease.site.productIds);
  const targetIds = new Set(targetRelease.site.productIds);
  const allSelectedIds = Array.from(
    new Set([...baseRelease.site.productIds, ...targetRelease.site.productIds]),
  );
  const baseProdMap = new Map(baseRelease.products.map((p) => [p.id, p]));
  const targetProdMap = new Map(targetRelease.products.map((p) => [p.id, p]));

  for (const id of allSelectedIds) {
    const inBase = baseIds.has(id);
    const inTarget = targetIds.has(id);
    const name =
      targetProdMap.get(id)?.name ?? baseProdMap.get(id)?.name ?? id;
    if (!inBase && inTarget) {
      selectionDiffs.push({
        scope: "selection",
        key: `selection.${id}`,
        label: `选择集 · ${name}`,
        state: "added",
        newValue: `${name}（${id}）`,
        productId: id,
        productName: name,
      });
    } else if (inBase && !inTarget) {
      selectionDiffs.push({
        scope: "selection",
        key: `selection.${id}`,
        label: `选择集 · ${name}`,
        state: "removed",
        oldValue: `${name}（${id}）`,
        productId: id,
        productName: name,
      });
    } else {
      selectionDiffs.push({
        scope: "selection",
        key: `selection.${id}`,
        label: `选择集 · ${name}`,
        state: "same",
        oldValue: `${name}（${id}）`,
        newValue: `${name}（${id}）`,
        productId: id,
        productName: name,
      });
    }
  }

  const productDiffs: FieldDiffItem[] = [];
  const allProductIds = Array.from(
    new Set([
      ...baseRelease.products.map((p) => p.id),
      ...targetRelease.products.map((p) => p.id),
    ]),
  );

  for (const id of allProductIds) {
    const oldP = baseProdMap.get(id);
    const newP = targetProdMap.get(id);
    if (!oldP && newP) {
      productDiffs.push({
        scope: "product",
        key: `product.${id}`,
        label: `商品 · ${newP.name}`,
        state: "added",
        newValue: `${newP.name}（${newP.sku} · ${money(newP.priceCents)}）`,
        productId: id,
        productName: newP.name,
      });
      continue;
    }
    if (oldP && !newP) {
      productDiffs.push({
        scope: "product",
        key: `product.${id}`,
        label: `商品 · ${oldP.name}`,
        state: "removed",
        oldValue: `${oldP.name}（${oldP.sku} · ${money(oldP.priceCents)}）`,
        productId: id,
        productName: oldP.name,
      });
      continue;
    }
    if (oldP && newP) {
      for (const field of productCompareFields) {
        const oldVal = field.format
          ? field.format(oldP)
          : String(oldP[field.key] ?? "");
        const newVal = field.format
          ? field.format(newP)
          : String(newP[field.key] ?? "");
        productDiffs.push({
          scope: "product",
          key: `product.${id}.${field.key}`,
          label: `商品「${newP.name}」· ${field.label}`,
          state: oldVal === newVal ? "same" : "modified",
          oldValue: oldVal,
          newValue: newVal,
          productId: id,
          productName: newP.name,
        });
      }
    }
  }

  const allItems = [...siteDiffs, ...selectionDiffs, ...productDiffs];
  const counts: Record<DiffState, number> = {
    same: 0,
    added: 0,
    modified: 0,
    removed: 0,
  };
  for (const item of allItems) {
    counts[item.state] += 1;
  }

  return {
    baseVersion: baseRelease.version,
    targetVersion: targetRelease.version,
    counts,
    siteDiffs,
    selectionDiffs,
    productDiffs,
    allItems,
  };
}

/**
 * 检查当前已保存站点草稿中是否存在已不再是 ready（如编辑后退回待审核、已归档或已删除）的商品（AC-O8-4）。
 */
export function findStaleDraftProducts(
  state: StudioState,
): BlockingProductIssue[] {
  if (!state.site.productIds.length) return [];
  const issues: BlockingProductIssue[] = [];
  for (const id of state.site.productIds) {
    const product = state.products.find((p) => p.id === id);
    if (!product) {
      issues.push({
        id,
        name: id,
        sku: "—",
        status: "missing",
        reason: "商品已从目录移除",
      });
    } else if (product.status !== "ready") {
      issues.push({
        id: product.id,
        name: product.name,
        sku: product.sku,
        status: product.status,
        reason:
          product.status === "archived"
            ? "商品已归档，需取消关联或重新生成草稿"
            : `当前状态为「${statusLabels[product.status]}」，需重新审核`,
      });
    }
  }
  return issues;
}

/**
 * 恢复前置校验（U1=A，AC-O8-9）：
 * 目标版本的 site.productIds 在当前商品目录中必须全部存在且处于 ready（已审核）状态。
 */
export function checkRestorePreconditions(
  state: StudioState,
  releaseId: string,
): RestorePrecheckResult {
  const target = state.releases.find((r) => r.id === releaseId);
  if (!target) {
    return {
      ok: false,
      reason: "找不到要恢复的本地快照版本",
      blockingProducts: [],
    };
  }
  if (!target.site.productIds.length) {
    return {
      ok: false,
      reason: `版本 #${target.version} 未包含任何上站商品，无法恢复`,
      blockingProducts: [],
    };
  }
  const blockingProducts: BlockingProductIssue[] = [];
  const readyProducts: Product[] = [];
  for (const id of target.site.productIds) {
    const current = state.products.find((p) => p.id === id);
    if (!current) {
      const snap = target.products.find((p) => p.id === id);
      blockingProducts.push({
        id,
        name: snap?.name ?? id,
        sku: snap?.sku ?? "—",
        status: "missing",
        reason: "已在当前目录中删除",
      });
    } else if (current.status !== "ready") {
      blockingProducts.push({
        id: current.id,
        name: current.name,
        sku: current.sku,
        status: current.status,
        reason: `当前状态为「${statusLabels[current.status]}」，需重新审核通过`,
      });
    } else {
      readyProducts.push(current);
    }
  }
  if (blockingProducts.length > 0) {
    const names = blockingProducts
      .map((item) => `${item.name}（${item.reason}）`)
      .join("、");
    return {
      ok: false,
      reason: `无法恢复版本 #${target.version}：关联商品未就绪 — ${names}`,
      blockingProducts,
    };
  }
  return { ok: true, target, readyProducts };
}

/**
 * 执行本地安全恢复（U1=A / U3=A / U5=A，AC-O8-3 / AC-O8-7 / AC-O8-8）：
 * 1. 前置校验未通过时抛错，源状态零修改；
 * 2. 将当前草稿存入 restoreBackup（持久化保护副本，不计入 releases）；
 * 3. 用目标快照的 site 覆盖当前草稿，商品主数据保持不变（U1=A）；
 * 4. 在 releases 顶部插入新快照（version = 当前最大版本号 + 1），既有历史快照逐字不可变；
 * 5. 执行 50 份上限与字节预算守卫。
 */
export function restoreRelease(
  state: StudioState,
  releaseId: string,
  mode: ReleaseHistoryMode = "local",
): ReleaseStorageEnforcement & { newVersion: number } {
  const check = checkRestorePreconditions(state, releaseId);
  if (!check.ok) {
    throw new Error(check.reason);
  }
  if (resolveSiteId(check.target.siteId) !== DEFAULT_SITE_ID) {
    throw new Error("该快照属于其他站点，请在对应站点中恢复");
  }
  const next = clone(state);
  const now = new Date().toISOString();
  const newVersion = siteMaxVersion(next.releases, DEFAULT_SITE_ID) + 1;

  next.restoreBackup = {
    savedAt: now,
    targetVersion: check.target.version,
    site: clone(state.site),
  };

  next.site = {
    ...clone(check.target.site),
    generated: true,
  };

  next.releases.unshift({
    id: `release-${crypto.randomUUID?.() ?? `${Date.now()}-${newVersion}`}`,
    version: newVersion,
    createdAt: now,
    site: clone(next.site),
    products: clone(check.readyProducts),
  });

  const enforced = enforceReleaseStorageLimits(
    next,
    RELEASES_STORAGE_LIMIT,
    LOCAL_STORAGE_BUDGET_UNITS,
    { mode },
  );
  return {
    ...enforced,
    newVersion,
  };
}

/** 回退到最近一次恢复前自动保存的草稿保护副本（U3=A）。 */
export function revertRestoreBackup(state: StudioState): StudioState {
  if (!state.restoreBackup) return state;
  // M2-S6a: state.site is site-default; never apply a sibling's backup to it.
  if (resolveSiteId(state.restoreBackup.siteId) !== DEFAULT_SITE_ID)
    throw new Error("该保护副本属于其他站点，不能回退默认站点草稿");
  const next = clone(state);
  next.site = clone(state.restoreBackup.site);
  delete next.restoreBackup;
  return next;
}

// ===== M2-S6a site-scoped releases & restore =====

/** Highest version among one site's snapshots (omitted siteId = site-default). */
export function siteMaxVersion(releases: Release[], siteId: string): number {
  const id = resolveSiteId(siteId);
  return releases.reduce(
    (max, r) =>
      resolveSiteId(r.siteId) === id && r.version > max ? r.version : max,
    0,
  );
}

export function releasesForSite(state: StudioState, siteId: string): Release[] {
  const id = resolveSiteId(siteId);
  return state.releases.filter((r) => resolveSiteId(r.siteId) === id);
}

export type SiteReleaseResult = {
  state: StudioState;
  outcome: SaveOutcome;
  newVersion: number | null;
};

/** Over budget: the input state comes back unchanged (no snapshot dropped, no edit lost). */
function settleSiteWrite(
  original: StudioState,
  next: StudioState,
  version: number,
): SiteReleaseResult {
  const outcome = budgetSaveOutcome(next);
  return outcome.ok
    ? { state: next, outcome, newVersion: version }
    : { state: original, outcome, newVersion: null };
}

function newSiteReleaseId(version: number): string {
  return `release-${crypto.randomUUID?.() ?? `${Date.now()}-${version}`}`;
}

function requireSite(state: StudioState, siteId: string) {
  const site = findSite(state, siteId);
  if (!site) throw new Error("找不到该站点");
  return site;
}

/** M2-S6b Q3=A: an archived site's draft is read-only until it is restored. */
export const SITE_ARCHIVED_ERROR = "SITE_ARCHIVED: 已归档站点为只读，请先恢复站点";

/**
 * OQ-8=B: a site's flags pruned to `productIds` and the master catalog, or
 * undefined for a legacy site without a metadata record (bytes unchanged).
 */
export function snapshotProductFlags(
  state: StudioState,
  siteId: string,
  productIds: readonly string[],
): SiteProductFlag[] | undefined {
  const meta = findSiteMetadata(state, siteId);
  if (!meta) return undefined;
  return pruneProductFlags(
    meta.productFlags,
    productIds,
    state.products.map((p) => p.id),
  );
}

/**
 * Snapshot one site's draft, tagged with its siteId; master products are read,
 * never changed. A site with S6b metadata snapshots only its effective ready
 * assortment (not excluded, master `ready`) and records its product flags.
 */
export function createSiteRelease(
  state: StudioState,
  siteId: string,
  serverRelease?: ServerReleaseRef,
): SiteReleaseResult {
  const site = requireSite(state, siteId);
  if (site.archived) throw new Error(SITE_ARCHIVED_ERROR);
  const draft = site.draft;
  const meta = findSiteMetadata(state, site.id);
  let productIds: string[];
  if (meta) {
    const ready = new Set(
      state.products.filter((p) => p.status === "ready").map((p) => p.id),
    );
    productIds = effectiveProductIds(draft.productIds, meta.productFlags).filter(
      (id) => ready.has(id),
    );
    if (!draft.generated || !productIds.length)
      throw new Error("请先保存包含已审核商品的站点草稿");
  } else {
    if (!draft.generated || !draft.productIds.length)
      throw new Error("请先保存包含已审核商品的站点草稿");
    if (
      draft.productIds.some(
        (id) => !state.products.some((p) => p.id === id && p.status === "ready"),
      )
    )
      throw new Error("关联商品已变更，请重新审核或生成草稿");
    productIds = draft.productIds;
  }
  const next = clone(state);
  const version = serverRelease?.version ?? siteMaxVersion(next.releases, site.id) + 1;
  if (serverRelease) next.releases = dropSiteRelease(next.releases, site.id, serverRelease.id);
  const flags = snapshotProductFlags(state, site.id, draft.productIds);
  next.releases.unshift({
    id: serverRelease?.id ?? newSiteReleaseId(version),
    version,
    createdAt: serverRelease?.createdAt ?? new Date().toISOString(),
    site: clone(draft),
    products: clone(
      state.products.filter((product) => productIds.includes(product.id)),
    ),
    siteId: site.id,
    ...(flags !== undefined ? { productFlags: flags } : {}),
  });
  return settleSiteWrite(state, next, version);
}

/**
 * M2-S8b Slice 2c: the server's own identity for a release it saved
 * (POST /sites/:id/releases) or appended on restore (POST .../restore).
 */
export type ServerReleaseRef = {
  id: string;
  version: number;
  createdAt?: string;
  /** Role 2 r1 R1: the server's restored draft and flags (POST .../restore), in memory only. */
  draft?: SiteDraft;
  productFlags?: SiteProductFlag[];
};

/** Slice 2c: one entry per release id within a site; other sites' entries are never touched. */
function dropSiteRelease(
  releases: StudioState["releases"],
  siteId: string,
  releaseId: string,
): StudioState["releases"] {
  return releases.filter((r) => !(r.id === releaseId && resolveSiteId(r.siteId) === siteId));
}

/**
 * Restore one site's snapshot: only that site's draft and restore backup change,
 * and a snapshot tagged with that site is appended. Master products and every
 * sibling site's draft, releases and restore backup stay as they were.
 * Slice 2c: with `serverRelease` the appended snapshot carries the server's id/version.
 */
export function restoreSiteRelease(
  state: StudioState,
  siteId: string,
  releaseId: string,
  serverRelease?: ServerReleaseRef,
  /** Role 1 r2 Item 2: the selected server version of a metadata-only (cloud) history row. */
  targetVersion?: number,
): SiteReleaseResult {
  const site = requireSite(state, siteId);
  const found = state.releases.find((r) => r.id === releaseId);
  const target = found && resolveSiteId(found.siteId) === site.id ? found : undefined;
  // Role 1 r2 Item 2: a metadata-only target needs the server's restored draft; the current
  // draft is never substituted, so without it the restore fails cleanly.
  const metadataOnly =
    !found && targetVersion !== undefined && serverRelease?.draft !== undefined;
  if (!target && !metadataOnly) throw new Error("找不到该站点的本地快照版本");
  if (site.archived) throw new Error(SITE_ARCHIVED_ERROR);
  let checkedReady: Product[] = [];
  if (target) {
    const check = checkRestorePreconditions(state, releaseId);
    if (!check.ok) throw new Error(check.reason);
    checkedReady = check.readyProducts;
  }
  const next = clone(state);
  const now = new Date().toISOString();
  const version = serverRelease?.version ?? siteMaxVersion(next.releases, site.id) + 1;
  if (serverRelease) next.releases = dropSiteRelease(next.releases, site.id, serverRelease.id);
  // OQ-8=B: the prior draft's flags go into the restore backup; the restored
  // selection takes the snapshot's flags (legacy snapshot = assigned/false).
  const priorFlags = snapshotProductFlags(state, site.id, site.draft.productIds);
  // Role 2 r1 R1: a cloud restore takes the server's restored draft/flags, never a
  // synthesized (post-reload / other-client) snapshot's stale local draft.
  const serverDraft = serverRelease?.draft;
  const restoredFlags = findSiteMetadata(state, site.id)
    ? pruneProductFlags(
        serverDraft && serverRelease?.productFlags ? serverRelease.productFlags : target?.productFlags,
        (serverDraft ?? target?.site)?.productIds ?? [],
        state.products.map((p) => p.id),
      )
    : undefined;
  const backup = {
    savedAt: now,
    targetVersion: target?.version ?? targetVersion ?? 0,
    site: clone(site.draft),
    siteId: site.id,
    ...(priorFlags !== undefined ? { productFlags: priorFlags } : {}),
  };
  if (restoredFlags !== undefined) {
    const meta = next.siteMetadata?.find((m) => m.siteId === site.id);
    if (meta) meta.productFlags = clone(restoredFlags);
  }
  const sourceDraft = serverDraft ?? target?.site;
  if (!sourceDraft) throw new Error("找不到该站点的本地快照版本");
  const restored: SiteDraft = { ...clone(sourceDraft), generated: true };
  if (site.id === DEFAULT_SITE_ID) {
    next.restoreBackup = backup;
    next.site = restored;
  } else {
    next.restoreBackupsBySite = {
      ...(next.restoreBackupsBySite ?? {}),
      [site.id]: backup,
    };
    const entry = next.sites?.find((s) => s.id === site.id);
    if (entry) entry.draft = restored;
  }
  const restoredPool = serverDraft
    ? state.products.filter((p) => p.status === "ready" && restored.productIds.includes(p.id))
    : checkedReady;
  // OQ-8=B: like createSiteRelease, a flagged snapshot holds only the effective ready assortment.
  const effective =
    restoredFlags !== undefined
      ? new Set(effectiveProductIds(restored.productIds, restoredFlags))
      : undefined;
  next.releases.unshift({
    id: serverRelease?.id ?? newSiteReleaseId(version),
    version,
    createdAt: serverRelease?.createdAt ?? now,
    site: clone(restored),
    products: clone(
      effective
        ? restoredPool.filter((p) => effective.has(p.id))
        : restoredPool,
    ),
    siteId: site.id,
    ...(restoredFlags !== undefined ? { productFlags: clone(restoredFlags) } : {}),
  });
  return settleSiteWrite(state, next, version);
}

// ===== M2-S8b F2: per-site restore backup =====

/** The restore backup that belongs to one site (site-default reads state.restoreBackup). */
export function restoreBackupForSite(
  state: StudioState,
  siteId: string,
): RestoreBackup | undefined {
  const id = resolveSiteId(siteId);
  if (id === DEFAULT_SITE_ID) {
    const backup = state.restoreBackup;
    return backup && resolveSiteId(backup.siteId) === DEFAULT_SITE_ID ? backup : undefined;
  }
  return state.restoreBackupsBySite?.[id];
}

/**
 * Revert one site's draft to its restore backup. site-default keeps the legacy
 * revertRestoreBackup; a sibling reverts only its own draft (and stored product
 * flags), so state.site, master products and every other site stay as they were.
 */
export function revertSiteRestoreBackup(
  state: StudioState,
  siteId: string,
): StudioState {
  const id = resolveSiteId(siteId);
  if (id === DEFAULT_SITE_ID) return revertRestoreBackup(state);
  const backup = state.restoreBackupsBySite?.[id];
  if (!backup) return state;
  const site = requireSite(state, id);
  if (site.archived) throw new Error(SITE_ARCHIVED_ERROR);
  const next = clone(state);
  const entry = next.sites?.find((s) => s.id === id);
  if (!entry) throw new Error("找不到该站点");
  entry.draft = clone(backup.site);
  if (backup.productFlags !== undefined) {
    const meta = next.siteMetadata?.find((m) => m.siteId === id);
    if (meta) meta.productFlags = clone(backup.productFlags);
  }
  const rest = { ...(next.restoreBackupsBySite ?? {}) };
  delete rest[id];
  next.restoreBackupsBySite = rest;
  return next;
}
