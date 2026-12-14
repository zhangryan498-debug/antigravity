import { afterAll, describe, expect, it, vi } from "vitest";
const p6 = await vi.hoisted(async () => {
  const { createRequire, syncBuiltinESMExports } = await import('node:module');
  const require = createRequire(import.meta.url);
  const attempts: string[] = [];
  const blocked = (name: string) => function () { attempts.push(name); throw new Error(`P6 blocked: ${name}`); };
  const originals: Array<() => void> = [];
  const verifyRestored: Array<() => void> = [];
  const guard = (object: Record<string, any>, name: string, label = name) => {
    if (typeof object[name] !== 'function') return;
    const original = object[name];
    const descriptor = Object.getOwnPropertyDescriptor(object, name);
    object[name] = new Proxy(original, { apply: blocked(label), construct: blocked(label) });
    originals.push(() => { if (descriptor) Object.defineProperty(object, name, descriptor); else delete object[name]; });
    verifyRestored.push(() => {
      expect(Object.getOwnPropertyDescriptor(object, name)).toEqual(descriptor);
      expect(object[name]).toBe(original);
    });
  };
  guard(require('node:sqlite'), 'DatabaseSync', 'sqlite.DatabaseSync');
  guard(require('pg'), 'Pool', 'pg.Pool');
  const child = require('node:child_process');
  for (const name of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) guard(child, name, `child_process.${name}`);
  for (const moduleName of ['http', 'https']) {
    const mod = require(`node:${moduleName}`);
    for (const name of ['request', 'get', 'createServer']) guard(mod, name, `${moduleName}.${name}`);
    guard(mod.Server.prototype, 'listen', `${moduleName}.listen`);
  }
  const dns = require('node:dns');
  for (const name of Object.keys(dns)) {
    if (/^(lookup|resolve|reverse)/.test(name)) {
      guard(dns, name, `dns.${name}`);
      guard(dns.promises, name, `dns.promises.${name}`);
    }
  }
  for (const resolver of [dns.Resolver, dns.promises.Resolver]) {
    for (const name of Object.getOwnPropertyNames(resolver.prototype)) {
      if (/^(resolve|reverse)/.test(name)) guard(resolver.prototype, name, `resolver.${name}`);
    }
  }
  const net = require('node:net');
  for (const name of ['connect', 'createConnection', 'createServer']) guard(net, name, `net.${name}`);
  guard(net.Socket.prototype, 'connect', 'socket.connect');
  guard(net.Server.prototype, 'listen', 'server.listen');
  guard(require('node:tls'), 'connect', 'tls.connect');
  const dgram = require('node:dgram');
  guard(dgram, 'createSocket', 'dgram.createSocket');
  for (const name of ['bind', 'connect', 'send']) guard(dgram.Socket.prototype, name, `dgram.${name}`);
  for (const [moduleName, names] of [
    ['net', ['Socket', 'Server']], ['tls', ['TLSSocket', 'Server', 'createServer']],
    ['dgram', ['Socket']], ['http', ['ClientRequest']], ['child_process', ['ChildProcess']],
  ] as const) {
    const api = require('node:' + moduleName);
    for (const name of names) guard(api, name, moduleName + '.' + name);
  }
  guard(globalThis, 'fetch');
  guard(globalThis, 'WebSocket');
  syncBuiltinESMExports();
  return { require, attempts, restore: () => {
    for (const restore of originals.reverse()) restore();
    syncBuiltinESMExports();
    for (const verify of verifyRestored) verify();
  } };
});

afterAll(() => {
  try { expect(p6.attempts).toEqual([]); }
  finally { p6.restore(); }
});


import { IncomingMessage, ServerResponse } from "node:http";
import { Duplex } from "node:stream";

interface RequestOptions {
  family?: "IPv4" | "IPv6";
  address?: string;
  method?: string;
  url?: string;
  rawHeaders?: string[];
  chunks?: string[];
}

function exchange(options: RequestOptions = {}) {
  const output: Buffer[] = [];
  const socket = new Duplex({
    read() {},
    write(chunk, _encoding, callback) { output.push(Buffer.from(chunk)); callback(); },
  });
  Object.assign(socket, { remoteAddress: options.address ?? "127.0.0.1", remoteFamily: options.family ?? "IPv4" });
  const request = new IncomingMessage(socket as never);
  request.method = options.method ?? "POST";
  request.url = options.url ?? "/invoke";
  request.rawHeaders = options.rawHeaders ?? ["Host", "127.0.0.1", "Origin", "http://localhost"];
  for (let index = 0; index < request.rawHeaders.length; index += 2) {
    const name = request.rawHeaders[index].toLowerCase();
    const value = request.rawHeaders[index + 1];
    request.headers[name] = request.headers[name] ? `${request.headers[name]}, ${value}` : value;
  }
  let bodyRead = false;
  const chunks = [...(options.chunks ?? [])];
  request._read = () => { bodyRead = true; const chunk = chunks.shift(); if (chunk === undefined) request.complete = true; request.push(chunk ?? null); };
  const response = new ServerResponse(request);
  response.assignSocket(socket as never);
  return {
    request, response, socket,
    get bodyRead() { return bodyRead; },
    get output() { return Buffer.concat(output).toString(); },
    abort() { request.destroy(); },
    disconnect() { socket.destroy(); },
  };
}

describe("offline HTTP harness", () => {
  it("preserves peer family and duplicate raw headers without reading the body", () => {
    const fixture = exchange({ family: "IPv6", address: "::1", rawHeaders: ["Host", "one", "Host", "two"], chunks: ["unread"] });
    expect(fixture.request.socket.remoteFamily).toBe("IPv6");
    expect(fixture.request.socket.remoteAddress).toBe("::1");
    expect(fixture.request.rawHeaders).toEqual(["Host", "one", "Host", "two"]);
    expect(fixture.bodyRead).toBe(false);
    fixture.response.writeHead(204); fixture.response.end();
    expect(fixture.output).toContain("204 No Content");
    expect(fixture.bodyRead).toBe(false);
  });

  it("streams chunks to a synthetic handler and captures its response", async () => {
    const fixture = exchange({ chunks: ["hello", " world"] });
    let body = "";
    for await (const chunk of fixture.request) body += chunk.toString();
    fixture.response.writeHead(200, { "Content-Type": "text/plain" });
    fixture.response.end(body);
    expect(fixture.bodyRead).toBe(true);
    expect(fixture.output).toContain("hello world");
  });

  it("exposes premature request abort and socket disconnect", () => {
    const aborted = exchange();
    aborted.abort();
    expect(aborted.request.destroyed).toBe(true);
    const disconnected = exchange();
    disconnected.disconnect();
    expect(disconnected.socket.destroyed).toBe(true);
  });
});
import { createBridge } from "../../local-worker/cliBridge";
import { cliCatalog } from "../../local-worker/cliCatalog";
import { type WireContext, validRequest, validReply } from "../../local-worker/cliContract";
import { composeWorker, startupConfig } from "../../local-worker/httpServer";

