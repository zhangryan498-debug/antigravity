import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createServer } from "vite";
import { guardBrowser, startCustomStack, stallGeneration, observeDebits } from "../../scripts/s11-custom-wire-stub.mjs";

test.use({serviceWorkers: "block", screenshot: "off", video: "off", trace: "off"});
type Stack = Awaited<ReturnType<typeof startCustomStack>>;

async function offline(run: (stack: Stack) => Promise<void>, page?: Page) {
  test.setTimeout(90000);
  const stack = await startCustomStack(createServer, true);
  const debits = observeDebits();
  try {
    if (page) await guardBrowser(page, stack.origin, stack.counts);
    await run(stack);
  } finally {
    const sharedDebits = debits();
    try { await page?.close(); } finally { await stack.shutdown(); }
    const {counts, calls, ports} = stack;
    console.log("[s11-f4-egress]", ...Object.entries(counts).map(([key, n]) => key + "=" + n),
      "sharedDebits=" + sharedDebits, "ports=" + ports.join(","));
    expect(sharedDebits).toBe(0);
    expect(counts).toMatchObject({browserExternal: 0, realHostAttempts: 0, nonLoopbackRejected: 0});
    expect(calls).toHaveLength(counts.sends);
  }
}

test("usage, pricing, timeout and private daily alert delivery", async ({page}) => offline(async stack => {
  const {repo, origin, local, baseUrl, script, calls, custom} = stack;
  page.setDefaultTimeout(8000);
  const password = randomUUID();
  const owner = await repo.registerUserWithTenant({email: "owner@fixture.example", password, displayName: "Owner", tenantName: "Offline"});
  const tenantId = owner.tenant.id;
  const actor = {tenantId, userId: owner.user.id};
  const member = async (role: string) => {
    const {userId} = await repo.upsertMemberRole({tenantId, email: role + "@fixture.example", password, role});
    return {tenantId, userId};
  };
  const editor = await member("editor");
  const admin = await member("admin");
  const api = async (user: typeof actor, path: string, status: number, body?: object, method = "POST") => {
    const token = await repo.createSession(user.userId, tenantId);
    const response = await fetch(local + "/api/v1/tenants/" + tenantId + path, {
      method: body ? method : "GET", redirect: "error", body: JSON.stringify(body),
      headers: {Authorization: "Bearer " + token, "Content-Type": "application/json"},
    });
    const data = await response.json();
    expect(response.status, path + " " + data.error?.code).toBe(status);
    return data;
  };
  const login = async (name: string) => {
    await page.context().clearCookies();
    const result = await page.request.post(origin + "/api/v1/auth/login", {headers: {origin},
      data: {tenantId, email: name + "@fixture.example", password}});
    expect(result.status()).toBe(200);
    await page.goto(origin);
    await page.evaluate(session => sessionStorage.setItem("businesshub-cloud-session:v1", JSON.stringify(session)), await result.json());
    await page.reload();
    await page.getByRole("navigation", {name: "主导航"}).getByRole("button", {name: "云端与 AI"}).click();
  };
  await custom(actor, {kind: "policy", enabled: true, ceilingMicros: 100, timezone: "UTC"});
  async function setup(user: typeof actor) {
    const {configRef} = await custom(user, {kind: "create", name: "Private gateway", protocol: "openai-compatible",
      baseUrl, supportsReasoningEffort: true, apiKey: randomUUID()});
    const ref = {configRef, revision: 1};
    await custom(user, {kind: "consent", ...ref, category: "products"});
    for (const [model, input, output] of [["alpha", 1, 2], ["beta", 2, 4], ["free", 0, 0], ["unknown", null, null]]) {
      await custom(user, {kind: "price", ...ref, model, input, output});
    }
    return ref;
  }
  const ref = await setup(actor);
  const other = await setup(editor);
  await login("owner");
  await page.getByRole("button", {name: "同步当前改动到服务端"}).click();
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r2");
  const target = {kind: "product", productId: "p-shirt", field: "description"};
  const path = "/suggestions/generate";
  const budget = async () => (await api(actor, "/ai-budget", 200)).spentTodayUsdMicros;
  const balances = () => Object.fromEntries(repo.db.prepare("SELECT user_id, spend_units FROM custom_ai_daily_spend WHERE tenant_id=?")
    .all(tenantId).map((row: {user_id: string; spend_units: string}) => [row.user_id, Number(row.spend_units + "e-324")]));
  const alerts = async (user: typeof actor) => (await api(user, "/ai/custom-alerts", 200)).alerts;
  await api(actor, path, 201, {target, provider: "openai"});
  expect(calls.at(-1).route).toBe("legacy");
  const before = await budget();
  await api(actor, "/ai/settings", 200, {provider: "openai", region: "global", apiKey: randomUUID()}, "PATCH");
  const official = await api(actor, path, 201, {target, provider: "openai", model: stack.modelId});
  expect(calls.at(-1)).toMatchObject({route: "official", model: stack.modelId, authenticated: true});
  expect(official.suggestion.cost).toEqual({inputTokens: 10, outputTokens: 5, estimatedUsdMicros: 55});
  expect(await budget()).toBe(before + 55);
  expect(balances()).toEqual({});
  await page.getByLabel("目标商品").selectOption("p-shirt");
  await page.getByLabel("商品目标字段").selectOption("description");
  await page.getByRole("combobox", {name: "Custom endpoint configuration"}).selectOption(ref.configRef);
  const model = page.getByRole("textbox", {name: "Model ID", exact: true});
  async function generate(id = "alpha", status = 200) {
    await model.fill(id);
    await page.getByRole("combobox", {name: "Reasoning effort"}).selectOption("high");
    const pending = page.waitForResponse(r => r.url().endsWith(path));
    await page.getByRole("button", {name: "生成文案建议"}).click();
    const response = await pending;
    const data = await response.json();
    expect(response.status(), data.error?.code).toBe(status);
    expect(calls.at(-1)).toMatchObject({action: "generate", model: id, reasoningEffort: "high", maxTokens: 512});
    if (status !== 200) return data.error;
    await expect(model).toHaveValue("");
    expect(data.suggestion.content).toBe("Offline suggestion");
    return data.custom;
  }
  for (const usage of ["absent", "partial", "negative", "decimal", "nonnumeric"]) {
    script.usage = usage;
    const result = await generate();
    const absent = usage === "absent";
    expect(result).toMatchObject({usageStatus: absent ? "absent" : "malformed_usage", spendCalculated: false});
    expect(result).not.toHaveProperty("costUsd");
    await expect(page.getByRole("alert").filter({hasText: absent ? "Token counts were not returned" : "malformed usage"})).toBeVisible();
    expect(balances()).toEqual({});
  }
  script.usage = "normal";
  expect(await stallGeneration(script, () => generate("alpha", 504))).toMatchObject({code: "PROVIDER_TIMEOUT"});
  await expect(page.getByRole("alert").filter({hasText: "Do not assume this request was free upstream"})).toBeVisible();
  const unpriced = await generate("unknown");
  expect(unpriced).toMatchObject({usageStatus: "returned", spendCalculated: false});
  expect(unpriced).not.toHaveProperty("costUsd");
  expect(balances()).toEqual({});
  expect(await generate("free")).toMatchObject({usageStatus: "returned", spendCalculated: true, costUsd: 0});
  expect(await alerts(actor)).toEqual([]);
  const dialog = page.getByRole("dialog");
  const notice = page.getByRole("status").filter({hasText: "Daily spend alert"});
  async function checkAlert(percent: number, total: string) {
    await expect(notice).toContainText("Daily spend alert (" + percent + "%)");
    await expect(dialog).toHaveAccessibleName(new RegExp("^" + percent + "%"));
    for (const item of [notice, dialog]) {
      await expect(item).toBeVisible();
      await expect(item).toContainText(total + " of");
      await expect(item).not.toContainText(/Private gateway|alpha|beta|fixture|custom\.example/i);
      for (const id of [ref.configRef, other.configRef, actor.userId, editor.userId]) await expect(item).not.toContainText(id);
    }
    await dialog.getByRole("button", {name: "Dismiss"}).click();
    await expect(page.getByRole("dialog", {name: new RegExp("^" + percent + "%")})).toHaveCount(0);
  }
  await api(editor, "/ai/custom-alerts", 403);
  await api(editor, path, 200, {...other, target, model: "alpha"});
  expect(await generate()).toMatchObject({costUsd: 0.00002, inputTokens: 10, outputTokens: 5});
  expect(balances()).toEqual({[actor.userId]: 20, [editor.userId]: 20});
  expect(await alerts(actor)).toEqual([]);
  expect(await generate("beta")).toMatchObject({costUsd: 0.00004});
  await checkAlert(80, "$0.00008");
  expect(await alerts(actor)).toEqual([]);
  await generate();
  await checkAlert(100, "$0.0001");
  await generate();
  expect(balances()).toEqual({[actor.userId]: 100, [editor.userId]: 20});
  expect(await budget()).toBe(before + 55);
  expect(await alerts(actor)).toEqual([]);
  await expect(dialog).toHaveCount(0);
  expect(await alerts(admin)).toMatchObject([{threshold: 80, totalUsdMicros: 120}, {threshold: 100, totalUsdMicros: 120}]);
  await login("admin");
  await checkAlert(80, "$0.00012");
  await checkAlert(100, "$0.00012");
  for (const user of [actor, admin]) {
    const summary = await api(user, "/ai/custom-alerts", 200);
    expect(summary.alerts).toEqual([]);
    for (const threshold of [80, 100]) {
      expect(await api(user, "/ai/custom-alerts/ack", 200, {localDay: summary.localDay, threshold}))
        .toEqual({claimed: false, alert: null});
    }
  }
}, page));

