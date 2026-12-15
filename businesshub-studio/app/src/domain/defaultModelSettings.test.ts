import { createElement } from "react";
import { Icon } from "../Icon";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiSettingsSection, DefaultModelSettings, DefaultModelSettingsView } from "../DefaultModelSettings";
import { CloudApiError, type CloudSession } from "./cloudClient";
import {
  D4_SETTINGS_COPY as d4,
  D4_SETTINGS_UI_COPY as copy,
  accessFor,
  applyForbidden,
  applyLoadFailed,
  applyLoaded,
  applyNoAccess,
  applyReadOnlyFailed,
  applySaveFailed,
  applySaved,
  beginLoad,
  beginSave,
  contextKeyOf,
  createAiSettingsClient,
  deriveSettingsView,
  initialSettingsState,
  pickModel,
  runLoad,
  runSave,
  createSaveTracker,
  settingsBodyMounted,
  trackSaving,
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
const westPayload = (): AiSettingsPayload =>
  payload({
    region: "west",
    eligibleModels: [{ modelId: "C", displayName: "Model C" }],
    effectiveDefault: { modelId: "C", displayName: "Model C", source: "tenant" },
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
const cell = (markup: string, testId: string) => new RegExp(`data-testid="${testId}"[^>]*>([^<]*)<`).exec(markup)?.[1];
const occurrences = (markup: string, text: string) => markup.split(text).length - 1;
const err = (statusCode: number, code: string) => new CloudApiError({ statusCode, code, message: "x" });

/** Drives runLoad/runSave against one local state, the same way the container does. */
function harness(client: AiSettingsClient, permissions: string[]) {
  const s = session(permissions);
  const key = contextKeyOf(s);
  const access = accessFor(permissions);
  let state = initialSettingsState(key, access);
  let seq = 0;
  const dispatch = (update: (x: SettingsState) => SettingsState) => {
    state = update(state);
  };
  return {
    state: () => state,
    view: () => deriveSettingsView(state),
    markup: () => html(state),
    load: () => runLoad(client, s, { contextKey: key, seq: ++seq }, access, dispatch),
    pick: (modelId: string) => dispatch((x) => pickModel(x, modelId)),
    save: () => {
      const t = { contextKey: key, seq: ++seq, provider: state.data?.provider, region: state.data?.region };
      return runSave(client, s, t, state.pending ?? "", dispatch, () => seq === t.seq);
    },
  };
}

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
    expect(occurrences(m, d4.readOnly)).toBe(1);
    expect(m).toMatch(/<p role="status" class="status-chip status-neutral"><svg[^>]*aria-hidden="true"/);
    expect(m).toContain("</svg>" + d4.readOnly);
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
    expect(m).toContain("</svg>" + d4.unavailableDefault(d4.unknownModel));
    expect(m).toMatch(/<p role="status" class="status-chip status-warning"><svg[^>]*aria-hidden="true"/);
    expect(m).not.toContain('checked=""');
  });

  it("7 load failure: D4-08 and a retry control", () => {
    const s = applyLoadFailed(beginLoad(initialSettingsState(KEY, "manage"), tok(1), "manage"), tok(1));
    const m = html(s);
    expect(deriveSettingsView(s).kind).toBe("load-failed");
    expect(m).toContain(d4.loadFailed);
    expect(m).toContain(copy.retry);
  });

  it("8 save failure: error codes map to Copy-1 rows; 403 always clears stale data", () => {
    const saving = beginSave(pickModel(loaded(), "m-b"), tok(2, { provider: "openai", region: "cn-test" }));
    const notAllowed = applySaveFailed(saving, tok(2), err(422, "LLM_MODEL_NOT_ALLOWED"));
    expect(deriveSettingsView(notAllowed).kind).toBe("save-failed");
    expect(html(notAllowed)).toContain(d4.notAllowed("Model B"));
    expect(applySaveFailed(saving, tok(2), err(422, "LLM_MODEL_UNAVAILABLE")).save.message).toBe(d4.unavailable("Model B"));
    // An empty displayName falls back to （未识别）; a non-empty one (even with `$`) stays verbatim.
    const relabel = (name: string): typeof saving => ({
      ...saving,
      data: saving.data && {
        ...saving.data,
        eligibleModels: saving.data.eligibleModels.map((m) => (m.modelId === "m-b" ? { ...m, displayName: name } : m)),
      },
    });
    expect(applySaveFailed(relabel(""), tok(2), err(422, "LLM_MODEL_NOT_ALLOWED")).save.message).toBe(
      "所选模型 （未识别） 不在当前租户、服务商与区域的已授权列表中；请从列表中改选可用模型后重试。",
    );
    expect(applySaveFailed(relabel(""), tok(2), err(422, "LLM_MODEL_UNAVAILABLE")).save.message).toBe(
      "模型 （未识别） 当前不可用；请从列表中改选可用模型后重试。",
    );
    expect(applySaveFailed(relabel("Model $& B"), tok(2), err(422, "LLM_MODEL_NOT_ALLOWED")).save.message).toBe(
      "所选模型 Model $& B 不在当前租户、服务商与区域的已授权列表中；请从列表中改选可用模型后重试。",
    );
    expect(applySaveFailed(relabel("Model $& B"), tok(2), err(422, "LLM_MODEL_UNAVAILABLE")).save.message).toBe(
      "模型 Model $& B 当前不可用；请从列表中改选可用模型后重试。",
    );
    expect(applySaveFailed(saving, tok(2), err(500, "INTERNAL")).save.message).toBe(copy.saveFailed);
    expect(applySaveFailed(saving, tok(2), new Error("boom")).save.message).toBe(copy.saveFailed);
    expect(applySaveFailed(saving, tok(2), err(409, "LLM_ROUTE_CHANGED")).reloadRequested).toBe(true);
    // Copy-1A: LLM_ROUTE_CHANGED shows D4-A-19 and keeps it across the requested reload;
    // LLM_ROUTE_UNSUPPORTED shows D4-A-18; /ai/settings never maps LLM_CREDENTIAL_UNAVAILABLE.
    const routeChanged = "当前租户的服务商或区域路由已变更；请重新加载最新模型列表并确认选择后重试。";
    const changed = applySaveFailed(saving, tok(2), err(409, "LLM_ROUTE_CHANGED"));
    expect(changed.save).toEqual({ status: "failed", message: routeChanged });
    const reloading = beginLoad(changed, tok(3), "manage");
    expect(reloading).toMatchObject({ phase: "loading", reloadRequested: false, save: { status: "failed", message: routeChanged } });
    expect(deriveSettingsView(applyLoaded(reloading, tok(3), payload())).message).toBe(routeChanged);
    // Round 2: the carried D4-A-19 is dropped wherever no Save button or radio pick exists.
    const alerts = (s: SettingsState) => occurrences(html(s), 'role="alert"');
    const failedLoad = applyLoadFailed(reloading, tok(3));
    expect(deriveSettingsView(failedLoad)).toMatchObject({ kind: "load-failed", message: null });
    expect(alerts(failedLoad)).toBe(1);
    expect(occurrences(html(failedLoad), d4.loadFailed)).toBe(1);
    expect(occurrences(html(failedLoad), routeChanged)).toBe(0);
    const noAccess = applyNoAccess(reloading, tok(3));
    expect(deriveSettingsView(noAccess)).toMatchObject({ kind: "read-only", message: null });
    expect(alerts(noAccess)).toBe(0);
    expect(occurrences(html(noAccess), d4.readOnly)).toBe(1);
    expect(occurrences(html(noAccess), routeChanged)).toBe(0);
    const downgraded = applyLoaded(applyForbidden(reloading, tok(3), "read"), tok(3), payload());
    expect(deriveSettingsView(downgraded)).toMatchObject({ kind: "read-only", message: null });
    expect(alerts(downgraded)).toBe(0);
    expect(occurrences(html(downgraded), d4.readOnly)).toBe(1);
    expect(occurrences(html(downgraded), routeChanged)).toBe(0);
    const emptyList = applyLoaded(reloading, tok(3), payload({ eligibleModels: [] }));
    expect(deriveSettingsView(emptyList)).toMatchObject({ kind: "empty", message: null });
    expect(occurrences(html(emptyList), "当前服务商和区域没有可设为默认的模型。")).toBe(1);
    expect(alerts(emptyList)).toBe(0);
    // Control: editable (manage + non-empty list) keeps D4-A-19 until the user picks a model.
    const editable = applyLoaded(reloading, tok(3), payload());
    expect(deriveSettingsView(editable).message).toBe(routeChanged);
    expect(alerts(editable)).toBe(1);
    expect(occurrences(html(editable), routeChanged)).toBe(1);
    expect(deriveSettingsView(pickModel(editable, "m-b")).message).toBeNull();
    expect(applySaveFailed(saving, tok(2), err(409, "LLM_ROUTE_UNSUPPORTED")).save.message).toBe(
      "当前租户配置的服务商与区域路由不受支持（仅保存 API 凭据无法启用该路由）；请由管理员改用受支持的服务商与区域后重试。",
    );
    expect(applySaveFailed(saving, tok(2), err(503, "LLM_CREDENTIAL_UNAVAILABLE")).save.message).toBe(copy.saveFailed);
    expect(copy.saveFailed).toBe("默认模型保存失败，请重试。");
    // PERMISSION_DENIED while ai:generate is held: stale route dropped, back to loading for /ai/models.
    const readable = applySaveFailed(saving, tok(2), err(403, "PERMISSION_DENIED"), true);
    expect(readable).toMatchObject({ access: "read", phase: "loading", data: null, pending: null });
    expect(radioValues(html(readable))).toEqual([]);
    // TENANT_ACCESS_DENIED, or no ai:generate: everything revoked.
    for (const denied of [
      applySaveFailed(saving, tok(2), err(403, "TENANT_ACCESS_DENIED"), true),
      applySaveFailed(saving, tok(2), err(403, "PERMISSION_DENIED"), false),
    ]) {
      expect(denied).toMatchObject({ access: "none", phase: "ready", data: null, pending: null });
      expect(denied.save).toEqual({ status: "failed", message: d4.readOnly });
    }
    // A failed read-only re-read: 403 revokes, anything else is a load failure that keeps D4-07B.
    expect(applyReadOnlyFailed(readable, tok(2), err(403, "TENANT_ACCESS_DENIED")).access).toBe("none");
    expect(applyReadOnlyFailed(readable, tok(2), new Error("x"))).toMatchObject({ phase: "load-failed", save: { message: d4.readOnly } });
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

  it("a save response for another region is discarded and a reload is requested", () => {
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

  it("a save response for another provider (same region) is discarded and a reload is requested", () => {
    const t = tok(2, { provider: "openai", region: "cn-test" });
    const s = beginSave(pickModel(loaded(), "m-b"), t);
    const moved = applySaved(s, t, payload({ provider: "anthropic", region: "cn-test" }));
    expect(moved.data?.provider).toBe("openai");
    expect(moved.data?.region).toBe("cn-test");
    expect(moved.save.status).toBe("idle");
    expect(moved.reloadRequested).toBe(true);
    expect(deriveSettingsView(moved).kind).not.toBe("saved");
  });
});

describe("F1-S1 save 403 never leaves pre-revocation data visible", () => {
  it("403 TENANT_ACCESS_DENIED: 1 PATCH, 0 model reads, no options, provider/region blank, D4-07B alert", async () => {
    const client: AiSettingsClient = {
      readSettings: vi.fn(async () => payload()),
      readModels: vi.fn(async () => westPayload()),
      saveDefault: vi.fn(async () => {
        throw err(403, "TENANT_ACCESS_DENIED");
      }),
    };
    const h = harness(client, ["tenant:manage", "ai:generate"]);
    await h.load();
    h.pick("m-b");
    await h.save();
    const m = h.markup();
    expect(client.saveDefault).toHaveBeenCalledTimes(1);
    expect(client.readModels).not.toHaveBeenCalled();
    expect(h.view().kind).toBe("save-failed");
    expect(radioValues(m)).toEqual([]);
    expect(cell(m, "api-settings-provider")).toBe("—");
    expect(cell(m, "api-settings-region")).toBe("—");
    expect(m).toContain(`<p role="alert">${renderToStaticMarkup(createElement(Icon, { name: "alert", size: 14 }))}${d4.readOnly}</p>`);
    expect(occurrences(m, d4.readOnly)).toBe(1);
  });

  it("403 PERMISSION_DENIED with ai:generate: 1 PATCH, 1 model read, only the new west/C route shown", async () => {
    const client: AiSettingsClient = {
      readSettings: vi.fn(async () => payload()),
      readModels: vi.fn(async () => westPayload()),
      saveDefault: vi.fn(async () => {
        throw err(403, "PERMISSION_DENIED");
      }),
    };
    const h = harness(client, ["tenant:manage", "ai:generate"]);
    await h.load();
    h.pick("m-b");
    await h.save();
    const m = h.markup();
    expect(client.saveDefault).toHaveBeenCalledTimes(1);
    expect(client.readModels).toHaveBeenCalledTimes(1);
    expect(h.state()).toMatchObject({ access: "read", phase: "ready", pending: null });
    expect(radioValues(m)).toEqual(["C"]);
    expect(m).toMatch(/<input(?=[^>]*value="C")(?=[^>]*checked="")[^>]*>/);
    expect(cell(m, "api-settings-region")).toBe("west");
    expect(m).toMatch(/<fieldset[^>]*disabled/);
    expect(m).toContain(`<p role="alert">${renderToStaticMarkup(createElement(Icon, { name: "alert", size: 14 }))}${d4.readOnly}</p>`);
    expect(m).not.toContain(copy.save);
  });

  it("initial read: 403 TENANT_ACCESS_DENIED skips the model read; a model-read 403 is no access, not a load failure", async () => {
    const tenantDenied: AiSettingsClient = {
      readSettings: vi.fn(async () => {
        throw err(403, "TENANT_ACCESS_DENIED");
      }),
      readModels: vi.fn(async () => payload()),
      saveDefault: vi.fn(),
    };
    const a = harness(tenantDenied, ["tenant:manage", "ai:generate"]);
    await a.load();
    expect(tenantDenied.readModels).not.toHaveBeenCalled();
    expect(a.state()).toMatchObject({ access: "none", phase: "ready", data: null });
    const modelsDenied: AiSettingsClient = {
      readSettings: vi.fn(async () => payload()),
      readModels: vi.fn(async () => {
        throw err(403, "PERMISSION_DENIED");
      }),
      saveDefault: vi.fn(),
    };
    const b = harness(modelsDenied, ["ai:generate"]);
    await b.load();
    expect(b.view().kind).toBe("read-only");
    expect(b.state()).toMatchObject({ access: "none", data: null });
  });
});

describe("F1-S1 malformed responses are load failures", () => {
  const clientFor = (body: string, contentType: string) =>
    createAiSettingsClient("", (async () => new Response(body, { status: 200, headers: { "Content-Type": contentType } })) as unknown as typeof fetch);

  it("HTTP 200 HTML enters load-failed with D4-08 and retry", async () => {
    const client = clientFor("<html>unavailable</html>", "text/html");
    await expect(client.readSettings(session(["tenant:manage"]))).rejects.toMatchObject({ statusCode: 200, code: "INVALID_RESPONSE" });
    const h = harness(client, ["tenant:manage"]);
    await h.load();
    expect(h.view().kind).toBe("load-failed");
    expect(h.markup()).toContain(d4.loadFailed);
    expect(h.markup()).toContain(copy.retry);
  });

  it("JSON without eligibleModels enters load-failed", async () => {
    const { eligibleModels: _dropped, ...rest } = payload();
    void _dropped;
    const h = harness(clientFor(JSON.stringify(rest), "application/json"), ["tenant:manage"]);
    await h.load();
    expect(h.view().kind).toBe("load-failed");
    expect(radioValues(h.markup())).toEqual([]);
  });

  it("valid eligibleModels: [] still renders empty", async () => {
    const body = JSON.stringify(payload({ eligibleModels: [], effectiveDefault: null, defaultUnavailable: true }));
    const h = harness(clientFor(body, "application/json"), ["tenant:manage"]);
    await h.load();
    expect(h.view().kind).toBe("empty");
    expect(h.markup()).toContain(copy.empty);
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
  it("keeps settings layout in the stylesheet and uses the shared dimensions", async () => {
    const name = "node:fs";
    const styles: string = (await import(name)).readFileSync(new URL("../styles.css", import.meta.url), "utf8");
    expect(styles).toMatch(/\.default-model-settings \.status-warning[^{}]*\{[^}]*color: var\(--amber-ink\)/);
    const m = renderToStaticMarkup(createElement(ApiSettingsSection, { session: session(["tenant:manage", "ai:generate"]), defaultOpen: true }));
    expect(m).not.toContain("style=");
    expect(m).toContain('class="card api-settings"');
    expect(m).toContain('class="custom-endpoints__controls"');
    expect(styles).toMatch(/\.api-settings \{[^}]*padding: var\(--space-5\)/);
    expect(styles).toMatch(/\.default-model-settings \{[^}]*gap: var\(--space-3\)/);
    expect(styles).toMatch(/\.custom-endpoints \{[^}]*gap: var\(--space-4\); margin-top: var\(--space-5\)/);
    expect(styles).toMatch(/\.custom-endpoints__card \{[^}]*padding: var\(--space-3\)[^}]*border-radius: var\(--radius-md\)/);
    expect(styles).toMatch(/\.cli-quota dt \{[^}]*font-size: var\(--text-sm\)/);
  });

  it("the collapsed section renders no list and calls nothing", () => {
    const m = renderToStaticMarkup(createElement(ApiSettingsSection, { session: session(["tenant:manage"]), client }));
    expect(m).toContain(copy.heading);
    expect(m).toContain('aria-expanded="false"');
    expect(m).not.toContain("data-state=");
    expect(radioValues(m)).toEqual([]);
    expect(client.readSettings).not.toHaveBeenCalled();
  });
  it("the settings container first paints the loading state", () => {
    const m = renderToStaticMarkup(createElement(DefaultModelSettings, { session: session(["tenant:manage"]), client }));
    expect(m).toContain('data-state="loading"');
  });
  it("mount policy: mounted while open; while collapsed only for a save in flight in this context", async () => {
    const a: SaveToken = { contextKey: KEY, seq: 1 };
    const b: SaveToken = { contextKey: KEY, seq: 1 }; // same context string, a different save
    const other: SaveToken = { contextKey: "t-2|u-1|tenant:manage", seq: 1 };
    expect(settingsBodyMounted(false, null, KEY)).toBe(false);
    expect(settingsBodyMounted(true, null, KEY)).toBe(true);
    expect(settingsBodyMounted(false, a, KEY)).toBe(true);
    expect(settingsBodyMounted(false, other, KEY)).toBe(false);
    expect(trackSaving(null, a, true)).toBe(a);
    expect(trackSaving(a, a, false)).toBeNull();
    expect(trackSaving(b, a, false)).toBe(b); // an older save for the same context never clears a newer one
    expect(trackSaving(other, a, false)).toBe(other);
  });
  it("save tracker reports only its latest save and releases it on unmount", () => {
    const a: SaveToken = { contextKey: KEY, seq: 1 };
    const b: SaveToken = { contextKey: KEY, seq: 2 };
    const reports: string[] = [];
    const tracker = createSaveTracker((t, inFlight) => {
      reports.push(`${t === a ? "a" : "b"}:${inFlight}`);
    });
    tracker.start(a);
    tracker.start(b);
    tracker.settle(a); // superseded: silent
    expect(reports).toEqual(["a:true", "b:true"]);
    tracker.release(); // unmount
    tracker.settle(b); // late settle after release: silent
    tracker.release();
    expect(reports).toEqual(["a:true", "b:true", "b:false"]);
  });
  it("an in-flight save survives collapse and re-expand: 1 GET, 1 PATCH, B checked and saved", async () => {
    let releaseSave: (p: AiSettingsPayload) => void = () => {};
    const delayed: AiSettingsClient = {
      readSettings: vi.fn(async () => payload()),
      readModels: vi.fn(async () => payload()),
      saveDefault: vi.fn(() => new Promise<AiSettingsPayload>((resolve) => (releaseSave = resolve))),
    };
    const h = harness(delayed, ["tenant:manage", "ai:generate"]);
    let current: SaveToken | null = null;
    expect(settingsBodyMounted(false, current, KEY)).toBe(false);
    expect(delayed.readSettings).not.toHaveBeenCalled();
    await h.load(); // expand: mount loads once
    h.pick("m-b");
    const token: SaveToken = { contextKey: KEY, seq: 1 };
    current = trackSaving(current, token, true);
    const saving = h.save().finally(() => {
      current = trackSaving(current, token, false);
    });
    expect(h.view().saving).toBe(true);
    expect(settingsBodyMounted(false, current, KEY)).toBe(true); // collapse: stays mounted
    expect(settingsBodyMounted(true, current, KEY)).toBe(true); // re-expand: same instance
    releaseSave(payload({ effectiveDefault: { modelId: "m-b", displayName: "Model B", source: "tenant" } }));
    await saving;
    expect(h.view()).toMatchObject({ kind: "saved", selected: "m-b" });
    expect(h.markup()).toMatch(/<input(?=[^>]*value="m-b")(?=[^>]*checked="")[^>]*>/);
    expect(delayed.readSettings).toHaveBeenCalledTimes(1);
    expect(delayed.saveDefault).toHaveBeenCalledTimes(1);
    expect(current).toBeNull();
    expect(settingsBodyMounted(false, current, KEY)).toBe(false); // settled: an idle collapse unmounts
  });
});

type SaveToken = Parameters<typeof trackSaving>[1];

/** One mounted container instance; `unmount` mirrors its cleanup effect (bumps seq, releases its save). */
function instance(client: AiSettingsClient, s: CloudSession, report: (t: SaveToken, inFlight: boolean) => void = () => {}) {
  const key = contextKeyOf(s);
  const access = accessFor(s.permissions);
  let state = initialSettingsState(key, access);
  let seq = 0;
  const tracker = createSaveTracker(report);
  const dispatch = (update: (x: SettingsState) => SettingsState) => {
    state = update(state);
  };
  return {
    key,
    view: () => deriveSettingsView(state),
    markup: () => html(state),
    load: () => {
      const t = { contextKey: key, seq: ++seq };
      return runLoad(client, s, t, access, dispatch, () => seq === t.seq);
    },
    pick: (modelId: string) => dispatch((x) => pickModel(x, modelId)),
    save: () => {
      const t = { contextKey: key, seq: ++seq, provider: state.data?.provider, region: state.data?.region };
      tracker.start(t);
      return runSave(client, s, t, state.pending ?? "", dispatch, () => seq === t.seq).finally(() => tracker.settle(t));
    },
    unmount: () => {
      seq += 1;
      tracker.release();
    },
  };
}

describe("F1-S1 context lifecycle", () => {
  const perms = ["tenant:manage", "ai:generate"];
  const model = (prefix: string, id: string) => ({ modelId: id, displayName: `${prefix} ${id}` });
  const east = () =>
    payload({ region: "east", eligibleModels: [model("East", "A"), model("East", "B")], effectiveDefault: { ...model("East", "A"), source: "tenant" } });
  const west = () =>
    payload({ region: "west", eligibleModels: [model("West", "C"), model("West", "B")], effectiveDefault: { ...model("West", "C"), source: "tenant" } });

  it("idle collapse unmounts; reopening after a route change shows only the new route, 0 PATCH before the fresh read", async () => {
    let routeWest = false;
    const client: AiSettingsClient = {
      readSettings: vi.fn(async () => (routeWest ? west() : east())),
      readModels: vi.fn(async () => east()),
      saveDefault: vi.fn(async () => west()),
    };
    const s = session(perms);
    const first = instance(client, s);
    await first.load();
    expect(radioValues(first.markup())).toEqual(["A", "B"]);
    expect(settingsBodyMounted(false, null, first.key)).toBe(false); // idle collapse: unmounted
    first.unmount();
    routeWest = true; // server route changes while collapsed
    const reopened = instance(client, s); // re-expand mounts fresh
    const reading = reopened.load();
    expect(reopened.view()).toMatchObject({ kind: "loading", canSave: false });
    expect(radioValues(reopened.markup())).toEqual([]);
    await reading;
    const m = reopened.markup();
    expect(client.saveDefault).not.toHaveBeenCalled();
    expect(client.readSettings).toHaveBeenCalledTimes(2);
    expect(cell(m, "api-settings-region")).toBe("west");
    expect(radioValues(m)).toEqual(["C", "B"]);
    expect(m).toMatch(/<input(?=[^>]*value="C")(?=[^>]*checked="")[^>]*>/);
  });

  it("a late T1 GET 403 PERMISSION_DENIED after switching to T2 makes 0 T1 fallback reads", async () => {
    let rejectT1: (e: unknown) => void = () => {};
    const fallbacks: string[] = [];
    const client: AiSettingsClient = {
      readSettings: vi.fn((s: CloudSession) =>
        s.tenant.id === "T1" ? new Promise<AiSettingsPayload>((_, reject) => (rejectT1 = reject)) : Promise.resolve(west()),
      ),
      readModels: vi.fn(async (s: CloudSession) => {
        fallbacks.push(s.tenant.id);
        return west();
      }),
      saveDefault: vi.fn(),
    };
    const t1 = instance(client, session(perms, "T1"));
    const lateT1 = t1.load();
    t1.unmount(); // switch to T2
    const t2 = instance(client, session(perms, "T2"));
    await t2.load();
    rejectT1(err(403, "PERMISSION_DENIED"));
    await lateT1;
    expect(fallbacks).toEqual([]);
    expect(radioValues(t2.markup())).toEqual(["C", "B"]);
    expect(cell(t2.markup(), "api-settings-region")).toBe("west");
    // The current instance still falls back exactly once on its own 403.
    const current: AiSettingsClient = { ...client, readSettings: vi.fn(async () => Promise.reject(err(403, "PERMISSION_DENIED"))) };
    await instance(current, session(perms, "T3")).load();
    expect(fallbacks).toEqual(["T3"]);
  });

  it("a late T1 PATCH 403 PERMISSION_DENIED after switching to T2 makes 0 T1 fallback reads", async () => {
    let rejectSave: (e: unknown) => void = () => {};
    const fallbacks: string[] = [];
    const client: AiSettingsClient = {
      readSettings: vi.fn(async (s: CloudSession) => (s.tenant.id === "T1" ? east() : west())),
      readModels: vi.fn(async (s: CloudSession) => {
        fallbacks.push(s.tenant.id);
        return west();
      }),
      saveDefault: vi.fn(() => new Promise<AiSettingsPayload>((_, reject) => (rejectSave = reject))),
    };
    const t1 = instance(client, session(perms, "T1"));
    await t1.load();
    t1.pick("B");
    const lateSave = t1.save();
    t1.unmount(); // switch to T2
    const t2 = instance(client, session(perms, "T2"));
    await t2.load();
    rejectSave(err(403, "PERMISSION_DENIED"));
    await lateSave;
    expect(client.saveDefault).toHaveBeenCalledTimes(1);
    expect(fallbacks).toEqual([]);
    expect(radioValues(t2.markup())).toEqual(["C", "B"]);
    expect(cell(t2.markup(), "api-settings-region")).toBe("west");
  });
});

describe("F1-S1 A-B-A return keeps the current save tracked", () => {
  const perms = ["tenant:manage", "ai:generate"];
  const list = ["A", "B", "C"].map((id) => ({ modelId: id, displayName: `Model ${id}` }));
  for (const transition of ["tenant-return", "permission-return"] as const) {
    for (const oldFirst of [false, true]) {
      it(`${transition}, ${oldFirst ? "older save denied first" : "current save settles first"}: collapsed save C stays mounted and ends saved`, async () => {
        let stored = "A";
        let rejectB: (e: unknown) => void = () => {};
        let resolveC: () => void = () => {};
        const fallbacks: string[] = [];
        const current = () =>
          payload({ eligibleModels: list, effectiveDefault: { modelId: stored, displayName: `Model ${stored}`, source: "tenant" } });
        const client: AiSettingsClient = {
          readSettings: vi.fn(async () => current()),
          readModels: vi.fn(async (s: CloudSession) => {
            if (s.permissions.includes("tenant:manage")) fallbacks.push(s.tenant.id);
            return current();
          }),
          saveDefault: vi.fn((_s: CloudSession, id: string | null) =>
            id === "B"
              ? new Promise<AiSettingsPayload>((_, reject) => (rejectB = reject))
              : new Promise<AiSettingsPayload>((resolve) => {
                  resolveC = () => {
                    stored = id ?? "A";
                    resolve(current());
                  };
                }),
          ),
        };
        let saving: SaveToken | null = null;
        const report = (t: SaveToken, inFlight: boolean) => {
          saving = trackSaving(saving, t, inFlight);
        };
        const manage = session(perms, "T1");
        const first = instance(client, manage, report);
        await first.load();
        first.pick("B");
        const saveB = first.save();
        first.unmount(); // leave T1 (or its manage access) while B is in flight
        const away = instance(client, transition === "tenant-return" ? session(perms, "T2") : session(["ai:generate"], "T1"), report);
        await away.load();
        away.unmount(); // return to T1 with manage access
        const back = instance(client, manage, report);
        await back.load();
        back.pick("C");
        const saveC = back.save();
        const readsBeforeReopen = transition === "tenant-return" ? 3 : 2;
        expect(client.readSettings).toHaveBeenCalledTimes(readsBeforeReopen);
        const settleOld = async () => {
          rejectB(err(403, "PERMISSION_DENIED"));
          await saveB;
        };
        if (oldFirst) await settleOld();
        expect(settingsBodyMounted(false, saving, back.key)).toBe(true); // collapsed: C keeps it mounted
        expect(radioValues(back.markup())).toEqual(["A", "B", "C"]);
        expect(back.view().saving).toBe(true); // reopen: same instance, still saving
        expect(client.readSettings).toHaveBeenCalledTimes(readsBeforeReopen); // 0 extra GET on reopen
        resolveC();
        await saveC;
        if (!oldFirst) await settleOld();
        expect(back.view()).toMatchObject({ kind: "saved", selected: "C" });
        expect(back.markup()).toMatch(/<input(?=[^>]*value="C")(?=[^>]*checked="")[^>]*>/);
        expect(fallbacks).toEqual([]);
        expect(client.saveDefault).toHaveBeenCalledTimes(2);
        expect(client.readSettings).toHaveBeenCalledTimes(readsBeforeReopen);
        expect(saving).toBeNull();
      });
    }
  }
});
