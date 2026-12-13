// M2-S7 (a1-converged.md L153): 站点目录 surface + shared M2 status chips and
// confirmation dialogs. Copy is verbatim from m2-ui-copy-spec.md @ 2ec53e58
// (§1.2–§1.7, §2.3, §3.1, §3.7); tokens follow ui-design-system.md §8.2.
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { BusyLabel, SkeletonRegion } from "./AsyncFeedback";
import { EmptyState } from "./EmptyState";
import { Icon, type IconName } from "./Icon";
import {
  DEFAULT_SITE_ID,
  RESERVED_SITE_SLUGS,
  findSite,
  findSiteMetadata,
  isValidSiteSlug,
  listSites,
  productFlagFor,
  siteLifecycleStatus,
  type SiteLifecycleStatus,
  type StudioState,
  type Task,
} from "./domain/model";
import {
  readinessTaskSiteId,
  reconcileLocalSites,
  replaceLocalListingSource,
  siteListingBlockers,
  updateSiteDraft,
  type SiteCommandResult,
} from "./domain/store";
import { formatSiteError, type SiteErrorContext } from "./p14ErrorCopy";
import type { AssortmentItem } from "./SiteAssortmentPanel";
import { releasesForSite } from "./domain/releaseHistory";
import { selectManifestEntries, type ListingBlocker, type ListingFields, type ListingReason } from "./domain/siteReconciler";
import {
  SITES_INDEX_FILENAME as SITES_INDEX_FILE,
  serializeSitesIndex as serializeSitesIndexEntries,
  type SitesIndexEntry,
} from "./domain/staticExport";

// ---------------------------------------------------------------------------
// Status badges (§2.3): icon + canonical label, WS1 tokens only.

export type SiteBadgeTone = "success" | "warning" | "neutral" | "danger" | "info";
/** Token set: foreground / background / border (see .m2-chip--* in styles.css). */
export type SiteBadgeVariant =
  | "neutral"
  | "archived"
  | "teal"
  | "amber"
  | "red"
  | "blue"
  | "purple"
  | "indigo";

export type SiteBadge = {
  label: string;
  tone: SiteBadgeTone;
  variant: SiteBadgeVariant;
  icon: IconName;
};

export type SiteBadgeKey =
  | "lifecycle:draft"
  | "lifecycle:active"
  | "lifecycle:archived"
  | "listing:listed"
  | "listing:unlisted"
  | "listing:delisted"
  | "listing:manualHold"
  | "listing:relistRequired"
  | `reason:${ListingBlocker}`
  | "flag:assigned"
  | "flag:published"
  | "flag:excluded"
  | "flag:featured"
  | "flag:demoted"
  | "tag:default"
  | "tag:readOnly";

export const SITE_BADGES: Readonly<Record<SiteBadgeKey, SiteBadge>> = {
  "lifecycle:draft": { label: "草稿", tone: "neutral", variant: "neutral", icon: "pen" },
  "lifecycle:active": { label: "启用中", tone: "info", variant: "blue", icon: "globe" },
  "lifecycle:archived": { label: "已归档", tone: "neutral", variant: "archived", icon: "layers" },
  "listing:listed": { label: "已收录", tone: "success", variant: "teal", icon: "check" },
  "listing:unlisted": { label: "未收录", tone: "neutral", variant: "neutral", icon: "circle" },
  "listing:delisted": { label: "已移出收录", tone: "danger", variant: "red", icon: "alert" },
  "listing:manualHold": { label: "已手动暂停收录", tone: "warning", variant: "amber", icon: "pause" },
  "listing:relistRequired": {
    label: "待人工确认重新收录",
    tone: "info",
    variant: "blue",
    icon: "repeat",
  },
  "reason:ARCHIVED": { label: "站点已归档", tone: "neutral", variant: "archived", icon: "layers" },
  "reason:DRAFT_NOT_GENERATED": {
    label: "尚未生成草稿",
    tone: "warning",
    variant: "amber",
    icon: "pen",
  },
  "reason:NO_READY_PRODUCT": {
    label: "无有效已就绪选品",
    tone: "warning",
    variant: "amber",
    icon: "package",
  },
  "reason:NO_SAVED_RELEASE": {
    label: "尚无发布快照",
    tone: "warning",
    variant: "amber",
    icon: "clock",
  },
  "reason:SOURCE_BLOCKED": {
    label: "商户数据源禁收",
    tone: "danger",
    variant: "red",
    icon: "alert",
  },
  "flag:assigned": { label: "已分配", tone: "neutral", variant: "neutral", icon: "package" },
  "flag:published": { label: "已标注展示", tone: "success", variant: "teal", icon: "check-square" },
  "flag:excluded": { label: "已排除", tone: "danger", variant: "red", icon: "x" },
  "flag:featured": { label: "主推", tone: "info", variant: "purple", icon: "sparkles" },
  "flag:demoted": { label: "未就绪·已排除", tone: "warning", variant: "amber", icon: "clock" },
  "tag:default": { label: "默认站点", tone: "info", variant: "indigo", icon: "check-square" },
  "tag:readOnly": { label: "只读", tone: "neutral", variant: "neutral", icon: "help" },
};

/** §1.4 full explanatory reason sentences (Q6=A + MANUAL_HOLD + RELIST_REQUIRED). */
export const LISTING_REASON_SENTENCES: Readonly<Record<ListingReason, string>> = {
  ARCHIVED: "当前站点已归档，请先恢复站点并满足收录条件后再确认重新收录。",
  DRAFT_NOT_GENERATED: "当前站点尚未生成有效草稿页面，请生成并保存草稿后继续。",
  NO_READY_PRODUCT: "当前有效已就绪选品为 0，请在单站选品中保留并启用至少 1 件就绪商品。",
  NO_SAVED_RELEASE: "当前站点尚无已保存的发布快照，请先发布一个版本快照。",
  SOURCE_BLOCKED: "商户收录数据源已将该站点设为禁收，需由管理员更新数据源解除限制。",
  MANUAL_HOLD: "该站点已被操作员手动暂停收录，系统不会自动恢复，需手动确认重新收录。",
  RELIST_REQUIRED: "当前已满足全部收录条件，但此前曾被移出收录，请由操作员确认重新收录。",
};

export function SiteStatusChip({ badgeKey }: { badgeKey: SiteBadgeKey }) {
  const badge = SITE_BADGES[badgeKey];
  return (
    <span
      className={`status-chip status-${badge.tone} m2-chip m2-chip--${badge.variant}`}
      data-badge={badgeKey}
    >
      <Icon name={badge.icon} size={12} strokeWidth={1.8} />
      {badge.label}
    </span>
  );
}

/** §1.3: state chip, plus the RELIST_REQUIRED cue alongside a held status. */
export function listingBadgeKeys(listing: ListingFields): SiteBadgeKey[] {
  if (listing.state === "listed") return ["listing:listed"];
  if (listing.state === "unlisted") return ["listing:unlisted"];
  const manual = listing.source === "manual" || listing.reason === "MANUAL_HOLD";
  const keys: SiteBadgeKey[] = [manual ? "listing:manualHold" : "listing:delisted"];
  if (listing.reason === "RELIST_REQUIRED") keys.push("listing:relistRequired");
  return keys;
}

export function lifecycleBadgeKey(status: SiteLifecycleStatus): SiteBadgeKey {
  return `lifecycle:${status}`;
}

export function reasonBadgeKey(blocker: ListingBlocker): SiteBadgeKey {
  return `reason:${blocker}`;
}

// ---------------------------------------------------------------------------
// Directory rows, search and filters.