const origin = "http://127.0.0.1:4173";
const headers = ["Host", "127.0.0.1:4181", "Origin", origin];
const json = ["Content-Type", "application/json"];
const invoke = { requestId: "unit", cli: "codex", op: "invoke",
  prompt: { target: { kind: "site", field: "headline" }, maxChars: 160 } };
const quota = { requestId: "quota", cli: "codex", op: "readQuota", trigger: "manual" };

function worker(env = {}, offline?: Parameters<typeof createBridge>[3]) {
  const bootstrapCode = Buffer.alloc(32, 7).toString("base64url");
  const localAccountId = Buffer.alloc(16, 2).toString("base64url");
  const startupEnv = { BH_LOCAL_WORKER_BOOTSTRAP_CODE: bootstrapCode, BH_LOCAL_WORKER_ACCOUNT_ID: localAccountId, ...env };
  const session: WireContext = { sessionEpoch: "one", userId: "user", tenantId: "tenant", activeSiteId: "site",
    workspaceRole: "owner", permissions: ["ai:generate"], sitePermissions: ["ai:generate"], activeMode: "cli" };
  const { bridge, handle, close, config } = composeWorker(startupEnv, offline);
  for (const suffix of ["BOOTSTRAP_CODE", "ACCOUNT_ID", "HOLDER_USER_ID"])
    expect(startupEnv).not.toHaveProperty("BH_LOCAL_WORKER_" + suffix);
  function contextHeader(url: string) {
    const ctx = { ...(url === "/pair" ? {} : { localAccountId }), ...session, ...(url === "/invoke" ? { targetOwned: true as const } : {}) };
    return ["X-BusinessHub-Session-Context", encodeSessionContext(ctx)];
  }
  async function run(opts: RequestOptions = {}) {
    const io = exchange({ chunks: ["{"], rawHeaders: headers, ...opts });
    await handle(io.request, io.response);
    expect(io.response.getHeader("Cache-Control")).toBe("no-store");
    const status = io.response.statusCode;
    expect(io.output.toLowerCase().includes("content-type: application/json; charset=utf-8")).toBe(status !== 204);
    const body = io.output.split("\r\n\r\n")[1];
    return { status, headers: io.response.getHeaders(), read: io.bodyRead, body: status === 204 ? undefined : JSON.parse(body) };
  }
  async function post(url: string, body: unknown, token?: string) {
    const result = await run({ url, chunks: [JSON.stringify(body)], rawHeaders: [...headers, ...json, ...contextHeader(url),
      ...(token ? ["X-BusinessHub-Bridge-Token", token] : [])] });
    if (validRequest(body, config.limits) && (result.status === 200 || result.status >= 422))
      expect(validReply(result.body, body, config.limits)).toBe(true);
    if (result.status === 400) expect(Object.keys(result.body).sort()).toEqual(["error", "ok"]);
    return result;
  }
  async function pair() {
    const result = await post("/pair", { bootstrapCode });
    expect(result.status).toBe(200);
    return result.body.token as string;
  }
  return { run, post, pair, handle, bridge, session, close, bootstrapCode, contextHeader, localAccountId };
}

