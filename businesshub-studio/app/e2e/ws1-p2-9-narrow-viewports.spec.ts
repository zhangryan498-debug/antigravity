import { expect, test, type Page } from "@playwright/test";

// WS1 Slice 20 P2-9 (VS-SPACE-04): at 360px and 390px there is no page-level
// horizontal scroll across the six Console views (plus the live Site Builder
// PDP state) and open modals. Wide data (.product-table) and the preview
// canvas (.site-canvas) scroll only inside .table-wrap / .site-canvas-wrap;
// action bars, filters and chips stay inside the viewport and wrap.
// Each measurement is logged as `P2-9 <tag>: <json>` for the receipt.

const WIDTHS = [360, 390] as const;
const DESKTOP = { width: 1440, height: 900 };
const PDP_PRODUCT = "Aster Daily Tote";
const LONG_TOKEN = "SKU-" + "MOSSCANDLE".repeat(16);
const LONG_URL =
  "https://example.invalid/" + "very-long-unbroken-path-segment".repeat(5);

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

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() =>
    Promise.all(
      document.getAnimations().map((a) => a.finished.catch(() => undefined)),
    ),
  );
  await page.waitForTimeout(100);
}

// Navigate at desktop width (sidebar visible), then narrow the viewport.
async function openView(page: Page, nav: string | RegExp, width: number) {
  await page.setViewportSize(DESKTOP);
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: nav })
    .click();
  await page.setViewportSize({ width, height: 844 });
  await settle(page);
}

// Navigate at the narrow width through the mobile menu.
async function openViewNarrow(page: Page, nav: string | RegExp) {
  await page.getByRole("button", { name: "打开菜单" }).click();
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: nav })
    .click();
  await settle(page);
}

async function fresh(page: Page) {
  await page.setViewportSize(DESKTOP);
  await page.reload();
  await settle(page);
}

type Overflow = { scrollWidth: number; innerWidth: number; offenders: string[] };

// Page-level overflow plus the outermost elements that stick out past the
// viewport without being clipped by a scroll/clip container.
async function pageOverflow(page: Page): Promise<Overflow> {
  return page.evaluate(() => {
    const iw = window.innerWidth;
    const clipped = (el: Element) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox !== "visible" && p.getBoundingClientRect().right <= iw + 0.5)
          return true;
      }
      return false;
    };
    const offenders = [...document.body.querySelectorAll<HTMLElement>("*")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.right > iw + 0.5 && !clipped(el);
      })
      .filter((el) => {
        const parent = el.parentElement;
        if (!parent) return true;
        return parent.getBoundingClientRect().right <= iw + 0.5 || clipped(parent);
      })
      .slice(0, 8)
      .map((el) => {
        const cls = String(el.className || "").trim().split(/\s+/)[0];
        return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""}@${Math.round(el.getBoundingClientRect().right)}`;
      });
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: iw,
      offenders,
    };
  });
}

async function expectNoPageOverflow(page: Page, tag: string) {
  const o = await pageOverflow(page);
  console.log(`P2-9 ${tag}: ${JSON.stringify(o)}`);
  expect(o.scrollWidth, `${tag}: ${o.offenders.join(", ")}`).toBeLessThanOrEqual(
    o.innerWidth,
  );
}

const BARS = [
  ".toolbar-actions",
  ".product-toolbar",
  ".selection-bar",
  ".catalog-bulk-bar",
  ".board-filter-banner",
  ".builder-toolbar",
  ".builder-footer",
  ".quick-head-actions",
  ".row-actions",
  ".automation-row",
  ".automation-row-btns",
  ".automation-config-inline",
  ".cloud-workbench .card-heading",
];

// Action bars, filters and chips: visible controls outside scroll containers
// are fully inside the viewport; visible flex-row bars wrap and can shrink.
async function expectReachableBars(page: Page, tag: string) {
  const r = await page.evaluate((bars) => {
    const iw = window.innerWidth;
    const inScroller = (el: Element) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox === "auto" || ox === "scroll") return true;
      }
      return false;
    };
    const sel =
      'button, [class*="chip"], [class*="badge"], [class*="pill"], select, input:not([type="hidden"])';
    const outside = [...document.querySelectorAll<HTMLElement>(sel)]
      .filter((el) => {
        const b = el.getBoundingClientRect();
        if (b.width === 0 || b.height === 0) return false;
        if (el.closest('[aria-hidden="true"], [hidden], .sr-only')) return false;
        if (getComputedStyle(el).visibility === "hidden") return false;
        if (inScroller(el)) return false;
        // Closed off-canvas drawer: an ancestor sits wholly left of the viewport.
        for (let p = el.parentElement; p; p = p.parentElement)
          if (p.getBoundingClientRect().right <= 0) return false;
        return b.left < -0.5 || b.right > iw + 0.5;
      })
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]}`);
    const seen: { sel: string; wrap: string; minWidth: string; dir: string }[] = [];
    for (const s of bars)
      for (const el of document.querySelectorAll<HTMLElement>(s)) {
        if (el.getBoundingClientRect().width === 0) continue;
        const cs = getComputedStyle(el);
        if (!cs.display.includes("flex")) continue;
        seen.push({ sel: s, wrap: cs.flexWrap, minWidth: cs.minWidth, dir: cs.flexDirection });
      }
    const nowrap = seen
      .filter((b) => b.dir.startsWith("row") && b.wrap !== "wrap")
      .map((b) => b.sel);
    const autoMin = seen.filter((b) => b.minWidth !== "0px").map((b) => b.sel);
    return { outside, nowrap, autoMin, seen };
  }, BARS);
  console.log(`P2-9 ${tag} bars: ${JSON.stringify(r)}`);
  expect(r.outside, `${tag}: controls outside the viewport`).toEqual([]);
  expect(r.nowrap, `${tag}: flex bars without wrap`).toEqual([]);
  expect(r.autoMin, `${tag}: flex bars without min-width: 0`).toEqual([]);
}

