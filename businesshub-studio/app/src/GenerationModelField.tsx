// A1r2 F2-S2: model selector block for a generation form. Renders nothing in
// legacy mode (the form keeps its provider dropdown), the Copy-1 mode rows
// (D4-10 CLI, D4-07A forbidden, D4-08 first-load failure) without a selector,
// and otherwise the read-only provider plus the D4 selector.
import { ModelSelector } from "./ModelSelector";
import { D4_SELECTOR_COPY } from "./useGenerationModelSelector";
import {
  D4,
  providerDisplay,
  viewFor,
  type FormKind,
  type GenerationModelController,
  type WiringSnapshot,
} from "./domain/modelSelectorWiring";

// Not in Copy-1 (gap G-2): bracketed placeholders until Copy-2 supplies rows.
export const PROVIDER_LABEL_PLACEHOLDER = "[Provider]";
export const RELOAD_MODELS_PLACEHOLDER = "[Reload models]";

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
            {RELOAD_MODELS_PLACEHOLDER}
          </button>
        </>
      ) : null}
      {snapshot.mode === "a1" && snapshot.provider ? (
        <p className="generation-model-provider">
          {PROVIDER_LABEL_PLACEHOLDER} {providerDisplay(snapshot.provider)}
        </p>
      ) : null}
      {snapshot.mode === "a1" || snapshot.mode === "probing" ? (
        <ModelSelector view={viewFor(snapshot, kind)} onSelect={(value) => controller.select(value, kind)} copy={D4_SELECTOR_COPY} />
      ) : null}
    </div>
  );
}
