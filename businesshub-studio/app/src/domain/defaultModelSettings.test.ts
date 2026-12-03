import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiSettingsSection, DefaultModelSettings, DefaultModelSettingsView } from "../DefaultModelSettings";
import { CloudApiError, type CloudSession } from "./cloudClient";
import {
  D4_SETTINGS_COPY as d4,
  F1_INTERIM_COPY as copy,
  accessFor,
  applyForbidden,
  applyLoadFailed,
  applyLoaded,
  applyNoAccess,
  applySaveFailed,
  applySaved,
  beginLoad,
  beginSave,
  contextKeyOf,
  createAiSettingsClient,
  deriveSettingsView,
  initialSettingsState,
  pickModel,
  type AiSettingsClient,
  type AiSettingsPayload,
  type SettingsAccess,
  type SettingsState,
} from "./defaultModelSettings";

const session = (permissions: string[], tenant = "t-1"): CloudSession =>
  ({ token: "tok", tenant: { id: tenant, name: "T" }, user: { id: "u-1", displayName: "U" }, role: "owner", permissions }) as unknown as CloudSession;

const payload = (over: Partial<AiSettingsPayload> = {}): AiSettingsPayload => ({
  provider: "openai",
  region: "cn-test",
  eligibleModels: [
    { modelId: "m-c", displayName: "Model C" },
    { modelId: "m-a", displayName: "Model A" },
    { modelId: "m-b", displayName: "Model B" },
  ],
  effectiveDefault: { modelId: "m-a", displayName: "Model A", source: "tenant" },
  defaultUnavailable: false,
  ...over,
});

const KEY = "t-1|u-1|tenant:manage";
const tok = (seq: number, extra: object = {}) => ({ contextKey: KEY, seq, ...extra });
const loaded = (p = payload(), access: SettingsAccess = "manage"): SettingsState =>
  applyLoaded(beginLoad(initialSettingsState(KEY, access), tok(1), access), tok(1), p);
const html = (state: SettingsState) =>
  renderToStaticMarkup(
    createElement(DefaultModelSettingsView, { view: deriveSettingsView(state), onPick: () => {}, onSave: () => {}, onRetry: () => {} }),
  );
const radioValues = (markup: string) => [...markup.matchAll(/type="radio"[^>]*value="([^"]+)"/g)].map((m) => m[1]);

let fetchSpy: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchSpy = vi.fn(() => Promise.reject(new Error("network is not allowed in unit tests")));
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

