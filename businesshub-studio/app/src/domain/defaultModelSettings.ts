// A1r2 F1-S1: tenant "Default model" setting in a minimal API settings section.
// Contract (B2, server/src/app.ts on e95c1ec):
//   GET   /api/v1/tenants/:tenantId/ai/settings  (tenant:manage)
//   PATCH /api/v1/tenants/:tenantId/ai/settings  { defaultModel }  (tenant:manage)
//   GET   /api/v1/tenants/:tenantId/ai/models    (ai:generate) - read-only fallback
// 403 TENANT_ACCESS_DENIED = not a member; 403 PERMISSION_DENIED = missing permission.
// Only provider, region, the eligible list and the effective default are kept;
// every other response field is dropped on read, and malformed bodies are rejected.
import {
  CloudApiError,
  getAiModels,
  type AiModelsResponse,
  type CloudSession,
} from "./cloudClient";

export type AiSettingsPayload = Pick<
  AiModelsResponse,
  "provider" | "region" | "eligibleModels" | "effectiveDefault" | "defaultUnavailable"
>;

export type AiSettingsClient = {
  readSettings: (session: CloudSession) => Promise<AiSettingsPayload>;
  readModels: (session: CloudSession) => Promise<AiSettingsPayload>;
  saveDefault: (session: CloudSession, modelId: string) => Promise<AiSettingsPayload>;
};

/** Settings-surface rows, verbatim from the accepted Copy-1 table (`r2/impl/copy/d4-copy.md`). */
export const D4_SETTINGS_ROWS = {
  "D4-01A": "默认模型",
  "D4-01B": "仅影响使用租户默认的成员后续生成；已固定个人模型的成员保留其选择。",
  "D4-01C": "当前默认模型 {model} 不可用；在选定新的默认模型前，成员按默认模型发起的提交已暂停。",
  "D4-06A": "所选模型 {model} 不在当前租户、服务商与区域的已授权列表中；请从列表中改选可用模型后重试。",
  "D4-06B": "模型 {model} 当前不可用；请从列表中改选可用模型后重试。",
  "D4-07B": "缺少 tenant:manage 权限，当前用户无法修改租户默认模型；目前为只读视图。",
  "D4-08": "已授权模型列表加载失败，请刷新或重新加载后重试。",
} as const;

// Replacer function, so `$` sequences in a label are inserted literally.
// An empty label falls back to （未识别）, matching fillModel in modelSelectorWiring.ts.
const withModel = (row: string, model: string): string =>
  row.replace("{model}", () => model || D4_SETTINGS_COPY.unknownModel);

/** Copy rows used verbatim from the accepted Copy-1 table (`r2/impl/copy/d4-copy.md`). */
export const D4_SETTINGS_COPY = {
  label: D4_SETTINGS_ROWS["D4-01A"],
  help: D4_SETTINGS_ROWS["D4-01B"],
  unavailableDefault: (model: string) => withModel(D4_SETTINGS_ROWS["D4-01C"], model),
  notAllowed: (model: string) => withModel(D4_SETTINGS_ROWS["D4-06A"], model),
  unavailable: (model: string) => withModel(D4_SETTINGS_ROWS["D4-06B"], model),
  readOnly: D4_SETTINGS_ROWS["D4-07B"],
  loadFailed: D4_SETTINGS_ROWS["D4-08"],
  unknownModel: "（未识别）", // {model} fallback rule
} as const;

/** Settings-surface rows, verbatim from the accepted Copy-1A addendum (`r2/impl/copy/d4-copy-addendum-1a.md`). */
export const D4_SETTINGS_ADDENDUM_ROWS = {
  "D4-A-06": "API 设置",
  "D4-A-07": "展开 API 设置",
  "D4-A-08": "收起 API 设置",
  "D4-A-09": "服务商",
  "D4-A-10": "区域",
  "D4-A-11": "正在加载 API 设置…",
  "D4-A-12": "当前服务商和区域没有可设为默认的模型。",
  "D4-A-13": "保存默认模型",
  "D4-A-14": "正在保存…",
  "D4-A-15": "默认模型已保存。",
  "D4-A-16": "默认模型保存失败，请重试。",
  "D4-A-17": "重新加载",
  "D4-A-18": "当前租户配置的服务商与区域路由不受支持（仅保存 API 凭据无法启用该路由）；请由管理员改用受支持的服务商与区域后重试。",
  "D4-A-19": "当前租户的服务商或区域路由已变更；请重新加载最新模型列表并确认选择后重试。",
} as const;

