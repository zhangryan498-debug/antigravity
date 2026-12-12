// A1r2 F1-S2: end-to-end coverage of the tenant "Default model" setting (API 设置).
// The real offline backend (SQLite in-memory) handles sign-up, login, members and
// migration. `GET/PATCH /ai/settings`, `GET /ai/models` and both generate endpoints
// are answered by a local stateful stub keyed by tenant and user, so every scenario
// is deterministic. A single `page.route("**/*")` dispatcher checks the loopback host
// of every request first: anything that would leave 127.0.0.1/localhost is aborted
// and counted before any stub or auth forwarding runs, auth forwarding never follows
// a redirect, and every test asserts the external count.
import { test, expect, type APIResponse, type Locator, type Page, type Request, type Route } from "@playwright/test";

type Fulfil = Parameters<Route["fulfill"]>[0];
type Model = { modelId: string; displayName: string };
type Tenant = { provider: string; region: string; eligible: Model[]; defaultId: string | null };
type Held = { id: string; req: Request; release: () => void; done: Promise<void> };
type Forwarder = (route: Route) => Promise<APIResponse>;

const PASSWORD = "StrongPass!2026";
const A: Model = { modelId: "m-a", displayName: "Model A" };
const B: Model = { modelId: "m-b", displayName: "Model B" };
const C: Model = { modelId: "m-c", displayName: "Model C" };
const Z: Model = { modelId: "m-z", displayName: "Zeta Model" };
const T2: Model = { modelId: "m-t2", displayName: "Tenant Two Model" };

const json = (status: number, body: unknown): Fulfil => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const fail = (status: number, code: string, message: string): Fulfil => json(status, { error: { code, message } });
const tenant = (over: Partial<Tenant> = {}): Tenant => ({ provider: "openai", region: "cn-test", eligible: [A, B], defaultId: "m-a", ...over });

/** Only http(s) on 127.0.0.1 or localhost counts as local. */
function isLoopbackUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (u.protocol === "http:" || u.protocol === "https:") && (u.hostname === "127.0.0.1" || u.hostname === "localhost");
  } catch {
    return false;
  }
}

function resolveUrl(location: string | undefined, base: string): string {
  if (!location) return "";
  try {
    return new URL(location, base).href;
  } catch {
    return "";
  }
}

class Stub {
  external: string[] = [];
  who = new Map<string, { email: string; tenantId: string }>();
  tenants = new Map<string, Tenant>();
  pins = new Map<string, string | null>();
  fresh: () => Tenant = () => tenant();
  settingsReads = 0;
  modelReads = 0;
  patches: { email: string; body: Record<string, unknown> }[] = [];
  generates: { email: string; path: string; body: Record<string, unknown> }[] = [];
  holding = { settings: false, models: false, patch: false };
  held: Held[] = [];
  heldSeq = 0;
  failSettings = false;
  patchFail: Fulfil | null = null;

