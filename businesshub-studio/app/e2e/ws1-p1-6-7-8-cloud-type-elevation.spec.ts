import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";

// WS1 slice 14 (P1-6 / P1-7 / P1-8; VS-COLOR-01/02/04/06, VS-A11Y-02,
// VS-TYPE-03, VS-SPACE-01, VS-ELEV-01). Cloud Workbench surfaces resolve the
// cool --line / --surface-soft tokens, Cloud form controls follow the global
// rest/hover/focus contract, .eyebrow is a sans 12px/600 kicker, CJK headings
// use --tracking-tight, and elevation uses the visual-standard shadow scale
// (no indigo glow on .button-primary). Zero new visible text.

const OUT = process.env.WS1_SCREENS_DIR;
const STYLES = fileURLToPath(new URL("../src/styles.css", import.meta.url));

// VS-ELEV-01: every box-shadow declaration outside :root holding a raw colour
// (rgb/rgba/hsl/hsla/#hex), whatever its offsets or inset keyword.
type RawShadow = { line: number; selector: string; declaration: string };
function scanRawShadows(src: string): RawShadow[] {
  const text = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  const raw = /\b(?:rgba?|hsla?)\(|#[0-9a-f]{3,8}\b/i;
  const stack: string[] = [];
  const hits: RawShadow[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c !== "{" && c !== "}" && c !== ";") continue;
    const chunk = text.slice(start, i);
    if (c === "{") stack.push(chunk.trim().replace(/\s+/g, " "));
    else {
      const m = /^\s*box-shadow\s*:\s*([\s\S]*)$/i.exec(chunk);
      const inRoot = stack.some((s) => /(^|[\s,]):root\b/.test(s));
      if (m && !inRoot && raw.test(m[1])) {
        const at = start + chunk.search(/\S/);
        hits.push({
          line: text.slice(0, at).split("\n").length,
          selector: stack[stack.length - 1] ?? "",
          declaration: m[1].trim().replace(/\s+/g, " "),
        });
      }
      if (c === "}") stack.pop();
    }
    start = i + 1;
  }
  return hits;
}

// Raw shadows explicitly outside Slice 14 scope (listed, never hidden).
const OUT_OF_SCOPE: (RawShadow & { reason: string })[] = [
  {
    line: 332,
    selector: ".workspace-avatar",
    declaration: "inset 0 0 0 1px rgba(255, 255, 255, .18)",
    reason:
      "static 1px inset inner border stroke (review-slice-14-role1-r1.md:19); raw rgba deferred to P2-1 Slice 16",
  },
  {
    line: 742,
    selector: ".hero-arch",
    declaration: "12px 10px 20px rgba(63, 72, 58, .2)",
    reason:
      "Scope B .site-canvas Storefront Preview artwork (visual-standard.md:18); deferred to P2-1 --shop-* sweep in Slice 16",
  },
  {
    line: 743,
    selector: ".hero-arch::after",
    declaration: "inset 5px 0 8px rgba(53, 72, 62, .14)",
    reason:
      "Scope B .site-canvas Storefront Preview artwork (visual-standard.md:18); deferred to P2-1 --shop-* sweep in Slice 16",
  },
];

test("WS1 P1-8: no raw box-shadow outside :root in Slice 14 scope", () => {
  const hits = scanRawShadows(readFileSync(STYLES, "utf8"));
  const isOut = (h: RawShadow) =>
    OUT_OF_SCOPE.some((o) => o.selector === h.selector && o.declaration === h.declaration);
  const fmt = (h: RawShadow) => `:${h.line} ${h.selector} { box-shadow: ${h.declaration} }`;
  const inScope = hits.filter((h) => !isOut(h));
  const outOfScope = hits.filter(isOut);
  for (const h of outOfScope) {
    const reason = OUT_OF_SCOPE.find((o) => o.selector === h.selector)!.reason;
    test.info().annotations.push({ type: "out-of-scope raw box-shadow", description: `${fmt(h)} - ${reason}` });
    console.log(`OUT_OF_SCOPE ${fmt(h)} - ${reason}`);
  }
  for (const h of inScope) console.log(`IN_SCOPE ${fmt(h)}`);
  console.log(`IN_SCOPE_HITS=${inScope.length} OUT_OF_SCOPE_HITS=${outOfScope.length}`);
  expect(inScope.map(fmt)).toEqual([]);
  expect(outOfScope.map((h) => [h.line, h.selector, h.declaration])).toEqual(
    OUT_OF_SCOPE.map((o) => [o.line, o.selector, o.declaration]),
  );
});

