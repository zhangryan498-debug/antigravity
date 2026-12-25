import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, parse, sep } from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runIsolatedCli, runTests, testEnvironment } from './test.mjs';

test('ordinary test children discard synthetic production, database, credentials and runtime injection', () => {
  const env = testEnvironment({
    PATH: 'synthetic-runtime-path', APP_ENV: 'production', NODE_ENV: 'production',
    DATABASE_URL: 'postgres://synthetic.invalid/never-connect', SQLITE_PATH: 'never-open.sqlite',
    SHOPIFY_REAL_ENABLED: 'true', SHOPIFY_TOKEN_ENCRYPTION_KEY: 'synthetic-do-not-use',
    OPENAI_API_KEY: 'synthetic-do-not-use', NODE_OPTIONS: '--require=never-run.cjs',
    RATE_LIMIT_PER_MINUTE: '1', AUTH_RATE_LIMIT_PER_MINUTE: '1',
    VITE_API_PROXY_TARGET: 'http://synthetic.invalid', HOME: 'developer-home',
  }, 'fixture-home');
  assert.equal(env.PATH, 'synthetic-runtime-path');
  assert.equal(env.APP_ENV, 'development');
  assert.equal(env.NODE_ENV, 'test');
  assert.equal(env.DATABASE_URL, '');
  assert.equal(env.SQLITE_PATH, ':memory:');
  assert.equal(env.SHOPIFY_REAL_ENABLED, 'false');
  assert.equal(env.HOME, 'fixture-home');
  assert.equal(env.USERPROFILE, 'fixture-home');
  for (const key of ['OPENAI_API_KEY', 'NODE_OPTIONS', 'SHOPIFY_TOKEN_ENCRYPTION_KEY', 'RATE_LIMIT_PER_MINUTE', 'AUTH_RATE_LIMIT_PER_MINUTE']) {
    assert.equal(key in env, false, key);
  }
});

test('a build failure stops browser/server tests and preserves the failing status', () => {
  for (const kind of ['server', 'e2e']) {
    let calls = 0;
    assert.equal(runTests(kind, [], kind === 'server' ? testEnvironment({}, 'fixture-home') : {}, () => { calls++; return { status: 17 }; }), 17);
    assert.equal(calls, 1);
  }
});

test('browser backend receives only fixed test ports, memory storage and test-only rate budgets', () => {
  let captured;
  const env = testEnvironment({}, 'fixture-home');
  assert.equal(runTests('backend', [], env, (_command, _args, options) => {
    captured = options.env;
    return { status: 0 };
  }), 0);
  assert.equal(captured.PORT, '43181');
  assert.equal(captured.HOST, '127.0.0.1');
  assert.equal(captured.SQLITE_PATH, ':memory:');
  assert.equal(captured.RATE_LIMIT_PER_MINUTE, '6000');
  assert.equal(captured.AUTH_RATE_LIMIT_PER_MINUTE, '1200');
  assert.equal(env.PORT, undefined);
});

