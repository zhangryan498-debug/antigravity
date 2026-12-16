import { test, expect } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import { ChildProcess } from "node:child_process";
import { mock } from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";
import { createServer as vite } from "vite";
import { cliCatalog } from "../../local-worker/cliCatalog";
import { createBridge } from "../../local-worker/cliBridge";
import { createHandler, startupConfig } from "../../local-worker/httpServer";
import { fixtureAdapter, privatePorts } from "../../local-worker/cliAdapters";
import { startCustomStack } from "../../scripts/s11-custom-wire-stub.mjs";

test.use({serviceWorkers: "block", screenshot: "off", video: "off", trace: "off"});

// Production has no admitted binaries or model IDs. Give each offline port a
// distinct static list so another CLI's valid model is a negative control.
const catalog = cliCatalog.map(entry => {
  const model = "fixture-" + entry.cli;
  return {...entry, models: [model], defaultEfforts: ["low"], perModelEfforts: {[model]: ["high"]},
    nativeInvokeSupported: true, nativeQuotaSupported: true};
});
const names = ["Codex", "Antigravity", "Claude Code", "Workbuddy", "Qoder", "Kimi Code", "OpenCode", "Command Code", "Hermes"];
const host = "127.0.0.1";

for (const role of ["owner", "admin", "editor", "viewer"]) {
  test("paired CLI quota and one-shot bridge contract · " + role, async ({page}) => {
    test.setTimeout(90000);
    page.setDefaultTimeout(8000);
    expect(cliCatalog.map(e => e.displayName)).toEqual(names);
    expect(cliCatalog[0].scopedException?.scope).toBe("sweep11-cli-slices-only");
    for (const entry of cliCatalog) {
      expect(entry).toMatchObject({models: [], nativeInvokeSupported: false, nativeQuotaSupported: false});
      expect(privatePorts[entry.cli]).toBeNull();
    }
    const worker = createServer();
    worker.unref();
    worker.listen(0, host);
    await once(worker, "listening");
    const address = worker.address();
    if (!address || typeof address === "string") throw Error("Expected TCP listener");
    const port = address.port;
    const workerOrigin = "http://" + host + ":" + port;
    const stack = await startCustomStack(options => vite({...options, plugins: [{
      name: "offline-worker-fixture", enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/local-worker/cliCatalog.ts")) return "export const cliCatalog = " + JSON.stringify(catalog);
        if (id.endsWith("/domain/cliBridgeClient.ts")) return source.replace("port = 4181", "port = " + port);
      },
    }]}));
    const {origin, repo, counts} = stack;
    const reads: string[] = [];
    const invocations: string[][] = [];
    const writes: string[] = [];
    let replacement = "";
    let degraded = false;
    let spawnGuard;
    try {
      const password = randomUUID();
      const email = role + "@fixture.example";
      const owner = await repo.registerUserWithTenant({email: "owner@fixture.example", password, displayName: "Owner", tenantName: "Offline"});
      const tenantId = owner.tenant.id;
      const userId = role === "owner" ? owner.user.id : (await repo.upsertMemberRole({tenantId, email, password, role})).userId;
      const bootstrapCode = randomBytes(32).toString("base64url");
      const holder = role === "editor";
      const dispatch = fixtureAdapter(request => ({
        executable: request.cli, args: [request.op], modelFlag: "--model", effortFlag: "--effort",
      }), {
        start(cli, args, _options, emit) {
          const quota = args[0] === "readQuota";
          if (quota) reads.push(cli);
          else invocations.push([cli, ...args]);
          const windows = [
            {status: "ok", window: "daily", usage: {value: 20, unit: "%"}, remaining: {value: 80, unit: "%"}},
            {status: "ok", window: "weekly", usage: {value: 100, unit: "%"}, remaining: {value: 0, unit: "%"}},
            {status: "unreadable", window: "monthly", unreadableReason: "missing_data"},
          ];
          const output = quota ? {refreshedAt: new Date().toISOString(),
            windows: degraded ? [windows[cli === "codex" ? 1 : 2]] : windows,
          } : {suggestion: {content: "Offline " + cli, rationale: "Structured fixture"}};
          emit("stdout", Buffer.from(JSON.stringify(output)));
          return {finished: Promise.resolve("ok"), terminateTree() {}};
        },
      });
      const bridge = createBridge({bootstrapCode, localAccountId: randomBytes(16).toString("base64url"),
        holderUserId: holder ? userId : undefined}, {}, "ipv4", {catalog, dispatch});
      worker.on("request", createHandler({...startupConfig({}), origin, port}, bridge));
      worker.on("close", bridge.invalidate);
      const login = await page.request.post(origin + "/api/v1/auth/login", {headers: {origin}, data: {tenantId, email, password}});
      expect(login.status()).toBe(200);
      const session = await login.json();
      expect(session.role).toBe(role);
      await page.addInitScript(data => {
        sessionStorage.setItem("businesshub-cloud-session:v1", JSON.stringify(data));
      }, session);
      await page.context().routeWebSocket("**/*", socket => {
        // Vite's client still probes its local HMR port in middleware mode.
        if (new URL(socket.url()).hostname !== host) counts.browserExternal++;
        void socket.close();
      });
      await page.context().route("**/*", route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin === origin) {
          if (req.method() !== "GET") writes.push(url.pathname);
          // The server has no live CLI mode selector. Only supply the F5 mode discriminator.
          if (url.pathname.endsWith("/ai/models")) return route.fulfill({json: {mode: "cli"}});
          return route.continue();
        }
        if (url.origin !== workerOrigin) {
          counts.browserExternal++;
          return route.abort();
        }
        if (replacement && url.pathname === "/invoke" && req.method() === "POST") {
          return route.continue({postData: JSON.stringify({...req.postDataJSON(), model: replacement})});
        }
        return route.continue();
      });
      await page.goto(origin);
      await page.getByRole("navigation", {name: "主导航"}).getByRole("button", {name: "云端与 AI"}).click();
      const code = page.getByLabel("One-time pairing code");
      await code.fill(bootstrapCode);
      spawnGuard = mock.method(ChildProcess.prototype, "spawn", () => { throw Error("Unexpected child process"); });
      const pair = page.waitForResponse(r => r.url() === workerOrigin + "/pair" && r.request().method() === "POST");
      await code.press("Enter");
      expect((await (await pair).json()).holder).toBe(holder);
      const cards = page.locator(".cli-quota article");
      const form = page.getByTestId("ai-suggestion-workbench");
      await expect(form).not.toContainText(/custom endpoint|自定义端点|套餐|订阅计划/i);
      await expect(form.getByLabel(/Custom endpoint configuration|^Model ID$|^Reasoning effort$/)).toHaveCount(0);
      if (role === "viewer") {
        await expect(page.locator(".cli-quota [role=alert]")).toBeVisible();
        await expect(cards).toHaveCount(0);
        expect(reads).toEqual([]);
        return;
      }
      await expect(cards).toHaveCount(9);
      expect(reads).toEqual([]);
      await cards.first().getByRole("button", {name: "Refresh quota"}).click();
      await expect(cards.first()).toContainText("80%");
      expect(reads).toEqual(["codex"]);
      await page.getByRole("button", {name: "Refresh all 9"}).click();
      await expect(cards.getByText("80%", {exact: true})).toHaveCount(9);
      expect(reads.slice(1).sort()).toEqual(catalog.map(e => e.cli).sort());
      const model = page.getByLabel("CLI model (this invocation only)");
      const effort = page.getByLabel("Reasoning effort (this invocation only)");
      const submit = page.getByRole("button", {name: "生成文案建议"});
      const storage = () => page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
      const before = await storage();
      for (const [index, entry] of catalog.entries()) {
        const card = cards.nth(index);
        await expect(card.getByRole("heading")).toHaveText("CLI · " + entry.displayName);
        await expect(card.locator("dt")).toHaveText(["Quota window", "Window usage", "Remaining balance", "Quota window", "Quota window", "Last refreshed"]);
        await expect(card.locator("dd").filter({hasNot: page.locator("time")})).toHaveText(["daily", "20%", "80%", "weekly", "monthly"]);
        await expect(card.getByRole("status")).toContainText("0% remaining");
        await expect(card.getByRole("status")).toContainText("Status unavailable");
        await expect(submit).toBeEnabled();
        if (role !== "owner") continue;
        // Leave no healthy sibling window to mask an accidental quota gate.
        degraded = true;
        await card.getByRole("button", {name: "Refresh quota"}).click();
        await expect(card).not.toContainText("80%");
        await expect(card.getByRole("status")).toContainText(index === 0 ? "0% remaining" : "Status unavailable");
        await expect(submit).toBeEnabled();
        const {cli, models: [id]} = entry;
        await page.getByRole("combobox", {name: "CLI", exact: true}).selectOption(cli);
        await expect(model.locator("option")).toHaveText(["Use CLI default model", id]);
        await expect(effort.locator('[value="high"]')).toBeDisabled();
        for (const mode of ["foreign", "explicit", "default"]) {
          if (mode !== "default") {
            await model.selectOption(id);
            await effort.selectOption("high");
            expect(await storage() === before).toBe(true);
          }
          replacement = mode === "foreign" ? catalog[(index + 1) % catalog.length].models[0] : "";
          const previous = invocations.length;
          const pending = page.waitForResponse(r => r.url() === workerOrigin + "/invoke" && r.request().method() === "POST");
          await submit.click();
          const response = await pending;
          const result = await response.json();
          if (replacement) {
            expect(response.status()).toBe(422);
            expect(result).toMatchObject({cli, ok: false, error: {code: "LLM_MODEL_NOT_ALLOWED"}});
            expect(invocations).toHaveLength(previous);
          } else {
            const explicit = mode === "explicit";
            expect(response.status()).toBe(200);
            expect(result).toMatchObject({cli, ok: true, outputSource: "native_structured",
              requestedModel: explicit ? id : null, modelResolution: explicit ? "explicit_static" : "cli_default"});
            expect(invocations.slice(previous)).toEqual([[cli, "invoke", ...(explicit ? ["--model", id, "--effort", "high"] : [])]]);
            await expect(page.getByLabel("Editable preview text")).toHaveValue("Offline " + cli);
            await page.getByRole("button", {name: "Discard preview"}).click();
          }
          await expect(model).toHaveValue("");
          await expect(effort).toHaveValue("");
          expect(await storage() === before).toBe(true);
        }
      }
      expect(invocations).toHaveLength(role === "owner" ? 18 : 0);
      expect(reads.slice(10)).toEqual(role === "owner" ? catalog.map(e => e.cli) : []);
      expect(repo.db.prepare("SELECT COUNT(*) AS n FROM ai_model_preferences").get().n).toBe(0);
    } finally {
      const realCliSpawns = spawnGuard?.mock.callCount();
      spawnGuard?.mock.restore();
      worker.close();
      worker.closeAllConnections();
      await page.close();
      await stack.shutdown();
      console.log("[s11-f4-egress]", role, ...Object.entries(counts).map(([k,v]) => k + "=" + v),
        "realCliSpawns=" + realCliSpawns, "reads=" + reads.length, "invokes=" + invocations.length);
      expect(counts).toEqual({browserExternal: 0, realHostAttempts: 0, nonLoopbackRejected: 0, sends: 0});
      expect(writes).toEqual([]);
      expect(realCliSpawns).toBe(0);
    }
  });
}

