// A1r2 V3-S2: real UI -> real BusinessHub server (SQLite file) -> accepted V3-S1
// loopback wire transport -> loopback stub. No /api/v1 route is mocked. The
// stack runs on its own ephemeral loopback ports so the default webServer
// stack (43181/43179) and the other specs are untouched. Synthetic credentials
// are generated in memory per call and never logged, written or screenshotted.
// Official-price match is out of scope (depends on V1-S2): cost is checked
// against the fixture price table (2,000,000 in / 7,000,000 out USD micros per 1M).
// Round 2: tenant-only isolation (same user in two tenants), per-suggestion and
// per-attempt cost checks, and a CDP Fetch pre-connect guard that also sees
// every redirect hop (page.route only sees the first URL of a redirect chain).
import { test, expect, request as pwRequest, type Page } from "@playwright/test";
import { fork, spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

type Row = { host: string; path: string; hasAuth: boolean; model: string };
type Counts = { loopbackAttempts: number; realHostAttempts: number; adapterRequests: number; substituteAttempts: number };
type Observation = Counts & { requests: Row[] };
type Stub = { origin: string; close: () => Promise<void> };
type Account = { email: string; password: string; tenantId: string; tenantName: string; token: string };
type Shape = "standard" | "token-plan";
/** One cost record: a persisted suggestion (with its rendered card text) or an ai_attempts row (with status). */
type CostRow = { id: string; micros: number; inputTokens: number; outputTokens: number; status?: string; shown?: string };

const PRICE_IN = 2_000_000, PRICE_OUT = 7_000_000, TOKENS_IN = 10_000, TOKENS_OUT = 10_000;
const CALL_MICROS = (TOKENS_IN * PRICE_IN + TOKENS_OUT * PRICE_OUT) / 1_000_000; // 90,000
const CALL_SHOWN = "$0.0900";
const PASSWORD = "StrongPass!2026";
const SESSION_KEY = "businesshub-cloud-session:v1"; // app/src/domain/cloudClient.ts:177
const openai = (model: string): Row => ({ host: "api.openai.com", path: "/v1/chat/completions", hasAuth: true, model });
const anthropic = (model: string): Row => ({ host: "api.anthropic.com", path: "/v1/messages", hasAuth: true, model });
const d411 = (model: string) =>
  `服务商 OpenAI 拒绝了模型 ${model} 的调用请求；请检查当前租户已配置的 API 凭据是否具备该服务商、区域与模型的调用权限（已保存的模型选择保持不变）。`;

const stack = {
  appDir: "", tmp: "", obsFile: "", dbPath: "", keys: "", appPort: 0, uiPort: 0,
  stub: undefined as Stub | undefined, harness: undefined as ChildProcess | undefined, vite: undefined as ChildProcess | undefined,
  assertWire: undefined as undefined | ((actual: Row[], expected: Row[]) => void),
  browserExternal: [] as string[], expectedWire: 0,
  totals: { loopbackAttempts: 0, realHostAttempts: 0, adapterRequests: 0, substituteAttempts: 0 } as Counts,
};
const ui = () => `http://127.0.0.1:${stack.uiPort}`;
const guarded = new WeakSet<Page>();

async function freePort(): Promise<number> {
  return new Promise((ok, fail) => {
    const s = createServer();
    s.once("error", fail);
    s.listen(0, "127.0.0.1", () => { const p = (s.address() as { port: number }).port; s.close(() => ok(p)); });
  });
}
async function waitFor(url: string, timeoutMs = 60_000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    try { if ((await fetch(url)).status < 500) return; } catch { /* not up yet */ }
    if (Date.now() > end) throw new Error(`Timed out waiting for ${url}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}
// Round 3: the frozen V3-S1 transport (scripts/v3-wire-transport.mjs:35) rewrites
// observation.json with writeFileSync several times per adapter request from the
// harness child, so a concurrent read can see an empty or half-written file.
const COUNT_KEYS = ["loopbackAttempts", "realHostAttempts", "adapterRequests", "substituteAttempts"] as const;
const PLACEHOLDER_MODEL = "[unavailable]"; // observeWireRequest default until the body is inspected (transport :48 -> :63)
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const isCompleteObservation = (value: unknown): value is Observation => {
  if (value === null || typeof value !== "object") return false;
  const o = value as Record<string, unknown>;
  return Array.isArray(o.requests) && COUNT_KEYS.every((k) => typeof o[k] === "number" && Number.isFinite(o[k]));
};
/**
 * Bounded-timeout complete snapshot reader. Retries on empty/truncated JSON
 * (SyntaxError), an incomplete snapshot shape, and transient Windows EBUSY/EPERM
 * until timeoutMs; then re-throws the last error (a persistent parse failure
 * stays a SyntaxError). Any other error is thrown at once.
 */
async function readObservation(filePath = stack.obsFile, timeoutMs = 5_000, intervalMs = 15): Promise<Observation> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    let failure: unknown;
    try {
      const parsed: unknown = JSON.parse(await readFile(filePath, "utf8"));
      if (isCompleteObservation(parsed)) return parsed;
      failure = new Error(`Incomplete observation snapshot in ${filePath}`);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (!(error instanceof SyntaxError) && code !== "EBUSY" && code !== "EPERM") throw error;
      failure = error;
    }
    if (Date.now() >= deadline) throw failure;
    await sleep(intervalMs);
  }
}
async function startHarness(catalog: "full" | "narrow") {
  stack.harness = fork(join(stack.appDir, "e2e", "fixtures", "v3-harness.mjs"), [], {
    stdio: ["ignore", "inherit", "inherit", "ipc"],
    env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, AI_WIRE_TEST_MODE: "loopback", V3_STUB_ORIGIN: stack.stub!.origin,
      V3_OBSERVATION_FILE: stack.obsFile, V3_DB_PATH: stack.dbPath, V3_APP_PORT: String(stack.appPort), V3_UI_ORIGIN: ui(),
      V3_CREDENTIAL_KEYS: stack.keys, V3_CATALOG: catalog },
  });
  await waitFor(`http://127.0.0.1:${stack.appPort}/api/v1/health`);
}
async function stopHarness() {
  const child = stack.harness;
  if (!child) return;
  if (child.exitCode === null) {
    await new Promise<void>((r) => { child.once("exit", () => r()); child.send("stop"); setTimeout(() => { child.kill(); r(); }, 5_000); });
  }
  const last = await readObservation();
  for (const key of COUNT_KEYS) stack.totals[key] += last[key];
  stack.harness = undefined;
}
async function stubConfig(body: Record<string, unknown>) {
  const r = await fetch(`${stack.stub!.origin}/__v3/config`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  expect(r.status).toBe(200);
}
async function stubCounts() {
  return (await (await fetch(`${stack.stub!.origin}/__v3/counts`)).json()) as { count: number; rejectedNonLoopback: number };
}
/** One expected business operation: exact wire rows, no real host, no substitute. */
async function wireOp(expected: Row[], op: () => Promise<void>) {
  const before = (await readObservation()).requests.length;
  await op();
  // Capture ONE complete snapshot that reached before + expected rows with every new
  // row finalized (or a real-host/substitute attempt already counted, so the
  // assertions below report it); all checks run on that same snapshot.
  const captured: { snapshot?: Observation } = {};
  await expect.poll(async () => {
    const snap = await readObservation();
    const fresh = snap.requests.slice(before);
    const settled = fresh.length >= expected.length &&
      (snap.realHostAttempts > 0 || snap.substituteAttempts > 0 || fresh.every((r) => r.model !== PLACEHOLDER_MODEL));
    captured.snapshot = settled ? snap : undefined;
    return settled ? snap.requests.length : -1;
  }).toBe(before + expected.length);
  const after = captured.snapshot;
  if (!after) throw new Error("wireOp: no settled observation snapshot");
  stack.assertWire!(after.requests.slice(before), expected);
  expect(after.realHostAttempts).toBe(0);
  expect(after.substituteAttempts).toBe(0);
  stack.expectedWire += expected.length;
}

// ---- browser pre-connect guard (CDP Fetch, Request stage: every request and every redirect hop) ----
const isLoopbackOrLocal = (raw: string) => {
  const url = new URL(raw);
  if (!/^(https?|wss?):$/.test(url.protocol)) return true; // data:, blob:, about: never reach the network
  return url.hostname === "127.0.0.1" || url.hostname === "localhost";
};
async function installGuard(page: Page, sink: string[]) {
  const cdp = await page.context().newCDPSession(page);
  cdp.on("Fetch.requestPaused", (event: { requestId: string; request: { url: string } }) => {
    if (isLoopbackOrLocal(event.request.url)) {
      void cdp.send("Fetch.continueRequest", { requestId: event.requestId }).catch(() => undefined);
      return;
    }
    const url = new URL(event.request.url);
    sink.push(`${url.protocol}//${url.host}${url.pathname}`);
    void cdp.send("Fetch.failRequest", { requestId: event.requestId, errorReason: "BlockedByClient" }).catch(() => undefined);
  });
  await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
}
async function ensureGuard(page: Page) {
  if (guarded.has(page)) return;
  guarded.add(page);
  await installGuard(page, stack.browserExternal);
}
function assertNoBrowserExternal(destinations: string[]) {
  if (destinations.length > 0) throw new Error(`browser non-loopback destinations: ${destinations.join(", ")}`);
}

// ---- cost checks: every row individually, never the sum ----
const usd = (micros: number) => `$${(micros / 1_000_000).toFixed(4)}`;
function assertEachCost(rows: CostRow[], count: number) {
  if (rows.length !== count) throw new Error(`cost rows: expected ${count}, got ${rows.length}`);
  for (const r of rows) {
    const bad = [
      r.micros !== CALL_MICROS && `estimatedUsdMicros ${r.micros}`,
      r.inputTokens !== TOKENS_IN && `inputTokens ${r.inputTokens}`,
      r.outputTokens !== TOKENS_OUT && `outputTokens ${r.outputTokens}`,
      r.status !== undefined && r.status !== "succeeded" && `status ${r.status}`,
      r.shown !== undefined && !r.shown.includes(`${r.inputTokens} in / ${r.outputTokens} out (${usd(r.micros)})`) && `card text ${JSON.stringify(r.shown)}`,
    ].filter(Boolean);
    if (bad.length > 0) throw new Error(`cost mismatch on ${r.id}: ${bad.join("; ")}`);
  }
}
function attemptRows(tenantId: string): CostRow[] {
  const db = new DatabaseSync(stack.dbPath, { readOnly: true });
  try {
    const rows = db.prepare("SELECT id, status, input_tokens, output_tokens, estimated_usd_micros FROM ai_attempts WHERE tenant_id = ? ORDER BY created_at, rowid")
      .all(tenantId) as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), status: String(r.status), inputTokens: Number(r.input_tokens),
      outputTokens: Number(r.output_tokens), micros: Number(r.estimated_usd_micros) }));
  } finally { db.close(); }
}

