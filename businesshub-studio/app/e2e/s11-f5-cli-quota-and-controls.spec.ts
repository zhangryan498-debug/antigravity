import { expect, test, type Page } from "@playwright/test";
import { cliCatalog } from "../../local-worker/cliCatalog";
import { decodeSessionContext, parseLimits, SESSION_CONTEXT_HEADER } from "../../local-worker/cliContract";
import { bridgeCopy } from "../src/domain/cliQuota";

const code = (page: Page) => page.getByLabel("One-time pairing code");
const local = (page: Page) => page.getByRole("checkbox", { name: "Local CLI" });
const submit = (page: Page) => page.getByRole("button", { name: "生成文案建议" });
const model = (page: Page) => page.getByLabel("CLI model (this invocation only)");
const effort = (page: Page) => page.getByLabel("Reasoning effort (this invocation only)");

async function setup(page: Page, supported = true, member = false) {
  const external: string[] = [];
  const cloud: string[] = [];
  const reads: string[] = [];
  const invokes: Record<string, unknown>[] = [];
  const stub = { status: 200, health: 200, invokes, reads, cloud, external };
  await page.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.hostname !== "127.0.0.1") {
      external.push(url.hostname);
      return route.abort();
    }
    if (url.port === "4181") {
      const json = (body: unknown, status = 200) => route.fulfill({ status, json: body,
        headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" } });
      if (req.method() === "OPTIONS") return json({});
      const denied = { ok: false, error: { code: "ACCESS_DENIED" } };
      switch (url.pathname) {
        case "/health":
          return stub.health !== 200 ? json(denied, stub.health) : json({
            ok: true, paired: true, transport: "loopback_http", hostFamily: "ipv4",
            protocolVersion: "q13c-r5", limits: parseLimits(),
          });
        case "/pair": {
          const ctx = decodeSessionContext(await req.headerValue(SESSION_CONTEXT_HEADER) ?? undefined, "/pair");
          return json({ ok: true, pairingId: "B".repeat(42) + "A", token: "A".repeat(43),
            bindingEpoch: ctx.sessionEpoch, localAccountId: "A".repeat(22), holder: false,
            expiresAt: new Date(Date.now() + 240000).toISOString() });
        }
        case "/pair/revoke": return json({ ok: true });
        case "/read-quota": {
          const { cli, op, requestId, trigger } = req.postDataJSON();
          expect(trigger).toBe("manual");
          reads.push(cli);
          if (stub.status !== 200) return json(denied, stub.status);
          const windows = [
            { status: "ok", window: "daily", usage: { value: 20, unit: "%" }, remaining: { value: 80, unit: "%" } },
            { status: "exhausted", window: "weekly" },
            { status: "unreadable", window: "monthly", unreadableReason: "missing_data" },
          ];
          return json({ ok: true, cli, op, requestId, reading: {
            submissionBlocked: false, refreshedAt: new Date().toISOString(), outputSource: "native_structured", windows,
          } });
        }
        case "/invoke": {
          const body = req.postDataJSON();
          invokes.push(body);
          const { cli, op, requestId, model } = body;
          return json({ cli, op, requestId, ok: true, suggestion: { content: "Offline suggestion" },
            outputSource: "native_structured", requestedModel: model ?? null,
            modelResolution: model ? "explicit_static" : "cli_default" });
        }
        default: throw Error("Unexpected worker request");
      }
    }
    // Replace only the Vite module in this page. Production catalog stays closed.
    if (supported && url.pathname.endsWith("/cliCatalog.ts")) {
      const entries = cliCatalog.map(e => ({ ...e, nativeInvokeSupported: e.cli !== "hermes",
        nativeQuotaSupported: true, models: ["Reviewed"], defaultEfforts: ["low"],
        perModelEfforts: { Reviewed: ["high"] } }));
      return route.fulfill({ contentType: "application/javascript", body: "export const cliCatalog=" + JSON.stringify(entries) });
    }
    if (member && /\/auth\/(register|me)$/.test(url.pathname)) {
      const res = await route.fetch();
      return route.fulfill({ response: res, json: { ...await res.json(), role: "viewer", siteRoles: [], permissions: [] } });
    }
    if (/\/suggestions\/(batch-)?generate$|custom-endpoint/.test(url.pathname)) {
      cloud.push(url.pathname);
      return route.fulfill({ status: 409, json: { error: { code: "LLM_MODEL_NOT_ALLOWED", message: "rejected" } } });
    }
    if (url.pathname.endsWith("/ai/models")) return route.fulfill({ json: {
      provider: "openai", region: "cn-test", eligibleModels: [{ modelId: "m-a", displayName: "Model A" },
        { modelId: "m-b", displayName: "Model B" }], defaultUnavailable: false, rememberedUnavailable: false,
      effectiveDefault: { modelId: "m-a", displayName: "Model A", source: "tenant" },
    } });
    return route.continue();
  });
  await page.goto("/");
  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "云端与 AI" }).click();
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page.getByLabel("邮箱账号").fill(`f5-${crypto.randomUUID()}@atelier.example`);
  await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
  await page.getByLabel("操作人姓名").fill("Offline Merchant");
  await page.getByLabel("新商家租户名称").fill("Offline Tenant");
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
  await expect(code(page)).toHaveCount(0);
  await expect(model(page)).toHaveCount(0);
  return stub;
}

