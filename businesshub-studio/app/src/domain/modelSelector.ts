// A1r2 F2-S1: D4 model selector state for the generation forms.
// Source: joint amendment A1 r2, section A (event table, model resolution,
// F2 row). Not wired into any form yet; wiring is F2-S2 after the B2/B3
// contract. Pure functions only: no network, no storage, no preference
// writes. The server writes the preference at generation acceptance; this
// module only mirrors a choice the caller reports as accepted.

export type ModelOption = { id: string; label: string };

/**
 * PROVISIONAL UNTIL B2/B3. The single adapter type for the server read.
 * Field names follow the amendment and may be renamed by the B2/B3
 * contract; only this type and its mapping should change when that happens.
 */
export type ModelSelectorServerState = {
  /** Authorized, eligible models for this provider and region, in server order. */
  eligible: ReadonlyArray<ModelOption>;
  /** Tenant defaultModel, or the server-configured model when the tenant has none. */
  effectiveDefault: (ModelOption & { source: "tenant" | "server" }) | null;
  /** The caller's remembered model ID for this tuple, when it is still eligible. */
  rememberedModel: string | null;
  /** The caller's remembered model when it is no longer eligible. */
  rememberedUnavailable: {
    id: string;
    lastLabel: string;
    rememberedUnavailable: true;
  } | null;
};

/** Preference scope: authenticated user, tenant, configured provider and region. */
export type ModelContext = {
  userId: string;
  tenantId: string;
  provider: string;
  region: string;
};

export const contextKey = (context: ModelContext): string =>
  JSON.stringify([context.userId, context.tenantId, context.provider, context.region]);

export type Selection = { kind: "default" } | { kind: "model"; id: string };

/** Option value for "Use tenant default". Never sent to the server. */
export const DEFAULT_VALUE = "__use_tenant_default__";

/**
 * How a submission failed without an acceptance acknowledgement (CF-6).
 * "refused": a definite pre-acceptance refusal (client guard, or a server
 * refusal before the acceptance transaction commits). "unknown": timeout,
 * abort, dropped reply, 502/504 or any ambiguous failure; the server may
 * already have committed it.
 */
export type FailureOutcome = "refused" | "unknown";

const DEFAULT_SELECTION: Selection = { kind: "default" };

const sameSelection = (a: Selection, b: Selection): boolean =>
  a.kind === b.kind && (a.kind === "default" || (b.kind === "model" && a.id === b.id));

/**
 * A submission waiting for its acknowledgement or rejection. `uid` is
 * internal and strictly monotonic per tuple, so two submissions never share
 * one even when a caller reuses a `submissionId`.
 */
type PendingSubmission = { uid: number; id: number; readSeqAtSubmit: number };

/** A submission retired with an unknown outcome: the server may have committed it. */
type UnknownOutcome = { uid: number; id: number };

type Entry = {
  /** The tuple this entry belongs to; used for scoped rereads. */
  context: ModelContext;
  status: "loading" | "ready" | "error";
  /** Last successful read in this context; kept through a reload or a load error. */
  server: ModelSelectorServerState | null;
  /** Mirrors the server row: last accepted choice. Null until the first good read. */
  committed: Selection | null;
  /** Current form value. Leaving the form never changes `committed`. */
  draft: Selection | null;
  /** True when the user picked the draft in this form, not a preset. */
  draftExplicit: boolean;
  /** Form edit revision: bumped on every explicit pick. Captured at submission. */
  revision: number;
  /** `appliedReadSeq` when the current form revision was picked. */
  revisionReadSeq: number;
  /** Sequence of the last B2 read applied to this tuple (0 before any). */
  appliedReadSeq: number;
  /** An acknowledgement has already arrived for this tuple. */
  acknowledged: boolean;
  /**
   * Submissions from this tuple still waiting for an acknowledgement or a
   * rejection (`generationSubmitted` / `generationRejected`). Local only.
   * While any is pending no preset is submittable (`blockedBy: "confirming"`);
   * reads never clear it. Each is retired at most once.
   */
  pending: ReadonlyArray<PendingSubmission>;
  /** Next ID for a submission registered without an explicit `submissionId`. */
  nextSubmissionId: number;
  /** Next internal `uid` for a pending submission (starts at 1). */
  nextUid: number;
  /**
   * An acknowledgement the client cannot order against other submissions
   * or reads (an earlier one was acknowledged, another is still pending, a
   * read applied since it was submitted, or an unknown outcome is open), so its
   * preset is not submittable until its scoped reread resolves.
   */
  confirming: boolean;
  /**
   * Submissions retired with an unknown outcome: the server may have
   * committed any of them, possibly after a later ordinary read snapshotted
   * the row. Survives load errors, context switches and ordinary reads; only
   * a latest successful qualified reconciliation read (`reconcileCurrent`,
   * or `reloadCurrent` with `reconcile`) removes the outcomes it covers.
   */
  unknown: ReadonlyArray<UnknownOutcome>;
  labels: Record<string, string>;
};

