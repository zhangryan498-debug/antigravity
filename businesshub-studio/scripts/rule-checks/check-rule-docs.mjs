#!/usr/bin/env node
// Rule-document checks (Node built-ins only).
//
// Spec: artifacts/rule-codification-2026-12-11/inventory.md
//   (SHA-256 08DBB581DB2BC1E331E39FD9AE23C9909FAFED727D211457B3B6A1AE96DFDBC9),
//   section 4 rows C2-C4, exemption list X (L110), section 7 orders 1-3.
//
// Usage (from the businesshub-studio directory):
//   node scripts/rule-checks/check-rule-docs.mjs <c1|c2|c3|c4|c4b|c8|c5|c6|c9> [--root <dir>]
//
// Exit codes: 0 = all checks agree, 1 = mismatch (file:line reported),
//             2 = usage error or the canonical source could not be parsed.
//
// The scan never follows symbolic links (files or directories).

import { execFileSync, spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, posix, relative, resolve, sep, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Canonical G1 lane table: docs/operations/project-operating-rules.md L9 (segment O3).
const CANONICAL_FILE = 'docs/operations/project-operating-rules.md';
const CANONICAL_LINE = 9;
const EXPECTED_LANES = ['W1-SEARCH', 'W1-RETRO', 'W1-PROG'];
const EXPECTED_TAB_COUNT = 3;

// Exemption list X (inventory L110). Hard-coded; it may only shrink.
// Paths are relative to the businesshub-studio root, with forward slashes.
const EXEMPT = [
  // dated records
  { kind: 'exact', path: 'docs/operations/audit-2026-12-10-tools-prompts-constraints.md' }, // U1/U2
  { kind: 'regex', re: /^docs\/operations\/audit-pass2-[^/]*\.md$/ },
  { kind: 'exact', path: 'docs/operations/he-dispatch-log.md' },
  { kind: 'exact', path: 'knowledge-base/06-Operations/kb-gap-audit-2026-12-11.md' },
  { kind: 'prefix', path: 'knowledge-base/99-Archive/' },
  // snapshot, per-task and third-party trees
  { kind: 'prefix', path: 'artifacts/' },
  { kind: 'prefix', path: '.worktrees/' },
  { kind: 'segment', name: 'node_modules' },
];
const SKIP_DIRS = new Set(['.git']);

function isExempt(rel) {
  return EXEMPT.some((x) => {
    if (x.kind === 'exact') return rel === x.path;
    if (x.kind === 'prefix') return rel.startsWith(x.path);
    if (x.kind === 'regex') return x.re.test(rel);
    return rel.split('/').includes(x.name);
  });
}

function listMarkdown(root) {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const abs = join(dir, name);
      const rel = relative(root, abs).split(sep).join('/');
      const st = lstatSync(abs);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        if (SKIP_DIRS.has(name) || isExempt(rel + '/')) continue;
        walk(abs);
      } else if (name.toLowerCase().endsWith('.md') && !isExempt(rel)) {
        out.push(rel);
      }
    }
  };
  walk(root);
  return out;
}

const LANE_RE = /\bW1-([A-Z]{3,})\b/g;
const TAB_RE = /\btab\s+`?([0-9A-Fa-f]{8})`?(?![0-9A-Za-z])/gi;
// Chat IDs, like tab IDs, match case-insensitively and are normalized (chats to lower case).
const CHAT_RE = /\bchat\s+`?([0-9A-Fa-f]{16})`?(?![0-9A-Za-z])/gi;
const COUNT_RE = /\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)(?:\s+tabs\b|-tab\s+boundary\b)/gi;
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

