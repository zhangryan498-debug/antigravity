import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, realpathSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { checkEnvironment } from './check.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const runtimeKey = /^(?:path|systemroot|windir|comspec|pathext|temp|tmp|localappdata|appdata)$/i;
const pins = {
  CI: '1', APP_ENV: 'development', NODE_ENV: 'test', DATABASE_URL: '', SQLITE_PATH: ':memory:',
  SHOPIFY_REAL_ENABLED: 'false', VITE_API_PROXY_TARGET: 'http://127.0.0.1:43181',
};

export function testEnvironment(source, home) {
  // Resolve before replacing HOME; pass a browser path, not the user's cache environment.
  const filtered = checkEnvironment(source);
  const aliases = Object.keys(filtered).filter(key => /^playwright_browsers_path$/i.test(key));
  const browserPath = filtered.PLAYWRIGHT_BROWSERS_PATH ?? (aliases.length === 1 ? filtered[aliases[0]] : undefined)
    ?? source.npm_config_playwright_browsers_path ?? source.npm_package_config_playwright_browsers_path;
  const originalHome = (process.platform === 'win32' ? source.USERPROFILE : source.HOME) || homedir();
  const cache = process.platform === 'linux' ? source.XDG_CACHE_HOME || join(originalHome, '.cache')
    : process.platform === 'darwin' ? join(originalHome, 'Library', 'Caches')
      : source.LOCALAPPDATA || join(originalHome, 'AppData', 'Local');
  const runtime = new Map();
  for (const [key, value] of Object.entries(filtered)) {
    if (runtimeKey.test(key) && typeof value === 'string' && !runtime.has(key.toLowerCase())) {
      runtime.set(key.toLowerCase(), [key, value]);
    }
  }
  return {
    ...Object.fromEntries(runtime.values()), ...pins, HOME: home, USERPROFILE: home,
    PLAYWRIGHT_BROWSERS_PATH: browserPath === '0' ? '0'
      : resolve(source.INIT_CWD || process.cwd(), browserPath || join(cache, 'ms-playwright')),
  };
}

const nativeFs = { lstatSync, realpathNative: realpathSync.native, readFileSync, mkdtempSync, rmSync };
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function validOps(run, testOps) {
  if (testOps === undefined) return true;
  if (typeof run !== 'function' || run === spawnSync) return false;
  if (!record(testOps)) return false;
  const allowed = ['moduleUrl', 'fs', 'tmpdir', 'writeStderr', 'transformPlan'];
  if (!Reflect.ownKeys(testOps).every(key => allowed.includes(key))) return false;
  const { fs, moduleUrl } = testOps;
  if (moduleUrl !== undefined && typeof moduleUrl !== 'string') return false;
  if (fs !== undefined && (!record(fs) || !Reflect.ownKeys(fs).every(key =>
    Object.hasOwn(nativeFs, key) && typeof fs[key] === 'function'))) return false;
  return ['tmpdir', 'writeStderr', 'transformPlan'].every(key =>
    testOps[key] === undefined || typeof testOps[key] === 'function');
}

function diagnose(ops, line) {
  if (typeof ops?.writeStderr === 'function') ops.writeStderr(line);
  else console.error(line);
}

function failOps(testOps) {
  diagnose(testOps, 'Invalid isolated test options');
  return 1;
}

function requireValid(condition) {
  if (!condition) throw new Error('Invalid server test plan');
}

function preparedEnvironment(input) {
  requireValid(record(input));
  const env = { ...input };
  const keys = Reflect.ownKeys(env);
  const seen = new Set();
  for (const key of keys) {
    requireValid(typeof key === 'string' && typeof env[key] === 'string' && !seen.has(key.toLowerCase()));
    seen.add(key.toLowerCase());
    requireValid(Object.hasOwn(pins, key) || runtimeKey.test(key)
      || ['HOME', 'USERPROFILE', 'PLAYWRIGHT_BROWSERS_PATH', 'NODE_OPTIONS'].includes(key));
  }
  for (const [key, value] of Object.entries(pins)) requireValid(env[key] === value);
  requireValid(env.HOME && env.USERPROFILE === env.HOME && env.PLAYWRIGHT_BROWSERS_PATH);
  return env;
}

const forbidden = new Set(['c', 'r', 'config', 'config-loader', 'configLoader', 'root', 'dir',
  'workspace', 'setup-files', 'setupFiles']);

