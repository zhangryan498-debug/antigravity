import { afterAll, describe, expect, it, vi } from "vitest";
const p6 = await vi.hoisted(async () => {
  const { createRequire, syncBuiltinESMExports } = await import('node:module');
  const require = createRequire(import.meta.url);
  const attempts: string[] = [];
  const blocked = (name: string) => function () { attempts.push(name); throw new Error(`P6 blocked: ${name}`); };
  const originals: Array<() => void> = [];
  const guard = (object: Record<string, any>, name: string, label = name) => {
    if (typeof object[name] !== 'function') return;
    const original = object[name];
    object[name] = new Proxy(original, { apply: blocked(label), construct: blocked(label) });
    originals.push(() => { object[name] = original; });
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
  const fetch = globalThis.fetch;
  const WebSocket = globalThis.WebSocket;
  globalThis.fetch = blocked('fetch') as typeof fetch;
  globalThis.WebSocket = blocked('WebSocket') as unknown as typeof WebSocket;
  syncBuiltinESMExports();
  return { require, attempts, restore: () => {
    for (const restore of originals.reverse()) restore();
    globalThis.fetch = fetch;
    globalThis.WebSocket = WebSocket;
    syncBuiltinESMExports();
  } };
});

afterAll(() => {
  try { expect(p6.attempts).toEqual([]); }
  finally { p6.restore(); }
});


import { cliCatalog } from "../../local-worker/cliCatalog";
import { decodeSuggestion, parseLimits, validRequest } from "../../local-worker/cliContract";

const limits = parseLimits();
const request = {
  cli: "codex", requestId: "request", op: "invoke",
  prompt: { target: { kind: "product", field: "seoTitle", productId: "product" }, maxChars: 70 },
};

describe("Gate 2 public catalog", () => {
  it("publishes exactly nine blocked entries in signed order", () => {
    expect(cliCatalog.map(({ cli, displayName }) => [cli, displayName])).toEqual([
      ["codex", "Codex"], ["antigravity", "Antigravity"], ["claude-code", "Claude Code"],
      ["workbuddy", "Workbuddy"], ["qoder", "Qoder"], ["kimi-code", "Kimi Code"],
      ["opencode", "OpenCode"], ["command-code", "Command Code"], ["hermes", "Hermes"],
    ]);
    for (const entry of cliCatalog) {
      expect(entry.nativeInvokeSupported).toBe(false);
      expect(entry.nativeQuotaSupported).toBe(false);
      expect(entry.models).toEqual([]);
      expect(entry.defaultEfforts).toEqual([]);
      expect(entry.perModelEfforts).toEqual({});
      if (entry.cli === "codex") expect(entry.scopedException).toEqual({
        authority: "Q13(b)", scope: "sweep11-cli-slices-only", standingHoldUnchanged: "r4:L274",
      });
      else expect(entry).not.toHaveProperty("scopedException");
    }
  });
});

describe("worker request validation", () => {
  it.each([
    ["product", "description", 3000], ["product", "seoTitle", 70], ["site", "kicker", 100],
    ["site", "headline", 160], ["site", "description", 600], ["site", "cta", 60],
  ] as const)("enforces the %s.%s limit of %i characters", (kind, field, limit) => {
    const target = kind === "product" ? { kind, productId: "fixture", field } : { kind, field };
    for (const maxChars of [limit - 1, limit, limit + 1])
      expect(validRequest({ ...request, prompt: { target, maxChars } }, limits)).toBe(maxChars === limit);
    const content = "x".repeat(limit);
    expect(decodeSuggestion({ content }, limit)).toEqual({ content });
    expect(() => decodeSuggestion({ content: content + "x" }, limit)).toThrow("max_length");
  });
  it("validates closed variants and target-specific lengths", () => {
    expect(validRequest(request, limits)).toBe(true);
    expect(validRequest({ ...request, model: undefined }, limits)).toBe(false);
    expect(validRequest({ ...request, prompt: { ...request.prompt, maxChars: 71 } }, limits)).toBe(false);
    for (const key of ["baseUrl", "apiKey", "configRef", "headers", "protocol"]) {
      expect(validRequest({ ...request, [key]: "x" }, limits)).toBe(false);
      expect(validRequest({ ...request, prompt: { ...request.prompt, [key]: "x" } }, limits)).toBe(false);
    }
  });
  it("rejects raw ASCII controls before looking up model or effort", () => {
    for (const code of [...Array.from({ length: 32 }, (_, index) => index), 127]) {
      const value = "id" + String.fromCharCode(code);
      for (const key of ["cli", "requestId", "model", "reasoningEffort"])
        expect(validRequest({ ...request, [key]: value }, limits)).toBe(false);
      const target = { ...request.prompt.target, productId: value };
      expect(validRequest({ ...request, prompt: { ...request.prompt, target } }, limits)).toBe(false);
    }
  });
  it("accepts only bounded integer startup limits", () => {
    expect(parseLimits({ maxRequestIdChars: 32 }).maxRequestIdChars).toBe(32);
    expect(parseLimits({ maxRequestIdChars: 256 }).maxRequestIdChars).toBe(256);
    for (const maxRequestIdChars of [31, 257, NaN, Infinity, "128", undefined, 32.5])
      expect(() => parseLimits({ maxRequestIdChars })).toThrow("INVALID_REQUEST");
  });
  it("preserves multiline text and enforces the output schema before delivery", () => {
    expect(decodeSuggestion({ content: "  one\ntwo ", rationale: " why " }, 7))
      .toEqual({ content: "one\ntwo", rationale: "why" });
    for (const value of [{ content: "" }, { content: "\tx" }, { content: "a", extra: 1 },
      { content: "a", rationale: "x".repeat(301) }])
      expect(() => decodeSuggestion(value, 70)).toThrow("output_schema");
    expect(() => decodeSuggestion({ content: "a".repeat(71) }, 70)).toThrow("max_length");
  });
});

import { createBridge } from "../../local-worker/cliBridge";


function testSession(): import("../../local-worker/cliContract").WireContext & { localAccountId: string } {
  return { sessionEpoch: "one", userId: "u", tenantId: "t", localAccountId: "A".repeat(22),
    workspaceRole: "viewer", permissions: ["ai:generate"], activeMode: "cli", activeSiteId: "site", sitePermissions: ["ai:generate"] };
}
function localBridge() {
  const session = testSession();
  const dispatch = vi.fn(() => { throw new Error("unexpected executor call"); });
  const bridge = createBridge({ localAccountId: session.localAccountId, bootstrapCode: "fixture", holderUserId: session.userId }, {}, "ipv4", { catalog: cliCatalog, dispatch });
  return { bridge, session, dispatch };
}

describe("operational gates with the signed catalog", () => {
  it("blocks all nine invokes and returns count-free manual quota without any execution", async () => {
    const { bridge, dispatch, session } = localBridge();
    const { token } = bridge.pair("fixture", session, "local");
    for (const { cli } of cliCatalog) {
      await expect(bridge.operate(token, { ...session, targetOwned: true }, "local", { ...request, cli, requestId: cli, model: "unlisted" }))
        .rejects.toMatchObject({ code: "CLI_NATIVE_OUTPUT_UNSUPPORTED", status: 422 });
      const quota = await bridge.operate(token, session, "local", { cli, requestId: cli + "-q", op: "readQuota", trigger: "manual" });
      expect(quota).toMatchObject({ ok: true, reading: { outputSource: "none", unreadableReason: "native_quota_unsupported" } });
    }
    expect(dispatch).not.toHaveBeenCalled();
    bridge.revoke(token, session, "local");
    expect(bridge.health().paired).toBe(false);
  });
  it("rejects stale host binding and consumed bootstrap", async () => {
    const { bridge, session } = localBridge();
    const { token } = bridge.pair("fixture", session, "local");
    expect(() => bridge.pair("fixture", session, "local")).toThrow("ACCESS_DENIED");
    session.sessionEpoch = "two";
    await expect(bridge.operate(token, session, "local", request)).rejects.toMatchObject({ status: 403 });
    expect(() => bridge.verifyToken(token)).not.toThrow();
  });

});

import { decodeQuota, dispatchNative, fixtureAdapter, privatePorts } from "../../local-worker/cliAdapters";
import type { Invoke } from "../../local-worker/cliContract";

describe("offline native port", () => {
  const entry = { cli: "codex" as const, displayName: "Codex", models: ["fixture"], defaultEfforts: ["small"],
    perModelEfforts: { fixture: ["small"] }, nativeInvokeSupported: true, nativeQuotaSupported: true };
  const invoke: Invoke = { op: "invoke", cli: "codex", requestId: "unit",
    prompt: { target: { kind: "product", productId: "private-product", field: "seoTitle" }, maxChars: 70 } };
  it("keeps every unsigned private port closed even when a caller supplies enabled flags", async () => {
    const signal = new AbortController().signal;
    for (const { cli } of cliCatalog) {
      const enabled = { ...entry, cli };
      expect(privatePorts[cli]).toBeNull();
      expect(await dispatchNative({ ...invoke, cli }, enabled, limits, signal))
        .toMatchObject({ cli, ok: false, error: { code: "CLI_NATIVE_OUTPUT_UNSUPPORTED" } });
      expect(await dispatchNative({ op: "readQuota", trigger: "manual", requestId: "quota", cli }, enabled, limits, signal))
        .toMatchObject({ cli, ok: true, reading: { unreadableReason: "native_quota_unsupported", submissionBlocked: false } });
    }
  });
  it("omits unset overrides and keeps both missing and mismatched reported model identities", async () => {
    expect(Object.keys(privatePorts)).toEqual(cliCatalog.map(item => item.cli));
    for (const explicit of [false, true]) for (const effectiveModel of [undefined, "fixture", "another"]) {
      const adapter = fixtureAdapter(() => ({ executable: "fixture-only", args: ["structured"],
        modelFlag: "--model", effortFlag: "--effort" }), {
        start(binary, argv, options, emit) {
          expect(binary).toBe("fixture-only");
          expect(argv).toEqual(explicit ? ["structured", "--model", "fixture", "--effort", "small"] : ["structured"]);
          expect(options).toEqual({ shell: false, windowsHide: true, env: {},
            stdin: JSON.stringify({ target: { kind: "product", field: "seoTitle" }, maxChars: 70 }) });
          emit("stdout", Buffer.from(JSON.stringify({ suggestion: { content: "editable" }, effectiveModel })));
          return { terminateTree: vi.fn(), finished: Promise.resolve("ok") };
        },
      });
      const result = await adapter(explicit ? { ...invoke, model: "fixture", reasoningEffort: "small" } : invoke,
        entry, limits, new AbortController().signal);
      expect(result).toMatchObject({ ok: true, suggestion: { content: "editable" },
        modelResolution: explicit ? "explicit_static" : "cli_default", requestedModel: explicit ? "fixture" : null });
      if (effectiveModel === undefined) expect(result).not.toHaveProperty("effectiveModel");
      else expect(result).toHaveProperty("effectiveModel", effectiveModel);
    }
  });
  it("sends only allowed prompt fields and independently omits unset flags", async () => {
    const calls: { argv: readonly string[]; prompt: unknown }[] = [];
    const adapter = fixtureAdapter(() => ({ executable: "fixture-only", args: ["structured"],
      modelFlag: "--model", effortFlag: "--effort" }), {
      start(_binary, argv, options, emit) {
        calls.push({ argv, prompt: JSON.parse(options.stdin) });
        emit("stdout", Buffer.from('{"suggestion":{"content":"draft"}}'));
        return { finished: Promise.resolve("ok"), terminateTree: vi.fn() };
      },
    });
    const signal = new AbortController().signal;
    const product = { ...invoke.prompt, tone: " calm ", language: " en ",
      draft: { name: " Sample ", category: " Garden " } };
    const site = { target: { kind: "site", field: "headline" } as const, maxChars: 160, language: " fr " };
    expect((await adapter({ ...invoke, prompt: product, model: "fixture" }, entry, limits, signal)).ok).toBe(true);
    expect((await adapter({ ...invoke, prompt: site, reasoningEffort: "small" }, entry, limits, signal)).ok).toBe(true);
    expect(calls).toEqual([
      { argv: ["structured", "--model", "fixture"], prompt: { target: { kind: "product", field: "seoTitle" },
        maxChars: 70, tone: "calm", language: "en", draft: { name: "Sample", category: "Garden" } } },
      { argv: ["structured", "--effort", "small"], prompt: { target: site.target, maxChars: 160, language: "fr" } },
    ]);
  });
  it("refuses unsupported synthetic capabilities before resolving vectors or starting execution", async () => {
    const vectors = vi.fn(() => { throw new Error("unexpected vector lookup"); });
    const start = vi.fn(() => { throw new Error("unexpected execution"); });
    const adapter = fixtureAdapter(vectors, { start });
    const disabled = { ...entry, nativeInvokeSupported: false, nativeQuotaSupported: false };
    const signal = new AbortController().signal;
    expect(await adapter(invoke, disabled, limits, signal)).toMatchObject({ ok: false,
      error: { code: "CLI_NATIVE_OUTPUT_UNSUPPORTED" } });
    expect(await adapter({ op: "readQuota", requestId: "q", cli: "codex", trigger: "manual" },
      disabled, limits, signal)).toMatchObject({ ok: true, reading: {
      submissionBlocked: false, outputSource: "none", unreadableReason: "native_quota_unsupported" } });
    expect(vectors).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });
  it("terminates the owned child immediately on cancellation and combined output overflow", async () => {
    const quota: ReadQuota = { op: "readQuota", requestId: "unit", cli: "codex", trigger: "manual" };
    for (const unit of [invoke, quota]) for (const reason of ["cancel", "cap"]) {
      const controller = new AbortController();
      let finish!: (status: "ok") => void;
      const finished = new Promise<"ok">(resolve => { finish = resolve; });
      const terminateTree = vi.fn(() => finish("ok"));
      let write!: (stream: "stdout" | "stderr", chunk: Uint8Array) => void;
      const adapter = fixtureAdapter(() => ({ executable: "fixture-only", args: [] }), {
        start(_binary, _args, _options, emit) { write = emit; return { finished, terminateTree }; },
      });
      const call = adapter(unit, entry, limits, controller.signal);
      if (reason === "cancel") controller.abort();
      else {
        write("stdout", Buffer.alloc(limits.maxOutputBytes));
        write("stderr", Buffer.alloc(1));
      }
      expect(terminateTree).toHaveBeenCalledTimes(1);
      const expected = reason === "cap" && unit.op === "readQuota"
        ? { ok: true, reading: { submissionBlocked: false, outputSource: "none", unreadableReason: "output_too_large" } }
        : { ok: false, error: { code: reason === "cancel" ? "CLI_CANCELLED" : "CLI_OUTPUT_TOO_LARGE" } };
      await expect(call).resolves.toMatchObject(expected);
    }
  });
  it("preserves healthy siblings and drops stale counts on an exhausted or malformed window", () => {
    const refreshedAt = "2026-12-01T01:02:03.000Z";
    const stamp = Date.parse(refreshedAt);
    const healthy = { status: "ok", window: "day", usage: { value: 0, unit: "%" }, remaining: { value: 100, unit: "%" } };
    const empty = { ...healthy, window: "week", usage: { value: 100, unit: "%" },
      remaining: { value: 0, unit: "%" }, resetsAt: refreshedAt };
    const malformed = { ...healthy, window: "month", remaining: { value: Infinity, unit: "%" } };
    expect(decodeQuota({ refreshedAt, windows: [healthy, empty, malformed] }, stamp, stamp))
      .toMatchObject({ windows: [healthy, { window: "week", status: "exhausted", resetsAt: refreshedAt },
        { window: "month", status: "unreadable", unreadableReason: "parse_error" }] });
    expect(decodeQuota({ refreshedAt, windows: [healthy] }, stamp + 1, stamp + 2)).toMatchObject({ outputSource: "none" });
  });
});

import { validReply, type ReadQuota } from "../../local-worker/cliContract";

describe("received quota envelope", () => {
  const query: ReadQuota = { cli: "codex", requestId: "one", op: "readQuota", trigger: "manual" };
  const reading = { submissionBlocked: false, refreshedAt: "2024-02-29T00:00:00Z", outputSource: "native_structured",
    windows: [{ status: "exhausted", window: "week" }] };
  const reply = { cli: "codex", requestId: "one", op: "readQuota", ok: true, reading };
  it.each(["%", "percent"])("rejects contradictory %s balances and preserves independent windows", unit => {
    const healthy = { status: "ok", window: "day", usage: { value: 0, unit }, remaining: { value: 100, unit } };
    const bad = { ...healthy, window: "week", usage: { value: 90, unit }, remaining: { value: 90, unit } };
    const credits = { ...bad, window: "credits", usage: { value: 90, unit: "credits" }, remaining: { value: 90, unit: "credits" } };
    const native = { ...reading, windows: [healthy, bad, credits] };
    expect(validReply({ ...reply, reading: native }, query, limits)).toBe(false);
    const stamp = Date.parse(reading.refreshedAt);
    const decoded = decodeQuota({ refreshedAt: reading.refreshedAt, windows: native.windows }, stamp, stamp);
    expect(decoded).toEqual({ ...native, windows: [healthy,
      { status: "unreadable", window: "week", unreadableReason: "parse_error" }, credits] });
    expect(validReply({ ...reply, reading: decoded }, query, limits)).toBe(true);
  });
  it("requires closed variants, valid dates, and exact correlation", () => {
    expect(validReply(reply, query, limits)).toBe(true);
    for (const bad of [
      { ...reply, requestId: "old" }, { ...reply, extra: true },
      { ...reply, reading: { ...reading, refreshedAt: "2025-02-29T00:00:00Z" } },
      { ...reply, reading: { ...reading, windows: [] } },
      { ...reply, reading: { ...reading, windows: [{ ...reading.windows[0], usage: 5 }] } },
      { ...reply, reading: { ...reading, windows: [{ status: "ok", window: "week",
        usage: { unit: "%", value: -1 }, remaining: { unit: "%", value: 101 } }] } },
    ]) expect(validReply(bad, query, limits)).toBe(false);
  });
});

describe("native adapter failures and diagnostics", () => {
  const entry = { ...cliCatalog[0], nativeInvokeSupported: true, nativeQuotaSupported: true };
  const invoke: Invoke = { ...request, op: "invoke", cli: "codex", prompt: {
    target: { kind: "product", productId: "internal", field: "seoTitle" }, maxChars: 70,
    draft: { name: "private name", category: "private category" },
  } };
  const quota: ReadQuota = { cli: "codex", requestId: "quota", op: "readQuota", trigger: "manual" };
  const vector = () => ({ executable: "fixture-only", args: [] });
  it("maps exit faults to closed invoke errors and nonblocking quota reasons", async () => {
    for (const [status, code, reason] of [
      ["not_authenticated", "CLI_NOT_AUTHENTICATED", "cli_not_authenticated"],
      ["not_installed", "CLI_NOT_INSTALLED", "cli_not_installed"],
      ["process_error", "CLI_PROCESS_ERROR", "process_error"],
    ] as const) {
      const adapter = fixtureAdapter(vector, { start: () => ({ finished: Promise.resolve(status), terminateTree: vi.fn() }) });
      const signal = new AbortController().signal;
      await expect(adapter(invoke, entry, limits, signal)).resolves.toMatchObject({ ok: false, error: { code } });
      await expect(adapter(quota, entry, limits, signal)).resolves.toMatchObject({
        ok: true, reading: { outputSource: "none", unreadableReason: reason, submissionBlocked: false },
      });
    }
  });
  it("kills the fixture tree at the deadline before settling either operation", async () => {
    vi.useFakeTimers();
    try {
      for (const unit of [invoke, quota]) {
        let finish!: (status: "ok") => void;
        const finished = new Promise<"ok">(resolve => { finish = resolve; });
        const terminateTree = vi.fn();
        const adapter = fixtureAdapter(vector, { start: () => ({ finished, terminateTree }) });
        const call = adapter(unit, entry, limits, new AbortController().signal);
        await vi.advanceTimersByTimeAsync(unit.op === "invoke" ? limits.invokeTimeoutMs : limits.quotaTimeoutMs);
        expect(terminateTree).toHaveBeenCalledTimes(1);
        finish("ok");
        const expected = unit.op === "invoke" ? { ok: false, error: { code: "CLI_TIMEOUT" } }
          : { ok: true, reading: { unreadableReason: "timeout" } };
        await expect(call).resolves.toMatchObject(expected);
      }
    } finally { vi.useRealTimers(); }
  });
  it("emits no diagnostics on success, schema failure, conflicting prose or cancellation", async () => {
    const logs = (["log", "debug", "info", "warn", "error", "trace"] as const)
      .map(name => vi.spyOn(console, name).mockImplementation(() => {}));
    try {
      for (const [text, failure] of [
        ['{"suggestion":{"content":"draft"}}', null],
        ['{"suggestion":{"content":"draft"}} extra prose', "json_parse"],
        ['{"suggestion":{"content":"draft","extra":true}}', "output_schema"],
        [JSON.stringify({ suggestion: { content: "x".repeat(71) } }), "max_length"],
      ] as const) {
        const adapter = fixtureAdapter(vector, { start(_bin, _args, _options, write) {
          write("stderr", Buffer.from("private diagnostic"));
          write("stdout", Buffer.from(text));
          return { finished: Promise.resolve("ok"), terminateTree: vi.fn() };
        } });
        await expect(adapter(invoke, entry, limits, new AbortController().signal)).resolves.toMatchObject(
          failure ? { ok: false, error: { code: "CLI_OUTPUT_SCHEMA_INVALID", failedCheck: failure } } : { ok: true });
      }
      const abort = new AbortController();
      let finish!: (value: "ok") => void;
      const finished = new Promise<"ok">(resolve => { finish = resolve; });
      const terminateTree = vi.fn(() => finish("ok"));
      const active = fixtureAdapter(vector, { start(_bin, _args, _options, write) {
        write("stderr", Buffer.from("private diagnostic"));
        return { finished, terminateTree };
      } });
      const pending = active(invoke, entry, limits, abort.signal);
      abort.abort();
      expect(terminateTree).toHaveBeenCalledOnce();
      await expect(pending).resolves.toMatchObject({ error: { code: "CLI_CANCELLED" } });
      for (const log of logs) expect(log).not.toHaveBeenCalled();
    } finally { for (const log of logs) log.mockRestore(); }
  });
});

describe("bridge lifetime and concurrency", () => {
  it("expires bootstrap and token on their configured boundaries", () => {
    vi.useFakeTimers();
    try {
      const expired = localBridge().bridge;
      vi.advanceTimersByTime(limits.pairingBootstrapTtlMs);
      expect(() => expired.pair("fixture", testSession(), "local")).toThrow("ACCESS_DENIED");
      const active = localBridge().bridge;
      const { token } = active.pair("fixture", testSession(), "local");
      vi.advanceTimersByTime(limits.pairingTokenTtlMs);
      expect(() => active.verifyToken(token)).toThrow("ACCESS_DENIED");
      expect(active.health().paired).toBe(false);
    } finally { vi.useRealTimers(); }
  });
  it("holds the active slot and suppresses delivery after revocation", async () => {
    const session = testSession();
    let finish!: () => void;
    const wait = new Promise<void>(resolve => { finish = resolve; });
    const dispatch = vi.fn(async (unit: import("../../local-worker/cliContract").Request) => {
      await wait;
      return { cli: unit.cli, requestId: unit.requestId, ok: true as const, op: "invoke" as const,
        modelResolution: "cli_default" as const, requestedModel: null, outputSource: "native_structured" as const,
        suggestion: { content: "draft" } };
    });
    const bridge = createBridge({ localAccountId: session.localAccountId, bootstrapCode: "fixture" }, { maxConcurrentInvokeGlobal: 1 }, "ipv4", {
      catalog: cliCatalog.map(entry => ({ ...entry, nativeInvokeSupported: true })), dispatch });
    const { token } = bridge.pair("fixture", session, "local");
    const pending = bridge.operate(token, { ...session, targetOwned: true }, "local", request);
    for (const cli of ["codex", "hermes"]) await expect(bridge.operate(token, { ...session, targetOwned: true }, "local", { ...request, cli, requestId: cli }))
      .rejects.toMatchObject({ code: "CLI_CONCURRENCY_LIMITED", status: 429 });
    const stopping = bridge.revoke(token, session, "local");
    expect(bridge.health().paired).toBe(false);
    finish();
    await expect(pending).rejects.toMatchObject({ code: "CLI_CANCELLED", status: 499 });
    await stopping;
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});

it("retains identifiable quota windows when an unrelated fragment has no official label", () => {
  const refreshedAt = "2026-12-01T01:02:03.000Z";
  const stamp = Date.parse(refreshedAt);
  const known = { status: "ok", window: "day", usage: { value: 0, unit: "credits" }, remaining: { value: 3, unit: "credits" } };
  expect(decodeQuota({ refreshedAt, windows: [null, known] }, stamp, stamp)).toEqual({
    submissionBlocked: false, outputSource: "native_structured", refreshedAt, windows: [known],
  });
  expect(decodeQuota({ refreshedAt, windows: [null] }, stamp, stamp)).toMatchObject({
    submissionBlocked: false, outputSource: "none", unreadableReason: "parse_error",
  });
});
