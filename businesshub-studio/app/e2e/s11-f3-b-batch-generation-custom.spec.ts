import { test as base, expect, type Page } from "@playwright/test";
import { generationCopy, fillTemplate } from "../src/domain/customEndpoint";

async function guardExternal(page: Page, baseURL: string) {
  const external: string[] = [];
  const origin = new URL(baseURL).origin;
  const watch = (tab: Page) => tab.on("request", request => {
    if (new URL(request.url()).origin !== origin) external.push(request.url());
  });
  watch(page);
  page.context().on("page", watch);
  await page.context().route(url => url.origin !== origin, route => route.abort());
  return external;
}

const test = base.extend<{ guardExternal: void }>({
  guardExternal: [async ({ page, baseURL }, use) => {
    const external = await guardExternal(page, baseURL!);
    await use();
    expect(external).toEqual([]);
  }, { auto: true }],
});

const cloudNav = (page: Page) => page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "云端与 AI" });

const configRef = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const config = (page: Page) => page.getByRole("combobox", { name: "Custom endpoint configuration" });
const batch = (page: Page) => page.getByRole("button", { name: /一键批量补齐/ });
const result = (page: Page) => page.getByRole("region", { name: "批量生成结果" });
const queue = (page: Page) => page.getByTestId("suggestion-queue");
const common = { language: "zh-CN", tone: "克制、真实、现代独立品牌编辑感" };
const fields = ["description", "seoTitle"];
const override = { model: "custom-beta", reasoningEffort: "high" };
const initial = { ...common, fields, maxProducts: 10, configRef, revision: 1, ...override };

function suggestion(tenantId: string, field: string) {
  const first = field === "description";
  return {
    id: field, tenantId, generatedBy: "custom", createdBy: "fixture", createdAt: new Date().toISOString(),
    target: { kind: "product", productId: "p-shirt", field }, content: "Saved " + field,
    source: "llm_suggestion", promptVersion: "v1", reviewStatus: "pending",
    cost: { inputTokens: 0, outputTokens: 0, estimatedUsdMicros: 0 },
    custom: {
      identityStatus: first ? "unverified_model_identity" : "verified",
      requestedModel: "custom-beta", returnedModel: first ? "other" : "custom-beta",
      usageStatus: first ? "absent" : "malformed_usage", spendCalculated: false,
    },
  };
}

interface Outcome {
  status?: number;
  code?: string;
  causes?: readonly string[];
  admin?: boolean;
  adopt?: boolean;
}

