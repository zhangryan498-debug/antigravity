import { expect, test as base, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { IncomingMessage, type ClientRequest, type RequestOptions } from "node:http";
import { Socket, type AddressInfo } from "node:net";
import { createBusinessHubServer } from "../../server/dist/app.js";
import { SqliteRepository } from "../../server/dist/db/repository.js";
import { OutboundClient } from "../../server/dist/modules/outbound.js";

const origin = "https://models.example.com";
const name = "Private fixture";
const saved = "Saved. Models listed; generation not yet tested.";
const keyless = "Keyless local loopback mode is enabled for this configuration: no API key header will be sent with this test.";
const panel = (p: Page) => p.locator(".custom-endpoints");
const button = (p: Page, label: string) => panel(p).getByRole("button", {name: label, exact: true});
const field = (p: Page, label: string) => panel(p).getByLabel(label, {exact: true});
const toggle = (p: Page) => field(p, "Allow members to configure private custom endpoints");
const edit = (p: Page) => button(p, "Edit configuration");
const save = (p: Page) => button(p, "Save configuration");
const testButton = (p: Page) => button(p, "Test connection");
const passed = (p: Page) => panel(p).getByText(/^Test passed\. /);

// Only the provider boundary is synthetic. Both transports terminate here, including loopback.
function provider() {
  const wire = {
    discoveries: 0, tests: 0, authenticated: false,
    models: {data: [{id: "alpha"}, {id: "alpha"}, {id: "bad?"}, {id: "beta"}]} as unknown,
    model: "alpha", content: '{"ok":true}',
  };
  const request = (options: RequestOptions, receive: (response: IncomingMessage) => void) => {
    const req = new EventEmitter() as ClientRequest;
    const response = new IncomingMessage(new Socket());
    response.statusCode = 200;
    response.headers = {"content-type": "application/json"};
    req.destroy = () => { response.destroy(); return req; };
    req.end = (() => {
      const listing = options.method === "GET";
      if (listing) wire.discoveries++;
      else {
        wire.tests++;
        wire.authenticated = Object.keys(options.headers ?? {}).some(h => h.toLowerCase() === "authorization");
      }
      queueMicrotask(() => {
        req.emit("finish");
        receive(response);
        response.push(Buffer.from(JSON.stringify(listing ? wire.models : {
          model: wire.model, choices: [{message: {content: wire.content}}],
        })));
        response.complete = true;
        response.push(null);
      });
      return req;
    }) as ClientRequest["end"];
    return req;
  };
  const transport = {
    allowCustomLoopback: true,
    lookup: async () => [{address: "93.184.216.34", family: 4}],
    httpRequest: request as unknown as typeof import("node:http").request,
    httpsRequest: request as unknown as typeof import("node:https").request,
  };
  return {wire, transport};
}

async function open(page: Page) {
  await page.getByRole("navigation", {name: "主导航"}).getByRole("button", {name: "云端与 AI"}).click();
  await page.getByRole("button", {name: "展开 API 设置"}).click();
  await expect(toggle(page)).toBeEnabled();
}

async function fixture(page: Page, ui: string) {
  const repo = new SqliteRepository(":memory:");
  const keys = {activeVersion: "1", keys: {"1": randomUUID()}};
  const {wire, transport} = provider();
  let clockNow: number | null = null;
  const server = createBusinessHubServer({repo, aiCredentialKeys: keys, corsOrigin: ui,
    outboundClient: new OutboundClient(transport), customTestTransport: transport,
    customTestNow: () => clockNow ?? Date.now()});
  const password = randomUUID();
  const email = "owner@fixture.example";
  const {tenant, user} = await repo.registerUserWithTenant({email, password, displayName: "Owner", tenantName: "Offline"});
  const actor = {tenantId: tenant.id, userId: user.id};
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const local = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const ai = local + "/api/v1/tenants/" + tenant.id + "/ai/custom-";
  const external: string[] = [];
  const sent: string[] = [];
  await page.context().route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== ui) {
      external.push(url.hostname);
      return route.abort();
    }
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (req.method() === "POST") sent.push(url.pathname);
    const response = await route.fetch({url: local + url.pathname + url.search, maxRedirects: 0});
    await route.fulfill({response});
  });
  return {
    wire, repo, actor, ai, sent, keys, password,
    async startClock(initialMs = Date.now()) {
      clockNow = initialMs;
      // Allow real time to pass between installing the clock and pausing it.
      await page.clock.install({time: clockNow - 60_000});
      await page.clock.pauseAt(clockNow);
      return clockNow;
    },
    async advanceClock(ms: number) {
      if (clockNow === null) throw new Error("Clock not started; call startClock() first.");
      clockNow += ms;
      await page.clock.fastForward(ms);
      return clockNow;
    },
    async login(account = email) {
      await page.goto("/");
      await page.getByRole("navigation", {name: "主导航"}).getByRole("button", {name: "云端与 AI"}).click();
      await page.getByRole("tab", {name: "登录已有租户"}).click();
      await page.getByLabel("邮箱账号").fill(account);
      await page.getByLabel("登录密码（至少 8 位）").fill(password);
      await page.getByRole("button", {name: "登录服务端"}).click();
      await page.getByRole("button", {name: "展开 API 设置"}).click();
      await expect(page.getByRole("button", {name: "收起 API 设置"})).toBeVisible();
    },
    async close() {
      await page.context().unrouteAll({behavior: "wait"});
      await new Promise<void>(resolve => {server.close(() => resolve()); server.closeAllConnections();});
      await repo.close();
      expect(external).toEqual([]);
    },
  };
}

