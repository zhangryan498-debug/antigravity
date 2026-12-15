import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CloudSession, CustomPolicy, SuggestionTarget } from "./cloudClient";
import { batchCopy, connectionCopy, fillTemplate, generationCopy, CUSTOM_ENDPOINT_COPY, type DataCategory, type StoredCustomConfig } from "./customEndpoint";
import { canResumeConfig, resumeCustomBatch, type Choice, type CustomReceipt } from "./modelSelectorCustom";
import {
  D4,
  GenerationModelController,
  canSubmitFor,
  type WiringSnapshot,
} from "./modelSelectorWiring";

const harness = vi.hoisted(() => {
  type EffectSlot = { deps: unknown[] | undefined; cleanup: unknown };
  const state = {
    values: [] as unknown[],
    hasValue: [] as boolean[],
    effects: [] as EffectSlot[],
    cursor: 0,
    effectCursor: 0,
    queue: [] as Array<() => void>,
  };
  const changed = (prev: unknown[] | undefined, next: unknown[] | undefined) =>
    !prev || !next || prev.length !== next.length || next.some((dep, i) => !Object.is(dep, prev[i]));
  return {
    state,
    useState<T>(initial?: T | (() => T)) {
      const index = state.cursor++;
      if (!state.hasValue[index]) {
        state.values[index] = typeof initial === "function" ? (initial as () => T)() : initial;
        state.hasValue[index] = true;
      }
      const setState = (next: T | ((prev: T) => T)) => {
        const prev = state.values[index] as T;
        state.values[index] = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      };
      return [state.values[index] as T, setState] as const;
    },
    useEffect(effect: () => unknown, deps?: unknown[]) {
      const index = state.effectCursor++;
      const prev = state.effects[index];
      if (prev && !changed(prev.deps, deps)) return;
      state.queue.push(() => {
        if (typeof prev?.cleanup === "function") (prev.cleanup as () => void)();
        state.effects[index] = { deps, cleanup: effect() };
      });
    },
  };
});

const apiMock = vi.hoisted(() => ({
  policy: vi.fn<() => Promise<CustomPolicy>>(),
  list: vi.fn<(enabled: boolean) => Promise<StoredCustomConfig[]>>(),
  generateCustomSuggestion: vi.fn(),
  fetchWorkspace: vi.fn(),
  batchGenerateCustomSuggestions: vi.fn(),
  request: vi.fn<typeof fetch>(),
}));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: harness.useState,
  useEffect: harness.useEffect,
}));

vi.mock("./cloudClient", async (importOriginal) => {
  const client = await importOriginal<typeof import("./cloudClient")>();
  return {
    ...client,
    customSettingsClient: vi.fn((session: CloudSession, signal: AbortSignal) => ({
      policy: apiMock.policy,
      list: apiMock.list,
      consent: client.customSettingsClient(session, signal, apiMock.request).consent,
    })),
    generateCustomSuggestion: apiMock.generateCustomSuggestion,
    fetchWorkspace: apiMock.fetchWorkspace,
    batchGenerateCustomSuggestions: apiMock.batchGenerateCustomSuggestions,
  };
});

const { useCustomGeneration } = await import("../useGenerationModelSelector");
const { CustomBatchResult, CustomGenerationField, CustomResultWarnings, GenerationModelField } = await import("../GenerationModelField");

function renderHook(session: CloudSession | null, category: DataCategory = "products") {
  harness.state.cursor = 0;
  harness.state.effectCursor = 0;
  harness.state.queue = [];
  const runHook = useCustomGeneration;
  const result = runHook(session, category);
  for (const run of harness.state.queue) run();
  harness.state.queue = [];
  return result;
}

