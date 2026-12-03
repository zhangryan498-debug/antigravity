// A1r2 F1-S1: minimal "API settings" section - provider and region shown as
// read-only text, plus the tenant "Default model" control. The model list is a
// radio group (no <option>/role="option"), so it never collides with the D4
// generation selector's option locators on the same page.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { CloudApiError, type CloudSession } from "./domain/cloudClient";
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
      {view.readOnly && view.kind !== "loading" && <p className="status-chip status-neutral">{d4.readOnly}</p>}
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
}: {
  session: CloudSession;
  client?: AiSettingsClient;
}) {
  const contextKey = contextKeyOf(session);
  const access = accessFor(session.permissions);
  const [state, setState] = useState(() => initialSettingsState(contextKey, access));
  const seqRef = useRef(0);
  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  });

  const load = useCallback(() => {
    const token: RequestToken = { contextKey, seq: ++seqRef.current };
    const current = sessionRef.current;
    setState((s) => beginLoad(s, token, access));
    if (access === "none") {
      setState((s) => applyNoAccess(s, token));
      return;
    }
    const readModels = () =>
      client.readModels(current).then(
        (p) => setState((s) => applyLoaded(s, token, p)),
        () => setState((s) => applyLoadFailed(s, token)),
      );
    if (access === "read") {
      void readModels();
      return;
    }
    client.readSettings(current).then(
      (p) => setState((s) => applyLoaded(s, token, p)),
      (e: unknown) => {
        if (e instanceof CloudApiError && e.statusCode === 403) {
          const fallback = current.permissions.includes("ai:generate") ? "read" : "none";
          setState((s) => applyForbidden(s, token, fallback));
          if (fallback === "read") void readModels();
          return;
        }
        setState((s) => applyLoadFailed(s, token));
      },
    );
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
    setState((s) => beginSave(s, token));
    client.saveDefault(sessionRef.current, pending).then(
      (p) => setState((s) => applySaved(s, token, p)),
      (e: unknown) => setState((s) => applySaveFailed(s, token, e)),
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

/** Collapsed by default: nothing is requested or rendered until opened. */
export function ApiSettingsSection({ session, client }: { session: CloudSession; client?: AiSettingsClient }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <section className="card" aria-labelledby={`${id}-heading`} style={{ padding: 20, marginTop: 20 }}>
      <div className="card-heading">
        <h2 id={`${id}-heading`}>{copy.heading}</h2>
        <button type="button" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setOpen((v) => !v)}>
          {open ? copy.collapse : copy.expand}
        </button>
      </div>
      <div id={`${id}-body`} hidden={!open} style={{ marginTop: 12 }}>
        {open && <DefaultModelSettings key={contextKeyOf(session)} session={session} client={client} />}
      </div>
    </section>
  );
}
