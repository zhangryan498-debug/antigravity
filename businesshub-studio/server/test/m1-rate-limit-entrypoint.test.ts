import { spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const elevated = { RATE_LIMIT_PER_MINUTE: "6000", AUTH_RATE_LIMIT_PER_MINUTE: "1200" };

describe("M1 check rate limits through the real built entry point (memory SQLite)", () => {
  it.each([
    { name: "development raises ordinary limit", env: { ...elevated }, auth: false, count: 601, last: 200 },
    { name: "development raises auth limit", env: { ...elevated }, auth: true, count: 121, last: 422 },
    { name: "default ordinary limit stays 600", env: {}, auth: false, count: 601, last: 429 },
    { name: "default auth limit stays 120", env: {}, auth: true, count: 121, last: 429 },
    ...["APP_ENV", "NODE_ENV"].flatMap(flag => [
      { name: `${flag}=production ignores ordinary override`, env: { ...elevated, [flag]: "production" }, auth: false, count: 181, last: 429 },
      { name: `${flag}=production ignores auth override`, env: { ...elevated, [flag]: "production" }, auth: true, count: 31, last: 429 },
    ]),
  ])("$name", async ({ env, auth, count, last }) => {
    const reservation = createServer();
    await new Promise<void>(resolve => reservation.listen(0, "127.0.0.1", resolve));
    const port = (reservation.address() as AddressInfo).port;
    await new Promise<void>(resolve => reservation.close(() => resolve()));
    const child = spawn(process.execPath, ["dist/index.js"], {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      env: {
        SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, TEMP: process.env.TEMP,
        APP_ENV: "development", NODE_ENV: "test", CORS_ORIGINS: "http://127.0.0.1",
        SQLITE_PATH: ":memory:", PORT: String(port), HOST: "127.0.0.1", SHOPIFY_REAL_ENABLED: "false",
        ...env,
      },
      stdio: ["ignore", "pipe", "pipe"], windowsHide: true, timeout: 25_000,
    });
    const stopped = new Promise<void>(resolve => child.once("exit", () => resolve()));
    let output = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`Startup timed out: ${output}`)), 5000);
        child.stdout.on("data", chunk => {
          output += String(chunk);
          if (output.includes(`listening on http://127.0.0.1:${port}`)) resolve();
        });
        child.stderr.on("data", chunk => { output += String(chunk); });
        child.once("error", reject);
        child.once("exit", code => reject(new Error(`Startup exited ${code}: ${output}`)));
      });
      clearTimeout(timer);
      const path = auth ? "/api/v1/auth/login" : "/api/v1/health";
      for (let n = 1; n <= count; n++) {
        const response = await fetch(`http://127.0.0.1:${port}${path}`, auth ? {
          method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
        } : undefined);
        const body = await response.json();
        expect(response.status, `request ${n}`).toBe(n === count ? last : auth ? 422 : 200);
        if (response.status === 429) expect(body.error.code).toBe("RATE_LIMITED");
      }
    } finally {
      clearTimeout(timer);
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await stopped;
    }
  }, 20_000);
});
