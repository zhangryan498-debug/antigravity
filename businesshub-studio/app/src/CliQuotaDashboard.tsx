import { useLayoutEffect } from "react";
import { TARGET_FIELD_MAX_LENGTH, type CliId, type Generated, type Prompt, type Target } from "../../local-worker/cliContract";
import type { CloudSession, SuggestionTarget } from "./domain/cloudClient";
import { createBridge, type BridgeError } from "./domain/cliBridgeClient";
import { createCliSelection } from "./domain/modelSelector";
import { useCliBridge } from "./useGenerationModelSelector";
import { canSubmitFor, type GenerationModelController, type WiringSnapshot } from "./domain/modelSelectorWiring";
import { Icon } from "./Icon";
import { GenerationModelField, modelRejectionMessage } from "./GenerationModelField";
import { useEffect, useId, useReducer, useRef, useState } from "react";
import { cliCatalog } from "../../local-worker/cliCatalog";
import type { Amount, WindowResult } from "../../local-worker/cliContract";

import { bridgeCopy, createQuota, quotaCopy, type QuotaCard } from "./domain/cliQuota";

type Bridge = ReturnType<typeof createBridge>;

export function refreshSummary(completed: number, failed: number) {
  if (completed < cliCatalog.length)
    return bridgeCopy.progress.replace("<completedCount>", String(completed));
  return failed ? bridgeCopy.partial
    .replace("<completedCount>", String(completed - failed))
    .replace("<failedCount>", String(failed)) : "";
}

function amount({ value, unit }: Amount) {
  return unit === "%" ? `${value}%` : `${value} ${unit}`;
}

function WindowReading({ reading }: { reading: WindowResult }) {
  return (
    <div>
      <dl>
        {reading.window && <><dt>{quotaCopy.window}</dt><dd>{reading.window}</dd></>}
        {reading.status === "ok" && <>
          <dt>{quotaCopy.usage}</dt><dd>{amount(reading.usage)}</dd>
          <dt>{quotaCopy.remaining}</dt><dd>{amount(reading.remaining)}</dd>
        </>}
        {reading.status !== "unreadable" && reading.resetsAt && <>
          <dt>{quotaCopy.resets}</dt><dd><time dateTime={reading.resetsAt}>{reading.resetsAt}</time></dd>
        </>}
      </dl>
      {reading.status === "unreadable" && <>
        <strong><Icon name="alert" size={14} />{quotaCopy.unavailable}</strong>
        <p>{quotaCopy.unavailableText}</p>
      </>}
      {reading.status === "exhausted" && <>
        <strong><Icon name="pause" size={14} />{quotaCopy.exhausted}</strong>
        <p>{quotaCopy.exhaustedText}</p>
        <p className="field-hint">{bridgeCopy.exhausted}</p>
      </>}
    </div>
  );
}

export function QuotaReading({ card }: { card: QuotaCard }) {
  switch (card.status) {
    case "idle": return null;
    case "loading": return <p role="status"><Icon name="clock" size={14} />{card.copy}</p>;
    case "denied": return <p role="alert"><Icon name="alert" size={14} />{card.copy}</p>;
    case "unavailable":
      if (card.error?.error.code === "ACCESS_DENIED") return <p role="alert"><Icon name="alert" size={14} />{bridgeCopy.denied}</p>;
      return (
        <div role="status">
          <strong><Icon name="alert" size={14} />{card.badge}</strong>
          <p>{card.copy}</p>
          <p className="field-hint">{card.detail}</p>
        </div>
      );
    case "windows":
      return (
        <div role="status">
          {card.windows.map((reading, i) => <WindowReading key={i} reading={reading} />)}
          {card.helper && <p>{card.helper}</p>}
          <dl><dt><Icon name="clock" size={14} />{quotaCopy.refreshed}</dt><dd><time dateTime={card.refreshedAt}>{card.refreshedAt}</time></dd></dl>
        </div>
      );
  }
}

