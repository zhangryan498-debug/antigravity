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
// WS1 slice 11b (VS-COPY-05): the two P1-4 failure paths render the
// three-part copy from impl/slice-11-copy/copy.md (EC6A43BF...BDAF) byte for
// byte. Expected strings are spelled out here on purpose (no app import), so
// this spec loads on a1f44370 and fails there only on rendered text.
//
// Real client endpoints (src/domain/cloudClient.ts):
//   GET  /api/v1/health
//   POST /api/v1/auth/demo-session
//   POST /api/v1/tenants/{id}/suggestions/generate

const OUT = process.env.WS1_SCREENS_DIR;
const DEMO = "**/api/v1/auth/demo-session";
const GENERATE = "**/api/v1/tenants/*/suggestions/generate";
const BUDGET = "**/api/v1/tenants/*/ai-budget";

// --- VS-COPY-05 expected copy (copy.md §1.1 / §1.2 / §5.1) -----------------
type Field = "description" | "seoTitle";
const FIELDS: Field[] = ["description", "seoTitle"];
const PLACE_A: Record<string, [string, string, string]> = {
  A1: ["结果未确认", "与云端服务连接中断，已填表单内容未变", "请前往云端页候选建议审核队列核对，或手动编辑"],
  A2: ["未生成", "云端租户会话已过期或失效，已填表单内容未变", "请前往云端页重新连接租户会话，或直接编辑表单"],
  A3: ["未生成", "当前账号无此租户的生成权限，已填表单内容未变", "请在云端页切换有权限的成员账号，或手动编辑"],
  A4: ["未生成", "租户成本熔断已开启并暂停生成，已填表单内容未变", "请租户管理员在云端页关闭熔断，或手动编辑"],
  A5: ["未生成", "租户今日模型预算已达上限，已填表单内容未变", "请联系管理员核对预算，明日再试或手动编辑"],
  A6: ["未生成", "当前服务端未配置可用模型通道，已填表单内容未变", "请联系管理员配置模型通道，或手动编辑"],
  A7: ["未生成", "该商品未同步至云端或已归档，已填表单内容未变", "请先确保未归档并在云端页同步，或手动编辑"],
  A8: ["未生成", "服务端未能处理生成所需数据，已填表单内容未变", "请手动编辑该字段，或联系管理员排查请求异常"],
  A8b: ["未生成", "服务端拒绝本次生成请求，已填表单内容未变", "请核对云端会话状态，或手动编辑该字段"],
  A9a: ["未生成", "当前生成请求过于频繁，已填表单内容未变", "请稍候重试，或手动编辑该字段"],
  "A9b-1": ["未生成", "模型服务响应异常，已填表单内容未变", "请联系管理员检查模型服务，或手动编辑该字段"],
  "A9b-2": ["未生成", "模型服务响应异常或超时，已填表单内容未变", "请稍后重试，或手动编辑该字段"],
  A9c: ["结果未确认", "云端服务响应异常，已填表单内容未变", "请前往云端页候选建议审核队列核对，或手动编辑"],
  A10: ["结果未确认", "响应结果读取异常，已填表单内容未变", "请前往云端页候选建议审核队列核对，或手动编辑"],
};
function placeA(id: string, field: Field): string {
  const [outcome, part2, part3] = PLACE_A[id];
  const label = field === "description" ? "详情描述建议" : "SEO 标题建议";
  return `${label}${outcome}，${part2}。${part3}。`;
}
const PLACE_B: Record<string, string> = {
  B1: "连接演示租户未完成，无法连接云端服务，当前仍为本地模式且本地数据未变。请检查服务连接后重试，或继续本地模式。",
  B2: "连接演示租户未完成，生产环境已禁用演示会话，仍为本地模式且本地数据未变。请登录或注册账号，或继续本地模式。",
  B3: "连接演示租户未完成，连接请求过于频繁，当前仍为本地模式且本地数据未变。请稍候重新连接，或继续使用本地模式。",
  B4a: "连接演示租户未完成，会话失效未能读取工作区，当前仍为本地模式且本地数据未变。请重新点击连接，或登录商家账号。",
  B4b: "连接演示租户未完成，无权读取工作区，当前仍为本地模式且本地数据未变。请登录有权限的商家账号，或继续本地模式。",
  B4c: "连接演示租户未完成，服务端工作区未通过校验，仍为本地模式且本地数据未变。请登录其他账号，或继续本地模式。",
  B4d: "连接演示租户未完成，服务端拒绝本次连接请求，仍为本地模式且本地数据未变。请登录商家账号，或继续使用本地模式。",
  B5: "连接演示租户未完成，云端服务响应异常，当前仍为本地模式且本地数据未变。请稍后重试，或继续在本地模式编辑。",
  B6: "演示租户连接状态未确认，本地商品数据未被替换。请查看当前租户，再决定是否重新连接。",
};
const banner = (id: string) => `操作提示： ${PLACE_B[id]}`;
const INLINE_ALERT = '.form-modal form > p[role="alert"]';

