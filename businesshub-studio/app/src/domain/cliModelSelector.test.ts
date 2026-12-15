import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CliForm, CliPreview, failureMessage, CliQuotaDashboard,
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
  type Reading, type Generated,
} from "../../../local-worker/cliContract";
import { createBridge, type BridgeError, type Exchange, type LiveSession } from "./cliBridgeClient";
import { bridgeCopy, createQuota, quotaAllowed, quotaCopy } from "./cliQuota";
import { createCliSelection } from "./modelSelector";
import { D4, GenerationModelController, resetSessionModelController } from "./modelSelectorWiring";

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
    expect(pairedHtml).toMatch(/<strong role="status" class="status-chip status-success"><svg[^>]*aria-hidden="true"/);
    expect(pairedHtml).toContain("</svg>" + bridgeCopy.paired);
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

  it("marks only pending refresh actions busy and clears them after completion", async () => {
    const { bridge } = makeBridgeFixture({ holder: true });
    await bridge.pair({ value: "pair-code" });
    const dashboard = mount(CliQuotaDashboard, { bridge });
    const child = find(dashboard, el => el.props.bridge === bridge, "quota cards");
    const cards = mount(child.type as (p: { bridge: typeof bridge }) => ReactNode, { bridge });
    const busy = () => nodes(cards).filter(el => el.type === "button" && el.props["aria-busy"]).map(el => el.props.children);
    expect(busy()).toEqual([]);
    click(buttonIn(cards, quotaCopy.refresh));
    cards.flush();
    expect(busy()).toEqual([quotaCopy.refresh]);
    await cards.settle();
    expect(busy()).toEqual([]);
    click(buttonIn(cards, bridgeCopy.refreshAll));
    cards.flush();
    expect(busy()).toEqual([bridgeCopy.refreshAll, ...cliCatalog.map(() => quotaCopy.refresh)]);
    await cards.settle();
    expect(busy()).toEqual([]);
    await bridge.disconnect();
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

import { Fragment, isValidElement, type ReactElement, type ReactNode } from "react";
import { Catalog, Builder, SiteWorkspace, SiteCliFields, siteCliTarget } from "../features";
import { CloudWorkbench } from "../cloudFeatures";
import { createSeed } from "./seed";
import { archiveLocalSite, createLocalSite } from "./store";
import type { Release, StudioState } from "./model";
import type { Mock } from "vitest";
import type { CliSelection } from "./modelSelector";
import {

  actOnSuggestion,
  createSiteReleaseOnServer,
  deleteSiteMemberRoleOnServer,
  delistSiteOnServer,
  fetchAiBudget,
  fetchSiteManifestOnServer,
  fetchAuthMe,
  fetchHealth,
  fetchSchedulerConfigApi,
  fetchShopifyState,
  fetchSiteDetail,
  fetchWorkspace,
  batchGenerateSuggestions,
  generateSuggestion,
  getAiModels,
  listAuditLogs,
  listSiteMembersOnServer,
  listSuggestions,
  putSiteMemberRoleOnServer,
  relistSiteOnServer,
  restoreSiteReleaseOnServer,

  type CloudSession,
  type Role,

} from "./cloudClient";
// Component hook harness adapted from m2CloudRoles for offline generation tests.
const hk = vi.hoisted(() => {
  type Frame = {
    cells: unknown[];
    cursor: number;
    queue: Array<() => void>;
    effects: Array<{ cleanup: unknown }>;
    unsubs: Array<() => void>;
    dirty: boolean;
    dead: boolean;
  };
  const st = { active: null as Frame | null, ids: 0 };
  const changed = (prev: readonly unknown[] | undefined, next: readonly unknown[] | undefined) =>
    !prev || !next || prev.length !== next.length || next.some((dep, i) => !Object.is(dep, prev[i]));
  const current = (): Frame => {
    if (!st.active) throw new Error("hook called outside the harness");
    return st.active;
  };
  const cell = <T>(frame: Frame, init: () => T): T => {
    const index = frame.cursor++;
    if (index === frame.cells.length) frame.cells.push(init());
    return frame.cells[index] as T;
  };
  return {
    st,
    newFrame: (): Frame => ({ cells: [], cursor: 0, queue: [], effects: [], unsubs: [], dirty: false, dead: false }),
    useState(initial: unknown) {
      const frame = current();
      const slot = cell(frame, () => {
        const s = {
          value: typeof initial === "function" ? (initial as () => unknown)() : initial,
          set: (next: unknown) => {
            if (frame.dead) return;
            const value = typeof next === "function" ? (next as (prev: unknown) => unknown)(s.value) : next;
            if (Object.is(value, s.value)) return;
            s.value = value;
            frame.dirty = true;
          },
        };
        return s;
      });
      return [slot.value, slot.set];
    },
    useEffect(effect: () => unknown, deps?: readonly unknown[]) {
      const frame = current();
      let fresh = false;
      const slot = cell(frame, () => {
        fresh = true;
        const s = { deps: undefined as readonly unknown[] | undefined, cleanup: undefined as unknown };
        frame.effects.push(s);
        return s;
      });
      if (!fresh && !changed(slot.deps, deps)) return;
      slot.deps = deps;
      frame.queue.push(() => {
        if (typeof slot.cleanup === "function") (slot.cleanup as () => void)();
        slot.cleanup = effect();
      });
    },
    useRef(initial: unknown) {
      return cell(current(), () => ({ current: initial }));
    },
    useMemo(factory: () => unknown, deps?: readonly unknown[]) {
      let fresh = false;
      const slot = cell(current(), () => {
        fresh = true;
        return { deps, value: factory() };
      });
      if (!fresh && changed(slot.deps, deps)) {
        slot.deps = deps;
        slot.value = factory();
      }
      return slot.value;
    },
    useId() {
      return cell(current(), () => ({ id: `:h${++st.ids}:` })).id;
    },
    useSyncExternalStore(subscribe: (listener: () => void) => () => void, getSnapshot: () => unknown) {
      const frame = current();
      cell(frame, () => {
        frame.unsubs.push(
          subscribe(() => {
            if (!frame.dead) frame.dirty = true;
          }),
        );
        return {};
      });
      return getSnapshot();
    },
  };
});

vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  const table = real as unknown as Record<string, (...args: unknown[]) => unknown>;
  const own = hk as unknown as Record<string, (...args: unknown[]) => unknown>;
  const route =
    (name: string) =>
    (...args: unknown[]) =>
      hk.st.active ? own[name](...args) : table[name](...args);
  return {
    ...real,
    useState: route("useState"),
    useReducer: (reducer: () => number, initial: number, ...args: unknown[]) => {
      if (!hk.st.active) return table.useReducer(reducer, initial, ...args);
      const [state, set] = hk.useState(initial);
      return [state, () => { if (typeof set === "function") set(reducer); }];
    },
    useEffect: route("useEffect"),
    useLayoutEffect: (...args: unknown[]) => hk.st.active ? own.useEffect(...args) : table.useLayoutEffect(...args),
    useRef: route("useRef"),
    useMemo: route("useMemo"),
    useId: route("useId"),
    // SSR needs a server snapshot; the client snapshot is the same value here.
    useSyncExternalStore: (...args: unknown[]) =>
      hk.st.active
        ? own.useSyncExternalStore(...args)
        : table.useSyncExternalStore(args[0], args[1], args[2] ?? args[1]),
  };
});

