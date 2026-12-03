import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";

// WS1 slice 12 (P1-5 part 1; VS-ICON-01, VS-COLOR-01/05, VS-A11Y-01/02/05).
// App.tsx: the low-stock notification "⚠" and the two .form-modal-close "✕"
// glyphs become the shared 24x24 / 1.8-stroke decorative <Icon> SVG
// (aria-hidden, size in {14,16,18,20}); accessible names stay byte-identical.
// styles.css: .check-list li::before no longer emits '✓' / '!' text; it is a
// soft circular badge (content: "") with a 14px SVG-masked stroke layer on
// ::after (--teal-ink on --teal-soft, .is-warning --amber-ink on --amber-soft).
// Rendered contrast: icon stroke >= 3:1 (rest, hover, inside .check-group-info
// opacity .85, .is-warning) and text >= 4.5:1. Zero new visible text.

const STORAGE_KEY = "businesshub-studio:v1";
const OUT = process.env.WS1_SCREENS_DIR;
const ICON_SIZES = [14, 16, 18, 20];

// Wait for finite entrance animations (modal / popover fade) so the composited
// opacity measured below is the resting value, not a mid-fade frame.
async function settle(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ).then(() => true),
  );
}
async function shot(page: Page, name: string) {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, `slice-12-${name}.png`) });
}

// Persist the seed state (same convention as ws1-p1-2-overview-title.spec.ts).
async function materialize(page: Page) {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /运营自动化/ })
    .click();
  await page
    .locator(".automation-row")
    .filter({
      has: page.locator('.automation-copy strong:text-is("低库存检查")'),
    })
    .getByRole("button", { name: "试运行" })
    .click();
  await expect(page.locator(".run-row")).toHaveCount(1);
}

async function nav(page: Page, label: RegExp) {
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: label })
    .click();
}

