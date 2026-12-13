import { test, expect } from "@playwright/test";

test.describe("Stage C: N6 双轨模块化单体与 N3 多模型 AI 文案建议全栈闭环", () => {
  test("冷启动保持纯本地零污染，连接租户后完成建议生成、事实隔离、采纳/撤销与 409 冲突拦截", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));

    await page.goto("/");
    // 纯本地冷启动绝不写 localStorage["businesshub-studio:v1"]
    const initialLocal = await page.evaluate(() =>
      localStorage.getItem("businesshub-studio:v1"),
    );
    expect(initialLocal).toBeNull();
    await expect(page.locator(".demo-banner")).toContainText("演示模式");

    // 切换到「云端与 AI」工作台
    await page
      .getByRole("navigation", { name: "主导航" })
      .getByRole("button", { name: "云端与 AI" })
      .click();

    await expect(page.getByTestId("server-health-badge")).toContainText(
      "服务端已就绪 (SQLITE)",
    );
    await expect(page.getByTestId("provider-card-openai")).toBeVisible();
    await expect(page.getByTestId("provider-card-anthropic")).toBeVisible();
    await expect(page.getByTestId("provider-card-gemini")).toBeVisible();
    await expect(page.getByTestId("provider-card-mock")).toBeVisible();

    // 注册独立测试租户以隔离测试数据
    const uniqueEmail = `e2e-${Date.now()}@atelier.example`;
    await page.getByRole("tab", { name: "注册新商家租户" }).click();
    await page.getByLabel("邮箱账号").fill(uniqueEmail);
    await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
    await page.getByLabel("操作人姓名").fill("E2E Merchant");
    await page.getByLabel("新商家租户名称").fill("Noma Cloud E2E");
    await page.getByRole("button", { name: "创建租户并登录" }).click();

    await expect(page.locator(".demo-banner")).toContainText("双轨云端模式");
    await expect(page.locator(".demo-banner")).toContainText("Noma Cloud E2E");
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");

    // 将当前本地种子数据同步到服务端（r1 -> r2，带 expectedRevision 的乐观并发写入）
    await page.getByRole("button", { name: "同步当前改动到服务端" }).click();
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r2");

    // 选择缺描述商品 Noma Linen Shirt 生成 AI 文案建议（使用内置离线规则引擎确保确定性）
    await page.getByLabel("目标商品").selectOption("p-shirt");
    await page.getByLabel("商品目标字段").selectOption("description");
    await page.getByLabel("选择大模型接口").selectOption("mock");
    await expect(page.locator(".cloud-current-fact")).toContainText(
      "Noma Linen Shirt",
    );
    await expect(page.locator(".cloud-current-fact")).toContainText(
      "（当前为空）",
    );

    await page.getByRole("button", { name: "生成文案建议" }).click();
    const queue = page.getByTestId("suggestion-queue");
    await expect(queue).toContainText("待人工审核");
    await expect(queue).toContainText("mock:editorial-local-v1");

    // AC-N3-1：未采纳前切换到商品页，Noma Linen Shirt 仍缺少描述，事实未被静默覆盖
    await page
      .getByRole("navigation", { name: "主导航" })
      .getByRole("button", { name: /商品/ })
      .click();
    const shirtRow = page.locator(".product-table tbody tr", {
      hasText: "Noma Linen Shirt",
    });
    await expect(shirtRow).toContainText("缺少商品描述或 SEO 标题");

    // 回到「云端与 AI」重新选中 p-shirt 查看其实时事实，执行「采纳写入」-> 事实生效且 revision 推进到 r3
    await page
      .getByRole("navigation", { name: "主导航" })
      .getByRole("button", { name: "云端与 AI" })
      .click();
    await page.getByLabel("目标商品").selectOption("p-shirt");
    await expect(page.locator(".cloud-current-fact")).toContainText(
      "（当前为空）",
    );

    await queue.getByRole("button", { name: "采纳写入" }).first().click();
    await expect(queue).toContainText("已采纳生效");
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r3");
    await expect(page.locator(".cloud-current-fact")).toContainText(
      "Noma Linen Shirt",
    );
    await expect(page.locator(".cloud-current-fact")).not.toContainText(
      "（当前为空）",
    );

    // AC-N3-2：点击「撤销采纳（恢复原文）」-> 精确恢复原空串且 revision 推进到 r4
    await queue
      .getByRole("button", { name: "撤销采纳（恢复原文）" })
      .first()
      .click();
    await expect(queue).toContainText("已撤销恢复");
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r4");
    await expect(page.locator(".cloud-current-fact")).toContainText(
      "（当前为空）",
    );

    // G5：模拟另一终端在后台推进服务端版本至 r5，验证前端同步触发 409 VERSION_CONFLICT 告警
    await page.evaluate(async () => {
      const rawSession = sessionStorage.getItem("businesshub-cloud-session:v1");
      if (!rawSession) throw new Error("missing session");
      const s = JSON.parse(rawSession);
      const ws = await (
        await fetch(`/api/v1/tenants/${s.tenant.id}/workspace`, {
          headers: { Authorization: `Bearer ${s.token}` },
        })
      ).json();
      ws.state.site.brand = "CONCURRENT REMOTE BRAND";
      const putRes = await fetch(`/api/v1/tenants/${s.tenant.id}/workspace`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${s.token}`,
        },
        body: JSON.stringify({ expectedRevision: 4, state: ws.state }),
      });
      if (!putRes.ok) throw new Error("background put failed");
    });

    await page.getByRole("button", { name: "同步当前改动到服务端" }).click();
    const conflictBanner = page.getByTestId("cloud-conflict-banner");
    await expect(conflictBanner).toBeVisible();
    await expect(conflictBanner).toContainText("409 VERSION_CONFLICT");

    // 点击「拉取服务端最新版本 (r5)」解除冲突并同步远端品牌名
    await conflictBanner
      .getByRole("button", { name: /拉取服务端最新版本/ })
      .click();
    await expect(conflictBanner).toBeHidden();
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r5");

    // G4 / G9：审计面板包含不可变记录及 Trace ID
    const auditPanel = page.getByTestId("audit-log-panel");
    await expect(auditPanel).toContainText("ai.suggestion_revoked");
    await expect(auditPanel).toContainText("ai.suggestion_accepted");
    await expect(auditPanel).toContainText("trc_");

    expect(pageErrors).toEqual([]);
  });
});
