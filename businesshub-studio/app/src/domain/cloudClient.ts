import * as hosted from "./hostedPublishing";
import { runFencedResult, siteRequestFence, StaleCloudResponseError, type SiteRequestFence } from "./cloudRequestGuard";
import { z } from "zod";
import {
  connectionCopy, CUSTOM_ENDPOINT_COPY, isHeldCustomHost, projectMaskedCustomConfig, restoreTestDisplay, testDisplay, validateModelId,
  type ConfigTarget, type DataCategory, type DraftValidation, type MaskedConfig, type StoredCustomConfig, type TestStatus,
} from "./customEndpoint";
import {
  DEFAULT_SITE_ID,
  findSite,
  findSiteMetadata,
  pruneProductFlags,
  resolveSiteId,
  type SiteDraft,
  type SiteProductFlag,
  type StudioState,
} from "./model";
import {
  parseServerWorkspace,
  parseServerWorkspaceWrite,
  stripLocalMultiSiteFields,
  type ServerWorkspaceWrite,
} from "./serverWorkspace";
import type { ListingSource } from "./siteReconciler";

export type ProviderId = "openai" | "anthropic" | "gemini" | "mock";
export type ProviderChoice = ProviderId | "auto";
export type Role =
  | "owner"
  | "admin"
  | "merchandiser"
  | "editor"
  | "operator"
  | "reviewer"
  | "viewer";

export type HealthInfo = {
  ok: boolean;
  appEnv?: "development" | "production";
  demoSessionEnabled?: boolean;
  driver: "sqlite" | "postgres";
  promptVersion: string;
  providers: Record<
    ProviderId,
    {
      configured: boolean;
      defaultModel: string;
    }
  >;
};

export type TenantInfo = {
  id: string;
  slug: string;
  name: string;
  dailyBudgetUsdMicros: number;
  aiCircuitOpen: boolean;
};

export type CloudUser = {
  id: string;
  email: string;
  displayName: string;
};

export type CloudSession = {
  token: string;
  user: CloudUser;
  tenant: TenantInfo;
  role: Role;
  permissions: string[];
  revision?: number;
  /** M2 (A1 L63): additive per-site grants from `GET /auth/me`; absent on older servers. */
  siteRoles?: SiteRoleGrant[];
};

export type SuggestionTarget =
  | {
      kind: "product";
      productId: string;
      field: "description" | "seoTitle";
    }
  | {
      kind: "site";
      field: "kicker" | "headline" | "description" | "cta";
      /** M2-S6b (A1 L158): omitted (legacy callers) resolves to "site-default". */
      siteId?: string;
    };

export type SuggestionRecord = {
  id: string;
  tenantId: string;
  target: SuggestionTarget;
  content: string;
  rationale?: string;
  generatedBy: string;
  source: "llm_suggestion";
  promptVersion: string;
  reviewStatus: "pending" | "accepted" | "rejected" | "revoked";
  cost: {
    inputTokens: number;
    outputTokens: number;
    estimatedUsdMicros: number;
  };
  previousValue?: string;
  previousStatus?: "draft" | "review" | "ready" | "archived";
  createdBy: string;
  decidedBy?: string;
  createdAt: string;
  decidedAt?: string;
};

export type AiBudgetInfo = {
  dailyBudgetUsdMicros: number;
  spentTodayUsdMicros: number;
  remainingUsdMicros: number;
  aiCircuitOpen: boolean;
};

export type AuditLogEntry = {
  id: string;
  tenantId: string;
  actorId: string;
  actorEmail: string;
  actorRole: Role;
  action: string;
  resourceType: string;
  resourceId: string;
  reason?: string;
  traceId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
};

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

export type SchedulerConfig = {
  enabled: boolean;
  intervalMinutes: number;
  lowStockThreshold: number;
  timezone: string;
  notifyWebhookUrl?: string;
  lastRunAt?: string;
  lastRunSummary?: string;
};

const SESSION_KEY = "businesshub-cloud-session:v1";

