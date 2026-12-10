import { existsSync, readFileSync } from "node:fs";
import { Server, Socket } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerOptions } from "../src/app.js";
import { readShopifyConfig, validateCredentialKeys } from "../src/modules/shopify/credentials.js";
import * as startupConfig from "../src/startup-config.js";
import { syntheticPricedModels } from "./synthetic-model-prices.js";

const entryUrl = new URL("../src/index.ts", import.meta.url);
const entryPath = fileURLToPath(entryUrl);
const source = readFileSync(entryPath, "utf8");
const serverDirectory = fileURLToPath(new URL("../", import.meta.url));
const launchDirectory = resolve(serverDirectory, "..");
const bundledSchema = resolve(serverDirectory, "sql/postgres-schema.sql");
const model = { modelId: "synthetic-b4", displayName: "Synthetic B4" };
const catalog = [{ provider: "openai", region: "global", models: syntheticPricedModels("openai", [model]) }];

async function start(entry: string, env: NodeJS.ProcessEnv = {}) {
  const handlers = new Map<string, () => void>();
  const exit = vi.fn();
  const repo = { close: vi.fn(async () => {}) };
  const connect = vi.fn(async (_url: string, _schema: string) => repo);
  const openSqlite = vi.fn();
  const errors = vi.fn();
  const timer = { unref: vi.fn() };
  const clearInterval = vi.fn();
  let finishHttpClose: (() => void) | undefined;
  const server = {
    listen: vi.fn(),
    close: vi.fn((callback?: () => void) => { finishHttpClose = callback; }),
  };
  const createBusinessHubServer = vi.fn((_options: ServerOptions) => server);
  const modules = new Map<string, unknown>([
    ["node:path", { resolve }],
    ["./app.js", { createBusinessHubServer }],
    ["./db/repository.js", {
      PostgresRepository: { connect },
      SqliteRepository: class {
        close = repo.close;
        constructor(path: string) { openSqlite(path); }
      },
    }],
    ["./modules/shopify/credentials.js", { readShopifyConfig, validateCredentialKeys }],
    ["./startup-config.js", startupConfig],
  ]);

  // Run the real entry point with fake I/O and process state. Expose its startup promise.
  const { outputText } = ts.transpileModule(entry.replace("void main().catch", "main().catch"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: entryPath,
  });
  const process = { env, cwd: () => launchDirectory, on: handlers.set.bind(handlers), exit };
  await runInNewContext(outputText, {
    exports: {}, __dirname: dirname(entryPath), catalog, process,
    require(id: string) {
      if (!modules.has(id)) throw new Error(`Unexpected entry point dependency: ${id}`);
      return modules.get(id);
    },
    console: { log: vi.fn(), error: errors }, setInterval: () => timer, clearInterval,
  }, { filename: entryPath });

  expect(errors).not.toHaveBeenCalled();
  expect(server.listen).toHaveBeenCalledTimes(1);
  return { handlers, exit, repo, connect, openSqlite, timer, clearInterval, server, createBusinessHubServer,
    finishHttpClose: () => finishHttpClose?.() };
}

const cases = [
  {
    name: "SIGTERM shutdown ordering",
    baselineName: "closes the repository and exits before HTTP shutdown finishes",
    baseline: { beforeClose: [1, 1], afterClose: [1, 1] },
    control: () => source.replace("    server.close();", "    await new Promise(resolve => server.close(resolve));"),
    expected: { beforeClose: [0, 0], afterClose: [1, 1] },
    async observe(entry: string) {
      const f = await start(entry, { SQLITE_PATH: ":memory:" });
      f.handlers.get("SIGTERM")!();
      await new Promise<void>(resolve => setImmediate(resolve));
      expect(f.clearInterval).toHaveBeenCalledWith(f.timer);
      expect(f.server.close).toHaveBeenCalledTimes(1);
      const beforeClose = [f.repo.close.mock.calls.length, f.exit.mock.calls.length];
      f.finishHttpClose();
      await new Promise<void>(resolve => setImmediate(resolve));
      return { beforeClose, afterClose: [f.repo.close.mock.calls.length, f.exit.mock.calls.length] };
    },
  },
  {
    name: "database paths from a different launch directory",
    baselineName: "resolves both paths relative to the launch directory",
    baseline: {
      schema: resolve(launchDirectory, "sql/postgres-schema.sql"),
      sqlite: resolve(launchDirectory, "data/businesshub.sqlite"),
    },
    control: () => source
      .replace('resolve(process.cwd(), "sql/postgres-schema.sql")', 'resolve(__dirname, "../sql/postgres-schema.sql")')
      .replace("resolve(process.cwd(), rawSqlitePath)", 'resolve(__dirname, "..", rawSqlitePath)'),
    expected: { schema: bundledSchema, sqlite: resolve(serverDirectory, "data/businesshub.sqlite") },
    async observe(entry: string) {
      expect(existsSync(bundledSchema)).toBe(true);
      const pg = await start(entry, { DATABASE_URL: "postgres://fixture.invalid/businesshub" });
      const sqlite = await start(entry);
      return { schema: pg.connect.mock.calls[0]?.[1], sqlite: sqlite.openSqlite.mock.calls[0]?.[0] };
    },
  },
  {
    name: "OpenAI startup catalog",
    baselineName: "returns an empty eligible catalog by default",
    baseline: [],
    control: () => source.replace("readAiStartupConfig(process.env)", "readAiStartupConfig(process.env, catalog)"),
    expected: [model.modelId],
    async observe(entry: string) {
      const f = await start(entry, {
        SQLITE_PATH: ":memory:",
        AI_TENANT_ROUTES: '{"tenant":{"provider":"openai","region":"global"}}',
        OPENAI_MODEL: model.modelId,
      });
      const context = f.createBusinessHubServer.mock.calls[0]?.[0].aiModelConfiguration?.tenant;
      expect(context).toMatchObject({ provider: "openai", region: "global", serverModel: model.modelId });
      return context?.eligibleModels.map(item => item.modelId);
    },
  },
];

beforeEach(() => {
  const reject = () => { throw new Error("W1-S10-F03 must run without network sockets"); };
  vi.spyOn(Server.prototype, "listen").mockImplementation(reject);
  vi.spyOn(Socket.prototype, "connect").mockImplementation(reject);
  vi.spyOn(globalThis, "fetch").mockImplementation(reject);
});

afterEach(() => {
  try {
    expect(Server.prototype.listen).not.toHaveBeenCalled();
    expect(Socket.prototype.connect).not.toHaveBeenCalled();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
  }
});

describe.each(cases)("W1-S10-F03 $name", ({ baselineName, baseline, control, expected, observe }) => {
  it(baselineName, async () => {
    expect(await observe(source)).toEqual(baseline);
  });

  it("matches the expected result with the in-memory control", async () => {
    expect(await observe(control())).toEqual(expected);
  });
});
