import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lint, weight } from './lint-copy-deliverable.mjs';

const base = { mode: 'concise', platform: 'jd', schema_version: '1', language: 'en' };
const check = data => lint(JSON.stringify({ ...base, ...data }));
const has = (data, id) => assert.ok(check(data).some(d => d.ruleId === id), id);
const pass = data => assert.deepEqual(check(data), []);

const run = (input, ...args) => spawnSync(process.execPath,
  [fileURLToPath(new URL('./lint-copy-deliverable.mjs', import.meta.url)), ...args, '-'],
  { input, encoding: 'utf8' });

function pack(pro = false) {
  const spec = { aspect_ratio: '1:1', pixel_dimensions: '1200x1200' };
  const slot = {
    slot_id: 'A', slot_group: 'main_image', slot_concern_id: 'BC-01',
    primary_claim_id: 'C1', primary_selling_point: '3秒速热不等待', style_lock_id: 'L',
    typography: { render_mode: 'post-production', in_image_text_explicit: false,
      main_headline: '速热', main_subheadline: '随时畅饮', badge_tag: '新品', cta_label: '' },
  };
  if (pro) {
    slot.image_spec = { ...spec, format: 'PNG', max_file_size_kb: 1500, color_profile: 'sRGB',
      safe_area_pct: 10, background_rule: 'white', first_route_engine: 'gflow' };
    slot.composition = { subject_placement: 'right', negative_space_zone: 'left', visual_cue: 'steam' };
    slot.local_archive_path = 'D:/assets/photo.png';
  } else slot.platform_target_spec = spec;
  return { ...base, language: 'zh-CN', mode: pro ? 'professional' : 'standard',
    storyboard_slots: pro ? pack().storyboard_slots : [slot],
    ...(pro ? { execution_cards: [slot] } : {}),
    style_lock_id: 'L', style_lock: {
      style_lock_id: 'L', first_route_image_engine: 'gflow',
      color_palette: { primary_hex: '#1F2937', secondary_hex: '#F3F4F6', accent_hex: '#D97706', background_rule: 'white' },
      lighting_profile: { direction: 'top left', color_temp_k: '5200K-5600K', shadow_style: 'soft' },
      camera_profile: { focal_length_mm: '50mm', angle_rule: 'eye level', depth_of_field: 'deep' },
      surface_and_props: { approved_surfaces: ['stone'], forbidden_elements: ['watermarks'] },
      typography_system: { primary_font: 'Inter', hierarchy_ratio: '1:0.55:0.40', min_contrast_ratio: '4.5:1' },
      safe_area_pct: 10,
    },
    self_review: { round: 0, copy_lint_status: 'PASS', copy_lint_errors: 0,
      dimensions: { 'QA-01_conversion_logic': 80, 'QA-02_visual_hierarchy': 90,
        'QA-03_consistency': 90, 'QA-04_executability': 90, 'QA-05_platform_rule_hygiene': 90 },
      min_dimension_score: 80, verdict: 'PASS', remediation_notes: [] } };
}

test('CL-01 rejects raw and escaped controls, BOM, invalid UTF-8 and invisible characters', () => {
  for (const c of ['\r', '\t', '\0', '\u200b', '\u200c', '\u200d', '\ufeff', '\ufffd'])
    has({ detail_body: 'a' + c }, 'CL-01');
  for (const prefix of ['\ufeff', '\r\n'])
    assert.equal(lint(prefix + JSON.stringify(base))[0].ruleId, 'CL-01');
  const corrupt = Buffer.concat([Buffer.from('{"note":"'), Buffer.from([255]), Buffer.from('"}')]);
  assert.equal(lint(corrupt)[0].ruleId, 'CL-01');
  assert.equal(run(Buffer.from([255])).status, 2);
});

test('CL-02 whitespace and CL-03 template markers', () => {
  pass({ detail_body: 'one\n\ntwo' });
  for (const detail_body of [' a', 'a \nb', 'a  b', 'a\tb', 'a\n\n\nb']) has({ detail_body }, 'CL-02');
  for (const badge_tag of ['Todo','tbd','FixMe','XXX','Lorem ipsum','{{a}}','[[b]]',
    '<INSERT_a>','[placeholder]','待补充','待定','占位符','示例文案','测试文案']) has({ badge_tag }, 'CL-03');
});

