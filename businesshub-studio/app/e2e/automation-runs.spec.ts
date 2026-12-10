// O6 本地自动化运行记录与重试反馈（任务 #38）
// 规格：docs/businesshub-o6-automation-runbook.md §8 AC-O6-1…12。
// 领域层幂等/done 协同/防御捕获由 src/domain/automationRuns.test.ts 单测覆盖；
// 本文件覆盖 UI 计数、时间、跳转筛选、旧数据回退、存储上限展示、失败注入与重试、窄屏与可访问性。
import { test, expect, type Page } from "@playwright/test";

const STORAGE_KEY = "businesshub-studio:v1";

type StoredState = {
  tasks: Array<{ id: string; dedupeKey?: string }>;
  runs: Array<{
    id: string;
    workflowId: string;
    title: string;
    createdAt: string;
    createdTasks: number;
    status?: string;
    taskIds?: string[];
  }>;
};

async function readState(page: Page): Promise<StoredState | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as StoredState) : null;
  }, STORAGE_KEY);
}

async function gotoAutomations(page: Page) {
  // 窄屏下主导航收进菜单（与 csv-import/dashboard-metrics 同一约定）。
  const menu = page.getByRole("button", { name: "打开菜单" });
  if (await menu.isVisible().catch(() => false)) await menu.click();
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /运营自动化/ })
    .click();
  await expect(
    page.getByRole("heading", { name: "运营自动化", exact: true }),
  ).toBeVisible();
}

function ruleRow(page: Page, name: string) {
  return page.locator(".automation-row").filter({
    has: page.locator(`.automation-copy strong:text-is("${name}")`),
  });
}

async function runRule(page: Page, name: string) {
  await ruleRow(page, name).getByRole("button", { name: "试运行" }).click();
}

// 用一条真实运行把种子状态写入 localStorage，便于随后改写 runs 注入夹具。
async function materialize(page: Page) {
  await page.goto("/");
  await gotoAutomations(page);
  await runRule(page, "低库存检查");
  await expect(page.locator(".run-row")).toHaveCount(1);
}

test("AC-O6-5/1：三类规则数量与重复运行文案（F1/F2/F3/F4）", async ({
  page,
}) => {
  await page.goto("/");
  await gotoAutomations(page);
  await expect(page.locator(".page-header p")).toContainText(
    "手动试运行即实际执行，将创建任务",
  );

  await runRule(page, "低库存检查");
  const first = page.locator(".run-row").first();
  await expect(first).toContainText("新建 2 项任务");
  await expect(first).toContainText("扫描 5");
  await expect(first).toContainText("新建 2");
  await expect(first).toContainText("跳过 0");
  await expect(first).toContainText("失败 0");

  await runRule(page, "低库存检查");
  await expect(page.locator(".run-row").first()).toContainText(
    "无需处理，未新建任务",
  );
  await expect(page.locator(".run-row").first()).toContainText("跳过 2");
  await expect(page.locator(".run-row")).toHaveCount(2);

  await runRule(page, "商品内容检查");
  await expect(page.locator(".run-row").first()).toContainText("新建 1 项任务");

  await ruleRow(page, "发布就绪检查")
    .getByRole("button", { name: "启用" })
    .click();
  await runRule(page, "发布就绪检查");
  await expect(page.locator(".run-row").first()).toContainText("新建 1 项任务");

  const stored = await readState(page);
  expect(stored?.tasks).toHaveLength(7); // 种子 3 + stock 2 + content 1 + readiness 1
});

test("AC-O6-2/9：记录含时间与四类计数，time/datetime 带时区、tooltip 绝对时间", async ({
  page,
}) => {
  await page.goto("/");
  await gotoAutomations(page);
  await runRule(page, "低库存检查");
  const row = page.locator(".run-row").first();
  const time = row.locator("time");
  await expect(time).toHaveAttribute(
    "datetime",
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/,
  );
  await expect(time).toHaveText(/^(刚刚|\d{2}:\d{2})$/);
  const tooltip = await time.getAttribute("title");
  expect(tooltip).toBeTruthy();
  expect(tooltip).toMatch(/\d{4}/);
  for (const label of ["扫描", "新建", "跳过", "失败"]) {
    await expect(row.locator(".run-counts")).toContainText(label);
  }
});