describe("F1-S1 states (8)", () => {
  it("1 editable: list enabled, current default checked, save disabled until a change", () => {
    const s = loaded();
    const v = deriveSettingsView(s);
    expect(v.kind).toBe("editable");
    const m = html(s);
    expect(m).toContain(d4.label);
    expect(m).toContain(d4.help);
    expect(m).not.toMatch(/<fieldset[^>]*disabled/);
    expect(m).toMatch(/<input(?=[^>]*value="m-a")(?=[^>]*checked="")[^>]*>/);
    expect(m.match(/checked=""/g)).toHaveLength(1);
    expect(v.canSave).toBe(false);
    const picked = pickModel(s, "m-b");
    expect(deriveSettingsView(picked)).toMatchObject({ selected: "m-b", canSave: true });
  });

  it("2 read-only: without tenant:manage the list is disabled, D4-07B shown, no save button", () => {
    const s = loaded(payload(), "read");
    const m = html(s);
    expect(deriveSettingsView(s).kind).toBe("read-only");
    expect(m).toContain(d4.readOnly);
    expect(m).toMatch(/<fieldset[^>]*disabled/);
    expect(m).not.toContain(copy.save);
    expect(pickModel(s, "m-b")).toBe(s);
  });

  it("2b read-only with neither tenant:manage nor ai:generate shows the notice only", () => {
    const t = tok(1);
    const s = applyNoAccess(beginLoad(initialSettingsState(KEY, "none"), t, "none"), t);
    const m = html(s);
    expect(deriveSettingsView(s).kind).toBe("read-only");
    expect(m).toContain(d4.readOnly);
    expect(radioValues(m)).toEqual([]);
    expect(accessFor(["ai:generate"])).toBe("read");
    expect(accessFor([])).toBe("none");
    expect(accessFor(["tenant:manage"])).toBe("manage");
  });

  it("3 loading", () => {
    const s = beginLoad(initialSettingsState(KEY, "manage"), tok(1), "manage");
    expect(deriveSettingsView(s).kind).toBe("loading");
    expect(html(s)).toContain(copy.loading);
    expect(radioValues(html(s))).toEqual([]);
  });

  it("4 saved: response replaces data and confirms", () => {
    const s = beginSave(pickModel(loaded(), "m-b"), tok(2, { provider: "openai", region: "cn-test" }));
    expect(deriveSettingsView(s)).toMatchObject({ saving: true, canSave: false });
    expect(html(s)).toMatch(/<fieldset[^>]*disabled/);
    const next = applySaved(s, tok(2, { provider: "openai", region: "cn-test" }),
      payload({ effectiveDefault: { modelId: "m-b", displayName: "Model B", source: "tenant" } }));
    expect(deriveSettingsView(next)).toMatchObject({ kind: "saved", selected: "m-b", canSave: false });
    expect(html(next)).toContain(copy.saved);
  });

  it("5 empty list: no radios, no save button", () => {
    const s = loaded(payload({ eligibleModels: [], effectiveDefault: null, defaultUnavailable: true }));
    const m = html(s);
    expect(deriveSettingsView(s).kind).toBe("empty");
    expect(m).toContain(copy.empty);
    expect(radioValues(m)).toEqual([]);
    expect(m).not.toContain(copy.save);
  });

  it("6 unavailable default: D4-01C with the fallback label, nothing checked", () => {
    const s = loaded(payload({ effectiveDefault: null, defaultUnavailable: true }));
    const m = html(s);
    expect(deriveSettingsView(s)).toMatchObject({ kind: "unavailable-default", selected: null });
    expect(m).toContain(d4.unavailableDefault(d4.unknownModel));
    expect(m).not.toContain('checked=""');
  });

  it("7 load failure: D4-08 and a retry control", () => {
    const s = applyLoadFailed(beginLoad(initialSettingsState(KEY, "manage"), tok(1), "manage"), tok(1));
    const m = html(s);
    expect(deriveSettingsView(s).kind).toBe("load-failed");
    expect(m).toContain(d4.loadFailed);
    expect(m).toContain(copy.retry);
  });

  it("8 save failure: error codes map to Copy-1 rows; 403 downgrades to read-only", () => {
    const saving = beginSave(pickModel(loaded(), "m-b"), tok(2, { provider: "openai", region: "cn-test" }));
    const err = (statusCode: number, code: string) => new CloudApiError({ statusCode, code, message: "x" });
    const notAllowed = applySaveFailed(saving, tok(2), err(422, "LLM_MODEL_NOT_ALLOWED"));
    expect(deriveSettingsView(notAllowed).kind).toBe("save-failed");
    expect(html(notAllowed)).toContain(d4.notAllowed("Model B"));
    expect(applySaveFailed(saving, tok(2), err(422, "LLM_MODEL_UNAVAILABLE")).save.message).toBe(d4.unavailable("Model B"));
    expect(applySaveFailed(saving, tok(2), err(500, "INTERNAL")).save.message).toBe(copy.saveFailed);
    expect(applySaveFailed(saving, tok(2), new Error("boom")).save.message).toBe(copy.saveFailed);
    const denied = applySaveFailed(saving, tok(2), err(403, "PERMISSION_DENIED"));
    expect(denied.access).toBe("read");
    expect(denied.save.message).toBe(d4.readOnly);
    expect(applySaveFailed(saving, tok(2), err(409, "LLM_ROUTE_CHANGED")).reloadRequested).toBe(true);
  });
});

describe("F1-S1 options equal the server list", () => {
  it("renders exactly the supplied IDs in the supplied order, with no option elements", () => {
    const m = html(loaded());
    expect(radioValues(m)).toEqual(["m-c", "m-a", "m-b"]);
    expect(m).not.toContain("<option");
    expect(m).not.toContain('role="option"');
    const unavailable = html(loaded(payload({ effectiveDefault: null, defaultUnavailable: true })));
    expect(radioValues(unavailable)).toEqual(["m-c", "m-a", "m-b"]);
  });

  it("rejects picks that are not in the list", () => {
    const s = loaded();
    expect(pickModel(s, "m-zzz")).toBe(s);
  });
});

