import { expect, test, type Locator, type Page } from "@playwright/test";
import { createSeed } from "../src/domain/seed";
import type { Product, Release, StudioState } from "../src/domain/model";

// WS1 slice 15 (P1-9 hit targets, VS-SPACE-03; P1-10 icon-button names and
// dialog/popover semantics, VS-A11Y-05).
// - 390x844: every visible <button> (six views, shell popovers, shell modals,
//   toast) is >= 44x44 with no page-level horizontal overflow; row checkbox
//   wrappers (.row-select-wrap) too. 1440x900: compact icon/toolbar buttons
//   >= 32x32, standard buttons >= 36px tall.
// - 0 buttons without an accessible name.
// - Every shell popover and shell modal places focus inside on open, closes on
//   Escape, and returns focus to the control that opened it (a modal opened
//   from a popover menu item returns focus to that popover's trigger).
// Zero new visible text and zero new accessible names: every locator below
// uses wording that already exists in the UI at f2bcf48.

const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };

const VIEWS: { slug: string; nav: string | RegExp }[] = [
  { slug: "overview", nav: "总览" },
  { slug: "products", nav: /商品/ },
  { slug: "builder", nav: "站点生成" },
  { slug: "automations", nav: /运营自动化/ },
  { slug: "tasks", nav: /任务/ },
  { slug: "cloud", nav: "云端与 AI" },
];

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(150);
}

async function openView(page: Page, nav: string | RegExp) {
  await page.setViewportSize(DESKTOP);
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: nav })
    .click();
  await settle(page);
}

type Box = { label: string; w: number; h: number };

// Rendered boxes of visible buttons (plus `extra` selectors) under `scope`.
async function boxes(page: Page, scope = "body", extra = ""): Promise<Box[]> {
  return page.evaluate(
    ([scopeSel, extraSel]) => {
      const root = document.querySelector(scopeSel);
      if (!root) return [];
      const sel = extraSel ? `button, ${extraSel}` : "button";
      return [...root.querySelectorAll<HTMLElement>(sel)]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return false;
          const cs = getComputedStyle(el);
          if (cs.visibility === "hidden") return false;
          return !el.closest('[aria-hidden="true"], [hidden], .sr-only');
        })
        .map((el) => {
          const r = el.getBoundingClientRect();
          const text = (el.getAttribute("aria-label") || el.textContent || "")
            .trim()
            .slice(0, 24);
          return {
            label: `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]}|${text}`,
            w: Math.round(r.width * 100) / 100,
            h: Math.round(r.height * 100) / 100,
          };
        });
    },
    [scope, extra] as const,
  );
}

async function animationsDone(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document.getAnimations().map((a) => a.finished.catch(() => undefined)),
    ),
  );
}

async function expectTouchTargets(page: Page, where: string, scope = "body") {
  await animationsDone(page);
  const all = await boxes(page, scope, ".row-select-wrap");
  expect(all.length, `${where}: buttons found`).toBeGreaterThan(0);
  const small = all.filter((b) => b.w < 44 || b.h < 44);
  expect(small, `${where}: targets below 44x44`).toEqual([]);
}

async function expectNoPageOverflow(page: Page, where: string) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(
    overflow,
    `${where}: page-level horizontal overflow`,
  ).toBeLessThanOrEqual(0);
}

// Every visible, non-aria-hidden <button> (same predicate as boxes()) must
// have a non-empty accessible name as computed by the browser (CSS-aware).
async function expectAllVisibleButtonsNamed(page: Page, where: string) {
  await animationsDone(page);
  const buttons = page.locator("button");
  const visible = await buttons.evaluateAll((els) =>
    els.flatMap((el, i) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return [];
      if (getComputedStyle(el).visibility === "hidden") return [];
      if (el.closest('[aria-hidden="true"], [hidden], .sr-only')) return [];
      return [{ i, html: el.outerHTML.slice(0, 160) }];
    }),
  );
  let checked = 0;
  for (const { i, html } of visible) {
    await expect(
      buttons.nth(i),
      `${where}: visible button without an accessible name: ${html}`,
    ).toHaveAccessibleName(/\S/);
    checked += 1;
  }
  expect(checked, `${where}: visible buttons checked`).toBeGreaterThan(0);
}

