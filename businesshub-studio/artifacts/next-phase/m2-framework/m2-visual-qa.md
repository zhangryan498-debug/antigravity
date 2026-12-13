# M2-S10 Round 3 Visual & Chinese Copy QA Sign-Off Report

- **Slice:** `M2-S10` Round 3 (Track A — A1 L143/L156 visual & Chinese-copy QA zero-defect sign-off gate)
- **Audit Target (Frozen Accepted M2-S10b Head):** `d8980021982d639f8a035d2f81ad8e45494169cf` (`origin/m2/s10b-listing-task-copy`, Draft PR #85, CI run `49127900051` completed/success; Role 2 r2 `9273C444`, Role 1 r2 `82D3D423`, Role 2 confirm `76E976D6`, all RO APPROVED)
- **QA Branch & Worktree:** `m2/s10-visual-qa-r3` (`D:\work\antigravity\businesshub-studio\.worktrees\art-m2-s10-r3`, `0` merge commits from `d8980021982d639f8a035d2f81ad8e45494169cf`)
- **Governance Plan:** `businesshub-studio/artifacts/next-phase/m2-framework/addendum-a1/a1-converged.md` (L143, L156)
- **Canonical Reference Specs Verified on `d8980021982d639f8a035d2f81ad8e45494169cf` (Unchanged from `e84233816b94df75957f47919de09f838a61f59f`):**
  - `businesshub-studio/artifacts/next-phase/m2-framework/m2-ui-copy-spec.md` — git blob `c56c2cece34ed5598158df08b372eb6417977fc2`, raw SHA-256 `A8A95C627BA8AF4872081A6ABCE9129F457934BB7B5CE3D7F92969EDDFB1AB2C`, LF SHA-256 `0F3DA2C4BB1BB479573C260692438712B0AFE4BE60699DA53873327321F041E9`
  - `businesshub-studio/docs/ui-design-system.md` — git blob `9f80af8e85f68bb1d289f422c8468344b4377cbf`, raw SHA-256 `BB4345DD282E5F4570882FCC6202D91B49F3E514C47C6E99E7BCEB09891B44E3`, LF SHA-256 `8631671DD646C8F3C105627BCDFBCA22064455D9D3BEFD7DBA679F72D4F3E74E`
- **Evidence Root (Stored Outside Committed Diff):** `D:\work\antigravity\businesshub-studio\artifacts\next-phase\m2-slices\m2-s10-evidence-r3\` (`43` archived files: `40` fresh PNGs + `3` verification logs, `100%` verified by `SHA256SUMS.txt` SHA-256 `09B4A90D5686CE3E718B9BFECA9BCA4CB1946F4C3E0ADB2AFAC24A1B0A063EF5`, `BAD=0`, `UNLISTED=0`; prior archives `m2-s10-evidence/`, `m2-s10-evidence-r2/`, prior worktrees `.worktrees/art-m2-s10`, `.worktrees/art-m2-s10-r2`, `.worktrees/frontend-m2-s10b`, Draft PRs #78/#84/#85, and all prior sealed review receipts left untouched)
- **Art Director Overall Verdict:** **`APPROVED — ZERO OPEN BLOCKING DEFECTS (7/7 PRIOR DEFECTS CLOSED: DEF-VIS-01..03 + DEF-COPY-01..04) — READY FOR A1 L156 ZERO-DEFECT SIGN-OFF`**
  - **Visual, Accessibility, Focus-Trap & Framing QA (`DEF-VIS-01`–`DEF-VIS-03`, `40/40` PNGs, `0` duplicates, `0` overflow, `0` contrast failures, `0` added raw hex, `0` reduced-motion failures, `6/6` focus traps, `3/3` distinct framing shots):** **PASS (`0` open blocking defects)**.
  - **Canonical `zh-CN` Copy Parity & `DEF-COPY-04` Closure (`DEF-COPY-01`–`DEF-COPY-04`, `11/11` error codes + `4/4` specialized/fallback, `20/20` badges, `7/7` reasons, `6/6` modals, `5/5` roles, `6/6` permissions, forbidden-word guards, rendered Tasks & Overview UI):** **PASS (`0` open blocking defects)**.
  - **Strict Fence:** Zero application, style, test, or spec files were edited; this commit modifies ONLY `businesshub-studio/artifacts/next-phase/m2-framework/m2-visual-qa.md`.

---

## 1. Assistant Subwork Acceptance Summary

Both Art-line assistant slices were dispatched concurrently in dedicated threads (`thread: "new"`, omitting `group_id`), independently cross-checked by Art Director against `.worktrees/art-m2-s10-r3` (`d8980021982d639f8a035d2f81ad8e45494169cf`), `store.ts` / `styles.css` diffs, rendered PNGs, JSON metrics, and SHA-256 digests, and **explicitly ACCEPTED (`APPROVED`)** by Art Director prior to authoring this report and submitting to Role 2:

| Assistant | Scope Delivered | Primary Artifact(s) & SHA-256 | Art Director Acceptance |
|---|---|---|---|
| **Copy Assistant** | Full canonical `zh-CN` copy parity and `DEF-COPY-04` closure audit on `d8980021` across all `7` scoped UI files (`SiteDirectoryPanel.tsx`, `SiteAssortmentPanel.tsx`, `p14ErrorCopy.ts`, `memberForm.ts`, `cloudFeatures.tsx`, `features.tsx`, `App.tsx`), domain files (`store.ts`, `m2Sync.test.ts`, `model.ts`, `backup.ts`, `serverWorkspace.ts`, `siteReconciler.ts`, `cloudApproval.ts`), and non-M2 delta isolation (`CustomEndpointSettings.tsx`, `DefaultModelSettings.tsx`, `customEndpoint.ts`, `styles.css`); `0` open blocking copy defects (`DEF-COPY-01..04` all CLOSED) | `m2-s10-evidence-r3/copy-parity-inventory.md` (`19,730` B, `144` lines, UTF-8 no-BOM LF `cr=0`, SHA-256 `6E70E77C5DA0B231BC782233BDFCF6E02B5B8A31137A09D877CC0E65851CC3D9`) | **APPROVED** (directly verified `store.ts` `listingTaskTitle` / `applyListingTaskPlan` diff, canonical `m2-ui-copy-spec.md` blob & LF SHA-256, `0` raw `siteId` / `已下架` / `重新上架` in production listing-task paths, `NB-02` non-blocking alignment per Round 1/2 Role 2 precedent, and `0` secrets) |
| **Image Assistant** | Fresh Playwright capture on `d8980021` producing `40/40` valid PNGs (`20` desktop `1440×900` + `20` mobile `390×844`, `1×`, forced `sRGB`, lossless PNG `> 10 KB`, `0` duplicates), including `tasks-linked-site` and `overview-linked-site` for `DEF-COPY-04` live DOM verification, settled fine & coarse `DEF-VIS-01`–`DEF-VIS-03` measurements, `3/3` distinct framing shots, in-session post-relist UTC provenance check, `6/6` desktop/mobile fine & coarse dirty-switch focus-trap traces, `0` reduced-motion/overflow/contrast/raw-hex failures, `FreeVirtMB >= 4,096 MB`, and `0` listeners on `43178`/`43180` | `m2-s10-evidence-r3/visual-qa-metrics.json` (`1,176,313` B, UTF-8 no-BOM LF `cr=0`, SHA-256 `71111EEA4DDD496133A89681269F6510B5DA47A70B7B73706B5276AFD36CF871`); `m2-s10-evidence-r3/focus-trap.json` (`16,855` B, UTF-8 no-BOM LF `cr=0`, SHA-256 `E388BE0A0B4187C060F63765847C152C5A5E015147FBDCC334B45CE651A651F2`); `40/40` PNGs in `m2-s10-evidence-r3/screenshots/` sealed in `SHA256SUMS.txt` (`09B4A90D5686CE3E718B9BFECA9BCA4CB1946F4C3E0ADB2AFAC24A1B0A063EF5`) | **APPROVED** (visually inspected rendered `desktop-tasks-linked-site.png`, `desktop-overview-linked-site.png`, `mobile390-role-grants.png`, `desktop-merchant-provenance.png`, `mobile390-member-after-revoke.png`, `mobile390-member-site-access.png`, and `mobile390-member-source-denied.png`; verified all `40` PNG dimensions, `0` duplicates, `6/6` focus-trap pass, `0` listeners on `43178`/`43180`, and `BAD=0, UNLISTED=0` checksum seal) |

---

## 2. Closure Verification of All 7 Prior Blocking Defects (`7/7` CLOSED on `d8980021`)

| Defect ID | Verification Target on `d8980021982d639f8a035d2f81ad8e45494169cf` | Measured / Primary-Source Result | Status |
|---|---|---|---|
| **`DEF-COPY-04`** *(Round 2 blocker — remediated in M2-S10b)* | `businesshub-studio/app/src/domain/store.ts:877-910, 970-974` (`listingTaskTitle` + `applyListingTaskPlan`), `m2Sync.test.ts:414-545`, and live rendered Tasks & Overview UI (`desktop-tasks-linked-site.png`, `mobile390-tasks-linked-site.png`, `desktop-overview-linked-site.png`, `mobile390-overview-linked-site.png`) | **Code:** `listingTaskTitle` resolves `findSiteMetadata(state, siteId)?.name.trim()`, falls back to `默认站点` (`DEFAULT_SITE_ID`) or `当前站点` (non-default), strips embedded `site-default`/`siteId` via `!name \|\| name.includes(DEFAULT_SITE_ID) \|\| (siteId && name.includes(siteId))`, and emits ``站点「${label}」已移出收录，恢复后需人工确认重新收录``; `applyListingTaskPlan` refreshes `if (task) task.title = listingTaskTitle(next, siteId)` unconditionally before `resolve`/`upsert`/reopen/insert; `6` unit test specs in `m2Sync.test.ts:414-545` cover normal names, fallbacks, embedded IDs, and legacy/reopen/resolve refresh. **Live DOM & Visuals:** Both desktop & mobile Tasks and Overview render verbatim `站点「S9 Alpha」已移出收录，恢复后需人工确认重新收录` (`rawIds=0`, `legacy=0`, `pass=true`), visually verified in `desktop-tasks-linked-site.png` & `desktop-overview-linked-site.png`. | **CLOSED** |
| **`DEF-VIS-01`** *(Round 1)* | `[data-testid="site-form-dialog"] form.m2-site-form input` (`站点名称`, `站点标识（slug）`) at `1440×900` (`>= 36px`) and `390×844` fine & coarse (`>= 44px`, `scrollWidth <= 390`) | Desktop fine: `2 × 550×36 px` (`scrollWidth = 1440`); Mobile `390×844` fine: `2 × 332×44 px` (`scrollWidth = 390`); Mobile `390×844` coarse: `2 × 332×44 px` (`scrollWidth = 390`). | **CLOSED** |
| **`DEF-VIS-02`** *(Round 1)* | `[data-testid^="site-role-row-"] .suggestion-actions select` at `1440×900` (`>= 36px`) and `390×844` fine & coarse (`>= 44px`, `scrollWidth <= 390`) | Desktop fine: `614.36×36 px` (`scrollWidth = 1440`); Mobile `390×844` fine: `282×44 px` (`scrollWidth = 390`); Mobile `390×844` coarse: `282×44 px` (`scrollWidth = 390`). Visually verified unclipped in `mobile390-role-grants.png`. | **CLOSED** |
| **`DEF-VIS-03`** *(Round 1)* | All controls inside `[data-testid="site-role-panel"] .cloud-form-grid` (`5` inputs/selects + `2` action buttons = `7` controls) at `1440×900` (`>= 36px`) and `390×844` fine & coarse (`>= 44px`, `scrollWidth <= 390`) | Desktop fine (`role-1440`): `5` inputs/selects `37–37.5 px` + `2` buttons `108×38 px` (`scrollWidth = 1440`); Mobile `390×844` fine (`role-390`): `5` inputs/selects `356×44 px` + `2` buttons `108×44 px` (`scrollWidth = 390`); Mobile `390×844` coarse (`role-390-coarse`): `5` inputs/selects `356×44 px` + `2` buttons `108×44 px` (`scrollWidth = 390`). | **CLOSED** |
| **`DEF-COPY-01`** *(Round 1)* | Canonical `e842338` merchant listing-source copy verbatim (CTA, UTC provenance surviving local relist in-session, confirmation modal) & zero legacy drift | `SiteDirectoryPanel.tsx` & `features.tsx` byte-identical to `e6702374`: CTA `上传并替换数据源`, in-session post-relist provenance `数据源版本 v2 · 更新人 本地用户 · 更新时间（UTC）2030-01-01T12:03:00.456Z` (`copy-post-relist-in-session`), modal `确认替换商户收录数据源` / `上传并替换数据源` / `取消`, `0` legacy `收录来源` strings. Visually verified in `desktop-merchant-provenance.png`. | **CLOSED** |
| **`DEF-COPY-02`** *(Round 1)* | `默认站点` across `cloudFeatures.tsx:1059-1101` (`window.confirm`, `onToast`, 409 banner) with zero `"site-default"` substring | `cloudFeatures.tsx` byte-identical to `e6702374`: `默认站点` rendered at `L1064-1066, L1085-1088, L1092-1094` with `0` user-facing `"site-default"` leaks. | **CLOSED** |
| **`DEF-COPY-03`** *(Round 1)* | §3.4 merchant listing-source states (empty, veto no-match, `BusyLabel`, 3s prolonged loading hint, retry), Tasks `前往关联站点` (+ dirty-switch focus trap), Automations `Flows` `覆盖 {count} 个启用站点` | Live DOM verified exact in `visual-qa-metrics.json`: `尚未上传收录数据源` (`copy-empty`), `未找到匹配的禁收记录` (`copy-no-match`), `校验并替换中…` (`copy-busy`), `正在校验数据源格式与站点收录规则，请稍候。` (`copy-busy-hint`), `数据源加载或提交失败` + `重新加载` (`copy-retry` / `copy-retry-button`), `前往关联站点` (visually verified in `desktop-tasks-linked-site.png` + `6/6` focus-trap PASS), and `覆盖 2 个启用站点` (`desktop-automations-active-sites.png`). | **CLOSED** |

---

## 3. Executive Verification Matrix (A1 L143 & L156)

| Check Area | Target Requirement | Measured Result on `d8980021982d639f8a035d2f81ad8e45494169cf` | Verdict |
|---|---|---|---|
| **390px Horizontal Overflow** | `scrollWidth <= innerWidth` (`<= 390`) on every narrow state | `0` failures across all `20` fresh mobile captures (`overflow: []`, `scrollWidth = innerWidth = 390` everywhere) | **PASS** |
| **Interactive Target Sizes** | Desktop `>= 32px` (icon) / `>= 36px` (text); Mobile `>= 44×44px` (`ui-design-system.md` §5.5 L393, §8.5 L574) | Desktop `>= 36px` (`36–38 px`, **PASS**); Mobile `390×844` fine & coarse `>= 44px` across `DEF-VIS-01` (`2 × 332×44`), `DEF-VIS-02` (`282×44`), and `DEF-VIS-03` (`5 × 356×44` + `2 × 108×44`) after CSS `toast-in` settle (**PASS**) | **PASS** |
| **WCAG AA Text Contrast** | `>= 4.5:1` normal text, `>= 3.0:1` large text & essential UI | `0` text-contrast failures (`contrast.failures: []`); minimum computed enabled text contrast = **`5.21:1`** (`5.2064:1`). Subtle `1px` `var(--line)` decorative borders (`117` measured) remain non-blocking (`NB-06`) | **PASS** |
| **WS1 Tokens & Raw Hex** | Zero new raw hex colors outside `:root` tokens; icon + text badges | **`0`** added raw hex colors (`rawHex: []`); `20/20` status badges pair `Icon.tsx` `12×12` icons + `zh-CN` labels + WS1 tokens; `styles.css` S11-F1 delta uses tokens only | **PASS** |
| **Reduced Motion** | `prefers-reduced-motion: reduce` collapses animations/transitions | **`0`** failures (`motion: []`) across all desktop, mobile, and cloud-auth contexts under emulated `reducedMotion: "reduce"` | **PASS** |
| **Keyboard Focus & Dialog Trap** | Tab order; dirty-switch focus trap + `Esc` closes & restores opener | **PASS `6/6`** (`focus-trap.json`): Directory & Tasks `前往关联站点` dirty-switch dialogs at `1440×900`, `390×844` fine, and `390×844` coarse all satisfied `startInside: true`, `forwardAllInside: true`, `reverseAllInside: true`, `escapeClosed: true`, `restored: true` | **PASS** |
| **3 Distinct Framing Shots** | Distinct framing & distinct SHA-256 across all PNGs, unclipped | **PASS `3/3`**: `desktop-merchant-provenance.png` (distinct from `desktop-directory-auto-delisted.png`), `mobile390-member-source-denied.png` (distinct from `mobile390-member-site-access.png`, frames `无权访问收录数据源`), `mobile390-role-grants.png` (unclipped role-row select + grant controls); `0` duplicate SHA-256 hashes across all `40/40` PNGs | **PASS** |
| **9 Required Error Codes (+2 Bonus)** | What happened + preservation, why, next action; zero raw leaks | **`11/11` + `4/4` specialized/fallback EXACT** in `app/src/p14ErrorCopy.ts:249-326`; `0` raw `err.message`/stack/`siteId` leaks | **PASS** |
| **Forbidden Wording Guard** | `0` `6 MB` inbound cap, `0` obsolete storage pending note, `0` M2 physical delete | **`0`** violations (`6 MB`/`6 MiB`: `0`; obsolete budget note: `0`; `物理删除` confirmed strictly master-catalog `products` guard only; `0` `已下架` in production code; `0` `重新上架` in M2 listing-task / UI paths) | **PASS** |
| **Chinese Copy & Surface Parity** | Canonical `e842338` `m2-ui-copy-spec.md` parity across all M2 surfaces | `DEF-COPY-01`–`04` **ALL CLOSED**; `20/20` badges, `7/7` reasons, `6/6` modals, `5/5` M2 roles (`0` English), `6/6` permissions, `4/4` role boundary/anti-lockout, `6/6` assortment hints, `5/5` Surface 4 states, manifest export, `M2-S8`/`M2-S8b`, and non-M2 delta isolation (`0` M2 refs in S11-F1 files) all **PASS** | **PASS (`0` open blocking defects)** |
| **Cleanup, Memory & Checksum Hygiene** | `FreeVirtMB >= 4,096 MB`; `0` capture listeners; `0` secret leaks; `100%` hashed archive | Pre-flight `FreeVirtMB = 12,941 MB` (post-capture `13,202.2 MB`); `0` TCP listeners on `43178`/`43180`; `0` secret/token/tunnel-URL leaks; `43/43` archived files verified in `SHA256SUMS.txt` (`BAD=0`, `UNLISTED=0`) | **PASS** |

---

## 4. Explicit Defect & Non-Blocking Observation Tally on `d8980021`

### 4.1 Open Blocking Defects: **`0`**

- **Total Open Blocking Defects:** **`0`** (Visual & Accessibility: `0`; Canonical `zh-CN` Copy & Non-Disclosure: `0`).
- All `6` Round 1 blocking defects (`DEF-VIS-01`–`DEF-VIS-03`, `DEF-COPY-01`–`DEF-COPY-03`) and the `1` Round 2 residual defect (`DEF-COPY-04`) are verified **CLOSED** on frozen accepted head `d8980021982d639f8a035d2f81ad8e45494169cf`.

### 4.2 Non-Blocking Observations (`7` Items — Carried Forward for Polish/Tracking Only, Non-Blocking for A1 L156)

1. **`NB-01` (Role-Grants Filter Empty State Description Omission):** `app/src/cloudFeatures.tsx:521-534` renders `未找到匹配成员` + `清空筛选条件`, omitting §3.6 (`L351`) description sentence `当前搜索或角色筛选下没有成员记录，请调整条件后查看。`.
2. **`NB-02` (Inline Site Switcher vs Standalone Surface 2):** Per Round 1/2 Role 2 precedent (`m2-s10-review-role2.md`, `m2-s10-review-role2-r2.md`), site switching runs inline via `SiteDirectoryPanel` (`切换站点` + `SiteDirtySwitchDialog` + `BUILDER_SITE_UNRESOLVED_COPY`) rather than a standalone Surface 2 dropdown.
3. **`NB-03` (M2-S8b Cloud Snapshot/Restore Toast Reuse & Comment Line Drift):** `app/src/App.tsx:1324, 1352` retain `本地版本` / `未发布到公网` phrasing when `serverRelease` is present, with pre-shift comment line references `1217`/`1260`.
4. **`NB-04` (Legacy Tenant RBAC / AI Workbench English Parentheticals & `独立站` Term):** Legacy pre-M2 labels in `cloudFeatures.tsx:86-112, 1181, 2259, 2265, 2268, 2681, 2735, 3102`, `App.tsx:2611, 2640, 2702, 2712`, `features.tsx:252`, `domain/model.ts:71`. M2 `SITE_ROLE_LABELS` (`memberForm.ts:101-107`) contains `0` English.
5. **`NB-05` (Desktop Checkbox Wrapping, Mobile Role-Panel Height & Full-Reload `WeakMap` Provenance Reset):** On desktop (`desktop-merchant-provenance.png`), `显示已归档站点` wraps across 3 narrow lines (`white-space: nowrap` polish candidate). Local UTC provenance survives in-session local relist (`copy-post-relist-in-session`: `数据源版本 v2 · 更新人 本地用户 · 更新时间（UTC）2030-01-01T12:03:00.456Z`), while a full browser page reload resets in-memory `WeakMap` timestamp metadata to `—` (`copy-post-relist-reload`).
6. **`NB-06` (Subtle `1px` `var(--line)` Decorative Control Borders):** `117` subtle decorative border edges measure below `3:1` while all enabled text labels/icons pass AA text contrast (`>= 5.21:1`, `0` text-contrast failures).
7. **`NB-07` (Corrupt-Payload-Only Zod Diagnostics & Internal Mock-Client Refusal String):** `domain/model.ts:402, 411, 429` Zod `superRefine` messages surface only on corrupt/hand-tampered payloads (`backup.ts`, `serverWorkspace.ts`); `domain/cloudClient.ts:1260` retains internal mock-refusal string `"重新上架需要明确确认（confirm: true）"` outside UI copy surfaces, alongside pre-existing additive control labels in `SiteDirectoryPanel.tsx`, `SiteAssortmentPanel.tsx`, and `p14ErrorCopy.ts`.

---

## 5. Evidence Inventory & SHA-256 Index (Stored Outside Committed Diff)

All rendered screenshots and raw verification logs reside outside the committed diff at:
`D:\work\antigravity\businesshub-studio\artifacts\next-phase\m2-slices\m2-s10-evidence-r3\`

### 5.1 Primary Verification Logs & Unified Manifest (`43` Hashed Files, `BAD=0`, `UNLISTED=0`)

| File (Relative to `m2-s10-evidence-r3\`) | Bytes | Encoding / LF | SHA-256 |
|---|---:|---|---|
| `SHA256SUMS.txt` (`43/43` entries verified `100%`) | 4,744 | UTF-8 no-BOM, LF (`cr=0`) | `09B4A90D5686CE3E718B9BFECA9BCA4CB1946F4C3E0ADB2AFAC24A1B0A063EF5` |
| `copy-parity-inventory.md` (`144` lines, `0` blocking copy defects) | 19,730 | UTF-8 no-BOM, LF (`cr=0`) | `6E70E77C5DA0B231BC782233BDFCF6E02B5B8A31137A09D877CC0E65851CC3D9` |
| `visual-qa-metrics.json` (`40/40` PNGs, settled fine/coarse `DEF-VIS-01..03`, `DEF-COPY-04` live Tasks & Overview, overflow/contrast/raw-hex/motion) | 1,176,313 | UTF-8 no-BOM, LF (`cr=0`) | `71111EEA4DDD496133A89681269F6510B5DA47A70B7B73706B5276AFD36CF871` |
| `focus-trap.json` (`6/6` Directory & Tasks desktop/mobile fine & coarse dirty-switch traces) | 16,855 | UTF-8 no-BOM, LF (`cr=0`) | `E388BE0A0B4187C060F63765847C152C5A5E015147FBDCC334B45CE651A651F2` |

### 5.2 Rendered Screenshots (`40` PNGs: `20` Desktop `1440×900` + `20` Mobile `390×844`, `sRGB`, `1×`, `> 10 KB`, `0` Duplicates)

| Scenario | Desktop (`1440×900`) SHA-256 | Mobile (`390×844`) SHA-256 |
|---|---|---|
| `assortment-assigned` | `847c0df6f099a9b9f71f46aaaf81083f9ce661be08891ff24875ed7d93433814` | `9601eb941c3a98f270a40262e6ef66ab72ffc407b215a870e5bc4a9af5b0a0d0` |
| `assortment-featured-excluded` | `0bc9baafbc772228b9de32c36047b459652d3d573ed05e62725b18671849a33b` | `d8ab8d64178cff99edb8269b34ee60bfd67974d61574e24598575882030d1b9e` |
| `assortment-published` | `1cb1b1070afcf23883bbf3ef40e6d821e8e4e8d2ed7faa33ef5bb67830e58d0e` | `f29ae10865888d11cf980da407a8070d7409be8d48bea3b8c19ffd3e1a19440f` |
| `automations-active-sites` | `a5a54f832ecf1891b5787dda79d1234b09e89ed405f9782755212169eaf96e78` | `7d6988d045d0f281c3a9056685f20829416a901633b9def4b6cddd021db9ccc7` |
| `directory-auto-delisted` | `c7db5d23b711d5d5e2d55431471c97d612b7e3e459b528ed122080e2677cae3f` | `ef2d4e883f21888ce524a4b6c20169c571d70ab088d85295e4aeafc2658ae9ff` |
| `directory-manual-delisted` | `efe589857e550e4e84d9edfc87abbf943c42cbe909f76c521d0e460d397802e6` | `0a32301af05945fc65035487855fe0419b040e8d8893b455c8e9c02b81e4396e` |
| `directory-relist-required` | `13ae9a54950f38f0ec2b05df4630adabc1320272d59613b8c7c41fb687f6aad1` | `fd55370d385d1459b8777ac1deb3c4ae89fbe130d362b2ffc9e9ae1119131d1b` |
| `directory-unlisted-listed` | `e777a014d56ff95be9dbaea4a58a653549116ae98bfff36eaca0aa0985ccda6d` | `f1394fa36c7462963ce2f50de1101d4d4ed7881a872f61aa42054713e2944273` |
| `dirty-switch` | `a0237b508d8fe0a0d042dd9405b990c53ffdfd2df15c2d15089b174fb79e8eae` | `da443b9c9b7e023f84b46aa9a0b4c0749ca0f4c098c59d92753b807c4e13b771` |
| `manual-hold-confirmation` | `0d488733cdb7435d6ca3710114f11315da2a05760d42818a1ec312009e03855d` | `94a1923c79887fe1829f1e58c074b4745a2c5d9a5605bacdf7c6984b3cb46e98` |
| `member-after-revoke` | `f3fa157d99137648a51d4a170db5a9ff69755724408ebee60755387261c84f6e` | `717d9419f3b6203f444959fd37f9dba37376ce299f52d7613c493e528a179d1e` |
| `member-site-access` | `3c33335234c71a4dcfb9eddc8ff03e0889c94ed10ea3f4132f89c6a78f7ea2e8` | `fd8124d7c05ab6a60c65378188f529fe7a30712ab5efac9869fd0516129c26a4` |
| `member-source-denied` *(distinct framing)* | `44d06bec68726587f49e9ba1fad7ca9d2b74055d8ba0df6b66c4ec33bb2cdb52` | `ba6cfe13b3ac1800b049d5b699e3425f8fa0dda8e4ba28c9c984508a1fbbc3f0` |
| `merchant-provenance` *(distinct framing)* | `639531747d003e144cc47b4363a98bc7c899a49329e14f2ffa5984c16cdb69af` | `1832d6e990d0dd679b3236bb516a47d388a539c175075ea450e76e919b714bbb` |
| `overview-linked-site` *(new R3 `DEF-COPY-04`)* | `38adb491a88eaad75bcd0bdbf8e367a002871cd0dbd2bc960c576961ee525f10` | `46cd269d9b84daa8fd4451694cc32c276d9eb33b9839130dad3f0f2213a3a620` |
| `relist-confirmation` | `03b0df97826f3dba461fc8725d952d2faf7e7498602184aaed4d86e56d9a1e8e` | `d2f8ee685af23c171e750678823588d50af5b752cc97db900c4613cffa359cd9` |
| `role-grants` *(distinct framing)* | `4df3d2d95cb11c661ba34c75992c9979f9bfe2d6ef8ce86e10118a259bcc5a13` | `3fadaf199dad2cb53b17fadd658b6a1b702c28bd73cae5b097051489b3b519e1` |
| `site-cap-error` | `9b0fa8a605435f3443ddd7af8563b2be769b2e1a2fb4e121eebb8a956ccccbaf` | `50bafb601db47909cf7dceb7c6fe798fed165d72eae15641e09d914e57bfe1e3` |
| `source-confirmation` | `3be78ad62bcc01820e15e2fdf696504547b88e249e844f27a9cd629d9a924389` | `5c7ce67d4d75bbaf7bcb3b1d85e1300469194aabf549189d3978cd51931ad4a9` |
| `tasks-linked-site` *(`DEF-COPY-04`)* | `8cb13a61252f709a216b85abcceb73dc0387bac923b97171fa346d5dde16024a` | `2f75bc9c5cfa58813820328ff3ad10628040fe4f007cf610249264977399d77e` |

---

## 6. Sign-Off Gate & Next Action

- **Sign-Off Status:** **`APPROVED` — ZERO OPEN BLOCKING DEFECTS (`0` visual/a11y blockers, `0` copy/non-disclosure blockers)** on frozen accepted M2-S10b head `d8980021982d639f8a035d2f81ad8e45494169cf`. All `7/7` prior blocking defects (`DEF-VIS-01`–`DEF-VIS-03`, `DEF-COPY-01`–`DEF-COPY-04`) are verified **CLOSED**, satisfying Addendum A1 L143/L156 visual & Chinese-copy QA zero-defect sign-off criteria.
- **Next Action:** Submit Draft PR (`m2/s10-visual-qa-r3` -> `m2/s10b-listing-task-copy`, single-file committed diff on `businesshub-studio/artifacts/next-phase/m2-framework/m2-visual-qa.md`) to Role 2 for Track A first-position audit (`Role 2 -> Role 1 -> Role 2` confirmation).