// One mocked server outcome. `abort` = network failure; `text` = non-JSON body.
type Reply =
  | { abort: true }
  | { status: number; json?: unknown; text?: string };
const err = (status: number, code: string, message: string, retryable?: boolean): Reply => ({
  status,
  json: { error: retryable === undefined ? { code, message } : { code, message, retryable } },
});
const SUMMARY_500: Reply = { status: 500, json: { error: { message: "仅摘要错误" } } };
const E2E_500: Reply = { status: 500, json: { error: { code: "E2E", message: "生成候选文案失败" } } };
const TEXT_500: Reply = { status: 500, text: "Internal Server Error" };

async function fulfillReply(route: Route, reply: Reply) {
  if ("abort" in reply) return route.abort("failed");
  if (reply.text !== undefined) {
    return route.fulfill({ status: reply.status, contentType: "text/plain", body: reply.text });
  }
  return route.fulfill({
    status: reply.status,
    contentType: "application/json",
    body: JSON.stringify(reply.json ?? {}),
  });
}

// Rows ordered so that rows sharing a string are never adjacent.
const PLACE_A_ROWS: Array<[string, Reply]> = [
  ["A1", { abort: true }],
  ["A2", err(401, "SESSION_EXPIRED", "登录会话无效或已过期")],
  ["A3", err(403, "PERMISSION_DENIED", "权限不足")],
  ["A4", err(429, "AI_CIRCUIT_OPEN", "当前租户已开启 AI 成本熔断开关")],
  ["A5", err(429, "BUDGET_EXCEEDED", "已达到租户今日 AI 成本上限")],
  ["A6", err(400, "PROVIDER_NOT_CONFIGURED", "当前服务端未配置任何可用的大模型密钥", false)],
  ["A7", err(404, "TARGET_NOT_FOUND", "找不到目标活跃商品", false)],
  ["A8", err(422, "VALIDATION_FAILED", "字段格式校验未通过")],
  ["A8b", { status: 429, text: "Too Many Requests" }],
  ["A9a", err(429, "RATE_LIMITED", "请求过于频繁")],
  ["A9b-1", err(502, "PROVIDER_HTTP_ERROR", "OpenAI 接口返回异常状态（HTTP 401）", false)],
  ["A9b-2", err(504, "PROVIDER_TIMEOUT", "模型服务请求超时", true)],
  ["A9b-1", err(502, "PROVIDER_BODY_TOO_LARGE", "模型响应体过大")],
  ["A9b-2", err(502, "OUTPUT_SCHEMA_INVALID", "模型输出结构不合法", true)],
  ["A9c", E2E_500],
  ["A10", { status: 200, json: {} }],
  ["A9c", SUMMARY_500],
  ["A8b", err(429, "RATE_LIMITED", "请求过于频繁", false)],
  ["A9c", TEXT_500],
];

const PLACE_B_ROWS: Array<[string, Reply]> = [
  ["B1", { abort: true }],
  ["B2", err(403, "DEMO_SESSION_DISABLED", "生产环境已禁用公开演示会话")],
  ["B3", err(429, "RATE_LIMITED", "请求过于频繁")],
  ["B4a", err(401, "SESSION_EXPIRED", "登录会话无效或已过期")],
  ["B4b", err(403, "TENANT_ACCESS_DENIED", "拒绝访问")],
  ["B4c", err(422, "VALIDATION_FAILED", "字段格式校验未通过")],
  ["B4d", { status: 429, text: "Too Many Requests" }],
  ["B5", E2E_500],
  ["B6", { status: 200, json: {} }],
  ["B5", SUMMARY_500],
  ["B4d", err(429, "RATE_LIMITED", "请求过于频繁", false)],
  ["B5", TEXT_500],
];

