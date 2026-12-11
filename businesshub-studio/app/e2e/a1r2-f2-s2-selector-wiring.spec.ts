// A1r2 F2-S2: D4 model selector wired into the cloud single/batch forms and the
// inline product editor. The real offline backend (SQLite in-memory) handles
// sign-up and migration; `/ai/models` and both generate endpoints are stubbed
// with page.route so every scenario is deterministic. Any request that leaves
// 127.0.0.1 is aborted and counted; each test asserts that count stays 0.
import { test, expect, type Page, type Route } from "@playwright/test";

type Fulfil = Parameters<Route["fulfill"]>[0];
type Models = Record<string, unknown>;

const json = (status: number, body: unknown): Fulfil => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});
const fail = (status: number, code: string, message: string): Fulfil =>
  json(status, { error: { code, message } });

const models = (over: Models = {}): Models => ({
  provider: "openai",
  region: "cn-test",
  eligibleModels: [
    { modelId: "m-a", displayName: "Model A" },
    { modelId: "m-b", displayName: "Model B" },
  ],
  effectiveDefault: { modelId: "m-a", displayName: "Model A", source: "tenant" },
  defaultUnavailable: false,
  rememberedModel: null,
  rememberedUnavailable: false,
  ...over,
});

const BUDGET = fail(429, "BUDGET_EXCEEDED", "本月 AI 预算已用尽");

type Stubs = {
  external: string[];
  modelReads: number;
  bodies: { path: string; body: Record<string, unknown> }[];
  readReply: () => Fulfil;
  submitReply: (path: string, body: Record<string, unknown>) => Fulfil | Promise<Fulfil>;
};

