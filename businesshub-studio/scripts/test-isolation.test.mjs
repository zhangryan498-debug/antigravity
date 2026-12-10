import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runTests, testEnvironment } from './test.mjs';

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
    assert.equal(runTests(kind, [], {}, () => { calls++; return { status: 17 }; }), 17);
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
