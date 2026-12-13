import { test, expect, type Locator, type Page } from "@playwright/test";

// WS1 P0-1 check (3): form-control boundaries reach >= 3.0:1 (WCAG 1.4.11)
// against the control's own fill and the adjacent surface, at rest and on hover.
// Pure-JS WCAG 2.x ratio; no extra package.

const VALID_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

// Visible, user-operable fields the product form declares (by name attribute).
// The file input #product-image-input (.sr-only, clipped, borderless) is excluded.
const DECLARED_PRODUCT_FIELDS = [
  "name",
  "sku",
  "category",
  "price",
  "stock",
  "seoTitle",
  "description",
  "compareAtPrice",
  "externalUrl",
].sort();

type Rgba = { r: number; g: number; b: number; a: number };

function parseColor(value: string): Rgba {
  const m = value.match(/rgba?\(([^)]+)\)/);
  if (!m) throw new Error(`Unparsable colour: ${value}`);
  const [r, g, b, a = "1"] = m[1].split(/[ ,/]+/).filter(Boolean);
  return { r: Number(r), g: Number(g), b: Number(b), a: Number(a) };
}

function over(top: Rgba, bottom: Rgba): Rgba {
  const a = top.a;
  return {
    r: top.r * a + bottom.r * (1 - a),
    g: top.g * a + bottom.g * (1 - a),
    b: top.b * a + bottom.b * (1 - a),
    a: 1,
  };
}

function luminance({ r, g, b }: Rgba): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };

async function readColours(el: Locator) {
  return el.evaluate((node) => {
    const cs = getComputedStyle(node);
    let adjacent = "rgb(255, 255, 255)";
    for (let p = node.parentElement; p; p = p.parentElement) {
      const bg = getComputedStyle(p).backgroundColor;
      if (bg && bg !== "transparent" && !/rgba\(.*,\s*0\)$/.test(bg)) {
        adjacent = bg;
        break;
      }
    }
    return { border: cs.borderTopColor, fill: cs.backgroundColor, adjacent };
  });
}

async function assertBoundary(page: Page, el: Locator, label: string) {
  await expect(el).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.mouse.move(0, 0);
  await page.waitForTimeout(250);
  const rest = await readColours(el);
  await el.hover();
  await page.waitForTimeout(250);
  const hover = await readColours(el);

  for (const [state, c] of [
    ["rest", rest],
    ["hover", hover],
  ] as const) {
    const adjacent = over(parseColor(c.adjacent), WHITE);
    const fillRaw = parseColor(c.fill);
    const fill = fillRaw.a === 0 ? adjacent : over(fillRaw, adjacent);
    const border = over(parseColor(c.border), fill);
    const ownRatio = contrast(border, fill);
    const adjRatio = contrast(border, adjacent);
    console.log(
      `[ws1-contrast] ${label} ${state}: border ${c.border} | fill ${c.fill} -> ${ownRatio.toFixed(2)}:1 | adjacent ${c.adjacent} -> ${adjRatio.toFixed(2)}:1`,
    );
    expect(ownRatio, `${label} ${state} vs own fill`).toBeGreaterThanOrEqual(3);
    expect(adjRatio, `${label} ${state} vs adjacent surface`).toBeGreaterThanOrEqual(3);
  }
}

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

async function openView(page: Page, name: string | RegExp) {
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name })
    .click();
}