async function setup(page: Page, readReply: () => Fulfil): Promise<Stubs> {
  const stubs: Stubs = { external: [], modelReads: 0, bodies: [], readReply, submitReply: () => BUDGET };
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return route.fallback();
    stubs.external.push(url.href);
    return route.abort();
  });
  await page.route("**/api/v1/tenants/*/ai/models", (route) => {
    stubs.modelReads += 1;
    return route.fulfill(stubs.readReply());
  });
  await page.route(/\/api\/v1\/tenants\/[^/]+\/suggestions\/(batch-)?generate$/, async (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = route.request().postDataJSON() as Record<string, unknown>;
    stubs.bodies.push({ path, body });
    return route.fulfill(await stubs.submitReply(path, body));
  });

  await page.goto("/");
  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "云端与 AI" }).click();
  await expect(page.getByTestId("server-health-badge")).toContainText("服务端已就绪 (SQLITE)");
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page.getByLabel("邮箱账号").fill(`f2s2-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@atelier.example`);
  await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
  await page.getByLabel("操作人姓名").fill("F2-S2 Merchant");
  await page.getByLabel("新商家租户名称").fill("F2-S2 Tenant");
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
  await page.getByRole("button", { name: "将当前本地数据迁入服务端" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r2");
  await page.getByLabel("目标商品").selectOption("p-shirt");
  await page.getByLabel("商品目标字段").selectOption("description");
  return stubs;
}

const listbox = (page: Page) => page.getByRole("listbox", { name: "模型" });
const option = (page: Page, name: string) => page.getByRole("option", { name, exact: true });
const single = (page: Page) => page.getByRole("button", { name: "生成文案建议" });
const batch = (page: Page) => page.getByRole("button", { name: /一键批量补齐缺内容商品建议/ });

test.describe("A1r2 F2-S2: D4 model selector wiring", () => {
  test("first use preselects the tenant default; bodies carry the route provider and the explicit model only when picked", async ({ page }) => {
    const stubs = await setup(page, () => json(200, models()));
    await expect(listbox(page)).toBeVisible();
    await expect(option(page, "使用租户默认")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("当前生效默认模型：Model A")).toBeVisible();
    await expect(page.getByText(/生成请求受理后将记住本次模型选择/)).toBeVisible();
    await expect(page.getByLabel("选择大模型接口")).toHaveCount(0);

    await single(page).click();
    await expect.poll(() => stubs.bodies.length).toBe(1);
    expect(stubs.bodies[0].body.provider).toBe("openai");
    expect(stubs.bodies[0].body).not.toHaveProperty("model");
    await expect(page.getByTestId("cloud-error-banner")).toContainText("当前租户今日 AI 生成预算已达上限；请明日再试，或由管理员调整每日预算后重试。");

    await option(page, "Model B").click();
    await expect(option(page, "Model B")).toHaveAttribute("aria-selected", "true");
    await single(page).click();
    await expect.poll(() => stubs.bodies.length).toBe(2);
    expect(stubs.bodies[1].body).toMatchObject({ provider: "openai", model: "m-b" });

    await batch(page).click();
    await expect.poll(() => stubs.bodies.length).toBe(3);
    expect(stubs.bodies[2].path).toMatch(/batch-generate$/);
    expect(stubs.bodies[2].body).toMatchObject({ provider: "openai", model: "m-b" });
    // BUDGET_EXCEEDED is a refusal: the pick stays.
    await expect(option(page, "Model B")).toHaveAttribute("aria-selected", "true");
    expect(stubs.external).toEqual([]);
  });

  test("an unavailable remembered model blocks submit with zero requests until a re-pick", async ({ page }) => {
    const stubs = await setup(page, () =>
      json(200, models({ rememberedModel: { modelId: "m-old", displayName: "Old Model", selectable: false }, rememberedUnavailable: true })),
    );
    await expect(page.getByText("已选模型 Old Model 不可用", { exact: false })).toBeVisible();
    await expect(page.getByText(/因已记住的模型不可用，已禁用生成/)).toBeVisible();
    await expect(option(page, "Old Model")).toHaveCount(0);
    await expect(single(page)).toBeDisabled();
    await expect(batch(page)).toBeDisabled();
    expect(stubs.bodies).toHaveLength(0);

    await option(page, "Model B").click();
    await expect(single(page)).toBeEnabled();
    await single(page).click();
    await expect.poll(() => stubs.bodies.length).toBe(1);
    expect(stubs.bodies[0].body).toMatchObject({ provider: "openai", model: "m-b" });
    expect(stubs.external).toEqual([]);
  });

  test("a failed first read shows D4-08 and the reload control recovers", async ({ page }) => {
    let ok = false;
    const stubs = await setup(page, () => (ok ? json(200, models()) : fail(500, "INTERNAL_ERROR", "boom")));
    await expect(page.getByText("已授权模型列表加载失败，请刷新或重新加载后重试。")).toBeVisible();
    await expect(single(page)).toBeDisabled();
    ok = true;
    await page.getByRole("button", { name: "重新加载模型列表" }).click();
    await expect(option(page, "使用租户默认")).toHaveAttribute("aria-selected", "true");
    await expect(single(page)).toBeEnabled();
    expect(stubs.modelReads).toBeGreaterThanOrEqual(2);
    expect(stubs.bodies).toHaveLength(0);
    expect(stubs.external).toEqual([]);
  });

  test("an empty list disables generation (D4-09A)", async ({ page }) => {
    const stubs = await setup(page, () =>
      json(200, models({ eligibleModels: [], effectiveDefault: null, defaultUnavailable: true })),
    );
    await expect(page.getByText("当前服务商和区域没有符合条件的可用模型，已禁用生成。")).toBeVisible();
    await expect(single(page)).toBeDisabled();
    await expect(batch(page)).toBeDisabled();
    expect(stubs.bodies).toHaveLength(0);
    expect(stubs.external).toEqual([]);
  });

  test("a sole eligible model keeps reset to the tenant default reachable (D4-05)", async ({ page }) => {
    const stubs = await setup(page, () =>
      json(200, models({ eligibleModels: [{ modelId: "m-a", displayName: "Model A" }] })),
    );
    await expect(page.getByText("唯一符合条件的模型：Model A；仍可重置为「使用租户默认」。")).toBeVisible();
    await expect(option(page, "使用租户默认")).toBeVisible();
    expect(stubs.bodies).toHaveLength(0);
    expect(stubs.external).toEqual([]);
  });

  test("submit refusals and upstream denials map to D4-06A, D4-11 and D4-07A and keep the pick", async ({ page }) => {
    const stubs = await setup(page, () => json(200, models()));
    await option(page, "Model B").click();

    stubs.submitReply = () => fail(422, "LLM_MODEL_NOT_ALLOWED", "model not allowed");
    await single(page).click();
    await expect(page.getByTestId("cloud-error-banner")).toContainText(
      "所选模型 Model B 不在当前租户、服务商与区域的已授权列表中",
    );

    stubs.submitReply = () => fail(502, "PROVIDER_HTTP_ERROR", "upstream replied HTTP 401");
    const readsBefore = stubs.modelReads;
    await single(page).click();
    await expect(page.getByTestId("cloud-error-banner")).toContainText("拒绝了模型 Model B 的调用请求");
    await expect.poll(() => stubs.modelReads).toBeGreaterThan(readsBefore);
    await expect(option(page, "Model B")).toHaveAttribute("aria-selected", "true");

    stubs.submitReply = () => fail(403, "PERMISSION_DENIED", "forbidden");
    await single(page).click();
    await expect(page.getByTestId("cloud-error-banner")).toContainText("缺少 ai:generate 权限");
    expect(stubs.bodies.every((b) => b.body.model === "m-b" && b.body.provider === "openai")).toBe(true);
    expect(stubs.external).toEqual([]);
  });

  test("403 on the read shows D4-07A with no selector and no submit", async ({ page }) => {
    const stubs = await setup(page, () => fail(403, "PERMISSION_DENIED", "forbidden"));
    await expect(page.getByText("缺少 ai:generate 权限，当前用户无法执行 AI 生成。")).toBeVisible();
    await expect(listbox(page)).toHaveCount(0);
    await expect(single(page)).toBeDisabled();
    expect(stubs.bodies).toHaveLength(0);
    expect(stubs.external).toEqual([]);
  });

  test("the inline editor sends the route provider (never auto) and the inline pick", async ({ page }) => {
    const stubs = await setup(page, () => json(200, models()));
    await expect(listbox(page)).toBeVisible();
    await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: /商品/ }).click();
    await page.getByRole("button", { name: "编辑 Noma Linen Shirt" }).click();
    await expect(option(page, "使用租户默认")).toHaveAttribute("aria-selected", "true");
    await option(page, "Model B").click();
    await page.getByRole("button", { name: "生成详情描述建议" }).click();
    await expect.poll(() => stubs.bodies.length).toBe(1);
    expect(stubs.bodies[0].body).toMatchObject({ provider: "openai", model: "m-b" });
    expect(stubs.bodies[0].body.provider).not.toBe("auto");
    expect(stubs.external).toEqual([]);
  });
});

