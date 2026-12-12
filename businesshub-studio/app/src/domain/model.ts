import { z } from "zod";

export const allowedImageMimeSchema = z.enum([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
export type AllowedImageMime = z.infer<typeof allowedImageMimeSchema>;

export const mediaRefSchema = z.object({
  id: z.string().min(1),
  alt: z
    .string()
    .trim()
    .min(1, "请填写图片描述（alt），读屏用户靠它理解这张图")
    .max(160, "图片描述（alt）最多 160 个字符"),
  order: z.number().int().min(0),
  mime: allowedImageMimeSchema.optional(),
  bytes: z.number().int().nonnegative().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});
export type MediaRef = z.infer<typeof mediaRefSchema>;

export const productInputSchema = z.object({
  name: z.string().trim().min(2, "商品名称至少 2 个字符").max(120),
  sku: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/, "SKU 仅支持字母、数字、横线和下划线")
    .transform((s) => s.toUpperCase()),
  category: z.string().trim().min(1, "请填写分类").max(80),
  priceCents: z.number().int().min(1, "价格必须大于 0").max(100_000_000),
  compareAtCents: z.number().int().min(0).max(100_000_000).optional(),
  stock: z.number().int().min(0, "库存不能为负数").max(10_000_000),
  description: z.string().max(3000),
  seoTitle: z.string().max(70),
  externalUrl: z.string().max(300).optional(),
  media: z.array(mediaRefSchema).max(5, "每件商品最多 5 张图").optional(),
});

export const productSchema = productInputSchema.extend({
  id: z.string(),
  status: z.enum(["draft", "review", "ready", "archived"]),
  updatedAt: z.string(),
  palette: z.enum(["sand", "sage", "clay", "stone"]),
});
export type ProductInput = z.infer<typeof productInputSchema>;
export type Product = z.infer<typeof productSchema>;

export const statusLabels = {
  draft: "草稿",
  review: "待审核",
  ready: "已审核",
  archived: "已归档",
} as const;

export const templateSchema = z.enum([
  "atelier",
  "soft",
  "objects",
  "monochrome",
  "botanica",
]);
export type TemplateId = z.infer<typeof templateSchema>;

/**
 * 基于 ui-ux-pro-max 电商设计令牌精选的 5 套独立站门面主题体系
 */
export const templates = [
  {
    id: "atelier" as const,
    name: "Minimal Atelier",
    mood: "Luxury Editorial · 暖石金棕",
    color: "#e5d9c7",
    surfaceBg: "#fafaf9",
    heroBg: "#f2ece1",
    ink: "#1c1917",
    accent: "#a16207",
  },
  {
    id: "soft" as const,
    name: "Soft Goods",
    mood: "Organic Craft · 鼠尾草绿",
    color: "#d5decf",
    surfaceBg: "#f3f6ef",
    heroBg: "#e4ece0",
    ink: "#1f2d24",
    accent: "#3f6a4e",
  },
  {
    id: "objects" as const,
    name: "Objects / 01",
    mood: "Gallery Studio · 雾蓝冷灰",
    color: "#d8dce9",
    surfaceBg: "#f4f6fb",
    heroBg: "#e5e9f4",
    ink: "#182032",
    accent: "#365492",
  },
  {
    id: "monochrome" as const,
    name: "Noir Monograph",
    mood: "Architectural · 黑白建筑感",
    color: "#d6d3d1",
    surfaceBg: "#f7f7f6",
    heroBg: "#ebebea",
    ink: "#0c0a09",
    accent: "#44403c",
  },
  {
    id: "botanica" as const,
    name: "Botanica Terra",
    mood: "Artisan Warmth · 赤陶暖砂",
    color: "#edd5c5",
    surfaceBg: "#fdf8f4",
    heroBg: "#f5e6db",
    ink: "#2b1c16",
    accent: "#9a4a2b",
  },
];

export const faqItemSchema = z.object({
  q: z.string().trim().min(1).max(120),
  a: z.string().trim().min(1).max(400),
});
export type FaqItem = z.infer<typeof faqItemSchema>;

// 注意：所有新增装饰字段均保持纯 .optional()（不设 .default），
// 确保未开启装饰项时 JSON.stringify(latest.site) === JSON.stringify(state.site) 严格成立。
export const siteSchema = z.object({
  brand: z.string().trim().min(1).max(40),
  template: templateSchema,
  kicker: z.string().max(100),
  headline: z.string().trim().min(1).max(160),
  description: z.string().max(600),
  cta: z.string().trim().min(1).max(60),
  generated: z.boolean(),
  productIds: z.array(z.string()),
  radiusStyle: z.enum(["sharp", "soft", "pill"]).optional(),
  density: z.enum(["spacious", "balanced", "compact"]).optional(),
  trustBadges: z.array(z.string().max(40)).max(4).optional(),
  brandStory: z.string().max(1200).optional(),
  faqItems: z.array(faqItemSchema).max(6).optional(),
  shippingPolicy: z.string().max(1200).optional(),
  externalStoreUrl: z.string().max(300).optional(),
});
export type SiteDraft = z.infer<typeof siteSchema>;

/** M2-S6a: the local default site; `state.site` is always this site's draft. */
export const DEFAULT_SITE_ID = "site-default";
export const DEFAULT_SITE_SLUG = "default-site";

/** M2-S6a §3.2: lowercase alphanumeric words joined by single hyphens, 2–64 chars. */
export const SITE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SITE_SLUG_MIN = 2;
export const SITE_SLUG_MAX = 64;
/** §3.4 / §3.3: the default site's id and implicit slug; no sibling may claim either. */
export const RESERVED_SITE_SLUGS: readonly string[] = [
  DEFAULT_SITE_ID,
  DEFAULT_SITE_SLUG,
];

export function isValidSiteSlug(slug: string): boolean {
  return (
    slug.length >= SITE_SLUG_MIN &&
    slug.length <= SITE_SLUG_MAX &&
    SITE_SLUG_PATTERN.test(slug)
  );
}

/** M2-S6a: a sibling site in local/backup JSON (never the default site). */
export const siteEntrySchema = z.object({
  id: z.string().min(1).max(80),
  slug: z
    .string()
    .min(SITE_SLUG_MIN)
    .max(SITE_SLUG_MAX)
    .regex(SITE_SLUG_PATTERN, "站点 slug 只能包含小写字母、数字和单个连字符"),
  name: z.string().max(80).optional(),
  archived: z.boolean().optional(),
  draft: siteSchema,
});
export type SiteEntry = z.infer<typeof siteEntrySchema>;

/** M2-S6a: one queued offline save, partitioned by (accountId, tenantId, siteId). */
export const pendingSiteSaveSchema = z.object({
  id: z.string().min(1),
  queuedAt: z.string(),
  expectedRevision: z.number().int().min(0).optional(),
  draft: siteSchema,
});
export type PendingSiteSave = z.infer<typeof pendingSiteSaveSchema>;

export const viewSchema = z.enum([
  "overview",
  "products",
  "site",
  "automations",
  "tasks",
  "cloud",
]);
export type View = z.infer<typeof viewSchema>;

export const taskSchema = z.object({
  id: z.string(),
  title: z.string().min(1).max(150),
  source: z.string(),
  state: z.enum(["todo", "doing", "done"]),
  priority: z.enum(["high", "normal"]),
  dedupeKey: z.string().optional(),
  assignee: z.string().max(40).optional(),
  dueAt: z.string().optional(),
  description: z.string().max(1000).optional(),
  linkedProductId: z.string().optional(),
  linkedSiteId: z.string().optional(),
  linkedView: viewSchema.optional(),
  autoResolvedAt: z.string().optional(),
});
export type Task = z.infer<typeof taskSchema>;

export const taskStateLabels = {
  todo: "待处理",
  doing: "进行中",
  done: "已完成",
} as const;

export const taskInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "请填写任务标题")
    .max(150, "标题最多 150 个字符"),
  assignee: z.string().trim().max(40, "负责人最多 40 个字符").optional(),
  dueAt: z.string().optional(),
  description: z.string().max(1000, "描述最多 1000 个字符").optional(),
});
export type TaskInput = z.infer<typeof taskInputSchema>;
export type TaskTransition = "advance" | "back" | "reopen";

