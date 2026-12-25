# E-Commerce Visual Copywriting Workflow & QA Handbook

- **Document Role:** Canonical Operational Handbook (`businesshub-studio` Frontend & Art Line)
- **Owner:** Art Director (`businesshub-studio` Frontend & Art Line)
- **Effective Baseline:** `origin/main@3a05d5e3` (`3a05d5e3220ab12a03f814511c3b3b380bab6a99`)
- **Governing Specification:** `Eval1-S1` R2 (`A977DC222BA6E7F93E94C080E3D9BC4633AF0828B7E7F908E9F81523885F3F9D`), independently approved on Track B by Role 2 (`301C3FE17D915A657E1BC41DB336C032D8648D95545F5279BA2A192F53A6652A`)
- **Companion Reference:** [Platform Specification & Localization Reference Matrix](./platform-spec-localization-matrix.md)
- **Clean-Room & Local-Asset Boundary:** 100% original handbook authored for `businesshub-studio`. Zero third-party skill installation, zero verbatim upstream MIT text, and zero media binaries in Git. All image, video, font, and design project files remain strictly outside Git under `D:\assets\businesshub-studio\` (`images/`, `copy/`, `video/`), enforced by `scripts/rule-checks/check-rule-docs.mjs` (`runC6`). Note: `D:\assets\businesshub-studio\images\` is created locally on disk on first image asset save.

---

## 1. Scope, Explicit Non-Goals & Operational Boundaries

### 1.1 In-Scope Operational Pillars

1. **Three Progressive Delivery Modes & Skip-Friendly Intake (Section 2):** Right-size deliverables (`concise`, `standard`, `professional`) and collect only missing inputs in a single pass without repeating supplied facts.
2. **Buyer-Concern Slot Allocation, Claim De-Duplication, Style Lock & Execution Cards (Section 3):** Assign every visual slot a single primary buyer concern, enforce deterministic claim de-duplication, lock visual tokens for all `standard` and `professional` packs (`slot_count >= 1`), and default all image typography to post-production compositing.
3. **Deterministic Copy/Length Linter Specification (`COPY-LINT`, Section 4):** Mechanically verifiable checks (`CL-01`–`CL-09`) covering encoding, whitespace, placeholder hygiene, per-slot ceilings, platform caps with precedence, in-image text guards, cross-slot de-duplication, metadata completeness, and secret/local-path hygiene.
4. **Pre-Delivery QA Rubric & Fail-Closed Delivery Gate (Section 5):** Five scored dimensions (`QA-01`–`QA-05`, `>= 80` each), maximum two rewrite rounds, and fail-closed `BLOCKED` escalation.
5. **Official-Source-Bound Platform Spec & Localization Matrix:** Maintained in the companion reference [platform-spec-localization-matrix.md](./platform-spec-localization-matrix.md).

### 1.2 Explicit Non-Goals & Exclusions

1. **EXPLICIT EXCLUSION (Ryan, 2026-12-25 06:35 MT): Fact Evidence Ledger & Non-Fabrication Gate ("事实证据台账＋禁止编造闸门").**
   - Per Ryan's explicit ruling, this handbook and workflow do **NOT** design, include, or require any fact/evidence ledger, source-citation proof table, or anti-fabrication gate anywhere in the process.
   - Zero delivery modes (`concise`, `standard`, `professional`), intake fields, storyboard slots, execution cards, linter rules (`CL-01`–`CL-09`), or QA rubric dimensions (`QA-01`–`QA-05`) include or require one.
2. **Non-Legal & Non-Publishing Boundary:** This handbook defines operational art and copy standards only. It provides **no legal opinion**, **no guarantee of platform listing or ad approval**, and **no automated publishing or listing**.
3. **Role Ownership & Review Chain:**
   - **Art Director** owns style definitions, master visual direction, brand tone, and core copy.
   - Light or bounded copy/table drafting slices may be delegated to `Copy Assistant` (reviewed and accepted by Art Director first) before submission to `Role 2`.
   - Image generation dispatches to `Image Assistant` specify Google Flow (`gflow`) as the first route; any exception requires Art Director approval and a report to `He`.
   - Small tasks follow **Track B** (Art Director acceptance -> `Role 2` independent category acceptance -> `He` summary, no cross-review). Milestone or complex tasks follow **Track A** (`Role 2 -> Role 1 -> Role 2` confirmation on the same revision in the same round -> `He` summary).

---

## 2. Three Progressive Delivery Modes & Skip-Friendly Intake

### 2.1 Progressive Delivery Mode Selection

Select the lowest mode that satisfies the requester's stated scope. Never inflate a copy-only request into a full execution-card package unless explicitly requested.

| Mode | Typical Triggers | Included Deliverables | Excluded Deliverables | Mandatory Checks |
|---|---|---|---|---|
| **`concise`** | "Only a title", "Write 5 headline variants", "Fix this bullet copy" | Directly usable copy text / variants + slot/platform cap check summary | Storyboard, Style Lock, Execution Cards, full 5-dimension table | `CL-01`–`CL-05`, `CL-08`, `CL-09`; terminology consistency (`QA-03`) & platform hygiene (`QA-05`) |
| **`standard`** | "Storyboard first", "Audit/revise this image set", "Plan the 5 main images", "Plan 1 hero cover" | Buyer-Concern Storyboard (`storyboard_slot` items) + Claim De-Duplication Map + Style Lock Header (`slot_count >= 1`) + Pre-Delivery Self-Review Record | Per-image execution cards | Full `COPY-LINT` (`CL-01`–`CL-09`) + Full 5-dimension QA Rubric (`QA-01`–`QA-05`, `>= 80` each, using `QA-04` `standard` storyboard-executability criteria; max 2 rewrites, fail-closed) |
| **`professional`** | "Full plan", "Ready for Image Assistant / designer", "Complete listing visual pack" | Buyer-Concern Storyboard + Claim De-Duplication Map + Style Lock Header (`slot_count >= 1`) + Per-Image Execution Cards (1 per slot) + Pre-Delivery Self-Review Record | None beyond scope (strictly excludes any fact/evidence ledger) | Full `COPY-LINT` (`CL-01`–`CL-09`) + Full 5-dimension QA Rubric (`QA-01`–`QA-05`, `>= 80` each, using `QA-04` `professional` execution-card criteria; max 2 rewrites, fail-closed) |

### 2.2 Skip-Friendly, Non-Repetitive Intake Protocol

1. **Never Re-Ask Supplied Facts:** Parse the incoming brief, attachments, and prior context before asking anything. Pre-fill every field already provided and mark it `[Supplied]`.
2. **Single-Pass Batching:** If required fields are missing, ask for all missing required fields in **one concise message** (never multi-turn drip questioning).
3. **Skip & Default-Proceed:** Every optional field may be skipped. If the requester says "use defaults" or leaves optional fields blank, proceed immediately using the deterministic defaults below and list them explicitly in the deliverable's `Assumptions` block.

### 2.3 Nine-Field Intake Template

| # | Field | Required? | Default When Skipped |
|---|---|---|---|
| 1 | **Target Platform(s) & Locale** (e.g., Taobao `zh-CN`, Amazon US `en-US`) | Required (ask once if omitted) | None — target platform and locale must be known |
| 2 | **Delivery Mode & Slot Count** (`concise` / `standard` / `professional`; e.g., 5 main images) | Optional | `standard` for image sets (5 slots); `concise` for copy-only |
| 3 | **Product Name, Category & SKU Scope** | Required (ask once if omitted) | None — or authorize naming from supplied product photo |
| 4 | **Target Audience & Primary Usage Scenario** | Optional | General category buyer inferred from product and platform |
| 5 | **Core Selling Points (Ranked)** | Optional (recommended) | Derived strictly from supplied product brief and materials |
| 6 | **Visual Style, Brand Palette & Reference** | Optional | Clean studio commercial style (`#1F2937` / `#F5F3EF` / `#D97706`) |
| 7 | **Price, Offer or Promo Framing** | Optional | Omit promo and price callouts (evergreen listing copy) |
| 8 | **Must-Keep & Forbidden Elements** | Optional | Platform default hygiene only |
| 9 | **In-Image Text Preference** | Optional | `render_mode: "post-production"`, `in_image_text_explicit: false` (default; `"model-rendered"` only on explicit short-text request passing `CL-06`) |

