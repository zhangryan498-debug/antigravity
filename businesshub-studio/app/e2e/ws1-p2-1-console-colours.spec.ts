import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

// WS1 slice 16 (P2-1; VS-COLOR-01/02/05/06, VS-ELEV-01, VS-GOV-01). Console
// rules outside :root and Console TS/TSX hold 0 raw colour literals (#hex,
// rgb/rgba/hsl/hsla); legacy alert hex triples are gone; no warm fallbacks or
// undefined --border / --surface-subtle references remain. Scope B Storefront
// Preview (visual-standard.md:18) is listed as out of scope, never hidden.
// Zero new visible text.

const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const RAW = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(/i;
const LEGACY = ["#8c3a32", "#8c2f27", "#fdf1f0", "#e3b7b1", "#b7c6d5", "#d98a92"];
const SCOPE_B =
  /^\.(?:template-swatch|swatch-\d|site-canvas|site-nav|site-preview|site-hero|hero-|orb-|site-feature-strip|site-products-heading|site-product|mini-product|product-bag|product-candle|product-lamp|site-pdp)/;
const isScopeB = (sel: string) => sel.split(",").every((p) => SCOPE_B.test(p.trim()));

type Decl = { line: number; selector: string; declaration: string };
function declarations(src: string): Decl[] {
  const text = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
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
const css = declarations(readFileSync(join(SRC, "styles.css"), "utf8"));

test("WS1 P2-1: 0 raw colour literals in Console CSS rules outside :root", () => {
  const raw = css.filter((d) => RAW.test(d.declaration));
  const outOfScope = raw.filter((d) => isScopeB(d.selector));
  for (const d of outOfScope) console.log(`OUT_OF_SCOPE ${fmt(d)} - Scope B Storefront Preview (Slice 17)`);
  const inScope = raw.filter((d) => !isScopeB(d.selector));
  console.log(`IN_SCOPE_HITS=${inScope.length} OUT_OF_SCOPE_HITS=${outOfScope.length}`);
  expect(inScope.map(fmt)).toEqual([]);
});

test("WS1 P2-1: legacy alert hex, warm fallbacks and undefined vars are gone", () => {
  expect(css.filter((d) => LEGACY.some((h) => d.declaration.toLowerCase().includes(h))).map(fmt)).toEqual([]);
  expect(css.filter((d) => /var\(\s*--(?:border|surface-subtle)\b/.test(d.declaration)).map(fmt)).toEqual([]);
  expect(css.filter((d) => /var\(\s*--[\w-]+\s*,[^)]*(?:#|rgb|hsl)/i.test(d.declaration)).map(fmt)).toEqual([]);
});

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

const TS_OUT_OF_SCOPE: { file: string; match: (l: string) => boolean }[] = [
  { file: "domain/model.ts", match: () => true }, // SITE_TEMPLATES storefront theme palettes (Scope B)
  { file: "domain/staticExport.ts", match: () => true }, // exported Storefront site markup (Scope B)
  { file: "features.tsx", match: (l) => l.trim() === 'color: "#fff",' }, // Storefront Preview inline style
];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

test("WS1 P2-1: 0 raw colour literals in Console TS/TSX", () => {
  const hits: string[] = [];
  for (const f of walk(SRC)) {
    const rel = relative(SRC, f).replace(/\\/g, "/");
    readFileSync(f, "utf8").split("\n").forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*") || !RAW.test(l)) return;
      if (TS_OUT_OF_SCOPE.some((r) => r.file === rel && r.match(l))) return;
      hits.push(`src/${rel}:${i + 1} ${t}`);
    });
  }
  expect(hits).toEqual([]);
});
