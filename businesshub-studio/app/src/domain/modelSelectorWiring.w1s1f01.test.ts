import { describe, expect, it } from "vitest";
import { CloudApiError, type AiModelsResponse } from "./cloudClient";
import { GenerationModelController } from "./modelSelectorWiring";

// Retro finding W1-S1-F01: "after a generation's outcome is unknown, the selector
// controller never runs the reconciliation read that clears it". Drives the real
// controller; the loader is deferred so each GET is observed and settled by hand.

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const read = (): AiModelsResponse => ({
  provider: "openai",
  region: "us",
  eligibleModels: [
    { modelId: "m-a", displayName: "Model A" },
    { modelId: "m-b", displayName: "Model B" },
  ],
  effectiveDefault: { modelId: "m-a", displayName: "Model A", source: "tenant" },
  defaultUnavailable: false,
  rememberedModel: { modelId: "m-b", displayName: "Model B", selectable: true },
  rememberedUnavailable: false,
});

function deferredLoader() {
  const calls: { resolve: (value: AiModelsResponse) => void; reject: (error: unknown) => void }[] = [];
  const loader = () =>
    new Promise<AiModelsResponse>((resolve, reject) => {
      calls.push({ resolve, reject });
    });
  return { calls, loader };
}

async function readyController() {
  const { calls, loader } = deferredLoader();
  const c = new GenerationModelController();
  c.setIdentity({ userId: "u1", tenantId: "t1" }, loader);
  calls[0].resolve(read());
  await flush();
  expect(c.getSnapshot()).toMatchObject({ mode: "a1", view: { canSubmit: true } });
  return { c, calls };
}

describe("W1-S1-F01: an unknown generation outcome is reconciled by the controller", () => {
  it("W1-S1-F01: a settled unknown outcome triggers one reconciliation read that clears it", async () => {
    const { c, calls } = await readyController();

    // A server JSON error envelope (500 INTERNAL_ERROR) is an "unknown" outcome whose
    // processing has settled (classifySubmitError -> reconcileNow: true).
    const result = await c.submit(async () => {
      throw new CloudApiError({ statusCode: 500, code: "INTERNAL_ERROR", message: "INTERNAL_ERROR" });
    });
    expect(result.status).toBe("error");

    // The reconciliation GET was issued at once, and the outcome blocks submission until it lands.
    expect(calls).toHaveLength(2);
    expect(c.getSnapshot().view.canSubmit).toBe(false);

    calls[1].resolve(read());
    await flush();

    // The read cleared the unknown outcome: the form is submittable again, no further GET.
    expect(c.getSnapshot()).toMatchObject({ mode: "a1", view: { selectedValue: "m-b", canSubmit: true } });
    expect(calls).toHaveLength(2);
  });

  it("W1-S1-F01 (scope): an unsettled unknown outcome (network drop) is deliberately not reconciled (CF-6)", async () => {
    const { c, calls } = await readyController();

    await c.submit(async () => {
      throw new CloudApiError({ statusCode: 0, code: "NETWORK_UNREACHABLE", message: "NETWORK_UNREACHABLE" });
    });
    expect(calls).toHaveLength(1);

    // A reload rereads, but a read cannot prove an unsettled request finished: the outcome stays open.
    c.reload();
    expect(calls).toHaveLength(2);
    calls[1].resolve(read());
    await flush();
    expect(c.getSnapshot()).toMatchObject({ mode: "a1", view: { canSubmit: false } });
  });
});