async function pngBuffer(page: Page, w: number, h: number) {
  const b64 = await page.evaluate(
    ([cw, ch]) => {
      const c = document.createElement("canvas");
      c.width = cw;
      c.height = ch;
      const g = c.getContext("2d")!;
      g.fillStyle = "#8a9a83";
      g.fillRect(0, 0, cw, ch);
      return c.toDataURL("image/png").split(",")[1];
    },
    [w, h] as const,
  );
  return Buffer.from(b64, "base64");
}

const WIDE_ALT = "宽幅帆布包正面";

// Real saved-data path (as e2e/product-images.spec.ts): edit the first
// approved product (Aster Daily Tote), upload a 240x120 PNG with alt, save
// (moves it to 待审核), then 审核通过 puts it back on the storefront with its
// IndexedDB blob: image.
async function saveWideImageAndApprove(page: Page) {
  await page.setViewportSize(DESKTOP);
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /商品/ })
    .click();
  await settle(page);
  await page.getByRole("button", { name: "编辑" }).first().click();
  await page.locator("#product-image-input").setInputFiles([
    { name: "wide.png", mimeType: "image/png", buffer: await pngBuffer(page, 240, 120) },
  ]);
  await page.getByLabel("第 1 张图片描述（alt）").fill(WIDE_ALT);
  await page.getByRole("button", { name: "保存商品" }).click();
  await expect(page.locator(`table.product-table img[alt="${WIDE_ALT}"]`)).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "审核通过" }).first().click();
  await settle(page);
}

async function expectBlobPdpImg(page: Page, tag: string) {
  const img = page.locator(".site-pdp-main-img").first();
  await expect(img).toBeVisible();
  await img.evaluate((el) => (el as HTMLImageElement).decode().catch(() => undefined));
  const info = await img.evaluate((el) => {
    const i = el as HTMLImageElement;
    return {
      imgSrcBlob: i.src.startsWith("blob:"),
      alt: i.alt,
      natural: `${i.naturalWidth}x${i.naturalHeight}`,
    };
  });
  console.log(`P2-9 ${tag}: ${JSON.stringify(info)}`);
  expect(info.imgSrcBlob).toBe(true);
  expect(info.natural).toBe("240x120");
}

async function expectSquareMedia(page: Page, selector: string, tag: string) {
  const m = await page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { w: r.width, h: r.height, aspect: cs.aspectRatio, fit: cs.objectFit };
  });
  console.log(`P2-9 ${tag}: ${JSON.stringify(m)}`);
  expect(Math.abs(m.w - m.h)).toBeLessThanOrEqual(1);
  expect(m.aspect).toBe("1 / 1");
  if (selector.includes("main-img")) expect(m.fit).toBe("cover");
}

