import { Children, createElement, isValidElement, type FunctionComponent, type ReactElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { customSettingsClient, type CloudSession } from "./cloudClient";
import {
  connectionCopy as copy, connectionError, CUSTOM_ENDPOINT_COPY, draftFromConfig, projectMaskedCustomConfig,
  restoreTestDisplay, testDisplay, validateDraft, type MaskedConfig,
} from "./customEndpoint";
import { CustomEndpointSettings, editDraftState, startEditState, type CustomEndpointPanelState } from "../CustomEndpointSettings";

const target = { configRef: "a".repeat(32), revision: 4 };
const raw: MaskedConfig = {
  ...target, name: "Gateway", protocol: "openai-compatible", baseUrl: "https://example.com/gateway",
  hasCredential: true, inactive: false, presetModels: ["alpha"], prices: [], consentCategories: [],
  defaultModelId: null, supportsReasoningEffort: false, reasoningEffort: null, pin: null,
};
const saved = projectMaskedCustomConfig(raw, target);
const success = { testPassed: true, requestedModel: "alpha", returnedModel: "alpha",
  identityStatus: "verified", usageStatus: "absent", spendCalculated: false };
const root = "/api/v1/tenants/workspace/ai/custom-";
const url = root + "configs/" + target.configRef + "/4";
function validated(config = saved, candidate = "") {
  const result = validateDraft({ ...draftFromConfig(config), apiKey: candidate }, { editingId: saved.id, configs: [saved] });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result;
}

function harness(responses: unknown[], manage = false) {
  const controller = new AbortController();
  const calls: { path: string; method?: string; body?: unknown }[] = [];
  const fetcher: typeof fetch = async (path, options) => {
    calls.push({ path: String(path), method: options?.method, body: options?.body && JSON.parse(String(options.body)) });
    if (!responses.length) throw new Error("unexpected HTTP call");
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next instanceof Response ? next : Response.json(next);
  };
  const session = { tenant: { id: "workspace" }, permissions: manage ? ["ai:generate", "tenant:manage"] : ["ai:generate"] } as CloudSession;
  return { client: customSettingsClient(session, controller.signal, fetcher), calls, controller };
}

describe("locked private settings HTTP", () => {
  it("keeps every settings string in the signed copy", async () => {
    const fsModule = "node:fs";
    const { readFileSync } = await import(fsModule);
    const doc = readFileSync(new URL("../../../docs/copy/sweep11-custom-endpoint.md", import.meta.url), "utf8");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(doc.replace(/\r?\n/g, "\r\n")));
    expect(Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("").toUpperCase()).toBe("4222E1CF5EB613C639C0EBDF7888B0E6BEE08BD5396933F1536CC7B12DF4E646");
    const lines = doc.split(/\r?\n/);
    const canonical = (line: number) => lines[line - 1].match(/`([^`]+)` \|$/)?.[1];
    expect(copy.postCommitSync.readback).not.toBe(copy.postCommitSync.pricePatch);
    expect(copy.postCommitSync.readback).toBe(canonical(646));
    expect(copy.postCommitSync.pricePatch).toBe(canonical(647));
    expect(copy.reload).toBe(canonical(648));
    function check(value: unknown) {
      if (typeof value === "string") expect(doc.includes(value), value).toBe(true);
      else Object.values(value as object).forEach(check);
    }
    check([copy, CUSTOM_ENDPOINT_COPY]);
    const ts = await import("typescript");
    const source = readFileSync(new URL("../CustomEndpointSettings.tsx", import.meta.url), "utf8");
    const file = ts.createSourceFile("panel.tsx", source, ts.ScriptTarget.Latest, true);
    const inline: string[] = [];
    function scan(node: import("typescript").Node) {
      if (ts.isJsxText(node) && node.text.trim()) inline.push(node.text);
      if (ts.isJsxExpression(node) && node.expression && ts.isStringLiteralLike(node.expression)
        && node.expression.text.trim()) inline.push(node.expression.text);
      if (ts.isJsxAttribute(node) && ["aria-label", "title", "placeholder", "alt"].includes(node.name.getText(file))
        && node.initializer && ts.isStringLiteral(node.initializer)) inline.push(node.initializer.text);
      ts.forEachChild(node, scan);
    }
    scan(file);
    expect(inline).toEqual([]);
  });

  it.each([true, false])("reads redacted member policy enabled=%s without management or discovery", async enabled => {
    const policy = { enabled, timezone: null, ceilingMicros: null };
    const { client, calls } = harness([policy, { rows: [{ config_ref: saved.id, revision: 4, name: raw.name }] }, raw]);
    const current = await client.policy();
    expect(current).toEqual(policy);
    await expect(client.audit()).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
    await expect(client.updatePolicy(policy)).rejects.toMatchObject({ statusCode: 403 });
    expect(await client.list(current.enabled)).toEqual(enabled ? [saved] : []);
    expect(calls.map(c => c.path)).toEqual(enabled ? [root + "policy", root + "configs", url] : [root + "policy"]);
    expect(calls.every(c => c.method === "GET")).toBe(true);
  });

  it("sends policy and restricted audit on manager paths", async () => {
    const policy = { enabled: true, timezone: "UTC", ceilingMicros: 1000000 };
    const { client, calls } = harness([policy, { rows: [] }], true);
    expect(await client.updatePolicy(policy)).toEqual(policy);
    await client.audit();
    expect(calls).toEqual([{ method: "PUT", path: root + "policy", body: policy }, { method: "GET", path: root + "audit" }]);
  });

  it.each(["site", "products"] as const)("records only %s and uses server categories independently of Test", async category => {
    const { client, calls } = harness([{ consentCategories: ["products", "site"] }]);
    expect(await client.consent(saved, category)).toEqual(["products", "site"]);
    expect(calls).toEqual([{ path: url + "/consent", method: "POST", body: { category } }]);
  });

  it("discards stale reads after a context switch before fetching private details", async () => {
    const { controller, calls, client } = harness([{ rows: [{ config_ref: saved.id, revision: 4 }] }, raw]);
    const read = client.list(true);
    controller.abort();
    await expect(read).rejects.toMatchObject({ name: "AbortError" });
    expect(calls).toHaveLength(1);
  });

  it("creates with configName, reads name and hasCredential, masks and filters server presets", async () => {
    const candidate = crypto.randomUUID();
    const { client, calls } = harness([Response.json(target, { status: 201 }),
      { ...raw, apiKey: candidate, presetModels: ["alpha", "", "alpha", "beta", 1] }]);
    const result = await client.save(validated(saved, candidate));
    expect(calls[0]).toMatchObject({ path: root + "configs", method: "POST", body: { configName: raw.name, apiKey: candidate } });
    expect(result.config).toEqual({ ...saved, presetModels: ["alpha", "beta"] });
    expect(JSON.stringify(result)).not.toContain(candidate);
    expect(result.message).toBe("Saved. Models listed; generation not yet tested.");
  });

  it.each(["protocol", "baseUrl"] as const)("clears the candidate and presets on %s edit and requires re-entry", async field => {
    const state: CustomEndpointPanelState = { optedIn: true, editing: null, configs: [saved], revokedId: null,
      revokingId: null, ceilingDraft: "", ceilingError: null };
    const typed = editDraftState(startEditState(state, saved), { apiKey: crypto.randomUUID() }, false);
    const change = field === "protocol" ? { protocol: "anthropic-messages" as const } : { baseUrl: "https://example.org" };
    const draft = editDraftState(typed, change, false).editing!.draft;
    expect(draft.apiKey).toBe("");
    expect(draft.presetModels).toEqual([]);
    expect(validateDraft(draft, { editingId: saved.id, configs: [saved] })).toMatchObject({ ok: false });
    const { client, calls } = harness([target, { ...raw, ...change, presetModels: ["beta"] }]);
    const result = await client.save(validated({ ...saved, ...change }, crypto.randomUUID()), saved);
    expect(calls[0]).toMatchObject({ method: "PATCH", body: { presetModels: [] } });
    expect(result.config.presetModels).toEqual(["beta"]);
    expect(result.summary).toBe(copy.replaced);
  });

  it.each(["PROVIDER_MODEL_LIST_EMPTY", "PROVIDER_MODEL_LIST_INVALID", "PROVIDER_TIMEOUT"] as const)(
    "discards rotation on %s and keeps the active revision", async code => {
      const before = structuredClone(saved);
      const { client, calls } = harness([Response.json({ error: { code } }, { status: 502 })]);
      await expect(client.save(validated(saved, crypto.randomUUID()), saved).catch(e => { throw connectionError(e); }))
        .rejects.toBe(copy.discovery[code]);
      expect(saved).toEqual(before);
      expect(calls).toHaveLength(1);
    });

  it.each(["readback", "price_patch"] as const)("reports committed rotation and original cause at %s", async stage => {
    const committedTarget = { ...target, revision: 5 };
    const cause = { code: "PROVIDER_TIMEOUT" };
    const { client, calls } = harness([committedTarget, Response.json({ error: cause }, { status: 502 })]);
    const prices = stage === "price_patch" ? [{ model: "alpha", inputUsdPerMillion: 1, outputUsdPerMillion: 2 }] : [];
    const input = validated({ ...saved, prices }, crypto.randomUUID());
    await expect(client.save(input, saved)).rejects.toMatchObject({
      code: "POST_COMMIT_SYNC_FAILED", stage, committedTarget, cause,
    });
    expect(calls[1]).toMatchObject({ path: url.replace("/4", "/5"), method: stage === "price_patch" ? "PATCH" : "GET" });
    expect(connectionError({ code: "POST_COMMIT_SYNC_FAILED", stage }, true))
      .toBe(stage === "price_patch" ? copy.postCommitSync.pricePatch : copy.postCommitSync.readback);
  });

  it("distinguishes a failed create from a failed read after create", async () => {
    const cause = { code: "PROVIDER_TIMEOUT" };
    const failure = () => Response.json({ error: cause }, { status: 502 });
    const input = validated(saved, crypto.randomUUID());
    await expect(harness([failure()]).client.save(input)).rejects.toMatchObject(cause);
    await expect(harness([target, failure()]).client.save(input)).rejects.toMatchObject({
      code: "POST_COMMIT_SYNC_FAILED", stage: "readback", committedTarget: target, cause,
    });
  });

  it("counts each committed price independently for price-only saves", async () => {
    const prices = ["alpha", "beta"].map(model => ({ model, inputUsdPerMillion: 1, outputUsdPerMillion: 2 }));
    const input = validated({ ...saved, prices });
    const cause = { code: "PROVIDER_TIMEOUT" };
    const failure = () => Response.json({ error: cause }, { status: 502 });
    await expect(harness([failure()]).client.save(input, saved)).rejects.toMatchObject(cause);
    await expect(harness([{}, failure()]).client.save(input, saved)).rejects.toMatchObject({
      code: "POST_COMMIT_SYNC_FAILED", stage: "price_patch", committedTarget: target, cause,
    });
    await expect(harness([{}, {}, failure()]).client.save(input, saved)).rejects.toMatchObject({
      code: "POST_COMMIT_SYNC_FAILED", stage: "readback", committedTarget: target, cause,
    });
  });

  it("preserves AbortError and context cancellation after a write", async () => {
    const abort = new DOMException("Cancelled", "AbortError");
    const input = validated(saved, crypto.randomUUID());
    await expect(harness([target, abort]).client.save(input, saved)).rejects.toBe(abort);
    const { client, controller, calls } = harness([target]);
    const saving = client.save(input, saved);
    const reason = new Error("Context changed");
    controller.abort(reason);
    await expect(saving).rejects.toBe(reason);
    expect(calls).toHaveLength(1);
  });

  it("rejects malformed or unusable discovery readback", () => {
    for (const presetModels of [null, ["", "a?"]]) {
      expect(() => projectMaskedCustomConfig({ ...raw, presetModels } as MaskedConfig, target, true)).toThrow();
    }
  });

  it("keeps price and preset changes separate from reconnect and deletion", async () => {
    const price = { model: "alpha", inputUsdPerMillion: 0, outputUsdPerMillion: 2 };
    const { client, calls } = harness([{}, { ...raw, prices: [price] }, target, raw, target, raw, {}]);
    await client.save(validated({ ...saved, prices: [price] }), saved);
    await client.save(validated({ ...saved, presetModels: ["gamma"] }), saved);
    await client.save(validated(), saved, true);
    await client.revoke(saved);
    expect(calls.map(c => c.method)).toEqual(["PATCH", "GET", "PATCH", "GET", "PATCH", "GET", "DELETE"]);
    expect(calls[0].body).toEqual({ price });
    expect(calls[2].body).not.toHaveProperty("apiKey");
    expect(calls[2].body).not.toHaveProperty("reconnect");
    expect(calls[4].body).toMatchObject({ reconnect: true });
  });

  it("held save stays inactive, with no Test even on explicit confirmation", async () => {
    const baseUrl = "https://dashscope-intl.aliyuncs.com";
    const { client, calls } = harness([target, { ...raw, baseUrl, inactive: true, presetModels: [] }]);
    const result = await client.save(validated({ ...saved, baseUrl }, crypto.randomUUID()));
    expect(result.message).toBe(copy.held);
    expect(await client.test(result.config, "alpha", true)).toBeNull();
    expect(calls.map(c => c.method)).toEqual(["POST", "GET"]);
  });
});

describe("confirmed Test", () => {
  it("sends zero Tests before confirmation or without a model, then exactly one", async () => {
    const { client, calls } = harness([success]);
    await client.test(saved, "alpha", false);
    await client.test(saved, "", true);
    expect(calls).toHaveLength(0);
    expect(await client.test(saved, "alpha", true)).toMatchObject({ warning: false });
    expect(calls).toEqual([{ method: "POST", path: url + "/test", body: { model: "alpha", confirmed: true } }]);
  });

  it("requires strict pass and validates matching, mismatched, missing and blank identity", () => {
    expect(testDisplay(success).warning).toBe(false);
    expect(testDisplay({ ...success, returnedModel: "beta", identityStatus: "unverified_model_identity" }).message)
      .toContain("unverified model identity");
    for (const returnedModel of [undefined, " ", "beta"]) {
      expect(testDisplay({ ...success, returnedModel }).message).toBe(copy.checks.PROVIDER_IDENTITY_INVALID);
    }
    expect(testDisplay({ ...success, testPassed: "true" }).message).toBe(copy.ok_field_mismatch);
  });

  it.each([
    [502, "TEST_RESPONSE_INVALID", "json_parse", copy.json_parse],
    [502, "TEST_RESPONSE_INVALID", "ok_field_mismatch", copy.ok_field_mismatch],
    [502, "PROVIDER_IDENTITY_INVALID", undefined, copy.checks.PROVIDER_IDENTITY_INVALID],
    [429, "TEST_RATE_LIMITED", undefined, copy.limit],
    [504, "PROVIDER_TIMEOUT", undefined, copy.checks.PROVIDER_TIMEOUT],
  ] as const)("maps %s %s %s without retries", async (status, code, failedCheck, expected) => {
    const { client, calls } = harness([Response.json({ error: { code, failedCheck } }, { status })]);
    const display = await client.test(saved, "alpha", true).catch(e => connectionError(e, true));
    expect(display).toBe(expected);
    expect(calls).toHaveLength(1);
  });

  it("uses server TTL before the ISO fallback and caps either deadline", async () => {
    vi.useFakeTimers();
    const now = Date.now();
    const expiresAt = new Date(now + 3000).toISOString();
    const replies = [
      { expiresInMs: 100, expiresAt }, { expiresAt }, { expiresAt, expiresInMs: null },
      { expiresInMs: 90_000_000 }, { expiresAt: new Date(now + 90_000_000).toISOString() },
      { expiresInMs: 200, expiresAt: "invalid" },
    ];
    const { client } = harness(replies.map(fields => ({ lastResult: success, ...fields })));
    expect(await client.last(saved)).toMatchObject({ expiresAt, expires: now + 100 });
    for (const ms of [3000, 3000, 86_400_000, 86_400_000, 200]) {
      expect((await client.last(saved))?.expires).toBe(now + ms);
    }
  });

  it("fails closed on missing, expired or malformed expiry without rescuing invalid TTL", async () => {
    vi.useFakeTimers();
    const now = Date.now();
    const future = new Date(now + 3000).toISOString();
    expect(await harness([null]).client.last(saved)).toBeNull();
    const invalid = [
      {}, { expiresInMs: null, expiresAt: null }, { expiresAt: now + 3000 },
      { expiresAt: new Date(now).toISOString() }, { expiresAt: new Date(now - 1).toISOString() },
      { expiresAt: "12/31/2099" }, { expiresAt: "2099-02-30T10:00:00Z" }, { expiresAt: "invalid" },
      ...[0, -1, "10", false].map(expiresInMs => ({ expiresInMs, expiresAt: future })),
    ];
    const { client } = harness(invalid.map(fields => ({ lastResult: success, ...fields })));
    for (let i = 0; i < invalid.length; i++) expect(await client.last(saved)).toBeNull();
    for (const expiresInMs of [NaN, Infinity, -Infinity]) {
      expect(restoreTestDisplay({ lastResult: success, expiresInMs, expiresAt: future })).toBeNull();
    }
  });

  it("uses revision-scoped passive status and server expiry, never another Test", async () => {
    const { client, calls } = harness([{ lastResult: success, expiresInMs: 500 }, { lastResult: success, expiresInMs: 400 }, { lastResult: null }]);
    const clock = vi.spyOn(Date, "now").mockReturnValue(100);
    try {
      expect((await client.last(saved))?.expires).toBe(600);
      expect((await client.last({ ...saved, presetModels: [] }))?.warning).toBe(false);
      expect(await client.last({ ...saved, revision: 5 })).toBeNull();
      expect(calls[2].path).toContain("/5/test");
      expect(calls.every(c => c.method === "GET")).toBe(true);
    } finally { clock.mockRestore(); }
  });
});

describe("policy and passive result boundaries", () => {
  it.each(["reviewer", "viewer"])("denies %s with 403 before any HTTP", async role => {
    const fetcher = vi.fn();
    const session = { tenant: { id: "workspace" }, role, permissions: ["store:read"] } as CloudSession;
    const client = customSettingsClient(session, new AbortController().signal, fetcher);
    const denied = { statusCode: 403, code: "PERMISSION_DENIED" };
    await expect(client.policy()).rejects.toMatchObject(denied);
    await expect(client.audit()).rejects.toMatchObject(denied);
    await expect(client.last(saved)).rejects.toMatchObject(denied);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("propagates an HTTP 403 when the server no longer grants access", async () => {
    const denied = () => Response.json({ error: { code: "PERMISSION_DENIED" } }, { status: 403 });
    const { client, calls } = harness([denied(), denied()], true);
    for (const read of [client.policy, client.audit]) {
      await expect(read()).rejects.toMatchObject({ code: "PERMISSION_DENIED", statusCode: 403 });
    }
    expect(calls.map(c => c.path)).toEqual([root + "policy", root + "audit"]);
  });

  it("reads missing policy defaults and audit for manage alone", async () => {
    const policy = { enabled: false, ceilingMicros: null, timezone: null };
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json(policy)).mockResolvedValueOnce(Response.json({ rows: [] }));
    const session = { tenant: { id: "workspace" }, permissions: ["tenant:manage"] } as CloudSession;
    const client = customSettingsClient(session, new AbortController().signal, fetcher);
    expect(await client.policy()).toEqual(policy);
    expect(await client.audit()).toEqual([]);
    expect(await client.list(true)).toEqual([]);
    await expect(client.last(saved)).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
    expect(fetcher.mock.calls.map(([path, init]) => [path, init.method])).toEqual([[root + "policy", "GET"], [root + "audit", "GET"]]);
  });

  it("restores failures with requested, default or unavailable model without overriding a successful explicit choice", async () => {
    const lastResult = { testPassed: false, code: "PROVIDER_MODEL_NOT_FOUND" };
    const { client } = harness([{ lastResult }, { lastResult }, { lastResult: { ...lastResult, requestedModel: "alpha" } }, { lastResult: success }]
      .map(result => ({ ...result, expiresInMs: 1000 })));
    const withDefault = { ...saved, defaultModelId: "beta" };
    expect(testDisplay(lastResult, undefined, "invalid\nmodel").message).toContain('"unavailable"');
    expect((await client.last(saved))?.message).toContain('"unavailable"');
    expect((await client.last(withDefault))?.message).toContain('"beta"');
    expect((await client.last(withDefault))?.message).toContain('"alpha"');
    expect((await client.last(withDefault))?.warning).toBe(false);
  });
});

// The unit suite has no DOM. Drive the panel's React elements and their actual
// handlers, keeping hook slots per keyed component across renders.
const hooks = vi.hoisted(() => {
  type Slot = { value?: unknown; deps?: unknown[]; cleanup?: () => void };
  const frames = new Map<string, Slot[]>();
  let index = 0;
  let frame: Slot[];
  const effects: (() => void)[] = [];
  const slot = () => frame[index++] ??= {};
  function drop(id: string) {
    frames.get(id)?.forEach(s => s.cleanup?.());
    frames.delete(id);
  }
  return {
    enter(id: string) {
      frame = frames.get(id) ?? [];
      frames.set(id, frame);
      index = 0;
    },
    commit(seen: Set<string>) {
      for (const id of frames.keys()) if (!seen.has(id)) drop(id);
      effects.splice(0).forEach(run => run());
    },
    useId: () => "panel",
    useRef(initial: unknown) {
      return slot().value ??= { current: initial };
    },
    useState(initial: unknown) {
      const s = slot();
      if (!("value" in s)) s.value = typeof initial === "function" ? initial() : initial;
      return [s.value, (next: unknown) => { s.value = typeof next === "function" ? next(s.value) : next; }];
    },
    useEffect(effect: () => (() => void) | undefined, deps?: unknown[]) {
      const s = slot();
      if (deps && s.deps && deps.every((v, i) => Object.is(v, s.deps?.[i]))) return;
      s.deps = deps;
      effects.push(() => { s.cleanup?.(); s.cleanup = effect(); });
    },
  };
});
vi.mock("react", async original => ({ ...await original<typeof import("react")>(), ...hooks }));

const writes = vi.fn();
afterEach(() => {
  hooks.commit(new Set());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  expect(writes).not.toHaveBeenCalled();
  writes.mockClear();
});

async function mount(config = raw, lastResult: unknown = null, permissions = ["ai:generate"], ttl = 86_400_000) {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  const expiresAt = new Date(Date.now() + ttl).toISOString();
  const focus = vi.fn();
  vi.stubGlobal("addEventListener", (event: string, handler: () => void) => {
    if (event === "focus") focus.mockImplementation(handler);
  });
  vi.stubGlobal("removeEventListener", vi.fn());
  for (const name of ["localStorage", "sessionStorage"]) {
    vi.stubGlobal(name, { setItem: writes, removeItem: writes, clear: writes });
  }
  const session = { tenant: { id: "workspace" }, user: { id: "member" }, permissions } as CloudSession;
  const requests: { method: string; path: string; body: unknown }[] = [];
  const replies: unknown[] = [
    { enabled: true, ceilingMicros: null, timezone: null },
    ...(permissions.includes("ai:generate") ? [{ rows: [{ config_ref: saved.id, revision: 4 }] }, config, { lastResult, expiresInMs: ttl, expiresAt }] : [{ rows: [] }]),
  ];
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    requests.push({ path, method: init.method!, body: init.body && JSON.parse(String(init.body)) });
    const reply = replies.shift();
    return reply instanceof Response ? reply : Response.json(reply);
  });

  type Element = ReactElement<{
    children?: ReactNode; disabled?: boolean; checked?: boolean; value?: string; role?: string;
    type?: string; list?: string; className?: string; "aria-label"?: string;
    onClick?: () => void; onChange?: (event: { target: { value: string; checked: boolean } }) => void;
    onSubmit?: (event: { preventDefault: () => void }) => void;
  }>;
  const nodes: Element[] = [];
  function render() {
    nodes.length = 0;
    const seen = new Set<string>();
    function visit(child: ReactNode, path: string) {
      if (Array.isArray(child)) return child.forEach(item => visit(item, path));
      if (!isValidElement(child)) return;
      if (typeof child.type === "function") {
        const id = path + "/" + child.type.name + (child.key ?? "");
        seen.add(id);
        hooks.enter(id);
        visit((child.type as FunctionComponent)(child.props), id);
      } else {
        nodes.push(child as Element);
        visit(child.props.children, path);
      }
    }
    visit(createElement(CustomEndpointSettings, { session: { ...session }, allowLoopback: true }), "");
    hooks.commit(seen);
  }
  async function flush() {
    render();
    await vi.advanceTimersByTimeAsync(0);
    render();
  }
  function text(node: ReactNode): string {
    if (Array.isArray(node)) return node.map(text).join("");
    return isValidElement(node) ? text(node.props.children) : typeof node === "string" ? node : "";
  }
  const find = (tag: string, label: string) => nodes.find(n => n.type === tag && text(n).trim() === label);
  const button = (label: string) => find("button", label)!.props;
  function click(label: string) {
    expect(button(label).disabled).toBeFalsy();
    button(label).onClick!();
    render();
  }
  function box(label: string) {
    const children = Children.toArray(find("label", label)!.props.children);
    return (children.find(c => isValidElement(c) && c.type === "input") as Element).props;
  }
  function change(node: Element, value: string) {
    node.props.onChange!({ target: { value, checked: false } });
    render();
  }
  function check(label: string) {
    expect(box(label).disabled).toBeFalsy();
    box(label).onChange!({ target: { value: "", checked: true } });
    render();
  }
  function submit() {
    nodes.find(n => n.props.className === "custom-endpoints__form")!.props.onSubmit!({ preventDefault: vi.fn() });
    render();
  }
  async function save() {
    submit();
    await flush();
  }
  await flush();
  await flush();
  return { focus, expiresAt, submit, requests, replies, nodes, text, find, button, click, check, box, change, save, flush,
    posts: () => requests.filter(r => r.method === "POST") };
}

describe("settings component with HTTP", () => {
  it("loads manager-only policy and audit without private configs", async () => {
    const ui = await mount(raw, null, ["tenant:manage"]);
    expect(ui.requests.map(r => r.path)).toEqual([root + "policy", root + "audit"]);
    expect(ui.find("h4", CUSTOM_ENDPOINT_COPY.audit.heading)).toBeDefined();
    expect(ui.find("button", CUSTOM_ENDPOINT_COPY.actions.addConfig)).toBeUndefined();
    expect(ui.nodes.find(n => n.type === "fieldset")?.props.disabled).toBe(false);
  });

  it("blocks malformed destinations without rendering a Test or consent", async () => {
    const ui = await mount({ ...raw, baseUrl: "garbage" });
    expect(ui.find("p", CUSTOM_ENDPOINT_COPY.errors.baseUrl)?.props.role).toBe("alert");
    expect(ui.find("button", copy.test)).toBeUndefined();
    expect(ui.requests).toHaveLength(3);
  });

  it.each(["site", "products"] as const)("requires fresh explicit approval for %s and reflects server categories", async category => {
    const ui = await mount();
    const label = "I confirm that approved product and site hero copy fields may be sent to https://example.com.";
    ui.check(copy[category]);
    expect(ui.box(label).checked).toBe(false);
    expect(ui.button(copy.confirm).disabled).toBe(true);
    ui.button(copy.confirm).onClick!();
    ui.check(label);
    ui.click(CUSTOM_ENDPOINT_COPY.actions.cancel);
    ui.check(copy[category]);
    expect(ui.box(label).checked).toBe(false);
    ui.check(label);
    ui.check(copy[category === "site" ? "products" : "site"]);
    expect(ui.button(copy.confirm).disabled).toBe(true);
    ui.check(copy[category]);
    ui.check(label);
    expect(ui.posts()).toEqual([]);
    ui.replies.push({ consentCategories: ["products", "site"] });
    ui.click(copy.confirm);
    expect(ui.box(label).checked).toBe(false);
    await ui.flush();
    expect(ui.posts()).toEqual([{ path: url + "/consent", method: "POST", body: { category } }]);
    expect(ui.box(copy.site)).toMatchObject({ disabled: true, checked: true });
    expect(ui.box(copy.products)).toMatchObject({ disabled: true, checked: true });
    expect(ui.requests).toHaveLength(5);
  });

  it.each([true, false])("Q17(a-c) prompts and sends exactly once after confirmation, keyless=%s", async keyless => {
    const origin = keyless ? "http://localhost:8080" : "https://example.com";
    const ui = await mount({ ...raw, hasCredential: !keyless, baseUrl: origin + "/gateway" });
    ui.click(copy.test);
    expect(ui.find("p", copy.prompt)).toBeDefined();
    expect(ui.button(copy.send).disabled).toBe(true);
    expect(ui.find("p", "Sends one short made-up message to " + origin +
      " using your key. None of your store data is sent. The provider may charge for about 200 tokens.")).toBeDefined();
    expect(!!ui.find("p", "Keyless local loopback mode is enabled for this configuration: no API key header will be sent with this test.")).toBe(keyless);
    ui.change(ui.nodes.find(n => n.props.list)!, "alpha");
    expect(ui.posts()).toEqual([]);
    ui.click(CUSTOM_ENDPOINT_COPY.actions.cancel);
    ui.click(copy.test);
    ui.change(ui.nodes.find(n => n.props.list)!, "alpha");
    expect(ui.posts()).toEqual([]);
    ui.replies.push(success);
    ui.click(copy.send);
    await ui.flush();
    expect(ui.posts()).toEqual([{ path: url + "/test", method: "POST", body: { confirmed: true, model: "alpha" } }]);
    expect(ui.find("p", copy.lifetime)).toBeDefined();
  });

  it.each(["INVALID_AI_CONTEXT", "VALIDATION_FAILED", "TEST_RATE_LIMITED", "CONFIG_UNAVAILABLE", "PERMISSION_DENIED"])(
    "alerts on %s without replacing the prior result", async code => {
      const ui = await mount({ ...raw, defaultModelId: "alpha" }, success);
      ui.click(copy.test);
      ui.replies.push(Response.json({ error: { code } }, { status: 400 }));
      ui.click(copy.send);
      await ui.flush();
      expect(ui.text(ui.nodes.find(n => n.props.role === "alert"))).toContain(connectionError({ code }, true));
      expect(ui.text(ui.nodes)).toContain(testDisplay(success).message);
      expect(ui.posts()).toHaveLength(1);
    });

  it("Q07(c) and Q08(d) disclose setup only and retain active state after failed rotation without browser storage", async () => {
    const ui = await mount(raw, success);
    const disclosure = CUSTOM_ENDPOINT_COPY.form.connectionDisclosure;
    expect(ui.find("p", disclosure)).toBeUndefined();
    ui.click(CUSTOM_ENDPOINT_COPY.actions.addConfig);
    expect(ui.find("p", disclosure)).toBeDefined();
    ui.click(CUSTOM_ENDPOINT_COPY.actions.cancel);
    ui.click(CUSTOM_ENDPOINT_COPY.actions.editConfig);
    expect(ui.find("p", disclosure)).toBeUndefined();
    const password = () => ui.nodes.find(n => n.props.type === "password")!;
    const candidate = crypto.randomUUID();
    ui.change(password(), candidate);
    expect(ui.find("p", disclosure)).toBeDefined();
    ui.replies.push(Response.json({ error: { code: "PROVIDER_TIMEOUT", message: candidate } }, { status: 502 }));
    await ui.save();
    expect(password().props.value).toBe("");
    expect(ui.text(ui.nodes)).not.toContain(candidate);
    expect(ui.text(ui.nodes)).toContain(copy.discovery.PROVIDER_TIMEOUT);
    expect(ui.text(ui.nodes)).toContain(testDisplay(success).message);
    expect(ui.find("h4", raw.name)).toBeDefined();
    expect(ui.find("p", CUSTOM_ENDPOINT_COPY.ownership.credentialConfigured)).toBeDefined();
    expect(ui.requests.map(r => r.method)).toEqual(["GET", "GET", "GET", "GET", "PATCH"]);
    expect(writes).not.toHaveBeenCalled();
  });

  it.each(["readback", "price_patch"] as const)("Q08(d) discards stale rotation state after %s and reloads passively", async stage => {
    const ui = await mount(raw, success);
    const { actions, form } = CUSTOM_ENDPOINT_COPY;
    ui.click(actions.editConfig);
    const password = () => ui.nodes.find(n => n.props.type === "password");
    const candidate = crypto.randomUUID();
    ui.change(password()!, candidate);
    if (stage === "price_patch") {
      ui.click(actions.addPriceRow);
      const { model, input, output } = form.priceColumns;
      for (const [label, value] of Object.entries({ [model]: "alpha", [input]: "1", [output]: "2" })) {
        ui.change(ui.nodes.find(n => n.props["aria-label"] === label)!, value);
      }
    }

    ui.replies.push({ ...target, revision: 5 },
      Response.json({ error: { code: "PROVIDER_TIMEOUT", message: candidate } }, { status: 502 }));
    ui.submit();
    expect(password()?.props.value).toBe("");
    await ui.flush();
    const alert = ui.text(ui.nodes.find(n => n.props.role === "alert"));
    const banner = stage === "price_patch" ? copy.postCommitSync.pricePatch : copy.postCommitSync.readback;
    expect(alert).toBe(`${banner} ${copy.reload}`);
    expect(ui.find("button", copy.reload)?.props.type).toBe("button");
    expect(alert).not.toMatch(/Save blocked|kept unchanged|no candidate credential was stored/i);
    expect(ui.text(ui.nodes)).not.toContain(candidate);
    expect(password()).toBeUndefined();
    expect(ui.find("h4", raw.name)).toBeUndefined();
    expect(ui.find("button", actions.editConfig)).toBeUndefined();
    expect(ui.requests.slice(4).map(r => r.method)).toEqual(["PATCH", stage === "price_patch" ? "PATCH" : "GET"]);

    ui.replies.push({ enabled: true, timezone: null, ceilingMicros: null },
      { rows: [{ config_ref: saved.id, revision: 5 }] }, { ...raw, revision: 5, name: "Updated gateway" },
      { lastResult: null, expiresAt: null, expiresInMs: null });
    ui.click(copy.reload);
    await ui.flush();
    await ui.flush();
    expect(ui.find("h4", "Updated gateway")).toBeDefined();
    expect(ui.find("button", copy.reload)).toBeUndefined();
    const updated = url.replace("/4", "/5");
    expect(ui.requests.slice(6).map(r => r.path)).toEqual([root + "policy", root + "configs", updated, updated + "/test"]);
    expect(ui.requests.slice(6).every(r => r.method === "GET" && !r.body)).toBe(true);
  });

  it("Q17(d)(ii) keeps the earlier deadline on focus for the same expiry even if copy changes", async () => {
    const ui = await mount(raw, success, undefined, 1000);
    const lastResult = { testPassed: false, code: "PROVIDER_TIMEOUT" };
    ui.replies.push({ lastResult, expiresAt: ui.expiresAt, expiresInMs: 2000 });
    ui.focus();
    await ui.flush();
    expect(ui.text(ui.nodes)).toContain(testDisplay(lastResult).message);
    await vi.advanceTimersByTimeAsync(1000);
    await ui.flush();
    expect(ui.find("div", copy.expired)).toBeDefined();
    expect(ui.posts()).toHaveLength(0);
  });

  it("shortens a matching deadline when the server reports less time", async () => {
    const ui = await mount(raw, success, undefined, 2000);
    ui.replies.push({ lastResult: success, expiresAt: ui.expiresAt, expiresInMs: 500 });
    ui.focus();
    await ui.flush();
    await vi.advanceTimersByTimeAsync(500);
    await ui.flush();
    expect(ui.find("div", copy.expired)).toBeDefined();
  });

  it("rejects an elapsed matching deadline on focus before the timer fires", async () => {
    const ui = await mount(raw, success, undefined, 1000);
    vi.setSystemTime(Date.now() + 1000);
    ui.replies.push({ lastResult: success, expiresAt: ui.expiresAt, expiresInMs: 2000 });
    ui.focus();
    await ui.flush();
    expect(ui.find("div", copy.expired)).toBeDefined();
  });

  it("accepts a new expiry with identical result text on focus", async () => {
    const ui = await mount(raw, success, undefined, 1000);
    ui.replies.push({ lastResult: success, expiresAt: new Date(Date.now() + 2000).toISOString(), expiresInMs: 2000 });
    ui.focus();
    await ui.flush();
    await vi.advanceTimersByTimeAsync(1000);
    await ui.flush();
    expect(ui.find("p", copy.lifetime)).toBeDefined();
  });

  it("Q17(d)(ii) remounts at hour 23 and clears at hour 24 across preset and price saves", async () => {
    const ui = await mount(raw, success, undefined, 3600000);
    const { actions, form } = CUSTOM_ENDPOINT_COPY;
    await vi.advanceTimersByTimeAsync(1000);
    ui.click(actions.editConfig);
    ui.change(ui.nodes.find(n => n.props["aria-label"] === form.presetLabel)!, "beta");
    const edited = { ...raw, presetModels: ["beta"] };
    ui.replies.push(target, edited);
    await ui.save();
    expect(ui.text(ui.nodes)).toContain(testDisplay(success).message);
    ui.click(actions.editConfig);
    ui.click(actions.addPriceRow);
    const price = { model: "alpha", inputUsdPerMillion: 1, outputUsdPerMillion: 2 };
    for (const [label, value] of Object.entries({ [form.priceColumns.model]: "alpha", [form.priceColumns.input]: "1", [form.priceColumns.output]: "2" })) {
      ui.change(ui.nodes.find(n => n.props["aria-label"] === label)!, value);
    }
    ui.replies.push({}, { ...edited, prices: [price] });
    await ui.save();
    expect(ui.requests.slice(4).map(r => r.method)).toEqual(["PATCH", "GET", "PATCH", "GET"]);
    await vi.advanceTimersByTimeAsync(3600000 - 1000 - 1);
    await ui.flush();
    expect(ui.text(ui.nodes)).toContain(testDisplay(success).message);
    await vi.advanceTimersByTimeAsync(1);
    await ui.flush();
    expect(ui.focus).not.toHaveBeenCalled();
    expect(ui.posts()).toHaveLength(0);
    expect(ui.find("div", copy.expired)).toBeDefined();
    expect(ui.find("p", copy.lifetime)).toBeUndefined();
  });

  it("Q17(d)(ii) drops the result on a retiring name change", async () => {
    const ui = await mount(raw, success);
    expect(ui.find("p", copy.lifetime)).toBeDefined();
    ui.click(CUSTOM_ENDPOINT_COPY.actions.editConfig);
    ui.change(ui.nodes.find(n => n.type === "input" && n.props.value === raw.name)!, "Renamed");
    ui.replies.push({ ...target, revision: 5 }, { ...raw, revision: 5, name: "Renamed" }, Response.json({}, { status: 503 }));
    await ui.save();
    expect(ui.find("p", copy.lifetime)).toBeUndefined();
    await ui.flush();
    expect(ui.requests[ui.requests.length - 1]?.path).toBe(url.replace("/4", "/5") + "/test");
    expect(ui.find("p", copy.lifetime)).toBeUndefined();
    expect(ui.find("div", copy.expired)).toBeDefined();
  });
});
