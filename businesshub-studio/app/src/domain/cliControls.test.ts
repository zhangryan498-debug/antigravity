import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CliQuotaDashboard,
  QuotaReading,
  refreshSummary,
} from "../CliQuotaDashboard";
import {
  CliModelControls,
  GenerationModelField,
} from "../GenerationModelField";
import { cliCatalog, type CatalogEntry } from "../../../local-worker/cliCatalog";
import {
  TARGET_FIELD_MAX_LENGTH,
  parseLimits,
  type ReadQuota,
  type Reading,
} from "../../../local-worker/cliContract";
import { createBridge, type Exchange, type LiveSession } from "./cliBridgeClient";
import { bridgeCopy, createQuota, quotaAllowed, quotaCopy } from "./cliQuota";
import { createCliSelection } from "./modelSelectorCli";
import { D4, GenerationModelController } from "./modelSelectorWiring";

const nowMs = Date.UTC(2026, 11, 14, 12, 0, 0);
const refreshedAt = new Date(nowMs).toISOString();
const resetsAt = new Date(nowMs + 3600_000).toISOString();

const decodeHtml = (html: string) =>
  html.replaceAll("&quot;", '"').replaceAll("&#x27;", "'");

const fixtureCatalog: readonly CatalogEntry[] = cliCatalog.map(
  (entry): CatalogEntry =>
    entry.cli === "codex"
      ? {
          ...entry,
          models: ["codex-mini", "codex-max"],
          defaultEfforts: ["low", "medium"],
          perModelEfforts: {
            "codex-mini": ["low"],
            "codex-max": ["medium", "high"],
          },
          nativeInvokeSupported: true,
          nativeQuotaSupported: true,
        }
      : entry.cli === "hermes"
        ? {
            ...entry,
            models: ["hermes-1"],
            defaultEfforts: [],
            perModelEfforts: { "hermes-1": [] },
            nativeInvokeSupported: true,
            nativeQuotaSupported: false,
          }
        : {
            ...entry,
            models: [`${entry.cli}-default`],
            defaultEfforts: ["medium"],
            perModelEfforts: { [`${entry.cli}-default`]: ["medium"] },
            nativeInvokeSupported: true,
            nativeQuotaSupported: true,
          },
);

function makeBridgeFixture(opts: {
  holder?: boolean;
  role?: "owner" | "admin" | "viewer";
  siteRole?: "owner" | "admin" | "viewer";
  activeSiteId?: string;
  pairStatus?: number;
} = {}) {
  const {
    holder = false,
    role = "owner",
    siteRole,
    activeSiteId = "site-1",
    pairStatus = 200,
  } = opts;
  const calls: Array<{ path: string; body?: string }> = [];
  const live: LiveSession = {
    sessionEpoch: "epoch-1",
    activeMode: "cli",
    activeSiteId,
    owns: () => true,
    session: {
      user: { id: "user-1" },
      tenant: { id: "tenant-1" },
      role,
      permissions: ["ai:generate"],
      ...(siteRole
        ? { siteRoles: [{ siteId: activeSiteId, role: siteRole, permissions: [] }] }
        : {}),
    },
  };

  const exchange: Exchange = async (call) => {
    calls.push({ path: call.path, body: call.body });
    if (call.path === "/health") {
      return {
        status: 200,
        body: {
          ok: true,
          protocolVersion: "q13c-r5",
          hostFamily: "ipv4",
          transport: "loopback_http",
          limits: parseLimits(),
          paired: true,
        },
      };
    }
    if (call.path === "/pair") {
      if (pairStatus !== 200) {
        return {
          status: pairStatus,
          body: { ok: false, error: { code: "ACCESS_DENIED" } },
        };
      }
      return {
        status: 200,
        body: {
          ok: true,
          token: "T".repeat(42) + "A",
          pairingId: "P".repeat(42) + "A",
          localAccountId: "A".repeat(22),
          holder,
          bindingEpoch: "epoch-1",
          expiresAt: new Date(nowMs + 300_000).toISOString(),
        },
      };
    }
    if (call.path === "/invoke") {
      const req = JSON.parse(call.body ?? "{}");
      return {
        status: 200,
        body: {
          requestId: req.requestId,
          op: "invoke",
          cli: req.cli,
          ok: true,
          modelResolution: req.model ? "explicit_static" : "cli_default",
          requestedModel: req.model ?? null,
          outputSource: "native_structured",
          suggestion: { content: "Generated copy" },
        },
      };
    }
    if (call.path === "/pair/revoke") {
      return { status: 200, body: { ok: true } };
    }
    return { status: 200, body: { ok: true } };
  };

  const bridge = createBridge(() => live, {
    exchange,
    now: () => nowMs,
    catalog: fixtureCatalog,
  });

  return { bridge, calls, live };
}