function QuotaCards({ bridge }: { bridge: Bridge }) {
  const id = useId();
  const [, redraw] = useReducer(n => n + 1, 0);
  const [all, setAll] = useState(false);
  const [source, setSource] = useState<{ bridge: Bridge; quota: ReturnType<typeof createQuota> }>();
  useEffect(() => {
    const quota = createQuota({ ...bridge, state: bridge.peek }, redraw);
    setSource({ bridge, quota });
    setAll(false);
    return quota.dispose;
  }, [bridge]);

  const quota = source?.bridge === bridge ? source.quota : undefined;
  const cards = cliCatalog.map(entry => ({ ...entry, card: quota?.card(entry.cli) }));
  const pending = cards.filter(({ card }) => card?.status === "loading").length;
  const failed = cards.filter(({ card }) => card?.status === "unavailable" ||
    (card?.status === "windows" && card.windows.some(w => w.status === "unreadable"))).length;
  const summary = all && refreshSummary(cards.length - pending, failed);
  return (
    <>
      <div className="cloud-form-actions">
        <button type="button" className="button button-primary" disabled={!quota || pending > 0}
          aria-busy={all && pending > 0}
          onClick={() => { setAll(true); void quota?.refreshAll(); }}>
          {bridgeCopy.refreshAll}
        </button>
      </div>
      <p role="status">{summary && <><Icon name={pending ? "repeat" : "alert"} size={14} />{summary}</>}</p>
      <div className="cli-quota-cards">
        {cards.map(({ cli, displayName, card }) => (
          <article className="card" key={cli} aria-labelledby={id + cli}>
            <h3 id={id + cli}>{quotaCopy.cli} · {displayName}</h3>
            <button type="button" className="button button-secondary" aria-describedby={id + cli}
              aria-busy={card?.status === "loading"}
              disabled={!quota || card?.status === "loading" || (all && pending > 0)}
              onClick={() => { setAll(false); void quota?.refresh(cli); }}>
              {quotaCopy.refresh}
            </button>
            {card && <QuotaReading card={card} />}
          </article>
        ))}
      </div>
    </>
  );
}

