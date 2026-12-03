import { expect, test, type Page } from "@playwright/test";
import { createSeed } from "../src/domain/seed";

const STORAGE_KEY = "businesshub-studio:v1";

async function openView(page: Page, name: RegExp | string) {
  const menu = page.getByRole("button", { name: "打开菜单" });
  if (await menu.isVisible().catch(() => false)) await menu.click();
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name })
    .click();
}

test("AC-N5-1/5/6/7/11/12: 首次展开、ol 语义与唯一 aria-current、跳过早于步骤按钮、无下载副作用、刷新后折叠", async ({
  page,
}) => {
  let downloads = 0;
  page.on("download", () => {
    downloads += 1;
  });

  await page.goto("/");
  // AC-N5-11: 演示横幅存在且不弹二选一模态
  await expect(page.locator(".demo-banner")).toContainText("演示模式");
  await expect(page.locator(".demo-banner")).toContainText(
    "尚未连接 BusinessHub 线上 API",
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // AC-N5-5 & AC-N5-7: 首次进入展开，标题「开始使用」，步骤 ol <= 5，唯一 aria-current="step"
  const card = page.getByTestId("quick-expanded-card");
  await expect(card).toBeVisible();
  await expect(card.locator("h2")).toHaveText("开始使用");
  const list = card.locator("ol.quick-list > li.quick-step");
  const count = await list.count();
  expect(count).toBeLessThanOrEqual(5);
  await expect(card.locator('[aria-current="step"]')).toHaveCount(1);
  await expect(card.locator(".quick-step h3")).toHaveCount(count);
  await expect(card.locator(".quick-step .sr-only")).toHaveCount(count);

  // AC-N5-6: DOM 顺序中「跳过」按钮先于步骤行动按钮
  const orderOk = await card.evaluate((el) => {
    const buttons = Array.from(el.querySelectorAll("button"));
    const skipIdx = buttons.findIndex((b) =>
      (b.getAttribute("aria-label") ?? "").includes("跳过"),
    );
    const stepIdx = buttons.findIndex((b) =>
      b.classList.contains("quick-step-btn"),
    );
    return skipIdx >= 0 && stepIdx > skipIdx;
  });
  expect(orderOk).toBe(true);

  // AC-N5-1 & AC-N5-12: 点击步骤按钮切换真实视图且无下载副作用
  await card.getByRole("button", { name: "去搭建" }).click();
  await expect(
    page.getByRole("heading", { name: "生成你的品牌站点" }),
  ).toBeVisible();
  expect(downloads).toBe(0);

  // AC-N5-5: reload 后回到总览折叠为一行摘要，点击「展开」可重新展开
  await openView(page, /总览/);
  await page.reload();
  const collapsed = page.getByTestId("quick-collapsed-card");
  await expect(collapsed).toBeVisible();
  await expect(collapsed).toContainText("下一步：");
  await collapsed.getByRole("button", { name: "展开" }).click();
  await expect(page.getByTestId("quick-expanded-card")).toBeVisible();
});

test("AC-N5-2/4/9/10: 跳过与刷新保持、重新开始不丢数据、三步真实完成后进入完成态", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "跳过后台使用引导" }).click();
  await expect(page.getByTestId("quick-dismissed-bar")).toBeVisible();

  // 刷新后仍保持收起（AC-N5-4 / AC-N5-10）
  await page.reload();
  await expect(page.getByTestId("quick-dismissed-bar")).toBeVisible();

  // 重新开始引导，展开卡片且商品/任务数不变
  await page.getByRole("button", { name: "重新开始引导" }).click();
  await expect(page.getByTestId("quick-expanded-card")).toBeVisible();
  await expect(page.locator(".metric-card").first()).toContainText("5");

  // 完成剩余两步（生成草稿 + 试运行自动化） -> 自动进入完成态（AC-N5-2 / AC-N5-9）
  await openView(page, "站点生成");
  await page.getByRole("button", { name: "生成并保存草稿" }).click();
  await openView(page, /运营自动化/);
  await page.getByRole("button", { name: "试运行" }).first().click();
  await openView(page, /总览/);

  const complete = page.getByTestId("quick-complete-card");
  await expect(complete).toBeVisible();
  await expect(complete.locator("h2")).toHaveText("本地准备已完成");
  await expect(complete).toContainText("商品上架：3 件已审核");
  await expect(complete).toContainText("站点草稿：已生成，关联 3 件商品");
  await expect(complete).toContainText("自动化：已运行 1 次");
  await expect(complete.getByRole("button", { name: "去搭建" })).toHaveCount(0);
  await complete.getByRole("button", { name: "查看站点" }).click();
  await expect(
    page.getByRole("heading", { name: "生成你的品牌站点" }),
  ).toBeVisible();
});

test("AC-N5-3a/3b/3c: 零商品、筛选无结果、无已审核商品三类空态文案与直达行动", async ({
  page,
}) => {
  // AC-N5-3a: 零商品
  const emptySeed = createSeed();
  emptySeed.products = [];
  emptySeed.site = { ...emptySeed.site, generated: false, productIds: [] };
  await page.addInitScript(
    ({ key, val }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, val);
    },
    { key: STORAGE_KEY, val: JSON.stringify(emptySeed) },
  );
  await page.goto("/");
  await openView(page, /商品/);
  const catEmpty = page.getByTestId("catalog-empty");
  await expect(catEmpty).toContainText("还没有商品");
  await expect(catEmpty).not.toContainText("调整筛选条件");
  await expect(catEmpty.getByRole("button", { name: "新增商品", exact: true })).toBeVisible();

  // AC-N5-3b & AC-N5-3c: 有商品但 0 已审核（全部为 review）
  const noReady = createSeed();
  noReady.products = noReady.products.map((p) => ({ ...p, status: "review" }));
  noReady.site = { ...noReady.site, generated: false, productIds: [] };
  await page.evaluate(
    ({ key, val }) => localStorage.setItem(key, val),
    { key: STORAGE_KEY, val: JSON.stringify(noReady) },
  );
  await page.reload();
  await openView(page, /商品/);
  await page.getByLabel("搜索商品", { exact: true }).fill("zzzz");
  const noMatch = page.getByTestId("catalog-no-match");
  await expect(noMatch).toContainText("关键字「zzzz」");
  await noMatch.getByRole("button", { name: "清除筛选" }).click();
  await expect(page.locator(".product-table tbody tr")).toHaveCount(5);

  // 站点页无已审核商品 -> 点「去审核商品」落在商品页且状态筛选为「待审核」
  await openView(page, "站点生成");
  await expect(page.locator(".selection-empty")).toContainText(
    "需要至少 1 件已审核商品",
  );
  await page.getByRole("button", { name: "去审核商品" }).click();
  await expect(page.getByRole("heading", { name: "商品", exact: true })).toBeVisible();
  await expect(
    page.locator(".toolbar-tabs button.active"),
  ).toHaveText("待审核");
});

test("AC-N5-8: 390x844 移动端纵向排列、无横滚、步骤按钮 >= 44x44 且主标题可见", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator("main h1")).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  const stepBtn = page.locator(".quick-step-btn").first();
  const box = await stepBtn.boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);
});
