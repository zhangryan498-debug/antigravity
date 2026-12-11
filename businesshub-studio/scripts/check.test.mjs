import assert from "node:assert/strict";
import test from "node:test";
import { ESLint } from "../app/node_modules/eslint/lib/api.js";
import { fileURLToPath } from "node:url";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkEnvironment, checkSteps, runChecks, WS1_VISUAL_GATE } from "./check.mjs";

test("check strips ambient credentials, database settings and runtime injection", () => {
  const env = checkEnvironment({ PATH: "runtime-path", SystemRoot: "system-path",
    OPENAI_API_KEY: "synthetic", SHOPIFY_TOKEN_SECRET: "synthetic", DATABASE_URL: "synthetic",
    NODE_OPTIONS: "--require synthetic", VITE_API_PROXY_TARGET: "https://example.invalid",
    SQLITE_PATH: "developer-data.sqlite", APP_ENV: "production" });
  for (const key of ["OPENAI_API_KEY", "SHOPIFY_TOKEN_SECRET", "DATABASE_URL", "NODE_OPTIONS"]) {
    assert.equal(Object.hasOwn(env, key), false);
  }
  assert.equal(env.PATH, "runtime-path");
  assert.equal(env.SQLITE_PATH, ":memory:");
  assert.equal(env.VITE_API_PROXY_TARGET, "http://127.0.0.1:43180");
  assert.equal(env.APP_ENV, "development");
});

test("linter accepts TS/TSX and blocks debugger statements", async () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const eslint = new ESLint({ cwd: root, overrideConfigFile: `${root}/app/eslint.config.mjs` });
  const good = await eslint.lintText("export const value: number = 1;", { filePath: "app/src/lint-probe.ts" });
  assert.equal(good[0].errorCount, 0);
  const bad = await eslint.lintText("debugger;", { filePath: "server/src/lint-probe.ts" });
  assert.ok(bad[0].messages.some(message => message.ruleId === "no-debugger" && message.severity === 2));
});

test("check preserves a failed stage's exit code and stops before the next stage", () => {
  const dir = mkdtempSync(join(tmpdir(), "businesshub-check-probe-"));
  const fakeNpm = join(dir, "npm.mjs");
  const calls = join(dir, "calls.txt");
  try {
    writeFileSync(fakeNpm, `import { appendFileSync } from 'node:fs';
      appendFileSync(${JSON.stringify(calls)}, process.argv.slice(2).join(' ') + '\\n');
      process.exit(17);`);
    assert.equal(runChecks(fakeNpm, {}), 17);
    assert.equal(readFileSync(calls, "utf8"), "--prefix app run lint\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("check runs the WS1 visual drift gate right after lint, via node, not npm", () => {
  const steps = checkSteps("npm-cli.js");
  assert.deepEqual(steps.map(([label]) => label).slice(0, 3),
    ["app: lint", "ws1: visual drift gate (VS-GOV-01)", "app: test:tooling"]);
  assert.deepEqual(steps[1][1], [WS1_VISUAL_GATE]);
  assert.equal(WS1_VISUAL_GATE, "scripts/ws1-visual-check.mjs");
  assert.equal(steps.length, 10);
});

for (const code of [1, 2]) {
  test(`check preserves the drift gate's exit code ${code} and stops before test:tooling`, () => {
    const dir = mkdtempSync(join(tmpdir(), "businesshub-check-gate-"));
    const fakeNpm = join(dir, "npm.mjs");
    const fakeGate = join(dir, "gate.mjs");
    const calls = join(dir, "calls.txt");
    try {
      writeFileSync(fakeNpm, `import { appendFileSync } from 'node:fs';
        appendFileSync(${JSON.stringify(calls)}, process.argv.slice(2).join(' ') + '\\n');
        process.exit(0);`);
      writeFileSync(fakeGate, `import { appendFileSync } from 'node:fs';
        appendFileSync(${JSON.stringify(calls)}, 'gate\\n');
        process.exit(${code});`);
      assert.equal(runChecks(fakeNpm, {}, fakeGate), code);
      assert.equal(readFileSync(calls, "utf8"), "--prefix app run lint\ngate\n");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
