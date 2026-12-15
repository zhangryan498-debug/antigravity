import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CloudSession, CustomPolicy, SuggestionTarget } from "./cloudClient";
import { CUSTOM_ENDPOINT_COPY, type DataCategory, type StoredCustomConfig } from "./customEndpoint";
import type { CustomReceipt } from "./modelSelectorCustom";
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
}));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: harness.useState,
  useEffect: harness.useEffect,
}));

vi.mock("./cloudClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./cloudClient")>()),
  customSettingsClient: vi.fn(() => ({
    policy: apiMock.policy,
    list: apiMock.list,
  })),
  generateCustomSuggestion: apiMock.generateCustomSuggestion,
}));

const { useCustomGeneration } = await import("../useGenerationModelSelector");
const { CustomGenerationField, CustomResultWarnings, GenerationModelField } = await import("../GenerationModelField");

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
