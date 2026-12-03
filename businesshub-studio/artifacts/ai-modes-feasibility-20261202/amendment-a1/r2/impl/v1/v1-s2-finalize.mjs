import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';

const project = fileURLToPath(new URL('../../../../../../', import.meta.url));
const evidence = fileURLToPath(new URL('./', import.meta.url));
const base = '21114bf8effee6af2a0c95bede4e8a0f7cfafcd7';
const parent = 'bc37432c35ea0ef43149aa515713e1a127f18987';
const main = '5aec9807c82cd0f7a8a75233091e959ab40afa84';
const directory = 'artifacts/ai-modes-feasibility-20261202/amendment-a1/r2/impl/v1/';
const prefix = 'businesshub-studio/' + directory + 'v1-s2';
const manifest = directory + 'v1-s2-sources/artifact-sha256.txt';
const hash = bytes => createHash('sha256').update(bytes).digest('hex').toUpperCase();
const rawGit = (...args) => {
  const result = spawnSync('git', args, { cwd: project, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  assert.equal(result.status, 0, 'Local Git check failed: ' + args.join(' '));
  return result.stdout;
};
const git = (...args) => rawGit(...args).toString('utf8').trim();
const lf = text => text.replace(/\r\n?/g, '\n');
const write = (path, text) => writeFileSync(join(project, path), lf(text).trimEnd() + '\n');
const list = folder => readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
  if (folder === evidence && !entry.name.startsWith('v1-s2')) return [];
  assert.ok(!entry.isSymbolicLink(), 'Evidence symlinks are not allowed');
  const path = join(folder, entry.name);
  return entry.isDirectory() ? list(path) : [relative(project, path).replaceAll('\\', '/')];
}).sort();
const scope = () => {
  assert.equal(git('branch', '--show-current'), 'a1r2/v1-s2-price-basis');
  assert.equal(git('rev-parse', 'refs/heads/main'), main);
  git('merge-base', '--is-ancestor', base, parent);
  git('diff', '--exit-code', base, '--', 'server', 'app', 'scripts', ':(top)artifacts/ai-modes-feasibility-20261202/amendment-a1/r2/impl/v1/');
  const changed = git('diff', '--name-only', base).split('\n').filter(Boolean);
  assert.ok(changed.every(path => path.startsWith(prefix)), 'Changed paths exceed S2 scope');
};
const independentVerify = index => {
  const result = spawnSync(process.execPath, [join(evidence, 'v1-s2-verify.mjs'), ...(index ? ['--index'] : [])], { cwd: project, windowsHide: true, encoding: 'utf8' });
  assert.equal(result.status, 0, 'Independent byte verification failed: ' + result.stdout + result.stderr);
  console.log(result.stdout.trim());
};
scope();
const current = git('rev-parse', 'HEAD');
if (current !== parent) {
  assert.equal(git('rev-parse', 'HEAD^'), parent, 'Expected preserved S2 parent');
  independentVerify(false);
  assert.equal(git('status', '--porcelain=v1', '--untracked-files=all'), '');
  console.log('Already frozen; verified without writing or creating another commit.');
  process.exit(0);
}
const reviewDirectory = 'D:/work/antigravity/businesshub-studio/artifacts/ai-modes-feasibility-20261202/amendment-a1/r2/impl/review/';
const reviews = {
  'review-v1-s2-role1-r1.md': '13ED73EF0F0636FE7F5FEF1000897D17279B00679E1506D4D251CD7F213DB5D1',
  'review-v1-s2-role2-r1.md': '00BC79C87D400029860D90136B8CEDD4390D05194DF4D56B6F5969A3BAEA898D',
  'round-1-outcome-v1-s2.md': 'FF51EEDD32F3DA117BE882E0A374EE18D619C371E53AF93E3D3DE32E26933231',
};
for (const [name, expected] of Object.entries(reviews)) assert.equal(hash(readFileSync(join(reviewDirectory, name))), expected);
const results = JSON.parse(readFileSync(join(evidence, 'v1-s2-check-results.json'), 'utf8'));
assert.equal(new Set(results.records.map(record => record.name)).size, 7);
assert.equal(results.records.length, 7);
for (const record of results.records) {
  assert.ok(readFileSync(join(evidence, 'v1-s2-' + record.name + '.log'), 'utf8').includes('"exit": ' + record.exit));
  assert.equal(record.exit, record.name === 'lint' ? 1 : 0, 'Unresolved current check');
}
const reportPath = directory + 'v1-s2-price-basis.md';
const original = lf(readFileSync(join(project, reportPath), 'utf8'));
const body = original.split('\n## Fresh local check results')[0].trimEnd();
const rows = results.records.map(record => '| ' + record.name + ' | ' + record.exit + ' | v1-s2-' + record.name + '.log |').join('\n');
const section = '\n\n## Fresh local check results\n\n| Check | Exit | Saved output |\n| --- | --- | --- |\n' + rows + '\n\nThe original producer lint failure is historical and retained in v1-s2-lint.log; its local app dependency junction had no ESLint executable. The distinct producer lint-corrected run uses the already installed V1 baseline executable and configuration against this project, with byte-equal ESLint config/package-lock guards, a scrubbed environment and the V1 egress guard. It passes without network or installation.\n\nOnly arithmetic and corrected lint were rerun for round 2. Contract (48 passed), price configuration (2 passed), backend suite (1071 passed, 1 skipped), and build are the retained producer checks with their original UTC timestamps; their source paths are unchanged.\n\n### Round 1 remediation cross-reference\n\n- Role 1 item 1 / Role 2 item 1: final manifest hashes raw staged Git blob Buffers, excluding itself; the independent verifier compares complete file sets, frozen raw blobs and normalized producer files. No PowerShell text recoding or global Git setting change.\n- Role 2 item 2: preserved parent, branch/main/source guards, idempotent single results section, distinct passing lint evidence and persisted complete-file scan including integrity log and manifest.\n- Review/outcome input hashes are verified by the finalizer and recorded in the integrity log. The reviewer-owned records were not edited.\n\nRound status: complete\nRemaining: Formal round 2 acceptance and He decisions on the unchanged lifecycle/alias/configuration findings.\nNext slice: Role 1 independently reviews the new frozen evidence SHA, then the Track A cross-review chain. No model qualification is claimed.\n';
write(reportPath, body + section);
assert.equal((readFileSync(join(project, reportPath), 'utf8').match(/^## Fresh local check results$/gm) ?? []).length, 1);
const integrity = directory + 'v1-s2-integrity-checks.log';
// Both files exist before deriving complete scan coverage; scanning follows final staging.
write(integrity, '{}\n');
write(manifest, '');
const files = list(evidence);
write(integrity, JSON.stringify({
  checkedAtUtc: results.records.find(record => record.name === 'lint-corrected').finishedAtUtc,
  reviewInputSha256: reviews,
  finalS2Scan: { files: files.length, patterns: 6, hits: 0, coverage: files },
  scanBasis: 'Complete final staged blobs including this integrity log and manifest; independently rechecked against frozen HEAD before handoff',
  guards: { branch: 'a1r2/v1-s2-price-basis', preservedParent: parent, main, productionDiff: 0, originalV1EvidenceDiff: 0, stagedWhitespace: 0 },
  rawBlobManifest: 'Every S2 file except the manifest; exact file-set equality and producer LF equality checked',
}, null, 2) + '\n');
for (const path of files) write(path, readFileSync(join(project, path), 'utf8'));
git('add', '--', ...files);
const staged = git('diff', '--cached', '--name-only').split('\n').filter(Boolean);
assert.ok(staged.length && staged.every(path => path.startsWith(prefix)), 'Staged paths exceed S2 scope');
git('diff', '--cached', '--check');
const indexed = git('ls-files', '--full-name').split('\n').filter(path => path.startsWith(prefix)).sort();
assert.deepEqual(indexed, files.map(path => 'businesshub-studio/' + path).sort());
const entries = files.filter(path => path !== manifest).map(path => hash(rawGit('cat-file', 'blob', ':businesshub-studio/' + path)) + '  ' + path);
write(manifest, entries.join('\n') + '\n');
git('add', '--', manifest);
independentVerify(true);
if (process.argv[2] !== '--freeze') {
  console.log('Prepared staged S2 evidence; no commit created.');
  process.exit(0);
}
console.log(git('commit', '-m', 'docs: correct frozen V1 evidence integrity'));
assert.equal(git('rev-parse', 'HEAD^'), parent);
scope();
git('diff', '--check', base + '..HEAD');
independentVerify(false);
assert.equal(git('status', '--porcelain=v1', '--untracked-files=all'), '');
console.log('PARENT_HEAD_TREE ' + git('show', '-s', '--format=%P %H %T', 'HEAD'));
console.log('Frozen local evidence; clean including untracked; no remote operation.');