const test = base.extend<{api: Awaited<ReturnType<typeof fixture>>}>({
  api: async ({page, baseURL}, provide) => {
    const api = await fixture(page, new URL(baseURL!).origin);
    try { await api.login(); await expect(toggle(page)).toBeEnabled(); await provide(api); } finally { await api.close(); }
  },
});

async function enable(page: Page) {
  await toggle(page).click(); await expect(toggle(page)).toBeChecked();
  await expect(button(page, "Add configuration")).toBeEnabled();
}

async function create(page: Page, url = origin, key = randomUUID()) {
  await enable(page);
  await button(page, "Add configuration").click();
  await field(page, "Configuration name").fill(name);
  await field(page, "Server base URL").fill(url);
  await field(page, "API credential").fill(key);
  await save(page).click();
  await expect(edit(page)).toBeEnabled();
}

test("workspace opt-in, manager policy, member redaction and denied roles", async ({page, api}) => {
  await expect(toggle(page)).not.toBeChecked();
  await expect(button(page, "Add configuration")).toHaveCount(0);
  await enable(page);
  await field(page, "Daily spend alert ceiling (USD)").fill("2");
  await button(page, "Save daily spend ceiling").click();
  await expect(toggle(page)).toBeEnabled();
  for (const role of ["owner", "admin", "editor", "merchandiser", "operator", "reviewer", "viewer"] as const) {
    const userId = role === "owner" ? api.actor.userId : (await api.repo.upsertMemberRole({
      tenantId: api.actor.tenantId, email: role + "@fixture.example", role, password: api.password,
    })).userId;
    const token = await api.repo.createSession(userId, api.actor.tenantId);
    const response = await fetch(api.ai + "policy", {headers: {Authorization: "Bearer " + token}});
    const denied = role === "viewer" || role === "reviewer";
    expect(response.status).toBe(denied ? 403 : 200);
    if (!denied) expect(await response.json()).toEqual({enabled: true, ceilingMicros: role === "admin" || role === "owner" ? 2000000 : null,
      timezone: role === "admin" || role === "owner" ? expect.any(String) : null});
  }
  await button(page, "Clear daily spend ceiling").click();
  await expect(field(page, "Daily spend alert ceiling (USD)")).toHaveValue("");
  await toggle(page).click();
  await expect(toggle(page)).not.toBeChecked();
  await expect(button(page, "Add configuration")).toHaveCount(0);
  expect(api.wire.discoveries).toBe(0);
  for (const role of ["admin", "editor", "reviewer", "viewer"]) {
    await page.getByRole("button", {name: "断开云端会话", exact: true}).click();
    await expect(page.getByRole("tab", {name: "登录已有租户"})).toBeVisible();
    await api.login(role + "@fixture.example");
    if (role === "admin") await enable(page);
    else if (role === "editor") {
      await expect(button(page, "Add configuration")).toBeEnabled();
      await expect(toggle(page)).toHaveCount(0);
      await expect(button(page, "Save daily spend ceiling")).toHaveCount(0);
    } else await expect(panel(page)).toHaveCount(0);
  }
});