const drive = parse(fileURLToPath(import.meta.url)).root;
const root = join(drive, 'synthetic-v1-repo');
const runner = pathToFileURL(join(root, 'server', 'test', 'v1-run-offline.mjs')).href;
const guard = fileURLToPath(new URL('./v1-egress.cjs', runner)).replaceAll('\\', '/');
const expectedV1 = '--require "' + guard + '"';
const serial = ['--maxWorkers=1', '--no-file-parallelism'];
const focus = ['test/v1-adapter-contract.test.ts', '--reporter=verbose'];
const env = Object.freeze(testEnvironment({}, 'fixture-home'));
const v1 = Object.freeze({ ...env, NODE_OPTIONS: expectedV1 });
const raw = Object.freeze({ PLAYWRIGHT_BROWSERS_PATH: '0', NODE_OPTIONS: expectedV1 });
const source = readFileSync(new URL('./test.mjs', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const checkout = readFileSync(new URL('../server/test/v2-offline-guard.mjs', import.meta.url));
const lf = Buffer.from(checkout.toString().replaceAll('\r\n', '\n'));
const crlf = Buffer.from(lf.toString().replaceAll('\n', '\r\n'));
const pins = new Map([
  [1501, 'C2AA192D4BAAF051C9D4DD578CDF667F4952F87F22750147585864A67C7D9333'],
  [1537, 'BC24E8755BEDE3F918CC6AE818C278AE2C7BD266889D7EE49F1B4394D29A5F7A'],
]);
const home = join(drive, 'businesshub-tests-created');
const sibling = join(drive, 'sentinel');
const cleanup = { recursive: true, force: true, maxRetries: 4, retryDelay: 200 };
const fail = () => { throw new Error('secret-throw'); };

function fixture(base = root, bytes = lf) {
  const calls = [], errors = [], events = [], removals = [], observations = [];
  const homes = new Set([sibling]);
  const server = join(base, 'server');
  const dir = join(server, 'test');
  const file = join(dir, 'v2-offline-guard.mjs');
  const legacy = join(dir, 'v1-egress.cjs');
  const files = new Map([[file, bytes], [legacy, Buffer.from('inert')]]);
  const directories = [base, server, dir];
  const fs = {
    realpathNative(path) {
      observations.push(path);
      return path === base + sep ? base : path;
    },
    lstatSync(path) {
      observations.push(path);
      if (!directories.includes(path) && !files.has(path)) fail();
      return {
        isDirectory: () => directories.includes(path), isFile: () => files.has(path),
        isSymbolicLink: () => false, size: files.get(path)?.length,
      };
    },
    readFileSync(path) {
      observations.push(path);
      events.push(calls.length ? 'recheck' : 'check');
      return files.get(path);
    },
    mkdtempSync(prefix) {
      observations.push(prefix);
      events.push('create');
      homes.add(home);
      return home;
    },
    rmSync(path, options) {
      observations.push(path);
      events.push('remove');
      removals.push([path, options]);
      homes.delete(path);
    },
  };
  const ops = {
    moduleUrl: pathToFileURL(join(base, 'scripts', 'test.mjs')).href,
    fs, tmpdir: () => drive, writeStderr: line => errors.push(line),
  };
  function spy(...call) {
    events.push(calls.length ? 'V' : 'T');
    calls.push(structuredClone(call));
    return { status: 0 };
  }
  return { calls, errors, events, removals, observations, homes, fs, files, server, dir, file, legacy, ops, spy };
}

function verifyPlan(f, prepared, tail = []) {
  const command = (argv, childEnv) => [
    process.execPath, argv, { cwd: f.server, env: childEnv, stdio: 'inherit', windowsHide: true },
  ];
  const vitest = [join(f.server, 'node_modules/vitest/vitest.mjs'), 'run', '--config', 'vitest.config.ts', ...tail];
  const legacy = Object.hasOwn(prepared, 'NODE_OPTIONS');
  assert.deepEqual(f.calls, [
    command([join(f.server, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json'], prepared),
    legacy ? command(vitest, prepared)
      : command(['--import', pathToFileURL(f.file).href, ...vitest], { ...prepared, V2_OFFLINE_GUARD: '1' }),
  ]);
  if (!legacy) assert.equal(Object.keys(f.calls[1][2].env).at(-1), 'V2_OFFLINE_GUARD');
  assert.deepEqual(f.errors, []);
}

function refused(f, prepared = env, args = []) {
  assert.equal(runTests('server', args, prepared, f.spy, f.ops), 1);
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.errors, ['Server test guard validation failed']);
}

test('F-04 pinned LF and CRLF preloads on special paths', () => {
  for (const bytes of [lf, crlf]) {
    const f = fixture(join(drive, 'space # 中文'), bytes);
    assert.equal(runTests('server', [], env, f.spy, f.ops), 0);
    verifyPlan(f, env);
    assert.match(f.calls[1][1][1], /%23/);
  }
});

test('F-05 raw aliases collapse without leaking into later calls', () => {
  const input = Object.freeze({
    ...raw, PATH: 'one', path: 'two', TMP: 1, home: 'old', UserProfile: 'old',
    APP_ENV: 'production', SQLITE_PATH: 'disk', OPENAI_API_KEY: 'fake', HTTP_PROXY: 'fake',
    RATE_LIMIT_PER_MINUTE: '9', V2_OFFLINE_GUARD: '0', v2_offline_guard: '1',
    node_options: 'fake', playwright_browsers_path: 'other',
  });
  const before = { ...input };
  assert.deepEqual(testEnvironment(input, home), {
    PATH: 'one', CI: '1', APP_ENV: 'development', NODE_ENV: 'test', DATABASE_URL: '',
    SQLITE_PATH: ':memory:', SHOPIFY_REAL_ENABLED: 'false', VITE_API_PROXY_TARGET: 'http://127.0.0.1:43181',
    HOME: home, USERPROFILE: home, PLAYWRIGHT_BROWSERS_PATH: '0',
  });
  assert.deepEqual(input, before);
  const next = testEnvironment({ INIT_CWD: root, playwright_browsers_path: 'cache' }, home);
  assert.equal(next.PLAYWRIGHT_BROWSERS_PATH, join(root, 'cache'));
  assert.equal(next.PATH, undefined);
});

test('F-06 raw exact V1 options still select V2', () => {
  const f = fixture();
  assert.equal(runIsolatedCli('server', [], raw, f.spy, f.ops), 0);
  verifyPlan(f, testEnvironment(raw, home));
});

test('F-07 prepared environment rejects missing pins, aliases and extra keys', () => {
  for (const key of Object.keys(env)) {
    const missing = { ...env };
    delete missing[key];
    refused(fixture(), missing);
    refused(fixture(), { ...env, [key]: '' === env[key] ? 'wrong' : '' });
  }
  for (const extra of [{ NODE_PATH: '' }, { OPENAI_API_KEY: '' }, { PORT: '1' }, { PATH: '', path: '' },
    { home }, { USERPROFILE: 'other' }, { TMP: 1 }, { V2_OFFLINE_GUARD: '1' }, { v2_offline_guard: '0' }]) {
    refused(fixture(), { ...env, ...extra });
  }
  for (const bad of [{}, [], null, 'x']) refused(fixture(), bad);
});

test('F-08 private formatter matches V1 runner and both native tails', async () => {
  assert.deepEqual(Object.keys(await import('./test.mjs')).sort(), ['runIsolatedCli', 'runTests', 'testEnvironment']);
  const original = readFileSync(new URL('../server/test/v1-run-offline.mjs', import.meta.url), 'utf8');
  const matches = source.match(/function formatPreparedV1NodeOptions\(v1ModuleNative\) \{[^]*?\n\}/g);
  assert.equal(matches.length, 1);
  const [src] = matches;
  const expression = ".replaceAll('\\\\', '/')";
  assert.ok(original.includes(expression) && original.includes('`--require "${guard}"`'));
  assert.equal(src, [
    'function formatPreparedV1NodeOptions(v1ModuleNative) {',
    '  const expectedGuard = v1ModuleNative' + expression + ';',
    '  return `--require "${expectedGuard}"`;', '}',
  ].join('\n'));
  assert.ok(source.includes("const v1ModuleNative = fileURLToPath(new URL('../server/test/v1-egress.cjs', effectiveModuleUrl))"));
  assert.ok(source.includes('const expectedV1 = formatPreparedV1NodeOptions(v1ModuleNative);'));
  assert.ok(source.includes('env.NODE_OPTIONS === expectedV1'));
  const format = vm.runInNewContext('(' + src + ')', Object.create(null), { timeout: 100 });
  const win = format('C:\\repo\\server\\test\\v1-egress.cjs');
  assert.equal(win, '--require "C:/repo/server/test/v1-egress.cjs"');
  for (const slash of ['\\', '\\\\']) assert.notEqual(win, win.replaceAll('/', slash));
  assert.equal(format('/repo/server/test/v1-egress.cjs'), '--require "/repo/server/test/v1-egress.cjs"');
  const posixDrive = format('/C:/repo/server/test/v1-egress.cjs');
  assert.equal(posixDrive, '--require "/C:/repo/server/test/v1-egress.cjs"');
  assert.notEqual(posixDrive, win);
  assert.equal(new URL(pathToFileURL(root).href).hostname, '');
  for (const tail of [[], focus]) {
    const f = fixture();
    assert.equal(runTests('server', tail, v1, f.spy, f.ops), 0);
    verifyPlan(f, v1, tail.length ? tail : serial);
    assert.deepEqual(f.events, ['check', 'T', 'recheck', 'V']);
  }
});

function recordV1(tail, extra) {
  const url = new URL('../server/test/v1-run-offline.mjs', import.meta.url);
  const body = readFileSync(url, 'utf8').replace(/^import .*;$/gm, '').replaceAll('import.meta.url', JSON.stringify(url.href));
  const invoke = vm.compileFunction(body, ['process', 'fileURLToPath', 'join', 'mkdtempSync', 'tmpdir',
    'rmSync', 'testEnvironment', 'runTests', 'spawnSync', 'console']);
  const f = fixture(fileURLToPath(new URL('../', import.meta.url)));
  const cli = { argv: ['node', 'runner', 'server', ...tail], env: extra };
  invoke(cli, fileURLToPath, join, f.fs.mkdtempSync, () => drive, f.fs.rmSync, testEnvironment,
    (kind, args, prepared) => runTests(kind, args, prepared, f.spy), f.spy, { error: line => f.errors.push(line) });
  assert.deepEqual(f.removals, [[home, cleanup]]);
  return { status: cli.exitCode, f };
}

test('full server plans use the checkout guards and exactly one worker', () => {
  const { status, f } = recordV1([], {});
  assert.equal(status, 0);
  const preload = '--require "' + f.legacy.replaceAll('\\', '/') + '"';
  verifyPlan(f, { ...testEnvironment({}, home), NODE_OPTIONS: preload }, serial);

  const v2 = fixture(fileURLToPath(new URL('../', import.meta.url)));
  assert.equal(runIsolatedCli('server', serial, {}, v2.spy, { fs: {
    mkdtempSync: v2.fs.mkdtempSync, rmSync: v2.fs.rmSync,
  } }), 0);
  verifyPlan(v2, testEnvironment({}, home), serial);
});

test('V1 refuses external worker flags and tampered plans before launch', () => {
  refused(fixture(), { ...v1, VITEST_MAX_WORKERS: '2' });
  refused(fixture(), { ...env, VITEST_MAX_WORKERS: '2' }, serial);
  for (const tail of [serial, ...serial.map(flag => [flag]), ['--maxWorkers=2'], [...focus, ...serial]]) {
    refused(fixture(), v1, tail);
  }
  const changed = fixture();
  changed.ops.transformPlan = plan => { plan[1].argv.pop(); return plan; };
  refused(changed, v1);
});

test('V1 wrapper rejects extra arguments and worker overrides before launch', () => {
  for (const [tail, extra] of [[serial, {}], [['test/foo.test.ts'], {}], [['--'], {}],
    [[], { VITEST_MAX_WORKERS: '2' }], [[], { node_options: '--trace-warnings' }], [[], { V2_OFFLINE_GUARD: '1' }]]) {
    const { status, f } = recordV1(tail, extra);
    assert.equal(status, 1);
    assert.deepEqual(f.calls, []);
  }
});

test('F-09 V1 rejects native near matches, noncanonical files and tails', () => {
  const options = path => '--require "' + path + '"';
  for (const value of [
    ...['\\', '\\\\'].flatMap(slash => [guard, 'C:/repo/server/test/v1-egress.cjs'].map(p => options(p.replaceAll('/', slash)))),
    options(guard.startsWith('/') ? guard.slice(1) : '/' + guard),
    '--require ' + guard, expectedV1 + ' ', expectedV1 + ' --trace-warnings', options(guard + '.other'),
  ]) {
    assert.notEqual(value, expectedV1);
    refused(fixture(), { ...v1, NODE_OPTIONS: value });
  }
  refused(fixture(), { ...v1, node_options: expectedV1 });
  refused(fixture(), { ...v1, V2_OFFLINE_GUARD: '1' });
  for (const tail of [['test/other.test.ts'], [...focus].reverse()]) refused(fixture(), v1, tail);
  const missing = fixture();
  missing.files.delete(missing.legacy);
  refused(missing, v1);
  const linked = fixture();
  link(linked, linked.legacy, linked.file);
  refused(linked, v1);
});

test('F-10 private lock-out precedes all filesystem and launch paths', () => {
  assert.match(source, /function validOps\(run, testOps\) \{\s*if \(testOps === undefined\) return true;\s*if \(typeof run !== 'function' \|\| run === spawnSync\) return false;/);
  for (const entry of [runTests, runIsolatedCli]) {
    assert.match(entry.toString(), /\) \{\s*if \(!validOps\(run, testOps\)\) return failOps\(testOps\);/);
    assert.match(source, /function failOps\(testOps\) \{\s*diagnose\([^\n]+\);\s*return 1;/);
    for (const change of [{ repoRoot: '/x' }, { tmpRoot: '/x' }, null, [], 'x',
      { fs: { writeFileSync() {} } }, { fs: null }, { fs: [] }, { fs: 'x' }, { run: null }, { run: 'x' }]) {
      const f = fixture();
      const run = change && Object.hasOwn(change, 'run') ? change.run : f.spy;
      const ops = run !== f.spy ? f.ops : !change || Array.isArray(change) || typeof change !== 'object'
        ? change : { ...f.ops, ...change };
      const write = process.stderr.write;
      try {
        process.stderr.write = line => { f.errors.push(line.trim()); return true; };
        assert.equal(entry('server', [], env, run, ops), 1);
      } finally {
        process.stderr.write = write;
      }
      assert.deepEqual(f.errors, ['Invalid isolated test options']);
      assert.deepEqual(f.observations, []);
      assert.deepEqual(f.calls, []);
    }
  }
});

test('F-11 prepared inputs stay frozen and step environments are independent', () => {
  for (const prepared of [env, v1]) {
    const before = { ...prepared }, f = fixture(), seen = [];
    assert.equal(runTests('server', [], prepared, (...call) => {
      seen.push(call[2].env);
      return f.spy(...call);
    }, f.ops), 0);
    assert.equal(new Set([prepared, ...seen]).size, 3);
    assert.deepEqual(prepared, before);
  }
});

test('F-12 ordinary filters arrive unchanged after the config', () => {
  for (const args of [['test/m2-migrations.test.ts', '-t', 'guard', '--reporter=verbose'],
    ['-t', 'config-report'], ['-t=guard'], ['-t=config-report']]) {
    const f = fixture();
    assert.equal(runTests('server', args, env, f.spy, f.ops), 0);
    verifyPlan(f, env, args);
  }
});

test('F-13 aliases, negations and clusters fail on both sides of --', () => {
  for (const args of [null, 'x', [1], [''], ['a\0b'], ['-t'], ['--import']]) refused(fixture(), env, args);
  const names = ['c', 'r', 'config', 'config-loader', 'configLoader', 'root', 'dir', 'workspace', 'setup-files', 'setupFiles'];
  const overrides = names.flatMap(name => {
    const value = ['r', 'root', 'dir'].includes(name) ? '/x' : 'a.ts';
    return [['--' + name], ['--' + name, value], ['--' + name + '=' + value], ['--no-' + name]];
  });
  overrides.push(['-tc', 'a.ts'], ['-tc=a.ts'], ['-tr', '/x'], ['-tr=/x'], ['-tuc', 'a.ts'],
    ['-c', 'a.ts'], ['-c=a.ts'], ['-ca.ts'], ['-r', '/x'], ['-r=/x'], ['-r/x'],
    ['-uc'], ['-sr'], ['-1c'], ['---c'], ['-no-config'], ['--config-loader=x'], ['--configLoader=x']);
  for (const args of overrides) {
    refused(fixture(), env, args);
    refused(fixture(), env, ['--', ...args]);
  }
});

function link(f, path, target) {
  const { lstatSync, realpathNative } = f.fs;
  f.fs.lstatSync = p => p === path ? { ...lstatSync(p), isSymbolicLink: () => true } : lstatSync(p);
  f.fs.realpathNative = p => p === path ? target : realpathNative(p);
}

function drift(bytes) {
  const copy = Buffer.from(bytes);
  copy[0] ^= 1;
  return copy;
}

test('F-14 refuse missing, redirected, unreadable or changed guards', () => {
  for (const key of ['server', 'dir', 'file']) {
    const f = fixture();
    const stat = f.fs.lstatSync;
    f.fs.lstatSync = p => {
      if (p === f[key]) throw new Error('ENOENT');
      return stat(p);
    };
    refused(f);
    for (const target of [join(root, 'other'), join(drive, 'outside')]) {
      const redirected = fixture();
      link(redirected, redirected[key], target);
      refused(redirected);
    }
  }
  const unreadable = fixture();
  unreadable.fs.readFileSync = () => { throw new Error('EACCES'); };
  refused(unreadable);
  const directory = fixture();
  const stat = directory.fs.lstatSync;
  directory.fs.lstatSync = p => stat(p === directory.file ? directory.dir : p);
  refused(directory);
  const moved = fixture();
  const real = moved.fs.realpathNative;
  moved.fs.realpathNative = p => p === moved.file ? sibling : real(p);
  refused(moved);
  for (const bytes of [Buffer.alloc(0), Buffer.from('arbitrary'), drift(lf), drift(crlf)]) refused(fixture(root, bytes));
});

test('F-15 validate the complete plan before compilation', () => {
  for (const mutate of [
    ...['https://invalid/x', 'file://host/x', 'https://user@host/x'].map(url => v => { v.argv[1] = url; }),
    v => { v.argv[1] += '?x'; }, v => { v.argv[1] += '#x'; },
    v => v.argv.shift(), v => v.argv.splice(1, 0, ...v.argv.splice(0, 2)),
    v => v.argv.unshift('--import', v.argv[1]), v => { delete v.options.env.V2_OFFLINE_GUARD; },
    (_, t) => { t.options.env.V2_OFFLINE_GUARD = '1'; }, v => { v.options.cwd = sibling; },
    v => { v.argv[2] = sibling; }, v => { v.options.shell = true; }, v => { v.cmd = sibling; },
  ]) {
    const f = fixture();
    let applied = false;
    f.ops.transformPlan = plan => {
      mutate(plan[1], plan[0]);
      applied = true;
      return plan;
    };
    refused(f);
    assert.ok(applied);
  }
});

test('F-16 recheck rejects deletion, links, edits and valid representation swaps', () => {
  for (const bytes of [lf, crlf]) {
    for (const change of [f => f.files.delete(f.file), f => link(f, f.dir, sibling),
      f => link(f, f.file, sibling), f => f.files.set(f.file, drift(bytes)),
      f => f.files.set(f.file, bytes === lf ? crlf : lf)]) {
      const f = fixture(root, bytes);
      assert.equal(runTests('server', [], env, (...call) => {
        change(f);
        return f.spy(...call);
      }, f.ops), 1);
      assert.equal(f.calls.length, 1);
      assert.equal(f.calls[0][1][1], '-p');
      assert.deepEqual(f.errors, ['Server test guard validation failed']);
    }
  }
});

test('F-17 both stages stop on malformed results and preserve positive statuses', () => {
  const abnormal = [fail, null, undefined, 0, 'ok', true, [], {}, { status: null }, { status: undefined },
    { status: NaN }, { status: 1.5 }, { status: -1 }, { status: '0' }, { status: '2' },
    { status: 0, error: new Error('secret-token') }, { status: 0, signal: 'SIGTERM' }, { status: null, signal: 'SIGKILL' }];
  assert.equal(abnormal.length, 18);
  for (const stage of [1, 2]) {
    const positive = stage === 1 ? [17] : [19, 1];
    for (const [value, expected, errors] of [
      ...abnormal.map(item => [item, 1, ['Server test launch failed']]),
      ...positive.map(status => [{ status }, status, []]),
    ]) {
      const f = fixture();
      assert.equal(runTests('server', [], env, (...call) => {
        const ok = f.spy(...call);
        if (f.calls.length !== stage) return ok;
        return value === fail ? fail() : value;
      }, f.ops), expected);
      assert.equal(f.calls.length, stage);
      assert.deepEqual(f.errors, errors);
    }
  }
});

function removed(f) {
  assert.deepEqual(f.removals, [[home, cleanup]]);
  assert.deepEqual([...f.homes], [sibling]);
}

test('F-18 unknown command throws directly and fails cleanly in CLI', () => {
  const f = fixture();
  assert.throws(() => runTests('unknown', [], env, f.spy), /Unknown isolated test command/);
  assert.equal(runIsolatedCli('unknown', [], raw, f.spy, f.ops), 1);
  assert.deepEqual(f.calls, []);
  removed(f);
});

test('F-19 ordinary non-server commands preserve arguments, working directories and environments', () => {
  const env = Object.freeze({ PATH: 'fixture-path', SQLITE_PATH: ':memory:' });
  const backendEnv = {
    ...env, PORT: '43181', HOST: '127.0.0.1',
    RATE_LIMIT_PER_MINUTE: '6000', AUTH_RATE_LIMIT_PER_MINUTE: '1200',
  };
  const path = relative => fileURLToPath(new URL(relative, import.meta.url));
  const app = path('../app/');
  const server = path('../server/');
  const step = (cwd, argv, expectedEnv = env) => [
    process.execPath, argv, { cwd, env: expectedEnv, stdio: 'inherit', windowsHide: true },
  ];
  const build = step(server, [path('../server/node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json']);
  for (const [kind, status, expected] of [
    ['app', 0, [step(app, [path('../app/node_modules/vitest/vitest.mjs'), 'run', '--config', 'vitest.config.ts', 'fixture.test.ts', '--reporter=verbose'])]],
    ['e2e', 0, [build, step(app, [path('../app/node_modules/@playwright/test/cli.js'), 'test', 'fixture.test.ts', '--reporter=verbose'])]],
    ['e2e', 17, [build]],
    ['backend', 0, [step(server, [path('../server/dist/index.js')], backendEnv)]],
    ['frontend', 0, [step(app, [path('../app/node_modules/vite/bin/vite.js'), '--mode', 'm1-test', '--host', '127.0.0.1', '--port', '43179', '--strictPort'])]],
  ]) {
    const calls = [];
    const result = runTests(kind, ['fixture.test.ts', '--reporter=verbose'], env, (...call) => {
      calls.push(structuredClone(call));
      return { status };
    });
    assert.equal(result, status, kind);
    assert.deepEqual(calls, expected, kind);
  }
});

test('F-20 CLI creates, filters, checks twice and removes only its home', () => {
  const f = fixture();
  const input = Object.freeze({ ...raw, get INIT_CWD() { f.events.push('filter'); return root; } });
  assert.equal(runIsolatedCli('server', [], input, f.spy, f.ops), 0);
  assert.equal(f.observations[0], join(drive, 'businesshub-tests-'));
  assert.deepEqual(f.events, ['create', 'filter', 'check', 'T', 'recheck', 'V', 'remove']);
  removed(f);
});

test('F-21 no cleanup before successful creation', () => {
  for (const create of [fail, () => '', () => null]) {
    const f = fixture();
    f.fs.mkdtempSync = create;
    assert.equal(runIsolatedCli('server', [], raw, f.spy, f.ops), 1);
    assert.deepEqual(f.calls, []);
    assert.deepEqual(f.removals, []);
    assert.deepEqual(f.errors, ['Isolated test command failed']);
  }
});

test('F-22 remove exactly once on every post-create failure', () => {
  for (const [mode, status, count] of [
    ['filter', 1, 0], ['preflight', 1, 0], ['build', 17, 1], ['throw', 1, 1],
    ['drift', 1, 1], ['vitest', 19, 2], ['unknown', 1, 0],
  ]) {
    const f = fixture();
    if (mode === 'preflight') f.files.delete(f.file);
    const run = (...call) => {
      const ok = f.spy(...call);
      if (mode === 'throw') fail();
      if (mode === 'build') return { status: 17 };
      if (mode === 'drift') f.files.delete(f.file);
      if (mode === 'vitest' && f.calls.length === 2) return { status: 19 };
      return ok;
    };
    assert.equal(runIsolatedCli(mode === 'unknown' ? mode : 'server', [], mode === 'filter' ? null : raw, run, f.ops), status);
    assert.equal(f.calls.length, count);
    removed(f);
  }
});

test('F-23 cleanup failure preserves earlier child failure', () => {
  for (const status of [0, 17]) {
    const f = fixture();
    f.fs.rmSync = (...args) => { f.removals.push(args); fail(); };
    assert.equal(runIsolatedCli('server', [], raw, (...call) => {
      f.spy(...call);
      return { status };
    }, f.ops), status || 1);
    assert.equal(f.calls.length, status ? 1 : 2);
    assert.deepEqual(f.removals, [[home, cleanup]]);
    assert.deepEqual(f.errors, ['Isolated test temp-home cleanup failed']);
  }
});

test('F-24 CLI refuses unknown kinds and invalid tails without launch', () => {
  for (const kind of ['unknown', 'server']) {
    const f = fixture();
    assert.equal(runIsolatedCli(kind, ['--config=secret'], raw, f.spy, f.ops), 1);
    assert.deepEqual(f.calls, []);
    assert.deepEqual(f.events, ['create', 'remove']);
    assert.deepEqual(f.errors, [kind === 'server' ? 'Server test guard validation failed' : 'Isolated test command failed']);
    removed(f);
  }
});

test('F-25 read-only default checkout matches reviewed bytes', () => {
  assert.equal(createHash('sha256').update(checkout).digest('hex').toUpperCase(), pins.get(checkout.length));
  const f = fixture();
  assert.equal(runTests('server', [], testEnvironment({}, 'fixture-home'), f.spy), 0);
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[1][1][1], new URL('../server/test/v2-offline-guard.mjs', import.meta.url).href);
});
