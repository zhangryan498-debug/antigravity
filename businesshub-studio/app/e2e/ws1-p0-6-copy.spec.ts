import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";

// WS1 slice 7 (P0-6): the Cloud Workbench section kickers and the read-back
// error message must render the copy.md Section 1 final strings byte for byte.
// Source of truth: artifacts/ws1-visual-study-2026-12-02/impl/slice-6/copy.md
// (SHA-256 C94572FE...A387). The strings are embedded below and pinned by the
// SHA-256 of their UTF-8 bytes as read from that file. When the file is
// reachable (WS1_COPY_MD, or the default path next to the worktrees), the spec
// also re-parses Section 1 and compares. It never skips.

const COPY_MD_SHA256 =
  "c94572fe309bc9e0ca70b91f53d205b796314f92a045fb332ba536cb0184a387";

type Row = { anchor: string; text: string; sha256: string };

const READBACK: Row = {
  anchor: "app/src/cloudFeatures.tsx:521",
  text: "文案变更读回校验未通过：服务端保存结果与预期内容不一致，本地数据未变更。请重新打开此页，在候选建议审核队列中核对状态。",
  sha256: "332fc41a35c9f252d6233cb8ae87d17eb0e85ee7a1e35d682205482a299d8395",
};

// Each kicker is located through the <h2> that directly follows it.
// Assertions use the DOM text (textContent). Note: since Slice 14 .eyebrow uses
// CSS text-transform: none, so "Shopify" is painted exactly as written.
const KICKERS: (Row & { h2: string; slug: string })[] = [
  {
    anchor: "app/src/cloudFeatures.tsx:1040",
    text: "租户会话",
    sha256: "c2618947c5c37a044c934fc359dcf1b1c1a037ad92bd6bb457dacc7c5ea40c70",
    h2: "连接商家租户工作区",
    slug: "01-tenant-session",
  },
  {
    anchor: "app/src/cloudFeatures.tsx:1203-1205",
    text: "外部渠道 · Shopify",
    sha256: "796f6a3913ed72917f92eee16b9be61d095a4e6263378643429986ed08cbf96f",
    h2: "Shopify 店铺双向同步连接器",
    slug: "02-shopify-connector",
  },
  {
    anchor: "app/src/cloudFeatures.tsx:1506",
    text: "后台定时调度",
    sha256: "6aa8b541f42086e3aa471f109c2bebc28399a346e3b9a3a4b1ec9edc2259078c",
    h2: "云端后台定时巡检与自动核销",
    slug: "03-background-scheduler",
  },
  {
    anchor: "app/src/cloudFeatures.tsx:1626-1628",
    text: "多模型可逆文案",
    sha256: "ef3e8c2f7d7ffd3cb9e7cd77142f056ac6b808b46e7a66d0d86d767be5944939",
    h2: "AI 文案建议工作台（人工审核采纳制）",
    slug: "04-ai-copywriting",
  },
  {
    anchor: "app/src/cloudFeatures.tsx:1906",
    text: "成员与权限",
    sha256: "0b9d93a68bd78392e6b5fee0c2120c429b2eb3b99e2605a54f222b9e415a55eb",
    h2: "添加或调整租户成员角色",
    slug: "05-rbac-members",
  },
  {
    anchor: "app/src/cloudFeatures.tsx:1967",
    text: "审计记录",
    sha256: "863c1e10ada5e4e9562a9f2d9c35e66aa3affec75c656a6c492cfb46e99df728",
    h2: "租户关键动作审计流（只增不可删改）",
    slug: "06-audit-logs",
  },
];

const ALL: Row[] = [READBACK, ...KICKERS];
const OUT = process.env.WS1_SCREENS_DIR;
const COPY_MD =
  process.env.WS1_COPY_MD ??
  resolve(
    process.cwd(),
    "../../../../artifacts/ws1-visual-study-2026-12-02/impl/slice-6/copy.md",
  );

const sha256 = (b: Buffer | string) =>
  createHash("sha256").update(b).digest("hex");

function kicker(page: Page, h2: string): Locator {
  return page
    .getByRole("heading", { level: 2, name: h2, exact: true })
    .locator("xpath=preceding-sibling::*[contains(@class,'eyebrow')][1]");
}

async function shoot(page: Page, target: Locator, name: string) {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  await target.scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(OUT, `${name}.png`) });
}

async function gotoCloud(page: Page) {
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: "云端与 AI" })
    .click();
}

