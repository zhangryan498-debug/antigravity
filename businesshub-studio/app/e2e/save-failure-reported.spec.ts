import { test, expect, type Page } from "@playwright/test";
import { createSeed } from "../src/domain/seed";
import { createRelease } from "../src/domain/store";
import type { Product, StudioState } from "../src/domain/model";

const KEY = "businesshub-studio:v1";

function readyState(): StudioState {
  const seed = createSeed();
  const products: Product[] = seed.products.map((p) => ({
    ...p,
    status: "ready",
    description: p.description || `${p.name} 的描述。`,
    seoTitle: p.seoTitle || p.name,
  }));
  return {
    ...seed,
    products,
    site: {
      ...seed.site,
      generated: true,
      productIds: products.map((p) => p.id),
    },
    releases: [],
  };
}

/** Make every later write of the studio key throw a quota error. */
async function breakStudioWrites(page: Page) {
  await page.evaluate((key) => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k === key)
        throw new DOMException("simulated quota", "QuotaExceededError");
      return orig.call(this, k, v);
    };
  }, KEY);
}

async function openBuilder(page: Page, state: StudioState) {
  await page.addInitScript(
    ([key, value]) => {
      if (!sessionStorage.getItem("u11-seeded")) {
        localStorage.setItem(key, value);
        sessionStorage.setItem("u11-seeded", "1");
      }
    },
    [KEY, JSON.stringify(state)] as const,
  );
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: "站点生成" })
    .click();
  await expect(page.getByTestId("export-static-site")).toBeVisible();
}

test.describe("U-11 local save failure is reported, never shown as success", () => {
  test("save-then-export: failed save shows the error and does not open export", async ({
    page,
  }) => {
    await openBuilder(page, readyState());
    const before = await page.evaluate((k) => localStorage.getItem(k), KEY);
    let downloads = 0;
    page.on("download", () => downloads++);

    await page.getByLabel("主标题", { exact: true }).fill("Unsaved headline");
    await page.getByTestId("export-static-site").click();
    await expect(page.getByTestId("export-unsaved-prompt")).toBeVisible();

    await breakStudioWrites(page);
    await page.getByTestId("export-unsaved-save").click();

    // wait until the app reacted either way, then require: no export, error shown
    await expect(
      page
        .getByTestId("export-unsaved-error")
        .or(page.getByTestId("export-confirm")),
    ).toBeVisible();
    await expect(page.getByTestId("export-confirm")).toHaveCount(0);
    await expect(page.locator(".toast")).not.toContainText("站点草稿已生成");
    await expect(page.getByTestId("export-unsaved-error")).toContainText(
      "保存失败",
    );
    expect(downloads).toBe(0);
    // nothing was written
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(
      before,
    );
  });

  test("plain save: failed save shows an error toast, not the success toast", async ({
    page,
  }) => {
    await openBuilder(page, readyState());
    await page.getByLabel("主标题", { exact: true }).fill("Another headline");
    await breakStudioWrites(page);
    await page.getByRole("button", { name: "生成并保存草稿" }).click();

    const toast = page.locator(".toast");
    await expect(toast).toContainText("保存失败");
    await expect(toast).not.toContainText("站点草稿已生成");
    await expect(toast).toHaveAttribute("role", "alert");
  });

  test("export again after a failed save: the unsaved prompt reappears", async ({
    page,
  }) => {
    await openBuilder(page, readyState());
    const before = await page.evaluate((k) => localStorage.getItem(k), KEY);

    await page.getByLabel("主标题", { exact: true }).fill("Unsaved headline");
    await page.getByTestId("export-static-site").click();
    await breakStudioWrites(page);
    await page.getByTestId("export-unsaved-save").click();
    await expect(page.getByTestId("export-unsaved-error")).toBeVisible();
    await page.getByTestId("export-unsaved-cancel").click();
    await expect(page.getByTestId("export-unsaved-prompt")).toHaveCount(0);

    // The failed save must not have marked the draft as saved.
    await page.getByTestId("export-static-site").click();
    await expect(page.getByTestId("export-unsaved-prompt")).toBeVisible();
    await expect(page.getByTestId("export-confirm")).toHaveCount(0);
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(
      before,
    );
  });

  test("restore again after a failed save: the unsaved prompt reappears", async ({
    page,
  }) => {
    await openBuilder(page, createRelease(readyState()));
    const before = await page.evaluate((k) => localStorage.getItem(k), KEY);
    const restore = page.getByRole("button", { name: "恢复版本 #1" });

    await page.getByLabel("主标题", { exact: true }).fill("Unsaved headline");
    await breakStudioWrites(page);
    await restore.click();
    await expect(page.getByTestId("restore-unsaved-modal")).toBeVisible();
    await page.getByRole("button", { name: "保存草稿并继续" }).click();
    await expect(page.locator(".toast")).toContainText("保存失败");
    await expect(page.getByTestId("release-restore-confirm")).toHaveCount(0);

    await restore.click();
    await expect(page.getByTestId("restore-unsaved-modal")).toBeVisible();
    await expect(page.getByTestId("release-restore-confirm")).toHaveCount(0);
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(
      before,
    );
  });
});