export const workflowConfigSchema = z.object({
  lowStockThreshold: z.number().int().min(1).max(10_000).optional(),
  autoRunOnChange: z.boolean().optional(),
  intervalMinutes: z.number().int().min(0).max(1440).optional(),
});
export type WorkflowConfig = z.infer<typeof workflowConfigSchema>;

export const workflowSchema = z.object({
  id: z.enum(["stock", "content", "readiness"]),
  name: z.string(),
  description: z.string(),
  enabled: z.boolean(),
  config: workflowConfigSchema.optional(),
});
export type Workflow = z.infer<typeof workflowSchema>;

export const runSchema = z.object({
  id: z.string(),
  workflowId: z.string(),
  title: z.string(),
  createdAt: z.string(),
  createdTasks: z.number(),
  finishedAt: z.string().optional(),
  status: z.enum(["success", "failed"]).optional(),
  scannedCount: z.number().int().min(0).optional(),
  dedupedCount: z.number().int().min(0).optional(),
  failedCount: z.number().int().min(0).optional(),
  taskIds: z.array(z.string()).optional(),
  failedReason: z.string().optional(),
  triggerSource: z.enum(["manual", "event", "scheduler"]).optional(),
});
export type Run = z.infer<typeof runSchema>;

export const releaseSchema = z.object({
  id: z.string(),
  version: z.number().int().positive(),
  createdAt: z.string(),
  site: siteSchema,
  products: z.array(productSchema),
  siteId: z.string().min(1).optional(),
});
export type Release = z.infer<typeof releaseSchema>;

export const restoreBackupSchema = z.object({
  savedAt: z.string(),
  targetVersion: z.number().int().positive(),
  site: siteSchema,
  siteId: z.string().min(1).optional(),
});
export type RestoreBackup = z.infer<typeof restoreBackupSchema>;

