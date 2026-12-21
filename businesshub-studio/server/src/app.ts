import { handleHostingRoute } from "./modules/hosting/routes.js";
import { createHash } from "node:crypto";
import { randomBytes } from "node:crypto";
import { getHeapStatistics } from "node:v8";
import { AiGenerationSelectionError, CustomTestAction, prepareAiGeneration, runAcceptedCustomBatch, runAcceptedCustomGeneration } from "./modules/ai/acceptance.js";
import { readAiModels, selectableAiModels, type TenantAiModelContext } from "./modules/ai/models.js";
import { CustomInputError } from "./modules/ai/custom.js";
import { AiSettingsError, privateSettings, recordCustomConsent, maskedAiCredential, readTenantAiContext, sealAiCredential } from "./modules/ai/settings.js";
import { configuredAiRoute, type QualifiedModelList, type AiModelConfiguration, type AiRouteConfiguration } from "./modules/ai/configuration.js";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { z } from "zod";
import { outboundClient, OutboundRequestError, type OutboundClient } from "./modules/outbound.js";
import { legacyRows, permitsSiteReferences, WorkspaceChangeError } from "./modules/workspace/permissions.js";
import { ShopifyCredentialError, validateCredentialKeys, type CredentialKeys } from "./modules/shopify/credentials.js";
import {
  createSiteSchema,
  customTestRequestSchema,
  customSpendAlertsResponseSchema,
  customSpendAlertAckRequestSchema,
  customSpendAlertAckResponseSchema,
  customGenerationSchema,
  patchSiteSchema,
  listingSourceSchema,
  backupEnvelopeSchema,
  batchGenerateInputSchema,
  generateSuggestionInputSchema,
  hasPermission,
  memberPasswordSchema,
  ROLE_PERMISSIONS,
  roleSchema,
  schedulerConfigSchema,
  shopifyConnectInputSchema,
  shopifyHostSchema,
  stateSchema,
  workspaceResponseSchema,
  type Permission,
  type ProductStatus,
  type Role,
  type SchedulerConfig,
  type ShopifyConnectionView,
  type StudioState,
  type Suggestion,
  type WorkspaceResponse,
} from "./contracts.js";
import {
  VersionConflictError,
  MemberPasswordRequiredError,
  AiModelAcceptanceError,
  beginAiModelGeneration,
  type Repository,
  type SessionContext,
  type StoredShopifyConnection,
} from "./db/repository.js";
import {
  ADAPTER_REGISTRY,
  DEFAULT_CLIENT_USER_AGENT,
  LlmSuggestionError,
  AiRequestBudget,
  AiRequestBudgetError,
  PROMPT_VERSION,
  runValidatedSuggestionGeneration,
  buildSafePrompts,
  type ProviderEnvConfig,
} from "./modules/ai/providers.js";
import {
  decryptCredential,
  encryptCredential,
  fetchShopifyRemoteCatalog,
  maskToken,
  pushProductToShopifyRemote,
  reconcileShopifyPull,
  verifyShopifyWebhookHmac,
  type RemoteShopifyProduct,
} from "./modules/shopify/connector.js";

export type AppEnv = "development" | "production";

export type ServerOptions = {
  rollbackStorage?: Pick<import("./modules/hosting/adapter.js").HostingAdapter,"resolveServingMap">;
  retireCaches?: import("./modules/hosting/revocationService.js").RetireCaches;
  reservedHostingHosts?: string[];
  repo: Repository;
  appEnv?: AppEnv;
  providerConfig?: ProviderEnvConfig;
  aiModelContexts?: Readonly<Record<string, TenantAiModelContext>>;
  aiModelConfiguration?: AiModelConfiguration;
  aiConfiguredRoutes?: AiRouteConfiguration;
  aiCredentialKeys?: CredentialKeys;
  aiQualifiedModels?: readonly QualifiedModelList[];
  fetchImpl?: typeof fetch;
  outboundClient?: OutboundClient;
  customTestTransport?: ConstructorParameters<typeof CustomTestAction>[1];
  customTestNow?: () => number;
  corsOrigin?: string;
  corsOrigins?: string[];
  rateLimitPerMinute?: number;
  authRateLimitPerMinute?: number;
  tokenEncryptionSecret?: string;
  tokenEncryptionKeys?: CredentialKeys;
  realShopifyEnabled?: boolean;
};

class HttpError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

function aiSettingsStatus(code: string) {
  switch (code) {
    case "PERMISSION_DENIED": return 403;
    case "ALERT_NOT_ACTIVE":
    case "CONFIG_UNAVAILABLE": return 409;
    case "CREDENTIAL_REENTRY_REQUIRED":
    case "VALIDATION_FAILED": return 422;
    default: return 503;
  }
}

function requestDigest(body: unknown) {
  const canonical = JSON.stringify(body, (_key,value) => value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key,value[key]])) : value);
  return createHash("sha256").update(canonical).digest("hex");
}

function workspaceResponse(snapshot: WorkspaceResponse): WorkspaceResponse {
  const { tenantId, revision, updatedAt, state } = snapshot;
  return { tenantId, revision, updatedAt, state };
}

const legacyWorkspaceResponseSchema = workspaceResponseSchema.extend({
  tenantId: workspaceResponseSchema.shape.tenantId.optional(),
}).strict();

function replayResponse(
  cached: NonNullable<Awaited<ReturnType<Repository["getIdempotencyRecord"]>>>,
  tenantId: string,
  method: string,
  path: string,
  containsWorkspace = false,
): unknown {
  if (cached.method !== method || cached.path !== path) {
    throw new HttpError(409, "IDEMPOTENCY_KEY_CONFLICT", "幂等键已用于不同的请求");
  }
  if (!containsWorkspace || cached.statusCode < 200 || cached.statusCode >= 300) return cached.response;
  const parsed = legacyWorkspaceResponseSchema.safeParse(cached.response);
  if (!parsed.success || (parsed.data.tenantId !== undefined && parsed.data.tenantId !== tenantId)) {
    throw new HttpError(409, "IDEMPOTENCY_RESPONSE_INVALID", "缓存工作区身份无效，请使用新的幂等键");
  }
  // Legacy responses inherit identity from the authorized, tenant-scoped cache row, never the request body.
  return { ...(cached.response as Record<string, unknown>), tenantId };
}

// Reserve headroom across handlers for concatenation, UTF-8 decoding and parsed
// objects. Actual JSON expansion varies with its shape; this is an estimate.
let reservedBodyMemory = 0;
const bodyReservations = new WeakMap<IncomingMessage, number>();

function checkBodyMemory(additional = 0): void {
  const available = Math.min(process.availableMemory(), getHeapStatistics().total_available_size);
  if (available < reservedBodyMemory + additional + 8 * 1024 * 1024) {
    throw new HttpError(503, "SERVER_BUSY", "Insufficient memory to process requests");
  }
}

async function readRawBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    const estimate = 256 + 12 * buf.length;
    checkBodyMemory(estimate);
    reservedBodyMemory += estimate;
    bodyReservations.set(req, (bodyReservations.get(req) ?? 0) + estimate);
    chunks.push(buf);
  }
  checkBodyMemory();
  return chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
}

const batchCustomSuggestionSchema = batchGenerateInputSchema.omit({ provider: true, model: true })
  .extend(customGenerationSchema.shape).strict();
const singleCustomSuggestionSchema = generateSuggestionInputSchema.omit({ provider: true, model: true })
  .extend(customGenerationSchema.shape).strict();

async function readJsonBody(
  req: IncomingMessage,
  requireValue = false,
): Promise<unknown> {
  const rawBuf = await readRawBody(req);
  const raw = rawBuf.toString("utf-8").trim();
  if (!raw && !requireValue) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, "INVALID_JSON", "请求体不是合法 JSON");
  }
}

function extractAuth(req: IncomingMessage): {
  token: string | null;
  viaCookie: boolean;
} {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    return { token: authHeader.slice(7).trim(), viaCookie: false };
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    for (const part of cookieHeader.split(";")) {
      const [k, v] = part.trim().split("=");
      if (k === "bhs_session" && v) {
        return { token: decodeURIComponent(v), viaCookie: true };
      }
    }
  }
  return { token: null, viaCookie: false };
}

function toPublicShopifyConnection(
  stored: StoredShopifyConnection | null,
): ShopifyConnectionView | null {
  if (!stored) return null;
  return {
    tenantId: stored.tenantId,
    shopDomain: stored.shopDomain,
    maskedToken: stored.maskedToken,
    hasWebhookSecret: stored.hasWebhookSecret,
    sandboxMode: stored.sandboxMode,
    status: stored.status,
    lastSyncedAt: stored.lastSyncedAt,
    updatedAt: stored.updatedAt,
  };
}

/**
 * 服务端自动化巡检与自动核销执行器（供手动运行与后台定时器共用）
 */
export async function executeServerAutomationRun(opts: {
  repo: Repository;
  tenantId: string;
  actorId: string;
  triggerSource: "manual" | "scheduler";
  fetchImpl?: typeof fetch;
  outboundClient?: OutboundClient;
}): Promise<{
  createdTasks: number;
  autoResolvedTasks: number;
  scannedCount: number;
  summary: string;
  config: SchedulerConfig;
  state: StudioState;
  revision: number;
  tenantId: string;
  updatedAt: string;
}> {
  const { repo, tenantId, actorId, triggerSource } = opts;
  const schedCfg = await repo.getSchedulerConfig(tenantId);
  const ws = await repo.getWorkspace(tenantId);
  const nextState: StudioState = JSON.parse(JSON.stringify(ws.state));
  const now = new Date().toISOString();

  const stockWorkflow = nextState.workflows.find((w) => w.id === "stock");
  const threshold =
    stockWorkflow?.config?.lowStockThreshold ?? schedCfg.lowStockThreshold ?? 10;

  const defaultTasks = legacyRows(nextState,new Set()).tasks;
  let autoResolvedTasks = 0;
  for (const task of defaultTasks) {
    if (task.state === "done" || !task.dedupeKey) continue;
    if (task.dedupeKey.startsWith("stock:")) {
      const pid = task.dedupeKey.slice("stock:".length);
      const prod = nextState.products.find((p) => p.id === pid);
      if (!prod || prod.status === "archived" || prod.stock >= threshold) {
        task.state = "done";
        task.autoResolvedAt = now;
        autoResolvedTasks += 1;
      }
    } else if (task.dedupeKey.startsWith("content:")) {
      const pid = task.dedupeKey.slice("content:".length);
      const prod = nextState.products.find((p) => p.id === pid);
      if (
        !prod ||
        prod.status === "archived" ||
        (prod.description.trim().length > 0 && prod.seoTitle.trim().length > 0)
      ) {
        task.state = "done";
        task.autoResolvedAt = now;
        autoResolvedTasks += 1;
      }
    }
  }

  const activeProducts = nextState.products.filter(
    (p) => p.status !== "archived",
  );
  const enabledWorkflows = nextState.workflows.filter((w) => w.enabled);
  let totalCreated = 0;
  let totalScanned = 0;

  for (const wf of enabledWorkflows) {
    const newTaskIds: string[] = [];
    let deduped = 0;
    let scanned = 0;

    if (wf.id === "stock") {
      scanned = activeProducts.length;
      for (const p of activeProducts) {
        if (p.stock < threshold) {
          const dedupeKey = `stock:${p.id}`;
          const exists = defaultTasks.some(
            (t) => t.dedupeKey === dedupeKey && t.state !== "done",
          );
          if (exists) {
            deduped += 1;
          } else {
            const tid = `t-srv-${randomBytes(4).toString("hex")}`;
            nextState.tasks.unshift({
              id: tid,
              title: `补货：${p.name}（当前库存 ${p.stock}，低于阈值 ${threshold}）`,
              source: wf.name,
              state: "todo",
              priority: p.stock <= Math.max(2, Math.floor(threshold / 3)) ? "high" : "normal",
              dedupeKey,
              linkedProductId: p.id,
              linkedView: "products",
            });
            newTaskIds.push(tid);
          }
        }
      }
    } else if (wf.id === "content") {
      scanned = activeProducts.length;
      for (const p of activeProducts) {
        if (!p.description.trim() || !p.seoTitle.trim()) {
          const dedupeKey = `content:${p.id}`;
          const exists = defaultTasks.some(
            (t) => t.dedupeKey === dedupeKey && t.state !== "done",
          );
          if (exists) {
            deduped += 1;
          } else {
            const tid = `t-srv-${randomBytes(4).toString("hex")}`;
            nextState.tasks.unshift({
              id: tid,
              title: `补齐商品文案与 SEO：${p.name}`,
              source: wf.name,
              state: "todo",
              priority: "normal",
              dedupeKey,
              linkedProductId: p.id,
              linkedView: "products",
            });
            newTaskIds.push(tid);
          }
        }
      }
    } else if (wf.id === "readiness") {
      const result = await repo.siteRegistry({tenantId,actorId,traceId:"readiness",action:{kind:"readiness",scheduled:triggerSource === "scheduler"}});
      const sites = result.sites as {id:string;ready:boolean}[];
      scanned = sites.length;
      for (const site of sites) {
        const key = "readiness:site:" + site.id;
        const open = nextState.tasks.filter(task => task.state !== "done" &&
          (!task.linkedSiteId || task.linkedSiteId === site.id) && (!task.siteId || task.siteId === site.id) &&
          (task.dedupeKey === key || (site.id === "site-default" && ["readiness","readiness:site"].includes(task.dedupeKey ?? ""))));
        for (const [index,task] of open.entries()) {
          task.dedupeKey = key;
          task.linkedSiteId = site.id;
          if (site.ready && index === 0) {
            task.state = "done";
            task.autoResolvedAt = now;
            autoResolvedTasks++;
          } else if (index > 0) {
            task.state = "done";
          }
        }
        if (!site.ready && !open.length) {
          const id = "t-srv-" + randomBytes(4).toString("hex");
          nextState.tasks.unshift({id,title:"检查独立站门面选品与首版生成状态",source:wf.name,state:"todo",priority:"normal",
            dedupeKey:key,linkedSiteId:site.id,linkedView:"site"});
          newTaskIds.push(id);
        } else if (!site.ready) deduped++;
      }
    }

    totalCreated += newTaskIds.length;
    totalScanned += scanned;
    nextState.runs.unshift({
      id: `run-srv-${randomBytes(4).toString("hex")}`,
      workflowId: wf.id,
      title: `${wf.name}（${triggerSource === "scheduler" ? "后台定时巡检" : "云端即时巡检"}）`,
      createdAt: now,
      finishedAt: now,
      status: "success",
      createdTasks: newTaskIds.length,
      scannedCount: scanned,
      dedupedCount: deduped,
      failedCount: 0,
      taskIds: newTaskIds,
      triggerSource,
    });
  }

  nextState.runs = nextState.runs.slice(0, 50);

  const savedWs = await repo.saveWorkspace({
    tenantId,
    expectedRevision: ws.revision,
    state: nextState,
    actorId,
    eventType: `automation.v1.${triggerSource}_run`,
    traceId: `trc_sched_${randomBytes(4).toString("hex")}`,
  });

  const summary = `扫描 ${totalScanned} 项，新建 ${totalCreated} 条待办，自动核销 ${autoResolvedTasks} 条已修复任务`;
  const updatedConfig = await repo.saveSchedulerConfig(tenantId, {
    ...schedCfg,
    lastRunAt: now,
    lastRunSummary: summary,
  });

  if (
    schedCfg.notifyWebhookUrl &&
    (totalCreated > 0 || autoResolvedTasks > 0)
  ) {
    try {
      await (opts.outboundClient ?? outboundClient).request(schedCfg.notifyWebhookUrl, {
        kind: "notification", tenantId,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": DEFAULT_CLIENT_USER_AGENT,
        },
        body: JSON.stringify({
          event: "businesshub.automation.completed",
          tenantId,
          triggerSource,
          createdTasks: totalCreated,
          autoResolvedTasks,
          summary,
          timestamp: now,
        }),
      });
    } catch {
      // 通知 Webhook 异常不阻断主巡检落库
    }
  }

  return {
    createdTasks: totalCreated,
    autoResolvedTasks,
    scannedCount: totalScanned,
    summary,
    config: updatedConfig,
    state: savedWs.state,
    revision: savedWs.revision,
    tenantId: savedWs.tenantId,
    updatedAt: savedWs.updatedAt,
  };
}

