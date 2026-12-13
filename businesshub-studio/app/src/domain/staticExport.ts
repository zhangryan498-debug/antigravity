// N4 静态站点导出 + P2「品牌视觉与站点门面工坊」（ui-ux-pro-max 视觉令牌同源引擎）。
// 唯一数据源口径：已保存草稿 state.site.productIds ∩ 导出时仍为 ready 的商品；
// 所有用户文本经 HTML 转义，包内链接 100% 相对可达，恰一个 h1，无外部 CDN。
import {
  DEFAULT_SITE_ID,
  effectiveProductIds,
  findSite,
  findSiteMetadata,
  isValidSiteSlug,
  money,
  resolveSiteId,
  type Product,
  type SiteDraft,
  type StudioState,
} from "./model";
import { getCoverMedia, mimeToExtension, normalizeMediaOrder } from "./productImages";

export class ExportBlockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExportBlockError";
  }
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

export function slugify(sku: string): string {
  const slug = sku.toLowerCase();
  if (!/^[a-z0-9_-]+$/.test(slug)) {
    throw new ExportBlockError("商品 SKU 含非法字符，无法生成安全文件名");
  }
  return slug;
}

export function filenameSafe(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "site"
  );
}

export interface SiteUrlResult {
  url: string | null;
  error: string | null;
}

export function normalizeSiteUrl(input: string): SiteUrlResult {
  const trimmed = input.trim();
  if (!trimmed) return { url: null, error: null };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      url: null,
      error: "站点地址格式无效，需为含协议与域名的完整地址（如 https://shop.example.com）",
    };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { url: null, error: "站点地址需以 http:// 或 https:// 开头" };
  }
  if (!parsed.hostname) {
    return { url: null, error: "站点地址需包含域名" };
  }
  return { url: trimmed.replace(/\/+$/, ""), error: null };
}

/**
 * M2-S8b F2: the selected site's saved draft (omitted siteId = site-default). A site
 * with S6b metadata exports its effective assortment (`excluded` products left out).
 */
export function resolveExportProducts(
  state: StudioState,
  siteId: string = DEFAULT_SITE_ID,
): Product[] {
  const found = findSite(state, siteId);
  if (!found) throw new ExportBlockError("找不到该站点");
  const site = found.draft;
  if (!site.generated) {
    throw new ExportBlockError("请先生成站点草稿");
  }
  const meta = findSiteMetadata(state, found.id);
  const ids = meta
    ? effectiveProductIds(site.productIds, meta.productFlags)
    : site.productIds;
  if (ids.length === 0) {
    throw new ExportBlockError("需要至少一件已审核商品");
  }
  const byId = new Map(state.products.map((p) => [p.id, p]));
  const products: Product[] = [];
  for (const id of ids) {
    const product = byId.get(id);
    if (!product || product.status !== "ready") {
      throw new ExportBlockError("关联商品已变更，请重新审核或生成草稿");
    }
    products.push(product);
  }
  const slugs = products.map((p) => slugify(p.sku));
  if (new Set(slugs).size !== slugs.length) {
    throw new ExportBlockError("商品 SKU 小写化后重复，无法生成唯一文件名");
  }
  return products;
}

function productContent(p: Product): string {
  return JSON.stringify({
    id: p.id,
    name: p.name,
    sku: p.sku,
    category: p.category,
    priceCents: p.priceCents,
    compareAtCents: p.compareAtCents ?? null,
    stock: p.stock,
    description: p.description,
    seoTitle: p.seoTitle,
    externalUrl: p.externalUrl ?? null,
    palette: p.palette,
    media: p.media ?? null,
  });
}

export interface VersionResolution {
  version: number | null;
  versionLabel: string;
  isDraft: boolean;
}

export function resolveVersion(
  state: StudioState,
  products: Product[],
  siteId: string = DEFAULT_SITE_ID,
): VersionResolution {
  // M2-S8b F2: compare against the selected site's latest snapshot and draft only.
  const id = resolveSiteId(siteId);
  const latest = state.releases.find((r) => resolveSiteId(r.siteId) === id);
  const draft = findSite(state, id)?.draft ?? state.site;
  if (!latest) {
    return { version: null, versionLabel: "草稿（未存快照）", isDraft: true };
  }
  const siteChanged =
    JSON.stringify(latest.site) !== JSON.stringify(draft);
  const exportIds = new Set(products.map((p) => p.id));
  const snapshotProducts = latest.products.filter((p) => exportIds.has(p.id));
  const fingerprint = (arr: Product[]) =>
    JSON.stringify([...arr].map(productContent).sort());
  const productsChanged =
    fingerprint(products) !== fingerprint(snapshotProducts);
  if (siteChanged || productsChanged) {
    return { version: null, versionLabel: "草稿（未存快照）", isDraft: true };
  }
  return {
    version: latest.version,
    versionLabel: `v${latest.version}`,
    isDraft: false,
  };
}

