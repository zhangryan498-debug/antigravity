import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createServer } from "vite";
import { guardBrowser, startCustomStack } from "../../scripts/s11-custom-wire-stub.mjs";

test.use({serviceWorkers: "block", screenshot: "off", video: "off", trace: "off"});

const cloud = (page: Page) => page.getByRole("navigation", {name: "主导航"}).getByRole("button", {name: "云端与 AI"});
const panel = (page: Page) => page.locator(".custom-endpoints");
const protocols = ["openai-compatible", "anthropic-messages", "gemini-generate-content"];

test("workspace opt-in, discovery, consent and uncatalogued generation survive restart", async ({page}) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(12000);
  const stack = await startCustomStack(createServer);
  const {counts, calls, script, origin, baseUrl} = stack;
  const settings = panel(page);
  const field = (name: string) => settings.getByLabel(name, {exact: true});
  const button = (name: string) => settings.getByRole("button", {name, exact: true});
  const toggle = field("Allow members to configure private custom endpoints");
  const add = button("Add configuration");
  const edit = button("Edit configuration");
  const save = button("Save configuration");
  const presets = settings.locator('input[aria-label="Preset models"]');
  const open = () => page.getByRole("button", {name: "展开 API 设置"}).click();
  const products = settings.getByRole("checkbox", {name: /^Product copy generation/});
  const submit = async () => {
    await field("API credential").fill(randomUUID());
    const pending = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/custom-configs"));
    await save.click();
    return pending;
  };
  try {
    await guardBrowser(page, origin, counts);
    await page.goto(origin);
    await cloud(page).click();
    await page.getByRole("tab", {name: "注册新商家租户"}).click();
    await page.getByLabel("邮箱账号").fill("owner@fixture.example");
    await page.getByLabel("登录密码（至少 8 位）").fill(randomUUID());
    await page.getByLabel("操作人姓名").fill("Owner");
    await page.getByLabel("新商家租户名称").fill("Offline");
    const registration = page.waitForResponse(r => r.url().endsWith("/auth/register"));
    await page.getByRole("button", {name: "创建租户并登录"}).click();
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
    const {tenant} = await (await registration).json();
    const tenantId = tenant.id;
    const {userId} = await stack.repo.upsertMemberRole({tenantId, email: "editor@fixture.example", role: "editor", password: randomUUID()});
    const token = await stack.repo.createSession(userId, tenantId);
    const denied = await fetch(stack.local + "/api/v1/tenants/" + tenantId + "/ai/custom-policy", {
      method: "PUT", headers: {Authorization: "Bearer " + token, "Content-Type": "application/json"},
      body: JSON.stringify({enabled: true, timezone: "UTC", ceilingMicros: null}), redirect: "error",
    });
    expect(denied.status).toBe(403);
    await page.getByRole("button", {name: "同步当前改动到服务端"}).click();
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r2");
    await open();
    await expect(toggle).toBeEnabled();
    await expect(toggle).not.toBeChecked();
    await expect(add).toHaveCount(0);
    await toggle.click();
    await expect(toggle).toBeChecked();
    await expect(add).toBeEnabled();
    expect(counts.sends).toBe(0);

    for (const [index, protocol] of protocols.entries()) {
      await add.click();
      await field("Configuration name").fill(protocol);
      await expect(field("Protocol")).toHaveValue(protocols[0]);
      await field("Protocol").selectOption(protocol);
      await field("Server base URL").fill(baseUrl);
      if (index === 0) {
        await field("Endpoint supports standard reasoning effort").check();
        for (const [list, status, code] of [
          ["empty", 422, "PROVIDER_MODEL_LIST_EMPTY"],
          ["malformed", 502, "PROVIDER_MODEL_LIST_INVALID"],
          ["non-json", 502, "PROVIDER_MODEL_LIST_INVALID"],
        ] as const) {
          script.list = list;
          const res = await submit();
          expect(res.status()).toBe(status);
          expect((await res.json()).error.code).toBe(code);
          await expect(settings.getByRole("alert")).toContainText("Save blocked");
          await expect(edit).toHaveCount(0);
        }
      }
      script.list = "partial";
      const res = await submit();
      expect(res.status()).toBe(201);
      await expect(edit).toHaveCount(index + 1);
      await expect(settings.getByText("Saved. Models listed; generation not yet tested.", {exact: true}).first()).toBeVisible();
      expect(calls.at(-1)).toMatchObject({protocol, action: "list", authenticated: true});
      if (index !== 0) continue;
      for (const change of ["url", "protocol", "preset", "price"]) {
        await edit.click();
        await expect(presets).toHaveCount(change === "price" ? 4 : 3);
        for (const [i, id] of ["alpha", "Alpha", "beta"].entries()) await expect(presets.nth(i)).toHaveValue(id);
        if (change === "url" || change === "protocol") {
          if (change === "url") await field("Server base URL").fill(baseUrl + "/other");
          else await field("Protocol").selectOption(protocols[1]);
          await expect(presets).toHaveCount(0);
          await button("Cancel").click();
        } else {
          if (change === "preset") {
            await button("Add preset model").click();
            await presets.last().fill("manual");
          } else {
            await button("Add unit price row").click();
            await field("Model ID").fill("alpha");
            await field("Input (USD / 1M tokens)").fill("1");
            await field("Output (USD / 1M tokens)").fill("2");
          }
          await save.click();
          await expect(save).toHaveCount(0);
        }
        expect(counts.sends).toBe(4);
      }
      await settings.locator("summary").click();
      await products.check();
      const confirm = button("Confirm and continue");
      await expect(confirm).toBeDisabled();
      await settings.getByRole("checkbox", {name: /^I confirm that approved/}).check();
      const consent = page.waitForResponse(r => r.url().endsWith("/consent"));
      await confirm.click();
      const response = await consent;
      expect(response.status()).toBe(200);
      expect(response.request().postDataJSON()).toEqual({category: "products"});
      await expect(products).toBeDisabled();
    }
    expect(counts.sends).toBe(6);
    await page.goto("about:blank");
    await stack.restart();
    await page.goto(origin);
    await cloud(page).click();
    await open();
    await expect(edit).toHaveCount(3);
    const card = settings.locator(".custom-endpoints__card").filter({hasText: protocols[0]});
    await card.locator("summary").click();
    await expect(card.getByRole("checkbox", {name: /^Product copy generation/})).toBeChecked();
    expect(counts.sends).toBe(6);
    await page.getByRole("button", {name: "收起 API 设置"}).click();
    await page.getByLabel("目标商品").selectOption("p-shirt");
    await page.getByLabel("商品目标字段").selectOption("description");
    const config = page.getByRole("combobox", {name: "Custom endpoint configuration"});
    const configRef = await config.locator("option").filter({hasText: protocols[0]}).getAttribute("value");
    expect(configRef).toMatch(/^[a-f0-9]{32}$/);
    await config.selectOption(configRef!);
    const model = page.getByRole("textbox", {name: "Model ID", exact: true});
    const effort = page.getByRole("combobox", {name: "Reasoning effort"});
    for (const identity of ["missing", "empty", "whitespace", "equal", "mismatch"]) {
      script.identity = identity;
      await model.fill("outside-list");
      await effort.selectOption("high");
      const pending = page.waitForResponse(r => r.url().endsWith("/suggestions/generate"));
      const before = counts.sends;
      await page.getByRole("button", {name: "生成文案建议"}).click();
      const result = await pending;
      expect(result.request().postDataJSON()).toEqual({
        target: {kind: "product", productId: "p-shirt", field: "description"},
        language: "zh-CN", tone: "克制、真实、现代独立品牌编辑感",
        configRef, revision: 1, model: "outside-list", reasoningEffort: "high",
      });
      expect(counts.sends).toBe(before + 1);
      expect(calls.at(-1)).toMatchObject({authenticated: true, sameCredential: true, model: "outside-list", action: "generate"});
      const data = await result.json();
      if (identity === "equal" || identity === "mismatch") {
        expect(result.status()).toBe(200);
        expect(data.custom.identityStatus).toBe(identity === "equal" ? "verified" : "unverified_model_identity");
        await expect(model).toHaveValue("");
        await expect(effort).toHaveValue("");
        if (identity === "mismatch") await expect(page.getByRole("alert").filter({hasText: "unverified model identity"})).toContainText("outside-list");
      } else {
        expect(result.status()).toBe(502);
        expect(data.error.code).toBe("PROVIDER_IDENTITY_INVALID");
        await expect(page.getByRole("alert").filter({hasText: "missing or empty model ID"})).toBeVisible();
      }
    }
    await open();
    await button("Revoke credential").first().click();
    await settings.getByRole("alertdialog").getByRole("button", {name: "Revoke credential"}).click();
    await expect(edit).toHaveCount(2);
    expect(counts.sends).toBe(11);
  } finally {
    try { await page.close(); } finally { await stack.shutdown(); }
    console.log("[s11-f4-egress]", ...Object.entries(counts).map(([key, n]) => key + "=" + n), "ports=" + stack.ports.join(","));
    expect(counts).toMatchObject({browserExternal: 0, realHostAttempts: 0, nonLoopbackRejected: 0});
    expect(calls).toHaveLength(counts.sends);
  }
});