vi.mock("react-dom", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, createPortal: (node: unknown) => node };
});

// No raw fetch: every server call the components make is a vi.fn.
vi.mock("./cloudClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./cloudClient")>();
  const names = [
    "fetchHealth",
    "fetchWorkspace",
    "fetchAiBudget",
    "getAiModels",
    "listSuggestions",
    "batchGenerateSuggestions",
    "generateSuggestion",
    "actOnSuggestion",
    "listAuditLogs",
    "fetchShopifyState",
    "fetchSchedulerConfigApi",
    "fetchAuthMe",
    "fetchSiteDetail",
    "delistSiteOnServer",
    "relistSiteOnServer",
    "listSiteMembersOnServer",
    "putSiteMemberRoleOnServer",
    "deleteSiteMemberRoleOnServer",
    "createSiteReleaseOnServer",
    "restoreSiteReleaseOnServer", "fetchSiteManifestOnServer",
  ];
  return { ...actual, ...Object.fromEntries(names.map(name => [name, vi.fn()])) };
});
const ALL_16 = [
  "workspace:read",
  "workspace:write",
  "catalog:write",
  "catalog:delete",
  "catalog:approve",
  "site:write",
  "site:list_manage",
  "site:create",
  "release:publish",
  "release:rollback",
  "ai:generate",
  "ai:accept",
  "automation:run",
  "channel:sync",
  "tenant:manage",
  "audit:read",
];

function session(role: Role, siteRoles?: CloudSession["siteRoles"]): CloudSession {
  const manager = role === "owner" || role === "admin";
  return {
    token: "t",
    user: { id: "u1", email: "u1@example.test", displayName: "U1" } as CloudSession["user"],
    tenant: { id: "tenant-1", name: "T" } as CloudSession["tenant"],
    role,
    permissions: manager ? ALL_16 : ["workspace:read"],
    siteRoles,
  };
}
const NOW = "2026-12-12T00:00:00.000Z";
const m = (fn: unknown) => fn as Mock;
type El = ReactElement<Record<string, unknown>>;
type Handle<P> = {
  readonly tree: ReactNode;
  readonly props: P;
  html: () => string;
  flush: () => void;
  settle: () => Promise<void>;
  /** Re-renders with the (mutated) props object, as a parent re-render would. */
  rerender: () => void;
  unmount: () => void;
};

const mounts: Array<{ unmount: () => void }> = [];