export interface StorefrontThemeTokens {
  bg: string;
  surface: string;
  heroBg: string;
  ink: string;
  muted: string;
  accent: string;
  border: string;
  heroArtGradient: string;
  archGradient: string;
}

export const STOREFRONT_THEME_TOKENS: Record<string, StorefrontThemeTokens> = {
  atelier: {
    bg: "#fafaf9",
    surface: "#f4f0e8",
    heroBg: "#efe9dd",
    ink: "#1c1917",
    muted: "#57534e",
    accent: "#a16207",
    border: "#d6d3d1",
    heroArtGradient: "linear-gradient(145deg, #d7cec0, #9d8c74)",
    archGradient: "linear-gradient(160deg, #e5d8c0 0%, #a88763 100%)",
  },
  soft: {
    bg: "#f3f6ef",
    surface: "#e8eee2",
    heroBg: "#e2eadb",
    ink: "#1f2d24",
    muted: "#536357",
    accent: "#3f6a4e",
    border: "#cad5c3",
    heroArtGradient: "linear-gradient(145deg, #c3d3c0, #7f9a82)",
    archGradient: "linear-gradient(160deg, #dce7d6 0%, #7d9a78 100%)",
  },
  objects: {
    bg: "#f4f6fb",
    surface: "#eaeef7",
    heroBg: "#e2e7f4",
    ink: "#182032",
    muted: "#525d73",
    accent: "#365492",
    border: "#ccd4e4",
    heroArtGradient: "linear-gradient(145deg, #c5cee2, #7c8fb4)",
    archGradient: "linear-gradient(160deg, #dce2f2 0%, #6e82ab 100%)",
  },
  monochrome: {
    bg: "#f7f7f6",
    surface: "#eeeeec",
    heroBg: "#e7e6e4",
    ink: "#0c0a09",
    muted: "#57534e",
    accent: "#292524",
    border: "#d4d4d0",
    heroArtGradient: "linear-gradient(145deg, #d4d4d0, #78716c)",
    archGradient: "linear-gradient(160deg, #e7e5e4 0%, #57534e 100%)",
  },
  botanica: {
    bg: "#fdf8f4",
    surface: "#f6ebe3",
    heroBg: "#f2e2d6",
    ink: "#2b1c16",
    muted: "#6c5349",
    accent: "#9a4a2b",
    border: "#e4cfc1",
    heroArtGradient: "linear-gradient(145deg, #e6cbb8, #b57b5c)",
    archGradient: "linear-gradient(160deg, #f2d9c7 0%, #a86448 100%)",
  },
};

const PALETTE: Record<string, { color: string; gradient: string }> = {
  sand: { color: "#70543d", gradient: "linear-gradient(145deg, #ebddcb, #c4a17e)" },
  sage: { color: "#3d5b48", gradient: "linear-gradient(145deg, #dfebd8, #9db192)" },
  clay: { color: "#794b37", gradient: "linear-gradient(145deg, #efd7c6, #cb9274)" },
  stone: { color: "#515c6f", gradient: "linear-gradient(145deg, #e1e5ed, #acb7ca)" },
};

function paletteOf(p: Product): { color: string; gradient: string } {
  return PALETTE[p.palette] ?? PALETTE.stone;
}

function metaDescription(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 160 ? `${clean.slice(0, 157)}…` : clean;
}

function htmlHead(opts: {
  title: string;
  description: string;
  ogType: string;
  cssHref: string;
}): string {
  const title = escapeHtml(opts.title);
  const description = escapeHtml(metaDescription(opts.description));
  return [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:type" content="${escapeHtml(opts.ogType)}">`,
    `<link rel="stylesheet" href="${opts.cssHref}">`,
  ].join("\n    ");
}