describe("F1-S1 obsolete responses are discarded", () => {
  it("a read that resolves after a tenant/user/permission change is ignored", () => {
    const first = beginLoad(initialSettingsState(KEY, "manage"), tok(1), "manage");
    const otherKey = contextKeyOf(session(["tenant:manage"], "t-2"));
    const switched = beginLoad(first, { contextKey: otherKey, seq: 2 }, "manage");
    const late = applyLoaded(switched, tok(1), payload());
    expect(late).toBe(switched);
    expect(late.data).toBeNull();
    expect(applyLoadFailed(switched, tok(1))).toBe(switched);
    expect(applyForbidden(switched, tok(1), "none")).toBe(switched);
  });

  it("a superseded read in the same context is ignored", () => {
    const s = beginLoad(beginLoad(initialSettingsState(KEY, "manage"), tok(1), "manage"), tok(2), "manage");
    expect(applyLoaded(s, tok(1), payload())).toBe(s);
    expect(applyLoaded(s, tok(2), payload()).data).not.toBeNull();
  });

  it("a save response for another provider/region is discarded and a reload is requested", () => {
    const t = tok(2, { provider: "openai", region: "cn-test" });
    const s = beginSave(pickModel(loaded(), "m-b"), t);
    const moved = applySaved(s, t, payload({ region: "cn-other" }));
    expect(moved.data?.region).toBe("cn-test");
    expect(moved.reloadRequested).toBe(true);
    expect(moved.save.status).toBe("idle");
    const afterSwitch = beginLoad(s, { contextKey: "t-2|u-1|tenant:manage", seq: 3 }, "manage");
    expect(applySaved(afterSwitch, t, payload())).toBe(afterSwitch);
    expect(applySaveFailed(afterSwitch, t, new Error("x"))).toBe(afterSwitch);
  });
});

describe("F1-S1 client (stubbed fetch, zero network)", () => {
  it("reads and patches /ai/settings and keeps only the five contract fields", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const stub = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ ...payload(), masked: true, rememberedModel: null }), { status: 200 });
    }) as unknown as typeof fetch;
    const client = createAiSettingsClient("", stub);
    const read = await client.readSettings(session(["tenant:manage"]));
    expect(Object.keys(read).sort()).toEqual(["defaultUnavailable", "effectiveDefault", "eligibleModels", "provider", "region"]);
    await client.saveDefault(session(["tenant:manage"]), "m-b");
    expect(calls[0].url).toBe("/api/v1/tenants/t-1/ai/settings");
    expect(calls[0].init.method).toBe("GET");
    expect(calls[1].init.method).toBe("PATCH");
    expect(JSON.parse(String(calls[1].init.body))).toEqual({ defaultModel: "m-b" });
    const models = await client.readModels(session(["ai:generate"]));
    expect(models.eligibleModels.map((m) => m.modelId)).toEqual(["m-c", "m-a", "m-b"]);
  });

  it("maps HTTP errors to CloudApiError with the server code", async () => {
    const stub = (async () =>
      new Response(JSON.stringify({ error: { code: "LLM_MODEL_NOT_ALLOWED", message: "no" } }), { status: 422 })) as unknown as typeof fetch;
    await expect(createAiSettingsClient("", stub).saveDefault(session(["tenant:manage"]), "x")).rejects.toMatchObject({
      statusCode: 422,
      code: "LLM_MODEL_NOT_ALLOWED",
    });
  });
});

describe("F1-S1 mounting", () => {
  const client: AiSettingsClient = {
    readSettings: vi.fn(),
    readModels: vi.fn(),
    saveDefault: vi.fn(),
  };
  it("the collapsed section renders no list and calls nothing", () => {
    const m = renderToStaticMarkup(createElement(ApiSettingsSection, { session: session(["tenant:manage"]), client }));
    expect(m).toContain(copy.heading);
    expect(m).toContain('aria-expanded="false"');
    expect(radioValues(m)).toEqual([]);
    expect(client.readSettings).not.toHaveBeenCalled();
  });
  it("the settings container first paints the loading state", () => {
    const m = renderToStaticMarkup(createElement(DefaultModelSettings, { session: session(["tenant:manage"]), client }));
    expect(m).toContain('data-state="loading"');
  });
});
