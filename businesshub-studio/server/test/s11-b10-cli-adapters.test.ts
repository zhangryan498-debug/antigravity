import { describe, expect, it } from "vitest";
import { cliCatalog } from "../../local-worker/cliCatalog";
import { decodeSuggestion, parseLimits, validRequest } from "../../local-worker/cliContract";

const limits = parseLimits();
const request = {
  cli: "codex", requestId: "request", op: "invoke",
  prompt: { target: { kind: "product", field: "seoTitle", productId: "product" }, maxChars: 70 },
};

describe("Gate 2 public catalog", () => {
  it("publishes exactly nine blocked entries in signed order", () => {
    expect(cliCatalog.map(entry => entry.cli)).toEqual([
      "codex", "antigravity", "claude-code", "workbuddy", "qoder",
      "kimi-code", "opencode", "command-code", "hermes",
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

import { createBridge, type HostSession } from "../../local-worker/cliBridge";
import { vi } from "vitest";

function localBridge() {
  const session: HostSession = { origin: "local", sessionEpoch: "one", userId: "u", tenantId: "t",
    localAccountId: "local-account", permissions: ["ai:generate"], workspaceRole: "member",
    activeMode: "cli", holder: true };
  const dispatch = vi.fn(() => { throw new Error("unexpected executor call"); });
  const bridge = createBridge({ localAccountId: session.localAccountId, origin: session.origin,
    currentSession: () => session, permitsTarget: () => true }, {}, "ipv4", { catalog: cliCatalog, dispatch });
  return { bridge, session, dispatch };
}

describe("operational gates with the signed catalog", () => {
  it("blocks all nine invokes and returns count-free manual quota without any execution", async () => {
    const { bridge, dispatch } = localBridge();
    const { token } = bridge.pair(bridge.bootstrapCode);
    for (const { cli } of cliCatalog) {
      await expect(bridge.operate(token, { ...request, cli, requestId: cli, model: "unlisted" }))
        .rejects.toMatchObject({ code: "CLI_NATIVE_OUTPUT_UNSUPPORTED", status: 422 });
      const quota = await bridge.operate(token, { cli, requestId: cli + "-q", op: "readQuota", trigger: "manual" });
      expect(quota).toMatchObject({ ok: true, reading: { outputSource: "none", unreadableReason: "native_quota_unsupported" } });
    }
    expect(dispatch).not.toHaveBeenCalled();
    bridge.revoke(token);
    expect(bridge.health().paired).toBe(false);
  });
  it("rejects stale host binding and consumed bootstrap", async () => {
    const { bridge, session } = localBridge();
    const { token } = bridge.pair(bridge.bootstrapCode);
    expect(() => bridge.pair(bridge.bootstrapCode)).toThrow("ACCESS_DENIED");
    session.sessionEpoch = "two";
    await expect(bridge.operate(token, request)).rejects.toMatchObject({ status: 403 });
    expect(() => bridge.verifyToken(token)).toThrow("ACCESS_DENIED");
  });
  it("locks the bootstrap after five failures", () => {
    const { bridge } = localBridge();
    for (let attempt = 0; attempt < 5; attempt++) expect(() => bridge.pair("incorrect")).toThrow();
    expect(() => bridge.pair(bridge.bootstrapCode)).toThrow("ACCESS_DENIED");
  });
});

import { decodeQuota, fixtureAdapter, privatePorts } from "../../local-worker/cliAdapters";
import type { Invoke } from "../../local-worker/cliContract";

describe("offline native port", () => {
  const entry = { cli: "codex" as const, models: ["fixture"], defaultEfforts: [],
    perModelEfforts: { fixture: ["small"] }, nativeInvokeSupported: true, nativeQuotaSupported: true };
  const invoke: Invoke = { op: "invoke", cli: "codex", requestId: "unit",
    prompt: { target: { kind: "product", productId: "private-product", field: "seoTitle" }, maxChars: 70 } };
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
  it("terminates the owned child immediately on cancellation and combined output overflow", async () => {
    for (const reason of ["cancel", "cap"]) {
      const controller = new AbortController();
      let finish!: (status: "ok") => void;
      const finished = new Promise<"ok">(resolve => { finish = resolve; });
      const terminateTree = vi.fn(() => finish("ok"));
      let write!: (stream: "stdout" | "stderr", chunk: Uint8Array) => void;
      const adapter = fixtureAdapter(() => ({ executable: "fixture-only", args: [] }), {
        start(_binary, _args, _options, emit) { write = emit; return { finished, terminateTree }; },
      });
      const call = adapter(invoke, entry, limits, controller.signal);
      if (reason === "cancel") controller.abort();
      else {
        write("stdout", Buffer.alloc(limits.maxOutputBytes));
        write("stderr", Buffer.alloc(1));
      }
      expect(terminateTree).toHaveBeenCalledTimes(1);
      await expect(call).resolves.toMatchObject({ ok: false,
        error: { code: reason === "cancel" ? "CLI_CANCELLED" : "CLI_OUTPUT_TOO_LARGE" } });
    }
  });
  it("preserves healthy siblings and drops stale counts on an exhausted or malformed window", () => {
    const refreshedAt = "2026-12-01T01:02:03.000Z";
    const stamp = Date.parse(refreshedAt);
    const healthy = { status: "ok", window: "day", usage: { value: 0, unit: "%" }, remaining: { value: 100, unit: "%" } };
    const empty = { ...healthy, window: "week", remaining: { value: 0, unit: "%" } };
    const malformed = { ...healthy, window: "month", remaining: { value: Infinity, unit: "%" } };
    expect(decodeQuota({ refreshedAt, windows: [healthy, empty, malformed] }, stamp, stamp))
      .toMatchObject({ windows: [healthy, { window: "week", status: "exhausted" },
        { window: "month", status: "unreadable", unreadableReason: "parse_error" }] });
    expect(decodeQuota({ refreshedAt, windows: [healthy] }, stamp + 1, stamp + 2)).toMatchObject({ outputSource: "none" });
  });
});
