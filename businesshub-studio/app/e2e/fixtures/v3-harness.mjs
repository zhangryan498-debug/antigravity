// A1r2 V3-S2 fixture: real BusinessHub server behind the accepted V3-S1 loopback
// wire transport. Differences from scripts/v3-test-service.mjs (left unchanged):
// file-backed SQLite (V3_DB_PATH) and caller-held credential keys so a restart
// keeps tenants, credentials and remembered picks; an extra fixture region for
// openai; and V3_CATALOG=narrow, which drops synthetic-second from openai/global
// so a remembered pick becomes genuinely unavailable. Never logs credentials.
import { createBusinessHubServer } from "../../../server/dist/app.js";
import { SqliteRepository } from "../../../server/dist/db/repository.js";
import * as startupConfig from "../../../server/dist/startup-config.js";
import { installWireTransport } from "../../../scripts/v3-wire-transport.mjs";

const env = process.env;
if (env.AI_WIRE_TEST_MODE !== "loopback") throw new Error("Test mode must be explicitly enabled");
for (const name of ["V3_STUB_ORIGIN", "V3_OBSERVATION_FILE", "V3_DB_PATH", "V3_APP_PORT", "V3_UI_ORIGIN", "V3_CREDENTIAL_KEYS"]) {
  if (!env[name]) throw new Error(`${name} is required`);
}

export const FIXTURE_REGION = "eu-west-fixture";
const transport = installWireTransport(env.V3_STUB_ORIGIN, env.V3_OBSERVATION_FILE);
const narrow = env.V3_CATALOG === "narrow";
const price = (provider, region, modelId) => ({
  provider, region, modelId, inputUsdMicrosPerMillionTokens: 2000000, outputUsdMicrosPerMillionTokens: 7000000,
  evidence: { kind: "synthetic", reference: "V3 offline wire fixture; not official pricing" },
});
const list = (provider, region, ids) => ({ provider, region, models: ids.map(modelId => ({ modelId, displayName: modelId, price: price(provider, region, modelId) })) });
const both = ["synthetic-first", "synthetic-second"];
const catalog = [
  list("openai", "global", narrow ? ["synthetic-first"] : both),
  list("anthropic", "global", both),
  list("gemini", "global", both),
];
const defaults = { OPENAI_MODEL: "synthetic-first", ANTHROPIC_MODEL: "synthetic-first", GEMINI_MODEL: "synthetic-first" };
const startup = startupConfig.readAiStartupConfig({ ...defaults, AI_CREDENTIAL_KEYS: env.V3_CREDENTIAL_KEYS }, catalog);
const fixtureRoute = {
  provider: "openai", region: FIXTURE_REGION, baseUrl: "https://api.openai.com/v1", serverModel: "synthetic-first",
  eligibleModels: both.map(modelId => ({ modelId, displayName: modelId, price: price("openai", FIXTURE_REGION, modelId) })),
};
const rateLimits = typeof startupConfig.readRateLimitConfig === "function"
  ? startupConfig.readRateLimitConfig({ ...env, RATE_LIMIT_PER_MINUTE: "6000", AUTH_RATE_LIMIT_PER_MINUTE: "1200" }, "development") : {};
const repo = new SqliteRepository(env.V3_DB_PATH);
const server = createBusinessHubServer({
  repo, ...startup, ...rateLimits, aiConfiguredRoutes: [...startup.aiConfiguredRoutes, fixtureRoute],
  appEnv: "development", fetchImpl: transport.fetchImpl, corsOrigin: env.V3_UI_ORIGIN,
  providerConfig: { allowMockFallback: false, openaiApiKey: "", anthropicApiKey: "", geminiApiKey: "",
    openaiBaseUrl: "https://api.openai.com/v1", anthropicBaseUrl: "https://api.anthropic.com", geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    openaiModel: "synthetic-first", anthropicModel: "synthetic-first", geminiModel: "synthetic-first", requestTimeoutMs: 2000 },
});
server.listen(Number(env.V3_APP_PORT), "127.0.0.1", () => console.log(`V3 harness ready ${narrow ? "narrow" : "full"} catalog; fallback disabled`));
const stop = () => server.close(async () => { await repo.close(); transport.restore(); process.exit(0); });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { stop(); server.closeAllConnections(); });
process.on("message", message => { if (message === "stop") { stop(); server.closeAllConnections(); } });
