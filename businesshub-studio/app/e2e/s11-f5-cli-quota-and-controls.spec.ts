import { expect, test, type Page } from "@playwright/test";
import { cliCatalog } from "../../local-worker/cliCatalog";
import { decodeSessionContext, parseLimits, SESSION_CONTEXT_HEADER } from "../../local-worker/cliContract";
import { bridgeCopy } from "../src/domain/cliQuota";

const code = (page: Page) => page.getByLabel("One-time pairing code");
const disconnect = (page: Page) => page.getByRole("button", { name: bridgeCopy.disconnect });
const preview = (page: Page) => page.getByRole("textbox", { name: "Editable preview text", exact: true });
const target = (page: Page) => page.getByRole("combobox", { name: "目标商品", exact: true });
const fact = (page: Page) => page.locator(".cloud-current-fact span");
const batch = (page: Page) => page.getByRole("button", { name: /一键批量补齐/ });
const alert = (page: Page, text: string | RegExp) => page.getByRole("alert").filter({ hasText: text });
const status = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });

function gate() {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return { wait, release };
}
const submit = (page: Page) => page.getByRole("button", { name: "生成文案建议" });
const model = (page: Page) => page.getByLabel("CLI model (this invocation only)");
const effort = (page: Page) => page.getByLabel("Reasoning effort (this invocation only)");

async function setup(page: Page, { supported = true, member = false, cliMode = true, archive = false, extraItem = false } = {}) {
  const external: string[] = [];
  const cloud: string[] = [];
  const reads: string[] = [];
  const invokes: Record<string, unknown>[] = [];
  const writes: string[] = [];
  const leaks: string[] = [];
  page.on("console", msg => {
    if (/Offline suggestion|offline-rationale|offline-pairing|A{43}|B{42}|Offline Merchant|Noma Linen Shirt/.test(msg.text()))
      leaks.push(msg.type());
  });
  const stub = { status: 200, health: 200, invokes, reads, cloud, external, writes, leaks,
    ack: true, revokes: 0, version: "q13c-r5", pairs: 0,
    beforeReply: async () => {}, effectiveModel: "", wrongEcho: false,
    failure: undefined as { code: string; failedCheck?: string } | undefined,
  };
  await page.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.hostname !== "127.0.0.1" || !["43179", "4181"].includes(url.port)) {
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
            protocolVersion: stub.version, limits: parseLimits(),
          });
        case "/pair": {
          stub.pairs++;
          const ctx = decodeSessionContext(await req.headerValue(SESSION_CONTEXT_HEADER) ?? undefined, "/pair");
          return json({ ok: true, pairingId: "B".repeat(42) + "A", token: "A".repeat(43),
            bindingEpoch: ctx.sessionEpoch, localAccountId: "A".repeat(22), holder: false,
            expiresAt: new Date(Date.now() + 240000).toISOString() });
        }
        case "/pair/revoke":
          stub.revokes++;
          return stub.ack ? json({ ok: true }) : route.abort();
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
          await stub.beforeReply();
          if (stub.failure) {
            const statusCode = stub.failure.code === "CLI_TIMEOUT" ? 504
              : stub.failure.code === "CLI_NOT_INSTALLED" ? 503 : 502;
            return json({ cli, op, requestId, ok: false, error: stub.failure }, statusCode);
          }
          return json({ cli, op, requestId, ok: true,
            suggestion: { content: "Offline suggestion", rationale: "offline-rationale" },
            ...(stub.effectiveModel && { effectiveModel: stub.effectiveModel }),
            outputSource: "native_structured", requestedModel: stub.wrongEcho ? "Other" : model ?? null,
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
    // Registration keeps the browser's local products until an explicit workspace pull.
    if ((archive || extraItem) && url.pathname.endsWith("/domain/seed.ts")) {
      const res = await route.fetch();
      const source = await res.text();
      const body = extraItem ? source.replace('seoTitle: "Arc Desk Lamp | Atelier Noma"', 'seoTitle: ""')
        : source.replace(/(id: "p-shirt"[\s\S]*?status: )"draft"/, '$1"archived"');
      return route.fulfill({ response: res, body });
    }
    if (url.pathname.startsWith("/api/") && req.method() !== "GET" && !url.pathname.endsWith("/auth/register"))
      writes.push(url.pathname);
    if (member && /\/auth\/(register|me)$/.test(url.pathname)) {
      const res = await route.fetch();
      return route.fulfill({ response: res, json: { ...await res.json(), role: "viewer", siteRoles: [], permissions: [] } });
    }
    if (/\/suggestions\/(batch-)?generate$|custom-endpoint/.test(url.pathname)) {
      cloud.push(url.pathname);
      return route.fulfill({ status: 409, json: { error: { code: "LLM_MODEL_NOT_ALLOWED", message: "rejected" } } });
    }
    if (url.pathname.endsWith("/ai/models")) return route.fulfill({ json: cliMode ? { mode: "cli" } : {
      provider: "openai", region: "cn-test", eligibleModels: [{ modelId: "m-a", displayName: "Model A" },
        { modelId: "m-b", displayName: "Model B" }], defaultUnavailable: false, rememberedUnavailable: false,
      effectiveDefault: { modelId: "m-a", displayName: "Model A", source: "tenant" },
    } });
    return route.continue();
  });
  await page.goto("/", { timeout: 45000 });
  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "云端与 AI" }).click();
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page.getByLabel("邮箱账号").fill(`f5-${crypto.randomUUID()}@atelier.example`);
  await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
  await page.getByLabel("操作人姓名").fill("Offline Merchant");
  await page.getByLabel("新商家租户名称").fill("Offline Tenant");
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
  if (cliMode) {
    await expect(code(page)).toBeVisible();
    await expect(status(page, bridgeCopy.unpaired)).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Local CLI" })).toHaveCount(0);
  }
  return stub;
}