async function pair(page: Page) {
  await local(page).press("Space");
  await code(page).fill("offline");
  const input = await code(page).elementHandle();
  await code(page).press("Enter");
  expect(await input!.evaluate(el => (el as HTMLInputElement).value)).toBe("");
  await expect(page.getByText(bridgeCopy.paired)).toBeVisible();
}

test("manual quota, independent denial, degraded windows, all nine and expiry", async ({ page }) => {
  const stub = await setup(page);
  await pair(page);
  const cards = page.locator(".cli-quota article");
  await expect(cards).toHaveCount(9);
  expect(stub.reads).toEqual([]);
  const refresh = cards.first().getByRole("button");
  await refresh.click();
  await expect(cards.first()).toContainText("80%");
  await expect(cards.first()).toContainText("0% remaining");
  await expect(cards.first()).toContainText("Only the affected quota window");
  await expect(submit(page)).toBeEnabled();
  await page.getByRole("button", { name: "Refresh all 9" }).click();
  await expect(cards.getByText("80%", { exact: true })).toHaveCount(9);
  expect(stub.reads.slice(1).sort()).toEqual(cliCatalog.map(e => e.cli).sort());
  stub.status = 403;
  await refresh.click();
  await expect(cards.first()).toContainText(bridgeCopy.denied);
  await expect(cards.first()).not.toContainText("80%");
  await expect(cards.nth(1)).toContainText("80%");
  await expect(page.getByText(bridgeCopy.paired)).toBeVisible();
  stub.status = 401;
  await refresh.click();
  await expect(page.getByText(bridgeCopy.expired)).toBeVisible();
  await expect(cards).toHaveCount(0);
  await expect(code(page)).toHaveValue("");
  expect(stub.cloud).toEqual([]);
  expect(stub.external).toEqual([]);
});

test("non-manager without holder access sees only Row 59", async ({ page }) => {
  const stub = await setup(page, true, true);
  await pair(page);
  await expect(page.getByText(bridgeCopy.quotaDenied)).toBeVisible();
  await expect(page.locator(".cli-quota article")).toHaveCount(0);
  expect(stub.reads).toEqual([]);
  expect(stub.external).toEqual([]);
});

test("real catalog fails closed and fixed reasoning has an accessible hint", async ({ page }) => {
  const stub = await setup(page, false);
  await pair(page);
  await expect(effort(page)).toBeDisabled();
  await expect(effort(page)).toHaveAccessibleDescription(/fixed by Codex/);
  await expect(model(page).locator("option")).toHaveCount(1);
  await inject(model(page), "unlisted");
  await inject(effort(page), "unlisted");
  await submit(page).click();
  await expect(page.getByText(/does not support native structured output/)).toBeVisible();
  expect(stub.invokes).toEqual([]);
  expect(stub.cloud).toEqual([]);
  expect(stub.external).toEqual([]);
});

async function inject(select: ReturnType<typeof model>, value: string) {
  await select.evaluate((el: HTMLSelectElement, v) => {
    el.add(new Option(v, v));
    el.value = v;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

test("model before effort, no fallback, one-shot reset and default omission", async ({ page }) => {
  const stub = await setup(page);
  await pair(page);
  await expect(effort(page)).toHaveAccessibleDescription(/Disabled reasoning/);
  await expect(effort(page).locator('[value="high"]')).toBeDisabled();
  await inject(model(page), "unlisted");
  await inject(effort(page), "unlisted");
  await submit(page).click();
  await expect(page.getByText(/is not on the reviewed static/)).toBeVisible();
  await model(page).selectOption("Reviewed");
  await inject(effort(page), "unlisted");
  await submit(page).click();
  await expect(page.getByText(/selected reasoning effort is not allowed/)).toBeVisible();
  expect(stub.invokes).toEqual([]);
  await effort(page).selectOption("high");
  await submit(page).click();
  await expect(page.getByText(/Model identity missing/)).toBeVisible();
  expect(stub.invokes[0]).toMatchObject({ model: "Reviewed", reasoningEffort: "high", cli: "codex" });
  await expect(model(page)).toHaveValue("");
  await expect(effort(page)).toHaveValue("");
  await submit(page).click();
  await expect.poll(() => stub.invokes.length).toBe(2);
  expect(stub.invokes[1]).not.toHaveProperty("model");
  expect(stub.invokes[1]).not.toHaveProperty("reasoningEffort");
  await local(page).uncheck();
  await expect(model(page)).toHaveCount(0);
  expect(stub.cloud).toEqual([]);
  expect(stub.external).toEqual([]);
});

test("non-CLI D4-06A and inline CLI draft remain separate", async ({ page }) => {
  const stub = await setup(page);
  await page.getByRole("option", { name: "Model B" }).click();
  await submit(page).click();
  await expect(page.getByText(/所选模型 Model B 不在当前租户/)).toBeVisible();
  expect(stub.cloud).toHaveLength(1);
  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: /商品/ }).click();
  await page.getByRole("button", { name: "编辑 Noma Linen Shirt" }).click();
  await pair(page);
  await model(page).selectOption("Reviewed");
  await page.getByRole("button", { name: "生成详情描述建议" }).click();
  await expect(page.getByText(/Model identity missing/)).toBeVisible();
  await page.getByRole("button", { name: "Apply to draft" }).click();
  await expect(page.locator('textarea[name="description"]')).toHaveValue("Offline suggestion");
  expect(stub.cloud).toHaveLength(1);
  expect(stub.external).toEqual([]);
});
