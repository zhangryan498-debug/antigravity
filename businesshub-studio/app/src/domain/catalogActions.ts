// O7 商品归档/删除与批量审核（#26 规格 businesshub-o7-catalog-actions-spec.md）。
// 纯函数领域层：所有动作返回新状态，不修改入参；落盘由 UI 一次 saveState 完成，
// 存储失败时整批 0 变化（R8/R10）。有效口径来自 #39 观澜 seq25 本人交接：
// D1=A 仅未引用可二次确认删除/会话内可撤销/刷新不可恢复无回收站/被引用禁物理删除；
// D2 被引用禁物理删除；D3 归档默认隐藏数据保留快照完整无恢复入口；D4 全选仅当前页当前筛选；
// D5 保留关联任务不级联；D6 批量沿用单件语义（描述＋SEO 齐全 draft 可直审 ready）。
import type { Product, StudioState } from "./model";

export type CatalogActionKind = "archive" | "delete" | "approve";

/** 单件结果条目（含商品名/SKU 与原因，供确认层与报告逐件列明，R4/R7）。 */
export interface CatalogItemResult {
  id: string;
  name: string;
  sku: string;
  reason: string;
}

/** 商品引用情况（规格 §2）：①当前草稿 site.productIds；②历史 releases。 */
export interface ProductReference {
  /** 被当前站点草稿选择集引用。 */
  draft: boolean;
  /** 引用该商品的历史版本号（升序，含 releases[].products 与 releases[].site.productIds）。 */
  releaseVersions: number[];
}

export interface ApproveReport {
  /** 置 ready 的成功项。 */
  success: CatalogItemResult[];
  /** 幂等跳过（已 ready）或缺内容/已归档项，逐项给原因。 */
  skipped: CatalogItemResult[];
  /** 校验异常项（商品不存在等），可只重试失败项。 */
  failed: CatalogItemResult[];
}

export interface ApproveResult {
  state: StudioState;
  report: ApproveReport;
}

export interface ArchiveResult {
  state: StudioState;
  archived: CatalogItemResult[];
  /** 归档时同步从当前草稿选择集移除的商品 id（R3，提示需重新生成）。 */
  removedFromDraft: string[];
}

export interface DeleteResult {
  state: StudioState;
  deleted: CatalogItemResult[];
  /** 被引用而拒绝物理删除的商品（R2），含引用来源原因。 */
  blocked: CatalogItemResult[];
}

