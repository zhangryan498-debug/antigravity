import { existsSync, readFileSync } from "node:fs";
import { Server, Socket } from "node:net";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerOptions } from "../src/app.js";
import { readShopifyConfig, validateCredentialKeys } from "../src/modules/shopify/credentials.js";
import * as startupConfig from "../src/startup-config.js";
import { createListingTick } from "../src/modules/workspace/listingScheduler.js";
import { syntheticPricedModels } from "./synthetic-model-prices.js";

const entryUrl = new URL("../src/index.ts", import.meta.url);
const entryPath = fileURLToPath(entryUrl);
const source = readFileSync(entryPath, "utf8");
const serverDirectory = fileURLToPath(new URL("../", import.meta.url));
const launchDirectory = resolve(serverDirectory, "..");
const bundledSchema = resolve(serverDirectory, "sql/postgres-schema.sql");
const packageSqlite = resolve(serverDirectory, "data/businesshub.sqlite");
const legacySqlite = resolve(launchDirectory, "data/businesshub.sqlite");
const model = { modelId: "synthetic-b4", displayName: "Synthetic B4" };
const catalog = [{ provider: "openai", region: "global", models: syntheticPricedModels("openai", [model]) }];

async function start(entry: string, env: NodeJS.ProcessEnv = {}, existingPaths: string[] = []) {
  const handlers = new Map<string, () => void>();
  const exit = vi.fn();
  const repo = {
    close: vi.fn(async () => {}),
    listListingSourceTenants: vi.fn(async () => ["fixture-tenant"]),
    reconcileStoredListing: vi.fn(async (_tenantId: string) => {}),
  };
  const connect = vi.fn(async (_url: string, _schema: string) => repo);
  const openSqlite = vi.fn();
  const errors = vi.fn();
  const warn = vi.fn();
  const fileExists = vi.fn((path: string) => existingPaths.includes(path));
  const timer = { unref: vi.fn() };
  const clearInterval = vi.fn();
  let finishHttpClose: (() => void) | undefined;
  const server = {
    listen: vi.fn(),
    close: vi.fn((callback?: () => void) => { finishHttpClose = callback; }),
  };
  const createBusinessHubServer = vi.fn((_options: ServerOptions) => server);
  const modules = new Map<string, unknown>([
    ["node:fs", { existsSync: fileExists }],
    ["node:path", { resolve }],
    ["node:url", { fileURLToPath }],
    ["./app.js", { createBusinessHubServer }],
    ["./db/repository.js", {
      PostgresRepository: { connect },
      SqliteRepository: class {
        close = repo.close;
        listListingSourceTenants = repo.listListingSourceTenants;
        reconcileStoredListing = repo.reconcileStoredListing;
        constructor(path: string) { openSqlite(path); }
      },
    }],
    ["./modules/shopify/credentials.js", { readShopifyConfig, validateCredentialKeys }],
    ["./startup-config.js", startupConfig],
    ["./modules/workspace/listingScheduler.js", { createListingTick }],
  ]);

  // Run the real entry point with fake I/O and process state. Expose its startup promise.
  const script = entry.replace("import.meta.url", "entryHref").replace("void main().catch", "main().catch");
  const { outputText } = ts.transpileModule(script, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: entryPath,
  });
  const process = { env, cwd: () => launchDirectory, on: handlers.set.bind(handlers), exit };
  await runInNewContext(outputText, {
    exports: {}, entryHref: entryUrl.href, URL, catalog, process, fetch: globalThis.fetch,
    require(id: string) {
      if (!modules.has(id)) throw new Error(`Unexpected entry point dependency: ${id}`);
      return modules.get(id);
    },
    console: { log: vi.fn(), warn, error: errors }, setInterval: () => timer, clearInterval,
  }, { filename: entryPath });

  expect(errors).not.toHaveBeenCalled();
  expect(server.listen).toHaveBeenCalledTimes(1);
  expect(repo.listListingSourceTenants).toHaveBeenCalledTimes(1);
  expect(repo.reconcileStoredListing).toHaveBeenCalledExactlyOnceWith("fixture-tenant");
  expect(repo.reconcileStoredListing).toHaveBeenCalledBefore(server.listen);
  return { handlers, exit, repo, connect, openSqlite, timer, clearInterval, server, createBusinessHubServer, warn, fileExists,
    finishHttpClose: () => finishHttpClose?.() };
}

const cases = [
  {
    name: "SIGTERM shutdown ordering",
    baselineName: "waits for HTTP shutdown before closing the repository and exiting",
    baseline: { beforeClose: [0, 0], afterClose: [1, 1] },
    control: () => source.replace("    await new Promise<void>(resolve => server.close(() => resolve()));", "    server.close();"),
    expected: { beforeClose: [1, 1], afterClose: [1, 1] },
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
    baselineName: "resolves the packaged schema and new default database from the server directory",
    baseline: { schema: bundledSchema, sqlite: packageSqlite },
    control: () => source
      .replace('resolve(serverDirectory, "sql/postgres-schema.sql")', 'resolve(process.cwd(), "sql/postgres-schema.sql")')
      .replace('resolve(serverDirectory, "data/businesshub.sqlite")', 'resolve(process.cwd(), "data/businesshub.sqlite")'),
    expected: {
      schema: resolve(launchDirectory, "sql/postgres-schema.sql"),
      sqlite: legacySqlite,
    },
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

describe("W1-S10-F03 SQLite path compatibility", () => {
  it("opens the legacy database and warns with both paths when only legacy exists", async () => {
    const f = await start(source, {}, [legacySqlite]);
    expect(f.openSqlite).toHaveBeenCalledExactlyOnceWith(legacySqlite);
    expect(f.warn).toHaveBeenCalledTimes(1);
    expect(f.warn.mock.calls[0]?.[0]).toContain(legacySqlite);
    expect(f.warn.mock.calls[0]?.[0]).toContain(packageSqlite);
  });

  it("uses the package path without a warning when neither database exists", async () => {
    const f = await start(source);
    expect(f.openSqlite).toHaveBeenCalledExactlyOnceWith(packageSqlite);
    expect(f.warn).not.toHaveBeenCalled();
  });

  it("opens the package database and warns about legacy when both exist", async () => {
    const f = await start(source, {}, [legacySqlite, packageSqlite]);
    expect(f.openSqlite).toHaveBeenCalledExactlyOnceWith(packageSqlite);
    expect(f.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(legacySqlite));
  });

  it.each([
    ["custom.sqlite", resolve(launchDirectory, "custom.sqlite")],
    [resolve(serverDirectory, "custom.sqlite"), resolve(serverDirectory, "custom.sqlite")],
    [":memory:", ":memory:"],
  ])("honors the explicit override %s", async (configuredPath, expectedPath) => {
    const f = await start(source, { SQLITE_PATH: ` ${configuredPath} ` }, [legacySqlite, packageSqlite]);
    expect(f.openSqlite).toHaveBeenCalledExactlyOnceWith(expectedPath);
    expect(f.fileExists).not.toHaveBeenCalled();
    expect(f.warn).not.toHaveBeenCalled();
  });
});