async function setup(page: Page, { status = 200, code, causes, admin, adopt }: Outcome = {}) {
  const consent = code === "CUSTOM_CONSENT_REQUIRED";
  const paused = consent || code === "PIN_REVALIDATION_REQUIRED";
  const detail = {
    configRef, revision: 1, name: "Private fixture", protocol: "openai-compatible",
    baseUrl: consent ? "http://127.0.0.1:8000/v1" : "https://models.example.com/v1",
    hasCredential: !consent, inactive: false, consentCategories: ["products"],
    defaultModelId: "custom-alpha", supportsReasoningEffort: true, reasoningEffort: "medium",
    presetModels: ["custom-alpha", "custom-beta"], prices: [], pin: null,
  };
  const api = "**/api/v1/tenants/*/";
  if (admin) {
    await page.route(/\/api\/v1\/(auth\/me|auth\/register|tenants\/[^/]+\/workspace)$/, async route => {
      if (route.request().method() !== "GET" && !route.request().url().endsWith("/auth/register")) return route.fallback();
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...await response.json(), role: "admin" } });
    });
  }
  const official = { modelId: "m-a", displayName: "Model A" };
  await page.route(api + "ai/models", route => route.fulfill({ json: {
    provider: "openai", region: "cn-test", eligibleModels: [official],
    effectiveDefault: { ...official, source: "tenant" }, defaultUnavailable: false,
    rememberedModel: null, rememberedUnavailable: false,
  } }));
  await page.route(api + "ai/custom-policy", route => route.fulfill({ json: {
    enabled: true, timezone: "UTC", ceilingMicros: 10000000,
  } }));
  await page.route(api + "ai/custom-configs", route => route.fulfill({ json: {
    rows: [{ config_ref: configRef, name: detail.name, revision: detail.revision }],
  } }));
  const path = api + "ai/custom-configs/" + configRef + "/";
  await page.route(path + "*", route => {
    expect(route.request().url()).toMatch(new RegExp("/" + detail.revision + "$"));
    return route.fulfill({ json: detail });
  });

  const spend = { localDay: "2026-12-14", totalUsdMicros: 0 };
  const events: string[] = [];
  const claimed = new Set<string>();
  await page.route(api + "ai/custom-alerts", route => {
    expect(route.request().method()).toBe("GET");
    events.push("read");
    const alerts = [80, 100].filter(n => spend.totalUsdMicros >= n * 100000 &&
      !claimed.has(spend.localDay + "/" + n)).map(threshold => ({ ...spend, threshold }));
    return route.fulfill({ json: { enabled: true, localDay: spend.localDay,
      timezone: "UTC", ceilingMicros: 10000000, alerts } });
  });
  await page.route(api + "ai/custom-alerts/ack", route => {
    expect(route.request().method()).toBe("POST");
    const body = route.request().postDataJSON();
    expect(body).toStrictEqual({ localDay: spend.localDay, threshold: expect.any(Number) });
    const key = spend.localDay + "/" + body.threshold;
    events.push(key);
    expect(claimed.has(key)).toBe(false);
    claimed.add(key);
    return route.fulfill({ json: { claimed: true, alert: { ...spend, threshold: body.threshold } } });
  });

  const sends: unknown[] = [];
  const keys = new Set<string>();
  const saved: ReturnType<typeof suggestion>[] = [];
  await page.route(path + "*/consent", route => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().url()).toContain("/" + configRef + "/2/consent");
    sends.push(route.request().postDataJSON());
    detail.consentCategories = ["products"];
    return route.fulfill({ json: { consentCategories: detail.consentCategories } });
  });
  await page.route(api + "suggestions", route => route.fulfill({ json: { suggestions: saved } }));
  await page.route(/\/api\/v1\/tenants\/([^/]+)\/suggestions\/(batch-)?generate$/, route => {
    const request = route.request();
    expect(request.method()).toBe("POST");
    const body = request.postDataJSON();
    sends.push(body);
    const tenantId = new URL(request.url()).pathname.split("/")[4];
    if (body.provider) return route.fulfill({ json: { createdCount: 0, skippedCount: 0, suggestions: [] } });
    const key = request.headers()["idempotency-key"];
    expect(key).toBeTruthy();
    expect(keys.has(key)).toBe(false);
    keys.add(key);
    if (request.url().endsWith("/generate")) {
      const item = suggestion(tenantId, body.target.field);
      saved.push(item);
      return route.fulfill({ json: { suggestion: item, custom: item.custom } });
    }
    if (paused || adopt) detail.revision = 2;
    if (consent) {
      detail.baseUrl = "http://127.0.0.1:9000/v1";
      detail.consentCategories = [];
    }
    const items = fields.slice(0, code ? 1 : 2).map(field => suggestion(tenantId, field));
    saved.splice(0, saved.length, ...items);
    return route.fulfill({ status, json: {
      state: paused ? "paused" : code ? "halted" : "completed",
      createdCount: items.length, skippedCount: 0, causes,
      suggestions: causes?.includes("membership_removed") ? undefined : items,
      error: code && { code, message: code, retryable: status === 504 },
    } });
  });

  const responsePage = await page.goto("/", { waitUntil: "domcontentloaded" });
  expect(responsePage?.ok()).toBe(true);
  await expect(cloudNav(page)).toBeEnabled();
  await cloudNav(page).click();
  await expect(page.getByTestId("server-health-badge")).toContainText("服务端已就绪 (SQLITE)");
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page.getByLabel("邮箱账号").fill(`f3b-${crypto.randomUUID()}@atelier.example`);
  await page.getByLabel("登录密码（至少 8 位）").fill("Offline!2026");
  await page.getByLabel("操作人姓名").fill("Fixture Merchant");
  await page.getByLabel("新商家租户名称").fill("Offline Tenant");
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
  await page.getByRole("button", { name: "同步当前改动到服务端" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r2");
  await page.getByLabel("目标商品").selectOption("p-shirt");
  await page.getByLabel("商品目标字段").selectOption("description");

  if (admin) expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("businesshub-cloud-session:v1")!).role)).toBe("admin");
  await config(page).selectOption(configRef);
  await page.getByRole("combobox", { name: "Preset models" }).selectOption(override.model);
  await page.getByRole("combobox", { name: "Reasoning effort" }).selectOption(override.reasoningEffort);
  return { detail, sends, events, spend };
}

