import { test as base, expect, type Page, type Route } from "@playwright/test";
import { generationCopy, fillTemplate } from "../src/domain/customEndpoint";

interface Spend {
  micros: number;
  day?: string;
  postMicros?: number;
  claimed?: Set<string>;
  holdGet?: Promise<void>;
  holdPost?: Promise<void>;
  getFailure?: 503 | "timeout";
  postFailure?: 401 | 403 | 409 | 503 | "timeout";
}

type CustomProtocol =
  | "openai-compatible"
  | "anthropic-messages"
  | "gemini-generate-content";

type CustomReasoningEffort = "low" | "medium" | "high";

interface CustomPriceRow {
  model: string;
  inputUsdPerMillion: number | null;
  outputUsdPerMillion: number | null;
}

interface CustomMaskedConfig {
  configRef: string;
  revision: number;
  name: string;
  protocol: CustomProtocol;
  baseUrl: string;
  hasCredential: boolean;
  inactive: boolean;
  consentCategories: Array<"products" | "site">;
  defaultModelId: string | null;
  supportsReasoningEffort: boolean;
  reasoningEffort: CustomReasoningEffort | null;
  presetModels: string[];
  prices: CustomPriceRow[];
  pin: { model_id: string; reasoning_effort?: CustomReasoningEffort | null } | null;
}

interface S11F3aCustomOptions {
  enabled?: boolean;
  role?: "admin" | "editor";
  spend?: Spend;
  configRef?: string;
  revision?: number;
  config?: Partial<Omit<CustomMaskedConfig, "configRef" | "revision">>;
}

interface S11F3aCustomReads {
  alerts: number;
  acks: number[];
  policy: number;
  list: number;
  detail: number;
}

interface S11F3aCustomFixture {
  readonly configRef: string;
  readonly defaultModelId: string | null;
  readonly presetModels: readonly string[];
  readonly reads: S11F3aCustomReads;
  getRevision(): number;
  isEnabled(): boolean;
  isRevoked(): boolean;
  getConfig(): CustomMaskedConfig | null;
  setOptIn(enabled: boolean): void;
  bumpRevision(
    patch?: Partial<Omit<CustomMaskedConfig, "configRef" | "revision">>,
  ): number;
  revoke(): void;
  dispose(): Promise<void>;
}

const DEFAULT_CONFIG_REF = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const POLICY_PATTERN = "**/api/v1/tenants/*/ai/custom-policy";
const LIST_PATTERN = "**/api/v1/tenants/*/ai/custom-configs";
const DETAIL_PATTERN = /\/api\/v1\/tenants\/[^/]+\/ai\/custom-configs\/([^/]+)\/(\d+)$/;

function jsonFulfill(status: number, body: unknown): Parameters<Route["fulfill"]>[0] {
  return {
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  };
}

function errorFulfill(
  status: number,
  code: string,
  message: string,
): Parameters<Route["fulfill"]>[0] {
  return jsonFulfill(status, { error: { code, message } });
}

