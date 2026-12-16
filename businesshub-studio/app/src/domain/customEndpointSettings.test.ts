// Sweep #11 S11-F1 Slice 2: CustomEndpointSettings render, access gating, a11y wiring,
// canonical copy only, and zero network / zero browser storage on render.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CustomEndpointSettings,
  deleteConfigState,
  editDraftState,
  revokeConfirmState,
  saveState,
  setOptedInState,
  startEditState,
  type CustomEndpointPanelState,
  type CustomEndpointSettingsProps,
} from "../CustomEndpointSettings";
import { ApiSettingsSection } from "../DefaultModelSettings";
import type { CloudSession } from "./cloudClient";
import {
  CUSTOM_ENDPOINT_COPY as copy,
  connectionCopy as live,
  draftFromConfig,
  emptyDraft,
  isKeylessEligible,
  validateDraft,
  type StoredCustomConfig,
} from "./customEndpoint";

function session(permissions: string[]): CloudSession {
  return {
    token: "session-token",
    user: { id: "u1", name: "Ada", email: "ada@example.com" },
    tenant: { id: "t1", slug: "t", name: "T", dailyBudgetUsdMicros: 0, aiCircuitOpen: false },
    role: "owner",
    permissions,
  } as unknown as CloudSession;
}

const MANAGE = ["tenant:manage", "ai:generate"];
const MEMBER = ["ai:generate"];

function render(props: Partial<CustomEndpointSettingsProps> & { permissions?: string[] } = {}): string {
  const { permissions = MANAGE, ...rest } = props;
  return renderToStaticMarkup(
    createElement(CustomEndpointSettings, { session: session(permissions), workspaceTimezone: "America/Denver", ...rest }),
  );
}

const decode = (html: string) =>
  html.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

const saved: StoredCustomConfig = {
  id: "c1",
  configName: "Gateway",
  protocol: "openai-compatible",
  baseUrl: "https://api.example.com/v1",
  defaultModelId: null,
  presetModels: ["m1"],
  supportsReasoningEffort: false,
  prices: [
    { model: "m1", inputUsdPerMillion: 0, outputUsdPerMillion: 0 },
    { model: "m2", inputUsdPerMillion: null, outputUsdPerMillion: null },
  ],
  credential: "configured",
};

it("links each disabled Test to its own held status and leaves active Test undescribed", () => {
  const config = { ...saved, revision: 1, inactive: true };
  const html = decode(render({ initialState: { optedIn: true, configs: [
    config, { ...config, id: "c2" }, { ...config, id: "c3", inactive: false },
  ] } }));
  const banners = [...html.matchAll(/<div role="status" id="([^"]+)">(<strong[^>]*>.*?)<\/div>/g)];
  expect(new Set(banners.map(m => m[1])).size).toBe(2);
  const buttons = html.match(/<button[^>]*aria-expanded="false"[^>]*>[^<]*<\/button>/g)?.filter(b => b.endsWith(live.test + "</button>"));
  expect(buttons).toHaveLength(3);
  banners.forEach(([, id, content], i) => {
    expect(content).toMatch(/<strong class="status-chip [^"]+"><svg[^>]+aria-hidden="true"/);
    expect(content).toContain(live.inactive);
    expect(content).toContain(live.holdHelp);
    expect(content).toContain(live.blocked);
    expect(buttons?.[i]).toContain("disabled");
    expect(buttons?.[i]).toContain('aria-describedby="' + id + '"');
  });
  expect(buttons?.[2]).not.toMatch(/disabled|aria-describedby/);
});

