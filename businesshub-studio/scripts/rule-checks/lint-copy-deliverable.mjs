// node lint-copy-deliverable.mjs [--json] <file|directory|->
// Supply a JSON object directly or in one fenced json block in Markdown.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// zh-CN code points, Latin code points, UTF-8 bytes, lines
const ceilings = new Map(Object.entries({
  main_headline: [12,32,48,2], main_subheadline: [18,56,72,2], badge_tag: [6,18,24,1],
  detail_section_heading: [16,48,64,2], detail_body: [80,240,300,4],
  listing_bullet: [60,200,250,2], cta_label: [8,24,32,1], cover_overlay: [12,30,48,2],
}));
const titles = new Map(Object.entries({ jd: 45, amazon: 200, tiktok_shop: 255, temu: 120, shopee_lazada: 120 }));
const weightedTitles = ['taobao_tmall','pdd','douyin_shop','wechat_shop'];
const overlays = ['main_headline','main_subheadline','badge_tag','cta_label'];
const dimensions = ['QA-01_conversion_logic','QA-02_visual_hierarchy','QA-03_consistency',
  'QA-04_executability','QA-05_platform_rule_hygiene'];
const forbidden = /(?!\n)(?=\p{ASCII})\p{Cc}(?<!\u007f)|[\u200b-\u200d\ufeff\ufffd\p{Cs}]/u;
const marker = /\b(?:TODO|TBD|FIXME|XXX|Lorem ipsum)\b|\{\{.*?\}\}|\[\[.*?\]\]|<INSERT_.*?>|\[PLACEHOLDER\]|待补充|待定|占位符|示例文案|测试文案/is;
const sensitive = /\b(?:(?:sk-|ghp_|AIza)[\w-]+|Bearer\s+\S+)|[a-z]:[/\\]|\\\\|\/(?:Users|home)\//i;
const filled = value => typeof value === 'string' && value.trim().length > 0;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const list = value => Array.isArray(value) ? value : [value];
const lines = s => s.split('\n').length;

export function weight(s, nonAscii) {
  let n = 0;
  for (const c of s) if (c !== '\n') n += c.codePointAt(0) > 127 ? nonAscii : 1;
  return n;
}

function normalize(value) {
  return filled(value) ? value.normalize('NFKC').replace(/[A-Z]/g, c => c.toLowerCase()) : '';
}

function tokens(value) {
  const result = new Set();
  for (const run of normalize(value).match(/[a-z0-9]+|\p{Script=Han}+/gu) ?? []) {
    const chars = [...run];
    if (/^[a-z0-9]/.test(run) || chars.length === 1) result.add(run);
    else for (let i = 1; i < chars.length; i++) result.add(chars[i-1] + chars[i]);
  }
  return result;
}

function compareSlots(slots, report) {
  const seen = [];
  for (const slot of slots) {
    const headline = normalize(slot.typography?.main_headline).replace(/[\p{P}\p{S}\s]/gu, '');
    const words = tokens(slot.primary_selling_point);
    const fail = (message, actual = 'duplicate', limit = 'unique') =>
      report('CL-07', slot, 'primary_selling_point', message, actual, limit);
    if (slot.echo_only === true && filled(slot.primary_selling_point)) {
      const size = weight(slot.primary_selling_point, 3);
      if (size > 18) fail('Echo weight', size, 18);
      if (!Array.isArray(slot.echo_claim_ids) || !slot.echo_claim_ids.length ||
          !slot.echo_claim_ids.every(id => filled(id) && slots.some(s =>
            s !== slot && s.echo_only !== true && s.primary_claim_id === id)))
        fail('Echo must reference a primary owner', 'invalid', 'matching claim IDs');
    }
    for (const previous of seen) {
      const other = previous.slot;
      if (slot.slot_id === other.slot_id) continue;
      if (headline && headline === previous.headline)
        report('CL-07', slot.typography, 'main_headline', 'Normalized headline', 'duplicate', 'unique');
      if (slot.slot_group === 'main_image' && other.slot_group === 'main_image' &&
          slot.slot_concern_id && slot.slot_concern_id === other.slot_concern_id)
        report('CL-07', slot, 'slot_concern_id', 'Main image concern', 'duplicate', 'unique');
      if (!slot.echo_only && !other.echo_only && slot.primary_claim_id &&
          slot.primary_claim_id === other.primary_claim_id) fail('Primary claim owner');
      let common = 0;
      for (const word of words) if (previous.words.has(word)) common++;
      const similarity = common / (words.size + previous.words.size - common || 1);
      const echo = slot.echo_only === true ? slot : other;
      const owner = echo === slot ? other : slot;
      if (similarity >= 0.70 && !(echo.echo_only === true && owner.echo_only !== true &&
          Array.isArray(echo.echo_claim_ids) && echo.echo_claim_ids.includes(owner.primary_claim_id) &&
          weight(echo.primary_selling_point, 3) <= 18))
        fail('Selling point Jaccard similarity', similarity, '<0.70');
    }
    seen.push({ slot, headline, words });
  }
}

