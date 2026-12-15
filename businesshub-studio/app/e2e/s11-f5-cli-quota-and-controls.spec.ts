import { createSeed } from "../src/domain/seed";
import { expect, test as base, type Page, type Response } from "@playwright/test";
import { cliCatalog } from "../../local-worker/cliCatalog";
import { BRIDGE_TOKEN_HEADER, decodeSessionContext, parseLimits, SESSION_CONTEXT_HEADER } from "../../local-worker/cliContract";
import { bridgeCopy } from "../src/domain/cliQuota";

const test = base.extend({
  page: async ({ page }, runTest) => {
    // offline() can run mid-test. Keep checking responses through the last action.
    const addresses: Promise<boolean>[] = [];
    const onResponse = (response: Response) => {
      addresses.push(response.serverAddr().then(address => address === null, () => false));
    };
    page.on("response", onResponse);
    try {
      await runTest(page);
    } finally {
      page.off("response", onResponse);
      const inMemory = await Promise.all(addresses);
      expect(inMemory.length).toBeGreaterThan(0);
      expect(inMemory.filter(ok => !ok), "Every response must resolve serverAddr() to null").toHaveLength(0);
    }
  },
});

test.use({ serviceWorkers: "block" });

const origin = "http://127.0.0.1:43179";
// The standalone compiler gate has no Node ambient types.
const fsModule = "node:fs";
const { readFileSync }: { readFileSync(path: URL, encoding: "utf8"): string } = await import(fsModule);
const index = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
const assets = new Map(Array.from(index.matchAll(/(?:src|href)="(\/assets\/[\w.-]+)"/g),
  ([, path]) => [path, readFileSync(new URL("../dist" + path, import.meta.url), "utf8")]));

// Fail on bundle drift instead of silently testing the wrong catalog or seed.
function replaceOnce(source: string, pattern: RegExp, value: string) {
  expect(source.match(pattern)).toHaveLength(1);
  return source.replace(pattern, value);
}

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