function editing(state: Partial<CustomEndpointPanelState["editing"] & object> = {}): Partial<CustomEndpointPanelState> {
  return { optedIn: true, editing: { draft: emptyDraft(), errors: {}, submitted: false, ...state } };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("access gating (J1 Condition 6, Q12(A), Q15(b))", () => {
  it("renders nothing without ai:generate or tenant:manage", () => {
    expect(render({ permissions: ["store:read"] })).toBe("");
  });
  it("shows the member disabled view and no actions, ceiling or restricted views when not opted in", () => {
    const html = decode(render({ permissions: MEMBER }));
    expect(html).toContain(copy.panel.heading);
    expect(html).toContain(copy.optIn.disabledMemberView);
    expect(html).not.toContain(copy.actions.addConfig);
    expect(html).not.toContain(copy.ceiling.label);
    expect(html).not.toContain(copy.audit.heading);
    expect(html).not.toContain(copy.retired.heading);
  });
  it("opted-in members get the empty list and Add configuration, still no restricted views", () => {
    const html = decode(render({ permissions: MEMBER, optedIn: true }));
    expect(html).toContain(copy.panel.empty);
    expect(html).toContain(copy.actions.addConfig);
    expect(html).not.toContain(copy.ceiling.label);
    expect(html).not.toContain(copy.audit.heading);
  });
  it("tenant:manage sees the opt-in toggle, ceiling form and both restricted views", () => {
    const html = decode(render());
    expect(html).toContain(copy.optIn.toggleLabel);
    expect(html).toContain(copy.optIn.disabledStatus);
    expect(html).not.toContain(copy.actions.addConfig);
    expect(html).toContain(copy.ceiling.label);
    expect(html).toContain("midnight (America/Denver)");
    expect(html).toContain(copy.actions.saveCeiling);
    expect(html).toContain(copy.actions.clearCeiling);
    expect(html).toContain(copy.audit.empty);
    expect(html).toContain(copy.retired.empty);
    expect(decode(render({ optedIn: true }))).toContain(copy.optIn.enabledStatus);
  });
});

describe("restricted views expose only C1 §10 columns", () => {
  it("renders the 11 audit columns and exactly the 5 retired keyless columns, with no key status", () => {
    const html = decode(
      render({
        auditRows: [
          {
            timestamp: "2026-12-12T00:00:00Z",
            auditRef: "a1",
            configRef: "cfg_1",
            userRef: "usr_1",
            operation: "generate",
            endpointOrigin: "https://api.example.com",
            requestedModelId: "m1",
            returnedModelId: "m1",
            identityStatus: "unverified",
            outcome: "200",
            failedCheck: "",
          },
        ],
        retiredRows: [{ configRef: "cfg_2", ownerRef: "own_2", endpointOrigin: "https://x.example.com", requestedModelId: "m", returnedModelId: "m" }],
      }),
    );
    const audit = html.slice(html.indexOf(copy.audit.heading), html.indexOf(copy.retired.heading));
    const retired = html.slice(html.indexOf(copy.retired.heading));
    expect(audit.match(/<th scope="col">/g)).toHaveLength(11);
    for (const column of copy.audit.columns) expect(audit).toContain(`<th scope="col">${column}</th>`);
    expect(audit).toContain(copy.audit.identityStatus.unverified);
    expect([...retired.matchAll(/<th scope="col">([^<]*)<\/th>/g)].map((m) => m[1])).toEqual([...copy.retired.columns]);
    for (const text of [copy.ownership.credentialConfigured, copy.ownership.credentialNotConfigured, copy.actions.revokeCredential]) {
      expect(audit + retired).not.toContain(text);
    }
  });
});

describe("saved configurations (OQ-1 B, 2b(ii), 8b(a))", () => {
  it("lists each config with owner badge, masked credential status, pricing badges and actions", () => {
    const html = decode(render({ permissions: MEMBER, initialState: { optedIn: true, configs: [saved] } }));
    expect(html).toContain("Private configuration (Ada)");
    expect(html).toContain(copy.ownership.credentialConfigured);
    expect(html).toContain(`m1: ${copy.pricing.freeBadge}`);
    expect(html).toContain(`m2: ${copy.pricing.unpricedBadge}`);
    for (const label of [copy.actions.editConfig, copy.actions.deleteConfig, copy.actions.revokeCredential]) expect(html).toContain(label);
    expect(html).not.toContain(copy.panel.empty);
  });
  it("shows the §2.4 revoke confirmation with Cancel, then the receipt", () => {
    const confirm = decode(render({ initialState: { optedIn: true, configs: [saved], revokingId: "c1" } }));
    expect(confirm).toContain('role="alertdialog"');
    expect(confirm).toContain(copy.revoke.confirm);
    expect(confirm).toContain(`>${copy.actions.cancel}</button>`);
    const receipt = decode(render({ initialState: { optedIn: true, configs: [{ ...saved, credential: "none" }], revokedId: "c1" } }));
    expect(receipt).toContain(copy.revoke.receipt);
    expect(receipt).toContain(copy.ownership.credentialNotConfigured);
    expect(receipt).not.toContain(`>${copy.actions.revokeCredential}</button>`);
  });
});

describe("configuration form (Q06(a), S-1, Q10, Q02(b), 4c(i))", () => {
  it("defaults to openai-compatible, lists all 3 protocols and labels every field", () => {
    const html = decode(render({ initialState: editing() }));
    expect(html).toMatch(/<option value="openai-compatible" selected="">OpenAI-compatible Chat Completions \(default\)<\/option>/);
    expect(html).toContain(copy.form.protocolOptions["anthropic-messages"]);
    expect(html).toContain(copy.form.protocolOptions["gemini-generate-content"]);
    expect(html).toContain(copy.form.protocolHelpers["openai-compatible"]);
    const labels = [...html.matchAll(/<label for="([^"]+)"/g)].map((m) => m[1]);
    expect(labels.length).toBeGreaterThanOrEqual(5);
    for (const target of labels) expect(html).toContain(`id="${target}"`);
    for (const label of [copy.actions.saveConfig, copy.actions.cancel, copy.actions.addPreset, copy.actions.addPriceRow]) expect(html).toContain(label);
    expect(html).toContain(copy.form.connectionDisclosure);
    expect(html).not.toContain(copy.form.reasoningEffortLabel);
    expect(html).not.toContain(copy.form.loopbackHelper);
  });
  it("credential input is write-only: password type, blank when editing a saved config", () => {
    const html = render({ initialState: { optedIn: true, configs: [saved], editing: { id: "c1", draft: { ...emptyDraft(), configName: "Gateway", baseUrl: saved.baseUrl }, errors: {}, submitted: false } } });
    expect(html).toMatch(/<input id="[^"]+" type="password" autoComplete="new-password" spellcheck="false" aria-describedby="[^"]+" value=""/);
  });
  it("shows Low/Medium/High only when reasoning effort support is declared", () => {
    const html = decode(render({ initialState: editing({ draft: { ...emptyDraft(), supportsReasoningEffort: true, reasoningEffort: "high" } }) }));
    expect(html).toContain(copy.form.reasoningEffortLabel);
    expect(html).toMatch(/<option value="high" selected="">High<\/option>/);
    expect(html).toContain(">Low</option>");
    expect(html).toContain(">Medium</option>");
  });
  it("renders preset and unit-price rows with their remove actions and the 3 price columns", () => {
    const draft = { ...emptyDraft(), presetModels: ["m1"], prices: [{ model: "m1", inputUsdPerMillion: "0", outputUsdPerMillion: "" }] };
    const html = decode(render({ initialState: editing({ draft }) }));
    expect(html).toContain(copy.actions.removePreset);
    expect(html).toContain(copy.actions.removePriceRow);
    expect(html).toContain(`<caption>${copy.form.priceLabel}</caption>`);
    for (const column of Object.values(copy.form.priceColumns)) expect(html).toContain(`<th scope="col">${column}</th>`);
  });
  it("wires Addendum 1 #14-#16 errors with aria-invalid, aria-describedby and role=alert", () => {
    const draft = { ...emptyDraft(), prices: [{ model: "m", inputUsdPerMillion: "1", outputUsdPerMillion: "1" }, { model: "m", inputUsdPerMillion: "", outputUsdPerMillion: "" }] };
    const result = validateDraft(draft, { configs: [] });
    expect(result.ok).toBe(false);
    const errors = result.ok ? {} : result.errors;
    expect(errors.configName).toBe(copy.errors.configNameInvalid);
    expect(errors.prices).toBe(copy.errors.priceDuplicate);
    const html = decode(render({ initialState: editing({ draft, errors, submitted: true }) }));
    expect(html).toContain(copy.errors.formInvalid);
    expect(html).toContain(copy.errors.configNameInvalid);
    expect(html).toContain(copy.errors.priceDuplicate);
    const nameError = /<p id="([^"]+)" class="custom-endpoints__error" role="alert"><svg[^>]*aria-hidden="true"[^>]*>.*?<\/svg>Enter a unique configuration name/.exec(html);
    expect(nameError).not.toBeNull();
    expect(html).toMatch(new RegExp(`aria-invalid="true" aria-describedby="[^"]*${nameError?.[1]}`));
    const ceiling = decode(render({ initialState: { ceilingDraft: "0", ceilingError: copy.errors.amountInvalid } }));
    expect(ceiling).toContain(copy.errors.amountInvalid);
    expect(ceiling).toContain('aria-invalid="true"');
  });
  it("shows the re-entry notice when an existing config's base URL changes", () => {
    const html = decode(
      render({ initialState: { optedIn: true, configs: [saved], editing: { id: "c1", draft: { ...emptyDraft(), configName: "Gateway", baseUrl: "https://other.example.com" }, errors: {}, submitted: false } } }),
    );
    expect(html).toContain(copy.form.credentialReentry);
  });
  it("shows the loopback helper when the server flag is on; keyless only for a validated loopback URL", () => {
    const html = decode(render({ allowLoopback: true, initialState: editing() }));
    expect(html).toContain(copy.form.loopbackHelper);
    expect(html).not.toContain(copy.form.keylessCheckbox);
    const loopback = { ...emptyDraft(), baseUrl: "http://127.0.0.1:11434/v1" };
    expect(decode(render({ allowLoopback: true, initialState: editing({ draft: loopback }) }))).toContain(copy.form.keylessCheckbox);
    const off = decode(render({ allowLoopback: false, initialState: editing({ draft: loopback }) }));
    expect(off).not.toContain(copy.form.loopbackHelper);
    expect(off).not.toContain(copy.form.keylessCheckbox);
  });
});

