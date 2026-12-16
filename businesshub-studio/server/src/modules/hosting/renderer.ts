import { isIP } from "node:net";
import { isPublicAddress } from "../outbound.js";
import type { StudioState, Product as SourceProduct } from "../../contracts.js";
import { fail } from "./jobQueue.js";

type SiteDraft = Pick<StudioState["site"],"brand"|"headline"|"description"|"template"|"radiusStyle"|"density"|"faqItems"|"shippingPolicy"|"externalStoreUrl">;
type Product = Pick<SourceProduct,"name"|"sku"|"priceCents"|"compareAtCents"|"description"|"palette"|"externalUrl"> & {
  media:{path:string;alt:string}[];
};
export type FrozenInput = {site:SiteDraft;products:Product[]};

export function sellerLink(value?:string) {
  const raw = value?.trim();
  if (!raw) return;
  if (!/^https?:\/\/[^/]/i.test(raw) || /[\s\\]/.test(raw) || !URL.canParse(raw)) fail("RELEASE_CHECK_FAILED");
  const url = new URL(raw);
  const host = url.hostname.replace(/^\[|\]$|\.$/g,"");
  if (url.username || url.password || (isIP(host) ? !isPublicAddress(host) :
    !host.includes(".") || /\.(localhost|local|internal|lan|home)$/i.test(host) ||
    host.split(".").some(label=>!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))) fail("RELEASE_CHECK_FAILED");
  return raw;
}

export function slugify(sku:string) {
  const slug = sku.toLowerCase();
  if (!/^[a-z0-9_-]+$/.test(slug)) fail("RELEASE_CHECK_FAILED");
  return slug;
}

export function render(input:FrozenInput,bundleKey:string,canonicalHost:string) {
  const prefix = "/v/"+bundleKey.slice(0,16)+"/";
  const {site,products} = input;
  const paths = products.map(p=>"products/"+slugify(p.sku)+".html");
  if (new Set(paths).size!==paths.length) fail("RELEASE_CHECK_FAILED");
  const origin = "https://"+canonicalHost;
  return [
    {path:"index.html",mimeType:"text/html",content:renderIndexHtml(site,products,prefix)},
    ...products.map((p,i)=>({path:paths[i],mimeType:"text/html",content:renderProductHtml(p,prefix,site)})),
    {path:"assets/site.css",mimeType:"text/css",content:renderSiteCss(site.template,site)},
    {path:"sitemap.xml",mimeType:"application/xml",content:renderSitemap(["",...paths],origin)},
    {path:"robots.txt",mimeType:"text/plain",content:"User-agent: *\nAllow: /\nSitemap: "+origin+"/sitemap.xml\n"},
  ];
}

// Adapted from app/src/domain/staticExport.ts. Server builds cannot import the app.
// Keep the public subset and stylesheet aligned via the cross-package golden test.
const money = (cents:number) => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);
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