function checkCopy(key, value, header, emit) {
  if (typeof value !== 'string') return emit('CL-08', 'Copy type', typeof value, 'string');
  if (/^ | $|\t|\n\n\n/m.test(value) || (!value.includes('\n') && value.includes('  ')))
    emit('CL-02', 'Whitespace violation', 'present', 'none');
  if (marker.test(value)) emit('CL-03', 'Template marker', 'present', 'none');
  if (sensitive.test(value)) emit('CL-09', 'Credential or local path', 'present', 'none');
  const count = [...value].length;
  const bytes = Buffer.byteLength(value);
  const p = header.platform;
  const amazonBullet = p === 'amazon' && key === 'listing_bullet';
  if (ceilings.has(key) && !amazonBullet) {
    const [zh,en,maxBytes,maxLines] = ceilings.get(key);
    for (const [unit, actual, limit] of [
      ['characters',count,header.language === 'zh-CN' ? zh : en],
      ['UTF-8 bytes',bytes,maxBytes], ['lines',lines(value),maxLines],
    ]) if (actual > limit) emit('CL-04', key + ' ' + unit, actual, limit);
  }
  let hard, soft, size = count;
  if (amazonBullet) {
    hard = 500;
    soft = 200;
    size = bytes;
  } else if (key === 'listing_title') {
    if (weightedTitles.includes(p)) {
      hard = 60;
      size = weight(value, 2);
    } else hard = titles.get(p);
    if (['amazon','tiktok_shop'].includes(p)) soft = 80;
  } else if (p === 'xiaohongshu' && key === 'note_title') hard = 20;
  else if (p === 'shopify_dtc' && key === 'seo_title') hard = 70;
  else if (p === 'shopify_dtc' && key === 'meta_description') hard = 160;
  if (size > hard) emit('CL-05', key + ' platform cap', size, hard);
  else if (count > soft) emit('CL-05', key + ' soft target', count, soft, 'WARN');
}

function checkSlot(slot, pro, lock, report) {
  const spec = pro ? slot.image_spec : slot.platform_target_spec;
  const t = slot.typography;
  const requireField = (ok, key) => {
    if (!ok) report('QA-04', slot, key, key + ' missing or invalid', 'invalid', 'required');
  };
  for (const key of ['slot_id','primary_claim_id','primary_selling_point']) requireField(filled(slot[key]), key);
  requireField(['main_image','detail_page','cover'].includes(slot.slot_group), 'slot_group');
  requireField(/^BC-0[1-8]$/.test(slot.slot_concern_id), 'slot_concern_id');
  requireField(slot.echo_only === undefined || typeof slot.echo_only === 'boolean', 'echo_only');
  requireField(/^[1-9]\d*:[1-9]\d*$/.test(spec?.aspect_ratio) &&
    /^[1-9]\d*x[1-9]\d*$/.test(spec?.pixel_dimensions), pro ? 'image_spec' : 'platform_target_spec');
  requireField(['model-rendered','post-production'].includes(t?.render_mode) &&
    typeof t.in_image_text_explicit === 'boolean' && filled(t.main_headline) && overlays.every(k => typeof t[k] === 'string'), 'typography');
  if (!filled(slot.style_lock_id) || slot.style_lock_id !== lock)
    report('CL-08', slot, 'style_lock_id', 'Slot style lock', 'invalid', 'matching ID');
  if (!pro) return;
  requireField(['PNG','JPG'].includes(spec?.format) && Number.isFinite(spec.max_file_size_kb) &&
    spec.max_file_size_kb > 0 && spec.color_profile === 'sRGB' && Number.isFinite(spec.safe_area_pct) &&
    spec.safe_area_pct >= 0 && spec.safe_area_pct < 50 && filled(spec.background_rule) &&
    spec.first_route_engine === 'gflow', 'image_spec');
  requireField(['subject_placement','negative_space_zone','visual_cue'].every(k => filled(slot.composition?.[k])), 'composition');
  requireField(filled(slot.local_archive_path), 'local_archive_path');
}