function validateArgs(args) {
  for (const [i, tok] of args.entries()) {
    requireValid(typeof tok === 'string' && tok.length && !tok.includes('\0'));
    requireValid(tok !== '-t' || i < args.length - 1);
    if (!tok.startsWith('-') || tok === '--') continue;
    // Match Vitest's option splitting even after -- and in short clusters.
    const leadingDashes = tok.match(/^-+/)[0].length;
    const rawName = tok.slice(leadingDashes).split('=', 1)[0];
    const blocked = rawName.startsWith('no-') ? forbidden.has(rawName.slice(3))
      : leadingDashes === 2 ? forbidden.has(rawName) : /[cr]/.test(rawName);
    requireValid(!blocked && tok !== '--import');
  }
}

function formatPreparedV1NodeOptions(v1ModuleNative) {
  const expectedGuard = v1ModuleNative.replaceAll('\\', '/');
  return `--require "${expectedGuard}"`;
}

// Reviewed v2-offline-guard.mjs blob df6f6eed, raw LF and CRLF checkouts.
const guardHashes = new Map([
  [1501, 'C2AA192D4BAAF051C9D4DD578CDF667F4952F87F22750147585864A67C7D9333'],
  [1537, 'BC24E8755BEDE3F918CC6AE818C278AE2C7BD266889D7EE49F1B4394D29A5F7A'],
]);

function resolveServerOfflineGuard(effectiveModuleUrl, fs, env, args) {
  const legacy = Object.hasOwn(env, 'NODE_OPTIONS');
  const base = fs.realpathNative(fileURLToPath(new URL('../', effectiveModuleUrl)));
  const cwd = join(base, 'server');
  for (const dir of [base, cwd, join(cwd, 'test')]) {
    const stat = fs.lstatSync(dir);
    requireValid(!stat.isSymbolicLink() && stat.isDirectory());
  }
  const suffix = join('server', 'test', legacy ? 'v1-egress.cjs' : 'v2-offline-guard.mjs');
  const path = join(base, suffix);
  const stat = fs.lstatSync(path);
  requireValid(!stat.isSymbolicLink() && stat.isFile() && stat.size > 0);
  const canonical = fs.realpathNative(path);
  const rel = relative(base, canonical);
  requireValid(canonical === path && !isAbsolute(rel) && rel === suffix);
  const url = pathToFileURL(path).href;
  const u = new URL(url);
  requireValid(u.protocol === 'file:' && !u.hostname && !u.username && !u.password && !u.search && !u.hash
    && fileURLToPath(u) === path);
  if (legacy) {
    const v1ModuleNative = fileURLToPath(new URL('../server/test/v1-egress.cjs', effectiveModuleUrl));
    const expectedV1 = formatPreparedV1NodeOptions(v1ModuleNative);
    requireValid(fs.realpathNative(v1ModuleNative) === path && env.NODE_OPTIONS === expectedV1);
    requireValid(!args.length || isDeepStrictEqual(args, ['test/v1-adapter-contract.test.ts', '--reporter=verbose']));
  } else {
    requireValid(u.pathname.endsWith('/server/test/v2-offline-guard.mjs'));
  }
  const bytes = fs.readFileSync(path);
  requireValid(bytes instanceof Uint8Array && bytes.length === stat.size);
  const digest = createHash('sha256').update(bytes).digest('hex').toUpperCase();
  if (!legacy) requireValid(guardHashes.get(bytes.length) === digest);
  return { cwd, path, url, digest, legacy };
}

