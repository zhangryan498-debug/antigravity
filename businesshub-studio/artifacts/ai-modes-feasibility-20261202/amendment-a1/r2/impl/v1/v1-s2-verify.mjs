import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// Independent reader: never imports the finalizer and never writes evidence or Git state.
const project = fileURLToPath(new URL('../../../../../../', import.meta.url));
const root = 'businesshub-studio/';
const directory = 'artifacts/ai-modes-feasibility-20261202/amendment-a1/r2/impl/v1/';
const prefix = root + directory + 'v1-s2';
const manifestPath = root + directory + 'v1-s2-sources/artifact-sha256.txt';
const index = process.argv[2] === '--index';
const raw = (...args) => execFileSync('git', args, { cwd: project, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
const hash = bytes => createHash('sha256').update(bytes).digest('hex').toUpperCase();
const blob = path => raw('cat-file', 'blob', (index ? ':' : 'HEAD:') + path);
const files = raw(...(index ? ['ls-files', '--full-name'] : ['ls-tree', '-r', '--name-only', '--full-tree', 'HEAD'])).toString('utf8').trim().split('\n').filter(path => path.startsWith(prefix)).sort();
const manifestBytes = blob(manifestPath);
const rows = manifestBytes.toString('utf8').trim().split('\n').map(line => {
  assert.match(line, /^[A-F0-9]{64}  artifacts\//);
  return { hash: line.slice(0, 64), path: root + line.slice(66) };
});
assert.deepEqual(rows.map(row => row.path).sort(), files.filter(path => path !== manifestPath));
const patterns = [/\bsk-(?:sp-)?[A-Za-z0-9_-]{12,}\b/g, /\bAIza[A-Za-z0-9_-]{20,}\b/g, /\bBearer[ \t]+[A-Za-z0-9_.-]{16,}\b/g, /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g, /\bv1-ephemeral-[a-f\d]{48}\b/g, /\bAKIA[A-Z0-9]{16}\b/g];
const controls = ['sk' + '-' + 'a'.repeat(20), 'AIza' + 'a'.repeat(25), 'Bearer' + ' ' + 'a'.repeat(20), ['-----BEGIN', 'PRIVATE KEY-----'].join(' '), ['v1', 'ephemeral', 'a'.repeat(48)].join('-'), 'AKIA' + 'A'.repeat(16)];
for (let i = 0; i < patterns.length; i++) assert.equal([...controls[i].matchAll(patterns[i])].length, 1);
let hits = 0;
for (const path of files) {
  const bytes = blob(path);
  assert.ok(!bytes.includes(13), 'Evidence must be LF-normalized');
  assert.ok(bytes.equals(readFileSync(join(project, path.slice(root.length)))), 'Producer bytes differ from canonical blob');
  for (const pattern of patterns) hits += [...bytes.toString('utf8').matchAll(pattern)].length;
}
assert.equal(hits, 0, 'Secret scan failed; matched contents suppressed');
for (const row of rows) assert.equal(hash(blob(row.path)), row.hash, 'Canonical manifest mismatch');
const integrity = JSON.parse(blob(root + directory + 'v1-s2-integrity-checks.log').toString('utf8'));
assert.deepEqual(integrity.finalS2Scan, { files: files.length, patterns: patterns.length, hits: 0, coverage: files.map(path => path.slice(root.length)) });
const report = blob(root + directory + 'v1-s2-price-basis.md').toString('utf8');
assert.equal((report.match(/^## Fresh local check results$/gm) ?? []).length, 1);
assert.equal(raw('rev-parse', 'refs/heads/main').toString('utf8').trim(), '5aec9807c82cd0f7a8a75233091e959ab40afa84');
console.log(JSON.stringify({ basis: index ? 'raw staged Git Buffers' : 'raw frozen HEAD Git Buffers', files: files.length, manifestRows: rows.length, mismatches: 0, producerByteMismatches: 0, scanPatterns: patterns.length, scanControls: controls.length, secretHits: hits, resultsHeadings: 1 }));
for (const path of [directory + 'v1-s2-price-basis.md', directory + 'v1-s2-sources/official-excerpts.md', directory + 'v1-s2-check-results.json', directory + 'v1-s2-integrity-checks.log', manifestPath.slice(root.length)]) console.log(hash(blob(root + path)) + '  ' + path);
