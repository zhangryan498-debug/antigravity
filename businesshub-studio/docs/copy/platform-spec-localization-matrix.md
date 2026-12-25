# Platform Specification & Localization Reference Matrix

- **Document Role:** Official-Source-Bound Platform Spec & Localization Reference (`businesshub-studio` Frontend & Art Line)
- **Owner:** Art Director (`businesshub-studio` Frontend & Art Line)
- **Effective Baseline:** `origin/main@3a05d5e3` (`3a05d5e3220ab12a03f814511c3b3b380bab6a99`)
- **Governing Specification:** `Eval1-S1` R2 (`A977DC222BA6E7F93E94C080E3D9BC4633AF0828B7E7F908E9F81523885F3F9D`), independently approved on Track B by Role 2 (`301C3FE17D915A657E1BC41DB336C032D8648D95545F5279BA2A192F53A6652A`)
- **Companion Handbook:** [E-Commerce Visual Copywriting Workflow & QA Handbook](./ecommerce-visual-copy-workflow.md)
- **Clean-Room & Local-Asset Boundary:** 100% original operational reference authored for `businesshub-studio`. Zero third-party skill installation, zero verbatim upstream MIT text, and zero media binaries in Git. All generated or edited media binaries remain strictly outside Git under `D:\assets\businesshub-studio\` (`images/`, `copy/`, `video/`), enforced by `scripts/rule-checks/check-rule-docs.mjs` (`runC6`). Note: `D:\assets\businesshub-studio\images\` is created locally on disk on first image asset save.

---

## 1. Authority Subordination, Non-Legal Boundary & Explicit Non-Goals

> **Mandatory Subordination & Non-Legal Boundary:**
> 1. All pixel dimensions, aspect ratios, character/byte caps, and overlay constraints in this matrix are **working operational defaults**, strictly **subordinate to each platform's current official seller or creator documentation**. Whenever a platform updates its official rules, the official specification overrides this matrix.
> 2. **Non-Legal & Non-Publishing Boundary:** This matrix is an operational art and copy reference only. It provides **no legal opinion**, **no guarantee of platform listing or ad approval**, and **no automated publishing or listing**.
> 3. **Explicit Exclusion (Ryan, 2026-12-25 06:35 MT):** This reference and its companion workflow explicitly **exclude** any Fact Evidence Ledger or Non-Fabrication Gate ("事实证据台账＋禁止编造闸门"). No platform row, localization rule, or verification checklist requires one.

---

## 2. Domestic Platforms (China E-Commerce & Content Commerce)

| Platform | Default Aspect & Min Pixels | Title / Key Copy Default Cap | Main-Image & Overlay Constraints | Localization & Hygiene Notes | Official Rule Authority |
|---|---|---|---|---|---|
| **Taobao / Tmall** | Main: `1:1` (`800x800` min; `1200x1200` rec) or `3:4` (`750x1000` rec); Detail: `750px` / `790px` width | Title `<= 60` GBK units (30 CJK chars) | Slot 1 clean hero; Tmall Slot 5 often requires pure `#FFFFFF` white-background product cutout; avoid cluttered promo borders | `zh-CN`, RMB (`¥`), metric units; mobile-first legibility at 375px viewport | Taobao / Tmall Official Seller Rules Center |
| **JD (Jingdong)** | Main: `1:1` (`800x800` min; `1200x1200` rec); Detail: `750px`–`990px` width | Title `<= 45` chars | Clean white-background hero on Slot 1 for most categories; restrained badge density | `zh-CN`, RMB (`¥`), metric units; spec-forward clarity | JD Official Merchant Rule Center |
| **Pinduoduo (PDD)** | Main: `1:1` (`800x800` min); Activity/Long: `480x800` or `750x1000` | Title `<= 60` GBK units (30 CJK chars) | High-contrast focal product; keep overlay copy within `<= 12` CJK chars (`CL-04`) to prevent mobile clutter | `zh-CN`, RMB (`¥`), metric units; immediate value clarity on small cards | Pinduoduo Official Merchant Platform Rules |
| **Douyin Shop** | Main: `1:1` (`800x800` min) or `3:4` (`900x1200` rec); Video Cover: `9:16` (`1080x1920`) | Title `<= 60` GBK units (30 CJK chars) | Keep top 15% and bottom 20% clear of UI chrome on `9:16` covers; avoid clickbait formatting | `zh-CN`, RMB (`¥`), conversational short-hook tone | Douyin E-Commerce Learning Center |
| **Xiaohongshu** | Product/Note Cover: `3:4` (`1242x1660` rec) or `1:1` (`1080x1080`) | Note Title `<= 20` chars | Lifestyle-first composition; natural editorial typography; avoid hard-sell price stickers | `zh-CN`, scenario-led peer tone; readable headline inside central 80% safe zone | Xiaohongshu Official Creator & Merchant Rules |
| **WeChat Channels / Shop** | Product: `1:1` (`800x800` min); Channel Cover: `3:4` (`1080x1440`) or `16:9` (`1080x608`) | Title `<= 60` GBK units (30 CJK chars) | Dual-crop safe zone: keep headline and product centered so `1:1` feed crop does not clip text | `zh-CN`, clean trust-oriented phrasing | WeChat Channels & WeChat Shop Official Guidelines |

