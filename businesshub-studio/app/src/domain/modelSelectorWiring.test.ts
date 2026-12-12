import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { GenerationModelField } from "../GenerationModelField";
import { CloudApiError, type AiModelsResponse, type CloudSession } from "./cloudClient";
import { DEFAULT_VALUE, deriveSelectorView, initialSelectorState } from "./modelSelector";
import {
  canSubmitFor,
  classifyModelsReadError,
  classifySubmitError,
  resetSessionModelController,
  sessionModelController,
  D4,
  describeSubmitError,
  SUBMIT_ERROR_COPY,
  submitValue,
  fillModel,
  GenerationModelController,
  toServerState,
  UNKNOWN_MODEL_LABEL,
  type ModelsLoader,
} from "./modelSelectorWiring";
import { D4_SELECTOR_COPY, snapshotForSession } from "../useGenerationModelSelector";

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const apiError = (statusCode: number, code: string, message = code) =>
  new CloudApiError({ statusCode, code, message });

function read(over: Partial<AiModelsResponse> = {}): AiModelsResponse {
  return {
    provider: "openai",
    region: "us",
    eligibleModels: [
      { modelId: "m-a", displayName: "Model A" },
      { modelId: "m-b", displayName: "Model B" },
    ],
    effectiveDefault: { modelId: "m-a", displayName: "Model A", source: "tenant" },
    defaultUnavailable: false,
    rememberedModel: null,
    rememberedUnavailable: false,
    ...over,
  };
}

const pinnedB = () =>
  read({ rememberedModel: { modelId: "m-b", displayName: "Model B", selectable: true } });

async function ready(loader: ModelsLoader) {
  const c = new GenerationModelController();
  c.setIdentity({ userId: "u1", tenantId: "t1" }, loader);
  await flush();
  return c;
}

describe("Copy-1 rows (verbatim)", () => {
  const lengths: Record<keyof typeof D4, number> = {
    "D4-02A": 6, "D4-02B": 16, "D4-03": 51, "D4-04": 53, "D4-05": 32, "D4-06A": 49,
    "D4-06B": 32, "D4-07A": 37, "D4-08": 24, "D4-09A": 26, "D4-09B": 58, "D4-09C": 48,
    "D4-09D": 58, "D4-10": 43, "D4-11": 87, "D4-12": 66,
  };
  it("matches the Copy-1 UTF-16 lengths", () => {
    for (const [id, text] of Object.entries(D4)) expect([id, text.length]).toEqual([id, lengths[id as keyof typeof D4]]);
  });
  it("never mentions plan keys or billing type", () => {
    const all = Object.values(D4).join("\n");
    for (const banned of [/Token Plan/i, /Coding Plan/i, /plan key/i, /billing/i, /LLM_KEY_TYPE_NOT_ALLOWED/, /套餐/])
      expect(all).not.toMatch(banned);
  });
  it("fills {model} from metadata only, with the Copy-1 fallback", () => {
    expect(fillModel(D4["D4-06B"], "Model A")).toBe("模型 Model A 当前不可用；请从列表中改选可用模型后重试。");
    expect(fillModel(D4["D4-06B"], undefined)).toContain(UNKNOWN_MODEL_LABEL);
    expect(D4_SELECTOR_COPY.useDefault("Model A")).toBe("使用租户默认");
  });
});

describe("adapter and classifiers", () => {
  it("maps the B2 read to the F2-S1 server state", () => {
    const stale = toServerState(
      read({ rememberedModel: { modelId: "old", displayName: "Old", selectable: false }, rememberedUnavailable: true }),
    );
    expect(stale.rememberedModel).toBeNull();
    expect(stale.rememberedUnavailable).toEqual({ id: "old", lastLabel: "Old", rememberedUnavailable: true });
    expect(toServerState(pinnedB()).rememberedModel).toBe("m-b");
    expect(toServerState(read()).eligible[1]).toEqual({ id: "m-b", label: "Model B" });
  });
  it("classifies the models read (G-1 legacy, 403, other)", () => {
    expect(classifyModelsReadError(apiError(409, "LLM_ROUTE_UNSUPPORTED"))).toBe("legacy");
    expect(classifyModelsReadError(apiError(403, "PERMISSION_DENIED"))).toBe("forbidden");
    expect(classifyModelsReadError(apiError(500, "INTERNAL"))).toBe("failed");
    expect(classifyModelsReadError(new TypeError("x"))).toBe("failed");
  });
  it("classifies submit failures per CF-6", () => {
    expect(classifySubmitError(apiError(409, "LLM_MODEL_NOT_ALLOWED"), "single")).toEqual({ outcome: "refused", reconcileNow: false });
    expect(classifySubmitError(apiError(429, "BUDGET_EXCEEDED"), "batch").outcome).toBe("refused");
    expect(classifySubmitError(apiError(429, "PROVIDER_RATE_LIMITED"), "single").outcome).toBe("refused");
    expect(classifySubmitError(apiError(429, "PROVIDER_RATE_LIMITED"), "batch")).toEqual({ outcome: "unknown", reconcileNow: true });
    expect(classifySubmitError(apiError(502, "PROVIDER_HTTP_ERROR", "HTTP 401"), "single")).toEqual({ outcome: "unknown", reconcileNow: true });
    expect(classifySubmitError(apiError(0, "NETWORK_UNREACHABLE"), "single")).toEqual({ outcome: "unknown", reconcileNow: false });
    expect(classifySubmitError(apiError(504, "HTTP_504"), "inline")).toEqual({ outcome: "unknown", reconcileNow: false });
  });
  it("maps errors to Copy-1 rows with server labels", () => {
    const facts = { modelLabel: "Model B", provider: "openai" };
    expect(describeSubmitError(apiError(403, "PERMISSION_DENIED"), facts)).toBe(D4["D4-07A"]);
    expect(describeSubmitError(apiError(409, "LLM_MODEL_NOT_ALLOWED"), facts)).toBe(fillModel(D4["D4-06A"], "Model B"));
    expect(describeSubmitError(apiError(502, "PROVIDER_HTTP_ERROR", "Provider returned HTTP 403"), facts)).toBe(
      fillModel(D4["D4-11"], "Model B", "OpenAI"),
    );
    expect(describeSubmitError(apiError(429, "BUDGET_EXCEEDED"), facts)).toBe(SUBMIT_ERROR_COPY.BUDGET_EXCEEDED);
    expect(describeSubmitError(apiError(409, "LLM_MODEL_UNAVAILABLE"), { modelLabel: undefined, provider: "x" })).toContain(UNKNOWN_MODEL_LABEL);
    // Copy-1A: one actionable message per implemented route/credential code (D4-A-18..20).
    expect(describeSubmitError(apiError(409, "LLM_ROUTE_UNSUPPORTED"), facts)).toBe(
      "当前租户配置的服务商与区域路由不受支持（仅保存 API 凭据无法启用该路由）；请由管理员改用受支持的服务商与区域后重试。",
    );
    expect(describeSubmitError(apiError(409, "LLM_ROUTE_CHANGED"), facts)).toBe(
      "当前租户的服务商或区域路由已变更；请重新加载最新模型列表并确认选择后重试。",
    );
    expect(describeSubmitError(apiError(503, "LLM_CREDENTIAL_UNAVAILABLE"), facts)).toBe(
      "当前租户已配置的 API 凭据不可用；请由管理员检查并重新保存当前服务商与区域的 API 凭据后重试。",
    );
    expect(describeSubmitError(apiError(409, "LLM_MODEL_UNAVAILABLE"), facts)).toBe(fillModel(D4["D4-06B"], "Model B"));
  });
});