async function expectCanvasScrollsInWrap(page: Page, scope: string, tag: string) {
  const c = await page.locator(`${scope} .site-canvas-wrap`).first().evaluate((el) => {
    el.scrollLeft = 120;
    return { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, scrollLeft: el.scrollLeft };
  });
  console.log(`P2-9 ${tag}: ${JSON.stringify(c)}`);
  expect(c.scrollWidth).toBeGreaterThan(c.clientWidth);
  expect(c.scrollLeft).toBeGreaterThan(0);
}

test.describe("WS1 P2-9 narrow viewports (VS-SPACE-04)", () => {
  test.beforeEach(async ({ page }) => {
    await resetIsolatedStorage(page);
  });

  for (const width of WIDTHS) {
    test(`six Console views + live Site Builder PDP (placeholder) at ${width}px`, async ({ page }) => {
      const views: { slug: string; nav: string | RegExp }[] = [
        { slug: "overview", nav: "总览" },
        { slug: "products", nav: /商品/ },
        { slug: "builder", nav: "站点生成" },
        { slug: "automations", nav: /运营自动化/ },
        { slug: "tasks", nav: /任务/ },
        { slug: "cloud", nav: "云端与 AI" },
      ];
      for (const view of views) {
        await openView(page, view.nav, width);
        await expectNoPageOverflow(page, `${width} view:${view.slug}`);
        await expectReachableBars(page, `${width} view:${view.slug}`);
      }

      await openView(page, "站点生成", width);
      await page
        .getByTestId("interactive-storefront-canvas")
        .getByRole("button", { name: /查看商品详情：/ })
        .first()
        .click();
      await expect(page.getByTestId("storefront-pdp-view")).toBeVisible();
      await settle(page);
      await expectNoPageOverflow(page, `${width} view:builder-pdp-placeholder`);
      await expectReachableBars(page, `${width} view:builder-pdp-placeholder`);
      await expectSquareMedia(page, ".site-pdp-placeholder", `${width} pdp-placeholder`);
      await expectCanvasScrollsInWrap(page, "body", `${width} canvas-wrap-scroll`);
      await expectNoPageOverflow(page, `${width} view:builder-pdp-scrolled`);
    });

    test(`PDP with a 240x120 image: desktop PDP resized to ${width}px (P2-8 path)`, async ({ page }) => {
      await saveWideImageAndApprove(page);
      await page
        .getByRole("navigation", { name: "主导航" })
        .getByRole("button", { name: "站点生成" })
        .click();
      await settle(page);
      await page.getByRole("button", { name: `查看商品详情：${PDP_PRODUCT}` }).click();
      await expectBlobPdpImg(page, `${width} resize pdp-img-desktop`);
      await page.setViewportSize({ width, height: 844 });
      await settle(page);
      await expectNoPageOverflow(page, `${width} resize:builder-pdp-wide-img`);
      await expectBlobPdpImg(page, `${width} resize pdp-img`);
      await expectSquareMedia(page, ".site-pdp-main-img", `${width} resize pdp-wide-img`);
      await expectCanvasScrollsInWrap(page, "body", `${width} resize canvas-wrap-scroll`);
    });

    test(`PDP with a 240x120 image loaded directly at ${width}px`, async ({ page }) => {
      await saveWideImageAndApprove(page);
      await page.setViewportSize({ width, height: 844 });
      await page.reload();
      await openViewNarrow(page, "站点生成");
      await expectNoPageOverflow(page, `${width} direct:builder`);
      await page.getByRole("button", { name: `查看商品详情：${PDP_PRODUCT}` }).click();
      await settle(page);
      await expectBlobPdpImg(page, `${width} direct pdp-img`);
      await expectNoPageOverflow(page, `${width} direct:builder-pdp-wide-img`);
      await expectSquareMedia(page, ".site-pdp-main-img", `${width} direct pdp-wide-img`);
    });

    test(`PDP content with long unbroken tokens stays inside the grid at ${width}px`, async ({ page }) => {
      await openView(page, "站点生成", width);
      await page.getByRole("button", { name: `查看商品详情：${PDP_PRODUCT}` }).click();
      await expect(page.getByTestId("storefront-pdp-view")).toBeVisible();
      // Layout probe (the only DOM text probe left): put a long SKU-like token
      // and a long URL into the rendered PDP kicker, title and description.
      await page.evaluate(
        ([token, url]) => {
          const desc = document.querySelector(".site-pdp-desc");
          const title = document.querySelector(".site-pdp-title");
          if (desc) desc.textContent = `${token} ${url}`;
          if (title) title.textContent = token;
          const kicker = document.querySelector(".site-pdp-info .hero-kicker");
          if (!kicker) throw new Error("no PDP kicker");
          kicker.textContent = `${token} / ${token}`;
        },
        [LONG_TOKEN, LONG_URL] as const,
      );
      await settle(page);
      const g = await page.locator(".site-pdp-grid").first().evaluate((grid) => {
        const gr = grid.getBoundingClientRect();
        const kids = [...grid.children].map((k) => {
          const r = k.getBoundingClientRect();
          return { cls: String(k.className).split(" ")[0], right: r.right, width: r.width };
        });
        return {
          gridRight: gr.right,
          gridWidth: gr.width,
          scrollWidth: grid.scrollWidth,
          clientWidth: grid.clientWidth,
          kids,
        };
      });
      console.log(`P2-9 ${width} pdp-long-token: ${JSON.stringify(g)}`);
      expect(g.scrollWidth).toBeLessThanOrEqual(g.clientWidth + 1);
      for (const k of g.kids) expect(k.right, k.cls).toBeLessThanOrEqual(g.gridRight + 1);
      await expectNoPageOverflow(page, `${width} view:builder-pdp-long-token`);
    });

    test(`product table scrolls inside .table-wrap at ${width}px`, async ({ page }) => {
      await openView(page, /商品/, width);
      const wrap = await page.locator(".table-wrap").first().evaluate((el) => {
        el.scrollLeft = 160;
        return {
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          scrollLeft: el.scrollLeft,
          hasTable: !!el.querySelector(".product-table"),
        };
      });
      console.log(`P2-9 ${width} table-wrap-scroll: ${JSON.stringify(wrap)}`);
      expect(wrap.hasTable).toBe(true);
      expect(wrap.scrollWidth).toBeGreaterThan(wrap.clientWidth);
      expect(wrap.scrollLeft).toBeGreaterThan(0);
      await expectNoPageOverflow(page, `${width} view:products-scrolled`);
    });

    test(`open modals at ${width}px`, async ({ page }) => {
      const png = await pngBuffer(page, 1, 1);

      // 1. Global search (shell modal).
      await openView(page, "总览", width);
      await page.getByRole("button", { name: "打开全局搜索（Cmd/Ctrl+K）" }).click();
      await expect(page.getByTestId("global-search-modal")).toBeVisible();
      await settle(page);
      await expectNoPageOverflow(page, `${width} modal:global-search`);

      // 2-3. Product editor, empty and with two uploads.
      await fresh(page);
      await openView(page, /商品/, width);
      await page.getByRole("button", { name: "编辑" }).first().click();
      const editor = page.getByRole("dialog", { name: "商品编辑" });
      await expect(editor).toBeVisible();
      await settle(page);
      await expectNoPageOverflow(page, `${width} modal:product-editor`);
      await page.locator("#product-image-input").setInputFiles([
        { name: "m1.png", mimeType: "image/png", buffer: png },
        { name: "m2.png", mimeType: "image/png", buffer: png },
      ]);
      await expect(editor.locator(".image-cell")).toHaveCount(2);
      await settle(page);
      await expectNoPageOverflow(page, `${width} modal:product-editor-upload`);

      // 4. Bulk delete confirmation.
      await fresh(page);
      await openView(page, /商品/, width);
      await page.locator(".product-table .row-select").first().click();
      await expectReachableBars(page, `${width} products-selection`);
      await page.getByRole("button", { name: /批量删除/ }).click();
      await expect(page.getByTestId("catalog-confirm")).toBeVisible();
      await settle(page);
      await expectNoPageOverflow(page, `${width} modal:catalog-confirm`);

      // 5. CSV import panel (inline, not a modal).
      await fresh(page);
      await openView(page, /商品/, width);
      await page.getByRole("button", { name: "展开导入流程" }).click();
      await settle(page);
      await expectNoPageOverflow(page, `${width} panel:csv-import`);
      await expectReachableBars(page, `${width} panel:csv-import`);

      // 6. Task form.
      await fresh(page);
      await openView(page, /任务/, width);
      await page.getByRole("button", { name: "新建任务", exact: true }).first().click();
      await expect(page.getByRole("dialog", { name: "新建任务" })).toBeVisible();
      await settle(page);
      await expectNoPageOverflow(page, `${width} modal:task-form`);

      // 7. Automation run detail (inline panel after a trial run).
      await fresh(page);
      await openView(page, /运营自动化/, width);
      await page.getByRole("button", { name: "试运行" }).first().click();
      await page.getByRole("button", { name: /展开运行详情/ }).first().click();
      await expect(page.locator(".run-detail").first()).toBeVisible();
      await settle(page);
      await expectNoPageOverflow(page, `${width} panel:automation-run-detail`);
      await expectReachableBars(page, `${width} panel:automation-run-detail`);

      // 8. Publish check.
      await fresh(page);
      await openView(page, "站点生成", width);
      await page.getByRole("button", { name: "发布前检查" }).click();
      await expect(page.getByRole("dialog", { name: "发布检查" })).toBeVisible();
      await settle(page);
      await expectNoPageOverflow(page, `${width} modal:publish-check`);

      // 9. Static export (unsaved prompt or summary, whichever opens).
      await fresh(page);
      await openView(page, "站点生成", width);
      const saveDraft = page.getByRole("button", { name: "生成并保存草稿" });
      if (await saveDraft.count()) {
        await saveDraft.first().click();
        await settle(page);
      }
      await page.getByTestId("export-static-site").click();
      const exportDialog = page
        .getByTestId("export-unsaved-prompt")
        .or(page.getByTestId("export-summary-modal"));
      const opened = await exportDialog
        .first()
        .waitFor({ state: "visible", timeout: 8000 })
        .then(() => true, () => false);
      console.log(`P2-9 ${width} static-export dialog opened: ${opened}`);
      await settle(page);
      await expectNoPageOverflow(page, `${width} ${opened ? "modal" : "after-click"}:static-export`);

      // 10-11. Overview full-screen storefront preview, default and live PDP.
      await fresh(page);
      await openView(page, "总览", width);
      await page.getByRole("button", { name: /预览站点/ }).first().click();
      const preview = page.getByTestId("overview-preview-modal");
      await expect(preview).toBeVisible();
      await settle(page);
      await expectNoPageOverflow(page, `${width} modal:overview-preview`);
      await preview.getByRole("button", { name: /查看商品详情：/ }).first().click();
      await expect(preview.getByTestId("storefront-pdp-view")).toBeVisible();
      await settle(page);
      await expectNoPageOverflow(page, `${width} modal:overview-preview-pdp`);
      await expectSquareMedia(
        page,
        '[data-testid="overview-preview-modal"] .site-pdp-placeholder',
        `${width} preview-pdp-placeholder`,
      );
      await expectCanvasScrollsInWrap(
        page,
        '[data-testid="overview-preview-modal"]',
        `${width} preview-canvas-wrap-scroll`,
      );
      await expectNoPageOverflow(page, `${width} modal:overview-preview-pdp-scrolled`);
    });

    test(`upload modal with evicted blob keeps a >= 72px missing cell at ${width}px`, async ({ page }) => {
      await openView(page, /商品/, width);
      await page.getByRole("button", { name: "编辑" }).first().click();
      const editor = page.getByRole("dialog", { name: "商品编辑" });
      await page.locator("#product-image-input").setInputFiles([
        { name: "m1.png", mimeType: "image/png", buffer: await pngBuffer(page, 1, 1) },
      ]);
      await expect(editor.locator(".image-cell")).toHaveCount(1);
      await editor.locator(".image-cell-alt").first().fill("P2-9 alt");
      await page.getByRole("button", { name: "保存商品" }).click();
      await expect(editor).toBeHidden();

      // Evict every blob in businesshub-media:v1, keep the product record.
      await page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open("businesshub-media:v1");
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        const names = [...db.objectStoreNames];
        if (names.length) {
          await new Promise<void>((resolve) => {
            const tx = db.transaction(names, "readwrite");
            names.forEach((n) => tx.objectStore(n).clear());
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          });
        }
        db.close();
      });
      await page.reload();
      await openView(page, /商品/, width);
      await page.getByRole("button", { name: "编辑" }).first().click();
      await expect(editor).toBeVisible();
      const missing = editor.locator(".image-cell-missing").first();
      await expect(missing).toBeVisible();
      await settle(page);
      const geom = await missing.evaluate((el) => ({
        offsetHeight: (el as HTMLElement).offsetHeight,
        rectHeight: el.getBoundingClientRect().height,
        imgCount: el.querySelectorAll("img").length,
      }));
      console.log(`P2-9 ${width} evicted-missing-cell: ${JSON.stringify(geom)}`);
      expect(geom.offsetHeight).toBeGreaterThanOrEqual(72);
      expect(geom.rectHeight).toBeGreaterThanOrEqual(72);
      expect(geom.imgCount).toBe(0);
      await expectNoPageOverflow(page, `${width} modal:product-editor-evicted`);
    });
  }
});