test("AC-O6-3：查看生成的任务跳转并按来源筛选，卡片数等于新建数", async ({
  page,
}) => {
  await page.goto("/");
  await gotoAutomations(page);
  await runRule(page, "低库存检查");
  const expand = page.locator(".run-row").first().locator(".run-expand");
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await expand.click();
  await expect(expand).toHaveAttribute("aria-expanded", "true");
  await page
    .getByRole("button", { name: "查看生成的 2 项任务" })
    .click();
  await expect(
    page.getByRole("heading", { name: "任务", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".board-filter-banner")).toContainText(
    "筛选：运行「低库存检查」生成的 2 项任务",
  );
  await expect(page.locator(".kanban-task")).toHaveCount(2);
  await page.getByRole("button", { name: "清除筛选" }).click();
  await expect(page.locator(".board-filter-banner")).toHaveCount(0);
  await expect(page.locator(".kanban-task")).toHaveCount(5);
});

test("AC-O6-6：暂停后试运行按钮禁用", async ({ page }) => {
  await page.goto("/");
  await gotoAutomations(page);
  await ruleRow(page, "低库存检查")
    .getByRole("button", { name: "暂停" })
    .click();
  await expect(
    ruleRow(page, "低库存检查").getByRole("button", { name: "试运行" }),
  ).toBeDisabled();
});

test("AC-O6-10：规则展示阈值与执行判定同源（当前 10）", async ({ page }) => {
  await page.goto("/");
  await gotoAutomations(page);
  await expect(ruleRow(page, "低库存检查")).toContainText("库存低于 10");
  await runRule(page, "低库存检查");
  await page.locator(".run-row").first().locator(".run-expand").click();
  await expect(page.locator(".run-detail").first()).toContainText(
    "库存 < 10",
  );
});

test("AC-O6-7：旧记录缺字段回退「—」、按成功展示、无任务跳转入口", async ({
  page,
}) => {
  await materialize(page);
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key)!);
    state.runs = [
      {
        id: "old-run-1",
        workflowId: "stock",
        title: "低库存检查",
        createdAt: new Date(Date.now() - 3600_000).toISOString(),
        createdTasks: 2,
      },
    ];
    localStorage.setItem(key, JSON.stringify(state));
  }, STORAGE_KEY);
  await page.reload();
  await gotoAutomations(page);
  const row = page.locator(".run-row").first();
  await expect(row).toContainText("新建 2 项任务");
  await expect(row.locator(".run-counts")).toContainText("扫描 —");
  await expect(row.locator(".run-counts")).toContainText("跳过 —");
  await expect(row.locator(".run-counts")).toContainText("失败 —");
  await expect(row.locator("time")).toHaveText(/^\d{2}:\d{2}$/);
  await row.locator(".run-expand").click();
  const detail = page.locator(".run-detail").first();
  await expect(detail).toContainText("成功");
  await expect(detail).toContainText("结束—");
  await expect(
    detail.getByRole("button", { name: /查看生成的/ }),
  ).toHaveCount(0);
  await expect(detail.getByRole("button", { name: "重试" })).toHaveCount(0);
});

test("AC-O6-8：列表只显示最近 12 条并给出说明", async ({ page }) => {
  await materialize(page);
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key)!);
    state.runs = Array.from({ length: 13 }, (_, i) => ({
      id: `old-${i}`,
      workflowId: "stock",
      title: "低库存检查",
      createdAt: new Date(Date.now() - (i + 1) * 3600_000).toISOString(),
      createdTasks: 0,
    }));
    localStorage.setItem(key, JSON.stringify(state));
  }, STORAGE_KEY);
  await page.reload();
  await gotoAutomations(page);
  await expect(page.locator(".run-row")).toHaveCount(12);
  await expect(page.locator(".run-limit-note")).toContainText(
    "仅显示最近 12 条",
  );
  await expect(page.locator(".run-limit-note")).toContainText(
    "本地保留最近 50 条",
  );
});

