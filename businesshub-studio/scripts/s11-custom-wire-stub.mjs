import { createServer, request } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createBusinessHubServer } from "../server/dist/app.js";
import { SqliteRepository } from "../server/dist/db/repository.js";
import { OutboundClient } from "../server/dist/modules/outbound.js";
import { readAiStartupConfig } from "../server/dist/startup-config.js";

const host = "127.0.0.1";
const fixture = "custom.example";
const baseUrl = "https://" + fixture;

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
  const text = test ? (script.invalidTest ? "not JSON" : '{"ok":true}')
    : JSON.stringify({content: "Offline suggestion", rationale: "Offline fixture"});
  if (gemini) return {modelVersion: id, usageMetadata: usage, candidates: [{content: {parts: [{text}]}}]};
  if (anthropic) return {model: id, usage, content: [{type: "text", text}]};
  return {model: id, usage, choices: [{message: {content: text}}]};
}

function wire(script, counts, calls) {
  const credentials = new Map();
  return createServer(async (req, res) => {
    if (req.socket.remoteAddress !== host || req.headers.host !== fixture) {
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
      if (discovery && fingerprint) credentials.set(protocol, fingerprint);
      const authenticated = !!fingerprint;
      const sameCredential = authenticated && credentials.get(protocol) === fingerprint;
      calls.push({protocol, action: discovery ? "list" : test ? "test" : "generate", authenticated, sameCredential, model});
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
// fixture name in memory. The sole actual socket destination is the local stub.
export async function startCustomStack(createVite) {
  const counts = {browserExternal: 0, realHostAttempts: 0, nonLoopbackRejected: 0, sends: 0};
  const calls = [];
  const script = {};
  const stub = wire(script, counts, calls);
  const dir = await mkdtemp(join(tmpdir(), "s11-f4-"));
  const startup = readAiStartupConfig({AI_CREDENTIAL_KEYS: JSON.stringify({"1": randomBytes(32).toString("hex")})}, []);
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
      lookup: async name => name === fixture ? [{address: "93.184.216.34", family: 4}] : deny(),
      httpRequest: deny,
      httpsRequest(options, receive) {
        if (options.hostname !== "93.184.216.34" || options.headers.Host !== fixture || options.port !== 443) return deny();
        counts.sends++;
        return request({...options, protocol: "http:", hostname: host, port: stubPort}, receive);
      },
    };
    async function start() {
      repo = new SqliteRepository(join(dir, "custom.sqlite"));
      api = createBusinessHubServer({repo, ...startup, corsOrigin: origin, appEnv: "development",
        outboundClient: new OutboundClient(transport), customTestTransport: transport, fetchImpl: deny,
        providerConfig: {allowMockFallback: false, openaiApiKey: "", anthropicApiKey: "", geminiApiKey: ""}});
      apiPort = await listen(api, apiPort);
    }
    await start();
    const local = "http://" + host + ":" + apiPort;
    vite = await createVite({mode: "m1-test", cacheDir: join(dir, "vite"), server: {middlewareMode: true, hmr: false,
      proxy: {"/api": {target: local, changeOrigin: true}}}});
    return {origin, local, baseUrl, counts, calls, script, ports: [stubPort, uiPort, apiPort],
      get repo() { return repo; }, async restart() { await stop(); await start(); }, shutdown};
  } catch (error) {
    await shutdown();
    throw error;
  }
}