  tenantOf(url: string): Tenant {
    const id = decodeURIComponent(/\/tenants\/([^/]+)\//.exec(new URL(url).pathname)?.[1] ?? "");
    let t = this.tenants.get(id);
    if (!t) {
      t = this.fresh();
      this.tenants.set(id, t);
    }
    return t;
  }
  emailOf(route: Route): string {
    const token = (route.request().headers()["authorization"] ?? "").replace(/^Bearer /, "");
    return this.who.get(token)?.email ?? "";
  }
  settingsBody(t: Tenant) {
    const def = t.eligible.find((m) => m.modelId === t.defaultId) ?? null;
    return {
      provider: t.provider,
      region: t.region,
      eligibleModels: t.eligible.map((m) => ({ ...m })),
      effectiveDefault: def ? { ...def, source: "tenant" } : null,
      defaultUnavailable: def === null,
    };
  }
  modelsBody(t: Tenant, email: string) {
    const pin = this.pins.get(email) ?? null;
    const hit = t.eligible.find((m) => m.modelId === pin);
    return {
      ...this.settingsBody(t),
      rememberedModel: pin ? { modelId: pin, displayName: hit?.displayName ?? "", selectable: Boolean(hit) } : null,
      rememberedUnavailable: pin !== null && !hit,
    };
  }
  /**
   * The reply is computed when the request arrives (old context), then held until released.
   * Each held reply carries its own `x-stub-held-id`; a failed fulfil is never swallowed.
   */
  reply(route: Route, hold: boolean, reply: Fulfil): Promise<void> {
    if (!hold) return route.fulfill(reply);
    const id = `held-${++this.heldSeq}`;
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const done = gate.then(() => route.fulfill({ ...reply, headers: { ...reply?.headers, "x-stub-held-id": id } }));
    this.held.push({ id, req: route.request(), release, done });
    return done;
  }
  async releaseAll() {
    const held = this.held.splice(0);
    held.forEach((h) => h.release());
    await Promise.all(held.map((h) => h.done));
  }
}

let suggestionSeq = 0;
function accepted(path: string, body: Record<string, unknown>): Fulfil {
  suggestionSeq += 1;
  const suggestion = {
    id: `sg-f1s2-${suggestionSeq}`,
    tenantId: "stub-tenant",
    target: { kind: "product", productId: "p-shirt", field: "description" },
    content: "Stub copy for the shirt",
    generatedBy: `${String(body.provider)}:${String(body.model ?? "default")}`,
    source: "llm_suggestion",
    promptVersion: "stub-v1",
    reviewStatus: "pending",
    cost: { inputTokens: 0, outputTokens: 0, estimatedUsdMicros: 0 },
    createdBy: "stub-user",
    createdAt: new Date().toISOString(),
  };
  return path.endsWith("batch-generate")
    ? json(201, { createdCount: 1, skippedCount: 0, suggestions: [suggestion] })
    : json(201, { suggestion });
}

/**
 * Pass-through to the real local backend; only records which token belongs to which user.
 * Refuses non-loopback targets before forwarding and never follows a redirect: every 3xx
 * response is aborted (page.route only sees the first URL of a redirect chain), and a
 * missing or non-loopback Location is also recorded in stub.external.
 */
async function forwardAuth(route: Route, stub: Stub, fetchImpl: Forwarder = (r) => r.fetch({ maxRedirects: 0 })): Promise<void> {
  const url = route.request().url();
  if (!isLoopbackUrl(url)) {
    stub.external.push(url);
    return route.abort();
  }
  const res = await fetchImpl(route);
  if (res.status() >= 300 && res.status() < 400) {
    const target = resolveUrl(res.headers()["location"], url);
    if (!target || !isLoopbackUrl(target)) stub.external.push(target || url);
    return route.abort();
  }
  const body = (await res.json()) as { token?: string; tenant?: { id?: string } };
  const email = String((route.request().postDataJSON() as { email?: string }).email ?? "");
  if (res.ok() && body.token && body.tenant?.id) stub.who.set(body.token, { email, tenantId: body.tenant.id });
  return route.fulfill({ response: res, json: body });
}

function settingsRoute(route: Route, stub: Stub): Promise<void> {
  const t = stub.tenantOf(route.request().url());
  if (route.request().method() === "PATCH") {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    stub.patches.push({ email: stub.emailOf(route), body });
    const id = String(body.defaultModel ?? "");
    let reply: Fulfil;
    if (stub.patchFail) reply = stub.patchFail;
    else if (!t.eligible.some((m) => m.modelId === id)) reply = fail(422, "LLM_MODEL_NOT_ALLOWED", "model not allowed");
    else {
      t.defaultId = id;
      reply = json(200, stub.settingsBody(t));
    }
    return stub.reply(route, stub.holding.patch, reply);
  }
  stub.settingsReads += 1;
  const reply = stub.failSettings ? fail(500, "INTERNAL_ERROR", "boom") : json(200, stub.settingsBody(t));
  return stub.reply(route, stub.holding.settings, reply);
}

function modelsRoute(route: Route, stub: Stub): Promise<void> {
  stub.modelReads += 1;
  const reply = json(200, stub.modelsBody(stub.tenantOf(route.request().url()), stub.emailOf(route)));
  return stub.reply(route, stub.holding.models, reply);
}

function generateRoute(route: Route, stub: Stub): Promise<void> {
  const path = new URL(route.request().url()).pathname;
  const body = route.request().postDataJSON() as Record<string, unknown>;
  const email = stub.emailOf(route);
  stub.generates.push({ email, path, body });
  stub.pins.set(email, typeof body.model === "string" ? body.model : null);
  return route.fulfill(accepted(path, body));
}

const AUTH_PATH = /\/api\/v1\/auth\/(login|register)$/;
const SETTINGS_PATH = /\/api\/v1\/tenants\/[^/]+\/ai\/settings$/;
const MODELS_PATH = /\/api\/v1\/tenants\/[^/]+\/ai\/models$/;
const GENERATE_PATH = /\/api\/v1\/tenants\/[^/]+\/suggestions\/(batch-)?generate$/;

/** The only route handler: the loopback check runs first on every request. */
function dispatch(route: Route, stub: Stub, forward?: Forwarder): Promise<void> {
  const url = route.request().url();
  if (!isLoopbackUrl(url)) {
    stub.external.push(url);
    return route.abort();
  }
  const path = new URL(url).pathname;
  if (AUTH_PATH.test(path)) return forwardAuth(route, stub, forward);
  if (SETTINGS_PATH.test(path)) return settingsRoute(route, stub);
  if (MODELS_PATH.test(path)) return modelsRoute(route, stub);
  if (GENERATE_PATH.test(path)) return generateRoute(route, stub);
  return route.fallback();
}

async function setup(page: Page, forward?: Forwarder): Promise<Stub> {
  const stub = new Stub();
  await page.route("**/*", (route) => dispatch(route, stub, forward));
  await page.goto("/");
  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "云端与 AI" }).click();
  await expect(page.getByTestId("server-health-badge")).toContainText("服务端已就绪 (SQLITE)");
  return stub;
}

