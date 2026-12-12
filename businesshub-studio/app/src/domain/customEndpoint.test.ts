import { describe, expect, it } from "vitest";
import {
  CUSTOM_ENDPOINT_COPY as copy,
  canSeeRestrictedViews,
  canonicalBaseUrl,
  clearCredential,
  credentialStatusCopy,
  customEndpointAccess,
  draftFromConfig,
  emptyDraft,
  fillTemplate,
  hasControlChars,
  isLoopbackBaseUrl,
  needsCredentialReentry,
  parseDailyCeiling,
  parseUnitPrice,
  pricingCopy,
  pricingStatus,
  removeConfig,
  trimAsciiSpaces,
  upsertConfig,
  utf8ByteLength,
  validateApiKey,
  validateBaseUrl,
  validateDraft,
  validateModelId,
  validateOptionalModelId,
  type CustomConfigDraft,
  type Protocol,
  type StoredCustomConfig,
} from "./customEndpoint";

const draft = (over: Partial<CustomConfigDraft> = {}): CustomConfigDraft => ({
  ...emptyDraft(),
  configName: "Gateway",
  baseUrl: "https://api.example.com/v1",
  apiKey: "k-test-placeholder",
  ...over,
});

describe("S11-F1 access (J1 Condition 6, Q12(A), Q15(b))", () => {
  it("lets tenant:manage manage regardless of opt-in and gates members on opt-in", () => {
    expect(customEndpointAccess(["tenant:manage", "ai:generate"], false)).toBe("manage");
    expect(customEndpointAccess(["ai:generate"], true)).toBe("member");
    expect(customEndpointAccess(["ai:generate"], false)).toBe("disabled");
    expect(customEndpointAccess([], true)).toBe("none");
    expect(canSeeRestrictedViews(["ai:generate"])).toBe(false);
    expect(canSeeRestrictedViews(["tenant:manage"])).toBe(true);
  });
});

describe("Q11(a) control chars before ASCII-space-only trim", () => {
  it("rejects raw control chars even at the edges and trims only ASCII spaces", () => {
    expect(validateModelId("\tgpt", "openai-compatible")).toEqual({ ok: false, error: copy.errors.controlChars });
    expect(validateModelId("gpt\u007f", "openai-compatible")).toEqual({ ok: false, error: copy.errors.controlChars });
    expect(validateModelId("  gpt-x  ", "openai-compatible")).toEqual({ ok: true, value: "gpt-x" });
    expect(trimAsciiSpaces(" x　")).toBe(" x　");
  });
});

describe("base URL", () => {
  const ok = (u: string, p: Protocol = "openai-compatible", loop = false) => validateBaseUrl(u, p, loop).ok;
  it("accepts public https with port and path prefix", () => {
    expect(ok("https://api.example.com")).toBe(true);
    expect(ok("https://api.example.com:8443/gateway/v1")).toBe(true);
  });
  it.each([
    "http://api.example.com",
    "https://user@api.example.com",
    "https://api.example.com:0",
    "https://api.example.com:65536",
    "https://api.example.com/v1?x=1",
    "https://api.example.com/v1#f",
    "https://api.example.com/a/../b",
    "https://api.example.com/./b",
    "https://api.example.com/a\\b",
    "https://api.example.com/a b",
    "https://api.exa%6dple.com",
    "https://api.example.com/%E0%A4%A",
    "https://api.example.com/%C3%28",
    "https://2130706433",
    `https://a.example.com/${"x".repeat(2050)}`,
  ])("rejects %s", (u) => {
    expect(ok(u)).toBe(false);
  });
  it("denies private, reserved and local hosts with the policy copy", () => {
    for (const u of ["https://10.0.0.1", "https://192.168.1.1", "https://169.254.169.254", "https://[fd00::1]", "https://intranet", "https://db.internal"]) {
      expect(validateBaseUrl(u, "openai-compatible")).toEqual({ ok: false, error: copy.errors.destinationDenied });
    }
  });
  it("allows loopback on http/https only when the loopback flag is on", () => {
    expect(ok("http://127.0.0.1:11434/v1")).toBe(false);
    expect(ok("http://127.0.0.1:11434/v1", "openai-compatible", true)).toBe(true);
    expect(ok("https://[::1]:8443", "openai-compatible", true)).toBe(true);
    expect(ok("http://localhost:1", "openai-compatible", true)).toBe(true);
    expect(ok("http://localhost:0", "openai-compatible", true)).toBe(false);
  });
  it("rejects a trailing /v1 for anthropic-messages only", () => {
    expect(ok("https://api.example.com/v1", "anthropic-messages")).toBe(false);
    expect(ok("https://api.example.com/v1/", "anthropic-messages")).toBe(false);
    expect(ok("https://api.example.com", "anthropic-messages")).toBe(true);
  });
});