---

## 3. Buyer-Concern Slot Allocation, Claim De-Duplication & Style Lock

### 3.1 Buyer-Concern Slot Allocation Taxonomy

Every visual slot in a main-image set (default 5–8 slots) or detail-page sequence owns **exactly one primary buyer concern** (`slot_concern_id`). Under `CL-07(b)`, uniqueness of `slot_concern_id` is scoped strictly to `slot_group == "main_image"`, allowing combined main-image + detail-page packs to reuse `BC-02`–`BC-08` across `detail_page` modules without false collisions.

| Concern ID | Buyer Question Answered | Typical Placement |
|---|---|---|
| `BC-01` | What is this product and why should I click right now? | Main Image Slot 1 (Hero / Click Trigger) |
| `BC-02` | What primary problem does it solve / core benefit? | Main Image Slot 2 / Detail Module 1 |
| `BC-03` | How is it structured, made, or differentiated? | Main Image Slot 3 / Detail Module 2 |
| `BC-04` | Where and how do I use it in real life? | Main Image Slot 4 / Detail Module 3 |
| `BC-05` | What are the close-up materials, craft, or build details? | Main Image Slot 5 / Detail Module 4 |
| `BC-06` | What are the exact dimensions, specs, variants, or box contents? | Main Image Slot 6 / Detail Module 5 |
| `BC-07` | Why can I trust the brand / setup / usage clarity? | Main Image Slot 7 / Detail Module 6 |
| `BC-08` | What is the offer, bundle, or next action? | Main Image Slot 8 / Detail Closing CTA |

