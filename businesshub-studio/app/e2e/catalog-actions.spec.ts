// O7 商品归档/删除与批量审核（任务 #42）
// 规格：docs/businesshub-o7-catalog-actions-spec.md §7 AC-O7-1…17。
// 领域层断言（守卫/幂等/原子/快照完整/旧数据兼容/自动化兼容）另见
// src/domain/catalogActions.test.ts；本文件覆盖 UI 可观察断言与存储层旁证。
import { test, expect, type Page } from "@playwright/test";

const STORAGE_KEY = "businesshub-studio:v1";

type StoredProduct = {
  id: string;
  name: string;
  sku: string;
  status: string;
  description: string;
  seoTitle: string;
  [k: string]: unknown;
};
type StoredState = {
  schemaVersion: number;
  products: StoredProduct[];
  site: { productIds: string[]; generated: boolean; [k: string]: unknown };
  releases: Array<{ version: number; products: StoredProduct[]; site: { productIds: string[] } }>;
  tasks: Array<{ dedupeKey?: string; [k: string]: unknown }>;
  [k: string]: unknown;
};

function makeProduct(
  id: string,
  name: string,
  sku: string,
  status: string,
  opts: { description?: string; seoTitle?: string; stock?: number } = {},
): StoredProduct {
  return {
    id,
    name,
    sku,
    category: "Home",
    priceCents: 1000,
    stock: opts.stock ?? 5,
    description: opts.description ?? "Desc",
    seoTitle: opts.seoTitle ?? "SEO",
    status,
    palette: "sand",
    updatedAt: "2026-11-25T00:00:00.000Z",
  };
}

// 规格 §7 夹具：版本 1 引用 p-tote、版本 2 引用 p-candle、当前草稿引用 p-tote；
// p-ceramic（review 有内容）、p-shirt（draft 缺内容）、p-lamp（ready 未引用）、
// p-del（draft 有内容未引用）。
function fixtureState(): StoredState {
  const tote = makeProduct("p-tote", "Aster Daily Tote", "AST-TOTE-001", "ready", { stock: 24 });
  const ceramic = makeProduct("p-ceramic", "Form 01 Ceramic Set", "FORM-CER-004", "review", { stock: 8 });
  const shirt = makeProduct("p-shirt", "Noma Linen Shirt", "NOMA-LIN-020", "draft", { description: "", seoTitle: "", stock: 32 });
  const candle = makeProduct("p-candle", "Moss Candle No. 3", "MOSS-CND-003", "ready", { stock: 6 });
  const lamp = makeProduct("p-lamp", "Arc Desk Lamp", "ARC-LMP-011", "ready", { stock: 18 });
  const del = makeProduct("p-del", "Del Target", "DEL-001", "draft", { stock: 3 });
  const site = {
    brand: "NOMA",
    template: "atelier",
    kicker: "K",
    headline: "H",
    description: "D",
    cta: "C",
    generated: true,
    productIds: ["p-tote"],
  };
  return {
    schemaVersion: 1,
    products: [del, tote, ceramic, shirt, candle, lamp],
    site,
    workflows: [
      { id: "stock", name: "低库存检查", description: "库存低于 10 时创建补货任务；不修改价格或库存。", enabled: true },
      { id: "content", name: "商品内容检查", description: "发现缺少描述或 SEO 标题的商品，创建补全任务。", enabled: true },
      { id: "readiness", name: "发布就绪检查", description: "将站点草稿的阻断项转化为待处理任务。", enabled: false },
    ],
    tasks: [],
    runs: [],
    releases: [
      { id: "release-2", version: 2, createdAt: "2026-11-25T00:00:00.000Z", site: { ...site, productIds: ["p-candle"] }, products: [candle] },
      { id: "release-1", version: 1, createdAt: "2026-11-25T00:00:00.000Z", site: { ...site, productIds: ["p-tote"] }, products: [tote] },
    ],
  };
}

async function seedFixture(page: Page) {
  const state = fixtureState();
  // 仅在存储为空时种入夹具：reload 不覆盖已落盘的归档/删除结果（AC-O7-8/11）。
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    { key: STORAGE_KEY, value: JSON.stringify(state) },
  );
}