export type SiteDirectoryRow = {
  id: string;
  /** Display name; callers pass "默认站点" when the default site's brand is empty. */
  name: string;
  slug: string;
  isDefault: boolean;
  lifecycle: SiteLifecycleStatus;
  listing: ListingFields;
  /** Live Q6=A blockers in precedence order (siteListingBlockers). */
  blockers: readonly ListingBlocker[];
  readOnly: boolean;
};

export const DEFAULT_SITE_DISPLAY_NAME = "默认站点";

export type SiteLifecycleFilter = "all" | SiteLifecycleStatus;
export type SiteListingFilter =
  | "all"
  | "listed"
  | "unlisted"
  | "delisted"
  | "manualHold"
  | "relistRequired";

export type SiteDirectoryFilters = {
  query: string;
  lifecycle: SiteLifecycleFilter;
  listing: SiteListingFilter;
  /** Archive filter: archived sites stay hidden unless shown or filtered for. */
  showArchived: boolean;
};

export const EMPTY_SITE_FILTERS: SiteDirectoryFilters = Object.freeze({
  query: "",
  lifecycle: "all",
  listing: "all",
  showArchived: false,
}) as SiteDirectoryFilters;

/** NFKC folds full-width forms so Chinese/ASCII mixed queries match. */
export function normalizeSiteSearch(text: string): string {
  return text.normalize("NFKC").trim().toLowerCase();
}

export function hasActiveSiteFilters(filters: SiteDirectoryFilters): boolean {
  return (
    normalizeSiteSearch(filters.query) !== "" ||
    filters.lifecycle !== "all" ||
    filters.listing !== "all" ||
    filters.showArchived
  );
}

export function filterSiteRows(
  rows: readonly SiteDirectoryRow[],
  filters: SiteDirectoryFilters,
): SiteDirectoryRow[] {
  const query = normalizeSiteSearch(filters.query);
  return rows.filter((row) => {
    if (
      row.lifecycle === "archived" &&
      !filters.showArchived &&
      filters.lifecycle !== "archived"
    ) {
      return false;
    }
    if (filters.lifecycle !== "all" && row.lifecycle !== filters.lifecycle) return false;
    if (
      filters.listing !== "all" &&
      !listingBadgeKeys(row.listing).includes(`listing:${filters.listing}`)
    ) {
      return false;
    }
    if (query && !normalizeSiteSearch(`${row.name} ${row.slug}`).includes(query)) return false;
    return true;
  });
}

// ---------------------------------------------------------------------------
// Dialog infrastructure (§3.7): focus trap, topmost Esc, focus restoration.

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keeps Tab / Shift+Tab inside `container`. Returns true when it wrapped. */
export function trapTabKey(
  event: Pick<ReactKeyboardEvent<HTMLElement>, "key" | "shiftKey" | "preventDefault">,
  container: HTMLElement | null,
): boolean {
  if (event.key !== "Tab" || !container) return false;
  const items = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE));
  if (items.length === 0) {
    event.preventDefault();
    return true;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !container.contains(active))) {
    event.preventDefault();
    last.focus();
    return true;
  }
  if (!event.shiftKey && (active === last || !container.contains(active))) {
    event.preventDefault();
    first.focus();
    return true;
  }
  return false;
}

type ModalFocusDocument = Pick<Document, "activeElement" | "querySelector" | "body">;

/**
 * Effect body of useModalFocus: inert shell, locked scroll, initial focus.
 * The returned cleanup undoes both and restores focus to the opener.
 */
export function enterModalFocus(
  doc: ModalFocusDocument,
  dialog: HTMLElement | null,
  initial?: HTMLElement | null,
): () => void {
  const previous = doc.activeElement as HTMLElement | null;
  const shell = doc.querySelector<HTMLElement>(".app-shell");
  shell?.setAttribute("inert", "");
  const prevOverflow = doc.body.style.overflow;
  doc.body.style.overflow = "hidden";
  (initial ?? dialog)?.focus();
  return () => {
    shell?.removeAttribute("inert");
    doc.body.style.overflow = prevOverflow;
    previous?.focus();
  };
}

/** Mirrors ReleaseUnsavedModal: inert shell, locked scroll, focus restored on close. */
export function useModalFocus(
  dialogRef: RefObject<HTMLElement | null>,
  initialFocusRef?: RefObject<HTMLElement | null>,
) {
  useEffect(
    () => enterModalFocus(document, dialogRef.current, initialFocusRef?.current),
    [dialogRef, initialFocusRef],
  );
}

/** §3.7: the topmost Esc cancels without bubbling; Tab / Shift+Tab stay trapped. */
export function handleSiteDialogKeyDown(
  event: Pick<
    ReactKeyboardEvent<HTMLElement>,
    "key" | "shiftKey" | "preventDefault" | "stopPropagation"
  >,
  container: HTMLElement | null,
  onCancel: () => void,
): void {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    onCancel();
    return;
  }
  trapTabKey(event, container);
}

export function SiteDialog({
  title,
  body,
  children,
  actions,
  onCancel,
  initialFocusRef,
  testId,
}: {
  title: string;
  body: ReactNode;
  children?: ReactNode;
  actions: ReactNode;
  onCancel: () => void;
  initialFocusRef?: RefObject<HTMLElement | null>;
  testId?: string;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const bodyId = useId();
  useModalFocus(dialogRef, initialFocusRef);
  return createPortal(
    <div className="form-modal m2-dialog-backdrop">
      <div
        ref={dialogRef}
        className="card m2-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        data-testid={testId}
        onKeyDown={(event) => handleSiteDialogKeyDown(event, dialogRef.current, onCancel)}
      >
        <h2 id={titleId}>{title}</h2>
        <p id={bodyId}>{body}</p>
        {children}
        <div className="modal-actions m2-dialog-actions">{actions}</div>
      </div>
    </div>,
    document.body,
  );
}

export const SITE_DIALOG_COPY = {
  dirtySwitch: {
    title: "当前站点有未保存的更改",
    body: "切换站点前请先保存草稿改动；若选择放弃，未保存的本地编辑将被清除。",
    save: "保存并切换",
    discard: "放弃更改并切换",
    cancel: "取消",
  },
  archive: {
    title: "归档所选站点",
    body: "归档后站点将设为只读，保留发布历史与审计记录，并释放 1 个非归档站点名额。已收录的站点将移出收录。有空余名额时可恢复站点。",
    defaultSiteNote:
      "默认站点归档后仍可接收共享工作区保存且不改旧路由指向，但其已归档草稿将冻结，禁止直接编辑。",
    confirm: "确认归档",
    cancel: "取消",
  },
  restore: {
    title: "恢复已归档站点",
    body: "非归档站点已达 50 个时，恢复将失败且数据不变。恢复后，有发布快照的站点为启用中，否则为草稿。已移出收录或已手动暂停收录的站点满足条件后需人工确认重新收录。其他站点首次满足条件时自动收录。",
    confirm: "恢复站点",
    cancel: "取消",
  },
  delist: {
    title: "确认手动暂停收录",
    body: "确认后将立即移出收录并关闭自动维护，草稿与发布历史完整保留；系统将同步维护关联待办，直至人工确认重新收录。",
    confirm: "手动暂停收录",
    cancel: "取消",
  },
  relist: {
    title: "确认重新收录站点",
    body: "经人工确认后将恢复为已收录并重启自动收录维护，同时关闭关联收录任务。",
    blockedPreviewHint: "当前仍存在未解除的阻塞条件，请先处理下方实时原因后再确认重新收录：",
    confirm: "确认重新收录",
    cancel: "取消",
  },
} as const;

export type SiteDirtySwitchHandlers = {
  saving?: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
};

export type SiteDirtySwitchAction = {
  key: "cancel" | "discard" | "save";
  label: string;
  className: string;
  disabled: boolean;
  onClick: () => void;
};

/** §3.7 #1 action contract in DOM order: Cancel, Discard, Save (initial focus). */
export function siteDirtySwitchActions({
  saving = false,
  onSave,
  onDiscard,
  onCancel,
}: SiteDirtySwitchHandlers): SiteDirtySwitchAction[] {
  const copy = SITE_DIALOG_COPY.dirtySwitch;
  return [
    {
      key: "cancel",
      label: copy.cancel,
      className: "button button-secondary m2-button-ghost",
      disabled: false,
      onClick: onCancel,
    },
    {
      key: "discard",
      label: copy.discard,
      className: "button button-secondary m2-button-danger",
      disabled: saving,
      onClick: onDiscard,
    },
    {
      key: "save",
      label: copy.save,
      className: "button button-primary",
      disabled: saving,
      onClick: onSave,
    },
  ];
}

/** §3.7 #1: Save / Discard / Cancel guard when switching away from a dirty site. */
export function SiteDirtySwitchDialog(props: SiteDirtySwitchHandlers) {
  const saveRef = useRef<HTMLButtonElement>(null);
  const copy = SITE_DIALOG_COPY.dirtySwitch;
  const saving = props.saving ?? false;
  return (
    <SiteDialog
      title={copy.title}
      body={copy.body}
      onCancel={props.onCancel}
      initialFocusRef={saveRef}
      testId="site-dirty-switch-dialog"
      actions={
        <>
          {siteDirtySwitchActions(props).map((action) => (
            <button
              key={action.key}
              ref={action.key === "save" ? saveRef : undefined}
              type="button"
              className={action.className}
              onClick={action.onClick}
              disabled={action.disabled}
              aria-busy={(action.key === "save" && saving) || undefined}
            >
              {action.label}
            </button>
          ))}
        </>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// Loading stage hint (§3: >3s).

export function useStageHint(active: boolean, delayMs = 3000): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => setShown(true), delayMs);
    return () => {
      window.clearTimeout(timer);
      setShown(false);
    };
  }, [active, delayMs]);
  return active && shown;
}