describe("Round 3 remediation (Role 1 cross-review items 1-2)", () => {
  const SECRET = "sk-dummy-replacement-0001";
  const LOOPBACK = "http://127.0.0.1:11434/v1";
  const other: StoredCustomConfig = { ...saved, id: "c2", configName: "Other" };
  const keylessSaved: StoredCustomConfig = { ...saved, id: "k1", configName: "Local", baseUrl: LOOPBACK, credential: "keyless" };
  const panel = (over: Partial<CustomEndpointPanelState> = {}): CustomEndpointPanelState => ({
    optedIn: true,
    configs: [],
    editing: null,
    revokingId: null,
    revokedId: null,
    ceilingDraft: "",
    ceilingError: null,
    ...over,
  });
  const cfg = (s: CustomEndpointPanelState, id: string): StoredCustomConfig => {
    const found = s.configs.find((c) => c.id === id);
    if (!found) throw new Error(`missing config ${id}`);
    return found;
  };
  const passwordInput = (html: string) => html.match(/<input[^>]*type="password"[^>]*>/)?.[0] ?? "";
  const keylessBox = (html: string) => {
    const at = html.indexOf(copy.form.keylessCheckbox);
    return at < 0 ? "" : html.slice(html.lastIndexOf("<input", at), at);
  };
  // Mirrors the card's onRevokeStart patch.
  const startRevoke = (s: CustomEndpointPanelState, id: string) => ({ ...s, revokingId: id, revokedId: null });
  let seq = 0;
  const newId = () => `new-${++seq}`;

  it("item 1: confirmed revoke during an edit drops that editor and typed key; other edits survive", () => {
    let s = startEditState(panel({ configs: [saved, other] }), saved);
    s = editDraftState(s, { apiKey: SECRET }, false);
    expect(s.editing?.draft.apiKey).toBe(SECRET);
    s = revokeConfirmState(startRevoke(s, "c1"), "c1");
    expect(cfg(s, "c1").credential).toBe("none");
    expect(s.editing).toBeNull();
    expect(s.revokingId).toBeNull();
    expect(s.revokedId).toBe("c1");
    expect(JSON.stringify(s)).not.toContain(SECRET);
    const html = decode(render({ initialState: s }));
    expect(html).toContain(copy.revoke.receipt);
    expect(html).toContain(copy.ownership.credentialNotConfigured);
    expect(html).not.toContain('type="password"');
    expect(html).not.toContain(SECRET);
    expect(passwordInput(render({ initialState: startEditState(s, cfg(s, "c1")) }))).toContain('value=""');

    const otherEdit = editDraftState(startEditState(panel({ configs: [saved, other] }), other), { apiKey: SECRET, configName: "Other 2" }, false);
    const kept = revokeConfirmState(startRevoke(otherEdit, "c1"), "c1");
    expect(kept.editing).toBe(otherEdit.editing);
    expect(cfg(kept, "c2").credential).toBe("configured");
    const fresh = editDraftState(panel({ configs: [saved], editing: { draft: emptyDraft(), errors: {}, submitted: false } }), { configName: "Fresh" }, false);
    expect(revokeConfirmState(startRevoke(fresh, "c1"), "c1").editing).toBe(fresh.editing);
  });

  it("item 1: a stale Save after a confirmed revoke cannot restore configured", () => {
    let s = editDraftState(startEditState(panel({ configs: [saved] }), saved), { apiKey: SECRET }, false);
    s = revokeConfirmState(startRevoke(s, "c1"), "c1");
    const after = saveState(s, false, newId);
    expect(after).toBe(s);
    expect(cfg(after, "c1").credential).toBe("none");
    expect(after.revokedId).toBe("c1");
    expect(decode(render({ initialState: after }))).not.toContain(copy.ownership.credentialConfigured);
  });

  it("item 1: a fresh save clears the old revoke receipt and never coexists with it", () => {
    const revoked = revokeConfirmState(startRevoke(panel({ configs: [saved, other] }), "c1"), "c1");
    const reopened = saveState(editDraftState(startEditState(revoked, cfg(revoked, "c1")), { apiKey: "sk-fresh-key-0002" }, false), false, newId);
    expect(cfg(reopened, "c1").credential).toBe("configured");
    expect(reopened.revokedId).toBeNull();
    // Direct save transition while the receipt is still showing.
    const open = { ...revoked, editing: { id: "c1", draft: { ...draftFromConfig(cfg(revoked, "c1")), apiKey: "sk-fresh-key-0003" }, errors: {}, submitted: false } };
    const direct = saveState(open, false, newId);
    expect(cfg(direct, "c1").credential).toBe("configured");
    expect(direct.revokedId).toBeNull();
    const html = decode(render({ initialState: direct }));
    expect(html).not.toContain(copy.revoke.receipt);
    expect(html).toContain(copy.ownership.credentialConfigured);
    // Saving a different config leaves c1's receipt alone.
    const otherSave = saveState({ ...revoked, editing: { id: "c2", draft: draftFromConfig(other), errors: {}, submitted: false } }, false, newId);
    expect(otherSave.revokedId).toBe("c1");
  });

  it("item 2: flag-on empty, invalid or public URLs show the loopback helper but no keyless control", () => {
    for (const baseUrl of ["", "not a url", "https://api.example.com"]) {
      const html = decode(render({ allowLoopback: true, initialState: editing({ draft: { ...emptyDraft(), baseUrl, keyless: true } }) }));
      expect(html).toContain(copy.form.loopbackHelper);
      expect(html).not.toContain(copy.form.keylessCheckbox);
      expect(passwordInput(html)).not.toBe("");
      expect(passwordInput(html)).not.toContain("disabled");
    }
    const edit = { optedIn: true, configs: [saved], editing: { id: "c1", draft: { ...draftFromConfig(saved), keyless: true }, errors: {}, submitted: false } };
    const html = decode(render({ allowLoopback: true, initialState: edit }));
    expect(html).toContain(copy.form.loopbackHelper);
    expect(html).not.toContain(copy.form.keylessCheckbox);
    expect(passwordInput(html)).not.toContain("disabled");
    expect(isKeylessEligible("https://api.example.com", "openai-compatible", true)).toBe(false);
    expect(isKeylessEligible("", "openai-compatible", true)).toBe(false);
    expect(isKeylessEligible(LOOPBACK, "openai-compatible", false)).toBe(false);
    expect(isKeylessEligible(LOOPBACK, "openai-compatible", true)).toBe(true);
    const r = validateDraft({ ...emptyDraft(), configName: "Pub", baseUrl: "https://api.example.com/v1", keyless: true }, { configs: [], allowLoopback: true });
    expect(r.ok).toBe(false);
    expect(r.ok ? undefined : r.errors.apiKey).toBeDefined();
  });

  it("item 2: leaving loopback clears a stale keyless choice; returning does not re-check it", () => {
    let s = startEditState(panel({ configs: [keylessSaved] }), keylessSaved);
    expect(s.editing?.draft.keyless).toBe(true);
    expect(passwordInput(render({ allowLoopback: true, initialState: s }))).toContain("disabled");
    s = editDraftState(s, { baseUrl: "https://api.example.com/v1" }, true);
    expect(s.editing?.draft.keyless).toBe(false);
    let html = decode(render({ allowLoopback: true, initialState: s }));
    expect(html).not.toContain(copy.form.keylessCheckbox);
    expect(passwordInput(html)).not.toContain("disabled");
    expect(html).toContain(copy.form.credentialReentry);
    const noKey = saveState(s, true, newId);
    expect(noKey.editing?.errors.apiKey).toBeDefined();
    expect(cfg(noKey, "k1").credential).toBe("keyless");
    s = editDraftState(s, { baseUrl: LOOPBACK }, true);
    expect(s.editing?.draft.keyless).toBe(false);
    html = decode(render({ allowLoopback: true, initialState: s }));
    expect(html).toContain(copy.form.keylessCheckbox);
    expect(keylessBox(html)).not.toContain("checked");
    expect(passwordInput(html)).not.toContain("disabled");
    const proto = editDraftState(startEditState(panel({ configs: [keylessSaved] }), keylessSaved), { protocol: "anthropic-messages" }, true);
    const d = proto.editing?.draft;
    expect(d && d.keyless).toBe(d ? isKeylessEligible(d.baseUrl, d.protocol, true) : false);
  });

  it("item 2: only a validated flag-on loopback URL offers keyless, locks the key field and saves keyless", () => {
    let s = panel({ editing: { draft: { ...emptyDraft(), configName: "Local", baseUrl: LOOPBACK }, errors: {}, submitted: false } });
    let html = decode(render({ allowLoopback: true, initialState: s }));
    expect(html).toContain(copy.form.keylessCheckbox);
    expect(passwordInput(html)).not.toContain("disabled");
    s = editDraftState(s, { keyless: true, apiKey: "" }, true);
    html = decode(render({ allowLoopback: true, initialState: s }));
    expect(keylessBox(html)).toContain("checked");
    expect(passwordInput(html)).toContain("disabled");
    const done = saveState(s, true, () => "n1");
    expect(done.editing).toBeNull();
    expect(cfg(done, "n1").credential).toBe("keyless");
  });

  it("item 2: flag-off keyless edit keeps the key field editable and hides keyless", () => {
    const s = startEditState(panel({ configs: [keylessSaved] }), keylessSaved);
    const html = decode(render({ allowLoopback: false, initialState: s }));
    expect(passwordInput(html)).not.toContain("disabled");
    expect(html).not.toContain(copy.form.keylessCheckbox);
    expect(html).not.toContain(copy.form.loopbackHelper);
  });
});

