import { D4_SETTINGS_COPY } from "./domain/defaultModelSettings";
import { D4 } from "./domain/modelSelectorWiring";
import { createPortal } from "react-dom";
import {
  Catalog,
  Builder,
  Flows,
  Board,
  InteractiveStorefrontCanvas,
  SiteOverviewSummary,
  SiteWorkspace,
  applyServerSite,
  cloudSiteViewKey,
  cloudSiteCaps,
  hydrateCloudListingSource,
  preserveCloudSites,
  patchCloudSiteDraft,
  cloudDefaultRevisionBump,
  createCloudHydrationGate,
  runAppCloudHydration,
  type CloudHydrationGate,
} from "./features";
import { CloudWorkbench, mergeAuthMeIntoSession } from "./cloudFeatures";
import { ApiSettingsSection } from "./DefaultModelSettings";
import { EmptyState } from "./EmptyState";
import { Icon, type IconName } from "./Icon";
import { ToastFrame } from "./ToastFrame";
import {
  clearCloudSession,
  loadSavedCloudSession,
  logoutSession,
  saveCloudSession,
  type CloudSession,
  fetchAuthMe,
  CloudApiError,
} from "./domain/cloudClient";
import { cloudRequestGuard } from "./domain/cloudRequestGuard";
import { formatSiteError } from "./p14ErrorCopy";
import { resolveActiveSiteAfterRefresh } from "./domain/memberForm";
import { downloadShopifyCsvFile, exportShopifyCsv } from "./domain/shopifyCsv";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,

  useId,
  useLayoutEffect,
} from "react";
import {
  addProduct,
  addTask,
  approveProduct,
  autoResolveTasks,
  bulkImport,
  clearState,
  createReleaseWithOutcome,
  dismissOnboarding,
  generateSite,
  getLowStockThreshold,
  markOnboarding,
  recordFailedRun,
  restartOnboarding,
  runEventDrivenWorkflows,
  runWorkflow,
  saveState,
  toggleWorkflow,
  transitionTask,
  updateProduct,
  updateTaskMeta,
  updateWorkflowConfig,
} from "./domain/store";
import {
  findStaleDraftProducts,
  releaseSaveOutcome,
  restoreRelease,
  revertRestoreBackup,
  createSiteRelease,
  restoreSiteRelease,
  revertSiteRestoreBackup,
} from "./domain/releaseHistory";
import {
  APPROVED_BUT_LOCAL_SAVE_FAILED_MESSAGE,
  APPROVED_BUT_LOCAL_EDITS_KEPT_MESSAGE,
  approveProductInCloud,
  cloudSessionIdentity,
  isSameCloudSession,
  syncComparableJson,
} from "./domain/cloudApproval";
import {
  archiveProducts,
  bulkApprove,
  deleteProducts,
  type CatalogActionKind,
  type CatalogApplyResult,
} from "./domain/catalogActions";
import {
  BACKUP_MEDIA_NOTICE,
  backupFilename,
  collectReferencedMediaIds,
  downloadTextFile,
  inspectStorage,
  parseBackup,
  serializeBackup,
  type StorageInspection,
} from "./domain/backup";
import { attemptSave } from "./domain/saveOutcome";
import {
  focusSiteOverviewOpener,
  persistThenApply,
  saveSiteEdits,
  siteBuilderSource,
  siteCommandErrorCopy,
  clearCloudSiteViews,
} from "./SiteDirectoryPanel";
import {
  defaultImageStorage,
  IMAGES_STAY_LOCAL_LABEL,
  IMAGES_STAY_LOCAL_SENTENCE,
  runStartupOrphanCleanup,
} from "./domain/imageStorage";
import { formatBytesMB } from "./domain/productImages";
import { createSeed } from "./domain/seed";
import {
  taskStateLabels,
  type ProductInput,
  type Run,
  type SiteDraft,
  type StudioState,
  type Task,
  type TaskInput,
  type TaskTransition,
  type View,
  type WorkflowConfig,
  DEFAULT_SITE_ID,
} from "./domain/model";


type Activity = {
  title: string;
  detail: string;
  time: string;
  icon: IconName;
  tone: "blue" | "teal" | "amber" | "purple";
  onClick?: () => void;
};

// Accepted 15-copy accessible names for the Overview .insight-box > button.
const INSIGHT_TARGET_ARIA_LABELS: Record<View, string> = {
  overview: "前往运营总览",
  products: "前往商品目录",
  site: "前往站点生成页",
  automations: "前往运营自动化",
  tasks: "前往任务看板",
  cloud: "前往云端页",
};

const navItems: Array<{
  id: View;
  label: string;
  icon: IconName;
  count?: number;
}> = [
  { id: "overview", label: "总览", icon: "grid" },
  { id: "products", label: "商品", icon: "package", count: 24 },
  { id: "site", label: "站点生成", icon: "layers" },
  { id: "automations", label: "运营自动化", icon: "repeat", count: 3 },
  { id: "tasks", label: "任务", icon: "check-square", count: 8 },
  { id: "cloud", label: "云端与 AI", icon: "sparkles" },
];

