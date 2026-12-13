// A1r2 F1-S1: minimal "API settings" section - provider and region shown as
// read-only text, plus the tenant "Default model" control. The model list is a
// radio group, so it never collides with the D4 generation selector's
// listbox locators on the same page.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { CustomEndpointSettings } from "./CustomEndpointSettings";
import type { CloudSession } from "./domain/cloudClient";
import {
  D4_SETTINGS_COPY as d4,
  D4_SETTINGS_UI_COPY as copy,
  accessFor,
  contextKeyOf,
  createAiSettingsClient,
  createSaveTracker,
  deriveSettingsView,
  initialSettingsState,
  pickModel,
  runLoad,
  runSave,
  settingsBodyMounted,
  trackSaving,
  type AiSettingsClient,
  type RequestToken,
  type SettingsView,
} from "./domain/defaultModelSettings";

export function DefaultModelSettingsView({
  view,
  onPick,
  onSave,
  onRetry,
}: {
  view: SettingsView;
  onPick: (modelId: string) => void;
  onSave: () => void;
  onRetry: () => void;
}) {
  const id = useId();
  const helpId = `${id}-help`;
  // D4-07B is shown once: as the alert when it is the save outcome, otherwise as the notice chip.
  const showReadOnlyChip = view.readOnly && view.kind !== "loading" && view.message !== d4.readOnly;
  return (
    <div className="default-model-settings" data-state={view.kind} style={{ display: "grid", gap: 12 }}>
      <dl style={{ display: "grid", gridTemplateColumns: "max-content 1fr", gap: "4px 12px", margin: 0 }}>
        <dt>{copy.provider}</dt>
        <dd data-testid="api-settings-provider" style={{ margin: 0 }}>{view.provider ?? "—"}</dd>
        <dt>{copy.region}</dt>
        <dd data-testid="api-settings-region" style={{ margin: 0 }}>{view.region ?? "—"}</dd>
      </dl>
      {view.kind === "loading" && <p role="status">{copy.loading}</p>}
      {view.kind === "load-failed" && (
        <div>
          <p role="alert">{d4.loadFailed}</p>
          <button type="button" onClick={onRetry}>{copy.retry}</button>
        </div>
      )}
      {showReadOnlyChip && <p className="status-chip status-neutral">{d4.readOnly}</p>}
      {view.showList && (
        <fieldset disabled={view.readOnly || view.saving} aria-describedby={helpId} style={{ border: 0, padding: 0, margin: 0 }}>
          <legend>{d4.label}</legend>
          <p id={helpId}>{d4.help}</p>
          {view.empty ? (
            <p>{copy.empty}</p>
          ) : (
            view.options.map((m) => (
              <label key={m.modelId} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input
                  type="radio"
                  name={`${id}-model`}
                  value={m.modelId}
                  checked={view.selected === m.modelId}
                  onChange={() => onPick(m.modelId)}
                />
                {m.displayName}
              </label>
            ))
          )}
        </fieldset>
      )}
      {view.showList && view.unavailableDefault && <p role="status" className="status-warning">{view.unavailableDefault}</p>}
      {view.showList && !view.readOnly && !view.empty && (
        <div>
          <button type="button" onClick={onSave} disabled={!view.canSave} aria-busy={view.saving || undefined}>
            {view.saving ? copy.saving : copy.save}
          </button>
        </div>
      )}
      {view.kind === "saved" && <p role="status">{copy.saved}</p>}
      {view.message && <p role="alert">{view.message}</p>}
    </div>
  );
}

const defaultClient = createAiSettingsClient();

export function DefaultModelSettings({
  session,
  client = defaultClient,
  onSaveTracking,
}: {
  session: CloudSession;
  client?: AiSettingsClient;
  /** Told when one save (identified by its own token) starts (true) and settles or is released on unmount (false). */
  onSaveTracking?: (token: RequestToken, inFlight: boolean) => void;
}) {
  const contextKey = contextKeyOf(session);
  const access = accessFor(session.permissions);
  const [state, setState] = useState(() => initialSettingsState(contextKey, access));
  const seqRef = useRef(0);
  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  });
  // Reports only this instance's latest save; an older save settling later stays silent.
  const tracker = useMemo(
    () => createSaveTracker((token, inFlight) => onSaveTracking?.(token, inFlight)),
    [onSaveTracking],
  );

  // Unmount or a context/access/client change invalidates every in-flight token of this
  // instance and releases its tracked save, so it can no longer keep a collapsed body mounted.
  useEffect(() => {
    const seq = seqRef;
    return () => {
      seq.current += 1;
      tracker.release();
    };
  }, [contextKey, access, client, tracker]);

  const load = useCallback(() => {
    const token: RequestToken = { contextKey, seq: ++seqRef.current };
    void runLoad(client, sessionRef.current, token, access, setState, () => seqRef.current === token.seq);
  }, [client, contextKey, access]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (state.reloadRequested) load();
  }, [state.reloadRequested, load]);

  const save = () => {
    const { pending, data } = state;
    if (!pending || !data) return;
    const token: RequestToken = { contextKey, seq: ++seqRef.current, provider: data.provider, region: data.region };
    tracker.start(token);
    void runSave(client, sessionRef.current, token, pending, setState, () => seqRef.current === token.seq).finally(() =>
      tracker.settle(token),
    );
  };

  const view = useMemo(() => deriveSettingsView(state), [state]);
  return (
    <DefaultModelSettingsView
      view={view}
      onPick={(modelId) => setState((s) => pickModel(s, modelId))}
      onSave={save}
      onRetry={load}
    />
  );
}

/**
 * Collapsed by default: nothing is requested or rendered until opened. Collapsing while
 * idle unmounts the settings, so reopening mounts fresh and re-reads the route. Only a
 * save in flight for the current context keeps them mounted (hidden) while collapsed; the
 * save is tracked by its own token, so an older save for the same context cannot clear it.
 * A context change remounts cleanly.
 */
export function ApiSettingsSection({
  session,
  client,
  defaultOpen = false,
}: {
  session: CloudSession;
  client?: AiSettingsClient;
  defaultOpen?: boolean;
}) {
  const contextKey = contextKeyOf(session);
  const [open, setOpen] = useState(defaultOpen);
  const [saving, setSaving] = useState<RequestToken | null>(null);
  const id = useId();
  const toggle = () => setOpen((v) => !v);
  const onSaveTracking = useCallback(
    (token: RequestToken, inFlight: boolean) => setSaving((cur) => trackSaving(cur, token, inFlight)),
    [],
  );
  return (
    <section className="card" aria-labelledby={`${id}-heading`} style={{ padding: 20, marginTop: 20 }}>
      <div className="card-heading">
        <h2 id={`${id}-heading`}>{copy.heading}</h2>
        <button type="button" aria-expanded={open} aria-controls={`${id}-body`} onClick={toggle}>
          {open ? copy.collapse : copy.expand}
        </button>
      </div>
      <div id={`${id}-body`} hidden={!open} style={{ marginTop: 12 }}>
        {settingsBodyMounted(open, saving, contextKey) && (
          <DefaultModelSettings key={contextKey} session={session} client={client} onSaveTracking={onSaveTracking} />
        )}
        {open && <CustomEndpointSettings key={`custom-endpoints:${contextKey}`} session={session} />}
      </div>
    </section>
  );
}
