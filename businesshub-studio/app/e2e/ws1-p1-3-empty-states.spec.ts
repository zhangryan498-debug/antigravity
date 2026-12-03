import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createSeed } from "../src/domain/seed";

// WS1 slice 10b (P1-3 copy addendum): every one of the 9 empty states renders
// the accepted slice-10-copy/copy.md text (SHA-256 0235F7EC…32A2) through the
// shared <EmptyState>. Title (strong.empty-state-title), the single guidance
// <p> and the primary action label are each compared byte for byte (UTF-8);
// #2 and #9 are passive logs with zero buttons. Non-compact main cards/tables
// (#3, #4, #6, #7) carry the 40×40 badge with a 20×20 stroke SVG.
//
// Where each place is reached:
//   #1 Overview · Health          products=[]                      → "/"
//   #2 Overview · Activity        products/runs/releases/tasks=[]  → "/"
//   #3 Products · catalog-empty   products=[]                      → 商品
//   #4 Products · catalog-no-match all "draft" + 去审核商品 preset (query "");
//                                 all "review" + search inputs     → 商品
//   #5 Site · selection-empty     pending=0 and pending>0 collapsed/expanded
//   #6 Site · release-empty       releases=[]                      → 站点生成
//   #7 Automations · run-empty    7a canonical + fallback names, 7b all
//                                 paused, 7c workflows=[]          → 运营自动化
//   #8 Tasks · kanban-empty       tasks=[] (all 3 columns empty)   → 任务
//   #9 Cloud · audit empty        audit-logs routed to 200 {"logs":[]} → 云端与 AI

const STORAGE_KEY = "businesshub-studio:v1";
const OUT = process.env.WS1_SCREENS_DIR;

type Workflow = { id: string; name: string; enabled: boolean };
type AnyState = Record<string, unknown> & {
  products: Array<{ status: string; name: string; sku: string }>;
  site: Record<string, unknown>;
  workflows: Workflow[];
};

function emptyState(): AnyState {
  const s = createSeed() as unknown as AnyState;
  s.products = [];
  s.site = { ...s.site, generated: false, productIds: [] };
  for (const key of Object.keys(s)) {
    if (/^(runs|releases|tasks)$|activit|events?$|logs?$/i.test(key) && Array.isArray(s[key]))
      s[key] = [];
  }
  return s;
}

async function load(page: Page, state: AnyState) {
  await page.goto("/");
  await page.evaluate(
    ({ key, val }) => localStorage.setItem(key, val),
    { key: STORAGE_KEY, val: JSON.stringify(state) },
  );
  await page.reload();
}

async function openView(page: Page, name: RegExp | string) {
  const menu = page.getByRole("button", { name: "打开菜单" });
  if (await menu.isVisible().catch(() => false)) await menu.click();
  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name }).click();
}

function luminance(rgb: number[]) {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: number[], b: number[]) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
function bytesEqual(actual: string, expected: string) {
  expect(actual).toBe(expected);
  expect(Buffer.from(actual, "utf8").equals(Buffer.from(expected, "utf8"))).toBe(true);
}

type Copy = {
  title: string;
  guidance: string;
  /** Primary action label; null for passive logs (#2, #9). */
  action: string | null;
  icon: boolean;
  /** Total buttons inside the root (defaults to 1, or 0 for passive logs). */
  buttons?: number;
  /** textContent of the optional extra slot (#5 pending disclosure). */
  extra?: string;
  shot?: string;
};