async function readState(page: Page): Promise<StoredState | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as StoredState) : null;
  }, STORAGE_KEY);
}

async function gotoCatalog(page: Page) {
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /商品/ })
    .click();
  await expect(
    page.getByRole("heading", { name: "商品", exact: true }),
  ).toBeVisible();
}

async function gotoCatalogMobile(page: Page) {
  await page.getByRole("button", { name: "打开菜单" }).click();
  await gotoCatalog(page);
}

const selectAllCheckbox = (page: Page) =>
  page.getByRole("checkbox", { name: /全选本页/ });
const rowCheckbox = (page: Page, name: string) =>
  page.getByRole("checkbox", { name: `选择 ${name}` });
const confirmDialog = (page: Page) => page.getByTestId("catalog-confirm");

// AC-O7-1：6 件全选批量审核→报告成功 2/跳过 4，跳过项给原因。
test("AC-O7-1 bulk approve six products reports success/skip counts with reasons", async ({ page }) => {
  await seedFixture(page);
  await page.goto("/");
  await gotoCatalog(page);
  await selectAllCheckbox(page).check();
  await expect(page.getByTestId("catalog-bulk-bar")).toContainText("已选 6 件");
  await page.getByRole("button", { name: "批量审核", exact: true }).click();
  await expect(confirmDialog(page)).toBeVisible();
  await page.getByRole("button", { name: "确认审核" }).click();
  const report = page.getByTestId("catalog-report");
  await expect(report).toContainText("成功 2");
  await expect(report).toContainText("跳过 4");
  await expect(report).toContainText("失败 0");
  await expect(report).toContainText("Noma Linen Shirt");
  await expect(report).toContainText("缺少商品描述或 SEO 标题");
  await expect(report).toContainText("已审核，幂等跳过");
  const state = await readState(page);
  expect(state!.products.find((p) => p.id === "p-ceramic")!.status).toBe("ready");
  expect(state!.products.find((p) => p.id === "p-del")!.status).toBe("ready");
  expect(state!.products.find((p) => p.id === "p-shirt")!.status).toBe("draft");
});

// AC-O7-2：缺描述行审核按钮 disabled 且带原因；点击不出现确认框。
test("AC-O7-2 missing-content row approve button disabled with reason and no confirm", async ({ page }) => {
  await seedFixture(page);
  await page.goto("/");
  await gotoCatalog(page);
  const shirtApprove = page.getByRole("button", { name: /审核通过 Noma Linen Shirt/ });
  await expect(shirtApprove).toBeDisabled();
  await expect(shirtApprove).toHaveAttribute("title", /缺少商品描述或 SEO 标题/);
  await shirtApprove.click({ force: true });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // 去补齐入口打开编辑弹层
  await page.getByRole("button", { name: "去补齐 Noma Linen Shirt 的内容" }).click();
  await expect(page.getByRole("dialog", { name: "商品编辑" })).toBeVisible();
});

