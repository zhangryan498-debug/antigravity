import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Only host/runtime paths survive. Never inherit database URLs, provider keys or NODE_OPTIONS.
export function checkEnvironment(source) {
  const allowed = /^(path|systemroot|windir|comspec|pathext|temp|tmp|home|userprofile|localappdata|appdata|playwright_browsers_path)$/i;
  return {
    ...Object.fromEntries(Object.entries(source).filter(([key]) => allowed.test(key))),
    CI: "1", APP_ENV: "development", SQLITE_PATH: ":memory:",
    SHOPIFY_REAL_ENABLED: "false", VITE_API_PROXY_TARGET: "http://127.0.0.1:43180",
  };
}

export const WS1_VISUAL_GATE = "scripts/ws1-visual-check.mjs";

// Ordered plan: [label, argv for process.execPath]. The WS1 drift gate (VS-GOV-01)
// runs right after lint: zero-network, needs only app/node_modules/typescript.
export function checkSteps(npmCli, gate = WS1_VISUAL_GATE) {
  const npm = (folder, script) => [`${folder}: ${script}`, [npmCli, "--prefix", folder, "run", script]];
  return [
    npm("app", "lint"),
    ["ws1: visual drift gate (VS-GOV-01)", [gate]],
    npm("app", "test:tooling"),
    npm("app", "typecheck"), npm("server", "typecheck"),
    npm("app", "build:check"), npm("server", "build"),
    npm("app", "test"), npm("server", "test"), npm("app", "test:e2e:check"),
  ];
}

export function runChecks(npmCli, source = process.env, gate = WS1_VISUAL_GATE) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  for (const [label, args] of checkSteps(npmCli, gate)) {
    console.log(`\n[check] ${label}`);
    const result = spawnSync(process.execPath, args, {
      cwd: root, env: checkEnvironment(source), stdio: "inherit", windowsHide: true,
    });
    if (result.error) console.error(result.error.message);
    if (result.status !== 0) return result.status ?? 1;
  }
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.env.npm_execpath) throw new Error("Run npm --prefix app run check");
  process.exitCode = runChecks(process.env.npm_execpath);
}