function unmountHook() {
  for (const slot of harness.state.effects) {
    if (typeof slot?.cleanup === "function") (slot.cleanup as () => void)();
  }
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function makeSession(overrides?: Partial<CloudSession>): CloudSession {
  return {
    token: "tok-1",
    user: { id: "user-1", email: "member@example.com", displayName: "Member" },
    tenant: { id: "tenant-1", name: "Team" },
    role: "editor",
    permissions: ["ai:generate"],
    ...overrides,
  } as unknown as CloudSession;
}

function makeConfig(overrides?: Partial<StoredCustomConfig>): StoredCustomConfig {
  return {
    id: "a".repeat(32),
    revision: 1,
    configName: "Private OpenAI",
    protocol: "openai-compatible",
    baseUrl: "https://example.com/v1",
    credential: "configured",
    inactive: false,
    presetModels: ["gpt-4.1", "gpt-4o-mini"],
    defaultModelId: "gpt-4.1",
    supportsReasoningEffort: true,
    reasoningEffort: "low",
    consentCategories: ["products", "site"],
    prices: [],
    ...overrides,
  };
}

const productTarget: SuggestionTarget = {
  kind: "product",
  field: "seoTitle",
  productId: "prod-1",
};

const unverifiedReceipt: CustomReceipt = {
  identityStatus: "unverified_model_identity",
  requestedModel: "gpt-4.1",
  returnedModel: "gpt-4.1-alt",
  usageStatus: "absent",
  spendCalculated: false,
};

const policy = (enabled: boolean): CustomPolicy => ({ enabled, timezone: null, ceilingMicros: null });

function renderField(custom: ReturnType<typeof useCustomGeneration>, busy = false) {
  return renderToStaticMarkup(createElement(CustomGenerationField, { id: "model-field", custom, busy }));
}

function renderWarnings(custom: ReturnType<typeof useCustomGeneration>) {
  return renderToStaticMarkup(createElement(CustomResultWarnings, { warnings: custom.state?.warnings }));
}

beforeEach(() => {
  harness.state.values = [];
  harness.state.hasValue = [];
  harness.state.effects = [];
  harness.state.cursor = 0;
  harness.state.effectCursor = 0;
  harness.state.queue = [];
  apiMock.policy.mockReset();
  apiMock.list.mockReset();
  apiMock.generateCustomSuggestion.mockReset();
  apiMock.fetchWorkspace.mockReset();
  apiMock.batchGenerateCustomSuggestions.mockReset();
  apiMock.request.mockReset();
});

afterEach(() => {
  unmountHook();
  vi.clearAllMocks();
});

describe("S11-F3a Slice 1 R2: custom generation behavioral & SSR regression suite", () => {
  it("(a) cli mode in CloudWorkbench suppresses CustomGenerationField, warnings, and custom policy/config loading while keeping D4-10 visible and single/batch unblocked", async () => {
    const fs = await loadFs();
    const cloudFeaturesSource = fs.readFileSync(new URL("../cloudFeatures.tsx", import.meta.url), "utf8");
    // Source wiring guard: verify CloudWorkbench actually gates custom generation on cli mode
    // and never routes UI, blocking, or submit through ungated customGeneration.
    expect(cloudFeaturesSource).toMatch(/const cli = models\.snapshot\.mode === "cli";/);
    expect(cloudFeaturesSource).toMatch(/const cloudReady = !healthError && health\?\.ok !== false &&\s*\(models\.snapshot\.mode === "legacy" \|\| models\.snapshot\.mode === "a1"\);/);
    expect(cloudFeaturesSource).toContain("const customGeneration = useCustomGeneration(cloudReady ? session : null,");
    expect(cloudFeaturesSource).toMatch(/const custom = cli \? null : customGeneration;/);
    expect(cloudFeaturesSource).toMatch(/const singleBlocked = custom\?\.active \? custom\.blocked : !canSubmitFor\(models\.snapshot, "single"\);/);
    expect(cloudFeaturesSource).toMatch(/const batchBlocked = custom\?\.active \? custom\.batchBlocked : !canSubmitFor\(models\.snapshot, "batch"\);/);
    expect(cloudFeaturesSource).toMatch(/const res = custom\?\.active\s*\?\s*await custom\.submit\(/);
    expect(cloudFeaturesSource).toMatch(/\{custom\s*&&\s*<CustomGenerationField\b[^>]*custom=\{custom\}/);
    expect(cloudFeaturesSource).toMatch(/\) : custom\?\.active \? null : models\.snapshot\.mode === "legacy" \?/);
    expect(cloudFeaturesSource).toMatch(/<GenerationModelField\b[^>]*snapshot=\{models\.snapshot\}/);
    expect(cloudFeaturesSource).toMatch(/\{custom\s*&&\s*<CustomResultWarnings\s+warnings=\{custom\.state\?\.warnings\}/);
    expect(cloudFeaturesSource.match(/\bcustomGeneration\b/g)).toHaveLength(2);

    const controller = new GenerationModelController();
    const cliSnapshot: WiringSnapshot = {
      ...controller.getSnapshot(),
      mode: "cli",
    };

    const hook = renderHook(null);
    await settle();

    expect(apiMock.policy).not.toHaveBeenCalled();
    expect(apiMock.list).not.toHaveBeenCalled();
    expect(apiMock.generateCustomSuggestion).not.toHaveBeenCalled();
    expect(hook.state).toBeUndefined();
    expect(hook.active).toBe(false);

    expect(canSubmitFor(cliSnapshot, "single")).toBe(true);
    expect(canSubmitFor(cliSnapshot, "batch")).toBe(true);

    const fieldHtml = renderToStaticMarkup(
      createElement(GenerationModelField, {
        id: "model-field",
        kind: "single",
        snapshot: cliSnapshot,
        controller: new GenerationModelController(),
      }),
    );
    expect(fieldHtml).toContain(D4["D4-10"]);
    expect(fieldHtml).not.toContain("<select");
    expect(renderField(hook)).toBe("");
    expect(renderWarnings(hook)).toBe("");
  });

  it("(b) disabled policy with no selection renders null; mid-session disable via reload and submit preflight shows disabledMemberView alert, blocks generation, and returns to null on select('')", async () => {
    // 1. Disabled policy with no selection -> skips list, renders null, no fieldset or reload
    apiMock.policy.mockResolvedValueOnce(policy(false));
    const session = makeSession();
    renderHook(session);
    await settle();
    expect(apiMock.list).not.toHaveBeenCalled();
    let custom = renderHook(session);
    expect(custom.state?.enabled).toBe(false);
    expect(custom.active).toBe(false);
    expect(renderField(custom)).toBe("");
    expect(renderField(custom)).not.toContain("<fieldset");
    expect(renderField(custom)).not.toContain("reload");

    // 2. Mid-session disable via reload
    unmountHook();
    harness.state.values = [];
    harness.state.hasValue = [];
    harness.state.effects = [];

    const cfg = makeConfig();
    apiMock.policy.mockResolvedValueOnce(policy(true));
    apiMock.list.mockResolvedValueOnce([cfg]);
    renderHook(session);
    await settle();
    custom = renderHook(session);
    expect(custom.state?.configs).toEqual([cfg]);
    custom.select(cfg.id);
    custom = renderHook(session);
    expect(custom.state?.selected).toBe(cfg.id);
    expect(custom.active).toBe(true);
    expect(custom.blocked).toBe(false);
    expect(renderField(custom)).toContain(cfg.configName);

    apiMock.policy.mockResolvedValueOnce(policy(false));
    custom.reload();
    await settle();
    custom = renderHook(session);
    const reloadDisabledHtml = renderField(custom);
    expect(reloadDisabledHtml).toContain('role="alert"');
    expect(reloadDisabledHtml).toContain(CUSTOM_ENDPOINT_COPY.optIn.disabledMemberView);
    expect(custom.blocked).toBe(true);
    const reloadSubmitResult = await custom.submit(
      { target: productTarget, tone: "clear", language: "zh-CN" },
      () => true,
    );
    expect(reloadSubmitResult).toBeNull();
    expect(apiMock.generateCustomSuggestion).not.toHaveBeenCalled();

    custom.select("");
    custom = renderHook(session);
    expect(custom.active).toBe(false);
    expect(renderField(custom)).toBe("");

    // 3. Mid-session disable via submit preflight
    apiMock.policy.mockResolvedValueOnce(policy(true));
    apiMock.list.mockResolvedValueOnce([cfg]);
    custom.reload();
    await settle();
    custom = renderHook(session);
    expect(custom.state?.configs).toEqual([cfg]);
    custom.select(cfg.id);
    custom = renderHook(session);
    expect(custom.state?.selected).toBe(cfg.id);
    expect(custom.active).toBe(true);
    expect(custom.blocked).toBe(false);
    expect(renderField(custom)).toContain(cfg.configName);

    apiMock.policy.mockResolvedValueOnce(policy(false));
    const preflightSubmitResult = await custom.submit(
      { target: productTarget, tone: "clear", language: "zh-CN" },
      () => true,
    );
    expect(preflightSubmitResult).toBeNull();
    expect(apiMock.generateCustomSuggestion).not.toHaveBeenCalled();

    custom = renderHook(session);
    const preflightDisabledHtml = renderField(custom);
    expect(preflightDisabledHtml).toContain('role="alert"');
    expect(preflightDisabledHtml).toContain(CUSTOM_ENDPOINT_COPY.optIn.disabledMemberView);
    expect(custom.blocked).toBe(true);

    custom.select("");
    custom = renderHook(session);
    expect(custom.active).toBe(false);
    expect(renderField(custom)).toBe("");
  });

  it("(c) preserves model and reasoningEffort in flight and on 504 PROVIDER_TIMEOUT / 502 PROVIDER_MODEL_NOT_FOUND with defaultModelId null, retries with overrides, and resets only on accepted generation", async () => {
    const cfg = makeConfig({ defaultModelId: null, reasoningEffort: "low" });
    apiMock.policy.mockResolvedValue(policy(true));
    apiMock.list.mockResolvedValue([cfg]);
    const session = makeSession();

    renderHook(session);
    await settle();
    let custom = renderHook(session);
    custom.select(cfg.id);
    custom = renderHook(session);
    custom.choose({ model: "custom-model-x", reasoningEffort: "high" });
    custom = renderHook(session);

    // In-flight preservation
    let rejectInFlight!: (err: unknown) => void;
    apiMock.generateCustomSuggestion.mockImplementationOnce(
      () => new Promise((_, reject) => {
        rejectInFlight = reject;
      }),
    );
    const timeoutPromise = custom.submit(
      { target: productTarget, tone: "sharp", language: "zh-CN" },
      () => true,
    );
    await settle();
    custom = renderHook(session);
    expect(custom.state?.choice).toEqual({ model: "custom-model-x", reasoningEffort: "high" });

    // 504 PROVIDER_TIMEOUT preserves model and reasoningEffort
    rejectInFlight({ code: "PROVIDER_TIMEOUT", statusCode: 504 });
    expect(await timeoutPromise).toBeNull();
    custom = renderHook(session);
    expect(custom.state?.choice).toEqual({ model: "custom-model-x", reasoningEffort: "high" });
    expect(custom.state?.error).toBeTruthy();

    // 502 PROVIDER_MODEL_NOT_FOUND preserves model and reasoningEffort
    apiMock.generateCustomSuggestion.mockRejectedValueOnce({ code: "PROVIDER_MODEL_NOT_FOUND", statusCode: 502 });
    const notFoundResult = await custom.submit(
      { target: productTarget, tone: "sharp", language: "zh-CN" },
      () => true,
    );
    expect(notFoundResult).toBeNull();
    custom = renderHook(session);
    expect(custom.state?.choice).toEqual({ model: "custom-model-x", reasoningEffort: "high" });
    expect(custom.state?.error).toContain("custom-model-x");

    // Retry sends overrides and resets only on accepted generation
    apiMock.generateCustomSuggestion.mockResolvedValueOnce({
      suggestion: { id: "sug-1" },
      custom: { identityStatus: "verified", usageStatus: "returned", spendCalculated: false },
    });
    const accepted = await custom.submit(
      { target: productTarget, tone: "sharp", language: "zh-CN" },
      () => true,
    );
    expect(accepted).not.toBeNull();
    expect(apiMock.generateCustomSuggestion).toHaveBeenLastCalledWith(
      session,
      { target: productTarget, tone: "sharp", language: "zh-CN" },
      { configRef: cfg.id, revision: 1, model: "custom-model-x", reasoningEffort: "high" },
      expect.any(AbortSignal),
    );
    custom = renderHook(session);
    expect(custom.state?.choice).toEqual({ model: "" });
  });

  it("(d) revision mismatch in submit calls policy and list exactly once each and triggers no generation", async () => {
    const cfgV1 = makeConfig({ revision: 1 });
    const cfgV2 = makeConfig({ revision: 2 });
    apiMock.policy.mockResolvedValueOnce(policy(true));
    apiMock.list.mockResolvedValueOnce([cfgV1]);
    const session = makeSession();

    renderHook(session);
    await settle();
    let custom = renderHook(session);
    custom.select(cfgV1.id);
    custom = renderHook(session);

    apiMock.policy.mockClear();
    apiMock.list.mockClear();
    apiMock.policy.mockResolvedValueOnce(policy(true));
    apiMock.list.mockResolvedValueOnce([cfgV2]);

    const result = await custom.submit(
      { target: productTarget, tone: "warm", language: "zh-CN" },
      () => true,
    );
    expect(result).toBeNull();
    expect(apiMock.policy).toHaveBeenCalledTimes(1);
    expect(apiMock.list).toHaveBeenCalledTimes(1);
    expect(apiMock.generateCustomSuggestion).not.toHaveBeenCalled();
  });

  it("(e) accessible unselected option value='' uses D4['D4-02A'] 使用租户默认, never Cancel", async () => {
    const cfg = makeConfig();
    apiMock.policy.mockResolvedValueOnce(policy(true));
    apiMock.list.mockResolvedValueOnce([cfg]);
    const session = makeSession();

    renderHook(session);
    await settle();
    const custom = renderHook(session);
    const html = renderField(custom);

    expect(D4["D4-02A"]).toBe("使用租户默认");
    expect(html).toContain(`<option value="" selected="">${D4["D4-02A"]}</option>`);
    expect(html).not.toContain(`>${CUSTOM_ENDPOINT_COPY.actions.cancel}</option>`);
    expect(html).not.toContain(">Cancel</option>");
  });

  it("(f) warnings clear on switching configs and returning to official mode after nonempty warnings", async () => {
    const cfgA = makeConfig({ id: "a".repeat(32), configName: "Config A" });
    const cfgB = makeConfig({ id: "b".repeat(32), configName: "Config B" });
    apiMock.policy.mockResolvedValue(policy(true));
    apiMock.list.mockResolvedValue([cfgA, cfgB]);
    const session = makeSession();

    renderHook(session);
    await settle();
    let custom = renderHook(session);
    custom.select(cfgA.id);
    custom = renderHook(session);

    apiMock.generateCustomSuggestion.mockResolvedValue({
      suggestion: { id: "sug-warn-1" },
      custom: unverifiedReceipt,
    });

    await custom.submit({ target: productTarget, tone: "warm", language: "zh-CN" }, () => true);
    custom = renderHook(session);
    expect(custom.state?.warnings?.length).toBeGreaterThan(0);
    expect(renderWarnings(custom)).toContain('role="alert"');

    // Switching configs clears warnings
    custom.select(cfgB.id);
    custom = renderHook(session);
    expect(custom.state?.warnings).toBeUndefined();
    expect(renderWarnings(custom)).toBe("");

    // Generate again on cfgB to produce nonempty warnings before returning to official mode
    await custom.submit({ target: productTarget, tone: "warm", language: "zh-CN" }, () => true);
    custom = renderHook(session);
    expect(custom.state?.warnings?.length).toBeGreaterThan(0);
    expect(renderWarnings(custom)).toContain('role="alert"');

    // Returning to official mode (select("")) clears warnings
    custom.select("");
    custom = renderHook(session);
    expect(custom.active).toBe(false);
    expect(custom.state?.warnings).toBeUndefined();
    expect(renderWarnings(custom)).toBe("");
  });
});

async function loadFs() {
  const FS_MODULE = "node:fs";
  const fs = (await import(/* @vite-ignore */ FS_MODULE)) as {
    readFileSync(path: URL, encoding: "utf8"): string;
  };
  return fs;
}

it("keeps alert delivery volatile and scoped to the visible manager view", async () => {
  const fs = await loadFs();
  const source = (file: string) => fs.readFileSync(new URL(file, import.meta.url), "utf8");
  const field = source("../GenerationModelField.tsx");
  expect(field).toContain("state.enabled && canReadSpendAlerts(state.session)");
  expect(field).toContain('document.addEventListener("visibilitychange", start)');
  expect(field).toContain('document.visibilityState !== "hidden"');
  expect(field).toContain("controller?.abort()");
  expect(field).toContain("setDisplay(undefined)");
  expect(field + source("./modelSelectorCustom.ts") + source("./cloudClient.ts").split("function canReadSpendAlerts")[1])
    .not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|caches\.|serviceWorker|BroadcastChannel|seenSpendAlerts/);
});

describe("S11-F3b custom batch recovery", () => {
  const session = makeSession();
  const live = () => true;
  const initial = makeConfig({ credential: "keyless", baseUrl: "http://127.0.0.1:8000/v1" });
  const changed = { baseUrl: "http://127.0.0.1:9000", protocol: "gemini-generate-content", consentCategories: [] } satisfies Partial<StoredCustomConfig>;
  const products = [
    { id: "prod-1", status: "draft", description: "done", seoTitle: "" },
    { id: "prod-2", status: "draft", description: "", seoTitle: "" },
  ];
  const first = { id: "first", target: productTarget, custom: unverifiedReceipt };
  const second = { id: "second", target: { kind: "product", productId: "prod-2", field: "description" },
    custom: { identityStatus: "verified", usageStatus: "malformed_usage", spendCalculated: false } };
  const pin = { state: "paused", error: { code: "PIN_REVALIDATION_REQUIRED" }, statusCode: 409 };
  const consent = { state: "paused", error: { code: "CUSTOM_CONSENT_REQUIRED" }, statusCode: 403 };

  async function start(result: object, update: Partial<StoredCustomConfig> = {},
    choice: Choice = { model: "override" }, config = initial) {
    apiMock.policy.mockResolvedValue(policy(true));
    apiMock.list.mockResolvedValueOnce([config]).mockResolvedValueOnce([config])
      .mockResolvedValue([{ ...config, revision: 2, ...update }]);
    apiMock.fetchWorkspace.mockResolvedValue({ revision: 1, state: { products } });
    apiMock.batchGenerateCustomSuggestions.mockResolvedValue({ createdCount: 1, suggestions: [first], ...result });
    apiMock.generateCustomSuggestion.mockImplementation(async (_, { target }) => ({
      suggestion: { id: target.field, target }, custom: unverifiedReceipt,
    }));
    apiMock.request.mockImplementation(async () => Response.json({ consentCategories: ["products"] }));
    renderHook(session);
    await settle();
    renderHook(session).select(config.id);
    renderHook(session).choose(choice);
    await renderHook(session).submitBatch("warm", live);
    return renderHook(session);
  }

  function resultHtml(custom: ReturnType<typeof renderHook>) {
    // The hook occupies the first state slot. Keep the checkbox stable across SSR renders.
    harness.state.cursor = 1;
    return renderToStaticMarkup(createElement(CustomBatchResult, { custom, busy: false, resume: vi.fn() }));
  }

  it("reviews the new keyless recipient and sends consent before just the remaining fields", async () => {
    const custom = await start(consent, changed, { model: "" });
    expect(custom.state?.batch).toMatchObject({ pause: "consent", reviewedRevision: 2 });
    const html = resultHtml(custom);
    const endpointOrigin = new URL(changed.baseUrl).origin;
    for (const text of [connectionCopy.disclosure, connectionCopy.products, connectionCopy.site, connectionCopy.excluded,
      connectionCopy.boundary, fillTemplate(connectionCopy.summary, { endpointOrigin, protocol: changed.protocol }),
      fillTemplate(connectionCopy.approve, { endpointOrigin }), batchCopy.consent[0],
      fillTemplate(batchCopy.consent[1], { endpointOrigin, completedCount: "1", remainingCount: "2" })]) {
      expect(html).toContain(text.replaceAll("'", "&#x27;"));
    }
    expect(html).not.toContain("127.0.0.1:8000");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Review consent and resume/);
    expect(apiMock.request).not.toHaveBeenCalled();
    expect(html).toMatch(/<input type="checkbox"(?![^>]*checked)/);
    harness.state.values[1] = true;
    const confirmed = resultHtml(custom);
    expect(confirmed).toMatch(/<input type="checkbox"[^>]*checked=""/);
    expect(confirmed).toMatch(/<button(?![^>]*disabled)[^>]*>Review consent and resume/);
    const result = await custom.submitBatch("warm", live, { productsApproved: true });
    expect(result).toMatchObject({ state: "completed", createdCount: 3 });
    expect(apiMock.request).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/tenants/tenant-1/ai/custom-configs/" + initial.id + "/2/consent",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ category: "products" }) }));
    expect(apiMock.request).toHaveBeenCalledBefore(apiMock.generateCustomSuggestion);
    expect(apiMock.generateCustomSuggestion.mock.calls.map(([, input]) => input.target)).toEqual([
      second.target, { ...second.target, field: "seoTitle" },
    ]);
    expect(apiMock.batchGenerateCustomSuggestions).toHaveBeenCalledTimes(1);
  });

  it("revalidates the pin on the same recipient without a consent write", async () => {
    const custom = await start(pin);
    expect(resultHtml(custom)).toContain(batchCopy.pin[2]);
    expect(await custom.submitBatch("warm", live, { productsApproved: false })).toMatchObject({ state: "completed", createdCount: 3 });
    expect(apiMock.generateCustomSuggestion).toHaveBeenCalledTimes(2);
    expect(apiMock.generateCustomSuggestion.mock.calls[0][2]).toMatchObject({ model: "override", revision: 2 });
    expect(renderHook(session).state?.generation).toBe(2);
    expect(apiMock.request).not.toHaveBeenCalled();
  });

  it.each([
    [consent, { defaultModelId: null, consentCategories: [] }, { model: "", reasoningEffort: "high" }],
    [consent, changed, { model: "org/model" }],
    [pin, changed, { model: "org/model" }],
    [pin, { consentCategories: ["site"] }, { model: "override" }],
    [consent, { supportsReasoningEffort: false }, { model: "override", reasoningEffort: "high" }],
  ] as [typeof pin, Partial<StoredCustomConfig>, Choice][])("blocks invalid revision %# even with a stale review", async (pause, update, choice) => {
    const custom = await start(pause, update, choice);
    const batch = custom.state!.batch!;
    expect(batch.reviewedRevision).toBeUndefined();
    const reviewed = { ...batch, reviewedRevision: 2, reviewedRecipient: custom.config, renewConsent: pause === consent || update === changed };
    expect(canResumeConfig(custom.config!, reviewed)).toBe(false);
    const html = resultHtml({ ...custom, state: { ...custom.state!, batch: reviewed } });
    expect(html).toContain(generationCopy.CONFIG_UNAVAILABLE);
    expect(html).not.toContain(batchCopy[batch.pause!][2]);
    expect(html).toContain("Cancel remaining items");
    await resumeCustomBatch(session, custom.config!, reviewed, true, custom.state!.signal, live, vi.fn());
    expect(apiMock.request).not.toHaveBeenCalled();
    expect(apiMock.generateCustomSuggestion).not.toHaveBeenCalled();
  });

  it("requires fresh products approval alongside 409 revalidation and sends only the suffix", async () => {
    const choice = { model: "override", reasoningEffort: "high" } as const;
    const custom = await start(pin, { ...changed, pin: undefined }, choice, { ...initial, pin: choice });
    expect(custom.state?.batch).toMatchObject({ pause: "pin", reviewedRevision: 2, renewConsent: true });
    expect(custom.config?.pin).toBeUndefined();
    const html = resultHtml(custom);
    expect(html).toContain(connectionCopy.products);
    expect(html).toContain("override high");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Revalidate and resume/);
    await custom.submitBatch("warm", live, { productsApproved: false });
    expect(apiMock.request).not.toHaveBeenCalled();
    expect(apiMock.generateCustomSuggestion).not.toHaveBeenCalled();
    const result = await custom.submitBatch("warm", live, { productsApproved: true });
    expect(result).toMatchObject({ state: "completed", createdCount: 3 });
    expect(apiMock.request).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/tenants/tenant-1/ai/custom-configs/" + initial.id + "/2/consent",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ category: "products" }) }));
    expect(apiMock.request).toHaveBeenCalledBefore(apiMock.generateCustomSuggestion);
    expect(apiMock.batchGenerateCustomSuggestions).toHaveBeenCalledTimes(1);
    expect(apiMock.generateCustomSuggestion.mock.calls.map(([, input, selection]) => [input.target, selection]))
      .toEqual([second.target, { ...second.target, field: "seoTitle" }].map(target =>
        [target, { ...choice, revision: 2, configRef: initial.id }]));
  });

  it.each([{ baseUrl: initial.baseUrl }, { protocol: initial.protocol }, { supportsReasoningEffort: false },
    { revision: 3 }, { credential: "configured" }] as Partial<StoredCustomConfig>[])(
    "blocks changed review %# before consent or generation", async drift => {
      const custom = await start(pin, changed, { model: "override", reasoningEffort: "high" });
      expect(custom.state?.batch?.reviewedRevision).toBe(2);
      apiMock.list.mockResolvedValue([{ ...custom.config!, ...drift }]);
      await custom.submitBatch("warm", live, { productsApproved: true });
      expect(apiMock.request).not.toHaveBeenCalled();
      expect(apiMock.generateCustomSuggestion).not.toHaveBeenCalled();
    });

  it("blocks both writes when the workspace changes before combined approval", async () => {
    const custom = await start(pin, changed);
    expect(custom.state?.batch?.renewConsent).toBe(true);
    apiMock.fetchWorkspace.mockResolvedValue({ revision: 2, state: { products } });
    await custom.submitBatch("warm", live, { productsApproved: true });
    expect(renderHook(session).state?.batch?.reviewedRevision).toBeUndefined();
    expect(apiMock.request).not.toHaveBeenCalled();
    expect(apiMock.generateCustomSuggestion).not.toHaveBeenCalled();
  });

  it("does not carry a pin across a recipient change", async () => {
    const custom = await start(pin, { baseUrl: changed.baseUrl });
    expect(custom.state?.batch?.reviewedRevision).toBeUndefined();
    expect(resultHtml(custom)).toContain(generationCopy.CONFIG_UNAVAILABLE);
  });

  it("withdraws resume on workspace drift and unlocks the fieldset on cancel", async () => {
    const custom = await start(pin);
    expect(custom).toMatchObject({ paused: true, blocked: true, batchBlocked: true });
    expect(renderField(custom)).toMatch(/<fieldset[^>]*disabled/);
    apiMock.fetchWorkspace.mockResolvedValue({ revision: 2, state: { products } });
    await custom.submitBatch("warm", live, { productsApproved: false });
    const stale = renderHook(session);
    expect(stale.state?.batch?.reviewedRevision).toBeUndefined();
    expect(stale.state?.error).toBe(generationCopy.CONFIG_UNAVAILABLE);
    expect(resultHtml(stale)).toContain(generationCopy.CONFIG_UNAVAILABLE);
    expect(resultHtml(stale)).not.toContain(batchCopy.pin[2]);
    expect(apiMock.generateCustomSuggestion).not.toHaveBeenCalled();
    stale.cancelBatch();
    const cancelled = renderHook(session);
    expect(cancelled.state?.batch).toBeUndefined();
    expect(cancelled).toMatchObject({ paused: false, blocked: false, batchBlocked: false });
    expect(renderField(cancelled)).not.toMatch(/<fieldset[^>]*disabled/);
  });

  it("renders adopted settings and per-item identity and usage warnings", async () => {
    const custom = await start({ state: "completed", createdCount: 2, suggestions: [first, second] }, { pin: undefined }, { model: "" });
    const html = resultHtml(custom);
    expect(html).toContain(fillTemplate(batchCopy.adopted, { endpointOrigin: new URL(initial.baseUrl).origin }));
    expect(html).toContain(generationCopy.identity[0]);
    expect(html).toContain(generationCopy.absent[1]);
    expect(html).toContain(generationCopy.malformed_usage[1]);
    expect(html.match(/role="alert"/g)).toHaveLength(3);
  });

  it.each([0, 1])("keeps an unused override on timeout with %i saved items", async createdCount => {
    const custom = await start({ state: "halted", statusCode: 504, error: { code: "PROVIDER_TIMEOUT" },
      createdCount, suggestions: createdCount ? [first] : [] }, {}, { model: "override" }, { ...initial, defaultModelId: null });
    expect(custom.state?.choice.model).toBe(createdCount ? "" : "override");
    expect(custom.state?.generation).toBe(1);
    expect(resultHtml(custom)).toMatch(/role="alert"><svg[^>]*aria-hidden="true"[^>]*>.*?<\/svg>Batch halted.*processed and billed/);
  });

  it("reports simultaneous membership removal and edit without disclosing item details", async () => {
    const custom = await start({ state: "halted", causes: ["membership_removed", "non_halting_edit"], suggestions: undefined });
    expect(resultHtml(custom)).toContain("both causes recorded");
    expect(resultHtml(custom)).not.toContain("prod-1");
  });
});
