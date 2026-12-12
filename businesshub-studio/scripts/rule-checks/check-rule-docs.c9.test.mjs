import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync, execFileSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const project = resolve(here, '../..');
const mapPath = 'knowledge-base/02-Architecture/repo-and-branch-map.md';

test('C9 reports an Outside Git row whose path is tracked', () => {
  const repo = mkdtempSync(join(tmpdir(), 'c9-map-status-'));
  try {
    const root = join(repo, 'businesshub-studio');
    const map = join(root, mapPath);
    mkdirSync(dirname(map), { recursive: true });
    const lines = readFileSync(join(project, mapPath), 'utf8').split(/\r?\n/);
    const row = lines.findIndex(line => line.startsWith('| `D:\\work\\antigravity\\businesshub-studio\\.worktrees\\` |'));
    assert.notEqual(row, -1, 'first map row must exist');
    const cells = lines[row].split('|');
    cells[1] = ' `D:\\work\\antigravity\\businesshub-studio\\tracked.txt` ';
    cells[2] = ' Outside Git ';
    lines[row] = cells.join('|');
    writeFileSync(map, lines.join('\n'));
    writeFileSync(join(root, 'tracked.txt'), 'tracked\n');
    execFileSync('git', ['init', '-q', repo]);
    execFileSync('git', ['-C', repo, 'add', 'businesshub-studio/tracked.txt']);
    const child = spawnSync(process.execPath, [join(here, 'check-rule-docs.mjs'), 'c9', '--root', root], { encoding: 'utf8' });
    const output = (child.stdout ?? '') + (child.stderr ?? '');
    console.log(`C9 child exit: ${child.status}\nC9 child output:\n${output}`);
    assert.ifError(child.error);
    assert.equal(child.status, 1, output);
    assert.match(output, new RegExp(`repo-and-branch-map\\.md:${row + 1}(?::|\\b)`));
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
