import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { testEnvironment } from '../../../../../../scripts/test.mjs';

const projectUrl = new URL('../../../../../../', import.meta.url);
const project = fileURLToPath(projectUrl);
const evidence = fileURLToPath(new URL('./', import.meta.url));
const home = mkdtempSync(join(tmpdir(), 'v1-s2-offline-'));
const guard = fileURLToPath(new URL('server/test/v1-egress.cjs', projectUrl)).replaceAll('\\', '/');
const installedV1 = 'D:/work/antigravity/businesshub-studio/.worktrees/v1-adapter-contract/businesshub-studio';
if (!process.argv[2] || process.argv[2] === 'lint-corrected') {
  for (const path of ['app/eslint.config.mjs', 'app/package-lock.json']) {
    assert.ok(readFileSync(join(project, path)).equals(readFileSync(join(installedV1, path))), 'Borrowed lint baseline differs');
  }
}
const env = { ...testEnvironment(process.env, home), NODE_OPTIONS: '--require "' + guard + '"' };
const resultsPath = join(evidence, 'v1-s2-check-results.json');
const only = process.argv[2];
const records = only && existsSync(resultsPath)
  ? JSON.parse(readFileSync(resultsPath, 'utf8')).records.filter(record => record.name !== only) : [];
const steps = [
  ['arithmetic', project, [join(evidence, 'v1-s2-arithmetic.mjs')]],
  ['contract', project, ['server/test/v1-run-offline.mjs', 'focus']],
  ['price-configuration', join(project, 'server'), ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.config.ts', 'test/a1-price-configuration.test.ts', '--reporter=verbose']],
  ['server', project, ['server/test/v1-run-offline.mjs', 'server']],
  ['lint', project, ['server/test/v1-run-offline.mjs', 'lint']],
  ['lint-corrected', project, ['--require', guard, join(installedV1, 'app/node_modules/eslint/bin/eslint.js'), '--config', join(installedV1, 'app/eslint.config.mjs'), 'app/src', 'app/e2e', 'app/*.ts', 'app/eslint.config.mjs', 'server/src', 'server/test', 'scripts', '--max-warnings', '0']],
  ['build', project, ['server/test/v1-run-offline.mjs', 'build']],
];
try {
  for (const [name, cwd, args] of steps.filter(([name]) => !only || name === only)) {
    const startedAtUtc = new Date().toISOString();
    const result = spawnSync(process.execPath, args, { cwd, env, encoding: 'utf8', windowsHide: true, timeout: 55000, maxBuffer: 8 * 1024 * 1024 });
    const record = { name, command: ['node', ...args], cwd, startedAtUtc, finishedAtUtc: new Date().toISOString(), exit: result.status, signal: result.signal, errorCode: result.error?.code ?? null };
    records.push(record);
    writeFileSync(join(evidence, 'v1-s2-' + name + '.log'), JSON.stringify(record, null, 2) + '\n' + (result.stdout ?? '') + (result.stderr ?? ''));
    console.log(name + ': exit=' + result.status + ' error=' + (record.errorCode ?? 'none'));
  }
  writeFileSync(resultsPath, JSON.stringify({ network: 'V1 guard preloaded; child environment scrubbed; Vitest envDir=false', records }, null, 2) + '\n');
  process.exitCode = records.filter(record => record.name !== 'lint').every(record => record.exit === 0)
    && (records.find(record => record.name === 'lint')?.exit !== 1 || records.some(record => record.name === 'lint-corrected' && record.exit === 0)) ? 0 : 1;
} finally {
  rmSync(home, { recursive: true, force: true });
}
