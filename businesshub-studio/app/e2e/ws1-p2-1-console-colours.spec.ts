import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

// WS1 slice 16 (P2-1; VS-COLOR-01/02/03/05/06, VS-ELEV-01, VS-GOV-01, VS-A11Y-01).
// Static: Console rules outside :root and Console TS/TSX hold 0 raw colour
// literals (#hex, rgb/rgba/hsl/hsla); legacy alert hex triples are gone; every
// var(--*) used in styles.css is defined in styles.css. Scope B Storefront
// Preview (visual-standard.md:18) is listed as out of scope, never hidden.
// Browser (Round 2): Chromium getComputedStyle resolves the Slice 16 tokens and
// the Console text pairs meet contrast. Probes are aria-hidden, text-free and
// removed afterwards; zero new visible text or accessible names.

const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const RAW = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(/i;
const LEGACY = ["#8c3a32", "#8c2f27", "#fdf1f0", "#e3b7b1", "#b7c6d5", "#d98a92"];
const SCOPE_B =
  /^\.(?:template-swatch|swatch-\d|site-canvas|site-nav|site-preview|site-hero|hero-|orb-|site-feature-strip|site-products-heading|site-product|mini-product|product-bag|product-candle|product-lamp|site-pdp)/;
const isScopeB = (sel: string) => sel.split(",").every((p) => SCOPE_B.test(p.trim()));

type Decl = { line: number; selector: string; declaration: string };
const blankCssComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
function declarations(src: string): Decl[] {
  const text = blankCssComments(src);
  const stack: string[] = [];
  const out: Decl[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c !== "{" && c !== "}" && c !== ";") continue;
    const chunk = text.slice(start, i);
    if (c === "{") stack.push(chunk.trim().replace(/\s+/g, " "));
    else if (chunk.trim() && !stack.some((s) => /(^|[\s,]):root\b/.test(s))) {
      out.push({
        line: text.slice(0, start + chunk.search(/\S/)).split("\n").length,
        selector: stack[stack.length - 1] ?? "",
        declaration: chunk.trim().replace(/\s+/g, " "),
      });
    }
    if (c === "}") stack.pop();
    start = i + 1;
  }
  return out;
}

const fmt = (d: Decl) => `:${d.line} ${d.selector} { ${d.declaration} }`;
const cssSrc = readFileSync(join(SRC, "styles.css"), "utf8");
const css = declarations(cssSrc);

test("WS1 P2-1: 0 raw colour literals in Console CSS rules outside :root", () => {
  const raw = css.filter((d) => RAW.test(d.declaration));
  const outOfScope = raw.filter((d) => isScopeB(d.selector));
  for (const d of outOfScope) console.log(`OUT_OF_SCOPE ${fmt(d)} - Scope B Storefront Preview (Slice 17)`);
  const inScope = raw.filter((d) => !isScopeB(d.selector));
  console.log(`IN_SCOPE_HITS=${inScope.length} OUT_OF_SCOPE_HITS=${outOfScope.length}`);
  expect(inScope.map(fmt)).toEqual([]);
});