function validateServerPlan(plan, { cwd, legacy, url }, env, tail) {
  requireValid(Array.isArray(plan) && plan.length === 2);
  const [build, test] = plan;
  for (const step of plan) {
    requireValid(step.cmd === process.execPath);
    const child = step === test && !legacy ? { ...env, V2_OFFLINE_GUARD: '1' } : env;
    requireValid(isDeepStrictEqual(step.options, { cwd, env: child, stdio: 'inherit', windowsHide: true }));
  }
  requireValid(build.options.env !== test.options.env);
  requireValid(isDeepStrictEqual(build.argv, [join(cwd, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', 'tsconfig.json']));
  if (!legacy) {
    requireValid(test.argv[0] === '--import' && test.argv[1] === url);
    requireValid(Object.keys(test.options.env).at(-1) === 'V2_OFFLINE_GUARD');
  }
  requireValid(isDeepStrictEqual(test.argv.slice(legacy ? 0 : 2), [
    join(cwd, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--config', 'vitest.config.ts', ...tail,
  ]));
}

function launch(run, cmd, argv, options, ops, message) {
  try {
    const result = run(cmd, argv, options);
    if (record(result) && result.error == null && result.signal == null) {
      const status = result.status;
      if (Number.isInteger(status) && status >= 0) return status;
    }
  } catch {
    // Never expose child errors or retry without the guard.
  }
  diagnose(ops, message);
  return 1;
}

function runServer(args, input, run, ops) {
  try {
    const env = preparedEnvironment(input);
    requireValid(Array.isArray(args));
    const tail = [...args];
    validateArgs(tail);
    const check = () => resolveServerOfflineGuard(
      ops?.moduleUrl ?? import.meta.url, { ...nativeFs, ...ops?.fs }, env, tail,
    );
    const guard = check();
    const { cwd, legacy, url } = guard;
    // Only inject controls after the external V1 tail has passed the guard.
    const testArgs = legacy && !tail.length ? ['--maxWorkers=1', '--no-file-parallelism'] : tail;
    const step = (argv, childEnv) => ({
      cmd: process.execPath, argv, options: { cwd, env: childEnv, stdio: 'inherit', windowsHide: true },
    });
    let plan = [
      step([join(cwd, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json'], { ...env }),
      step([...(legacy ? [] : ['--import', url]), join(cwd, 'node_modules/vitest/vitest.mjs'),
        'run', '--config', 'vitest.config.ts', ...testArgs], legacy ? { ...env } : { ...env, V2_OFFLINE_GUARD: '1' }),
    ];
    if (ops?.transformPlan) plan = structuredClone(ops.transformPlan(plan));
    validateServerPlan(plan, guard, env, testArgs);
    for (const [index, { cmd, argv, options }] of plan.entries()) {
      if (index === 1) requireValid(isDeepStrictEqual(check(), guard));
      const status = launch(run, cmd, argv, options, ops, 'Server test launch failed');
      if (status !== 0) return status;
    }
    return 0;
  } catch {
    diagnose(ops, 'Server test guard validation failed');
    return 1;
  }
}

export function runTests(kind, args, env, run = spawnSync, testOps = undefined) {
  if (!validOps(run, testOps)) return failOps(testOps);
  if (kind === 'server') return runServer(args, env, run, testOps);
  if (!['app', 'e2e', 'backend', 'frontend'].includes(kind)) throw new Error('Unknown isolated test command');
  if (kind === 'backend') env = {
    ...env, PORT: '43181', HOST: '127.0.0.1',
    RATE_LIMIT_PER_MINUTE: '6000', AUTH_RATE_LIMIT_PER_MINUTE: '1200',
  };
  const steps = {
    app: [['app/node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.config.ts', ...args]],
    e2e: [
      ['server/node_modules/typescript/bin/tsc', '-p', 'tsconfig.json'],
      ['app/node_modules/@playwright/test/cli.js', 'test', ...args],
    ],
    backend: [['server/dist/index.js']],
    frontend: [['app/node_modules/vite/bin/vite.js', '--mode', 'm1-test', '--host', '127.0.0.1', '--port', '43179', '--strictPort']],
  }[kind];
  for (const [script, ...argv] of steps) {
    const folder = script.startsWith('server/') ? 'server/' : 'app/';
    const status = launch(run, process.execPath, [fileURLToPath(new URL('../' + script, import.meta.url)), ...argv], {
      cwd: join(root, folder), env, stdio: 'inherit', windowsHide: true,
    }, testOps, 'Isolated test command failed');
    if (status !== 0) return status;
  }
  return 0;
}

export function runIsolatedCli(kind, args, sourceEnv = process.env, run = spawnSync, testOps = undefined) {
  if (!validOps(run, testOps)) return failOps(testOps);
  const fs = { ...nativeFs, ...testOps?.fs };
  let home;
  let status = 1;
  try {
    const created = fs.mkdtempSync(join((testOps?.tmpdir ?? tmpdir)(), 'businesshub-tests-'));
    if (typeof created !== 'string' || !created) throw new Error('Invalid test home');
    home = created;
    status = runTests(kind, args, testEnvironment(sourceEnv, home), run, testOps);
  } catch {
    diagnose(testOps, 'Isolated test command failed');
  } finally {
    if (home) {
      try {
        fs.rmSync(home, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
      } catch {
        diagnose(testOps, 'Isolated test temp-home cleanup failed');
        if (status === 0) status = 1;
      }
    }
  }
  return status;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runIsolatedCli(process.argv[2], process.argv.slice(3), process.env);
}
