import { test, expect, type Page } from "@playwright/test";

const KEY = "businesshub-studio:v1";

const mainNav = (page: Page, name: RegExp) =>
  page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name });

async function openView(page: Page, name: RegExp) {
  const menu = page.getByRole("button", { name: "打开菜单" });
  if (await menu.isVisible().catch(() => false)) await menu.click();
  await mainNav(page, name).click();
}

async function persistSeed(page: Page) {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/");
  await openView(page, /运营自动化/);
  await page.getByRole("button", { name: "启用" }).last().click();
  await page.waitForFunction((key) => !!localStorage.getItem(key), KEY);
  await openView(page, /总览/);
}

test("总览计数来自本地状态，并随数据变化", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await persistSeed(page);

  const productMetric = page.locator(".metric-card").first();
  await expect(productMetric).toContainText("商品总数");
  await expect(productMetric).toContainText("5");
  await expect(productMetric).toContainText("1 件待审核");

  await page.evaluate((key) => {
    const raw = JSON.parse(localStorage.getItem(key) as string);
    raw.products.unshift({
      id: "p-new",
      name: "New Item",
      sku: "NEW-001",
      category: "Home",
      priceCents: 1000,
      stock: 20,
      description: "描述",
      seoTitle: "标题",
      status: "ready",
      palette: "sand",
      updatedAt: new Date().toISOString(),
    });
    localStorage.setItem(key, JSON.stringify(raw));
  }, KEY);
  await page.reload();
  await expect(page.locator(".metric-card").first()).toContainText("6");
  expect(errors).toEqual([]);
});

test("健康度显示组成、权重与算式，在线状态改为本地运行", async ({ page }) => {
  await persistSeed(page);

  const health = page.locator(".health-card");
  await expect(health.locator("h2")).toContainText("本地计算");
  await expect(health.locator(".health-formula")).toContainText("×30%");
  await expect(health.locator(".health-component")).toHaveCount(4);
  await expect(health.locator(".health-component").first()).toContainText("权重 30%");
  await expect(health.locator(".status-chip")).toHaveText(/本地运行/);
  await expect(health.locator(".health-bar")).toHaveAttribute("role", "progressbar");
  await expect(health.locator(".health-bar")).toHaveAttribute("aria-valuenow", /^\d+$/);

  // 旧版伪造数据不应再出现
  const body = await page.locator(".page-content").innerText();
  expect(body).not.toContain("较上周");
  expect(body).not.toContain("+4.8%");
  expect(body).not.toContain("在线");
  expect(body).not.toContain("性能");
});

test("生成草稿后上手进度与最近动态随真实数据变化", async ({ page }) => {
  await persistSeed(page);
  await expect(page.locator(".step-label")).toHaveText("1 / 3");
  await expect(page.locator(".activity-list")).toContainText("商品更新");

  await openView(page, /站点生成/);
  await page.getByRole("button", { name: "生成并保存草稿" }).click();
  await expect(page.locator(".toast")).toContainText("站点草稿已生成");
  await page.getByRole("button", { name: "发布前检查" }).click();
  await page.getByRole("button", { name: "确认保存本地快照" }).click();
  await expect(page.locator(".toast")).toContainText("已创建本地版本 #1");

  await openView(page, /总览/);
  await expect(page.locator(".step-label")).toHaveText("2 / 3");
  await expect(page.locator(".activity-list")).toContainText("本地快照 #1");
});

test("没有商品时健康度给出空态与下一步行动", async ({ page }) => {
  await persistSeed(page);
  await page.evaluate((key) => {
    const raw = JSON.parse(localStorage.getItem(key) as string);
    raw.products = [];
    raw.site = { ...raw.site, generated: false, productIds: [] };
    localStorage.setItem(key, JSON.stringify(raw));
  }, KEY);
  await page.reload();

  await expect(page.locator(".health-empty")).toBeVisible();
  await expect(page.locator(".metric-card").nth(3)).toContainText("—");
  await page.getByRole("button", { name: "去添加商品" }).click();
  await expect(page.getByRole("heading", { name: "商品", exact: true })).toBeVisible();
});

test("390px 下总览无横向溢出，指标卡具备可访问名称", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await persistSeed(page);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  const first = page.locator(".metric-card").first();
  await expect(first).toHaveAttribute("aria-label", /商品总数 \d+ 件/);
  await first.focus();
  await expect(first).toBeFocused();
});