async function shot(page: Page, name: string) {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, name), fullPage: false });
}

type FailKind = "fail" | "failSummary" | "failText";
type Gate = {
  count: () => number;
  waitForHit: () => Promise<void>;
  release: (how: "continue" | "ok" | FailKind, body?: unknown) => Promise<void>;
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
        else if (how === "failText") await fulfillReply(r, TEXT_500);
        else if (how === "failSummary") await fulfillReply(r, SUMMARY_500);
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

/** Routes POSTs on `pattern` to whatever `next` is set to; counts hits. */
async function scriptedRoute(page: Page, pattern: string) {
  const state = { hits: 0, next: null as Reply | null };
  await page.route(pattern, async (route) => {
    if (route.request().method() !== "POST" || !state.next) return route.fallback();
    state.hits += 1;
    await fulfillReply(route, state.next);
  });
  return state;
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

async function openProductEditor(page: Page) {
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
}

test.describe("WS1 P1-4 async feedback", () => {
  test("inline AI suggestion: both buttons busy, fixed width, skeleton, single request, settle on 200 and 500", async ({
    page,
  }) => {
    await page.goto("/");
    await connectDemo(page);
    await openProductEditor(page);

    const buttons = page.locator(".inline-ai-actions button");
    const idleNames = ["生成详情描述建议", "生成 SEO 标题建议"];

    for (const index of [0, 1]) {
      const trigger = buttons.nth(index);
      const other = buttons.nth(1 - index);
      await expect(trigger).toHaveAccessibleName(idleNames[index]);
      const idleWidth = await width(trigger);

      // Slice 11b: summary-only JSON 500 and non-JSON 500 settle like the
      // E2E-coded 500 and render A9c byte for byte.
      for (const outcome of ["ok", "fail", "failSummary", "failText"] as const) {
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
        if (outcome !== "ok") {
          await expect(page.getByRole("alert").first()).toBeVisible();
          await expect(page.locator(INLINE_ALERT)).toHaveText(
            placeA("A9c", FIELDS[index]),
          );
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

    // Demo connect: failure paths first, then real success.
    const demo = page.locator(".cloud-auth-card .card-heading button");
    await expect(demo).toHaveAccessibleName("一键连接本地演示租户");
    const idleWidth = await width(demo);
    for (const outcome of ["fail", "failSummary", "failText", "continue"] as const) {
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
      if (outcome !== "continue") {
        const errorBanner = page.getByTestId("cloud-error-banner");
        await expect(errorBanner).toHaveAttribute("role", "alert");
        await expect(errorBanner).toHaveText(banner("B5"));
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

  // Slice 11b: all 37 VS-COPY-05 strings, rendered in the browser DOM.
  test("VS-COPY-05 Place A: 14 rows x 2 fields render byte for byte in the inline alert (A9b split, named vs bare 4xx)", async ({
    page,
  }) => {
    const ids = new Set(PLACE_A_ROWS.map(([id]) => id));
    expect(ids.size).toBe(14);
    const route = await scriptedRoute(page, GENERATE);
    await page.goto("/");
    await connectDemo(page);
    await openProductEditor(page);
    const buttons = page.locator(".inline-ai-actions button");
    const alert = page.locator(INLINE_ALERT);
    const rendered = new Set<string>();

    for (const [index, field] of FIELDS.entries()) {
      const trigger = buttons.nth(index);
      for (const [id, reply] of PLACE_A_ROWS) {
        const before = route.hits;
        route.next = reply;
        await expect(trigger).toBeEnabled();
        await trigger.click();
        await expect.poll(() => route.hits).toBe(before + 1);
        await expect(trigger).not.toHaveAttribute("aria-busy", "true");
        await expect(alert, `${id} / ${field}`).toHaveText(placeA(id, field));
        await expect(alert).toHaveAttribute("role", "alert");
        rendered.add(placeA(id, field));
        if (id === "A9c" && field === "description" && reply === E2E_500) {
          await shot(page, "slice-11b-inline-error-a9c.png");
        }
        if (id === "A9b-1" && field === "seoTitle" && reply === PLACE_A_ROWS[10][1]) {
          await shot(page, "slice-11b-inline-error-a9b1.png");
        }
      }
    }
    route.next = null;
    expect(rendered.size).toBe(28);
  });

  test("VS-COPY-05 Place B: 9 rows render byte for byte in the demo-connect error banner", async ({
    page,
  }) => {
    const ids = new Set(PLACE_B_ROWS.map(([id]) => id));
    expect(ids.size).toBe(9);
    const route = await scriptedRoute(page, DEMO);
    await page.goto("/");
    await openCloud(page);
    const demo = page.locator(".cloud-auth-card .card-heading button");
    const errorBanner = page.getByTestId("cloud-error-banner");
    const rendered = new Set<string>();

    for (const [id, reply] of PLACE_B_ROWS) {
      const before = route.hits;
      route.next = reply;
      await expect(demo).toBeEnabled();
      await demo.click();
      await expect.poll(() => route.hits).toBe(before + 1);
      await expect(demo).not.toHaveAttribute("aria-busy", "true");
      await expect(errorBanner, id).toHaveText(banner(id));
      await expect(errorBanner).toHaveAttribute("role", "alert");
      // Still local mode: the auth card stays mounted after every failure.
      await expect(page.locator(".cloud-auth-card")).toHaveCount(1);
      rendered.add(banner(id));
      if (id === "B5" && reply === E2E_500) await shot(page, "slice-11b-demo-connect-error-b5.png");
      if (id === "B6") await shot(page, "slice-11b-demo-connect-error-b6.png");
    }
    route.next = null;
    expect(rendered.size).toBe(9);
    expect(28 + rendered.size).toBe(37);
  });

  test("VS-COPY-05 Place B: B6 when a real demo session's workspace reply omits tenant (no render crash)", async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    page.on("pageerror", (e) => pageErrors.push(e));
    // Real POST /demo-session (200, valid token + tenant id); only the
    // follow-up GET workspace is answered 200 JSON with `tenant` removed.
    const WORKSPACE = "**/api/v1/tenants/*/workspace";
    let workspaceHits = 0;
    await page.route(WORKSPACE, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      workspaceHits += 1;
      const real = await route.fetch();
      const body = (await real.json()) as Record<string, unknown>;
      delete body.tenant;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    });
    await page.goto("/");
    await openCloud(page);
    const demo = page.locator(".cloud-auth-card .card-heading button");
    const errorBanner = page.getByTestId("cloud-error-banner");
    await expect(demo).toBeEnabled();
    await demo.click();
    await expect.poll(() => workspaceHits).toBeGreaterThanOrEqual(1);
    await expect(errorBanner).toHaveText(
      // Since main U-13, fetchWorkspace rejects a tenant-less reply (WorkspaceRejectedError) before B6, so WS1 shows B4c.
      "操作提示： 连接演示租户未完成，服务端工作区未通过校验，仍为本地模式且本地数据未变。请登录其他账号，或继续本地模式。",
    );
    await expect(errorBanner).toHaveAttribute("role", "alert");
    expect(await page.locator("#root > *").count()).toBeGreaterThanOrEqual(1);
    await expect(page.locator(".cloud-auth-card")).toHaveCount(1);
    expect(pageErrors).toHaveLength(0);
    await shot(page, "slice-11b-demo-connect-error-b6-missing-tenant.png");

    // Still interactive: leave and return, then connect for real.
    await page
      .getByRole("navigation", { name: "主导航" })
      .getByRole("button", { name: /商品/ })
      .click();
    await openCloud(page);
    await expect(page.locator(".cloud-auth-card")).toHaveCount(1);
    await page.unroute(WORKSPACE);
    await expect(demo).toBeEnabled();
    await demo.click();
    await expect(page.locator(".demo-banner")).toContainText("双轨云端模式");
    await expect(page.locator(".cloud-auth-card")).toHaveCount(0);
    expect(pageErrors).toHaveLength(0);
  });
});
