import { test, expect, type Page } from "@playwright/test";

// U-13 round 2: a cloud response that arrives after logout or after a session
// switch must not touch any state. Requests to GET /workspace for the OLD token
// are held at a gate (real server answer, or a stubbed 401) until the test has
// switched sessions, then released.

const KEY = "businesshub-studio:v1";
const SESSION = "businesshub-cloud-session:v1";
const STALE = "Stale Pull Product";
const TENANT = "U13 Stale Tenant";

type Saved = { token: string; revision?: number; tenant: { id: string } };

const nav = (page: Page, name: string | RegExp) =>
  page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name })
    .click();

async function savedSession(page: Page): Promise<Saved | null> {
  const raw = await page.evaluate((k) => sessionStorage.getItem(k), SESSION);
  return raw ? (JSON.parse(raw) as Saved) : null;
}

/** Record every write of the saved cloud session (sessionStorage). */
async function recordSessionWrites(page: Page) {
  await page.addInitScript((key) => {
    const w = window as unknown as { __sessionWrites: string[] };
    w.__sessionWrites = [];
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (this === sessionStorage && k === key) w.__sessionWrites.push(v);
      return orig.call(this, k, v);
    };
  }, SESSION);
}
const sessionWrites = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __sessionWrites: string[] }).__sessionWrites,
  );

async function registerTenant(
  page: Page,
): Promise<{ session: Saved; email: string }> {
  const email = `u13s-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@fixture.example`;
  await page.goto("/");
  await nav(page, "云端与 AI");
  await expect(page.getByTestId("server-health-badge")).toContainText(
    "服务端已就绪",
  );
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page.getByLabel("邮箱账号").fill(email);
  await page.getByLabel("登录密码（至少 8 位）").fill("FixturePass!2026");
  await page.getByLabel("操作人姓名").fill("U13 Fixture");
  await page.getByLabel("新商家租户名称").fill(TENANT);
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
  const s = await savedSession(page);
  expect(s?.token).toBeTruthy();
  return { session: s!, email };
}

