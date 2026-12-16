import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createServer } from "vite";
import { guardBrowser, startCustomStack, stallTest, observeDebits } from "../../scripts/s11-custom-wire-stub.mjs";

test.use({serviceWorkers: "block", screenshot: "off", video: "off", trace: "off"});
type Stack = Awaited<ReturnType<typeof startCustomStack>>;

async function offline(run: (stack: Stack) => Promise<void>, page: Page) {
  test.setTimeout(90000);
  const stack = await startCustomStack(createServer);
  const debits = observeDebits();
  try {
    await guardBrowser(page, stack.origin, stack.counts);
    await run(stack);
  } finally {
    const sharedDebits = debits();
    try { await page.close(); } finally { await stack.shutdown(); }
    const {counts, calls, ports} = stack;
    console.log("[s11-f4-egress]", ...Object.entries(counts).map(([key, n]) => key + "=" + n),
      "sharedDebits=" + sharedDebits, "ports=" + ports.join(","));
    expect(sharedDebits).toBe(0);
    expect(counts).toMatchObject({browserExternal: 0, realHostAttempts: 0, nonLoopbackRejected: 0});
    expect(calls).toHaveLength(counts.sends);
  }
}

test("confirmed private Test, quota, lifetime and held hosts", async ({page}) => offline(async stack => {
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

  const admin = await member("admin");
  const api = async (user: typeof actor, path: string, status: number, body?: object) => {
    const token = await repo.createSession(user.userId, tenantId);
    const response = await fetch(local + "/api/v1/tenants/" + tenantId + path, {
      method: body ? "POST" : "GET", redirect: "error", body: JSON.stringify(body),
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
  const viewer = await member("viewer");
  await custom(actor, {kind: "policy", enabled: true, ceilingMicros: null, timezone: "UTC"});
  const config = {name: "Private gateway", protocol: "openai-compatible", baseUrl};
  const {configRef} = await custom(actor, {kind: "create", ...config, apiKey: randomUUID()});
  const ref = {configRef, revision: 1};
  await custom(actor, {kind: "consent", ...ref, category: "products"});
  await custom(actor, {kind: "price", ...ref, model: "alpha", input: 1, output: 2});
  const path = (id = configRef, rev = 1) => "/ai/custom-configs/" + id + "/" + rev + "/test";
  const confirmed = {model: "alpha", confirmed: true};
  const target = {kind: "product", productId: "p-shirt", field: "description"};
  const generate = (id: string, status: number) =>
    api(actor, "/suggestions/generate", status, {target, configRef: id, revision: 1, model: "alpha"});
  const panel = page.locator(".custom-endpoints");
  const card = (name: string) => panel.locator(".custom-endpoints__card").filter({has: page.getByRole("heading", {name, exact: true})});
  const current = card(config.name);
  const button = (name: string) => page.getByRole("button", {name, exact: true});
  const open = () => button("展开 API 设置").click();
  const start = button("Test connection");
  const send = button("Confirm and send test");
  const pick = page.getByLabel("Choose a model to test");
  const passed = 'Test passed. The endpoint returned {"ok": true} and matched model "alpha".';
  const expired = "No current test result (expired or configuration revision changed).";
  const keyless = "Keyless local loopback mode is enabled for this configuration: no API key header will be sent with this test.";
  const wire = (authenticated = true) => {
    expect(calls.at(-1)).toMatchObject({action: "test", model: "alpha", maxTokens: 16, syntheticOnly: true,
      authenticated, authHeaders: authenticated ? 1 : 0});
  };
  const noWrites = () => {
    for (const table of ["suggestions", "ai_model_preferences", "custom_ai_pins"]) {
      expect(repo.db.prepare("SELECT count(*) AS n FROM " + table).get().n, table).toBe(0);
    }
  };
  const disclosure = async (name = config.name, url = baseUrl) => {
    const scope = card(name);
    await scope.getByRole("button", {name: "Test connection"}).click();
    const notice = "Sends one short made-up message to " + url + " using your key. None of your store data is sent. The provider may charge for about 200 tokens.";
    const line = scope.getByText(notice, {exact: true});
    await expect(line).toBeVisible();
    expect(await line.textContent()).toBe(notice);
    if (url === baseUrl) await expect(scope.getByText(keyless)).toHaveCount(0);
    else {
      await expect(scope.getByText(keyless, {exact: true})).toBeVisible();
      expect(await line.evaluate(el => el.nextElementSibling?.textContent)).toBe(keyless);
    }
    await pick.fill("alpha");
  };
  const submit = async (status: number, id = configRef) => {
    const before = calls.length;
    const pending = page.waitForResponse(r => r.url().endsWith(path(id)) && r.request().method() === "POST");
    await send.click();
    const response = await pending;
    expect(response.request().postDataJSON()).toMatchObject(confirmed);
    const data = await response.json();
    expect(response.status(), data.error?.code).toBe(status);
    expect(calls).toHaveLength(before + (status === 429 ? 0 : 1));
    if (status !== 429) wire(id === configRef);
    noWrites();
    return data;
  };
  const refresh = async (id: string, rev = 1) => {
    await button("收起 API 设置").click();
    const pending = page.waitForResponse(r => r.url().endsWith(path(id, rev)) && r.request().method() === "GET");
    await open();
    const result = await pending;
    expect(result.status()).toBe(200);
    return result.json();
  };

  // A viewer fails the role check. An AI-capable admin cannot distinguish private and stale refs.
  await login("viewer");
  await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();
  await open();
  await expect(start).toHaveCount(0);
  await api(viewer, path(), 403, confirmed);
  await login("admin");
  await open();
  await expect(button("Add configuration")).toBeEnabled();
  await expect(start).toHaveCount(0);
  await expect(current).toHaveCount(0);
  expect((await api(admin, path(), 409, confirmed)).error.code).toBe("CONFIG_UNAVAILABLE");
  await login("owner");
  await button("同步当前改动到服务端").click();
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r2");
  await open();
  const posts: string[] = [];
  page.on("request", r => { if (r.method() === "POST" && r.url().endsWith("/test")) posts.push(r.method()); });
  await start.click();
  await expect(current).toContainText("This configuration has no default model ID. Pick a preset model or enter a valid model ID to run the connection test.");
  await expect(pick).toHaveValue("");
  await expect(current).toContainText("Select or enter a model ID before confirming the test.");
  await expect(send).toBeDisabled();
  await pick.fill("alpha");
  await expect(send).toBeEnabled();
  await button("Cancel").click();
  await expect(send).toHaveCount(0);
  expect(posts).toHaveLength(0);
  await api(actor, path(), 422, {confirmed: false, model: "alpha"});
  await api(actor, path(), 422, {confirmed: true});
  await api(actor, path(configRef, 2), 409, confirmed);

  // Exercise the hold with valid product consent so generation reaches the host check.
  const heldRefs: string[] = [];
  for (const name of ["dashscope", "dashscope-intl"]) {
    await button("Add configuration").click();
    await panel.getByLabel("Configuration name", {exact: true}).fill(name);
    await panel.getByLabel("Server base URL", {exact: true}).fill("https://" + name + ".aliyuncs.com");
    await panel.getByLabel("API credential", {exact: true}).fill(randomUUID());
    const saved = page.waitForResponse(r => r.url().endsWith("/custom-configs") && r.request().method() === "POST");
    await button("Save configuration").click();
    const result = await saved;
    expect(result.status()).toBe(201);
    const held = (await result.json()).configRef;
    heldRefs.push(held);
    await expect(panel).toContainText("Saved offline (inactive). Live model listing was skipped because this host is currently held pending qualification checks. No outbound request was sent.");
    await expect(card(name)).toContainText("Inactive (held host)");
    await expect(card(name).getByRole("button", {name: "Test connection"})).toBeDisabled();
    await custom(actor, {kind: "consent", configRef: held, revision: 1, category: "products"});
    expect((await api(actor, path(held), 422, confirmed)).error.code).toBe("OUTBOUND_DESTINATION_DENIED");
    expect((await generate(held, 422)).error.code).toBe("OUTBOUND_DESTINATION_DENIED");
  }
  noWrites();
  expect(stack.counts.sends).toBe(0);

  // Freeze only the server's Test clock. Hold the first actual wire response until the second request is denied.
  script.now = Date.now();
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  script.gate = {enter: entered.resolve, release: release.promise};
  const first = api(actor, path(), 200, confirmed);
  try {
    await Promise.race([entered.promise, first.then(() => { throw Error("Test missed gate"); })]);
    expect((await api(actor, path(), 429, confirmed)).error.code).toBe("TEST_RATE_LIMITED");
    expect(calls).toHaveLength(1);
    wire();
  } finally {
    release.resolve();
    delete script.gate;
    await first;
  }
  for (const identity of ["equal", "mismatch", "missing", "empty", "whitespace"]) {
    script.identity = identity;
    await disclosure();
    const pass = identity === "equal" || identity === "mismatch";
    const data = await submit(pass ? 200 : 502);
    if (pass) {
      expect(data).toMatchObject({testPassed: true, identityStatus: identity === "equal" ? "verified" : "unverified_model_identity"});
      await expect(current).toContainText(identity === "equal" ? passed :
        'Test passed — unverified model identity. The endpoint returned {"ok": true}, but returned model "other" instead of requested "alpha". This result is never counted as verified.');
    } else {
      expect(data.error).toMatchObject({code: "PROVIDER_IDENTITY_INVALID", retryable: false});
      await expect(current).toContainText("Test failed (model identity check): the endpoint returned a missing or empty model identity.");
    }
  }
  script.identity = "equal";
  for (const failedCheck of ["json_parse", "ok_field_mismatch"]) {
    script.invalidTest = failedCheck;
    script.canary = "raw-" + failedCheck + randomUUID();
    await disclosure();
    const data = await submit(502);
    expect(data.error).toMatchObject({code: "TEST_RESPONSE_INVALID", retryable: false, failedCheck});
    await expect(current).toContainText(failedCheck === "json_parse"
      ? "Test failed (JSON parse check): the endpoint's reply could not be parsed as a JSON object. Raw reply text is not stored."
      : 'Test failed (required {"ok": true} field check): the endpoint returned JSON, but it did not contain "ok": true. Raw reply text is not stored.');
    expect(JSON.stringify([data, await api(actor, path(), 200)])).not.toContain(script.canary);
    expect(await stack.dbContains(configRef)).toBe(true);
    expect(await stack.dbContains(script.canary)).toBe(false);
    await expect(page.locator("body")).not.toContainText(script.canary);
  }
  delete script.invalidTest;
  const spend = () => repo.db.prepare("SELECT spend_units FROM custom_ai_daily_spend").all();
  const before = spend();
  expect(before).toHaveLength(1);
  await disclosure();
  expect(await stallTest(script, async () => {
    expect((await submit(504)).error.code).toBe("PROVIDER_TIMEOUT");
  })).toEqual([15000]);
  await expect(current).toContainText("Test failed (15-second timeout check): the server did not respond within 15 seconds. Do not assume this test was free upstream; because the outcome is unclear, it is not counted in your spend or usage totals.");
  expect(spend()).toEqual(before);
  await disclosure();
  await submit(200);
  await expect(current).toContainText(passed);
  expect(calls).toHaveLength(10);
  await disclosure();
  expect((await submit(429)).error.code).toBe("TEST_RATE_LIMITED");
  await expect(panel).toContainText("Test limit reached for this configuration");
  expect(calls).toHaveLength(10);

  const edit = {kind: "edit", ...ref, ...config};
  await custom(actor, {...edit, presetModels: ["beta"]});
  expect((await refresh(configRef)).expiresInMs).toBe(86400000);
  await expect(current).toContainText(passed);
  await custom(actor, {kind: "price", ...ref, model: "alpha", input: 3, output: 4});
  expect((await refresh(configRef)).lastResult.testPassed).toBe(true);
  await expect(current).toContainText(passed);

  const loopback = "http://127.0.0.1:" + stack.ports[0];
  const localName = "Keyless";
  const localRef = (await custom(actor, {kind: "create", name: localName, baseUrl: loopback, protocol: config.protocol, apiKey: null})).configRef;
  await refresh(localRef);
  await disclosure(localName, loopback);
  await submit(200, localRef);
  await expect(card(localName)).toContainText(passed);
  expect((await api(actor, path(), 429, confirmed)).error.code).toBe("TEST_RATE_LIMITED");
  // Repoint the same held ref to the fixture. Its pre-send denial must leave all ten slots available.
  const restored = await custom(actor, {kind: "edit", configRef: heldRefs[0], revision: 1,
    name: "dashscope", protocol: config.protocol, baseUrl, apiKey: randomUUID()});
  expect(restored).toMatchObject({configRef: heldRefs[0], revision: 2});
  const restoredPath = path(heldRefs[0], 2);
  for (let i = 0; i < 10; i++) {
    await api(actor, restoredPath, 200, confirmed);
    wire();
  }
  expect((await api(actor, restoredPath, 429, confirmed)).error.code).toBe("TEST_RATE_LIMITED");
  expect(calls).toHaveLength(21);
  noWrites();
  expect((await generate(configRef, 200)).suggestion.content).toBe("Offline suggestion");
  expect(calls.at(-1).action).toBe("generate");
  await custom(actor, {...edit, defaultModelId: "beta"});
  expect((await refresh(configRef, 2)).lastResult).toBeNull();
  await expect(current).toContainText(expired);
  await api(actor, path(), 409, confirmed);
  script.now += 86400000 - 10000;
  expect((await refresh(localRef)).expiresInMs).toBe(10000);
  await expect(card(localName)).toContainText(passed);
  script.now += 10000;
  expect((await refresh(localRef)).lastResult).toBeNull();
  await expect(card(localName)).toContainText(expired);
  expect(calls).toHaveLength(22);
}, page));