test.describe("WS1 P0-1 (3): control boundary contrast >= 3.0", () => {
  test("product form fields: measured set, then rest/hover ratios", async ({ page }) => {
    await resetIsolatedStorage(page);
    await openView(page, /商品/);
    await page.getByRole("button", { name: "新增商品", exact: true }).click();
    const modal = page
      .locator(".form-modal")
      .filter({ has: page.getByRole("heading", { name: "新增商品" }) });
    await expect(modal).toBeVisible();

    // The file input exists in the form but is not part of the measured set.
    await expect(modal.locator("#product-image-input")).toHaveCount(1);
    const measured = modal.locator(
      'input:not([type="file"]):not(.sr-only), select:not(.sr-only), textarea:not(.sr-only)',
    );
    // (a) 0 file inputs in the measured set
    await expect(measured.and(page.locator('[type="file"]'))).toHaveCount(0);
    await expect(measured.and(page.locator("#product-image-input"))).toHaveCount(0);
    // (b) every declared visible field present; empty set fails
    const keys = await measured.evaluateAll((els) =>
      els.map((e) => e.getAttribute("name") ?? e.getAttribute("aria-label") ?? e.id),
    );
    expect(keys.length).toBeGreaterThan(0);
    expect([...keys].sort()).toEqual(DECLARED_PRODUCT_FIELDS);
    // (c) each visible, then measure
    const count = await measured.count();
    for (let i = 0; i < count; i++) {
      await expect(measured.nth(i)).toBeVisible();
    }
    for (let i = 0; i < count; i++) {
      await assertBoundary(page, measured.nth(i), `product-form[name=${keys[i]}]`);
    }
  });

  test(".image-cell-alt in the edit flow of a product with an image", async ({ page }) => {
    await resetIsolatedStorage(page);
    await openView(page, /商品/);
    await page.getByRole("button", { name: "编辑" }).first().click();
    await page.locator("#product-image-input").setInputFiles([
      { name: "cover.png", mimeType: "image/png", buffer: VALID_PNG },
    ]);
    await page.getByLabel("第 1 张图片描述（alt）").fill("米色帆布托特包正面");
    await page.getByRole("button", { name: "保存商品" }).click();
    await expect(
      page.locator('table.product-table img[alt="米色帆布托特包正面"]'),
    ).toBeVisible();

    // Re-open the product that now already has an image.
    await page.getByRole("button", { name: "编辑" }).first().click();
    const alt = page.locator(".image-cell-alt").first();
    await expect(alt).toHaveValue("米色帆布托特包正面");
    await assertBoundary(page, alt, ".image-cell-alt");
  });

  test("Cloud Workbench .cloud-form-grid input and select", async ({ page }) => {
    await page.goto("/");
    await openView(page, "云端与 AI");
    await expect(page.getByTestId("server-health-badge")).toContainText("服务端已就绪");

    const input = page.locator(".cloud-form-grid input").first();
    await assertBoundary(page, input, ".cloud-form-grid input");

    await page.getByRole("tab", { name: "注册新商家租户" }).click();
    await page.getByLabel("邮箱账号").fill(`ws1-contrast-${Date.now()}@atelier.example`);
    await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
    await page.getByLabel("操作人姓名").fill("WS1 Contrast");
    await page.getByLabel("新商家租户名称").fill("WS1 Contrast Tenant");
    await page.getByRole("button", { name: "创建租户并登录" }).click();
    await expect(page.locator(".demo-banner")).toContainText("双轨云端模式");
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
    await page.getByRole("button", { name: "同步当前改动到服务端" }).click();
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r2");

    const select = page.locator(".cloud-form-grid select").first();
    await assertBoundary(page, select, ".cloud-form-grid select");
  });
});

type TextContrastSample = {
  text: string;
  selector: string;
  ratio: number;
  threshold: number;
  fg: string;
  bg: string;
};