export type SelectorState = {
  mode: "cloud" | "cli";
  current: string | null;
  entries: Record<string, Entry>;
  latestLoad: Record<string, number>;
  seq: number;
  /** Running batch locks, keyed by the context that started each batch. */
  lockedBatches: Record<string, string>;
};

/**
 * `reconciles`: internal `uid`s of unknown outcomes that a qualified
 * reconciliation read covers. Omitted on ordinary reads, which never clear
 * an unknown outcome.
 */
export type LoadToken = { key: string; seq: number; reconciles?: ReadonlyArray<number> };
/** The only side effect this module asks for. There is no write effect. */
export type SelectorEffect = { type: "load"; token: LoadToken; context: ModelContext };
export type SelectorStep = { state: SelectorState; effects: SelectorEffect[] };

export type GenerationModelField = { model?: string };

export type SelectorOption = { value: string; modelId: string | null; label: string | null };

export type BlockReason =
  | "loading"
  | "confirming"
  | "empty"
  | "remembered-unavailable"
  | "selected-unavailable"
  | "default-unavailable"
  | "list-error"
  | "locked-batch";

export type SelectorView = {
  rendered: boolean;
  status: Entry["status"] | "cli";
  disabled: boolean;
  /** "Use tenant default" first, then eligible models only. */
  options: SelectorOption[];
  selectedValue: string | null;
  effectiveDefault: ModelOption | null;
  soleModel: ModelOption | null;
  /** A non-selectable model shown outside `options`. */
  unavailable: { id: string; lastLabel: string } | null;
  lockedModel: ModelOption | null;
  canSubmit: boolean;
  blockedBy: BlockReason | null;
  /** Pre-submit notice: accepting a default-based submission deletes the pin (N-1). */
  clearsRememberedNotice: boolean;
  /** Generation body fragment; `model` is omitted for "Use tenant default". */
  request: GenerationModelField | null;
  /**
   * The open form's edit revision. The caller keeps it with the request it
   * submits and passes it back to `generationAccepted`; it is never sent.
   */
  formRevision: number;
};

export function initialSelectorState(mode: "cloud" | "cli" = "cloud"): SelectorState {
  return { mode, current: null, entries: {}, latestLoad: {}, seq: 0, lockedBatches: {} };
}

function withEntry(state: SelectorState, key: string, entry: Entry): SelectorState {
  return { ...state, entries: { ...state.entries, [key]: entry } };
}

function issueLoad(
  state: SelectorState,
  key: string,
  context: ModelContext,
  reconciles?: ReadonlyArray<number>,
): SelectorStep {
  const seq = state.seq + 1;
  const token: LoadToken = reconciles === undefined ? { key, seq } : { key, seq, reconciles };
  return {
    state: { ...state, seq, latestLoad: { ...state.latestLoad, [key]: seq } },
    effects: [{ type: "load", token, context }],
  };
}

/** User, tenant, provider or region changed (or first mount). Reloads that tuple. */
export function enterContext(state: SelectorState, context: ModelContext): SelectorStep {
  const key = contextKey(context);
  if (state.mode === "cli") return { state: { ...state, current: key }, effects: [] };
  const previous = state.entries[key];
  // `pending` and `unknown` carry over. This is an ordinary read: it never
  // clears an unknown outcome (only a qualified reconciliation read does).
  const entry: Entry = previous
    ? { ...previous, status: "loading", draft: previous.committed, draftExplicit: false, confirming: false }
    : {
        context,
        status: "loading",
        server: null,
        committed: null,
        draft: null,
        draftExplicit: false,
        revision: 0,
        revisionReadSeq: 0,
        appliedReadSeq: 0,
        acknowledged: false,
        pending: [],
        nextSubmissionId: 1,
        nextUid: 1,
        confirming: false,
        unknown: [],
        labels: {},
      };
  return issueLoad(withEntry({ ...state, current: key }, key, entry), key, context);
}