async function resolve(page: Page, prop: "color" | "boxShadow" | "fontFamily", value: string) {
  return page.evaluate(
    ([p, v]) => {
      const d = document.createElement("div");
      d.setAttribute("aria-hidden", "true");
      (d.style as unknown as Record<string, string>)[p] = v;
      document.body.appendChild(d);
      const out = (getComputedStyle(d) as unknown as Record<string, string>)[p];
      d.remove();
      return out;
    },
    [prop, value] as const,
  );
}

async function css(loc: Locator, prop: string) {
  return loc.evaluate(
    (el, p) => (getComputedStyle(el) as unknown as Record<string, string>)[p],
    prop,
  );
}

async function expectTracking(loc: Locator, em: number) {
  const [ls, fs] = await loc.evaluate((el) => {
    const s = getComputedStyle(el);
    return [parseFloat(s.letterSpacing), parseFloat(s.fontSize)];
  });
  expect(Math.abs(ls - em * fs)).toBeLessThan(0.011);
}

// Detached, text-free probes for Cloud rules whose elements need server data.
async function probeCloud(page: Page) {
  return page.evaluate(() => {
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.innerHTML =
      '<div class="suggestion-queue"><div class="suggestion-item">' +
      '<div class="suggestion-meta"></div><div class="suggestion-content"></div>' +
      '<div class="suggestion-rationale"></div></div></div>' +
      '<div class="audit-log-row"></div><div class="provider-model-hint"></div>' +
      '<div class="cloud-security-note"></div>' +
      '<div class="form-modal-head"><h2></h2></div>' +
      '<div class="form-modal"><div class="card"><h2></h2></div></div>';
    document.body.appendChild(host);
    const g = (sel: string) => getComputedStyle(host.querySelector(sel)!);
    const out = {
      queueBorderTop: g(".suggestion-queue").borderTopColor,
      itemBorder: g(".suggestion-item").borderTopColor,
      contentBg: g(".suggestion-content").backgroundColor,
      auditBg: g(".audit-log-row").backgroundColor,
      metaColor: g(".suggestion-meta").color,
      rationaleColor: g(".suggestion-rationale").color,
      hintColor: g(".provider-model-hint").color,
      noteColor: g(".cloud-security-note").color,
      modalHeadH2: [g(".form-modal-head h2").letterSpacing, g(".form-modal-head h2").fontSize],
      modalCardH2: [
        g(".form-modal > .card > h2").letterSpacing,
        g(".form-modal > .card > h2").fontSize,
        g(".form-modal > .card > h2").marginBottom,
      ],
    };
    host.remove();
    return out;
  });
}