describe("model IDs", () => {
  it("bounds by code points and rejects reserved characters", () => {
    expect(validateModelId("😀".repeat(200), "openai-compatible").ok).toBe(true);
    expect(validateModelId("😀".repeat(201), "openai-compatible").ok).toBe(false);
    for (const v of ["", "a?b", "a#b", "a%20b", "a\\b", "a..b", "a\ud800b"]) {
      expect(validateModelId(v, "openai-compatible")).toEqual({ ok: false, error: copy.errors.modelId });
    }
  });
  it("requires a single path segment for gemini-generate-content", () => {
    expect(validateModelId("models/gemini", "gemini-generate-content").ok).toBe(false);
    expect(validateModelId(".", "gemini-generate-content").ok).toBe(false);
    expect(validateModelId("models/gemini", "openai-compatible").ok).toBe(true);
  });
});

describe("write-only credential", () => {
  it("never echoes the input in its error", () => {
    const r = validateApiKey("bad\nsecret-value", true);
    expect(r).toEqual({ ok: false, error: copy.errors.apiKey });
    expect(JSON.stringify(r)).not.toContain("secret-value");
    expect(validateApiKey("x".repeat(8193), true).ok).toBe(false);
    expect(validateApiKey("", false)).toEqual({ ok: true, value: null });
  });
  it("is cleared from the draft after submit and never stored on the config", () => {
    const r = validateDraft(draft(), { configs: [] });
    expect(r.ok && r.config.credential).toBe("configured");
    expect(JSON.stringify(r.ok && r.config)).not.toContain("k-test-placeholder");
    expect(clearCredential(draft()).apiKey).toBe("");
  });
  it("is required for public endpoints; keyless only on opted-in loopback", () => {
    expect(validateDraft(draft({ apiKey: "" }), { configs: [] })).toMatchObject({ ok: false, errors: { apiKey: copy.errors.apiKey } });
    const loop = draft({ apiKey: "", keyless: true, baseUrl: "http://127.0.0.1:8080/v1" });
    expect(validateDraft(loop, { configs: [], allowLoopback: true })).toMatchObject({ ok: true, config: { credential: "keyless" } });
    expect(validateDraft(draft({ apiKey: "", keyless: true }), { configs: [], allowLoopback: true }).ok).toBe(false);
  });
});

describe("Q08(a) credential re-entry on baseUrl/protocol edit", () => {
  const saved = (): StoredCustomConfig => {
    const r = validateDraft(draft(), { configs: [] });
    if (!r.ok) throw new Error("fixture");
    return { ...r.config, id: "c1" };
  };
  it("keeps the credential on unrelated edits and demands a fresh one otherwise", () => {
    const c = saved();
    const edit = draftFromConfig(c);
    expect(edit.apiKey).toBe("");
    expect(needsCredentialReentry(c, { ...edit, defaultModelId: "m" })).toBe(false);
    expect(validateDraft({ ...edit, defaultModelId: "m" }, { configs: [c], editingId: "c1" }).ok).toBe(true);
    expect(needsCredentialReentry(c, { ...edit, protocol: "gemini-generate-content" })).toBe(true);
    expect(validateDraft({ ...edit, baseUrl: "https://other.example.com" }, { configs: [c], editingId: "c1" }).ok).toBe(false);
  });
});