function renderIndexHtml(
  site: SiteDraft,
  products: Product[],
  prefix: string,
): string {
  const brand = escapeHtml(site.brand);
  const initial = escapeHtml(site.brand.charAt(0) || "·");
  const faqItems = (site.faqItems ?? []).filter(
    (item) => item.q.trim() && item.a.trim(),
  );
  const hasPolicy = Boolean(site.shippingPolicy?.trim());
  const extStoreUrl = sellerLink(site.externalStoreUrl);

  const cards = products
    .map((p) => {
      const slug = slugify(p.sku);

      const letter = escapeHtml(p.name.charAt(0) || "·");
      const cover = p.media[0];
      const coverPath = cover ? prefix + cover.path : undefined;
      const mediaHtml =
        cover && coverPath
          ? `          <img class="mini-product mini-product-img" src="${escapeHtml(coverPath)}" alt="${escapeHtml(cover.alt)}">`
          : `          <span class="mini-product palette-${escapeHtml(p.palette)}" aria-hidden="true">${letter}</span>`;
      const compareHtml =
        p.compareAtCents && p.compareAtCents > p.priceCents
          ? ` <s class="compare-price">${escapeHtml(money(p.compareAtCents))}</s>`
          : "";
      return [
        `        <a class="product-card" href="${prefix}products/${slug}.html">`,
        mediaHtml,
        `          <strong>${escapeHtml(p.name)}</strong>`,
        `          <span class="price">${escapeHtml(money(p.priceCents))}${compareHtml}</span>`,
        "        </a>",
      ].join("\n");
    })
    .join("\n");

  const aboutHtml = `
      <section class="editorial-section" id="about">
        <div class="section-eyebrow">BRAND STORY</div>
        <h2>About ${brand}</h2>
        <p>${escapeHtml(
          site.description || `${site.brand} — thoughtfully crafted objects.`,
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
    cssHref: prefix+"assets/site.css",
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
        <a href="${prefix}index.html#collection">COLLECTION</a>
        <a href="${prefix}index.html#about">ABOUT</a>${faqItems.length > 0 ? `\n        <a href="${prefix}index.html#faq">FAQ</a>` : ""}${hasPolicy ? `\n        <a href="${prefix}index.html#policies">POLICY</a>` : ""}
      </nav>
    </header>
    <main>
      <section class="site-hero">
        <div class="hero-copy">
          <h1>${escapeHtml(site.headline)}</h1>
          <p class="hero-description">${escapeHtml(site.description)}</p>
          <div class="hero-actions">
            <a class="hero-cta" href="${prefix}index.html#collection">Collection ↗</a>${externalCtaHtml}
          </div>
        </div>
        <div class="hero-art" aria-hidden="true">
          <span class="hero-arch"><span>${initial}</span></span>
        </div>
      </section>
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

function renderProductHtml(
  product: Product,
  prefix: string,
  site?: SiteDraft,
): string {

  const letter = escapeHtml(product.name.charAt(0) || "·");
  const title = product.name;
  const available = product.media.map(ref=>({ref,path:prefix+ref.path}));
  const mediaHtml =
    available.length > 0
      ? [
          `      <div class="detail-gallery">`,
          `        <img class="detail-media detail-media-img" src="${escapeHtml(available[0].path)}" alt="${escapeHtml(available[0].ref.alt)}">`,
          ...(available.length > 1
            ? [
                `        <div class="detail-thumbs">`,
                ...available
                  .slice(1)
                  .map(
                    (item) =>
                      `          <img class="detail-thumb-img" src="${escapeHtml(item.path)}" alt="${escapeHtml(item.ref.alt)}">`,
                  ),
                `        </div>`,
              ]
            : []),
          `      </div>`,
        ].join("\n")
      : `      <span class="detail-media palette-${escapeHtml(product.palette)}" aria-hidden="true">${letter}</span>`;

  const buyUrl =
    sellerLink(product.externalUrl) ??
    sellerLink(site?.externalStoreUrl);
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
    cssHref: prefix+"assets/site.css",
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
      <a class="logo" href="${prefix}index.html">${escapeHtml(site?.brand || product.name)}</a>
      <nav class="nav-links" aria-label="Primary">
        <a href="${prefix}index.html#collection">COLLECTION</a>
        <a href="${prefix}index.html#about">ABOUT</a>
      </nav>
    </header>
    <main class="product-detail">
      <a class="back-link" href="${prefix}index.html">← 返回首页</a>
${mediaHtml}
      <div class="detail-copy">
        <p class="detail-category">SKU ${escapeHtml(product.sku)}</p>
        <h1>${escapeHtml(product.name)}</h1>
        <p class="detail-price">${escapeHtml(money(product.priceCents))}${
          product.compareAtCents && product.compareAtCents > product.priceCents
            ? ` <s class="compare-price">${escapeHtml(money(product.compareAtCents))}</s>`
            : ""
        }</p>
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
function renderSiteCss(template: string, site?: SiteDraft): string {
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

function renderSitemap(paths: string[], siteUrl: string | null): string {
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
