import { describe, expect, it, vi } from "vitest";
import { batchGenerateCustomSuggestions, customSettingsClient, generateCustomSuggestion, type CloudSession } from "./cloudClient";
import { generationCopy as copy, projectMaskedCustomConfig, type MaskedConfig } from "./customEndpoint";
import { canResumeBatch, batchTargets, haltMessage, remainingTargets, resumeCustomBatch, type BatchProgress, customSelection, generationError, resultWarnings, deliverSpendAlerts, type SpendNotice } from "./modelSelectorCustom";

const target = { kind: "product", field: "seoTitle", productId: "item" } as const;
const ref = { configRef: "a".repeat(32), revision: 3 };
const raw: MaskedConfig = {
  ...ref, name: "Personal", baseUrl: "https://example.com/path", protocol: "openai-compatible",
  hasCredential: true, inactive: false, presetModels: ["one"], defaultModelId: "default",
  supportsReasoningEffort: true, reasoningEffort: "low", consentCategories: ["products"], prices: [],
  pin: { model_id: "pinned", reasoning_effort: "medium" },
};
const config = projectMaskedCustomConfig(raw, ref);
const session = { tenant: { id: "team" }, user: { id: "user" }, role: "owner",
  permissions: ["ai:generate", "tenant:manage"] } as CloudSession;
const choice = { model: " free/model ", reasoningEffort: "high" } as const;

describe("single private selection", () => {
  it("projects only generation fields even with a wider caller object", async () => {
    const result = customSelection(config, "products", choice);
    if (!result.ok) throw Error(result.error);
    const extras = { provider: "mock", apiKey: "discard", baseUrl: raw.baseUrl };
    const draft = { name: "A", category: "B" };
    const input = { ...extras, target: { ...target, ...extras }, draft: { ...draft, ...extras }, tone: "short", language: "en" };
    const receipt = { identityStatus: "verified", usageStatus: "returned", spendCalculated: false };
    const response = await generateCustomSuggestion(session, input, { ...extras, ...result.body },
      new AbortController().signal, async (path, options) => {
        expect(path).toBe("/api/v1/tenants/team/suggestions/generate");
        expect(options?.method).toBe("POST");
        expect(JSON.parse(String(options?.body))).toEqual({ target, draft, tone: "short", language: "en",
          ...ref, model: "free/model", reasoningEffort: "high" });
        return Response.json({ suggestion: {}, custom: receipt });
      });
    expect(response.custom).toEqual(receipt);
    expect(customSelection(config, "products", { model: "" })).toEqual({ ok: true, model: "default", body: ref });
  });

  it("requires explicit revalidation and keeps saved pin separate from default", () => {
    expect(config.pin).toEqual({ model: "pinned", reasoningEffort: "medium" });
    const next = { ...config, revision: 4, supportsReasoningEffort: false };
    expect(customSelection(next, "products", config.pin!, true)).toEqual({ ok: false, error: copy.retired[0] });
    expect(customSelection(next, "products", { model: "one", reasoningEffort: "high" }))
      .toEqual({ ok: true, model: "one", body: { ...ref, revision: 4, model: "one" } });
    expect(customSelection({ ...next, supportsReasoningEffort: true }, "products", config.pin!))
      .toMatchObject({ body: { ...ref, revision: 4, ...config.pin } });
    expect(() => projectMaskedCustomConfig(raw, { ...ref, revision: 4 })).toThrow();
  });

  it("blocks incomplete, revoked, held, malformed and unconsented selections", () => {
    for (const fields of [{ defaultModelId: null }, { revision: 0 }, { inactive: true },
      { baseUrl: "https://dashscope.aliyuncs.com" }, { consentCategories: [] }]) {
      expect(customSelection({ ...config, ...fields }, "products", { model: "" }).ok).toBe(false);
    }
    for (const model of ["bad?", "https://example.com", "   "]) {
      expect(customSelection(config, "products", { model }).ok).toBe(false);
    }
    expect(customSelection(config, "site", choice)).toMatchObject({ ok: false, error: expect.stringContaining("https://example.com ") });
  });
});

