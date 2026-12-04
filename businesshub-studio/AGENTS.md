# AGENTS.md — businesshub-studio

Repository rules for AI coding sessions working in `businesshub-studio/`.

## WS1 visual governance (VS-GOV-01 / VS-GOV-02)

The signed WS1 visual standard governs every Console UI change. These rules
are the repo-resident summary; the mechanical gate below enforces them.

### Scope A vs Scope B

- **Scope A — Console UI.** App shell, sidebar, topbar, Overview, Products,
  Site Builder chrome (`.builder-rail`, `.builder-toolbar`,
  `.builder-inspector`, `.builder-footer`), Automations, Tasks/Kanban, Cloud
  Workbench, modals, popovers and toasts in `app/src/styles.css`,
  `app/src/App.tsx`, `app/src/features.tsx` and `app/src/cloudFeatures.tsx`.
  All `VS-*` rules apply in full.
- **Scope B — Storefront Preview canvas.** The merchant's shop mockup inside
  `.site-canvas` and `.site-pdp-*` (with its `.site-preview-*`, `.hero-*`,
  `.site-feature-strip`, `.site-products-heading`, `.site-product-*` and
  `.mobile-preview .site-*` miniature rules). It is exempt from the Console
  palette, the Console sans-only font rule and the 12px floor on scaled
  5–8px miniature copy.
- The interactive Console overlays on the canvas (`.canvas-selection`,
  `.selection-label`, `.selection-handle`), focus rings, image rules and
  full-size PDP text contrast are **not** exempt.

### VS-GOV-01 — four hard checks

New or changed UI code must pass all four before review sign-off:

1. **VS-COLOR-01** — no raw hex, colour functions (`rgb()`, `hsl()`, …) or
   `white`/`black` in `app/src/styles.css` outside `:root` custom properties
   and the Storefront `--shop-*` theme rules on `.site-canvas`,
   `.template-swatch` and `.swatch-1`…`.swatch-5`. Every `var(--*)` must name
   a defined token, and `var()` fallbacks must not carry raw colours.
2. **VS-TYPE-02** — no Console `font-size` below 11px, and no prose, form
   field, tab or button label below 12px. 11px (`--text-xs`) is only for
   `.status-chip`, `.search-kbd`, `.kanban-count` and `.scope-pill`. Sizes
   are resolved through `var()` (custom properties on the same rule first,
   then `:root`, then the fallback) and constant `calc()` arithmetic, so
   `--x: 9px; font-size: var(--x)` and `calc(9px + 0px)` both count as 9px.
3. **VS-ICON-01** — no raw Unicode icon glyphs (`⚠ ✕ ＋ ✓ ○`) used as UI
   icons in `app/src/**/*.tsx` (JSX text, labels, `aria-label`, icon
   literals), and no pseudo-element glyphs (`content: '✓'` / `'!'`) in
   `app/src/styles.css`. Use the shared inline SVG `<Icon>` instead. Code
   comments and inline prose punctuation such as `首页＋商品页＋CSS` are fine.
4. **VS-COPY-01** — no English `.eyebrow` kickers and no internal ticket or
   gate IDs or signed work-item / spec codes (`G1`, `P1-B`, `P2-10`, `N3`,
   `VS-GOV-01`, …) in visible zh-CN UI. Only the acronyms `SKU`, `CSV`,
   `SEO`, `API`, `ZIP`, `JSON` and `Shopify` may stay in ASCII. Code
   comments and hidden technical attributes (`className`, `data-*`, `id`, …)
   are not checked.

Run the gate from `businesshub-studio/`:

```powershell
node scripts/ws1-visual-check.mjs            # per-check status + summary
node scripts/ws1-visual-check.mjs --verbose  # also lists every accounted exception
node scripts/ws1-visual-check.mjs --root <projectRoot>  # scan another copy (e.g. a temp fixture)
```

- Exit `0` = no violations, `1` = violations (each with `file:line`, selector
  or context, match, rule ID and fix), `2` = setup error.
- It needs only Node and the existing `app/node_modules/typescript`. It never
  reads the ignored `artifacts/` directories.
- The pre-existing sub-12px Console sizes on `e496ef33` are frozen in the
  script's `TYPE_BASELINE` ledger by exact selector, value and count. Never
  add entries to make new code pass; fix the size instead. When you raise a
  ledgered size, delete its entry.
- Wiring this gate into `npm run check` or CI needs Role 1 + Role 2 sign-off
  (WS1 slice plan O-3). Until then, run it by hand.

### VS-GOV-02 — six-view screenshot protocol

Any visual token or component change is checked across all 6 Console views
at `1440×900` and `390×844` (12 PNGs) with `app/e2e/ws1-screens.spec.ts`.
`WS1_SCREENS_DIR` must be an absolute path **outside** the committed tree;
without it the spec is skipped.

From `businesshub-studio/app/` in PowerShell (after `npm ci` in `app/` and
`server/`):

```powershell
$env:WS1_SCREENS_DIR = "$env:TEMP\ws1-screens-$(Get-Date -Format yyyyMMdd-HHmmss)"
npm run test:e2e -- e2e/ws1-screens.spec.ts
Remove-Item Env:WS1_SCREENS_DIR
```

`npm run test:e2e` first runs `npm --prefix ../server run build` and then
Playwright, whose config starts the API from `../server/dist/index.js`. That
build step is what makes the command work on a fresh checkout: a bare
`npx playwright test` skips it and fails while `server/dist/` does not exist.
The 12 PNGs land in `WS1_SCREENS_DIR`; never commit them.

| # | View | Outputs |
|---|---|---|
| 01 | Overview / 总览 | `01-overview-1440x900.png`, `01-overview-390x844.png` |
| 02 | Products / 商品 | `02-products-1440x900.png`, `02-products-390x844.png` |
| 03 | Site Builder / 站点生成 | `03-builder-1440x900.png`, `03-builder-390x844.png` |
| 04 | Automations / 运营自动化 | `04-automations-1440x900.png`, `04-automations-390x844.png` |
| 05 | Tasks / 任务 | `05-tasks-1440x900.png`, `05-tasks-390x844.png` |
| 06 | Cloud Workbench / 云端与 AI | `06-cloud-1440x900.png`, `06-cloud-390x844.png` |

Compare the 12 captures for consistent surface colour, radius, button height
and Chinese copy tone. Never commit the PNGs.

The full E2E and unit suites, the 12 captures and the combined cross-review
run in the separate combined Slice 20 gate, not in individual slices.