test("four server routes admit bursts and 1025 buckets including upstream failures", async () => offline(async stack => {
  const {round, calls, script} = stack;
  const start = Date.now();
  for (let i = 0; i < 1085; i++) {
    const mode = i % 4;
    script.status = [200, 429, 503, 200][mode];
    script.disconnect = mode === 3;
    const results = await round(Math.max(0, i - 60));
    for (const [index, result] of results.entries()) {
      if (!mode) expect(result.status).toBe("fulfilled");
      else expect(result).toMatchObject({status: "rejected", reason: {statusCode: 502,
        code: mode === 3 && index < 2 ? "OUTBOUND_NETWORK_ERROR" : "PROVIDER_HTTP_ERROR"}});
    }
  }
  expect(Date.now() - start).toBeLessThan(60000);
  for (const key of ["generate", "list", "official", "legacy"]) {
    const rows = calls.filter((row: {route: string; action: string}) => (row.route === "custom" ? row.action : row.route) === key);
    expect(rows).toHaveLength(1085);
    if (key === "generate" || key === "list") expect(new Set(rows.map((row: {hostname: string}) => row.hostname)).size).toBe(1025);
  }
  console.log("[s11-f4-rate] routes=4 requestsPerRoute=1085 buckets=1025 local429=0");
}));
