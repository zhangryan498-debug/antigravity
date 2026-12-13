// M2-S7 (a1-converged.md L153): 单站选品 surface (OQ-8=B). Ordered
// draft.productIds with publicationState / featured flags, keyboard reorder
// and verbatim copy from m2-ui-copy-spec.md §1.5 / §3.3 @ 2ec53e58.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { BusyLabel, SkeletonRegion } from "./AsyncFeedback";
import { EmptyState } from "./EmptyState";
import { Icon } from "./Icon";
import {
  SITE_BADGES,
  SiteStatusChip,
  normalizeSiteSearch,
  useStageHint,
  type SiteBadgeKey,
} from "./SiteDirectoryPanel";
import type { SiteProductFlag } from "./domain/model";

export type AssortmentItem = {
  productId: string;
  name: string;
  /** Master catalog status === "ready". */
  ready: boolean;
  flag: SiteProductFlag;
};

export type PublicationState = SiteProductFlag["publicationState"];

export const ASSORTMENT_COPY = {
  heading: "单站选品",
  add: "添加已就绪商品",
  saveIdle: "保存选品",
  saveActive: "保存选品中…",
  stageHint: "正在校验商品就绪状态并更新站点选品，请稍候。",
  emptyTitle: "当前站点暂无选品",
  emptyDescription: "从主目录加入已就绪商品后，即可编排展示顺序并用于站点发布。",
  noMatchTitle: "未找到匹配的选品",
  noMatchDescription: "当前筛选条件下暂无已关联商品，请调整状态筛选或关键词。",
  resetFilters: "重置选品筛选",
  deniedTitle: "无法访问所选站点",
  deniedDescription: "当前账号无法查看或操作该站点，无法读取单站选品列表。",
  deniedNextStep: "返回站点目录",
  readOnlyTitle: "单站选品当前为只读",
  readOnlyDescription: "当前账号缺少站点编辑权限，可查看选品顺序但无法增删商品。",
  readOnlyNextStep: "联系管理员授权",
  retryTitle: "选品保存未能完成",
  retryDescription: "保存单站选品时发生连接中断，已调整的商品顺序已保留在本地。",
  retryCta: "重新保存",
  demotedCaption: "暂不参与当前站点发布",
  hints: {
    assigned: "按既有单站选品规则纳入当前站点，满足已就绪条件时计入有效选品。",
    published: "仅作运营展示标记，商品已就绪时才计入有效选品，不会将站点发布到线上。",
    excluded: "明确移出当前站点有效选品，不参与预览、发布快照与清单收录统计。",
    featured: "仅对有效已就绪选品做重点强调标记，不改变原有排序，也不能覆盖已排除状态。",
    demoted:
      "商品降为非已就绪后仍保留在草稿与原有选品标记中，但会从预览、就绪巡检、新发布快照与站点清单导出中屏蔽。",
    pruned:
      "主目录商品被移除后，单站选品及选品标记将同步清除并重算收录状态；已保存的发布快照内容保持不变。",
  },
  // Control labels below are not in the S1 spec (copy gap, see Slice 1 report).
  searchLabel: "搜索选品",
  stateFilterLabel: "选品状态",
  allOption: "全部",
  flagLabel: "选品标记",
  moveUp: "上移",
  moveDown: "下移",
} as const;

/** Effective = master-ready and not excluded (counts toward OQ-3=B1). */
export function isEffectiveAssortmentItem(item: AssortmentItem): boolean {
  return item.ready && item.flag.publicationState !== "excluded";
}

/** Chips per row: publication flag; 主推 only on effective items; demotion cue. */
export function assortmentBadgeKeys(item: AssortmentItem): SiteBadgeKey[] {
  const keys: SiteBadgeKey[] = [`flag:${item.flag.publicationState}`];
  if (!item.ready) keys.push("flag:demoted");
  else if (item.flag.featured && item.flag.publicationState !== "excluded") {
    keys.push("flag:featured");
  }
  return keys;
}