// Parse one line into lane bindings, unbound IDs and tab-count statements.
// A lane's binding is the first tab/chat ID after it, before the next lane name.
function parseLine(text) {
  const lanes = [...text.matchAll(LANE_RE)].map((m) => ({ lane: m[0], at: m.index }));
  const firstLaneAt = lanes.length ? lanes[0].at : text.length;
  const bindings = lanes.map((l, i) => {
    const end = i + 1 < lanes.length ? lanes[i + 1].at : text.length;
    const seg = text.slice(l.at, end);
    const tab = [...seg.matchAll(TAB_RE)][0];
    const chat = [...seg.matchAll(CHAT_RE)][0];
    return { lane: l.lane, tab: tab ? tab[1].toUpperCase() : null, chat: chat ? chat[1].toLowerCase() : null };
  });
  const head = text.slice(0, firstLaneAt);
  const looseTabs = [...head.matchAll(TAB_RE)].map((m) => m[1].toUpperCase());
  const looseChats = [...head.matchAll(CHAT_RE)].map((m) => m[1].toLowerCase());
  // IDs after the first lane but not that lane's first binding are also checked as loose IDs.
  lanes.forEach((l, i) => {
    const end = i + 1 < lanes.length ? lanes[i + 1].at : text.length;
    const seg = text.slice(l.at, end);
    [...seg.matchAll(TAB_RE)].slice(1).forEach((m) => looseTabs.push(m[1].toUpperCase()));
    [...seg.matchAll(CHAT_RE)].slice(1).forEach((m) => looseChats.push(m[1].toLowerCase()));
  });
  const counts = [...text.matchAll(COUNT_RE)].map((m) => {
    const w = m[1].toLowerCase();
    return { phrase: m[0], n: WORDS[w] ?? Number(w) };
  });
  return { bindings, looseTabs, looseChats, counts };
}

function loadCanonical(root) {
  let lines;
  try {
    lines = readFileSync(join(root, CANONICAL_FILE), 'utf8').split(/\r?\n/);
  } catch (e) {
    return { error: `cannot read ${CANONICAL_FILE}: ${e.message}` };
  }
  const text = lines[CANONICAL_LINE - 1] ?? '';
  const { bindings, counts } = parseLine(text);
  const table = new Map();
  for (const b of bindings) {
    if (!b.tab) continue;
    if (table.has(b.lane)) return { error: `${CANONICAL_FILE}:${CANONICAL_LINE}: lane ${b.lane} bound twice` };
    table.set(b.lane, { tab: b.tab, chat: b.chat });
  }
  const lanes = [...table.keys()].sort();
  if (lanes.join(',') !== [...EXPECTED_LANES].sort().join(',')) {
    return { error: `${CANONICAL_FILE}:${CANONICAL_LINE}: expected lane/tab bindings for ${EXPECTED_LANES.join(', ')}, parsed [${lanes.join(', ')}]` };
  }
  const tabs = new Set([...table.values()].map((v) => v.tab));
  if (tabs.size !== EXPECTED_TAB_COUNT) {
    return { error: `${CANONICAL_FILE}:${CANONICAL_LINE}: expected ${EXPECTED_TAB_COUNT} distinct tabs, parsed ${tabs.size}` };
  }
  if (!counts.some((c) => c.n === EXPECTED_TAB_COUNT)) {
    return { error: `${CANONICAL_FILE}:${CANONICAL_LINE}: three-tab boundary statement not found` };
  }
  if (!table.get('W1-SEARCH').chat) {
    return { error: `${CANONICAL_FILE}:${CANONICAL_LINE}: W1-SEARCH chat ID not found` };
  }
  return { table, tabs, chats: new Set([...table.values()].map((v) => v.chat).filter(Boolean)) };
}