function makeFakeSource(opts: { visible?: boolean; paired?: boolean } = {}) {
  const { visible = true, paired = true } = opts;
  const requests: ReadQuota[] = [];
  const listeners = new Set<() => void>();
  let responder = async (req: ReadQuota): Promise<Reading> => ({
    refreshedAt,
    submissionBlocked: false,
    outputSource: "native_structured",
    windows: [
      {
        status: "ok",
        window: `${req.cli}-day`,
        usage: { value: 25, unit: "%" },
        remaining: { value: 75, unit: "%" },
        resetsAt,
      },
    ],
  });

  const source = {
    state: () =>
      paired
        ? { visible, limits: parseLimits(), generation: 1 }
        : null,
    onReset: (fn: () => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    readQuota: async (request: ReadQuota) => {
      requests.push(request);
      return {
        op: "readQuota" as const,
        cli: request.cli,
        requestId: request.requestId,
        ok: true as const,
        reading: await responder(request),
      };
    },
  };

  return {
    source,
    requests,
    setResponder: (fn: typeof responder) => {
      responder = fn;
    },
    triggerReset: () => {
      for (const fn of listeners) fn();
    },
  };
}

function makeStorageSpy() {
  return {
    getItem: vi.fn(() => null),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
    key: vi.fn(() => null),
    length: 0,
  };
}

let fetchSpy: ReturnType<typeof vi.fn>;
let localStorageSpy: ReturnType<typeof makeStorageSpy>;
let sessionStorageSpy: ReturnType<typeof makeStorageSpy>;

beforeEach(() => {
  fetchSpy = vi.fn(() => Promise.reject(new Error("network disabled in unit tests")));
  localStorageSpy = makeStorageSpy();
  sessionStorageSpy = makeStorageSpy();
  vi.stubGlobal("fetch", fetchSpy);
  vi.stubGlobal("localStorage", localStorageSpy);
  vi.stubGlobal("sessionStorage", sessionStorageSpy);
});

afterEach(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(localStorageSpy.setItem).not.toHaveBeenCalled();
  expect(localStorageSpy.removeItem).not.toHaveBeenCalled();
  expect(localStorageSpy.clear).not.toHaveBeenCalled();
  expect(sessionStorageSpy.setItem).not.toHaveBeenCalled();
  expect(sessionStorageSpy.removeItem).not.toHaveBeenCalled();
  expect(sessionStorageSpy.clear).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

describe("S11-F5 Slice 2a: CliQuotaDashboard, QuotaReading, and refreshSummary", () => {
  it("formats refreshSummary for progress (<9), partial failures, and full success", () => {
    expect(refreshSummary(0, 0)).toBe(
      bridgeCopy.progress.replace("<completedCount>", "0"),
    );
    expect(refreshSummary(5, 1)).toBe(
      bridgeCopy.progress.replace("<completedCount>", "5"),
    );
    expect(refreshSummary(9, 1)).toBe(
      bridgeCopy.partial
        .replace("<completedCount>", "8")
        .replace("<failedCount>", "1"),
    );
    expect(refreshSummary(9, 0)).toBe("");
  });

  it("renders unpaired dashboard with password code input, guidance, and zero auto-probes", () => {
    const { bridge, calls } = makeBridgeFixture();
    const html = renderToStaticMarkup(createElement(CliQuotaDashboard, { bridge }));

    expect(calls).toHaveLength(0);
    expect(html).toContain(quotaCopy.heading);
    expect(html).toContain(quotaCopy.visibility);
    expect(html).toContain(bridgeCopy.pairing);
    expect(html).toContain(bridgeCopy.instructions);
    expect(html).toContain(bridgeCopy.code);
    expect(html).toContain('type="password"');
    expect(html).toContain(bridgeCopy.pair);
    expect(html).toContain(quotaCopy.unavailable);
    expect(html).toContain(bridgeCopy.unpaired);
  });

  it("clears pairing form value on submit, never echoes bootstrap code, and cleans up on disconnect", async () => {
    const { bridge } = makeBridgeFixture();
    const resetReasons: string[] = [];
    const unsubscribe = bridge.onReset((reason) => resetReasons.push(reason));

    const secretCode = "ONE-TIME-SECRET-9988";
    const form = { value: secretCode };
    const result = await bridge.pair(form);

    expect(result).toEqual({ ok: true });
    expect(form.value).toBe("");
    expect(bridge.state()).not.toBeNull();

    const pairedHtml = renderToStaticMarkup(createElement(CliQuotaDashboard, { bridge }));
    expect(pairedHtml).not.toContain(secretCode);
    expect(pairedHtml).toContain(bridgeCopy.paired);
    expect(pairedHtml).toContain(bridgeCopy.disconnect);

    const disc = await bridge.disconnect();
    expect(disc).toEqual({ acknowledged: true });
    expect(resetReasons).toEqual(["cleared"]);
    expect(bridge.state()).toBeNull();

    const unpairedHtml = renderToStaticMarkup(createElement(CliQuotaDashboard, { bridge }));
    expect(unpairedHtml).toContain(bridgeCopy.unpaired);
    unsubscribe();
  });

  it("clears failed 401 pairing input, keeps state unpaired, and never echoes bootstrap code", async () => {
    const { bridge } = makeBridgeFixture({ pairStatus: 401 });
    const secretCode = "INVALID-SECRET-401";
    const form = { value: secretCode };
    const result = await bridge.pair(form);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(401);
    }
    expect(form.value).toBe("");
    expect(bridge.state()).toBeNull();

    const html = renderToStaticMarkup(createElement(CliQuotaDashboard, { bridge }));
    expect(html).not.toContain(secretCode);
    expect(html).toContain(bridgeCopy.unpaired);
  });

  it("renders paired dashboard with all 9 CLI names, manual buttons (type=button), and zero auto-probes on mount/re-render (SSR)", async () => {
    const { bridge, calls } = makeBridgeFixture({ holder: true });
    expect(await bridge.pair({ value: "pair-code" })).toEqual({ ok: true });
    const callsAfterPair = calls.length;

    const firstHtml = renderToStaticMarkup(createElement(CliQuotaDashboard, { bridge }));
    const secondHtml = renderToStaticMarkup(createElement(CliQuotaDashboard, { bridge }));

    expect(calls.length).toBe(callsAfterPair);
    expect(firstHtml).toBe(secondHtml);
    expect(firstHtml).toContain(bridgeCopy.refreshAll);
    expect(firstHtml).toContain(bridgeCopy.disconnect);
    expect(firstHtml).toContain('type="button"');

    for (const entry of cliCatalog) {
      expect(firstHtml).toContain(entry.displayName);
    }
    const refreshButtons = firstHtml.match(new RegExp(quotaCopy.refresh, "g")) ?? [];
    expect(refreshButtons.length).toBeGreaterThanOrEqual(9);

    expect(await bridge.disconnect()).toEqual({ acknowledged: true });
  });

  it("distinguishes established state.visible=false Row 59 denial from neutral transport ACCESS_DENIED Row 57", async () => {
    const { bridge } = makeBridgeFixture({ holder: false, role: "viewer" });
    expect(await bridge.pair({ value: "pair-code" })).toEqual({ ok: true });
    expect(bridge.state()?.visible).toBe(false);

    const deniedDashboardHtml = renderToStaticMarkup(
      createElement(CliQuotaDashboard, { bridge }),
    );
    expect(deniedDashboardHtml).toContain(bridgeCopy.quotaDenied);

    const fake = makeFakeSource({ visible: false });
    const q = createQuota(fake.source);
    const deniedCard = q.card("codex");
    expect(deniedCard.status).toBe("denied");
    expect(deniedCard.submissionBlocked).toBe(false);

    const deniedCardHtml = renderToStaticMarkup(
      createElement(QuotaReading, { card: deniedCard }),
    );
    expect(deniedCardHtml).toContain(bridgeCopy.quotaDenied);
    expect(deniedCardHtml).toContain('role="alert"');

    const transportDeniedHtml = renderToStaticMarkup(
      createElement(QuotaReading, {
        card: {
          status: "unavailable",
          badge: quotaCopy.unavailable,
          copy: quotaCopy.unavailableText,
          detail: bridgeCopy.denied,
          submissionBlocked: false,
          error: { ok: false, error: { code: "ACCESS_DENIED" }, status: 403 },
        },
      }),
    );
    expect(transportDeniedHtml).toContain(bridgeCopy.denied);
    expect(transportDeniedHtml).not.toContain(bridgeCopy.quotaDenied);

    expect(await bridge.disconnect()).toEqual({ acknowledged: true });
  });

  it("renders dynamic manual QuotaReading states: loading, healthy/mixed windows, exhausted-only zero counts, and refreshAll partial with healthy siblings", async () => {
    const fake = makeFakeSource({ visible: true });
    const q = createQuota(fake.source);

    expect(q.card("codex").status).toBe("idle");
    expect(q.card("codex").submissionBlocked).toBe(false);

    // Exhausted-only card omits usage and remaining counts while preserving metadata
    fake.setResponder(async () => ({
      refreshedAt,
      submissionBlocked: false,
      outputSource: "native_structured",
      windows: [{ status: "exhausted", window: "day", resetsAt }],
    }));
    await q.refresh("codex");
    const exhaustedOnlyCard = q.card("codex");
    expect(exhaustedOnlyCard.status).toBe("windows");
    const exhaustedOnlyHtml = renderToStaticMarkup(
      createElement(QuotaReading, { card: exhaustedOnlyCard }),
    );
    expect(exhaustedOnlyHtml).toContain(quotaCopy.exhausted);
    expect(exhaustedOnlyHtml).toContain(quotaCopy.exhaustedText);
    expect(exhaustedOnlyHtml).toContain(bridgeCopy.exhausted);
    expect(exhaustedOnlyHtml).toContain(quotaCopy.resets);
    expect(exhaustedOnlyHtml).toContain(quotaCopy.refreshed);
    expect(exhaustedOnlyHtml).not.toContain(quotaCopy.usage);
    expect(exhaustedOnlyHtml).not.toContain(quotaCopy.remaining);

    // Mixed window degradation + loading state
    fake.setResponder(async () => ({
      refreshedAt,
      submissionBlocked: false,
      outputSource: "native_structured",
      windows: [
        {
          status: "ok",
          window: "day",
          usage: { value: 12, unit: "%" },
          remaining: { value: 88, unit: "%" },
          resetsAt,
        },
        {
          status: "exhausted",
          window: "week",
          resetsAt,
        },
        {
          status: "unreadable",
          window: "month",
          unreadableReason: "missing_data",
        },
      ],
    }));

    const refreshPromise = q.refresh("codex");
    const loadingCard = q.card("codex");
    expect(loadingCard.status).toBe("loading");
    const loadingHtml = renderToStaticMarkup(
      createElement(QuotaReading, { card: loadingCard }),
    );
    expect(loadingHtml).toContain(quotaCopy.loading);
    expect(loadingHtml).toContain('role="status"');

    await refreshPromise;
    expect(fake.requests).toHaveLength(2);
    expect(fake.requests[1]?.trigger).toBe("manual");

    const mixedCard = q.card("codex");
    expect(mixedCard.status).toBe("windows");
    expect(mixedCard.submissionBlocked).toBe(false);

    const mixedHtml = renderToStaticMarkup(
      createElement(QuotaReading, { card: mixedCard }),
    );
    expect(mixedHtml).toContain(quotaCopy.window);
    expect(mixedHtml).toContain(quotaCopy.usage);
    expect(mixedHtml).toContain(quotaCopy.remaining);
    expect(mixedHtml).toContain(quotaCopy.resets);
    expect(mixedHtml).toContain(quotaCopy.refreshed);
    expect(mixedHtml).toContain(quotaCopy.exhausted);
    expect(mixedHtml).toContain(quotaCopy.exhaustedText);
    expect(mixedHtml).toContain(bridgeCopy.exhausted);
    expect(mixedHtml).toContain(bridgeCopy.window.replace("<cliName>", "Codex"));
    expect(mixedHtml).toContain("12%");
    expect(mixedHtml).toContain("88%");

    // refreshAll across all 9 CLIs with 1 failure leaves 8 healthy sibling cards displayed
    fake.setResponder(async (req) => {
      if (req.cli === "codex") {
        throw new Error("bridge reset");
      }
      return {
        refreshedAt,
        submissionBlocked: false,
        outputSource: "native_structured",
        windows: [
          {
            status: "ok",
            window: `${req.cli}-day`,
            usage: { value: 20, unit: "%" },
            remaining: { value: 80, unit: "%" },
            resetsAt,
          },
        ],
      };
    });

    await q.refreshAll();
    const failedCodex = q.card("codex");
    expect(failedCodex.status).toBe("unavailable");
    expect(failedCodex.submissionBlocked).toBe(false);

    const failedHtml = renderToStaticMarkup(
      createElement(QuotaReading, { card: failedCodex }),
    );
    expect(failedHtml).toContain(quotaCopy.unavailable);
    expect(failedHtml).toContain(quotaCopy.unavailableText);
    expect(failedHtml).not.toContain("88%");

    const healthySiblings = cliCatalog.filter((e) => e.cli !== "codex");
    expect(healthySiblings).toHaveLength(8);
    for (const sibling of healthySiblings) {
      expect(q.card(sibling.cli).status).toBe("windows");
    }
    expect(refreshSummary(9, 1)).toBe(
      bridgeCopy.partial
        .replace("<completedCount>", "8")
        .replace("<failedCount>", "1"),
    );
  });

  it("verifies account holder and workspace/site owner/admin quotaAllowed visibility", () => {
    expect(quotaAllowed({ workspaceRole: "owner" }, false)).toBe(true);
    expect(quotaAllowed({ workspaceRole: "admin" }, false)).toBe(true);
    expect(quotaAllowed({ workspaceRole: "viewer" }, true)).toBe(true);
    expect(
      quotaAllowed({ workspaceRole: "viewer", activeSiteId: "s1", siteRole: "admin" }, false),
    ).toBe(true);
    expect(
      quotaAllowed({ workspaceRole: "viewer", siteRole: "owner" }, false),
    ).toBe(false);
  });
});

describe("S11-F5 Slice 2a: createCliSelection, CliModelControls, and GenerationModelField", () => {
  it("keeps static production cliCatalog empty with no invented options and preserves Codex scopedException", () => {
    expect(cliCatalog).toHaveLength(9);
    for (const entry of cliCatalog) {
      expect(entry.models).toEqual([]);
      expect(entry.defaultEfforts).toEqual([]);
      expect(entry.perModelEfforts).toEqual({});
      if (entry.cli === "codex") {
        expect(entry.scopedException).toEqual({
          authority: "Q13(b)",
          scope: "sweep11-cli-slices-only",
          standingHoldUnchanged: "r4:L274",
        });
      } else {
        expect(entry.scopedException).toBeUndefined();
      }
    }
  });

  it("manages per-invocation selection, resets incompatible effort on selectModel/selectCli, and retains invalid selections until corrected or reset", () => {
    const codex = fixtureCatalog.find((e) => e.cli === "codex")!;
    const hermes = fixtureCatalog.find((e) => e.cli === "hermes")!;
    const sel = createCliSelection(codex);

    // Default unset take omits model and reasoningEffort
    expect(sel.take()).toEqual({ ok: true, cli: "codex" });

    // Valid model + effort take succeeds and resets both
    sel.selectModel("codex-max");
    sel.selectEffort("high");
    expect(sel.take()).toEqual({
      ok: true,
      cli: "codex",
      model: "codex-max",
      reasoningEffort: "high",
    });
    expect(sel.take()).toEqual({ ok: true, cli: "codex" });

    // Incompatible effort is reset when switching to a model that disallows it
    sel.selectModel("codex-max");
    sel.selectEffort("high");
    expect(sel.getSnapshot().reasoningEffort).toBe("high");
    sel.selectModel("codex-mini");
    expect(sel.getSnapshot().reasoningEffort).toBeUndefined();
    expect(sel.getSnapshot().error).toBeUndefined();
    expect(sel.take()).toEqual({ ok: true, cli: "codex", model: "codex-mini" });

    // Compatible effort is kept when switching to a model/default that allows it
    sel.selectModel("codex-mini");
    sel.selectEffort("low");
    sel.selectModel(undefined);
    expect(sel.getSnapshot().reasoningEffort).toBe("low");

    // Switching CLI via selectCli resets both model and reasoningEffort
    sel.selectCli(hermes);
    expect(sel.getSnapshot().entry.cli).toBe("hermes");
    expect(sel.getSnapshot().model).toBeUndefined();
    expect(sel.getSnapshot().reasoningEffort).toBeUndefined();
    expect(sel.getSnapshot().error).toBeUndefined();

    // Disallowed model returns LLM_MODEL_NOT_ALLOWED and retains error until corrected/reset
    sel.selectCli(codex);
    sel.selectModel("invented-model");
    expect(sel.take()).toEqual({ ok: false, code: "LLM_MODEL_NOT_ALLOWED" });
    expect(sel.take()).toEqual({ ok: false, code: "LLM_MODEL_NOT_ALLOWED" });

    sel.reset();
    expect(sel.take()).toEqual({ ok: true, cli: "codex" });

    // Incompatible effort returns CLI_REASONING_EFFORT_NOT_ALLOWED and retains error until corrected/reset
    sel.selectModel("codex-mini");
    sel.selectEffort("high");
    expect(sel.take()).toEqual({ ok: false, code: "CLI_REASONING_EFFORT_NOT_ALLOWED" });
    expect(sel.take()).toEqual({ ok: false, code: "CLI_REASONING_EFFORT_NOT_ALLOWED" });

    sel.selectEffort("low");
    expect(sel.take()).toEqual({
      ok: true,
      cli: "codex",
      model: "codex-mini",
      reasoningEffort: "low",
    });
  });

  it("blocks invalid selection.invoke with zero bridge calls and projects one-shot model/reasoningEffort on valid invoke", async () => {
    const { bridge, calls } = makeBridgeFixture();
    expect(await bridge.pair({ value: "pair-code" })).toEqual({ ok: true });
    const codex = fixtureCatalog.find((e) => e.cli === "codex")!;
    const sel = createCliSelection(codex);
    const prompt = {
      target: { kind: "product" as const, productId: "prod-1", field: "description" as const },
      maxChars: TARGET_FIELD_MAX_LENGTH["product.description"],
    };

    // Invalid model makes zero bridge calls
    const callsBeforeInvalidModel = calls.length;
    sel.selectModel("bad-model");
    const badModelResult = await sel.invoke(bridge, {
      prompt,
      requestId: "11111111111111111111111111111111",
    });
    expect(badModelResult).toEqual({ ok: false, error: { code: "LLM_MODEL_NOT_ALLOWED" } });
    expect(calls.length).toBe(callsBeforeInvalidModel);

    // Invalid effort makes zero bridge calls
    sel.reset();
    sel.selectModel("codex-mini");
    sel.selectEffort("high");
    const callsBeforeInvalidEffort = calls.length;
    const badEffortResult = await sel.invoke(bridge, {
      prompt,
      requestId: "22222222222222222222222222222222",
    });
    expect(badEffortResult).toEqual({
      ok: false,
      error: { code: "CLI_REASONING_EFFORT_NOT_ALLOWED" },
    });
    expect(calls.length).toBe(callsBeforeInvalidEffort);

    // Valid one-shot invoke projects model + reasoningEffort and resets afterwards
    sel.selectModel("codex-max");
    sel.selectEffort("high");
    const okResult = await sel.invoke(bridge, {
      prompt,
      requestId: "33333333333333333333333333333333",
    });
    expect(okResult.ok).toBe(true);
    const firstInvokeCall = calls.filter((c) => c.path === "/invoke")[0];
    expect(JSON.parse(firstInvokeCall!.body!)).toMatchObject({
      op: "invoke",
      cli: "codex",
      model: "codex-max",
      reasoningEffort: "high",
    });
    expect(sel.getSnapshot().model).toBeUndefined();
    expect(sel.getSnapshot().reasoningEffort).toBeUndefined();

    // Next invoke without re-selecting omits model and reasoningEffort
    const secondResult = await sel.invoke(bridge, {
      prompt,
      requestId: "44444444444444444444444444444444",
    });
    expect(secondResult.ok).toBe(true);
    const secondInvokeCall = calls.filter((c) => c.path === "/invoke")[1];
    const secondBody = JSON.parse(secondInvokeCall!.body!);
    expect(secondBody).not.toHaveProperty("model");
    expect(secondBody).not.toHaveProperty("reasoningEffort");

    expect(await bridge.disconnect()).toEqual({ acknowledged: true });
  });

  it("renders CliModelControls for all 9 CLIs with default labels, no persistence/custom-endpoint copy, and disabled select vs disabled options", () => {
    for (const entry of fixtureCatalog) {
      const sel = createCliSelection(entry);
      const html = renderToStaticMarkup(createElement(CliModelControls, { selection: sel }));
      expect(html).toContain(quotaCopy.defaultModel);
      expect(html).toContain("Use CLI default reasoning effort");
      expect(html).toContain("CLI model (this invocation only)");
      expect(html).toContain("Reasoning effort (this invocation only)");
      expect(html).not.toMatch(/custom endpoint|base url|api key/i);
    }

    // Full disabled reasoning-effort <select> (Row 28) when zero reviewed overrides exist
    const hermes = fixtureCatalog.find((e) => e.cli === "hermes")!;
    const hermesSel = createCliSelection(hermes);
    hermesSel.selectModel("hermes-1");
    const fullDisabledHtml = renderToStaticMarkup(
      createElement(CliModelControls, { selection: hermesSel }),
    );
    expect(fullDisabledHtml).toContain("aria-describedby=");
    expect(fullDisabledHtml).toMatch(/<select id="[^"]*-effort"[^>]*disabled=""/);
    expect(fullDisabledHtml).not.toMatch(/<select id="[^"]*-model"[^>]*disabled=""/);
    expect(fullDisabledHtml).toContain(
      "Reasoning effort is fixed by Hermes for the current model selection and cannot be overridden here.",
    );

    // Partial disabled <option> elements (Row 27) while effort <select> remains enabled
    const codex = fixtureCatalog.find((e) => e.cli === "codex")!;
    const codexSel = createCliSelection(codex);
    codexSel.selectModel("codex-mini");
    const partialDisabledHtml = renderToStaticMarkup(
      createElement(CliModelControls, { selection: codexSel }),
    );
    expect(partialDisabledHtml).toContain("aria-describedby=");
    expect(partialDisabledHtml).not.toMatch(/<select id="[^"]*-effort"[^>]*disabled=""/);
    expect(partialDisabledHtml).toContain('<option value="low">low</option>');
    expect(partialDisabledHtml).toContain('<option value="medium" disabled="">medium</option>');
    expect(partialDisabledHtml).toContain('<option value="high" disabled="">high</option>');
    expect(partialDisabledHtml).toContain(
      "Disabled reasoning-effort options are not supported for this CLI and model selection.",
    );
  });

  it("renders exact rejection copy for LLM_MODEL_NOT_ALLOWED (§11.2) and CLI_REASONING_EFFORT_NOT_ALLOWED (§14.3 Row 30)", () => {
    const codex = fixtureCatalog.find((e) => e.cli === "codex")!;
    const sel = createCliSelection(codex);

    sel.selectModel("bad-model");
    sel.take();
    const badModelHtml = renderToStaticMarkup(
      createElement(CliModelControls, { selection: sel }),
    );
    expect(badModelHtml).toContain('role="alert"');
    expect(decodeHtml(badModelHtml)).toContain(
      'Model "bad-model" is not on the reviewed static model list for Codex. Choose an allowed model from the list, or leave the model unset to use Codex\'s default model.',
    );

    sel.reset();
    sel.selectModel("codex-mini");
    sel.selectEffort("high");
    sel.take();
    const badEffortHtml = renderToStaticMarkup(
      createElement(CliModelControls, { selection: sel }),
    );
    expect(badEffortHtml).toContain('role="alert"');
    expect(decodeHtml(badEffortHtml)).toContain(
      "The selected reasoning effort is not allowed for Codex with this model selection. Choose an enabled option or leave reasoning effort unset to use the CLI default.",
    );
  });

  it("integrates cliSelection into GenerationModelField using real GenerationModelController in cli and non-CLI modes", async () => {
    const cliController = new GenerationModelController({ cli: true });
    const cliSnapshot = cliController.getSnapshot();
    const codex = fixtureCatalog.find((e) => e.cli === "codex")!;
    const cliSelection = createCliSelection(codex);

    // Covered CLI with cliSelection renders CliModelControls and omits D4-10
    const coveredCliHtml = renderToStaticMarkup(
      createElement(GenerationModelField, {
        id: "gen-model-field",
        kind: "single",
        snapshot: cliSnapshot,
        controller: cliController,
        cliSelection,
      }),
    );
    expect(coveredCliHtml).toContain("CLI model (this invocation only)");
    expect(coveredCliHtml).not.toContain(D4["D4-10"]);

    // Old CLI without cliSelection renders D4-10 and omits CliModelControls
    const oldCliHtml = renderToStaticMarkup(
      createElement(GenerationModelField, {
        id: "gen-model-field",
        kind: "single",
        snapshot: cliSnapshot,
        controller: cliController,
      }),
    );
    expect(oldCliHtml).toContain(D4["D4-10"]);
    expect(oldCliHtml).not.toContain("CLI model (this invocation only)");

    // Real non-CLI controller snapshot ignores cliSelection and leaves D4-06A unchanged
    const nonCliController = new GenerationModelController();
    nonCliController.setIdentity({ userId: "u1", tenantId: "t1" }, async () => ({
      provider: "openai",
      region: "us",
      eligibleModels: [{ modelId: "m-a", displayName: "Model A" }],
      effectiveDefault: { modelId: "m-a", displayName: "Model A", source: "tenant" },
      defaultUnavailable: false,
      rememberedModel: null,
      rememberedUnavailable: false,
    }));
    await new Promise<void>((resolvePromise) => setTimeout(resolvePromise, 0));
    const nonCliSnapshot = nonCliController.getSnapshot();

    const nonCliHtml = renderToStaticMarkup(
      createElement(GenerationModelField, {
        id: "gen-model-field",
        kind: "single",
        snapshot: nonCliSnapshot,
        controller: nonCliController,
        cliSelection,
      }),
    );
    expect(nonCliHtml).toContain("Model A");
    expect(nonCliHtml).not.toContain("CLI model (this invocation only)");
    expect(D4["D4-06A"]).toBe(
      "所选模型 {model} 不在当前租户、服务商与区域的已授权列表中；请从列表中改选可用模型后重试。",
    );
  });
});
