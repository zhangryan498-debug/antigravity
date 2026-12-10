import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * N1 CSV 导入 e2e（规格 businesshub-csv-import-spec.md §5 AC-N1-1…13）。
 * 夹具为规格 §5 原文；GBK 夹具用已验证的 GBK 字节（C4E3BAC3＝你好）。
 */

const KEY = "businesshub-studio:v1";
const HEADER = "name,sku,category,price,stock,description,seoTitle";
const FIXTURE = `${HEADER}
Import A,IMP-A-001,Home,10.00,5,Desc A,SEO A
Import B,IMP-B-002,Home,20.00,6,Desc B,SEO B
Import C,IMP-C-003,Home,30.00,7,Desc C,SEO C
Import D,IMP-D-004,Home,40.00,8,Desc D,SEO D
Bad Row,IMP-BAD-005,Home,-5,9,Desc Bad,SEO Bad
`;

type Page = import("@playwright/test").Page;

async function openImport(page: Page) {
  const menu = page.getByRole("button", { name: "打开菜单" });
  if (await menu.isVisible()) await menu.click();
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /商品/ })
    .click();
  await page.getByRole("button", { name: "展开导入流程" }).click();
}

async function upload(page: Page, content: string | Buffer, name = "data.csv") {
  await page.getByLabel("选择 CSV 文件").setInputFiles({
    name,
    mimeType: "text/csv",
    buffer: typeof content === "string" ? Buffer.from(content, "utf-8") : content,
  });
}

async function productCount(page: Page): Promise<number> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw).products as unknown[]).length : 0;
  }, KEY);
}

test("AC-N1-1/5: fixture 5 rows 1 bad → write 4, report 1, no persist before confirm", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await openImport(page);

  const templatePromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载 CSV 模板" }).click();
  const template = await templatePromise;
  expect(template.suggestedFilename()).toBe("businesshub-template.csv");
  expect(readFileSync(await template.path(), "utf-8").split("\n")[0]).toBe(
    HEADER,
  );

  const before = await productCount(page);
  await upload(page, FIXTURE);
  await expect(page.getByText("数据行 5 行")).toBeVisible();
  expect(await productCount(page)).toBe(before);

  await page.getByRole("button", { name: "开始校验" }).click();
  await expect(page.locator(".import-meta[role='status']")).toContainText("成功 4 行 · 错误 1 行");
  const errorTable = page.locator(".import-error-table");
  await expect(errorTable).toContainText("第 5 行");
  await expect(errorTable).toContainText("price");
  await expect(errorTable).toContainText("价格必须大于 0");
  expect(await productCount(page)).toBe(before);

  const reportPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载错误报告" }).click();
  const report = await reportPromise;
  const reportText = readFileSync(await report.path(), "utf-8");
  expect(reportText.trim().split("\n")).toHaveLength(2);
  expect(reportText).toContain("5,price,价格必须大于 0");
  expect(await productCount(page)).toBe(before);

  await expect(page.getByText("将写入 4 行成功行、跳过 1 行错误行")).toBeVisible();
  await page.getByRole("button", { name: "确认写入" }).click();
  await expect(page.locator(".import-summary")).toContainText(
    "成功 4 行 · 跳过 1 行 · 失败 0 行",
  );
  // 首次 commit 落盘完整状态：内存种子 5 件＋导入 4 件＝9（写入行数为 4）
  expect(await productCount(page)).toBe(9);
  await expect(page.locator("tr.row-new")).toHaveCount(4);
  await page.reload();
  expect(await productCount(page)).toBe(9);
  expect(errors).toEqual([]);
});

test("AC-N1-2: duplicate SKU against existing product is blocked, original untouched", async ({
  page,
}) => {
  await page.goto("/");
  await openImport(page);
  await upload(
    page,
    `${HEADER}\nDup,ast-tote-001,Home,10,5,,\nFresh,IMP-NEW-001,Home,10,5,,\n`,
  );
  await page.getByRole("button", { name: "开始校验" }).click();
  await expect(page.locator(".import-error-table")).toContainText(
    "SKU 已存在（与现有商品 AST-TOTE-001 重复）",
  );
  await page.getByRole("button", { name: "确认写入" }).click();
  await expect(page.locator(".import-summary")).toContainText("成功 1 行");
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? "null"),
    KEY,
  );
  const tote = stored.products.find(
    (product: { sku: string }) => product.sku === "AST-TOTE-001",
  );
  expect(tote.name).toBe("Aster Daily Tote");
  expect(
    stored.products.filter(
      (product: { sku: string }) => product.sku === "AST-TOTE-001",
    ),
  ).toHaveLength(1);
});

