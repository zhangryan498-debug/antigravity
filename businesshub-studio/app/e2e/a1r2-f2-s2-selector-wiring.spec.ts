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
  submitReply: () => Fulfil;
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
  await page.route(/\/api\/v1\/tenants\/[^/]+\/suggestions\/(batch-)?generate$/, (route) => {
    const path = new URL(route.request().url()).pathname;
    stubs.bodies.push({ path, body: route.request().postDataJSON() as Record<string, unknown> });
    return route.fulfill(stubs.submitReply());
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

const listbox = (page: Page) => page.getByRole("listbox", { name: "[Model]" });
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
    await expect(page.getByTestId("cloud-error-banner")).toContainText("本月 AI 预算已用尽");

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
    await page.getByRole("button", { name: "[Reload models]" }).click();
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