test('CL-04 enforces code points, bytes and lines', () => {
  for (const [key, zh, en] of [
    ['main_headline',12,32], ['main_subheadline',18,56], ['badge_tag',6,18],
    ['detail_section_heading',16,48], ['detail_body',80,240], ['listing_bullet',60,200],
    ['cta_label',8,24], ['cover_overlay',12,30],
  ]) {
    for (const [language, value] of [['zh-CN','水'.repeat(zh)], ['en','a'.repeat(en)]]) {
      pass({ language, [key]: value });
      has({ language, [key]: value + 'a' }, 'CL-04');
    }
  }
  pass({ language: 'zh-CN', main_headline: '😀'.repeat(12) });
  has({ main_headline: '😀'.repeat(13) }, 'CL-04');
  has({ cta_label: 'a\nb' }, 'CL-04');
});

test('CL-05 platform ceilings and mobile soft targets', () => {
  for (const platform of ['taobao_tmall','pdd','douyin_shop','wechat_shop']) {
    pass({ platform, listing_title: '水'.repeat(30) });
    has({ platform, listing_title: '水'.repeat(30) + 'a' }, 'CL-05');
  }
  for (const [platform, cap, key = 'listing_title'] of [
    ['jd',45], ['xiaohongshu',20,'note_title'], ['amazon',200], ['tiktok_shop',255],
    ['shopify_dtc',70,'seo_title'], ['shopify_dtc',160,'meta_description'], ['temu',120], ['shopee_lazada',120],
  ]) {
    const field = n => check({ platform, [key]: 'a'.repeat(n) }).map(d => d.severity);
    assert.deepEqual(field(cap), ['amazon','tiktok_shop'].includes(platform) ? ['WARN'] : []);
    assert.deepEqual(field(cap + 1), ['ERROR']);
  }
});

test('CL-05 replaces CL-04 for each Amazon bullet only', () => {
  const bullet = 'a'.repeat(500);
  const amazon = listing_bullet => check({ platform: 'amazon', listing_bullet }).map(d => [d.ruleId,d.severity]);
  assert.deepEqual(amazon(['水'.repeat(166), bullet]), [['CL-05','WARN']]);
  assert.deepEqual(amazon(bullet + 'a'), [['CL-05','ERROR']]);
  has({ listing_bullet: bullet }, 'CL-04');
});

test('CL-06 explicit slot override, mixed weight and combined lines', () => {
  const typography = { render_mode: 'model-rendered', main_headline: '2026新款 Pro MAX', badge_tag: '12345678' };
  assert.equal(weight(typography.main_headline, 2), 16);
  has({ typography }, 'CL-06');
  const data = { typography, in_image_text_explicit: true };
  pass(data);
  typography.in_image_text_explicit = false;
  has(data, 'CL-06');
  typography.in_image_text_explicit = true;
  typography.badge_tag += '9';
  has(data, 'CL-06');
  typography.badge_tag = '1';
  typography.cta_label = '2';
  has(data, 'CL-06');
});

test('CL-07 normalized headline, main-only concern, Han bigrams and exact Jaccard threshold', () => {
  const data = pack();
  const [a] = data.storyboard_slots;
  const b = { ...structuredClone(a), slot_id: 'B', slot_group: 'detail_page', primary_claim_id: 'C2',
    primary_selling_point: '3秒速热' };
  data.storyboard_slots.push(b);
  a.typography.main_headline = 'Ａ！速热';
  b.typography.main_headline = 'a速热';
  has(data, 'CL-07');
  b.typography.main_headline = '材质';
  pass(data);
  b.slot_group = 'main_image';
  has(data, 'CL-07');
  b.slot_group = 'detail_page';
  b.primary_selling_point = '3秒速热不等待 升级版';
  has(data, 'CL-07');
  a.primary_selling_point = 'a b c d e f g h i j';
  b.primary_selling_point = 'a b c d e f g';
  has(data, 'CL-07');
  b.primary_selling_point = 'a b c d e f';
  pass(data);
  assert.equal(weight('3秒速热 Pro', 3), 14);
  a.primary_selling_point = b.primary_selling_point = '3秒速热 Pro!!!!';
  Object.assign(b, { echo_only: true, echo_claim_ids: ['C1'] });
  pass(data);
  b.primary_selling_point += '!';
  has(data, 'CL-07');
  b.primary_selling_point = '3秒速热 Pro';
  b.echo_claim_ids = ['C3'];
  has(data, 'CL-07');
});

