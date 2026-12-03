// O4 任务板手动建任务与状态流转（任务 #19）
// 规格：docs/businesshub-o4-collaboration-spec.md §8 AC-O4-1…14。
// AC-O4-12（手动无 dedupeKey、自动化 source/dedupeKey 编辑不变）由
// src/domain/taskBoard.test.ts 单测覆盖，本文件在 AC-1/AC-11 中做存储层旁证。
import { test, expect, type Page } from "@playwright/test";

const STORAGE_KEY = "businesshub-studio:v1";

type StoredTask = {
  id: string;
  title: string;
  source: string;
  state: "todo" | "doing" | "done";
  priority: string;
  dedupeKey?: string;
  assignee?: string;
  dueAt?: string;
  description?: string;
};

async function readTasks(page: Page): Promise<StoredTask[]> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw).tasks as StoredTask[]) : [];
  }, STORAGE_KEY);
}

async function gotoBoard(page: Page) {
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /任务/ })
    .click();
  await expect(
    page.getByRole("heading", { name: "任务", exact: true }),
  ).toBeVisible();
}

function column(page: Page, label: "待处理" | "进行中" | "已完成") {
  return page.locator(".kanban-column").filter({
    has: page.locator(`.kanban-column-head strong:text-is("${label}")`),
  });
}

function card(page: Page, label: "待处理" | "进行中" | "已完成", title: string) {
  return column(page, label).locator(".kanban-task").filter({ hasText: title });
}

async function openCreateModal(page: Page) {
  await page.getByRole("button", { name: "新建任务", exact: true }).first().click();
  await expect(page.getByRole("dialog", { name: "新建任务" })).toBeVisible();
}

// 应用启动只读存储不写盘；先做一次真实「推进＋撤销」把当前状态落盘，
// 作为撤销前后 JSON 对比的基线（F6）。
async function materializeStorage(page: Page) {
  await page
    .getByRole("button", { name: "推进任务：审核 Form 01 商品描述" })
    .click();
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(card(page, "待处理", "审核 Form 01 商品描述")).toHaveCount(1);
}

// AC-O4-1＋AC-O4-10（双击）：空标题拦截聚焦；填好创建进待处理；双击只产生一条。
test("AC-O4-1/10 create task validates empty title and double-click creates once", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await gotoBoard(page);
  await expect(column(page, "待处理").locator(".kanban-task")).toHaveCount(1);
  await openCreateModal(page);
  await page.getByRole("button", { name: "创建任务" }).click();
  await expect(page.getByText("请填写任务标题")).toBeVisible();
  await expect(page.getByLabel("任务标题")).toBeFocused();
  await expect(page.getByLabel("任务标题")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.getByRole("dialog", { name: "新建任务" })).toBeVisible();
  await page.getByLabel("任务标题").fill("联系供应商补货");
  await page.getByLabel("负责人（本地标注）").fill("Miko");
  await page.getByLabel("截止时间").fill("2026-12-01 18:00");
  // 双击提交：同一提交动作只执行一次。
  const box = await page.getByRole("button", { name: "创建任务" }).boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await expect(page.getByRole("dialog", { name: "新建任务" })).toHaveCount(0);
  await expect(card(page, "待处理", "联系供应商补货")).toHaveCount(1);
  await expect(column(page, "待处理").locator(".kanban-task")).toHaveCount(2);
  const tasks = await readTasks(page);
  expect(tasks).toHaveLength(4);
  const created = tasks.filter((t) => t.title === "联系供应商补货");
  expect(created).toHaveLength(1);
  expect(created[0].source).toBe("手动创建");
  expect(created[0].state).toBe("todo");
  expect(created[0].dedupeKey).toBeUndefined();
  expect(created[0].assignee).toBe("Miko");
  expect(created[0].dueAt).toBe(new Date("2026-12-01 18:00").toISOString());
  expect(errors).toEqual([]);
});

// AC-O4-10（回车连击）：表单内连续 Enter 只产生一条。
test("AC-O4-10 repeated Enter submits only once", async ({ page }) => {
  await page.goto("/");
  await gotoBoard(page);
  await openCreateModal(page);
  await page.getByLabel("任务标题").fill("重复提交测试");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  // 浮层关闭后焦点回到触发按钮，第二次 Enter 可能合法地重新打开浮层；
  // 断言核心是同一提交动作只创建一条任务。
  if (await page.getByRole("dialog", { name: "新建任务" }).count()) {
    await page.keyboard.press("Escape");
  }
  await expect(page.getByRole("dialog", { name: "新建任务" })).toHaveCount(0);
  const tasks = await readTasks(page);
  expect(tasks.filter((t) => t.title === "重复提交测试")).toHaveLength(1);
  await expect(column(page, "待处理").locator(".kanban-task")).toHaveCount(2);
});

