// A1r2 F2-S1: D4 model selector component. Not wired into any form yet
// (F2-S2). Controlled by a SelectorView from ./domain/modelSelector.
import { useId, useState, type KeyboardEvent } from "react";
import {
  DEFAULT_VALUE,
  selectorKey,
  type SelectorOption,
  type SelectorView,
} from "./domain/modelSelector";

// Placeholder UI strings until Art Director's Copy-1 lands. Brackets mark
// every string as a placeholder so none ships by accident.
export const MODEL_SELECTOR_PLACEHOLDER_COPY = {
  label: "[Model]",
  useDefault: (model: string | null) =>
    model ? `[Use tenant default: ${model}]` : "[Use tenant default]",
  soleModel: (model: string) => `[Only available model: ${model}]`,
  unavailable: (model: string) => `[Selected model is unavailable: ${model}]`,
  clearsRemembered: "[This will clear your remembered model]",
  empty: "[No models available]",
  loading: "[Loading models]",
  confirming: "[Confirming saved model]",
  listError: "[Model list unavailable]",
  defaultUnavailable: "[Default model is unavailable]",
  locked: (model: string) => `[Running batch uses ${model}]`,
} as const;

const copy = MODEL_SELECTOR_PLACEHOLDER_COPY;

function optionText(option: SelectorOption): string {
  return option.value === DEFAULT_VALUE
    ? copy.useDefault(option.label)
    : (option.label ?? option.value);
}

function statusMessages(view: SelectorView): string[] {
  const out: string[] = [];
  if (view.lockedModel) out.push(copy.locked(view.lockedModel.label));
  if (view.unavailable) out.push(copy.unavailable(view.unavailable.lastLabel));
  if (view.soleModel && !view.lockedModel) out.push(copy.soleModel(view.soleModel.label));
  if (view.blockedBy === "loading") out.push(copy.loading);
  if (view.blockedBy === "confirming") out.push(copy.confirming);
  if (view.blockedBy === "empty") out.push(copy.empty);
  if (view.blockedBy === "list-error") out.push(copy.listError);
  if (view.blockedBy === "default-unavailable") out.push(copy.defaultUnavailable);
  if (view.clearsRememberedNotice) out.push(copy.clearsRemembered);
  return out;
}

export type ModelSelectorProps = {
  view: SelectorView;
  onSelect: (value: string) => void;
};

export function ModelSelector({ view, onSelect }: ModelSelectorProps) {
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
            {optionText(option)}
          </li>
        ))}
      </ul>
      <p id={statusId} role="status">
        {statusMessages(view).join(" ")}
      </p>
    </div>
  );
}
