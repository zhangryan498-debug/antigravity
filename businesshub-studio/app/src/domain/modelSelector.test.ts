import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  contextKey,
  DEFAULT_VALUE,
  deriveSelectorView,
  enterContext,
  generationAccepted,
  initialSelectorState,
  loadFailed,
  loadSucceeded,
  lockBatch,
  openForm,
  reloadCurrent,
  resetToTenantDefault,
  selectModel,
  type GenerationModelField,
  type LoadToken,
  type ModelContext,
  type ModelSelectorServerState,
  type SelectorState,
  type SelectorStep,
} from "./modelSelector";

const ctxA: ModelContext = { userId: "user-1", tenantId: "tenant-1", provider: "provider-x", region: "region-1" };
const ctxB: ModelContext = { ...ctxA, tenantId: "tenant-2" };
const keyA = contextKey(ctxA);
const opt = (id: string) => ({ id, label: `Label ${id}` });

const server = (over: Partial<ModelSelectorServerState> = {}): ModelSelectorServerState => ({
  eligible: [opt("m-1"), opt("m-2")],
  effectiveDefault: { ...opt("m-1"), source: "tenant" },
  rememberedModel: null,
  rememberedUnavailable: null,
  ...over,
});

function tokenOf(step: SelectorStep): LoadToken {
  const effect = step.effects[0];
  if (!effect) throw new Error("expected a load effect");
  return effect.token;
}

function loaded(state: SelectorState, ctx: ModelContext, data: ModelSelectorServerState): SelectorState {
  const step = enterContext(state, ctx);
  return loadSucceeded(step.state, tokenOf(step), data);
}

function requestOf(state: SelectorState): GenerationModelField {
  const request = deriveSelectorView(state).request;
  if (request === null) throw new Error("expected a submittable request");
  return request;
}

const view = deriveSelectorView;
const init = () => initialSelectorState();

let fetchSpy: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchSpy = vi.fn(() => Promise.reject(new Error("network is disabled in unit tests")));
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