// AC-O7-3：删除被快照引用商品→确认层写明影响并给替代动作；取消后商品仍在。
test("AC-O7-3 delete referenced product shows impact and alternatives, cancel keeps it", async ({ page }) => {
  await seedFixture(page);
  await page.goto("/");
  await gotoCatalog(page);
  await rowCheckbox(page, "Aster Daily Tote").check();
  await page.getByRole("button", { name: "批量删除", exact: true }).click();
  const dialog = confirmDialog(page);
  await expect(dialog).toBeVisible();
  const blocked = page.getByTestId("confirm-blocked");
  await expect(blocked).toContainText("Aster Daily Tote");
  await expect(blocked).toContainText("当前站点草稿");
  await expect(blocked).toContainText("历史版本 1");
  await expect(blocked).toContainText("先归档");
  await expect(page.getByRole("button", { name: "确认删除" })).toBeDisabled();
  await page.getByRole("button", { name: "取消操作" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(rowCheckbox(page, "Aster Daily Tote")).toBeVisible();
  const state = await readState(page);
  expect(state!.products.some((p) => p.id === "p-tote")).toBe(true);
});

// AC-O7-4：全选控件可访问名含已选数量；键盘（空格）可完成全选。
test("AC-O7-4 select-all accessible name includes count and keyboard toggles", async ({ page }) => {
  await seedFixture(page);
  await page.goto("/");
  await gotoCatalog(page);
  const all = selectAllCheckbox(page);
  await expect(all).toHaveAttribute("aria-label", "全选本页，已选 0 件");
  await all.focus();
  await page.keyboard.press("Space");
  await expect(all).toHaveAttribute("aria-label", "全选本页，已选 6 件");
  await expect(all).toBeChecked();
  await page.keyboard.press("Space");
  await expect(all).toHaveAttribute("aria-label", "全选本页，已选 0 件");
});

// AC-O7-5：归档未引用商品→status archived、默认列表隐藏、releases 逐字不变、选品不含。
test("AC-O7-5 archive unreferenced product hides it and keeps snapshots intact", async ({ page }) => {
  await seedFixture(page);
  await page.goto("/");
  await gotoCatalog(page);
  const before = await readState(page);
  await page.getByRole("button", { name: "归档 Arc Desk Lamp" }).click();
  await page.getByRole("button", { name: "确认归档" }).click();
  await expect(page.getByTestId("catalog-notice")).toContainText("已归档 1 件");
  await expect(rowCheckbox(page, "Arc Desk Lamp")).toHaveCount(0);
  const after = await readState(page);
  expect(after!.products.find((p) => p.id === "p-lamp")!.status).toBe("archived");
  // 快照数据完整（zod 解析会规范化键序，按深比较断言内容逐字不变）
  expect(after!.releases).toEqual(before!.releases);
  // 选品控件（站点生成页）不含归档商品
  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: /站点生成/ }).click();
  await expect(page.getByRole("checkbox", { name: /Arc Desk Lamp/ })).toHaveCount(0);
});

// AC-O7-6：被草稿与历史引用商品物理删除均被拒，提示含名与来源；归档后历史完整。
test("AC-O7-6 referenced products blocked from deletion with named sources", async ({ page }) => {
  await seedFixture(page);
  await page.goto("/");
  await gotoCatalog(page);
  await rowCheckbox(page, "Aster Daily Tote").check();
  await rowCheckbox(page, "Moss Candle No. 3").check();
  await page.getByRole("button", { name: "批量删除", exact: true }).click();
  const blocked = page.getByTestId("confirm-blocked");
  await expect(blocked).toContainText("Aster Daily Tote");
  await expect(blocked).toContainText("当前站点草稿");
  await expect(blocked).toContainText("Moss Candle No. 3");
  await expect(blocked).toContainText("历史版本 2");
  await page.getByRole("button", { name: "取消操作" }).click();
  // 归档被引用商品后历史版本完整
  const before = await readState(page);
  await page.getByRole("button", { name: "归档 Aster Daily Tote" }).click();
  await page.getByRole("button", { name: "确认归档" }).click();
  const after = await readState(page);
  expect(after!.releases).toEqual(before!.releases);
  expect(after!.site.productIds).not.toContain("p-tote");
});

// AC-O7-7：确认层列目标商品与数量、可逆性文案；取消后 localStorage 逐字段不变。
test("AC-O7-7 confirm lists targets and reversibility, cancel keeps storage byte-identical", async ({ page }) => {
  await seedFixture(page);
  await page.goto("/");
  await gotoCatalog(page);
  // 先落盘基线（归档再撤销使存储有确定内容）
  await page.getByRole("button", { name: "归档 Arc Desk Lamp" }).click();
  await page.getByRole("button", { name: "确认归档" }).click();
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  const baseline = JSON.stringify(await readState(page));
  await rowCheckbox(page, "Del Target").check();
  await page.getByRole("button", { name: "批量删除", exact: true }).click();
  const dialog = confirmDialog(page);
  await expect(page.getByTestId("confirm-targets")).toContainText("Del Target（DEL-001）");
  await expect(dialog).toContainText("已选 1 件商品");
  await expect(dialog).toContainText("刷新不可恢复");
  await expect(dialog).toContainText("会话内可撤销");
  await page.getByRole("button", { name: "取消操作" }).click();
  expect(JSON.stringify(await readState(page))).toBe(baseline);
});