test('CL-08 and QA-04 require the mode-specific single-image schema', () => {
  for (const pro of [false,true]) {
    const data = pack(pro);
    pass(data);
    has({ ...data, style_lock_id: '' }, 'CL-08');
    has({ ...data, self_review: {} }, 'CL-08');
    const [slot] = data.execution_cards ?? data.storyboard_slots;
    slot.style_lock_id = 'wrong';
    has(data, 'CL-08');
    slot.style_lock_id = 'L';
    if (pro) {
      has({ ...data, execution_cards: [{ ...slot, composition: {} }] }, 'QA-04');
      slot.platform_target_spec = slot.image_spec;
      delete slot.image_spec;
    } else {
      slot.image_spec = slot.platform_target_spec;
      delete slot.platform_target_spec;
    }
    has(data, 'QA-04');
  }
  for (const key of Object.keys(base)) has({ [key]: '' }, 'CL-08');
});

test('QA-01 through QA-05 fail individually and round two blocks delivery', () => {
  for (const key of Object.keys(pack().self_review.dimensions)) {
    const data = pack();
    const review = data.self_review;
    review.dimensions[key] = 79;
    review.min_dimension_score = 79;
    has(data, key.slice(0,5));
    review.round = 2;
    assert.ok(check(data).some(d => d.limit === 'BLOCKED'));
  }
  const data = pack();
  data.self_review.round = 2;
  data.listing_title = 'a'.repeat(46);
  assert.ok(check(data).some(d => d.limit === 'BLOCKED'));
});

test('CL-09 scans copy only and never prints matched values', () => {
  for (const detail_body of ['D:/test','c:\\test','\\\\share','/Users/me','/home/me',
    'sk-demo','ghp_demo','AIzaDemo','Bearer demo']) {
    has({ detail_body }, 'CL-09');
    assert.ok(!JSON.stringify(check({ detail_body })).includes(detail_body));
    pass({ local_archive_path: detail_body });
  }
});

test('CLI text, JSON, Markdown, line location and exits', () => {
  const warn = run(JSON.stringify({ ...base, platform: 'amazon', listing_bullet: 'a'.repeat(201) }));
  assert.equal(warn.status, 0);
  assert.match(warn.stdout, /WARN/);
  const fence = '\x60'.repeat(3);
  const bad = run(fence + 'json\n' + JSON.stringify({ ...base, badge_tag: 'TODO' }, null, 2) + '\n' + fence, '--json');
  assert.equal(bad.status, 1);
  const [issue] = JSON.parse(bad.stdout);
  assert.equal(issue.severity, 'ERROR');
  assert.equal(issue.line, 7);
  assert.equal(run('{').status, 2);
});

test('Malformed slot lists, invalid hierarchy and stale self-review fail closed', () => {
  const data = pack();
  const [slot] = data.storyboard_slots;
  has({ ...data, storyboard_slots: [slot, null] }, 'QA-04');
  has({ ...data, storyboard_slots: [{ ...slot, typography: { ...slot.typography, main_headline: '' } }] }, 'QA-04');
  has({ ...data, self_review: { ...data.self_review, copy_lint_errors: 1 } }, 'CL-08');
  has({ ...data, self_review: { ...data.self_review, round: 3 } }, 'CL-08');
  has({ ...data, self_review: { ...data.self_review, min_dimension_score: 99 } }, 'CL-08');
  has({ ...data, self_review: { ...data.self_review, dimensions: { ...data.self_review.dimensions, extra: 90 } } }, 'CL-08');
  has({ ...data, self_review: { ...data.self_review, dimensions: { ...data.self_review.dimensions, 'QA-01_conversion_logic': {} } } }, 'QA-01');
});