describe("A1r2 F2-S1 model selector state", () => {
  it("1 first use opens on Use tenant default, names the effective model, opening makes zero writes", () => {
    const step = enterContext(init(), ctxA);
    expect(step.effects).toEqual([{ type: "load", token: tokenOf(step), context: ctxA }]);
    let s = loadSucceeded(step.state, tokenOf(step), server());
    const beforeOpen = s;
    s = openForm(openForm(s));
    expect(s.entries[keyA]).toEqual(beforeOpen.entries[keyA]);
    const v = view(s);
    expect(v.selectedValue).toBe(DEFAULT_VALUE);
    expect(v.effectiveDefault).toEqual({ id: "m-1", label: "Label m-1" });
    expect(v.options[0]).toEqual({ value: DEFAULT_VALUE, modelId: null, label: "Label m-1" });
    expect(v.request).toEqual({});
    expect(v.clearsRememberedNotice).toBe(false);
  });

  it("1 names the server-configured model when the tenant has no default", () => {
    const s = loaded(init(), ctxA, server({ effectiveDefault: { ...opt("m-2"), source: "server" } }));
    expect(view(s).effectiveDefault).toEqual({ id: "m-2", label: "Label m-2" });
    expect(view(s).canSubmit).toBe(true);
  });

  it("2 select or reset without generating, then reopen, keeps the committed choice", () => {
    let s = loaded(init(), ctxA, server({ rememberedModel: "m-2" }));
    expect(view(s).selectedValue).toBe("m-2");
    s = selectModel(openForm(s), "m-1");
    expect(view(s).selectedValue).toBe("m-1");
    s = openForm(s);
    expect(view(s).selectedValue).toBe("m-2");
    s = resetToTenantDefault(s);
    expect(view(s).selectedValue).toBe(DEFAULT_VALUE);
    s = openForm(s);
    expect(view(s).selectedValue).toBe("m-2");
  });

  it("3 accepted explicit ID equal to the default emits model; accepted default omits it", () => {
    let s = selectModel(loaded(init(), ctxA, server()), "m-1");
    const explicit = requestOf(s);
    expect(explicit).toEqual({ model: "m-1" });
    s = openForm(generationAccepted(s, keyA, explicit).state);
    expect(view(s).selectedValue).toBe("m-1");
    expect(requestOf(s)).toEqual({ model: "m-1" });

    s = resetToTenantDefault(s);
    const omitted = requestOf(s);
    expect(omitted).toEqual({});
    expect("model" in omitted).toBe(false);
    expect(view(s).clearsRememberedNotice).toBe(true);
    s = openForm(generationAccepted(s, keyA, omitted).state);
    expect(view(s).selectedValue).toBe(DEFAULT_VALUE);
    expect(view(s).clearsRememberedNotice).toBe(false);
  });

  it("4 rememberedUnavailable is named, non-selectable and blocks submit until a choice or reset", () => {
    const stale = server({
      rememberedUnavailable: { id: "m-old", lastLabel: "Old model", rememberedUnavailable: true },
    });
    const s = loaded(init(), ctxA, stale);
    const v = view(s);
    expect(v.unavailable).toEqual({ id: "m-old", lastLabel: "Old model" });
    expect(v.options.map((o) => o.value)).toEqual([DEFAULT_VALUE, "m-1", "m-2"]);
    expect(v.selectedValue).toBeNull();
    expect(v.canSubmit).toBe(false);
    expect(v.blockedBy).toBe("remembered-unavailable");
    expect(v.request).toBeNull();
    expect(selectModel(s, "m-old")).toBe(s);

    expect(requestOf(selectModel(s, "m-2"))).toEqual({ model: "m-2" });
    const reset = view(resetToTenantDefault(s));
    expect(reset.request).toEqual({});
    expect(reset.clearsRememberedNotice).toBe(true);
    expect(view(openForm(resetToTenantDefault(s))).blockedBy).toBe("remembered-unavailable");
  });

  it("4 re-eligibility restores the pin", () => {
    const s = loaded(init(), ctxA, server({
      rememberedUnavailable: { id: "m-old", lastLabel: "Old model", rememberedUnavailable: true },
    }));
    const again = reloadCurrent(s, ctxA);
    const restored = loadSucceeded(again.state, tokenOf(again), server({
      eligible: [opt("m-1"), { id: "m-old", label: "Old model" }],
      rememberedModel: "m-old",
    }));
    const v = view(restored);
    expect(v.selectedValue).toBe("m-old");
    expect(v.unavailable).toBeNull();
    expect(v.request).toEqual({ model: "m-old" });
  });

  it("4 a stale default stops default-based submission", () => {
    const s = loaded(init(), ctxA, server({ effectiveDefault: { id: "m-gone", label: "Gone", source: "tenant" } }));
    expect(view(s).blockedBy).toBe("default-unavailable");
    expect(requestOf(selectModel(s, "m-2"))).toEqual({ model: "m-2" });
  });

  it("5 empty list disables generation", () => {
    const s = loaded(init(), ctxA, server({ eligible: [] }));
    const v = view(s);
    expect(v.canSubmit).toBe(false);
    expect(v.blockedBy).toBe("empty");
    expect(v.disabled).toBe(true);
    expect(view(resetToTenantDefault(s)).request).toBeNull();
  });

  it("5 one model shows the sole model and keeps reset reachable", () => {
    let s = loaded(init(), ctxA, server({ eligible: [opt("m-1")], rememberedModel: "m-1" }));
    const v = view(s);
    expect(v.soleModel).toEqual({ id: "m-1", label: "Label m-1" });
    expect(v.options.map((o) => o.value)).toEqual([DEFAULT_VALUE, "m-1"]);
    s = resetToTenantDefault(s);
    expect(view(s).selectedValue).toBe(DEFAULT_VALUE);
    expect(view(s).request).toEqual({});
  });

  it("5 list change after render keeps the pick visible and blocks until it returns", () => {
    let s = selectModel(loaded(init(), ctxA, server()), "m-2");
    let r = reloadCurrent(s, ctxA);
    s = loadSucceeded(r.state, tokenOf(r), server({ eligible: [opt("m-1")] }));
    expect(view(s).unavailable).toEqual({ id: "m-2", lastLabel: "Label m-2" });
    expect(view(s).blockedBy).toBe("selected-unavailable");
    r = reloadCurrent(s, ctxA);
    s = loadSucceeded(r.state, tokenOf(r), server());
    expect(requestOf(s)).toEqual({ model: "m-2" });
  });

  it("6 every context dimension is part of the key", () => {
    const keys = new Set([
      keyA,
      contextKey({ ...ctxA, userId: "user-2" }),
      contextKey({ ...ctxA, tenantId: "tenant-2" }),
      contextKey({ ...ctxA, provider: "provider-y" }),
      contextKey({ ...ctxA, region: "region-2" }),
    ]);
    expect(keys.size).toBe(5);
  });

  it("6 late responses for an old context are discarded; switching back restores the tuple", () => {
    const a = enterContext(init(), ctxA);
    const b = enterContext(a.state, ctxB);
    expect(loadSucceeded(b.state, tokenOf(a), server({ rememberedModel: "m-2" }))).toBe(b.state);
    expect(loadFailed(b.state, tokenOf(a))).toBe(b.state);
    expect(view(b.state).blockedBy).toBe("loading");

    let s = loadSucceeded(b.state, tokenOf(b), server());
    expect(view(s).selectedValue).toBe(DEFAULT_VALUE);

    s = loaded(s, ctxA, server({ rememberedModel: "m-2" }));
    const toB = enterContext(s, ctxB);
    const back = enterContext(toB.state, ctxA);
    expect(view(back.state).selectedValue).toBe("m-2");
    expect(loadSucceeded(back.state, tokenOf(toB), server())).toBe(back.state);
    s = loadSucceeded(back.state, tokenOf(back), server({ rememberedModel: "m-2" }));
    expect(requestOf(s)).toEqual({ model: "m-2" });
  });

  it("6 a superseded load in the same context is discarded", () => {
    const s = loaded(init(), ctxA, server());
    const first = reloadCurrent(s, ctxA);
    const second = reloadCurrent(first.state, ctxA);
    expect(loadSucceeded(second.state, tokenOf(first), server({ eligible: [] }))).toBe(second.state);
  });

  it("7 list error with no known default blocks every submission", () => {
    const e = enterContext(init(), ctxA);
    const s = resetToTenantDefault(loadFailed(e.state, tokenOf(e)));
    expect(view(s).canSubmit).toBe(false);
    expect(view(s).blockedBy).toBe("list-error");
  });

  it("7 list error allows only an explicit default submission with the clear notice before submit", () => {
    let s = loaded(init(), ctxA, server({ rememberedModel: "m-2" }));
    const r = reloadCurrent(s, ctxA);
    s = loadFailed(r.state, tokenOf(r));
    expect(view(s).blockedBy).toBe("list-error");
    expect(view(s).options.map((o) => o.value)).toEqual([DEFAULT_VALUE]);
    expect(selectModel(s, "m-1")).toBe(s);
    s = resetToTenantDefault(s);
    const v = view(s);
    expect(v.canSubmit).toBe(true);
    expect(v.request).toEqual({});
    expect(v.clearsRememberedNotice).toBe(true);
  });

  it("7 an implicit default or another context's default does not unlock a list error", () => {
    let s = loaded(init(), ctxA, server());
    const r = reloadCurrent(s, ctxA);
    s = loadFailed(r.state, tokenOf(r));
    expect(view(s).canSubmit).toBe(false);

    const other = loaded(init(), ctxB, server());
    const a = enterContext(other, ctxA);
    const failed = resetToTenantDefault(loadFailed(a.state, tokenOf(a)));
    expect(view(failed).blockedBy).toBe("list-error");
  });

  it("8 a locked running batch disables the selector with the model fixed", () => {
    const s = lockBatch(loaded(init(), ctxA, server()), "m-2");
    const v = view(s);
    expect(v.disabled).toBe(true);
    expect(v.selectedValue).toBe("m-2");
    expect(v.lockedModel).toEqual({ id: "m-2", label: "Label m-2" });
    expect(v.blockedBy).toBe("locked-batch");
    expect(selectModel(s, "m-1")).toBe(s);
    expect(resetToTenantDefault(s)).toBe(s);
    expect(view(lockBatch(s, null)).canSubmit).toBe(true);
  });

  it("8 CLI mode renders no selector, loads nothing and never sends model", () => {
    const step = enterContext(initialSelectorState("cli"), ctxA);
    expect(step.effects).toEqual([]);
    const v = view(step.state);
    expect(v.rendered).toBe(false);
    expect(v.request).toEqual({});
    expect(selectModel(step.state, "m-1")).toBe(step.state);
  });
});
