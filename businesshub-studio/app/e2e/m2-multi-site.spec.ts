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
