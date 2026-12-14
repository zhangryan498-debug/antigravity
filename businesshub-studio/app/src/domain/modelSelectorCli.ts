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
