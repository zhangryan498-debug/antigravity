import { useEffect, useId, useRef, useState, type FormEvent, useMemo } from "react";
import { Icon } from "./Icon";
import { BusyLabel, SkeletonRegion } from "./AsyncFeedback";
import { EmptyState } from "./EmptyState";
import { formatDemoConnectError } from "./p14ErrorCopy";
import {
  actOnSuggestion,
  batchGenerateSuggestions,
  CloudApiError,
  fetchAiBudget,
  fetchHealth,
  fetchSchedulerConfigApi,
  fetchShopifyState,
  fetchSiteDetail,
  fetchWorkspace,
  formatUsdFromMicros,
  generateSuggestion,
  isVersionConflict,
  listAuditLogs,
  listSuggestions,
  loginTenant,
  logoutSession,
  migrateLocalBackupToServer,
  pullShopifyCatalogApi,
  pushShopifyCatalogApi,
  pushWorkspace,
  registerTenant,
  resolveShopifyConflictApi,
  retryShopifyWebhookJobApi,
  saveSchedulerConfigApi,
  saveShopifyConnectionApi,
  simulateShopifyRemoteEditApi,
  startDemoSession,
  startShopifyOAuthApi,
  triggerServerAutomationNowApi,
  updateAiBudget,
  upsertMember,
  deleteSiteMemberRoleOnServer,
  fetchAuthMe,
  listSiteMembersOnServer,
  putSiteMemberRoleOnServer,
  type AiBudgetInfo,
  type AuthMeResponse,
  type AuditLogEntry,
  type CloudSession,
  type HealthInfo,
  type ProviderChoice,
  type Role,
  type SchedulerConfig,
  type ShopifyConnectionView,
  type ShopifyProductMapping,
  type ShopifyWebhookJob,
  type SuggestionRecord,
  type SuggestionTarget,
} from "./domain/cloudClient";
import { CliForm, type CliItem } from "./CliQuotaDashboard";
import { GenerationModelField, CustomGenerationField, CustomResultWarnings, CustomBatchResult } from "./GenerationModelField";
import { useGenerationModelSelector, useCustomGeneration } from "./useGenerationModelSelector";
import { canSubmitFor, submitValue } from "./domain/modelSelectorWiring";
import {
  ASSIGNABLE_SITE_ROLES,
  buildMemberUpsertInput,
  buildSiteRoleDeleteInput,
  buildSiteRoleGrantInput,
  formatCloudRoleError,
  isAssignableSiteRole,
  memberPasswordErrorFromApi,
  nextRoleRequestState,
  parseSiteMemberBindingsResponse,
  resolveSiteCapabilities,
  SITE_ROLE_ANTI_LOCKOUT_COPY,
  SITE_ROLE_LABELS,
  type AssignableSiteRole,
  type CloudRoleErrorView,
  type RoleRequestState,
  type SiteMemberBinding,
} from "./domain/memberForm";
import { DEFAULT_SITE_ID, isSiteArchived, dateLabel, money, type StudioState } from "./domain/model";
import { WorkspaceRejectedError } from "./domain/serverWorkspace";
import {
  cloudRequestGuard,
  StaleCloudResponseError,
  type CloudRequestTicket,
} from "./domain/cloudRequestGuard";
import { hasUnsyncedLocalChanges } from "./domain/cloudApproval";
import { downloadShopifyCsvFile, exportShopifyCsv } from "./domain/shopifyCsv";

const ROLE_LABELS: Record<Role, string> = {
  owner: "所有者 (Owner)",
  admin: "管理员 (Admin)",
  merchandiser: "商品运营 (Merchandiser)",
  editor: "内容编辑 (Editor)",
  operator: "站点运营 (Operator)",
  reviewer: "内容审核 (Reviewer)",
  viewer: "只读成员 (Viewer)",
};

const PROVIDER_LABELS: Record<ProviderChoice, string> = {
  auto: "自动优选已配置模型 (Auto)",
  openai: "OpenAI 接口 (GPT)",
  anthropic: "Anthropic 接口 (Claude)",
  gemini: "Google Gemini 接口",
  mock: "Mock 演示引擎（仅开发兜底）",
};

const SITE_FIELD_LABELS: Record<
  "kicker" | "headline" | "description" | "cta",
  string
> = {
  kicker: "首屏眉题 (Kicker · ≤100 字)",
  headline: "首屏主标题 (Headline · ≤160 字)",
  description: "首屏品牌介绍 (Description · ≤600 字)",
  cta: "行动按钮文案 (CTA · ≤60 字)",
};

const REVIEW_STATUS_LABELS: Record<
  SuggestionRecord["reviewStatus"],
  { text: string; cls: string }
> = {
  pending: { text: "待人工审核", cls: "chip-review" },
  accepted: { text: "已采纳生效", cls: "chip-ready" },
  rejected: { text: "已驳回", cls: "chip-draft" },
  revoked: { text: "已撤销恢复", cls: "chip-archived" },
};

function readTargetValueFromState(
  state: StudioState,
  target: SuggestionTarget,
): string | undefined {
  if (target.kind === "product") {
    const p = state.products.find((item) => item.id === target.productId);
    return p ? p[target.field] : undefined;
  }
  return state.site[target.field];
}

// ---------------------------------------------------------------------------
// M2-S8 (A1 L154, §2b, OQ-5 = B, OQ-6 = B, Q1 = A): per-site role grants.
// ---------------------------------------------------------------------------

type SessionAccessView = Pick<CloudSession, "role" | "permissions" | "siteRoles">;

export type VisibleCloudSite = { id: string; name: string };

/** Sites this session may read; hidden sites never contribute an ID or a count. */
export function listVisibleCloudSites(
  session: SessionAccessView,
  localState: Pick<StudioState, "sites">,
): VisibleCloudSite[] {
  const ids = new Set<string>([DEFAULT_SITE_ID]);
  for (const entry of localState.sites ?? []) ids.add(entry.id);
  for (const grant of session.siteRoles ?? []) ids.add(grant.siteId);
  return [...ids]
    .filter((id) => resolveSiteCapabilities(session, id).canReadSite)
    .map((id) => {
      const entry = localState.sites?.find((s) => s.id === id);
      const name =
        entry?.name || entry?.slug || (id === DEFAULT_SITE_ID ? "默认站点" : "未命名站点");
      return { id, name };
    });
}

/** Merges GET /auth/me into the session; returns the same object when nothing changed. */
export function mergeAuthMeIntoSession(
  session: CloudSession,
  me: Pick<AuthMeResponse, "role" | "permissions" | "siteRoles">,
): CloudSession {
  // Older servers omit siteRoles: keep whatever the session already had.
  const siteRoles = me.siteRoles ?? session.siteRoles;
  const unchanged =
    session.role === me.role &&
    JSON.stringify(session.permissions) === JSON.stringify(me.permissions) &&
    JSON.stringify(session.siteRoles ?? null) === JSON.stringify(siteRoles ?? null);
  if (unchanged) return session;
  return {
    ...session,
    role: me.role,
    permissions: [...me.permissions],
    ...(siteRoles ? { siteRoles } : {}),
  };
}

/**
 * M2-S8: folds GET /auth/me into a new session before it is published, so the
 * first tenant refresh finds nothing to change and never writes the session a
 * second time. A non-401 failure keeps the workspace projection; the refresh
 * retries it.
 */
async function withLiveSiteRoles(session: CloudSession): Promise<CloudSession> {
  try {
    return mergeAuthMeIntoSession(session, await fetchAuthMe(session));
  } catch (err) {
    if (err instanceof CloudApiError && err.statusCode === 401) throw err;
    return session;
  }
}

type SiteRoleMutation =
  | { kind: "grant"; userId: string; role: AssignableSiteRole }
  | { kind: "remove"; userId: string };

export type KnownTenantMember = { email: string; displayName?: string; role: Role };

const PROTECTED_ROW_LABELS: Record<string, string> = {
  owner: "租户所有者",
  admin: "租户管理员",
};

/** m2-ui-copy-spec §3.6 boundary lines; the anti-lockout line is SITE_ROLE_ANTI_LOCKOUT_COPY. */
const SITE_ROLE_BOUNDARY_COPY = [
  "除默认站点外，其余站点在显式授予单站成员权限前对非管理员隐藏；单站授权将替换而非叠加租户角色投影。",
  "商品运营（merchandiser）在站点维度为只读，未获授予含站点写入权限的角色前不可生成站点文案。",
  "单站角色仅作用于所选站点，不会授予租户管理（tenant:manage）、主目录管理、自动化、新建或归档站点与发布回滚权限。",
] as const;

