import { test, expect, type Page } from "@playwright/test";

/**
 * U-01 round 5: approve applied on the server, local save failed.
 *
 * REAL BACKEND, no page.route stubs. Needs an API server that implements
 * POST /api/v1/tenants/:id/catalog/products/:id/approve (backend U-01; present
 * in m1/candidate, NOT in this branch's own server/, where the route 404s).
 * Run it with that server already listening on 4180; playwright.config reuses
 * an existing server on that port.
 */

const KEY = "businesshub-studio:v1";
const SESSION_KEY = "businesshub-cloud-session:v1";
const PRODUCT_ID = "p-ceramic";
const SERVER_PRODUCT = "Kuro Pour-Over Set";

const nav = (page: Page) => page.getByRole("navigation", { name: "主导航" });

async function storedSession(page: Page) {
  const raw = await page.evaluate(
    (k) => sessionStorage.getItem(k),
    SESSION_KEY,
  );
  return raw ? JSON.parse(raw) : null;
}

/** GET the real server workspace with the session's token. */
async function serverWorkspace(
  page: Page,
  session: { token: string; tenant: { id: string } },
) {
  const res = await page.request.get(
    `/api/v1/tenants/${encodeURIComponent(session.tenant.id)}/workspace`,
    { headers: { authorization: `Bearer ${session.token}` } },
  );
  expect(res.status()).toBe(200);
  const ws = await res.json();
  const product = ws.state.products.find(
    (p: { id: string }) => p.id === PRODUCT_ID,
  );
  return { revision: ws.revision as number, status: product?.status as string };
}

test("approve applied but local save failed: sync base stays r1, sync gets a real 409, server keeps ready", async ({
  page,
}) => {
  await page.goto("/");
  await nav(page).getByRole("button", { name: "云端与 AI" }).click();
  await expect(page.getByTestId("server-health-badge")).toContainText(
    "服务端已就绪",
  );
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page
    .getByLabel("邮箱账号")
    .fill(
      `u01r5-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@fixture.example`,
    );
  await page.getByLabel("登录密码（至少 8 位）").fill("FixturePass!2026");
  await page.getByLabel("操作人姓名").fill("U01 Fixture");
  await page.getByLabel("新商家租户名称").fill("U01 R5 Tenant");
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
  await page.getByRole("button", { name: "从服务端拉取最新工作区" }).click();
  await expect(page.getByText("已拉取服务端工作区版本 r1")).toBeVisible();
  await nav(page).getByRole("button", { name: /商品/ }).click();
  const row = page.locator(".product-table tr", { hasText: SERVER_PRODUCT });
  await expect(row.locator(".status-chip")).toHaveText("待审核");

  const session = await storedSession(page);
  expect(session?.revision).toBe(1);

  // Force the local save of the workspace to fail.
  await page.evaluate((key) => {
    const w = window as unknown as { __origSetItem?: Storage["setItem"] };
    w.__origSetItem = Storage.prototype.setItem;
    const original = w.__origSetItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (this === window.localStorage && k === key) {
        throw new DOMException("forced by test", "QuotaExceededError");
      }
      return original.call(this, k, v);
    };
  }, KEY);

  const approved = page.waitForResponse(
    (r) => /\/approve$/.test(r.url()) && r.request().method() === "POST",
  );
  await row
    .getByRole("button", { name: `审核通过 ${SERVER_PRODUCT}` })
    .click();
  expect((await approved).status()).toBe(200);
  await expect(page.getByTestId("cloud-approve-error")).toContainText(
    "商品已在云端审核通过，但本地保存失败",
  );

  // The real server approved it (r2, ready) ...
  expect(await serverWorkspace(page, session)).toEqual({
    revision: 2,
    status: "ready",
  });
  // ... but the local sync base was not advanced.
  expect((await storedSession(page))?.revision).toBe(1);

  // Storage recovers; a plain sync must conflict, not revert the approval.
  await page.evaluate(() => {
    const w = window as unknown as { __origSetItem?: Storage["setItem"] };
    if (w.__origSetItem) Storage.prototype.setItem = w.__origSetItem;
  });
  await nav(page).getByRole("button", { name: "云端与 AI" }).click();
  const pushed = page.waitForResponse(
    (r) => /\/workspace$/.test(r.url()) && r.request().method() === "PUT",
  );
  await page.getByRole("button", { name: "同步当前改动到服务端" }).click();
  const push = await pushed;
  expect(push.request().postDataJSON().expectedRevision).toBe(1);
  expect(push.status()).toBe(409);
  await expect(page.getByTestId("cloud-conflict-banner")).toContainText(
    "409 VERSION_CONFLICT",
  );

  expect(await serverWorkspace(page, session)).toEqual({
    revision: 2,
    status: "ready",
  });
});
