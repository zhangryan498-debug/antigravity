import { createSeed } from "./seed";
import { normalizeMediaOrder } from "./productImages";
import {
  enforceReleaseStorageLimits,
  LOCAL_STORAGE_BUDGET_UNITS,
  RELEASES_STORAGE_LIMIT,
  releaseSaveOutcome,
  budgetSaveOutcome,
  LOCAL_BUDGET_REFUSED_ERROR,
  siteMaxVersion,
  SITE_ARCHIVED_ERROR,
  type ReleaseHistoryMode,
} from "./releaseHistory";
import type { SaveOutcome } from "./saveOutcome";
import {
  delistListing,
  listingBlockers,
  listingTaskKey,
  listingTickDue,
  planListingTask,
  reconcileListing,
  relistListing,
  replaceListingSource,
  vetoedSiteIds,
  type ListingBlocker,
  type ListingFields,
  type ListingTaskPlan,
} from "./siteReconciler";
import {
  DEFAULT_SITE_ID,
  RESERVED_SITE_SLUGS,
  checkSiteCapacity,
  effectiveProductIds,
  findSiteMetadata,
  isSiteArchived,
  isValidSiteSlug,
  listSites,
  pruneProductFlags,
  savedReleaseCount,
  siteEntrySchema,
  siteLifecycleStatus,
  type SiteLocalMetadata,
  type SiteProductFlag,
  findSite,
  isSiteReady,
  listActiveSites,
  normalizeLocalState,
  pendingSiteSaveSchema,
  resolveSiteId,
  type PendingSiteSave,
  onboardingSchema,
  productInputSchema,
  siteSchema,
  stateSchema,
  taskInputSchema,
  type OnboardingState,
  type ProductInput,
  type SiteDraft,
  type StudioState,
  type Task,
  type TaskInput,
  type TaskTransition,
  type WorkflowConfig,
} from "./model";

const STORAGE_KEY = "businesshub-studio:v1";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function loadState(): StudioState {
  if (typeof window === "undefined") return createSeed();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeed();
    const parsed = stateSchema.safeParse(JSON.parse(raw));
    return parsed.success ? normalizeLocalState(parsed.data) : createSeed();
  } catch {
    return createSeed();
  }
}

/**
 * M2-S6a: checks the serialized size against LOCAL_STORAGE_BUDGET_UNITS before
 * writing. Over budget it throws LOCAL_BUDGET_REFUSED_ERROR without writing, so
 * attemptSave callers keep the stored copy and the in-memory edit.
 */
export function saveState(
  state: StudioState,
  now: string = new Date().toISOString(),
): void {
  if (typeof window === "undefined") return;
  // M2-S6b: drop flags orphaned by a draft or catalog edit so the stored file
  // always passes stateSchema reference validation on the next load. A state
  // carrying siteMetadata or listingSource is reconciled first (A1 L103-109),
  // so the committed copy always holds its listing transition; a pure legacy
  // state keeps its exact bytes.
  const committed = reconcileIfTracked(state, now);
  const serialized = JSON.stringify(committed);
  if (serialized.length > LOCAL_STORAGE_BUDGET_UNITS)
    throw new Error(LOCAL_BUDGET_REFUSED_ERROR);
  window.localStorage.setItem(STORAGE_KEY, serialized);
}

export function clearState(): StudioState {
  const seed = createSeed();
  try {
    if (typeof window !== "undefined")
      window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* Memory-only mode. */
  }
  return seed;
}

export const LOW_STOCK_THRESHOLD = 10;
export const RUNS_STORAGE_LIMIT = 50;
export const RUNS_DISPLAY_LIMIT = 12;

export function getLowStockThreshold(state: StudioState): number {
  const flow = state.workflows.find((w) => w.id === "stock");
  const custom = flow?.config?.lowStockThreshold;
  return typeof custom === "number" && custom >= 1
    ? custom
    : LOW_STOCK_THRESHOLD;
}

export function stockRuleDescription(threshold = LOW_STOCK_THRESHOLD): string {
  return `库存低于 ${threshold} 时创建补货任务；不修改价格或库存。`;
}

/**
 * P1-B 自动核销：当商品已补货达标、文案与 SEO 已补齐、或站点草稿已关联商品时，
 * 自动将关联的未完成自动化任务标记为已完成（done），并记录 autoResolvedAt。
 * 若无任何命中任务则返回原引用，不产生额外变更。
 */
export function autoResolveTasks(state: StudioState): {
  state: StudioState;
  resolvedCount: number;
} {
  const threshold = getLowStockThreshold(state);
  let resolvedCount = 0;
  const now = new Date().toISOString();
  let next: StudioState | null = null;

  state.tasks.forEach((task, idx) => {
    if (task.state === "done" || !task.dedupeKey) return;
    let shouldResolve = false;

    if (
      task.dedupeKey.startsWith("stock-") ||
      task.dedupeKey.startsWith("stock:")
    ) {
      const pid = task.dedupeKey.slice(6);
      const prod = state.products.find((p) => p.id === pid);
      if (!prod || prod.status === "archived" || prod.stock >= threshold) {
        shouldResolve = true;
      }
    } else if (
      task.dedupeKey.startsWith("content-") ||
      task.dedupeKey.startsWith("content:")
    ) {
      const pid = task.dedupeKey.slice(8);
      const prod = state.products.find((p) => p.id === pid);
      if (
        !prod ||
        prod.status === "archived" ||
        (prod.description.trim().length > 0 && prod.seoTitle.trim().length > 0)
      ) {
        shouldResolve = true;
      }
    } else if (readinessTaskSiteId(task.dedupeKey) !== undefined) {
      // M2-S6a: legacy "readiness" / "readiness:site" alias site-default.
      const site = findSite(state, readinessTaskSiteId(task.dedupeKey));
      if (!site || site.archived || isSiteReady(site.draft)) {
        shouldResolve = true;
      }
    }

    if (shouldResolve) {
      if (!next) next = clone(state);
      next.tasks[idx].state = "done";
      next.tasks[idx].autoResolvedAt = now;
      resolvedCount += 1;
    }
  });

  return { state: next ?? state, resolvedCount };
}

