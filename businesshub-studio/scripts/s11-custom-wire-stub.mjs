import { createServer, request } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { mock } from "node:test";
import { AiRequestBudget, runValidatedSuggestionGeneration } from "../server/dist/modules/ai/providers.js";
import { generateCustomOpenAi, discoverCustomModels } from "../server/dist/modules/ai/custom.js";
import { createDefaultStudioSeed } from "../server/dist/contracts.js";
import { once } from "node:events";
import { createBusinessHubServer } from "../server/dist/app.js";
import { SqliteRepository } from "../server/dist/db/repository.js";
import { OutboundClient } from "../server/dist/modules/outbound.js";
import { readAiStartupConfig } from "../server/dist/startup-config.js";

const host = "127.0.0.1";
const fixture = "custom.example";
const baseUrl = "https://" + fixture;

const isFixture = name => name === fixture || /^gateway-\d+\.example$/.test(name);
const modelId = "catalog-fixture";
const price = {provider: "openai", region: "global", modelId, inputUsdMicrosPerMillionTokens: 2000000,
  outputUsdMicrosPerMillionTokens: 7000000, evidence: {kind: "synthetic", reference: "Offline accounting fixture"}};
const legacyBase = "https://legacy.example";

// Accelerate only the generation deadline. Keep the real abort and persistence paths.
export async function stallGeneration(script, generate) {
  const original = OutboundClient.prototype.timedSend;
  const deadline = mock.method(OutboundClient.prototype, "timedSend", function(url, input, ms, custom) {
    return original.call(this, url, input, custom && ms === 25000 ? 250 : ms, custom);
  });
  script.delayMs = 3000;
  try { return await generate(); }
  finally { deadline.mock.restore(); delete script.delayMs; }
}

export async function stallTest(script, send) {
  const original = OutboundClient.prototype.timedSend;
  const deadlines = [];
  const hook = mock.method(OutboundClient.prototype, "timedSend", function(url, input, ms, custom) {
    deadlines.push(ms);
    return original.call(this, url, input, custom && ms === 15000 ? 500 : ms, custom);
  });
  script.delayMs = 3000;
  try { await send(); return deadlines; }
  finally { hook.mock.restore(); delete script.delayMs; }
}

export function observeDebits() {
  const methods = ["reserve", "consume"].map(key => mock.method(AiRequestBudget.prototype, key));
  return () => methods.reduce((sum, method) => {
    method.mock.restore();
    return sum + method.mock.callCount();
  }, 0);
}

async function listen(server, port = 0) {
  server.listen(port, host);
  await once(server, "listening");
  return server.address().port;
}

async function close(server) {
  if (!server?.listening) return;
  const done = once(server, "close");
  server.close();
  server.closeAllConnections();
  await done;
}

export async function guardBrowser(page, origin, counts) {
  if (new URL(origin).hostname !== host) throw Error("Expected local UI");
  const session = await page.context().newCDPSession(page);
  session.on("Fetch.requestPaused", ({requestId, request}) => {
    const local = new URL(request.url).origin === origin;
    if (!local) counts.browserExternal++;
    const action = local ? session.send("Fetch.continueRequest", {requestId})
      : session.send("Fetch.failRequest", {requestId, errorReason: "BlockedByClient"});
    void action.catch(error => {
      // Navigation may cancel an already paused local request.
      if (local && (page.isClosed() || error.message.includes("Invalid InterceptionId"))) return;
      throw error;
    });
  });
  await session.send("Fetch.enable", {patterns: [{urlPattern: "*", requestStage: "Request"}]});
}

function listResponse(script, gemini) {
  if (script.list === "malformed") return {};
  const ids = script.list === "empty" ? [] : script.list === "partial"
    ? ["alpha", "bad?", "alpha", "Alpha", "beta"] : ["alpha", "beta"];
  return gemini ? {models: ids.map(id => ({name: "models/" + id}))} : {data: ids.map(id => ({id}))};
}

function reply(script, protocol, model, test) {
  const gemini = protocol === "gemini-generate-content";
  const anthropic = protocol === "anthropic-messages";
  const input = gemini ? "promptTokenCount" : anthropic ? "input_tokens" : "prompt_tokens";
  const output = gemini ? "candidatesTokenCount" : anthropic ? "output_tokens" : "completion_tokens";
  const values = {partial: undefined, negative: -1, decimal: 0.5, nonnumeric: "1", normal: 5};
  const usage = script.usage === "absent" ? undefined : {[input]: 10, [output]: values[script.usage ?? "normal"]};
  const identity = {equal: model, mismatch: "other", missing: undefined, empty: "", whitespace: "   "};
  const id = identity[script.identity ?? "equal"];
  const text = test ? (script.invalidTest === "ok_field_mismatch" ? JSON.stringify({ok: false, detail: script.canary})
    : script.invalidTest ? script.canary ?? "not JSON" : '{"ok":true}')
    : JSON.stringify({content: "Offline suggestion", rationale: "Offline fixture"});
  if (gemini) return {modelVersion: id, usageMetadata: usage, candidates: [{content: {parts: [{text}]}}]};
  if (anthropic) return {model: id, usage, content: [{type: "text", text}]};
  return {model: id, usage, choices: [{message: {content: text}}]};
}