function runC3(root) {
  const canon = loadCanonical(root);
  if (canon.error) {
    console.error(`C3 ERROR: ${canon.error}`);
    return 2;
  }
  const { table, tabs, chats } = canon;
  const problems = [];
  let statements = 0;
  const files = listMarkdown(root);
  for (const rel of files) {
    const lines = readFileSync(join(root, rel), 'utf8').split(/\r?\n/);
    lines.forEach((text, i) => {
      const where = `${rel}:${i + 1}`;
      const { bindings, looseTabs, looseChats, counts } = parseLine(text);
      for (const b of bindings) {
        if (!b.tab && !b.chat) continue;
        statements++;
        const want = table.get(b.lane);
        if (!want) {
          problems.push(`${where}: lane ${b.lane} is not in the canonical G1 table (${[...table.keys()].join(', ')})`);
          continue;
        }
        if (b.tab && b.tab !== want.tab) problems.push(`${where}: ${b.lane} tab ${b.tab} != canonical ${want.tab}`);
        if (b.chat && b.chat !== want.chat) problems.push(`${where}: ${b.lane} chat ${b.chat} != canonical ${want.chat ?? '(none)'}`);
      }
      for (const t of looseTabs) {
        statements++;
        if (!tabs.has(t)) problems.push(`${where}: tab ${t} is not one of the canonical tabs (${[...tabs].join(', ')})`);
      }
      for (const c of looseChats) {
        statements++;
        if (!chats.has(c)) problems.push(`${where}: chat ${c} is not a canonical chat (${[...chats].join(', ')})`);
      }
      const laneContext = bindings.length > 0 || /Gemlatch/i.test(text);
      for (const c of counts) {
        if (!laneContext) continue;
        statements++;
        if (c.n !== EXPECTED_TAB_COUNT) problems.push(`${where}: "${c.phrase}" contradicts the canonical ${EXPECTED_TAB_COUNT}-tab boundary`);
      }
    });
  }
  if (problems.length) {
    for (const p of problems) console.error(p);
    console.error(`C3 FAIL: ${problems.length} mismatch(es) in ${files.length} live files (canonical ${CANONICAL_FILE}:${CANONICAL_LINE})`);
    return 1;
  }
  console.log(`C3 OK: ${statements} lane/tab statements in ${files.length} live files agree with ${CANONICAL_FILE}:${CANONICAL_LINE}`);
  return 0;
}

// ---------------------------------------------------------------------------
// C2: round-cap tuple. Canonical: knowledge-base/06-Operations/team-roster-and-review-chain.md
// L46 (segment T5). Every "N tool calls" cap (an optional legacy "/ M minutes" suffix is
// accepted and ignored; Ryan 2026-12-11: no time limits) in a live file must bind to the roles
// named just before it, and each role must carry the canonical call count.
const C2_CANONICAL_FILE = 'knowledge-base/06-Operations/team-roster-and-review-chain.md';
const C2_CANONICAL_LINE = 46;
const C2_ROLES = ['He', 'Backend Lead', 'Frontend Lead', 'Role 1', 'Role 2', 'Art Director', 'Assistants'];
const CAP_RE = /`?(\d+)`?\s+tool\s+calls\b(?:\s*\/\s*`?\d+`?\s+min(?:ute)?s?\b)?/gi;
const CAP_KEYWORD_RE = /\b(?:round|turn)\s+caps?\b/i;
const ROLE_RE = /\b(He|Backend Lead|Frontend Lead|Role 1|Role 2|Art Director|Assistants?)\b/g;

// Parse one line into cap tuples, each bound to the roles named between the previous tuple
// (or the cap keyword, or the line start) and the tuple itself.
function parseCapLine(text) {
  const caps = [...text.matchAll(CAP_RE)];
  if (!caps.length) return [];
  const kw = CAP_KEYWORD_RE.exec(text);
  let from = kw && kw.index < caps[0].index ? kw.index : 0;
  return caps.map((m) => {
    const seg = text.slice(from, m.index);
    from = m.index + m[0].length;
    const roles = [...new Set([...seg.matchAll(ROLE_RE)].map((r) => (r[1] === 'Assistant' ? 'Assistants' : r[1])))];
    return { calls: Number(m[1]), text: m[0], roles };
  });
}

function loadCapCanonical(root) {
  let lines;
  try {
    lines = readFileSync(join(root, C2_CANONICAL_FILE), 'utf8').split(/\r?\n/);
  } catch (e) {
    return { error: `cannot read ${C2_CANONICAL_FILE}: ${e.message}` };
  }
  const where = `${C2_CANONICAL_FILE}:${C2_CANONICAL_LINE}`;
  const table = new Map();
  for (const t of parseCapLine(lines[C2_CANONICAL_LINE - 1] ?? '')) {
    if (!t.roles.length) return { error: `${where}: cap "${t.text}" is not bound to a role` };
    for (const r of t.roles) {
      if (table.has(r)) return { error: `${where}: role ${r} bound twice` };
      table.set(r, { calls: t.calls });
    }
  }
  const got = [...table.keys()].sort().join(', ');
  if (got !== [...C2_ROLES].sort().join(', ')) {
    return { error: `${where}: expected cap bindings for ${C2_ROLES.join(', ')}, parsed [${got}]` };
  }
  return { table };
}

