import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createSeed } from "../src/domain/seed";
import type { Product, Release, StudioState } from "../src/domain/model";

// WS1 slice 13 (P1-5 part 2; VS-ICON-01, VS-A11Y-02, VS-A11Y-05).
// features.tsx: every Unicode glyph acting as a UI icon becomes the shared
// 24x24 / 1.8-stroke decorative <Icon> SVG (aria-hidden, size in {14,16,18,20}).
// Accessible names lose only the decorative prefix ("新增商品", "新建任务",
// "新建任务（待处理列）"); "关闭浮层" stays byte-identical. Zero new copy.
// Each Slice 13 site is exercised and its icon stroke must reach >= 3:1 against
// its rendered backdrop in light, dark, forced-colors light and forced-colors dark
// (ancestor opacity such as .check-group-info 0.85 is folded in).
// The export description prose keeps its four "＋" (not an icon).

const KEY = "businesshub-studio:v1";
const OUT = process.env.WS1_SCREENS_DIR;
const ICON_SIZES = [14, 16, 18, 20];
const GLYPHS = /[⚠✕＋✓○]/;
const MODES = [
  { colorScheme: "light", forcedColors: "none" },
  { colorScheme: "dark", forcedColors: "none" },
  { colorScheme: "light", forcedColors: "active" },
  { colorScheme: "dark", forcedColors: "active" },
] as const;

function readyState(): StudioState {
  const seed = createSeed();
  const products: Product[] = seed.products.map((p) => ({
    ...p,
    status: "ready",
    description: p.description || `${p.name} 的描述。`,
    seoTitle: p.seoTitle || p.name,
  }));
  const site = { ...seed.site, generated: true, productIds: products.map((p) => p.id) };
  const release: Release = {
    id: "rel-1",
    version: 1,
    createdAt: "2026-11-23T00:00:00.000Z",
    site,
    products,
  };
  return { ...seed, products, site, releases: [release] };
}

async function seed(page: Page, state: StudioState) {
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    [KEY, JSON.stringify(state)] as const,
  );
}

async function shot(page: Page, name: string) {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, `slice-13-${name}.png`) });
}

async function nav(page: Page, label: RegExp | string) {
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: label })
    .click();
}

// Press Tab until the target owns focus (proves keyboard reachability).
async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 200; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("target not reachable via Tab");
}

// The element holds exactly one decorative <Icon> and no glyph in its text.
async function expectDecorativeIcon(el: Locator, text?: string) {
  await expect(el).toBeVisible();
  const info = await el.evaluate((node) => ({
    text: (node.textContent ?? "").trim(),
    svgs: Array.from(node.querySelectorAll("svg")).map((s) => ({
      hidden: s.getAttribute("aria-hidden"),
      w: Number(s.getAttribute("width")),
      h: Number(s.getAttribute("height")),
      viewBox: s.getAttribute("viewBox"),
      stroke: s.getAttribute("stroke"),
      strokeWidth: s.getAttribute("stroke-width"),
    })),
  }));
  expect(info.text).not.toMatch(GLYPHS);
  if (text !== undefined) expect(info.text).toBe(text);
  expect(info.svgs).toHaveLength(1);
  const [svg] = info.svgs;
  expect(svg.hidden).toBe("true");
  expect(svg.viewBox).toBe("0 0 24 24");
  expect(svg.stroke).toBe("currentColor");
  expect(svg.strokeWidth).toBe("1.8");
  expect(ICON_SIZES).toContain(svg.w);
  expect(svg.h).toBe(svg.w);
}

async function iconName(el: Locator): Promise<"check" | "circle" | "other"> {
  return el.locator("svg").first().evaluate((svg) => {
    const shapes = Array.from(svg.children).map((c) => c.tagName.toLowerCase());
    if (shapes.length === 1 && shapes[0] === "circle") return "circle";
    if (shapes.length === 1 && shapes[0] === "path") return "check";
    return "other";
  });
}

// Rendered stroke contrast: screenshot the icon box at 3x (the 1.8 stroke then
// covers whole device pixels), take the dominant pixel colour as the backdrop and
// the pixel with the highest contrast against it as the stroke. Measuring pixels
// (not computed styles) folds in ancestor opacity (.check-group-info 0.85), hover
// and what forced-colors actually paints in light and dark.
test.use({ deviceScaleFactor: 3 });