function safeMediaFilename(id: string, ext: string): string {
  const clean = id.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${clean || "img"}.${ext}`;
}

function sanitizeOptionalExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  const { url, error } = normalizeSiteUrl(raw);
  return error ? null : url;
}

/** 首页：与 Builder 预览可见内容 100% 同源，内链全部相对，恰一个 h1。 */
export function renderIndexHtml(
  site: SiteDraft,
  products: Product[],
  imagePathById?: ReadonlyMap<string, string>,
): string {
  const brand = escapeHtml(site.brand);
  const initial = escapeHtml(site.brand.charAt(0) || "·");
  const badges = (site.trustBadges ?? []).filter((b) => b.trim().length > 0);
  const faqItems = (site.faqItems ?? []).filter(
    (item) => item.q.trim() && item.a.trim(),
  );
  const hasStory = Boolean(site.brandStory?.trim());
  const hasPolicy = Boolean(site.shippingPolicy?.trim());
  const extStoreUrl = sanitizeOptionalExternalUrl(site.externalStoreUrl);

  const cards = products
    .map((p) => {
      const slug = slugify(p.sku);
      const pal = paletteOf(p);
      const letter = escapeHtml(p.name.charAt(0) || "·");
      const cover = getCoverMedia(p.media);
      const coverPath = cover ? imagePathById?.get(cover.id) : undefined;
      const mediaHtml =
        cover && coverPath
          ? `          <img class="mini-product mini-product-img" src="${escapeHtml(coverPath)}" alt="${escapeHtml(cover.alt)}">`
          : `          <span class="mini-product palette-${escapeHtml(p.palette)}" style="color:${pal.color};background:${pal.gradient}" aria-hidden="true">${letter}</span>`;
      const compareHtml =
        p.compareAtCents && p.compareAtCents > p.priceCents
          ? ` <s class="compare-price">${escapeHtml(money(p.compareAtCents))}</s>`
          : "";
      return [
        `        <a class="product-card" href="products/${slug}.html">`,
        mediaHtml,
        `          <strong>${escapeHtml(p.name)}</strong>`,
        `          <span class="price">${escapeHtml(money(p.priceCents))}${compareHtml}</span>`,
        "        </a>",
      ].join("\n");
    })
    .join("\n");

  const highlightsHtml =
    badges.length > 0
      ? `
      <section class="trust-strip" id="highlights" aria-label="Brand highlights">
        ${badges.map((b) => `<span class="trust-pill">✦ ${escapeHtml(b)}</span>`).join("\n        ")}
      </section>`
      : "";

  const aboutHtml = `
      <section class="editorial-section" id="about">
        <div class="section-eyebrow">BRAND STORY</div>
        <h2>About ${brand}</h2>
        <p>${escapeHtml(
          hasStory
            ? site.brandStory!.trim()
            : site.description || `${site.brand} — thoughtfully crafted objects.`,
        )}</p>
      </section>`;

  const faqHtml =
    faqItems.length > 0
      ? `
      <section class="editorial-section" id="faq">
        <div class="section-eyebrow">FAQ</div>
        <h2>Frequently Asked Questions</h2>
        <div class="faq-list">
${faqItems
  .map(
    (f) => `          <details class="faq-item">
            <summary>${escapeHtml(f.q)}</summary>
            <p>${escapeHtml(f.a)}</p>
          </details>`,
  )
  .join("\n")}
        </div>
      </section>`
      : "";

  const policyHtml = hasPolicy
    ? `
      <section class="editorial-section" id="policies">
        <div class="section-eyebrow">SHIPPING &amp; RETURNS</div>
        <h2>Care, Shipping &amp; Policy</h2>
        <p>${escapeHtml(site.shippingPolicy!.trim())}</p>
      </section>`
    : "";

  const externalCtaHtml = extStoreUrl
    ? `\n            <a class="hero-external-cta" data-external="true" href="${escapeHtml(extStoreUrl)}" target="_blank" rel="noopener noreferrer">前往线上店铺结算 ↗</a>`
    : "";

  const head = htmlHead({
    title: `${site.brand} — ${site.headline.replace(/\s+/g, " ").trim()}`,
    description: site.description || site.headline,
    ogType: "website",
    cssHref: "assets/site.css",
  });

  const radiusCls = `radius-${escapeHtml(site.radiusStyle ?? "soft")}`;
  const densityCls = `density-${escapeHtml(site.density ?? "balanced")}`;

  return `<!doctype html>
<html lang="en">
  <head>
    ${head}
  </head>
  <body class="template-${escapeHtml(site.template)} ${radiusCls} ${densityCls}">
    <header class="site-nav">
      <span class="logo">${brand}</span>
      <nav class="nav-links" aria-label="Primary">
        <a href="#collection">COLLECTION</a>
        <a href="#about">ABOUT</a>${faqItems.length > 0 ? '\n        <a href="#faq">FAQ</a>' : ""}${hasPolicy ? '\n        <a href="#policies">POLICY</a>' : ""}
      </nav>
    </header>
    <main>
      <section class="site-hero">
        <div class="hero-copy">
          <p class="hero-kicker">${escapeHtml(site.kicker)}</p>
          <h1>${escapeHtml(site.headline)}</h1>
          <p class="hero-description">${escapeHtml(site.description)}</p>
          <div class="hero-actions">
            <a class="hero-cta" href="#collection">${escapeHtml(site.cta)} ↗</a>${externalCtaHtml}
          </div>
        </div>
        <div class="hero-art" aria-hidden="true">
          <span class="hero-arch"><span>${initial}</span></span>
        </div>
      </section>${highlightsHtml}
      <section class="collection" id="collection">
        <div class="collection-head">
          <span>Selected objects</span>
          <span>${products.length} 件</span>
        </div>
        <div class="product-grid">
${cards}
        </div>
      </section>${aboutHtml}${faqHtml}${policyHtml}
    </main>
    <footer class="site-footer">
      <span>${brand}</span>
      <span>Static site exported from BusinessHub.</span>
    </footer>
  </body>
</html>
`;
}

/** 商品详情页：h1=商品名，含分类/价格/库存/描述与真实图片或 palette 占位。 */
export function renderProductHtml(
  product: Product,
  imagePathById?: ReadonlyMap<string, string>,
  site?: SiteDraft,
): string {
  const pal = paletteOf(product);
  const letter = escapeHtml(product.name.charAt(0) || "·");
  const title = product.seoTitle.trim() || product.name;
  const ordered = normalizeMediaOrder(product.media ?? []);
  const available = ordered
    .map((ref) => ({ ref, path: imagePathById?.get(ref.id) }))
    .filter((item): item is { ref: typeof ordered[number]; path: string } =>
      Boolean(item.path),
    );
  const mediaHtml =
    available.length > 0
      ? [
          `      <div class="detail-gallery">`,
          `        <img class="detail-media detail-media-img" src="../${escapeHtml(available[0].path)}" alt="${escapeHtml(available[0].ref.alt)}">`,
          ...(available.length > 1
            ? [
                `        <div class="detail-thumbs">`,
                ...available
                  .slice(1)
                  .map(
                    (item) =>
                      `          <img class="detail-thumb-img" src="../${escapeHtml(item.path)}" alt="${escapeHtml(item.ref.alt)}">`,
                  ),
                `        </div>`,
              ]
            : []),
          `      </div>`,
        ].join("\n")
      : `      <span class="detail-media palette-${escapeHtml(product.palette)}" style="color:${pal.color};background:${pal.gradient}" aria-hidden="true">${letter}</span>`;

  const buyUrl =
    sanitizeOptionalExternalUrl(product.externalUrl) ??
    sanitizeOptionalExternalUrl(site?.externalStoreUrl);
  const buyHtml = buyUrl
    ? `\n        <p class="detail-buy-wrap"><a class="hero-external-cta" data-external="true" href="${escapeHtml(buyUrl)}" target="_blank" rel="noopener noreferrer">前往外部店铺购买 · ${escapeHtml(money(product.priceCents))} ↗</a></p>`
    : "";

  const policyNote = site?.shippingPolicy?.trim()
    ? `\n        <div class="detail-policy-box"><strong>配送与退换说明：</strong>${escapeHtml(site.shippingPolicy.trim())}</div>`
    : "";

  const head = htmlHead({
    title,
    description: product.description || product.name,
    ogType: "product",
    cssHref: "../assets/site.css",
  });
  const tpl = site?.template ?? "atelier";
  const radiusCls = `radius-${escapeHtml(site?.radiusStyle ?? "soft")}`;
  const densityCls = `density-${escapeHtml(site?.density ?? "balanced")}`;

  return `<!doctype html>
<html lang="en">
  <head>
    ${head}
  </head>
  <body class="template-${escapeHtml(tpl)} ${radiusCls} ${densityCls} product-page">
    <header class="site-nav">
      <a class="logo" href="../index.html">${escapeHtml(site?.brand || product.name)}</a>
      <nav class="nav-links" aria-label="Primary">
        <a href="../index.html#collection">COLLECTION</a>
        <a href="../index.html#about">ABOUT</a>
      </nav>
    </header>
    <main class="product-detail">
      <a class="back-link" href="../index.html">← 返回首页</a>
${mediaHtml}
      <div class="detail-copy">
        <p class="detail-category">${escapeHtml(product.category)} · SKU ${escapeHtml(product.sku)}</p>
        <h1>${escapeHtml(product.name)}</h1>
        <p class="detail-price">${escapeHtml(money(product.priceCents))}${
          product.compareAtCents && product.compareAtCents > product.priceCents
            ? ` <s class="compare-price">${escapeHtml(money(product.compareAtCents))}</s>`
            : ""
        }</p>
        <p class="detail-stock">库存 ${product.stock} 件</p>
        <p class="detail-description">${escapeHtml(product.description)}</p>${buyHtml}${policyNote}
      </div>
    </main>
    <footer class="site-footer">
      <span>${escapeHtml(product.name)}</span>
      <span>Static site exported from BusinessHub.</span>
    </footer>
  </body>
</html>
`;
}

/** 自包含原创样式：无 CDN/外联字体，基于 ui-ux-pro-max 电商设计令牌渲染 5 套主题 + 圆角/留白密度。 */
export function renderSiteCss(template: string, site?: SiteDraft): string {
  const tokens =
    STOREFRONT_THEME_TOKENS[template] ?? STOREFRONT_THEME_TOKENS.atelier;
  const radiusMap: Record<string, string> = {
    sharp: "0px",
    soft: "8px",
    pill: "22px",
  };
  const padMap: Record<string, string> = {
    spacious: "56px 44px",
    balanced: "44px 36px",
    compact: "30px 26px",
  };
  const radius = radiusMap[site?.radiusStyle ?? "soft"] ?? "8px";
  const heroPad = padMap[site?.density ?? "balanced"] ?? "44px 36px";

  const paletteRules = Object.entries(PALETTE)
    .map(
      ([name, pal]) =>
        `.palette-${name} { color: var(--sf-palette-${name}-color); background: var(--sf-palette-${name}-gradient); }`,
    )
    .join("\n");
  const paletteTokens = Object.entries(PALETTE)
    .map(
      ([name, pal]) =>
        `  --sf-palette-${name}-color: ${pal.color};\n  --sf-palette-${name}-gradient: ${pal.gradient};`,
    )
    .join("\n");

  return `/* BusinessHub Studio Storefront — ui-ux-pro-max token system, zero external CDN. */
:root {
  --sf-bg: ${tokens.bg};
  --sf-surface: ${tokens.surface};
  --sf-hero-bg: ${tokens.heroBg};
  --sf-ink: ${tokens.ink};
  --sf-muted: ${tokens.muted};
  --sf-accent: ${tokens.accent};
  --sf-border: ${tokens.border};
  --sf-radius: ${radius};
  --sf-hero-pad: ${heroPad};
  --sf-on-ink: #ffffff;
  --sf-arch-shadow: rgba(28, 25, 23, 0.18);
  --sf-arch-glyph: rgba(255, 255, 255, 0.85);
  --sf-hero-art: ${tokens.heroArtGradient};
  --sf-arch: ${tokens.archGradient};
${paletteTokens}
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; scroll-behavior: smooth; }
body {
  margin: 0;
  background: var(--sf-bg);
  color: var(--sf-ink);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
  line-height: 1.65;
}
body.radius-sharp { --sf-radius: 0px; }
body.radius-soft { --sf-radius: 8px; }
body.radius-pill { --sf-radius: 20px; }
body.density-spacious { --sf-hero-pad: 56px 44px; }
body.density-balanced { --sf-hero-pad: 44px 36px; }
body.density-compact { --sf-hero-pad: 30px 24px; }
a { color: inherit; }
.site-nav {
  display: flex; align-items: center; justify-content: space-between;
  max-width: 980px; margin: 0 auto; padding: 22px 28px;
}
.logo {
  font-family: Georgia, "Times New Roman", serif;
  font-size: 26px; letter-spacing: -0.03em; color: var(--sf-ink); text-decoration: none;
}
.nav-links { display: flex; flex-wrap: wrap; gap: 22px; font-size: 12px; letter-spacing: 0.08em; color: var(--sf-muted); }
.nav-links a { text-decoration: none; }
.nav-links a:hover { color: var(--sf-accent); }
main { max-width: 980px; margin: 0 auto; padding: 0 28px 56px; }
.site-hero {
  display: grid; grid-template-columns: 1.12fr 0.88fr; gap: 32px; align-items: center;
  padding: var(--sf-hero-pad); background: var(--sf-hero-bg); border-radius: var(--sf-radius);
  border: 1px solid var(--sf-border);
}
.hero-kicker { margin: 0; color: var(--sf-muted); font-family: ui-monospace, "SFMono-Regular", Menlo, monospace; font-size: 12px; letter-spacing: 0.14em; }
.hero-copy h1 {
  margin: 16px 0 14px; color: var(--sf-ink); font-family: Georgia, "Times New Roman", serif;
  font-size: clamp(32px, 4.8vw, 54px); font-weight: 400; letter-spacing: -0.03em; line-height: 1.06; white-space: pre-line;
}
.hero-description { max-width: 420px; margin: 0; color: var(--sf-muted); font-size: 15px; }
.hero-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; margin-top: 24px; }
.hero-cta {
  display: inline-flex; align-items: center; gap: 6px; padding: 10px 4px;
  border-bottom: 1.5px solid var(--sf-ink); color: var(--sf-ink); font-size: 14px; font-weight: 600; text-decoration: none;
}
.hero-cta:hover { color: var(--sf-accent); border-color: var(--sf-accent); }
.hero-external-cta {
  display: inline-flex; align-items: center; gap: 6px; padding: 10px 18px;
  background: var(--sf-ink); color: var(--sf-on-ink); border-radius: var(--sf-radius);
  font-size: 13px; font-weight: 600; text-decoration: none;
}
.hero-external-cta:hover { background: var(--sf-accent); }
.hero-art {
  display: flex; align-items: center; justify-content: center; min-height: 290px;
  border-radius: var(--sf-radius); background: var(--sf-hero-art);
}
.hero-arch {
  display: grid; place-items: center; width: 168px; height: 236px;
  border-radius: 90px 90px 8px 8px; background: var(--sf-arch);
  box-shadow: 14px 12px 26px var(--sf-arch-shadow);
}
.hero-arch span { color: var(--sf-arch-glyph); font-family: Georgia, serif; font-size: 56px; }
.trust-strip {
  display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px; padding: 14px 18px;
  background: var(--sf-surface); border: 1px solid var(--sf-border); border-radius: var(--sf-radius);
}
.trust-pill { font-size: 12px; color: var(--sf-ink); padding: 4px 10px; border-radius: 999px; background: var(--sf-bg); border: 1px solid var(--sf-border); }
.collection { margin-top: 42px; }
.collection-head {
  display: flex; align-items: center; justify-content: space-between;
  padding: 0 0 16px; color: var(--sf-ink); font-family: Georgia, serif; font-size: 22px;
}
.collection-head span:last-child { color: var(--sf-muted); font-family: inherit; font-size: 13px; }
.product-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 22px; }
.product-card {
  display: flex; flex-direction: column; gap: 8px; text-decoration: none;
  color: var(--sf-muted); font-size: 14px; padding: 12px; background: var(--sf-surface);
  border: 1px solid var(--sf-border); border-radius: var(--sf-radius); transition: transform 0.16s ease;
}
.product-card:hover { transform: translateY(-2px); border-color: var(--sf-accent); }
.product-card strong { color: var(--sf-ink); font-size: 15px; font-weight: 600; }
.product-card .price { color: var(--sf-ink); font-weight: 500; }
.compare-price { color: var(--sf-muted); font-size: 12px; margin-left: 6px; font-weight: 400; }
.mini-product {
  display: grid; place-items: center; height: 184px; border-radius: calc(var(--sf-radius) * 0.75);
  font-family: Georgia, serif; font-size: 52px;
}
.mini-product-img { width: 100%; height: 184px; object-fit: cover; display: block; border-radius: calc(var(--sf-radius) * 0.75); }
${paletteRules}
.editorial-section {
  margin-top: 42px; padding: 28px 32px; background: var(--sf-surface);
  border: 1px solid var(--sf-border); border-radius: var(--sf-radius);
}
.section-eyebrow { color: var(--sf-accent); font-family: ui-monospace, Menlo, monospace; font-size: 11px; letter-spacing: 0.14em; }
.editorial-section h2 { margin: 8px 0 12px; font-family: Georgia, serif; font-size: 24px; font-weight: 400; color: var(--sf-ink); }
.editorial-section p { margin: 0; color: var(--sf-muted); max-width: 720px; white-space: pre-line; }
.faq-list { display: grid; gap: 10px; margin-top: 12px; }
.faq-item { padding: 12px 16px; background: var(--sf-bg); border: 1px solid var(--sf-border); border-radius: calc(var(--sf-radius) * 0.75); }
.faq-item summary { cursor: pointer; font-weight: 600; color: var(--sf-ink); }
.faq-item p { margin-top: 8px; font-size: 14px; }
.product-detail { display: grid; grid-template-columns: 0.92fr 1.08fr; gap: 36px; align-items: start; padding-top: 24px; }
.back-link { grid-column: 1 / -1; color: var(--sf-muted); font-size: 14px; text-decoration: none; }
.back-link:hover { color: var(--sf-accent); }
.detail-media { display: grid; place-items: center; height: 360px; border-radius: var(--sf-radius); font-family: Georgia, serif; font-size: 96px; }
.detail-media-img { width: 100%; height: 360px; object-fit: cover; display: block; border-radius: var(--sf-radius); }
.detail-gallery { display: flex; flex-direction: column; gap: 12px; }
.detail-thumbs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.detail-thumb-img { width: 100%; height: 72px; object-fit: cover; border-radius: calc(var(--sf-radius) * 0.5); display: block; }
.detail-category { margin: 0; color: var(--sf-muted); font-family: ui-monospace, Menlo, monospace; font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; }
.detail-copy h1 { margin: 10px 0 12px; color: var(--sf-ink); font-family: Georgia, serif; font-size: 36px; font-weight: 400; letter-spacing: -0.02em; }
.detail-price { margin: 0 0 6px; color: var(--sf-ink); font-size: 22px; font-weight: 600; }
.detail-stock { margin: 0 0 18px; color: var(--sf-muted); font-size: 13px; }
.detail-description { margin: 0; color: var(--sf-ink); font-size: 16px; white-space: pre-line; }
.detail-buy-wrap { margin-top: 20px; }
.detail-policy-box { margin-top: 22px; padding: 14px 16px; background: var(--sf-surface); border: 1px solid var(--sf-border); border-radius: var(--sf-radius); font-size: 13px; color: var(--sf-muted); }
.site-footer {
  display: flex; align-items: center; justify-content: space-between;
  max-width: 980px; margin: 0 auto; padding: 24px 28px; border-top: 1px solid var(--sf-border);
  color: var(--sf-muted); font-size: 12px;
}
@media (max-width: 720px) {
  .site-hero { grid-template-columns: 1fr; padding: 28px 20px; }
  .product-grid { grid-template-columns: repeat(2, 1fr); gap: 14px; }
  .product-detail { grid-template-columns: 1fr; }
  .detail-media, .detail-media-img { height: 260px; }
}
@media (max-width: 440px) {
  .product-grid { grid-template-columns: 1fr; }
}
`;
}

export function renderSitemap(paths: string[], siteUrl: string | null): string {
  const urls = paths
    .map((p) => {
      const loc = siteUrl ? `${siteUrl}/${p}` : p;
      return `  <url><loc>${escapeHtml(loc)}</loc></url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