describe("no network, no browser storage, canonical copy only", () => {
  it("renders every state without fetch or storage access", () => {
    const fetchSpy = vi.fn();
    const touched: string[] = [];
    const storage = (name: string) =>
      new Proxy({}, { get: (_t, key) => { touched.push(`${name}.${String(key)}`); return () => undefined; } });
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal("XMLHttpRequest", vi.fn());
    vi.stubGlobal("localStorage", storage("localStorage"));
    vi.stubGlobal("sessionStorage", storage("sessionStorage"));
    vi.stubGlobal("indexedDB", storage("indexedDB"));
    render();
    render({ permissions: MEMBER });
    render({ initialState: { optedIn: true, configs: [saved], revokingId: "c1" } });
    render({ allowLoopback: true, initialState: editing({ draft: { ...emptyDraft(), supportsReasoningEffort: true, reasoningEffort: "low" } }) });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(touched).toEqual([]);
  });
  it("adds no vendor/plan copy and never echoes a typed credential into text", () => {
    const html = decode(render({ initialState: editing({ draft: { ...emptyDraft(), apiKey: "sk-live-secret" }, submitted: true, errors: { apiKey: copy.errors.apiKey } }) }));
    const text = html.replace(/<[^>]*>/g, " ");
    expect(text).not.toContain("sk-live-secret");
    expect(text).not.toMatch(/\b(enable_thinking|Pro plan|Plus plan|subscription tier)\b/i);
  });
});

