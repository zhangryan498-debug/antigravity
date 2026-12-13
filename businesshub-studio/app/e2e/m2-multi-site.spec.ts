import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

/**
 * M2-S9 (a1-converged.md L155): multi-site flows end to end.
 * Local mode: S7 create/switch, A/B products, headings, previews, dirty switches.
 */

const KEY = "businesshub-studio:v1";
const DEFAULT_HEADLINE = "Things with a point of view.";

interface StoredSite {
  id: string;
  slug: string;
  name: string;
  draft: { headline: string; productIds: string[]; generated: boolean };
}

async function openView(page: Page, name: RegExp) {
  const menu = page.getByRole("button", { name: "打开菜单" });
  if (await menu.isVisible().catch(() => false)) await menu.click();
  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name }).click();
}

async function persistSeed(page: Page) {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/");
  await openView(page, /运营自动化/);
  await page.getByRole("button", { name: "启用" }).last().click();
  await page.waitForFunction((key) => !!localStorage.getItem(key), KEY);
}

const directory = (page: Page) => page.getByTestId("site-directory");
const assortment = (page: Page) => page.getByTestId("site-assortment");
const row = (page: Page, slug: string) =>
  directory(page)
    .getByRole("listitem")
    .filter({ has: page.locator("code", { hasText: new RegExp(`^${slug}$`) }) });
const switchButton = (page: Page, slug: string) =>
  row(page, slug).getByRole("button", { name: "切换站点" });
const headline = (page: Page) => page.getByRole("textbox", { name: "主标题" });
const previewHeading = (page: Page) => page.getByRole("heading", { level: 2 }).first();
const previewCards = (page: Page) => page.locator(".site-product-card");

async function createSite(page: Page, name: string, slug: string) {
  await directory(page).getByRole("button", { name: "新建站点" }).click();
  const dialog = page.getByRole("dialog", { name: "新建站点" });
  await dialog.getByLabel("站点名称").fill(name);
  await dialog.getByLabel("站点标识（slug）").fill(slug);
  await dialog.getByRole("button", { name: "保存" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row(page, slug)).toBeVisible();
}

async function switchTo(page: Page, slug: string) {
  await switchButton(page, slug).click();
  await expect(row(page, slug)).toHaveAttribute("aria-current", "true");
}

async function addToAssortment(page: Page, product: string) {
  await assortment(page).getByRole("button", { name: "添加已就绪商品" }).first().click();
  const dialog = page.getByRole("dialog", { name: "加入就绪商品" });
  await dialog.getByRole("checkbox", { name: product, exact: true }).check();
  await dialog.getByRole("button", { name: "加入当前站点" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(assortment(page).getByRole("list", { name: "单站选品" })).toContainText(product);
}

async function storedSites(page: Page) {
  return page.evaluate((key) => {
    const raw = JSON.parse(localStorage.getItem(key) as string);
    return { site: raw.site as StoredSite["draft"], sites: raw.sites as StoredSite[] };
  }, KEY);
}

async function buildSiteDraft(page: Page, product: string, title: string) {
  // Adding to the assortment persists draft.productIds at once; the Builder pick mirrors it.
  const picks = page.getByRole("list", { name: "站点商品选择" });
  await expect(picks.getByRole("checkbox", { name: new RegExp(`^${product}`) })).toBeChecked();
  await expect(picks.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await expect(assortment(page).getByRole("button", { name: "保存选品" })).toBeDisabled();
  await headline(page).fill(title);
  await expect(previewHeading(page)).toHaveText(title);
  await expect(previewCards(page)).toHaveCount(1);
  await expect(previewCards(page).first()).toContainText(product);
  await page.getByRole("button", { name: "生成并保存草稿" }).click();
}

test.describe("M2-S9 local multi-site", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await persistSeed(page);
    await openView(page, /站点生成/);
    await createSite(page, "S9 Alpha", "s9-alpha");
    await createSite(page, "S9 Bravo", "s9-bravo");
  });

  test("A/B sites keep separate products, headings and previews; default site untouched", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await switchTo(page, "s9-alpha");
    await addToAssortment(page, "Aster Daily Tote");
    await buildSiteDraft(page, "Aster Daily Tote", "Alpha headline");

    await switchTo(page, "s9-bravo");
    await expect(assortment(page)).toContainText("当前站点暂无选品");
    await expect(previewHeading(page)).toHaveText(DEFAULT_HEADLINE);
    await expect(previewCards(page)).toHaveCount(0);
    await addToAssortment(page, "Moss Candle No. 3");
    await buildSiteDraft(page, "Moss Candle No. 3", "Bravo headline");

    await switchTo(page, "s9-alpha");
    await expect(headline(page)).toHaveValue("Alpha headline");
    await expect(previewHeading(page)).toHaveText("Alpha headline");
    await expect(previewCards(page)).toHaveCount(1);
    await expect(previewCards(page).first()).toContainText("Aster Daily Tote");
    const alphaList = assortment(page).getByRole("list", { name: "单站选品" });
    await expect(alphaList).toContainText("Aster Daily Tote");
    await expect(alphaList).not.toContainText("Moss Candle No. 3");

    await switchTo(page, "default-site");
    await expect(previewHeading(page)).toHaveText(DEFAULT_HEADLINE);
    // Default site keeps its legacy fallback (features.tsx:3701-3703): every ready product, unaffected by A/B.
    await expect(previewCards(page)).toHaveCount(3);

    const stored = await storedSites(page);
    const bySlug = (slug: string) => stored.sites.find((s) => s.slug === slug)!;
    expect(bySlug("s9-alpha").draft).toMatchObject({ headline: "Alpha headline", productIds: ["p-tote"], generated: true });
    expect(bySlug("s9-bravo").draft).toMatchObject({ headline: "Bravo headline", productIds: ["p-candle"], generated: true });
    expect(stored.site.productIds).toEqual([]);
    expect(stored.site.headline.replace(/\s+/g, " ")).toBe(DEFAULT_HEADLINE);
    expect(errors).toEqual([]);
  });

  test("dirty switch: Esc and Cancel keep edits with focus restored, Discard drops, Save keeps", async ({ page }) => {
    await switchTo(page, "s9-alpha");
    await headline(page).fill("Unsaved Alpha");

    const dialog = page.getByRole("dialog", { name: "当前站点有未保存的更改" });
    // Esc cancels and returns focus to the opener.
    await switchButton(page, "s9-bravo").click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(":focus")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(switchButton(page, "s9-bravo")).toBeFocused();
    await expect(row(page, "s9-alpha")).toHaveAttribute("aria-current", "true");
    await expect(headline(page)).toHaveValue("Unsaved Alpha");

    // Tab stays trapped inside the dialog.
    await switchButton(page, "s9-bravo").click();
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press("Tab");
      await expect(dialog.locator(":focus")).toHaveCount(1);
    }
    await dialog.getByRole("button", { name: "取消" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(switchButton(page, "s9-bravo")).toBeFocused();
    await expect(headline(page)).toHaveValue("Unsaved Alpha");

    // Discard drops the edit and switches.
    await switchButton(page, "s9-bravo").click();
    await dialog.getByRole("button", { name: "放弃更改并切换" }).click();
    await expect(row(page, "s9-bravo")).toHaveAttribute("aria-current", "true");
    await switchTo(page, "s9-alpha");
    await expect(headline(page)).not.toHaveValue("Unsaved Alpha");

    // Save keeps the edit and switches.
    await headline(page).fill("Saved Alpha");
    await switchButton(page, "s9-bravo").click();
    await dialog.getByRole("button", { name: "保存并切换" }).click();
    await expect(row(page, "s9-bravo")).toHaveAttribute("aria-current", "true");
    await expect(headline(page)).not.toHaveValue("Saved Alpha");
    await switchTo(page, "s9-alpha");
    await expect(headline(page)).toHaveValue("Saved Alpha");
    const stored = await storedSites(page);
    expect(stored.sites.find((s) => s.slug === "s9-alpha")!.draft.headline).toBe("Saved Alpha");
    expect(stored.sites.find((s) => s.slug === "s9-bravo")!.draft.headline).not.toBe("Saved Alpha");
  });

  test("S7 directory: rename, Chinese search, archive and restore with filters", async ({ page }) => {
    // Rename Alpha to a Chinese name through the edit form.
    await row(page, "s9-alpha").getByRole("button", { name: "编辑站点信息" }).click();
    const form = page.getByTestId("site-form-dialog");
    await form.getByLabel("站点名称", { exact: true }).fill("九号阿尔法站");
    await form.getByRole("button", { name: "保存", exact: true }).click();
    await expect(form).toHaveCount(0);
    await expect(row(page, "s9-alpha")).toContainText("九号阿尔法站");

    // Chinese search narrows to Alpha; clearing restores the list.
    const search = directory(page).getByRole("searchbox", { name: "搜索站点名称或标识" });
    await search.fill("阿尔法");
    await expect(row(page, "s9-alpha")).toBeVisible();
    await expect(row(page, "s9-bravo")).toHaveCount(0);
    await search.fill("不存在的站点");
    await expect(directory(page)).toContainText("未找到匹配的站点");
    await search.fill("");
    await expect(row(page, "s9-bravo")).toBeVisible();

    // Archive Bravo: destructive dialog opens on Cancel, confirm archives.
    await row(page, "s9-bravo").getByRole("button", { name: "归档站点" }).click();
    const archive = page.getByTestId("site-archive-dialog");
    await expect(archive.getByRole("button", { name: "取消" })).toBeFocused();
    await archive.getByRole("button", { name: "确认归档" }).click();
    await expect(archive).toHaveCount(0);

    const showArchived = directory(page).getByRole("checkbox", { name: "显示已归档站点" });
    if (await showArchived.isChecked()) await showArchived.uncheck();
    await expect(row(page, "s9-bravo")).toHaveCount(0);
    await showArchived.check();
    await directory(page).getByRole("combobox", { name: "生命周期" }).selectOption("archived");
    await expect(row(page, "s9-bravo")).toContainText("已归档");
    await expect(row(page, "s9-alpha")).toHaveCount(0);

    // Restore Bravo: constructive dialog opens on confirm.
    await row(page, "s9-bravo").getByRole("button", { name: "恢复站点" }).click();
    const restore = page.getByTestId("site-restore-dialog");
    await expect(restore.getByRole("button", { name: "恢复站点" })).toBeFocused();
    await restore.getByRole("button", { name: "恢复站点" }).click();
    await expect(restore).toHaveCount(0);
    await directory(page).getByRole("combobox", { name: "生命周期" }).selectOption("all");
    await expect(row(page, "s9-bravo")).toBeVisible();
    await expect(row(page, "s9-bravo")).not.toContainText("已归档");
    await expect(row(page, "s9-alpha")).toBeVisible();
  });

  test("rapid switches settle on the last site with no cross-site bleed", async ({ page }) => {
    await switchTo(page, "s9-alpha");
    await addToAssortment(page, "Aster Daily Tote");
    await buildSiteDraft(page, "Aster Daily Tote", "Alpha rapid");
    await switchTo(page, "s9-bravo");
    await addToAssortment(page, "Moss Candle No. 3");
    await buildSiteDraft(page, "Moss Candle No. 3", "Bravo rapid");

    for (const slug of ["s9-alpha", "s9-bravo", "default-site", "s9-alpha", "s9-bravo", "s9-alpha"]) {
      await switchButton(page, slug).click();
    }
    await expect(row(page, "s9-alpha")).toHaveAttribute("aria-current", "true");
    await expect(headline(page)).toHaveValue("Alpha rapid");
    await expect(previewHeading(page)).toHaveText("Alpha rapid");
    await switchTo(page, "s9-bravo");
    await expect(headline(page)).toHaveValue("Bravo rapid");

    const stored = await storedSites(page);
    expect(stored.sites.find((s) => s.slug === "s9-alpha")!.draft.headline).toBe("Alpha rapid");
    expect(stored.sites.find((s) => s.slug === "s9-bravo")!.draft.headline).toBe("Bravo rapid");
    expect(stored.site.headline.replace(/\s+/g, " ")).toBe(DEFAULT_HEADLINE);
  });
});

// ---------------------------------------------------------------------------
// Slice 2A (local mode): per-site ZIP export, isolated snapshot restore,
// v1 backup import, S7 assortment flags / keyboard reorder, 站点概览.

type RawState = Record<string, unknown> & { site: Record<string, unknown>; sites: StoredSite[] };

async function rawState(page: Page): Promise<RawState> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) as string), KEY);
}