/**
 * 更新自动化规则配置（如自定义低库存阈值、数据变更自动巡检开关）
 */
export function updateWorkflowConfig(
  state: StudioState,
  id: "stock" | "content" | "readiness",
  patch: Partial<WorkflowConfig>,
): StudioState {
  const next = clone(state);
  const flow = next.workflows.find((item) => item.id === id);
  if (!flow) return state;
  const merged: WorkflowConfig = {
    ...(flow.config ?? {}),
    ...patch,
  };
  if (merged.lowStockThreshold !== undefined) {
    merged.lowStockThreshold = Math.max(
      1,
      Math.min(10_000, Math.round(merged.lowStockThreshold)),
    );
  }
  flow.config = merged;
  if (id === "stock" && merged.lowStockThreshold !== undefined) {
    flow.description = stockRuleDescription(merged.lowStockThreshold);
  }
  return next;
}

/**
 * 当任意规则开启了 autoRunOnChange（数据变更自动巡检）时，在目录/站点变更后自动触发对应规则
 */
export function runEventDrivenWorkflows(
  state: StudioState,
  now: string = new Date().toISOString(),
): StudioState {
  let current = autoResolveTasks(state).state;
  for (const wf of current.workflows) {
    if (wf.enabled && wf.config?.autoRunOnChange) {
      current = runWorkflow(current, wf.id, "event");
    }
  }
  return reconcileIfTracked(current, now);
}

export function updateProduct(
  state: StudioState,
  id: string,
  input: ProductInput,
  now: string = new Date().toISOString(),
): StudioState {
  input = productInputSchema.parse(input);
  if (state.products.some((p) => p.id !== id && p.sku === input.sku))
    throw new Error("SKU 已存在");
  const next = clone(state);
  const product = next.products.find((item) => item.id === id);
  if (!product) return state;
  const { media, ...rest } = input;
  Object.assign(product, rest, {
    status: "review",
    updatedAt: now,
  });
  if (media !== undefined) {
    if (media.length > 0) product.media = normalizeMediaOrder(media);
    else delete product.media;
  }
  return reconcileIfTracked(next, now);
}

export function addProduct(
  state: StudioState,
  input: ProductInput,
): StudioState {
  input = productInputSchema.parse(input);
  if (state.products.some((p) => p.sku === input.sku))
    throw new Error("SKU 已存在");
  const next = clone(state);
  const now = new Date().toISOString();
  const { media, ...rest } = input;
  next.products.unshift({
    ...rest,
    ...(media && media.length > 0 ? { media: normalizeMediaOrder(media) } : {}),
    id: `p-${crypto.randomUUID?.() ?? Date.now()}`,
    status: "draft",
    updatedAt: now,
    palette: "sand",
  });
  return next;
}

export function bulkImport(
  state: StudioState,
  inputs: ProductInput[],
): StudioState {
  const next = clone(state);
  const seen = new Set(next.products.map((p) => p.sku));
  const now = new Date().toISOString();
  const added: StudioState["products"] = [];
  for (const input of inputs) {
    const parsed = productInputSchema.parse(input);
    if (seen.has(parsed.sku)) continue;
    seen.add(parsed.sku);
    added.push({
      ...parsed,
      id: `p-${crypto.randomUUID?.() ?? Date.now()}`,
      status: "draft",
      updatedAt: now,
      palette: "sand",
    });
  }
  next.products = [...added, ...next.products];
  return next;
}

export function approveProduct(
  state: StudioState,
  id: string,
  now: string = new Date().toISOString(),
): StudioState {
  const product = state.products.find((p) => p.id === id);
  if (!product || !product.description.trim() || !product.seoTitle.trim())
    throw new Error("审核前请补齐商品描述与 SEO 标题");
  return reconcileIfTracked(
    {
      ...state,
      products: state.products.map((p) =>
        p.id === id ? { ...p, status: "ready", updatedAt: now } : p,
      ),
    },
    now,
  );
}

export function generateSite(
  state: StudioState,
  draft: SiteDraft,
  now: string = new Date().toISOString(),
): StudioState {
  const next = clone(state);
  siteSchema.parse(draft);
  const ready = next.products.filter((product) => product.status === "ready");
  const requested = Array.isArray(draft.productIds) ? draft.productIds : [];
  const wanted = requested.length ? new Set(requested) : null;
  const productIds = (wanted
    ? ready.filter((product) => wanted.has(product.id))
    : ready
  ).map((product) => product.id);
  if (!productIds.length)
    throw new Error("请至少选择一件已审核商品");
  next.site = { ...draft, generated: true, productIds };
  if (
    !next.tasks.some(
      (task) =>
        task.dedupeKey === `site-review-${draft.template}` &&
        task.state !== "done",
    )
  )
    next.tasks.unshift({
      id: crypto.randomUUID(),
      title: "审核模板生成的首页内容",
      source: "站点生成",
      state: "todo",
      priority: "high",
      dedupeKey: `site-review-${draft.template}`,
      linkedView: "site",
    });
  return reconcileIfTracked(next, now);
}

export function toggleWorkflow(state: StudioState, id: string): StudioState {
  const next = clone(state);
  const flow = next.workflows.find((item) => item.id === id);
  if (flow) flow.enabled = !flow.enabled;
  return next;
}

