// A1r2 F1-S1: tenant "Default model" setting in a minimal API settings section.
// Contract (B2, server/src/app.ts on e95c1ec):
//   GET   /api/v1/tenants/:tenantId/ai/settings  (tenant:manage)
//   PATCH /api/v1/tenants/:tenantId/ai/settings  { defaultModel }  (tenant:manage)
//   GET   /api/v1/tenants/:tenantId/ai/models    (ai:generate) - read-only fallback
// Only provider, region, the eligible list and the effective default are kept;
// every other response field is dropped on read.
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

/** Copy rows used verbatim from the accepted Copy-1 table (`r2/impl/copy/d4-copy.md`). */
export const D4_SETTINGS_COPY = {
  label: "默认模型", // D4-01A
  help: "仅影响使用租户默认的成员后续生成；已固定个人模型的成员保留其选择。", // D4-01B
  unavailableDefault: (model: string) =>
    `当前默认模型 ${model} 不可用；在选定新的默认模型前，成员按默认模型发起的提交已暂停。`, // D4-01C
  notAllowed: (model: string) =>
    `所选模型 ${model} 不在当前租户、服务商与区域的已授权列表中；请从列表中改选可用模型后重试。`, // D4-06A
  unavailable: (model: string) => `模型 ${model} 当前不可用；请从列表中改选可用模型后重试。`, // D4-06B
  readOnly: "缺少 tenant:manage 权限，当前用户无法修改租户默认模型；目前为只读视图。", // D4-07B
  loadFailed: "已授权模型列表加载失败，请刷新或重新加载后重试。", // D4-08
  unknownModel: "（未识别）", // {model} fallback rule
} as const;

/** Interim strings with no Copy-1 row yet; Copy-2 replaces them. */
export const F1_INTERIM_COPY = {
  heading: "API 设置",
  expand: "展开 API 设置",
  collapse: "收起 API 设置",
  provider: "服务商",
  region: "区域",
  loading: "正在加载 API 设置…",
  empty: "当前服务商和区域没有可设为默认的模型。",
  save: "保存默认模型",
  saving: "正在保存…",
  saved: "默认模型已保存。",
  saveFailed: "默认模型保存失败，请重试。",
  retry: "重新加载",
} as const;

// ---------------------------------------------------------------------------
// Client (no shared helper is exported by cloudClient, so a minimal one lives here)

function pickPayload(raw: unknown): AiSettingsPayload {
  const r = (raw ?? {}) as Partial<AiSettingsPayload>;
  return {
    provider: String(r.provider ?? ""),
    region: String(r.region ?? ""),
    eligibleModels: Array.isArray(r.eligibleModels)
      ? r.eligibleModels.map(({ modelId, displayName }) => ({ modelId, displayName }))
      : [],
    effectiveDefault: r.effectiveDefault ?? null,
    defaultUnavailable: Boolean(r.defaultUnavailable),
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
  try {
    data = await res.json();
  } catch {
    data = null;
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
  return pickPayload(data);
}

export function createAiSettingsClient(baseUrl = "", fetchImpl?: typeof fetch): AiSettingsClient {
  return {
    readSettings: (session) => settingsRequest(session, "GET", undefined, baseUrl, fetchImpl),
    readModels: async (session) => pickPayload(await getAiModels(session, baseUrl, fetchImpl)),
    saveDefault: (session, modelId) =>
      settingsRequest(session, "PATCH", { defaultModel: modelId }, baseUrl, fetchImpl),
  };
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
  return { ...base, access, seq: token.seq, phase: "loading", data: null, pending: null, save: { status: "idle" }, reloadRequested: false };
}

export function applyLoaded(state: SettingsState, token: RequestToken, payload: AiSettingsPayload): SettingsState {
  if (!isCurrent(state, token)) return state;
  return { ...state, phase: "ready", data: payload, pending: null };
}

/** No readable source (neither tenant:manage nor ai:generate): read-only notice only. */
export function applyNoAccess(state: SettingsState, token: RequestToken): SettingsState {
  if (!isCurrent(state, token)) return state;
  return { ...state, access: "none", phase: "ready", data: null };
}

/** A 403 on the settings read downgrades to the read-only route (same token). */
export function applyForbidden(state: SettingsState, token: RequestToken, fallback: "read" | "none"): SettingsState {
  if (!isCurrent(state, token)) return state;
  return fallback === "none" ? { ...state, access: "none", phase: "ready", data: null } : { ...state, access: "read" };
}

export function applyLoadFailed(state: SettingsState, token: RequestToken): SettingsState {
  if (!isCurrent(state, token)) return state;
  return { ...state, phase: "load-failed", data: null };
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
  return hit?.displayName ?? D4_SETTINGS_COPY.unknownModel;
}

export function applySaveFailed(state: SettingsState, token: RequestToken, error: unknown): SettingsState {
  if (!isCurrent(state, token)) return state;
  const e = error instanceof CloudApiError ? error : null;
  if (e?.statusCode === 403) {
    return { ...state, access: "read", pending: null, save: { status: "failed", message: D4_SETTINGS_COPY.readOnly } };
  }
  if (e?.code === "LLM_ROUTE_CHANGED") {
    return { ...state, save: { status: "idle" }, reloadRequested: true };
  }
  const message =
    e?.code === "LLM_MODEL_NOT_ALLOWED"
      ? D4_SETTINGS_COPY.notAllowed(modelLabel(state, state.pending))
      : e?.code === "LLM_MODEL_UNAVAILABLE"
        ? D4_SETTINGS_COPY.unavailable(modelLabel(state, state.pending))
        : F1_INTERIM_COPY.saveFailed;
  return { ...state, save: { status: "failed", message } };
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
    message: state.save.status === "failed" ? state.save.message ?? F1_INTERIM_COPY.saveFailed : null,
  };
}
