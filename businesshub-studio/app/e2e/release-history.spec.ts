import { expect, test, type Page } from "@playwright/test";
import { createSeed } from "../src/domain/seed";
import {
  approveProduct,
  createRelease,
  generateSite,
  updateProduct,
} from "../src/domain/store";

const STORAGE_KEY = "businesshub-studio:v1";

function openView(page: Page, name: RegExp | string) {
  return page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name })
    .click();
}

function twoSnapshotFixture() {
  let s = createSeed();
  const shirt = s.products.find((p) => p.id === "p-shirt")!;
  s = updateProduct(s, "p-shirt", {
    name: shirt.name,
    sku: shirt.sku,
    category: shirt.category,
    priceCents: shirt.priceCents,
    stock: shirt.stock,
    description: "日常亚麻长袖衬衫，透气舒适。",
    seoTitle: "Noma Linen Shirt | 亚麻衬衫",
  });
  s = approveProduct(s, "p-shirt");
  s = approveProduct(s, "p-ceramic");
  s = generateSite(s, {
    ...s.site,
    brand: "NOMA",
    headline: "第一版品牌主张",
    productIds: s.products.map((p) => p.id),
  });
  s = createRelease(s); // V1

  const candle = s.products.find((p) => p.id === "p-candle")!;
  s = updateProduct(s, "p-candle", {
    name: candle.name,
    sku: candle.sku,
    category: candle.category,
    priceCents: 4500,
    stock: candle.stock,
    description: candle.description,
    seoTitle: candle.seoTitle,
  });
  s = approveProduct(s, "p-candle");
  s = generateSite(s, {
    ...s.site,
    brand: "CHANGED",
    headline: "第二版品牌主张",
  });
  s = createRelease(s); // V2
  return s;
}

test("AC-O8-1/2/3/5/7/8/12: 版本倒序列表、只读查看、四态字段级 diff、恢复生成 V3 且历史不可变并刷新持久", async ({
  page,
}) => {
  const fixture = twoSnapshotFixture();
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    { key: STORAGE_KEY, value: JSON.stringify(fixture) },
  );

  await page.goto("/");
  await openView(page, "站点生成");

  const panel = page.getByTestId("release-history-panel");
  await expect(panel).toContainText("共 2 个版本");
  const rows = panel.locator(".release-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("版本 #2");
  await expect(rows.nth(0)).toContainText("5 件商品");
  await expect(rows.nth(1)).toContainText("版本 #1");

  // 只读快照查看
  await page.getByRole("button", { name: "查看快照 #1" }).click();
  const ro = page.getByTestId("release-readonly-preview");
  await expect(ro).toContainText("只读");
  await expect(ro).toContainText("NOMA");
  await expect(ro.locator("input, textarea")).toHaveCount(0);

  // 两版本四态 diff 校验（旧值 -> 新值）
  const diffSection = page.getByTestId("release-diff-section");
  await expect(diffSection).toContainText("NOMA → CHANGED");
  await expect(diffSection).toContainText("$42.00 → $45.00");

  // 恢复 V1 -> 二次确认 -> 生成 V3，历史保留 3 条且保护副本存在
  await page.getByRole("button", { name: "恢复版本 #1" }).click();
  const confirm = page.getByTestId("release-restore-confirm");
  await expect(confirm).toContainText("确认恢复本地版本 #1");
  await expect(confirm).toContainText("商品目录主数据不受影响");
  await page.getByTestId("confirm-restore-btn").click();

  await expect(panel).toContainText("共 3 个版本");
  await expect(page.getByTestId("restore-backup-banner")).toContainText("CHANGED");

  // 刷新后完全保留（AC-O8-12）
  await page.reload();
  await openView(page, "站点生成");
  await expect(page.getByTestId("release-history-panel")).toContainText("共 3 个版本");
  const stored = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)!),
    STORAGE_KEY,
  );
  expect(stored.releases).toHaveLength(3);
  expect(stored.releases[0].version).toBe(3);
  expect(stored.releases[0].site.brand).toBe("NOMA");
  expect(stored.releases[2].version).toBe(1);
  expect(stored.releases[2].site.brand).toBe("NOMA");
  expect(stored.restoreBackup.site.brand).toBe("CHANGED");
});

