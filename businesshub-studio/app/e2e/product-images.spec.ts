import { test, expect, type Page } from "@playwright/test";

// 合法 1×1 PNG（带完整 magic bytes + IHDR/IDAT/IEND）
const VALID_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

// 合法最小 JPEG（带 FF D8 FF 头）
const VALID_JPG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01,
  0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
]);

// 合法最小 WebP（RIFF....WEBP VP8L）
const VALID_WEBP = Buffer.from(
  "UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=",
  "base64",
);

const SVG_FILE = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>',
  "utf8",
);

async function resetIsolatedStorage(page: Page) {
  await page.goto("/");
  await page.evaluate(async () => {
    window.localStorage.clear();
    await new Promise<void>((resolve) => {
      const req = window.indexedDB.deleteDatabase("businesshub-media:v1");
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  });
  await page.reload();
}

async function openProducts(page: Page) {
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /商品/ })
    .click();
  await expect(page.getByRole("heading", { name: "商品", exact: true })).toBeVisible();
}

test.describe("N2 本地商品图片上传与保存（AC-N2-1 … AC-N2-14）", () => {
  test("AC-N2-1 & AC-N2-7: 支持 JPG/PNG/WebP，拒绝超 5MB 与 SVG 且保留已成功图与已填字段", async ({
    page,
  }) => {
    await resetIsolatedStorage(page);
    await openProducts(page);
    await page.getByRole("button", { name: "新增商品", exact: true }).click();

    // D-N2-1: 上传区显式说明未剥离 EXIF 及可能含定位或设备信息的隐私风险
    const imageHint = page.locator("#product-image-hint");
    await expect(imageHint).toContainText("未剥离 EXIF");
    await expect(imageHint).toContainText("定位或设备信息");

    await page.getByLabel("商品名称", { exact: true }).fill("Canvas Tote");
    await page.getByLabel("SKU", { exact: true }).fill("TOTE-IMG-01");
    await page.getByLabel("分类", { exact: true }).fill("Bags");

    const fileInput = page.locator("#product-image-input");
    await fileInput.setInputFiles([
      { name: "a.png", mimeType: "image/png", buffer: VALID_PNG },
      { name: "b.jpg", mimeType: "image/jpeg", buffer: VALID_JPG },
      { name: "c.webp", mimeType: "image/webp", buffer: VALID_WEBP },
    ]);

    const grid = page.getByTestId("product-image-grid");
    await expect(grid.locator(".image-cell")).toHaveCount(3);

    // 选超 5MB（6.2MB）文件与 SVG 文件
    const bigJpg = Buffer.alloc(Math.round(6.2 * 1024 * 1024));
    VALID_JPG.copy(bigJpg, 0);
    await fileInput.setInputFiles([
      { name: "huge.jpg", mimeType: "image/jpeg", buffer: bigJpg },
      { name: "xss.svg", mimeType: "image/svg+xml", buffer: SVG_FILE },
    ]);

    const errorList = page.locator(".upload-error-list");
    await expect(errorList).toContainText("超过 5 MB");
    await expect(errorList).toContainText("6.2 MB");
    await expect(errorList).toContainText("只支持 JPG、PNG、WebP");

    // 已成功的 3 张图和表单字段全部保留
    await expect(grid.locator(".image-cell")).toHaveCount(3);
    await expect(page.getByLabel("商品名称", { exact: true })).toHaveValue("Canvas Tote");
    await expect(page.getByLabel("SKU", { exact: true })).toHaveValue("TOTE-IMG-01");
  });

  test("AC-N2-2, AC-N2-3 & AC-N2-5: alt 必填聚焦、列表与站点预览显示真实图、刷新后保持", async ({
    page,
  }) => {
    await resetIsolatedStorage(page);
    await openProducts(page);

    // 编辑首个已审核商品 Aster Daily Tote
    await page.getByRole("button", { name: "编辑" }).first().click();
    await page.locator("#product-image-input").setInputFiles([
      { name: "cover.png", mimeType: "image/png", buffer: VALID_PNG },
    ]);
    await expect(page.getByTestId("product-image-grid").locator(".image-cell")).toHaveCount(1);

    // AC-N2-3: alt 留空直接点保存 → 拦截、aria-invalid="true"、焦点落在该输入框
    await page.getByRole("button", { name: "保存商品" }).click();
    const altInput = page.getByLabel("第 1 张图片描述（alt）");
    await expect(altInput).toHaveAttribute("aria-invalid", "true");
    await expect(altInput).toBeFocused();
    await expect(page.getByText(/请填写图片描述（alt）/)).toBeVisible();

    // 填写 alt 后保存
    await altInput.fill("米色帆布托特包正面");
    await page.getByRole("button", { name: "保存商品" }).click();

    // AC-N2-2: 列表出现真实 blob: img
    const listImg = page.locator('table.product-table img[alt="米色帆布托特包正面"]');
    await expect(listImg).toBeVisible();
    const listSrc = await listImg.getAttribute("src");
    expect(listSrc?.startsWith("blob:")).toBe(true);

    // 重新审核通过并在站点预览检查真实图
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "审核通过" }).first().click();
    await page
      .getByRole("navigation", { name: "主导航" })
      .getByRole("button", { name: "站点生成" })
      .click();
    const previewImg = page.locator('.site-product-grid img[alt="米色帆布托特包正面"]');
    await expect(previewImg).toBeVisible();
    expect((await previewImg.getAttribute("src"))?.startsWith("blob:")).toBe(true);

    // AC-N2-5: 刷新页面后列表仍有 img
    await page.reload();
    await openProducts(page);
    const reloadedImg = page.locator('table.product-table img[alt="米色帆布托特包正面"]');
    await expect(reloadedImg).toBeVisible();
    expect((await reloadedImg.getAttribute("src"))?.startsWith("blob:")).toBe(true);
  });

  test("AC-N2-4: QuotaExceededError 显示页面级 alert 与重试按钮且保留表单", async ({
    page,
  }) => {
    await resetIsolatedStorage(page);
    await openProducts(page);
    await page.getByRole("button", { name: "新增商品", exact: true }).click();
    await page.getByLabel("商品名称", { exact: true }).fill("Quota Lamp");
    await page.getByLabel("SKU", { exact: true }).fill("LAMP-Q-01");
    await page.getByLabel("分类", { exact: true }).fill("Lighting");

    // 注入一次性的 IDBObjectStore.prototype.add QuotaExceededError
    await page.evaluate(() => {
      const orig = IDBObjectStore.prototype.add;
      let fired = false;
      (IDBObjectStore.prototype as unknown as { add: typeof orig }).add = function (
        ...args: Parameters<typeof orig>
      ) {
        if (!fired) {
          fired = true;
          throw new DOMException("Quota exceeded", "QuotaExceededError");
        }
        return orig.apply(this, args);
      };
    });

    await page.locator("#product-image-input").setInputFiles([
      { name: "lamp.png", mimeType: "image/png", buffer: VALID_PNG },
    ]);

    const quotaAlert = page.locator(".image-quota-alert[role='alert']");
    await expect(quotaAlert).toBeVisible();
    await expect(quotaAlert).toContainText("浏览器本地空间不足");
    await expect(page.getByLabel("商品名称", { exact: true })).toHaveValue("Quota Lamp");

    // 点击重试后恢复正常写入
    await quotaAlert.getByRole("button", { name: "重试" }).click();
    await expect(page.getByTestId("product-image-grid").locator(".image-cell")).toHaveCount(1);
    await expect(quotaAlert).toHaveCount(0);
  });

  test("AC-N2-6 & AC-N2-8: 纯键盘操作路径、删除首图后次图升为封面与撤销恢复", async ({
    page,
  }) => {
    await resetIsolatedStorage(page);
    await openProducts(page);
    await page.getByRole("button", { name: "编辑" }).first().click();

    // AC-N2-6: 键盘焦点可达上传触发器
    const trigger = page.locator(".upload-trigger");
    await trigger.focus();
    await expect(trigger).toBeFocused();
    await page.locator("#product-image-input").setInputFiles([
      { name: "one.png", mimeType: "image/png", buffer: VALID_PNG },
      { name: "two.jpg", mimeType: "image/jpeg", buffer: VALID_JPG },
    ]);

    const grid = page.getByTestId("product-image-grid");
    await expect(grid.locator(".image-cell")).toHaveCount(2);

    // 键盘 Tab 到 alt 输入框
    await page.keyboard.press("Tab");
    const firstAlt = page.getByLabel("第 1 张图片描述（alt）");
    await expect(firstAlt).toBeFocused();
    await firstAlt.fill("主图A");

    const secondAlt = page.getByLabel("第 2 张图片描述（alt）");
    await secondAlt.fill("次图B");

    // AC-N2-8: 删除首图后原第二张升为第 1 张；点击撤销可恢复
    await page.getByRole("button", { name: "删除第 1 张图片" }).click();
    await expect(grid.locator(".image-cell")).toHaveCount(1);
    await expect(page.getByLabel("第 1 张图片描述（alt）")).toHaveValue("次图B");

    await page.locator(".image-undo-bar").getByRole("button", { name: "撤销" }).click();
    await expect(grid.locator(".image-cell")).toHaveCount(2);

    // 再次删除首图并保存，列表封面应变为次图B
    await page.getByRole("button", { name: "删除第 1 张图片" }).click();
    await page.getByRole("button", { name: "保存商品" }).click();
    await expect(page.locator('table.product-table img[alt="次图B"]')).toBeVisible();
  });

  test("AC-N2-9: 上传 3 张中途取消保留已完成项且表单不变", async ({ page }) => {
    await resetIsolatedStorage(page);
    await openProducts(page);
    await page.getByRole("button", { name: "新增商品", exact: true }).click();
    await page.getByLabel("商品名称", { exact: true }).fill("Cancel Vase");

    // 第 1 张快速完成，第 2 张放慢 1200ms 以便确定性在中途点击「取消上传」
    await page.evaluate(() => {
      const orig = IDBObjectStore.prototype.add;
      let callIndex = 0;
      (IDBObjectStore.prototype as unknown as { add: typeof orig }).add = function (
        ...args: Parameters<typeof orig>
      ) {
        callIndex += 1;
        const delay = callIndex === 1 ? 0 : 1200;
        const req = orig.apply(this, args);
        const origSetSuccess = Object.getOwnPropertyDescriptor(
          IDBRequest.prototype,
          "onsuccess",
        )?.set;
        if (origSetSuccess && delay > 0) {
          Object.defineProperty(req, "onsuccess", {
            set(fn) {
              origSetSuccess.call(this, (ev: Event) => {
                window.setTimeout(() => fn?.(ev), delay);
              });
            },
          });
        }
        return req;
      };
    });

    await page.locator("#product-image-input").setInputFiles([
      { name: "1.png", mimeType: "image/png", buffer: VALID_PNG },
      { name: "2.png", mimeType: "image/png", buffer: VALID_PNG },
      { name: "3.png", mimeType: "image/png", buffer: VALID_PNG },
    ]);

    const cancelBtn = page.getByRole("button", { name: "取消上传" });
    await expect(cancelBtn).toBeVisible();
    // 等第一张完成再取消
    await expect(page.getByTestId("product-image-grid").locator(".image-cell")).toHaveCount(1);
    await cancelBtn.click();

    await expect(page.locator(".upload-progress-bar")).toHaveCount(0);
    await expect(page.getByText(/已取消，保留已完成的/)).toBeVisible();
    await expect(page.getByLabel("商品名称", { exact: true })).toHaveValue("Cancel Vase");
    const count = await page.getByTestId("product-image-grid").locator(".image-cell").count();
    expect(count).toBeGreaterThanOrEqual(1);
    expect(count).toBeLessThan(3);
  });

  test("AC-N2-10: 无图商品显示含商品名的「补图」入口，点击打开弹层并聚焦上传按钮", async ({
    page,
  }) => {
    await resetIsolatedStorage(page);
    await openProducts(page);

    const addImgBtn = page.getByRole("button", { name: "给 Aster Daily Tote 补图" });
    await expect(addImgBtn).toBeVisible();
    await addImgBtn.click();

    await expect(page.getByRole("dialog", { name: "商品编辑" })).toBeVisible();
    await expect(page.locator(".upload-trigger")).toBeFocused();
  });

  test("AC-N2-11 & AC-N2-12: 备份导出不含 data:image 且有显式声明，导入缺图备份显示图片文件缺失与重新上传", async ({
    page,
  }) => {
    await resetIsolatedStorage(page);
    await openProducts(page);

    // 顶部横幅显式包含不含图片文件提示
    await expect(page.locator(".demo-banner")).toContainText("备份不含图片文件");

    // 先上传 1 张图保存
    await page.getByRole("button", { name: "编辑" }).first().click();
    await page.locator("#product-image-input").setInputFiles([
      { name: "backup.png", mimeType: "image/png", buffer: VALID_PNG },
    ]);
    await page.getByLabel("第 1 张图片描述（alt）").fill("备份测试图");
    await page.getByRole("button", { name: "保存商品" }).click();

    // 导出备份并验证 JSON 内容
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "导出备份" }).click();
    const download = await downloadPromise;
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
    const backupJson = Buffer.concat(chunks).toString("utf8");
    expect(backupJson).not.toContain("data:image");
    const parsed = JSON.parse(backupJson);
    expect(parsed.products[0].media).toHaveLength(1);

    // 清空本地存储与 IndexedDB 模拟换设备后导入该备份
    await resetIsolatedStorage(page);
    await page.locator('input[aria-label="选择备份文件"]').setInputFiles({
      name: "backup-with-missing-img.json",
      mimeType: "application/json",
      buffer: Buffer.from(backupJson, "utf8"),
    });
    await expect(page.getByRole("dialog", { name: "导入备份确认" })).toContainText(
      "备份不含图片文件",
    );
    await page.getByRole("button", { name: "确认导入" }).click();

    await openProducts(page);
    await expect(page.getByText("图片文件缺失")).toBeVisible();
    await expect(page.getByRole("button", { name: /重新上传/ })).toBeVisible();
  });

  test("AC-N2-13: 静态导出含真实图片或缺失图片时给出明确提示", async ({ page }) => {
    await resetIsolatedStorage(page);
    await openProducts(page);

    // 给首个商品上传图并审核通过
    await page.getByRole("button", { name: "编辑" }).first().click();
    await page.locator("#product-image-input").setInputFiles([
      { name: "export.png", mimeType: "image/png", buffer: VALID_PNG },
    ]);
    await page.getByLabel("第 1 张图片描述（alt）").fill("导出图 <ok>");
    await page.getByRole("button", { name: "保存商品" }).click();

    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "审核通过" }).first().click();

    await page
      .getByRole("navigation", { name: "主导航" })
      .getByRole("button", { name: "站点生成" })
      .click();
    await expect(page.getByRole("heading", { name: "生成你的品牌站点" })).toBeVisible();
    await page.getByRole("button", { name: "生成并保存草稿" }).click();
    await expect(page.getByText("站点草稿已生成，已创建审核任务")).toBeVisible();
    await page.getByTestId("export-static-site").click();

    // 若触发未保存草稿确认弹层，点击「保存草稿并继续」进入摘要弹层
    const unsavedSave = page.getByTestId("export-unsaved-save");
    if (await unsavedSave.isVisible({ timeout: 800 }).catch(() => false)) {
      await unsavedSave.click();
    }

    const modal = page.getByTestId("export-summary-modal");
    await expect(modal).toBeVisible();
    await expect(modal).toContainText("图片：1 张");

    const dlPromise = page.waitForEvent("download");
    await page.getByTestId("export-confirm").click();
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toMatch(/\.zip$/);
    const stream = await dl.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
    const zipBuf = Buffer.concat(chunks);
    const zipLatin = zipBuf.toString("latin1");
    expect(zipLatin).toContain("images/");
    expect(zipBuf.toString("utf8")).toContain("&lt;ok&gt;");
  });

  test("AC-N2-14: 390px 视口下上传按钮 >= 44x44 且缩略图网格无横向溢出", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await resetIsolatedStorage(page);
    await page.getByRole("button", { name: "打开菜单" }).click();
    await openProducts(page);
    await page.getByRole("button", { name: "编辑" }).first().click();

    const triggerBox = await page.locator(".upload-trigger").boundingBox();
    expect(triggerBox).not.toBeNull();
    expect(triggerBox!.width).toBeGreaterThanOrEqual(44);
    expect(triggerBox!.height).toBeGreaterThanOrEqual(44);

    await page.locator("#product-image-input").setInputFiles([
      { name: "m1.png", mimeType: "image/png", buffer: VALID_PNG },
      { name: "m2.jpg", mimeType: "image/jpeg", buffer: VALID_JPG },
    ]);
    const grid = page.getByTestId("product-image-grid");
    await expect(grid.locator(".image-cell")).toHaveCount(2);

    const overflow = await grid.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(overflow.scrollWidth).toBe(overflow.clientWidth);
  });
});