### 3.2 Canonical Storyboard Slot Schema (`standard` Mode & Base for `professional` Mode)

Note: `standard` mode records target dimensions under `storyboard_slot.platform_target_spec`, while `professional` mode records full production specifications under `execution_card.image_spec`.

```yaml
storyboard_slot:
  slot_id: "IMG-02" # unique within deliverable
  slot_group: "main_image" # enum: "main_image" | "detail_page" | "cover"
  slot_concern_id: "BC-02" # BC-01..BC-08; unique among slot_group == "main_image"
  primary_claim_id: "C02" # references canonical claim registry entry
  primary_selling_point: "3秒速热不等待" # evaluated by CL-07(c) Jaccard check
  echo_only: false # boolean (default false); true only for secondary echo slots
  echo_claim_ids: [] # optional echoed claim IDs (e.g., ["C01"]); echo text <= 18 echo-weighted units
  style_lock_id: "SL-<project-slug>-v1" # references Section 3.4 style_lock block
  platform_target_spec:
    aspect_ratio: "1:1"
    pixel_dimensions: "1200x1200"
  typography:
    render_mode: "post-production" # "post-production" (default) | "model-rendered" (strict CL-06 guard)
    in_image_text_explicit: false # boolean (default false); overrides header in_image_text_explicit
    main_headline: "3秒速热 即开即暖"
    main_subheadline: "PTC陶瓷发热体 桌面快速升温"
    badge_tag: "3秒速热"
    cta_label: ""
```

### 3.3 Claim De-Duplication Protocol & Deterministic `CL-07` Rules

1. **Canonical Claim Registry:** Before drafting slot copy, enumerate all approved selling points as indexed IDs (`C01`, `C02`, ..., `Cn`) in the storyboard header.
2. **Single Primary Owner:** Each `claim_id` is owned by **one and only one** primary `slot_id` (`echo_only: false`).
3. **Controlled Echoes Only:** A claim may recur in a secondary slot ONLY when the secondary slot explicitly sets `echo_only: true`, lists the echoed ID(s) in `echo_claim_ids`, and keeps its `primary_selling_point` echo text within **`<= 18` echo-weighted units** (keeping `CL-04` `badge_tag` ceilings independent):
   - **Echo-Weighted Unit Formula:** `echo_weight(s) = 3 * count(non-ASCII chars > U+007F) + 1 * count(ASCII chars U+0000..U+007F excluding 0x0A)`.
   - Exact bounds: `<= 6` pure-CJK characters (`6 * 3 = 18`) or `<= 18` pure-ASCII characters (`18 * 1 = 18`).
   - Verified mixed-script example: `"3秒速热 Pro"` contains 3 non-ASCII chars (`秒`, `速`, `热`) and 5 ASCII chars (`3`, space, `P`, `r`, `o`), yielding `3 * 3 + 5 * 1 = 14 <= 18` (`PASS`).
