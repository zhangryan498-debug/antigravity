import { useLayoutEffect } from "react";
import { TARGET_FIELD_MAX_LENGTH, type CliId, type Generated, type Prompt, type Target } from "../../local-worker/cliContract";
import type { CloudSession, SuggestionTarget } from "./domain/cloudClient";
import { createBridge, type BridgeError, type LiveSession } from "./domain/cliBridgeClient";
import { createCliSelection } from "./domain/modelSelectorCli";
import { GenerationModelController } from "./domain/modelSelectorWiring";
import { GenerationModelField } from "./GenerationModelField";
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
        <strong>{quotaCopy.unavailable}</strong>
        <p>{quotaCopy.unavailableText}</p>
      </>}
      {reading.status === "exhausted" && <>
        <strong>{quotaCopy.exhausted}</strong>
        <p>{quotaCopy.exhaustedText}</p>
        <p className="field-hint">{bridgeCopy.exhausted}</p>
      </>}
    </div>
  );
}

export function QuotaReading({ card }: { card: QuotaCard }) {
  switch (card.status) {
    case "idle": return null;
    case "loading": return <p role="status">{card.copy}</p>;
    case "denied": return <p role="alert">{card.copy}</p>;
    case "unavailable":
      if (card.error?.error.code === "ACCESS_DENIED") return <p role="alert">{bridgeCopy.denied}</p>;
      return (
        <div role="status">
          <strong>{card.badge}</strong>
          <p>{card.copy}</p>
          <p className="field-hint">{card.detail}</p>
        </div>
      );
    case "windows":
      return (
        <div role="status">
          {card.windows.map((reading, i) => <WindowReading key={i} reading={reading} />)}
          {card.helper && <p>{card.helper}</p>}
          <dl><dt>{quotaCopy.refreshed}</dt><dd><time dateTime={card.refreshedAt}>{card.refreshedAt}</time></dd></dl>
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
  return (
    <>
      <div className="cloud-form-actions">
        <button type="button" className="button button-primary" disabled={!quota || pending > 0}
          onClick={() => { setAll(true); void quota?.refreshAll(); }}>
          {bridgeCopy.refreshAll}
        </button>
      </div>
      <p role="status">{all && refreshSummary(cards.length - pending, failed)}</p>
      <div className="cli-quota-cards">
        {cards.map(({ cli, displayName, card }) => (
          <article className="card" key={cli} aria-labelledby={id + cli}>
            <h3 id={id + cli}>{quotaCopy.cli} · {displayName}</h3>
            <button type="button" className="button button-secondary" aria-describedby={id + cli}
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

export function CliQuotaDashboard({ bridge }: { bridge: Bridge }) {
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
    const result = await bridge.pair(code.current);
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
      {notice && <p role={notice === bridgeCopy.confirmed ? "status" : "alert"}>{notice}</p>}
      {state ? (
        <>
          <div className="cloud-form-actions">
            <strong role="status">{bridgeCopy.paired}</strong>
            <button type="button" ref={disconnect} className="button button-secondary" disabled={busy}
              onClick={() => { restoreFocus.current = true; void unpair(); }}>
              {bridgeCopy.disconnect}
            </button>
          </div>
          {state.visible ? <QuotaCards key={state.generation} bridge={bridge} /> : <p role="alert">{bridgeCopy.quotaDenied}</p>}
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
            <strong>{quotaCopy.unavailable}</strong>
            <p>{quotaCopy.unavailableText}</p>
            <p>{bridgeCopy.unpaired}</p>
          </div>
        </>
      )}
    </section>
  );
}

export function useCliMode(session: CloudSession | null, editor?: string | null) {
  const [enabled, setEnabled] = useState(false);
  const [previous, setPrevious] = useState({ session, editor });
  if (previous.editor !== editor || previous.session?.token !== session?.token ||
      previous.session?.user.id !== session?.user.id || previous.session?.tenant.id !== session?.tenant.id ||
      previous.session?.role !== session?.role ||
      JSON.stringify(previous.session?.permissions) !== JSON.stringify(session?.permissions) ||
      JSON.stringify(previous.session?.siteRoles) !== JSON.stringify(session?.siteRoles)) {
    setPrevious({ session, editor });
    setEnabled(false);
  }
  return {
    active: enabled && !!session,
    control: (disabled: boolean) => (
      <label>
        <input type="checkbox" checked={enabled} disabled={disabled}
          onChange={e => setEnabled(e.target.checked)} /> Local CLI
      </label>
    ),
  };
}

export type CliItem = { label: string; target: Target; draft?: Prompt["draft"] };
type Preview = { item: CliItem; result: Generated; name: string };

function matches(item: CliItem, target: SuggestionTarget) {
  return item.target.field === target.field && (target.kind === "product"
    ? item.target.kind === "product" && target.productId === item.target.productId
    : item.target.kind === "site");
}

function failureMessage(result: BridgeError, name: string) {
  const { error } = result;
  switch (error.code) {
    case "ACCESS_DENIED": return result.status === 401 ? bridgeCopy.expired : bridgeCopy.denied;
    case "BRIDGE_UNAVAILABLE": return error.delivery === "unsent" ? bridgeCopy.unsent : bridgeCopy.uncertain;
    case "CLI_NATIVE_OUTPUT_UNSUPPORTED": return bridgeCopy.native;
    case "CLI_CONCURRENCY_LIMITED": return bridgeCopy.busy;
    case "BRIDGE_BODY_TOO_LARGE": return bridgeCopy.tooLarge;
    case "CLI_TIMEOUT": return bridgeCopy.timeout;
    case "CLI_CANCELLED": return bridgeCopy.cancelInvoke;
    case "LLM_MODEL_NOT_ALLOWED": case "CLI_REASONING_EFFORT_NOT_ALLOWED": return "";
    case "INVALID_REQUEST": return bridgeCopy.invalid;
    default: return `Local generation failed for ${name}. No draft was changed.`;
  }
}

function Identity({ result, name }: Preview) {
  const { requestedModel, effectiveModel } = result;
  if (!effectiveModel) return <p role="alert">
    {!requestedModel && "CLI default model · "}Model identity missing. {requestedModel
      ? `Warning: ${name} did not report a model identity for requested: ${requestedModel}. The editable local preview is retained, and this result is not a verified model match.`
      : `Warning: ${name} used its default model path and did not report which model produced this output. The editable local preview is retained, and the model identity is not verified.`}
  </p>;
  if (!requestedModel) return <p>CLI default model · CLI-reported model: {effectiveModel}</p>;
  if (requestedModel !== effectiveModel) return <p role="alert">Model identity mismatch. Warning: model identity mismatch on {name} (requested: {requestedModel}, reported: {effectiveModel}). The editable local preview is retained, and this result is not a verified model match.</p>;
  return <p>Verified model: {effectiveModel}</p>;
}

export function CliForm({ session, siteId, items, batch, tone, editor, apply }: {
  session: CloudSession;
  siteId?: string;
  items: CliItem[];
  batch?: CliItem[];
  tone?: string;
  editor?: () => Prompt["draft"];
  apply?: (field: string, text: string) => void;
}) {
  const id = useId();
  const live = useRef<LiveSession | null>(null);
  const running = useRef<AbortController | null>(null);
  const batching = useRef(false);
  const [epoch] = useState(() => crypto.randomUUID());
  const [bridge] = useState(() => createBridge(() => live.current));
  const [selection] = useState(() => createCliSelection("codex"));
  const [controller] = useState(() => new GenerationModelController({ cli: true }));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [previews, setPreviews] = useState<Preview[]>([]);
  const [entry, setEntry] = useState(selection.getSnapshot().entry);
  const name = entry.displayName;
  const permitted = session.permissions.includes("ai:generate") ||
    (!!siteId && session.siteRoles?.some(g => g.siteId === siteId && g.permissions.includes("ai:generate")));

  useLayoutEffect(() => {
    live.current = {
      session, sessionEpoch: epoch, activeMode: "cli", activeSiteId: siteId,
      owns: target => (batching.current ? batch ?? [] : items).some(item => matches(item, target)),
    };
    bridge.sync();
  });
  useLayoutEffect(() => {
    const unsubscribe = bridge.onReset(() => {
      selection.reset();
      setPreviews([]);
      setMessage("");
    });
    return () => {
      unsubscribe();
      live.current = null;
      running.current?.abort();
      void bridge.disconnect();
    };
  }, [bridge, selection]);

  async function generate(queue: CliItem[]) {
    if (running.current || !permitted || !queue.length) return;
    const abort = new AbortController();
    running.current = abort;
    batching.current = queue === batch;
    setBusy(true);
    setMessage("");
    const { model, reasoningEffort } = selection.getSnapshot();
    try {
      for (const item of queue) {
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
        if (!live.current) return;
        if (!result.ok || abort.signal.aborted) {
          const copy = abort.signal.aborted ? bridgeCopy.cancelInvoke :
            !result.ok ? failureMessage(result, name) : "";
          setMessage(copy.replace("<cliName>", name));
          break;
        }
        setPreviews(old => [...old.filter(p => !matches(p.item, target)), { item, result, name }]);
      }
    } finally {
      running.current = null;
      batching.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="generation-model-field" style={{ gridColumn: "1 / -1", minWidth: 0 }}>
      <CliQuotaDashboard bridge={bridge} />
      <fieldset disabled={busy} style={{ minWidth: 0 }}>
        <legend>Local CLI</legend>
        <label>CLI
          <select aria-label="CLI" value={entry.cli} onChange={event => {
            selection.selectCli(event.target.value as CliId);
            setEntry(selection.getSnapshot().entry);
            setMessage("");
          }}>
            {cliCatalog.map(c => <option key={c.cli} value={c.cli}>{c.displayName}</option>)}
          </select>
        </label>
        <GenerationModelField id={id} controller={controller} snapshot={controller.getSnapshot()}
          kind={editor ? "inline" : "single"} cliSelection={selection} />
        <strong>Local CLI data disclosure</strong>
        <p>Sending to local {name}: only this item's target kind (product or site), target field, character limit, optional tone and language, and (for product targets) this single product's name and category. No item IDs, tenant, customer, cross-item, or secret data is sent.</p>
        {!permitted && <p role="alert">{bridgeCopy.generateDenied}</p>}
        {items.map(item => <button key={item.target.field} className="button button-primary" type="button"
          disabled={!permitted} onClick={() => void generate([item])}>
          {editor ? item.target.field === "description" ? "生成详情描述建议" : "生成 SEO 标题建议" : "生成文案建议"}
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
      {message && <p role="alert">{message}</p>}
      {previews.filter(p => [...items, ...(batch ?? [])].some(i => matches(i, p.item.target))).map(p => (
        <article key={p.result.requestId}>
          <Identity {...p} />
          <label>{p.item.label} · {p.item.target.field}
            <textarea defaultValue={p.result.suggestion.content} />
          </label>
          {apply && <button type="button" className="button button-secondary" onClick={event => {
            const text = event.currentTarget.closest("article")?.querySelector("textarea")?.value;
            if (text) apply(p.item.target.field, text);
          }}>Apply to draft</button>}
        </article>
      ))}
    </div>
  );
}
