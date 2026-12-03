// A1r2 F2-S2: React binding for one generation form's model selector.
// One controller per form (single, batch, inline), so drafts stay per form.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { MODEL_SELECTOR_PLACEHOLDER_COPY, type ModelSelectorCopy } from "./ModelSelector";
import { getAiModels, type CloudSession } from "./domain/cloudClient";
import {
  D4,
  fillModel,
  GenerationModelController,
  type FormKind,
  type WiringSnapshot,
} from "./domain/modelSelectorWiring";

/**
 * Copy-1 zh-CN rows for the selector. Copy-1 has no rows for the selector
 * label, loading or confirming (gap G-2 / CF-7): those keep the bracketed
 * F2-S1 placeholders until Copy-2 supplies them.
 */
export const D4_SELECTOR_COPY: ModelSelectorCopy = {
  ...MODEL_SELECTOR_PLACEHOLDER_COPY,
  useDefault: () => D4["D4-02A"],
  soleModel: (model) => fillModel(D4["D4-05"], model),
  unavailable: (model) => fillModel(D4["D4-03"], model),
  clearsRemembered: (model) => fillModel(D4["D4-12"], model),
  empty: D4["D4-09A"],
  listError: D4["D4-08"],
  defaultUnavailable: (model) => fillModel(D4["D4-09D"], model),
  locked: (model) => fillModel(D4["D4-09C"], model),
  rememberedBlocked: D4["D4-09B"],
  effectiveDefault: (model) => fillModel(D4["D4-02B"], model),
  helper: D4["D4-04"],
};

export function useGenerationModelSelector(
  kind: FormKind,
  session: CloudSession | null,
  onSettled?: (source: GenerationModelController) => void,
): { controller: GenerationModelController; snapshot: WiringSnapshot } {
  const settledRef = useRef(onSettled);
  settledRef.current = onSettled;
  const [controller] = useState(
    () => new GenerationModelController(kind, { onSettled: (source) => settledRef.current?.(source) }),
  );
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const userId = session?.user.id ?? null;
  const tenantId = session?.tenant.id ?? null;
  const token = session?.token ?? null;

  useEffect(() => {
    if (!session || userId === null || tenantId === null) {
      controller.setIdentity(null, null);
      return;
    }
    controller.setIdentity({ userId, tenantId }, () => getAiModels(session));
    // The session object is re-created on unrelated workspace refreshes; the
    // probe is keyed by user and tenant (W-1), and the token picks up the loader.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller, userId, tenantId, token]);

  return { controller, snapshot };
}
