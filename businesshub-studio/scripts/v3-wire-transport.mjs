import { writeFileSync } from "node:fs";

const officialHosts = new Set(["api.openai.com", "api.anthropic.com", "generativelanguage.googleapis.com", "dashscope.aliyuncs.com", "dashscope-intl.aliyuncs.com"]);
const fixtureModels = new Set(["synthetic-first", "synthetic-second", "qwen3.8-max"]);

// Never retain arbitrary URL parts, request bodies or header values, even on parse failure.
export function observeWireRequest(input, init) {
  const row = { host: "[unavailable]", path: "[unavailable]", hasAuth: false, model: "[unavailable]" };
  try {
    const url = new URL(input instanceof Request ? input.url : String(input));
    row.host = officialHosts.has(url.hostname) ? url.hostname : url.hostname === "127.0.0.1" ? url.host : "[unrecognized-host]";
    const gemini = /^\/v1beta\/models\/([^/]+):generateContent$/.exec(url.pathname);
    if (["/v1/chat/completions", "/compatible-mode/v1/chat/completions", "/v1/messages"].includes(url.pathname)) row.path = url.pathname;
    else if (gemini) row.path = `/v1beta/models/${fixtureModels.has(gemini[1]) ? gemini[1] : "[unrecognized-model]"}:generateContent`;
    else row.path = "[unrecognized-path]";
    let model;
    if (gemini) model = gemini[1];
    else { try { model = JSON.parse(String(init?.body ?? ""))?.model; } catch { /* unavailable */ } }
    if (model !== undefined) row.model = fixtureModels.has(model) ? model : "[unrecognized-model]";
  } catch { /* unavailable */ }
  try { const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)); row.hasAuth = ["authorization", "x-api-key", "x-goog-api-key"].some(name => headers.has(name)); } catch { /* unavailable */ }
  return row;
}

export function assertWireOperation(actual, expected) {
  if (actual.length !== expected.length || actual.some((row, i) => ["host", "path", "hasAuth", "model"].some(key => row[key] !== expected[i][key]))) throw new Error("Unexpected wire operation: host, path, model, auth presence or attempt count differs");
}

export function installWireTransport(origin, observationFile) {
  const stub = new URL(origin);
  if (stub.protocol !== "http:" || stub.hostname !== "127.0.0.1" || !stub.port || stub.pathname !== "/" || stub.search || stub.hash || stub.username || stub.password) throw new Error("Explicit loopback stub origin required");
  const nativeFetch = globalThis.fetch;
  const counts = { loopbackAttempts: 0, realHostAttempts: 0, adapterRequests: 0, substituteAttempts: 0 };
  const requests = [];
  const persist = () => { if (observationFile) writeFileSync(observationFile, JSON.stringify({ ...counts, requests }, null, 2)); };
  persist();
  // Independent observer remains active after the stub stops; redirects never leave loopback.
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.username || url.password) {
      counts.realHostAttempts++; persist(); throw new Error("External egress blocked before network");
    }
    counts.loopbackAttempts++; persist();
    return nativeFetch(input, { ...init, redirect: "error" });
  };
  const fetchImpl = async (input, init) => {
    counts.adapterRequests++;
    const observation = observeWireRequest(input, init);
    requests.push(observation);
    persist();
    let request;
    try { request = new Request(input, init); }
    catch { counts.substituteAttempts++; persist(); throw new Error("Invalid provider route blocked"); }
    const url = new URL(request.url);
    const allowed = url.protocol === "https:" && !url.port && !url.search && !url.hash && !url.username && !url.password && (
      url.hostname === "api.openai.com" && url.pathname === "/v1/chat/completions" ||
      url.hostname === "api.anthropic.com" && url.pathname === "/v1/messages" ||
      url.hostname === "generativelanguage.googleapis.com" && /^\/v1beta\/models\/[a-zA-Z0-9._-]+:generateContent$/.test(url.pathname) ||
      ["dashscope.aliyuncs.com", "dashscope-intl.aliyuncs.com"].includes(url.hostname) && url.pathname === "/compatible-mode/v1/chat/completions");
    if (!allowed) { counts.substituteAttempts++; persist(); throw new Error("Unexpected provider route blocked"); }
    // Inspect only a clone; Request applies init overrides without consuming the forward body.
    const body = request.body ? await request.clone().text() : undefined;
    Object.assign(observation, observeWireRequest(request.url, { headers: request.headers, body }));
    persist();
    // Only the destination changes; production adapters construct and parse the wire payload.
    return globalThis.fetch(new Request(`${stub.origin}${url.pathname}`, request));
  };
  return { fetchImpl, counts, requests, restore: () => { globalThis.fetch = nativeFetch; } };
}