export function renderRobots(siteUrl: string | null): string {
  if (siteUrl) {
    return `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n`;
  }
  return [
    "User-agent: *",
    "Allow: /",
    "# 部署前需补全域名，sitemap 才会被搜索引擎识别（未达搜索引擎收录条件）",
    "Sitemap: sitemap.xml",
    "",
  ].join("\n");
}

export interface StaticFile {
  path: string;
  content: string;
}

export interface StaticBinaryFile {
  path: string;
  bytes: Uint8Array;
}

export interface StaticSiteResult {
  files: StaticFile[];
  binaryFiles: StaticBinaryFile[];
  productCount: number;
  imageCount: number;
  missingImageCount: number;
  version: number | null;
  versionLabel: string;
  isDraft: boolean;
  seoReady: boolean;
  warnings: string[];
  brand: string;
  template: string;
}

export function buildStaticSite(
  state: StudioState,
  siteUrlInput: string,
  mediaBlobs?: ReadonlyMap<string, Uint8Array>,
  siteId: string = DEFAULT_SITE_ID,
): StaticSiteResult {
  const { url: siteUrl, error } = normalizeSiteUrl(siteUrlInput);
  if (error) throw new ExportBlockError(error);
  const products = resolveExportProducts(state, siteId);
  const { version, versionLabel, isDraft } = resolveVersion(state, products, siteId);
  // M2-S8b F2: every page, the CSS, brand and template come from the selected site's draft.
  const draft = findSite(state, siteId)?.draft ?? state.site;
  const productPaths = products.map((p) => `products/${slugify(p.sku)}.html`);

  const imagePathById = new Map<string, string>();
  const binaryFiles: StaticBinaryFile[] = [];
  let missingImageCount = 0;

  for (const product of products) {
    const ordered = normalizeMediaOrder(product.media ?? []);
    for (const ref of ordered) {
      if (imagePathById.has(ref.id)) continue;
      const bytes = mediaBlobs?.get(ref.id);
      if (bytes && bytes.length > 0) {
        const ext = mimeToExtension(ref.mime);
        const relPath = `images/${safeMediaFilename(ref.id, ext)}`;
        imagePathById.set(ref.id, relPath);
        binaryFiles.push({ path: relPath, bytes });
      } else {
        missingImageCount += 1;
      }
    }
  }

  const files: StaticFile[] = [
    {
      path: "index.html",
      content: renderIndexHtml(draft, products, imagePathById),
    },
    ...products.map((p, i) => ({
      path: productPaths[i],
      content: renderProductHtml(p, imagePathById, draft),
    })),
    {
      path: "assets/site.css",
      content: renderSiteCss(draft.template, draft),
    },
    {
      path: "sitemap.xml",
      content: renderSitemap(["index.html", ...productPaths], siteUrl),
    },
    { path: "robots.txt", content: renderRobots(siteUrl) },
  ];
  const warnings: string[] = [];
  if (!siteUrl) warnings.push("部署前需补全域名，sitemap 才会被搜索引擎识别");
  if (missingImageCount > 0) {
    warnings.push(`${missingImageCount} 张图片文件缺失，导出将使用色块`);
  }
  return {
    files,
    binaryFiles,
    productCount: products.length,
    imageCount: binaryFiles.length,
    missingImageCount,
    version,
    versionLabel,
    isDraft,
    seoReady: Boolean(siteUrl),
    warnings,
    brand: draft.brand,
    template: draft.template,
  };
}