/** Settings UI copy from the Copy-1A rows (D4-A-16 is the generic save-failure fallback). */
export const D4_SETTINGS_UI_COPY = {
  heading: D4_SETTINGS_ADDENDUM_ROWS["D4-A-06"],
  expand: D4_SETTINGS_ADDENDUM_ROWS["D4-A-07"],
  collapse: D4_SETTINGS_ADDENDUM_ROWS["D4-A-08"],
  provider: D4_SETTINGS_ADDENDUM_ROWS["D4-A-09"],
  region: D4_SETTINGS_ADDENDUM_ROWS["D4-A-10"],
  loading: D4_SETTINGS_ADDENDUM_ROWS["D4-A-11"],
  empty: D4_SETTINGS_ADDENDUM_ROWS["D4-A-12"],
  save: D4_SETTINGS_ADDENDUM_ROWS["D4-A-13"],
  saving: D4_SETTINGS_ADDENDUM_ROWS["D4-A-14"],
  saved: D4_SETTINGS_ADDENDUM_ROWS["D4-A-15"],
  saveFailed: D4_SETTINGS_ADDENDUM_ROWS["D4-A-16"],
  retry: D4_SETTINGS_ADDENDUM_ROWS["D4-A-17"],
  routeUnsupported: D4_SETTINGS_ADDENDUM_ROWS["D4-A-18"],
  routeChanged: D4_SETTINGS_ADDENDUM_ROWS["D4-A-19"],
} as const;

// ---------------------------------------------------------------------------
// Client (no shared helper is exported by cloudClient, so a minimal one lives here)

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function isModelEntry(value: unknown): boolean {
  const r = asRecord(value);
  return Boolean(r && typeof r.modelId === "string" && r.modelId !== "" && typeof r.displayName === "string");
}

function invalidResponse(statusCode: number, message: string): CloudApiError {
  return new CloudApiError({ statusCode, code: "INVALID_RESPONSE", message });
}

/** Validates the five contract fields; anything malformed is a load failure, `eligibleModels: []` stays valid. */
export function pickPayload(raw: unknown, statusCode = 200): AiSettingsPayload {
  const r = asRecord(raw);
  const valid =
    r !== null &&
    typeof r.provider === "string" && r.provider !== "" &&
    typeof r.region === "string" && r.region !== "" &&
    Array.isArray(r.eligibleModels) && r.eligibleModels.every(isModelEntry) &&
    typeof r.defaultUnavailable === "boolean" &&
    (r.effectiveDefault === null || isModelEntry(r.effectiveDefault));
  if (!r || !valid) throw invalidResponse(statusCode, "Invalid settings response");
  const models = r.eligibleModels as Array<{ modelId: string; displayName: string }>;
  return {
    provider: r.provider as string,
    region: r.region as string,
    eligibleModels: models.map(({ modelId, displayName }) => ({ modelId, displayName })),
    effectiveDefault: r.effectiveDefault as AiSettingsPayload["effectiveDefault"],
    defaultUnavailable: r.defaultUnavailable as boolean,
  };
}