// Composite contrast helpers, evaluated in the page. Backgrounds are
// composited up the ancestor chain over white; an ancestor opacity < 1 blends
// both foreground and background with the backdrop behind that group.
type Probe = { fg: number[]; bg: number[] };
function ratio(a: number[], b: number[]) {
  const lum = (c: number[]) => {
    const [r, g, bl] = c.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const PAGE_HELPERS = `
  window.__ws1 = (() => {
    const parse = (s) => {
      const m = /rgba?\\(([^)]+)\\)/.exec(s || "");
      if (!m) return null;
      const p = m[1].split(/[\\s,/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]];
    };
    const over = (top, under) => {
      const a = top[3];
      return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a));
    };
    const bgOf = (start) => {
      const layers = [];
      for (let n = start; n; n = n.parentElement) {
        const c = parse(getComputedStyle(n).backgroundColor);
        if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
      }
      let out = [255, 255, 255];
      for (let i = layers.length - 1; i >= 0; i--) out = over(layers[i], out);
      return out;
    };
    const group = (el) => {
      let o = 1, g = null;
      for (let n = el; n; n = n.parentElement) {
        const v = Number(getComputedStyle(n).opacity);
        if (v < 1) { o *= v; g = n; }
      }
      return { o, back: g && g.parentElement ? bgOf(g.parentElement) : [255, 255, 255] };
    };
    const blend = (c, o, back) => [0, 1, 2].map((i) => c[i] * o + back[i] * (1 - o));
    return { parse, over, bgOf, group, blend };
  })();
`;

async function iconProbe(button: Locator): Promise<Probe> {
  return button.evaluate((el) => {
    const h = (window as unknown as { __ws1: any }).__ws1;
    const svg = el.querySelector("svg")!;
    const fg = h.parse(getComputedStyle(svg).color);
    const bg = h.bgOf(el);
    const { o, back } = h.group(el);
    return { fg: h.blend(h.over(fg, bg), o, back), bg: h.blend(bg, o, back) };
  });
}

async function textProbe(el: Locator): Promise<Probe> {
  return el.evaluate((node) => {
    const h = (window as unknown as { __ws1: any }).__ws1;
    const bg = h.bgOf(node);
    const fg = h.over(h.parse(getComputedStyle(node).color), bg);
    const { o, back } = h.group(node);
    return { fg: h.blend(fg, o, back), bg: h.blend(bg, o, back) };
  });
}

async function expectDecorativeIcon(button: Locator) {
  const svgs = button.locator("svg");
  await expect(svgs).toHaveCount(1);
  const svg = svgs.first();
  await expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
  await expect(svg).toHaveAttribute("aria-hidden", "true");
  await expect(svg).toHaveAttribute("fill", "none");
  await expect(svg).toHaveAttribute("stroke", "currentColor");
  await expect(svg).toHaveAttribute("stroke-width", "1.8");
  await expect(svg).toHaveAttribute("stroke-linecap", "round");
  await expect(svg).toHaveAttribute("stroke-linejoin", "round");
  const box = (await svg.boundingBox())!;
  expect(ICON_SIZES).toContain(Math.round(box.width));
  expect(ICON_SIZES).toContain(Math.round(box.height));
  expect(Number(await svg.getAttribute("width"))).toBe(Math.round(box.width));
  const text = (await button.textContent()) ?? "";
  expect(text).not.toMatch(/[⚠✕＋✓○]/);
}

async function expectIconContrast(page: Page, button: Locator, label: string) {
  await settle(page);
  const rest = await iconProbe(button);
  expect(
    ratio(rest.fg, rest.bg),
    `${label} icon at rest`,
  ).toBeGreaterThanOrEqual(3);
  await button.hover();
  await page.waitForTimeout(250);
  const hover = await iconProbe(button);
  expect(
    ratio(hover.fg, hover.bg),
    `${label} icon on hover`,
  ).toBeGreaterThanOrEqual(3);
}

let pageErrors: string[] = [];
test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.addInitScript(PAGE_HELPERS);
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

test("low-stock notification uses the decorative alert icon, name keeps the existing text", async ({
  page,
}) => {
  await materialize(page);
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key)!);
    state.products[0].stock = 0;
    localStorage.setItem(key, JSON.stringify(state));
  }, STORAGE_KEY);
  await page.reload();
  await page.getByRole("button", { name: "通知", exact: true }).click();
  const popover = page.getByRole("dialog", { name: "通知与待办行动中心" });
  await expect(popover).toBeVisible();
  const button = popover
    .locator(".shell-popover-list button")
    .filter({ hasText: "件商品低于阈值" });
  await expect(button).toHaveCount(1);
  await expectDecorativeIcon(button);
  const name = ((await button.textContent()) ?? "").trim();
  expect(name).toMatch(/^\d+ 件商品低于阈值 \d+（首项：.+）· 去补货 →$/);
  await expect(button).toHaveAccessibleName(name);
  const text = await textProbe(button);
  expect(ratio(text.fg, text.bg), "low-stock text").toBeGreaterThanOrEqual(4.5);
  await expectIconContrast(page, button, "low-stock");
  await shot(page, "low-stock-popover");
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(popover).toHaveCount(0);
});

for (const c of [
  {
    label: "关闭帮助指南",
    open: async (p: Page) =>
      p
        .getByRole("button", { name: /帮助中心/ })
        .first()
        .click(),
    shot: "help-close",
  },
  {
    label: "关闭门面预览",
    open: async (p: Page) =>
      p.getByRole("button", { name: "预览站点" }).click(),
    shot: "preview-close",
  },
]) {
  test(`${c.label} close button uses the decorative x icon and keeps its name`, async ({
    page,
  }) => {
    await page.goto("/");
    await c.open(page);
    const close = page.getByRole("button", { name: c.label, exact: true });
    await expect(close).toBeVisible();
    await expect(close).toHaveAccessibleName(c.label);
    await expectDecorativeIcon(close);
    await expectIconContrast(page, close, c.label);
    await shot(page, c.shot);
    await close.focus();
    await page.keyboard.press("Enter");
    await expect(close).toHaveCount(0);
    await c.open(page);
    await page.getByRole("button", { name: c.label, exact: true }).click();
    await expect(
      page.getByRole("button", { name: c.label, exact: true }),
    ).toHaveCount(0);
  });
}

