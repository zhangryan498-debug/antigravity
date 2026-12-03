// A1r2 F2-S1: D4 model selector component, wired into the generation forms by
// F2-S2 (./useGenerationModelSelector). Controlled by a SelectorView.
import { useId, useState, type KeyboardEvent } from "react";
import {
  DEFAULT_VALUE,
  selectorKey,
  type SelectorOption,
  type SelectorView,
} from "./domain/modelSelector";
import { D4, fillModel } from "./domain/modelSelectorWiring";

// Default copy. Rows covered by the accepted Copy-1 table use it verbatim; the
// bracketed rows (label, loading, confirming) have no Copy-1 row yet and stay
// placeholders until Copy-1A / Copy-2-S2.
export const MODEL_SELECTOR_PLACEHOLDER_COPY = {
  label: "[Model]",
  useDefault: (_model: string | null) => D4["D4-02A"],
  soleModel: (model: string) => fillModel(D4["D4-05"], model),
  unavailable: (model: string) => fillModel(D4["D4-03"], model),
  clearsRemembered: (model: string | null) => fillModel(D4["D4-12"], model),
  empty: D4["D4-09A"],
  loading: "[Loading models]",
  confirming: "[Confirming saved model]",
  listError: D4["D4-08"],
  defaultUnavailable: (model: string | null) => fillModel(D4["D4-09D"], model),
  locked: (model: string) => fillModel(D4["D4-09C"], model),
} as const;

/** Copy contract. F2-S2 passes the Copy-1 zh-CN rows; omitted rows keep the placeholders. */
export type ModelSelectorCopy = {
  label: string;
  useDefault: (model: string | null) => string;
  soleModel: (model: string) => string;
  unavailable: (model: string) => string;
  /** D4-12 names the default model the submission will use. */
  clearsRemembered: string | ((model: string | null) => string);
  empty: string;
  loading: string;
  confirming: string;
  listError: string;
  /** D4-09D names the unavailable default when server metadata has a label. */
  defaultUnavailable: string | ((model: string | null) => string);
  locked: (model: string) => string;
  /** D4-09B: submit is blocked by a remembered model that is no longer eligible. */
  rememberedBlocked?: string;
  /** D4-02B: effective default line, shown while the default is selected. */
  effectiveDefault?: (model: string) => string;
  /** D4-04: helper line under the selector. */
  helper?: string;
};

const text = (row: string | ((model: string | null) => string), model: string | null): string =>
  typeof row === "string" ? row : row(model);

function optionText(option: SelectorOption, copy: ModelSelectorCopy): string {
  return option.value === DEFAULT_VALUE
    ? copy.useDefault(option.label)
    : (option.label ?? option.value);
}

function statusMessages(view: SelectorView, copy: ModelSelectorCopy): string[] {
  const out: string[] = [];
  if (view.lockedModel) out.push(copy.locked(view.lockedModel.label));
  if (view.unavailable) out.push(copy.unavailable(view.unavailable.lastLabel));
  if (view.blockedBy === "remembered-unavailable" && copy.rememberedBlocked) out.push(copy.rememberedBlocked);
  if (view.soleModel && !view.lockedModel) out.push(copy.soleModel(view.soleModel.label));
  if (view.blockedBy === "loading") out.push(copy.loading);
  if (view.blockedBy === "confirming") out.push(copy.confirming);
  if (view.blockedBy === "empty") out.push(copy.empty);
  if (view.blockedBy === "list-error") out.push(copy.listError);
  if (view.blockedBy === "default-unavailable")
    out.push(text(copy.defaultUnavailable, view.effectiveDefault?.label ?? null));
  // D4-12 is the list-failure notice: only after a failed /ai/models read.
  if (view.clearsRememberedNotice && view.status === "error")
    out.push(text(copy.clearsRemembered, view.effectiveDefault?.label ?? null));
  return out;
}

/** D4-02B: shown while "use tenant default" is listed and the effective default is eligible. */
function showsEffectiveDefault(view: SelectorView): boolean {
  if (!view.effectiveDefault || !view.options.some((o) => o.value === DEFAULT_VALUE)) return false;
  return view.status === "error"
    ? view.canSubmit
    : view.options.some((o) => o.modelId === view.effectiveDefault?.id);
}

export type ModelSelectorProps = {
  view: SelectorView;
  onSelect: (value: string) => void;
  copy?: ModelSelectorCopy;
};

export function ModelSelector({ view, onSelect, copy = MODEL_SELECTOR_PLACEHOLDER_COPY }: ModelSelectorProps) {
  const baseId = useId();
  // Option value the user moved to with the arrow keys, or null to follow the
  // selected option. It is resolved against the current options on every
  // render, so an async load or a reorder never moves it to another model.
  const [navigated, setNavigated] = useState<string | null>(null);
  if (!view.rendered) return null;

  const labelId = `${baseId}-label`;
  const statusId = `${baseId}-status`;
  const optionId = (index: number) => `${baseId}-option-${index}`;
  const count = view.options.length;
  const selectedIndex = view.options.findIndex((o) => o.value === view.selectedValue);
  const navigatedIndex = navigated === null ? -1 : view.options.findIndex((o) => o.value === navigated);
  const anchor = navigatedIndex >= 0 ? navigatedIndex : selectedIndex < 0 ? 0 : selectedIndex;
  const active = count === 0 ? -1 : Math.min(Math.max(anchor, 0), count - 1);

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const result = selectorKey(view, active, event.key);
    if (!result.handled) return;
    event.preventDefault();
    if (result.commit !== null) {
      setNavigated(null);
      onSelect(result.commit);
    } else {
      setNavigated(view.options[result.activeIndex]?.value ?? null);
    }
  };

  return (
    <div className="model-selector">
      <span id={labelId}>{copy.label}</span>
      <ul
        role="listbox"
        tabIndex={0}
        aria-labelledby={labelId}
        aria-describedby={statusId}
        aria-disabled={view.disabled}
        aria-activedescendant={active >= 0 ? optionId(active) : undefined}
        onKeyDown={onKeyDown}
        onFocus={() => setNavigated(null)}
      >
        {view.options.map((option, index) => (
          <li
            key={option.value}
            id={optionId(index)}
            role="option"
            aria-selected={option.value === view.selectedValue}
            aria-disabled={view.disabled}
            onClick={
              view.disabled
                ? undefined
                : () => {
                    setNavigated(null);
                    onSelect(option.value);
                  }
            }
          >
            {optionText(option, copy)}
          </li>
        ))}
      </ul>
      <p id={statusId} role="status">
        {statusMessages(view, copy).join(" ")}
      </p>
      {copy.effectiveDefault && view.effectiveDefault && showsEffectiveDefault(view) ? (
        <p>{copy.effectiveDefault(view.effectiveDefault.label)}</p>
      ) : null}
      {copy.helper ? <p>{copy.helper}</p> : null}
    </div>
  );
}