export function CliQuotaDashboard({ bridge, target }: { bridge: Bridge; target?: SuggestionTarget }) {
  const id = useId();
  const code = useRef<HTMLInputElement>(null);
  const disconnect = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [, redraw] = useReducer(n => n + 1, 0);
  const state = bridge.peek();
  const restoreFocus = useRef(false);
  const active = useRef(bridge);
  useEffect(() => {
    active.current = bridge;
    restoreFocus.current = false;
    if (code.current) code.current.value = "";
    setNotice("");
    setBusy(false);
    return bridge.onReset(reason => {
      redraw();
      setNotice(reason === "expired" ? bridgeCopy.expired : reason === "denied" ? bridgeCopy.denied : "");
    });
  }, [bridge]);

  async function pair() {
    if (busy || !code.current) return;
    setBusy(true);
    setNotice("");
    // The bridge consumes and clears the input synchronously before its first await.
    const result = await bridge.pair(code.current, target);
    if (active.current !== bridge) return;
    setBusy(false);
    if (result.ok) return redraw();
    if (result.status === 401) setNotice(bridgeCopy.bootstrap);
    else if (result.error.code === "ACCESS_DENIED") setNotice(bridgeCopy.denied);
    else if (result.error.code === "BRIDGE_BODY_TOO_LARGE") setNotice(bridgeCopy.tooLarge);
    else if (result.error.code === "INVALID_REQUEST") setNotice(bridgeCopy.invalid);
  }

  async function unpair() {
    setBusy(true);
    const result = await bridge.disconnect();
    if (active.current !== bridge) return;
    if (result.acknowledged) setNotice(bridgeCopy.confirmed);
    else if (result.status === 403) setNotice(bridgeCopy.denied);
    else if (result.status === 401) setNotice(bridgeCopy.expired);
    setBusy(false);
  }

  useEffect(() => {
    if (!busy && restoreFocus.current) {
      restoreFocus.current = false;
      (state ? disconnect : code).current?.focus();
    }
  }, [busy, state]);

  return (
    <section className="card cli-quota" aria-labelledby={id} aria-describedby={id + "-visibility"}>
      <h2 id={id}>{quotaCopy.heading}</h2>
      <p id={id + "-visibility"}>{quotaCopy.visibility}</p>
      {notice && <p role={notice === bridgeCopy.confirmed ? "status" : "alert"}>
        <Icon name={notice === bridgeCopy.confirmed ? "check" : "alert"} size={14} />{notice}
      </p>}
      {state ? (
        <>
          <div className="cloud-form-actions">
            <strong role="status" className="status-chip status-success"><Icon name="check" size={14} />{bridgeCopy.paired}</strong>
            <button type="button" ref={disconnect} className="button button-secondary" disabled={busy}
              onClick={() => { restoreFocus.current = true; void unpair(); }}>
              {bridgeCopy.disconnect}
            </button>
          </div>
          {state.visible ? <QuotaCards key={state.generation} bridge={bridge} /> : <p role="alert"><Icon name="alert" size={14} />{bridgeCopy.quotaDenied}</p>}
        </>
      ) : (
        <>
          <h3>{bridgeCopy.pairing}</h3>
          <p id={id + "-instructions"}>{bridgeCopy.instructions}</p>
          <div className="form-field">
            <label htmlFor={id + "-code"}>{bridgeCopy.code}</label>
            <input id={id + "-code"} ref={code} type="password" autoComplete="off" disabled={busy}
              aria-describedby={id + "-instructions"} onKeyDown={event => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  restoreFocus.current = true;
                  void pair();
                }
              }} />
          </div>
          <button type="button" className="button button-primary" disabled={busy}
            onClick={() => { restoreFocus.current = true; void pair(); }}>
            {bridgeCopy.pair}
          </button>
          <div role="status">
            <strong><Icon name="alert" size={14} />{quotaCopy.unavailable}</strong>
            <p>{quotaCopy.unavailableText}</p>
            <p>{bridgeCopy.unpaired}</p>
          </div>
        </>
      )}
    </section>
  );
}

export type CliItem = { label: string; target: Target; draft?: Prompt["draft"] };
type Preview = { item: CliItem; result: Generated; name: string; applied?: boolean };

function matches(item: CliItem, target: SuggestionTarget) {
  return item.target.field === target.field && (target.kind === "product"
    ? item.target.kind === "product" && target.productId === item.target.productId
    : item.target.kind === "site");
}

export function failureMessage(result: BridgeError, name: string, maxChars: number, model?: string) {
  const { error } = result;
  const render = (copy: string) => copy.replaceAll("<cliName>", name);
  switch (error.code) {
    case "ACCESS_DENIED": return result.status === 401 ? bridgeCopy.expired : bridgeCopy.denied;
    case "BRIDGE_UNAVAILABLE": return render(error.delivery === "unsent" ? bridgeCopy.unsent : bridgeCopy.uncertain);
    case "CLI_NATIVE_OUTPUT_UNSUPPORTED": return render(bridgeCopy.native);
    case "CLI_CONCURRENCY_LIMITED": return render(bridgeCopy.busy);
    case "BRIDGE_BODY_TOO_LARGE": return bridgeCopy.tooLarge;
    case "CLI_TIMEOUT": return render(bridgeCopy.timeout);
    case "CLI_CANCELLED": return render(bridgeCopy.cancelInvoke);
    case "CLI_UNSUPPORTED": return "The selected CLI is not supported by the local worker bridge. Choose one of the covered CLIs and try again.";
    case "CLI_OUTPUT_SCHEMA_INVALID":
      if (error.failedCheck === "json_parse") return `Generation failed because ${name} returned output that could not be parsed as valid JSON. Raw CLI output is not displayed; no draft was changed.`;
      if (error.failedCheck === "max_length") return `Generation failed because ${name} returned copy exceeding the ${maxChars}-character limit. Raw CLI output is not displayed; no draft was changed.`;
      return `Generation failed because ${name} returned output that did not match the required copy schema. Raw CLI output is not displayed; no draft was changed.`;
    case "CLI_OUTPUT_TOO_LARGE": return `Generation failed because the output from ${name} exceeded the local worker output size limit and the process was stopped. Raw CLI output is not displayed.`;
    case "CLI_PROCESS_ERROR": return `Generation failed because the local ${name} process exited with an error. Raw CLI output is not displayed; try again manually.`;
    case "CLI_NOT_AUTHENTICATED": return `${name} is not authenticated on this workstation. Sign in to ${name} locally, then submit again manually.`;
    case "CLI_NOT_INSTALLED": return `${name} is not installed or is unavailable on this workstation. Install the CLI locally or ensure the local worker is running; BusinessHub Studio does not fall back to a cloud server.`;
    case "LLM_MODEL_NOT_ALLOWED": return modelRejectionMessage(name, model);
    case "CLI_REASONING_EFFORT_NOT_ALLOWED": return `The selected reasoning effort is not allowed for ${name} with this model selection. Choose an enabled option or leave reasoning effort unset to use the CLI default.`;
    case "INVALID_REQUEST": return bridgeCopy.invalid;
    default: return `Local generation failed for ${name}. No draft was changed.`;
  }
}