function resolveRelative(fromDir: string, ref: string): string {
  const parts = fromDir ? fromDir.split("/") : [];
  for (const segment of ref.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") parts.pop();
    else parts.push(segment);
  }
  return parts.join("/");
}

/** 校验包内内链/资源 100% 可达；显式声明 data-external="true" 的用户可选购买跳转链接允许 https，其余资源一律禁止外联。 */
export function findBrokenLinks(
  files: StaticFile[],
  binaryFiles: StaticBinaryFile[] = [],
): string[] {
  const paths = new Set([
    ...files.map((f) => f.path),
    ...binaryFiles.map((f) => f.path),
  ]);
  const broken: string[] = [];
  for (const file of files) {
    if (!file.path.endsWith(".html")) continue;
    const dir = file.path.includes("/")
      ? file.path.slice(0, file.path.lastIndexOf("/"))
      : "";
    const tagMatches = [...file.content.matchAll(/<([a-z0-9]+)\b([^>]*)>/gi)];
    for (const [, , attrs] of tagMatches) {
      const refMatch = attrs.match(/\b(?:href|src)="([^"]+)"/i);
      if (!refMatch) continue;
      const ref = refMatch[1];
      const isExplicitExternal = /\bdata-external="true"/i.test(attrs);
      if (ref.startsWith("#")) {
        const id = ref.slice(1);
        if (!file.content.includes(`id="${id}"`)) {
          broken.push(`${file.path} -> ${ref}`);
        }
        continue;
      }
      if (/^https?:\/\//.test(ref)) {
        if (!isExplicitExternal) {
          broken.push(`${file.path} -> ${ref} (absolute)`);
        }
        continue;
      }
      const [pathPart] = ref.split("#");
      const resolved = resolveRelative(dir, pathPart);
      if (!paths.has(resolved)) broken.push(`${file.path} -> ${ref}`);
    }
  }
  return broken;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++)
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(d: Date): { time: number; date: number } {
  const time =
    (d.getHours() << 11) |
    (d.getMinutes() << 5) |
    Math.floor(d.getSeconds() / 2);
  const date =
    ((d.getFullYear() - 1980) << 9) |
    ((d.getMonth() + 1) << 5) |
    d.getDate();
  return { time, date };
}

