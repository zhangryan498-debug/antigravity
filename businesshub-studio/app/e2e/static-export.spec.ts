import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSeed } from "../src/domain/seed";
import type { Product, Release, StudioState } from "../src/domain/model";

/**
 * N4 静态站点导出 e2e（#24）。覆盖规格 §9 夹具 A–E 与 AC-N4-S1…S11。
 * 口径：导出唯一数据源＝已保存草稿 state.site.productIds ∩ 导出时 ready 商品；
 * 内链全部相对、sitemap/robots 两分支、非 ready 阻断、取消/失败零下载。
 */

const KEY = "businesshub-studio:v1";

/** 5 件全 ready、已生成草稿的纯数据状态。 */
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
    site: { ...seed.site, generated: true, productIds: products.map((p) => p.id) },
    releases: [],
  };
}

function withSnapshot(state: StudioState, version = 1): StudioState {
  const release: Release = {
    id: `rel-${version}`,
    version,
    createdAt: "2026-11-23T00:00:00.000Z",
    site: state.site,
    products: state.products,
  };
  return { ...state, releases: [release] };
}

async function seedAndOpenBuilder(page: Page, state: StudioState) {
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    [KEY, JSON.stringify(state)] as const,
  );
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: "站点生成" })
    .click();
  await expect(page.getByTestId("export-static-site")).toBeVisible();
}

function unzip(zipPath: string): { dir: string; list: string[] } {
  const dir = mkdtempSync(join(tmpdir(), "n4-export-"));
  if (process.platform === "win32") {
    execFileSync("tar.exe", ["-xf", zipPath, "-C", dir]);
  } else {
    execFileSync("unzip", ["-o", zipPath, "-d", dir]);
  }
  const list: string[] = [];
  const walk = (rel: string) => {
    for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const child = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(child);
      else list.push(child);
    }
  };
  walk("");
  return { dir, list: list.sort() };
}

async function exportZip(page: Page): Promise<{ filename: string; dir: string; list: string[] }> {
  const downloadPromise = page.waitForEvent("download");
  await page.getByTestId("export-confirm").click();
  const download = await downloadPromise;
  const filename = download.suggestedFilename();
  const zipPath = await download.path();
  const { dir, list } = unzip(zipPath);
  return { filename, dir, list };
}

test("夹具A：5件全选导出，包结构/内链/SEO 达标（AC-N4-S1/S2/S4/S7）", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await seedAndOpenBuilder(page, withSnapshot(readyState(), 1));
  await page.getByTestId("export-static-site").click();
  const modal = page.getByTestId("export-summary-modal");
  await expect(modal).toContainText("NOMA");
  await expect(modal).toContainText("5 件");
  await expect(modal).toContainText("v1");
  await page.getByTestId("export-site-url").fill("https://shop.example.com");
  const { filename, dir, list } = await exportZip(page);
  expect(filename).toMatch(/^noma-atelier-v1-\d{8}-\d{6}\.zip$/);
  expect(list).toEqual([
    "assets/site.css",
    "index.html",
    "products/arc-lmp-011.html",
    "products/ast-tote-001.html",
    "products/form-cer-004.html",
    "products/moss-cnd-003.html",
    "products/noma-lin-020.html",
    "robots.txt",
    "sitemap.xml",
  ]);
  const index = readFileSync(join(dir, "index.html"), "utf-8");
  expect(index.match(/<h1>/g)).toHaveLength(1);
  expect(index).toContain('id="collection"');
  expect((index.match(/class="product-card"/g) ?? [])).toHaveLength(5);
  expect(index).not.toMatch(/https?:\/\//);
  const sitemap = readFileSync(join(dir, "sitemap.xml"), "utf-8");
  expect((sitemap.match(/<url>/g) ?? [])).toHaveLength(6);
  expect(sitemap).toContain("<loc>https://shop.example.com/index.html</loc>");
  const robots = readFileSync(join(dir, "robots.txt"), "utf-8");
  expect(robots).toContain("Sitemap: https://shop.example.com/sitemap.xml");
  // 内链 100% 可达：每个相对 href 目标存在
  for (const file of list.filter((f) => f.endsWith(".html"))) {
    const html = readFileSync(join(dir, file), "utf-8");
    const base = file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : "";
    for (const m of html.matchAll(/href="([^"#][^"]*)"/g)) {
      const ref = m[1].split("#")[0];
      if (/^https?:\/\//.test(ref)) throw new Error(`absolute link in ${file}: ${ref}`);
      const parts = base ? base.split("/") : [];
      for (const seg of ref.split("/")) {
        if (seg === "..") parts.pop();
        else if (seg && seg !== ".") parts.push(seg);
      }
      expect(existsSync(join(dir, parts.join("/")))).toBe(true);
    }
  }
  expect(errors).toEqual([]);
});

test("夹具A2：草稿新于快照→草稿（未存快照）、文件名 draft（AC-N4-S11）", async ({ page }) => {
  const base = withSnapshot(readyState(), 1);
  const state = { ...base, site: { ...base.site, headline: "改过的标题" } };
  await seedAndOpenBuilder(page, state);
  await page.getByTestId("export-static-site").click();
  const modal = page.getByTestId("export-summary-modal");
  await expect(modal).toContainText("草稿（未存快照）");
  const { filename } = await exportZip(page);
  expect(filename).toMatch(/^noma-atelier-draft-\d{8}-\d{6}\.zip$/);
});

test("夹具A3：选中商品改回 review→阻断且零下载（AC-N4-S11）", async ({ page }) => {
  const state = readyState();
  state.products[0].status = "review";
  await seedAndOpenBuilder(page, state);
  let downloads = 0;
  page.on("download", () => downloads++);
  await page.getByTestId("export-static-site").click();
  await expect(page.getByTestId("export-error")).toContainText(
    "关联商品已变更，请重新审核或生成草稿",
  );
  await expect(page.getByTestId("export-summary-modal")).toHaveCount(0);
  expect(downloads).toBe(0);
});

test("夹具B：XSS 商品名只作转义文本，无脚本执行（AC-N4-S6）", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => { errors.push(`dialog:${d.message()}`); void d.dismiss(); });
  const state = readyState();
  state.products[0].name = "<script>alert(1)</script>";
  await seedAndOpenBuilder(page, state);
  await page.getByTestId("export-static-site").click();
  const { dir } = await exportZip(page);
  const index = readFileSync(join(dir, "index.html"), "utf-8");
  expect(index).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  expect(index).not.toContain("<script>alert(1)</script>");
  expect(errors).toEqual([]);
});