function App() {
  const [view, setView] = useState<View>("overview");
  // M2-S7: linkedSiteId / 站点概览 jump target; the nonce re-fires a repeat jump.
  const [siteFocus, setSiteFocus] = useState<{ id: string; nonce: number; opener?: string } | null>(null);
  // M2-S7 R1#4: the active site and its unsaved edits (Builder draft +
  // assortment order) live here, above the site view, so a directory switch
  // and an Overview linkedSiteId jump share one dirty-switch guard.
  const [siteActiveId, setSiteActiveId] = useState<string>(DEFAULT_SITE_ID);
  const [sitePendingOrder, setSitePendingOrder] = useState<string[] | null>(null);
  const [builderPending, setBuilderPending] = useState<SiteDraft | null>(null);
  const [builderEpoch, setBuilderEpoch] = useState(0);
  // R1#4 r3: the Overview control that started a jump; refocused (after it
  // remounts) when the jump's unsaved-changes prompt is cancelled.
  const overviewOpenerRef = useRef<string | null>(null);
  useEffect(() => {
    if ((view !== "overview" && view !== "tasks") || !overviewOpenerRef.current) return;
    focusSiteOverviewOpener(document, overviewOpenerRef.current);
    overviewOpenerRef.current = null;
  }, [view]);
  const [cloudSession, setCloudSession] = useState<CloudSession | null>(() => {
    const saved = loadSavedCloudSession();
    cloudRequestGuard.noteSession(saved);
    return saved;
  });
  // U-01 round 2: the session in effect NOW (not a render closure). Updated
  // synchronously on every change so a late response can compare against it.
  // M2-S8: no visible site is left for this account (all grants revoked).
  const [cloudSiteAccessDenied, setCloudSiteAccessDenied] = useState(false);
  const cloudSessionRef = useRef<CloudSession | null>(cloudSession);
  const handleCloudSessionChange = (next: CloudSession | null) => {
    // U-13: invalidate requests of the old session before anything re-renders.
    cloudRequestGuard.noteSession(next);
    cloudSessionRef.current = next;
    setCloudSession(next);
    if (next) saveCloudSession(next);
    else {
      clearCloudSession();
      clearCloudSiteViews();
      setCloudSiteAccessDenied(false);
    }
  };
  // M2-S8b Slice 1c: set below once the studio state exists; refreshCloudAccess re-hydrates.
  const hydrateSitesRef = useRef<() => Promise<void>>(async () => undefined);
  // M2-S8b Slice 2b: passive hydration runs only where multi-site state is needed.
  const siteHydrationWantedRef = useRef<() => boolean>(() => false);
  // M2-S8: re-read GET /auth/me so role, permissions and siteRoles match the
  // server. An answer for a replaced or logged-out session is dropped.
  const refreshCloudAccess = async (): Promise<void> => {
    const started = cloudSessionRef.current;
    if (!started) return;
    const ticket = cloudRequestGuard.begin();
    try {
      const me = await fetchAuthMe(started);
      const current = cloudSessionRef.current;
      if (!cloudRequestGuard.isCurrent(ticket) || !current) return;
      if (!isSameCloudSession(started, current)) return;
      const merged = mergeAuthMeIntoSession(current, me);
      if (merged !== current) handleCloudSessionChange(merged);
      if (siteHydrationWantedRef.current()) void hydrateSitesRef.current();
    } catch (err) {
      if (!cloudRequestGuard.isCurrent(ticket)) return;
      if (err instanceof CloudApiError && err.statusCode === 401) {
        handleCloudSessionChange(null);
      }
      showToast(formatSiteError(err));
    }
  };
  type CloudSiteRoles = NonNullable<CloudSession["siteRoles"]>;
  // M2-S8: when the active site is no longer visible, drop its unsaved edits
  // and fall back to a visible site. Copy never names the hidden site.
  // Slice 3a: on the first siteRoles load of a session (no explicit 404), moving to
  // the first visible site is not a revocation, so no SITE_NOT_FOUND toast.
  const applyCloudSiteVisibility = (
    siteRoles: CloudSiteRoles,
    notFound: boolean,
    initialLoad = false,
  ) => {
    const resolution = resolveActiveSiteAfterRefresh(siteActiveId, siteRoles, { notFound });
    if (!resolution.revoked) {
      setCloudSiteAccessDenied(false);
      return;
    }
    setBuilderPending(null);
    setSitePendingOrder(null);
    setBuilderEpoch((epoch) => epoch + 1);
    if (resolution.activeSiteId !== null) {
      setSiteActiveId(resolution.activeSiteId);
      setCloudSiteAccessDenied(false);
      if (initialLoad && !notFound) return;
    } else {
      setCloudSiteAccessDenied(true);
    }
    showToast(formatSiteError("SITE_NOT_FOUND"));
  };
  // M2-S8: a request on a site answered 404 SITE_NOT_FOUND.
  const handleCloudSiteRevoked = (revokedSiteId: string) => {
    const siteRoles = cloudSessionRef.current?.siteRoles;
    if (siteRoles !== undefined && revokedSiteId === siteActiveId) {
      applyCloudSiteVisibility(
        siteRoles.filter((grant) => grant.siteId !== revokedSiteId),
        true,
      );
    }
    void refreshCloudAccess();
  };
  // Effects reach the latest handlers through a ref, so they run only when
  // the session or its siteRoles change.
  const cloudAccessHandlers = useRef({
    apply: applyCloudSiteVisibility,
    refresh: refreshCloudAccess,
  });
  useEffect(() => {
    cloudAccessHandlers.current = {
      apply: applyCloudSiteVisibility,
      refresh: refreshCloudAccess,
    };
  });
  const hydratedAccessKey = useRef<string | null>(null);
  useEffect(() => {
    if (!cloudSession || cloudSession.siteRoles !== undefined) return;
    const key = cloudSessionIdentity(cloudSession);
    if (hydratedAccessKey.current === key) return;
    hydratedAccessKey.current = key;
    void cloudAccessHandlers.current.refresh();
  }, [cloudSession]);
  const cloudSiteRoles = cloudSession?.siteRoles;
  const appliedSiteRoles = useRef<CloudSiteRoles | undefined>(undefined);
  useEffect(() => {
    // Pre-hydration or signed out: the next loaded array is an initial load again.
    if (cloudSiteRoles === undefined) {
      appliedSiteRoles.current = undefined;
      return;
    }
    if (appliedSiteRoles.current === cloudSiteRoles) return;
    const initialLoad = appliedSiteRoles.current === undefined;
    appliedSiteRoles.current = cloudSiteRoles;
    cloudAccessHandlers.current.apply(cloudSiteRoles, false, initialLoad);
  }, [cloudSiteRoles]);
  // U-01 round 2: last server workspace seen for a session, as
  // syncComparableJson. Shared by the cloud page (unsynced badge) and the
  // catalog approve (which must not run on unsynced local edits).
  const [serverSnapshot, setServerSnapshot] = useState<{
    key: string;
    json: string;
  } | null>(null);
  const serverSnapshotRef = useRef(serverSnapshot);
  const storeServerSnapshot = (
    session: CloudSession | null,
    serverState: StudioState | null,
  ) => {
    const next =
      session && serverState
        ? { key: cloudSessionIdentity(session), json: syncComparableJson(serverState) }
        : null;
    serverSnapshotRef.current = next;
    setServerSnapshot(next);
  };
  const serverSnapshotFor = (session: CloudSession | null) => {
    const snap = serverSnapshotRef.current;
    return session && snap && snap.key === cloudSessionIdentity(session)
      ? snap.json
      : "";
  };
  const [mobileNav, setMobileNav] = useState(false);
  const [toast, setToast] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activePopover, setActivePopover] = useState<
    null | "workspace" | "notifications" | "account"
  >(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpTab, setHelpTab] = useState<"pillars" | "deploy" | "shortcuts">(
    "pillars",
  );
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewMobile, setPreviewMobile] = useState(false);
  const [boot] = useState<StorageInspection>(() => inspectStorage());
  const [studio, setStudio] = useState<StudioState>(() =>
    boot.kind === "ok" ? boot.state : createSeed(),
  );
  // U-01 round 3: latest local workspace, read after an await instead of a
  // render closure. Any change (an edit saved meanwhile) gives a new object.
  const studioRef = useRef(studio);
  studioRef.current = studio;
  // A source request may resolve before React renders this update.
  const applyStudio = (next: StudioState) => {
    studioRef.current = next;
    setStudio(next);
  };
  const [recovered, setRecovered] = useState(false);
  const [recoveryStep, setRecoveryStep] = useState<"warn" | "confirm">("warn");
  const [rawExported, setRawExported] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [importError, setImportError] = useState<{
    reason: string;
    fileName: string;
  } | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    state: StudioState;
    fileName: string;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // O4（#19）：任务操作撤销快照。撤销窗口与 toast 时长一致（3200ms，实施参数）。
  const [taskUndo, setTaskUndo] = useState<{ tasks: Task[] } | null>(null);
  // O7（#42，D1=A/R11）：商品归档/删除/批量审核撤销快照（整份 state）。
  // 撤销窗口＝会话内至刷新或下一次操作；toast 消失后 Cmd/Ctrl+Z 仍可撤销。
  const [catalogUndo, setCatalogUndo] = useState<StudioState | null>(null);
  // O6（#23 规格 §5/§6）：运行失败的页面级错误条（不自动消失，可重试/查看详情）。
  const [runError, setRunError] = useState<{
    runId: string;
    workflowId: string;
    reason: string;
  } | null>(null);
  // O6（规格 §6）：从运行记录跳转到任务板的来源筛选；清除前持续生效。
  const [taskFilter, setTaskFilter] = useState<{
    runId: string;
    title: string;
    taskIds: string[];
  } | null>(null);
  // N2 本地图片（#41）：本地图片总占用（D-N2-6）与刷新信号；启动时执行一次 90 天孤儿清理（§5.6 / D2d，损坏/旧版启动跳过）。
  const [mediaBytes, setMediaBytes] = useState(0);
  const [mediaVersion, setMediaVersion] = useState(0);
  const [catalogPreset, setCatalogPreset] = useState<{
    status?: string;
    query?: string;
    tick: number;
  } | null>(null);
  const SESSION_SEEN_KEY = "businesshub-onboarding-seen:v1";
  const [wasSeenBeforeMount] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    if (boot.kind === "ok" && Boolean(boot.state.onboarding?.seenAt)) return true;
    try {
      return window.sessionStorage.getItem(SESSION_SEEN_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toastTimer = useRef<number | undefined>(undefined);
  // U-11：当前 toast 文本等于该值时按错误样式渲染（任何新成功提示文本都不相等）。
  const [toastErrorText, setToastErrorText] = useState("");
  const toastIsError = toast !== "" && toast === toastErrorText;

  const stampOnboardingMeta = (candidate: StudioState): StudioState => {
    const now = new Date().toISOString();
    const hasReady = candidate.products.some((p) => p.status === "ready");
    const allDone =
      hasReady && candidate.site.generated && candidate.runs.length > 0;
    const seenAt = candidate.onboarding?.seenAt ?? now;
    const completedAt = allDone
      ? candidate.onboarding?.completedAt ?? now
      : candidate.onboarding?.completedAt;
    return {
      ...candidate,
      onboarding: {
        ...(candidate.onboarding ?? {}),
        seenAt,
        ...(completedAt ? { completedAt } : {}),
      },
    };
  };

  const refreshMediaBytes = () => {
    void defaultImageStorage
      .getTotalBytes()
      .then((bytes) => setMediaBytes(bytes))
      .catch(() => {});
  };
  const notifyMediaChanged = () => {
    setMediaVersion((v) => v + 1);
    refreshMediaBytes();
  };
  useEffect(() => {
    refreshMediaBytes();
    // U-12：损坏/旧版启动或待恢复时绝不清理孤儿图片（引用集合来自兜底状态）。
    const bootNeedsRecovery = boot.kind === "corrupt" || boot.kind === "legacy";
    void runStartupOrphanCleanup(defaultImageStorage, {
      bootKind: boot.kind,
      recoveryPending: bootNeedsRecovery && !recovered,
      referencedIds: collectReferencedMediaIds(studio),
    })
      .then((removed) => {
        if (removed.length > 0) refreshMediaBytes();
      })
      .catch(() => {});
    if (boot.kind !== "corrupt" && boot.kind !== "legacy") {
      try {
        window.sessionStorage.setItem(SESSION_SEEN_KEY, "1");
      } catch {
        /* ignore */
      }
      if (boot.kind === "ok" && !boot.state.onboarding?.seenAt) {
        const marked = stampOnboardingMeta(boot.state);
        applyStudio(marked);
        try {
          saveState(marked);
        } catch {
          /* ignore */
        }
      }
    }
    // 规格 §5.6：孤儿清理只在启动时跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showToast = (message: string) => {
    window.clearTimeout(toastTimer.current);
    setTaskUndo(null);
    setCatalogUndo(null);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(""), 3200);
  };
  // U-11：保存失败用错误提示（role=alert），且不得被随后的成功提示覆盖。
  const showErrorToast = (message: string) => {
    showToast(message);
    setToastErrorText(message);
    // 错误提示停留更久（8s），仍可手动关闭。
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 8000);
  };
  /** 返回是否已写入本地；false 时已显示错误，调用方不得再报成功或继续后续动作。 */
  const commit = (rawNext: StudioState): boolean => {
    const next = stampOnboardingMeta(rawNext);
    applyStudio(next);
    const outcome = attemptSave(() => saveState(next));
    if (!outcome.ok) {
      showErrorToast(outcome.error);
      return false;
    }
    return true;
  };
  /**
   * U-11 site save: persist first, then update studio (the "saved version").
   * On failure studio is untouched, so the Builder draft stays unsaved and
   * export/restore keep prompting. SiteWorkspace uses it too (M2-S7 R1#3);
   * other callers still use commit().
   */
  const commitPersistFirst = (rawNext: StudioState): boolean =>
    persistThenApply(
      stampOnboardingMeta(rawNext),
      (next) => {
        const outcome = attemptSave(() => saveState(next));
        if (!outcome.ok) showErrorToast(outcome.error);
        return outcome.ok;
      },
      applyStudio,
    );
  // O4 任务写入：先持久化成功再更新界面（AC-O4-14：存储失败时任务数不变、不静默丢失）。
  const commitTasks = (next: StudioState, message: string) => {
    try {
      saveState(next);
    } catch {
      showErrorToast("浏览器存储不可用：写入已回滚，任务未变更，请重试");
      return;
    }
    const prevTasks = studio.tasks;
    applyStudio(next);
    window.clearTimeout(toastTimer.current);
    setToast(message);
    setTaskUndo({ tasks: prevTasks });
    toastTimer.current = window.setTimeout(() => {
      setToast("");
      setTaskUndo(null);
    }, 3200);
  };
  const undoTask = () => {
    if (!taskUndo) return;
    const next = { ...studio, tasks: taskUndo.tasks };
    try {
      saveState(next);
    } catch {
      showErrorToast("浏览器存储不可用：撤销写入已回滚，请重试");
      return;
    }
    applyStudio(next);
    window.clearTimeout(toastTimer.current);
    setTaskUndo(null);
    setToast("已撤销，任务恢复到操作前状态");
    toastTimer.current = window.setTimeout(() => setToast(""), 3200);
  };
  // O7（#42）：归档/删除/批量审核一次落盘（原子，存储失败整批0变化，R8/R10）。
  const applyCatalogAction = (
    kind: CatalogActionKind,
    ids: string[],
  ): CatalogApplyResult => {
    let next: StudioState;
    let result: CatalogApplyResult;
    if (kind === "approve") {
      const r = bulkApprove(studio, ids);
      next = r.state;
      result = { ok: true, approve: r.report };
    } else if (kind === "archive") {
      const r = archiveProducts(studio, ids);
      next = r.state;
      result = {
        ok: true,
        archived: r.archived,
        removedFromDraft: r.removedFromDraft,
      };
    } else {
      const r = deleteProducts(studio, ids);
      next = r.state;
      result = { ok: true, deleted: r.deleted, blocked: r.blocked };
    }
    // 无实际变化（全跳过/全被引用拒绝）：不落盘、不设撤销，仅回执。
    if (JSON.stringify(next) === JSON.stringify(studio)) return result;
    try {
      saveState(next);
    } catch {
      return {
        ok: false,
        error: "浏览器存储不可用：写入已回滚，操作未生效，请重试",
      };
    }
    const prev = studio;
    applyStudio(next);
    setTaskUndo(null);
    setCatalogUndo(prev);
    window.clearTimeout(toastTimer.current);
    const label =
      kind === "approve" ? "批量审核" : kind === "archive" ? "归档" : "删除";
    setToast(`已${label}，本次会话内可撤销（Cmd/Ctrl+Z）`);
    // toast 6 秒（BL-06 4–6 秒）；撤销快照保留至刷新或下一次操作（D1=A）。
    toastTimer.current = window.setTimeout(() => setToast(""), 6000);
    return result;
  };
  const undoCatalog = () => {
    if (!catalogUndo) return;
    const next = catalogUndo;
    try {
      saveState(next);
    } catch {
      showErrorToast("浏览器存储不可用：撤销写入已回滚，请重试");
      return;
    }
    applyStudio(next);
    setCatalogUndo(null);
    window.clearTimeout(toastTimer.current);
    setToast("已撤销，商品恢复到操作前状态");
    toastTimer.current = window.setTimeout(() => setToast(""), 3200);
  };
  // Cmd/Ctrl+Z 撤销最近一次可逆操作（商品操作优先，其次任务，AC-O4-8/AC-O7-8）；
  // 输入框内保留浏览器原生撤销。
  useEffect(() => {
    let forwardingEscape = false;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // WS1 P1-10: close only the topmost layer. An Escape already handled
        // (preventDefault) by an open dialog never closes a layer below it.
        if (forwardingEscape || event.defaultPrevented) return;
        if (activePopover) {
          event.preventDefault();
          setActivePopover(null);
          return;
        }
        // Focus on <body> (e.g. after clicking a dialog heading) never reaches the
        // topmost modal's own onKeyDown: hand this Escape to that modal once.
        const modals = document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]');
        const topModal = modals[modals.length - 1];
        if (topModal && !(event.target instanceof Node && topModal.contains(event.target))) {
          const forwarded = new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true });
          forwardingEscape = true;
          try {
            topModal.dispatchEvent(forwarded);
          } finally {
            forwardingEscape = false;
          }
          if (forwarded.defaultPrevented) {
            event.preventDefault();
            return;
          }
        }
        if (searchOpen) {
          event.preventDefault();
          setSearchOpen(false);
          return;
        }
        if (previewModalOpen) {
          event.preventDefault();
          setPreviewModalOpen(false);
          return;
        }
        if (helpOpen) {
          event.preventDefault();
          setHelpOpen(false);
          return;
        }
        if (pendingImport) {
          event.preventDefault();
          setPendingImport(null);
          return;
        }
        if (resetOpen) {
          event.preventDefault();
          setResetOpen(false);
          return;
        }
      }
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        setActivePopover(null);
        setSearchOpen((prev) => !prev);
        return;
      }
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey)
        return;
      if (event.key.toLowerCase() !== "z") return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      )
        return;
      if (catalogUndo) {
        event.preventDefault();
        undoCatalog();
        return;
      }
      if (!taskUndo) return;
      event.preventDefault();
      undoTask();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => {
    if (!activePopover) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest(".shell-popover") ||
        target.closest(".workspace-switcher-btn") ||
        target.closest(".breadcrumb-ws-btn") ||
        target.closest(".notification-button") ||
        target.closest(".top-avatar") ||
        target.closest(".user-profile-btn")
      ) {
        return;
      }
      setActivePopover(null);
    };
    document.addEventListener("pointerdown", onPointerDown);    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [activePopover]);
  // WS1 P1-10（VS-A11Y-05）：popover 打开后焦点进入面板首个可操作项。
  useEffect(() => {
    if (!activePopover) return;
    const frame = window.requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(
          ".shell-popover button:not([disabled]), .shell-popover a[href]",
        )
        ?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activePopover]);
  // WS1 P1-10：记录弹层外最后获得焦点的控件；壳层弹层（popover / 模态）全部关闭后把焦点还给打开它的控件。
  // 由 popover 菜单项打开的模态（菜单项已随 popover 卸载）回落到该 popover 的触发按钮。
  const lastOutsideFocusRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    // 模态与壳层 popover 内的控件不算打开者；隐藏的文件输入框也不算（回到可见的触发按钮）。
    const remember = (target: HTMLElement | null) => {
      if (!target || target === document.body) return;
      // While a modal or shell popover is open, Tab or clicks never replace its opener.
      if (document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"], .shell-popover')) return;
      if (target.closest('[role="dialog"][aria-modal="true"], [role="alertdialog"], .shell-popover')) return;
      if (target instanceof HTMLInputElement && target.type === "file") return;
      lastOutsideFocusRef.current = target;
    };
    const onFocusIn = (event: FocusEvent) => remember(event.target as HTMLElement | null);
    // 捕获阶段的点击也记录打开者：点击后同步打开并 autoFocus 的对话框可能抢在 focusin 之前。
    const onClickCapture = (event: MouseEvent) =>
      remember(
        (event.target as Element | null)?.closest?.(
          'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ) as HTMLElement | null,
      );
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("click", onClickCapture, true);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("click", onClickCapture, true);
    };
  }, []);
  const shellOverlayOpen = Boolean(
    activePopover ||
      helpOpen ||
      searchOpen ||
      previewModalOpen ||
      resetOpen ||
      pendingImport,
  );
  useLayoutEffect(() => {
    if (!shellOverlayOpen) return;
    const opener = lastOutsideFocusRef.current;
    return () => {
      if (!opener) return;
      window.requestAnimationFrame(() => {
        // A modal or shell popover still open (e.g. a features.tsx dialog under Ctrl+K)
        // keeps focus; the modal effect returns it into that layer.
        if (document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"], .shell-popover')) return;
        const active = document.activeElement;
        // 关闭时焦点在已卸载的弹层内会落回 body；用户已点击别处时不抢焦点。
        if (active && active !== document.body) return;
        if (opener.isConnected) opener.focus();
      });
    };
  }, [shellOverlayOpen]);
  // WS1 P1-10（VS-A11Y-05）：所有模态对话框（含 features.tsx 的弹层）统一的焦点管理。
  // 打开时若焦点不在最上层对话框内，移到其已有的关闭按钮或第一个可聚焦控件；
  // 关闭后若焦点落到 body，回到仍打开的上一层对话框，或回到打开它的控件。
  useEffect(() => {
    const MODAL = '[role="dialog"][aria-modal="true"], [role="alertdialog"]';
    const FOCUSABLE =
      'button:not([disabled]), [href], input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    let open = new Set<Element>(document.querySelectorAll(MODAL));
    let frame = 0;
    // Focus trail: each modal remembers the newest focused control outside it when
    // it opens, so closing an upper layer returns focus into the layer below.
    const trail: HTMLElement[] = [];
    const returnTo = new WeakMap<Element, HTMLElement | null>();
    const onTrail = (event: FocusEvent) => {
      if (!(event.target instanceof HTMLElement)) return;
      trail.push(event.target);
      if (trail.length > 8) trail.shift();
    };
    // Tab / Shift+Tab stay inside the topmost modal (a dialog with its own trap
    // calls preventDefault first and is left alone).
    // Modals seen opening / closing since the last sync, tracked on every DOM
    // mutation (not only in the deferred sync) so a layer that opens and closes
    // before sync runs still hands focus back to the layer below.
    let fresh: HTMLElement[] = [];
    let removedSince: Element[] = [];
    const track = () => {
      const current = [...document.querySelectorAll<HTMLElement>(MODAL)];
      for (const d of current)
        if (!open.has(d)) {
          fresh.push(d);
          returnTo.set(d, [...trail].reverse().find((el) => el.isConnected && !d.contains(el)) ?? null);
        }
      for (const d of open) if (!d.isConnected) removedSince.push(d);
      open = new Set(current);
    };
    const onTab = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || event.defaultPrevented) return;
      const layers = document.querySelectorAll<HTMLElement>(MODAL);
      const top = layers[layers.length - 1];
      if (!top) return;
      const items = [...top.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.getClientRects().length > 0,
      );
      const active = document.activeElement as HTMLElement | null;
      const inside = !!active && active !== top && top.contains(active);
      if (items.length === 0) {
        event.preventDefault();
        top.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (active === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    const sync = () => {
      frame = 0;
      const now = [...document.querySelectorAll<HTMLElement>(MODAL)];
      track();
      const added = fresh.some((d) => d.isConnected);
      const gone = removedSince;
      const removed = gone.length > 0;
      fresh = [];
      removedSince = [];
      const active = document.activeElement as HTMLElement | null;
      const top = now[now.length - 1];
      // The control recorded when the closed upper layer opened, if it sits in the
      // layer that is now on top.
      const back =
        removed && top
          ? gone
              .map((d) => returnTo.get(d))
              .find((el): el is HTMLElement => !!el && el.isConnected && top.contains(el))
          : undefined;
      // Retry for a few frames: the lower layer can be briefly unfocusable while
      // the upper one tears down; stop as soon as focus lands somewhere else.
      const refocus = (target: HTMLElement, attempt: number) => {
        if (!target.isConnected) return;
        target.focus();
        const current = document.activeElement;
        if (current !== target && (!current || current === document.body) && attempt < 40)
          window.setTimeout(() => refocus(target, attempt + 1), 16);
      };
      // Checked first: a lower layer that opened and an upper layer that closed within
      // one tick (Ctrl+K, then Escape, before this sync ran) must not fall back to the
      // lower layer's first control.
      if (back && top && (!active || active === document.body || !top.contains(active))) {
        refocus(back, 0);
      } else if (added && top && !top.contains(active)) {
        (top.querySelector<HTMLElement>(".form-modal-close") ?? top.querySelector<HTMLElement>(FOCUSABLE) ?? top).focus();
      } else if (removed && (!active || active === document.body)) {
        if (top) {
          refocus(top.querySelector<HTMLElement>(FOCUSABLE) ?? top, 0);
        }
        else {
          // 打开者若已因重渲染卸载，按其已有 aria-label 找回同一控件；
          // 打开者在关闭后的若干帧内才可聚焦（重新布局/悬停区域）时逐帧重试，焦点被用户移走则停止。
          const restore = (attempt: number) => {
            const opener = lastOutsideFocusRef.current;
            const label = opener?.getAttribute("aria-label");
            const target = opener?.isConnected
              ? opener
              : label
                ? document.querySelector<HTMLElement>(`button[aria-label="${CSS.escape(label)}"]`)
                : null;
            if (!target) return;
            target.focus();
            const current = document.activeElement;
            if (current !== target && (!current || current === document.body) && attempt < 40) {
              window.setTimeout(() => restore(attempt + 1), 16);
            }
          };
          restore(0);
        }
      }
    };
    // 用定时任务而非 requestAnimationFrame：后台/无头页面会暂停动画帧，焦点归还不能依赖它。
    const observer = new MutationObserver(() => {
      track();
      if (!frame) frame = window.setTimeout(sync, 0);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("focusin", onTrail);
    document.addEventListener("keydown", onTab);
    return () => {
      observer.disconnect();
      document.removeEventListener("focusin", onTrail);
      document.removeEventListener("keydown", onTab);
      window.clearTimeout(frame);
    };
  }, []);
const createTask = (input: TaskInput) => {
    try {
      commitTasks(
        addTask(studio, input),
        `已创建任务「${input.title.trim()}」，进入待处理`,
      );
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "创建任务失败");
    }
  };
  const transitionTaskById = (id: string, action: TaskTransition) => {
    const next = transitionTask(studio, id, action);
    if (next === studio) return;
    const task = next.tasks.find((t) => t.id === id);
    const label = task ? taskStateLabels[task.state] : "";
    const message =
      action === "advance"
        ? `任务已推进到「${label}」`
        : action === "back"
          ? `任务已退回到「${label}」`
          : `任务已重开，回到「${label}」`;
    commitTasks(next, message);
  };
  const updateTaskMetaById = (
    id: string,
    patch: { assignee?: string; dueAt?: string; description?: string },
  ) => {
    try {
      const next = updateTaskMeta(studio, id, patch);
      if (next === studio) return;
      const before = studio.tasks.find((t) => t.id === id);
      const after = next.tasks.find((t) => t.id === id);
      let message = "任务信息已更新";
      if (before && after && before.assignee !== after.assignee)
        message = after.assignee
          ? `负责人已改为 ${after.assignee}`
          : "负责人已清除（未指派）";
      else if (before && after && before.dueAt !== after.dueAt)
        message = after.dueAt ? "截止时间已更新" : "截止时间已清除";
      commitTasks(next, message);
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "更新任务失败");
    }
  };
  const storageBlocked =
    (boot.kind === "corrupt" || boot.kind === "legacy") && !recovered;
  const recoveryRaw =
    boot.kind === "corrupt" || boot.kind === "legacy" ? boot.raw : "";
  const recoveryMessage =
    boot.kind === "legacy"
      ? `检测到旧版本数据（schemaVersion=${String(boot.version)}），当前版本为 1。`
      : boot.kind === "corrupt"
        ? `本地数据已损坏（${boot.reason}）。`
        : "";
  const onExportBackup = () => {
    downloadTextFile(backupFilename(), serializeBackup(studio));
    showToast(`已导出全量备份（JSON）。${BACKUP_MEDIA_NOTICE}`);
  };
  const onImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    let text: string;
    try {
      text = await file.text();
    } catch {
      setImportError({ reason: "文件读取失败，请重试", fileName: file.name });
      return;
    }
    const result = parseBackup(text);
    if (!result.ok) {
      setImportError({ reason: result.reason, fileName: file.name });
      return;
    }
    setImportError(null);
    setPendingImport({ state: result.state, fileName: file.name });
  };
  const confirmImport = () => {
    if (!pendingImport) return;
    const saved = commit(pendingImport.state);
    notifyMediaChanged();
    if (saved) {
      showToast(
        `备份已导入，还原 ${pendingImport.state.products.length} 件商品`,
      );
    }
    setPendingImport(null);
  };
  const exportRaw = () => {
    if (!recoveryRaw) return;
    downloadTextFile(backupFilename("businesshub-raw"), recoveryRaw);
    setRawExported(true);
  };
  const confirmRecoveryReset = () => {
    const saved = commit(clearState());
    setRecovered(true);
    if (saved) showToast("已重置为演示数据");
  };
  const importBatch = (
    inputs: ProductInput[],
  ): { error: string | null; written: number } => {
    try {
      const next = bulkImport(studio, inputs);
      const written = next.products.length - studio.products.length;
      try {
        saveState(next);
      } catch {
        return {
          error: "浏览器存储不可用，写入已回滚（0 行落库），请重试",
          written: 0,
        };
      }
      applyStudio(next);
      showToast(`导入成功：写入 ${written} 行`);
      return { error: null, written };
    } catch (error) {
      return {
        error:
          error instanceof Error
            ? error.message
            : "写入失败（0 行落库），请重试",
        written: 0,
      };
    }
  };
  const currentTitle: Record<View, string> = {
    overview: "总览",
    products: "商品",
    site: "站点生成",
    automations: "运营自动化",
    tasks: "任务",
    cloud: "云端与 AI",
  };
  const defaultWorkspaceBrand = "Atelier Noma";
  const workspaceLabel = cloudSession
    ? cloudSession.tenant.name
    : studio.site.brand || defaultWorkspaceBrand;
  // Accessible name falls back when a restored cloud session has a blank or
  // missing tenant name; the visible label stays unchanged.
  const workspaceAriaLabel =
    cloudSession?.tenant?.name?.trim() ||
    studio.site.brand?.trim() ||
    defaultWorkspaceBrand;
  const editProduct = (id: string, input: ProductInput) => {
    const updated = runEventDrivenWorkflows(updateProduct(studio, id, input));
    if (commit(updated)) showToast("商品草稿已保存，等待审核");
  };
  const addNewProduct = (input: ProductInput) => {
    const added = runEventDrivenWorkflows(addProduct(studio, input));
    if (commit(added)) showToast("新商品草稿已创建");
  };
  /** 返回是否已生成并写入本地；false 时调用方不得继续导出/恢复等后续动作。 */
  const onGenerateSite = (draft: SiteDraft): boolean => {
    let generated: StudioState;
    try {
      generated = runEventDrivenWorkflows(generateSite(studio, draft));
    } catch {
      showErrorToast("请填写品牌名、主标题和按钮文案，并检查字段长度");
      return false;
    }
    if (!commitPersistFirst(generated)) return false;
    showToast("站点草稿已生成，已创建审核任务");
    return true;
  };
  /** R1#4: the legacy default-site save path, shared with the dirty-switch Save. */
  const buildDefaultSite = (state: StudioState, draft: SiteDraft): StudioState =>
    runEventDrivenWorkflows(generateSite(state, draft));
  // M2-S8b Slice 1c: cloud sites hydrate from the server on login, on reload with a saved
  // session, after refreshCloudAccess and when an unhydrated site is selected. An answer that
  // lands after a session, tenant, user or sign-out change (or a newer hydration) is dropped.
  /**
   * Role 2 r1 R2: every site-default write (PATCH, release, restore, archive, restore) bumps the
   * workspace revision on the server; raise the session revision monotonically for the same
   * session so later CloudWorkbench pushes never send a stale one. Siblings never count.
   */
  const syncCloudDefaultRevision = (started: CloudSession, nextState: StudioState) => {
    const current = cloudSessionRef.current;
    if (!current || !isSameCloudSession(started, current)) return;
    const bumped = cloudDefaultRevisionBump(current, nextState);
    if (bumped) handleCloudSessionChange(bumped);
  };
  /** Role 1 r4 Item 2: one ticket gate for App and SiteWorkspace (passed as cloudHydrationGate). */
  const hydrationGateRef = useRef<CloudHydrationGate>(createCloudHydrationGate());
  const [sourceLoad, setSourceLoad] = useState<{
    key: string;
    status: "loading" | "ready" | "failed";
  } | null>(null);
  const hydrateCloudSiteState = async (explicit = false): Promise<void> => {
    const started = cloudSessionRef.current;
    if (!started) return;
    const key = cloudSiteViewKey(started);
    const loading = { key, status: "loading" } as const;
    setSourceLoad(loading);
    const accepted = await runAppCloudHydration({
      gate: hydrationGateRef.current,
      started,
      read: () => studioRef.current,
      now: new Date().toISOString(),
      currentSession: () => cloudSessionRef.current,
      onSourceLoad: (status) => setSourceLoad({ key, status }),
      // M2-S8b Slice 1d: managers also hydrate the listing source; its failure keeps the sites.
      extend: (sites) => hydrateCloudListingSource(started, sites),
      accept: (next) => {
        // M2-S8b Slice 2b: site-default's server revision is the workspace revision (GET /sites
        // may reconcile and bump it), so later CloudWorkbench pushes never send a stale one.
        syncCloudDefaultRevision(started, next);
        if (next === studioRef.current) return;
        if (explicit) {
          commitPersistFirst(next);
          return;
        }
        // Passive hydration is a read: memory only, never a localStorage write.
        applyStudio(next);
      },
      // A background hydration failure never replaces the active toast.
      fail: (err) => {
        setSourceLoad({ key, status: "failed" });
        if (explicit) showToast(formatSiteError(err));
      },
    });
    if (!accepted) {
      // A workspace upload can supersede this load. Leave newer loads and explicit failures alone.
      setSourceLoad((current) => current === loading ? { key, status: "ready" } : current);
    }
  };
  hydrateSitesRef.current = hydrateCloudSiteState;
  /** M2-S8b Slice 2b: explicit Refresh in Sites/Builder re-reads access and re-hydrates. */
  const refreshCloudSites = async (): Promise<void> => {
    await refreshCloudAccess();
    await hydrateCloudSiteState(true);
  };
  const hydratedSitesKey = useRef<string | null>(null);
  const activeSiteUnresolved = Boolean(cloudSession) && !siteBuilderSource(studio, siteActiveId);
  const siteHydrationWanted =
    view === "site" || siteActiveId !== DEFAULT_SITE_ID || activeSiteUnresolved || view === "tasks" || view === "automations";
  const canReadSite = (id: string) => !cloudSession ||
    (!cloudSiteAccessDenied && Boolean(cloudSiteCaps(cloudSession, studio, id)?.canReadSite));
  siteHydrationWantedRef.current = () =>
    siteHydrationWanted || (studioRef.current.sites?.length ?? 0) > 0;
  useEffect(() => {
    if (!cloudSession) {
      hydratedSitesKey.current = null;
      return;
    }
    if (!siteHydrationWanted) return;
    const key = cloudSiteViewKey(cloudSession);
    if (hydratedSitesKey.current === key && !activeSiteUnresolved) return;
    hydratedSitesKey.current = key;
    void hydrateSitesRef.current();
  }, [cloudSession, siteActiveId, activeSiteUnresolved, siteHydrationWanted]);
  /**
   * M2-S8b Slice 1c: cloud Builder save. PATCH the server first (live revision), then fold the
   * answer; an answer for a replaced or signed-out session is dropped (false). Errors reject
   * so Builder keeps the edits and offers the manual retry.
   */
  const saveCloudSiteDraft = async (draft: SiteDraft): Promise<boolean> => {
    const started = cloudSessionRef.current;
    if (!started) return false;
    const answer = await patchCloudSiteDraft(started, siteActiveId, draft);
    const current = cloudSessionRef.current;
    if (!current || !isSameCloudSession(started, current)) return false;
    const next = applyServerSite(studioRef.current, answer, new Date().toISOString(), cloudSiteViewKey(started));
    if (!commitPersistFirst(next)) return false;
    syncCloudDefaultRevision(started, next);
    return true;
  };
  /** R1#4: Builder's own Save, bound to the active site (default keeps the legacy path). */
  const onSaveActiveSite = (draft: SiteDraft): boolean => {
    if (siteActiveId === DEFAULT_SITE_ID) return onGenerateSite(draft);
    const result = saveSiteEdits(
      studio,
      siteActiveId,
      { builder: draft, order: null },
      commitPersistFirst,
      new Date().toISOString(),
      buildDefaultSite,
    );
    if (!result.ok) {
      if (result.errorCode) showErrorToast(siteCommandErrorCopy(result.errorCode));
      return false;
    }
    showToast("站点草稿已保存");
    return true;
  };
  /** R1#4: Discard drops only the active site's Builder edits (Builder remounts). */
  const discardBuilderEdits = () => {
    setBuilderPending(null);
    setBuilderEpoch((epoch) => epoch + 1);
  };
  const handleUpdateWorkflowConfig = (
    id: "stock" | "content" | "readiness",
    patch: Partial<WorkflowConfig>,
  ) => {
    const next = updateWorkflowConfig(studio, id, patch);
    if (!commit(next)) return;
    if (patch.lowStockThreshold !== undefined) {
      showToast(`低库存检查阈值已更新为 < ${patch.lowStockThreshold} 件`);
    } else if (patch.autoRunOnChange !== undefined) {
      showToast(
        patch.autoRunOnChange
          ? "已开启目录变更自动巡检"
          : "已关闭目录变更自动巡检",
      );
    }
  };
  const handleManualAutoResolve = () => {
    const res = autoResolveTasks(studio);
    if (res.resolvedCount === 0) {
      showToast("当前没有已满足修复条件的自动化待办需要核销");
      return;
    }
    if (!commit(res.state)) return;
    showToast(`已自动核销 ${res.resolvedCount} 项已修复的自动化任务`);
  };
  const onRelease = () => {
    try {
      // U-01: cloud history is never trimmed; over budget is a save failure.
      const { state: next, outcome } = createReleaseWithOutcome(
        studio,
        cloudSession ? "cloud" : "local",
      );
      if (!outcome.ok) {
        showErrorToast(outcome.error);
        return;
      }
      const createdVersion = next.releases[0]?.version ?? 1;
      if (!commit(next)) return;
      showToast(`已创建本地版本 #${createdVersion}，未发布到公网`);
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "快照保存失败");
    }
  };
  const onRestoreReleaseById = (
    releaseId: string,
  ):
    | { ok: true; version: number; trimmedTotal: number; nearQuota: boolean }
    | { ok: false; error: string } => {
    let enforced;
    try {
      enforced = restoreRelease(
        studio,
        releaseId,
        cloudSession ? "cloud" : "local",
      );
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "恢复失败",
      };
    }
    const historyOutcome = releaseSaveOutcome(enforced);
    if (!historyOutcome.ok) {
      return { ok: false, error: historyOutcome.error };
    }
    const stamped = stampOnboardingMeta(enforced.state);
    try {
      saveState(stamped);
    } catch {
      return {
        ok: false,
        error:
          "浏览器存储不可用：恢复写入已回滚，当前草稿与历史快照未被修改，请重试",
      };
    }
    applyStudio(stamped);
    const trimMsg =
      enforced.trimmedTotal > 0
        ? `（已按上限自动淘汰 ${enforced.trimmedTotal} 份最旧快照）`
        : "";
    showToast(
      `已恢复并生成本地版本 #${enforced.newVersion}，历史快照完整保留${trimMsg}`,
    );
    return {
      ok: true,
      version: enforced.newVersion,
      trimmedTotal: enforced.trimmedTotal,
      nearQuota: enforced.nearQuota,
    };
  };
  const onRevertRestore = () => {
    const next = revertRestoreBackup(studio);
    if (next === studio) return;
    if (commit(next)) showToast("已回退到恢复前自动保存的站点草稿");
  };
  // M2-S8b F2: snapshot, restore and backup revert act on the active site; site-default
  // keeps its legacy handlers (toast, trimming and quota warning unchanged).
  // M2-S8b Slice 2d: with `serverRelease` (cloud, any site incl. site-default) the entry
  // carries the server's id/version and is built on the latest studio (the call lands after
  // an await); without it, local mode keeps the legacy default path unchanged.
  const onReleaseActiveSite = (serverRelease?: Parameters<typeof createSiteRelease>[2]) => {
    if (siteActiveId === DEFAULT_SITE_ID && !serverRelease) return onRelease();
    try {
      const base = serverRelease ? studioRef.current : studio;
      const { state: next, outcome, newVersion } = createSiteRelease(base, siteActiveId, serverRelease);
      if (!outcome.ok) {
        showErrorToast(outcome.error);
        return;
      }
      if (!commit(next)) return;
      // Reuses the approved App.tsx:1217 copy so M2-S8b adds no new zh-CN toast strings.
      showToast(`已创建本地版本 #${newVersion ?? serverRelease?.version ?? 1}，未发布到公网`);
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "快照保存失败");
    }
  };
  const onRestoreActiveSiteRelease = (
    releaseId: string,
    serverRelease?: Parameters<typeof restoreSiteRelease>[3],
    /** Role 1 r2 Item 2: the selected server version of a metadata-only cloud row. */
    targetVersion?: number,
  ): ReturnType<typeof onRestoreReleaseById> => {
    if (siteActiveId === DEFAULT_SITE_ID && !serverRelease) return onRestoreReleaseById(releaseId);
    let res;
    try {
      const base = serverRelease ? studioRef.current : studio;
      res = restoreSiteRelease(base, siteActiveId, releaseId, serverRelease, targetVersion);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "恢复失败" };
    }
    if (!res.outcome.ok) return { ok: false, error: res.outcome.error };
    if (res.newVersion === null) return { ok: false, error: "恢复失败" };
    if (!commit(res.state)) {
      return {
        ok: false,
        error: "浏览器存储不可用：恢复写入已回滚，当前草稿与历史快照未被修改，请重试",
      };
    }
    // Reuses the approved App.tsx:1260 copy so M2-S8b adds no new zh-CN toast strings.
    showToast(`已恢复并生成本地版本 #${res.newVersion}，历史快照完整保留`);
    return { ok: true, version: res.newVersion, trimmedTotal: 0, nearQuota: false };
  };
  /** Slice 2d: fold a refreshed GET /sites/:id; an answer for a replaced session is dropped. */
  const applyCloudSiteDetail = (
    started: CloudSession,
    answer: Parameters<typeof applyServerSite>[1],
  ) => {
    const current = cloudSessionRef.current;
    if (!current || !isSameCloudSession(started, current)) return;
    const next = applyServerSite(studioRef.current, answer, new Date().toISOString(), cloudSiteViewKey(started));
    if (next !== studioRef.current && commitPersistFirst(next)) syncCloudDefaultRevision(started, next);
  };
  /** Role 2 r1 R2: SiteWorkspace's commits also raise the session revision for site-default. */
  const commitSiteWorkspace = (next: StudioState): boolean => {
    if (!commitPersistFirst(next)) return false;
    const session = cloudSessionRef.current;
    if (session) syncCloudDefaultRevision(session, next);
    return true;
  };
  /**
   * Role 2 r1 R4: with `cloud`, Builder already PATCHed the backup draft/flags at the live
   * revision; revert on the latest studio and fold the server answer (a replaced session is
   * dropped). Without it, local mode stays local-only.
   */
  const onRevertActiveSiteRestore = (cloud?: {
    session: CloudSession;
    answer: Parameters<typeof applyServerSite>[1];
  }) => {
    if (cloud) {
      const current = cloudSessionRef.current;
      if (!current || !isSameCloudSession(cloud.session, current)) return;
      const base = studioRef.current;
      let reverted;
      try {
        reverted =
          siteActiveId === DEFAULT_SITE_ID
            ? revertRestoreBackup(base)
            : revertSiteRestoreBackup(base, siteActiveId);
      } catch (error) {
        showErrorToast(error instanceof Error ? error.message : "恢复失败");
        return;
      }
      const next = applyServerSite(reverted, cloud.answer, new Date().toISOString(), cloudSiteViewKey(cloud.session));
      if (!commitPersistFirst(next)) return;
      syncCloudDefaultRevision(cloud.session, next);
      showToast("已回退到恢复前自动保存的站点草稿");
      return;
    }
    if (siteActiveId === DEFAULT_SITE_ID) return onRevertRestore();
    let next;
    try {
      next = revertSiteRestoreBackup(studio, siteActiveId);
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "恢复失败");
      return;
    }
    if (next === studio) return;
    if (commit(next)) showToast("已回退到恢复前自动保存的站点草稿");
  };
  const openProductsWithPreset = (preset: {
    status?: string;
    query?: string;
  }) => {
    setCatalogPreset({ ...preset, tick: Date.now() });
    setView("products");
  };
  const onSkipOnboarding = () => {
    const next = dismissOnboarding(studio);
    if (commit(next)) showToast("已跳过引导，可从总览底部重新打开");
  };
  const onRestartOnboarding = () => {
    const next = restartOnboarding(studio);
    if (commit(next)) showToast("已重新打开使用引导");
  };
  const onMarkOnboardingSeen = () => {
    if (studio.onboarding?.seenAt) return;
    commit(markOnboarding(studio, {}));
  };
  // O6（#23 规格 §5/§6）：先持久化成功再更新界面（与 O4 commitTasks 同一可靠性方向）。
  // 存储失败时 0 任务写入，内存记录 failed run 并显示页面级错误条；重试生成新 runId，
  // 旧失败记录保留，dedupeKey 保证任务不重复增长。
  const runAutomation = (id: string) => {
    const flow = studio.workflows.find((item) => item.id === id);
    if (!flow || !flow.enabled) {
      showErrorToast("该规则已暂停，启用后才能运行");
      return;
    }
    let next: StudioState;
    try {
      next = runWorkflow(studio, id);
    } catch {
      next = recordFailedRun(
        studio,
        id,
        "规则执行出现意外异常，本次未写入任何任务，请重试",
      );
    }
    if (next === studio) return;
    const run = next.runs[0];
    if (run.status === "failed") {
      commit(next);
      setRunError({
        runId: run.id,
        workflowId: id,
        reason: run.failedReason ?? "运行失败，请重试",
      });
      return;
    }
    next = stampOnboardingMeta(next);
    try {
      saveState(next);
    } catch {
      const failed = recordFailedRun(
        studio,
        id,
        "浏览器存储不可用，本次运行未写入任何任务，请重试",
      );
      applyStudio(failed);
      setRunError({
        runId: failed.runs[0].id,
        workflowId: id,
        reason: failed.runs[0].failedReason ?? "运行失败，请重试",
      });
      return;
    }
    applyStudio(next);
    setRunError(null);
    showToast(
      run.createdTasks > 0
        ? `「${run.title}」运行完成：新建 ${run.createdTasks} 项任务${
            run.dedupedCount ? `，跳过 ${run.dedupedCount} 项重复` : ""
          }`
        : `「${run.title}」运行完成：无需处理，未新建任务`,
    );
  };
  const openRunTasks = (run: Run) => {
    if (!run.taskIds?.length) return;
    setTaskFilter({ runId: run.id, title: run.title, taskIds: run.taskIds });
    setView("tasks");
  };

  if (storageBlocked) {
    return (
      <div className="form-modal">
        <div
          className="card"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="storage-blocked-title"
        >
          <h2 id="storage-blocked-title">数据读取异常</h2>
          <p>
            {recoveryMessage}
            为避免覆盖你的真实数据，尚未载入演示数据。请先导出原始数据妥善保存，再确认重置。
          </p>
          <pre
            style={{
              maxHeight: 160,
              overflow: "auto",
              fontSize: 10,
              background: "var(--ink-100)",
              padding: 8,
              borderRadius: 6,
            }}
          >
            {recoveryRaw.slice(0, 2000)}
            {recoveryRaw.length > 2000 ? "…" : ""}
          </pre>
          {rawExported && <p role="status">原始数据已导出，请妥善保存文件。</p>}
          {recoveryStep === "warn" ? (
            <div className="modal-actions">
              <button className="button button-secondary" onClick={exportRaw}>
                导出原始数据
              </button>
              <button
                className="button button-primary"
                autoFocus
                onClick={() => setRecoveryStep("confirm")}
              >
                确认重置
              </button>
            </div>
          ) : (
            <>
              <p>
                重置将清除当前浏览器中的异常数据并恢复演示数据，不可撤销。请确认已导出原始数据。
              </p>
              <div className="modal-actions">
                <button
                  className="button button-secondary"
                  onClick={() => setRecoveryStep("warn")}
                >
                  取消
                </button>
                <button
                  className="button button-primary"
                  autoFocus
                  onClick={confirmRecoveryReset}
                >
                  确认重置
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="brand-lockup">
          <div className="brand-mark">
            <span />
            <span />
            <span />
          </div>
          <div>
            <div className="brand-name">
              business<span>hub</span>
            </div>
            <div className="brand-product">STUDIO</div>
          </div>
          <button
            className="mobile-close"
            onClick={() => setMobileNav(false)}
            aria-label="关闭菜单"
          >
            <Icon name="x" size={18} />
          </button>
        </div>
        <button
          type="button"
          className="workspace-switcher workspace-switcher-btn"
          aria-haspopup="dialog"
          aria-expanded={activePopover === "workspace"}
          aria-label="切换工作区与快捷操作"
          onClick={() =>
            setActivePopover((cur) => (cur === "workspace" ? null : "workspace"))
          }
        >
          <div className="workspace-avatar">
            {(studio.site.brand || "A")[0].toUpperCase()}
          </div>
          <div className="workspace-copy">
            <strong>{cloudSession ? cloudSession.tenant.name : studio.site.brand || "Atelier Noma"}</strong>
            <span>{cloudSession ? `云端租户 · r${cloudSession.revision ?? 1}` : "本地主工作区"}</span>
          </div>
          <Icon name="chevron-down" size={15} />
        </button>
        <div className="nav-section-label">工作台</div>
        <nav className="primary-nav" aria-label="主导航">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={view === item.id ? "page" : undefined}
              className={`nav-item ${view === item.id ? "active" : ""}`}
              onClick={() => {
                setView(item.id);
                setMobileNav(false);
                setActivePopover(null);
              }}
            >
              <Icon name={item.icon} size={18} />
              <span>{item.label}</span>
              {item.id === "products" && (
                <span className="nav-count">
                  {studio.products.filter((p) => p.status !== "archived").length}
                </span>
              )}
              {item.id === "automations" && (
                <span className="nav-count nav-count-indigo">
                  {studio.workflows.filter((flow) => flow.enabled).length}
                </span>
              )}
              {item.id === "tasks" && (
                <span className="nav-count">
                  {studio.tasks.filter((task) => task.state !== "done").length}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className="nav-section-label nav-section-spaced">配置</div>
        <nav className="secondary-nav" aria-label="配置导航">
          <button
            type="button"
            className="nav-item"
            onClick={() => {
              setView("cloud");
              setMobileNav(false);
              setActivePopover(null);
            }}
          >
            <Icon name="settings" size={18} />
            <span>团队与设置</span>
          </button>
          <button
            type="button"
            className="nav-item"
            onClick={() => {
              setHelpOpen(true);
              setMobileNav(false);
              setActivePopover(null);
            }}
          >
            <Icon name="help" size={18} />
            <span>帮助中心</span>
            <Icon name="external" size={14} />
          </button>
        </nav>
        <div className="sidebar-bottom">
          <div className="plan-card">
            <div className="plan-card-top">
              <span className="plan-icon">
                <Icon name="sparkles" size={14} />
              </span>
              <span>{cloudSession ? "云端多模型配额" : "双轨运行状态"}</span>
              <span className="plan-arrow">↗</span>
            </div>
            <p>
              {cloudSession
                ? `已连接租户「${cloudSession.tenant.name}」，支持 AI 预算熔断守卫`
                : "当前为本地浏览器存储模式，连接云端后开启多模型与 Shopify 同步"}
            </p>
            <button
              type="button"
              onClick={() => {
                setView("cloud");
                setMobileNav(false);
                setActivePopover(null);
              }}
            >
              {cloudSession ? "查看用量与同步" : "去连接云端租户"}
            </button>
          </div>
          <button
            type="button"
            className="user-profile user-profile-btn"
            aria-haspopup="dialog"
            aria-expanded={activePopover === "account"}
            aria-label="打开侧栏账户菜单"
            onClick={() =>
              setActivePopover((cur) => (cur === "account" ? null : "account"))
            }
          >
            <div className="profile-avatar">
              {(cloudSession?.user.displayName || "MC")
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div className="profile-copy">
              <strong>{cloudSession?.user.displayName ?? "Miko Chen"}</strong>
              <span>{cloudSession ? cloudSession.role : "本地管理员"}</span>
            </div>
            <Icon name="dots" size={17} />
          </button>
        </div>
      </aside>
      {mobileNav && (
        <button
          className="sidebar-backdrop"
          onClick={() => setMobileNav(false)}
          aria-label="关闭菜单"
        />
      )}
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu"
              onClick={() => setMobileNav(true)}
              aria-label="打开菜单"
            >
              <Icon name="menu" size={20} />
            </button>
            <div className="breadcrumb">
              <button
                type="button"
                className="breadcrumb-ws-btn"
                aria-label={workspaceAriaLabel}
                onClick={() =>
                  setActivePopover((cur) =>
                    cur === "workspace" ? null : "workspace",
                  )
                }
              >
                <span>{workspaceLabel}</span>
                <Icon name="chevron-down" size={13} />
              </button>
              <i /> <strong>{currentTitle[view]}</strong>
            </div>
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              className="global-search global-search-btn"
              aria-label="打开全局搜索（Cmd/Ctrl+K）"
              data-testid="global-search-trigger"
              onClick={() => {
                setActivePopover(null);
                setSearchOpen(true);
              }}
            >
              <Icon name="search" size={17} />
              <span>搜索商品 / 任务 / 页面</span>
              <kbd className="search-kbd">⌘K</kbd>
            </button>
            <button
              type="button"
              className="icon-button notification-button"
              aria-label="通知"
              aria-haspopup="dialog"
              aria-expanded={activePopover === "notifications"}
              onClick={() =>
                setActivePopover((cur) =>
                  cur === "notifications" ? null : "notifications",
                )
              }
            >
              <Icon name="bell" size={18} />
              {studio.tasks.some((t) => t.state !== "done") && <span />}
            </button>
            <button
              type="button"
              className="top-avatar"
              aria-label="打开账户菜单"
              aria-haspopup="dialog"
              aria-expanded={activePopover === "account"}
              onClick={() =>
                setActivePopover((cur) => (cur === "account" ? null : "account"))
              }
            >
              {(cloudSession?.user.displayName || "MC")
                .slice(0, 2)
                .toUpperCase()}
            </button>
          </div>
        </header>
        <div className="page-content">
          <div className="demo-banner" style={{ flexWrap: "wrap" }}>
            <span>
              <Icon name="alert" size={15} />
            </span>
            <p>
              {cloudSession ? (
                <>
                  <strong>双轨云端模式</strong> 已连接租户「
                  {cloudSession.tenant.name}」（版本 r
                  {cloudSession.revision ?? 1}），支持多端乐观锁同步与 AI 文案建议审核。
                  {BACKUP_MEDIA_NOTICE}。
                </>
              ) : (
                <>
                  <strong>演示模式</strong>{" "}
                  数据保存在当前浏览器；商品、站点和自动化动作尚未连接 BusinessHub
                  线上 API。{BACKUP_MEDIA_NOTICE}。
                </>
              )}
            </p>
            <div className="media-local-note" data-testid="media-local-note">
              <span className="media-usage-pill" data-testid="media-usage-pill">
                本地图片占用约 {formatBytesMB(mediaBytes)} MB ·{" "}
                <span data-testid="images-local-label">
                  {IMAGES_STAY_LOCAL_LABEL}
                </span>
              </span>
              <small
                className="media-local-sentence"
                data-testid="images-local-sentence"
              >
                {IMAGES_STAY_LOCAL_SENTENCE}
              </small>
            </div>
            <button onClick={onExportBackup}>导出备份</button>
            <button onClick={() => fileRef.current?.click()}>导入备份</button>
            <button onClick={() => setResetOpen(true)}>重置演示数据</button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              style={{ display: "none" }}
              aria-label="选择备份文件"
              onChange={onImportFile}
            />
          </div>
          {importError && (
            <div
              className="card"
              role="alert"
              style={{ marginBottom: 16, borderColor: "var(--red)" }}
            >
              <p style={{ margin: 0 }}>
                导入失败（{importError.fileName}）：{importError.reason}
                。当前数据未被修改。
              </p>
              <div className="modal-actions">
                <button
                  className="button button-secondary"
                  onClick={() => setImportError(null)}
                >
                  关闭
                </button>
                <button
                  className="button button-primary"
                  onClick={() => fileRef.current?.click()}
                >
                  重新选择文件
                </button>
              </div>
            </div>
          )}
          {view === "overview" && (
            <>
            <Overview
              studio={studio}
              cloudSession={cloudSession}
              initialCollapsed={wasSeenBeforeMount}
              onNavigate={setView}
              onOpenPreview={() => setPreviewModalOpen(true)}
              onOpenProductSku={(sku) => openProductsWithPreset({ query: sku })}
              onSkipOnboarding={onSkipOnboarding}
              onRestartOnboarding={onRestartOnboarding}
              onExpandSeen={onMarkOnboardingSeen}
            />
            <SiteOverviewSummary
              state={studio}
              cloudSession={cloudSession}
              cloudAccessDenied={cloudSiteAccessDenied}
              onRefreshCloudAccess={refreshCloudAccess}
              onCloudSiteRevoked={handleCloudSiteRevoked}
              onOpenSite={(id, opener) => {
                setSiteFocus({ id, nonce: Date.now(), opener });
                setView("site");
              }}
            />
            </>
          )}
          {view === "products" && (
            <Catalog
              state={studio}
              preset={catalogPreset}
              mediaVersion={mediaVersion}
              cloudSession={cloudSession}
              onMediaChanged={notifyMediaChanged}
              onEdit={editProduct}
              onAdd={addNewProduct}
              onImportBatch={importBatch}
              onApply={applyCatalogAction}
              onToast={showToast}
              onApproveCloud={
                cloudSession
                  ? async (id) => {
                      const started = cloudSessionRef.current;
                      if (!started) return { kind: "discarded" };
                      const startedState = studioRef.current;
                      const res = await approveProductInCloud(
                        started,
                        startedState,
                        id,
                        { serverSnapshot: serverSnapshotFor(started) || undefined },
                      );
                      // Defect 1: the session may have logged out or switched
                      // tenant while the request was in flight. Compare with
                      // the CURRENT session; on mismatch drop everything.
                      const current = cloudSessionRef.current;
                      if (!current || !isSameCloudSession(started, current)) {
                        return { kind: "discarded" };
                      }
                      // Round 3/4: the local workspace changed while the
                      // request was in flight. Keep it and leave the session
                      // revision and server snapshot as they were, so the
                      // next push gets 409 instead of reverting the approval.
                      if (
                        res.kind === "applied" &&
                        studioRef.current !== startedState
                      ) {
                        return {
                          kind: "error",
                          message: APPROVED_BUT_LOCAL_EDITS_KEPT_MESSAGE,
                        };
                      }
                      if (res.kind !== "applied") {
                        if (res.serverState) {
                          storeServerSnapshot(current, res.serverState);
                        }
                        return res;
                      }
                      // Defect 3: persist first; a failed local save is never
                      // reported as success and leaves the page unchanged.
                      const next = stampOnboardingMeta(res.state);
                      const saved = attemptSave(() => saveState(next));
                      if (!saved.ok) {
                        // Round 5: the local state is still pre-approve, so
                        // the sync base (revision + snapshot) stays too; the
                        // next push gets 409 instead of reverting the approval.
                        return {
                          kind: "error",
                          message: APPROVED_BUT_LOCAL_SAVE_FAILED_MESSAGE,
                        };
                      }
                      if (res.serverState) {
                        storeServerSnapshot(current, res.serverState);
                      }
                      handleCloudSessionChange({
                        ...current,
                        revision: res.revision,
                      });
                      applyStudio(next);
                      showToast(
                        `商品已在云端审核通过（服务端版本 r${res.revision}）`,
                      );
                      return res;
                    }
                  : undefined
              }
              onApprove={(id) => {
                try {
                  if (
                    commit(runEventDrivenWorkflows(approveProduct(studio, id)))
                  ) {
                    showToast("商品已审核，可纳入站点草稿");
                  }
                } catch (error) {
                  showErrorToast(
                    error instanceof Error ? error.message : "审核失败",
                  );
                }
              }}
            />
          )}
          {view === "site" && (
            <>
            {/* Builder first: its product checkboxes must precede the
                site-directory/assortment controls in DOM and tab order
                (site-selection.spec.ts:118 uses getByRole("checkbox").first()). */}
            <Builder
              key={`${siteActiveId}:${builderEpoch}`}
              state={studio}
              siteId={siteActiveId}
              activeSiteId={siteActiveId}
              initialPending={builderPending}
              onPendingChange={setBuilderPending}
              mediaVersion={mediaVersion}
              onSave={onSaveActiveSite}
              onRelease={onReleaseActiveSite}
              onRestoreRelease={onRestoreActiveSiteRelease}
              onApplyCloudSiteDetail={applyCloudSiteDetail}
              onRevertBackup={onRevertActiveSiteRestore}
              onNavigateProducts={openProductsWithPreset}
              cloudSession={cloudSession}
              cloudAccessDenied={cloudSiteAccessDenied}
              onRefreshCloudAccess={refreshCloudSites}
              onCloudSiteRevoked={handleCloudSiteRevoked}
              onCloudSave={cloudSession ? saveCloudSiteDraft : undefined}
            />
            <SiteWorkspace
              state={studio}
              cloudHydrationGate={hydrationGateRef.current}
              sourceStatus={cloudSession
                ? sourceLoad?.key === cloudSiteViewKey(cloudSession) ? sourceLoad.status : "loading"
                : "ready"}
              onReloadSource={() => hydrateCloudSiteState()}
              cloudSession={cloudSession}
              cloudAccessDenied={cloudSiteAccessDenied}
              onRefreshCloudAccess={refreshCloudSites}
              onCloudSiteRevoked={handleCloudSiteRevoked}
              focus={siteFocus}
              onCommit={commitSiteWorkspace}
              onToast={showToast}
              onAddProducts={() => openProductsWithPreset({ status: "ready" })}
              activeSiteId={siteActiveId}
              onActiveSiteChange={setSiteActiveId}
              pendingOrder={sitePendingOrder}
              onPendingOrderChange={setSitePendingOrder}
              builderPending={builderPending}
              onDiscardBuilder={discardBuilderEdits}
              buildDefaultSite={buildDefaultSite}
              onFocusHandled={() => setSiteFocus(null)}
              onReplaceBuilderPending={(next) => {
                setBuilderPending(next);
                setBuilderEpoch((epoch) => epoch + 1);
              }}
              onReturnToOverview={(opener) => {
                overviewOpenerRef.current = opener;
                setView(opener.startsWith("task:") ? "tasks" : "overview");
              }}
            />
            </>
          )}
          {view === "automations" && (
            <Flows
              canReadSite={canReadSite}
              state={studio}
              onRun={runAutomation}
              onToggle={(id) => commit(toggleWorkflow(studio, id))}
              onUpdateConfig={handleUpdateWorkflowConfig}
              onAutoResolve={handleManualAutoResolve}
              onNavigateCloud={() => setView("cloud")}
              runError={runError}
              onDismissRunError={() => setRunError(null)}
              onOpenTasks={openRunTasks}
              onImportBackup={() => fileRef.current?.click()}
            />
          )}
          {view === "tasks" && (
            <Board
              canReadSite={canReadSite}
              state={studio}
              onCreateTask={createTask}
              onTransition={transitionTaskById}
              onUpdateMeta={updateTaskMetaById}
              onJumpToTarget={({ view: targetView, productSku, siteId, opener }) => {
                if (siteId) setSiteFocus({ id: siteId, nonce: Date.now(), opener });
                if (targetView === "products" && productSku) {
                  openProductsWithPreset({ query: productSku, status: "all" });
                } else {
                  setView(targetView);
                }
              }}
              taskFilter={taskFilter}
              onClearTaskFilter={() => setTaskFilter(null)}
            />
          )}
          {view === "cloud" && (
            <CloudWorkbench
              localState={studio}
              onLocalDraft={(update) => {
                const next = update(studioRef.current);
                if (next === studioRef.current) return false;
                applyStudio(next);
                return true;
              }}
              session={cloudSession}
              onSessionChange={handleCloudSessionChange}
              serverSnapshot={
                cloudSession &&
                serverSnapshot &&
                serverSnapshot.key === cloudSessionIdentity(cloudSession)
                  ? serverSnapshot.json
                  : ""
              }
              onServerSnapshot={(state) =>
                storeServerSnapshot(cloudSessionRef.current, state)
              }
              onApplyServerState={(nextState, _rev, msg) => {
                // M2-S8b Slice 1d: GET /workspace is default-only; keep the hydrated cloud sites.
                // Slice 2b: only when siblings were hydrated; re-hydrate only where wanted (this
                // view is the cloud workbench, so a sibling selection or hydrated siblings decide).
                const hasSiblings = (studioRef.current.sites?.length ?? 0) > 0;
                const merged =
                  cloudSessionRef.current && hasSiblings
                    ? preserveCloudSites(studioRef.current, nextState)
                    : nextState;
                if (!commit(merged)) return;
                showToast(msg);
                if (cloudSessionRef.current && (siteActiveId !== DEFAULT_SITE_ID || hasSiblings))
                  void hydrateSitesRef.current();
              }}
              onToast={showToast}
              activeSiteId={siteActiveId}
              onRefreshCloudAccess={refreshCloudAccess}
              onSiteRevoked={handleCloudSiteRevoked}
            />
          )}
          {view === "cloud" && cloudSession && <ApiSettingsSection session={cloudSession} />}
        </div>
      </main>
      {toast && (
        <ToastFrame isError={toastIsError}>
          {toast}
          {(taskUndo || catalogUndo) && (
            <button
              className="toast-undo"
              onClick={() => {
                if (catalogUndo) undoCatalog();
                else undoTask();
              }}
            >
              撤销
            </button>
          )}
          <button
            onClick={() => {
              window.clearTimeout(toastTimer.current);
              setToast("");
              setTaskUndo(null);
              setCatalogUndo(null);
            }}
            aria-label="关闭提示"
          >
            <Icon name="x" size={14} />
          </button>
        </ToastFrame>
      )}
      {resetOpen && (
        <ConfirmDialog
          title="重置演示数据"
          label="重置演示数据"
          confirmLabel="确认重置"
          onCancel={() => setResetOpen(false)}
          onConfirm={() => {
            const saved = commit(clearState());
            setResetOpen(false);
            if (saved) showToast("演示数据已重置");
          }}
        >
          <p>
            将清除当前浏览器中的全部商品、站点、任务与版本快照，恢复演示数据，不可撤销。建议先导出备份。
          </p>
        </ConfirmDialog>
      )}
      {pendingImport && (
        <ConfirmDialog
          title="导入备份"
          label="导入备份确认"
          confirmLabel="确认导入"
          onCancel={() => setPendingImport(null)}
          onConfirm={confirmImport}
        >
          <p>
            将用备份文件（{pendingImport.fileName}）覆盖当前数据：商品{" "}
            {studio.products.length} → {pendingImport.state.products.length}
            ，本地版本 {studio.releases.length} →{" "}
            {pendingImport.state.releases.length}，任务 {studio.tasks.length} →{" "}
            {pendingImport.state.tasks.length}。建议先导出当前备份。
          </p>
          <p className="backup-media-notice">{BACKUP_MEDIA_NOTICE}。</p>
        </ConfirmDialog>
      )}

      {/* 全局下拉弹层遮罩与面板（工作区切换 / 通知行动中心 / 账户菜单） */}
      {activePopover && (
        <>

          {activePopover === "workspace" && (
            <div
              className="shell-popover workspace-popover"
              role="dialog"
              aria-label="工作区快捷菜单"
              data-testid="workspace-popover"
            >
              <div className="shell-popover-head">
                <strong>
                  {cloudSession
                    ? cloudSession.tenant.name
                    : studio.site.brand || "Atelier Noma"}
                </strong>
                <span className="scope-pill">
                  {cloudSession ? "双轨云端已连接" : "本地浏览器工作区"}
                </span>
              </div>
              <p className="shell-popover-note">
                活跃商品 {studio.products.filter((p) => p.status !== "archived").length} 件 ·
                门面快照 {studio.releases.length} 份 · 待办{" "}
                {studio.tasks.filter((t) => t.state !== "done").length} 项
              </p>
              <div className="shell-popover-list">
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    setView("site");
                  }}
                >
                  前往品牌视觉与门面工坊 →
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    setView("cloud");
                  }}
                >
                  {cloudSession
                    ? "管理云端租户与 Shopify 同步 →"
                    : "连接云端租户 / 开启多模型 AI →"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    onExportBackup();
                  }}
                >
                  导出全量 JSON 备份
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    const { csv, exportedCount } = exportShopifyCsv(studio);
                    downloadShopifyCsvFile("businesshub-shopify-catalog.csv", csv);
                    showToast(`已导出 ${exportedCount} 件商品的 Shopify 标准 CSV`);
                  }}
                >
                  导出 Shopify 标准商品 CSV
                </button>
              </div>
            </div>
          )}

          {activePopover === "notifications" && (
            <div
              className="shell-popover notification-popover"
              role="dialog"              aria-labelledby="notification-popover-heading"
              data-testid="notification-popover"
            >
              <div className="shell-popover-head">
                <strong id="notification-popover-heading">通知与待办行动中心</strong>
                <span className="scope-pill">实时巡检摘要</span>
              </div>
              {(() => {
                const threshold = getLowStockThreshold(studio);
                const activeProds = studio.products.filter(
                  (p) => p.status !== "archived",
                );
                const lowStockList = activeProds.filter(
                  (p) => p.stock < threshold,
                );
                const missingCopyList = activeProds.filter(
                  (p) => !p.description.trim() || !p.seoTitle.trim(),
                );
                const staleList = findStaleDraftProducts(studio);
                const openTasksList = studio.tasks.filter(
                  (t) => t.state !== "done",
                );
                return (
                  <div className="shell-popover-list">
                    {lowStockList.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setActivePopover(null);
                          openProductsWithPreset({
                            query: lowStockList[0].sku,
                            status: "all",
                          });
                        }}
                      >
                        <Icon name="alert" size={16} />
                        {lowStockList.length} 件商品低于阈值 {threshold}（首项：
                        {lowStockList[0].name}）· 去补货 →
                      </button>
                    )}
                    {missingCopyList.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setActivePopover(null);
                          openProductsWithPreset({
                            query: missingCopyList[0].sku,
                            status: "all",
                          });
                        }}
                      >
                        ✦ {missingCopyList.length} 件商品缺描述或 SEO（首项：
                        {missingCopyList[0].name}）· 去补齐 →
                      </button>
                    )}
                    {staleList.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setActivePopover(null);
                          setView("site");
                        }}
                      >
                        ↺ 门面草稿有 {staleList.length} 件关联商品待重审 · 去检查 →
                      </button>
                    )}
                    {openTasksList.slice(0, 3).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setActivePopover(null);
                          setView("tasks");
                        }}
                      >
                        ☐ 待办：{t.title}（{t.source}）→
                      </button>
                    ))}
                    {lowStockList.length === 0 &&
                      missingCopyList.length === 0 &&
                      openTasksList.length === 0 && (
                        <p className="shell-popover-note">
                          当前所有库存、文案与任务均已处理完毕。
                        </p>
                      )}
                    <button
                      type="button"
                      className="popover-primary-action"
                      onClick={() => {
                        setActivePopover(null);
                        setView("automations");
                      }}
                    >
                      前往运营自动化规则中心 →
                    </button>
                  </div>
                );
              })()}
            </div>
          )}

          {activePopover === "account" && (
            <div
              className="shell-popover account-popover"
              role="dialog"
              aria-label="账户与会话菜单"
              data-testid="account-popover"
            >
              <div className="shell-popover-head">
                <div>
                  <strong>
                    {cloudSession?.user.displayName ?? "Miko Chen"}
                  </strong>
                  <div style={{ fontSize: 12, color: "var(--ink-600)" }}>
                    {cloudSession?.user.email ?? "本地浏览器离线工作台"}
                  </div>
                </div>
                <span className="scope-pill">
                  {cloudSession ? cloudSession.role : "本地管理员"}
                </span>
              </div>
              <div className="shell-popover-list">
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    setView("cloud");
                  }}
                >
                  {cloudSession
                    ? "查看租户权限与安全审计日志 →"
                    : "登录 / 注册云端商家租户 →"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    setHelpOpen(true);
                  }}
                >
                  打开帮助与静态门面部署指南 →
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    onExportBackup();
                  }}
                >
                  导出当前数据备份 (.json)
                </button>
                {cloudSession && (
                  <button
                    type="button"
                    style={{ color: "var(--red)" }}
                    onClick={async () => {
                      setActivePopover(null);
                      // U-13: responses still in flight belong to the old session.
                      cloudRequestGuard.noteSession(null);
                      const ticket = cloudRequestGuard.begin();
                      // U-01 round 2: requests in flight belong to the session
                      // being closed; mark it gone before awaiting logout.
                      cloudSessionRef.current = null;
                      try {
                        await logoutSession(cloudSession.token);
                      } catch {
                        // ignore
                      }
                      // A newer session exists: this late logout must not touch it.
                      if (!cloudRequestGuard.isCurrent(ticket)) return;
                      handleCloudSessionChange(null);
                      showToast("已安全退出云端租户会话");
                    }}
                  >
                    退出云端会话（保留本地数据）
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* 全局命令与即时搜索面板（Cmd/Ctrl+K） */}
      {searchOpen && createPortal(
        <div className="form-modal" onClick={() => setSearchOpen(false)}>
          <div
            className="card command-palette-card"
            role="dialog"
            aria-modal="true"
            aria-label="全局搜索与快捷跳转"
            data-testid="global-search-modal"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setSearchOpen(false);
              }
            }}
          >
            <div className="command-search-input-row">
              <Icon name="search" size={18} />
              <input
                type="text"
                autoFocus
                aria-label="输入商品名、SKU、任务或页面名称"
                placeholder="输入商品名称、SKU、任务标题或功能页名称…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setSearchOpen(false)}
              >
                关闭 (Esc)
              </button>
            </div>
            {(() => {
              const q = searchQuery.trim().toLowerCase();
              const matchedProducts = studio.products
                .filter((p) => p.status !== "archived")
                .filter(
                  (p) =>
                    !q ||
                    `${p.name} ${p.sku} ${p.category}`
                      .toLowerCase()
                      .includes(q),
                )
                .slice(0, 5);
              const matchedTasks = studio.tasks
                .filter(
                  (t) =>
                    !q || `${t.title} ${t.source}`.toLowerCase().includes(q),
                )
                .slice(0, 4);
              const matchedNavs = navItems.filter(
                (n) => !q || n.label.toLowerCase().includes(q),
              );
              return (
                <div className="command-results">
                  {matchedNavs.length > 0 && (
                    <div className="command-group">
                      <span className="command-group-title">功能模块直达</span>
                      {matchedNavs.map((nav) => (
                        <button
                          key={nav.id}
                          type="button"
                          className="command-result-btn"
                          onClick={() => {
                            setSearchOpen(false);
                            setView(nav.id);
                          }}
                        >
                          <span>跳转页面：{nav.label}</span>
                          <Icon name="arrow-right" size={14} />
                        </button>
                      ))}
                    </div>
                  )}
                  {matchedProducts.length > 0 && (
                    <div className="command-group">
                      <span className="command-group-title">商品目录匹配</span>
                      {matchedProducts.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className="command-result-btn"
                          onClick={() => {
                            setSearchOpen(false);
                            openProductsWithPreset({
                              query: p.sku,
                              status: "all",
                            });
                          }}
                        >
                          <span>
                            {p.name}（<code>{p.sku}</code> · 库存 {p.stock}）
                          </span>
                          <span>定位商品 →</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {matchedTasks.length > 0 && (
                    <div className="command-group">
                      <span className="command-group-title">任务看板匹配</span>
                      {matchedTasks.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          className="command-result-btn"
                          onClick={() => {
                            setSearchOpen(false);
                            setTaskFilter(null);
                            setView("tasks");
                          }}
                        >
                          <span>
                            [{taskStateLabels[t.state]}] {t.title}
                          </span>
                          <span>查看任务 →</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {matchedNavs.length === 0 &&
                    matchedProducts.length === 0 &&
                    matchedTasks.length === 0 && (
                      <p className="cloud-muted-note">
                        未找到匹配「{searchQuery}」的商品、任务或模块。
                      </p>
                    )}
                </div>
              );
            })()}
          </div>
        </div>,
        document.body,
      )}

      {/* 侧栏「帮助中心」交互式架构说明与静态部署指南抽屉弹窗 */}
      {helpOpen && (
        <div className="form-modal" onClick={() => setHelpOpen(false)}>
          <div
            className="card help-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="帮助与部署指南"
            data-testid="help-center-modal"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setHelpOpen(false);
              }
            }}
          >
            <div className="form-modal-head">
              <div>
                <div className="eyebrow">工作台指南</div>
                <h2>全链路运营操作与静态门面部署指南</h2>
              </div>
              <button
                type="button"
                className="form-modal-close"
                aria-label="关闭帮助指南"
                onClick={() => setHelpOpen(false)}
              >
                <Icon name="x" size={16} />
              </button>
            </div>
            <div className="cloud-auth-tabs" role="tablist" aria-label="帮助分类">
              {(
                [
                  ["pillars", "四大核心板块"],
                  ["deploy", "静态独立站部署"],
                  ["shortcuts", "快捷键与数据安全"],
                ] as const
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={helpTab === tabId}
                  className={`button ${helpTab === tabId ? "button-primary" : "button-secondary"}`}
                  onClick={() => setHelpTab(tabId)}
                >
                  {label}
                </button>
              ))}
            </div>
            {helpTab === "pillars" && (
              <div className="help-body-content">
                <p>
                  <strong>1. 商品与多模型 AI 内容中枢：</strong>
                  在「商品」页通过手工、7 列 CSV 或 Shopify 标准 CSV 维护唯一商品事实；在商品编辑窗或「云端与 AI」页生成候选描述与 SEO 标题，所有采纳均支持逐字节无损撤销还原。
                </p>
                <ul>
                  <li>{D4_SETTINGS_COPY.help}</li>
                  <li>{D4["D4-04"]}</li>
                  <li>{D4["D4-10"]}</li>
                </ul>
                <p>
                  <strong>2. 品牌视觉与站点门面工坊：</strong>
                  内置 5 套精选独立站视觉主题、圆角/密度拨盘、信任背书栏、品牌故事、FAQ 折叠问答与政策模块；画布内可直接点击商品卡片体验详情页。
                </p>
                <p>
                  <strong>3. 可控运营自动化与任务看板：</strong>
                  支持自定义低库存阈值、开启目录变更即时自动巡检或服务端后台定时巡检；任务卡自带一键直达商品/门面按钮，补货或补齐文案后自动核销待办。
                </p>
                <p>
                  <strong>4. Shopify 外部平台连接器：</strong>
                  支持加密保存 Admin Token 或使用本地沙箱模拟店铺演练商品拉取、已审核商品推送、字段级冲突裁决与 Webhook 幂等重试。
                </p>
              </div>
            )}
            {helpTab === "deploy" && (
              <div className="help-body-content">
                <p>
                  <strong>第一步：</strong>在「站点生成」勾选已审核商品，调整视觉主题、FAQ 与政策说明，点击「生成并保存草稿」。
                </p>
                <p>
                  <strong>第二步：</strong>若需引导顾客前往成熟收单平台付款，可在右侧检查器填写「外部线上店铺结算地址」（如 Shopify 店铺链接）或在单品编辑中绑定购买链接。
                </p>
                <p>
                  <strong>第三步：</strong>点击「导出静态站点」，填入你的正式域名（如 <code>https://shop.brand.com</code>），即可获得含 <code>index.html</code>、<code>products/*.html</code>、<code>assets/site.css</code>、<code>sitemap.xml</code> 与 <code>robots.txt</code> 的零外部依赖 <code>.zip</code> 包，直接拖入 Cloudflare Pages、Vercel 或 Netlify 即可上线。
                </p>
              </div>
            )}
            {helpTab === "shortcuts" && (
              <div className="help-body-content">
                <p>
                  <code>Cmd / Ctrl + K</code>：随时唤起全局搜索面板，秒级定位任意 SKU、任务或功能模块。
                </p>
                <p>
                  <code>Cmd / Ctrl + Z</code>：撤销最近一次商品批量审核/归档/删除或任务状态流转。
                </p>
                <p>
                  <code>Esc</code>：安全关闭任意模态窗、抽屉或顶部菜单并自动恢复焦点。
                </p>
              </div>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  setHelpOpen(false);
                  onRestartOnboarding();
                  setView("overview");
                }}
              >
                重新开始新手引导
              </button>
              <button
                type="button"
                className="button button-primary"
                onClick={() => setHelpOpen(false)}
              >
                知道了
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 总览「预览站点」全屏可交互独立站预览弹窗 */}
      {previewModalOpen && (
        <div
          className="form-modal"
          onClick={() => setPreviewModalOpen(false)}
        >
          <div
            className="card fullscreen-preview-modal"
            role="dialog"
            aria-modal="true"
            aria-label="独立站门面全屏交互预览"
            data-testid="overview-preview-modal"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setPreviewModalOpen(false);
              }
            }}
          >
            <div className="form-modal-head">
              <div>
                <div className="eyebrow">本地交互预览</div>
                <h2>
                  {studio.site.brand} ·{" "}
                  {studio.site.generated ? "已保存草稿门面预览" : "实时选品门面预览"}
                </h2>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`button ${!previewMobile ? "button-primary" : "button-secondary"}`}
                  onClick={() => setPreviewMobile(false)}
                >
                  桌面视图
                </button>
                <button
                  type="button"
                  className={`button ${previewMobile ? "button-primary" : "button-secondary"}`}
                  onClick={() => setPreviewMobile(true)}
                >
                  手机视图
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => {
                    setPreviewModalOpen(false);
                    setView("site");
                  }}
                >
                  去门面工坊编辑 →
                </button>
                <button
                  type="button"
                  className="form-modal-close"
                  aria-label="关闭门面预览"
                  onClick={() => setPreviewModalOpen(false)}
                >
                  <Icon name="x" size={16} />
                </button>
              </div>
            </div>
            <InteractiveStorefrontCanvas
              draft={studio.site}
              products={
                studio.site.generated && studio.site.productIds.length > 0
                  ? studio.products.filter(
                      (p) =>
                        p.status === "ready" &&
                        studio.site.productIds.includes(p.id),
                    )
                  : studio.products.filter((p) => p.status === "ready")
              }
              mediaVersion={mediaVersion}
              mobile={previewMobile}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function ConfirmDialog({
  title,
  label,
  confirmLabel,
  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  // 标签与标题同字时以标题命名（aria-labelledby）；不同字时保留既有 aria-label，不改动可访问名称。
  const headingId = useId();
  const namedByHeading = label === title;
  return (
    <div className="form-modal">
      <div
        className="card"
        role="dialog"
        aria-modal="true"
        aria-label={namedByHeading ? undefined : label}
        aria-labelledby={namedByHeading ? headingId : undefined}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          }
        }}
      >
        <h2 id={headingId}>{title}</h2>
        {children}
        <div className="modal-actions">
          <button className="button button-secondary" onClick={onCancel}>
            取消
          </button>
          <button className="button button-primary" autoFocus onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function PageHeader({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children && <div className="page-header-actions">{children}</div>}
    </div>
  );
}

