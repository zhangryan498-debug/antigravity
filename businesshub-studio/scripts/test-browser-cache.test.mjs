import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkEnvironment } from './check.mjs';

// Compare against the installed Playwright registry, not a second copy of our resolver.
const probe = `
  import assert from 'node:assert/strict';
  import { createRequire } from 'node:module';
  const require = createRequire(${JSON.stringify(new URL('../app/package.json', import.meta.url).href)});
  const registryModule = require.resolve('playwright-core/lib/coreBundle');
  Object.defineProperty(process, 'platform', { value: process.env.FIXTURE_PLATFORM });
  const original = require(registryModule).registry.registryDirectory;
  const { testEnvironment } = await import(${JSON.stringify(new URL('./test.mjs', import.meta.url).href)});
  const env = testEnvironment(process.env, process.env.FIXTURE_TEST_HOME);
  for (const key of Object.keys(process.env)) delete process.env[key];
  Object.assign(process.env, env);
  delete require.cache[registryModule];
  const isolated = require(registryModule).registry.registryDirectory;
  console.log(JSON.stringify({ original, isolated, home: env.HOME, browserPath: env.PLAYWRIGHT_BROWSERS_PATH }));
  assert.equal(isolated, original, 'temporary HOME must not move the installed browser registry');
  assert.equal(env.XDG_CACHE_HOME, undefined, 'only the browser runtime path may survive');
  assert.equal(env.INIT_CWD, undefined);
  assert.equal(env.ANTHROPIC_API_KEY, undefined);
`;

for (const platform of ['linux', 'darwin', 'win32']) {
  for (const variant of ['default', 'cache-override', 'absolute', 'relative', 'local', 'empty', 'npm-config', 'npm-package-config']) {
    test(`browser cache survives isolated HOME: ${platform} / ${variant}`, () => {
      const root = mkdtempSync(join(tmpdir(), 'u16-browser-cache-'));
      const originalHome = join(root, 'installed home');
      const testHome = join(root, 'isolated home');
      const source = {
        ...checkEnvironment(process.env), HOME: originalHome, USERPROFILE: originalHome,
        LOCALAPPDATA: join(originalHome, 'AppData', 'Local'),
        FIXTURE_PLATFORM: platform, FIXTURE_TEST_HOME: testHome,
        ANTHROPIC_API_KEY: 'synthetic-never-send',
      };
      // Synthetic settings only; never use a host browser-path override in these probes.
      delete source.PLAYWRIGHT_BROWSERS_PATH;
      if (variant === 'cache-override') {
        source.XDG_CACHE_HOME = join(root, 'xdg cache');
        source.LOCALAPPDATA = join(root, 'local app cache');
      }
      if (variant === 'absolute') source.PLAYWRIGHT_BROWSERS_PATH = join(root, 'explicit browsers');
      if (variant === 'relative') {
        source.PLAYWRIGHT_BROWSERS_PATH = 'relative browsers';
        source.INIT_CWD = join(root, 'install directory');
      }
      if (variant === 'local') source.PLAYWRIGHT_BROWSERS_PATH = '0';
      if (variant === 'empty') source.PLAYWRIGHT_BROWSERS_PATH = '';
      if (variant === 'npm-config') source.npm_config_playwright_browsers_path = join(root, 'npm browsers');
      if (variant === 'npm-package-config') source.npm_package_config_playwright_browsers_path = join(root, 'package browsers');
      try {
        const result = spawnSync(process.execPath, ['--input-type=module', '-e', probe], {
          cwd: fileURLToPath(new URL('../app/', import.meta.url)), env: source,
          encoding: 'utf8', windowsHide: true, timeout: 15000,
        });
        assert.equal(result.status, 0, result.stdout + result.stderr + (result.error?.message ?? ''));
      } finally {
        rmSync(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
      }
    });
  }
}
