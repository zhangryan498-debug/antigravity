// A1r2 F1-S2: end-to-end coverage of the tenant "Default model" setting (API 设置).
// The real offline backend (SQLite in-memory) handles sign-up, login, members and
// migration. `GET/PATCH /ai/settings`, `GET /ai/models` and both generate endpoints
// are answered by a local stateful stub (page.route) keyed by tenant and user, so
// every scenario is deterministic. Any request that leaves 127.0.0.1/localhost is
// aborted and counted; every test asserts that count stays 0.
import { test, expect, type Locator, type Page, type Route } from "@playwright/test";

type Fulfil = Parameters<Route["fulfill"]>[0];
type Model = { modelId: string; displayName: string };
type Tenant = { provider: string; region: string; eligible: Model[]; defaultId: string | null };
type Held = { release: () => void; done: Promise<void> };

const PASSWORD = "StrongPass!2026";
const A: Model = { modelId: "m-a", displayName: "Model A" };
const B: Model = { modelId: "m-b", displayName: "Model B" };
const C: Model = { modelId: "m-c", displayName: "Model C" };
const Z: Model = { modelId: "m-z", displayName: "Zeta Model" };
const T2: Model = { modelId: "m-t2", displayName: "Tenant Two Model" };

const json = (status: number, body: unknown): Fulfil => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const fail = (status: number, code: string, message: string): Fulfil => json(status, { error: { code, message } });
const tenant = (over: Partial<Tenant> = {}): Tenant => ({ provider: "openai", region: "cn-test", eligible: [A, B], defaultId: "m-a", ...over });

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
  /** The reply is computed when the request arrives (old context), then held until released. */
  async reply(route: Route, hold: boolean, reply: Fulfil) {
    if (hold) {
      let release = () => {};
      const gate = new Promise<void>((r) => (release = r));
      const done = gate.then(() => route.fulfill(reply).catch(() => {}));
      this.held.push({ release, done });
      return done;
    }
    return route.fulfill(reply);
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

async function setup(page: Page): Promise<Stub> {
  const stub = new Stub();
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return route.fallback();
    stub.external.push(url.href);
    return route.abort();
  });
  // Pass-through to the real backend; only records which token belongs to which user.
  await page.route(/\/api\/v1\/auth\/(login|register)$/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { token?: string; tenant?: { id?: string } };
    const email = String((route.request().postDataJSON() as { email?: string }).email ?? "");
    if (res.ok() && body.token && body.tenant?.id) stub.who.set(body.token, { email, tenantId: body.tenant.id });
    return route.fulfill({ response: res, json: body });
  });
  await page.route("**/api/v1/tenants/*/ai/settings", async (route) => {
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
  });
  await page.route("**/api/v1/tenants/*/ai/models", (route) => {
    stub.modelReads += 1;
    const reply = json(200, stub.modelsBody(stub.tenantOf(route.request().url()), stub.emailOf(route)));
    return stub.reply(route, stub.holding.models, reply);
  });
  await page.route(/\/api\/v1\/tenants\/[^/]+\/suggestions\/(batch-)?generate$/, (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = route.request().postDataJSON() as Record<string, unknown>;
    const email = stub.emailOf(route);
    stub.generates.push({ email, path, body });
    stub.pins.set(email, typeof body.model === "string" ? body.model : null);
    return route.fulfill(accepted(path, body));
  });

  await page.goto("/");
  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "云端与 AI" }).click();
  await expect(page.getByTestId("server-health-badge")).toContainText("服务端已就绪 (SQLITE)");
  return stub;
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

const listbox = (page: Page) => page.getByRole("listbox", { name: "[Model]" });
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
    await expect.poll(() => stub.held.length).toBeGreaterThan(0);
    stub.holding.settings = false;
    Object.assign(t1, { provider: "provider-two", region: "region-two", eligible: [Z, C], defaultId: "m-z" });
    await openSettings(page);
    await expectContext(page, "provider-two", "region-two", [Z, C], "m-z");
    await stub.releaseAll();
    await page.waitForTimeout(300);
    await expect(box(page)).toHaveAttribute("data-state", "editable");
    await expectContext(page, "provider-two", "region-two", [Z, C], "m-z");

    // 2. GET /ai/models held across a provider/region change (user B, read-only route).
    await logout(page);
    await login(page, emailB);
    stub.holding.models = true;
    await openSettings(page);
    await expect(box(page)).toHaveAttribute("data-state", "loading");
    await expect.poll(() => stub.held.length).toBeGreaterThan(0);
    stub.holding.models = false;
    Object.assign(t1, { provider: "provider-three", region: "region-three", eligible: [C, A, B], defaultId: "m-b" });
    await openSettings(page);
    await expectContext(page, "provider-three", "region-three", [C, A, B], "m-b");
    await stub.releaseAll();
    await page.waitForTimeout(300);
    await expect(box(page)).toHaveAttribute("data-state", "read-only");
    await expectContext(page, "provider-three", "region-three", [C, A, B], "m-b");

    // 3. GET /ai/models held across a tenant switch (B in tenant 1 -> new tenant 2).
    stub.holding.models = true;
    await openSettings(page);
    await expect(box(page)).toHaveAttribute("data-state", "loading");
    await expect.poll(() => stub.held.length).toBeGreaterThan(0);
    await logout(page);
    stub.holding.models = false;
    stub.fresh = () => tenant({ provider: "tenant-two-provider", region: "tenant-two-region", eligible: [T2], defaultId: "m-t2" });
    const emailD = await register(page, "ctxD");
    await openSettings(page);
    await expectContext(page, "tenant-two-provider", "tenant-two-region", [T2], "m-t2");
    await stub.releaseAll();
    await page.waitForTimeout(300);
    await expect(box(page)).toHaveAttribute("data-state", "editable");
    await expectContext(page, "tenant-two-provider", "tenant-two-region", [T2], "m-t2");
    expect(emailD).not.toBe(emailA);

    // 4. GET /ai/settings held across a tenant switch (D in tenant 2 -> A in tenant 1).
    stub.holding.settings = true;
    await openSettings(page);
    await expect(box(page)).toHaveAttribute("data-state", "loading");
    await expect.poll(() => stub.held.length).toBeGreaterThan(0);
    await logout(page);
    stub.holding.settings = false;
    await login(page, emailA);
    await openSettings(page);
    await expectContext(page, "provider-three", "region-three", [C, A, B], "m-b");
    await stub.releaseAll();
    await page.waitForTimeout(300);
    await expect(box(page)).toHaveAttribute("data-state", "editable");
    await expectContext(page, "provider-three", "region-three", [C, A, B], "m-b");

    expect(stub.patches).toHaveLength(0);
    expect(stub.external).toEqual([]);
  });

  test("A changes the tenant default; B follows it, C keeps an accepted pin; B is read-only with zero saves", async ({ page }) => {
    test.setTimeout(180_000);
    const stub = await setup(page);
    const emailA = await register(page, "userA");
    await page.getByRole("button", { name: "将当前本地数据迁入服务端" }).click();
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
    await expect(box(page).getByText("缺少 tenant:manage 权限，当前用户无法修改租户默认模型；目前为只读视图。")).toBeVisible();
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

    expect(stub.patches).toHaveLength(2);
    expect(stub.external).toEqual([]);
  });
});
