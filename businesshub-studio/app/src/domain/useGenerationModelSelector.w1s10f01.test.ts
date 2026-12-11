// Retro W1-S10-F01 (Gemini W1-RETRO slice 10): pins the token-refresh and
// unmount behaviour of useGenerationModelSelector at 3e4eabe5.
//
// The unit suite runs in node without a DOM renderer, so `react` is replaced by
// a minimal hook harness: effects run after render in declaration order and
// re-run when a dependency changes (Object.is), an effect's returned cleanup
// runs before its re-run and on unmount, and useSyncExternalStore subscribes on
// mount and unsubscribes on unmount, as React does.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CloudSession } from "./cloudClient";

const harness = vi.hoisted(() => {
  type Slot = { deps: unknown[] | undefined; cleanup: unknown };
  const state = {
    slots: [] as Slot[],
    cursor: 0,
    queue: [] as Array<() => void>,
    unsubscribe: null as null | (() => void),
    hookNotified: 0,
  };
  const changed = (prev: unknown[] | undefined, next: unknown[] | undefined) =>
    !prev || !next || prev.length !== next.length || next.some((dep, i) => !Object.is(dep, prev[i]));
  return {
    state,
    useEffect(effect: () => unknown, deps?: unknown[]) {
      const index = state.cursor++;
      const prev = state.slots[index];
      if (prev && !changed(prev.deps, deps)) return;
      state.queue.push(() => {
        if (typeof prev?.cleanup === "function") (prev.cleanup as () => void)();
        state.slots[index] = { deps, cleanup: effect() };
      });
    },
    useSyncExternalStore<T>(subscribe: (listener: () => void) => () => void, getSnapshot: () => T): T {
      state.cursor++;
      if (!state.unsubscribe) state.unsubscribe = subscribe(() => (state.hookNotified += 1));
      return getSnapshot();
    },
  };
});

const loads = vi.hoisted(() => ({
  tokens: [] as string[],
  pending: [] as Array<{ resolve: (value: unknown) => void; reject: (error: unknown) => void }>,
}));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useEffect: harness.useEffect,
  useSyncExternalStore: harness.useSyncExternalStore,
}));

vi.mock("./cloudClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./cloudClient")>()),
  getAiModels: vi.fn((session: CloudSession) => {
    loads.tokens.push(session.token);
    return new Promise((resolve, reject) => loads.pending.push({ resolve, reject }));
  }),
}));

const { useGenerationModelSelector } = await import("../useGenerationModelSelector");
const { GenerationModelController } = await import("./modelSelectorWiring");

type Options = Parameters<typeof useGenerationModelSelector>[1];

function render(session: CloudSession | null, options: Options) {
  harness.state.cursor = 0;
  harness.state.queue = [];
  // Called through an alias: the harness, not a component, drives the hook.
  const runHook = useGenerationModelSelector;
  const result = runHook(session, options);
  for (const run of harness.state.queue) run();
  harness.state.queue = [];
  return result;
}

function unmount() {
  for (const slot of harness.state.slots) if (typeof slot?.cleanup === "function") (slot.cleanup as () => void)();
  harness.state.unsubscribe?.();
  harness.state.unsubscribe = null;
}

function session(token: string): CloudSession {
  return {
    token,
    user: { id: "user-1" },
    tenant: { id: "tenant-1" },
    role: "owner",
    permissions: [],
  } as unknown as CloudSession;
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  harness.state.slots = [];
  harness.state.unsubscribe = null;
  harness.state.hookNotified = 0;
  loads.tokens = [];
  loads.pending = [];
});

afterEach(() => vi.clearAllMocks());

describe("W1-S10-F01 useGenerationModelSelector token refresh and unmount", () => {
  it("W1-S10-F01 (a): after the session token changes, the next models read uses the new token", async () => {
    const controller = new GenerationModelController();

    render(session("token-old"), { controller, reopenKey: "target-1" });
    expect(loads.tokens).toEqual(["token-old"]);
    loads.pending[0].reject(new Error("first read fails"));
    await settle();

    // Same user and tenant, refreshed token: a new session object arrives.
    render(session("token-new"), { controller, reopenKey: "target-1" });
    // Reopening the form on another target rereads through the stored loader.
    render(session("token-new"), { controller, reopenKey: "target-2" });

    expect(loads.tokens.length).toBeGreaterThan(1);
    expect(loads.tokens[loads.tokens.length - 1]).toBe("token-new");
    expect(loads.tokens.slice(1)).not.toContain("token-old");
  });

  it("W1-S10-F01 (b): after unmount, a pending models read no longer updates the hook's state", async () => {
    const controller = new GenerationModelController();
    const setIdentity = vi.spyOn(controller, "setIdentity");
    const witness = vi.fn();
    controller.subscribe(witness);

    render(session("token-1"), { controller });
    expect(loads.pending).toHaveLength(1);
    const callsAtUnmount = setIdentity.mock.calls.length;
    const notifiedAtUnmount = harness.state.hookNotified;
    // The hook was subscribed and saw the mount-time probing emit.
    expect(notifiedAtUnmount).toBeGreaterThan(0);
    expect(controller.getSnapshot().mode).toBe("probing");
    witness.mockClear();

    unmount();
    loads.pending[0].reject(new Error("read settles after unmount"));
    await settle();

    // The read did settle after unmount and the shared controller emitted once ...
    expect(witness).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().mode).toBe("failed");
    // ... but the unmounted hook is no longer subscribed, so it is not notified,
    expect(harness.state.hookNotified).toBe(notifiedAtUnmount);
    // and nothing in the hook touched the controller after unmount.
    expect(setIdentity.mock.calls.length).toBe(callsAtUnmount);
  });
});
