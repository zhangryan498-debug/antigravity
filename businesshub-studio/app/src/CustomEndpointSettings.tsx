import { Icon } from "./Icon";
import { useEffect, useId, useRef, useState } from "react";
import { customSettingsClient, type CustomPolicy, type CloudSession } from "./domain/cloudClient";
import {
  CUSTOM_ENDPOINT_COPY as copy,
  connectionCopy as live,
  connectionError,
  isHeldCustomHost,
  validateBaseUrl,
  validateModelId,
  type DataCategory,
  type TestDisplay,
  PROTOCOLS,
  REASONING_EFFORTS,
  canSeeRestrictedViews,
  clearCredential,
  credentialStatusCopy,
  customEndpointAccess,
  draftFromConfig,
  emptyDraft,
  fillTemplate,
  isKeylessEligible,
  needsCredentialReentry,
  parseDailyCeiling,
  pricingCopy,
  pricingStatus,
  removeConfig,
  upsertConfig,
  validateDraft,
  type CustomConfigDraft,
  type DraftField,
  type PriceRowDraft,
  type Protocol,
  type ReasoningEffort,
  type StoredCustomConfig,
} from "./domain/customEndpoint";

export type AuditIdentityStatus = keyof typeof copy.audit.identityStatus;

/** One restricted 11a(ii) audit row: sanitized fields and opaque references only. */
export interface CustomEndpointAuditRow {
  timestamp: string;
  auditRef: string;
  configRef: string;
  userRef: string;
  operation: string;
  endpointOrigin: string;
  requestedModelId: string;
  returnedModelId: string;
  identityStatus: AuditIdentityStatus;
  outcome: string;
  failedCheck: string;
}

/** One retired keyless metadata row (Q15(b)): exactly the five C1 §10.2 fields. */
export interface RetiredConfigRow {
  configRef: string;
  ownerRef: string;
  endpointOrigin: string;
  requestedModelId: string;
  returnedModelId: string;
}

export interface EditingState {
  id?: string;
  draft: CustomConfigDraft;
  errors: Partial<Record<DraftField, string>>;
  submitted: boolean;
  reconnect?: boolean;
}

export interface CustomEndpointPanelState {
  optedIn: boolean;
  configs: StoredCustomConfig[];
  editing: EditingState | null;
  revokingId: string | null;
  revokedId: string | null;
  ceilingDraft: string;
  ceilingError: string | null;
}

export interface CustomEndpointSettingsProps {
  session: CloudSession;
  optedIn?: boolean;
  workspaceTimezone?: string;
  /** Server loopback flag (5d(ii)); off unless the server reports it. */
  allowLoopback?: boolean;
  auditRows?: readonly CustomEndpointAuditRow[];
  retiredRows?: readonly RetiredConfigRow[];
  /** Test seam: seeds panel state. */
  initialState?: Partial<CustomEndpointPanelState>;
}

function ownerNameOf(session: CloudSession): string {
  const user: object = session.user;
  return "name" in user && typeof user.name === "string" ? user.name : "";
}

function describedBy(...ids: (string | false | undefined)[]): string | undefined {
  const list = ids.filter((v): v is string => typeof v === "string" && v.length > 0);
  return list.length > 0 ? list.join(" ") : undefined;
}

/**
 * Deleting a config also drops every panel reference to it: an open edit form (with any
 * typed write-only credential), a pending revoke confirmation and a revoke receipt.
 * Edits to a different config are kept.
 */
export function deleteConfigState(s: CustomEndpointPanelState, configId: string): CustomEndpointPanelState {
  return {
    ...s,
    configs: removeConfig(s.configs, configId),
    editing: s.editing?.id === configId ? null : s.editing,
    revokingId: s.revokingId === configId ? null : s.revokingId,
    revokedId: s.revokedId === configId ? null : s.revokedId,
  };
}

/** Turning the workspace opt-in off discards hidden edit state so no typed credential survives. */
export function setOptedInState(s: CustomEndpointPanelState, optedIn: boolean): CustomEndpointPanelState {
  return optedIn ? { ...s, optedIn } : { ...s, optedIn, editing: null, revokingId: null };
}

/** Opening Edit starts from the saved values with a blank write-only credential. */
export function startEditState(s: CustomEndpointPanelState, config: StoredCustomConfig): CustomEndpointPanelState {
  return { ...s, editing: { id: config.id, draft: draftFromConfig(config), errors: {}, submitted: false }, revokedId: null };
}

/**
 * Applies a draft edit. When a base URL or protocol edit leaves validated opted-in loopback, a
 * stale keyless choice is dropped, so it is never silently re-applied on return to loopback.
 */