/** UI 一次落盘后的回执（存储失败 ok=false整批0变化，R10）；供 Catalog 展示报告/错误条。 */
export interface CatalogApplyResult {
  ok: boolean;
  error?: string;
  approve?: ApproveReport;
  archived?: CatalogItemResult[];
  removedFromDraft?: string[];
  deleted?: CatalogItemResult[];
  blocked?: CatalogItemResult[];
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function itemResult(product: Product, reason: string): CatalogItemResult {
  return { id: product.id, name: product.name, sku: product.sku, reason };
}

/** 计算商品引用情况（规格 §2 引用定义①②）。任务关联（dedupeKey）不构成引用（R17）。 */
export function getProductReference(
  state: StudioState,
  id: string,
): ProductReference {
  const draft = state.site.productIds.includes(id);
  const versions = new Set<number>();
  for (const release of state.releases) {
    if (
      release.products.some((p) => p.id === id) ||
      release.site.productIds.includes(id)
    ) {
      versions.add(release.version);
    }
  }
  return {
    draft,
    releaseVersions: [...versions].sort((a, b) => a - b),
  };
}

/** 是否被当前草稿或历史版本引用（被引用禁物理删除，R2）。 */
export function isReferenced(state: StudioState, id: string): boolean {
  const ref = getProductReference(state, id);
  return ref.draft || ref.releaseVersions.length > 0;
}

/** 引用来源的人类可读描述（含具体版本号，R4：不得只说「被引用」）。 */
export function referenceDescription(state: StudioState, id: string): string {
  const ref = getProductReference(state, id);
  const parts: string[] = [];
  if (ref.draft) parts.push("当前站点草稿");
  for (const version of ref.releaseVersions) parts.push(`历史版本 ${version}`);
  return parts.join("、");
}

/** 单件审核前置预判（沿用 approveProduct 语义：描述与 SEO 标题非空，D6）。 */
export function approvePrecheck(product: Product): {
  ok: boolean;
  reason: string;
} {
  if (product.status === "ready")
    return { ok: false, reason: "已审核，幂等跳过" };
  if (product.status === "archived")
    return { ok: false, reason: "已归档，不参与审核" };
  if (!product.description.trim() || !product.seoTitle.trim())
    return { ok: false, reason: "缺少商品描述或 SEO 标题" };
  return { ok: true, reason: "" };
}

/**
 * 批量审核（R5…R8）：逐条前置校验，通过者置 ready；已 ready 幂等跳过、缺内容跳过，
 * 逐项给原因；整批一次返回新状态（UI 一次落盘，失败 0 变化）。同批重复提交状态不变。
 */
export function bulkApprove(state: StudioState, ids: string[]): ApproveResult {
  const next = clone(state);
  const report: ApproveReport = { success: [], skipped: [], failed: [] };
  const now = new Date().toISOString();
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue; // 同批去重，幂等（R8）
    seen.add(id);
    const product = next.products.find((p) => p.id === id);
    if (!product) {
      report.failed.push({ id, name: id, sku: "", reason: "商品不存在" });
      continue;
    }
    const precheck = approvePrecheck(product);
    if (!precheck.ok) {
      report.skipped.push(itemResult(product, precheck.reason));
      continue;
    }
    product.status = "ready";
    product.updatedAt = now;
    report.success.push(itemResult(product, "已审核"));
  }
  return { state: next, report };
}

/**
 * 归档（R1/R3）：status 置 archived，退出活跃目录；历史快照深拷贝独立、逐字不变；
 * 若已在当前草稿选择集中，同步移除并记录（R3，提示需重新生成，不自动重新发布）。
 * 被引用商品可归档（R3）；关联任务保留不级联（R17/D5）。
 */
export function archiveProducts(
  state: StudioState,
  ids: string[],
): ArchiveResult {
  const next = clone(state);
  const archived: CatalogItemResult[] = [];
  const removedFromDraft: string[] = [];
  const now = new Date().toISOString();
  const idSet = new Set(ids);
  for (const product of next.products) {
    if (!idSet.has(product.id) || product.status === "archived") continue;
    product.status = "archived";
    product.updatedAt = now;
    archived.push(itemResult(product, "已归档"));
  }
  const archivedIds = new Set(archived.map((a) => a.id));
  if (archivedIds.size > 0) {
    const before = next.site.productIds.length;
    next.site.productIds = next.site.productIds.filter(
      (id) => !archivedIds.has(id),
    );
    if (next.site.productIds.length !== before) {
      for (const id of ids) {
        if (archivedIds.has(id) && state.site.productIds.includes(id))
          removedFromDraft.push(id);
      }
    }
  }
  return { state: next, archived, removedFromDraft };
}

/**
 * 删除（R1/R2/R4）：仅未被任何引用（草稿或历史版本）的商品可从 products 移除；
 * 被引用商品拒绝物理删除并给引用来源（R2/R4）。关联任务保留不级联（R17/D5）。
 * 会话内可撤销由 UI 快照实现；刷新后不可恢复（D1=A，无回收站）。
 */
export function deleteProducts(state: StudioState, ids: string[]): DeleteResult {
  const next = clone(state);
  const deleted: CatalogItemResult[] = [];
  const blocked: CatalogItemResult[] = [];
  const removable = new Set<string>();
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const product = next.products.find((p) => p.id === id);
    if (!product) continue;
    if (isReferenced(state, id)) {
      blocked.push(
        itemResult(product, `被${referenceDescription(state, id)}引用，禁止物理删除`),
      );
      continue;
    }
    removable.add(id);
    deleted.push(itemResult(product, "已删除"));
  }
  if (removable.size > 0) {
    next.products = next.products.filter((p) => !removable.has(p.id));
  }
  return { state: next, deleted, blocked };
}
