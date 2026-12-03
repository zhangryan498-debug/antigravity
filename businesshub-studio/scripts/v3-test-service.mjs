import { randomBytes } from "node:crypto";
import { createBusinessHubServer } from "../server/dist/app.js";
import { SqliteRepository } from "../server/dist/db/repository.js";
import { readAiStartupConfig } from "../server/dist/startup-config.js";
import { installWireTransport } from "./v3-wire-transport.mjs";

if (process.env.AI_WIRE_TEST_MODE !== "loopback") throw new Error("Test mode must be explicitly enabled");
const transport = installWireTransport(process.env.V3_STUB_ORIGIN, process.env.V3_OBSERVATION_FILE);
const models = ["synthetic-first", "synthetic-second"];
const catalog = ["openai", "anthropic", "gemini"].map(provider => ({ provider, region: "global", models: models.map(modelId => ({ modelId, displayName: modelId, price: {
  provider, region: "global", modelId, inputUsdMicrosPerMillionTokens: 2000000, outputUsdMicrosPerMillionTokens: 7000000,
  evidence: { kind: "synthetic", reference: "V3 offline wire fixture; not official pricing" },
} })) }));
const repo = new SqliteRepository(":memory:");
const defaults = Object.fromEntries(catalog.map(route => [route.provider.toUpperCase() + "_MODEL", route.models[0].modelId]));
const startup = readAiStartupConfig({ ...defaults, AI_CREDENTIAL_KEYS: JSON.stringify({ "1": randomBytes(32).toString("hex") }) }, catalog);
const server = createBusinessHubServer({ repo, ...startup, appEnv: "development", fetchImpl: transport.fetchImpl,
  corsOrigin: process.env.V3_UI_ORIGIN || "http://127.0.0.1:4173",
  providerConfig: { allowMockFallback: false, openaiApiKey: "", anthropicApiKey: "", geminiApiKey: "",
    openaiBaseUrl: "https://api.openai.com/v1", anthropicBaseUrl: "https://api.anthropic.com", geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    openaiModel: models[0], anthropicModel: models[0], geminiModel: models[0], requestTimeoutMs: 2000 } });
server.listen(Number(process.env.V3_APP_PORT || 4180), "127.0.0.1", () => console.log(`V3 real application ready on http://127.0.0.1:${server.address().port}; fallback disabled`));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { server.close(async () => { await repo.close(); transport.restore(); }); server.closeAllConnections(); });