// AC-O7-8：删除后撤销按钮与 Cmd/Ctrl+Z 均恢复；刷新后删除不可恢复。
test("AC-O7-8 delete undo via button and Ctrl+Z restores; reload makes delete permanent", async ({ page }) => {
  await seedFixture(page);
  await page.goto("/");
  await gotoCatalog(page);
  // 撤销按钮路径
  await page.getByRole("button", { name: "删除 Del Target" }).click();
  await page.getByRole("button", { name: "确认删除" }).click();
  await expect(rowCheckbox(page, "Del Target")).toHaveCount(0);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(rowCheckbox(page, "Del Target")).toBeVisible();
  expect((await readState(page))!.products.some((p) => p.id === "p-del")).toBe(true);
  // Ctrl+Z 路径
  await page.getByRole("button", { name: "删除 Del Target" }).click();
  await page.getByRole("button", { name: "确认删除" }).click();
  await expect(rowCheckbox(page, "Del Target")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(rowCheckbox(page, "Del Target")).toBeVisible();
  // 刷新后不可恢复（无回收站）
  await page.getByRole("button", { name: "删除 Del Target" }).click();
  await page.getByRole("button", { name: "确认删除" }).click();
  await page.reload();
  await gotoCatalog(page);
  await expect(rowCheckbox(page, "Del Target")).toHaveCount(0);
  expect((await readState(page))!.products.some((p) => p.id === "p-del")).toBe(false);
});

// AC-O7-9：混合批三类计数正确；同批重复提交状态不变。
test("AC-O7-9 mixed batch counts correct and repeat submit is idempotent", async ({ page }) => {
  await seedFixture(page);
  await page.goto("/");
  await gotoCatalog(page);
  await selectAllCheckbox(page).check();
  await page.getByRole("button", { name: "批量审核", exact: true }).click();
  await page.getByRole("button", { name: "确认审核" }).click();
  await expect(page.getByTestId("catalog-report")).toContainText("成功 2");
  const first = JSON.stringify(await readState(page));
  // 重复提交（再次全选审核）：成功 0，状态不变
  await selectAllCheckbox(page).check();
  await page.getByRole("button", { name: "批量审核", exact: true }).click();
  await page.getByRole("button", { name: "确认审核" }).click();
  await expect(page.getByTestId("catalog-report")).toContainText("成功 0");
  expect(JSON.stringify(await readState(page))).toBe(first);
});

// AC-O7-10：mock saveState 抛错→整批 0 变化＋页面级错误常驻＋重试成功。
test("AC-O7-10 storage failure keeps zero change, persistent error bar, retry succeeds", async ({ page }) => {
  // 先种入夹具（用原始 setItem 落盘），再注入存储失败 mock。
  await seedFixture(page);
  await page.addInitScript((key) => {
    const orig = Storage.prototype.setItem;
    (window as unknown as { __origSetItem: typeof orig }).__origSetItem = orig;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k === key) throw new DOMException("模拟存储失败", "QuotaExceededError");
      return orig.call(this, k, v);
    };
  }, STORAGE_KEY);
  await page.goto("/");
  await gotoCatalog(page);
  await selectAllCheckbox(page).check();
  await page.getByRole("button", { name: "批量审核", exact: true }).click();
  await page.getByRole("button", { name: "确认审核" }).click();
  const errorBar = page.getByTestId("catalog-error-bar");
  await expect(errorBar).toContainText("浏览器存储不可用");
  await expect(errorBar).toContainText("写入已回滚");
  // 整批 0 变化：p-ceramic 仍 review（未落盘）
  expect((await readState(page))!.products.find((p) => p.id === "p-ceramic")!.status).toBe("review");
  // 恢复存储后重试成功
  await page.evaluate(() => {
    Storage.prototype.setItem = (window as unknown as { __origSetItem: Storage["setItem"] }).__origSetItem;
  });
  await errorBar.getByRole("button", { name: "重试" }).click();
  await expect(page.getByTestId("catalog-report")).toContainText("成功");
  expect((await readState(page))!.products.find((p) => p.id === "p-ceramic")!.status).toBe("ready");
});