/**
 * Reload the current context, for example when the list may have changed.
 * Without `options.reconcile` this is an ordinary read: it never clears an
 * unknown outcome, because a read started after a client timeout can still
 * snapshot the row before the server commits. Pass `reconcile` only after
 * server processing of the timed-out submission(s) has settled: `true`
 * covers every unknown outcome recorded when the read is issued; an array of
 * `submissionId`s covers only those already recorded as unknown, so an ID
 * that is not yet unknown is never pre-cleared.
 */
export function reloadCurrent(
  state: SelectorState,
  context: ModelContext,
  options?: { reconcile?: boolean | ReadonlyArray<number> },
): SelectorStep {
  const key = contextKey(context);
  const entry = state.entries[key];
  if (state.mode === "cli" || key !== state.current || !entry) {
    return { state, effects: [] };
  }
  const reconcile = options?.reconcile;
  let reconciles: ReadonlyArray<number> | undefined;
  if (reconcile === true) reconciles = entry.unknown.map((u) => u.uid);
  else if (typeof reconcile === "object") {
    reconciles = entry.unknown.filter((u) => reconcile.includes(u.id)).map((u) => u.uid);
  }
  return issueLoad(state, key, context, reconciles);
}

/**
 * A qualified reconciliation read (CF-6). Issue it only after server
 * processing for the timed-out submission(s) has settled. Without
 * `settledSubmissionIds` it covers every unknown outcome on the current tuple.
 */
export function reconcileCurrent(
  state: SelectorState,
  context: ModelContext,
  settledSubmissionIds?: ReadonlyArray<number>,
): SelectorStep {
  return reloadCurrent(state, context, { reconcile: settledSubmissionIds ?? true });
}

/**
 * Only the newest read for the current tuple applies. A generation
 * acceptance issues a newer read, so a read that started before the
 * acceptance can never roll back the accepted choice.
 */
function isLatest(state: SelectorState, token: LoadToken): boolean {
  return token.key === state.current && state.latestLoad[token.key] === token.seq;
}

export function loadSucceeded(
  state: SelectorState,
  token: LoadToken,
  server: ModelSelectorServerState,
): SelectorState {
  const entry = state.entries[token.key];
  if (!entry || !isLatest(state, token)) return state; // late or superseded response
  const labels = { ...entry.labels };
  for (const option of server.eligible) labels[option.id] = option.label;
  if (server.effectiveDefault) labels[server.effectiveDefault.id] = server.effectiveDefault.label;
  const stale = server.rememberedUnavailable;
  if (stale) labels[stale.id] = stale.lastLabel;
  const committed: Selection = stale
    ? { kind: "model", id: stale.id }
    : server.rememberedModel
      ? { kind: "model", id: server.rememberedModel }
      : DEFAULT_SELECTION;
  // A list change after render never silently replaces an explicit pick.
  const keepDraft = entry.draftExplicit && entry.draft !== null;
  const reconciles = token.reconciles;
  return withEntry(state, token.key, {
    ...entry,
    status: "ready",
    server,
    committed,
    draft: keepDraft ? entry.draft : committed,
    draftExplicit: keepDraft,
    appliedReadSeq: token.seq,
    confirming: false,
    // Only a qualified reconciliation read clears unknown outcomes, and only
    // those it covered when it was issued; an ordinary read clears none.
    unknown:
      reconciles === undefined ? entry.unknown : entry.unknown.filter((u) => !reconciles.includes(u.uid)),
    labels,
  });
}

export function loadFailed(state: SelectorState, token: LoadToken): SelectorState {
  const entry = state.entries[token.key];
  if (!entry || !isLatest(state, token)) return state;
  return withEntry(state, token.key, { ...entry, status: "error", confirming: false });
}

/** A generation form opens: it shows the committed choice. Zero writes. */
export function openForm(state: SelectorState): SelectorState {
  const entry = state.current ? state.entries[state.current] : undefined;
  if (!state.current || !entry) return state;
  return withEntry(state, state.current, { ...entry, draft: entry.committed, draftExplicit: false });
}