async function setup(page: Page, { supported = true, member = false, cliMode = true, archive = false, extraItem = false,
  sibling = false, builderSite = "current" } = {}) {
  const external: string[] = [];
  const cloud: string[] = [];
  const reads: string[] = [];
  const invokes: Record<string, unknown>[] = [];
  const writes: string[] = [];
  const leaks: string[] = [];
  page.on("console", msg => {
    if (/Offline suggestion|offline-rationale|offline-pairing|offline-session|A{22}|B{42}|Offline Merchant|Noma Linen Shirt|Edited locally|f5@atelier/.test(msg.text()))
      leaks.push(msg.type());
  });
  const permissions = member ? [] : ["workspace:read", "workspace:write", "site:read", "site:write", "ai:generate"];
  const session = { token: "offline-session", role: member ? "viewer" : "owner", permissions,
    user: { id: "u-f5", email: "f5@atelier.example", displayName: "Offline Merchant" },
    tenant: { id: "t-f5", slug: "offline", name: "Offline Tenant", dailyBudgetUsdMicros: 100, aiCircuitOpen: false },
    siteRoles: member ? [] : [{ siteId: "site-default", role: "owner", permissions }] };
  const workspace = { ...session, tenantId: session.tenant.id, revision: 1, updatedAt: new Date().toISOString(), state: createSeed() };
  const site = { id: "site-default", name: "Offline", slug: "default-site", lifecycleStatus: "draft" };
  const detail = { site, draft: { ...workspace.state.site, productIds: ["p-tote"] }, siteRevision: 1, releases: [], blockers: [] };
  const other = { ...site, id: "site-second", slug: "second", name: "Second" };
  if (sibling) session.siteRoles.push({ siteId: other.id, role: "owner", permissions });
  const siteSaves: (typeof detail.draft)[] = [];
  const saves: (typeof workspace.state)[] = [];
  const stub = { saves, siteSaves, pairedContext: "", status: 200, health: 200,
    invokes, reads, cloud, external, writes, leaks,
    beforeQuota: async () => {}, beforeRevoke: async () => {},
    ack: true, revokes: 0, version: "q13c-r5", pairs: 0,
    beforeReply: async () => {}, effectiveModel: "", wrongEcho: false,
    failure: undefined as { code: string; failedCheck?: string } | undefined,
  };
  page.on("pageerror", error => leaks.push(error.name));
  await page.context().routeWebSocket("**/*", socket => {
    external.push("WebSocket");
    void socket.close();
  });
  await page.context().route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (![origin, "http://127.0.0.1:4181"].includes(url.origin)) {
      external.push(url.hostname);
      return route.abort();
    }
    if (url.port === "4181") {
      const json = (body: unknown, status = 200) => route.fulfill({ status, json: body,
        headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" } });
      if (!["/health", "/pair", "/pair/revoke", "/read-quota", "/invoke"].includes(url.pathname)) {
        external.push(url.pathname);
        return route.abort();
      }
      if (req.method() === "OPTIONS") return json({});
      const denied = { ok: false, error: { code: "ACCESS_DENIED" } };
      switch (url.pathname) {
        case "/health":
          return stub.health !== 200 ? json(denied, stub.health) : json({
            ok: true, paired: true, transport: "loopback_http", hostFamily: "ipv4",
            protocolVersion: stub.version, limits: parseLimits(),
          });
        case "/pair": {
          stub.pairedContext = await req.headerValue(SESSION_CONTEXT_HEADER) ?? "";
          stub.pairs++;
          const ctx = decodeSessionContext(await req.headerValue(SESSION_CONTEXT_HEADER) ?? undefined, "/pair");
          return json({ ok: true, pairingId: "B".repeat(42) + "A", token: "A".repeat(43),
            bindingEpoch: ctx.sessionEpoch, localAccountId: "A".repeat(22), holder: false,
            expiresAt: new Date(Date.now() + 240000).toISOString() });
        }
        case "/pair/revoke":
          expect(await req.headerValue(BRIDGE_TOKEN_HEADER)).toBe("A".repeat(43));
          expect(decodeSessionContext(await req.headerValue(SESSION_CONTEXT_HEADER) ?? undefined, "/pair/revoke"))
            .toEqual({ ...decodeSessionContext(stub.pairedContext, "/pair"), localAccountId: "A".repeat(22) });
          stub.revokes++;
          await stub.beforeRevoke();
          return stub.ack ? json({ ok: true }) : route.abort();
        case "/read-quota": {
          const { cli, op, requestId, trigger } = req.postDataJSON();
          expect(trigger).toBe("manual");
          reads.push(cli);
          await stub.beforeQuota();
          if (stub.status !== 200) return json(denied, stub.status);
          if (!supported) return json({ ok: true, cli, op, requestId, reading: {
            status: "unreadable", unreadableReason: "native_quota_unsupported", outputSource: "none",
            submissionBlocked: false, refreshedAt: new Date().toISOString(),
          } });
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
          // Site identity travels in the binding context, never in the prompt.
          if (body.prompt.target.kind === "site") {
            const context = decodeSessionContext(await req.headerValue(SESSION_CONTEXT_HEADER) ?? undefined, "/invoke");
            expect(context.activeSiteId).toBe("site-default");
            expect(body.prompt.target).not.toHaveProperty("siteId");
          }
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
    const path = url.pathname;
    if (req.method() === "GET") {
      if (path === "/") return route.fulfill({ contentType: "text/html", body: index });
      const asset = assets.get(path);
      if (asset !== undefined) {
        if (path.endsWith(".css")) return route.fulfill({ contentType: "text/css", body: asset });
        let body = asset;
        if (supported) body = replaceOnce(body,
          /models:Object\.freeze\(\[\]\),defaultEfforts:Object\.freeze\(\[\]\),perModelEfforts:Object\.freeze\(\{\}\),nativeInvokeSupported:!1,nativeQuotaSupported:!1/g,
          'models:["Reviewed"],defaultEfforts:["low"],perModelEfforts:{Reviewed:["high"]},nativeInvokeSupported:true,nativeQuotaSupported:true');
        // Simulate callers that omit or corrupt the Builder's site prop. Keep
        // the real mounted resolver, permissions, pairing and invoke code intact.
        if (builderSite !== "current") body = replaceOnce(body,
          /(activeSiteId:[\w$]+\?\?[\w$]+,siteId:)[\w$]+(,pending:[\w$]+,onDraft:)/g,
          "$1" + (builderSite === "legacy" ? "undefined" : JSON.stringify(builderSite)) + "$2");
        if (archive) body = replaceOnce(body, /(id:"p-shirt",[^}]*status:)"draft"/g, '$1"archived"');
        if (extraItem) body = replaceOnce(body, /seoTitle:"Arc Desk Lamp \| Atelier Noma"/g, 'seoTitle:""');
        return route.fulfill({ contentType: "application/javascript", body });
      }
    }
    const api = path.replace(/^\/api\/v1\/tenants\/t-f5\//, "");
    const reply = (json: unknown) => route.fulfill({ json });
    if (req.method() === "POST" && path === "/api/v1/auth/register") return reply(session);
    if (req.method() === "POST" && path === "/api/v1/auth/logout") return reply({ ok: true });
    if (req.method() === "PATCH" && api === "sites/site-default") {
      detail.draft = req.postDataJSON().draft;
      detail.siteRevision++;
      siteSaves.push(detail.draft);
      return reply(detail);
    }
    if (req.method() === "PUT" && api === "workspace") {
      workspace.state = req.postDataJSON().state;
      saves.push(workspace.state);
      workspace.revision++;
      return reply(workspace);
    }
    if (req.method() === "GET") {
      switch (api) {
        case "/api/v1/health": return reply({ ok: true, driver: "sqlite",
          providers: { openai: {}, anthropic: {}, gemini: {}, mock: {} } });
        case "/api/v1/auth/me": return reply(session);
        case "workspace": return reply(workspace);
        case "ai-budget": return reply({ ...session.tenant, spentTodayUsdMicros: 0 });
        case "suggestions": return reply({ suggestions: [] });
        case "audit-logs": return reply({ logs: [] });
        case "shopify/connection": return reply({ connection: null, mappings: [], webhookJobs: [] });
        case "scheduler": return reply({ config: { enabled: false, intervalMinutes: 60, lowStockThreshold: 10, timezone: "UTC", notifyWebhookUrl: "" } });
        case "sites": return reply({ sites: sibling ? [site, other] : [site], nextCursor: null });
        case "sites/site-default": return reply(detail);
        case "sites/site-second":
          if (sibling) return reply({ ...detail, site: other });
          break;
        case "sites/listing-source": return reply({ schemaVersion: 1, revision: 1, sites: [] });
        case "ai/custom-policy":
          if (!cliMode) return reply({ enabled: false, timezone: null, ceilingMicros: null });
          break;
      }
    }
    if (req.method() === "POST" && ["suggestions/generate", "suggestions/batch-generate"].includes(api)) {
      cloud.push(url.pathname);
      if (cliMode) return route.abort();
      return route.fulfill({ status: 409, json: { error: { code: "LLM_MODEL_NOT_ALLOWED", message: "rejected" } } });
    }
    if (req.method() === "GET" && api === "ai/models") return route.fulfill({ json: cliMode ? { mode: "cli" } : {
      provider: "openai", region: "cn-test", eligibleModels: [{ modelId: "m-a", displayName: "Model A" },
        { modelId: "m-b", displayName: "Model B" }], defaultUnavailable: false, rememberedUnavailable: false,
      effectiveDefault: { modelId: "m-a", displayName: "Model A", source: "tenant" },
    } });
    writes.push(req.method() + " " + path);
    return route.abort();
  });
  await page.goto(origin, { timeout: 45000 });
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
    await expect(page.getByTestId("ai-suggestion-workbench")).not.toContainText(/custom endpoint|自定义端点|套餐|订阅计划/i);
    await expect(status(page, bridgeCopy.unpaired)).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Local CLI" })).toHaveCount(0);
  }
  return stub;
}

async function offline(stub: Awaited<ReturnType<typeof setup>>, expected: {
  saves?: number; siteSaves?: number; cloud?: string[];
} = {}) {
  expect(stub.saves).toHaveLength(expected.saves ?? 0);
  expect(stub.siteSaves).toHaveLength(expected.siteSaves ?? 0);
  expect(stub.external).toEqual([]);
  expect(stub.cloud).toEqual(expected.cloud ?? []);
  expect(stub.writes).toEqual([]);
  expect(stub.leaks).toEqual([]);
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
  await contrast(page, ".cli-quota h2", ".cli-quota button", ".cli-quota strong[role=status]",
    ".cli-controls label", ".cli-controls select", ".cli-controls [role=status]");
  const refresh = cards.first().getByRole("button");
  await refresh.click();
  await expect(cards.first()).toContainText("80%");
  await expect(cards.first()).toContainText("0% remaining");
  await expect(cards.first()).toContainText("Only the affected quota window");
  await expect(submit(page)).toBeEnabled();
  await page.getByRole("button", { name: "Refresh all 9" }).click();
  await expect(cards.getByText("80%", { exact: true })).toHaveCount(9);
  expect(stub.reads.slice(1).sort()).toEqual(cliCatalog.map(e => e.cli).sort());
  const beforeDenial = stub.reads.length;
  stub.health = 403;
  await refresh.click();
  await expect(cards.first().getByRole("alert")).toHaveText(bridgeCopy.denied);
  await expect(cards.nth(1)).toContainText("80%");
  await expect(disconnect(page)).toBeVisible();
  await expect(status(page, bridgeCopy.paired)).toBeVisible();
  await contrast(page, ".cli-quota [role=alert]");
  expect(stub.reads).toHaveLength(beforeDenial);
  stub.health = 200;
  await refresh.click();
  await expect(cards.first()).toContainText("80%");
  expect(stub.pairs).toBe(1);
  expect(stub.reads).toHaveLength(beforeDenial + 1);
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
  await pair(page);
  stub.health = 401;
  stub.status = 200;
  await refresh.click();
  await expect(status(page, bridgeCopy.unpaired)).toBeVisible();
  await expect(cards).toHaveCount(0);
  await expect(code(page)).toHaveValue("");
  await offline(stub);
});

test("non-manager without holder access sees only Row 59", async ({ page }) => {
  const stub = await setup(page, { member: true });
  await pair(page);
  await expect(alert(page, bridgeCopy.quotaDenied)).toBeVisible();
  await expect(page.locator(".cli-quota article")).toHaveCount(0);
  expect(stub.reads).toEqual([]);
  await offline(stub);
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
  expect(cliCatalog).toHaveLength(9);
  for (const entry of cliCatalog) {
    expect(entry.nativeInvokeSupported || entry.nativeQuotaSupported).toBe(false);
    await page.getByRole("combobox", { name: "CLI", exact: true }).selectOption(entry.cli);
    await submit(page).click();
    await expect(alert(page, /does not support native structured output/)).toContainText(entry.displayName);
  }
  await page.getByRole("button", { name: "Refresh all 9" }).click();
  await expect(page.getByText(/does not provide native structured quota output/)).toHaveCount(9);
  expect(stub.reads.sort()).toEqual(cliCatalog.map(e => e.cli).sort());
  expect(stub.invokes).toEqual([]);
  await offline(stub);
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
  await contrast(page, ".cli-controls [role=alert]", ".cli-controls button");
  await inject(effort(page), "unlisted");
  await submit(page).click();
  await expect(alert(page, /Model "unlisted" is not on the reviewed static model list for Codex/)).toBeVisible();
  await expect(alert(page, /selected reasoning effort/)).toHaveCount(0);
  await contrast(page, ".generation-model-field > [role=alert]");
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
  await offline(stub);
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
  await offline(stub, { cloud: ["/api/v1/tenants/t-f5/suggestions/generate"] });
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
  await offline(stub);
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
  await offline(stub);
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
      await contrast(page, ".generation-model-field > article label", ".generation-model-field > article button",
        ".generation-model-field > article [role=alert]", ".generation-model-field > article textarea");
      await expect(preview(page)).toHaveAccessibleDescription("This preview stays in your browser until you apply it to your local draft. Changes are persisted only when you use the normal workspace save action; no separate suggestion record is created on the server.");
      await preview(page).fill(" ");
      await expect(apply).toBeDisabled();
      await preview(page).fill("Edited locally");
      await checkDraft("");
      await page.setViewportSize({ width: 390, height: 844 });
      for (const button of [apply, discard]) {
        await expect.poll(() => button.evaluate(el => { const { width, height } = el.getBoundingClientRect(); return Math.min(width, height); })).toBeGreaterThanOrEqual(44);
      }
      await action.press("Enter");
      await page.setViewportSize({ width: 1440, height: 1000 });
      await expect(preview(page)).toHaveCount(0);
      await checkDraft(action === apply ? "Edited locally" : "");
      await offline(stub);
    }
    await expect(status(page, "Applied to your local draft.")).toHaveText(
      "Applied to your local draft. Use the normal workspace save action to persist this change.");
    await contrast(page, ".generation-model-field > article [role=status]");
    expect(stub.invokes).toHaveLength(2);
    await offline(stub);
    if (inline) {
      await page.getByRole("button", { name: "保存商品" }).click();
      await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "云端与 AI" }).click();
    }
    await saveProduct(page, stub);
  });
}