test("WS1 P2-1: legacy alert hex, raw fallbacks and undefined custom properties are gone", () => {
  expect(css.filter((d) => LEGACY.some((h) => d.declaration.toLowerCase().includes(h))).map(fmt)).toEqual([]);
  expect(css.filter((d) => /var\(\s*--[\w-]+\s*,[^)]*(?:#|rgb|hsl)/i.test(d.declaration)).map(fmt)).toEqual([]);
  expect(undefinedVarRefs(blankCssComments(cssSrc))).toEqual([]);
});

// Round 3: match var(--x) across the whole comment-blanked text (no per-line
// split) so a multiline `var(\n  --x\n)` is caught; line from the match offset.
function undefinedVarRefs(text: string): string[] {
  const defined = new Set([...text.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  const refs: string[] = [];
  for (const m of text.matchAll(/var\(\s*(--[\w-]+)/g)) {
    if (defined.has(m[1])) continue;
    refs.push(`styles.css:${text.slice(0, (m.index ?? 0) + m[0].indexOf(m[1])).split("\n").length} ${m[1]}`);
  }
  return refs;
}

test("WS1 P2-1: diff rows and the invalid alt field use semantic tokens", () => {
  const find = (sel: string, prop: string) =>
    css.find((d) => d.selector === sel && d.declaration.startsWith(prop))?.declaration;
  expect(find(".diff-item.diff-modified", "background")).toBe("background: var(--amber-soft)");
  expect(find(".diff-item.diff-added", "background")).toBe("background: var(--teal-soft)");
  expect(find(".diff-item.diff-removed", "background")).toBe("background: var(--red-soft)");
  expect(find(".diff-modified .diff-badge", "color")).toBe("color: var(--amber-ink)");
  expect(find(".diff-added .diff-badge", "color")).toBe("color: var(--teal-ink)");
  expect(find(".diff-removed .diff-badge", "color")).toBe("color: var(--red-ink)");
  expect(find('.image-cell-alt[aria-invalid="true"]', "border-color")).toBe("border-color: var(--red)");
});

// Blank /* */ and // comments (outside string literals) so line numbers hold.
function stripTsComments(src: string): string {
  let out = "";
  let q: string | null = null;
  for (let i = 0; i < src.length; ) {
    const c = src[i];
    const n = src[i + 1];
    if (q) {
      if (c === "\\") { out += c + (n ?? ""); i += 2; continue; }
      if (c === q || (c === "\n" && q !== "`")) q = null;
      out += c; i++; continue;
    }
    if (c === "/" && n === "*") {
      const e = src.indexOf("*/", i + 2);
      const end = e < 0 ? src.length : e + 2;
      out += src.slice(i, end).replace(/[^\n]/g, " "); i = end; continue;
    }
    if (c === "/" && n === "/" && src[i - 1] !== ":") {
      const e = src.indexOf("\n", i);
      const end = e < 0 ? src.length : e;
      out += " ".repeat(end - i); i = end; continue;
    }
    if (c === '"' || c === "'" || c === "`") q = c;
    out += c; i++;
  }
  return out;
}

// 1-based inclusive line range of `export const templates = [ ... ];` (the
// SITE_TEMPLATES storefront theme palettes) in domain/model.ts.
function templatesRange(src: string): [number, number] {
  const lines = src.split("\n");
  const start = lines.findIndex((l) => /^export const templates = \[/.test(l));
  const end = lines.findIndex((l, i) => start >= 0 && i > start && /^\];/.test(l));
  return start < 0 || end < 0 ? [0, -1] : [start + 1, end + 1];
}

const TS_OUT_OF_SCOPE: { file: string; match: (l: string, line: number, src: string) => boolean }[] = [
  { file: "domain/model.ts", match: (_l, n, src) => { const [a, b] = templatesRange(src); return n >= a && n <= b; } },
  { file: "domain/staticExport.ts", match: () => true }, // exported Storefront site markup (Scope B)
  // Storefront Preview anchor inline style, bound to the two anchor opening tags (Round 3)
  { file: "features.tsx", match: (_l, n, src) => storefrontFffLines(src).includes(n) },
];

// Round 3: 1-based inclusive line ranges of the two Storefront Preview anchor
// opening tags (`<a` .. `>`) in features.tsx; `color: "#fff",` is exempt only
// inside one of them and only when it occurs at most once in that anchor.
const STOREFRONT_ANCHORS = ["site-pdp-buy-btn", "site-hero-ext-btn"];
function anchorRanges(src: string): [number, number][] {
  const lines = src.split("\n");
  return STOREFRONT_ANCHORS.flatMap((cls): [number, number][] => {
    const at = lines.flatMap((l, i) => (l.includes(`className="${cls}"`) ? [i] : []));
    if (at.length !== 1) return [];
    let s = at[0];
    while (s >= 0 && !/^\s*<a(\s|$)/.test(lines[s])) s--;
    let e = at[0];
    while (e < lines.length && lines[e].trim() !== ">") e++;
    return s < 0 || e >= lines.length ? [] : [[s + 1, e + 1]];
  });
}
function storefrontFffLines(src: string): number[] {
  const lines = src.split("\n");
  return anchorRanges(src).flatMap(([a, b]) => {
    const hits: number[] = [];
    for (let n = a; n <= b; n++) if (lines[n - 1].trim() === 'color: "#fff",') hits.push(n);
    return hits.length === 1 ? hits : [];
  });
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

function tsHits(rel: string, src: string): string[] {
  const hits: string[] = [];
  stripTsComments(src).split("\n").forEach((l, i) => {
    if (!RAW.test(l)) return;
    if (TS_OUT_OF_SCOPE.some((r) => r.file === rel && r.match(l, i + 1, src))) return;
    hits.push(`src/${rel}:${i + 1} ${l.trim()}`);
  });
  return hits;
}

test("WS1 P2-1: 0 raw colour literals in Console TS/TSX", () => {
  const hits = walk(SRC).flatMap((f) => tsHits(relative(SRC, f).replace(/\\/g, "/"), readFileSync(f, "utf8")));
  expect(hits).toEqual([]);
});

test("WS1 P2-1: planted probes - undefined var() single/multiline and Console #fff are caught", () => {
  // Planted strings only; app/src is read, never written.
  const base = blankCssComments(cssSrc);
  const n = base.split("\n").length;
  const single = `${base}\n.p21-probe { color: var(--missing-console-ink); }\n`;
  const multi = `${base}\n.p21-probe {\n  color: var(\n    --missing-console-ink\n  );\n}\n`;
  const def = ":root { --missing-console-ink: #1f2937; }\n";
  expect(undefinedVarRefs(single)).toEqual([`styles.css:${n + 1} --missing-console-ink`]);
  expect(undefinedVarRefs(multi)).toEqual([`styles.css:${n + 3} --missing-console-ink`]);
  expect(undefinedVarRefs(single + def)).toEqual([]);
  expect(undefinedVarRefs(multi + def)).toEqual([]);

  const feat = readFileSync(join(SRC, "features.tsx"), "utf8");
  const lines = feat.split("\n");
  expect(storefrontFffLines(feat)).toEqual([420, 490]);
  expect(tsHits("features.tsx", feat)).toEqual([]);
  const btn = lines.findIndex((l) => /^\s*<button\b/.test(l));
  expect(btn).toBeGreaterThanOrEqual(0);
  expect(anchorRanges(feat).some(([a, b]) => btn + 1 >= a && btn + 1 <= b)).toBe(false);
  const planted = [...lines.slice(0, btn + 1), "style={{", '  color: "#fff",', "}}", ...lines.slice(btn + 1)].join("\n");
  expect(tsHits("features.tsx", planted)).toEqual([`src/features.tsx:${btn + 3} color: "#fff",`]);
  const dup = lines.slice();
  dup.splice(419, 0, '                        color: "#fff",');
  expect(tsHits("features.tsx", dup.join("\n"))).toEqual([
    'src/features.tsx:420 color: "#fff",',
    'src/features.tsx:421 color: "#fff",',
  ]);
});

type Rgba = { r: number; g: number; b: number; a: number };
function parseColor(v: string): Rgba {
  const m = v.match(/rgba?\(([^)]+)\)/);
  if (!m) throw new Error(`Unparsable colour: ${v}`);
  const [r, g, b, a = "1"] = m[1].split(/[ ,/]+/).filter(Boolean);
  return { r: Number(r), g: Number(g), b: Number(b), a: Number(a) };
}
const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };
const over = (t: Rgba, b: Rgba): Rgba => ({
  r: t.r * t.a + b.r * (1 - t.a), g: t.g * t.a + b.g * (1 - t.a), b: t.b * t.a + b.b * (1 - t.a), a: 1,
});
const mix = (a: Rgba, b: Rgba, t: number): Rgba => ({
  r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: 1,
});
function luminance({ r, g, b }: Rgba): number {
  const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function ratio(a: Rgba, b: Rgba): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
const solid = (v: string, under: Rgba = WHITE) => over(parseColor(v), under);
// Lowest ratio of `fg` across a computed linear-gradient (stops and 4 samples per segment).
function minOverGradient(fg: string, bgImage: string): number {
  const stops = [...bgImage.matchAll(/rgba?\([^)]*\)/g)].map((m) => solid(m[0]));
  expect(stops.length, `gradient stops in ${bgImage}`).toBeGreaterThanOrEqual(2);
  let min = Infinity;
  for (let i = 0; i < stops.length - 1; i++)
    for (let k = 0; k <= 4; k++) min = Math.min(min, ratio(solid(fg), mix(stops[i], stops[i + 1], k / 4)));
  return min;
}

test("WS1 P2-1: Chromium resolves Console colour tokens and contrast (getComputedStyle)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".workspace-avatar").first()).toBeVisible();

  const probe = await page.evaluate(() => {
    const mk = (tag: string, cls: string, parent: Element = document.body, attrs: Record<string, string> = {}) => {
      const e = document.createElement(tag);
      e.className = cls;
      e.setAttribute("aria-hidden", "true");
      e.setAttribute("data-p21-probe", "");
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      parent.appendChild(e);
      return e;
    };
    const res = (prop: string, value: string, parent: Element = document.body) => {
      const d = mk("div", "", parent);
      d.style.setProperty(prop, value);
      const v = getComputedStyle(d).getPropertyValue(prop);
      d.remove();
      return v;
    };
    const cs = (el: Element, prop: string, pseudo?: string) => getComputedStyle(el, pseudo ?? null).getPropertyValue(prop);
    const rows: { name: string; actual: string; expected: string }[] = [];
    const check = (name: string, el: Element, prop: string, value: string, parent?: Element, pseudo?: string) =>
      rows.push({ name: `${name} { ${prop}: ${value} }`, actual: cs(el, prop, pseudo), expected: res(prop, value, parent) });

    const avatar = document.querySelector(".workspace-avatar")!;
    check(".workspace-avatar", avatar, "color", "var(--on-accent)");
    check(".workspace-avatar", avatar, "background-image", "linear-gradient(145deg, var(--avatar-workspace-from), var(--avatar-workspace-to))");
    check(".workspace-avatar", avatar, "box-shadow", "inset 0 0 0 1px var(--alpha-white-18)");

    const stack = mk("div", "avatar-stack");
    const spans = [mk("span", "", stack), mk("span", "", stack), mk("span", "", stack)];
    check(".avatar-stack span:nth-child(2)", spans[1], "background-color", "var(--avatar-accent)");
    const asset = mk("div", "asset-preview");
    check(".asset-preview", asset, "color", "var(--asset-preview-ink)");
    check(".asset-preview", asset, "background-image", "linear-gradient(145deg, var(--asset-preview-from), var(--asset-preview-to))");

    const canvas = mk("div", "site-canvas");
    const arch = mk("div", "hero-arch", canvas);
    check(".hero-arch", arch, "box-shadow", "var(--shop-arch-shadow)", canvas);
    check(".hero-arch::after", arch, "box-shadow", "var(--shop-arch-inset-shadow)", canvas, "::after");
    const sel = mk("div", "canvas-selection", canvas);
    const label = mk("span", "selection-label", sel);
    const handle = mk("span", "selection-handle", sel);
    check(".canvas-selection", sel, "border-top-color", "var(--alpha-indigo-70)");
    check(".selection-label", label, "color", "var(--on-accent)");
    check(".selection-label", label, "background-color", "var(--indigo)");
    check(".selection-handle", handle, "background-color", "var(--indigo)");
    check(".selection-handle", handle, "border-top-color", "var(--surface)");
    check(".selection-handle", handle, "box-shadow", "var(--ring-selection-handle)");

    const alt = mk("input", "image-cell-alt", document.body, { "aria-invalid": "true", tabindex: "-1" });
    check('.image-cell-alt[aria-invalid="true"]', alt, "border-top-color", "var(--red)");

    const list = mk("ul", "diff-item-list");
    const diffs = (["modified", "added", "removed"] as const).map((s) => {
      const fam = { modified: "amber", added: "teal", removed: "red" }[s];
      const li = mk("li", `diff-item diff-${s}`, list);
      const badge = mk("span", "diff-badge", li);
      check(`.diff-item.diff-${s}`, li, "background-color", `var(--${fam}-soft)`);
      check(`.diff-${s} .diff-badge`, badge, "color", `var(--${fam}-ink)`);
      return { s, color: cs(badge, "color"), bg: cs(li, "background-color") };
    });

    const danger = mk("button", "button button-danger", document.body, {
      tabindex: "-1", "data-p21-danger": "", style: "position: fixed; top: 0; left: 0; z-index: 2147483647",
    });
    check(".button-danger", danger, "border-top-color", "var(--red-border)");
    check(".button-danger", danger, "color", "var(--red-ink)");
    check(".button-danger", danger, "background-color", "var(--red-soft)");

    return {
      rows,
      avatar: { color: cs(avatar, "color"), bg: cs(avatar, "background-image") },
      stack2: { color: cs(spans[1], "color"), bg: cs(spans[1], "background-color") },
      asset: { color: cs(asset, "color"), bg: cs(asset, "background-image") },
      alt: { border: cs(alt, "border-top-color"), bg: cs(alt, "background-color") },
      diffs,
      rest: { color: cs(danger, "color"), bg: cs(danger, "background-color") },
      hover: {
        border: res("border-top-color", "var(--red)"),
        color: res("color", "var(--red-ink-strong)"),
        bg: res("background-color", "var(--red-soft-strong)"),
      },
    };
  });

  const unresolved = (v: string) => v === "" || v === "none" || v === "rgba(0, 0, 0, 0)";
  expect(probe.rows.filter((r) => r.actual !== r.expected || unresolved(r.expected))
    .map((r) => `${r.name}: actual ${r.actual} expected ${r.expected}`)).toEqual([]);

  // VS-A11Y-01: 13px/700 avatar initial and 7px avatar-stack initials (normal text, >= 4.5:1).
  expect(minOverGradient(probe.avatar.color, probe.avatar.bg), ".workspace-avatar text").toBeGreaterThanOrEqual(4.5);
  expect(ratio(solid(probe.stack2.color), solid(probe.stack2.bg)), ".avatar-stack span:nth-child(2)").toBeGreaterThanOrEqual(4.5);
  expect(minOverGradient(probe.asset.color, probe.asset.bg), ".asset-preview ink").toBeGreaterThanOrEqual(4.5);
  for (const d of probe.diffs)
    expect(ratio(solid(d.color), solid(d.bg)), `.diff-${d.s} .diff-badge`).toBeGreaterThanOrEqual(4.5);
  expect(ratio(solid(probe.rest.color), solid(probe.rest.bg)), ".button-danger rest").toBeGreaterThanOrEqual(4.5);
  // WCAG 1.4.11: invalid alt field boundary >= 3.0:1 against its fill.
  const altFill = solid(probe.alt.bg);
  expect(ratio(solid(probe.alt.border, altFill), altFill), ".image-cell-alt[aria-invalid] border").toBeGreaterThanOrEqual(3);

  const danger = page.locator("[data-p21-danger]");
  await danger.hover();
  const hoverStyle = () => danger.evaluate((e) => {
    const s = getComputedStyle(e);
    return { border: s.borderTopColor, color: s.color, bg: s.backgroundColor };
  });
  await expect.poll(hoverStyle).toEqual(probe.hover);
  expect(ratio(solid(probe.hover.color), solid(probe.hover.bg)), ".button-danger:hover").toBeGreaterThanOrEqual(4.5);
  await page.locator("[data-p21-probe]").evaluateAll((els) => els.forEach((e) => e.remove()));

  // App.tsx:1325 import-error alert card border resolves var(--red).
  await page.getByLabel("选择备份文件").setInputFiles({
    name: "p21-invalid.json", mimeType: "application/json", buffer: Buffer.from("{", "utf-8"),
  });
  const alertCard = page.locator('.card[role="alert"]');
  await expect(alertCard).toBeVisible();
  const border = await alertCard.evaluate((el) => {
    const d = document.createElement("div");
    d.setAttribute("aria-hidden", "true");
    d.style.borderTopColor = "var(--red)";
    document.body.appendChild(d);
    const expected = getComputedStyle(d).borderTopColor;
    d.remove();
    return { actual: getComputedStyle(el).borderTopColor, expected };
  });
  expect(border.expected).not.toBe("rgba(0, 0, 0, 0)");
  expect(border.actual).toBe(border.expected);
  expect(ratio(solid(border.actual), WHITE), "import-error alert border").toBeGreaterThanOrEqual(3);
});