export function SiteRoleGrantsPanel({
  session,
  sites,
  initialSiteId = DEFAULT_SITE_ID,
  knownMembers = {},
  onToast,
  onRefreshAccess,
  onSiteRevoked,
}: {
  session: CloudSession;
  sites: VisibleCloudSite[];
  initialSiteId?: string;
  knownMembers?: Readonly<Record<string, KnownTenantMember>>;
  onToast: (msg: string) => void;
  onRefreshAccess: () => Promise<void> | void;
  onSiteRevoked?: (siteId: string) => void;
}) {
  const canManageTenant = session.permissions.includes("tenant:manage");
  const baseId = useId();
  const userIdRef = useRef<HTMLInputElement>(null);
  const [siteId, setSiteId] = useState(initialSiteId);
  const targetSiteId = sites.some((s) => s.id === siteId)
    ? siteId
    : (sites[0]?.id ?? initialSiteId);
  const [bindings, setBindings] = useState<SiteMemberBinding[] | null>(null);
  const [revision, setRevision] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [loadError, setLoadError] = useState<CloudRoleErrorView | null>(null);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | AssignableSiteRole>("all");
  const [grantUserId, setGrantUserId] = useState("");
  const [grantRole, setGrantRole] = useState<AssignableSiteRole>("viewer");
  const [fieldError, setFieldError] = useState("");
  const [rowRoles, setRowRoles] = useState<Record<string, AssignableSiteRole>>({});
  const [request, setRequest] = useState<RoleRequestState<SiteRoleMutation>>({
    status: "idle",
  });
  const loadSeq = useRef(0);
  const scopeSeq = useRef(0);

  useEffect(() => {
    if (!loading) {
      setSlow(false);
      return;
    }
    const timer = window.setTimeout(() => setSlow(true), 3000);
    return () => window.clearTimeout(timer);
  }, [loading]);

  const load = async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setLoadError(null);
    // M2-S8 Round 3 item 2: every reload (site switch, manual refresh, reload after a
    // mutation) starts from no rows, no revision and no row selection; writes stay
    // disabled until this load parses successfully.
    setBindings(null);
    setRevision(null);
    setRowRoles((cur) => (Object.keys(cur).length === 0 ? cur : {}));
    try {
      const parsed = parseSiteMemberBindingsResponse(
        await listSiteMembersOnServer(session, targetSiteId),
      );
      if (seq !== loadSeq.current) return;
      if (!parsed.ok) {
        setLoadError(formatCloudRoleError("UNKNOWN", "grant"));
        return;
      }
      setBindings(parsed.members);
      setRevision(parsed.revision);
      setRowRoles({});
    } catch (err) {
      if (seq !== loadSeq.current) return;
      const view = formatCloudRoleError(err, "grant");
      setLoadError(view);
      if (view.siteRevoked) onSiteRevoked?.(targetSiteId);
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  };

  useEffect(() => {
    // M2-S8 Round 2 item 3: a new site, session or tenant starts from an empty
    // scope; nothing from the previous one (rows, revision, typed input or a
    // late response) renders under, or writes to, this one.
    scopeSeq.current += 1;
    setBindings(null);
    setRevision(null);
    setRowRoles((cur) => (Object.keys(cur).length === 0 ? cur : {}));
    setFieldError("");
    setRequest((s) => (s.status === "idle" ? s : { status: "idle" }));
    if (canManageTenant) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManageTenant, targetSiteId, session.token, session.tenant.id]);

  const knownTenantRole = (userId: string): Role | undefined => {
    const id = userId.trim();
    if (id === (session.user as { id?: string }).id) return session.role;
    return (
      knownMembers[id]?.role ??
      bindings?.find((b) => b.userId === id && !isAssignableSiteRole(b.role))?.role
    );
  };

  const run = async (input: SiteRoleMutation) => {
    // Round 2 item 3: no write while loading, while another write is pending, or without a revision.
    if (loading || request.status === "pending" || revision === null) return;
    const scope = scopeSeq.current;
    const target = {
      tenantId: session.tenant.id,
      siteId: targetSiteId,
      userId: input.userId,
      expectedRevision: revision,
      targetTenantRole: knownTenantRole(input.userId),
    };
    const built =
      input.kind === "grant"
        ? buildSiteRoleGrantInput({ ...target, role: input.role })
        : buildSiteRoleDeleteInput(target);
    if (!built.ok) {
      setFieldError(built.error);
      if (built.field === "userId" && input.kind === "grant") userIdRef.current?.focus();
      return;
    }
    setFieldError("");
    setRequest((s) => nextRoleRequestState(s, { type: "submit", input }));
    try {
      if (input.kind === "grant") {
        await putSiteMemberRoleOnServer(
          session,
          targetSiteId,
          built.userId,
          input.role,
          built.expectedRevision,
        );
      } else {
        await deleteSiteMemberRoleOnServer(
          session,
          targetSiteId,
          built.userId,
          built.expectedRevision,
        );
      }
      if (scope !== scopeSeq.current) return;
      setRequest((s) => nextRoleRequestState(s, { type: "succeed" }));
      if (input.kind === "grant") setGrantUserId("");
      onToast(
        input.kind === "grant"
          ? `已为成员 ${built.userId} 授予站点角色「${SITE_ROLE_LABELS[input.role]}」`
          : `已移除成员 ${built.userId} 的站点角色`,
      );
      await load();
      await onRefreshAccess();
    } catch (err) {
      if (scope !== scopeSeq.current) return;
      const view = formatCloudRoleError(err, "grant");
      setRequest((s) => nextRoleRequestState(s, { type: "fail", error: view }));
      if (view.siteRevoked) onSiteRevoked?.(targetSiteId);
    }
  };

  const reload = async () => {
    setRequest((s) => nextRoleRequestState(s, { type: "reset" }));
    await load();
    await onRefreshAccess();
  };
  const retry = () => {
    if (request.status === "failed" && request.error.canRetry) void run(request.input);
  };

  if (!canManageTenant) {
    return (
      <div className="card" aria-label="单站成员权限" data-testid="site-role-denied">
        <div className="card-heading">
          <div>
            <div className="eyebrow">单站成员权限</div>
            <h2>单站成员权限管理不可用</h2>
          </div>
        </div>
        <p className="field-hint">仅租户所有者和管理员可查看或更改单站成员角色列表。</p>
        <p className="field-hint">联系租户管理员</p>
      </div>
    );
  }

  const pending = request.status === "pending";
  const banner = request.status === "failed" ? request.error : loadError;
  const q = query.trim().toLowerCase();
  const rows = (bindings ?? []).filter((b) => {
    if (roleFilter !== "all" && b.role !== roleFilter) return false;
    if (q === "") return true;
    const known = knownMembers[b.userId];
    return [b.userId, known?.email ?? "", known?.displayName ?? ""].some((v) =>
      v.toLowerCase().includes(q),
    );
  });
  const roleOptions = ASSIGNABLE_SITE_ROLES.map((role) => (
    <option key={role} value={role}>
      {SITE_ROLE_LABELS[role]}
    </option>
  ));

  return (
    <div className="card" aria-label="单站成员权限" data-testid="site-role-panel">
      <div className="card-heading">
        <div>
          <div className="eyebrow">单站成员权限</div>
          <h2>单站成员权限</h2>
        </div>
      </div>
      <div className="cloud-form-grid">
        <label>
          <span>站点</span>
          <select
            aria-label="选择站点"
            value={targetSiteId}
            disabled={pending}
            onChange={(e) => setSiteId(e.target.value)}
          >
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <div className="cloud-form-actions">
          <button
            type="button"
            className="button button-secondary"
            aria-busy={loading ? "true" : undefined}
            disabled={loading || pending}
            onClick={() => void reload()}
          >
            <BusyLabel busy={loading} idle="刷新权限列表" active="加载权限中…" />
          </button>
        </div>
      </div>
      {SITE_ROLE_BOUNDARY_COPY.map((line) => (
        <p key={line} className="field-hint">
          {line}
        </p>
      ))}
      <p className="field-hint">{SITE_ROLE_ANTI_LOCKOUT_COPY}</p>
      {banner && (
        <div className="m2-notice" role="alert" data-testid="site-role-error">
          <p>{banner.message}</p>
          {banner.canRefresh && (
            <button type="button" className="button button-secondary" onClick={() => void reload()}>
              重新加载
            </button>
          )}
          {request.status === "failed" && banner.canRetry && (
            <button type="button" className="button button-secondary m2-retry" onClick={retry}>
              重试
            </button>
          )}
        </div>
      )}
      {loading && (
        <>
          <SkeletonRegion lines={3} />
          {slow && <p className="field-hint">正在读取站点成员角色与生效权限，请稍候。</p>}
        </>
      )}
      {!loading && bindings !== null && (
        <>
          <div className="cloud-form-grid">
            <label>
              <span>搜索成员</span>
              <input
                type="search"
                aria-label="搜索成员"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <label>
              <span>按角色筛选</span>
              <select
                aria-label="按角色筛选"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as "all" | AssignableSiteRole)}
              >
                <option value="all">全部角色</option>
                {roleOptions}
              </select>
            </label>
          </div>
          {bindings.length === 0 ? (
            <EmptyState
              icon="repeat"
              compact
              testId="site-role-empty"
              title="暂无单站权限配置"
              description="尚未为该站点单独指派成员角色，可授予非管理员成员对应权限。"
              action={
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => userIdRef.current?.focus()}
                >
                  授予站点角色
                </button>
              }
            />
          ) : rows.length === 0 ? (
            <div data-testid="site-role-no-match">
              <p className="field-hint">未找到匹配成员</p>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  setQuery("");
                  setRoleFilter("all");
                }}
              >
                清空筛选条件
              </button>
            </div>
          ) : (
            <ul className="suggestion-list" aria-label="站点成员角色列表">
              {rows.map((b) => {
                const known = knownMembers[b.userId];
                const editable = isAssignableSiteRole(b.role);
                const selected = rowRoles[b.userId] ?? (editable ? b.role : "viewer");
                const roleLabel = isAssignableSiteRole(b.role)
                  ? SITE_ROLE_LABELS[b.role]
                  : (PROTECTED_ROW_LABELS[b.role] ?? b.role);
                return (
                  <li
                    key={b.userId}
                    className="suggestion-item"
                    data-testid={`site-role-row-${b.userId}`}
                  >
                    <strong>{known?.displayName || known?.email || b.userId}</strong>{" "}
                    <code>{b.userId}</code>{" "}
                    <span className="status-chip">{roleLabel}</span>
                    {editable && (
                      <div className="suggestion-actions">
                        <select
                          aria-label={`调整 ${b.userId} 的站点角色`}
                          value={selected}
                          disabled={pending}
                          onChange={(e) =>
                            setRowRoles((cur) => ({
                              ...cur,
                              [b.userId]: e.target.value as AssignableSiteRole,
                            }))
                          }
                        >
                          {roleOptions}
                        </select>
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={loading || pending || revision === null || selected === b.role}
                          onClick={() =>
                            void run({ kind: "grant", userId: b.userId, role: selected })
                          }
                        >
                          更新站点角色
                        </button>
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={loading || pending || revision === null}
                          onClick={() => void run({ kind: "remove", userId: b.userId })}
                        >
                          移除站点角色
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      <form
        className="cloud-form-grid"
        aria-label="授予站点角色"
        onSubmit={(e) => {
          e.preventDefault();
          void run({ kind: "grant", userId: grantUserId, role: grantRole });
        }}
      >
        <label>
          <span>成员用户 ID</span>
          <input
            ref={userIdRef}
            id={`${baseId}-user`}
            type="text"
            value={grantUserId}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? `${baseId}-error` : undefined}
            onChange={(e) => setGrantUserId(e.target.value)}
          />
        </label>
        <label>
          <span>站点角色</span>
          <select
            aria-label="授予的站点角色"
            value={grantRole}
            onChange={(e) => setGrantRole(e.target.value as AssignableSiteRole)}
          >
            {roleOptions}
          </select>
        </label>
        {fieldError && (
          <p className="field-error" id={`${baseId}-error`} role="alert">
            {fieldError}
          </p>
        )}
        <div className="cloud-form-actions">
          <button
            type="submit"
            className="button button-primary"
            aria-busy={pending ? "true" : undefined}
            disabled={loading || pending || revision === null}
          >
            <BusyLabel busy={pending} idle="授予站点角色" active="正在保存…" />
          </button>
        </div>
      </form>
    </div>
  );
}

export function applyCliDraft(state: StudioState, target: CliItem["target"], text: string, siteId?: string): StudioState {
  if (target.kind === "product") {
    const product = state.products.find(p => p.id === target.productId && p.status !== "archived");
    if (!product) return state;
    return { ...state, products: state.products.map(p => p === product ? { ...p, [target.field]: text } : p) };
  }
  if (!siteId?.trim() || isSiteArchived(state, siteId)) return state;
  if (siteId === DEFAULT_SITE_ID) return { ...state, site: { ...state.site, [target.field]: text } };
  const site = state.sites?.find(s => s.id === siteId);
  if (!site) return state;
  return { ...state, sites: state.sites?.map(s => s === site ? { ...s, draft: { ...s.draft, [target.field]: text } } : s) };
}

export function CloudWorkbench({
  localState,
  onLocalDraft,
  session,
  onSessionChange,
  onApplyServerState,
  onToast,
  serverSnapshot,
  onServerSnapshot,
  activeSiteId,
  onRefreshCloudAccess,
  onSiteRevoked,
}: {
  localState: StudioState;
  onLocalDraft?: (update: (state: StudioState) => StudioState) => boolean;
  session: CloudSession | null;
  onSessionChange: (next: CloudSession | null) => void;
  /** U-01 round 2: last server workspace (syncComparableJson), owned by App. */
  serverSnapshot: string;
  onServerSnapshot: (serverState: StudioState | null) => void;
  onApplyServerState: (
    nextState: StudioState,
    revision: number,
    message: string,
  ) => void;
  onToast: (msg: string) => void;
  /** M2-S8: App's active site; seeds the single-site role panel. */
  activeSiteId?: string;
  /** M2-S8: re-reads GET /auth/me so siteRoles reflect the latest grants. */
  onRefreshCloudAccess?: () => Promise<void>;
  /** M2-S8: a site answered 404 SITE_NOT_FOUND; App falls back to a visible site. */
  onSiteRevoked?: (siteId: string) => void;
}) {
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [healthError, setHealthError] = useState<string>("");
  const [busy, setBusy] = useState<string>("");
  // WS1 P1-4: synchronous lock next to the busy state, so back-to-back clicks
  // before React re-renders fire at most one request. U-13: the lock belongs to
  // the cloud session generation it was taken in. After a logout, token or
  // tenant change it is stale: it no longer blocks the new session's buttons,
  // and the old request's finally cannot release a newer lock.
  type BusyLock = { key: string; guard: CloudRequestTicket };
  const busyRef = useRef<BusyLock | null>(null);
  const claimBusy = (key: string): BusyLock | null => {
    const held = busyRef.current;
    if (held && cloudRequestGuard.isCurrent(held.guard)) return null;
    const lock: BusyLock = { key, guard: cloudRequestGuard.begin() };
    busyRef.current = lock;
    setBusy(key);
    return lock;
  };
  // The handler itself installed the new session: keep holding its lock.
  const renewBusy = (lock: BusyLock) => {
    if (busyRef.current === lock) lock.guard = cloudRequestGuard.begin();
  };
  const releaseBusy = (lock: BusyLock) => {
    if (busyRef.current !== lock) return;
    busyRef.current = null;
    // Never clear a different busy key (e.g. the lock-free "logout").
    setBusy((current) => (current === lock.key ? "" : current));
  };
  // Health loading is independent of busy: handleConnectDemo awaits
  // refreshHealth() while busy === "demo". Starts true (mount effect loads it).
  const [healthLoading, setHealthLoading] = useState(true);
  const healthInFlightRef = useRef<Promise<void> | null>(null);
  const [errorBanner, setErrorBanner] = useState<string>("");
  const [conflictState, setConflictState] = useState<{
    expectedRevision: number;
    serverRevision: number;
  } | null>(null);
  const [revokeConflictPrompt, setRevokeConflictPrompt] = useState<{
    sug: SuggestionRecord;
    message: string;
  } | null>(null);

  // Auth form states
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("miko@atelier-noma.local");
  const [password, setPassword] = useState("DemoPass!2026");
  const [displayName, setDisplayName] = useState("Miko Chen");
  const [tenantName, setTenantName] = useState("Atelier Noma");

  // N3 AI Suggestion states
  const [budget, setBudget] = useState<AiBudgetInfo | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestionRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const activeProducts = localState.products.filter(
    (p) => p.status !== "archived",
  );
  const missingCopyProducts = activeProducts.filter(
    (p) => !p.description.trim() || !p.seoTitle.trim(),
  );
  const [targetScope, setTargetScope] = useState<"product" | "site">("product");
  const [selectedProductId, setSelectedProductId] = useState<string>(
    activeProducts[0]?.id ?? "",
  );
  const [productField, setProductField] = useState<"description" | "seoTitle">(
    "description",
  );
  const [siteField, setSiteField] = useState<
    "kicker" | "headline" | "description" | "cta"
  >("headline");
  const [provider, setProvider] = useState<ProviderChoice>("auto");
  const [tone, setTone] = useState("克制、真实、现代独立品牌编辑感");

  // P1-A Shopify states
  const [shopifyConn, setShopifyConn] = useState<ShopifyConnectionView | null>(
    null,
  );
  const [shopifyMappings, setShopifyMappings] = useState<
    ShopifyProductMapping[]
  >([]);
  const [shopifyWebhooks, setShopifyWebhooks] = useState<ShopifyWebhookJob[]>(
    [],
  );
  const [shopDomain, setShopDomain] = useState("atelier-noma.myshopify.com");
  const [shopToken, setShopToken] = useState("");
  const [shopWebhookSecret, setShopWebhookSecret] = useState("");
  const [shopSandbox, setShopSandbox] = useState(true);
  const [oauthAuthorizeUrl, setOauthAuthorizeUrl] = useState("");

  // P1-B Background Scheduler states
  const [scheduler, setScheduler] = useState<SchedulerConfig>({
    enabled: false,
    intervalMinutes: 60,
    lowStockThreshold: 10,
    timezone: "Asia/Shanghai",
    notifyWebhookUrl: "",
  });

  // Member management form
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<Role>("editor");
  // U-02: never pre-fill a credential; empty means "do not send a password".
  const [memberPassword, setMemberPassword] = useState("");
  const [memberPasswordError, setMemberPasswordError] = useState("");
  const memberPasswordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (
      activeProducts.length > 0 &&
      !activeProducts.some((p) => p.id === selectedProductId)
    ) {
      setSelectedProductId(activeProducts[0].id);
    }
  }, [activeProducts, selectedProductId]);

  const loadHealth = async () => {
    try {
      const h = await fetchHealth();
      setHealth(h);
      setHealthError("");
    } catch (err) {
      setHealth(null);
      setHealthError(
        err instanceof Error && err.message ? err.message : "暂未检测到双轨服务端连接",
      );
    }
  };

  const refreshHealth = (): Promise<void> => {
    if (healthInFlightRef.current) return healthInFlightRef.current;
    setHealthLoading(true);
    const run = loadHealth().finally(() => {
      healthInFlightRef.current = null;
      setHealthLoading(false);
    });
    healthInFlightRef.current = run;
    return run;
  };

  // U-13: every request takes a ticket when it starts. Logout, a token or
  // tenant change (App notes them in cloudRequestGuard synchronously) and
  // unmount make older tickets stale. Both the success and the failure path
  // check the ticket before touching any state; stale responses are dropped.
  const mountRef = useRef<object | null>(null);
  useEffect(() => {
    const mount = {};
    mountRef.current = mount;
    return () => {
      if (mountRef.current === mount) mountRef.current = null;
    };
  }, []);
  type Ticket = { guard: CloudRequestTicket; mount: object | null };
  const beginRequest = (): Ticket => ({
    guard: cloudRequestGuard.begin(),
    mount: mountRef.current,
  });
  const isLive = (t: Ticket) =>
    t.mount !== null &&
    t.mount === mountRef.current &&
    cloudRequestGuard.isCurrent(t.guard);
  const ensureLive = (t: Ticket) => {
    if (!isLive(t)) throw new StaleCloudResponseError();
  };

  const refreshTenantResources = async (activeSession: CloudSession) => {
    const ticket = beginRequest();
    try {
      const [ws, b, sugs, logs, shp, sched] = await Promise.all([
        fetchWorkspace(activeSession),
        fetchAiBudget(activeSession),
        listSuggestions(activeSession),
        listAuditLogs(activeSession),
        fetchShopifyState(activeSession),
        fetchSchedulerConfigApi(activeSession),
      ]);
      // Session moved on (logout / token / tenant / unmount): drop it.
      if (!isLive(ticket)) return;
      onServerSnapshot(ws.state);
      setBudget(b);
      setSuggestions(sugs.suggestions);
      setAuditLogs(logs.logs);
      setShopifyConn(shp.connection);
      if (shp.connection) {
        setShopDomain(shp.connection.shopDomain);
        setShopSandbox(shp.connection.sandboxMode);
      }
      setShopifyMappings(shp.mappings);
      setShopifyWebhooks(shp.webhookJobs);
      setScheduler(sched.config);
      let next: CloudSession =
        activeSession.revision === undefined
          ? {
              ...activeSession,
              tenant: ws.tenant,
              role: ws.role,
              permissions: ws.permissions,
              revision: ws.revision,
            }
          : activeSession;
      // M2-S8 (A1 L154): live siteRoles from GET /auth/me. A failure here
      // keeps the last known access rather than failing the whole refresh.
      try {
        const me = await fetchAuthMe(activeSession);
        if (!isLive(ticket)) return;
        next = mergeAuthMeIntoSession(next, me);
      } catch (meErr) {
        if (!isLive(ticket)) return;
        if (meErr instanceof CloudApiError && meErr.statusCode === 401) throw meErr;
      }
      if (next !== activeSession) onSessionChange(next);
    } catch (err) {
      // An old 401 must not log out a newer session.
      if (!isLive(ticket)) return;
      if (err instanceof CloudApiError && err.statusCode === 401) {
        onSessionChange(null);
        setErrorBanner("服务端会话已过期，请重新连接租户会话。");
      } else if (err instanceof WorkspaceRejectedError) {
        setErrorBanner(err.message);
      }
    }
  };

  useEffect(() => {
    void refreshHealth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // U-13: on a session change, only a lock its handler renewed for the new
    // session survives; a stale lock or the lock-free logout state is cleared.
    const held = busyRef.current;
    if (held && cloudRequestGuard.isCurrent(held.guard)) return;
    busyRef.current = null;
    setBusy("");
  }, [session?.token, session?.tenant.id]);

  useEffect(() => {
    if (session) {
      void refreshTenantResources(session);
    } else {
      setBudget(null);
      setSuggestions([]);
      setAuditLogs([]);
      setShopifyConn(null);
      setShopifyMappings([]);
      setShopifyWebhooks([]);
      setConflictState(null);
      onServerSnapshot(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.token, session?.tenant.id]);

  const handleConnectDemo = async () => {
    const busyLock = claimBusy("demo");
    if (!busyLock) return;
    setErrorBanner("");
    let ticket = beginRequest();
    try {
      const s = await startDemoSession();
      ensureLive(ticket);
      const ws = await fetchWorkspace(s);
      ensureLive(ticket);
      // Validate every render-required field before publishing the session;
      // a malformed reply lands in the catch below (B6) and keeps local mode.
      if (
        typeof s?.token !== "string" ||
        !s.token ||
        typeof s?.user?.displayName !== "string" ||
        typeof s?.user?.email !== "string" ||
        !ws?.tenant ||
        typeof ws.tenant.id !== "string" ||
        !ws.tenant.id ||
        typeof ws.tenant.name !== "string" ||
        !ws.tenant.name ||
        typeof ws.tenant.slug !== "string" ||
        typeof ws.role !== "string" ||
        !Object.prototype.hasOwnProperty.call(ROLE_LABELS, ws.role) ||
        !Array.isArray(ws.permissions)
      ) {
        throw new TypeError();
      }
      const enriched = await withLiveSiteRoles({
        ...s,
        tenant: ws.tenant,
        role: ws.role,
        permissions: ws.permissions,
        revision: ws.revision,
      });
      ensureLive(ticket);
      onSessionChange(enriched);
      renewBusy(busyLock);
      ticket = beginRequest(); // the new session is now current
      await refreshHealth();
      await refreshTenantResources(enriched);
      ensureLive(ticket);
      onToast(`已连接演示租户「${ws.tenant.name}」（版本 r${ws.revision}）`);
    } catch (err) {
      if (!isLive(ticket)) return;
      setErrorBanner(formatDemoConnectError(err));
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const busyLock = claimBusy("auth");
    if (!busyLock) return;
    setErrorBanner("");
    let ticket = beginRequest();
    try {
      const s =
        authMode === "register"
          ? await registerTenant({ email, password, displayName, tenantName })
          : await loginTenant({ email, password });
      ensureLive(ticket);
      const ws = await fetchWorkspace(s);
      ensureLive(ticket);
      const enriched = await withLiveSiteRoles({
        ...s,
        tenant: ws.tenant,
        role: ws.role,
        permissions: ws.permissions,
        revision: ws.revision,
      });
      ensureLive(ticket);
      onSessionChange(enriched);
      renewBusy(busyLock);
      ticket = beginRequest(); // the new session is now current
      await refreshTenantResources(enriched);
      ensureLive(ticket);
      onToast(
        authMode === "register"
          ? `已创建并连接租户「${ws.tenant.name}」`
          : `已登录租户「${ws.tenant.name}」`,
      );
    } catch (err) {
      if (!isLive(ticket)) return;
      setErrorBanner(err instanceof Error ? err.message : "认证失败");
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleLogout = async () => {
    if (!session) return;
    // Exempt from the WS1 busy lock (U-13 (b)/(d)): logout is safe to repeat and
    // stays clickable while any request, including another logout, is in flight.
    // busy is set only for aria-busy. Another handler's lock is kept unless it
    // belongs to the session being closed; that stale lock is dropped below.
    setBusy("logout");
    // Responses still in flight belong to the session being closed.
    cloudRequestGuard.noteSession(null);
    // A lock held for the closed session is now stale: drop it so its late
    // releaseBusy cannot clear "logout" and re-enable buttons mid-logout.
    if (busyRef.current && !cloudRequestGuard.isCurrent(busyRef.current.guard)) {
      busyRef.current = null;
    }
    // Taken after noteSession(null): a session set while logout is in flight
    // (e.g. another logout plus a new login) makes this ticket stale.
    const ticket = beginRequest();
    try {
      await logoutSession(session.token);
    } catch {
      // ignore
    }
    // A newer session exists: this late logout must not touch it, busy included
    // (the session-change effect already cleared this logout's busy state).
    if (!cloudRequestGuard.isCurrent(ticket.guard)) return;
    setBusy((current) => (current === "logout" && !busyRef.current ? "" : current));
    onSessionChange(null);
    onToast("已断开服务端会话，当前浏览器本地数据保持完整");
  };

  const handleMigratePush = async () => {
    if (!session) return;
    const busyLock = claimBusy("migrate");
    if (!busyLock) return;
    setErrorBanner("");
    setConflictState(null);
    const ticket = beginRequest();
    try {
      // He Option B (A1 L93/L152): every local upload names its destination
      // site and the live revision the operator confirmed. Declining sends no
      // write; a stale revision comes back as 409 VERSION_CONFLICT.
      const detail = await fetchSiteDetail(session, DEFAULT_SITE_ID);
      ensureLive(ticket);
      const expectedRevision = detail.siteRevision;
      const approved = window.confirm(
        `确认将当前本地站点数据上传到默认站点（预期站点版本 r${expectedRevision}）？`,
      );
      ensureLive(ticket);
      if (!approved) return;
      const uploaded = await migrateLocalBackupToServer(session, localState, undefined, undefined, {
        destinationSiteId: DEFAULT_SITE_ID,
        expectedRevision,
        confirmed: true,
      });
      ensureLive(ticket);
      const res = await fetchWorkspace(session);
      ensureLive(ticket);
      const nextSession = { ...session, revision: res.revision };
      onSessionChange(nextSession);
      onServerSnapshot(res.state);
      // Role 1 R3 item 1: the confirmed upload only wrote site-default's draft,
      // so local sibling drafts, siteMetadata and catalog edits stay untouched;
      // only the session revision and the server snapshot follow the server.
      await refreshTenantResources(nextSession);
      ensureLive(ticket);
      onToast(
        `已将本地站点数据上传到默认站点` +
          (uploaded.siteRevision !== undefined ? `（站点版本 r${uploaded.siteRevision}）` : ""),
      );
    } catch (err) {
      if (!isLive(ticket)) return;
      if (isVersionConflict(err)) {
        setErrorBanner(
          `默认站点的版本已变化，本次未上传任何内容；请重新确认最新版本后再上传`,
        );
      } else {
        setErrorBanner(err instanceof Error ? err.message : "本地数据迁入失败");
      }
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handlePullFromServer = async () => {
    if (!session) return;
    const busyLock = claimBusy("pull");
    if (!busyLock) return;
    setErrorBanner("");
    setConflictState(null);
    const ticket = beginRequest();
    try {
      const ws = await fetchWorkspace(session);
      ensureLive(ticket);
      const nextSession = { ...session, revision: ws.revision };
      onSessionChange(nextSession);
      onServerSnapshot(ws.state);
      onApplyServerState(
        ws.state,
        ws.revision,
        `已拉取服务端工作区版本 r${ws.revision}`,
      );
      await refreshTenantResources(nextSession);
    } catch (err) {
      if (!isLive(ticket)) return;
      setErrorBanner(
        err instanceof Error ? err.message : "拉取服务端工作区失败",
      );
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleSyncToServer = async () => {
    if (!session) return;
    const expectedRev = session.revision ?? 1;
    const busyLock = claimBusy("sync");
    if (!busyLock) return;
    setErrorBanner("");
    setConflictState(null);
    const ticket = beginRequest();
    try {
      const res = await pushWorkspace(
        session,
        localState,
        expectedRev,
        "workspace.v1.synced_from_ui",
      );
      ensureLive(ticket);
      const nextSession = { ...session, revision: res.revision };
      onSessionChange(nextSession);
      onServerSnapshot(res.state);
      await refreshTenantResources(nextSession);
      ensureLive(ticket);
      onToast(`已同步到服务端版本 r${res.revision}`);
    } catch (err) {
      if (!isLive(ticket)) return;
      if (err instanceof CloudApiError && err.code === "VERSION_CONFLICT") {
        setConflictState({
          expectedRevision: expectedRev,
          serverRevision: err.currentRevision ?? expectedRev + 1,
        });
      } else {
        setErrorBanner(err instanceof Error ? err.message : "同步服务端失败");
      }
    } finally {
      releaseBusy(busyLock);
    }
  };

  const currentFactPreview = (): { label: string; value: string } => {
    if (targetScope === "product") {
      const prod = activeProducts.find((p) => p.id === selectedProductId);
      if (!prod) return { label: "未选择商品", value: "" };
      const fieldName =
        productField === "description" ? "商品描述" : "SEO 标题";
      return {
        label: `${prod.name} · ${fieldName}`,
        value: prod[productField] || "（当前为空）",
      };
    }
    return {
      label: `独立站 · ${SITE_FIELD_LABELS[siteField]}`,
      value: localState.site[siteField] || "（当前为空）",
    };
  };

  // A1r2 F2-S2: one selector for this form; the single and batch buttons
  // submit through it ("single" / "batch"), and only batch locks it.
  const models = useGenerationModelSelector(session);
  const modelFieldId = useId();
  const cli = models.snapshot.mode === "cli";
  const cloudReady = !healthError && health?.ok !== false &&
    (models.snapshot.mode === "legacy" || models.snapshot.mode === "a1");
  const customGeneration = useCustomGeneration(cloudReady ? session : null, targetScope === "product" ? "products" : "site");
  const custom = cli ? null : customGeneration;
  const singleBlocked = custom?.active ? custom.blocked : !canSubmitFor(models.snapshot, "single");
  const batchBlocked = custom?.active ? custom.batchBlocked : !canSubmitFor(models.snapshot, "batch");

  // M2-S8 (A1 L158, Q1 = A): site AI targets one visible site.
  const visibleSites = session ? listVisibleCloudSites(session, localState) : [];
  const [aiSiteId, setAiSiteId] = useState<string>(DEFAULT_SITE_ID);
  const selectedAiSiteId = visibleSites.some((s) => s.id === aiSiteId)
    ? aiSiteId
    : (visibleSites[0]?.id ?? DEFAULT_SITE_ID);
  const isLocallyArchived = (siteId: string) =>
    Boolean(localState.sites?.find((s) => s.id === siteId)?.archived);
  const siteCaps = (siteId: string) =>
    session
      ? resolveSiteCapabilities(session, siteId, {
          site: {
            id: siteId,
            name: "",
            slug: "",
            lifecycleStatus: isLocallyArchived(siteId) ? "archived" : "active",
          },
        })
      : null;
  const canGenerateSelectedSiteAi = Boolean(
    siteCaps(selectedAiSiteId)?.canGenerateSiteAi,
  );
  const [siteAiError, setSiteAiError] = useState<{
    view: CloudRoleErrorView;
    retry: () => void;
  } | null>(null);
  // M2-S8: members seen through upsertMember in this session, plus the signed-in
  // user, so the role panel can show emails and apply anti-lockout by role.
  const memberCacheKey = session ? `${session.tenant.id}:${session.user.id}` : "";
  const [memberCache, setMemberCache] = useState<{
    key: string;
    members: Record<string, KnownTenantMember>;
  }>({ key: "", members: {} });
  const knownMembers = useMemo<Record<string, KnownTenantMember>>(() => {
    if (!session) return {};
    const cached = memberCache.key === memberCacheKey ? memberCache.members : {};
    return {
      ...cached,
      [session.user.id]: {
        email: session.user.email,
        displayName: session.user.displayName || undefined,
        role: session.role,
      },
    };
  }, [session, memberCache, memberCacheKey]);
  // M2-S8: explicit refresh after a site AI conflict or permission change:
  // reload suggestions, then re-read GET /auth/me. Never runs on its own.
  const refreshSiteAi = () => {
    setSiteAiError(null);
    if (!session) return;
    void (async () => {
      await refreshTenantResources(session);
      await onRefreshCloudAccess?.();
    })().catch((err: unknown) => {
      setSiteAiError({ view: formatCloudRoleError(err, "site"), retry: refreshSiteAi });
    });
  };

  const productItem = (p: typeof activeProducts[number], field: typeof productField): CliItem => ({
    label: p.name, target: { kind: "product", productId: p.id, field },
    draft: { name: p.name, category: p.category },
  });
  const cliProduct = activeProducts.find(p => p.id === selectedProductId);
  const cliItems: CliItem[] = targetScope === "site"
    ? canGenerateSelectedSiteAi ? [{ label: selectedAiSiteId, target: { kind: "site", field: siteField } }] : []
    : cliProduct ? [productItem(cliProduct, productField)] : [];

  const handleGenerateSuggestion = (e: FormEvent) => {
    e.preventDefault();
    if (models.snapshot.mode === "cli" || (targetScope === "site" && !canGenerateSelectedSiteAi)) return;
    const target: SuggestionTarget =
      targetScope === "product"
        ? {
            kind: "product",
            productId: selectedProductId,
            field: productField,
          }
        : {
            kind: "site",
            field: siteField,
            siteId: selectedAiSiteId,
          };
    void runGenerateSuggestion(target);
  };

  // M2-S8: the target is captured so an explicit retry replays the same request.
  const runGenerateSuggestion = async (target: SuggestionTarget) => {
    if (!session) return;
    const busyLock = claimBusy("generate");
    if (!busyLock) return;
    setErrorBanner("");
    const ticket = beginRequest();
    try {
      setSiteAiError(null);
      const res = custom?.active
        ? await custom.submit({ target, tone, language: "zh-CN" }, () => isLive(ticket))
        : submitValue(
        await models.controller.submit(
          (model, routeProvider) =>
            generateSuggestion(session, {
              target,
              provider: routeProvider ?? provider,
              ...model,
              tone,
              language: "zh-CN",
            }),
          "single",
        ),
      );
      if (res === null) return;
      ensureLive(ticket);
      await refreshTenantResources(session);
      ensureLive(ticket);
      onToast(
        `已生成待审核建议（模型：${res.suggestion.generatedBy}），采纳前不会改动商品或站点事实`,
      );
    } catch (err) {
      if (!isLive(ticket)) return;
      if (target.kind === "site") {
        // M2-S8: canonical site copy only, never err.message or the site ID.
        const view = formatCloudRoleError(err, "site");
        if (view.siteRevoked) onSiteRevoked?.(target.siteId ?? DEFAULT_SITE_ID);
        setSiteAiError({
          view,
          retry: () => {
            setSiteAiError(null);
            void runGenerateSuggestion(target);
          },
        });
      } else {
        setErrorBanner(err instanceof Error ? err.message : "文案建议生成失败");
      }
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleBatchGenerateMissing = async (resume?: { productsApproved: boolean }) => {
    if (!session || models.snapshot.mode === "cli") return;
    const busyLock = claimBusy("batch-ai");
    if (!busyLock) return;
    setErrorBanner("");
    const ticket = beginRequest();
    try {
      if (custom?.active) {
        const batch = await custom.submitBatch(tone, () => isLive(ticket), resume);
        if (!batch || !isLive(ticket)) return;
        if (batch.items.length) {
          const ids = new Set(batch.items.map(item => item.id));
          setSuggestions(old => [...batch.items, ...old.filter(item => !ids.has(item.id))]);
        }
        if (batch.state === "completed") {
          await refreshTenantResources(session);
          ensureLive(ticket);
          onToast(batch.createdCount ? `已批量生成 ${batch.createdCount} 条候选文案建议，请在下方队列逐条审核采纳`
            : "当前云端工作区所有活跃商品均已具备描述与 SEO 标题");
        }
        return;
      }
      const res = submitValue(
        await models.controller.submit(
          (model, routeProvider) =>
            batchGenerateSuggestions(session, {
              provider: routeProvider ?? provider,
              ...model,
              fields: ["description", "seoTitle"],
              tone,
              language: "zh-CN",
            }),
          "batch",
        ),
      );
      if (res === null) return;
      ensureLive(ticket);
      await refreshTenantResources(session);
      ensureLive(ticket);
      onToast(
        res.createdCount > 0
          ? `已批量生成 ${res.createdCount} 条候选文案建议，请在下方队列逐条审核采纳`
          : "当前云端工作区所有活跃商品均已具备描述与 SEO 标题",
      );
    } catch (err) {
      if (!isLive(ticket)) return;
      setErrorBanner(
        err instanceof Error ? err.message : "批量生成候选文案失败",
      );
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleSuggestionAction = async (
    sug: SuggestionRecord,
    action: "accept" | "reject" | "revoke",
    force = false,
  ) => {
    if (!session) return;
    const busyLock = claimBusy(`${action}-${sug.id}`);
    if (!busyLock) return;
    setErrorBanner("");
    const ticket = beginRequest();
    if (sug.target.kind === "site") setSiteAiError(null);
    try {
      const res = await actOnSuggestion(session, sug.id, action, { force });
      ensureLive(ticket);
      let activeSession = session;
      const siblingSiteId =
        sug.target.kind === "site" &&
        sug.target.siteId !== undefined &&
        sug.target.siteId !== DEFAULT_SITE_ID
          ? sug.target.siteId
          : null;
      if (res.workspace) {
        // P0-A 强读回校验：独立向服务端 GET /workspace 二次读回核对逐字节一致性，通过后才展示成功提示！
        const verifiedWs = await fetchWorkspace({
          ...session,
          revision: res.workspace.revision,
        });
        ensureLive(ticket);
        // M2-S8 (A1 L158): a sibling site's copy lives in its own draft.
        let actualVal: string | undefined;
        if (siblingSiteId !== null && sug.target.kind === "site") {
          const detail = await fetchSiteDetail(session, siblingSiteId);
          ensureLive(ticket);
          const draftValue = (detail.draft as unknown as Record<string, unknown>)[
            sug.target.field
          ];
          actualVal = typeof draftValue === "string" ? draftValue : undefined;
        } else {
          actualVal = readTargetValueFromState(verifiedWs.state, sug.target);
        }
        const expectedVal =
          action === "accept" ? sug.content : (sug.previousValue ?? "");
        if (actualVal !== expectedVal) {
          throw new Error(
            "文案变更读回校验未通过：服务端保存结果与预期内容不一致，本地数据未变更。请重新打开此页，在候选建议审核队列中核对状态。",
          );
        }
        activeSession = { ...session, revision: verifiedWs.revision };
        onSessionChange(activeSession);
        onServerSnapshot(verifiedWs.state);
        setRevokeConflictPrompt(null);
        onApplyServerState(
          verifiedWs.state,
          verifiedWs.revision,
          action === "accept"
            ? `已采纳文案建议并通过读回校验（工作区 r${verifiedWs.revision}）`
            : `已撤销采纳并逐字节恢复原文本（工作区 r${verifiedWs.revision}）`,
        );
      } else {
        onToast("已驳回该条文案建议");
      }
      await refreshTenantResources(activeSession);
    } catch (err) {
      if (!isLive(ticket)) return;
      if (sug.target.kind === "site") {
        // M2-S8: canonical site copy only, never err.message or the site ID.
        const view = formatCloudRoleError(err, "site");
        if (view.siteRevoked) onSiteRevoked?.(sug.target.siteId ?? DEFAULT_SITE_ID);
        if (err instanceof CloudApiError && err.code === "REVOKE_CONFLICT") {
          setRevokeConflictPrompt({ sug, message: view.message });
        } else {
          setSiteAiError({
            view,
            retry: () => {
              setSiteAiError(null);
              void handleSuggestionAction(sug, action, force);
            },
          });
        }
      } else if (err instanceof CloudApiError && err.code === "REVOKE_CONFLICT") {
        setRevokeConflictPrompt({
          sug,
          message: err.message,
        });
      } else {
        setErrorBanner(
          err instanceof Error ? err.message : "操作建议状态失败",
        );
      }
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleToggleCircuit = async () => {
    if (!session || !budget) return;
    const busyLock = claimBusy("budget");
    if (!busyLock) return;
    setErrorBanner("");
    const ticket = beginRequest();
    try {
      await updateAiBudget(session, {
        aiCircuitOpen: !budget.aiCircuitOpen,
      });
      ensureLive(ticket);
      await refreshTenantResources(session);
      ensureLive(ticket);
      onToast(
        !budget.aiCircuitOpen
          ? "已开启租户 AI 成本熔断开关"
          : "已关闭熔断开关，恢复 AI 建议生成",
      );
    } catch (err) {
      if (!isLive(ticket)) return;
      setErrorBanner(err instanceof Error ? err.message : "更新熔断开关失败");
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleSaveShopifyConn = async (e: FormEvent) => {
    e.preventDefault();
    if (!session) return;
    const busyLock = claimBusy("shopify-save");
    if (!busyLock) return;
    setErrorBanner("");
    const ticket = beginRequest();
    try {
      const res = await saveShopifyConnectionApi(session, {
        shopDomain,
        accessToken: shopToken.trim() || undefined,
        webhookSecret: shopWebhookSecret.trim() || undefined,
        sandboxMode: shopSandbox,
      });
      ensureLive(ticket);
      setShopifyConn(res.connection);
      setShopToken("");
      setShopWebhookSecret("");
      await refreshTenantResources(session);
      ensureLive(ticket);
      onToast(
        res.connection.sandboxMode
          ? `已保存 Shopify 沙箱模拟店铺连接（${res.connection.shopDomain}）`
          : `已加密保存 Shopify 店铺凭据（${res.connection.shopDomain}）`,
      );
    } catch (err) {
      if (!isLive(ticket)) return;
      setErrorBanner(
        err instanceof Error ? err.message : "保存 Shopify 连接失败",
      );
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleGenerateOAuthUrl = async () => {
    if (!session) return;
    const busyLock = claimBusy("shopify-oauth");
    if (!busyLock) return;
    setErrorBanner("");
    const ticket = beginRequest();
    try {
      const res = await startShopifyOAuthApi(session, shopDomain);
      ensureLive(ticket);
      setOauthAuthorizeUrl(res.authorizeUrl);
      onToast("已生成 Shopify OAuth 2.0 授权跳转链接");
    } catch (err) {
      if (!isLive(ticket)) return;
      setErrorBanner(
        err instanceof Error ? err.message : "生成 OAuth 链接失败",
      );
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleShopifyPull = async () => {
    if (!session) return;
    const busyLock = claimBusy("shopify-pull");
    if (!busyLock) return;
    setErrorBanner("");
    const ticket = beginRequest();
    try {
      const res = await pullShopifyCatalogApi(session);
      ensureLive(ticket);
      const nextSession = { ...session, revision: res.workspace.revision };
      onSessionChange(nextSession);
      onServerSnapshot(res.workspace.state);
      setShopifyMappings(res.mappings);
      onApplyServerState(
        res.workspace.state,
        res.workspace.revision,
        `Shopify 拉取完成：新增 ${res.importedCount} 件 · 更新 ${res.updatedCount} 件 · 冲突保护 ${res.conflictCount} 件`,
      );
      await refreshTenantResources(nextSession);
    } catch (err) {
      if (!isLive(ticket)) return;
      setErrorBanner(
        err instanceof Error ? err.message : "从 Shopify 拉取商品失败",
      );
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleShopifyPush = async () => {
    if (!session) return;
    const busyLock = claimBusy("shopify-push");
    if (!busyLock) return;
    setErrorBanner("");
    const ticket = beginRequest();
    try {
      const res = await pushShopifyCatalogApi(session);
      ensureLive(ticket);
      setShopifyMappings(res.mappings);
      await refreshTenantResources(session);
      ensureLive(ticket);
      onToast(
        `已推送 ${res.pushedCount} 件已审核商品至 Shopify（跳过未审核商品 ${res.skippedNotReadyCount} 件）`,
      );
    } catch (err) {
      if (!isLive(ticket)) return;
      setErrorBanner(
        err instanceof Error ? err.message : "推送商品至 Shopify 失败",
      );
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleSimulateRemoteConflict = async () => {
    if (!session) return;
    const busyLock = claimBusy("shopify-sim");
    if (!busyLock) return;
    setErrorBanner("");
    const ticket = beginRequest();
    try {
      const targetProd =
        localState.products.find((p) => p.sku === "AST-TOTE-001") ??
        activeProducts[0];
      if (!targetProd) return;
      await simulateShopifyRemoteEditApi(session, {
        sku: targetProd.sku,
        priceCents: targetProd.priceCents + 1500,
        stock: Math.max(1, targetProd.stock - 3),
      });
      ensureLive(ticket);
      onToast(
        `已在沙箱远端修改 ${targetProd.sku} 价格与库存；点击「从 Shopify 拉取」即可触发字段级冲突对比`,
      );
    } catch (err) {
      if (!isLive(ticket)) return;
      setErrorBanner(err instanceof Error ? err.message : "模拟远端变更失败");
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleResolveShopifyConflict = async (
    localProductId: string,
    strategy: "keep_local" | "accept_remote",
  ) => {
    if (!session) return;
    const busyLock = claimBusy(`conflict-${strategy}-${localProductId}`);
    if (!busyLock) return;
    setErrorBanner("");
    const ticket = beginRequest();
    try {
      const res = await resolveShopifyConflictApi(
        session,
        localProductId,
        strategy,
      );
      ensureLive(ticket);
      const nextSession = { ...session, revision: res.workspace.revision };
      onSessionChange(nextSession);
      onServerSnapshot(res.workspace.state);
      setShopifyMappings(res.mappings);
      onApplyServerState(
        res.workspace.state,
        res.workspace.revision,
        strategy === "accept_remote"
          ? "已采用 Shopify 远端字段版本并解除冲突"
          : "已保留本地修改版本并标记待下次推送",
      );
      await refreshTenantResources(nextSession);
    } catch (err) {
      if (!isLive(ticket)) return;
      setErrorBanner(err instanceof Error ? err.message : "裁决同步冲突失败");
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleRetryWebhook = async (jobId: string) => {
    if (!session) return;
    const busyLock = claimBusy(`wh-${jobId}`);
    if (!busyLock) return;
    setErrorBanner("");
    const ticket = beginRequest();
    try {
      const res = await retryShopifyWebhookJobApi(session, jobId);
      ensureLive(ticket);
      const nextSession = { ...session, revision: res.workspace.revision };
      onSessionChange(nextSession);
      onServerSnapshot(res.workspace.state);
      onApplyServerState(
        res.workspace.state,
        res.workspace.revision,
        "Webhook 任务重试成功并已更新工作区",
      );
      await refreshTenantResources(nextSession);
    } catch (err) {
      if (!isLive(ticket)) return;
      setErrorBanner(err instanceof Error ? err.message : "Webhook 重试失败");
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleSaveScheduler = async (e: FormEvent) => {
    e.preventDefault();
    if (!session) return;
    const busyLock = claimBusy("sched-save");
    if (!busyLock) return;
    setErrorBanner("");
    const ticket = beginRequest();
    try {
      const res = await saveSchedulerConfigApi(session, {
        enabled: scheduler.enabled,
        intervalMinutes: scheduler.intervalMinutes,
        lowStockThreshold: scheduler.lowStockThreshold,
        timezone: scheduler.timezone,
        notifyWebhookUrl: scheduler.notifyWebhookUrl?.trim() || undefined,
      });
      ensureLive(ticket);
      setScheduler(res.config);
      onToast(
        res.config.enabled
          ? `已开启服务端后台定时巡检（每 ${res.config.intervalMinutes} 分钟，低库存阈值 < ${res.config.lowStockThreshold}）`
          : "已保存服务端巡检配置（当前定时开关关闭）",
      );
    } catch (err) {
      if (!isLive(ticket)) return;
      setErrorBanner(err instanceof Error ? err.message : "保存调度配置失败");
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleRunServerSchedulerNow = async () => {
    if (!session) return;
    const busyLock = claimBusy("sched-run");
    if (!busyLock) return;
    setErrorBanner("");
    const ticket = beginRequest();
    try {
      const res = await triggerServerAutomationNowApi(session);
      ensureLive(ticket);
      const nextSession = { ...session, revision: res.workspace.revision };
      onSessionChange(nextSession);
      onServerSnapshot(res.workspace.state);
      setScheduler(res.config);
      onApplyServerState(
        res.workspace.state,
        res.workspace.revision,
        `云端巡检完成：${res.summary}`,
      );
      await refreshTenantResources(nextSession);
    } catch (err) {
      if (!isLive(ticket)) return;
      setErrorBanner(err instanceof Error ? err.message : "执行云端巡检失败");
    } finally {
      releaseBusy(busyLock);
    }
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!session) return;
    const built = buildMemberUpsertInput({
      email: memberEmail,
      role: memberRole,
      password: memberPassword,
    });
    if (!built.ok) {
      if (built.field === "password") setMemberPasswordError(built.error);
      return;
    }
    setMemberPasswordError("");
    const busyLock = claimBusy("member");
    if (!busyLock) return;
    setErrorBanner("");
    const ticket = beginRequest();
    try {
      const res = await upsertMember(session, built.input);
      ensureLive(ticket);
      setMemberCache((prev) => ({
        key: memberCacheKey,
        members: {
          ...(prev.key === memberCacheKey ? prev.members : {}),
          [res.member.userId]: {
            email: res.member.email,
            displayName: res.member.displayName || undefined,
            role: res.member.role,
          },
        },
      }));
      setMemberEmail("");
      setMemberPassword("");
      await refreshTenantResources(session);
      ensureLive(ticket);
      onToast(
        `已将成员 ${res.member.email} 设为 ${ROLE_LABELS[res.member.role]}（成员 ID：${res.member.userId}）`,
      );
    } catch (err) {
      if (!isLive(ticket)) return;
      const passwordError = memberPasswordErrorFromApi(err);
      if (passwordError) {
        setMemberPasswordError(passwordError);
        memberPasswordRef.current?.focus();
      } else {
        setErrorBanner(err instanceof Error ? err.message : "成员权限设置失败");
      }
    } finally {
      releaseBusy(busyLock);
    }
  };

  const describeTarget = (target: SuggestionTarget): string => {
    if (target.kind === "product") {
      const p = localState.products.find(
        (item) => item.id === target.productId,
      );
      const pName = p ? `${p.name} (${p.sku})` : target.productId;
      return `商品 · ${pName} · ${target.field === "description" ? "详情描述" : "SEO 标题"}`;
    }
    return `站点 · ${SITE_FIELD_LABELS[target.field]}`;
  };

  const factInfo = currentFactPreview();
  const canManageTenant = Boolean(
    session?.permissions.includes("tenant:manage"),
  );
  const canAcceptAi = Boolean(session?.permissions.includes("ai:accept"));
  const canSyncChannel = Boolean(
    session?.permissions.includes("channel:sync"),
  );
  const canRunAutomation = Boolean(
    session?.permissions.includes("automation:run"),
  );
  // U-01 round 2: same comparison the catalog approve uses.
  const hasUnsyncedLocalDiff = Boolean(
    session &&
      serverSnapshot &&
      hasUnsyncedLocalChanges(localState, serverSnapshot),
  );
  const conflictMappings = shopifyMappings.filter(
    (m) => m.syncStatus === "conflict" && m.conflict,
  );

  return (
    <div className="cloud-workbench" data-testid="cloud-workbench">
      <div className="page-header">
        <div>
          <div className="eyebrow">
            双轨 · 多模型 · Shopify
          </div>
          <h1>云端同步、AI 内容与外部渠道连接器</h1>
          <p>
            双轨模块化单体架构：既可纯浏览器离线运行，也可连接 Node + SQLite /
            PostgreSQL 服务端，启用多模型可逆文案审核、后台定时巡检与 Shopify
            商品库存双向同步。
          </p>
        </div>
        <div className="page-header-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => {
              const { csv, exportedCount } = exportShopifyCsv(localState);
              downloadShopifyCsvFile("businesshub-shopify-products.csv", csv);
              onToast(`已导出 ${exportedCount} 件商品的 Shopify 官方标准 CSV`);
            }}
          >
            导出 Shopify 标准 CSV
          </button>
          <button
            type="button"
            className="button button-secondary"
            disabled={healthLoading}
            aria-busy={healthLoading ? "true" : undefined}
            onClick={() => void refreshHealth()}
          >
            刷新服务状态
          </button>
        </div>
      </div>

      {/* 服务端健康与模型适配器就绪面板 */}
      <section
        className="card cloud-health-card"
        aria-label="服务端与模型接口状态"
      >
        <div className="card-heading">
          <div>
            <div className="eyebrow">服务端与模型接口</div>
            <h2>模块化单体与三方大模型网关状态</h2>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {health?.appEnv && (
              <span className="status-chip status-neutral">
                运行档位：{health.appEnv === "production" ? "生产安全档" : "开发调试档"}
              </span>
            )}
            <span
              className={`status-chip ${health?.ok ? "chip-ready" : "chip-draft"}`}
              data-testid="server-health-badge"
            >
              {health?.ok
                ? `服务端已就绪 (${health.driver.toUpperCase()})`
                : "纯本地轨道运行中"}
            </span>
          </div>
        </div>

        <div
          className="cloud-health-result"
          aria-busy={healthLoading ? "true" : undefined}
        >
          {healthLoading && <SkeletonRegion lines={2} />}
          {health ? (
            <div className="provider-badge-grid">
              {(["openai", "anthropic", "gemini", "mock"] as const).map((pid) => {
                const info = health.providers[pid];
                return (
                  <div
                    key={pid}
                    className="provider-pill-card"
                    data-testid={`provider-card-${pid}`}
                  >
                    <div className="provider-pill-top">
                      <strong>{PROVIDER_LABELS[pid]}</strong>
                      <span
                        className={`status-chip ${info.configured ? "chip-ready" : "chip-review"}`}
                      >
                        {pid === "mock"
                          ? info.configured
                            ? "开发可用"
                            : "生产已禁用"
                          : info.configured
                            ? "密钥已配置"
                            : "待配环境变量"}
                      </span>
                    </div>
                    <span className="provider-model-hint">
                      默认模型：{info.defaultModel} · 提示词版本：
                      {health.promptVersion}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : healthLoading ? null : (
            <p className="cloud-muted-note" role="status">
              {healthError ||
                "当前未连接后端进程，商品、门面视觉与本地自动化功能仍可在浏览器完整使用。"}
            </p>
          )}
        </div>
        <p className="cloud-security-note">
          安全边界：所有模型密钥与 Shopify Admin Token 均在 <code>server/</code>{" "}
          进程环境变量或 AES-256-GCM 加密列中隔离存储，前端与审计日志零明文暴露。
        </p>
      </section>

      {errorBanner && (
        <div
          className="card cloud-error-banner"
          role="alert"
          data-testid="cloud-error-banner"
        >
          <strong>操作提示：</strong> {errorBanner}
        </div>
      )}

      {revokeConflictPrompt && (
        <div
          className="card cloud-conflict-banner"
          role="alert"
          data-testid="revoke-conflict-banner"
        >
          <div>
            <strong>检测到乱序回退冲突</strong>
            <p>{revokeConflictPrompt.message}</p>
          </div>
          <div className="modal-actions">
            {revokeConflictPrompt.sug.target.kind === "site" && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  setRevokeConflictPrompt(null);
                  refreshSiteAi();
                }}
              >
                刷新站点权限与建议
              </button>
            )}
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setRevokeConflictPrompt(null)}
            >
              取消回退（保留当前最新文本）
            </button>
            <button
              type="button"
              className="button button-primary"
              disabled={Boolean(busy)}
              aria-busy={busy === `revoke-${revokeConflictPrompt.sug.id}` ? "true" : undefined}
              onClick={() =>
                void handleSuggestionAction(
                  revokeConflictPrompt.sug,
                  "revoke",
                  true,
                )
              }
            >
              强制恢复到该条采纳前原文
            </button>
          </div>
        </div>
      )}

      {conflictState && (
        <div
          className="card cloud-conflict-banner"
          role="alert"
          data-testid="cloud-conflict-banner"
        >
          <div>
            <strong>检测到多端版本冲突（409 VERSION_CONFLICT）</strong>
            <p>
              本地同步基准为 <code>r{conflictState.expectedRevision}</code>
              ，但服务端已被推进至 <code>r{conflictState.serverRevision}</code>
              。为防止静默覆盖他人成果，本次写入已拦截。请选择处理方式：
            </p>
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="button button-secondary"
              disabled={Boolean(busy)}
              aria-busy={busy === "pull" ? "true" : undefined}
              onClick={handlePullFromServer}
            >
              拉取服务端最新版本 (r{conflictState.serverRevision})
            </button>
            {canManageTenant && (
              <button
                type="button"
                className="button button-primary"
                disabled={Boolean(busy)}
                aria-busy={busy === "migrate" ? "true" : undefined}
                onClick={handleMigratePush}
              >
                以当前本地数据覆盖迁入
              </button>
            )}
          </div>
        </div>
      )}

      {!session ? (
        <section className="card cloud-auth-card" aria-label="租户连接与登录">
          <div className="card-heading">
            <div>
              <div className="eyebrow">租户会话</div>
              <h2>连接商家租户工作区</h2>
            </div>
            {health?.demoSessionEnabled !== false && (
              <button
                type="button"
                className="button button-primary"
                disabled={Boolean(busy)}
                aria-busy={busy === "demo" ? "true" : undefined}
                onClick={handleConnectDemo}
              >
                <BusyLabel busy={busy === "demo"} idle="一键连接本地演示租户" active="连接中…" />
              </button>
            )}
          </div>
          {(busy === "demo" || busy === "auth") && <SkeletonRegion lines={2} />}

          <div className="cloud-auth-tabs" role="tablist" aria-label="认证方式">
            <button
              type="button"
              role="tab"
              aria-selected={authMode === "login"}
              className={`button ${authMode === "login" ? "button-primary" : "button-secondary"}`}
              onClick={() => setAuthMode("login")}
            >
              登录已有租户
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authMode === "register"}
              className={`button ${authMode === "register" ? "button-primary" : "button-secondary"}`}
              onClick={() => setAuthMode("register")}
            >
              注册新商家租户
            </button>
          </div>

          <form className="cloud-form-grid" onSubmit={handleAuthSubmit}>
            <label>
              <span>邮箱账号</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label>
              <span>登录密码（至少 8 位）</span>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {authMode === "register" && (
              <>
                <label>
                  <span>操作人姓名</span>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </label>
                <label>
                  <span>新商家租户名称</span>
                  <input
                    type="text"
                    required
                    value={tenantName}
                    onChange={(e) => setTenantName(e.target.value)}
                  />
                </label>
              </>
            )}
            <div className="cloud-form-actions">
              <button
                type="submit"
                className="button button-secondary"
                disabled={Boolean(busy)}
                aria-busy={busy === "auth" ? "true" : undefined}
              >
                {authMode === "register" ? "创建租户并登录" : "登录服务端"}
              </button>
            </div>
          </form>
        </section>
      ) : (
        <>
          <section className="card cloud-sync-card" aria-label="双轨工作区同步">
            <div className="card-heading">
              <div>
                <div className="eyebrow">已连接云端租户</div>
                <h2>
                  {session.tenant.name}（<code>{session.tenant.slug}</code>）
                </h2>
                <p className="cloud-muted-note">
                  当前账号：{session.user.displayName} ({session.user.email}) ·
                  角色：
                  <strong>{ROLE_LABELS[session.role]}</strong> · 服务端基准版本：
                  <strong className="cloud-revision-count" data-testid="cloud-revision-badge">
                    r{session.revision ?? 1}
                  </strong>
                  {hasUnsyncedLocalDiff && (
                    <span
                      className="status-chip status-warning"
                      style={{ marginLeft: 8 }}
                      data-testid="unsynced-diff-badge"
                    >
                      本地有未同步改动
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                className="button button-secondary"
                aria-busy={busy === "logout" ? "true" : undefined}
                onClick={handleLogout}
              >
                断开云端会话
              </button>
            </div>

            <div className="cloud-sync-actions">
              <button
                type="button"
                className="button button-primary"
                aria-busy={busy === "sync" ? "true" : undefined}
                disabled={Boolean(busy)}
                onClick={handleSyncToServer}
              >
                同步当前改动到服务端
              </button>
              <button
                type="button"
                className="button button-secondary"
                aria-busy={busy === "pull" ? "true" : undefined}
                disabled={Boolean(busy)}
                onClick={handlePullFromServer}
              >
                从服务端拉取最新工作区
              </button>
              {canManageTenant && (
                <button
                  type="button"
                  className="button button-secondary"
                  aria-busy={busy === "migrate" ? "true" : undefined}
                  disabled={Boolean(busy)}
                  onClick={handleMigratePush}
                >
                  将当前本地数据迁入服务端
                </button>
              )}
            </div>
          </section>

          {/* P1-A 外部平台连接器：Shopify 垂直切片 */}
          <section
            className="card shopify-connector-card"
            aria-label="Shopify 平台连接器"
            data-testid="shopify-connector-panel"
          >
            <div className="card-heading">
              <div>
                <div className="eyebrow">外部渠道 · Shopify</div>
                <h2>Shopify 店铺双向同步连接器</h2>
                <p className="cloud-muted-note">
                  支持真实 Shopify Custom App Token / OAuth 2.0 授权，或开启「沙箱模拟店铺」离线演练拉取、已审核商品推送、字段级冲突裁决与 Webhook 幂等重试。
                </p>
              </div>
              <span
                className={`status-chip ${
                  shopifyConn
                    ? shopifyConn.sandboxMode
                      ? "status-warning"
                      : "status-success"
                    : "status-neutral"
                }`}
                data-testid="shopify-status-badge"
              >
                {shopifyConn
                  ? shopifyConn.sandboxMode
                    ? `沙箱模拟店铺 · ${shopifyConn.shopDomain}`
                    : `已连接真实店铺 · ${shopifyConn.shopDomain}`
                  : "未配置连接"}
              </span>
            </div>

            {canSyncChannel && (
              <form
                className="cloud-form-grid"
                onSubmit={handleSaveShopifyConn}
              >
                <label>
                  <span>Shopify 店铺域名</span>
                  <input
                    type="text"
                    aria-label="Shopify 店铺域名"
                    required
                    placeholder="brand-store.myshopify.com"
                    value={shopDomain}
                    onChange={(e) => setShopDomain(e.target.value)}
                  />
                </label>
                <label>
                  <span>连接运行模式</span>
                  <select
                    aria-label="Shopify 连接模式"
                    value={shopSandbox ? "sandbox" : "live"}
                    onChange={(e) =>
                      setShopSandbox(e.target.value === "sandbox")
                    }
                  >
                    <option value="sandbox">
                      沙箱模拟店铺（本地安全演练推拉与冲突）
                    </option>
                    <option value="live">
                      真实 Shopify Admin REST API (2024-10)
                    </option>
                  </select>
                </label>
                {!shopSandbox && (
                  <label>
                    <span>Admin API Access Token（AES-256-GCM 加密存储）</span>
                    <input
                      type="password"
                      aria-label="Shopify Admin Token"
                      placeholder="shpat_..."
                      value={shopToken}
                      onChange={(e) => setShopToken(e.target.value)}
                    />
                  </label>
                )}
                <label>
                  <span>Webhook HMAC 签名密钥（可选）</span>
                  <input
                    type="password"
                    aria-label="Webhook HMAC 签名密钥"
                    placeholder="whsec_..."
                    value={shopWebhookSecret}
                    onChange={(e) => setShopWebhookSecret(e.target.value)}
                  />
                </label>
                <div className="cloud-form-actions" style={{ gridColumn: "1 / -1" }}>
                  <button
                    type="submit"
                    className="button button-primary"
                    aria-busy={busy === "shopify-save" ? "true" : undefined}
                    disabled={Boolean(busy)}
                  >
                    <BusyLabel busy={busy === "shopify-save"} idle="保存连接配置" active="保存中…" />
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    aria-busy={busy === "shopify-oauth" ? "true" : undefined}
                    disabled={Boolean(busy)}
                    onClick={() => void handleGenerateOAuthUrl()}
                  >
                    生成 OAuth 2.0 授权链接
                  </button>
                  {shopifyConn && (
                    <>
                      <button
                        type="button"
                        className="button button-secondary"
                        aria-busy={busy === "shopify-pull" ? "true" : undefined}
                        disabled={Boolean(busy)}
                        onClick={() => void handleShopifyPull()}
                      >
                        从 Shopify 拉取商品
                      </button>
                      <button
                        type="button"
                        className="button button-secondary"
                        aria-busy={busy === "shopify-push" ? "true" : undefined}
                        disabled={Boolean(busy)}
                        onClick={() => void handleShopifyPush()}
                      >
                        推送已审核商品至 Shopify
                      </button>
                      {shopifyConn.sandboxMode && (
                        <button
                          type="button"
                          className="button button-secondary"
                          aria-busy={busy === "shopify-sim" ? "true" : undefined}
                          disabled={Boolean(busy)}
                          onClick={() => void handleSimulateRemoteConflict()}
                        >
                          模拟远端改价（演练冲突）
                        </button>
                      )}
                    </>
                  )}
                </div>
              </form>
            )}

            {oauthAuthorizeUrl && (
              <div className="cloud-current-fact" style={{ marginTop: 12 }}>
                <strong>Shopify OAuth 2.0 授权地址：</strong>
                <code style={{ wordBreak: "break-all" }}>{oauthAuthorizeUrl}</code>
              </div>
            )}

            {shopifyConn && (
              <p className="cloud-muted-note">
                凭据掩码：<code>{shopifyConn.maskedToken}</code> · Webhook 验签：
                {shopifyConn.hasWebhookSecret ? "已启用 HMAC-SHA256" : "未配置"}
                {shopifyConn.lastSyncedAt
                  ? ` · 最近同步：${dateLabel(shopifyConn.lastSyncedAt)}`
                  : ""}
              </p>
            )}

            {conflictMappings.length > 0 && (
              <div
                className="shopify-conflict-list"
                role="alert"
                data-testid="shopify-conflict-list"
              >
                <h3>
                  检测到 {conflictMappings.length} 件商品存在本地与远端双向冲突（已保护拦截）
                </h3>
                {conflictMappings.map((m) => (
                  <div key={m.id} className="shopify-conflict-card">
                    <div>
                      <strong>SKU: {m.sku}</strong>
                      <ul className="report-list">
                        {m.conflict!.fields.map((f) => (
                          <li key={f.field}>
                            字段 <code>{f.field}</code>：本地{" "}
                            <strong>
                              {f.field === "priceCents"
                                ? money(Number(f.localValue))
                                : String(f.localValue)}
                            </strong>{" "}
                            ↔ 远端{" "}
                            <strong>
                              {f.field === "priceCents"
                                ? money(Number(f.remoteValue))
                                : String(f.remoteValue)}
                            </strong>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="suggestion-actions">
                      <button
                        type="button"
                        className="button button-secondary"
                        aria-busy={busy === `conflict-keep_local-${m.localProductId}` ? "true" : undefined}
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void handleResolveShopifyConflict(
                            m.localProductId,
                            "keep_local",
                          )
                        }
                      >
                        保留本地修改
                      </button>
                      <button
                        type="button"
                        className="button button-primary"
                        aria-busy={busy === `conflict-accept_remote-${m.localProductId}` ? "true" : undefined}
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void handleResolveShopifyConflict(
                            m.localProductId,
                            "accept_remote",
                          )
                        }
                      >
                        采用远端版本
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {shopifyMappings.length > 0 && (
              <div className="table-wrap" style={{ marginTop: 14 }}>
                <table className="product-table">
                  <thead>
                    <tr>
                      <th scope="col">SKU</th>
                      <th scope="col">Shopify Product ID</th>
                      <th scope="col">Variant / Inventory ID</th>
                      <th scope="col">同步状态</th>
                      <th scope="col">最近对账</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shopifyMappings.map((m) => (
                      <tr key={m.id}>
                        <td>{m.sku}</td>
                        <td>
                          <code>{m.shopifyProductId}</code>
                        </td>
                        <td>
                          <code>
                            {m.shopifyVariantId} / {m.shopifyInventoryItemId}
                          </code>
                        </td>
                        <td>
                          <span
                            className={`status-chip ${
                              m.syncStatus === "synced"
                                ? "status-success"
                                : m.syncStatus === "conflict"
                                  ? "status-warning"
                                  : "status-neutral"
                            }`}
                          >
                            {m.syncStatus === "synced"
                              ? "已同步"
                              : m.syncStatus === "conflict"
                                ? "字段冲突待裁决"
                                : "待推送"}
                          </span>
                        </td>
                        <td>{dateLabel(m.lastSyncedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {shopifyWebhooks.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <h3>Webhook 幂等接收与重试队列</h3>
                <div className="audit-log-list">
                  {shopifyWebhooks.slice(0, 8).map((job) => (
                    <div key={job.id} className="audit-log-row">
                      <div>
                        <strong>
                          {job.payloadSummary}（尝试 {job.attempts} 次）
                        </strong>
                        <span>
                          Webhook ID: <code>{job.webhookId}</code> · 状态：
                          {job.status}
                          {job.lastError ? ` · 错误：${job.lastError}` : ""}
                        </span>
                      </div>
                      {job.status !== "processed" && canSyncChannel && (
                        <button
                          type="button"
                          className="button button-secondary"
                          aria-busy={busy === `wh-${job.id}` ? "true" : undefined}
                          disabled={Boolean(busy)}
                          onClick={() => void handleRetryWebhook(job.id)}
                        >
                          重试处理
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* P1-B 服务端后台定时巡检与通知 */}
          <section
            className="card"
            aria-label="云端后台定时巡检配置"
            data-testid="cloud-scheduler-panel"
          >
            <div className="card-heading">
              <div>
                <div className="eyebrow">后台定时调度</div>
                <h2>云端后台定时巡检与自动核销</h2>
                <p className="cloud-muted-note">
                  脱离浏览器标签页存活的后端定时调度器：按设定周期自动扫描低库存与缺内容商品，并在库存或文案补齐后自动核销历史待办。
                </p>
              </div>
              <span
                className={`status-chip ${scheduler.enabled ? "status-success" : "status-neutral"}`}
              >
                {scheduler.enabled
                  ? `定时巡检开启（每 ${scheduler.intervalMinutes} 分钟）`
                  : "手动触发模式"}
              </span>
            </div>

            {canRunAutomation && (
              <form className="cloud-form-grid" onSubmit={handleSaveScheduler}>
                <label>
                  <span>后台定时开关</span>
                  <select
                    aria-label="后台定时开关"
                    value={scheduler.enabled ? "on" : "off"}
                    onChange={(e) =>
                      setScheduler({
                        ...scheduler,
                        enabled: e.target.value === "on",
                      })
                    }
                  >
                    <option value="off">关闭自动轮询（仅手动触发）</option>
                    <option value="on">开启后台周期巡检</option>
                  </select>
                </label>
                <label>
                  <span>巡检间隔（分钟）</span>
                  <input
                    type="number"
                    aria-label="巡检间隔分钟"
                    min={1}
                    max={1440}
                    value={scheduler.intervalMinutes}
                    onChange={(e) =>
                      setScheduler({
                        ...scheduler,
                        intervalMinutes: Math.max(1, Number(e.target.value) || 60),
                      })
                    }
                  />
                </label>
                <label>
                  <span>云端低库存阈值（件）</span>
                  <input
                    type="number"
                    aria-label="云端低库存阈值"
                    min={1}
                    max={10000}
                    value={scheduler.lowStockThreshold}
                    onChange={(e) =>
                      setScheduler({
                        ...scheduler,
                        lowStockThreshold: Math.max(
                          1,
                          Number(e.target.value) || 10,
                        ),
                      })
                    }
                  />
                </label>
                <label>
                  <span>通知 Webhook 地址（可选，如飞书/Slack/企业微信）</span>
                  <input
                    type="url"
                    aria-label="通知 Webhook 地址"
                    placeholder="https://hooks.example.com/..."
                    value={scheduler.notifyWebhookUrl ?? ""}
                    onChange={(e) =>
                      setScheduler({
                        ...scheduler,
                        notifyWebhookUrl: e.target.value,
                      })
                    }
                  />
                </label>
                <div className="cloud-form-actions" style={{ gridColumn: "1 / -1" }}>
                  <button
                    type="submit"
                    className="button button-primary"
                    aria-busy={busy === "sched-save" ? "true" : undefined}
                    disabled={Boolean(busy)}
                  >
                    保存云端调度配置
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    aria-busy={busy === "sched-run" ? "true" : undefined}
                    disabled={Boolean(busy)}
                    onClick={() => void handleRunServerSchedulerNow()}
                  >
                    <BusyLabel busy={busy === "sched-run"} idle="立即执行云端巡检与自动核销" active="正在执行云端巡检…" />
                  </button>
                </div>
              </form>
            )}
            {scheduler.lastRunAt && (
              <p className="cloud-muted-note">
                最近一次云端执行：{dateLabel(scheduler.lastRunAt)} ·{" "}
                {scheduler.lastRunSummary}
              </p>
            )}
          </section>

          {/* N3 多模型 AI 文案建议系统 */}
          <section
            className="card cloud-ai-card"
            aria-label="AI 文案建议工作台"
            data-testid="ai-suggestion-workbench"
          >
            <div className="card-heading">
              <div>
                <div className="eyebrow">多模型可逆文案</div>
                <h2>AI 文案建议工作台（人工审核采纳制）</h2>
                <p className="cloud-muted-note">
                  事实隔离与逐字节可逆承诺：AI 仅生成候选建议；采纳或撤销均经服务端二次读回逐字节校验，已审核商品采纳新文案后自动退回待审核复核，撤销后原样还原文本与原状态。
                </p>
              </div>
              {budget && (
                <div className="cloud-budget-box" data-testid="ai-budget-box">
                  <span>
                    今日预估消耗：{formatUsdFromMicros(budget.spentTodayUsdMicros)}{" "}
                    / {formatUsdFromMicros(budget.dailyBudgetUsdMicros)}
                  </span>
                  {canManageTenant && (
                    <button
                      type="button"
                      className="button button-secondary"
                      aria-busy={busy === "budget" ? "true" : undefined}
                      disabled={Boolean(busy)}
                      onClick={handleToggleCircuit}
                    >
                      {budget.aiCircuitOpen
                        ? "关闭熔断恢复生成"
                        : "开启 AI 成本熔断"}
                    </button>
                  )}
                </div>
              )}
            </div>

            <form
              className="cloud-form-grid"
              onSubmit={handleGenerateSuggestion}
            >
              <label>
                <span>目标类型</span>
                <select
                  aria-label="建议目标类型"
                  value={targetScope}
                  onChange={(e) =>
                    setTargetScope(e.target.value as "product" | "site")
                  }
                >
                  <option value="product">
                    商品文案（详情描述 / SEO 标题）
                  </option>
                  <option value="site">
                    独立站首屏文案（眉题 / 主标题 / 正文 / CTA）
                  </option>
                </select>
              </label>

              {siteAiError && (
                <div className="m2-notice" role="alert" data-testid="site-ai-error">
                  <p>{siteAiError.view.message}</p>
                  {siteAiError.view.canRetry && (
                    <button
                      type="button"
                      className="button button-secondary m2-retry"
                      onClick={siteAiError.retry}
                    >
                      重试
                    </button>
                  )}
                  {siteAiError.view.canRefresh && (
                    <button type="button" className="button button-secondary" onClick={refreshSiteAi}>
                      刷新站点权限与建议
                    </button>
                  )}
                </div>
              )}
              {targetScope === "product" ? (
                <>
                  <label>
                    <span>目标商品（仅非归档活跃商品）</span>
                    <select
                      aria-label="目标商品"
                      value={selectedProductId}
                      onChange={(e) => setSelectedProductId(e.target.value)}
                    >
                      {activeProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.sku})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>商品目标字段</span>
                    <select
                      aria-label="商品目标字段"
                      value={productField}
                      onChange={(e) =>
                        setProductField(
                          e.target.value as "description" | "seoTitle",
                        )
                      }
                    >
                      <option value="description">
                        商品详情描述 (≤3000 字)
                      </option>
                      <option value="seoTitle">SEO 标题 (≤70 字)</option>
                    </select>
                  </label>
                </>
              ) : (
                <>
                <label>
                  <span>目标站点</span>
                  <select
                    aria-label="目标站点"
                    value={selectedAiSiteId}
                    onChange={(e) => setAiSiteId(e.target.value)}
                  >
                    {visibleSites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                {!canGenerateSelectedSiteAi && (
                  <p className="field-hint" data-testid="site-ai-denied" role="status">
                    <Icon name="help" size={14} />当前角色在该站点无生成站点 AI 内容的权限，请联系租户管理员。
                  </p>
                )}
                <label>
                  <span>站点首屏字段</span>
                  <select
                    aria-label="站点首屏字段"
                    value={siteField}
                    onChange={(e) =>
                      setSiteField(
                        e.target.value as
                          | "kicker"
                          | "headline"
                          | "description"
                          | "cta",
                      )
                    }
                  >
                    <option value="kicker">{SITE_FIELD_LABELS.kicker}</option>
                    <option value="headline">
                      {SITE_FIELD_LABELS.headline}
                    </option>
                    <option value="description">
                      {SITE_FIELD_LABELS.description}
                    </option>
                    <option value="cta">{SITE_FIELD_LABELS.cta}</option>
                  </select>
                </label>
                </>
              )}

              {custom && <CustomGenerationField id={modelFieldId} custom={custom} busy={Boolean(busy)} />}
              {models.snapshot.mode === "cli" && session ? (
                <CliForm key={targetScope === "site" ? "site:" + selectedAiSiteId : "products"} session={session}
                  controller={models.controller} snapshot={models.snapshot}
                  apply={(target, text) => onLocalDraft?.(state => applyCliDraft(state, target, text, selectedAiSiteId)) ?? false}
                  siteId={targetScope === "site" ? selectedAiSiteId : undefined}
                  items={cliItems} tone={tone} batch={targetScope === "product" ? missingCopyProducts.flatMap(p =>
                    (["description", "seoTitle"] as const).filter(field => !p[field].trim()).map(field => productItem(p, field))
                  ) : undefined} />
              ) : custom?.active ? null : models.snapshot.mode === "legacy" ? (
              <label>
                <span>选择大模型接口</span>
                <select
                  aria-label="选择大模型接口"
                  value={provider}
                  onChange={(e) =>
                    setProvider(e.target.value as ProviderChoice)
                  }
                >
                  <option value="auto">{PROVIDER_LABELS.auto}</option>
                  <option value="openai">{PROVIDER_LABELS.openai}</option>
                  <option value="anthropic">{PROVIDER_LABELS.anthropic}</option>
                  <option value="gemini">{PROVIDER_LABELS.gemini}</option>
                  <option value="mock">{PROVIDER_LABELS.mock}</option>
                </select>
              </label>
              ) : (
                <GenerationModelField
                  id={modelFieldId}
                  kind="single"
                  snapshot={models.snapshot}
                  controller={models.controller}
                />
              )}

              <label>
                <span>品牌语气要求</span>
                <input
                  type="text"
                  aria-label="品牌语气要求"
                  value={tone}
                  maxLength={80}
                  onChange={(e) => setTone(e.target.value)}
                />
              </label>

              <div className="cloud-current-fact">
                <strong>当前已生效事实（{factInfo.label}）：</strong>
                <span>{factInfo.value}</span>
              </div>

              {models.snapshot.mode !== "cli" && <div className="cloud-form-actions cloud-generation-actions">
                <button
                  type="submit"
                  className="button button-primary"
                  aria-busy={busy === "generate" ? "true" : undefined}
                  disabled={
                    Boolean(busy) ||
                    singleBlocked ||
                    (targetScope === "product" && activeProducts.length === 0) ||
                    (targetScope === "site" && !canGenerateSelectedSiteAi)
                  }
                  aria-describedby={singleBlocked ? modelFieldId : undefined}
                >
                  <BusyLabel busy={busy === "generate"} idle="生成文案建议" active="正在请求模型生成…" />
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  aria-busy={busy === "batch-ai" ? "true" : undefined}
                  disabled={Boolean(busy) || batchBlocked}
                  aria-describedby={batchBlocked ? modelFieldId : undefined}
                  onClick={() => void handleBatchGenerateMissing()}
                >
                  <BusyLabel busy={busy === "batch-ai"} idle={`一键批量补齐缺内容商品建议（当前缺文案 ${missingCopyProducts.length} 件）`} active="正在批量生成…" />
                </button>
              </div>}
            </form>

            {custom && <CustomResultWarnings warnings={custom.state?.warnings} />}
            {custom?.state?.batch && <CustomBatchResult key={custom.state.generation} custom={custom}
              busy={Boolean(busy)} resume={decision => void handleBatchGenerateMissing(decision)} />}
            {/* 建议审核列表 */}
            <div
              className="suggestion-queue"
              data-testid="suggestion-queue"
              aria-busy={busy === "generate" || busy === "batch-ai" ? "true" : undefined}
            >
              <h3>候选建议审核队列（共 {suggestions.length} 条）</h3>
              {(busy === "generate" || busy === "batch-ai") && <SkeletonRegion lines={2} />}
              {suggestions.length === 0 ? (
                <p className="cloud-muted-note">
                  当前暂无文案建议记录。选择上方商品或站点字段并点击「生成文案建议」即可体验。
                </p>
              ) : (
                <div className="suggestion-list">
                  {suggestions.map((sug) => {
                    const badge = REVIEW_STATUS_LABELS[sug.reviewStatus];
                    return (
                      <article
                        key={sug.id}
                        className="suggestion-item"
                        data-testid={`suggestion-item-${sug.id}`}
                      >
                        <div className="suggestion-item-head">
                          <div>
                            <strong>{describeTarget(sug.target)}</strong>
                            <span className="suggestion-meta">
                              来源模型：<code>{sug.generatedBy}</code> · 提示词：
                              <code>{sug.promptVersion}</code> · Tokens：
                              {sug.cost.inputTokens} in /{" "}
                              {sug.cost.outputTokens} out (
                              {formatUsdFromMicros(sug.cost.estimatedUsdMicros)}
                              ) · {dateLabel(sug.createdAt)}
                            </span>
                          </div>
                          <span className={`status-chip ${badge.cls}`}>
                            {badge.text}
                          </span>
                        </div>

                        <div className="suggestion-body">
                          <p className="suggestion-content">{sug.content}</p>
                          {sug.rationale && (
                            <p className="suggestion-rationale">
                              生成依据：{sug.rationale}
                            </p>
                          )}
                          {sug.previousValue !== undefined && (
                            <p className="suggestion-prev">
                              采纳前原文备份：
                              <code>{sug.previousValue || "（空字符串）"}</code>
                              {sug.previousStatus
                                ? ` · 原审核态：${sug.previousStatus}`
                                : ""}
                            </p>
                          )}
                        </div>

                        {(sug.target.kind === "site" ? Boolean(siteCaps(sug.target.siteId ?? DEFAULT_SITE_ID)?.canAcceptOrRevokeSiteAi) : canAcceptAi) && (
                          <div className="suggestion-actions">
                            {sug.reviewStatus === "pending" && (
                              <>
                                <button
                                  type="button"
                                  className="button button-primary"
                                  aria-busy={busy === `accept-${sug.id}` ? "true" : undefined}
                                  disabled={Boolean(busy)}
                                  onClick={() =>
                                    void handleSuggestionAction(sug, "accept")
                                  }
                                >
                                  采纳写入
                                </button>
                                <button
                                  type="button"
                                  className="button button-secondary"
                                  aria-busy={busy === `reject-${sug.id}` ? "true" : undefined}
                                  disabled={Boolean(busy)}
                                  onClick={() =>
                                    void handleSuggestionAction(sug, "reject")
                                  }
                                >
                                  驳回
                                </button>
                              </>
                            )}
                            {sug.reviewStatus === "accepted" && (
                              <button
                                type="button"
                                className="button button-secondary"
                                aria-busy={busy === `revoke-${sug.id}` ? "true" : undefined}
                                disabled={Boolean(busy)}
                                onClick={() =>
                                  void handleSuggestionAction(sug, "revoke")
                                }
                              >
                                撤销采纳（恢复原文）
                              </button>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {session && (
            <section className="overview-grid">
              <SiteRoleGrantsPanel
                session={session}
                sites={visibleSites}
                initialSiteId={
                  activeSiteId !== undefined && visibleSites.some((s) => s.id === activeSiteId)
                    ? activeSiteId
                    : selectedAiSiteId
                }
                knownMembers={knownMembers}
                onToast={onToast}
                onRefreshAccess={async () => {
                  await refreshTenantResources(session);
                  await onRefreshCloudAccess?.();
                }}
                onSiteRevoked={onSiteRevoked}
              />
            </section>
          )}

          {/* 团队 RBAC 与不可变审计日志 */}
          <section className="overview-grid">
            {canManageTenant && (
              <div className="card" aria-label="成员角色权限管理">
                <div className="card-heading">
                  <div>
                    <div className="eyebrow">成员与权限</div>
                    <h2>添加或调整租户成员角色</h2>
                  </div>
                </div>
                <form className="cloud-form-grid" onSubmit={handleAddMember}>
                  <label>
                    <span>成员邮箱</span>
                    <input
                      type="email"
                      required
                      placeholder="editor@brand.example"
                      value={memberEmail}
                      onChange={(e) => setMemberEmail(e.target.value)}
                    />
                  </label>
                  <label>
                    <span>分配角色</span>
                    <select
                      aria-label="分配角色"
                      value={memberRole}
                      onChange={(e) => setMemberRole(e.target.value as Role)}
                    >
                      <option value="admin">{ROLE_LABELS.admin}</option>
                      <option value="merchandiser">
                        {ROLE_LABELS.merchandiser}
                      </option>
                      <option value="editor">{ROLE_LABELS.editor}</option>
                      <option value="operator">{ROLE_LABELS.operator}</option>
                      <option value="reviewer">{ROLE_LABELS.reviewer}</option>
                      <option value="viewer">{ROLE_LABELS.viewer}</option>
                    </select>
                  </label>
                  <label>
                    <span>初始密码（新成员适用）</span>
                    <input
                      ref={memberPasswordRef}
                      type="password"
                      autoComplete="new-password"
                      value={memberPassword}
                      aria-invalid={memberPasswordError ? true : undefined}
                      aria-describedby={
                        memberPasswordError
                          ? "member-password-hint member-password-error"
                          : "member-password-hint"
                      }
                      onChange={(e) => {
                        setMemberPassword(e.target.value);
                        if (memberPasswordError) setMemberPasswordError("");
                      }}
                    />
                    <small
                      id="member-password-hint"
                      className="field-hint"
                      data-testid="member-password-hint"
                    >
                      仅在创建新账号时使用；已有成员保留原密码，可留空。
                    </small>
                    {memberPasswordError && (
                      <small
                        id="member-password-error"
                        className="field-error"
                        role="alert"
                      >
                        {memberPasswordError}
                      </small>
                    )}
                  </label>
                  <div className="cloud-form-actions">
                    <button
                      type="submit"
                      className="button button-secondary"
                      aria-busy={busy === "member" ? "true" : undefined}
                      disabled={Boolean(busy)}
                    >
                      保存成员权限
                    </button>
                  </div>
                </form>
              </div>
            )}

            <div
              className="card"
              aria-label="不可变安全审计日志"
              data-testid="audit-log-panel"
            >
              <div className="card-heading">
                <div>
                  <div className="eyebrow">审计记录</div>
                  <h2>租户关键动作审计流（只增不可删改）</h2>
                </div>
              </div>
              {auditLogs.length === 0 ? (
                <EmptyState
                  compact
                  className="audit-empty"
                  title="暂无审计记录"
                  description="连接云端租户并执行成员变更、文案采纳或渠道同步后，这里会自动记录审计流水。"
                />
              ) : (
                <div className="audit-log-list">
                  {auditLogs.slice(0, 12).map((log) => (
                    <div key={log.id} className="audit-log-row">
                      <div>
                        <strong>{log.action}</strong>
                        <span>
                          {log.actorEmail} ({log.actorRole}) · Trace:{" "}
                          <code>{log.traceId}</code>
                        </span>
                      </div>
                      <time>{dateLabel(log.createdAt)}</time>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