async function measureSurfaceTextContrast(
  page: Page,
  testId: string,
): Promise<{ samples: TextContrastSample[]; minRatio: number }> {
  const container = page.getByTestId(testId);
  await expect(container).toBeVisible();

  const rawSamples = await container.evaluate((root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const out: Array<{
      text: string;
      selector: string;
      color: string;
      opacity: number;
      bgLayers: string[];
      fontSize: number;
      fontWeight: number;
    }> = [];

    const describeEl = (el: Element): string => {
      const tag = el.tagName.toLowerCase();
      const cls =
        typeof el.className === "string" && el.className.trim()
          ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}`
          : "";
      return `${tag}${cls}`;
    };

    let node: Node | null;
    while ((node = walker.nextNode()) && out.length < 40) {
      const text = node.nodeValue?.trim() ?? "";
      if (!text) continue;
      const el = node.parentElement;
      if (!el) continue;

      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) {
        continue;
      }
      if (
        el.closest('.sr-only, :disabled, [aria-disabled="true"], [inert], fieldset:disabled') ||
        (cs.position === "absolute" && cs.width === "1px" && cs.height === "1px")
      ) {
        continue;
      }

      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      const bgLayers: string[] = [];
      let effectiveOpacity = 1;
      for (let p: Element | null = el; p; p = p.parentElement) {
        const pcs = getComputedStyle(p);
        effectiveOpacity *= parseFloat(pcs.opacity || "1");
        const bg = pcs.backgroundColor;
        if (bg && bg !== "transparent" && !/rgba?\([^)]+,\s*0(?:\.0+)?\)$/.test(bg)) {
          bgLayers.unshift(bg);
        }
      }
      if (effectiveOpacity === 0) continue;

      const fontSize = parseFloat(cs.fontSize);
      const parsedWeight = parseInt(cs.fontWeight, 10);
      const fontWeight = Number.isNaN(parsedWeight)
        ? cs.fontWeight === "bold"
          ? 700
          : 400
        : parsedWeight;

      out.push({
        text: text.slice(0, 32),
        selector: describeEl(el),
        color: cs.color,
        opacity: effectiveOpacity,
        bgLayers,
        fontSize,
        fontWeight,
      });
    }
    return out;
  });

  const samples: TextContrastSample[] = rawSamples.map((item) => {
    let bg = WHITE;
    for (const layer of item.bgLayers) {
      bg = over(parseColor(layer), bg);
    }
    const fgRaw = parseColor(item.color);
    const fg = over({ ...fgRaw, a: fgRaw.a * item.opacity }, bg);
    const ratio = contrast(fg, bg);
    const isLarge = item.fontSize >= 24 || (item.fontSize >= 18.66 && item.fontWeight >= 700);
    const threshold = isLarge ? 3.0 : 4.5;
    return {
      text: item.text,
      selector: item.selector,
      ratio,
      threshold,
      fg: item.color,
      bg: item.bgLayers[item.bgLayers.length - 1] ?? "rgb(255, 255, 255)",
    };
  });

  const minRatio = samples.reduce((min, s) => Math.min(min, s.ratio), Infinity);
  return { samples, minRatio };
}

test.describe("M2-S9 site surfaces: AA contrast + keyboard", () => {
  test("AA text contrast: site-overview", async ({ page }) => {
    await resetIsolatedStorage(page);
    const { samples, minRatio } = await measureSurfaceTextContrast(page, "site-overview");
    expect(samples.length).toBeGreaterThan(0);
    test.info().annotations.push({
      type: "min-contrast",
      description: `site-overview: ${minRatio.toFixed(2)}:1 (n=${samples.length})`,
    });
    for (const s of samples) {
      expect(
        s.ratio,
        `site-overview ${s.selector} ("${s.text}") fg=${s.fg} bg=${s.bg}`,
      ).toBeGreaterThanOrEqual(s.threshold);
    }
  });

  for (const surfaceId of ["site-workspace", "site-directory", "site-assortment"] as const) {
    test(`AA text contrast: ${surfaceId}`, async ({ page }) => {
      await resetIsolatedStorage(page);
      await openView(page, "站点生成");
      await expect(page.getByTestId("site-workspace")).toBeVisible();
      await page.getByRole("button", { name: "新建站点" }).click();
      const formDialog = page.getByTestId("site-form-dialog");
      await formDialog.getByLabel("站点名称").fill("第二测试站点");
      await formDialog.getByLabel("站点标识（slug）").fill("second-site");
      await formDialog.getByRole("button", { name: "保存", exact: true }).click();
      await expect(page.locator(".site-row", { hasText: "second-site" })).toBeVisible();

      const { samples, minRatio } = await measureSurfaceTextContrast(page, surfaceId);
      expect(samples.length, `${surfaceId} visible text nodes`).toBeGreaterThan(0);
      test.info().annotations.push({
        type: "min-contrast",
        description: `${surfaceId}: ${minRatio.toFixed(2)}:1 (n=${samples.length})`,
      });
      for (const s of samples) {
        expect(
          s.ratio,
          `${surfaceId} ${s.selector} ("${s.text}") fg=${s.fg} bg=${s.bg}`,
        ).toBeGreaterThanOrEqual(s.threshold);
      }
    });
  }

  test("keyboard navigation into site-directory, focus indicator, and site switch via Enter", async ({
    page,
  }) => {
    await resetIsolatedStorage(page);
    await openView(page, "站点生成");
    await expect(page.getByTestId("site-workspace")).toBeVisible();

    // Create a second site so there is a non-active row with a switch button
    await page.getByRole("button", { name: "新建站点" }).click();
    const formDialog = page.getByTestId("site-form-dialog");
    await formDialog.getByLabel("站点名称").fill("键盘测试站点");
    await formDialog.getByLabel("站点标识（slug）").fill("kbd-site");
    await formDialog.getByRole("button", { name: "保存", exact: true }).click();
    await expect(page.locator(".site-row", { hasText: "kbd-site" })).toBeVisible();

    const initialActiveId = await page
      .locator('.site-row[aria-current="true"]')
      .getAttribute("data-site-id");
    expect(initialActiveId).toBeTruthy();

    // Start from the workspace toolbar so Tab moves sequentially into site-directory
    await page.getByTestId("site-manifest-export").focus();

    let enteredDirectory = false;
    let reachedSwitchButton = false;

    for (let step = 0; step < 50; step++) {
      await page.keyboard.press("Tab");
      const focusInfo = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el) return null;
        const cs = getComputedStyle(el);
        const inDirectory = Boolean(el.closest('[data-testid="site-directory"]'));
        const inRow = Boolean(el.closest(".site-row"));
        return {
          inDirectory,
          inRow,
          tag: el.tagName.toLowerCase(),
          text: el.textContent?.trim() ?? "",
          outlineWidth: parseFloat(cs.outlineWidth || "0"),
          boxShadow: cs.boxShadow,
        };
      });
      expect(focusInfo).not.toBeNull();
      if (!focusInfo) break;

      if (focusInfo.inDirectory) {
        enteredDirectory = true;
        const hasFocusIndicator =
          focusInfo.outlineWidth > 0 ||
          (focusInfo.boxShadow !== "none" && focusInfo.boxShadow !== "");
        expect(
          hasFocusIndicator,
          `Focused control ${focusInfo.tag} ("${focusInfo.text}") inside site-directory must have visible focus indicator`,
        ).toBe(true);

        if (focusInfo.inRow && focusInfo.tag === "button" && focusInfo.text === "切换站点") {
          reachedSwitchButton = true;
          break;
        }
      }
    }

    expect(enteredDirectory, "Tab should move focus into site-directory").toBe(true);
    expect(reachedSwitchButton, "Tab should reach a site row 切换站点 button").toBe(true);

    await page.keyboard.press("Enter");
    await expect(page.locator('.site-row[aria-current="true"]')).not.toHaveAttribute(
      "data-site-id",
      initialActiveId!,
    );
  });
});