// 74 chars (<= 80): an unbroken run that overflowed 390px before the M2-S8c F3 fix.
const LONG_SITE_NAME = "站点" + "LONGSITENAME".repeat(6);
const LONG_SITE_SLUG = "long-site-name";

type SurfaceFit = {
  scrollWidth: number;
  innerWidth: number;
  maxRight: number;
  offenders: string[];
};

async function expectSurfaceFits390(page: Page, testId: string, tag: string) {
  const surface = page.getByTestId(testId).first();
  await expect(surface).toBeVisible();
  await expectNoPageOverflow(page, tag);
  const fit: SurfaceFit = await surface.evaluate((root) => {
    const iw = window.innerWidth;
    const inFitsScroller = (el: Element) => {
      for (let p = el.parentElement; p && p !== root.parentElement; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if ((ox === "auto" || ox === "scroll") && p.getBoundingClientRect().right <= 390.5) {
          return true;
        }
      }
      return false;
    };
    let maxRight = 0;
    const offenders: string[] = [];
    for (const el of [root, ...root.querySelectorAll<HTMLElement>("*")]) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (el.closest('[aria-hidden="true"], [hidden], .sr-only')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      if (cs.clip === "rect(0px, 0px, 0px, 0px)" || cs.clipPath === "inset(50%)") continue;
      if (inFitsScroller(el)) continue;
      if (r.right > maxRight) maxRight = r.right;
      if (r.right > 390.5 && offenders.length < 8) {
        const cls = String(el.className || "").trim().split(/\s+/)[0];
        offenders.push(`${el.tagName.toLowerCase()}${cls ? "." + cls : ""}@${r.right.toFixed(1)}`);
      }
    }
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: iw,
      maxRight: Number(maxRight.toFixed(1)),
      offenders,
    };
  });
  console.log(`M2-S9 ${tag} (${testId}): ${JSON.stringify(fit)}`);
  expect(fit.scrollWidth, `${tag} (${testId}) scrollWidth`).toBeLessThanOrEqual(390);
  expect(fit.offenders, `${tag} (${testId}) descendants > 390.5`).toEqual([]);
}