function review(record, issues, report) {
  const r = object(record) ? record : {};
  const invalid = (key, expected) => report('CL-08', r, key, 'self_review.' + key, 'missing or inconsistent', expected);
  if (![0,1,2].includes(r.round)) invalid('round', '0..2');
  const scores = dimensions.map(k => r.dimensions?.[k]);
  if (!object(r.dimensions) || Object.keys(r.dimensions).length !== 5) invalid('dimensions', 5);
  scores.forEach((score, index) => {
    const key = dimensions[index];
    if (!Number.isFinite(score) || score < 80 || score > 100)
      report(key.slice(0,5), r.dimensions, key, key, Number.isFinite(score) ? score : 'invalid', '80..100');
  });
  if (!Number.isFinite(r.min_dimension_score) || !scores.every(Number.isFinite) || r.min_dimension_score !== Math.min(...scores))
    invalid('min_dimension_score', 'minimum score');
  if ((r.round > 0 || r.verdict !== 'PASS') &&
      (!Array.isArray(r.remediation_notes) || !r.remediation_notes.length || !r.remediation_notes.every(filled)))
    invalid('remediation_notes', 'nonempty notes');
  const errors = issues.filter(d => d.ruleId.startsWith('CL-') && d.severity === 'ERROR').length;
  if (r.copy_lint_errors !== errors) invalid('copy_lint_errors', errors);
  if (r.copy_lint_status !== (errors ? 'FAIL' : 'PASS')) invalid('copy_lint_status', errors ? 'FAIL' : 'PASS');
  const verdict = issues.some(d => d.severity === 'ERROR') ? (r.round === 2 ? 'BLOCKED' : 'REWRITE') : 'PASS';
  if (r.verdict !== verdict) invalid('verdict', verdict);
}

