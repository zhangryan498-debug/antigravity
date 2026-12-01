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

export function runChecks(npmCli, source = process.env) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const steps = [
    ["app", "lint"], ["app", "test:tooling"],
    ["app", "typecheck"], ["server", "typecheck"],
    ["app", "build:check"], ["server", "build"],
    ["app", "test"], ["server", "test"], ["app", "test:e2e:check"],
  ];
  for (const [folder, script] of steps) {
    console.log(`\n[check] ${folder}: ${script}`);
    const result = spawnSync(process.execPath, [npmCli, "--prefix", folder, "run", script], {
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