function wire(script, counts, calls) {
  const credentials = new Map();
  let firstFingerprint;
  return createServer(async (req, res) => {
    if (req.socket.remoteAddress !== host || (!isFixture(req.headers.host) && req.headers.host !== host + ":" + req.socket.localPort)) {
      counts.nonLoopbackRejected++;
      return res.writeHead(403).end();
    }
    try {
      const path = req.url;
      const discovery = req.method === "GET";
      const gemini = !!req.headers["x-goog-api-key"] || path.endsWith(":generateContent");
      const anthropic = !!req.headers["anthropic-version"];
      const protocol = anthropic ? "anthropic-messages" : gemini ? "gemini-generate-content" : "openai-compatible";
      const match = /^\/models\/([^/]+):generateContent$/.exec(path);
      const valid = discovery ? path === (anthropic ? "/v1/models" : "/models")
        : req.method === "POST" && (gemini ? match : path === (anthropic ? "/v1/messages" : "/chat/completions"));
      if (!valid) return res.writeHead(404).end();
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const body = discovery ? {} : JSON.parse(raw);
      const model = match ? decodeURIComponent(match[1]) : body.model;
      const test = (body.messages?.[0]?.content ?? body.contents?.[0]?.parts?.[0]?.text) === 'Reply with {"ok":true}.';
      const header = req.headers[anthropic ? "x-api-key" : gemini ? "x-goog-api-key" : "authorization"];
      const fingerprint = header && createHash("sha256").update(header).digest("hex");
      firstFingerprint ??= fingerprint;
      if (discovery && fingerprint) credentials.set(protocol, fingerprint);
      const authenticated = !!fingerprint;
      const sameCredential = authenticated && credentials.get(protocol) === fingerprint;
      calls.push({protocol, action: discovery ? "list" : test ? "test" : "generate", authenticated, sameCredential, model, matchesFirst: authenticated && fingerprint === firstFingerprint,
        hostname: req.headers.host, route: req.headers["x-fixture-route"] ?? "custom",
        reasoningEffort: body.reasoning_effort ?? body.output_config?.effort ?? body.thinking?.effort
          ?? body.generationConfig?.thinkingConfig?.thinkingLevel,
        maxTokens: body.max_tokens ?? body.generationConfig?.maxOutputTokens});
      if (test) {
        calls.at(-1).syntheticOnly = isDeepStrictEqual(body, {
          model, messages: [{role: "user", content: 'Reply with {"ok":true}.'}], max_tokens: 16,
        });
        calls.at(-1).authHeaders = ["authorization", "x-api-key", "x-goog-api-key"].filter(k => k in req.headers).length;
        if (script.gate) {
          script.gate.enter();
          await script.gate.release;
        }
      }
      if (discovery && script.discoveryGate) {
        script.discoveryGate.enter();
        await script.discoveryGate.release;
      }
      if (script.disconnect) return req.socket.destroy();
      const payload = discovery ? listResponse(script, gemini) : reply(script, protocol, model, test);
      const data = discovery && script.list === "non-json" ? "not JSON" : JSON.stringify(payload);
      const status = script.status ?? 200;
      const send = () => res.writeHead(status, {"Content-Type": "application/json"}).end(data);
      if (!script.delayMs) return send();
      const timer = setTimeout(send, script.delayMs);
      res.once("close", () => clearTimeout(timer));
    } catch {
      res.writeHead(400).end();
    }
  });
}