/** Change only the current form. Non-selectable values are ignored. */
export function selectModel(state: SelectorState, value: string): SelectorState {
  if (state.mode === "cli" || !state.current) return state;
  if (state.lockedBatches[state.current] !== undefined) return state;
  const entry = state.entries[state.current];
  if (!entry || entry.server === null || entry.status === "loading") return state;
  let draft: Selection;
  if (value === DEFAULT_VALUE) draft = DEFAULT_SELECTION;
  else if (entry.status === "ready" && entry.server.eligible.some((o) => o.id === value)) {
    draft = { kind: "model", id: value };
  } else return state;
  return withEntry(state, state.current, {
    ...entry,
    draft,
    draftExplicit: true,
    revision: entry.revision + 1,
    revisionReadSeq: entry.appliedReadSeq,
  });
}

export const resetToTenantDefault = (state: SelectorState): SelectorState =>
  selectModel(state, DEFAULT_VALUE);

/**
 * Retires one pending submission. With `submissionId`, only that one, and
 * `null` when it is not pending (already retired). Without it, one entry,
 * and `null` when none is pending; the retired and the surviving head both
 * take the minimum `readSeqAtSubmit`, so an anonymous retirement out of
 * order never loses an earlier submission point.
 */
function retirePending(
  pending: ReadonlyArray<PendingSubmission>,
  submissionId: number | undefined,
): { retired: PendingSubmission; rest: ReadonlyArray<PendingSubmission> } | null {
  if (submissionId !== undefined) {
    const index = pending.findIndex((p) => p.id === submissionId);
    const retired = pending[index];
    if (retired === undefined) return null;
    return { retired, rest: pending.filter((_, i) => i !== index) };
  }
  const [head, ...tail] = pending;
  if (head === undefined) return null;
  const minSeq = Math.min(...pending.map((p) => p.readSeqAtSubmit));
  const [next, ...others] = tail;
  return {
    retired: { uid: head.uid, id: head.id, readSeqAtSubmit: minSeq },
    rest: next === undefined ? [] : [{ ...next, readSeqAtSubmit: minSeq }, ...others],
  };
}

/**
 * The server accepted a generation sent from context `key` with `request`,
 * submitted at form revision `submittedRevision` (`view.formRevision` at
 * submit time) and registered as `submissionId` with `generationSubmitted`.
 * Mirrors the acceptance-transaction upsert (explicit ID) or delete
 * (omitted) provisionally, then asks for a scoped B2 reread of that tuple
 * when it is current. The reread supersedes every read that started before
 * this acceptance, and with overlapping acceptances the reread issued last
 * returns the last server commit (amendment A :31).
 *
 * - The open form keeps an explicit pick made after this submission
 *   (its revision moved on), even when that pick equals an earlier request.
 * - The client cannot order an acknowledgement against other submissions or
 *   reads for the same tuple: when an earlier one was already acknowledged,
 *   another submission is still pending, a B2 read applied since this one
 *   was submitted, an unknown outcome is open, or this callback was already
 *   retired, its preset is not submittable until the scoped reread resolves
 *   (`blockedBy: "confirming"`).
 *
 * Without `submittedRevision` the draft is kept only when it differs from
 * `request`; F2-S2 must pass the revision and `submissionId`, and call
 * `generationSubmitted`.
 */
export function generationAccepted(
  state: SelectorState,
  key: string,
  request: GenerationModelField,
  submittedRevision?: number,
  submissionId?: number,
): SelectorStep {
  const entry = state.entries[key];
  if (state.mode === "cli" || !entry) return { state, effects: [] };
  const retirement = retirePending(entry.pending, submissionId);
  const alreadyRetired = submissionId !== undefined && retirement === null;
  const nextPending = retirement ? retirement.rest : entry.pending;
  const readSinceSubmit = retirement
    ? entry.appliedReadSeq > retirement.retired.readSeqAtSubmit
    : submittedRevision !== undefined && entry.appliedReadSeq > entry.revisionReadSeq;
  const unordered =
    entry.acknowledged || nextPending.length > 0 || readSinceSubmit || entry.unknown.length > 0 || alreadyRetired;
  // A late 2xx for a submission already retired as unknown proves that one
  // committed, so its scoped reread covers it, and only it.
  const lateUnknown = alreadyRetired ? entry.unknown.find((u) => u.id === submissionId) : undefined;
  const committed: Selection =
    request.model === undefined ? DEFAULT_SELECTION : { kind: "model", id: request.model };
  const editedSinceSubmit =
    entry.draftExplicit &&
    entry.draft !== null &&
    (submittedRevision === undefined
      ? !sameSelection(entry.draft, committed)
      : entry.revision !== submittedRevision);
  const isCurrent = key === state.current;
  const next = withEntry(state, key, {
    ...entry,
    committed,
    draft: editedSinceSubmit ? entry.draft : committed,
    draftExplicit: editedSinceSubmit,
    acknowledged: true,
    pending: nextPending,
    confirming: isCurrent && unordered,
  });
  // Not current: re-entering that context always issues a fresh read.
  if (!isCurrent) return { state: next, effects: [] };
  return issueLoad(next, key, entry.context, lateUnknown ? [lateUnknown.uid] : undefined);
}