const decode = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
const plain = (html: string) => decode(html.replace(/<[^>]+>/g, ""));
const markup = (node: ReactNode) =>
  renderToStaticMarkup(createElement(Fragment, null, node)).replace(/<!-- -->/g, "");
/** Mounts a component in the hook harness; `tree` is its latest returned element tree. */
function mount<P>(component: (props: P) => ReactNode, props: P): Handle<P> {
  const frame = hk.newFrame();
  let tree: ReactNode = null;
  const render = () => {
    frame.cursor = 0;
    frame.dirty = false;
    hk.st.active = frame;
    try {
      tree = component(props);
    } finally {
      hk.st.active = null;
    }
    for (const run of frame.queue.splice(0)) run();
  };
  const flush = () => {
    for (let i = 0; frame.dirty; i++) {
      if (i > 50) throw new Error("render loop");
      render();
    }
  };
  render();
  flush();
  const handle: Handle<P> = {
    get tree() {
      return tree;
    },
    props,
    html: () => markup(tree),
    flush,
    async settle() {
      for (let i = 0; i < 12; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        flush();
      }
    },
    rerender() {
      render();
      flush();
    },
    unmount() {
      if (frame.dead) return;
      frame.dead = true;
      for (const effect of frame.effects) {
        if (typeof effect.cleanup === "function") (effect.cleanup as () => void)();
      }
      for (const unsubscribe of frame.unsubs) unsubscribe();
    },
  };
  mounts.push(handle);
  return handle;
}

function walk(node: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
  } else if (isValidElement(node)) {
    const el = node as El;
    out.push(el);
    for (const [key, value] of Object.entries(el.props)) {
      if (key === "children" || isValidElement(value) || Array.isArray(value)) walk(value, out);
    }
  }
  return out;
}
const nodes = (root: unknown) =>
  walk(root !== null && typeof root === "object" && "tree" in root ? (root as { tree: unknown }).tree : root);
const textOf = (node: unknown) => plain(markup(node as ReactNode)).trim();
function find(root: unknown, pred: (el: El) => boolean, what: string): El {
  const el = nodes(root).find(pred);
  if (!el) throw new Error(`element not found: ${what}`);
  return el;
}
const byLabel = (root: unknown, label: string) =>
  find(root, (el) => el.props["aria-label"] === label, `[aria-label="${label}"]`);
/** BusyLabel renders the idle and the busy text, so a busy-capable button matches by prefix. */
const buttonIn = (root: unknown, text: string) =>
  find(
    root,
    (el) => {
      if (el.type !== "button") return false;
      const t = textOf(el.props.children);
      return t === text || t.startsWith(text);
    },
    `button "${text}"`,
  );
const fire = (el: El, name: string, event: unknown) => (el.props[name] as (e: unknown) => unknown)(event);
const change = (el: El, value: string) => fire(el, "onChange", { target: { value } });
const click = (el: El) => fire(el, "onClick", { preventDefault: () => undefined });
type CommandResult = { ok: boolean; state?: StudioState; code?: string };
const okState = (result: CommandResult): StudioState => {
  if (!result.ok || !result.state) throw new Error(String(result.code));
  return result.state;
};
function fixture(): StudioState {
  const seed = createSeed();
  const products = seed.products.map((p, i) => (i < 3 ? { ...p, status: "ready" as const } : p));
  const first = products[0].id;
  let state: StudioState = { ...seed, products, site: { ...seed.site, productIds: [first], generated: true } };
  const sites = [
    ["site-a", "a-store", "A 店"],
    ["site-b", "b-store", "B 店"],
    ["site-hidden-9", "hidden-store", "隐藏九号店"],
    ["site-arch", "arch-store", "归档店"],
  ] as const;
  for (const [id, slug, name] of sites) {
    const draft = { ...structuredClone(state.site), productIds: [first], generated: true };
    state = okState(createLocalSite(state, { id, slug, name, draft }, NOW));
  }
  state = okState(archiveLocalSite(state, "site-arch", NOW));
  const release: Release = {
    id: "rel-1",
    version: 1,
    createdAt: NOW,
    site: structuredClone(state.site),
    products: state.products.filter((p) => p.status === "ready"),
  };
  return { ...state, releases: [release] };
}
const cloud = (role: Role, siteRoles?: CloudSession["siteRoles"]): CloudSession => ({
  ...session(role, siteRoles),
  revision: 1,
});
const CLIENT_FNS = [
  fetchHealth,
  fetchWorkspace,
  fetchAiBudget,
  getAiModels,
  listSuggestions,
  generateSuggestion,
  actOnSuggestion,
  listAuditLogs,
  fetchShopifyState,
  fetchSchedulerConfigApi,
  fetchAuthMe,
  fetchSiteDetail,
  delistSiteOnServer,
  relistSiteOnServer,
  listSiteMembersOnServer,
  putSiteMemberRoleOnServer,
  deleteSiteMemberRoleOnServer,
  createSiteReleaseOnServer,
  restoreSiteReleaseOnServer,
];