async function iconContrast(el: Locator): Promise<number> {
  const svg = el.locator("svg").first();
  const png = (await svg.screenshot({ animations: "disabled" })).toString("base64");
  return svg.page().evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return 0;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const lum = (r: number, g: number, b: number) => {
      const f = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const counts = new Map<number, number>();
    for (let i = 0; i < d.length; i += 4) {
      const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    let bgKey = 0;
    let bgCount = -1;
    for (const [k, n] of counts) if (n > bgCount) [bgKey, bgCount] = [k, n];
    const bgL = lum((bgKey >> 16) & 255, (bgKey >> 8) & 255, bgKey & 255);
    let best = 1;
    for (const k of counts.keys()) {
      const l = lum((k >> 16) & 255, (k >> 8) & 255, k & 255);
      best = Math.max(best, (Math.max(l, bgL) + 0.05) / (Math.min(l, bgL) + 0.05));
    }
    return best;
  }, png);
}

async function expectContrast(page: Page, els: Locator[], hover = false) {
  for (const mode of MODES) {
    await page.emulateMedia(mode);
    for (const el of els) {
      const ratio = await iconContrast(el);
      expect(ratio, `${mode.colorScheme}/${mode.forcedColors}`).toBeGreaterThanOrEqual(3);
    }
  }
  await page.emulateMedia({ colorScheme: "light", forcedColors: "none" });
  if (hover) {
    for (const el of els) {
      await el.hover();
      expect(await iconContrast(el), "hover").toBeGreaterThanOrEqual(3);
    }
  }
}

test("商品: header and catalog-empty 新增商品 carry the decorative plus; Tab + Enter opens the editor", async ({ page }) => {
  await page.goto("/");
  await nav(page, /^商品/);
  const add = page.getByRole("button", { name: "新增商品", exact: true });
  await expect(add).toHaveCount(1);
  await expectDecorativeIcon(add, "新增商品");
  await expectContrast(page, [add], true);
  await shot(page, "catalog");
  await tabTo(page, add);
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "新增商品" }) }),
  ).toBeVisible();
});

test("商品: catalog-empty 新增商品", async ({ page }) => {
  await seed(page, { ...createSeed(), products: [] });
  await page.goto("/");
  await nav(page, /^商品/);
  const add = page.getByTestId("catalog-empty").getByRole("button", { name: "新增商品", exact: true });
  await expectDecorativeIcon(add, "新增商品");
  await expectContrast(page, [add], true);
});

test("站点生成: FAQ 添加问答, export warnings, URL error and success banner", async ({ page }) => {
  await seed(page, readyState());
  await page.goto("/");
  await nav(page, "站点生成");
  const faq = page.getByRole("button", { name: "添加问答", exact: true });
  await expectDecorativeIcon(faq, "添加问答");
  await expectContrast(page, [faq], true);

  await page.getByTestId("export-static-site").click();
  const modal = page.getByTestId("export-summary-modal");
  await expect(modal).toBeVisible();
  await expect(modal).toContainText("首页＋商品页＋CSS＋sitemap＋robots");
  const domainWarning = modal.locator('.export-warning[role="status"]');
  await expectDecorativeIcon(
    domainWarning,
    "部署前需补全域名，sitemap 才会被搜索引擎识别（未达搜索引擎收录条件）",
  );
  await expectContrast(page, [domainWarning]);

  await page.getByTestId("export-site-url").fill("not a url");
  const urlError = modal.locator('.export-warning[role="alert"]').filter({ hasText: "站点地址" });
  await expectDecorativeIcon(
    urlError,
    "站点地址格式无效，需为含协议与域名的完整地址（如 https://shop.example.com）",
  );
  await expectContrast(page, [urlError]);
  await shot(page, "export-modal");

  await page.getByTestId("export-site-url").fill("https://shop.example.com");
  const download = page.waitForEvent("download");
  await page.getByTestId("export-confirm").click();
  await download;
  const success = page.getByTestId("export-success");
  await expectDecorativeIcon(success);
  await expectContrast(page, [success]);
});