/** One browser render turn, instead of a fixed sleep. */
const flushRender = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0))));

async function waitHeld(page: Page, stub: Stub) {
  await expect.poll(() => stub.held.length).toBeGreaterThan(0);
  await flushRender(page);
}

/**
 * Releases every held (obsolete) reply and proves the browser received HTTP 200 and finished
 * reading the old context's JSON body for each one, then flushes one render turn.
 */
async function releaseAndVerifyOldContext(page: Page, stub: Stub, expectedOld: { provider: string; region: string }) {
  const held = stub.held.splice(0);
  expect(held.length).toBeGreaterThan(0);
  const watched = held.map((h) => ({
    h,
    response: page.waitForResponse((r) => r.request() === h.req, { timeout: 5_000 }),
    finished: page.waitForEvent("requestfinished", { predicate: (r) => r === h.req, timeout: 5_000 }),
  }));
  held.forEach((h) => h.release());
  for (const { h, response, finished } of watched) {
    await h.done;
    const res = await response;
    await finished;
    expect(res.status()).toBe(200);
    expect(res.headers()["x-stub-held-id"]).toBe(h.id);
    expect(await res.json()).toMatchObject(expectedOld);
  }
  await flushRender(page);
}

const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const badge = (page: Page) => page.getByTestId("cloud-revision-badge");

async function register(page: Page, tag: string): Promise<string> {
  const email = `f1s2-${tag}-${uid()}@atelier.example`;
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page.getByLabel("邮箱账号").fill(email);
  await page.getByLabel("登录密码（至少 8 位）").fill(PASSWORD);
  await page.getByLabel("操作人姓名").fill(`F1-S2 ${tag}`);
  await page.getByLabel("新商家租户名称").fill(`F1-S2 Tenant ${tag}`);
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(badge(page)).toHaveText("r1");
  return email;
}

