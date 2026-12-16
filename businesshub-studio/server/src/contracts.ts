import { z } from "zod";
import { isNotificationUrl, isShopifyHost } from "./modules/outbound.js";

// ===== 1. 与前端共享的核心 StudioState 领域契约（保持 schemaVersion=1 100% 向后兼容）=====

export const allowedImageMimeSchema = z.enum([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const mediaRefSchema = z.object({
  id: z.string().min(1),
  alt: z.string().trim().min(1).max(160),
  order: z.number().int().min(0),
  mime: allowedImageMimeSchema.optional(),
  bytes: z.number().int().nonnegative().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});

export const productStatusSchema = z.enum([
  "draft",
  "review",
  "ready",
  "archived",
]);
export type ProductStatus = z.infer<typeof productStatusSchema>;

export const productSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(2).max(120),
  sku: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/)
    .transform((s) => s.toUpperCase()),
  category: z.string().trim().min(1).max(80),
  priceCents: z.number().int().min(1).max(100_000_000),
  compareAtCents: z.number().int().min(0).max(100_000_000).optional(),
  stock: z.number().int().min(0).max(10_000_000),
  description: z.string().max(3000),
  seoTitle: z.string().max(70),
  externalUrl: z.string().max(300).optional(),
  media: z.array(mediaRefSchema).max(5).optional(),
  status: productStatusSchema,
  updatedAt: z.string().datetime({ offset: true })
    .regex(/(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/)
    .transform(value => {
      const utc = new Date(value).toISOString();
      const fraction = value.match(/\.([0-9]+)/)?.[1];
      return fraction && fraction.length > 3 ? utc.slice(0, -1) + fraction.slice(3) + "Z" : utc;
    }),
  palette: z.enum(["sand", "sage", "clay", "stone"]),
});
export type Product = z.infer<typeof productSchema>;

export const templateSchema = z.enum([
  "atelier",
  "soft",
  "objects",
  "monochrome",
  "botanica",
]);
export const listingSourceSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().safe().positive(),
  sites: z.array(z.object({siteId: z.string().min(1), allowListing: z.boolean()}).strict())
    .refine(entries => new Set(entries.map(e => e.siteId)).size === entries.length, "Duplicate site ID"),
}).strict();
export type ListingSource = z.infer<typeof listingSourceSchema>;

export const createSiteSchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: z.string().min(2).max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  template: templateSchema.optional(),
  sourceSiteId: z.string().min(1).optional(),
}).strict();
export type CreateSite = z.infer<typeof createSiteSchema>;

export type TemplateId = z.infer<typeof templateSchema>;

export const faqItemSchema = z.object({
  q: z.string().trim().min(1).max(120),
  a: z.string().trim().min(1).max(400),
});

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
export const patchSiteSchema = createSiteSchema.pick({name:true, slug:true}).partial().extend({
  expectedRevision: z.number().int().safe().positive().optional(),
  draft: siteSchema.extend({faqItems:z.array(faqItemSchema.strict()).max(6).optional()}).strict().optional(),
  productFlags: z.array(z.object({
    productId: z.string().min(1),
    publicationState: z.enum(["assigned","published","excluded"]),
    featured: z.boolean(),
  }).strict()).optional(),
}).strict();
export type PatchSite = z.infer<typeof patchSiteSchema>;
export type SiteDraft = z.infer<typeof siteSchema>;

export const taskSchema = z.object({
  linkedSiteId: z.string().optional(),
  siteId: z.string().optional(),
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
  linkedView: z
    .enum(["overview", "products", "site", "automations", "tasks", "cloud"])
    .optional(),
  autoResolvedAt: z.string().optional(),
});

export const workflowConfigSchema = z.object({
  lowStockThreshold: z.number().int().min(1).max(10_000).optional(),
  autoRunOnChange: z.boolean().optional(),
  intervalMinutes: z.number().int().min(0).max(1440).optional(),
});

