# M2-S10 Round 2 Visual & Chinese Copy QA Sign-Off Report

- **Slice:** `M2-S10` Round 2 (Track A — visual & Chinese-copy QA re-verification gate)
- **Audit Target (Frozen Accepted M2-S10a Head):** `e67023741ff9d44b53df1091aefbcd3bac79e8af` (`origin/m2/s10a-qa-remediation`, Draft PR #80, CI run `49116481305` success)
- **QA Branch & Worktree:** `m2/s10-visual-qa-r2` (`D:\work\antigravity\businesshub-studio\.worktrees\art-m2-s10-r2`, `0` merge commits from `e67023741ff9d44b53df1091aefbcd3bac79e8af`)
- **Governance Plan:** `businesshub-studio/artifacts/next-phase/m2-framework/addendum-a1/a1-converged.md` (L143, L156)
- **Canonical Reference Specs Verified on `e6702374` (Unchanged from `e84233816b94df75957f47919de09f838a61f59f`):**
  - `businesshub-studio/artifacts/next-phase/m2-framework/m2-ui-copy-spec.md` — blob `c56c2cece34ed5598158df08b372eb6417977fc2`, LF SHA-256 `0F3DA2C4BB1BB479573C260692438712B0AFE4BE60699DA53873327321F041E9`
  - `businesshub-studio/docs/ui-design-system.md` — blob `9f80af8e85f68bb1d289f422c8468344b4377cbf`, SHA-256 `BB4345DD282E5F4570882FCC6202D91B49F3E514C47C6E99E7BCEB09891B44E3`
- **Evidence Root (Stored Outside Committed Diff):** `D:\work\antigravity\businesshub-studio\artifacts\next-phase\m2-slices\m2-s10-evidence-r2\` (`41` archived files, `100%` verified by `SHA256SUMS.txt` SHA-256 `D073E9069CD4F6322CE058658CF9B1294210C65BCD0B139A74B1524A2773B58D`, `0` unhashed stray files; Round 1 archive `m2-s10-evidence/`, `.worktrees/art-m2-s10`, Draft PR #78, and `m2-s10-review-role2.md` left completely untouched)
- **Art Director Overall Verdict:** **`6/6 ROUND 1 DEFECTS CLOSED · 1 NEW RESIDUAL COPY DEFECT OPEN (DEF-COPY-04)` — HOLD ON `DEF-COPY-04` REMEDIATION**
  - **Visual & Accessibility QA (`DEF-VIS-01`–`DEF-VIS-03`, 390px overflow, AA contrast, raw hex, reduced motion, focus trap, 3/3 Round 1 framing fixes):** **PASS (`0` open blocking defects)**.
  - **Round 1 Copy Remediations (`DEF-COPY-01`, `DEF-COPY-02` on `cloudFeatures.tsx:1059-1101`, `DEF-COPY-03`):** **ALL `3/3` CLOSED**.
  - **Newly Surfaced Residual Copy Defect (`DEF-COPY-04`):** `businesshub-studio/app/src/domain/store.ts:893` (`applyListingTaskPlan`) generates ``站点 ${plan.linkedSiteId} 已下架，确认后需人工重新上架`` for locally reconciled `delisted` sites, which renders verbatim in Tasks (`features.tsx:5867`) and Overview (`features.tsx:7520, 7524`), leaking raw internal `siteId` (`site-default` / `site-...`) and non-canonical `已下架`/`重新上架` terminology. Per M2-S10 strict fence, **zero** application, style, test, or spec files were edited; `DEF-COPY-04` is returned transparently below for remediation prior to zero-defect M2 sign-off.

---

## 1. Assistant Subwork Acceptance Summary

Both Art-line assistant slices were dispatched in dedicated threads (`thread: "new"`), independently cross-checked by Art Director against `.worktrees/art-m2-s10-r2` source files, CSS rules, rendered PNGs, JSON metrics, and SHA-256 digests, and **ACCEPTED (`APPROVED`)** by Art Director prior to Role 2 submission:

| Assistant | Scope Delivered | Primary Artifact(s) & SHA-256 | Art Director Acceptance |
|---|---|---|---|
| **Copy Assistant** | Line-by-line `zh-CN` canonical copy parity audit on `e6702374` across all `7` scoped UI files (`SiteDirectoryPanel.tsx`, `SiteAssortmentPanel.tsx`, `p14ErrorCopy.ts`, `memberForm.ts`, `cloudFeatures.tsx`, `features.tsx`, `App.tsx`) plus reachability verification of `domain/{store,model,backup,serverWorkspace,siteReconciler,cloudApproval}.ts`; closure verification of `DEF-COPY-01`–`DEF-COPY-03`, `11/11` error codes, forbidden-word guards, and M2-S8/M2-S8b carried-forward copy | `m2-s10-evidence-r2/copy-parity-inventory.md` (`23,087` B, `137` lines, UTF-8 no-BOM LF, SHA-256 `4B879701FC9B824F63036074BD115CEC2CD56F60DC75BED0F1CB62A8420D8956`) | **APPROVED** (spot-checked `domain/store.ts:877-902` and `features.tsx` / `cloudFeatures.tsx` directly; confirmed `DEF-COPY-01`–`03` closed and `DEF-COPY-04` reachable in Tasks/Overview; kept Surface 2 switcher aligned with Round 1 Role 2 classification as `NB-02` non-blocking scope confirmation) |
| **Image Assistant** | Rendered `1440×900` desktop (`19` PNGs) + `390×844` narrow mobile (`19` PNGs) screenshots (`38` PNGs total, `0` duplicate SHA-256s, Chromium forced `sRGB`, `1×`, lossless PNG `> 10 KB`), settled fresh-context `DEF-VIS-01`–`DEF-VIS-03` fine & coarse measurements, all `3` Round 1 framing fixes, rendered `DEF-COPY-01`/`DEF-COPY-03` DOM verification, `6/6` desktop/mobile fine & coarse dirty-switch focus-trap traces (Directory + Tasks `前往关联站点`), verified `0` listeners on `43178`/`43180` | `m2-s10-evidence-r2/visual-qa-metrics.json` (`1,900,920` B, SHA-256 `F2A7D51E5CF3FC538543C6EBAD384622E7D7ED6F4C7FAE2AA3FC2A75F91AE112`); `m2-s10-evidence-r2/focus-trap.json` (`16,525` B, SHA-256 `559703700687E4AAA2A11BFDCDEDC6DA6AA36BD254390B377F3251DF23F11F8A`); `38` PNGs mirrored into `m2-s10-evidence-r2/screenshots/` & verified in `SHA256SUMS.txt` (`D073E906…3B58D`) | **APPROVED** (visually inspected rendered desktop & mobile PNGs directly — including all 3 re-framed PNGs, `mobile390-site-cap-error.png`, `desktop-tasks-linked-site.png`, and `desktop-automations-active-sites.png`; verified `.form-modal > .card` `toast-in` animation settling and fresh `390×844` context zero-overflow behavior) |

---

## 2. Closure Verification of All 6 Round 1 Blocking Defects (`6/6` CLOSED)

| Round 1 ID | Verification Target on `e6702374` | Measured / Primary-Source Result | Status |
|---|---|---|---|
| **`DEF-VIS-01`** | `[data-testid="site-form-dialog"] form.m2-site-form input` (`站点名称`, `站点标识（slug）`) at `1440×900` (`>= 36px`) and `390×844` fine & coarse (`>= 44px`, `scrollWidth <= 390`) | Desktop fine: `2 × 550×36 px` (`scrollWidth = 1440`); Mobile fine: `2 × 332×44 px` (`scrollWidth = 390`); Mobile coarse: `2 × 332×44 px` (`scrollWidth = 390`); `site-cap-error` mobile fine: `2 × 332×44 px` (`scrollWidth = 390`). Visually verified in `mobile390-site-cap-error.png`. | **CLOSED** |
| **`DEF-VIS-02`** | `[data-testid^="site-role-row-"] .suggestion-actions select` at `1440×900` (`>= 36px`) and `390×844` fine & coarse (`>= 44px`, `scrollWidth <= 390`) | Desktop fine: `614.36×36 px` (`scrollWidth = 1440`); Mobile fine: `282×44 px` (`scrollWidth = 390`); Mobile coarse: `282×44 px` (`scrollWidth = 390`). Visually verified in `mobile390-role-grants.png`. | **CLOSED** |
| **`DEF-VIS-03`** | All `5` controls inside `[data-testid="site-role-panel"] .cloud-form-grid` (`input`, `select`) at `1440×900` (`>= 36px`) and `390×844` fine & coarse (`>= 44px`, `scrollWidth <= 390`) | Desktop fine: `37–38 px` across all rendered controls (`scrollWidth = 1440`); Mobile fine: `5 × 356×44 px` (`scrollWidth = 390`); Mobile coarse: `5 × 356×44 px` (`scrollWidth = 390`). | **CLOSED** |
| **`DEF-COPY-01`** | Canonical `e842338` merchant listing-source copy verbatim (CTA, UTC provenance surviving local relist, confirmation modal) & zero legacy drift | `SiteDirectoryPanel.tsx:992-994, 1597-1644` & `features.tsx:3182-3199, 6521, 6598-6603, 6946-6958, 7149-7151`: CTA `上传并替换数据源`, provenance `数据源版本 v2 · 更新人 本地用户 · 更新时间（UTC）2030-01-01T12:03:00.456Z` (verified live & surviving local relist via `preserveSourceDetails`), modal `确认替换商户收录数据源` / `上传并替换数据源` / `取消`, `0` residual legacy `收录来源` or `Copy gap` strings. Visually verified in `desktop-merchant-provenance.png` & `desktop-source-confirmation.png`. | **CLOSED** |
| **`DEF-COPY-02`** | `默认站点` across `cloudFeatures.tsx:1065, 1086, 1093` (`window.confirm`, `onToast`, 409 banner) with zero `"site-default"` substring | `cloudFeatures.tsx:1059-1101` renders `默认站点` in `window.confirm` (`L1065`), `onToast` (`L1086`), and 409 conflict banner (`L1093`) with `0` `"site-default"` / `${DEFAULT_SITE_ID}` user-facing strings (`DEFAULT_SITE_ID` kept API-parameter-only at `L1061, 1070`). *(Note: separate residual `domain/store.ts:893` leak tracked below as `DEF-COPY-04`.)* | **CLOSED** |
| **`DEF-COPY-03`** | §3.4 merchant listing-source states (empty, veto no-match, `BusyLabel`, 3s prolonged loading hint, retry), Tasks `linkedSiteId` jump `前往关联站点` (+ dirty-switch focus trap), and Automations `Flows` `覆盖 {count} 个启用站点` | Code (`features.tsx:5375-5386, 5717-5726, 5887-5908, 6716-6729, 7065-7169`, `SiteDirectoryPanel.tsx:511, 515`, `App.tsx:186-191, 2021-2075`) & live DOM verified exact: `尚未上传收录数据源`, `未找到匹配的禁收记录`, `上传并替换数据源`/`校验并替换中…`, 3s stage hint `正在校验数据源格式与站点收录规则，请稍候。`, `数据源加载或提交失败` + `重新加载`, `前往关联站点` (+ passing focus trap at desktop & mobile fine/coarse), and `覆盖 2 个启用站点`. Visually verified in `desktop-tasks-linked-site.png` & `desktop-automations-active-sites.png`. | **CLOSED** |

---

## 3. Executive Verification Matrix (A1 L143 & L156)

| Check Area | Target Requirement | Measured Result on `e6702374` | Verdict |
|---|---|---|---|
| **390px Horizontal Overflow** | `scrollWidth <= innerWidth` (`<= 390`) on every narrow state | `0` failures across all `19` fresh mobile captures (`overflow: []`, `scrollWidth = innerWidth = 390` everywhere) | **PASS** |
| **Interactive Target Sizes** | Desktop `>= 32px` (icon) / `>= 36px` (text); Mobile `>= 44×44px` (`ui-design-system.md` §5.5 L393, §8.5 L574) | Desktop `>= 36px` (**PASS**); Mobile `390×844` fine & coarse `>= 44px` across `DEF-VIS-01` (`2 × 332×44`), `DEF-VIS-02` (`282×44`), and `DEF-VIS-03` (`5 × 356×44`) after CSS `toast-in` settlement (**PASS**) | **PASS** |
| **WCAG AA Text Contrast** | `>= 4.5:1` normal text, `>= 3.0:1` large text & essential UI | `0` text-contrast failures (`failures: []`); minimum computed enabled text contrast = **`5.21:1`** (`5.2064:1`). Subtle `1px` `var(--line)` decorative button borders remain non-blocking (`NB-06`) | **PASS** |
| **WS1 Tokens & Raw Hex** | Zero new raw hex colors outside `:root` tokens; icon + text badges | **`0`** added raw hex colors (`rawHex: []`); `20/20` status badges pair `Icon.tsx` `12×12` icons + `zh-CN` labels + WS1 tokens | **PASS** |
| **Reduced Motion** | `prefers-reduced-motion: reduce` collapses animations/transitions | **`0`** failures (`motion: []`) | **PASS** |
| **Keyboard Focus & Dialog Trap** | Tab order; dirty-switch focus trap + `Esc` closes & restores opener | **PASS `6/6`** (`focus-trap.json`): Directory & Tasks `前往关联站点` dirty-switch dialogs at `1440×900`, `390×844` fine, and `390×844` coarse all trapped `Tab` inside dialog (`startInside: true`, `forwardAllInside: true`), closed on `Esc` (`escapeClosed: true`), and restored focus (`restored: true`) | **PASS** |
| **3 Round 1 Framing Fixes** | Distinct framing & distinct SHA-256 across all PNGs, unclipped | **PASS `3/3`**: `desktop-merchant-provenance.png` (`4bb607a4…`, distinct from `desktop-directory-auto-delisted.png` `781403d6…`), `mobile390-member-source-denied.png` (`ba6cfe13…`, distinct from `mobile390-member-site-access.png` `115db8b7…`), `mobile390-role-grants.png` (`f2976a80…`, role-row select + grant-form controls unclipped; `0` duplicate SHA-256s across all `38` PNGs) | **PASS** |
| **9 Required Error Codes (+2 Bonus)** | What happened + preservation, why, next action; zero raw leaks | **`11/11` + `4/4` specialized/fallback EXACT** in `app/src/p14ErrorCopy.ts:249-326`; `SITE_LIMIT_EXCEEDED` visually verified in `mobile390-site-cap-error.png` & `desktop-site-cap-error.png` | **PASS** |
| **Forbidden Wording Guard** | `0` `6 MB` inbound cap, `0` obsolete storage pending note, `0` M2 physical delete | **`0`** violations (`6 MB`/`6 MiB`: `0`; obsolete budget note: `0`; `features.tsx:978-982, 2231-2238` `物理删除` confirmed master-catalog guard only) | **PASS** |
| **Chinese Copy & Surface Parity** | Canonical `e842338` `m2-ui-copy-spec.md` parity across all M2 surfaces | `DEF-COPY-01`–`03` **CLOSED**; `20/20` badges, `7/7` reasons, `6/6` modals, `5/5` roles, `6/6` permissions, `4/4` role boundary/anti-lockout, `6/6` assortment hints, `5/5` Surface 4 states, manifest export, and `M2-S8`/`M2-S8b` **PASS**. **`1` newly surfaced residual defect (`DEF-COPY-04`) OPEN** at `app/src/domain/store.ts:893` | **FAIL (`1` open blocking defect)** |
| **Cleanup & Secrets Hygiene** | `0` leftover capture servers; `0` secrets/tokens/private URLs; `100%` hashed archive | `0` listeners on `43178`/`43180`, clean worktree, `0` secrets/tokens/tunnel URLs, `41/41` archived files verified in `SHA256SUMS.txt` (`0` stray files) | **PASS** |

---

## 4. Explicit Defect & Observation Tally on `e6702374`

### 4.1 Open Blocking Defects (`1` Total — Must Remediate Before Zero-Defect M2 Sign-Off)

| ID | Category | Location (`file:line`) & Evidence | Spec Violated | Measured / Observed Defect | Required Remediation |
|---|---|---|---|---|---|
| **`DEF-COPY-04`** | Copy / Non-Disclosure & Terminology | `businesshub-studio/app/src/domain/store.ts:877-902` (`L893`); callers `store.ts:962-985`, `SiteDirectoryPanel.tsx:1081, 1167, 1660`, `backup.ts:56, 220`; UI renderers `features.tsx:5696, 5867, 7520, 7524`, `SiteDirectoryPanel.tsx:1718-1719`; `m2-s10-evidence-r2/copy-parity-inventory.md` | `m2-ui-copy-spec.md` (`e842338`) §1.1 (`L36, L43` — display `默认站点`/human site name, never raw `"site-default"`/`siteId`), §1.2 (`L72-74` — `已移出收录`/`确认重新收录`, never `已下架`/`重新上架`), §4 (`L408`) | `applyListingTaskPlan` inserts ``title: `站点 ${plan.linkedSiteId} 已下架，确认后需人工重新上架` `` into `next.tasks` whenever a local/reconciled site enters `delisted` without confirmed relist (`siteReconciler.ts:153-164`). Both `Board` (`features.tsx:5867`) and `SiteOverviewPanel` (`features.tsx:7520, 7524`) render `task.title` verbatim, leaking raw internal `siteId` (`site-default` / `site-...`) directly into user-facing Tasks & Overview UI alongside non-canonical `已下架`/`重新上架`. | Resolve display name via `m2Model.findSite(next, plan.linkedSiteId)?.name` (falling back to `默认站点` for `DEFAULT_SITE_ID`, never interpolating raw `siteId`) and replace `已下架`/`重新上架` in `store.ts:893` with canonical `已移出收录` / `确认重新收录` phrasing (e.g., ``站点「${siteLabel}」已移出收录，确认后需人工确认重新收录``), plus unit test asserting zero `"site-default"` / raw `siteId` substring in created listing tasks. |

### 4.2 Non-Blocking Drifts & Observations (`6` Items)

1. **`NB-01` (Role-Grants Filter Empty State Description Omission):** `app/src/cloudFeatures.tsx:521-534` renders `未找到匹配成员` + `清空筛选条件`, omitting §3.6 (`L351`) description sentence `当前搜索或角色筛选下没有成员记录，请调整条件后查看。`. (No-grants empty state at `L504-520` is exact.)
2. **`NB-02` (Inline Site Switcher vs Standalone Surface 2):** Consistent with Round 1 Role 2 review (`m2-s10-review-role2.md`), site switching runs inline via `SiteDirectoryPanel` (`切换站点` + `SiteDirtySwitchDialog` + `BUILDER_SITE_UNRESOLVED_COPY` at `features.tsx:2750-2753, 4074-4090`) rather than a standalone Surface 2 dropdown with §3.2 search/loading/retry strings (`0` matches in `app/src`). *(Note: Copy Assistant flagged this as a missing spec surface in `copy-parity-inventory.md`; Art Director keeps it classified as `NB-02` non-blocking scope confirmation per Round 1 precedent.)*
3. **`NB-03` (M2-S8b Cloud Snapshot/Restore Toast Reuse & Comment Line Drift):** `app/src/App.tsx:1324, 1352` (shifted from `1304, 1333`) retain `本地版本` / `未发布到公网` toasts even when `serverRelease` is present, and inline comments cite pre-shift lines `1217`/`1260`.
4. **`NB-04` (Legacy Tenant RBAC / AI Workbench English Parentheticals & `独立站` Term):** `app/src/cloudFeatures.tsx:86-112, 1181, 2259, 2265, 2268, 2681, 2735, 3102`, `App.tsx:2587, 2616, 2688`, `features.tsx:251` retain pre-M2 English parentheticals and `独立站`. M2 `SITE_ROLE_LABELS` (`memberForm.ts:101-107`) has `0` English.
5. **`NB-05` (Desktop Checkbox Wrapping & Mobile Role-Panel Vertical Length):** On desktop (`desktop-merchant-provenance.png`, `desktop-directory-unlisted-listed.png`), `显示已归档站点` wraps across 3 narrow lines (`显示已/归档站/点`) — adding `white-space: nowrap` improves polish. On mobile `390×844`, `[data-testid="site-role-panel"]` spans `1019 px` vertically (`> 844 px` viewport height), so `mobile390-role-grants.png` cleanly frames the unclipped role-row select and grant-form controls while the upper filter selects (`5 × 356×44 px`, `scrollWidth = 390`) are verified in `visual-qa-metrics.json`. Also note local UTC provenance survives local relist in-session (`desktop-merchant-provenance.png`, `preserveSourceDetails`), while full page reload resets in-memory `WeakMap` timestamp metadata to `—`.
6. **`NB-06` & `NB-07` (Decorative Button Border Contrast & Corrupt-Payload-Only Zod Diagnostics):** Subtle `1px` `var(--line)` decorative button borders stay below `3:1` while all enabled button labels/icons pass AA text contrast (`>= 5.21:1`) (`NB-06`). In `app/src/domain/model.ts:402, 411, 429`, Zod `superRefine` messages (`站点元数据 "..." 重复`, `上架来源引用了不存在的站点 "..."`) are swallowed on normal boot (`store.ts:76`) and masked to `VALIDATION_FAILED` on site error paths (`p14ErrorCopy.ts:189`), surfacing only on corrupt/hand-tampered backup JSON or server workspace payloads (`backup.ts:169, 212`, `serverWorkspace.ts:161`) (`NB-07`).

---

## 5. Evidence Inventory & SHA-256 Index (Stored Outside Committed Diff)

All rendered screenshots and raw verification logs reside outside the committed diff at:
`D:\work\antigravity\businesshub-studio\artifacts\next-phase\m2-slices\m2-s10-evidence-r2\`

### 5.1 Primary Verification Logs & Unified Manifest (`41` Hashed Files, `0` Stray Files)

| File (Relative to `m2-s10-evidence-r2\`) | Bytes | SHA-256 |
|---|---:|---|
| `SHA256SUMS.txt` (`41/41` entries verified `100%`) | 4,851 | `D073E9069CD4F6322CE058658CF9B1294210C65BCD0B139A74B1524A2773B58D` |
| `copy-parity-inventory.md` (`137` lines, UTF-8 no-BOM LF) | 23,087 | `4B879701FC9B824F63036074BD115CEC2CD56F60DC75BED0F1CB62A8420D8956` |
| `visual-qa-metrics.json` (`38/38` PNGs, settled fine/coarse `DEF-VIS-01..03`, overflow/contrast/raw-hex/motion/copy) | 1,900,920 | `F2A7D51E5CF3FC538543C6EBAD384622E7D7ED6F4C7FAE2AA3FC2A75F91AE112` |
| `focus-trap.json` (`6/6` Directory & Tasks desktop/mobile fine & coarse dirty-switch traces) | 16,525 | `559703700687E4AAA2A11BFDCDEDC6DA6AA36BD254390B377F3251DF23F11F8A` |

### 5.2 Rendered Screenshots (`38` PNGs: `19` Desktop `1440×900` + `19` Mobile `390×844`, `sRGB`, `1×`, `0` Duplicates)

| Scenario | Desktop (`1440×900`) SHA-256 | Mobile (`390×844`) SHA-256 |
|---|---|---|
| `assortment-assigned` | `847c0df6f099a9b9f71f46aaaf81083f9ce661be08891ff24875ed7d93433814` | `9601eb941c3a98f270a40262e6ef66ab72ffc407b215a870e5bc4a9af5b0a0d0` |
| `assortment-featured-excluded` | `0bc9baafbc772228b9de32c36047b459652d3d573ed05e62725b18671849a33b` | `d8ab8d64178cff99edb8269b34ee60bfd67974d61574e24598575882030d1b9e` |
| `assortment-published` | `1cb1b1070afcf23883bbf3ef40e6d821e8e4e8d2ed7faa33ef5bb67830e58d0e` | `f29ae10865888d11cf980da407a8070d7409be8d48bea3b8c19ffd3e1a19440f` |
| `automations-active-sites` *(new R2)* | `a5a54f832ecf1891b5787dda79d1234b09e89ed405f9782755212169eaf96e78` | `2714a8e21747374f0cbf41b79c4991a6151f62c1fae1e932c997444d419d1e18` |
| `directory-auto-delisted` | `781403d623e00f47ef8003ca22eb519596fbbaa57949e798d2eab82d7d50241a` | `6741de21d14e47a465b351902514e0b4b7216af2655bbcdcc985c8041921cdb9` |
| `directory-manual-delisted` | `ff0a586c9f4aeb89df7314e6a277c1a56a8d4ad427f4ac1ca9bf9be0670d2000` | `0a32301af05945fc65035487855fe0419b040e8d8893b455c8e9c02b81e4396e` |
| `directory-relist-required` | `48e9610a24f65d7879737dddb7fcd4709b9595ac016b1222c94976c967c68249` | `3df9b0f9850593aa24a22969847bfca1d4db2c1e702e962d4c23da739bae9e8b` |
| `directory-unlisted-listed` | `4a89766a1c52896f08f1df69a6ea9a1a2d59b631c253184d0f3a036d28b7f8e0` | `554573c5c0296975d61f3657d7f4a7a95f0780f9c8b80006a2992cf1bf8e783c` |
| `dirty-switch` | `a0237b508d8fe0a0d042dd9405b990c53ffdfd2df15c2d15089b174fb79e8eae` | `3ce103c7b81410275a3899739c20545d161527c4f58b8458b97779db2884d046` |
| `manual-hold-confirmation` | `0d488733cdb7435d6ca3710114f11315da2a05760d42818a1ec312009e03855d` | `94a1923c79887fe1829f1e58c074b4745a2c5d9a5605bacdf7c6984b3cb46e98` |
| `member-after-revoke` | `3bcc01ea0f97506a1c27480c884bfedce755556e5a2ff2854203fe76946819c3` | `f0c86168b16c3cc982a165b2e106c2397c435901a17a0b195b7a4bfde84454dd` |
| `member-site-access` | `482184f91064c487541eb71f5bf92381a713a288048a47a9e74f51907de4fb2f` | `115db8b7ecbd487960e040de0e07642430d7ef8eae8f1849ec8c6b6d91569dd9` |
| `member-source-denied` *(mobile re-framed)* | `9e540f29f43e6a45cd4fac8882f8d489ac3fada9ec91843884915d84fff07475` | `ba6cfe13b3ac1800b049d5b699e3425f8fa0dda8e4ba28c9c984508a1fbbc3f0` |
| `merchant-provenance` *(desktop re-framed)* | `4bb607a426c6e94979c7e3ff3e78f1cea02145fcb3810611d251036c383cbaca` | `802eb0bdb881ecfc9a8fff3bb1efa369111bd078878ca46f415d4ac7751b6cd2` |
| `relist-confirmation` | `df5d22f3ce6f3b2124e7f76a956a7a045619c076fc033008a1dd0f0ae3bfc681` | `d15524fc2573e3920ef1f2f489e5f1174997600dd6bdeb0982724950c02378b3` |
| `role-grants` *(mobile re-framed)* | `ddff056d085344534b4ff5e6ef32ad03ae6bcbda1346c4abba958bda9d98f3cf` | `f2976a801d97162ea8fbb74bdc9c9c5a9d08726179085e6278e7d88f6dc92f92` |
| `site-cap-error` | `0bcab713b27680ece13485b78ced44b0c430e42554ae056453af0f2c227bc030` | `0e88e1107a0a461337bccac97aa60ec48dd63a20079a918583158fb42ad30047` |
| `source-confirmation` | `10d3781efbbaa31fd0b41322da25e764743e07d5dfac1d9ba0c1910f459447ac` | `2cb111d5ade9334aba3eb2bc9a8dab5dd62a221d63e02ec246dde115e2a9cd96` |
| `tasks-linked-site` *(new R2)* | `21a9b8e429f1fd8180a5998213614c998db7116a981a6970a1a2ca317116532b` | `4217de2e32f9f1925d822279325a4996146dac1274f604b9bff19386876eb83d` |

---

## 6. Sign-Off Gate & Next Action

- **Sign-Off Status:** **HOLD ON `DEF-COPY-04`** — All `6/6` Round 1 blocking defects (`DEF-VIS-01`–`DEF-VIS-03`, `DEF-COPY-01`–`DEF-COPY-03`) are verified **CLOSED** and all `3/3` Round 1 framing items are **FIXED** on `e67023741ff9d44b53df1091aefbcd3bac79e8af` (visual & accessibility QA passes with `0` defects), but `1` newly surfaced residual copy defect (`DEF-COPY-04` in `app/src/domain/store.ts:893`) leaks raw `plan.linkedSiteId` and non-canonical `已下架`/`重新上架` into user-facing Tasks & Overview UI.
- **Next Action:** Submit `m2/s10-visual-qa-r2` to Role 2 for Track A governance decision on `DEF-COPY-04` (targeted one-line remediation in `app/src/domain/store.ts:893` + unit test before final zero-defect M2 sign-off, or explicit waiver/follow-up tracking if approved by Role 2 & Role 1).