beforeEach(() => {
  for (const fn of CLIENT_FNS) m(fn).mockReset();
  resetSessionModelController();
  m(fetchHealth).mockRejectedValue(new Error("offline"));
  m(batchGenerateSuggestions).mockReset();
  m(fetchWorkspace).mockImplementation(async (s: CloudSession) => ({
    state: createSeed(),
    tenant: { id: "tenant-1", name: "T", slug: "t" },
    role: s.role,
    permissions: s.permissions,
    revision: 1,
  }));
  m(fetchAiBudget).mockResolvedValue(null);
  m(listSuggestions).mockResolvedValue({ suggestions: [] });
  m(listAuditLogs).mockResolvedValue({ logs: [] });
  m(fetchShopifyState).mockResolvedValue({ connection: null, mappings: [], webhookJobs: [] });
  m(fetchSchedulerConfigApi).mockResolvedValue({
    config: { enabled: false, intervalMinutes: 60, lowStockThreshold: 10, timezone: "Asia/Shanghai", notifyWebhookUrl: "" },
  });
  m(fetchAuthMe).mockRejectedValue(new Error("auth/me unavailable"));

});
afterEach(() => {
  for (const handle of mounts.splice(0)) handle.unmount();
  vi.unstubAllGlobals();
});
type WorkbenchProps = Parameters<typeof CloudWorkbench>[0];
async function mountWorkbench(s: CloudSession, overrides: Partial<WorkbenchProps> = {}) {
  const props: WorkbenchProps = {
    localState: fixture(),
    onLocalDraft: vi.fn(),
    session: s,
    onSessionChange: vi.fn(),
    serverSnapshot: "",
    onServerSnapshot: vi.fn(),
    onApplyServerState: vi.fn(),
    onToast: vi.fn(),
    onRefreshCloudAccess: vi.fn(async () => undefined),
    onSiteRevoked: vi.fn(),
    ...overrides,
  };
  const h = mount(CloudWorkbench, props);
  await h.settle();
  return h;
}
function aimAt(h: Handle<WorkbenchProps>, siteId: string) {
  change(byLabel(h, "建议目标类型"), "site");
  h.flush();
  change(byLabel(h, "目标站点"), siteId);
  h.flush();
}
type BuilderProps = Parameters<typeof Builder>[0];
const builderProps = (
  state: StudioState,
  siteId: string,
  cloudSession: CloudSession | null,
  overrides: Partial<BuilderProps> = {},
): BuilderProps => ({
  state,
  siteId,
  cloudSession,
  onSave: () => true,
  onRelease: vi.fn(),
  onRestoreRelease: vi.fn(),
  onRevertBackup: vi.fn(),
  onRefreshCloudAccess: vi.fn(async () => undefined),
  onCloudSiteRevoked: vi.fn(),
  ...overrides,
});