function offline({ external, cloud, writes, leaks }: Awaited<ReturnType<typeof setup>>) {
  expect(external).toEqual([]);
  expect(cloud).toEqual([]);
  expect(writes).toEqual([]);
  expect(leaks).toEqual([]);
}

async function pair(page: Page) {
  await expect(code(page)).toHaveAccessibleDescription(bridgeCopy.instructions);
  await code(page).fill("offline-pairing");
  const input = await code(page).elementHandle();
  await code(page).press("Enter");
  expect(await input!.evaluate(el => (el as HTMLInputElement).value)).toBe("");
  await expect(status(page, bridgeCopy.paired)).toBeVisible();
  await expect(disconnect(page)).toBeFocused();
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
  await expect(cards.first().getByRole("alert")).toHaveText(bridgeCopy.denied);
  await expect(cards.first()).not.toContainText("80%");
  await expect(cards.nth(1)).toContainText("80%");
  await expect(page.getByText(bridgeCopy.paired)).toBeVisible();
  stub.status = 401;
  await refresh.click();
  await expect(alert(page, bridgeCopy.expired)).toBeVisible();
  await expect(cards).toHaveCount(0);
  await expect(code(page)).toHaveValue("");
  offline(stub);
});

test("non-manager without holder access sees only Row 59", async ({ page }) => {
  const stub = await setup(page, { member: true });
  await pair(page);
  await expect(alert(page, bridgeCopy.quotaDenied)).toBeVisible();
  await expect(page.locator(".cli-quota article")).toHaveCount(0);
  expect(stub.reads).toEqual([]);
  offline(stub);
});

