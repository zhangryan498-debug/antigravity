#!/usr/bin/env node
// WS1 visual drift gate (VS-GOV-01). Standalone: Node built-ins plus the
// project's existing app/node_modules/typescript (AST comment handling).
// No runtime dependency on ignored artifacts/ directories.
//
// Usage (from businesshub-studio/):
//   node scripts/ws1-visual-check.mjs [--root <projectRoot>] [--verbose]
// Exit codes: 0 = no violations, 1 = violations found, 2 = setup error.
//
// Checks (signed visual-standard.md VS-GOV-01):
//   1 VS-COLOR-01  raw hex / colour functions / white|black in
//                  app/src/styles.css outside :root custom properties and
//                  Storefront Preview --shop-* theme rules; undefined
//                  var(--*) references; raw colours in var() fallbacks.
//   2 VS-TYPE-02   Console font-size < 11px; Console font-size < 12px outside
//                  the signed compact pill/count/kbd tokens. Scope B
//                  Storefront Preview miniature rules are exempt. Sizes
//                  resolve through var() (rule-local custom properties, then
//                  :root, then the fallback) and constant calc() arithmetic.
//   3 VS-ICON-01   raw Unicode icon glyphs in production app/src/**/*.tsx
//                  (comments excluded via AST, inline prose "A＋B" excluded)
//                  and icon pseudo-element glyphs (content: '✓' | '!') in CSS.
//   4 VS-COPY-01   English .eyebrow strings and internal ticket / gate IDs or
//                  signed spec codes (G1, P1-B, P2-10, N3, VS-GOV-01) in
//                  visible zh-CN UI text.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const defaultRoot = path.resolve(scriptDir, '..');

// ---------------------------------------------------------------- CLI
const argv = process.argv.slice(2);
let root = defaultRoot;
let verbose = false;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--root') root = path.resolve(argv[++i] ?? '');
  else if (a.startsWith('--root=')) root = path.resolve(a.slice(7));
  else if (a === '--verbose' || a === '-v') verbose = true;
  else if (a === '--help' || a === '-h') {
    console.log('node scripts/ws1-visual-check.mjs [--root <projectRoot>] [--verbose]');
    process.exit(0);
  } else {
    console.error(`ws1-visual-check: unknown argument ${a}`);
    process.exit(2);
  }
}

const cssPath = path.join(root, 'app', 'src', 'styles.css');
const srcDir = path.join(root, 'app', 'src');
if (!fs.existsSync(cssPath) || !fs.existsSync(srcDir)) {
  console.error(`ws1-visual-check: ${cssPath} or ${srcDir} not found (check --root)`);
  process.exit(2);
}

function loadTypeScript() {
  for (const base of [path.join(root, 'app', 'package.json'), path.join(defaultRoot, 'app', 'package.json')]) {
    try {
      return createRequire(base)('typescript');
    } catch {
      /* try next */
    }
  }
  console.error('ws1-visual-check: typescript not found in app/node_modules (run npm ci in app/)');
  process.exit(2);
}
const ts = loadTypeScript();

const rel = (p) => path.relative(root, p).split(path.sep).join('/');
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const violations = [];
const ledger = { c1Exempt: [], scopeB: [], compact: [], superseded: [], debt: [] };
function fail(check, rule, file, line, context, match, fix, key) {
  violations.push({ check, rule, file, line, context: norm(context), match, fix, key });
}

// ---------------------------------------------------------------- CSS parsing
// Comments are blanked to spaces (newlines kept) so line numbers stay exact.
const blankCssComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
const lineStarts = [];
function lineAt(idx) {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lineStarts[mid] <= idx) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

const KEYFRAMES = /^@(-webkit-)?keyframes\b/i;
const GROUP = /^@(media|supports|container|layer|document|scope)\b/i;

// Flat rule list: { rawSelector, selector, atContext, inKeyframes, body, bodyStart, line }.
function parseCss(text) {
  const rules = [];
  const stack = [];
  let preludeStart = 0;
  let inStr = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'") inStr = c;
    else if (c === '{') {
      const raw = text.slice(preludeStart, i);
      const prelude = raw.trim();
      stack.push({ prelude, start: i + 1, isGroup: GROUP.test(prelude), at: preludeStart + raw.search(/\S|$/) });
      preludeStart = i + 1;
    } else if (c === '}') {
      const top = stack.pop();
      if (top && !top.isGroup && !KEYFRAMES.test(top.prelude)) {
        const parents = stack.map((s) => s.prelude);
        const kf = parents.find((p) => KEYFRAMES.test(p));
        rules.push({
          rawSelector: top.prelude,
          selector: kf ? `${kf} > ${top.prelude}` : top.prelude,
          atContext: norm(parents.filter((p) => !KEYFRAMES.test(p)).join(' / ')),
          inKeyframes: Boolean(kf),
          body: text.slice(top.start, i),
          bodyStart: top.start,
          line: lineAt(top.at),
        });
      }
      preludeStart = i + 1;
    } else if (c === ';' && (stack.length === 0 || stack[stack.length - 1].isGroup)) {
      preludeStart = i + 1;
    }
  }
  return rules;
}

function declarations(rule) {
  if (rule.decls) return rule.decls;
  const out = [];
  const body = rule.body;
  let depth = 0;
  let start = 0;
  let inStr = null;
  const push = (end) => {
    const raw = body.slice(start, end);
    const colon = raw.indexOf(':');
    if (colon > 0) {
      const prop = raw.slice(0, colon).trim();
      const value = raw.slice(colon + 1).trim();
      // Custom property names (--*) are case-sensitive; built-in names are not.
      if (prop) out.push({ prop: prop.startsWith('--') ? prop : prop.toLowerCase(), value, line: lineAt(rule.bodyStart + start + raw.search(/\S|$/)) });
    }
  };
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'") inStr = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ';' && depth === 0) {
      push(i);
      start = i + 1;
    }
  }
  push(body.length);
  rule.decls = out;
  return out;
}

