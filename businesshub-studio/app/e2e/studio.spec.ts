import { test, expect } from "@playwright/test";
test("merchant workflow persists catalog, site snapshot and automation tasks", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "NOMA · 运营总览", exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: "artifacts/dashboard.png", fullPage: true });
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /商品/ })
    .click();
  await page.getByRole("button", { name: "新增商品", exact: true }).click();
  await page.getByLabel("商品名称", { exact: true }).fill("Studio Tray");
  await page.getByLabel("SKU", { exact: true }).fill("TRAY-001");
  await page.getByLabel("分类", { exact: true }).fill("Home");
  await page.getByRole("button", { name: "保存商品" }).click();
  await expect(page.getByText("Studio Tray", { exact: true })).toBeVisible();
  await page.reload();
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /商品/ })
    .click();
  await expect(page.getByText("Studio Tray", { exact: true })).toBeVisible();
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: "站点生成" })
    .click();
  await page.getByLabel("品牌名", { exact: true }).fill("STUDIO");
  await page.getByRole("button", { name: "生成并保存草稿" }).click();
  await page.getByRole("button", { name: "发布前检查" }).click();
  await page.getByRole("button", { name: "确认保存本地快照" }).click();
  await expect(page.getByText("本地快照：1 个版本")).toBeVisible();
  await page.screenshot({ path: "artifacts/builder.png", fullPage: true });
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /运营自动化/ })
    .click();
  await page.getByRole("button", { name: "试运行" }).first().click();
  await expect(page.getByText("新建 3 项任务", { exact: true })).toBeVisible();
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /任务/ })
    .click();
  await expect(page.getByText("补货：Studio Tray")).toBeVisible();
  expect(errors).toEqual([]);
});
test("mobile navigation remains accessible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "打开菜单" }).click();
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /商品/ })
    .click();
  await expect(
    page.getByRole("heading", { name: "商品", exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: "artifacts/mobile.png", fullPage: true });
});

// --- O3 reinforcement (task #12): failure paths.

test("input validation failure shows alert and keeps catalog unchanged", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /商品/ })
    .click();
  const rows = page.locator(".product-table tbody tr");
  const before = await rows.count();
  await page.getByRole("button", { name: "新增商品", exact: true }).click();
  // name shorter than the 2-character minimum passes native validation but
  // fails the Zod schema, surfacing the inline role=alert error.
  await page.getByLabel("商品名称", { exact: true }).fill("X");
  await page.getByLabel("SKU", { exact: true }).fill("VALID-SKU-1");
  await page.getByLabel("分类", { exact: true }).fill("Home");
  await page.getByRole("button", { name: "保存商品" }).click();
  await expect(page.getByRole("alert")).toHaveText("商品名称至少 2 个字符");
  await expect(page.getByRole("dialog", { name: "商品编辑" })).toBeVisible();
  expect(await rows.count()).toBe(before);
  // second variant: duplicate SKU with otherwise valid input.
  await page.getByLabel("商品名称", { exact: true }).fill("Valid Name");
  await page.getByLabel("SKU", { exact: true }).fill("AST-TOTE-001");
  await page.getByRole("button", { name: "保存商品" }).click();
  await expect(page.getByRole("alert")).toHaveText("SKU 已存在");
  expect(await rows.count()).toBe(before);
});

// O7 AC-O7-2 对齐：缺描述与 SEO 标题的商品行内审核按钮须为 disabled 并给出原因与「去补齐」入口，点击不弹确认框。
test("approval precondition blocks product without description and SEO", async ({
  page,
}) => {
  const errors: string[] = [];
  let dialogCount = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", () => {
    dialogCount += 1;
  });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /商品/ })
    .click();
  const row = page.locator(".product-table tbody tr", {
    hasText: "Noma Linen Shirt",
  });
  await expect(row.locator(".status-chip")).toHaveText("草稿");
  const approveBtn = row.getByRole("button", { name: /审核通过 Noma Linen Shirt/ });
  await expect(approveBtn).toBeDisabled();
  await expect(row).toContainText("缺少商品描述或 SEO 标题");
  await expect(row.getByRole("button", { name: /去补齐 Noma Linen Shirt/ })).toBeVisible();
  expect(dialogCount).toBe(0);
  await expect(row.locator(".status-chip")).toHaveText("草稿");
  expect(errors).toEqual([]);
});
