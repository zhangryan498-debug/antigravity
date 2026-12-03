import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  expect,
  test,
  type Locator,
  type Page,
  type Route,
} from "@playwright/test";

// WS1 slice 11 (P1-4 async feedback; VS-MOTION-03/04, VS-A11Y-02/04,
// VS-COLOR-01). Every async trigger exposes aria-busy="true" + disabled while
// its request is pending, keeps a fixed width across the idle/busy label
// swap, fires at most one request for back-to-back synchronous clicks, and
// shows a pure-CSS [data-skeleton] (aria-hidden) inside an aria-busy region
// that is removed on both success and failure. Skeleton fills keep >= 3:1
// contrast at every keyframe and under prefers-reduced-motion: reduce.
// Option A: zero new visible text.
//
// Real client endpoints (src/domain/cloudClient.ts):
//   GET  /api/v1/health
//   POST /api/v1/auth/demo-session
//   POST /api/v1/tenants/{id}/suggestions/generate

const OUT = process.env.WS1_SCREENS_DIR;
const DEMO = "**/api/v1/auth/demo-session";
const GENERATE = "**/api/v1/tenants/*/suggestions/generate";
const BUDGET = "**/api/v1/tenants/*/ai-budget";

async function shot(page: Page, name: string) {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, name), fullPage: false });
}

type Gate = {
  count: () => number;
  waitForHit: () => Promise<void>;
  release: (how: "continue" | "ok" | "fail", body?: unknown) => Promise<void>;
};

/** Holds every matching request open until release() is called. */
async function holdRoute(
  page: Page,
  pattern: string,
  method: string,
): Promise<Gate> {
  const pending: Route[] = [];
  let hits = 0;
  let released = false;
  let notify: (() => void) | null = null;
  await page.route(pattern, async (route) => {
    if (released || route.request().method() !== method) return route.fallback();
    hits += 1;
    pending.push(route);
    notify?.();
  });
  return {
    count: () => hits,
    waitForHit: () =>
      hits > 0
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            notify = resolve;
          }),
    release: async (how, body) => {
      // Later matches fall through to the network; held routes settle below.
      released = true;
      while (pending.length) {
        const r = pending.shift()!;
        if (how === "continue") await r.continue();
        else
          await r.fulfill({
            status: how === "ok" ? 200 : 500,
            contentType: "application/json",
            body: JSON.stringify(
              body ?? { error: { code: "E2E", message: "生成候选文案失败" } },
            ),
          });
      }
    },
  };
}

/** Two synchronous clicks in one task, before React can re-render. */
async function doubleClickSync(button: Locator) {
  await button.evaluate((el) => {
    (el as HTMLButtonElement).click();
    (el as HTMLButtonElement).click();
  });
}

async function width(button: Locator) {
  const box = await button.boundingBox();
  expect(box).not.toBeNull();
  return box!.width;
}

/** Min contrast of a [data-skeleton] fill vs its nearest opaque ancestor. */
async function skeletonContrast(
  skeleton: Locator,
  sampleKeyframes: boolean,
): Promise<{ min: number; animations: number; animationName: string }> {
  return skeleton.evaluate((el, sample) => {
    const parse = (c: string) => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    };
    const lin = (v: number) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    const lum = (c: { r: number; g: number; b: number }) =>
      0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
    let bg = { r: 255, g: 255, b: 255, a: 1 };
    let node = el.parentElement;
    while (node) {
      const c = parse(getComputedStyle(node).backgroundColor);
      if (c && c.a >= 1) {
        bg = c;
        break;
      }
      node = node.parentElement;
    }
    const ratio = () => {
      const fg = parse(getComputedStyle(el).backgroundColor);
      if (!fg || fg.a < 1) return 0;
      const opacity = Number(getComputedStyle(el).opacity);
      if (opacity < 1) return 0;
      const a = lum(fg);
      const b = lum(bg);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };
    const anims = el.getAnimations();
    let min = ratio();
    if (sample) {
      for (const anim of anims) {
        const d = Number(anim.effect?.getComputedTiming().duration ?? 0);
        anim.pause();
        for (const f of [0, 0.25, 0.5, 0.75, 0.999]) {
          anim.currentTime = f * d;
          min = Math.min(min, ratio());
        }
      }
    }
    return {
      min,
      animations: anims.length,
      animationName: getComputedStyle(el).animationName,
    };
  }, sampleKeyframes);
}

