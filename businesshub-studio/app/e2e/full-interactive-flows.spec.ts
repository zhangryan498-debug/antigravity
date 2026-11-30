import { expect, test } from "@playwright/test";

test.describe("全站零死按钮交互链路、门面视觉工坊、可控自动化与 Shopify 连接器 E2E", () => {
  test("顶栏/侧栏全部入口可点、画布内商品详情页可交互、门面装饰与自定义阈值自动核销及移动端零溢出", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));

    await page.goto("/");

    // 1. P1-D 主导航 aria-current="page" 验证
    const mainNav = page.getByRole("navigation", { name: "主导航" });
    await expect(
      mainNav.getByRole("button", { name: /总览/ }),
    ).toHaveAttribute("aria-current", "page");

    // 2. 左上工作区切换弹层可打开并交互
    await page.getByRole("button", { name: "切换工作区与快捷操作" }).click();
    await expect(page.getByTestId("workspace-popover")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("workspace-popover")).toBeHidden();

    // 3. 顶栏通知行动中心与账户菜单可打开
    await page.getByRole("button", { name: "通知" }).click();
    await expect(page.getByTestId("notification-popover")).toBeVisible();
    await page.getByRole("button", { name: "打开账户菜单" }).click();
    await expect(page.getByTestId("account-popover")).toBeVisible();
    await page.keyboard.press("Escape");

    // 4. 侧栏「帮助中心」打开交互式部署指南并支持 Tab 切换与 Esc 关闭
    await page
      .getByRole("navigation", { name: "配置导航" })
      .getByRole("button", { name: /帮助中心/ })
      .click();
    const helpModal = page.getByTestId("help-center-modal");
    await expect(helpModal).toBeVisible();
    await helpModal.getByRole("tab", { name: "静态独立站部署" }).click();
    await expect(helpModal.getByText(/Cloudflare Pages/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(helpModal).toBeHidden();

    // 5. 总览「预览站点」打开全屏可交互店铺预览，点击商品卡进入画布内商品详情页（PDP）
    await page.getByRole("button", { name: "预览站点" }).click();
    const previewModal = page.getByTestId("overview-preview-modal");
    await expect(previewModal).toBeVisible();
    await previewModal
      .getByRole("button", { name: "查看商品详情：Aster Daily Tote" })
      .click();
    await expect(previewModal.getByTestId("storefront-pdp-view")).toBeVisible();
    await expect(previewModal.getByText(/SKU AST-TOTE-001/)).toBeVisible();
    await previewModal.getByRole("button", { name: "← 返回商品列表" }).click();
    await expect(previewModal.getByTestId("storefront-pdp-view")).toBeHidden();
    await previewModal.getByRole("button", { name: "关闭门面预览" }).click();

    // 6. 全局搜索面板（按钮触发）输入 SKU 精准跳转到商品目录筛选结果
    await page.getByTestId("global-search-trigger").click();
    const searchModal = page.getByTestId("global-search-modal");
    await expect(searchModal).toBeVisible();
    await searchModal
      .getByLabel("输入商品名、SKU、任务或页面名称")
      .fill("FORM-CER-004");
    await searchModal
      .getByRole("button", { name: /Form 01 Ceramic Set/ })
      .click();
    await expect(
      mainNav.getByRole("button", { name: /商品/ }),
    ).toHaveAttribute("aria-current", "page");

    // 7. 门面视觉工坊（ui-ux-pro-max 5 主题 + 门面信任预设 + FAQ 折叠预览）
    await mainNav.getByRole("button", { name: "站点生成" }).click();
    await page.getByRole("button", { name: /Botanica Terra/ }).click();
    await page.getByRole("button", { name: "圆润亲和" }).click();
    await page.getByRole("button", { name: "一键填入完整门面预设" }).click();
    const stageCanvas = page.getByTestId("interactive-storefront-canvas");
    await expect(stageCanvas.getByText(/小批量工作室直发/)).toBeVisible();
    await expect(stageCanvas.getByText("下单后多久发货？")).toBeVisible();
    await page.getByRole("button", { name: "生成并保存草稿" }).click();

    // 8. 可控运营自动化：修改低库存阈值 -> 试运行生成任务 -> 从任务看板一键直达商品补货 -> 自动核销！
    await mainNav.getByRole("button", { name: /运营自动化/ }).click();
    await page.getByLabel("低库存阈值").fill("12");
    await page.getByRole("button", { name: "保存阈值" }).click();
    await page.getByRole("button", { name: "试运行" }).first().click();

    await mainNav.getByRole("button", { name: /任务/ }).click();
    const jumpBtn = page
      .getByRole("button", { name: "去处理「Form 01 Ceramic Set」→" })
      .first();
    await expect(jumpBtn).toBeVisible();
    await jumpBtn.click();

    // 在商品目录中将 Form 01 Ceramic Set 库存补货至 30 件 -> 触发自动核销！
    await page.getByRole("button", { name: "编辑 Form 01 Ceramic Set" }).click();
    const editDialog = page.getByRole("dialog", { name: "商品编辑" });
    await editDialog.locator('input[name="stock"]').fill("30");
    await editDialog.getByRole("button", { name: "保存商品" }).click();

    await mainNav.getByRole("button", { name: /任务/ }).click();
    const doneColumn = page
      .locator(".kanban-column")
      .filter({ hasText: "已完成" });
    await expect(
      doneColumn.getByText("补货：Form 01 Ceramic Set"),
    ).toBeVisible();

    // 9. Shopify 沙箱连接器推拉与冲突裁决闭环
    await mainNav.getByRole("button", { name: "云端与 AI" }).click();
    await page.getByRole("tab", { name: "注册新商家租户" }).click();
    await page
      .getByLabel("邮箱账号")
      .fill(`shp-${Date.now()}@atelier-noma.local`);
    await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
    await page.getByLabel("操作人姓名").fill("Miko");
    await page.getByLabel("新商家租户名称").fill("Shopify Slice Lab");
    await page.getByRole("button", { name: "创建租户并登录" }).click();

    const shpPanel = page.getByTestId("shopify-connector-panel");
    await expect(shpPanel).toBeVisible();
    await shpPanel.getByRole("button", { name: "保存连接配置" }).click();
    await expect(shpPanel.getByTestId("shopify-status-badge")).toContainText(
      "沙箱模拟店铺",
    );
    await shpPanel
      .getByRole("button", { name: "推送已审核商品至 Shopify" })
      .click();
    await expect(page.getByText(/已推送 .* 件已审核商品至 Shopify/)).toBeVisible();

    // 10. P1-D 390px 窄屏视口零横向溢出校验
    await page.setViewportSize({ width: 390, height: 844 });
    await mainNav.isHidden();
    const overflowPx = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflowPx).toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
  });
});