/**
 * A generation was sent from context `key`; call before its acknowledgement
 * can arrive, with the same `submissionId` later passed to
 * `generationAccepted` or `generationRejected`.
 */
export function generationSubmitted(state: SelectorState, key: string, submissionId?: number): SelectorState {
  const entry = state.entries[key];
  if (state.mode === "cli" || !entry) return state;
  const id = submissionId ?? entry.nextSubmissionId;
  return withEntry(state, key, {
    ...entry,
    pending: [...entry.pending, { uid: entry.nextUid, id, readSeqAtSubmit: entry.appliedReadSeq }],
    nextSubmissionId: Math.max(entry.nextSubmissionId, id) + 1,
    nextUid: entry.nextUid + 1,
  });
}

/**
 * A submission from `key` failed without an acknowledgement. Every such path
 * must call this once. `"refused"` only for a definite pre-acceptance
 * refusal; `"unknown"` for any failure where the server may have committed
 * it: presets then stay blocked until a qualified reconciliation
 * read covering it resolves; ordinary reads never clear it. A callback already retired, or with nothing pending, is a no-op.
 */
export function generationRejected(
  state: SelectorState,
  key: string,
  outcome: FailureOutcome = "refused",
  submissionId?: number,
): SelectorState {
  const entry = state.entries[key];
  if (state.mode === "cli" || !entry) return state;
  const retirement = retirePending(entry.pending, submissionId);
  if (retirement === null) return state;
  const { uid, id } = retirement.retired;
  return withEntry(state, key, {
    ...entry,
    pending: retirement.rest,
    unknown: outcome === "unknown" ? [...entry.unknown, { uid, id }] : entry.unknown,
  });
}

/**
 * A running batch fixes its captured model for the context that started it.
 * `key` defaults to the current context; pass the batch's own key to release
 * it (`modelId` null) while another context is open.
 */
export function lockBatch(
  state: SelectorState,
  modelId: string | null,
  key: string | null = state.current,
): SelectorState {
  if (key === null) return state;
  const lockedBatches = { ...state.lockedBatches };
  if (modelId === null) delete lockedBatches[key];
  else lockedBatches[key] = modelId;
  return { ...state, lockedBatches };
}

const EMPTY_VIEW = {
  rendered: true,
  disabled: true,
  options: [],
  selectedValue: null,
  effectiveDefault: null,
  soleModel: null,
  unavailable: null,
  lockedModel: null,
  canSubmit: false,
  clearsRememberedNotice: false,
  request: null,
  formRevision: 0,
} as const;