type WorkspaceProps = Parameters<typeof SiteWorkspace>[0];
const workspaceProps = (
  state: StudioState,
  activeSiteId: string,
  cloudSession: CloudSession | null,
  overrides: Partial<WorkspaceProps> = {},
): WorkspaceProps => ({
  state,
  activeSiteId,
  cloudSession,
  focus: null,
  onCommit: vi.fn(() => true),
  onToast: vi.fn(),
  onAddProducts: vi.fn(),
  onActiveSiteChange: vi.fn(),
  pendingOrder: null,
  onPendingOrderChange: vi.fn(),
  builderPending: null,
  onDiscardBuilder: vi.fn(),
  buildDefaultSite: (s: StudioState) => s,
  onReplaceBuilderPending: vi.fn(),
  onRefreshCloudAccess: vi.fn(async () => undefined),
  onCloudSiteRevoked: vi.fn(),
  ...overrides,
});
const COPY: Record<number, string> = {
  "12": "Generating locally with <cliName> (<completedCount> of <totalCount> completed). Each item runs as an independent local request.",
  "15": "Batch finished: <completedCount> of <totalCount> local preview items are ready for review. Your one-shot model and reasoning-effort selection has been cleared.",
  "16": "Batch halted because item \"<itemLabel>\" failed. Remaining <remainingCount> unstarted items were not started, <completedCount> completed local preview items were preserved, no automatic retries will run, and your one-shot model and reasoning-effort selection was cleared.",
  "17": "Batch halted after cancellation. Remaining <remainingCount> unstarted items were not started, <completedCount> completed local preview items were preserved, no automatic retries will run, and your one-shot model and reasoning-effort selection was cleared.",
  "18": "Batch halted after the local worker connection dropped or returned an unparseable reply. Remaining <remainingCount> unstarted items were not started, <completedCount> completed local preview items were preserved, no automatic retries will run, and your one-shot model and reasoning-effort selection was cleared.",
  "19": "Local draft preview",
  "20": "Local preview (unsaved)",
  "21": "Rationale (read-only)",
  "22": "Editable preview text",
  "23": "Apply to local draft",
  "24": "Discard preview",
  "25": "This preview stays in your browser until you apply it to your local draft. Changes are persisted only when you use the normal workspace save action; no separate suggestion record is created on the server.",
  "26": "Applied to your local draft. Use the normal workspace save action to persist this change.",
  "30": "The selected reasoning effort is not allowed for <cliName> with this model selection. Choose an enabled option or leave reasoning effort unset to use the CLI default.",
  "51": "Generation was cancelled and termination was requested for the local <cliName> process. Because the request was already dispatched, delivery, execution, and usage outcome may be uncertain. No automatic retry will run; submit again manually if needed.",
  "53": "Local generation with <cliName> timed out and the local process was stopped. Because the request was already dispatched, delivery, execution, and usage outcome may be uncertain. No automatic retry will run; submit again manually if needed.",
  "54": "The local CLI worker connection was lost or returned an unparseable reply after dispatch. Delivery, execution, process state, and usage outcome for <cliName> are uncertain. No automatic retry or cloud fallback will run; check local worker status before trying again manually.",
  "56": "The selected CLI is not supported by the local worker bridge. Choose one of the covered CLIs and try again.",
  "61": "Generation failed because <cliName> returned output that could not be parsed as valid JSON. Raw CLI output is not displayed; no draft was changed.",
  "62": "Generation failed because <cliName> returned output that did not match the required copy schema. Raw CLI output is not displayed; no draft was changed.",
  "63": "Generation failed because <cliName> returned copy exceeding the <maxChars>-character limit. Raw CLI output is not displayed; no draft was changed.",
  "64": "Generation failed because the output from <cliName> exceeded the local worker output size limit and the process was stopped. Raw CLI output is not displayed.",
  "65": "Generation failed because the local <cliName> process exited with an error. Raw CLI output is not displayed; try again manually.",
  "66": "<cliName> is not authenticated on this workstation. Sign in to <cliName> locally, then submit again manually.",
  "67": "<cliName> is not installed or is unavailable on this workstation. Install the CLI locally or ensure the local worker is running; BusinessHub Studio does not fall back to a cloud server.",
  "462": "Model \"<modelId>\" is not on the reviewed static model list for <cliName>. Choose an allowed model from the list, or leave the model unset to use <cliName>'s default model."
};