export function editDraftState(
  s: CustomEndpointPanelState,
  change: Partial<CustomConfigDraft>,
  allowLoopback: boolean,
): CustomEndpointPanelState {
  if (!s.editing) return s;
  let draft = { ...s.editing.draft, ...change };
  const destinationEdit = "baseUrl" in change || "protocol" in change;
  if (destinationEdit) {
    draft = { ...draft, apiKey: "" };
    const old = s.configs.find(c => c.id === s.editing?.id);
    if (needsCredentialReentry(old, draft)) draft = { ...draft, presetModels: [], prices: [] };
  }
  if (draft.keyless && destinationEdit && !isKeylessEligible(draft.baseUrl, draft.protocol, allowLoopback)) {
    draft = { ...draft, keyless: false };
  }
  let errors = s.editing.errors;
  if (s.editing.submitted) {
    const r = validateDraft(draft, { configs: s.configs, editingId: s.editing.id, allowLoopback });
    errors = r.ok ? {} : r.errors;
  }
  return { ...s, editing: { ...s.editing, draft, errors } };
}

/**
 * Saves the open form. A no-op once the form is gone (for example dropped by a confirmed revoke),
 * so a stale submit cannot restore a credential. A successful save clears that config's revoke
 * receipt and pending revoke, so a fresh save never coexists with the old receipt.
 */
export function saveState(s: CustomEndpointPanelState, allowLoopback: boolean, newId: () => string): CustomEndpointPanelState {
  if (!s.editing) return s;
  const result = validateDraft(s.editing.draft, { configs: s.configs, editingId: s.editing.id, allowLoopback });
  const draft = clearCredential(s.editing.draft);
  if (!result.ok) return { ...s, editing: { ...s.editing, draft, errors: result.errors, submitted: true } };
  const configId = s.editing.id ?? newId();
  return {
    ...s,
    configs: upsertConfig(s.configs, result.config, configId),
    editing: null,
    revokingId: s.revokingId === configId ? null : s.revokingId,
    revokedId: s.revokedId === configId ? null : s.revokedId,
  };
}

/**
 * Confirmed revoke (§2.4): the config's credential becomes "none". If that config is open in the
 * editor, the editor and any typed replacement key are discarded. Edits to another config or a
 * new-config draft are kept.
 */
export function revokeConfirmState(s: CustomEndpointPanelState, configId: string): CustomEndpointPanelState {
  return {
    ...s,
    configs: s.configs.map((c) => (c.id === configId ? { ...c, credential: "none" } : c)),
    editing: s.editing?.id === configId ? null : s.editing,
    revokingId: s.revokingId === configId ? null : s.revokingId,
    revokedId: configId,
  };
}

