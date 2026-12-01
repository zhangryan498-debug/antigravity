import { test, expect, type Page, type Route } from "@playwright/test";

/**
 * U-01 round 2: the cloud approve apply path.
 *  1. a response that arrives after logout / tenant switch is discarded;
 *  2. unsynced local edits block the approve request;
 *  3. a failed local save is never reported as success.
 *
 * STUB: the approve endpoint is stubbed in the browser with page.route (the
 * server route is built on the backend line); the stub answers with the real
 * server workspace with the product approved. Login, register, pull and
 * logout use the real in-memory server. Replace the stub with the real server
 * at m1/candidate (U-16 test isolation is still open).
 */

const KEY = "businesshub-studio:v1";
const SESSION_KEY = "businesshub-cloud-session:v1";
const APPROVE_ROUTE = "**/api/v1/tenants/*/catalog/products/*/approve";
const PRODUCT_ID = "p-ceramic";
/** p-ceramic in the server seed (status "review"). */
const SERVER_PRODUCT = "Kuro Pour-Over Set";
const SUCCESS_TOAST = /商品已在云端审核通过（服务端版本/;

const nav = (page: Page) => page.getByRole("navigation", { name: "主导航" });

async function registerTenant(page: Page, tenantName: string) {
  await nav(page).getByRole("button", { name: "云端与 AI" }).click();
  await expect(page.getByTestId("server-health-badge")).toContainText(
    "服务端已就绪",
  );
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page
    .getByLabel("邮箱账号")
    .fill(
      `u01g-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@fixture.example`,
    );
  await page.getByLabel("登录密码（至少 8 位）").fill("FixturePass!2026");
  await page.getByLabel("操作人姓名").fill("U01 Fixture");
  await page.getByLabel("新商家租户名称").fill(tenantName);
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.locator(".demo-banner")).toContainText(tenantName);
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
}

/** Register, pull the server workspace (local == server), open the catalog. */
async function syncedCatalog(page: Page, tenantName = "U01 Tenant A") {
  await page.goto("/");
  await registerTenant(page, tenantName);
  await page.getByRole("button", { name: "从服务端拉取最新工作区" }).click();
  await expect(page.getByText("已拉取服务端工作区版本 r1")).toBeVisible();
  await nav(page).getByRole("button", { name: /商品/ }).click();
  await expect(rowOf(page).locator(".status-chip")).toHaveText("待审核");
}

function rowOf(page: Page) {
  return page.locator(".product-table tr", { hasText: SERVER_PRODUCT });
}

async function stored(page: Page): Promise<string | null> {
  return page.evaluate((k) => localStorage.getItem(k), KEY);
}

async function storedSession(page: Page) {
  const raw = await page.evaluate(
    (k) => sessionStorage.getItem(k),
    SESSION_KEY,
  );
  return raw ? JSON.parse(raw) : null;
}

/** The tenant in the approve URL; the real server echoes it as tenantId (U-13). */
function routeTenantId(route: Route): string {
  return decodeURIComponent(
    new URL(route.request().url()).pathname.split("/")[4],
  );
}

/** Real server workspace (fetched with the request's token), product approved. */
async function approvedServerState(route: Route) {
  const req = route.request();
  const ws = await route.fetch({
    url: req.url().replace(/\/catalog\/products\/[^/]+\/approve$/, "/workspace"),
    method: "GET",
    headers: { authorization: (await req.allHeaders()).authorization },
  });
  const { state } = await ws.json();
  for (const p of state.products) if (p.id === PRODUCT_ID) p.status = "ready";
  return state;
}

/** Holds the approve response until release() is called. */
async function gateApprove(page: Page) {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let started!: () => void;
  const startedP = new Promise<void>((r) => (started = r));
  await page.route(APPROVE_ROUTE, async (route) => {
    const state = await approvedServerState(route);
    started();
    await gate;
    await route.fulfill({
      status: 200,
      json: {
        tenantId: routeTenantId(route),
        revision: 2,
        updatedAt: "2026-12-02T00:00:00.000Z",
        state,
      },
    });
  });
  return { release, started: startedP };
}

