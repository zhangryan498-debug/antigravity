import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadConfigFromFile } from '../app/node_modules/vite/dist/node/index.js';

// Use the installed TypeScript loader, including on Node 22.5 without native TS support.
const load = async (file, mode) => (await loadConfigFromFile(
  { mode, command: 'serve' }, fileURLToPath(new URL(file, import.meta.url)),
)).config;
const normal = await load('../app/playwright.config.ts', 'm1-test');

test('normal browsers refuse backend reuse and use ports separate from development and the gate', () => {
  assert.equal(normal.webServer[0].reuseExistingServer, false);
  assert.equal(normal.webServer[1].reuseExistingServer, false);
  assert.equal(normal.use.baseURL, 'http://127.0.0.1:43179');
  assert.equal(normal.webServer[0].url, 'http://127.0.0.1:43181/api/v1/health');
});

test('normal browsers force temporary SQLite and disable inherited database connections', () => {
  assert.equal(normal.webServer[0].env.SQLITE_PATH, ':memory:');
  assert.equal(normal.webServer[0].env.DATABASE_URL, '');
});

test('normal test mode ignores synthetic developer files and proxy overrides without changing them', async () => {
  const root = await mkdtemp(join(tmpdir(), 'u16-config-'));
  const file = join(root, '.env.m1-test.local');
  const bytes = 'VITE_API_PROXY_TARGET=http://127.0.0.1:43299\nBUSINESSHUB_DEV_HOST=127.0.0.2\n';
  const previous = process.cwd();
  try {
    await writeFile(file, bytes);
    process.chdir(root);
    const config = await load('../app/vite.config.ts', 'm1-test');
    assert.equal(config.envDir, false);
    assert.equal(config.server.proxy['/api'].target, 'http://127.0.0.1:43181');
    assert.equal(await readFile(file, 'utf8'), bytes);
  } finally {
    process.chdir(previous);
    await rm(root, { recursive: true, force: true });
  }
});

test('gate mode retains its separate fixed proxy and ignores developer files', async () => {
  const config = await load('../app/vite.config.ts', 'm1-check');
  assert.equal(config.envDir, false);
  assert.equal(config.server.proxy['/api'].target, 'http://127.0.0.1:43180');
});

test('an occupied fixture backend is rejected and its original listener survives', async () => {
  const server = createServer((_req, res) => { res.end('fixture-owner-still-alive'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const root = await mkdtemp(join(tmpdir(), 'u16-occupied-'));
  const playwright = new URL('../app/node_modules/@playwright/test/index.mjs', import.meta.url).href;
  try {
    await writeFile(join(root, 'owned.spec.mjs'), `import {test,expect} from ${JSON.stringify(playwright)}; test('synthetic', () => {expect(true).toBe(true)});`);
    await writeFile(join(root, 'playwright.config.mjs'), `export default ${JSON.stringify({
      testDir: root, workers: 1, reporter: 'line',
      webServer: { command: 'node -e "process.exit(91)"', url, reuseExistingServer: normal.webServer[0].reuseExistingServer },
    })};`);
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(path|systemroot|windir|temp|tmp|pathext)$/i.test(key)));
    const child = spawn(process.execPath, [fileURLToPath(new URL('../app/node_modules/@playwright/test/cli.js', import.meta.url)), 'test', '--config', join(root, 'playwright.config.mjs')], {
      cwd: root, env: { ...env, HOME: root, USERPROFILE: root }, windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000,
    });
    let output = '';
    child.stdout.on('data', chunk => { output += String(chunk); });
    child.stderr.on('data', chunk => { output += String(chunk); });
    const exit = await new Promise((resolve, reject) => { child.once('close', resolve); child.once('error', reject); });
    assert.equal((await fetch(url)).status, 200);
    assert.equal(await (await fetch(url)).text(), 'fixture-owner-still-alive');
    assert.notEqual(exit, 0, `reused an existing backend: ${output}`);
    assert.match(output, /already used|already in use/i);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
  }
});