async function installS11F3aCustomRoutes(
  page: Page,
  options: S11F3aCustomOptions = {},
): Promise<S11F3aCustomFixture> {
  const configRef = options.configRef ?? DEFAULT_CONFIG_REF;
  if (!/^[a-f0-9]{32}$/.test(configRef)) {
    throw new Error(`Invalid configRef "${configRef}": expected 32 lowercase hex characters.`);
  }

  let enabled = options.enabled ?? true;
  let revoked = false;
  let config: CustomMaskedConfig = {
    configRef,
    revision: options.revision ?? 1,
    name: "Private fixture",
    protocol: "openai-compatible",
    baseUrl: "https://models.example.com/v1",
    hasCredential: true,
    inactive: false,
    consentCategories: ["products", "site"],
    defaultModelId: "custom-alpha",
    supportsReasoningEffort: true,
    reasoningEffort: "medium",
    presetModels: ["custom-alpha", "custom-beta"],
    prices: [],
    pin: null,
    ...options.config,
  };

  const reads: S11F3aCustomReads = {
    alerts: 0,
    acks: [],
    policy: 0,
    list: 0,
    detail: 0,
  };

  const handlePolicy = async (route: Route) => {
    if (route.request().method() !== "GET") return route.fallback();
    reads.policy += 1;
    return route.fulfill(
      jsonFulfill(200, {
        enabled,
        timezone: null,
        ceilingMicros: null,
      }),
    );
  };

  const handleList = async (route: Route) => {
    if (route.request().method() !== "GET") return route.fallback();
    reads.list += 1;
    if (!enabled || revoked) {
      return route.fulfill(jsonFulfill(200, { rows: [] }));
    }
    return route.fulfill(
      jsonFulfill(200, {
        rows: [
          {
            config_ref: config.configRef,
            name: config.name,
            revision: config.revision,
          },
        ],
      }),
    );
  };

  const handleDetail = async (route: Route) => {
    if (route.request().method() !== "GET") return route.fallback();
    reads.detail += 1;
    const match = DETAIL_PATTERN.exec(new URL(route.request().url()).pathname);
    const requestedRef = match?.[1];
    const requestedRevision = match ? Number(match[2]) : NaN;
    if (
      !enabled ||
      revoked ||
      requestedRef !== config.configRef ||
      requestedRevision !== config.revision
    ) {
      return route.fulfill(
        errorFulfill(404, "CONFIG_UNAVAILABLE", "Custom configuration is unavailable."),
      );
    }
    return route.fulfill(jsonFulfill(200, config));
  };

  const alertsPattern = "**/api/v1/tenants/*/ai/custom-alerts**";
  const spend = options.spend ?? { micros: 0 };
  const claimed = spend.claimed ??= new Set<string>();
  const handleAlerts = async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const post = request.method() === "POST";
    const { tenant, user, token } = await page.evaluate(() =>
      JSON.parse(sessionStorage.getItem("businesshub-cloud-session:v1")!));
    expect(request.headers().authorization === "Bearer " + token).toBe(true);
    expect(request.method()).toBe(post ? "POST" : "GET");
    expect(url.pathname + url.search).toBe('/api/v1/tenants/' + tenant.id + '/ai/custom-alerts' + (post ? "/ack" : ""));
    const reply = (status: number, json: unknown) => route.fulfill({
      status, json, headers: { "Cache-Control": "private, no-store" },
    });
    const localDay = spend.day ?? "2026-12-14";
    const key = (threshold: number) => [tenant.id, user.id, localDay, threshold].join(":");
    const eligible = (threshold: number) => enabled && spend.micros >= threshold * 100000;
    let threshold = 0;
    if (post) {
      expect(request.headers()["content-type"]).toMatch(/^application\/json(?:;\s*charset=utf-8)?$/i);
      const body = request.postDataJSON();
      threshold = body.threshold;
      expect([80, 100]).toContain(threshold);
      expect(body).toStrictEqual({ localDay, threshold });
      reads.acks.push(threshold);
      await spend.holdPost;
    } else {
      reads.alerts++;
      await spend.holdGet;
    }
    const failure = post ? spend.postFailure : spend.getFailure;
    if (failure === "timeout") return route.abort("timedout");
    if (failure) {
      const code = { 401: "UNAUTHORIZED", 403: "PERMISSION_DENIED", 409: "ALERT_NOT_ACTIVE", 503: "UNAVAILABLE" }[failure];
      if (failure === 409) spend.micros = 0; // Reconciliation sees the withdrawn events.
      return reply(failure, { error: { code, message: code } });
    }
    if (!post) {
      const alerts = [80, 100].filter(n => eligible(n) && !claimed.has(key(n)))
        .map(threshold => ({ threshold, localDay, totalUsdMicros: spend.micros }));
      return reply(200, { enabled, timezone: "UTC", ceilingMicros: 10000000, localDay, alerts });
    }
    // No await between the duplicate check and the simulated commit across pages.
    if (claimed.has(key(threshold))) return reply(200, { claimed: false, alert: null });
    expect(eligible(threshold)).toBe(true);
    claimed.add(key(threshold));
    return reply(200, { claimed: true, alert: { localDay, threshold, totalUsdMicros: spend.postMicros ?? spend.micros } });
  };
  await page.route(alertsPattern, handleAlerts);
  await page.route(POLICY_PATTERN, handlePolicy);
  await page.route(LIST_PATTERN, handleList);
  await page.route(DETAIL_PATTERN, handleDetail);

  return {
    configRef,
    get defaultModelId() {
      return revoked ? null : config.defaultModelId;
    },
    get presetModels() {
      return revoked ? [] : [...config.presetModels];
    },
    reads,
    getRevision: () => config.revision,
    isEnabled: () => enabled,
    isRevoked: () => revoked,
    getConfig: () => (revoked ? null : { ...config, presetModels: [...config.presetModels], prices: [...config.prices], consentCategories: [...config.consentCategories] }),
    setOptIn(nextEnabled: boolean) {
      enabled = nextEnabled;
    },
    bumpRevision(patch = {}) {
      revoked = false;
      config = {
        ...config,
        ...patch,
        configRef,
        revision: config.revision + 1,
      };
      return config.revision;
    },
    revoke() {
      revoked = true;
    },
    async dispose() {
      await page.unroute(alertsPattern, handleAlerts);
      await page.unroute(DETAIL_PATTERN, handleDetail);
      await page.unroute(LIST_PATTERN, handleList);
      await page.unroute(POLICY_PATTERN, handlePolicy);
    },
  };
}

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