// ---- Part 2: a stateful B2 stub (accepted submits remember / clear the pin) ----

type Model = { modelId: string; displayName: string };
type Server = {
  provider: string;
  region: string;
  eligible: Model[];
  defaultId: string | null;
  remembered: string | null;
  labels: Record<string, string>;
  failReads: boolean;
  afterSubmit?: () => void;
};
const A: Model = { modelId: "m-a", displayName: "Model A" };
const B: Model = { modelId: "m-b", displayName: "Model B" };
const server = (over: Partial<Server> = {}): Server => ({
  provider: "openai",
  region: "cn-test",
  eligible: [A, B],
  defaultId: "m-a",
  remembered: null,
  labels: { "m-a": "Model A", "m-b": "Model B", "m-old": "Old Model" },
  failReads: false,
  ...over,
});

function readOf(s: Server): Fulfil {
  if (s.failReads) return fail(500, "INTERNAL_ERROR", "boom");
  const selectable = s.eligible.some((m) => m.modelId === s.remembered);
  const def = s.eligible.find((m) => m.modelId === s.defaultId) ?? null;
  return json(200, {
    provider: s.provider,
    region: s.region,
    eligibleModels: s.eligible,
    effectiveDefault: def ? { ...def, source: "tenant" } : null,
    defaultUnavailable: def === null,
    rememberedModel: s.remembered
      ? { modelId: s.remembered, displayName: s.labels[s.remembered] ?? "", selectable }
      : null,
    rememberedUnavailable: s.remembered !== null && !selectable,
  });
}

let suggestionSeq = 0;
function accepted(path: string, body: Record<string, unknown>): Fulfil {
  suggestionSeq += 1;
  const suggestion = {
    id: `sg-stub-${suggestionSeq}`,
    tenantId: "stub-tenant",
    target: { kind: "product", productId: "p-shirt", field: "description" },
    content: "Stub copy for the shirt",
    generatedBy: `${String(body.provider)}:${String(body.model ?? "default")}`,
    source: "llm_suggestion",
    promptVersion: "stub-v1",
    reviewStatus: "pending",
    cost: { inputTokens: 0, outputTokens: 0, estimatedUsdMicros: 0 },
    createdBy: "stub-user",
    createdAt: new Date().toISOString(),
  };
  return path.endsWith("batch-generate")
    ? json(201, { createdCount: 1, skippedCount: 0, suggestions: [suggestion] })
    : json(201, { suggestion });
}

async function setupServer(page: Page, s: Server): Promise<Stubs> {
  const stubs = await setup(page, () => readOf(s));
  stubs.submitReply = (path, body) => {
    s.remembered = typeof body.model === "string" ? body.model : null;
    s.afterSubmit?.();
    return accepted(path, body);
  };
  return stubs;
}

const nav = (page: Page, name: string | RegExp) =>
  page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name }).click();
