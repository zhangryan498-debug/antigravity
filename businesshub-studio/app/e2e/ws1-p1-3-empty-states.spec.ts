import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createSeed } from "../src/domain/seed";

// WS1 slice 10 (P1-3, He's Option A): every one of the 9 empty states renders
// through the shared <EmptyState> with ZERO new copy. For each place the
// root's element.textContent must be byte-identical to the pre-P1-3 markup on
// ae1fb39 (the literal EXPECTED strings below are that markup's textContent),
// while innerText may differ only by line breaks between block slots.
// Non-compact main cards/tables (#3, #4, #6, #7) carry the VS-COPY-04 40×40
// icon badge (aria-hidden stroke SVG, no text nodes); compact places omit it.
//
// Where each place is reached:
//   #1 Overview · Health          products=[]                      → "/"
//   #2 Overview · Activity        products/runs/releases/tasks=[]  → "/"
//   #3 Products · catalog-empty   products=[]                      → 商品
//   #4 Products · catalog-no-match all products "review", search zzzz → 商品
//   #5 Site · selection-empty     pending=0 (products=[]) and pending>0
//                                 (all "review") collapsed + expanded → 站点生成
//   #6 Site · release-empty       releases=[]                      → 站点生成
//   #7 Automations · run-empty    runs=[]; firstEnabled true, then every
//                                 workflow disabled (firstEnabled false) → 运营自动化
//   #8 Tasks · kanban-empty       tasks=[] (all 3 columns empty)   → 任务
//   #9 Cloud · audit empty        register tenant, audit-logs routed to
//                                 200 {"logs":[]}                 → 云端与 AI

const STORAGE_KEY = "businesshub-studio:v1";
const OUT = process.env.WS1_SCREENS_DIR;