async function saveProduct(page: Page, stub: Awaited<ReturnType<typeof setup>>) {
  await offline(stub);
  await page.getByRole("button", { name: "同步当前改动到服务端" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r2");
  await offline(stub, { saves: 1 });
  expect(stub.saves[0].products.find(p => p.id === "p-shirt")?.description).toBe("Edited locally");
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
  await offline(stub);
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
  await offline(stub);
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
    await offline(stub);
    if (success) {
      await preview(page).first().fill("Edited locally");
      await page.getByRole("button", { name: "Apply to local draft" }).first().click();
      await page.getByRole("button", { name: "Discard preview" }).click();
      await saveProduct(page, stub);
      expect(stub.saves[0].products.find(p => p.id === "p-shirt")?.seoTitle).toBe("");
    }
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
  await offline(stub);
});

const builderForm = (page: Page) =>
  page.locator(".generation-model-field:has(> .cli-quota):not(.m2-site-workspace *)");

async function openSites(page: Page) {
  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "站点生成" }).click();
  await expect(page.getByTestId("site-workspace")).toBeVisible();
}

for (const siteId of ["", "   ", "site-unowned"]) {
  test("Builder denies explicit " + JSON.stringify(siteId) + " before pairing", async ({ page }) => {
    const stub = await setup(page, { builderSite: siteId });
    await openSites(page);
    await expect(alert(page, bridgeCopy.denied)).toBeVisible();
    await expect(builderForm(page)).toHaveCount(0);
    await expect(page.getByTestId("site-workspace").getByLabel(bridgeCopy.code)).toBeVisible();
    expect(stub.pairs).toBe(0);
    expect(stub.invokes).toEqual([]);
    await offline(stub);
  });
}

