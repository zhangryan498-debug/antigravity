// A1r2 F2-S2: model selector block for a generation form. Renders nothing in
// legacy mode (the form keeps its provider dropdown), the Copy-1 mode rows
// (D4-10 CLI, D4-07A forbidden, D4-08 first-load failure) without a selector,
// and otherwise the read-only provider plus the D4 selector.
import { ModelSelector } from "./ModelSelector";
import { D4_SELECTOR_COPY } from "./useGenerationModelSelector";
import {
  D4,
  D4_ADDENDUM,
  providerDisplay,
  viewFor,
  type FormKind,
  type GenerationModelController,
  type WiringSnapshot,
} from "./domain/modelSelectorWiring";

// Copy-1A addendum rows (gap G-2): D4-A-01 provider prefix, D4-A-02 reload action.
export const PROVIDER_LABEL = D4_ADDENDUM["D4-A-01"];
export const RELOAD_MODELS_LABEL = D4_ADDENDUM["D4-A-02"];

export type GenerationModelFieldProps = {
  /** Referenced by the form's submit controls through `aria-describedby`. */
  id: string;
  kind: FormKind;
  snapshot: WiringSnapshot;
  controller: GenerationModelController;
};

export function GenerationModelField({ id, kind, snapshot, controller }: GenerationModelFieldProps) {
  if (snapshot.mode === "legacy") return null;
  return (
    <div id={id} className="generation-model-field" style={{ gridColumn: "1 / -1" }}>
      {snapshot.mode === "cli" ? <p role="status">{D4["D4-10"]}</p> : null}
      {snapshot.mode === "forbidden" ? <p role="alert">{D4["D4-07A"]}</p> : null}
      {snapshot.mode === "failed" ? (
        <>
          <p role="alert">{D4["D4-08"]}</p>
          <button type="button" className="button button-secondary" onClick={controller.reload}>
            {RELOAD_MODELS_LABEL}
          </button>
        </>
      ) : null}
      {snapshot.mode === "a1" && snapshot.provider ? (
        <p className="generation-model-provider">
          {PROVIDER_LABEL}{providerDisplay(snapshot.provider)}
        </p>
      ) : null}
      {snapshot.mode === "a1" || snapshot.mode === "probing" ? (
        <ModelSelector view={viewFor(snapshot, kind)} onSelect={(value) => controller.select(value, kind)} copy={D4_SELECTOR_COPY} />
      ) : null}
    </div>
  );
}

import { useEffect, useState } from "react";
import type { useCustomGeneration } from "./useGenerationModelSelector";
import { D4_SETTINGS_UI_COPY } from "./domain/defaultModelSettings";
import {
  generationCopy as copy, connectionCopy, CUSTOM_ENDPOINT_COPY, REASONING_EFFORTS,
  fillTemplate, pricingStatus, pricingCopy, type ReasoningEffort,
} from "./domain/customEndpoint";
import { canReadSpendAlerts, customSettingsClient, type CloudSession } from "./domain/cloudClient";
import { type resultWarnings, spendNotice } from "./domain/modelSelectorCustom";

function editSettings() {
  const heading = Array.from(document.querySelectorAll("h2")).find(h => h.textContent === D4_SETTINGS_UI_COPY.heading);
  const toggle = heading?.parentElement?.querySelector("button");
  if (toggle?.getAttribute("aria-expanded") === "false") toggle.click();
  toggle?.focus();
}

