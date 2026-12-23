import { HostedPublishingPanel } from "./HostedPublishingPanel";
import { HostedDomainSection } from "./HostedDomainSection";
import { siteRequestFence } from "./domain/cloudRequestGuard";
import { formatHostedError } from "./p14ErrorCopy";
import { isSameCloudSession } from "./domain/cloudApproval";
import { useEffect, useInsertionEffect, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import * as m2Model from "./domain/model";
import * as m2Store from "./domain/store";
import * as cloudSites from "./domain/cloudClient";
import type { SiteErrorContext } from "./p14ErrorCopy";
import { SiteAssortmentPanel } from "./SiteAssortmentPanel";
import {
  SITE_DIRECTORY_COPY,
  SITE_WORKSPACE_COPY,
  SITES_INDEX_FILENAME,
  ListingSourceConfirmDialog,
  SiteDialog,
  SiteDirectoryPanel,
  SiteStatusChip,
  SiteDirtySwitchDialog,
  useStageHint,
  buildAssortmentItems,
  cloudSiteView,
  rememberCloudSiteView,
  buildSiteDirectoryRows,
  buildSitesIndexManifest,
  createListingSourceImport,
  LISTING_SOURCE_IDLE,
  renameLocalSite,
  siteEditFormName,
  serializeSitesIndex,
  siteCommandErrorCopy,
  siteOverviewTotals,
  siteSwitchDecision,
  addReadyProductsToSite,
  saveSiteEdits,
  siteBuilderInitialSelection,
  siteBuilderSource,
  siteEditDirty,
  unassignedReadyProductIds,
  SITE_DEFAULT_ONLY_NOTE,
  SITE_SWITCH_FROM_DIRECTORY,
  addReadyProductsToSession,
  resolveSiteSwitch,
  type SiteSwitchChoice,
  type SiteSwitchPrompt,
} from "./SiteDirectoryPanel";
import { BusyLabel, SkeletonRegion } from "./AsyncFeedback";
import { EmptyState } from "./EmptyState";
import { Icon } from "./Icon";
import { formatInlineSuggestionError } from "./p14ErrorCopy";
import { ProductThumbCell } from "./ProductThumbCell";
import { createPortal } from "react-dom";
import { bridgeCopy } from "./domain/cliQuota";
import { CliForm } from "./CliQuotaDashboard";
import { GenerationModelField, CustomGenerationField, CustomResultWarnings } from "./GenerationModelField";
import { useGenerationModelSelector, useCustomGeneration } from "./useGenerationModelSelector";
import { canSubmitFor, submitValue } from "./domain/modelSelectorWiring";
import {
  productInputSchema,
  taskInputSchema,
  taskStateLabels,
  templates,
  money,
  dateLabel,
  statusLabels,
  type MediaRef,
  type Release,
  type FaqItem,
  type Product,
  type ProductInput,
  type Run,
  type SiteDraft,
  type StudioState,
  type Task,
  type TaskInput,
  type TaskTransition,
  type View,
  type WorkflowConfig,
} from "./domain/model";
import {
  ImageQuotaError,
  defaultImageStorage,
} from "./domain/imageStorage";
import {
  MAGIC_HEADER_BYTES,
  MAX_IMAGES_PER_PRODUCT,
  applyProductImageLimit,
  getCoverMedia,
  normalizeMediaOrder,
  removeMediaItem,
  setPrimaryMedia,
  validateImageFile,
  validateMediaAltList,
} from "./domain/productImages";
import {
  approvePrecheck,
  archiveProducts,
  bulkApprove,
  deleteProducts,
  isReferenced,
  referenceDescription,
  type ApproveReport,
  type CatalogActionKind,
  type CatalogApplyResult,
  type CatalogItemResult,
} from "./domain/catalogActions";
import {
  checkRestorePreconditions,
  diffReleases,
  diffStateMeta,
  findStaleDraftProducts,
  RELEASES_STORAGE_LIMIT,
  releasesForSite,
  restoreBackupForSite,
  type BlockingProductIssue,
} from "./domain/releaseHistory";
import {
  getLowStockThreshold,
   normalizeDueAt,
  RUNS_DISPLAY_LIMIT,
  RUNS_STORAGE_LIMIT,
  stockRuleDescription,
} from "./domain/store";
import {
  downloadShopifyCsvFile,
  exportShopifyCsv,
  parseShopifyCsv,
} from "./domain/shopifyCsv";
import {
  createSiteReleaseOnServer,
  delistSiteOnServer,
  fetchSiteManifestOnServer,
  fetchSiteDetail,
  generateSuggestion,
  relistSiteOnServer,
  restoreSiteReleaseOnServer,
  type CloudSession,
} from "./domain/cloudClient";
import {
  formatCloudRoleError,
  resolveSiteCapabilities,
  type CloudRoleErrorView,
  type SiteCapabilities,
} from "./domain/memberForm";
import type { CloudApprovalResult } from "./domain/cloudApproval";
import {
  CONTRACT_FIELDS,
  CSV_TEMPLATE,
  autoMap,
  buildErrorReport,
  checkFileLimits,
  decodeCsv,
  parseCsv,
  validateRows,
  type FieldMapping,
  type ValidationResult,
} from "./domain/csvImport";
import { downloadTextFile } from "./domain/backup";
import {
  buildStaticSite,
  downloadZip,
  exportFilename,
  normalizeSiteUrl,
  packageStaticSite,
  resolveExportProducts,
  siteExportFilename,
  STOREFRONT_THEME_TOKENS,
  type StaticSiteResult,
} from "./domain/staticExport";

/**
 * N2 本地图片 objectURL 生命周期钩子（#40 规格 §5.4 / R-16）：
 * 批量读取 IndexedDB blob 创建 blob: URL，卸载或依赖变更时统一 URL.revokeObjectURL。
 */
function useMediaObjectUrls(mediaIds: string[], mediaVersion: number) {
  const key = `${mediaVersion}:${mediaIds.join(",")}`;
  const [state, setState] = useState<{
    urls: Map<string, string>;
    missingIds: Set<string>;
    loaded: boolean;
  }>(() => ({ urls: new Map(), missingIds: new Set(), loaded: false }));

  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    const unique = [...new Set(mediaIds)].filter(Boolean);
    if (!unique.length) {
      setState({ urls: new Map(), missingIds: new Set(), loaded: true });
      return () => {};
    }
    void defaultImageStorage
      .getMany(unique)
      .then((records) => {
        if (cancelled) return;
        const urls = new Map<string, string>();
        const missingIds = new Set<string>();
        for (const id of unique) {
          const rec = records.get(id);
          if (rec?.blob) {
            const url = URL.createObjectURL(rec.blob);
            created.push(url);
            urls.set(id, url);
          } else {
            missingIds.add(id);
          }
        }
        setState({ urls, missingIds, loaded: true });
      })
      .catch(() => {
        if (!cancelled) {
          setState({
            urls: new Map(),
            missingIds: new Set(unique),
            loaded: true,
          });
        }
      });

    return () => {
      cancelled = true;
      for (const url of created) {
        URL.revokeObjectURL(url);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state;
}

/** 尝试读取图片像素尺寸；解码失败时返回 null，不阻断合法文件。 */
function readImageDimensions(
  blob: Blob,
): Promise<{ width: number; height: number } | null> {
  if (typeof window === "undefined" || typeof Image === "undefined") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || 0;
      const height = img.naturalHeight || 0;
      URL.revokeObjectURL(url);
      resolve(width > 0 && height > 0 ? { width, height } : null);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}


/**
 * 门面工坊与总览全屏预览共用的可交互独立站画布（ui-ux-pro-max 视觉令牌同源驱动）：
 * - 支持顶部导航真实点击切换锚点与返回首页
 * - 支持点击任意商品卡片进入画布内「商品详情页（PDP）」视图，支持多图缩略图切换与外部结算按钮预览
 * - 支持信任卖点栏、品牌故事、FAQ 折叠问答与退换货政策同源实时渲染
 */
export function InteractiveStorefrontCanvas({
  draft,
  products,
  mediaVersion = 0,
  mobile = false,
}: {
  draft: SiteDraft;
  products: Product[];
  mediaVersion?: number;
  mobile?: boolean;
}) {
  const [activeProductId, setActiveProductId] = useState<string | null>(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const canvasRef = useRef<HTMLDivElement>(null);

  const allMediaIds = products.flatMap((p) => (p.media ?? []).map((m) => m.id));
  const { urls: previewMediaUrls } = useMediaObjectUrls(
    allMediaIds,
    mediaVersion,
  );

  const activeProduct = activeProductId
    ? products.find((p) => p.id === activeProductId) ?? null
    : null;

  useEffect(() => {
    if (activeProductId && !products.some((p) => p.id === activeProductId)) {
      setActiveProductId(null);
    }
  }, [activeProductId, products]);

  const tokens =
    STOREFRONT_THEME_TOKENS[draft.template] ?? STOREFRONT_THEME_TOKENS.atelier;
  const radiusPx =
    draft.radiusStyle === "sharp"
      ? 0
      : draft.radiusStyle === "pill"
        ? 20
        : 8;
  const heroPad =
    draft.density === "spacious"
      ? "44px 38px"
      : draft.density === "compact"
        ? "24px 20px"
        : "34px 30px";

  const badges = (draft.trustBadges ?? []).filter((b) => b.trim().length > 0);
  const faqItems = (draft.faqItems ?? []).filter(
    (f) => f.q.trim() && f.a.trim(),
  );
  const hasStory = Boolean(draft.brandStory?.trim());
  const hasPolicy = Boolean(draft.shippingPolicy?.trim());
  const extStoreCheck = normalizeSiteUrl(draft.externalStoreUrl ?? "");
  const validExtStoreUrl = extStoreCheck.error ? null : extStoreCheck.url;

  const jumpToSection = (sectionId: string) => {
    setActiveProductId(null);
    window.requestAnimationFrame(() => {
      const root = canvasRef.current;
      const target = root?.querySelector<HTMLElement>(
        `[data-preview-section="${sectionId}"]`,
      );
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  return (
    <div className={`site-canvas-wrap ${mobile ? "mobile-preview" : ""}`}>
      <div
        ref={canvasRef}
        className="site-canvas"
        data-testid="interactive-storefront-canvas"
        style={{
          background: tokens.bg,
          color: tokens.ink,
          borderRadius: Math.max(4, radiusPx),
        }}
      >
        <div
          className="site-preview-nav"
          style={{ borderBottom: `1px solid ${tokens.border}` }}
        >
          <button
            type="button"
            className="site-preview-logo-btn"
            style={{ color: tokens.ink }}
            onClick={() => {
              setActiveProductId(null);
              setActiveImageIdx(0);
            }}
          >
            {draft.brand || "STUDIO"}.
          </button>
          <div className="site-preview-links" role="navigation" aria-label="门面预览导航">
            <button
              type="button"
              className="site-preview-nav-link"
              onClick={() => jumpToSection("collection")}
            >
              COLLECTION
            </button>
            <button
              type="button"
              className="site-preview-nav-link"
              onClick={() => jumpToSection("about")}
            >
              ABOUT
            </button>
            {faqItems.length > 0 && (
              <button
                type="button"
                className="site-preview-nav-link"
                onClick={() => jumpToSection("faq")}
              >
                FAQ
              </button>
            )}
            {hasPolicy && (
              <button
                type="button"
                className="site-preview-nav-link"
                onClick={() => jumpToSection("policies")}
              >
                POLICY
              </button>
            )}
          </div>
        </div>

        {activeProduct ? (
          <div className="site-pdp-view" data-testid="storefront-pdp-view">
            <button
              type="button"
              className="site-pdp-back"
              onClick={() => {
                setActiveProductId(null);
                setActiveImageIdx(0);
              }}
            >
              ← 返回商品列表
            </button>
            <div className="site-pdp-grid">
              <div className="site-pdp-gallery">
                {(() => {
                  const ordered = normalizeMediaOrder(activeProduct.media ?? []);
                  const available = ordered
                    .map((ref) => ({ ref, url: previewMediaUrls.get(ref.id) }))
                    .filter(
                      (x): x is { ref: MediaRef; url: string } => Boolean(x.url),
                    );
                  const current = available[activeImageIdx] ?? available[0];
                  if (current) {
                    return (
                      <>
                        <img
                          className="site-pdp-main-img"
                          src={current.url}
                          alt={current.ref.alt}
                          style={{ borderRadius: radiusPx }}
                        />
                        {available.length > 1 && (
                          <div className="site-pdp-thumbs">
                            {available.map((item, idx) => (
                              <button
                                key={item.ref.id}
                                type="button"
                                className={`site-pdp-thumb-btn ${idx === activeImageIdx ? "active" : ""}`}
                                onClick={() => setActiveImageIdx(idx)}
                                aria-label={`查看商品图 ${idx + 1}`}
                              >
                                <img src={item.url} alt={item.ref.alt} />
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    );
                  }
                  return (
                    <div
                      className={`site-pdp-placeholder palette-${activeProduct.palette}`}
                      style={{ borderRadius: radiusPx }}
                      aria-hidden="true"
                    >
                      <span>{activeProduct.name[0]}</span>
                    </div>
                  );
                })()}
              </div>
              <div className="site-pdp-info">
                <span className="hero-kicker" style={{ color: tokens.muted }}>
                  {activeProduct.category} · SKU {activeProduct.sku}
                </span>
                <h3 className="site-pdp-title" style={{ color: tokens.ink }}>
                  {activeProduct.name}
                </h3>
                <div className="site-pdp-price" style={{ color: tokens.ink }}>
                  <strong>{money(activeProduct.priceCents)}</strong>
                  {activeProduct.compareAtCents &&
                    activeProduct.compareAtCents > activeProduct.priceCents && (
                      <s style={{ color: tokens.muted, marginLeft: 8, fontSize: 14 }}>
                        {money(activeProduct.compareAtCents)}
                      </s>
                    )}
                </div>
                <span className="site-pdp-stock" style={{ color: tokens.muted }}>
                  现货库存：{activeProduct.stock} 件
                </span>
                <p className="site-pdp-desc" style={{ color: tokens.ink }}>
                  {activeProduct.description || "暂无商品详情描述。"}
                </p>
                {(() => {
                  const prodExt = normalizeSiteUrl(activeProduct.externalUrl ?? "");
                  const checkoutUrl =
                    (!prodExt.error && prodExt.url) || validExtStoreUrl;
                  return checkoutUrl ? (
                    <a
                      href={checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="site-pdp-buy-btn"
                      style={{
                        background: tokens.ink,
                        color: "var(--shop-on-ink)",
                        borderRadius: radiusPx,
                      }}
                    >
                      前往外部店铺购买 · {money(activeProduct.priceCents)} ↗
                    </a>
                  ) : (
                    <div
                      className="site-pdp-static-note"
                      style={{
                        borderColor: tokens.border,
                        background: tokens.surface,
                        borderRadius: radiusPx,
                      }}
                    >
                      静态展示门面预览 · 可在右侧检查器或商品编辑中绑定外部结算链接（如 Shopify 产品页）
                    </div>
                  );
                })()}
                {hasPolicy && (
                  <div
                    className="site-pdp-policy"
                    style={{
                      borderColor: tokens.border,
                      background: tokens.surface,
                      borderRadius: radiusPx,
                    }}
                  >
                    <strong>配送与退换说明：</strong>
                    <span>{draft.shippingPolicy}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <>
            <div
              className="site-hero"
              style={{
                background: tokens.heroBg,
                borderRadius: radiusPx,
                padding: heroPad,
                border: `1px solid ${tokens.border}`,
              }}
            >
              <div className="hero-copy">
                <span className="hero-kicker" style={{ color: tokens.muted }}>
                  {draft.kicker}
                </span>
                <h2 style={{ whiteSpace: "pre-line", color: tokens.ink }}>
                  {draft.headline}
                </h2>
                <p style={{ color: tokens.muted }}>{draft.description}</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 14 }}>
                  <button
                    type="button"
                    style={{ color: tokens.ink, borderColor: tokens.ink }}
                    onClick={() => jumpToSection("collection")}
                  >
                    {draft.cta} ↗
                  </button>
                  {validExtStoreUrl && (
                    <a
                      href={validExtStoreUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="site-hero-ext-btn"
                      style={{
                        background: tokens.ink,
                        color: "var(--shop-on-ink)",
                        borderRadius: radiusPx,
                      }}
                    >
                      前往线上店铺 ↗
                    </a>
                  )}
                </div>
              </div>
              <div
                className="hero-art"
                style={{
                  background: tokens.heroArtGradient,
                  borderRadius: radiusPx,
                }}
              >
                <div className="hero-orb orb-one" />
                <div className="hero-orb orb-two" />
                <div
                  className="hero-arch"
                  style={{ background: tokens.archGradient }}
                >
                  <span>{draft.brand[0] || "N"}</span>
                </div>
                <div className="hero-art-caption">
                  THE EVERYDAY EDIT
                  <br />
                  COLLECTION / 01
                </div>
              </div>
            </div>

            {badges.length > 0 && (
              <div
                className="site-trust-strip"
                style={{
                  background: tokens.surface,
                  borderColor: tokens.border,
                  borderRadius: radiusPx,
                }}
              >
                {badges.map((badge, idx) => (
                  <span
                    key={`${badge}-${idx}`}
                    className="site-trust-pill"
                    style={{
                      background: tokens.bg,
                      borderColor: tokens.border,
                      color: tokens.ink,
                    }}
                  >
                    ✦ {badge}
                  </span>
                ))}
              </div>
            )}

            <div
              id="collection"
              data-preview-section="collection"
              className="site-products-heading"
              style={{ color: tokens.ink }}
            >
              <span>Selected objects（点击卡片可体验商品详情页）</span>
              <span style={{ color: tokens.muted }}>{products.length} 件</span>
            </div>
            <div className="site-product-grid">
              {products.map((p) => {
                const cover = getCoverMedia(p.media);
                const coverUrl = cover
                  ? previewMediaUrls.get(cover.id)
                  : undefined;
                return (
                  <div
                    className="site-product-card site-product-card-interactive"
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`查看商品详情：${p.name}`}
                    style={{
                      background: tokens.surface,
                      borderColor: tokens.border,
                      borderRadius: radiusPx,
                    }}
                    onClick={() => {
                      setActiveProductId(p.id);
                      setActiveImageIdx(0);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setActiveProductId(p.id);
                        setActiveImageIdx(0);
                      }
                    }}
                  >
                    {cover && coverUrl ? (
                      <img
                        className="mini-product mini-product-img"
                        src={coverUrl}
                        alt={cover.alt}
                        style={{ borderRadius: Math.max(2, radiusPx - 2) }}
                      />
                    ) : (
                      <>
                        <div
                          className={`mini-product palette-${p.palette}`}
                          style={{ borderRadius: Math.max(2, radiusPx - 2) }}
                          aria-hidden="true"
                        >
                          <span>{p.name[0]}</span>
                        </div>
                        <span className="mini-product-pending">图片待补充</span>
                      </>
                    )}
                    <span style={{ color: tokens.ink, fontWeight: 600 }}>
                      {p.name}
                    </span>
                    <strong style={{ color: tokens.ink }}>
                      {money(p.priceCents)}
                      {p.compareAtCents && p.compareAtCents > p.priceCents && (
                        <s
                          style={{
                            color: tokens.muted,
                            fontWeight: 400,
                            fontSize: 12,
                            marginLeft: 6,
                          }}
                        >
                          {money(p.compareAtCents)}
                        </s>
                      )}
                    </strong>
                  </div>
                );
              })}
              {!products.length && (
                <p className="site-product-empty">
                  还没有选择商品。在左侧勾选已审核商品后，这里会实时显示。
                </p>
              )}
            </div>

            <div
              data-preview-section="about"
              className="site-editorial-block"
              style={{
                background: tokens.surface,
                borderColor: tokens.border,
                borderRadius: radiusPx,
              }}
            >
              <span className="hero-kicker" style={{ color: tokens.accent }}>
                BRAND STORY
              </span>
              <h3 style={{ color: tokens.ink }}>About {draft.brand}</h3>
              <p style={{ color: tokens.muted, whiteSpace: "pre-line" }}>
                {hasStory
                  ? draft.brandStory
                  : draft.description || `${draft.brand} — 围绕真实材质与耐看设计打造的生活选品。`}
              </p>
            </div>

            {faqItems.length > 0 && (
              <div
                data-preview-section="faq"
                className="site-editorial-block"
                style={{
                  background: tokens.surface,
                  borderColor: tokens.border,
                  borderRadius: radiusPx,
                }}
              >
                <span className="hero-kicker" style={{ color: tokens.accent }}>
                  FAQ
                </span>
                <h3 style={{ color: tokens.ink }}>常见问答</h3>
                <div className="site-faq-list">
                  {faqItems.map((item, idx) => (
                    <details
                      key={`${item.q}-${idx}`}
                      className="site-faq-item"
                      style={{
                        background: tokens.bg,
                        borderColor: tokens.border,
                        borderRadius: Math.max(4, radiusPx - 2),
                      }}
                    >
                      <summary style={{ color: tokens.ink }}>{item.q}</summary>
                      <p style={{ color: tokens.muted }}>{item.a}</p>
                    </details>
                  ))}
                </div>
              </div>
            )}

            {hasPolicy && (
              <div
                data-preview-section="policies"
                className="site-editorial-block"
                style={{
                  background: tokens.surface,
                  borderColor: tokens.border,
                  borderRadius: radiusPx,
                }}
              >
                <span className="hero-kicker" style={{ color: tokens.accent }}>
                  SHIPPING &amp; RETURNS
                </span>
                <h3 style={{ color: tokens.ink }}>配送与退换货政策</h3>
                <p style={{ color: tokens.muted, whiteSpace: "pre-line" }}>
                  {draft.shippingPolicy}
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function applyInlineCliDraft(form: HTMLFormElement | null, productId: string,
  target: import("./CliQuotaDashboard").CliItem["target"], text: string) {
  if (target.kind !== "product" || target.productId !== productId) return false;
  const el = form?.elements.namedItem(target.field);
  if (!(el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement)) return false;
  el.value = text;
  return true;
}

export function Catalog({
  state,
  preset,
  mediaVersion = 0,
  cloudSession,
  onMediaChanged,
  onAdd,
  onEdit,
  onApprove,
  onApproveCloud,
  onImportBatch,
  onApply,
  onToast,
}: {
  state: StudioState;
  preset?: { status?: string; query?: string; tick: number } | null;
  mediaVersion?: number;
  cloudSession?: CloudSession | null;
  onMediaChanged?: () => void;
  onAdd: (p: ProductInput) => void;
  onEdit: (id: string, p: ProductInput) => void;
  onApprove: (id: string) => void;
  /** U-01: set only in cloud mode; replaces the local confirm + approve. */
  onApproveCloud?: (id: string) => Promise<CloudApprovalResult>;
  onImportBatch: (
    inputs: ProductInput[],
  ) => { error: string | null; written: number };
  onApply: (kind: CatalogActionKind, ids: string[]) => CatalogApplyResult;
  onToast?: (msg: string) => void;
}) {
  const [query, setQuery] = useState(() => preset?.query ?? "");
  const [status, setStatus] = useState(() => preset?.status ?? "all");
  useEffect(() => {
    if (!preset) return;
    if (preset.status !== undefined) setStatus(preset.status);
    if (preset.query !== undefined) setQuery(preset.query);
  }, [preset]);
  const [editing, setEditing] = useState<string | null>(null);
  // A1r2 F2-S2: inline generation shares the session-scoped selector store;
  // opening or switching the edited product reopens it on the committed choice.
  const inlineModels = useGenerationModelSelector(cloudSession ?? null, {
    reopenKey: editing,
    open: Boolean(cloudSession && editing && editing !== "new"),
  });
  const inlineModelFieldId = useId();
  const inlineCloud = Boolean(cloudSession && editing && editing !== "new");
  const cloudReady = inlineModels.snapshot.mode === "legacy" || inlineModels.snapshot.mode === "a1";
  const customGeneration = useCustomGeneration(
    inlineCloud && cloudReady ? cloudSession ?? null : null, "products", editing,
  );
  const inlineCustom = cloudReady ? customGeneration : null;
  const inlineBlocked = inlineCloud && (inlineCustom?.active
    ? inlineCustom.blocked
    : !canSubmitFor(inlineModels.snapshot, "inline"));
  const [focusUploadOnOpen, setFocusUploadOnOpen] = useState(false);
  const [error, setError] = useState("");
  const [highlightCount, setHighlightCount] = useState(0);

  // O7（#26 规格 §3/§4/§5）：选择集、确认层、批量报告、错误条与结果反馈。
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<{
    kind: CatalogActionKind;
    ids: string[];
  } | null>(null);
  const [approveReport, setApproveReport] = useState<ApproveReport | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState("");
  const [retryIds, setRetryIds] = useState<string[]>([]);
  const [retryKind, setRetryKind] = useState<CatalogActionKind | null>(null);
  // U-01 cloud approval: in-flight product and the last failure message.
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [cloudApproveError, setCloudApproveError] = useState("");
  const runCloudApprove = async (id: string) => {
    if (!onApproveCloud || approvingId) return;
    setApprovingId(id);
    setCloudApproveError("");
    try {
      const res = await onApproveCloud(id);
      if (res.kind === "error") setCloudApproveError(res.message);
    } finally {
      setApprovingId(null);
    }
  };

  // N2 商品图片表单草稿状态（打开弹层时初始化，取消/关闭时丢弃）
  const [mediaDraft, setMediaDraft] = useState<MediaRef[]>([]);
  const [mediaUndo, setMediaUndo] = useState<MediaRef[] | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [uploadNotice, setUploadNotice] = useState("");
  const [uploadErrors, setUploadErrors] = useState<
    Array<{ fileName: string; message: string }>
  >([]);
  const [quotaError, setQuotaError] = useState<{
    message: string;
    files: File[];
  } | null>(null);
  const [altError, setAltError] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const [liveStatus, setLiveStatus] = useState("");
  const [localMediaTick, setLocalMediaTick] = useState(0);
  const [inlineAiBusy, setInlineAiBusy] = useState<"" | "description" | "seoTitle">("");
  // WS1 P1-4: synchronous lock so back-to-back clicks fire at most 1 request.
  const inlineAiBusyRef = useRef<"" | "description" | "seoTitle">("");
  const [inlineAiPreview, setInlineAiPreview] = useState<{
    field: "description" | "seoTitle";
    content: string;
    sourceLabel: string;
  } | null>(null);
  const editFormRef = useRef<HTMLFormElement>(null);
  // WS1 P1-10：记录打开商品编辑的控件，关闭时在 React 卸载阶段直接把焦点还给它。
  const editorOpenerRef = useRef<HTMLElement | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const uploadTriggerRef = useRef<HTMLLabelElement>(null);
  const imageSectionRef = useRef<HTMLDivElement>(null);
  const altInputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const cancelUploadRef = useRef(false);

  const newIds = new Set(
    state.products.slice(0, highlightCount).map((p) => p.id),
  );
  // O7（D3/R15）：归档商品默认列表隐藏，本期不提供查看/恢复入口；「全部」仅活跃商品。
  const list = state.products.filter(
    (p) =>
      p.status !== "archived" &&
      (status === "all" || p.status === status) &&
      `${p.name} ${p.sku}`.toLowerCase().includes(query.toLowerCase()),
  );
  const product = state.products.find((p) => p.id === editing);
  const inlineCli = inlineModels.snapshot.mode === "cli" && inlineCloud && product && product.status !== "archived";

  // O7（R5/D4）：全选仅当前筛选可见行；切换筛选清空选择并提示。
  const visibleIds = list.map((p) => p.id);
  const selectedVisible = visibleIds.filter((id) => selected.has(id));
  const allSelected = list.length > 0 && selectedVisible.length === list.length;
  const someSelected = selectedVisible.length > 0 && !allSelected;
  const selectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAllRef.current)
      selectAllRef.current.indeterminate = someSelected;
  }, [someSelected]);
  useEffect(() => {
    setSelected(new Set());
    setApproveReport(null);
    setActionNotice("");
    setActionError(null);
    setRetryIds([]);
    setRetryKind(null);
  }, [status, query]);

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleSelectAll = () => {
    setSelected((prev) => {
      if (visibleIds.every((id) => prev.has(id))) {
        const next = new Set(prev);
        visibleIds.forEach((id) => next.delete(id));
        return next;
      }
      const next = new Set(prev);
      visibleIds.forEach((id) => next.add(id));
      return next;
    });
  };
  const openConfirm = (kind: CatalogActionKind, ids: string[]) => {
    setActionError(null);
    setConfirm({ kind, ids });
  };
  // 执行一次落盘并展示回执（确认层确认后调用）。
  const runApply = (kind: CatalogActionKind, ids: string[]) => {
    const result = onApply(kind, ids);
    setConfirm(null);
    if (!result.ok) {
      setActionError(result.error ?? "操作失败，请重试");
      setRetryIds(ids);
      setRetryKind(kind);
      setApproveReport(null);
      setActionNotice("");
      return;
    }
    setActionError(null);
    setRetryIds([]);
    setRetryKind(null);
    setSelected(new Set());
    if (kind === "approve") {
      setApproveReport(result.approve ?? null);
      const r = result.approve;
      setActionNotice(
        r
          ? `批量审核完成：成功 ${r.success.length} · 跳过 ${r.skipped.length} · 失败 ${r.failed.length}`
          : "",
      );
    } else if (kind === "archive") {
      setApproveReport(null);
      const n = result.archived?.length ?? 0;
      const draftNote =
        result.removedFromDraft && result.removedFromDraft.length > 0
          ? " 站点草稿已更新，需重新生成。"
          : "";
      setActionNotice(`已归档 ${n} 件商品，退出活跃目录，历史版本不受影响。${draftNote}`);
    } else {
      setApproveReport(null);
      const n = result.deleted?.length ?? 0;
      const blockedNote =
        result.blocked && result.blocked.length > 0
          ? ` ${result.blocked.length} 件被引用，禁止物理删除（可改归档）。`
          : "";
      setActionNotice(`已删除 ${n} 件商品。${blockedNote}`);
    }
  };

  const coverIds = list
    .map((p) => getCoverMedia(p.media)?.id ?? "")
    .filter(Boolean);
  const draftMediaIds = mediaDraft.map((m) => m.id);
  const allVisibleMediaIds = [...new Set([...coverIds, ...draftMediaIds])];
  const { urls: mediaUrls, missingIds, loaded: mediaLoaded } =
    useMediaObjectUrls(allVisibleMediaIds, mediaVersion + localMediaTick);

  const openEditor = (targetId: string, focusUpload = false) => {
    inlineAbortRef.current?.abort();
    inlineAbortRef.current = null;
    inlineAiBusyRef.current = "";
    setInlineAiBusy("");
    const existing = state.products.find((p) => p.id === targetId);
    setError("");
    setMediaDraft(normalizeMediaOrder(existing?.media ?? []));
    setMediaUndo(null);
    setUploadProgress(null);
    setUploadNotice("");
    setUploadErrors([]);
    setQuotaError(null);
    setAltError(null);
    setLiveStatus("");
    cancelUploadRef.current = false;
    setInlineAiPreview(null);
    setFocusUploadOnOpen(focusUpload);
    const opener = document.activeElement;
    editorOpenerRef.current =
      opener instanceof HTMLElement && opener !== document.body && !opener.closest('[role="dialog"]')
        ? opener
        : null;
    setEditing(targetId);
  };

  const inlineAbortRef = useRef<AbortController | null>(null);

  useEffect(() => () => inlineAbortRef.current?.abort(), []);

  const closeEditor = () => {
    inlineAbortRef.current?.abort();
    inlineAbortRef.current = null;
    setInlineAiBusy("");
    cancelUploadRef.current = true;
    setEditing(null);
    setFocusUploadOnOpen(false);
    setUploadProgress(null);
  };

  const editorOpen = Boolean(editing);
  useEffect(() => {
    if (!editorOpen) return;
    const form = editFormRef.current;
    if (form && !form.contains(document.activeElement)) {
      form
        .querySelector<HTMLElement>(
          'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])',
        )
        ?.focus();
    }
    return () => {
      const opener = editorOpenerRef.current;
      editorOpenerRef.current = null;
      const active = document.activeElement;
      // 焦点已被用户移到对话框外的其他控件时不抢回。
      if (active && active !== document.body && active.isConnected && !active.closest('[role="dialog"]')) return;
      const label = opener?.getAttribute("aria-label");
      const target = opener?.isConnected
        ? opener
        : label
          ? document.querySelector<HTMLElement>(`button[aria-label="${CSS.escape(label)}"]`)
          : null;
      target?.focus();
    };
  }, [editorOpen]);

  useEffect(() => {
    if (!editing || !focusUploadOnOpen) return;
    imageSectionRef.current?.scrollIntoView({ block: "nearest" });
    uploadTriggerRef.current?.focus();
    setFocusUploadOnOpen(false);
  }, [editing, focusUploadOnOpen]);

  const processSelectedFiles = async (incomingFiles: File[]) => {
    if (!incomingFiles.length) return;
    setUploadErrors([]);
    setQuotaError(null);
    setUploadNotice("");
    cancelUploadRef.current = false;

    const { accepted, warning } = applyProductImageLimit(
      mediaDraft.length,
      incomingFiles,
      MAX_IMAGES_PER_PRODUCT,
    );
    const errors: Array<{ fileName: string; message: string }> = [];
    if (warning) {
      errors.push({ fileName: "数量上限", message: warning });
    }
    if (!accepted.length) {
      setUploadErrors(errors);
      return;
    }

    let completed = 0;
    let nextOrder = mediaDraft.length;

    for (let i = 0; i < accepted.length; i += 1) {
      if (cancelUploadRef.current) {
        setUploadNotice(`已取消，保留已完成的 ${completed} 张`);
        break;
      }
      const file = accepted[i];
      setUploadProgress({ current: i + 1, total: accepted.length });
      // 让浏览器渲染进度与取消按钮，确保用户可中途取消（R-10 / AC-N2-9）
      await new Promise((resolve) => window.setTimeout(resolve, 25));
      if (cancelUploadRef.current) {
        setUploadNotice(`已取消，保留已完成的 ${completed} 张`);
        break;
      }

      let headerBytes: Uint8Array;
      try {
        const buf = await file.slice(0, MAGIC_HEADER_BYTES).arrayBuffer();
        headerBytes = new Uint8Array(buf);
      } catch {
        errors.push({
          fileName: file.name,
          message: "这个文件读不出来，可能已损坏。换一个文件试试。",
        });
        continue;
      }

      const validation = validateImageFile(file, headerBytes);
      if (!validation.ok) {
        errors.push({ fileName: file.name, message: validation.message });
        continue;
      }

      const dims = await readImageDimensions(file);
      if (cancelUploadRef.current) {
        setUploadNotice(`已取消，保留已完成的 ${completed} 张`);
        break;
      }

      const id =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `img-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      // 关键实现顺序（§4.2）：先写 IndexedDB blob，成功后才向表单状态追加引用
      try {
        await defaultImageStorage.put({
          id,
          blob: file,
          mime: validation.mime,
          bytes: file.size,
          width: dims?.width ?? 0,
          height: dims?.height ?? 0,
          createdAt: Date.now(),
        });
      } catch (err) {
        if (err instanceof ImageQuotaError) {
          setQuotaError({
            message: err.message,
            files: accepted.slice(i),
          });
          break;
        }
        errors.push({
          fileName: file.name,
          message: "保存图片到本地存储失败，请重试。",
        });
        continue;
      }

      const newRef: MediaRef = {
        id,
        alt: "",
        order: nextOrder,
        mime: validation.mime,
        bytes: file.size,
        ...(dims ? { width: dims.width, height: dims.height } : {}),
      };
      nextOrder += 1;
      completed += 1;
      setMediaDraft((prev) => normalizeMediaOrder([...prev, newRef]));
      setLocalMediaTick((t) => t + 1);
      onMediaChanged?.();
    }

    setUploadProgress(null);
    if (errors.length > 0) {
      setUploadErrors(errors);
    }
  };

  const handleRemoveMedia = (id: string) => {
    setMediaUndo(mediaDraft);
    setMediaDraft((prev) => removeMediaItem(prev, id));
    if (altError?.id === id) setAltError(null);
    setLiveStatus("已移除 1 张图片");
  };

  const handleUndoRemove = () => {
    if (!mediaUndo) return;
    setMediaDraft(mediaUndo);
    setMediaUndo(null);
    setLiveStatus("已恢复移除的图片");
  };

  return (
    <>
      <div className="page-header">
        <div>
          <div className="eyebrow">商品目录 · 唯一事实源</div>
          <h1>商品</h1>
          <p>维护商品事实，审核内容，再准备发布。</p>
        </div>
        <div className="page-header-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => {
              const { csv, exportedCount } = exportShopifyCsv(state);
              downloadShopifyCsvFile("businesshub-shopify-catalog.csv", csv);
              onToast?.(`已导出 ${exportedCount} 件活跃商品为 Shopify 官方标准 CSV`);
            }}
          >
            导出 Shopify CSV
          </button>
          <button
            className="button button-primary"
            onClick={() => openEditor("new", false)}
          >
            <Icon name="plus" size={16} />
            新增商品
          </button>
        </div>
      </div>
      <ImportPanel
        state={state}
        onImportBatch={onImportBatch}
        onImported={(written) => setHighlightCount(written)}
        onToast={onToast}
      />
      <section className="card product-card">
        <div className="product-toolbar">
          <div className="toolbar-tabs">
            {[
              ["all", "全部"],
              ["draft", "草稿"],
              ["review", "待审核"],
              ["ready", "已审核"],
            ].map(([id, label]) => (
              <button
                key={id}
                className={status === id ? "active" : ""}
                onClick={() => setStatus(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            aria-label="搜索商品"
            placeholder="搜索商品 / SKU"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {list.length > 0 && (
          <div className="catalog-bulk-bar" data-testid="catalog-bulk-bar">
            <span className="bulk-count" role="status" aria-live="polite">
              已选 {selectedVisible.length} 件
            </span>
            <button
              type="button"
              className="button button-secondary bulk-btn"
              disabled={selectedVisible.length === 0}
              title={selectedVisible.length === 0 ? "请先选择商品" : undefined}
              onClick={() => openConfirm("approve", selectedVisible)}
            >
              批量审核
            </button>
            <button
              type="button"
              className="button button-secondary bulk-btn"
              disabled={selectedVisible.length === 0}
              title={selectedVisible.length === 0 ? "请先选择商品" : undefined}
              onClick={() => openConfirm("archive", selectedVisible)}
            >
              批量归档
            </button>
            <button
              type="button"
              className="button button-danger bulk-btn"
              disabled={selectedVisible.length === 0}
              title={selectedVisible.length === 0 ? "请先选择商品" : undefined}
              onClick={() => openConfirm("delete", selectedVisible)}
            >
              批量删除
            </button>
            {selectedVisible.length === 0 && (
              <span className="bulk-hint">请先选择商品</span>
            )}
          </div>
        )}
        {actionError && (
          <div
            className="catalog-error-bar"
            role="alert"
            data-testid="catalog-error-bar"
          >
            <span>{actionError}</span>
            {retryKind && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => runApply(retryKind, retryIds)}
              >
                重试
              </button>
            )}
          </div>
        )}
        {cloudApproveError && (
          <div
            className="catalog-error-bar"
            role="alert"
            data-testid="cloud-approve-error"
          >
            <span>{cloudApproveError}</span>
            <button
              type="button"
              className="button button-secondary"
              aria-label="关闭审核错误提示"
              onClick={() => setCloudApproveError("")}
            >
              知道了
            </button>
          </div>
        )}
        {actionNotice && !actionError && (
          <div
            className="catalog-notice"
            role="status"
            aria-live="polite"
            data-testid="catalog-notice"
          >
            {actionNotice}
          </div>
        )}
        {approveReport && (
          <div
            className="catalog-report"
            role="status"
            aria-live="polite"
            data-testid="catalog-report"
          >
            <strong>
              批量审核结果：成功 {approveReport.success.length} · 跳过{" "}
              {approveReport.skipped.length} · 失败 {approveReport.failed.length}
            </strong>
            {approveReport.skipped.length > 0 && (
              <ul className="report-list">
                {approveReport.skipped.map((item) => (
                  <li key={`skip-${item.id}`}>
                    跳过 {item.name}（{item.sku}）：{item.reason}
                  </li>
                ))}
              </ul>
            )}
            {approveReport.failed.length > 0 && (
              <>
                <ul className="report-list report-failed">
                  {approveReport.failed.map((item) => (
                    <li key={`fail-${item.id}`}>
                      失败 {item.name}：{item.reason}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() =>
                    runApply(
                      "approve",
                      approveReport.failed.map((f) => f.id),
                    )
                  }
                >
                  只重试失败项
                </button>
              </>
            )}
          </div>
        )}
        <div className="table-wrap">
          <table className="product-table">
            <thead>
              <tr>
                <th scope="col" className="col-select">
                  <label className="row-select-wrap">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      className="row-select"
                      aria-label={`全选本页，已选 ${selectedVisible.length} 件`}
                      checked={allSelected}
                      onChange={toggleSelectAll}
                    />
                  </label>
                </th>
                <th scope="col">商品</th>
                <th scope="col">SKU</th>
                <th scope="col">价格 USD</th>
                <th scope="col">库存</th>
                <th scope="col">状态</th>
                <th scope="col">操作</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const cover = getCoverMedia(p.media);
                const coverUrl = cover ? mediaUrls.get(cover.id) : undefined;
                const isMissing = Boolean(
                  cover && mediaLoaded && missingIds.has(cover.id),
                );
                const precheck = approvePrecheck(p);
                const referenced = isReferenced(state, p.id);
                return (
                  <tr
                    key={p.id}
                    className={newIds.has(p.id) ? "row-new" : undefined}
                  >
                    <td className="col-select">
                      <label className="row-select-wrap">
                        <input
                          type="checkbox"
                          className="row-select"
                          aria-label={`选择 ${p.name}`}
                          checked={selected.has(p.id)}
                          onChange={() => toggleSelect(p.id)}
                        />
                      </label>
                    </td>
                    <td>
                      <ProductThumbCell
                        name={p.name}
                        category={p.category}
                        palette={p.palette}
                        cover={cover}
                        coverUrl={coverUrl}
                        isMissing={isMissing}
                        onAddImage={() => openEditor(p.id, true)}
                        onReupload={() => openEditor(p.id, true)}
                      />
                    </td>
                    <td>{p.sku}</td>
                    <td>{money(p.priceCents)}</td>
                    <td>{p.stock}</td>
                    <td>
                      <span
                        className={`status-chip ${p.status === "ready" ? "status-success" : p.status === "review" ? "status-warning" : "status-neutral"}`}
                      >
                        {statusLabels[p.status]}
                      </span>
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          className="text-button"
                          aria-label={`编辑 ${p.name}`}
                          onClick={() => openEditor(p.id, false)}
                        >
                          编辑
                        </button>
                        {p.status !== "ready" &&
                          (precheck.ok ? (
                            onApproveCloud ? (
                              <button
                                className="text-button"
                                aria-label={`审核通过 ${p.name}`}
                                aria-busy={approvingId === p.id}
                                disabled={approvingId !== null}
                                onClick={() => void runCloudApprove(p.id)}
                              >
                                {approvingId === p.id ? "审核中…" : "审核通过"}
                              </button>
                            ) : (
                              <button
                                className="text-button"
                                aria-label={`审核通过 ${p.name}`}
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      `确认已核实 ${p.name} 的商品事实、描述与 SEO 信息？这不会发布到公网。`,
                                    )
                                  )
                                    onApprove(p.id);
                                }}
                              >
                                审核通过
                              </button>
                            )
                          ) : (
                            <span className="approve-blocked">
                              <button
                                className="text-button"
                                aria-label={`审核通过 ${p.name}（${precheck.reason}）`}
                                disabled
                                title={precheck.reason}
                              >
                                审核通过
                              </button>
                              <span className="field-hint" role="note">
                                {precheck.reason}
                              </span>
                              <button
                                className="thumb-action-link"
                                aria-label={`去补齐 ${p.name} 的内容`}
                                onClick={() => openEditor(p.id, false)}
                              >
                                去补齐
                              </button>
                            </span>
                          ))}
                        <button
                          className="text-button"
                          aria-label={`归档 ${p.name}`}
                          onClick={() => openConfirm("archive", [p.id])}
                        >
                          归档
                        </button>
                        <button
                          className="text-button text-danger"
                          aria-label={`删除 ${p.name}`}
                          onClick={() => openConfirm("delete", [p.id])}
                        >
                          删除
                        </button>
                        {referenced && (
                          <span className="ref-badge" role="note" title={referenceDescription(state, p.id)}>
                            被引用
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!list.length &&
            (state.products.every((p) => p.status === "archived") ? (
              <EmptyState
                testId="catalog-empty"
                icon="package"
                title="还没有商品"
                description="先添加一件商品，才能生成站点。"
                action={
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => openEditor("new", false)}
                  >
                    <Icon name="plus" size={16} />
                    新增商品
                  </button>
                }
              />
            ) : (
              <EmptyState
                testId="catalog-no-match"
                icon="package"
                title="没有匹配商品"
                description={noMatchGuidance(
                  status === "all"
                    ? "全部"
                    : (statusLabels[status as keyof typeof statusLabels] ??
                        status),
                  query,
                )}
                action={
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => {
                      setStatus("all");
                      setQuery("");
                    }}
                  >
                    清除筛选
                  </button>
                }
              />
            ))}
        </div>
        <div className="table-footer">
          显示 {list.length} /{" "}
          {state.products.filter((p) => p.status !== "archived").length} 件活跃商品
        </div>
      </section>
      {confirm && (
        <CatalogConfirmDialog
          state={state}
          kind={confirm.kind}
          ids={confirm.ids}
          onCancel={() => setConfirm(null)}
          onConfirm={() => runApply(confirm.kind, confirm.ids)}
        />
      )}
      {editing && (
        <div className="form-modal">
          <form
            key={editing}
            ref={editFormRef}
            role="dialog"
            aria-modal="true"
            aria-label="商品编辑"
            className="card"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                closeEditor();
              }
            }}
            onSubmit={(e) => {
              e.preventDefault();
              const altCheck = validateMediaAltList(mediaDraft);
              if (!altCheck.ok) {
                setAltError({ id: altCheck.id, message: altCheck.message });
                altInputRefs.current.get(altCheck.id)?.focus();
                return;
              }
              setAltError(null);
              const f = new FormData(e.currentTarget);
              const rawCompare = String(f.get("compareAtPrice") ?? "").trim();
              const compareAtCents =
                rawCompare && Number(rawCompare) > 0
                  ? Math.round(Number(rawCompare) * 100)
                  : undefined;
              const rawExtUrl = String(f.get("externalUrl") ?? "").trim();
              const result = productInputSchema.safeParse({
                name: f.get("name"),
                sku: f.get("sku"),
                category: f.get("category"),
                priceCents: Math.round(Number(f.get("price")) * 100),
                ...(compareAtCents ? { compareAtCents } : {}),
                stock: Number(f.get("stock")),
                description: f.get("description"),
                seoTitle: f.get("seoTitle"),
                ...(rawExtUrl ? { externalUrl: rawExtUrl } : {}),
                media: normalizeMediaOrder(mediaDraft),
              });
              if (!result.success) {
                setError(result.error.issues[0].message);
                return;
              }
              if (
                state.products.some(
                  (p) => p.id !== editing && p.sku === result.data.sku,
                )
              ) {
                setError("SKU 已存在");
                return;
              }
              if (editing === "new") onAdd(result.data);
              else onEdit(editing, result.data);
              onMediaChanged?.();
              closeEditor();
            }}
          >
            <h2>{product ? "编辑商品" : "新增商品"}</h2>
            <div className="form-grid">
              {[
                ["name", "商品名称", product?.name ?? ""],
                ["sku", "SKU", product?.sku ?? ""],
                ["category", "分类", product?.category ?? ""],
                [
                  "price",
                  "价格（USD）",
                  String((product?.priceCents ?? 100) / 100),
                ],
                ["stock", "库存", String(product?.stock ?? 0)],
                ["seoTitle", "SEO 标题", product?.seoTitle ?? ""],
              ].map(([name, label, value]) => (
                <label className="field-label" key={name}>
                  {label}
                  <input
                    autoFocus={!focusUploadOnOpen && name === "name"}
                    name={name}
                    defaultValue={value}
                    required={name !== "seoTitle"}
                    type={
                      name === "price" || name === "stock" ? "number" : "text"
                    }
                    step={name === "price" ? "0.01" : undefined}
                    min={
                      name === "price"
                        ? "0.01"
                        : name === "stock"
                          ? "0"
                          : undefined
                    }
                  />
                </label>
              ))}
            </div>

            <div className="image-section" ref={imageSectionRef}>
              <div className="image-section-head">
                <strong>
                  商品图片（{mediaDraft.length} / {MAX_IMAGES_PER_PRODUCT}）
                </strong>
              </div>
              <div className="upload-drop">
                <label
                  ref={uploadTriggerRef}
                  htmlFor="product-image-input"
                  tabIndex={0}
                  role="button"
                  className="button button-secondary upload-trigger"
                  aria-label="上传商品图片，支持 JPG、PNG、WebP，单张不超过 5 MB"
                  aria-describedby="product-image-hint"
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      imageInputRef.current?.click();
                    }
                  }}
                >
                  选择图片
                </label>
                <input
                  id="product-image-input"
                  ref={imageInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  tabIndex={-1}
                  onChange={(event) => {
                    const files = Array.from(event.target.files ?? []);
                    event.target.value = "";
                    void processSelectedFiles(files);
                  }}
                />
                <p id="product-image-hint" className="image-hint">
                  支持 JPG、PNG、WebP，单张不超过 5 MB（每件商品最多{" "}
                  {MAX_IMAGES_PER_PRODUCT} 张；本地原样保存，未剥离
                  EXIF，图片可能含定位或设备信息等隐私风险）
                </p>
                {mediaDraft.length === 0 && (
                  <p className="upload-empty-copy">
                    还没有图片。顾客在站点里会看到色块，而不是商品照片。
                  </p>
                )}
              </div>

              {uploadProgress && (
                <div className="upload-progress-bar">
                  <p role="status" aria-live="polite">
                    正在读取 {uploadProgress.current} / {uploadProgress.total}{" "}
                    张…
                  </p>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => {
                      cancelUploadRef.current = true;
                    }}
                  >
                    取消上传
                  </button>
                </div>
              )}

              {uploadNotice && (
                <p className="image-hint" role="status" aria-live="polite">
                  {uploadNotice}
                </p>
              )}

              {quotaError && (
                <div className="image-quota-alert" role="alert">
                  <p>{quotaError.message}</p>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => void processSelectedFiles(quotaError.files)}
                  >
                    重试
                  </button>
                </div>
              )}

              {uploadErrors.length > 0 && (
                <ul className="upload-error-list" role="alert">
                  {uploadErrors.map((err, idx) => (
                    <li key={`${err.fileName}-${idx}`}>
                      <strong>{err.fileName}</strong>：{err.message}
                    </li>
                  ))}
                </ul>
              )}

              {mediaDraft.length > 0 && (
                <div className="image-grid" data-testid="product-image-grid">
                  {mediaDraft.map((item, index) => {
                    const url = mediaUrls.get(item.id);
                    const isMissing = mediaLoaded && missingIds.has(item.id);
                    const hasAltError = altError?.id === item.id;
                    return (
                      <div className="image-cell" key={item.id}>
                        {url ? (
                          <img
                            className="image-cell-thumb"
                            src={url}
                            alt={item.alt || `商品图片 ${index + 1}`}
                          />
                        ) : isMissing ? (
                          <div className="image-cell-missing">
                            <span>图片文件缺失</span>
                            <button
                              type="button"
                              className="thumb-action-link"
                              onClick={() => imageInputRef.current?.click()}
                            >
                              重新上传
                            </button>
                          </div>
                        ) : (
                          <div
                            className="image-cell-thumb"
                            aria-hidden="true"
                          />
                        )}
                        <input
                          ref={(el) => {
                            if (el) altInputRefs.current.set(item.id, el);
                            else altInputRefs.current.delete(item.id);
                          }}
                          type="text"
                          className="image-cell-alt"
                          value={item.alt}
                          placeholder="描述这张图，例如：米色帆布托特包正面"
                          aria-label={`第 ${index + 1} 张图片描述（alt）`}
                          aria-invalid={hasAltError}
                          aria-describedby={
                            hasAltError ? `alt-error-${item.id}` : undefined
                          }
                          onChange={(event) => {
                            const val = event.target.value;
                            setMediaDraft((prev) =>
                              prev.map((m) =>
                                m.id === item.id ? { ...m, alt: val } : m,
                              ),
                            );
                            if (altError?.id === item.id && val.trim()) {
                              setAltError(null);
                            }
                          }}
                        />
                        {hasAltError && (
                          <span
                            id={`alt-error-${item.id}`}
                            className="field-error"
                            role="alert"
                          >
                            {altError.message}
                          </span>
                        )}
                        <div className="image-cell-actions">
                          <button
                            type="button"
                            className="button button-secondary"
                            disabled={index === 0}
                            aria-disabled={index === 0}
                            onClick={() => {
                              setMediaDraft((prev) =>
                                setPrimaryMedia(prev, item.id),
                              );
                              setLiveStatus("已设为首图");
                            }}
                          >
                            {index === 0 ? "当前首图" : "设为首图"}
                          </button>
                          <button
                            type="button"
                            className="button button-secondary"
                            aria-label={`删除第 ${index + 1} 张图片`}
                            onClick={() => handleRemoveMedia(item.id)}
                          >
                            删除
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {mediaUndo && (
                <div className="image-undo-bar" role="status" aria-live="polite">
                  <span>已移除 1 张图片</span>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={handleUndoRemove}
                  >
                    撤销
                  </button>
                </div>
              )}
              <p className="sr-only" role="status" aria-live="polite">
                {liveStatus}
              </p>
            </div>

            <div className="form-grid" style={{ marginTop: 8 }}>
              <label className="field-label">
                划线原价（USD · 可选）
                <input
                  name="compareAtPrice"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="留空不展示划线价"
                  defaultValue={
                    product?.compareAtCents
                      ? String(product.compareAtCents / 100)
                      : ""
                  }
                />
              </label>
              <label className="field-label">
                外部购买跳转链接（可选，如 Shopify 商品链接）
                <input
                  name="externalUrl"
                  type="url"
                  placeholder="https://shop.example.com/products/..."
                  defaultValue={product?.externalUrl ?? ""}
                />
              </label>
            </div>

            <div className="inline-ai-bar">
              <span>
                ✨ 就地文案助手（
                {cloudSession
                  ? `已连云端租户 ${cloudSession.tenant.name}`
                  : "本地结构化草稿模板"}
                ）
              </span>
              {inlineCloud && inlineCustom && (
                <CustomGenerationField id={inlineModelFieldId} custom={inlineCustom}
                  busy={Boolean(inlineAiBusy)} showSettings={false} />
              )}
              {inlineCli && cloudSession && product && (
                <CliForm key={product.id} session={cloudSession} controller={inlineModels.controller}
                  snapshot={inlineModels.snapshot} items={(["description", "seoTitle"] as const).map(field => ({
                  label: product.name, target: { kind: "product", productId: product.id, field },
                }))} editor={() => {
                  const form = new FormData(editFormRef.current!);
                  return { name: String(form.get("name") ?? "").trim(), category: String(form.get("category") ?? "").trim() };
                }} apply={(target, text) => applyInlineCliDraft(editFormRef.current, product.id, target, text)} />
              )}
              {!inlineCli && inlineCloud && !inlineCustom?.active ? (
                <GenerationModelField
                  id={inlineModelFieldId}
                  kind="inline"
                  snapshot={inlineModels.snapshot}
                  controller={inlineModels.controller}
                />
              ) : null}
              {!inlineCli && <div className="inline-ai-actions">
                {(["description", "seoTitle"] as const).map((field) => (
                  <button
                    key={field}
                    type="button"
                    className="button button-secondary"
                    disabled={Boolean(inlineAiBusy) || inlineBlocked}
                    aria-describedby={inlineBlocked ? inlineModelFieldId : undefined}
                    aria-busy={inlineAiBusy === field ? "true" : undefined}
                    onClick={async () => {
                      if (inlineAiBusyRef.current) return;
                      inlineAiBusyRef.current = field;
                      const formEl = editFormRef.current;
                      const curName =
                        (
                          formEl?.elements.namedItem("name") as
                            | HTMLInputElement
                            | null
                        )?.value.trim() ||
                        product?.name ||
                        "精选单品";
                      const curCat =
                        (
                          formEl?.elements.namedItem("category") as
                            | HTMLInputElement
                            | null
                        )?.value.trim() ||
                        product?.category ||
                        "日常选品";
                      setError("");
                      inlineAbortRef.current?.abort();
                      const controller = new AbortController();
                      inlineAbortRef.current = controller;
                      setInlineAiBusy(field);
                      try {
                        if (cloudSession && editing && editing !== "new") {
                          const session = cloudSession;
                          const productId = editing;
                          const res = !inlineCustom?.active
                            ? submitValue(
                                await inlineModels.controller.submit(
                                  (model, routeProvider) =>
                                    generateSuggestion(
                                      session,
                                      {
                                        target: { kind: "product", productId, field },
                                        draft: { name: curName, category: curCat },
                                        provider: routeProvider ?? "auto",
                                        ...model,
                                        language: "zh-CN",
                                      },
                                      "",
                                      undefined,
                                      controller.signal,
                                    ),
                                  "inline",
                                ),
                              )
                            : await inlineCustom.submit({
                                target: { kind: "product", productId, field },
                                draft: { name: curName, category: curCat },
                                language: "zh-CN",
                              }, () => inlineAbortRef.current === controller, controller);
                          if (res && !controller.signal.aborted) setInlineAiPreview({
                            field,
                            content: res.suggestion.content,
                            sourceLabel: `云端模型建议 (${res.suggestion.generatedBy})`,
                          });
                        } else {
                          const draftText =
                            field === "seoTitle"
                              ? `${curName} | ${state.site.brand || "Atelier"} ${curCat}`.slice(
                                  0,
                                  70,
                                )
                              : `${curName} 隶属于 ${curCat} 系列，围绕日常耐用场景与克制比例设计，请在核对实物规格与洗护说明后提交审核。`;
                          setInlineAiPreview({
                            field,
                            content: draftText,
                            sourceLabel: "本地确定性草稿模板（不虚构材质认证）",
                          });
                        }
                      } catch (err) {
                        // A cancelled generation (editor closed) is not an error.
                        if (controller.signal.aborted) return;
                        setError(formatInlineSuggestionError(err, field));
                      } finally {
                        // A previous editor's completion must not unlock the new request.
                        if (inlineAbortRef.current === controller) {
                          inlineAiBusyRef.current = "";
                          inlineAbortRef.current = null;
                          setInlineAiBusy("");
                        }
                      }
                    }}
                  >
                    <BusyLabel
                      busy={inlineAiBusy === field}
                      idle={
                        field === "description"
                          ? "生成详情描述建议"
                          : "生成 SEO 标题建议"
                      }
                      active="生成中…"
                    />
                  </button>
                ))}
              </div>}
              {inlineCustom && <CustomResultWarnings warnings={inlineCustom.state?.warnings} />}
              {inlineAiBusy && <SkeletonRegion className="inline-ai-pending" />}
              {!inlineCli && !inlineAiBusy && inlineAiPreview && (
                <div className="inline-ai-preview" role="region" aria-label="AI 候选草稿预览">
                  <div className="inline-ai-preview-meta">
                    <strong>
                      {inlineAiPreview.field === "description"
                        ? "商品描述候选"
                        : "SEO 标题候选"}
                    </strong>
                    <span>{inlineAiPreview.sourceLabel}</span>
                  </div>
                  <p>{inlineAiPreview.content}</p>
                  <div className="suggestion-actions">
                    <button
                      type="button"
                      className="button button-primary"
                      onClick={() => {
                        const formEl = editFormRef.current;
                        if (!formEl) return;
                        const el = formEl.elements.namedItem(
                          inlineAiPreview.field,
                        ) as HTMLInputElement | HTMLTextAreaElement | null;
                        if (el) {
                          el.value = inlineAiPreview.content;
                        }
                        setInlineAiPreview(null);
                      }}
                    >
                      填入当前表单
                    </button>
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => setInlineAiPreview(null)}
                    >
                      忽略
                    </button>
                  </div>
                </div>
              )}
            </div>

            <label className="field-label">
              商品描述
              <textarea
                name="description"
                defaultValue={product?.description ?? ""}
                rows={4}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <p>保存后进入草稿/待审核，不会直接上架。</p>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={closeEditor}
              >
                取消
              </button>
              <button className="button button-primary">保存商品</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

// O7（#26 规格 §4 R9/R10，BL-09）：归档/删除/批量审核确认层。
// 列明动作、目标商品清单、影响范围与可逆性；焦点环闭、Esc 关闭回焦、背景 inert。
function CatalogConfirmDialog({
  state,
  kind,
  ids,
  onCancel,
  onConfirm,
}: {
  state: StudioState;
  kind: CatalogActionKind;
  ids: string[];
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const targets = ids
    .map((id) => state.products.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const approvePreview = kind === "approve" ? bulkApprove(state, ids).report : null;
  const archivePreview = kind === "archive" ? archiveProducts(state, ids) : null;
  const deletePreview = kind === "delete" ? deleteProducts(state, ids) : null;
  const deleteBlocked = deletePreview?.blocked ?? [];
  const deleteDeletable = deletePreview?.deleted ?? [];
  const confirmDisabled = kind === "delete" && deleteDeletable.length === 0;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const shell = document.querySelector<HTMLElement>(".app-shell");
    shell?.setAttribute("inert", "");
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    confirmRef.current?.focus();
    return () => {
      shell?.removeAttribute("inert");
      document.body.style.overflow = prevOverflow;
      previous?.focus();
    };
  }, []);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
      return;
    }
    if (event.key !== "Tab") return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !dialog.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !dialog.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  };

  const title =
    kind === "approve" ? "批量审核" : kind === "archive" ? "归档商品" : "删除商品";
  const confirmLabel =
    kind === "approve" ? "确认审核" : kind === "archive" ? "确认归档" : "确认删除";

  //  portal 到 body：背景 .app-shell 置 inert 时弹层不被禁用（BL-09，与任务浮层一致）。
  return createPortal(
    <div className="form-modal">
      <div
        ref={dialogRef}
        className="card catalog-confirm"
        role="dialog"
        aria-modal="true"
        aria-label={`${title}确认`}
        data-testid="catalog-confirm"
        onKeyDown={onKeyDown}
      >
        <h2>{title}</h2>
        <p className="confirm-summary">
          已选 {targets.length} 件商品：
        </p>
        <ul className="confirm-targets" data-testid="confirm-targets">
          {targets.map((p) => (
            <li key={p.id}>
              {p.name}（{p.sku}）
            </li>
          ))}
        </ul>
        {kind === "approve" && approvePreview && (
          <p className="confirm-impact">
            描述与 SEO 齐全者置为已审核（成功 {approvePreview.success.length}）；
            已审核或缺内容项跳过（{approvePreview.skipped.length}），不改状态。沿用单件审核语义，不发布到公网。
          </p>
        )}
        {kind === "archive" && archivePreview && (
          <p className="confirm-impact">
            归档后退出活跃目录、默认列表隐藏，历史版本不受影响（数据保留）。
            {archivePreview.removedFromDraft.length > 0 &&
              " 其中已入站点草稿的商品将同步移出选择集，站点草稿需重新生成。"}
          </p>
        )}
        {kind === "delete" && (
          <>
            <p className="confirm-impact">
              删除后刷新不可恢复，本次会话内可撤销（无回收站）。
            </p>
            {deleteBlocked.length > 0 && (
              <div className="confirm-blocked" role="alert" data-testid="confirm-blocked">
                <p>以下商品被引用，禁止物理删除：</p>
                <ul>
                  {deleteBlocked.map((b) => (
                    <li key={b.id}>
                      {b.name}（{b.sku}）：{b.reason}
                    </li>
                  ))}
                </ul>
                <p className="confirm-alt">
                  替代动作：先归档（下架）这些商品，或先生成新版本解除引用后再删除。
                </p>
              </div>
            )}
            {deleteDeletable.length > 0 && (
              <p className="confirm-impact">
                将删除 {deleteDeletable.length} 件未引用商品。
              </p>
            )}
          </>
        )}
        <div className="modal-actions">
          <button
            className="button button-secondary"
            onClick={onCancel}
            aria-label="取消操作"
          >
            取消
          </button>
          <button
            ref={confirmRef}
            className={kind === "delete" ? "button button-danger" : "button button-primary"}
            disabled={confirmDisabled}
            onClick={onConfirm}
            aria-label={confirmLabel}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function ImportPanel({
  state,
  onImportBatch,
  onImported,
  onToast,
}: {
  state: StudioState;
  onImportBatch: (
    inputs: ProductInput[],
  ) => { error: string | null; written: number };
  onImported: (written: number) => void;
  onToast?: (msg: string) => void;
}) {
  const shopifyFileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [encoding, setEncoding] = useState<"utf-8" | "gbk">("utf-8");
  const [fileError, setFileError] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [dataRows, setDataRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<FieldMapping | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ValidationResult | null>(null);
  const [writeError, setWriteError] = useState("");
  const [summary, setSummary] = useState<{
    written: number;
    skipped: number;
    missing: number;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const processFile = async (
    nextFile: File,
    nextEncoding: "utf-8" | "gbk",
  ) => {
    setFileError("");
    setResult(null);
    setSummary(null);
    setWriteError("");
    setHeaders([]);
    setDataRows([]);
    setMapping(null);
    if (nextFile.size > 5 * 1024 * 1024) {
      setFileError(
        `文件超出上限（5MB），当前 ${(nextFile.size / 1024 / 1024).toFixed(2)}MB`,
      );
      return;
    }
    let decoded;
    try {
      decoded = decodeCsv(await nextFile.arrayBuffer(), nextEncoding);
    } catch {
      setFileError("无法识别文件编码，请切换 UTF-8/GBK");
      return;
    }
    if (decoded.hasReplacement) {
      setFileError(
        "检测到无法解码的字符（U+FFFD），请切换 UTF-8/GBK 编码后重试",
      );
      return;
    }
    let rows: string[][];
    try {
      rows = parseCsv(decoded.text);
    } catch (error) {
      setFileError(
        error instanceof Error ? error.message : "文件解析失败",
      );
      return;
    }
    if (!rows.length || rows[0].every((header) => !header.trim())) {
      setFileError("文件为空或缺少表头");
      return;
    }
    const nextHeaders = rows[0];
    const nextDataRows = rows.slice(1);
    const limitError = checkFileLimits(nextFile.size, nextDataRows.length);
    if (limitError) {
      setFileError(limitError);
      return;
    }
    if (!nextDataRows.length) {
      setFileError("文件为空或缺少表头（0 数据行）");
      return;
    }
    setHeaders(nextHeaders);
    setDataRows(nextDataRows);
    setMapping(autoMap(nextHeaders));
  };

  const requiredUnmapped = mapping
    ? CONTRACT_FIELDS.filter((field) => field.required && mapping[field.key] < 0)
    : CONTRACT_FIELDS.filter((field) => field.required);
  const usedColumns = new Set(
    mapping ? Object.values(mapping).filter((index) => index >= 0) : [],
  );
  const extraColumns = headers.filter((_, index) => !usedColumns.has(index));

  const runValidation = async () => {
    if (!mapping || requiredUnmapped.length || busy) return;
    setBusy(true);
    setWriteError("");
    setSummary(null);
    await new Promise((resolve) => setTimeout(resolve, 0));
    setResult(
      validateRows(
        dataRows,
        headers.length,
        mapping,
        state.products.map((product) => product.sku),
      ),
    );
    setBusy(false);
  };

  const downloadReport = () => {
    if (!result?.errors.length) return;
    downloadTextFile("csv-import-errors.csv", buildErrorReport(result.errors));
  };

  const confirmWrite = () => {
    if (!result || !result.valid.length || busy) return;
    setBusy(true);
    const outcome = onImportBatch(result.valid.map((row) => row.input));
    setBusy(false);
    if (outcome.error) {
      setWriteError(outcome.error);
      return;
    }
    setWriteError("");
    setSummary({
      written: outcome.written,
      skipped: result.errors.length,
      missing: result.valid.filter((row) => row.missingContent).length,
    });
    onImported(outcome.written);
  };

  const retryFailed = () => {
    if (!result || !mapping || !result.errors.length) return;
    const retryRows = result.errors.map(
      (error) => parseCsv(error.rawLine)[0] ?? [],
    );
    setResult(
      validateRows(
        retryRows,
        headers.length,
        mapping,
        state.products.map((product) => product.sku),
      ),
    );
    setSummary(null);
    setWriteError("");
  };

  const cancel = () => {
    setResult(null);
    setSummary(null);
    setWriteError("");
    setFileError("");
    // BL-05 保留输入：已选文件与映射不销毁，可重试
  };

  const focusErrorRow = (index: number) => {
    document.getElementById(`import-error-row-${index}`)?.focus();
  };

  return (
    <section className="card import-card">
      <div className="import-head">
        <div>
          <h2>CSV 导入与 Shopify 表格互通</h2>
          <p className="field-hint" style={{ margin: "2px 0 0" }}>
            支持标准 7 列模板校验导入，或直接导入 Shopify 官方导出的商品 CSV。
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => shopifyFileRef.current?.click()}
          >
            导入 Shopify 标准 CSV
          </button>
          <input
            ref={shopifyFileRef}
            type="file"
            accept=".csv,text/csv"
            style={{ display: "none" }}
            aria-label="选择 Shopify 标准 CSV 文件"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              const txt = await f.text();
              const parsed = parseShopifyCsv(txt, state.products);
              if (parsed.errors.length > 0 && parsed.inputs.length === 0) {
                onToast?.(parsed.errors[0]);
                return;
              }
              if (parsed.inputs.length === 0) {
                onToast?.(
                  `未新增商品（跳过重复 SKU ${parsed.skippedDuplicateCount} 行）`,
                );
                return;
              }
              const out = onImportBatch(parsed.inputs);
              if (!out.error) {
                onImported(out.written);
                onToast?.(
                  `已从 Shopify CSV 导入 ${out.written} 件草稿商品（跳过重复 ${parsed.skippedDuplicateCount} 件）`,
                );
              } else {
                onToast?.(out.error);
              }
            }}
          />
          <button
            className="button button-secondary"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? "收起" : "展开导入流程"}
          </button>
        </div>
      </div>
      {open && (
        <div className="import-body">
          <div className="import-actions">
            <button
              className="button button-secondary"
              onClick={() =>
                downloadTextFile("businesshub-template.csv", CSV_TEMPLATE)
              }
            >
              下载 CSV 模板
            </button>
            <label className="field-label import-file-label">
              选择 CSV 文件
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                aria-label="选择 CSV 文件"
                onChange={(event) => {
                  const nextFile = event.target.files?.[0];
                  event.target.value = "";
                  if (nextFile) {
                    setFile(nextFile);
                    void processFile(nextFile, encoding);
                  }
                }}
              />
            </label>
            <label className="field-label">
              文件编码
              <select
                aria-label="文件编码"
                value={encoding}
                onChange={(event) => {
                  const nextEncoding = event.target.value as "utf-8" | "gbk";
                  setEncoding(nextEncoding);
                  if (file) void processFile(file, nextEncoding);
                }}
              >
                <option value="utf-8">UTF-8</option>
                <option value="gbk">GBK</option>
              </select>
            </label>
          </div>
          {fileError && (
            <p role="alert" className="import-error">
              {fileError}
            </p>
          )}
          {file && !fileError && (
            <p className="import-meta">
              已选文件：{file.name} · 编码{" "}
              {encoding === "utf-8" ? "UTF-8" : "GBK"} · 数据行{" "}
              {dataRows.length} 行
            </p>
          )}
          {mapping && !fileError && (
            <>
              <table className="import-mapping-table">
                <thead>
                  <tr>
                    <th scope="col">契约字段</th>
                    <th scope="col">文件列</th>
                    <th scope="col">必填</th>
                  </tr>
                </thead>
                <tbody>
                  {CONTRACT_FIELDS.map((field) => (
                    <tr key={field.key}>
                      <td>{field.label}</td>
                      <td>
                        <select
                          aria-label={`映射 ${field.label}`}
                          aria-invalid={
                            field.required && mapping[field.key] < 0
                          }
                          aria-describedby={
                            field.required && mapping[field.key] < 0
                              ? "import-mapping-error"
                              : undefined
                          }
                          value={mapping[field.key]}
                          onChange={(event) => {
                            setMapping({
                              ...mapping,
                              [field.key]: Number(event.target.value),
                            });
                            setResult(null);
                            setSummary(null);
                          }}
                        >
                          <option value={-1}>未映射</option>
                          {headers.map((header, index) => (
                            <option key={index} value={index}>
                              {header || `第 ${index + 1} 列`}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>{field.required ? "是" : "否"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {extraColumns.length > 0 && (
                <p className="import-meta">
                  忽略列（不写入）：{extraColumns.join("、")}
                </p>
              )}
              {requiredUnmapped.length > 0 && (
                <p
                  id="import-mapping-error"
                  role="alert"
                  className="import-error"
                >
                  必填字段未全部映射：
                  {requiredUnmapped.map((field) => field.label).join("、")}
                </p>
              )}
            </>
          )}
          <div className="import-actions">
            <button
              className="button button-primary"
              disabled={
                !mapping || requiredUnmapped.length > 0 || busy || !dataRows.length
              }
              onClick={() => void runValidation()}
            >
              {busy ? "处理中…" : "开始校验"}
            </button>
            {result && result.errors.length > 0 && (
              <button
                className="button button-secondary"
                onClick={downloadReport}
              >
                下载错误报告
              </button>
            )}
            {result && (
              <button className="button button-secondary" onClick={cancel}>
                取消
              </button>
            )}
          </div>
          {result && (
            <p role="status" className="import-meta">
              校验完成：成功 {result.valid.length} 行 · 错误{" "}
              {result.errors.length} 行
            </p>
          )}
          {result && result.errors.length > 0 && (
            <table className="import-error-table">
              <thead>
                <tr>
                  <th scope="col">数据行号</th>
                  <th scope="col">列名</th>
                  <th scope="col">原因</th>
                  <th scope="col">原始行内容</th>
                </tr>
              </thead>
              <tbody>
                {result.errors.map((error, index) => (
                  <tr
                    key={index}
                    id={`import-error-row-${index}`}
                    tabIndex={-1}
                  >
                    <td data-label="数据行号">
                      <button
                        className="text-button import-row-link"
                        onClick={() => focusErrorRow(index)}
                      >
                        第 {error.rowNumber} 行
                      </button>
                    </td>
                    <td data-label="列名">{error.column}</td>
                    <td data-label="原因">{error.reason}</td>
                    <td data-label="原始行内容" className="import-raw-cell">
                      {error.rawLine}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {result && result.valid.length > 0 && !summary && (
            <div className="import-confirm">
              <p>
                将写入 {result.valid.length} 行成功行、跳过{" "}
                {result.errors.length} 行错误行。导入商品为草稿，不会自动审核或上站。
              </p>
              <button
                className="button button-primary"
                disabled={busy}
                onClick={confirmWrite}
              >
                {busy ? "写入中…" : "确认写入"}
              </button>
            </div>
          )}
          {writeError && (
            <div role="alert" className="import-error">
              <p>{writeError}</p>
              <button
                className="button button-secondary"
                onClick={confirmWrite}
              >
                重试写入
              </button>
            </div>
          )}
          {summary && (
            <div role="status" className="import-summary">
              <p>
                导入完成：成功 {summary.written} 行 · 跳过 {summary.skipped} 行
                · 失败 0 行
                {summary.missing > 0
                  ? `；${summary.missing} 行缺描述/SEO，审核前需补齐`
                  : ""}
              </p>
              {summary.skipped > 0 && (
                <div className="import-actions">
                  <button
                    className="button button-secondary"
                    onClick={downloadReport}
                  >
                    下载错误报告
                  </button>
                  <button
                    className="button button-secondary"
                    onClick={retryFailed}
                  >
                    只重试失败行
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** M2-S8 Slice 2c: per-site cloud capabilities (archived from local state); null in local mode. */
/** M2-S8 Round 3 item 3: shown while a granted cloud sibling's own draft is not yet local. */
const BUILDER_SITE_UNRESOLVED_COPY = {
  title: "正在载入所选站点",
  body: "所选站点的草稿尚未同步到本机，载入完成前不能编辑或发布。",
} as const;

export function cloudSiteCaps(
  session: CloudSession | null | undefined,
  state: StudioState,
  siteId: string,
): SiteCapabilities | null {
  if (!session) return null;
  const archived = m2Model.isSiteArchived(state, siteId);
  const detail = {
    site: { id: siteId, name: "", slug: "", lifecycleStatus: archived ? "archived" : "active" },
  } as Parameters<typeof resolveSiteCapabilities>[2];
  return resolveSiteCapabilities(session, siteId, detail);
}

/** 404 SITE_NOT_FOUND (or a view already marked revoked): the site left this account's scope. */
function cloudSiteRevoked(err: unknown, view: CloudRoleErrorView): boolean {
  if (view.siteRevoked) return true;
  return (
    typeof err === "object" && err !== null && (err as { code?: unknown }).code === "SITE_NOT_FOUND"
  );
}

const CLOUD_SITE_DENIED_COPY = {
  title: "无法访问所选站点",
  body: "当前账号无法查看或操作该站点，原工作区内容未变。",
  readOnlyTitle: "当前站点为只读视图",
  readOnlyBody: "当前账号可浏览该站点配置，但无法保存修改或切换收录状态。",
  sourceDeniedTitle: "无权访问收录数据源",
  sourceDeniedBody: "仅具备租户管理权限的管理员可查看或替换商户收录数据源，其余成员无权读取。",
  sourceDeniedAction: "联系管理员授权",
  refresh: "重新加载",
  retry: "重试",
} as const;

/**
 * M2-S8 Round 2 item 1: a cloud site mutation carries the live server revision
 * from GET /sites/:siteId, never a local `siteRevision ?? 0`. A failed lookup
 * rejects into the caller's own error mapping, 401 handling and manual retry.
 */
function withServerSiteRevision<T>(
  session: CloudSession,
  siteId: string,
  call: (revision: number) => Promise<T>,
): Promise<T> {
  return fetchSiteDetail(session, siteId).then((detail) => call(detail.siteRevision));
}

type ServerSiteAnswer = cloudSites.SiteWriteResponse;

/** M2-S8b Slice 1c fix B: the in-memory server view of a site is scoped to one session identity. */
export function cloudSiteViewKey(session: CloudSession): string {
  return [session.tenant?.id ?? "", session.user?.id ?? "", session.token].join("|");
}

/**
 * M2-S8b Slice 1c fix A: the server sends flat listingState / listingReason; a nested
 * listing object is read only when the flat fields are absent.
 */
export function serverListingFields(
  record: Record<string, unknown>,
  prior: m2Model.SiteLocalMetadata["listing"] | undefined,
  now: string,
): unknown {
  if (record.listingState === undefined && record.listing !== undefined) return record.listing;
  const state = record.listingState;
  if (state !== "listed" && state !== "unlisted" && state !== "delisted") return undefined;
  const reason = typeof record.listingReason === "string" ? record.listingReason : null;
  return {
    state,
    source: state === "delisted" ? (reason === "MANUAL_HOLD" ? "manual" : "auto") : null,
    automatic: state === "listed",
    reason,
    listedAt: state === "listed" ? (prior?.listedAt ?? now) : null,
  };
}

/** M2-S8b Slice 1c fix D: PATCH the name, plus the slug only when it is non-empty and changed. */
export function editPatchBody(
  state: StudioState,
  siteId: string,
  name: string,
  slug: string,
): { name: string; slug?: string } {
  const current = m2Model.listSites(state).find((site) => site.id === siteId)?.slug;
  return slug && slug !== current ? { name, slug } : { name };
}

/** M2-S8b Slice 1c: cloud Builder save / saveOrder PATCH the draft at the live server revision. */
export function patchCloudSiteDraft(
  session: CloudSession,
  siteId: string,
  draft: SiteDraft,
): Promise<ServerSiteAnswer> {
  return withServerSiteRevision(session, siteId, (expectedRevision) =>
    cloudSites.patchSiteOnServer(session, siteId, {
      draft: cloudSites.toServerSiteDraft(draft),
      expectedRevision,
    }),
  );
}

/** M2-S8b Slice 1c fix C: keeps site-default and the siblings the server listed. */
export function pruneCloudSiblings(state: StudioState, ids: readonly string[]): StudioState {
  const keep = (id: string) => id === m2Model.DEFAULT_SITE_ID || ids.includes(id);
  const sites = (state.sites ?? []).filter((entry) => keep(entry.id));
  const siteMetadata = (state.siteMetadata ?? []).filter((meta) => keep(meta.siteId));
  if (
    sites.length === (state.sites ?? []).length &&
    siteMetadata.length === (state.siteMetadata ?? []).length
  )
    return state;
  return { ...state, sites, siteMetadata };
}

type CloudSiteViewInput = Parameters<typeof rememberCloudSiteView>[2];
/** Role 1 r3 Item 2: one site view a hydration staged until its caller accepts the answer. */
export type StagedCloudSiteView = { siteId: string; view: CloudSiteViewInput };
/** Role 1 r3 Item 2: hydrateCloudSites writes nothing to cloudSiteViews before publishViews. */
export type CloudSiteHydration = { state: StudioState; publishViews: () => void };

/**
 * Role 1 r4 Item 2: one ticket counter shared by App and SiteWorkspace, which hydrate the same
 * studio state and cloudSiteViews map; only the newest hydration from either caller may publish.
 */
export type CloudHydrationGate = { issue(): number; isLatest(ticket: number): boolean };
export function createCloudHydrationGate(): CloudHydrationGate {
  let latest = 0;
  return {
    issue: () => {
      latest += 1;
      return latest;
    },
    isLatest: (ticket) => ticket === latest,
  };
}

/**
 * Role 1 r4 Item 2: App's cloud site hydration. An answer is accepted only while its ticket is
 * still the newest on the shared gate and the started session is current; views publish for the
 * same view key, then accept runs in the same tick. A failure reaches fail only when accepted.
 */
export async function runAppCloudHydration({
  gate,
  started,
  read,
  now,
  currentSession,
  extend,
  onSourceLoad,
  accept,
  fail,
}: {
  gate: CloudHydrationGate;
  started: CloudSession;
  read: () => StudioState;
  now: string;
  currentSession: () => CloudSession | null;
  onSourceLoad?: (status: "ready" | "failed") => void;
  extend?: (sites: StudioState) => Promise<StudioState>;
  accept: (next: StudioState) => void;
  fail?: (error: unknown) => void;
}): Promise<boolean> {
  const ticket = gate.issue();
  const live = (): CloudSession | null => {
    const current = currentSession();
    return gate.isLatest(ticket) && current && isSameCloudSession(started, current) ? current : null;
  };
  try {
    const batch = await fetchCloudSiteBatch(started, {});
    if (!live()) return false;
    const before = read();
    let failed = false;
    const extended = extend ? await extend(before).catch(() => {
      failed = true;
      return before;
    }) : before;
    // A workflow or task can change while the manager source GET is pending.
    // Fold the site batch and only the returned source into the latest studio.
    const latest = read();
    const hydrated = foldCloudSiteBatch(started, batch, latest, now);
    const next = extended === before ? hydrated.state : { ...hydrated.state, listingSource: extended.listingSource };
    const current = live();
    if (!current) return false;
    if (cloudSiteViewKey(current) === cloudSiteViewKey(started)) hydrated.publishViews();
    accept(next);
    onSourceLoad?.(failed ? "failed" : "ready");
    return true;
  } catch (err) {
    if (live()) fail?.(err);
    return false;
  }
}

/** A view without a releases array keeps the rows published for this site at publish time. */
function publishCloudSiteView(viewKey: string, siteId: string, view: CloudSiteViewInput): void {
  rememberCloudSiteView(
    viewKey,
    siteId,
    view.releases ? view : { ...view, releases: cloudSiteView(viewKey, siteId)?.releases ?? [] },
  );
}

/**
 * M2-S8b F1: folds one server site answer (GET detail or a write response) into the
 * local projection: draft, name/slug, lifecycle, live revision, listing and flags.
 * An answer without a site record or a draft leaves the state untouched.
 */
export function applyServerSite(
  state: StudioState,
  answer: ServerSiteAnswer,
  now: string,
  viewKey: string | null = null,
  stage: StagedCloudSiteView[] | null = null,
): StudioState {
  const record = answer.site;
  const id = typeof record?.id === "string" ? record.id : "";
  if (!record || !id) return state;
  const draft = (answer.draft as SiteDraft | undefined) ?? m2Model.findSite(state, id)?.draft;
  if (!draft) return state;
  const lifecycle = m2Model.siteLifecycleSchema.safeParse(record.lifecycleStatus);
  const archived = lifecycle.success ? lifecycle.data === "archived" : undefined;
  const slug = typeof record.slug === "string" && record.slug ? record.slug : undefined;
  const name = typeof record.name === "string" ? record.name.slice(0, 80) : undefined;
  const next: StudioState = { ...state };
  if (id === m2Model.DEFAULT_SITE_ID) {
    next.site = structuredClone(draft);
  } else {
    const prior = (state.sites ?? []).find((entry) => entry.id === id);
    const entry: m2Model.SiteEntry = {
      ...prior,
      id,
      slug: slug ?? prior?.slug ?? id,
      name: name ?? prior?.name,
      archived: archived ?? prior?.archived,
      draft: structuredClone(draft),
    };
    next.sites = prior
      ? (state.sites ?? []).map((e) => (e.id === id ? entry : e))
      : [...(state.sites ?? []), entry];
  }
  // M2-S8b Slice 2b: no reconcileLocalSites here. It injected a synthetic local listing task
  // (rejected by PUT /workspace) and re-derived every site; only this site's metadata row
  // is upserted below, and tasks, runs and products stay untouched.
  // M2-S8b Slice 2c: GET /sites/:id releases ([{ id, version, createdAt }]) sync this site only.
  // Role 1 r2 Item 2: only genuine local snapshots stay in state.releases; the server's
  // { id, version, createdAt } rows live in the session-scoped site view below.
  if (Array.isArray(answer.releases)) {
    next.releases = syncServerSiteReleases(state, id, answer.releases, now);
  }
  const selected = new Set(draft.productIds);
  const priorMeta = m2Model.findSiteMetadata(state, id);
  const priorListing = priorMeta?.listing;
  const listing = m2Model.listingFieldsSchema.safeParse(
    serverListingFields(record, priorListing, now),
  );
  if (viewKey) {
    const view: CloudSiteViewInput = {
      blockers: Array.isArray(answer.blockers)
        ? answer.blockers.filter((b): b is string => typeof b === "string")
        : [],
      lifecycle: lifecycle.success ? lifecycle.data : null,
      releaseCount: Array.isArray(answer.releases) ? answer.releases.length : null,
      // Role 1 r3 Item 2: no releases array keeps the published rows, read at publish time.
      releases: Array.isArray(answer.releases) ? serverReleaseMetadata(answer.releases, now) : undefined,
    };
    // Role 1 r3 Item 2: a hydration stages its views; its caller publishes them only after
    // the sequence and session (or scope epoch) checks accept the answer.
    if (stage) stage.push({ siteId: id, view });
    else publishCloudSiteView(viewKey, id, view);
  }
  const revision = answer.siteRevision;
  // Only this site's row changes; every other site's metadata (and revision) is kept as is.
  const meta: m2Model.SiteLocalMetadata = {
    siteId: id,
    name: name ?? priorMeta?.name ?? next.sites?.find((e) => e.id === id)?.name ?? "",
    slug: slug ?? priorMeta?.slug ?? id,
    lifecycleStatus: lifecycle.success
      ? lifecycle.data
      : (priorMeta?.lifecycleStatus ?? (archived ? "archived" : "draft")),
    siteRevision: cloudSites.isPositiveRevision(revision) ? revision : (priorMeta?.siteRevision ?? 0),
    listing: listing.success
      ? listing.data
      : (priorMeta?.listing ?? {
          state: "unlisted",
          source: null,
          automatic: false,
          reason: null,
          listedAt: null,
        }),
    productFlags: Array.isArray(answer.productFlags)
      ? answer.productFlags
          .filter((flag) => selected.has(flag.productId))
          .map(({ productId, publicationState, featured }) => ({
            productId,
            publicationState,
            featured,
          }))
      : (priorMeta?.productFlags ?? []),
  };
  const metas = state.siteMetadata ?? [];
  return {
    ...next,
    siteMetadata: priorMeta ? metas.map((m) => (m.siteId === id ? meta : m)) : [...metas, meta],
  };
}

/**
 * M2-S8b F1: every visible page of GET /sites (limit 50), then GET /sites/:id per listed
 * site. Slice 1c fix C: after a complete listing, non-default siblings the server did not
 * return (stale, revoked or hidden) are dropped. state may be a getter, so the answers fold
 * into the latest local state once every request has settled.
 */
export async function hydrateCloudSites(
  session: CloudSession,
  state: StudioState | (() => StudioState),
  now: string,
  options: cloudSites.SiteRequestOptions = {},
): Promise<CloudSiteHydration> {
  const batch = await fetchCloudSiteBatch(session, options);
  return foldCloudSiteBatch(session, batch, typeof state === "function" ? state() : state, now);
}

type CloudSiteBatch = { ids: string[]; complete: boolean; answers: ServerSiteAnswer[] };

async function fetchCloudSiteBatch(session: CloudSession, options: cloudSites.SiteRequestOptions): Promise<CloudSiteBatch> {
  const ids: string[] = [];
  let cursor: string | undefined;
  let complete = false;
  for (let page = 0; page < 50; page += 1) {
    const answer = await cloudSites.listSitesOnServer(
      session,
      cursor ? { limit: 50, cursor } : { limit: 50 },
      options,
    );
    for (const site of answer.sites ?? []) {
      if (typeof site.id === "string" && site.id && !ids.includes(site.id)) ids.push(site.id);
    }
    cursor =
      typeof answer.nextCursor === "string" && answer.nextCursor ? answer.nextCursor : undefined;
    if (!cursor) {
      complete = true;
      break;
    }
  }
  const answers: ServerSiteAnswer[] = [];
  for (const id of ids) answers.push(await cloudSites.fetchSiteDetail(session, id, options));
  return { ids, complete, answers };
}

function foldCloudSiteBatch(
  session: CloudSession,
  { ids, complete, answers }: CloudSiteBatch,
  state: StudioState,
  now: string,
): CloudSiteHydration {
  let next = complete ? pruneCloudSiblings(state, ids) : state;
  const viewKey = cloudSiteViewKey(session);
  // Role 1 r3 Item 2: side-effect-free on cloudSiteViews. A late or out-of-session answer the
  // caller discards can neither overwrite current rows nor evict another session's views.
  const staged: StagedCloudSiteView[] = [];
  for (const answer of answers) next = applyServerSite(next, answer, now, viewKey, staged);
  let published = false;
  const publishViews = () => {
    if (published) return;
    published = true;
    for (const { siteId, view } of staged) publishCloudSiteView(viewKey, siteId, view);
  };
  return { state: next, publishViews };
}

/** M2-S8b F1: keyed create; a response without a draft is completed by GET /sites/:id. */
export async function createCloudSite(
  session: CloudSession,
  input: cloudSites.CreateSiteInput,
  options: cloudSites.SiteRequestOptions = {},
): Promise<ServerSiteAnswer> {
  const { result } = await cloudSites.createSiteWithRetry(session, input, options);
  const id = typeof result.site?.id === "string" ? result.site.id : "";
  if (result.draft || !id) return result;
  return cloudSites.fetchSiteDetail(session, id, options);
}

type CloudListingSource = NonNullable<StudioState["listingSource"]>;

/** M2-S8b Slice 1d: only tenant managers may read or replace the listing source. */
export function isCloudTenantManager(session: CloudSession): boolean {
  return session.permissions.includes("tenant:manage");
}

function readListingSource(value: unknown): CloudListingSource | null {
  const raw = value as { schemaVersion?: unknown; revision?: unknown; sites?: unknown } | null;
  if (!raw || typeof raw !== "object" || raw.schemaVersion !== 1) return null;
  const revision = raw.revision;
  if (typeof revision !== "number" || !Number.isInteger(revision) || revision < 1) return null;
  if (!Array.isArray(raw.sites)) return null;
  const sites: Array<{ siteId: string; allowListing: boolean }> = [];
  for (const entry of raw.sites as Array<{ siteId?: unknown; allowListing?: unknown } | null>) {
    if (!entry || typeof entry.siteId !== "string" || typeof entry.allowListing !== "boolean") return null;
    sites.push({ siteId: entry.siteId, allowListing: entry.allowListing });
  }
  return { schemaVersion: 1, revision, sites } as CloudListingSource;
}

/**
 * M2-S8b Slice 1d: folds a GET/PUT /sites/listing-source answer (wrapped or bare) into
 * state; an unreadable answer keeps the fallback (the accepted PUT body) or the state.
 */
export function applyServerListingSource(
  state: StudioState,
  answer: unknown,
  fallback: CloudListingSource | null = null,
): StudioState {
  const record = answer as { listingSource?: unknown; source?: unknown } | null;
  if (!fallback && (answer === null || record?.source === null || record?.listingSource === null)) {
    return { ...state, listingSource: undefined };
  }
  const source =
    readListingSource(record?.listingSource) ??
    readListingSource(record?.source) ??
    readListingSource(answer) ??
    fallback;
  return source ? { ...state, listingSource: source } : state;
}

// Keep display metadata tied to its accepted snapshot, outside the closed backup schema.
const sourceDetails = new WeakMap<CloudListingSource, { scope: string | null; by: string; at: string }>();

// Site commands clone the entire state, including an otherwise unchanged listing source.
export function preserveSourceDetails(
  previous: StudioState["listingSource"],
  next: StudioState["listingSource"],
  scope: string | null,
) {
  if (!previous || !next || previous === next || sourceDetails.has(next)) return;
  const details = sourceDetails.get(previous);
  if (!details || details.scope !== scope) return;
  if (
    previous.schemaVersion === next.schemaVersion &&
    previous.revision === next.revision &&
    previous.sites.length === next.sites.length &&
    previous.sites.every(({ siteId, allowListing }, i) =>
      siteId === next.sites[i].siteId && allowListing === next.sites[i].allowListing)
  ) {
    sourceDetails.set(next, details);
  }
}

/** M2-S8b Slice 1d: managers hydrate the listing source; non-managers make no request. */
export async function hydrateCloudListingSource(
  session: CloudSession,
  state: StudioState | (() => StudioState),
  options: cloudSites.SiteRequestOptions = {},
): Promise<StudioState> {
  const read = () => (typeof state === "function" ? state() : state);
  if (!isCloudTenantManager(session)) return read();
  const answer = await cloudSites.fetchListingSourceOnServer(session, options);
  const current = read();
  const next = applyServerListingSource(current, answer);
  if (next === current) throw new Error("数据源加载或提交失败");
  if (next.listingSource) {
    const { updatedBy, updatedAt } = answer as { updatedBy?: string; updatedAt?: string };
    const by = updatedBy && updatedBy === session.user.id ? session.user.displayName : null;
    sourceDetails.set(next.listingSource, {
      scope: cloudSiteViewKey(session),
      by: by || "租户管理员",
      at: typeof updatedAt === "string" && Number.isFinite(Date.parse(updatedAt))
        ? new Date(updatedAt).toISOString() : "—",
    });
  }
  return next;
}

/**
 * M2-S8b Slice 1d: GET /workspace is default-site only, so applying it (pull, push, login,
 * AI accept, Shopify, scheduler) keeps the hydrated cloud siblings, their metadata and the
 * listing source; entries the snapshot does carry win.
 */
export function preserveCloudSites(prev: StudioState, next: StudioState): StudioState {
  const siteIds = new Set((next.sites ?? []).map((entry) => entry.id));
  const sites = [...(next.sites ?? []), ...(prev.sites ?? []).filter((e) => !siteIds.has(e.id))];
  const metaIds = new Set((next.siteMetadata ?? []).map((meta) => meta.siteId));
  const siteMetadata = [
    ...(next.siteMetadata ?? []),
    ...(prev.siteMetadata ?? []).filter((meta) => !metaIds.has(meta.siteId)),
  ];
  // Role 1 r2 item 1: GET /workspace carries site-default history and backup only, so a
  // retained sibling keeps its prior releases (by siteId + id) and restore backup. Incoming
  // entries win; site-default history, backup and master products stay as pulled.
  const own = (id?: string) => id || m2Model.DEFAULT_SITE_ID;
  const retained = new Set(
    sites.map((entry) => entry.id).filter((id) => id !== m2Model.DEFAULT_SITE_ID),
  );
  const releaseKey = (r: { siteId?: string; id: string }) => `${own(r.siteId)}\u0000${r.id}`;
  const incoming = new Set(next.releases.map(releaseKey));
  const carried = prev.releases.filter(
    (r) => retained.has(own(r.siteId)) && !incoming.has(releaseKey(r)),
  );
  let releases = next.releases;
  if (carried.length) {
    const touched = new Set(carried.map((r) => own(r.siteId)));
    const kept = next.releases.filter((r) => !touched.has(own(r.siteId)));
    const merged = [...touched].flatMap((id) =>
      [...next.releases, ...carried]
        .filter((r) => own(r.siteId) === id)
        .sort((a, b) => b.version - a.version),
    );
    releases = [...kept, ...merged];
  }
  const incomingBackups = next.restoreBackupsBySite ?? {};
  const carriedBackups = Object.entries(prev.restoreBackupsBySite ?? {}).filter(
    ([id]) => retained.has(id) && !(id in incomingBackups),
  );
  const restoreBackupsBySite = carriedBackups.length
    ? { ...Object.fromEntries(carriedBackups), ...incomingBackups }
    : next.restoreBackupsBySite;
  return {
    ...next,
    sites: sites.length ? sites : next.sites,
    siteMetadata: siteMetadata.length ? siteMetadata : next.siteMetadata,
    listingSource: next.listingSource ?? prev.listingSource,
    releases,
    ...(restoreBackupsBySite !== undefined ? { restoreBackupsBySite } : {}),
  };
}

/** M2-S8b Slice 2c: a release identity as the server sends it (POST answers and GET /sites/:id). */
type ServerReleaseRef = {
  id: string;
  version: number;
  createdAt?: string;
  /** Role 2 r1 R1: the restored draft/flags from POST .../restore (mirrors releaseHistory.ts). */
  draft?: SiteDraft;
  productFlags?: m2Model.SiteProductFlag[];
};

function readServerRelease(value: unknown): ServerReleaseRef | null {
  const raw = value as { id?: unknown; version?: unknown; createdAt?: unknown } | null;
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !raw.id) return null;
  const version = raw.version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) return null;
  return {
    id: raw.id,
    version,
    ...(typeof raw.createdAt === "string" ? { createdAt: raw.createdAt } : {}),
  };
}

/** Role 1 r2 Item 2: one server release row kept in memory per session; never a snapshot. */
export type ServerReleaseMetadata = { id: string; version: number; createdAt: string };

/**
 * Role 1 r2 Item 2: the validated server release list for one site (version DESC, one row
 * per id and per version). It feeds the Builder history list only.
 */
export function serverReleaseMetadata(
  list: readonly unknown[],
  now: string,
): ServerReleaseMetadata[] {
  const rows: ServerReleaseMetadata[] = [];
  const ids = new Set<string>();
  const versions = new Set<number>();
  const listed = list
    .map(readServerRelease)
    .filter((r): r is ServerReleaseRef => r !== null)
    .sort((a, b) => b.version - a.version);
  for (const entry of listed) {
    if (ids.has(entry.id) || versions.has(entry.version)) continue;
    ids.add(entry.id);
    versions.add(entry.version);
    rows.push({ id: entry.id, version: entry.version, createdAt: entry.createdAt ?? now });
  }
  return rows;
}

/** Role 1 r2 Item 2: one Builder history row; `snapshot` is null for a metadata-only server version. */
export type ReleaseHistoryRow = ServerReleaseMetadata & { snapshot: Release | null };

/**
 * Role 1 r2 Item 2: genuine snapshots and session metadata merged by (siteId, id) for the
 * history list only (one row per version, newest first; a genuine snapshot wins).
 */
export function mergeReleaseHistoryRows(
  genuine: readonly Release[],
  meta: readonly ServerReleaseMetadata[],
): ReleaseHistoryRow[] {
  const ids = new Set(genuine.map((r) => r.id));
  const versions = new Set(genuine.map((r) => r.version));
  const rows: ReleaseHistoryRow[] = genuine.map((r) => ({
    id: r.id,
    version: r.version,
    createdAt: r.createdAt,
    snapshot: r,
  }));
  for (const row of meta) {
    if (ids.has(row.id) || versions.has(row.version)) continue;
    ids.add(row.id);
    versions.add(row.version);
    rows.push({ id: row.id, version: row.version, createdAt: row.createdAt, snapshot: null });
  }
  return rows.sort((a, b) => b.version - a.version);
}

/**
 * M2-S8b Slice 2c: aligns one site's release history with the server list (version DESC).
 * A known id keeps its genuine local snapshot (version/createdAt aligned). Role 1 r2 Item 2:
 * an unknown id is never fabricated from the current draft; it stays metadata-only in the
 * session site view. Every other site's releases are returned as they were.
 * site-default history also travels in GET/PUT /workspace, so its local-only entries stay.
 */
export function syncServerSiteReleases(
  state: StudioState,
  siteId: string,
  list: readonly unknown[],
  now: string,
): StudioState["releases"] {
  type Entry = StudioState["releases"][number];
  const owns = (r: Entry) => (r.siteId || m2Model.DEFAULT_SITE_ID) === siteId;
  const known = new Map(state.releases.filter(owns).map((r) => [r.id, r] as const));
  const listed = list
    .map(readServerRelease)
    .filter((r): r is ServerReleaseRef => r !== null)
    .sort((a, b) => b.version - a.version);
  const seen = new Set<string>();
  const synced: Entry[] = [];
  for (const entry of listed) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    const prior = known.get(entry.id);
    const createdAt = entry.createdAt ?? prior?.createdAt ?? now;
    if (!prior) continue;
    if (prior.version === entry.version && prior.createdAt === createdAt) synced.push(prior);
    else synced.push({ ...prior, version: entry.version, createdAt });
  }
  const keptLocal =
    siteId === m2Model.DEFAULT_SITE_ID
      ? state.releases.filter((r) => owns(r) && !seen.has(r.id))
      : [];
  const own = [...synced, ...keptLocal].sort((a, b) => b.version - a.version);
  const result = [...own, ...state.releases.filter((r) => !owns(r))];
  return result.length === state.releases.length && result.every((r, i) => r === state.releases[i])
    ? state.releases
    : result;
}

type CloudReleaseHooks = {
  /** False once the session identity or the site changed: the answer is dropped. */
  isCurrent: () => boolean;
  /** Folds the refreshed GET /sites/:id (lifecycle, listing, revision, releases) for this site. */
  applyDetail: (answer: ServerSiteAnswer) => void;
};

/** Slice 2c: a failed refresh after a successful write is never retried as a second write. */
async function refreshCloudSiteDetail(
  session: CloudSession,
  siteId: string,
  hooks: CloudReleaseHooks,
): Promise<void> {
  let detail: ServerSiteAnswer;
  try {
    detail = await fetchSiteDetail(session, siteId);
  } catch {
    return;
  }
  if (hooks.isCurrent()) hooks.applyDetail(detail);
}

/**
 * M2-S8b Slice 2c: POST /sites/:id/releases at the live revision for any site (default or
 * sibling), record the server's release id, then refresh GET /sites/:id for that site.
 */
export async function runCloudSiteRelease(
  session: CloudSession,
  siteId: string,
  hooks: CloudReleaseHooks & { record: (release: ServerReleaseRef) => void },
): Promise<"applied" | "dropped"> {
  const res = await withServerSiteRevision(session, siteId, (revision) =>
    hooks.isCurrent() ? createSiteReleaseOnServer(session, siteId, revision) : Promise.resolve(null),
  );
  if (!res || !hooks.isCurrent()) return "dropped";
  const release = readServerRelease(res.release);
  if (release) hooks.record(release);
  await refreshCloudSiteDetail(session, siteId, hooks);
  return "applied";
}

/**
 * M2-S8b Slice 2c: POST .../releases/:releaseId/restore with the exact server release id at
 * the live revision, apply the restore with the server's appended release, then reconcile
 * GET /sites/:id (draft, flags, revision, listing, releases) for that site only.
 */
export async function runCloudSiteRestore(
  session: CloudSession,
  siteId: string,
  releaseId: string,
  hooks: CloudReleaseHooks & { restore: (release: ServerReleaseRef | undefined) => boolean },
): Promise<"applied" | "dropped" | "failed"> {
  const res = await withServerSiteRevision(session, siteId, (revision) =>
    hooks.isCurrent()
      ? restoreSiteReleaseOnServer(session, siteId, releaseId, revision)
      : Promise.resolve(null),
  );
  if (!res || !hooks.isCurrent()) return "dropped";
  // Role 2 r1 R1: carry the server's restored draft/flags so a reloaded or second client never
  // stores its synthesized (stale) local draft on the newly appended release.
  const ref = readServerRelease(res.release);
  const body = res as { draft?: unknown; productFlags?: unknown };
  const draft = body.draft && typeof body.draft === "object" ? (body.draft as SiteDraft) : undefined;
  const flags = Array.isArray(body.productFlags)
    ? (body.productFlags as m2Model.SiteProductFlag[])
    : undefined;
  const restored = hooks.restore(
    ref ? { ...ref, ...(draft ? { draft } : {}), ...(flags ? { productFlags: flags } : {}) } : undefined,
  );
  await refreshCloudSiteDetail(session, siteId, hooks);
  return restored ? "applied" : "failed";
}

/**
 * Role 2 r1 R2: site-default's server revision is the workspace revision (PATCH, release,
 * restore, archive and restore on site-default all bump it). Returns the session with its
 * revision raised monotonically, or null when no raise is due; sibling sites never count.
 */
export function cloudDefaultRevisionBump(
  session: CloudSession,
  state: StudioState,
): CloudSession | null {
  const rev = m2Model.findSiteMetadata(state, m2Model.DEFAULT_SITE_ID)?.siteRevision ?? 0;
  const current = session.revision ?? 1;
  return rev > current ? { ...session, revision: rev } : null;
}

/** M2-S8b F2: the state as if `draft` were saved for `siteId` (export right after Save). */
function withSiteDraft(state: StudioState, siteId: string, draft: SiteDraft): StudioState {
  if (siteId === m2Model.DEFAULT_SITE_ID) return { ...state, site: draft };
  return {
    ...state,
    sites: (state.sites ?? []).map((e) => (e.id === siteId ? { ...e, draft } : e)),
  };
}

const siteCliFields = ["kicker", "headline", "description", "cta"] as const;

// Check the raw target before any legacy resolver can turn a blank into the default.
export function siteCliTarget(state: StudioState, session: CloudSession, activeSiteId: string, siteId?: string) {
  if (!activeSiteId?.trim() || (siteId !== undefined && !siteId.trim())) return null;
  const id = siteId ?? m2Model.DEFAULT_SITE_ID;
  if (id !== activeSiteId) return null;
  const site = m2Model.findSite(state, id);
  if (!site || site.archived || !cloudSiteCaps(session, state, id)?.canGenerateSiteAi) return null;
  return site;
}

export function SiteCliFields({ state, session, activeSiteId, siteId, pending, onDraft }: {
  state: StudioState;
  session: CloudSession;
  activeSiteId: string;
  siteId?: string;
  pending?: SiteDraft | null;
  onDraft: (draft: SiteDraft) => void;
}) {
  const owned = () => siteCliTarget(state, session, activeSiteId, siteId);
  const site = owned();
  const models = useGenerationModelSelector(session, { open: Boolean(site), reopenKey: site?.id });
  if (models.snapshot.mode !== "cli") return null;
  if (!site) return <p role="alert"><Icon name="alert" size={14} />{bridgeCopy.denied}</p>;
  return (
    <CliForm key={site.id} session={session} {...models} siteId={site.id} siteInline
      items={siteCliFields.map(field => ({ label: site.id, target: { kind: "site", field } }))}
      ownsSite={id => owned()?.id === id}
      apply={(target, text) => {
        const current = owned();
        if (!current || target.kind !== "site" || !siteCliFields.includes(target.field)) return false;
        onDraft({ ...(pending ?? current.draft), [target.field]: text });
        return true;
      }} />
  );
}

export function Builder({
  state,
  siteId: requestedSiteId,
  activeSiteId,
  initialPending = null,
  onPendingChange,
  mediaVersion = 0,
  onSave,
  onRelease,
  onRestoreRelease,
  onApplyCloudSiteDetail,
  onRevertBackup,
  onNavigateProducts,
  cloudSession = null,
  cloudAccessDenied = false,
  onRefreshCloudAccess,
  onCloudSiteRevoked,
  onCloudSave,
}: {
  state: StudioState;
  mediaVersion?: number;
  /** Returns true only when the draft was generated and written locally (U-11). */
  onSave: (s: SiteDraft) => boolean;
  /** Slice 2d: `serverRelease` is the server's identity for a cloud release (any site). */
  onRelease: (serverRelease?: ServerReleaseRef) => void;
  onRestoreRelease?: (
    releaseId: string,
    serverRelease?: ServerReleaseRef,
    /** Role 1 r2 Item 2: the selected server version when no local snapshot exists. */
    targetVersion?: number,
  ) =>
    | { ok: true; version: number; trimmedTotal: number; nearQuota: boolean }
    | { ok: false; error: string };
  /** Slice 2d: folds a refreshed GET /sites/:id for this site; App drops a stale session. */
  onApplyCloudSiteDetail?: (session: CloudSession, answer: ServerSiteAnswer) => void;
  /** Role 2 r1 R4: in cloud mode called with the server's PATCH answer (backup draft/flags). */
  onRevertBackup?: (cloud?: { session: CloudSession; answer: ServerSiteAnswer }) => void;
  onNavigateProducts?: (preset: { status?: string; query?: string }) => void;
  /** R1#4: the active site Builder edits (default: the legacy state.site). */
  siteId?: string;
  activeSiteId?: string;
  /** R1#4: unsaved edits kept in App across a remount (e.g. an Overview jump). */
  initialPending?: SiteDraft | null;
  /** R1#4: reports edits against the clean baseline (null when clean). */
  onPendingChange?: (pending: SiteDraft | null) => void;
  /** M2-S8: cloud site access from App; Slice 2c wires the per-site gating. */
  cloudSession?: CloudSession | null;
  cloudAccessDenied?: boolean;
  onRefreshCloudAccess?: () => Promise<void>;
  onCloudSiteRevoked?: (siteId: string) => void;
  /** M2-S8b Slice 1c: cloud Save (server PATCH first); resolves false when the answer was dropped. */
  onCloudSave?: (draft: SiteDraft) => Promise<boolean>;
}) {
  const siteId = requestedSiteId ?? m2Model.DEFAULT_SITE_ID;
  const invalidSite = !siteId.trim();
  const readyProducts = state.products.filter((p) => p.status === "ready");
  const pendingProducts = state.products.filter(
    (p) => p.status !== "ready" && p.status !== "archived",
  );
  const staleDraftProducts = findStaleDraftProducts(state);
  // M2-S8 Round 3 item 3: never substitute the default site for a missing cloud sibling.
  const ownSource = invalidSite ? null : siteBuilderSource(state, siteId);
  const unresolved = Boolean(cloudSession) && !ownSource;
  const source = ownSource ?? state.site;
  // M2-S8b F2: export, snapshots, history, restore and backup target the selected site;
  // an archived sibling stays read-only (site-default keeps its legacy controls).
  const siteActionsOpen =
    siteId === m2Model.DEFAULT_SITE_ID || !m2Model.isSiteArchived(state, siteId);
  const siteReleases = releasesForSite(state, siteId);
  // Role 1 r2 Item 2: the history list merges genuine snapshots with this session's server
  // release metadata; metadata-only rows have no preview, diff or local snapshot.
  const cloudReleaseMeta = cloudSession
    ? (cloudSiteView(cloudSiteViewKey(cloudSession), siteId)?.releases ?? [])
    : [];
  const historyRows = mergeReleaseHistoryRows(siteReleases, cloudReleaseMeta);
  const siteRestoreBackup = restoreBackupForSite(state, siteId);
  const siteExportSlug = m2Model.findSite(state, siteId)?.slug ?? siteId;
  // M2-S8 Slice 2c: per-site cloud gating. Local mode (cloudSession null) keeps every gate open.
  const activeCaps = cloudSiteCaps(cloudSession, state, siteId);
  const cloudDenied = Boolean(cloudSession) && (cloudAccessDenied || !activeCaps?.canReadSite);
  const canEdit = !activeCaps || activeCaps.canEditSite;
  const canPublish = !activeCaps || activeCaps.canPublishRelease;
  const canRestore = !activeCaps || activeCaps.canRestoreRelease;
  const [cloudError, setCloudError] = useState<{ view: CloudRoleErrorView; retry: () => void } | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  // Failures keep the pending draft; refresh and retry stay explicit (never automatic).
  const cloudFail = (err: unknown, retry: () => void) => {
    const view = formatCloudRoleError(err, "site");
    setCloudError({ view, retry });
    if (cloudSiteRevoked(err, view)) onCloudSiteRevoked?.(siteId);
  };
  // M2-S8b Slice 2d: scope guard. A cloud answer is applied only while the same session
  // identity and site are shown; the epoch moves on every scope change and on unmount.
  const cloudScopeKey = cloudSession ? `${cloudSiteViewKey(cloudSession)}#${siteId}` : null;
  const cloudScopeRef = useRef(cloudScopeKey);
  const cloudEpochRef = useRef(0);
  useEffect(() => {
    cloudScopeRef.current = cloudScopeKey;
    cloudEpochRef.current += 1;
    // Role 2 r1 R3: a dropped in-flight write never leaves the new scope busy.
    setCloudBusy(false);
    return () => {
      cloudEpochRef.current += 1;
    };
  }, [cloudScopeKey]);
  const captureCloudScope = () => {
    const scope = cloudScopeRef.current;
    const epoch = cloudEpochRef.current;
    return () => cloudEpochRef.current === epoch && cloudScopeRef.current === scope;
  };
  const cloudRelease = () => {
    const session = cloudSession;
    if (!session || !canPublish) return;
    const isCurrent = captureCloudScope();
    const attempt = () => {
      setCloudBusy(true);
      setCloudError(null);
      // Slice 2d (F2): every site records the server's release id in its own history.
      runCloudSiteRelease(session, siteId, {
        isCurrent,
        record: (release) => onRelease(release),
        applyDetail: (answer) => onApplyCloudSiteDetail?.(session, answer),
      })
        .catch((err: unknown) => {
          if (isCurrent()) cloudFail(err, attempt);
        })
        .finally(() => {
          if (isCurrent()) setCloudBusy(false);
        });
    };
    attempt();
  };
  // M2-S8b Slice 1c: in cloud mode Save PATCHes the server first; a failure (403/404/409/422
  // included) keeps every unsaved edit and offers the manual retry.
  const cloudSaving = Boolean(cloudSession && onCloudSave);
  const cloudSave = (savedSite: SiteDraft, after: () => void) => {
    const save = onCloudSave;
    if (!save) return;
    // Role 2 r1 R3: an answer that lands after a site or session switch is dropped
    // (no after(), no error, no busy flip on the new scope).
    const isCurrent = captureCloudScope();
    const attempt = () => {
      setCloudBusy(true);
      setCloudError(null);
      save(savedSite)
        .then((committed) => {
          if (committed && isCurrent()) after();
        })
        .catch((err: unknown) => {
          if (isCurrent()) cloudFail(err, attempt);
        })
        .finally(() => {
          if (isCurrent()) setCloudBusy(false);
        });
    };
    attempt();
  };
  // Role 2 r1 R4: in cloud mode the backup revert PATCHes the server first (live revision,
  // backup draft and flags); App reverts locally and folds the answer only after that.
  // Local mode stays local-only with zero server calls.
  const revertBackup = () => {
    if (!onRevertBackup) return;
    const session = cloudSession;
    const backup = siteRestoreBackup;
    if (!session || !backup) {
      onRevertBackup();
      return;
    }
    const isCurrent = captureCloudScope();
    const attempt = () => {
      setCloudBusy(true);
      setCloudError(null);
      withServerSiteRevision(session, siteId, (expectedRevision) =>
        isCurrent()
          ? cloudSites.patchSiteOnServer(session, siteId, {
              draft: backup.site,
              ...(backup.productFlags !== undefined ? { productFlags: backup.productFlags } : {}),
              expectedRevision,
            })
          : Promise.resolve(null),
      )
        .then((answer) => {
          if (answer && isCurrent()) onRevertBackup({ session, answer });
        })
        .catch((err: unknown) => {
          if (isCurrent()) cloudFail(err, attempt);
        })
        .finally(() => {
          if (isCurrent()) setCloudBusy(false);
        });
    };
    attempt();
  };
  // M2-S8 Round 4 item 1: the draft stays unseeded while a cloud sibling is unresolved,
  // and every render derives from the site's own draft until it is seeded, so the
  // render that brings the sibling's draft never carries the default site.
  const [draftState, setDraftState] = useState<SiteDraft>(() => initialPending ?? source);
  const [draftSeeded, setDraftSeeded] = useState(() => !unresolved);
  const draft = draftSeeded ? draftState : (initialPending ?? source);
  const setDraft = (next: SiteDraft) => {
    setDraftSeeded(true);
    setDraftState(next);
  };
  const [selectionState, setSelectionState] = useState<string[] | null>(() =>
    unresolved
      ? null
      : initialPending
        ? [...initialPending.productIds]
        : siteBuilderInitialSelection(state, siteId),
  );
  const selection =
    selectionState ??
    (initialPending ? [...initialPending.productIds] : siteBuilderInitialSelection(state, siteId));
  const setSelection = (next: string[] | ((prev: string[]) => string[])) =>
    setSelectionState((prev) => {
      const base =
        prev ??
        (initialPending ? [...initialPending.productIds] : siteBuilderInitialSelection(state, siteId));
      return typeof next === "function" ? next(base) : next;
    });
  // R1#4: the clean baseline the shared dirty-switch guard compares against.
  const [baselineState, setBaselineJson] = useState<string | null>(() =>
    unresolved
      ? null
      : JSON.stringify({ ...source, productIds: siteBuilderInitialSelection(state, siteId) }),
  );
  const baselineJson =
    baselineState ??
    JSON.stringify({ ...source, productIds: siteBuilderInitialSelection(state, siteId) });
  // Null until the active site's own draft is resolved; Effect 2 never reacts to state.site meanwhile.
  const lastSiteJsonRef = useRef<string | null>(unresolved ? null : JSON.stringify(source));
  useEffect(() => {
    if (!unresolved) return;
    setDraftSeeded(false);
    setSelectionState(null);
    setBaselineJson(null);
    lastSiteJsonRef.current = null;
  }, [unresolved]);
  const [mobile, setMobile] = useState(false);
  const [check, setCheck] = useState(false);
  // WS1 P1-10：发布检查对话框打开时焦点移入，关闭时直接还给打开它的控件。
  const checkDialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!check) return;
    const previous = document.activeElement;
    const opener = previous instanceof HTMLElement && previous !== document.body ? previous : null;
    checkDialogRef.current?.querySelector<HTMLElement>("button:not([disabled]), [href]")?.focus();
    return () => {
      const active = document.activeElement;
      if (active && active !== document.body && active.isConnected && !active.closest('[role="dialog"]')) return;
      if (opener?.isConnected) opener.focus();
    };
  }, [check]);
  const [showPending, setShowPending] = useState(false);
  // N4 静态站点导出状态机（#24）+ N2 本地图片加载与缺图提示（#41 §8.2）。
  const [exportOpen, setExportOpen] = useState(false);
  const [exportSiteUrl, setExportSiteUrl] = useState("");
  const [exportPreview, setExportPreview] = useState<StaticSiteResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [unsavedPrompt, setUnsavedPrompt] = useState(false);
  const [unsavedSaveError, setUnsavedSaveError] = useState<string | null>(null);
  const exportTriggerRef = useRef<HTMLButtonElement>(null);
  const exportModalRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (unresolved) return;
    const nextJson = JSON.stringify(source);
    if (lastSiteJsonRef.current === null) {
      lastSiteJsonRef.current = nextJson;
      return;
    }
    if (nextJson !== lastSiteJsonRef.current) {
      lastSiteJsonRef.current = nextJson;
      setDraftSeeded(true);
      setDraftState(source);
      const kept = source.productIds.filter((id) =>
        readyProducts.some((p) => p.id === id),
      );
      // Default site: legacy fallback to every ready product; siblings keep their own list.
      const nextSelection =
        kept.length || siteId !== m2Model.DEFAULT_SITE_ID ? kept : readyProducts.map((p) => p.id);
      setSelectionState(nextSelection);
      setBaselineJson(JSON.stringify({ ...source, productIds: nextSelection }));
    }
  }, [source, readyProducts, siteId, unresolved]);

  const pendingSite = { ...draft, productIds: selection };
  const hasUnsavedChanges =
    JSON.stringify(pendingSite) !== JSON.stringify(source);
  // R1#4: Builder edits count toward the shared dirty guard even without a reorder.
  const pendingJson = JSON.stringify(pendingSite);
  useEffect(() => {
    onPendingChange?.(pendingJson === baselineJson ? null : (JSON.parse(pendingJson) as SiteDraft));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingJson, baselineJson]);

  // O8（#43）：只读快照查看、版本对比选择、恢复前置拦截/未保存改动提示/确认浮层/存储错误重试。
  const [viewingReleaseId, setViewingReleaseId] = useState<string | null>(null);
  const [diffBaseId, setDiffBaseId] = useState<string>("");
  const [diffTargetId, setDiffTargetId] = useState<string>("");
  const [restoreConfirmTarget, setRestoreConfirmTarget] =
    useState<ReleaseHistoryRow | null>(null);
  const [restoreUnsavedTarget, setRestoreUnsavedTarget] =
    useState<ReleaseHistoryRow | null>(null);
  const [restoreBlockError, setRestoreBlockError] = useState<{
    reason: string;
    blockingProducts: BlockingProductIssue[];
  } | null>(null);
  const [restoreStorageError, setRestoreStorageError] = useState<{
    releaseId: string;
    message: string;
  } | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);

  const viewingRelease =
    siteReleases.find((r) => r.id === viewingReleaseId) ?? null;
  const effectiveDiffTarget =
    siteReleases.find((r) => r.id === diffTargetId) ??
    siteReleases[0] ??
    null;
  const effectiveDiffBase =
    siteReleases.find(
      (r) => r.id === diffBaseId && r.id !== effectiveDiffTarget?.id,
    ) ??
    siteReleases.find((r) => r.id !== effectiveDiffTarget?.id) ??
    null;
  const activeDiff =
    siteReleases.length >= 2 && effectiveDiffBase && effectiveDiffTarget
      ? diffReleases(effectiveDiffBase, effectiveDiffTarget)
      : null;

  // Role 1 r2 Item 2: a metadata-only row (cloud only) has no local snapshot to pre-check;
  // the server validates it at the live revision.
  const restorePrecheck = (rel: ReleaseHistoryRow, sourceState: StudioState): boolean => {
    if (!rel.snapshot) return true;
    const checkRes = checkRestorePreconditions(sourceState, rel.id);
    if (checkRes.ok) return true;
    setRestoreBlockError({
      reason: checkRes.reason,
      blockingProducts: checkRes.blockingProducts,
    });
    setRestoreConfirmTarget(null);
    return false;
  };

  const initiateRestore = (rel: ReleaseHistoryRow, sourceState: StudioState = state) => {
    setRestoreStorageError(null);
    if (!restorePrecheck(rel, sourceState)) return;
    setRestoreBlockError(null);
    setRestoreConfirmTarget(rel);
  };

  const requestRestoreClick = (rel: ReleaseHistoryRow) => {
    setRestoreStorageError(null);
    if (!restorePrecheck(rel, state)) return;
    if (hasUnsavedChanges) {
      setRestoreUnsavedTarget(rel);
      return;
    }
    initiateRestore(rel, state);
  };

  const applyLocalRestore = (
    releaseId: string,
    serverRelease?: ServerReleaseRef,
    targetVersion?: number,
  ): boolean => {
    if (!onRestoreRelease) return false;
    setRestoreBusy(true);
    try {
      const res =
        targetVersion !== undefined
          ? onRestoreRelease(releaseId, serverRelease, targetVersion)
          : onRestoreRelease(releaseId, serverRelease);
      if (!res.ok) {
        setRestoreStorageError({ releaseId, message: res.error });
        setRestoreConfirmTarget(null);
      } else {
        setRestoreStorageError(null);
        setRestoreConfirmTarget(null);
        setViewingReleaseId(null);
      }
      return res.ok;
    } finally {
      setRestoreBusy(false);
    }
  };

  const executeRestore = (releaseId: string) => {
    if (restoreBusy || !onRestoreRelease || !canRestore) return;
    const session = cloudSession;
    if (!session) {
      applyLocalRestore(releaseId);
      return;
    }
    // Role 1 r2 Item 2: a metadata-only row restores by its exact server id and version.
    const selected = historyRows.find((row) => row.id === releaseId);
    const metaVersion = selected && !selected.snapshot ? selected.version : undefined;
    const isCurrent = captureCloudScope();
    const attempt = () => {
      setRestoreBusy(true);
      setCloudError(null);
      // Slice 2d (F2): any site restores on the server with the exact release id, then
      // applies the server's appended release and reconciles GET /sites/:id.
      runCloudSiteRestore(session, siteId, releaseId, {
        isCurrent,
        restore: (release) => {
          setRestoreBusy(false);
          return applyLocalRestore(releaseId, release, metaVersion);
        },
        applyDetail: (answer) => onApplyCloudSiteDetail?.(session, answer),
      })
        .then((outcome) => {
          if (outcome !== "dropped") return;
          setRestoreBusy(false);
          setRestoreConfirmTarget(null);
        })
        .catch((err: unknown) => {
          setRestoreBusy(false);
          setRestoreConfirmTarget(null);
          if (isCurrent()) cloudFail(err, attempt);
        });
    };
    attempt();
  };

  const loadExportBlobs = async (
    source: StudioState,
  ): Promise<Map<string, Uint8Array>> => {
    const products = resolveExportProducts(source, siteId);
    const ids = products.flatMap((p) => (p.media ?? []).map((m) => m.id));
    const records = await defaultImageStorage.getMany(ids);
    const bytesMap = new Map<string, Uint8Array>();
    for (const [id, rec] of records.entries()) {
      if (rec?.blob) {
        bytesMap.set(id, new Uint8Array(await rec.blob.arrayBuffer()));
      }
    }
    return bytesMap;
  };

  const openExportSummary = async (source: StudioState) => {
    try {
      const blobs = await loadExportBlobs(source);
      const result = buildStaticSite(source, exportSiteUrl, blobs, siteId);
      setExportPreview(result);
      setExportError(null);
      setExportSuccess(null);
      setExportOpen(true);
    } catch (e) {
      setExportPreview(null);
      setExportOpen(false);
      setExportError(e instanceof Error ? e.message : "导出失败");
    }
  };
  const startExport = () => {
    if (!siteActionsOpen) return;
    setExportSuccess(null);
    // 先校验已保存草稿的领域资格（未生成/0件/引用非 ready），再查未保存改动。
    try {
      resolveExportProducts(state, siteId);
    } catch (e) {
      setExportPreview(null);
      setExportOpen(false);
      setExportError(e instanceof Error ? e.message : "导出失败");
      return;
    }
    if (hasUnsavedChanges) {
      setUnsavedPrompt(true);
      return;
    }
    void openExportSummary(state);
  };
  const saveAndExport = () => {
    if (!canEdit) return;
    const savedSite = { ...pendingSite, generated: true };
    if (cloudSaving) {
      cloudSave(savedSite, () => {
        setUnsavedSaveError(null);
        setDraft(savedSite);
        setUnsavedPrompt(false);
        void openExportSummary(withSiteDraft(state, siteId, savedSite));
      });
      return;
    }
    // U-11：保存失败时保留提示框并显示错误，不继续导出。
    if (!onSave(savedSite)) {
      setUnsavedSaveError(
        "保存失败：草稿未写入本地，已停止导出。请导出备份或清理浏览器空间后重试。",
      );
      return;
    }
    setUnsavedSaveError(null);
    setDraft(savedSite);
    setUnsavedPrompt(false);
    void openExportSummary(withSiteDraft(state, siteId, savedSite));
  };
  const confirmExport = async () => {
    setExportBusy(true);
    setExportError(null);
    try {
      const blobs = await loadExportBlobs(state);
      const result = buildStaticSite(state, exportSiteUrl, blobs, siteId);
      const bytes = packageStaticSite(result);
      const filename =
        siteId === m2Model.DEFAULT_SITE_ID
          ? exportFilename(result)
          : siteExportFilename(siteExportSlug, result);
      downloadZip(filename, bytes);
      setExportSuccess(`已导出 ${result.productCount} 件商品 · ${filename}`);
      setExportOpen(false);
      setExportPreview(null);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "导出失败，请重试");
    } finally {
      setExportBusy(false);
    }
  };
  const closeExport = () => {
    setExportOpen(false);
    setUnsavedPrompt(false);
    setUnsavedSaveError(null);
    exportTriggerRef.current?.focus();
  };
  useEffect(() => {
    if (!exportOpen && !unsavedPrompt) return;
    const modal = exportModalRef.current;
    (modal?.querySelector<HTMLElement>("button:not([disabled])") ?? modal)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      // Only the topmost layer closes: Ctrl+K search above this dialog handles its own Escape.
      const layers = document.querySelectorAll('[role="dialog"][aria-modal="true"], [role="alertdialog"]');
      if (layers.length > 0 && layers[layers.length - 1] !== exportModalRef.current) return;
      e.preventDefault();
      closeExport();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportOpen, unsavedPrompt, exportPreview]);
  const exportUrlCheck = normalizeSiteUrl(exportSiteUrl);
  // 错误条＋重试：模态打开时渲染在模态内（避免被模态背板拦截点击），关闭时渲染在页面级。
  const exportErrorBar = exportError ? (
    <div className="export-banner export-error" role="alert" data-testid="export-error">
      <span>
        <Icon name="alert" size={16} />
        {exportError}
      </span>
      <button
        className="button button-secondary"
        data-testid="export-retry"
        onClick={confirmExport}
        disabled={exportBusy}
      >
        重试
      </button>
    </div>
  ) : null;
  const change = (key: keyof SiteDraft, value: string) =>
    setDraft({ ...draft, [key]: value });
  const selectedProducts = readyProducts.filter((p) =>
    selection.includes(p.id),
  );

  const allSelected =
    readyProducts.length > 0 && selectedProducts.length === readyProducts.length;
  const toggle = (id: string) =>
    setSelection((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  const toggleAll = () =>
    setSelection(allSelected ? [] : readyProducts.map((p) => p.id));
  const submit = () => {
    if (!selection.length || !canEdit) return;
    const savedSite = { ...draft, generated: true, productIds: selection };
    if (cloudSaving) {
      cloudSave(savedSite, () => setDraft(savedSite));
      return;
    }
    // U-11：保存失败（错误已由 App 提示）时不更新草稿，保持未保存状态。
    if (!onSave(savedSite)) return;
    setDraft(savedSite);
  };
  if (invalidSite) return <p role="alert"><Icon name="alert" size={14} />{bridgeCopy.denied}</p>;
  if (unresolved && !cloudDenied) {
    return (
      <section className="card" role="status" data-testid="builder-cloud-unresolved">
        <h2>{BUILDER_SITE_UNRESOLVED_COPY.title}</h2>
        <p>{BUILDER_SITE_UNRESOLVED_COPY.body}</p>
        {onRefreshCloudAccess && (
          <button
            type="button"
            className="button button-secondary"
            data-testid="builder-cloud-unresolved-refresh"
            onClick={() => void onRefreshCloudAccess()}
          >
            {CLOUD_SITE_DENIED_COPY.refresh}
          </button>
        )}
      </section>
    );
  }
  if (cloudDenied) {
    // Uniform non-disclosure: no site id, no draft editing, no release actions.
    return (
      <section className="card" role="alert" data-testid="builder-cloud-denied">
        <h2>{CLOUD_SITE_DENIED_COPY.title}</h2>
        <p>{CLOUD_SITE_DENIED_COPY.body}</p>
        {onRefreshCloudAccess && (
          <button
            type="button"
            className="button button-secondary"
            data-testid="builder-cloud-denied-refresh"
            onClick={() => void onRefreshCloudAccess()}
          >
            {CLOUD_SITE_DENIED_COPY.refresh}
          </button>
        )}
      </section>
    );
  }
  return (
    <>
      <div className="page-header">
        <div>
          <div className="eyebrow">站点门面 · 本地草稿工坊</div>
          <h1>生成你的品牌站点</h1>
          <p>模板驱动生成 · 本地预览 · 人工审核后保存快照</p>
        </div>
        <button
          className="button button-primary"
          onClick={submit}
          disabled={!selection.length || !canEdit}
          aria-describedby="site-selection-hint"
        >
          生成并保存草稿
        </button>
        <span id="site-selection-hint" className="sr-only">
          {selection.length
            ? `将保存本次选中的 ${selection.length} 件商品`
            : "至少选择一件已审核商品后才能保存草稿"}
        </span>
      </div>
      {cloudSession && canEdit && siteActionsOpen && (
        <SiteCliFields state={state} session={cloudSession} activeSiteId={activeSiteId ?? siteId}
          siteId={requestedSiteId} pending={draft} onDraft={setDraft} />
      )}
      {activeCaps && !canEdit && (
        <div className="restore-backup-banner" role="status" data-testid="builder-read-only">
          <SiteStatusChip badgeKey="tag:readOnly" />
          <span>
            <strong>{CLOUD_SITE_DENIED_COPY.readOnlyTitle}</strong> {CLOUD_SITE_DENIED_COPY.readOnlyBody}
          </span>
        </div>
      )}
      {cloudError && (
        <div className="export-banner export-error" role="alert" data-testid="builder-cloud-error">
          <span>
            <Icon name="alert" size={16} />
            {cloudError.view.message}
          </span>
          {cloudError.view.canRefresh && onRefreshCloudAccess && (
            <button
              type="button"
              className="button button-secondary"
              data-testid="builder-cloud-refresh"
              onClick={() => {
                setCloudError(null);
                void onRefreshCloudAccess();
              }}
            >
              {CLOUD_SITE_DENIED_COPY.refresh}
            </button>
          )}
          {cloudError.view.canRetry && (
            <button
              type="button"
              className="button button-secondary"
              data-testid="builder-cloud-retry"
              onClick={() => cloudError.retry()}
            >
              {CLOUD_SITE_DENIED_COPY.retry}
            </button>
          )}
        </div>
      )}
      {staleDraftProducts.length > 0 && (
        <div
          className="stale-draft-banner"
          role="alert"
          data-testid="stale-draft-banner"
        >
          <div>
            <strong>{staleDraftProducts.length} 件商品需重新审核</strong>
            <p>
              当前站点草稿关联的商品已被修改或退回待审核，需重新审核后才能保存新快照或导出：
            </p>
            <ul className="stale-product-list">
              {staleDraftProducts.map((item) => (
                <li key={item.id}>
                  <span>
                    {item.name}（{item.sku} · {item.reason}）
                  </span>
                  <button
                    type="button"
                    className="thumb-action-link"
                    onClick={() =>
                      onNavigateProducts?.({
                        status: item.status === "review" ? "review" : "all",
                        query: item.sku !== "—" ? item.sku : item.name,
                      })
                    }
                  >
                    去处理「{item.name}」
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => onNavigateProducts?.({ status: "review" })}
          >
            去审核商品
          </button>
        </div>
      )}
      {siteRestoreBackup && (
        <div
          className="restore-backup-banner"
          role="status"
          data-testid="restore-backup-banner"
        >
          <span>
            已自动保留恢复至版本 #{siteRestoreBackup.targetVersion}{" "}
            前的站点草稿保护副本（品牌：{siteRestoreBackup.site.brand}，不占用版本配额）。
          </span>
          {onRevertBackup && siteActionsOpen && canRestore && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => revertBackup()}
            >
              回退到恢复前草稿
            </button>
          )}
        </div>
      )}
      {restoreStorageError && (
        <div
          className="export-banner export-error"
          role="alert"
          data-testid="restore-storage-error"
        >
          <span>
            <Icon name="alert" size={16} />
            {restoreStorageError.message}
          </span>
          <button
            type="button"
            className="button button-secondary"
            data-testid="restore-storage-retry"
            disabled={restoreBusy}
            onClick={() => executeRestore(restoreStorageError.releaseId)}
          >
            重试
          </button>
        </div>
      )}
      {restoreBlockError && (
        <div
          className="stale-draft-banner"
          role="alert"
          data-testid="restore-block-error"
        >
          <div>
            <strong>恢复前置校验未通过</strong>
            <p>{restoreBlockError.reason}</p>
            <ul className="stale-product-list">
              {restoreBlockError.blockingProducts.map((item) => (
                <li key={item.id}>
                  <span>
                    {item.name}（{item.sku} · {item.reason}）
                  </span>
                  <button
                    type="button"
                    className="thumb-action-link"
                    onClick={() =>
                      onNavigateProducts?.({
                        status: item.status === "review" ? "review" : "all",
                        query: item.sku !== "—" ? item.sku : item.name,
                      })
                    }
                  >
                    去修复「{item.name}」
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="restore-block-actions">
            <button
              type="button"
              className="button button-primary"
              onClick={() => onNavigateProducts?.({ status: "review" })}
            >
              去审核商品
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setRestoreBlockError(null)}
            >
              关闭
            </button>
          </div>
        </div>
      )}
      <div className="builder-shell">
        <aside className="builder-rail">
          <div className="builder-section-label">选择视觉方向</div>
          <div className="template-list">
            {templates.map((t, i) => (
              <button
                key={t.id}
                className={`template-card ${draft.template === t.id ? "selected" : ""}`}
                onClick={() => setDraft({ ...draft, template: t.id })}
              >
                <div className={`template-swatch swatch-${i + 1}`}>
                  <span>{t.name[0]}</span>
                </div>
                <div>
                  <strong>{t.name}</strong>
                  <span>{t.mood}</span>
                </div>
              </button>
            ))}
          </div>
          <div className="builder-section-label builder-section-spaced">
            选择上站商品
          </div>
          {readyProducts.length ? (
            <>
              <div className="selection-toolbar">
                <span aria-live="polite">
                  本次上站 {selection.length} / {readyProducts.length} 件
                </span>
                <button type="button" className="text-button" onClick={toggleAll} disabled={!canEdit}>
                  {allSelected ? "清空选择" : "全选"}
                </button>
              </div>
              <ul className="selection-list" aria-label="站点商品选择">
                {readyProducts.map((p) => (
                  <li key={p.id}>
                    <label className="selection-row">
                      <input
                        disabled={!canEdit}
                        type="checkbox"
                        checked={selection.includes(p.id)}
                        onChange={() => toggle(p.id)}
                      />
                      <span className="selection-name">{p.name}</span>
                      <span className="selection-sku">{p.sku}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <EmptyState
              compact
              className="selection-empty"
              title="还没有已审核商品"
              description="需要至少 1 件已审核商品才能生成草稿，请先到「商品」页完成审核后再选择。"
              action={
                <button
                  type="button"
                  className="button button-primary"
                  style={{ marginBottom: 8 }}
                  onClick={() => onNavigateProducts?.({ status: "review" })}
                >
                  去审核商品
                </button>
              }
              extra={
                pendingProducts.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="button button-secondary"
                      aria-expanded={showPending}
                      onClick={() => setShowPending((v) => !v)}
                    >
                      查看待审核商品（{pendingProducts.length} 件）
                    </button>
                    {showPending && (
                      <ul className="pending-list">
                        {pendingProducts.map((p) => (
                          <li key={p.id}>
                            <strong>{p.name}</strong>
                            <span>{p.sku}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )
              }
            />
          )}
          <div className="ai-tip">
            首版使用确定性模板，不调用 AI，也不虚构商品材质和认证。
          </div>
        </aside>
        <div className="builder-stage">
          <div className="builder-toolbar">
            <div>
              <strong>品牌门面实时交互预览</strong>
              <span className="scope-pill">静态部署包同源渲染</span>
            </div>
            <div className="builder-toolbar-center">
              <button
                type="button"
                className={!mobile ? "active" : ""}
                onClick={() => setMobile(false)}
              >
                桌面
              </button>
              <button
                type="button"
                className={mobile ? "active" : ""}
                onClick={() => setMobile(true)}
              >
                移动
              </button>
            </div>
          </div>
          <InteractiveStorefrontCanvas
            draft={draft}
            products={selectedProducts}
            mediaVersion={mediaVersion}
            mobile={mobile}
          />
          <div className="builder-footer">
            {siteActionsOpen ? (
              <>
                <span>本地快照：{siteReleases.length} 个版本</span>
                <button
                  className="button button-primary"
                  onClick={() => setCheck(true)}
                  disabled={!canPublish}
                >
                  发布前检查
                </button>
                <button
                  className="button button-secondary"
                  data-testid="export-static-site"
                  ref={exportTriggerRef}
                  onClick={startExport}
                >
                  导出静态站点
                </button>
                {cloudSession && siteId !== m2Model.DEFAULT_SITE_ID && (
                  <button
                    type="button"
                    className="button button-secondary"
                    data-testid="builder-cloud-publish"
                    onClick={cloudRelease}
                    disabled={
                      !canPublish ||
                      !source.generated ||
                      !selectedProducts.length ||
                      staleDraftProducts.length > 0 ||
                      cloudBusy
                    }
                  >
                    发布站点版本
                  </button>
                )}
              </>
            ) : (
              <>
                <span data-testid="builder-default-only-note">{SITE_DEFAULT_ONLY_NOTE}</span>
                {cloudSession && (
                  <button
                    type="button"
                    className="button button-primary"
                    data-testid="builder-cloud-publish"
                    onClick={cloudRelease}
                    disabled={
                      !canPublish ||
                      !source.generated ||
                      !selectedProducts.length ||
                      staleDraftProducts.length > 0 ||
                      cloudBusy
                    }
                  >
                    发布站点版本
                  </button>
                )}
              </>
            )}
          </div>
        </div>
        <aside className="builder-inspector">
          <div className="inspector-head">
            <strong>品牌视觉与门面内容</strong>
          </div>
          <div className="inspector-content">
            {[
              ["brand", "品牌名"],
              ["kicker", "小标题"],
              ["headline", "主标题"],
              ["description", "品牌描述"],
              ["cta", "按钮文案"],
            ].map(([key, label]) => (
              <label className="field-label" key={key}>
                {label}
                <textarea
                  disabled={!canEdit}
                  aria-label={label}
                  rows={key === "description" ? 4 : 2}
                  value={String(draft[key as keyof SiteDraft] ?? "")}
                  onChange={(e) =>
                    change(key as keyof SiteDraft, e.target.value)
                  }
                />
              </label>
            ))}

            <div className="inspector-group-head">
              <strong>视觉微调拨盘</strong>
            </div>

            <div className="field-label">
              <span>组件圆角风格</span>
              <div className="segmented-control" role="group" aria-label="组件圆角风格">
                {(
                  [
                    ["sharp", "直角画廊"],
                    ["soft", "柔和现代"],
                    ["pill", "圆润亲和"],
                  ] as const
                ).map(([val, text]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={(draft.radiusStyle ?? "soft") === val}
                    className={
                      (draft.radiusStyle ?? "soft") === val ? "active" : ""
                    }
                    onClick={() => setDraft({ ...draft, radiusStyle: val })}
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>

            <div className="field-label">
              <span>版式呼吸密度</span>
              <div className="segmented-control" role="group" aria-label="版式呼吸密度">
                {(
                  [
                    ["spacious", "舒展画册"],
                    ["balanced", "均衡标准"],
                    ["compact", "紧凑陈列"],
                  ] as const
                ).map(([val, text]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={(draft.density ?? "balanced") === val}
                    className={
                      (draft.density ?? "balanced") === val ? "active" : ""
                    }
                    onClick={() => setDraft({ ...draft, density: val })}
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>

            <div className="inspector-group-head">
              <strong>门面信任背书与政策区块（可选）</strong>
              <button
                type="button"
                className="thumb-action-link"
                onClick={() =>
                  setDraft({
                    ...draft,
                    trustBadges: [
                      "小批量工作室直发",
                      "48 小时内顺丰/DHL 发出",
                      "14 天无理由退换保障",
                    ],
                    brandStory:
                      draft.brandStory ||
                      `${draft.brand} 创立于独立设计工作室，坚持围绕可溯源自然材质与耐看比例打磨每一件日常器物。`,
                    faqItems:
                      draft.faqItems && draft.faqItems.length > 0
                        ? draft.faqItems
                        : [
                            {
                              q: "下单后多久发货？",
                              a: "现货商品均在 48 小时内完成质检并寄出，定制批次详见商品页说明。",
                            },
                            {
                              q: "如何申请退换货？",
                              a: "签收后 14 天内保持商品与包装完好即可联系客服免费办理退换。",
                            },
                          ],
                    shippingPolicy:
                      draft.shippingPolicy ||
                      "满 $120 免运费；支持全球主要地区追踪配送，签收 14 天内未使用商品支持退换。",
                  })
                }
              >
                一键填入完整门面预设
              </button>
            </div>

            <label className="field-label">
              信任卖点标签（逗号分隔，最多 4 项）
              <input
                disabled={!canEdit}
                type="text"
                aria-label="信任卖点标签"
                placeholder="例如：有机棉认证, 48h 发货, 14 天退换"
                value={(draft.trustBadges ?? []).join(", ")}
                onChange={(e) => {
                  const arr = e.target.value
                    .split(/[,，]/)
                    .map((s) => s.trim())
                    .filter(Boolean)
                    .slice(0, 4);
                  const next = { ...draft };
                  if (arr.length > 0) next.trustBadges = arr;
                  else delete next.trustBadges;
                  setDraft(next);
                }}
              />
            </label>

            <label className="field-label">
              品牌故事长文（#about 区块）
              <textarea
                disabled={!canEdit}
                aria-label="品牌故事长文"
                rows={3}
                placeholder="讲述工作室理念、材质标准与创作背景…"
                value={draft.brandStory ?? ""}
                onChange={(e) => {
                  const val = e.target.value;
                  const next = { ...draft };
                  if (val) next.brandStory = val;
                  else delete next.brandStory;
                  setDraft(next);
                }}
              />
            </label>

            <div className="field-label">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>FAQ 折叠问答（{(draft.faqItems ?? []).length} / 6）</span>
                {(draft.faqItems ?? []).length < 6 && (
                  <button
                    type="button"
                    className="thumb-action-link"
                    onClick={() => {
                      const nextFaqs: FaqItem[] = [
                        ...(draft.faqItems ?? []),
                        { q: "常见配送时效说明", a: "现货 48 小时内发出。" },
                      ];
                      setDraft({ ...draft, faqItems: nextFaqs });
                    }}
                  >
                    <Icon name="plus" size={14} />
                    添加问答
                  </button>
                )}
              </div>
              {(draft.faqItems ?? []).map((item, idx) => (
                <div key={idx} className="faq-editor-box">
                  <input
                    disabled={!canEdit}
                    type="text"
                    aria-label={`FAQ 问题 ${idx + 1}`}
                    value={item.q}
                    placeholder="问题标题"
                    onChange={(e) => {
                      const list = [...(draft.faqItems ?? [])];
                      list[idx] = { ...list[idx], q: e.target.value };
                      setDraft({ ...draft, faqItems: list });
                    }}
                  />
                  <textarea
                    disabled={!canEdit}
                    rows={2}
                    aria-label={`FAQ 回答 ${idx + 1}`}
                    value={item.a}
                    placeholder="回答内容"
                    onChange={(e) => {
                      const list = [...(draft.faqItems ?? [])];
                      list[idx] = { ...list[idx], a: e.target.value };
                      setDraft({ ...draft, faqItems: list });
                    }}
                  />
                  <button
                    type="button"
                    className="thumb-action-link"
                    onClick={() => {
                      const list = (draft.faqItems ?? []).filter(
                        (_, i) => i !== idx,
                      );
                      const next = { ...draft };
                      if (list.length > 0) next.faqItems = list;
                      else delete next.faqItems;
                      setDraft(next);
                    }}
                  >
                    移除此条
                  </button>
                </div>
              ))}
            </div>

            <label className="field-label">
              配送与退换政策（#policies 区块）
              <textarea
                disabled={!canEdit}
                aria-label="配送与退换政策"
                rows={2}
                placeholder="填写发货周期、包邮门槛与退换货规则…"
                value={draft.shippingPolicy ?? ""}
                onChange={(e) => {
                  const val = e.target.value;
                  const next = { ...draft };
                  if (val) next.shippingPolicy = val;
                  else delete next.shippingPolicy;
                  setDraft(next);
                }}
              />
            </label>

            <label className="field-label">
              外部线上店铺结算地址（可选，如 Shopify 店铺 URL）
              <input
                disabled={!canEdit}
                type="url"
                aria-label="外部线上店铺结算地址"
                placeholder="https://atelier-noma.myshopify.com"
                value={draft.externalStoreUrl ?? ""}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  const next = { ...draft };
                  if (val) next.externalStoreUrl = val;
                  else delete next.externalStoreUrl;
                  setDraft(next);
                }}
              />
            </label>
          </div>
        </aside>
      </div>

      {siteActionsOpen && (
      <section
        className="card release-history-card"
        aria-labelledby="release-history-heading"
        data-testid="release-history-panel"
      >
        <div className="card-heading release-history-head">
          <div>
            <div className="eyebrow">本地快照记录</div>
            <h2 id="release-history-heading">本地版本历史与差异恢复</h2>
            <p className="release-limit-note">
              最多保留 {RELEASES_STORAGE_LIMIT} 份本地快照（超出自动淘汰最旧版本，恢复保护副本不占配额）。商品目录较大时会自动精简快照占用空间。仅恢复浏览器内站点草稿，不涉及线上发布。
            </p>
          </div>
          <span className="step-label">共 {historyRows.length} 个版本</span>
        </div>

        {historyRows.length === 0 ? (
          <EmptyState
            className="release-empty"
            icon="layers"
            testId="release-empty"
            title="还没有保存过本地版本快照"
            description="先生成草稿并保存首个快照，即可随时对比和恢复。"
            action={
              <button
                type="button"
                className="button button-primary"
                onClick={() => {
                  if (siteId === m2Model.DEFAULT_SITE_ID && source.generated && selectedProducts.length > 0) {
                    setCheck(true);
                  } else if (selection.length > 0) {
                    submit();
                    setCheck(true);
                  } else {
                    onNavigateProducts?.({ status: "review" });
                  }
                }}
              >
                去保存首个快照
              </button>
            }
          />
        ) : (
          <div className="release-history-body">
            <ul className="release-list" aria-label="本地版本快照列表">
              {historyRows.map((row) => {
                const rel = row.snapshot;
                if (!rel) {
                  return (
                    <li
                      key={row.id}
                      className="release-row"
                      data-testid={`release-row-${row.version}`}
                    >
                      <div className="release-row-info">
                        <strong>版本 #{row.version}</strong>
                        <time
                          dateTime={row.createdAt}
                          title={runAbsoluteTime(row.createdAt)}
                          className="release-time"
                        >
                          {dateLabel(row.createdAt)}
                        </time>
                      </div>
                      <div className="release-row-actions">
                        <button
                          type="button"
                          className="button button-primary release-btn"
                          disabled={restoreBusy || !canRestore}
                          onClick={() => requestRestoreClick(row)}
                        >
                          恢复版本 #{row.version}
                        </button>
                      </div>
                    </li>
                  );
                }
                const isViewing = viewingRelease?.id === rel.id;
                return (
                  <li
                    key={rel.id}
                    className={`release-row ${isViewing ? "is-viewing" : ""}`}
                    data-testid={`release-row-${rel.version}`}
                  >
                    <div
                      className="release-row-info"
                      tabIndex={0}
                      role="button"
                      aria-label={`查看版本 #${rel.version} 快照，品牌 ${rel.site.brand}，含 ${rel.products.length} 件商品`}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setViewingReleaseId(isViewing ? null : rel.id);
                        }
                      }}
                      onClick={() =>
                        setViewingReleaseId(isViewing ? null : rel.id)
                      }
                    >
                      <strong>版本 #{rel.version}</strong>
                      <span className="release-meta">
                        品牌：{rel.site.brand} · 模板：{rel.site.template} ·{" "}
                        {rel.products.length} 件商品
                      </span>
                      <time
                        dateTime={rel.createdAt}
                        title={runAbsoluteTime(rel.createdAt)}
                        className="release-time"
                      >
                        {dateLabel(rel.createdAt)}
                      </time>
                    </div>
                    <div className="release-row-actions">
                      <button
                        type="button"
                        className="button button-secondary release-btn"
                        aria-pressed={isViewing}
                        onClick={() =>
                          setViewingReleaseId(isViewing ? null : rel.id)
                        }
                      >
                        {isViewing ? "收起快照" : `查看快照 #${rel.version}`}
                      </button>
                      <button
                        type="button"
                        className="button button-primary release-btn"
                        disabled={restoreBusy || !canRestore}
                        onClick={() => requestRestoreClick(row)}
                      >
                        恢复版本 #{rel.version}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            {viewingRelease && (
              <div
                className="release-readonly-preview"
                role="region"
                aria-label={`版本 #${viewingRelease.version} 只读快照预览`}
                data-testid="release-readonly-preview"
              >
                <div className="readonly-head">
                  <span className="status-chip status-neutral">只读</span>
                  <strong>
                    版本 #{viewingRelease.version} 快照内容（不可直接编辑）
                  </strong>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setViewingReleaseId(null)}
                  >
                    关闭只读视图
                  </button>
                </div>
                <dl className="readonly-fields">
                  <div>
                    <dt>品牌名</dt>
                    <dd>{viewingRelease.site.brand}</dd>
                  </div>
                  <div>
                    <dt>视觉模板</dt>
                    <dd>{viewingRelease.site.template}</dd>
                  </div>
                  <div>
                    <dt>主标题</dt>
                    <dd>{viewingRelease.site.headline}</dd>
                  </div>
                  <div>
                    <dt>按钮文案</dt>
                    <dd>{viewingRelease.site.cta}</dd>
                  </div>
                </dl>
                <ul className="readonly-products" aria-label="快照商品列表">
                  {viewingRelease.products.map((p) => (
                    <li key={p.id}>
                      {p.name}（{p.sku} · {money(p.priceCents)}）
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="release-diff-section" data-testid="release-diff-section">
              <h3>版本字段差异对比</h3>
              {siteReleases.length < 2 ? (
                <div
                  className="release-single-hint"
                  role="status"
                  data-testid="release-diff-single"
                >
                  <p>至少两个版本才能对比字段差异。</p>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setCheck(true)}
                  >
                    去保存新快照
                  </button>
                </div>
              ) : (
                <>
                  <div className="diff-selectors">
                    <label className="field-label">
                      基准版本（旧）
                      <select
                        aria-label="基准版本"
                        value={effectiveDiffBase?.id ?? ""}
                        onChange={(e) => setDiffBaseId(e.target.value)}
                      >
                        {siteReleases.map((r) => (
                          <option key={`base-${r.id}`} value={r.id}>
                            版本 #{r.version}（{r.site.brand}）
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field-label">
                      对比版本（新）
                      <select
                        aria-label="对比版本"
                        value={effectiveDiffTarget?.id ?? ""}
                        onChange={(e) => setDiffTargetId(e.target.value)}
                      >
                        {siteReleases.map((r) => (
                          <option key={`target-${r.id}`} value={r.id}>
                            版本 #{r.version}（{r.site.brand}）
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {activeDiff && (
                    <>
                      <p className="diff-counts" role="status">
                        对比版本 #{activeDiff.baseVersion} → #
                        {activeDiff.targetVersion}：~ 修改{" "}
                        {activeDiff.counts.modified} · + 新增{" "}
                        {activeDiff.counts.added} · - 缺失{" "}
                        {activeDiff.counts.removed} · = 相同{" "}
                        {activeDiff.counts.same}
                      </p>
                      <ul className="diff-item-list" aria-label="字段级差异列表">
                        {activeDiff.allItems.map((item) => {
                          const meta = diffStateMeta[item.state];
                          return (
                            <li
                              key={item.key}
                              className={`diff-item diff-${item.state}`}
                              data-diff-state={item.state}
                            >
                              <span className="diff-badge">
                                {meta.symbol} {meta.label}
                              </span>
                              <strong className="diff-field-label">
                                {item.label}
                              </strong>
                              <span className="diff-values">
                                {item.state === "modified"
                                  ? `${item.oldValue} → ${item.newValue}`
                                  : item.state === "added"
                                    ? `新增：${item.newValue}`
                                    : item.state === "removed"
                                      ? `移除：${item.oldValue}`
                                      : `${item.newValue}`}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </section>
      )}

      {restoreUnsavedTarget && (
        <ReleaseUnsavedModal
          onCancel={() => setRestoreUnsavedTarget(null)}
          onDiscardAndContinue={() => {
            const target = restoreUnsavedTarget;
            setRestoreUnsavedTarget(null);
            setDraft(source);
            setSelection(source.productIds);
            initiateRestore(target, state);
          }}
          onSaveAndContinue={() => {
            const target = restoreUnsavedTarget;
            setRestoreUnsavedTarget(null);
            const savedSite = {
              ...pendingSite,
              generated: true,
            };
            if (cloudSaving) {
              cloudSave(savedSite, () => {
                setDraft(savedSite);
                initiateRestore(target, withSiteDraft(state, siteId, savedSite));
              });
              return;
            }
            // U-11：保存失败（错误已由 App 提示）时不继续恢复流程。
            if (!onSave(savedSite)) return;
            setDraft(savedSite);
            initiateRestore(target, withSiteDraft(state, siteId, savedSite));
          }}
        />
      )}

      {restoreConfirmTarget && (
        <ReleaseRestoreConfirmDialog
          target={restoreConfirmTarget.snapshot ?? { version: restoreConfirmTarget.version }}
          busy={restoreBusy}
          onCancel={() => setRestoreConfirmTarget(null)}
          onConfirm={() => executeRestore(restoreConfirmTarget.id)}
        />
      )}

      {check && (
        <div className="form-modal">
          <div
            ref={checkDialogRef}
            className="card"
            role="dialog"
            aria-modal="true"
            aria-label="发布检查"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setCheck(false);
              }
            }}
          >
            <h2>发布前检查</h2>
            <p>只生成本地版本快照，不发布到公网。</p>
            <div className="check-group">
              <strong className="check-group-title">本地快照必检项</strong>
              <ul className="check-list">
                <li>
                  <span className="sr-only">{source.generated ? "已完成：" : "待处理："}</span>
                  <Icon name={source.generated ? "check" : "circle"} size={14} />
                  已保存站点草稿
                </li>
                <li>
                  <span className="sr-only">{selectedProducts.length && staleDraftProducts.length === 0 ? "已完成：" : "待处理："}</span>
                  <Icon
                    name={selectedProducts.length && staleDraftProducts.length === 0 ? "check" : "circle"}
                    size={14}
                  />
                  至少一个已审核商品
                  {staleDraftProducts.length > 0
                    ? `（有 ${staleDraftProducts.length} 件需重新审核）`
                    : ""}
                </li>
              </ul>
            </div>
            <div className="check-group check-group-info">
              <strong className="check-group-title">外部环境说明（不计入本地阻断）</strong>
              <ul className="check-list">
                <li>
                  <Icon name="circle" size={14} />
                  生产域名和 BusinessHub API 尚未连接
                </li>
              </ul>
            </div>
            <div className="modal-actions">
              <button
                className="button button-secondary"
                onClick={() => setCheck(false)}
              >
                取消
              </button>
              <button
                className="button button-primary"
                disabled={!siteActionsOpen || !source.generated || !selectedProducts.length || staleDraftProducts.length > 0 || !canPublish || cloudBusy}
                onClick={() => {
                  if (siteActionsOpen && canPublish) {
                    if (cloudSession) cloudRelease();
                    else onRelease();
                  }
                  setCheck(false);
                }}
              >
                确认保存本地快照
              </button>
            </div>
          </div>
        </div>
      )}
      {exportSuccess && (
        <div className="export-banner export-success" role="status" data-testid="export-success">
          <Icon name="check" size={16} />
          {exportSuccess}
        </div>
      )}
      {!exportOpen && exportErrorBar}
      {unsavedPrompt && (
        <div className="form-modal">
          <div
            className="card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-unsaved-title"
            tabIndex={-1}
            ref={exportModalRef}
            data-testid="export-unsaved-prompt"
          >
            <h2 id="export-unsaved-title">先保存草稿</h2>
            <p>当前草稿有未保存改动。静态导出以已保存草稿为准，请先保存后再导出。</p>
            {unsavedSaveError && (
              <p
                className="import-error"
                role="alert"
                data-testid="export-unsaved-error"
              >
                {unsavedSaveError}
              </p>
            )}
            <div className="modal-actions">
              <button
                className="button button-secondary"
                data-testid="export-unsaved-cancel"
                onClick={closeExport}
              >
                取消
              </button>
              <button
                className="button button-primary"
                data-testid="export-unsaved-save"
                onClick={saveAndExport}
              >
                保存草稿并继续
              </button>
            </div>
          </div>
        </div>
      )}
      {exportOpen && exportPreview && (
        <div className="form-modal">
          <div
            className="card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-summary-title"
            tabIndex={-1}
            ref={exportModalRef}
            data-testid="export-summary-modal"
          >
            <h2 id="export-summary-title">导出静态站点</h2>
            <p>生成部署无关的静态站点 zip（首页＋商品页＋CSS＋sitemap＋robots），不发布到公网。</p>
            <ul className="check-list">
              <li>品牌：{exportPreview.brand}</li>
              <li>模板：{exportPreview.template}</li>
              <li>商品：{exportPreview.productCount} 件</li>
              <li>
                图片：{exportPreview.imageCount} 张
                {exportPreview.missingImageCount > 0
                  ? `（缺失 ${exportPreview.missingImageCount} 张）`
                  : ""}
              </li>
              <li>版本：{exportPreview.versionLabel}</li>
            </ul>
            {exportPreview.missingImageCount > 0 && (
              <p className="export-warning" role="alert" data-testid="export-missing-images">
                <Icon name="alert" size={16} />
                {exportPreview.missingImageCount} 张图片文件缺失，导出将使用色块
              </p>
            )}
            {!exportUrlCheck.url && (
              <p className="export-warning" role="status">
                <Icon name="alert" size={16} />
                部署前需补全域名，sitemap 才会被搜索引擎识别（未达搜索引擎收录条件）
              </p>
            )}
            <label className="field-label">
              站点地址（可选，含协议与域名）
              <input
                type="text"
                data-testid="export-site-url"
                value={exportSiteUrl}
                placeholder="https://shop.example.com"
                onChange={(e) => setExportSiteUrl(e.target.value)}
                aria-describedby="export-site-url-hint"
              />
            </label>
            <span id="export-site-url-hint" className="export-hint">
              填写后 sitemap 与 robots 生成完整 URL；不填则用相对占位，部署前需补全域名。
            </span>
            {exportUrlCheck.error && (
              <p className="export-warning" role="alert">
                <Icon name="alert" size={16} />
                {exportUrlCheck.error}
              </p>
            )}
            {exportErrorBar}
            <div className="modal-actions">
              <button
                className="button button-secondary"
                data-testid="export-cancel"
                onClick={closeExport}
              >
                取消
              </button>
              <button
                className="button button-primary"
                data-testid="export-confirm"
                onClick={confirmExport}
                disabled={exportBusy || Boolean(exportUrlCheck.error)}
              >
                {exportBusy ? "导出中…" : "确认导出"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ===== O6 运行记录辅助（任务 #38，规格 businesshub-o6-automation-runbook.md）=====
// 时间以带时区 ISO 存储、浏览器本地时区展示：「刚刚」或 HH:mm，绝对时间放 tooltip。
function runRelativeTime(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "—";
  if (Date.now() - t < 60_000) return "刚刚";
  const d = new Date(t);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function runAbsoluteTime(iso: string | undefined): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "—";
  return new Date(t).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}
// 旧记录缺可选计数时显示「—」，不伪填 0（规格 §3）。
const runCount = (v: number | undefined) => (v === undefined ? "—" : String(v));

// WS1 slice 10b (P1-3 #4): echo at most 12 code points of the search query
// so the guidance line stays inside VS-COPY-04's 12–42 range (copy.md §2.2).
const NO_MATCH_QUERY_PREVIEW_CODEPOINTS = 12;
function noMatchGuidance(statusLabel: string, query: string): string {
  if (query === "") return `当前筛选：${statusLabel}，请调整条件或清除筛选。`;
  const codepoints = Array.from(query);
  const queryPreview =
    codepoints.length > NO_MATCH_QUERY_PREVIEW_CODEPOINTS
      ? `${codepoints.slice(0, NO_MATCH_QUERY_PREVIEW_CODEPOINTS).join("")}…`
      : query;
  return `当前筛选：${statusLabel} / 关键字「${queryPreview}」，请调整条件或清除筛选。`;
}

// WS1 slice 10b (P1-3 #7a): only the 3 seed workflow names fit VS-COPY-03;
// custom or blank imported names fall back to 运行巡检 (copy.md §2.4).
const CANONICAL_WORKFLOW_NAMES = new Set(["低库存检查", "商品内容检查", "发布就绪检查"]);
function runEnabledCta(name: string): string {
  return CANONICAL_WORKFLOW_NAMES.has(name) ? `运行「${name}」` : "运行巡检";
}

export function Flows({
  state,
  canReadSite,
  onRun,
  onToggle,
  onUpdateConfig,
  onAutoResolve,
  onNavigateCloud,
  runError,
  onDismissRunError,
  onOpenTasks,
  onImportBackup,
}: {
  state: StudioState;
  canReadSite?: (id: string) => boolean;
  onRun: (id: string) => void;
  onToggle: (id: string) => void;
  onUpdateConfig?: (
    id: "stock" | "content" | "readiness",
    patch: Partial<WorkflowConfig>,
  ) => void;
  onAutoResolve?: () => void;
  onNavigateCloud?: () => void;
  runError: { runId: string; workflowId: string; reason: string } | null;
  onDismissRunError: () => void;
  onOpenTasks: (run: Run) => void;
  /** Opens App's existing backup file picker (same flow as the topbar 导入备份). */
  onImportBackup?: () => void;
}) {
  const currentThreshold = getLowStockThreshold(state);
  const [thresholdInput, setThresholdInput] = useState<string>(
    String(currentThreshold),
  );
  useEffect(() => {
    setThresholdInput(String(currentThreshold));
  }, [currentThreshold]);
  const [expanded, setExpanded] = useState<string | null>(null);
  // 本地同步执行瞬时完成：用 ref 防止处理中重复点击（规格 §8），无运行中取消语义。
  const runningRef = useRef(false);
  const triggerRun = (id: string) => {
    if (runningRef.current) return;
    runningRef.current = true;
    try {
      onRun(id);
    } finally {
      runningRef.current = false;
    }
  };
  const firstEnabled = state.workflows.find((w) => w.enabled);
  const siteCount = canReadSite
    ? m2Model.listSites(state).filter((site) => !site.archived && canReadSite(site.id)).length
    : m2Model.countNonArchivedSites(state);
  return (
    <>
      <div className="page-header">
        <div>
          <div className="eyebrow">运营流程 · 可控规则引擎</div>
          <h1>运营自动化</h1>
          <p>
            <span>覆盖 {siteCount} 个启用站点</span><br />
            手动试运行即实际执行，将创建任务；同时支持自定义阈值、变更自动巡检、修复后自动核销与云端后台定时轮询。
          </p>
        </div>
        <div className="page-header-actions">
          {onAutoResolve && (
            <button
              type="button"
              className="button button-secondary"
              onClick={onAutoResolve}
            >
              一键核销已修复任务
            </button>
          )}
          {onNavigateCloud && (
            <button
              type="button"
              className="button button-secondary"
              onClick={onNavigateCloud}
            >
              配置云端后台定时巡检 →
            </button>
          )}
        </div>
      </div>
      {runError && (
        <div className="run-error-bar" role="alert">
          <div className="run-error-copy">
            <strong>自动化运行失败</strong>
            <span>{runError.reason}</span>
          </div>
          <div className="run-error-actions">
            <button
              className="button button-primary"
              onClick={() => triggerRun(runError.workflowId)}
            >
              重试
            </button>
            <button
              className="button button-secondary"
              onClick={() => setExpanded(runError.runId)}
            >
              查看详情
            </button>
            <button
              type="button"
              className="run-error-close"
              aria-label="关闭错误提示"
              onClick={onDismissRunError}
            >
              ×
            </button>
          </div>
        </div>
      )}
      <div className="automation-layout">
        <section className="card">
          <div className="card-heading">
            <h2>自动化流程</h2>
          </div>
          {state.workflows.map((f) => (
            <div className="automation-row automation-row-rich" key={f.id}>
              <div className="automation-copy">
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong>{f.name}</strong>
                  <span className="scope-pill">
                    {f.config?.autoRunOnChange ? "变更自动巡检已开启" : "手动或云端定时"}
                  </span>
                </div>
                <span>
                  {f.id === "stock"
                    ? stockRuleDescription(currentThreshold)
                    : f.description}
                </span>
                {onUpdateConfig && (
                  <div className="automation-config-inline">
                    {f.id === "stock" && (
                      <div className="threshold-inline-box">
                        <label htmlFor="low-stock-threshold-input">
                          低库存阈值：
                        </label>
                        <input
                          id="low-stock-threshold-input"
                          type="number"
                          min={1}
                          max={10000}
                          aria-label="低库存阈值"
                          value={thresholdInput}
                          onChange={(e) => setThresholdInput(e.target.value)}
                        />
                        <button
                          type="button"
                          className="button button-secondary"
                          onClick={() => {
                            const parsed = Math.max(
                              1,
                              Math.min(10000, Number(thresholdInput) || 10),
                            );
                            onUpdateConfig("stock", {
                              lowStockThreshold: parsed,
                            });
                          }}
                        >
                          保存阈值
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(f.config?.autoRunOnChange)}
                      className={`auto-run-switch ${f.config?.autoRunOnChange ? "is-on" : ""}`}
                      onClick={() =>
                        onUpdateConfig(f.id, {
                          autoRunOnChange: !f.config?.autoRunOnChange,
                        })
                      }
                    >
                      <Icon name={f.config?.autoRunOnChange ? "check" : "circle"} size={14} />
                      目录变更时自动巡检
                    </button>
                  </div>
                )}
              </div>
              <div className="automation-row-btns">
                <button
                  className="button button-secondary"
                  data-paused-toggle={f.enabled ? undefined : ""}
                  onClick={() => onToggle(f.id)}
                >
                  {f.enabled ? "暂停" : "启用"}
                </button>
                <button
                  className="button button-primary"
                  disabled={!f.enabled}
                  onClick={() => triggerRun(f.id)}
                >
                  试运行
                </button>
              </div>
            </div>
          ))}
        </section>
        <section className="card">
          <div className="card-heading">
            <h2>运行记录</h2>
            <span className="run-limit-note">
              本地保留最近 {RUNS_STORAGE_LIMIT} 条
              {state.runs.length > RUNS_DISPLAY_LIMIT
                ? ` · 仅显示最近 ${RUNS_DISPLAY_LIMIT} 条`
                : ""}
            </span>
          </div>
          {!state.runs.length ? (
            <EmptyState
              className="run-empty"
              icon="repeat"
              title="暂无运行记录"
              description={
                firstEnabled
                  ? "运行一个已启用流程开始巡检，这里会记录每次执行结果与生成任务。"
                  : state.workflows.length > 0
                    ? "先启用一个自动化流程后即可运行，这里会记录每次执行结果。"
                    : "当前没有可用自动化流程，导入含流程的备份后即可运行并记录结果。"
              }
              action={
                firstEnabled ? (
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => triggerRun(firstEnabled.id)}
                  >
                    {runEnabledCta(firstEnabled.name)}
                  </button>
                ) : state.workflows.length > 0 ? (
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => {
                      // 7b: hand focus to the first paused row's existing 启用 toggle.
                      const toggle = document.querySelector<HTMLButtonElement>(
                        "[data-paused-toggle]",
                      );
                      toggle?.scrollIntoView({ block: "center" });
                      toggle?.focus();
                    }}
                  >
                    选择流程
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => onImportBackup?.()}
                  >
                    导入备份
                  </button>
                )
              }
            />
          ) : (
            state.runs.slice(0, RUNS_DISPLAY_LIMIT).map((r) => {
              const failed = r.status === "failed";
              const deduped = r.dedupedCount ?? 0;
              const open = expanded === r.id;
              const summary = failed
                ? "运行失败"
                : r.createdTasks === 0
                  ? "无需处理，未新建任务"
                  : `新建 ${r.createdTasks} 项任务${
                      deduped > 0 ? ` · 跳过 ${deduped} 项重复` : ""
                    }`;
              return (
                <div
                  className={`run-row${failed ? " run-row-failed" : ""}`}
                  key={r.id}
                >
                  <div className="run-row-main">
                    <button
                      type="button"
                      className="run-expand"
                      aria-expanded={open}
                      aria-label={`展开运行详情：${r.title}`}
                      onClick={() => setExpanded(open ? null : r.id)}
                    >
                      <strong>{r.title}</strong>
                      {failed && (
                        <span className="run-failed-badge">运行失败</span>
                      )}
                    </button>
                    <time
                      dateTime={r.createdAt}
                      title={runAbsoluteTime(r.createdAt)}
                    >
                      {runRelativeTime(r.createdAt)}
                    </time>
                  </div>
                  <div className="run-row-summary">
                    <span>{summary}</span>
                    <span className="run-counts">
                      扫描 {runCount(r.scannedCount)} · 新建 {r.createdTasks} ·
                      跳过 {runCount(r.dedupedCount)} · 失败{" "}
                      {failed ? "—" : runCount(r.failedCount)}
                    </span>
                  </div>
                  {open && (
                    <div className="run-detail">
                      <dl>
                        <div>
                          <dt>开始</dt>
                          <dd>{runAbsoluteTime(r.createdAt)}</dd>
                        </div>
                        <div>
                          <dt>结束</dt>
                          <dd>{runAbsoluteTime(r.finishedAt)}</dd>
                        </div>
                        <div>
                          <dt>状态</dt>
                          <dd>{failed ? "运行失败" : "成功"}</dd>
                        </div>
                        {r.workflowId === "stock" && (
                          <div>
                            <dt>阈值</dt>
                            <dd>库存 &lt; {currentThreshold}</dd>
                          </div>
                        )}
                        {failed && r.failedReason && (
                          <div>
                            <dt>失败原因</dt>
                            <dd>{r.failedReason}</dd>
                          </div>
                        )}
                      </dl>
                      <div className="run-detail-actions">
                        {failed && (
                          <button
                            className="button button-secondary"
                            onClick={() => triggerRun(r.workflowId)}
                          >
                            重试
                          </button>
                        )}
                        {!failed && r.taskIds && r.taskIds.length > 0 && (
                          <button
                            className="button button-secondary"
                            onClick={() => onOpenTasks(r)}
                          >
                            查看生成的 {r.taskIds.length} 项任务
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      </div>
    </>
  );
}
// ===== O4 任务板（任务 #19，规格 businesshub-o4-collaboration-spec.md）=====
// 状态流转为显式动作：推进/退回/重开；done 终态，卡片本体点击/Enter 不产生隐式循环。
// 负责人为本地标注（非账号）；逾期仅展示标记。浮层满足 BL-09：首字段聚焦、焦点环闭、
// Esc 关闭回焦触发按钮、背景 inert＋锁滚动。

const taskColumns = ["todo", "doing", "done"] as const;

function taskCardLabel(task: Task): string {
  if (task.state === "todo")
    return `${task.title}，当前待处理，按 Enter 推进到进行中`;
  if (task.state === "doing")
    return `${task.title}，当前进行中，按 Enter 推进到已完成`;
  return `${task.title}，当前已完成`;
}

/** ISO 截止时间 → 浮层输入框展示值（本地时区 YYYY-MM-DD HH:mm）。 */
function dueAtToInput(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type TaskMetaPatch = {
  assignee?: string;
  dueAt?: string;
  description?: string;
};

export function resolveTaskJumpTarget(
  task: Task,
  state: StudioState,
  canReadSite?: (id: string) => boolean,
): { label: string; view: View; productSku?: string; siteId?: string } | null {
  const siteId = task.linkedSiteId || /^(?:readiness|listing):site:(.+)$/.exec(task.dedupeKey ?? "")?.[1];
  if (siteId) {
    if (!m2Model.findSite(state, siteId) || (canReadSite && !canReadSite(siteId))) return null;
    return { label: "前往关联站点", view: "site", siteId };
  }
  const pid =
    task.linkedProductId ??
    (task.dedupeKey?.startsWith("stock-") || task.dedupeKey?.startsWith("stock:")
      ? task.dedupeKey.slice(6)
      : task.dedupeKey?.startsWith("content-") ||
          task.dedupeKey?.startsWith("content:")
        ? task.dedupeKey.slice(8)
        : undefined);
  if (pid) {
    const prod = state.products.find((p) => p.id === pid);
    if (prod) {
      return {
        label: `去处理「${prod.name}」→`,
        view: "products",
        productSku: prod.sku,
      };
    }
  }
  if (
    task.linkedView === "site" ||
    task.dedupeKey === "readiness" ||
    task.dedupeKey === "readiness:site" ||
    task.dedupeKey?.startsWith("site-review-") ||
    task.source.includes("站点")
  ) {
    return { label: "前往门面工坊 →", view: "site" };
  }
  if (task.source.includes("审核")) {
    return { label: "前往商品目录 →", view: "products" };
  }
  return null;
}

export function Board({
  state,
  onCreateTask,
  onTransition,
  onUpdateMeta,
  canReadSite,
  onJumpToTarget,
  taskFilter,
  onClearTaskFilter,
}: {
  state: StudioState;
  onCreateTask: (input: TaskInput) => void;
  onTransition: (id: string, action: TaskTransition) => void;
  onUpdateMeta: (id: string, patch: TaskMetaPatch) => void;
  canReadSite?: (id: string) => boolean;
  onJumpToTarget?: (target: { view: View; productSku?: string; siteId?: string; opener?: string }) => void;
  taskFilter?: { runId: string; title: string; taskIds: string[] } | null;
  onClearTaskFilter?: () => void;
}) {
  const [modal, setModal] = useState<
    { mode: "create" } | { mode: "edit"; task: Task } | null
  >(null);
  const now = Date.now();
  return (
    <>
      <div className="page-header">
        <div>
          <div className="eyebrow">团队协作 · 任务看板</div>
          <h1>任务</h1>
          <p>
            用卡片上的按钮显式推进状态：待处理 → 进行中 →
            已完成；已完成为终态，可显式重开。
          </p>
        </div>
        <button
          className="button button-primary"
          onClick={() => setModal({ mode: "create" })}
        >
          <Icon name="plus" size={16} />
          新建任务
        </button>
      </div>
      {taskFilter && (
        <div className="board-filter-banner" role="status">
          <span>
            筛选：运行「{taskFilter.title}」生成的 {taskFilter.taskIds.length}{" "}
            项任务
          </span>
          <button
            className="button button-secondary"
            onClick={onClearTaskFilter}
          >
            清除筛选
          </button>
        </div>
      )}
      <div className="kanban-grid">
        {taskColumns.map((s) => {
          const list = state.tasks.filter(
            (t) =>
              t.state === s &&
              (!taskFilter || taskFilter.taskIds.includes(t.id)),
          );
          return (
            <section className="kanban-column" key={s}>
              <div className="kanban-column-head">
                <strong>{taskStateLabels[s]}</strong>
                <span>{list.length}</span>
              </div>
              <div className="kanban-tasks">
                {list.map((t) => {
                  const overdue =
                    t.state !== "done" &&
                    t.dueAt !== undefined &&
                    new Date(t.dueAt).getTime() < now;
                  return (
                    <article
                      className="kanban-task"
                      key={t.id}
                      tabIndex={0}
                      aria-label={taskCardLabel(t)}
                      onKeyDown={(event) => {
                        if (
                          event.key === "Enter" &&
                          event.target === event.currentTarget &&
                          t.state !== "done"
                        ) {
                          event.preventDefault();
                          onTransition(t.id, "advance");
                        }
                      }}
                    >
                      <div className="kanban-task-top">
                        <span
                          className={`priority-label priority-${t.priority === "high" ? "red" : "blue"}`}
                        >
                          {t.priority === "high" ? "高优先级" : "常规"}
                        </span>
                        <button
                          type="button"
                          className="kanban-edit"
                          aria-label={`编辑任务：${t.title}`}
                          onClick={() => setModal({ mode: "edit", task: t })}
                        >
                          编辑
                        </button>
                      </div>
                      <strong>{t.title}</strong>
                      <span className="kanban-meta">{t.source}</span>
                      <span className="kanban-meta">
                        负责人：{t.assignee ?? "未指派"}
                      </span>
                      {t.dueAt && (
                        <span className="kanban-meta">
                          截止：{dateLabel(t.dueAt)}
                          {overdue && (
                            <span className="task-overdue">已逾期</span>
                          )}
                        </span>
                      )}
                      {t.autoResolvedAt && (
                        <span className="kanban-meta" style={{ color: "var(--teal)" }}>
                          <Icon name="check" size={14} />
                          已由巡检自动核销（{dateLabel(t.autoResolvedAt)}）
                        </span>
                      )}
                      <div className="kanban-actions">
                        {(() => {
                          const jump =
                            onJumpToTarget && t.state !== "done"
                              ? resolveTaskJumpTarget(t, state, canReadSite)
                              : null;
                          return jump ? (
                            <button
                              type="button"
                              className="kanban-action kanban-jump-btn"
                              data-site-overview-opener={jump.siteId ? `task:${t.id}` : undefined}
                              onClick={() =>
                                onJumpToTarget?.({
                                  view: jump.view,
                                  productSku: jump.productSku,
                                  siteId: jump.siteId,
                                  opener: `task:${t.id}`,
                                })
                              }
                            >
                              {jump.label}
                            </button>
                          ) : null;
                        })()}
                        {t.state !== "done" && (
                          <button
                            type="button"
                            className="kanban-action"
                            aria-label={`推进任务：${t.title}`}
                            onClick={() => onTransition(t.id, "advance")}
                          >
                            推进
                          </button>
                        )}
                        {t.state === "doing" && (
                          <button
                            type="button"
                            className="kanban-action"
                            aria-label={`退回任务：${t.title}`}
                            onClick={() => onTransition(t.id, "back")}
                          >
                            退回
                          </button>
                        )}
                        {t.state === "done" && (
                          <button
                            type="button"
                            className="kanban-action"
                            aria-label={`重开任务：${t.title}`}
                            onClick={() => onTransition(t.id, "reopen")}
                          >
                            重开
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
                {list.length === 0 && (
                  <EmptyState
                    compact
                    className="kanban-empty"
                    title={`暂无${taskStateLabels[s]}任务`}
                    description="通过新建任务或自动化创建的任务均先进入待处理，推进卡片状态即可转入进行中或已完成。"
                    action={
                      <button
                        type="button"
                        className="kanban-add"
                        aria-label={`新建任务（${taskStateLabels[s]}列）`}
                        onClick={() => setModal({ mode: "create" })}
                      >
                        <Icon name="plus" size={14} />
                        新建任务
                      </button>
                    }
                  />
                )}
              </div>
            </section>
          );
        })}
      </div>
      {modal && (
        <TaskModal
          mode={modal.mode}
          task={modal.mode === "edit" ? modal.task : undefined}
          onClose={() => setModal(null)}
          onCreate={onCreateTask}
          onUpdate={onUpdateMeta}
        />
      )}
    </>
  );
}

function TaskModal({
  mode,
  task,
  onClose,
  onCreate,
  onUpdate,
}: {
  mode: "create" | "edit";
  task?: Task;
  onClose: () => void;
  onCreate: (input: TaskInput) => void;
  onUpdate: (id: string, patch: TaskMetaPatch) => void;
}) {
  const [title, setTitle] = useState(task?.title ?? "");
  const [assignee, setAssignee] = useState(task?.assignee ?? "");
  const [dueAt, setDueAt] = useState(dueAtToInput(task?.dueAt));
  const [description, setDescription] = useState(task?.description ?? "");
  const [errors, setErrors] = useState<{
    title?: string;
    assignee?: string;
    dueAt?: string;
    description?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  // 同一提交动作只执行一次（双击/回车连击防护，AC-O4-10）。
  const submittingRef = useRef(false);
  const initialDueInput = useRef(dueAtToInput(task?.dueAt));
  const dialogRef = useRef<HTMLFormElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const assigneeRef = useRef<HTMLInputElement>(null);
  const dueRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const shell = document.querySelector<HTMLElement>(".app-shell");
    shell?.setAttribute("inert", "");
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    (mode === "create" ? titleRef : assigneeRef).current?.focus();
    return () => {
      shell?.removeAttribute("inert");
      document.body.style.overflow = prevOverflow;
      previous?.focus();
    };
  }, [mode]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !dialog.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !dialog.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) return;
    const nextErrors: typeof errors = {};
    let parsedInput: TaskInput | null = null;
    if (mode === "create") {
      const parsed = taskInputSchema.safeParse({
        title,
        assignee: assignee || undefined,
        dueAt: dueAt || undefined,
        description: description || undefined,
      });
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const key = issue.path[0] as keyof typeof errors;
          if (key && !nextErrors[key]) nextErrors[key] = issue.message;
        }
      } else {
        parsedInput = parsed.data;
      }
    } else {
      if (assignee.trim().length > 40)
        nextErrors.assignee = "负责人最多 40 个字符";
      if (description.length > 1000)
        nextErrors.description = "描述最多 1000 个字符";
    }
    if (dueAt.trim()) {
      try {
        normalizeDueAt(dueAt);
      } catch (error) {
        nextErrors.dueAt =
          error instanceof Error ? error.message : "截止时间格式非法";
      }
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      if (nextErrors.title) titleRef.current?.focus();
      else if (nextErrors.assignee) assigneeRef.current?.focus();
      else if (nextErrors.dueAt) dueRef.current?.focus();
      else descRef.current?.focus();
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setErrors({});
    if (mode === "create" && parsedInput) {
      onCreate(parsedInput);
    } else if (mode === "edit" && task) {
      // 截止输入未改动时保留原 ISO 值，避免展示格式往返丢失精度。
      const duePatch =
        dueAt === initialDueInput.current && task.dueAt
          ? task.dueAt
          : dueAt.trim();
      onUpdate(task.id, { assignee, dueAt: duePatch, description });
    }
    onClose();
  };

  const label = mode === "create" ? "新建任务" : "编辑任务";
  return createPortal(
    <div className="form-modal">
      <form
        ref={dialogRef}
        className="card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-form-title"
        onSubmit={submit}
        onKeyDown={onKeyDown}
        noValidate
      >
        <div className="form-modal-head">
          <div>
            <h2 id="task-form-title">{label}</h2>
            <p>
              {mode === "create"
                ? "标题必填；负责人、截止时间与描述可选。"
                : `任务：${task?.title ?? ""}（标题与来源不可修改）`}
            </p>
          </div>
          <button
            type="button"
            className="form-modal-close"
            aria-label="关闭浮层"
            onClick={onClose}
          >
            <Icon name="x" size={16} />
          </button>
        </div>
        {mode === "create" && (
          <label className="field-label">
            任务标题
            <input
              ref={titleRef}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-invalid={errors.title ? true : undefined}
              aria-describedby={errors.title ? "task-title-error" : undefined}
              placeholder="例如：联系供应商补货"
            />
            {errors.title && (
              <span className="field-error" id="task-title-error" role="alert">
                {errors.title}
              </span>
            )}
          </label>
        )}
        <label className="field-label">
          负责人（本地标注）
          <input
            ref={assigneeRef}
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
            aria-invalid={errors.assignee ? true : undefined}
            aria-describedby={
              errors.assignee ? "task-assignee-error" : undefined
            }
            placeholder="留空表示未指派"
          />
          {errors.assignee && (
            <span
              className="field-error"
              id="task-assignee-error"
              role="alert"
            >
              {errors.assignee}
            </span>
          )}
        </label>
        <label className="field-label">
          截止时间
          <input
            ref={dueRef}
            value={dueAt}
            onChange={(e) => setDueAt(e.target.value)}
            aria-invalid={errors.dueAt ? true : undefined}
            aria-describedby={errors.dueAt ? "task-due-error" : undefined}
            placeholder="例如 2026-12-01 18:00，可只填日期"
          />
          {errors.dueAt && (
            <span className="field-error" id="task-due-error" role="alert">
              {errors.dueAt}
            </span>
          )}
        </label>
        <label className="field-label">
          描述
          <textarea
            ref={descRef}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={
              errors.description ? "task-desc-error" : undefined
            }
          />
          {errors.description && (
            <span className="field-error" id="task-desc-error" role="alert">
              {errors.description}
            </span>
          )}
        </label>
        <div className="modal-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
          >
            取消
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={submitting}
          >
            {mode === "create" ? "创建任务" : "保存修改"}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}


function ReleaseUnsavedModal({
  onCancel,
  onDiscardAndContinue,
  onSaveAndContinue,
}: {
  onCancel: () => void;
  onDiscardAndContinue: () => void;
  onSaveAndContinue: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const shell = document.querySelector<HTMLElement>(".app-shell");
    shell?.setAttribute("inert", "");
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    saveRef.current?.focus();
    return () => {
      shell?.removeAttribute("inert");
      document.body.style.overflow = prevOverflow;
      previous?.focus();
    };
  }, []);

  return createPortal(
    <div className="form-modal">
      <div
        ref={dialogRef}
        className="card"
        role="dialog"
        aria-modal="true"
        aria-label="未保存草稿提示"
        data-testid="restore-unsaved-modal"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
      >
        <h2>当前草稿有未保存改动</h2>
        <p>恢复历史快照会覆盖当前草稿，请选择先保存当前改动、放弃改动或取消操作。</p>
        <div className="modal-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={onCancel}
          >
            取消
          </button>
          <button
            type="button"
            className="button button-secondary"
            onClick={onDiscardAndContinue}
          >
            放弃改动并继续
          </button>
          <button
            ref={saveRef}
            type="button"
            className="button button-primary"
            onClick={onSaveAndContinue}
          >
            保存草稿并继续
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function ReleaseRestoreConfirmDialog({
  target,
  busy,
  onCancel,
  onConfirm,
}: {
  /** Role 1 r2 Item 2: a metadata-only server version carries no local site/products. */
  target: Pick<Release, "version"> & Partial<Pick<Release, "site" | "products">>;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const shell = document.querySelector<HTMLElement>(".app-shell");
    shell?.setAttribute("inert", "");
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    confirmRef.current?.focus();
    return () => {
      shell?.removeAttribute("inert");
      document.body.style.overflow = prevOverflow;
      previous?.focus();
    };
  }, []);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
      return;
    }
    if (event.key !== "Tab") return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !dialog.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !dialog.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div className="form-modal">
      <div
        ref={dialogRef}
        className="card release-restore-confirm"
        role="dialog"
        aria-modal="true"
        aria-label={`恢复本地版本 #${target.version} 确认`}
        data-testid="release-restore-confirm"
        onKeyDown={onKeyDown}
      >
        <h2>确认恢复本地版本 #{target.version}</h2>
        <ul className="check-list">
          <li>目标版本：#{target.version}</li>
          {target.site && <li>品牌名：{target.site.brand}</li>}
          {target.site && <li>视觉模板：{target.site.template}</li>}
          {target.products && <li>关联商品数：{target.products.length} 件</li>}
        </ul>
        <p className="confirm-impact">
          将覆盖当前站点草稿（含选择集），商品目录主数据不受影响；恢复前会自动保存当前草稿保护副本，且既有历史版本快照不会被修改或删除，恢复后会递增生成新版本快照（仅本地恢复，不涉及公网）。
        </p>
        <div className="modal-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={onCancel}
            disabled={busy}
          >
            取消
          </button>
          <button
            ref={confirmRef}
            type="button"
            className="button button-primary"
            data-testid="confirm-restore-btn"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? "恢复中…" : "确认恢复"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ===== M2-S7 Slice 2 (a1-converged.md L153): site directory, assortment,
// listing-source, manifest export and 站点概览 wiring. =====

type SiteFormState =
  | { mode: "create"; name: string; slug: string }
  | { mode: "edit"; siteId: string; name: string; slug: string };

const LISTING_SOURCE_CONTEXT: SiteErrorContext = { listingSource: true, managerOnly: true };

const newLocalSiteId = () =>
  `site-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

type HostedClient = ReturnType<typeof cloudSites.hostedSite>;
type HostedSnapshot = Awaited<ReturnType<HostedClient["environments"]>> &
  Awaited<ReturnType<HostedClient["domains"]>> & { expectedWorkspaceRevision: number; expectedSiteRevision: number };

type HostedWorkspaceProps = {
  session: CloudSession; siteId: string; dirty: boolean; editable: boolean;
  save: (signal: AbortSignal) => Promise<number | false>; discard: () => void;
};

export function HostedDisclosure(props: HostedWorkspaceProps) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}>
      {open ? "收起站点托管" : "展开站点托管"}
    </button>
    {open && <HostedWorkspace {...props} />}
  </>;
}

function HostedWorkspace({ session, siteId, dirty, save, discard, editable }: HostedWorkspaceProps) {
  siteRequestFence.noteScope({ accountId: session.user.id, tenantId: session.tenant.id, siteId });
  // React 18 StrictMode replays layout and passive cleanup while children remain mounted.
  useInsertionEffect(() => () => { siteRequestFence.noteScope(null); }, []);
  const [data, setData] = useState<HostedSnapshot>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [owner, setOwner] = useState(session);
  if (owner.token !== session.token) {
    setOwner(session);
    setData(undefined);
    setError("");
  }
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const ticket = siteRequestFence.begin();
    const client = cloudSites.hostedSite(session, siteId, { signal });
    void Promise.all([client.environments(), client.domains(), cloudSites.fetchWorkspace(session),
      fetchSiteDetail(session, siteId, { signal })]).then(([pair, domains, workspace, site]) => {
      if (signal.aborted || !siteRequestFence.isCurrent(ticket)) return;
      setData({ ...pair, ...domains, expectedWorkspaceRevision: workspace.revision, expectedSiteRevision: site.siteRevision });
    }).catch(reason => {
      if (signal.aborted || !siteRequestFence.isCurrent(ticket)) return;
      setError(formatHostedError(reason));
    });
    return () => controller.abort();
  }, [session, siteId, attempt]);
  // Hosted requests use the same-origin client. Release detail does not attest
  // historical preview verification or effective approvers. Keep review unavailable.
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return <section className="hosted-inspection" aria-label="站点托管">
    {editable && <HostedDomainSection session={session} siteId={siteId} />}
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p role="status">正在加载托管信息…</p>}
    <button type="button" disabled={!data && !error} onClick={() => {
      setData(undefined);
      setError("");
      setAttempt(n => n + 1);
    }}>刷新托管信息</button>
    {data && <HostedPublishingPanel session={session} siteId={siteId} environments={data.environments}
      trust={{ workbench: origin, api: origin, domains: data.domains }}
      labels={{ member: id => id === session.user.id ? session.user.displayName : undefined }}
      workspace={editable ? {
        dirty, saved: { expectedWorkspaceRevision: data.expectedWorkspaceRevision, expectedSiteRevision: data.expectedSiteRevision },
        discard: signal => { if (signal.aborted) return false; discard(); },
        save: async signal => {
          const expectedSiteRevision = await save(signal);
          if (!expectedSiteRevision || signal.aborted) return false;
          const { revision: expectedWorkspaceRevision } = await cloudSites.fetchWorkspace(session);
          if (signal.aborted) return false;
          const saved = { expectedWorkspaceRevision, expectedSiteRevision };
          setData(prev => prev ? { ...prev, ...saved } : prev);
          return saved;
        },
      } : undefined} />}
  </section>;
}

export function SiteWorkspace({
  state,
  focus,
  onCommit: commitState,
  onToast,
  onAddProducts,
  activeSiteId,
  onActiveSiteChange,
  pendingOrder,
  onPendingOrderChange: setPendingOrder,
  builderPending,
  onDiscardBuilder,
  buildDefaultSite,
  onFocusHandled,
  onReplaceBuilderPending,
  onReturnToOverview,
  cloudSession = null,
  cloudAccessDenied = false,
  onRefreshCloudAccess,
  onCloudSiteRevoked,
  cloudHydrationGate,
  sourceStatus = "ready",
  onReloadSource,
}: {
  sourceStatus?: "loading" | "ready" | "failed";
  onReloadSource?: () => Promise<void>;
  state: StudioState;
  /** Role 1 r4 Item 2: App's shared hydration gate; a standalone mount falls back to its own. */
  cloudHydrationGate?: CloudHydrationGate;
  /** linkedSiteId jump; a new nonce re-targets the active site. */
  focus?: { id: string; nonce: number; opener?: string } | null;
  onCommit: (next: StudioState) => boolean;
  onToast: (message: string) => void;
  /** Opens the ready-products catalog (fallback when nothing is left to add). */
  onAddProducts: () => void;
  /** R1#4: the active site and its unsaved edits live in App, shared with Builder. */
  activeSiteId: string;
  onActiveSiteChange: (siteId: string) => void;
  pendingOrder: string[] | null;
  onPendingOrderChange: (order: string[] | null) => void;
  builderPending: SiteDraft | null;
  /** Drops only the active site's Builder edits (Builder remounts from storage). */
  onDiscardBuilder: () => void;
  /** Legacy default-site save: generateSite + runEventDrivenWorkflows. */
  buildDefaultSite: (state: StudioState, draft: SiteDraft) => StudioState;
  onFocusHandled?: () => void;
  /** R1#4 r3: Add while Builder is dirty remounts Builder with the merged pending draft. */
  onReplaceBuilderPending: (next: SiteDraft) => void;
  /** R1#4 r3: a cancelled Overview jump returns to Overview and refocuses its opener. */
  onReturnToOverview?: (opener: string) => void;
  /** M2-S8: cloud site access from App; Slice 2c wires the per-site gating. */
  cloudSession?: CloudSession | null;
  cloudAccessDenied?: boolean;
  onRefreshCloudAccess?: () => Promise<void>;
  onCloudSiteRevoked?: (siteId: string) => void;
}) {
  const copy = SITE_WORKSPACE_COPY;
  const [addOpen, setAddOpen] = useState(false);
  const [addSelection, setAddSelection] = useState<string[]>([]);
  const addFirstRef = useRef<HTMLInputElement>(null);
  const [switchPrompt, setSwitchPrompt] = useState<SiteSwitchPrompt | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [form, setForm] = useState<SiteFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [cloudRetry, setCloudRetry] = useState<(() => void) | null>(null);
  const [sourcePending, setSourcePending] = useState(false);
  const [sourceFailed, setSourceFailed] = useState(false);
  const [vetoQuery, setVetoQuery] = useState("");
  const [sourceImport, setSourceImport] = useState(LISTING_SOURCE_IDLE);
  // R1#2 (A1 L35): a selected file is only staged; replacement waits for an
  // explicit confirmation validated against the then-current committed state.
  const [listingImport] = useState(() =>
    createListingSourceImport((view) => {
      setSourceImport(view);
      if (view.errorCode)
        setActionError(siteCommandErrorCopy(view.errorCode, LISTING_SOURCE_CONTEXT));
    }),
  );
  useEffect(() => {
    listingImport.mount();
    return () => listingImport.unmount();
  }, [listingImport]);
  const sourceInputRef = useRef<HTMLInputElement>(null);
  const formNameRef = useRef<HTMLInputElement>(null);
  const formId = useId();
  const nameId = useId();
  const slugId = useId();
  const viewKey = cloudSession ? cloudSiteViewKey(cloudSession) : null;
  const rows = useMemo(
    () => buildSiteDirectoryRows(state, new Date().toISOString(), { cloud: viewKey }),
    [state, viewKey],
  );
  const activeSite = activeSiteId?.trim() ? m2Model.findSite(state, activeSiteId) : undefined;
  const items = useMemo(
    () => buildAssortmentItems(state, activeSiteId, pendingOrder ?? undefined),
    [state, activeSiteId, pendingOrder],
  );
  const dirty = siteEditDirty({ builder: builderPending, order: pendingOrder });
  const now = () => new Date().toISOString();
  const revisionOf = (siteId: string) =>
    m2Model.findSiteMetadata(state, siteId)?.siteRevision ?? 0;
  // M2-S8 Slice 2c: per-site cloud gating; local mode (cloudSession null) is unchanged.
  const capsOf = (siteId: string) => cloudSiteCaps(cloudSession, state, siteId);
  const canManageTenant = !cloudSession || cloudSession.permissions.includes("tenant:manage");
  const activeCaps = capsOf(activeSiteId);
  // OQ-5=B: hidden or revoked sites never render; read-only rows keep the 只读 badge.
  const shownRows = cloudSession
    ? rows
        .filter((row) => capsOf(row.id)?.canReadSite)
        .map((row) => ({ ...row, readOnly: !capsOf(row.id)?.canEditSite }))
    : rows;
  const directoryDenied = Boolean(cloudSession) && (cloudAccessDenied || shownRows.length === 0);
  const activeVisible = !cloudSession || Boolean(activeCaps?.canReadSite);
  // M2-S8 Round 3 item 4 (A1 L123): a manifest answer that arrives after a scope, account,
  // tenant, site or visibility change is discarded.
  const manifestSeq = useRef(0);
  const scopeEpoch = useRef(0);
  /** Role 1 r4 Item 2: App's shared gate orders App and confirmSource hydrations together. */
  const localHydrationGate = useRef(createCloudHydrationGate()).current;
  const hydrationGate = cloudHydrationGate ?? localHydrationGate;
  const manifestScope = cloudSession
    ? [
        cloudSession.token,
        cloudSession.tenant.id,
        (cloudSession.user as { id?: string }).id ?? "",
        activeSiteId,
        directoryDenied ? "denied" : "visible",
        shownRows.map((row) => row.id).join(","),
        // Round 4 item 2: tenant role, permissions and every server grant (incl. server-only sites).
        cloudSession.role,
        [...cloudSession.permissions].sort().join(","),
        cloudSession.siteRoles === undefined
          ? "unset"
          : [...cloudSession.siteRoles]
              .map((g) => `${g.siteId}:${g.role ?? ""}:${[...g.permissions].sort().join(",")}`)
              .sort()
              .join(";"),
      ].join("|")
    : "local";
  useEffect(() => {
    setSourcePending(false);
    setSourceFailed(false);
    setVetoQuery("");
    listingImport.cancel();
    setCloudRetry(null);
  }, [manifestScope, listingImport]);
  // Invalidate late responses synchronously, before passive effects run.
  const manifestScopeRef = useRef(manifestScope);
  if (manifestScopeRef.current !== manifestScope) {
    manifestScopeRef.current = manifestScope;
    manifestSeq.current += 1;
    scopeEpoch.current += 1;
  }
  useEffect(
    () => () => {
      manifestSeq.current += 1;
      scopeEpoch.current += 1;
    },
    [],
  );
  // M2-S8b F1: cloud site writes go to the server first; the answer is folded into the
  // latest committed state only when the scope did not change while it was in flight.
  const stateRef = useRef(state);
  stateRef.current = state;
  const onCommit = (next: StudioState): boolean => {
    const previous = stateRef.current.listingSource;
    if (!commitState(next)) return false;
    preserveSourceDetails(previous, next.listingSource, viewKey);
    return true;
  };
  const cloudSiteWrite = (
    siteId: string,
    call: (session: CloudSession) => Promise<ServerSiteAnswer>,
    handlers: { onApplied?: () => void; onError?: (message: string) => void } = {},
  ): boolean => {
    const session = cloudSession;
    if (!session) return false;
    const attempt = () => {
      const epoch = scopeEpoch.current;
      setCloudRetry(null);
      call(session)
        .then((answer) => {
          if (epoch !== scopeEpoch.current) return;
          const folded = applyServerSite(stateRef.current, answer, now(), cloudSiteViewKey(session));
          if (!onCommit(folded)) return;
          // Role 2 r1 R5: a second write before the parent re-renders folds onto this answer.
          stateRef.current = folded;
          setActionError(null);
          handlers.onApplied?.();
        })
        .catch((err: unknown) => {
          if (epoch !== scopeEpoch.current) return;
          const view = formatCloudRoleError(err, "site");
          if (handlers.onError) handlers.onError(view.message);
          else setActionError(view.message);
          setCloudRetry(() => (view.canRetry ? attempt : null));
          if (siteId && cloudSiteRevoked(err, view)) onCloudSiteRevoked?.(siteId);
        });
    };
    attempt();
    return true;
  };
  // A mixed user (read-only A + editable/operator B) is never locked out of B.
  const panelReadOnly = Boolean(
    cloudSession &&
      !canManageTenant &&
      shownRows.length > 0 &&
      shownRows.every((row) => row.readOnly) &&
      !shownRows.some((row) => capsOf(row.id)?.canManageListing),
  );
  const refuse = (action: "grant" | "site") => {
    setActionError(formatCloudRoleError({ code: "PERMISSION_DENIED" }, action).message);
  };
  /** Server first, then the local projection; failures offer explicit refresh / retry only. */
  const cloudListing = (
    siteId: string,
    call: (session: CloudSession) => Promise<ServerSiteAnswer>,
    local: () => boolean,
  ) => {
    const session = cloudSession;
    if (!session) {
      local();
      return;
    }
    // M2-S8b Slice 1d: the server answer (or GET /sites/:id when it lacks site/draft) is the
    // directory truth; nothing is recomputed locally, and a stale-scope answer is dropped.
    const attempt = () => {
      const epoch = scopeEpoch.current;
      setCloudRetry(null);
      call(session)
        .then((answer) =>
          answer.site && answer.draft ? answer : fetchSiteDetail(session, siteId),
        )
        .then((answer) => {
          if (epoch !== scopeEpoch.current) return;
          const folded = applyServerSite(stateRef.current, answer, now(), cloudSiteViewKey(session));
          if (!onCommit(folded)) return;
          stateRef.current = folded;
          setActionError(null);
        })
        .catch((err: unknown) => {
          if (epoch !== scopeEpoch.current) return;
          const view = formatCloudRoleError(err, "site");
          setActionError(view.message);
          setCloudRetry(() => (view.canRetry ? attempt : null));
          if (cloudSiteRevoked(err, view)) onCloudSiteRevoked?.(siteId);
        });
    };
    attempt();
  };
  /** M2-S8 Round 2 item 2: the only way a failed cloud listing call runs again (never automatic). */
  const retryCloudListing = () => {
    const retry = cloudRetry;
    if (!retry) return;
    setActionError(null);
    setCloudRetry(null);
    retry();
  };

  const run = (result: m2Store.SiteCommandResult, context: SiteErrorContext = {}): boolean => {
    if (!result.ok) {
      setActionError(siteCommandErrorCopy(result.code, context));
      return false;
    }
    if (!onCommit(result.state)) return false;
    setActionError(null);
    return true;
  };

  const switchTo = (siteId: string) => {
    // Discard / clean switch: drop only the current site's unsaved edits.
    setPendingOrder(null);
    onDiscardBuilder();
    onActiveSiteChange(siteId);
  };
  const requestSwitch = (targetId: string, origin = SITE_SWITCH_FROM_DIRECTORY) => {
    const decision = siteSwitchDecision(activeSiteId, targetId, dirty);
    if (decision === "switch") switchTo(targetId);
    else if (decision === "prompt") setSwitchPrompt({ target: targetId, origin });
  };

  const sectionRef = useRef<HTMLElement>(null);
  const focusNonce = focus?.nonce;
  useEffect(() => {
    if (!focus) return;
    requestSwitch(
      focus.id,
      focus.opener ? { kind: "overview", opener: focus.opener } : SITE_SWITCH_FROM_DIRECTORY,
    );
    onFocusHandled?.();
    // The workspace renders below <Builder>, so bring a jump target into view
    // (optional-call guarded: jsdom has no scrollIntoView).
    sectionRef.current?.scrollIntoView?.({ block: "start" });
    // Only a new jump request (nonce) re-targets the active site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusNonce]);

  // M2-S8b Slice 1c: a cloud save PATCHes the staged draft (order plus Builder edits) at the
  // live server revision; pending edits clear only after the server answer is folded in.
  const stageSiteDraft = (siteId: string): { draft: SiteDraft | null; errorCode?: string } => {
    const box: { state: StudioState | null } = { state: null };
    const result = saveSiteEdits(
      state,
      siteId,
      { builder: builderPending, order: pendingOrder },
      (next) => {
        box.state = next;
        return true;
      },
      now(),
      buildDefaultSite,
    );
    if (!result.ok) return { draft: null, errorCode: result.errorCode ?? undefined };
    return { draft: box.state ? siteBuilderSource(box.state, siteId) : null };
  };
  const cloudSaveOrder = (onSaved: () => void): void => {
    if (!activeSite) return;
    const siteId = activeSite.id;
    const staged = stageSiteDraft(siteId);
    const draft = staged.draft;
    if (!draft) {
      if (staged.errorCode) setActionError(siteCommandErrorCopy(staged.errorCode));
      return;
    }
    cloudSiteWrite(siteId, (session) => patchCloudSiteDraft(session, siteId, draft), {
      onApplied: () => {
        setPendingOrder(null);
        onDiscardBuilder();
        onSaved();
      },
    });
  };

  const saveOrder = (): boolean => {
    if (!dirty || !activeSite) return true;
    if (cloudSession) {
      cloudSaveOrder(() => undefined);
      return false;
    }
    // R1#3/R1#4: onCommit is App's commitPersistFirst; Builder edits and the
    // pending order go out in one commit. On refusal studio and both pending
    // edits stay untouched for a retry, and the switch does not happen.
    const result = saveSiteEdits(
      state,
      activeSite.id,
      { builder: builderPending, order: pendingOrder },
      onCommit,
      now(),
      buildDefaultSite,
    );
    if (!result.ok) {
      if (result.errorCode) setActionError(siteCommandErrorCopy(result.errorCode));
      return false;
    }
    setPendingOrder(null);
    onDiscardBuilder();
    setActionError(null);
    return true;
  };

  // R1#4 r3: Save / Discard / Cancel of the dirty-switch prompt (directory or Overview).
  const resolvePrompt = (choice: SiteSwitchChoice) => {
    if (!switchPrompt) return;
    if (cloudSession && choice === "save" && dirty) {
      const prompt = switchPrompt;
      cloudSaveOrder(() => {
        const done = resolveSiteSwitch("discard", {
          state: stateRef.current,
          activeSiteId,
          session: { builder: null, order: null },
          prompt,
          onCommit,
          now: now(),
          buildDefault: buildDefaultSite,
        });
        if (!done.ok) return;
        setSwitchPrompt(null);
        if (done.activeSiteId !== activeSiteId) {
          switchTo(done.activeSiteId);
          setActionError(null);
        }
        if (done.returnToOverview) onReturnToOverview?.(done.returnToOverview);
      });
      return;
    }
    const result = resolveSiteSwitch(choice, {
      state,
      activeSiteId,
      session: { builder: builderPending, order: pendingOrder },
      prompt: switchPrompt,
      onCommit,
      now: now(),
      buildDefault: buildDefaultSite,
    });
    if (!result.ok) {
      if (result.errorCode) setActionError(siteCommandErrorCopy(result.errorCode));
      return;
    }
    setSwitchPrompt(null);
    if (result.activeSiteId !== activeSiteId) {
      switchTo(result.activeSiteId);
      setActionError(null);
    }
    if (result.returnToOverview) onReturnToOverview?.(result.returnToOverview);
  };

  const submitForm = (event: FormEvent) => {
    event.preventDefault();
    if (!form) return;
    if (cloudSession) {
      const name = form.name.trim();
      const slug = form.slug.trim();
      // Errors keep the form (and its input) open for a retry.
      const done = {
        onApplied: () => {
          setForm(null);
          setFormError(null);
        },
        onError: (message: string) => setFormError(message),
      };
      if (form.mode === "create") {
        if (!canManageTenant) {
          refuse("grant");
          return;
        }
        cloudSiteWrite(
          "",
          (session) => createCloudSite(session, slug ? { name, slug } : { name }),
          done,
        );
        return;
      }
      const siteId = form.siteId;
      if (!capsOf(siteId)?.canEditSite) {
        refuse("site");
        return;
      }
      cloudSiteWrite(
        siteId,
        (session) =>
          withServerSiteRevision(session, siteId, (expectedRevision) =>
            cloudSites.patchSiteOnServer(session, siteId, { ...editPatchBody(stateRef.current, siteId, name, slug), expectedRevision }),
          ),
        done,
      );
      return;
    }
    const result =
      form.mode === "create"
        ? m2Store.createLocalSite(
            state,
            {
              id: newLocalSiteId(),
              slug: form.slug.trim(),
              name: form.name.trim(),
              draft: { ...structuredClone(state.site), productIds: [], generated: false },
            },
            now(),
          )
        : renameLocalSite(state, form.siteId, { name: form.name, slug: form.slug }, now());
    if (!result.ok) {
      setFormError(siteCommandErrorCopy(result.code, { managerOnly: form.mode === "create" }));
      return;
    }
    if (!onCommit(result.state)) return;
    setForm(null);
    setFormError(null);
    setActionError(null);
  };

  const onSourceFile = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    const epoch = scopeEpoch.current;
    setSourcePending(true);
    void listingImport.select(file).finally(() => {
      if (epoch === scopeEpoch.current) setSourcePending(false);
    });
  };

  const confirmSource = () => {
    if (!canManageTenant) return;
    const at = now();
    const session = cloudSession;
    if (session) {
      // M2-S8b Slice 1d: the validated staged source is PUT first; local state changes only
      // with the server answer, then sites re-hydrate so vetoes/recoveries show at once.
      const staged: { next: StudioState | null } = { next: null };
      const parsed = listingImport.confirm(
        state,
        (next) => {
          staged.next = next;
          return true;
        },
        at,
      );
      const source = staged.next?.listingSource;
      if (!parsed?.ok || !source) return;
      const attempt = () => {
        const epoch = scopeEpoch.current;
        let ticket: number | null = null;
        setCloudRetry(null);
        setSourcePending(true);
        setSourceFailed(false);
        cloudSites
          .putListingSourceOnServer(session, source)
          .then((answer) => {
            if (epoch !== scopeEpoch.current) return;
            const folded = applyServerListingSource(stateRef.current, answer, source);
            if (!onCommit(folded)) return;
            stateRef.current = folded;
            setActionError(null);

            const mine = hydrationGate.issue();
            ticket = mine;
            return hydrateCloudSites(session, () => stateRef.current, now()).then(({ state: next, publishViews }) => {
              // Role 1 r4 Item 2: a newer App or confirmSource hydration (shared ticket) wins.
              if (epoch !== scopeEpoch.current || !hydrationGate.isLatest(mine)) return;
              publishViews();
              if (next !== stateRef.current && onCommit(next)) stateRef.current = next;
              // PUT acknowledges a revision only. GET supplies the accepted actor and UTC time.
              return onReloadSource?.();
            });
          })
          .catch((err: unknown) => {
            if (epoch !== scopeEpoch.current || (ticket !== null && !hydrationGate.isLatest(ticket))) return;
            const view = formatCloudRoleError(err, "site");
            setActionError(view.message);
            setSourceFailed(view.canRetry);
            setCloudRetry(() => (view.canRetry ? attempt : null));
          })
          .finally(() => {
            if (epoch === scopeEpoch.current) setSourcePending(false);
          });
      };
      attempt();
      return;
    }
    // `state` is this render's committed studio, not the one at file selection.
    const result = listingImport.confirm(state, (next) => {
      if (!onCommit(next)) return false;
      if (next.listingSource && next.listingSource !== state.listingSource) {
        sourceDetails.set(next.listingSource, { scope: null, by: "本地用户", at });
      }
      return true;
    }, at);
    if (!result?.ok) return;
    setActionError(null);
    setVetoQuery("");
  };

  const downloadManifest = (bytes: string, count: number) => {
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = SITES_INDEX_FILENAME;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onToast(count === 0 ? copy.exportManifestEmpty : copy.exportManifestSuccess(count));
  };
  const exportManifest = () => {
    const session = cloudSession;
    if (!session) {
      const manifest = buildSitesIndexManifest(state, now());
      downloadManifest(serializeSitesIndex(manifest), manifest.sites.length);
      return;
    }
    if (directoryDenied) return;
    const seq = ++manifestSeq.current;
    fetchSiteManifestOnServer(session, { download: true })
      .then(({ bytes, manifest }) => {
        if (seq !== manifestSeq.current) return;
        const sites = (manifest as { sites?: unknown } | null)?.sites;
        downloadManifest(bytes, Array.isArray(sites) ? sites.length : 0);
      })
      .catch((err: unknown) => {
        if (seq !== manifestSeq.current) return;
        const view = formatCloudRoleError(err, "site");
        setActionError(view.message);
        if (cloudSiteRevoked(err, view)) onCloudSiteRevoked?.(activeSiteId);
      });
  };

  const unassigned = activeSite
    ? unassignedReadyProductIds(state, activeSite.id, builderPending?.productIds).flatMap((id) => {
        const product = state.products.find((p) => p.id === id);
        return product ? [product] : [];
      })
    : [];
  // R1#4: Add binds to the active site; the filtered catalog is the fallback.
  const openAdd = () => {
    if (!unassigned.length) {
      onAddProducts();
      return;
    }
    setAddSelection([]);
    setAddOpen(true);
  };
  const confirmAdd = () => {
    if (!activeSite) return;
    if (builderPending) {
      // R1#4 r3: keep the unsaved heading/selection; Add joins the pending session.
      const merged = addReadyProductsToSession(
        state,
        activeSite.id,
        { builder: builderPending, order: pendingOrder },
        addSelection,
      );
      if (!merged.ok) {
        setActionError(siteCommandErrorCopy(merged.code));
        return;
      }
      if (merged.session.builder) onReplaceBuilderPending(merged.session.builder);
      setPendingOrder(merged.session.order);
      setActionError(null);
    } else if (!run(addReadyProductsToSite(state, activeSite.id, addSelection, now()))) return;
    setAddOpen(false);
    setAddSelection([]);
  };

  const openEdit = (siteId: string) => {
    const row = rows.find((r) => r.id === siteId);
    if (!row || (cloudSession && !capsOf(siteId)?.canEditSite)) return;
    setFormError(null);
    setForm({ mode: "edit", siteId, name: siteEditFormName(state, siteId), slug: row.slug });
  };

  const sourceBusy = sourcePending || sourceStatus === "loading";
  const sourceStageHint = useStageHint(sourceBusy);
  const source = state.listingSource;
  const savedDetails = source ? sourceDetails.get(source) : undefined;
  const details = savedDetails?.scope === viewKey ? savedDetails : undefined;
  const upload = (
    <button
      type="button"
      className="button button-secondary"
      disabled={sourceBusy}
      onClick={() => sourceInputRef.current?.click()}
    >
      <BusyLabel busy={sourceBusy} idle={copy.replaceSource} active="校验并替换中…" />
    </button>
  );
  const vetoIds = new Set(source?.sites.filter((item) => !item.allowListing).map((item) => item.siteId));
  const vetoes = shownRows.filter((row) => vetoIds.has(row.id));
  const matches = vetoes.filter((row) => row.name.toLowerCase().includes(vetoQuery.trim().toLowerCase()));
  const sourceError = sourceFailed || sourceStatus === "failed";
  return (
    <section ref={sectionRef} className="m2-site-workspace" data-testid="site-workspace">
      <div className="m2-site-toolbar">
        {(!cloudSession || !directoryDenied) && (
          <button
            type="button"
            className="button button-secondary"
            data-testid="site-manifest-export"
            onClick={exportManifest}
          >
            {copy.exportManifest}
          </button>
        )}
        {canManageTenant && (
          <>
            {(source || sourceBusy || sourceError) && upload}
            <input
              ref={sourceInputRef}
              type="file"
              accept="application/json,.json"
              hidden
              data-testid="listing-source-input"
              onChange={onSourceFile}
            />
          </>
        )}
      </div>
      {!canManageTenant && (
        <div className="m2-site-caption" role="note" data-testid="listing-source-denied">
          <strong>{CLOUD_SITE_DENIED_COPY.sourceDeniedTitle}</strong>
          <p>{CLOUD_SITE_DENIED_COPY.sourceDeniedBody}</p>
          <p>{CLOUD_SITE_DENIED_COPY.sourceDeniedAction}</p>
        </div>
      )}
      <p className="m2-site-caption">{copy.manifestScope}</p>
      {canManageTenant && (
        <section aria-label="商户收录数据源" data-testid="listing-source-panel">
          {sourceStageHint && (
            <p className="field-hint" role="status">
              正在校验数据源格式与站点收录规则，请稍候。
            </p>
          )}
          {sourceBusy ? <SkeletonRegion /> : sourceError ? (
            <div role="alert">
              <strong>数据源加载或提交失败</strong>
              <p>暂时无法读取或替换商户收录数据源，上一版已生效快照与站点草稿均未受影响。</p>
              <button type="button" className="button button-secondary" onClick={() => {
                setSourceFailed(false);
                setActionError(null);
                setCloudRetry(null);
                void onReloadSource?.();
              }}>重新加载</button>
            </div>
          ) : !source ? (
            <EmptyState
              title={
                <>
                  <span className="empty-state-icon" aria-hidden="true"><Icon name="upload" size={20} /></span>
                  尚未上传收录数据源
                </>
              }
              description="上传商户 UTF-8 JSON 数据源后，系统将按配置生效禁收规则并每 15 分钟自动对账。"
              action={upload}
            />
          ) : null}
          {!sourceBusy && source && (!cloudSession || details || sourceStatus === "ready") && (
            <p className="m2-site-provenance" role="status">
              {copy.sourceProvenance(source.revision, details?.by ?? (cloudSession ? "租户管理员" : "本地用户"), details?.at ?? "—")}
            </p>
          )}
          {!sourceBusy && !sourceError && vetoes.length > 0 && (
            <>
              <label className="m2-field">
                搜索禁收站点
                <input type="search" value={vetoQuery} onChange={(event) => setVetoQuery(event.target.value)} />
              </label>
              {matches.length ? (
                <ul className="m2-site-provenance" aria-label="禁收记录">{matches.map((row) => <li key={row.id}>{row.name}</li>)}</ul>
              ) : (
                <EmptyState
                  compact
                  icon="layers"
                  title="未找到匹配的禁收记录"
                  description="当前搜索或筛选条件下没有匹配的站点禁收记录，请调整条件后查看。"
                  action={<button type="button" className="button button-secondary" onClick={() => setVetoQuery("")}>清空筛选条件</button>}
                />
              )}
            </>
          )}
        </section>
      )}
      <SiteDirectoryPanel
        rows={shownRows}
        status={directoryDenied ? "denied" : "ready"}
        readOnly={panelReadOnly}
        activeSiteId={activeSiteId}
        permissions={
          cloudSession
            ? {
                canCreate: canManageTenant,
                canManageLifecycle: canManageTenant,
                canManageListing: shownRows.some((row) => capsOf(row.id)?.canManageListing),
              }
            : { canCreate: true, canManageLifecycle: true, canManageListing: true }
        }
        canManageListingFor={
          cloudSession ? (id) => Boolean(capsOf(id)?.canManageListing) : undefined
        }
        actionError={actionError}
        onRefresh={() => {
          setActionError(null);
          setCloudRetry(null);
          if (cloudSession) void onRefreshCloudAccess?.();
        }}
        onRetry={retryCloudListing}
        onCreate={() => {
          if (!canManageTenant) {
            refuse("grant");
            return;
          }
          setFormError(null);
          setForm({ mode: "create", name: "", slug: "" });
        }}
        onEdit={openEdit}
        onSwitch={(id) => requestSwitch(id)}
        onArchive={(id) => {
          if (!canManageTenant) {
            refuse("grant");
            return;
          }
          if (
            cloudSiteWrite(id, (session) =>
              withServerSiteRevision(session, id, (revision) =>
                cloudSites.archiveSiteOnServer(session, id, revision),
              ),
            )
          )
            return;
          run(m2Store.archiveLocalSite(state, id, now()), { managerOnly: true });
        }}
        onRestore={(id) => {
          if (!canManageTenant) {
            refuse("grant");
            return;
          }
          if (
            cloudSiteWrite(id, (session) =>
              withServerSiteRevision(session, id, (revision) =>
                cloudSites.restoreSiteOnServer(session, id, revision),
              ),
            )
          )
            return;
          run(m2Store.restoreLocalSite(state, id, now()), { managerOnly: true });
        }}
        onDelist={(id) => {
          if (cloudSession && !capsOf(id)?.canManageListing) {
            refuse("site");
            return;
          }
          cloudListing(
            id,
            (session) =>
              withServerSiteRevision(session, id, (revision) =>
                delistSiteOnServer(session, id, revision),
              ),
            () => run(m2Store.delistLocalSite(state, id, revisionOf(id), now())),
          );
        }}
        onRelist={(id, body) => {
          if (cloudSession && !capsOf(id)?.canManageListing) {
            refuse("site");
            return;
          }
          cloudListing(
            id,
            (session) =>
              withServerSiteRevision(session, id, (revision) =>
                relistSiteOnServer(session, id, revision, { confirm: true }),
              ),
            () =>
              run(
                m2Store.relistLocalSite(
                  state,
                  id,
                  { expectedRevision: revisionOf(id), confirm: body.confirm },
                  now(),
                ),
              ),
          );
        }}
        onBackToDirectory={cloudSession ? () => void onRefreshCloudAccess?.() : undefined}
      />
      {cloudRetry && (
        <div className="m2-notice" data-testid="site-workspace-cloud-retry">
          <button type="button" className="button button-secondary" onClick={retryCloudListing}>
            {CLOUD_SITE_DENIED_COPY.retry}
          </button>
        </div>
      )}
      {cloudSession && !activeSiteId?.trim() && <p role="alert"><Icon name="alert" size={14} />{bridgeCopy.denied}</p>}
      {cloudSession && activeSite && !activeSite.archived && !directoryDenied && activeCaps?.canEditSite && (
        <SiteCliFields state={state} session={cloudSession} activeSiteId={activeSiteId}
          siteId={activeSite.id} pending={builderPending} onDraft={onReplaceBuilderPending} />
      )}
      {cloudSession && activeSite && !activeSite.archived && !directoryDenied && activeVisible && activeCaps && (
        <HostedDisclosure key={JSON.stringify([cloudSession.user.id, cloudSession.tenant.id, activeSite.id])}
          session={cloudSession} siteId={activeSite.id} dirty={dirty} editable={activeCaps.canEditSite}
          discard={() => { setPendingOrder(null); onDiscardBuilder(); }}
          save={async signal => {
            const { draft } = stageSiteDraft(activeSite.id);
            if (!draft || signal.aborted) return false;
            const expectedRevision = revisionOf(activeSite.id);
            if (!expectedRevision) return false;
            const answer = await cloudSites.patchSiteOnServer(cloudSession, activeSite.id, {
              draft: cloudSites.toServerSiteDraft(draft), expectedRevision,
            }, { signal });
            if (signal.aborted) return false;
            const detail = answer.site && answer.draft ? answer : await fetchSiteDetail(cloudSession, activeSite.id, { signal });
            if (signal.aborted || !detail.siteRevision) return false;
            const folded = applyServerSite(stateRef.current, detail, now(), viewKey);
            if (!onCommit(folded)) return false;
            stateRef.current = folded;
            setPendingOrder(null);
            onDiscardBuilder();
            return detail.siteRevision;
          }} />
      )}
      {activeSite && !directoryDenied && activeVisible && (
        <SiteAssortmentPanel
          items={items}
          status="ready"
          readOnly={activeSite.archived || Boolean(activeCaps && !activeCaps.canEditSite)}
          dirty={dirty}
          onReorder={(ids) => setPendingOrder(ids)}
          onFlagChange={(productId, patch) => {
            const flags = m2Model.findSiteMetadata(state, activeSite.id)?.productFlags;
            const siteId = activeSite.id;
            const flag = { ...m2Model.productFlagFor(flags, productId), ...patch };
            if (
              cloudSiteWrite(siteId, (session) =>
                withServerSiteRevision(session, siteId, (expectedRevision) =>
                  cloudSites.patchSiteOnServer(session, siteId, {
                    productFlags: [
                      ...(flags ?? []).filter((f) => f.productId !== productId),
                      flag,
                    ],
                    expectedRevision,
                  }),
                ),
              )
            )
              return;
            run(
              m2Store.setSiteProductFlag(
                state,
                activeSite.id,
                { ...m2Model.productFlagFor(flags, productId), ...patch },
                now(),
              ),
            );
          }}
          onAdd={openAdd}
          onSave={() => void saveOrder()}
          onBackToDirectory={() => requestSwitch(m2Model.DEFAULT_SITE_ID)}
        />
      )}
      {canManageTenant && sourceImport.staged && (
        <ListingSourceConfirmDialog
          staged={sourceImport.staged}
          onConfirm={confirmSource}
          onCancel={() => listingImport.cancel()}
        />
      )}
      {switchPrompt && (
        <SiteDirtySwitchDialog
          onSave={() => resolvePrompt("save")}
          onDiscard={() => resolvePrompt("discard")}
          onCancel={() => resolvePrompt("cancel")}
        />
      )}
      {addOpen && activeSite && (
        <SiteDialog
          title={copy.addProductsTitle}
          body={copy.addProductsBody}
          onCancel={() => setAddOpen(false)}
          initialFocusRef={addFirstRef}
          testId="site-add-products-dialog"
          actions={
            <>
              <button
                type="button"
                className="button button-secondary m2-button-ghost"
                onClick={() => {
                  setAddOpen(false);
                  onAddProducts();
                }}
              >
                {copy.addProductsCatalog}
              </button>
              <button
                type="button"
                className="button button-primary"
                disabled={!addSelection.length}
                onClick={confirmAdd}
              >
                {copy.addProductsConfirm}
              </button>
            </>
          }
        >
          <fieldset className="m2-site-add-list">
            <legend className="sr-only">{copy.addProductsTitle}</legend>
            {unassigned.map((product, index) => (
              <label key={product.id}>
                <input
                  ref={index === 0 ? addFirstRef : undefined}
                  type="checkbox"
                  checked={addSelection.includes(product.id)}
                  onChange={(event) => {
                    const { checked } = event.target;
                    setAddSelection((current) =>
                      checked ? [...current, product.id] : current.filter((id) => id !== product.id),
                    );
                  }}
                />
                {product.name}
              </label>
            ))}
          </fieldset>
        </SiteDialog>
      )}
      {form && (
        <SiteDialog
          title={form.mode === "create" ? SITE_DIRECTORY_COPY.create : SITE_DIRECTORY_COPY.edit}
          body={copy.siteFormHint}
          onCancel={() => setForm(null)}
          initialFocusRef={formNameRef}
          testId="site-form-dialog"
          actions={
            <>
              <button
                type="button"
                className="button button-secondary m2-button-ghost"
                onClick={() => setForm(null)}
              >
                {copy.formCancel}
              </button>
              <button type="submit" form={formId} className="button button-primary">
                {copy.formSave}
              </button>
            </>
          }
        >
          <form id={formId} className="m2-site-form" onSubmit={submitForm} noValidate>
            <label htmlFor={nameId}>
              {copy.siteNameLabel}
              <input
                id={nameId}
                ref={formNameRef}
                value={form.name}
                maxLength={80}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </label>
            <label htmlFor={slugId}>
              {copy.siteSlugLabel}
              <input
                id={slugId}
                value={form.slug}
                maxLength={64}
                readOnly={form.mode === "edit" && form.siteId === m2Model.DEFAULT_SITE_ID}
                onChange={(event) => setForm({ ...form, slug: event.target.value })}
              />
            </label>
            {formError && (
              <p className="field-error" role="alert">
                {formError}
              </p>
            )}
          </form>
        </SiteDialog>
      )}
    </section>
  );
}

export function SiteOverviewSummary({
  state,
  onOpenSite,
  cloudSession = null,
  cloudAccessDenied = false,
}: {
  state: StudioState;
  /** opener: the control's stable identity, refocused if the jump is cancelled. */
  onOpenSite: (siteId: string, opener: string) => void;
  /** M2-S8: cloud site access from App; Slice 2c wires the per-site gating. */
  cloudSession?: CloudSession | null;
  cloudAccessDenied?: boolean;
  onRefreshCloudAccess?: () => Promise<void>;
  onCloudSiteRevoked?: (siteId: string) => void;
}) {
  const copy = SITE_WORKSPACE_COPY;
  const headingId = useId();
  const totals = useMemo(() => {
    const now = new Date().toISOString();
    const all = siteOverviewTotals(state, now);
    if (!cloudSession) return all;
    // OQ-5=B: non-managers never see hidden sites, their readiness items or linked tasks.
    const visible = (siteId: string) =>
      !cloudAccessDenied && Boolean(cloudSiteCaps(cloudSession, state, siteId)?.canReadSite);
    const rows = buildSiteDirectoryRows(state, now).filter((row) => visible(row.id));
    const count = (lifecycle: string) => rows.filter((row) => row.lifecycle === lifecycle).length;
    return {
      total: rows.length,
      active: count("active"),
      draft: count("draft"),
      archived: count("archived"),
      listed: rows.filter((row) => row.listing.state === "listed").length,
      readiness: all.readiness.filter((row) => visible(row.siteId)),
      linked: all.linked.filter((task) => visible(task.siteId)),
    };
  }, [state, cloudSession, cloudAccessDenied]);
  const stats: Array<[string, number]> = [
    [copy.totalSites, totals.total],
    [copy.activeSites, totals.active],
    [copy.draftSites, totals.draft],
    [copy.archivedSites, totals.archived],
    [copy.listedSites, totals.listed],
  ];
  return (
    <section className="card m2-site-overview" aria-labelledby={headingId} data-testid="site-overview">
      <h2 id={headingId}>{copy.overviewHeading}</h2>
      <dl className="m2-site-overview-stats">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <ul className="m2-site-overview-list" aria-label={copy.readinessOpen}>
        {totals.readiness.map((row) => (
          <li key={row.siteId}>
            <span>{row.name}</span>
            <span>
              {copy.readinessOpen}：{row.open}
            </span>
            <button
              type="button"
              className="button button-secondary"
              aria-label={`${copy.openSite}：${row.name}`}
              data-site-overview-opener={`readiness:${row.siteId}`}
              onClick={() => onOpenSite(row.siteId, `readiness:${row.siteId}`)}
            >
              {copy.openSite}
            </button>
          </li>
        ))}
      </ul>
      {totals.linked.length > 0 && (
        <ul className="m2-site-overview-list" aria-label={copy.linkedTasks}>
          {totals.linked.map((task) => (
            <li key={task.taskId}>
              <span>{task.title}</span>
              <button
                type="button"
                className="button button-secondary"
                aria-label={`${copy.openSite}：${task.title}`}
                data-site-overview-opener={`linked:${task.taskId}`}
                onClick={() => onOpenSite(task.siteId, `linked:${task.taskId}`)}
              >
                {copy.openSite}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
