import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

// WS1 VS-GOV-02: the six console views at 1440x900 and 390x844 (12 PNGs).
// Output goes to WS1_SCREENS_DIR (an absolute path outside the committed tree).
// Without it the spec is skipped, so ordinary runs write nothing.
const OUT = process.env.WS1_SCREENS_DIR;

const VIEWS: { slug: string; nav: string | RegExp }[] = [
  { slug: "overview", nav: "总览" },
  { slug: "products", nav: /商品/ },
  { slug: "builder", nav: "站点生成" },
  { slug: "automations", nav: /运营自动化/ },
  { slug: "tasks", nav: /任务/ },
  { slug: "cloud", nav: "云端与 AI" },
];

const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
}

test.describe("WS1 VS-GOV-02 six-view screenshots", () => {
  test.skip(!OUT, "WS1_SCREENS_DIR not set");

  test("six console views at 1440x900 and 390x844", async ({ page }) => {
    mkdirSync(OUT!, { recursive: true });
    await page.setViewportSize(DESKTOP);
    await page.goto("/");
    await settle(page);

    for (const [i, view] of VIEWS.entries()) {
      const n = String(i + 1).padStart(2, "0");
      await page.setViewportSize(DESKTOP);
      const nav = page
        .getByRole("navigation", { name: "主导航" })
        .getByRole("button", { name: view.nav });
      await expect(nav).toBeVisible();
      await nav.click();
      await settle(page);
      await page.screenshot({
        path: join(OUT!, `${n}-${view.slug}-1440x900.png`),
        fullPage: true,
      });

      await page.setViewportSize(MOBILE);
      await settle(page);
      await page.screenshot({
        path: join(OUT!, `${n}-${view.slug}-390x844.png`),
        fullPage: true,
      });
    }
  });
});