test("legacy Builder resolves only an active owned site-default", async ({ page }) => {
  const stub = await setup(page, { builderSite: "legacy", sibling: true });
  await openSites(page);
  const form = builderForm(page);
  const input = form.getByLabel(bridgeCopy.code);
  await input.fill("offline-pairing");
  await input.press("Enter");
  await expect(form.getByText(bridgeCopy.paired)).toBeVisible();
  expect(decodeSessionContext(stub.pairedContext, "/pair")).toMatchObject({ activeSiteId: "site-default" });
  await form.getByRole("button", { name: "生成建议 · headline" }).click();
  await expect(preview(page)).toHaveValue("Offline suggestion");
  const second = page.locator('[data-site-id="site-second"]');
  await second.getByRole("button", { name: "切换站点" }).click();
  await expect(second).toHaveAttribute("aria-current", "true");
  await expect(alert(page, bridgeCopy.denied)).toBeVisible();
  await expect(form).toHaveCount(0);
  await expect(preview(page)).toHaveCount(0);
  await expect.poll(() => stub.revokes).toBe(1);
  expect(stub.pairs).toBe(1);
  expect(stub.invokes).toHaveLength(1);
  await offline(stub);
});

for (const surface of ["Builder", "SiteWorkspace"]) {
  test(surface + " discard, apply and normal save", async ({ page }) => {
    const stub = await setup(page);
    await openSites(page);
    await expect(code(page)).toHaveCount(2);
    const form = surface === "Builder" ? builderForm(page) : page.getByTestId("site-workspace");
    const input = form.getByLabel(bridgeCopy.code);
    await input.fill("offline-pairing");
    await input.press("Enter");
    await expect(form.getByText(bridgeCopy.paired)).toBeVisible();
    expect(decodeSessionContext(stub.pairedContext, "/pair")).toMatchObject({ activeSiteId: "site-default" });
    const headline = page.getByLabel("主标题", { exact: true });
    const original = await headline.inputValue();
    const generate = form.getByRole("button", { name: "生成建议 · headline" });
    await generate.click();
    await preview(page).fill("Discard me");
    await form.getByRole("button", { name: "Discard preview" }).click();
    await expect(preview(page)).toHaveCount(0);
    await expect(headline).toHaveValue(original);
    await offline(stub);
    await generate.click();
    await preview(page).fill("Edited locally");
    await expect(headline).toHaveValue(original);
    await offline(stub);
    await form.getByRole("button", { name: "Apply to local draft" }).click();
    await expect(headline).toHaveValue("Edited locally");
    await offline(stub);
    // Both editors feed the same pending site draft. The assortment save is unrelated.
    await page.getByRole("button", { name: "生成并保存草稿" }).click();
    await expect.poll(() => stub.siteSaves).toHaveLength(1);
    expect(stub.siteSaves[0]).toMatchObject({ headline: "Edited locally" });
    await offline(stub, { siteSaves: 1 });
  });
}

