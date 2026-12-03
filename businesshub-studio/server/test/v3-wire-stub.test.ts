import { request as httpRequest } from "node:http";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it } from "vitest";
import { startWireStub } from "../../scripts/v3-wire-stub.mjs";
import { assertWireOperation, installWireTransport } from "../../scripts/v3-wire-transport.mjs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { checkEnvironment } from "../../scripts/check.mjs";
import { bailianAdapter, runValidatedSuggestionGeneration } from "../src/modules/ai/providers.js";
import { createDefaultStudioSeed, providerOutputSchema } from "../src/contracts.js";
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
  await configure({ identity: null });
  const missingIdentity = await call("/suggestions/generate", input);
  expect(missingIdentity.status).toBe(502);
  expect(missingIdentity.body.error.code).toBe("PROVIDER_IDENTITY_INVALID");
  await configure({ identity: model.modelId, content: "x".repeat(500) });
  expect((await call("/suggestions/generate", input)).body.error.code).toBe("OUTPUT_SCHEMA_INVALID");
  await configure({ content: "" });
  expect((await call("/suggestions/generate", input)).body.error.code).toBe("OUTPUT_SCHEMA_INVALID");
  const rejected = await new Promise<{ status: number }>((resolve, reject) => { const req = httpRequest(`${stub.origin}/v1/chat/completions`, { method: "POST", headers: { Host: "external.invalid" } }, res => { res.resume(); resolve({ status: res.statusCode! }); }); req.on("error", reject); req.end(JSON.stringify({ model: model.modelId })); });
  expect(rejected.status).toBe(403);
  const final = await (await fetch(`${stub.origin}/__v3/counts`)).json(); expect(final.count).toBe(8); expect(final.rejectedNonLoopback).toBe(1);
  expect(JSON.stringify(final).includes(credential)).toBe(false);
  await stub.close(); stopped = true;
  const disconnected = await call("/suggestions/generate", input);
  expect(disconnected.status).toBe(502); expect(disconnected.body.error.code).toBe("PROVIDER_HTTP_ERROR");
  const observation = JSON.parse(readFileSync(file, "utf8"));
  expect(observation.adapterRequests).toBe(8); expect(observation.realHostAttempts).toBe(0); expect(observation.substituteAttempts).toBe(0);
  assertWireOperation(observation.requests, Array.from({ length: 8 }, () => ({ host: "api.openai.com", path: "/v1/chat/completions", hasAuth: true, model: model.modelId })));
  console.log("V3_FAIL_CLOSED " + JSON.stringify({ shape, stubRequests: final.count, denied: 2, missingIdentityStatus: missingIdentity.status, missingIdentityCode: missingIdentity.body.error.code, disconnectedStatus: disconnected.status, ...observation, plaintextEvidenceHits: 0 }));
});

it("forwards string, URL and Request exactly once with identical safe observations", async () => {
  const stub = await startWireStub(); cleanup.push(() => stub.close());
  const transport = installWireTransport(stub.origin); cleanup.push(() => transport.restore());
  const url = "https://api.openai.com/v1/chat/completions";
  const key = randomBytes(24).toString("hex");
  const init = { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify({ model: "synthetic-first" }) };
  const guardedFetch = globalThis.fetch;
  let unconsumedBodies = 0;
  globalThis.fetch = (input, options) => {
    if (input instanceof Request && new URL(input.url).pathname === "/v1/chat/completions") {
      expect(input.bodyUsed).toBe(false); unconsumedBodies++;
      expect(input.method).toBe("POST");
      expect(input.headers.get("authorization") === `Bearer ${key}`).toBe(true);
    }
    return guardedFetch(input, options);
  };
  for (const [form, input, options] of [["string", url, init], ["URL", new URL(url), init], ["Request", new Request(url, init), undefined]] as const) {
    const response = await transport.fetchImpl(input, options);
    expect(response.status).toBe(200); expect((await response.json()).model).toBe("synthetic-first");
    console.log("V3_FETCH_INPUT " + JSON.stringify({ form, status: response.status, forwarded: 1 }));
  }
  const expected = { host: "api.openai.com", path: "/v1/chat/completions", hasAuth: true, model: "synthetic-first" };
  assertWireOperation(transport.requests, [expected, expected, expected]);
  expect(transport.counts).toEqual({ loopbackAttempts: 3, realHostAttempts: 0, adapterRequests: 3, substituteAttempts: 0 });
  const received = await (await fetch(`${stub.origin}/__v3/counts`)).json();
  expect(received.count).toBe(3); expect(received.requests.map((r: { model: string; hasAuth: boolean }) => [r.model, r.hasAuth])).toEqual(Array.from({ length: 3 }, () => ["synthetic-first", true]));
  expect(unconsumedBodies).toBe(3);
  expect(JSON.stringify({ received, requests: transport.requests }).includes(key)).toBe(false);
});