function expectCli(data, ...rules) {
  const input = typeof data === 'string' ? data : JSON.stringify({ ...base, ...data });
  const result = run(input, '--json');
  assert.equal(result.status, rules.length ? 1 : 0, result.stderr || result.stdout);
  const issues = JSON.parse(result.stdout);
  for (const id of rules)
    assert.ok(issues.some(d => d.ruleId === id && d.severity === 'ERROR'), id);
  return issues;
}

for (const [name, value, rules] of [
  ['zero width', 'a\u200bb', ['CL-01']],
  ['tab', 'a\tb', ['CL-01', 'CL-02']],
]) {
  for (const [shape, listing_bullet] of [['scalar', value], ['array', ['ok', value]]])
    test('Decoded ' + name + ' in ' + shape, () => {
      expectCli(JSON.stringify({ ...base, listing_bullet }).replace('\u200b', '\\u200b'), ...rules);
    });
}

test('CL-02 counts leading blank lines', () => {
  expectCli({ detail_body: '\na' });
  expectCli({ detail_body: '\n\na' }, 'CL-02');
});

for (const pro of [false, true]) {
  const data = pack(pro);
  test(data.mode + ' requires a complete style lock', () => {
    expectCli(data);
    expectCli({ ...data, style_lock: { style_lock_id: 'L' } }, 'CL-08');
  });
}

function pairs() {
  const data = pack(true);
  for (const slots of [data.storyboard_slots, data.execution_cards]) {
    const b = structuredClone(slots[0]);
    Object.assign(b, { slot_id: 'B', slot_concern_id: 'BC-02', primary_claim_id: 'C2',
      primary_selling_point: 'Durable steel' });
    b.typography.main_headline = 'Steel';
    slots.push(b);
  }
  data.execution_cards.reverse();
  return data;
}

test('Professional pairs match by ID across reversed order without self-comparison', () => {
  expectCli(pairs());
});

for (const group of ['storyboard_slots', 'execution_cards']) {
  for (const field of ['slot_concern_id', 'aspect_ratio', 'pixel_dimensions'])
    test(group + ' rejects a singleton array for ' + field, () => {
      const data = pack(group === 'execution_cards');
      const slot = data[group][0];
      const target = field === 'slot_concern_id' ? slot : slot.platform_target_spec ?? slot.image_spec;
      target[field] = [target[field]];
      expectCli(data, 'QA-04');
    });

  test(group + ' rejects duplicate scalar main-image concerns', () => {
    const data = pairs();
    data[group][1].slot_concern_id = data[group][0].slot_concern_id;
    expectCli(data, 'CL-07');
  });
}

test('Standard duplicate concern cannot hide inside a singleton array', () => {
  const data = pack();
  data.storyboard_slots = pairs().storyboard_slots;
  data.storyboard_slots[1].slot_concern_id = ['BC-01'];
  expectCli(data, 'QA-04');
});

test('Reversed cards must retain the primary claim for each slot_id', () => {
  const data = pairs();
  const [b, a] = data.execution_cards;
  [a.primary_claim_id, b.primary_claim_id] = [b.primary_claim_id, a.primary_claim_id];
  expectCli(data, 'QA-04');
});

for (const [field, value] of [['aspect_ratio', '4:5'], ['pixel_dimensions', '800x800']])
  test('Reversed cards must match ' + field + ' by slot_id', () => {
    const data = pairs();
    data.execution_cards[0].image_spec[field] = value;
    expectCli(data, 'QA-04');
  });

test('Reversed cards match distinct target specs by slot_id', () => {
  const data = pairs();
  const target = { aspect_ratio: '4:5', pixel_dimensions: '800x1000' };
  Object.assign(data.storyboard_slots[1].platform_target_spec, target);
  Object.assign(data.execution_cards[0].image_spec, target);
  expectCli(data);
});

for (const pct of [1, 12, 10])
  test('Professional safe area locked at 10 with card value ' + pct, () => {
    const data = pack(true);
    data.execution_cards[0].image_spec.safe_area_pct = pct;
    if (pct === 10) expectCli(data);
    else expectCli(data, 'CL-08');
  });

test('Professional storyboard lock must match', () => {
  const data = pack(true);
  data.storyboard_slots[0].style_lock_id = 'wrong';
  expectCli(data, 'CL-08');
});

