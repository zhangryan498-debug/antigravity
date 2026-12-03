import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { observeWireRequest } from "./v3-wire-transport.mjs";

export async function startWireStub(port = 0) {
  let config = { status: 200, inputTokens: 10, outputTokens: 5, content: "Fixture result", rationale: "Offline wire fixture" };
  const requests = [];
  let rejectedNonLoopback = 0;
  const server = createServer(async (req, res) => {
    const reply = (status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
    const control = ["/__v3/counts", "/__v3/config"].includes(req.url);
    const observation = control ? undefined : observeWireRequest(`http://127.0.0.1:${server.address().port}${req.url}`, { headers: req.headers });
    if (observation) {
      if (req.headers.host !== `127.0.0.1:${server.address().port}`) observation.host = "[unrecognized-host]";
      requests.push(observation);
    }
    if (req.socket.remoteAddress !== "127.0.0.1" || req.headers.host !== `127.0.0.1:${server.address().port}`) {
      rejectedNonLoopback++; return reply(403, { error: "Loopback only" });
    }
    if (req.method === "GET" && req.url === "/__v3/counts") return reply(200, { count: requests.length, rejectedNonLoopback, requests });
    let raw = "";
    try {
      for await (const chunk of req) { raw += chunk; if (Buffer.byteLength(raw) > 65536) return reply(413, { error: "Body too large" }); }
      if (observation) observation.model = observeWireRequest(`http://127.0.0.1:${server.address().port}${req.url}`, { body: raw }).model;
      const body = JSON.parse(raw || "{}");
      if (!body || typeof body !== "object" || Array.isArray(body)) return reply(400, { error: "Invalid object" });
      if (req.method === "POST" && req.url === "/__v3/config") {
        if (Object.keys(body).some(key => !["status", "identity", "inputTokens", "outputTokens", "content", "rationale"].includes(key)) ||
          (body.status !== undefined && ![200, 401, 403, 429, 500].includes(body.status)) ||
          (body.identity !== undefined && body.identity !== null && (typeof body.identity !== "string" || !/^[a-zA-Z0-9._-]{1,100}$/.test(body.identity))) ||
          ["inputTokens", "outputTokens"].some(key => body[key] !== undefined && (!Number.isSafeInteger(body[key]) || body[key] < 0)) ||
          ["content", "rationale"].some(key => body[key] !== undefined && (typeof body[key] !== "string" || body[key].length > 10000))) return reply(400, { error: "Invalid configuration" });
        config = { ...config, ...body }; return reply(200, { configured: true });
      }
      const path = req.url;
      const gemini = /^\/v1beta\/models\/([a-zA-Z0-9._-]+):generateContent$/.exec(path);
      if (req.method !== "POST" || (!new Set(["/v1/chat/completions", "/compatible-mode/v1/chat/completions", "/v1/messages"]).has(path) && !gemini)) return reply(404, { error: "Unknown wire route" });
      const model = gemini ? gemini[1] : body.model;
      if (typeof model !== "string" || !/^[a-zA-Z0-9._-]{1,100}$/.test(model)) return reply(400, { error: "Invalid model" });
      if (config.status !== 200) return reply(config.status, { error: { message: "Synthetic upstream denial" } });
      const identity = config.identity === undefined ? model : config.identity;
      const text = JSON.stringify({ content: config.content, rationale: config.rationale });
      if (gemini) return reply(200, { modelVersion: identity, candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: config.inputTokens, candidatesTokenCount: config.outputTokens } });
      if (path === "/v1/messages") return reply(200, { model: identity, content: [{ type: "text", text }], usage: { input_tokens: config.inputTokens, output_tokens: config.outputTokens } });
      return reply(200, { model: identity, choices: [{ message: { content: text } }], usage: { prompt_tokens: config.inputTokens, completion_tokens: config.outputTokens } });
    } catch { reply(400, { error: "Invalid wire request" }); }
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", resolve); });
  return { origin: `http://127.0.0.1:${server.address().port}`, server, close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }) };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stub = await startWireStub(Number(process.env.V3_STUB_PORT || 4195));
  console.log(`V3 loopback stub ${stub.origin}`);
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, async () => { await stub.close(); });
}