test("站点生成: export-error banner keeps text and gains the decorative alert icon", async ({ page }) => {
  const state = readyState();
  state.products[0].status = "review";
  await seed(page, state);
  await page.goto("/");
  await nav(page, "站点生成");
  await page.getByTestId("export-static-site").click();
  const span = page.getByTestId("export-error").locator(":scope > span").first();
  await expectDecorativeIcon(span, "关联商品已变更，请重新审核或生成草稿");
  await expectContrast(page, [span]);
});

test("站点生成: export-missing-images warning carries the decorative alert icon", async ({ page }) => {
  const state = readyState();
  // Media metadata whose blob was never written to IndexedDB -> missing image.
  state.products[0] = {
    ...state.products[0],
    media: [{ id: "ws1-missing-image", alt: "缺失图片", order: 0 }],
  };
  await seed(page, state);
  await page.goto("/");
  await nav(page, "站点生成");
  await page.getByTestId("export-static-site").click();
  const warning = page.getByTestId("export-missing-images");
  await expectDecorativeIcon(warning);
  await expect(warning).toContainText("张图片文件缺失，导出将使用色块");
  await expectContrast(page, [warning]);
});

test("站点生成: restore-storage-error banner keeps text and gains the decorative alert icon", async ({ page }) => {
  await seed(page, readyState());
  await page.goto("/");
  await nav(page, "站点生成");
  await page.evaluate((key) => {
    const orig = Storage.prototype.setItem;
    let failOnce = true;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (failOnce && k === key) {
        failOnce = false;
        throw new DOMException("quota exceeded", "QuotaExceededError");
      }
      return orig.call(this, k, v);
    };
  }, KEY);
  await page.getByRole("button", { name: "恢复版本 #1" }).click();
  await page.getByTestId("confirm-restore-btn").click();
  const span = page.getByTestId("restore-storage-error").locator(":scope > span").first();
  await expectDecorativeIcon(span);
  await expectContrast(page, [span]);
});

// The status prefix is a visually hidden first child (existing .sr-only rule).
async function expectSrOnlyPrefix(li: Locator, prefix: string) {
  const span = li.locator(":scope > span.sr-only");
  await expect(span).toHaveCount(1);
  await expect(span).toHaveText(prefix);
  expect(await li.evaluate((n) => n.firstElementChild?.classList.contains("sr-only"))).toBe(true);
  const box = await span.boundingBox();
  if (box) {
    expect(box.width).toBeLessThanOrEqual(1);
    expect(box.height).toBeLessThanOrEqual(1);
  }
  const cs = await span.evaluate((n) => {
    const s = getComputedStyle(n);
    const r = n.getBoundingClientRect();
    return {
      position: s.position,
      overflow: s.overflow,
      width: s.width,
      height: s.height,
      clip: s.clip,
      clipPath: s.clipPath,
      rw: r.width,
      rh: r.height,
    };
  });
  expect(cs.position).toBe("absolute");
  expect(cs.overflow).toBe("hidden");
  expect(cs.width).toBe("1px");
  expect(cs.height).toBe("1px");
  expect(cs.rw).toBeLessThanOrEqual(1);
  expect(cs.rh).toBeLessThanOrEqual(1);
  expect(cs.clip === "rect(0px, 0px, 0px, 0px)" || cs.clipPath === "inset(50%)").toBe(true);
}