test(".check-list badges are glyph-free: soft circle + 14px SVG-masked stroke", async ({
  page,
}) => {
  await page.goto("/");
  await nav(page, /站点生成/);
  await page.getByRole("button", { name: "发布前检查", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "发布检查" });
  await expect(dialog).toBeVisible();
  await settle(page);
  // .is-warning has no markup user yet (features.tsx is Slice 13 scope): add the
  // class to the opacity .85 info item to exercise that CSS rule as rendered.
  await dialog
    .locator(".check-group-info .check-list li")
    .first()
    .evaluate((li) => {
      li.classList.add("is-warning");
      void (li as HTMLElement).offsetWidth;
      // Blink keeps the ::before/::after styles computed before a dynamic class
      // change (getComputedStyle(li, "::before") stayed --teal-soft while the li's
      // own --check-badge-bg was already --amber-soft). Re-creating the li box
      // regenerates its pseudo-elements, as for markup rendered with the class.
      (li as HTMLElement).style.display = "none";
      void (li as HTMLElement).offsetWidth;
      (li as HTMLElement).style.display = "";
      void (li as HTMLElement).offsetWidth;
    });
  const cases = [
    {
      li: dialog
        .locator(".check-group:not(.check-group-info) .check-list li")
        .first(),
      ink: "--teal-ink",
      soft: "--teal-soft",
      path: "m5 12 4 4L19 6",
    },
    {
      li: dialog.locator(".check-group-info .check-list li.is-warning").first(),
      ink: "--amber-ink",
      soft: "--amber-soft",
      path: "M12 9v4",
    },
  ];
  // Desktop first, then the 390x844 phone viewport (the :996 padding override):
  // the 14px stroke layer must stay centred in the 17px badge in both.
  for (const viewport of [null, { width: 390, height: 844 }]) {
    if (viewport) {
      await page.setViewportSize(viewport);
      await settle(page);
    }
    for (const { li, ink, soft, path } of cases) {
      const r = await li.evaluate(
        (el, vars) => {
          const h = (window as unknown as { __ws1: any }).__ws1;
          const b = getComputedStyle(el, "::before");
          const a = getComputedStyle(el, "::after");
          const resolve = (v: string) => {
            const p = document.createElement("span");
            p.style.backgroundColor = `var(${v})`;
            el.appendChild(p);
            const rgb = getComputedStyle(p).backgroundColor;
            p.remove();
            return rgb;
          };
          const inkRgb = resolve(vars.ink);
          const softRgb = resolve(vars.soft);
          const mask =
            a.getPropertyValue("mask-image") ||
            a.getPropertyValue("-webkit-mask-image");
          const badge = h.parse(b.backgroundColor);
          const stroke = h.parse(a.backgroundColor);
          const liBg = h.bgOf(el);
          const { o, back } = h.group(el);
          return {
            before: b.content,
            after: a.content,
            beforeRadius: b.borderTopLeftRadius,
            beforeBg: b.backgroundColor,
            afterBg: a.backgroundColor,
            afterW: a.width,
            afterH: a.height,
            // ::before is the first flex item, so its left edge is the li's
            // padding-left; ::after is absolutely positioned at its own `left`.
            beforeCenter:
              parseFloat(getComputedStyle(el).paddingLeft) +
              parseFloat(b.width) / 2,
            afterCenter: parseFloat(a.left) + parseFloat(a.width) / 2,
            mask,
            inkRgb,
            softRgb,
            opacity: o,
            stroke: h.blend(h.over(stroke, h.over(badge, liBg)), o, back),
            badge: h.blend(h.over(badge, liBg), o, back),
            text: h.blend(
              h.over(h.parse(getComputedStyle(el).color), liBg),
              o,
              back,
            ),
            liBg: h.blend(liBg, o, back),
          };
        },
        { ink, soft },
      );
      expect(r.before).not.toMatch(/[✓!]/);
      expect(['""', "none"]).toContain(r.before);
      expect(r.after).toBe('""');
      expect(r.beforeRadius).toBe("50%");
      expect(r.beforeBg).toBe(r.softRgb);
      expect(r.afterBg).toBe(r.inkRgb);
      expect(r.afterW).toBe("14px");
      expect(r.afterH).toBe("14px");
      expect(r.mask).toContain("data:image/svg+xml");
      expect(r.mask).toContain("stroke-width='1.8'");
      expect(r.mask).not.toMatch(/#|%23/);
      expect(r.mask).toContain(path);
      expect(
        Math.abs(r.beforeCenter - r.afterCenter),
        `${ink} badge centring`,
      ).toBeLessThanOrEqual(0.5);
      expect(
        ratio(r.stroke, r.badge),
        `${ink} on ${soft}`,
      ).toBeGreaterThanOrEqual(3);
      expect(ratio(r.text, r.liBg), `${ink} item text`).toBeGreaterThanOrEqual(
        4.5,
      );
    }
    expect(
      await cases[1].li.evaluate(
        (el) => (window as unknown as { __ws1: any }).__ws1.group(el).o,
      ),
    ).toBeCloseTo(0.85, 2);
    await shot(page, viewport ? "check-list-390" : "check-list");
  }
});

// Round 2 (Role 1 remediation): forced-colors repaints both ::before and
// ::after backgrounds as Canvas at paint time, so getComputedStyle cannot see
// the failure. Sample real screenshot pixels inside the 17px badge instead.
async function badgePixels(page: Page, li: Locator): Promise<number[][]> {
  await li.scrollIntoViewIfNeeded();
  const geo = await li.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const b = getComputedStyle(el, "::before");
    return {
      w: r.width,
      h: r.height,
      pad: parseFloat(getComputedStyle(el).paddingLeft),
      bw: parseFloat(b.width),
      bh: parseFloat(b.height),
    };
  });
  const png = (await li.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, geo }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const s = img.naturalWidth / geo.w;
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      // Badge interior only (1px inset), clear of the item text beside it.
      const x0 = Math.ceil((geo.pad + 1) * s);
      const x1 = Math.floor((geo.pad + geo.bw - 1) * s);
      const y0 = Math.ceil((geo.h / 2 - geo.bh / 2 + 1) * s);
      const y1 = Math.floor((geo.h / 2 + geo.bh / 2 - 1) * s);
      const d = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
      const px: number[][] = [];
      for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
      return px;
    },
    { png, geo },
  );
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`.check-list badge strokes stay visible under forced-colors (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: "active", colorScheme });
    await page.goto("/");
    await nav(page, /站点生成/);
    await page.getByRole("button", { name: "发布前检查", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "发布检查" });
    await expect(dialog).toBeVisible();
    await settle(page);
    // Same .is-warning fixture as the test above (no markup user until Slice 13).
    await dialog
      .locator(".check-group-info .check-list li")
      .first()
      .evaluate((li) => {
        li.classList.add("is-warning");
        (li as HTMLElement).style.display = "none";
        void (li as HTMLElement).offsetWidth;
        (li as HTMLElement).style.display = "";
        void (li as HTMLElement).offsetWidth;
      });
    const cases = [
      {
        name: "default",
        li: dialog
          .locator(".check-group:not(.check-group-info) .check-list li")
          .first(),
      },
      {
        name: "is-warning",
        li: dialog
          .locator(".check-group-info .check-list li.is-warning")
          .first(),
      },
    ];
    for (const { name, li } of cases) {
      const px = await badgePixels(page, li);
      expect(px.length).toBeGreaterThan(100);
      // Badge background = the most frequent interior pixel colour.
      const counts = new Map<string, number>();
      for (const p of px) counts.set(p.join(), (counts.get(p.join()) ?? 0) + 1);
      const bg = [...counts.entries()]
        .sort((a, b) => b[1] - a[1])[0][0]
        .split(",")
        .map(Number);
      const max = Math.max(...px.map((p) => ratio(p, bg)));
      // Soft: report all four light/dark x default/.is-warning cases.
      expect
        .soft(
          Number(max.toFixed(2)),
          `forced-colors ${colorScheme} ${name}: max stroke pixel vs badge`,
        )
        .toBeGreaterThanOrEqual(3);
    }
    await shot(page, `check-list-forced-${colorScheme}`);
  });
}
