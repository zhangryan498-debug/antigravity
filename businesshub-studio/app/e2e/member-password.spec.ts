import { test, expect, type Page, type Request } from "@playwright/test";

async function registerTenant(page: Page) {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: "云端与 AI" })
    .click();
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page.getByLabel("邮箱账号").fill(`u02-${Date.now()}@atelier.example`);
  await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
  await page.getByLabel("操作人姓名").fill("U02 Owner");
  await page.getByLabel("新商家租户名称").fill("U02 Tenant");
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.locator(".demo-banner")).toContainText("双轨云端模式");
}

test.describe("U-02 add-member password is never pre-filled", () => {
  test("starts empty, omits password when empty, blocks short passwords inline", async ({
    page,
  }) => {
    await registerTenant(page);
    const form = page.getByLabel("成员角色权限管理");
    const pw = form.getByLabel(/初始密码/);

    // 1. no default credential in the field; hint explains it only applies to new accounts
    await expect(pw).toHaveValue("");
    await expect(form.getByTestId("member-password-hint")).toContainText(
      "已有成员",
    );

    // 2. a short non-empty password is blocked with an inline error and no request
    const sent: Request[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/memberships"))
        sent.push(r);
    });
    await form.getByLabel("成员邮箱").fill("existing@brand.example");
    await pw.fill("short");
    await form.getByRole("button", { name: "保存成员权限" }).click();
    await expect(form.getByRole("alert")).toContainText("至少 8 位");
    await expect(pw).toHaveAttribute("aria-invalid", "true");
    expect(sent).toHaveLength(0);

    // 3. empty password: request body has no password key at all
    await pw.fill("");
    await expect(form.getByRole("alert")).toHaveCount(0);
    const reqPromise = page.waitForRequest(
      (r) => r.method() === "POST" && r.url().endsWith("/memberships"),
    );
    await form.getByRole("button", { name: "保存成员权限" }).click();
    const body = (await reqPromise).postDataJSON() as Record<string, unknown>;
    expect(body.email).toBe("existing@brand.example");
    expect(Object.prototype.hasOwnProperty.call(body, "password")).toBe(false);
    // wait for the save to settle (success clears the form)
    await expect(form.getByLabel("成员邮箱")).toHaveValue("");
    await expect(
      form.getByRole("button", { name: "保存成员权限" }),
    ).toBeEnabled();

    // 4. a valid password is sent as typed
    await form.getByLabel("成员邮箱").fill("newbie@brand.example");
    await pw.fill("NewMember!2026");
    const req2 = page.waitForRequest(
      (r) => r.method() === "POST" && r.url().endsWith("/memberships"),
    );
    await form.getByRole("button", { name: "保存成员权限" }).click();
    const body2 = (await req2).postDataJSON() as Record<string, unknown>;
    expect(body2.password).toBe("NewMember!2026");
  });
});