type AnyState = Record<string, unknown> & {
  products: Array<{ status: string; name: string; sku: string }>;
  site: Record<string, unknown>;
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

function disableAllWorkflows(s: AnyState) {
  for (const value of Object.values(s)) {
    if (!Array.isArray(value)) continue;
    for (const item of value)
      if (item && typeof item === "object" && typeof (item as { enabled?: unknown }).enabled === "boolean")
        (item as { enabled: boolean }).enabled = false;
  }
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

// Asserts the shared anatomy, byte-identical textContent and contrast.
async function expectEmptyState(
  root: Locator,
  expected: string,
  opts: { description: boolean; icon: boolean; shot?: string },
) {
  await expect(root).toBeVisible();
  await expect(root).toHaveAttribute("role", "status");
  await expect(root).toHaveAttribute("data-empty-state", "");
  await expect(root).toHaveClass(/(^|\s)empty-state(\s|$)/);
  const title = root.locator(":scope > h3, :scope > strong").first();
  await expect(title).toBeVisible();
  await expect(root.locator(":scope > p.empty-state-description")).toHaveCount(
    opts.description ? 1 : 0,
  );
  await expect(root.locator("p:empty")).toHaveCount(0);

  const badge = root.locator(":scope > .empty-state-icon");
  await expect(badge).toHaveCount(opts.icon ? 1 : 0);
  if (opts.icon) {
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
    const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 4).map(Number);
    const bgOf = (node: Element | null): number[] => {
      for (let n = node; n; n = n.parentElement) {
        const c = rgb(getComputedStyle(n).backgroundColor);
        if (c.length === 3 || (c.length === 4 && c[3] > 0)) return c.slice(0, 3);
      }
      return [255, 255, 255];
    };
    const texts = [el.querySelector(":scope > h3, :scope > strong"), el.querySelector(":scope > p")]
      .filter((n): n is Element => !!n)
      .map((n) => ({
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
      innerText: (el as HTMLElement).innerText,
      texts,
      icon,
    };
  });

  // Byte-identical textContent (zero new copy, zero added whitespace).
  expect(probe.textContent).toBe(expected);
  expect(Buffer.from(probe.textContent, "utf8").equals(Buffer.from(expected, "utf8"))).toBe(true);
  // innerText differs only by line breaks between block slots.
  expect(probe.innerText.replace(/\n/g, "")).toBe(expected);

  for (const t of probe.texts) {
    expect(t.size).toBeGreaterThanOrEqual(12);
    expect(ratio(t.fg, t.bg)).toBeGreaterThanOrEqual(4.5);
  }
  // Meaningful graphic (VS-A11Y-02): icon stroke vs badge background >= 3:1.
  if (probe.icon) expect(ratio(probe.icon.fg, probe.icon.bg)).toBeGreaterThanOrEqual(3);

  if (OUT && opts.shot) {
    mkdirSync(OUT, { recursive: true });
    await root.screenshot({ path: join(OUT, `slice-10-${opts.shot}.png`) });
  }
}

const HEALTH =
  "还没有商品数据健康度由商品内容完整度、审核完成率、库存和站点草稿计算，先添加商品才能得到分数。去添加商品";
const ACTIVITY = "还没有本地操作记录。生成站点草稿或试运行一条自动化后，这里会显示最近动作。";
const CATALOG_EMPTY = "还没有商品。先添加一件商品，才能生成站点。＋ 新增商品";
const NO_MATCH = "没有匹配商品。当前筛选：全部 / 关键字「zzzz」。清除筛选";
const SELECTION =
  "还没有已审核商品需要至少 1 件已审核商品才能生成草稿。站点只能使用已审核商品，请到「商品」页完成审核后再回到本页选择。去审核商品";
const RELEASE = "还没有保存过本地版本快照。先生成草稿并保存首个快照，即可随时对比和恢复。去保存首个快照";
const RUNS_ENABLED = "暂无记录，运行一个流程开始。运行「低库存检查」";
const RUNS_DISABLED = "暂无记录，运行一个流程开始。启用一个流程后即可运行。";
const KANBAN = [
  "暂无待处理任务＋ 新建任务",
  "暂无进行中任务＋ 新建任务",
  "暂无已完成任务＋ 新建任务",
];
const AUDIT = "暂无审计记录";

test("P1-3 #1-#3, #5 (pending=0), #6, #7, #8: fully empty local workspace", async ({ page }) => {
  await load(page, emptyState());

  await expectEmptyState(page.locator(".health-empty"), HEALTH, { description: true, icon: false, shot: "01-health" });
  await expectEmptyState(page.locator(".activity-empty"), ACTIVITY, { description: true, icon: false, shot: "02-activity" });

  await openView(page, /商品/);
  await expectEmptyState(page.getByTestId("catalog-empty"), CATALOG_EMPTY, { description: true, icon: true, shot: "03-catalog-empty" });

  await openView(page, "站点生成");
  await expectEmptyState(page.locator(".selection-empty"), SELECTION, { description: true, icon: false, shot: "05-selection" });
  await expectEmptyState(page.getByTestId("release-empty"), RELEASE, { description: true, icon: true, shot: "06-release" });

  await openView(page, /运营自动化/);
  await expectEmptyState(page.locator(".run-empty"), RUNS_ENABLED, { description: false, icon: true, shot: "07-runs" });

  await openView(page, /任务/);
  const columns = page.locator(".kanban-empty");
  await expect(columns).toHaveCount(3);
  for (let i = 0; i < 3; i++)
    await expectEmptyState(columns.nth(i), KANBAN[i], {
      description: false,
      icon: false,
      shot: i === 0 ? "08-kanban" : undefined,
    });
});

test("P1-3 #7: no enabled workflow drops the action and shows the guidance line", async ({ page }) => {
  const s = emptyState();
  disableAllWorkflows(s);
  await load(page, s);
  await openView(page, /运营自动化/);
  await expectEmptyState(page.locator(".run-empty"), RUNS_DISABLED, { description: true, icon: true });
  await expect(page.locator(".run-empty button")).toHaveCount(0);
});

test("P1-3 #4 and #5 (pending>0 collapsed/expanded)", async ({ page }) => {
  const s = createSeed() as unknown as AnyState;
  s.products = s.products.map((p) => ({ ...p, status: "review" }));
  s.site = { ...s.site, generated: false, productIds: [] };
  await load(page, s);

  await openView(page, /商品/);
  await page.getByLabel("搜索商品", { exact: true }).fill("zzzz");
  await expectEmptyState(page.getByTestId("catalog-no-match"), NO_MATCH, { description: true, icon: true, shot: "04-no-match" });

  await openView(page, "站点生成");
  const pending = s.products;
  const collapsed = `${SELECTION}查看待审核商品（${pending.length} 件）`;
  const root = page.locator(".selection-empty");
  await expectEmptyState(root, collapsed, { description: true, icon: false });
  await root.getByRole("button", { name: /查看待审核商品/ }).click();
  const expanded = collapsed + pending.map((p) => `${p.name}${p.sku}`).join("");
  await expectEmptyState(root, expanded, { description: true, icon: false });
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
  await expectEmptyState(panel.locator("[data-empty-state]"), AUDIT, { description: false, icon: false, shot: "09-audit" });
});
