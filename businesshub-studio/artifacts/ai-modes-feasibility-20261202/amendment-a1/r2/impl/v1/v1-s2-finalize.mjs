import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
const project = fileURLToPath(new URL('../../../../../../', import.meta.url));
const evidence = fileURLToPath(new URL('./', import.meta.url));
const base = '21114bf8effee6af2a0c95bede4e8a0f7cfafcd7';
const prefix = 'businesshub-studio/artifacts/ai-modes-feasibility-20261202/amendment-a1/r2/impl/v1/v1-s2';
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex').toUpperCase();
const git = (...args) => {
  const result = spawnSync('git', args, { cwd: project, encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, 'Local git check failed: ' + args.join(' ') + '\n' + result.stderr);
  return result.stdout.trim();
};
assert.equal(git('rev-parse', 'HEAD'), base);
assert.equal(git('rev-parse', 'refs/heads/main'), '5aec9807c82cd0f7a8a75233091e959ab40afa84');
assert.equal(git('branch', '--show-current'), 'a1r2/v1-s2-price-basis');
assert.equal(sha('D:/work/antigravity/businesshub-studio/artifacts/ai-modes-feasibility-20261202/amendment-a1/r2/impl/review/review-v1-s2-role1-prefreeze-21114bf.md'), '30AA2453844F5F92FFDF203716A2EA8276E91F944540DDBB746DC79124697E96');
const results = JSON.parse(readFileSync(join(evidence, 'v1-s2-check-results.json'), 'utf8'));
assert.equal(results.records.length, 6);
for (const record of results.records) assert.ok(readFileSync(join(evidence, 'v1-s2-' + record.name + '.log'), 'utf8').includes('"exit": ' + record.exit));
assert.equal(results.records.find(record => record.name === 'arithmetic').exit, 0);
const passed = results.records.every(record => record.exit === 0);
const lint = readFileSync(join(evidence, 'v1-s2-lint.log'), 'utf8');
console.log('LINT_DIAGNOSTIC\n' + lint.slice(-5000));
for (const name of ['contract', 'price-configuration', 'server', 'build', 'arithmetic']) {
  console.log('CHECK_SUMMARY ' + name + '\n' + readFileSync(join(evidence, 'v1-s2-' + name + '.log'), 'utf8').split('\n').filter(line => /Test Files|Tests |Duration|V1_TARGETED|V1_S2_ARITHMETIC|V1_EGRESS/.test(line)).slice(-10).join('\n'));
}
const reportPath = join(evidence, 'v1-s2-price-basis.md');
const table = results.records.map(record => '| ' + record.name + ' | ' + record.exit + ' | v1-s2-' + record.name + '.log |').join('\n');
writeFileSync(reportPath, readFileSync(reportPath, 'utf8') + '\n## Fresh local check results\n\n| Check | Exit | Saved output |\n| --- | --- | --- |\n' + table + '\n\nLint diagnostic (actual command output; production source is unchanged):\n\n```text\n' + lint.slice(-5000) + '\n```\n\nRound status: ' + (passed ? 'complete' : 'partial') + '\nRemaining: ' + (passed ? 'Formal Role 1 review and He decisions on findings; no qualification approval claimed.' : 'Repository lint failed; all other recorded checks passed. Formal review and model qualification remain pending.') + '\nNext slice: ' + (passed ? 'Role 1 reviews this frozen evidence SHA and findings.' : 'Inspect the saved lint diagnostic and resolve the check invocation or report the inherited production lint blocker within the existing evidence-only scope; rerun only the affected check and append a new local evidence commit.') + '\n');
const listFiles = folder => readdirSync(folder, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? listFiles(join(folder, entry.name)) : [join(folder, entry.name)]);
const scan = () => {
  const files = listFiles(evidence);
  const patterns = [/\bsk-(?:sp-)?[A-Za-z0-9_-]{12,}\b/g, /\bAIza[A-Za-z0-9_-]{20,}\b/g, /\bBearer[ \t]+[A-Za-z0-9_.-]{16,}\b/g, /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g, /\bv1-ephemeral-[a-f\d]{48}\b/g];
  let hits = 0;
  for (const path of files) {
    const body = readFileSync(path, 'utf8');
    for (const pattern of patterns) hits += [...body.matchAll(pattern)].length;
  }
  return { files: files.length, patterns: patterns.length, hits };
};
const initialScan = scan();
assert.equal(initialScan.hits, 0, 'New-file secret scan failed; matched text suppressed');
git('add', '--', 'artifacts/ai-modes-feasibility-20261202/amendment-a1/r2/impl/v1/');
const staged = git('diff', '--cached', '--name-only').split('\n');
assert.ok(staged.length > 0 && staged.every(path => path.startsWith(prefix)), 'Staged paths exceed S2 evidence scope');
git('diff', '--cached', '--check');
git('diff', '--exit-code', base, '--', 'server', 'app', 'scripts');
git('diff', '--exit-code', base, '--', ':(top)artifacts/ai-modes-feasibility-20261202/amendment-a1/r2/impl/v1/');
const integrityPath = join(evidence, 'v1-s2-integrity-checks.log');
writeFileSync(integrityPath, 'UTC ' + new Date().toISOString() + '\nNew-file-only secret scan: ' + JSON.stringify(initialScan) + '; counts only, no matches printed\nReview-input SHA256: verified\nAll six result records match their saved log exit fields\nStaged path allowlist: PASS (S2 evidence only)\nStaged diff --check: exit 0\nProduction server/app/scripts diff from base: exit 0\nPre-existing root V1 evidence diff from base: exit 0\nMain: 5aec9807c82cd0f7a8a75233091e959ab40afa84\nFinal HEAD/tree, committed diff check and clean status are checked after commit and reported in handoff.\n');
const manifestPath = join(evidence, 'v1-s2-sources/artifact-sha256.txt');
const entries = listFiles(evidence).filter(path => path !== manifestPath).sort();
writeFileSync(manifestPath, entries.map(path => sha(path) + '  ' + relative(project, path).replaceAll('\\', '/')).join('\n') + '\n');
for (const line of readFileSync(manifestPath, 'utf8').trim().split('\n')) {
  assert.equal(sha(join(project, line.slice(66))), line.slice(0, 64));
}
const finalScan = scan();
assert.equal(finalScan.hits, 0, 'Final new-file secret scan failed; matched text suppressed');
console.log('FINAL_NEW_FILES_SECRET_SCAN ' + JSON.stringify(finalScan));
git('add', '--', 'artifacts/ai-modes-feasibility-20261202/amendment-a1/r2/impl/v1/');
assert.ok(git('diff', '--cached', '--name-only').split('\n').every(path => path.startsWith(prefix)));
git('diff', '--cached', '--check');
console.log(git('commit', '-m', 'docs: freeze V1 official price basis and offline checks'));
git('diff', '--check', base + '..HEAD');
git('diff', '--exit-code', base + '..HEAD', '--', 'server', 'app', 'scripts', ':(top)artifacts/ai-modes-feasibility-20261202/amendment-a1/r2/impl/v1/');
assert.equal(git('status', '--porcelain=v1', '--untracked-files=all'), '');
assert.equal(git('rev-parse', 'refs/heads/main'), '5aec9807c82cd0f7a8a75233091e959ab40afa84');
console.log('BASE ' + git('show', '-s', '--format=%H %T', base));
console.log('HEAD_TREE ' + git('show', '-s', '--format=%H %T', 'HEAD'));
console.log('FINAL_DIFF_CHECK exit=0; STATUS clean including untracked; production unchanged; original V1 evidence unchanged; main unchanged');
console.log('MANIFEST_SHA256 ' + sha(manifestPath));
console.log(readFileSync(manifestPath, 'utf8'));
console.log('ROUND_STATUS ' + (passed ? 'complete' : 'partial'));