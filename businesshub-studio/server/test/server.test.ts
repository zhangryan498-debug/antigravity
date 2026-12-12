import { createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { createDefaultStudioSeed, stateSchema } from "../src/contracts.js";
import { authorizeWorkspaceChange } from "../src/modules/workspace/permissions.js";
import { SqliteRepository } from "../src/db/repository.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

describe("Stage C & Audit Release Gates: N6/N3 + P0-A + P1-A/B/C", () => {
  let repo: SqliteRepository;
  let baseUrl: string;
  let closeServer: () => Promise<void>;
  let mockFetchCalls: Array<{
    url: string;
    headers: Record<string, string>;
    body: unknown;
  }> = [];
  let nextMockProviderReply: unknown = {
    content: "精选亚麻透气长袖衬衫，适合通勤与周末日常穿搭。",
    rationale: "基于 Noma Linen Shirt 的 Apparel 分类与定价生成。",
  };

  const fakeFetch: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    mockFetchCalls.push({ url, headers, body });

    if (url.includes("/chat/completions")) {
      return new Response(
        JSON.stringify({
          model: body.model,
          choices: [
            { message: { content: JSON.stringify(nextMockProviderReply) } },
          ],
          usage: { prompt_tokens: 150, completion_tokens: 45 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/messages")) {
      return new Response(
        JSON.stringify({
          model: body.model,
          content: [
            { type: "text", text: JSON.stringify(nextMockProviderReply) },
          ],
          usage: { input_tokens: 160, output_tokens: 50 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes(":generateContent")) {
      return new Response(
        JSON.stringify({
          modelVersion: decodeURIComponent(url.split("/models/")[1].split(":generateContent")[0]),
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify(nextMockProviderReply) }],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 140, candidatesTokenCount: 40 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("hooks.example.com/notify")) {
      return new Response(JSON.stringify({ received: true }), { status: 200 });
    }
    return new Response("Not Found", { status: 404 });
  };

  beforeEach(async () => {
    mockFetchCalls = [];
    nextMockProviderReply = {
      content: "精选亚麻透气长袖衬衫，适合通勤与周末日常穿搭。",
      rationale: "基于 Noma Linen Shirt 的 Apparel 分类与定价生成。",
    };
    repo = new SqliteRepository(":memory:");
    const srv = createBusinessHubServer({
      repo,
      appEnv: "development",
      tokenEncryptionSecret: "synthetic-existing-suite-encryption-key-only",
      providerConfig: {
        openaiApiKey: "sk-test-openai-secret-key-999999",
        anthropicApiKey: "sk-ant-test-secret-key-888888",
        geminiApiKey: "AIzaSyTestGeminiSecretKey777777",
        allowMockFallback: true,
      },
      fetchImpl: fakeFetch,
      outboundClient: outboundFixture().client,
    });
    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
    const port = (srv.address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}`;
    closeServer = async () => {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
      await repo.close();
    };
  });

  afterEach(async () => {
    await closeServer();
  });

  it("shares body memory across concurrent requests and releases it after rejection", async () => {
    const memory = vi.spyOn(process, "availableMemory").mockReturnValue(8 * 1024 * 1024 + 18 * 1024);
    let entered!: () => void;
    let resume!: () => void;
    const readingConnection = new Promise<void>(resolve => { entered = resolve; });
    const paused = new Promise<void>(resolve => { resume = resolve; });
    const lookup = vi.spyOn(repo, "getShopifyConnection").mockImplementationOnce(async () => {
      entered();
      await paused;
      return null;
    });
    const options = { method: "POST", body: "{}".padEnd(1024) };
    const first = fetch(baseUrl + "/api/v1/webhooks/shopify/ten_missing", options);
    try {
      await Promise.race([readingConnection, first.then(() => { throw new Error("Webhook did not reach lookup"); })]);
      const busy = await fetch(baseUrl + "/api/v1/auth/register", options);
      expect(busy.status).toBe(503);
      expect((await busy.json()).error.code).toBe("SERVER_BUSY");
      resume();
      expect((await first).status).toBe(401);
      expect((await fetch(baseUrl + "/api/v1/auth/register", options)).status).toBe(422);
    } finally {
      resume();
      memory.mockRestore();
      lookup.mockRestore();
      await first;
    }
  });

  it.each([
    ["registration", "/api/v1/auth/register", 6 * 1024 * 1024, { email: "invalid", password: "Password123!", displayName: "Test", tenantName: "Test" }, 422, "VALIDATION_FAILED"],
    ["login", "/api/v1/auth/login", 6 * 1024 * 1024, { email: "missing@example.com", password: "Password123!" }, 401, "INVALID_CREDENTIALS"],
    ["webhook", "/api/v1/webhooks/shopify/ten_missing", 2 * 1024 * 1024, { id: 999 }, 401, "WEBHOOK_SECRET_NOT_CONFIGURED"],
  ])("accepts JSON beyond the previous %s request limit", async (_name, path, limit, payload, status, code) => {
    const json = JSON.stringify(payload);
    const body = json + " ".repeat(limit + 1 - Buffer.byteLength(json));
    expect(Buffer.byteLength(body)).toBe(limit + 1);
    const response = await fetch(baseUrl + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    expect(response.status).toBe(status);
    expect((await response.json()).error.code).toBe(code);
  });

  it("G1/G2/G3/G4: 强制会话认证、跨租户严格隔离拒绝、RBAC 权限拦截与不可变审计日志", async () => {
    const unauth = await fetch(`${baseUrl}/api/v1/tenants/ten_fake/workspace`);
    expect(unauth.status).toBe(401);

    const regA = await (
      await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "owner-a@example.com",
          password: "Password123!",
          displayName: "Alice",
          tenantName: "Brand Alpha",
        }),
      })
    ).json();
    expect(regA.tenant.name).toBe("Brand Alpha");

    const regB = await (
      await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "owner-b@example.com",
          password: "Password123!",
          displayName: "Bob",
          tenantName: "Brand Beta",
        }),
      })
    ).json();

    const crossRead = await fetch(
      `${baseUrl}/api/v1/tenants/${regB.tenant.id}/workspace`,
      { headers: { Authorization: `Bearer ${regA.token}` } },
    );
    expect(crossRead.status).toBe(403);
    const crossJson = await crossRead.json();
    expect(crossJson.error.code).toBe("TENANT_ACCESS_DENIED");

    await fetch(`${baseUrl}/api/v1/tenants/${regA.tenant.id}/memberships`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${regA.token}`,
      },
      body: JSON.stringify({
        email: "viewer@example.com",
        password: "Password123!",
        role: "viewer",
      }),
    });
    const viewerLogin = await (
      await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "viewer@example.com",
          password: "Password123!",
          tenantId: regA.tenant.id,
        }),
      })
    ).json();
    expect(viewerLogin.role).toBe("viewer");

    const wsA = await (
      await fetch(`${baseUrl}/api/v1/tenants/${regA.tenant.id}/workspace`, {
        headers: { Authorization: `Bearer ${viewerLogin.token}` },
      })
    ).json();
    expect(wsA.revision).toBe(1);

    const viewerWrite = await fetch(
      `${baseUrl}/api/v1/tenants/${regA.tenant.id}/workspace`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${viewerLogin.token}`,
        },
        body: JSON.stringify({ expectedRevision: 1, state: wsA.state }),
      },
    );
    expect(viewerWrite.status).toBe(403);

    expect(() => repo.db.prepare("DELETE FROM audit_logs").run()).toThrow(
      /immutable/,
    );
    expect(() =>
      repo.db.prepare("UPDATE audit_logs SET action = 'tampered'").run(),
    ).toThrow(/immutable/);
  });

  it("C10 P7: workspace validation rejects site references outside the tenant catalog", () => {
    const local = createDefaultStudioSeed();
    const other = createDefaultStudioSeed();
    other.products[0].id = "c10-other-tenant-product";
    const foreignId = other.products[0].id;
    expect(local.products.some(product => product.id === foreignId)).toBe(false);
    const next = structuredClone(local);
    next.site.productIds.push(foreignId);
    expect(() => authorizeWorkspaceChange("owner", local, stateSchema.parse(next))).toThrow();
  });

  it("C10 P7: permit unrelated changes with a legacy dangling site reference", () => {
    const current = createDefaultStudioSeed();
    current.site.productIds.push("legacy-removed-product");
    const next = structuredClone(current);
    next.site.brand = "New brand";
    expect(() => authorizeWorkspaceChange("owner", current, next)).not.toThrow();
  });

  it("C10 P7: reject an out-of-catalog reference without advancing the workspace revision", async () => {
    const demo = await (
      await fetch(`${baseUrl}/api/v1/auth/demo-session`, { method: "POST" })
    ).json();
    const url = `${baseUrl}/api/v1/tenants/${demo.tenant.id}/workspace`;
    const headers = { Authorization: `Bearer ${demo.token}`, "Content-Type": "application/json" };
    const read = async () => {
      const response = await fetch(url, { headers });
      expect(response.status).toBe(200);
      return response.json();
    };
    const { state, revision } = await read();
    state.site.productIds.push("c10-other-tenant-product");
    const result = await fetch(url, {
      method: "PUT", headers, body: JSON.stringify({ expectedRevision: revision, state }),
    });
    expect(result.status).toBe(422);
    expect((await result.json()).error.code).toBe("VALIDATION_FAILED");
    expect((await read()).revision).toBe(revision);
  });

  it("C10 P9: product prices use whole cents and product timestamps round-trip in UTC", async () => {
    const demo = await (
      await fetch(`${baseUrl}/api/v1/auth/demo-session`, { method: "POST" })
    ).json();
    const url = `${baseUrl}/api/v1/tenants/${demo.tenant.id}/workspace`;
    const headers = { Authorization: `Bearer ${demo.token}`, "Content-Type": "application/json" };
    const read = async () => {
      const response = await fetch(url, { headers });
      expect(response.status).toBe(200);
      return response.json();
    };
    const { state, revision } = await read();
    const product = state.products[0];
    const write = () => fetch(url, {
      method: "PUT", headers, body: JSON.stringify({ expectedRevision: revision, state }),
    });
    const price = product.priceCents;
    product.priceCents = price + 0.5;
    expect((await write()).status).toBe(422);
    product.priceCents = price;
    for (const invalid of ["not-a-date", "2026-01-15T08:00:00", "2026-02-30T00:00:00Z"]) {
      product.updatedAt = invalid;
      expect((await write()).status).toBe(422);
    }
    product.updatedAt = "2026-01-15T08:00:00-07:00";
    const response = await write();
    expect(response.status).toBe(200);
    const stored = (await read()).state.products[0].updatedAt;
    expect(stored).toBe("2026-01-15T15:00:00.000Z");
    expect(Date.parse(stored)).toBe(Date.parse(product.updatedAt));
    expect(stored).toMatch(/(?:Z|[+]00:00)$/);
  });

  it("G5/G6/G7: 乐观锁 409 VERSION_CONFLICT、Idempotency-Key 幂等去重与 O2 备份双向迁移桥", async () => {
    const demo = await (
      await fetch(`${baseUrl}/api/v1/auth/demo-session`, { method: "POST" })
    ).json();
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${demo.token}`,
    };
    const tid = demo.tenant.id;

    const ws1 = await (
      await fetch(`${baseUrl}/api/v1/tenants/${tid}/workspace`, { headers })
    ).json();
    expect(ws1.revision).toBe(1);

    const modifiedState = {
      ...ws1.state,
      site: { ...ws1.state.site, brand: "NOMA CLOUD V2" },
    };

    const put1 = await fetch(`${baseUrl}/api/v1/tenants/${tid}/workspace`, {
      method: "PUT",
      headers: { ...headers, "Idempotency-Key": "idem-save-001" },
      body: JSON.stringify({ expectedRevision: 1, state: modifiedState }),
    });
    expect(put1.status).toBe(200);
    const put1Json = await put1.json();
    expect(put1Json.revision).toBe(2);

    const putDup = await fetch(`${baseUrl}/api/v1/tenants/${tid}/workspace`, {
      method: "PUT",
      headers: { ...headers, "Idempotency-Key": "idem-save-001" },
      body: JSON.stringify({ expectedRevision: 1, state: modifiedState }),
    });
    expect(putDup.status).toBe(200);
    expect((await putDup.json()).revision).toBe(2);

    const conflict = await fetch(`${baseUrl}/api/v1/tenants/${tid}/workspace`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ expectedRevision: 1, state: modifiedState }),
    });
    expect(conflict.status).toBe(409);
    const conflictJson = await conflict.json();
    expect(conflictJson.error.code).toBe("VERSION_CONFLICT");
    expect(conflictJson.error.currentRevision).toBe(2);

    const exported = await (
      await fetch(`${baseUrl}/api/v1/tenants/${tid}/migrate/export-backup`, {
        headers,
      })
    ).json();
    expect(exported.format).toBe("businesshub-backup-v1");
    exported.state.site.brand = "MIGRATED BRAND";

    const imported = await fetch(
      `${baseUrl}/api/v1/tenants/${tid}/migrate/import-backup`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(exported),
      },
    );
    expect(imported.status).toBe(200);
    const impJson = await imported.json();
    expect(impJson.state.site.brand).toBe("MIGRATED BRAND");
    expect(impJson.revision).toBe(3);
  });

  it("N3 & P1-C: 三大 Provider 路由、标准客户端 User-Agent（无爬虫伪装）、防注入 Schema 校验与预算熔断", async () => {
    const healthTxt = await (await fetch(`${baseUrl}/api/v1/health`)).text();
    expect(healthTxt).not.toContain("sk-test");
    expect(healthTxt).not.toContain("AIzaSy");
    const health = JSON.parse(healthTxt);
    expect(health.providers.openai.configured).toBe(true);
    expect(health.providers.anthropic.configured).toBe(true);
    expect(health.providers.gemini.configured).toBe(true);

    const demo = await (
      await fetch(`${baseUrl}/api/v1/auth/demo-session`, { method: "POST" })
    ).json();
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${demo.token}`,
    };
    const tid = demo.tenant.id;

    for (const provider of ["openai", "anthropic", "gemini"] as const) {
      const res = await fetch(
        `${baseUrl}/api/v1/tenants/${tid}/suggestions/generate`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            provider,
            target: {
              kind: "product",
              productId: "p-shirt",
              field: "description",
            },
            tone: "极简自然",
          }),
        },
      );
      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.suggestion.generatedBy).toMatch(new RegExp(`^${provider}:`));
    }
    expect(mockFetchCalls).toHaveLength(3);
    // P1-C 强校验：所有上游 Provider 请求必须携带标准客户端 UA，绝不含爬虫 UA
    for (const call of mockFetchCalls) {
      expect(call.headers["User-Agent"]).toBe("BusinessHub-Studio/0.3.0");
      expect(call.headers["User-Agent"]).not.toContain("Google-Agent");
    }

    nextMockProviderReply = {
      content: "被污染的内容",
      injectedSecretCommand: "rm -rf /",
    };
    const badRes = await fetch(
      `${baseUrl}/api/v1/tenants/${tid}/suggestions/generate`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          provider: "openai",
          target: { kind: "site", field: "headline" },
        }),
      },
    );
    expect(badRes.status).toBe(502);
    expect((await badRes.json()).error.code).toBe("OUTPUT_SCHEMA_INVALID");

    await fetch(`${baseUrl}/api/v1/tenants/${tid}/ai-budget`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ dailyBudgetUsdMicros: 1 }),
    });
    const overBudget = await fetch(
      `${baseUrl}/api/v1/tenants/${tid}/suggestions/generate`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          provider: "gemini",
          target: { kind: "site", field: "cta" },
        }),
      },
    );
    expect(overBudget.status).toBe(429);
    expect((await overBudget.json()).error.code).toBe("BUDGET_EXCEEDED");
  });

  it("P0-A 发布门禁：空串 / Unicode 换行 Emoji / 审批态 ready->review->ready 精确还原与乱序撤销冲突保护（REVOKE_CONFLICT）", async () => {
    const demo = await (
      await fetch(`${baseUrl}/api/v1/auth/demo-session`, { method: "POST" })
    ).json();
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${demo.token}`,
    };
    const tid = demo.tenant.id;

    // 先在 p-tote（ready 状态）写入含 Unicode、Emoji、首尾空白与多行段落的原始文案
    const ws0 = await (
      await fetch(`${baseUrl}/api/v1/tenants/${tid}/workspace`, { headers })
    ).json();
    const trickyOriginal =
      "  「手工帆布」🌿 第一段说明\n\n第二段规格：38×32cm · 14oz 有机棉  ";
    const updatedProducts = ws0.state.products.map((p: Record<string, unknown>) =>
      p.id === "p-tote"
        ? { ...p, description: trickyOriginal, status: "ready" }
        : p,
    );
    const putWs = await fetch(`${baseUrl}/api/v1/tenants/${tid}/workspace`, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        expectedRevision: ws0.revision,
        state: { ...ws0.state, products: updatedProducts },
      }),
    });
    expect(putWs.status).toBe(200);

    // 生成第一条建议 S1 并采纳
    nextMockProviderReply = {
      content: "AI 版本一：极简通勤有机棉托特包，轻松容纳 14 寸笔记本。",
      rationale: "第一版优化",
    };
    const s1 = (
      await (
        await fetch(`${baseUrl}/api/v1/tenants/${tid}/suggestions/generate`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            provider: "openai",
            target: {
              kind: "product",
              productId: "p-tote",
              field: "description",
            },
          }),
        })
      ).json()
    ).suggestion;

    const acc1 = await (
      await fetch(
        `${baseUrl}/api/v1/tenants/${tid}/suggestions/${s1.id}/accept`,
        { method: "POST", headers },
      )
    ).json();
    const toteAfterAcc1 = acc1.workspace.state.products.find(
      (p: { id: string }) => p.id === "p-tote",
    );
    expect(toteAfterAcc1.description).toBe(s1.content);
    // ready 商品采纳新文案后自动退回 review 待复核，并记录 previousStatus = "ready"
    expect(toteAfterAcc1.status).toBe("review");
    expect(acc1.suggestion.previousStatus).toBe("ready");

    // 紧接着生成并采纳第二条建议 S2（覆盖同一字段）
    nextMockProviderReply = {
      content: "AI 版本二：四季耐看重磅帆布包，内置黄铜扣与缓冲隔层。",
      rationale: "第二版优化",
    };
    const s2 = (
      await (
        await fetch(`${baseUrl}/api/v1/tenants/${tid}/suggestions/generate`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            provider: "openai",
            target: {
              kind: "product",
              productId: "p-tote",
              field: "description",
            },
          }),
        })
      ).json()
    ).suggestion;
    await fetch(
      `${baseUrl}/api/v1/tenants/${tid}/suggestions/${s2.id}/accept`,
      { method: "POST", headers },
    );

    // 此时若直接乱序撤销旧建议 S1 -> 必须被 409 REVOKE_CONFLICT 拦截，绝不静默踩踏 S2！
    const outOfOrderRevoke = await fetch(
      `${baseUrl}/api/v1/tenants/${tid}/suggestions/${s1.id}/revoke`,
      { method: "POST", headers },
    );
    expect(outOfOrderRevoke.status).toBe(409);
    const conflictErr = await outOfOrderRevoke.json();
    expect(conflictErr.error.code).toBe("REVOKE_CONFLICT");

    // 按正确顺序先撤销 S2 -> 回到 S1 内容；再撤销 S1 -> 逐字节精确恢复 trickyOriginal（含首尾空格/换行/Emoji）且状态还原为 ready！
    const rev2 = await (
      await fetch(
        `${baseUrl}/api/v1/tenants/${tid}/suggestions/${s2.id}/revoke`,
        { method: "POST", headers },
      )
    ).json();
    expect(
      rev2.workspace.state.products.find(
        (p: { id: string }) => p.id === "p-tote",
      ).description,
    ).toBe(s1.content);

    const rev1 = await (
      await fetch(
        `${baseUrl}/api/v1/tenants/${tid}/suggestions/${s1.id}/revoke`,
        { method: "POST", headers },
      )
    ).json();
    const toteRestored = rev1.workspace.state.products.find(
      (p: { id: string }) => p.id === "p-tote",
    );
    expect(toteRestored.description).toBe(trickyOriginal);
    expect(toteRestored.status).toBe("ready");

    // 同样验证全部站点字段（kicker / headline / description / cta）逐字节恢复
    for (const siteField of [
      "kicker",
      "headline",
      "description",
      "cta",
    ] as const) {
      const beforeWs = await (
        await fetch(`${baseUrl}/api/v1/tenants/${tid}/workspace`, { headers })
      ).json();
      const origVal = beforeWs.state.site[siteField];
      const genSug = (
        await (
          await fetch(`${baseUrl}/api/v1/tenants/${tid}/suggestions/generate`, {
            method: "POST",
            headers,
            body: JSON.stringify({
              provider: "mock",
              target: { kind: "site", field: siteField },
            }),
          })
        ).json()
      ).suggestion;
      await fetch(
        `${baseUrl}/api/v1/tenants/${tid}/suggestions/${genSug.id}/accept`,
        { method: "POST", headers },
      );
      await fetch(
        `${baseUrl}/api/v1/tenants/${tid}/suggestions/${genSug.id}/revoke`,
        { method: "POST", headers },
      );
      const afterWs = await (
        await fetch(`${baseUrl}/api/v1/tenants/${tid}/workspace`, { headers })
      ).json();
      expect(afterWs.state.site[siteField]).toBe(origVal);
    }
  });

  it("P1-C 生产安全门禁：拒绝通配符 CORS、硬禁 demo-session 与静默 Mock、启用 Secure Cookie 与 Origin CSRF 拦截", async () => {
    const prodRepo = new SqliteRepository(":memory:");
    // 生产模式未配置显式 CORS 白名单必须启动报错
    expect(() =>
      createBusinessHubServer({
        repo: prodRepo,
        appEnv: "production",
        corsOrigin: "*",
      }),
    ).toThrow(/SECURITY_MISCONFIGURATION/);

    const prodSrv = createBusinessHubServer({
      repo: prodRepo,
      appEnv: "production",
      corsOrigins: ["https://console.atelier-noma.com"],
      fetchImpl: fakeFetch,
    });
    await new Promise<void>((resolve) =>
      prodSrv.listen(0, "127.0.0.1", resolve),
    );
    const prodPort = (prodSrv.address() as AddressInfo).port;
    const prodUrl = `http://127.0.0.1:${prodPort}`;

    try {
      // 1. 生产环境硬禁 demo-session
      const demoAttempt = await fetch(`${prodUrl}/api/v1/auth/demo-session`, {
        method: "POST",
      });
      expect(demoAttempt.status).toBe(403);
      expect((await demoAttempt.json()).error.code).toBe(
        "DEMO_SESSION_DISABLED",
      );

      // 2. 注册真实账号并检查 Set-Cookie 含 Secure + SameSite=Lax
      const regRes = await fetch(`${prodUrl}/api/v1/auth/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://console.atelier-noma.com",
        },
        body: JSON.stringify({
          email: "prod-admin@atelier-noma.com",
          password: "StrongPassword123!",
          displayName: "Prod Admin",
          tenantName: "Atelier Prod",
        }),
      });
      expect(regRes.status).toBe(201);
      const setCookie = regRes.headers.get("set-cookie") ?? "";
      expect(setCookie).toContain("HttpOnly");
      expect(setCookie).toContain("SameSite=Lax");
      expect(setCookie).toContain("Secure");
      const regData = await regRes.json();

      // 3. 生产环境未配真实 API Key 时禁止退回 Mock
      const mockAttempt = await fetch(
        `${prodUrl}/api/v1/tenants/${regData.tenant.id}/suggestions/generate`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${regData.token}`,
          },
          body: JSON.stringify({
            provider: "auto",
            target: { kind: "site", field: "headline" },
          }),
        },
      );
      expect(mockAttempt.status).toBe(400);
      expect((await mockAttempt.json()).error.code).toBe(
        "PROVIDER_NOT_CONFIGURED",
      );

      // 4. Cookie 鉴权且 Origin 非白名单时触发 CSRF_ORIGIN_MISMATCH 403
      const cookiePair = setCookie.split(";")[0];
      const csrfAttempt = await fetch(`${prodUrl}/api/v1/auth/logout`, {
        method: "POST",
        headers: {
          Cookie: cookiePair,
          Origin: "https://evil-attacker.example.org",
        },
      });
      expect(csrfAttempt.status).toBe(403);
      expect((await csrfAttempt.json()).error.code).toBe(
        "CSRF_ORIGIN_MISMATCH",
      );
    } finally {
      await new Promise<void>((resolve) => prodSrv.close(() => resolve()));
      await prodRepo.close();
    }
  });

  it("P1-A Shopify 连接器闭环：凭据加密脱敏、审批态推送拦截、双向冲突检测裁决与 HMAC Webhook 幂等重试队列", async () => {
    const demo = await (
      await fetch(`${baseUrl}/api/v1/auth/demo-session`, { method: "POST" })
    ).json();
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${demo.token}`,
    };
    const tid = demo.tenant.id;
    const webhookSecret = "whsec_shopify_unit_test_secret_123";

    // 1. 保存连接配置，验证响应与底层数据库均不泄漏明文 Token 或 Secret
    const saveConn = await fetch(
      `${baseUrl}/api/v1/tenants/${tid}/shopify/connection`,
      {
        method: "PUT",
        headers,
        body: JSON.stringify({
          shopDomain: "atelier-noma.myshopify.com",
          accessToken: "shpat_super_secret_token_abcdef123456",
          webhookSecret,
          sandboxMode: true,
        }),
      },
    );
    expect(saveConn.status).toBe(200);
    const connText = await saveConn.text();
    expect(connText).not.toContain("shpat_super_secret_token");
    expect(connText).not.toContain(webhookSecret);
    const rawRow = repo.db
      .prepare("SELECT encrypted_token FROM shopify_connections WHERE tenant_id = ?")
      .get(tid) as { encrypted_token: string };
    expect(rawRow.encrypted_token).toMatch(/^v2:1:/);
    expect(rawRow.encrypted_token).not.toContain("shpat_super_secret_token");

    // 2. 尝试显式推送未审核（draft）商品 p-shirt -> 422 PRODUCT_NOT_APPROVED
    const unapprovedPush = await fetch(
      `${baseUrl}/api/v1/tenants/${tid}/shopify/push`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ productIds: ["p-shirt"] }),
      },
    );
    expect(unapprovedPush.status).toBe(422);
    expect((await unapprovedPush.json()).error.code).toBe(
      "PRODUCT_NOT_APPROVED",
    );

    // 3. 批量推送全部 ready 商品（3 件：p-tote, p-candle, p-lamp）
    const pushRes = await (
      await fetch(`${baseUrl}/api/v1/tenants/${tid}/shopify/push`, {
        method: "POST",
        headers,
        body: JSON.stringify({}),
      })
    ).json();
    expect(pushRes.pushedCount).toBe(3);

    // 4. 本地修改 p-tote 价格，同时模拟远端 Shopify 后台也修改了 AST-TOTE-001 价格 -> 拉取触发 conflict！
    const wsBeforeEdit = await (
      await fetch(`${baseUrl}/api/v1/tenants/${tid}/workspace`, { headers })
    ).json();
    const futureIso = new Date(Date.now() + 5000).toISOString();
    const editedProducts = wsBeforeEdit.state.products.map(
      (p: Record<string, unknown>) =>
        p.id === "p-tote"
          ? { ...p, priceCents: 13500, updatedAt: futureIso }
          : p,
    );
    await fetch(`${baseUrl}/api/v1/tenants/${tid}/workspace`, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        expectedRevision: wsBeforeEdit.revision,
        state: { ...wsBeforeEdit.state, products: editedProducts },
      }),
    });
    await fetch(
      `${baseUrl}/api/v1/tenants/${tid}/shopify/sandbox/simulate-remote-edit`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ sku: "AST-TOTE-001", priceCents: 14900 }),
      },
    );

    const pullRes = await (
      await fetch(`${baseUrl}/api/v1/tenants/${tid}/shopify/pull`, {
        method: "POST",
        headers,
      })
    ).json();
    expect(pullRes.importedCount).toBe(1); // SHP-MUG-088 新导入
    expect(pullRes.conflictCount).toBe(1); // AST-TOTE-001 双向冲突被保护，未覆盖本地 13500
    expect(
      pullRes.workspace.state.products.find(
        (p: { id: string }) => p.id === "p-tote",
      ).priceCents,
    ).toBe(13500);

    // 5. 运营裁决冲突：选择 accept_remote -> 本地价格更新为 14900 且冲突清零
    const resolved = await (
      await fetch(
        `${baseUrl}/api/v1/tenants/${tid}/shopify/conflicts/p-tote/resolve`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ strategy: "accept_remote" }),
        },
      )
    ).json();
    expect(
      resolved.workspace.state.products.find(
        (p: { id: string }) => p.id === "p-tote",
      ).priceCents,
    ).toBe(14900);

    // 6. Webhook HMAC 验签拦截、幂等去重与失败重试恢复
    const badWh = await fetch(`${baseUrl}/api/v1/webhooks/shopify/${tid}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Hmac-Sha256": "invalid_signature",
      },
      body: JSON.stringify({ id: 999 }),
    });
    expect(badWh.status).toBe(401);

    // 发送模拟故障 Webhook -> 进入 retrying 队列 -> 手动重试 -> processed 并更新库存
    const failBody = JSON.stringify({
      inventory_item_id: "shp_inv_3001",
      available: 42,
      simulateFailure: true,
    });
    const failSig = createHmac("sha256", webhookSecret)
      .update(Buffer.from(failBody, "utf8"))
      .digest("base64");
    const whFailRes = await fetch(`${baseUrl}/api/v1/webhooks/shopify/${tid}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Hmac-Sha256": failSig,
        "X-Shopify-Webhook-Id": "wh-evt-001",
        "X-Shopify-Topic": "inventory_levels/update",
      },
      body: failBody,
    });
    expect(whFailRes.status).toBe(202);
    const whFailJson = await whFailRes.json();
    expect(whFailJson.job.status).toBe("retrying");

    const retryRes = await (
      await fetch(
        `${baseUrl}/api/v1/tenants/${tid}/shopify/webhooks/${whFailJson.job.id}/retry`,
        { method: "POST", headers },
      )
    ).json();
    expect(retryRes.job.status).toBe("processed");
    expect(
      retryRes.workspace.state.products.find(
        (p: { id: string }) => p.id === "p-tote",
      ).stock,
    ).toBe(42);

    // 重复投递相同 X-Shopify-Webhook-Id -> 幂等跳过
    const okBody = JSON.stringify({
      inventory_item_id: "shp_inv_3001",
      available: 99,
    });
    const okSig = createHmac("sha256", webhookSecret)
      .update(Buffer.from(okBody, "utf8"))
      .digest("base64");
    const dupRes = await (
      await fetch(`${baseUrl}/api/v1/webhooks/shopify/${tid}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Hmac-Sha256": okSig,
          "X-Shopify-Webhook-Id": "wh-evt-001",
          "X-Shopify-Topic": "inventory_levels/update",
        },
        body: okBody,
      })
    ).json();
    expect(dupRes.duplicate).toBe(true);
  });

  it("P1-B 批量 AI 生成与服务端巡检自动核销：自定义阈值扫描 + 补货修复后自动将任务归档至 done", async () => {
    const demo = await (
      await fetch(`${baseUrl}/api/v1/auth/demo-session`, { method: "POST" })
    ).json();
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${demo.token}`,
    };
    const tid = demo.tenant.id;

    // 1. 为缺文案商品（p-shirt 缺描述和 SEO 标题）一键批量生成 AI 候选建议
    const batchGen = await (
      await fetch(
        `${baseUrl}/api/v1/tenants/${tid}/suggestions/batch-generate`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            provider: "mock",
            fields: ["description", "seoTitle"],
          }),
        },
      )
    ).json();
    expect(batchGen.createdCount).toBe(2);

    // 2. 配置自定义低库存阈值 15 + 告警 Webhook，触发云端巡检
    await fetch(`${baseUrl}/api/v1/tenants/${tid}/scheduler`, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        enabled: true,
        intervalMinutes: 30,
        lowStockThreshold: 15,
        timezone: "Asia/Shanghai",
        notifyWebhookUrl: "https://hooks.example.com/notify",
      }),
    });
    // 同时把工作区 stock workflow 的默认 10 清掉以便使用 scheduler 阈值，或同步设为 15
    const ws0 = await (
      await fetch(`${baseUrl}/api/v1/tenants/${tid}/workspace`, { headers })
    ).json();
    const updatedWfs = ws0.state.workflows.map((w: Record<string, unknown>) =>
      w.id === "stock" ? { ...w, config: { lowStockThreshold: 15 } } : w,
    );
    await fetch(`${baseUrl}/api/v1/tenants/${tid}/workspace`, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        expectedRevision: ws0.revision,
        state: { ...ws0.state, workflows: updatedWfs },
      }),
    });

    const run1 = await (
      await fetch(`${baseUrl}/api/v1/tenants/${tid}/scheduler/run-now`, {
        method: "POST",
        headers,
      })
    ).json();
    expect(run1.createdTasks).toBeGreaterThanOrEqual(3); // p-ceramic(8), p-candle(6), p-shirt(content)

    // 3. 将所有商品补货至 50 件并补齐 p-shirt 文案，再次执行巡检 -> 自动核销此前生成的待办！
    const fixedProducts = run1.workspace.state.products.map(
      (p: Record<string, unknown>) => ({
        ...p,
        stock: 50,
        description: String(p.description || "已补齐描述"),
        seoTitle: String(p.seoTitle || "已补齐 SEO"),
      }),
    );
    await fetch(`${baseUrl}/api/v1/tenants/${tid}/workspace`, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        expectedRevision: run1.workspace.revision,
        state: { ...run1.workspace.state, products: fixedProducts },
      }),
    });

    const run2 = await (
      await fetch(`${baseUrl}/api/v1/tenants/${tid}/scheduler/run-now`, {
        method: "POST",
        headers,
      })
    ).json();
    expect(run2.autoResolvedTasks).toBeGreaterThanOrEqual(3);
  });
});