async function focusInside(page: Page, dialog: Locator) {
  await expect
    .poll(() => dialog.evaluate((el) => el !== document.activeElement && el.contains(document.activeElement)), {
      message: "initial focus inside the overlay",
    })
    .toBe(true);
}

// VS-A11Y-05: a dialog whose visible <h2> already reads exactly like its
// accessible name is named by that heading (aria-labelledby), not aria-label.
async function expectNamedByHeading(dialog: Locator, name: string) {
  expect(await dialog.getAttribute("aria-label"), "aria-label removed").toBeNull();
  const id = await dialog.getAttribute("aria-labelledby");
  expect(id, "aria-labelledby").toBeTruthy();
  await expect(dialog.locator(`h2[id="${id}"]`)).toHaveText(name);
  const role = (await dialog.getAttribute("role")) as "dialog" | "alertdialog";
  await expect(dialog.page().getByRole(role, { name, exact: true })).toBeVisible();
}

// Opens via `opener`, checks focus moved inside, presses Escape before any
// click inside, checks it closed and focus returned to `returnTo`.
async function escapeRoundTrip(
  page: Page,
  opener: Locator,
  dialog: Locator,
  returnTo: Locator = opener,
  namedByHeading?: string,
) {
  await opener.click();
  await expect(dialog).toBeVisible();
  await focusInside(page, dialog);
  if (namedByHeading) await expectNamedByHeading(dialog, namedByHeading);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(returnTo).toBeFocused();
}