/** The product editor is modal (aria-modal): close it before using the main navigation. */
async function closeEditor(page: Page) {
  const dialog = page.locator('[aria-modal="true"]');
  if ((await dialog.count()) === 0) return;
  await page.keyboard.press("Escape");
  if ((await dialog.count()) > 0) await dialog.getByRole("button", { name: /^(取消|关闭)/ }).first().click();
  await expect(dialog).toHaveCount(0);
}
async function toCloud(page: Page) {
  await closeEditor(page);
  await nav(page, "云端与 AI");
  await page.getByLabel("目标商品").selectOption("p-shirt");
  await page.getByLabel("商品目标字段").selectOption("description");
}
async function toInline(page: Page) {
  await nav(page, /商品/);
  await page.getByRole("button", { name: "编辑 Noma Linen Shirt" }).click();
}
const selected = (page: Page, name: string) => expect(option(page, name)).toHaveAttribute("aria-selected", "true");
async function submitAndSettle(page: Page, stubs: Stubs, button: ReturnType<typeof single>) {
  const reads = stubs.modelReads;
  const sent = stubs.bodies.length;
  await expect(button).toBeEnabled();
  await button.click();
  await expect.poll(() => stubs.bodies.length).toBe(sent + 1);
  await expect.poll(() => stubs.modelReads).toBeGreaterThan(reads);
  return stubs.bodies[sent];
}