export const workflowSchema = z.object({
  id: z.enum(["stock", "content", "readiness"]),
  name: z.string(),
  description: z.string(),
  enabled: z.boolean(),
  config: workflowConfigSchema.optional(),
});

export const runSchema = z.object({
  dedupeKey: z.string().optional(),
  linkedSiteId: z.string().optional(),
  siteId: z.string().optional(),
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

export const releaseSchema = z.object({
  selectedProductIds: z.array(z.string()).optional(),
  productFlags: patchSiteSchema.shape.productFlags,
  siteId: z.string().optional(),
  id: z.string(),
  version: z.number().int().positive(),
  createdAt: z.string(),
  site: siteSchema,
  products: z.array(productSchema),
});

export const restoreBackupSchema = z.object({
  productFlags: patchSiteSchema.shape.productFlags,
  siteId: z.string().optional(),
  savedAt: z.string(),
  targetVersion: z.number().int().positive(),
  site: siteSchema,
});

export const onboardingSchema = z.object({
  seenAt: z.string().datetime().optional(),
  dismissedAt: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
});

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
});
export type StudioState = z.infer<typeof stateSchema>;

export const workspaceResponseSchema = z.object({
  tenantId: z.string().min(1),
  revision: z.number().int().positive(),
  updatedAt: z.string(),
  state: stateSchema,
});
export type WorkspaceResponse = z.infer<typeof workspaceResponseSchema>;

export const backupEnvelopeSchema = z.object({
  format: z.literal("businesshub-backup-v1"),
  exportedAt: z.string(),
  state: stateSchema,
});

// ===== 2. N6 身份认证、租户与 RBAC 权限矩阵（G1 / G2 / G3）=====

export const roleSchema = z.enum([
  "owner",
  "admin",
  "merchandiser",
  "editor",
  "operator",
  "reviewer",
  "viewer",
]);
export type Role = z.infer<typeof roleSchema>;

// Membership creation requires a password; adding an existing user does not reset it.
export const memberPasswordSchema = z.string().min(8).refine(value => value.trim().length > 0,
  "密码不得全部为空白字符");

export type Permission =
  | "workspace:read"
  | "workspace:write"
  | "catalog:write"
  | "catalog:approve"
  | "catalog:delete"
  | "site:create"
  | "site:archive"
  | "site:list_manage"
  | "site:write"
  | "release:publish"
  | "release:rollback"
  | "automation:run"
  | "ai:generate"
  | "ai:accept"
  | "channel:sync"
  | "tenant:manage";

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: [
    "workspace:read",
    "workspace:write",
    "catalog:write",
    "catalog:approve",
    "catalog:delete",
    "site:write",
    "release:publish",
    "release:rollback",
    "automation:run",
    "ai:generate",
    "ai:accept",
    "channel:sync",
    "tenant:manage",
    "site:create",
    "site:archive",
    "site:list_manage",
  ],
  admin: [
    "workspace:read",
    "workspace:write",
    "catalog:write",
    "catalog:approve",
    "catalog:delete",
    "site:write",
    "release:publish",
    "release:rollback",
    "automation:run",
    "ai:generate",
    "ai:accept",
    "channel:sync",
    "tenant:manage",
    "site:create",
    "site:archive",
    "site:list_manage",
  ],
  merchandiser: [
    "workspace:read",
    "workspace:write",
    "catalog:write",
    "catalog:approve",
    "ai:generate",
    "ai:accept",
    "channel:sync",
  ],
  editor: [
    "workspace:read",
    "workspace:write",
    "catalog:write",
    "site:write",
    "ai:generate",
    "ai:accept",
  ],
  operator: [
    "site:list_manage",
    "workspace:read",
    "workspace:write",
    "site:write",
    "release:publish",
    "automation:run",
    "ai:generate",
    "channel:sync",
  ],
  reviewer: ["workspace:read", "catalog:approve", "ai:accept"],
  viewer: ["workspace:read"],
};

export function hasPermission(role: Role, perm: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(perm) ?? false;
}

// ===== 3. N3 LLM 文案建议与 P0-A 精确可逆状态契约 =====

