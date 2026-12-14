// A1r2 F2-S2: React binding to the session-scoped model selector store.
// Every generation form shares one controller per (user, tenant), so a tab
// switch keeps pending and unknown submissions (CF-6); each open form calls
// `reopen()` when it opens or its target changes, dropping unsubmitted picks
// and rereading the saved choice from the server.
import { createBridge, type LiveSession } from "./domain/cliBridgeClient";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { MODEL_SELECTOR_COPY, type ModelSelectorCopy } from "./ModelSelector";
import { getAiModels, type CloudSession } from "./domain/cloudClient";
import { deriveSelectorView, initialSelectorState } from "./domain/modelSelector";
import {
  D4,
  fillModel,
  sessionModelController,
  type GenerationModelController,
  type WiringSnapshot,
} from "./domain/modelSelectorWiring";

/**
 * Copy-1 zh-CN rows for the selector. The label, loading and confirming rows
 * (gap G-2 / CF-7) come from the Copy-1A addendum (D4-A-03..05) through
 * MODEL_SELECTOR_COPY.
 */
export const D4_SELECTOR_COPY: ModelSelectorCopy = {
  ...MODEL_SELECTOR_COPY,
  useDefault: () => D4["D4-02A"],
  soleModel: (model) => fillModel(D4["D4-05"], model),
  unavailable: (model) => fillModel(D4["D4-03"], model),
  clearsRemembered: (model) => fillModel(D4["D4-12"], model),
  empty: D4["D4-09A"],
  listError: D4["D4-08"],
  defaultUnavailable: (model) => fillModel(D4["D4-09D"], model),
  locked: (model) => fillModel(D4["D4-09C"], model),
  rememberedBlocked: D4["D4-09B"],
  effectiveDefault: (model) => fillModel(D4["D4-02B"], model),
  helper: D4["D4-04"],
};

const transientSnapshot = (mode: "probing" | "legacy"): WiringSnapshot => {
  const view = deriveSelectorView(initialSelectorState("cloud"));
  return { mode, view, inlineView: view, provider: null };
};
const TRANSIENT = { probing: transientSnapshot("probing"), legacy: transientSnapshot("legacy") };

/**
 * Between a session change and the effect that hands it to the store, the
 * store still describes the previous identity (or none). That render shows
 * "probing" (submit disabled) for a signed-in session, never the previous
 * tenant's state and never the legacy fallback.
 */
export function snapshotForSession(
  controller: GenerationModelController,
  session: CloudSession | null,
  snapshot: WiringSnapshot,
): WiringSnapshot {
  if (controller.isCli) return snapshot;
  const expected = session ? JSON.stringify([session.user.id, session.tenant.id]) : null;
  if (controller.identityKey === expected) return snapshot;
  return expected ? TRANSIENT.probing : TRANSIENT.legacy;
}

export function useGenerationModelSelector(
  session: CloudSession | null,
  options: {
    controller?: GenerationModelController;
    /** Changes when the form is reopened on another target. */
    reopenKey?: unknown;
    /** Whether the form is actually open (default: signed in); only an open form rereads. */
    open?: boolean;
  } = {},
): { controller: GenerationModelController; snapshot: WiringSnapshot } {
  const controller = options.controller ?? sessionModelController();
  const stored = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const snapshot = snapshotForSession(controller, session, stored);
  const userId = session?.user.id ?? null;
  const tenantId = session?.tenant.id ?? null;
  const token = session?.token ?? null;

  useEffect(() => {
    if (!session || userId === null || tenantId === null) {
      controller.setIdentity(null, null);
      return;
    }
    controller.setIdentity({ userId, tenantId }, () => getAiModels(session));
    // The session object is re-created on unrelated refreshes; the probe is
    // keyed by user and tenant (W-1), and a new token refreshes the loader.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller, userId, tenantId, token]);

  // Declared after the identity effect, so on the first open after sign-in
  // the store is already probing and the reopen issues no second read.
  const reopenKey = options.reopenKey;
  const open = options.open ?? Boolean(session);
  useEffect(() => {
    if (open) controller.reopen();
  }, [controller, reopenKey, open]);

  return { controller, snapshot };
}

// A form owns its pairing. A token replacement starts a new epoch even for the same user.
export function useCliBridge(session: CloudSession, snapshot: WiringSnapshot, siteId: string | undefined,
  owns: LiveSession["owns"]) {
  const live = useRef<LiveSession | null>(null);
  const [bridge] = useState(() => createBridge(() => live.current));
  const running = useRef<AbortController | null>(null);
  const token = session.token;
  useLayoutEffect(() => {
    return () => {
      live.current = null;
      const active = running.current;
      running.current = null;
      active?.abort();
      void bridge.disconnect();
    };
  }, [bridge, token, snapshot.mode, siteId, session.user.id, session.tenant.id]);
  useLayoutEffect(() => {
    live.current = {
      session, sessionEpoch: live.current?.sessionEpoch ?? crypto.randomUUID(),
      activeMode: snapshot.mode, activeSiteId: siteId, owns,
    };
    bridge.sync();
  });
  return { bridge, running, live };
}
