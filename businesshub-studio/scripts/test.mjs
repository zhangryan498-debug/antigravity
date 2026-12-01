import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkEnvironment } from './check.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

export function testEnvironment(source, home) {
  // Resolve before replacing HOME; pass a browser path, not the user's cache environment.
  const browserPath = source.PLAYWRIGHT_BROWSERS_PATH
    ?? source.npm_config_playwright_browsers_path ?? source.npm_package_config_playwright_browsers_path;
  const originalHome = (process.platform === 'win32' ? source.USERPROFILE : source.HOME) || homedir();
  const cache = process.platform === 'linux' ? source.XDG_CACHE_HOME || join(originalHome, '.cache')
    : process.platform === 'darwin' ? join(originalHome, 'Library', 'Caches')
      : source.LOCALAPPDATA || join(originalHome, 'AppData', 'Local');
  return {
    ...checkEnvironment(source), HOME: home, USERPROFILE: home,
    PLAYWRIGHT_BROWSERS_PATH: browserPath === '0' ? '0'
      : resolve(source.INIT_CWD || process.cwd(), browserPath || join(cache, 'ms-playwright')),
    NODE_ENV: 'test', DATABASE_URL: '',
    VITE_API_PROXY_TARGET: 'http://127.0.0.1:43181',
  };
}

export function runTests(kind, args, env, run = spawnSync) {
  if (kind === 'backend') env = {
    ...env, PORT: '43181', HOST: '127.0.0.1',
    RATE_LIMIT_PER_MINUTE: '6000', AUTH_RATE_LIMIT_PER_MINUTE: '1200',
  };
  const steps = {
    app: [['app/node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.config.ts', ...args]],
    server: [
      ['server/node_modules/typescript/bin/tsc', '-p', 'tsconfig.json'],
      ['server/node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.config.ts', ...args],
    ],
    e2e: [
      ['server/node_modules/typescript/bin/tsc', '-p', 'tsconfig.json'],
      ['app/node_modules/@playwright/test/cli.js', 'test', ...args],
    ],
    backend: [['server/dist/index.js']],
    frontend: [['app/node_modules/vite/bin/vite.js', '--mode', 'm1-test', '--host', '127.0.0.1', '--port', '43179', '--strictPort']],
  }[kind];
  if (!steps) throw new Error('Unknown isolated test command');
  for (const [script, ...argv] of steps) {
    const folder = script.startsWith('server/') ? 'server/' : 'app/';
    const result = run(process.execPath, [fileURLToPath(new URL('../' + script, import.meta.url)), ...argv], {
      cwd: join(root, folder), env, stdio: 'inherit', windowsHide: true,
    });
    if (result.error) console.error(result.error.message);
    if (result.status !== 0) return result.status ?? 1;
  }
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const home = mkdtempSync(join(tmpdir(), 'businesshub-tests-'));
  try {
    process.exitCode = runTests(process.argv[2], process.argv.slice(3), testEnvironment(process.env, home));
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
  }
}