function Identity({ result, name }: Preview) {
  const { requestedModel, effectiveModel } = result;
  if (!effectiveModel) return <p role="alert">
    <Icon name="alert" size={14} />{!requestedModel && "CLI default model · "}Model identity missing. {requestedModel
      ? `Warning: ${name} did not report a model identity for requested: ${requestedModel}. The editable local preview is retained, and this result is not a verified model match.`
      : `Warning: ${name} used its default model path and did not report which model produced this output. The editable local preview is retained, and the model identity is not verified.`}
  </p>;
  if (!requestedModel) return <p><Icon name="help" size={14} />CLI default model · CLI-reported model: {effectiveModel}</p>;
  if (requestedModel !== effectiveModel) return <p role="alert"><Icon name="alert" size={14} />Model identity mismatch. Warning: model identity mismatch on {name} (requested: {requestedModel}, reported: {effectiveModel}). The editable local preview is retained, and this result is not a verified model match.</p>;
  return <p><Icon name="check" size={14} />Verified model: {effectiveModel}</p>;
}

function batchHalt(error: BridgeError["error"], label: string, completed: number, total: number) {
  const reason = error.code === "CLI_CANCELLED" ? "Batch halted after cancellation."
    : error.code === "BRIDGE_UNAVAILABLE" && error.delivery === "unknown"
      ? "Batch halted after the local worker connection dropped or returned an unparseable reply."
      : `Batch halted because item "${label}" failed.`;
  return `${reason} Remaining ${total - completed - 1} unstarted items were not started, ${completed} completed local preview items were preserved, no automatic retries will run, and your one-shot model and reasoning-effort selection was cleared.`;
}

type ApplyDraft = (target: Target, text: string) => boolean;

export function CliPreview({ preview, apply, discard, confirm }: {
  preview: Preview;
  apply: ApplyDraft;
  discard: () => void;
  confirm: () => void;
}) {
  const { item, result, applied } = preview;
  const [text, setText] = useState(result.suggestion.content);
  const id = useId();
  return (
    <article aria-labelledby={id}>
      <h4 id={id}>{item.label} · {item.target.field}</h4>
      <Identity {...preview} />
      {applied ? <p role="status"><Icon name="check" size={14} />Applied to your local draft. Use the normal workspace save action to persist this change.</p> : <>
        <strong role="status" className="status-chip status-neutral"><Icon name="pen" size={14} />Local preview (unsaved)</strong>
        {result.suggestion.rationale && <>
          <h5>Rationale (read-only)</h5>
          <p>{result.suggestion.rationale}</p>
        </>}
        <label htmlFor={id + "-text"}>Editable preview text</label>
        <textarea id={id + "-text"} aria-describedby={id + "-help"} value={text}
          onChange={event => setText(event.target.value)} />
        <p id={id + "-help"} className="field-hint">This preview stays in your browser until you apply it to your local draft. Changes are persisted only when you use the normal workspace save action; no separate suggestion record is created on the server.</p>
        <button type="button" className="button button-primary" disabled={!text.trim()}
          onClick={() => { if (apply(item.target, text)) confirm(); }}>Apply to local draft</button>
        <button type="button" className="button button-secondary" onClick={discard}>Discard preview</button>
      </>}
    </article>
  );
}

