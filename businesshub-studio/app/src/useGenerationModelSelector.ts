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

import { batchGenerateCustomSuggestions, fetchWorkspace, canReadSpendAlerts, customSettingsClient, generateCustomSuggestion } from "./domain/cloudClient";
import { batchCopy, fillTemplate, CUSTOM_ENDPOINT_COPY, connectionError, generationCopy, type DataCategory, type StoredCustomConfig } from "./domain/customEndpoint";
import { canResumeBatch, canResumeConfig, batchTargets, resumeCustomBatch, haltMessage, type BatchProgress, customSelection, generationError, resultWarnings, type Choice } from "./domain/modelSelectorCustom";

type GenerationState = {
  editorKey?: string | null;
  session: CloudSession;
  signal: AbortSignal;
  enabled: boolean | null;
  configs: StoredCustomConfig[];
  selected: string;
  choice: Choice;
  retired?: Choice;
  loading: boolean;
  error?: string;
  generation?: number;
  batch?: BatchProgress;
  warnings?: ReturnType<typeof resultWarnings>;
};

async function refreshGeneration(previous: GenerationState, signal = previous.signal, onPolicy?: (enabled: boolean) => void): Promise<GenerationState> {
  const client = customSettingsClient(previous.session, signal);
  const { enabled } = await client.policy();
  onPolicy?.(enabled);
  const configs = enabled ? await client.list(enabled) : [];
  const old = previous.configs.find(row => row.id === previous.selected);
  const fresh = configs.find(row => row.id === previous.selected);
  const changed = old && fresh && old.revision !== fresh.revision;
  const retired = changed ? previous.retired ??
    (previous.choice.model || previous.choice.reasoningEffort ? previous.choice : old.pin) : previous.retired;
  let error: string | undefined;
  if (previous.selected && !enabled) error = CUSTOM_ENDPOINT_COPY.optIn.disabledMemberView;
  else if (previous.selected && !fresh) error = generationCopy.revoked;
  else if (changed && !retired) error = generationCopy.CONFIG_UNAVAILABLE;
  return { ...previous, enabled, configs, loading: false, retired, error };
}