test("站点生成: 发布前检查 check-list renders check and circle icons with sr-only status, incl. .check-group-info at 0.85", async ({ page }) => {
  const cases = [
    { saved: true, approved: true },
    { saved: false, approved: true },
    { saved: true, approved: false },
    { saved: false, approved: false },
  ];
  for (const { saved: isSaved, approved: isApproved } of cases) {
    const state = readyState();
    if (!isSaved) state.site = { ...state.site, generated: false };
    if (!isApproved) state.products = state.products.map((p) => ({ ...p, status: "review" }));
    await page.addInitScript(
      ([key, value]) => localStorage.setItem(key, value),
      [KEY, JSON.stringify(state)] as const,
    );
    await page.goto("/");
    await nav(page, "站点生成");
    await page.getByRole("button", { name: "发布前检查", exact: true }).click();
    const list = page.locator(".check-group:not(.check-group-info) .check-list");
    const items = list.getByRole("listitem");
    await expect(items).toHaveCount(2);
    const saved = items.filter({ hasText: "已保存站点草稿" });
    const approved = items.filter({ hasText: "至少一个已审核商品" });
    const savedPrefix = isSaved ? "已完成：" : "待处理：";
    const approvedPrefix = isApproved ? "已完成：" : "待处理：";
    await expectDecorativeIcon(saved, `${savedPrefix}已保存站点草稿`);
    await expectDecorativeIcon(approved);
    const approvedText = ((await approved.textContent()) ?? "").trim();
    expect(approvedText.startsWith(`${approvedPrefix}至少一个已审核商品`)).toBe(true);
    expect(await iconName(saved)).toBe(isSaved ? "check" : "circle");
    expect(await iconName(approved)).toBe(isApproved ? "check" : "circle");
    await expectSrOnlyPrefix(saved, savedPrefix);
    await expectSrOnlyPrefix(approved, approvedPrefix);
    // The status must reach the accessibility tree, not just the DOM text.
    expect(await saved.ariaSnapshot()).toMatch(
      new RegExp(`^- listitem:\\s*${savedPrefix}\\s*已保存站点草稿$`),
    );
    expect(await approved.ariaSnapshot()).toMatch(
      new RegExp(`^- listitem:\\s*${approvedPrefix}\\s*至少一个已审核商品`),
    );
    const info = page.locator(".check-group-info .check-list li");
    await expectDecorativeIcon(info, "生产域名和 BusinessHub API 尚未连接");
    expect(await iconName(info)).toBe("circle");
    await expect(info.locator(".sr-only")).toHaveCount(0);
    const confirm = page.getByRole("button", { name: "确认保存本地快照", exact: true });
    if (isSaved && isApproved) await expect(confirm).toBeEnabled();
    else await expect(confirm).toBeDisabled();
    await expectContrast(page, [saved, approved, info]);
    await shot(page, `check-list-${isSaved ? "saved" : "unsaved"}-${isApproved ? "approved" : "unapproved"}`);
  }
});

test("运营自动化: auto-run switch shows check / circle with unchanged label", async ({ page }) => {
  await page.goto("/");
  await nav(page, /运营自动化/);
  const sw = page.locator(".auto-run-switch").first();
  for (let i = 0; i < 2; i += 1) {
    await expectDecorativeIcon(sw, "目录变更时自动巡检");
    const on = (await sw.getAttribute("aria-checked")) === "true";
    expect(await iconName(sw)).toBe(on ? "check" : "circle");
    await expectContrast(page, [sw]);
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", on ? "false" : "true");
  }
});

test("任务: 新建任务 header, TaskModal close, empty-column add and auto-resolved meta", async ({ page }) => {
  const base = createSeed();
  await seed(page, {
    ...base,
    tasks: base.tasks.map((t) => ({ ...t, autoResolvedAt: "2026-11-23T00:00:00.000Z" })),
  });
  await page.goto("/");
  await nav(page, /^任务/);
  const create = page.getByRole("button", { name: "新建任务", exact: true });
  await expect(create).toHaveCount(1);
  await expectDecorativeIcon(create, "新建任务");
  await expectContrast(page, [create], true);

  const meta = page.locator(".kanban-meta").filter({ hasText: "已由巡检自动核销" }).first();
  await expectDecorativeIcon(meta);
  expect(await iconName(meta)).toBe("check");
  await expectContrast(page, [meta]);

  await tabTo(page, create);
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "新建任务" });
  await expect(dialog).toBeVisible();
  const close = dialog.getByRole("button", { name: "关闭浮层", exact: true });
  await expectDecorativeIcon(close, "");
  await expectContrast(page, [close], true);
  await shot(page, "task-dialog");
  await close.click();
  await expect(dialog).toHaveCount(0);

  const title = "审核 Form 01 商品描述";
  await page.getByRole("button", { name: `推进任务：${title}` }).click();
  await page.getByRole("button", { name: `推进任务：${title}` }).click();
  const add = page.getByRole("button", { name: "新建任务（待处理列）", exact: true });
  await expectDecorativeIcon(add, "新建任务");
  await expectContrast(page, [add], true);
});
