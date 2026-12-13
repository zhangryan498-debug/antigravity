import { z } from "zod";
import { listingSourceSchema } from "./siteReconciler";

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
  // M2-S6b: server taskSchema ownership marker; kept as is, never defaulted.
  siteId: z.string().optional(),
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
  // M2-S6b: server runSchema ownership markers; kept as is, never defaulted.
  dedupeKey: z.string().optional(),
  linkedSiteId: z.string().optional(),
  siteId: z.string().optional(),
});
export type Run = z.infer<typeof runSchema>;

// ===== M2-S6b local site metadata (A1 §2c, Q2=B, Q3=A, Q5=B, Q6=A, OQ-8=B) =====
// Every field below is strictly `.optional()` with no `.default(...)`, so a
// legacy v1 file parses and re-serializes byte for byte.

/** OQ-8=B: per-site product flag; a missing flag reads as assigned/false. */
export const siteProductFlagSchema = z
  .object({
    productId: z.string().min(1),
    publicationState: z.enum(["assigned", "published", "excluded"]),
    featured: z.boolean(),
  })
  .strict();
export type SiteProductFlag = z.infer<typeof siteProductFlagSchema>;

const productFlagsSchema = z
  .array(siteProductFlagSchema)
  .refine(
    (flags) => new Set(flags.map((f) => f.productId)).size === flags.length,
    "Duplicate product flag",
  );

/** Mirrors ListingFields in siteReconciler.ts (Q6=A reason literals). */
export const listingFieldsSchema = z
  .object({
    state: z.enum(["listed", "unlisted", "delisted"]),
    source: z.enum(["manual", "auto"]).nullable(),
    automatic: z.boolean(),
    reason: z
      .enum([
        "ARCHIVED",
        "DRAFT_NOT_GENERATED",
        "NO_READY_PRODUCT",
        "NO_SAVED_RELEASE",
        "SOURCE_BLOCKED",
        "MANUAL_HOLD",
        "RELIST_REQUIRED",
      ])
      .nullable(),
    listedAt: z.string().nullable(),
  })
  .strict();

export const siteLifecycleSchema = z.enum(["draft", "active", "archived"]);
export type SiteLifecycleStatus = z.infer<typeof siteLifecycleSchema>;

export const siteLocalMetadataSchema = z
  .object({
    siteId: z.string().min(1).max(80),
    name: z.string().max(80),
    slug: z.string().min(SITE_SLUG_MIN).max(SITE_SLUG_MAX).regex(SITE_SLUG_PATTERN),
    lifecycleStatus: siteLifecycleSchema,
    siteRevision: z.number().int().min(0),
    listing: listingFieldsSchema,
    productFlags: productFlagsSchema,
  })
  .strict();
export type SiteLocalMetadata = z.infer<typeof siteLocalMetadataSchema>;

// A1 L42 listing source file, kept locally (OQ-2=B): the single schema lives in
// siteReconciler.ts (which imports only zod, so there is no import cycle).

export const releaseSchema = z.object({
  id: z.string(),
  version: z.number().int().positive(),
  createdAt: z.string(),
  site: siteSchema,
  products: z.array(productSchema),
  siteId: z.string().min(1).optional(),
  productFlags: productFlagsSchema.optional(),
});
export type Release = z.infer<typeof releaseSchema>;

export const restoreBackupSchema = z.object({
  savedAt: z.string(),
  targetVersion: z.number().int().positive(),
  site: siteSchema,
  siteId: z.string().min(1).optional(),
  productFlags: productFlagsSchema.optional(),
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
  listingSource: listingSourceSchema.optional(),
  siteMetadata: z.array(siteLocalMetadataSchema).optional(),
}).superRefine((state, ctx) => {
  // M2-S6b (A1 L93): references resolve against "site-default" and the first
  // sibling entry per id (the one normalizeLocalState keeps).
  const draftProducts = new Map<string, ReadonlySet<string>>([
    [DEFAULT_SITE_ID, new Set(state.site.productIds)],
  ]);
  (state.sites ?? []).forEach((entry) => {
    if (!draftProducts.has(entry.id))
      draftProducts.set(entry.id, new Set(entry.draft.productIds));
  });
  // M2-S6b: one metadata record per known site; flags only for selected products.
  const metaIds = new Set<string>();
  (state.siteMetadata ?? []).forEach((meta, index) => {
    if (metaIds.has(meta.siteId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["siteMetadata", index, "siteId"],
        message: `站点元数据 "${meta.siteId}" 重复`,
      });
    }
    metaIds.add(meta.siteId);
    const selected = draftProducts.get(meta.siteId);
    if (!selected) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["siteMetadata", index, "siteId"],
        message: `站点元数据引用了不存在的站点 "${meta.siteId}"`,
      });
      return;
    }
    meta.productFlags.forEach((flag, flagIndex) => {
      if (!selected.has(flag.productId))
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["siteMetadata", index, "productFlags", flagIndex, "productId"],
          message: `商品标记引用了未选入该站点的商品 "${flag.productId}"`,
        });
    });
  });
  (state.listingSource?.sites ?? []).forEach((entry, index) => {
    if (!draftProducts.has(entry.siteId))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["listingSource", "sites", index, "siteId"],
        message: `上架来源引用了不存在的站点 "${entry.siteId}"`,
      });
  });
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