async function login(page: Page, email: string) {
  await page.getByRole("tab", { name: "登录已有租户" }).click();
  await page.getByLabel("邮箱账号").fill(email);
  await page.getByLabel("登录密码（至少 8 位）").fill(PASSWORD);
  await page.getByRole("button", { name: "登录服务端" }).click();
  await expect(badge(page)).toBeVisible();
}

async function logout(page: Page) {
  await page.getByRole("button", { name: "断开云端会话", exact: true }).click();
  await expect(page.getByRole("tab", { name: "登录已有租户" })).toBeVisible();
}

async function addEditor(page: Page, tag: string): Promise<string> {
  const email = `f1s2-${tag}-${uid()}@atelier.example`;
  await page.getByLabel("成员邮箱").fill(email);
  await page.getByLabel("分配角色").selectOption("editor");
  await page.getByLabel("初始密码（新成员适用）").fill(PASSWORD);
  await page.getByRole("button", { name: "保存成员权限" }).click();
  await expect(page.getByText(`已将成员 ${email}`, { exact: false })).toBeVisible();
  return email;
}

const box = (page: Page) => page.locator(".default-model-settings");
const saveButton = (page: Page) => box(page).getByRole("button", { name: /^(保存默认模型|正在保存…)$/ });

async function openSettings(page: Page) {
  const collapse = page.getByRole("button", { name: "收起 API 设置" });
  if (await collapse.count()) await collapse.click();
  await expect(box(page)).toHaveCount(0);
  await page.getByRole("button", { name: "展开 API 设置" }).click();
  await expect(box(page)).toBeVisible();
}