describe("multiple named configs in memory (OQ-1 B, 2b(ii))", () => {
  it("adds, edits, removes and keeps names unique", () => {
    const a = validateDraft(draft(), { configs: [] });
    if (!a.ok) throw new Error("fixture");
    let list = upsertConfig([], a.config, "a");
    const dup = validateDraft(draft(), { configs: list });
    expect(dup).toMatchObject({ ok: false, errors: { configName: copy.errors.configNameInvalid } });
    const b = validateDraft(draft({ configName: "Second" }), { configs: list });
    if (!b.ok) throw new Error("fixture");
    list = upsertConfig(list, b.config, "b");
    list = upsertConfig(list, { ...b.config, configName: "Renamed" }, "b");
    expect(list.map((c) => c.configName)).toEqual(["Gateway", "Renamed"]);
    expect(removeConfig(list, "a").map((c) => c.id)).toEqual(["b"]);
  });
  it("dedupes presets and omits reasoning effort when unsupported (S-3a, Q10)", () => {
    const r = validateDraft(draft({ presetModels: ["m1", "m1", " m2 "], reasoningEffort: "high" }), { configs: [] });
    expect(r.ok && r.config.presetModels).toEqual(["m1", "m2"]);
    expect(r.ok && "reasoningEffort" in r.config).toBe(false);
    const on = validateDraft(draft({ supportsReasoningEffort: true, reasoningEffort: "low" }), { configs: [] });
    expect(on.ok && on.config.reasoningEffort).toBe("low");
    expect(JSON.stringify(on)).not.toContain("enable_thinking");
  });
  it("round-trips a blank supported reasoning effort as the displayed \"medium\" (R1 item 4b)", () => {
    const base = validateDraft(draft(), { configs: [] });
    if (!base.ok) throw new Error("fixture");
    const supported: StoredCustomConfig = { ...base.config, id: "r1", supportsReasoningEffort: true };
    expect(supported.reasoningEffort).toBeUndefined();
    const edit = draftFromConfig(supported);
    expect(edit.reasoningEffort).toBe("medium");
    const saved = validateDraft(edit, { configs: [supported], editingId: "r1" });
    expect(saved.ok && saved.config.reasoningEffort).toBe("medium");
    const blank = validateDraft(draft({ supportsReasoningEffort: true, reasoningEffort: "" }), { configs: [] });
    expect(blank.ok && blank.config.reasoningEffort).toBe("medium");
    const unsupported: StoredCustomConfig = { ...base.config, id: "r2", supportsReasoningEffort: false };
    const off = draftFromConfig(unsupported);
    expect(off.reasoningEffort).toBe("");
    const offSaved = validateDraft(off, { configs: [unsupported], editingId: "r2" });
    expect(offSaved.ok && "reasoningEffort" in offSaved.config).toBe(false);
  });
});

describe("pricing $0 vs null (Q02(b), 8b(a)) and daily ceiling", () => {
  it("distinguishes free, priced and unpriced", () => {
    expect(parseUnitPrice("")).toEqual({ ok: true, value: null });
    expect(parseUnitPrice("0")).toEqual({ ok: true, value: 0 });
    for (const v of ["-1", "1e3", "Infinity", "abc"]) expect(parseUnitPrice(v).ok).toBe(false);
    expect(pricingStatus({ model: "m", inputUsdPerMillion: 0, outputUsdPerMillion: 0 })).toBe("free");
    expect(pricingStatus({ model: "m", inputUsdPerMillion: 0.5, outputUsdPerMillion: 2 })).toBe("priced");
    expect(pricingStatus({ model: "m", inputUsdPerMillion: 1, outputUsdPerMillion: null })).toBe("unpriced");
    expect(pricingStatus(undefined)).toBe("unpriced");
    expect(pricingCopy("free").badge).toBe("$0.00 (Free · user-entered)");
    expect(pricingCopy("unpriced").badge).toBe("Unpriced");
  });
  it("rejects duplicate price model IDs", () => {
    const prices = [
      { model: "m", inputUsdPerMillion: "1", outputUsdPerMillion: "2" },
      { model: "m", inputUsdPerMillion: "", outputUsdPerMillion: "" },
    ];
    expect(validateDraft(draft({ prices }), { configs: [] })).toMatchObject({ ok: false, errors: { prices: copy.errors.priceDuplicate } });
  });
  it("parses the ceiling and fills the timezone placeholder", () => {
    expect(parseDailyCeiling("")).toEqual({ ok: true, value: null });
    expect(parseDailyCeiling("25.50")).toEqual({ ok: true, value: 25.5 });
    expect(parseDailyCeiling("-3")).toEqual({ ok: false, error: copy.errors.amountInvalid });
    // Carry-forward (Role 1 + Role 2): the ceiling must be > 0; unit price keeps $0 free.
    expect(parseDailyCeiling("0")).toEqual({ ok: false, error: copy.errors.amountInvalid });
    expect(parseDailyCeiling("0.00")).toEqual({ ok: false, error: copy.errors.amountInvalid });
    expect(parseDailyCeiling("0.01")).toEqual({ ok: true, value: 0.01 });
    expect(parseDailyCeiling("  25.50  ")).toEqual({ ok: true, value: 25.5 });
    expect(parseDailyCeiling("1e3")).toEqual({ ok: false, error: copy.errors.amountInvalid });
    expect(parseDailyCeiling("5\n")).toEqual({ ok: false, error: copy.errors.controlChars });
    expect(parseUnitPrice("0")).toEqual({ ok: true, value: 0 });
    expect(parseUnitPrice("abc")).toEqual({ ok: false, error: copy.errors.amountInvalid });
    expect(copy.errors.configNameInvalid).toBe("Enter a unique configuration name. This name cannot be blank or match another private configuration.");
    expect(copy.errors.priceDuplicate).toBe("Each model ID can appear only once in the unit price table. Remove or update the duplicate row.");
    expect(copy.errors.amountInvalid).toBe("Enter a valid USD amount: use 0 or a positive number for unit price, or a positive number for the daily spend alert ceiling.");
    expect(validateDraft(draft({ configName: "  " }), { configs: [] })).toMatchObject({ ok: false, errors: { configName: copy.errors.configNameInvalid } });
    expect(fillTemplate(copy.ceiling.helper, { workspaceTimezone: "America/Denver" })).toContain("midnight (America/Denver)");
  });
});

