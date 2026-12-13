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
