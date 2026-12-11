import { test, expect, type Page, type Request } from "@playwright/test";

// PR #3 merge, Role 2 Round 2 items 1-2: the cloud-page logout is exempt from
// the WS1 busy lock but must keep its busy state honest.
// R1: a pre-logout request settling mid-logout must not clear "logout".
// R2: a stale logout from an earlier session must not clear a newer
//     session's in-flight logout.

const SESSION = "businesshub-cloud-session:v1";
const PASSWORD = "FixturePass!2026";

type Saved = { token: string; tenant: { id: string } };

async function savedSession(page: Page): Promise<Saved | null> {
  const raw = await page.evaluate((k) => sessionStorage.getItem(k), SESSION);
  return raw ? (JSON.parse(raw) as Saved) : null;
}

async function registerTenant(page: Page) {
  const email = `ws1lb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@fixture.example`;
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: "云端与 AI" })
    .click();
  await expect(page.getByTestId("server-health-badge")).toContainText(
    "服务端已就绪",
  );
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page.getByLabel("邮箱账号").fill(email);
  await page.getByLabel("登录密码（至少 8 位）").fill(PASSWORD);
  await page.getByLabel("操作人姓名").fill("WS1 Logout Fixture");
  await page.getByLabel("新商家租户名称").fill("WS1 Logout Tenant");
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
  const s = await savedSession(page);
  expect(s?.token).toBeTruthy();
  return { token: s!.token, email };
}

async function login(page: Page, email: string) {
  await page.getByRole("tab", { name: "登录已有租户" }).click();
  await page.getByLabel("邮箱账号").fill(email);
  await page.getByLabel("登录密码（至少 8 位）").fill(PASSWORD);
  await page.getByRole("button", { name: "登录服务端" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();
  return (await savedSession(page))!.token;
}

/** Hold the response of the first request to `url` sent with `token`. */
function gate(page: Page, url: string, method: string, token: string) {
  let release!: () => void;
  let hit!: () => void;
  let done!: () => void;
  const gateP = new Promise<void>((r) => (release = r));
  const hitP = new Promise<void>((r) => (hit = r));
  const doneP = new Promise<void>((r) => (done = r));
  let gated: Request | null = null;
  let finish!: () => void;
  const finishedP = new Promise<void>((r) => (finish = r));
  page.on("requestfinished", (r) => {
    if (gated && r === gated) finish();
  });
  const ready = page.route(url, async (route) => {
    const req = route.request();
    if (
      gated ||
      req.method() !== method ||
      req.headers()["authorization"] !== `Bearer ${token}`
    ) {
      return route.fallback();
    }
    gated = req;
    const resp = await route.fetch();
    hit();
    await gateP;
    await route.fulfill({ response: resp });
    done();
  });
  return { ready, release, hit: hitP, done: doneP, finished: finishedP };
}

/**
 * Condition-based settle: wait until the browser has read the released
 * response, then two animation frames so its handler's microtasks and the
 * React commit have run before asserting the busy state did not change.
 */
async function settled(page: Page, g: { done: Promise<void>; finished: Promise<void> }) {
  await g.done;
  await g.finished;
  await page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      ),
  );
}

const logoutButton = (page: Page) =>
  page.getByRole("button", { name: "断开云端会话" });
const pullButton = (page: Page) =>
  page.getByRole("button", { name: "从服务端拉取最新工作区" });

test.describe("WS1 logout busy state vs U-13 races", () => {
  test("R1 a pull settling mid-logout keeps logout busy and other buttons disabled", async ({
    page,
  }) => {
    const { token, email } = await registerTenant(page);
    const pull = gate(page, "**/api/v1/tenants/*/workspace", "GET", token);
    const out = gate(page, "**/api/v1/auth/logout", "POST", token);
    await pull.ready;
    await out.ready;

    await pullButton(page).click();
    await pull.hit;
    await logoutButton(page).click();
    await out.hit;

    pull.release();
    await settled(page, pull);
    await expect(logoutButton(page)).toHaveAttribute("aria-busy", "true");
    await expect(pullButton(page)).toBeDisabled();

    out.release();
    await out.done;
    await expect(page.getByRole("tab", { name: "登录已有租户" })).toBeVisible();
    expect(await savedSession(page)).toBeNull();
    const t2 = await login(page, email);
    expect(t2).not.toBe(token);
  });

  test("R2 a stale logout does not clear a newer session's in-flight logout", async ({
    page,
  }) => {
    const { token: t1, email } = await registerTenant(page);
    const out1 = gate(page, "**/api/v1/auth/logout", "POST", t1);
    await out1.ready;
    await logoutButton(page).click();
    await out1.hit;
    await logoutButton(page).click(); // second logout of S1 completes
    await expect(page.getByRole("tab", { name: "登录已有租户" })).toBeVisible();

    const t2 = await login(page, email);
    const out2 = gate(page, "**/api/v1/auth/logout", "POST", t2);
    await out2.ready;
    await logoutButton(page).click();
    await out2.hit;

    out1.release();
    await settled(page, out1);
    await expect(logoutButton(page)).toHaveAttribute("aria-busy", "true");
    await expect(pullButton(page)).toBeDisabled();

    out2.release();
    await out2.done;
    await expect(page.getByRole("tab", { name: "登录已有租户" })).toBeVisible();
    expect(await savedSession(page)).toBeNull();
  });
});