it.each(["all", "headers", "body", "method"])("preserves Request fields and applies init override: %s", async override => {
  const stub = await startWireStub(); cleanup.push(() => stub.close());
  const transport = installWireTransport(stub.origin); cleanup.push(() => transport.restore());
  const key = randomBytes(24).toString("hex"), replacement = randomBytes(24).toString("hex");
  const overridesHeaders = override === "all" || override === "headers";
  const overridesBody = override === "all" || override === "body";
  const overridesMethod = override === "all" || override === "method";
  const original = new Request("https://api.openai.com/v1/chat/completions", { method: overridesMethod ? "PUT" : "POST",
    headers: { Authorization: `Bearer ${key}`, "x-discard-if-overridden": "fixture" }, body: JSON.stringify({ model: "synthetic-first" }) });
  const init = { ...(overridesHeaders ? { headers: { Authorization: `Bearer ${replacement}` } } : {}),
    ...(overridesBody ? { body: JSON.stringify({ model: "synthetic-second" }) } : {}), ...(overridesMethod ? { method: "POST" } : {}) };
  const guardedFetch = globalThis.fetch;
  globalThis.fetch = (input, options) => {
    if (input instanceof Request) {
      expect(input.bodyUsed).toBe(false); expect(input.method).toBe("POST");
      expect(input.headers.get("authorization") === `Bearer ${overridesHeaders ? replacement : key}`).toBe(true);
      expect(input.headers.has("x-discard-if-overridden")).toBe(!overridesHeaders);
    }
    return guardedFetch(input, options);
  };
  const response = await transport.fetchImpl(original, init);
  expect(response.status).toBe(200);
  const model = overridesBody ? "synthetic-second" : "synthetic-first";
  expect((await response.json()).model).toBe(model);
  assertWireOperation(transport.requests, [{ host: "api.openai.com", path: "/v1/chat/completions", hasAuth: true, model }]);
  expect(transport.counts).toEqual({ loopbackAttempts: 1, realHostAttempts: 0, adapterRequests: 1, substituteAttempts: 0 });
});

it.each(["openai", "anthropic", "gemini", "bailian-cn", "bailian-intl"])("production parsing for advertised wire: %s", async provider => {
  const stub = await startWireStub(); cleanup.push(() => stub.close());
  const transport = installWireTransport(stub.origin); cleanup.push(() => transport.restore());
  const key = randomBytes(24).toString("hex");
  const state = createDefaultStudioSeed();
  const cfg = { allowMockFallback: false, openaiApiKey: key, anthropicApiKey: key, geminiApiKey: key, bailianApiKey: key,
    openaiModel: "synthetic-first", anthropicModel: "synthetic-first", geminiModel: "synthetic-first", bailianModel: "qwen3.8-max",
    ...(provider.startsWith("bailian") ? { modelRegion: provider === "bailian-cn" ? "cn-beijing" : "ap-southeast-1", modelPrice: {
      provider: "bailian", region: provider === "bailian-cn" ? "cn-beijing" : "ap-southeast-1", modelId: "qwen3.8-max", inputUsdMicrosPerMillionTokens: 2000000, outputUsdMicrosPerMillionTokens: 7000000,
      evidence: { kind: "synthetic" as const, reference: "V3 offline fixture only" } } } : {}) };
  if (provider.startsWith("bailian")) {
    const result = await bailianAdapter.generate({ target: { kind: "site", field: "headline" }, state, maxChars: 100 }, cfg, transport.fetchImpl);
    expect(providerOutputSchema.parse(result.rawObject).content).toBe("Fixture result"); expect(result.provider).toBe("bailian"); expect(result.estimatedUsdMicros).toBe(55);
  } else {
    const result = await runValidatedSuggestionGeneration(provider as "openai" | "anthropic" | "gemini", { kind: "site", field: "headline" }, state, cfg, { tenantId: "wire-fixture", fetchImpl: transport.fetchImpl });
    expect(result.output.content).toBe("Fixture result"); expect(result.provider).toBe(provider); expect(result.inputTokens).toBe(10); expect(result.outputTokens).toBe(5);
  }
  expect(transport.requests).toHaveLength(1); expect(transport.requests[0].hasAuth).toBe(true);
  expect(transport.counts.realHostAttempts).toBe(0);
});

