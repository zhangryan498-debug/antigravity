import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

// WS1 slice 3: P0-2 focus ring (VS-A11Y-02), P0-5 placeholder (VS-COLOR-03,
// VS-A11Y-01) and open item O-7 (no ::placeholder renders on --canvas).
// Pure-JS WCAG 2.x ratio; no extra package. Tab-through screenshots are
// written only when WS1_SCREENS_DIR is set; the assertions always run.
const OUT = process.env.WS1_SCREENS_DIR;

const VIEWS: { slug: string; nav: string | RegExp }[] = [
  { slug: "overview", nav: "总览" },
  { slug: "products", nav: /商品/ },
  { slug: "builder", nav: "站点生成" },
  { slug: "automations", nav: /运营自动化/ },
  { slug: "tasks", nav: /任务/ },
  { slug: "cloud", nav: "云端与 AI" },
];

type Rgba = { r: number; g: number; b: number; a: number };
const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };

function parseColor(value: string): Rgba {
  const m = value.match(/rgba?\(([^)]+)\)/);
  if (!m) throw new Error(`Unparsable colour: ${value}`);
  const [r, g, b, a = "1"] = m[1].split(/[ ,/]+/).filter(Boolean);
  return { r: Number(r), g: Number(g), b: Number(b), a: Number(a) };
}

function over(top: Rgba, bottom: Rgba): Rgba {
  const a = top.a;
  return {
    r: top.r * a + bottom.r * (1 - a),
    g: top.g * a + bottom.g * (1 - a),
    b: top.b * a + bottom.b * (1 - a),
    a: 1,
  };
}