async function expectHitBox44(locator: ReturnType<Page["locator"]>, label: string) {
  await locator.scrollIntoViewIfNeeded();
  await expect(locator, `${label} visible`).toBeVisible();
  await expect(locator, `${label} in viewport`).toBeInViewport();
  const box = await locator.boundingBox();
  expect(box, `${label} boundingBox`).not.toBeNull();
  expect(box!.width, `${label} width >= 44`).toBeGreaterThanOrEqual(44);
  expect(box!.height, `${label} height >= 44`).toBeGreaterThanOrEqual(44);
}

test.describe("M2-S9 site surfaces at 390px", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await resetIsolatedStorage(page);
    await settle(page);
  });

  test("default site and long-name site surfaces fit 390px with >=44px controls", async ({ page }) => {
    // 1. Default site: site-overview on 总览
    await openViewNarrow(page, "总览");
    await expectSurfaceFits390(page, "site-overview", "default:overview");

    // 2. Default site: site-workspace, site-directory, site-assortment, site-manifest-export on 站点生成
    await openViewNarrow(page, "站点生成");
    await expectSurfaceFits390(page, "site-workspace", "default:workspace");
    await expectSurfaceFits390(page, "site-directory", "default:directory");
    await expectSurfaceFits390(page, "site-assortment", "default:assortment");
    const manifestBtn = page.getByTestId("site-manifest-export");
    if (await manifestBtn.isVisible()) {
      await expectSurfaceFits390(page, "site-manifest-export", "default:manifest-export");
      await expectHitBox44(manifestBtn, "default:site-manifest-export");
    }

    // Check directory row buttons & site switcher hit boxes (>= 44x44)
    const dirCreateBtn = page.getByTestId("site-directory").getByRole("button", { name: "新建站点" });
    await expectHitBox44(dirCreateBtn, "default:dir-create");
    const firstRowBtn = page.getByTestId("site-directory").locator("ul.site-directory-list button").first();
    await expectHitBox44(firstRowBtn, "default:dir-first-row-btn");

    // 3. Create a second local site with a very long name through the UI
    await dirCreateBtn.click();
    const formDialog = page.getByTestId("site-form-dialog");
    await formDialog.getByLabel("站点名称", { exact: true }).fill(LONG_SITE_NAME);
    await formDialog.getByLabel("站点标识（slug）", { exact: true }).fill(LONG_SITE_SLUG);
    await formDialog.getByRole("button", { name: "保存", exact: true }).click();
    await settle(page);

    // Switch to the newly created long-name site
    const switchButtons = page.getByTestId("site-directory").getByRole("button", { name: "切换站点" });
    await expectHitBox44(switchButtons.last(), "long-site:switch-btn");
    await switchButtons.last().click();
    await settle(page);

    // Re-check site surfaces on the long-name site
    await expectSurfaceFits390(page, "site-workspace", "long-site:workspace");
    await expectSurfaceFits390(page, "site-directory", "long-site:directory");
    await expectSurfaceFits390(page, "site-assortment", "long-site:assortment");
    if (await manifestBtn.isVisible()) {
      await expectSurfaceFits390(page, "site-manifest-export", "long-site:manifest-export");
    }
  });

  test("long-name site site-overview fits 390px", async ({ page }) => {
    // Regression guard for M2-S8c F3: the site-overview list must wrap an unbroken
    // long site name at 390px (no page scroll, no descendant past 390.5px).
    await openViewNarrow(page, "站点生成");
    const dirCreateBtn = page.getByTestId("site-directory").getByRole("button", { name: "新建站点" });
    await dirCreateBtn.click();
    const formDialog = page.getByTestId("site-form-dialog");
    await formDialog.getByLabel("站点名称", { exact: true }).fill(LONG_SITE_NAME);
    await formDialog.getByLabel("站点标识（slug）", { exact: true }).fill(LONG_SITE_SLUG);
    await formDialog.getByRole("button", { name: "保存", exact: true }).click();
    await settle(page);

    await page.getByTestId("site-directory").getByRole("button", { name: "切换站点" }).last().click();
    await settle(page);

    await openViewNarrow(page, "总览");
    await expectSurfaceFits390(page, "site-overview", "long-site:overview");
  });
});