---

## 3. Cross-Border & DTC Platforms

| Platform | Default Aspect & Min Pixels | Title / Bullet / Copy Default Cap | Main-Image & Overlay Constraints | Localization (Locale, Units, Tone) | Official Rule Authority |
|---|---|---|---|---|---|
| **Amazon (Listing / A+ / Brand Story)** | Main: `1:1` (`1600x1600` rec for zoom, `1000px` min); A+ modules per template (`970x600`, `1464x600`) | Title `<= 200` ASCII chars (mobile `<= 80`); 5 Bullets `<= 500` bytes each (rec `<= 200` chars) | **Slot 1 strict pure `#FFFFFF` background, product fills >= 85% frame, ZERO overlay text/badges/watermarks**; overlays allowed only on Slots 2+ & A+ | Target marketplace language (`en-US`, `en-GB`, `de-DE`, `ja-JP`); imperial + metric for US; benefit-first bullets | Amazon Seller Central Style Guides & Image Requirements |
| **Shopify / DTC PDP** | Hero: `1:1` (`1600x1600` rec) or `4:5` (`1600x2000`); Banner: `16:9` (`1920x1080`) | SEO Title `<= 70` chars; Meta Description `<= 160` chars | Brand-consistent art direction; prefer clean photography + native HTML/CSS copy over baked-in image text for accessibility & SEO | Storefront locale, local currency, idiomatic brand voice (no literal translation) | Shopify Theme & Merchant Documentation |
| **TikTok Shop** | Main: `1:1` (`800x800` min; `1200x1200` rec); Video Cover: `9:16` (`1080x1920`) | Title `<= 255` chars (mobile target `<= 80`) | Clean Slot 1 product shot; keep `9:16` overlay text inside center safe zone away from right-side icons & bottom caption bar | Local market language (`en-US`, `en-GB`, SEA locales), concise scroll-stopping hooks | TikTok Shop Academy Official Listing Guidelines |
| **Temu** | Main: `1:1` (`800x800` min; `1200x1200` rec) | Title `<= 120` chars | Clean white or neutral background on Slot 1; minimal uncluttered callouts on Slots 2+ | Target market language, dual units where helpful, clear spec labeling | Temu Seller Central Official Listing Rules |
| **Shopee / Lazada** | Main: `1:1` (`800x800` min; `1000x1000` rec) | Title `<= 120` chars | Clear centered product on Slot 1; reserve corner safe zones against platform campaign badges | Local SEA language (`en-SG`, `id-ID`, `th-TH`, `vi-VN`, `ms-MY`), local currency, mobile-first legibility | Shopee Seller Education Hub / Lazada University |

---

## 4. Canonical Platform Field Caps (`CL-05` Working Defaults & Precedence)

The table below maps each platform ID and canonical field key used by `COPY-LINT` (`CL-05`) in [ecommerce-visual-copy-workflow.md](./ecommerce-visual-copy-workflow.md) Section 4.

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

### 4.1 `CL-04` / `CL-05` Precedence & Schema Mapping Notes

1. **`listing_bullet` Precedence:** When a `listing_bullet` belongs to a deliverable whose `platform` has an explicit `listing_bullet` row above (`amazon`: `500` UTF-8 bytes hard `ERROR`, `<= 200` chars non-blocking `WARN`), `CL-05` governs exclusively and `CL-04`'s generic `listing_bullet` ceiling (`200` Latin chars / `250` UTF-8 bytes) is skipped. For untagged bullets or platforms without an explicit `listing_bullet` row, `CL-04` governs.
2. **Schema Spec Key Mapping:** In `standard` mode deliverables, record the platform's target `aspect_ratio` and `pixel_dimensions` under `storyboard_slot.platform_target_spec`. In `professional` mode deliverables, record the complete image specification under `execution_card.image_spec`.

---

## 5. Cross-Border Localization & Mobile-First Hygiene Checklist

1. **Units & Currency:** Convert measurements and currency to the target market's native convention (e.g., inches and ounces alongside cm and g for US listings; local currency symbol only).
2. **Idiomatic Copy:** Author or adapt copy natively for the target locale; never ship literal word-for-word translations of domestic slogans.
3. **Mobile-First Truncation:** Front-load the primary product identity and top differentiator within the first 60–80 characters of cross-border titles (or first 12–15 CJK characters domestically).
4. **Accessibility & Contrast:** Maintain `>= 4.5:1` (WCAG AA) text-to-background contrast on all post-production overlay typography and preserve `alt` text parity for Shopify/DTC and Amazon A+ modules.
5. **Post-Production Typography Default:** Default every image slot to `render_mode: "post-production"` (`in_image_text_explicit: false`). Permit `"model-rendered"` only when all three `CL-06` conditions pass (`in_image_text_explicit === true`, `<= 24` weighted units where non-ASCII=2 and ASCII=1, and `<= 2` lines).
6. **Local Asset Archiving:** Keep all generated plates, finished images, fonts, and design project files strictly outside Git under `D:\assets\businesshub-studio\images\<project-slug>\` (`D:\assets\businesshub-studio\images\` is created locally on disk on first asset save; enforced by `scripts/rule-checks/check-rule-docs.mjs` `runC6`).