it("retains distinct official destinations and detects wrong host/model/extra and rejected attempts", async () => {
  const stub = await startWireStub(); let stopped = false;
  cleanup.push(async () => { if (!stopped) await stub.close(); });
  const transport = installWireTransport(stub.origin); cleanup.push(() => transport.restore());
  const input = { method: "POST", body: JSON.stringify({ model: "qwen3.8-max" }) };
  const expected = { host: "dashscope.aliyuncs.com", path: "/compatible-mode/v1/chat/completions", hasAuth: false, model: "qwen3.8-max" };
  await transport.fetchImpl("https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions", input);
  await transport.fetchImpl("https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions", input);
  expect(transport.requests[1].host).toBe("dashscope-intl.aliyuncs.com");
  expect(() => assertWireOperation(transport.requests.slice(1), [expected])).toThrow("Unexpected wire operation");
  await transport.fetchImpl("https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions", { ...input, body: JSON.stringify({ model: "synthetic-second" }) });
  expect(() => assertWireOperation(transport.requests.slice(2), [expected])).toThrow("Unexpected wire operation");
  expect(() => assertWireOperation(transport.requests, [expected])).toThrow("Unexpected wire operation");
  expect((await transport.fetchImpl("https://api.openai.com/v1/chat/completions", { ...input, body: "{}" })).status).toBe(400);
  expect((await transport.fetchImpl("https://api.openai.com/v1/chat/completions", { ...input, body: "{" })).status).toBe(400);
  expect((await (await fetch(`${stub.origin}/__v3/counts`)).json()).count).toBe(5);
  expect(transport.requests[4].model).toBe("[unavailable]");
  await expect(transport.fetchImpl("not a URL", input)).rejects.toThrow("Invalid provider route");
  expect(transport.requests[5].host).toBe("[unavailable]");
  await fetch(`${stub.origin}/__v3/config`, { method: "POST", body: JSON.stringify({ status: 403 }) });
  const before = transport.requests.length;
  expect((await transport.fetchImpl("https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions", input)).status).toBe(403);
  assertWireOperation(transport.requests.slice(before), [expected]);
  await stub.close(); stopped = true;
  await expect(transport.fetchImpl("https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions", input)).rejects.toThrow();
  expect(() => assertWireOperation(transport.requests.slice(before), [expected])).toThrow("Unexpected wire operation");
  expect(transport.counts.adapterRequests).toBe(8); expect(transport.counts.realHostAttempts).toBe(0);
  console.log("V3_OBSERVATION_REMEDIATION " + JSON.stringify({ attempts: transport.counts.adapterRequests, distinctRegions: true, wrongHostDetected: true, wrongModelDetected: true, extraAfterStopDetected: true, malformedCounted: true, denialAttempts: 1, externalCalls: 0 }));
});

it.each(["ordinary", "prefixed"])("actual launcher resolves and clears selected pin: %s", async shape => {
  const stub = await startWireStub(); cleanup.push(() => stub.close());
  const dir = mkdtempSync(join(tmpdir(), "v3-process-")); cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  const observationFile = join(dir, "observer.json");
  const processUnderTest = spawn(process.execPath, [fileURLToPath(new URL("../../scripts/v3-test-service.mjs", import.meta.url))], {
    env: { ...checkEnvironment(process.env), AI_WIRE_TEST_MODE: "loopback", V3_STUB_ORIGIN: stub.origin, V3_APP_PORT: "0", V3_OBSERVATION_FILE: observationFile }, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  cleanup.push(async () => { if (processUnderTest.exitCode === null && processUnderTest.signalCode === null) await new Promise<void>(resolve => { processUnderTest.once("exit", () => resolve()); processUnderTest.kill(); }); });
  const origin = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Launcher readiness timeout")), 8000);
    processUnderTest.once("error", () => { clearTimeout(timer); reject(new Error("Launcher failed")); });
    processUnderTest.once("exit", () => { clearTimeout(timer); reject(new Error("Launcher exited before readiness")); });
    processUnderTest.stdout.on("data", chunk => { const match = /ready on (http:\/\/127\.0\.0\.1:\d+)/.exec(String(chunk)); if (match) { clearTimeout(timer); resolve(match[1]); } });
    processUnderTest.stderr.resume();
  });
  const register = await fetch(`${origin}/api/v1/auth/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "process@fixture.invalid", password: "synthetic-password", displayName: "Process", tenantName: "Process" }) });
  expect(register.status).toBe(201); const account = await register.json();
  const credential = `${shape === "ordinary" ? "sk-" : "sk-sp-"}${randomBytes(24).toString("hex")}`;
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await fetch(`${origin}/api/v1/tenants/${account.tenant.id}${path}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${account.token}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const payload = await res.json(); expect(JSON.stringify(payload).includes(credential)).toBe(false); return { status: res.status, body: payload };
  };
  expect((await call("/ai/settings", "PATCH", { provider: "openai", region: "global", apiKey: credential })).status).toBe(200);
  const list = await call("/ai/models"); expect(list.body.defaultUnavailable).toBe(false); expect(list.body.effectiveDefault.modelId).toBe("synthetic-first");
  const input = { target: { kind: "site", field: "headline" } };
  expect((await call("/suggestions/generate", "POST", { ...input, model: "synthetic-second" })).status).toBe(201);
  expect((await call("/ai/models")).body.rememberedModel.modelId).toBe("synthetic-second");
  expect((await call("/suggestions/generate", "POST", input)).status).toBe(201);
  expect((await call("/ai/models")).body.rememberedModel).toBeNull();
  const observation = JSON.parse(readFileSync(observationFile, "utf8"));
  assertWireOperation(observation.requests, ["synthetic-second", "synthetic-first"].map(model => ({ host: "api.openai.com", path: "/v1/chat/completions", hasAuth: true, model })));
  expect(observation.realHostAttempts).toBe(0); expect(observation.substituteAttempts).toBe(0);
  console.log("V3_LAUNCHER_REMEDIATION " + JSON.stringify({ shape, defaultModel: "synthetic-first", receivedModels: observation.requests.map((r: {model: string}) => r.model), pinCleared: true, realHostAttempts: 0, substituteAttempts: 0 }));
}, 15000);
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
