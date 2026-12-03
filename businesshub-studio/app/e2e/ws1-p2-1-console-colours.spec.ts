import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import ts from "typescript";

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

// Round 5 (Role 1 R4 item 1): blank comments from the TypeScript AST trivia
// (leading trivia of every leaf token + JSDoc nodes). Regex literals, strings,
// templates and JSX text are tokens and stay intact; length and \n/\r kept.
function blankTsComments(sf: ts.SourceFile, src: string): string {
  const chars = src.split("");
  const blankRange = (a: number, b: number) => {
    for (let i = a; i < b; i++) if (chars[i] !== "\n" && chars[i] !== "\r") chars[i] = " ";
  };
  const walkTokens = (node: ts.Node): void => {
    const kids = node.getChildren(sf);
    if (kids.length === 0) {
      blankRange(node.pos, node.getStart(sf, false));
      return;
    }
    for (const k of kids) {
      if (ts.isJSDoc(k)) blankRange(k.pos, k.end);
      else walkTokens(k);
    }
  };
  walkTokens(sf);
  return chars.join("");
}

// 1-based inclusive line range of `export const templates = [ ... ];` (the
// SITE_TEMPLATES storefront theme palettes) in domain/model.ts.
function templatesRange(src: string): [number, number] {
  const lines = src.split("\n");
  const start = lines.findIndex((l) => /^export const templates = \[/.test(l));
  const end = lines.findIndex((l, i) => start >= 0 && i > start && /^\];/.test(l));
  return start < 0 || end < 0 ? [0, -1] : [start + 1, end + 1];
}

type Exempt = (offset: number, line: number) => boolean;
const TS_OUT_OF_SCOPE: { file: string; prepare: (src: string, sf: ts.SourceFile, text: string) => Exempt }[] = [
  { file: "domain/model.ts", prepare: (src) => { const [a, b] = templatesRange(src); return (_o, n) => n >= a && n <= b; } },
  { file: "domain/staticExport.ts", prepare: () => () => true }, // exported Storefront site markup (Scope B)
  // Storefront Preview <a> style `color: "#fff"`, bound by the TSX AST (Round 4)
  { file: "features.tsx", prepare: (_src, sf, text) => {
    const spans = storefrontFffSpans(sf, text);
    return (o) => spans.some(([s, e]) => o >= s && o < e);
  } },
];

