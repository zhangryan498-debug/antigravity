import { request as httpRequest } from "node:http";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it } from "vitest";
import { startWireStub } from "../../scripts/v3-wire-stub.mjs";
import { installWireTransport } from "../../scripts/v3-wire-transport.mjs";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";
import { readAiStartupConfig } from "../src/startup-config.js";
import { readAiRouteConfiguration } from "../src/modules/ai/configuration.js";
import { syntheticPricedModels } from "./synthetic-model-prices.js";

const cleanup: Array<() => Promise<unknown> | void> = [];
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close(); });
it.each(["ordinary", "prefixed"])("real service wire/schema/price/denial/disconnect: %s", async shape => {
  const dir = mkdtempSync(join(tmpdir(), "v3-wire-")); cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "observer.json");
  const stub = await startWireStub();
  let stopped = false; cleanup.push(async () => { if (!stopped) await stub.close(); });
  const transport = installWireTransport(stub.origin, file); cleanup.push(() => transport.restore());
  const repo = new SqliteRepository(":memory:"); cleanup.push(() => repo.close());
  const { user, tenant } = await repo.registerUserWithTenant({ email: "wire@fixture.invalid", password: "synthetic-password", displayName: "Wire", tenantName: "Wire" });
  const token = await repo.createSession(user.id, tenant.id);
  const model = { modelId: "synthetic-first", displayName: "Wire fixture" };
  const startup = readAiStartupConfig({ OPENAI_MODEL: model.modelId, AI_CREDENTIAL_KEYS: JSON.stringify({ "1": randomBytes(32).toString("hex") }) },
    [{ provider: "openai", region: "global", models: syntheticPricedModels("openai", [model]) }]);
  const server = createBusinessHubServer({ repo, ...startup, providerConfig: { allowMockFallback: false, openaiApiKey: "", requestTimeoutMs: 500 }, fetchImpl: transport.fetchImpl });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  cleanup.push(() => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const credential = `${shape === "ordinary" ? "sk-" : "sk-sp-"}${randomBytes(24).toString("hex")}`;
  const call = async (path: string, body: unknown, method = "POST") => {
    const response = await fetch(`${origin}/api/v1/tenants/${tenant.id}${path}`, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json();
    expect(JSON.stringify(payload).includes(credential)).toBe(false);
    return { status: response.status, body: payload };
  };
  expect((await call("/ai/settings", { provider: "openai", region: "global", apiKey: credential }, "PATCH")).status).toBe(200);
  expect(transport.counts.adapterRequests).toBe(0);
  const configure = async (body: unknown) => { expect((await fetch(`${stub.origin}/__v3/config`, { method: "POST", body: JSON.stringify(body) })).status).toBe(200); };
  await configure({ identity: model.modelId, inputTokens: 13, outputTokens: 29 });
  const input = { target: { kind: "site", field: "headline" } };
  const success = await call("/suggestions/generate", input);
  expect(success.status).toBe(201);
  expect(success.body.suggestion).toMatchObject({ generatedBy: `openai:${model.modelId}`, content: "Fixture result", cost: { inputTokens: 13, outputTokens: 29, estimatedUsdMicros: 229 } });
  const counts = await (await fetch(`${stub.origin}/__v3/counts`)).json();
  expect(counts.count).toBe(1); expect(counts.requests[0]).toEqual({ host: new URL(stub.origin).host, path: "/v1/chat/completions", hasAuth: true, model: model.modelId });
  for (const status of [401, 403]) { await configure({ status }); const denied = await call("/suggestions/generate", input); expect(denied.status).toBe(502); expect(denied.body.error.code).toBe("PROVIDER_HTTP_ERROR"); }
  await configure({ status: 200, identity: "wrong-model" });
  expect((await call("/suggestions/generate", input)).body.error.code).toBe("PROVIDER_IDENTITY_INVALID");
  await configure({ identity: model.modelId, content: "x".repeat(500) });
  expect((await call("/suggestions/generate", input)).body.error.code).toBe("OUTPUT_SCHEMA_INVALID");
  const rejected = await new Promise<{ status: number }>((resolve, reject) => { const req = httpRequest(`${stub.origin}/v1/chat/completions`, { method: "POST", headers: { Host: "external.invalid" } }, res => { res.resume(); resolve({ status: res.statusCode! }); }); req.on("error", reject); req.end(JSON.stringify({ model: model.modelId })); });
  expect(rejected.status).toBe(403);
  const final = await (await fetch(`${stub.origin}/__v3/counts`)).json(); expect(final.count).toBe(5); expect(final.rejectedNonLoopback).toBe(1);
  expect(JSON.stringify(final).includes(credential)).toBe(false);
  await stub.close(); stopped = true;
  const disconnected = await call("/suggestions/generate", input);
  expect(disconnected.status).toBe(502); expect(disconnected.body.error.code).toBe("PROVIDER_HTTP_ERROR");
  const observation = JSON.parse(readFileSync(file, "utf8"));
  expect(observation.adapterRequests).toBe(6); expect(observation.realHostAttempts).toBe(0); expect(observation.substituteAttempts).toBe(0);
  console.log("V3_FAIL_CLOSED " + JSON.stringify({ shape, stubRequests: final.count, denied: 2, disconnectedStatus: disconnected.status, ...observation, plaintextEvidenceHits: 0 }));
});
it("keeps official defaults without test configuration", () => {
  expect(readAiRouteConfiguration({}).map(route => route.baseUrl)).toEqual(["https://api.openai.com/v1", "https://api.anthropic.com", "https://generativelanguage.googleapis.com/v1beta", "https://dashscope.aliyuncs.com/compatible-mode/v1", "https://dashscope-intl.aliyuncs.com/compatible-mode/v1"]);
});
it("observer blocks real hosts and substitute routes before network", async () => {
  const transport = installWireTransport("http://127.0.0.1:1");
  try {
    await expect(fetch("https://example.invalid")).rejects.toThrow("External egress blocked");
    await expect(transport.fetchImpl("https://alternate.invalid/v1/chat/completions")).rejects.toThrow("Unexpected provider route");
    expect(transport.counts).toEqual({ loopbackAttempts: 0, realHostAttempts: 1, adapterRequests: 1, substituteAttempts: 1 });
  } finally { transport.restore(); }
});