test("real catalog fails closed and fixed reasoning has an accessible hint", async ({ page }) => {
  const stub = await setup(page, { supported: false });
  await pair(page);
  await expect(effort(page)).toHaveAttribute("aria-describedby", /-effort-help$/);
  await expect(effort(page)).toBeDisabled();
  await expect(effort(page)).toHaveAccessibleDescription(/fixed by Codex/);
  await expect(model(page).locator("option")).toHaveCount(1);
  await inject(model(page), "unlisted");
  await inject(effort(page), "unlisted");
  await submit(page).click();
  await expect(page.getByText(/does not support native structured output/)).toBeVisible();
  expect(stub.invokes).toEqual([]);
  offline(stub);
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
  await expect(effort(page)).toHaveAttribute("aria-describedby", /-effort-help$/);
  await expect(effort(page)).toHaveAccessibleDescription(/Disabled reasoning/);
  await expect(effort(page).locator('[value="high"]')).toBeDisabled();
  await inject(model(page), "unlisted");
  await inject(effort(page), "unlisted");
  await submit(page).click();
  await expect(alert(page, /Model "unlisted" is not on the reviewed static model list for Codex/)).toBeVisible();
  await expect(alert(page, /selected reasoning effort/)).toHaveCount(0);
  await model(page).selectOption("Reviewed");
  await inject(effort(page), "unlisted");
  await submit(page).click();
  await expect(page.getByText(/selected reasoning effort is not allowed/)).toBeVisible();
  expect(stub.invokes).toEqual([]);
  await model(page).selectOption("Reviewed");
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
  await expect(alert(page, /CLI default model · Model identity missing/)).toBeVisible();
  offline(stub);
});

test("non-CLI D4-06A remains separate", async ({ page }) => {
  const stub = await setup(page, { cliMode: false });
  await page.getByRole("option", { name: "Model B" }).click();
  await expect(code(page)).toHaveCount(0);
  await expect(model(page)).toHaveCount(0);
  await submit(page).click();
  await expect(page.getByText(/所选模型 Model B 不在当前租户/)).toBeVisible();
  expect(stub.cloud).toHaveLength(1);
  expect(stub.invokes).toEqual([]);
  expect(stub.external).toEqual([]);
});

test("Row 46 requires an acknowledged revoke and restores keyboard focus", async ({ page }) => {
  const stub = await setup(page);
  for (const ack of [true, false]) {
    stub.ack = ack;
    await pair(page);
    const refresh = page.locator(".cli-quota article").first().getByRole("button");
    await expect(refresh).toHaveAccessibleDescription(/Codex/);
    await refresh.press("Enter");
    await expect(status(page, "80%")).toBeVisible();
    await disconnect(page).press("Space");
    await expect(code(page)).toBeFocused();
    await expect(page.locator(".cli-quota article")).toHaveCount(0);
    await expect(status(page, bridgeCopy.confirmed)).toHaveCount(ack ? 1 : 0);
  }
  expect(stub.revokes).toBe(2);
  offline(stub);
});

test("stale worker protocol blocks pairing", async ({ page }) => {
  const stub = await setup(page);
  stub.version = "q13c-r4";
  await code(page).fill("offline-pairing");
  await code(page).press("Enter");
  await expect(code(page)).toHaveValue("");
  await expect(code(page)).toBeFocused();
  await expect(disconnect(page)).toHaveCount(0);
  expect(stub.pairs).toBe(0);
  offline(stub);
});

async function catalog(page: Page) {
  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: /商品/ }).click();
}