test.describe("A1r2 F2-S2: remembered choice, reopen and reload", () => {
  test("a remembered pin preselects on cloud and inline; accepted submits remember or clear it; unsubmitted picks are dropped", async ({ page }) => {
    const s = server({ remembered: "m-b" });
    const stubs = await setupServer(page, s);
    await selected(page, "Model B");
    // D4-02B stays visible beside "use tenant default" while Model B is pinned.
    await expect(option(page, "使用租户默认")).toBeVisible();
    await expect(page.getByText("当前生效默认模型：Model A")).toBeVisible();
    await toInline(page);
    await selected(page, "Model B");
    await expect(option(page, "使用租户默认")).toBeVisible();
    await expect(page.getByText("当前生效默认模型：Model A")).toBeVisible();

    // Unsubmitted picks never survive a reopen and send nothing.
    await option(page, "Model A").click();
    await selected(page, "Model A");
    await toCloud(page);
    await selected(page, "Model B");
    await option(page, "使用租户默认").click();
    // HTTP 200 reset: D4-04 stays, D4-12 (list-failure notice) never shows.
    await selected(page, "使用租户默认");
    await expect(page.getByText(/模型列表加载失败时仅可使用租户默认模型/)).toHaveCount(0);
    await expect(
      page.getByText("生成请求受理后将记住本次模型选择（包括切回「使用租户默认」）；仅切换选项而不发起生成不会更改已保存的选择。"),
    ).toBeVisible();
    await toInline(page);
    await selected(page, "Model B");
    await toCloud(page);
    await selected(page, "Model B");
    expect(stubs.bodies).toHaveLength(0);

    // A pin equal to the tenant default is still sent explicitly and remembered.
    await option(page, "Model A").click();
    const pinA = await submitAndSettle(page, stubs, single(page));
    expect(pinA.body).toMatchObject({ provider: "openai", model: "m-a" });
    await toInline(page);
    await selected(page, "Model A");
    await toCloud(page);
    await selected(page, "Model A");

    // Submitting on the tenant default omits model and clears the pin.
    await option(page, "使用租户默认").click();
    const reset = await submitAndSettle(page, stubs, single(page));
    expect(reset.body.provider).toBe("openai");
    expect(reset.body).not.toHaveProperty("model");
    expect(s.remembered).toBeNull();
    await toInline(page);
    await selected(page, "使用租户默认");
    await toCloud(page);
    await selected(page, "使用租户默认");

    // Batch accepted with an explicit pick remembers it.
    await option(page, "Model B").click();
    const batchSent = await submitAndSettle(page, stubs, batch(page));
    expect(batchSent.path).toMatch(/batch-generate$/);
    expect(batchSent.body).toMatchObject({ provider: "openai", model: "m-b" });
    await nav(page, /商品/);
    await toCloud(page);
    await selected(page, "Model B");

    // Inline on the tenant default: provider is the route provider, model omitted.
    await toInline(page);
    await option(page, "使用租户默认").click();
    const inline = await submitAndSettle(page, stubs, page.getByRole("button", { name: "生成详情描述建议" }));
    expect(inline.body.provider).toBe("openai");
    expect(inline.body).not.toHaveProperty("model");
    await expect(page.getByRole("region", { name: "AI 候选草稿预览" })).toContainText("Stub copy for the shirt");
    expect(stubs.external).toEqual([]);
  });

  test("an unavailable remembered model recovers via the default reset and via re-eligibility on reload", async ({ page }) => {
    const s = server({ remembered: "m-old" });
    const stubs = await setupServer(page, s);
    await expect(page.getByText(/因已记住的模型不可用，已禁用生成/)).toBeVisible();
    await expect(single(page)).toBeDisabled();
    await option(page, "使用租户默认").click();
    await expect(single(page)).toBeEnabled();
    expect(stubs.bodies).toHaveLength(0);

    // An unknown outcome with a server reply reconciles at once; by then the model is eligible again.
    s.eligible = [A, B, { modelId: "m-old", displayName: "Old Model" }];
    stubs.submitReply = () => fail(502, "PROVIDER_HTTP_ERROR", "upstream timed out");
    await submitAndSettle(page, stubs, single(page));
    await nav(page, /商品/);
    await toCloud(page);
    await selected(page, "Old Model");
    await expect(single(page)).toBeEnabled();
    expect(stubs.external).toEqual([]);
  });

  test("a default change on reload moves a default-following user and keeps a pinned user", async ({ page }) => {
    const s = server();
    const stubs = await setupServer(page, s);
    await selected(page, "使用租户默认");
    s.afterSubmit = () => {
      s.defaultId = "m-b";
    };
    await submitAndSettle(page, stubs, single(page));
    await expect(page.getByText("当前生效默认模型：Model B")).toBeVisible();
    await selected(page, "使用租户默认");

    // Pin equal to the current default, then the default moves away: the pin stays.
    await option(page, "Model B").click();
    s.afterSubmit = () => {
      s.defaultId = "m-a";
    };
    const pinned = await submitAndSettle(page, stubs, single(page));
    expect(pinned.body).toMatchObject({ model: "m-b" });
    await selected(page, "Model B");
    await nav(page, /商品/);
    await toCloud(page);
    await selected(page, "Model B");
    expect(stubs.external).toEqual([]);
  });

  test("a provider/region change on reread switches context and drops the old list", async ({ page }) => {
    const s = server();
    const stubs = await setupServer(page, s);
    await option(page, "Model B").click();
    s.afterSubmit = () => {
      Object.assign(s, {
        provider: "anthropic",
        region: "eu-test",
        eligible: [{ modelId: "m-c", displayName: "Model C" }],
        defaultId: "m-c",
        remembered: null,
        afterSubmit: undefined,
      });
    };
    await submitAndSettle(page, stubs, single(page));
    await expect(option(page, "Model C")).toBeVisible();
    await expect(option(page, "Model B")).toHaveCount(0);
    await expect(page.getByText("当前生效默认模型：Model C")).toBeVisible();
    await selected(page, "使用租户默认");
    const next = await submitAndSettle(page, stubs, single(page));
    expect(next.body.provider).toBe("anthropic");
    expect(next.body).not.toHaveProperty("model");
    expect(stubs.external).toEqual([]);
  });

  test("an unavailable tenant default blocks default submit until an eligible pick (D4-09D)", async ({ page }) => {
    const stubs = await setupServer(page, server({ defaultId: null }));
    await expect(page.getByText(/当前生效默认模型 （未识别） 不可用，按默认模型提交已暂停/)).toBeVisible();
    await expect(page.getByText(/当前生效默认模型：/)).toHaveCount(0);
    await expect(single(page)).toBeDisabled();
    await option(page, "Model B").click();
    await expect(single(page)).toBeEnabled();
    expect(stubs.bodies).toHaveLength(0);
    expect(stubs.external).toEqual([]);
  });

  test("a running batch locks the cloud selector on the captured model while inline stays selectable (D4-09C)", async ({ page }) => {
    const s = server();
    const stubs = await setupServer(page, s);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    stubs.submitReply = async (path, body) => {
      await held;
      return accepted(path, body);
    };
    await option(page, "Model B").click();
    await batch(page).click();
    await expect.poll(() => stubs.bodies.length).toBe(1);
    await expect(listbox(page)).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByText(/已捕获的模型 Model B 在整个批量生成期间保持固定/)).toBeVisible();

    await toInline(page);
    await expect(listbox(page)).not.toHaveAttribute("aria-disabled", "true");
    await option(page, "Model A").click();
    await selected(page, "Model A");

    release();
    await toCloud(page);
    await expect(listbox(page)).not.toHaveAttribute("aria-disabled", "true");
    await expect(page.getByText(/当前有批量生成正在运行/)).toHaveCount(0);
    expect(stubs.external).toEqual([]);
  });

  test("a reload failure with a known default allows only an explicit default submit, with the D4-12 notice first", async ({ page }) => {
    const s = server({ remembered: "m-b" });
    const stubs = await setupServer(page, s);
    s.afterSubmit = () => {
      s.failReads = true;
    };
    await submitAndSettle(page, stubs, single(page));
    await expect(page.getByText("已授权模型列表加载失败，请刷新或重新加载后重试。")).toBeVisible();
    await expect(single(page)).toBeDisabled();
    s.afterSubmit = undefined;
    await option(page, "使用租户默认").click();
    await expect(page.getByText(/模型列表加载失败时仅可使用租户默认模型 Model A 提交/)).toBeVisible();
    const sent = await submitAndSettle(page, stubs, single(page));
    expect(sent.body.provider).toBe("openai");
    expect(sent.body).not.toHaveProperty("model");
    expect(stubs.external).toEqual([]);
  });

  test("409 refusals map to D4-06A / D4-06B and a batch budget refusal shows the banner", async ({ page }) => {
    const stubs = await setup(page, () => json(200, models()));
    await option(page, "Model B").click();
    stubs.submitReply = () => fail(409, "LLM_MODEL_NOT_ALLOWED", "not allowed");
    await single(page).click();
    await expect(page.getByTestId("cloud-error-banner")).toContainText("所选模型 Model B 不在当前租户");
    stubs.submitReply = () => fail(409, "LLM_MODEL_UNAVAILABLE", "unavailable");
    await single(page).click();
    await expect(page.getByTestId("cloud-error-banner")).toContainText("模型 Model B 当前不可用");
    stubs.submitReply = () => BUDGET;
    await batch(page).click();
    await expect(page.getByTestId("cloud-error-banner")).toContainText("当前租户今日 AI 生成预算已达上限；请明日再试，或由管理员调整每日预算后重试。");
    await selected(page, "Model B");
    expect(stubs.bodies).toHaveLength(3);
    expect(stubs.external).toEqual([]);
  });

  test("D4-06A never echoes a raw model id when the server gave no label", async ({ page }) => {
    const stubs = await setup(page, () =>
      json(200, models({
        eligibleModels: [A, B, { modelId: "m-raw-zz", displayName: "" }],
        rememberedModel: { modelId: "m-raw-zz", displayName: "", selectable: true },
      })),
    );
    await expect(listbox(page)).toBeVisible();
    stubs.submitReply = () => fail(409, "LLM_MODEL_NOT_ALLOWED", "not allowed");
    await single(page).click();
    await expect.poll(() => stubs.bodies.length).toBe(1);
    expect(stubs.bodies[0].body.model).toBe("m-raw-zz");
    const banner = page.getByTestId("cloud-error-banner");
    await expect(banner).toContainText("所选模型 （未识别） 不在当前租户");
    await expect(banner).not.toContainText("m-raw-zz");
    expect(stubs.external).toEqual([]);
  });
});