// ---------------------------------------------------------------------------
// 站点目录 panel.

export const SITE_DIRECTORY_COPY = {
  heading: "站点目录",
  create: "新建站点",
  edit: "编辑站点信息",
  archive: "归档站点",
  restore: "恢复站点",
  delist: "手动暂停收录",
  relist: "确认重新收录",
  switchSite: "切换站点",
  refreshIdle: "刷新站点目录",
  refreshActive: "刷新目录中…",
  stageHint: "正在读取站点目录与收录状态，请稍候。",
  emptyTitle: "暂无可用站点",
  emptyDescription: "新建站点后可集中维护站点信息、单站选品与收录状态。",
  noMatchTitle: "未找到匹配的站点",
  noMatchDescription: "当前筛选或搜索条件下没有站点记录，请调整条件后重试。",
  clearFilters: "清空筛选条件",
  deniedTitle: "无法访问所选站点",
  deniedDescription: "当前账号无法查看或操作该站点，请联系租户管理员确认权限。",
  deniedNextStep: "返回站点目录",
  readOnlyTitle: "当前仅可浏览站点目录",
  readOnlyDescription: "当前账号仅具备查看权限，无法新建站点或调整目录状态。",
  readOnlyNextStep: "联系管理员授权",
  retryTitle: "站点目录加载失败",
  retryDescription: "暂时无法获取最新站点列表，未保存的本地更改仍保留在当前设备。",
  retryCta: "重新加载",
  // Filter control labels: not in the S1 spec (copy gap, see Slice 1 report).
  searchLabel: "搜索站点名称或标识",
  lifecycleFilterLabel: "生命周期",
  listingFilterLabel: "收录状态",
  allOption: "全部",
  showArchived: "显示已归档站点",
} as const;

export type SiteDirectoryStatus = "ready" | "loading" | "error" | "denied";

export type SiteDirectoryPermissions = {
  /** Manager-only (tenant:manage): create sites. */
  canCreate: boolean;
  /** Manager-only (tenant:manage): archive / restore. */
  canManageLifecycle: boolean;
  /** site:list_manage: manual delist and confirmed relist. */
  canManageListing: boolean;
};

type PendingSiteAction = { kind: "archive" | "restore" | "delist" | "relist"; row: SiteDirectoryRow };