export function CliForm({ session, controller, snapshot, siteId, items, batch, tone, editor, siteInline, ownsSite, apply }: {
  controller: GenerationModelController;
  snapshot: WiringSnapshot;
  session: CloudSession;
  siteId?: string;
  items: CliItem[];
  batch?: CliItem[];
  tone?: string;
  siteInline?: boolean;
  ownsSite?: (id: string) => boolean;
  editor?: () => Prompt["draft"];
  apply: ApplyDraft;
}) {
  const id = useId();
  const batching = useRef(false);
  const { bridge, running, live } = useCliBridge(session, snapshot, siteId,
    target => (target.kind !== "site" || (target.siteId === siteId && (!ownsSite || (siteId !== undefined && ownsSite(siteId))))) &&
      (batching.current ? batch ?? [] : items).some(item => matches(item, target)));
  const [summary, setSummary] = useState("");
  const [selection] = useState(() => createCliSelection("codex"));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [previews, setPreviews] = useState<Preview[]>([]);
  const [entry, setEntry] = useState(selection.getSnapshot().entry);
  const name = entry.displayName;
  const formKind = editor || siteInline ? "inline" : "single";
  const permitted = session.permissions.includes("ai:generate") ||
    (!!siteId && session.siteRoles?.some(g => g.siteId === siteId && g.permissions.includes("ai:generate")));

  useLayoutEffect(() => bridge.onReset(() => {
    running.current?.abort();
    running.current = null;
    batching.current = false;
    setBusy(false);
    selection.reset();
    setPreviews([]);
    setMessage("");
    setSummary("");
  }), [bridge, running, selection]);

  if (snapshot.mode !== "cli") return null;

  async function generate(queue: CliItem[]) {
    if (running.current || !permitted || !queue.length) return;
    const abort = new AbortController();
    running.current = abort;
    const isBatch = queue === batch;
    batching.current = isBatch;
    const total = queue.length;
    let completed = 0;
    setSummary("");
    setBusy(true);
    setMessage("");
    const kind = isBatch ? "batch" : formKind;
    try {
      const outcome = await controller.submit(
        async () => { throw Error("Covered CLI cannot use the generic sender"); }, kind, {
          selection, snapshot,
          run: async ({ model, reasoningEffort }) => {
              for (const item of queue) {
                if (isBatch) setSummary(`Generating locally with ${name} (${completed} of ${total} completed). Each item runs as an independent local request.`);
                const { target } = item;
                const key = `${target.kind}.${target.field}` as keyof typeof TARGET_FIELD_MAX_LENGTH;
                const draft = editor ? editor() : item.draft;
                const prompt: Prompt = {
                  target, maxChars: TARGET_FIELD_MAX_LENGTH[key], language: "zh-CN",
                  ...(draft && { draft }), ...(tone?.trim() && { tone: tone.trim() }),
                };
                // Keep a single batch choice while the visible controls are locked.
                // B5 precedes model and effort checks, even on manipulated controls.
                if (!entry.nativeInvokeSupported) selection.reset();
                else {
                  selection.selectModel(model);
                  if (reasoningEffort !== undefined) selection.selectEffort(reasoningEffort);
                }
                const result = await selection.invoke(bridge, {
                  prompt, requestId: crypto.randomUUID().replaceAll("-", ""),
                }, siteId, abort.signal);
                if (!live.current || running.current !== abort) return;
                if (!result.ok || abort.signal.aborted) {
                  const failure: BridgeError = abort.signal.aborted || result.ok
                    ? { ok: false, error: { code: "CLI_CANCELLED" } } : result;
                  setMessage(failureMessage(failure, name, prompt.maxChars, model));
                  if (isBatch) setSummary(batchHalt(failure.error, item.label, completed, total));
                  return;
                }
                setPreviews(old => [...old.filter(p => !matches(p.item, target)), { item, result, name }]);
                completed++;
              }
              if (isBatch) setSummary(`Batch finished: ${completed} of ${total} local preview items are ready for review. Your one-shot model and reasoning-effort selection has been cleared.`);
          },
        });
      if (outcome.status !== "ok" && running.current === abort) setMessage(bridgeCopy.denied);
    } finally {
      if (running.current === abort) {
        selection.reset();
        running.current = null;
        batching.current = false;
        setBusy(false);
      }
    }
  }

  const visible = previews.filter(p => p.applied || [...items, ...(batch ?? [])].some(i => matches(i, p.item.target)));
  return (
    <div className="generation-model-field" style={{ gridColumn: "1 / -1", minWidth: 0 }}>
      <CliQuotaDashboard bridge={bridge} target={items[0]?.target.kind === "site" ? { ...items[0].target, siteId } : undefined} />
      <fieldset disabled={busy || !canSubmitFor(snapshot, formKind)} style={{ minWidth: 0 }}>
        <legend>Local CLI</legend>
        <label>CLI
          <select aria-label="CLI" value={entry.cli} onChange={event => {
            selection.selectCli(event.target.value as CliId);
            setEntry(selection.getSnapshot().entry);
            setSummary("");
            setMessage("");
          }}>
            {cliCatalog.map(c => <option key={c.cli} value={c.cli}>{c.displayName}</option>)}
          </select>
        </label>
        <GenerationModelField id={id} controller={controller} snapshot={snapshot}
          kind={formKind} cliSelection={selection} />
        <strong>Local CLI data disclosure</strong>
        <p>Sending to local {name}: only this item's target kind (product or site), target field, character limit, optional tone and language, and (for product targets) this single product's name and category. No item IDs, tenant, customer, cross-item, or secret data is sent.</p>
        {!permitted && <p role="alert"><Icon name="alert" size={14} />{bridgeCopy.generateDenied}</p>}
        {items.map(item => <button key={item.target.field} className="button button-primary" type="button"
          disabled={!permitted} onClick={() => void generate([item])}>
          {siteInline ? "生成建议 · " + item.target.field : editor ? item.target.field === "description" ? "生成详情描述建议" : "生成 SEO 标题建议" : "生成文案建议"}
        </button>)}
        {batch && <>
          <p>Sending to local {name} one item at a time: each request includes only that single item's target kind (product or site), target field, character limit, optional tone and language, and (for product targets) that single product's name and category. No item IDs, tenant, customer, cross-item, or secret data is sent.</p>
          <button type="button" className="button button-secondary" disabled={!permitted || !batch.length}
            onClick={() => void generate(batch)}>一键批量补齐缺内容商品建议 ({batch.length})</button>
        </>}
      </fieldset>
      {busy && <button type="button" className="button button-secondary" onClick={() => running.current?.abort()}>
        {batching.current ? "Cancel batch" : "Cancel generation"}
      </button>}
      {message && <p role="alert"><Icon name="alert" size={14} />{message}</p>}
      {summary && <p role={message ? "alert" : "status"}><Icon name={message ? "alert" : busy ? "repeat" : "circle"} size={14} />{summary}</p>}
      {visible.length > 0 && <h3>Local draft preview</h3>}
      {visible.map(p => (
        <CliPreview key={p.result.requestId} preview={p} apply={apply}
          confirm={() => setPreviews(old => old.map(x => x === p ? { ...x, applied: true } : x))}
          discard={() => setPreviews(old => old.filter(x => x !== p))} />
      ))}
    </div>
  );
}