describe("generation evidence", () => {
  const receipt = { identityStatus: "verified", usageStatus: "returned", spendCalculated: false } as const;
  it("verified response omits IDs, mismatch shows both and pricing", () => {
    expect(resultWarnings(receipt)).toEqual([]);
    const [warning] = resultWarnings({ ...receipt, identityStatus: "unverified_model_identity",
      requestedModel: "one", returnedModel: "two", spendCalculated: true });
    expect(warning.badge).toBe("unverified model identity");
    expect(warning.message).toContain('requested "one", but the endpoint returned "two"');
    expect(warning.message).toContain("Spend was calculated");
  });
  it.each(["missing", "empty"])("maps %s identity to the same server refusal", reason => {
    expect(generationError({ code: "PROVIDER_IDENTITY_INVALID", statusCode: 502, message: reason }, config, "one", target))
      .toBe(copy.PROVIDER_IDENTITY_INVALID);
  });
  it.each(["absent", "malformed_usage"] as const)("shows %s independently of identity", usageStatus => {
    const warnings = resultWarnings({ ...receipt, identityStatus: "unverified_model_identity", usageStatus });
    expect(warnings[1]).toEqual({ badge: copy[usageStatus][0], message: copy[usageStatus][1] });
    expect(warnings[1].message).toContain("was not");
  });
  it.each([
    ["PROVIDER_BODY_TOO_LARGE", 413, copy.oversize], ["PROVIDER_BODY_TOO_LARGE", 502, copy.PROVIDER_BODY_TOO_LARGE],
    ["PROVIDER_TIMEOUT", 504, "may still have processed and billed it"], ["OUTPUT_SCHEMA_INVALID", 502, "70-character"],
    ["CONFIG_UNAVAILABLE", 409, copy.CONFIG_UNAVAILABLE], ["CUSTOM_CONSENT_REQUIRED", 403, "https://example.com before"],
    ["PROVIDER_MODEL_NOT_FOUND", 502, 'model "one"'], ["PERMISSION_DENIED", 403, copy.PERMISSION_DENIED],
    ["OUTBOUND_NETWORK_ERROR", 502, copy.OUTBOUND_NETWORK_ERROR], ["OUTBOUND_ENCODING_DENIED", 502, copy.OUTBOUND_ENCODING_DENIED],
    ["OUTBOUND_REDIRECT_DENIED", 502, copy.OUTBOUND_REDIRECT_DENIED], ["LLM_MODEL_NOT_ALLOWED", 422, copy.LLM_MODEL_NOT_ALLOWED],
  ] as const)("renders %s %i without upstream text", (code, statusCode, expected) => {
    const message = generationError({ code, statusCode, message: "private details" }, config, "one", target);
    expect(message).toContain(expected);
    expect(message).not.toContain("private details");
  });
});