test.describe.configure({ mode: "parallel" });

test.beforeAll(async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL });
  try {
    const external = await guardExternal(page, baseURL!);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(cloudNav(page)).toBeEnabled();
    expect(external).toEqual([]);
  } finally {
    await page.close();
  }
});

const config = (page: Page) => page.getByRole("combobox", { name: "Custom endpoint configuration" });
const model = (page: Page) => page.getByRole("textbox", { name: "Model ID", exact: true });
const effort = (page: Page) => page.getByRole("combobox", { name: "Reasoning effort" });
const inline = (page: Page) => page.getByRole("button", { name: "生成详情描述建议" });
const cloud = (page: Page) => page.getByRole("button", { name: "生成文案建议" });
const edit = (page: Page) => page.getByRole("button", { name: "编辑 Noma Linen Shirt" }).click();

async function openCatalog(page: Page) {
  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: /商品/ }).click();
  await edit(page);
}

async function setup(page: Page, options?: S11F3aCustomOptions) {
  if (options?.role) {
    await page.route(/\/api\/v1\/(auth\/me|tenants\/[^/]+\/workspace)$/, async route => {
      if (route.request().method() !== "GET") return route.fallback();
      const response = await route.fetch();
      const data = await response.json();
      const permissions = options.role === "editor"
        ? data.permissions.filter((p: string) => p !== "tenant:manage") : data.permissions;
      await route.fulfill({ response, json: { ...data, role: options.role, permissions } });
    });
  }
  const fixture = await installS11F3aCustomRoutes(page, options);
  const official = { modelId: "m-a", displayName: "Model A" };
  await page.route("**/api/v1/tenants/*/ai/models", route => route.fulfill({ json: {
    provider: "openai", region: "cn-test", eligibleModels: [official],
    effectiveDefault: { ...official, source: "tenant" }, defaultUnavailable: false,
    rememberedModel: null, rememberedUnavailable: false,
  } }));
  const posts: unknown[] = [];
  const response = { code: "", usage: "absent", hold: Promise.resolve() };
  await page.route("**/api/v1/tenants/*/suggestions/generate", async route => {
    expect(route.request().method()).toBe("POST");
    const body = route.request().postDataJSON();
    posts.push(body);
    await response.hold;
    const { code, usage } = response;
    if (code) return route.fulfill({
      status: code === "PROVIDER_TIMEOUT" ? 504 : 502, json: { error: { code, message: "fixture" } },
    });
    return route.fulfill({ json: {
      suggestion: { generatedBy: "fixture", content: "Offline suggestion" },
      custom: { identityStatus: "unverified_model_identity", requestedModel: body.model ?? "custom-alpha",
        returnedModel: "other", usageStatus: usage, spendCalculated: false },
    } });
  });
  const responsePage = await page.goto("/", { waitUntil: "domcontentloaded" });
  expect(responsePage?.ok()).toBe(true);
  await expect(cloudNav(page)).toBeEnabled();
  await cloudNav(page).click();
  await expect(page.getByTestId("server-health-badge")).toContainText("服务端已就绪 (SQLITE)");
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page.getByLabel("邮箱账号").fill(`f3a-${crypto.randomUUID()}@atelier.example`);
  await page.getByLabel("登录密码（至少 8 位）").fill("Offline!2026");
  await page.getByLabel("操作人姓名").fill("Fixture Merchant");
  await page.getByLabel("新商家租户名称").fill("Offline Tenant");
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
  await page.getByRole("button", { name: "同步当前改动到服务端" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r2");
  await page.getByLabel("目标商品").selectOption("p-shirt");
  await page.getByLabel("商品目标字段").selectOption("description");
  return { fixture, response, posts };
}

const target = { kind: "product", productId: "p-shirt", field: "description" };
const draft = { name: "Edited shirt", category: "Edited category" };

for (const surface of ["cloud", "inline"] as const) {
  test(`${surface} sends only allowed fields, preserves retries and resets after success`, async ({ page }) => {
    const { fixture, response, posts } = await setup(page);
    const generate = surface === "cloud" ? cloud(page) : inline(page);
    if (surface === "inline") {
      await openCatalog(page);
      await page.getByRole("dialog").locator('[name="name"]').fill(draft.name);
      await page.getByRole("dialog").locator('[name="category"]').fill(draft.category);
    }
    await expect(config(page).locator('option[value=""]')).toHaveText("使用租户默认");
    await config(page).selectOption(fixture.configRef);
    await page.getByRole("combobox", { name: "Preset models" }).selectOption("custom-beta");
    await expect(model(page)).toHaveValue("custom-beta");
    await model(page).fill("outside-list");
    await effort(page).selectOption("high");
    const expected = {
      target, language: "zh-CN", configRef: fixture.configRef, revision: 1,
      ...(surface === "cloud" ? { tone: "克制、真实、现代独立品牌编辑感" } : { draft }),
    };
    const override = { ...expected, model: "outside-list", reasoningEffort: "high" };
    response.code = "PROVIDER_IDENTITY_INVALID";
    await generate.click();
    await expect(page.getByRole("alert").filter({ hasText: "missing or empty model ID" })).toBeVisible();
    if (surface === "inline") await expect(page.getByRole("button", { name: "Edit settings" })).toHaveCount(0);
    await expect(model(page)).toHaveValue("outside-list");
    response.code = "PROVIDER_TIMEOUT";
    await generate.click();
    await expect(page.getByRole("alert").filter({ hasText: "processed and billed it" })).toBeVisible();
    await expect(effort(page)).toHaveValue("high");
    response.code = "";
    await generate.click();
    await expect(page.getByRole("alert").filter({ hasText: "unverified model identity" })).toContainText("outside-list");
    await expect(page.getByText(/Token counts were not returned by this endpoint/)).toBeVisible();
    await expect(model(page)).toHaveValue("");
    await expect(effort(page)).toHaveValue("");
    if (surface === "inline") await expect(page.getByRole("region", { name: "AI 候选草稿预览" })).toContainText("Offline suggestion");
    response.usage = "malformed_usage";
    await generate.click();
    await expect(page.getByRole("alert").filter({ hasText: "malformed usage" })).toContainText("invalid token counts");
    expect(posts).toEqual([override, override, override, expected]);
    await config(page).selectOption("");
    await expect(page.getByText(/unverified model identity|malformed usage/i)).toHaveCount(0);
  });

  test(`${surface} blocks a mid-session policy change without sending`, async ({ page }) => {
    const { fixture, posts } = await setup(page);
    if (surface === "inline") await openCatalog(page);
    await config(page).selectOption(fixture.configRef);
    fixture.setOptIn(false);
    const generate = surface === "cloud" ? cloud(page) : inline(page);
    await generate.click();
    await expect(page.getByText(/Custom endpoints are not enabled for this workspace/).first()).toBeVisible();
    await expect(generate).toBeDisabled();
    await config(page).selectOption("");
    await expect(config(page)).toHaveCount(0);
    expect(posts).toEqual([]);
  });
}

test("disabled workspace hides controls on both surfaces", async ({ page }) => {
  const { fixture, posts } = await setup(page, { enabled: false });
  await expect.poll(() => fixture.reads.policy).toBeGreaterThan(0);
  await expect(config(page)).toHaveCount(0);
  const reads = fixture.reads.policy;
  await openCatalog(page);
  await expect.poll(() => fixture.reads.policy).toBeGreaterThan(reads);
  await expect(page.locator(".inline-ai-bar fieldset")).toHaveCount(0);
  await expect(inline(page)).toBeEnabled();
  expect(posts).toEqual([]);
  expect(fixture.reads.alerts).toBe(0);
});

test("CLI controller shows local controls on both surfaces without custom controls", async ({ page }) => {
  // Inject the real CLI controller at the Vite module boundary for both forms.
  await page.route(/\/src\/domain\/modelSelectorWiring\.ts(?:\?.*)?$/, async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace("new GenerationModelController()", "new GenerationModelController({ cli: true })");
    await route.fulfill({ response, body });
  });
  const { fixture, posts } = await setup(page);
  for (const surface of ["cloud", "inline"]) {
    if (surface === "inline") await openCatalog(page);
    await expect(page.getByLabel("CLI model (this invocation only)")).toBeVisible();
    await expect(config(page)).toHaveCount(0);
    expect(fixture.reads).toEqual({ policy: 0, list: 0, detail: 0, alerts: 0, acks: [] });
  }
  expect(posts).toEqual([]);
});

test("inline revalidates the pin, omits unsupported effort, and stops on revocation", async ({ page }) => {
  const { fixture, posts } = await setup(page, { config: {
    pin: { model_id: "prior-model", reasoning_effort: "low" },
  } });
  await openCatalog(page);
  await config(page).selectOption(fixture.configRef);
  await page.getByRole("button", { name: /Return to previous selection/ }).click();
  await expect(model(page)).toHaveValue("prior-model");
  await expect(effort(page)).toHaveValue("low");
  await model(page).fill("newer-choice");
  fixture.bumpRevision({ pin: null });
  await inline(page).click();
  await expect(inline(page)).toBeDisabled();
  const id = await inline(page).getAttribute("aria-describedby");
  expect(id).toBeTruthy();
  await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
  expect(posts).toEqual([]);
  await page.getByRole("button", { name: "Revalidate pin" }).click();
  await inline(page).click();
  await expect(model(page)).toHaveValue("");
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({ revision: 2, model: "newer-choice", reasoningEffort: "low" });
  fixture.bumpRevision({ supportsReasoningEffort: false, reasoningEffort: null });
  await inline(page).click();
  await expect(page.getByRole("button", { name: "Revalidate pin" })).toBeDisabled();
  await page.getByRole("button", { name: "Choose another" }).click();
  await expect(effort(page)).toHaveCount(0);
  await page.getByRole("combobox", { name: "Preset models" }).selectOption("custom-beta");
  await inline(page).click();
  await expect(model(page)).toHaveValue("");
  expect(posts[1]).toMatchObject({ revision: 3, model: "custom-beta" });
  expect(posts[1]).not.toHaveProperty("reasoningEffort");
  fixture.revoke();
  await inline(page).click();
  await expect(page.getByText(/revoked or deleted/)).toBeVisible();
  await expect(inline(page)).toBeDisabled();
  expect(posts).toHaveLength(2);
});

for (const action of ["close", "switch"] as const) {
  test(`editor ${action} aborts a pending POST and drops the override`, async ({ page }) => {
    const { fixture, response, posts } = await setup(page);
    await openCatalog(page);
    await config(page).selectOption(fixture.configRef);
    await model(page).fill("not-saved");
    let release!: () => void;
    response.hold = new Promise<void>(resolve => { release = resolve; });
    const failed = page.waitForEvent("requestfailed", request => request.url().endsWith("/suggestions/generate"));
    await inline(page).click();
    await expect.poll(() => posts.length).toBe(1);
    if (action === "close") {
      await page.keyboard.press("Escape");
      await edit(page);
    } else {
      // Exercise the editor's target-change path directly while the modal is open.
      await page.getByRole("button", { name: "编辑 Form 01 Ceramic Set", includeHidden: true }).dispatchEvent("click");
      await expect(page.getByRole("dialog").locator('[name="name"]')).toHaveValue("Form 01 Ceramic Set");
    }
    release();
    await failed;
    await expect(config(page)).toHaveValue("");
    await config(page).selectOption(fixture.configRef);
    await expect(model(page)).toHaveValue("");
    await expect(page.locator(".inline-ai-preview, .inline-ai-bar [role=alert]")).toHaveCount(0);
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

for (const role of ["owner", "admin"] as const) {
  test(role + " receives both channels across Site and Catalog only once per day and threshold", async ({ page }) => {
    const spend = { micros: 8123456, day: "2026-12-14" };
    const { fixture, posts } = await setup(page, { spend, role: role === "owner" ? undefined : role });
    await page.getByLabel("建议目标类型").selectOption("site");
    await verifyAlert(page, 80, "$8.123456");
    const before = fixture.reads.alerts;
    const response = page.waitForResponse(r => r.url().endsWith("/ai/custom-alerts"));
    await openCatalog(page);
    await response;
    await config(page).selectOption(fixture.configRef);
    expect(fixture.reads.alerts).toBeGreaterThan(before);
    await expect(spendStatus(page)).toHaveCount(0);
    await expect(spendDialog(page)).toHaveCount(0);
    spend.micros = 10500000;
    await inline(page).click();
    await verifyAlert(page, 100, "$10.50");
    await noAlerts(page);
    spend.day = "2026-12-15";
    spend.micros = 8000000;
    await inline(page).click();
    await verifyAlert(page, 80, "$8.00");
    expect(posts).toHaveLength(2);
    expect(fixture.reads.acks).toEqual([80, 100, 80]);
    await checkStorage(page);
  });
}

test("editor makes no alert reads and sees no spend on either surface", async ({ page }) => {
  const { fixture } = await setup(page, { role: "editor", spend: { micros: 12000000 } });
  for (const surface of ["cloud", "inline"]) {
    if (surface === "inline") await openCatalog(page);
    const generate = surface === "cloud" ? cloud(page) : inline(page);
    await config(page).selectOption(fixture.configRef);
    await generate.click();
    await expect(page.getByText(/Token counts were not returned by this endpoint/).first()).toBeVisible();
    expect(fixture.reads.alerts).toBe(0);
    expect(fixture.reads.acks).toEqual([]);
    await expect(spendDialog(page)).toHaveCount(0);
    await expect(spendStatus(page)).toHaveCount(0);
  }
});

async function noAlerts(page: Page) {
  await expect(spendStatus(page)).toHaveCount(0);
  await expect(spendDialog(page)).toHaveCount(0);
}

const forbiddenAlertStorage = /custom-alerts|daily spend|spend[-_:]?alert|alert[-_:]?(ack|claim|delivery)|2026-12-1[45](?!T\d{2}:\d{2}:\d{2}\.\d+(?:Z|[+-]\d{2}:?\d{2})).{1,12}(in-app|modal|80|100)|8123456|9234567|11567890/i;

test("storage guard distinguishes session timestamps from spend alerts", () => {
  for (const createdAt of ["2026-12-15T15:18:40.804Z", "2026-12-15T15:18:40.100Z"]) {
    const session = { "businesshub-cloud-session:v1": JSON.stringify({ createdAt }) };
    expect(JSON.stringify(session)).not.toMatch(forbiddenAlertStorage);
  }
  for (const marker of [
    "custom-alerts", "daily spend", "spend-alert", "alert_ack", "alert-claim", "alert:delivery",
    "2026-12-15:80", "2026-12-15|100", "2026-12-15-modal", "2026-12-14:in-app",
    "8123456", "9234567", "11567890",
  ]) {
    expect(marker).toMatch(forbiddenAlertStorage);
  }
});

async function checkStorage(page: Page) {
  const stored = await page.evaluate(async () => JSON.stringify([
    localStorage, sessionStorage, await indexedDB.databases(), document.cookie, await caches.keys(),
  ]));
  expect(stored).not.toMatch(forbiddenAlertStorage);
}

function barrier() {
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  return { hold, release };
}

async function reopen(page: Page) {
  await page.reload({ waitUntil: "domcontentloaded" });
  const read = page.waitForResponse(r => r.url().endsWith("/ai/custom-alerts"));
  await cloudNav(page).click();
  expect((await (await read).json()).alerts).toEqual([]);
  await expect(config(page)).toBeVisible();
  await noAlerts(page);
  await checkStorage(page);
}

test("two visible owner tabs race for the same claim, only the winner presents and neither repeats on reload", async ({ page }) => {
  const spend: Spend = { micros: 0 };
  const { fixture } = await setup(page, { spend });
  const opened = page.waitForEvent("popup");
  await page.evaluate(() => { window.open("about:blank"); });
  const second = await opened; // The opener's authenticated sessionStorage is cloned by the browser.
  const other = await installS11F3aCustomRoutes(second, { spend });
  await second.goto("/", { waitUntil: "domcontentloaded" });
  const tabs = [page, second];
  for (const tab of tabs) expect(await tab.evaluate(() => document.visibilityState)).toBe("visible");
  const gate = barrier();
  spend.holdPost = gate.hold;
  spend.micros = 8123456;
  spend.postMicros = 9234567;
  const responses = tabs.map(tab => tab.waitForResponse(r => r.url().endsWith("/custom-alerts/ack")));
  await Promise.all(tabs.map(openCatalog));
  await expect.poll(() => [fixture.reads.acks, other.reads.acks]).toEqual([[80], [80]]);
  gate.release();
  const results = await Promise.all(responses.map(async response => (await response).json()));
  const winner = results.findIndex(result => result.claimed);
  expect(winner).toBeGreaterThanOrEqual(0);
  expect(results[1 - winner]).toEqual({ claimed: false, alert: null });
  await noAlerts(tabs[1 - winner]);
  await verifyAlert(tabs[winner], 80, "$9.234567");
  for (const tab of tabs) {
    await noAlerts(tab);
    await checkStorage(tab);
    await reopen(tab);
  }
  expect([fixture.reads.acks, other.reads.acks]).toEqual([[80], [80]]);
});

test("owner and admin in one tenant independently claim 80 then 100 once, dismissal advances only to the next threshold", async ({ page }) => {
  const spend: Spend = { micros: 0, postMicros: 11567890 };
  const { fixture } = await setup(page, { spend });
  spend.micros = 10500000;
  await openCatalog(page);
  for (const prior of [[], [80, 100]]) {
    if (prior.length) {
      const distinct = await page.evaluate(async () => {
        const key = "businesshub-cloud-session:v1";
        const owner = JSON.parse(sessionStorage.getItem(key)!);
        const account = { email: crypto.randomUUID() + "@atelier.example", password: "Offline!2026" };
        const member = await fetch("/api/v1/tenants/" + owner.tenant.id + "/memberships", {
          method: "POST", headers: { Authorization: "Bearer " + owner.token, "Content-Type": "application/json" },
          body: JSON.stringify({ ...account, role: "admin" }),
        });
        if (!member.ok) throw Error("Could not create offline admin");
        const response = await fetch("/api/v1/auth/login", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(account),
        });
        const admin = await response.json();
        sessionStorage.setItem(key, JSON.stringify(admin));
        return admin.role === "admin" && admin.user.id !== owner.user.id && admin.tenant.id === owner.tenant.id;
      });
      expect(distinct).toBe(true);
      await page.reload({ waitUntil: "domcontentloaded" });
      await cloudNav(page).click();
    }
    await expect(spendDialog(page)).toBeVisible();
    expect(fixture.reads.acks).toEqual([...prior, 80]);
    await verifyAlert(page, 80, "$11.56789");
    await verifyAlert(page, 100, "$11.56789");
    await noAlerts(page);
    await reopen(page);
    expect(fixture.reads.acks).toEqual([...prior, 80, 100]);
  }
});

for (const phase of ["get", "post"] as const) {
  for (const failure of [503, "timeout"] as const) {
    test(phase + " " + failure + " leaves generation and generation errors intact", async ({ page }) => {
      const spend: Spend = { micros: 10000000, [phase + "Failure"]: failure };
      const { fixture, posts, response } = await setup(page, { spend });
      await config(page).selectOption(fixture.configRef);
      const attempts = () => phase === "get" ? fixture.reads.alerts : fixture.reads.acks.length;
      await expect.poll(attempts).toBeGreaterThan(0);
      const before = attempts();
      await cloud(page).click();
      await expect(page.getByText(/Token counts were not returned by this endpoint/).first()).toBeVisible();
      await expect.poll(attempts).toBeGreaterThan(before);
      await noAlerts(page);
      response.code = "PROVIDER_TIMEOUT";
      await cloud(page).click();
      await expect(page.getByRole("alert").filter({ hasText: "processed and billed it" })).toBeVisible();
      await noAlerts(page);
      expect(posts).toHaveLength(2);
    });
  }

  for (const change of ["logout", "switch", "hidden"]) {
    test(change + " aborts pending alert " + phase + " without late display", async ({ page }) => {
      const gate = barrier();
      const spend: Spend = { micros: 10000000, [phase === "get" ? "holdGet" : "holdPost"]: gate.hold };
      const { fixture } = await setup(page, { spend });
      await expect.poll(() => phase === "get" ? fixture.reads.alerts : fixture.reads.acks.length).toBeGreaterThan(0);
      const aborted = page.waitForEvent("requestfailed", r =>
        r.url().endsWith(phase === "get" ? "/custom-alerts" : "/custom-alerts/ack"));
      try {
        if (change === "logout") {
          await page.getByRole("button", { name: "断开云端会话" }).click();
          await expect(config(page)).toHaveCount(0);
        } else if (change === "switch") {
          await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: /商品/ }).click();
          await expect(config(page)).toHaveCount(0);
        } else {
          await page.evaluate(() => {
            Object.defineProperty(document, "visibilityState", { value: "hidden" });
            document.dispatchEvent(new Event("visibilitychange"));
          });
        }
        await aborted;
      } finally {
        gate.release();
      }
      await noAlerts(page);
      expect(fixture.reads.acks).toEqual(phase === "get" ? [] : [80]);
    });
  }
}

for (const status of [401, 403, 409] as const) {
  test("claim " + status + " drops queued 100 and reconciles only for conflict", async ({ page }) => {
    const spend: Spend = { micros: 0, postFailure: status };
    const { fixture } = await setup(page, { spend });
    await config(page).selectOption(fixture.configRef);
    const before = fixture.reads.alerts;
    spend.micros = 10500000;
    const done = page.waitForResponse(r => status === 409
      ? r.url().endsWith("/custom-alerts") && fixture.reads.acks.length > 0
      : r.url().endsWith("/custom-alerts/ack") && r.status() === status);
    await cloud(page).click();
    await (await done).finished();
    await expect(page.getByText(/Token counts were not returned by this endpoint/).first()).toBeVisible();
    await noAlerts(page);
    expect(fixture.reads.acks).toEqual([80]);
    expect(fixture.reads.alerts - before).toBe(status === 409 ? 2 : 1);
  });
}