test("AC-O6-4/11：存储失败 → 错误条与 failed 记录，重试生成新 runId 且任务不重复增长（F6）", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (
        (window as unknown as { __failStorage?: boolean }).__failStorage &&
        key === "businesshub-studio:v1"
      ) {
        throw new DOMException("quota exceeded", "QuotaExceededError");
      }
      return original.call(this, key, value);
    };
  });
  await page.goto("/");
  await gotoAutomations(page);
  await page.evaluate(() => {
    (window as unknown as { __failStorage?: boolean }).__failStorage = true;
  });
  await runRule(page, "低库存检查");
  const bar = page.locator(".run-error-bar");
  await expect(bar).toBeVisible();
  await expect(bar).toContainText("自动化运行失败");
  await expect(bar).toContainText("浏览器存储不可用");
  await expect(page.locator(".run-failed-badge").first()).toBeVisible();
  // 0 任务写入：全新上下文＋存储被阻断，localStorage 从未被写入（比「仍是种子」更强）。
  expect(await readState(page)).toBeNull();

  await page.evaluate(() => {
    (window as unknown as { __failStorage?: boolean }).__failStorage = false;
  });
  await bar.getByRole("button", { name: "重试" }).click();
  await expect(bar).toHaveCount(0);
  const stored = await readState(page);
  expect(stored?.tasks).toHaveLength(5);
  expect(stored?.runs).toHaveLength(2);
  expect(stored?.runs[0].status).toBe("success");
  expect(stored?.runs[1].status).toBe("failed");
  expect(stored?.runs[0].id).not.toBe(stored?.runs[1].id);

  // 从旧失败记录详情再次重试：活跃同键任务去重，任务数不重复增长。
  const failedRow = page.locator(".run-row").nth(1);
  await failedRow.locator(".run-expand").click();
  await expect(failedRow.locator(".run-detail")).toContainText(
    "浏览器存储不可用",
  );
  await failedRow
    .locator(".run-detail")
    .getByRole("button", { name: "重试" })
    .click();
  await expect(page.locator(".run-row").first()).toContainText(
    "无需处理，未新建任务",
  );
  const after = await readState(page);
  expect(after?.tasks).toHaveLength(5);
  expect(after?.runs).toHaveLength(3);
});

test("AC-O6-12：390px 下时间与计数不重叠，展开按钮有 aria-expanded", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await gotoAutomations(page);
  await runRule(page, "低库存检查");
  const row = page.locator(".run-row").first();
  const expand = row.locator(".run-expand");
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await expand.click();
  await expect(expand).toHaveAttribute("aria-expanded", "true");
  const timeBox = await row.locator("time").boundingBox();
  const countsBox = await row.locator(".run-counts").boundingBox();
  const rowBox = await row.boundingBox();
  expect(timeBox && countsBox && rowBox).toBeTruthy();
  if (timeBox && countsBox && rowBox) {
    const overlap = !(
      timeBox.x + timeBox.width <= countsBox.x ||
      countsBox.x + countsBox.width <= timeBox.x ||
      timeBox.y + timeBox.height <= countsBox.y ||
      countsBox.y + countsBox.height <= timeBox.y
    );
    expect(overlap).toBe(false);
    expect(rowBox.width).toBeLessThanOrEqual(390);
  }
});

test("空态：暂无记录文案与运行行动入口", async ({ page }) => {
  await page.goto("/");
  await gotoAutomations(page);
  await expect(page.locator(".run-empty")).toContainText(
    "暂无运行记录运行一个已启用流程开始巡检",
  );
  await page
    .getByRole("button", { name: "运行「低库存检查」" })
    .click();
  await expect(page.locator(".run-row")).toHaveCount(1);
  await expect(page.locator(".run-empty")).toHaveCount(0);
});