// AC-O4-2＋F6：done→todo 仅显式重开；撤销 toast 恢复原列，存储 JSON 逐字段一致。
test("AC-O4-2 reopen is explicit and undo restores exact task JSON", async ({
  page,
}) => {
  await page.goto("/");
  await gotoBoard(page);
  await materializeStorage(page);
  const before = await readTasks(page);
  await expect(card(page, "已完成", "整理首批商品分类")).toHaveCount(1);
  await page
    .getByRole("button", { name: "重开任务：整理首批商品分类" })
    .click();
  await expect(card(page, "待处理", "整理首批商品分类")).toHaveCount(1);
  await expect(page.locator(".toast")).toContainText("任务已重开");
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(card(page, "已完成", "整理首批商品分类")).toHaveCount(1);
  await expect(column(page, "待处理").locator(".kanban-task")).toHaveCount(1);
  const after = await readTasks(page);
  expect(after).toEqual(before);
});

// AC-O4-3：浮层首字段聚焦、连续 12 次 Tab 焦点环闭、Esc 关闭回焦触发按钮。
test("AC-O4-3 modal traps focus, Esc closes and returns focus to trigger", async ({
  page,
}) => {
  await page.goto("/");
  await gotoBoard(page);
  await openCreateModal(page);
  await expect(page.getByLabel("任务标题")).toBeFocused();
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press("Tab");
    const inside = await page.evaluate(
      () =>
        document.activeElement?.closest('[role="dialog"]') !== null &&
        document.activeElement?.closest('[role="dialog"]') !== undefined,
    );
    expect(inside).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "新建任务" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "新建任务", exact: true }).first(),
  ).toBeFocused();
});

// AC-O4-4＋AC-O4-9：可访问名含状态与动作；Enter 推进有播报；done/普通点击无隐式循环。
test("AC-O4-4/9 card aria-label, Enter advance announces, no implicit cycling", async ({
  page,
}) => {
  await page.goto("/");
  await gotoBoard(page);
  const todoCard = card(page, "待处理", "审核 Form 01 商品描述");
  await expect(todoCard).toHaveAttribute(
    "aria-label",
    "审核 Form 01 商品描述，当前待处理，按 Enter 推进到进行中",
  );
  // 普通点击卡片本体不推进（隐式循环＝0）。
  await todoCard.click();
  await expect(card(page, "待处理", "审核 Form 01 商品描述")).toHaveCount(1);
  await todoCard.focus();
  await page.keyboard.press("Enter");
  await expect(card(page, "进行中", "审核 Form 01 商品描述")).toHaveCount(1);
  await expect(page.locator(".toast")).toContainText("任务已推进到「进行中」");
  // done 终态：普通点击与 Enter 均不改变。
  const doneCard = card(page, "已完成", "整理首批商品分类");
  await doneCard.click();
  await doneCard.focus();
  await page.keyboard.press("Enter");
  await expect(card(page, "已完成", "整理首批商品分类")).toHaveCount(1);
  await expect(column(page, "已完成").locator(".kanban-task")).toHaveCount(1);
  await expect(column(page, "待处理").locator(".kanban-task")).toHaveCount(0);
});

// AC-O4-5：151 字符标题拦截，中文文案，保留输入不关浮层。
test("AC-O4-5 overlong title blocked with Chinese message and kept input", async ({
  page,
}) => {
  await page.goto("/");
  await gotoBoard(page);
  await materializeStorage(page);
  await openCreateModal(page);
  const longTitle = "长".repeat(151);
  await page.getByLabel("任务标题").fill(longTitle);
  await page.getByRole("button", { name: "创建任务" }).click();
  await expect(page.getByText("标题最多 150 个字符")).toBeVisible();
  await expect(page.getByLabel("任务标题")).toHaveValue(longTitle);
  await expect(page.getByRole("dialog", { name: "新建任务" })).toBeVisible();
  expect(await readTasks(page)).toHaveLength(3);
});