describe("workspace threshold delivery", () => {
  const policy = { enabled: true, ceilingMicros: 10000000, timezone: "UTC" };
  const localDay = "2026-12-14";
  const item = { localDay, threshold: 80, totalUsdMicros: 8000000 };
  const summary = { ...policy, localDay, alerts: [item] };

  it("reads only the tenant summary without query parameters and denies insufficient roles or permissions", async () => {
    const calls: string[] = [];
    const signal = new AbortController().signal;
    const read = (actor: CloudSession) => customSettingsClient(actor, signal, async (url, options) => {
      calls.push(String(options?.method) + " " + url);
      expect(options?.signal).toBe(signal);
      return Response.json(summary);
    }).alerts();
    await expect(read({ ...session, role: "editor" })).rejects.toMatchObject({ statusCode: 403 });
    await expect(read({ ...session, permissions: ["ai:generate"] })).rejects.toMatchObject({ statusCode: 403 });
    await expect(read(session)).resolves.toEqual(summary);
    expect(calls).toEqual(["GET /api/v1/tenants/team/ai/custom-alerts"]);
  });

  it.each([
    { ...summary, timezone: "private details" },
    { ...summary, alerts: [{ ...item, model: "private" }] },
    { ...summary, alerts: [{ ...item, totalUsdMicros: -1 }] },
    { ...summary, alerts: [{ ...item, localDay: "2026-12-13" }] },
    { ...summary, alerts: [{ ...item, threshold: 80 }, item] },
  ])("rejects inconsistent or private summary data %#", async payload => {
    const client = customSettingsClient(session, new AbortController().signal, async () => Response.json(payload));
    await expect(client.alerts()).rejects.toThrow();
  });
  const day = new Date().toISOString().slice(0, 10);
  const low = { ...item, localDay: day };
  const high = { ...low, threshold: 100 };
  const both = { ...summary, localDay: day, alerts: [high, low] };
  const duplicate = { claimed: false, alert: null };
  const win = { claimed: true, alert: { ...low, totalUsdMicros: 11000000 } };

  function run(fetcher: typeof fetch, ready = () => true, present = vi.fn<(notice: SpendNotice) => Promise<void>>(async () => {})) {
    const client = customSettingsClient(session, new AbortController().signal, fetcher);
    const done = deliverSpendAlerts(client, ready, present, () => {});
    return { done, present };
  }

  it("claims 80 first, waits for dismissal and uses only the winning POST total", async () => {
    const calls: unknown[] = [];
    let dismiss!: () => void;
    const gate = new Promise<void>(resolve => { dismiss = resolve; });
    const { done, present } = run(async (url, init) => {
      if (!init?.body) return Response.json(both);
      calls.push([String(url), init.method, JSON.parse(String(init.body))]);
      return Response.json(calls.length === 1 ? win : { claimed: true, alert: high });
    }, () => true, vi.fn<(notice: SpendNotice) => Promise<void>>(() => gate));
    await vi.waitFor(() => expect(present).toHaveBeenCalledOnce());
    const path = "/api/v1/tenants/team/ai/custom-alerts/ack";
    expect(calls).toEqual([[path, "POST", { localDay: day, threshold: 80 }]]);
    expect(present.mock.calls[0][0]).toMatchObject({
      notification: expect.stringContaining("$11.00"), message: expect.stringContaining("$11.00"),
      title: expect.stringContaining("80%"),
    });
    dismiss();
    await done;
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual([path, "POST", { localDay: day, threshold: 100 }]);
    expect(present.mock.calls[1][0].title).toContain("100%");
  });

  it("claims the server day despite skew and drops the pending queue at client midnight", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-13T23:59:59Z"));
      const calls: unknown[] = [];
      const client = customSettingsClient(session, new AbortController().signal, async (_, init) => {
        if (!init?.body) return Response.json({ ...summary, alerts: [{ ...item, threshold: 100 }, item] });
        calls.push(JSON.parse(String(init.body)));
        return Response.json({ claimed: true, alert: item });
      });
      let current!: () => boolean;
      const present = vi.fn(async (notice: SpendNotice) => {
        expect(notice.title).toContain("80%");
        expect(current()).toBe(true);
        vi.setSystemTime(new Date("2026-12-14T00:00:00Z"));
        expect(current()).toBe(false);
      });
      await deliverSpendAlerts(client, () => true, present, check => { current = check; });
      expect(calls).toEqual([{ localDay, threshold: 80 }]);
      expect(present).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores duplicates without displaying the GET total", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => Response.json(init?.body ? duplicate : both));
    const { done, present } = run(fetcher);
    await done;
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(present).not.toHaveBeenCalled();
  });

  it("reconciles one conflict only, dropping the old queue", async () => {
    const calls: string[] = [];
    const { done, present } = run(async (_url, init) => {
      calls.push(init?.body ? String(JSON.parse(String(init.body)).threshold) : "GET");
      return init?.body ? Response.json({ error: { code: "ALERT_NOT_ACTIVE" } }, { status: 409 })
        : Response.json(calls.length === 1 ? both : { ...both, alerts: [high] });
    });
    await done;
    expect(calls).toEqual(["GET", "80", "GET", "100"]);
    expect(present).not.toHaveBeenCalled();
  });

  it.each([401, 403, 503, 422, 201])("stops on HTTP %i even with a winner body", async status => {
    let count = 0;
    const { done, present } = run(async () => ++count === 1 ? Response.json(both) : Response.json(win, { status }));
    await expect(done).rejects.toMatchObject({ statusCode: status });
    expect(count).toBe(2);
    expect(present).not.toHaveBeenCalled();
  });

  it.each([duplicate, win].map(result => ({ ...result, extra: true })))(
    "rejects extra fields %#", async payload => {
      const { done, present } = run(async (_, init) => Response.json(init?.body ? payload : both));
      await expect(done).rejects.toThrow();
      expect(present).not.toHaveBeenCalled();
    });

  it.each([0, 1, 2])("discards hidden or changed views after %i requests", async limit => {
    let calls = 0;
    const { done, present } = run(async () => Response.json(++calls === 1 ? both : win), () => calls < limit);
    await done;
    expect(calls).toBe(limit);
    expect(present).not.toHaveBeenCalled();
  });
});