async function logoutFromAccountMenu(page: Page) {
  await page.getByRole("button", { name: "打开账户菜单", exact: true }).click();
  await page
    .getByRole("button", { name: "退出云端会话（保留本地数据）" })
    .click();
  await expect(page.getByText("已安全退出云端租户会话")).toBeVisible();
}

/** Let the late response reach the app and be handled (or dropped). */
async function releaseAndSettle(page: Page, release: () => void) {
  const responded = page.waitForResponse((r) => /\/approve$/.test(r.url()));
  release();
  await responded;
  await page.waitForTimeout(1500);
}

test.describe("U-01 round 2 (STUB approve)", () => {
  test("stale session: logout while approve is in flight discards the response", async ({
    page,
  }) => {
    await syncedCatalog(page);
    const { release, started } = await gateApprove(page);
    await rowOf(page)
      .getByRole("button", { name: `审核通过 ${SERVER_PRODUCT}` })
      .click();
    await started;

    await logoutFromAccountMenu(page);
    const before = await stored(page);
    expect(await storedSession(page)).toBeNull();

    await releaseAndSettle(page, release);

    // No session written back, no commit, no success toast.
    expect(await storedSession(page)).toBeNull();
    await expect(page.getByText(/云端租户 · r\d/)).toHaveCount(0);
    expect(await stored(page)).toBe(before);
    await expect(page.locator(".toast", { hasText: SUCCESS_TOAST })).toHaveCount(0);
  });

  test("stale session: tenant switch while approve is in flight discards the response", async ({
    page,
  }) => {
    await syncedCatalog(page, "U01 Tenant A");
    const { release, started } = await gateApprove(page);
    await rowOf(page)
      .getByRole("button", { name: `审核通过 ${SERVER_PRODUCT}` })
      .click();
    await started;

    await logoutFromAccountMenu(page);
    await registerTenant(page, "U01 Tenant B");
    const sessionB = await storedSession(page);
    expect(sessionB?.tenant?.name).toBe("U01 Tenant B");
    const before = await stored(page);

    await releaseAndSettle(page, release);

    const after = await storedSession(page);
    expect(after?.tenant?.id).toBe(sessionB.tenant.id);
    expect(after?.token).toBe(sessionB.token);
    expect(after?.revision).toBe(1);
    expect(await stored(page)).toBe(before);
    await expect(page.locator(".toast", { hasText: SUCCESS_TOAST })).toHaveCount(0);
  });

  test("unsynced local edit: no approve request, distinct message, edit kept", async ({
    page,
  }) => {
    await syncedCatalog(page);
    let hits = 0;
    await page.route(APPROVE_ROUTE, async (route) => {
      hits += 1;
      const state = await approvedServerState(route);
      await route.fulfill({
        status: 200,
        json: {
          tenantId: routeTenantId(route),
          revision: 2,
          updatedAt: "2026-12-02T00:00:00.000Z",
          state,
        },
      });
    });

    await page.getByRole("button", { name: `编辑 ${SERVER_PRODUCT}` }).click();
    await page.getByLabel("价格（USD）", { exact: true }).fill("99");
    await page.getByRole("button", { name: "保存商品" }).click();
    const edited = JSON.parse((await stored(page)) ?? "{}").products.find(
      (p: { id: string }) => p.id === PRODUCT_ID,
    );
    expect(edited.priceCents).toBe(9900);

    await rowOf(page)
      .getByRole("button", { name: `审核通过 ${SERVER_PRODUCT}` })
      .click();

    await expect(page.getByTestId("cloud-approve-error")).toContainText(
      "本地有尚未同步到服务端的改动",
    );
    expect(hits).toBe(0);
    const after = JSON.parse((await stored(page)) ?? "{}").products.find(
      (p: { id: string }) => p.id === PRODUCT_ID,
    );
    expect(after.priceCents).toBe(9900);
    expect(after.status).not.toBe("ready");
    await expect(page.getByText("云端租户 · r1")).toBeVisible();
  });

  test("local edit saved while approve is in flight is not overwritten", async ({
    page,
  }) => {
    await syncedCatalog(page);
    const revisionBefore = (await storedSession(page))?.revision;
    expect(revisionBefore).toBe(1);
    const { release, started } = await gateApprove(page);
    await rowOf(page)
      .getByRole("button", { name: `审核通过 ${SERVER_PRODUCT}` })
      .click();
    await started;

    await page.getByRole("button", { name: `编辑 ${SERVER_PRODUCT}` }).click();
    await page.getByLabel("价格（USD）", { exact: true }).fill("99");
    await page.getByRole("button", { name: "保存商品" }).click();
    const product = async () =>
      JSON.parse((await stored(page)) ?? "{}").products.find(
        (p: { id: string }) => p.id === PRODUCT_ID,
      );
    expect((await product()).priceCents).toBe(9900);

    await releaseAndSettle(page, release);

    const after = await product();
    expect(after.priceCents).toBe(9900);
    expect(after.status).not.toBe("ready");
    // The local sync base stays at the pre-approve revision.
    expect((await storedSession(page))?.revision).toBe(revisionBefore);
    await expect(page.getByTestId("cloud-approve-error")).toContainText(
      "本地改动未被覆盖",
    );
    await expect(page.getByTestId("cloud-approve-error")).toContainText(
      "下次同步时会提示版本冲突",
    );
    await expect(page.locator(".toast", { hasText: SUCCESS_TOAST })).toHaveCount(0);

    // The server is at r2 after the approve (stubbed above), so a push based
    // on r1 must conflict instead of silently reverting the approval.
    const pushed: Array<{ expectedRevision: number }> = [];
    await page.route("**/api/v1/tenants/*/workspace", async (route) => {
      if (route.request().method() !== "PUT") return route.fallback();
      pushed.push(route.request().postDataJSON());
      await route.fulfill({
        status: 409,
        json: {
          error: {
            code: "VERSION_CONFLICT",
            message: "conflict",
            currentRevision: 2,
          },
        },
      });
    });
    await nav(page).getByRole("button", { name: "云端与 AI" }).click();
    await page.getByRole("button", { name: "同步当前改动到服务端" }).click();
    await expect(page.getByTestId("cloud-conflict-banner")).toContainText(
      "409 VERSION_CONFLICT",
    );
    expect(pushed).toHaveLength(1);
    expect(pushed[0].expectedRevision).toBe(revisionBefore);
    expect((await product()).priceCents).toBe(9900);
  });

  test("failed local save after a server approve is not reported as success", async ({
    page,
  }) => {
    await syncedCatalog(page);
    await page.route(APPROVE_ROUTE, async (route) => {
      const state = await approvedServerState(route);
      await route.fulfill({
        status: 200,
        json: {
          tenantId: routeTenantId(route),
          revision: 2,
          updatedAt: "2026-12-02T00:00:00.000Z",
          state,
        },
      });
    });
    const before = await stored(page);
    await page.evaluate((key) => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (this === window.localStorage && k === key) {
          throw new DOMException("forced by test", "QuotaExceededError");
        }
        return original.call(this, k, v);
      };
    }, KEY);

    await rowOf(page)
      .getByRole("button", { name: `审核通过 ${SERVER_PRODUCT}` })
      .click();

    await expect(page.getByTestId("cloud-approve-error")).toContainText(
      "商品已在云端审核通过，但本地保存失败",
    );
    await expect(page.locator(".toast", { hasText: SUCCESS_TOAST })).toHaveCount(0);
    expect(await stored(page)).toBe(before);
  });
});
