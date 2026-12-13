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

// Opens a view at 390x844 from the first render, through the mobile menu. A
// desktop render followed by a resize to mobile raced Chromium re-applying the
// viewport media rules: right after matchMedia() flipped, already-styled
// buttons could still report the desktop `min-height: 36px`.
async function openViewAtMobile(page: Page, nav: string | RegExp) {
  await page.setViewportSize(MOBILE);
  await page.goto("/");
  await expect
    .poll(() => page.evaluate((q) => matchMedia(q).matches, TOUCH_FLOOR))
    .toBe(true);
  await page.getByRole("button", { name: "打开菜单" }).click();
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: nav })
    .click();
  // Choosing a view closes the menu (App.tsx setMobileNav(false)).
  await expect(page.locator(".sidebar")).not.toHaveClass(/sidebar-open/);
  await page.waitForLoadState("networkidle");
}

test.describe("WS1 S12 touch targets (S1-D7, S1-D5)", () => {
  test("S1-D7: .template-card keeps min-width 178px at 390x844", async ({
    page,
  }) => {
    await openViewAtMobile(page, "站点生成");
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
    await openViewAtMobile(page, /商品/);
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

// S12 follow-up: the generic button height floor. Every visible button keeps a
// computed min-height >= 44px, and the floor no longer lowers button components
// whose own min-height is taller (.metric-card, .activity-row, .task-mini,
// .template-card).
async function visibleButtonMinHeights(page: Page) {
  return page.locator("button:visible").evaluateAll((els) =>
    els.map((el) => ({
      label:
        el.getAttribute("aria-label") ||
        el.className ||
        (el.textContent ?? "").trim().slice(0, 24),
      minHeight: parseFloat(getComputedStyle(el).minHeight),
    })),
  );
}

async function expectGenericButtonFloor(page: Page) {
  const buttons = await visibleButtonMinHeights(page);
  expect(buttons.length, "visible buttons found").toBeGreaterThan(5);
  for (const b of buttons) {
    expect(b.minHeight, `button "${b.label}" min-height`).toBeGreaterThanOrEqual(
      44,
    );
  }
}

// The component's own min-height (always > 44px) must win; before the fix the
// !important floor clamped it to exactly 44px.
async function expectOwnTallerMinHeight(page: Page, selector: string) {
  const values = await page
    .locator(selector)
    .evaluateAll((els) =>
      els.map((el) => parseFloat(getComputedStyle(el).minHeight)),
    );
  expect(values.length, `${selector} found`).toBeGreaterThan(0);
  for (const v of values) {
    expect(v, `${selector} keeps its own min-height`).toBeGreaterThan(44);
  }
}

test.describe("WS1 S12 button min-height floor (coarse pointer)", () => {
  test.describe("coarse pointer at desktop width", () => {
    test.use({ viewport: DESKTOP, hasTouch: true });

    test("generic buttons keep min-height >= 44px", async ({ page }) => {
      await page.goto("/");
      expect(
        await page.evaluate(() => [
          matchMedia("(pointer: coarse)").matches,
          matchMedia("(max-width: 800px)").matches,
        ]),
        "coarse pointer on, narrow-width query off",
      ).toEqual([true, false]);
      await expect(page.locator(".metric-card").first()).toBeVisible();
      await expectGenericButtonFloor(page);
      await expect(page.locator("button.workspace-switcher")).toBeVisible();
      for (const sel of [
        ".workspace-switcher",
        ".metric-card",
        ".activity-row",
        ".task-mini",
      ]) {
        await expectOwnTallerMinHeight(page, `button${sel}`);
      }
    });
  });

  test("taller button components keep their own min-height at 390x844", async ({
    page,
  }) => {
    // Size the viewport before the first render, so no desktop styles are
    // ever applied to the Overview buttons measured below.
    await page.setViewportSize(MOBILE);
    await page.goto("/");
    await expect
      .poll(() => page.evaluate((q) => matchMedia(q).matches, TOUCH_FLOOR))
      .toBe(true);
    await expect(page.locator(".metric-card").first()).toBeVisible();
    await expectGenericButtonFloor(page);
    for (const sel of [".metric-card", ".activity-row", ".task-mini"]) {
      await expectOwnTallerMinHeight(page, `button${sel}`);
    }

    await page.getByRole("button", { name: "打开菜单" }).click();
    await expect(page.locator("button.workspace-switcher")).toBeVisible();
    await expectOwnTallerMinHeight(page, "button.workspace-switcher");

    await openViewAtMobile(page, "站点生成");
    await expect(page.locator(".template-card").first()).toBeVisible();
    await expectOwnTallerMinHeight(page, "button.template-card");
    await expectGenericButtonFloor(page);
  });
});