test("a late model-list reply for a signed-out tenant never overwrites the next tenant's selector", async ({ page }) => {
  const external: string[] = [];
  let releaseFirst: () => void = () => undefined;
  const firstHeld = new Promise<void>((resolve) => (releaseFirst = resolve));
  let reads = 0;
  let firstReplied = false;
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return route.fallback();
    external.push(url.href);
    return route.abort();
  });
  // Tenant 1's probe is held open; every later read belongs to tenant 2 (Model C only).
  await page.route("**/api/v1/tenants/*/ai/models", async (route) => {
    reads += 1;
    if (reads === 1) {
      await firstHeld;
      await route.fulfill(json(200, models()));
      firstReplied = true;
      return;
    }
    await route.fulfill(
      json(200, models({
        eligibleModels: [{ modelId: "m-c", displayName: "Model C" }],
        effectiveDefault: { modelId: "m-c", displayName: "Model C", source: "tenant" },
      })),
    );
  });
  const signUp = async (tenant: string) => {
    await page.getByRole("tab", { name: "注册新商家租户" }).click();
    await page.getByLabel("邮箱账号").fill(`f2s2-${tenant}-${Date.now()}@atelier.example`);
    await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
    await page.getByLabel("操作人姓名").fill("F2-S2 Merchant");
    await page.getByLabel("新商家租户名称").fill(`F2-S2 ${tenant}`);
    await page.getByRole("button", { name: "创建租户并登录" }).click();
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
    await page.getByRole("button", { name: "将当前本地数据迁入服务端" }).click();
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r2");
  };

  await page.goto("/");
  await nav(page, "云端与 AI");
  await expect(page.getByTestId("server-health-badge")).toContainText("服务端已就绪 (SQLITE)");
  await signUp("tenant-one");
  await expect.poll(() => reads).toBe(1);
  await page.getByRole("button", { name: "断开云端会话" }).click();
  await signUp("tenant-two");
  await expect(option(page, "Model C")).toBeVisible();

  releaseFirst();
  await expect.poll(() => firstReplied).toBe(true);
  // Give the stale reply time to land in the app before asserting it was discarded.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)));
  await expect(option(page, "Model C")).toBeVisible();
  await expect(option(page, "Model A")).toHaveCount(0);
  await expect(option(page, "Model B")).toHaveCount(0);
  await expect(page.getByText("当前生效默认模型：Model C")).toBeVisible();
  expect(reads).toBe(2);
  expect(external).toEqual([]);
});

