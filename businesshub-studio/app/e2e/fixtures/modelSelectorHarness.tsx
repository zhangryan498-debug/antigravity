// Test-only harness for e2e/model-selector-keyboard.spec.ts. Mounts the real
// ModelSelector over the real state module. The selector load is resolved by
// the test through window.__resolveModelLoad; nothing here performs I/O.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ModelSelector } from "../../src/ModelSelector";
import {
  deriveSelectorView,
  enterContext,
  initialSelectorState,
  loadSucceeded,
  reloadCurrent,
  selectModel,
  type ModelSelectorServerState,
  type SelectorState,
} from "../../src/domain/modelSelector";

type FixtureWindow = Window & {
  __resolveModelLoad?: (data: ModelSelectorServerState) => void;
  __reloadModels?: (data: ModelSelectorServerState) => void;
};

const context = {
  userId: "fixture-user",
  tenantId: "fixture-tenant",
  provider: "fixture-provider",
  region: "fixture-region",
};
const start = enterContext(initialSelectorState(), context);
const token = start.effects[0]?.token;

function Harness() {
  const [state, setState] = useState<SelectorState>(start.state);
  useEffect(() => {
    (window as FixtureWindow).__resolveModelLoad = (data) => {
      if (token) setState((s) => loadSucceeded(s, token, data));
    };
    // Same-context list refresh: a reload resolved immediately with data.
    (window as FixtureWindow).__reloadModels = (data) => {
      setState((s) => {
        const step = reloadCurrent(s, context);
        const next = step.effects[0]?.token;
        return next ? loadSucceeded(step.state, next, data) : s;
      });
    };
  }, []);
  const view = deriveSelectorView(state);
  return (
    <main>
      <button type="button">Before selector</button>
      <ModelSelector view={view} onSelect={(value) => setState((s) => selectModel(s, value))} />
      <output data-testid="request">{view.request === null ? "blocked" : JSON.stringify(view.request)}</output>
    </main>
  );
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<Harness />);
