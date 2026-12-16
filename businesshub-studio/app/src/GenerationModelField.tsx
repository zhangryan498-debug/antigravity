// A1r2 F2-S2: model selector block for a generation form. Renders nothing in
// legacy mode (the form keeps its provider dropdown), the Copy-1 mode rows
// (D4-10 legacy CLI, D4-07A forbidden, D4-08 first-load failure) without a selector,
// and otherwise the read-only provider plus the D4 selector.
import { useId, useSyncExternalStore } from "react";
import { Icon } from "./Icon";
import { quotaCopy } from "./domain/cliQuota";
import type { CliSelection } from "./domain/modelSelector";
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
  cliSelection?: CliSelection;
};

export function GenerationModelField({ id, kind, snapshot, controller, cliSelection }: GenerationModelFieldProps) {
  if (snapshot.mode === "legacy") return null;
  return (
    <div id={id} className="generation-model-field" style={{ gridColumn: "1 / -1" }}>
      {snapshot.mode === "cli" && (cliSelection
        ? <CliModelControls selection={cliSelection} />
        : <p role="status"><Icon name="help" size={14} />{D4["D4-10"]}</p>)}
      {snapshot.mode === "forbidden" ? <p role="alert"><Icon name="alert" size={14} />{D4["D4-07A"]}</p> : null}
      {snapshot.mode === "failed" ? (
        <>
          <p role="alert"><Icon name="alert" size={14} />{D4["D4-08"]}</p>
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

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { useCustomGeneration } from "./useGenerationModelSelector";
import { D4_SETTINGS_UI_COPY } from "./domain/defaultModelSettings";
import {
  batchCopy, generationCopy as copy, connectionCopy, CUSTOM_ENDPOINT_COPY, REASONING_EFFORTS,
  fillTemplate, pricingStatus, pricingCopy, type ReasoningEffort,
} from "./domain/customEndpoint";
import { CloudApiError, canReadSpendAlerts, customSettingsClient, type CloudSession } from "./domain/cloudClient";
import { canResumeConfig, resultWarnings, remainingTargets, deliverSpendAlerts, type SpendNotice } from "./domain/modelSelectorCustom";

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
      disabled={busy || loading || custom.paused} aria-busy={loading}>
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
        {selection?.ok && <p role="status"><Icon name="help" size={14} />{fillTemplate(copy.summary, {
          endpointOrigin: new URL(config.baseUrl).origin, protocol: config.protocol,
          modelId: selection.model, pricingStatus: price.badge,
        })}</p>}
      </>}
      <div id={active ? id : undefined}>
        {problem && <p role="alert"><Icon name="alert" size={14} />{problem}</p>}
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
      <strong><Icon name="alert" size={14} />{badge}</strong> {message}
    </div>
  )) ?? null;
}

