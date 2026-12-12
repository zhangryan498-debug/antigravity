import { expect, test } from "@playwright/test";

test.describe("P0-A 发布门禁：AI 建议采纳与撤销逐字节可逆及 reload/pull 往返一致性", () => {
  test("商品字段（空串 + Unicode 段落 + ready->review->ready）与站点字段全链路采纳/撤销/刷新/重拉逐字节无损还原", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));

    await page.goto("/");
    await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "云端与 AI" }).click();

    // 连接独立新注册商家租户，避免共享状态干扰
    await page.getByRole("tab", { name: "注册新商家租户" }).click();
    const uniqueEmail = `p0a-${Date.now()}@atelier-noma.local`;
    await page.getByLabel("邮箱账号").fill(uniqueEmail);
    await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
    await page.getByLabel("操作人姓名").fill("P0A Tester");
    await page.getByLabel("新商家租户名称").fill("P0A Studio");
    await page.getByRole("button", { name: "创建租户并登录" }).click();
    await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();

    // 将当前本地种子同步到云端（r1 -> r2，含 p-tote: ready，p-shirt: 空描述草稿）
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
    await page.getByRole("button", { name: "同步当前改动到服务端" }).click();
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r2");
    await expect(page.getByText(/已同步到服务端版本 r2/)).toBeVisible();

    // 冷启动不写入本地存储，且同步不回写本地；拉取服务端 r2 以落盘本地快照
    await page.getByRole("button", { name: "从服务端拉取最新工作区" }).click();
    await expect(page.getByText(/已拉取服务端工作区版本 r2/)).toBeVisible();

    // 记录采纳前本地快照字节
    const snapshotBefore = await page.evaluate(() => {
      const raw = localStorage.getItem("businesshub-studio:v1");
      return raw ? JSON.parse(raw) : null;
    });
    expect(snapshotBefore).not.toBeNull();
    const origToteDesc = snapshotBefore.products.find(
      (p: { id: string }) => p.id === "p-tote",
    ).description;
    const origShirtDesc = snapshotBefore.products.find(
      (p: { id: string }) => p.id === "p-shirt",
    ).description;
    expect(origShirtDesc).toBe("");
    const origSiteHeadline = snapshotBefore.site.headline;

    // 1. 针对 ready 商品 p-tote 生成并采纳 -> 状态应变为 review；随后撤销 -> 文本与 ready 状态均逐字节还原
    await page.getByLabel("建议目标类型").selectOption("product");
    await page.getByLabel("目标商品").selectOption("p-tote");
    await page.getByLabel("商品目标字段").selectOption("description");
    await page.getByLabel("选择大模型接口").selectOption("mock");
    await page.getByRole("button", { name: "生成文案建议" }).click();

    const queue = page.getByTestId("suggestion-queue");
    await expect(queue.getByRole("button", { name: "采纳写入" }).first()).toBeVisible();
    await queue.getByRole("button", { name: "采纳写入" }).first().click();
    await expect(page.getByText(/已采纳文案建议并通过读回校验/)).toBeVisible();

    const afterAcceptTote = await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem("businesshub-studio:v1")!);
      return s.products.find((p: { id: string }) => p.id === "p-tote");
    });
    expect(afterAcceptTote.status).toBe("review");
    expect(afterAcceptTote.description).not.toBe(origToteDesc);

    await queue.getByRole("button", { name: "撤销采纳（恢复原文）" }).first().click();
    await expect(page.getByText(/已撤销采纳并逐字节恢复原文本/)).toBeVisible();

    // 2. 针对空串商品 p-shirt 生成并采纳 -> 撤销 -> 空串精确还原
    await page.getByLabel("目标商品").selectOption("p-shirt");
    await page.getByRole("button", { name: "生成文案建议" }).click();
    await expect(queue.getByRole("button", { name: "采纳写入" }).first()).toBeVisible();
    await queue.getByRole("button", { name: "采纳写入" }).first().click();
    await expect(page.getByText(/已采纳文案建议并通过读回校验/)).toBeVisible();
    await queue.getByRole("button", { name: "撤销采纳（恢复原文）" }).first().click();
    await expect(page.getByText(/已撤销采纳并逐字节恢复原文本/)).toBeVisible();

    // 3. 针对站点 headline（含换行符）生成并采纳 -> 撤销 -> 换行符逐字节还原
    await page.getByLabel("建议目标类型").selectOption("site");
    await page.getByLabel("站点首屏字段").selectOption("headline");
    await page.getByRole("button", { name: "生成文案建议" }).click();
    await expect(queue.getByRole("button", { name: "采纳写入" }).first()).toBeVisible();
    await queue.getByRole("button", { name: "采纳写入" }).first().click();
    await expect(page.getByText(/已采纳文案建议并通过读回校验/)).toBeVisible();
    await queue.getByRole("button", { name: "撤销采纳（恢复原文）" }).first().click();
    await expect(page.getByText(/已撤销采纳并逐字节恢复原文本/)).toBeVisible();

    // 4. 整页 reload 并从服务端重新拉取最新工作区，验证持久化完全一致
    await page.reload();
    await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "云端与 AI" }).click();
    await page.getByRole("button", { name: "从服务端拉取最新工作区" }).click();
    await expect(page.getByText(/已拉取服务端工作区版本/)).toBeVisible();

    const snapshotAfterReloadPull = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("businesshub-studio:v1")!),
    );
    const finalTote = snapshotAfterReloadPull.products.find(
      (p: { id: string }) => p.id === "p-tote",
    );
    const finalShirt = snapshotAfterReloadPull.products.find(
      (p: { id: string }) => p.id === "p-shirt",
    );
    expect(finalTote.description).toBe(origToteDesc);
    expect(finalTote.status).toBe("ready");
    expect(finalShirt.description).toBe("");
    expect(snapshotAfterReloadPull.site.headline).toBe(origSiteHeadline);
    expect(pageErrors).toEqual([]);
  });
});
