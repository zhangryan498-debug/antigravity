// Sweep #11 S11-F1 Slice 2: private custom endpoint settings panel inside ApiSettingsSection.
// Strictly local: no network call and no browser storage on open, typing, render or any
// form interaction here. Live S-2 model listing and S-10 Test are S11-F2. Every visible
// string comes from CUSTOM_ENDPOINT_COPY (canonical S11-C1 @ d168fc37).
import { useId, useRef, useState } from "react";
import type { CloudSession } from "./domain/cloudClient";
import {
  CUSTOM_ENDPOINT_COPY as copy,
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
  /** Workspace opt-in state as last read; tenant:manage toggles it locally until S11-F2 wires the route. */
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
  const nextId = useRef(0);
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
  if (access === "none") return null;
  const restricted = canSeeRestrictedViews(session.permissions);
  const ownerName = ownerNameOf(session);
  const headingId = `${id}-heading`;

  const patch = (next: Partial<CustomEndpointPanelState>) => setState((s) => ({ ...s, ...next }));

  const editDraft = (change: Partial<CustomConfigDraft>) => setState((s) => editDraftState(s, change, allowLoopback));

  const startAdd = () => patch({ editing: { draft: emptyDraft(), errors: {}, submitted: false }, revokedId: null });
  const startEdit = (config: StoredCustomConfig) => setState((s) => startEditState(s, config));
  const cancelEdit = () => patch({ editing: null });

  const newConfigId = () => {
    nextId.current += 1;
    return `${id}-config-${nextId.current}`;
  };
  const save = () => setState((s) => saveState(s, allowLoopback, newConfigId));

  const revoke = (configId: string) => setState((s) => revokeConfirmState(s, configId));

  const saveCeiling = () => {
    const r = parseDailyCeiling(state.ceilingDraft);
    patch({ ceilingError: r.ok ? null : r.error });
  };

  const ceilingId = `${id}-ceiling`;
  const ceilingHelperId = `${id}-ceiling-helper`;
  const ceilingErrorId = `${id}-ceiling-error`;

  return (
    <section className="custom-endpoints" aria-labelledby={headingId}>
      <h3 id={headingId}>{copy.panel.heading}</h3>

      {access === "manage" && (
        <div className="custom-endpoints__field">
          <label>
            <input
              type="checkbox"
              checked={state.optedIn}
              aria-describedby={`${id}-optin-helper`}
              onChange={(e) => {
                const checked = e.target.checked;
                setState((s) => setOptedInState(s, checked));
              }}
            />{" "}
            {copy.optIn.toggleLabel}
          </label>
          <p id={`${id}-optin-helper`} className="custom-endpoints__helper">
            {copy.optIn.toggleHelper}
          </p>
          <p role="status">{state.optedIn ? copy.optIn.enabledStatus : copy.optIn.disabledStatus}</p>
        </div>
      )}

      {access === "disabled" && <p role="status">{copy.optIn.disabledMemberView}</p>}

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
                  key={config.id}
                  config={config}
                  ownerName={ownerName}
                  revoking={state.revokingId === config.id}
                  revoked={state.revokedId === config.id}
                  onEdit={() => startEdit(config)}
                  onDelete={() => setState((s) => deleteConfigState(s, config.id))}
                  onRevokeStart={() => patch({ revokingId: config.id, revokedId: null })}
                  onRevokeConfirm={() => revoke(config.id)}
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
            {fillTemplate(copy.ceiling.helper, { workspaceTimezone })}
          </p>
          {state.ceilingError && (
            <p id={ceilingErrorId} className="custom-endpoints__error" role="alert">
              {state.ceilingError}
            </p>
          )}
          <div className="custom-endpoints__actions">
            <button type="submit">{copy.actions.saveCeiling}</button>
            <button type="button" onClick={() => patch({ ceilingDraft: "", ceilingError: null })}>
              {copy.actions.clearCeiling}
            </button>
          </div>
        </form>
      )}

      {restricted && <AuditTable rows={auditRows} />}
      {restricted && <RetiredTable rows={retiredRows} />}
    </section>
  );
}

function ConfigCard(props: {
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
      <p>{fillTemplate(copy.ownership.privateBadge, { ownerName: props.ownerName })}</p>
      <p>{credentialStatusCopy(config.credential)}</p>
      {config.prices.length > 0 && (
        <ul>
          {config.prices.map((row) => (
            <li key={row.model}>
              {row.model}: {pricingCopy(pricingStatus(row)).badge}
            </li>
          ))}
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
      {props.revoked && <p role="status">{copy.revoke.receipt}</p>}
    </li>
  );
}

function FieldError({ id, error }: { id: string; error?: string }) {
  if (!error) return null;
  return (
    <p id={id} className="custom-endpoints__error" role="alert">
      {error}
    </p>
  );
}

function ConfigForm(props: {
  idPrefix: string;
  editing: EditingState;
  existing: StoredCustomConfig | undefined;
  allowLoopback: boolean;
  onChange: (change: Partial<CustomConfigDraft>) => void;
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
          {copy.errors.formInvalid}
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
          {f.credentialReentry}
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

      <p className="custom-endpoints__helper">{f.connectionDisclosure}</p>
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