describe("worker ingress", () => {
  it("consumes the private handoff even when startup fails", () => {
    for (const bad of [
      { BH_LOCAL_WORKER_ACCOUNT_ID: "" }, { BH_LOCAL_WORKER_ACCOUNT_ID: "B".repeat(22) },
      { BH_LOCAL_WORKER_BOOTSTRAP_CODE: "" }, { BH_LOCAL_WORKER_BOOTSTRAP_CODE: "B".repeat(43) },
      ...["", "  ", " leading", "bad\x7f", "\ud800", "x".repeat(257)].map(value => ({ BH_LOCAL_WORKER_HOLDER_USER_ID: value })),
      { BH_LOCAL_WORKER_HOST: "::" },
    ]) {
      const env = { BH_LOCAL_WORKER_ACCOUNT_ID: "A".repeat(22), BH_LOCAL_WORKER_BOOTSTRAP_CODE: "A".repeat(43),
        BH_LOCAL_WORKER_HOLDER_USER_ID: "user", ...bad };
      expect(() => composeWorker(env)).toThrow("INVALID_REQUEST");
      for (const suffix of ["BOOTSTRAP_CODE", "ACCOUNT_ID", "HOLDER_USER_ID"])
        expect(env).not.toHaveProperty("BH_LOCAL_WORKER_" + suffix);
    }
  });
  it.each(["BH_LOCAL_WORKER_ACCOUNT_ID", "BH_LOCAL_WORKER_BOOTSTRAP_CODE"])("rejects missing %s and clears the handoff", missing => {
    const env: NodeJS.ProcessEnv = { BH_LOCAL_WORKER_ACCOUNT_ID: "A".repeat(22),
      BH_LOCAL_WORKER_BOOTSTRAP_CODE: "A".repeat(43), BH_LOCAL_WORKER_HOLDER_USER_ID: "user" };
    delete env[missing];
    expect(() => composeWorker(env)).toThrow("INVALID_REQUEST");
    expect(env).toEqual({});
  });
  it("returns exactly the paired identity and derives holder locally", async () => {
    for (const holder of [undefined, "user", "different"]) {
      const w = worker({ BH_LOCAL_WORKER_HOLDER_USER_ID: holder });
      const body = { bootstrapCode: w.bootstrapCode };
      const results = await Promise.all([w.post("/pair", body), w.post("/pair", body)]);
      expect(results.map(r => r.status).sort()).toEqual([200, 401]);
      const success = results.find(r => r.status === 200)!.body;
      expect(validPairSuccess(success)).toBe(true);
      expect(success).toMatchObject({ localAccountId: w.localAccountId, holder: holder === "user" });
      w.close();
    }
  });
  it.each(["account", "mode"])("checks proof before a %s mismatch and preserves the live code", async mismatch => {
    const w = worker();
    try {
      w.session.localAccountId = mismatch === "account" ? "A".repeat(22) : w.localAccountId;
      w.session.activeMode = mismatch === "mode" ? "cloud" : "cli";
      expect((await w.post("/pair", { bootstrapCode: "wrong" })).status).toBe(401);
      const proof = { bootstrapCode: w.bootstrapCode };
      expect((await w.post("/pair", proof)).status).toBe(403);
      w.session.localAccountId = w.localAccountId;
      w.session.activeMode = "cli";
      expect((await w.post("/pair", proof)).status).toBe(200);
    } finally { w.close(); }
  });
  it("locks pairing on the fifth failure across ingress and credential checks", async () => {
    const w = worker();
    w.session.localAccountId = "A".repeat(22);
    w.session.activeMode = "cloud";
    expect((await w.post("/pair", { bootstrapCode: "wrong" })).status).toBe(401);
    expect((await w.post("/pair", { bootstrapCode: w.bootstrapCode })).status).toBe(403);
    expect((await w.run({ url: "/pair" })).status).toBe(400);
    expect((await w.run({ url: "/pair", rawHeaders: [...headers, ...w.contextHeader("/pair")] })).status).toBe(415);
    expect((await w.post("/pair", {}, "unsolicited")).status).toBe(403);
    expect((await w.post("/pair", { bootstrapCode: w.bootstrapCode })).status).toBe(401);
    w.close();
  });
  it("pins peer, Host and Origin before target, token or malformed JSON", async () => {
    const w = worker();
    for (const opts of [{ address: "::ffff:127.0.0.1" }, { address: "192.0.2.1" }, { family: "IPv6" as const },
      { rawHeaders: headers.slice(2) }, { rawHeaders: [...headers, "Host", headers[1]] },
      { rawHeaders: ["Host", "localhost:4181", ...headers.slice(2)] }])
      expect(await w.run(opts)).toMatchObject({ status: 403, read: false });
    for (const [method, url] of [["OPTIONS", "/invoke"], ["GET", "/health"], ["GET", "/catalog"], ["POST", "/pair"]])
      for (const rawHeaders of [headers.slice(0, 2), [...headers.slice(0, 2), "Origin", "null"]])
        expect(await w.run({ method, url, rawHeaders })).toMatchObject({ status: 403, read: false });
    const v6 = worker({ BH_LOCAL_WORKER_HOST: "::1" });
    expect(await v6.run({ family: "IPv6", address: "::1", rawHeaders: ["Host", "[::1]:4181", ...headers.slice(2)],
      method: "GET", url: "/health" })).toMatchObject({ status: 200, read: false, body: { hostFamily: "ipv6" } });
  });

  it("checks target and requested method before CORS headers on every route", async () => {
    const w = worker();
    for (const method of ["OPTIONS", "POST"]) {
      for (const url of ["http://user:pw@localhost/invoke", "/invoke?token=x", "/bad%zz", "/a@b"])
        expect(await w.run({ method, url })).toMatchObject({ status: 400, read: false });
      expect(await w.run({ method, url: "/unknown" })).toMatchObject({ status: 404, read: false });
    }
    for (const url of ["/health", "/catalog", "/pair", "/pair/revoke", "/invoke", "/read-quota"]) {
      const correct = ["/health", "/catalog"].includes(url) ? "GET" : "POST";
      const wrong = correct === "GET" ? "POST" : "GET";
      expect(await w.run({ url, method: wrong })).toMatchObject({ status: 405, read: false });
      const preflight = (extra: string[]) => w.run({ url, method: "OPTIONS", rawHeaders: [...headers, ...extra] });
      expect(await preflight([])).toMatchObject({ status: 400, read: false });
      for (const method of [wrong, "DELETE"])
        expect(await preflight(["Access-Control-Request-Method", method])).toMatchObject({ status: 405, read: false });
      const method = ["Access-Control-Request-Method", correct];
      expect(await preflight([...method, "Access-Control-Request-Headers", "Authorization"])).toMatchObject({ status: 403, read: false });
      expect(await preflight([...method, "Access-Control-Request-Headers", "Content-Type,X-BusinessHub-Session-Context,X-BusinessHub-Bridge-Token"]))
        .toMatchObject({ status: 204, read: false, headers: { "access-control-allow-origin": origin,
          "access-control-allow-methods": correct, "access-control-allow-headers": "Content-Type, X-BusinessHub-Bridge-Token, X-BusinessHub-Session-Context" } });
    }
  });

  it("authenticates before media type and limits streaming bytes before parsing", async () => {
    const w = worker({ BH_BRIDGE_MAX_REQUEST_BODY_BYTES: "4096" });
    for (const url of ["/invoke", "/read-quota", "/pair/revoke"])
      for (const rawHeaders of [headers, [...headers, "X-BusinessHub-Bridge-Token", "wrong"]])
        expect(await w.run({ url, rawHeaders })).toMatchObject({ status: 401, read: false });
    const token = await w.pair();
    const authenticated = [...headers, ...w.contextHeader("/invoke"), "X-BusinessHub-Bridge-Token", token];
    expect(await w.run({ rawHeaders: authenticated })).toMatchObject({ status: 415, read: false });
    const rawHeaders = [...authenticated, ...json];
    expect(await w.run({ rawHeaders, chunks: ["{", "é".repeat(2048)] })).toMatchObject({ status: 413, body: { error: { code: "BRIDGE_BODY_TOO_LARGE" } } });
    expect(await w.run({ rawHeaders })).toMatchObject({ status: 400 });
    expect(await w.post("/pair/revoke", {}, token)).toMatchObject({ status: 200 });
    expect(await w.run({ rawHeaders: authenticated })).toMatchObject({ status: 401, read: false });
  });

  it("counts body parsing independently from reading on ingress failures", async () => {
    const w = worker({ BH_BRIDGE_MAX_REQUEST_BODY_BYTES: "4096" });
    const token = await w.pair();
    const auth = [...headers, ...w.contextHeader("/invoke"), "X-BusinessHub-Bridge-Token", token];
    const malformed = "{";
    for (const [opts, status] of [
      [{ address: "::1" }, 403], [{ rawHeaders: ["Host", "localhost:4181", ...headers.slice(2)] }, 403],
      [{ rawHeaders: headers.slice(0, 2) }, 403], [{ url: "/invoke?x" }, 400], [{ url: "/other" }, 404],
      [{ method: "PUT" }, 405], [{ rawHeaders: [...headers, "X-BusinessHub-Bridge-Token", token] }, 400],
    ] as const) {
      const parse = vi.spyOn(JSON, "parse");
      try {
        const result = await w.run({ ...opts, rawHeaders: "rawHeaders" in opts ? [...opts.rawHeaders] : headers, chunks: [malformed] });
        expect(result).toMatchObject({ status, read: false });
        expect(parse.mock.calls.filter(([text]) => text === malformed)).toHaveLength(0);
      } finally { parse.mockRestore(); }
    }
    for (const [rawHeaders, payload, status, read, parses] of [
      [headers, "{", 401, false, 0], [auth, "{", 415, false, 0],
      [[...auth, ...json], "{".repeat(4097), 413, true, 0], [[...auth, ...json], "{", 400, true, 1],
    ] as const) {
      const parse = vi.spyOn(JSON, "parse");
      try {
        expect(await w.run({ rawHeaders: [...rawHeaders], chunks: [payload] })).toMatchObject({ status, read });
        expect(parse.mock.calls.filter(([text]) => text === payload)).toHaveLength(parses);
      } finally { parse.mockRestore(); }
    }
    w.close();
  });

  it("enforces single use, five failures, bootstrap and token deadlines", async () => {
    const clock = vi.spyOn(Date, "now");
    const now = Date.now();
    try {
      const spent = worker();
      const token = await spent.pair();
      expect((await spent.post("/pair", { bootstrapCode: spent.bootstrapCode })).status).toBe(401);
      const expired = worker();
      clock.mockReturnValue(now + 310000);
      expect((await expired.post("/pair", { bootstrapCode: expired.bootstrapCode })).status).toBe(401);
      clock.mockReturnValue(now + 29000000);
      expect(await spent.run({ rawHeaders: [...headers, "X-BusinessHub-Bridge-Token", token] })).toMatchObject({ status: 401, read: false });
      const locked = worker();
      for (let n = 0; n < 5; n++) expect((await locked.post("/pair", { bootstrapCode: "-" })).status).toBe(401);
      expect((await locked.post("/pair", { bootstrapCode: locked.bootstrapCode })).status).toBe(401);
    } finally { clock.mockRestore(); }
  });

  it("keeps all nine production entries closed and rejects invalid input before capability checks", async () => {
    const w = worker();
    expect(await w.run({ method: "GET", url: "/health" })).toMatchObject({ status: 200, read: false, body: { protocolVersion: "q13c-r5" } });
    const catalog = await w.run({ method: "GET", url: "/catalog" });
    expect(catalog.body.entries).toHaveLength(9);
    const pairedHealth = async () => validHealthResponse((await w.run({ method: "GET", url: "/health" })).body);
    expect(await pairedHealth()).toBe(true);
    const token = await w.pair();
    expect(await pairedHealth()).toBe(true);
    for (const { cli } of cliCatalog) {
      expect(await w.post("/invoke", { ...invoke, cli, requestId: cli }, token)).toMatchObject({ status: 422, body: { error: { code: "CLI_NATIVE_OUTPUT_UNSUPPORTED" } } });
      expect(await w.post("/read-quota", { ...quota, cli, requestId: "q-" + cli }, token)).toMatchObject({ status: 200, body: { reading: { unreadableReason: "native_quota_unsupported" } } });
    }
    for (const body of [{ ...invoke, cli: "other" }, { ...invoke, apiKey: "x" },
      ...["requestId", "cli", "reasoningEffort", "model"].map(key => ({ ...invoke, [key]: "a\x7fb" })),
      { ...invoke, prompt: { target: { kind: "product", productId: "x\u0001", field: "seoTitle" }, maxChars: 70 } }])
      expect(await w.post("/invoke", body, token)).toMatchObject({ status: 400, body: { error: { code: "INVALID_REQUEST" } } });
    w.bridge.invalidate();
  });

  it("suppresses an admitted refusal when the pairing ends before HTTP delivery", async () => {
    const w = worker();
    const token = await w.pair();
    const operate = w.bridge.operate;
    vi.spyOn(w.bridge, "operate").mockImplementation(async (...args) => {
      try { return await operate(...args); }
      finally { w.close(); }
    });
    expect(await w.post("/invoke", invoke, token)).toMatchObject({ status: 499,
      body: { requestId: invoke.requestId, op: "invoke", cli: "codex", error: { code: "CLI_CANCELLED" } } });
  });

  it("keeps the launcher handoff and session fields outside child inputs", async () => {
    let inputs: unknown;
    const dispatch = fixtureAdapter(() => ({ executable: "fixture-only", args: ["structured"] }), {
      start(binary, argv, options, emit) {
        inputs = { binary, argv, ...options };
        emit("stdout", Buffer.from('{"suggestion":{"content":"draft"}}'));
        return { finished: Promise.resolve("ok"), terminateTree: vi.fn() };
      },
    });
    const w = worker({ BH_LOCAL_WORKER_HOLDER_USER_ID: "user" },
      { catalog: cliCatalog.map(entry => ({ ...entry, nativeInvokeSupported: true })), dispatch });
    try {
      for (const key of ["ACCOUNT_ID", "HOLDER_USER_ID", "BOOTSTRAP_CODE"])
        vi.stubEnv("BH_LOCAL_WORKER_" + key, "private-fixture-" + key);
      const token = await w.pair();
      expect((await w.post("/invoke", invoke, token)).status).toBe(200);
      expect(inputs).toEqual({ binary: "fixture-only", argv: ["structured"], shell: false, windowsHide: true,
        env: {}, stdin: JSON.stringify(invoke.prompt) });
    } finally { w.close(); vi.unstubAllEnvs(); }
  });

  it("denies missing authority and enforces invoke permission and target", async () => {
    expect(() => composeWorker({})).toThrow("INVALID_REQUEST");
    const w = worker();
    const token = await w.pair();
    w.session.permissions = [];
    expect((await w.post("/invoke", invoke, token)).status).toBe(403);
    w.session.permissions = ["ai:generate"];
    w.session.sitePermissions = [];
    expect((await w.post("/invoke", invoke, token)).status).toBe(403);
    w.close();

  });

  it("authorizes only the paired target scope and keeps quota independent", async () => {
    const product = { ...invoke, prompt: { target: { kind: "product", productId: "p", field: "seoTitle" }, maxChars: 70 } };
    for (const workspace of [false, true]) for (const site of [false, true]) for (const siteBound of [false, true]) {
      const w = worker();
      w.session.workspaceRole = "viewer";
      w.session.permissions = workspace ? ["ai:generate"] : [];
      if (siteBound) w.session.sitePermissions = site ? ["ai:generate"] : [];
      else { delete w.session.activeSiteId; delete w.session.sitePermissions; }
      const token = await w.pair();
      expect((await w.post("/invoke", product, token)).status).toBe(workspace ? 422 : 403);
      expect((await w.post("/invoke", { ...invoke, requestId: "site" }, token)).status)
        .toBe(siteBound && (site || workspace) ? 422 : 403);
      expect((await w.post("/read-quota", quota, token)).status).toBe(403);
      w.close();
    }
    for (const siteRole of ["owner", "admin"] as const) {
      const w = worker();
      Object.assign(w.session, { workspaceRole: "viewer", siteRole, permissions: [], sitePermissions: [] });
      const token = await w.pair();
      expect((await w.post("/read-quota", quota, token)).status).toBe(200);
      expect((await w.post("/invoke", invoke, token)).status).toBe(403);
      w.close();
    }
  });

  it("rejects each changed binding on all protected routes before replay admission or revoke", async () => {
    const w = worker();
    const token = await w.pair();
    for (const [key, value] of Object.entries({
      sessionEpoch: "two", userId: "other", tenantId: "foreign", activeSiteId: "other-site",
      workspaceRole: "viewer", siteRole: "admin", permissions: [], sitePermissions: [],
      activeMode: "cloud", localAccountId: Buffer.alloc(16, 9).toString("base64url"),
    })) {
      const original = Object.getOwnPropertyDescriptor(w.session, key);
      Object.assign(w.session, { [key]: value });
      for (const [path, body] of [["/invoke", invoke], ["/read-quota", quota], ["/pair/revoke", {}]] as const)
        expect((await w.post(path, body, token)).status).toBe(403);
      if (original) Object.defineProperty(w.session, key, original);
      else Reflect.deleteProperty(w.session, key);
    }
    expect((await w.post("/invoke", invoke, token)).status).toBe(422);
    expect((await w.post("/invoke", invoke, token)).status).toBe(400);
    expect((await w.post("/read-quota", quota, token)).status).toBe(200);
    expect((await w.post("/pair/revoke", {}, token)).status).toBe(200);
  });

  it.each(["abort", "disconnect", "complete", "expire"])("settles a streaming protected body on %s", async mode => {
    const w = worker({ BH_BRIDGE_PAIRING_TOKEN_TTL_MS: "300000" });
    const time = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(time);
    const dispatch = vi.spyOn(w.bridge, "operate");
    const parse = vi.spyOn(JSON, "parse");
    try {
      const token = await w.pair();
      const url = "/read-quota";
      const io = exchange({ url, rawHeaders: [...headers, ...json, ...w.contextHeader(url), "X-BusinessHub-Bridge-Token", token] });
      io.request._read = () => {};
      const prior = ["data", "end", "error", "aborted"].map(event => io.request.listenerCount(event));
      let done = false;
      const handling = w.handle(io.request, io.response).then(() => { done = true; });
      const body = JSON.stringify(quota);
      io.request.push(body.slice(0, 1));
      await new Promise<void>(resolve => setImmediate(resolve));
      expect(done).toBe(false);
      if (mode === "abort") io.request.emit("aborted");
      else if (mode === "disconnect") io.disconnect();
      else {
        if (mode === "expire") clock.mockReturnValue(time + 300000);
        io.request.push(body.slice(1));
        io.request.complete = true;
        io.request.push(null);
      }
      await new Promise<void>(resolve => setImmediate(resolve));
      expect(done).toBe(true);
      await handling;
      expect(["data", "end", "error", "aborted"].map(event => io.request.listenerCount(event))).toEqual(prior);
      expect(dispatch).toHaveBeenCalledTimes(mode === "complete" ? 1 : 0);
      if (mode === "disconnect") expect(io.output).toBe("");
      else expect(io.response.statusCode).toBe(mode === "abort" ? 499 : mode === "expire" ? 401 : 200);
      if (mode === "abort" || mode === "disconnect") {
        expect(parse.mock.calls.filter(([text]) => text === "{" || text === body)).toHaveLength(0);
        expect((await w.post(url, quota, token)).status).toBe(200);
      }
    } finally { parse.mockRestore(); dispatch.mockRestore(); clock.mockRestore(); w.close(); }
  });

  it.each(["/invoke", "/read-quota", "/pair/revoke"])("rechecks the token after reading %s", async url => {
    const w = worker();
    const token = await w.pair();
    const io = exchange({ url, rawHeaders: [...headers, ...json, ...w.contextHeader(url), "X-BusinessHub-Bridge-Token", token] });
    io.request._read = () => {};
    const handling = w.handle(io.request, io.response);
    expect((await w.post("/pair/revoke", {}, token)).status).toBe(200);
    io.request.complete = true;
    io.request.push('{"unexpected":true}');
    io.request.push(null);
    await handling;
    expect(io.response.statusCode).toBe(401);
  });

  it.each(["owner", "admin", "holder"] as const)("allows site-less %s quota and denies site invoke", async role => {
    const w = worker(role === "holder" ? { BH_LOCAL_WORKER_HOLDER_USER_ID: "user" } : {});
    delete w.session.activeSiteId;
    delete w.session.sitePermissions;
    w.session.workspaceRole = role === "holder" ? "viewer" : role;
    const token = await w.pair();
    expect((await w.post("/invoke", invoke, token)).status).toBe(403);
    expect((await w.post("/read-quota", quota, token)).status).toBe(200);
    w.close();
  });

  it("enforces fresh session and quota roles", async () => {
    for (const [role, holder, expected] of [["owner", false, 200], ["admin", false, 200], ["viewer", true, 200], ["viewer", false, 403]] as const) {
      const w = worker(holder ? { BH_LOCAL_WORKER_HOLDER_USER_ID: "user" } : {});
      w.session.workspaceRole = role;
      expect((await w.post("/read-quota", quota, await w.pair())).status).toBe(expected);
      w.bridge.invalidate();
    }
    for (const key of ["sessionEpoch", "localAccountId", "workspaceRole"] as const) {
      const w = worker();
      const token = await w.pair();
      Object.assign(w.session, { [key]: key === "workspaceRole" ? "viewer" : key === "localAccountId" ? "A".repeat(22) : "changed" });
      expect((await w.post("/read-quota", quota, token)).status).toBe(403);
    }
  });
});