describe("restricted views (Q15(b))", () => {
  it("lists exactly 11 audit columns and only the 5 retired keyless columns", () => {
    expect(copy.audit.columns).toHaveLength(11);
    expect(copy.retired.columns).toEqual(["Config Ref", "Owner Ref", "Endpoint Origin", "Requested Model ID", "Returned Model ID"]);
  });
});

describe("whitespace-only values are rejected (B1 contracts.ts:613,615)", () => {
  it("rejects NBSP-only input while ASCII-blank optional fields stay unset", () => {
    expect(validateModelId(" ", "openai-compatible")).toEqual({ ok: false, error: copy.errors.modelId });
    expect(validateOptionalModelId("   ", "openai-compatible")).toEqual({ ok: true, value: null });
    expect(validateOptionalModelId(" ", "openai-compatible")).toEqual({ ok: false, error: copy.errors.modelId });
    expect(validateApiKey("   ", false)).toEqual({ ok: true, value: null });
    expect(validateApiKey(" ", false)).toEqual({ ok: false, error: copy.errors.apiKey });
    expect(validateApiKey(" ", true)).toEqual({ ok: false, error: copy.errors.apiKey });
    expect(validateBaseUrl(" ", "openai-compatible")).toEqual({ ok: false, error: copy.errors.baseUrl });
    expect(validateDraft(draft({ configName: " " }), { configs: [] })).toMatchObject({
      ok: false,
      errors: { configName: copy.errors.configNameInvalid },
    });
  });
});

describe("base URL canonicalization parity (B1 custom.ts:18-43)", () => {
  it("returns the canonical base without trailing slashes", () => {
    expect(validateBaseUrl("https://API.Example.com/gw/", "openai-compatible")).toEqual({ ok: true, value: "https://api.example.com/gw" });
    expect(validateBaseUrl("https://api.example.com", "openai-compatible")).toEqual({ ok: true, value: "https://api.example.com" });
  });
  it.each(["https://api.example.com/a%2Fb", "https://api.example.com/a%20b", "https://api.example.com/a%C2%A0b"])(
    "rejects encoded separator or whitespace %s",
    (u) => {
      expect(validateBaseUrl(u, "openai-compatible")).toEqual({ ok: false, error: copy.errors.baseUrl });
    },
  );
  it("rejects /v1// for anthropic-messages after canonicalization", () => {
    expect(validateBaseUrl("https://api.example.com/v1//", "anthropic-messages")).toEqual({ ok: false, error: copy.errors.baseUrl });
  });
  it("compares canonical URLs for credential re-entry", () => {
    const r = validateDraft(draft(), { configs: [] });
    if (!r.ok) throw new Error("fixture");
    const c: StoredCustomConfig = { ...r.config, id: "c1" };
    expect(c.baseUrl).toBe("https://api.example.com/v1");
    const edit = draftFromConfig(c);
    expect(needsCredentialReentry(c, { ...edit, baseUrl: "https://api.example.com/v1/" })).toBe(false);
    expect(needsCredentialReentry(c, { ...edit, baseUrl: "HTTPS://API.EXAMPLE.COM/v1//" })).toBe(false);
    expect(validateDraft({ ...edit, baseUrl: "https://api.example.com/v1/" }, { configs: [c], editingId: "c1" }).ok).toBe(true);
    expect(canonicalBaseUrl("https://api.example.com/v1/")).toBe("https://api.example.com/v1");
  });
  it("denies an expanded loopback IPv6 authority even with loopback allowed", () => {
    expect(validateBaseUrl("http://[0:0:0:0:0:0:0:1]:8080", "openai-compatible", true)).toEqual({
      ok: false,
      error: copy.errors.destinationDenied,
    });
    expect(isLoopbackBaseUrl("http://[::1]:8080")).toBe(true);
  });
});