for (const hasTouch of [false, true]) {
  const mode = hasTouch ? "coarse" : "fine";
  test.describe(`M2-S10a 390x844 ${mode} pointer form and role-panel controls`, () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch });

    test(`site-form-dialog and site-role-panel controls >= 44px with zero overflow (${mode})`, async ({
      page,
    }) => {
      await resetIsolatedStorage(page);
      await settle(page);

      // 1. Real site-form-dialog form.m2-site-form inputs at 390x844
      await openViewNarrow(page, "站点生成");
      await page.getByTestId("site-directory").getByRole("button", { name: "新建站点" }).click();
      const formDialog = page.getByTestId("site-form-dialog");
      await expect(formDialog).toBeVisible();
      const siteFormControls = formDialog.locator("form.m2-site-form input, form.m2-site-form select");
      const siteFormCount = await siteFormControls.count();
      expect(siteFormCount, `${mode}: site-form controls count`).toBeGreaterThan(0);
      for (let i = 0; i < siteFormCount; i++) {
        const ctrl = siteFormControls.nth(i);
        await ctrl.scrollIntoViewIfNeeded();
        await expect(ctrl).toBeVisible();
        const box = await ctrl.boundingBox();
        expect(box, `${mode}: site-form control[${i}] box`).not.toBeNull();
        expect(box!.height, `${mode}: site-form control[${i}] height >= 44`).toBeGreaterThanOrEqual(44);
      }
      expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(hasTouch);
      const dialogOverflow = await pageOverflow(page);
      expect(dialogOverflow.scrollWidth).toBeLessThanOrEqual(390);
      expect(dialogOverflow.offenders, `${mode}: site-form-dialog overflow`).toEqual([]);
      await formDialog.getByRole("button", { name: "取消", exact: true }).click();
      await settle(page);

      // 2. Register merchant tenant on 云端与 AI, add a member, grant site role, and check site-role-panel
      await openViewNarrow(page, "云端与 AI");
      await expect(page.getByTestId("server-health-badge")).toContainText("服务端已就绪");
      const ts = `${Date.now()}-${mode}`;
      await page.getByRole("tab", { name: "注册新商家租户" }).click();
      await page.getByLabel("邮箱账号").fill(`s10a-${ts}@atelier.example`);
      await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
      await page.getByLabel("操作人姓名").fill("S10a Owner");
      await page.getByLabel("新商家租户名称").fill("S10a Tenant");
      await page.getByRole("button", { name: "创建租户并登录" }).click();
      await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
      await settle(page);

      const memberForm = page.getByLabel("成员角色权限管理");
      await expect(memberForm).toBeVisible();
      const memberEmail = `s10a-member-${ts}@atelier.example`;
      await memberForm.getByLabel("成员邮箱").fill(memberEmail);
      await memberForm.getByLabel("分配角色").selectOption("editor");
      await memberForm.getByLabel("初始密码（新成员适用）").fill("StrongPass!2026");
      const memberRespPromise = page.waitForResponse(
        (r) => r.request().method() === "POST" && r.url().includes("/members") && r.ok(),
      );
      await memberForm.getByRole("button", { name: "保存成员权限" }).click();
      const memberResp = await memberRespPromise;
      const memberJson = (await memberResp.json()) as { member?: { userId?: string } };
      const userId = memberJson.member?.userId?.trim() ?? "";
      await expect(page.getByText(`已将成员 ${memberEmail}`, { exact: false })).toBeVisible();
      await settle(page);

      expect(userId.length, `${mode}: member userId`).toBeGreaterThan(0);

      const rolePanel = page.getByTestId("site-role-panel");
      await expect(rolePanel).toBeVisible();
      const grantForm = rolePanel.getByRole("form", { name: "授予站点角色" });
      await grantForm.getByLabel("成员用户 ID").fill(userId);
      await grantForm.locator('button[type="submit"]').click();
      await expect(rolePanel.getByTestId(`site-role-row-${userId}`)).toBeVisible();
      await settle(page);

      const gridControls = rolePanel.locator(".cloud-form-grid input, .cloud-form-grid select");
      await expect(gridControls, `${mode}: 5 site-role-panel .cloud-form-grid controls`).toHaveCount(5);
      for (let i = 0; i < 5; i++) {
        const ctrl = gridControls.nth(i);
        await ctrl.scrollIntoViewIfNeeded();
        await expect(ctrl).toBeVisible();
        const box = await ctrl.boundingBox();
        expect(box, `${mode}: cloud-form-grid[${i}] box`).not.toBeNull();
        expect(box!.height, `${mode}: cloud-form-grid[${i}] height >= 44`).toBeGreaterThanOrEqual(44);
      }

      const memberSelects = rolePanel.locator('[data-testid^="site-role-row-"] .suggestion-actions select');
      const selectCount = await memberSelects.count();
      expect(selectCount, `${mode}: nonempty member role selects`).toBeGreaterThan(0);
      for (let i = 0; i < selectCount; i++) {
        const sel = memberSelects.nth(i);
        await sel.scrollIntoViewIfNeeded();
        await expect(sel).toBeVisible();
        const box = await sel.boundingBox();
        expect(box, `${mode}: member role select[${i}] box`).not.toBeNull();
        expect(box!.height, `${mode}: member role select[${i}] height >= 44`).toBeGreaterThanOrEqual(44);
      }

      await expectSurfaceFits390(page, "site-role-panel", `${mode}:site-role-panel`);
    });
  });
}