export function deriveSelectorView(state: SelectorState): SelectorView {
  if (state.mode === "cli") {
    // CLI mode: no selector, no preference read or write, never a model field.
    return { ...EMPTY_VIEW, options: [], rendered: false, status: "cli", canSubmit: true, blockedBy: null, request: {} };
  }
  const entry = state.current ? state.entries[state.current] : undefined;
  if (!state.current || !entry) return { ...EMPTY_VIEW, options: [], status: "loading", blockedBy: "loading" };
  const labelOf = (id: string) => entry.labels[id] ?? id;

  const lockedId = state.lockedBatches[state.current];
  if (lockedId !== undefined) {
    const locked = { id: lockedId, label: labelOf(lockedId) };
    return {
      ...EMPTY_VIEW,
      status: entry.status,
      options: [{ value: lockedId, modelId: lockedId, label: locked.label }],
      selectedValue: lockedId,
      lockedModel: locked,
      blockedBy: "locked-batch",
      formRevision: entry.revision,
    };
  }

  const server = entry.server;
  const eligible = server?.eligible ?? [];
  const eligibleIds = new Set(eligible.map((o) => o.id));
  const def = server?.effectiveDefault ?? null;
  const defaultOk = def !== null && eligibleIds.has(def.id);
  const committed = entry.committed ?? DEFAULT_SELECTION;
  const draft = entry.draft ?? committed;

  const defaultOption: SelectorOption = { value: DEFAULT_VALUE, modelId: null, label: def?.label ?? null };
  const options: SelectorOption[] =
    server === null
      ? []
      : entry.status === "error"
        ? [defaultOption]
        : [defaultOption, ...eligible.map((o) => ({ value: o.id, modelId: o.id, label: o.label }))];

  const unavailable =
    server !== null && draft.kind === "model" && !eligibleIds.has(draft.id)
      ? { id: draft.id, lastLabel: labelOf(draft.id) }
      : null;
  const selectedValue =
    draft.kind === "default"
      ? DEFAULT_VALUE
      : entry.status !== "error" && eligibleIds.has(draft.id)
        ? draft.id
        : null;

  let blockedBy: BlockReason | null = null;
  if (entry.status === "loading") blockedBy = "loading";
  else if (entry.status === "error") {
    // Only an explicit default-based submission with a known authorized
    // default from this same context; the server revalidates it.
    if (!(draft.kind === "default" && entry.draftExplicit && defaultOk)) blockedBy = "list-error";
  } else if (eligible.length === 0) blockedBy = "empty";
  else if (draft.kind === "model" && !eligibleIds.has(draft.id)) {
    blockedBy = server?.rememberedUnavailable?.id === draft.id ? "remembered-unavailable" : "selected-unavailable";
  } else if (draft.kind === "default" && !defaultOk) blockedBy = "default-unavailable";
  // An unordered acknowledgement's preset waits for its scoped reread; no
  // preset is offered while this tuple has a submission pending (it will
  // supersede whatever a read returns) or an unknown outcome not yet
  // covered by a qualified reconciliation read. Reads may clear `confirming`, never
  // `pending`. An explicit pick in the open form is the user's own and
  // stays submittable.
  const presetUnconfirmed = entry.confirming || entry.pending.length > 0 || entry.unknown.length > 0;
  if (blockedBy === null && presetUnconfirmed && !entry.draftExplicit) {
    blockedBy = "confirming";
  }

  const canSubmit = blockedBy === null;
  const request: GenerationModelField | null = !canSubmit
    ? null
    : draft.kind === "default"
      ? {}
      : { model: draft.id };
  // After a list error, or while the pin state is unconfirmed, the notice always shows.
  const clearsRememberedNotice =
    canSubmit &&
    draft.kind === "default" &&
    (entry.status === "error" || presetUnconfirmed || committed.kind === "model");
  const sole = eligible.length === 1 ? eligible[0] : undefined;

  return {
    rendered: true,
    status: entry.status,
    disabled: entry.status === "loading" || (entry.status === "ready" && eligible.length === 0),
    options,
    selectedValue,
    effectiveDefault: def ? { id: def.id, label: def.label } : null,
    soleModel: sole ? { id: sole.id, label: sole.label } : null,
    unavailable,
    lockedModel: null,
    canSubmit,
    blockedBy,
    clearsRememberedNotice,
    request,
    formRevision: entry.revision,
  };
}

/**
 * Keyboard model for the listbox: arrows, Home/End move; Enter or Space
 * commits; Tab and everything else are left to the browser.
 */
export function selectorKey(
  view: Pick<SelectorView, "options" | "disabled">,
  activeIndex: number,
  key: string,
): { activeIndex: number; commit: string | null; handled: boolean } {
  const count = view.options.length;
  const pass = { activeIndex, commit: null, handled: false };
  if (view.disabled || count === 0) return pass;
  const at = Math.min(Math.max(activeIndex, 0), count - 1);
  switch (key) {
    case "ArrowDown":
      return { activeIndex: Math.min(at + 1, count - 1), commit: null, handled: true };
    case "ArrowUp":
      return { activeIndex: Math.max(at - 1, 0), commit: null, handled: true };
    case "Home":
      return { activeIndex: 0, commit: null, handled: true };
    case "End":
      return { activeIndex: count - 1, commit: null, handled: true };
    case "Enter":
    case " ":
      return { activeIndex: at, commit: view.options[at]?.value ?? null, handled: true };
    default:
      return pass;
  }
}

