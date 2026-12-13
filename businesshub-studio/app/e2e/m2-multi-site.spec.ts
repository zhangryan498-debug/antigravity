import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect, type Page } from "@playwright/test";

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

    // Archiving Bravo moves it into the archived total and out of the readiness rows.
    await row(page, "s9-bravo").getByRole("button", { name: "归档站点" }).click();
    await page.getByTestId("site-archive-dialog").getByRole("button", { name: "确认归档" }).click();
    await openView(page, /总览/);
    await expect.poll(async () => (await stats())[3]).toBe(1);
    expect((await stats())[0]).toBe(3);
    await expect(readiness).toHaveCount(2);
    await expect(overview.locator(`[data-site-overview-opener="readiness:${bravo.id}"]`)).toHaveCount(0);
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
        expect(((await res.json()) as { code?: string; error?: { code?: string } }).error?.code ??
          ((await res.json()) as { code?: string }).code).toBe("SITE_LIMIT_EXCEEDED");
        break;
      }
      expect(res.status(), await res.text()).toBe(201);
      created += 1;
    }
    expect(created).toBeGreaterThan(0);
    expect(created).toBeLessThanOrEqual(50);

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
