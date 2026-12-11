import { describe, expect, it, vi } from "vitest";
import { CloudApiError, type AiModelsResponse } from "./cloudClient";
import { GenerationModelController } from "./modelSelectorWiring";

// Retro finding W1-S1-F01: "after a generation's outcome is unknown, the selector
// controller never runs the reconciliation read that clears it". Drives the real
// controller; the loader is deferred so each GET is observed and settled by hand.

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const read = (over: Partial<AiModelsResponse> = {}): AiModelsResponse => ({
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
  ...over,
});

const committedA = () => read({ rememberedModel: { modelId: "m-a", displayName: "Model A", selectable: true } });

const confirming = { mode: "a1", view: { status: "ready", blockedBy: "confirming", canSubmit: false } };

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
  expect(c.getSnapshot()).toMatchObject({ mode: "a1", view: { status: "ready", selectedValue: "m-b", canSubmit: true } });
  return { c, calls };
}

/** A submit the controller must block: zero sends, no new GET. */
async function expectBlocked(c: GenerationModelController, calls: unknown[]) {
  const before = calls.length;
  const send = vi.fn(async () => 1);
  await expect(c.submit(send)).resolves.toEqual({ status: "blocked" });
  expect(send).not.toHaveBeenCalled();
  expect(calls).toHaveLength(before);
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

    // The reconciliation GET was issued at once; the entry stays ready but is blocked
    // as "confirming" (not an ordinary loading reload) until that read lands.
    expect(calls).toHaveLength(2);
    expect(c.getSnapshot()).toMatchObject(confirming);
    await expectBlocked(c, calls);

    // The server committed a different choice before failing: the read must apply it.
    calls[1].resolve(committedA());
    await flush();

    expect(c.getSnapshot()).toMatchObject({
      mode: "a1",
      view: { status: "ready", selectedValue: "m-a", blockedBy: null, canSubmit: true },
    });
    expect(calls).toHaveLength(2);
  });

  it("W1-S1-F01 (scope): an unsettled unknown outcome (network drop) is deliberately not reconciled (CF-6)", async () => {
    const { c, calls } = await readyController();

    const result = await c.submit(async () => {
      throw new CloudApiError({ statusCode: 0, code: "NETWORK_UNREACHABLE", message: "NETWORK_UNREACHABLE" });
    });
    expect(result.status).toBe("error");
    expect(calls).toHaveLength(1);
    expect(c.getSnapshot()).toMatchObject(confirming);

    // A reload rereads and succeeds, but a read cannot prove an unsettled request finished:
    // the outcome stays open (ready, confirming), not a failed or stuck reload.
    c.reload();
    expect(calls).toHaveLength(2);
    calls[1].resolve(read());
    await flush();
    expect(c.getSnapshot()).toMatchObject(confirming);
    await expectBlocked(c, calls);
  });
});