// Round 4 (Role 1 R3 item 1): AST-exact exemption. The `<a>` JSX opening /
// self-closing element with static className exactly "site-pdp-buy-btn" or
// "site-hero-ext-btn" must be unique per class; only that element's own
// `style={{ ... }}` object is inspected, it must hold exactly 1 raw colour
// literal, and that literal must be the value of `color: "#fff"`. Returns the
// [start, end) character spans of the exempt "#fff" string literals.
const RAW_G = new RegExp(RAW.source, "gi");
const STOREFRONT_ANCHORS = ["site-pdp-buy-btn", "site-hero-ext-btn"];
type JsxTag = ts.JsxOpeningElement | ts.JsxSelfClosingElement;
const jsxAttr = (el: JsxTag, name: string) =>
  el.attributes.properties.find((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText() === name);
function storefrontFffSpans(sf: ts.SourceFile, text: string): [number, number][] {
  const found = new Map<string, JsxTag[]>(STOREFRONT_ANCHORS.map((c) => [c, []]));
  const visit = (node: ts.Node): void => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(sf) === "a") {
      const init = jsxAttr(node, "className")?.initializer;
      if (init && ts.isStringLiteral(init) && found.has(init.text)) found.get(init.text)!.push(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return STOREFRONT_ANCHORS.flatMap((cls): [number, number][] => {
    const els = found.get(cls)!;
    if (els.length !== 1) return [];
    const init = jsxAttr(els[0], "style")?.initializer;
    const obj = init && ts.isJsxExpression(init) ? init.expression : undefined;
    if (!obj || !ts.isObjectLiteralExpression(obj)) return [];
    const start = obj.getStart(sf);
    const raws = [...text.slice(start, obj.getEnd()).matchAll(RAW_G)];
    if (raws.length !== 1) return [];
    const at = start + (raws[0].index ?? 0);
    return obj.properties.flatMap((p): [number, number][] => {
      if (!ts.isPropertyAssignment(p) || !(ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))) return [];
      if (p.name.text !== "color" || !ts.isStringLiteral(p.initializer) || p.initializer.text !== "#fff") return [];
      const s = p.initializer.getStart(sf);
      const e = p.initializer.getEnd();
      return at >= s && at < e ? [[s, e]] : [];
    });
  });
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

// Per-occurrence matching with character offsets; 1-based line from the
// literal's offset. hits = IN_SCOPE occurrences; outOfScope = exempt lines.
function scanTsFile(rel: string, src: string): { hits: string[]; outOfScope: number[] } {
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true,
    rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const text = blankTsComments(sf, src);
  const rule = TS_OUT_OF_SCOPE.find((r) => r.file === rel);
  const exempt: Exempt = rule ? rule.prepare(src, sf, text) : () => false;
  const hits: string[] = [];
  const out = new Set<number>();
  for (const m of text.matchAll(RAW_G)) {
    const o = m.index ?? 0;
    const line = sf.getLineAndCharacterOfPosition(o).line + 1;
    if (exempt(o, line)) out.add(line);
    else hits.push(`src/${rel}:${line} ${m[0]}`);
  }
  return { hits, outOfScope: [...out] };
}
const tsHits = (rel: string, src: string) => scanTsFile(rel, src).hits;
const tsOut = (rel: string, src: string) => scanTsFile(rel, src).outOfScope;

test("WS1 P2-1: 0 raw colour literals in Console TS/TSX", () => {
  const hits = walk(SRC).flatMap((f) => tsHits(relative(SRC, f).replace(/\\/g, "/"), readFileSync(f, "utf8")));
  expect(hits).toEqual([]);
});

// Round 4 (Role 1 R3 item 2): small self-contained TSX fixtures; no production
// line numbers, no edits to production files. Each is type-checked in memory.
const anchorsFixture = (pdp: string, hero: string, extra: string[] = []) => [
  "export function P21Fixture({ url }: { url: string }) {",
  "  return (",
  "    <div>",
  "      <a",
  "        href={url}",
  '        className="site-pdp-buy-btn"',
  "        style={{",
  '          background: "var(--ink-900)",',
  `          color: ${pdp},`,
  ...extra,
  "        }}",
  "      >",
  "        {url}",
  "      </a>",
  "      <a",
  "        href={url}",
  '        className="site-hero-ext-btn"',
  "        style={{",
  `          color: ${hero},`,
  "        }}",
  "      >",
  "        {url}",
  "      </a>",
  "    </div>",
  "  );",
  "}",
  "",
].join("\n");
const NEIGHBOR = [
  "export function P21Fixture({ url }: { url: string }) {",
  "  return (",
  "    <div>",
  '      <a href={url} className="site-hero-ext-btn" style={{ color: "var(--on-accent)" }}>{url}</a>',
  "      <button",
  '        type="button"',
  '        className="selection-handle"',
  "        style={{",
  '          color: "#fff",',
  "        }}",
  "      >",
  "        {url}",
  "      </button>",
  "    </div>",
  "  );",
  "}",
  "",
].join("\n");
const FIXTURES: Record<string, string> = {
  base: anchorsFixture('"#fff"', '"#fff"'),
  blank: `\n${anchorsFixture('"#fff"', '"#fff"')}`,
  retired: anchorsFixture('"var(--on-accent)"', '"var(--on-accent)"'),
  duplicate: anchorsFixture('"#fff"', '"#fff"', ['          borderColor: "#fff",']),
  neighbor: NEIGHBOR,
  neighborFixed: NEIGHBOR.replace('          color: "#fff",\n', ""),
  catalog: [
    "export function Catalog({ onExport }: { onExport: () => void }) {",
    "  return (",
    '    <section className="catalog">',
    '      <button type="button" className="button" onClick={onExport} style={{ color: "#fff" }} />',
    "    </section>",
    "  );",
    "}",
    "",
  ].join("\n"),
  mixed: [
    "export function P21Fixture({ url }: { url: string }) {",
    '  return <a href={url} className="site-pdp-buy-btn" style={{ background: "#123456", color: "#fff" }}>{url}</a>;',
    "}",
    "",
  ].join("\n"),
  // Round 5 (Role 1 R4 item 2): comment inside the property, single quotes.
  commented: anchorsFixture('/* Storefront Preview */ "#fff"', '"#fff"'),
  quoted: anchorsFixture("'#fff'", "'#fff'"),
  // Round 5 (Role 1 R4 item 1): a Console button next to the Storefront anchors
  // whose ternary holds "//" inside a string or a regex literal.
  urlString: withButton('url.startsWith("https://")', "#fff"),
  urlRegex: withButton("/^https:\\/\\//.test(url)", "#fff"),
  urlStringFixed: withButton('url.startsWith("https://")', "var(--on-accent)"),
  urlRegexFixed: withButton("/^https:\\/\\//.test(url)", "var(--on-accent)"),
};
function withButton(cond: string, lit: string): string {
  return anchorsFixture('"#fff"', '"#fff"').replace(
    "    </div>",
    `      <button type="button" className="selection-handle" style={{ color: ${cond} ? "${lit}" : "var(--on-accent)" }}>{url}</button>\n    </div>`,
  );
}
function linesOf(src: string, needle: string): number[] {
  const out: number[] = [];
  for (let i = src.indexOf(needle); i >= 0; i = src.indexOf(needle, i + 1)) out.push(src.slice(0, i).split("\n").length);
  return out;
}
// In-memory `tsc` (strict, react-jsx, app node_modules) over the fixtures.
function typeErrors(files: Record<string, string>): string[] {
  const key = (f: string) => f.replace(/\\/g, "/").toLowerCase();
  const path = (k: string) => join(SRC, `__p21_${k}.tsx`).replace(/\\/g, "/");
  const virt = new Map(Object.entries(files).map(([k, v]) => [key(path(k)), v]));
  const options: ts.CompilerOptions = {
    jsx: ts.JsxEmit.ReactJSX, strict: true, noEmit: true, skipLibCheck: true, types: [],
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ["lib.es2022.d.ts", "lib.dom.d.ts"],
  };
  const host = ts.createCompilerHost(options, true);
  const { getSourceFile, fileExists, readFile } = host;
  host.getSourceFile = (f, lang, onError, fresh) => {
    const code = virt.get(key(f));
    return code !== undefined
      ? ts.createSourceFile(f, code, lang, true, ts.ScriptKind.TSX)
      : getSourceFile.call(host, f, lang, onError, fresh);
  };
  host.fileExists = (f) => virt.has(key(f)) || fileExists.call(host, f);
  host.readFile = (f) => virt.get(key(f)) ?? readFile.call(host, f);
  const program = ts.createProgram(Object.keys(files).map(path), options, host);
  return ts.getPreEmitDiagnostics(program).map((d) =>
    `${d.file?.fileName ?? ""}: ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`);
}

test("WS1 P2-1: planted probes - undefined var() single/multiline; TSX AST fixtures", () => {
  test.setTimeout(120_000);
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

  expect(typeErrors(FIXTURES)).toEqual([]);
  const hit = (src: string, lit: string, k = 0) => `src/features.tsx:${linesOf(src, `"${lit}"`)[k]} ${lit}`;
  const F = FIXTURES;
  // base: both Storefront anchors' single `color: "#fff"` are exempt.
  expect(tsHits("features.tsx", F.base)).toEqual([]);
  expect(tsOut("features.tsx", F.base)).toEqual(linesOf(F.base, '"#fff"'));
  // blank: a leading blank line shifts the exempt lines, nothing else changes.
  expect(tsHits("features.tsx", F.blank)).toEqual([]);
  expect(tsOut("features.tsx", F.blank)).toEqual(linesOf(F.base, '"#fff"').map((l) => l + 1));
  // retired: Slice 17 migration to var(--on-accent) leaves 0 in and 0 out of scope.
  expect(tsHits("features.tsx", F.retired)).toEqual([]);
  expect(tsOut("features.tsx", F.retired)).toEqual([]);
  // duplicate: a second raw colour in the pdp anchor style voids its exemption.
  expect(tsHits("features.tsx", F.duplicate)).toEqual([hit(F.duplicate, "#fff", 0), hit(F.duplicate, "#fff", 1)]);
  expect(tsOut("features.tsx", F.duplicate)).toEqual([linesOf(F.duplicate, '"#fff"')[2]]);
  // neighbor: single-line hero anchor + sibling Console button `#fff` is IN_SCOPE.
  expect(tsHits("features.tsx", F.neighbor)).toEqual([hit(F.neighbor, "#fff")]);
  expect(tsOut("features.tsx", F.neighbor)).toEqual([]);
  expect(tsHits("features.tsx", F.neighborFixed)).toEqual([]);
  // catalog: `#fff` on a Console button is IN_SCOPE.
  expect(tsHits("features.tsx", F.catalog)).toEqual([hit(F.catalog, "#fff")]);
  // mixed: one-line anchor with two raw literals flags both.
  expect(tsHits("features.tsx", F.mixed)).toEqual([hit(F.mixed, "#123456"), hit(F.mixed, "#fff")]);
  // commented / quoted: a comment inside the property or single quotes keep the exemption.
  expect(tsHits("features.tsx", F.commented)).toEqual([]);
  expect(tsOut("features.tsx", F.commented)).toEqual(linesOf(F.commented, "#fff"));
  expect(tsHits("features.tsx", F.quoted)).toEqual([]);
  expect(tsOut("features.tsx", F.quoted)).toEqual(linesOf(F.quoted, "'#fff'"));
  // urlString / urlRegex: "//" in a string or regex literal never hides the button's `#fff`.
  for (const k of ["urlString", "urlRegex"]) {
    const btn = F[k].split("\n").findIndex((l) => l.includes("selection-handle")) + 1;
    expect(tsHits("features.tsx", F[k])).toEqual([`src/features.tsx:${btn} #fff`]);
    expect(tsOut("features.tsx", F[k])).toEqual(linesOf(F.base, '"#fff"'));
    expect(tsHits("features.tsx", F[`${k}Fixed`])).toEqual([]);
    expect(tsOut("features.tsx", F[`${k}Fixed`])).toEqual(linesOf(F.base, '"#fff"'));
  }
  // Comment blanking keeps length, newlines, regex/string literals; blanks every comment form.
  const cmt = 'const r = /^https:\\/\\//; // "#abc"\n/** "#def" */\nconst s = "a//b"; /* rgb( */\nconst j = <i>{/* #123 */}</i>;\n';
  const csf = ts.createSourceFile("c.tsx", cmt, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const blanked = blankTsComments(csf, cmt);
  expect(blanked.length).toBe(cmt.length);
  expect(blanked.split("\n").length).toBe(cmt.split("\n").length);
  expect(blanked).toContain("/^https:\\/\\//;");
  expect(blanked).toContain('"a//b";');
  expect([...blanked.matchAll(RAW_G)]).toEqual([]);

  // Production features.tsx, line-number free: a leading blank line shifts every
  // IN_SCOPE hit and OUT_OF_SCOPE line by exactly +1 and changes nothing else.
  // Test 4 alone gates 0 IN_SCOPE on the real file; retirement is the `retired` fixture.
  const feat = readFileSync(join(SRC, "features.tsx"), "utf8");
  const real = scanTsFile("features.tsx", feat);
  const shifted = scanTsFile("features.tsx", `\n${feat}`);
  expect(shifted.hits).toEqual(real.hits.map((h) => h.replace(/:(\d+) /, (_m, n) => `:${Number(n) + 1} `)));
  expect(shifted.outOfScope).toEqual(real.outOfScope.map((l) => l + 1));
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