test("eligible save, explicit consent, masked reload and revoke", async ({page, api}) => {
  const key = randomUUID();
  await create(page, origin, key);
  await expect(panel(page).getByText(saved, {exact: true})).toBeVisible();
  expect(api.wire.discoveries).toBe(1);
  await edit(page).click();
  await expect(field(page, "API credential")).toHaveValue("");
  const presets = panel(page).locator('input[aria-label="Preset models"]');
  await expect(presets).toHaveCount(2);
  await expect(presets.first()).toHaveValue("alpha");
  await expect(presets.last()).toHaveValue("beta");
  await button(page, "Cancel").click();
  await panel(page).locator("summary").click();
  const products = panel(page).getByRole("checkbox", {name: /^Product copy generation/});
  await products.check();
  const approve = panel(page).getByRole("checkbox", {name: /^I confirm that approved/});
  const confirm = button(page, "Confirm and continue");
  const consents = () => api.sent.filter(path => path.endsWith("/consent"));
  await expect(approve).not.toBeChecked();
  await expect(confirm).toBeDisabled();
  expect(consents()).toHaveLength(0);
  await approve.check();
  await expect(confirm).toBeEnabled();
  expect(consents()).toHaveLength(0);
  const consent = page.waitForResponse(r => r.url().endsWith("/consent"));
  await confirm.click();
  const response = await consent;
  expect(response.request().postDataJSON()).toEqual({category: "products"});
  expect(response.status()).toBe(200);
  await expect(approve).toHaveCount(0);
  await page.reload();
  await open(page);
  await panel(page).locator("summary").click();
  await expect(products).toBeChecked();
  await expect(products).toBeDisabled();
  await expect(panel(page).getByRole("checkbox", {name: /^Site hero copy generation/})).not.toBeChecked();
  expect(consents()).toHaveLength(1);
  await expect(panel(page).getByText(saved)).toHaveCount(0);
  const storage = await page.context().storageState({indexedDB: true});
  const session = await page.evaluate(() => JSON.stringify(sessionStorage));
  const serialized = JSON.stringify([storage.origins, session]);
  for (const marker of [key, name, origin, "presetModels", "consentCategories", "configRef"]) {
    expect(serialized.includes(marker)).toBe(false);
  }
  await button(page, "Revoke credential").click();
  await panel(page).getByRole("alertdialog").getByRole("button", {name: "Revoke credential"}).click();
  await expect(edit(page)).toHaveCount(0);
  expect(api.wire.discoveries).toBe(1);
  expect(api.wire.tests).toBe(0);
});

test("held host saves offline with Test disabled", async ({page, api}) => {
  await create(page, "https://dashscope-intl.aliyuncs.com");
  await expect(panel(page).getByText(/^Saved offline/)).toBeVisible();
  await expect(testButton(page)).toBeDisabled();
  expect(api.wire.discoveries).toBe(0);
  expect(api.wire.tests).toBe(0);
});

test("discovery rejects malformed and empty responses, retains the old key until success", async ({page, api}) => {
  const old = randomUUID();
  const candidate = randomUUID();
  await create(page, origin, old);
  const {rows} = await api.repo.customAi({...api.actor, action: {kind: "list"}}) as {rows: {config_ref: string}[]};
  const configRef = rows[0].config_ref;
  const matches = async (revision: number, expected: string) => {
    const resolved = await api.repo.customAi({...api.actor, action: {kind: "resolve", configRef, revision}}, api.keys);
    expect(resolved.apiKey === expected).toBe(true);
  };
  await edit(page).click();
  for (const [models, status, code] of [
    [{}, 502, "PROVIDER_MODEL_LIST_INVALID"],
    [{data: [{id: "?"}]}, 422, "PROVIDER_MODEL_LIST_EMPTY"],
  ] as const) {
    api.wire.models = models;
    await field(page, "API credential").fill(candidate);
    const pending = page.waitForResponse(r => r.request().method() === "PATCH" && r.url().endsWith(configRef + "/1"));
    await save(page).click();
    const res = await pending;
    expect(res.status()).toBe(status);
    expect((await res.json()).error.code).toBe(code);
    await expect(panel(page).getByRole("alert")).toContainText("Save blocked");
    await expect(field(page, "API credential")).toHaveValue("");
    await matches(1, old);
  }
  api.wire.models = {data: [{id: "gamma"}]};
  await field(page, "API credential").fill(candidate);
  await save(page).click();
  await expect(save(page)).toHaveCount(0);
  await matches(2, candidate);
  await edit(page).click();
  await expect(panel(page).locator('input[aria-label="Preset models"]').last()).toHaveValue("gamma");
  await field(page, "API credential").fill(randomUUID());
  await field(page, "Server base URL").fill("https://other.example.com");
  await expect(field(page, "API credential")).toHaveValue("");
  await expect(panel(page).locator('input[aria-label="Preset models"]')).toHaveCount(0);
  await button(page, "Cancel").click();
  expect(api.wire.discoveries).toBe(4);
  await edit(page).click();
  await field(page, "reconnect").check();
  await save(page).click();
  await expect(save(page)).toHaveCount(0);
  await expect(panel(page).getByText(saved, {exact: true})).toBeVisible();
  expect(api.wire.discoveries).toBe(5);
});