export const llmProviderIdSchema = z.enum([
  "auto",
  "openai",
  "anthropic",
  "gemini",
  "mock",
]);
export type LlmProviderId = z.infer<typeof llmProviderIdSchema>;

export const suggestionTargetSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("product"),
    productId: z.string().min(1),
    field: z.enum(["description", "seoTitle"]),
  }),
  z.object({
    kind: z.literal("site"),
    siteId: z.string().min(1).optional(),
    field: z.enum(["kicker", "headline", "description", "cta"]),
  }),
]);
export type SuggestionTarget = z.infer<typeof suggestionTargetSchema>;

export const TARGET_FIELD_MAX_LENGTH: Record<string, number> = {
  "product.description": 3000,
  "product.seoTitle": 70,
  "site.kicker": 100,
  "site.headline": 160,
  "site.description": 600,
  "site.cta": 60,
};

export const providerOutputSchema = z
  .object({
    content: z.string().trim().min(1, "生成内容不能为空"),
    rationale: z.string().trim().max(300).optional(),
  })
  .strict();
export type ProviderOutput = z.infer<typeof providerOutputSchema>;

export const reviewStatusSchema = z.enum([
  "pending",
  "accepted",
  "rejected",
  "revoked",
]);
export type ReviewStatus = z.infer<typeof reviewStatusSchema>;

export const suggestionSchema = z.object({
  siteId: z.string().optional(),
  id: z.string(),
  tenantId: z.string(),
  target: suggestionTargetSchema,
  content: z.string(),
  rationale: z.string().optional(),
  generatedBy: z.string(),
  source: z.literal("llm_suggestion"),
  promptVersion: z.string(),
  reviewStatus: reviewStatusSchema,
  previousValue: z.string().optional(),
  previousStatus: productStatusSchema.optional(),
  cost: z.object({
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    estimatedUsdMicros: z.number().int().nonnegative(),
  }),
  createdBy: z.string(),
  decidedBy: z.string().optional(),
  createdAt: z.string(),
  decidedAt: z.string().optional(),
});
export type Suggestion = z.infer<typeof suggestionSchema>;

export const generateSuggestionInputSchema = z.object({
  provider: llmProviderIdSchema.default("auto"),
  model: z.unknown().optional(),
  target: suggestionTargetSchema,
  draft: productSchema.pick({ name: true, category: true }).optional(),
  tone: z.string().trim().max(80).optional(),
  language: z.string().trim().max(20).optional(),
});
export type GenerateSuggestionInput = z.infer<
  typeof generateSuggestionInputSchema
>;

export const batchGenerateInputSchema = z.object({
  provider: llmProviderIdSchema.default("auto"),
  model: z.unknown().optional(),
  fields: z
    .array(z.enum(["description", "seoTitle"]))
    .min(1)
    .max(2)
    .default(["description", "seoTitle"]),
  maxProducts: z.number().int().min(1).max(20).default(10),
  tone: z.string().trim().max(80).optional(),
  language: z.string().trim().max(20).optional(),
});

// ===== 4. P1-A Shopify 连接器与 P1-B 后台调度契约 =====

export const shopifyHostSchema = z
    .string()
    .trim()
    .min(4)
    .max(120)
    .refine(
      isShopifyHost,
      "请输入合法的 Shopify 店铺域名（如 brand-store.myshopify.com）",
    )
    .transform((s) => s.toLowerCase());

export const shopifyConnectInputSchema = z.object({
  shopDomain: shopifyHostSchema,
  accessToken: z.string().trim().min(6).max(256).optional(),
  webhookSecret: z.string().trim().max(256).optional(),
  sandboxMode: z.boolean().default(false),
});

export type ShopifyConnectionView = {
  tenantId: string;
  shopDomain: string;
  maskedToken: string;
  hasWebhookSecret: boolean;
  sandboxMode: boolean;
  status: "connected" | "disconnected" | "error";
  lastSyncedAt?: string;
  updatedAt: string;
};

