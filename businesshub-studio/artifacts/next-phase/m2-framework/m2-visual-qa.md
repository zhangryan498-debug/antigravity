# M2-S10 Visual & Chinese Copy QA Sign-Off Report

- **Slice:** `M2-S10` (Track A — final M2 visual & Chinese copy QA)
- **Audit Target (Frozen M2-S9 Head):** `8bea7db87aea1f475791e8245cd76b5c8f4a6583` (`origin/m2/s9-e2e-coverage`, draft PR #77)
- **QA Branch & Worktree:** `m2/s10-visual-qa` (`D:\work\antigravity\businesshub-studio\.worktrees\art-m2-s10`)
- **Governance Plan:** `businesshub-studio/artifacts/next-phase/m2-framework/addendum-a1/a1-converged.md` (L143, L156)
- **Canonical Reference Specs (`e84233816b94df75957f47919de09f838a61f59f` / `origin/main` `2ec53e589168fb26ab242257510c98c97ef9434f`):**
  - `businesshub-studio/artifacts/next-phase/m2-framework/m2-ui-copy-spec.md` — SHA-256 `0F3DA2C4BB1BB479573C260692438712B0AFE4BE60699DA53873327321F041E9` (blob `c56c2cece34ed5598158df08b372eb6417977fc2`)
  - `businesshub-studio/docs/ui-design-system.md` — SHA-256 `BB4345DD282E5F4570882FCC6202D91B49F3E514C47C6E99E7BCEB09891B44E3` (blob `9f80af8e85f68bb1d289f422c8468344b4377cbf`)
- **Evidence Root (Stored Outside Committed Diff):** `D:\work\antigravity\businesshub-studio\artifacts\next-phase\m2-slices\m2-s10-evidence\`
- **Art Director Overall Verdict:** **`DEFECTS FOUND — BLOCKED ON REMEDIATION`** (`6` open blocking defects: `3` mobile `390×844` target-size CSS defects + `3` canonical copy/surface parity defects; `6` non-blocking drifts/polish observations). Per M2-S10 strict fence, **zero** application, style, test, or spec files were edited; all defects are returned concretely below for frontend remediation prior to M2 final sign-off.

---

## 1. Assistant Subwork Acceptance Summary

Both Art-line assistant slices were dispatched in dedicated threads, verified directly against source files, CSS rules, rendered PNGs, and SHA-256 digests, and **ACCEPTED (`APPROVED`)** by Art Director prior to Role 2 submission:

| Assistant | Scope Delivered | Primary Artifact(s) & SHA-256 | Art Director Acceptance |
|---|---|---|---|
| **Copy Assistant** | Line-by-line `zh-CN` copy parity audit across all 7 UI files (`SiteDirectoryPanel.tsx`, `SiteAssortmentPanel.tsx`, `p14ErrorCopy.ts`, `cloudFeatures.tsx`, `features.tsx`, `App.tsx`, `memberForm.ts`), 9/9 required error codes (+2 bonus S1 codes & fallbacks), forbidden-wording checks, and M2-S8 / M2-S8b carried-forward audits | `m2-s10-evidence/copy-parity-inventory.md` (`40,364` B, `229` lines, SHA-256 `3A01E13A6AA15E1EF43DCFE09C02956FD122A27AE9F53EF3399CE6D2D2B0FCA5`) | **APPROVED** (spot-checked directly against `.worktrees/art-m2-s10` source lines; refined `linkedSiteId` finding to distinguish Overview `SiteOverviewSummary` working jump from Tasks board gap) |
| **Image Assistant** | Rendered `1440×900` desktop (`17` PNGs) + `390×844` narrow mobile (`17` PNGs) screenshots (`34` PNGs total, Chromium forced `sRGB`, `1×`, lossless PNG `> 10 KB`), automated DOM/overflow/contrast/target-size/reduced-motion/focus-trap/raw-hex metrics, desktop vs mobile (fine & coarse pointer) control audits, verified `0` leftover capture servers/ports | `m2-s10-evidence/SHA256SUMS.txt` (`5,970` B, `52` hashed files, SHA-256 `C8D6EBB7288A22EF75A17FC43B9714FFEE423717F62C511914934CA4E20DE3F4`); `visual-qa-metrics.json` (SHA-256 `D78F41491D6CBA89371421EA9ECE97320E4239AF07C6033A962B0292D0784B53`); `visual-qa-metrics-r2.json` (SHA-256 `358C119D1ABCE963FFA73A04C868718EAD812E1A252E5E877BCA33304A2E95F2`) | **APPROVED** (visually inspected rendered desktop & mobile PNGs directly; verified CSS root causes in `app/src/styles.css:2666-2698`, boundary-contrast selector breakdown, and `0` listening sockets on ports `43178`/`43180`) |

---

## 2. Executive Verification Matrix (A1 L143 & L156)

| Check Area | Target Requirement | Measured Result | Verdict |
|---|---|---|---|
| **390px Horizontal Overflow** | `scrollWidth <= innerWidth` (`<= 390`) on every narrow state | `0` failures across all `17` mobile captures (`scrollWidth = innerWidth = 390` everywhere) | **PASS** |
| **WCAG AA Text Contrast** | `>= 4.5:1` normal text, `>= 3.0:1` large text & essential UI | `0` text-contrast failures; minimum enabled text contrast = **`5.21:1`** (directory) / **`5.98:1`** (dialogs). (`119` automated boundary observations are `1px` subtle `.button-secondary` borders `var(--line)` on `#FFFFFF` where text contrast `>= 5.21:1` — non-blocking) | **PASS** |
| **WS1 Tokens & Raw Hex** | Zero new raw hex colors outside `:root` tokens; icon + text badges | **`0`** added raw hex colors across all 5 scoped files vs `7e9dfbb`; `20/20` status badges pair `Icon.tsx` `12×12` icons + `zh-CN` labels + WS1 semantic classes | **PASS** |
| **Reduced Motion** | `prefers-reduced-motion: reduce` collapses animations/transitions | **`0`** failures across `1,078` Round 1 + all Round 2 observations | **PASS** |
| **Keyboard Focus & Dialog Trap** | Tab order; dirty-switch focus trap + `Esc` closes & restores opener | **PASS** at both `1440×900` (`focus-trap.json`) and `390×844` (`visual-qa-metrics-r2.json`): `6` `Tab` & `6` `Shift+Tab` presses stayed inside dialog; `Esc` closed and restored focus to triggering `切换站点` button | **PASS** |
| **Interactive Target Sizes** | Desktop `>= 32px` (icon) / `>= 36px` (text); Mobile `>= 44×44px` (`ui-design-system.md` §5.5 L393, §8.5 L574) | Desktop **PASS** (`>= 36px`). Mobile `390×844` **FAIL** on **`8` controls across `3` CSS groups**: `25 px` site form inputs (`DEF-VIS-01`), `23 px` role-row select (`DEF-VIS-02`), `40 px` cloud role-grid inputs/selects (`DEF-VIS-03`) — reproduced on both fine & coarse pointers | **FAIL (`3` blocking defects)** |
| **9 Required Error Codes (+2 S1 Bonus)** | What happened + preservation, why, next action; zero raw leaks | **`11/11` + network/generic fallback EXACT** in `app/src/p14ErrorCopy.ts:249-327`; `SITE_LIMIT_EXCEEDED` visually verified in `mobile390-site-cap-error.png` & `desktop-site-cap-error.png` | **PASS** |
| **Forbidden Wording Guard** | `0` `6 MB` inbound cap, `0` obsolete storage pending note, `0` M2 physical delete | **`0`** violations (`6 MB`: `0`; obsolete budget note: `0`; `features.tsx:979, 2232` `禁止物理删除` confirmed as master-catalog product guard, not M2 sites) | **PASS** |
| **Chinese Copy & Surface Parity** | Canonical `e842338` `m2-ui-copy-spec.md` parity across all M2 surfaces | Core badges (`20/20`), reasons (`7/7`), dialogs (`5/5`), assortment, permissions (`6/6`), anti-lockout, and carried-forward M2-S8/M2-S8b **PASS**. **`3` blocking copy/surface defects** found (`DEF-COPY-01`, `DEF-COPY-02`, `DEF-COPY-03`) | **FAIL (`3` blocking defects)** |
| **Cleanup & Secrets Hygiene** | `0` leftover capture servers; `0` secrets/tokens/private URLs | `0` listening sockets on `43178`/`43180`, `0` capture processes, `0` secrets/tokens/private URLs across all JSON logs, inventory, and screenshots | **PASS** |

---

## 3. Rendered Visual & Feature Coverage Audit (Desktop `1440×900` & Mobile `390×844`)

All `17` rendered scenarios (`34` PNGs) were captured against the live built app on `8bea7db87aea1f475791e8245cd76b5c8f4a6583` using synthetic QA fixtures:

1. **Site Role Grants (Read-Only vs Editable vs Revoked):**
   - Rendered in `desktop-role-grants.png`, `mobile390-role-grants.png`, `desktop-member-site-access.png`, `mobile390-member-site-access.png`, `desktop-member-after-revoke.png`, `mobile390-member-after-revoke.png`, `desktop-member-source-denied.png`, `mobile390-member-source-denied.png`.
   - Verified restricted member (`viewer`) sees `只读` chip on `default-site` & `S9 Alpha` (only `切换站点` enabled), full edit actions on granted `S9 Bravo` (`切换站点` + `编辑站点信息`), read-only banner (`单站选品当前为只读`) in assortment, uniform non-disclosure after revocation (`desktop-member-after-revoke.png`), and `tenant:manage` denial on merchant source (`desktop-member-source-denied.png`).
   - Verified `SITE_ROLE_BOUNDARY_COPY` (`4/4` boundary/anti-lockout sentences) and `6/6` site permissions (`memberForm.ts:121-128`, `cloudFeatures.tsx:208-212`) match canonical spec verbatim.
   - *Visual defects found:* `DEF-VIS-02` (`23 px` role-row select at 390px), `DEF-VIS-03` (`40 px` cloud role-grid controls at 390px).
   - *Capture viewport note (`NB-05`):* `mobile390-role-grants.png` captured the scrolled audit-log portion of the Cloud tab while automated DOM metrics (`visual-qa-metrics.json` & `visual-qa-metrics-r2.json`) measured `[data-testid="site-role-panel"]` directly.
2. **Listing Reasons & Status Badges (Unlisted / Listed / Auto-Delisted / Manual Hold / Relist Required):**
   - Rendered in `desktop-directory-unlisted-listed.png`, `mobile390-directory-unlisted-listed.png`, `desktop-directory-auto-delisted.png`, `mobile390-directory-auto-delisted.png`, `desktop-directory-manual-delisted.png`, `mobile390-directory-manual-delisted.png`, `desktop-directory-relist-required.png`, `mobile390-directory-relist-required.png`.
   - Verified all `20/20` `SITE_BADGES` (`SiteDirectoryPanel.tsx:89-135`) and `7/7` `LISTING_REASON_SENTENCES` (`L138-146`) match canonical `m2-ui-copy-spec.md` & `docs/ui-design-system.md` §8.2 verbatim with `Icon.tsx` icons, WS1 tokens, and `>= 5.21:1` text contrast.
   - Verified `已手动暂停收录` (`MANUAL_HOLD`) excludes the held site from manifest export (`sites-index.json`).
3. **Merchant Source Provenance & Manager-Only File Replacement + Manifest Export:**
   - Rendered in `desktop-merchant-provenance.png`, `mobile390-merchant-provenance.png`, `desktop-source-confirmation.png`, `mobile390-source-confirmation.png`, `desktop-member-source-denied.png`, `mobile390-member-source-denied.png`.
   - Manifest export copy (`导出站点清单（sites-index.json）`, scope statement, empty result, success toast) matches canonical spec **EXACT** (`SiteDirectoryPanel.tsx:982-988`).
   - *Copy/surface defects found:* `DEF-COPY-01` (listing-source CTA/provenance/confirm modal wording drift vs canonical `e842338`) and `DEF-COPY-03` (missing §3.4 empty/veto-no-match/BusyLabel/retry states).
4. **Product Assortment Flags (`assigned` / `published` / `excluded`, `featured`) & Keyboard Ordering:**
   - Rendered in `desktop-assortment-assigned.png`, `mobile390-assortment-assigned.png`, `desktop-assortment-published.png`, `mobile390-assortment-published.png`, `desktop-assortment-featured-excluded.png`, `mobile390-assortment-featured-excluded.png`.
   - Verified `ASSORTMENT_COPY` (`SiteAssortmentPanel.tsx:28-57`) matches canonical §1.5/§1.7/§3.3 **EXACT**, keyboard move up/down buttons (`上移`/`下移`) are in Tab order, and `已分配`, `已标注展示`, `已排除`, `主推` badges render cleanly with icons + WS1 tokens.
5. **Confirmation Dialogs (Dirty Switch, Manual Hold, Re-list Confirmation):**
   - Rendered in `desktop-dirty-switch.png`, `mobile390-dirty-switch.png`, `desktop-manual-hold-confirmation.png`, `mobile390-manual-hold-confirmation.png`, `desktop-relist-confirmation.png`, `mobile390-relist-confirmation.png`.
   - Verified `5/5` `SITE_DIALOG_COPY` modals (`SiteDirectoryPanel.tsx:390-425`) match canonical §3.7 verbatim; dirty-switch `Save/Discard/Cancel` (`保存并切换` / `放弃更改并切换` / `取消`) traps `Tab` & `Shift+Tab` inside the modal and restores focus to triggering `切换站点` on `Escape` at both `1440×900` and `390×844`.
6. **50-Site Cap & All 9 Specified Error States:**
   - Rendered `SITE_LIMIT_EXCEEDED` in `desktop-site-cap-error.png` and `mobile390-site-cap-error.png` showing exact canonical 3-part copy (`站点创建、恢复或导入未完成且现有数据已保留，本次操作将使租户的非归档站点超过 50 个。请先归档闲置站点释放名额，或复用现有站点后再试。`).
   - Verified all 9 required error codes (`SLUG_DUPLICATE`, `SITE_NOT_FOUND`, `PERMISSION_DENIED`, `VERSION_CONFLICT`, `IDEMPOTENCY_KEY_CONFLICT`, `STORAGE_BUDGET_EXCEEDED`, `SITE_LIMIT_EXCEEDED`, `VALIDATION_FAILED`, `REVOKE_CONFLICT`) plus bonus `SITE_ALREADY_LISTED` & `SITE_NOT_ELIGIBLE_FOR_LISTING` and fallbacks in `app/src/p14ErrorCopy.ts:249-327`: **100% EXACT** on (a) what happened + data preservation, (b) user-safe why, and (c) concrete next action.
   - *Visual defect found in cap modal:* `DEF-VIS-01` (`25 px` tall `<input>` fields in `mobile390-site-cap-error.png`).

---

## 4. Carried-Forward M2-S8 & M2-S8b Copy Audits

1. **M2-S8 `BUILDER_SITE_UNRESOLVED_COPY` — `PASS (Non-blocking equivalent)`**
   - **Location:** `app/src/features.tsx:2749-2752` (shifted from earlier line citation `2743-2746`), rendered at `app/src/features.tsx:4006-4022`.
   - **Verbatim code:** `title: "正在载入所选站点"`, `body: "所选站点的草稿尚未同步到本机，载入完成前不能编辑或发布。"`, guarded by `if (unresolved && !cloudDenied)` (checked behind `!cloudDenied` so non-disclosure takes precedence at `L4024`), rendered inside `<section className="card" role="status" data-testid="builder-cloud-unresolved">` with `{CLOUD_SITE_DENIED_COPY.refresh}`.
   - **Assessment:** Clean Simplified Chinese, matches canonical terminology (`所选站点`, `草稿`, `发布`), zero `siteId` leak.
2. **M2-S8b Cloud-Wiring UI Copy — `PASS (Non-blocking equivalent)`**
   - **Locations:** `app/src/App.tsx:236, 264, 1127, 1185, 1286, 1304-1307, 1322-1335, 1374-1393`.
   - **Observed behavior:** Cloud visibility & hydration errors (`L236, L264, L1127`) route strictly through `formatSiteError("SITE_NOT_FOUND")` / `formatSiteError(err)` with zero `siteId` or raw error leaks. Snapshot creation (`L1304-1305`) and restore (`L1333-1334`) intentionally reuse approved toasts (`已创建本地版本 #...，未发布到公网` and `已恢复并生成本地版本 #...，历史快照完整保留`).
   - **Minor non-blocking notes (`NB-03`):** Comments at `L1304`/`L1333` cite pre-shift lines `1217`/`1260` (now `L1231`/`L1274`), and `本地版本` / `未发布到公网` phrasing is retained even when `serverRelease` is present.

---

## 5. Explicit Defect Tally

### 5.1 Open Blocking Defects (`6` Total — Must Remediate Before M2 Sign-Off)

| ID | Category | Location (`file:line`) & Evidence | Spec Violated | Measured / Observed Defect | Required Remediation |
|---|---|---|---|---|---|
| **`DEF-VIS-01`** | Visual / Mobile Target Size | `app/src/styles.css:2666-2674, 2697-2698`; `app/src/SiteDirectoryPanel.tsx`; `screenshots/mobile390-site-cap-error.png`; `visual-qa-metrics.json`, `visual-qa-metrics-r2.json` | `docs/ui-design-system.md` §5.5 L393 & §8.5 L574 (`窄屏/粗指针 >= 44×44px`) | `[data-testid="site-form-dialog"] form.m2-site-form input` (`站点名称`, `站点标识（slug）`) measures `550 × 36 px` on desktop (PASS) but drops to **`332 × 25 px`** at `390×844` (both fine & coarse pointers; computed `min-height: auto`, `padding: 1px 2px`). `@media (max-width: 800px), (pointer: coarse)` covers `.m2-field input` but omits `.m2-site-form input`. | Add `.m2-site-form input` to `@media (max-width: 800px), (pointer: coarse)` with `min-height: 44px` and proper vertical/horizontal padding (matching `.m2-field input`). |
| **`DEF-VIS-02`** | Visual / Mobile Target Size | `app/src/styles.css:2666-2674`; `app/src/cloudFeatures.tsx`; `visual-qa-metrics.json`, `visual-qa-metrics-r2.json` | `docs/ui-design-system.md` §5.5 L393 & §8.5 L574 (`窄屏/粗指针 >= 44×44px`) | `[data-testid^="site-role-row-"] .suggestion-actions select` measures `614.36 × 36 px` on desktop (PASS) but drops to **`282 × 23 px`** at `390×844` (both fine & coarse pointers; computed `min-height: auto`, `padding: 0px`). | Add `min-height: 44px` and readable padding inside `@media (max-width: 800px), (pointer: coarse)` for `[data-testid^="site-role-row-"] select` / `.suggestion-actions select`. |
| **`DEF-VIS-03`** | Visual / Mobile Target Size | `app/src/styles.css`; `app/src/cloudFeatures.tsx`; `visual-qa-metrics.json`, `visual-qa-metrics-r2.json` | `docs/ui-design-system.md` §5.5 L393 & §8.5 L574 (`窄屏/粗指针 >= 44×44px`) | `[data-testid="site-role-panel"] .cloud-form-grid input` & `select` (`5` controls: `选择站点`, `搜索成员`, `按角色筛选`, grant member ID input, `授予的站点角色`) measure `37–37.5 px` on desktop (PASS) but stay at **`356 × 40 px`** at `390×844` (both fine & coarse pointers; `min-height: 40px`, `4 px` below the `44 px` floor). | Raise `.cloud-form-grid input, .cloud-form-grid select` inside `@media (max-width: 800px), (pointer: coarse)` to `min-height: 44px`. |
| **`DEF-COPY-01`** | Copy / Canonical Spec Parity | `app/src/SiteDirectoryPanel.tsx:994-995, 1599-1607`; `app/src/features.tsx:6964, 6986-6988`; `screenshots/desktop-directory-unlisted-listed.png`, `screenshots/desktop-source-confirmation.png`; `copy-parity-inventory.md` | `m2-ui-copy-spec.md` (`e842338`) §1.7, §3.4 (L309), §3.7 #6; `docs/ui-design-system.md` §8.1 L504, §8.3 L550 | Uses `替换收录来源文件（JSON）`, `` `收录来源文件：${name} · ${at}` `` (omits `v{revision}`, `{updatedBy}`, `（UTC）`), and confirm dialog `确认替换收录来源文件` / `确认替换` (leftover base-S1 `Copy gap` comments at `L989, 1598`) instead of canonical `上传并替换数据源`, `数据源版本 v{revision} · 更新人 {updatedBy} · 更新时间（UTC）{updatedAt}`, and `确认替换商户收录数据源`. | Align CTA, provenance bar (including revision, actor, UTC label), and confirmation modal copy verbatim to canonical `e842338` `m2-ui-copy-spec.md` §1.7 / §3.4 / §3.7 #6. |
| **`DEF-COPY-02`** | Copy / Non-Disclosure & Terminology | `app/src/cloudFeatures.tsx:1065, 1086, 1093`; `copy-parity-inventory.md` | `m2-ui-copy-spec.md` (`e842338`) §1.1 (L43), §4 (L408) | Interpolates raw internal `${DEFAULT_SITE_ID}` (`"site-default"`) directly into user-facing `window.confirm` (`L1065`), `onToast` (`L1086`), and 409 conflict banner (`L1093`: `云端站点 site-default`) instead of canonical `默认站点`. | Replace `${DEFAULT_SITE_ID}` in user-facing strings at `cloudFeatures.tsx:1065, 1086, 1093` with canonical `默认站点`. |
| **`DEF-COPY-03`** | Copy / Missing Canonical States & Cross-View Labels | `app/src/features.tsx:5258, 5665-5678, 6957-6989`; `app/src/App.tsx:2023-2053`; `copy-parity-inventory.md` | `m2-ui-copy-spec.md` (`e842338`) §3.4, §3.5/Cross-View; `a1-converged.md` L147, L153 | (1) Surface 4 (`features.tsx:6957-6989`) omits canonical §3.4 empty (`尚未上传收录数据源`), veto no-match (`未找到匹配的禁收记录`), `BusyLabel` (`校验并替换中…`), and retry (`数据源加载或提交失败`) states. (2) Tasks board view (`features.tsx:5665-5678`, `App.tsx:2043-2049`) jumps via `前往门面工坊 →` without `linkedSiteId` targeting or canonical `前往关联站点` (whereas Overview `SiteOverviewSummary` at `features.tsx:7321-7345` does implement `linkedSiteId` jump with `前往站点`); Automations (`Flows`, `features.tsx:5258`, `App.tsx:2023-2035`) omits canonical `覆盖 {count} 个启用站点`. | Add §3.4 merchant-source feedback states (`features.tsx:6957-6989`), wire `linkedSiteId` jump (`前往关联站点`) in Tasks view, and render `覆盖 {count} 个启用站点` in Automations. |

### 5.2 Non-Blocking Drifts & Polish Observations (`6` Items)

1. **`NB-01` (Role-Grants Filter Empty State Description Omission):** `app/src/cloudFeatures.tsx:522-534` renders `未找到匹配成员` + `清空筛选条件`, omitting §3.6 (`L351`) description sentence `当前搜索或角色筛选下没有成员记录，请调整条件后查看。`. (No-grants empty state at `L505-520` is exact.)
2. **`NB-02` (Inline Site Switcher vs Standalone Surface 2):** Site switching is wired inline inside `SiteDirectoryPanel` (`切换站点` + `dirtySwitch` modal + `BUILDER_SITE_UNRESOLVED_COPY`) rather than a standalone Surface 2 dropdown with §3.2 search/loading/retry states (`App.tsx:179`, `features.tsx:6349-7000`). Flagged for Role 2 / Role 1 scope confirmation (no user-blocking breakage in current inline flow).
3. **`NB-03` (M2-S8b Toast Reuse & Comment Line Drift):** `app/src/App.tsx:1304-1305, 1333-1334` retain `本地版本` / `未发布到公网` toasts even when `serverRelease` is passed, and comments cite old line numbers `1217`/`1260` (now `L1231`/`L1274`).
4. **`NB-04` (Legacy Tenant RBAC / AI Workbench English Parentheticals & `独立站` Term):** `app/src/cloudFeatures.tsx:86-112, 1181, 2259, 2265, 2268, 2681, 2735, 3102` retain pre-M2 English parentheticals (`内容编辑 (Editor)`), technical labels (`Auto`/`GPT`/`Claude`, `Shopify Admin Token`, `Trace:`), and `独立站`. M2 `SITE_ROLE_LABELS` (`memberForm.ts:101-107`) has `0` English.
5. **`NB-05` (Desktop Checkbox Wrapping & Mobile Role-Grants Scroll Frame):** On desktop (`desktop-directory-unlisted-listed.png`, `desktop-assortment-featured-excluded.png`), `显示已归档站点` wraps across 3 narrow lines (`显示已/归档站/点`) and `主推` wraps across 2 lines (`主/推`) — adding `white-space: nowrap` improves visual polish. In addition, `mobile390-role-grants.png` captured the scrolled audit-log section of the Cloud tab while DOM metrics directly verified `[data-testid="site-role-panel"]`.
6. **`NB-06` (Automated Button Border Contrast Screen):** `119` automated `boundary` observations in `visual-qa-metrics.json` flagged `1px` subtle borders (`var(--line)` on `var(--surface)`, ratio `1.36:1–1.46:1`) on `.button-secondary`, `.m2-button-danger`, `.m2-button-ghost`, `.m2-icon-button`, and `[data-testid="site-manifest-export"]`. All button labels/icons pass AA text contrast (`>= 5.21:1`) and carry clear hover/focus rings (`color.focus` / `var(--indigo)`), so these are non-blocking decorative border tokens under WS1.

---

## 6. Evidence Inventory & SHA-256 Index (Stored Outside Committed Diff)

All rendered screenshots and raw verification logs reside outside the committed diff at:
`D:\work\antigravity\businesshub-studio\artifacts\next-phase\m2-slices\m2-s10-evidence\`

### 6.1 Primary Verification Logs & Manifests

| File (Relative to `m2-s10-evidence\`) | Bytes | SHA-256 |
|---|---:|---|
| `copy-parity-inventory.md` | 40,364 | `3A01E13A6AA15E1EF43DCFE09C02956FD122A27AE9F53EF3399CE6D2D2B0FCA5` |
| `SHA256SUMS.txt` (52 visual PNG & JSON entries) | 5,970 | `C8D6EBB7288A22EF75A17FC43B9714FFEE423717F62C511914934CA4E20DE3F4` |
| `visual-qa-metrics.json` (Round 1 consolidated metrics) | 1,006,861 | `D78F41491D6CBA89371421EA9ECE97320E4239AF07C6033A962B0292D0784B53` |
| `visual-qa-metrics-r2.json` (Round 2 manual-hold, mobile focus-trap, target audit, cleanup) | 167,067 | `358C119D1ABCE963FFA73A04C868718EAD812E1A252E5E877BCA33304A2E95F2` |
| `focus-trap.json` (Desktop dirty-switch focus-trap trace) | 2,453 | `A4CAA1EA083EE50264E5549E792A7AB3F43185E14D85CC188473B30FB8A25467` |

*(15 per-capture JSON metric files `capture-*.json` are also indexed with exact SHA-256 digests in `SHA256SUMS.txt`.)*

### 6.2 Rendered Screenshots (`34` PNGs: `17` Desktop `1440×900` + `17` Mobile `390×844`, `sRGB`, `1×`)

| Scenario | Desktop (`1440×900`) SHA-256 | Mobile (`390×844`) SHA-256 |
|---|---|---|
| `assortment-assigned` | `58d31fbde0efd5f23b485183a56ca22872b63cf0981beffb087b8b363d818835` | `dedf5b4c705ef238274d0e33a0dbd502070bcbd5e1d57d8ffc4ff069d31cefad` |
| `assortment-featured-excluded` | `0f9e924f32dd36ada506b75c09ab59d0fa565dc41d2ed99d4f2ab4d5a47e78ad` | `870019fca28e5e1d4824812704b31b25520a3020f1e1a06c8c0cf4b399973247` |
| `assortment-published` | `14377954ff1ef9d96a9775c354180526c22906de586658746b0a078c5492daac` | `0577f8480392338ce30366132b3a6f311dd0700fc463a7a32fd319ea5701e71c` |
| `directory-auto-delisted` | `c2610c4f2db1be2440535ea2a590b280dbbc6e40da4141453fb5b91fe40aafcc` | `faa606e39ba35af6e09ae3e7e48afc61f9a1dc7d9ba5d7059fcf6ca6f3702701` |
| `directory-manual-delisted` | `1e1812c1e4bda0e8714738d9bc0563b9e6b1aa92b4da766820423a2d26b084e5` | `4b555b9859d0919b611ad92823955705b1d1aab0b83b6d61eb3276359f68232c` |
| `directory-relist-required` | `092e12ab65c1c0c4a54bf75d7bc2358066ae3c2baa0ada50ad17a00836735d90` | `f1f036182f79b19d2081c1c799873020fc8bf058450bb9f7466ffaae0cc39e8a` |
| `directory-unlisted-listed` | `da8226a642e8352dfda7cd2b983dd136fa7067076213af792f9d885011106a83` | `b7b40309b8897ddc41d54721bc5b08f68b8b5ea433abbe2ce6efb8e7a5e526aa` |
| `dirty-switch` | `3c095b495eb0ffd5c524a7a298033796a5357ceef23337e69477b6a363b1b14e` | `3ce103c7b81410275a3899739c20545d161527c4f58b8458b97779db2884d046` |
| `manual-hold-confirmation` | `dbf872382e08ab01b021820c3382325492c70ca0e53bcbb9fcc8f7dd467b85a1` | `8a0bf4dc2102e96d18128edd276c67ffc62d2709d0a3281c8af34a2d6031c6b9` |
| `member-after-revoke` | `8593650214810c3a670357f5045ad0882ba09c1a7e718516aa9fc317594d8c32` | `c4d27fe1259ac15bdacaf60ba1063273c3eab21c0ee2339443be5baa73af6113` |
| `member-site-access` | `1486a099db286d1d2178bb55d36e0964bc635b4b7c3f7aa98c0dfe6c20d4d56f` | `115db8b7ecbd487960e040de0e07642430d7ef8eae8f1849ec8c6b6d91569dd9` |
| `member-source-denied` | `b08f8eeffa0dc4c30ed0907a5c72266214dc8b03f730a7ad0f94acc06f7a3ba5` | `115db8b7ecbd487960e040de0e07642430d7ef8eae8f1849ec8c6b6d91569dd9` |
| `merchant-provenance` | `c2610c4f2db1be2440535ea2a590b280dbbc6e40da4141453fb5b91fe40aafcc` | `61baf9b2ec1796e39f43dde6aecb030262690da40d6076e590d2ec34b1548966` |
| `relist-confirmation` | `ffd92315b4ec2d401a557c5104df8b6cf4c559ad98a3215d0080a792045e7438` | `9f9989e09237946d55ab02e24d8496267727fc7959e643e3561c8f76f71c03ef` |
| `role-grants` | `111dab9af9db4924e5647229b44275111b14763c9e634ca69abd1800f1819935` | `6ac9640427ca31ba1d029e62d95065bdf3e40f7ca2199f70b81e832f002cfca4` |
| `site-cap-error` | `231883e8848720494d82836aa5049712a4102cbe863919cc915101f6cb6f3403` | `950182fc09105c915827e4ca8ee549a2afa9a28c22d6e193a26d0c546b7fbce5` |
| `source-confirmation` | `a3167c78cdb9e4460f03102c2a17a852a4e59bf66cecd5417a87f637d442c4b4` | `16cfb052c1176c5a83453247ffdccd30aa66c4200c1e84d2816580bbe39fcb1f` |

---

## 7. Sign-Off Gate & Next Action

- **Sign-Off Status:** **HOLD / DEFECTS RETURNED** — `6` open blocking defects (`DEF-VIS-01` through `DEF-VIS-03`, `DEF-COPY-01` through `DEF-COPY-03`) prevent zero-defect sign-off on `8bea7db87aea1f475791e8245cd76b5c8f4a6583`.
- **Next Action:** Route `DEF-VIS-01`–`DEF-VIS-03` (mobile `44px` target rules in `app/src/styles.css`) and `DEF-COPY-01`–`DEF-COPY-03` (canonical `e842338` listing-source copy, `DEFAULT_SITE_ID` replacement, §3.4 states & cross-view copy) for frontend remediation, then re-run M2-S10 rendered verification on the fixed revision for clean zero-defect sign-off.