import { fixtureAdapter } from "../../local-worker/cliAdapters";

describe("worker startup and operation limits", () => {
  it("accepts every signed min/default/max and rejects invalid startup values", () => {
    const defaults = startupConfig({}).limits;
    const bounds = {
      maxRequestIdChars: [32,128,256], maxIdentifierChars: [64,128,256], maxPromptContextChars: [512,4096,16384],
      maxRequestBodyBytes: [4096,65536,262144], maxOutputBytes: [65536,1048576,6291456],
      invokeTimeoutMs: [5000,120000,300000], quotaTimeoutMs: [2000,15000,60000],
      maxConcurrentInvokePerCli: [1,1,2], maxConcurrentInvokeGlobal: [1,3,9],
      maxConcurrentQuotaPerCli: [1,1,2], maxConcurrentQuotaGlobal: [1,3,9],
      pairingBootstrapTtlMs: [60000,300000,600000], pairingTokenTtlMs: [300000,28800000,43200000],
    };
    for (const key of Object.keys(bounds) as (keyof typeof bounds)[]) {
      const [min, normal, max] = bounds[key];
      const name = "BH_BRIDGE_" + key.replace(/[A-Z]/g, letter => "_" + letter).toUpperCase();
      expect(defaults[key]).toBe(normal);
      for (const value of [min,max]) expect(startupConfig({ [name]: String(value) }).limits[key]).toBe(value);
      for (const value of [min-1,max+1,NaN,0,1.5,""])
        expect(() => startupConfig({ [name]: String(value) })).toThrow();
    }
    for (const env of [{ BH_BRIDGE_UNKNOWN: "1" }, { BH_LOCAL_WORKER_HOST: "::" },
      { BH_LOCAL_WORKER_PORT: "4180" }, { BH_LOCAL_WORKER_ORIGIN: "https://example.invalid" }])
      expect(() => startupConfig(env)).toThrow();
  });

  it("maps every native failure status and rejects model and effort separately", async () => {
    const catalog = cliCatalog.map(entry => ({ ...entry, models: ["fixture-model"], perModelEfforts: { "fixture-model": ["low"] }, nativeInvokeSupported: true }));
    for (const [code, status] of [["CLI_OUTPUT_SCHEMA_INVALID",502],["CLI_OUTPUT_TOO_LARGE",502],
      ["CLI_PROCESS_ERROR",502],["CLI_NOT_AUTHENTICATED",502],["CLI_NOT_INSTALLED",503],["CLI_TIMEOUT",504]] as const) {
      const dispatch = vi.fn<NonNullable<Parameters<typeof createBridge>[3]>["dispatch"]>(async unit => ({
        cli: unit.cli, op: "invoke", requestId: unit.requestId, ok: false,
        error: code === "CLI_OUTPUT_SCHEMA_INVALID" ? { code, failedCheck: "json_parse" } : { code },
      }));
      const w = worker({}, { catalog, dispatch });
      const token = await w.pair();
      for (const [key, error] of [["model","LLM_MODEL_NOT_ALLOWED"],["reasoningEffort","CLI_REASONING_EFFORT_NOT_ALLOWED"]])
        expect(await w.post("/invoke", { ...invoke, requestId: key, [key]: "unknown" }, token)).toMatchObject({
          status: 422, body: { error: { code: error } } });
      expect(await w.post("/invoke", { ...invoke, requestId: "effort-on-model", model: "fixture-model", reasoningEffort: "unknown" }, token))
        .toMatchObject({ status: 422, body: { error: { code: "CLI_REASONING_EFFORT_NOT_ALLOWED" } } });
      expect(dispatch).not.toHaveBeenCalled();
      expect(await w.post("/invoke", invoke, token)).toMatchObject({ status, body: { error: { code } } });
      expect(dispatch).toHaveBeenCalledTimes(1);
      w.bridge.invalidate();
    }
  });

  it.each(["invoke", "readQuota"] as const)("enforces independent per-CLI and global %s limits", async op => {
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const dispatched: string[] = [];
    const catalog = cliCatalog.map(entry => ({ ...entry, nativeInvokeSupported: true, nativeQuotaSupported: true }));
    const w = worker({ BH_BRIDGE_MAX_CONCURRENT_INVOKE_GLOBAL: "2", BH_BRIDGE_MAX_CONCURRENT_QUOTA_GLOBAL: "2" },
      { catalog, dispatch: async unit => {
        dispatched.push(unit.requestId);
        await held;
        const { cli, requestId } = unit;
        if (unit.op === "invoke") return { cli, requestId, op: "invoke", ok: true,
          suggestion: { content: "draft" }, modelResolution: "cli_default", requestedModel: null, outputSource: "native_structured" };
        return { cli, requestId, op: "readQuota", ok: true, reading: { status: "unreadable", outputSource: "none",
          unreadableReason: "parse_error", submissionBlocked: false, refreshedAt: new Date().toISOString() } };
      } });
    const token = await w.pair();
    const send = (operation: typeof op, cli: string, requestId: string) => operation === "invoke"
      ? w.post("/invoke", { ...invoke, cli, requestId }, token)
      : w.post("/read-quota", { ...quota, cli, requestId }, token);
    async function limited(cli: string, requestId: string) {
      const before = [...dispatched];
      const result = await send(op, cli, requestId);
      expect(result.status).toBe(429);
      expect(result.body).toEqual({ ok: false, cli, op, requestId, error: { code: "CLI_CONCURRENCY_LIMITED" } });
      expect(dispatched).toEqual(before);
    }
    const tick = () => new Promise<void>(resolve => setImmediate(resolve));
    try {
      const first = send(op, "codex", "first");
      await tick();
      expect(dispatched).toEqual(["first"]);
      await limited("codex", "per-cli");
      const second = send(op, "hermes", "second");
      await tick();
      expect(dispatched).toEqual(["first", "second"]);
      await limited("opencode", "global");
      const independent = send(op === "invoke" ? "readQuota" : "invoke", "codex", "other-op");
      await tick();
      expect(dispatched).toEqual(["first", "second", "other-op"]);
      release();
      for (const result of await Promise.all([first, second, independent])) expect(result.status).toBe(200);
      for (const cli of ["codex", "opencode"]) expect((await send(op, cli, "fresh-" + cli)).status).toBe(200);
      expect(dispatched).toEqual(["first", "second", "other-op", "fresh-codex", "fresh-opencode"]);
    } finally { release(); w.close(); }
  });

  it.each(["abort", "disconnect", "revoke", "revoker disconnect", "stop deadline", "expire in flight"])("isolates two owned calls on %s and waits for stop", async mode => {
    const children: Array<{ finish: () => void; terminateTree: ReturnType<typeof vi.fn> }> = [];
    let bothStarted!: () => void;
    const started = new Promise<void>(resolve => { bothStarted = resolve; });
    const dispatch = fixtureAdapter(() => ({ executable: "synthetic", args: [] }), {
      start: (_exe, _args, _opts, onData) => {
        let finish!: () => void;
        const finished = new Promise<"ok">(resolve => { finish = () => resolve("ok"); });
        const terminateTree = vi.fn();
        children.push({ finish, terminateTree });
        onData("stdout", Buffer.from('{"suggestion":{"content":"synthetic"}}'));
        if (children.length === 2) bothStarted();
        return { finished, terminateTree };
      },
    });
    const w = worker({ BH_BRIDGE_MAX_CONCURRENT_INVOKE_PER_CLI: "2" },
      { catalog: cliCatalog.map(entry => ({ ...entry, nativeInvokeSupported: true })), dispatch });
    const token = await w.pair();
    const io = ["first", "second"].map(requestId => exchange({
      rawHeaders: [...headers, ...json, ...w.contextHeader("/invoke"), "X-BusinessHub-Bridge-Token", token],
      chunks: [JSON.stringify({ ...invoke, requestId })],
    }));
    const calls = io.map(x => w.handle(x.request, x.response));
    await started;
    expect((await w.post("/pair/revoke", { extra: true }, token)).status).toBe(400);
    expect(children.map(c => c.terminateTree.mock.calls.length)).toEqual([0, 0]);
    if (mode === "expire in flight") {
      const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 43200000);
      try {
        children[0].finish();
        await calls[0];
        expect(children[1].terminateTree).toHaveBeenCalledOnce();
        children[1].finish();
        await calls[1];
        expect(io.map(x => x.response.statusCode)).toEqual([499, 499]);
      } finally { clock.mockRestore(); }
    } else if (mode === "revoker disconnect" || mode === "stop deadline") {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        const url = "/pair/revoke";
        const revoker = exchange({ url, rawHeaders: [...headers, ...json, ...w.contextHeader(url), "X-BusinessHub-Bridge-Token", token], chunks: ["{}"] });
        let settled = false;
        const handling = w.handle(revoker.request, revoker.response).then(() => { settled = true; });
        await new Promise<void>(resolve => setImmediate(resolve));
        expect(w.bridge.health().paired).toBe(false);
        expect(children.map(c => c.terminateTree.mock.calls.length)).toEqual([1, 1]);
        if (mode === "revoker disconnect") revoker.disconnect();
        await vi.advanceTimersByTimeAsync(999);
        expect(settled).toBe(false);
        expect(revoker.output).toBe("");
        if (mode === "stop deadline") {
          await vi.advanceTimersByTimeAsync(1);
          expect(settled).toBe(true);
          expect(revoker.response.statusCode).toBe(502);
        }
        for (const child of children) child.finish();
        await Promise.all([...calls, handling]);
        expect(io.map(x => x.response.statusCode)).toEqual([499, 499]);
        if (mode === "revoker disconnect") expect(revoker.output).toBe("");
      } finally { vi.useRealTimers(); }
    } else if (mode === "revoke") {
      let acknowledged = false;
      const stop = w.post("/pair/revoke", {}, token).then(reply => { acknowledged = true; return reply; });
      await new Promise<void>(resolve => setImmediate(resolve));
      expect((await w.post("/read-quota", quota, token)).status).toBe(401);
      expect(children.map(c => c.terminateTree.mock.calls.length)).toEqual([1, 1]);
      children[0].finish();
      await calls[0];
      expect(acknowledged).toBe(false);
      children[1].finish();
      expect(await stop).toMatchObject({ status: 200, body: { ok: true } });
      await calls[1];
      expect(io.map(x => x.response.statusCode)).toEqual([499, 499]);
    } else {
      if (mode === "abort") io[0].request.emit("aborted");
      else io[0].disconnect();
      await new Promise<void>(resolve => setImmediate(resolve));
      expect(children.map(c => c.terminateTree.mock.calls.length)).toEqual([1, 0]);
      expect((await w.post("/invoke", { ...invoke, requestId: "while-stopping" }, token)).status).toBe(429);
      for (const child of children) child.finish();
      await Promise.all(calls);
      if (mode === "abort") expect(io[0].response.statusCode).toBe(499);
      expect(io[1].response.statusCode).toBe(200);
      const next = w.post("/invoke", { ...invoke, requestId: "after-stop" }, token);
      await new Promise<void>(resolve => setImmediate(resolve));
      expect(children).toHaveLength(3);
      children[2].finish();
      expect((await next).status).toBe(200);
      expect((await w.post("/read-quota", quota, token)).status).toBe(200);
    }
    w.close();
  });

  it.each(["revoke", "disconnect", "abort", "shutdown"])("terminates a pending child on %s and omits per-call logs", async mode => {
    const spies = (["log","info","debug","warn","error","trace"] as const)
      .map(name => vi.spyOn(console, name).mockImplementation(() => {}));
    const writes = [process.stdout, process.stderr].map(stream => vi.spyOn(stream, "write").mockReturnValue(true));
    try {
      let signalStart!: () => void;
      const started = new Promise<void>(resolve => { signalStart = resolve; });
      let finish!: (value: "ok") => void;
      const finished = new Promise<"ok">(resolve => { finish = resolve; });
      const terminateTree = vi.fn(() => finish("ok"));
      const dispatch = fixtureAdapter(() => ({ executable: "synthetic", args: [] }), {
        start: (_executable, _args, _options, onData) => {
          onData("stdout", Buffer.from('{"suggestion":{"content":"synthetic draft"}}'));
          onData("stderr", Buffer.from("synthetic private diagnostic"));
          signalStart();
          return { finished, terminateTree };
        },
      });
      const w = worker({}, { catalog: cliCatalog.map(entry => ({ ...entry, nativeInvokeSupported: true })), dispatch });
      const token = await w.pair();
      expect((await w.post("/read-quota", quota, token)).status).toBe(200);
      expect((await w.post("/invoke", { ...invoke, requestId: "bad-model", model: "unknown" }, token)).status).toBe(422);
      const io = exchange({ rawHeaders: [...headers, ...json, ...w.contextHeader("/invoke"), "X-BusinessHub-Bridge-Token", token], chunks: [JSON.stringify(invoke)] });
      const pending = w.handle(io.request, io.response);
      await started;
      expect(await w.post("/invoke", { ...invoke, requestId: "over-cap" }, token)).toMatchObject({ status: 429 });
      if (mode === "revoke") expect((await w.post("/pair/revoke", {}, token)).status).toBe(200);
      else if (mode === "shutdown") {
        w.close();
        expect(w.bridge.health().paired).toBe(false);
        expect(terminateTree).toHaveBeenCalledTimes(1);
      }
      else if (mode === "disconnect") io.disconnect();
      else io.request.emit("aborted");
      await pending;
      expect(terminateTree).toHaveBeenCalledTimes(1);
      if (mode !== "disconnect") {
        expect(io.response.statusCode).toBe(499);
        const limits = startupConfig({}).limits;
        expect(validRequest(invoke, limits) && validReply(JSON.parse(io.output.split("\r\n\r\n")[1]), invoke, limits)).toBe(true);
      }
      else expect(io.socket.destroyed).toBe(true);
      w.bridge.invalidate();
      for (const spy of [...spies, ...writes]) expect(spy).not.toHaveBeenCalled();
    } finally { for (const spy of [...spies, ...writes]) spy.mockRestore(); }
  });
});