async function registerTenant(page: Page) {
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page.getByLabel("邮箱账号").fill(`p06-${Date.now()}@atelier.example`);
  await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
  await page.getByLabel("操作人姓名").fill("P06 Tester");
  await page.getByLabel("新商家租户名称").fill("P06 Studio");
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();
}

test.describe("WS1 P0-6 copy.md Section 1 strings render byte-exact", () => {
  test("embedded strings match copy.md Section 1 UTF-8 bytes", () => {
    for (const row of ALL) {
      expect(sha256(Buffer.from(row.text, "utf8")), row.anchor).toBe(
        row.sha256,
      );
    }
    if (!existsSync(COPY_MD)) return; // hashes above were taken from copy.md
    const raw = readFileSync(COPY_MD);
    expect(sha256(raw)).toBe(COPY_MD_SHA256);
    const md = raw.toString("utf8");
    const section = md.slice(md.indexOf("\n## 1."), md.indexOf("\n## 2."));
    const finals = new Map<string, string>();
    for (const line of section.split(/\r?\n/)) {
      if (!line.startsWith("| `app/src/cloudFeatures.tsx:")) continue;
      const cells = line.split("|");
      finals.set(cells[1].trim().replace(/`/g, ""), cells[3].trim());
    }
    expect(finals.size).toBe(7);
    for (const row of ALL)
      expect(finals.get(row.anchor), row.anchor).toBe(row.text);
  });

  test("six Cloud Workbench kickers render the final strings", async ({
    page,
  }) => {
    await page.goto("/");
    await gotoCloud(page);
    const tenant = KICKERS[0];
    const tenantKicker = kicker(page, tenant.h2);
    await expect(tenantKicker).toHaveText(tenant.text);
    expect(await tenantKicker.textContent()).toBe(tenant.text);
    await shoot(page, tenantKicker, tenant.slug);

    await registerTenant(page);
    for (const k of KICKERS.slice(1)) {
      const loc = kicker(page, k.h2);
      await expect(loc, k.anchor).toHaveText(k.text);
      expect((await loc.textContent())?.trim(), k.anchor).toBe(k.text);
      await shoot(page, loc, k.slug);
    }
  });

  test("read-back mismatch renders the :521 error message", async ({
    page,
  }) => {
    await page.goto("/");
    await gotoCloud(page);
    await registerTenant(page);
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r1");
    await page
      .getByRole("button", { name: "同步当前改动到服务端" })
      .click();
    await expect(page.getByTestId("cloud-revision-badge")).toHaveText("r2");
    await expect(page.getByText(/已同步到服务端版本 r2/)).toBeVisible();

    await page.getByLabel("建议目标类型").selectOption("product");
    await page.getByLabel("目标商品").selectOption("p-tote");
    await page.getByLabel("商品目标字段").selectOption("description");
    await page.getByLabel("选择大模型接口").selectOption("mock");
    await page.getByRole("button", { name: "生成文案建议" }).click();
    const queue = page.getByTestId("suggestion-queue");
    const accept = queue.getByRole("button", { name: "采纳写入" }).first();
    await expect(accept).toBeVisible();

    // Tamper with the first GET /workspace after the accept so the persisted
    // text no longer matches the suggestion (forces the read-back mismatch).
    let tampered = 0;
    await page.route(/\/workspace(\?.*)?$/, async (route) => {
      if (route.request().method() !== "GET" || tampered > 0) {
        return route.fallback();
      }
      tampered += 1;
      const res = await route.fetch();
      const body = await res.json();
      const walk = (v: unknown): void => {
        if (Array.isArray(v)) return v.forEach(walk);
        if (!v || typeof v !== "object") return;
        const o = v as Record<string, unknown>;
        if (Array.isArray(o.products)) {
          for (const p of o.products as Record<string, unknown>[]) {
            p.description = `${String(p.description ?? "")}::tampered`;
          }
        }
        Object.values(o).forEach(walk);
      };
      walk(body);
      await route.fulfill({ response: res, json: body });
    });

    await accept.click();
    // The message is the text node after <strong>操作提示：</strong> in the
    // error banner (data-testid="cloud-error-banner", role="alert").
    const err = page.getByTestId("cloud-error-banner");
    await expect(err).toHaveText(`操作提示： ${READBACK.text}`, {
      timeout: 15_000,
    });
    expect(await err.evaluate((el) => el.lastChild?.textContent)).toBe(
      READBACK.text,
    );
    expect(tampered).toBe(1);
    await shoot(page, err, "07-readback-error");
  });
});
