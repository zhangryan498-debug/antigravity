import { test, expect, type Page } from "@playwright/test";

const KEY = "businesshub-studio:v1";
const REJECTED = "服务端工作区未通过校验，已保留本地数据";
const FOREIGN = "Foreign Tenant Product";

async function registerTenant(page: Page) {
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
      `u13-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@fixture.example`,
    );
  await page.getByLabel("登录密码（至少 8 位）").fill("FixturePass!2026");
  await page.getByLabel("操作人姓名").fill("U13 Fixture");
  await page.getByLabel("新商家租户名称").fill("U13 Tenant");
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.locator(".demo-banner")).toContainText("U13 Tenant");
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
}

/** Rewrite every later GET /workspace response with `mutate`. */
async function tamperWorkspace(
  page: Page,
  mutate: (body: Record<string, any>) => void,
) {
  await page.route("**/api/v1/tenants/*/workspace", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const resp = await route.fetch();
    const body = await resp.json();
    mutate(body);
    await route.fulfill({ response: resp, json: body });
  });
}

const CASES: {
  name: string;
  mutate: (body: Record<string, any>) => void;
}[] = [
  {
    name: "workspace of another tenant",
    mutate: (body) => {
      body.tenant = { ...body.tenant, id: "tenant-foreign", name: "Foreign" };
      body.tenantId = "tenant-foreign";
      body.revision = 9;
      body.state.products = [{ ...body.state.products[0], name: FOREIGN }];
    },
  },
  {
    name: "schema-invalid workspace",
    mutate: (body) => {
      body.revision = 9;
      body.state.products = [{ id: "bad", name: FOREIGN }];
    },
  },
];

for (const c of CASES) {
  test(`U-13: pulling a ${c.name} keeps local state and shows an error`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    await registerTenant(page);
    const localBefore = await page.evaluate(
      (k) => localStorage.getItem(k),
      KEY,
    );

    await tamperWorkspace(page, c.mutate);
    await page.getByRole("button", { name: "从服务端拉取最新工作区" }).click();

    await expect(page.getByTestId("cloud-error-banner")).toContainText(
      REJECTED,
    );
    // Revision and tenant are unchanged; nothing was applied.
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
    await expect(page.locator(".demo-banner")).toContainText("U13 Tenant");
    const localAfter = await page.evaluate((k) => localStorage.getItem(k), KEY);
    expect(localAfter).toBe(localBefore);
    expect(localAfter ?? "").not.toContain(FOREIGN);

    await page
      .getByRole("navigation", { name: "主导航" })
      .getByRole("button", { name: /商品/ })
      .click();
    await expect(page.locator(".product-table")).toContainText(
      "Noma Linen Shirt",
    );
    await expect(page.locator(".product-table")).not.toContainText(FOREIGN);
    expect(pageErrors).toEqual([]);
  });
}
