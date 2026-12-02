// A1r2 F2-S1 round 2: regression tests for Role 1's round 1 items 1-3
// (review-f2-s1-role1-r1.md :21-33). Item 4 is a mounted Playwright test in
// e2e/model-selector-keyboard.spec.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  contextKey,
  DEFAULT_VALUE,
  deriveSelectorView,
  enterContext,
  generationAccepted,
  generationRejected,
  generationSubmitted,
  initialSelectorState,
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

const ctxA: ModelContext = { userId: "user-1", tenantId: "tenant-a", provider: "provider-x", region: "region-1" };
const ctxB: ModelContext = { ...ctxA, tenantId: "tenant-b" };
const keyA = contextKey(ctxA);
const opt = (id: string) => ({ id, label: `Label ${id}` });

const serverA = (over: Partial<ModelSelectorServerState> = {}): ModelSelectorServerState => ({
  eligible: [opt("a-1"), opt("a-2")],
  effectiveDefault: { ...opt("a-1"), source: "tenant" },
  rememberedModel: null,
  rememberedUnavailable: null,
  ...over,
});
const serverB = (): ModelSelectorServerState => ({
  eligible: [opt("b-1"), opt("b-2")],
  effectiveDefault: { ...opt("b-1"), source: "tenant" },
  rememberedModel: null,
  rememberedUnavailable: null,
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

/** Normalises the acceptance result so the same test runs against a7a9eea (state) and the fix (step). */
function accept(state: SelectorState, key: string, request: GenerationModelField, revision?: number): SelectorStep {
  const out = generationAccepted(state, key, request, revision) as unknown as SelectorState | SelectorStep;
  return "effects" in out ? out : { state: out, effects: [] };
}

function at<T>(items: T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`missing item ${index}`);
  return item;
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

describe("A1r2 F2-S1 round 2 remediation", () => {
  it("R1 a batch lock stays with the context that started it", () => {
    let s = lockBatch(loaded(init(), ctxA, serverA()), "a-2");
    expect(view(s).blockedBy).toBe("locked-batch");

    s = loaded(s, ctxB, serverB());
    const b = view(s);
    expect(b.lockedModel).toBeNull();
    expect(b.blockedBy).toBeNull();
    expect(b.options.map((o) => o.value)).toEqual([DEFAULT_VALUE, "b-1", "b-2"]);
    s = selectModel(s, "b-2");
    expect(requestOf(s)).toEqual({ model: "b-2" });

    s = loaded(s, ctxA, serverA());
    const a = view(s);
    expect(a.lockedModel).toEqual({ id: "a-2", label: "Label a-2" });
    expect(a.blockedBy).toBe("locked-batch");
    expect(a.disabled).toBe(true);
  });

  it("R1 releasing a batch from another context releases only that context", () => {
    let s = lockBatch(loaded(init(), ctxA, serverA()), "a-2");
    s = loaded(s, ctxB, serverB());
    s = lockBatch(s, "b-1");
    s = lockBatch(s, null, keyA);
    expect(view(s).lockedModel).toEqual({ id: "b-1", label: "Label b-1" });
    s = loaded(s, ctxA, serverA());
    expect(view(s).lockedModel).toBeNull();
    expect(requestOf(s)).toEqual({});
  });

  it("R2 an older read delivered after an accepted pin does not roll it back", () => {
    let s = loaded(init(), ctxA, serverA());
    const older = reloadCurrent(s, ctxA);
    s = selectModel(older.state, "a-2");
    const accepted = accept(s, keyA, requestOf(s));
    s = loadSucceeded(accepted.state, tokenOf(older), serverA());
    s = openForm(s);
    expect(view(s).selectedValue).toBe("a-2");
    expect(requestOf(s)).toEqual({ model: "a-2" });
  });

  it("R2 an older read delivered after an accepted reset does not restore the pin", () => {
    let s = loaded(init(), ctxA, serverA({ rememberedModel: "a-2" }));
    const older = reloadCurrent(s, ctxA);
    s = resetToTenantDefault(older.state);
    const accepted = accept(s, keyA, requestOf(s));
    s = loadSucceeded(accepted.state, tokenOf(older), serverA({ rememberedModel: "a-2" }));
    s = openForm(s);
    expect(view(s).selectedValue).toBe(DEFAULT_VALUE);
    expect(requestOf(s)).toEqual({});
  });

  for (const order of ["in commit order", "in reverse order"] as const) {
    it(`R3 overlapping acknowledgements ${order}: open form keeps its edit, reopen shows the last server commit`, () => {
      let s = loaded(init(), ctxA, serverA());
      s = selectModel(s, "a-2");
      const first = requestOf(s); // committed first by the server
      s = resetToTenantDefault(s);
      const second = requestOf(s); // committed last by the server
      s = selectModel(s, "a-1"); // newer edit after both submissions

      const acks = order === "in commit order" ? [first, second] : [second, first];
      const tokens: LoadToken[] = [];
      for (const request of acks) {
        const step = accept(s, keyA, request);
        s = step.state;
        tokens.push(...step.effects.map((e) => e.token));
      }
      expect(view(s).selectedValue).toBe("a-1");
      expect(requestOf(s)).toEqual({ model: "a-1" });

      // Scoped reread: the last one returns the authoritative row (no pin,
      // the reset committed last); the earlier one is superseded.
      expect(tokens).toHaveLength(2);
      s = loadSucceeded(s, at(tokens, 1), serverA());
      s = loadSucceeded(s, at(tokens, 0), serverA({ rememberedModel: "a-2" }));
      expect(requestOf(s)).toEqual({ model: "a-1" });
      s = openForm(s);
      expect(view(s).selectedValue).toBe(DEFAULT_VALUE);
      expect(requestOf(s)).toEqual({});
    });
  }

  it("R3 an edit made while a request is pending survives its acknowledgement", () => {
    let s = selectModel(loaded(init(), ctxA, serverA()), "a-2");
    const pending = requestOf(s);
    s = resetToTenantDefault(s);
    s = accept(s, keyA, pending).state;
    expect(view(s).selectedValue).toBe(DEFAULT_VALUE);
    expect(requestOf(s)).toEqual({});
    s = openForm(s);
    expect(view(s).selectedValue).toBe("a-2");
  });

  it("R3 an acknowledgement for another context changes that context only and loads nothing", () => {
    let s = selectModel(loaded(init(), ctxA, serverA()), "a-2");
    const pending = requestOf(s);
    s = loaded(s, ctxB, serverB());
    const step = accept(s, keyA, pending);
    expect(step.effects).toEqual([]);
    expect(view(step.state).options.map((o) => o.value)).toEqual([DEFAULT_VALUE, "b-1", "b-2"]);
    const back = enterContext(step.state, ctxA);
    expect(view(back.state).selectedValue).toBe("a-2");
  });
});

// Round 3: Role 1's round 2 items 1-2 (review-f2-s1-role1-r2.md :21-22, :27-28).
describe("A1r2 F2-S1 round 3 remediation", () => {
  it("R5 a re-selection equal to an earlier request survives both acknowledgements and rereads", () => {
    let s = loaded(init(), ctxA, serverA());
    s = selectModel(s, "a-2");
    const pin = requestOf(s);
    const pinRevision = view(s).formRevision;
    s = resetToTenantDefault(s);
    const reset = requestOf(s);
    const resetRevision = view(s).formRevision;
    s = selectModel(s, "a-2"); // explicit re-selection, not submitted

    const first = accept(s, keyA, pin, pinRevision);
    const second = accept(first.state, keyA, reset, resetRevision);
    s = second.state;
    expect(requestOf(s)).toEqual({ model: "a-2" });

    // Rereads: the last one returns the last commit (reset); the earlier is superseded.
    s = loadSucceeded(s, tokenOf(second), serverA());
    s = loadSucceeded(s, tokenOf(first), serverA({ rememberedModel: "a-2" }));
    expect(view(s).selectedValue).toBe("a-2");
    expect(requestOf(s)).toEqual({ model: "a-2" });
    s = openForm(s);
    expect(view(s).selectedValue).toBe(DEFAULT_VALUE);
    expect(requestOf(s)).toEqual({});
  });

  it("R6 a late acknowledgement after a confirmed reset never offers a submittable superseded pin", () => {
    let s = loaded(init(), ctxA, serverA());
    s = selectModel(s, "a-2");
    const pin = requestOf(s);
    const pinRevision = view(s).formRevision;
    s = resetToTenantDefault(s);
    const reset = requestOf(s);
    const resetRevision = view(s).formRevision;

    const resetAck = accept(s, keyA, reset, resetRevision);
    s = loadSucceeded(resetAck.state, tokenOf(resetAck), serverA()); // B2 confirms {}
    expect(requestOf(openForm(s))).toEqual({});

    const lateAck = accept(s, keyA, pin, pinRevision);
    const openNow = view(lateAck.state);
    expect(openNow.request).not.toEqual({ model: "a-2" });
    s = openForm(lateAck.state);
    const reopened = view(s);
    expect(reopened.request).not.toEqual({ model: "a-2" });
    expect(reopened.canSubmit).toBe(false);
    expect(reopened.blockedBy).toBe("confirming");
    expect(reopened.clearsRememberedNotice).toBe(false);

    s = loadSucceeded(s, tokenOf(lateAck), serverA()); // its reread: the reset is the last commit
    expect(requestOf(openForm(s))).toEqual({});
  });
});

/** Records a submission; a no-op on revisions without `generationSubmitted` (fail-before runs). */
function submit(state: SelectorState, key: string): SelectorState {
  const fn = generationSubmitted as typeof generationSubmitted | undefined;
  return fn ? fn(state, key) : state;
}

// Round 4: Role 2's round 3 item 1 (review-f2-s1-role2-r3.md, Remediation items 1).
describe("A1r2 F2-S1 round 4 remediation", () => {
  it("R7 an in-order acknowledgement with another submission outstanding never offers a submittable pin", () => {
    let s = loaded(init(), ctxA, serverA());
    s = selectModel(s, "a-2");
    const pin = requestOf(s);
    const pinRevision = view(s).formRevision;
    s = submit(s, keyA);
    s = resetToTenantDefault(s);
    expect(requestOf(s)).toEqual({});
    s = submit(s, keyA); // the reset is outstanding; its ack is still in transit

    const pinAck = accept(s, keyA, pin, pinRevision);
    s = openForm(pinAck.state);
    const reopened = view(s);
    expect(reopened.request).not.toEqual({ model: "a-2" });
    expect(reopened.canSubmit).toBe(false);
    expect(reopened.blockedBy).toBe("confirming");

    s = loadSucceeded(s, tokenOf(pinAck), serverA()); // A2 reread: the reset committed last
    // Round 5 (review-f2-s1-role2-r4.md item 1): the reset is still outstanding.
    const stillBlocked = view(openForm(s));
    expect(stillBlocked.canSubmit).toBe(false);
    expect(stillBlocked.blockedBy).toBe("confirming");
    const resetAck = accept(s, keyA, {}, undefined);
    s = loadSucceeded(resetAck.state, tokenOf(resetAck), serverA()); // reset reread
    expect(requestOf(openForm(s))).toEqual({});
  });

  it("R7b a single submission and its acknowledgement with nothing outstanding stays submittable", () => {
    let s = loaded(init(), ctxA, serverA());
    s = selectModel(s, "a-2");
    const pin = requestOf(s);
    const pinRevision = view(s).formRevision;
    s = submit(s, keyA);

    s = openForm(accept(s, keyA, pin, pinRevision).state);
    const reopened = view(s);
    expect(reopened.canSubmit).toBe(true);
    expect(reopened.blockedBy).toBeNull();
    expect(reopened.request).toEqual({ model: "a-2" });
  });

  // Round 6: Role 1's round 5 item 1 (review-f2-s1-role1-r5.md; round-5-outcome-f2-s1.md item 1).
  it("R7c a first acknowledgement after an intervening read that shows a later commit is not submittable", () => {
    let s = loaded(init(), ctxA, serverA()); // default, no pin
    s = selectModel(s, "a-2");
    const pin = requestOf(s);
    const pinRevision = view(s).formRevision;
    s = submit(s, keyA);

    // Another device commits a-3 after a-2; this read applies before the a-2 ack.
    const reread = reloadCurrent(s, ctxA);
    s = loadSucceeded(reread.state, tokenOf(reread), serverA({ rememberedModel: "a-3", eligible: [opt("a-1"), opt("a-2"), opt("a-3")] }));

    const pinAck = accept(s, keyA, pin, pinRevision); // delayed first local acknowledgement
    s = openForm(pinAck.state);
    const reopened = view(s);
    expect(reopened.canSubmit).toBe(false);
    expect(reopened.blockedBy).toBe("confirming");
    expect(reopened.request).toBeNull();

    const picked = view(selectModel(s, "a-1")); // explicit pick in the open form
    expect(picked.canSubmit).toBe(true);
    expect(picked.blockedBy).toBeNull();
    expect(picked.request).toEqual({ model: "a-1" });

    // Post-ack reread: a-3 is the last server commit.
    s = loadSucceeded(s, tokenOf(pinAck), serverA({ rememberedModel: "a-3", eligible: [opt("a-1"), opt("a-2"), opt("a-3")] }));
    const reconciled = view(openForm(s));
    expect(reconciled.canSubmit).toBe(true);
    expect(reconciled.request).toEqual({ model: "a-3" });
  });
});

// Round 5: Role 2's round 4 item 1 (review-f2-s1-role2-r4.md, Remediation items 1).
// No preset is submittable while the current tuple has a submission outstanding.
describe("A1r2 F2-S1 round 5 remediation", () => {
  /** P1 prefix: pin A2 and reset are both submitted; A2 acks, its reread still shows A2. */
  function pinThenResetOutstanding() {
    let s = loaded(init(), ctxA, serverA());
    s = selectModel(s, "a-2");
    const pin = requestOf(s);
    const pinRevision = view(s).formRevision;
    s = submit(s, keyA);
    s = resetToTenantDefault(s);
    const reset = requestOf(s);
    const resetRevision = view(s).formRevision;
    s = submit(s, keyA);
    const pinAck = accept(s, keyA, pin, pinRevision);
    s = openForm(pinAck.state);
    expect(view(s).blockedBy).toBe("confirming");
    s = loadSucceeded(s, tokenOf(pinAck), serverA({ rememberedModel: "a-2" })); // reset not committed yet
    return { s, reset, resetRevision };
  }

  it("R8 a reread showing the pin while the reset is outstanding never offers a submittable pin", () => {
    const p = pinThenResetOutstanding();
    let s = openForm(p.s);
    const reopened = view(s);
    expect(reopened.canSubmit).toBe(false);
    expect(reopened.blockedBy).toBe("confirming");
    expect(reopened.request).not.toEqual({ model: "a-2" });

    const resetAck = accept(s, keyA, p.reset, p.resetRevision);
    s = loadSucceeded(resetAck.state, tokenOf(resetAck), serverA()); // reset reread
    expect(requestOf(openForm(s))).toEqual({});
  });

  it("R9 a preset reopened before its own submission is acknowledged is blocked; an explicit pick is not", () => {
    let s = loaded(init(), ctxA, serverA()); // no pin loaded
    s = selectModel(s, "a-2");
    const pin = requestOf(s);
    const pinRevision = view(s).formRevision;
    s = submit(s, keyA);
    s = openForm(s);
    const reopened = view(s);
    expect(reopened.canSubmit).toBe(false);
    expect(reopened.blockedBy).toBe("confirming");
    expect(reopened.request).not.toEqual({});

    const picked = view(selectModel(s, "a-1"));
    expect(picked.canSubmit).toBe(true);
    expect(picked.blockedBy).toBeNull();
    expect(picked.request).toEqual({ model: "a-1" });

    const pinAck = accept(s, keyA, pin, pinRevision);
    s = loadSucceeded(pinAck.state, tokenOf(pinAck), serverA({ rememberedModel: "a-2" }));
    expect(requestOf(openForm(s))).toEqual({ model: "a-2" });
  });

  it("R10 a rejection that brings outstanding to 0 leaves the reopened form submittable once the read resolves", () => {
    const p = pinThenResetOutstanding();
    const s = generationRejected(p.s, keyA); // the reset was refused
    const reopened = view(openForm(s));
    expect(reopened.canSubmit).toBe(true);
    expect(reopened.blockedBy).toBeNull();
    expect(reopened.request).toEqual({ model: "a-2" });
  });

  // Round 6: Role 1's round 5 item 2 (review-f2-s1-role1-r5.md; round-5-outcome-f2-s1.md item 2).
  it("R10b an unknown-outcome failure blocks presets until a later read; a definite refusal does not", () => {
    const id = 7;
    let s = loaded(init(), ctxA, serverA()); // default, no pin
    s = selectModel(s, "a-2");
    s = generationSubmitted(s, keyA, id);
    const inFlight = reloadCurrent(s, ctxA); // read started before the server committed a-2
    s = inFlight.state;
    // (a) the server committed a-2 but the reply was lost.
    s = generationRejected(s, keyA, "unknown", id);
    const reopened = view(openForm(s));
    expect(reopened.canSubmit).toBe(false);
    expect(reopened.blockedBy).toBe("confirming");
    expect(reopened.request).toBeNull();

    // (b) the same callback retires once; an earlier in-flight read does not unlock {}.
    expect(generationRejected(s, keyA, "unknown", id)).toBe(s);
    expect(generationRejected(s, keyA, "refused", id)).toBe(s);
    s = openForm(loadSucceeded(s, tokenOf(inFlight), serverA()));
    const early = view(s);
    expect(early.canSubmit).toBe(false);
    expect(early.blockedBy).toBe("confirming");
    expect(early.request).toBeNull();

    // (c) an explicit eligible pick is submittable; reopening without submitting re-blocks.
    const picked = view(selectModel(s, "a-1"));
    expect(picked.canSubmit).toBe(true);
    expect(picked.request).toEqual({ model: "a-1" });
    const reblocked = view(openForm(selectModel(s, "a-1")));
    expect(reblocked.canSubmit).toBe(false);
    expect(reblocked.blockedBy).toBe("confirming");

    // (d) a reconciling read issued after the failure restores the server row.
    const reconcile = reloadCurrent(s, ctxA, { reconcile: [id] });
    s = loadSucceeded(reconcile.state, tokenOf(reconcile), serverA({ rememberedModel: "a-2" }));
    const reconciled = view(openForm(s));
    expect(reconciled.canSubmit).toBe(true);
    expect(reconciled.request).toEqual({ model: "a-2" });

    // (e) control: a definite pre-acceptance refusal releases {} at once and after a GET.
    let r = selectModel(loaded(init(), ctxA, serverA()), "a-2");
    r = generationSubmitted(r, keyA, id);
    r = openForm(generationRejected(r, keyA, "refused", id));
    expect(view(r).canSubmit).toBe(true);
    expect(requestOf(r)).toEqual({});
    const get = reloadCurrent(r, ctxA);
    r = openForm(loadSucceeded(get.state, tokenOf(get), serverA()));
    expect(requestOf(r)).toEqual({});
  });

  // Round 7: Role 1's round 6 item (review-f2-s1-role1-r6.md; round-6-outcome-f2-s1.md item 1).
  // A client timeout before the server commits: an ordinary read issued after
  // the timeout can still snapshot the pre-commit row, so it never unlocks presets.
  function reenterA(state: SelectorState): SelectorStep {
    const toB = enterContext(state, ctxB);
    return enterContext(loadSucceeded(toB.state, tokenOf(toB), serverB()), ctxA);
  }

  function expectPresetBlocked(state: SelectorState): void {
    const reopened = view(openForm(state));
    expect(reopened.canSubmit).toBe(false);
    expect(reopened.blockedBy).toBe("confirming");
    expect(reopened.request).toBeNull();
  }

  it("R10c no pin: a timed-out a-2 committing after an ordinary re-entry read keeps {} blocked until reconciled", () => {
    const id = 27;
    let s = loaded(init(), ctxA, serverA()); // no pin
    s = selectModel(s, "a-2");
    s = generationSubmitted(s, keyA, id);
    s = generationRejected(s, keyA, "unknown", id); // client timeout; server acceptance still running
    expectPresetBlocked(s);

    // ctxB -> ctxA: the automatic read snapshots the row before a-2 commits.
    const reentry = reenterA(s);
    s = loadSucceeded(reentry.state, tokenOf(reentry), serverA()); // rememberedModel: null
    expectPresetBlocked(s);

    // An ordinary 2-argument reload is not a reconciliation either.
    const ordinary = reloadCurrent(s, ctxA);
    s = loadSucceeded(ordinary.state, tokenOf(ordinary), serverA());
    expectPresetBlocked(s);

    // An explicit eligible pick stays submittable.
    const picked = view(selectModel(openForm(s), "a-1"));
    expect(picked.canSubmit).toBe(true);
    expect(picked.request).toEqual({ model: "a-1" });

    // The qualified reconciliation read restores the committed pin.
    const reconcile = reloadCurrent(s, ctxA, { reconcile: [id] });
    s = loadSucceeded(reconcile.state, tokenOf(reconcile), serverA({ rememberedModel: "a-2" }));
    const reconciled = view(openForm(s));
    expect(reconciled.canSubmit).toBe(true);
    expect(reconciled.blockedBy).toBeNull();
    expect(reconciled.request).toEqual({ model: "a-2" });
  });

  it("R10d pin a-2: a timed-out reset committing after an ordinary re-entry read keeps the pin blocked until every unknown is reconciled", () => {
    const id = 28;
    let s = loaded(init(), ctxA, serverA({ rememberedModel: "a-2" }));
    s = resetToTenantDefault(s);
    expect(requestOf(s)).toEqual({});
    s = generationSubmitted(s, keyA, id);
    s = generationRejected(s, keyA, "unknown", id); // client timeout; server acceptance still running
    expectPresetBlocked(s);

    // ctxB -> ctxA: the automatic read snapshots the pin before the reset commits.
    const reentry = reenterA(s);
    s = loadSucceeded(reentry.state, tokenOf(reentry), serverA({ rememberedModel: "a-2" }));
    expectPresetBlocked(s);

    const ordinary = reloadCurrent(s, ctxA);
    s = loadSucceeded(ordinary.state, tokenOf(ordinary), serverA({ rememberedModel: "a-2" }));
    expectPresetBlocked(s);

    // An explicit eligible pick (the default) stays submittable.
    const picked = view(resetToTenantDefault(openForm(s)));
    expect(picked.canSubmit).toBe(true);
    expect(picked.request).toEqual({});

    // The qualified reconciliation read restores the committed reset.
    const reconcile = reloadCurrent(s, ctxA, { reconcile: [id] });
    s = loadSucceeded(reconcile.state, tokenOf(reconcile), serverA());
    const reconciled = view(openForm(s));
    expect(reconciled.canSubmit).toBe(true);
    expect(reconciled.blockedBy).toBeNull();
    expect(reconciled.request).toEqual({});

    // Partial coverage: reconciling 27 while 28 is also unknown keeps presets blocked.
    let p = loaded(init(), ctxA, serverA());
    p = selectModel(p, "a-2");
    p = generationSubmitted(p, keyA, 27);
    p = generationRejected(p, keyA, "unknown", 27);
    p = resetToTenantDefault(p);
    p = generationSubmitted(p, keyA, 28);
    p = generationRejected(p, keyA, "unknown", 28);
    const only27 = reloadCurrent(p, ctxA, { reconcile: [27] });
    p = loadSucceeded(only27.state, tokenOf(only27), serverA({ rememberedModel: "a-2" }));
    expectPresetBlocked(p);
    const then28 = reloadCurrent(p, ctxA, { reconcile: [28] });
    p = loadSucceeded(then28.state, tokenOf(then28), serverA());
    const settled = view(openForm(p));
    expect(settled.canSubmit).toBe(true);
    expect(settled.blockedBy).toBeNull();
    expect(settled.request).toEqual({});
  });
});
