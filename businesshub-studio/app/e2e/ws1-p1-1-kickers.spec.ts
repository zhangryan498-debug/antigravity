import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";

// WS1 slice 8 (P1-1): the 17 remaining console `.eyebrow` kickers must render
// the copy.md Section 2 "final zh-CN string" exactly as displayed on screen.
// Assertions read the element's innerText (which applies CSS text-transform),
// never the source file. Source of truth:
// artifacts/ws1-visual-study-2026-12-02/impl/slice-6/copy.md (SHA-256 C945...A387).
// When the file is reachable (WS1_COPY_MD, or the default path next to the
// worktrees) the strings below are re-parsed from Section 2 and compared.

const COPY_MD_SHA256 =
  "c94572fe309bc9e0ca70b91f53d205b796314f92a045fb332ba536cb0184a387";

const K = {
  guide: { anchor: "app/src/App.tsx:1925", text: "工作台指南" },
  preview: { anchor: "app/src/App.tsx:2049", text: "本地交互预览" },
  workspace: { anchor: "app/src/App.tsx:2527", text: "本地工作区" },
  health: { anchor: "app/src/App.tsx:2568", text: "本地健康评估" },
  quickComplete: { anchor: "app/src/App.tsx:2682", text: "快速上手" },
  quickCollapsed: { anchor: "app/src/App.tsx:2741", text: "快速上手" },
  quickExpanded: { anchor: "app/src/App.tsx:2793", text: "快速上手" },
  activity: { anchor: "app/src/App.tsx:2861", text: "操作记录" },
  tasksCard: { anchor: "app/src/App.tsx:2897", text: "待办概览" },
  catalog: { anchor: "app/src/features.tsx:1063", text: "商品目录 · 唯一事实源" },
  storefront: { anchor: "app/src/features.tsx:2858", text: "站点门面 · 本地草稿工坊" },
  snapshots: { anchor: "app/src/features.tsx:3406", text: "本地快照记录" },
  operations: { anchor: "app/src/features.tsx:3923", text: "运营流程 · 可控规则引擎" },
  team: { anchor: "app/src/features.tsx:4286", text: "团队协作 · 任务看板" },
  cloudHeader: { anchor: "app/src/cloudFeatures.tsx:853-855", text: "双轨 · 多模型 · Shopify" },
  cloudHealth: { anchor: "app/src/cloudFeatures.tsx:892", text: "服务端与模型接口" },
  tenant: { anchor: "app/src/cloudFeatures.tsx:1134", text: "已连接云端租户" },
} as const;
type Key = keyof typeof K;

const OUT = process.env.WS1_SCREENS_DIR;
const COPY_MD =
  process.env.WS1_COPY_MD ??
  resolve(
    process.cwd(),
    "../../../../artifacts/ws1-visual-study-2026-12-02/impl/slice-6/copy.md",
  );

const seen = new Set<Key>();

async function expectKicker(loc: Locator, key: Key) {
  const { anchor, text } = K[key];
  await expect(loc, anchor).toBeVisible();
  await expect(loc, anchor).toHaveText(text, { useInnerText: true });
  const shown = await loc.evaluate((el) => (el as HTMLElement).innerText);
  expect(shown, anchor).toBe(text);
  expect(shown, anchor).not.toMatch(/[A-Z]{2,}/);
  expect(
    await loc.evaluate((el) => getComputedStyle(el).textTransform),
    anchor,
  ).toBe("none");
  seen.add(key);
}

function before(heading: Locator): Locator {
  return heading.locator(
    "xpath=preceding-sibling::*[contains(@class,'eyebrow')][1]",
  );
}

async function openView(page: Page, name: RegExp | string) {
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name })
    .click();
}

async function shoot(page: Page, target: Locator, name: string) {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  await target.scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(OUT, `${name}.png`) });
}