describe("GenerationModelController", () => {
  it("first use preselects the tenant default and omits model (one GET)", async () => {
    const loader = vi.fn(async () => read());
    const c = await ready(loader);
    expect(c.getSnapshot()).toMatchObject({ mode: "a1", provider: "openai" });
    expect(c.getSnapshot().view.selectedValue).toBe(DEFAULT_VALUE);
    expect(loader).toHaveBeenCalledTimes(1);
    const send = vi.fn(async () => "ok");
    expect(await c.submit(send)).toEqual({ status: "ok", value: "ok" });
    expect(send).toHaveBeenCalledWith({}, "openai");
  });

  it("remembered pin is preselected, sent explicitly, and survives change + reopen", async () => {
    const loader = vi.fn(async () => pinnedB());
    const c = await ready(loader);
    expect(c.getSnapshot().view.selectedValue).toBe("m-b");
    c.select("m-a");
    c.reopen();
    // The reopen reread is in flight: the stale pick is gone and nothing is submittable.
    expect(c.getSnapshot().view).toMatchObject({ selectedValue: "m-b", canSubmit: false, blockedBy: "loading" });
    await flush();
    expect(c.getSnapshot().view.selectedValue).toBe("m-b");
    c.select(DEFAULT_VALUE);
    c.reopen();
    await flush();
    expect(c.getSnapshot().view.selectedValue).toBe("m-b");
    expect(loader).toHaveBeenCalledTimes(3);
    const send = vi.fn(async () => 1);
    await c.submit(send);
    expect(send).toHaveBeenCalledWith({ model: "m-b" }, "openai");
  });

  it("rememberedUnavailable blocks submit with zero requests until re-picked", async () => {
    const c = await ready(async () =>
      read({ rememberedModel: { modelId: "old", displayName: "Old", selectable: false }, rememberedUnavailable: true }),
    );
    const view = c.getSnapshot().view;
    expect(view.blockedBy).toBe("remembered-unavailable");
    expect(view.unavailable).toEqual({ id: "old", lastLabel: "Old" });
    expect(view.options.map((o) => o.value)).not.toContain("old");
    const send = vi.fn(async () => 1);
    expect(await c.submit(send)).toEqual({ status: "blocked" });
    expect(send).not.toHaveBeenCalled();
    c.select("m-a");
    expect(c.getSnapshot().view.canSubmit).toBe(true);
  });

  it("locks only the batch selector while the batch runs (D4-09C)", async () => {
    const c = await ready(async () => read());
    let seen: unknown = null;
    await c.submit(async () => {
      seen = c.getSnapshot().view.lockedModel;
      return 1;
    }, "batch");
    expect(seen).toEqual({ id: "m-a", label: "Model A" });
    expect(c.getSnapshot().view.lockedModel).toBeNull();
    expect(D4_SELECTOR_COPY.locked("Model A")).toContain("Model A");
  });

  it.each([
    [apiError(409, "LLM_MODEL_NOT_ALLOWED"), "batch"],
    [apiError(409, "LLM_MODEL_UNAVAILABLE"), "single"],
    [apiError(403, "PERMISSION_DENIED"), "single"],
    [apiError(429, "BUDGET_EXCEEDED"), "single"],
    [apiError(429, "BUDGET_EXCEEDED"), "batch"],
  ] as const)("refusal %s on %s keeps the committed pin and rereads nothing", async (error, kind) => {
    const loader = vi.fn(async () => pinnedB());
    const c = await ready(loader);
    c.select("m-a");
    const result = await c.submit(async () => {
      throw error;
    }, kind);
    expect(result.status).toBe("error");
    await flush();
    expect(loader).toHaveBeenCalledTimes(1);
    c.reopen();
    await flush();
    expect(loader).toHaveBeenCalledTimes(2);
    expect(c.getSnapshot().view).toMatchObject({ selectedValue: "m-b", lockedModel: null, canSubmit: true });
  });

  it("upstream 401/403 shows D4-11 and reconciles at once", async () => {
    const loader = vi.fn(async () => pinnedB());
    const c = await ready(loader);
    const result = await c.submit(async () => {
      throw apiError(502, "PROVIDER_HTTP_ERROR", "Provider returned HTTP 401");
    });
    expect(result).toMatchObject({ status: "error", message: fillModel(D4["D4-11"], "Model B", "OpenAI") });
    await flush();
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("a network drop leaves the outcome unknown with no immediate reread", async () => {
    const loader = vi.fn(async () => pinnedB());
    const c = await ready(loader);
    await c.submit(async () => {
      throw apiError(0, "NETWORK_UNREACHABLE");
    });
    await flush();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(c.getSnapshot().view.canSubmit).toBe(false);
  });

  it("legacy tenant (409 LLM_ROUTE_UNSUPPORTED) hides the selector and keeps the caller's provider", async () => {
    const c = await ready(async () => {
      throw apiError(409, "LLM_ROUTE_UNSUPPORTED");
    });
    expect(c.getSnapshot()).toMatchObject({ mode: "legacy", provider: null });
    const send = vi.fn(async () => 1);
    await c.submit(send);
    expect(send).toHaveBeenCalledWith({}, null);
  });

  it("403 on the read blocks generation", async () => {
    const c = await ready(async () => {
      throw apiError(403, "PERMISSION_DENIED");
    });
    const send = vi.fn(async () => 1);
    expect(c.getSnapshot().mode).toBe("forbidden");
    expect(await c.submit(send)).toEqual({ status: "blocked" });
    expect(send).not.toHaveBeenCalled();
  });

  it("list-load error allows only an explicit default submit with the D4-12 notice", async () => {
    let fail = false;
    const c = await ready(async () => {
      if (fail) throw apiError(500, "INTERNAL");
      return pinnedB();
    });
    fail = true;
    c.reload();
    await flush();
    expect(c.getSnapshot().view.blockedBy).toBe("list-error");
    c.select(DEFAULT_VALUE);
    const view = c.getSnapshot().view;
    expect(view.canSubmit).toBe(true);
    expect(view.clearsRememberedNotice).toBe(true);
    const send = vi.fn(async () => 1);
    await c.submit(send);
    expect(send).toHaveBeenCalledWith({}, "openai");
  });

  it("first-load failure without a known context retries the probe on reload", async () => {
    let fail = true;
    const loader = vi.fn(async () => {
      if (fail) throw apiError(503, "UNAVAILABLE");
      return read();
    });
    const c = await ready(loader);
    expect(c.getSnapshot().mode).toBe("failed");
    fail = false;
    c.reload();
    await flush();
    expect(c.getSnapshot().mode).toBe("a1");
  });

  it("empty list disables generation (D4-09A); a sole model is named (D4-05)", async () => {
    const empty = await ready(async () => read({ eligibleModels: [], effectiveDefault: null, defaultUnavailable: true }));
    expect(empty.getSnapshot().view.blockedBy).toBe("empty");
    const sole = await ready(async () => read({ eligibleModels: [{ modelId: "m-a", displayName: "Model A" }] }));
    expect(sole.getSnapshot().view.soleModel).toEqual({ id: "m-a", label: "Model A" });
  });

  it("a reread naming another provider/region switches context", async () => {
    let provider = "openai";
    const c = await ready(async () => read({ provider }));
    provider = "anthropic";
    await c.submit(async () => 1);
    await flush();
    expect(c.getSnapshot().provider).toBe("anthropic");
  });

  it("a stale bootstrap reply after a tenant switch is discarded", async () => {
    let release: (value: AiModelsResponse) => void = () => undefined;
    const c = new GenerationModelController();
    c.setIdentity({ userId: "u1", tenantId: "t1" }, () => new Promise((resolve) => (release = resolve)));
    c.setIdentity({ userId: "u1", tenantId: "t2" }, async () => read({ provider: "gemini" }));
    await flush();
    release(read({ provider: "openai" }));
    await flush();
    expect(c.getSnapshot().provider).toBe("gemini");
  });

  it("CLI mode renders no selector and never sends a model (D4-10)", async () => {
    const loader = vi.fn(async () => read());
    const c = new GenerationModelController({ cli: true });
    c.setIdentity({ userId: "u1", tenantId: "t1" }, loader);
    expect(c.getSnapshot()).toMatchObject({ mode: "cli", view: { rendered: false } });
    const send = vi.fn(async () => 1);
    await c.submit(send);
    expect(send).toHaveBeenCalledWith({}, null);
    expect(loader).not.toHaveBeenCalled();
  });
});

describe("S2-a review fixes", () => {
  const render = (c: GenerationModelController, kind: "single" | "batch" | "inline" = "single") =>
    renderToStaticMarkup(createElement(GenerationModelField, { id: "f", kind, snapshot: c.getSnapshot(), controller: c }));

  it("fillModel inserts labels literally in one pass", () => {
    expect(fillModel("{model}/{provider}", "a$&b$${provider}", "P")).toBe("a$&b$${provider}/P");
  });

  it("one cloud selector serves single and batch; only the cloud view shows the lock", async () => {
    const c = await ready(async () => read());
    let cloudLocked: unknown = null;
    let inlineLocked: unknown = "unset";
    await c.submit(async () => {
      cloudLocked = c.getSnapshot().view.lockedModel;
      inlineLocked = c.getSnapshot().inlineView.lockedModel;
      return 1;
    }, "batch");
    expect(cloudLocked).toEqual({ id: "m-a", label: "Model A" });
    expect(inlineLocked).toBeNull();
    expect(canSubmitFor(c.getSnapshot(), "single")).toBe(true);
  });

  it("the session store survives a remount: one probe, reopen rereads, picks dropped, unknown kept", async () => {
    resetSessionModelController();
    const loader = vi.fn(async () => pinnedB());
    const first = sessionModelController();
    first.setIdentity({ userId: "u1", tenantId: "t1" }, loader);
    await flush();
    first.select("m-a");
    const second = sessionModelController();
    second.setIdentity({ userId: "u1", tenantId: "t1" }, loader);
    expect(loader).toHaveBeenCalledTimes(1);
    second.reopen();
    expect(second).toBe(first);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(canSubmitFor(second.getSnapshot(), "single")).toBe(false);
    await flush();
    expect(second.getSnapshot().view.selectedValue).toBe("m-b");
    await second.submit(async () => {
      throw apiError(0, "NETWORK_UNREACHABLE");
    }, "inline");
    sessionModelController().reopen();
    await flush();
    expect(canSubmitFor(sessionModelController().getSnapshot(), "single")).toBe(false);
    sessionModelController().setIdentity(null, null);
    expect(sessionModelController().getSnapshot().mode).toBe("legacy");
    resetSessionModelController();
  });

  it("a first-load failure shows D4-08 with a retry, never the loading placeholder", async () => {
    const c = await ready(async () => {
      throw apiError(500, "INTERNAL");
    });
    const html = render(c);
    expect(html).toContain(D4["D4-08"]);
    expect(html).not.toContain("正在加载模型列表…");
    expect(html).toContain("重新加载模型列表");
    expect(canSubmitFor(c.getSnapshot(), "single")).toBe(false);
  });

  it("403 on the first read shows D4-07A without a selector", async () => {
    const c = await ready(async () => {
      throw apiError(403, "PERMISSION_DENIED");
    });
    const html = render(c);
    expect(html).toContain(D4["D4-07A"]);
    expect(html).not.toContain("listbox");
  });

  it("403 on a reread blocks instead of falling back to the cached default", async () => {
    let deny = false;
    const c = await ready(async () => {
      if (deny) throw apiError(403, "PERMISSION_DENIED");
      return read();
    });
    deny = true;
    c.reload();
    await flush();
    expect(c.getSnapshot().mode).toBe("forbidden");
    const send = vi.fn(async () => 1);
    expect(await c.submit(send)).toEqual({ status: "blocked" });
    expect(send).not.toHaveBeenCalled();
  });

  it("CLI mode shows D4-10 and no selector", () => {
    const html = render(new GenerationModelController({ cli: true }));
    expect(html).toContain(D4["D4-10"]);
    expect(html).not.toContain("listbox");
  });

  it("A1 mode shows the read-only provider and the Copy-1 selector rows", async () => {
    const html = render(await ready(async () => read()));
    for (const text of ["使用租户默认", fillModel(D4["D4-02B"], "Model A"), D4["D4-04"], "OpenAI", 'role="listbox"'])
      expect(html).toContain(text);
  });

  it("legacy mode renders nothing (the form keeps its provider dropdown)", async () => {
    const c = await ready(async () => {
      throw apiError(409, "LLM_ROUTE_UNSUPPORTED");
    });
    expect(render(c)).toBe("");
  });
});

describe("S2-b review fixes", () => {
  const session = (userId: string, tenantId: string) =>
    ({ token: "t", user: { id: userId }, tenant: { id: tenantId } }) as unknown as CloudSession;

  it("an inline pick works while a cloud batch holds the lock", async () => {
    const c = await ready(async () => read());
    let inlineSelected: unknown = null;
    let cloudLocked: unknown = null;
    await c.submit(async () => {
      c.select("m-b", "inline");
      c.select("m-a");
      inlineSelected = c.getSnapshot().inlineView.selectedValue;
      cloudLocked = c.getSnapshot().view.lockedModel;
      return 1;
    }, "batch");
    expect(inlineSelected).toBe("m-b");
    expect(cloudLocked).toEqual({ id: "m-a", label: "Model A" });
  });

  it("before the identity effect runs, the hook shows probing or legacy, never another tenant", async () => {
    const c = await ready(async () => read());
    expect(snapshotForSession(c, session("u1", "t1"), c.getSnapshot())).toBe(c.getSnapshot());
    const switched = snapshotForSession(c, session("u1", "t2"), c.getSnapshot());
    expect(switched).toMatchObject({ mode: "probing", provider: null });
    expect(canSubmitFor(switched, "single")).toBe(false);
    const fresh = new GenerationModelController();
    expect(snapshotForSession(fresh, session("u1", "t1"), fresh.getSnapshot()).mode).toBe("probing");
    expect(snapshotForSession(c, null, c.getSnapshot()).mode).toBe("legacy");
    const cli = new GenerationModelController({ cli: true });
    expect(snapshotForSession(cli, session("u1", "t1"), cli.getSnapshot()).mode).toBe("cli");
  });

  it("a reply that lands after an identity switch leaves the new identity's state alone", async () => {
    const c = await ready(async () => read());
    let finish: () => void = () => undefined;
    const pending = c.submit(() => new Promise<number>((resolve) => (finish = () => resolve(1))), "batch");
    c.setIdentity({ userId: "u2", tenantId: "t2" }, async () => read({ provider: "gemini" }));
    await flush();
    finish();
    expect(await pending).toEqual({ status: "ok", value: 1 });
    await flush();
    expect(c.getSnapshot()).toMatchObject({ mode: "a1", provider: "gemini" });
    expect(c.getSnapshot().view).toMatchObject({ lockedModel: null, canSubmit: true, selectedValue: DEFAULT_VALUE });
  });
});

describe("pre-probe identity guard", () => {
  const holdProbe = () => {
    let resolve: (value: AiModelsResponse) => void = () => undefined;
    const promise = new Promise<AiModelsResponse>((r) => (resolve = r));
    return { promise, resolve };
  };

  it("a submit waiting on the probe is blocked and never sends when the user signs out", async () => {
    const c = new GenerationModelController();
    const held = holdProbe();
    c.setIdentity({ userId: "u1", tenantId: "t1" }, () => held.promise);
    let sends = 0;
    const pending = c.submit(async () => {
      sends += 1;
      return 1;
    });
    c.setIdentity(null, null);
    held.resolve(read());
    expect(await pending).toEqual({ status: "blocked" });
    expect(sends).toBe(0);
    expect(c.getSnapshot().mode).toBe("legacy");
  });

  it("a submit waiting on the probe is blocked and never sends when the user switches to a 409 legacy tenant", async () => {
    const c = new GenerationModelController();
    const held = holdProbe();
    c.setIdentity({ userId: "u1", tenantId: "t1" }, () => held.promise);
    let sends = 0;
    const pending = c.submit(async () => {
      sends += 1;
      return 1;
    }, "batch");
    c.setIdentity({ userId: "u2", tenantId: "t2" }, async () => {
      throw apiError(409, "LLM_ROUTE_UNSUPPORTED");
    });
    await flush();
    held.resolve(read());
    expect(await pending).toEqual({ status: "blocked" });
    expect(sends).toBe(0);
    expect(c.getSnapshot().mode).toBe("legacy");
  });
});

describe("Round 2 fixes: reopen reread and stale read guard", () => {
  const controlled = () => {
    const calls: { resolve: (value: AiModelsResponse) => void; reject: (error: unknown) => void }[] = [];
    const loader = vi.fn(() => new Promise<AiModelsResponse>((resolve, reject) => calls.push({ resolve, reject })));
    return { calls, loader };
  };
  async function twoRereads() {
    const { calls, loader } = controlled();
    const c = new GenerationModelController();
    c.setIdentity({ userId: "u1", tenantId: "t1" }, loader);
    calls[0].resolve(read());
    await flush();
    c.reload();
    c.reload();
    expect(calls).toHaveLength(3);
    return { c, calls };
  }
  const submittable = (c: GenerationModelController) =>
    [canSubmitFor(c.getSnapshot(), "single"), canSubmitFor(c.getSnapshot(), "inline")];

  it("the first open after sign-in issues one GET: a reopen during the probe is a no-op", async () => {
    const loader = vi.fn(async () => read());
    const c = new GenerationModelController();
    c.setIdentity({ userId: "u1", tenantId: "t1" }, loader);
    c.reopen();
    await flush();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(c.getSnapshot().mode).toBe("a1");
  });

  it("a genuine reopen rereads a choice another session changed and blocks the stale preset meanwhile", async () => {
    let remembered: AiModelsResponse["rememberedModel"] = { modelId: "m-a", displayName: "Model A", selectable: true };
    const loader = vi.fn(async () => read({ rememberedModel: remembered }));
    const c = await ready(loader);
    expect(c.getSnapshot().view.selectedValue).toBe("m-a");
    remembered = { modelId: "m-b", displayName: "Model B", selectable: true };
    c.reopen();
    expect(submittable(c)).toEqual([false, false]);
    const send = vi.fn(async () => 1);
    expect(await c.submit(send, "inline")).toEqual({ status: "blocked" });
    await flush();
    expect(c.getSnapshot().view.selectedValue).toBe("m-b");
    expect(await c.submit(send, "inline")).toEqual({ status: "ok", value: 1 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ model: "m-b" }, "openai");
  });

  it("a reopen keeps a running batch lock and an unknown outcome", async () => {
    const c = await ready(async () => read());
    let finish: () => void = () => undefined;
    const running = c.submit(() => new Promise<number>((resolve) => (finish = () => resolve(1))), "batch");
    expect(c.getSnapshot().view.lockedModel).toEqual({ id: "m-a", label: "Model A" });
    c.reopen();
    await flush();
    expect(c.getSnapshot().view.lockedModel).toEqual({ id: "m-a", label: "Model A" });
    finish();
    await running;
    await flush();
    await c.submit(async () => {
      throw apiError(0, "NETWORK_UNREACHABLE");
    }, "inline");
    c.reopen();
    await flush();
    expect(c.getSnapshot().mode).toBe("a1");
    expect(canSubmitFor(c.getSnapshot(), "single")).toBe(false);
  });

  it("a reopen after a forbidden read probes again", async () => {
    let deny = true;
    const loader = vi.fn(async () => {
      if (deny) throw apiError(403, "PERMISSION_DENIED");
      return read();
    });
    const c = await ready(loader);
    expect(c.getSnapshot().mode).toBe("forbidden");
    deny = false;
    c.reopen();
    await flush();
    expect(loader).toHaveBeenCalledTimes(2);
    expect(c.getSnapshot().mode).toBe("a1");
  });

  it("(a) an older 403 after a newer 200 moved to anthropic/two never blocks the new context", async () => {
    const { c, calls } = await twoRereads();
    calls[2].resolve(read({ provider: "anthropic", region: "two" }));
    await flush();
    expect(c.getSnapshot()).toMatchObject({ mode: "a1", provider: "anthropic" });
    calls[1].reject(apiError(403, "PERMISSION_DENIED"));
    await flush();
    expect(c.getSnapshot()).toMatchObject({ mode: "a1", provider: "anthropic" });
    expect(submittable(c)).toEqual([true, true]);
    const send = vi.fn(async () => 1);
    expect(await c.submit(send)).toEqual({ status: "ok", value: 1 });
    expect(send).toHaveBeenCalledWith({}, "anthropic");
  });

  it("(b) a superseded 403 in the same context after the latest 200 is discarded", async () => {
    const { c, calls } = await twoRereads();
    calls[2].resolve(read());
    await flush();
    calls[1].reject(apiError(403, "PERMISSION_DENIED"));
    await flush();
    expect(c.getSnapshot()).toMatchObject({ mode: "a1", provider: "openai" });
    expect(submittable(c)).toEqual([true, true]);
  });

  it("(c) a 403 on the current latest read still blocks cloud and inline at once (D4-07A)", async () => {
    const { c, calls } = await twoRereads();
    calls[1].resolve(read());
    calls[2].reject(apiError(403, "PERMISSION_DENIED"));
    await flush();
    expect(c.getSnapshot().mode).toBe("forbidden");
    expect(submittable(c)).toEqual([false, false]);
    const send = vi.fn(async () => 1);
    expect(await c.submit(send)).toEqual({ status: "blocked" });
    expect(await c.submit(send, "inline")).toEqual({ status: "blocked" });
    expect(send).not.toHaveBeenCalled();
  });
});
describe("Round 3: settled unknown outcomes are reconciled by the next winning read", () => {
  const controlled = () => {
    const calls: { resolve: (value: AiModelsResponse) => void; reject: (error: unknown) => void }[] = [];
    const loader = vi.fn(() => new Promise<AiModelsResponse>((resolve, reject) => calls.push({ resolve, reject })));
    return { calls, loader };
  };
  const submittable = (c: GenerationModelController) =>
    [canSubmitFor(c.getSnapshot(), "single"), canSubmitFor(c.getSnapshot(), "inline")];
  const settled = async (): Promise<number> => {
    throw apiError(502, "PROVIDER_HTTP_ERROR");
  };
  const unsettled = async (): Promise<number> => {
    throw apiError(0, "NETWORK_UNREACHABLE");
  };
  const anthropic = () => read({ provider: "anthropic", region: "two" });
  async function signedIn() {
    const { calls, loader } = controlled();
    const c = new GenerationModelController();
    c.setIdentity({ userId: "u1", tenantId: "t1" }, loader);
    calls[0].resolve(read());
    await flush();
    expect(submittable(c)).toEqual([true, true]);
    return { c, calls };
  }

  it("P1: a reopen that overtakes the reconcile read still clears the settled outcome", async () => {
    const { c, calls } = await signedIn();
    expect((await c.submit(settled)).status).toBe("error");
    expect(calls).toHaveLength(2);
    expect(c.getSnapshot().view.blockedBy).toBe("confirming");
    c.reopen();
    expect(calls).toHaveLength(3);
    calls[2].resolve(read());
    await flush();
    calls[1].resolve(read());
    await flush();
    expect(submittable(c)).toEqual([true, true]);
    const send = vi.fn(async () => 1);
    expect(await c.submit(send)).toEqual({ status: "ok", value: 1 });
  });

  it.each(["reload", "reopen"] as const)("P2: a %s after the reconcile read failed once clears the settled outcome", async (how) => {
    const { c, calls } = await signedIn();
    await c.submit(settled);
    calls[1].reject(apiError(500, "INTERNAL_ERROR"));
    await flush();
    expect(submittable(c)).toEqual([false, false]);
    c[how]();
    expect(calls).toHaveLength(3);
    calls[2].resolve(read());
    await flush();
    expect(submittable(c)).toEqual([true, true]);
  });

  it("P3: an accepted explicit pick that overtakes the reconcile read reconciles the settled outcome too", async () => {
    const { c, calls } = await signedIn();
    await c.submit(settled);
    c.select("m-b");
    expect(await c.submit(async () => 1)).toEqual({ status: "ok", value: 1 });
    expect(calls).toHaveLength(3);
    calls[2].resolve(read({ rememberedModel: { modelId: "m-b", displayName: "Model B", selectable: true } }));
    await flush();
    calls[1].resolve(read());
    await flush();
    expect(c.getSnapshot().view.selectedValue).toBe("m-b");
    expect(submittable(c)).toEqual([true, true]);
  });

  it("P4: a read started after the settlement that returns to the tuple clears it on arrival", async () => {
    const { c, calls } = await signedIn();
    await c.submit(settled);
    calls[1].resolve(anthropic());
    await flush();
    expect(c.getSnapshot().provider).toBe("anthropic");
    c.reload();
    calls[2].resolve(read());
    await flush();
    expect(c.getSnapshot().provider).toBe("openai");
    expect(calls).toHaveLength(3);
    expect(submittable(c)).toEqual([true, true]);
  });

  it("P4: an outcome settled after the returning read started gets its own reconcile read", async () => {
    const { c, calls } = await signedIn();
    let fail: (error: unknown) => void = () => undefined;
    const running = c.submit(() => new Promise<number>((_, reject) => (fail = reject)));
    c.reload();
    calls[1].resolve(anthropic());
    await flush();
    c.reload();
    expect(calls).toHaveLength(3);
    fail(apiError(502, "PROVIDER_HTTP_ERROR"));
    expect((await running).status).toBe("error");
    expect(calls).toHaveLength(3);
    calls[2].resolve(read());
    await flush();
    expect(c.getSnapshot().provider).toBe("openai");
    expect(calls).toHaveLength(4);
    expect(submittable(c)).toEqual([false, false]);
    calls[3].resolve(read());
    await flush();
    expect(submittable(c)).toEqual([true, true]);
  });

  it("CF-6: an unsettled unknown outcome stays confirming across reopen, reload and a tuple round trip", async () => {
    const { c, calls } = await signedIn();
    await c.submit(unsettled);
    expect(calls).toHaveLength(1);
    const confirming = () => {
      expect(c.getSnapshot()).toMatchObject({ mode: "a1", provider: "openai" });
      expect(c.getSnapshot().view.blockedBy).toBe("confirming");
      expect(submittable(c)).toEqual([false, false]);
    };
    confirming();
    c.reopen();
    calls[1].resolve(read());
    await flush();
    confirming();
    c.reload();
    calls[2].resolve(read());
    await flush();
    confirming();
    c.reload();
    calls[3].resolve(anthropic());
    await flush();
    c.reload();
    calls[4].resolve(read());
    await flush();
    confirming();
    expect(calls).toHaveLength(5);
  });
});
describe("Round 4: a same-identity re-probe after 403 keeps in-flight state", () => {
  const controlled = () => {
    const calls: { resolve: (value: AiModelsResponse) => void; reject: (error: unknown) => void }[] = [];
    const loader = vi.fn(() => new Promise<AiModelsResponse>((resolve, reject) => calls.push({ resolve, reject })));
    return { calls, loader };
  };
  const submittable = (c: GenerationModelController) =>
    [canSubmitFor(c.getSnapshot(), "single"), canSubmitFor(c.getSnapshot(), "inline")];
  const settled = async (): Promise<number> => {
    throw apiError(502, "PROVIDER_HTTP_ERROR");
  };
  const unsettled = async (): Promise<number> => {
    throw apiError(0, "NETWORK_UNREACHABLE");
  };
  async function signedIn() {
    const { calls, loader } = controlled();
    const c = new GenerationModelController();
    c.setIdentity({ userId: "u1", tenantId: "t1" }, loader);
    calls[0].resolve(read());
    await flush();
    expect(submittable(c)).toEqual([true, true]);
    return { c, calls };
  }
  /** The current read is refused (D4-07A); the same user and tenant stay signed in. */
  async function denied(c: GenerationModelController, calls: { reject: (error: unknown) => void }[]) {
    c.reload();
    calls[calls.length - 1].reject(apiError(403, "PERMISSION_DENIED"));
    await flush();
    expect(c.getSnapshot().mode).toBe("forbidden");
    expect(submittable(c)).toEqual([false, false]);
  }

  it.each(["reload", "reopen"] as const)("403 then %s then 200 keeps an unsettled unknown outcome confirming", async (how) => {
    const { c, calls } = await signedIn();
    c.select("m-b");
    expect((await c.submit(unsettled)).status).toBe("error");
    await denied(c, calls);
    c[how]();
    expect(c.getSnapshot().mode).toBe("probing");
    expect(submittable(c)).toEqual([false, false]);
    expect(calls).toHaveLength(3);
    calls[2].resolve(read());
    await flush();
    expect(c.getSnapshot()).toMatchObject({ mode: "a1", provider: "openai" });
    expect(c.getSnapshot().view.blockedBy).toBe("confirming");
    expect(submittable(c)).toEqual([false, false]);
    const send = vi.fn(async () => 1);
    expect(await c.submit(send)).toEqual({ status: "blocked" });
    expect(await c.submit(send, "inline")).toEqual({ status: "blocked" });
    expect(send).not.toHaveBeenCalled();
  });

  it.each(["reload", "reopen"] as const)("403 then %s then 200 keeps a running batch lock: no second batch before the first ends", async (how) => {
    const { c, calls } = await signedIn();
    let finish: () => void = () => undefined;
    const running = c.submit(() => new Promise<number>((resolve) => (finish = () => resolve(1))), "batch");
    expect(c.getSnapshot().view.lockedModel).toEqual({ id: "m-a", label: "Model A" });
    await denied(c, calls);
    c[how]();
    calls[2].resolve(read());
    await flush();
    expect(c.getSnapshot().mode).toBe("a1");
    expect(c.getSnapshot().view).toMatchObject({ lockedModel: { id: "m-a", label: "Model A" }, canSubmit: false });
    const second = vi.fn(async () => 2);
    expect(await c.submit(second, "batch")).toEqual({ status: "blocked" });
    expect(second).not.toHaveBeenCalled();
    finish();
    expect(await running).toEqual({ status: "ok", value: 1 });
    calls[calls.length - 1].resolve(read());
    await flush();
    expect(c.getSnapshot().view.lockedModel).toBeNull();
    expect(await c.submit(second, "batch")).toEqual({ status: "ok", value: 2 });
  });

  it.each(["reload", "reopen"] as const)("403 then %s then 200 reconciles a settled unknown outcome", async (how) => {
    const { c, calls } = await signedIn();
    expect((await c.submit(settled)).status).toBe("error");
    expect(calls).toHaveLength(2);
    await denied(c, calls);
    c[how]();
    expect(calls).toHaveLength(4);
    calls[3].resolve(read());
    await flush();
    expect(c.getSnapshot().mode).toBe("a1");
    expect(submittable(c)).toEqual([true, true]);
    calls[1].resolve(read());
    await flush();
    expect(submittable(c)).toEqual([true, true]);
    const send = vi.fn(async () => 1);
    expect(await c.submit(send)).toEqual({ status: "ok", value: 1 });
  });

  it.each(["reload", "reopen"] as const)("403 then %s then 500 stays failed (no D4-12 bypass); a later 200 keeps unknown and lock", async (how) => {
    const { c, calls } = await signedIn();
    expect((await c.submit(unsettled)).status).toBe("error");
    c.select("m-b");
    let finish: () => void = () => undefined;
    const running = c.submit(() => new Promise<number>((resolve) => (finish = () => resolve(1))), "batch");
    expect(c.getSnapshot().view.lockedModel).toEqual({ id: "m-b", label: "Model B" });
    await denied(c, calls);
    c[how]();
    calls[2].reject(apiError(500, "INTERNAL_ERROR"));
    await flush();
    expect(c.getSnapshot().mode).toBe("failed");
    expect(submittable(c)).toEqual([false, false]);
    const send = vi.fn(async () => 1);
    expect(await c.submit(send)).toEqual({ status: "blocked" });
    expect(await c.submit(send, "inline")).toEqual({ status: "blocked" });
    c[how]();
    expect(calls).toHaveLength(4);
    calls[3].resolve(read());
    await flush();
    expect(c.getSnapshot().mode).toBe("a1");
    expect(c.getSnapshot().view.lockedModel).toEqual({ id: "m-b", label: "Model B" });
    expect(c.getSnapshot().inlineView.blockedBy).toBe("confirming");
    expect(await c.submit(send, "inline")).toEqual({ status: "blocked" });
    expect(await c.submit(send, "batch")).toEqual({ status: "blocked" });
    expect(send).not.toHaveBeenCalled();
    finish();
    await running;
  });

  it("a submit accepted while the re-probe is in flight gets one follow-up read before the stale probe is trusted", async () => {
    const { c, calls } = await signedIn();
    c.select("m-b");
    let accept: () => void = () => undefined;
    const running = c.submit(() => new Promise<number>((resolve) => (accept = () => resolve(1))));
    await denied(c, calls);
    c.reload();
    expect(c.getSnapshot().mode).toBe("probing");
    expect(calls).toHaveLength(3);
    accept();
    expect(await running).toEqual({ status: "ok", value: 1 });
    const before = calls.length;
    calls[2].resolve(read());
    await flush();
    expect(calls).toHaveLength(before + 1);
    expect(c.getSnapshot().mode).toBe("a1");
    expect(c.getSnapshot().view.blockedBy).toBe("loading");
    expect(submittable(c)).toEqual([false, false]);
    calls[before].resolve(read({ rememberedModel: { modelId: "m-b", displayName: "Model B", selectable: true } }));
    await flush();
    expect(c.getSnapshot().view.selectedValue).toBe("m-b");
    expect(submittable(c)).toEqual([true, true]);
    const send = vi.fn(async () => 1);
    expect(await c.submit(send, "inline")).toEqual({ status: "ok", value: 1 });
    expect(send).toHaveBeenCalledWith({ model: "m-b" }, "openai");
  });

  it.each(["reload", "reopen"] as const)(
    "Round 5: while the %s re-probe is in flight both views are the disabled loading view; state is restored after the 200",
    async (how) => {
      const { c, calls } = await signedIn();
      expect(c.getSnapshot().view.options.length).toBeGreaterThan(0);
      expect((await c.submit(unsettled, "inline")).status).toBe("error");
      c.select("m-b");
      let finish: () => void = () => undefined;
      const running = c.submit(() => new Promise<number>((resolve) => (finish = () => resolve(1))), "batch");
      expect(c.getSnapshot().view.lockedModel).toEqual({ id: "m-b", label: "Model B" });
      await denied(c, calls);
      const internal = c as unknown as { state: unknown; contexts: unknown; settledUnknown: unknown; acceptedAt: unknown };
      const before = { state: internal.state, contexts: internal.contexts, settledUnknown: internal.settledUnknown, acceptedAt: internal.acceptedAt };
      c[how]();
      const probing = deriveSelectorView(initialSelectorState("cloud"));
      expect(probing).toMatchObject({ disabled: true, options: [], blockedBy: "loading", canSubmit: false });
      expect(c.getSnapshot()).toEqual({ mode: "probing", provider: null, view: probing, inlineView: probing });
      expect(submittable(c)).toEqual([false, false]);
      expect(internal.state).toBe(before.state);
      expect(internal).toMatchObject(before);
      c.select("m-a");
      expect(internal.state).toBe(before.state);
      const send = vi.fn(async () => 1);
      // A submit during the probe waits for it; the restored unknown outcome then blocks it.
      const waiting = c.submit(send, "inline");
      expect(send).not.toHaveBeenCalled();
      calls[calls.length - 1].resolve(read());
      await flush();
      expect(await waiting).toEqual({ status: "blocked" });
      expect(c.getSnapshot()).toMatchObject({ mode: "a1", provider: "openai" });
      expect(c.getSnapshot().view.options.length).toBeGreaterThan(0);
      expect(c.getSnapshot().view.lockedModel).toEqual({ id: "m-b", label: "Model B" });
      expect(c.getSnapshot().inlineView.blockedBy).toBe("confirming");
      expect(await c.submit(send, "batch")).toEqual({ status: "blocked" });
      expect(send).not.toHaveBeenCalled();
      finish();
      await running;
    },
  );
});

describe("Copy-2-S2 r2: legacy-mode submit refusals use the Copy-1A rows", () => {
  const legacyRows: Array<[number, string, string]> = [
    [409, "LLM_ROUTE_UNSUPPORTED", "当前租户配置的服务商与区域路由不受支持（仅保存 API 凭据无法启用该路由）；请由管理员改用受支持的服务商与区域后重试。"],
    [409, "LLM_ROUTE_CHANGED", "当前租户的服务商或区域路由已变更；请重新加载最新模型列表并确认选择后重试。"],
    [503, "LLM_CREDENTIAL_UNAVAILABLE", "当前租户已配置的 API 凭据不可用；请由管理员检查并重新保存当前服务商与区域的 API 凭据后重试。"],
  ];
  const renderField = (c: GenerationModelController, kind: "single" | "batch" | "inline") =>
    renderToStaticMarkup(createElement(GenerationModelField, { id: "f", kind, snapshot: c.getSnapshot(), controller: c }));
  const legacyController = () =>
    ready(async () => {
      throw apiError(409, "LLM_ROUTE_UNSUPPORTED");
    });

  for (const kind of ["single", "batch", "inline"] as const) {
    for (const [status, code, row] of legacyRows) {
      it(`${kind}: ${status} ${code} after a legacy probe throws its D4-A row verbatim`, async () => {
        const c = await legacyController();
        // The initial 409 probe is a silent legacy downgrade: no selector, no error.
        expect(c.getSnapshot()).toMatchObject({ mode: "legacy", provider: null });
        expect(renderField(c, kind)).toBe("");
        const send = vi.fn(async (): Promise<number> => {
          throw apiError(status, code);
        });
        const result = await c.submit(send, kind);
        expect(send).toHaveBeenCalledTimes(1);
        expect(send).toHaveBeenCalledWith({}, null);
        expect(result).toMatchObject({ status: "error", message: row });
        expect(() => submitValue(result)).toThrow(new Error(row));
      });
    }
  }

  it("legacy unmapped errors and CLI-mode refusals keep message null", async () => {
    const legacy = await legacyController();
    const unmapped = apiError(429, "BUDGET_EXCEEDED");
    const r1 = await legacy.submit(async (): Promise<number> => {
      throw unmapped;
    });
    expect(r1).toEqual({ status: "error", error: unmapped, message: null });
    expect(() => submitValue(r1)).toThrow(unmapped);
    const nonApi = new Error("boom");
    const r2 = await legacy.submit(async (): Promise<number> => {
      throw nonApi;
    });
    expect(r2).toEqual({ status: "error", error: nonApi, message: null });
    const cli = new GenerationModelController({ cli: true });
    cli.setIdentity({ userId: "u1", tenantId: "t1" }, vi.fn(async () => read()));
    const routeError = apiError(409, "LLM_ROUTE_UNSUPPORTED");
    const send = vi.fn(async (): Promise<number> => {
      throw routeError;
    });
    expect(await cli.submit(send)).toEqual({ status: "error", error: routeError, message: null });
    expect(send).toHaveBeenCalledWith({}, null);
  });
});