type Api = Awaited<ReturnType<typeof fixture>>;
async function send(page: Page, api: Api, destination = origin) {
  const before = api.wire.tests;
  const posts = () => api.sent.filter(path => path.endsWith("/test")).length;
  const count = posts();
  await testButton(page).click();
  await expect(panel(page).getByText(/^This configuration has no default model ID/)).toBeVisible();
  const confirm = button(page, "Confirm and send test");
  const model = field(page, "Choose a model to test");
  await model.fill("");
  await expect(confirm).toBeDisabled();
  await expect(panel(page).getByText("Sends one short made-up message to " + destination +
    " using your key. None of your store data is sent. The provider may charge for about 200 tokens.", {exact: true})).toBeVisible();
  await expect(panel(page).getByText(keyless, {exact: true})).toHaveCount(destination === origin ? 0 : 1);
  await model.fill("alpha");
  await expect(confirm).toBeEnabled();
  expect(posts()).toBe(count);
  expect(api.wire.tests).toBe(before);
  const pending = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/test"));
  await confirm.click();
  const res = await pending;
  expect(res.request().postDataJSON()).toEqual({confirmed: true, model: "alpha"});
  expect(posts()).toBe(count + 1);
  expect(api.wire.tests).toBe(before + (res.status() === 429 ? 0 : 1));
  await expect(testButton(page)).toBeEnabled();
  return {status: res.status(), body: await res.json()};
}

test("explicit Test, strict replies, identity checks and isolated hourly limit", async ({page, api}) => {
  await create(page);
  expect(api.wire.tests).toBe(0);
  for (const [model, content, message, code, failedCheck] of [
    ["alpha", '{"ok":true}', "matched model"],
    ["beta", '{"ok":true}', "unverified model identity"],
    ["", '{"ok":true}', "Test failed (model identity check)", "PROVIDER_IDENTITY_INVALID"],
    ["alpha", "invalid", "Test failed (JSON parse check)", "TEST_RESPONSE_INVALID", "json_parse"],
    ["alpha", '{"ok":false}', "Test failed (required", "TEST_RESPONSE_INVALID", "ok_field_mismatch"],
  ] as const) {
    Object.assign(api.wire, {model, content});
    const result = await send(page, api);
    expect(result.status).toBe(code ? 502 : 200);
    if (code) expect(result.body.error).toMatchObject({code, ...(failedCheck && {failedCheck})});
    await expect(panel(page).locator(".custom-endpoints__card")).toContainText(message);
  }
  expect(api.wire.authenticated).toBe(true);
  api.wire.content = '{"ok":true}';
  for (let i = 5; i < 10; i++) expect((await send(page, api)).status).toBe(200);
  expect(await send(page, api)).toMatchObject({status: 429, body: {error: {code: "TEST_RATE_LIMITED"}}});
  await expect(panel(page).getByRole("alert")).toContainText("Test limit reached");
  expect(api.wire.tests).toBe(10);
  expect(api.wire.discoveries).toBe(1);
});

test("keyless loopback has a separate notice and sends no credential", async ({page, api}) => {
  await enable(page);
  const local = "http://127.0.0.1:1234";
  await api.repo.customAi({...api.actor, action: {kind: "create", name, protocol: "openai-compatible",
    baseUrl: local + "/v1", apiKey: null}}, api.keys);
  await page.reload();
  await open(page);
  await expect(testButton(page)).toBeEnabled();
  expect((await send(page, api, local)).status).toBe(200);
  await expect(passed(page)).toBeVisible();
  expect(api.wire.authenticated).toBe(false);
  expect(api.wire.discoveries).toBe(0);
});

async function addPrice(page: Page) {
  await button(page, "Add unit price row").click();
  await field(page, "Model ID").fill("alpha");
  await field(page, "Input (USD / 1M tokens)").fill("1");
  await field(page, "Output (USD / 1M tokens)").fill("2");
}

