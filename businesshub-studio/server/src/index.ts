import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { AppEnv } from "./app.js";
import type { Repository } from "./db/repository.js";
import type { AssetSanitizerAndScanner } from "./modules/hosting/assetValidator.js";
import type { DomainChecks } from "./modules/hosting/domainVerifier.js";
import type { PrivateStorage } from "./modules/hosting/mediaIntake.js";

const entryUrl = import.meta.url;

type OfflineHosting = {
  scan: AssetSanitizerAndScanner;
  checks: DomainChecks;
  storage?: PrivateStorage;
};

// Only a trusted offline caller can supply the Tier 1 doubles. Never infer proof from missing configuration.
export async function startHostingDaemon(repo: Repository, sqlitePath: string, offline?: OfflineHosting) {
  if (!offline) return;
  const { scan, checks, storage: injected } = offline;
  const memory = sqlitePath === ":memory:";
  if (repo.driver !== "sqlite" || memory === Boolean(repo.mediaRoot) ||
      typeof scan !== "function" || !checks ||
      [checks.expected, checks.txt, checks.ingress, checks.tls].some(fn => typeof fn !== "function") ||
      (injected !== undefined && (!memory || !injected ||
        [injected.put, injected.read, injected.remove].some(fn => typeof fn !== "function"))))
    throw new Error("Offline hosting requires SQLite and complete Tier 1 adapters");

  const { createJobWorker } = await import("./modules/hosting/jobWorker.js");
  const { LocalHostingAdapter } = await import("./modules/hosting/localAdapter.js");
  const { privateMediaStorage } = await import("./modules/hosting/mediaIntake.js");
  const storage = injected ?? privateMediaStorage(repo.mediaRoot);
  const adapter = new LocalHostingAdapter({ sqlitePath, hostedDataDir: repo.mediaRoot ?? "" }, storage, undefined, checks);
  return createJobWorker(repo, {
    storage, assets: { tier: "tier1", scan }, hosting: adapter, production: { adapter },
  }).start(() => console.error("[BusinessHub Hosting] poll failed"));
}

export async function main(offline?: OfflineHosting) {
  const { createBusinessHubServer, executeServerAutomationRun } = await import("./app.js");
  const { PostgresRepository, SqliteRepository } = await import("./db/repository.js");
  const { readShopifyConfig, validateCredentialKeys } = await import("./modules/shopify/credentials.js");
  const { readAiStartupConfig, readRateLimitConfig } = await import("./startup-config.js");
  const { createListingTick } = await import("./modules/workspace/listingScheduler.js");

  const PORT = Number(process.env.PORT || 4180);
  const HOST = process.env.HOST || "127.0.0.1";
  const serverDirectory = fileURLToPath(new URL("../", entryUrl));
  const APP_ENV: AppEnv =
    process.env.APP_ENV === "production" || process.env.NODE_ENV === "production"
      ? "production"
      : "development";
  if (offline && APP_ENV === "production") throw new Error("Offline hosting requires development mode");
  const aiConfig = readAiStartupConfig(process.env);
  const shopifyConfig = readShopifyConfig(process.env);
  // Fail before opening a database when production explicitly enables real Shopify.
  if (APP_ENV === "production" && shopifyConfig.realShopifyEnabled) validateCredentialKeys(shopifyConfig.tokenEncryptionKeys);
  let repo: Repository;
  let sqlitePath = resolve(serverDirectory, "data/businesshub.sqlite");
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl && /^postgres(ql)?:\/\//i.test(databaseUrl)) {
    if (offline) throw new Error("Offline hosting requires SQLite");
    const ddlPath = resolve(serverDirectory, "sql/postgres-schema.sql");
    repo = await PostgresRepository.connect(databaseUrl, ddlPath);
    console.log(`[BusinessHub Server] Connected to PostgreSQL repository (${APP_ENV}).`);
  } else {
    const configuredSqlitePath = process.env.SQLITE_PATH?.trim();
    if (configuredSqlitePath) {
      sqlitePath = configuredSqlitePath === ":memory:"
        ? ":memory:"
        : resolve(process.cwd(), configuredSqlitePath);
    } else {
      const legacySqlitePath = resolve(process.cwd(), "data/businesshub.sqlite");
      if (legacySqlitePath !== sqlitePath && existsSync(legacySqlitePath)) {
        if (existsSync(sqlitePath)) {
          console.warn(`[BusinessHub Server] Using package SQLite database at ${sqlitePath}. Legacy database also exists at ${legacySqlitePath}.`);
        } else {
          console.warn(`[BusinessHub Server] Using legacy SQLite database at ${legacySqlitePath}. No package database exists at ${sqlitePath}.`);
          sqlitePath = legacySqlitePath;
        }
      }
    }
    repo = new SqliteRepository(sqlitePath);
    console.log(`[BusinessHub Server] Using SQLite repository at ${sqlitePath} (${APP_ENV})`);
  }

  const server = createBusinessHubServer({
    repo, appEnv: APP_ENV, ...shopifyConfig, ...aiConfig, ...readRateLimitConfig(process.env, APP_ENV),
  });
  const listingTick = createListingTick(repo);
  await listingTick();
  const stopHosting = await startHostingDaemon(repo, sqlitePath, offline).catch(async error => {
    await repo.close();
    throw error;
  });
  server.listen(PORT, HOST, () => {
    console.log(
      `[BusinessHub Server] Modular monolith listening on http://${HOST}:${PORT} (profile=${APP_ENV})`,
    );
  });

  // P1-B 后台定时巡检轮询器（每 60 秒检查已开启定时调度的租户是否到达 intervalMinutes）
  const schedulerTimer = setInterval(async () => {
    void listingTick();
    try {
      const tenantIds = await repo.listEnabledScheduledTenants();
      const nowMs = Date.now();
      for (const tenantId of tenantIds) {
        const cfg = await repo.getSchedulerConfig(tenantId);
        if (!cfg.enabled) continue;
        const lastMs = cfg.lastRunAt ? Date.parse(cfg.lastRunAt) : 0;
        const dueMs = cfg.intervalMinutes * 60_000;
        if (!lastMs || nowMs - lastMs >= dueMs) {
          await executeServerAutomationRun({
            repo,
            tenantId,
            actorId: "system:scheduler",
            triggerSource: "scheduler",
          });
        }
      }
    } catch (err) {
      console.error("[BusinessHub Scheduler] tick error:", err);
    }
  }, 60_000);
  schedulerTimer.unref();

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(schedulerTimer);
    const drained = stopHosting?.();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await drained;
    await repo.close();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

if (!process.argv || (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(entryUrl))) main().catch(error => {
  console.error(error instanceof Error ? error.message : "Server startup failed");
  process.exitCode = 1;
});
