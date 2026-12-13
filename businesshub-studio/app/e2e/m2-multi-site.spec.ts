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
});
