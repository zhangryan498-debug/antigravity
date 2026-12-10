import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

// WS1 slice 9 (P1-2 + CF-3): the Overview <h1> is built from the current
// context, never a fixed greeting. Source of truth:
// artifacts/ws1-visual-study-2026-12-02/impl/slice-6/copy.md lines 68-81
// (SHA-256 C945...A387) and proposal.md line 62 check (2).
//   local:  `${site.brand.trim() || "Atelier Noma"} · 运营总览`
//   cloud:  `${user.displayName.trim() || tenant.name.trim() || site.brand.trim() || "Atelier Noma"} · 运营总览`
// Every expectedTitle below is computed from the test's own data with these
// rules, then compared byte-exact with the rendered innerText.

const STORAGE_KEY = "businesshub-studio:v1";
const SESSION_KEY = "businesshub-cloud-session:v1";
const SEED_BRAND = "NOMA";
const SUFFIX = " · 运营总览";
const OUT = process.env.WS1_SCREENS_DIR;

function localTitle(brand: string) {
  return `${brand.trim() || "Atelier Noma"}${SUFFIX}`;
}

function cloudTitle(displayName: string, tenantName: string, brand: string) {
  return `${displayName.trim() || tenantName.trim() || brand.trim() || "Atelier Noma"}${SUFFIX}`;
}

async function expectOverviewTitle(page: Page, expectedTitle: string, shot?: string) {
  const h1 = page.getByRole("heading", { level: 1, name: expectedTitle, exact: true });
  await expect(h1).toBeVisible();
  await expect(h1).toHaveText(expectedTitle, { useInnerText: true });
  const shown = await h1.evaluate((el) => (el as HTMLElement).innerText);
  expect(shown).toBe(expectedTitle);
  expect(Buffer.from(shown, "utf8").equals(Buffer.from(expectedTitle, "utf8"))).toBe(true);
  if (OUT && shot) {
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: join(OUT, `slice-9-${shot}.png`) });
  }
}

// Persist the seed state with one real automation run (same convention as
// automation-runs.spec.ts), so the workspace brand can then be rewritten.
async function materialize(page: Page) {
  await page.goto("/");
  const menu = page.getByRole("button", { name: "打开菜单" });
  if (await menu.isVisible().catch(() => false)) await menu.click();
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /运营自动化/ })
    .click();
  await page
    .locator(".automation-row")
    .filter({ has: page.locator('.automation-copy strong:text-is("低库存检查")') })
    .getByRole("button", { name: "试运行" })
    .click();
  await expect(page.locator(".run-row")).toHaveCount(1);
}

async function setBrand(page: Page, brand: string) {
  await page.evaluate(
    ([key, value]) => {
      const state = JSON.parse(localStorage.getItem(key)!);
      state.site.brand = value;
      localStorage.setItem(key, JSON.stringify(state));
    },
    [STORAGE_KEY, brand] as const,
  );
  await page.reload();
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!).site.brand as string,
    STORAGE_KEY,
  );
  expect(stored).toBe(brand);
}

let pageErrors: string[] = [];
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

test("signed-out default seed workspace renders NOMA · 运营总览", async ({ page }) => {
  await page.goto("/");
  expect(await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)).toBeNull();
  const expectedTitle = localTitle(SEED_BRAND);
  expect(expectedTitle).toBe("NOMA · 运营总览");
  await expectOverviewTitle(page, expectedTitle, "local-seed");
});

test("signed-out custom workspace name Miko 工作室 renders its own title", async ({ page }) => {
  await materialize(page);
  const brand = "Miko 工作室";
  await setBrand(page, brand);
  const expectedTitle = localTitle(brand);
  expect(expectedTitle).toBe("Miko 工作室 · 运营总览");
  await expectOverviewTitle(page, expectedTitle, "local-custom");
});

