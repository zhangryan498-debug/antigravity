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
const copyFields = new Set([...ceilings.keys(), 'listing_title', 'note_title', 'seo_title',
  'meta_description', 'primary_selling_point']);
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

function checkCopy(key, value, language, p, emit) {
  if (typeof value !== 'string') return emit('CL-08', 'Copy type', typeof value, 'string');
  if (/^ | $|\t|^\n\n/m.test(value) || (!value.includes('\n') && value.includes('  ')))
    emit('CL-02', 'Whitespace violation', 'present', 'none');
  if (marker.test(value)) emit('CL-03', 'Template marker', 'present', 'none');
  if (sensitive.test(value)) emit('CL-09', 'Credential or local path', 'present', 'none');
  const count = [...value].length;
  const bytes = Buffer.byteLength(value);
  const amazonBullet = p === 'amazon' && key === 'listing_bullet';
  if (ceilings.has(key) && !amazonBullet) {
    const [zh,en,maxBytes,maxLines] = ceilings.get(key);
    for (const [unit, actual, limit] of [
      ['characters',count,language === 'zh-CN' ? zh : en],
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

function validLock(lock, id) {
  const hasText = (block, ...keys) => object(block) && keys.every(key => filled(block[key]));
  const palette = lock?.color_palette;
  return filled(id) && lock?.style_lock_id === id && lock.first_route_image_engine === 'gflow' &&
    hasText(palette, 'background_rule') &&
    ['primary_hex','secondary_hex','accent_hex'].every(key => filled(palette[key]) && /^#[0-9a-f]{6}$/i.test(palette[key])) &&
    hasText(lock.lighting_profile, 'direction', 'color_temp_k', 'shadow_style') &&
    hasText(lock.camera_profile, 'focal_length_mm', 'angle_rule', 'depth_of_field') &&
    ['approved_surfaces','forbidden_elements'].every(key => {
      const items = lock.surface_and_props?.[key];
      return Array.isArray(items) && items.length > 0 && items.every(filled);
    }) &&
    hasText(lock.typography_system, 'primary_font', 'hierarchy_ratio', 'min_contrast_ratio') &&
    Number.isFinite(lock.safe_area_pct) && lock.safe_area_pct >= 0 && lock.safe_area_pct < 50;
}

function checkSlot(slot, pro, lock, report) {
  const spec = pro ? slot.image_spec : slot.platform_target_spec;
  const t = slot.typography;
  const requireField = (ok, key) => {
    if (!ok) report('QA-04', slot, key, key + ' missing or invalid', 'invalid', 'required');
  };
  for (const key of ['slot_id','primary_claim_id','primary_selling_point']) requireField(filled(slot[key]), key);
  requireField(['main_image','detail_page','cover'].includes(slot.slot_group), 'slot_group');
  requireField(typeof slot.slot_concern_id === 'string' && /^BC-0[1-8]$/.test(slot.slot_concern_id), 'slot_concern_id');
  requireField(slot.echo_only === undefined || typeof slot.echo_only === 'boolean', 'echo_only');
  requireField(typeof spec?.aspect_ratio === 'string' && /^[1-9]\d*:[1-9]\d*$/.test(spec.aspect_ratio) &&
    typeof spec.pixel_dimensions === 'string' && /^[1-9]\d*x[1-9]\d*$/.test(spec.pixel_dimensions),
    pro ? 'image_spec' : 'platform_target_spec');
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
      (!Array.isArray(r.remediation_notes) || !r.remediation_notes.every(filled) ||
       (r.verdict !== 'PASS' && !r.remediation_notes.length)))
    invalid('remediation_notes', 'notes array, nonempty for failed reviews');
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
  const data = JSON.parse(source);
  if (!object(data)) throw new SyntaxError('Expected a deliverable object');
  const h = data.header ?? data;
  if (!object(h)) throw new SyntaxError('Invalid header');
  const platform = filled(h.platform) && h.platform === h.platform.trim() &&
    !/[\r\n\u2028\u2029]/.test(h.platform) ? h.platform : undefined;
  const pro = h.mode === 'professional';
  const visual = pro || h.mode === 'standard';
  const lock = data.style_lock ?? h.style_lock;
  const record = data.self_review ?? h.self_review;

  // Consume keys and values in source order, including individual array elements.
  let cursor = 0;
  let line = blocks.length ? lines(text.slice(0, blocks[0].index)) + 1 : 1;
  const tokenPattern = /"(?:[^"\\]|\\.)*"|[{}[\]]|[-+.\w]+/g;
  function nextToken() {
    const match = tokenPattern.exec(source);
    line += lines(source.slice(cursor, match.index)) - 1;
    cursor = tokenPattern.lastIndex;
    return match[0];
  }
  function visit(node, slotId = '-', copyKey) {
    const array = Array.isArray(node);
    const loc = { keys: new Map(), line, slotId: filled(node.slot_id) ? node.slot_id : slotId };
    locations.set(node, loc);
    let index = 0;
    for (let token = nextToken(); token !== '}' && token !== ']'; token = nextToken()) {
      const key = array ? index++ : JSON.parse(token);
      if (!array) {
        if (loc.keys.has(key)) throw new SyntaxError('Duplicate JSON key');
        const start = nextToken();
        // JSON.parse keeps the last duplicate, which can change the container type.
        if ((start === '{') !== object(node[key]) || (start === '[') !== Array.isArray(node[key]))
          throw new SyntaxError('Ambiguous JSON value');
      }
      loc.keys.set(key, line);
      const value = node[key];
      const emit = (id, ...args) => report(id, node, key, ...args);
      if (forbidden.test(key) || (typeof value === 'string' && forbidden.test(value)))
        emit('CL-01', 'Decoded control or invisible character', 'present', 'none');
      const field = array ? copyKey : key;
      if (copyFields.has(field) && (array || !Array.isArray(value)))
        checkCopy(field, value, h.language, platform, emit);
      if (object(value) || Array.isArray(value)) visit(value, loc.slotId, field);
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
  nextToken();
  visit(data);
  if (!visual && h.mode !== 'concise') report('CL-08', h, 'mode', 'Invalid mode', 'invalid', 'concise/standard/professional');
  for (const key of ['platform','language','schema_version'])
    if (!filled(h[key])) report('CL-08', h, key, key, 'missing', 'nonempty string');
  if (filled(h.platform) && !platform)
    report('CL-08', h, 'platform', 'Invalid platform ID', 'invalid', 'single line without outer whitespace');
  if ('in_image_text_explicit' in h && typeof h.in_image_text_explicit !== 'boolean')
    report('CL-08', h, 'in_image_text_explicit', 'Invalid opt-in', 'invalid', 'boolean');
  function checkGroup(group, card, fallback) {
    const key = group + 's';
    const items = list(data[key] ?? data[group] ?? fallback ?? []);
    const slots = items.filter(object);
    const byId = new Map(slots.map(s => [s.slot_id, s]));
    if (visual) {
      if (!slots.length || items.length !== slots.length || byId.size !== slots.length ||
          (h.slot_count !== undefined && h.slot_count !== slots.length))
        report('QA-04', data, key, 'Expected unique slots', slots.length, 'declared count >= 1');
      for (const slot of slots) {
        checkSlot(slot, card, h.style_lock_id, report);
        if (card && Number.isFinite(lock?.safe_area_pct) && slot.image_spec?.safe_area_pct !== lock.safe_area_pct)
          report('CL-08', slot.image_spec ?? slot, 'safe_area_pct', 'Safe area differs from style lock', 'mismatch', lock.safe_area_pct);
      }
    }
    compareSlots(slots, report);
    return byId;
  }
  if (visual && !validLock(lock, h.style_lock_id))
    report('CL-08', h, 'style_lock_id', 'Style lock', 'invalid', 'complete matching block');
  const storyboard = checkGroup('storyboard_slot', false, data.slots);
  if (pro) {
    const cards = checkGroup('execution_card', true);
    if (cards.size !== storyboard.size || [...cards.keys()].some(id => !storyboard.has(id)))
      report('QA-04', data, 'execution_cards', 'Card and storyboard IDs', 'mismatch', 'one card per slot');
    for (const [id, card] of cards) {
      const slot = storyboard.get(id);
      if (!slot) continue;
      if (card.primary_claim_id !== slot.primary_claim_id)
        report('QA-04', card, 'primary_claim_id', 'Primary claim differs from storyboard', 'mismatch', 'matching claim');
      for (const field of ['aspect_ratio', 'pixel_dimensions'])
        if (card.image_spec?.[field] !== slot.platform_target_spec?.[field])
          report('QA-04', card.image_spec ?? card, field, field + ' differs from storyboard', 'mismatch', 'matching target');
    }
  }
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