function newRunId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `run-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function recordFailedRun(
  state: StudioState,
  workflowId: string,
  reason: string,
): StudioState {
  const next = clone(state);
  const flow = next.workflows.find((item) => item.id === workflowId);
  const now = new Date().toISOString();
  next.runs.unshift({
    id: newRunId(),
    workflowId,
    title: flow?.name ?? workflowId,
    createdAt: now,
    finishedAt: now,
    status: "failed",
    createdTasks: 0,
    taskIds: [],
    failedReason: reason,
  });
  next.runs = next.runs.slice(0, RUNS_STORAGE_LIMIT);
  return next;
}

export function runWorkflow(
  state: StudioState,
  id: string,
  triggerSource?: "manual" | "event" | "scheduler",
): StudioState {
  const flow = state.workflows.find((item) => item.id === id);
  if (!flow || !flow.enabled) return state;
  const next = clone(state);
  const now = new Date().toISOString();
  const threshold = getLowStockThreshold(next);
  const activeProducts = next.products.filter((p) => p.status !== "archived");
  const readinessSites = listActiveSites(next);
  const scannedCount =
    id === "readiness" ? readinessSites.length : activeProducts.length;
  let createdTasks = 0;
  let dedupedCount = 0;
  const taskIds: string[] = [];
  // M2-S6b Role 1 R3 item 2: default and sibling readiness outcomes are kept
  // apart so a sibling-only run is never credited to site-default.
  let defaultScanned = false;
  let defaultCreated = false;
  let defaultDeduped = false;
  const siblingOutcomeSiteIds = new Set<string>();
  const pushTask = (task: Task) => {
    next.tasks.unshift(task);
    taskIds.push(task.id);
    createdTasks += 1;
  };
  try {
    if (id === "stock") {
      activeProducts
        .filter((product) => product.stock < threshold)
        .forEach((product) => {
          const dedupeKey = `stock-${product.id}`;
          if (
            next.tasks.some(
              (task) =>
                (task.dedupeKey === dedupeKey ||
                  task.dedupeKey === `stock:${product.id}`) &&
                task.state !== "done",
            )
          ) {
            dedupedCount += 1;
            return;
          }
          pushTask({
            id: `task-${Date.now()}-${product.id}`,
            title: `补货：${product.name}`,
            source: flow.name,
            state: "todo",
            priority: "high",
            dedupeKey,
            linkedProductId: product.id,
            linkedView: "products",
          });
        });
    }
    if (id === "content") {
      activeProducts
        .filter((product) => !product.description || !product.seoTitle)
        .forEach((product) => {
          const dedupeKey = `content-${product.id}`;
          if (
            next.tasks.some(
              (task) =>
                (task.dedupeKey === dedupeKey ||
                  task.dedupeKey === `content:${product.id}`) &&
                task.state !== "done",
            )
          ) {
            dedupedCount += 1;
            return;
          }
          pushTask({
            id: `task-${Date.now()}-${product.id}`,
            title: `补全内容：${product.name}`,
            source: flow.name,
            state: "todo",
            priority: "normal",
            dedupeKey,
            linkedProductId: product.id,
            linkedView: "products",
          });
        });
    }
    if (id === "readiness") {
      // M2-S6a §3.6: one inspection per active site. Every new task, including
      // on a pure v1 workspace, uses the canonical "readiness:site:<siteId>"
      // key; legacy "readiness" / "readiness:site" tasks still dedupe and
      // auto-resolve as aliases of site-default.
      const multiSite = next.sites !== undefined;
      defaultScanned = readinessSites.some((site) => site.id === DEFAULT_SITE_ID);
      readinessSites
        .filter((site) => !isSiteReady(site.draft))
        .forEach((site) => {
          const aliases = readinessDedupeKeys(site.id);
          if (
            next.tasks.some(
              (task) =>
                task.dedupeKey !== undefined &&
                aliases.includes(task.dedupeKey) &&
                task.state !== "done",
            )
          ) {
            dedupedCount += 1;
            if (site.id === DEFAULT_SITE_ID) defaultDeduped = true;
            else siblingOutcomeSiteIds.add(site.id);
            return;
          }
          const singleSiteTitle = !multiSite && site.id === DEFAULT_SITE_ID;
          if (site.id === DEFAULT_SITE_ID) defaultCreated = true;
          else siblingOutcomeSiteIds.add(site.id);
          pushTask({
            id: crypto.randomUUID(),
            title: singleSiteTitle
              ? "生成站点草稿并关联已审核商品"
              : `生成站点草稿并关联已审核商品（${site.slug}）`,
            source: flow.name,
            state: "todo",
            priority: "high",
            dedupeKey: readinessSiteKey(site.id),
            linkedSiteId: site.id,
            linkedView: "site",
          });
        });
    }
  } catch {
    return recordFailedRun(
      state,
      id,
      "规则执行出现意外异常，本次未写入任何任务，请重试",
    );
  }
  // M2-S6b Role 1 R3 item 2: on a multi-site state, a readiness run whose only
  // outcomes (created or deduped) were siblings', or that never scanned
  // site-default, names a sibling so the legacy upload drops it.
  const siblingOnlyReadiness =
    id === "readiness" &&
    next.sites !== undefined &&
    ((!defaultCreated && !defaultDeduped && siblingOutcomeSiteIds.size > 0) || !defaultScanned);
  const readinessSiblingTag = siblingOnlyReadiness
    ? ([...siblingOutcomeSiteIds][0] ?? readinessSites.find((site) => site.id !== DEFAULT_SITE_ID)?.id)
    : undefined;
  // M2-S6b Role 1 R4 item 2: when site-default itself deduped in a multi-site
  // run that created nothing, that scan-time fact is kept on the run, so the
  // legacy upload never infers it from later task state. Pure v1 runs (no
  // sites) never get the key and keep their bytes.
  const defaultDedupeEvidence =
    id === "readiness" && next.sites !== undefined && defaultDeduped && !defaultCreated && taskIds.length === 0;
  next.runs.unshift({
    id: newRunId(),
    workflowId: id,
    title: flow.name,
    createdAt: now,
    finishedAt: new Date().toISOString(),
    status: "success",
    createdTasks,
    scannedCount,
    dedupedCount,
    failedCount: 0,
    taskIds,
    ...(triggerSource ? { triggerSource } : {}),
    ...(readinessSiblingTag !== undefined ? { linkedSiteId: readinessSiblingTag } : {}),
    ...(defaultDedupeEvidence ? { dedupeKey: readinessSiteKey(DEFAULT_SITE_ID) } : {}),
  });
  next.runs = next.runs.slice(0, RUNS_STORAGE_LIMIT);
  return next;
}

export function createRelease(state: StudioState): StudioState {
  return createReleaseWithOutcome(state, "local").state;
}

/**
 * U-01: creates a new newest-first snapshot. In "cloud" mode existing releases
 * are never dropped; if the result exceeds the local budget the outcome is a
 * save failure (callers must not save or report success).
 */
export function createReleaseWithOutcome(
  state: StudioState,
  mode: ReleaseHistoryMode,
): { state: StudioState; outcome: SaveOutcome } {
  if (!state.site.generated || !state.site.productIds.length)
    throw new Error("请先保存包含已审核商品的站点草稿");
  if (
    state.site.productIds.some(
      (id) => !state.products.some((p) => p.id === id && p.status === "ready"),
    )
  )
    throw new Error("关联商品已变更，请重新审核或生成草稿");
  const next = clone(state);
  const version = siteMaxVersion(next.releases, DEFAULT_SITE_ID) + 1;
  // OQ-8=B: record flags only when site-default has S6b metadata (legacy bytes unchanged).
  const meta = findSiteMetadata(state, DEFAULT_SITE_ID);
  const flags = meta
    ? pruneProductFlags(
        meta.productFlags,
        state.site.productIds,
        state.products.map((p) => p.id),
      )
    : undefined;
  next.releases.unshift({
    id: `release-${crypto.randomUUID?.() ?? `${Date.now()}-${version}`}`,
    version,
    createdAt: new Date().toISOString(),
    site: clone(next.site),
    products: clone(
      next.products.filter((product) =>
        next.site.productIds.includes(product.id),
      ),
    ),
    ...(flags !== undefined ? { productFlags: flags } : {}),
  });
  next.site.generated = true;
  const enforced = enforceReleaseStorageLimits(
    next,
    RELEASES_STORAGE_LIMIT,
    LOCAL_STORAGE_BUDGET_UNITS,
    { mode },
  );
  return { state: enforced.state, outcome: releaseSaveOutcome(enforced) };
}

export function markOnboarding(
  state: StudioState,
  patch: Partial<OnboardingState>,
): StudioState {
  const next = clone(state);
  const now = new Date().toISOString();
  const merged: OnboardingState = {
    ...(next.onboarding ?? {}),
    ...patch,
  };
  if (!merged.seenAt) merged.seenAt = now;
  next.onboarding = onboardingSchema.parse(merged);
  return next;
}

export function dismissOnboarding(
  state: StudioState,
  now = new Date().toISOString(),
): StudioState {
  return markOnboarding(state, {
    seenAt: state.onboarding?.seenAt ?? now,
    dismissedAt: now,
  });
}

export function restartOnboarding(
  state: StudioState,
  now = new Date().toISOString(),
): StudioState {
  const next = clone(state);
  const current: OnboardingState = {
    ...(next.onboarding ?? {}),
    seenAt: next.onboarding?.seenAt ?? now,
  };
  delete current.dismissedAt;
  delete current.completedAt;
  next.onboarding = onboardingSchema.parse(current);
  return next;
}

export function normalizeDueAt(value?: string): string | undefined {
  const raw = (value ?? "").trim();
  if (!raw) return undefined;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) throw new Error("截止时间格式非法");
  return parsed.toISOString();
}

export function addTask(state: StudioState, input: TaskInput): StudioState {
  const parsed = taskInputSchema.parse(input);
  const dueAt = normalizeDueAt(parsed.dueAt);
  const next = clone(state);
  const task: Task = {
    id: `task-${crypto.randomUUID?.() ?? Date.now()}`,
    title: parsed.title,
    source: "手动创建",
    state: "todo",
    priority: "normal",
    ...(parsed.assignee ? { assignee: parsed.assignee } : {}),
    ...(dueAt ? { dueAt } : {}),
    ...(parsed.description ? { description: parsed.description } : {}),
  };
  next.tasks.unshift(task);
  return next;
}

export function transitionTask(
  state: StudioState,
  id: string,
  action: TaskTransition,
): StudioState {
  const task = state.tasks.find((t) => t.id === id);
  if (!task) return state;
  let nextState: Task["state"] | null = null;
  if (action === "advance") {
    if (task.state === "todo") nextState = "doing";
    else if (task.state === "doing") nextState = "done";
  } else if (action === "back") {
    if (task.state === "doing") nextState = "todo";
  } else if (action === "reopen") {
    if (task.state === "done") nextState = "todo";
  }
  if (nextState === null) return state;
  const next = clone(state);
  const target = next.tasks.find((t) => t.id === id);
  if (target) target.state = nextState;
  return next;
}

export function updateTaskMeta(
  state: StudioState,
  id: string,
  patch: { assignee?: string; dueAt?: string; description?: string },
): StudioState {
  const task = state.tasks.find((t) => t.id === id);
  if (!task) return state;
  const assignee =
    patch.assignee === undefined
      ? task.assignee
      : patch.assignee.trim() || undefined;
  if (assignee && assignee.length > 40) throw new Error("负责人最多 40 个字符");
  const description =
    patch.description === undefined
      ? task.description
      : patch.description || undefined;
  if (description && description.length > 1000)
    throw new Error("描述最多 1000 个字符");
  const dueAt =
    patch.dueAt === undefined ? task.dueAt : normalizeDueAt(patch.dueAt);
  const next = clone(state);
  const target = next.tasks.find((t) => t.id === id);
  if (!target) return state;
  if (assignee === undefined) delete target.assignee;
  else target.assignee = assignee;
  if (dueAt === undefined) delete target.dueAt;
  else target.dueAt = dueAt;
  if (description === undefined) delete target.description;
  else target.description = description;
  return next;
}

// ===== M2-S6a local multi-site: readiness keys, partitions, budget-checked saves =====

/** Legacy local ("readiness") and server ("readiness:site") keys alias "readiness:site:site-default". */
export const LEGACY_READINESS_KEYS: readonly string[] = [
  "readiness",
  "readiness:site",
];
export const READINESS_SITE_PREFIX = "readiness:site:";

export function readinessSiteKey(siteId: string): string {
  return `${READINESS_SITE_PREFIX}${resolveSiteId(siteId)}`;
}

/** Every open key that counts as this site's readiness task. */
export function readinessDedupeKeys(siteId: string): string[] {
  const id = resolveSiteId(siteId);
  return id === DEFAULT_SITE_ID
    ? [readinessSiteKey(id), ...LEGACY_READINESS_KEYS]
    : [readinessSiteKey(id)];
}

/** The site a readiness task tracks, or undefined for any other task. */
export function readinessTaskSiteId(dedupeKey: string): string | undefined {
  if (LEGACY_READINESS_KEYS.includes(dedupeKey)) return DEFAULT_SITE_ID;
  if (dedupeKey.startsWith(READINESS_SITE_PREFIX))
    return resolveSiteId(dedupeKey.slice(READINESS_SITE_PREFIX.length));
  return undefined;
}

/**
 * Replace one site's draft; a sibling write never touches `state.site`.
 * M2-S6b A1 L44/L103-109: a metadata-bearing state reconciles immediately, so
 * an eligibility loss takes the OQ-4=B hold before anything can persist it.
 * A legacy state without siteMetadata/listingSource gains no metadata.
 */
export function updateSiteDraft(
  state: StudioState,
  siteId: string,
  draft: SiteDraft,
  now: string = new Date().toISOString(),
): StudioState {
  const id = resolveSiteId(siteId);
  // M2-S6b Q3=A: an archived site's draft is read-only (state stays unchanged).
  if (isSiteArchived(state, id)) throw new Error(SITE_ARCHIVED_ERROR);
  const parsed = siteSchema.parse(draft);
  const next = clone(state);
  if (id === DEFAULT_SITE_ID) {
    next.site = parsed;
  } else {
    const entry = next.sites?.find((site) => site.id === id);
    if (!entry) throw new Error("找不到该站点");
    entry.draft = parsed;
  }
  // OQ-8=B: deselecting prunes the product's flag, so re-adding starts fresh.
  return reconcileIfTracked(pruneSiteMetadataReferences(next), now);
}

// ===== M2-S6b local site metadata, listing reconciliation and lifecycle =====

export type SiteCommandCode =
  | "SITE_LIMIT_EXCEEDED"
  | "SITE_NOT_FOUND"
  | "SITE_ARCHIVED"
  | "SITE_ID_TAKEN"
  | "SITE_SLUG_TAKEN"
  | "VALIDATION_FAILED"
  | "PERMISSION_DENIED"
  | "VERSION_CONFLICT"
  | "SITE_ALREADY_LISTED"
  | "SITE_NOT_ELIGIBLE_FOR_LISTING";

/** A refused command returns the input state itself: nothing is mutated. */
export type SiteCommandResult =
  | { ok: true; state: StudioState }
  | { ok: false; code: SiteCommandCode; state: StudioState; blockers?: ListingBlocker[] };

function refused(
  state: StudioState,
  code: SiteCommandCode,
  blockers?: ListingBlocker[],
): SiteCommandResult {
  return blockers ? { ok: false, code, state, blockers } : { ok: false, code, state };
}

/** Drops metadata for unknown sites and flags whose product left the draft or the catalog. */
export function pruneSiteMetadataReferences(state: StudioState): StudioState {
  if (!state.siteMetadata) return state;
  const master = state.products.map((p) => p.id);
  const drafts = new Map<string, string[]>();
  for (const site of listSites(state))
    if (!drafts.has(site.id)) drafts.set(site.id, site.draft.productIds);
  let changed = false;
  const metas: SiteLocalMetadata[] = [];
  for (const meta of state.siteMetadata) {
    const selected = drafts.get(meta.siteId);
    if (!selected) {
      changed = true;
      continue;
    }
    const flags = pruneProductFlags(meta.productFlags, selected, master);
    if (flags.length !== meta.productFlags.length) {
      changed = true;
      metas.push({ ...meta, productFlags: flags });
    } else {
      metas.push(meta);
    }
  }
  return changed ? { ...state, siteMetadata: metas } : state;
}

function effectiveReadyCount(
  state: StudioState,
  productIds: readonly string[],
  flags: readonly SiteProductFlag[] | undefined,
): number {
  const ready = new Set(
    state.products.filter((p) => p.status === "ready").map((p) => p.id),
  );
  return effectiveProductIds(productIds, flags).filter((id) => ready.has(id)).length;
}

/** Q6=A blockers for one site, from the local state. */
export function siteListingBlockers(state: StudioState, siteId: string): ListingBlocker[] {
  const site = findSite(state, siteId);
  if (!site) return [];
  const flags = findSiteMetadata(state, site.id)?.productFlags;
  return listingBlockers({
    archived: site.archived,
    generated: site.draft.generated,
    effectiveReadyProductCount: effectiveReadyCount(state, site.draft.productIds, flags),
    savedReleaseCount: savedReleaseCount(state, site.id),
    vetoed: vetoedSiteIds(state.listingSource).has(site.id),
  });
}

export function listingTaskTitle(state: StudioState, siteId: string): string {
  const name = findSiteMetadata(state, siteId)?.name.trim();
  const fallback = siteId === DEFAULT_SITE_ID ? "默认站点" : "当前站点";
  const label = !name || name.includes(DEFAULT_SITE_ID) || (siteId && name.includes(siteId)) ? fallback : name;
  return `站点「${label}」已移出收录，恢复后需人工确认重新收录`;
}

/** One `listing:site:<siteId>` task: upsert/reopen while delisted, done only on a confirmed re-list. */
function applyListingTaskPlan(next: StudioState, siteId: string, plan: ListingTaskPlan): void {
  const key = listingTaskKey(siteId);
  const task = next.tasks.find((t) => t.dedupeKey === key);
  if (task) task.title = listingTaskTitle(next, siteId);
  if (plan.kind === "resolve" && task) task.state = "done";
  if (plan.kind !== "upsert") return;

  const description = plan.description.slice(0, 1000);
  if (task) {
    task.description = description;
    task.linkedSiteId = plan.linkedSiteId;
    if (task.state === "done") task.state = "todo";
    return;
  }
  next.tasks.unshift({
    id: `task-${crypto.randomUUID?.() ?? `${Date.now()}-${plan.dedupeKey}`}`,
    title: listingTaskTitle(next, siteId),
    source: "listing",
    state: "todo",
    priority: "high",
    dedupeKey: plan.dedupeKey,
    description,
    linkedSiteId: plan.linkedSiteId,
    linkedView: "site",
  });
}

type SyncOptions = { listing?: ListingFields; confirmedRelist?: boolean };

/**
 * Mirrors one site into its metadata record and back (A1 L93): name, slug,
 * Q5=B lifecycle, sibling `entry.archived`, pruned flags and the reconciled
 * listing. Mutates `next`, which must be a private copy.
 */
function syncSiteMetadata(
  next: StudioState,
  siteId: string,
  now: string,
  options: SyncOptions = {},
): void {
  const site = findSite(next, siteId);
  if (!site) return;
  const metas = (next.siteMetadata ??= []);
  const prev = metas.find((m) => m.siteId === site.id);
  const entry = next.sites?.find((e) => e.id === site.id);
  const lifecycleStatus = siteLifecycleStatus(next, site.id);
  const productFlags = pruneProductFlags(
    prev?.productFlags,
    site.draft.productIds,
    next.products.map((p) => p.id),
  );
  const blockers = listingBlockers({
    archived: lifecycleStatus === "archived",
    generated: site.draft.generated,
    effectiveReadyProductCount: effectiveReadyCount(next, site.draft.productIds, productFlags),
    savedReleaseCount: savedReleaseCount(next, site.id),
    vetoed: vetoedSiteIds(next.listingSource).has(site.id),
  });
  const listing = options.listing ?? reconcileListing(prev?.listing, blockers, now);
  const name = (entry?.name ?? prev?.name ?? site.draft.brand).slice(0, 80);
  const body = { name, slug: site.slug, lifecycleStatus, listing, productFlags };
  const prevBody = prev && {
    name: prev.name,
    slug: prev.slug,
    lifecycleStatus: prev.lifecycleStatus,
    listing: prev.listing,
    productFlags: prev.productFlags,
  };
  const changed = JSON.stringify(body) !== JSON.stringify(prevBody);
  const record: SiteLocalMetadata = {
    siteId: site.id,
    name,
    slug: site.slug,
    lifecycleStatus,
    siteRevision: prev ? prev.siteRevision + (changed ? 1 : 0) : 0,
    listing,
    productFlags,
  };
  if (prev) metas[metas.indexOf(prev)] = record;
  else metas.push(record);
  if (entry) {
    entry.name = name;
    if (lifecycleStatus === "archived") entry.archived = true;
    else if (entry.archived !== undefined) entry.archived = false;
  }
  applyListingTaskPlan(
    next,
    site.id,
    planListingTask(site.id, listing, blockers, options.confirmedRelist === true),
  );
}

/** Pure local reconciliation for every site: backup import, commits, open/resume and the tick. */
export function reconcileLocalSites(state: StudioState, now: string): StudioState {
  const next = pruneSiteMetadataReferences(clone(state));
  for (const site of listSites(next)) syncSiteMetadata(next, site.id, now);
  return next;
}

/**
 * M2-S6b Role 1 R2 item 4: every committed local mutation of a state that
 * tracks siteMetadata or listingSource returns it reconciled, so the in-memory
 * copy holds the same listing transition (OQ-4=B hold) as storage. A pure
 * legacy state is returned as is and gains no metadata.
 */
function reconcileIfTracked(state: StudioState, now: string): StudioState {
  return state.siteMetadata === undefined && state.listingSource === undefined
    ? state
    : reconcileLocalSites(state, now);
}

/** Quarter-hour UTC source tick: runs once per new quarter (catch-up once), else a no-op. */
export function runListingTick(
  state: StudioState,
  nowMs: number,
  lastQuarter?: number,
): { state: StudioState; lastQuarter: number | undefined; ran: boolean } {
  const tick = listingTickDue(lastQuarter, nowMs);
  return {
    state: tick.due ? reconcileLocalSites(state, new Date(nowMs).toISOString()) : state,
    lastQuarter: tick.lastQuarter,
    ran: tick.due,
  };
}

/** OQ-2=B: replace the local listing source; any failure keeps the previous one. */
export function replaceLocalListingSource(
  state: StudioState,
  candidate: unknown,
  now: string,
): SiteCommandResult {
  const known = new Set(listSites(state).map((s) => s.id));
  const result = replaceListingSource(state.listingSource, candidate, known);
  if (!result.ok) return refused(state, result.code);
  if (result.unchanged) return { ok: true, state };
  return { ok: true, state: reconcileLocalSites({ ...state, listingSource: result.source }, now) };
}

/** Manual delist (MANUAL_HOLD); an archived site is read-only. */
export function delistLocalSite(
  state: StudioState,
  siteId: string,
  expectedRevision: number,
  now: string,
): SiteCommandResult {
  const site = findSite(state, siteId);
  if (!site) return refused(state, "SITE_NOT_FOUND");
  const meta = findSiteMetadata(state, site.id);
  const result = delistListing({
    archived: site.archived,
    siteRevision: meta?.siteRevision ?? 0,
    expectedRevision,
  });
  if (!result.ok) return refused(state, result.code);
  const next = clone(state);
  syncSiteMetadata(next, site.id, now, { listing: result.listing });
  return { ok: true, state: next };
}

/** Confirmed human re-list; the only path that resolves the listing task. */
export function relistLocalSite(
  state: StudioState,
  siteId: string,
  command: { expectedRevision: number; confirm: unknown },
  now: string,
): SiteCommandResult {
  const site = findSite(state, siteId);
  if (!site) return refused(state, "SITE_NOT_FOUND");
  const meta = findSiteMetadata(state, site.id);
  const result = relistListing(
    meta?.listing,
    siteListingBlockers(state, site.id),
    {
      archived: site.archived,
      siteRevision: meta?.siteRevision ?? 0,
      expectedRevision: command.expectedRevision,
      confirm: command.confirm,
    },
    now,
  );
  if (!result.ok) return refused(state, result.code, result.blockers);
  const next = clone(state);
  syncSiteMetadata(next, site.id, now, { listing: result.listing, confirmedRelist: true });
  return { ok: true, state: next };
}

export type NewSiteInput = { id: string; slug: string; name?: string };

function claimCode(state: StudioState, input: NewSiteInput): SiteCommandCode | null {
  const sites = listSites(state);
  if (input.id === DEFAULT_SITE_ID || sites.some((s) => s.id === input.id))
    return "SITE_ID_TAKEN";
  if (!isValidSiteSlug(input.slug)) return "VALIDATION_FAILED";
  if (RESERVED_SITE_SLUGS.includes(input.slug) || sites.some((s) => s.slug === input.slug))
    return "SITE_SLUG_TAKEN";
  return null;
}

/** Q2=B: a new non-archived site must fit under SITE_LIMIT, atomically. */
export function createLocalSite(
  state: StudioState,
  input: NewSiteInput & { draft: SiteDraft },
  now: string,
  productFlags?: readonly SiteProductFlag[],
): SiteCommandResult {
  const capacity = checkSiteCapacity(state);
  if (!capacity.ok) return refused(state, capacity.code);
  const claim = claimCode(state, input);
  if (claim) return refused(state, claim);
  const entry = siteEntrySchema.safeParse({
    id: input.id,
    slug: input.slug,
    ...(input.name !== undefined ? { name: input.name } : {}),
    draft: input.draft,
  });
  if (!entry.success) return refused(state, "VALIDATION_FAILED");
  const next = clone(state);
  next.sites = [...(next.sites ?? []), entry.data];
  let created = reconcileLocalSites(next, now);
  if (productFlags?.length) {
    const meta = created.siteMetadata?.find((m) => m.siteId === entry.data.id);
    if (meta)
      meta.productFlags = pruneProductFlags(
        clone([...productFlags]),
        entry.data.draft.productIds,
        created.products.map((p) => p.id),
      );
    created = reconcileLocalSites(created, now);
  }
  return { ok: true, state: created };
}

/** Copies a site's draft and flags into a new sibling (counts against Q2=B). */
export function copyLocalSite(
  state: StudioState,
  sourceSiteId: string,
  input: NewSiteInput,
  now: string,
): SiteCommandResult {
  const source = findSite(state, sourceSiteId);
  if (!source) return refused(state, "SITE_NOT_FOUND");
  return createLocalSite(
    state,
    { ...input, draft: clone(source.draft) },
    now,
    findSiteMetadata(state, source.id)?.productFlags,
  );
}

function withArchived(
  state: StudioState,
  siteId: string,
  archived: boolean,
  now: string,
): StudioState {
  const next = reconcileLocalSites(state, now);
  const meta = next.siteMetadata?.find((m) => m.siteId === siteId);
  const base = findSiteMetadata(state, siteId)?.siteRevision ?? meta?.siteRevision;
  if (meta) meta.lifecycleStatus = archived ? "archived" : "draft";
  const entry = next.sites?.find((e) => e.id === siteId);
  if (entry) entry.archived = archived;
  return bumpSiteRevisionOnce(reconcileLocalSites(next, now), siteId, base);
}

/**
 * A1 §2 L31: one command bumps a site's siteRevision once, however many of its
 * effects (lifecycle, listing, flags) reconciliation also saw change. Mutates
 * `next`, which must be a private copy; no base means no prior record.
 */
function bumpSiteRevisionOnce(
  next: StudioState,
  siteId: string,
  base: number | undefined,
): StudioState {
  const meta = next.siteMetadata?.find((m) => m.siteId === siteId);
  if (meta && base !== undefined) meta.siteRevision = base + 1;
  return next;
}

/**
 * OQ-8=B §3.4: deletes a master product, prunes it from every site's draft
 * selection and flags (site-default included) and bumps each affected site's
 * siteRevision once. Saved releases are history and stay byte-identical.
 */
export function deleteMasterProduct(
  state: StudioState,
  productId: string,
  now: string,
): StudioState {
  if (!state.products.some((p) => p.id === productId)) return state;
  const bases = new Map<string, number | undefined>();
  for (const site of listSites(state)) {
    const meta = findSiteMetadata(state, site.id);
    if (
      site.draft.productIds.includes(productId) ||
      meta?.productFlags.some((f) => f.productId === productId)
    )
      bases.set(site.id, meta?.siteRevision);
  }
  const next = clone(state);
  next.products = next.products.filter((p) => p.id !== productId);
  const drop = (draft: SiteDraft) => {
    draft.productIds = draft.productIds.filter((id) => id !== productId);
  };
  drop(next.site);
  for (const entry of next.sites ?? []) drop(entry.draft);
  const reconciled = reconcileLocalSites(next, now);
  for (const [siteId, base] of bases) bumpSiteRevisionOnce(reconciled, siteId, base);
  return reconciled;
}

/** Q3=A: any site, "site-default" included, can be archived; archiving frees a slot. */
export function archiveLocalSite(
  state: StudioState,
  siteId: string,
  now: string,
): SiteCommandResult {
  const site = findSite(state, siteId);
  if (!site) return refused(state, "SITE_NOT_FOUND");
  if (site.archived) return { ok: true, state };
  return { ok: true, state: withArchived(state, site.id, true, now) };
}

/** Lifecycle restore; at SITE_LIMIT it fails atomically. Never auto-relists. */
export function restoreLocalSite(
  state: StudioState,
  siteId: string,
  now: string,
): SiteCommandResult {
  const site = findSite(state, siteId);
  if (!site) return refused(state, "SITE_NOT_FOUND");
  if (!site.archived) return { ok: true, state };
  const capacity = checkSiteCapacity(state);
  if (!capacity.ok) return refused(state, capacity.code);
  return { ok: true, state: withArchived(state, site.id, false, now) };
}

/** OQ-8=B: set one selected product's publication state / featured mark. */
export function setSiteProductFlag(
  state: StudioState,
  siteId: string,
  flag: SiteProductFlag,
  now: string,
): SiteCommandResult {
  const site = findSite(state, siteId);
  if (!site) return refused(state, "SITE_NOT_FOUND");
  if (site.archived) return refused(state, "SITE_ARCHIVED");
  if (!site.draft.productIds.includes(flag.productId))
    return refused(state, "VALIDATION_FAILED");
  const next = reconcileLocalSites(state, now);
  const meta = next.siteMetadata?.find((m) => m.siteId === site.id);
  if (!meta) return refused(state, "SITE_NOT_FOUND");
  const base = findSiteMetadata(state, site.id)?.siteRevision ?? meta.siteRevision;
  meta.productFlags = [
    ...meta.productFlags.filter((f) => f.productId !== flag.productId),
    { productId: flag.productId, publicationState: flag.publicationState, featured: flag.featured },
  ];
  return {
    ok: true,
    state: bumpSiteRevisionOnce(reconcileLocalSites(next, now), site.id, base),
  };
}

export type KeyValueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type TenantScope = { accountId: string; tenantId: string };
export type SiteScope = TenantScope & { siteId: string };

function browserStorage(): KeyValueStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Encoded so separators inside ids can never make two scopes share a key. */
function scopePart(value: string): string {
  return encodeURIComponent(value);
}

export function activeSiteStorageKey(scope: TenantScope): string {
  return `${STORAGE_KEY}:active-site:${scopePart(scope.accountId)}:${scopePart(scope.tenantId)}`;
}

function siteScopeSuffix(scope: SiteScope): string {
  return `${scopePart(scope.accountId)}:${scopePart(scope.tenantId)}:${scopePart(resolveSiteId(scope.siteId))}`;
}

export function offlineDraftStorageKey(scope: SiteScope): string {
  return `${STORAGE_KEY}:offline-draft:${siteScopeSuffix(scope)}`;
}

export function pendingSavesStorageKey(scope: SiteScope): string {
  return `${STORAGE_KEY}:pending-saves:${siteScopeSuffix(scope)}`;
}

export const LOCAL_STORAGE_UNAVAILABLE_ERROR =
  "保存失败：浏览器本地存储不可用，本次修改仍保留在当前页面";
export const PENDING_QUEUE_UNREADABLE_ERROR =
  "待同步队列无法读取，已保留原数据，本次修改未入队";

/** Absent key → { ok: true, value: null }; unavailable storage or a throwing read → { ok: false }. */
function readItemResult(
  storage: KeyValueStorage | null,
  key: string,
): { ok: true; value: string | null } | { ok: false } {
  if (!storage) return { ok: false };
  try {
    return { ok: true, value: storage.getItem(key) };
  } catch {
    return { ok: false };
  }
}

function readItem(storage: KeyValueStorage | null, key: string): string | null {
  const read = readItemResult(storage, key);
  return read.ok ? read.value : null;
}

function writeItem(
  storage: KeyValueStorage | null,
  key: string,
  value: string,
): SaveOutcome {
  if (value.length > LOCAL_STORAGE_BUDGET_UNITS)
    return { ok: false, error: LOCAL_BUDGET_REFUSED_ERROR };
  if (!storage) return { ok: false, error: LOCAL_STORAGE_UNAVAILABLE_ERROR };
  try {
    storage.setItem(key, value);
    return { ok: true };
  } catch {
    return { ok: false, error: LOCAL_BUDGET_REFUSED_ERROR };
  }
}

/** User-local active site for (accountId, tenantId); never written into workspace state. */
export function readActiveSiteId(
  scope: TenantScope,
  storage = browserStorage(),
): string {
  return resolveSiteId(readItem(storage, activeSiteStorageKey(scope)) ?? undefined);
}

export function writeActiveSiteId(
  scope: TenantScope,
  siteId: string,
  storage = browserStorage(),
): SaveOutcome {
  return writeItem(storage, activeSiteStorageKey(scope), resolveSiteId(siteId));
}

export function saveOfflineDraft(
  scope: SiteScope,
  draft: SiteDraft,
  storage = browserStorage(),
): SaveOutcome {
  return writeItem(
    storage,
    offlineDraftStorageKey(scope),
    JSON.stringify(siteSchema.parse(draft)),
  );
}

export function loadOfflineDraft(
  scope: SiteScope,
  storage = browserStorage(),
): SiteDraft | null {
  const raw = readItem(storage, offlineDraftStorageKey(scope));
  if (!raw) return null;
  try {
    const parsed = siteSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** null = a stored queue exists but is unreadable (never overwritten). */
function parsePendingSaves(raw: string | null): PendingSiteSave[] | null {
  if (raw === null) return [];
  try {
    const parsed = pendingSiteSaveSchema.array().safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function readPendingSaves(
  scope: SiteScope,
  storage = browserStorage(),
): PendingSiteSave[] {
  return parsePendingSaves(readItem(storage, pendingSavesStorageKey(scope))) ?? [];
}

export function enqueuePendingSave(
  scope: SiteScope,
  entry: PendingSiteSave,
  storage = browserStorage(),
): SaveOutcome {
  if (!storage) return { ok: false, error: LOCAL_STORAGE_UNAVAILABLE_ERROR };
  const key = pendingSavesStorageKey(scope);
  // A failed read or unparseable stored text aborts with zero writes.
  const read = readItemResult(storage, key);
  if (!read.ok) return { ok: false, error: PENDING_QUEUE_UNREADABLE_ERROR };
  const queue = parsePendingSaves(read.value);
  if (queue === null) return { ok: false, error: PENDING_QUEUE_UNREADABLE_ERROR };
  return writeItem(
    storage,
    key,
    JSON.stringify([...queue, pendingSiteSaveSchema.parse(entry)]),
  );
}

export function clearPendingSaves(
  scope: SiteScope,
  storage = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(pendingSavesStorageKey(scope));
  } catch {
    /* Memory-only mode. */
  }
}

/**
 * M2-S6a: save that checks the actual serialized size against
 * LOCAL_STORAGE_BUDGET_UNITS first. Over budget it refuses loudly: nothing is
 * written, no snapshot is dropped and the caller keeps its in-memory edit.
 */
export function saveStateWithOutcome(
  state: StudioState,
  storage = browserStorage(),
): SaveOutcome {
  const outcome = budgetSaveOutcome(state);
  if (!outcome.ok) return outcome;
  return writeItem(storage, STORAGE_KEY, JSON.stringify(state));
}