4. **Deterministic Normalization & Tokenization (`CL-07(a)` and `CL-07(c)`):**
   - **Headline Normalization (`CL-07(a)`):** Apply Unicode `NFKC`, lowercase ASCII letters (`A-Z` -> `a-z`), and strip all Unicode punctuation (`\p{P}`), symbols (`\p{S}`), and whitespace (`\s`). Identical non-empty normalized `typography.main_headline` values across distinct `slot_id`s fail `CL-07(a)`.
   - **Selling-Point Tokenizer (`CL-07(c)`):** Given `primary_selling_point`:
     1. Apply Unicode `NFKC` and lowercase ASCII letters.
     2. Replace all Unicode punctuation (`\p{P}`), symbols (`\p{S}`), and whitespace with spaces, splitting into contiguous script runs.
     3. For every **Latin/ASCII alphanumeric run** (`[a-z0-9]+`), emit the whole token.
     4. For every **CJK/Han ideograph run** (`\p{Script=Han}+`), emit all overlapping character 2-grams (`s[i..i+2]` for `0 <= i <= len - 2`) when length `>= 2`, or the single character when length `== 1`.
     5. Deduplicate tokens into set `T`.
   - **Jaccard Similarity (`CL-07(c)`):** For every unordered pair of distinct slots `(A, B)`, compute `J(A, B) = |T(A) ∩ T(B)| / |T(A) ∪ T(B)|` (defined as `0.0` when both sets are empty). Any pair with `J(A, B) >= 0.70` fails `CL-07(c)` unless one slot sets `echo_only: true` with the matching primary claim ID in `echo_claim_ids` and satisfies `echo_weight(primary_selling_point) <= 18`.

### 3.4 Style Lock Token Schema (`standard` & `professional`, `slot_count >= 1`)

Every `standard` and `professional` deliverable with `slot_count >= 1` (covering both single-image hero covers/banners and multi-image sets) MUST define a locked `style_lock` header block before finalizing slot copy or authoring execution cards. Every slot and execution card MUST reference this `style_lock_id` without deviating from locked tokens (aligned 1:1 with `CL-08`).

```yaml
style_lock:
  style_lock_id: "SL-<project-slug>-v1"
  first_route_image_engine: "gflow" # Google Flow executed by Image Assistant; exceptions require Art Director approval + report to He
  color_palette:
    primary_hex: "#1F2937"
    secondary_hex: "#F3F4F6"
    accent_hex: "#D97706"
    background_rule: "Pure #FFFFFF on Slot 1 (where platform requires); warm studio neutral #F5F3EF on Slots 2-8"
  lighting_profile:
    direction: "45-deg key light from top-left, soft fill right"
    color_temp_k: "5200K-5600K"
    shadow_style: "Soft grounded contact shadow, no harsh double shadows"
  camera_profile:
    focal_length_mm: "50mm-85mm equivalent"
    angle_rule: "Eye-level hero on Slot 1; 30-deg three-quarter or macro detail on Slots 2-6"
    depth_of_field: "Product crisp edge-to-edge; background gently separated"
  surface_and_props:
    approved_surfaces: ["matte stone", "light oak"]
    forbidden_elements: ["watermarks", "competitor logos", "cluttered background props"]
  typography_system:
    primary_font: "Commercial-licensed sans-serif (e.g., Noto Sans SC / Inter)"
    hierarchy_ratio: "Headline 1.0x / Subheadline 0.55x / Badge 0.40x"
    min_contrast_ratio: "4.5:1 (WCAG AA)"
  safe_area_pct: 10 # 10% inset on all four edges reserved clear of critical text/subject
```

### 3.5 Per-Image Execution-Card Schema & Post-Production Typography Default

#### Post-Production Typography Default (Hard Rule)

- **Default:** `typography.render_mode: "post-production"` and `typography.in_image_text_explicit: false`. Image generation (`gflow`) produces a clean, text-free visual plate with designated negative space inside the safe area; all typography, badges, and callout lines are composited in post-production.
- **Strict Exception (`render_mode: "model-rendered"`):** Permitted **ONLY** when all three conditions hold simultaneously (mechanically enforced by `CL-06`):
  1. Effective `in_image_text_explicit === true` (slot `typography.in_image_text_explicit` overrides deliverable header `in_image_text_explicit`, default `false`).
  2. Combined non-empty overlay text (`main_headline`, `main_subheadline`, `badge_tag`, `cta_label`) satisfies **`<= 24` weighted units**, where `overlay_weight(s) = 2 * count(non-ASCII chars > U+007F) + 1 * count(ASCII chars U+0000..U+007F excluding 0x0A)` (exact bounds: `<= 12` pure-CJK chars or `<= 24` pure-ASCII chars; verified mixed example `"2026新款 Pro MAX"` = `2 * 2 + 12 * 1 = 16 <= 24`).
  3. Combined non-empty overlay text spans **`<= 2` lines** (each non-empty overlay field contributes its newline-delimited lines).