for (const [label, brand] of [
  ["empty", ""],
  ["whitespace", "   "],
] as const) {
  // The title rule maps an empty/whitespace brand to "Atelier Noma · 运营总览",
  // but such a state never reaches Overview: the persisted-state schema
  // (src/domain/model.ts:134, brand: z.string().trim().min(1)) rejects it and
  // the app shows the data-protection dialog instead. Assert that real
  // behaviour, and that no Overview <h1> (old greeting or new title) renders.
  test(`signed-out ${label} workspace name is refused before Overview (fallback unreachable)`, async ({
    page,
  }) => {
    await materialize(page);
    await setBrand(page, brand);
    expect(localTitle(brand)).toBe("Atelier Noma · 运营总览");
    const dialog = page.getByRole("alertdialog", { name: "数据读取异常" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("site.brand");
    await expect(page.getByRole("heading", { level: 1, name: /运营总览/ })).toHaveCount(0);
    if (OUT) {
      mkdirSync(OUT, { recursive: true });
      await page.screenshot({ path: join(OUT, `slice-9-local-${label}-refused.png`) });
    }
  });
}

test("signed-in cloud session uses operator name, then tenant, then workspace; sign-out returns to local", async ({
  page,
}) => {
  const displayName = "Lin";
  const tenantName = "Lin 云端租户";
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: "云端与 AI" })
    .click();
  await expect(page.getByTestId("server-health-badge")).toContainText("服务端已就绪");
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page
    .getByLabel("邮箱账号")
    .fill(`ws1-s9-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@atelier.example`);
  await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
  await page.getByLabel("操作人姓名").fill(displayName);
  await page.getByLabel("新商家租户名称").fill(tenantName);
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.locator(".demo-banner")).toContainText(tenantName);

  // Reload: the view resets to Overview and the session is restored.
  await page.reload();
  const session = await page.evaluate(
    (k) => JSON.parse(sessionStorage.getItem(k)!) as { user: { displayName: string }; tenant: { name: string } },
    SESSION_KEY,
  );
  expect(session.user.displayName).toBe(displayName);
  expect(session.tenant.name).toBe(tenantName);
  const signedIn = cloudTitle(session.user.displayName, session.tenant.name, SEED_BRAND);
  expect(signedIn).toBe("Lin · 运营总览");
  await expectOverviewTitle(page, signedIn, "cloud-operator");

  // Blank display name falls back to the tenant name.
  const rewrite = async (patch: { displayName?: string; tenantName?: string }) => {
    await page.evaluate(
      ([k, p]) => {
        const s = JSON.parse(sessionStorage.getItem(k)!);
        if (p.displayName !== undefined) s.user.displayName = p.displayName;
        if (p.tenantName !== undefined) s.tenant.name = p.tenantName;
        sessionStorage.setItem(k, JSON.stringify(s));
      },
      [SESSION_KEY, patch] as const,
    );
    await page.reload();
  };
  await rewrite({ displayName: "   " });
  const tenantFallback = cloudTitle("   ", tenantName, SEED_BRAND);
  expect(tenantFallback).toBe("Lin 云端租户 · 运营总览");
  await expectOverviewTitle(page, tenantFallback, "cloud-tenant-fallback");

  // Blank display name and tenant name fall back to the workspace name.
  await rewrite({ tenantName: "  " });
  const brandFallback = cloudTitle("   ", "  ", SEED_BRAND);
  expect(brandFallback).toBe("NOMA · 运营总览");
  await expectOverviewTitle(page, brandFallback, "cloud-workspace-fallback");

  // Restored sessions may lack name fields: loadSavedCloudSession only checks
  // token / tenant.id / user.id (cloudClient.ts:174-185). Overview must still
  // render with the same priority and no page errors.
  // (a) user.displayName missing -> tenant name.
  await page.evaluate(
    ([k, tenant]) => {
      const s = JSON.parse(sessionStorage.getItem(k)!);
      delete s.user.displayName;
      s.tenant.name = tenant;
      sessionStorage.setItem(k, JSON.stringify(s));
    },
    [SESSION_KEY, tenantName] as const,
  );
  await page.reload();
  const missingName = cloudTitle("", tenantName, SEED_BRAND);
  expect(missingName).toBe("Lin 云端租户 · 运营总览");
  await expectOverviewTitle(page, missingName, "cloud-missing-displayname");
  expect(pageErrors).toEqual([]);

  // (b) blank user.displayName and tenant.name missing -> workspace name.
  await page.evaluate((k) => {
    const s = JSON.parse(sessionStorage.getItem(k)!);
    s.user.displayName = "   ";
    delete s.tenant.name;
    sessionStorage.setItem(k, JSON.stringify(s));
  }, SESSION_KEY);
  await page.reload();
  const missingTenant = cloudTitle("   ", "", SEED_BRAND);
  expect(missingTenant).toBe("NOMA · 运营总览");
  await expectOverviewTitle(page, missingTenant, "cloud-missing-tenant");
  expect(pageErrors).toEqual([]);

  // Sign out: the session is gone and the title returns to the local rule.
  await page.evaluate((k) => sessionStorage.removeItem(k), SESSION_KEY);
  await page.reload();
  await expectOverviewTitle(page, localTitle(SEED_BRAND), "signed-out-again");
});