export function loadSavedCloudSession(): CloudSession | null {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CloudSession;
    if (!parsed?.token || !parsed?.tenant?.id || !parsed?.user?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCloudSession(session: CloudSession): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export function clearCloudSession(): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export class CloudApiError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly retryable?: boolean;
  readonly currentRevision?: number;
  readonly traceId?: string;
  /** U-01: server `error.details` (e.g. `deniedAreas` on PERMISSION_DENIED). */
  readonly details?: Record<string, unknown>;

  constructor(params: {
    statusCode: number;
    code: string;
    message: string;
    retryable?: boolean;
    currentRevision?: number;
    traceId?: string;
    details?: Record<string, unknown>;
  }) {
    super(params.message);
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.retryable = params.retryable;
    this.currentRevision = params.currentRevision;
    this.traceId = params.traceId;
    this.details = params.details;
  }
}

function makeIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

type BinaryUpload = { payload: Blob | ArrayBuffer | Uint8Array<ArrayBuffer>; contentType: string; metadata: string };

async function requestJson<T>(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    idempotent?: boolean;
    baseUrl?: string;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    /** M2-S6b: a caller-owned key, resent unchanged on keyed retries. */
    idempotencyKey?: string;
    /** M2-S6b: strong `If-Match: "<rev>"` revision header. */
    ifMatchRevision?: number;
    /** M2-S6b: resolve `{ text, data }` with the exact response bytes. */
    readText?: boolean;
    require200?: boolean;
    expectedStatus?: number;
    upload?: BinaryUpload;
    validateError?: (data: unknown) => void;
    parseBatch?: (data: unknown, status: number) => T | undefined;
  } = {},
): Promise<T> {
  const fetcher = options.fetchImpl ?? fetch;
  const prefix = (options.baseUrl ?? "").replace(/\/$/, "");
  const headers: Record<string, string> = {};
  if (options.upload) {
    headers["Content-Type"] = options.upload.contentType;
    headers["X-Asset-Metadata"] = options.upload.metadata;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const idempotencyKey =
    options.idempotencyKey ??
    (options.idempotent ? makeIdempotencyKey() : undefined);
  if (idempotencyKey !== undefined) {
    headers["Idempotency-Key"] = idempotencyKey;
  }
  if (options.ifMatchRevision !== undefined) {
    headers["If-Match"] = `"${options.ifMatchRevision}"`;
  }

  let res: Response;
  try {
    res = await fetcher(`${prefix}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.upload?.payload ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
      signal: options.signal,
    });
  } catch (err) {
    // A cancelled request is not a network failure: rethrow the AbortError as-is.
    if (
      options.signal?.aborted ||
      (typeof err === "object" && err !== null && (err as { name?: unknown }).name === "AbortError")
    ) {
      throw err;
    }
    throw new CloudApiError({
      statusCode: 0,
      code: "NETWORK_UNREACHABLE",
      message:
        "无法连接双轨服务端（请确认 server 已在 4180 端口启动，你仍可继续使用完整本地模式）",
      retryable: true,
    });
  }

  const traceId = res.headers.get("X-Trace-Id") ?? undefined;
  let data: unknown = null;
  let text = "";
  try {
    if (options.readText) {
      text = await res.text();
      data = JSON.parse(text);
    } else {
      data = await res.json();
    }
  } catch {
    data = null;
  }
  if (options.parseBatch) {
    const batch = options.parseBatch(data, res.status);
    if (batch) return batch;
  }
  if (options.readText && res.ok) {
    return { text, data } as T;
  }

  if (!res.ok || (options.require200 && res.status !== 200) || (options.expectedStatus && res.status !== options.expectedStatus)) {
    options.validateError?.(data);
    const errObj =
      data && typeof data === "object" && "error" in data
        ? (data as {
            error?: {
              code?: string;
              message?: string;
              retryable?: boolean;
              currentRevision?: number;
              failedCheck?: string;
              upstreamStatus?: number;
              details?: unknown;
            };
          }).error
        : undefined;
    // `error.details` is the contract; some server errors spread details flat
    // (`error.deniedAreas`), which is accepted for message text only.
    const flatDenied = (errObj as { deniedAreas?: unknown } | undefined)
      ?.deniedAreas;
    const details =
      errObj?.details &&
      typeof errObj.details === "object" &&
      !Array.isArray(errObj.details)
        ? (errObj.details as Record<string, unknown>)
        : Array.isArray(flatDenied)
          ? { deniedAreas: flatDenied }
          : undefined;
    throw new CloudApiError({
      statusCode: res.status,
      code: errObj?.code ?? `HTTP_${res.status}`,
      message: errObj?.message ?? `服务端请求失败（HTTP ${res.status}）`,
      retryable: errObj?.retryable,
      currentRevision: errObj?.currentRevision,
      traceId,
      details: errObj?.failedCheck || errObj?.upstreamStatus
        ? { ...details, failedCheck: errObj.failedCheck, upstreamStatus: errObj.upstreamStatus }
        : details,
    });
  }

  return data as T;
}

export async function fetchHealth(
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<HealthInfo> {
  return requestJson<HealthInfo>("/api/v1/health", { baseUrl, fetchImpl });
}

export async function startDemoSession(
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<CloudSession> {
  return requestJson<CloudSession>("/api/v1/auth/demo-session", {
    method: "POST",
    baseUrl,
    fetchImpl,
  });
}

export async function registerTenant(
  input: {
    email: string;
    password: string;
    displayName: string;
    tenantName: string;
  },
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<CloudSession> {
  return requestJson<CloudSession>("/api/v1/auth/register", {
    method: "POST",
    body: input,
    baseUrl,
    fetchImpl,
  });
}

export async function loginTenant(
  input: { email: string; password: string; tenantId?: string },
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<CloudSession> {
  return requestJson<CloudSession>("/api/v1/auth/login", {
    method: "POST",
    body: input,
    baseUrl,
    fetchImpl,
  });
}

export async function logoutSession(
  token: string,
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<void> {
  await requestJson<{ ok: boolean }>("/api/v1/auth/logout", {
    method: "POST",
    token,
    baseUrl,
    fetchImpl,
  });
}

export async function fetchWorkspace(
  session: CloudSession,
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<{
  tenant: TenantInfo;
  role: Role;
  permissions: string[];
  revision: number;
  updatedAt: string;
  state: StudioState;
}> {
  const raw = await requestJson<unknown>(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/workspace`,
    {
      token: session.token,
      baseUrl,
      fetchImpl,
    },
  );
  // U-13: schema + tenant check before any caller can apply it.
  return parseServerWorkspace(raw, session.tenant.id);
}

/** U-13: validate the `workspace` attached to an action result. */
function withValidatedWorkspace<T extends { workspace?: unknown }>(
  raw: T,
  tenantId: string,
  required: boolean,
): T {
  if (raw.workspace === undefined || raw.workspace === null) {
    if (!required) return raw;
  }
  return {
    ...raw,
    workspace: parseServerWorkspaceWrite(raw.workspace, tenantId),
  };
}

export async function pushWorkspace(
  session: CloudSession,
  state: StudioState,
  expectedRevision: number,
  action = "workspace.v1.synced_from_ui",
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<ServerWorkspaceWrite> {
  const raw = await requestJson<unknown>(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/workspace`,
    {
      method: "PUT",
      token: session.token,
      idempotent: true,
      body: { state: stripLocalMultiSiteFields(state), expectedRevision, action },
      baseUrl,
      fetchImpl,
    },
  );
  return parseServerWorkspaceWrite(raw, session.tenant.id);
}

/**
 * U-01: server-side product approval. The body is strictly `{expectedRevision}`;
 * the `{revision, updatedAt, state}` response is validated (U-13) before any
 * caller may apply it. Errors surface as CloudApiError / WorkspaceRejectedError.
 */
export async function approveProductOnServer(
  session: CloudSession,
  productId: string,
  expectedRevision: number,
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<ServerWorkspaceWrite> {
  const raw = await requestJson<unknown>(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/catalog/products/${encodeURIComponent(productId)}/approve`,
    {
      method: "POST",
      token: session.token,
      body: { expectedRevision },
      baseUrl,
      fetchImpl,
    },
  );
  return parseServerWorkspaceWrite(raw, session.tenant.id);
}

/**
 * Local data to the cloud (M2 row 8, framework L145/L179, A1 L93/L152).
 * Every upload, a pure legacy v1 single-site state included, needs an explicit
 * confirmation naming the destination site and its expected revision; without
 * a valid one it refuses before any HTTP call. A confirmed upload is exactly
 * one scoped PATCH /sites/:destinationSiteId through uploadLocalSiteToCloud.
 */
export async function migrateLocalBackupToServer(
  session: CloudSession,
  state: StudioState,
  baseUrl: string | undefined,
  fetchImpl: typeof fetch | undefined,
  confirmation: LocalSiteUploadConfirmation,
): Promise<SiteWriteResponse> {
  const confirmed = assertUploadConfirmation(confirmation);
  return uploadLocalSiteToCloud(session, state, confirmed, { baseUrl: baseUrl ?? "", fetchImpl });
}

export async function fetchAiBudget(
  session: CloudSession,
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<AiBudgetInfo> {
  return requestJson(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/ai-budget`,
    {
      token: session.token,
      baseUrl,
      fetchImpl,
    },
  );
}

export async function updateAiBudget(
  session: CloudSession,
  patch: { dailyBudgetUsdMicros?: number; aiCircuitOpen?: boolean },
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<{ tenant: TenantInfo }> {
  return requestJson(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/ai-budget`,
    {
      method: "PATCH",
      token: session.token,
      body: patch,
      baseUrl,
      fetchImpl,
    },
  );
}

/** B2 `GET /ai/models` read (`server/src/modules/ai/models.ts`). */
export type AiModelsResponse = {
  provider: string;
  region: string;
  eligibleModels: Array<{ modelId: string; displayName: string }>;
  effectiveDefault: { modelId: string; displayName: string; source: "server" | "tenant" } | null;
  defaultUnavailable: boolean;
  rememberedModel: { modelId: string; displayName: string; selectable: boolean } | null;
  rememberedUnavailable: boolean;
};

export async function getAiModels(
  session: CloudSession,
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<AiModelsResponse> {
  return requestJson(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/ai/models`,
    {
      token: session.token,
      baseUrl,
      fetchImpl,
    },
  );
}
export async function listSuggestions(
  session: CloudSession,
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<{ suggestions: SuggestionRecord[] }> {
  return requestJson(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/suggestions`,
    {
      token: session.token,
      baseUrl,
      fetchImpl,
    },
  );
}

export async function generateSuggestion(
  session: CloudSession,
  input: {
    target: SuggestionTarget;
    /** `ProviderChoice` on legacy tenants; the server-named provider in A1 mode. */
    provider: string;
    /** A1: present only when a model is pinned; omitted for the tenant default. */
    model?: string;
    tone?: string;
    language?: string;
    /** W1-S10-F04: the editor's current, possibly unsaved, name and category. */
    draft?: { name: string; category: string };
  },
  baseUrl = "",
  fetchImpl?: typeof fetch,
  signal?: AbortSignal,
): Promise<{ suggestion: SuggestionRecord }> {
  return requestJson(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/suggestions/generate`,
    {
      method: "POST",
      token: session.token,
      idempotent: true,
      body: input,
      baseUrl,
      fetchImpl,
      signal,
    },
  );
}

export async function batchGenerateSuggestions(
  session: CloudSession,
  input: {
    provider: string;
    model?: string;
    fields?: Array<"description" | "seoTitle">;
    maxProducts?: number;
    tone?: string;
    language?: string;
  },
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<{
  createdCount: number;
  skippedCount: number;
  suggestions: SuggestionRecord[];
}> {
  return requestJson(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/suggestions/batch-generate`,
    {
      method: "POST",
      token: session.token,
      body: input,
      baseUrl,
      fetchImpl,
    },
  );
}

export async function actOnSuggestion(
  session: CloudSession,
  suggestionId: string,
  action: "accept" | "reject" | "revoke",
  options: { force?: boolean; baseUrl?: string; fetchImpl?: typeof fetch } = {},
): Promise<{
  suggestion: SuggestionRecord;
  workspace?: ServerWorkspaceWrite;
}> {
  const raw = await requestJson<{
    suggestion: SuggestionRecord;
    workspace?: unknown;
  }>(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/suggestions/${encodeURIComponent(suggestionId)}/${action}`,
    {
      method: "POST",
      token: session.token,
      body: options.force ? { force: true } : {},
      baseUrl: options.baseUrl,
      fetchImpl: options.fetchImpl,
    },
  );
  return withValidatedWorkspace(raw, session.tenant.id, false) as {
    suggestion: SuggestionRecord;
    workspace?: ServerWorkspaceWrite;
  };
}

export async function listAuditLogs(
  session: CloudSession,
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<{ logs: AuditLogEntry[] }> {
  return requestJson(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/audit-logs`,
    {
      token: session.token,
      baseUrl,
      fetchImpl,
    },
  );
}

export async function upsertMember(
  session: CloudSession,
  input: {
    email: string;
    displayName?: string;
    password?: string;
    role: Role;
  },
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<{
  member: { userId: string; email: string; displayName: string; role: Role };
}> {
  return requestJson(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/memberships`,
    {
      method: "POST",
      token: session.token,
      body: input,
      baseUrl,
      fetchImpl,
    },
  );
}

// ===== P1-A Shopify 连接器客户端 =====

export async function fetchShopifyState(
  session: CloudSession,
  baseUrl = "",
): Promise<{
  connection: ShopifyConnectionView | null;
  mappings: ShopifyProductMapping[];
  webhookJobs: ShopifyWebhookJob[];
}> {
  return requestJson(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/shopify/connection`,
    { token: session.token, baseUrl },
  );
}

export async function saveShopifyConnectionApi(
  session: CloudSession,
  input: {
    shopDomain: string;
    accessToken?: string;
    webhookSecret?: string;
    sandboxMode: boolean;
  },
  baseUrl = "",
): Promise<{ connection: ShopifyConnectionView }> {
  return requestJson(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/shopify/connection`,
    {
      method: "PUT",
      token: session.token,
      body: input,
      baseUrl,
    },
  );
}

export async function startShopifyOAuthApi(
  session: CloudSession,
  shopDomain: string,
  baseUrl = "",
): Promise<{
  authorizeUrl: string;
  state: string;
  scopes: string[];
  configuredClientId: boolean;
}> {
  return requestJson(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/shopify/oauth/start`,
    {
      method: "POST",
      token: session.token,
      body: { shopDomain },
      baseUrl,
    },
  );
}

export async function pullShopifyCatalogApi(
  session: CloudSession,
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<{
  importedCount: number;
  updatedCount: number;
  conflictCount: number;
  mappings: ShopifyProductMapping[];
  workspace: ServerWorkspaceWrite;
}> {
  const raw = await requestJson<{
    importedCount: number;
    updatedCount: number;
    conflictCount: number;
    mappings: ShopifyProductMapping[];
    workspace: unknown;
  }>(`/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/shopify/pull`, {
    method: "POST",
    token: session.token,
    baseUrl,
    fetchImpl,
  });
  return {
    ...raw,
    workspace: parseServerWorkspaceWrite(raw.workspace, session.tenant.id),
  };
}

export async function pushShopifyCatalogApi(
  session: CloudSession,
  productIds?: string[],
  baseUrl = "",
): Promise<{
  pushedCount: number;
  skippedNotReadyCount: number;
  mappings: ShopifyProductMapping[];
}> {
  return requestJson(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/shopify/push`,
    {
      method: "POST",
      token: session.token,
      body: productIds ? { productIds } : {},
      baseUrl,
    },
  );
}

export async function simulateShopifyRemoteEditApi(
  session: CloudSession,
  input: { sku: string; priceCents?: number; stock?: number; title?: string },
  baseUrl = "",
): Promise<{ remoteProduct: unknown }> {
  return requestJson(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/shopify/sandbox/simulate-remote-edit`,
    { method: "POST", token: session.token, body: input, baseUrl },
  );
}

export async function resolveShopifyConflictApi(
  session: CloudSession,
  localProductId: string,
  strategy: "keep_local" | "accept_remote",
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<{
  mappings: ShopifyProductMapping[];
  workspace: ServerWorkspaceWrite;
}> {
  const raw = await requestJson<{
    mappings: ShopifyProductMapping[];
    workspace: unknown;
  }>(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/shopify/conflicts/${encodeURIComponent(localProductId)}/resolve`,
    {
      method: "POST",
      token: session.token,
      body: { strategy },
      baseUrl,
      fetchImpl,
    },
  );
  return {
    ...raw,
    workspace: parseServerWorkspaceWrite(raw.workspace, session.tenant.id),
  };
}

export async function retryShopifyWebhookJobApi(
  session: CloudSession,
  jobId: string,
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<{
  job: ShopifyWebhookJob;
  workspace: ServerWorkspaceWrite;
}> {
  const raw = await requestJson<{ job: ShopifyWebhookJob; workspace: unknown }>(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/shopify/webhooks/${encodeURIComponent(jobId)}/retry`,
    { method: "POST", token: session.token, baseUrl, fetchImpl },
  );
  return {
    ...raw,
    workspace: parseServerWorkspaceWrite(raw.workspace, session.tenant.id),
  };
}

// ===== P1-B 服务端后台调度客户端 =====

export async function fetchSchedulerConfigApi(
  session: CloudSession,
  baseUrl = "",
): Promise<{ config: SchedulerConfig }> {
  return requestJson(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/scheduler`,
    { token: session.token, baseUrl },
  );
}

export async function saveSchedulerConfigApi(
  session: CloudSession,
  config: Omit<SchedulerConfig, "lastRunAt" | "lastRunSummary">,
  baseUrl = "",
): Promise<{ config: SchedulerConfig }> {
  return requestJson(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/scheduler`,
    { method: "PUT", token: session.token, body: config, baseUrl },
  );
}

export async function triggerServerAutomationNowApi(
  session: CloudSession,
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<{
  config: SchedulerConfig;
  summary: string;
  createdTasks: number;
  autoResolvedTasks: number;
  workspace: ServerWorkspaceWrite;
}> {
  const raw = await requestJson<{
    config: SchedulerConfig;
    summary: string;
    createdTasks: number;
    autoResolvedTasks: number;
    workspace: unknown;
  }>(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/scheduler/run-now`,
    { method: "POST", token: session.token, baseUrl, fetchImpl },
  );
  return {
    ...raw,
    workspace: parseServerWorkspaceWrite(raw.workspace, session.tenant.id),
  };
}

export function formatUsdFromMicros(micros: number): string {
  return `$${(micros / 1_000_000).toFixed(4)}`;
}

// ===== M2-S6b: per-site cloud sync (S3 grants, S4/S5a sites, S5b A1 L158) =====
// Routes, query keys and closed bodies mirror server/src/app.ts and
// server/src/contracts.ts at f60e191d. Local refusals carry statusCode 0 and
// are thrown before any HTTP call.

/** A1 L63: one per-site grant as listed by `GET /auth/me` (`siteRoles`). */
export type SiteRoleGrant = {
  siteId: string;
  role?: Role;
  permissions: string[];
};

export type AuthMeResponse = {
  user: CloudUser;
  tenant: TenantInfo;
  role: Role;
  permissions: string[];
  /** Additive in M2; absent on older servers. */
  siteRoles?: SiteRoleGrant[];
};

export type SiteRequestOptions = {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
};

export type SiteTemplate = SiteDraft["template"];

export type SiteListQuery = {
  limit?: number;
  cursor?: string;
  listingState?: string;
  lifecycleStatus?: string;
  q?: string;
};

/** Closed body of `POST /sites` (`createSiteSchema`). */
export type CreateSiteInput = {
  name: string;
  slug?: string;
  template?: SiteTemplate;
  sourceSiteId?: string;
};

/** Closed body of `PATCH /sites/:siteId` (`patchSiteSchema`). */
export type PatchSiteInput = {
  name?: string;
  slug?: string;
  draft?: SiteDraft;
  productFlags?: SiteProductFlag[];
  expectedRevision: number;
};

/** Pending local edits for one site, without the revision they were based on. */
export type SiteEdits = Omit<PatchSiteInput, "expectedRevision">;

export type CloudSiteRecord = { id: string; name: string; slug: string } & Record<
  string,
  unknown
>;

export type SiteDetailResponse = {
  site: CloudSiteRecord;
  draft: SiteDraft;
  blockers: string[];
  canRelist: boolean;
  siteRevision: number;
  effectiveProductIds: string[];
  capabilities: unknown;
  releases: unknown[];
  restoreBackup?: unknown;
  productFlags: SiteProductFlag[];
  traceId?: string;
};

export type SiteListResponse = {
  sites: CloudSiteRecord[];
  nextCursor?: string | null;
  traceId?: string;
} & Record<string, unknown>;

export type SiteWriteResponse = Partial<SiteDetailResponse> & Record<string, unknown>;

export type SiteReleaseActionResponse = {
  siteRevision: number;
  release: { id: string; version: number; createdAt?: string } & Record<string, unknown>;
  traceId?: string;
} & Record<string, unknown>;

export type SiteGrantResponse = Record<string, unknown>;

export type SiteCommand = "archive" | "restore" | "delist" | "relist";

const tenantBase = (session: CloudSession) =>
  `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}`;

const sitePath = (session: CloudSession, siteId: string, suffix = "") =>
  `${tenantBase(session)}/sites/${encodeURIComponent(siteId)}${suffix}`;

function transport(options: SiteRequestOptions) {
  return {
    baseUrl: options.baseUrl,
    fetchImpl: options.fetchImpl,
    signal: options.signal,
  };
}

function localRefusal(code: string, message: string): CloudApiError {
  return new CloudApiError({ statusCode: 0, code, message, retryable: false });
}

export function isPositiveRevision(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

function requireRevision(value: unknown): number {
  if (!isPositiveRevision(value)) {
    throw localRefusal("INVALID_REVISION", "expectedRevision 必须是正整数");
  }
  return value;
}

function requireId(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw localRefusal("INVALID_ID", `${label} 不能为空`);
  }
  return value;
}

function pickKeys(source: object, keys: readonly string[]): Record<string, unknown> {
  const record = source as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    if (record[key] !== undefined) out[key] = record[key];
  }
  return out;
}

const SERVER_SITE_DRAFT_KEYS = [
  "brand",
  "template",
  "kicker",
  "headline",
  "description",
  "cta",
  "generated",
  "productIds",
  "radiusStyle",
  "density",
  "trustBadges",
  "brandStory",
  "faqItems",
  "shippingPolicy",
  "externalStoreUrl",
] as const;

/** Copies only the server `siteSchema` keys (strict on PATCH); FAQ items close to `{ q, a }`. */
export function toServerSiteDraft(draft: SiteDraft): SiteDraft {
  const out = pickKeys(draft, SERVER_SITE_DRAFT_KEYS);
  const faq = (draft as unknown as { faqItems?: Array<{ q: string; a: string }> }).faqItems;
  if (Array.isArray(faq)) out.faqItems = faq.map(({ q, a }) => ({ q, a }));
  return out as unknown as SiteDraft;
}

function closeProductFlags(flags: readonly SiteProductFlag[]): SiteProductFlag[] {
  return flags.map(({ productId, publicationState, featured }) => ({
    productId,
    publicationState,
    featured,
  }));
}

/** `GET /auth/me`; `siteRoles` is optional so older servers still type-check. */
export async function fetchAuthMe(
  session: CloudSession,
  options: SiteRequestOptions = {},
): Promise<AuthMeResponse> {
  return requestJson("/api/v1/auth/me", { token: session.token, ...transport(options) });
}

/** S4 `GET /sites` with `limit`, `cursor`, `listingState`, `lifecycleStatus`, `q`. */
export async function listSitesOnServer(
  session: CloudSession,
  query: SiteListQuery = {},
  options: SiteRequestOptions = {},
): Promise<SiteListResponse> {
  const params = new URLSearchParams();
  for (const key of ["limit", "cursor", "listingState", "lifecycleStatus", "q"] as const) {
    const value = query[key];
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const search = params.toString();
  return requestJson(`${tenantBase(session)}/sites${search ? `?${search}` : ""}`, {
    token: session.token,
    ...transport(options),
  });
}

/** S4 `POST /sites`: the non-empty `Idempotency-Key` is mandatory and caller-owned. */
export async function createSiteOnServer(
  session: CloudSession,
  input: CreateSiteInput,
  idempotencyKey: string,
  options: SiteRequestOptions = {},
): Promise<SiteWriteResponse> {
  if (typeof idempotencyKey !== "string" || idempotencyKey.trim() === "") {
    throw localRefusal("MISSING_IDEMPOTENCY_KEY", "创建站点必须提供 Idempotency-Key");
  }
  return requestJson(`${tenantBase(session)}/sites`, {
    method: "POST",
    token: session.token,
    idempotencyKey,
    body: pickKeys(input, ["name", "slug", "template", "sourceSiteId"]),
    ...transport(options),
  });
}

function isRetryableCreateFailure(error: unknown): boolean {
  if (!(error instanceof CloudApiError)) return false;
  if (error.code === "IDEMPOTENCY_KEY_CONFLICT") return false;
  return error.retryable === true || (error.statusCode >= 500 && error.retryable !== false);
}

/**
 * S4 keyed retry: every attempt resends the exact same `Idempotency-Key`, so the
 * server returns the original site once; 4xx such as 409
 * IDEMPOTENCY_KEY_CONFLICT, 422 SLUG_DUPLICATE / SITE_LIMIT_EXCEEDED and 404
 * SITE_NOT_FOUND surface at once.
 */
export async function createSiteWithRetry(
  session: CloudSession,
  input: CreateSiteInput,
  options: SiteRequestOptions & { idempotencyKey?: string; maxAttempts?: number } = {},
): Promise<{ result: SiteWriteResponse; idempotencyKey: string; attempts: number }> {
  const idempotencyKey = options.idempotencyKey ?? makeIdempotencyKey();
  const maxAttempts = Math.max(1, Math.floor(options.maxAttempts ?? 3));
  for (let attempts = 1; ; attempts += 1) {
    try {
      const result = await createSiteOnServer(session, input, idempotencyKey, options);
      return { result, idempotencyKey, attempts };
    } catch (error) {
      if (attempts >= maxAttempts || options.signal?.aborted || !isRetryableCreateFailure(error)) {
        throw error;
      }
    }
  }
}

/** S4 `GET /sites/:siteId` (site, draft, blockers, canRelist, siteRevision, ...). */
export async function fetchSiteDetail(
  session: CloudSession,
  siteId: string,
  options: SiteRequestOptions = {},
): Promise<SiteDetailResponse> {
  requireId(siteId, "siteId");
  return requestJson(sitePath(session, siteId), { token: session.token, ...transport(options) });
}

/** S5a `PATCH /sites/:siteId` with a closed body; 409/422 surface as CloudApiError. */
export async function patchSiteOnServer(
  session: CloudSession,
  siteId: string,
  input: PatchSiteInput,
  options: SiteRequestOptions = {},
): Promise<SiteWriteResponse> {
  requireId(siteId, "siteId");
  const expectedRevision = requireRevision(input.expectedRevision);
  const body = pickKeys(input, ["name", "slug"]);
  if (input.draft !== undefined) body.draft = toServerSiteDraft(input.draft);
  if (input.productFlags !== undefined) body.productFlags = closeProductFlags(input.productFlags);
  body.expectedRevision = expectedRevision;
  return requestJson(sitePath(session, siteId), {
    method: "PATCH",
    token: session.token,
    body,
    ...transport(options),
  });
}

/** S5a lifecycle commands; relist requires `confirm: true` (Q7=A). */
export async function runSiteCommandOnServer(
  session: CloudSession,
  siteId: string,
  command: SiteCommand,
  expectedRevision: number,
  options: SiteRequestOptions & { confirm?: boolean } = {},
): Promise<SiteWriteResponse> {
  requireId(siteId, "siteId");
  const revision = requireRevision(expectedRevision);
  if (command === "relist" && options.confirm !== true) {
    throw localRefusal("RELIST_CONFIRMATION_REQUIRED", "重新上架需要明确确认（confirm: true）");
  }
  const body =
    command === "relist"
      ? { expectedRevision: revision, confirm: true }
      : { expectedRevision: revision };
  return requestJson(sitePath(session, siteId, `/${command}`), {
    method: "POST",
    token: session.token,
    body,
    ...transport(options),
  });
}

export function archiveSiteOnServer(
  session: CloudSession,
  siteId: string,
  expectedRevision: number,
  options: SiteRequestOptions = {},
): Promise<SiteWriteResponse> {
  return runSiteCommandOnServer(session, siteId, "archive", expectedRevision, options);
}

export function restoreSiteOnServer(
  session: CloudSession,
  siteId: string,
  expectedRevision: number,
  options: SiteRequestOptions = {},
): Promise<SiteWriteResponse> {
  return runSiteCommandOnServer(session, siteId, "restore", expectedRevision, options);
}

export function delistSiteOnServer(
  session: CloudSession,
  siteId: string,
  expectedRevision: number,
  options: SiteRequestOptions = {},
): Promise<SiteWriteResponse> {
  return runSiteCommandOnServer(session, siteId, "delist", expectedRevision, options);
}

export function relistSiteOnServer(
  session: CloudSession,
  siteId: string,
  expectedRevision: number,
  options: SiteRequestOptions & { confirm: true },
): Promise<SiteWriteResponse> {
  return runSiteCommandOnServer(session, siteId, "relist", expectedRevision, options);
}

export async function fetchListingSourceOnServer(
  session: CloudSession,
  options: SiteRequestOptions = {},
): Promise<Record<string, unknown>> {
  return requestJson(`${tenantBase(session)}/sites/listing-source`, {
    token: session.token,
    ...transport(options),
  });
}

/** `PUT /sites/listing-source` with the closed `listingSourceSchema` body. */
export async function putListingSourceOnServer(
  session: CloudSession,
  source: ListingSource,
  options: SiteRequestOptions = {},
): Promise<Record<string, unknown>> {
  const body = {
    schemaVersion: 1 as const,
    revision: requireRevision(source.revision),
    sites: source.sites.map(({ siteId, allowListing }) => ({ siteId, allowListing })),
  };
  return requestJson(`${tenantBase(session)}/sites/listing-source`, {
    method: "PUT",
    token: session.token,
    body,
    ...transport(options),
  });
}

/** Q4=A `GET /sites/manifest[?download=1]`: the exact bytes plus the parsed manifest. */
export async function fetchSiteManifestOnServer(
  session: CloudSession,
  options: SiteRequestOptions & { download?: boolean } = {},
): Promise<{ bytes: string; manifest: unknown }> {
  const raw = await requestJson<{ text: string; data: unknown }>(
    `${tenantBase(session)}/sites/manifest${options.download ? "?download=1" : ""}`,
    { token: session.token, readText: true, ...transport(options) },
  );
  return { bytes: raw.text, manifest: raw.data };
}

const grantPath = (session: CloudSession, siteId: string, memberId?: string) =>
  sitePath(
    session,
    siteId,
    memberId === undefined ? "/members" : `/members/${encodeURIComponent(memberId)}/role`,
  );

export async function listSiteMembersOnServer(
  session: CloudSession,
  siteId: string,
  options: SiteRequestOptions = {},
): Promise<SiteGrantResponse> {
  requireId(siteId, "siteId");
  return requestJson(grantPath(session, siteId), { token: session.token, ...transport(options) });
}

export async function getSiteMemberRoleOnServer(
  session: CloudSession,
  siteId: string,
  memberId: string,
  options: SiteRequestOptions = {},
): Promise<SiteGrantResponse> {
  requireId(siteId, "siteId");
  requireId(memberId, "memberId");
  return requestJson(grantPath(session, siteId, memberId), {
    token: session.token,
    ...transport(options),
  });
}

export async function putSiteMemberRoleOnServer(
  session: CloudSession,
  siteId: string,
  memberId: string,
  role: Role,
  expectedRevision: number,
  options: SiteRequestOptions = {},
): Promise<SiteGrantResponse> {
  requireId(siteId, "siteId");
  requireId(memberId, "memberId");
  return requestJson(grantPath(session, siteId, memberId), {
    method: "PUT",
    token: session.token,
    body: { role, expectedRevision: requireRevision(expectedRevision) },
    ...transport(options),
  });
}

/** A1 L63: the revision travels as a strong `If-Match: "<rev>"` header. */
export async function deleteSiteMemberRoleOnServer(
  session: CloudSession,
  siteId: string,
  memberId: string,
  expectedRevision: number,
  options: SiteRequestOptions = {},
): Promise<SiteGrantResponse> {
  requireId(siteId, "siteId");
  requireId(memberId, "memberId");
  return requestJson(grantPath(session, siteId, memberId), {
    method: "DELETE",
    token: session.token,
    ifMatchRevision: requireRevision(expectedRevision),
    ...transport(options),
  });
}

/** S5b (A1 L158): save a release; body revision and `If-Match` carry the same value. */
export async function createSiteReleaseOnServer(
  session: CloudSession,
  siteId: string,
  expectedRevision: number,
  options: SiteRequestOptions = {},
): Promise<SiteReleaseActionResponse> {
  requireId(siteId, "siteId");
  const revision = requireRevision(expectedRevision);
  return requestJson(sitePath(session, siteId, "/releases"), {
    method: "POST",
    token: session.token,
    body: { expectedRevision: revision },
    ifMatchRevision: revision,
    ...transport(options),
  });
}

/** S5b (A1 L158): restore a saved release under the common revision check. */
export async function restoreSiteReleaseOnServer(
  session: CloudSession,
  siteId: string,
  releaseId: string,
  expectedRevision: number,
  options: SiteRequestOptions = {},
): Promise<SiteReleaseActionResponse> {
  requireId(siteId, "siteId");
  requireId(releaseId, "releaseId");
  const revision = requireRevision(expectedRevision);
  return requestJson(
    sitePath(session, siteId, `/releases/${encodeURIComponent(releaseId)}/restore`),
    {
      method: "POST",
      token: session.token,
      body: { expectedRevision: revision },
      ifMatchRevision: revision,
      ...transport(options),
    },
  );
}

/** S5b: the site an AI target addresses; an omitted `siteId` means "site-default". */
export function suggestionTargetSiteId(target: SuggestionTarget): string | undefined {
  return target.kind === "site" ? resolveSiteId(target.siteId) : undefined;
}

export const READINESS_SITE_KEY_PREFIX = "readiness:site:";

export function readinessKeyForSite(siteId?: string): string {
  return `${READINESS_SITE_KEY_PREFIX}${resolveSiteId(siteId)}`;
}

/** S5b: "readiness" and "readiness:site" alias "readiness:site:site-default". */
export function normalizeReadinessKey(
  key: string,
): { dedupeKey: string; linkedSiteId: string } | null {
  if (key === "readiness" || key === "readiness:site") {
    return { dedupeKey: readinessKeyForSite(DEFAULT_SITE_ID), linkedSiteId: DEFAULT_SITE_ID };
  }
  if (key.startsWith(READINESS_SITE_KEY_PREFIX)) {
    const siteId = key.slice(READINESS_SITE_KEY_PREFIX.length);
    if (siteId !== "") return { dedupeKey: key, linkedSiteId: siteId };
  }
  return null;
}

/** M2 row 8 / A1 L93: the explicit destination and revision a person confirmed. */
export type LocalSiteUploadConfirmation = {
  destinationSiteId: string;
  expectedRevision: number;
  confirmed: true;
  localSiteId?: string;
};

function assertUploadConfirmation(
  confirmation: LocalSiteUploadConfirmation | null | undefined,
): LocalSiteUploadConfirmation {
  const c = (confirmation ?? {}) as Partial<Record<keyof LocalSiteUploadConfirmation, unknown>>;
  if (c.confirmed !== true) {
    throw localRefusal("UPLOAD_NOT_CONFIRMED", "上传到云端前需要明确确认目标站点与版本");
  }
  if (typeof c.destinationSiteId !== "string" || c.destinationSiteId.trim() === "") {
    throw localRefusal("UPLOAD_DESTINATION_REQUIRED", "必须明确选择云端目标站点");
  }
  if (!isPositiveRevision(c.expectedRevision)) {
    throw localRefusal("INVALID_REVISION", "必须确认目标站点当前的版本号");
  }
  if (
    c.localSiteId !== undefined &&
    (typeof c.localSiteId !== "string" || c.localSiteId.trim() === "")
  ) {
    throw localRefusal("INVALID_ID", "本地站点 ID 不能为空");
  }
  return confirmation as LocalSiteUploadConfirmation;
}

/**
 * The PATCH body of a confirmed upload: only the selected local site's draft,
 * its pruned productFlags and the confirmed revision. listingSource, site
 * metadata, grants, listing decisions and sibling sites never leave the device.
 */
export function buildLocalSiteUpload(
  state: StudioState,
  confirmation: LocalSiteUploadConfirmation,
): PatchSiteInput {
  const confirmed = assertUploadConfirmation(confirmation);
  const localId = resolveSiteId(confirmed.localSiteId);
  const local = findSite(state, localId);
  if (!local) throw localRefusal("SITE_NOT_FOUND", `本地站点 "${localId}" 不存在`);
  const upload: PatchSiteInput = {
    draft: toServerSiteDraft(local.draft),
    expectedRevision: confirmed.expectedRevision,
  };
  const flags = pruneProductFlags(
    findSiteMetadata(state, localId)?.productFlags,
    local.draft.productIds,
    state.products.map((p) => p.id),
  );
  if (flags.length > 0) upload.productFlags = closeProductFlags(flags);
  return upload;
}

/** Explicit local-to-cloud upload; refuses before any HTTP call unless confirmed. */
export async function uploadLocalSiteToCloud(
  session: CloudSession,
  state: StudioState,
  confirmation: LocalSiteUploadConfirmation,
  options: SiteRequestOptions = {},
): Promise<SiteWriteResponse> {
  const upload = buildLocalSiteUpload(state, confirmation);
  return patchSiteOnServer(session, confirmation.destinationSiteId, upload, options);
}

export function isVersionConflict(error: unknown): error is CloudApiError {
  return (
    error instanceof CloudApiError &&
    error.statusCode === 409 &&
    error.code === "VERSION_CONFLICT"
  );
}

export type SitePatchOutcome =
  | { status: "saved"; result: SiteWriteResponse }
  | {
      status: "reapplied";
      result: SiteWriteResponse;
      retainedEdits: SiteEdits;
      reloaded: SiteDetailResponse;
    }
  | {
      status: "conflict";
      retainedEdits: SiteEdits;
      reloaded: SiteDetailResponse;
      error: CloudApiError;
    };

function cloneEdits(edits: SiteEdits): SiteEdits {
  return JSON.parse(JSON.stringify(edits)) as SiteEdits;
}

/**
 * 409 VERSION_CONFLICT reload-then-reapply: the pending edits are retained
 * (never discarded), the site is reloaded for its fresh siteRevision, and the
 * retained edits are reapplied on it when `reapply` allows; otherwise the
 * retained edits and the reloaded detail go back to the caller to confirm.
 */
export async function patchSiteWithConflictRetention(
  session: CloudSession,
  siteId: string,
  edits: SiteEdits,
  expectedRevision: number,
  options: SiteRequestOptions & {
    reapply?: boolean | ((reloaded: SiteDetailResponse, retainedEdits: SiteEdits) => boolean);
  } = {},
): Promise<SitePatchOutcome> {
  const retainedEdits = cloneEdits(edits);
  try {
    const result = await patchSiteOnServer(
      session,
      siteId,
      { ...cloneEdits(retainedEdits), expectedRevision },
      options,
    );
    return { status: "saved", result };
  } catch (error) {
    if (!isVersionConflict(error)) throw error;
    const reloaded = await fetchSiteDetail(session, siteId, options);
    const reapply =
      typeof options.reapply === "function"
        ? options.reapply(reloaded, cloneEdits(retainedEdits))
        : options.reapply === true;
    if (!reapply) return { status: "conflict", retainedEdits, reloaded, error };
    try {
      const result = await patchSiteOnServer(
        session,
        siteId,
        { ...cloneEdits(retainedEdits), expectedRevision: reloaded.siteRevision },
        options,
      );
      return { status: "reapplied", result, retainedEdits, reloaded };
    } catch (again) {
      if (!isVersionConflict(again)) throw again;
      return { status: "conflict", retainedEdits, reloaded, error: again };
    }
  }
}

export function canReadSpendAlerts(session: CloudSession) {
  return (session.role === "owner" || session.role === "admin") && session.permissions.includes("tenant:manage");
}

const spendAlertItem = z.strictObject({
  localDay: z.iso.date(),
  threshold: z.union([z.literal(80), z.literal(100)]),
  totalUsdMicros: z.number().nonnegative(),
});
const spendAckSchema = z.discriminatedUnion("claimed", [
  z.strictObject({ claimed: z.literal(true), alert: spendAlertItem }),
  z.strictObject({ claimed: z.literal(false), alert: z.null() }),
]);

const spendAlertsSchema = z.strictObject({
  enabled: z.boolean(),
  ceilingMicros: z.int().positive().nullable(),
  timezone: z.string().refine(value => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }).nullable(),
  localDay: z.iso.date().nullable(),
  alerts: z.array(spendAlertItem).max(2),
}).refine(({ alerts, localDay }) => alerts.every((row, i) =>
  row.localDay === localDay && (!i || alerts[i - 1].threshold !== row.threshold)));

export interface CustomPolicy { enabled: boolean; timezone: string | null; ceilingMicros: number | null }
interface CustomAuditRecord {
  audit_ref: string; config_ref: string; endpoint_origin: string | null;
  requested_id: string | null; returned_id: string | null; identity_status: string | null; failed_check?: string;
}

export function configTarget(config: StoredCustomConfig): ConfigTarget {
  if (!config.revision) throw { code: "CONFIG_UNAVAILABLE" };
  return { configRef: config.id, revision: config.revision };
}

export function customSettingsClient(session: CloudSession, signal: AbortSignal, fetchImpl?: typeof fetch) {
  const root = "/api/v1/tenants/" + encodeURIComponent(session.tenant.id) + "/ai/custom-";
  const manage = session.permissions.includes("tenant:manage");
  const generate = session.permissions.includes("ai:generate");
  async function request<T>(path: string, method = "GET", body?: unknown) {
    signal.throwIfAborted();
    const allowed = path === "policy" ? manage || (method === "GET" && generate)
      : path === "alerts" || path === "alerts/ack" ? canReadSpendAlerts(session)
      : path === "audit" ? manage : generate;
    if (!allowed) throw new CloudApiError({ code: "PERMISSION_DENIED", statusCode: 403, message: connectionCopy.denied });
    const alertRequest = path === "alerts" || path === "alerts/ack";
    return requestJson<T>(root + path, { token: session.token, method, body, fetchImpl,
      signal: path === "alerts/ack" ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : signal,
      require200: alertRequest });
  }
  function path({ configRef, revision }: ConfigTarget) {
    if (!/^[a-f0-9]{32}$/.test(configRef) || !Number.isSafeInteger(revision) || revision < 1) {
      throw { code: "CONFIG_UNAVAILABLE" };
    }
    return "configs/" + configRef + "/" + revision;
  }
  async function read(target: ConfigTarget, discovered = false) {
    return projectMaskedCustomConfig(await request<MaskedConfig>(path(target)), target, discovered);
  }
  async function list(enabled: boolean) {
    if (!enabled || !generate) return [];
    const { rows } = await request<{ rows: { config_ref: string; name: string; revision: number }[] }>("configs");
    return Promise.all(rows.map(row => read({ configRef: row.config_ref, revision: row.revision })));
  }
  async function save(input: Extract<DraftValidation, { ok: true }>, old?: StoredCustomConfig, reconnect = false) {
    const { config: next, apiKey } = input;
    const { configName, protocol, baseUrl, supportsReasoningEffort, reasoningEffort, defaultModelId } = next;
    const changed = !!old && (protocol !== old.protocol || baseUrl !== old.baseUrl);
    const keyless = next.credential === "keyless";
    if (changed && !keyless && !apiKey) throw { code: "CREDENTIAL_REENTRY_REQUIRED" };
    const replacing = !!apiKey || (keyless && (changed || old?.credential === "configured"));
    const discover = !isHeldCustomHost(baseUrl) && (!old || changed || replacing || reconnect);
    const retiring = !old || changed || replacing || configName !== old.configName ||
      defaultModelId !== old.defaultModelId || supportsReasoningEffort !== old.supportsReasoningEffort ||
      reasoningEffort !== old.reasoningEffort;
    // B4 accepts an omitted default, but cannot clear a previously stored one.
    if (old?.defaultModelId && !defaultModelId) throw { code: "VALIDATION_FAILED" };
    const presetsChanged = JSON.stringify(old?.presetModels) !== JSON.stringify(next.presetModels);
    let anyWriteCommitted = false;
    let target = old && configTarget(old);
    if (!target || retiring || reconnect || presetsChanged) {
      const body = {
        configName, protocol, baseUrl, supportsReasoningEffort, reasoningEffort,
        defaultModelId: defaultModelId ?? undefined, presetModels: changed ? [] : next.presetModels,
        apiKey: replacing ? apiKey : undefined, reconnect: reconnect || undefined,
      };
      target = await request<ConfigTarget>(target ? path(target) : "configs", target ? "PATCH" : "POST", body);
      anyWriteCommitted = true;
    }
    const previous = changed ? [] : old?.prices ?? [];
    const prices = [...next.prices];
    for (const row of previous) {
      if (!prices.some(p => p.model === row.model)) {
        prices.push({ model: row.model, inputUsdPerMillion: null, outputUsdPerMillion: null });
      }
    }
    let stage: "price_patch" | "readback" = "price_patch";
    let config: StoredCustomConfig;
    try {
      for (const price of prices) {
        if (previous.some(p => p.model === price.model && p.inputUsdPerMillion === price.inputUsdPerMillion &&
          p.outputUsdPerMillion === price.outputUsdPerMillion)) continue;
        await request(path(target), "PATCH", { price });
        anyWriteCommitted = true;
      }
      stage = "readback";
      config = await read(target, discover);
    } catch (cause) {
      if (!anyWriteCommitted || signal.aborted || (cause as { name?: string })?.name === "AbortError") throw cause;
      throw { code: "POST_COMMIT_SYNC_FAILED", stage, committedTarget: target, cause };
    }
    const c = connectionCopy;
    const message = config.inactive ? c.held : discover ? c.saved
      : old?.revision === config.revision ? CUSTOM_ENDPOINT_COPY.saveStatus.localSaved : "";
    return { config, message, summary: discover ? (changed ? c.replaced : c.merged) : "" };
  }
  return {
    list, save,
    alerts: async () => spendAlertsSchema.parse(await request("alerts")),
    async ackAlert(localDay: string, threshold: 80 | 100) {
      const result = spendAckSchema.parse(await request("alerts/ack", "POST", { localDay, threshold }));
      if (result.claimed && (result.alert.localDay !== localDay || result.alert.threshold !== threshold)) {
        throw new Error("Mismatched spend alert");
      }
      return result;
    },
    policy: () => request<CustomPolicy>("policy"),
    updatePolicy: (value: CustomPolicy) => request<CustomPolicy>("policy", "PUT", value),
    audit: async () => (await request<{ rows: CustomAuditRecord[] }>("audit")).rows,
    revoke: (config: StoredCustomConfig) => request(path(configTarget(config)), "DELETE"),
    async consent(config: StoredCustomConfig, category: DataCategory) {
      const result = await request<{ consentCategories: string[] }>(path(configTarget(config)) + "/consent", "POST", { category });
      return result.consentCategories.filter(c => c === "products" || c === "site");
    },
    async last(config: StoredCustomConfig) {
      const status = await request<TestStatus | null>(path(configTarget(config)) + "/test");
      return restoreTestDisplay(status, config.defaultModelId ?? "");
    },
    async test(config: StoredCustomConfig, model: string, confirmed: boolean) {
      const checked = validateModelId(model, config.protocol);
      if (confirmed !== true || config.inactive || isHeldCustomHost(config.baseUrl) || !checked.ok) return null;
      const raw = await request(path(configTarget(config)) + "/test", "POST", { confirmed: true, model: checked.value });
      return testDisplay(raw, checked.value);
    },
  };
}

export async function generateCustomSuggestion(
  session: CloudSession,
  input: Omit<Parameters<typeof generateSuggestion>[1], "provider" | "model">,
  selection: ConfigTarget & { model?: string; reasoningEffort?: import("./customEndpoint").ReasoningEffort },
  signal: AbortSignal,
  fetchImpl?: typeof fetch,
): Promise<{ suggestion: SuggestionRecord; custom: import("./modelSelectorCustom").CustomReceipt }> {
  const { target, draft, tone, language } = input;
  const { configRef, revision, model, reasoningEffort } = selection;
  const cleanTarget = target.kind === "product"
    ? { kind: target.kind, field: target.field, productId: target.productId }
    : { kind: target.kind, field: target.field, siteId: target.siteId };
  signal.throwIfAborted();
  return requestJson(`/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/suggestions/generate`, {
    token: session.token, method: "POST", idempotent: true, signal, fetchImpl,
    body: { target: cleanTarget, draft: draft && { name: draft.name, category: draft.category }, tone, language,
      configRef, revision, model, reasoningEffort },
  });
}

const batchReceipt = z.object({
  identityStatus: z.enum(["verified", "unverified_model_identity"]),
  requestedModel: z.string().optional(), returnedModel: z.string().optional(), identityNotice: z.string().optional(),
  usageStatus: z.enum(["returned", "absent", "malformed_usage"]),
  usageReturned: z.boolean().optional(), usageNotice: z.string().optional(),
  inputTokens: z.number().optional(), outputTokens: z.number().optional(),
  spendCalculated: z.boolean(), costUsd: z.number().optional(),
});
const batchItem = z.object({
  id: z.string(), tenantId: z.string(), generatedBy: z.literal("custom"),
  target: z.object({ kind: z.literal("product"), productId: z.string(), field: z.enum(["description", "seoTitle"]) }),
  content: z.string(), rationale: z.string().optional(), createdBy: z.string(), createdAt: z.string(),
  source: z.literal("llm_suggestion"), promptVersion: z.string(), reviewStatus: z.literal("pending"),
  cost: z.object({ inputTokens: z.number(), outputTokens: z.number(), estimatedUsdMicros: z.number() }),
  custom: batchReceipt,
});
const batchResponse = z.object({
  state: z.enum(["completed", "paused", "halted"]),
  createdCount: z.int().nonnegative(), skippedCount: z.int().nonnegative(),
  suggestions: z.array(batchItem).optional(), causes: z.array(z.string()).optional(),
  error: z.object({ code: z.string(), message: z.string(), retryable: z.boolean() }).optional(),
});
export type CustomBatch = z.infer<typeof batchResponse> & { statusCode: number };

export async function batchGenerateCustomSuggestions(
  session: CloudSession,
  input: Omit<Parameters<typeof batchGenerateSuggestions>[1], "provider" | "model">,
  selection: Parameters<typeof generateCustomSuggestion>[2],
  signal: AbortSignal,
  fetchImpl?: typeof fetch,
): Promise<CustomBatch> {
  const { fields, maxProducts, tone, language } = input;
  const { configRef, revision, model, reasoningEffort } = selection;
  signal.throwIfAborted();
  return requestJson<CustomBatch>(`/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/suggestions/batch-generate`, {
    token: session.token, method: "POST", idempotent: true, signal, fetchImpl,
    body: { fields, maxProducts, tone, language, configRef, revision, model, reasoningEffort },
    parseBatch(data, statusCode) {
      const ok = statusCode >= 200 && statusCode < 300;
      if (!ok && !(data && typeof data === "object" && "state" in data)) return;
      const result = batchResponse.parse(data);
      const removed = result.causes?.includes("membership_removed");
      if (ok !== (result.state === "completed") || !ok && !result.error ||
          (removed ? result.suggestions !== undefined || statusCode !== 403 || result.state !== "halted"
            : result.suggestions?.length !== result.createdCount) ||
          result.suggestions?.some(item => item.tenantId !== session.tenant.id) ||
          (result.state === "paused" && !(statusCode === 409 && result.error?.code === "PIN_REVALIDATION_REQUIRED" ||
            statusCode === 403 && result.error?.code === "CUSTOM_CONSENT_REQUIRED"))) {
        throw new Error("Invalid custom batch response");
      }
      return { ...result, statusCode };
    },
  });
}

// M3 hosted transport. The caller owns one intent key across retries.
type HostedOptions = SiteRequestOptions & { fence?: SiteRequestFence };
type DomainVersion = Required<z.input<typeof hosted.versionedDomainSchema>>;

// Shared auth and network errors remain on the standard CloudApiError path.
function validateHostedError(data: unknown) {
  const code = z.object({ error: z.object({ code: hosted.hostingErrorCodeSchema }) }).safeParse(data);
  if (!code.success) return;
  // The global validation handler also sends a field-level issues array.
  if (code.data.error.code === "VALIDATION_FAILED") {
    const { error } = z.object({ error: hosted.hostingErrorSchema.shape.error.extend({
      issues: z.array(z.strictObject({ path: z.string(), message: z.string() })).optional(),
    }) }).strict().parse(data);
    hosted.hostingErrorSchema.parse({ error: { code: error.code, message: error.message } });
    return;
  }
  hosted.hostingErrorSchema.parse(data);
}

function hostedTransport(session: CloudSession, options: HostedOptions) {
  const fence = options.fence ?? siteRequestFence;
  const ticket = fence.begin();
  async function send<T>(path: string, schema: z.ZodType<T>, mutation?:
    | { key: string; body: object }
    | { previewAccess: true; body: object }
    | { key: string; upload: BinaryUpload }) {
    if (!fence.isCurrent(ticket)) throw new StaleCloudResponseError();
    const result = await runFencedResult(async () => {
      const raw = await requestJson<unknown>(path, {
        token: session.token, ...transport(options),
        validateError: validateHostedError,
        ...(mutation && {
          method: "POST",
          ...("upload" in mutation ? { upload: mutation.upload, expectedStatus: 202 } : { body: mutation.body }),
          ...("previewAccess" in mutation ? { expectedStatus: 201 } : { idempotencyKey: hosted.buildIdempotencyKey(mutation.key) }),
        }),
      });
      return schema.parse(raw);
    }, fence);
    if (result.status === "discarded" || !fence.isCurrent(ticket)) throw new StaleCloudResponseError();
    return result.value;
  }
  return send;
}

const revocationQuery = z.strictObject({
  siteId: z.string().min(1).optional(), cursor: z.string().min(1).optional(),
  limit: hosted.revocationLimitSchema.optional(),
});

export function hostedRevocations(session: CloudSession, options: HostedOptions = {}) {
  const send = hostedTransport(session, options);
  const path = tenantBase(session) + "/hosting/revocations";
  return {
    async list(query: z.output<typeof revocationQuery> = {}) {
      const params = new URLSearchParams();
      // The UUID validator applies after server-side decoding of this opaque cursor.
      for (const [name, value] of Object.entries(revocationQuery.parse(query))) {
        if (value !== undefined) params.set(name, String(value));
      }
      return send(path + (params.size ? "?" + params : ""), hosted.revocationsSchema);
    },
    async revoke(key: string, input: z.input<typeof hosted.hostingRevocationSchema>) {
      return send(path, hosted.hostedRevocationSchema, { key, body: hosted.hostingRevocationSchema.parse(input) });
    },
  };
}

type ReleaseQuery = z.input<typeof hosted.releaseQuerySchema>;
function releasePage(path: string, query: ReleaseQuery) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(hosted.releaseQuerySchema.parse(query))) {
    if (value !== undefined) params.set(name, String(value));
  }
  return path + (params.size ? "?" + params : "");
}

const pathId = z.string().min(1).refine(value => value !== "." && value !== "..");
const hostedId = pathId.transform(encodeURIComponent);

// Create a fresh client when the active account, tenant or site changes.
export function hostedSite(session: CloudSession, siteId: string, options: HostedOptions = {}) {
  const send = hostedTransport(session, options);
  const root = sitePath(session, pathId.parse(siteId), "/hosting");
  const domains = root + "/domains";
  const releases = root + "/releases";
  const domain = (id: string) => domains + "/" + hostedId.parse(id);
  const release = (id: string) => releases + "/" + hostedId.parse(id);
  function version(input: DomainVersion) {
    return hosted.versionedDomainSchema.parse({ ...input, ...hosted.domainPrecondition(input.expectedDomainGeneration) });
  }

  return {
    environments: () => send(root + "/environments", hosted.environmentsSchema),
    domains: () => send(domains, hosted.domainsSchema),
    failureTasks: () => send(root + "/failure-tasks", hosted.failureTasksSchema.refine(
      ({ tasks }) => tasks.every(task => task.siteId === siteId),
    )),
    async job(id: string) {
      return send(root + "/jobs/" + hostedId.parse(id), hosted.hostedJobSchema);
    },
    async register(key: string, input: z.input<typeof hosted.registerDomainSchema>) {
      const body = hosted.registerDomainSchema.parse({
        ...input, ...hosted.environmentPrecondition(input.expectedEnvironmentGeneration),
      });
      return send(domains, hosted.hostedDomainSchema, { key, body });
    },
    async verify(id: string, key: string, input: DomainVersion) {
      return send(domain(id) + "/verify", hosted.jobAcceptedSchema, { key, body: version(input) });
    },
    async promote(id: string, key: string, input: z.input<typeof hosted.promoteDomainSchema>) {
      const body = hosted.promoteDomainSchema.parse({
        ...input, ...hosted.environmentPrecondition(input.expectedEnvironmentGeneration),
        ...hosted.domainPrecondition(input.expectedDomainGeneration),
      });
      return send(domain(id) + "/promote", hosted.hostedDomainSchema, { key, body });
    },
    async retire(id: string, key: string, input: DomainVersion) {
      return send(domain(id) + "/retire", hosted.hostedDomainSchema, { key, body: version(input) });
    },
    async capture(key: string, input: z.input<typeof hosted.captureSchema>) {
      return send(releases, hosted.captureFieldsSchema, { key, body: hosted.captureSchema.parse(input) });
    },
    async detail(id: string) {
      return send(release(id), hosted.releaseDetailSchema);
    },
    async releases(query: ReleaseQuery = {}) {
      return send(releasePage(releases, query), hosted.releasesSchema);
    },
    async diff(id: string, query: ReleaseQuery = {}) {
      return send(releasePage(release(id) + "/diff", query), hosted.releaseDiffSchema);
    },
    async previewAccess(id: string, input: z.input<typeof hosted.previewAccessSchema>) {
      return send(release(id) + "/preview-access", hosted.previewAccessTokenSchema,
        { previewAccess: true, body: hosted.previewAccessSchema.parse(input) });
    },
    async uploadAsset(key: string, metadata: z.input<typeof hosted.assetConsentSchema>,
      payload: BinaryUpload["payload"], contentType: z.input<typeof hosted.assetContentType>) {
      return send(root + "/assets", hosted.jobAcceptedSchema, { key, upload: {
        payload, contentType: hosted.assetContentType.parse(contentType),
        metadata: JSON.stringify(hosted.buildAssetConsent(metadata)).replace(/[^ -~]/g,
          char => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0")),
      } });
    },
    async asset(uploadId: string) {
      return send(root + "/assets/" + hostedId.parse(uploadId), hosted.hostedAssetStatusSchema);
    },
    async rollbackPreview(id: string) {
      return send(release(id) + "/rollback-preview", hosted.rollbackPreviewSchema);
    },
    async preview(id: string, key: string, input: z.input<typeof hosted.previewSchema>) {
      return send(release(id) + "/preview", hosted.jobAcceptedSchema, { key, body: hosted.previewSchema.parse(input) });
    },
    async submit(id: string, key: string, input: z.input<typeof hosted.submitSchema>) {
      return send(release(id) + "/submit", hosted.releaseTransitionSchema, { key, body: hosted.submitSchema.parse(input) });
    },
    async approve(id: string, key: string, input: z.input<typeof hosted.approveSchema>) {
      const body = hosted.approveSchema.parse({ ...input, ...hosted.domainPrecondition(input.expectedDomainGeneration) });
      return send(release(id) + "/approve", hosted.releaseTransitionSchema, { key, body });
    },
    async reject(id: string, key: string, input: z.input<typeof hosted.rejectSchema>) {
      return send(release(id) + "/reject", hosted.releaseTransitionSchema, { key, body: hosted.rejectSchema.parse(input) });
    },
    async publish(id: string, key: string, input: z.input<typeof hosted.publishSchema>) {
      return send(release(id) + "/publish", hosted.jobAcceptedSchema, { key, body: hosted.publishSchema.parse(input) });
    },
    async rollback(id: string, key: string, input: z.input<typeof hosted.rollbackSchema>) {
      return send(release(id) + "/rollback", hosted.rollbackAcceptedSchema, { key, body: hosted.rollbackSchema.parse(input) });
    },
    async unpublish(environment: "preview" | "production", key: string, input: z.input<typeof hosted.unpublishSchema>) {
      const name = hosted.hostedEnvironmentSchema.shape.environment.parse(environment);
      return send(root + "/environments/" + name + "/unpublish", hosted.hostedEnvironmentSchema,
        { key, body: hosted.unpublishSchema.parse(input) });
    },
  };
}