describe("public IP and TLD parity (B1 outbound.ts:24-45)", () => {
  it.each([
    "https://168.63.129.16",
    "https://192.88.99.1",
    "https://gateway.lan",
    "https://gateway.home",
    "https://gateway.test",
    "https://gateway.invalid",
    "https://[2001:db8::1]",
    "https://[2002::1]",
    "https://[100::1]",
    "https://[2001::1]",
    "https://[3fff::1]",
  ])("denies %s", (u) => {
    expect(validateBaseUrl(u, "openai-compatible")).toEqual({ ok: false, error: copy.errors.destinationDenied });
  });
  it("accepts global unicast IPv6", () => {
    expect(validateBaseUrl("https://[2606:4700::1]", "openai-compatible")).toEqual({ ok: true, value: "https://[2606:4700::1]" });
  });
});

describe("zero storage and zero network (runtime guard)", () => {
  const GUARDED = ["localStorage", "sessionStorage", "indexedDB", "fetch", "XMLHttpRequest", "WebSocket"] as const;

  it("never touches browser storage or network globals while running every helper", () => {
    const touched: string[] = [];
    const originals = new Map<string, PropertyDescriptor | undefined>();
    for (const name of GUARDED) {
      originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get() {
          touched.push(name);
          throw new Error(`${name} accessed`);
        },
      });
    }
    try {
      customEndpointAccess(["tenant:manage"], false);
      customEndpointAccess(["ai:generate"], true);
      canSeeRestrictedViews(["tenant:manage"]);
      fillTemplate(copy.ceiling.helper, { workspaceTimezone: "UTC" });
      hasControlChars("a\tb");
      trimAsciiSpaces("  a  ");
      utf8ByteLength("é");
      validateModelId("m", "openai-compatible");
      validateOptionalModelId("", "gemini-generate-content");
      validateBaseUrl("https://api.example.com/v1", "openai-compatible");
      validateBaseUrl("https://[2606:4700::1]", "anthropic-messages");
      validateBaseUrl("http://127.0.0.1:8080", "openai-compatible", true);
      validateBaseUrl("https://10.0.0.1", "openai-compatible");
      canonicalBaseUrl("https://api.example.com/");
      isLoopbackBaseUrl("http://localhost:1");
      validateApiKey("k", true);
      parseUnitPrice("1.5");
      pricingCopy(pricingStatus({ model: "m", inputUsdPerMillion: 0, outputUsdPerMillion: 0 }));
      parseDailyCeiling("10");
      const ok = validateDraft(
        draft({ prices: [{ model: "m", inputUsdPerMillion: "1", outputUsdPerMillion: "2" }] }),
        { configs: [] },
      );
      if (!ok.ok) throw new Error("fixture");
      const list = upsertConfig([], ok.config, "a");
      const edit = draftFromConfig(list[0]);
      needsCredentialReentry(list[0], edit);
      validateDraft(edit, { configs: list, editingId: "a", allowLoopback: true });
      clearCredential(edit);
      removeConfig(list, "a");
      credentialStatusCopy(list[0].credential);
    } finally {
      for (const name of GUARDED) {
        const original = originals.get(name);
        if (original) Object.defineProperty(globalThis, name, original);
        else delete (globalThis as Record<string, unknown>)[name];
      }
    }
    expect(touched).toEqual([]);
    for (const name of GUARDED) {
      expect(Object.getOwnPropertyDescriptor(globalThis, name)).toEqual(originals.get(name));
    }
  });
});
