# M2-S1 UI Copy, WS1 Badge Token Contract & 3-Part Error Spec (Addendum A1 + Q1–Q7)

## 0. Metadata, Locked Inputs & Scope Fence

- **Slice / Owner:** `M2-S1` Art Copy Delta · `Art Director` (Track A — Milestone M2 Multi-Site Workspace + F24 Site-List Maintenance & Listing, Addendum A1 §5 build step 1)
- **Git Baseline:** `origin/main` `5363e5a552b1c7b38f078c64265f3ae989ef9638` (PR #56 `fffddb96` -> `ce6cb572` base S1 merged; PR #57 `1674158d` -> `5363e5a5` M2-R1 inbound request-limit removal merged)
- **Locked Read-Only Inputs (untouched):**
  - `artifacts/next-phase/m2-framework/m2-framework-converged.md` — SHA-256 `15A2890364CDF8A646333ECEE7A3F7CE8673740B416DEE57A53EA4B650A8E3F9` (§2, §3.4–§3.8, §4, §5, §6.1)
  - `artifacts/next-phase/m2-framework/m2-oq-decisions-20261212.md` — SHA-256 `1B7D41022F30CC79B86E1E4EC78C07829F0481C6E9DC0DDA667A07087E5118CA` (`OQ-1`–`OQ-9`)
  - `artifacts/next-phase/m2-framework/m2-size-limit-decision-20261212.md` — SHA-256 `FEA4D1656B75B4D5E34A94161BB931D93C4F4039B60039280390D8CD77047D58` (keep local-storage refusal only; remove inbound request-size limit)
  - `artifacts/next-phase/m2-framework/addendum-a1/a1-converged.md` — SHA-256 `6ADD6D2908CBF11256DDD26B44EEF19FCF87FE3A2711A16069511FCBE63C66D9` (§§2a–2f, §3, §4 L147, §5 L164)
  - `artifacts/next-phase/m2-framework/addendum-a1/a1-q-decisions-20261212.md` — SHA-256 `CB16486E6A7FCB44B63425795F81AA1CAC7B9B5A91C74049FA39A10C6D0C4A62` (`Q1`–`Q7`)
  - Base `M2-S1` copy spec (`m2-ui-copy-spec.md`, base revision) — SHA-256 `0549C6ED745F5402F0B5A59D8B1304FF68C9A4890052C65D450AA28240AE35D7`
  - `app/src/styles.css`, `app/src/p14ErrorCopy.ts`, `app/src/Icon.tsx`, `app/src/EmptyState.tsx`, `app/src/AsyncFeedback.tsx` at `origin/main@5363e5a5`
- **Recorded Ryan Decisions Governing `M2-S1` (All Resolved — Zero Open Questions):**
  - **`OQ-1 = B` + `Q4 = A`:** Internal operator directory inside Studio **plus** exportable static `sites-index.json` manifest served from tenant GET path `/sites/manifest` (`?download=1` downloads `sites-index.json`) for eligible `listed` sites only.
  - **`OQ-2 = B`:** Manager-only (`tenant:manage`) UTF-8 JSON merchant listing source (`GET`/`PUT /sites/listing-source`, contents-only, sparse `allowListing: false` veto) with immediate reconciliation on replacement/committed mutations plus 15-minute UTC automatic reconciliation (`system:scheduler`).
  - **`OQ-3 = B1` + `Q5 = B`:** Automatic curated listing (release-backed). A non-archived site becomes `active` (`启用中`) from its first saved release and retains `active` while release history exists; listing requires active lifecycle, `draft.generated === true`, `>= 1` effective `ready` assigned/published product, `>= 1` saved same-site release snapshot, and no source veto.
  - **`OQ-4 = B` + `Q6 = A` + `Q7 = A`:** Always require explicit human confirmation (`POST /sites/:siteId/relist` with `confirm: true` and revision in body `expectedRevision` or `If-Match`) to re-list after any auto-delist or manual hold. Reason codes use `ARCHIVED`, `DRAFT_NOT_GENERATED`, `NO_READY_PRODUCT`, `NO_SAVED_RELEASE`, `SOURCE_BLOCKED`, `MANUAL_HOLD`, plus post-recovery `RELIST_REQUIRED`.
  - **`OQ-5 = B` + `OQ-6 = B` + `Q1 = A`:** Preserve migrated `site-default` projection and hide non-default sites (`404 SITE_NOT_FOUND`) until explicitly granted. Scoped elevation/narrowing operates within the 6 non-administrative site permissions (never `tenant:manage`). Site AI generation requires `site:write`; `merchandiser` site projection is read-only (`workspace:read` only).
  - **`OQ-7 = A` + `Q3 = A`:** Restorable archive-only for all sites in M2 (zero physical deletion). Reserved `site-default` CAN be archived and restored (local archive state persisted, legacy targeting fixed, shared-only saves allowed while archived draft stays unchanged, direct archived draft edits blocked).
  - **`OQ-8 = B`:** Per-site assortment `publicationState` (`assigned`, `published` [explicit merchandising label only, no hosted effect], `excluded` [never effective]) and `featured` flag (emphasis without reordering `draft.productIds` or overriding exclusion).
  - **`OQ-9` + `Q2 = B` + Size-Limit Supplement:** 50 **non-archived** sites per tenant (`422 SITE_LIMIT_EXCEEDED`). Archiving frees a slot; a replacement can fill it; restoring an archived site when already at 50 non-archived sites fails atomically with `422 SITE_LIMIT_EXCEEDED` (same rule on local backup import). Keep only existing local-storage refusal (`LOCAL_STORAGE_BUDGET_UNITS`); inbound request-size limit removed by M2-R1 (PR #57), and zero new byte-size ceiling.
- **Hard Scope Boundary (Exclusions):**
  1. **Zero hard-delete copy:** Because `OQ-7 = A` is restorable archive-only, zero destructive-removal states, buttons, or recommendations exist in M2.
  2. **Zero inbound HTTP request-cap copy:** Removed by M2-R1 (PR #57); omitted completely.
  3. **Zero default-site archive-refusal copy:** Under `Q3 = A`, `site-default` is archivable and restorable; no archive-protection refusal exists.
  4. **Zero new byte-size ceiling or obsolete pending notes:** `STORAGE_BUDGET_EXCEEDED` preserves local `LOCAL_STORAGE_BUDGET_UNITS` refusal copy only and announces no new byte ceiling.
  5. **Zero raw un-tokenized color literals:** All color mappings reference only verified `:root` CSS custom properties in `app/src/styles.css@5363e5a5`; zero raw hex color strings appear anywhere in this spec or in `docs/ui-design-system.md` §8.
- **Source & Licence:** Original in-house `businesshub-studio` specification and `zh-CN` UI copy (Art Director master spec + accepted Copy Assistant supporting copy drafts `D:\assets\businesshub-studio\copy\m2-s1-supporting-copy-draft.md` and `D:\assets\businesshub-studio\copy\m2-s1-copy-delta-supporting-draft.md`); commercially usable, zero third-party excerpts.

---

## 1. Canonical Chinese Terminology (`zh-CN`)

All M2 surfaces (`M2-S7`, `M2-S8`, `M2-S9`, `M2-S10`) MUST use these terms verbatim. Do not substitute synonyms (`店铺` vs `站点`, `删除` vs `归档`, `上线` vs `收录`) across screens.

### 1.1 Core Concepts & Navigation Surfaces

| Concept / Route Context | Canonical `zh-CN` Term | Rule / Usage Note |
|---|---|---|
| Site (multi-site entity) | `站点` | Distinct from M3 hosted production storefront; keep all 6 top-level `viewSchema` routes intact. |
| Reserved default site (`site-default`) | `默认站点` | Immutable reserved ID; fallback name when `brand` is empty; archivable & restorable (`Q3 = A`). |
| Tenant-unique URL/export slug | `站点标识（slug）` | Lowercase alphanumeric + hyphen, 2–64 chars; prefixes `<site.slug>-v<version>.zip` / `<site.slug>-draft.zip`. |
| Site Directory (inside `site` view) | `站点目录` | Internal operator directory with search, lifecycle/listing filters, archive filter, and actions. |
| Active Site Switcher | `当前站点切换器` | User-local per `(accountId, tenantId)`; never mutates shared workspace selection. |
| Per-Site Assortment panel | `单站选品` | Ordered, deduplicated `draft.productIds` linked to shared tenant master catalog, with `publicationState` & `featured` flags (`OQ-8 = B`). |
| Merchant Listing Source & Reconciliation (`OQ-2 = B`) | `商户收录数据源与对账` | Manager-only (`tenant:manage`) UTF-8 JSON file replacement (`GET`/`PUT /sites/listing-source`), provenance bar, sparse veto, and 15-min UTC reconciliation (`system:scheduler`). |
| Exportable manifest (`OQ-1 = B`, `Q4 = A`) | `站点清单（sites-index.json）` | Served via `/sites/manifest` (`?download=1` downloads `sites-index.json`); eligible `已收录` sites only. |
| Per-Site Role Grants (`CloudWorkbench`) | `单站成员权限` | `owner`/`admin` grant CRUD (`GET /sites/:siteId/members`, `GET/PUT/DELETE .../members/:memberId/role`); never confers `tenant:manage`. |
| Saved release snapshot | `发布快照` | Immutable release record scoped to `siteId`; first saved release transitions a non-archived site to `启用中` (`Q5 = B`), and `>= 1` saved release is required for `OQ-3 = B1` listing. |
| Cross-view: Overview KPI rollup | `站点概览` / `已收录站点` | Rollup card inside `概览` showing active/listed site counts without adding top-level routes. |
| Cross-view: Tasks `linkedSiteId` jump | `前往关联站点` | Deep-links site readiness (`readiness:site:<siteId>`) and listing (`listing:site:<siteId>`) tasks to their target site. |
| Cross-view: Automations readiness scope | `覆盖 {count} 个启用站点` | Displays `scannedCount = activeSites.length` in `自动化`; skips archived sites. |

### 1.2 Lifecycle States (`lifecycle_status` — `Q5 = B`, `Q2 = B`, `Q3 = A`, `OQ-7 = A`)

| Domain Value | Canonical `zh-CN` Label | Meaning & Scope Rule |
|---|---|---|
| `draft` | `草稿` | Non-archived site with zero saved releases (`releases.length === 0`); counts toward the 50 non-archived site cap (`Q2 = B`); editable by authorized operators regardless of listing state. |
| `active` | `启用中` | Non-archived site derived from its **first saved release** and retaining `active` while release history exists (`Q5 = B`, applied on initialization and restore). Listing still requires both a saved release AND a generated draft (`draft.generated === true`), `>= 1` effective `ready` product, and no source veto. |
| `archived` | `已归档` | Soft-archived, hidden behind archive filter, read-only except lifecycle restore and derived catalog maintenance, auto-removed from curated listing; preserves identity, slug reservation, immutable release history, grants, audit, and holds; restorable via `恢复站点`. Does **NOT** count toward the 50-site cap (`Q2 = B`). Reserved `默认站点` (`site-default`) may also be archived and restored (`Q3 = A`). Zero physical delete in M2. |

### 1.3 Curated Listing States (`listing_state` — `§2d`, `OQ-3 = B1`, `OQ-4 = B`, `Q6 = A`, `Q7 = A`)

`§2d` defines three canonical `listing_state` values (`listed`, `unlisted`, `delisted`) plus explicit visual/text differentiation between automatic delist vs manual hold (`MANUAL_HOLD`) and the post-recovery `RELIST_REQUIRED` cue:

| Domain State / Cue | Canonical `zh-CN` Label | Meaning & Scope Rule |
|---|---|---|
| `listed` | `已收录` | Active site meeting all release-backed `OQ-3 = B1` predicates with no hold and no source veto; included in curated listing and `/sites/manifest` (`sites-index.json`). |
| `unlisted` | `未收录` | Never listed and no hold; automatic maintenance remains enabled until all eligibility predicates are first met (first eligibility transitions to `已收录`). Operators can open and edit the draft. |
| `delisted` (`listingDelistSource = 'auto'`) | `已移出收录` | Automatically removed from curated listing when an eligibility predicate breaks or merchant source sets `allowListing: false`; disables automatic listing, clears listing time, maintains task `listing:site:<siteId>`, and requires explicit human `确认重新收录` (`confirm: true`, `Q7 = A`) once recovered. |
| `delisted` (`listingDelistSource = 'manual'`, reason `MANUAL_HOLD`) | `已手动暂停收录` | Explicitly delisted/held by an authorized operator (`POST /sites/:siteId/delist`, even before first listing); disables automatic listing, survives reconciliation/uploads/releases/restores until cleared by explicit human `确认重新收录` (`confirm: true`). |
| Post-recovery cue (`delisted` + `canRelist = true`, reason `RELIST_REQUIRED`) | `待人工确认重新收录` | Displayed alongside the held status when all automatic blockers have cleared while the hold remains active; signals that an authorized operator with `site:list_manage` may now click `确认重新收录`. |

### 1.4 Canonical `Q6 = A` Reason Codes & Post-Recovery `RELIST_REQUIRED`

Evaluation precedence order under `a1-converged.md` §2d: `ARCHIVED` -> `DRAFT_NOT_GENERATED` -> `NO_READY_PRODUCT` -> `NO_SAVED_RELEASE` -> `SOURCE_BLOCKED` (plus explicit `MANUAL_HOLD`, and post-recovery `RELIST_REQUIRED` once automatic blockers clear):

| Reason Code (`Q6 = A`) | Short Badge / Chip Label | Full Explanatory Reason Sentence (`zh-CN`) | Trigger / Semantics |
|---|---|---|---|
| `ARCHIVED` | `站点已归档` | `当前站点已归档，请先恢复站点并满足收录条件后再确认重新收录。` | `lifecycle_status === 'archived'` |
| `DRAFT_NOT_GENERATED` | `尚未生成草稿` | `当前站点尚未生成有效草稿页面，请生成并保存草稿后继续。` | `draft.generated === false` |
| `NO_READY_PRODUCT` | `无有效已就绪选品` | `当前有效已就绪选品为 0，请在单站选品中保留并启用至少 1 件就绪商品。` | Effective `ready` assigned/published selection `=== 0` (incl. post-demotion, exclusion, or catalog deletion) |
| `NO_SAVED_RELEASE` | `尚无发布快照` | `当前站点尚无已保存的发布快照，请先发布一个版本快照。` | `releases.length === 0` |
| `SOURCE_BLOCKED` | `商户数据源禁收` | `商户收录数据源已将该站点设为禁收，需由管理员更新数据源解除限制。` | Merchant source (`PUT /sites/listing-source`) sets `allowListing: false` |
| `MANUAL_HOLD` | `已手动暂停收录` | `该站点已被操作员手动暂停收录，系统不会自动恢复，需手动确认重新收录。` | Explicit operator `POST /sites/:siteId/delist` hold |
| `RELIST_REQUIRED` | `待人工确认重新收录` | `当前已满足全部收录条件，但此前曾被移出收录，请由操作员确认重新收录。` | Automatic blockers cleared while hold remains; awaiting human `POST /sites/:siteId/relist` (`confirm: true`) |

### 1.5 Per-Site Assortment Product Flags (`OQ-8 = B`, `§2c`)

| Flag / Field | Domain Value | Canonical `zh-CN` Label | Meaning & Scope Rule |
|---|---|---|---|
| `publicationState` | `assigned` | `已分配` | Default / legacy inclusion; counts toward `OQ-3 = B1` and effective assortment when product is `ready`. |
| `publicationState` | `published` | `已标注展示` | Explicit merchandising label only (**no hosted storefront effect**); counts toward `OQ-3 = B1` and effective assortment when product is `ready`. |
| `publicationState` | `excluded` | `已排除` | Never effective; excluded from preview, readiness, new releases, and current export even when product is `ready` (always overrides `featured`). |
| `featured` | `true` | `主推` | Visual/merchandising emphasis on effective `ready` items without changing `draft.productIds` order or overriding `excluded`. |
| Demoted non-`ready` item | `status !== 'ready'` | `未就绪·已排除` | Retained in `draft.productIds` along with its `publicationState`/`featured` flags, but suppressed from preview, readiness, new releases, and current export until `ready` again. |
| Master catalog deletion | Catalog item removed | *(pruned atomically)* | Server-derived catalog deletion prunes affected selections and `site_product_flags` together and re-evaluates listing in the same transaction; historical release snapshots stay immutable. |

### 1.6 Scoped Site Permissions, Role Table & Anti-Lockout (`Q1 = A`, `§2b`)

#### A. Six Scoped Site Permissions (Maximum Delegatable Set)

| Permission Key | Canonical `zh-CN` Label | Execution Scope & Coupling Rule |
|---|---|---|
| `workspace:read` | `查看站点` | Directory, site detail, preview, and authorized manifest/ZIP exports for visible sites. |
| `site:write` | `编辑站点` | Site metadata (`name`/`slug`), draft edits, and per-site assortment + `productFlags`. |
| `site:list_manage` | `管理收录状态` | Explicit manual delist (`POST /sites/:siteId/delist`) and confirmed re-list (`POST /sites/:siteId/relist`). |
| `release:publish` | `发布站点版本` | Create immutable same-site release snapshots (`POST /sites/:siteId/releases`). |
| `ai:generate` | `生成站点 AI 内容` | **`Q1 = A` locked:** Requires **both** `site:write` and `ai:generate` (read-only projections cannot generate site copy). |
| `ai:accept` | `采纳/撤销站点 AI 建议` | Accept and revoke site AI suggestions; always requires **both** `site:write` and `ai:accept`. |

#### B. Canonical Site Role Capability Table (`Q1 = A` Locked)

| Role Key | Canonical `zh-CN` Label | Executable Site Capabilities | Key Rule |
|---|---|---|---|
| `viewer` | `只读访客` | `workspace:read` | Read-only site access. |
| `reviewer` | `审核员` | `workspace:read` | Read-only site access. |
| `merchandiser` | `商品运营` | `workspace:read` | **`Q1 = A`:** Read-only site projection; cannot generate site copy without an explicit site grant carrying `site:write` + `ai:generate`. |
| `editor` | `编辑员` | `workspace:read`, `site:write`, `ai:generate`, `ai:accept` | Draft/assortment editing and site AI generate/accept/revoke. |
| `operator` | `站点运营` | `workspace:read`, `site:write`, `site:list_manage`, `release:publish`, `ai:generate` | Operational publishing and listing control (`site:list_manage` added); no `ai:accept` and no `tenant:manage`. |

#### C. Grant Boundaries, Manager-Only Operations & Anti-Lockout

- **Explicit-grant visibility & replacement (`OQ-5 = B`, `OQ-6 = B`):** Without a per-site binding, a member's tenant role projects onto reserved `默认站点` (`site-default`) only; all non-default sites are hidden (`404 SITE_NOT_FOUND`) until explicitly granted. A per-site binding **replaces** the tenant-role projection for that site (never unions). Removing a binding restores the default projection rule.
- **Manager-only boundary (`owner` / `admin` retaining `tenant:manage`):** Only managers may create sites, archive/restore lifecycle, roll back a release (`release:rollback`), manage per-site role bindings, or read/replace the tenant merchant listing source. No per-site binding ever grants `tenant:manage`, master catalog operations, tenant workspace write, channel sync, automation, product AI, site creation, lifecycle control, or release rollback.
- **Anti-lockout & inactive actors:** `owner` and `admin` retain all 16 permissions and are protected from restriction or manager-role assignment through per-site grants (invalid attempts rejected with `422 VALIDATION_FAILED`). Inactive actors lose access immediately, and cleanup removes inactive bindings.

### 1.7 Canonical Action & Inline Cue Labels

| Control / Cue | Canonical `zh-CN` Label | Notes |
|---|---|---|
| Create site | `新建站点` | Primary CTA in Site Directory (hidden/disabled without `site:create` / manager access). |
| Rename / edit site metadata | `编辑站点信息` | Updates `name` / `slug` via `PATCH /sites/:siteId`. |
| Archive site (`OQ-7 = A`, `Q3 = A`) | `归档站点` | Opens confirmation modal (available for all non-archived sites including `默认站点`); primary button `确认归档`. |
| Restore archived site (`OQ-7 = A`, `Q2 = B`) | `恢复站点` | Restores archived site (subject to 50 non-archived site cap); preserves release history & audit logs. |
| Manual delist / hold (`§2d`) | `手动暂停收录` | Opens confirmation modal for `POST /sites/:siteId/delist`; sets `MANUAL_HOLD` (`auto_maintain_listing = 0`). |
| Explicit human re-list (`OQ-4 = B`, `Q7 = A`) | `确认重新收录` | Opens confirmation modal for `POST /sites/:siteId/relist` (`confirm: true` + revision). |
| Upload / replace merchant source (`OQ-2 = B`) | `上传并替换数据源` | Manager-only (`tenant:manage`) UTF-8 JSON file confirmation for `PUT /sites/listing-source`. |
| Export manifest (`OQ-1 = B`, `Q4 = A`) | `导出站点清单（sites-index.json）` | Triggers `GET /sites/manifest?download=1`; compact `BusyLabel` idle label `导出站点清单` in tight toolbars. |
| Switch active site | `切换站点` | Triggers unsaved-draft guard if active site draft is dirty. |
| Unsaved-draft guard buttons | `保存并切换` / `放弃更改并切换` / `取消` | Reuses `ReleaseUnsavedModal` focus trap + `Esc` topmost-layer pattern. |
| Excluded non-`ready` assortment product | Chip: `未就绪·已排除` · Caption: `暂不参与当前站点发布` | Retained in `draft.productIds` with its flags, excluded from effective assortment/preview/export/readiness. |
| Per-site role grant actions | `授予站点角色` / `移除站点角色` | `owner`/`admin` only; `owner`/`admin` protected from restriction; anti-lockout enforced. |
| Read-only site indicator | `只读` | Reuses `.status-chip.status-neutral` indicator paired with `<Icon name="help" />`. |

---

## 2. WS1 Badge Token Contract & Non-Color Cues

### 2.1 Verified `app/src/styles.css` Line Map on `origin/main` (`5363e5a5`)

Direct verification on `origin/main` (`5363e5a552b1c7b38f078c64265f3ae989ef9638`) confirms the active WS1 status tokens, `.status-chip` classes, and responsive/a11y rules reside at:

| CSS Construct | Verified Lines in `app/src/styles.css@5363e5a5` | Verified Tokens / Rules |
|---|---|---|
| Semantic status `:root` tokens | `32-51`, `124-128` | `--blue`/`--blue-soft`/`--blue-ink`/`--blue-border`, `--teal`/`--teal-soft`/`--teal-ink`/`--teal-border`, `--amber`/`--amber-soft`/`--amber-ink`/`--amber-border`, `--red`/`--red-soft`/`--red-ink`/`--red-border`, `--purple`/`--purple-soft`/`--purple-ink`/`--purple-border`, `--indigo`/`--indigo-soft`/`--indigo-border`, `--red-ink-strong`/`--red-soft-strong` |
| Neutral ink & surface `:root` tokens | `5-22` | `--ink-950`..`--ink-100`, `--canvas`, `--surface`, `--surface-soft`, `--line`, `--line-strong`, `--line-control` |
| `.status-chip` & `.status-*` classes | `557-563`, `1032`, `2530` | `.status-chip`, `.status-success`, `.status-warning`, `.status-neutral`, `.status-danger`, `.status-info` (`min-height: 24px; font-size: 11px;`) |
| 390px narrow-viewport hardening | `2485-2536` | Zero horizontal overflow; `.cloud-workbench .status-chip` wraps with `white-space: normal; max-width: 100%;` |
| Interactive hit-target floors | `2563-2586` | Desktop `>= 32px` icon / `>= 36px` text buttons; `<= 800px` or coarse pointer `>= 44x44px` |
| Reduced motion | `2588-2601` | `@media (prefers-reduced-motion: reduce)` neutralizes transforms |
| Inline hint / error helpers | `2607-2609` | `.field-hint` (`var(--ink-600)`), `.field-error` (`var(--red-ink)`), `aria-invalid="true"` |

### 2.2 WCAG AA Contrast & Non-Color Rules (Binding for `M2-S7`, `M2-S8`, `M2-S10`)

1. **Zero raw color literals:** M2 status badges MUST consume ONLY existing `:root` CSS custom properties from `app/src/styles.css@5363e5a5`. Never introduce new raw color values.
2. **WCAG AA `>= 4.5:1` foreground ink rule:** On `11px–12px` badge text and `12×12` icons over `--*-soft` backgrounds, M2 badges MUST use darker `--*-ink` foreground tokens (`var(--teal-ink)`, `var(--amber-ink)`, `var(--red-ink)`, `var(--blue-ink)`, `var(--purple-ink)`, `var(--ink-600)`, `var(--ink-700)`, `var(--indigo)`) rather than mid-tone accent tokens (`var(--teal)`, `var(--amber)`, `var(--red)`), paired with a `1px` `--*-border` stroke for low-vision shape clarity:
   - `var(--teal-ink)` on `var(--teal-soft)`: **5.59:1** (`PASS >= 4.5:1`)
   - `var(--amber-ink)` on `var(--amber-soft)`: **5.63:1** (`PASS >= 4.5:1`)
   - `var(--red-ink)` on `var(--red-soft)`: **5.66:1** (`PASS >= 4.5:1`)
   - `var(--blue-ink)` on `var(--blue-soft)`: **6.10:1** (`PASS >= 4.5:1`)
   - `var(--purple-ink)` on `var(--purple-soft)`: **6.15:1** (`PASS >= 4.5:1`)
   - `var(--indigo)` on `var(--indigo-soft)`: **5.27:1** (`PASS >= 4.5:1`)
   - `var(--ink-600)` on `var(--ink-100)`: **5.21:1** (`PASS >= 4.5:1`)
   - `var(--ink-700)` on `var(--surface-soft)`: **7.77:1** (`PASS >= 4.5:1`)
3. **Mandatory Icon + Label Non-Color Cue:** Every active M2 status badge MUST render an inline SVG `<Icon name="..." size={12} strokeWidth={1.8} />` from `app/src/Icon.tsx` (`aria-hidden="true"`, inheriting `currentColor`) **alongside** its canonical Chinese label inside `.status-chip` (never a bare colored dot `<i>` alone and never color alone).

### 2.3 Canonical Status Badge Token Mapping Table

All `<Icon>` names below are verified members of `IconName` in `app/src/Icon.tsx@5363e5a5` (`lines 5-38`).

| Category & State / Cue | Canonical `zh-CN` Label | Base & Semantic Class | Foreground Token | Background Token | Border Token & Style | Non-Color `<Icon>` (`app/src/Icon.tsx`) | Verified Contrast |
|---|---|---|---|---|---|---|---|
| Lifecycle: `draft` | `草稿` | `.status-chip.status-neutral` | `var(--ink-600)` | `var(--ink-100)` | `1px solid var(--line-strong)` | `pen` | `5.21:1` |
| Lifecycle: `active` (`Q5 = B`) | `启用中` | `.status-chip.status-info` | `var(--blue-ink)` | `var(--blue-soft)` | `1px solid var(--blue-border)` | `globe` | `6.10:1` |
| Lifecycle: `archived` (`Q3 = A`) | `已归档` | `.status-chip.status-neutral` | `var(--ink-700)` | `var(--surface-soft)` | `1px dashed var(--line-strong)` | `layers` | `7.77:1` |
| Listing (`§2d`): `listed` | `已收录` | `.status-chip.status-success` | `var(--teal-ink)` | `var(--teal-soft)` | `1px solid var(--teal-border)` | `check` | `5.59:1` |
| Listing (`§2d`): `unlisted` | `未收录` | `.status-chip.status-neutral` | `var(--ink-600)` | `var(--ink-100)` | `1px solid var(--line-strong)` | `circle` | `5.21:1` |
| Listing (`§2d`): `delisted` (auto) | `已移出收录` | `.status-chip.status-danger` | `var(--red-ink)` | `var(--red-soft)` | `1px solid var(--red-border)` | `alert` | `5.66:1` |
| Listing (`§2d`): `delisted` (`MANUAL_HOLD`) | `已手动暂停收录` | `.status-chip.status-warning` | `var(--amber-ink)` | `var(--amber-soft)` | `1px solid var(--amber-border)` | `pause` | `5.63:1` |
| Listing (`§2d` / `Q6 = A`): `RELIST_REQUIRED` | `待人工确认重新收录` | `.status-chip.status-info` | `var(--blue-ink)` | `var(--blue-soft)` | `1px solid var(--blue-border)` | `repeat` | `6.10:1` |
| Reason (`Q6 = A`): `ARCHIVED` | `站点已归档` | `.status-chip.status-neutral` | `var(--ink-700)` | `var(--surface-soft)` | `1px dashed var(--line-strong)` | `layers` | `7.77:1` |
| Reason (`Q6 = A`): `DRAFT_NOT_GENERATED` | `尚未生成草稿` | `.status-chip.status-warning` | `var(--amber-ink)` | `var(--amber-soft)` | `1px solid var(--amber-border)` | `pen` | `5.63:1` |
| Reason (`Q6 = A`): `NO_READY_PRODUCT` | `无有效已就绪选品` | `.status-chip.status-warning` | `var(--amber-ink)` | `var(--amber-soft)` | `1px solid var(--amber-border)` | `package` | `5.63:1` |
| Reason (`Q6 = A`): `NO_SAVED_RELEASE` | `尚无发布快照` | `.status-chip.status-warning` | `var(--amber-ink)` | `var(--amber-soft)` | `1px solid var(--amber-border)` | `clock` | `5.63:1` |
| Reason (`Q6 = A`): `SOURCE_BLOCKED` | `商户数据源禁收` | `.status-chip.status-danger` | `var(--red-ink)` | `var(--red-soft)` | `1px solid var(--red-border)` | `alert` | `5.66:1` |
| Assortment (`OQ-8 = B`): `assigned` | `已分配` | `.status-chip.status-neutral` | `var(--ink-600)` | `var(--ink-100)` | `1px solid var(--line-strong)` | `package` | `5.21:1` |
| Assortment (`OQ-8 = B`): `published` | `已标注展示` | `.status-chip.status-success` | `var(--teal-ink)` | `var(--teal-soft)` | `1px solid var(--teal-border)` | `check-square` | `5.59:1` |
| Assortment (`OQ-8 = B`): `excluded` | `已排除` | `.status-chip.status-danger` | `var(--red-ink)` | `var(--red-soft)` | `1px solid var(--red-border)` | `x` | `5.66:1` |
| Assortment (`OQ-8 = B`): `featured` | `主推` | `.status-chip.status-info` | `var(--purple-ink)` | `var(--purple-soft)` | `1px solid var(--purple-border)` | `sparkles` | `6.15:1` |
| Assortment: non-`ready` demoted | `未就绪·已排除` | `.status-chip.status-warning` | `var(--amber-ink)` | `var(--amber-soft)` | `1px solid var(--amber-border)` | `clock` | `5.63:1` |
| Reserved default site tag | `默认站点` | `.status-chip.status-info` | `var(--indigo)` | `var(--indigo-soft)` | `1px solid var(--indigo-border)` | `check-square` | `5.27:1` |
| Capability: read-only site | `只读` | `.status-chip.status-neutral` | `var(--ink-600)` | `var(--ink-100)` | `1px solid var(--line-strong)` | `help` | `5.21:1` |

---

## 3. Empty, Loading, Denied & Retry State Copy (6 M2 Surfaces) & Confirmation Dialogs

Aligned with `docs/ui-design-system.md` §5, `app/src/EmptyState.tsx` (`role="status"`, icon + title + description + action), and `app/src/AsyncFeedback.tsx` (`BusyLabel` + `SkeletonRegion` with `.async-pending` / `.skeleton-stack` / `.skeleton-bar` and `aria-busy="true"`). Supporting copy candidates drafted by `Copy Assistant` (`m2-s1-supporting-copy-draft.md` and `m2-s1-copy-delta-supporting-draft.md`) and accepted by `Art Director` (see §6).

### 3.1 Surface 1: 站点目录 (`Site Directory`)

- **Empty — first-use / no accessible sites** (`EmptyState` icon `"layers"`):
  - `title`: `暂无可用站点`
  - `description`: `新建站点后可集中维护站点信息、单站选品与收录状态。`
  - `action`: `新建站点` *(omit CTA if caller lacks `site:create`)*
- **Empty — filter / search no-match** (`EmptyState` icon `"layers"`, `compact`):
  - `title`: `未找到匹配的站点`
  - `description`: `当前筛选或搜索条件下没有站点记录，请调整条件后重试。`
  - `action`: `清空筛选条件`
- **Loading (`BusyLabel` + `SkeletonRegion`):**
  - `idle`: `刷新站点目录` · `active`: `刷新目录中…`
  - `>3s stage hint`: `正在读取站点目录与收录状态，请稍候。`
  - `skeleton`: Render `<SkeletonRegion>` (`.async-pending` / `.skeleton-stack` / `.skeleton-bar`) matching directory rows; no spinner-only wording.
- **Denied / Read-Only:**
  - *Denied target site (uniform non-disclosure)*: `title` `无法访问所选站点` · `description` `当前账号无法查看或操作该站点，请联系租户管理员确认权限。` · `nextStep` `返回站点目录`
  - *Read-only directory*: `title` `当前仅可浏览站点目录` · `description` `当前账号仅具备查看权限，无法新建站点或调整目录状态。` · `nextStep` `联系管理员授权`
- **Retry / Transient Failure:**
  - `title`: `站点目录加载失败`
  - `description`: `暂时无法获取最新站点列表，未保存的本地更改仍保留在当前设备。`
  - `retryCta`: `重新加载`

### 3.2 Surface 2: 当前站点切换器 (`Active Site Switcher`)

- **Empty — no other switchable sites** (`EmptyState` icon `"layers"`, `compact`):
  - `title`: `暂无可切换站点`
  - `description`: `当前仅存在默认站点或尚未获得其他站点权限，可先新建站点。`
  - `action`: `新建站点` *(omit CTA if caller lacks `site:create`)*
- **Empty — switcher search no-match:**
  - `title`: `未找到目标站点`
  - `description`: `没有符合当前关键词的站点，请修改名称或清空搜索词。`
  - `action`: `清空搜索词`
- **Loading (`BusyLabel` + `SkeletonRegion`):**
  - `idle`: `切换站点` · `active`: `切换站点中…`
  - `>3s stage hint`: `正在加载目标站点草稿与选品数据，请稍候。`
  - `skeleton`: Keep workspace shell mounted; render `<SkeletonRegion>` (`.skeleton-bar`) in target site header and preview region with `aria-busy="true"`.
- **Denied / Read-Only:**
  - *Denied target site (uniform non-disclosure)*: `title` `无法访问所选站点` · `description` `当前账号无法查看或操作该站点，系统已保留当前工作上下文。` · `nextStep` `切换至默认站点`
  - *Read-only active site*: `title` `当前站点为只读视图` · `description` `当前账号可浏览该站点配置，但无法保存修改或切换收录状态。` · `nextStep` `切换其他站点`
- **Retry / Transient Failure:**
  - `title`: `站点切换未完成`
  - `description`: `网络异常导致未能加载目标站点，当前草稿的本地更改已保留。`
  - `retryCta`: `重试切换`

### 3.3 Surface 3: 单站选品 (`Per-Site Assortment` — `OQ-8 = B`)

- **Empty — no assigned products** (`EmptyState` icon `"package"`):
  - `title`: `当前站点暂无选品`
  - `description`: `从主目录加入已就绪商品后，即可编排展示顺序并用于站点发布。`
  - `action`: `添加已就绪商品`
- **Empty — filter / search no-match** (`EmptyState` icon `"package"`, `compact`):
  - `title`: `未找到匹配的选品`
  - `description`: `当前筛选条件下暂无已关联商品，请调整状态筛选或关键词。`
  - `action`: `重置选品筛选`
- **Loading (`BusyLabel` + `SkeletonRegion`):**
  - `idle`: `保存选品` · `active`: `保存选品中…`
  - `>3s stage hint`: `正在校验商品就绪状态并更新站点选品，请稍候。`
  - `skeleton`: Render `<SkeletonRegion>` (`.skeleton-bar`) rows during initial assortment fetch; preserve button width via `BusyLabel`.
- **Denied / Read-Only:**
  - *Denied target site (uniform non-disclosure)*: `title` `无法访问所选站点` · `description` `当前账号无法查看或操作该站点，无法读取单站选品列表。` · `nextStep` `返回站点目录`
  - *Read-only assortment*: `title` `单站选品当前为只读` · `description` `当前账号缺少站点编辑权限，可查看选品顺序但无法增删商品。` · `nextStep` `联系管理员授权`
- **Retry / Transient Failure:**
  - `title`: `选品保存未能完成`
  - `description`: `保存单站选品时发生连接中断，已调整的商品顺序已保留在本地。`
  - `retryCta`: `重新保存`
- **Assortment Flags, Demotion & Catalog Pruning Microcopy (`OQ-8 = B`, `.field-hint`):**
  - `已分配` (`assigned`): `按既有单站选品规则纳入当前站点，满足已就绪条件时计入有效选品。`
  - `已标注展示` (`published`): `仅作运营展示标记，商品已就绪时才计入有效选品，不会将站点发布到线上。`
  - `已排除` (`excluded`): `明确移出当前站点有效选品，不参与预览、发布快照与清单收录统计。`
  - `主推` (`featured`): `仅对有效已就绪选品做重点强调标记，不改变原有排序，也不能覆盖已排除状态。`
  - *Demotion (`ready` -> non-`ready`)* (`未就绪·已排除` / `暂不参与当前站点发布`): `商品降为非已就绪后仍保留在草稿与原有选品标记中，但会从预览、就绪巡检、新发布快照与站点清单导出中屏蔽。`
  - *Master catalog removal pruning*: `主目录商品被移除后，单站选品及选品标记将同步清除并重算收录状态；已保存的发布快照内容保持不变。`

### 3.4 Surface 4: 商户收录数据源与对账 (`Merchant Listing Source & Reconciliation` — `OQ-2 = B`)

- **Empty — first-use / no source uploaded yet (`GET /sites/listing-source` returns `null`)** (`EmptyState` icon `"upload"`):
  - `title`: `尚未上传收录数据源`
  - `description`: `上传商户 UTF-8 JSON 数据源后，系统将按配置生效禁收规则并每 15 分钟自动对账。`
  - `action`: `上传并替换数据源`
- **Empty — search / filter no-match in veto list** (`EmptyState` icon `"layers"`, `compact`):
  - `title`: `未找到匹配的禁收记录`
  - `description`: `当前搜索或筛选条件下没有匹配的站点禁收记录，请调整条件后查看。`
  - `action`: `清空筛选条件`
- **Loading (`BusyLabel` + `SkeletonRegion`):**
  - `idle`: `上传并替换数据源` · `active`: `校验并替换中…`
  - `>3s stage hint`: `正在校验数据源格式与站点收录规则，请稍候。`
  - `skeleton`: Render `<SkeletonRegion>` (`.async-pending` / `.skeleton-stack` / `.skeleton-bar`, `aria-busy="true"`) matching the provenance bar and veto table rows; preserve button width via `BusyLabel`.
- **Denied — non-manager (`tenant:manage` required; non-managers cannot read or replace):**
  - `title`: `无权访问收录数据源`
  - `description`: `仅具备租户管理权限的管理员可查看或替换商户收录数据源，其余成员无权读取。`
  - `nextStep`: `联系管理员授权`
- **Retry / Transient Failure:**
  - `title`: `数据源加载或提交失败`
  - `description`: `暂时无法读取或替换商户收录数据源，上一版已生效快照与站点草稿均未受影响。`
  - `retryCta`: `重新加载`
- **Provenance, Sparse Veto & Reconciliation Microcopy (`§2a`):**
  - *Provenance bar*: `数据源版本 v{revision} · 更新人 {updatedBy} · 更新时间（UTC）{updatedAt}`
  - *Identical retry retention*: `重复提交相同版本与内容时返回成功并保留原有更新人、更新时间（UTC）及版本号。`
  - *Empty array clears external vetoes (`sites: []`)*: `上传空数组（sites: []）将清除全部外部禁收限制，但已暂停或已移出收录站点仍需人工确认。`
  - *Sparse veto rule*: `仅显式标为禁收（allowListing: false）触发限收；未列入站点不受限，不隐藏草稿也不改站点内容。`
  - *15-minute UTC automatic reconciliation (`system:scheduler`)*: `数据源替换或站点相关更改提交后立即对账，系统运行期间每 15 分钟再对账一次。未暂停且从未收录的站点首次满足条件时自动收录。已收录站点不再满足条件时自动移出，恢复条件后需人工确认重新收录。`

### 3.5 Surface 5: 站点清单导出 (`Static Manifest Export` · `/sites/manifest` — `OQ-1 = B`, `Q4 = A`)

- **Empty — no eligible listed sites (`已收录`)** (`EmptyState` icon `"layers"`):
  - `title`: `暂无可导出站点`
  - `description`: `当前没有状态为已收录的站点，请先发布站点版本并完成收录。`
  - `action`: `查看站点目录`
- **Empty — filter no-match:**
  - `title`: `未找到可导出条目`
  - `description`: `当前筛选条件下没有已收录站点，请重置筛选后查看可导出清单。`
  - `action`: `重置筛选条件`
- **Loading (`BusyLabel` + `SkeletonRegion`):**
  - `idle`: `导出站点清单` *(primary full control uses `导出站点清单（sites-index.json）`)* · `active`: `生成清单中…`
  - `>3s stage hint`: `正在汇总已收录站点与发布版本信息，请稍候。`
  - `skeleton`: Render `<SkeletonRegion>` summary rows while assembling the manifest payload.
- **Denied / Read-Only:**
  - `title`: `无法导出站点清单`
  - `description`: `当前账号无法查看或操作可导出站点，请联系租户管理员确认授权。`
  - `nextStep`: `联系管理员授权`
- **Retry / Transient Failure:**
  - `title`: `清单导出未成功`
  - `description`: `生成站点清单文件时发生中断，原有站点与收录配置均未受影响。`
  - `retryCta`: `重新导出`
- **Export Scope, Empty `sites:[]` & Toast Microcopy (`§2e`, `Q4 = A`):**
  - *Scope caption*: `仅导出有权限的已收录站点紧凑 JSON，不含草稿、租户成员、数据源、原因、凭据或隐藏总数，且不部署也不改变收录。`
  - *Download route hint*: `调用 /sites/manifest?download=1 下载 sites-index.json，每次校验可见权限。`
  - *Empty result (`sites:[]`) feedback*: `当前没有满足导出条件的已收录站点，已返回空清单（sites:[]）；请先确认站点启用、有发布快照且未被禁收或暂停。`
  - *Success toast*: `已导出站点清单（sites-index.json），共包含 {count} 个已收录站点。`

### 3.6 Surface 6: 单站成员权限 (`Per-Site Role Grants` in `CloudWorkbench` — `Q1 = A`)

- **Empty — no explicit per-site grants** (`EmptyState` icon `"repeat"`):
  - `title`: `暂无单站权限配置`
  - `description`: `尚未为该站点单独指派成员角色，可授予非管理员成员对应权限。`
  - `action`: `授予站点角色`
- **Empty — member search/filter no-match:**
  - `title`: `未找到匹配成员`
  - `description`: `当前搜索或角色筛选下没有成员记录，请调整条件后查看。`
  - `action`: `清空筛选条件`
- **Loading (`BusyLabel` + `SkeletonRegion`):**
  - `idle`: `刷新权限列表` · `active`: `加载权限中…`
  - `>3s stage hint`: `正在读取站点成员角色与生效权限，请稍候。`
  - `skeleton`: Render `<SkeletonRegion>` member rows before bindings arrive; keep grant action buttons fixed-width.
- **Denied / Read-Only:**
  - *Denied target site (uniform non-disclosure)*: `title` `无法访问所选站点` · `description` `当前账号无法查看或操作该站点，无法查看或变更成员权限。` · `nextStep` `返回站点目录`
  - *Non-manager*: title 单站成员权限管理不可用 · description 仅租户所有者和管理员可查看或更改单站成员角色列表。 · nextStep 联系租户管理员
- **Retry / Transient Failure:**
  - `title`: `权限列表加载失败`
  - `description`: `暂时无法获取站点成员权限，未保存的角色调整仍保留在当前表单。`
  - `retryCta`: `重新加载`
- **Role Projection, Boundary & Anti-Lockout Microcopy (`§2b`, `Q1 = A`):**
  - *Explicit-grant visibility*: `除默认站点外，其余站点在显式授予单站成员权限前对非管理员隐藏；单站授权将替换而非叠加租户角色投影。`
  - *`merchandiser` (`商品运营`) read-only projection*: `商品运营（merchandiser）在站点维度为只读，未获授予含站点写入权限的角色前不可生成站点文案。`
  - *Manager-only boundary*: `单站角色仅作用于所选站点，不会授予租户管理（tenant:manage）、主目录管理、自动化、新建或归档站点与发布回滚权限。`
  - *Anti-lockout & inactive actors*: `租户所有者与管理员受防锁定保护，不可通过单站权限受限或降级；停用成员将立即失去全部站点访问权限。`

### 3.7 Confirmation Dialogs & Guard Microcopy

All confirmation dialogs below MUST reuse the `ReleaseUnsavedModal` focus trap, `Esc` topmost-layer dismissal, and focus restoration contract.

1. **Active Site Switcher Unsaved-Draft Modal:**
   - `title`: `当前站点有未保存的更改`
   - `body`: `切换站点前请先保存草稿改动；若选择放弃，未保存的本地编辑将被清除。`
   - `buttons`: `保存并切换` (primary) · `放弃更改并切换` (danger/secondary) · `取消` (ghost)
2. **Archive Site Confirmation Modal (`OQ-7 = A`, `Q2 = B`, `Q3 = A`):**
   - `title`: `归档所选站点`
   - `body`: `归档后站点将设为只读，保留发布历史与审计记录，并释放 1 个非归档站点名额。已收录的站点将移出收录。有空余名额时可恢复站点。`
   - `defaultSiteNote` *(displayed when archiving `默认站点` / `site-default`, `Q3 = A`)*: `默认站点归档后仍可接收共享工作区保存且不改旧路由指向，但其已归档草稿将冻结，禁止直接编辑。`
   - `buttons`: `确认归档` (danger) · `取消` (secondary)
3. **Restore Archived Site Confirmation Modal (`OQ-7 = A`, `Q2 = B`, `Q5 = B`, `OQ-4 = B`):**
   - `title`: `恢复已归档站点`
   - `body`: `非归档站点已达 50 个时，恢复将失败且数据不变。恢复后，有发布快照的站点为启用中，否则为草稿。已移出收录或已手动暂停收录的站点满足条件后需人工确认重新收录。其他站点首次满足条件时自动收录。`
   - `buttons`: `恢复站点` (primary) · `取消` (secondary)
4. **Manual Delist / Hold Confirmation Modal (`POST /sites/:siteId/delist`, `§2d`):**
   - `title`: `确认手动暂停收录`
   - `body`: `确认后将立即移出收录并关闭自动维护，草稿与发布历史完整保留；系统将同步维护关联待办，直至人工确认重新收录。`
   - `buttons`: `手动暂停收录` (danger/warning) · `取消` (secondary)
5. **Explicit Human Re-List Confirmation Modal (`POST /sites/:siteId/relist` carrying `confirm: true` + `expectedRevision` or `If-Match`, `OQ-4 = B`, `Q7 = A`):**
   - `title`: `确认重新收录站点`
   - `body`: `经人工确认后将恢复为已收录并重启自动收录维护，同时关闭关联收录任务。` *(API contract: submit literal `confirm: true` alongside `expectedRevision` or `If-Match`.)*
   - `blockedPreviewHint` *(shown when `canRelist === false`, followed by live `Q6 = A` blocker chips & reason sentences)*: `当前仍存在未解除的阻塞条件，请先处理下方实时原因后再确认重新收录：`
   - `buttons`: `确认重新收录` (primary; disabled when blocked) · `取消` (secondary)
6. **Merchant Source File Replacement Confirmation Modal (`PUT /sites/listing-source`, `OQ-2 = B`):**
   - `title`: `确认替换商户收录数据源`
   - `body`: `仅读取所选 UTF-8 JSON 文件内容并整份替换当前快照，不访问本地路径、外部链接或后台文件。`
   - `buttons`: `上传并替换数据源` (primary) · `取消` (secondary)

---

## 4. 3-Part Error Copy Specification (`p14ErrorCopy` Format)

Follows `app/src/p14ErrorCopy.ts` (VS-COPY-05):
- **Structure:** `<Part 1: What happened + data-preservation state>，<Part 2: Why (user-safe cause)>。<Part 3: Concrete next action>。`
- **Hard Security & Fidelity Rules:**
  - **NEVER** interpolate raw `err.message`, server stack traces, SQL errors, or hidden `siteId` values into user-visible strings.
  - **NEVER** leak whether a target site does not exist vs exists-but-is-hidden on `404 SITE_NOT_FOUND`.
  - Optional diagnostic `traceId` may only appear inside a secondary `复制诊断信息` control (`docs/ui-design-system.md` §1.2 / §5.2), never inside the primary 3-part sentence.
  - **Omitted by design:** Zero inbound HTTP request-cap copy (removed by M2-R1 PR #57), zero hard-delete copy (`OQ-7 = A`), and zero default-site archive-refusal copy (`Q3 = A`).

| # | Error Code | HTTP / Source | Part 1 (What Happened + Preservation) | Part 2 (Why, User-Safe) | Part 3 (Next Action) | Canonical 3-Part `zh-CN` Copy | Scope / Policy Note |
|---|---|---|---|---|---|---|---|
| 1 | `SLUG_DUPLICATE` | `422` (`POST`/`PATCH /sites`) | `站点信息未保存` | `当前租户下已有相同站点标识（slug），已填表单内容已保留` | `请更换为唯一的英文短横线标识后重新提交` | `站点信息未保存，当前租户下已有相同站点标识（slug），已填表单内容已保留。请更换为唯一的英文短横线标识后重新提交。` | Applies on create & rename/update; keeps user form input intact. |
| 2 | `SITE_NOT_FOUND` | `404` (`GET`/`PATCH`/actions/`sourceSiteId`/source unknown ID) | `无法访问所选站点` | `当前账号无法查看或操作该站点，原工作区内容未变` | `请返回站点目录选择可访问站点，或联系租户管理员确认授权` | `无法访问所选站点，当前账号无法查看或操作该站点，原工作区内容未变。请返回站点目录选择可访问站点，或联系租户管理员确认授权。` | **Uniform non-disclosure**: identical for nonexistent, cross-tenant, and hidden/unauthorized sites; echoes zero site IDs. |
| 3 | `PERMISSION_DENIED` | `403` (visible site / legacy `/workspace` / role grants / merchant source) | `本次站点操作未执行` | `当前账号缺少该站点的对应操作权限，本地内容未变` | `请切换至有权限的站点或账号，或联系租户管理员调整单站成员权限` | `本次站点操作未执行，当前账号缺少该站点的对应操作权限，本地内容未变。请切换至有权限的站点或账号，或联系租户管理员调整单站成员权限。` | Used when caller is denied an action on a visible site, restricted legacy `/workspace` write. For manager-only operations use this separate message instead of the site-level guidance — 本次操作未执行，本地内容未变。当前账号没有租户管理权限。请联系租户所有者或管理员处理。 |
| 4 | `VERSION_CONFLICT` | `409` (`PATCH`/archive/restore/delist/relist/grant) | `站点修改未提交` | `云端站点版本已更新，当前未保存的本地编辑已完整保留在页面中` | `请先重新加载最新版本核对差异，再重新应用并保存` | `站点修改未提交，云端站点版本已更新，当前未保存的本地编辑已完整保留在页面中。请先重新加载最新版本核对差异，再重新应用并保存。` | Confirms local edits are kept and guides reload-before-reapply (`a1-converged.md` §2). |
| 5 | `IDEMPOTENCY_KEY_CONFLICT` | `409` (`POST /sites` or idempotent write mismatch) | `本次提交已被安全拦截` | `相同提交标识与已有请求内容不一致，未重复创建或改动站点` | `请刷新站点目录核对是否已生成目标站点，再发起新请求` | `本次提交已被安全拦截，相同提交标识与已有请求内容不一致，未重复创建或改动站点。请刷新站点目录核对是否已生成目标站点，再发起新请求。` | Never exposes cached receipt from a different actor or payload. |
| 6 | `STORAGE_BUDGET_EXCEEDED` | Local `LOCAL_STORAGE_BUDGET_UNITS` refusal only (`M2-S6a`, `app/src/domain/releaseHistory.ts:98-99`) | `本地保存未完成且页面编辑与历史快照已保留` | `当前工作区数据超出本地存储空间预算` | `请先导出工作区备份，或精简未保存草稿后再试` | `本地保存未完成且页面编辑与历史快照已保留，当前工作区数据超出本地存储空间预算。请先导出工作区备份，或精简未保存草稿后再试。` | Preserves existing local-storage refusal only; announces **no** new byte-size ceiling (M2-R1 removed inbound request-size cap). |
| 7 | `SITE_LIMIT_EXCEEDED` | `422` (`Q2 = B` 50 non-archived cap on create / copy / restore / local import) | `站点创建、恢复或导入未完成且现有数据已保留` | `本次操作将使租户的非归档站点超过 50 个` | `请先归档闲置站点释放名额，或复用现有站点后再试` | `站点创建、恢复或导入未完成且现有数据已保留，本次操作将使租户的非归档站点超过 50 个。请先归档闲置站点释放名额，或复用现有站点后再试。` | `Q2 = B` aligned: archiving frees a slot; restore/import at 50 fails atomically; never suggests physical deletion (`OQ-7 = A`). |
| 8 | `VALIDATION_FAILED` | `422` (invalid input / `productFlags` / unready or duplicate product IDs / bad source schema / missing `confirm: true` / invalid role grant or manager anti-lockout) | `本次提交未保存且原有配置与草稿已保留` | `输入字段、选品标记、数据源格式、确认项或角色参数不符合规范` | `请按页面提示核对修正后重新提交` | `本次提交未保存且原有配置与草稿已保留，输入字段、选品标记、数据源格式、确认项或角色参数不符合规范。请按页面提示核对修正后重新提交。` | Pair with field-level `.field-error` (`aria-invalid="true"`) where a specific control failed validation. |
| 9 | `REVOKE_CONFLICT` | `409` (`§4` L147/L151 — site AI suggestion revoke conflict vs newer revision or already processed suggestion) | `AI 建议撤销未执行且站点当前内容已保留` | `该建议已被处理或站点版本已更新` | `请刷新站点详情核对最新建议状态与版本后再试` | `AI 建议撤销未执行且站点当前内容已保留，该建议已被处理或站点版本已更新。请刷新站点详情核对最新建议状态与版本后再试。` | Ensures operators inspect latest site revision/suggestion state before retrying. |
| 10 | `SITE_ALREADY_LISTED` | `409` (`§2d` `POST /sites/:siteId/relist` on an already `listed` site) | `重新收录操作未重复执行且站点数据未变` | `该站点当前已处于已收录状态` | `请刷新站点目录查看最新收录状态，无需重复确认` | `重新收录操作未重复执行且站点数据未变，该站点当前已处于已收录状态。请刷新站点目录查看最新收录状态，无需重复确认。` | Idempotent UX guidance without modifying listing state. |
| 11 | `SITE_NOT_ELIGIBLE_FOR_LISTING` | `422` (`§2d` `POST /sites/:siteId/relist` when unheld or live blockers remain) | `站点暂未转为已收录且当前草稿与历史已保留` | `该站点未处于待确认状态或仍有未解除的收录阻塞项` | `请先按页面展示的实时原因逐项处理后再确认重新收录` | `站点暂未转为已收录且当前草稿与历史已保留，该站点未处于待确认状态或仍有未解除的收录阻塞项。请先按页面展示的实时原因逐项处理后再确认重新收录。` | Render live `Q6 = A` blocker chips & reason sentences directly below the alert banner. |

商户数据源版本冲突（409）：数据源未替换，原有快照已保留。提交的版本与当前内容冲突、版本过旧或跳过了下一版本。请重新加载数据源，核对内容后按下一版本提交。

### 4.1 Fallback Rule (Unknown / Network / Transient Failure)

- **Network unreachable (`NETWORK_UNREACHABLE` / `statusCode === 0`):** `站点操作结果未确认，与云端服务连接中断，未保存的本地编辑已保留在当前页面。请检查网络连接后刷新站点状态，再决定是否重试。`
- **Unexpected fallback:** `站点操作未完成，云端服务响应异常，当前未保存的本地编辑已保留。请稍后重试，或复制诊断信息联系管理员排查。`

---

## 5. Accessibility, Keyboard & 390px Responsive Contract

1. **Contrast:** All M2 status badges, `.field-hint` (`var(--ink-600)`), and `.field-error` (`var(--red-ink)`) MUST maintain `>= 4.5:1` contrast (normal text) and `>= 3:1` control/focus boundary contrast (`app/src/styles.css:218-221`).
2. **Hit Targets:** Desktop icon controls `>= 32×32px`, desktop text buttons/inputs `>= 36px` tall; `<= 800px` or coarse pointers `>= 44×44px` (`app/src/styles.css:2563-2586`).
3. **390px Narrow Viewport:** Zero horizontal page overflow (`app/src/styles.css:2485-2536`). Multi-word status chips (such as `已手动暂停收录`, `待人工确认重新收录`, `无有效已就绪选品`, and `未就绪·已排除`) MUST wrap cleanly inside narrow cards (`white-space: normal; max-width: 100%;`) without clipping or overlapping row actions.
4. **Keyboard & Live Regions:**
   - Unsaved-draft switch modal, archive modal, restore modal, manual delist modal, explicit re-list modal, and merchant source replacement modal MUST trap focus, dismiss via `Esc` on the topmost layer only, and restore focus to the trigger control on close.
   - Assortment reorder and flag controls MUST be fully keyboard-operable (move up/down buttons and flag selectors with accessible labels, not drag-only).
   - Non-blocking feedback toasts use `role="status"` / `aria-live="polite"`; blocking error banners use `role="alert"`.
5. **Reduced Motion:** All hover/active/modal transitions MUST respect `@media (prefers-reduced-motion: reduce)` (`app/src/styles.css:2588-2601`).

---

## 6. Art Director Acceptance Record (Copy Assistant Contributions)

### 6.1 Base `M2-S1` Supporting Copy Draft (Retained)

- **Delegated Slice:** Supporting `zh-CN` UI copy draft for the initial 5 M2 surfaces and 6 guard/action microcopy items (`Copy Assistant`, dedicated thread `23ab343c-12b8-49ac-9b87-a4b8ab49e916`).
- **Deliverable Reviewed:** `D:\assets\businesshub-studio\copy\m2-s1-supporting-copy-draft.md` (`17,493` bytes, UTF-8 without BOM, LF, SHA-256 `4A1FAC966C6F673E40DDDD9FD89CAEBA7484464A2DBC8CE4A8C03AB6464D5604`).
- **Art Director Verdict:** **`APPROVED`** (2026-12-12) — aligned skeleton CSS class names to `.async-pending`/`.skeleton-stack`/`.skeleton-bar` and kept archive-restore wording lifecycle-neutral.

### 6.2 `M2-S1` Art Copy Delta Supporting Draft (Addendum A1 + Q1–Q7)

- **Delegated Slice:** Supporting `zh-CN` UI copy delta draft covering Surface 4 (`商户收录数据源与对账`, `OQ-2 = B`), assortment flag/demotion/pruning microcopy (`OQ-8 = B`), `/sites/manifest` export scope & empty feedback (`Q4 = A`), per-site role grants & anti-lockout (`Q1 = A`), archive/restore/delist/relist confirmation dialogs (`Q2 = B`, `Q3 = A`, `Q5 = B`, `Q7 = A`), `Q6 = A` reason codes + `RELIST_REQUIRED`, and 6 delta/new 3-part errors (`Copy Assistant`, dedicated thread `1dd603d9-5407-460e-a503-d193f5b6e8b3`).
- **Deliverable Reviewed:** `D:\assets\businesshub-studio\copy\m2-s1-copy-delta-supporting-draft.md` (`19,755` bytes, UTF-8 without BOM, LF, SHA-256 `C49EA98B6CBFEBE2B0F79204E3B1FBD11EC37DB7B4CDDD14A3BF01419A3B3911`).
- **Art Director Verdict:** **`APPROVED`** (2026-12-12) — verified exact file size, UTF-8 without BOM / LF encoding, SHA-256 hash, 100% locked terminology fidelity, word-count ceilings, zero forbidden concepts (no hard-delete copy, no default-site archive-refusal copy, no inbound HTTP request-cap copy, no obsolete pending notes, no raw color literals), and zero repository/worktree edits.
- **Editorial Alignments Applied by Art Director on Integration:**
  1. Assigned WS1 `:root` token pairs and verified `app/src/Icon.tsx` names (`>= 4.5:1` contrast) for `RELIST_REQUIRED`, all `Q6 = A` reason chips, and `OQ-8 = B` assortment flags (§2.3), and selected verified `<Icon name="upload" />` for the first-use merchant source empty state (§3.4).
  2. Tightened `ARCHIVED` full reason sentence wording from `通过审核条件` to `满足收录条件` (§1.4) to preserve strict `收录条件` terminology consistency.
  3. Kept raw JSON field syntax `(confirm: true)` in the §3.7 modal API contract annotation rather than inside end-user modal prose while preserving full `Q7 = A` alignment.