export function lint(input, file = '-') {
  const issues = [];
  const locations = new WeakMap();
  function report(ruleId, node, key, message, actual, limit, severity = 'ERROR') {
    const location = locations.get(node);
    const line = location?.keys.get(key) ?? location?.line ?? 1;
    issues.push({ ruleId, severity, slotId: location?.slotId ?? '-', file, line,
      location: file + ':' + line, actual, limit, message });
  }
  // Invalid UTF-8 decodes to U+FFFD, also prohibited by CL-01.
  const text = input.toString('utf8');
  if (forbidden.test(text)) {
    report('CL-01', null, '', 'Encoding or control character', 'present', 'none');
    issues[0].line = lines(text.slice(0, text.search(forbidden)));
    issues[0].location = file + ':' + issues[0].line;
  }
  const blocks = [...text.matchAll(/^\x60{3}json[ \t]*\r?\n([\s\S]*?)^\x60{3}[ \t]*\r?$/gim)];
  if (blocks.length > 1) throw new SyntaxError('Expected one JSON block');
  const source = blocks[0]?.[1] ?? text.replace(/^\ufeff/, '');
  let data;
  try {
    data = JSON.parse(source);
  } catch (error) {
    if (issues.length) return issues;
    throw error;
  }
  if (!object(data)) throw new SyntaxError('Expected a deliverable object');
  const h = data.header ?? data;
  if (!object(h)) throw new SyntaxError('Invalid header');
  const pro = h.mode === 'professional';
  const visual = pro || h.mode === 'standard';
  const group = pro ? 'execution_card' : 'storyboard_slot';
  const items = list(data[group + 's'] ?? data[group] ?? data.slots ?? []);
  const slots = items.filter(object);
  const lock = data.style_lock ?? h.style_lock;
  const record = data.self_review ?? h.self_review;

  // Track JSON keys in document order so repeated fields point at the right slot.
  let cursor = 0;
  let line = blocks.length ? lines(text.slice(0, blocks[0].index)) + 1 : 1;
  const keyPattern = /"(?:[^"\\]|\\.)*"\s*:/g;
  function visit(node, slotId = '-') {
    if (Array.isArray(node)) {
      for (const item of node) visit(item, slotId);
      return;
    }
    if (!object(node)) return;
    const loc = { keys: new Map(), line, slotId: filled(node.slot_id) ? node.slot_id : slotId };
    locations.set(node, loc);
    for (const [key, value] of Object.entries(node)) {
      const match = keyPattern.exec(source);
      if (match) {
        line += lines(source.slice(cursor, match.index)) - 1;
        cursor = match.index;
      }
      loc.keys.set(key, line);
      const emit = (id, ...args) => report(id, node, key, ...args);
      if (forbidden.test(key) || (typeof value === 'string' && forbidden.test(value)))
        emit('CL-01', 'Decoded control or invisible character', 'present', 'none');
      if (ceilings.has(key) || ['listing_title','note_title','seo_title','meta_description','primary_selling_point'].includes(key)) {
        for (const item of list(value)) checkCopy(key, item, h, emit);
      }
      visit(value, loc.slotId);
    }
    if (node.render_mode === 'model-rendered') {
      const explicit = Object.hasOwn(node, 'in_image_text_explicit') ? node.in_image_text_explicit : h.in_image_text_explicit;
      const fields = overlays.map(k => node[k]).filter(filled);
      const size = weight(fields.join(''), 2);
      const height = fields.reduce((sum, s) => sum + lines(s), 0);
      if (explicit !== true || size > 24 || height > 2)
        report('CL-06', node, 'render_mode', 'Use post-production', { explicit: explicit === true, size, height },
          { explicit: true, size: 24, height: 2 });
    }
  }
  visit(data);
  if (!visual && h.mode !== 'concise') report('CL-08', h, 'mode', 'Invalid mode', 'invalid', 'concise/standard/professional');
  for (const key of ['platform','language','schema_version'])
    if (!filled(h[key])) report('CL-08', h, key, key, 'missing', 'nonempty string');
  if ('in_image_text_explicit' in h && typeof h.in_image_text_explicit !== 'boolean')
    report('CL-08', h, 'in_image_text_explicit', 'Invalid opt-in', 'invalid', 'boolean');
  if (visual) {
    if (!slots.length || items.length !== slots.length || new Set(slots.map(s => s.slot_id)).size !== slots.length ||
        (h.slot_count !== undefined && h.slot_count !== slots.length))
      report('QA-04', data, group, 'Expected unique slots', slots.length, 'declared count >= 1');
    if (!filled(h.style_lock_id) || lock?.style_lock_id !== h.style_lock_id)
      report('CL-08', h, 'style_lock_id', 'Style lock', 'invalid', 'matching block');
    for (const slot of slots) checkSlot(slot, pro, h.style_lock_id, report);
  }
  compareSlots(slots, report);
  if (visual || record !== undefined) review(record, issues, report);
  return issues;
}

function files(path) {
  if (path === '-' || !statSync(path).isDirectory()) return [path];
  return readdirSync(path, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(json|md)$/i.test(entry.name))
    .map(entry => join(entry.parentPath, entry.name)).sort();
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const paths = args.filter(arg => arg !== '--json');
  try {
    if (paths.length !== 1 || paths[0].startsWith('--')) throw new Error('usage');
    const inputs = files(paths[0]);
    if (!inputs.length) throw new Error('empty directory');
    const issues = inputs.flatMap(file => lint(readFileSync(file === '-' ? 0 : file), file));
    if (json) console.log(JSON.stringify(issues));
    else for (const d of issues)
      console.log(d.location, d.severity, d.ruleId, d.slotId, d.message, JSON.stringify(d.actual), JSON.stringify(d.limit));
    process.exitCode = issues.some(d => d.severity === 'ERROR') ? 1 : 0;
  } catch {
    const message = 'Expected a readable JSON file, Markdown with one json fence, directory or -';
    console.error(json ? JSON.stringify([{ severity: 'ERROR', message }]) : 'ERROR ' + message);
    process.exitCode = 2;
  }
}
