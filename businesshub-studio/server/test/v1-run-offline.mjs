import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runTests, testEnvironment } from '../../scripts/test.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const guard = fileURLToPath(new URL('./v1-egress.cjs', import.meta.url)).replaceAll('\\', '/');
const home = mkdtempSync(join(tmpdir(), 'businesshub-v1-'));
const env = { ...testEnvironment(process.env, home), NODE_OPTIONS: `--require "${guard}"` };
try {
  const mode = process.argv[2];
  const testing = mode === 'focus' || mode === 'server';
  if (process.argv.length !== 3 || (testing && Object.keys(process.env).some(key =>
    /^(?:VITEST_|NODE_OPTIONS$|V2_OFFLINE_GUARD$)/i.test(key)))) {
    console.error('Invalid offline verification arguments or environment');
    process.exitCode = 1;
  } else if (testing) {
    process.exitCode = runTests('server', mode === 'focus' ? ['test/v1-adapter-contract.test.ts', '--reporter=verbose'] : [], env);
  } else {
    const steps = mode === 'lint' ? [['app/node_modules/eslint/bin/eslint.js', '--config', 'app/eslint.config.mjs', 'app/src', 'app/e2e', 'app/*.ts', 'app/eslint.config.mjs', 'server/src', 'server/test', 'scripts', '--max-warnings', '0']]
      : mode === 'build' ? [['server/node_modules/typescript/bin/tsc', '-p', 'server/tsconfig.json']]
        : [];
    if (!steps.length) throw new Error('Unknown offline verification mode');
    for (const [script, ...args] of steps) {
      const result = spawnSync(process.execPath, [join(root, script), ...args], { cwd: root, env, stdio: 'inherit', windowsHide: true });
      process.exitCode = result.status ?? 1;
      if (process.exitCode) break;
    }
  }
} finally {
  rmSync(home, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
}
