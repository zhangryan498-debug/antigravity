import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { STOREFRONT_THEME_TOKENS } from "../src/domain/staticExport";

// WS1 slice 17 (P2-1 Scope B, Storefront Preview --shop-* tokens).
// Live Chromium getComputedStyle across all five storefront themes: the
// canvas, swatches, hero CTA and PDP resolve to real colours, the CTA and PDP
// rendered foreground/background pairs meet WCAG 2.x >= 4.5:1, and each theme
// paints a distinct canvas. Screenshots are written only when
// WS1_SLICE17_SCREENS_DIR is set; assertions always run. Read-only: links are
// never followed, no new visible text or accessible names are added.
const OUT = process.env.WS1_SLICE17_SCREENS_DIR;
const THEMES = [
  { id: "atelier", name: "Minimal Atelier" },
  { id: "soft", name: "Soft Goods" },
  { id: "objects", name: "Objects / 01" },
  { id: "monochrome", name: "Noir Monograph" },
  { id: "botanica", name: "Botanica Terra" },
] as const;

type Rgba = { r: number; g: number; b: number; a: number };
const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };
function parseColor(value: string): Rgba {
  const m = value.match(/rgba?\(([^)]+)\)/);
  if (!m) throw new Error(`Unparsable colour: ${value}`);
  const [r, g, b, a = "1"] = m[1].split(/[ ,/]+/).filter(Boolean);
  return { r: Number(r), g: Number(g), b: Number(b), a: Number(a) };
}
/** "#rrggbb" theme token -> the "rgb(r, g, b)" form getComputedStyle returns. */
function hexToRgb(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`Unexpected theme token colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}
const over = (t: Rgba, u: Rgba): Rgba => ({
  r: t.r * t.a + u.r * (1 - t.a),
  g: t.g * t.a + u.g * (1 - t.a),
  b: t.b * t.a + u.b * (1 - t.a),
  a: 1,
});
function luminance({ r, g, b }: Rgba): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

type Probe = { color: string; bgChain: string[]; bgImage: string; shopVar: Record<string, string> };
/** Computed colour, the background-color chain up to <html>, and resolved --shop-* vars. */
async function probe(el: Locator, vars: string[] = []): Promise<Probe> {
  return el.evaluate((node, names) => {
    const cs = getComputedStyle(node);
    const bgChain: string[] = [];
    for (let n: Element | null = node; n; n = n.parentElement) bgChain.push(getComputedStyle(n).backgroundColor);
    const shopVar: Record<string, string> = {};
    for (const name of names) {
      const p = document.createElement("span");
      p.setAttribute("aria-hidden", "true");
      p.style.color = `var(${name})`;
      node.appendChild(p);
      shopVar[name] = getComputedStyle(p).color;
      p.remove();
    }
    return { color: cs.color, bgChain, bgImage: cs.backgroundImage, shopVar };
  }, vars);
}
/** Composite the ancestor background chain (outermost first) over white. */
function effectiveBg(chain: string[]): Rgba {
  return [...chain].reverse().reduce((acc, c) => over(parseColor(c), acc), WHITE);
}
function pair(p: Probe) {
  const bg = effectiveBg(p.bgChain);
  const fg = over(parseColor(p.color), bg);
  return { fg: p.color, bg: `rgb(${bg.r.toFixed(0)}, ${bg.g.toFixed(0)}, ${bg.b.toFixed(0)})`, ratio: contrast(fg, bg) };
}

async function openBuilder(page: Page) {
  await page.goto("/");
  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "站点生成" }).click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "一键填入完整门面预设" }).click();
  await page.getByLabel("外部线上店铺结算地址").fill("https://example.test/");
}

test.describe("WS1 P2-1 Scope B: storefront --shop-* tokens across 5 themes", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("swatches 1..5 resolve --shop-swatch-bg gradients", async ({ page }) => {
    await openBuilder(page);
    for (let i = 1; i <= 5; i++) {
      const sw = page.locator(`.template-swatch.swatch-${i}`).first();
      const p = await probe(sw.locator("span"), ["--shop-swatch-text"]);
      const img = await sw.evaluate((n) => getComputedStyle(n).backgroundImage);
      expect(img, `swatch-${i} background-image`).toMatch(/^linear-gradient\(/);
      expect(img, `swatch-${i} gradient stops are resolved colours`).toMatch(/rgb\(/);
      expect(p.color, `swatch-${i} span colour = var(--shop-swatch-text)`).toBe(p.shopVar["--shop-swatch-text"]);
    }
  });

  test("canvas, hero CTA and PDP resolve and meet 4.5:1 in every theme", async ({ page }) => {
    await openBuilder(page);
    const canvas = page.getByTestId("interactive-storefront-canvas");
    const report: string[] = [];
    const canvasBgs = new Set<string>();
    for (const theme of THEMES) {
      await page.locator(".template-card", { hasText: theme.name }).click();
      await expect(page.locator(".template-card.selected", { hasText: theme.name })).toBeVisible();
      await canvas.evaluate((n) => n.scrollTo(0, 0));
      // React writes the canvas background/colour and the hero CTA background as
      // inline styles from the same STOREFRONT_THEME_TOKENS entry in one commit.
      // playwright.config.ts sets reducedMotion: "reduce", so the
      // prefers-reduced-motion block in styles.css applies
      // transition-duration: .01ms !important to *; with CSS's initial
      // transition-property: all, each inline colour change starts a 0.01ms
      // transition that briefly holds computed styles at the previous theme.
      // A check comparing canvas ink with CTA background can therefore pass on
      // the previous theme, and separate probe() round-trips can straddle the
      // transition end. Wait on one atomic read of all three values matching
      // this theme's exact tokens before sampling.
      const cta = canvas.locator("a.site-hero-ext-btn");
      await expect(cta).toBeVisible();
      const want = { bg: hexToRgb(STOREFRONT_THEME_TOKENS[theme.id].bg), ink: hexToRgb(STOREFRONT_THEME_TOKENS[theme.id].ink) };
      await expect
        .poll(
          () =>
            canvas.evaluate((n, w) => {
              const cs = getComputedStyle(n);
              const btn = n.querySelector("a.site-hero-ext-btn");
              const ctaBg = btn ? getComputedStyle(btn).backgroundColor : null;
              return cs.backgroundColor === w.bg && cs.color === w.ink && ctaBg === w.ink;
            }, want),
          { message: `${theme.id} canvas bg/ink and hero CTA background match ${theme.id} tokens`, timeout: 5000 },
        )
        .toBe(true);

      const cv = await probe(canvas, ["--shop-canvas", "--shop-ink", "--shop-on-ink"]);
      expect(cv.bgChain[0], `${theme.id} canvas background = ${theme.id} bg token`).toBe(want.bg);
      expect(cv.color, `${theme.id} canvas ink = ${theme.id} ink token`).toBe(want.ink);
      canvasBgs.add(cv.bgChain[0]);
      for (const [k, v] of Object.entries(cv.shopVar)) expect(v, `${theme.id} ${k} resolves`).toMatch(/^rgba?\(/);

      const ctaP = await probe(cta, ["--shop-on-ink"]);
      expect(ctaP.color, `${theme.id} hero CTA ink = var(--shop-on-ink)`).toBe(ctaP.shopVar["--shop-on-ink"]);
      expect(ctaP.bgChain[0], `${theme.id} hero CTA background = ${theme.id} ink token`).toBe(want.ink);
      expect(ctaP.bgChain[0], `${theme.id} hero CTA background = canvas ink`).toBe(cv.color);
      const ctaPair = pair(ctaP);
      report.push(`${theme.id} hero-cta fg=${ctaPair.fg} bg=${ctaPair.bg} ratio=${ctaPair.ratio.toFixed(2)}`);
      expect(ctaPair.ratio, `${theme.id} hero CTA contrast`).toBeGreaterThanOrEqual(4.5);
      if (OUT) {
        mkdirSync(OUT, { recursive: true });
        await canvas.screenshot({ path: join(OUT, `slice-17-${theme.id}-home-1440x900.png`) });
      }

      await canvas.locator(".site-product-card-interactive").first().click();
      const pdp = canvas.getByTestId("storefront-pdp-view");
      await expect(pdp).toBeVisible();
      const targets: [string, string][] = [
        ["pdp-title", ".site-pdp-title"],
        ["pdp-price", ".site-pdp-price"],
        ["pdp-desc", ".site-pdp-desc"],
        ["pdp-buy-cta", "a.site-pdp-buy-btn"],
      ];
      for (const [label, sel] of targets) {
        const el = pdp.locator(sel).first();
        await expect(el, `${theme.id} ${label} visible`).toBeVisible();
        const pr = pair(await probe(el));
        report.push(`${theme.id} ${label} fg=${pr.fg} bg=${pr.bg} ratio=${pr.ratio.toFixed(2)}`);
        expect(pr.ratio, `${theme.id} ${label} contrast`).toBeGreaterThanOrEqual(4.5);
      }
      const buy = await probe(pdp.locator("a.site-pdp-buy-btn"), ["--shop-on-ink"]);
      expect(buy.color, `${theme.id} PDP buy ink = var(--shop-on-ink)`).toBe(buy.shopVar["--shop-on-ink"]);
      if (OUT) await canvas.screenshot({ path: join(OUT, `slice-17-${theme.id}-pdp-1440x900.png`) });
      await pdp.locator(".site-pdp-back").click();
      await expect(pdp).toBeHidden();
    }
    for (const line of report) console.log(`SLICE17_PAIR ${line}`);
    expect(canvasBgs.size, "each theme paints a distinct canvas background").toBe(THEMES.length);
  });
});