async function openCloud(page: Page) {
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: "云端与 AI" })
    .click();
}

async function connectDemo(page: Page) {
  await openCloud(page);
  await page.getByRole("button", { name: "一键连接本地演示租户" }).click();
  await expect(page.locator(".demo-banner")).toContainText("双轨云端模式");
}

test.describe("WS1 P1-4 async feedback", () => {
  test("inline AI suggestion: both buttons busy, fixed width, skeleton, single request, settle on 200 and 500", async ({
    page,
  }) => {
    await page.goto("/");
    await connectDemo(page);
    await page
      .getByRole("navigation", { name: "主导航" })
      .getByRole("button", { name: /商品/ })
      .click();
    await page.getByRole("button", { name: /^编辑 / }).first().click();
    // The modal card enters with toast-in (fill-mode both, scale .98 on frame
    // 0); measure idle widths only after that entry animation has finished.
    await page
      .locator(".form-modal > .card")
      .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));

    const buttons = page.locator(".inline-ai-actions button");
    const idleNames = ["生成详情描述建议", "生成 SEO 标题建议"];

    for (const index of [0, 1]) {
      const trigger = buttons.nth(index);
      const other = buttons.nth(1 - index);
      await expect(trigger).toHaveAccessibleName(idleNames[index]);
      const idleWidth = await width(trigger);

      for (const outcome of ["ok", "fail"] as const) {
        const gate = await holdRoute(page, GENERATE, "POST");
        await doubleClickSync(trigger);
        await gate.waitForHit();

        await expect(trigger).toHaveAttribute("aria-busy", "true");
        await expect(trigger).toBeDisabled();
        await expect(trigger).toHaveAccessibleName("生成中…");
        await expect(other).not.toHaveAttribute("aria-busy", "true");
        expect(Math.abs((await width(trigger)) - idleWidth)).toBeLessThanOrEqual(1);
        const skeleton = page.locator(
          '.inline-ai-bar [aria-busy="true"] [data-skeleton][aria-hidden="true"]',
        );
        await expect(skeleton.first()).toBeVisible();
        expect((await skeletonContrast(skeleton.first(), false)).min).toBeGreaterThanOrEqual(3);
        await page.waitForTimeout(150);
        expect(gate.count()).toBe(1);
        if (index === 0 && outcome === "ok") {
          await shot(page, "slice-11-inline-ai-busy.png");
        }

        await gate.release(
          outcome,
          outcome === "ok"
            ? {
                suggestion: {
                  id: "s-e2e",
                  content: "E2E 候选描述",
                  generatedBy: "mock:editorial-local-v1",
                },
              }
            : undefined,
        );
        await expect(trigger).not.toHaveAttribute("aria-busy", "true");
        await expect(trigger).toBeEnabled();
        await expect(trigger).toHaveAccessibleName(idleNames[index]);
        await expect(page.locator(".inline-ai-bar [data-skeleton]")).toHaveCount(0);
        if (outcome === "fail") {
          await expect(page.getByRole("alert").first()).toBeVisible();
        }
      }
    }
  });

  test("cloud health load and demo connect: busy, skeleton, single request, settle on 200 and 500", async ({
    page,
  }) => {
    const health = await holdRoute(page, "**/api/v1/health", "GET");
    await page.goto("/");
    await openCloud(page);
    await health.waitForHit();

    const healthBusy = page.locator('.cloud-health-card [aria-busy="true"]');
    const healthSkeleton = healthBusy.locator('[data-skeleton][aria-hidden="true"]');
    await expect(healthSkeleton.first()).toBeVisible();
    // Reduced motion (config default): no oscillation, static >= 3:1 fill.
    const reduced = await skeletonContrast(healthSkeleton.first(), false);
    expect(reduced.animationName).toBe("none");
    expect(reduced.animations).toBe(0);
    expect(reduced.min).toBeGreaterThanOrEqual(3);
    // Full motion: oscillates, every sampled keyframe stays >= 3:1.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const moving = await skeletonContrast(healthSkeleton.first(), true);
    expect(moving.animations).toBeGreaterThan(0);
    expect(moving.min).toBeGreaterThanOrEqual(3);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await shot(page, "slice-11-health-skeleton.png");
    await health.release("continue");
    await expect(page.getByTestId("provider-card-mock")).toBeVisible();
    await expect(page.locator(".cloud-health-card [data-skeleton]")).toHaveCount(0);

    // Demo connect: failure path first, then real success.
    const demo = page.locator(".cloud-auth-card .card-heading button");
    await expect(demo).toHaveAccessibleName("一键连接本地演示租户");
    const idleWidth = await width(demo);
    for (const outcome of ["fail", "continue"] as const) {
      const gate = await holdRoute(page, DEMO, "POST");
      await doubleClickSync(demo);
      await gate.waitForHit();
      await expect(demo).toHaveAttribute("aria-busy", "true");
      await expect(demo).toBeDisabled();
      await expect(demo).toHaveAccessibleName("连接中…");
      expect(Math.abs((await width(demo)) - idleWidth)).toBeLessThanOrEqual(1);
      const authSkeleton = page.locator(
        '.cloud-auth-card [aria-busy="true"] [data-skeleton][aria-hidden="true"]',
      );
      await expect(authSkeleton.first()).toBeVisible();
      expect((await skeletonContrast(authSkeleton.first(), false)).min).toBeGreaterThanOrEqual(3);
      await page.waitForTimeout(150);
      expect(gate.count()).toBe(1);
      if (outcome === "fail") await shot(page, "slice-11-demo-connect-busy.png");
      await gate.release(outcome);
      if (outcome === "fail") {
        await expect(page.getByTestId("cloud-error-banner")).toHaveAttribute("role", "alert");
        await expect(demo).not.toHaveAttribute("aria-busy", "true");
        await expect(demo).toBeEnabled();
        await expect(demo).toHaveAccessibleName("一键连接本地演示租户");
        await expect(page.locator(".cloud-auth-card [data-skeleton]")).toHaveCount(0);
      } else {
        await expect(page.locator(".demo-banner")).toContainText("双轨云端模式");
        await expect(page.locator(".cloud-auth-card")).toHaveCount(0);
      }
    }
  });

  test("health load failure clears skeleton and keeps the muted note", async ({ page }) => {
    const health = await holdRoute(page, "**/api/v1/health", "GET");
    await page.goto("/");
    await openCloud(page);
    await health.waitForHit();
    await expect(
      page.locator('.cloud-health-card [aria-busy="true"] [data-skeleton]').first(),
    ).toBeVisible();
    await health.release("fail");
    await expect(page.locator(".cloud-health-card [data-skeleton]")).toHaveCount(0);
    await expect(page.locator(".cloud-health-card .cloud-muted-note")).toBeVisible();
  });

  test("cloud AI generate: busy trigger, queue skeleton, single request, settle on 500 and success", async ({
    page,
  }) => {
    await page.goto("/");
    await connectDemo(page);
    await page.getByLabel("选择大模型接口").selectOption("mock");
    const generate = page.locator(
      '[data-testid="ai-suggestion-workbench"] form button[type="submit"]',
    );
    await expect(generate).toHaveAccessibleName("生成文案建议");
    await expect(generate).toBeEnabled();
    const idleWidth = await width(generate);

    for (const outcome of ["fail", "continue"] as const) {
      const gate = await holdRoute(page, GENERATE, "POST");
      await doubleClickSync(generate);
      await gate.waitForHit();
      await expect(generate).toHaveAttribute("aria-busy", "true");
      await expect(generate).toBeDisabled();
      await expect(generate).toHaveAccessibleName("正在请求模型生成…");
      expect(Math.abs((await width(generate)) - idleWidth)).toBeLessThanOrEqual(1);
      const queueSkeleton = page.locator(
        '.suggestion-queue[aria-busy="true"] [data-skeleton][aria-hidden="true"]',
      );
      await expect(queueSkeleton.first()).toBeVisible();
      expect((await skeletonContrast(queueSkeleton.first(), false)).min).toBeGreaterThanOrEqual(3);
      await page.waitForTimeout(150);
      expect(gate.count()).toBe(1);
      if (outcome === "fail") await shot(page, "slice-11-queue-skeleton.png");
      await gate.release(outcome);
      if (outcome === "fail") {
        await expect(page.getByTestId("cloud-error-banner")).toHaveAttribute("role", "alert");
      }
      await expect(generate).not.toHaveAttribute("aria-busy", "true");
      await expect(generate).toBeEnabled();
      await expect(generate).toHaveAccessibleName("生成文案建议");
      await expect(page.locator(".suggestion-queue [data-skeleton]")).toHaveCount(0);
    }
  });

  // Round 2, Item 1: every claimBusy-serialized control is disabled while any
  // busy key is held, so a pending AI generation blocks the budget toggle.
  test("serialized controls: budget toggle disabled while AI generation is pending, single PATCH after release", async ({
    page,
  }) => {
    // Suite isolation: the PATCH never reaches the shared E2E demo tenant, so
    // aiCircuitOpen stays false for every later spec.
    let patches = 0;
    await page.route(BUDGET, async (route) => {
      if (route.request().method() !== "PATCH") return route.fallback();
      patches += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ tenant: {} }),
      });
    });
    await page.goto("/");
    await connectDemo(page);
    await page.getByLabel("选择大模型接口").selectOption("mock");
    const generate = page.locator(
      '[data-testid="ai-suggestion-workbench"] form button[type="submit"]',
    );
    const toggle = page
      .getByTestId("ai-budget-box")
      .getByRole("button", { name: "开启 AI 成本熔断" });
    await expect(generate).toBeEnabled();
    await expect(toggle).toBeEnabled();

    const gate = await holdRoute(page, GENERATE, "POST");
    await generate.click();
    await gate.waitForHit();
    await expect(generate).toHaveAttribute("aria-busy", "true");
    await expect(toggle).toBeDisabled();
    await expect(toggle).not.toHaveAttribute("aria-busy", "true");
    await toggle.evaluate((el) => (el as HTMLButtonElement).click());
    await page.waitForTimeout(150);
    expect(patches).toBe(0);

    await gate.release("continue");
    await expect(generate).not.toHaveAttribute("aria-busy", "true");
    await expect(toggle).toBeEnabled();
    await toggle.click();
    await expect.poll(() => patches).toBe(1);
    await expect(toggle).not.toHaveAttribute("aria-busy", "true");
    await expect(toggle).toBeEnabled();
    await page.waitForTimeout(150);
    expect(patches).toBe(1);
  });

  // Round 2, Item 2: manual health refresh keeps the prior provider cards and
  // shows a skeleton inside a persistent aria-busy result region.
  test("manual health refresh: busy region, skeleton over prior cards, settle on 200 and 500", async ({
    page,
  }) => {
    const initial = page.waitForResponse(
      (r) => r.url().includes("/api/v1/health") && r.request().method() === "GET",
    );
    await page.goto("/");
    await openCloud(page);
    expect((await initial).status()).toBe(200);
    const card = page.locator(".cloud-health-card");
    const region = card.locator(".cloud-health-result");
    const mock = page.getByTestId("provider-card-mock");
    await expect(mock).toBeVisible();
    await expect(card.locator('[aria-busy="true"]')).toHaveCount(0);
    await expect(card.locator("[data-skeleton]")).toHaveCount(0);
    const refresh = page.getByRole("button", { name: "刷新服务状态" });

    for (const outcome of ["continue", "fail"] as const) {
      const gate = await holdRoute(page, "**/api/v1/health", "GET");
      await refresh.click();
      await gate.waitForHit();
      await expect(refresh).toHaveAttribute("aria-busy", "true");
      await expect(refresh).toBeDisabled();
      await expect(region).toHaveAttribute("aria-busy", "true");
      await expect(
        region.locator('[data-skeleton][aria-hidden="true"]').first(),
      ).toBeVisible();
      await expect(mock).toBeVisible();
      if (outcome === "continue") await shot(page, "slice-11-health-refresh.png");
      await gate.release(outcome);
      await expect(card.locator('[aria-busy="true"]')).toHaveCount(0);
      await expect(card.locator("[data-skeleton]")).toHaveCount(0);
      if (outcome === "continue") await expect(mock).toBeVisible();
      else await expect(card.locator(".cloud-muted-note")).toBeVisible();
    }
  });
});