import { cliCatalog, type CatalogEntry } from "../../../local-worker/cliCatalog";
import type { CliId, Invoke } from "../../../local-worker/cliContract";
import type { createBridge } from "./cliBridgeClient";

type Overrides = Pick<Invoke, "model" | "reasoningEffort">;

function effortsFor(entry: CatalogEntry, model?: string) {
  if (model === undefined) return entry.defaultEfforts;
  return entry.models.includes(model) && Object.hasOwn(entry.perModelEfforts, model)
    ? entry.perModelEfforts[model] : [];
}

export function cliSelectionError(entry: CatalogEntry, { model, reasoningEffort }: Overrides) {
  if (model !== undefined && !entry.models.includes(model)) return "LLM_MODEL_NOT_ALLOWED";
  if (reasoningEffort !== undefined && !effortsFor(entry, model).includes(reasoningEffort)) {
    return "CLI_REASONING_EFFORT_NOT_ALLOWED";
  }
  return undefined;
}

function reviewedEntry(cli: CliId | CatalogEntry) {
  if (typeof cli !== "string") return cli;
  const entry = cliCatalog.find(item => item.cli === cli);
  if (!entry) throw new Error("CLI_UNSUPPORTED");
  return entry;
}

// One per form. A reviewed bridge catalog entry can replace the static entry.
export function createCliSelection(cli: CliId | CatalogEntry) {
  const listeners = new Set<() => void>();
  function snapshot(entry: CatalogEntry, model?: string, reasoningEffort?: string) {
    const allowed = effortsFor(entry, model);
    const efforts = [...new Set([...entry.defaultEfforts, ...entry.models.flatMap(id => effortsFor(entry, id))])];
    const error = cliSelectionError(entry, { model, reasoningEffort });
    const rejectedModel = error === "LLM_MODEL_NOT_ALLOWED" ? model : undefined;
    return { entry, model, reasoningEffort, allowed, efforts, error, rejectedModel };
  }
  let current = snapshot(reviewedEntry(cli));
  function update(next: typeof current) {
    current = next;
    listeners.forEach(listener => listener());
  }
  function reset() {
    update(snapshot(current.entry));
  }
  function take() {
    const { entry, model, reasoningEffort } = current;
    const code = cliSelectionError(entry, current);
    if (code) return { ok: false, code } as const;
    reset();
    return {
      ok: true, cli: entry.cli,
      ...(model === undefined ? {} : { model }),
      ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
    } as const;
  }
  return {
    getSnapshot: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    selectCli(next: CliId | CatalogEntry) { update(snapshot(reviewedEntry(next))); },
    selectModel(model?: string) {
      const { entry, reasoningEffort } = current;
      const keep = reasoningEffort !== undefined && effortsFor(entry, model).includes(reasoningEffort);
      update(snapshot(entry, model, keep ? reasoningEffort : undefined));
    },
    selectEffort(effort?: string) { update(snapshot(current.entry, current.model, effort)); },
    reset,
    take,
    async invoke(bridge: Pick<ReturnType<typeof createBridge>, "invoke">,
      request: Pick<Invoke, "prompt" | "requestId">, siteId?: string, signal?: AbortSignal) {
      const choice = take();
      if (!choice.ok) return { ok: false, error: { code: choice.code } } as const;
      const { cli, model, reasoningEffort } = choice;
      const afterReset = current;
      const result = await bridge.invoke({
        op: "invoke", cli, prompt: request.prompt, requestId: request.requestId,
        ...(model === undefined ? {} : { model }),
        ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
      }, siteId, signal);
      if (!result.ok && current === afterReset &&
          (result.error.code === "LLM_MODEL_NOT_ALLOWED" || result.error.code === "CLI_REASONING_EFFORT_NOT_ALLOWED")) {
        // Keep refusal copy separate from the next request's overrides.
        update({ ...current, error: result.error.code, rejectedModel: model });
      }
      return result;
    },
  };
}

export type CliSelection = ReturnType<typeof createCliSelection>;