test("AC-N1-3/8: retry failed rows, corrected re-upload and full re-upload are idempotent", async ({
  page,
}) => {
  await page.goto("/");
  await openImport(page);
  await upload(page, FIXTURE);
  await page.getByRole("button", { name: "开始校验" }).click();
  await page.getByRole("button", { name: "确认写入" }).click();
  await expect(page.locator(".import-summary")).toContainText("成功 4 行");
  const afterFirst = await productCount(page);

  // 只重试失败行：原坏行仍失败，不产生写入
  await page.getByRole("button", { name: "只重试失败行" }).click();
  await expect(page.locator(".import-meta[role='status']")).toContainText("成功 0 行 · 错误 1 行");
  expect(await productCount(page)).toBe(afterFirst);

  // 修正价格后作为新文件重试：写入 1 行且无重复
  await upload(
    page,
    `${HEADER}\nBad Row,IMP-BAD-005,Home,50.00,9,Desc Bad,SEO Bad\n`,
    "fixed.csv",
  );
  await page.getByRole("button", { name: "开始校验" }).click();
  await expect(page.locator(".import-meta[role='status']")).toContainText("成功 1 行 · 错误 0 行");
  await page.getByRole("button", { name: "确认写入" }).click();
  expect(await productCount(page)).toBe(afterFirst + 1);

  // 整文件重传：已成功行全被 R4 拦截，0 行写入（天然幂等）
  await upload(page, FIXTURE, "again.csv");
  await page.getByRole("button", { name: "开始校验" }).click();
  await expect(page.locator(".import-meta[role='status']")).toContainText("成功 0 行 · 错误 5 行");
  expect(await productCount(page)).toBe(afterFirst + 1);
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? "null"),
    KEY,
  );
  expect(
    stored.products.filter(
      (product: { sku: string }) => product.sku === "IMP-BAD-005",
    ),
  ).toHaveLength(1);
});

test("AC-N1-4: error report table headers have scope and row links are keyboard activatable", async ({
  page,
}) => {
  await page.goto("/");
  await openImport(page);
  await upload(page, FIXTURE);
  await page.getByRole("button", { name: "开始校验" }).click();
  // evaluateAll does not auto-wait: wait for the rendered error table first.
  await expect(page.locator(".import-error-table th")).toHaveCount(4);
  const scopes = await page
    .locator(".import-error-table th")
    .evaluateAll((ths) => ths.map((th) => th.getAttribute("scope")));
  expect(scopes).toEqual(["col", "col", "col", "col"]);
  const link = page.locator(".import-row-link").first();
  await link.focus();
  await page.keyboard.press("Enter");
  const focusedId = await page.evaluate(() => document.activeElement?.id);
  expect(focusedId).toBe("import-error-row-0");
});

test("AC-N1-6: storage write failure rolls back with 0 rows persisted and retry works", async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as unknown as { __failWrites: boolean }).__failWrites = true;
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if ((window as unknown as { __failWrites: boolean }).__failWrites)
        throw new DOMException("quota exceeded", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await page.goto("/");
  await openImport(page);
  await upload(page, FIXTURE);
  await page.getByRole("button", { name: "开始校验" }).click();
  await page.getByRole("button", { name: "确认写入" }).click();
  const alert = page.locator(".import-error[role='alert']");
  await expect(alert).toContainText("0 行落库");
  expect(await productCount(page)).toBe(0);
  await page.evaluate(() => {
    (window as unknown as { __failWrites: boolean }).__failWrites = false;
  });
  await page.getByRole("button", { name: "重试写入" }).click();
  await expect(page.locator(".import-summary")).toContainText("成功 4 行");
  // 重试成功后落盘完整状态：种子 5＋导入 4＝9
  expect(await productCount(page)).toBe(9);
});

test("AC-N1-7/12: illegal prices all fail with Chinese reasons, no Zod English leakage", async ({
  page,
}) => {
  await page.goto("/");
  await openImport(page);
  await upload(
    page,
    `${HEADER}\nP1,P-1,Home,0,5,,\nP2,P-2,Home,-5,5,,\nP3,P-3,Home,abc,5,,\nP4,P-4,Home,1000001,5,,\n`,
  );
  await page.getByRole("button", { name: "开始校验" }).click();
  await expect(page.locator(".import-meta[role='status']")).toContainText("成功 0 行 · 错误 4 行");
  const table = page.locator(".import-error-table");
  await expect(table).toContainText("价格必须大于 0");
  await expect(table).toContainText("价格必须为数值");
  await expect(table).toContainText("价格超出上限");
  const bodyText = await page.locator("body").innerText();
  expect(bodyText).not.toContain("String must contain");
  expect(await productCount(page)).toBe(0);
});