export function CustomEndpointSettings({
  session,
  optedIn = false,
  workspaceTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  allowLoopback = false,
  auditRows = [],
  retiredRows = [],
  initialState,
}: CustomEndpointSettingsProps) {
  const id = useId();
  const [state, setState] = useState<CustomEndpointPanelState>(() => ({
    optedIn,
    configs: [],
    editing: null,
    revokingId: null,
    revokedId: null,
    ceilingDraft: "",
    ceilingError: null,
    ...initialState,
  }));
  const access = customEndpointAccess(session.permissions, state.optedIn);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<string[]>([]);
  const [policy, setPolicy] = useState<CustomPolicy>({ enabled: false, timezone: null, ceilingMicros: null });
  const [audit, setAudit] = useState<CustomEndpointAuditRow[]>([]);
  const [reload, setReload] = useState(0);
  const [ready, setReady] = useState(false);
  const active = useRef<AbortController | null>(null);
  const locked = useRef(false);
  const { token, permissions, tenant, user } = session;
  const canGenerate = permissions.includes("ai:generate");
  const restricted = canSeeRestrictedViews(permissions);
  const identity = JSON.stringify([tenant.id, user.id, canGenerate, restricted]);
  const current = useRef(session);
  useEffect(() => { current.current = session; });
  useEffect(() => {
    if (!canGenerate && !restricted) return;
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    const client = customSettingsClient(current.current, signal);
    locked.current = true;
    setBusy(true);
    setReady(false);
    setError("");
    setReceipt([]);
    setState(s => ({ ...setOptedInState(s, false), configs: [], ceilingDraft: "", ceilingError: null }));
    setAudit([]);
    async function load() {
      const next = await client.policy();
      const [configs, rows] = await Promise.all([client.list(next.enabled), restricted ? client.audit() : []]);
      signal.throwIfAborted();
      setPolicy(next);
      setState(s => ({ ...s, configs, optedIn: next.enabled,
        ceilingDraft: next.ceilingMicros == null ? "" : String(next.ceilingMicros / 1e6) }));
      setAudit(rows.map(row => ({
        auditRef: row.audit_ref, configRef: row.config_ref, endpointOrigin: row.endpoint_origin ?? "",
        requestedModelId: row.requested_id ?? "", returnedModelId: row.returned_id ?? "",
        identityStatus: row.returned_id && row.requested_id === row.returned_id ? "verified"
          : row.identity_status === "unverified model identity" ? "unverified"
          : row.identity_status === "invalid" ? "invalid" : "notApplicable",
        failedCheck: row.failed_check ?? "", userRef: "", timestamp: "", outcome: "", operation: "",
      })));
      setReady(true);
    }
    void load().catch(e => {
      if (!signal.aborted) setError(connectionError(e));
    }).finally(() => {
      if (!signal.aborted) { locked.current = false; setBusy(false); }
    });
    return () => controller.abort();
  }, [identity, token, canGenerate, restricted, reload]);

  if (access === "none") return null;
  const ownerName = ownerNameOf(session);
  const headingId = `${id}-heading`;
  const patch = (next: Partial<CustomEndpointPanelState>) => setState(s => ({ ...s, ...next }));
  const editDraft = (change: Partial<CustomConfigDraft>) => setState(s => editDraftState(s, change, allowLoopback));
  const startAdd = () => patch({ editing: { draft: emptyDraft(), errors: {}, submitted: false }, revokedId: null });
  const startEdit = (config: StoredCustomConfig) => setState(s => startEditState(s, config));
  const cancelEdit = () => patch({ editing: null });

  const run: RunAction = async (action, model) => {
    const signal = active.current?.signal;
    if (!ready || !signal || signal.aborted || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setReceipt([]);
    try {
      const apply = await action(customSettingsClient(session, signal));
      signal.throwIfAborted();
      apply();
    } catch (e) {
      if (!signal.aborted) setError(connectionError(e, model !== undefined, model));
    } finally {
      if (!signal.aborted) { locked.current = false; setBusy(false); }
    }
  };

  const save = () => {
    const edit = state.editing;
    if (!edit) return;
    const result = validateDraft(edit.draft, { configs: state.configs, editingId: edit.id, allowLoopback });
    patch({ editing: { ...edit, draft: clearCredential(edit.draft), submitted: true, errors: result.ok ? {} : result.errors } });
    if (!result.ok) return;
    const old = state.configs.find(c => c.id === edit.id);
    if (edit.id && !old) return;
    void run(async client => {
      let saved;
      try {
        saved = await client.save(result, old, edit.reconnect);
      } catch (e) {
        if ((e as { code?: string })?.code !== "POST_COMMIT_SYNC_FAILED") throw e;
        return () => {
          setError(connectionError(e));
          setState(s => old ? deleteConfigState(s, old.id) : { ...s, editing: null });
        };
      }
      const { config, message, summary } = saved;
      return () => {
        setState(s => ({ ...s, configs: upsertConfig(s.configs, config, config.id),
          editing: null, revokingId: null, revokedId: null }));
        setReceipt([message, summary].filter(Boolean));
      };
    });
  };

  const revoke = (config: StoredCustomConfig) => run(async client => {
    await client.revoke(config);
    return () => {
      setState(s => deleteConfigState(s, config.id));
      setReceipt([copy.revoke.receipt]);
    };
  });

  const updatePolicy = (enabled: boolean, ceilingMicros = policy.ceilingMicros) => run(async client => {
    const next = await client.updatePolicy({ enabled, ceilingMicros, timezone: policy.timezone ?? workspaceTimezone });
    const configs = next.enabled === state.optedIn ? state.configs : await client.list(next.enabled);
    return () => {
      setPolicy(next);
      setState(s => ({ ...setOptedInState(s, next.enabled), configs, ceilingError: null,
        ceilingDraft: next.ceilingMicros == null ? "" : String(next.ceilingMicros / 1e6) }));
    };
  });

  const saveCeiling = () => {
    const r = parseDailyCeiling(state.ceilingDraft);
    if (!r.ok) return patch({ ceilingError: r.error });
    const micros = r.value === null ? null : Math.round(r.value * 1e6);
    if (micros !== null && (!Number.isSafeInteger(micros) || micros <= 0 || micros / 1e6 !== r.value)) {
      return patch({ ceilingError: copy.errors.amountInvalid });
    }
    void updatePolicy(state.optedIn, micros);
  };

  const ceilingId = `${id}-ceiling`;
  const ceilingHelperId = `${id}-ceiling-helper`;
  const ceilingErrorId = `${id}-ceiling-error`;

  return (
    <section className="custom-endpoints" aria-labelledby={headingId}>
      <h3 id={headingId}>{copy.panel.heading}</h3>

      {error && <div role="alert"><Icon name="alert" size={14} />{error} <button type="button" onClick={() => setReload(n => n + 1)}>{live.reload}</button></div>}
      {receipt.map(line => <p key={line} role="status"><Icon name="check" size={14} />{line}</p>)}
      <fieldset disabled={busy || !ready} aria-busy={busy} aria-labelledby={headingId}
        className="custom-endpoints__controls">
      {access === "manage" && (
        <div className="custom-endpoints__field">
          <label>
            <input
              type="checkbox"
              checked={state.optedIn}
              aria-describedby={`${id}-optin-helper`}
              onChange={(e) => {
                const checked = e.target.checked;
                void updatePolicy(checked);
              }}
            />{" "}
            {copy.optIn.toggleLabel}
          </label>
          <p id={`${id}-optin-helper`} className="custom-endpoints__helper">
            {copy.optIn.toggleHelper}
          </p>
          <p role="status"><Icon name={state.optedIn ? "check" : "pause"} size={14} />{state.optedIn ? copy.optIn.enabledStatus : copy.optIn.disabledStatus}</p>
        </div>
      )}

      {access === "disabled" && <p role="status"><Icon name="help" size={14} />{copy.optIn.disabledMemberView}</p>}

      {state.optedIn && session.permissions.includes("ai:generate") && (
        <div className="custom-endpoints__configs">
          <div>
            <button type="button" onClick={startAdd} disabled={state.editing !== null}>
              {copy.actions.addConfig}
            </button>
          </div>
          {state.configs.length === 0 && state.editing === null && <p>{copy.panel.empty}</p>}
          {state.configs.length > 0 && (
            <ul className="custom-endpoints__list">
              {state.configs.map((config) => (
                <ConfigCard
                  key={config.id + "/" + config.revision}
                  session={session}
                  run={run}
                  onConsent={consentCategories => setState(s => ({ ...s,
                    configs: s.configs.map(c => c.id === config.id && c.revision === config.revision
                      ? { ...c, consentCategories } : c),
                  }))}
                  config={config}
                  ownerName={ownerName}
                  revoking={state.revokingId === config.id}
                  revoked={state.revokedId === config.id}
                  onEdit={() => startEdit(config)}
                  onDelete={() => patch({ revokingId: config.id })}
                  onRevokeStart={() => patch({ revokingId: config.id, revokedId: null })}
                  onRevokeConfirm={() => revoke(config)}
                  onRevokeCancel={() => patch({ revokingId: null })}
                />
              ))}
            </ul>
          )}
          {state.editing && (
            <ConfigForm
              idPrefix={`${id}-form`}
              editing={state.editing}
              existing={state.configs.find((c) => c.id === state.editing?.id)}
              allowLoopback={allowLoopback}
              onChange={editDraft}
              onReconnect={reconnect => state.editing && patch({ editing: { ...state.editing, reconnect } })}
              onSave={save}
              onCancel={cancelEdit}
            />
          )}
        </div>
      )}

      {restricted && (
        <form
          className="custom-endpoints__field"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            saveCeiling();
          }}
        >
          <label htmlFor={ceilingId}>{copy.ceiling.label}</label>
          <input
            id={ceilingId}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={state.ceilingDraft}
            aria-invalid={state.ceilingError ? true : undefined}
            aria-describedby={describedBy(ceilingHelperId, state.ceilingError !== null && ceilingErrorId)}
            onChange={(e) => patch({ ceilingDraft: e.target.value, ceilingError: null })}
          />
          <p id={ceilingHelperId} className="custom-endpoints__helper">
            {fillTemplate(copy.ceiling.helper, { workspaceTimezone: policy.timezone ?? workspaceTimezone })}
          </p>
          {state.ceilingError && (
            <p id={ceilingErrorId} className="custom-endpoints__error" role="alert">
              <Icon name="alert" size={14} />{state.ceilingError}
            </p>
          )}
          <div className="custom-endpoints__actions">
            <button type="submit">{copy.actions.saveCeiling}</button>
            <button type="button" onClick={() => void updatePolicy(state.optedIn, null)}>
              {copy.actions.clearCeiling}
            </button>
          </div>
        </form>
      )}

      {restricted && <AuditTable rows={ready ? audit : auditRows} />}
      {restricted && <RetiredTable rows={retiredRows} />}
      </fieldset>
    </section>
  );
}

