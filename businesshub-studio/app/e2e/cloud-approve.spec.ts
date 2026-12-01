import { test, expect, type Page, type Route } from "@playwright/test";

/**
 * U-01 cloud approve button.
 *
 * STUB: the approve endpoint responses below are stubbed in the browser with
 * page.route (the server route is built on the backend line). Login and the
 * workspace still use the real in-memory server. Replace these stubs with the
 * real server at m1/candidate (U-16 test isolation is still open).
 */

const KEY = "businesshub-studio:v1";
const APPROVE_ROUTE = "**/api/v1/tenants/*/catalog/products/*/approve";
/** p-ceramic in the server seed; the catalog shows server data after a pull. */
const PRODUCT = "Kuro Pour-Over Set";
const PRODUCT_ID = "p-ceramic";

async function registerTenantAndOpenCatalog(page: Page) {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: "云端与 AI" })
    .click();
  await expect(page.getByTestId("server-health-badge")).toContainText(
    "服务端已就绪",
  );
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page
    .getByLabel("邮箱账号")
    .fill(
      `u01-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@fixture.example`,
    );
  await page.getByLabel("登录密码（至少 8 位）").fill("FixturePass!2026");
  await page.getByLabel("操作人姓名").fill("U01 Fixture");
  await page.getByLabel("新商家租户名称").fill("U01 Tenant");
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.locator(".demo-banner")).toContainText("U01 Tenant");
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
  // U-01 round 2: approve needs local == server, so pull the workspace first.
  await page.getByRole("button", { name: "从服务端拉取最新工作区" }).click();
  await expect(page.getByText("已拉取服务端工作区版本 r1")).toBeVisible();
  await expect(page.getByTestId("unsynced-diff-badge")).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /商品/ })
    .click();
}

function rowOf(page: Page) {
  return page.locator(".product-table tr", { hasText: PRODUCT });
}

test("U-01 (STUB): cloud approve posts {expectedRevision}, applies validated state, no confirm dialog", async ({
  page,
}) => {
  const dialogs: string[] = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  await registerTenantAndOpenCatalog(page);

  const bodies: unknown[] = [];
  let serverName = "";
  await page.route(APPROVE_ROUTE, async (route: Route) => {
    const req = route.request();
    bodies.push(req.postDataJSON());
    // Stub response = the real server workspace with the product approved.
    const ws = await route.fetch({
      url: req.url().replace(/\/catalog\/products\/[^/]+\/approve$/, "/workspace"),
      method: "GET",
      headers: { authorization: (await req.allHeaders()).authorization },
    });
    const { state } = await ws.json();
    for (const p of state.products) {
      if (p.id !== PRODUCT_ID) continue;
      p.status = "ready";
      serverName = p.name;
    }
    await route.fulfill({
      status: 200,
      json: {
        // The real server echoes the URL's tenant as tenantId (U-13).
        tenantId: decodeURIComponent(new URL(req.url()).pathname.split("/")[4]),
        revision: 2,
        updatedAt: "2026-12-02T00:00:00.000Z",
        state,
      },
    });
  });

  await rowOf(page).getByRole("button", { name: `审核通过 ${PRODUCT}` }).click();

  await expect(page.getByText("云端租户 · r2")).toBeVisible();
  // The validated server state replaced the local one (server seed names differ).
  await expect(
    page
      .locator(".product-table tr", { hasText: serverName })
      .locator(".status-chip"),
  ).toHaveText("已审核");
  expect(bodies).toEqual([{ expectedRevision: 1 }]);
  expect(dialogs).toEqual([]);
  const stored = JSON.parse(
    (await page.evaluate((k) => localStorage.getItem(k), KEY)) ?? "{}",
  );
  expect(
    stored.products.find((p: { id: string }) => p.id === PRODUCT_ID).status,
  ).toBe("ready");
});

const ERROR_CASES = [
  {
    status: 403,
    error: {
      code: "PERMISSION_DENIED",
      message: "denied",
      details: { deniedAreas: ["catalog:approve"] },
    },
    expected: "当前角色缺少以下权限：商品审核",
  },
  {
    status: 409,
    error: { code: "VERSION_CONFLICT", message: "conflict", currentRevision: 3 },
    expected: "版本冲突",
  },
  {
    status: 422,
    error: { code: "PRODUCT_NOT_APPROVABLE", message: "nope" },
    expected: "不满足审核条件",
  },
];

for (const c of ERROR_CASES) {
  test(`U-01 (STUB): ${c.status} ${c.error.code} shows its message and changes nothing`, async ({
    page,
  }) => {
    await registerTenantAndOpenCatalog(page);
    const before = await page.evaluate((k) => localStorage.getItem(k), KEY);
    let hits = 0;
    await page.route(APPROVE_ROUTE, async (route) => {
      hits += 1;
      await route.fulfill({ status: c.status, json: { error: c.error } });
    });

    await rowOf(page)
      .getByRole("button", { name: `审核通过 ${PRODUCT}` })
      .click();

    await expect(page.getByTestId("cloud-approve-error")).toContainText(
      c.expected,
    );
    expect(hits).toBe(1);
    await expect(page.getByText("云端租户 · r1")).toBeVisible();
    await expect(rowOf(page).locator(".status-chip")).toHaveText("待审核");
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(
      before,
    );
  });
}