test("CLI selections cannot authorize non-CLI generation or change custom pinning", async () => {
  const stack = await startCustomStack(options => vite({...options, optimizeDeps: {noDiscovery: true, include: []}}), true);
  const {repo, counts, calls, local, custom} = stack;
  try {
    const owner = await repo.registerUserWithTenant({email: "owner@fixture.example", password: randomUUID(), displayName: "Owner", tenantName: "Offline"});
    const actor = {tenantId: owner.tenant.id, userId: owner.user.id};
    const token = await repo.createSession(actor.userId, actor.tenantId);
    const api = async (path: string, body: object, status: number) => {
      const res = await fetch(local + "/api/v1/tenants/" + actor.tenantId + path, {
        method: path === "/ai/settings" ? "PATCH" : "POST", redirect: "error", body: JSON.stringify(body),
        headers: {Authorization: "Bearer " + token, "Content-Type": "application/json", "Idempotency-Key": randomUUID()},
      });
      const data = await res.json();
      expect(res.status, path + " " + data.error?.code).toBe(status);
      return data;
    };
    const target = {kind: "product", productId: "p-shirt", field: "description"};
    const path = "/suggestions/generate";
    const model = catalog[0].models[0];
    for (const official of [false, true]) {
      if (official) await api("/ai/settings", {provider: "openai", region: "global", apiKey: randomUUID()}, 200);
      const before = counts.sends;
      for (const provider of ["auto", "mock", "openai", "anthropic", "gemini"]) {
        const single = await api(path, {target, provider, model}, 409);
        expect(single.error.code).toBe("LLM_MODEL_NOT_ALLOWED");
        const batch = await api("/suggestions/batch-generate", {fields: ["description"], maxProducts: 1, provider, model}, 409);
        expect(batch.error.code).toBe("LLM_MODEL_NOT_ALLOWED");
      }
      expect(counts.sends).toBe(before);
      await api(path, {target, provider: "openai", ...(official && {model: stack.modelId})}, 201);
      expect(calls.at(-1).route).toBe(official ? "official" : "legacy");
    }
    await custom(actor, {kind: "policy", enabled: true, ceilingMicros: null, timezone: "UTC"});
    const {configRef} = await custom(actor, {kind: "create", name: "Offline", protocol: "openai-compatible",
      baseUrl: stack.baseUrl, apiKey: randomUUID(), supportsReasoningEffort: true});
    await custom(actor, {kind: "consent", configRef, revision: 1, category: "products"});
    const selection = {target, configRef, revision: 1, model: "outside-list", reasoningEffort: "high"};
    const before = counts.sends;
    await api(path, {...selection, provider: "mock"}, 422);
    expect(counts.sends).toBe(before);
    await api(path, selection, 200);
    expect(calls.at(-1)).toMatchObject({route: "custom", model: selection.model, reasoningEffort: "high"});
  } finally {
    await stack.shutdown();
    console.log("[s11-f4-egress]", ...Object.entries(counts).map(([k,v]) => k + "=" + v));
    expect(counts).toMatchObject({browserExternal: 0, realHostAttempts: 0, nonLoopbackRejected: 0});
    expect(calls).toHaveLength(counts.sends);
  }
});