function luminance({ r, g, b }: Rgba): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Resolve a custom property to an rgb() string via a probe element. */
async function resolveVar(page: Page, name: string): Promise<string> {
  return page.evaluate((n) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${n})`;
    document.body.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, name);
}

/**
 * Background colours behind the active element's focus ring: the first
 * ancestor with an opaque colour, or every stop of its gradient.
 */
async function activeFocus(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const cs = getComputedStyle(el);
    let backgrounds: string[] = ["rgb(255, 255, 255)"];
    for (let p = el.parentElement; p; p = p.parentElement) {
      const pcs = getComputedStyle(p);
      const stops = pcs.backgroundImage.match(/rgba?\([^)]+\)/g);
      if (pcs.backgroundImage !== "none" && stops) {
        backgrounds = stops;
        break;
      }
      const bg = pcs.backgroundColor;
      if (bg && bg !== "transparent" && !/rgba\(.*,\s*0\)$/.test(bg)) {
        backgrounds = [bg];
        break;
      }
    }
    return {
      tag: el.tagName.toLowerCase(),
      cls: el.getAttribute("class") ?? "",
      outlineOffset: parseFloat(cs.outlineOffset),
      label: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30),
      inSidebar: !!el.closest(".sidebar"),
      inMain: !!el.closest("main"),
      outlineStyle: cs.outlineStyle,
      outlineWidth: parseFloat(cs.outlineWidth),
      outlineColor: cs.outlineColor,
      borderColor: cs.borderTopColor,
      boxShadow: cs.boxShadow,
      backgrounds,
    };
  });
}

type Focus = NonNullable<Awaited<ReturnType<typeof activeFocus>>>;

async function tabUntil(page: Page, want: (f: Focus) => boolean, max = 60): Promise<Focus> {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    const f = await activeFocus(page);
    if (f && want(f)) {
      // Some buttons transition every property; measure the settled ring.
      await page.waitForTimeout(400);
      return (await activeFocus(page)) ?? f;
    }
  }
  throw new Error("Tab order never reached the wanted element");
}

function assertRing(f: Focus, label: string, expectedColour: string) {
  expect(f.outlineStyle, `${label} outline style`).toBe("solid");
  expect(f.outlineWidth, `${label} outline width`).toBeGreaterThanOrEqual(2);
  expect(f.outlineColor, `${label} outline colour`).toBe(expectedColour);
  const ring = parseColor(f.outlineColor);
  for (const bg of f.backgrounds) {
    const ratio = contrast(ring, over(parseColor(bg), WHITE));
    console.log(`[ws1-focus] ${label} <${f.tag}> "${f.label}": ring ${f.outlineColor} vs ${bg} -> ${ratio.toFixed(2)}:1`);
    expect(ratio, `${label} ring vs ${bg}`).toBeGreaterThanOrEqual(3);
  }
}

async function shot(page: Page, name: string) {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, name) });
}

async function openView(page: Page, nav: string | RegExp) {
  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: nav }).click();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(200);
}

test.describe("WS1 P0-2 focus ring (VS-A11Y-02)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Overview: sidebar and main-content rings >= 3:1", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const indigo = await resolveVar(page, "--indigo");
    const navFocus = await resolveVar(page, "--nav-focus");

    const side = await tabUntil(page, (f) => f.inSidebar);
    assertRing(side, "overview sidebar", navFocus);
    await shot(page, "focus-01-overview-sidebar-1440x900.png");

    const main = await tabUntil(page, (f) => f.inMain && f.tag === "button");
    assertRing(main, "overview main", indigo);
    await shot(page, "focus-02-overview-main-1440x900.png");
  });

  test("Products: button ring and input border+halo", async ({ page }) => {
    await page.goto("/");
    await openView(page, /商品/);
    const indigo = await resolveVar(page, "--indigo");
    await page.locator("main").focus().catch(() => undefined);

    const button = await tabUntil(page, (f) => f.inMain && f.tag === "button");
    assertRing(button, "products main", indigo);
    await shot(page, "focus-03-products-button-1440x900.png");

    const input = await tabUntil(page, (f) => f.inMain && f.tag === "input");
    // Inputs swap the outline for an --indigo border thickened by an inner ring.
    expect(input.borderColor, "products input border").toBe(indigo);
    expect(input.boxShadow, "products input inner ring").toContain(indigo);
    for (const bg of input.backgrounds) {
      const ratio = contrast(parseColor(input.borderColor), over(parseColor(bg), WHITE));
      console.log(`[ws1-focus] products input "${input.label}": border ${input.borderColor} vs ${bg} -> ${ratio.toFixed(2)}:1`);
      expect(ratio, `products input border vs ${bg}`).toBeGreaterThanOrEqual(3);
    }
    await shot(page, "focus-04-products-input-1440x900.png");
  });

  // Scope B is not exempt from VS-A11Y-02 (visual-standard.md:18): native
  // a[href] and <summary> in the storefront preview must carry the same ring.
  // The links are focused only, never followed.
  test("Storefront (Scope B): a[href] and summary rings reached by Tab", async ({ page }) => {
    await page.goto("/");
    await openView(page, "站点生成");
    await page.getByRole("button", { name: "一键填入完整门面预设" }).click();
    await page.getByLabel("外部线上店铺结算地址").fill("https://example.test/");
    const canvas = page.getByTestId("interactive-storefront-canvas");
    await expect(canvas.locator("a.site-hero-ext-btn")).toBeVisible();
    await expect(canvas.getByText("下单后多久发货？")).toBeVisible();
    const indigo = await resolveVar(page, "--indigo");

    // Start the sequential focus order at the preview canvas, then Tab forward.
    const startInCanvas = () =>
      canvas.evaluate((el) => {
        el.setAttribute("tabindex", "-1");
        (el as HTMLElement).focus();
      });
    const check = (f: Focus, label: string) => {
      assertRing(f, label, indigo);
      expect(f.outlineOffset, `${label} outline offset`).toBe(2);
    };

    await startInCanvas();
    const home = await tabUntil(page, (f) => f.tag === "a" && f.cls.includes("site-hero-ext-btn"), 120);
    check(home, "storefront home a[href]");
    await shot(page, "focus-05-storefront-home-link-1440x900.png");

    const faq = await tabUntil(page, (f) => f.tag === "summary", 120);
    check(faq, "storefront FAQ summary");
    await shot(page, "focus-06-storefront-faq-summary-1440x900.png");

    await canvas.locator(".site-product-card-interactive").first().click();
    await expect(canvas.locator("a.site-pdp-buy-btn")).toBeVisible();
    await startInCanvas();
    const buy = await tabUntil(page, (f) => f.tag === "a" && f.cls.includes("site-pdp-buy-btn"), 120);
    check(buy, "storefront product page a[href]");
    await shot(page, "focus-07-storefront-pdp-buy-link-1440x900.png");
  });
});

test.describe("WS1 P0-5 placeholder (VS-COLOR-03, VS-A11Y-01)", () => {
  test("::placeholder uses --ink-placeholder at >= 4.5:1 on #fff and --surface-soft", async ({ page }) => {
    await page.goto("/");
    const declared = await page.evaluate(() => {
      const out: string[] = [];
      for (const sheet of Array.from(document.styleSheets)) {
        let rules: CSSRuleList;
        try {
          rules = sheet.cssRules;
        } catch {
          continue;
        }
        for (const rule of Array.from(rules)) {
          if (rule instanceof CSSStyleRule && rule.selectorText.includes("::placeholder")) {
            out.push(rule.style.getPropertyValue("color").trim());
          }
        }
      }
      return out;
    });
    expect(declared.length).toBeGreaterThan(0);
    for (const c of declared) expect(c).toBe("var(--ink-placeholder)");

    const ph = parseColor(await resolveVar(page, "--ink-placeholder"));
    const soft = parseColor(await resolveVar(page, "--surface-soft"));
    const onWhite = contrast(ph, WHITE);
    const onSoft = contrast(ph, soft);
    console.log(`[ws1-placeholder] --ink-placeholder on #fff ${onWhite.toFixed(2)}:1, on --surface-soft ${onSoft.toFixed(2)}:1`);
    expect(onWhite).toBeGreaterThanOrEqual(4.5);
    expect(onSoft).toBeGreaterThanOrEqual(4.5);
  });

  test("O-7: no ::placeholder renders on a --canvas background", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const canvas = await resolveVar(page, "--canvas");
    const ph = parseColor(await resolveVar(page, "--ink-placeholder"));
    let seen = 0;

    for (const view of VIEWS) {
      for (const vp of [
        { width: 1440, height: 900 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize({ width: 1440, height: 900 });
        await openView(page, view.nav);
        await page.setViewportSize(vp);
        await page.waitForTimeout(200);
        const fields = await page.evaluate(() =>
          Array.from(
            document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
              "input[placeholder]:not([placeholder='']), textarea[placeholder]:not([placeholder=''])",
            ),
          )
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
            })
            .map((el) => {
              let bg = "rgb(255, 255, 255)";
              for (let n: Element | null = el; n; n = n.parentElement) {
                const c = getComputedStyle(n).backgroundColor;
                if (c && c !== "transparent" && !/rgba\(.*,\s*0\)$/.test(c)) {
                  bg = c;
                  break;
                }
              }
              return { placeholder: el.placeholder.slice(0, 24), bg };
            }),
        );
        for (const f of fields) {
          seen++;
          const ratio = contrast(ph, over(parseColor(f.bg), WHITE));
          console.log(`[ws1-o7] ${view.slug} ${vp.width}: "${f.placeholder}" on ${f.bg} -> ${ratio.toFixed(2)}:1`);
          expect(f.bg, `${view.slug} ${vp.width} "${f.placeholder}" renders on --canvas`).not.toBe(canvas);
          expect(ratio, `${view.slug} ${vp.width} "${f.placeholder}"`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
    expect(seen, "at least one placeholder field was scanned").toBeGreaterThan(0);
  });
});