function SpendAlerts({ session, generation }: { session: CloudSession; generation?: number }) {
  const [display, setDisplay] = useState<{ notice: SpendNotice; dismiss: () => void }>();
  const refresh = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    let controller: AbortController | undefined;
    let timer: number | undefined;
    function reset() {
      controller?.abort();
      window.clearInterval(timer);
      setDisplay(undefined);
      refresh.current = () => {};
    }
    function start() {
      reset();
      if (document.visibilityState === "hidden" || !canReadSpendAlerts(session)) return;
      controller = new AbortController();
      const { signal } = controller;
      const ready = () => !signal.aborted && document.visibilityState !== "hidden" && canReadSpendAlerts(session);
      const client = customSettingsClient(session, signal);
      const present = (notice: SpendNotice) => new Promise<void>(resolve => {
        const dismiss = () => {
          signal.removeEventListener("abort", dismiss);
          if (!signal.aborted) setDisplay(undefined);
          resolve();
        };
        signal.addEventListener("abort", dismiss, { once: true });
        setDisplay({ notice, dismiss });
      });
      let running = false;
      let queued = false;
      async function refreshAlerts() {
        if (running) {
          queued = true;
          return;
        }
        running = true;
        try {
          do {
            queued = false;
            await deliverSpendAlerts(client, ready, present, current => {
              window.clearInterval(timer);
              timer = window.setInterval(() => {
                if (!signal.aborted && !current()) start();
              }, 1000);
            });
          } while (queued && ready());
        } catch (error) {
          // An uncertain claim is never presented or automatically retried.
          if (!signal.aborted && error instanceof CloudApiError && [401, 403].includes(error.statusCode)) reset();
        } finally {
          running = false;
        }
      }
      refresh.current = refreshAlerts;
      void refreshAlerts();
    }
    document.addEventListener("visibilitychange", start);
    start();
    return () => {
      document.removeEventListener("visibilitychange", start);
      reset();
    };
  }, [session]);
  useEffect(() => {
    if (generation) refresh.current();
  }, [generation]);
  if (!display) return null;
  const { notice, dismiss } = display;
  return <div style={{ gridColumn: "1 / -1", minWidth: 0, overflowWrap: "anywhere" }}>
    <p role="status"><Icon name="alert" size={14} />{notice.notification}</p>
    <dialog open aria-label={notice.title} style={{ position: "static", width: "auto", maxWidth: "100%",
      boxSizing: "border-box", background: "var(--surface-soft)", color: "inherit", border: "1px solid var(--line-strong)",
      borderRadius: "var(--radius-lg)" }}>
      <strong>{notice.title}</strong>
      <p>{notice.message}</p>
      <button type="button" className="button button-secondary" onClick={dismiss}>{notice.dismiss}</button>
    </dialog>
  </div>;
}

export function modelRejectionMessage(name: string, model?: string) {
  const modelId = model?.replace(/\p{Cc}/gu, "").trim().slice(0, 128) ?? "";
  return `Model "${modelId}" is not on the reviewed static model list for ${name}. Choose an allowed model from the list, or leave the model unset to use ${name}'s default model.`;
}