async function expectEmptyState(root: Locator, c: Copy) {
  await expect(root).toBeVisible();
  await expect(root).toHaveAttribute("role", "status");
  await expect(root).toHaveAttribute("data-empty-state", "");
  await expect(root).toHaveClass(/(^|\s)empty-state(\s|$)/);
  await expect(root.locator(":scope > strong.empty-state-title")).toHaveCount(1);
  await expect(root.locator(":scope > p.empty-state-description")).toHaveCount(1);
  await expect(root.locator("p:empty")).toHaveCount(0);
  await expect(root.locator("button")).toHaveCount(c.buttons ?? (c.action === null ? 0 : 1));

  const badge = root.locator(":scope > .empty-state-icon");
  await expect(badge).toHaveCount(c.icon ? 1 : 0);
  if (c.icon) {
    await expect(badge).toHaveAttribute("aria-hidden", "true");
    const box = await badge.boundingBox();
    expect(box && [Math.round(box.width), Math.round(box.height)]).toEqual([40, 40]);
    const svg = badge.locator(":scope > svg");
    await expect(svg).toHaveAttribute("aria-hidden", "true");
    const svgBox = await svg.boundingBox();
    expect(svgBox && [Math.round(svgBox.width), Math.round(svgBox.height)]).toEqual([20, 20]);
    expect(await badge.evaluate((el) => el.textContent)).toBe("");
  }

  const probe = await root.evaluate((el) => {
    const rgb = (col: string) => (col.match(/[\d.]+/g) ?? []).slice(0, 4).map(Number);
    const bgOf = (node: Element | null): number[] => {
      for (let n = node; n; n = n.parentElement) {
        const col = rgb(getComputedStyle(n).backgroundColor);
        if (col.length === 3 || (col.length === 4 && col[3] > 0)) return col.slice(0, 3);
      }
      return [255, 255, 255];
    };
    const title = el.querySelector(":scope > strong.empty-state-title");
    const guidance = el.querySelector(":scope > p.empty-state-description");
    const action = el.querySelector(":scope > button");
    const metrics = [title, guidance, action]
      .filter((n): n is Element => !!n)
      .map((n) => ({
        text: n.textContent ?? "",
        fg: rgb(getComputedStyle(n).color).slice(0, 3),
        bg: bgOf(n),
        size: parseFloat(getComputedStyle(n).fontSize),
      }));
    const svg = el.querySelector(":scope > .empty-state-icon > svg");
    const icon = svg
      ? { fg: rgb(getComputedStyle(svg).color).slice(0, 3), bg: bgOf(svg.parentElement) }
      : null;
    return {
      textContent: el.textContent ?? "",
      title: title?.textContent ?? "",
      guidance: guidance?.textContent ?? "",
      action: action ? (action.textContent ?? "") : null,
      metrics,
      icon,
    };
  });

  bytesEqual(probe.title, c.title);
  bytesEqual(probe.guidance, c.guidance);
  if (c.action === null) expect(probe.action).toBeNull();
  else bytesEqual(probe.action ?? "", c.action);
  // Composite: slot order title → guidance → action → extra, no stray text.
  bytesEqual(probe.textContent, c.title + c.guidance + (c.action ?? "") + (c.extra ?? ""));

  for (const m of probe.metrics) {
    expect(m.size, `font-size of "${m.text}"`).toBeGreaterThanOrEqual(12);
    expect(ratio(m.fg, m.bg), `contrast of "${m.text}"`).toBeGreaterThanOrEqual(4.5);
  }
  // Meaningful graphic (VS-A11Y-02): icon stroke vs badge background >= 3:1.
  if (probe.icon) expect(ratio(probe.icon.fg, probe.icon.bg)).toBeGreaterThanOrEqual(3);

  if (OUT && c.shot) {
    mkdirSync(OUT, { recursive: true });
    await root.screenshot({ path: join(OUT, `slice-10b-${c.shot}.png`) });
  }
}

// ---- copy.md §1 / §2 literals (byte-for-byte source of truth) --------------
const HEALTH = {
  title: "还没有商品数据",
  guidance: "健康度由商品内容完整度、审核完成率、库存和站点草稿计算，先添加商品才能得到分数。",
  action: "去添加商品",
};
const ACTIVITY = {
  title: "还没有本地操作记录",
  guidance: "生成站点草稿或试运行一条自动化后，这里会显示最近动作。",
  action: null,
};
// Slice 13 renders the plus as a decorative <Icon>; the label has no glyph (copy.md §2.1, M-5).
const CATALOG_EMPTY = { title: "还没有商品", guidance: "先添加一件商品，才能生成站点。", action: "新增商品" };
const NO_MATCH_TITLE = "没有匹配商品";
const noMatch = (status: string, preview?: string) =>
  preview === undefined
    ? `当前筛选：${status}，请调整条件或清除筛选。`
    : `当前筛选：${status} / 关键字「${preview}」，请调整条件或清除筛选。`;
const SELECTION = {
  title: "还没有已审核商品",
  guidance: "需要至少 1 件已审核商品才能生成草稿，请先到「商品」页完成审核后再选择。",
  action: "去审核商品",
};
const RELEASE = {
  title: "还没有保存过本地版本快照",
  guidance: "先生成草稿并保存首个快照，即可随时对比和恢复。",
  action: "去保存首个快照",
};
const RUNS_TITLE = "暂无运行记录";
const RUNS_7A = "运行一个已启用流程开始巡检，这里会记录每次执行结果与生成任务。";
const RUNS_7B = "先启用一个自动化流程后即可运行，这里会记录每次执行结果。";
const RUNS_7C = "当前没有可用自动化流程，导入含流程的备份后即可运行并记录结果。";
const KANBAN_GUIDANCE = "通过新建任务或自动化创建的任务均先进入待处理，推进卡片状态即可转入进行中或已完成。";
const KANBAN_TITLES = ["暂无待处理任务", "暂无进行中任务", "暂无已完成任务"];
// Slice 13 renders the plus as a decorative <Icon>; the label has no glyph (copy.md §2.1, M-13).
const KANBAN_ACTION = "新建任务";
const AUDIT = {
  title: "暂无审计记录",
  guidance: "连接云端租户并执行成员变更、文案采纳或渠道同步后，这里会自动记录审计流水。",
  action: null,
};