// Split on top-level commas (selectors, function arguments).
function splitTop(s) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}
const parts = (sel) => splitTop(sel).map(norm);

const cssRaw = fs.readFileSync(cssPath, 'utf8');
const css = blankCssComments(cssRaw);
for (let i = 0, s = 0; i <= css.length; i++) if (i === css.length || css[i] === '\n') (lineStarts.push(s), (s = i + 1));
const rules = parseCss(css);
const cssRel = rel(cssPath);
const where = (r) => (r.atContext ? `${r.atContext} / ${r.selector}` : r.selector);

// Scope B (Storefront Preview canvas) selector families per the signed Scope
// table; interactive Console overlays stay in Scope A (visual-standard.md:18).
const SCOPE_B = /\.site-canvas\b|\.site-pdp-|\.site-preview-|\.hero-|\.site-feature-strip\b|\.site-products-heading\b|\.site-product-|\.mobile-preview\s+\.site-/;
const SCOPE_B_NOT_EXEMPT = /\.(canvas-selection|selection-label|selection-handle)\b/;
const isScopeBSelector = (sel) => parts(sel).every((p) => SCOPE_B.test(p) && !SCOPE_B_NOT_EXEMPT.test(p));

// Storefront Preview theme blocks (VS-COLOR-01 exception for --shop-*).
const THEME_PART = /^(\.site-canvas|\.template-swatch|\.swatch-[1-5])([.:][\w-]+)*$/;
const isThemeSelector = (sel) => parts(sel).every((p) => THEME_PART.test(p));
const isRootSelector = (sel) => parts(sel).every((p) => p === ':root');

// ---------------------------------------------------------------- Check 1
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z_-])/g;
const COLOR_FN = /(?<![\w-])(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi;
const NAMED = /(?<![\w-])(white|black)(?![\w-])/gi;

function balancedArgs(value, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < value.length; i++) {
    if (value[i] === '(') depth++;
    else if (value[i] === ')' && --depth === 0) return value.slice(openIdx + 1, i);
  }
  return value.slice(openIdx + 1);
}

// Value with url(...) blanked on (-webkit-)mask-image, as in the Slice 17 audit.
function colourValue(d) {
  if (!/^(-webkit-)?mask-image$/.test(d.prop)) return d.value;
  return d.value.replace(/url\((?:[^()]|\([^()]*\))*\)/gi, (m) => ' '.repeat(m.length));
}

function rawColours(value) {
  const hits = [];
  for (const m of value.matchAll(HEX)) hits.push(m[0]);
  for (const m of value.matchAll(COLOR_FN)) hits.push(`${m[1]}(${balancedArgs(value, m.index + m[0].length - 1)})`);
  for (const m of value.matchAll(NAMED)) hits.push(m[0]);
  return hits;
}

