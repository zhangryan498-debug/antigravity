// Test-only harness for e2e/a1r2-f2-s2-selector-wiring.spec.ts (CLI mode,
// D4-10). The app has no CLI entry point, so this mounts the real
// GenerationModelField over a CLI-mode controller. Submitting records the
// request the form would send; nothing here performs I/O.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { GenerationModelField } from "../../src/GenerationModelField";
import { GenerationModelController } from "../../src/domain/modelSelectorWiring";
import { useGenerationModelSelector } from "../../src/useGenerationModelSelector";

const controller = new GenerationModelController({ cli: true });

function Harness() {
  const { snapshot } = useGenerationModelSelector(null, { controller });
  const [sent, setSent] = useState("none");
  return (
    <main>
      <GenerationModelField id="cli-model-field" kind="single" snapshot={snapshot} controller={controller} />
      <button
        type="button"
        onClick={async () => {
          const result = await controller.submit(async (model, provider) => ({ model, provider }), "single");
          setSent(result.status === "ok" ? JSON.stringify(result.value) : result.status);
        }}
      >
        Submit
      </button>
      <output data-testid="mode">{snapshot.mode}</output>
      <output data-testid="sent">{sent}</output>
    </main>
  );
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<Harness />);