test("P1-3 #1-#3, #5 (pending=0), #6, #7a, #8: fully empty local workspace", async ({ page }) => {
  await load(page, emptyState());

  await expectEmptyState(page.locator(".health-empty"), { ...HEALTH, icon: false, shot: "01-health" });
  await expectEmptyState(page.locator(".activity-empty"), { ...ACTIVITY, icon: false, shot: "02-activity" });

  await openView(page, /商品/);
  await expectEmptyState(page.getByTestId("catalog-empty"), { ...CATALOG_EMPTY, icon: true, shot: "03-catalog-empty" });

  await openView(page, "站点生成");
  await expectEmptyState(page.locator(".selection-empty"), { ...SELECTION, icon: false, shot: "05-selection-pending-0" });
  await expectEmptyState(page.getByTestId("release-empty"), { ...RELEASE, icon: true, shot: "06-release" });

  await openView(page, /任务/);
  const columns = page.locator(".kanban-empty");
  await expect(columns).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    await expectEmptyState(columns.nth(i), {
      title: KANBAN_TITLES[i],
      guidance: KANBAN_GUIDANCE,
      action: KANBAN_ACTION,
      icon: false,
      shot: `08-kanban-${i + 1}`,
    });
    await expect(columns.nth(i).getByRole("button")).toHaveAttribute(
      "aria-label",
      `新建任务（${KANBAN_TITLES[i].slice(2, 5)}列）`,
    );
  }

  await openView(page, /运营自动化/);
  const runs = page.locator(".run-empty");
  await expectEmptyState(runs, {
    title: RUNS_TITLE,
    guidance: RUNS_7A,
    action: "运行「低库存检查」",
    icon: true,
    shot: "07a-runs-canonical",
  });
  await runs.getByRole("button", { name: "运行「低库存检查」" }).click();
  await expect(page.locator(".run-row")).toHaveCount(1);
  await expect(runs).toHaveCount(0);
});

test("P1-3 #7a: canonical names keep 运行「…」, custom/blank names fall back to 运行巡检", async ({ page }) => {
  const cases: Array<{ id: string; name: string; label: string; shot?: string }> = [
    { id: "content", name: "商品内容检查", label: "运行「商品内容检查」" },
    { id: "readiness", name: "发布就绪检查", label: "运行「发布就绪检查」" },
    { id: "stock", name: "库存巡检流程甲乙丙丁戊己", label: "运行巡检", shot: "07a-runs-fallback-custom" },
    { id: "stock", name: "", label: "运行巡检" },
    { id: "stock", name: "   ", label: "运行巡检" },
  ];
  for (const c of cases) {
    const s = emptyState();
    s.workflows = s.workflows.map((w) =>
      w.id === c.id ? { ...w, name: c.name, enabled: true } : { ...w, enabled: false },
    );
    await load(page, s);
    await openView(page, /运营自动化/);
    const runs = page.locator(".run-empty");
    await expectEmptyState(runs, { title: RUNS_TITLE, guidance: RUNS_7A, action: c.label, icon: true, shot: c.shot });
    // The CTA runs exactly the first enabled workflow.
    await runs.getByRole("button", { name: c.label, exact: true }).click();
    await expect(page.locator(".run-row")).toHaveCount(1);
    await expect(runs).toHaveCount(0);
  }
});

test("P1-3 #7b: all paused → 选择流程 focuses the first paused row's 启用", async ({ page }) => {
  const s = emptyState();
  s.workflows = s.workflows.map((w) => ({ ...w, enabled: false }));
  await load(page, s);
  await openView(page, /运营自动化/);
  const runs = page.locator(".run-empty");
  await expectEmptyState(runs, { title: RUNS_TITLE, guidance: RUNS_7B, action: "选择流程", icon: true, shot: "07b-runs-all-paused" });
  const firstEnable = page
    .locator(".automation-row-btns")
    .first()
    .getByRole("button", { name: "启用", exact: true });
  await expect(firstEnable).not.toBeFocused();
  await runs.getByRole("button", { name: "选择流程", exact: true }).click();
  await expect(firstEnable).toBeFocused();
  await expect(firstEnable).toBeInViewport();
});

