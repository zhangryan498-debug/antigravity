import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const cli = fileURLToPath(new URL('./check-rule-docs.mjs', import.meta.url));
const names = ['project-operating-rules.md', 'audit-2026-12-10-tools-prompts-constraints.md'];
const admissions = 'knowledge-base/06-Operations/tool-admissions.md';
const table = '| Date | Name and source (pinned commit/tag) | Development mature: evidence | No negative impact: evidence | Decision | Installed where | Reviewer |\n|---|---|---|---|---|---|---|\n';
const realRow = readFileSync(new URL('../../knowledge-base/06-Operations/tool-admissions.md', import.meta.url), 'utf8').split(/\r?\n/).find(line => line.startsWith('| 2026-12-10 | [EDB PostgreSQL'));
assert.ok(realRow, 'expected real EDB admission fixture');
const real = realRow + '\n';
const placeholder = '| 2026-12-10 | (none assessed in this run) | - | - | - | - | - |\n';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'rule-c1-c4b-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
function put(root, path, content = 'canonical document\n') {
  const target = join(root, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}
function check(root, name, expected) {
  const child = spawnSync(process.execPath, [cli, name, '--root', root], { encoding: 'utf8' });
  assert.ifError(child.error);
  assert.equal(child.status, expected, child.stdout + child.stderr);
}
function canonical(root) {
  for (const name of names) put(root, `docs/operations/${name}`);
}

test('C1 accepts both canonical documents without KB copies', t => {
  const root = fixture(t);
  canonical(root);
  check(root, 'c1', 0);
});
for (const name of names) {
  test(`C1 rejects missing canonical ${name}`, t => {
    const root = fixture(t);
    for (const other of names.filter(item => item !== name)) put(root, `docs/operations/${other}`);
    check(root, 'c1', 1);
  });
  test(`C1 rejects reintroduced KB copy ${name}`, t => {
    const root = fixture(t);
    canonical(root);
    put(root, `knowledge-base/06-Operations/${name}`);
    check(root, 'c1', 1);
  });
}
test('C4b accepts real admission records', t => {
  const root = fixture(t);
  put(root, admissions, table + real);
  check(root, 'c4b', 0);
});
test('C4b rejects former TA3 placeholder alongside a real record', t => {
  const root = fixture(t);
  put(root, admissions, table + placeholder + real);
  check(root, 'c4b', 1);
});

test('C4b rejects incomplete synthetic admission alongside a real record', t => {
  const root = fixture(t);
  const row = '| 2026-12-11 | Example v1 | - | - | - | - | Reviewer |\n';
  put(root, admissions, table + real + row);
  const child = spawnSync(process.execPath, [cli, 'c4b', '--root', root], { encoding: 'utf8' });
  assert.ifError(child.error);
  const output = child.stdout + child.stderr;
  assert.equal(child.status, 1, output);
  assert.ok(output.includes(`${admissions}:4:`), output);
});