// AC-O4-6：非法截止字段级中文报错；合法截止刷新后保留。
test("AC-O4-6 invalid dueAt blocked inline, valid dueAt survives reload", async ({
  page,
}) => {
  await page.goto("/");
  await gotoBoard(page);
  await openCreateModal(page);
  await page.getByLabel("任务标题").fill("截止时间测试任务");
  await page.getByLabel("截止时间").fill("not-a-date");
  await page.getByRole("button", { name: "创建任务" }).click();
  await expect(page.getByText("截止时间格式非法")).toBeVisible();
  await expect(page.getByLabel("截止时间")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.getByRole("dialog", { name: "新建任务" })).toBeVisible();
  await page.getByLabel("截止时间").fill("2026-12-01 18:00");
  await page.getByRole("button", { name: "创建任务" }).click();
  await expect(card(page, "待处理", "截止时间测试任务")).toContainText("截止：");
  await page.reload();
  await gotoBoard(page);
  await expect(card(page, "待处理", "截止时间测试任务")).toContainText("截止：");
  const tasks = await readTasks(page);
  const created = tasks.find((t) => t.title === "截止时间测试任务");
  expect(created?.dueAt).toBe(new Date("2026-12-01 18:00").toISOString());
});

// AC-O4-7＋F6：负责人变更播报＋可撤销；撤销后存储 JSON 逐字段一致。
test("AC-O4-7 assignee change announces and undo restores exact JSON", async ({
  page,
}) => {
  await page.goto("/");
  await gotoBoard(page);
  await materializeStorage(page);
  const before = await readTasks(page);
  await expect(card(page, "待处理", "审核 Form 01 商品描述")).toContainText(
    "负责人：未指派",
  );
  await page
    .getByRole("button", { name: "编辑任务：审核 Form 01 商品描述" })
    .click();
  await expect(page.getByRole("dialog", { name: "编辑任务" })).toBeVisible();
  await page.getByLabel("负责人（本地标注）").fill("Miko");
  await page.getByRole("button", { name: "保存修改" }).click();
  await expect(page.locator(".toast")).toContainText("负责人已改为 Miko");
  await expect(card(page, "待处理", "审核 Form 01 商品描述")).toContainText(
    "负责人：Miko",
  );
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(card(page, "待处理", "审核 Form 01 商品描述")).toContainText(
    "负责人：未指派",
  );
  expect(await readTasks(page)).toEqual(before);
});

// AC-O4-8：Cmd/Ctrl+Z 撤销最近一次可逆任务操作。
test("AC-O4-8 Ctrl+Z and Meta+Z undo the latest task transition", async ({
  page,
}) => {
  await page.goto("/");
  await gotoBoard(page);
  await page
    .getByRole("button", { name: "推进任务：审核 Form 01 商品描述" })
    .click();
  await expect(card(page, "进行中", "审核 Form 01 商品描述")).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(card(page, "待处理", "审核 Form 01 商品描述")).toHaveCount(1);
  await expect(page.locator(".toast")).toContainText("已撤销");
  await page
    .getByRole("button", { name: "推进任务：审核 Form 01 商品描述" })
    .click();
  await expect(card(page, "进行中", "审核 Form 01 商品描述")).toHaveCount(1);
  await page.keyboard.press("Meta+z");
  await expect(card(page, "待处理", "审核 Form 01 商品描述")).toHaveCount(1);
});

// AC-O4-11＋F5：自动化任务 done→重开→再跑同键自动化，同 dedupeKey 任务数恒为 1。
test("AC-O4-11 reopened automation task is not duplicated by next run", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /运营自动化/ })
    .click();
  await page.getByRole("button", { name: "试运行" }).first().click();
  await gotoBoard(page);
  const title = "补货：Form 01 Ceramic Set";
  await expect(card(page, "待处理", title)).toHaveCount(1);
  await page.getByRole("button", { name: `推进任务：${title}` }).click();
  await page.getByRole("button", { name: `推进任务：${title}` }).click();
  await expect(card(page, "已完成", title)).toHaveCount(1);
  await page.getByRole("button", { name: `重开任务：${title}` }).click();
  await expect(card(page, "待处理", title)).toHaveCount(1);
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /运营自动化/ })
    .click();
  await page.getByRole("button", { name: "试运行" }).first().click();
  await gotoBoard(page);
  const tasks = await readTasks(page);
  const sameKey = tasks.filter((t) => t.dedupeKey === "stock-p-ceramic");
  expect(sameKey).toHaveLength(1);
  expect(sameKey[0].state).toBe("todo");
  expect(sameKey[0].source).toBe("低库存检查");
});