export type ShopifyProductMapping = {
  id: string;
  tenantId: string;
  localProductId: string;
  sku: string;
  shopifyProductId: string;
  shopifyVariantId: string;
  shopifyInventoryItemId: string;
  lastSyncedAt: string;
  remoteUpdatedAt: string;
  syncStatus: "synced" | "conflict" | "pending_push";
  conflict?: {
    detectedAt: string;
    fields: Array<{
      field: "name" | "description" | "seoTitle" | "priceCents" | "stock";
      localValue: string | number;
      remoteValue: string | number;
    }>;
    remoteSnapshot: {
      title: string;
      description: string;
      seoTitle: string;
      priceCents: number;
      stock: number;
      updatedAt: string;
    };
  };
};

export type ShopifyWebhookJob = {
  id: string;
  tenantId: string;
  webhookId: string;
  topic: string;
  status: "processed" | "retrying" | "dead_letter";
  attempts: number;
  lastError?: string;
  nextRetryAt?: string;
  payloadSummary: string;
  createdAt: string;
  updatedAt: string;
};

export const schedulerConfigSchema = z.object({
  enabled: z.boolean(),
  intervalMinutes: z.number().int().min(1).max(1440).default(60),
  lowStockThreshold: z.number().int().min(1).max(10_000).default(10),
  timezone: z.string().trim().min(1).max(60).default("UTC"),
  notifyWebhookUrl: z.string().trim().max(300)
    .refine(value => !value || isNotificationUrl(value), "Notification destination must be a public HTTP(S) URL on its default port")
    .optional(),
});
export type SchedulerConfig = z.infer<typeof schedulerConfigSchema> & {
  lastRunAt?: string;
  lastRunSummary?: string;
};

export function createDefaultStudioSeed(): StudioState {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    products: [
      {
        id: "p-tote",
        name: "Aster Daily Tote",
        sku: "AST-TOTE-001",
        category: "Carry",
        priceCents: 12800,
        stock: 24,
        description:
          "重磅有机棉帆布日常托特包，内置笔记本隔层与黄铜按扣，兼顾通勤与短途出行。",
        seoTitle: "Aster Daily Tote | 有机棉通勤托特包",
        status: "ready",
        updatedAt: now,
        palette: "sand",
      },
      {
        id: "p-ceramic",
        name: "Kuro Pour-Over Set",
        sku: "KUR-SET-014",
        category: "Tableware",
        priceCents: 8600,
        stock: 8,
        description: "手工哑光黑釉手冲咖啡滤杯与分享壶套装，适合 1–2 人日常冲煮。",
        seoTitle: "Kuro 手冲咖啡陶瓷套装 | 独立家居器具",
        status: "review",
        updatedAt: now,
        palette: "stone",
      },
      {
        id: "p-shirt",
        name: "Noma Linen Shirt",
        sku: "NOMA-LIN-020",
        category: "Apparel · New",
        priceCents: 11200,
        stock: 32,
        description: "",
        seoTitle: "",
        status: "draft",
        updatedAt: now,
        palette: "sage",
      },
      {
        id: "p-candle",
        name: "Moss Candle No. 3",
        sku: "MOS-CND-003",
        category: "Home Fragrance",
        priceCents: 4200,
        stock: 6,
        description: "大豆蜡植物香氛蜡烛，雪松、苔藓与佛手柑木质调，燃烧时长约 45 小时。",
        seoTitle: "Moss Candle No. 3 | 雪松木质调大豆蜡香氛蜡烛",
        status: "ready",
        updatedAt: now,
        palette: "clay",
      },
      {
        id: "p-lamp",
        name: "Arc Desk Lamp",
        sku: "ARC-LMP-007",
        category: "Lighting",
        priceCents: 19500,
        stock: 18,
        description: "阳极氧化铝桌面阅读灯，支持三档暖白无频闪调光。",
        seoTitle: "Arc Desk Lamp | 极简桌面调光阅读灯",
        status: "ready",
        updatedAt: now,
        palette: "stone",
      },
    ],
    site: {
      brand: "Atelier Noma",
      template: "atelier",
      kicker: "SEASONAL OBJECTS / SMALL BATCH",
      headline: "Quiet tools for everyday living.",
      description:
        "围绕耐看材质与克制设计打造的小批量生活器物，从工作室直达你的日常空间。",
      cta: "浏览当季选品",
      generated: false,
      productIds: ["p-tote", "p-candle", "p-lamp"],
    },
    workflows: [
      {
        id: "stock",
        name: "低库存检查",
        description: "库存低于 10 件时创建补货任务，相同未完成任务不重复创建。",
        enabled: true,
        config: { lowStockThreshold: 10, autoRunOnChange: false },
      },
      {
        id: "content",
        name: "商品内容缺失检查",
        description: "扫描缺少商品描述或 SEO 标题的目录项并派发补齐任务。",
        enabled: true,
        config: { autoRunOnChange: false },
      },
      {
        id: "readiness",
        name: "站点发布就绪检查",
        description: "当站点草稿尚未保存或未关联商品时提醒运营跟进。",
        enabled: false,
      },
    ],
    tasks: [
      {
        id: "t-seed-1",
        title: "核对夏季新品条码与库存盘点",
        source: "手动创建",
        state: "todo",
        priority: "high",
      },
    ],
    runs: [],
    releases: [],
  };
}