// Save validation requires HTTPS even in development. Resolve only the reserved
// fixture names in memory. The sole actual socket destination is the local stub.
export async function startCustomStack(createVite, accounting = false) {
  const counts = {browserExternal: 0, realHostAttempts: 0, nonLoopbackRejected: 0, sends: 0};
  const calls = [];
  const script = {};
  const stub = wire(script, counts, calls);
  const dir = await mkdtemp(join(tmpdir(), "s11-f4-"));
  const catalog = accounting ? [{provider: "openai", region: "global", models: [{modelId, displayName: modelId, price}]}] : [];
  const startup = readAiStartupConfig({...(accounting && {OPENAI_MODEL: modelId}),
    AI_CREDENTIAL_KEYS: JSON.stringify({"1": randomBytes(32).toString("hex")})}, catalog);
  const officialBase = startup.aiConfiguredRoutes.find(route => route.provider === "openai").baseUrl;
  let repo, api, vite, apiPort;
  const ui = createServer((req, res) => vite.middlewares(req, res));
  const deny = () => { counts.realHostAttempts++; throw Error("Outside offline fixture"); };
  async function stop() {
    await close(api);
    await repo?.close();
    repo = undefined;
  }
  async function shutdown() {
    try {
      await close(ui);
      await vite?.close();
      await stop();
    } finally {
      await close(stub);
      await rm(dir, {recursive: true, force: true, maxRetries: 3});
    }
  }
  try {
    const stubPort = await listen(stub);
    const uiPort = await listen(ui);
    const origin = "http://" + host + ":" + uiPort;
    const transport = {
      allowCustomLoopback: true,
      lookup: async name => isFixture(name) ? [{address: script.denyDestination ? host : "93.184.216.34", family: 4}] : deny(),
      httpRequest(options, receive) {
        if (options.hostname !== host || options.port !== stubPort || options.headers.Host !== host + ":" + stubPort) return deny();
        counts.sends++;
        return request(options, receive);
      },
      httpsRequest(options, receive) {
        if (options.hostname !== "93.184.216.34" || !isFixture(options.headers.Host) || options.port !== 443) return deny();
        counts.sends++;
        return request({...options, protocol: "http:", hostname: host, port: stubPort}, receive);
      },
    };
    const client = new OutboundClient(transport);
    async function fetchImpl(url, init) {
      const route = url === officialBase + "/chat/completions" ? "official"
        : url === legacyBase + "/chat/completions" ? "legacy" : deny();
      counts.sends++;
      return fetch("http://" + host + ":" + stubPort + "/chat/completions", {...init, redirect: "error",
        headers: {...init.headers, "x-fixture-route": route}});
    }
    // Exercise the same four server entry points as B6, with sockets instead of mocked responses.
    const state = createDefaultStudioSeed();
    const target = {kind: "site", field: "headline"};
    const apiKey = randomBytes(24).toString("hex");
    function round(bucket) {
      const config = {configName: "fixture", apiKey, presetModels: [], baseUrl: "https://gateway-" + bucket + ".example"};
      const generate = route => runValidatedSuggestionGeneration("openai", target, state,
        {...route, openaiApiKey: apiKey, openaiModel: modelId}, {tenantId: "tenant-" + bucket, fetchImpl});
      return Promise.allSettled([
        discoverCustomModels(config, client),
        generateCustomOpenAi(config, {configRef: "fixture", revision: 1, model: "alpha"}, {target, state}, client),
        generate({modelRegion: "global", modelPrice: price}),
        generate({openaiBaseUrl: legacyBase}),
      ]);
    }
    async function dbContains(needle) {
      const bytes = Buffer.from(needle);
      if (!bytes.length) throw Error("Expected non-empty needle");
      repo.db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
      const files = [await readFile(join(dir, "custom.sqlite"))];
      for (const sidecar of ["custom.sqlite-wal", "custom.sqlite-shm"]) {
        try {
          files.push(await readFile(join(dir, sidecar)));
        } catch (error) {
          if (error?.code !== "ENOENT") throw error;
        }
      }
      return files.some(file => file.includes(bytes));
    }
    async function start() {
      repo = new SqliteRepository(join(dir, "custom.sqlite"));
      api = createBusinessHubServer({repo, ...startup, corsOrigin: origin, appEnv: "development",
        outboundClient: client, customTestTransport: transport, customTestNow: () => script.now ?? Date.now(), fetchImpl: accounting ? fetchImpl : deny,
        providerConfig: {allowMockFallback: false, openaiApiKey: accounting ? apiKey : "", ...(accounting && {openaiBaseUrl: legacyBase, openaiModel: modelId}), anthropicApiKey: "", geminiApiKey: ""}});
      apiPort = await listen(api, apiPort);
    }
    await start();
    const local = "http://" + host + ":" + apiPort;
    vite = await createVite({root: fileURLToPath(new URL("../app", import.meta.url)), mode: "m1-test", cacheDir: join(dir, "vite"), server: {middlewareMode: true, hmr: false,
      proxy: {"/api": {target: local, changeOrigin: true}}}});
    return {origin, local, baseUrl, counts, calls, script, round, modelId, dbContains,
      custom: (actor, action) => repo.customAi({...actor, action}, startup.aiCredentialKeys), ports: [stubPort, uiPort, apiPort],
      get repo() { return repo; }, async restart() { await stop(); await start(); }, shutdown};
  } catch (error) {
    await shutdown();
    throw error;
  }
}