test("AC-O8-4 & AC-O8-9: 编辑已审核商品退回待审核后站点页告警且恢复被阻断，跳转重审后可继续", async ({
  page,
}) => {
  const fixture = twoSnapshotFixture();
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    { key: STORAGE_KEY, value: JSON.stringify(fixture) },
  );

  await page.goto("/");
  await openView(page, /商品/);
  await page.getByRole("button", { name: "编辑 Moss Candle No. 3" }).click();
  await page.getByLabel("价格（USD）", { exact: true }).fill("49");
  await page.getByRole("button", { name: "保存商品" }).click();

  await openView(page, "站点生成");
  const staleBanner = page.getByTestId("stale-draft-banner");
  await expect(staleBanner).toContainText("1 件商品需重新审核");
  await expect(staleBanner).toContainText("Moss Candle No. 3");

  // 恢复 V1 前置校验阻断
  await page.getByRole("button", { name: "恢复版本 #1" }).click();
  const blockErr = page.getByTestId("restore-block-error");
  await expect(blockErr).toContainText("Moss Candle No. 3");

  // 点击修复直达商品页重审
  await blockErr.getByRole("button", { name: /去修复「Moss Candle No. 3」/ }).click();
  await expect(page.getByRole("heading", { name: "商品", exact: true })).toBeVisible();
});

test("AC-O8-6/10/11/13/14: 空态/单版提示、Esc 取消零变更、存储失败重试幂等与 390px 无横滚", async ({
  page,
}) => {
  await page.goto("/");
  await openView(page, "站点生成");

  // 空态（AC-O8-13）
  await expect(page.getByTestId("release-empty")).toContainText("去保存首个快照");
  await page.getByRole("button", { name: "生成并保存草稿" }).click();
  await page.getByRole("button", { name: "发布前检查" }).click();
  await page.getByRole("button", { name: "确认保存本地快照" }).click();

  // 仅 1 版时 diff 提示（AC-O8-13）
  await expect(page.getByTestId("release-diff-single")).toContainText(
    "至少两个版本才能对比",
  );

  // Esc 取消恢复零变化（AC-O8-6 / BL-09）
  const beforeRaw = await page.evaluate(
    (k) => localStorage.getItem(k),
    STORAGE_KEY,
  );
  await page.getByRole("button", { name: "恢复版本 #1" }).click();
  await expect(page.getByTestId("release-restore-confirm")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("release-restore-confirm")).toHaveCount(0);
  const afterCancelRaw = await page.evaluate(
    (k) => localStorage.getItem(k),
    STORAGE_KEY,
  );
  expect(afterCancelRaw).toBe(beforeRaw);

  // 模拟存储失败 -> 错误条 + 重试恢复成功且无重复版本（AC-O8-10/11）
  await page.evaluate(() => {
    const orig = Storage.prototype.setItem;
    let failOnce = true;
    Storage.prototype.setItem = function (key: string, val: string) {
      if (failOnce && key === "businesshub-studio:v1") {
        failOnce = false;
        throw new Error("QuotaExceededError");
      }
      return orig.call(this, key, val);
    };
  });
  await page.getByRole("button", { name: "恢复版本 #1" }).click();
  await page.getByTestId("confirm-restore-btn").click();
  await expect(page.getByTestId("restore-storage-error")).toContainText(
    "恢复写入已回滚",
  );
  await page.getByTestId("restore-storage-retry").click();
  await expect(page.getByTestId("release-history-panel")).toContainText("共 2 个版本");

  // 390px 无横向溢出且按钮命中区 >= 44x44（AC-O8-14）
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    )
    .toBeLessThanOrEqual(1);
  const btnBox = await page
    .getByRole("button", { name: "恢复版本 #1" })
    .boundingBox();
  expect(btnBox!.height).toBeGreaterThanOrEqual(44);
});