export const customProtocolSchema = z.enum(["openai-compatible", "anthropic-messages", "gemini-generate-content"]);
export type CustomProtocol = z.infer<typeof customProtocolSchema>;
export const customEffortSchema = z.enum(["low", "medium", "high"]);

const customRawText = z.string().refine(value => Array.from(value).every(char => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127));
const customText = customRawText
  .transform(value => value.replace(/^ +| +$/g, ""))
  .refine(value => value.trim().length > 0);
export const customModelSchema = customText.refine(value => [...value].length <= 200 &&
  !/[?#%\\]/.test(value) && !value.includes("..") && !/[\uD800-\uDFFF]/u.test(value));
const customPrice = z.number().finite().nonnegative().nullable();

export const customConfigSchema = z.object({
  configName: customRawText.refine(value => value.trim().length > 0),
  protocol: customProtocolSchema.default("openai-compatible"),
  baseUrl: customText.refine(value => Buffer.byteLength(value) <= 2048),
  apiKey: customText.refine(value => Buffer.byteLength(value) <= 8192).optional(),
  defaultModelId: customModelSchema.optional(),
  presetModels: z.array(customModelSchema).default([]),
  supportsReasoningEffort: z.boolean().default(false),
  reasoningEffort: customEffortSchema.optional(),
  prices: z.array(z.object({
    model: customModelSchema,
    inputUsdPerMillion: customPrice,
    outputUsdPerMillion: customPrice,
  }).strict()).default([]),
}).strict();
export type CustomConfig = z.infer<typeof customConfigSchema>;

export const customGenerationSchema = z.object({
  configRef: z.string().regex(/^[A-Za-z0-9_-]+$/),
  revision: z.number().int().positive().safe(),
  model: customModelSchema.optional(),
  reasoningEffort: customEffortSchema.optional(),
}).strict();

export const customSpendAlertItemSchema = z.object({
  localDay: z.iso.date(),
  threshold: z.union([z.literal(80), z.literal(100)]),
  totalUsdMicros: z.number().finite().nonnegative(),
}).strict();

export const customSpendAlertsResponseSchema = z.object({
  enabled: z.boolean(),
  ceilingMicros: z.number().int().safe().positive().nullable(),
  timezone: z.string().min(1).nullable(),
  localDay: z.iso.date().nullable(),
  alerts: z.array(customSpendAlertItemSchema).max(2),
}).strict();

export const customSpendAlertAckRequestSchema = z.object({
  localDay: z.iso.date(),
  threshold: z.union([z.literal(80), z.literal(100)]),
}).strict();

export const customSpendAlertAckActionSchema = customSpendAlertAckRequestSchema.extend({ kind: z.literal("ackAlert") });

export const customSpendAlertAckResponseSchema = z.discriminatedUnion("claimed", [
  z.object({ claimed: z.literal(true), alert: customSpendAlertItemSchema }).strict(),
  z.object({ claimed: z.literal(false), alert: z.null() }).strict(),
]);

export const customTestRequestSchema = customGenerationSchema.omit({ reasoningEffort: true })
  .extend({ confirmed: z.literal(true) }).strict();

export const customTestFailureSchema = z.discriminatedUnion("code", [
  z.object({ code: z.literal("TEST_RESPONSE_INVALID"), retryable: z.literal(false),
    failedCheck: z.enum(["json_parse", "ok_field_mismatch"]) }).strict(),
  z.object({ code: z.literal("PROVIDER_IDENTITY_INVALID"), retryable: z.literal(false) }).strict(),
  z.object({ code: z.literal("TEST_RATE_LIMITED"), retryable: z.literal(true) }).strict(),
]);

const testCounts = { inputTokens: z.number().int().nonnegative(), outputTokens: z.number().int().nonnegative() };
const testIdentity = { testPassed: z.literal(true), requestedModel: customModelSchema,
  returnedModel: z.string().refine(id => id.trim().length > 0),
  identityStatus: z.enum(["verified", "unverified_model_identity"]) };
export const customTestResponseSchema = z.union([
  z.object({ ...testIdentity, usageStatus: z.literal("absent"), spendCalculated: z.literal(false) }).strict(),
  z.object({ ...testIdentity, usageStatus: z.literal("malformed_usage"), spendCalculated: z.literal(false) }).strict(),
  z.object({ ...testIdentity, ...testCounts, usageStatus: z.literal("returned"), spendCalculated: z.literal(false) }).strict(),
  z.object({ ...testIdentity, ...testCounts, usageStatus: z.literal("returned"), spendCalculated: z.literal(true),
    costUsd: z.number().finite().nonnegative() }).strict(),
]).refine(r => (r.identityStatus === "verified") === (r.requestedModel === r.returnedModel));

const hostingEnvironmentSchema = z.enum(["preview","production"]);
export const domainGenerationSchema = z.number().int().positive();
const hostingIncumbent = {
  environment:hostingEnvironmentSchema, expectedEnvironmentGeneration:z.number().int().nonnegative(),
  expectedIncumbentPrimaryId:z.string().min(1).nullable(),
  expectedIncumbentPrimaryGeneration:z.number().int().nonnegative(),
};
export const registerDomainSchema = z.strictObject({...hostingIncumbent,hostname:z.string().trim().regex(/^[a-zA-Z0-9.-]+$/).toLowerCase()});
export const promoteDomainSchema = z.strictObject({...hostingIncumbent,expectedDomainGeneration:domainGenerationSchema});
export const versionedDomainSchema = z.strictObject({environment:hostingEnvironmentSchema,expectedDomainGeneration:domainGenerationSchema.optional()});

export const hostingRevocationSchema = z.strictObject({
  siteId:z.string().min(1).nullable().default(null),targetKind:z.enum(["product","release","asset"]),
  targetId:z.string().trim().min(1),reason:z.string().trim().min(1),
});
export const revocationLimitSchema = z.coerce.number().int().min(1).max(50);
export const revocationCursorSchema = z.uuid();

export type HostingEnvironment = z.infer<typeof hostingEnvironmentSchema>;
export type RegisterDomainInput = z.infer<typeof registerDomainSchema>;
export type PromoteDomainInput = z.infer<typeof promoteDomainSchema>;
export type HostingRevocationInput = z.infer<typeof hostingRevocationSchema>;
export type HostedDomain = {
  id:string; environment:HostingEnvironment; kind:"custom"; hostname:string; isPrimary:boolean; domainGeneration:number;
  status:"pending_ownership"|"verified_ownership"|"tls_pending"|"ready"|"failed"|"suspended"|"retired";
  ownershipVerifiedAt:string|null; tlsVerifiedAt:string|null; lastCheckedAt:string|null; expiresAt:string|null;
  challengeExpiresAt:string|null; lastErrorCode:string|null; proofReady:boolean; dnsVerified:boolean;
  challengeInstructions:{type:"TXT";name:string}|null;
};
export type HostedEnvironment = {
  environment:HostingEnvironment; generation:number; status:"empty"|"live"|"degraded"|"unpublished";
  currentReleaseId:string|null; activeDomainBindingId:string|null; activeDomainGeneration:number|null;
  activeBundleKey:string|null; activeContentManifestSha256:string|null; activatedAt:string|null;
  activeHostname:string|null; primaryHostname:string|null; primaryProofReady:boolean; activeProofReady:boolean;
  measuredHealth:{
    status:"unobserved"|"unknown"|"healthy"|"degraded"|"stale";
    source:"none"|"pre_commit_probe"|"post_commit_monitor"|"domain_monitor";
    checkedAt:string|null; freshUntil:string|null; generationChecked:number|null; detailCode:string|null;
  };
};
export type HostedJob = {
  jobId:string; targetId:string; stage:string; attempt:number; traceId:string;
  status:"queued"|"running"|"failed"|"succeeded"|"dead_letter"; safeErrorCode:string|null;
};
export type RevocationTarget = {targetKind:"asset"|"product"|"release"; targetId:string};
export type HostedRevocation = RevocationTarget & {
  revocationId:string; siteId:string|null; reason:string; revokedBy:string; revokedAt:string;
};
export type RollbackPreview = {
  currentProductionGeneration:number; incumbentReleaseId:string|null; targetReleaseId:string;
  withdrawnProductIds:string[]; revokedTargets:RevocationTarget[]; withdrawalPolicy:"8b-Permissive-Withdrawal";
  eligible:boolean; rollbackPreviewDigest:string;
  diff:{added:string[]; modified:string[]; unchanged:string[]; removed:string[]};
};
export const hostingErrors = {
  SITE_NOT_FOUND:404, JOB_NOT_FOUND:404, DOMAIN_NOT_FOUND:404, RELEASE_NOT_FOUND:404, ASSET_NOT_FOUND:404,
  PERMISSION_DENIED:403, SEPARATION_OF_DUTIES_REQUIRED:403, IDEMPOTENCY_KEY_REQUIRED:400,
  IDEMPOTENCY_KEY_CONFLICT:409, VERSION_CONFLICT:409, APPROVAL_STALE_DOMAIN:409, APPROVAL_STALE_POLICY:409,
  DOMAIN_PROOF_EXPIRED:409, DOMAIN_PROOF_SUSPENDED:409, DOMAIN_NOT_READY:409, DOMAIN_DNS_MISMATCH:409,
  DOMAIN_ENVIRONMENT_MISMATCH:409, DOMAIN_RETIRE_FORBIDDEN_PRIMARY_OR_ACTIVE:409, DOMAIN_ALREADY_RETIRED:409,
  HOSTNAME_IN_USE:409, DOMAIN_SLOT_OCCUPIED:409, LIVE_RELEASE_HOST_MISMATCH:409, SITE_HOSTING_ACTIVE:409,
  ROLLBACK_WITHDRAWAL_DISCLOSURE_STALE:409, INVALID_STATE:409, PAYLOAD_TOO_LARGE:413,
  PLATFORM_MANAGED_DOMAIN_UNSUPPORTED_FOR_STUDIO_HOSTING:422, PREVIEW_DOMAIN_NOT_READY:422,
  PRODUCTION_DOMAIN_NOT_READY:422, RELEASE_CHECK_FAILED:422, RELEASE_MEDIA_MISSING:422,
  ROLLBACK_CONTAINS_REVOKED_CONTENT:422, RELEASE_CONTAINS_REVOKED_CONTENT:422, VALIDATION_FAILED:422,
  RATE_LIMITED:429, ADAPTER_UNAVAILABLE:503,
} as const;