test("WS1 P1-6/7/8: cloud surfaces, eyebrow and heading tracking, elevation", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  // --- P1-8 :root shadow scale (visual-standard.md:407-410) ---------------
  const root = await page.evaluate(() => {
    const s = getComputedStyle(document.documentElement);
    return ["xs", "sm", "md", "lg"].map((k) => s.getPropertyValue(`--shadow-${k}`).trim());
  });
  expect(root).toEqual([
    "0 1px 2px rgba(13, 26, 43, 0.04)",
    "0 4px 12px rgba(13, 26, 43, 0.07)",
    "0 10px 28px rgba(13, 26, 43, 0.12)",
    "0 20px 48px rgba(13, 26, 43, 0.18)",
  ]);

  const shadowXs = await resolve(page, "boxShadow", "var(--shadow-xs)");
  expect(shadowXs).toBe("rgba(13, 26, 43, 0.04) 0px 1px 2px 0px");
  const primary = page.locator(".button-primary:visible").first();
  await expect(primary).toBeVisible();
  expect(await css(primary, "boxShadow")).toBe(shadowXs);
  await primary.hover();
  await expect.poll(() => css(primary, "boxShadow")).toBe(shadowXs);
  expect(await css(primary, "boxShadow")).not.toContain("79, 86, 200");
  await page.mouse.move(0, 0);

  // Level 2 shell container: .sidebar uses --shadow-sm (VS-ELEV-01).
  const shadowSm = await resolve(page, "boxShadow", "var(--shadow-sm)");
  expect(shadowSm).toBe("rgba(13, 26, 43, 0.07) 0px 4px 12px 0px");
  const sidebar = page.locator("aside.sidebar");
  await expect(sidebar).toBeVisible();
  expect(await css(sidebar, "boxShadow")).toBe(shadowSm);

  // --- P1-7 .eyebrow (VS-TYPE-03) -----------------------------------------
  const sans = await resolve(page, "fontFamily", "var(--font-sans)");
  const eyebrow = page.locator(".eyebrow:visible").first();
  await expect(eyebrow).toBeVisible();
  const eb = await eyebrow.evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.fontFamily, s.fontSize, s.fontWeight, s.letterSpacing, s.textTransform];
  });
  expect(eb[0]).toBe(sans);
  expect(eb[0]).not.toContain("DM Mono");
  expect(eb.slice(1)).toEqual(["12px", "600", "0.48px", "none"]);

  // --- P1-7 CJK heading tracking + preserved display tracking ------------
  await expectTracking(page.locator(".page-header h1").first(), -0.01);
  await expectTracking(page.locator(".card-heading h2").first(), -0.01);
  await expectTracking(page.locator(".metric-value").first(), -0.06);
  await expectTracking(page.locator(".health-score").first(), -0.07);

  // --- P1-6 Cloud Workbench -----------------------------------------------
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: "云端与 AI" })
    .click();
  await expect(page.getByTestId("provider-card-mock")).toBeVisible();

  const line = await resolve(page, "color", "var(--line)");
  const soft = await resolve(page, "color", "var(--surface-soft)");
  const lineControl = await resolve(page, "color", "var(--line-control)");
  const ink500 = await resolve(page, "color", "var(--ink-500)");
  const ink600 = await resolve(page, "color", "var(--ink-600)");
  const indigo = await resolve(page, "color", "var(--indigo)");

  const pill = page.getByTestId("provider-card-mock");
  expect(await css(pill, "borderTopColor")).toBe(line);
  expect(await css(pill, "backgroundColor")).toBe(soft);

  const p = await probeCloud(page);
  expect(p.queueBorderTop).toBe(line);
  expect(p.itemBorder).toBe(line);
  expect(p.contentBg).toBe(soft);
  expect(p.auditBg).toBe(soft);
  expect(p.metaColor).toBe(ink500);
  expect(p.hintColor).toBe(ink500);
  expect(p.rationaleColor).toBe(ink600);
  expect(p.noteColor).toBe(ink600);
  for (const [ls, fs] of [p.modalHeadH2, p.modalCardH2]) {
    expect(Math.abs(parseFloat(ls) + 0.01 * parseFloat(fs))).toBeLessThan(0.011);
  }
  expect(p.modalCardH2[2]).toBe("24px");

  if (OUT) {
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: join(OUT, "slice-14-cloud-1440x900.png") });
  }

  // Cloud form inputs: rest -> hover -> focus (click) -> focus-visible (Tab).
  const email = page.locator(".cloud-form-grid input").first();
  const password = page.locator(".cloud-form-grid input").nth(1);
  expect(await css(email, "borderTopColor")).toBe(lineControl);
  await email.hover();
  await expect.poll(() => css(email, "borderTopColor")).toBe(ink500);
  await email.click();
  await expect.poll(() => css(email, "borderTopColor")).toBe(indigo);
  expect(await css(email, "boxShadow")).toContain(`${indigo} 0px 0px 0px 1px`);
  await page.mouse.move(0, 0);
  await page.keyboard.press("Tab");
  await expect(password).toBeFocused();
  expect(await password.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
  await expect.poll(() => css(password, "borderTopColor")).toBe(indigo);
  expect(await css(password, "boxShadow")).toContain(`${indigo} 0px 0px 0px 1px`);
  expect(await css(password, "outlineStyle")).toBe("none");

  // Cloud form select (available after a tenant session exists).
  await page.getByRole("tab", { name: "注册新商家租户" }).click();
  await page.getByLabel("邮箱账号").fill(`ws1-s14-${Date.now()}@atelier.example`);
  await page.getByLabel("登录密码（至少 8 位）").fill("StrongPass!2026");
  await page.getByLabel("操作人姓名").fill("WS1 Slice 14");
  await page.getByLabel("新商家租户名称").fill("WS1 Slice 14");
  await page.getByRole("button", { name: "创建租户并登录" }).click();
  await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();

  const select = page.locator(".cloud-form-grid select:visible").first();
  await expect(select).toBeVisible();
  await page.mouse.move(0, 0);
  expect(await css(select, "borderTopColor")).toBe(lineControl);
  await select.hover();
  await expect.poll(() => css(select, "borderTopColor")).toBe(ink500);
  await select.focus();
  await page.mouse.move(0, 0);
  await expect.poll(() => css(select, "borderTopColor")).toBe(indigo);
  expect(await css(select, "boxShadow")).toContain(`${indigo} 0px 0px 0px 1px`);

  const fact = page.locator(".cloud-current-fact").first();
  if (await fact.count()) {
    expect(await css(fact, "backgroundColor")).toBe(soft);
  }
});