test("P1-3 #7c: workflows=[] → 导入备份 reuses the existing backup import flow", async ({ page }) => {
  // A real backup with workflows, produced by the app's own export.
  await load(page, emptyState());
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "导出备份", exact: true }).first().click(),
  ]);
  const backupPath = await download.path();

  const s = emptyState();
  s.workflows = [];
  await load(page, s);
  await openView(page, /运营自动化/);
  const runs = page.locator(".run-empty");
  await expectEmptyState(runs, { title: RUNS_TITLE, guidance: RUNS_7C, action: "导入备份", icon: true, shot: "07c-runs-no-workflows" });

  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    runs.getByRole("button", { name: "导入备份", exact: true }).click(),
  ]);
  await chooser.setFiles(backupPath);
  const importDialog = page.getByRole("dialog", { name: "导入备份确认" });
  await expect(importDialog).toContainText("覆盖当前数据");
  await importDialog.getByRole("button", { name: "确认导入" }).click();
  await expect(runs.getByRole("button", { name: "运行「低库存检查」" })).toBeVisible();
});

test("P1-3 #4: no-match guidance for empty, short, 12-cp and truncated queries", async ({ page }) => {
  // query === "": every product is a draft, 去审核商品 presets status=review.
  const drafts = createSeed() as unknown as AnyState;
  drafts.products = drafts.products.map((p) => ({ ...p, status: "draft" }));
  drafts.site = { ...drafts.site, generated: false, productIds: [] };
  await load(page, drafts);
  await openView(page, "站点生成");
  await page.locator(".selection-empty").getByRole("button", { name: "去审核商品" }).click();
  const root = page.getByTestId("catalog-no-match");
  await expectEmptyState(root, {
    title: NO_MATCH_TITLE,
    guidance: noMatch("待审核"),
    action: "清除筛选",
    icon: true,
    shot: "04-no-match-empty-query",
  });

  const s = createSeed() as unknown as AnyState;
  s.products = s.products.map((p) => ({ ...p, status: "review" }));
  await load(page, s);
  await openView(page, /商品/);
  const search = page.getByLabel("搜索商品", { exact: true });
  const cases: Array<{ q: string; preview: string; shot?: string }> = [
    { q: "zzzz", preview: "zzzz", shot: "04-no-match-zzzz" },
    { q: "z".repeat(12), preview: "z".repeat(12) },
    { q: "查无此物查无此物查无此物", preview: "查无此物查无此物查无此物", shot: "04-no-match-12cp" },
    { q: "无".repeat(50), preview: `${"无".repeat(12)}…`, shot: "04-no-match-truncated" },
    { q: "q".repeat(50), preview: `${"q".repeat(12)}…` },
    { q: "\u{20000}".repeat(50), preview: `${"\u{20000}".repeat(12)}…` },
  ];
  for (const c of cases) {
    await search.fill(c.q);
    await expectEmptyState(root, {
      title: NO_MATCH_TITLE,
      guidance: noMatch("全部", c.preview),
      action: "清除筛选",
      icon: true,
      shot: c.shot,
    });
  }
});

test("P1-3 #5: pending>0 keeps the secondary disclosure (collapsed/expanded)", async ({ page }) => {
  const s = createSeed() as unknown as AnyState;
  s.products = s.products.map((p) => ({ ...p, status: "review" }));
  s.site = { ...s.site, generated: false, productIds: [] };
  await load(page, s);
  await openView(page, "站点生成");
  const pending = s.products;
  const toggle = `查看待审核商品（${pending.length} 件）`;
  const root = page.locator(".selection-empty");
  await expectEmptyState(root, { ...SELECTION, icon: false, buttons: 2, extra: toggle, shot: "05-selection-pending-collapsed" });
  await root.getByRole("button", { name: /查看待审核商品/ }).click();
  await expect(root.locator(".pending-list")).toBeVisible();
  const list = pending.map((p) => `${p.name}${p.sku}`).join("");
  await expectEmptyState(root, { ...SELECTION, icon: false, buttons: 2, extra: toggle + list, shot: "05-selection-pending-expanded" });
});

test("P1-3 #9: Cloud Workbench audit log empty", async ({ page }) => {
  await page.route("**/api/v1/tenants/*/audit-logs**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ logs: [] }) }),
  );
  await page.goto("/");
  await openView(page, "云端与 AI");
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page.getByLabel("邮箱账号").fill(`p13-${Date.now()}@atelier.example`);
  await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
  await page.getByLabel("操作人姓名").fill("P1-3 Merchant");
  await page.getByLabel("新商家租户名称").fill("Noma P1-3");
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.locator(".demo-banner")).toContainText("双轨云端模式");
  const panel = page.getByTestId("audit-log-panel");
  await expectEmptyState(panel.locator("[data-empty-state]"), { ...AUDIT, icon: false, shot: "09-audit" });
});