function runC2(root) {
  const canon = loadCapCanonical(root);
  if (canon.error) {
    console.error(`C2 ERROR: ${canon.error}`);
    return 2;
  }
  const { table } = canon;
  const problems = [];
  let statements = 0;
  const files = listMarkdown(root);
  for (const rel of files) {
    const lines = readFileSync(join(root, rel), 'utf8').split(/\r?\n/);
    lines.forEach((text, i) => {
      const where = `${rel}:${i + 1}`;
      for (const t of parseCapLine(text)) {
        statements++;
        if (!t.roles.length) {
          problems.push(`${where}: cap "${t.text}" is not bound to a role (canonical caps are tiered per role)`);
          continue;
        }
        for (const r of t.roles) {
          const want = table.get(r);
          if (t.calls !== want.calls) {
            problems.push(`${where}: ${r} cap ${t.calls} tool calls != canonical ${want.calls}`);
          }
        }
      }
    });
  }
  if (problems.length) {
    for (const p of problems) console.error(p);
    console.error(`C2 FAIL: ${problems.length} mismatch(es) in ${files.length} live files (canonical ${C2_CANONICAL_FILE}:${C2_CANONICAL_LINE})`);
    return 1;
  }
  console.log(`C2 OK: ${statements} round-cap statements in ${files.length} live files agree with ${C2_CANONICAL_FILE}:${C2_CANONICAL_LINE}`);
  return 0;
}

const ADMISSIONS = 'knowledge-base/06-Operations/tool-admissions.md';
const TA3 = '| 2026-12-10 | (none assessed in this run) | - | - | - | - | - |';
const HASH_PIN = /\b(?:[a-fA-F0-9]{40}|[a-fA-F0-9]{64})\b/;
const VERSION_PIN = /(?<![~^<>=|-]\s*)(?:^|[\s`([/@])v\d+(?:\.\d+)*(?:-[\w-]+(?:\.[\w-]+)*)?(?:\+[\w-]+(?:\.[\w-]+)*)?(?=$|[\s`),\]])(?!\s*(?:\|\||-\s))/;

function admissionCells(line) {
  return line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(cell => cell.trim());
}

function runC1(root) {
  for (const name of ['project-operating-rules.md', 'audit-2026-12-10-tools-prompts-constraints.md']) {
    const source = 'docs/operations/' + name;
    const copy = 'knowledge-base/06-Operations/' + name;
    if (!lstatSync(join(root, source), { throwIfNoEntry: false })?.isFile()) {
      console.error(source + ':1: missing canonical file');
      return 1;
    }
    if (lstatSync(join(root, copy), { throwIfNoEntry: false })) {
      console.error(copy + ':1: obsolete KB copy reintroduced');
      return 1;
    }
  }
  console.log('C1 OK: both canonical files present and KB copies absent');
  return 0;
}

