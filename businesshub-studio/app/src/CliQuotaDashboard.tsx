import { useEffect, useId, useReducer, useRef, useState } from "react";
import { cliCatalog } from "../../local-worker/cliCatalog";
import type { Amount, WindowResult } from "../../local-worker/cliContract";
import type { createBridge } from "./domain/cliBridgeClient";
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