type RunAction = (action: (client: ReturnType<typeof customSettingsClient>) => Promise<() => void>, model?: string) => Promise<void>;

function ConfigCard(props: {
  session: CloudSession;
  run: RunAction;
  onConsent: (categories: string[]) => void;
  config: StoredCustomConfig;
  ownerName: string;
  revoking: boolean;
  revoked: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onRevokeStart: () => void;
  onRevokeConfirm: () => void;
  onRevokeCancel: () => void;
}) {
  const { config } = props;
  return (
    <li className="custom-endpoints__card">
      <h4>{config.configName}</h4>
      <p><Icon name="help" size={14} />{fillTemplate(copy.ownership.privateBadge, { ownerName: props.ownerName })}</p>
      <p><Icon name={config.credential === "none" ? "alert" : config.credential === "keyless" ? "circle" : "check"} size={14} />{credentialStatusCopy(config.credential)}</p>
      {config.prices.length > 0 && (
        <ul>
          {config.prices.map((row) => {
            const status = pricingStatus(row);
            return (
              <li key={row.model}>
                <Icon name={status === "unpriced" ? "alert" : "check"} size={14} />
                {row.model}{copy.pricing.badgeSeparator}{pricingCopy(status).badge}
              </li>
            );
          })}
        </ul>
      )}
      <div className="custom-endpoints__actions">
        <button type="button" onClick={props.onEdit}>
          {copy.actions.editConfig}
        </button>
        <button type="button" onClick={props.onDelete}>
          {copy.actions.deleteConfig}
        </button>
        {config.credential === "configured" && !props.revoking && (
          <button type="button" onClick={props.onRevokeStart}>
            {copy.actions.revokeCredential}
          </button>
        )}
      </div>
      {config.revision && <ConnectionActions session={props.session} config={config} run={props.run} onConsent={props.onConsent} />}
      {props.revoking && (
        <div role="alertdialog" aria-label={copy.actions.revokeCredential}>
          <p>{copy.revoke.confirm}</p>
          <div className="custom-endpoints__actions">
            <button type="button" onClick={props.onRevokeConfirm}>
              {copy.actions.revokeCredential}
            </button>
            <button type="button" onClick={props.onRevokeCancel}>
              {copy.actions.cancel}
            </button>
          </div>
        </div>
      )}
      {props.revoked && <p role="status"><Icon name="check" size={14} />{copy.revoke.receipt}</p>}
    </li>
  );
}

