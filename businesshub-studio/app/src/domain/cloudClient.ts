import type { StudioState } from "./model";
import {
  parseServerWorkspace,
  parseServerWorkspaceWrite,
  type ServerWorkspaceWrite,
} from "./serverWorkspace";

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
  } = {},
): Promise<T> {
  const fetcher = options.fetchImpl ?? fetch;
  const prefix = (options.baseUrl ?? "").replace(/\/$/, "");
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.idempotent) {
    headers["Idempotency-Key"] = makeIdempotencyKey();
  }

  let res: Response;
  try {
    res = await fetcher(`${prefix}${path}`, {
      method: options.method ?? "GET",
      headers,
      body:
        options.body !== undefined ? JSON.stringify(options.body) : undefined,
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
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const errObj =
      data && typeof data === "object" && "error" in data
        ? (data as {
            error?: {
              code?: string;
              message?: string;
              retryable?: boolean;
              currentRevision?: number;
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
      details,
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
      body: { state, expectedRevision, action },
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

export async function migrateLocalBackupToServer(
  session: CloudSession,
  state: StudioState,
  baseUrl = "",
  fetchImpl?: typeof fetch,
): Promise<ServerWorkspaceWrite> {
  const raw = await requestJson<unknown>(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/migrate/import-backup`,
    {
      method: "POST",
      token: session.token,
      idempotent: true,
      body: {
        format: "businesshub-backup-v1",
        exportedAt: new Date().toISOString(),
        state,
      },
      baseUrl,
      fetchImpl,
    },
  );
  return parseServerWorkspaceWrite(raw, session.tenant.id);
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