async function settingsRequest(
  session: CloudSession,
  method: "GET" | "PATCH",
  body: unknown,
  baseUrl: string,
  fetchImpl: typeof fetch | undefined,
): Promise<AiSettingsPayload> {
  const fetcher = fetchImpl ?? fetch;
  const url = `${baseUrl.replace(/\/$/, "")}/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/ai/settings`;
  const headers: Record<string, string> = { Authorization: `Bearer ${session.token}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetcher(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new CloudApiError({ statusCode: 0, code: "NETWORK_UNREACHABLE", message: "network", retryable: true });
  }
  let data: unknown = null;
  let parsed = true;
  try {
    data = await res.json();
  } catch {
    parsed = false;
  }
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string } } | null)?.error;
    throw new CloudApiError({
      statusCode: res.status,
      code: err?.code ?? `HTTP_${res.status}`,
      message: err?.message ?? `HTTP ${res.status}`,
      traceId: res.headers.get("X-Trace-Id") ?? undefined,
    });
  }
  if (!parsed) throw invalidResponse(res.status, "Invalid JSON response");
  return pickPayload(data, res.status);
}

export function createAiSettingsClient(baseUrl = "", fetchImpl?: typeof fetch): AiSettingsClient {
  return {
    readSettings: (session) => settingsRequest(session, "GET", undefined, baseUrl, fetchImpl),
    readModels: async (session) => pickPayload(await getAiModels(session, baseUrl, fetchImpl)),
    saveDefault: (session, modelId) =>
      settingsRequest(session, "PATCH", { defaultModel: modelId }, baseUrl, fetchImpl),
  };
}

export function isForbidden(error: unknown): boolean {
  return error instanceof CloudApiError && error.statusCode === 403;
}

export function isTenantDenied(error: unknown): boolean {
  return error instanceof CloudApiError && error.statusCode === 403 && error.code === "TENANT_ACCESS_DENIED";
}

// ---------------------------------------------------------------------------
// State

export type SettingsAccess = "manage" | "read" | "none";

export function accessFor(permissions: readonly string[]): SettingsAccess {
  if (permissions.includes("tenant:manage")) return "manage";
  return permissions.includes("ai:generate") ? "read" : "none";
}

/** Tenant + user + permissions; provider/region are checked per response. */
export function contextKeyOf(session: CloudSession): string {
  return [session.tenant.id, session.user.id, [...session.permissions].sort().join(",")].join("|");
}

/**
 * The settings body is mounted while open. While collapsed it stays mounted only if a save
 * is in flight for this context, so an idle reopen always mounts fresh and re-reads.
 */
export function settingsBodyMounted(open: boolean, saving: RequestToken | null, contextKey: string): boolean {
  return open || saving?.contextKey === contextKey;
}

/**
 * Next in-flight save: set when a save starts, cleared only by that same save (token identity),
 * so an older save for the same context string can never clear a newer one.
 */
export function trackSaving(current: RequestToken | null, token: RequestToken, inFlight: boolean): RequestToken | null {
  if (inFlight) return token;
  return current === token ? null : current;
}

export type SaveTracker = {
  start(token: RequestToken): void;
  settle(token: RequestToken): void;
  release(): void;
};

/** Per-instance save tracking: reports only its latest save, and releases it on unmount. */
export function createSaveTracker(report: (token: RequestToken, inFlight: boolean) => void): SaveTracker {
  let active: RequestToken | null = null;
  return {
    start(token) {
      active = token;
      report(token, true);
    },
    settle(token) {
      if (active !== token) return;
      active = null;
      report(token, false);
    },
    release() {
      const token = active;
      if (!token) return;
      active = null;
      report(token, false);
    },
  };
}

export type RequestToken = { contextKey: string; seq: number; provider?: string; region?: string };

export type SettingsState = {
  contextKey: string;
  seq: number;
  access: SettingsAccess;
  phase: "loading" | "ready" | "load-failed";
  data: AiSettingsPayload | null;
  pending: string | null;
  save: { status: "idle" | "saving" | "saved" | "failed"; message?: string };
  reloadRequested: boolean;
};

export function initialSettingsState(contextKey: string, access: SettingsAccess): SettingsState {
  return { contextKey, seq: 0, access, phase: "loading", data: null, pending: null, save: { status: "idle" }, reloadRequested: false };
}

export function isCurrent(state: SettingsState, token: RequestToken): boolean {
  return token.contextKey === state.contextKey && token.seq === state.seq;
}

/** Starts a read. A new context resets everything, so older tokens can never match. */
export function beginLoad(state: SettingsState, token: RequestToken, access: SettingsAccess): SettingsState {
  const base = token.contextKey === state.contextKey ? state : initialSettingsState(token.contextKey, access);
  // A reload requested by a LLM_ROUTE_CHANGED save failure keeps its D4-A-19 message.
  const save = base === state && state.reloadRequested && state.save.status === "failed" ? state.save : { status: "idle" as const };
  return { ...base, access, seq: token.seq, phase: "loading", data: null, pending: null, save, reloadRequested: false };
}

export function applyLoaded(state: SettingsState, token: RequestToken, payload: AiSettingsPayload): SettingsState {
  if (!isCurrent(state, token)) return state;
  // A carried-over save outcome (D4-A-19) survives only where a pick and Save exist.
  const save = state.access === "manage" && payload.eligibleModels.length > 0 ? state.save : { status: "idle" as const };
  return { ...state, phase: "ready", data: payload, pending: null, save };
}

/** No readable source (neither tenant:manage nor ai:generate, or denied): read-only notice only. */
export function applyNoAccess(state: SettingsState, token: RequestToken): SettingsState {
  if (!isCurrent(state, token)) return state;
  return { ...state, access: "none", phase: "ready", data: null, pending: null, save: { status: "idle" } };
}

/** A 403 on the settings read downgrades to the read-only route (same token). */
export function applyForbidden(state: SettingsState, token: RequestToken, fallback: "read" | "none"): SettingsState {
  if (!isCurrent(state, token)) return state;
  return fallback === "none" ? applyNoAccess(state, token) : { ...state, access: "read", save: { status: "idle" } };
}

export function applyLoadFailed(state: SettingsState, token: RequestToken): SettingsState {
  if (!isCurrent(state, token)) return state;
  return { ...state, phase: "load-failed", data: null, save: { status: "idle" } };
}

/** Access is gone: drop every pre-revocation value and show D4-07B as the save outcome. */
export function applyRevoked(state: SettingsState, token: RequestToken): SettingsState {
  if (!isCurrent(state, token)) return state;
  return {
    ...state,
    access: "none",
    phase: "ready",
    data: null,
    pending: null,
    save: { status: "failed", message: D4_SETTINGS_COPY.readOnly },
  };
}

/** Read-only route returned after a save 403: show only the fresh route and list. */
export function applyReadOnlyLoaded(state: SettingsState, token: RequestToken, payload: AiSettingsPayload): SettingsState {
  if (!isCurrent(state, token)) return state;
  return {
    ...state,
    access: "read",
    phase: "ready",
    data: payload,
    pending: null,
    save: { status: "failed", message: D4_SETTINGS_COPY.readOnly },
  };
}

export function applyReadOnlyFailed(state: SettingsState, token: RequestToken, error: unknown): SettingsState {
  if (!isCurrent(state, token)) return state;
  if (isForbidden(error)) return applyRevoked(state, token);
  return { ...state, phase: "load-failed", data: null, pending: null, save: { status: "failed", message: D4_SETTINGS_COPY.readOnly } };
}

export function pickModel(state: SettingsState, modelId: string): SettingsState {
  if (state.access !== "manage" || state.phase !== "ready" || !state.data) return state;
  if (state.save.status === "saving") return state;
  if (!state.data.eligibleModels.some((m) => m.modelId === modelId)) return state;
  return { ...state, pending: modelId, save: { status: "idle" } };
}

export function currentDefaultId(state: SettingsState): string | null {
  const d = state.data;
  return d && !d.defaultUnavailable && d.effectiveDefault ? d.effectiveDefault.modelId : null;
}

export function beginSave(state: SettingsState, token: RequestToken): SettingsState {
  return { ...state, seq: token.seq, save: { status: "saving" } };
}

export function applySaved(state: SettingsState, token: RequestToken, payload: AiSettingsPayload): SettingsState {
  if (!isCurrent(state, token)) return state;
  if (payload.provider !== token.provider || payload.region !== token.region) {
    // Route changed while saving: the response belongs to another context.
    return { ...state, save: { status: "idle" }, reloadRequested: true };
  }
  return { ...state, data: payload, pending: null, save: { status: "saved" } };
}

function modelLabel(state: SettingsState, modelId: string | null): string {
  const hit = modelId ? state.data?.eligibleModels.find((m) => m.modelId === modelId) : undefined;
  return hit?.displayName || D4_SETTINGS_COPY.unknownModel;
}

/**
 * `canRead` = the session still holds `ai:generate`. A 403 always clears stale data:
 * TENANT_ACCESS_DENIED (or no ai:generate) revokes everything; PERMISSION_DENIED with
 * ai:generate goes back to loading until the caller re-reads `/ai/models` once.
 */
export function applySaveFailed(state: SettingsState, token: RequestToken, error: unknown, canRead = false): SettingsState {
  if (!isCurrent(state, token)) return state;
  const e = error instanceof CloudApiError ? error : null;
  if (e?.statusCode === 403) {
    if (isTenantDenied(e) || !canRead) return applyRevoked(state, token);
    return { ...state, access: "read", phase: "loading", data: null, pending: null, save: { status: "idle" } };
  }
  if (e?.code === "LLM_ROUTE_CHANGED") {
    // D4-A-19 stays visible across the requested reload (see beginLoad).
    return { ...state, save: { status: "failed", message: D4_SETTINGS_UI_COPY.routeChanged }, reloadRequested: true };
  }
  const message =
    e?.code === "LLM_MODEL_NOT_ALLOWED"
      ? D4_SETTINGS_COPY.notAllowed(modelLabel(state, state.pending))
      : e?.code === "LLM_MODEL_UNAVAILABLE"
        ? D4_SETTINGS_COPY.unavailable(modelLabel(state, state.pending))
        : e?.code === "LLM_ROUTE_UNSUPPORTED"
          ? D4_SETTINGS_UI_COPY.routeUnsupported
          : D4_SETTINGS_UI_COPY.saveFailed;
  return { ...state, save: { status: "failed", message } };
}

// ---------------------------------------------------------------------------
// Flows (React-free so the request counts are unit-testable)

export type SettingsDispatch = (update: (state: SettingsState) => SettingsState) => void;

export async function runLoad(
  client: AiSettingsClient,
  session: CloudSession,
  token: RequestToken,
  access: SettingsAccess,
  dispatch: SettingsDispatch,
  isLatest: () => boolean = () => true,
): Promise<void> {
  dispatch((s) => beginLoad(s, token, access));
  if (access === "none") {
    dispatch((s) => applyNoAccess(s, token));
    return;
  }
  const readModels = async () => {
    let payload: AiSettingsPayload;
    try {
      payload = await client.readModels(session);
    } catch (e) {
      dispatch((s) => (isForbidden(e) ? applyNoAccess(s, token) : applyLoadFailed(s, token)));
      return;
    }
    dispatch((s) => applyLoaded(s, token, payload));
  };
  if (access === "read") return readModels();
  let payload: AiSettingsPayload;
  try {
    payload = await client.readSettings(session);
  } catch (e) {
    if (!isForbidden(e)) {
      dispatch((s) => applyLoadFailed(s, token));
      return;
    }
    const fallback = !isTenantDenied(e) && session.permissions.includes("ai:generate") ? "read" : "none";
    dispatch((s) => applyForbidden(s, token, fallback));
    // A late 403 from a replaced context (unmount, tenant switch) must not trigger a fallback read.
    if (fallback === "read" && isLatest()) await readModels();
    return;
  }
  dispatch((s) => applyLoaded(s, token, payload));
}

export async function runSave(
  client: AiSettingsClient,
  session: CloudSession,
  token: RequestToken,
  modelId: string,
  dispatch: SettingsDispatch,
  isLatest: () => boolean,
): Promise<void> {
  dispatch((s) => beginSave(s, token));
  let saved: AiSettingsPayload;
  try {
    saved = await client.saveDefault(session, modelId);
  } catch (e) {
    const canRead = session.permissions.includes("ai:generate");
    dispatch((s) => applySaveFailed(s, token, e, canRead));
    if (!isForbidden(e) || isTenantDenied(e) || !canRead || !isLatest()) return;
    let fresh: AiSettingsPayload;
    try {
      fresh = await client.readModels(session);
    } catch (err) {
      dispatch((s) => applyReadOnlyFailed(s, token, err));
      return;
    }
    dispatch((s) => applyReadOnlyLoaded(s, token, fresh));
    return;
  }
  dispatch((s) => applySaved(s, token, saved));
}

// ---------------------------------------------------------------------------
// View model

export type SettingsViewKind =
  | "loading"
  | "load-failed"
  | "save-failed"
  | "saved"
  | "read-only"
  | "empty"
  | "unavailable-default"
  | "editable";

export type SettingsView = {
  kind: SettingsViewKind;
  provider: string | null;
  region: string | null;
  options: ReadonlyArray<{ modelId: string; displayName: string }>;
  selected: string | null;
  readOnly: boolean;
  showList: boolean;
  empty: boolean;
  unavailableDefault: string | null;
  saving: boolean;
  canSave: boolean;
  message: string | null;
};

export function deriveSettingsView(state: SettingsState): SettingsView {
  const d = state.data;
  const readOnly = state.access !== "manage";
  const empty = Boolean(d && d.eligibleModels.length === 0);
  const unavailableDefault = d?.defaultUnavailable ? D4_SETTINGS_COPY.unavailableDefault(D4_SETTINGS_COPY.unknownModel) : null;
  const current = currentDefaultId(state);
  const selected = state.pending ?? current;
  const saving = state.save.status === "saving";
  const kind: SettingsViewKind =
    state.phase === "loading" ? "loading"
      : state.phase === "load-failed" ? "load-failed"
        : state.save.status === "failed" ? "save-failed"
          : state.save.status === "saved" ? "saved"
            : readOnly ? "read-only"
              : empty ? "empty"
                : unavailableDefault ? "unavailable-default"
                  : "editable";
  return {
    kind,
    provider: d?.provider ?? null,
    region: d?.region ?? null,
    options: d?.eligibleModels ?? [],
    selected,
    readOnly,
    showList: Boolean(d) && state.phase === "ready",
    empty,
    unavailableDefault,
    saving,
    canSave: !readOnly && !saving && state.pending !== null && state.pending !== current,
    message: state.save.status === "failed" ? state.save.message ?? D4_SETTINGS_UI_COPY.saveFailed : null,
  };
}