test.describe("WS1 P1-9 hit targets", () => {
  test("390x844: six views have >= 44x44 buttons and no page overflow", async ({
    page,
  }) => {
    await page.goto("/");
    for (const view of VIEWS) {
      await openView(page, view.nav);
      await page.setViewportSize(MOBILE);
      await settle(page);
      await expectTouchTargets(page, `${view.slug}@390`);
      await expectNoPageOverflow(page, `${view.slug}@390`);
    }
  });

  test("390x844: M-13 empty todo column create action (.kanban-add)", async ({
    page,
  }) => {
    await page.goto("/");
    await openView(page, /任务/);
    const title = "审核 Form 01 商品描述";
    for (let i = 0; i < 2; i += 1) {
      await page.getByRole("button", { name: `推进任务：${title}` }).click();
    }
    await page.setViewportSize(MOBILE);
    await settle(page);
    const add = page.getByRole("button", { name: "新建任务（待处理列）" });
    await expect(add).toBeVisible();
    await expect(add).toHaveClass(/kanban-add/);
    await animationsDone(page);
    const box = await add.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await expectTouchTargets(page, "tasks-empty-todo@390");
    await expectNoPageOverflow(page, "tasks-empty-todo@390");
  });

  test("390x844: shell popovers, shell modals and the toast", async ({
    page,
  }) => {
    await page.goto("/");
    await page.setViewportSize(MOBILE);
    await settle(page);
    for (const [trigger, testId] of [
      [".breadcrumb-ws-btn", "workspace-popover"],
      [".notification-button", "notification-popover"],
      [".top-avatar", "account-popover"],
    ] as const) {
      await page.locator(`${trigger}:visible`).first().click();
      await expect(page.getByTestId(testId)).toBeVisible();
      await expectTouchTargets(
        page,
        `${testId}@390`,
        `[data-testid="${testId}"]`,
      );
      await page.keyboard.press("Escape");
      await expect(page.getByTestId(testId)).toHaveCount(0);
    }
    await page.getByTestId("global-search-trigger").click();
    await expectTouchTargets(
      page,
      "search@390",
      '[data-testid="global-search-modal"]',
    );
    await page.keyboard.press("Escape");

    await page.setViewportSize(DESKTOP);
    await page.getByRole("button", { name: "帮助中心" }).click();
    await page.setViewportSize(MOBILE);
    await expectTouchTargets(
      page,
      "help@390",
      '[data-testid="help-center-modal"]',
    );
    await page.keyboard.press("Escape");

    await page.setViewportSize(DESKTOP);
    await page.getByRole("button", { name: "预览站点" }).click();
    await page.setViewportSize(MOBILE);
    await expectTouchTargets(
      page,
      "preview@390",
      '[data-testid="overview-preview-modal"]',
    );
    await page.keyboard.press("Escape");

    await page.setViewportSize(DESKTOP);
    await page.getByRole("button", { name: "重置演示数据" }).click();
    await page.setViewportSize(MOBILE);
    await expectTouchTargets(page, "reset@390", ".form-modal [role='dialog']");
    await page.keyboard.press("Escape");

    // Toast with undo + dismiss: a reversible Kanban action.
    await openView(page, /任务/);
    await page.setViewportSize(MOBILE);
    await page
      .locator('.kanban-action[aria-label^="推进任务"]:visible')
      .first()
      .click();
    await expect(page.locator(".toast")).toBeVisible();
    await expect(page.locator(".toast-undo")).toBeVisible();
    await expectTouchTargets(page, "toast@390", ".toast");
  });

  test("1440x900: compact buttons >= 32x32, standard buttons >= 36px tall", async ({
    page,
  }) => {
    await page.goto("/");
    for (const view of VIEWS) {
      await openView(page, view.nav);
      await animationsDone(page);
      const compact = await page.evaluate(() =>
        [
          ...document.querySelectorAll<HTMLElement>(
            "button, .icon-button, .run-error-close, .toast button",
          ),
        ]
          .filter((el) => el.getClientRects().length > 0)
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { c: String(el.className), w: r.width, h: r.height };
          })
          .filter((b) => b.w < 32 || b.h < 32),
      );
      expect(compact, `${view.slug}@1440 compact < 32x32`).toEqual([]);
      // Round 5: the six 主导航 buttons keep their own 42px height.
      const nav = page.getByRole("navigation", { name: "主导航" }).getByRole("button");
      await expect(nav, view.slug + "@1440 主导航 buttons").toHaveCount(6);
      for (const h of await nav.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height)))
        expect(h, view.slug + "@1440 主导航 button height").toBeGreaterThanOrEqual(42);
      // Round 5: every visible button outside the storefront canvas, except the
      // compact icon / pagination / stage-switch buttons, is >= 36px tall.
      const standard = await page.evaluate(() =>
        [
          ...document.querySelectorAll<HTMLElement>(
            "button, .filter-button",
          ),
        ]
          .filter((el) => el.getClientRects().length > 0)
          .filter(
            (el) =>
              !el.closest(".site-canvas") &&
              !el.matches(
                ".icon-button, .top-avatar, .form-modal-close, .run-error-close, .insight-box button, .pagination button, .builder-toolbar-center button, .toast button:not(.toast-undo)",
              ),
          )
          .map((el) => ({
            c: `${el.className}|${(el.textContent ?? "").trim().slice(0, 16)}`,
            h: el.getBoundingClientRect().height,
          }))
          .filter((b) => b.h < 36),
      );
      expect(standard, `${view.slug}@1440 standard < 36px`).toEqual([]);
      // Round 3 item 1: standalone inputs, selects and textareas >= 36px tall.
      const controls = await page.evaluate(() =>
        [
          ...document.querySelectorAll<HTMLElement>(
            'input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="hidden"]), select, textarea',
          ),
        ]
          .filter((el) => el.getClientRects().length > 0)
          .filter((el) => !el.closest('.global-search, .inline-search, .button-input, .sr-only, [aria-hidden="true"]'))
          .map((el) => ({
            c: el.tagName + "|" + (el.getAttribute("aria-label") ?? ""),
            h: el.getBoundingClientRect().height,
            min: parseFloat(getComputedStyle(el).minHeight) || 0,
          }))
          .filter((b) => b.h < 36 || b.min < 36),
      );
      expect(controls, view.slug + "@1440 form controls < 36px").toEqual([]);
      if (view.slug === "automations") {
        const threshold = page.getByLabel("低库存阈值", { exact: true }).first();
        await expect(threshold).toBeVisible();
        expect((await threshold.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(36);
        expect(
          await threshold.evaluate((el) => parseFloat(getComputedStyle(el).minHeight)),
        ).toBeGreaterThanOrEqual(36);
      }
    }
  });

  test("CSV import mapping selects: >= 36px at 1440x900, touch-safe at 390x844", async ({
    page,
  }) => {
    await page.goto("/");
    await openView(page, /商品/);
    await page.getByRole("button", { name: "展开导入流程" }).click();
    await page.getByLabel("选择 CSV 文件").setInputFiles({
      name: "zh.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("名称,编码,分类,价格,库存,描述,SEO\n行一,ZH-001,Home,10,5,,\n", "utf-8"),
    });
    const nameSelect = page.getByLabel("映射 商品名称");
    await expect(nameSelect).toBeVisible();
    const selects = page.locator(".import-mapping-table select");
    expect(await selects.count()).toBeGreaterThan(0);
    const sizes = await selects.evaluateAll((els) =>
      els.map((el) => ({
        h: el.getBoundingClientRect().height,
        min: parseFloat(getComputedStyle(el).minHeight) || 0,
      })),
    );
    expect(sizes.filter((x) => x.h < 36 || x.min < 36), "mapping selects@1440 < 36px").toEqual([]);
    expect((await nameSelect.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(36);
    expect(
      await nameSelect.evaluate((el) => parseFloat(getComputedStyle(el).minHeight)),
    ).toBeGreaterThanOrEqual(36);
    await page.setViewportSize(MOBILE);
    await settle(page);
    await expect(nameSelect).toBeVisible();
    await expectTouchTargets(page, "csv-mapping@390");
    await expectNoPageOverflow(page, "csv-mapping@390");
  });
});