// ---- real API (register, credential PATCH, reads); bearer token stays in memory ----
const synthKey = (shape: Shape) => `${shape === "standard" ? "sk-" : "sk-sp-"}${randomBytes(24).toString("hex")}`;
async function api(token: string | undefined, method: "GET" | "POST" | "PATCH", path: string, data?: unknown) {
  const ctx = await pwRequest.newContext({ baseURL: ui(),
    extraHTTPHeaders: { origin: ui(), ...(token ? { authorization: `Bearer ${token}` } : {}) } });
  try {
    const r = await ctx.fetch(path, { method, data });
    return { status: r.status(), body: (await r.json().catch(() => null)) as Record<string, unknown> | null };
  } finally { await ctx.dispose(); }
}
async function register(label: string): Promise<Account> {
  const email = `v3-${label}-${Date.now()}-${randomBytes(3).toString("hex")}@atelier.example`;
  const r = await api(undefined, "POST", "/api/v1/auth/register", { email, password: PASSWORD, displayName: `V3 ${label}`, tenantName: `V3 ${label}` });
  expect(r.status, "register").toBe(201);
  const body = r.body as { token: string; tenant: { id: string; name: string } };
  return { email, password: PASSWORD, tenantId: body.tenant.id, tenantName: body.tenant.name, token: body.token };
}
/** Real POST /api/v1/auth/login pinned to one tenant (server/src/app.ts:975-1007). */
async function apiLogin(email: string, tenantId: string): Promise<Account> {
  const r = await api(undefined, "POST", "/api/v1/auth/login", { email, password: PASSWORD, tenantId });
  expect(r.status, "login").toBe(200);
  const body = r.body as { token: string; tenant: { id: string; name: string } };
  expect(body.tenant.id, "login landed in the requested tenant").toBe(tenantId);
  return { email, password: PASSWORD, tenantId, tenantName: body.tenant.name, token: body.token };
}
async function setRoute(acct: Account, provider: string, region: string, shape: Shape = "standard") {
  const apiKey = synthKey(shape);
  const r = await api(acct.token, "PATCH", `/api/v1/tenants/${acct.tenantId}/ai/settings`, { provider, region, apiKey });
  expect(r.status, `settings PATCH ${provider}/${region}`).toBe(200);
  expect(JSON.stringify(r.body)).not.toContain(apiKey);
  return apiKey;
}
async function readModels(acct: Account) {
  const r = await api(acct.token, "GET", `/api/v1/tenants/${acct.tenantId}/ai/models`);
  expect(r.status).toBe(200);
  return r.body as { rememberedModel: { modelId: string } | null; rememberedUnavailable: boolean; effectiveDefault: { modelId: string } | null };
}
const remembered = async (acct: Account) => (await readModels(acct)).rememberedModel?.modelId ?? null;