async function checkStorage(page: Page) {
  const surfaces = await page.evaluate(async () => [
    localStorage, sessionStorage, await indexedDB.databases(), document.cookie, await caches.keys(),
  ].map(value => JSON.stringify(value)));
  for (const stored of surfaces) {
    expect(stored.includes(configRef)).toBe(false);
    expect(stored).not.toMatch(/custom-alerts|daily spend|spend[-_:]?alert|alert[-_:]?(ack|claim|delivery)|custom-beta|models\.example|totalUsdMicros|8123456|11567890|2026-12-1[45](?!T\d\d:).{0,12}(in-app|modal|80|100)/i);
  }
}

async function completed(page: Page) {
  await expect(batch(page)).toBeEnabled();
  await expect(queue(page).getByRole("article")).toHaveCount(2);
  for (const field of fields) await expect(queue(page)).toContainText("Saved " + field);
  const item = (field: string) => result(page).locator(":scope > div").filter({ hasText: "p-shirt · " + field });
  await expect(item("description")).toContainText("unverified model identity");
  await expect(item("description")).toContainText("Token counts were not returned");
  await expect(item("seoTitle")).toContainText("malformed usage");
  await checkStorage(page);
}

test("same-recipient edit retains consent, per-field receipts and strict custom selection", async ({ page }) => {
  const { sends } = await setup(page, { adopt: true });
  await batch(page).click();
  await completed(page);
  await expect(result(page)).toContainText("your existing consent");
  expect(sends).toStrictEqual([initial]);
  await config(page).selectOption("");
  await batch(page).click();
  await expect.poll(() => sends.length).toBe(2);
  expect(sends[1]).toStrictEqual({ ...common, fields, provider: "openai" });
});

const needsConsent = { status: 403, code: "CUSTOM_CONSENT_REQUIRED" };
for (const mode of ["consent", "pin", "invalid", "drift"]) {
  test("pause and review remaining fields — " + mode, async ({ page }) => {
    const pin = mode === "pin";
    const { sends, detail } = await setup(page, pin ?
      { status: 409, code: "PIN_REVALIDATION_REQUIRED" } : needsConsent);
    await batch(page).click();
    const region = result(page);
    await expect(region).toContainText("Completed items (1)");
    await expect(queue(page)).toContainText("Saved description");
    await expect(batch(page)).toBeDisabled();
    await expect(config(page)).toBeDisabled();
    await expect(region).toContainText("custom-beta high");
    const resume = region.getByRole("button", { name: pin ? "Revalidate and resume" : "Review consent and resume" });
    if (!pin) {
      await expect(region).toContainText("http://127.0.0.1:9000");
      await expect(resume).toBeDisabled();
      if (mode === "invalid") await page.setViewportSize({ width: 390, height: 844 });
      await expect.poll(() => region.evaluate(el => {
        const right = el.getBoundingClientRect().right;
        return Array.from(el.querySelectorAll("input, label, button, p, strong"))
          .every(child => child.getBoundingClientRect().right <= right + 1);
      })).toBe(true);
      const approval = region.getByRole("checkbox");
      if (mode === "drift") await approval.press("Space");
      else await approval.check();
      await expect(approval).toBeChecked();
    }
    await expect(resume).toBeEnabled();
    expect(sends).toStrictEqual([initial]);
    if (mode === "invalid") detail.supportsReasoningEffort = false;
    if (mode === "drift") detail.revision++;
    await resume.click();
    if (mode === "invalid" || mode === "drift") {
      await expect(region).toContainText(generationCopy.CONFIG_UNAVAILABLE);
      await expect(resume).toHaveCount(0);
      await region.getByRole("button", { name: "Cancel remaining items" }).click();
      await expect(config(page)).toBeEnabled();
      await config(page).selectOption("");
      await expect(batch(page)).toBeEnabled();
      await expect(queue(page)).toContainText("Saved description");
      expect(sends).toStrictEqual([initial]);
      return;
    }
    await completed(page);
    expect(sends).toStrictEqual([initial, ...(pin ? [] : [{ category: "products" }]), {
      ...common, ...override, configRef, revision: 2,
      target: { kind: "product", productId: "p-shirt", field: "seoTitle" },
    }]);
  });
}