test.describe("WS1 P1-10 names, Escape and focus return", () => {
  test("0 buttons without an accessible name (views and shell popovers)", async ({
    page,
  }) => {
    await page.goto("/");
    for (const view of VIEWS) {
      await openView(page, view.nav);
      await expectAllVisibleButtonsNamed(page, `${view.slug}@1440`);
      await page.setViewportSize(MOBILE);
      await settle(page);
      await expectAllVisibleButtonsNamed(page, `${view.slug}@390`);
    }
    // Slice 15b: the 总览 .insight-box > button is named, so 0 everywhere.
    await openView(page, "总览");
    await expect(page.locator(".insight-box > button")).toHaveCount(1);
    for (const trigger of [
      ".workspace-switcher-btn",
      ".notification-button",
      ".top-avatar",
    ]) {
      await page.locator(trigger).click();
      await expectAllVisibleButtonsNamed(page, `${trigger} popover`);
      await page.keyboard.press("Escape");
    }
  });

  test("shell popovers: focus inside, Escape closes, focus returns to the trigger", async ({
    page,
  }) => {
    await page.goto("/");
    await settle(page);
    for (const [trigger, testId] of [
      [".workspace-switcher-btn", "workspace-popover"],
      [".breadcrumb-ws-btn", "workspace-popover"],
      [".notification-button", "notification-popover"],
      [".top-avatar", "account-popover"],
      [".user-profile-btn", "account-popover"],
    ] as const) {
      await escapeRoundTrip(
        page,
        page.locator(trigger),
        page.getByTestId(testId),
      );
    }
  });

  test("shell modals: focus inside, Escape closes, focus returns to the opener", async ({
    page,
  }) => {
    await page.goto("/");
    await settle(page);
    await escapeRoundTrip(
      page,
      page.getByTestId("global-search-trigger"),
      page.getByTestId("global-search-modal"),
    );
    await escapeRoundTrip(
      page,
      page.getByRole("button", { name: "帮助中心" }),
      page.getByTestId("help-center-modal"),
    );
    await escapeRoundTrip(
      page,
      page.getByRole("button", { name: "预览站点" }),
      page.getByTestId("overview-preview-modal"),
    );
    await escapeRoundTrip(
      page,
      page.getByRole("button", { name: "重置演示数据" }),
      page.getByRole("dialog", { name: "重置演示数据" }),
    );

    // Modal opened from a popover menu item (the item unmounts on click):
    // focus falls back to the popover's trigger.
    const avatar = page.locator(".top-avatar");
    await avatar.click();
    await page
      .getByTestId("account-popover")
      .getByRole("button", { name: /打开帮助与静态门面部署指南/ })
      .click();
    const help = page.getByTestId("help-center-modal");
    await expect(help).toBeVisible();
    await focusInside(page, help);
    await page.keyboard.press("Escape");
    await expect(help).toHaveCount(0);
    await expect(avatar).toBeFocused();
  });

  test("backup import confirmation: Escape closes, focus returns to 导入备份", async ({
    page,
  }) => {
    await page.goto("/");
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "导出备份" }).click();
    const download = await downloadPromise;
    const { readFileSync } = await import("node:fs");
    const exported = readFileSync((await download.path())!, "utf-8");
    const picker = page.getByRole("button", { name: "导入备份", exact: true });
    const chooserPromise = page.waitForEvent("filechooser");
    await picker.click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(exported, "utf-8"),
    });
    const dialog = page.getByRole("dialog", { name: "导入备份确认" });
    await expect(dialog).toBeVisible();
    await focusInside(page, dialog);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(picker).toBeFocused();
  });

  test("feature modals: focus inside, Escape closes, focus returns to the opener", async ({
    page,
  }) => {
    // Round 5: clicking the heading drops focus to <body>; Escape still closes
    // only this dialog and focus returns to the opener.
    const headingThenEscape = async (opener: Locator, dialog: Locator) => {
      await opener.click();
      await expect(dialog).toBeVisible();
      await focusInside(page, dialog);
      await dialog.locator("h2").first().click();
      expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("BODY");
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(opener).toBeFocused();
    };
    await page.goto("/");
    await openView(page, /商品/);
    await escapeRoundTrip(
      page,
      page.getByRole("button", { name: "新增商品" }).first(),
      page.getByRole("dialog", { name: "商品编辑" }),
    );
    await headingThenEscape(
      page.getByRole("button", { name: "新增商品" }).first(),
      page.getByRole("dialog", { name: "商品编辑" }),
    );
    await escapeRoundTrip(
      page,
      page.getByRole("button", { name: "去补齐 Noma Linen Shirt 的内容" }),
      page.getByRole("dialog", { name: "商品编辑" }),
    );
    await page.getByRole("checkbox", { name: /全选本页/ }).check();
    await escapeRoundTrip(
      page,
      page.getByRole("button", { name: "批量审核", exact: true }),
      page.getByTestId("catalog-confirm"),
    );

    await openView(page, "站点生成");
    await escapeRoundTrip(
      page,
      page.getByRole("button", { name: "发布前检查", exact: true }),
      page.getByRole("dialog", { name: "发布检查" }),
    );
    await headingThenEscape(
      page.getByRole("button", { name: "发布前检查", exact: true }),
      page.getByRole("dialog", { name: "发布检查" }),
    );

    await openView(page, /任务/);
    await escapeRoundTrip(
      page,
      page.getByRole("button", { name: "新建任务", exact: true }).first(),
      page.getByRole("dialog", { name: "新建任务" }),
      undefined,
      "新建任务",
    );
    await escapeRoundTrip(
      page,
      page.getByRole("button", { name: "编辑任务：审核 Form 01 商品描述" }),
      page.getByRole("dialog", { name: "编辑任务" }),
      undefined,
      "编辑任务",
    );
  });

  test("390x844: Cloud workbench logged in to a demo tenant", async ({
    page,
  }) => {
    await page.goto("/");
    await openView(page, "云端与 AI");
    await page.getByRole("tab", { name: "注册新商家租户" }).click();
    await page
      .getByLabel("邮箱账号")
      .fill(`ws1-s15-${Date.now()}@atelier.example`);
    await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
    await page.getByLabel("操作人姓名").fill("E2E Merchant");
    await page.getByLabel("新商家租户名称").fill("Noma Cloud E2E");
    await page.getByRole("button", { name: "创建租户并登录" }).click();
    await expect(page.locator(".demo-banner")).toContainText("双轨云端模式");
    await page.setViewportSize(MOBILE);
    await settle(page);
    await expectTouchTargets(page, "cloud-logged-in@390");
    await expectNoPageOverflow(page, "cloud-logged-in@390");
    await expectAllVisibleButtonsNamed(page, "cloud-logged-in@390");
    await expect(page.locator(".breadcrumb-ws-btn")).toHaveAccessibleName(
      "Noma Cloud E2E",
    );
  });

  // Slice 15b Round 3: restored cloud sessions whose tenant name is blank or
  // missing (loadSavedCloudSession accepts both, cloudClient.ts:174-185; same
  // states as ws1-p1-2-overview-title.spec.ts:179-183, 204-215) keep the
  // workspace button named after the local workspace brand.
  for (const vp of [
    { tag: "1440x900", size: DESKTOP },
    { tag: "390x844", size: MOBILE },
  ]) {
    for (const restored of ["whitespace", "missing"] as const) {
      test(`${vp.tag}: restored cloud session, ${restored} tenant name, workspace button named`, async ({
        page,
      }) => {
        await page.goto("/");
        await openView(page, "云端与 AI");
        await page.getByRole("tab", { name: "注册新商家租户" }).click();
        await page
          .getByLabel("邮箱账号")
          .fill(`ws1-s15b-${restored}-${vp.tag}-${Date.now()}@atelier.example`);
        await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
        await page.getByLabel("操作人姓名").fill("E2E Merchant");
        await page.getByLabel("新商家租户名称").fill("Noma Cloud E2E");
        await page.getByRole("button", { name: "创建租户并登录" }).click();
        await expect(page.locator(".demo-banner")).toContainText("双轨云端模式");
        await page.evaluate(
          ([k, mode]) => {
            const s = JSON.parse(sessionStorage.getItem(k)!);
            if (mode === "whitespace") s.tenant.name = "  ";
            else delete s.tenant.name;
            sessionStorage.setItem(k, JSON.stringify(s));
          },
          ["businesshub-cloud-session:v1", restored] as const,
        );
        await page.setViewportSize(vp.size);
        await page.reload();
        await settle(page);
        // The restored session is live (not a fallback to the local session).
        await expect(page.locator(".demo-banner")).toContainText("双轨云端模式");
        const ws = page.locator(".breadcrumb-ws-btn");
        await expect(ws).toBeVisible();
        await expect(ws).toHaveAccessibleName("NOMA");
        await expectAllVisibleButtonsNamed(page, `cloud-${restored}-tenant@${vp.tag}`);
      });
    }
  }
  // Slice 15b (copy-slice-15.md §4.1): scoped to .insight-box > button, never
  // only an unscoped page-wide getByRole name lookup.
  const insightState = (opts: {
    complete?: boolean;
    lowStock?: boolean;
    draft?: "valid" | "stale" | "none";
    highTask?: boolean;
    brand?: string;
    empty?: boolean;
  }): StudioState => {
    const seed = createSeed();
    const products: Product[] = opts.empty
      ? []
      : seed.products.map((p) => ({
          ...p,
          status: "ready",
          stock: opts.lowStock ? 0 : 999,
          description: opts.complete ? p.description || `${p.name} 的描述。` : p.description,
          seoTitle: opts.complete ? p.seoTitle || p.name : p.seoTitle,
        }));
    const draft = opts.draft ?? "valid";
    return {
      ...seed,
      products,
      site: {
        ...seed.site,
        brand: opts.brand ?? seed.site.brand,
        generated: draft !== "none",
        productIds: draft === "stale" ? ["missing-product"] : products.map((p) => p.id),
      },
      tasks: seed.tasks.map((t, i) => ({
        ...t,
        state: opts.highTask && i === 0 ? "todo" : "done",
        priority: opts.highTask && i === 0 ? "high" : "normal",
      })),
    };
  };
  const loadInsight = async (page: Page, state: StudioState) => {
    await page.addInitScript(
      ([key, value]) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      },
      ["businesshub-studio:v1", JSON.stringify(state)] as const,
    );
    await page.goto("/");
    await settle(page);
  };
  const h1 = (page: Page, name: string) =>
    page.getByRole("heading", { level: 1, name, exact: true });

  for (const c of [
    { branch: "products", state: { complete: false }, label: "前往商品目录", heading: "商品" },
    { branch: "automations", state: { complete: true, lowStock: true }, label: "前往运营自动化", heading: "运营自动化" },
    { branch: "site (stale draft)", state: { complete: true, draft: "stale" as const }, label: "前往站点生成页", heading: "生成你的品牌站点" },
    { branch: "site (no draft)", state: { complete: true, draft: "none" as const }, label: "前往站点生成页", heading: "生成你的品牌站点" },
    { branch: "tasks", state: { complete: true, highTask: true }, label: "前往任务看板", heading: "任务" },
  ]) {
    test(`insight button → ${c.branch}: named ${c.label}, click navigates`, async ({ page }) => {
      await loadInsight(page, insightState(c.state));
      const insight = page.locator(".insight-box > button");
      await expect(insight).toHaveCount(1);
      await expect(insight).toHaveAccessibleName(c.label);
      await insight.click();
      await expect(h1(page, c.heading)).toBeVisible();
    });
  }

  test("insight button: dynamic .breadcrumb-ws-btn name collision stays scoped", async ({ page }) => {
    await loadInsight(page, insightState({ complete: false, brand: "前往商品目录" }));
    await expect(page.locator(".breadcrumb-ws-btn")).toHaveAccessibleName("前往商品目录");
    await expect(page.getByRole("button", { name: "前往商品目录", exact: true })).toHaveCount(2);
    const insight = page.locator(".insight-box > button");
    await expect(insight).toHaveCount(1);
    await expect(insight).toHaveAccessibleName("前往商品目录");
    await insight.click();
    await expect(h1(page, "商品")).toBeVisible();
  });

  for (const c of [
    { name: "products: []", state: { empty: true } },
    { name: "all checks healthy", state: { complete: true } },
  ]) {
    test(`insight button: none rendered when suggestion is null (${c.name})`, async ({ page }) => {
      await loadInsight(page, insightState(c.state));
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await expect(page.locator(".insight-box > button")).toHaveCount(0);
    });
  }

  test("site export and release restore modals: Escape and focus return", async ({
    page,
  }) => {
    // Ready site with two local snapshots (same fixture shape as static-export.spec.ts).
    const seed = createSeed();
    const products: Product[] = seed.products.map((p) => ({
      ...p,
      status: "ready",
      description: p.description || `${p.name} 的描述。`,
      seoTitle: p.seoTitle || p.name,
    }));
    const site = {
      ...seed.site,
      generated: true,
      productIds: products.map((p) => p.id),
    };
    const release = (version: number): Release => ({
      id: `rel-${version}`,
      version,
      createdAt: "2026-11-23T00:00:00.000Z",
      site,
      products,
    });
    const state: StudioState = {
      ...seed,
      products,
      site,
      releases: [release(1), release(2)],
    };
    await page.addInitScript(
      ([key, value]) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      },
      ["businesshub-studio:v1", JSON.stringify(state)] as const,
    );
    await page.goto("/");
    await openView(page, "站点生成");
    await escapeRoundTrip(
      page,
      page.getByTestId("export-static-site"),
      page.getByTestId("export-summary-modal"),
      undefined,
      "导出静态站点",
    );
    await escapeRoundTrip(
      page,
      page.getByRole("button", { name: /^恢复版本 #/ }).first(),
      page.getByTestId("release-restore-confirm"),
    );
    // Dirty draft: export and restore now open their unsaved-changes dialogs.
    await page.getByLabel("主标题", { exact: true }).fill("未保存的新标题");
    await escapeRoundTrip(
      page,
      page.getByTestId("export-static-site"),
      page.getByTestId("export-unsaved-prompt"),
      undefined,
      "先保存草稿",
    );
    await escapeRoundTrip(
      page,
      page.getByRole("button", { name: /^恢复版本 #/ }).first(),
      page.getByTestId("restore-unsaved-modal"),
    );
    await expect(page.getByLabel("主标题", { exact: true })).toHaveValue(
      "未保存的新标题",
    );
  });

  test("storage-blocked alertdialog is named by its heading", async ({
    page,
  }) => {
    const seed = createSeed();
    const broken = { ...seed, site: { ...seed.site, brand: "" } };
    await page.addInitScript(
      ([key, value]) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      },
      ["businesshub-studio:v1", JSON.stringify(broken)] as const,
    );
    await page.goto("/");
    const dialog = page.getByRole("alertdialog", { name: "数据读取异常" });
    await expect(dialog).toBeVisible();
    await expectNamedByHeading(dialog, "数据读取异常");
  });

  test("help center modal: Tab / Shift+Tab stay inside, Escape returns to 帮助中心", async ({
    page,
  }) => {
    await page.goto("/");
    await settle(page);
    for (const nav of ["总览", /商品/]) {
      await openView(page, nav);
      const opener = page.getByRole("button", { name: "帮助中心" });
      const help = page.getByTestId("help-center-modal");
      const close = help.getByRole("button", { name: "关闭帮助指南" });
      await opener.click();
      await expect(help).toBeVisible();
      await expect(close).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await focusInside(page, help);
      await expect
        .poll(
          () =>
            help.evaluate((el) => {
              const items = [
                ...el.querySelectorAll<HTMLElement>(
                  'button:not([disabled]), [href], input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
                ),
              ].filter((n) => n.getClientRects().length > 0);
              return items[items.length - 1] === document.activeElement;
            }),
          { message: "Shift+Tab wraps to the last control inside the modal" },
        )
        .toBe(true);
      await page.keyboard.press("Tab");
      await expect(close).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(help).toHaveCount(0);
      await expect(opener).toBeFocused();
    }
  });

  test("stacked modals: one Escape closes one layer, focus returns per layer", async ({
    page,
  }) => {
    await page.goto("/");
    await settle(page);
    const opener = page.getByRole("button", { name: "重置演示数据" });
    await opener.click();
    const reset = page.getByRole("dialog", { name: "重置演示数据" });
    const confirm = reset.getByRole("button", { name: "确认重置" });
    await expect(confirm).toBeFocused();
    await page.keyboard.press("Control+k");
    const search = page.getByTestId("global-search-modal");
    await expect(search).toBeVisible();
    await focusInside(page, search);
    await page.keyboard.press("Escape");
    await expect(search).toHaveCount(0);
    await expect(reset).toBeVisible();
    await expect(confirm).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(reset).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test("stacked modals over feature dialogs: one Escape per layer, focus stays inside", async ({
    page,
  }) => {
    // Ready site (same fixture shape as the builder test above) so 导出静态站点 can open.
    const seed = createSeed();
    const products: Product[] = seed.products.map((p) => ({
      ...p,
      status: "ready",
      description: p.description || `${p.name} 的描述。`,
      seoTitle: p.seoTitle || p.name,
    }));
    const site = { ...seed.site, generated: true, productIds: products.map((p) => p.id) };
    const rel: Release = { id: "rel-1", version: 1, createdAt: "2026-11-23T00:00:00.000Z", site, products };
    const state: StudioState = { ...seed, products, site, releases: [rel] };
    await page.addInitScript(
      ([key, value]) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      },
      ["businesshub-studio:v1", JSON.stringify(state)] as const,
    );
    await page.goto("/");
    await settle(page);
    const search = page.getByTestId("global-search-modal");

    // Round 4: Ctrl+K stacked over features.tsx dialogs (not inert). Escape #1 is
    // pressed from inside the search and again after blurring to document.body.
    const cases: { nav: string | RegExp; opener: Locator; lower: Locator; dirty?: boolean }[] = [
      {
        nav: /商品/,
        opener: page.getByRole("button", { name: "新增商品", exact: true }),
        lower: page.getByRole("dialog", { name: "商品编辑" }),
      },
      {
        nav: "站点生成",
        opener: page.locator(".builder-footer").getByRole("button", { name: "发布前检查" }),
        lower: page.getByRole("dialog", { name: "发布检查" }),
      },
      {
        nav: "站点生成",
        opener: page.getByTestId("export-static-site"),
        lower: page.getByTestId("export-summary-modal"),
      },
      {
        nav: "站点生成",
        opener: page.getByTestId("export-static-site"),
        lower: page.getByTestId("export-unsaved-prompt"),
        dirty: true,
      },
    ];
    for (const c of cases) {
      for (const blur of [false, true]) {
        const tag = String(c.nav) + (blur ? " (blurred)" : "");
        await openView(page, c.nav);
        // Export on a dirty draft opens 先保存草稿 (export-unsaved-prompt).
        if (c.dirty) await page.getByLabel("主标题", { exact: true }).fill("未保存的新标题");
        await c.opener.click();
        await expect(c.lower, tag).toBeVisible();
        await focusInside(page, c.lower);
        await page.keyboard.press("Control+k");
        await expect(search, tag).toBeVisible();
        await focusInside(page, search);
        if (blur) await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.keyboard.press("Escape");
        await expect(search, tag).toHaveCount(0);
        await expect(c.lower, tag + ": Escape #1 keeps the lower dialog").toBeVisible();
        await focusInside(page, c.lower);
        await page.keyboard.press("Escape");
        await expect(c.lower, tag + ": Escape #2 closes the lower dialog").toHaveCount(0);
        await expect(c.opener, tag + ": focus back on the opener").toBeFocused();
      }
    }
  });
});