/** Log out on the cloud page and log in again with the same account (new token). */
async function logoutAndLoginAgain(
  page: Page,
  oldToken: string,
  email: string,
) {
  await page.getByRole("button", { name: "断开云端会话" }).click();
  await expect(page.getByRole("tab", { name: "登录已有租户" })).toBeVisible();
  expect(await savedSession(page)).toBeNull();
  await page.getByRole("tab", { name: "登录已有租户" }).click();
  await page.getByLabel("邮箱账号").fill(email);
  await page.getByLabel("登录密码（至少 8 位）").fill("FixturePass!2026");
  await page.getByRole("button", { name: "登录服务端" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();
  const s = await savedSession(page);
  expect(s?.token).toBeTruthy();
  expect(s!.token).not.toBe(oldToken);
  return s!;
}

/** Hold the first GET /workspace sent with `token` until release(). */
function gateWorkspace(
  page: Page,
  token: string,
  respond:
    | { kind: "real"; mutate?: (body: Record<string, any>) => void }
    | { kind: "401" },
) {
  let release!: () => void;
  let hit!: () => void;
  let done!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const hitP = new Promise<void>((r) => (hit = r));
  const doneP = new Promise<void>((r) => (done = r));
  let used = false;
  const ready = page.route("**/api/v1/tenants/*/workspace", async (route) => {
    const req = route.request();
    if (
      used ||
      req.method() !== "GET" ||
      req.headers()["authorization"] !== `Bearer ${token}`
    ) {
      return route.fallback();
    }
    used = true;
    if (respond.kind === "real") {
      const resp = await route.fetch(); // answered while the token is valid
      const body = await resp.json();
      respond.mutate?.(body);
      hit();
      await gate;
      await route.fulfill({ response: resp, json: body });
    } else {
      hit();
      await gate;
      await route.fulfill({
        status: 401,
        json: { error: { code: "UNAUTHORIZED", message: "会话已失效" } },
      });
    }
    done();
  });
  return { ready, hit: hitP, release: () => release(), done: doneP };
}

/** Give the app time to (wrongly) react to the released response. */
const settle = (page: Page) => page.waitForTimeout(600);

/**
 * Hold the response of the first POST /auth/logout until release(). The
 * server has already revoked the token; only the answer to the app is late.
 */
function gateFirstLogout(page: Page) {
  let release!: () => void;
  let hit!: () => void;
  let done!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const hitP = new Promise<void>((r) => (hit = r));
  const doneP = new Promise<void>((r) => (done = r));
  let used = false;
  const ready = page.route("**/api/v1/auth/logout", async (route) => {
    if (used) return route.fallback();
    used = true;
    const resp = await route.fetch();
    hit();
    await gate;
    await route.fulfill({ response: resp });
    done();
  });
  return { ready, hit: hitP, release: () => release(), done: doneP };
}

const cloudPageLogout = (page: Page) =>
  page.getByRole("button", { name: "断开云端会话" }).click();

async function topBarLogout(page: Page) {
  await page.getByRole("button", { name: "打开账户菜单" }).click();
  await page
    .getByTestId("account-popover")
    .getByRole("button", { name: "退出云端会话（保留本地数据）" })
    .click();
}

/** On the cloud page, logged out: log in again with the same account. */
async function loginAgain(page: Page, oldToken: string, email: string) {
  await nav(page, "云端与 AI");
  await expect(page.getByRole("tab", { name: "登录已有租户" })).toBeVisible();
  expect(await savedSession(page)).toBeNull();
  await page.getByRole("tab", { name: "登录已有租户" }).click();
  await page.getByLabel("邮箱账号").fill(email);
  await page.getByLabel("登录密码（至少 8 位）").fill("FixturePass!2026");
  await page.getByRole("button", { name: "登录服务端" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();
  const s = await savedSession(page);
  expect(s?.token).toBeTruthy();
  expect(s!.token).not.toBe(oldToken);
  return s!;
}

/**
 * Logout #1 (via `first`) is held; logout #2 (via `second`) completes; the
 * user logs in again; then logout #1's response arrives. The new session,
 * its tenant and the local workspace must be unchanged.
 */
async function lateLogoutKeepsNewSession(
  page: Page,
  first: (page: Page) => Promise<void>,
  second: (page: Page) => Promise<void>,
) {
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  const { session: s1, email } = await registerTenant(page);
  const gate = gateFirstLogout(page);
  await gate.ready;

  await first(page);
  await gate.hit;
  await nav(page, "云端与 AI");
  await second(page);
  const s2 = await loginAgain(page, s1.token, email);
  const localBefore = await page.evaluate((k) => localStorage.getItem(k), KEY);

  gate.release();
  await gate.done;
  await settle(page);

  const after = await savedSession(page);
  expect(after?.token).toBe(s2.token);
  expect(after?.tenant.id).toBe(s2.tenant.id);
  await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();
  await expect(page.getByRole("tab", { name: "登录已有租户" })).toHaveCount(0);
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(
    localBefore,
  );
  expect(pageErrors).toEqual([]);
}

test.describe("U-13 stale cloud responses never touch state", () => {
  test("(a) delayed refresh that resolves after logout keeps the session logged out", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    await recordSessionWrites(page);
    const { session: s1 } = await registerTenant(page);
    // A saved session without a revision makes the refresh write the session
    // back (refreshTenantResources -> onSessionChange) when it resolves.
    await nav(page, /商品/);
    const { revision: _r, ...noRevision } = s1;
    await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [
      SESSION,
      JSON.stringify(noRevision),
    ] as const);
    await page.reload();
    const localBefore = await page.evaluate(
      (k) => localStorage.getItem(k),
      KEY,
    );

    const gate = gateWorkspace(page, s1.token, { kind: "real" });
    await gate.ready;
    await nav(page, "云端与 AI");
    await gate.hit;

    await page.getByRole("button", { name: "断开云端会话" }).click();
    await expect(page.getByRole("tab", { name: "登录已有租户" })).toBeVisible();
    const writesAtLogout = (await sessionWrites(page)).length;
    gate.release();
    await gate.done;
    await settle(page);

    // Not even a transient write-back of the old session.
    expect((await sessionWrites(page)).slice(writesAtLogout)).toEqual([]);
    expect(await savedSession(page)).toBeNull();
    await expect(page.getByRole("tab", { name: "登录已有租户" })).toBeVisible();
    await expect(page.getByTestId("cloud-revision-badge")).toHaveCount(0);
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(
      localBefore,
    );
    expect(pageErrors).toEqual([]);
  });

  test("(b) a pull started before a session switch does not overwrite the new session", async ({
    page,
  }) => {
    const { session: s1, email } = await registerTenant(page);
    const gate = gateWorkspace(page, s1.token, {
      kind: "real",
      mutate: (body) => {
        body.revision = 7;
        body.state.products[0].name = STALE;
      },
    });
    await gate.ready;
    await page.getByRole("button", { name: "从服务端拉取最新工作区" }).click();
    await gate.hit;

    const s2 = await logoutAndLoginAgain(page, s1.token, email);
    const localBefore = await page.evaluate(
      (k) => localStorage.getItem(k),
      KEY,
    );
    gate.release();
    await gate.done;
    await settle(page);

    const after = await savedSession(page);
    expect(after?.token).toBe(s2.token);
    expect(after?.revision).toBe(s2.revision);
    await expect(page.getByTestId("cloud-revision-badge")).not.toHaveText("r7");
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(
      localBefore,
    );
    await expect(page.locator(".toast")).not.toContainText("r7");
    await expect(page.getByTestId("cloud-error-banner")).toHaveCount(0);
  });

  test("(c) an old 401 after a session switch does not log out the new session", async ({
    page,
  }) => {
    const { session: s1, email } = await registerTenant(page);
    await nav(page, /商品/);
    const gate = gateWorkspace(page, s1.token, { kind: "401" });
    await gate.ready;
    await nav(page, "云端与 AI"); // remount -> refreshTenantResources(s1)
    await gate.hit;

    const s2 = await logoutAndLoginAgain(page, s1.token, email);
    gate.release();
    await gate.done;
    await settle(page);

    expect((await savedSession(page))?.token).toBe(s2.token);
    await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("服务端会话已过期");
  });

  test("(d) a delayed first logout does not clear the session made after a second logout", async ({
    page,
  }) => {
    await lateLogoutKeepsNewSession(page, cloudPageLogout, cloudPageLogout);
  });

  test("(e1) delayed cloud-page logout vs top-bar logout and re-login", async ({
    page,
  }) => {
    await lateLogoutKeepsNewSession(page, cloudPageLogout, topBarLogout);
  });

  test("(e2) delayed top-bar logout vs cloud-page logout and re-login", async ({
    page,
  }) => {
    await lateLogoutKeepsNewSession(page, topBarLogout, cloudPageLogout);
  });
});