async function contrast(page: Page, ...selectors: string[]) {
  for (const selector of selectors) await expect(page.locator(selector).first()).toBeVisible();
  const ratios = await page.locator(selectors.join(", ")).evaluateAll(nodes => nodes.map(node => {
    const rgb = (value: string) => value.match(/[\d.]+/g)!.map(Number);
    const luminance = (color: number[]) => color.slice(0, 3).reduce((total, channel, i) => {
      const x = channel / 255;
      return total + [0.2126, 0.7152, 0.0722][i] * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    }, 0);
    let background = [255, 255, 255];
    const ancestors = [];
    for (let el: Element | null = node; el; el = el.parentElement) ancestors.unshift(el);
    for (const el of ancestors) {
      const [r, g, b, alpha = 1] = rgb(getComputedStyle(el).backgroundColor);
      background = [r, g, b].map((v, i) => v * alpha + background[i] * (1 - alpha));
    }
    const fg = luminance(rgb(getComputedStyle(node).color));
    const bg = luminance(background);
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
  }));
  expect(ratios.length).toBeGreaterThanOrEqual(selectors.length);
  expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5);
}

for (const surface of ["CloudWorkbench single", "CloudWorkbench batch", "Catalog", "Builder", "SiteWorkspace"]) {
  test(surface + " synthetic support exercises each CLI independently", async ({ page }) => {
    const stub = await setup(page);
    const site = surface === "Builder" || surface === "SiteWorkspace";
    const isBatch = surface === "CloudWorkbench batch";
    const form = surface === "Builder" ? builderForm(page)
      : surface === "SiteWorkspace" ? page.getByTestId("site-workspace") : page;
    if (site) {
      await openSites(page);
      const input = form.getByLabel(bridgeCopy.code);
      await input.fill("offline-pairing");
      await input.press("Enter");
      await expect(form.getByText(bridgeCopy.paired)).toBeVisible();
    } else {
      if (surface === "Catalog") {
        await catalog(page);
        await page.getByRole("button", { name: "编辑 Noma Linen Shirt" }).click();
      } else if (!isBatch) {
        await target(page).selectOption("p-shirt");
      }
      await pair(page);
    }

    const generate = site ? form.getByRole("button", { name: "生成建议 · headline" })
      : surface === "Catalog" ? page.getByRole("button", { name: "生成详情描述建议" })
      : isBatch ? batch(page) : submit(page);
    const targets = site ? [{ kind: "site", field: "headline" }]
      : (isBatch ? ["description", "seoTitle"] : ["description"]).map(field =>
        ({ kind: "product", productId: "p-shirt", field }));
    const previews = form.getByRole("textbox", { name: "Editable preview text", exact: true });
    expect(cliCatalog).toHaveLength(9);
    for (const [i, entry] of cliCatalog.entries()) {
      await form.getByRole("combobox", { name: "CLI", exact: true }).selectOption(entry.cli);
      await generate.click();
      await expect(previews).toHaveCount(targets.length);
      expect(stub.invokes.slice(i * targets.length)).toMatchObject(
        targets.map(target => ({ cli: entry.cli, prompt: { target } })));
      for (const { field } of targets) {
        await expect(previews.first(), field).toHaveValue("Offline suggestion");
        await form.getByRole("button", { name: "Discard preview" }).first().click();
      }
      await expect(previews).toHaveCount(0);
    }
    expect(stub.invokes).toHaveLength(isBatch ? 18 : 9);
    await offline(stub);
  });
}