function runC4(root, noPlaceholders = false) {
  let lines;
  try {
    lines = readFileSync(join(root, ADMISSIONS), 'utf8').split(/\r?\n/);
  } catch {
    console.error(`${ADMISSIONS}:1: cannot read admissions table`);
    return 2;
  }
  const header = lines.findIndex(line => admissionCells(line)[0] === 'Date');
  const headings = admissionCells(lines[header] ?? '');
  const separator = admissionCells(lines[header + 1] ?? '');
  if (header < 0 || headings.length !== 7 || headings[4] !== 'Decision' ||
      separator.length !== 7 || !separator.every(cell => /^:?-{3,}:?$/.test(cell))) {
    console.error(`${ADMISSIONS}:${Math.max(1, header + 1)}: expected seven-column admissions table`);
    return 2;
  }
  if (noPlaceholders) {
    for (const [index, line] of lines.entries()) {
      if (!line.includes('|')) continue;
      const cells = admissionCells(line);
      if (/^\(?none assessed in this run\)?$/i.test(cells[1]) ||
          (cells.length === 7 && cells.slice(2, 5).every(cell => !cell || cell === '-'))) {
        console.error(ADMISSIONS + ':' + (index + 1) + ': placeholder admission row');
        return 1;
      }
    }
    console.log('C4b OK: no placeholder admissions');
    return 0;
  }
  let rows = 0;
  for (let i = header + 2; i < lines.length && lines[i].trim(); i++) {
    if (lines[i] === TA3) continue;
    const cells = admissionCells(lines[i]);
    const [date, source, maturity, impact] = cells;
    const parsed = new Date(date + 'T00:00:00Z');
    let error;
    if (cells.length !== 7) error = 'expected seven columns';
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.valueOf()) ||
             parsed.toISOString().slice(0, 10) !== date) error = 'invalid ISO date';
    else if (!cells[4]) error = 'empty Decision';
    else if (!HASH_PIN.test(source) && !VERSION_PIN.test(source)) error = 'missing source pin';
    else if (!maturity) error = 'empty maturity evidence';
    else if (!impact) error = 'empty project-impact evidence';
    if (error) {
      console.error(`${ADMISSIONS}:${i + 1}: ${error}`);
      return 1;
    }
    rows++;
  }
  console.log(`C4 OK: ${rows} admission records checked in ${ADMISSIONS}`);
  return 0;
}

function proseLines(markdown) {
  const lines = markdown.split(/\r?\n/);
  let fence = '';
  let start = 0;

  // A code span may cross soft line breaks. Only an equal backtick run closes it.
  function maskSpans(end) {
    if (start === end) return;
    const paragraph = lines.slice(start, end).join('\n');
    const masked = paragraph.replace(/(\\\\|\\`)|(?<!`)(`+)(?!`)([\s\S]*?)(?<!`)\2(?!`)/g,
      (span, escape) => escape ?? span.replace(/[^\n]/g, ' '));
    const result = masked.split('\n');
    for (let i = start; i < end; i++) lines[i] = result[i - start];
  }

  for (let i = 0; i < lines.length; i++) {
    const content = lines[i].replace(/^(?: {0,3}>[ \t]?)+/, '');
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(content);
    const opens = marker && (marker[1][0] === '~' || !marker[2].includes('`'));
    if (!fence && !opens && content.trim()) {
      if (/^ {0,3}#{1,6}(?:[ \t]|$)/.test(content)) {
        maskSpans(i);
        start = i;
        maskSpans(i + 1);
        start = i + 1;
      }
      continue;
    }
    maskSpans(i);
    if (fence) {
      if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = '';
    } else if (opens) {
      fence = marker[1];
    }
    lines[i] = '';
    start = i + 1;
  }
  maskSpans(lines.length);
  return lines;
}