export function createBusinessHubServer(options: ServerOptions) {
  const aiRequestBudget = new AiRequestBudget();
  const { repo } = options;
  const testAction = new CustomTestAction(repo, options.customTestTransport, options.customTestNow);
  const appEnv: AppEnv =
    options.appEnv ??
    (process.env.APP_ENV === "production" ||
    process.env.NODE_ENV === "production"
      ? "production"
      : "development");
  const isProd = appEnv === "production";
  const realShopifyEnabled = options.realShopifyEnabled ?? false;
  if (options.tokenEncryptionKeys !== undefined && options.tokenEncryptionSecret !== undefined) {
    throw new ShopifyCredentialError("SHOPIFY_CREDENTIAL_KEY_INVALID", "Choose one explicit key configuration format");
  }
  const keyInput = options.tokenEncryptionKeys ?? options.tokenEncryptionSecret;
  const credentialKeys = keyInput === undefined ? undefined : validateCredentialKeys(keyInput);
  if (isProd && realShopifyEnabled) validateCredentialKeys(credentialKeys);

  function requireShopifyMode(sandboxMode: boolean) {
    if (!sandboxMode && !realShopifyEnabled) {
      throw new HttpError(403, "REAL_SHOPIFY_DISABLED", "真实 Shopify 尚未显式启用");
    }
    if (!sandboxMode) validateCredentialKeys(credentialKeys);
  }

  // P1-C：解析允许的 CORS 来源列表；生产档位严格禁止通配符 *
  const rawCorsList =
    options.corsOrigins ??
    (options.corsOrigin
      ? options.corsOrigin
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : process.env.CORS_ORIGINS
        ? process.env.CORS_ORIGINS.split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : isProd
          ? []
          : ["*"]);

  if (isProd && (rawCorsList.length === 0 || rawCorsList.includes("*"))) {
    throw new Error(
      "SECURITY_MISCONFIGURATION: 生产环境（APP_ENV=production）必须显式配置白名单 CORS_ORIGINS，禁止使用通配符 *",
    );
  }

  const rateLimitMax = options.rateLimitPerMinute ?? (isProd ? 180 : 600);
  const authRateLimitMax = options.authRateLimitPerMinute ?? (isProd ? 30 : 120);
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();

  // 沙箱模拟店铺远端目录内存状态（按 tenantId 隔离，用于无真实店铺时的完整推拉与冲突演练）
  const sandboxRemoteStores = new Map<string, Map<string, RemoteShopifyProduct>>();
  const getSandboxStore = (tenantId: string) => {
    let store = sandboxRemoteStores.get(tenantId);
    if (!store) {
      store = new Map<string, RemoteShopifyProduct>();
      const now = new Date().toISOString();
      store.set("AST-TOTE-001", {
        shopifyProductId: "shp_prod_1001",
        shopifyVariantId: "shp_var_2001",
        shopifyInventoryItemId: "shp_inv_3001",
        sku: "AST-TOTE-001",
        title: "Aster Daily Tote",
        description:
          "重磅有机棉帆布日常托特包，内置笔记本隔层与黄铜按扣，兼顾通勤与短途出行。",
        seoTitle: "Aster Daily Tote | 有机棉通勤托特包",
        category: "Carry",
        priceCents: 12800,
        stock: 24,
        updatedAt: now,
      });
      store.set("SHP-MUG-088", {
        shopifyProductId: "shp_prod_1002",
        shopifyVariantId: "shp_var_2002",
        shopifyInventoryItemId: "shp_inv_3002",
        sku: "SHP-MUG-088",
        title: "Studio Stoneware Mug",
        description: "手工柴烧粗陶马克杯，容量 320ml，适合手冲咖啡与热茶。",
        seoTitle: "Studio Stoneware Mug | 手工粗陶咖啡杯",
        category: "Tableware",
        priceCents: 3800,
        stock: 15,
        updatedAt: now,
      });
      sandboxRemoteStores.set(tenantId, store);
    }
    return store;
  };

  function resolveCorsHeaders(req: IncomingMessage): Record<string, string> {
    const reqOrigin =
      typeof req.headers.origin === "string" ? req.headers.origin.trim() : "";
    if (rawCorsList.includes("*")) {
      return {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers":
          "Content-Type, Authorization, If-Match, Idempotency-Key",
        "Access-Control-Allow-Methods":
          "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      };
    }
    const matched = reqOrigin && rawCorsList.includes(reqOrigin)
      ? reqOrigin
      : rawCorsList[0];
    return {
      "Access-Control-Allow-Origin": matched,
      "Access-Control-Allow-Credentials": "true",
      Vary: "Origin",
      "Access-Control-Allow-Headers":
        "Content-Type, Authorization, If-Match, Idempotency-Key",
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    };
  }

  function buildSessionCookie(token: string): string {
    const parts = [
      `bhs_session=${encodeURIComponent(token)}`,
      "HttpOnly",
      "Path=/",
      "SameSite=Lax",
    ];
    if (isProd) parts.push("Secure");
    return parts.join("; ");
  }

  function checkRateLimit(key: string, maxPerMin: number) {
    const now = Date.now();
    const entry = rateBuckets.get(key);
    if (!entry || now >= entry.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      return;
    }
    entry.count += 1;
    if (entry.count > maxPerMin) {
      throw new HttpError(
        429,
        "RATE_LIMITED",
        "请求过于频繁，请稍后再试",
      );
    }
  }

  function sendJson(
    req: IncomingMessage,
    res: ServerResponse,
    statusCode: number,
    payload: unknown,
    traceId: string,
    extraHeaders?: Record<string, string>,
  ) {
    res.writeHead(statusCode, {
      "Content-Type": "application/json; charset=utf-8",
      "X-Trace-Id": traceId,
      ...resolveCorsHeaders(req),
      ...extraHeaders,
    });
    res.end(JSON.stringify(payload));
  }

  const getProviderConfig = (): ProviderEnvConfig => ({
    openaiApiKey:
      options.providerConfig?.openaiApiKey ?? process.env.OPENAI_API_KEY,
    openaiBaseUrl:
      options.providerConfig?.openaiBaseUrl ?? process.env.OPENAI_BASE_URL,
    openaiModel: options.providerConfig?.openaiModel ?? process.env.OPENAI_MODEL,
    anthropicApiKey:
      options.providerConfig?.anthropicApiKey ?? process.env.ANTHROPIC_API_KEY,
    anthropicBaseUrl:
      options.providerConfig?.anthropicBaseUrl ?? process.env.ANTHROPIC_BASE_URL,
    anthropicModel:
      options.providerConfig?.anthropicModel ?? process.env.ANTHROPIC_MODEL,
    geminiApiKey:
      options.providerConfig?.geminiApiKey ?? process.env.GEMINI_API_KEY,
    geminiBaseUrl:
      options.providerConfig?.geminiBaseUrl ?? process.env.GEMINI_BASE_URL,
    geminiModel: options.providerConfig?.geminiModel ?? process.env.GEMINI_MODEL,
    // P1-C：生产环境默认关闭 Mock 静默降级，必须配置真实模型密钥才允许生成
    allowMockFallback:
      options.providerConfig?.allowMockFallback ?? !isProd,
    requestTimeoutMs: options.providerConfig?.requestTimeoutMs ?? 25_000,
  });

  function verifyCookieOriginCsrf(req: IncomingMessage, viaCookie: boolean) {
    if (!viaCookie) return;
    const method = (req.method ?? "GET").toUpperCase();
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;
    const origin =
      typeof req.headers.origin === "string" ? req.headers.origin.trim() : "";
    if (!origin) return;
    if (rawCorsList.includes("*")) return;
    if (!rawCorsList.includes(origin)) {
      throw new HttpError(
        403,
        "CSRF_ORIGIN_MISMATCH",
        "拒绝跨站状态变更请求：Origin 不在受信任白名单内",
      );
    }
  }

  async function requireAuth(req: IncomingMessage): Promise<{
    session: SessionContext;
    rawToken: string;
  }> {
    const { token: rawToken, viaCookie } = extractAuth(req);
    if (!rawToken) {
      throw new HttpError(401, "UNAUTHENTICATED", "请先登录服务端会话");
    }
    verifyCookieOriginCsrf(req, viaCookie);
    const session = await repo.resolveSession(rawToken);
    if (!session) {
      throw new HttpError(
        401,
        "SESSION_EXPIRED",
        "登录会话无效或已过期，请重新登录",
      );
    }
    return { session, rawToken };
  }

  async function requireTenantAccess(
    req: IncomingMessage,
    tenantId: string,
    requiredPerm: Permission,
  ): Promise<{ session: SessionContext; role: Role }> {
    const { session } = await requireAuth(req);
    const membership = await repo.getMembership(tenantId, session.user.id);
    if (!membership || membership.status !== "active") {
      throw new HttpError(
        403,
        "TENANT_ACCESS_DENIED",
        "拒绝访问：你没有该商家租户的成员权限",
      );
    }
    if (!hasPermission(membership.role, requiredPerm)) {
      throw new HttpError(
        403,
        "PERMISSION_DENIED",
        `权限不足：当前角色「${membership.role}」缺少动作权限「${requiredPerm}」`,
        { details: { deniedAreas: [requiredPerm] } },
      );
    }
    return { session, role: membership.role };
  }

  async function applyShopifyWebhookPayload(
    tenantId: string,
    topic: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    if (payload.simulateFailure === true) {
      throw new Error("模拟远端 Webhook 下游处理暂时不可用");
    }
    const ws = await repo.getWorkspace(tenantId);
    const nextState: StudioState = JSON.parse(JSON.stringify(ws.state));
    const mappings = await repo.listShopifyMappings(tenantId);
    const now = new Date().toISOString();

    if (topic === "products/update" || topic === "products/create") {
      const shopifyProductId = String(payload.id ?? "");
      const variants = Array.isArray(payload.variants)
        ? (payload.variants as Array<Record<string, unknown>>)
        : [];
      const v0 = variants[0] ?? {};
      const sku = String(v0.sku ?? `SHP-${shopifyProductId || "ITEM"}`)
        .trim()
        .replace(/[^A-Za-z0-9_-]/g, "-")
        .toUpperCase();
      const priceFloat = Number.parseFloat(String(v0.price ?? "10"));
      const priceCents = Math.max(
        100,
        Math.round((Number.isFinite(priceFloat) ? priceFloat : 10) * 100),
      );
      const stock = Math.max(0, Number(v0.inventory_quantity ?? 0));
      const remoteItem: RemoteShopifyProduct = {
        shopifyProductId: shopifyProductId || `shp_prod_${sku.toLowerCase()}`,
        shopifyVariantId: String(v0.id ?? `shp_var_${sku.toLowerCase()}`),
        shopifyInventoryItemId: String(
          v0.inventory_item_id ?? `shp_inv_${sku.toLowerCase()}`,
        ),
        sku,
        title: String(payload.title ?? sku).slice(0, 120),
        description: String(payload.body_html ?? "")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 3000),
        seoTitle: String(payload.title ?? sku).slice(0, 70),
        category: String(payload.product_type ?? "Shopify Webhook").slice(0, 80),
        priceCents,
        stock,
        updatedAt: String(payload.updated_at ?? now),
      };
      const reconciled = reconcileShopifyPull(
        nextState,
        mappings,
        [remoteItem],
        tenantId,
      );
      await repo.saveWorkspace({
        tenantId,
        expectedRevision: ws.revision,
        state: reconciled.nextState,
        actorId: "system:shopify-webhook",
        eventType: `shopify.webhook.${topic}`,
        traceId: `trc_wh_${randomBytes(4).toString("hex")}`,
      });
      await repo.upsertShopifyMappings(tenantId, reconciled.upsertedMappings);
      await repo.touchShopifyLastSynced(tenantId, now);
    } else if (topic === "inventory_levels/update") {
      const invId = String(payload.inventory_item_id ?? "");
      const available = Math.max(0, Number(payload.available ?? 0));
      const matched = mappings.find((m) => m.shopifyInventoryItemId === invId);
      if (matched) {
        const prod = nextState.products.find(
          (p) => p.id === matched.localProductId,
        );
        if (prod) {
          prod.stock = available;
          prod.updatedAt = now;
          await repo.saveWorkspace({
            tenantId,
            expectedRevision: ws.revision,
            state: nextState,
            actorId: "system:shopify-webhook",
            eventType: "shopify.webhook.inventory_updated",
            traceId: `trc_wh_${randomBytes(4).toString("hex")}`,
          });
          await repo.upsertShopifyMappings(tenantId, [
            {
              tenantId: matched.tenantId,
              localProductId: matched.localProductId,
              sku: matched.sku,
              shopifyProductId: matched.shopifyProductId,
              shopifyVariantId: matched.shopifyVariantId,
              shopifyInventoryItemId: matched.shopifyInventoryItemId,
              lastSyncedAt: now,
              remoteUpdatedAt: now,
              syncStatus: matched.syncStatus,
              conflict: matched.conflict,
            },
          ]);
        }
      }
    }
  }

  const server = createServer(async (req, res) => {
    const traceId = `trc_${randomBytes(6).toString("hex")}`;
    const method = req.method ?? "GET";
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const path = url.pathname;
    const clientIp = req.socket.remoteAddress || "local";
    let finishAiModelGeneration: (() => void) | undefined;

    if (method === "OPTIONS") {
      const cors = resolveCorsHeaders(req);
      const origin = typeof req.headers.origin === "string" ? req.headers.origin.trim() : "";
      const requestedMethod = req.headers["access-control-request-method"];
      const allowed = cors["Access-Control-Allow-Origin"];
      const assetPreflight =
        /^\/api\/v1\/tenants\/[^/]+\/sites\/[^/]+\/hosting\/assets$/.test(path) &&
        typeof requestedMethod === "string" && /^[ \t]*POST[ \t]*$/.test(requestedMethod) &&
        origin !== "" && !/^null$/i.test(origin) &&
        (allowed === "*" || allowed === origin);
      const headers = cors["Access-Control-Allow-Headers"];
      cors["Access-Control-Allow-Headers"] = assetPreflight ? headers + ", X-Asset-Metadata" : headers;
      res.writeHead(204, cors);
      res.end();
      return;
    }

    try {
      if ((method === "GET" && /^\/api\/v1\/tenants\/[^/]+\/ai\/custom-alerts$/.test(path)) ||
          (method === "POST" && /^\/api\/v1\/tenants\/[^/]+\/ai\/custom-alerts\/ack$/.test(path))) {
        res.setHeader("Cache-Control", "private, no-store");
      }
      const customSave = (method === "POST" && /^\/api\/v1\/tenants\/[^/]+\/ai\/custom-configs$/.test(path)) ||
        (method === "PATCH" && /^\/api\/v1\/tenants\/[^/]+\/ai\/custom-configs\/[a-f0-9]{32}\/[1-9]\d*$/.test(path));
      const customTest = (method === "GET" || method === "POST") &&
        /^\/api\/v1\/tenants\/[^/]+\/ai\/custom-configs\/([a-f0-9]{32})\/([1-9]\d*)\/test$/.exec(path);
      if (!customSave && !customTest) checkRateLimit(`ip:${clientIp}`, rateLimitMax);

      // 1. Health & Provider Readiness (不泄漏任何密钥原文！)
      if (method === "GET" && path === "/api/v1/health") {
        const cfg = getProviderConfig();
        sendJson(req, res, 200, {
          ok: true,
          appEnv,
          demoSessionEnabled: !isProd,
          driver: repo.driver,
          promptVersion: PROMPT_VERSION,
          providers: {
            openai: {
              configured: ADAPTER_REGISTRY.openai.isConfigured(cfg),
              defaultModel: cfg.openaiModel || "gpt-4o-mini",
            },
            anthropic: {
              configured: ADAPTER_REGISTRY.anthropic.isConfigured(cfg),
              defaultModel: cfg.anthropicModel || "claude-3-5-haiku-latest",
            },
            gemini: {
              configured: ADAPTER_REGISTRY.gemini.isConfigured(cfg),
              defaultModel: cfg.geminiModel || "gemini-2.5-flash",
            },
            mock: {
              configured: ADAPTER_REGISTRY.mock.isConfigured(cfg),
              defaultModel: "editorial-local-v1",
            },
          },
        }, traceId);
        return;
      }

      // 1b. Public Shopify Webhook Receiver (HMAC-SHA256 验签 + 幂等去重 + 死信重试队列)
      const webhookMatch = path.match(/^\/api\/v1\/webhooks\/shopify\/([^/]+)$/);
      if (method === "POST" && webhookMatch) {
        const tenantId = decodeURIComponent(webhookMatch[1]);
        const rawBuf = await readRawBody(req);
        const conn = await repo.getShopifyConnection(tenantId);
        if (!conn || !conn.encryptedWebhookSecret) {
          throw new HttpError(
            401,
            "WEBHOOK_SECRET_NOT_CONFIGURED",
            "该租户尚未配置 Shopify Webhook 签名密钥",
          );
        }
        requireShopifyMode(conn.sandboxMode);
        const secret = decryptCredential(
          conn.encryptedWebhookSecret,
          credentialKeys,
        );
        const sigHeader =
          typeof req.headers["x-shopify-hmac-sha256"] === "string"
            ? req.headers["x-shopify-hmac-sha256"]
            : undefined;
        if (!verifyShopifyWebhookHmac(rawBuf, sigHeader, secret)) {
          throw new HttpError(
            401,
            "INVALID_WEBHOOK_HMAC",
            "Shopify Webhook HMAC-SHA256 签名校验未通过",
          );
        }

        let parsedPayload: Record<string, unknown> = {};
        checkBodyMemory();
        try {
          parsedPayload = JSON.parse(rawBuf.toString("utf-8")) as Record<
            string,
            unknown
          >;
        } catch {
          throw new HttpError(400, "INVALID_JSON", "Webhook 载荷不是合法 JSON");
        }

        const webhookId =
          (typeof req.headers["x-shopify-webhook-id"] === "string" &&
            req.headers["x-shopify-webhook-id"].trim()) ||
          `wh_${randomBytes(6).toString("hex")}`;
        const topic =
          (typeof req.headers["x-shopify-topic"] === "string" &&
            req.headers["x-shopify-topic"].trim()) ||
          "products/update";
        const summary = `${topic} · ${String(parsedPayload.title ?? parsedPayload.inventory_item_id ?? parsedPayload.id ?? "event")}`.slice(
          0,
          120,
        );

        const initialRecord = await repo.recordShopifyWebhookJob({
          tenantId,
          webhookId,
          topic,
          status: "retrying",
          attempts: 1,
          payloadSummary: summary,
          payload: parsedPayload,
        });

        if (initialRecord.duplicate && initialRecord.job.status === "processed") {
          sendJson(req, res, 200, {
            ok: true,
            duplicate: true,
            job: initialRecord.job,
          }, traceId);
          return;
        }

        const attempts = initialRecord.duplicate
          ? initialRecord.job.attempts + 1
          : 1;
        try {
          await applyShopifyWebhookPayload(tenantId, topic, parsedPayload);
          const doneJob = await repo.updateShopifyWebhookJob({
            tenantId,
            jobId: initialRecord.job.id,
            status: "processed",
            attempts,
          });
          sendJson(req, res, 200, {
            ok: true,
            duplicate: false,
            job: doneJob,
          }, traceId);
          return;
        } catch (whErr) {
          const errMsg =
            whErr instanceof Error ? whErr.message : "Webhook 处理异常";
          const nextStatus = attempts >= 3 ? "dead_letter" : "retrying";
          const nextRetryAt =
            nextStatus === "retrying"
              ? new Date(Date.now() + attempts * 60_000).toISOString()
              : undefined;
          const failedJob = await repo.updateShopifyWebhookJob({
            tenantId,
            jobId: initialRecord.job.id,
            status: nextStatus,
            attempts,
            lastError: errMsg,
            nextRetryAt,
          });
          sendJson(req, res, 202, {
            ok: false,
            queuedForRetry: nextStatus === "retrying",
            job: failedJob,
          }, traceId);
          return;
        }
      }

      // 2. Auth: Register / Login / Demo Session / Logout / Me
      if (method === "POST" && path === "/api/v1/auth/register") {
        checkRateLimit(`auth:${clientIp}`, authRateLimitMax);
        const schema = z.object({
          email: z.string().email("请输入合法邮箱"),
          password: z.string().min(8, "密码至少 8 位"),
          displayName: z.string().trim().min(1).max(60),
          tenantName: z.string().trim().min(2).max(40),
        });
        const body = schema.parse(await readJsonBody(req));
        const created = await repo.registerUserWithTenant(body);
        const token = await repo.createSession(created.user.id, created.tenant.id);
        await repo.appendAudit({
          tenantId: created.tenant.id,
          actorId: created.user.id,
          actorEmail: created.user.email,
          actorRole: created.role,
          action: "tenant.registered",
          resourceType: "tenant",
          resourceId: created.tenant.id,
          traceId,
          metadata: { tenantName: created.tenant.name },
        });
        sendJson(
          req,
          res,
          201,
          {
            token,
            user: created.user,
            tenant: created.tenant,
            role: created.role,
            permissions: ROLE_PERMISSIONS[created.role],
          },
          traceId,
          { "Set-Cookie": buildSessionCookie(token) },
        );
        return;
      }

      if (method === "POST" && path === "/api/v1/auth/login") {
        checkRateLimit(`auth:${clientIp}`, authRateLimitMax);
        const schema = z.object({
          email: z.string().email(),
          password: z.string().min(1),
          tenantId: z.string().optional(),
        });
        const body = schema.parse(await readJsonBody(req));
        const auth = await repo.authenticateUser(body.email, body.password);
        if (!auth || auth.memberships.length === 0) {
          throw new HttpError(401, "INVALID_CREDENTIALS", "邮箱或密码错误");
        }
        const chosen =
          (body.tenantId
            ? auth.memberships.find((m) => m.tenant.id === body.tenantId)
            : auth.memberships[0]) ?? auth.memberships[0];
        const token = await repo.createSession(auth.user.id, chosen.tenant.id);
        sendJson(
          req,
          res,
          200,
          {
            token,
            user: auth.user,
            tenant: chosen.tenant,
            role: chosen.role,
            permissions: ROLE_PERMISSIONS[chosen.role],
            availableTenants: auth.memberships,
          },
          traceId,
          { "Set-Cookie": buildSessionCookie(token) },
        );
        return;
      }

      if (method === "POST" && path === "/api/v1/auth/demo-session") {
        checkRateLimit(`auth:${clientIp}`, authRateLimitMax);
        // P1-C：生产环境硬禁用一键共享演示会话
        if (isProd) {
          throw new HttpError(
            403,
            "DEMO_SESSION_DISABLED",
            "生产环境已禁用公开演示会话，请使用正式商家账号登录或注册",
          );
        }
        const demo = await repo.ensureDemoAccount();
        const token = await repo.createSession(demo.user.id, demo.tenant.id);
        await repo.appendAudit({
          tenantId: demo.tenant.id,
          actorId: demo.user.id,
          actorEmail: demo.user.email,
          actorRole: demo.role,
          action: "auth.demo_session_started",
          resourceType: "session",
          resourceId: demo.tenant.id,
          traceId,
          metadata: {},
        });
        sendJson(
          req,
          res,
          200,
          {
            token,
            user: demo.user,
            tenant: demo.tenant,
            role: demo.role,
            permissions: ROLE_PERMISSIONS[demo.role],
          },
          traceId,
          { "Set-Cookie": buildSessionCookie(token) },
        );
        return;
      }

      if (method === "POST" && path === "/api/v1/auth/logout") {
        const { token, viaCookie } = extractAuth(req);
        verifyCookieOriginCsrf(req, viaCookie);
        if (token) await repo.deleteSession(token);
        sendJson(
          req,
          res,
          200,
          { ok: true },
          traceId,
          {
            "Set-Cookie": `bhs_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${isProd ? "; Secure" : ""}`,
          },
        );
        return;
      }

      if (method === "GET" && path === "/api/v1/auth/me") {
        const { session } = await requireAuth(req);
        sendJson(req, res, 200, {
          user: session.user,
          tenant: session.tenant,
          role: session.role,
          siteRoles: await repo.listSiteRoles(session.tenant.id, session.user.id),
          permissions: ROLE_PERMISSIONS[session.role],
        }, traceId);
        return;
      }

      // 3. Tenant-scoped Routes: /api/v1/tenants/:tenantId/...
      const tenantMatch = path.match(/^\/api\/v1\/tenants\/([^/]+)(\/.*)$/);
      if (tenantMatch) {
        const tenantId = decodeURIComponent(tenantMatch[1]);
        const subPath = tenantMatch[2];

        const idemKey =
          typeof req.headers["idempotency-key"] === "string"
            ? req.headers["idempotency-key"].trim()
            : "";

        if (subPath.startsWith("/hosting/") || /^\/sites\/[^/]+\/hosting\//.test(subPath)) {
          const reserved = [...(options.reservedHostingHosts ?? []), ...rawCorsList.flatMap(origin => {
            try { return [new URL(origin).hostname]; } catch { return []; }
          }), (req.headers.host ?? "").split(":")[0]].map(host => host.toLowerCase().replace(/\.$/,""));
          const hosted = await handleHostingRoute(repo,
            method==="POST" && /^\/sites\/[^/]+\/hosting\/assets$/.test(subPath) ? req : undefined, {
            tenantId,method,subPath,traceId,idemKey,query:url.searchParams,match:req.headers["if-match"],reserved,
          }, async () => (await requireAuth(req)).session.user.id, () => readJsonBody(req,true), options.retireCaches, undefined, options.rollbackStorage);
          if (hosted) {
            sendJson(req,res,hosted.status,hosted.body,traceId,
              method === "POST" && hosted.status === 201 &&
              /^\/sites\/[^/]+\/hosting\/releases\/[^/]+\/preview-access$/.test(subPath)
                ? { "Cache-Control": "no-store", "Pragma": "no-cache", "Referrer-Policy": "no-referrer" }
                : { "Cache-Control": "private, no-store" });
            return;
          }
        }

        const siteAccess = async (actorId: string) => {
          const roles = await repo.listSiteRoles(tenantId, actorId);
          const permissions = roles.find(row => row.siteId === "site-default")?.permissions ?? [];
          if (!permissions.includes("workspace:read")) throw new HttpError(403,"PERMISSION_DENIED","Site access denied");
          return { permissions, visible: new Set(roles.map(row => row.siteId)) };
        };
        const project = async (snapshot: WorkspaceResponse, actorId: string) => {
          const {visible} = await siteAccess(actorId);
          return workspaceResponse({...snapshot,state:legacyRows(snapshot.state,visible)});
        };
        const replayWorkspace = async (cached: NonNullable<Awaited<ReturnType<Repository["getIdempotencyRecord"]>>>, actorId: string, body: unknown) => {
          const original = replayResponse(cached,tenantId,method,path,true) as WorkspaceResponse;
          if (cached.actorId !== actorId || cached.digest !== requestDigest(body)) {
            throw new HttpError(409, "IDEMPOTENCY_KEY_CONFLICT", "Request differs");
          }
          const {visible} = await siteAccess(actorId);
          if (cached.sourceSiteId && !visible.has(cached.sourceSiteId)) throw new HttpError(404,"SITE_NOT_FOUND","Site unavailable");
          const current = await repo.getWorkspace(tenantId);
          const projected = legacyRows(current.state,visible);
          const hiddenIds = new Set([...current.state.tasks,...current.state.runs].map(row => row.id));
          for (const row of [...projected.tasks,...projected.runs]) hiddenIds.delete(row.id);
          const filtered = legacyRows(original.state,visible);
          if (filtered.tasks.length !== original.state.tasks.length || filtered.runs.length !== original.state.runs.length ||
              [...original.state.tasks,...original.state.runs].some(row => hiddenIds.has(row.id))) return workspaceResponse({...current,state:projected});
          return workspaceResponse({...original,state:filtered});
        };
        if (method === "GET" && subPath === "/sites/manifest") {
          const {session} = await requireTenantAccess(req, tenantId, "workspace:read");
          const manifest = await repo.siteRegistry({tenantId, actorId: session.user.id, traceId, action: {kind: "manifest"}});
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.setHeader("Cache-Control", "private, no-store");
          if (url.searchParams.get("download") === "1") res.setHeader("Content-Disposition", 'attachment; filename="sites-index.json"');
          res.end(JSON.stringify(manifest) + "\n");
          return;
        }
        if (subPath === "/sites/listing-source" && (method === "GET" || method === "PUT")) {
          const {session} = await requireTenantAccess(req,tenantId,"tenant:manage");
          const source = method === "PUT" ? listingSourceSchema.parse(await readJsonBody(req,true)) : undefined;
          const result = await repo.siteRegistry({tenantId,actorId:session.user.id,traceId,action:{kind:"listingSource",source}});
          res.setHeader("Cache-Control","private, no-store");
          sendJson(req,res,200,{...result,traceId},traceId);
          return;
        }
        const releaseCommand = /^\/sites\/([^/]+)\/releases(?:\/([^/]+)\/restore)?$/.exec(subPath);
        const siteCommand = /^\/sites\/([^/]+)\/(archive|restore|delist|relist)$/.exec(subPath);
        const detail = /^\/sites\/([^/]+)$/.exec(subPath);
        if ((subPath === "/sites" && ["GET","POST"].includes(method)) ||
            (detail && ["GET","PATCH"].includes(method) && decodeURIComponent(detail[1]) !== "manifest") || ((siteCommand || releaseCommand) && method === "POST")) {
          const {session} = await requireTenantAccess(req,tenantId,method === "POST" && !siteCommand && !releaseCommand ? "site:create" : "workspace:read");
          let action: Parameters<Repository["siteRegistry"]>[0]["action"];
          if (method === "POST" && !siteCommand && !releaseCommand) {
            if (!idemKey) throw new HttpError(400,"MISSING_IDEMPOTENCY_KEY","Idempotency-Key required");
            const body = createSiteSchema.parse(await readJsonBody(req));
            action = {kind:"create",body,key:idemKey,digest:requestDigest(body),path};
          } else if (releaseCommand || siteCommand || (detail && method === "PATCH")) {
            const kind = siteCommand?.[2] as "archive" | "restore" | "delist" | "relist";
            const revisionBody = z.object({expectedRevision:z.number().int().safe().positive().optional()});
            const schema = kind === "relist" ? revisionBody.extend({confirm:z.literal(true)}) : revisionBody;
            const raw = await readJsonBody(req);
            const patch = siteCommand || releaseCommand ? undefined : patchSiteSchema.parse(raw);
            const {expectedRevision} = patch ?? schema.strict().parse(raw);
            const header = req.headers["if-match"];
            if (header !== undefined && (typeof header !== "string" || !/^"[0-9]+"$/.test(header))) throw new HttpError(400,"INVALID_REVISION","Invalid If-Match");
            const revision = typeof header === "string" ? Number(header.slice(1,-1)) : expectedRevision;
            if (revision === undefined) throw new HttpError(400,"MISSING_REVISION","Revision required");
            if (!Number.isSafeInteger(revision) || revision < 1 || (expectedRevision !== undefined && revision !== expectedRevision)) throw new HttpError(400,"INVALID_REVISION","Invalid revision");
            action = releaseCommand ? {kind:"release",siteId:decodeURIComponent(releaseCommand[1]),
              releaseId:releaseCommand[2] && decodeURIComponent(releaseCommand[2]),revision} : patch ? {kind:"patch",siteId:decodeURIComponent(detail![1]),revision,body:patch} :
              {kind,siteId:decodeURIComponent(siteCommand![1]),revision};
          } else if (detail) {
            action = {kind:"detail",siteId:decodeURIComponent(detail[1])};
          } else {
            const params = url.searchParams;
            const limit = Number(params.get("limit") ?? 25);
            if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new HttpError(400,"INVALID_LIMIT","Limit must be between 1 and 50");
            let after: [string,string] | undefined;
            if (params.has("cursor")) {
              try {
                const cursor = params.get("cursor")!;
                const decoded = Buffer.from(cursor,"base64url");
                if (decoded.toString("base64url") !== cursor) throw Error();
                after = z.tuple([z.string(),z.string()]).parse(JSON.parse(decoded.toString()));
              } catch { throw new HttpError(400,"INVALID_CURSOR","Invalid cursor"); }
            }
            action = {kind:"list",limit,after,q:params.get("q") ?? undefined,listing:params.get("listingState") ?? undefined,lifecycle:params.get("lifecycleStatus") ?? undefined};
          }
          const result = await repo.siteRegistry({tenantId,actorId:session.user.id,traceId,action});
          sendJson(req,res,action.kind === "create" ? 201 : 200,{...result,traceId},traceId);
          return;
        }
        const grant = /^\/sites\/([^/]+)\/members(?:\/([^/]+)\/role)?$/.exec(subPath);
        if (grant && (method === "GET" || (grant[2] && (method === "PUT" || method === "DELETE")))) {
          const {session} = await requireTenantAccess(req,tenantId,"tenant:manage");
          const body = method === "PUT" ? z.object({role:roleSchema,expectedRevision:z.number().int().safe().positive().optional()}).strict().parse(await readJsonBody(req)) : undefined;
          const header = req.headers["if-match"];
          if (header !== undefined && (typeof header !== "string" || !/^"[0-9]+"$/.test(header))) throw new HttpError(400,"INVALID_REVISION","Invalid If-Match");
          const headerRev = typeof header === "string" ? Number(header.slice(1,-1)) : undefined;
          if (headerRev !== undefined && (!Number.isSafeInteger(headerRev) || (body?.expectedRevision !== undefined && headerRev !== body.expectedRevision))) throw new HttpError(400,"INVALID_REVISION","Invalid revision");
          const revision = headerRev ?? body?.expectedRevision;
          if (method !== "GET" && revision === undefined) throw new HttpError(400,"MISSING_REVISION","Revision required");
          const result = await repo.siteGrant({tenantId,siteId:decodeURIComponent(grant[1]),actorId:session.user.id,traceId,
            memberId:grant[2] && decodeURIComponent(grant[2]),method,revision,role:body?.role});
          sendJson(req,res,200,result,traceId);
          return;
        }

        // 3.1 Memberships & RBAC Role Management
        if (method === "POST" && subPath === "/memberships") {
          const { session, role } = await requireTenantAccess(
            req,
            tenantId,
            "tenant:manage",
          );
          const body = z
            .object({
              email: z.string().email(),
              displayName: z.string().max(60).optional(),
              password: memberPasswordSchema.optional(),
              role: roleSchema,
            })
            .parse(await readJsonBody(req));
          const member = await repo.upsertMemberRole({
            tenantId,
            ...body,
          });
          await repo.appendAudit({
            tenantId,
            actorId: session.user.id,
            actorEmail: session.user.email,
            actorRole: role,
            action: "membership.upserted",
            resourceType: "membership",
            resourceId: member.userId,
            traceId,
            metadata: { targetEmail: member.email, assignedRole: member.role },
          });
          sendJson(req, res, 200, { member }, traceId);
          return;
        }

        // 3.2 Workspace Read & Optimistic-Locked Write (G5 409 VERSION_CONFLICT)
        if (method === "GET" && subPath === "/workspace") {
          const { session, role } = await requireTenantAccess(
            req,
            tenantId,
            "workspace:read",
          );
          const ws = await repo.getWorkspace(tenantId);
          sendJson(req, res, 200, {
            tenant: await repo.getTenant(tenantId),
            role,
            permissions: ROLE_PERMISSIONS[role],
            ...await project(ws,session.user.id),
          }, traceId);
          return;
        }

        if (method === "PUT" && subPath === "/workspace") {
          const { session, role } = await requireTenantAccess(
            req,
            tenantId,
            "workspace:write",
          );
          const requestBody = await readJsonBody(req);
          if (idemKey) {
            const cached = await repo.getIdempotencyRecord(tenantId, idemKey);
            if (cached) {
              sendJson(req,res,cached.statusCode,await replayWorkspace(cached,session.user.id,requestBody),traceId);
              return;
            }
          }
          const rawBody = requestBody as {
            state?: unknown;
            expectedRevision?: number;
            action?: string;
            reason?: string;
          };
          const ifMatchHeader = req.headers["if-match"];
          const expectedRevision =
            rawBody.expectedRevision ??
            (typeof ifMatchHeader === "string" && /^\d+$/.test(ifMatchHeader)
              ? Number(ifMatchHeader)
              : undefined);
          if (expectedRevision === undefined) {
            throw new HttpError(
              400,
              "MISSING_REVISION",
              "更新工作区必须提供 expectedRevision 或 If-Match 版本号",
            );
          }

          if (rawBody.state && typeof rawBody.state === "object" &&
              ["sites","siteRoles","siteMetadata","activeSiteId"].some(key => Object.hasOwn(rawBody.state as object,key))) {
            throw new HttpError(403,"PERMISSION_DENIED","Scoped state is read-only");
          }
          const nextState = stateSchema.parse(rawBody.state);

          const saved = await repo.saveWorkspace({
            tenantId,
            expectedRevision,
            state: nextState,
            legacyWrite: true,
            actorId: session.user.id,
            eventType: rawBody.action || "workspace.v1.updated",
            traceId,
          });
          await repo.appendAudit({
            tenantId,
            actorId: session.user.id,
            actorEmail: session.user.email,
            actorRole: role,
            action: rawBody.action || "workspace.updated",
            resourceType: "workspace",
            resourceId: tenantId,
            reason: rawBody.reason,
            traceId,
            metadata: {
              fromRevision: expectedRevision,
              toRevision: saved.revision,
              productCount: saved.state.products.length,
              releaseCount: saved.state.releases.length,
            },
          });
          const payload = await project(saved,session.user.id);
          if (idemKey) {
            await repo.saveIdempotencyRecord({
              tenantId,
              idemKey,
              method,
              path,
              statusCode: 200,
              actorId:session.user.id, digest:requestDigest(requestBody),
              response: payload,
            });
          }
          sendJson(req, res, 200, payload, traceId);
          return;
        }

        const approvalMatch = subPath.match(/^\/catalog\/products\/([^/]+)\/approve$/);
        if (method === "POST" && approvalMatch) {
          const { session, role } = await requireTenantAccess(req, tenantId, "catalog:approve");
          const { expectedRevision } = z.object({ expectedRevision: z.number().int().positive() })
            .strict().parse(await readJsonBody(req));
          const current = await repo.getWorkspace(tenantId);
          if (expectedRevision !== current.revision) throw new VersionConflictError(current.revision);
          const productId = decodeURIComponent(approvalMatch[1]);
          const product = current.state.products.find(item => item.id === productId);
          if (!product) throw new HttpError(404, "PRODUCT_NOT_FOUND", "商品不存在");
          if (product.status === "archived" || !product.description.trim() || !product.seoTitle.trim()) {
            throw new HttpError(422, "PRODUCT_NOT_APPROVABLE", "商品已归档或缺少描述、SEO 标题，不能审核");
          }
          if (product.status === "ready") {
            sendJson(req, res, 200, await project(current,session.user.id), traceId);
            return;
          }
          product.status = "ready";
          product.updatedAt = new Date().toISOString();
          const saved = await repo.saveWorkspace({ tenantId, expectedRevision, state: current.state,
            actorId: session.user.id, eventType: "catalog.product.approved", traceId });
          await repo.appendAudit({ tenantId, actorId: session.user.id, actorEmail: session.user.email,
            actorRole: role, action: "catalog.product.approved", resourceType: "product", resourceId: productId,
            traceId, metadata: { fromRevision: expectedRevision, toRevision: saved.revision } });
          sendJson(req, res, 200, await project(saved,session.user.id), traceId);
          return;
        }

        // 3.3 O2 Dual-Track Migration Bridge
        if (method === "POST" && subPath === "/migrate/import-backup") {
          const { session, role } = await requireTenantAccess(
            req,
            tenantId,
            "tenant:manage",
          );
          const requestBody = await readJsonBody(req);
          if (idemKey) {
            const cached = await repo.getIdempotencyRecord(tenantId, idemKey);
            if (cached) {
              sendJson(req,res,cached.statusCode,await replayWorkspace(cached,session.user.id,requestBody),traceId);
              return;
            }
          }
          const raw = requestBody;
          let importedState: StudioState;
          const envParsed = backupEnvelopeSchema.safeParse(raw);
          if (envParsed.success) {
            importedState = envParsed.data.state;
          } else {
            const direct = z.object({ state: stateSchema }).safeParse(raw);
            if (!direct.success) {
              throw new HttpError(
                422,
                "BACKUP_INVALID",
                "备份文件结构校验未通过，服务端数据未被修改",
              );
            }
            importedState = direct.data.state;
          }
          const currentWs = await repo.getWorkspace(tenantId);

          const saved = await repo.saveWorkspace({
            tenantId,
            expectedRevision: currentWs.revision,
            state: importedState, legacyWrite: true,
            actorId: session.user.id,
            eventType: "workspace.v1.migrated_from_local",
            traceId,
          });
          await repo.appendAudit({
            tenantId,
            actorId: session.user.id,
            actorEmail: session.user.email,
            actorRole: role,
            action: "workspace.migrated_from_local_backup",
            resourceType: "workspace",
            resourceId: tenantId,
            traceId,
            metadata: {
              revision: saved.revision,
              importedProducts: saved.state.products.length,
              importedReleases: saved.state.releases.length,
            },
          });
          const payload = await project(saved,session.user.id);
          if (idemKey) {
            await repo.saveIdempotencyRecord({
              tenantId,
              idemKey,
              method,
              path,
              statusCode: 200,
              actorId:session.user.id, digest:requestDigest(requestBody),
              response: payload,
            });
          }
          sendJson(req, res, 200, payload, traceId);
          return;
        }

        if (method === "GET" && subPath === "/migrate/export-backup") {
          const {session} = await requireTenantAccess(req, tenantId, "workspace:read");
          const ws = await repo.getWorkspace(tenantId);
          sendJson(req, res, 200, {
            format: "businesshub-backup-v1",
            exportedAt: new Date().toISOString(),
            state: (await project(ws,session.user.id)).state,
          }, traceId);
          return;
        }

        if (customTest) {
          const { session } = await requireTenantAccess(req, tenantId, "ai:generate");
          if (req.url?.includes("?")) throw new HttpError(422, "INVALID_AI_CONTEXT", "Model context is server-owned");
          const actor = { tenantId, userId: session.user.id };
          const configRef = customTest[1];
          const revision = Number(customTest[2]);
          if (method === "GET") {
            const result = await testAction.lastResultWithExpiry(actor, configRef, revision);
            sendJson(req, res, 200, result, traceId);
          } else {
            const body = customTestRequestSchema.omit({ configRef: true, revision: true }).safeParse(await readJsonBody(req));
            if (!body.success) throw new CustomInputError(422, "VALIDATION_FAILED");
            const result = await testAction.run(actor, { ...body.data, configRef, revision }, options.aiCredentialKeys,
              { allowLoopback: options.customTestTransport?.allowCustomLoopback });
            sendJson(req, res, 200, result, traceId);
          }
          return;
        }
        const consent = method === "POST" && /^\/ai\/custom-configs\/([a-f0-9]{32})\/([1-9]\d*)\/consent$/.exec(subPath);
        if (consent) {
          const {session} = await requireTenantAccess(req, tenantId, "ai:generate");
          if (url.search) throw new HttpError(422, "INVALID_AI_CONTEXT", "Model context is server-owned");
          const revision = Number(consent[2]);
          if (!Number.isSafeInteger(revision)) throw new CustomInputError(422, "VALIDATION_FAILED");
          const result = await recordCustomConsent(repo, tenantId, session.user.id, consent[1], revision, await readJsonBody(req));
          sendJson(req, res, 200, result, traceId);
          return;
        }
        if ((method === "GET" && subPath === "/ai/custom-alerts") ||
            (method === "POST" && subPath === "/ai/custom-alerts/ack")) {
          try {
            const { session } = await requireTenantAccess(req, tenantId, "tenant:manage");
            const tenant = await repo.getTenant(tenantId);
            if (tenant?.status !== "active") throw new HttpError(403, "TENANT_ACCESS_DENIED", "Active tenant required");
            if (url.search || req.url?.includes("?")) throw new HttpError(422, "INVALID_AI_CONTEXT", "INVALID_AI_CONTEXT");
            const actor = { tenantId, userId: session.user.id };
            if (method === "GET") {
              const summary = await repo.customAi({ ...actor, action: { kind: "alertsSummary" } });
              sendJson(req, res, 200, customSpendAlertsResponseSchema.parse(summary), traceId);
            } else {
              const type = req.headers["content-type"]?.trim() ?? "";
              if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i.test(type)) {
                throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "UNSUPPORTED_MEDIA_TYPE");
              }
              const body = customSpendAlertAckRequestSchema.safeParse(await readJsonBody(req, true));
              if (!body.success) throw new HttpError(422, "VALIDATION_FAILED", "VALIDATION_FAILED");
              const result = await repo.customAi({ ...actor, action: { kind: "ackAlert", ...body.data } });
              const ack = customSpendAlertAckResponseSchema.parse(result);
              if (ack.claimed && (ack.alert.localDay !== body.data.localDay || ack.alert.threshold !== body.data.threshold)) {
                throw new HttpError(503, "ALERTS_UNAVAILABLE", "ALERTS_UNAVAILABLE");
              }
              sendJson(req, res, 200, ack, traceId);
            }
          } catch (error) {
            if (error instanceof HttpError) {
              throw new HttpError(error.statusCode, error.code, error.code === "INVALID_JSON" ? error.code : error.message);
            }
            if (error instanceof AiSettingsError && ["PERMISSION_DENIED", "VALIDATION_FAILED", "ALERT_NOT_ACTIVE"].includes(error.code)) throw error;
            throw new HttpError(503, "ALERTS_UNAVAILABLE", "ALERTS_UNAVAILABLE");
          }
          return;
        }
        const customPolicy = subPath === "/ai/custom-policy";
        const customAudit = subPath === "/ai/custom-audit";
        if ((customPolicy && (method === "GET" || method === "PUT")) || (customAudit && method === "GET")) {
          const {session} = await requireTenantAccess(req, tenantId,
            customPolicy && method === "GET" ? "ai:generate" : "tenant:manage");
          if (url.search) throw new HttpError(422, "INVALID_AI_CONTEXT", "Model context is server-owned");
          const actor = {tenantId, userId: session.user.id};
          if (method === "PUT") {
            const policy = z.object({
              enabled: z.boolean(),
              timezone: z.string().min(1),
              ceilingMicros: z.number().int().safe().positive().nullable(),
            }).strict().safeParse(await readJsonBody(req));
            if (!policy.success) throw new CustomInputError(422, "VALIDATION_FAILED");
            await repo.customAi({...actor, action: {kind: "policy", ...policy.data}});
            sendJson(req, res, 200, policy.data, traceId);
          } else {
            const result = await repo.customAi({...actor, action: {kind: customAudit ? "audit" : "readPolicy"}});
            sendJson(req, res, 200, result, traceId);
          }
          return;
        }
        const customSettings = /^\/ai\/custom-configs(?:\/([a-f0-9]{32})\/([1-9]\d*))?$/.exec(subPath);
        if (customSettings && (customSettings[1] ? ["GET", "PATCH", "DELETE"] : ["GET", "POST"]).includes(method)) {
          const { session } = await requireTenantAccess(req, tenantId, "ai:generate");
          if (url.search) throw new HttpError(422, "INVALID_AI_CONTEXT", "Model context is server-owned");
          const target = customSettings[1] ? {configRef: customSettings[1], revision: Number(customSettings[2])} : undefined;
          const body = ["POST", "PATCH"].includes(method) ? await readJsonBody(req) : undefined;
          const result = await privateSettings(repo, tenantId, session.user.id, method, target, body,
            options.outboundClient ?? outboundClient, options.aiCredentialKeys);
          sendJson(req, res, method === "POST" ? 201 : 200, result, traceId);
          return;
        }
        if ((method === "GET" && ["/ai/models", "/ai/settings"].includes(subPath)) ||
            (method === "PATCH" && subPath === "/ai/settings")) {
          const { session } = await requireTenantAccess(req, tenantId,
            method === "GET" && subPath === "/ai/models" ? "ai:generate" : "tenant:manage");
          if (url.search) throw new HttpError(422, "INVALID_AI_CONTEXT", "Model context is server-owned");
          const current = options.aiModelConfiguration === undefined
            ? { context: options.aiModelContexts?.[tenantId], settings: await repo.getTenantAiSettings(tenantId) }
            : await readTenantAiContext(repo, tenantId, options.aiModelConfiguration, options.aiQualifiedModels, options.aiConfiguredRoutes);
          let context = current.context;
          if (method === "PATCH") {
            const parsed = z.union([
              z.object({ defaultModel: z.string().min(1).max(200).nullable() }).strict(),
              z.object({ provider: z.string().min(1).max(100), region: z.string().min(1).max(100),
                apiKey: z.string().min(1).max(8192).refine(value => value.trim().length > 0),
                defaultModel: z.string().min(1).max(200).nullable().optional() }).strict(),
            ]).safeParse(await readJsonBody(req));
            // Do not echo arbitrary request fields or credentials in validation errors.
            if (!parsed.success) throw new HttpError(422, "VALIDATION_FAILED", "Invalid model settings");
            const input = parsed.data;
            if ("provider" in input) context = configuredAiRoute(input.provider, input.region, options.aiQualifiedModels, options.aiConfiguredRoutes);
            if (!context) throw new HttpError(409, "LLM_ROUTE_UNSUPPORTED", "Tenant model route is unsupported");
            const model = input.defaultModel;
            if (model !== undefined && model !== null && !selectableAiModels(context).some(option => option.modelId === model)) {
              throw new HttpError(422, "LLM_MODEL_NOT_ALLOWED", "Select an authorized model");
            }
            if ("provider" in input) {
              const encryptedCredential = sealAiCredential(tenantId, context.provider, context.region, input.apiKey, options.aiCredentialKeys);
              await repo.saveTenantAiSettings(tenantId, { provider: context.provider, region: context.region, encryptedCredential }, model);
            } else if (!await repo.setTenantDefaultModel(tenantId, model ?? undefined, current.settings)) {
              throw new HttpError(409, "LLM_ROUTE_CHANGED", "Tenant model route changed; reload settings");
            }
          }
          if (!context) throw new HttpError(409, "LLM_ROUTE_UNSUPPORTED", "Tenant model route is unsupported");
          const payload = await readAiModels(repo, tenantId, session.user.id, context);
          sendJson(req, res, 200, subPath === "/ai/settings"
            ? { ...payload, credential: maskedAiCredential(await repo.getTenantAiSettings(tenantId)) } : payload, traceId);
          return;
        }

        // 3.4 AI Budget & Circuit Breaker
        if (method === "GET" && subPath === "/ai-budget") {
          const {session} = await requireTenantAccess(req, tenantId, "workspace:read");
          const tenant = (await repo.getTenant(tenantId))!;
          const spentTodayMicros = await repo.getTodayAiSpendMicros(tenantId);
          sendJson(req, res, 200, {
            dailyBudgetUsdMicros: tenant.dailyBudgetUsdMicros,
            spentTodayUsdMicros: spentTodayMicros,
            remainingUsdMicros: Math.max(
              0,
              tenant.dailyBudgetUsdMicros - spentTodayMicros,
            ),
            aiCircuitOpen: tenant.aiCircuitOpen,
          }, traceId);
          return;
        }

        if (method === "PATCH" && subPath === "/ai-budget") {
          const { session, role } = await requireTenantAccess(
            req,
            tenantId,
            "tenant:manage",
          );
          const body = z
            .object({
              dailyBudgetUsdMicros: z
                .number()
                .int()
                .min(0)
                .max(1_000_000_000)
                .optional(),
              aiCircuitOpen: z.boolean().optional(),
            })
            .parse(await readJsonBody(req));
          const updated = await repo.updateTenantBudget(tenantId, body);
          await repo.appendAudit({
            tenantId,
            actorId: session.user.id,
            actorEmail: session.user.email,
            actorRole: role,
            action: "ai.budget_updated",
            resourceType: "tenant",
            resourceId: tenantId,
            traceId,
            metadata: body,
          });
          sendJson(req, res, 200, { tenant: updated }, traceId);
          return;
        }

        // 3.5 N3 Suggestions: List / Generate / Batch-Generate / Accept / Reject / Revoke (P0-A)
        if (method === "GET" && subPath === "/suggestions") {
          const {session} = await requireTenantAccess(req, tenantId, "workspace:read");
          const {visible} = await siteAccess(session.user.id);
          const suggestions = (await repo.listSuggestions(tenantId,50)).filter(item => !item.siteId || visible.has(item.siteId));
          sendJson(req, res, 200, { suggestions }, traceId);
          return;
        }

        if (method === "POST" && subPath === "/suggestions/generate") {
          const generation = beginAiModelGeneration(repo, tenantId);
          finishAiModelGeneration = generation.finish;
          const { session, role } = await requireTenantAccess(
            req,
            tenantId,
            "workspace:read",
          );
          const authorizeGeneration = async (kind: string, targetSiteId = "site-default") => {
            if (kind === "site") {
              return repo.getSiteGenerationDraft(tenantId, targetSiteId, session.user.id);
            } else if (kind === "product" && hasPermission(role,"ai:generate")) return;
            throw new HttpError(403,"PERMISSION_DENIED","Generation denied");
          };
          const requestBody = await readJsonBody(req);
          if (idemKey) {
            const cached = await repo.getIdempotencyRecord(tenantId, idemKey);
            if (cached) {
              const replay = replayResponse(cached, tenantId, method, path);
              if (cached.actorId !== session.user.id || cached.digest !== requestDigest(requestBody)) {
                throw new HttpError(409, "IDEMPOTENCY_KEY_CONFLICT", "Request differs");
              }
              if (cached.sourceSiteId && !(await siteAccess(session.user.id)).visible.has(cached.sourceSiteId)) {
                throw new HttpError(404, "SITE_NOT_FOUND", "Site unavailable");
              }
              const { auditRef, ...payload } = z.object({
                suggestion: z.object({ id: z.string() }).passthrough(),
                custom: z.record(z.string(), z.unknown()).optional(),
                auditRef: z.string().optional(),
              }).passthrough().parse(replay);
              const { suggestion } = payload;
              const live = await repo.getSuggestion(tenantId,suggestion.id);
              if (!live || (live.siteId && !(await siteAccess(session.user.id)).visible.has(live.siteId))) throw new HttpError(404,"SUGGESTION_NOT_FOUND","Suggestion unavailable");
              await authorizeGeneration(live.target.kind, live.siteId ?? "site-default");
              if (auditRef && payload.custom && hasPermission(role, "tenant:manage")) {
                const { rows } = await repo.customAi({ tenantId, userId: session.user.id, action: { kind: "audit" } });
                const row = Array.isArray(rows) && rows.find(entry => entry.audit_ref === auditRef);
                if (row) payload.custom = { ...payload.custom, requestedModel: row.requested_id, returnedModel: row.returned_id };
              }
              sendJson(req,res,cached.statusCode,payload,traceId);
              return;
            }
          }
          const fields = requestBody && typeof requestBody === "object" ? requestBody : {};
          const customRequest = ["configRef", "revision", "reasoningEffort"].some(
            field => Object.prototype.hasOwnProperty.call(fields, field),
          );
          const custom = customRequest ? singleCustomSuggestionSchema.safeParse(requestBody) : undefined;
          if (custom && !custom.success) throw new CustomInputError(422,
            custom.error.issues.some(issue => issue.path[0] === "model") ? "LLM_MODEL_NOT_ALLOWED" : "VALIDATION_FAILED");
          const input = generateSuggestionInputSchema.parse(requestBody);
          const siteDraft = await authorizeGeneration(input.target.kind, input.target.kind === "site" ? input.target.siteId : undefined);
          const tenant = (await repo.getTenant(tenantId))!;
          if (tenant.aiCircuitOpen) {
            throw new HttpError(
              429,
              "AI_CIRCUIT_OPEN",
              "当前租户已开启 AI 成本熔断开关，暂停新建议生成",
            );
          }
          if (!custom && await repo.getTodayAiSpendMicros(tenantId) >= tenant.dailyBudgetUsdMicros) {
            throw new HttpError(
              429,
              "BUDGET_EXCEEDED",
              `已达到租户今日 AI 成本上限（$${(tenant.dailyBudgetUsdMicros / 1_000_000).toFixed(2)} USD），请明日再试或由管理员上调预算`,
            );
          }

          const ws = await repo.getWorkspace(tenantId);
          if (siteDraft) ws.state.site = siteDraft;
          buildSafePrompts({ target: input.target, state: ws.state, maxChars: 1 });
          const { draft, target } = input;
          const promptState = draft && target.kind === "product"
            ? {
                ...ws.state,
                products: ws.state.products.map(product =>
                  product.id === target.productId && product.status !== "archived"
                    ? { ...product, ...draft }
                    : product,
                ),
              }
            : ws.state;
          try {
            const runOfficial = async () => {
              const selected = await prepareAiGeneration(repo, tenantId, session.user.id, generation.order, input, getProviderConfig(), options);
              const gen = await runValidatedSuggestionGeneration(
                selected.provider,
                input.target,
                promptState,
                selected.config,
                {
                  tone: input.tone,
                  language: input.language,
                  fetchImpl: options.fetchImpl,
                  tenantId,
                  requestBudget: aiRequestBudget,
                  beforeGenerate: async () => { if (selected.acceptance) await repo.acceptAiModelPreference(selected.acceptance); },
                },
              );
              await repo.recordAiAttempt({
                tenantId,
                provider: gen.provider,
                model: gen.model,
                status: "succeeded",
                inputTokens: gen.inputTokens,
                outputTokens: gen.outputTokens,
                estimatedUsdMicros: gen.estimatedUsdMicros,
                pricing: selected.config.modelPrice,
              });
              return { ...gen, pricing: selected.config.modelPrice, custom: undefined, identity: undefined, auditRef: undefined };
            };
            const runCustom = async (data: z.infer<typeof singleCustomSuggestionSchema>) => {
              const { target, draft: _draft, tone, language, ...selection } = data;
              const actor = { tenantId, userId: session.user.id };
              const settings = await repo.customAi({ ...actor, action: { kind: "settings",
                configRef: selection.configRef, revision: selection.revision } });
              const result = await runAcceptedCustomGeneration(repo, actor, selection,
                { target, state: promptState, tone, language }, options.customTestTransport ?? options.outboundClient ?? outboundClient, options.aiCredentialKeys);
              const { output, requestedModel, returnedModel, auditRef, ...receipt } = result;
              return { output, generatedBy: "custom:" + settings.protocol, custom: receipt, pricing: undefined,
                auditRef, identity: receipt.identityStatus === "unverified_model_identity"
                  ? { requestedModel, returnedModel: returnedModel.slice(0, 256) } : undefined,
                inputTokens: result.inputTokens ?? 0, outputTokens: result.outputTokens ?? 0,
                estimatedUsdMicros: "costUsd" in result ? Math.round(result.costUsd * 1e6) : 0 };
            };
            const gen = custom?.success ? await runCustom(custom.data) : await runOfficial();
            const suggestion = await repo.createSuggestion({
              tenantId,
              target: input.target,
              content: gen.output.content,
              rationale: gen.output.rationale,
              generatedBy: gen.generatedBy,
              source: "llm_suggestion",
              promptVersion: PROMPT_VERSION,
              reviewStatus: "pending",
              cost: {
                inputTokens: gen.inputTokens,
                outputTokens: gen.outputTokens,
                estimatedUsdMicros: gen.estimatedUsdMicros,
              },
              createdBy: session.user.id,
            }, {
              tenantId,
              actorId: session.user.id,
              actorEmail: session.user.email,
              actorRole: role,
              action: "ai.suggestion_generated",
              resourceType: "suggestion",
              traceId,
              metadata: {
                generatedBy: gen.generatedBy,
                target: input.target,
                estimatedUsdMicros: gen.estimatedUsdMicros,
                pricing: gen.pricing,
              },
            });
            const statusCode = gen.custom ? 200 : 201;
            const payload = { suggestion, ...(gen.custom && { custom: gen.custom }) };
            if (idemKey) {
              await repo.saveIdempotencyRecord({
                tenantId,
                idemKey,
                method,
                path,
                statusCode,
                response: gen.identity ? { ...payload, auditRef: gen.auditRef } : payload,
                actorId: session.user.id,
                digest: requestDigest(requestBody),
              });
            }
            sendJson(req, res, statusCode, gen.identity
              ? { ...payload, custom: { ...gen.custom, ...gen.identity } } : payload, traceId);
            return;
          } catch (err) {
            if (err instanceof LlmSuggestionError) {
              if (!(err instanceof AiRequestBudgetError) && err.attempt) await repo.recordAiAttempt({
                tenantId,
                provider: err.attempt!.provider,
                model: err.attempt!.model,
                status: "failed",
                errorCode: err.errorCode,
                reason: err.message,
                inputTokens: 0,
                outputTokens: 0,
                estimatedUsdMicros: 0,
              });
              throw new HttpError(err.statusCode, err.errorCode, err.message, {
                retryable: err.retryable,
              });
            }
            throw err;
          }
        }

        if (method === "POST" && subPath === "/suggestions/batch-generate") {
          const generation = beginAiModelGeneration(repo, tenantId);
          finishAiModelGeneration = generation.finish;
          const { session, role } = await requireTenantAccess(
            req,
            tenantId,
            "ai:generate",
          );
          const body = await readJsonBody(req);
          const customRequest = body && typeof body === "object" &&
            ["configRef", "revision", "reasoningEffort"].some(field => Object.hasOwn(body, field));
          const custom = customRequest ? batchCustomSuggestionSchema.safeParse(body) : undefined;
          if (custom && !custom.success) throw new CustomInputError(422,
            custom.error.issues.some(issue => issue.path[0] === "model") ? "LLM_MODEL_NOT_ALLOWED" : "VALIDATION_FAILED");
          const input = batchGenerateInputSchema.parse(body);
          const tenant = (await repo.getTenant(tenantId))!;
          if (tenant.aiCircuitOpen) {
            throw new HttpError(
              429,
              "AI_CIRCUIT_OPEN",
              "当前租户已开启 AI 成本熔断开关，暂停批量建议生成",
            );
          }

          const ws = await repo.getWorkspace(tenantId);
          const candidates = ws.state.products
            .filter((p) => p.status !== "archived")
            .filter(
              (p) =>
                (input.fields.includes("description") && !p.description.trim()) ||
                (input.fields.includes("seoTitle") && !p.seoTitle.trim()),
            )
            .slice(0, input.maxProducts);

          const created: Suggestion[] = [];
          if (custom?.success) {
            const { fields, maxProducts: _maxProducts, tone, language, ...selection } = custom.data;
            const actor = { tenantId, userId: session.user.id };
            const contexts = candidates.flatMap(product => fields.filter(field => !product[field].trim()).map(field => ({
              target: { kind: "product" as const, productId: product.id, field }, state: ws.state, tone, language,
            })));
            const batch = await runAcceptedCustomBatch(repo, actor, selection, contexts,
              options.customTestTransport ?? options.outboundClient ?? outboundClient, options.aiCredentialKeys, undefined,
              async (context, item) => {
                const cost = { inputTokens: item.inputTokens ?? 0, outputTokens: item.outputTokens ?? 0,
                  estimatedUsdMicros: "costUsd" in item ? Math.round(item.costUsd * 1e6) : 0 };
                const suggestion = await repo.createSuggestion({
                  tenantId, target: context.target, content: item.output.content, rationale: item.output.rationale,
                  generatedBy: "custom", source: "llm_suggestion", promptVersion: PROMPT_VERSION,
                  reviewStatus: "pending", cost, createdBy: session.user.id,
                }, {
                  tenantId, actorId: session.user.id, actorEmail: session.user.email, actorRole: role,
                  action: "ai.suggestion_generated", resourceType: "suggestion", traceId,
                  metadata: { auditRef: item.auditRef },
                });
                const { output: _output, auditRef: _ref, requestedModel, returnedModel, ...receipt } = item;
                const custom = { ...receipt, ...(receipt.identityStatus === "unverified_model_identity" && {
                  requestedModel: requestedModel.slice(0, 256), returnedModel: returnedModel.slice(0, 256),
                }) };
                const responseItem = { ...suggestion, custom };
                created.push(responseItem);
              });
            const outcome = { state: batch.state, createdCount: created.length, skippedCount: 0 };
            const removed = batch.causes?.includes("membership_removed");
            if (!removed) await requireTenantAccess(req, tenantId, "ai:generate");
            if (batch.state === "completed") {
              sendJson(req, res, 200, { ...outcome, suggestions: created }, traceId);
            } else {
              const code = "code" in batch ? batch.code : (removed ? "PERMISSION_DENIED" : "CONFIG_UNAVAILABLE");
              const status = ("statusCode" in batch ? batch.statusCode : undefined) ?? (removed ? 403 : code === "PIN_REVALIDATION_REQUIRED" ? 409 : aiSettingsStatus(code));
              sendJson(req, res, status, { ...outcome, ...(!removed && { suggestions: created }),
                causes: batch.causes, error: { code, message: code, retryable: "retryable" in batch && batch.retryable === true } }, traceId);
            }
            return;
          }
          let skippedCount = 0;
          const selected = await prepareAiGeneration(repo, tenantId, session.user.id, generation.order, input, getProviderConfig(), options);
          if (selected.acceptance && await repo.getTodayAiSpendMicros(tenantId) >= tenant.dailyBudgetUsdMicros) {
            throw new HttpError(429, "BUDGET_EXCEEDED", "已达到租户今日 AI 成本上限");
          }
          if (!candidates.length && selected.acceptance) await repo.acceptAiModelPreference(selected.acceptance);
          let accepted = false;

          for (const prod of candidates) {
            for (const field of input.fields) {
              if (field === "description" && prod.description.trim()) continue;
              if (field === "seoTitle" && prod.seoTitle.trim()) continue;

              const spentToday = await repo.getTodayAiSpendMicros(tenantId);
              if (spentToday >= tenant.dailyBudgetUsdMicros) {
                if (selected.acceptance && !accepted) {
                  throw new HttpError(429, "BUDGET_EXCEEDED", "已达到租户今日 AI 成本上限");
                }
                skippedCount += 1;
                continue;
              }

              const target = {
                kind: "product" as const,
                productId: prod.id,
                field,
              };
              try {
                const gen = await runValidatedSuggestionGeneration(
                  selected.provider,
                  target,
                  ws.state,
                  selected.config,
                  {
                    tone: input.tone,
                    language: input.language,
                    fetchImpl: options.fetchImpl,
                    tenantId,
                    requestBudget: aiRequestBudget,
                    beforeGenerate: async () => {
                      if (accepted) return;
                      if (selected.acceptance) await repo.acceptAiModelPreference(selected.acceptance);
                      accepted = true;
                    },
                  },
                );
                await repo.recordAiAttempt({
                  tenantId,
                  provider: gen.provider,
                  model: gen.model,
                  status: "succeeded",
                  inputTokens: gen.inputTokens,
                  outputTokens: gen.outputTokens,
                  estimatedUsdMicros: gen.estimatedUsdMicros,
                  pricing: selected.config.modelPrice,
                });
                const sug = await repo.createSuggestion({
                  tenantId,
                  target,
                  content: gen.output.content,
                  rationale: gen.output.rationale,
                  generatedBy: gen.generatedBy,
                  source: "llm_suggestion",
                  promptVersion: PROMPT_VERSION,
                  reviewStatus: "pending",
                  cost: {
                    inputTokens: gen.inputTokens,
                    outputTokens: gen.outputTokens,
                    estimatedUsdMicros: gen.estimatedUsdMicros,
                  },
                  createdBy: session.user.id,
                }, {
                  tenantId, actorId: session.user.id, actorEmail: session.user.email, actorRole: role,
                  action: "ai.suggestion_generated", resourceType: "suggestion", traceId,
                  metadata: { generatedBy: gen.generatedBy, target,
                    estimatedUsdMicros: gen.estimatedUsdMicros, pricing: selected.config.modelPrice },
                });
                created.push(sug);
              } catch (err) {
                if (err instanceof LlmSuggestionError) {
                  if (!(err instanceof AiRequestBudgetError) && err.attempt) await repo.recordAiAttempt({
                    tenantId,
                    provider: err.attempt!.provider,
                    model: err.attempt!.model,
                    status: "failed",
                    errorCode: err.errorCode,
                    reason: err.message,
                    inputTokens: 0,
                    outputTokens: 0,
                    estimatedUsdMicros: 0,
                  });
                  throw new HttpError(
                    err.statusCode,
                    err.errorCode,
                    err.message,
                    { retryable: err.retryable },
                  );
                }
                throw err;
              }
            }
          }

          await repo.appendAudit({
            tenantId,
            actorId: session.user.id,
            actorEmail: session.user.email,
            actorRole: role,
            action: "ai.suggestions_batch_generated",
            resourceType: "suggestion",
            resourceId: tenantId,
            traceId,
            metadata: {
              createdCount: created.length,
              skippedCount,
              provider: input.provider,
            },
          });

          sendJson(req, res, 201, {
            createdCount: created.length,
            skippedCount,
            suggestions: created,
          }, traceId);
          return;
        }

        const sugActionMatch = subPath.match(
          /^\/suggestions\/([^/]+)\/(accept|reject|revoke)$/,
        );
        if (method === "POST" && sugActionMatch) {
          const suggestionId = decodeURIComponent(sugActionMatch[1]);
          const action = sugActionMatch[2] as "accept" | "reject" | "revoke";
          const { session, role } = await requireTenantAccess(
            req,
            tenantId,
            "workspace:read",
          );
          const suggestion = await repo.getSuggestion(tenantId, suggestionId);
          if (!suggestion || (suggestion.siteId && !(await siteAccess(session.user.id)).visible.has(suggestion.siteId))) {
            throw new HttpError(
              404,
              "SUGGESTION_NOT_FOUND",
              "找不到该条文案建议",
            );
          }

          if (suggestion.target.kind === "product" && !hasPermission(role,"ai:accept")) throw new HttpError(403,"PERMISSION_DENIED","Product action denied");
          if (suggestion.target.kind === "site") {
            const roles = await repo.listSiteRoles(tenantId,session.user.id);
            const rights = roles.find(r => r.siteId === (suggestion.siteId ?? "site-default"))?.permissions ?? [];
            if (!rights.includes("site:write") || !rights.includes("ai:accept")) throw new HttpError(403,"PERMISSION_DENIED","Site action denied");
          }
          if (action === "reject") {
            if (suggestion.reviewStatus !== "pending") {
              throw new HttpError(
                409,
                "INVALID_STATE",
                "仅待审核建议可执行驳回",
              );
            }
            const updated = await repo.updateSuggestionStatus({
              tenantId,
              suggestionId,
              reviewStatus: "rejected",
              decidedBy: session.user.id,
            });
            await repo.appendAudit({
              tenantId,
              actorId: session.user.id,
              actorEmail: session.user.email,
              actorRole: role,
              action: "ai.suggestion_rejected",
              resourceType: "suggestion",
              resourceId: suggestionId,
              traceId,
              metadata: { target: suggestion.target },
            });
            sendJson(req, res, 200, { suggestion: updated }, traceId);
            return;
          }

          const actionBody = z
            .object({ force: z.boolean().optional() })
            .parse(await readJsonBody(req));

          if (suggestion.target.kind === "site") {
            const site = await repo.siteRegistry({tenantId,actorId:session.user.id,traceId,action:{kind:"suggestion",siteId:suggestion.siteId ?? "site-default",id:suggestionId,decision:action,force:actionBody.force}});
            sendJson(req,res,200,{site,suggestion:await repo.getSuggestion(tenantId,suggestionId),workspace:await project(await repo.getWorkspace(tenantId),session.user.id)},traceId);
            return;
          }
          const ws = await repo.getWorkspace(tenantId);
          const nextState: StudioState = JSON.parse(JSON.stringify(ws.state));

          if (action === "accept") {
            if (suggestion.reviewStatus !== "pending") {
              throw new HttpError(
                409,
                "INVALID_STATE",
                "仅待审核建议可执行采纳",
              );
            }
            let previousValue = "";
            let previousStatus: ProductStatus | undefined;
            if (suggestion.target.kind === "product") {
              const targetProductId = suggestion.target.productId;
              const targetField = suggestion.target.field;
              const prod = nextState.products.find(
                (p) => p.id === targetProductId,
              );
              if (!prod) {
                throw new HttpError(404, "TARGET_NOT_FOUND", "目标商品已不存在");
              }
              // P0-A：逐字节原样保存采纳前文本与采纳前状态，不做任何 trim 或隐式裁剪
              previousValue = prod[targetField];
              previousStatus = prod.status;
              prod[targetField] = suggestion.content;
              prod.updatedAt = new Date().toISOString();
              if (prod.status === "ready") {
                prod.status = "review";
              }
            }
            const savedWs = await repo.saveWorkspace({
              tenantId,
              expectedRevision: ws.revision,
              state: nextState,
              actorId: session.user.id,
              eventType: "ai.v1.suggestion_accepted",
              traceId,
            });
            const updatedSug = await repo.updateSuggestionStatus({
              tenantId,
              suggestionId,
              reviewStatus: "accepted",
              previousValue,
              previousStatus,
              decidedBy: session.user.id,
            });
            await repo.appendAudit({
              tenantId,
              actorId: session.user.id,
              actorEmail: session.user.email,
              actorRole: role,
              action: "ai.suggestion_accepted",
              resourceType: "suggestion",
              resourceId: suggestionId,
              traceId,
              metadata: {
                target: suggestion.target,
                generatedBy: suggestion.generatedBy,
                workspaceRevision: savedWs.revision,
                previousStatus,
              },
            });
            sendJson(req, res, 200, {
              suggestion: updatedSug,
              workspace: await project(savedWs,session.user.id),
            }, traceId);
            return;
          }

          if (action === "revoke") {
            if (suggestion.reviewStatus !== "accepted") {
              throw new HttpError(
                409,
                "INVALID_STATE",
                "仅已采纳的建议可执行撤销恢复",
              );
            }
            const restoreVal = suggestion.previousValue ?? "";
            if (suggestion.target.kind === "product") {
              const targetProductId = suggestion.target.productId;
              const targetField = suggestion.target.field;
              const prod = nextState.products.find(
                (p) => p.id === targetProductId,
              );
              if (!prod) {
                throw new HttpError(404, "TARGET_NOT_FOUND", "目标商品已不存在");
              }
              // P0-A 乱序覆盖保护：若采纳后已被人工编辑或新建议覆盖且未显式 force，拒绝静默踩踏最新文本
              if (!actionBody.force && prod[targetField] !== suggestion.content) {
                throw new HttpError(
                  409,
                  "REVOKE_CONFLICT",
                  "该商品字段在采纳后已被后续编辑或其他建议更新，已拦截自动回退以防覆盖最新修改",
                  {
                    currentValue: prod[targetField],
                    acceptedValue: suggestion.content,
                    restoreValue: restoreVal,
                  },
                );
              }
              prod[targetField] = restoreVal;
              if (
                suggestion.previousStatus &&
                prod.status === "review" &&
                suggestion.previousStatus === "ready"
              ) {
                prod.status = suggestion.previousStatus;
              }
              prod.updatedAt = new Date().toISOString();
            }
            const savedWs = await repo.saveWorkspace({
              tenantId,
              expectedRevision: ws.revision,
              state: nextState,
              actorId: session.user.id,
              eventType: "ai.v1.suggestion_revoked",
              traceId,
            });
            const updatedSug = await repo.updateSuggestionStatus({
              tenantId,
              suggestionId,
              reviewStatus: "revoked",
              decidedBy: session.user.id,
            });
            await repo.appendAudit({
              tenantId,
              actorId: session.user.id,
              actorEmail: session.user.email,
              actorRole: role,
              action: "ai.suggestion_revoked",
              resourceType: "suggestion",
              resourceId: suggestionId,
              traceId,
              metadata: {
                target: suggestion.target,
                workspaceRevision: savedWs.revision,
                forced: Boolean(actionBody.force),
              },
            });
            sendJson(req, res, 200, {
              suggestion: updatedSug,
              workspace: await project(savedWs,session.user.id),
            }, traceId);
            return;
          }
        }

        // 3.6 P1-A Shopify Connector Endpoints
        if (method === "GET" && subPath === "/shopify/connection") {
          const {session} = await requireTenantAccess(req, tenantId, "workspace:read");
          const stored = await repo.getShopifyConnection(tenantId);
          const mappings = await repo.listShopifyMappings(tenantId);
          const webhookJobs = await repo.listShopifyWebhookJobs(tenantId,20,(await siteAccess(session.user.id)).visible);
          sendJson(req, res, 200, {
            connection: toPublicShopifyConnection(stored),
            mappings,
            webhookJobs,
          }, traceId);
          return;
        }

        if (method === "PUT" && subPath === "/shopify/connection") {
          const { session, role } = await requireTenantAccess(
            req,
            tenantId,
            "channel:sync",
          );
          const input = shopifyConnectInputSchema.parse(await readJsonBody(req));
          if (isProd && input.sandboxMode) {
            throw new HttpError(
              403,
              "SANDBOX_DISABLED_IN_PROD",
              "生产环境禁止开启模拟沙箱店铺，请配置真实 Shopify Admin Access Token",
            );
          }
          if (!input.sandboxMode && !input.accessToken) {
            throw new HttpError(
              422,
              "MISSING_SHOPIFY_TOKEN",
              "真实店铺连接必须提供 Shopify Admin API Access Token（shpat_...），或显式勾选沙箱模拟模式",
            );
          }
          requireShopifyMode(input.sandboxMode);
          const encryptedToken = input.accessToken
            ? encryptCredential(input.accessToken, credentialKeys)
            : undefined;
          const encryptedWebhookSecret = input.webhookSecret
            ? encryptCredential(
                input.webhookSecret,
                credentialKeys,
              )
            : undefined;
          const savedConn = await repo.saveShopifyConnection({
            tenantId,
            shopDomain: input.shopDomain,
            encryptedToken,
            maskedToken: input.sandboxMode
              ? "沙箱模拟凭据（本地隔离）"
              : maskToken(input.accessToken),
            encryptedWebhookSecret,
            sandboxMode: input.sandboxMode,
          });
          await repo.appendAudit({
            tenantId,
            actorId: session.user.id,
            actorEmail: session.user.email,
            actorRole: role,
            action: "shopify.connection_saved",
            resourceType: "shopify_connection",
            resourceId: tenantId,
            traceId,
            metadata: {
              shopDomain: input.shopDomain,
              sandboxMode: input.sandboxMode,
              hasWebhookSecret: Boolean(input.webhookSecret),
            },
          });
          sendJson(req, res, 200, { connection: savedConn }, traceId);
          return;
        }

        if (method === "POST" && subPath === "/shopify/oauth/start") {
          await requireTenantAccess(req, tenantId, "channel:sync");
          const body = z
            .object({
              shopDomain: shopifyHostSchema,
              redirectUri: z.string().url().optional(),
            })
            .parse(await readJsonBody(req));
          const clientId =
            process.env.SHOPIFY_CLIENT_ID || "SHOPIFY_APP_CLIENT_ID_PLACEHOLDER";
          const stateNonce = randomBytes(12).toString("hex");
          const redirectUri =
            body.redirectUri ||
            `http://127.0.0.1:4180/api/v1/shopify/oauth/callback`;
          const scopes =
            "read_products,write_products,read_inventory,write_inventory";
          const authorizeUrl = `https://${body.shopDomain.toLowerCase()}/admin/oauth/authorize?client_id=${encodeURIComponent(clientId)}&scope=${encodeURIComponent(scopes)}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${stateNonce}`;
          sendJson(req, res, 200, {
            authorizeUrl,
            state: stateNonce,
            scopes: scopes.split(","),
            configuredClientId: Boolean(process.env.SHOPIFY_CLIENT_ID),
          }, traceId);
          return;
        }

        if (method === "POST" && subPath === "/shopify/pull") {
          const { session, role } = await requireTenantAccess(
            req,
            tenantId,
            "channel:sync",
          );
          const conn = await repo.getShopifyConnection(tenantId);
          if (!conn) {
            throw new HttpError(
              400,
              "SHOPIFY_NOT_CONNECTED",
              "尚未配置 Shopify 店铺连接，请先保存店铺域名与凭据",
            );
          }
          requireShopifyMode(conn.sandboxMode);
          const accessToken = conn.encryptedToken
            ? decryptCredential(
                conn.encryptedToken,
                credentialKeys,
              )
            : undefined;
          const remoteCatalog = await fetchShopifyRemoteCatalog({
            shopDomain: conn.shopDomain,
            accessToken,
            sandboxMode: conn.sandboxMode,
            sandboxRemoteStore: conn.sandboxMode
              ? getSandboxStore(tenantId)
              : undefined,
            outboundClient: options.outboundClient, tenantId,
          });
          const ws = await repo.getWorkspace(tenantId);
          const existingMappings = await repo.listShopifyMappings(tenantId);
          const reconciled = reconcileShopifyPull(
            ws.state,
            existingMappings,
            remoteCatalog,
            tenantId,
          );
          const savedWs = await repo.saveWorkspace({
            tenantId,
            expectedRevision: ws.revision,
            state: reconciled.nextState,
            actorId: session.user.id,
            eventType: "shopify.v1.catalog_pulled",
            traceId,
          });
          const savedMappings = await repo.upsertShopifyMappings(
            tenantId,
            reconciled.upsertedMappings,
          );
          const syncedIso = new Date().toISOString();
          await repo.touchShopifyLastSynced(tenantId, syncedIso);
          await repo.appendAudit({
            tenantId,
            actorId: session.user.id,
            actorEmail: session.user.email,
            actorRole: role,
            action: "shopify.catalog_pulled",
            resourceType: "shopify_sync",
            resourceId: tenantId,
            traceId,
            metadata: {
              sandboxMode: conn.sandboxMode,
              importedCount: reconciled.importedCount,
              updatedCount: reconciled.updatedCount,
              conflictCount: reconciled.conflictCount,
            },
          });
          sendJson(req, res, 200, {
            importedCount: reconciled.importedCount,
            updatedCount: reconciled.updatedCount,
            conflictCount: reconciled.conflictCount,
            mappings: savedMappings,
            workspace: await project(savedWs,session.user.id),
          }, traceId);
          return;
        }

        if (method === "POST" && subPath === "/shopify/push") {
          const { session, role } = await requireTenantAccess(
            req,
            tenantId,
            "channel:sync",
          );
          const body = z
            .object({
              productIds: z.array(z.string()).optional(),
            })
            .parse(await readJsonBody(req));
          const conn = await repo.getShopifyConnection(tenantId);
          if (!conn) {
            throw new HttpError(
              400,
              "SHOPIFY_NOT_CONNECTED",
              "尚未配置 Shopify 店铺连接，请先保存店铺域名与凭据",
            );
          }
          requireShopifyMode(conn.sandboxMode);
          const accessToken = conn.encryptedToken
            ? decryptCredential(
                conn.encryptedToken,
                credentialKeys,
              )
            : undefined;
          const ws = await repo.getWorkspace(tenantId);
          const existingMappings = await repo.listShopifyMappings(tenantId);

          let targets = ws.state.products.filter(
            (p) => p.status !== "archived",
          );
          if (body.productIds && body.productIds.length > 0) {
            const set = new Set(body.productIds);
            targets = targets.filter((p) => set.has(p.id));
            const unapproved = targets.find((p) => p.status !== "ready");
            if (unapproved) {
              throw new HttpError(
                422,
                "PRODUCT_NOT_APPROVED",
                `商品「${unapproved.name}」当前为 ${unapproved.status} 状态，必须先人工审核标记为「已就绪（ready）」后才允许推送到外部店铺`,
              );
            }
          }

          const readyTargets = targets.filter((p) => p.status === "ready");
          const skippedCount = targets.length - readyTargets.length;
          const now = new Date().toISOString();
          const upserts: Array<
            Omit<
              Awaited<ReturnType<Repository["listShopifyMappings"]>>[number],
              "id"
            >
          > = [];

          for (const prod of readyTargets) {
            const existingMap = existingMappings.find(
              (m) => m.localProductId === prod.id || m.sku === prod.sku,
            );
            const remote = await pushProductToShopifyRemote({
              shopDomain: conn.shopDomain,
              accessToken,
              sandboxMode: conn.sandboxMode,
              product: prod,
              existingMapping: existingMap,
              sandboxRemoteStore: conn.sandboxMode
                ? getSandboxStore(tenantId)
                : undefined,
              outboundClient: options.outboundClient, tenantId,
            });
            upserts.push({
              tenantId,
              localProductId: prod.id,
              sku: prod.sku,
              shopifyProductId: remote.shopifyProductId,
              shopifyVariantId: remote.shopifyVariantId,
              shopifyInventoryItemId: remote.shopifyInventoryItemId,
              lastSyncedAt: now,
              remoteUpdatedAt: remote.updatedAt,
              syncStatus: "synced",
            });
          }

          const savedMappings = await repo.upsertShopifyMappings(
            tenantId,
            upserts,
          );
          await repo.touchShopifyLastSynced(tenantId, now);
          await repo.appendAudit({
            tenantId,
            actorId: session.user.id,
            actorEmail: session.user.email,
            actorRole: role,
            action: "shopify.catalog_pushed",
            resourceType: "shopify_sync",
            resourceId: tenantId,
            traceId,
            metadata: {
              sandboxMode: conn.sandboxMode,
              pushedCount: readyTargets.length,
              skippedNotReadyCount: skippedCount,
            },
          });
          sendJson(req, res, 200, {
            pushedCount: readyTargets.length,
            skippedNotReadyCount: skippedCount,
            mappings: savedMappings,
          }, traceId);
          return;
        }

        if (
          method === "POST" &&
          subPath === "/shopify/sandbox/simulate-remote-edit"
        ) {
          await requireTenantAccess(req, tenantId, "channel:sync");
          const conn = await repo.getShopifyConnection(tenantId);
          if (!conn || !conn.sandboxMode) {
            throw new HttpError(
              400,
              "NOT_IN_SANDBOX_MODE",
              "仅沙箱模拟店铺支持远端变更演练",
            );
          }
          const body = z
            .object({
              sku: z.string().trim().min(2).max(64),
              title: z.string().trim().min(2).max(120).optional(),
              priceCents: z.number().int().min(100).optional(),
              stock: z.number().int().min(0).optional(),
              description: z.string().max(3000).optional(),
            })
            .parse(await readJsonBody(req));
          const store = getSandboxStore(tenantId);
          const key = body.sku.toUpperCase();
          const cur = store.get(key) ?? {
            shopifyProductId: `shp_prod_${key.toLowerCase()}`,
            shopifyVariantId: `shp_var_${key.toLowerCase()}`,
            shopifyInventoryItemId: `shp_inv_${key.toLowerCase()}`,
            sku: key,
            title: body.title ?? key,
            description: body.description ?? "远端沙箱商品描述",
            seoTitle: body.title ?? key,
            category: "Sandbox",
            priceCents: body.priceCents ?? 9900,
            stock: body.stock ?? 12,
            updatedAt: new Date().toISOString(),
          };
          const updated: RemoteShopifyProduct = {
            ...cur,
            title: body.title ?? cur.title,
            priceCents: body.priceCents ?? cur.priceCents,
            stock: body.stock ?? cur.stock,
            description: body.description ?? cur.description,
            updatedAt: new Date().toISOString(),
          };
          store.set(key, updated);
          sendJson(req, res, 200, { remoteProduct: updated }, traceId);
          return;
        }

        const conflictResolveMatch = subPath.match(
          /^\/shopify\/conflicts\/([^/]+)\/resolve$/,
        );
        if (method === "POST" && conflictResolveMatch) {
          const localProductId = decodeURIComponent(conflictResolveMatch[1]);
          const { session, role } = await requireTenantAccess(
            req,
            tenantId,
            "channel:sync",
          );
          const body = z
            .object({
              strategy: z.enum(["keep_local", "accept_remote"]),
            })
            .parse(await readJsonBody(req));
          const mappings = await repo.listShopifyMappings(tenantId);
          const mapping = mappings.find(
            (m) => m.localProductId === localProductId,
          );
          if (!mapping || !mapping.conflict) {
            throw new HttpError(
              404,
              "CONFLICT_NOT_FOUND",
              "该商品当前没有待裁决的同步冲突",
            );
          }
          const ws = await repo.getWorkspace(tenantId);
          const nextState: StudioState = JSON.parse(JSON.stringify(ws.state));
          const prod = nextState.products.find((p) => p.id === localProductId);
          if (!prod) {
            throw new HttpError(404, "PRODUCT_NOT_FOUND", "本地商品不存在");
          }

          const now = new Date().toISOString();
          let nextSyncStatus: "synced" | "pending_push" = "synced";
          if (body.strategy === "accept_remote") {
            const snap = mapping.conflict.remoteSnapshot;
            prod.name = snap.title;
            prod.description = snap.description;
            prod.seoTitle = snap.seoTitle;
            prod.priceCents = snap.priceCents;
            prod.stock = snap.stock;
            prod.updatedAt = now;
            nextSyncStatus = "synced";
          } else {
            nextSyncStatus = "pending_push";
          }

          const savedWs = await repo.saveWorkspace({
            tenantId,
            expectedRevision: ws.revision,
            state: nextState,
            actorId: session.user.id,
            eventType: `shopify.v1.conflict_resolved_${body.strategy}`,
            traceId,
          });
          const updatedMappings = await repo.upsertShopifyMappings(tenantId, [
            {
              tenantId,
              localProductId: mapping.localProductId,
              sku: mapping.sku,
              shopifyProductId: mapping.shopifyProductId,
              shopifyVariantId: mapping.shopifyVariantId,
              shopifyInventoryItemId: mapping.shopifyInventoryItemId,
              lastSyncedAt: now,
              remoteUpdatedAt: mapping.remoteUpdatedAt,
              syncStatus: nextSyncStatus,
              conflict: undefined,
            },
          ]);
          await repo.appendAudit({
            tenantId,
            actorId: session.user.id,
            actorEmail: session.user.email,
            actorRole: role,
            action: "shopify.conflict_resolved",
            resourceType: "shopify_mapping",
            resourceId: localProductId,
            traceId,
            metadata: { strategy: body.strategy, sku: mapping.sku },
          });
          sendJson(req, res, 200, {
            mappings: updatedMappings,
            workspace: await project(savedWs,session.user.id),
          }, traceId);
          return;
        }

        if (method === "GET" && subPath === "/shopify/webhooks") {
          const {session} = await requireTenantAccess(req, tenantId, "workspace:read");
          const webhookJobs = await repo.listShopifyWebhookJobs(tenantId,30,(await siteAccess(session.user.id)).visible);
          sendJson(req, res, 200, { webhookJobs }, traceId);
          return;
        }

        const whRetryMatch = subPath.match(
          /^\/shopify\/webhooks\/([^/]+)\/retry$/,
        );
        if (method === "POST" && whRetryMatch) {
          const jobId = decodeURIComponent(whRetryMatch[1]);
          const { session, role } = await requireTenantAccess(
            req,
            tenantId,
            "channel:sync",
          );
          const storedJob = await repo.getShopifyWebhookJobPayload(
            tenantId,
            jobId,
          );
          if (!storedJob || !permitsSiteReferences(storedJob.payload,(await siteAccess(session.user.id)).visible)) {
            throw new HttpError(404, "WEBHOOK_JOB_NOT_FOUND", "找不到该 Webhook 任务");
          }
          const payloadObj =
            typeof storedJob.payload === "object" && storedJob.payload !== null
              ? { ...(storedJob.payload as Record<string, unknown>) }
              : {};
          // 人工重试时允许跳过一次性故障注入标记以便验证恢复链路
          delete payloadObj.simulateFailure;

          const attempts = storedJob.job.attempts + 1;
          await applyShopifyWebhookPayload(
            tenantId,
            storedJob.job.topic,
            payloadObj,
          );
          const updatedJob = await repo.updateShopifyWebhookJob({
            tenantId,
            jobId,
            status: "processed",
            attempts,
          });
          await repo.appendAudit({
            tenantId,
            actorId: session.user.id,
            actorEmail: session.user.email,
            actorRole: role,
            action: "shopify.webhook_retried",
            resourceType: "shopify_webhook",
            resourceId: jobId,
            traceId,
            metadata: { topic: storedJob.job.topic, attempts },
          });
          const ws = await repo.getWorkspace(tenantId);
          sendJson(req, res, 200, {
            job: updatedJob,
            workspace: await project(ws,session.user.id),
          }, traceId);
          return;
        }

        // 3.7 P1-B Background Scheduler Endpoints
        if (method === "GET" && subPath === "/scheduler") {
          await requireTenantAccess(req, tenantId, "workspace:read");
          const config = await repo.getSchedulerConfig(tenantId);
          sendJson(req, res, 200, { config }, traceId);
          return;
        }

        if (method === "PUT" && subPath === "/scheduler") {
          const { session, role } = await requireTenantAccess(
            req,
            tenantId,
            "automation:run",
          );
          const parsed = schedulerConfigSchema.parse(await readJsonBody(req));
          const existing = await repo.getSchedulerConfig(tenantId);
          const saved = await repo.saveSchedulerConfig(tenantId, {
            ...parsed,
            lastRunAt: existing.lastRunAt,
            lastRunSummary: existing.lastRunSummary,
          });
          await repo.appendAudit({
            tenantId,
            actorId: session.user.id,
            actorEmail: session.user.email,
            actorRole: role,
            action: "scheduler.config_updated",
            resourceType: "scheduler",
            resourceId: tenantId,
            traceId,
            metadata: parsed,
          });
          sendJson(req, res, 200, { config: saved }, traceId);
          return;
        }

        if (method === "POST" && subPath === "/scheduler/run-now") {
          const { session, role } = await requireTenantAccess(
            req,
            tenantId,
            "automation:run",
          );
          const result = await executeServerAutomationRun({
            repo,
            tenantId,
            actorId: session.user.id,
            triggerSource: "manual",
            fetchImpl: options.fetchImpl,
            outboundClient: options.outboundClient,
          });
          await repo.appendAudit({
            tenantId,
            actorId: session.user.id,
            actorEmail: session.user.email,
            actorRole: role,
            action: "scheduler.manual_triggered",
            resourceType: "scheduler",
            resourceId: tenantId,
            traceId,
            metadata: {
              createdTasks: result.createdTasks,
              autoResolvedTasks: result.autoResolvedTasks,
            },
          });
          sendJson(req, res, 200, {
            config: result.config,
            summary: result.summary,
            createdTasks: result.createdTasks,
            autoResolvedTasks: result.autoResolvedTasks,
            workspace: await project(result,session.user.id),
          }, traceId);
          return;
        }

        // 3.8 Audit Logs Read
        if (method === "GET" && subPath === "/audit-logs") {
          const {session} = await requireTenantAccess(req, tenantId, "workspace:read");
          const {visible} = await siteAccess(session.user.id);
          const logs = (await repo.listAuditLogs(tenantId,50)).filter(log => (log.resourceType !== "site" || visible.has(log.resourceId ?? "")) && permitsSiteReferences(log.metadata,visible));
          sendJson(req, res, 200, { logs }, traceId);
          return;
        }
      }

      throw new HttpError(404, "NOT_FOUND", `未找到接口路径：${method} ${path}`);
    } catch (err) {
      if (err instanceof AiGenerationSelectionError || err instanceof AiModelAcceptanceError) {
        const status = err instanceof AiModelAcceptanceError ? (err.code === "MEMBERSHIP_REQUIRED" ? 403 : 429) : 409;
        sendJson(req, res, status, { error: { code: err.code, message: err.message } }, traceId);
        return;
      }
      if (err instanceof LlmSuggestionError) {
        sendJson(req, res, err.statusCode, { error: { code: err.errorCode, message: err.message, retryable: err.retryable } }, traceId);
        return;
      }
      if (err instanceof WorkspaceChangeError) {
        sendJson(req, res, err.statusCode, { error: { code: err.code, message: err.message,
          ...(err.blockers ? {blockers:err.blockers} : {}),
          ...(err.deniedAreas ? { details: { deniedAreas: err.deniedAreas } } : {}) } }, traceId);
        return;
      }
      if (err instanceof MemberPasswordRequiredError) {
        sendJson(req, res, 422, { error: { code: "MEMBER_PASSWORD_REQUIRED", message: err.message } }, traceId);
        return;
      }
      if (err instanceof CustomInputError) {
        sendJson(req, res, err.statusCode, { error: { code: err.code, message: err.code, retryable: err.retryable,
          ...(err.failedCheck && { failedCheck: err.failedCheck }) } }, traceId);
        return;
      }
      if (err instanceof AiSettingsError) {
        const status = aiSettingsStatus(err.code);
        sendJson(req, res, status, { error: { code: err.code, message: status === 503 ? "AI credential configuration unavailable" : err.code } }, traceId);
        return;
      }
      if (err instanceof ShopifyCredentialError) {
        sendJson(req, res, 503, { error: { code: err.code, message: err.message } }, traceId);
        return;
      }
      if (err instanceof VersionConflictError) {
        sendJson(req, res, 409, {
          error: {
            code: "VERSION_CONFLICT",
            message: err.message,
            currentRevision: err.currentRevision,
          },
        }, traceId);
        return;
      }
      if (err instanceof OutboundRequestError) {
        sendJson(req, res, err.statusCode, { error: { code: err.code, message: err.message } }, traceId);
        return;
      }
      if (err instanceof HttpError) {
        sendJson(req, res, err.statusCode, {
          error: {
            code: err.code,
            message: err.message,
            ...(err.details ?? {}),
          },
        }, traceId);
        return;
      }
      if (err instanceof z.ZodError) {
        sendJson(req, res, 422, {
          error: {
            code: "VALIDATION_FAILED",
            message: err.issues[0]?.message || "字段格式校验未通过",
            issues: err.issues.map((i) => ({
              path: i.path.join("."),
              message: i.message,
            })),
          },
        }, traceId);
        return;
      }
      const message = err instanceof Error ? err.message : "服务器内部错误";
      sendJson(req, res, 500, {
        error: { code: "INTERNAL_ERROR", message },
      }, traceId);
    } finally {
      reservedBodyMemory -= bodyReservations.get(req) ?? 0;
      bodyReservations.delete(req);
      finishAiModelGeneration?.();
    }
  });

  return server;
}