- Failing any condition fails `CL-06` (`ERROR`) and forces `render_mode: "post-production"`.

#### Execution-Card Schema (`professional` Mode — Extends `storyboard_slot` Verbatim)

```yaml
execution_card:
  slot_id: "IMG-02"
  slot_group: "main_image" # enum: "main_image" | "detail_page" | "cover"
  slot_concern_id: "BC-02"
  primary_claim_id: "C02"
  primary_selling_point: "3秒速热不等待"
  echo_only: false # boolean (default false)
  echo_claim_ids: [] # optional; echo primary_selling_point <= 18 echo-weighted units (3*nonASCII + 1*ASCII)
  style_lock_id: "SL-<project-slug>-v1"
  image_spec:
    aspect_ratio: "1:1"
    pixel_dimensions: "1200x1200"
    format: "PNG" # PNG or JPG per platform
    max_file_size_kb: 1500
    color_profile: "sRGB"
    safe_area_pct: 10
    background_rule: "Warm studio neutral #F5F3EF"
    first_route_engine: "gflow"
  composition:
    subject_placement: "Right 60% of frame; product angled 30-deg toward viewer"
    negative_space_zone: "Left 35% clean area inside 10% safe margin for headline + subheadline"
    visual_cue: "Demonstrate core functional benefit clearly in frame"
  typography:
    render_mode: "post-production" # "post-production" (default) | "model-rendered" (strict CL-06 guard)
    in_image_text_explicit: false # boolean (default false)
    main_headline: "3秒速热 即开即暖"
    main_subheadline: "PTC陶瓷发热体 桌面快速升温"
    badge_tag: "3秒速热"
    cta_label: ""
  # Local archive path metadata (strictly outside Git; excluded from CL-09 copy-field scan;
  # D:\assets\businesshub-studio\images\ is created locally on disk on first asset save)
  local_archive_path: "D:/assets/businesshub-studio/images/<project-slug>/<project-slug>-img02-1200x1200.png"
```

---

## 4. Deterministic Copy/Length Linter Specification (`COPY-LINT`)

All copy deliverables produced by `Art Director` or `Copy Assistant` must pass `CL-01`–`CL-09` before rubric sign-off. Every rule is deterministic (numeric bound, exact pattern, or boolean check).

### 4.1 Rule Set (`CL-01`–`CL-09`)