// AC-O4-13：空列文案＋新建入口；390px 单列纵向堆叠、列头吸顶、动作按钮 ≥44×44。
test("AC-O4-13 empty column guidance and 390px stacked sticky layout", async ({
  page,
}) => {
  await page.goto("/");
  await gotoBoard(page);
  // 清空待处理列：种子 todo 任务推进两次。
  const title = "审核 Form 01 商品描述";
  await page.getByRole("button", { name: `推进任务：${title}` }).click();
  await page.getByRole("button", { name: `推进任务：${title}` }).click();
  await expect(column(page, "待处理")).toContainText("暂无待处理任务");
  await expect(
    column(page, "待处理").getByRole("button", { name: "新建任务（待处理列）" }),
  ).toBeVisible();
  // 390px：单列纵向堆叠。
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.getByRole("button", { name: "打开菜单" }).click();
  await gotoBoard(page);
  const columns = page.locator(".kanban-column");
  await expect(columns).toHaveCount(3);
  const boxes = [];
  for (let i = 0; i < 3; i += 1) {
    const box = await columns.nth(i).boundingBox();
    expect(box).not.toBeNull();
    boxes.push(box!);
  }
  expect(Math.abs(boxes[0].x - boxes[1].x)).toBeLessThan(2);
  expect(Math.abs(boxes[1].x - boxes[2].x)).toBeLessThan(2);
  expect(boxes[1].y).toBeGreaterThan(boxes[0].y + boxes[0].height - 2);
  expect(boxes[2].y).toBeGreaterThan(boxes[1].y + boxes[1].height - 2);
  // M-13: the migrated empty-column create action stays a >=44x44 target at 390px.
  const addBox = await column(page, "待处理")
    .getByRole("button", { name: "新建任务（待处理列）" })
    .boundingBox();
  expect(addBox).not.toBeNull();
  expect(addBox!.width).toBeGreaterThanOrEqual(44);
  expect(addBox!.height).toBeGreaterThanOrEqual(44);
  // 动作按钮触控尺寸 ≥44×44。
  const actions = page.locator(".kanban-action");
  const actionCount = await actions.count();
  expect(actionCount).toBeGreaterThan(0);
  for (let i = 0; i < actionCount; i += 1) {
    const box = await actions.nth(i).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
  // 列头吸顶：加长待处理列后滚动到进行中列，待处理列头仍吸附在视口顶部。
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key)!);
    const base = state.tasks[0];
    for (let i = 0; i < 10; i += 1) {
      state.tasks.push({
        ...base,
        id: `filler-${i}`,
        title: `填充任务 ${i}`,
        state: "todo",
      });
    }
    localStorage.setItem(key, JSON.stringify(state));
  }, STORAGE_KEY);
  await page.reload();
  await page.getByRole("button", { name: "打开菜单" }).click();
  await gotoBoard(page);
  await columns.nth(1).scrollIntoViewIfNeeded();
  const headBox = await page.locator(".kanban-column-head").first().boundingBox();
  expect(headBox).not.toBeNull();
  expect(headBox!.y).toBeGreaterThanOrEqual(0);
  expect(headBox!.y).toBeLessThan(60);
});

// AC-O4-14：存储失败→错误可见、任务数不变、不静默丢失。
test("AC-O4-14 storage failure surfaces error and keeps task count", async ({
  page,
}) => {
  await page.addInitScript((key) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k === key)
        throw new DOMException("模拟存储失败", "QuotaExceededError");
      return original.call(this, k, v);
    };
  }, STORAGE_KEY);
  await page.goto("/");
  await gotoBoard(page);
  await expect(column(page, "待处理").locator(".kanban-task")).toHaveCount(1);
  await openCreateModal(page);
  await page.getByLabel("任务标题").fill("存储失败测试任务");
  await page.getByRole("button", { name: "创建任务" }).click();
  await expect(page.locator(".toast")).toContainText("浏览器存储不可用");
  await expect(page.locator(".toast")).toContainText("写入已回滚");
  await expect(column(page, "待处理").locator(".kanban-task")).toHaveCount(1);
  await expect(page.getByText("存储失败测试任务")).toHaveCount(0);
  expect(await readTasks(page)).toHaveLength(0); // 从未成功写入，存储仍为空
});