function runC8(root) {
  const vault = join(root, 'knowledge-base');
  const files = [];
  function walk(folder) {
    for (const entry of readdirSync(join(vault, folder), { withFileTypes: true })) {
      const path = posix.join(folder, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) files.push(path);
    }
  }

  try {
    if (!lstatSync(vault).isDirectory()) throw new Error('expected a knowledge-base directory');
    walk('');
    const paths = new Set(files.map(file => file.toLowerCase()));
    const counts = new Map();
    for (const file of files) {
      const name = posix.basename(file).toLowerCase();
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }

    let checked = 0;
    let broken = 0;
    const ambiguous = new Set();
    for (const file of files.filter(path => /\.md$/i.test(path)).sort()) {
      const lines = proseLines(readFileSync(join(vault, file), 'utf8'));
      lines.forEach((line, index) => {
        for (const [link, embed, body] of line.matchAll(/(!?)\[\[([^[\]]*)\]\]/g)) {
          checked++;
          const target = body.split(/[|#^]/, 1)[0].trim().toLowerCase();
          if (!target && /^[#^]/.test(body.trim())) continue;
          const path = /^\.\.?\//.test(target)
            ? posix.join(posix.dirname(file.toLowerCase()), target)
            : target;
          const count = key => target.includes('/') ? Number(paths.has(key)) : counts.get(key) ?? 0;
          const note = path.endsWith('.md') ? path : path + '.md';
          const matches = count(note) + (embed && path !== note ? count(path) : 0);
          if (matches > 1) ambiguous.add(target);
          if (!matches) {
            broken++;
            console.error('knowledge-base/' + file + ':' + (index + 1) + ': unresolved ' + link);
          }
        }
      });
    }
    for (const target of [...ambiguous].sort()) console.log('C8 ambiguous: ' + target);
    console.log('C8 ' + (broken ? 'FAIL' : 'OK') + ': ' + checked + ' links checked, ' + broken + ' unresolved');
    return broken ? 1 : 0;
  } catch (error) {
    console.error('C8 ERROR: ' + error.message);
    return 2;
  }
}

const SECRET_PATTERNS = [
  ['Private key header', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/g],
  ['GitHub token', /\b(?:gh[po]_([A-Za-z0-9]{36})|github_pat_([A-Za-z0-9_]{22,}))\b/g],
  ['AWS access key', /\bAKIA([A-Z0-9]{16})\b/g],
  ['Slack token', /\bxox[baprs]-([A-Za-z0-9-]{10,})/g],
  ['OpenAI or Anthropic key', /\bsk-([A-Za-z0-9_-]{20,})/g],
  ['Google API key', /\bAIza([A-Za-z0-9_-]{35})(?![A-Za-z0-9_-])/g],
  ['Quoted credential', /\b(?:password|secret|token|api[_-]?key)\b["']?\s*[:=]\s*(?:"((?:\\.|[^"\\]){16,})"|'((?:\\.|[^'\\]){16,})')/gi],
];

function runC5(root) {
  let found = false;
  function scan(folder) {
    for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
      const file = posix.join(folder, entry.name);
      if (entry.isDirectory()) scan(file);
      if (!entry.isFile()) continue;
      const lines = readFileSync(join(root, file), 'utf8').split(/\r\n?|\n/);
      lines.forEach((line, index) => {
        for (const [name, pattern] of SECRET_PATTERNS) {
          for (const match of line.matchAll(pattern)) {
            const value = match[1] ?? match[2] ?? match[0];
            // Provider patterns end at the token alphabet, before a template suffix.
            const end = match.index + match[0].length;
            if (match[0] !== value && match[0].endsWith(value) && /^(?:<|\$\{)/.test(line.slice(end))) continue;
            if (/^\$[A-Za-z_][A-Za-z0-9_]*$/.test(value)) continue;
            if (/<|\$\{|xxxx|example|redacted|changeme/i.test(value) || /^(.)\1*$/.test(value)) continue;
            console.error(file + ':' + (index + 1) + ': ' + name);
            found = true;
            break;
          }
        }
      });
    }
  }
  try {
    for (const folder of ['docs', 'docs/operations', 'knowledge-base']) {
      if (!lstatSync(join(root, folder)).isDirectory()) throw new Error();
    }
    scan('docs/operations');
    scan('knowledge-base');
  } catch {
    console.error('C5 ERROR: cannot read scan inputs');
    return 2;
  }
  return found ? 1 : 0;
}

function runC6(root) {
  let tracked;
  try {
    tracked = execFileSync('git', ['ls-files', '-z', '--full-name', '--', ':/'], { cwd: root, encoding: 'utf8' });
  } catch {
    console.error('C6 ERROR: cannot list tracked files');
    return 2;
  }
  const media = tracked.split('\0').filter(path => /\.(?:png|jpe?g|gif|webp|svg|avif|bmp|ico|mp4|mov|webm|mkv|avi|m4v)$/i.test(path));
  for (const path of media) console.error(JSON.stringify(path));
  console.log('C6 ' + (media.length ? 'FAIL' : 'OK') + ': ' + media.length + ' tracked media files');
  return media.length ? 1 : 0;
}

const MAP_FILE = 'knowledge-base/02-Architecture/repo-and-branch-map.md';
const WORKER_REPO = 'D:\\work\\antigravity';

function runC9(root) {
  try {
    const lines = readFileSync(join(root, MAP_FILE), 'utf8').split(/\r?\n/);
    const section = lines.indexOf('## Paths excluded from or outside Git');
    let header = section + 1;
    while (lines[header] === '') header++;
    if (section < 0 || admissionCells(lines[header] ?? '').join('|') !== 'Path|Git status|Purpose and rule' ||
        !/^\|(?:[ \t]?---[ \t]?\|){3}$/.test(lines[header + 1] ?? '') || !lines[header + 2]?.startsWith('|')) {
      throw new Error('missing path-status table');
    }
    const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();
    const checkout = git(root, ['rev-parse', '--show-toplevel']);
    let count = 0;
    for (let i = header + 2; lines[i]?.trim(); i++) {
      const where = MAP_FILE + ':' + (i + 1);
      const cells = admissionCells(lines[i]);
      const path = /^`([A-Za-z]:\\[^`]+)`(?:\s|$)/.exec(cells[0])?.[1];
      if (!path || cells.length !== 3) throw new Error(where + ': invalid table row');
      const rel = win32.relative(WORKER_REPO, path);
      const inside = !win32.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..\\');
      const local = rel.replaceAll('\\', '/');
      const status = cells[1];
      const exclusion = /^Excluded locally \(`\.git\\info\\exclude`, line ([1-9]\d*): `([^`]+)`\)$/.exec(status);
      let problem;
      if (inside && git(checkout, ['--literal-pathspecs', 'ls-files', '--', local || '.'])) {
        problem = 'path has tracked entries';
      } else if (exclusion) {
        const directory = local.replace(/\/$/, '') + '/';
        if (!inside || exclusion[2] !== '/' + directory) problem = 'exclude pattern does not name this path';
        else if (process.platform === 'win32') {
          const match = spawnSync('git', ['check-ignore', '-v', '--', directory], { cwd: checkout, encoding: 'utf8' });
          if (match.status === 1) problem = 'path is not ignored';
          else if (match.status !== 0) throw new Error(where + ': git check-ignore failed');
          else if (!match.stdout.replaceAll('\\', '/').trimEnd().endsWith('.git/info/exclude:' + exclusion[1] + ':' + exclusion[2] + '\t' + directory)) {
            problem = 'effective exclude source, line or pattern differs';
          }
        } else console.log(where + ': worker-local exclude unavailable; checked path, cited pattern and Git index');
      } else if (status === 'Outside Git' || status === 'Outside Git (separate volume)') {
        if (inside) problem = 'path lies inside repository';
        else if (status.endsWith('(separate volume)') &&
                 win32.parse(path).root.toLowerCase() === win32.parse(WORKER_REPO).root.toLowerCase()) {
          problem = 'path uses repository drive';
        } else if (process.platform === 'win32') {
          const probe = spawnSync('git', ['rev-parse', '--git-dir'], { cwd: path, encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } });
          if (probe.status === 0) problem = 'path belongs to a Git repository';
          else if (probe.status !== 128 || !probe.stderr.includes('not a git repository')) throw new Error(where + ': cannot verify external directory');
        } else console.log(where + ': Windows directory unavailable; checked documented repository and drive boundaries');
      } else problem = 'unknown Git status';
      if (problem) {
        console.error(where + ': ' + problem);
        return 1;
      }
      count++;
    }
    console.log('C9 OK: ' + count + ' Git status claims checked');
    return 0;
  } catch (error) {
    console.error('C9 ERROR: ' + error.message);
    return 2;
  }
}


const CHECKS = { c1: runC1, c2: runC2, c3: runC3, c4: runC4, c4b: root => runC4(root, true), c8: runC8, c5: runC5, c6: runC6, c9: runC9 };

function main(argv) {
  const [name, ...rest] = argv;
  let root = DEFAULT_ROOT;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--root' && rest[i + 1]) root = resolve(rest[++i]);
    else {
      console.error(`unknown argument: ${rest[i]}`);
      return 2;
    }
  }
  // Own properties only: names such as `toString` or `__proto__` are usage errors.
  const check = typeof name === 'string' && Object.hasOwn(CHECKS, name) ? CHECKS[name] : null;
  if (!check) {
    console.error(`usage: node scripts/rule-checks/check-rule-docs.mjs <${Object.keys(CHECKS).join('|')}> [--root <dir>]`);
    return 2;
  }
  return check(root);
}

process.exitCode = main(process.argv.slice(2));