describe("Round 2 remediation (Role 2 R1 items 1-4a)", () => {
  const keylessSaved: StoredCustomConfig = {
    ...saved,
    id: "k1",
    configName: "Local",
    baseUrl: "http://127.0.0.1:11434/v1",
    credential: "keyless",
  };
  const passwordInput = (html: string) => html.match(/<input[^>]*type="password"[^>]*>/)?.[0] ?? "";
  const panel = (over: Partial<CustomEndpointPanelState> = {}): CustomEndpointPanelState => ({
    optedIn: true,
    configs: [],
    editing: null,
    revokingId: null,
    revokedId: null,
    ceilingDraft: "",
    ceilingError: null,
    ...over,
  });

  it("item 1: a saved keyless config stays credential-editable when loopback is off", () => {
    const initialState = {
      optedIn: true,
      configs: [keylessSaved],
      editing: { id: "k1", draft: draftFromConfig(keylessSaved), errors: {}, submitted: false },
    };
    const off = passwordInput(render({ allowLoopback: false, initialState }));
    expect(off).not.toBe("");
    expect(off).not.toContain("disabled");
    // Control: with loopback on, the visible keyless checkbox still locks the field.
    expect(passwordInput(render({ allowLoopback: true, initialState }))).toContain("disabled");
    const r = validateDraft(
      { ...draftFromConfig(keylessSaved), baseUrl: "https://api.example.com/v1", apiKey: "sk-fresh-key-0001" },
      { configs: [keylessSaved], editingId: "k1", allowLoopback: false },
    );
    expect(r.ok).toBe(true);
    expect(r.ok && r.config.credential).toBe("configured");
    expect(r.ok && r.apiKey).toBe("sk-fresh-key-0001");
  });

  it("item 2: deleting the edited config drops the form, typed key and pending revoke", () => {
    const other: StoredCustomConfig = { ...saved, id: "c2", configName: "Other" };
    const typed = { id: "c1", draft: { ...draftFromConfig(saved), apiKey: "sk-typed-secret" }, errors: {}, submitted: false };
    const next = deleteConfigState(panel({ configs: [saved, other], editing: typed, revokingId: "c1", revokedId: "c1" }), "c1");
    expect(next.configs.map((c) => c.id)).toEqual(["c2"]);
    expect(next.editing).toBeNull();
    expect(next.revokingId).toBeNull();
    expect(next.revokedId).toBeNull();
    expect(JSON.stringify(next)).not.toContain("sk-typed-secret");
    const kept = deleteConfigState(panel({ configs: [saved, other], editing: typed, revokingId: "c1" }), "c2");
    expect(kept.configs.map((c) => c.id)).toEqual(["c1"]);
    expect(kept.editing).toBe(typed);
    expect(kept.revokingId).toBe("c1");
  });

  it("item 3: turning opt-in off clears hidden edit state and pending revoke", () => {
    const typed = { draft: { ...emptyDraft(), apiKey: "sk-typed-secret" }, errors: {}, submitted: false };
    const off = setOptedInState(panel({ configs: [saved], editing: typed, revokingId: "c1" }), false);
    expect(off.optedIn).toBe(false);
    expect(off.editing).toBeNull();
    expect(off.revokingId).toBeNull();
    expect(off.configs).toEqual([saved]);
    expect(JSON.stringify(off)).not.toContain("sk-typed-secret");
    const on = setOptedInState(panel({ optedIn: false }), true);
    expect(on.optedIn).toBe(true);
  });

  it("item 4a: tenant:manage without ai:generate gets no private-config controls", () => {
    const html = decode(render({ permissions: ["tenant:manage"], initialState: { optedIn: true } }));
    expect(html).not.toContain(copy.actions.addConfig);
    expect(html).not.toContain(copy.panel.empty);
    expect(html).toContain(copy.optIn.toggleLabel);
    expect(html).toContain(copy.ceiling.label);
    expect(html).toContain(copy.audit.heading);
    expect(html).toContain(copy.retired.heading);
    // Control: with ai:generate the same opted-in panel shows the config controls.
    expect(decode(render({ permissions: MANAGE, initialState: { optedIn: true } }))).toContain(copy.actions.addConfig);
  });
});

describe("ApiSettingsSection mount", () => {
  it("mounts the private custom endpoints panel inside the open API settings body", () => {
    const html = decode(renderToStaticMarkup(createElement(ApiSettingsSection, { session: session(MANAGE), defaultOpen: true })));
    expect(html).toContain(`<h3 id="`);
    expect(html).toContain(copy.panel.heading);
    const closed = decode(renderToStaticMarkup(createElement(ApiSettingsSection, { session: session(MANAGE) })));
    expect(closed).not.toContain(copy.panel.heading);
  });
});
