import { expect, test, type Page } from "@playwright/test";

// WS1 S12 slice 1 (sweep #6 S1-D7, S1-D5) at 390x844, where the WS1 P1-9
// touch-floor block `@media (max-width: 800px), (pointer: coarse)` applies.
// - S1-D7: the generic button touch floor no longer overrides component
//   widths: every .template-card keeps its 178px min-width.
// - S1-D5: each row checkbox sits in a .row-select-wrap hit area >= 44x44,
//   the visible checkbox keeps its own size (<= 20x20), and a tap on the
//   wrapper's edge (outside the checkbox) toggles it.
// Zero new visible text and zero new accessible names.

const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };
const TOUCH_FLOOR = "(max-width: 800px), (pointer: coarse)";

async function openViewThenMobile(page: Page, nav: string | RegExp) {
  await page.goto("/");
  await page.setViewportSize(DESKTOP);
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: nav })
    .click();
  await page.waitForLoadState("networkidle");
  await page.setViewportSize(MOBILE);
  await expect
    .poll(() => page.evaluate((q) => matchMedia(q).matches, TOUCH_FLOOR))
    .toBe(true);
}

test.describe("WS1 S12 touch targets (S1-D7, S1-D5)", () => {
  test("S1-D7: .template-card keeps min-width 178px at 390x844", async ({
    page,
  }) => {
    await openViewThenMobile(page, "站点生成");
    const cards = page.locator(".template-card");
    await expect(cards.first()).toBeVisible();
    const metrics = await cards.evaluateAll((els) =>
      els.map((el) => ({
        tag: el.tagName,
        minWidth: getComputedStyle(el).minWidth,
        width: el.getBoundingClientRect().width,
      })),
    );
    expect(metrics.length, "template cards found").toBeGreaterThan(0);
    for (const m of metrics) {
      expect(m.minWidth, `${m.tag}.template-card min-width`).toBe("178px");
      expect(m.width, `${m.tag}.template-card width`).toBeGreaterThanOrEqual(
        178,
      );
    }
  });

  test("S1-D5: row checkbox hit area >= 44x44, checkbox keeps its size", async ({
    page,
  }) => {
    await openViewThenMobile(page, /商品/);
    const wraps = page.locator(".product-table .row-select-wrap");
    await expect(wraps.first()).toBeVisible();
    const rows = await wraps.evaluateAll((els) =>
      els.map((el) => {
        const hit = el.getBoundingClientRect();
        const box = el
          .querySelector("input.row-select")
          ?.getBoundingClientRect();
        return {
          tag: el.tagName,
          hitW: hit.width,
          hitH: hit.height,
          boxW: box?.width ?? 999,
          boxH: box?.height ?? 999,
        };
      }),
    );
    expect(rows.length, "header + product row wrappers").toBeGreaterThan(1);
    for (const r of rows) {
      expect(r.tag).toBe("LABEL");
      expect(r.hitW, "hit area width").toBeGreaterThanOrEqual(44);
      expect(r.hitH, "hit area height").toBeGreaterThanOrEqual(44);
      expect(r.boxW, "checkbox width").toBeLessThanOrEqual(20);
      expect(r.boxH, "checkbox height").toBeLessThanOrEqual(20);
    }

    const firstRow = page
      .locator(".product-table tbody .row-select-wrap")
      .first();
    const checkbox = firstRow.locator("input.row-select");
    await expect(checkbox).not.toBeChecked();
    await firstRow.click({ position: { x: 2, y: 2 } });
    await expect(checkbox).toBeChecked();
  });
});