test.describe("WS1 P1-1 kickers render copy.md Section 2 strings", () => {
  test("embedded strings match copy.md Section 2", () => {
    expect(Object.keys(K)).toHaveLength(17);
    if (!existsSync(COPY_MD)) return;
    const raw = readFileSync(COPY_MD);
    expect(createHash("sha256").update(raw).digest("hex")).toBe(COPY_MD_SHA256);
    const md = raw.toString("utf8");
    const section = md.slice(md.indexOf("\n## 2."), md.indexOf("\n## 3."));
    const finals = new Map<string, string>();
    for (const line of section.split(/\r?\n/)) {
      if (!line.startsWith("| `app/src/")) continue;
      const cells = line.split("|");
      finals.set(cells[1].trim().replace(/`/g, ""), cells[3].trim());
    }
    expect(finals.size).toBe(17);
    for (const row of Object.values(K))
      expect(finals.get(row.anchor), row.anchor).toBe(row.text);
  });

  test("overview: workspace, health, activity, tasks and QUICK START x3", async ({
    page,
  }) => {
    await page.goto("/");
    await expectKicker(before(page.getByRole("main").getByRole("heading", { level: 1 })), "workspace");
    await expectKicker(before(page.getByRole("heading", { level: 2, name: "站点健康度（本地计算）" })), "health");
    await expectKicker(before(page.getByRole("heading", { level: 2, name: "最近动态" })), "activity");
    await expectKicker(before(page.getByRole("heading", { level: 2, name: "我的任务" })), "tasksCard");

    const expanded = page.getByTestId("quick-expanded-card");
    await expectKicker(expanded.locator(".eyebrow").first(), "quickExpanded");
    await shoot(page, expanded, "p1-1-01-quick-start-expanded");

    await openView(page, "站点生成");
    await openView(page, /总览/);
    await page.reload();
    const collapsed = page.getByTestId("quick-collapsed-card");
    await expectKicker(collapsed.locator(".eyebrow").first(), "quickCollapsed");

    await openView(page, "站点生成");
    await page.getByRole("button", { name: "生成并保存草稿" }).click();
    await openView(page, /运营自动化/);
    await page.getByRole("button", { name: "试运行" }).first().click();
    await openView(page, /总览/);
    const complete = page.getByTestId("quick-complete-card");
    await expectKicker(complete.locator(".eyebrow").first(), "quickComplete");
  });

  test("dialogs: help guide and storefront preview", async ({ page }) => {
    await page.goto("/");
    await page.locator("button.nav-item").filter({ hasText: /帮助|指南/ }).first().click();
    const help = page.getByTestId("help-center-modal");
    await expectKicker(help.locator(".form-modal-head .eyebrow").first(), "guide");
    await shoot(page, help, "p1-1-02-help-guide");
    await page.getByRole("button", { name: "关闭帮助指南" }).click();
    await expect(help).toHaveCount(0);

    await page.getByRole("button", { name: "预览站点" }).first().click();
    const preview = page
      .getByRole("dialog")
      .filter({ has: page.getByRole("heading", { level: 2, name: /门面预览/ }) });
    await expectKicker(preview.locator(".form-modal-head .eyebrow").first(), "preview");
  });

  test("feature views: catalog, storefront, snapshots, operations, team", async ({
    page,
  }) => {
    await page.goto("/");
    await openView(page, /商品/);
    await expectKicker(before(page.getByRole("heading", { level: 1, name: "商品", exact: true })), "catalog");
    await openView(page, "站点生成");
    await expectKicker(before(page.getByRole("heading", { level: 1, name: "生成你的品牌站点" })), "storefront");
    const history = page.locator(".release-history-card .eyebrow").first();
    await expectKicker(history, "snapshots");
    await openView(page, /运营自动化/);
    await expectKicker(before(page.getByRole("heading", { level: 1, name: "运营自动化" })), "operations");
    await openView(page, /任务/);
    await expectKicker(before(page.getByRole("heading", { level: 1, name: "任务", exact: true })), "team");
  });

  test("cloud: header (Shopify mixed case), adapters, tenant workspace", async ({
    page,
  }) => {
    await page.goto("/");
    await openView(page, "云端与 AI");
    const header = before(page.getByRole("heading", { level: 1, name: "云端同步、AI 内容与外部渠道连接器" }));
    await expectKicker(header, "cloudHeader");
    expect(await header.evaluate((el) => (el as HTMLElement).innerText)).not.toContain("SHOPIFY");
    await shoot(page, header, "p1-1-03-cloud-header-shopify");
    await expectKicker(before(page.getByRole("heading", { level: 2, name: "模块化单体与三方大模型网关状态" })), "cloudHealth");

    await page.getByRole("tab", { name: "注册新商家租户" }).click();
    await page.getByLabel("邮箱账号").fill(`p11-${Date.now()}@atelier.example`);
    await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
    await page.getByLabel("操作人姓名").fill("P11 Tester");
    await page.getByLabel("新商家租户名称").fill("P11 Studio");
    await page.getByRole("button", { name: "创建租户并登录" }).click();
    await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();
    await expectKicker(
      page.locator('section[aria-label="双轨工作区同步"] .card-heading .eyebrow').first(),
      "tenant",
    );

    // Slice-7 kicker (CF-1 binding): must be displayed in mixed case.
    const shopify = before(page.getByRole("heading", { level: 2, name: "Shopify 店铺双向同步连接器", exact: true }));
    await expect(shopify).toHaveText("外部渠道 · Shopify", { useInnerText: true });
    const shown = await shopify.evaluate((el) => (el as HTMLElement).innerText);
    expect(shown).toBe("外部渠道 · Shopify");
    expect(shown).not.toContain("SHOPIFY");
    await shoot(page, shopify, "p1-1-04-cloud-shopify-connector");
  });

  test.afterAll(() => {
    // Only meaningful when every UI test ran in this worker.
    if (seen.size > 0 && seen.size < 17) {
      console.log(`P1-1 kickers asserted in this worker: ${[...seen].join(",")}`);
    }
  });
});