for (const surface of ["CloudWorkbench", "Catalog"]) {
  test(surface + " D1 Rows 19–26, editable mismatch, discard and apply locally", async ({ page }) => {
    const stub = await setup(page);
    const inline = surface === "Catalog";
    if (inline) {
      await catalog(page);
      await page.getByRole("button", { name: "编辑 Noma Linen Shirt" }).click();
    } else {
      await target(page).selectOption("p-shirt");
    }
    await pair(page);
    const draft = page.locator('textarea[name="description"]');
    const checkDraft = async (value: string) => {
      if (inline) await expect(draft).toHaveValue(value);
      else await expect(fact(page)).toHaveText(value || "（当前为空）");
    };
    const generate = inline ? page.getByRole("button", { name: "生成详情描述建议" }) : submit(page);
    const apply = page.getByRole("button", { name: "Apply to local draft", exact: true });
    const discard = page.getByRole("button", { name: "Discard preview", exact: true });
    stub.effectiveModel = "Different";
    for (const action of [discard, apply]) {
      await model(page).selectOption("Reviewed");
      await model(page).press("Tab");
      await expect(effort(page)).toBeFocused();
      await generate.press("Enter");
      await expect(page.getByRole("heading", { name: "Local draft preview" })).toBeVisible();
      await expect(alert(page, /Model identity mismatch.*requested: Reviewed, reported: Different/)).toBeVisible();
      await expect(page.getByText("Local preview (unsaved)", { exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Rationale (read-only)" })).toBeVisible();
      await expect(page.getByText("offline-rationale")).toBeVisible();
      await expect(preview(page)).toHaveValue("Offline suggestion");
      await expect(preview(page)).toHaveAccessibleDescription("This preview stays in your browser until you apply it to your local draft. Changes are persisted only when you use the normal workspace save action; no separate suggestion record is created on the server.");
      await preview(page).fill(" ");
      await expect(apply).toBeDisabled();
      await preview(page).fill("Edited locally");
      await checkDraft("");
      await page.setViewportSize({ width: 390, height: 844 });
      for (const button of [apply, discard]) {
        await expect.poll(() => button.evaluate(el => Math.min(el.offsetWidth, el.offsetHeight))).toBeGreaterThanOrEqual(44);
      }
      await action.press("Enter");
      await page.setViewportSize({ width: 1440, height: 1000 });
      await expect(preview(page)).toHaveCount(0);
      await checkDraft(action === apply ? "Edited locally" : "");
      offline(stub);
    }
    await expect(status(page, "Applied to your local draft.")).toHaveText(
      "Applied to your local draft. Use the normal workspace save action to persist this change.");
    expect(stub.invokes).toHaveLength(2);
    offline(stub);
  });
}

test("archived shirt is absent from CLI targets, missing-copy queue and Catalog", async ({ page }) => {
  const stub = await setup(page, { archive: true });
  await expect(target(page).locator("option")).toHaveCount(4);
  await expect(target(page).locator('[value="p-shirt"]')).toHaveCount(0);
  await expect(batch(page)).toBeDisabled();
  await catalog(page);
  await expect(page.getByRole("button", { name: "编辑 Aster Daily Tote" })).toBeVisible();
  await expect(page.getByRole("button", { name: "编辑 Noma Linen Shirt" })).toHaveCount(0);
  await expect(page.locator(".inline-ai-bar, .cli-quota, .cli-controls")).toHaveCount(0);
  expect(stub.invokes).toEqual([]);
  offline(stub);
});

test("late response for another product cannot replace the active draft", async ({ page }) => {
  const stub = await setup(page);
  await pair(page);
  await target(page).selectOption("p-tote");
  const pending = gate();
  stub.beforeReply = () => pending.wait;
  await submit(page).click();
  await expect.poll(() => stub.invokes.length).toBe(1);
  await target(page).selectOption("p-shirt");
  await expect(fact(page)).toHaveText("（当前为空）");
  pending.release();
  await expect(submit(page)).toBeEnabled();
  await expect(preview(page)).toHaveCount(0);
  await expect(fact(page)).toHaveText("（当前为空）");
  await target(page).selectOption("p-tote");
  await expect(preview(page)).toHaveCount(0);
  expect(stub.invokes).toHaveLength(1);
  offline(stub);
});

for (const outcome of ["default", "explicit", "timeout", "cancel", "malformed"]) {
  test("3c batch Rows 12, 15–18, 51, 53, 54 · " + outcome, async ({ page }) => {
    const success = outcome === "default" || outcome === "explicit";
    const stub = await setup(page, { extraItem: !success });
    await pair(page);
    if (outcome !== "default") {
      await model(page).selectOption("Reviewed");
      await effort(page).selectOption("high");
    }
    const pending = gate();
    stub.beforeReply = async () => {
      if (stub.invokes.length === 2) await pending.wait;
    };
    await batch(page).click();
    await expect.poll(() => stub.invokes.length).toBe(2);
    await expect(status(page, "Generating locally with Codex")).toHaveText(
      `Generating locally with Codex (1 of ${success ? 2 : 3} completed). Each item runs as an independent local request.`);
    await expect(model(page)).toBeDisabled();
    await expect(effort(page)).toBeDisabled();
    await expect(batch(page)).toBeDisabled();
    await expect(preview(page)).toHaveValue("Offline suggestion");
    if (outcome === "timeout") stub.failure = { code: "CLI_TIMEOUT" };
    if (outcome === "malformed") stub.wrongEcho = true;
    if (outcome === "cancel") await page.getByRole("button", { name: "Cancel batch" }).press("Enter");
    pending.release();
    if (success) {
      await expect(status(page, "Batch finished")).toHaveText(
        "Batch finished: 2 of 2 local preview items are ready for review. Your one-shot model and reasoning-effort selection has been cleared.");
    } else {
      const reason = outcome === "timeout" ? 'Batch halted because item "Noma Linen Shirt" failed.'
        : outcome === "cancel" ? "Batch halted after cancellation."
        : "Batch halted after the local worker connection dropped or returned an unparseable reply.";
      await expect(alert(page, "Batch halted")).toHaveText(reason +
        " Remaining 1 unstarted items were not started, 1 completed local preview items were preserved, no automatic retries will run, and your one-shot model and reasoning-effort selection was cleared.");
      const warning = outcome === "timeout" ? bridgeCopy.timeout
        : outcome === "cancel" ? bridgeCopy.cancelInvoke : bridgeCopy.uncertain;
      await expect(alert(page, warning.replace("<cliName>", "Codex"))).toBeVisible();
    }
    await expect(preview(page)).toHaveCount(success ? 2 : 1);
    await expect(preview(page).first()).toHaveValue("Offline suggestion");
    await expect(alert(page, outcome === "default" ? /CLI default model · Model identity missing/
      : /Model identity missing.*requested: Reviewed/)).toHaveCount(success ? 2 : 1);
    await expect(model(page)).toHaveValue("");
    await expect(effort(page)).toHaveValue("");
    await expect(batch(page)).toBeEnabled();
    expect(stub.invokes).toHaveLength(2);
    for (const [i, request] of stub.invokes.entries()) {
      expect(request).toMatchObject({ prompt: { target: { productId: "p-shirt", field: i ? "seoTitle" : "description" } } });
      if (outcome === "default") {
        expect(request).not.toHaveProperty("model");
        expect(request).not.toHaveProperty("reasoningEffort");
      } else expect(request).toMatchObject({ model: "Reviewed", reasoningEffort: "high" });
    }
    offline(stub);
  });
}

test("Rows 61–67 show worker failures without previews or draft changes", async ({ page }) => {
  const stub = await setup(page);
  await pair(page);
  const original = await fact(page).innerText();
  const failures = [
    ["CLI_OUTPUT_SCHEMA_INVALID", "json_parse", "could not be parsed as valid JSON"],
    ["CLI_OUTPUT_SCHEMA_INVALID", "output_schema", "did not match the required copy schema"],
    ["CLI_OUTPUT_SCHEMA_INVALID", "max_length", "exceeding the 3000-character limit"],
    ["CLI_OUTPUT_TOO_LARGE", "", "exceeded the local worker output size limit"],
    ["CLI_PROCESS_ERROR", "", "local Codex process exited with an error"],
    ["CLI_NOT_AUTHENTICATED", "", "Codex is not authenticated on this workstation"],
    ["CLI_NOT_INSTALLED", "", "Codex is not installed or is unavailable on this workstation"],
  ];
  for (const [code, failedCheck, copy] of failures) {
    stub.failure = failedCheck ? { code, failedCheck } : { code };
    await submit(page).click();
    await expect(alert(page, copy)).toBeVisible();
    await expect(preview(page)).toHaveCount(0);
    await expect(fact(page)).toHaveText(original);
  }
  expect(stub.invokes).toHaveLength(failures.length);
  offline(stub);
});