export function SiteDirectoryPanel({
  rows,
  status,
  readOnly = false,
  refreshing = false,
  activeSiteId,
  permissions,
  actionError,
  onRefresh,
  onRetry,
  onCreate,
  onEdit,
  onSwitch,
  onArchive,
  onRestore,
  canManageListingFor,
  onDelist,
  onRelist,
  onBackToDirectory,
}: {
  rows: readonly SiteDirectoryRow[];
  status: SiteDirectoryStatus;
  readOnly?: boolean;
  refreshing?: boolean;
  activeSiteId?: string;
  permissions: SiteDirectoryPermissions;
  /** Already formatted with formatSiteError; never a raw message. */
  actionError?: string | null;
  onRefresh: () => void;
  onRetry: () => void;
  onCreate: () => void;
  onEdit: (siteId: string) => void;
  onSwitch: (siteId: string) => void;
  onArchive: (siteId: string) => void;
  onRestore: (siteId: string) => void;
  /** Optional per-row listing gate; omitted keeps the panel-level permission alone. */
  canManageListingFor?: (siteId: string) => boolean;
  onDelist: (siteId: string) => void;
  /** Q7=A: the caller submits the literal `confirm: true` with the revision. */
  onRelist: (siteId: string, body: { confirm: true }) => void;
  onBackToDirectory?: () => void;
}) {
  const copy = SITE_DIRECTORY_COPY;
  const headingId = useId();
  const searchId = useId();
  const lifecycleId = useId();
  const listingId = useId();
  const archivedId = useId();
  const [filters, setFilters] = useState<SiteDirectoryFilters>(EMPTY_SITE_FILTERS);
  const [pending, setPending] = useState<PendingSiteAction | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const loading = status === "loading" || refreshing;
  const stageHint = useStageHint(loading);
  const visibleRows = useMemo(() => filterSiteRows(rows, filters), [rows, filters]);
  const canCreate = permissions.canCreate && !readOnly;

  const confirmPending = () => {
    if (!pending) return;
    const id = pending.row.id;
    if (pending.kind === "archive") onArchive(id);
    else if (pending.kind === "restore") onRestore(id);
    else if (pending.kind === "delist") onDelist(id);
    else onRelist(id, { confirm: true });
    setPending(null);
  };

  const createButton = canCreate ? (
    <button type="button" className="button button-primary" onClick={onCreate}>
      <Icon name="plus" size={16} />
      {copy.create}
    </button>
  ) : undefined;

  let body: ReactNode;
  if (status === "denied") {
    body = (
      <EmptyState
        icon="layers"
        title={copy.deniedTitle}
        description={copy.deniedDescription}
        action={
          onBackToDirectory ? (
            <button type="button" className="button button-secondary" onClick={onBackToDirectory}>
              {copy.deniedNextStep}
            </button>
          ) : undefined
        }
        testId="site-directory-denied"
      />
    );
  } else if (status === "error") {
    body = (
      <div className="m2-retry" role="alert" data-testid="site-directory-retry">
        <strong>{copy.retryTitle}</strong>
        <p>{copy.retryDescription}</p>
        <button type="button" className="button button-secondary" onClick={onRetry}>
          {copy.retryCta}
        </button>
      </div>
    );
  } else if (status === "loading") {
    body = <SkeletonRegion lines={4} className="site-directory-skeleton" />;
  } else if (rows.length === 0) {
    body = (
      <EmptyState
        icon="layers"
        title={copy.emptyTitle}
        description={copy.emptyDescription}
        action={createButton}
        testId="site-directory-empty"
      />
    );
  } else if (visibleRows.length === 0) {
    body = (
      <EmptyState
        compact
        icon="layers"
        title={copy.noMatchTitle}
        description={copy.noMatchDescription}
        action={
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setFilters(EMPTY_SITE_FILTERS)}
          >
            {copy.clearFilters}
          </button>
        }
        testId="site-directory-no-match"
      />
    );
  } else {
    body = (
      <ul className="site-directory-list" aria-labelledby={headingId}>
        {visibleRows.map((row) => {
          const archived = row.lifecycle === "archived";
          const held = row.listing.state === "delisted";
          const manualHold = listingBadgeKeys(row.listing).includes("listing:manualHold");
          const showBlockers = row.listing.state !== "listed" && row.blockers.length > 0;
          const isActive = row.id === activeSiteId;
          const canList = permissions.canManageListing && (canManageListingFor?.(row.id) ?? true);
          return (
            <li
              key={row.id}
              className={`site-row${archived ? " site-row-archived" : ""}`}
              data-site-id={row.id}
              aria-current={isActive ? "true" : undefined}
            >
              <div className="site-row-main">
                <div className="site-row-title">
                  <strong>{row.name}</strong>
                  <code className="site-row-slug">{row.slug}</code>
                </div>
                <div className="site-row-chips">
                  {row.isDefault && <SiteStatusChip badgeKey="tag:default" />}
                  <SiteStatusChip badgeKey={lifecycleBadgeKey(row.lifecycle)} />
                  {listingBadgeKeys(row.listing).map((key) => (
                    <SiteStatusChip key={key} badgeKey={key} />
                  ))}
                  {row.readOnly && <SiteStatusChip badgeKey="tag:readOnly" />}
                </div>
                {showBlockers && (
                  <div className="site-row-reasons">
                    {row.blockers.map((blocker) => (
                      <SiteStatusChip key={blocker} badgeKey={reasonBadgeKey(blocker)} />
                    ))}
                  </div>
                )}
              </div>
              <div className="site-row-actions">
                {!isActive && !archived && (
                  <button type="button" className="button button-secondary" onClick={() => onSwitch(row.id)}>
                    {copy.switchSite}
                  </button>
                )}
                {!row.readOnly && !archived && !readOnly && (
                  <button type="button" className="button button-secondary" onClick={() => onEdit(row.id)}>
                    {copy.edit}
                  </button>
                )}
                {canList && !readOnly && !archived && !manualHold && (
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setPending({ kind: "delist", row })}
                  >
                    {copy.delist}
                  </button>
                )}
                {canList && !readOnly && held && (
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setPending({ kind: "relist", row })}
                  >
                    {copy.relist}
                  </button>
                )}
                {permissions.canManageLifecycle && !readOnly && !archived && (
                  <button
                    type="button"
                    className="button button-secondary m2-button-danger"
                    onClick={() => setPending({ kind: "archive", row })}
                  >
                    {copy.archive}
                  </button>
                )}
                {permissions.canManageLifecycle && !readOnly && archived && (
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setPending({ kind: "restore", row })}
                  >
                    {copy.restore}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section className="site-directory" aria-labelledby={headingId} data-testid="site-directory">
      <header className="site-directory-head">
        <h2 id={headingId}>{copy.heading}</h2>
        <div className="site-directory-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={onRefresh}
            disabled={loading}
            aria-busy={loading || undefined}
          >
            <BusyLabel busy={loading} idle={copy.refreshIdle} active={copy.refreshActive} />
          </button>
          {createButton}
        </div>
      </header>
      {stageHint && (
        <p className="field-hint" role="status">
          {copy.stageHint}
        </p>
      )}
      {readOnly && status !== "denied" && (
        <div className="m2-notice" role="note" data-testid="site-directory-read-only">
          <SiteStatusChip badgeKey="tag:readOnly" />
          <div>
            <strong>{copy.readOnlyTitle}</strong>
            <p>{copy.readOnlyDescription}</p>
            <p className="field-hint">{copy.readOnlyNextStep}</p>
          </div>
        </div>
      )}
      {status === "ready" && rows.length > 0 && (
        <div className="site-directory-filters" role="search">
          <label className="m2-field" htmlFor={searchId}>
            <span>{copy.searchLabel}</span>
            <input
              id={searchId}
              type="search"
              value={filters.query}
              onChange={(e) => setFilters({ ...filters, query: e.target.value })}
            />
          </label>
          <label className="m2-field" htmlFor={lifecycleId}>
            <span>{copy.lifecycleFilterLabel}</span>
            <select
              id={lifecycleId}
              value={filters.lifecycle}
              onChange={(e) =>
                setFilters({ ...filters, lifecycle: e.target.value as SiteLifecycleFilter })
              }
            >
              <option value="all">{copy.allOption}</option>
              <option value="draft">{SITE_BADGES["lifecycle:draft"].label}</option>
              <option value="active">{SITE_BADGES["lifecycle:active"].label}</option>
              <option value="archived">{SITE_BADGES["lifecycle:archived"].label}</option>
            </select>
          </label>
          <label className="m2-field" htmlFor={listingId}>
            <span>{copy.listingFilterLabel}</span>
            <select
              id={listingId}
              value={filters.listing}
              onChange={(e) =>
                setFilters({ ...filters, listing: e.target.value as SiteListingFilter })
              }
            >
              <option value="all">{copy.allOption}</option>
              <option value="listed">{SITE_BADGES["listing:listed"].label}</option>
              <option value="unlisted">{SITE_BADGES["listing:unlisted"].label}</option>
              <option value="delisted">{SITE_BADGES["listing:delisted"].label}</option>
              <option value="manualHold">{SITE_BADGES["listing:manualHold"].label}</option>
              <option value="relistRequired">{SITE_BADGES["listing:relistRequired"].label}</option>
            </select>
          </label>
          <label className="m2-check" htmlFor={archivedId}>
            <input
              id={archivedId}
              type="checkbox"
              checked={filters.showArchived}
              onChange={(e) => setFilters({ ...filters, showArchived: e.target.checked })}
            />
            <span>{copy.showArchived}</span>
          </label>
        </div>
      )}
      {actionError && (
        <p className="m2-action-error" role="alert">
          {actionError}
        </p>
      )}
      {body}
      {pending && (
        <SiteActionDialog
          pending={pending}
          cancelRef={cancelRef}
          confirmRef={confirmRef}
          onCancel={() => setPending(null)}
          onConfirm={confirmPending}
        />
      )}
    </section>
  );
}

function SiteActionDialog({
  pending,
  cancelRef,
  confirmRef,
  onCancel,
  onConfirm,
}: {
  pending: PendingSiteAction;
  cancelRef: RefObject<HTMLButtonElement>;
  confirmRef: RefObject<HTMLButtonElement>;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { kind, row } = pending;
  const copy = SITE_DIALOG_COPY[kind];
  const blocked = kind === "relist" && row.blockers.length > 0;
  // Destructive dialogs open on the safe button; constructive ones on confirm.
  const destructive = kind === "archive" || kind === "delist";
  const confirmClass =
    kind === "restore" || kind === "relist"
      ? "button button-primary"
      : "button button-secondary m2-button-danger";
  return (
    <SiteDialog
      title={copy.title}
      body={copy.body}
      onCancel={onCancel}
      initialFocusRef={destructive || blocked ? cancelRef : confirmRef}
      testId={`site-${kind}-dialog`}
      actions={
        <>
          <button ref={cancelRef} type="button" className="button button-secondary" onClick={onCancel}>
            {copy.cancel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={confirmClass}
            onClick={onConfirm}
            disabled={blocked}
          >
            {copy.confirm}
          </button>
        </>
      }
    >
      {kind === "archive" && row.isDefault && (
        <p className="field-hint">{SITE_DIALOG_COPY.archive.defaultSiteNote}</p>
      )}
      {blocked && (
        <div className="m2-blockers" role="group" aria-label={SITE_DIALOG_COPY.relist.blockedPreviewHint}>
          <p className="field-hint">{SITE_DIALOG_COPY.relist.blockedPreviewHint}</p>
          <ul>
            {row.blockers.map((blocker) => (
              <li key={blocker}>
                <SiteStatusChip badgeKey={reasonBadgeKey(blocker)} />
                <span>{LISTING_REASON_SENTENCES[blocker]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </SiteDialog>
  );
}

// ---------------------------------------------------------------------------
// M2-S7 Slice 2 (a1-converged.md L153): pure wiring helpers over the M2-S6b
// local site commands. Copy is verbatim from m2-ui-copy-spec.md @ 2ec53e58
// (§1.1, §3.5) except the lines marked "copy gap".

export const SITE_WORKSPACE_COPY = {
  overviewHeading: "站点概览",
  listedSites: "已收录站点",
  totalSites: "站点总数",
  activeSites: "启用中",
  draftSites: "草稿",
  archivedSites: "已归档",
  exportManifest: "导出站点清单（sites-index.json）",
  manifestScope:
    "仅导出有权限的已收录站点紧凑 JSON，不含草稿、租户成员、数据源、原因、凭据或隐藏总数，且不部署也不改变收录。",
  exportManifestEmpty:
    "当前没有满足导出条件的已收录站点，已返回空清单（sites:[]）；请先确认站点启用、有发布快照且未被禁收或暂停。",
  exportManifestSuccess: (count: number) =>
    `已导出站点清单（sites-index.json），共包含 ${count} 个已收录站点。`,
  // Copy gap (not in the S1 spec): overview readiness rows, the listing-source
  // file control and the site form labels.
  readinessOpen: "待处理就绪任务",
  linkedTasks: "关联站点的待办",
  openSite: "前往站点",
  replaceSource: "替换收录来源文件（JSON）",
  sourceProvenance: (name: string, at: string) => `收录来源文件：${name} · ${at}`,
  siteNameLabel: "站点名称",
  siteSlugLabel: "站点标识（slug）",
  siteFormHint: "站点标识仅支持小写英文字母、数字与短横线，长度 2–64 个字符。",
  formSave: "保存",
  formCancel: "取消",
  // R1#4 copy gap (not in the S1 spec): add ready products to the active site.
  addProductsTitle: "加入就绪商品",
  addProductsBody: "勾选要加入当前站点的就绪商品；只改动当前站点，其他站点不受影响。",
  addProductsConfirm: "加入当前站点",
  addProductsCatalog: "去商品库筛选",
} as const;

/** Local command codes that share an S1 §4 code. */
const SITE_CODE_ALIASES: Readonly<Record<string, string>> = {
  SITE_SLUG_TAKEN: "SLUG_DUPLICATE",
};

/** Maps a local command code to S1 §4 copy; a raw message is never read. */
export function siteCommandErrorCopy(code: string, context: SiteErrorContext = {}): string {
  return formatSiteError(SITE_CODE_ALIASES[code] ?? code, context);
}

export function siteDisplayName(state: StudioState, siteId: string, slug: string): string {
  const entryName = (state.sites ?? []).find((entry) => entry.id === siteId)?.name;
  const name = (findSiteMetadata(state, siteId)?.name || entryName || "").trim();
  if (name) return name;
  return siteId === DEFAULT_SITE_ID ? DEFAULT_SITE_DISPLAY_NAME : slug;
}

/** M2-S8b Slice 1c fix B: server-only row facts, kept for one cloud session identity. */
export type CloudSiteView = {
  blockers: readonly string[];
  lifecycle: SiteLifecycleStatus | null;
  releaseCount: number | null;
  /** Role 1 r2 Item 2: validated GET /sites/:id release metadata (never a snapshot), this session only. */
  releases?: readonly { id: string; version: number; createdAt: string }[];
};
const cloudSiteViews = new Map<string, Map<string, CloudSiteView>>();
export function rememberCloudSiteView(key: string, siteId: string, view: CloudSiteView): void {
  // Another session identity in this tab (account switch) drops every earlier view.
  for (const other of [...cloudSiteViews.keys()]) if (other !== key) cloudSiteViews.delete(other);
  const views = cloudSiteViews.get(key) ?? new Map<string, CloudSiteView>();
  views.set(siteId, view);
  cloudSiteViews.set(key, views);
}
export function cloudSiteView(key: string, siteId: string): CloudSiteView | undefined {
  return cloudSiteViews.get(key)?.get(siteId);
}
/** Sign-out or session change: no cached blockers or lifecycle survive. */
export function clearCloudSiteViews(): void {
  cloudSiteViews.clear();
}
function isListingBlocker(value: string): value is ListingBlocker {
  return Object.prototype.hasOwnProperty.call(LISTING_REASON_SENTENCES, value);
}

/**
 * Directory rows (site-default first). Local mode reconciles local state; cloud mode
 * (options.cloud = the session view key) shows the server-hydrated lifecycle, listing
 * and blockers as-is.
 */
export function buildSiteDirectoryRows(
  state: StudioState,
  now: string,
  options: { cloud?: string | null } = {},
): SiteDirectoryRow[] {
  const cloudKey = options.cloud;
  if (cloudKey) {
    return listSites(state).flatMap((site) => {
      const meta = findSiteMetadata(state, site.id);
      if (!meta) return [];
      const view = cloudSiteView(cloudKey, site.id);
      return [
        {
          id: site.id,
          name: siteDisplayName(state, site.id, site.slug),
          slug: site.slug,
          isDefault: site.id === DEFAULT_SITE_ID,
          lifecycle: view?.lifecycle ?? meta.lifecycleStatus,
          listing: meta.listing,
          blockers: (view?.blockers ?? []).filter(isListingBlocker),
          readOnly: site.archived,
        },
      ];
    });
  }
  const reconciled = reconcileLocalSites(state, now);
  return listSites(reconciled).flatMap((site) => {
    const meta = findSiteMetadata(reconciled, site.id);
    if (!meta) return [];
    return [
      {
        id: site.id,
        name: siteDisplayName(reconciled, site.id, site.slug),
        slug: site.slug,
        isDefault: site.id === DEFAULT_SITE_ID,
        lifecycle: siteLifecycleStatus(reconciled, site.id),
        listing: meta.listing,
        blockers: siteListingBlockers(reconciled, site.id),
        readOnly: site.archived,
      },
    ];
  });
}

/** Ordered per-site assortment; `order` previews an unsaved reorder. */
export function buildAssortmentItems(
  state: StudioState,
  siteId: string,
  order?: readonly string[],
): AssortmentItem[] {
  const site = findSite(state, siteId);
  if (!site) return [];
  const flags = findSiteMetadata(state, site.id)?.productFlags;
  return (order ?? site.draft.productIds).flatMap((productId) => {
    const product = state.products.find((p) => p.id === productId);
    if (!product) return [];
    return [
      {
        productId,
        name: product.name,
        ready: product.status === "ready",
        flag: productFlagFor(flags, productId),
      },
    ];
  });
}

/**
 * Initial `编辑站点信息` name: the stored site name, never the 默认站点 display
 * fallback, so saving an untouched form cannot erase a named site-default.
 */
export function siteEditFormName(state: StudioState, siteId: string): string {
  const site = findSite(state, siteId);
  if (!site) return "";
  const entryName = (state.sites ?? []).find((entry) => entry.id === site.id)?.name;
  const stored = (findSiteMetadata(state, site.id)?.name ?? entryName ?? site.draft.brand).trim();
  if (stored || site.id === DEFAULT_SITE_ID) return stored;
  return site.slug;
}

/** Rename / re-slug (`编辑站点信息`); site-default keeps its fixed slug. */
export function renameLocalSite(
  state: StudioState,
  siteId: string,
  input: { name: string; slug: string },
  now: string,
): SiteCommandResult {
  const site = findSite(state, siteId);
  if (!site) return { ok: false, code: "SITE_NOT_FOUND", state };
  if (site.archived) return { ok: false, code: "SITE_ARCHIVED", state };
  const name = input.name.trim();
  const slug = input.slug.trim();
  if (name.length > 80 || !isValidSiteSlug(slug))
    return { ok: false, code: "VALIDATION_FAILED", state };
  // Only site-default may fall back to 默认站点; other sites need a name.
  if (site.id !== DEFAULT_SITE_ID && name.length === 0)
    return { ok: false, code: "VALIDATION_FAILED", state };
  if (site.id === DEFAULT_SITE_ID && slug !== site.slug)
    return { ok: false, code: "VALIDATION_FAILED", state };
  // R1#1: a sibling may claim neither reserved name (site-default's id or its
  // implicit slug); stateSchema rejects both, so loadState would fall back to seed.
  const reservedForSibling =
    site.id !== DEFAULT_SITE_ID && RESERVED_SITE_SLUGS.includes(slug);
  if (reservedForSibling || listSites(state).some((s) => s.id !== site.id && s.slug === slug))
    return { ok: false, code: "SITE_SLUG_TAKEN", state };
  const next = structuredClone(state);
  const entry = next.sites?.find((e) => e.id === site.id);
  if (entry) {
    entry.slug = slug;
    entry.name = name;
  }
  const reconciled = reconcileLocalSites(next, now);
  const meta = reconciled.siteMetadata?.find((m) => m.siteId === site.id);
  const base = findSiteMetadata(state, site.id)?.siteRevision;
  if (meta) {
    meta.name = name;
    meta.slug = slug;
    if (base !== undefined) meta.siteRevision = base + 1;
  }
  return { ok: true, state: reconciled };
}

/**
 * R1#3 (A1 L43/L117): persist first, then apply. `apply` (setStudio) runs only
 * after `save` accepted the write, so a refused replacement, re-list or order
 * save never reaches the state the manifest export reads.
 */
export function persistThenApply<T>(
  next: T,
  save: (next: T) => boolean,
  apply: (next: T) => void,
): boolean {
  if (!save(next)) return false;
  apply(next);
  return true;
}

export type SiteOrderSaveResult =
  | { ok: true }
  | {
      ok: false;
      /** The unsaved order, kept for a retry. */
      pendingOrder: string[];
      /** null: onCommit refused the write and has already reported it. */
      errorCode: Extract<SiteCommandResult, { ok: false }>["code"] | null;
    };

/** R1#3: saves a pending assortment order; a refused write keeps it dirty. */
export function saveSiteOrder(
  state: StudioState,
  siteId: string,
  pendingOrder: readonly string[],
  onCommit: (next: StudioState) => boolean,
  now: string,
): SiteOrderSaveResult {
  const kept = [...pendingOrder];
  const site = findSite(state, siteId);
  if (!site) return { ok: false, pendingOrder: kept, errorCode: "VALIDATION_FAILED" };
  try {
    const next = updateSiteDraft(state, site.id, { ...site.draft, productIds: [...kept] }, now);
    if (!onCommit(next)) return { ok: false, pendingOrder: kept, errorCode: null };
  } catch {
    return {
      ok: false,
      pendingOrder: kept,
      errorCode: site.archived ? "SITE_ARCHIVED" : "VALIDATION_FAILED",
    };
  }
  return { ok: true };
}

export type SiteSwitchDecision = "noop" | "switch" | "prompt";

/** §3.7 #1: a dirty site prompts Save / Discard / Cancel before switching. */
export function siteSwitchDecision(
  currentId: string,
  targetId: string,
  dirty: boolean,
): SiteSwitchDecision {
  if (currentId === targetId) return "noop";
  return dirty ? "prompt" : "switch";
}

// ===== R1#4 (A1 L153, framework L156): one site-edit session shared by
// Builder and SiteWorkspace and held in App above the site view, so a
// directory switch and an Overview linkedSiteId jump use the same guard. =====

type SiteDraftValue = StudioState["site"];
type SiteCommandErrorCode = Extract<SiteCommandResult, { ok: false }>["code"];

/** Builder edits the legacy state.site for the default site and the site's own draft otherwise. */
export function siteBuilderSource(state: StudioState, siteId: string): SiteDraftValue | null {
  if (siteId === DEFAULT_SITE_ID) return state.site;
  return findSite(state, siteId)?.draft ?? null;
}

/**
 * Builder's first selection. The default site keeps the legacy start (its
 * saved ready products once generated, otherwise every ready product); a
 * sibling starts strictly from its own productIds, so a new site starts empty.
 */
export function siteBuilderInitialSelection(state: StudioState, siteId: string): string[] {
  const ready = state.products.filter((p) => p.status === "ready").map((p) => p.id);
  const source = siteBuilderSource(state, siteId);
  const kept = (source?.productIds ?? []).filter((id) => ready.includes(id));
  if (siteId !== DEFAULT_SITE_ID) return kept;
  return source?.generated && kept.length ? kept : ready;
}

/** Unsaved edits of the active site: Builder's draft and the assortment order. */
export type SiteEditSession = { builder: SiteDraftValue | null; order: string[] | null };

export const SITE_EDIT_CLEAN: SiteEditSession = { builder: null, order: null };

export function siteEditDirty(session: SiteEditSession): boolean {
  return session.builder !== null || session.order !== null;
}

/** Keeps a pending order inside the (possibly re-selected) product set. */
function orderWithin(productIds: readonly string[], order: readonly string[]): string[] {
  const ordered = order.filter((id) => productIds.includes(id));
  return [...ordered, ...productIds.filter((id) => !ordered.includes(id))];
}

export type SiteEditSaveResult =
  | { ok: true }
  | { ok: false; errorCode: SiteCommandErrorCode | null };

/**
 * Save (dialog or panel): Builder edits and the pending order of one site go
 * out in a single persist-first commit. The default site keeps its legacy
 * path (buildDefault = generateSite + runEventDrivenWorkflows); a sibling
 * writes only its own draft. A refused write changes nothing.
 */
export function saveSiteEdits(
  state: StudioState,
  siteId: string,
  session: SiteEditSession,
  onCommit: (next: StudioState) => boolean,
  now: string,
  buildDefault: (state: StudioState, draft: SiteDraftValue) => StudioState,
): SiteEditSaveResult {
  if (!siteEditDirty(session)) return { ok: true };
  const site = findSite(state, siteId);
  if (!site) return { ok: false, errorCode: "VALIDATION_FAILED" };
  let next = state;
  try {
    if (session.builder) {
      next =
        site.id === DEFAULT_SITE_ID
          ? buildDefault(next, session.builder)
          : updateSiteDraft(next, site.id, { ...session.builder, generated: true }, now);
    }
    if (session.order) {
      const draft = siteBuilderSource(next, site.id);
      if (!draft) return { ok: false, errorCode: "VALIDATION_FAILED" };
      next = updateSiteDraft(
        next,
        site.id,
        { ...draft, productIds: orderWithin(draft.productIds, session.order) },
        now,
      );
    }
  } catch {
    return { ok: false, errorCode: site.archived ? "SITE_ARCHIVED" : "VALIDATION_FAILED" };
  }
  return onCommit(next) ? { ok: true } : { ok: false, errorCode: null };
}

/**
 * Ready products not yet in the site's draft, in catalog order. `pending`
 * (Builder's unsaved selection) replaces the stored list when given.
 */
export function unassignedReadyProductIds(
  state: StudioState,
  siteId: string,
  pending?: readonly string[] | null,
): string[] {
  const assigned = pending ?? siteBuilderSource(state, siteId)?.productIds ?? [];
  return state.products
    .filter((p) => p.status === "ready" && !assigned.includes(p.id))
    .map((p) => p.id);
}

/** Add on the assortment panel: appends ready products to this site's draft only. */
export function addReadyProductsToSite(
  state: StudioState,
  siteId: string,
  productIds: readonly string[],
  now: string,
): SiteCommandResult {
  const site = findSite(state, siteId);
  if (!site) return { ok: false, code: "VALIDATION_FAILED", state };
  const allowed = unassignedReadyProductIds(state, site.id);
  const added = productIds.filter((id, index) => allowed.includes(id) && productIds.indexOf(id) === index);
  if (!added.length) return { ok: false, code: "VALIDATION_FAILED", state };
  const draft = siteBuilderSource(state, site.id) ?? site.draft;
  try {
    return {
      ok: true,
      state: updateSiteDraft(state, site.id, { ...draft, productIds: [...draft.productIds, ...added] }, now),
    };
  } catch {
    return { ok: false, code: site.archived ? "SITE_ARCHIVED" : "VALIDATION_FAILED", state };
  }
}

/**
 * R1#4 r3: Add while Builder has unsaved edits merges the products into the
 * pending session instead of committing, so the stored-source reset in
 * Builder cannot discard a pending heading. Nothing is written until Save.
 */
export function addReadyProductsToSession(
  state: StudioState,
  siteId: string,
  session: SiteEditSession,
  productIds: readonly string[],
): { ok: true; session: SiteEditSession } | { ok: false; code: SiteCommandErrorCode } {
  const site = findSite(state, siteId);
  const base = session.builder ?? siteBuilderSource(state, siteId);
  if (!site || !base) return { ok: false, code: "VALIDATION_FAILED" };
  if (site.archived) return { ok: false, code: "SITE_ARCHIVED" };
  const allowed = unassignedReadyProductIds(state, site.id, base.productIds);
  const added = productIds.filter((id, index) => allowed.includes(id) && productIds.indexOf(id) === index);
  if (!added.length) return { ok: false, code: "VALIDATION_FAILED" };
  // R1 r4: a deselected product can still sit in the pending order; keep each ID once.
  const order = session.order;
  return {
    ok: true,
    session: {
      builder: { ...base, productIds: [...base.productIds, ...added] },
      order: order ? [...order, ...added.filter((id) => !order.includes(id))] : null,
    },
  };
}

/** R1#4 r3: export, snapshots, history, restore and backup target the default site only. */
export const SITE_DEFAULT_ONLY_NOTE = "导出、本地快照与版本恢复目前仅适用于默认站点。";

export function siteHasDefaultOnlyActions(siteId: string): boolean {
  return siteId === DEFAULT_SITE_ID;
}

/** Wraps a default-site-only callback so a sibling active site can never run it. */
export function guardDefaultSiteAction<A extends unknown[], R>(
  activeSiteId: string,
  action: (...args: A) => R,
  refused: R,
): (...args: A) => R {
  return (...args: A) => (siteHasDefaultOnlyActions(activeSiteId) ? action(...args) : refused);
}

/** Where a dirty-switch request came from: the directory, or an Overview control. */
export type SiteSwitchOrigin = { kind: "directory" } | { kind: "overview"; opener: string };
export const SITE_SWITCH_FROM_DIRECTORY: SiteSwitchOrigin = { kind: "directory" };
export type SiteSwitchPrompt = { target: string; origin: SiteSwitchOrigin };
export type SiteSwitchChoice = "save" | "discard" | "cancel";
export type SiteSwitchResolution =
  | { ok: true; activeSiteId: string; session: SiteEditSession; returnToOverview: string | null }
  | { ok: false; errorCode: SiteCommandErrorCode | null };

/**
 * R1#4 r3: the dirty-switch prompt's three outcomes. Cancel keeps the active
 * site and its edits (an Overview jump returns to its opener); Discard drops
 * only the active site's edits; Save persists them first and stays on refusal.
 */
export function resolveSiteSwitch(
  choice: SiteSwitchChoice,
  ctx: {
    state: StudioState;
    activeSiteId: string;
    session: SiteEditSession;
    prompt: SiteSwitchPrompt;
    onCommit: (next: StudioState) => boolean;
    now: string;
    buildDefault: (state: StudioState, draft: SiteDraftValue) => StudioState;
  },
): SiteSwitchResolution {
  if (choice === "cancel") {
    const { origin } = ctx.prompt;
    return {
      ok: true,
      activeSiteId: ctx.activeSiteId,
      session: ctx.session,
      returnToOverview: origin.kind === "overview" ? origin.opener : null,
    };
  }
  if (choice === "save") {
    const saved = saveSiteEdits(ctx.state, ctx.activeSiteId, ctx.session, ctx.onCommit, ctx.now, ctx.buildDefault);
    if (!saved.ok) return saved;
  }
  return { ok: true, activeSiteId: ctx.prompt.target, session: SITE_EDIT_CLEAN, returnToOverview: null };
}

/** Identity of an Overview "open site" control, stable across remounts. */
export const SITE_OVERVIEW_OPENER_ATTR = "data-site-overview-opener";

/** Focuses the (remounted) Overview control that started a cancelled jump. */
export function focusSiteOverviewOpener(doc: Pick<Document, "querySelectorAll">, opener: string): boolean {
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>(`[${SITE_OVERVIEW_OPENER_ATTR}]`))) {
    if (el.getAttribute(SITE_OVERVIEW_OPENER_ATTR) === opener) {
      el.focus();
      return true;
    }
  }
  return false;
}

export type ListingSourceParse =
  | { ok: true; value: unknown }
  | { ok: false; code: "VALIDATION_FAILED" };

/** Strict UTF-8 (BOM stripped) JSON decode of a merchant listing-source file. */
export function decodeListingSourceBytes(bytes: Uint8Array): ListingSourceParse {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
}

/** A selected listing-source file; only its bytes are read, never a path. */
export type ListingSourceFile = { name: string; arrayBuffer(): Promise<ArrayBuffer> };

/** A decoded file awaiting confirmation; the UI shows only the safe summary. */
export type StagedListingSource = {
  name: string;
  value: unknown;
  revision: number | null;
  entries: number | null;
};

export type ListingSourceImportView = {
  staged: StagedListingSource | null;
  /** A mapped code only (READ_FAILED / VALIDATION_FAILED / store codes). */
  errorCode: string | null;
};

/** null: nothing staged, so nothing was written. */
export type ListingSourceConfirmResult =
  | { ok: true; name: string }
  | { ok: false; code: string | null }
  | null;

export const LISTING_SOURCE_IDLE: ListingSourceImportView = { staged: null, errorCode: null };

function summarizeListingSource(value: unknown): Pick<StagedListingSource, "revision" | "entries"> {
  const body =
    value !== null && typeof value === "object"
      ? (value as { revision?: unknown; sites?: unknown })
      : {};
  return {
    revision:
      typeof body.revision === "number" && Number.isSafeInteger(body.revision)
        ? body.revision
        : null,
    entries: Array.isArray(body.sites) ? body.sites.length : null,
  };
}

/**
 * R1#2 (A1 L35-46): stage a selected listing-source file, then replace only on
 * explicit confirmation. Each selection takes a new sequence token; a read
 * that settles after a newer selection, Cancel, confirmation or unmount is
 * discarded. Confirmation validates against the committed state passed in at
 * that moment (never the state at selection), writes through the persist-first
 * onCommit and clears the staged file, so it applies once.
 */
export function createListingSourceImport(onChange: (view: ListingSourceImportView) => void) {
  let seq = 0;
  let mounted = true;
  let view = LISTING_SOURCE_IDLE;
  const publish = (next: ListingSourceImportView) => {
    view = next;
    if (mounted) onChange(next);
  };
  return {
    view: (): ListingSourceImportView => view,
    mount() {
      mounted = true;
    },
    unmount() {
      mounted = false;
      seq += 1;
    },
    async select(file: ListingSourceFile): Promise<void> {
      seq += 1;
      const token = seq;
      publish(LISTING_SOURCE_IDLE);
      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await file.arrayBuffer());
      } catch {
        if (mounted && token === seq) publish({ staged: null, errorCode: "READ_FAILED" });
        return;
      }
      if (!mounted || token !== seq) return;
      const parsed = decodeListingSourceBytes(bytes);
      publish(
        parsed.ok
          ? {
              staged: { name: file.name, value: parsed.value, ...summarizeListingSource(parsed.value) },
              errorCode: null,
            }
          : { staged: null, errorCode: parsed.code },
      );
    },
    cancel() {
      seq += 1;
      publish(LISTING_SOURCE_IDLE);
    },
    confirm(
      current: StudioState,
      onCommit: (next: StudioState) => boolean,
      now: string,
    ): ListingSourceConfirmResult {
      const staged = view.staged;
      if (!staged) return null;
      const result = replaceLocalListingSource(current, staged.value, now);
      if (!result.ok) {
        seq += 1;
        publish({ staged: null, errorCode: result.code });
        return { ok: false, code: result.code };
      }
      // A refused persist-first write leaves studio unchanged and keeps the file staged for a retry.
      if (!onCommit(result.state)) return { ok: false, code: null };
      seq += 1;
      publish(LISTING_SOURCE_IDLE);
      return { ok: true, name: staged.name };
    },
  };
}

export type ListingSourceImport = ReturnType<typeof createListingSourceImport>;

// Copy gap (not in the S1 spec): A1 L35 "The operator selects a file and confirms replacement."
export const LISTING_SOURCE_CONFIRM_COPY = {
  title: "确认替换收录来源文件",
  body: "确认后将以此文件替换当前收录来源快照；取消则不做任何更改。",
  fileName: (name: string) => `文件：${name}`,
  revision: (revision: number | null) => `版本：${revision ?? "未标明"}`,
  entries: (entries: number | null) => `站点条目：${entries ?? "未标明"}`,
  confirm: "确认替换",
  cancel: "取消",
} as const;

/** Explicit confirmation for a staged listing-source file (summary only, never raw contents). */
export function ListingSourceConfirmDialog({
  staged,
  onConfirm,
  onCancel,
}: {
  staged: StagedListingSource;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const copy = LISTING_SOURCE_CONFIRM_COPY;
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <SiteDialog
      title={copy.title}
      body={copy.body}
      onCancel={onCancel}
      initialFocusRef={cancelRef}
      testId="listing-source-confirm"
      actions={
        <>
          <button ref={cancelRef} type="button" className="button button-secondary" onClick={onCancel}>
            {copy.cancel}
          </button>
          <button type="button" className="button button-primary" onClick={onConfirm}>
            {copy.confirm}
          </button>
        </>
      }
    >
      <ul>
        <li>{copy.fileName(staged.name)}</li>
        <li>{copy.revision(staged.revision)}</li>
        <li>{copy.entries(staged.entries)}</li>
      </ul>
    </SiteDialog>
  );
}

export const SITES_INDEX_FILENAME = SITES_INDEX_FILE;

/** Same shape and bytes as GET /sites/manifest (server repository.ts siteRegistry "manifest"). */
export type SitesIndexManifest = {
  schemaVersion: 1;
  sites: SitesIndexEntry[];
};

/**
 * OQ-1=B / Q4=A, mirroring the server: listed, automatically maintained,
 * unblocked, non-archived sites with at least one saved release, each carrying
 * its highest release; ordered slug ASC then siteId ASC by code unit.
 */
export function buildSitesIndexManifest(state: StudioState, now: string): SitesIndexManifest {
  const reconciled = reconcileLocalSites(state, now);
  const sites = selectManifestEntries(
    buildSiteDirectoryRows(state, now)
      .filter((row) => row.lifecycle !== "archived")
      .map((row) => ({
        siteId: row.id,
        slug: row.slug,
        name: row.name,
        listing: row.listing,
        blockers: row.blockers,
        releases: releasesForSite(reconciled, row.id),
      })),
  );
  const ascii = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  sites.sort((a, b) => ascii(a.slug, b.slug) || ascii(a.siteId, b.siteId));
  return { schemaVersion: 1, sites };
}

/** Exact GET /sites/manifest bytes: compact JSON, fixed key order, one trailing LF. */
export function serializeSitesIndex(manifest: SitesIndexManifest): string {
  return serializeSitesIndexEntries(manifest.sites);
}

export type SiteOverviewTotals = {
  total: number;
  active: number;
  draft: number;
  archived: number;
  listed: number;
  readiness: Array<{ siteId: string; name: string; open: number }>;
  linked: Array<{ taskId: string; title: string; siteId: string }>;
};

function readinessSiteOf(task: Task): string | undefined {
  return task.dedupeKey ? readinessTaskSiteId(task.dedupeKey) : undefined;
}

/** `站点概览`: lifecycle / listing totals, per-site readiness and linkedSiteId jumps. */
export function siteOverviewTotals(state: StudioState, now: string): SiteOverviewTotals {
  const rows = buildSiteDirectoryRows(state, now);
  const known = new Set(rows.map((row) => row.id));
  const open = state.tasks.filter((task) => task.state !== "done");
  const count = (lifecycle: SiteLifecycleStatus) =>
    rows.filter((row) => row.lifecycle === lifecycle).length;
  return {
    total: rows.length,
    active: count("active"),
    draft: count("draft"),
    archived: count("archived"),
    listed: rows.filter((row) => row.listing.state === "listed").length,
    readiness: rows
      .filter((row) => row.lifecycle !== "archived")
      .map((row) => ({
        siteId: row.id,
        name: row.name,
        open: open.filter((task) => readinessSiteOf(task) === row.id).length,
      })),
    linked: open.flatMap((task) =>
      task.linkedSiteId && known.has(task.linkedSiteId)
        ? [{ taskId: task.id, title: task.title, siteId: task.linkedSiteId }]
        : [],
    ),
  };
}