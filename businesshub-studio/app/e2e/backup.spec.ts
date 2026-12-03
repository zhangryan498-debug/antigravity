import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * O2 数据安全 e2e：导出→重置→导入还原、损坏/旧版显式保护、
 * 非法导入拒绝且原数据不覆盖、重置二次确认、移动端横幅可用。
 * 口径：loadState 兼容不动，保护在 App 启动路径（#13 thread seq2/seq6）。
 */

const KEY = "businesshub-studio:v1";

async function addProbeProduct(page: import("@playwright/test").Page) {
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /商品/ })
    .click();
  await page.getByRole("button", { name: "新增商品", exact: true }).click();
  await page.getByLabel("商品名称", { exact: true }).fill("Backup Probe");
  await page.getByLabel("SKU", { exact: true }).fill("BKP-001");
  await page.getByLabel("分类", { exact: true }).fill("Home");
  await page.getByRole("button", { name: "保存商品" }).click();
  await expect(page.getByText("Backup Probe", { exact: true })).toBeVisible();
}

async function exportBackup(page: import("@playwright/test").Page) {
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出备份" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(
    /^businesshub-backup-.*\.json$/,
  );
  const path = await download.path();
  return readFileSync(path, "utf-8");
}

test("export → reset → import restores data with 100% fidelity", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await addProbeProduct(page);
  const exported = await exportBackup(page);
  const parsed = JSON.parse(exported);
  expect(parsed.schemaVersion).toBe(1);
  expect(parsed.products).toHaveLength(6);
  expect(parsed.products.some((p: { sku: string }) => p.sku === "BKP-001")).toBe(
    true,
  );

  await page.getByRole("button", { name: "重置演示数据" }).click();
  const resetDialog = page.getByRole("dialog", { name: "重置演示数据" });
  await expect(resetDialog).toContainText("不可撤销");
  await resetDialog.getByRole("button", { name: "确认重置" }).click();
  await expect(page.getByText("Backup Probe", { exact: true })).toHaveCount(0);

  await page.getByLabel("选择备份文件").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(exported, "utf-8"),
  });
  const importDialog = page.getByRole("dialog", { name: "导入备份确认" });
  await expect(importDialog).toContainText("覆盖当前数据");
  await expect(importDialog).toContainText("5 → 6");
  await importDialog.getByRole("button", { name: "确认导入" }).click();
  await expect(page.getByText("Backup Probe", { exact: true })).toBeVisible();

  await page.reload();
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /商品/ })
    .click();
  await expect(page.getByText("Backup Probe", { exact: true })).toBeVisible();
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? "null"),
    KEY,
  );
  expect(stored.products).toHaveLength(6);
  expect(stored).toEqual(parsed);
  expect(errors).toEqual([]);
});

test("corrupt localStorage triggers explicit protection, never silent seed", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const raw = '{"broken":';
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    [KEY, raw] as const,
  );
  await page.goto("/");
  const dialog = page.getByRole("alertdialog", { name: "数据读取异常" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("本地数据已损坏");
  await expect(dialog.getByRole("button", { name: "导出原始数据" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "确认重置" })).toBeVisible();
  // 未确认前不得静默写入演示种子
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe(raw);

  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "导出原始数据" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^businesshub-raw-.*\.json$/);
  expect(readFileSync(await download.path(), "utf-8")).toBe(raw);
  await expect(dialog.getByRole("status")).toContainText("原始数据已导出");

  await dialog.getByRole("button", { name: "确认重置" }).click();
  await expect(dialog).toContainText("不可撤销");
  await dialog.getByRole("button", { name: "确认重置" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "NOMA · 运营总览", exact: true }),
  ).toBeVisible();
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? "null"),
    KEY,
  );
  expect(stored.schemaVersion).toBe(1);
  expect(stored.products).toHaveLength(5);
  expect(errors).toEqual([]);
});

test("legacy schemaVersion triggers explicit protection with version info", async ({
  page,
}) => {
  await page.addInitScript(
    (key) =>
      localStorage.setItem(key, JSON.stringify({ schemaVersion: 2, products: [] })),
    KEY,
  );
  await page.goto("/");
  const dialog = page.getByRole("alertdialog", { name: "数据读取异常" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("schemaVersion=2");
  expect(
    await page.evaluate((key) => localStorage.getItem(key), KEY),
  ).toBe(JSON.stringify({ schemaVersion: 2, products: [] }));
  await dialog.getByRole("button", { name: "确认重置" }).click();
  await dialog.getByRole("button", { name: "确认重置" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "NOMA · 运营总览", exact: true }),
  ).toBeVisible();
});

test("invalid backup is rejected and original data stays intact", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  const exported = await exportBackup(page);
  const tampered = JSON.parse(exported);
  tampered.products[0].priceCents = -1;
  const before = await page.evaluate((key) => localStorage.getItem(key), KEY);

  await page.getByLabel("选择备份文件").setInputFiles({
    name: "tampered.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(tampered), "utf-8"),
  });
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("导入失败");
  await expect(alert).toContainText("备份内容校验失败");
  await expect(alert).toContainText("当前数据未被修改");
  await expect(page.getByRole("dialog", { name: "导入备份确认" })).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe(
    before,
  );

  // 重试：合法备份可正常导入
  await page.getByLabel("选择备份文件").setInputFiles({
    name: "valid.json",
    mimeType: "application/json",
    buffer: Buffer.from(exported, "utf-8"),
  });
  const importDialog = page.getByRole("dialog", { name: "导入备份确认" });
  await expect(importDialog).toBeVisible();
  await importDialog.getByRole("button", { name: "确认导入" }).click();
  await expect(page.getByRole("status")).toContainText("备份已导入");
  expect(errors).toEqual([]);
});

test("reset requires confirmation and cancel keeps data", async ({ page }) => {
  await page.goto("/");
  await addProbeProduct(page);
  const before = await page.evaluate((key) => localStorage.getItem(key), KEY);
  await page.getByRole("button", { name: "重置演示数据" }).click();
  const dialog = page.getByRole("dialog", { name: "重置演示数据" });
  await expect(dialog).toContainText("不可撤销");
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe(
    before,
  );
  await expect(page.getByText("Backup Probe", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "重置演示数据" }).click();
  await page
    .getByRole("dialog", { name: "重置演示数据" })
    .getByRole("button", { name: "确认重置" })
    .click();
  await expect(page.getByText("Backup Probe", { exact: true })).toHaveCount(0);
});

test("backup actions remain usable on mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  for (const name of ["导出备份", "导入备份", "重置演示数据"]) {
    await expect(page.getByRole("button", { name })).toBeVisible();
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