function ConnectionActions({ session, config, run, onConsent }: {
  session: CloudSession;
  config: StoredCustomConfig;
  run: RunAction;
  onConsent: (categories: string[]) => void;
}) {
  const listId = useId();
  const heldId = listId + "-held";
  const [category, setCategory] = useState<DataCategory | null>(null);
  const [approved, setApproved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [model, setModel] = useState(config.defaultModelId ?? "");
  const [result, setResult] = useState<TestDisplay | null>(null);
  const [readError, setReadError] = useState("");
  const pending = useRef<AbortController | null>(null);
  const destination = validateBaseUrl(typeof config.baseUrl === "string" ? config.baseUrl : "", config.protocol, true);
  const held = !destination.ok || config.inactive || isHeldCustomHost(config.baseUrl);
  const latest = useRef({ session, config });
  useEffect(() => { latest.current = { session, config }; });
  const checked = validateModelId(model, config.protocol);
  const consent = config.consentCategories ?? [];

  useEffect(() => {
    setResult(null);
    setReadError("");
    if (held) return;
    // The server owns the original expiry across reloads and non-retiring edits.
    function restore() {
      pending.current?.abort();
      const request = new AbortController();
      pending.current = request;
      const { session, config } = latest.current;
      void customSettingsClient(session, request.signal).last(config).then(last => {
        if (!request.signal.aborted) {
          setReadError("");
          setResult(previous => {
            if (previous?.expiresAt && last?.expiresAt === previous.expiresAt) {
              const expires = Math.min(previous.expires, last.expires);
              return expires > Date.now() ? { ...last, expires } : null;
            }
            return last && last.expires > Date.now() ? last : null;
          });
        }
      }).catch(e => {
        if (!request.signal.aborted) setReadError(connectionError(e, true));
      });
    }
    restore();
    window.addEventListener("focus", restore);
    return () => {
      window.removeEventListener("focus", restore);
      pending.current?.abort();
    };
  }, [session.tenant.id, session.user.id, session.token, config.id, config.revision, held]);

  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setResult(null), Math.max(0, result.expires - Date.now()));
    return () => window.clearTimeout(timer);
  }, [result]);

  if (!destination.ok) return <p role="alert"><Icon name="alert" size={14} />{destination.error}</p>;
  const endpointOrigin = new URL(destination.value).origin;

  function confirmTest() {
    if (!testing || held || !checked.ok) return;
    setTesting(false);
    pending.current?.abort();
    void run(async client => {
      try {
        const display = await client.test(config, checked.value, testing);
        return () => {
          pending.current?.abort();
          setReadError("");
          setResult(display);
        };
      } catch (e) {
        const code = (e as { code?: string })?.code;
        if (code === "TEST_RATE_LIMITED" || code === "PERMISSION_DENIED" || code === "CONFIG_UNAVAILABLE" ||
            code === "INVALID_AI_CONTEXT" || code === "VALIDATION_FAILED") throw e;
        const display = { warning: true, message: connectionError(e, true, checked.value), expires: Date.now() + 86400000 };
        return () => {
          pending.current?.abort();
          setReadError("");
          setResult(display);
        };
      }
    }, checked.value);
  }

  return (
    <div className="custom-endpoints__field">
      {held && (
        <div role="status" id={heldId}>
          <strong className="status-chip status-neutral"><Icon name="pause" size={14} />{live.inactive}</strong>
          <p>{live.holdHelp}</p>
          <p>{live.blocked}</p>
        </div>
      )}
      <button type="button" disabled={held} aria-describedby={held ? heldId : undefined}
        aria-expanded={testing} onClick={() => setTesting(true)}>{live.test}</button>
      {testing && !held && (
        <fieldset className="custom-endpoints__field">
          <legend>{live.test}</legend>
          {!config.defaultModelId && <p>{live.prompt}</p>}
          <label>{live.pick}
            <input list={listId} autoComplete="off" value={model} onChange={e => setModel(e.target.value)} />
          </label>
          <datalist id={listId}>{config.presetModels.map(m => <option key={m} value={m} />)}</datalist>
          {!checked.ok && <p role="status"><Icon name="alert" size={14} />{model.trim() ? checked.error : live.missing}</p>}
          <p>{fillTemplate(live.notice, { endpointOrigin })}</p>
          {config.credential === "keyless" && <p>{live.keyless}</p>}
          <p>{live.helper}</p>
          <div className="custom-endpoints__actions">
            <button type="button" disabled={!checked.ok} onClick={confirmTest}>{live.send}</button>
            <button type="button" onClick={() => { setTesting(false); setModel(config.defaultModelId ?? ""); }}>{copy.actions.cancel}</button>
          </div>
        </fieldset>
      )}
      {readError && <p role="alert"><Icon name="alert" size={14} />{readError}</p>}
      {!held && <div role="status">
        <Icon name={!result ? "clock" : result.warning ? "alert" : "check"} size={14} />
        {result?.warning ? <strong className="custom-endpoints__notice">{result.message}</strong> : result?.message ?? live.expired}
        {result?.usage && <p>{result.usage}</p>}
        {result && <p>{live.lifetime}</p>}
      </div>}
      <details>
        <summary>{live.disclosure}</summary>
        {(["products", "site"] as const).map(kind => (
          <label key={kind} className="custom-endpoints__category">
            <input type="checkbox" disabled={consent.includes(kind)} checked={consent.includes(kind) || category === kind}
              onChange={e => { setApproved(false); setCategory(e.target.checked ? kind : null); }} /> {live[kind]}
          </label>
        ))}
        <p>{live.excluded}</p>
        <p>{live.boundary}</p>
        {category && !consent.includes(category) && (
          <fieldset>
            <legend>{live.consent}</legend>
            <p>{fillTemplate(live.summary, { endpointOrigin, protocol: config.protocol })}</p>
            <label>
              <input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)} />{" "}
              {fillTemplate(live.approve, { endpointOrigin })}
            </label>
            <button type="button" disabled={!approved} onClick={() => {
              if (!approved) return;
              setApproved(false);
              void run(async client => {
                const categories = await client.consent(config, category);
                return () => { onConsent(categories); setCategory(null); };
              });
            }}>{live.confirm}</button>
            <button type="button" onClick={() => { setApproved(false); setCategory(null); }}>{copy.actions.cancel}</button>
          </fieldset>
        )}
      </details>
    </div>
  );
}