export type HealthComponent = {
  key: string;
  label: string;
  value: number;
  weight: number;
  basis: string;
};

export type OverviewStep = {
  key: string;
  title: string;
  description: string;
  done: boolean;
  pending?: boolean;
};

export type OverviewActivity = {
  id: string;
  title: string;
  detail: string;
  at: number;
  icon: IconName;
  tone: "blue" | "teal" | "amber" | "purple";
  targetView: View;
  productSku?: string;
};

export type OverviewMetric = {
  id: string;
  label: string;
  value: string;
  suffix: string;
  note: string;
  aria: string;
  tone: string;
  icon: IconName;
  target: View;
};

export type OverviewData = {
  hasProducts: boolean;
  metrics: OverviewMetric[];
  health: {
    score: number;
    status: string;
    components: HealthComponent[];
    formula: string;
  } | null;
  suggestion: { text: string; target: View } | null;
  steps: OverviewStep[];
  progress: { done: number; total: number; percent: number };
  activity: OverviewActivity[];
};

const LOW_STOCK = 10;

const pct = (part: number, total: number) =>
  total ? Math.round((part / total) * 100) : 0;

export function relativeTime(at: number, now = Date.now()): string {
  const diff = Math.max(0, now - at);
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return new Date(at).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * 总览数据模型：所有数字都从当前本地状态算出，或明确标注为演示/待接入。
 * 不读取任何线上接口，也不保存历史快照，所以不提供"较上周"这类趋势。
 */
export function buildOverview(state: StudioState, now = Date.now()): OverviewData {
  const products = state.products;
  const total = products.length;
  const ready = products.filter((p) => p.status === "ready");
  const review = products.filter((p) => p.status === "review");
  const complete = products.filter(
    (p) => p.description.trim() && p.seoTitle.trim(),
  );
  const threshold = getLowStockThreshold(state);
  const lowStock = products.filter((p) => p.status !== "archived" && p.stock < threshold);
  const openTasks = state.tasks.filter((t) => t.state !== "done");
  const highOpen = openTasks.filter((t) => t.priority === "high");
  const readyIds = new Set(ready.map((p) => p.id));
  const draftGenerated = state.site.generated;
  const draftProducts = state.site.productIds;
  const draftValid =
    draftGenerated &&
    draftProducts.length > 0 &&
    draftProducts.every((id) => readyIds.has(id));

  const contentScore = pct(complete.length, total);
  const reviewScore = pct(ready.length, total);
  const stockScore = pct(total - lowStock.length, total);
  const draftScore = !draftGenerated ? 0 : draftValid ? 100 : 50;

  const components: HealthComponent[] = [
    {
      key: "content",
      label: "内容完整度",
      value: contentScore,
      weight: 30,
      basis: `${complete.length}/${total} 件商品有描述与 SEO 标题`,
    },
    {
      key: "review",
      label: "审核完成率",
      value: reviewScore,
      weight: 30,
      basis: `${ready.length}/${total} 件商品已审核`,
    },
    {
      key: "stock",
      label: "库存健康",
      value: stockScore,
      weight: 20,
      basis: `${lowStock.length} 件低于 ${threshold} 件库存`,
    },
    {
      key: "draft",
      label: "站点草稿",
      value: draftScore,
      weight: 20,
      basis: !draftGenerated
        ? "还没有生成草稿"
        : draftValid
          ? `草稿关联 ${draftProducts.length} 件已审核商品`
          : "草稿关联的商品已失效，需要重新生成",
    },
  ];

  const score = total
    ? Math.round(
        components.reduce((sum, c) => sum + (c.value * c.weight) / 100, 0),
      )
    : 0;

  const health = total
    ? {
        score,
        status: score >= 80 ? "状态良好" : score >= 60 ? "需要关注" : "需要处理",
        components,
        formula:
          "健康度 = 内容完整度×30% + 审核完成率×30% + 库存健康×20% + 站点草稿×20%",
      }
    : null;

  let suggestion: OverviewData["suggestion"] = null;
  if (!total) suggestion = null;
  else if (complete.length < total)
    suggestion = {
      text: `还有 ${total - complete.length} 件商品缺少描述或 SEO 标题，补齐后可提升内容完整度。`,
      target: "products",
    };
  else if (lowStock.length)
    suggestion = {
      text: `${lowStock.length} 件商品库存低于 ${threshold} 件，可试运行「低库存检查」生成补货任务。`,
      target: "automations",
    };
  else if (draftGenerated && !draftValid)
    suggestion = {
      text: "站点草稿关联的商品已失效，请回到站点生成页重新生成草稿。",
      target: "site",
    };
  else if (!draftGenerated)
    suggestion = {
      text: "还没有站点草稿，可在站点生成页选择商品并保存第一版。",
      target: "site",
    };
  else if (highOpen.length)
    suggestion = {
      text: `还有 ${highOpen.length} 项高优先级任务待处理。`,
      target: "tasks",
    };

  const stepDefs: OverviewStep[] = [
    {
      key: "review",
      title: "完成商品首批上架",
      description: `${ready.length} 件已审核 / 共 ${total} 件`,
      done: ready.length > 0,
    },
    {
      key: "site",
      title: "生成站点草稿",
      description: draftGenerated
        ? `已生成，关联 ${draftProducts.length} 件商品`
        : "还没有生成草稿",
      done: draftGenerated,
    },
    {
      key: "automation",
      title: "试运行一条自动化",
      description: state.runs.length
        ? `已运行 ${state.runs.length} 次`
        : "还没有运行记录",
      done: state.runs.length > 0,
    },
    {
      key: "domain",
      title: "连接域名",
      description: "待接入部署服务，本地原型不发布到公网",
      done: false,
      pending: true,
    },
  ];
  const measurable = stepDefs.filter((s) => !s.pending);
  const doneSteps = measurable.filter((s) => s.done).length;

  const activity: OverviewActivity[] = [];
  for (const release of state.releases.slice(0, 3))
    activity.push({
      id: `release-${release.id}`,
      title: `本地快照 #${release.version}`,
      detail: `含 ${release.products.length} 件商品`,
      at: Date.parse(release.createdAt),
      icon: "layers",
      tone: "amber",
      targetView: "site",
    });
  for (const run of state.runs.slice(0, 3))
    activity.push({
      id: `run-${run.id}`,
      title: `自动化运行：${run.title}`,
      detail:
        run.status === "failed"
          ? "运行失败"
          : `新建 ${run.createdTasks} 项任务`,
      at: Date.parse(run.createdAt),
      icon: "repeat",
      tone: "blue",
      targetView: "automations",
    });
  for (const product of products.slice(0, 3))
    activity.push({
      id: `product-${product.id}`,
      title: `商品更新：${product.name}`,
      detail: product.sku,
      at: Date.parse(product.updatedAt),
      icon: "package",
      tone: "teal",
      targetView: "products",
      productSku: product.sku,
    });
  activity.sort((a, b) => b.at - a.at);

  return {
    hasProducts: total > 0,
    metrics: [
      {
        id: "products",
        label: "商品总数",
        value: String(total),
        suffix: "件",
        note: `${review.length} 件待审核`,
        aria: `商品总数 ${total} 件，其中待审核 ${review.length} 件`,
        tone: "amber",
        icon: "package",
        target: "products",
      },
      {
        id: "tasks",
        label: "待办任务",
        value: String(openTasks.length),
        suffix: "项",
        note: `${highOpen.length} 项高优先级`,
        aria: `待办任务 ${openTasks.length} 项，其中高优先级 ${highOpen.length} 项`,
        tone: "teal",
        icon: "check-square",
        target: "tasks",
      },
      {
        id: "runs",
        label: "自动化运行",
        value: String(state.runs.length),
        suffix: "次",
        note: `${state.workflows.filter((w) => w.enabled).length} 条规则已启用`,
        aria: `自动化已运行 ${state.runs.length} 次，当前 ${
          state.workflows.filter((w) => w.enabled).length
        } 条规则已启用`,
        tone: "purple",
        icon: "repeat",
        target: "automations",
      },
      {
        id: "health",
        label: "站点健康度",
        value: health ? String(health.score) : "—",
        suffix: health ? "/100" : "",
        note: health ? "本地计算 · 4 项组成" : "缺少商品数据",
        aria: health
          ? `站点健康度 ${health.score} 分，由 4 项本地数据计算得出`
          : "站点健康度暂无法计算，还没有商品数据",
        tone: "blue",
        icon: "globe",
        target: "site",
      },
    ],
    health,
    suggestion,
    steps: stepDefs,
    progress: {
      done: doneSteps,
      total: measurable.length,
      percent: pct(doneSteps, measurable.length),
    },
    activity: activity.slice(0, 4),
  };
}

function Overview({
  studio,
  cloudSession = null,
  initialCollapsed = false,
  onNavigate,
  onOpenPreview,
  onOpenProductSku,
  onSkipOnboarding,
  onRestartOnboarding,
  onExpandSeen,
}: {
  studio: StudioState;
  cloudSession?: CloudSession | null;
  initialCollapsed?: boolean;
  onNavigate: (view: View) => void;
  onOpenPreview: () => void;
  onOpenProductSku: (sku: string) => void;
  onSkipOnboarding: () => void;
  onRestartOnboarding: () => void;
  onExpandSeen: () => void;
}) {
  const data = buildOverview(studio);
  // Restored sessions are only checked for token / tenant.id / user.id
  // (cloudClient.ts loadSavedCloudSession), so name fields may be missing.
  const cleanText = (value: unknown) =>
    typeof value === "string" ? value.trim() : "";
  const workspaceName = cleanText(studio.site.brand) || "Atelier Noma";
  const overviewTitle = `${
    cloudSession
      ? cleanText(cloudSession.user?.displayName) ||
        cleanText(cloudSession.tenant?.name) ||
        workspaceName
      : workspaceName
  } · 运营总览`;
  const isDismissed = Boolean(studio.onboarding?.dismissedAt);
  const allStepsDone =
    data.progress.total > 0 && data.progress.done === data.progress.total;
  const [expanded, setExpanded] = useState<boolean>(
    () => !initialCollapsed && !Boolean(studio.onboarding?.completedAt),
  );
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstIncompleteStep = data.steps.find((s) => !s.done && !s.pending);
  const readyCount = studio.products.filter((p) => p.status === "ready").length;
  const stepAction: Record<string, { label: string; target: View }> = {
    review: { label: "查看商品", target: "products" },
    site: { label: "去搭建", target: "site" },
    automation: { label: "去运行", target: "automations" },
  };
  return (
    <>
      <PageHeader
        eyebrow="本地工作区"
        title={overviewTitle}
        description="这里是 Atelier Noma 的本地状态：所有数字都来自当前浏览器的数据，未连接线上服务。"
      >
        <button
          type="button"
          className="button button-secondary"
          onClick={onOpenPreview}
        >
          <Icon name="external" size={16} />
          预览站点
        </button>
        <button
          className="button button-primary"
          onClick={() => onNavigate("site")}
        >
          <Icon name="sparkles" size={16} />
          生成新站点
        </button>
      </PageHeader>

      <section className="metric-grid" aria-label="关键指标">
        {data.metrics.map((metric) => (
          <MetricCard
            key={metric.id}
            label={metric.label}
            value={metric.value}
            suffix={metric.suffix}
            note={metric.note}
            aria={metric.aria}
            icon={metric.icon}
            tone={metric.tone}
            onClick={() => onNavigate(metric.target)}
          />
        ))}
      </section>

      <section className="overview-grid">
        <div className="card health-card">
          <div className="card-heading">
            <div>
              <div className="eyebrow">本地健康评估</div>
              <h2>站点健康度（本地计算）</h2>
            </div>
            <button className="ghost-button" onClick={() => onNavigate("site")}>
              查看站点 <Icon name="arrow-right" size={15} />
            </button>
          </div>
          {data.health ? (
            <>
              <div className="health-summary">
                <div className="health-score">
                  {data.health.score}
                  <span>/100</span>
                </div>
                <div className="health-copy">
                  <strong>{data.health.status}</strong>
                  <p>由 4 项本地数据计算，不含线上测速或搜索排名数据。</p>
                </div>
                <span
                  className="status-chip status-neutral"
                  title="数据来自当前浏览器的本地存储，未连接线上服务"
                >
                  <i />
                  本地运行
                </span>
              </div>
              <div
                className="health-bar"
                role="progressbar"
                aria-label="站点健康度"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={data.health.score}
              >
                <span style={{ width: `${data.health.score}%` }} />
              </div>
              <dl className="health-components">
                {data.health.components.map((component) => (
                  <div className="health-component" key={component.key}>
                    <dt>
                      {component.label}
                      <small>权重 {component.weight}%</small>
                    </dt>
                    <dd>
                      {component.value}
                      <small>{component.basis}</small>
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="health-formula">{data.health.formula}</p>
            </>
          ) : (
            <EmptyState
              compact
              className="health-empty"
              title="还没有商品数据"
              description="健康度由商品内容完整度、审核完成率、库存和站点草稿计算，先添加商品才能得到分数。"
              action={
                <button
                  className="button button-secondary"
                  onClick={() => onNavigate("products")}
                >
                  去添加商品
                </button>
              }
            />
          )}
          {data.suggestion && (
            <div className="insight-box">
              <span className="insight-icon">
                <Icon name="sparkles" size={15} />
              </span>
              <div>
                <strong>根据当前数据</strong>
                <p>{data.suggestion.text}</p>
              </div>
              <button
                aria-label={INSIGHT_TARGET_ARIA_LABELS[data.suggestion.target]}
                onClick={() => onNavigate(data.suggestion!.target)}
              >
                <Icon name="arrow-right" size={16} />
              </button>
            </div>
          )}
        </div>

        {isDismissed ? (
          <div className="card quick-card quick-dismissed-bar" data-testid="quick-dismissed-bar">
            <div className="quick-dismissed-row">
              <span className="quick-dismissed-copy">
                使用引导已收起（当前进度{" "}
                <span className="step-label">
                  {data.progress.done} / {data.progress.total}
                </span>
                ）
              </span>
              <button
                type="button"
                className="button button-secondary quick-action-btn"
                onClick={() => {
                  onRestartOnboarding();
                  setExpanded(true);
                  window.requestAnimationFrame(() => headingRef.current?.focus());
                }}
              >
                重新开始引导
              </button>
            </div>
          </div>
        ) : allStepsDone ? (
          <section
            className="card quick-card quick-complete-card"
            aria-labelledby="quick-card-heading"
            role="status"
            data-testid="quick-complete-card"
          >
            <div className="card-heading">
              <div>
                <div className="eyebrow">快速上手</div>
                <h2 id="quick-card-heading" ref={headingRef} tabIndex={-1}>
                  本地准备已完成
                </h2>
              </div>
              <span className="step-label">
                {data.progress.done} / {data.progress.total}
              </span>
            </div>
            <div
              className="onboarding-progress"
              role="progressbar"
              aria-label="上手进度"
              aria-valuemin={0}
              aria-valuemax={data.progress.total}
              aria-valuenow={data.progress.done}
              aria-valuetext={`已完成 ${data.progress.done} 步，共 ${data.progress.total} 步`}
            >
              <span style={{ width: `${data.progress.percent}%` }} />
            </div>
            <ul className="quick-summary-list">
              <li>商品上架：{readyCount} 件已审核</li>
              <li>
                站点草稿：已生成，关联 {studio.site.productIds.length} 件商品
              </li>
              <li>自动化：已运行 {studio.runs.length} 次</li>
            </ul>
            <p className="quick-note">
              连接域名：待接入部署服务，本地原型不发布到公网。
            </p>
            <div className="quick-complete-actions">
              <button
                type="button"
                className="button button-primary quick-action-btn"
                onClick={() => onNavigate("site")}
              >
                查看站点
              </button>
              <button
                type="button"
                className="button button-secondary quick-action-btn"
                onClick={() => {
                  onRestartOnboarding();
                  setExpanded(true);
                  window.requestAnimationFrame(() => headingRef.current?.focus());
                }}
              >
                重新开始引导
              </button>
            </div>
          </section>
        ) : !expanded ? (
          <section
            className="card quick-card quick-collapsed-card"
            aria-labelledby="quick-card-heading"
            data-testid="quick-collapsed-card"
          >
            <div className="card-heading">
              <div>
                <div className="eyebrow">快速上手</div>
                <h2 id="quick-card-heading" ref={headingRef} tabIndex={-1}>
                  上手进度 {data.progress.done} / {data.progress.total}
                </h2>
                <p className="quick-next-hint">
                  下一步：{firstIncompleteStep?.title ?? "查看站点"}
                </p>
              </div>
              <div className="quick-head-actions">
                <span className="step-label">
                  {data.progress.done} / {data.progress.total}
                </span>
                <button
                  type="button"
                  className="button button-secondary quick-action-btn"
                  onClick={() => {
                    onExpandSeen();
                    setExpanded(true);
                  }}
                >
                  展开
                </button>
                <button
                  type="button"
                  className="button button-secondary quick-action-btn"
                  aria-label="跳过后台使用引导"
                  onClick={onSkipOnboarding}
                >
                  跳过
                </button>
              </div>
            </div>
            <div
              className="onboarding-progress"
              role="progressbar"
              aria-label="上手进度"
              aria-valuemin={0}
              aria-valuemax={data.progress.total}
              aria-valuenow={data.progress.done}
              aria-valuetext={`已完成 ${data.progress.done} 步，共 ${data.progress.total} 步`}
            >
              <span style={{ width: `${data.progress.percent}%` }} />
            </div>
          </section>
        ) : (
          <section
            className="card quick-card"
            aria-labelledby="quick-card-heading"
            data-testid="quick-expanded-card"
          >
            <div className="card-heading">
              <div>
                <div className="eyebrow">快速上手</div>
                <h2 id="quick-card-heading" ref={headingRef} tabIndex={-1}>
                  {initialCollapsed ? "继续你的工作" : "开始使用"}
                </h2>
                <p className="quick-subtitle">
                  按下面 4 步走完本地流程，共 3 步计分
                </p>
              </div>
              <div className="quick-head-actions">
                <span className="step-label">
                  {data.progress.done} / {data.progress.total}
                </span>
                <button
                  type="button"
                  className="button button-secondary quick-skip-btn quick-action-btn"
                  aria-label="跳过后台使用引导"
                  onClick={onSkipOnboarding}
                >
                  跳过
                </button>
              </div>
            </div>
            <div
              className="onboarding-progress"
              role="progressbar"
              aria-label="上手进度"
              aria-valuemin={0}
              aria-valuemax={data.progress.total}
              aria-valuenow={data.progress.done}
              aria-valuetext={`已完成 ${data.progress.done} 步，共 ${data.progress.total} 步`}
            >
              <span style={{ width: `${data.progress.percent}%` }} />
            </div>
            <ol className="quick-list">
              {data.steps.map((step) => {
                const isCurrent = firstIncompleteStep?.key === step.key;
                return (
                  <QuickStep
                    key={step.key}
                    done={step.done}
                    pending={step.pending}
                    current={isCurrent}
                    title={step.title}
                    description={step.description}
                    action={
                      step.pending || step.done
                        ? undefined
                        : stepAction[step.key]?.label
                    }
                    onClick={() => {
                      const action = stepAction[step.key];
                      if (action) onNavigate(action.target);
                    }}
                  />
                );
              })}
            </ol>
            <p className="quick-note">
              进度按本地数据自动计算；「连接域名」待接入部署服务，不计入进度。
            </p>
          </section>
        )}
      </section>

      <section className="overview-grid lower-grid">
        <div className="card activity-card">
          <div className="card-heading">
            <div>
              <div className="eyebrow">操作记录</div>
              <h2>最近动态</h2>
            </div>
            <button
              className="ghost-button"
              onClick={() => onNavigate("tasks")}
            >
              查看全部 <Icon name="arrow-right" size={15} />
            </button>
          </div>
          {data.activity.length ? (
            <div className="activity-list">
              {data.activity.map((item) => (
                <ActivityRow
                  key={item.id}
                  title={item.title}
                  detail={item.detail}
                  time={relativeTime(item.at)}
                  icon={item.icon}
                  tone={item.tone}
                  onClick={() => {
                    if (item.productSku) onOpenProductSku(item.productSku);
                    else onNavigate(item.targetView);
                  }}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              className="activity-empty"
              title="还没有本地操作记录"
              description="生成站点草稿或试运行一条自动化后，这里会显示最近动作。"
            />
          )}
        </div>
        <div className="card tasks-card">
          <div className="card-heading">
            <div>
              <div className="eyebrow">待办概览</div>
              <h2>我的任务</h2>
            </div>
            <span className="task-count">
              {studio.tasks.filter((t) => t.state !== "done").length}
            </span>
          </div>
          <div className="task-priority-list">
            {studio.tasks
              .filter((t) => t.state !== "done")
              .slice(0, 3)
              .map((t) => (
                <TaskMini
                  key={t.id}
                  color={t.priority === "high" ? "red" : "blue"}
                  title={t.title}
                  meta={t.source}
                  onClick={() => onNavigate("tasks")}
                />
              ))}
          </div>
          <button
            className="button button-subtle full-width"
            onClick={() => onNavigate("tasks")}
          >
            打开任务看板 <Icon name="arrow-right" size={15} />
          </button>
        </div>
      </section>
    </>
  );
}

function MetricCard({
  label,
  value,
  suffix,
  note,
  aria,
  icon,
  tone,
  onClick,
}: {
  label: string;
  value: string;
  suffix: string;
  note: string;
  aria: string;
  icon: IconName;
  tone: string;
  onClick: () => void;
}) {
  return (
    <button className="metric-card" onClick={onClick} aria-label={aria}>
      <div className={`metric-icon metric-${tone}`}>
        <Icon name={icon} size={18} />
      </div>
      <div className="metric-label">{label}</div>
      <div className="metric-value">
        {value}
        <span>{suffix}</span>
      </div>
      <div className="metric-note">{note}</div>
    </button>
  );
}

function QuickStep({
  done,
  pending,
  current,
  title,
  description,
  action,
  onClick,
}: {
  done?: boolean;
  pending?: boolean;
  current?: boolean;
  title: string;
  description: string;
  action?: string;
  onClick?: () => void;
}) {
  const srStatus = pending ? "待接入" : done ? "已完成" : "未完成";
  return (
    <li
      className={`quick-step ${done ? "is-done" : ""} ${current ? "is-active" : ""}`}
      aria-current={current ? "step" : undefined}
    >
      <span className="step-marker" aria-hidden="true">
        {done ? <Icon name="check" size={14} /> : current ? <span /> : ""}
      </span>
      <div className="quick-step-copy">
        <h3 className="quick-step-title">{title}</h3>
        <span>{description}</span>
        <span className="sr-only">状态：{srStatus}</span>
      </div>
      {action && (
        <button
          type="button"
          className="text-button quick-step-btn"
          onClick={onClick}
        >
          {action}
          <Icon name="arrow-right" size={14} />
        </button>
      )}
    </li>
  );
}

function ActivityRow({ title, detail, time, icon, tone, onClick }: Activity) {
  return (
    <button
      type="button"
      className="activity-row activity-row-btn"
      onClick={onClick}
    >
      <span className={`activity-icon activity-${tone}`}>
        <Icon name={icon} size={15} />
      </span>
      <div className="activity-copy">
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>
      <time>{time}</time>
    </button>
  );
}

function TaskMini({
  color,
  title,
  meta,
  onClick,
}: {
  color: string;
  title: string;
  meta: string;
  onClick?: () => void;
}) {
  return (
    <button type="button" className="task-mini task-mini-btn" onClick={onClick}>
      <span className={`priority-dot dot-${color}`} />
      <div>
        <strong>{title}</strong>
        <span>{meta}</span>
      </div>
      <Icon name="arrow-right" size={14} />
    </button>
  );
}

export default App;
