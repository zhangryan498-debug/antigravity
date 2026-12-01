import { test, expect, type Page, type Request } from "@playwright/test";

const isMembershipPost = (r: Request) =>
  r.method() === "POST" && r.url().endsWith("/memberships");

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

function memberForm(page: Page) {
  const form = page.getByLabel("成员角色权限管理");
  return {
    form,
    email: form.getByLabel("成员邮箱"),
    pw: form.getByLabel(/初始密码/),
    save: form.getByRole("button", { name: "保存成员权限" }),
  };
}

test.describe("U-02 add-member password", () => {
  test("starts empty, omits blank/whitespace passwords, blocks short ones inline", async ({
    page,
  }) => {
    await registerTenant(page);
    const { form, email, pw, save } = memberForm(page);

    // no default credential; hint says existing members keep their password
    await expect(pw).toHaveValue("");
    await expect(form.getByTestId("member-password-hint")).toContainText(
      "已有成员保留原密码",
    );

    const sent: Request[] = [];
    page.on("request", (r) => {
      if (isMembershipPost(r)) sent.push(r);
    });

    // 1-7 characters: blocked locally, no request
    await email.fill("existing@brand.example");
    await pw.fill("short");
    await save.click();
    await expect(form.getByRole("alert")).toContainText("至少 8 位");
    await expect(pw).toHaveAttribute("aria-invalid", "true");
    expect(sent).toHaveLength(0);

    // whitespace-only: treated as left out, request has no password key
    await pw.fill("     ");
    await expect(form.getByRole("alert")).toHaveCount(0);
    const req = page.waitForRequest(isMembershipPost);
    await save.click();
    const body = (await req).postDataJSON() as Record<string, unknown>;
    expect(body.email).toBe("existing@brand.example");
    expect(Object.prototype.hasOwnProperty.call(body, "password")).toBe(false);
  });

  test("new member without password shows the MEMBER_PASSWORD_REQUIRED prompt", async ({
    page,
  }) => {
    await registerTenant(page);
    const { form, email, pw, save } = memberForm(page);

    // Backend U-02 contract: new email + no password -> 422 MEMBER_PASSWORD_REQUIRED.
    await email.fill("brand-new@brand.example");
    const rejected = page.waitForResponse(response => isMembershipPost(response.request()));
    await save.click();
    const response = await rejected;
    expect(response.status()).toBe(422);
    expect((await response.json()).error.code).toBe("MEMBER_PASSWORD_REQUIRED");
    const alert = form.getByRole("alert");
    await expect(alert).toContainText("新成员需要设置初始密码");
    await expect(pw).toHaveAttribute("aria-invalid", "true");
    await expect(pw).toBeFocused();
    // the email stays so the user can just add a password and retry
    await expect(email).toHaveValue("brand-new@brand.example");
    // typing clears the field error
    await pw.fill("NewMember!2026");
    await expect(alert).toHaveCount(0);
    await save.click();
    await expect(email).toHaveValue("");
    await expect(pw).toHaveValue("");
  });

  test("existing member + password succeeds with no password-reset claim", async ({
    page,
  }) => {
    await registerTenant(page);
    const { email, pw, save } = memberForm(page);

    // create the member first (new email + valid password)
    await email.fill("again@brand.example");
    await pw.fill("FirstPass!2026");
    await save.click();
    await expect(email).toHaveValue("");

    // same email again with a different valid password -> 200, password sent as typed
    await email.fill("again@brand.example");
    await pw.fill("OtherPass!2026");
    const req = page.waitForRequest(isMembershipPost);
    await save.click();
    const body = (await req).postDataJSON() as Record<string, unknown>;
    expect(body.password).toBe("OtherPass!2026");

    const toast = page.locator(".toast");
    await expect(toast).toContainText("已将成员 again@brand.example");
    await expect(toast).not.toContainText("密码");
    await expect(page.locator(".field-error")).toHaveCount(0);
    await expect(email).toHaveValue("");
    await expect(pw).toHaveValue("");
    // Check the stored credential through the real backend, not just the success toast.
    const oldPassword = await page.request.post("/api/v1/auth/login", {
      data: { email: "again@brand.example", password: "FirstPass!2026" },
    });
    expect(oldPassword.status()).toBe(200);
    const replacementPassword = await page.request.post("/api/v1/auth/login", {
      data: { email: "again@brand.example", password: "OtherPass!2026" },
    });
    expect(replacementPassword.status()).toBe(401);
  });
});
