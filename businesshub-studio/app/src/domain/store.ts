import { createSeed } from "./seed";
import { normalizeMediaOrder } from "./productImages";
import {
  enforceReleaseStorageLimits,
  LOCAL_STORAGE_BUDGET_UNITS,
  RELEASES_STORAGE_LIMIT,
  releaseSaveOutcome,
  type ReleaseHistoryMode,
} from "./releaseHistory";
import type { SaveOutcome } from "./saveOutcome";
import {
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
    return parsed.success ? parsed.data : createSeed();
  } catch {
    return createSeed();
  }
}

export function saveState(state: StudioState): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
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
    } else if (
      task.dedupeKey === "readiness" ||
      task.dedupeKey === "readiness:site"
    ) {
      if (state.site.generated && state.site.productIds.length > 0) {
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
export function runEventDrivenWorkflows(state: StudioState): StudioState {
  let current = autoResolveTasks(state).state;
  for (const wf of current.workflows) {
    if (wf.enabled && wf.config?.autoRunOnChange) {
      current = runWorkflow(current, wf.id, "event");
    }
  }
  return current;
}

export function updateProduct(
  state: StudioState,
  id: string,
  input: ProductInput,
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
    updatedAt: new Date().toISOString(),
  });
  if (media !== undefined) {
    if (media.length > 0) product.media = normalizeMediaOrder(media);
    else delete product.media;
  }
  return next;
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

export function approveProduct(state: StudioState, id: string): StudioState {
  const product = state.products.find((p) => p.id === id);
  if (!product || !product.description.trim() || !product.seoTitle.trim())
    throw new Error("审核前请补齐商品描述与 SEO 标题");
  return {
    ...state,
    products: state.products.map((p) =>
      p.id === id
        ? { ...p, status: "ready", updatedAt: new Date().toISOString() }
        : p,
    ),
  };
}

export function generateSite(
  state: StudioState,
  draft: SiteDraft,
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
  return next;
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
  const scannedCount = id === "readiness" ? 1 : activeProducts.length;
  let createdTasks = 0;
  let dedupedCount = 0;
  const taskIds: string[] = [];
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
    if (
      id === "readiness" &&
      (!next.site.generated || !next.site.productIds.length)
    ) {
      if (
        next.tasks.some(
          (task) =>
            (task.dedupeKey === "readiness" ||
              task.dedupeKey === "readiness:site") &&
            task.state !== "done",
        )
      ) {
        dedupedCount += 1;
      } else {
        pushTask({
          id: crypto.randomUUID(),
          title: "生成站点草稿并关联已审核商品",
          source: flow.name,
          state: "todo",
          priority: "high",
          dedupeKey: "readiness",
          linkedView: "site",
        });
      }
    }
  } catch {
    return recordFailedRun(
      state,
      id,
      "规则执行出现意外异常，本次未写入任何任务，请重试",
    );
  }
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
  const maxVersion = next.releases.reduce(
    (max, r) => (r.version > max ? r.version : max),
    0,
  );
  const version = maxVersion + 1;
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