describe("S11-F5 controller-owned local generation", () => {
  type Props = Parameters<typeof CliForm>[0];
  const formProps = (root: unknown) =>
    find(root, el => el.type === CliForm, "CLI form").props as Props;
  const results = (root: unknown) => nodes(root).filter(el => el.type === CliPreview);
  const banners = (root: unknown) => nodes(root).filter(el => el.type === "p").map(el => textOf(el.props.children));
  const success = (requestId: string): Generated => ({
    ok: true, op: "invoke", cli: "codex", requestId, modelResolution: "cli_default", requestedModel: null,
    suggestion: { content: "initial", rationale: "reason" }, outputSource: "native_structured",
  });

  it("routes covered single, inline and locked batch without generic dispatch", async () => {
    const controller = new GenerationModelController({ cli: true });
    const send = vi.fn(async () => 0);
    const selection = createCliSelection(fixtureCatalog[0]);
    const run = vi.fn(async (choice: ReturnType<CliSelection["getSnapshot"]>) => {
      expect(choice).toMatchObject({ model: "codex-mini", reasoningEffort: "low" });
      expect(selection.getSnapshot().model).toBeUndefined();
      return 1;
    });
    const covered = () => {
      selection.selectModel("codex-mini");
      selection.selectEffort("low");
      return { selection, run, snapshot: controller.getSnapshot() };
    };
    expect((await controller.submit(send, "single", covered())).status).toBe("ok");
    const batch = controller.submit(send, "batch", covered());
    expect(controller.getSnapshot().cliBatchLocked).toBe(true);
    const blocked = controller.submit(send, "single", covered());
    const inline = controller.submit(send, "inline", covered());
    expect((await blocked).status).toBe("blocked");
    expect((await inline).status).toBe("ok");
    expect((await batch).status).toBe("ok");
    expect(controller.getSnapshot().cliBatchLocked).toBeFalsy();
    expect(run).toHaveBeenCalledTimes(3);
    expect(send).not.toHaveBeenCalled();
    await controller.submit(send);
    expect(send).toHaveBeenCalledWith({}, null);
  });

  it("refuses a covered submission when identity changes during the probe", async () => {
    const controller = new GenerationModelController();
    controller.setIdentity({ userId: "u1", tenantId: "t" }, async () => ({ mode: "cli" } as never));
    const send = vi.fn(async () => 0);
    const run = vi.fn(async () => 1);
    const pending = controller.submit(send, "inline", {
      snapshot: controller.getSnapshot(), selection: createCliSelection("codex"), run,
    });
    controller.setIdentity(null, null);
    expect((await pending).status).toBe("blocked");
    expect(run).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it.each(["Builder", "SiteWorkspace"])("%s mounts owned site controls and edits only the pending draft", async surface => {
    m(getAiModels).mockResolvedValue({ mode: "cli" });
    const state = fixture();
    const session = cloud("owner");
    const saved = vi.fn(() => true);
    const pending = vi.fn();
    const parent = surface === "Builder"
      ? mount(Builder, builderProps(state, "site-b", session, { onSave: saved, onPendingChange: pending }))
      : mount(SiteWorkspace, workspaceProps(state, "site-b", session, { onCommit: saved, onReplaceBuilderPending: pending }));
    const inline = mount(SiteCliFields, find(parent, el => el.type === SiteCliFields, "site fields").props as Parameters<typeof SiteCliFields>[0]);
    await inline.settle();
    const props = formProps(inline);
    expect(props.items.map(i => i.target.field)).toEqual(["kicker", "headline", "description", "cta"]);
    expect(props.ownsSite?.("site-a")).toBe(false);
    expect(props.ownsSite?.("site-b")).toBe(true);
    const form = mount(CliForm, { ...props });
    const bridge = find(form, el => el.type === CliQuotaDashboard, "dashboard").props.bridge as ReturnType<typeof createBridge>;
    const invoke = vi.spyOn(bridge, "invoke").mockImplementation(async r => success(r.requestId));
    const preview = () => mount(CliPreview, results(form)[0].props as Parameters<typeof CliPreview>[0]);
    pending.mockClear();
    click(buttonIn(form, "生成建议 · headline"));
    await form.settle();
    expect(invoke.mock.calls[0][1]).toBe("site-b");
    expect(textOf(preview().tree)).toContain("Model identity missing");
    click(buttonIn(preview(), COPY[24]));
    form.flush();
    expect(results(form)).toHaveLength(0);
    expect(pending).not.toHaveBeenCalled();
    click(buttonIn(form, "生成建议 · headline"));
    await form.settle();
    const card = preview();
    expect(card.html()).toMatch(/<strong role="status" class="status-chip status-neutral"><svg[^>]*aria-hidden="true"/);
    expect(card.html()).toContain("</svg>" + COPY[20]);
    change(find(card, el => el.type === "textarea", "text"), "updated");
    card.flush();
    click(buttonIn(card, COPY[23]));
    parent.flush();
    expect(pending).toHaveBeenCalledWith(expect.objectContaining({ headline: "updated" }));
    expect(state.sites?.find(s => s.id === "site-b")?.draft.headline).not.toBe("updated");
    expect(saved).not.toHaveBeenCalled();
    expect(generateSuggestion).not.toHaveBeenCalled();
    expect(batchGenerateSuggestions).not.toHaveBeenCalled();
    click(buttonIn(form, "生成建议 · cta"));
    const disconnect = vi.spyOn(bridge, "disconnect");
    form.props.siteId = "site-a";
    form.rerender();
    await form.settle();
    expect(invoke.mock.calls[2][2]?.aborted).toBe(true);
    expect(disconnect).toHaveBeenCalledOnce();
    expect(results(form)).toHaveLength(0);
  });

  it("allows omitted targets only on the active owned default and rejects blanks, archives and missing sites", () => {
    const state = fixture();
    const session = cloud("owner");
    expect(siteCliTarget(state, session, "site-default")?.draft).toBe(state.site);
    expect(siteCliTarget(state, session, "site-a")).toBeNull();
    expect(siteCliTarget(state, cloud("viewer"), "site-default")).toBeNull();
    for (const id of ["", "   ", "site-arch", "missing"]) {
      expect(siteCliTarget(state, session, id, id)).toBeNull();
      expect(siteCliTarget(state, session, "site-default", id)).toBeNull();
    }
  });

  async function setup() {
    m(getAiModels).mockResolvedValue({ mode: "cli" });
    let state = fixture();
    state.products = state.products.slice(0, 2).map(p => ({ ...p, description: "", seoTitle: "" }));
    const h = await mountWorkbench(cloud("owner"), {
      localState: state,
      onLocalDraft(update) { state = update(state); return true; },
    });
    const props = formProps(h);
    expect(props.snapshot).toBe(props.controller.getSnapshot());
    expect(props.snapshot.mode).toBe("cli");
    const form = mount(CliForm, { ...props });
    const bridge = find(form, el => el.type === CliQuotaDashboard, "dashboard").props.bridge as ReturnType<typeof createBridge>;
    const selection = find(form, el => el.type === GenerationModelField, "model").props.cliSelection as CliSelection;
    const invoke = vi.spyOn(bridge, "invoke").mockImplementation(async r => success(r.requestId));
    return { h, form, bridge, invoke, selection, state: () => state };
  }

  it.each(["a1", "legacy", "probing", "failed", "forbidden"] as const)("hides CLI in %s and tears down on exit", async mode => {
    const { form, bridge, invoke, h } = await setup();
    expect(nodes(h).some(el => el.type === "label" && el.props.children?.toString().includes("Local CLI"))).toBe(false);
    const disconnect = vi.spyOn(bridge, "disconnect");
    click(buttonIn(form, "\u751f\u6210\u6587\u6848\u5efa\u8bae"));
    form.props.snapshot = { ...form.props.snapshot, mode };
    form.rerender();
    expect(form.tree).toBeNull();
    expect(invoke.mock.calls[0][2]?.aborted).toBe(true);
    expect(disconnect).toHaveBeenCalledOnce();
    await form.settle();
    expect(results(form)).toHaveLength(0);
  });

  it.each(["token change", "unmount"])("aborts the active generation on %s", async reason => {
    const { form, invoke } = await setup();
    click(buttonIn(form, "\u751f\u6210\u6587\u6848\u5efa\u8bae"));
    const signal = invoke.mock.calls[0][2];
    expect(signal?.aborted).toBe(false);
    if (reason === "unmount") form.unmount();
    else {
      form.props.session = { ...form.props.session, token: "replacement" };
      form.rerender();
    }
    expect(signal?.aborted).toBe(true);
  });

  it("leaves CLI on a cloud reread without leaking CLI selector state", async () => {
    const { h } = await setup();
    const { controller } = formProps(h);
    m(getAiModels).mockResolvedValue({ provider: "openai", region: "global", eligibleModels: [],
      effectiveDefault: null, rememberedModel: null, rememberedUnavailable: false, defaultUnavailable: false });
    controller.reload();
    expect(controller.getSnapshot().mode).toBe("probing");
    await h.settle();
    expect(controller.getSnapshot().mode).toBe("a1");
    expect(nodes(h).some(el => el.type === CliForm)).toBe(false);
  });

  it("applies edited product and site text locally and discards without mutation", async () => {
    const { h, form, state } = await setup();
    const initial = state();
    click(buttonIn(form, "\u751f\u6210\u6587\u6848\u5efa\u8bae"));
    await form.settle();
    const card = () => mount(CliPreview, results(form)[0].props as Parameters<typeof CliPreview>[0]);
    const first = card();
    expect(textOf(find(form, el => el.type === "h3", "heading").props.children)).toBe(COPY[19]);
    for (const i of [20, 21, 22, 23, 24, 25]) expect(textOf(first.tree)).toContain(COPY[i]);
    click(buttonIn(first, COPY[24]));
    form.flush();
    expect(results(form)).toHaveLength(0);
    expect(state()).toBe(initial);
    click(buttonIn(form, "\u751f\u6210\u6587\u6848\u5efa\u8bae"));
    await form.settle();
    const second = card();
    change(find(second, el => el.type === "textarea", "text"), "edited");
    second.flush();
    click(buttonIn(second, COPY[23]));
    form.flush();
    expect(textOf(card().tree)).toContain(COPY[26]);
    expect(state().products[0].description).toBe("edited");
    for (const id of ["site-default", "site-b"]) {
      aimAt(h, id);
      const props = formProps(h);
      const target = props.items[0].target;
      if (target.kind !== "site") throw Error("expected site");
      expect(props.apply(target, id)).toBe(true);
      expect(state().site[target.field]).toBe("site-default");
      if (id === "site-b") expect(state().sites?.find(s => s.id === id)?.draft[target.field]).toBe(id);
    }
    expect(generateSuggestion).not.toHaveBeenCalled();
    expect(batchGenerateSuggestions).not.toHaveBeenCalled();
    expect(h.props.onApplyServerState).not.toHaveBeenCalled();
  });

  it("Catalog writes only the matching form fields and keeps archived controls visible", async () => {
    vi.stubGlobal("document", { activeElement: null });
    class Field { value = ""; }
    for (const name of ["HTMLElement", "HTMLInputElement", "HTMLTextAreaElement"]) vi.stubGlobal(name, Field);
    m(getAiModels).mockResolvedValue({ mode: "cli" });
    const state = fixture();
    const h = mount(Catalog, { state, cloudSession: cloud("owner"), onAdd: vi.fn(), onEdit: vi.fn(),
      onApprove: vi.fn(), onImportBatch: vi.fn(), onApply: vi.fn() });
    await h.settle();
    click(byLabel(h, "\u7f16\u8f91 " + state.products[0].name));
    await h.settle();
    const form = find(h, el => el.type === "form" && "ref" in el && !!el.ref, "product form");
    const fields = { description: new Field(), seoTitle: new Field() };
    if (!("ref" in form)) throw Error("missing form ref");
    (form.ref as { current: unknown }).current = { elements: { namedItem: (k: keyof typeof fields) => fields[k] } };
    const props = formProps(h);
    for (const { target } of props.items) expect(props.apply(target, target.field)).toBe(true);
    expect(fields).toMatchObject({ description: { value: "description" }, seoTitle: { value: "seoTitle" } });
    expect(props.apply({ kind: "product", productId: "other", field: "description" }, "bad")).toBe(false);
    expect(h.props.onEdit).not.toHaveBeenCalled();
    expect(generateSuggestion).not.toHaveBeenCalled();
    state.products[0].status = "archived";
    h.rerender();
    expect(nodes(h).some(el => el.type === CliForm)).toBe(false);
    expect(nodes(h).some(el => el.props.className === "inline-ai-actions")).toBe(true);
  });

  const cases: [number, number, BridgeError["error"] | null][] = [
    [15, 0, null], [16, 65, { code: "CLI_PROCESS_ERROR" }], [16, 53, { code: "CLI_TIMEOUT" }],
    [17, 51, { code: "CLI_CANCELLED" }], [18, 54, { code: "BRIDGE_UNAVAILABLE", delivery: "unknown" }],
  ];
  it.each(cases)("batch row %i with detail %i preserves completed previews", async (row, detail, error) => {
    const { form, invoke, selection, state } = await setup();
    const name = selection.getSnapshot().entry.displayName;
    selection.selectModel("reviewed");
    selection.selectEffort("low");
    invoke.mockResolvedValueOnce(success("one"));
    if (error) invoke.mockResolvedValueOnce({ ok: false, error });
    click(buttonIn(form, "\u4e00\u952e\u6279\u91cf"));
    form.flush();
    const fill = (i: number) => COPY[i].replace("<cliName>", name).replace("<totalCount>", "4")
      .replace("<completedCount>", i === 12 ? "0" : error ? "1" : "4")
      .replace("<remainingCount>", "2").replace("<itemLabel>", state().products[0].name);
    expect(banners(form)).toContain(fill(12));
    await form.settle();
    expect(banners(form)).toContain(fill(row));
    if (detail) expect(banners(form)).toContain(fill(detail));
    expect(invoke).toHaveBeenCalledTimes(error ? 2 : 4);
    expect(results(form)).toHaveLength(error ? 1 : 4);
    expect(selection.getSnapshot()).toMatchObject({ model: undefined, reasoningEffort: undefined });
    if (!error) {
      for (const [index, el] of results(form).entries()) {
        const p = el.props as Parameters<typeof CliPreview>[0];
        expect(p.apply(p.preview.item.target, String(index))).toBe(true);
      }
      expect(state().products).toMatchObject([{ description: "0", seoTitle: "1" }, { description: "2", seoTitle: "3" }]);
      expect(batchGenerateSuggestions).not.toHaveBeenCalled();
      expect(generateSuggestion).not.toHaveBeenCalled();
    }
  });

  it.each(["unlisted", "catalog drift"])("keeps the bounded model ID after %s rejection and reset", async reason => {
    const { form, invoke, selection } = await setup();
    const entry = { ...selection.getSnapshot().entry, nativeInvokeSupported: true, models: ["reviewed"] };
    const selectCli = selection.selectCli;
    vi.spyOn(selection, "selectCli").mockImplementationOnce(() => selectCli(entry));
    change(find(form, el => el.props["aria-label"] === "CLI", "CLI"), entry.cli);
    form.flush();
    const unlisted = reason === "unlisted";
    selection.selectModel(unlisted ? "  bad\n\u0000id\u007f" + "x".repeat(150) : "reviewed");
    invoke.mockResolvedValueOnce({ ok: false, error: { code: "LLM_MODEL_NOT_ALLOWED" } });
    click(buttonIn(form, "\u751f\u6210\u6587\u6848\u5efa\u8bae"));
    await form.settle();
    expect(invoke).toHaveBeenCalledTimes(unlisted ? 0 : 1);
    expect(selection.getSnapshot().model).toBeUndefined();
    expect(banners(form)).toContain(COPY[462].replaceAll("<cliName>", entry.displayName)
      .replace("<modelId>", unlisted ? "badid" + "x".repeat(123) : "reviewed"));
  });

  const failures: [number, BridgeError["error"]][] = [
    [56, { code: "CLI_UNSUPPORTED" }],
    [61, { code: "CLI_OUTPUT_SCHEMA_INVALID", failedCheck: "json_parse" }],
    [62, { code: "CLI_OUTPUT_SCHEMA_INVALID", failedCheck: "output_schema" }],
    [63, { code: "CLI_OUTPUT_SCHEMA_INVALID", failedCheck: "max_length" }],
    [64, { code: "CLI_OUTPUT_TOO_LARGE" }], [65, { code: "CLI_PROCESS_ERROR" }],
    [66, { code: "CLI_NOT_AUTHENTICATED" }], [67, { code: "CLI_NOT_INSTALLED" }],
    [30, { code: "CLI_REASONING_EFFORT_NOT_ALLOWED" }], [462, { code: "LLM_MODEL_NOT_ALLOWED" }],
  ];
  it.each(failures)("renders refusal row %i without raw diagnostics", (i, error) => {
    const failure = { ok: false, error, stderr: "private", stdout: "private" } as const;
    expect(failureMessage(failure, "Example", 75, "approved")).toBe(COPY[i].replaceAll("<cliName>", "Example")
      .replace("<maxChars>", "75").replace("<modelId>", "approved"));
  });
});