import { decodeSessionContext, encodeSessionContext, sameSessionContext, validHealthResponse,
  validPairSuccess, parseLimits as effectiveLimits } from "../../local-worker/cliContract";

describe("standalone session context wire contract", () => {
  const base = { sessionEpoch: "1", userId: "用户", tenantId: "tenant", workspaceRole: "viewer",
    permissions: [], activeMode: "cli", localAccountId: "AAAAAAAAAAAAAAAAAAAAAA" } as const;
  const raw = (text: string) => Buffer.from(text).toString("base64url");
  it("matches independent wire bytes and excludes only invoke ownership from binding", () => {
    const invoke = { ...base, targetOwned: true } as const;
    expect(encodeSessionContext(invoke)).toBe(raw(JSON.stringify(invoke)));
    expect(decodeSessionContext(encodeSessionContext(invoke), "/invoke")).toEqual(invoke);
    expect(sameSessionContext(base, invoke)).toBe(true);
    expect(sameSessionContext(base, { ...base, permissions: ["ai:generate"] })).toBe(false);
    expect(sameSessionContext(base, { ...base, activeSiteId: "site", sitePermissions: [] })).toBe(false);
  });
  it("enforces header byte limits before authority checks", () => {
    const prefix = '{"holder":"';
    const suffix = '"}';
    const full = prefix + "x".repeat(3072 - prefix.length - suffix.length) + suffix;
    expect(raw(full)).toHaveLength(4096);
    expect(() => decodeSessionContext(raw(full), "/read-quota")).toThrow("ACCESS_DENIED");
    expect(() => decodeSessionContext(raw(full) + "A", "/read-quota")).toThrow("INVALID_REQUEST");
    expect(() => decodeSessionContext(raw(full.replace("x", "xx")), "/read-quota")).toThrow("INVALID_REQUEST");
  });
  it("returns the specified ingress denial before body read on protected routes", async () => {
    const w = worker();
    const token = await w.pair();
    for (const url of ["/invoke", "/read-quota", "/pair/revoke"]) {
      const [name, encoded] = w.contextHeader(url);
      expect(await w.run({ url, rawHeaders: ["Host", headers[1], "Origin", "http://[::1]:4173",
        ...json, name, encoded, "X-BusinessHub-Bridge-Token", token] })).toMatchObject({ status: 403, read: false });
      expect(w.bridge.health().paired).toBe(true);
      const ctx = JSON.parse(Buffer.from(encoded, "base64url").toString());
      const without = (key: string) => Object.fromEntries(Object.entries(ctx).filter(([k]) => k !== key));
      const cases: Array<[string[], number]> = [
        [[], 400], [[name, encoded, name, encoded], 400],
        [[name, raw("\uFEFF" + JSON.stringify(ctx))], 400],
        [[name, raw(JSON.stringify(without("localAccountId")))], 400],
        [[name, raw(JSON.stringify({ ...ctx, userId: "x".repeat(257) }))], 400],
        [[name, raw(JSON.stringify({ ...ctx, holder: false }))], 403],
        [[name, raw(JSON.stringify({ ...ctx, activeSiteId: " " }))], 403],
        [[name, raw(JSON.stringify(without("activeSiteId")))], 403],
      ];
      if (url === "/invoke") cases.push([[name, raw(JSON.stringify(without("targetOwned")))], 403],
        [[name, raw(JSON.stringify({ ...ctx, targetOwned: false }))], 403]);
      cases.push([[name, raw(JSON.stringify({ ...ctx, unexpected: 1 }))], 400]);
      for (const [context, status] of cases) {
        expect(await w.run({ url, rawHeaders: [...headers, "X-BusinessHub-Bridge-Token", token, ...context] }))
          .toMatchObject({ status, read: false });
        expect(w.bridge.health().paired).toBe(true);
      }
    }
    w.close();
  });
  it("rejects duplicate keys, alternate order, invalid UTF-8 and malformed identifiers", () => {
    for (const input of [raw(JSON.stringify(base).replace('{"sessionEpoch":', '{"sessionEpoch":"x","sessionEpoch":')),
      raw(JSON.stringify({ tenantId: base.tenantId, ...Object.fromEntries(Object.entries(base)) })),
      raw(JSON.stringify({ ...base, userId: "\ud800" })), "_w", "a".repeat(4097)])
      expect(() => decodeSessionContext(input, "/read-quota")).toThrow("INVALID_REQUEST");
  });
  it("classifies explicit authority failures before schema errors", () => {
    for (const extra of [{ holder: false }, { activeSiteId: " " }, { sitePermissions: [] }])
      expect(() => decodeSessionContext(raw(JSON.stringify({ ...base, ...extra, unknown: 1 })), "/pair")).toThrow("ACCESS_DENIED");
    expect(() => decodeSessionContext(encodeSessionContext(base), "/invoke")).toThrow("ACCESS_DENIED");
  });
  it("validates closed versioned health and pairing replies", () => {
    const health = { ok: true, protocolVersion: "q13c-r5", hostFamily: "ipv6", transport: "loopback_http", paired: false, limits: effectiveLimits() };
    expect(validHealthResponse(health)).toBe(true);
    expect(validHealthResponse({ ...health, limits: {} })).toBe(false);
    const reply = { ok: true, token: "A".repeat(43), pairingId: "B".repeat(42) + "A", bindingEpoch: "1",
      expiresAt: "2026-12-14T00:00:00.000Z", localAccountId: base.localAccountId, holder: false };
    expect(validPairSuccess(reply)).toBe(true);
    expect(validPairSuccess({ ...reply, token: "B".repeat(43) })).toBe(false);
  });
});