export function zipStore(
  entries: { path: string; bytes: Uint8Array }[],
  now = new Date(),
): Uint8Array {
  const encoder = new TextEncoder();
  const { time, date } = dosDateTime(now);
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const crc = crc32(entry.bytes);
    const size = entry.bytes.length;
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    chunks.push(local, entry.bytes);

    const cen = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cen.set(nameBytes, 46);
    central.push(cen);
    offset += local.length + entry.bytes.length;
  }
  const centralSize = central.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const out = new Uint8Array(offset + centralSize + eocd.length);
  let pos = 0;
  for (const chunk of [...chunks, ...central, eocd]) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

export function packageStaticSite(
  result: StaticSiteResult,
  now = new Date(),
): Uint8Array {
  const encoder = new TextEncoder();
  return zipStore(
    [
      ...result.files.map((f) => ({
        path: f.path,
        bytes: encoder.encode(f.content),
      })),
      ...(result.binaryFiles ?? []).map((f) => ({
        path: f.path,
        bytes: f.bytes,
      })),
    ],
    now,
  );
}

export function exportTimestamp(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  );
}

export function exportFilename(
  result: StaticSiteResult,
  now = new Date(),
): string {
  const versionPart = result.isDraft ? "draft" : `v${result.version}`;
  return `${filenameSafe(result.brand)}-${result.template}-${versionPart}-${exportTimestamp(now)}.zip`;
}