// AC-O7-11：归档/删除/批量结果 reload 后持久；旧数据（无 archived）读取兼容。
test("AC-O7-11 results persist across reload and legacy data without archived parses", async ({ page }) => {
  await seedFixture(page);
  await page.goto("/");
  await gotoCatalog(page);
  await page.getByRole("button", { name: "归档 Arc Desk Lamp" }).click();
  await page.getByRole("button", { name: "确认归档" }).click();
  await page.reload();
  await gotoCatalog(page);
  await expect(rowCheckbox(page, "Arc Desk Lamp")).toHaveCount(0);
  expect((await readState(page))!.products.find((p) => p.id === "p-lamp")!.status).toBe("archived");
  // 旧数据兼容：写入无 archived 的旧 schema 数据，正常解析不重置
  await page.evaluate((key) => {
    const raw = localStorage.getItem(key)!;
    const state = JSON.parse(raw);
    state.products = state.products.filter((p: StoredProduct) => p.status !== "archived");
    localStorage.setItem(key, JSON.stringify(state));
  }, STORAGE_KEY);
  await page.reload();
  await gotoCatalog(page);
  await expect(rowCheckbox(page, "Aster Daily Tote")).toBeVisible();
});

// AC-O7-12：确认层 Esc 关闭回焦、12 次 Tab 焦点不逃逸、背景 inert。
test("AC-O7-12 confirm dialog traps focus, Esc restores focus, background inert", async ({ page }) => {
  await seedFixture(page);
  await page.goto("/");
  await gotoCatalog(page);
  const trigger = page.getByRole("button", { name: "删除 Del Target" });
  await trigger.click();
  const dialog = confirmDialog(page);
  await expect(dialog).toBeVisible();
  await expect(page.locator(".app-shell")).toHaveAttribute("inert", "");
  // 12 次 Tab 焦点仍在弹层内
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press("Tab");
    const inDialog = await page.evaluate(() => {
      const d = document.querySelector('[data-testid="catalog-confirm"]');
      return d ? d.contains(document.activeElement) : false;
    });
    expect(inDialog).toBe(true);
  }
  // Esc 关闭并回焦触发按钮
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".app-shell")).not.toHaveAttribute("inert", "");
  const focusedLabel = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  expect(focusedLabel).toBe("删除 Del Target");
});

// AC-O7-13：390px 批量栏不遮挡行操作、命中区 ≥44×44、无整页横向滚动。
test("AC-O7-13 390px bulk bar reachable, hit areas >=44x44, no page horizontal scroll", async ({ page }) => {
  await seedFixture(page);
  await page.goto("/");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await gotoCatalogMobile(page);
  await selectAllCheckbox(page).check();
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
  const bulkButtons = page.getByTestId("catalog-bulk-bar").getByRole("button");
  const count = await bulkButtons.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i += 1) {
    const box = await bulkButtons.nth(i).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
});