// Every var(...) reference: { name, fallback } with balanced parentheses.
function varRefs(value) {
  const out = [];
  for (const m of value.matchAll(/(?<![\w-])var\(/gi)) {
    const args = balancedArgs(value, m.index + m[0].length - 1);
    const comma = splitTop(args);
    out.push({ name: (comma[0] ?? '').trim(), fallback: comma.length > 1 ? args.slice(args.indexOf(',') + 1).trim() : null });
  }
  return out;
}

const definedProps = new Set();
for (const r of rules) for (const d of declarations(r)) if (d.prop.startsWith('--')) definedProps.add(d.prop);

function listTsx(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name !== 'node_modules') out.push(...listTsx(p));
    } else if (ent.name.endsWith('.tsx')) out.push(p);
  }
  return out.sort();
}
const allTsx = listTsx(srcDir);
const isTestFile = (f) => /\.(test|spec)\.tsx$/.test(f);
const tsxFiles = allTsx.filter((f) => !isTestFile(f));
const skippedTests = allTsx.length - tsxFiles.length;
// Custom properties set from TSX inline styles ('--x': ...) count as defined.
for (const f of tsxFiles) for (const m of fs.readFileSync(f, 'utf8').matchAll(/['"`](--[\w-]+)['"`]\s*:/g)) definedProps.add(m[1]);

const C1_FIX = 'replace the literal with a :root --* token (or --alpha-* for overlays); Storefront theme colours belong in --shop-* on .site-canvas/.swatch-*';
for (const r of rules) {
  const atRoot = isRootSelector(r.rawSelector) && !r.inKeyframes;
  const theme = isThemeSelector(r.rawSelector) && !r.inKeyframes;
  for (const d of declarations(r)) {
    const snippet = `${d.prop}: ${d.value}`.slice(0, 140);
    const hits = rawColours(colourValue(d));
    const exempt = (atRoot && d.prop.startsWith('--')) || (theme && d.prop.startsWith('--shop-'));
    if (hits.length) {
      if (exempt) ledger.c1Exempt.push(`${cssRel}:${d.line} ${norm(r.rawSelector)} { ${snippet} }`);
      else for (const h of hits) fail(1, 'VS-COLOR-01', cssRel, d.line, where(r), `${snippet} [${h}]`, C1_FIX);
    }
    for (const v of varRefs(d.value)) {
      const name = v.name; // case-sensitive, like the definitions it must match
      if (!/^--[\w-]+$/.test(name) || !definedProps.has(name))
        fail(1, 'VS-COLOR-01', cssRel, d.line, where(r), snippet,
          `var(${v.name}) is not defined anywhere (a fallback does not excuse it); define the token in :root or reference an existing one`);
      if (v.fallback && !exempt && rawColours(v.fallback).length)
        fail(1, 'VS-COLOR-01', cssRel, d.line, where(r), `${snippet} [fallback ${v.fallback}]`,
          'var() fallbacks must not carry raw colours; reference a :root token instead');
    }
  }
}

// ---------------------------------------------------------------- Check 2
const IMPORTANT = /\s*!\s*important\s*$/i;

// Custom-property cascade: an !important declaration beats an ordinary one;
// at equal priority the later declaration in source order wins.
function addToken(map, imp, d) {
  if (!d.prop.startsWith('--')) return;
  const isImp = IMPORTANT.test(d.value);
  if (imp.has(d.prop) && !isImp) return;
  map.set(d.prop, d.value.replace(IMPORTANT, ''));
  if (isImp) imp.add(d.prop);
}

const rootTokens = new Map();
const rootImportant = new Set();
for (const r of rules) if (isRootSelector(r.rawSelector)) for (const d of declarations(r)) addToken(rootTokens, rootImportant, d);

// `fn(args)` only when the whole value is one balanced call (so
// `var(--a) + var(--b)` is not mistaken for a single var()); else null.
function wholeCall(v) {
  const m = v.match(/^(var|calc|clamp|min|max)\(/i);
  if (!m) return null;
  const open = m[0].length - 1;
  const args = balancedArgs(v, open);
  if (v[open + args.length + 1] !== ')' || open + args.length + 2 !== v.length) return null;
  return { fn: m[1].toLowerCase(), args };
}

// Custom properties declared on the rule itself (memoised per rule).
function localTokens(rule) {
  if (!rule) return null;
  if (!rule.locals) {
    rule.locals = new Map();
    const imp = new Set();
    for (const d of declarations(rule)) addToken(rule.locals, imp, d);
  }
  return rule.locals;
}

// Resolves a size expression to px, or null when it is not a constant px/rem
// length (see resolveSize(); callers only need the px figure).
function resolvePx(value, rule = null) {
  const r = resolveSize(value, rule);
  return r ? r.n : null;
}

// Bounds carry two px intervals (any end may be +/-Infinity):
// - [lo, hi], the constant-provable interval: a viewport length, %, or an
//   unknown var() is unbounded on both sides, so a floor only ever comes from
//   constants (min(14px, 2vw) is [-inf, 14px], never floored at 0px).
// - [tlo, thi], the true interval: a viewport length (vw vh vi vb vmin vmax and
//   their s/l/d forms) with a positive coefficient is [0, +inf], a negative one
//   [-inf, 0] and a zero one [0, 0]; other unresolved operands stay unbounded.
// Interval arithmetic is inclusion-monotone, so [tlo, thi] lies within
// [lo, hi] and both are sound. sized() -> { n: px, exact, lo, hi } or null:
// n = max(lo, tlo) when lo is finite (the provable floor); otherwise thi, the
// provable ceiling (min(12px, 2vw) -> 12px, and
// calc(min(10px, 1vw) - min(2px, 1vh)) -> 10px because min(2px, 1vh) >= 0);
// null when that figure is not finite. exact only when lo === hi, so a
// bounded/partial value is never mistaken for an exact constant.
function sized(b) {
  if (!b) return null;
  const e = isQ(b.lo) ? maxE(b.lo, b.tlo) : b.thi;
  if (!isQ(e)) return null;
  return { n: pxOf(e), exact: cmpE(b.lo, b.hi) === 0, lo: pxOf(b.lo), hi: pxOf(b.hi) };
}

// Exact bound endpoints. A finite endpoint is a rational { n, d } (BigInt,
// d > 0, lowest terms) read from the CSS decimal text itself, so constant
// arithmetic loses no precision: calc(1.2px / 0.1) is exactly 12px while
// calc(1.199px / 0.1) is exactly 11.99px. An infinite endpoint is the Number
// +/-Infinity; NaN (inf - inf) only appears transiently inside a sum.
const isQ = (x) => typeof x === 'object' && x !== null;
const bgcd = (a, b) => {
  a = a < 0n ? -a : a;
  while (b) [a, b] = [b, a % b];
  return a;
};
function rat(n, d = 1n) {
  if (d < 0n) [n, d] = [-n, -d];
  const g = bgcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}
const ZERO = rat(0n);
// Leading CSS <number> of text (as parseFloat reads it), times scale, exactly.
function decQ(text, scale = 1n) {
  const m = String(text).trim().match(/^([+-]?)(\d*)(?:\.(\d*))?/);
  const frac = m[3] ?? '';
  const n = BigInt(`${m[2] || '0'}${frac}`) * scale;
  return rat(m[1] === '-' ? -n : n, 10n ** BigInt(frac.length));
}
const sgn = (x) => (isQ(x) ? (x.n > 0n ? 1 : x.n < 0n ? -1 : 0) : Math.sign(x));
function cmpE(a, b) {
  if (isQ(a) && isQ(b)) {
    const c = a.n * b.d - b.n * a.d;
    return c > 0n ? 1 : c < 0n ? -1 : 0;
  }
  if (!isQ(a) && !isQ(b)) return a === b ? 0 : a < b ? -1 : 1;
  return isQ(a) ? -Math.sign(b) : Math.sign(a);
}
const addE = (a, b) =>
  isQ(a) && isQ(b) ? rat(a.n * b.d + b.n * a.d, a.d * b.d) : (isQ(a) ? 0 : a) + (isQ(b) ? 0 : b);
const negE = (x) => (isQ(x) ? rat(-x.n, x.d) : -x);
// Product; Infinity * 0 counts as 0.
function mulE(a, b) {
  if (sgn(a) === 0 || sgn(b) === 0) return ZERO;
  if (isQ(a) && isQ(b)) return rat(a.n * b.n, a.d * b.d);
  return sgn(a) * sgn(b) * Infinity;
}
// Quotient by a finite, non-zero rational q.
const divE = (a, q) => (isQ(a) ? rat(a.n * q.d, a.d * q.n) : a * sgn(q));
const minE = (...xs) => xs.reduce((m, x) => (cmpE(x, m) < 0 ? x : m));
const maxE = (...xs) => xs.reduce((m, x) => (cmpE(x, m) > 0 ? x : m));
// Nearest double of an endpoint (40 fraction digits, then Number()). When
// that double is a whole number the exact value is not, it moves one ulp
// toward the exact value, so strict comparisons against the integer floors
// (px < 11, px >= 12, px2 >= need) decide on the exact value with no epsilon.
function stepUlp(v, dir) {
  if (v === 0) return dir * Number.MIN_VALUE;
  const f = new Float64Array([v]);
  const i = new BigInt64Array(f.buffer);
  i[0] += v > 0 === dir > 0 ? 1n : -1n;
  return f[0];
}
function pxOf(x) {
  if (!isQ(x)) return x;
  const neg = x.n < 0n;
  const a = neg ? -x.n : x.n;
  let r = a % x.d;
  let frac = '';
  for (let k = 0; k < 40 && r; k++) {
    r *= 10n;
    frac += (r / x.d).toString();
    r %= x.d;
  }
  let v = Number(`${neg ? '-' : ''}${a / x.d}.${frac || '0'}`);
  if (Number.isInteger(v)) {
    const c = cmpE(x, rat(BigInt(v)));
    if (c) v = stepUlp(v, c);
  }
  return v;
}

const point = (q) => ({ lo: q, hi: q, tlo: q, thi: q });
const UNBOUNDED = { lo: -Infinity, hi: Infinity, tlo: -Infinity, thi: Infinity };
const VIEWPORT = /^[sld]?v(?:w|h|i|b|min|max)$/;
const viewportB = (k) => ({ lo: -Infinity, hi: Infinity, tlo: sgn(k) < 0 ? -Infinity : ZERO, thi: sgn(k) > 0 ? Infinity : ZERO });
const lowerOf = (x) => (Number.isNaN(x) ? -Infinity : x);
const upperOf = (x) => (Number.isNaN(x) ? Infinity : x);

// Interval min()/max() of operand bounds, on both intervals (CSS
// clamp(MIN, VAL, MAX) is max(MIN, min(VAL, MAX))).
const BKEYS = ['lo', 'hi', 'tlo', 'thi'];
const foldB = (f) => (xs) => Object.fromEntries(BKEYS.map((k) => [k, f(...xs.map((x) => x[k]))]));
const minB = foldB(minE);
const maxB = foldB(maxE);

// Resolves a size expression to { n: px, exact, lo, hi }, or null (see sized()).
function resolveSize(value, rule = null, seen = new Set()) {
  return sized(boundsOf(value, rule, seen));
}

// Bounds of a size expression, or null when it is not a length this model
// understands. Bounds propagate through var()/calc()/min()/max()/clamp(); an
// unresolved math argument (%, an unknown var()) is UNBOUNDED, so
// clamp(8px, clamp(12px, 2vw, 13px), 14px) is [12px, 13px]. var() looks up
// the declaring rule's own custom properties first, then :root tokens
// (resolved in :root scope), then its fallback; names are case-sensitive;
// `seen` is the cycle guard. calc() and math arguments go through calcBounds().
function boundsOf(value, rule = null, seen = new Set()) {
  const v = value.trim();
  if (/^[+-]?(?:0+(?:\.0*)?|\.0+)$/.test(v)) return point(ZERO); // unitless zero is a valid <length>
  const m = v.match(/^(-?[\d.]+)(px|rem)$/i);
  if (m) return point(decQ(m[1], m[2].toLowerCase() === 'rem' ? 16n : 1n));
  const vp = v.match(/^([+-]?(?:\d+\.?\d*|\.\d+))([a-z]+)$/i);
  if (vp && VIEWPORT.test(vp[2].toLowerCase())) return viewportB(decQ(vp[1]));
  const call = wholeCall(v);
  if (!call) return null;
  if (call.fn === 'var') {
    const comma = call.args.indexOf(',');
    const name = (comma < 0 ? call.args : call.args.slice(0, comma)).trim();
    const fallback = comma < 0 ? null : call.args.slice(comma + 1).trim();
    if (!/^--[\w-]+$/.test(name)) return null;
    const local = localTokens(rule);
    const isLocal = Boolean(local && local.has(name));
    if (!seen.has(name) && (isLocal || rootTokens.has(name)))
      return boundsOf(isLocal ? local.get(name) : rootTokens.get(name), isLocal ? rule : null, new Set([...seen, name]));
    return fallback ? boundsOf(fallback, rule, seen) : null;
  }
  if (call.fn === 'calc') return calcBounds(call.args, rule, seen);
  const args = splitTop(call.args).map((a) => boundsOf(a, rule, seen) ?? calcBounds(a, rule, seen));
  if (!args.some((x) => x !== null)) return null;
  const b = args.map((x) => x ?? UNBOUNDED);
  if (call.fn === 'max') return maxB(b);
  if (call.fn === 'clamp' && b.length === 3) return maxB([b[0], minB([b[1], b[2]])]);
  return minB(b); // min(), and malformed clamp() conservatively as min()
}

// Interval product on both intervals; Infinity * 0 counts as 0.
function mul2(alo, ahi, blo, bhi) {
  const ps = [mulE(alo, blo), mulE(alo, bhi), mulE(ahi, blo), mulE(ahi, bhi)];
  return [minE(...ps), maxE(...ps)];
}
function mulB(a, b) {
  const [lo, hi] = mul2(a.lo, a.hi, b.lo, b.hi);
  const [tlo, thi] = mul2(a.tlo, a.thi, b.tlo, b.thi);
  return { lo, hi, tlo, thi };
}

// Interval quotient by a constant, non-zero rational divisor d: each end is
// divided exactly (588px / 49, 1.2px / 0.1 and 2.53px / 0.23 are exactly 12px,
// 12px and 11px) and the ends swap for a negative d.
const div2 = (lo, hi, d) => (sgn(d) > 0 ? [divE(lo, d), divE(hi, d)] : [divE(hi, d), divE(lo, d)]);
function divB(a, d) {
  const [lo, hi] = div2(a.lo, a.hi, d);
  const [tlo, thi] = div2(a.tlo, a.thi, d);
  return { lo, hi, tlo, thi };
}

// calc() arithmetic over bounds: px/rem lengths, viewport lengths and unitless
// numbers with + - * / and parentheses; var()/calc()/clamp()/min()/max()
// operands resolve through boundsOf() and carry their bounds (subtraction and
// negative scaling swap ends). Any other unit (%, em, ...) or an unresolvable
// operand is not provable: null. Recursive descent; no eval.
function calcBounds(expr, rule = null, seen = new Set()) {
  const toks = [];
  for (let i = 0; i < expr.length; ) {
    const rest = expr.slice(i);
    const ws = rest.match(/^\s+/);
    if (ws) {
      i += ws[0].length;
      continue;
    }
    const prev = toks[toks.length - 1];
    const signOk = prev === undefined || (typeof prev === 'string' && prev !== ')');
    let m = rest.match(signOk ? /^[+-]?(?:\d+\.?\d*|\.\d+)([a-z%]*)/i : /^(?:\d+\.?\d*|\.\d+)([a-z%]*)/i);
    if (m) {
      const unit = m[1].toLowerCase();
      if (VIEWPORT.test(unit)) toks.push({ ...viewportB(decQ(m[0])), px: true });
      else if (unit && unit !== 'px' && unit !== 'rem') return null;
      else toks.push({ ...point(decQ(m[0], unit === 'rem' ? 16n : 1n)), px: Boolean(unit) });
      i += m[0].length;
      continue;
    }
    if ('+-*/()'.includes(rest[0])) {
      toks.push(rest[0]);
      i++;
      continue;
    }
    m = rest.match(/^(var|calc|clamp|min|max)\(/i);
    if (!m) return null;
    const open = i + m[0].length - 1;
    const args = balancedArgs(expr, open);
    if (expr[open + args.length + 1] !== ')') return null; // unbalanced call
    const inner = boundsOf(`${m[1]}(${args})`, rule, seen);
    if (inner === null) return null;
    toks.push({ lo: inner.lo, hi: inner.hi, tlo: inner.tlo, thi: inner.thi, px: true });
    i = open + args.length + 2;
  }
  let p = 0;
  const factor = () => {
    const t = toks[p++];
    if (t === '(') {
      const e = sum();
      return toks[p++] === ')' ? e : null;
    }
    return t && typeof t === 'object' ? t : null;
  };
  const product = () => {
    let a = factor();
    while (a && (toks[p] === '*' || toks[p] === '/')) {
      const op = toks[p++];
      const b = factor();
      if (!b) return null;
      if (op === '*') {
        if (a.px && b.px) return null;
        a = { ...mulB(a, b), px: a.px || b.px };
      } else {
        // Only a provably constant, non-zero unitless divisor.
        if (b.px || !isQ(b.lo) || cmpE(b.lo, b.hi) !== 0 || sgn(b.lo) === 0) return null;
        a = { ...divB(a, b.lo), px: a.px };
      }
    }
    return a;
  };
  const sub = (x, y) => addE(x, negE(y));
  const sum = () => {
    let a = product();
    while (a && (toks[p] === '+' || toks[p] === '-')) {
      const op = toks[p++];
      const b = product();
      if (!b || a.px !== b.px) return null;
      a =
        op === '+'
          ? { lo: lowerOf(addE(a.lo, b.lo)), hi: upperOf(addE(a.hi, b.hi)), tlo: lowerOf(addE(a.tlo, b.tlo)), thi: upperOf(addE(a.thi, b.thi)), px: a.px }
          : { lo: lowerOf(sub(a.lo, b.hi)), hi: upperOf(sub(a.hi, b.lo)), tlo: lowerOf(sub(a.tlo, b.thi)), thi: upperOf(sub(a.thi, b.tlo)), px: a.px };
    }
    return a;
  };
  const out = sum();
  return out && out.px && p === toks.length ? out : null;
}

function fontSizeOf(d) {
  const value = d.value.replace(IMPORTANT, '');
  if (d.prop === 'font-size') return value;
  if (d.prop === 'font') {
    const m = value.match(/((?:var|calc|clamp|min|max)\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|[\d.]+(?:px|rem))(?:\s*\/\s*\S+)?\s+[^\s]/i);
    return m ? m[1] : null;
  }
  return null;
}

// Signed 11px compact tokens (VS-TYPE-02 --text-xs row).
const COMPACT_11 = /^(\.status-chip|\.search-kbd|\.kanban-count|\.scope-pill)([.:][\w-]+)*$/;
const isCompactSelector = (sel) => parts(sel).every((p) => COMPACT_11.test(p));

// A legacy declaration is overridden when, for every selector part, a later
// rule (same at-rule context or unconditional) lists that exact part and its
// last font-size resolves to >= the required floor. Returns that line, or 0.
function supersededBy(rule, decl, need) {
  if (IMPORTANT.test(decl.value)) return 0;
  let last = 0;
  for (const part of parts(rule.rawSelector)) {
    let hit = 0;
    for (const later of rules) {
      if (later.bodyStart <= rule.bodyStart || later.inKeyframes) continue;
      if (later.atContext && later.atContext !== rule.atContext) continue;
      if (!parts(later.rawSelector).includes(part)) continue;
      for (const d2 of declarations(later)) {
        const e = fontSizeOf(d2);
        const px2 = e ? resolvePx(e, later) : null;
        if (px2 === null) continue;
        hit = px2 >= need ? d2.line : 0;
      }
    }
    if (!hit) return 0;
    last = Math.max(last, hit);
  }
  return last;
}

// Frozen O-3 baseline (styles.css cannot be edited in this slice). Each entry
// is "<at-rule context / >selector | prop: value" as it stands on e496ef33.
// Matching is exact and counted: a new selector, a changed value or an extra
// copy of an entry is not covered and fails the gate.
const TYPE_BASELINE = [
  ".brand-product | font-size: 8px",
  ".workspace-copy span, .profile-copy span | font-size: 11px",
  ".nav-section-label | font-size: 9px",
  ".nav-count | font-size: 10px",
  ".plan-card-top | font-size: 11px",
  ".plan-card p | font-size: 10px",
  ".plan-card button | font-size: 10px",
  ".profile-avatar | font-size: 9px",
  ".global-search kbd | font-size: 9px",
  ".top-avatar | font-size: 9px",
  ".ghost-button, .text-button | font-size: 11px",
  ".status-chip | font-size: 10px",
  ".metric-label | font-size: 11px",
  ".metric-trend | font-size: 10px",
  ".health-copy p | font-size: 11px",
  ".health-breakdown span | font-size: 10px",
  ".insight-box strong | font-size: 10px",
  ".insight-box p | font-size: 10px",
  ".step-label | font-size: 9px",
  ".quick-step-copy strong | font-size: 11px",
  ".quick-step-copy span | font-size: 10px",
  ".quick-step .text-button | font-size: 10px",
  ".activity-copy strong | font-size: 11px",
  ".activity-copy span, .activity-row time | font-size: 10px",
  ".task-count | font-size: 11px",
  ".task-mini strong | font-size: 11px",
  ".task-mini span | font-size: 10px",
  ".product-summary > span:last-child | font-size: 11px",
  ".toolbar-tabs button, .view-tabs button | font-size: 11px",
  ".toolbar-tabs span, .view-tabs span | font-size: 9px",
  ".inline-search input | font-size: 11px",
  ".filter-button | font-size: 11px",
  ".selection-bar | font-size: 11px",
  ".selection-bar button | font-size: 11px",
  ".product-table th | font-size: 10px",
  ".product-table td | font-size: 11px",
  ".product-name-cell strong | font-size: 11px",
  ".product-name-cell span | font-size: 10px",
  ".sku | font-size: 10px",
  ".table-footer | font-size: 10px",
  ".pagination button | font-size: 10px",
  ".template-card strong | font-size: 10px",
  ".template-card > div:nth-child(2) span | font-size: 9px",
  ".builder-section-label | font-size: 10px",
  ".builder-layer | font-size: 11px",
  ".builder-add-page | font-size: 10px",
  ".ai-tip strong | font-size: 10px",
  ".ai-tip p | font-size: 9px",
  ".builder-breadcrumb | font-size: 10px",
  ".builder-toolbar-center button | font-size: 10px",
  ".save-status | font-size: 10px",
  ".selection-label | font-size: 8px",
  ".builder-footer | font-size: 10px",
  ".builder-footer .button | font-size: 10px",
  ".inspector-tabs button | font-size: 10px",
  ".field-label | font-size: 10px",
  ".field-label input, .field-label textarea | font-size: 10px",
  ".asset-picker strong | font-size: 9px",
  ".asset-picker span | font-size: 8px",
  ".ai-rewrite | font-size: 10px",
  ".automation-summary > div > span:last-child | font-size: 11px",
  ".automation-last-run | font-size: 10px !important",
  ".automation-copy > strong | font-size: 11px",
  ".automation-copy > span | font-size: 10px",
  ".automation-meta | font-size: 8px",
  ".run-expand strong | font-size: 11px",
  ".run-row-main time | font-size: 9px",
  ".run-failed-badge | font-size: 9px",
  ".run-row-summary | font-size: 10px",
  ".run-counts | font-size: 9px",
  ".run-detail dt | font-size: 9px",
  ".run-detail dd | font-size: 10px",
  ".run-detail-actions .button | font-size: 10px",
  ".run-limit-note | font-size: 9px",
  ".run-error-copy span | font-size: 11px",
  ".board-filter-banner | font-size: 11px",
  ".board-filter-banner .button | font-size: 10px",
  ".run-summary | font-size: 10px",
  ".assignee-filter | font-size: 10px",
  ".avatar-stack span | font-size: 7px",
  ".kanban-column-head strong | font-size: 11px",
  ".kanban-count | font-size: 9px",
  ".priority-label | font-size: 8px",
  ".kanban-task > strong | font-size: 11px",
  ".kanban-meta | font-size: 10px",
  ".assignee-mini | font-size: 7px",
  ".due-date | font-size: 9px",
  ".kanban-add | font-size: 10px",
  ".demo-banner | font-size: 11px",
  ".demo-banner button | font-size: 10px",
  ".form-field > label, .form-field-label | font-size: 11px",
  ".form-field > small | font-size: 10px",
  ".check-list li | font-size: 11px",
  ".template-brief-copy p | font-size: 10px",
  ".template-brief-fields input | font-size: 10px",
  ".metric-trend | font-size: 11px",
  ".quick-step-copy span, .activity-copy span, .task-mini span | font-size: 11px",
  ".product-name-cell span | font-size: 11px",
  ".builder-rail > .ai-tip | font-size: 11px",
  ".kanban-task > .priority-label | font-size: 10px",
  ".selection-toolbar | font-size: 10px",
  ".selection-toolbar .text-button | font-size: 10px",
  ".selection-row | font-size: 10px",
  ".selection-row .selection-sku | font-size: 9px",
  ".selection-empty .button | font-size: 10px",
  ".pending-list li > strong | font-size: 10px",
  ".pending-list li > span | font-size: 9px",
  "@media (max-width: 800px) / .selection-row | font-size: 11px",
  ".import-meta | font-size: 11px",
  ".import-error | font-size: 11px",
  ".import-mapping-table, .import-error-table | font-size: 11px",
  ".import-confirm p | font-size: 11px",
  ".import-summary | font-size: 11px",
  ".kanban-edit | font-size: 10px",
  ".task-overdue | font-size: 10px",
  ".kanban-action | font-size: 11px",
  ".field-error | font-size: 11px",
  ".metric-note | font-size: 10px",
  ".demo-flag | font-size: 8px",
  ".health-component dt | font-size: 10px",
  ".health-component dt small | font-size: 9px",
  ".health-component dd small | font-size: 9px",
  ".health-formula | font-size: 9px",
  ".health-empty .button | font-size: 11px",
  ".quick-note | font-size: 9px",
  ".export-error .button | font-size: 11px",
  ".export-warning | font-size: 11px",
  ".export-hint | font-size: 10px",
  ".media-usage-pill | font-size: 10px",
  ".thumb-action-link | font-size: 11px",
  ".thumb-missing-badge | font-size: 10px",
  ".mini-product-pending | font-size: 10px",
  ".image-hint | font-size: 11px",
  ".image-cell-missing | font-size: 11px",
  ".image-cell-actions .button | font-size: 11px",
  "@media (max-width: 639px) / .image-cell-actions .button | font-size: 11px",
  ".catalog-bulk-bar .bulk-hint | font-size: 11px",
  ".field-hint | font-size: 10px",
  ".ref-badge | font-size: 9px",
  ".command-group-title | font-size: 11px",
];

const ledgerLeft = new Map();
for (const k of TYPE_BASELINE) ledgerLeft.set(k, (ledgerLeft.get(k) ?? 0) + 1);

for (const r of rules) {
  if (r.inKeyframes) continue;
  for (const d of declarations(r)) {
    const sizeExpr = fontSizeOf(d);
    if (!sizeExpr) continue;
    const px = resolvePx(sizeExpr, r);
    if (px === null || px >= 12) continue;
    const at = `${cssRel}:${d.line} ${norm(r.rawSelector)} { ${d.prop}: ${d.value} } (${px}px)`;
    if (isScopeBSelector(r.rawSelector)) {
      ledger.scopeB.push(at);
      continue;
    }
    const compact = isCompactSelector(r.rawSelector);
    if (compact && px >= 11) {
      ledger.compact.push(at);
      continue;
    }
    const key = `${r.atContext ? r.atContext + ' / ' : ''}${norm(r.rawSelector)} | ${d.prop}: ${d.value}`;
    const need = compact ? 11 : 12;
    if ((ledgerLeft.get(key) ?? 0) > 0) {
      ledgerLeft.set(key, ledgerLeft.get(key) - 1);
      const sup = supersededBy(r, d, need);
      if (sup) ledger.superseded.push(`${at} — overridden by ${cssRel}:${sup} (>= ${need}px)`);
      else ledger.debt.push(`${at} — frozen e496ef33 O-3 baseline debt`);
      continue;
    }
    if (px < 11)
      fail(2, 'VS-TYPE-02', cssRel, d.line, where(r), `${d.prop}: ${d.value} (${px}px)`,
        'Console text floor is 11px (--text-xs, compact pills only); use --text-sm (12px) or larger. 5-8px is legal only in Scope B Storefront Preview', key);
    else
      fail(2, 'VS-TYPE-02', cssRel, d.line, where(r), `${d.prop}: ${d.value} (${px}px)`,
        '11px is reserved for .status-chip/.search-kbd/.kanban-count/.scope-pill; prose, fields, tabs and buttons use >= 12px (--text-sm)', key);
  }
}
const staleLedger = [...ledgerLeft].filter(([, n]) => n > 0).map(([k]) => k);

// ---------------------------------------------------------------- Check 3 (CSS part)
const ICON_GLYPHS = /[⚠✕＋✓○]/gu;
const PSEUDO_GLYPH = /[✓✔✕✖✗×⚠＋○!]/u;
const decodeCssEscapes = (s) =>
  s.replace(/\\([0-9a-fA-F]{1,6})\s?|\\(.)/g, (_, hex, ch) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : ch));
for (const r of rules) {
  if (!/::?(before|after|marker)\b/i.test(r.rawSelector)) continue;
  for (const d of declarations(r)) {
    if (d.prop !== 'content') continue;
    for (const m of d.value.matchAll(/(['"])((?:\\.|(?!\1).)*)\1/g)) {
      if (PSEUDO_GLYPH.test(decodeCssEscapes(m[2])))
        fail(3, 'VS-ICON-01', cssRel, d.line, where(r), `content: ${d.value}`,
          'remove the pseudo-element glyph; render the shared inline SVG <Icon> in TSX (aria-hidden) instead');
    }
  }
}

// ---------------------------------------------------------------- TSX (Checks 3, 4)
// Only string/template literals and JSX text are scanned: comments are trivia
// in the TypeScript AST and never reach these nodes.
const HIDDEN_ATTRS = new Set(['className', 'key', 'id', 'htmlFor', 'type', 'role', 'name', 'href', 'src', 'to', 'target', 'rel',
  'method', 'action', 'autoComplete', 'inputMode', 'accept', 'form', 'style', 'ref', 'testId', 'variant', 'size', 'tone', 'icon', 'value']);
const TICKET = /\b(G[0-9]|P[0-9]-[A-Z]|P[0-9]+-[0-9]+|N[0-9]|VS-[A-Z][A-Z0-9]*-[0-9]{2,})\b/g;
const SIGNED_ACRONYMS = new Set(['SKU', 'CSV', 'SEO', 'API', 'ZIP', 'JSON', 'Shopify']);

const isProsePlus = (text, idx) =>
  text[idx] === '＋' && /[\p{L}\p{N}]/u.test(text[idx - 1] ?? '') && /[\p{L}\p{N}]/u.test(text[idx + 1] ?? '');

function literalText(n) {
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n)) return n.text;
  if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) return n.text;
  return null;
}

const PASS_THROUGH = (a) =>
  ts.isJsxExpression(a) || ts.isParenthesizedExpression(a) || ts.isConditionalExpression(a) || ts.isBinaryExpression(a) ||
  ts.isTemplateExpression(a) || ts.isTemplateSpan(a);

function enclosingAttr(n) {
  let a = n.parent;
  while (a && PASS_THROUGH(a)) a = a.parent;
  return a && ts.isJsxAttribute(a) ? a.name.getText() : null;
}

function isHiddenLiteral(n) {
  const p = n.parent;
  if (!p) return false;
  if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p) || ts.isLiteralTypeNode(p)) return true;
  if (ts.isPropertyAssignment(p) && p.name === n) return true;
  if (ts.isElementAccessExpression(p) && p.argumentExpression === n) return true;
  if (ts.isCaseClause(p)) return true;
  if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken,
    ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(p.operatorToken.kind)) return true;
  const attr = enclosingAttr(n);
  return Boolean(attr && (HIDDEN_ATTRS.has(attr) || attr.startsWith('data-')));
}

function eyebrowFindings(text) {
  const words = text.match(/[A-Za-z][A-Za-z0-9&+-]*/g) ?? [];
  const latin = words.filter((w) => !SIGNED_ACRONYMS.has(w));
  const upper = latin.filter((w) => w.length >= 2 && /[A-Z]/.test(w) && w === w.toUpperCase());
  if (upper.length) return `uppercase English ${JSON.stringify(upper.join(' '))}`;
  if (latin.length) return `English word(s) ${JSON.stringify(latin.join(' '))} outside the signed acronym list`;
  if (words.length && !/[㐀-鿿]/.test(text)) return `Latin-only eyebrow ${JSON.stringify(text.trim())} (needs zh-CN copy)`;
  return null;
}

const EYEBROW_CLASS = /(?:^|[\s'"`])eyebrow(?:$|[\s'"`])/;
function isEyebrowElement(el) {
  if (!ts.isJsxElement(el)) return false;
  return el.openingElement.attributes.properties.some(
    (a) => ts.isJsxAttribute(a) && a.name.getText() === 'className' && a.initializer && EYEBROW_CLASS.test(a.initializer.getText()));
}

for (const file of tsxFiles) {
  const src = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const fr = rel(file);
  const lineOf = (pos) => sf.getLineAndCharacterOfPosition(pos).line + 1;
  const ctx = (n) => {
    let a = n.parent;
    while (a && !ts.isJsxAttribute(a) && !ts.isJsxElement(a) && !ts.isJsxSelfClosingElement(a) && !ts.isVariableDeclaration(a) && !ts.isPropertyAssignment(a)) a = a.parent;
    if (!a) return 'expression';
    if (ts.isJsxAttribute(a)) return `${a.name.getText()}=`;
    if (ts.isJsxElement(a)) return `<${a.openingElement.tagName.getText()}>`;
    if (ts.isJsxSelfClosingElement(a)) return `<${a.tagName.getText()} />`;
    return a.name ? a.name.getText() : 'expression';
  };

  const visit = (n, inEyebrow) => {
    const text = literalText(n);
    if (text !== null && text.trim()) {
      const start = n.getStart(sf);
      const shown = JSON.stringify(text.trim().slice(0, 80));
      for (const m of text.matchAll(ICON_GLYPHS)) {
        if (isProsePlus(text, m.index)) continue;
        fail(3, 'VS-ICON-01', fr, lineOf(start), ctx(n), `${m[0]} in ${shown}`,
          'replace the glyph with the shared inline SVG <Icon> (aria-hidden) and keep a zh-CN text/aria label');
      }
      if (!isHiddenLiteral(n)) {
        for (const m of text.matchAll(TICKET))
          fail(4, 'VS-COPY-01', fr, lineOf(start), ctx(n), `${m[0]} in ${shown}`,
            'remove the internal ticket/gate ID or spec code from visible UI copy; describe the state in zh-CN');
        const attr = enclosingAttr(n);
        if (attr === 'eyebrow' || (inEyebrow && attr === null)) {
          const why = eyebrowFindings(text);
          if (why)
            fail(4, 'VS-COPY-01', fr, lineOf(start), attr ? 'eyebrow=' : 'className="eyebrow"', why,
              '.eyebrow kickers are idiomatic Simplified Chinese; only SKU/CSV/SEO/API/ZIP/JSON/Shopify may stay ASCII');
        }
      }
    }
    const next = inEyebrow || isEyebrowElement(n);
    ts.forEachChild(n, (c) => visit(c, ts.isJsxElement(n) && c === n.openingElement ? inEyebrow : next));
  };
  visit(sf, false);
}

// ---------------------------------------------------------------- Report
const CHECKS = [
  [1, 'VS-COLOR-01', 'raw colour literals outside :root / Storefront theme'],
  [2, 'VS-TYPE-02', 'Console 11px floor / 12px prose-control floor'],
  [3, 'VS-ICON-01', 'raw Unicode icon glyphs (TSX + CSS pseudo-elements)'],
  [4, 'VS-COPY-01', 'English eyebrows / internal ticket IDs'],
];
console.log(`WS1 visual drift gate (VS-GOV-01) — root ${root}`);
console.log(`Scanned ${cssRel} (${rules.length} rules) and ${tsxFiles.length} production TSX file(s); skipped ${skippedTests} test TSX file(s)\n`);
for (const [n, id, label] of CHECKS) {
  const v = violations.filter((x) => x.check === n);
  console.log(`[${v.length ? 'FAIL' : 'PASS'}] Check ${n} ${id} — ${label}: ${v.length} violation(s)`);
  for (const x of v) {
    console.log(`  ${x.file}:${x.line}  ${x.context}`);
    console.log(`    match: ${x.match}`);
    console.log(`    fix:   ${x.fix}`);
  }
}
const groups = [
  ['Check 1: colour literals in :root custom properties / Storefront --shop-* theme rules (signed)', ledger.c1Exempt],
  ['Check 2: Scope B Storefront Preview miniature declarations < 12px (signed)', ledger.scopeB],
  ['Check 2: signed 11px compact tokens (.status-chip/.search-kbd/.kanban-count/.scope-pill)', ledger.compact],
  ['Check 2: legacy declarations overridden later in the cascade (frozen baseline)', ledger.superseded],
  ['Check 2: frozen e496ef33 O-3 baseline debt (exact selector+value+count)', ledger.debt],
];
console.log('\nAccounted exceptions:');
for (const [label, list] of groups) {
  console.log(`  - ${label}: ${list.length}`);
  if (verbose) for (const l of list) console.log(`      ${l}`);
}
if (staleLedger.length) console.log(`  - note: ${staleLedger.length} baseline ledger entr(y/ies) no longer present; remove them from TYPE_BASELINE`);
if (!verbose) console.log('  (run with --verbose to list every accounted declaration)');
console.log(`\nSummary: ${violations.length} violation(s) across 4 checks — ${violations.length ? 'FAIL' : 'PASS'}`);
process.exit(violations.length ? 1 : 0);