function FieldError({ id, error }: { id: string; error?: string }) {
  if (!error) return null;
  return (
    <p id={id} className="custom-endpoints__error" role="alert">
      <Icon name="alert" size={14} />{error}
    </p>
  );
}

function ConfigForm(props: {
  idPrefix: string;
  editing: EditingState;
  existing: StoredCustomConfig | undefined;
  allowLoopback: boolean;
  onChange: (change: Partial<CustomConfigDraft>) => void;
  onReconnect: (checked: boolean) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { idPrefix: p, editing, onChange } = props;
  const { draft, errors } = editing;
  const keylessEligible = isKeylessEligible(draft.baseUrl, draft.protocol, props.allowLoopback);
  const f = copy.form;
  const errId = (field: DraftField) => `${p}-${field}-error`;
  const invalid = (field: DraftField) => (errors[field] ? true : undefined);
  const setPrice = (index: number, change: Partial<PriceRowDraft>) =>
    onChange({ prices: draft.prices.map((row, i) => (i === index ? { ...row, ...change } : row)) });
  const hasErrors = editing.submitted && Object.keys(errors).length > 0;

  return (
    <form
      className="custom-endpoints__form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        props.onSave();
      }}
    >
      {hasErrors && (
        <p className="custom-endpoints__error" role="alert">
          <Icon name="alert" size={14} />{copy.errors.formInvalid}
        </p>
      )}

      <div className="custom-endpoints__field">
        <label htmlFor={`${p}-name`}>{f.configNameLabel}</label>
        <input
          id={`${p}-name`}
          type="text"
          autoComplete="off"
          value={draft.configName}
          aria-invalid={invalid("configName")}
          aria-describedby={describedBy(`${p}-name-helper`, errors.configName && errId("configName"))}
          onChange={(e) => onChange({ configName: e.target.value })}
        />
        <p id={`${p}-name-helper`} className="custom-endpoints__helper">
          {f.configNameHelper} {f.whitespaceNote}
        </p>
        <FieldError id={errId("configName")} error={errors.configName} />
      </div>

      <div className="custom-endpoints__field">
        <label htmlFor={`${p}-protocol`}>{f.protocolLabel}</label>
        <select
          id={`${p}-protocol`}
          value={draft.protocol}
          aria-describedby={`${p}-protocol-helper`}
          onChange={(e) => onChange({ protocol: e.target.value as Protocol })}
        >
          {PROTOCOLS.map((protocol) => (
            <option key={protocol} value={protocol}>
              {f.protocolOptions[protocol]}
            </option>
          ))}
        </select>
        <p id={`${p}-protocol-helper`} className="custom-endpoints__helper">
          {f.protocolHelpers[draft.protocol]}
        </p>
      </div>

      <div className="custom-endpoints__field">
        <label htmlFor={`${p}-base-url`}>{f.baseUrlLabel}</label>
        <input
          id={`${p}-base-url`}
          type="url"
          autoComplete="off"
          placeholder={f.baseUrlPlaceholder}
          value={draft.baseUrl}
          aria-invalid={invalid("baseUrl")}
          aria-describedby={describedBy(`${p}-base-url-helper`, errors.baseUrl && errId("baseUrl"))}
          onChange={(e) => onChange({ baseUrl: e.target.value })}
        />
        <p id={`${p}-base-url-helper`} className="custom-endpoints__helper">
          {f.baseUrlHelper}
        </p>
        {props.allowLoopback && <p className="custom-endpoints__helper">{f.loopbackHelper}</p>}
        <FieldError id={errId("baseUrl")} error={errors.baseUrl} />
      </div>

      {needsCredentialReentry(props.existing, draft) && (
        <p className="custom-endpoints__notice" role="status">
          <Icon name="alert" size={14} />{f.credentialReentry}
        </p>
      )}

      <div className="custom-endpoints__field">
        <label htmlFor={`${p}-api-key`}>{f.apiKeyLabel}</label>
        <input
          id={`${p}-api-key`}
          type="password"
          autoComplete="new-password"
          spellCheck={false}
          value={draft.apiKey}
          disabled={keylessEligible && draft.keyless}
          aria-invalid={invalid("apiKey")}
          aria-describedby={describedBy(`${p}-api-key-helper`, errors.apiKey && errId("apiKey"))}
          onChange={(e) => onChange({ apiKey: e.target.value })}
        />
        <p id={`${p}-api-key-helper`} className="custom-endpoints__helper">
          {f.apiKeyHelper} {copy.ownership.keyPrivacyHelper}
        </p>
        {keylessEligible && (
          <label>
            <input type="checkbox" checked={draft.keyless} onChange={(e) => onChange({ keyless: e.target.checked, apiKey: "" })} />{" "}
            {f.keylessCheckbox}
          </label>
        )}
        <FieldError id={errId("apiKey")} error={errors.apiKey} />
      </div>

      <div className="custom-endpoints__field">
        <label htmlFor={`${p}-default-model`}>{f.defaultModelLabel}</label>
        <input
          id={`${p}-default-model`}
          type="text"
          autoComplete="off"
          value={draft.defaultModelId}
          aria-invalid={invalid("defaultModelId")}
          aria-describedby={describedBy(`${p}-default-model-helper`, errors.defaultModelId && errId("defaultModelId"))}
          onChange={(e) => onChange({ defaultModelId: e.target.value })}
        />
        <p id={`${p}-default-model-helper`} className="custom-endpoints__helper">
          {f.defaultModelHelper}
        </p>
        <FieldError id={errId("defaultModelId")} error={errors.defaultModelId} />
      </div>

      <fieldset className="custom-endpoints__field" aria-describedby={describedBy(`${p}-presets-helper`, errors.presetModels && errId("presetModels"))}>
        <legend>{f.presetLabel}</legend>
        <p id={`${p}-presets-helper`} className="custom-endpoints__helper">
          {f.presetHelper}
        </p>
        <ul>
          {draft.presetModels.map((model, index) => (
            <li key={index} className="custom-endpoints__row">
              <input
                type="text"
                autoComplete="off"
                aria-label={f.presetLabel}
                value={model}
                aria-invalid={invalid("presetModels")}
                onChange={(e) =>
                  onChange({ presetModels: draft.presetModels.map((m, i) => (i === index ? e.target.value : m)) })
                }
              />
              <button type="button" onClick={() => onChange({ presetModels: draft.presetModels.filter((_, i) => i !== index) })}>
                {copy.actions.removePreset}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => onChange({ presetModels: [...draft.presetModels, ""] })}>
          {copy.actions.addPreset}
        </button>
        <FieldError id={errId("presetModels")} error={errors.presetModels} />
      </fieldset>

      <div className="custom-endpoints__field">
        <label>
          <input
            type="checkbox"
            checked={draft.supportsReasoningEffort}
            aria-describedby={`${p}-reasoning-helper`}
            onChange={(e) =>
              onChange({
                supportsReasoningEffort: e.target.checked,
                reasoningEffort: e.target.checked ? draft.reasoningEffort || "medium" : "",
              })
            }
          />{" "}
          {f.reasoningToggleLabel}
        </label>
        <p id={`${p}-reasoning-helper`} className="custom-endpoints__helper">
          {f.reasoningToggleHelper}
        </p>
        {draft.supportsReasoningEffort && (
          <>
            <label htmlFor={`${p}-reasoning`}>{f.reasoningEffortLabel}</label>
            <select
              id={`${p}-reasoning`}
              value={draft.reasoningEffort || "medium"}
              onChange={(e) => onChange({ reasoningEffort: e.target.value as ReasoningEffort })}
            >
              {REASONING_EFFORTS.map((effort) => (
                <option key={effort} value={effort}>
                  {f.reasoningEffortOptions[effort]}
                </option>
              ))}
            </select>
          </>
        )}
      </div>

      <div className="custom-endpoints__field">
        <table className="custom-endpoints__prices" aria-describedby={describedBy(`${p}-prices-helper`, errors.prices && errId("prices"))}>
          <caption>{f.priceLabel}</caption>
          <thead>
            <tr>
              <th scope="col">{f.priceColumns.model}</th>
              <th scope="col">{f.priceColumns.input}</th>
              <th scope="col">{f.priceColumns.output}</th>
            </tr>
          </thead>
          <tbody>
            {draft.prices.map((row, index) => (
              <tr key={index}>
                <td>
                  <input
                    type="text"
                    autoComplete="off"
                    aria-label={f.priceColumns.model}
                    value={row.model}
                    aria-invalid={invalid("prices")}
                    onChange={(e) => setPrice(index, { model: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={f.priceColumns.input}
                    value={row.inputUsdPerMillion}
                    aria-invalid={invalid("prices")}
                    onChange={(e) => setPrice(index, { inputUsdPerMillion: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={f.priceColumns.output}
                    value={row.outputUsdPerMillion}
                    aria-invalid={invalid("prices")}
                    onChange={(e) => setPrice(index, { outputUsdPerMillion: e.target.value })}
                  />
                  <button type="button" onClick={() => onChange({ prices: draft.prices.filter((_, i) => i !== index) })}>
                    {copy.actions.removePriceRow}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p id={`${p}-prices-helper`} className="custom-endpoints__helper">
          {f.priceHelper}
        </p>
        <button
          type="button"
          onClick={() => onChange({ prices: [...draft.prices, { model: "", inputUsdPerMillion: "", outputUsdPerMillion: "" }] })}
        >
          {copy.actions.addPriceRow}
        </button>
        <FieldError id={errId("prices")} error={errors.prices} />
      </div>

      {props.existing && !isHeldCustomHost(draft.baseUrl) && (
        <label><input type="checkbox" checked={!!editing.reconnect}
          onChange={e => props.onReconnect(e.target.checked)} /> {live.reconnect}</label>
      )}
      {!isHeldCustomHost(draft.baseUrl) && (!props.existing || editing.reconnect || draft.apiKey ||
        needsCredentialReentry(props.existing, draft) || draft.keyless !== (props.existing.credential === "keyless")) &&
        <p className="custom-endpoints__helper">{f.connectionDisclosure}</p>}
      <div className="custom-endpoints__actions">
        <button type="submit">{copy.actions.saveConfig}</button>
        <button type="button" onClick={props.onCancel}>
          {copy.actions.cancel}
        </button>
      </div>
    </form>
  );
}

function AuditTable({ rows }: { rows: readonly CustomEndpointAuditRow[] }) {
  const a = copy.audit;
  return (
    <div className="custom-endpoints__field">
      <h4>{a.heading}</h4>
      <p className="custom-endpoints__helper">{a.notice}</p>
      {rows.length === 0 ? (
        <p>{a.empty}</p>
      ) : (
        <div className="custom-endpoints__scroll">
          <table>
            <thead>
              <tr>
                {a.columns.map((column) => (
                  <th key={column} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.auditRef}>
                  <td>{row.timestamp}</td>
                  <td>{row.auditRef}</td>
                  <td>{row.configRef}</td>
                  <td>{row.userRef}</td>
                  <td>{row.operation}</td>
                  <td>{row.endpointOrigin}</td>
                  <td>{row.requestedModelId}</td>
                  <td>{row.returnedModelId}</td>
                  <td>{a.identityStatus[row.identityStatus]}</td>
                  <td>{row.outcome}</td>
                  <td>{row.failedCheck}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function RetiredTable({ rows }: { rows: readonly RetiredConfigRow[] }) {
  const r = copy.retired;
  return (
    <div className="custom-endpoints__field">
      <h4>{r.heading}</h4>
      <p className="custom-endpoints__helper">{r.banner}</p>
      {rows.length === 0 ? (
        <p>{r.empty}</p>
      ) : (
        <div className="custom-endpoints__scroll">
          <table>
            <thead>
              <tr>
                {r.columns.map((column) => (
                  <th key={column} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.configRef}>
                  <td>{row.configRef}</td>
                  <td>{row.ownerRef}</td>
                  <td>{row.endpointOrigin}</td>
                  <td>{row.requestedModelId}</td>
                  <td>{row.returnedModelId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