| Rule ID | Category | Deterministic Check & Threshold | Severity |
|---|---|---|---|
| `CL-01` | Encoding & Line Endings | UTF-8 without BOM (`EF BB BF` = 0); LF (`0x0A`) line endings only (`CR=0`); zero ASCII C0 control chars excluding `0x0A` (`CTRL=0`); zero `U+FFFD` replacement chars; zero zero-width invisible chars (`U+200B`–`U+200D`, `U+FEFF`). | `ERROR` (fail-closed) |
| `CL-02` | Whitespace Hygiene | Zero leading or trailing spaces on any copy slot line; zero tab characters (`0x09`) in copy values; zero consecutive double spaces (`"  "`) inside single-line copy values; at most 1 consecutive blank line in multi-line body copy. | `ERROR` (fail-closed) |
| `CL-03` | Banned Placeholder / Template Markers | Case-insensitive fail-closed match against unresolved template tokens: `TODO`, `TBD`, `FIXME`, `XXX`, `Lorem ipsum`, `{{...}}`, `[[...]]`, `<INSERT_...>`, `[PLACEHOLDER]`, `待补充`, `待定`, `占位符`, `示例文案`, `测试文案`. | `ERROR` (fail-closed) |
| `CL-04` | Per-Slot Character, Byte & Line Ceilings | Every copy slot value must stay within the exact numeric ceilings in Table 4.2 (evaluated by Unicode code-point count for CJK/`zh-CN`, character count for EN/Latin, UTF-8 byte length, and newline-delimited line count). **Precedence:** For a platform-tagged `listing_bullet` whose `platform` has an explicit `listing_bullet` cap in Table 4.3 (e.g., `amazon`), `CL-05` overrides `CL-04`. | `ERROR` (fail-closed) |
| `CL-05` | Platform Field Length Caps | Every platform-tagged listing field (`listing_title`, `note_title`, `listing_bullet`, `seo_title`, `meta_description`) must stay within the target platform's working default hard cap in Table 4.3 (subordinate to official platform rules when updated). For `amazon` `listing_bullet`, exceeding `500` UTF-8 bytes is an `ERROR`; exceeding `200` chars up to `500` UTF-8 bytes emits a non-blocking `WARN` only. | `ERROR` (fail-closed; `WARN` on soft target) |
| `CL-06` | In-Image Text Render Guard | When a slot sets `typography.render_mode: "model-rendered"`, ALL THREE conditions MUST hold simultaneously: (1) effective `in_image_text_explicit === true` (slot overrides header, default `false`); (2) combined non-empty overlay text (`main_headline`, `main_subheadline`, `badge_tag`, `cta_label`) is `<= 24` weighted units (`2 * nonASCII + 1 * ASCII`, exact bounds: `<= 12` pure-CJK or `<= 24` pure-ASCII); (3) combined non-empty overlay text spans `<= 2` lines. Failing any condition fails `CL-06` and forces `render_mode: "post-production"`. | `ERROR` (fail-closed) |
| `CL-07` | Cross-Slot Claim De-Duplication | Within any multi-slot storyboard (`>= 2` slots, using the canonical `storyboard_slot` / `execution_card` schema in Section 3): (a) zero exact normalized `typography.main_headline` duplicates across distinct `slot_id`s (`NFKC`, ASCII lowercase, strip `\p{P}`/`\p{S}`/whitespace); (b) strictly among slots with `slot_group == "main_image"`, zero duplicate `slot_concern_id` values; (c) token-level Jaccard similarity `>= 0.70` between any two distinct slots' `primary_selling_point` values (using Section 3.3 CJK 2-gram + Latin tokenization) fails unless one slot explicitly sets `echo_only: true` with the primary claim ID in `echo_claim_ids` AND its `primary_selling_point` stays within `<= 18` echo-weighted units (`3 * nonASCII + 1 * ASCII <= 18`). | `ERROR` (fail-closed) |
| `CL-08` | Required Artifact Metadata | Every deliverable header declares valid enum/string values for `mode` (`concise` \| `standard` \| `professional`), `platform`, `language`, `schema_version`, and optional `in_image_text_explicit` (boolean, default `false`). All `standard` and `professional` deliverables (`slot_count >= 1`) additionally require a non-empty `style_lock_id` matching a defined `style_lock` block (Section 3.4) and a populated `self_review` block (Section 5.3). | `ERROR` (fail-closed) |
| `CL-09` | Secret & Local-Path Hygiene | Evaluated strictly inside end-user copy text fields (excluding structured metadata fields such as `execution_card.local_archive_path`): zero credential-shaped tokens (`sk-...`, `ghp_...`, `AIza...`, `Bearer ...`) and zero local filesystem paths matching `[A-Za-z]:[/\\]` (e.g., `C:\`, `C:/`, `D:\`, `D:/`), UNC paths (`\\`), or POSIX home paths (`/Users/`, `/home/`). | `ERROR` (fail-closed) |

### 4.2 Per-Slot Copy Length Ceilings (`CL-04`)

| Slot Type | Max CJK Chars (`zh-CN`) | Max Latin Chars (`en`) | Max UTF-8 Bytes | Max Lines |
|---|---|---|---|---|
| `main_headline` (Main Image Hero Headline) | 12 | 32 | 48 | 2 |
| `main_subheadline` (Main Image Sub-Headline) | 18 | 56 | 72 | 2 |
| `badge_tag` (Corner Callout / Spec Pill) | 6 | 18 | 24 | 1 |
| `detail_section_heading` (Detail Page Module Title) | 16 | 48 | 64 | 2 |
| `detail_body` (Detail Page Module Body Copy) | 80 | 240 | 300 | 4 |
| `listing_bullet` (Generic / Untagged Bullet Point; see Precedence Rule) | 60 | 200 | 250 | 2 |
| `cta_label` (Button / Action Prompt) | 8 | 24 | 32 | 1 |
| `cover_overlay` (Short-Video / Note Cover Overlay) | 12 | 30 | 48 | 2 |

### 4.3 Platform Listing Field Caps (`CL-05`, Working Defaults)

All values below are working operational defaults strictly subordinate to official platform documentation (see [platform-spec-localization-matrix.md](./platform-spec-localization-matrix.md) Section 4).

| Platform ID | Field Key | Working Default Hard Cap (`ERROR`) | Soft Target (`WARN`, non-blocking) | Counting Unit |
|---|---|---|---|---|
| `taobao_tmall` | `listing_title` | 60 (30 CJK) | — | GBK-weighted units (non-ASCII/CJK=2, ASCII=1) |
| `jd` | `listing_title` | 45 | — | Unicode chars |
| `pdd` | `listing_title` | 60 (30 CJK) | — | GBK-weighted units (non-ASCII/CJK=2, ASCII=1) |
| `douyin_shop` | `listing_title` | 60 (30 CJK) | — | GBK-weighted units (non-ASCII/CJK=2, ASCII=1) |
| `xiaohongshu` | `note_title` | 20 | — | Unicode chars |
| `wechat_shop` | `listing_title` | 60 (30 CJK) | — | GBK-weighted units (non-ASCII/CJK=2, ASCII=1) |
| `amazon` | `listing_title` | 200 | `<= 80` (mobile) | ASCII chars |
| `amazon` | `listing_bullet` (x5) | 500 | `<= 200` chars | UTF-8 bytes per bullet |
| `shopify_dtc` | `seo_title` | 70 | — | Unicode chars |
| `shopify_dtc` | `meta_description` | 160 | — | Unicode chars |
| `tiktok_shop` | `listing_title` | 255 | `<= 80` (mobile) | Unicode chars |
| `temu` | `listing_title` | 120 | — | Unicode chars |
| `shopee_lazada` | `listing_title` | 120 | — | Unicode chars |

### 4.4 `CL-04` / `CL-05` Precedence Rule (`listing_bullet`)

1. If a `listing_bullet` belongs to a deliverable whose `platform` has an explicit `listing_bullet` row in Table 4.3 (currently `amazon`: hard `ERROR` at `500` UTF-8 bytes, optional non-blocking `WARN` above `200` chars), **`CL-05` governs that field exclusively** and `CL-04`'s generic `listing_bullet` ceiling (`200` Latin chars / `250` UTF-8 bytes) is **skipped** so valid Amazon bullets (`201`–`500` UTF-8 bytes) do not trigger a `CL-04` `ERROR`.
2. If a `listing_bullet` is untagged or belongs to a platform without an explicit `listing_bullet` row in Table 4.3, **`CL-04` Table 4.2 governs** (`<= 60` CJK / `<= 200` Latin / `<= 250` UTF-8 bytes / `<= 2` lines).

### 4.5 Linter CLI Contract (For Optional Tooling Implementations)

- **Input:** Single structured Markdown/JSON copy deliverable file or directory.
- **Output:** Deterministic report listing `ruleId`, `severity` (`ERROR` | `WARN`), `slotId`, `file:line`, `actual`, `limit`, and `message`.
- **Exit Codes:** `0` = zero `ERROR` violations across all applicable `CL-01`–`CL-09` checks (non-blocking `WARN`s still exit `0`); `1` = one or more `ERROR` violations; `2` = CLI usage error or unparseable input.

---

## 5. Pre-Delivery QA Rubric & Fail-Closed Delivery Gate

### 5.1 Five-Dimension Pre-Delivery QA Rubric

Every `standard` and `professional` deliverable undergoes structured self-review by its producer (`Copy Assistant` or `Art Director`), and every `Copy Assistant` deliverable is reviewed and accepted by `Art Director` before submission to `Role 2`.

The rubric consists of **exactly 5 scored dimensions** (each scored `0–100`, strictly excluding any fact/evidence-ledger or anti-fabrication dimension):

| Dim ID | Dimension | Applicability | Mechanically Checkable 80+ Pass Criteria |
|---|---|---|---|
| `QA-01` | **Conversion Logic** | `standard`, `professional` (optional spot-check in `concise`) | Slot 1 establishes a clear click-trigger hook (`BC-01`); subsequent slots follow a progressive buyer-concern arc without logical jumps; CTA matches the buyer's purchase stage and is non-generic. |
| `QA-02` | **Visual Hierarchy** | `standard`, `professional` | Every visual slot separates primary headline, secondary support, and badge/CTA into distinct hierarchy levels; line counts and char counts pass `CL-04`; safe-area margins (`>= 10%` or platform-specified) are preserved; no slot exceeds 3 text zones. |
| `QA-03` | **Consistency** | All modes | Zero terminology drift for product name, SKU labels, and key feature names across all slots; uniform brand tone; in `standard` and `professional`, every slot (`slot_count >= 1`) references the deliverable's locked `style_lock_id` and honors its palette, lighting, and typography tokens. |
| `QA-04` | **Executability** | `standard`, `professional` (mode-scoped criteria) | **`standard` mode (Storyboard Executability):** Every `storyboard_slot` specifies `slot_id`, `slot_group`, `slot_concern_id`, `primary_claim_id`, `primary_selling_point`, `platform_target_spec` (`aspect_ratio`, `pixel_dimensions` from the Platform Matrix), `typography.render_mode` (`post-production` default), `typography.in_image_text_explicit`, and complete slot copy hierarchy ready for 1:1 execution-card expansion with zero follow-up guesswork. **`professional` mode (Execution-Card Executability):** Satisfies all `standard` criteria AND every `execution_card` specifies concrete `image_spec` (`pixel_dimensions`, `aspect_ratio`, `format`, `max_file_size_kb`, `color_profile` `sRGB`, `safe_area_pct`, `background_rule`, `first_route_engine` `gflow`), `composition` framing (`subject_placement`, `negative_space_zone`, `visual_cue`), `typography`, and `local_archive_path` so `Image Assistant` or a designer can execute with zero follow-up guesswork. |
| `QA-05` | **Platform-Rule Hygiene** | All modes | All fields satisfy `CL-05` platform caps (and `CL-04`/`CL-05` precedence) plus companion Platform Matrix constraints (e.g., pure `#FFFFFF` Slot 1 where required, locale/unit/currency conventions, mobile-first truncation safety); deliverable carries the non-legal / non-auto-publish boundary note. |

### 5.2 Scoring Threshold, Rewrite Cap & Fail-Closed Delivery Gate

1. **Pass Threshold:** Every applicable dimension MUST score **`>= 80` (out of 100)** AND `COPY-LINT` (`CL-01`–`CL-09`) MUST return **0 `ERROR`s**. Because `QA-04` defines explicit `standard` storyboard-executability criteria independent of per-image execution cards, a compliant `standard` deliverable deterministically passes all 5 dimensions (`QA-01`–`QA-05`) at `>= 80`.
2. **Rewrite Trigger:** If **any** applicable dimension scores **`< 80`** (even if the 5-dimension average is `>= 80`), the deliverable MUST enter a targeted rewrite addressing every dimension `< 80` and every lint error.
3. **Maximum Rewrite Rounds:** Maximum **2 rewrite rounds** (`Initial Draft -> Rewrite Round 1 -> Rewrite Round 2`).
4. **Fail-Closed Gate:** If after Rewrite Round 2 any applicable dimension remains `< 80` or any `CL-01`–`CL-09` rule still fails with `ERROR`, the deliverable status MUST be set to **`BLOCKED`** and MUST **NOT** be delivered as final. Persist the draft and remediation log, then escalate to the dispatcher (`He` on Track B / `Role 2` on Track A) with the exact failing dimension IDs, scores, and blockers.

### 5.3 Mandatory Self-Review Record Schema (`standard` & `professional`)

```yaml
self_review:
  round: 0 # integer: 0 (initial), 1 (rewrite 1), 2 (rewrite 2)
  copy_lint_status: PASS # PASS | FAIL
  copy_lint_errors: 0
  dimensions:
    QA-01_conversion_logic: 88
    QA-02_visual_hierarchy: 85
    QA-03_consistency: 90
    QA-04_executability: 86 # graded against mode-scoped QA-04 criteria (standard storyboard vs professional execution card)
    QA-05_platform_rule_hygiene: 92
  min_dimension_score: 85
  verdict: PASS # PASS | REWRITE | BLOCKED
  remediation_notes: [] # required when round > 0 or verdict != PASS
```