test("CLI mode shows D4-10, renders no selector and sends no model", async ({ page, baseURL }) => {
  const external: string[] = [];
  const devOrigin = new URL(baseURL ?? "http://127.0.0.1:43179").origin;
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === devOrigin && !url.pathname.startsWith("/api")) return route.continue();
    external.push(url.href);
    return route.abort();
  });
  await page.goto("/e2e/fixtures/generation-model-field.html");
  await expect(page.getByTestId("mode")).toHaveText("cli");
  await expect(page.locator('p[role="status"]')).toHaveText(
    "CLI 模式不提供模型选择器；模型由 CLI 所有者设置，任何传入的 model 字段均会被拒绝。",
  );
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByTestId("sent")).toHaveText('{"model":{},"provider":null}');
  expect(external).toEqual([]);
});

test.describe("A1r2 F2-S2 Round 2: reopen rereads the saved choice", () => {
  test("reopening cloud and the inline editor shows a choice another session saved, and generate sends it", async ({ page }) => {
    const s = server({ remembered: "m-a" });
    const stubs = await setupServer(page, s);
    await selected(page, "Model A");
    await toInline(page);
    await selected(page, "Model A");

    // Another session's accepted submit saves Model B; reopening cloud rereads it.
    let reads = stubs.modelReads;
    s.remembered = "m-b";
    await toCloud(page);
    await selected(page, "Model B");
    expect(stubs.modelReads).toBeGreaterThan(reads);
    await toInline(page);
    await selected(page, "Model B");
    expect(stubs.bodies).toHaveLength(0);
    const inlineB = await submitAndSettle(page, stubs, page.getByRole("button", { name: "生成详情描述建议" }));
    expect(inlineB.body).toMatchObject({ provider: "openai", model: "m-b" });
    expect(s.remembered).toBe("m-b");

    // Another session saves Model A again; reopening only the inline editor rereads it.
    reads = stubs.modelReads;
    const sent = stubs.bodies.length;
    s.remembered = "m-a";
    await closeEditor(page);
    await toInline(page);
    await selected(page, "Model A");
    expect(stubs.modelReads).toBeGreaterThan(reads);
    expect(stubs.bodies).toHaveLength(sent);
    const inlineA = await submitAndSettle(page, stubs, page.getByRole("button", { name: "生成详情描述建议" }));
    expect(inlineA.body).toMatchObject({ provider: "openai", model: "m-a" });
    expect(stubs.external).toEqual([]);
  });
});
test.describe("A1r2 F2-S2 Round 3: a settled unknown outcome is reconciled by the next reread", () => {
  test("after D4-11 whose reconcile read fails, reopening the inline editor restores preset submit", async ({ page }) => {
    const s = server();
    const stubs = await setupServer(page, s);
    await selected(page, "使用租户默认");
    const accept = stubs.submitReply;
    stubs.submitReply = () => fail(502, "PROVIDER_HTTP_ERROR", "upstream replied HTTP 401");
    s.failReads = true;
    const reads = stubs.modelReads;
    await single(page).click();
    await expect(page.getByTestId("cloud-error-banner")).toContainText("拒绝了模型 Model A 的调用请求");
    await expect.poll(() => stubs.modelReads).toBeGreaterThan(reads);
    await expect(page.getByText("已授权模型列表加载失败，请刷新或重新加载后重试。")).toBeVisible();
    await expect(single(page)).toBeDisabled();

    // The server answers again: the reread made by reopening the inline editor wins and reconciles.
    s.failReads = false;
    stubs.submitReply = accept;
    await toInline(page);
    await selected(page, "使用租户默认");
    const inline = await submitAndSettle(page, stubs, page.getByRole("button", { name: "生成详情描述建议" }));
    expect(inline.body).toMatchObject({ provider: "openai" });
    expect(inline.body.model).toBeUndefined();
    await toCloud(page);
    await expect(single(page)).toBeEnabled();
    expect(stubs.external).toEqual([]);
  });
});
test.describe("A1r2 F2-S2 Round 4: restoring permission keeps an unconfirmed submit unconfirmed", () => {
  test("after a dropped explicit submit and a 403, reopening the inline editor keeps preset submit disabled", async ({ page }) => {
    const s = server();
    const stubs = await setupServer(page, s);
    await selected(page, "使用租户默认");
    let drop = true;
    await page.route(/\/api\/v1\/tenants\/[^/]+\/suggestions\/(batch-)?generate$/, (route) => {
      if (!drop) return route.fallback();
      drop = false;
      const path = new URL(route.request().url()).pathname;
      stubs.bodies.push({ path, body: route.request().postDataJSON() as Record<string, unknown> });
      return route.abort("connectionfailed");
    });
    const inlineGenerate = page.getByRole("button", { name: "生成详情描述建议" });

    // Cloud pins Model B and generates; the connection drops, so the outcome stays unknown.
    await option(page, "Model B").click();
    await single(page).click();
    await expect.poll(() => stubs.bodies.length).toBe(1);
    expect(stubs.bodies[0].body).toMatchObject({ provider: "openai", model: "m-b" });

    // The inline editor rereads the old default and keeps preset submit disabled.
    let reads = stubs.modelReads;
    await toInline(page);
    await expect.poll(() => stubs.modelReads).toBeGreaterThan(reads);
    await selected(page, "使用租户默认");
    await page.waitForTimeout(300);
    await expect(inlineGenerate).toBeDisabled();

    // Back on cloud the current read is refused (D4-07A).
    stubs.readReply = () => fail(403, "PERMISSION_DENIED", "denied");
    await toCloud(page);
    await expect(page.getByText("缺少 ai:generate 权限，当前用户无法执行 AI 生成。")).toBeVisible();
    await expect(single(page)).toBeDisabled();

    // Same user and tenant regain permission; the read still returns the pre-commit default.
    stubs.readReply = () => readOf(s);
    reads = stubs.modelReads;
    await toInline(page);
    await expect.poll(() => stubs.modelReads).toBeGreaterThan(reads);
    await selected(page, "使用租户默认");
    // The delayed first request commits Model B; a preset submit now would clear it.
    s.remembered = "m-b";
    await page.waitForTimeout(300);
    await expect(inlineGenerate).toBeDisabled();
    expect(stubs.bodies).toHaveLength(1);
    expect(s.remembered).toBe("m-b");
    expect(stubs.external).toEqual([]);
  });
});
test.describe("A1r2 F2-S2 Round 5: a re-probe after permission returns shows the loading view", () => {
  test("while the post-403 reread is held, the inline editor shows the D4-A-04 loading row with no actionable option; Model B is selectable after it lands", async ({ page }) => {
    const s = server();
    const stubs = await setupServer(page, s);
    await selected(page, "使用租户默认");

    // Cloud generation is accepted; the reread after acceptance is refused (D4-07A).
    stubs.readReply = () => fail(403, "PERMISSION_DENIED", "denied");
    await submitAndSettle(page, stubs, single(page));
    await expect(page.getByText("缺少 ai:generate 权限，当前用户无法执行 AI 生成。")).toBeVisible();
    await expect(single(page)).toBeDisabled();

    // Permission returns; the next successful read is held in flight.
    stubs.readReply = () => readOf(s);
    let held = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/v1/tenants/*/ai/models", async (route) => {
      held += 1;
      await gate;
      return route.fallback();
    });
    const sent = stubs.bodies.length;
    const inlineGenerate = page.getByRole("button", { name: "生成详情描述建议" });
    await toInline(page);
    await expect.poll(() => held).toBeGreaterThan(0);
    await expect(page.getByText("正在加载模型列表…")).toBeVisible();
    await expect(listbox(page)).toHaveAttribute("aria-disabled", "true");
    await expect(listbox(page).getByRole("option")).toHaveCount(0);
    await expect(inlineGenerate).toBeDisabled();
    await page.waitForTimeout(300);
    expect(stubs.bodies).toHaveLength(sent);

    // The held 200 lands: Model B is selectable as normal.
    release();
    await expect(listbox(page)).toHaveAttribute("aria-disabled", "false");
    await option(page, "Model B").click();
    await selected(page, "Model B");
    await expect(inlineGenerate).toBeEnabled();
    expect(stubs.bodies).toHaveLength(sent);
    expect(stubs.external).toEqual([]);
  });
});