describe("standalone transport ingress", () => {
  it("requires a literal app origin on port 4173 independently of worker family", () => {
    for (const host of ["::1", "127.0.0.1"]) {
      for (const app of ["http://[::1]:4173", "http://127.0.0.1:4173"])
        expect(startupConfig({ BH_LOCAL_WORKER_HOST: host, BH_LOCAL_WORKER_ORIGIN: app }).origin).toBe(app);
      for (const app of ["http://127.0.0.1", "http://[::1]:4181", "http://localhost:4173"])
        expect(() => startupConfig({ BH_LOCAL_WORKER_HOST: host, BH_LOCAL_WORKER_ORIGIN: app })).toThrow();
    }
  });

  it("rejects unsolicited headers and ambiguous preflight before reading body", async () => {
    const w = worker();
    const method = ["Access-Control-Request-Method", "GET"];
    for (const name of ["X-BusinessHub-Session-Context", "X-BusinessHub-Bridge-Token"]) {
      for (const verb of ["GET", "OPTIONS"])
        expect(await w.run({ url: "/health", method: verb, rawHeaders: [...headers, ...method, name, ""] }))
          .toMatchObject({ status: 403, read: false });
    }
    expect(await w.run({ url: "/health", method: "OPTIONS", rawHeaders: [...headers, ...method,
      "Access-Control-Request-Headers", "Content-Type", "Access-Control-Request-Headers", "X-BusinessHub-Bridge-Token"] }))
      .toMatchObject({ status: 403, read: false });
    for (const value of ["Content-Type,content-type", ",Content-Type", "Content-Type,"])
      expect(await w.run({ url: "/health", method: "OPTIONS", rawHeaders: [...headers, ...method, "Access-Control-Request-Headers", value] }))
        .toMatchObject({ status: 403, read: false });
    expect(await w.run({ url: "/health", method: "OPTIONS", rawHeaders: [...headers, "Access-Control-Request-Method", "GET POST"] }))
      .toMatchObject({ status: 400, read: false });
  });
});
