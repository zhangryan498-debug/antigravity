import { test, expect, type Page } from "@playwright/test";

const KEY = "businesshub-studio:v1";

const mainNav = (page: Page, name: RegExp) =>
  page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name });

async function openView(page: Page, name: RegExp) {
  const menu = page.getByRole("button", { name: "打开菜单" });
  if (await menu.isVisible().catch(() => false)) await menu.click();
  await mainNav(page, name).click();
}

/** 载入演示数据并触发一次持久化，返回可编辑的本地状态 */
async function persistSeed(page: Page) {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/");
  await openView(page, /运营自动化/);
  await page.getByRole("button", { name: "启用" }).last().click();
  await page.waitForFunction((key) => !!localStorage.getItem(key), KEY);
}

async function addReadyProducts(page: Page, count: number) {
  await page.evaluate(
    ({ key, count }) => {
      const raw = JSON.parse(localStorage.getItem(key) as string);
      const now = new Date().toISOString();
      const extras = Array.from({ length: count }, (_, i) => ({
        id: `p-extra-${i}`,
        name: `Selection Item ${i + 1}`,
        sku: `SEL-${i + 1}`,
        category: "Home",
        priceCents: 3000 + i * 500,
        stock: 15,
        description: "A product used by the site selection tests.",
        seoTitle: `Selection Item ${i + 1}`,
        status: "ready",
        palette: ["sand", "sage", "clay", "stone"][i % 4],
        updatedAt: now,
      }));
      raw.products = [...extras, ...raw.products];
      localStorage.setItem(key, JSON.stringify(raw));
    },
    { key: KEY, count },
  );
  await page.reload();
}

const savedSite = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) as string).site, KEY);

test("5 件已审核商品可全量或自选，预览与保存结果一致", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await persistSeed(page);
  await addReadyProducts(page, 2);
  await openView(page, /站点生成/);

  await expect(page.locator(".selection-toolbar > span")).toHaveText(
    "本次上站 5 / 5 件",
  );
  await expect(page.locator(".site-product-card")).toHaveCount(5);

  // 第 4 件及以后也必须有稳定的调色板样式，不能出现 undefined 类或空卡
  const cardClasses = await page
    .locator(".site-product-card .mini-product")
    .evaluateAll((nodes) => nodes.map((n) => n.className));
  expect(cardClasses).toHaveLength(5);
  for (const cls of cardClasses) expect(cls).toMatch(/palette-(sand|sage|clay|stone)/);

  await page.getByRole("checkbox", { name: /Selection Item 1/ }).uncheck();
  await page.getByRole("checkbox", { name: /Selection Item 2/ }).uncheck();
  await expect(page.locator(".selection-toolbar > span")).toHaveText(
    "本次上站 3 / 5 件",
  );
  await expect(page.locator(".site-product-card")).toHaveCount(3);

  await page.getByRole("button", { name: "生成并保存草稿" }).click();
  await expect(page.locator(".toast")).toContainText("站点草稿已生成");

  const site = await savedSite(page);
  expect(site.productIds).toHaveLength(3);
  expect(site.generated).toBe(true);

  // 离开再回到站点页，选择与预览都要保持已保存的子集
  await openView(page, /总览/);
  await openView(page, /站点生成/);
  await expect(page.locator(".selection-toolbar > span")).toHaveText(
    "本次上站 3 / 5 件",
  );
  await expect(page.locator(".site-product-card")).toHaveCount(3);

  await page.getByRole("button", { name: "发布前检查" }).click();
  await page.getByRole("button", { name: "确认保存本地快照" }).click();
  const releases = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) as string).releases,
    KEY,
  );
  expect(releases[0].products).toHaveLength(3);
  expect(errors).toEqual([]);
});

test("清空选择后保存被禁用，预览给出提示；键盘可切换选择", async ({ page }) => {
  await persistSeed(page);
  await addReadyProducts(page, 2);
  await openView(page, /站点生成/);

  await page.getByRole("button", { name: "清空选择" }).click();
  await expect(page.locator(".selection-toolbar > span")).toHaveText(
    "本次上站 0 / 5 件",
  );
  await expect(page.locator(".site-product-card")).toHaveCount(0);
  await expect(page.locator(".site-product-empty")).toBeVisible();
  await expect(page.getByRole("button", { name: "生成并保存草稿" })).toBeDisabled();

  // 键盘：聚焦第一个复选框，空格切换
  const first = page.getByRole("checkbox").first();
  await first.focus();
  await page.keyboard.press("Space");
  await expect(first).toBeChecked();
  await expect(page.locator(".selection-toolbar > span")).toHaveText(
    "本次上站 1 / 5 件",
  );

  // 全选恢复
  await page.getByRole("button", { name: "全选" }).click();
  await expect(page.locator(".site-product-card")).toHaveCount(5);
});

test("没有已审核商品时给出空态与待审核清单，保存被禁用", async ({ page }) => {
  await persistSeed(page);
  await page.evaluate((key) => {
    const raw = JSON.parse(localStorage.getItem(key) as string);
    raw.products = raw.products.map((p: { status: string }) => ({ ...p, status: "draft" }));
    localStorage.setItem(key, JSON.stringify(raw));
  }, KEY);
  await page.reload();
  await openView(page, /站点生成/);

  await expect(page.getByText("还没有已审核商品")).toBeVisible();
  await expect(page.getByRole("button", { name: "生成并保存草稿" })).toBeDisabled();

  await page.getByRole("button", { name: /查看待审核商品/ }).click();
  await expect(page.locator(".pending-list li")).toHaveCount(5);
  await expect(page.locator(".pending-list li").first()).toContainText("AST-TOTE-001");
});

test("390px 下选品区可用且无横向溢出", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await persistSeed(page);
  await addReadyProducts(page, 2);
  await openView(page, /站点生成/);

  const firstRow = page.locator(".selection-row").first();
  const box = await firstRow.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  await page.getByRole("checkbox").first().check();
  await expect(page.locator(".selection-toolbar > span")).toContainText("/ 5 件");
});