export const onboardingSchema = z.object({
  seenAt: z.string().datetime().optional(),
  dismissedAt: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
});
export type OnboardingState = z.infer<typeof onboardingSchema>;

export const stateSchema = z.object({
  schemaVersion: z.literal(1),
  products: z.array(productSchema),
  site: siteSchema,
  workflows: z.array(workflowSchema),
  tasks: z.array(taskSchema),
  runs: z.array(runSchema),
  releases: z.array(releaseSchema),
  restoreBackup: restoreBackupSchema.optional(),
  onboarding: onboardingSchema.optional(),
  sites: z.array(siteEntrySchema).optional(),
  restoreBackupsBySite: z.record(z.string(), restoreBackupSchema).optional(),
}).superRefine((state, ctx) => {
  // M2-S6a: the top-level restoreBackup belongs to site-default only.
  const top = state.restoreBackup;
  if (top?.siteId !== undefined && top.siteId !== DEFAULT_SITE_ID) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["restoreBackup", "siteId"],
      message: "默认站点的保护副本不能标记为其他站点",
    });
  }
  // Sibling backups are keyed by their owner and never by site-default.
  Object.entries(state.restoreBackupsBySite ?? {}).forEach(([key, backup]) => {
    if (key === "" || key === DEFAULT_SITE_ID) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["restoreBackupsBySite", key],
        message: "站点保护副本的键不能为空或为默认站点",
      });
    } else if (backup.siteId !== undefined && backup.siteId !== key) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["restoreBackupsBySite", key, "siteId"],
        message: "站点保护副本的归属与键不一致",
      });
    }
  });
  // Slugs: reserved names are never claimable; sibling slugs are unique
  // among the entries normalizeLocalState keeps and the implicit default-site.
  const seenIds = new Set<string>([DEFAULT_SITE_ID]);
  const seenSlugs = new Set<string>([DEFAULT_SITE_SLUG]);
  (state.sites ?? []).forEach((entry, index) => {
    if (RESERVED_SITE_SLUGS.includes(entry.slug)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sites", index, "slug"],
        message: `站点 slug "${entry.slug}" 为保留名称`,
      });
      return;
    }
    if (seenIds.has(entry.id)) return;
    seenIds.add(entry.id);
    if (seenSlugs.has(entry.slug)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sites", index, "slug"],
        message: `站点 slug "${entry.slug}" 重复`,
      });
      return;
    }
    seenSlugs.add(entry.slug);
  });
});
export type StudioState = z.infer<typeof stateSchema>;

export const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    cents / 100,
  );
export const dateLabel = (iso: string) =>
  new Date(iso).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

// ===== M2-S6a local multi-site helpers (pure) =====

/** One site as seen locally; the default site's draft is `state.site`. */
export type LocalSite = {
  id: string;
  slug: string;
  archived: boolean;
  draft: SiteDraft;
};

/** An omitted or empty `siteId` (legacy v1 rows) resolves to "site-default". */
export function resolveSiteId(siteId?: string): string {
  return siteId ? siteId : DEFAULT_SITE_ID;
}

export function listSites(state: StudioState): LocalSite[] {
  const siblings = (state.sites ?? [])
    .filter((entry) => entry.id !== DEFAULT_SITE_ID)
    .map((entry) => ({
      id: entry.id,
      slug: entry.slug,
      archived: entry.archived === true,
      draft: entry.draft,
    }));
  return [
    {
      id: DEFAULT_SITE_ID,
      slug: DEFAULT_SITE_SLUG,
      archived: false,
      draft: state.site,
    },
    ...siblings,
  ];
}

export function listActiveSites(state: StudioState): LocalSite[] {
  return listSites(state).filter((site) => !site.archived);
}

export function findSite(
  state: StudioState,
  siteId?: string,
): LocalSite | undefined {
  const id = resolveSiteId(siteId);
  return listSites(state).find((site) => site.id === id);
}

export function isSiteReady(draft: SiteDraft): boolean {
  return draft.generated && draft.productIds.length > 0;
}

/**
 * Idempotent local/backup upgrade. A v1 single-site state is returned as is;
 * a sibling entry can never claim "site-default" (state.site stays bound to it)
 * and duplicate sibling ids keep their first entry.
 */
export function normalizeLocalState(state: StudioState): StudioState {
  if (state.sites === undefined && state.restoreBackupsBySite === undefined)
    return state;
  const next: StudioState = { ...state };
  if (state.sites !== undefined) {
    const seen = new Set<string>([DEFAULT_SITE_ID]);
    next.sites = state.sites.filter((entry) => {
      if (seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    });
  }
  if (state.restoreBackupsBySite !== undefined) {
    next.restoreBackupsBySite = Object.fromEntries(
      Object.entries(state.restoreBackupsBySite).filter(
        ([siteId]) => siteId !== DEFAULT_SITE_ID,
      ),
    );
  }
  return next;
}