for (const [status, code, causes, message] of [
  [409, "CONFIG_UNAVAILABLE", ["revoked"], "revoked, deleted, or replaced"],
  [409, "CONFIG_UNAVAILABLE", ["credential_replaced"], "revoked, deleted, or replaced"],
  [403, "PERMISSION_DENIED", ["membership_removed", "non_halting_edit"], "both causes recorded"],
  [422, "OUTBOUND_DESTINATION_DENIED", [], "denied by outbound security policy"],
  [413, "PROVIDER_BODY_TOO_LARGE", [], 'item "p-shirt · seoTitle" exceeded the 6 MiB'],
  [502, "PROVIDER_IDENTITY_INVALID", [], "missing or empty model ID"],
  [504, "PROVIDER_TIMEOUT", [], "The server did not respond in time (timeout). Do not assume this request was free upstream: the provider may still have processed and billed it. Because the outcome is unclear, this attempt is not counted in your spend or usage totals. No suggestion was saved; submit again manually if needed."],
] as const) {
  test("halt after first item — " + code + " " + causes.join(", "), async ({ page }) => {
    const { sends } = await setup(page, { status, code, causes });
    await batch(page).click();
    const alert = result(page).getByRole("alert").filter({ hasText: "Batch halted" });
    await expect(alert).toContainText(message);
    await expect(alert).toContainText("1 already-completed suggestions were kept");
    await expect(result(page).getByRole("button")).toHaveCount(0);
    await expect(config(page)).toBeEnabled();
    if (status === 403) {
      await expect(queue(page).getByRole("article")).toHaveCount(0);
      await expect(result(page)).not.toContainText("p-shirt");
    } else {
      await expect(queue(page)).toContainText("Saved description");
      await expect(queue(page).getByRole("article")).toHaveCount(1);
    }
    await checkStorage(page);
    expect(sends).toStrictEqual([initial]);
  });
}

const spendStatus = (page: Page) => page.getByRole("status").filter({ hasText: "Daily spend alert" });
const spendDialog = (page: Page) => page.getByRole("dialog", { name: /daily spend ceiling reached/ });

async function verifyAlert(page: Page, threshold: 80 | 100, totalSpendUsd: string) {
  const values = { totalSpendUsd, dailyCeilingUsd: "$10.00", workspaceTimezone: "UTC" };
  const [title, body, dismiss] = threshold === 80 ? generationCopy.popup80 : generationCopy.popup100;
  const notice = threshold === 80 ? generationCopy.notice80 : generationCopy.notice100;
  await expect(spendStatus(page)).toHaveCount(1);
  await expect(spendDialog(page)).toHaveCount(1);
  await expect(spendStatus(page).filter({ hasText: threshold + "%" })).toHaveText(fillTemplate(notice, values));
  const popup = page.getByRole("dialog", { name: title, exact: true });
  await expect(popup).toBeVisible();
  await expect(popup.locator("p")).toHaveText(fillTemplate(body, values));
  await expect(popup).not.toContainText(/Fixture Merchant|Private fixture|models.example|custom-alpha|credential/i);
  await popup.getByRole("button", { name: dismiss }).click();
  await expect(popup).toHaveCount(0);
}

for (const role of ["owner", "admin"]) {
  test(role + " batch alerts show totals once per threshold and day without blocking later batches", async ({ page }) => {
    const { events, spend, sends } = await setup(page, { admin: role === "admin" });
    await expect.poll(() => events.length).toBeGreaterThan(0);
    expect(events.every(event => event === "read")).toBe(true);
    events.length = 0;
    spend.totalUsdMicros = 11567890;
    await batch(page).click();
    await verifyAlert(page, 80, "$11.56789");
    await verifyAlert(page, 100, "$11.56789");
    await completed(page);
    const read = page.waitForResponse(response => response.url().endsWith("/ai/custom-alerts"));
    await batch(page).click();
    expect((await (await read).json()).alerts).toEqual([]);
    await completed(page);
    await expect(spendDialog(page)).toHaveCount(0);
    spend.localDay = "2026-12-15";
    spend.totalUsdMicros = 8123456;
    await batch(page).click();
    await verifyAlert(page, 80, "$8.123456");
    await completed(page);
    expect(events).toEqual(["read", "2026-12-14/80", "2026-12-14/100", "read", "read", "2026-12-15/80"]);
    const defaults = { ...common, fields, maxProducts: 10, configRef, revision: 1 };
    expect(sends).toStrictEqual([initial, defaults, defaults]);
  });
}