// ---- UI ----
const listbox = (page: Page) => page.getByRole("listbox", { name: "模型" });
const option = (page: Page, name: string) => page.getByRole("option", { name, exact: true });
const single = (page: Page) => page.getByRole("button", { name: "生成文案建议" });
const batch = (page: Page) => page.getByRole("button", { name: /一键批量补齐缺内容商品建议/ });
const bench = (page: Page) => page.getByTestId("ai-suggestion-workbench");
const cloudNav = (page: Page) => page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "云端与 AI" });
/** The account whose session the page's UI currently holds (set by uiLogin / uiTenantSession). */
const uiAccount = new WeakMap<Page, Account>();

async function uiLogin(page: Page, acct: Account) {
  await ensureGuard(page);
  await page.goto(ui());
  await cloudNav(page).click();
  await expect(page.getByTestId("server-health-badge")).toContainText("服务端已就绪 (SQLITE)");
  await page.getByRole("tab", { name: "登录已有租户" }).click();
  await page.getByLabel("邮箱账号").fill(acct.email);
  await page.getByLabel("登录密码（至少 8 位）").fill(acct.password);
  await page.getByRole("button", { name: "登录服务端" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();
  uiAccount.set(page, acct);
}
/**
 * The UI login form sends no tenantId (memberships[0] wins), so a tenant-pinned
 * session comes from a real POST /api/v1/auth/login in the browser context
 * (sets the session cookie) and is hydrated the way App.tsx:385 restores a
 * saved session. Asserts the rendered tenant and the stored session tenant.
 */
async function uiTenantSession(page: Page, acct: Account) {
  await ensureGuard(page);
  const r = await page.request.post(`${ui()}/api/v1/auth/login`, { headers: { origin: ui() },
    data: { email: acct.email, password: acct.password, tenantId: acct.tenantId } });
  expect(r.status(), "tenant-pinned login").toBe(200);
  const session = (await r.json()) as { tenant: { id: string } };
  expect(session.tenant.id).toBe(acct.tenantId);
  await page.goto(ui());
  await page.evaluate(([key, value]) => sessionStorage.setItem(key, value), [SESSION_KEY, JSON.stringify(session)] as const);
  await page.reload();
  await cloudNav(page).click();
  await expect(page.getByTestId("server-health-badge")).toContainText("服务端已就绪 (SQLITE)");
  await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();
  await expect(page.getByText(acct.tenantName, { exact: false }).first()).toBeVisible();
  expect(await page.evaluate((key) => (JSON.parse(sessionStorage.getItem(key) ?? "null") as { tenant?: { id?: string } } | null)?.tenant?.id, SESSION_KEY))
    .toBe(acct.tenantId);
  uiAccount.set(page, acct);
}
async function relogin(page: Page, acct: Account) {
  await page.getByRole("button", { name: "断开云端会话" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toHaveCount(0);
  await uiTenantSession(page, acct);
}
/**
 * F6 (W1 retro): a session restored from the login response has no revision, so
 * the badge renders the `r{session.revision ?? 1}` fallback (cloudFeatures.tsx:1310)
 * until refreshTenantResources hydrates it (cloudFeatures.tsx:282-289). Reading
 * the badge once right after login could see that transient "r1" and try to
 * migrate a tenant that already has data: the editor has no migrate button
 * (click timeout) and a manager's badge never reaches r2. Wait for the badge to
 * show the server's real workspace revision before deciding.
 */
async function openGeneration(page: Page) {
  const acct = uiAccount.get(page);
  if (!acct) throw new Error("openGeneration: no UI session account recorded for this page");
  const ws = await api(acct.token, "GET", `/api/v1/tenants/${acct.tenantId}/workspace`);
  expect(ws.status, "workspace GET").toBe(200);
  const serverRevision = (ws.body as { revision: number }).revision;
  expect(Number.isInteger(serverRevision) && serverRevision >= 1, `server revision ${serverRevision}`).toBe(true);
  const badge = page.getByTestId("cloud-revision-badge");
  await expect(badge).toHaveText(`r${serverRevision}`);
  if (serverRevision === 1) {
    await page.getByRole("button", { name: "将当前本地数据迁入服务端" }).click();
    await expect(badge).toHaveText("r2");
  }
  await page.getByLabel("目标商品").selectOption("p-shirt");
  await page.getByLabel("商品目标字段").selectOption("description");
  await expect(listbox(page)).toBeVisible();
}
const budgetBox = (page: Page) => page.getByTestId("ai-budget-box");
/** Every persisted suggestion, located by its id on the page, with its rendered card text. */
async function suggestionRows(page: Page, acct: Account): Promise<CostRow[]> {
  const r = await api(acct.token, "GET", `/api/v1/tenants/${acct.tenantId}/suggestions`);
  expect(r.status, "suggestions GET").toBe(200);
  const list = (r.body as { suggestions: { id: string; cost: { inputTokens: number; outputTokens: number; estimatedUsdMicros: number } }[] }).suggestions;
  const rows: CostRow[] = [];
  for (const s of list) {
    const card = page.getByTestId(`suggestion-item-${s.id}`);
    await expect(card).toBeVisible();
    rows.push({ id: s.id, micros: s.cost.estimatedUsdMicros, inputTokens: s.cost.inputTokens, outputTokens: s.cost.outputTokens,
      shown: (await card.innerText()).replace(/\s+/g, " ") });
  }
  return rows;
}
const cards = (page: Page) => bench(page).locator('[data-testid^="suggestion-item-"]');

test.describe("A1r2 V3-S2: D4 selector and generation on the local wire stub", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    expect(CALL_MICROS).toBe(90_000);
    expect(usd(CALL_MICROS)).toBe(CALL_SHOWN);
    // --repeat-each in one worker reuses this module: every repeat starts from zero.
    stack.browserExternal = [];
    stack.expectedWire = 0;
    stack.totals = { loopbackAttempts: 0, realHostAttempts: 0, adapterRequests: 0, substituteAttempts: 0 };
    stack.harness = undefined;
    stack.vite = undefined;
    stack.appDir = resolve(test.info().config.rootDir, "..");
    const scripts = resolve(stack.appDir, "..", "scripts");
    const { startWireStub } = (await import(pathToFileURL(join(scripts, "v3-wire-stub.mjs")).href)) as { startWireStub: (port: number) => Promise<Stub> };
    const { assertWireOperation } = (await import(pathToFileURL(join(scripts, "v3-wire-transport.mjs")).href)) as { assertWireOperation: (a: Row[], e: Row[]) => void };
    stack.assertWire = assertWireOperation;
    stack.tmp = mkdtempSync(join(tmpdir(), "a1r2-v3-s2-"));
    stack.obsFile = join(stack.tmp, "observation.json");
    stack.dbPath = join(stack.tmp, "v3.sqlite");
    stack.keys = JSON.stringify({ "1": randomBytes(32).toString("hex") });
    [stack.appPort, stack.uiPort] = [await freePort(), await freePort()];
    stack.stub = await startWireStub(0);
    await stubConfig({ status: 200, inputTokens: TOKENS_IN, outputTokens: TOKENS_OUT, content: "V3 fixture copy", rationale: "V3 fixture rationale" });
    await startHarness("full");
    stack.vite = spawn(process.execPath, [join(stack.appDir, "node_modules", "vite", "bin", "vite.js"), "--host", "127.0.0.1", "--port", String(stack.uiPort), "--strictPort"],
      { cwd: stack.appDir, stdio: "ignore", env: { ...process.env, VITE_API_PROXY_TARGET: `http://127.0.0.1:${stack.appPort}` } });
    await waitFor(ui());
  });

  test.afterAll(async () => {
    await stopHarness();
    const stub = await stubCounts();
    console.log(`[v3-egress] browserExternal=${stack.browserExternal.length} realHostAttempts=${stack.totals.realHostAttempts} substituteAttempts=${stack.totals.substituteAttempts} adapterRequests=${stack.totals.adapterRequests} expectedWireRows=${stack.expectedWire} stubRequests=${stub.count} rejectedNonLoopback=${stub.rejectedNonLoopback}`);
    const vite = stack.vite;
    if (vite && vite.exitCode === null && vite.signalCode === null) {
      const exited = new Promise<void>((r) => vite.once("exit", () => r()));
      vite.kill();
      await exited;
    }
    stack.vite = undefined;
    await stack.stub?.close();
    rmSync(stack.tmp, { recursive: true, force: true });
    assertNoBrowserExternal(stack.browserExternal);
    expect(stack.totals.realHostAttempts).toBe(0);
    expect(stack.totals.substituteAttempts).toBe(0);
    expect(stack.totals.adapterRequests).toBe(stack.expectedWire);
    expect(stub.count).toBe(stack.expectedWire);
    expect(stub.rejectedNonLoopback).toBe(0);
  });

  for (const shape of ["standard", "token-plan"] as const) {
    test(`${shape} credential, fallback off: provider settings, default save, single + batch, visible result, cost shown == stored per suggestion and attempt`, async ({ page }) => {
      const acct = await register(shape);
      const key = await setRoute(acct, "openai", "global", shape);
      await uiLogin(page, acct);

      await page.getByRole("button", { name: "展开 API 设置" }).click();
      const box = page.locator(".default-model-settings");
      await expect(box).toHaveAttribute("data-state", "editable");
      await expect(box.getByTestId("api-settings-provider")).toContainText(/openai/i);
      await expect(box.getByTestId("api-settings-region")).toContainText("global");
      expect(await box.getByRole("radio").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(["synthetic-first", "synthetic-second"]);
      await box.locator('input[type=radio][value="synthetic-second"]').check();
      await box.getByRole("button", { name: "保存默认模型" }).click();
      await expect(box).toHaveAttribute("data-state", "saved");
      expect((await readModels(acct)).effectiveDefault?.modelId).toBe("synthetic-second");

      await openGeneration(page);
      await expect(option(page, "使用租户默认")).toHaveAttribute("aria-selected", "true");
      expect(attemptRows(acct.tenantId)).toEqual([]);

      // single: 1 suggestion, +1 succeeded attempt
      await wireOp([openai("synthetic-second")], () => single(page).click());
      await expect(bench(page)).toContainText("V3 fixture copy");
      await expect(cards(page)).toHaveCount(1);
      assertEachCost(await suggestionRows(page, acct), 1);
      await expect.poll(() => attemptRows(acct.tenantId).length).toBe(1);
      assertEachCost(attemptRows(acct.tenantId), 1);
      await expect(budgetBox(page)).toContainText("今日预估消耗：$0.0900");

      // batch: 3 suggestions in total (2 new), +2 succeeded attempts, each checked on its own
      await wireOp([openai("synthetic-second"), openai("synthetic-second")], () => batch(page).click());
      await expect(cards(page)).toHaveCount(3);
      assertEachCost(await suggestionRows(page, acct), 3);
      await expect.poll(() => attemptRows(acct.tenantId).length).toBe(3);
      assertEachCost(attemptRows(acct.tenantId).slice(1), 2);
      await expect(budgetBox(page)).toContainText("今日预估消耗：$0.2700");
      const budget = await api(acct.token, "GET", `/api/v1/tenants/${acct.tenantId}/ai-budget`);
      expect((budget.body as { spentTodayUsdMicros: number }).spentTodayUsdMicros).toBe(3 * CALL_MICROS);
      expect(await page.content()).not.toContain(key);
    });
  }

  test("remembered pick is isolated per tenant, user, provider and region; reset clears it on accepted generation", async ({ page }) => {
    const owner = await register("iso-a");
    await setRoute(owner, "openai", "global");
    await uiLogin(page, owner);
    await openGeneration(page);
    await option(page, "synthetic-second").click();
    await wireOp([openai("synthetic-second")], () => single(page).click());
    await expect.poll(() => remembered(owner)).toBe("synthetic-second");
    await relogin(page, owner);
    await openGeneration(page);
    await expect(option(page, "synthetic-second")).toHaveAttribute("aria-selected", "true");

    // tenant only: the SAME user joins tenant B on the SAME provider and region
    const hostB = await register("iso-b");
    await setRoute(hostB, "openai", "global");
    const joined = await api(hostB.token, "POST", `/api/v1/tenants/${hostB.tenantId}/memberships`, { email: owner.email, role: "editor" });
    expect(joined.status, "owner joins tenant B").toBe(200);
    const ownerInA = await apiLogin(owner.email, owner.tenantId);
    const ownerInB = await apiLogin(owner.email, hostB.tenantId);
    expect(ownerInB.tenantName).not.toBe(ownerInA.tenantName);
    expect(await remembered(ownerInB)).toBeNull();
    expect(await remembered(ownerInA)).toBe("synthetic-second");
    // tenant B's own owner moves the local workspace in (migration needs tenant:manage); no wire call
    await relogin(page, hostB);
    await openGeneration(page);
    expect(await remembered(ownerInB)).toBeNull();
    await relogin(page, ownerInB);
    await openGeneration(page);
    await expect(option(page, "使用租户默认")).toHaveAttribute("aria-selected", "true");
    await option(page, "synthetic-first").click();
    await wireOp([openai("synthetic-first")], () => single(page).click());
    await expect.poll(() => remembered(ownerInB)).toBe("synthetic-first");
    expect(await remembered(ownerInA)).toBe("synthetic-second");
    await relogin(page, ownerInA);
    await openGeneration(page);
    await expect(option(page, "synthetic-second")).toHaveAttribute("aria-selected", "true");
    await relogin(page, ownerInB);
    await openGeneration(page);
    await expect(option(page, "synthetic-first")).toHaveAttribute("aria-selected", "true");
    expect(await remembered(ownerInA)).toBe("synthetic-second");
    expect(await remembered(ownerInB)).toBe("synthetic-first");
    await relogin(page, ownerInA);
    await openGeneration(page);
    await expect(option(page, "synthetic-second")).toHaveAttribute("aria-selected", "true");

    // user: editor in the same tenant starts on the tenant default and keeps its own pin
    const editorEmail = `v3-editor-${Date.now()}-${randomBytes(3).toString("hex")}@atelier.example`;
    await page.getByLabel("成员邮箱").fill(editorEmail);
    await page.getByLabel("分配角色").selectOption("editor");
    await page.getByLabel("初始密码（新成员适用）").fill(PASSWORD);
    await page.getByRole("button", { name: "保存成员权限" }).click();
    await expect.poll(async () => (await api(undefined, "POST", "/api/v1/auth/login", { email: editorEmail, password: PASSWORD })).status).toBe(200);
    const editor = await apiLogin(editorEmail, owner.tenantId);
    expect(await remembered(editor)).toBeNull();
    await relogin(page, editor);
    await openGeneration(page);
    await expect(option(page, "使用租户默认")).toHaveAttribute("aria-selected", "true");
    await option(page, "synthetic-first").click();
    await wireOp([openai("synthetic-first")], () => single(page).click());
    await expect.poll(() => remembered(editor)).toBe("synthetic-first");
    expect(await remembered(owner)).toBe("synthetic-second");

    // provider
    await setRoute(owner, "anthropic", "global");
    expect(await remembered(owner)).toBeNull();
    await relogin(page, owner);
    await openGeneration(page);
    await expect(option(page, "使用租户默认")).toHaveAttribute("aria-selected", "true");
    await wireOp([anthropic("synthetic-first")], () => single(page).click());
    await setRoute(owner, "openai", "global");
    expect(await remembered(owner)).toBe("synthetic-second");

    // region
    await setRoute(owner, "openai", "eu-west-fixture");
    expect(await remembered(owner)).toBeNull();
    await relogin(page, owner);
    await openGeneration(page);
    await expect(option(page, "使用租户默认")).toHaveAttribute("aria-selected", "true");
    await wireOp([openai("synthetic-first")], () => single(page).click());
    await setRoute(owner, "openai", "global");
    expect(await remembered(owner)).toBe("synthetic-second");
    expect(await remembered(ownerInB)).toBe("synthetic-first");

    // reset to the tenant default clears the pin once a generation is accepted
    await relogin(page, owner);
    await openGeneration(page);
    await expect(option(page, "synthetic-second")).toHaveAttribute("aria-selected", "true");
    await option(page, "使用租户默认").click();
    await wireOp([openai("synthetic-first")], () => single(page).click());
    await expect.poll(() => remembered(owner)).toBeNull();
    expect(await remembered(ownerInB)).toBe("synthetic-first");
    await relogin(page, owner);
    await openGeneration(page);
    await expect(option(page, "使用租户默认")).toHaveAttribute("aria-selected", "true");
  });

  test("D4-11: 401 and 403 denials show the approved copy, one wire attempt, no substitute, pick kept", async ({ page }) => {
    const acct = await register("deny");
    await setRoute(acct, "openai", "global");
    await uiLogin(page, acct);
    await openGeneration(page);
    await option(page, "synthetic-second").click();
    await wireOp([openai("synthetic-second")], () => single(page).click());
    try {
      for (const status of [401, 403]) {
        await stubConfig({ status });
        await wireOp([openai("synthetic-second")], () => single(page).click());
        await expect(page.getByTestId("cloud-error-banner")).toContainText(d411("synthetic-second"));
        await expect(option(page, "synthetic-second")).toHaveAttribute("aria-selected", "true");
        expect(await remembered(acct)).toBe("synthetic-second");
      }
    } finally {
      await stubConfig({ status: 200 });
    }
  });

  test("an unavailable remembered model blocks single and batch with zero wire attempts until an explicit re-pick", async ({ page }) => {
    const acct = await register("gone");
    await setRoute(acct, "openai", "global");
    await uiLogin(page, acct);
    await openGeneration(page);
    await option(page, "synthetic-second").click();
    await wireOp([openai("synthetic-second")], () => single(page).click());
    await expect.poll(() => remembered(acct)).toBe("synthetic-second");

    await stopHarness();
    await startHarness("narrow");
    expect((await readModels(acct)).rememberedUnavailable).toBe(true);
    await relogin(page, acct);
    await openGeneration(page);
    await expect(page.getByText("已选模型 synthetic-second 不可用", { exact: false })).toBeVisible();
    await expect(page.getByText(/因已记住的模型不可用，已禁用生成/)).toBeVisible();
    await expect(single(page)).toBeDisabled();
    await expect(batch(page)).toBeDisabled();
    expect((await readObservation()).requests).toHaveLength(0);

    await option(page, "synthetic-first").click();
    await expect(single(page)).toBeEnabled();
    await wireOp([openai("synthetic-first")], () => single(page).click());
    await expect.poll(() => remembered(acct)).toBe("synthetic-first");
    expect((await readModels(acct)).rememberedUnavailable).toBe(false);
  });

  test("snapshot reader control: an empty/half-written file recovers once completed; persistent truncation fails with SyntaxError", async () => {
    const dir = mkdtempSync(join(tmpdir(), "a1r2-v3-s2-obs-"));
    try {
      const file = join(dir, "observation.json");
      const full: Observation = { loopbackAttempts: 2, realHostAttempts: 0, adapterRequests: 1, substituteAttempts: 0,
        requests: [openai("synthetic-second")] };
      const text = JSON.stringify(full, null, 2);
      // (1) empty -> half-written prefix -> parseable but incomplete shape -> complete, all within the timeout
      writeFileSync(file, "");
      const started = Date.now();
      const reading = readObservation(file, 3_000, 10);
      await sleep(60);
      writeFileSync(file, text.slice(0, Math.floor(text.length / 2)));
      await sleep(60);
      writeFileSync(file, JSON.stringify({ requests: [] }));
      await sleep(60);
      writeFileSync(file, text);
      expect(await reading).toEqual(full);
      expect(Date.now() - started).toBeGreaterThanOrEqual(150);
      // (2) a half-written prefix that never completes: the parse error survives the timeout
      writeFileSync(file, text.slice(0, Math.floor(text.length / 2)));
      const failedAt = Date.now();
      const error = await readObservation(file, 300, 10).then(() => null, (e: unknown) => e);
      expect(error).toBeInstanceOf(SyntaxError);
      expect(Date.now() - failedAt).toBeGreaterThanOrEqual(300);
      // and an empty file that stays empty also fails as SyntaxError
      writeFileSync(file, "");
      await expect(readObservation(file, 200, 10)).rejects.toThrow(SyntaxError);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("negative control: the per-row cost check fails on mismatched rows even when the total is unchanged", () => {
    const good = (id: string, micros = CALL_MICROS): CostRow =>
      ({ id, micros, inputTokens: TOKENS_IN, outputTokens: TOKENS_OUT, status: "succeeded", shown: `${TOKENS_IN} in / ${TOKENS_OUT} out (${usd(micros)})` });
    const total = (rows: CostRow[]) => rows.reduce((sum, r) => sum + r.micros, 0);
    expect(usd(80_000)).toBe("$0.0800");
    expect(usd(100_000)).toBe("$0.1000");
    const skewedBatch = [good("ctl-batch-1", 80_000), good("ctl-batch-2", 100_000)];
    expect(total(skewedBatch)).toBe(2 * CALL_MICROS); // 180,000: the old summed check would pass
    expect(() => assertEachCost(skewedBatch, 2)).toThrow(/cost mismatch on ctl-batch-1: estimatedUsdMicros 80000/);
    const skewedAll = [good("ctl-single"), ...skewedBatch];
    expect(total(skewedAll)).toBe(3 * CALL_MICROS); // 270,000: the old summed check would pass
    expect(() => assertEachCost(skewedAll, 3)).toThrow(/cost mismatch on ctl-batch-1/);
    const attemptsOnly = skewedBatch.map((r) => ({ id: r.id, micros: r.micros, inputTokens: r.inputTokens, outputTokens: r.outputTokens, status: r.status }));
    expect(() => assertEachCost(attemptsOnly, 2)).toThrow(/cost mismatch on ctl-batch-1/);
    expect(() => assertEachCost([good("ctl-ok-1"), { ...good("ctl-ok-2"), shown: `${TOKENS_IN} in / ${TOKENS_OUT} out ($0.1000)` }], 2))
      .toThrow(/cost mismatch on ctl-ok-2: card text/);
    expect(() => assertEachCost([good("ctl-ok-1"), good("ctl-ok-2")], 2)).not.toThrow();
  });

  test("pre-connect guard control: direct and redirected non-loopback browser requests are blocked and counted", async ({ page }) => {
    const sink: string[] = [];
    await installGuard(page, sink);
    const failed: string[] = [];
    page.on("requestfailed", (r) => failed.push(`${r.url()} ${r.failure()?.errorText ?? ""}`));
    let hops = 0;
    const redirector = createHttpServer((_req, res) => { hops += 1; res.writeHead(302, { location: "https://example.invalid/v3-redirect-target" }); res.end(); });
    await new Promise<void>((ok) => redirector.listen(0, "127.0.0.1", () => ok()));
    const port = (redirector.address() as { port: number }).port;
    try {
      expect(() => assertNoBrowserExternal(sink)).not.toThrow();
      // (a) direct non-loopback request
      await expect(page.goto("https://example.invalid/v3-direct")).rejects.toThrow(/ERR_BLOCKED_BY_CLIENT/);
      expect(sink).toEqual(["https://example.invalid/v3-direct"]);
      expect(() => assertNoBrowserExternal(sink)).toThrow(/example\.invalid\/v3-direct/);
      // (b) loopback 302 -> non-loopback Location: the redirect hop is paused and failed pre-connect
      await expect(page.goto(`http://127.0.0.1:${port}/v3-hop`)).rejects.toThrow(/ERR_BLOCKED_BY_CLIENT/);
      expect(hops).toBe(1);
      expect(sink).toEqual(["https://example.invalid/v3-direct", "https://example.invalid/v3-redirect-target"]);
      expect(() => assertNoBrowserExternal(sink)).toThrow(/v3-redirect-target/);
      expect(failed.every((line) => line.endsWith("net::ERR_BLOCKED_BY_CLIENT"))).toBe(true);
      expect(failed.some((line) => line.startsWith("https://example.invalid/v3-redirect-target"))).toBe(true);
    } finally {
      await new Promise<void>((ok) => redirector.close(() => ok()));
    }
    // the suite-wide guard sink is separate and stays empty
    expect(stack.browserExternal).toEqual([]);
  });
});