test('Professional storyboard B cannot match card A', () => {
  const data = pack(true);
  data.storyboard_slots[0].slot_id = 'B';
  expectCli(data, 'QA-04');
});

for (const group of ['storyboard_slots', 'execution_cards']) {
  test(group + ' requires unique IDs', () => {
    const data = pairs();
    data[group][1].slot_id = data[group][0].slot_id;
    expectCli(data, 'QA-04');
  });
  test(group + ' checks duplicate headlines independently', () => {
    const data = pairs();
    const [a, b] = data[group];
    b.typography.main_headline = a.typography.main_headline;
    expectCli(data, 'CL-07');
  });
}

test('Professional storyboard requires its own target spec even with a valid card', () => {
  const data = pack(true);
  const [slot] = data.storyboard_slots;
  slot.image_spec = data.execution_cards[0].image_spec;
  delete slot.platform_target_spec;
  expectCli(data, 'QA-04');
});

test('Round one PASS requires remediation_notes', () => {
  const data = pack();
  data.self_review.round = 1;
  delete data.self_review.remediation_notes;
  expectCli(data, 'CL-08');
});

for (const notes of [[], ['Adjusted heading']])
  test('Round one PASS accepts ' + notes.length + ' notes', () => {
    const data = pack();
    Object.assign(data.self_review, { round: 1, remediation_notes: notes });
    expectCli(data);
  });

for (const platform of ['jd', 'jd\n', ' jd', 'jd '])
  test('Platform ID ' + JSON.stringify(platform) + ' with 46 characters', () => {
    expectCli({ platform, listing_title: 'a'.repeat(46) }, platform === 'jd' ? 'CL-05' : 'CL-08');
  });

test('Parseable CRLF JSON triggers CL-01', () => {
  expectCli('{\r\n' + JSON.stringify(base).slice(1), 'CL-01');
});

test('Unparseable CRLF JSON retains exit 2', () => {
  assert.equal(run('{\r\n', '--json').status, 2);
});

for (const markdown of [false, true])
  test('CL-03 points to the array value in ' + (markdown ? 'Markdown' : 'JSON'), () => {
    const json = JSON.stringify({ ...base, listing_bullet: ['a', 'TODO'] }, null, 2);
    const fence = '\x60'.repeat(3);
    const input = markdown ? fence + 'json\n' + json + '\n' + fence : json;
    const issue = expectCli(input, 'CL-03').find(d => d.ruleId === 'CL-03');
    const line = markdown ? 9 : 8;
    assert.deepEqual([issue.line, issue.location], [line, '-:' + line]);
  });

test('CL-01 checks nested metadata arrays independently of copy rules', () => {
  has({ metadata: [['a\u200b']] }, 'CL-01');
});

test('CL-08 rejects incomplete nested lock fields and invalid safe areas', () => {
  const data = pack();
  for (const [key, block] of Object.entries(data.style_lock)) {
    if (typeof block !== 'object') continue;
    for (const field of Object.keys(block)) {
      const incomplete = structuredClone(data);
      delete incomplete.style_lock[key][field];
      has(incomplete, 'CL-08');
    }
  }
  for (const safe_area_pct of [-1, 50, '10'])
    has({ ...data, style_lock: { ...data.style_lock, safe_area_pct } }, 'CL-08');
});

test('Professional requires both representations', () => {
  for (const key of ['storyboard_slots', 'execution_cards']) {
    const data = pack(true);
    delete data[key];
    has(data, 'QA-04');
  }
});

test('Array locations survive escaped delimiters, nested objects and numeric keys', () => {
  const data = { ...base, metadata: ['":[]{},', { flag: false }, null, -1.2e-8],
    listing_bullet: ['ok', 'TODO'] };
  const input = JSON.stringify(data, null, 2).replace('{', '{"42": {},');
  const issue = lint(input).find(d => d.ruleId === 'CL-03');
  assert.equal(issue.line, input.split('\n').findIndex(s => s.includes('TODO')) + 1);
});

test('Ambiguous duplicate JSON keys cannot misattribute diagnostics', () => {
  assert.throws(() => lint('{"note":1,"note":{}}'), SyntaxError);
});