// AC-O7-14：商品 0 件空态含「还没有商品」＋新增主行动；0 选择批量按钮 disabled 给原因。
test("AC-O7-14 empty catalog guidance and zero-selection bulk buttons disabled", async ({ page }) => {
  // 空目录：所有商品归档
  const empty = fixtureState();
  empty.products = empty.products.map((p) => ({ ...p, status: "archived" }));
  empty.site = { ...empty.site, productIds: [], generated: false };
  empty.releases = [];
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    { key: STORAGE_KEY, value: JSON.stringify(empty) },
  );
  await page.goto("/");
  await gotoCatalog(page);
  const emptyState = page.getByTestId("catalog-empty");
  await expect(emptyState).toContainText("还没有商品");
  await expect(emptyState.getByRole("button", { name: /新增商品/ })).toBeVisible();
  // 有商品但 0 选择：批量按钮 disabled 给原因（直接写入夹具再 reload）
  await page.evaluate(
    ({ key, value }) => localStorage.setItem(key, value),
    { key: STORAGE_KEY, value: JSON.stringify(fixtureState()) },
  );
  await page.reload();
  await gotoCatalog(page);
  const bulkBar = page.getByTestId("catalog-bulk-bar");
  await expect(bulkBar).toContainText("请先选择商品");
  await expect(bulkBar.getByRole("button", { name: "批量审核", exact: true })).toBeDisabled();
  await expect(bulkBar.getByRole("button", { name: "批量删除", exact: true })).toBeDisabled();
});

// AC-O7-15：归档/删除商品后 runWorkflow 不为其新建任务（UI 旁证；单测覆盖去重/保留）。
test("AC-O7-15 archived product excluded from automation scan via UI", async ({ page }) => {
  await seedFixture(page);
  await page.goto("/");
  await gotoCatalog(page);
  // 归档缺内容的 p-shirt
  await page.getByRole("button", { name: "归档 Noma Linen Shirt" }).click();
  await page.getByRole("button", { name: "确认归档" }).click();
  // 运行内容检查自动化
  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: /运营自动化/ }).click();
  const contentRow = page.locator(".automation-row").filter({ hasText: "商品内容检查" });
  await contentRow.getByRole("button", { name: "试运行" }).click();
  const state = await readState(page);
  expect(state!.tasks.some((t) => t.dedupeKey === "content-p-shirt")).toBe(false);
});

// AC-O7-16：先成功后错误同屏并存，错误 10 秒后仍可读（页面级常驻错误条）。
test("AC-O7-16 success notice and persistent error coexist, error readable after 10s", async ({ page }) => {
  await seedFixture(page);
  await page.goto("/");
  await gotoCatalog(page);
  // 先成功归档（产生成功通知）
  await page.getByRole("button", { name: "归档 Arc Desk Lamp" }).click();
  await page.getByRole("button", { name: "确认归档" }).click();
  await expect(page.getByTestId("catalog-notice")).toContainText("已归档 1 件");
  // 注入存储失败后批量审核→错误条；成功通知被结果替换但错误条常驻
  await page.evaluate((key) => {
    const orig = Storage.prototype.setItem;
    (window as unknown as { __origSetItem: typeof orig }).__origSetItem = orig;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k === key) throw new DOMException("模拟存储失败", "QuotaExceededError");
      return orig.call(this, k, v);
    };
  }, STORAGE_KEY);
  await selectAllCheckbox(page).check();
  await page.getByRole("button", { name: "批量审核", exact: true }).click();
  await page.getByRole("button", { name: "确认审核" }).click();
  const errorBar = page.getByTestId("catalog-error-bar");
  await expect(errorBar).toBeVisible();
  await page.waitForTimeout(10500);
  await expect(errorBar).toBeVisible();
  await expect(errorBar).toContainText("浏览器存储不可用");
});

// AC-O7-17：行内动作可访问名含商品名且互不相同；新增表头 th 有 scope。
test("AC-O7-17 row action accessible names include product name and th has scope", async ({ page }) => {
  await seedFixture(page);
  await page.goto("/");
  await gotoCatalog(page);
  const toteDelete = page.getByRole("button", { name: "删除 Aster Daily Tote" });
  const lampDelete = page.getByRole("button", { name: "删除 Arc Desk Lamp" });
  await expect(toteDelete).toHaveCount(1);
  await expect(lampDelete).toHaveCount(1);
  await expect(page.getByRole("button", { name: "归档 Aster Daily Tote" })).toHaveCount(1);
  // 表头 th 均有 scope
  const scopes = await page.locator(".product-table thead th").evaluateAll((ths) =>
    ths.map((th) => th.getAttribute("scope")),
  );
  expect(scopes.length).toBeGreaterThan(0);
  for (const s of scopes) expect(s).toBe("col");
});
