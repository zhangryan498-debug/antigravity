import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { testEnvironment } from '../../scripts/test.mjs';

const home = mkdtempSync(join(tmpdir(), 'v2-suite-'));
const server = fileURLToPath(new URL('../', import.meta.url));
const guard = new URL('./v2-offline-guard.mjs', import.meta.url).href;
const env = { ...testEnvironment(process.env, home), V2_OFFLINE_GUARD: '1' };
try {
  for (const args of [
    ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json'],
    ['--import', guard, 'node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.config.ts', ...process.argv.slice(2)],
  ]) {
    const result = spawnSync(process.execPath, args, { cwd: server, env, stdio: 'inherit', windowsHide: true });
    if (result.error) console.error('V2 runner launch failed');
    if (result.status !== 0) { process.exitCode = result.status ?? 1; break; }
  }
} finally { rmSync(home, { recursive: true, force: true }); }