for (const change of ["logout", "target type", "active site"]) {
  test(change + " revokes old context and drops pending quota and preview", async ({ page }) => {
    const switchingSite = change === "active site";
    const stub = await setup(page, { sibling: switchingSite });
    if (switchingSite) await page.getByLabel("建议目标类型").selectOption("site");
    await pair(page);
    if (switchingSite) expect(decodeSessionContext(stub.pairedContext, "/pair"))
      .toMatchObject({ activeSiteId: "site-default" });
    const pending = gate();
    const revoke = gate();
    stub.beforeRevoke = () => revoke.wait;
    stub.beforeQuota = stub.beforeReply = () => pending.wait;
    await page.locator(".cli-quota article").first().getByRole("button").click();
    await expect.poll(() => stub.reads.length).toBe(1);
    await submit(page).click();
    await expect.poll(() => stub.invokes.length).toBe(1);
    if (change === "logout") await page.getByRole("button", { name: "断开云端会话" }).click();
    else if (switchingSite) await page.getByLabel("目标站点", { exact: true }).selectOption("site-second");
    else await page.getByLabel("建议目标类型").selectOption("site");
    await expect.poll(() => stub.revokes).toBe(1);
    // The old worker has not acknowledged revoke. Local teardown must already be complete.
    expect(await disconnect(page).count()).toBe(0);
    expect(await page.locator(".cli-quota article").count()).toBe(0);
    expect(await preview(page).count()).toBe(0);
    revoke.release();
    pending.release();
    if (change !== "logout") {
      if (!switchingSite) await page.getByLabel("建议目标类型").selectOption("product");
      await pair(page);
      if (switchingSite) expect(decodeSessionContext(stub.pairedContext, "/pair"))
        .toMatchObject({ activeSiteId: "site-second" });
    } else await expect(page.getByRole("tab", { name: "注册新商家租户" })).toBeVisible();
    await expect(preview(page)).toHaveCount(0);
    await expect(page.locator(".cli-quota article").filter({ hasText: "80%" })).toHaveCount(0);
    expect(stub.invokes).toHaveLength(1);
    expect(stub.reads).toHaveLength(1);
    await offline(stub);
  });
}