function unzipTo(zipPath: string): { dir: string; list: string[] } {
  const dir = mkdtempSync(join(tmpdir(), "m2s9-export-"));
  if (process.platform === "win32") execFileSync("tar.exe", ["-xf", zipPath, "-C", dir]);
  else execFileSync("unzip", ["-o", zipPath, "-d", dir]);
  const list: string[] = [];
  const walk = (rel: string) => {
    for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const child = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(child);
      else list.push(child);
    }
  };
  walk("");
  return { dir, list: list.sort() };
}

async function exportCurrentSite(page: Page) {
  await page.getByTestId("export-static-site").click();
  await expect(page.getByTestId("export-summary-modal")).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByTestId("export-confirm").click();
  const download = await downloadPromise;
  const { dir, list } = unzipTo(await download.path());
  const html = list
    .filter((f) => f.endsWith(".html"))
    .map((f) => readFileSync(join(dir, f), "utf8"))
    .join("\n");
  return { filename: download.suggestedFilename(), list, html };
}

async function saveSnapshot(page: Page) {
  await page.getByRole("button", { name: "发布前检查" }).click();
  await page.getByRole("button", { name: "确认保存本地快照" }).click();
  await expect(page.locator(".toast").last()).toContainText(/已创建本地版本 #\d+/);
}

const assortmentList = (page: Page) => assortment(page).getByRole("list", { name: "单站选品" });
const assortmentNames = (page: Page) => assortmentList(page).locator(".assortment-row strong").allInnerTexts();

async function saveAssortmentIfDirty(page: Page) {
  const save = assortment(page).getByRole("button", { name: "保存选品", exact: true });
  if (await save.isEnabled()) await save.click();
  await expect(save).toBeDisabled();
}

test.describe("M2-S9 local multi-site (Slice 2A)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await persistSeed(page);
    await openView(page, /站点生成/);
    await createSite(page, "S9 Alpha", "s9-alpha");
    await createSite(page, "S9 Bravo", "s9-bravo");
  });

  test("per-site ZIP exports contain only their own heading and products", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await switchTo(page, "s9-alpha");
    await addToAssortment(page, "Aster Daily Tote");
    await buildSiteDraft(page, "Aster Daily Tote", "Alpha export heading");
    const alpha = await exportCurrentSite(page);

    await switchTo(page, "s9-bravo");
    await addToAssortment(page, "Moss Candle No. 3");
    await buildSiteDraft(page, "Moss Candle No. 3", "Bravo export heading");
    const bravo = await exportCurrentSite(page);

    expect(alpha.filename).toMatch(/s9-alpha.*\.zip$/);
    expect(bravo.filename).toMatch(/s9-bravo.*\.zip$/);
    expect(alpha.list).toContain("index.html");
    expect(bravo.list).toContain("index.html");
    expect(alpha.html).toContain("Alpha export heading");
    expect(alpha.html).toContain("Aster Daily Tote");
    expect(alpha.html).not.toContain("Bravo export heading");
    expect(alpha.html).not.toContain("Moss Candle No. 3");
    expect(bravo.html).toContain("Bravo export heading");
    expect(bravo.html).toContain("Moss Candle No. 3");
    expect(bravo.html).not.toContain("Alpha export heading");
    expect(bravo.html).not.toContain("Aster Daily Tote");
    expect(errors).toEqual([]);
  });

  test("snapshot restore reverts Site A only; Site B, default site and catalog untouched", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await switchTo(page, "s9-alpha");
    await addToAssortment(page, "Aster Daily Tote");
    await buildSiteDraft(page, "Aster Daily Tote", "Alpha v1");
    await saveSnapshot(page);
    await switchTo(page, "s9-bravo");
    await addToAssortment(page, "Moss Candle No. 3");
    await buildSiteDraft(page, "Moss Candle No. 3", "Bravo v1");
    await saveSnapshot(page);

    await switchTo(page, "s9-alpha");
    await headline(page).fill("Alpha mutated");
    await page.getByRole("button", { name: "生成并保存草稿" }).click();
    await expect(previewHeading(page)).toHaveText("Alpha mutated");
    const before = await rawState(page);
    const bravoOf = (s: RawState) => s.sites.find((x) => x.slug === "s9-bravo")!;

    const history = page.getByTestId("release-history-panel");
    const restoreButtons = history.getByRole("button", { name: /^恢复版本 #\d+$/ });
    await expect(restoreButtons).toHaveCount(1);
    await restoreButtons.first().click();
    await page.getByTestId("confirm-restore-btn").click();
    await expect(headline(page)).toHaveValue("Alpha v1");
    await expect(previewHeading(page)).toHaveText("Alpha v1");

    const after = await rawState(page);
    expect(after.sites.find((x) => x.slug === "s9-alpha")!.draft.headline).toBe("Alpha v1");
    expect(bravoOf(after)).toEqual(bravoOf(before));
    expect(after.site).toEqual(before.site);
    expect(after.products).toEqual(before.products);

    await switchTo(page, "s9-bravo");
    await expect(headline(page)).toHaveValue("Bravo v1");
    await expect(history.getByRole("button", { name: /^恢复版本 #\d+$/ })).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test("v1 single-site backup imports cleanly; repeat import and multi-site backup stay compatible", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const multi = await rawState(page);
    expect(multi.schemaVersion).toBe(1);
    const v1: Record<string, unknown> = { ...multi, site: { ...multi.site, headline: "V1 imported headline" } };
    for (const key of Object.keys(v1)) {
      if (key !== "site" && /^(sites|site[A-Z_]|assortment|listing|m2)/.test(key)) delete v1[key];
    }
    expect(v1.sites).toBeUndefined();

    const importBackup = async (name: string, body: unknown) => {
      await page.goto("/");
      await page.getByLabel("选择备份文件").setInputFiles({
        name,
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(body), "utf-8"),
      });
      const dialog = page.getByRole("dialog", { name: "导入备份确认" });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "确认导入" }).click();
      await expect(page.getByText("备份已导入").first()).toBeVisible();
      await expect(page.getByText("导入失败")).toHaveCount(0);
    };

    for (const round of [1, 2]) {
      await importBackup(`v1-round-${round}.json`, v1);
      const stored = await rawState(page);
      expect(stored.site.headline).toBe("V1 imported headline");
      expect((stored.sites ?? []).filter((s) => s.slug !== "default-site")).toEqual([]);
      await openView(page, /站点生成/);
      await expect(row(page, "default-site")).toBeVisible();
      await expect(row(page, "s9-alpha")).toHaveCount(0);
      await expect(previewHeading(page)).toHaveText("V1 imported headline");
    }

    await importBackup("multi-site.json", multi);
    await openView(page, /站点生成/);
    await expect(row(page, "s9-alpha")).toBeVisible();
    await expect(row(page, "s9-bravo")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("S7 assortment: keyboard reorder and per-site flags stay isolated across reload", async ({ page }) => {
    await switchTo(page, "s9-alpha");
    await addToAssortment(page, "Aster Daily Tote");
    await addToAssortment(page, "Moss Candle No. 3");
    expect(await assortmentNames(page)).toEqual(["Aster Daily Tote", "Moss Candle No. 3"]);

    // Alt+ArrowUp on the focused row moves Candle above Tote (SiteAssortmentPanel onRowKeyDown).
    await assortmentList(page).getByRole("button", { name: "上移 Moss Candle No. 3" }).focus();
    await page.keyboard.press("Alt+ArrowUp");
    await expect.poll(() => assortmentNames(page)).toEqual(["Moss Candle No. 3", "Aster Daily Tote"]);
    await expect(assortmentList(page).getByRole("button", { name: "上移 Moss Candle No. 3" })).toBeDisabled();

    await assortmentList(page).getByLabel("Aster Daily Tote 选品标记").selectOption("excluded");
    await assortmentList(page).locator('li[data-product-id="p-candle"] input[type="checkbox"]').check();
    await saveAssortmentIfDirty(page);

    await switchTo(page, "s9-bravo");
    await addToAssortment(page, "Aster Daily Tote");
    await expect(assortmentList(page).getByLabel("Aster Daily Tote 选品标记")).toHaveValue("assigned");
    await assortmentList(page).getByLabel("Aster Daily Tote 选品标记").selectOption("published");
    await saveAssortmentIfDirty(page);

    await page.reload();
    await openView(page, /站点生成/);
    await switchTo(page, "s9-alpha");
    expect(await assortmentNames(page)).toEqual(["Moss Candle No. 3", "Aster Daily Tote"]);
    await expect(assortmentList(page).getByLabel("Aster Daily Tote 选品标记")).toHaveValue("excluded");
    await expect(assortmentList(page).locator('li[data-product-id="p-candle"] input[type="checkbox"]')).toBeChecked();
    await switchTo(page, "s9-bravo");
    expect(await assortmentNames(page)).toEqual(["Aster Daily Tote"]);
    await expect(assortmentList(page).getByLabel("Aster Daily Tote 选品标记")).toHaveValue("published");
  });

  test("站点概览: totals, readiness rows and linkedSiteId jump to the linked site", async ({ page }) => {
    const raw = await rawState(page);
    const alpha = raw.sites.find((s) => s.slug === "s9-alpha")!;
    const bravo = raw.sites.find((s) => s.slug === "s9-bravo")!;
    const tasks = raw.tasks as Array<Record<string, unknown>>;
    const template = tasks.find((t) => t.state !== "done") ?? tasks[0];
    expect(template).toBeTruthy();
    const linked = { ...template, id: "t-s9-linked", title: "S9 linked task", linkedSiteId: alpha.id };
    delete linked.dedupeKey;
    if (linked.state === "done") linked.state = "todo";
    await page.evaluate(
      ([key, task]) => {
        const s = JSON.parse(localStorage.getItem(key as string) as string);
        s.tasks = [...s.tasks, task];
        localStorage.setItem(key as string, JSON.stringify(s));
      },
      [KEY, linked] as const,
    );
    await page.reload();

    const overview = page.getByTestId("site-overview");
    await openView(page, /总览/);
    await expect(overview).toBeVisible();
    const stats = async () => (await overview.locator("dl dd").allInnerTexts()).map(Number);
    const [total, active, draft, archived] = await stats();
    expect(total).toBe(3);
    expect(archived).toBe(0);
    expect(active + draft + archived).toBe(3);
    const readiness = overview.locator('[data-site-overview-opener^="readiness:"]');
    await expect(readiness).toHaveCount(3);
    for (const text of await overview.getByRole("list").first().getByRole("listitem").allInnerTexts()) {
      expect(text).toMatch(/：\d+/);
    }

    await overview.locator('[data-site-overview-opener="linked:t-s9-linked"]').click();
    await expect(row(page, "s9-alpha")).toHaveAttribute("aria-current", "true");

    await openView(page, /总览/);
    await overview.locator(`[data-site-overview-opener="readiness:${bravo.id}"]`).click();
    await expect(row(page, "s9-bravo")).toHaveAttribute("aria-current", "true");

    await headline(page).fill("S10a unsaved");
    await openView(page, /任务/);
    const taskJump = page.locator('[data-site-overview-opener="task:t-s9-linked"]');
    await expect(taskJump).toHaveAccessibleName("前往关联站点");
    await taskJump.click();
    const prompt = page.getByRole("dialog", { name: "当前站点有未保存的更改" });
    await prompt.getByRole("button", { name: "取消" }).click();
    await expect(taskJump).toBeFocused();
    await taskJump.click();
    await prompt.getByRole("button", { name: "放弃更改并切换" }).click();
    await expect(row(page, "s9-alpha")).toHaveAttribute("aria-current", "true");

    // Archiving Bravo moves it into the archived total and out of the readiness rows.
    await row(page, "s9-bravo").getByRole("button", { name: "归档站点" }).click();
    await page.getByTestId("site-archive-dialog").getByRole("button", { name: "确认归档" }).click();
    await openView(page, /总览/);
    await expect.poll(async () => (await stats())[3]).toBe(1);
    expect((await stats())[0]).toBe(3);
    await expect(readiness).toHaveCount(2);
    await expect(overview).toBeVisible();
    await expect(overview.locator(`[data-site-overview-opener="readiness:${bravo.id}"]`)).toHaveCount(0);
    await openView(page, /运营自动化/);
    await expect(page.getByText("覆盖 2 个启用站点", { exact: true })).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// Real backend, two clients: the API client fills the tenant to the 50-site
// cap; the browser client must refuse a further create with S1 copy and keep
// the form contents and the directory unchanged.

const API = "/api/v1";
const PASS = "FixturePass!2026";

test.describe("M2-S9 real-backend multi-site", () => {
  test("50-site cap: UI create is refused with SITE_LIMIT_EXCEEDED copy, data kept", async ({ page, request }) => {
    test.setTimeout(180_000);
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const email = `m2s9-cap-${id}@fixture.example`;
    const reg = await request.post(`${API}/auth/register`, {
      data: { email, password: PASS, displayName: "M2S9 Cap", tenantName: `M2S9 cap ${id.slice(-6)}` },
    });
    expect(reg.status(), await reg.text()).toBe(201);
    const owner = (await reg.json()) as { token: string; tenant: { id: string } };
    const headers = (k: string) => ({ authorization: `Bearer ${owner.token}`, "Idempotency-Key": k });

    // Client 2 (API): create sites until the server reports the cap.
    let created = 0;
    for (let i = 0; i < 60; i += 1) {
      const res = await request.post(`${API}/tenants/${owner.tenant.id}/sites`, {
        headers: headers(`cap-${id}-${i}`),
        data: { name: `Cap ${i}` },
      });
      if (res.status() === 422) {
        const body = (await res.json()) as { code?: string; error?: { code?: string } };
        expect(body.error?.code ?? body.code).toBe("SITE_LIMIT_EXCEEDED");
        break;
      }
      expect(res.status(), await res.text()).toBe(201);
      created += 1;
    }
    // The default site counts toward the 50 non-archived sites (repository.ts checkCapacity),
    // so exactly 49 creates succeed and the 50th is refused.
    expect(created).toBe(49);

    // Client 1 (browser): sign in and try one more create.
    await page.goto("/");
    await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "云端与 AI" }).click();
    await expect(page.getByTestId("server-health-badge")).toContainText("服务端已就绪");
    await page.getByRole("tab", { name: "登录已有租户" }).click();
    await page.getByLabel("邮箱账号").fill(email);
    await page.getByLabel("登录密码（至少 8 位）").fill(PASS);
    await page.getByRole("button", { name: "登录服务端" }).click();
    await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();

    await openView(page, /站点生成/);
    const refresh = directory(page).getByRole("button", { name: /刷新站点目录/ });
    await expect(refresh).toBeEnabled({ timeout: 15_000 });
    await refresh.click();
    await expect(refresh).toBeEnabled({ timeout: 15_000 });
    await expect(directory(page).getByRole("button", { name: "切换站点" }).first()).toBeVisible();
    const before = await directory(page).getByRole("listitem").count();

    const createRes = page.waitForResponse(
      (r) => /\/sites$/.test(r.url()) && r.request().method() === "POST",
    );
    await directory(page).getByRole("button", { name: "新建站点" }).click();
    const form = page.getByTestId("site-form-dialog");
    await form.getByLabel("站点名称", { exact: true }).fill("超出上限站点");
    await form.getByLabel("站点标识（slug）", { exact: true }).fill(`over-cap-${id.slice(-6)}`);
    await form.getByRole("button", { name: "保存", exact: true }).click();
    expect((await createRes).status()).toBe(422);
    await expect(page.getByText("本次操作将使租户的非归档站点超过 50 个").first()).toBeVisible();
    await expect(page.getByText("Tenant site limit reached")).toHaveCount(0);
    if (await form.isVisible()) {
      await expect(form.getByLabel("站点名称", { exact: true })).toHaveValue("超出上限站点");
      await form.getByRole("button", { name: "取消", exact: true }).click();
    }
    await expect(directory(page).getByRole("listitem")).toHaveCount(before);
    await expect(directory(page)).not.toContainText("超出上限站点");
  });
});

// ---------------------------------------------------------------------------
// Slice 2A-bis (real backend, two isolated browser contexts on one tenant):
// A/B products, headings, previews, isolated release restore, rapid switches
// and the cloud dirty-switch dialog. Client 1 writes through the UI; Client 2
// reloads, pulls and switches to observe what the server holds.

const SESSION_KEY = "businesshub-cloud-session:v1";

interface CloudTenant {
  email: string;
  token: string;
  tenantId: string;
}

async function registerCloudTenant(browser: Browser, id: string): Promise<CloudTenant> {
  const ctx = await browser.newContext();
  try {
    const email = `m2s9-ab-${id}@fixture.example`;
    const reg = await ctx.request.post(`${API}/auth/register`, {
      data: { email, password: PASS, displayName: "M2S9 AB", tenantName: `M2S9 ab ${id.slice(-6)}` },
    });
    expect(reg.status(), await reg.text()).toBe(201);
    const body = (await reg.json()) as { token: string; tenant: { id: string } };
    return { email, token: body.token, tenantId: body.tenant.id };
  } finally {
    await ctx.close();
  }
}

async function cloudPull(page: Page) {
  const pulled = page.waitForResponse((r) => /\/workspace$/.test(r.url()) && r.request().method() === "GET");
  await page.getByRole("button", { name: "从服务端拉取最新工作区" }).click();
  expect((await pulled).status()).toBe(200);
  await expect(page.getByText(/已拉取服务端工作区版本 r\d+/)).toBeVisible();
}

async function openCloudDirectory(page: Page) {
  await openView(page, /站点生成/);
  const refresh = directory(page).getByRole("button", { name: /刷新站点目录/ });
  await expect(refresh).toBeEnabled({ timeout: 15_000 });
  await refresh.click();
  await expect(refresh).toBeEnabled({ timeout: 15_000 });
  await expect(directory(page)).not.toHaveAttribute("aria-busy", "true");
  await expect(row(page, "default-site")).toBeVisible();
}

async function cloudSignIn(ctx: BrowserContext, tenant: CloudTenant, errors: string[], openDirectory = true) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await openView(page, /云端与 AI/);
  await expect(page.getByTestId("server-health-badge")).toContainText("服务端已就绪");
  await page.getByRole("tab", { name: "登录已有租户" }).click();
  await page.getByLabel("邮箱账号").fill(tenant.email);
  await page.getByLabel("登录密码（至少 8 位）").fill(PASS);
  const login = page.waitForResponse((r) => r.url().endsWith("/api/v1/auth/login") && r.request().method() === "POST");
  await page.getByRole("button", { name: "登录服务端" }).click();
  expect((await login).status()).toBe(200);
  await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();
  const token = await page.evaluate(
    (k) => (JSON.parse(sessionStorage.getItem(k) ?? "null") as { token?: string } | null)?.token,
    SESSION_KEY,
  );
  expect(token).toBeTruthy();
  await cloudPull(page);
  if (openDirectory) await openCloudDirectory(page);
  return page;
}

/** Client 2 re-reads the server: reload (session kept per tab), pull, refresh the directory. */
async function cloudRefresh(page: Page) {
  await page.reload();
  await openView(page, /云端与 AI/);
  await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();
  await cloudPull(page);
  await openCloudDirectory(page);
}

async function cloudCreateSite(page: Page, name: string, slug: string) {
  const created = page.waitForResponse((r) => /\/sites$/.test(r.url()) && r.request().method() === "POST");
  await directory(page).getByRole("button", { name: "新建站点" }).click();
  const form = page.getByTestId("site-form-dialog");
  await form.getByLabel("站点名称", { exact: true }).fill(name);
  await form.getByLabel("站点标识（slug）", { exact: true }).fill(slug);
  await form.getByRole("button", { name: "保存", exact: true }).click();
  const res = await created;
  expect(res.status(), await res.text()).toBe(201);
  await expect(form).toHaveCount(0);
  await expect(row(page, slug)).toBeVisible();
  return ((await res.json()) as { site: { id: string } }).site.id;
}

const sitePatched = (page: Page, siteId: string) =>
  page.waitForResponse(
    (r) => r.url().includes(`/sites/${encodeURIComponent(siteId)}`) && r.request().method() === "PATCH" && r.status() < 300,
  );

async function cloudSwitchTo(page: Page, slug: string) {
  // The current site's row has no 切换站点 button.
  if ((await row(page, slug).getAttribute("aria-current")) !== "true") await switchButton(page, slug).click();
  await expect(row(page, slug)).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("builder-cloud-unresolved")).toHaveCount(0);
}

/** Client 1: assign one product, set the heading, Save (server PATCH), publish a release. */
async function cloudBuildAndPublish(page: Page, siteId: string, product: string, title: string) {
  await addToAssortment(page, product);
  await saveAssortmentIfDirty(page);
  await headline(page).fill(title);
  await expect(previewHeading(page)).toHaveText(title);
  const saved = sitePatched(page, siteId);
  await page.getByRole("button", { name: "生成并保存草稿" }).click();
  await saved;
  await expect(page.getByTestId("builder-cloud-error")).toHaveCount(0);
  await expectSiteShows(page, title, product);
  const released = page.waitForResponse(
    (r) => /\/releases$/.test(r.url()) && r.request().method() === "POST",
  );
  const publish = page.getByTestId("builder-cloud-publish");
  await expect(publish).toBeEnabled();
  await publish.click();
  const res = await released;
  expect(res.status(), await res.text()).toBe(200);
  await expect(page.getByTestId("builder-cloud-error")).toHaveCount(0);
}

async function expectSiteShows(page: Page, title: string, product: string, other?: string) {
  await expect(headline(page)).toHaveValue(title);
  await expect(previewHeading(page)).toHaveText(title);
  await expect(previewCards(page)).toHaveCount(1);
  await expect(previewCards(page).first()).toContainText(product);
  await expect(assortmentList(page)).toContainText(product);
  if (other) {
    await expect(assortmentList(page)).not.toContainText(other);
    await expect(previewCards(page).first()).not.toContainText(other);
  }
}

async function siteDetail(ctx: BrowserContext, tenant: CloudTenant, siteId: string) {
  const res = await ctx.request.get(`${API}/tenants/${tenant.tenantId}/sites/${encodeURIComponent(siteId)}`, {
    headers: { authorization: `Bearer ${tenant.token}` },
  });
  expect(res.status(), await res.text()).toBe(200);
  // traceId is per request; everything else must be byte-for-byte stable.
  const { traceId: _traceId, ...detail } = (await res.json()) as Record<string, unknown>;
  return detail;
}

function findKey(value: unknown, key: string): unknown {
  if (!value || typeof value !== "object") return undefined;
  if (key in (value as Record<string, unknown>)) return (value as Record<string, unknown>)[key];
  for (const child of Object.values(value as Record<string, unknown>)) {
    const hit = findKey(child, key);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

async function masterProducts(ctx: BrowserContext, tenant: CloudTenant) {
  const res = await ctx.request.get(`${API}/tenants/${tenant.tenantId}/workspace`, {
    headers: { authorization: `Bearer ${tenant.token}` },
  });
  expect(res.status(), await res.text()).toBe(200);
  const products = findKey(await res.json(), "products");
  expect(Array.isArray(products)).toBe(true);
  return products;
}

/** Shared setup: fresh tenant, two signed-in clients, Client 1 builds and publishes A and B. */
async function cloudAB(browser: Browser) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const tenant = await registerCloudTenant(browser, id);
  const ctx1 = await browser.newContext();
  const ctx2 = await browser.newContext();
  const errors: string[] = [];
  const c1 = await cloudSignIn(ctx1, tenant, errors);
  const c2 = await cloudSignIn(ctx2, tenant, errors);
  await cloudSwitchTo(c2, "default-site");
  const defaultHeadline = await headline(c2).inputValue();

  const a = `s9a-${id.slice(-6)}`;
  const b = `s9b-${id.slice(-6)}`;
  const alphaId = await cloudCreateSite(c1, `S9 Cloud Alpha ${id}`, a);
  const bravoId = await cloudCreateSite(c1, `S9 Cloud Bravo ${id}`, b);
  await cloudSwitchTo(c1, a);
  await cloudBuildAndPublish(c1, alphaId, "Aster Daily Tote", `Alpha cloud ${id}`);
  await cloudSwitchTo(c1, b);
  await cloudBuildAndPublish(c1, bravoId, "Moss Candle No. 3", `Bravo cloud ${id}`);
  return { id, tenant, ctx1, ctx2, c1, c2, a, b, alphaId, bravoId, defaultHeadline, errors };
}

test.describe("M2-S9 real-backend two-client multi-site (Slice 2A-bis)", () => {
  test.beforeEach(() => {
    test.setTimeout(240_000);
  });

  test("two clients: A/B products, headings, previews with zero bleed; isolated release restore", async ({ browser }) => {
    const s = await cloudAB(browser);
    const alpha1 = `Alpha cloud ${s.id}`;
    const bravo1 = `Bravo cloud ${s.id}`;
    try {
      // Client 2 observes both sites and an untouched default site.
      await cloudRefresh(s.c2);
      await cloudSwitchTo(s.c2, s.a);
      await expectSiteShows(s.c2, alpha1, "Aster Daily Tote", "Moss Candle No. 3");
      await cloudSwitchTo(s.c2, s.b);
      await expectSiteShows(s.c2, bravo1, "Moss Candle No. 3", "Aster Daily Tote");
      await cloudSwitchTo(s.c2, "default-site");
      await expect(headline(s.c2)).toHaveValue(s.defaultHeadline);
      await expect(previewHeading(s.c2)).not.toHaveText(alpha1);
      await expect(previewHeading(s.c2)).not.toHaveText(bravo1);

      const bravoBefore = await siteDetail(s.ctx1, s.tenant, s.bravoId);
      const productsBefore = await masterProducts(s.ctx1, s.tenant);

      // Client 1 mutates Site A, saves, then restores A's published release through the UI.
      await cloudSwitchTo(s.c1, s.a);
      await headline(s.c1).fill(`Alpha mutated ${s.id}`);
      const saved = sitePatched(s.c1, s.alphaId);
      await s.c1.getByRole("button", { name: "生成并保存草稿" }).click();
      await saved;
      await expect(previewHeading(s.c1)).toHaveText(`Alpha mutated ${s.id}`);
      const restoreButtons = s.c1.getByTestId("release-history-panel").getByRole("button", { name: /^恢复版本 #\d+$/ });
      await expect(restoreButtons).toHaveCount(1);
      const restored = s.c1.waitForResponse(
        (r) => /\/releases\/[^/]+\/restore$/.test(r.url()) && r.request().method() === "POST",
      );
      await restoreButtons.first().click();
      await s.c1.getByTestId("confirm-restore-btn").click();
      const res = await restored;
      expect(res.status(), await res.text()).toBeLessThan(300);
      await expectSiteShows(s.c1, alpha1, "Aster Daily Tote", "Moss Candle No. 3");
      await expect(s.c1.getByTestId("builder-cloud-error")).toHaveCount(0);

      // Site B, its revision and the master catalog are untouched on the server.
      expect(await siteDetail(s.ctx1, s.tenant, s.bravoId)).toEqual(bravoBefore);
      expect(await masterProducts(s.ctx1, s.tenant)).toEqual(productsBefore);

      // Client 2 sees A reverted, B unchanged, default untouched.
      await cloudRefresh(s.c2);
      await cloudSwitchTo(s.c2, s.a);
      await expectSiteShows(s.c2, alpha1, "Aster Daily Tote", "Moss Candle No. 3");
      await cloudSwitchTo(s.c2, s.b);
      await expectSiteShows(s.c2, bravo1, "Moss Candle No. 3", "Aster Daily Tote");
      await cloudSwitchTo(s.c2, "default-site");
      await expect(headline(s.c2)).toHaveValue(s.defaultHeadline);
      expect(s.errors).toEqual([]);
    } finally {
      await s.ctx2.close();
      await s.ctx1.close();
    }
  });

  test("real backend: rapid switches settle on the last site; cloud dirty switch Esc/Cancel/Discard/Save", async ({ browser }) => {
    const s = await cloudAB(browser);
    const alpha1 = `Alpha cloud ${s.id}`;
    const bravo1 = `Bravo cloud ${s.id}`;
    try {
      // Rapid clicks across A / B / default: the last click wins, no stale hydration overwrite.
      for (const slug of [s.a, s.b, "default-site", s.a, s.b, "default-site", s.b, s.a]) {
        await switchButton(s.c1, slug).click();
      }
      await expect(row(s.c1, s.a)).toHaveAttribute("aria-current", "true");
      await expectSiteShows(s.c1, alpha1, "Aster Daily Tote", "Moss Candle No. 3");
      for (const slug of [s.b, s.a, "default-site", s.a, s.b]) {
        await switchButton(s.c1, slug).click();
      }
      await expect(row(s.c1, s.b)).toHaveAttribute("aria-current", "true");
      await expectSiteShows(s.c1, bravo1, "Moss Candle No. 3", "Aster Daily Tote");

      // Dirty edit on A: Esc and Cancel keep it with focus on the opener.
      await cloudSwitchTo(s.c1, s.a);
      await headline(s.c1).fill(`Unsaved Alpha ${s.id}`);
      const dialog = s.c1.getByRole("dialog", { name: "当前站点有未保存的更改" });
      await switchButton(s.c1, s.b).click();
      await expect(dialog).toBeVisible();
      await s.c1.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(switchButton(s.c1, s.b)).toBeFocused();
      await expect(row(s.c1, s.a)).toHaveAttribute("aria-current", "true");
      await expect(headline(s.c1)).toHaveValue(`Unsaved Alpha ${s.id}`);
      await switchButton(s.c1, s.b).click();
      await dialog.getByRole("button", { name: "取消" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(switchButton(s.c1, s.b)).toBeFocused();
      await expect(headline(s.c1)).toHaveValue(`Unsaved Alpha ${s.id}`);

      // Discard drops it: nothing is PATCHed and A still shows its saved heading.
      let alphaPatches = 0;
      s.c1.on("request", (r) => {
        if (r.method() === "PATCH" && r.url().includes(`/sites/${encodeURIComponent(s.alphaId)}`)) alphaPatches += 1;
      });
      await switchButton(s.c1, s.b).click();
      await dialog.getByRole("button", { name: "放弃更改并切换" }).click();
      await expect(row(s.c1, s.b)).toHaveAttribute("aria-current", "true");
      await expectSiteShows(s.c1, bravo1, "Moss Candle No. 3");
      await cloudSwitchTo(s.c1, s.a);
      await expect(headline(s.c1)).toHaveValue(alpha1);
      expect(alphaPatches).toBe(0);

      // Save persists to the server, and Client 2 observes it after a refresh.
      const savedTitle = `Saved Alpha ${s.id}`;
      await headline(s.c1).fill(savedTitle);
      const saved = sitePatched(s.c1, s.alphaId);
      await switchButton(s.c1, s.b).click();
      await dialog.getByRole("button", { name: "保存并切换" }).click();
      await saved;
      await expect(row(s.c1, s.b)).toHaveAttribute("aria-current", "true");
      await expect(headline(s.c1)).toHaveValue(bravo1);
      await cloudSwitchTo(s.c1, s.a);
      await expect(headline(s.c1)).toHaveValue(savedTitle);

      await cloudRefresh(s.c2);
      await cloudSwitchTo(s.c2, s.a);
      await expect(headline(s.c2)).toHaveValue(savedTitle);
      await expect(previewHeading(s.c2)).toHaveText(savedTitle);
      await cloudSwitchTo(s.c2, s.b);
      await expectSiteShows(s.c2, bravo1, "Moss Candle No. 3", "Aster Daily Tote");
      await cloudSwitchTo(s.c2, "default-site");
      await expect(headline(s.c2)).toHaveValue(s.defaultHeadline);
      expect(s.errors).toEqual([]);
    } finally {
      await s.ctx2.close();
      await s.ctx1.close();
    }
  });
});

// ---------------------------------------------------------------------------
// Slice 2B: source veto and human recovery, and sites-index.json contents.
// A merchant listing-source file replaced through the UI vetoes Site A; clearing
// the veto holds A as RELIST_REQUIRED (no silent auto-relist) until a person
// confirms 确认重新收录. The downloaded manifest bytes are checked at every step.

interface ManifestEntry {
  siteId: string;
  slug: string;
  name: string;
  releaseId: string;
  releaseVersion: number;
}
type SourceEntry = { siteId: string; allowListing: boolean };
type ListingView = "listed" | "vetoed" | "held";

const manifestEntry = (siteId: string, slug: string, name: string, releaseId: unknown = expect.any(String)) => ({
  siteId,
  slug,
  name,
  releaseId,
  releaseVersion: 1,
});

async function uploadListingSource(page: Page, revision: number, sites: SourceEntry[], cloud: boolean) {
  const put = cloud
    ? page.waitForResponse((r) => /\/sites\/listing-source$/.test(r.url()) && r.request().method() === "PUT")
    : null;
  await page.getByTestId("listing-source-input").setInputFiles({
    name: `listing-source-r${revision}.json`,
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 1, revision, sites }), "utf8"),
  });
  const dialog = page.getByTestId("listing-source-confirm");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(`文件：listing-source-r${revision}.json`);
  await expect(dialog).toContainText(`版本：${revision}`);
  await expect(dialog).toContainText(`站点条目：${sites.length}`);
  await expect(dialog).toContainText("确认替换商户收录数据源");
  await expect(dialog).toContainText("仅读取所选 UTF-8 JSON 文件内容并整份替换当前快照，不访问本地路径、外部链接或后台文件。");
  await expect(dialog.getByRole("button", { name: "取消", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "上传并替换数据源", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  if (put) {
    const res = await put;
    expect(res.status(), await res.text()).toBe(200);
    expect(JSON.parse(res.request().postData() ?? "null")).toMatchObject({ schemaVersion: 1, revision });
  }
}

async function expectListing(page: Page, slug: string, view: ListingView) {
  const r = row(page, slug);
  await expect(r).toBeVisible();
  if (view === "listed") {
    await expect(r).toContainText("已收录");
    await expect(r).not.toContainText("已移出收录");
    await expect(r).not.toContainText("商户数据源禁收");
    await expect(r).not.toContainText("待人工确认重新收录");
    await expect(r.getByRole("button", { name: "确认重新收录" })).toHaveCount(0);
  } else {
    await expect(r).toContainText("已移出收录");
    await expect(r).not.toContainText(/(^|[^出])已收录/);
    if (view === "vetoed") {
      await expect(r).toContainText("商户数据源禁收");
      await expect(r).not.toContainText("待人工确认重新收录");
    } else {
      await expect(r).toContainText("待人工确认重新收录");
      await expect(r).not.toContainText("商户数据源禁收");
      await expect(r.getByRole("button", { name: "确认重新收录" })).toBeVisible();
    }
  }
}

async function filterListing(page: Page, value: string, visible: string[], hidden: string[]) {
  await directory(page).getByLabel("收录状态").selectOption(value);
  for (const slug of visible) await expect(row(page, slug)).toBeVisible();
  for (const slug of hidden) await expect(row(page, slug)).toHaveCount(0);
  await directory(page).getByLabel("收录状态").selectOption("all");
}

/** Clicks 导出 sites-index.json and returns the downloaded UTF-8 bytes, parsed. */
async function downloadSitesIndex(page: Page) {
  const pending = page.waitForEvent("download");
  await page.getByTestId("site-manifest-export").click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("sites-index.json");
  const raw = readFileSync(await download.path());
  expect([...raw.subarray(0, 3)]).not.toEqual([0xef, 0xbb, 0xbf]);
  const text = raw.toString("utf8");
  const parsed = JSON.parse(text) as { schemaVersion: number; sites: ManifestEntry[] };
  // Deterministic serialisation: compact JSON plus one trailing newline.
  expect(text).toBe(`${JSON.stringify(parsed)}\n`);
  return { text, parsed };
}

async function apiManifest(ctx: BrowserContext, tenant: CloudTenant) {
  const res = await ctx.request.get(`${API}/tenants/${tenant.tenantId}/sites/manifest?download=1`, {
    headers: { authorization: `Bearer ${tenant.token}` },
  });
  expect(res.status()).toBe(200);
  expect(res.headers()["content-disposition"]).toContain('filename="sites-index.json"');
  return res.text();
}

async function relistSite(page: Page, slug: string, siteId: string | null) {
  const relisted = siteId
    ? page.waitForResponse(
        (r) => r.url().endsWith(`/sites/${encodeURIComponent(siteId)}/relist`) && r.request().method() === "POST",
      )
    : null;
  await row(page, slug).getByRole("button", { name: "确认重新收录" }).click();
  const dialog = page.getByTestId("site-relist-dialog");
  await expect(dialog).toBeVisible();
  const confirm = dialog.locator(".button-primary");
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  if (relisted) {
    const res = await relisted;
    expect(res.status(), await res.text()).toBeLessThan(300);
    expect(JSON.parse(res.request().postData() ?? "null")).toMatchObject({ confirm: true });
  }
}

test.describe("M2-S9 real-backend source veto and manifest (Slice 2B)", () => {
  test.beforeEach(() => {
    test.setTimeout(300_000);
  });

  test("two clients: UI source veto, held RELIST_REQUIRED, human re-list; manifest bytes track each step", async ({ browser }) => {
    const s = await cloudAB(browser);
    const nameA = `S9 Cloud Alpha ${s.id}`;
    const nameB = `S9 Cloud Bravo ${s.id}`;
    try {
      // Initial: A and B published and listed; default site (no release) is not in the manifest.
      await openCloudDirectory(s.c1);
      await expectListing(s.c1, s.a, "listed");
      await expectListing(s.c1, s.b, "listed");
      const m0 = await downloadSitesIndex(s.c1);
      expect(m0.parsed).toStrictEqual({
        schemaVersion: 1,
        sites: [manifestEntry(s.alphaId, s.a, nameA), manifestEntry(s.bravoId, s.b, nameB)],
      });
      const [alphaRelease, bravoRelease] = m0.parsed.sites.map((e) => e.releaseId);
      expect(alphaRelease).not.toBe(bravoRelease);
      expect(await apiManifest(s.ctx2, s.tenant)).toBe(m0.text);
      expect(await apiManifest(s.ctx2, s.tenant)).toBe(m0.text);

      // Source veto through the UI file replacement: A vetoed, B unaffected.
      await uploadListingSource(s.c1, 1, [
        { siteId: s.alphaId, allowListing: false },
        { siteId: s.bravoId, allowListing: true },
      ], true);
      await openCloudDirectory(s.c1);
      await expectListing(s.c1, s.a, "vetoed");
      await expectListing(s.c1, s.b, "listed");
      await filterListing(s.c1, "delisted", [s.a], [s.b]);
      await filterListing(s.c1, "relistRequired", [], [s.a, s.b]);
      const vetoed = { schemaVersion: 1, sites: [manifestEntry(s.bravoId, s.b, nameB, bravoRelease)] };
      const m1 = await downloadSitesIndex(s.c1);
      expect(m1.parsed).toStrictEqual(vetoed);
      expect(await apiManifest(s.ctx2, s.tenant)).toBe(m1.text);
      await cloudRefresh(s.c2);
      await expectListing(s.c2, s.a, "vetoed");
      await expectListing(s.c2, s.b, "listed");

      // Source clears the veto: A is held as RELIST_REQUIRED, not silently re-listed.
      await uploadListingSource(s.c1, 2, [
        { siteId: s.alphaId, allowListing: true },
        { siteId: s.bravoId, allowListing: true },
      ], true);
      await openCloudDirectory(s.c1);
      await expectListing(s.c1, s.a, "held");
      await expectListing(s.c1, s.b, "listed");
      await filterListing(s.c1, "relistRequired", [s.a], [s.b, "default-site"]);
      await expect(row(s.c1, s.b).getByRole("button", { name: "确认重新收录" })).toHaveCount(0);
      const m2 = await downloadSitesIndex(s.c1);
      expect(m2.parsed).toStrictEqual(vetoed);
      expect(m2.text).toBe(m1.text);

      // Human confirmed recovery: A re-listed with its original release.
      await relistSite(s.c1, s.a, s.alphaId);
      await openCloudDirectory(s.c1);
      await expectListing(s.c1, s.a, "listed");
      await expectListing(s.c1, s.b, "listed");
      await filterListing(s.c1, "relistRequired", [], [s.a, s.b]);
      await filterListing(s.c1, "listed", [s.a, s.b], []);
      const m3 = await downloadSitesIndex(s.c1);
      expect(m3.parsed).toStrictEqual({
        schemaVersion: 1,
        sites: [manifestEntry(s.alphaId, s.a, nameA, alphaRelease), manifestEntry(s.bravoId, s.b, nameB, bravoRelease)],
      });
      expect(m3.text).toBe(m0.text);

      // Client 2 observes the recovered state and downloads identical bytes.
      await cloudRefresh(s.c2);
      await expectListing(s.c2, s.a, "listed");
      await filterListing(s.c2, "relistRequired", [], [s.a, s.b]);
      expect((await downloadSitesIndex(s.c2)).text).toBe(m0.text);

      // Archived sites leave the manifest.
      const archived = s.c1.waitForResponse(
        (r) => r.url().endsWith(`/sites/${encodeURIComponent(s.bravoId)}/archive`) && r.request().method() === "POST",
      );
      await row(s.c1, s.b).getByRole("button", { name: "归档站点" }).click();
      await s.c1.getByTestId("site-archive-dialog").locator(".m2-button-danger").click();
      expect((await archived).status()).toBeLessThan(300);
      const m4 = await downloadSitesIndex(s.c1);
      expect(m4.parsed).toStrictEqual({ schemaVersion: 1, sites: [manifestEntry(s.alphaId, s.a, nameA, alphaRelease)] });
      expect(await apiManifest(s.ctx2, s.tenant)).toBe(m4.text);
      expect(s.errors).toEqual([]);
    } finally {
      await s.ctx2.close();
      await s.ctx1.close();
    }
  });
});

test.describe("M2-S9 local source veto and manifest (Slice 2B)", () => {
  test("local: source veto, held RELIST_REQUIRED, human re-list; sites-index.json tracks each step", async ({ page }) => {
    test.setTimeout(150_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await persistSeed(page);
    await openView(page, /站点生成/);
    await createSite(page, "S9 Alpha", "s9-alpha");
    await createSite(page, "S9 Bravo", "s9-bravo");
    for (const [slug, product, title] of [
      ["s9-alpha", "Aster Daily Tote", "Alpha local listing"],
      ["s9-bravo", "Moss Candle No. 3", "Bravo local listing"],
    ] as const) {
      await switchTo(page, slug);
      await addToAssortment(page, product);
      await buildSiteDraft(page, product, title);
      await saveSnapshot(page);
    }
    const { sites } = await storedSites(page);
    const alphaId = sites.find((x) => x.slug === "s9-alpha")!.id;
    const bravoId = sites.find((x) => x.slug === "s9-bravo")!.id;
    await expectListing(page, "s9-alpha", "listed");
    await expectListing(page, "s9-bravo", "listed");
    const m0 = await downloadSitesIndex(page);
    expect(m0.parsed).toStrictEqual({
      schemaVersion: 1,
      sites: [manifestEntry(alphaId, "s9-alpha", "S9 Alpha"), manifestEntry(bravoId, "s9-bravo", "S9 Bravo")],
    });
    const bravoOnly = { schemaVersion: 1, sites: [manifestEntry(bravoId, "s9-bravo", "S9 Bravo", m0.parsed.sites[1].releaseId)] };

    const sourcePanel = page.getByTestId("listing-source-panel");
    await expect(sourcePanel).toContainText("尚未上传收录数据源");
    await expect(sourcePanel).toContainText("上传商户 UTF-8 JSON 数据源后，系统将按配置生效禁收规则并每 15 分钟自动对账。");
    await expect(sourcePanel.getByRole("button", { name: "上传并替换数据源" })).toBeEnabled();
    const firstTime = "2030-01-01T12:00:00.123Z";
    const nextTime = "2030-01-01T12:03:00.456Z";
    const firstSites = [{ siteId: alphaId, allowListing: false }, { siteId: bravoId, allowListing: true }];
    const firstStamp = "数据源版本 v1 · 更新人 本地用户 · 更新时间（UTC）" + firstTime;
    await page.clock.setFixedTime(new Date(firstTime));
    await uploadListingSource(page, 1, firstSites, false);
    await expect(sourcePanel).toContainText(firstStamp);
    await page.clock.setFixedTime(new Date(nextTime));
    await uploadListingSource(page, 1, firstSites, false);
    await expect(sourcePanel).toContainText(firstStamp);
    await uploadListingSource(page, 1, [], false);
    await expect(sourcePanel).toContainText(firstStamp);
    await sourcePanel.getByRole("searchbox").fill("no-match");
    await expect(sourcePanel).toContainText("未找到匹配的禁收记录");
    await expect(sourcePanel).toContainText("当前搜索或筛选条件下没有匹配的站点禁收记录，请调整条件后查看。");
    await sourcePanel.getByRole("button", { name: "清空筛选条件" }).click();
    await expect(sourcePanel.getByRole("listitem")).toHaveText("S9 Alpha");
    await expectListing(page, "s9-alpha", "vetoed");
    await expectListing(page, "s9-bravo", "listed");
    await filterListing(page, "delisted", ["s9-alpha"], ["s9-bravo"]);
    expect((await downloadSitesIndex(page)).parsed).toStrictEqual(bravoOnly);

    await uploadListingSource(page, 2, [{ siteId: alphaId, allowListing: true }, { siteId: bravoId, allowListing: true }], false);
    await expect(sourcePanel).toContainText("数据源版本 v2 · 更新人 本地用户 · 更新时间（UTC）" + nextTime);
    await expectListing(page, "s9-alpha", "held");
    await filterListing(page, "relistRequired", ["s9-alpha"], ["s9-bravo"]);
    expect((await downloadSitesIndex(page)).parsed).toStrictEqual(bravoOnly);

    await relistSite(page, "s9-alpha", null);
    await expectListing(page, "s9-alpha", "listed");
    await expect(sourcePanel).toContainText("数据源版本 v2 · 更新人 本地用户 · 更新时间（UTC）" + nextTime);
    await page.reload();
    await openView(page, /站点生成/);
    await expectListing(page, "s9-alpha", "listed");
    expect((await downloadSitesIndex(page)).text).toBe(m0.text);
    expect(errors).toEqual([]);
  });
});
for (const outcome of ["success", "failure"] as const) {
  test(`M2-S10a workflow edits survive source GET ${outcome} and another save`, async ({ browser, context }) => {
    const tenant = await registerCloudTenant(browser, "workflow-" + Date.now());
    const errors: string[] = [];
    const page = await cloudSignIn(context, tenant, errors, false);
    // A second site makes completion observable even when the source GET fails.
    const created = await page.request.post(`${API}/tenants/${tenant.tenantId}/sites`, {
      headers: { authorization: `Bearer ${tenant.token}`, "Idempotency-Key": "workflow-" + Date.now() },
      data: { name: "Automation sibling" },
    });
    expect(created.ok()).toBeTruthy();
    let release!: () => void;
    const hold = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/sites/listing-source", async (route) => {
      await hold;
      if (outcome === "failure") return route.fulfill({ status: 503, json: { error: { code: "SERVICE_UNAVAILABLE" } } });
      await route.continue();
    }, { times: 1 });
    const started = page.waitForRequest((r) => r.method() === "GET" && r.url().endsWith("/sites/listing-source"));
    const toggles = page.locator(".automation-row-btns .button-secondary");
    try {
      await openView(page, /运营自动化/);
      await started;
      await expect(toggles.first()).toHaveText("暂停");
      await toggles.first().click();
      await expect(toggles.first()).toHaveText("启用");
    } finally {
      release();
    }
    await expect(page.getByText("覆盖 2 个启用站点", { exact: true })).toBeVisible();
    await expect(toggles.first()).toHaveText("启用");
    await toggles.nth(1).click();
    await expect(toggles.first()).toHaveText("启用");
    const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).workflows, KEY);
    expect(saved.slice(0, 2)).toMatchObject([{ enabled: false }, { enabled: false }]);
    expect(errors).toEqual([]);
  });
}

test("M2-S10a manager source retry, busy state and server provenance", async ({ browser, context }) => {
  const tenant = await registerCloudTenant(browser, "source-" + Date.now());
  const errors: string[] = [];
  const page = await cloudSignIn(context, tenant, errors);
  const panel = page.getByTestId("listing-source-panel");
  await expect(panel).toContainText("尚未上传收录数据源");
  let fail = true;
  let release!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/sites/listing-source", async (route) => {
    if (route.request().method() === "PUT") {
      await hold;
      if (fail) return route.fulfill({ status: 503, json: { error: { code: "SERVICE_UNAVAILABLE" } } });
    }
    await route.continue();
  });
  await page.getByTestId("listing-source-input").setInputFiles({
    name: "sample.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 1, revision: 1, sites: [] })),
  });
  await page.getByTestId("listing-source-confirm").getByRole("button", { name: "上传并替换数据源" }).click();
  const stageHint = panel.getByRole("status").filter({ hasText: "正在校验数据源格式与站点收录规则，请稍候。" });
  try {
    await expect(page.getByRole("button", { name: "校验并替换中…" })).toBeDisabled();
    await expect(panel.locator('[aria-busy="true"]')).toBeVisible();
    await expect(stageHint).toHaveCount(0);
    await expect(stageHint).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole("button", { name: "校验并替换中…" })).toBeDisabled();
    await expect(panel.locator('[aria-busy="true"]')).toBeVisible();
  } finally {
    release();
  }
  await expect(stageHint).toHaveCount(0);
  await expect(panel).toContainText("数据源加载或提交失败");
  await expect(panel).toContainText("暂时无法读取或替换商户收录数据源，上一版已生效快照与站点草稿均未受影响。");
  await panel.getByRole("button", { name: "重新加载" }).click();
  await expect(panel).toContainText("尚未上传收录数据源");
  fail = false;
  const accepted = page.waitForResponse((r) => r.url().endsWith("/sites/listing-source") && r.request().method() === "GET" && r.ok());
  await uploadListingSource(page, 1, [], true);
  const snapshot = await (await accepted).json();
  await expect(panel).toContainText(`数据源版本 v1 · 更新人 M2S9 AB · 更新时间（UTC）${new Date(snapshot.updatedAt).toISOString()}`);
  await expect(panel).not.toContainText(snapshot.updatedBy);
  await page.route("**/sites/listing-source", (route) =>
    route.fulfill({ status: 503, json: { error: { code: "SERVICE_UNAVAILABLE" } } }),
  );
  await openCloudDirectory(page);
  await expect(panel).toContainText("数据源加载或提交失败");
  await expect(panel).toContainText("数据源版本 v1");
  await page.unroute("**/sites/listing-source");
  await panel.getByRole("button", { name: "重新加载" }).click();
  await expect(panel).toContainText("数据源版本 v1 · 更新人 M2S9 AB");
  await expect(panel.getByRole("alert")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("M2-S10a default site confirmation, success and conflict use the display name", async ({ browser, context }) => {
  const tenant = await registerCloudTenant(browser, "copy-" + Date.now());
  const page = await cloudSignIn(context, tenant, []);
  await openView(page, /云端与 AI/);
  const upload = page.getByRole("button", { name: "将当前本地数据迁入服务端" });
  const messages: string[] = [];
  page.on("dialog", async (dialog) => {
    messages.push(dialog.message());
    await dialog.accept();
  });
  await upload.click();
  const toast = page.getByText(/已将本地站点数据上传到默认站点/);
  await expect(toast).toBeVisible();
  await expect(toast).not.toContainText("site-default");
  await page.route("**/sites/site-default", (route) => route.request().method() === "PATCH"
    ? route.fulfill({ status: 409, json: { error: { code: "VERSION_CONFLICT", message: "conflict" } } })
    : route.continue());
  await upload.click();
  const banner = page.getByTestId("cloud-error-banner");
  await expect(banner).toContainText("默认站点的版本已变化");
  await expect(banner).not.toContainText("site-default");
  expect(messages).toHaveLength(2);
  for (const message of messages) {
    expect(message).toContain("默认站点");
    expect(message).not.toContain("site-default");
  }
});