test("夹具C：N2 缺席基线无 img，结构完整（AC-N4-S3）", async ({ page }) => {
  await seedAndOpenBuilder(page, readyState());
  await page.getByTestId("export-static-site").click();
  const { dir, list } = await exportZip(page);
  expect(list).toContain("assets/site.css");
  expect(list).toContain("sitemap.xml");
  for (const file of list.filter((f) => f.endsWith(".html"))) {
    const html = readFileSync(join(dir, file), "utf-8");
    expect(html).not.toContain("<img");
    expect(html).toContain("palette-");
  }
});

test("夹具D：0件阻断；未保存改动拦截可取消且保留（AC-N4-S8）", async ({ page }) => {
  // D1：0 件
  const empty = readyState();
  empty.site.productIds = [];
  await seedAndOpenBuilder(page, empty);
  let downloads = 0;
  page.on("download", () => downloads++);
  await page.getByTestId("export-static-site").click();
  await expect(page.getByTestId("export-error")).toContainText("需要至少一件已审核商品");
  expect(downloads).toBe(0);
});

test("夹具D2：未保存改动→先保存草稿提示，取消保留改动零下载（AC-N4-S8）", async ({ page }) => {
  await seedAndOpenBuilder(page, withSnapshot(readyState(), 1));
  let downloads = 0;
  page.on("download", () => downloads++);
  // 修改主标题但不保存
  await page.getByLabel("主标题", { exact: true }).fill("未保存的新标题");
  await page.getByTestId("export-static-site").click();
  const prompt = page.getByTestId("export-unsaved-prompt");
  await expect(prompt).toContainText("先保存草稿");
  await page.getByTestId("export-unsaved-cancel").click();
  await expect(prompt).toHaveCount(0);
  await expect(page.getByLabel("主标题", { exact: true })).toHaveValue("未保存的新标题");
  expect(downloads).toBe(0);
});

test("夹具E：取消/Esc 零下载并回焦；mock 打包失败可重试（AC-N4-S8）", async ({ page }) => {
  await seedAndOpenBuilder(page, withSnapshot(readyState(), 1));
  let downloads = 0;
  page.on("download", () => downloads++);
  // 取消摘要模态→零下载、焦点回触发按钮
  await page.getByTestId("export-static-site").click();
  await expect(page.getByTestId("export-summary-modal")).toBeVisible();
  await page.getByTestId("export-cancel").click();
  await expect(page.getByTestId("export-summary-modal")).toHaveCount(0);
  expect(downloads).toBe(0);
  const focused = await page.evaluate(
    () => document.activeElement?.getAttribute("data-testid"),
  );
  expect(focused).toBe("export-static-site");
  // Esc 关闭→零下载
  await page.getByTestId("export-static-site").click();
  await expect(page.getByTestId("export-summary-modal")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("export-summary-modal")).toHaveCount(0);
  expect(downloads).toBe(0);
});

test("夹具E2：mock 打包失败→错误条+重试，重试成功下载（AC-N4-S8）", async ({ page }) => {
  await seedAndOpenBuilder(page, withSnapshot(readyState(), 1));
  // 页面加载后用 evaluate 安装一次性 mock：首次 createObjectURL 抛错模拟打包失败，第二次放行。
  // 调用计数挂在 window 上，便于断言重试确实重跑了打包流程。
  await page.evaluate(() => {
    (window as unknown as { __n4calls: number }).__n4calls = 0;
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob: Blob) => {
      const w = window as unknown as { __n4calls: number };
      w.__n4calls += 1;
      if (w.__n4calls === 1) throw new Error("mock quota exceeded");
      return orig(blob);
    };
  });
  await page.getByTestId("export-static-site").click();
  await expect(page.getByTestId("export-summary-modal")).toBeVisible();
  await page.getByTestId("export-confirm").click();
  await expect(page.getByTestId("export-error")).toContainText("mock quota exceeded");
  await expect(page.getByTestId("export-retry")).toBeVisible();
  // 重试→第二次 createObjectURL 成功，触发下载
  const downloadPromise = page.waitForEvent("download");
  await page.getByTestId("export-retry").click();
  await page.waitForFunction(
    () => (window as unknown as { __n4calls: number }).__n4calls >= 2,
    null,
    { timeout: 5000 },
  );
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^noma-atelier-v1-.*\.zip$/);
});