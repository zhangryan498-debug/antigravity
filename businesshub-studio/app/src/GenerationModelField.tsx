// A1r2 F2-S2: model selector block for a generation form. Renders nothing in
// legacy mode (the form keeps its provider dropdown), the Copy-1 mode rows
// (D4-10 legacy CLI, D4-07A forbidden, D4-08 first-load failure) without a selector,
// and otherwise the read-only provider plus the D4 selector.
import { useId, useSyncExternalStore } from "react";
import { quotaCopy } from "./domain/cliQuota";
import type { CliSelection } from "./domain/modelSelectorCli";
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
        : <p role="status">{D4["D4-10"]}</p>)}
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
            <p role="alert" className="field-error">{modelRejectionMessage(name, rejectedModel)}</p>
          ) : (
            <p role="status">{model === undefined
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
            <p role="alert" className="field-error">{`The selected reasoning effort is not allowed for ${name} with this model selection. Choose an enabled option or leave reasoning effort unset to use the CLI default.`}</p>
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