export function findSiteMetadata(
  state: StudioState,
  siteId?: string,
): SiteLocalMetadata | undefined {
  const id = resolveSiteId(siteId);
  return state.siteMetadata?.find((meta) => meta.siteId === id);
}

/**
 * Q3=A: "site-default" is archived only through its metadata record; a
 * sibling is archived by its S6a entry flag or its metadata record.
 */
export function isSiteArchived(state: StudioState, siteId?: string): boolean {
  const id = resolveSiteId(siteId);
  if (findSiteMetadata(state, id)?.lifecycleStatus === "archived") return true;
  if (id === DEFAULT_SITE_ID) return false;
  return (state.sites ?? []).some((e) => e.id === id && e.archived === true);
}

export function savedReleaseCount(state: StudioState, siteId?: string): number {
  const id = resolveSiteId(siteId);
  return state.releases.filter((r) => resolveSiteId(r.siteId) === id).length;
}

/** Q5=B: draft before the first saved release, active after, archived when archived. */
export function siteLifecycleStatus(
  state: StudioState,
  siteId?: string,
): SiteLifecycleStatus {
  if (isSiteArchived(state, siteId)) return "archived";
  return savedReleaseCount(state, siteId) > 0 ? "active" : "draft";
}

export function listSites(state: StudioState): LocalSite[] {
  const siblings = (state.sites ?? [])
    .filter((entry) => entry.id !== DEFAULT_SITE_ID)
    .map((entry) => ({
      id: entry.id,
      slug: entry.slug,
      archived: isSiteArchived(state, entry.id),
      draft: entry.draft,
    }));
  return [
    {
      id: DEFAULT_SITE_ID,
      slug: DEFAULT_SITE_SLUG,
      archived: isSiteArchived(state, DEFAULT_SITE_ID),
      draft: state.site,
    },
    ...siblings,
  ];
}

/** Q2=B: at most 50 non-archived sites per tenant, "site-default" included. */
export const SITE_LIMIT = 50;

export function countNonArchivedSites(state: StudioState): number {
  return listSites(state).filter((site) => !site.archived).length;
}

export type SiteCapacityResult =
  | { ok: true }
  | { ok: false; code: "SITE_LIMIT_EXCEEDED"; limit: number; count: number };

/** Checks whether `adding` more non-archived sites (create, copy, restore) fit. */
export function checkSiteCapacity(state: StudioState, adding = 1): SiteCapacityResult {
  const count = countNonArchivedSites(state);
  return count + adding <= SITE_LIMIT
    ? { ok: true }
    : { ok: false, code: "SITE_LIMIT_EXCEEDED", limit: SITE_LIMIT, count };
}

/** OQ-8=B: a product without a stored flag reads as assigned / not featured. */
export function productFlagFor(
  flags: readonly SiteProductFlag[] | undefined,
  productId: string,
): SiteProductFlag {
  return (
    flags?.find((f) => f.productId === productId) ?? {
      productId,
      publicationState: "assigned",
      featured: false,
    }
  );
}

/**
 * OQ-8=B: keep flags only for products still selected in the draft and still
 * in the master catalog (demotion keeps them); re-adding starts from defaults.
 */
export function pruneProductFlags(
  flags: readonly SiteProductFlag[] | undefined,
  selectedProductIds: readonly string[],
  masterProductIds: readonly string[],
): SiteProductFlag[] {
  const selected = new Set(selectedProductIds);
  const master = new Set(masterProductIds);
  return (flags ?? []).filter((f) => selected.has(f.productId) && master.has(f.productId));
}

/** OQ-8=B: `excluded` products stay selected but leave the effective assortment. */
export function effectiveProductIds(
  selectedProductIds: readonly string[],
  flags: readonly SiteProductFlag[] | undefined,
): string[] {
  return selectedProductIds.filter(
    (id) => productFlagFor(flags, id).publicationState !== "excluded",
  );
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