export function useCustomGeneration(session: CloudSession | null, category: DataCategory, editorKey?: string | null) {
  const [stored, set] = useState<GenerationState>();
  const state = stored && stored.editorKey === editorKey && session && stored.session.token === session.token &&
    stored.session.tenant.id === session.tenant.id && stored.session.user.id === session.user.id &&
    canReadSpendAlerts(stored.session) === canReadSpendAlerts(session) &&
    session.permissions.includes("ai:generate") ? stored : undefined;
  const config = state?.configs.find(row => row.id === state.selected);
  const selection = state && config && customSelection(config, category, state.choice, !!state.retired);

  async function load(previous: GenerationState) {
    const { signal } = previous;
    if (signal.aborted) return;
    set({ ...previous, loading: true });
    try {
      const next = await refreshGeneration(previous, signal, enabled => {
        if (!signal.aborted) set({ ...previous, enabled, loading: true });
      });
      if (!signal.aborted) set(next);
    } catch (error) {
      if (!signal.aborted) set({ ...previous, loading: false, error: connectionError(error) });
    }
  }

  const tenant = session?.tenant.id;
  const user = session?.user.id;
  const token = session?.token;
  const allowed = session?.permissions.includes("ai:generate");
  const alertsAllowed = session && canReadSpendAlerts(session);
  useEffect(() => {
    if (!session || !allowed) {
      set(undefined);
      return;
    }
    const controller = new AbortController();
    void load({ session, editorKey, signal: controller.signal, enabled: null, configs: [], selected: "", choice: { model: "" }, loading: true });
    return () => controller.abort();
    // A resource refresh recreates session objects without changing custom access.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant, user, token, allowed, alertsAllowed, editorKey]);

  function select(selected: string) {
    if (!state) return;
    set({ ...state, batch: undefined, selected, choice: { model: "" }, retired: undefined, error: undefined, warnings: undefined });
  }
  function choose(choice: Choice) {
    if (state) set({ ...state, choice, retired: undefined, error: undefined });
  }
  async function submit(input: Parameters<typeof generateCustomSuggestion>[1], live: () => boolean, request?: AbortController) {
    if (!state || !config || paused || !selection?.ok || state.loading || state.signal.aborted) return null;
    const signal = request ? AbortSignal.any([state.signal, request.signal]) : state.signal;
    const pending = { ...state, batch: undefined, error: undefined, warnings: undefined };
    try {
      const next = await refreshGeneration(pending, signal);
      if (!live() || signal.aborted) return null;
      const { configs } = next;
      const fresh = configs.find(row => row.id === config.id);
      if (!fresh || fresh.revision !== config.revision) {
        set(next);
        return null;
      }
      const checked = customSelection(fresh, input.target.kind === "product" ? "products" : "site", state.choice);
      if (!checked.ok) {
        set({ ...next, error: checked.error });
        return null;
      }
      set(next);
      const result = await generateCustomSuggestion(state.session, input, checked.body, signal);
      if (!live() || signal.aborted) return null;
      const pin = checked.body.model || checked.body.reasoningEffort
        ? { model: checked.model, reasoningEffort: checked.body.reasoningEffort ?? fresh.reasoningEffort } : undefined;
      set({ ...next, choice: { model: "" }, configs: configs.map(row => row.id === fresh.id ? { ...fresh, pin } : row),
        generation: (next.generation ?? 0) + 1, warnings: resultWarnings(result.custom) });
      return result;
    } catch (error) {
      if (!signal.aborted && live()) set({ ...pending, error: generationError(error, config, selection.model, input.target) });
      return null;
    }
  }
  const paused = state?.batch?.state === "paused";
  const batchSelection = state && config && customSelection(config, "products", state.choice, !!state.retired);
  async function submitBatch(tone: string, live: () => boolean, resume?: { productsApproved: boolean }) {
    if (!state || !config || state.loading || paused !== !!resume || (!resume && !batchSelection?.ok)) return;
    const { signal, session } = state;
    const valid = () => live() && !signal.aborted;
    if (!valid()) return;
    let next = state;
    try {
      next = await refreshGeneration(state);
      if (!valid()) return;
      const fresh = next.configs.find(row => row.id === config.id);
      if (!fresh || fresh.revision !== config.revision) {
        set(next);
        return;
      }
      const workspace = await fetchWorkspace(session);
      if (!valid()) return;
      const targets = batchTargets(workspace.state.products);
      const generation = (state.generation ?? 0) + 1;
      const previous = state.batch;
      let batch: BatchProgress;
      if (resume && previous) {
        if (!canResumeBatch(previous, workspace.revision, fresh.revision) || !canResumeConfig(fresh, previous)) {
          set({ ...next, batch: { ...previous, reviewedRevision: undefined }, error: generationCopy.CONFIG_UNAVAILABLE });
          return;
        }
        const result = await resumeCustomBatch(session, fresh, previous, resume.productsApproved, signal, valid,
          partial => set({ ...next, batch: partial }));
        if (!valid() || !result) return;
        batch = result;
      } else {
        const checked = customSelection(fresh, "products", state.choice, !!next.retired);
        if (!checked.ok) {
          set({ ...next, error: checked.error });
          return;
        }
        const result = await batchGenerateCustomSuggestions(session, {
          fields: ["description", "seoTitle"], maxProducts: 10, tone, language: "zh-CN",
        }, checked.body, signal);
        if (!valid()) return;
        batch = { state: result.state, targets, workspaceRevision: workspace.revision, tone,
          choice: state.choice, items: result.suggestions ?? [], createdCount: result.createdCount };
        if (result.state === "halted") {
          batch.message = haltMessage({ ...result.error, statusCode: result.statusCode }, result.causes ?? [], batch, fresh);
        } else if (result.state === "paused") {
          batch.pause = result.error?.code === "PIN_REVALIDATION_REQUIRED" ? "pin" : "consent";
        }
      }
      next = { ...next, generation, batch, warnings: undefined, retired: undefined,
        choice: batch.createdCount > 0 || batch.state === "completed" ? { model: "" } : state.choice };
      set(next);
      if (batch.state !== "halted") {
        next = await refreshGeneration(next);
        if (!valid()) return;
        const updated = next.configs.find(row => row.id === fresh.id);
        if (updated && batch.state === "completed" && batch.createdCount > 1 && fresh.revision !== updated.revision &&
            updated.baseUrl === fresh.baseUrl && updated.protocol === fresh.protocol && updated.consentCategories?.includes("products")) {
          next = { ...next, error: undefined, batch: { ...batch, message: fillTemplate(batchCopy.adopted,
            { endpointOrigin: new URL(updated.baseUrl).origin }) } };
        }
        if (updated && batch.pause && updated.revision && updated.revision > (fresh.revision ?? 0)) {
          const { id, baseUrl, protocol, credential } = updated;
          const changed = baseUrl !== fresh.baseUrl || protocol !== fresh.protocol;
          // A keyless recipient edit clears both approvals. The server reports the pin first.
          const keylessEdit = changed && credential === "keyless" && fresh.credential === "keyless";
          const renewConsent = batch.pause === "consent" ||
            (keylessEdit && !updated.consentCategories?.includes("products"));
          const candidate = { ...batch, reviewedRevision: updated.revision, renewConsent,
            reviewedRecipient: { id, baseUrl, protocol, credential } };
          if ((!changed || (keylessEdit && renewConsent)) && canResumeConfig(updated, candidate)) {
            batch = candidate;
            next = { ...next, batch, retired: undefined, error: undefined };
          }
        }
        set(next);
      }
      return batch;
    } catch (error) {
      if (valid()) set({ ...next, error: generationError(error, config, state.choice.model,
        { kind: "product", productId: "", field: "description" }) });
      return next.batch !== state.batch ? next.batch : undefined;
    }
  }
  function cancelBatch() {
    if (state && paused) set({ ...state, batch: undefined, error: undefined });
  }
  return { state, config, select, choose, selection, submit, submitBatch, cancelBatch, paused,
    batchBlocked: paused || state?.loading || !batchSelection?.ok, reload: () => state && void load(state),
    active: !!state?.selected, blocked: paused || state?.loading || !selection?.ok };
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