/** Moves one id by ±1, clamped; returns a new array (never mutates). */
export function moveProductId(
  ids: readonly string[],
  productId: string,
  delta: -1 | 1,
): string[] {
  const next = [...ids];
  const from = next.indexOf(productId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= next.length) return next;
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export type AssortmentStateFilter = "all" | PublicationState | "featured" | "demoted";

export function filterAssortment(
  items: readonly AssortmentItem[],
  query: string,
  state: AssortmentStateFilter,
): AssortmentItem[] {
  const q = normalizeSiteSearch(query);
  return items.filter((item) => {
    if (state !== "all") {
      const keys = assortmentBadgeKeys(item);
      if (!keys.includes(`flag:${state}`)) return false;
    }
    return !q || normalizeSiteSearch(`${item.name} ${item.productId}`).includes(q);
  });
}

export type AssortmentStatus = "ready" | "loading" | "denied";

export function SiteAssortmentPanel({
  items,
  status,
  readOnly = false,
  dirty = false,
  saving = false,
  saveFailed = false,
  initialQuery = "",
  onReorder,
  onFlagChange,
  onAdd,
  onSave,
  onBackToDirectory,
}: {
  items: readonly AssortmentItem[];
  status: AssortmentStatus;
  readOnly?: boolean;
  dirty?: boolean;
  saving?: boolean;
  saveFailed?: boolean;
  /** Seeds the search box; defaults to empty (used by the S1 no-match test). */
  initialQuery?: string;
  onReorder: (productIds: string[]) => void;
  onFlagChange: (
    productId: string,
    patch: Partial<Pick<SiteProductFlag, "publicationState" | "featured">>,
  ) => void;
  onAdd: () => void;
  onSave: () => void;
  onBackToDirectory?: () => void;
}) {
  const copy = ASSORTMENT_COPY;
  const headingId = useId();
  const searchId = useId();
  const stateId = useId();
  const [query, setQuery] = useState(initialQuery);
  const [stateFilter, setStateFilter] = useState<AssortmentStateFilter>("all");
  const [announcement, setAnnouncement] = useState("");
  const pendingFocus = useRef<{ productId: string; dir: "up" | "down" } | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const stageHint = useStageHint(saving);
  const visible = useMemo(
    () => filterAssortment(items, query, stateFilter),
    [items, query, stateFilter],
  );
  // Reordering a filtered subset is ambiguous, so it needs the full list.
  const filtered = normalizeSiteSearch(query) !== "" || stateFilter !== "all";
  const canEdit = !readOnly && status === "ready";
  const ids = items.map((item) => item.productId);

  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    const selector = `[data-product-id="${CSS.escape(target.productId)}"] [data-move="${target.dir}"]`;
    const button = listRef.current?.querySelector<HTMLButtonElement>(selector);
    const fallback = listRef.current?.querySelector<HTMLElement>(
      `[data-product-id="${CSS.escape(target.productId)}"] [data-move]:not([disabled])`,
    );
    (button && !button.disabled ? button : fallback)?.focus();
  }, [items]);

  const move = (item: AssortmentItem, delta: -1 | 1) => {
    const next = moveProductId(ids, item.productId, delta);
    if (next.join("\u0000") === ids.join("\u0000")) return;
    pendingFocus.current = { productId: item.productId, dir: delta < 0 ? "up" : "down" };
    setAnnouncement(`${item.name} ${next.indexOf(item.productId) + 1}/${next.length}`);
    onReorder(next);
  };

  const onRowKeyDown = (event: KeyboardEvent<HTMLElement>, item: AssortmentItem) => {
    if (!canEdit || filtered || !event.altKey) return;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      move(item, event.key === "ArrowUp" ? -1 : 1);
    }
  };

  if (status === "denied") {
    return (
      <section className="site-assortment" aria-labelledby={headingId} data-testid="site-assortment">
        <h2 id={headingId}>{copy.heading}</h2>
        <EmptyState
          icon="package"
          title={copy.deniedTitle}
          description={copy.deniedDescription}
          action={
            onBackToDirectory ? (
              <button type="button" className="button button-secondary" onClick={onBackToDirectory}>
                {copy.deniedNextStep}
              </button>
            ) : undefined
          }
          testId="site-assortment-denied"
        />
      </section>
    );
  }

  let body;
  if (status === "loading") {
    body = <SkeletonRegion lines={4} className="site-assortment-skeleton" />;
  } else if (items.length === 0) {
    body = (
      <EmptyState
        icon="package"
        title={copy.emptyTitle}
        description={copy.emptyDescription}
        action={
          canEdit ? (
            <button type="button" className="button button-primary" onClick={onAdd}>
              {copy.add}
            </button>
          ) : undefined
        }
        testId="site-assortment-empty"
      />
    );
  } else if (visible.length === 0) {
    body = (
      <EmptyState
        compact
        icon="package"
        title={copy.noMatchTitle}
        description={copy.noMatchDescription}
        action={
          <button
            type="button"
            className="button button-secondary"
            onClick={() => {
              setQuery("");
              setStateFilter("all");
            }}
          >
            {copy.resetFilters}
          </button>
        }
        testId="site-assortment-no-match"
      />
    );
  } else {
    body = (
      <ol ref={listRef} className="assortment-list" aria-labelledby={headingId}>
        {visible.map((item) => {
          const index = ids.indexOf(item.productId);
          const excluded = item.flag.publicationState === "excluded";
          const selectId = `${headingId}-flag-${index}`;
          return (
            <li
              key={item.productId}
              className={`assortment-row${isEffectiveAssortmentItem(item) ? "" : " assortment-row-muted"}`}
              data-product-id={item.productId}
              onKeyDown={(event) => onRowKeyDown(event, item)}
            >
              <span className="assortment-index" aria-hidden="true">
                {index + 1}
              </span>
              <div className="assortment-main">
                <strong>{item.name}</strong>
                <div className="site-row-chips">
                  {assortmentBadgeKeys(item).map((key) => (
                    <SiteStatusChip key={key} badgeKey={key} />
                  ))}
                </div>
                {!item.ready && (
                  <p className="field-hint">
                    {copy.demotedCaption}
                    <span className="m2-sr-only">{copy.hints.demoted}</span>
                  </p>
                )}
              </div>
              <div className="assortment-controls">
                <label className="m2-field m2-field-inline" htmlFor={selectId}>
                  <span className="m2-sr-only">{`${item.name} ${copy.flagLabel}`}</span>
                  <select
                    id={selectId}
                    value={item.flag.publicationState}
                    disabled={!canEdit}
                    aria-describedby={`${selectId}-hint`}
                    onChange={(e) =>
                      onFlagChange(item.productId, {
                        publicationState: e.target.value as PublicationState,
                      })
                    }
                  >
                    <option value="assigned">{SITE_BADGES["flag:assigned"].label}</option>
                    <option value="published">{SITE_BADGES["flag:published"].label}</option>
                    <option value="excluded">{SITE_BADGES["flag:excluded"].label}</option>
                  </select>
                  <span id={`${selectId}-hint`} className="m2-sr-only">
                    {copy.hints[item.flag.publicationState]}
                  </span>
                </label>
                <label className="m2-check">
                  <input
                    type="checkbox"
                    checked={item.flag.featured && !excluded}
                    disabled={!canEdit || excluded}
                    aria-describedby={`${selectId}-featured-hint`}
                    onChange={(e) => onFlagChange(item.productId, { featured: e.target.checked })}
                  />
                  <span>{SITE_BADGES["flag:featured"].label}</span>
                  <span id={`${selectId}-featured-hint`} className="m2-sr-only">
                    {copy.hints.featured}
                  </span>
                </label>
                <button
                  type="button"
                  className="button button-secondary m2-icon-button"
                  data-move="up"
                  aria-label={`${copy.moveUp} ${item.name}`}
                  aria-keyshortcuts="Alt+ArrowUp"
                  disabled={!canEdit || filtered || index === 0}
                  onClick={() => move(item, -1)}
                >
                  <Icon name="arrow-up-right" size={16} />
                </button>
                <button
                  type="button"
                  className="button button-secondary m2-icon-button m2-icon-down"
                  data-move="down"
                  aria-label={`${copy.moveDown} ${item.name}`}
                  aria-keyshortcuts="Alt+ArrowDown"
                  disabled={!canEdit || filtered || index === ids.length - 1}
                  onClick={() => move(item, 1)}
                >
                  <Icon name="arrow-up-right" size={16} />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <section className="site-assortment" aria-labelledby={headingId} data-testid="site-assortment">
      <header className="site-directory-head">
        <h2 id={headingId}>{copy.heading}</h2>
        {canEdit && (
          <div className="site-directory-actions">
            <button type="button" className="button button-secondary" onClick={onAdd}>
              <Icon name="plus" size={16} />
              {copy.add}
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={onSave}
              disabled={!dirty || saving}
              aria-busy={saving || undefined}
            >
              <BusyLabel busy={saving} idle={copy.saveIdle} active={copy.saveActive} />
            </button>
          </div>
        )}
      </header>
      {stageHint && (
        <p className="field-hint" role="status">
          {copy.stageHint}
        </p>
      )}
      {readOnly && (
        <div className="m2-notice" role="note" data-testid="site-assortment-read-only">
          <SiteStatusChip badgeKey="tag:readOnly" />
          <div>
            <strong>{copy.readOnlyTitle}</strong>
            <p>{copy.readOnlyDescription}</p>
            <p className="field-hint">{copy.readOnlyNextStep}</p>
          </div>
        </div>
      )}
      {saveFailed && (
        <div className="m2-retry" role="alert" data-testid="site-assortment-retry">
          <strong>{copy.retryTitle}</strong>
          <p>{copy.retryDescription}</p>
          <button type="button" className="button button-secondary" onClick={onSave} disabled={saving}>
            {copy.retryCta}
          </button>
        </div>
      )}
      {status === "ready" && items.length > 0 && (
        <div className="site-directory-filters" role="search">
          <label className="m2-field" htmlFor={searchId}>
            <span>{copy.searchLabel}</span>
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <label className="m2-field" htmlFor={stateId}>
            <span>{copy.stateFilterLabel}</span>
            <select
              id={stateId}
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value as AssortmentStateFilter)}
            >
              <option value="all">{copy.allOption}</option>
              <option value="assigned">{SITE_BADGES["flag:assigned"].label}</option>
              <option value="published">{SITE_BADGES["flag:published"].label}</option>
              <option value="excluded">{SITE_BADGES["flag:excluded"].label}</option>
              <option value="featured">{SITE_BADGES["flag:featured"].label}</option>
              <option value="demoted">{SITE_BADGES["flag:demoted"].label}</option>
            </select>
          </label>
        </div>
      )}
      {body}
      <p className="m2-sr-only" aria-live="polite">
        {announcement}
      </p>
    </section>
  );
}