export function CustomGenerationField({ id, custom, busy, showSettings = true }: {
  id: string; custom: ReturnType<typeof useCustomGeneration>; busy: boolean; showSettings?: boolean;
}) {
  const { state, config, selection, choose, select, reload, active } = custom;
  if (!state || (state.enabled === false && !active)) return null;
  const { choice, retired, configs, loading } = state;
  const problem = state.error || (selection && !selection.ok ? selection.error : "");
  const selectedModel = choice.model || config?.defaultModelId || "";
  const price = pricingCopy(pricingStatus(config?.prices.find(row => row.model === selectedModel.trim())));
  return (
    <>
    {state.enabled && canReadSpendAlerts(state.session) && (
      <SpendAlerts session={state.session} generation={state.generation} />
    )}
    <fieldset className="generation-model-field" style={{ gridColumn: "1 / -1", minWidth: 0, overflowWrap: "anywhere" }}
      disabled={busy || loading} aria-busy={loading}>
      <legend>{copy.config}</legend>
      {configs.length > 0 || active ? (
        <select aria-label={copy.config} value={state.selected} onChange={e => select(e.target.value)}>
          <option value="">{D4["D4-02A"]}</option>
          {active && !config && <option value={state.selected} disabled>{connectionCopy.unavailable}</option>}
          {configs.map(row => <option key={row.id} value={row.id}>
            {row.configName}{row.inactive ? " · " + connectionCopy.inactive : ""}
          </option>)}
        </select>
      ) : null}
      <button type="button" className="button button-secondary" onClick={reload}>{connectionCopy.reload}</button>
      {config && !retired && !config.inactive && <>
        <label>{CUSTOM_ENDPOINT_COPY.form.presetLabel}
          <select value={config.presetModels.includes(choice.model) ? choice.model : ""}
            onChange={e => choose({ ...choice, model: e.target.value })}>
            <option value="">{config.defaultModelId ?? CUSTOM_ENDPOINT_COPY.form.defaultModelLabel}</option>
            {config.presetModels.map(model => <option key={model}>{model}</option>)}
          </select>
        </label>
        <label>{copy.model[0]}
          <input value={choice.model} placeholder={config.defaultModelId ?? ""} aria-describedby={id + "-help"}
            onChange={e => choose({ ...choice, model: e.target.value })} />
        </label>
        <p id={id + "-help"}>{copy.model[1]}</p>
        {config.supportsReasoningEffort && <label>{copy.effort}
          <select value={choice.reasoningEffort ?? ""} onChange={e => choose({ ...choice,
            reasoningEffort: (e.target.value || undefined) as ReasoningEffort | undefined })}>
            <option value="">{CUSTOM_ENDPOINT_COPY.form.reasoningEffortLabel}{config.reasoningEffort
              ? " · " + CUSTOM_ENDPOINT_COPY.form.reasoningEffortOptions[config.reasoningEffort] : ""}</option>
            {REASONING_EFFORTS.map(value => <option key={value} value={value}>
              {CUSTOM_ENDPOINT_COPY.form.reasoningEffortOptions[value]}
            </option>)}
          </select>
        </label>}
        <p>{copy.override}</p>
        {config.pin && <button type="button" className="button button-secondary"
          onClick={() => choose(config.pin!)}>{copy.recovery[1]} · {config.pin.model}</button>}
        {selection?.ok && <p role="status">{fillTemplate(copy.summary, {
          endpointOrigin: new URL(config.baseUrl).origin, protocol: config.protocol,
          modelId: selection.model, pricingStatus: price.badge,
        })}</p>}
      </>}
      <div id={active ? id : undefined}>
        {problem && <p role="alert">{problem}</p>}
        {config && retired && <>
          <p>{retired.model} {retired.reasoningEffort}</p>
          <button type="button" className="button button-secondary" disabled={config.inactive ||
            (!!retired.reasoningEffort && !config.supportsReasoningEffort)}
            onClick={() => choose(retired)}>{copy.retired[1]}</button>
          <button type="button" className="button button-secondary" onClick={() => choose({ model: "" })}>{copy.retired[2]}</button>
        </>}
        {problem && showSettings && <button type="button" className="button button-secondary" onClick={editSettings}>{copy.recovery[0]}</button>}
        {active && <button type="button" className="button button-secondary" onClick={() => select("")}>{copy.recovery[2]}</button>}
      </div>
    </fieldset>
    </>
  );
}

export function CustomResultWarnings({ warnings }: { warnings?: ReturnType<typeof resultWarnings> }) {
  return warnings?.map(({ badge, message }) => (
    <div role="alert" className="cloud-error-banner" key={badge} style={{ overflowWrap: "anywhere" }}>
      <strong>{badge}</strong> {message}
    </div>
  )) ?? null;
}

// Shared by the workbench and Catalog for this page session only.
const seenSpendAlerts = new Set<string>();
type SpendMessage = NonNullable<ReturnType<typeof spendNotice>>;

function SpendAlerts({ session, generation }: { session: CloudSession; generation?: number }) {
  const [display, setDisplay] = useState<{ day: string; messages: SpendMessage[] }>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void customSettingsClient(session, signal).alerts().then(summary => {
      if (signal.aborted) return;
      const { localDay, alerts } = summary;
      if (!summary.enabled || !localDay || !alerts.length || !summary.timezone || !summary.ceilingMicros) {
        setDisplay(undefined);
        return;
      }
      const messages: SpendMessage[] = [];
      for (const { threshold, totalUsdMicros } of alerts) {
        for (const channel of ["in-app", "modal"] as const) {
          const notice = spendNotice(session, summary, {
            route: { tenantId: session.tenant.id, userId: session.user.id, localDay, threshold, channel },
            display: { totalSpendUsd: totalUsdMicros / 1e6 },
          }, seenSpendAlerts);
          if (notice) messages.push(notice);
        }
      }
      setDisplay(previous => ({
        day: localDay,
        messages: previous?.day === localDay ? [...previous.messages, ...messages] : messages,
      }));
    }).catch(() => { /* Advisory reads never change generation state. */ });
    return () => controller.abort();
  }, [session, generation]);
  if (!display?.messages.length) return null;
  return <div style={{ gridColumn: "1 / -1", minWidth: 0, overflowWrap: "anywhere" }}>
    {display.messages.map(message => (
      <CustomSpendNotice key={display.day + message.message} notice={message} />
    ))}
  </div>;
}

export function CustomSpendNotice({ notice }: { notice: NonNullable<ReturnType<typeof spendNotice>> }) {
  const [dismissed, dismiss] = useState(false);
  if (!notice.title) return <p role="status">{notice.message}</p>;
  if (dismissed) return null;
  return <dialog open aria-label={notice.title} style={{ position: "static", width: "auto", maxWidth: "100%",
    boxSizing: "border-box", background: "var(--surface-soft)", color: "inherit", border: "1px solid var(--line-strong)",
    borderRadius: "var(--radius-lg)" }}>
    <strong>{notice.title}</strong>
    <p>{notice.message}</p>
    <button type="button" className="button button-secondary" onClick={() => dismiss(true)}>{notice.dismiss}</button>
  </dialog>;
}
