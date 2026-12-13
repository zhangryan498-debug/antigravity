import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createBusinessHubServer, executeServerAutomationRun, type AppEnv } from "./app.js";
import { PostgresRepository, SqliteRepository, type Repository } from "./db/repository.js";
import { readShopifyConfig, validateCredentialKeys } from "./modules/shopify/credentials.js";
import { readAiStartupConfig, readRateLimitConfig } from "./startup-config.js";

import { createListingTick } from "./modules/workspace/listingScheduler.js";

const PORT = Number(process.env.PORT || 4180);
const HOST = process.env.HOST || "127.0.0.1";
const serverDirectory = fileURLToPath(new URL("../", import.meta.url));
const APP_ENV: AppEnv =
  process.env.APP_ENV === "production" || process.env.NODE_ENV === "production"
    ? "production"
    : "development";

async function main() {
  const aiConfig = readAiStartupConfig(process.env);
  const shopifyConfig = readShopifyConfig(process.env);
  // Fail before opening a database when production explicitly enables real Shopify.
  if (APP_ENV === "production" && shopifyConfig.realShopifyEnabled) validateCredentialKeys(shopifyConfig.tokenEncryptionKeys);
  let repo: Repository;
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl && /^postgres(ql)?:\/\//i.test(databaseUrl)) {
    const ddlPath = resolve(serverDirectory, "sql/postgres-schema.sql");
    repo = await PostgresRepository.connect(databaseUrl, ddlPath);
    console.log(`[BusinessHub Server] Connected to PostgreSQL repository (${APP_ENV}).`);
  } else {
    const configuredSqlitePath = process.env.SQLITE_PATH?.trim();
    let sqlitePath = resolve(serverDirectory, "data/businesshub.sqlite");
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
    await new Promise<void>(resolve => server.close(() => resolve()));
    await repo.close();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : "Server startup failed");
  process.exitCode = 1;
});