for (const [method, message] of [
  ["GET", "Your configuration change was saved on the server, but the latest configuration could not be reloaded yet. Reload the latest configuration to view the active revision."],
  ["PATCH", "Your configuration change was saved on the server, but one or more unit-price updates could not be finished. Reload the latest configuration to check status and re-apply any unsaved unit prices."],
] as const) {
  test(`rotation survives failed revision 2 ${method} and reloads without discovery`, async ({page, api}) => {
    await create(page);
    await edit(page).click();
    const credential = field(page, "API credential");
    await credential.fill(randomUUID());
    await field(page, "Configuration name").fill("Rotated");
    if (method === "PATCH") await addPrice(page);

    const target = /\/ai\/custom-configs\/[a-f0-9]{32}\/2$/;
    const committed = page.waitForResponse(r => r.request().method() === "PATCH" && r.url().endsWith("/1"));
    // Hold only the follow-up so the write-only field can be checked before unmount.
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route(target, async route => {
      await held;
      await route.abort("failed");
    }, {times: 1});
    const followUp = page.waitForRequest(target);
    try {
      await save(page).click();
      const response = await committed;
      expect(response.ok()).toBe(true);
      const {configRef, revision} = await response.json();
      expect(revision).toBe(2);
      const request = await followUp;
      expect(request.url()).toBe(response.url().replace(/1$/, "2"));
      expect(request.url()).toContain("/" + configRef + "/2");
      expect(request.method()).toBe(method);
      if (method === "PATCH") expect(request.postDataJSON().price.model).toBe("alpha");
      await expect(credential).toHaveValue("");
    } finally {
      release();
    }

    const reload = "Reload the latest configuration";
    const alert = panel(page).getByRole("alert");
    await expect(alert).toHaveText(message + " " + reload);
    await expect(panel(page)).not.toContainText(/Save blocked|kept unchanged|no candidate credential was stored|rolled back/i);
    await expect(credential).toHaveCount(0);
    await expect(edit(page)).toHaveCount(0);
    expect(api.wire.discoveries).toBe(2);
    const readback = page.waitForResponse(r => r.request().method() === "GET" && target.test(r.url()));
    await button(page, reload).click();
    expect(await (await readback).json()).toMatchObject({revision: 2, name: "Rotated"});
    await expect(alert).toHaveCount(0);
    await expect(panel(page).getByRole("heading", {name: "Rotated"})).toBeVisible();
    await edit(page).click();
    await expect(credential).toHaveValue("");
    expect(api.wire.discoveries).toBe(2);
    expect(api.wire.tests).toBe(0);
  });
}

test("hour 23 remount and preset/price edits preserve hour 24 expiry, rename retires it", async ({page, api}) => {
  const hour = 3_600_000;
  const start = await api.startClock();
  const posts = () => api.sent.filter(path => path.endsWith("/test")).length;
  const expired = panel(page).getByText(/^No current test result/);
  await create(page);
  expect((await send(page, api)).status).toBe(200);
  await expect(passed(page)).toBeVisible();
  await page.getByRole("button", {name: "收起 API 设置"}).click();
  await expect(panel(page)).toHaveCount(0);
  await api.advanceClock(23 * hour);
  const restored = page.waitForResponse(r => r.request().method() === "GET" && r.url().endsWith("/1/test"));
  await page.getByRole("button", {name: "展开 API 设置"}).click();
  expect(await (await restored).json()).toMatchObject({
    lastResult: {testPassed: true}, expiresAt: new Date(start + 24 * hour).toISOString(), expiresInMs: hour,
  });
  await expect(passed(page)).toBeVisible();
  expect(posts()).toBe(1);
  await edit(page).click();
  await button(page, "Add preset model").click();
  await panel(page).locator('input[aria-label="Preset models"]').last().fill("manual");
  await save(page).click();
  await expect(save(page)).toHaveCount(0);
  await expect(passed(page)).toBeVisible();
  await edit(page).click();
  await addPrice(page);
  await save(page).click();
  await expect(save(page)).toHaveCount(0);
  await expect(panel(page).getByText(/User-entered rate/).first()).toBeVisible();
  await testButton(page).focus();
  const reads: string[] = [];
  page.on("request", r => {
    if (r.method() === "GET" && r.url().endsWith("/test")) reads.push(r.url());
  });
  await api.advanceClock(hour - 1);
  await expect(passed(page)).toBeVisible();
  await api.advanceClock(1);
  await expect(expired).toBeVisible();
  await expect(testButton(page)).toBeFocused();
  expect(reads).toEqual([]);
  expect(posts()).toBe(1);
  expect(api.wire.tests).toBe(1);
  await expect(passed(page)).toHaveCount(0);
  expect((await send(page, api)).status).toBe(200);
  await expect(passed(page)).toBeVisible();
  await edit(page).click();
  await field(page, "Configuration name").fill("Renamed");
  await save(page).click();
  await expect(panel(page).getByRole("heading", {name: "Renamed"})).toBeVisible();
  await expect(expired).toBeVisible();
  await expect(passed(page)).toHaveCount(0);
  expect(posts()).toBe(2);
  expect(api.wire.discoveries).toBe(1);
});