export function CliModelControls({ selection }: { selection: CliSelection }) {
  const id = useId();
  const { entry, model, reasoningEffort, allowed, efforts, error, rejectedModel } = useSyncExternalStore(
    selection.subscribe, selection.getSnapshot, selection.getSnapshot,
  );
  const name = entry.displayName;
  const invalidModel = error === "LLM_MODEL_NOT_ALLOWED";
  const invalidEffort = error === "CLI_REASONING_EFFORT_NOT_ALLOWED";
  const hint = !allowed.length
    ? `Reasoning effort is fixed by ${name} for the current model selection and cannot be overridden here.`
    : efforts.some(item => !allowed.includes(item))
      ? "Disabled reasoning-effort options are not supported for this CLI and model selection."
      : null;
  return (
    <div className="form-grid cli-controls">
      <div className="form-field">
        <label htmlFor={id + "-model"}>CLI model (this invocation only)</label>
        <select id={id + "-model"} value={model ?? ""} aria-invalid={invalidModel}
          aria-describedby={id + "-model-help"} autoComplete="off"
          onChange={event => selection.selectModel(event.target.value || undefined)}>
          <option value="">{quotaCopy.defaultModel}</option>
          {entry.models.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
        <div id={id + "-model-help"} className="field-hint">
          Applies to this request only and is not saved as a preference. Only models from this CLI's reviewed static list can be selected.
          {invalidModel ? (
            <p role="alert" className="field-error"><Icon name="alert" size={14} />{modelRejectionMessage(name, rejectedModel)}</p>
          ) : (
            <p role="status"><Icon name="help" size={14} />{model === undefined
              ? `When no model is specified, ${name} uses its default model.`
              : `Selected model "${model}" will be invoked directly on ${name} for this request.`}</p>
          )}
        </div>
      </div>
      <div className="form-field">
        <label htmlFor={id + "-effort"}>Reasoning effort (this invocation only)</label>
        <select id={id + "-effort"} value={reasoningEffort ?? ""} disabled={!allowed.length}
          aria-describedby={id + "-effort-help"} aria-invalid={invalidEffort} autoComplete="off"
          onChange={event => selection.selectEffort(event.target.value || undefined)}>
          <option value="">Use CLI default reasoning effort</option>
          {efforts.map(item => <option key={item} value={item} disabled={!allowed.includes(item)}>{item}</option>)}
        </select>
        <div id={id + "-effort-help"} className="field-hint">
          Applies to this request only using this CLI's reviewed static reasoning-effort options.
          {hint && <p>{hint}</p>}
          {invalidEffort && (
            <p role="alert" className="field-error"><Icon name="alert" size={14} />{`The selected reasoning effort is not allowed for ${name} with this model selection. Choose an enabled option or leave reasoning effort unset to use the CLI default.`}</p>
          )}
        </div>
      </div>
      {error && (
        <button type="button" className="button button-secondary" onClick={() => invalidModel ? selection.reset() : selection.selectEffort()}>
          {invalidModel ? quotaCopy.defaultModel : "Use CLI default reasoning effort"}
        </button>
      )}
    </div>
  );
}

export function CustomBatchResult({ custom, busy, resume }: {
  custom: ReturnType<typeof useCustomGeneration>; busy: boolean; resume: (decision: { productsApproved: boolean }) => void;
}) {
  const { state, config, cancelBatch } = custom;
  const batch = state?.batch;
  const [confirmed, setConfirmed] = useState(false);
  if (!batch) return null;
  const prompt = batch.pause && batchCopy[batch.pause];
  const remaining = remainingTargets(batch);
  const endpointOrigin = config && new URL(config.baseUrl).origin;
  const needsConsent = batch.renewConsent;
  const canResume = config && canResumeConfig(config, batch);
  return <section style={{ minWidth: 0, overflowWrap: "anywhere" }} aria-label="批量生成结果">
    {batch.message && <p className={batch.state === "halted" ? "cloud-error-banner" : "m2-notice"} role={batch.state === "halted" ? "alert" : "status"}>
      <Icon name={batch.state === "halted" ? "alert" : "help"} size={14} />{batch.message}
    </p>}
    {prompt && <div className="m2-notice" style={{ flexDirection: "column" }}>
      <strong role="alert"><Icon name="pause" size={14} />{prompt[0]}</strong>
      {canResume && endpointOrigin ? <>
        <p>{fillTemplate(prompt[1], { completedCount: String(batch.createdCount),
          remainingCount: String(remaining.length), endpointOrigin })}</p>
        <p>{config.configName} · r{batch.reviewedRevision} · {endpointOrigin} · {batch.choice.model || config.defaultModelId} {batch.choice.reasoningEffort}</p>
        <p>继续后将逐条提交剩余字段，已完成的字段不会重复提交。</p>
        {needsConsent && <>
          <strong>{connectionCopy.disclosure}</strong>
          <p>{connectionCopy.products}</p>
          <p>{connectionCopy.site}</p>
          <p>{connectionCopy.excluded}</p>
          <p>{connectionCopy.boundary}</p>
          <p>{fillTemplate(connectionCopy.summary, { endpointOrigin, protocol: config.protocol })}</p>
          <label><input type="checkbox" style={{ width: "auto" }} checked={confirmed} disabled={busy}
            onChange={event => setConfirmed(event.target.checked)} />{fillTemplate(connectionCopy.approve, { endpointOrigin })}</label>
        </>}
        <button type="button" className="button button-primary" disabled={busy || (needsConsent && !confirmed)}
          onClick={() => resume({ productsApproved: confirmed })}>{prompt[2]}</button>
      </> : <p role="alert"><Icon name="alert" size={14} />{copy.CONFIG_UNAVAILABLE}</p>}
      <button type="button" className="button button-secondary" disabled={busy} onClick={cancelBatch}>{prompt[3]}</button>
    </div>}
    {batch.items.map(({ id, target, custom: receipt }) => <div key={id}>
      <strong>{target.kind === "product" && target.productId} · {target.field}</strong>
      {receipt.usageStatus === "returned" && <span> · 输入 {receipt.inputTokens} · 输出 {receipt.outputTokens}</span>}
      {receipt.spendCalculated && <span> · USD {receipt.costUsd}</span>}
      <CustomResultWarnings warnings={resultWarnings(receipt)} />
    </div>)}
  </section>;
}