/**
 * M2-S6a: `<site.slug>-v<version>.zip` / `<site.slug>-draft.zip`, so exports of
 * different sites never collide. Existing callers keep exportFilename.
 * An invalid slug is rejected instead of being sanitized into a name that
 * could collide with another site's export.
 */
export function siteExportFilename(
  siteSlug: string,
  result: Pick<StaticSiteResult, "isDraft" | "version">,
): string {
  if (!isValidSiteSlug(siteSlug))
    throw new Error(`站点 slug 无效，无法生成导出文件名：${siteSlug}`);
  const versionPart = result.isDraft ? "draft" : `v${result.version}`;
  return `${siteSlug}-${versionPart}.zip`;
}

export function downloadZip(filename: string, bytes: Uint8Array): void {
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const blob = new Blob([buffer], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

// ===== M2-S6b: sites-index.json manifest (OQ-1=B, Q4=A) =====

export const SITES_INDEX_FILENAME = "sites-index.json";

export type SitesIndexEntry = {
  siteId: string;
  slug: string;
  name: string;
  releaseId: string;
  releaseVersion: number;
};

const asciiCompare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Exact manifest bytes: compact JSON, fixed key order, `slug ASC, siteId ASC`
 * by code unit, no BOM, one trailing LF, no wall clock. Extra fields on the
 * input are dropped.
 */
export function serializeSitesIndex(entries: readonly SitesIndexEntry[]): string {
  const sites = entries
    .map((e) => ({
      siteId: e.siteId,
      slug: e.slug,
      name: e.name,
      releaseId: e.releaseId,
      releaseVersion: e.releaseVersion,
    }))
    .sort((a, b) => asciiCompare(a.slug, b.slug) || asciiCompare(a.siteId, b.siteId));
  return JSON.stringify({ schemaVersion: 1, sites }) + "\n";
}