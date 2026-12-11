// W1-RETRO W1-S8-F01: test-only coverage for the selector submission
// lifecycle (generationSubmitted / generationRejected "refused" |
// "unknown") and a default-unavailable case built from the payload the B2
// read actually returns (server/src/modules/ai/models.ts: when the default
// is not eligible it sends effectiveDefault null + defaultUnavailable true,
// never a non-eligible effectiveDefault object).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiModelsResponse } from "./cloudClient";
import {
  contextKey,
  DEFAULT_VALUE,
  deriveSelectorView as view,
  enterContext,
  generationAccepted,
  generationRejected,
  generationSubmitted,
  initialSelectorState,
  loadSucceeded,
  reconcileCurrent,
  reloadCurrent,
  resetToTenantDefault,
  selectModel,
  type LoadToken,
  type ModelContext,
  type SelectorState,
  type SelectorStep,
} from "./modelSelector";
import { toServerState } from "./modelSelectorWiring";

const ctxA: ModelContext = { userId: "user-1", tenantId: "tenant-1", provider: "provider-x", region: "region-1" };
const keyA = contextKey(ctxA);

/** A payload shaped exactly like readAiModels() in server/src/modules/ai/models.ts. */
const b2 = (over: Partial<AiModelsResponse> = {}): AiModelsResponse => ({
  provider: "provider-x",
  region: "region-1",
  eligibleModels: [
    { modelId: "m-1", displayName: "Label m-1" },
    { modelId: "m-2", displayName: "Label m-2" },
  ],
  effectiveDefault: { modelId: "m-1", displayName: "Label m-1", source: "tenant" },
  defaultUnavailable: false,
  rememberedModel: null,
  rememberedUnavailable: false,
  ...over,
});

function tokenOf(step: SelectorStep): LoadToken {
  const effect = step.effects[0];
  if (!effect) throw new Error("expected a load effect");
  return effect.token;
}

function loaded(read: AiModelsResponse): SelectorState {
  const step = enterContext(initialSelectorState(), ctxA);
  return loadSucceeded(step.state, tokenOf(step), toServerState(read));
}

function reread(step: SelectorStep, read: AiModelsResponse = b2()): SelectorState {
  return loadSucceeded(step.state, tokenOf(step), toServerState(read));
}

let fetchSpy: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchSpy = vi.fn(() => Promise.reject(new Error("network is disabled in unit tests")));
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

describe("W1-S8-F01 default-unavailable from a real B2 payload", () => {
  it("W1-S8-F01 effectiveDefault null + defaultUnavailable true blocks default-based submission", () => {
    const s = loaded(b2({ effectiveDefault: null, defaultUnavailable: true }));
    const v = view(s);
    expect(v.selectedValue).toBe(DEFAULT_VALUE);
    expect(v.effectiveDefault).toBeNull();
    expect(v.options[0]).toEqual({ value: DEFAULT_VALUE, modelId: null, label: null });
    expect(v.canSubmit).toBe(false);
    expect(v.blockedBy).toBe("default-unavailable");
    expect(v.request).toBeNull();
    expect(view(selectModel(s, "m-2")).request).toEqual({ model: "m-2" });
  });

  it("W1-S8-F01 default-unavailable keeps an eligible remembered pin submittable; reset blocks again", () => {
    const s = loaded(b2({
      effectiveDefault: null,
      defaultUnavailable: true,
      rememberedModel: { modelId: "m-2", displayName: "Label m-2", selectable: true },
    }));
    expect(view(s).request).toEqual({ model: "m-2" });
    expect(view(resetToTenantDefault(s)).blockedBy).toBe("default-unavailable");
  });
});

describe("W1-S8-F01 submission lifecycle (generationSubmitted / generationRejected)", () => {
  it("W1-S8-F01 a pending submission blocks the preset as confirming; an explicit pick stays submittable", () => {
    let s = generationSubmitted(loaded(b2()), keyA, 1);
    expect(view(s).blockedBy).toBe("confirming");
    expect(view(s).request).toBeNull();
    s = reread(reloadCurrent(s, ctxA));
    expect(view(s).blockedBy).toBe("confirming");
    expect(view(selectModel(s, "m-2")).request).toEqual({ model: "m-2" });
  });

  it("W1-S8-F01 a refused submission retires the pending entry and records no unknown outcome", () => {
    const s = generationRejected(generationSubmitted(loaded(b2()), keyA, 1), keyA, "refused", 1);
    expect(s.entries[keyA]?.pending).toEqual([]);
    expect(s.entries[keyA]?.unknown).toEqual([]);
    expect(view(s).canSubmit).toBe(true);
    expect(view(s).request).toEqual({});
  });

  it("W1-S8-F01 an unknown outcome survives ordinary and unrelated reads; only a covering reconciliation clears it", () => {
    let s = generationRejected(generationSubmitted(loaded(b2()), keyA, 7), keyA, "unknown", 7);
    expect(s.entries[keyA]?.pending).toEqual([]);
    expect(s.entries[keyA]?.unknown.map((u) => u.id)).toEqual([7]);
    expect(view(s).blockedBy).toBe("confirming");

    s = reread(reloadCurrent(s, ctxA));
    expect(view(s).blockedBy).toBe("confirming");

    s = reread(reconcileCurrent(s, ctxA, [99]));
    expect(view(s).blockedBy).toBe("confirming");

    s = reread(reconcileCurrent(s, ctxA, [7]));
    expect(s.entries[keyA]?.unknown).toEqual([]);
    expect(view(s).canSubmit).toBe(true);
  });

  it("W1-S8-F01 a second retirement of the same submission is a no-op", () => {
    const once = generationRejected(generationSubmitted(loaded(b2()), keyA, 3), keyA, "unknown", 3);
    expect(generationRejected(once, keyA, "refused", 3)).toBe(once);
    expect(generationRejected(once, keyA, "unknown", 3)).toBe(once);
  });

  it("W1-S8-F01 a late acknowledgement for an unknown outcome rereads covering only that submission", () => {
    const pinned = b2({ rememberedModel: { modelId: "m-2", displayName: "Label m-2", selectable: true } });
    let s = generationSubmitted(generationSubmitted(loaded(b2()), keyA, 4), keyA, 5);
    s = generationRejected(s, keyA, "unknown", 4);
    s = generationRejected(s, keyA, "unknown", 5);
    const uid4 = s.entries[keyA]?.unknown.find((u) => u.id === 4)?.uid;
    const uid5 = s.entries[keyA]?.unknown.find((u) => u.id === 5)?.uid;
    expect(uid4).toBeDefined();
    expect(uid5).toBeDefined();
    expect(uid4).not.toBe(uid5);

    const step = generationAccepted(s, keyA, { model: "m-2" }, undefined, 4);
    expect(tokenOf(step).reconciles).toEqual([uid4]);
    expect(step.state.entries[keyA]?.confirming).toBe(true);
    expect(view(step.state).blockedBy).toBe("confirming");

    s = reread(step, pinned);
    expect(s.entries[keyA]?.unknown.map((u) => u.id)).toEqual([5]);
    expect(view(s).blockedBy).toBe("confirming");

    s = reread(reconcileCurrent(s, ctxA, [5]), pinned);
    expect(s.entries[keyA]?.unknown).toEqual([]);
    expect(view(s).request).toEqual({ model: "m-2" });
  });
});