test("AC-N1-9: quoted comma/CRLF/BOM, GBK bytes and undecodable file", async ({
  page,
}) => {
  await page.goto("/");
  await openImport(page);
  await upload(
    page,
    `\uFEFF${HEADER}\r\n"Tray, Large",TRAY-L-001,Home,10.00,5,,\r\n`,
    "bom.csv",
  );
  await page.getByRole("button", { name: "开始校验" }).click();
  await expect(page.locator(".import-meta[role='status']")).toContainText("成功 1 行 · 错误 0 行");
  await page.getByRole("button", { name: "确认写入" }).click();
  await expect(page.getByText("Tray, Large", { exact: true })).toBeVisible();

  // GBK 字节文件（你好＝C4E3BAC3，node 实测已验证）
  const gbk = Buffer.concat([
    Buffer.from(`${HEADER}\n`, "utf-8"),
    Buffer.from([0xc4, 0xe3, 0xba, 0xc3]),
    Buffer.from(",GBK-001,Home,10.00,5,,\n", "utf-8"),
  ]);
  await page.getByLabel("文件编码").selectOption("gbk");
  await upload(page, gbk, "gbk.csv");
  await page.getByRole("button", { name: "开始校验" }).click();
  await expect(page.locator(".import-meta[role='status']")).toContainText("成功 1 行 · 错误 0 行");
  await page.getByRole("button", { name: "确认写入" }).click();
  await expect(page.getByText("你好", { exact: true })).toBeVisible();

  // 不可解码文件：U+FFFD 阻断，不进入映射
  await page.getByLabel("文件编码").selectOption("utf-8");
  await upload(page, Buffer.from([0xff, 0xfe, 0x41]), "bad.bin");
  await expect(page.locator(".import-error[role='alert']")).toContainText(
    "U+FFFD",
  );
  await expect(page.locator(".import-mapping-table")).toHaveCount(0);
});

test("AC-N1-10: over 5000 rows and over 5MB are rejected with 0 rows persisted", async ({
  page,
}) => {
  await page.goto("/");
  await openImport(page);
  const manyRows =
    HEADER +
    "\n" +
    Array.from(
      { length: 5001 },
      (_, i) => `Row ${i},ROW-${i},Home,10,1,,`,
    ).join("\n");
  await upload(page, manyRows, "many.csv");
  await expect(page.locator(".import-error[role='alert']")).toContainText(
    "文件超出上限（5000 行）",
  );
  expect(await productCount(page)).toBe(0);
  await upload(page, Buffer.alloc(5 * 1024 * 1024 + 1, 0x61), "big.csv");
  await expect(page.locator(".import-error[role='alert']")).toContainText(
    "文件超出上限（5MB）",
  );
  expect(await productCount(page)).toBe(0);
});

test("AC-N1-11: error report escapes formula-leading raw cells", async ({
  page,
}) => {
  await page.goto("/");
  await openImport(page);
  await upload(page, `${HEADER}\n=cmd,EQ-001,Home,-1,3,,\n`);
  await page.getByRole("button", { name: "开始校验" }).click();
  const reportPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载错误报告" }).click();
  const report = await reportPromise;
  const text = readFileSync(await report.path(), "utf-8");
  expect(text).toContain("'=cmd,EQ-001");
});

test("AC-N1-12: mapping errors are inline with aria-invalid/describedby and manual mapping works", async ({
  page,
}) => {
  await page.goto("/");
  await openImport(page);
  await upload(
    page,
    `名称,编码,分类,价格,库存,描述,SEO\n行一,ZH-001,Home,10,5,,\n`,
    "zh.csv",
  );
  const mappingError = page.locator("#import-mapping-error");
  await expect(mappingError).toContainText("必填字段未全部映射");
  const nameSelect = page.getByLabel("映射 商品名称");
  await expect(nameSelect).toHaveAttribute("aria-invalid", "true");
  await expect(nameSelect).toHaveAttribute(
    "aria-describedby",
    "import-mapping-error",
  );
  await expect(page.getByRole("button", { name: "开始校验" })).toBeDisabled();
  await nameSelect.selectOption("0");
  await page.getByLabel("映射 SKU").selectOption("1");
  await page.getByLabel("映射 分类").selectOption("2");
  await page.getByLabel("映射 价格（USD）").selectOption("3");
  await page.getByLabel("映射 库存").selectOption("4");
  await expect(mappingError).toHaveCount(0);
  await page.getByRole("button", { name: "开始校验" }).click();
  await expect(page.locator(".import-meta[role='status']")).toContainText("成功 1 行 · 错误 0 行");
  await page.getByRole("button", { name: "确认写入" }).click();
  await expect(page.getByText("行一", { exact: true })).toBeVisible();
});

test("AC-N1-13: 390px partial success counts announced and error cards have no horizontal scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await openImport(page);
  await upload(page, FIXTURE);
  await page.getByRole("button", { name: "开始校验" }).click();
  await page.getByRole("button", { name: "确认写入" }).click();
  const summary = page.locator(".import-summary[role='status']");
  await expect(summary).toContainText("成功 4 行 · 跳过 1 行 · 失败 0 行");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
  const box = await page
    .getByRole("button", { name: "下载错误报告" })
    .first()
    .boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
});

test("cancel keeps the selected file and mapping for retry (BL-05)", async ({
  page,
}) => {
  await page.goto("/");
  await openImport(page);
  await upload(page, FIXTURE);
  await page.getByRole("button", { name: "开始校验" }).click();
  await page.getByRole("button", { name: "取消" }).click();
  await expect(page.getByText("已选文件：data.csv")).toBeVisible();
  await expect(page.locator(".import-mapping-table")).toBeVisible();
  await expect(page.locator(".import-error-table")).toHaveCount(0);
  await page.getByRole("button", { name: "开始校验" }).click();
  await expect(page.locator(".import-meta[role='status']")).toContainText("成功 4 行 · 错误 1 行");
  expect(await productCount(page)).toBe(0);
});