async function expectContext(page: Page, provider: string, region: string, models: Model[], checked: string | null) {
  const root = box(page);
  await expect(root.getByTestId("api-settings-provider")).toHaveText(provider);
  await expect(root.getByTestId("api-settings-region")).toHaveText(region);
  const radios = root.getByRole("radio");
  await expect(radios).toHaveCount(models.length);
  expect(await radios.evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(models.map((m) => m.modelId));
  expect((await root.locator("fieldset label").allInnerTexts()).map((s) => s.trim())).toEqual(models.map((m) => m.displayName));
  if (checked === null) await expect(root.locator("input[type=radio]:checked")).toHaveCount(0);
  else await expect(root.locator("input[type=radio]:checked")).toHaveValue(checked);
}

/** Every control inside the settings body is non-editable and no save button exists. */
async function expectNoEditable(root: Locator) {
  await expect(root.locator("input:enabled, select:enabled, textarea:enabled")).toHaveCount(0);
  await expect(root.getByRole("button", { name: /保存默认模型|正在保存…/ })).toHaveCount(0);
}

const listbox = (page: Page) => page.getByRole("listbox", { name: "模型" });
const option = (page: Page, name: string) => page.getByRole("option", { name, exact: true });
const generate = (page: Page) => page.getByRole("button", { name: "生成文案建议" });

async function generateOnce(page: Page, stub: Stub) {
  await page.getByLabel("目标商品").selectOption("p-shirt");
  await page.getByLabel("商品目标字段").selectOption("description");
  await expect(listbox(page)).toBeVisible();
  const sent = stub.generates.length;
  await expect(generate(page)).toBeEnabled();
  await generate(page).click();
  await expect.poll(() => stub.generates.length).toBe(sent + 1);
  return stub.generates[sent];
}

test.describe("A1r2 F1-S2: tenant Default model setting", () => {
  test.describe.configure({ timeout: 120_000 });

  test("options equal the stub's eligible list (IDs, labels, order) for two different lists", async ({ page }) => {
    const stub = await setup(page);
    await register(page, "list");
    await openSettings(page);
    await expect(box(page)).toHaveAttribute("data-state", "editable");
    await expectContext(page, "openai", "cn-test", [A, B], "m-a");

    for (const t of stub.tenants.values()) Object.assign(t, { eligible: [Z, C, A], defaultId: "m-c" });
    await openSettings(page);
    await expect(box(page)).toHaveAttribute("data-state", "editable");
    await expectContext(page, "openai", "cn-test", [Z, C, A], "m-c");
    expect(stub.patches).toHaveLength(0);
    expect(stub.external).toEqual([]);
  });

  test("held settings and model reads are discarded after a provider/region change and after a tenant switch", async ({ page }) => {
    test.setTimeout(180_000);
    const stub = await setup(page);
    const emailA = await register(page, "ctxA");
    const emailB = await addEditor(page, "ctxB");
    const t1 = [...stub.tenants.values()][0] ?? stub.tenantOf("http://127.0.0.1/api/v1/tenants/unknown/x");

    // 1. GET /ai/settings held across a provider/region change (user A, tenant:manage).
    stub.holding.settings = true;
    await openSettings(page);
    await expect(box(page)).toHaveAttribute("data-state", "loading");
    await waitHeld(page, stub);
    stub.holding.settings = false;
    Object.assign(t1, { provider: "provider-two", region: "region-two", eligible: [Z, C], defaultId: "m-z" });
    await openSettings(page);
    await expectContext(page, "provider-two", "region-two", [Z, C], "m-z");
    await releaseAndVerifyOldContext(page, stub, { provider: "openai", region: "cn-test" });
    await expect(box(page)).toHaveAttribute("data-state", "editable");
    await expectContext(page, "provider-two", "region-two", [Z, C], "m-z");

    // 2. GET /ai/models held across a provider/region change (user B, read-only route).
    await logout(page);
    await login(page, emailB);
    stub.holding.models = true;
    await openSettings(page);
    await expect(box(page)).toHaveAttribute("data-state", "loading");
    await waitHeld(page, stub);
    stub.holding.models = false;
    Object.assign(t1, { provider: "provider-three", region: "region-three", eligible: [C, A, B], defaultId: "m-b" });
    await openSettings(page);
    await expectContext(page, "provider-three", "region-three", [C, A, B], "m-b");
    await releaseAndVerifyOldContext(page, stub, { provider: "provider-two", region: "region-two" });
    await expect(box(page)).toHaveAttribute("data-state", "read-only");
    await expectContext(page, "provider-three", "region-three", [C, A, B], "m-b");

    // 3. GET /ai/models held across a tenant switch (B in tenant 1 -> new tenant 2).
    stub.holding.models = true;
    await openSettings(page);
    await expect(box(page)).toHaveAttribute("data-state", "loading");
    await waitHeld(page, stub);
    await logout(page);
    stub.holding.models = false;
    stub.fresh = () => tenant({ provider: "tenant-two-provider", region: "tenant-two-region", eligible: [T2], defaultId: "m-t2" });
    const emailD = await register(page, "ctxD");
    await openSettings(page);
    await expectContext(page, "tenant-two-provider", "tenant-two-region", [T2], "m-t2");
    await releaseAndVerifyOldContext(page, stub, { provider: "provider-three", region: "region-three" });
    await expect(box(page)).toHaveAttribute("data-state", "editable");
    await expectContext(page, "tenant-two-provider", "tenant-two-region", [T2], "m-t2");
    expect(emailD).not.toBe(emailA);

    // 4. GET /ai/settings held across a tenant switch (D in tenant 2 -> A in tenant 1).
    stub.holding.settings = true;
    await openSettings(page);
    await expect(box(page)).toHaveAttribute("data-state", "loading");
    await waitHeld(page, stub);
    await logout(page);
    stub.holding.settings = false;
    await login(page, emailA);
    await openSettings(page);
    await expectContext(page, "provider-three", "region-three", [C, A, B], "m-b");
    await releaseAndVerifyOldContext(page, stub, { provider: "tenant-two-provider", region: "tenant-two-region" });
    await expect(box(page)).toHaveAttribute("data-state", "editable");
    await expectContext(page, "provider-three", "region-three", [C, A, B], "m-b");

    expect(stub.patches).toHaveLength(0);
    expect(stub.external).toEqual([]);
  });

  test("A changes the tenant default; B follows it, C keeps an accepted pin; B is read-only with zero saves", async ({ page }) => {
    test.setTimeout(180_000);
    const stub = await setup(page);
    const emailA = await register(page, "userA");
    // Seed the catalog with an optimistic-concurrency workspace push (r1 -> r2).
    await expect(badge(page)).toHaveText("r1");
    await page.getByRole("button", { name: "同步当前改动到服务端" }).click();
    await expect(badge(page)).toHaveText("r2");
    const emailB = await addEditor(page, "userB");
    const emailC = await addEditor(page, "userC");

    // C pins the current (prior) default through an accepted generation.
    await logout(page);
    await login(page, emailC);
    await page.getByLabel("目标商品").selectOption("p-shirt");
    await page.getByLabel("商品目标字段").selectOption("description");
    await option(page, "Model A").click();
    const pinned = await generateOnce(page, stub);
    expect(pinned).toMatchObject({ email: emailC, body: { provider: "openai", model: "m-a" } });
    expect(stub.pins.get(emailC)).toBe("m-a");

    // A (tenant:manage) saves the new tenant default in API 设置.
    await logout(page);
    await login(page, emailA);
    await openSettings(page);
    await expect(box(page)).toHaveAttribute("data-state", "editable");
    await expectContext(page, "openai", "cn-test", [A, B], "m-a");
    await box(page).getByRole("radio", { name: "Model B" }).check();
    await saveButton(page).click();
    await expect(box(page)).toHaveAttribute("data-state", "saved");
    await expect(box(page).getByRole("status").filter({ hasText: "默认模型已保存。" })).toBeVisible();
    expect(stub.patches).toEqual([{ email: emailA, body: { defaultModel: "m-b" } }]);

    // B follows the tenant default: the form shows the new default and the body omits model.
    await logout(page);
    await login(page, emailB);
    await openSettings(page);
    await expect(box(page)).toHaveAttribute("data-state", "read-only");
    await expect(box(page).getByText("缺少管理租户权限，当前用户无法修改租户默认模型，目前为只读视图；请联系租户管理员授权。")).toBeVisible();
    await expectContext(page, "openai", "cn-test", [A, B], "m-b");
    await expectNoEditable(box(page));
    await page.getByLabel("目标商品").selectOption("p-shirt");
    await page.getByLabel("商品目标字段").selectOption("description");
    await expect(option(page, "使用租户默认")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("当前生效默认模型：Model B")).toBeVisible();
    const follow = await generateOnce(page, stub);
    expect(follow.email).toBe(emailB);
    expect(follow.body.provider).toBe("openai");
    expect(follow.body).not.toHaveProperty("model");

    // C keeps the pin in the next generation form and sends the pinned ID.
    await logout(page);
    await login(page, emailC);
    await page.getByLabel("目标商品").selectOption("p-shirt");
    await page.getByLabel("商品目标字段").selectOption("description");
    await expect(option(page, "Model A")).toHaveAttribute("aria-selected", "true");
    const kept = await generateOnce(page, stub);
    expect(kept).toMatchObject({ email: emailC, body: { provider: "openai", model: "m-a" } });

    // Only A's one save ever reached the stub.
    expect(stub.patches).toHaveLength(1);
    expect(stub.external).toEqual([]);
  });

  test("editable, saving, saved, save failure, load failure, unavailable default and empty list; zero saves while blocked", async ({ page }) => {
    const stub = await setup(page);
    await register(page, "states");
    await openSettings(page);
    const root = box(page);

    // Editable, nothing changed yet: save is disabled and nothing is sent.
    await expect(root).toHaveAttribute("data-state", "editable");
    await expect(root.getByRole("group", { name: "默认模型" })).toBeEnabled();
    await expect(saveButton(page)).toBeDisabled();
    await saveButton(page).click({ force: true });
    expect(stub.patches).toHaveLength(0);

    // Saving: the control and the save button are disabled; a second click sends nothing.
    stub.holding.patch = true;
    await root.getByRole("radio", { name: "Model B" }).check();
    await expect(saveButton(page)).toBeEnabled();
    await saveButton(page).click();
    await expect(saveButton(page)).toHaveText("正在保存…");
    await expect(saveButton(page)).toBeDisabled();
    await expect(saveButton(page)).toHaveAttribute("aria-busy", "true");
    await expect(root.getByRole("radio", { name: "Model A" })).toBeDisabled();
    await saveButton(page).click({ force: true });
    expect(stub.patches).toHaveLength(1);
    stub.holding.patch = false;
    await stub.releaseAll();

    // Saved.
    await expect(root).toHaveAttribute("data-state", "saved");
    await expect(root.getByRole("status").filter({ hasText: "默认模型已保存。" })).toBeVisible();
    expect(stub.patches.map((p) => p.body)).toEqual([{ defaultModel: "m-b" }]);

    // Save failure: LLM_MODEL_NOT_ALLOWED maps to D4-06A with the picked label.
    stub.patchFail = fail(422, "LLM_MODEL_NOT_ALLOWED", "model not allowed");
    await root.getByRole("radio", { name: "Model A" }).check();
    await saveButton(page).click();
    await expect(root).toHaveAttribute("data-state", "save-failed");
    await expect(root.getByRole("alert")).toHaveText(
      "所选模型 Model A 不在当前租户、服务商与区域的已授权列表中；请从列表中改选可用模型后重试。",
    );
    expect(stub.patches).toHaveLength(2);
    stub.patchFail = null;

    // An empty displayName shows （未识别） in D4-06A and D4-06B.
    const tenant = [...stub.tenants.values()][0];
    const eligibleBefore = tenant.eligible;
    tenant.eligible = [{ modelId: "m-a", displayName: "" }, B];
    await openSettings(page);
    await expect(root).toHaveAttribute("data-state", "editable");
    for (const [code, text] of [
      ["LLM_MODEL_NOT_ALLOWED", "所选模型 （未识别） 不在当前租户、服务商与区域的已授权列表中；请从列表中改选可用模型后重试。"],
      ["LLM_MODEL_UNAVAILABLE", "模型 （未识别） 当前不可用；请从列表中改选可用模型后重试。"],
    ] as const) {
      stub.patchFail = fail(422, code, "refused");
      await root.getByRole("radio", { name: "Model B" }).check();
      await root.locator('input[type="radio"][value="m-a"]').check();
      await saveButton(page).click();
      await expect(root).toHaveAttribute("data-state", "save-failed");
      await expect(root.getByRole("alert")).toHaveText(text);
    }
    expect(stub.patches).toHaveLength(4);
    stub.patchFail = null;
    tenant.eligible = eligibleBefore;

    // Load failure, then retry recovers.
    stub.failSettings = true;
    await openSettings(page);
    await expect(root).toHaveAttribute("data-state", "load-failed");
    await expect(root.getByRole("alert")).toHaveText("已授权模型列表加载失败，请刷新或重新加载后重试。");
    await expect(root.getByRole("radio")).toHaveCount(0);
    await expect(root.getByRole("button", { name: "保存默认模型" })).toHaveCount(0);
    stub.failSettings = false;
    await root.getByRole("button", { name: "重新加载" }).click();
    await expect(root).toHaveAttribute("data-state", "editable");
    await expectContext(page, "openai", "cn-test", [A, B], "m-b");

    // Unavailable default.
    const t = [...stub.tenants.values()][0];
    t.defaultId = "m-gone";
    await openSettings(page);
    await expect(root).toHaveAttribute("data-state", "unavailable-default");
    await expect(root.getByRole("status").filter({ hasText: "当前默认模型 （未识别） 不可用" })).toHaveText(
      "当前默认模型 （未识别） 不可用；在选定新的默认模型前，成员按默认模型发起的提交已暂停。",
    );
    await expectContext(page, "openai", "cn-test", [A, B], null);
    await expect(saveButton(page)).toBeDisabled();

    // Empty list: no options, no save button, nothing sent.
    t.eligible = [];
    await openSettings(page);
    await expect(root).toHaveAttribute("data-state", "empty");
    await expect(root.getByText("当前服务商和区域没有可设为默认的模型。")).toBeVisible();
    await expect(root.getByRole("radio")).toHaveCount(0);
    await expect(root.getByRole("button", { name: "保存默认模型" })).toHaveCount(0);

    expect(stub.patches).toHaveLength(4);
    expect(stub.external).toEqual([]);
  });

  test("the loopback gate runs before every stub and auth forward, and redirects are never followed (zero-network forwarder double)", async ({ page }) => {
    const redirectTarget = "https://external.invalid/redirect-target";
    const forwarded: string[] = [];
    const fake302 = (location: string) => ({ status: () => 302, headers: () => ({ location }) }) as unknown as APIResponse;
    const locations = [redirectTarget, "/local-complete"];
    const double: Forwarder = (route) => {
      forwarded.push(route.request().url());
      return Promise.resolve(fake302(locations[forwarded.length - 1] ?? redirectTarget));
    };
    const seen: string[] = [];
    page.on("request", (r) => seen.push(r.url()));
    const stub = await setup(page, double);
    expect(forwarded).toEqual([]);
    expect(stub.external).toEqual([]);

    // Non-loopback business and auth paths: aborted, counted, never forwarded or stubbed.
    const outside = [
      "http://external.invalid/api/v1/auth/login",
      "http://external.invalid/api/v1/tenants/t1/ai/settings",
      "http://external.invalid/api/v1/tenants/t1/ai/models",
    ];
    const outcomes = await page.evaluate(
      (urls) =>
        Promise.all(
          urls.map((u, i) =>
            fetch(u, i === 0 ? { method: "POST", body: "{}" } : undefined).then(
              (r) => `status ${r.status}`,
              () => "rejected",
            ),
          ),
        ),
      outside,
    );
    expect(outcomes).toEqual(["rejected", "rejected", "rejected"]);
    expect([...stub.external].sort()).toEqual([...outside].sort());
    expect(forwarded).toEqual([]);
    expect(stub.settingsReads + stub.modelReads).toBe(0);

    // A local login whose forward answers 302 to a non-loopback Location: refused, counted, not followed.
    const local = await page.evaluate(() =>
      fetch("/api/v1/auth/login", { method: "POST", body: JSON.stringify({ email: "nobody@atelier.example", password: "x" }) }).then(
        (r) => `status ${r.status}`,
        () => "rejected",
      ),
    );
    expect(local).toBe("rejected");
    expect(forwarded).toHaveLength(1);
    expect(isLoopbackUrl(forwarded[0])).toBe(true);
    expect(new URL(forwarded[0]).pathname).toMatch(/\/api\/v1\/auth\/login$/);
    expect(stub.external.slice(outside.length)).toEqual([redirectTarget]);
    expect(seen.filter((u) => u.startsWith("https://external.invalid/"))).toEqual([]);
    expect(stub.who.size).toBe(0);

    // A local login whose forward answers 302 to a relative (loopback) Location: still aborted,
    // so the browser never follows the redirect past the dispatcher.
    const externalBefore = stub.external.length;
    const forwardedBefore = forwarded.length;
    const relative = await page.evaluate(() =>
      fetch("/api/v1/auth/login", { method: "POST", body: JSON.stringify({ email: "nobody@atelier.example", password: "x" }) }).then(
        (r) => `status ${r.status}`,
        () => "rejected",
      ),
    );
    expect(relative).toBe("rejected");
    expect(seen.filter((u) => new URL(u).pathname === "/local-complete")).toEqual([]);
    expect(forwarded.length - forwardedBefore).toBe(1);
    expect(new URL(forwarded[forwarded.length - 1]).pathname).toMatch(/\/api\/v1\/auth\/login$/);
    expect(stub.external.length).toBe(externalBefore);
    expect(stub.who.size).toBe(0);
  });
});