describe("custom product batches", () => {
  const signal = new AbortController().signal;
  const custom = { identityStatus: "unverified_model_identity", requestedModel: "one", returnedModel: "two",
    usageStatus: "returned", usageReturned: true, inputTokens: 20, outputTokens: 2, costUsd: 0.005, spendCalculated: true } as const;
  const item = { id: "first", tenantId: "team", target, generatedBy: "custom", createdBy: "user", createdAt: "now",
    content: "title", reviewStatus: "pending", promptVersion: "v1", source: "llm_suggestion", custom,
    cost: { inputTokens: 20, outputTokens: 2, estimatedUsdMicros: 5000 } } as const;
  const products = [
    { id: "archived", status: "archived", description: "", seoTitle: "" },
    { id: "item", status: "draft", description: "done", seoTitle: "" },
    { id: "second", status: "draft", description: " ", seoTitle: "" },
  ];
  const progress: BatchProgress = { state: "paused", targets: batchTargets(products), workspaceRevision: 1,
    tone: "short", choice, items: [item], createdCount: 1, pause: "pin", reviewedRevision: ref.revision, reviewedRecipient: config };
  const base = { createdCount: 1, skippedCount: 0, suggestions: [item] };
  it("posts only the strict allowlist with an idempotency key and preserves receipts", async () => {
    const extras = { apiKey: "discard", provider: "mock", baseUrl: "discard", userId: "discard", items: [] };
    const input = { ...extras, tone: "short", fields: [target.field], language: "en", maxProducts: 10 };
    const result = await batchGenerateCustomSuggestions(session, input, { ...extras, ...ref, ...choice }, signal,
      async (path, init) => {
        expect(path).toBe("/api/v1/tenants/team/suggestions/batch-generate");
        expect(init?.method).toBe("POST");
        expect(new Headers(init?.headers).get("Idempotency-Key")).toBeTruthy();
        expect(JSON.parse(String(init?.body))).toEqual({ ...ref, ...choice,
          fields: ["seoTitle"], language: "en", tone: "short", maxProducts: 10 });
        return Response.json({ state: "completed", ...base });
      });
    expect(result.suggestions).toEqual([item]);
    expect(resultWarnings(result.suggestions![0].custom)[0].message).toContain("Spend was calculated");
  });
  it.each([
    [409, "PIN_REVALIDATION_REQUIRED", "paused", [], ""],
    [403, "CUSTOM_CONSENT_REQUIRED", "paused", [], ""],
    [409, "CONFIG_UNAVAILABLE", "halted", ["revoked"], "revoked"],
    [409, "CONFIG_UNAVAILABLE", "halted", ["credential_replaced"], "replaced"],
    [403, "PERMISSION_DENIED", "halted", ["membership_removed"], "retired"],
    [403, "PERMISSION_DENIED", "halted", ["membership_removed", "non_halting_edit"], "both causes recorded"],
    [422, "OUTBOUND_DESTINATION_DENIED", "halted", [], "outbound security policy"],
    [413, "PROVIDER_BODY_TOO_LARGE", "halted", [], "6 MiB"],
    [502, "PROVIDER_IDENTITY_INVALID", "halted", [], copy.PROVIDER_IDENTITY_INVALID],
    [502, "PROVIDER_HTTP_ERROR", "halted", [], "item failed"],
    [504, "PROVIDER_TIMEOUT", "halted", [], "processed and billed"],
  ] as [number, string, string, string[], string][])("preserves %s %s outcomes %#", async (status, code, state, causes, notice) => {
    const suggestions = causes.includes("membership_removed") ? undefined : [item];
    const error = { code, message: code, retryable: status === 504 };
    const result = await batchGenerateCustomSuggestions(session, {}, ref, signal,
      async () => Response.json({ ...base, state, error, causes, suggestions }, { status }));
    expect(result).toMatchObject({ statusCode: status, state, error, causes, createdCount: 1 });
    expect(result.suggestions).toEqual(suggestions);
    if (notice) expect(haltMessage({ ...result.error, statusCode: result.statusCode }, causes, progress, config)).toContain(notice);
  });
  it("retains ordinary API failures and rejects malformed partial responses", async () => {
    await expect(batchGenerateCustomSuggestions(session, {}, ref, signal, async () =>
      Response.json({ error: { code: "AI_CIRCUIT_OPEN" } }, { status: 429 }))).rejects.toMatchObject({ code: "AI_CIRCUIT_OPEN" });
    await expect(batchGenerateCustomSuggestions(session, {}, ref, signal, async () =>
      Response.json({ ...base, state: "completed", createdCount: 2 }))).rejects.toThrow();
  });
  it("requires the same workspace and reviewed revision, then sends each remaining target once", async () => {
    expect(canResumeBatch(progress, 2, 3)).toBe(false);
    expect(canResumeBatch(progress, 1, 4)).toBe(false);
    expect(canResumeBatch(progress, 1, 3)).toBe(true);
    const calls: unknown[] = [];
    const publish = vi.fn();
    const fetcher: typeof fetch = async (_, init) => {
      const { target } = JSON.parse(String(init?.body));
      calls.push(target);
      return Response.json({ suggestion: { ...item, id: String(calls.length), target }, custom });
    };
    vi.stubGlobal("fetch", fetcher);
    try {
      const result = await resumeCustomBatch(session, config, progress, true, signal, () => true, publish);
      expect(result).toMatchObject({ state: "completed", createdCount: 3 });
      expect(result?.items[0]).toBe(item);
      expect(calls).toEqual(progress.targets.slice(1));
      expect(publish).toHaveBeenCalledTimes(2);
      calls.length = 0;
      await resumeCustomBatch(session, config, progress, true, signal, () => calls.length === 0, publish);
      expect(calls).toEqual([progress.targets[1]]);
      expect(publish).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it.each(["pin", "consent"] as const)("resumes %s only for outstanding fields and stops at first failure", async pause => {
    expect(remainingTargets(progress).map(t => t.field)).toEqual(["description", "seoTitle"]);
    expect(remainingTargets({ ...progress, targets: progress.targets.slice(1) })).toEqual([]);
    const calls: string[] = [];
    const fetcher: typeof fetch = async (url, options) => {
      const body = JSON.parse(String(options?.body));
      if (String(url).endsWith("/consent")) {
        calls.push("consent");
        expect(String(url)).toBe("/api/v1/tenants/team/ai/custom-configs/" + ref.configRef + "/3/consent");
        expect(body).toEqual({ category: "products" });
        return Response.json({ consentCategories: ["products"] });
      }
      calls.push(body.target.field);
      expect(body).toMatchObject({ ...ref, model: "free/model", reasoningEffort: "high", target: { productId: "second" } });
      return Response.json({ error: { code: "PROVIDER_TIMEOUT" } }, { status: 504 });
    };
    vi.stubGlobal("fetch", fetcher);
    try {
      const start = { ...progress, pause, renewConsent: pause === "consent" };
      await resumeCustomBatch(session, { ...config, revision: 4 }, start, true, signal, () => true, vi.fn());
      expect(calls).toEqual([]);
      const result = await resumeCustomBatch(session, config, start, true, signal, () => true, vi.fn());
      expect(calls).toEqual(pause === "pin" ? ["description"] : ["consent", "description"]);
      expect(result).toMatchObject({ state: "halted", items: [item], message: expect.stringContaining("processed and billed") });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
