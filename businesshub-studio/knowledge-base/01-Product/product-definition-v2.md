# BusinessHub Studio product definition v2

**Date** 2026-12-11 · **Status** Draft amendment for Track A cross-review\
**Evidence baseline** `main@5d91e4bdc8cba5f2718ca5a003e9b2cb87126416` · **App and server** v0.2.0\
**Proposed successor to** [Product definition v1](product-definition.md)

PR #23 (`5d91e4bd`) added documentation and knowledge-base files. The application, server and launchers are unchanged from `5454f1317d8af61d18c32b9260600a198b4c6444`, so the earlier code citations still apply. The code baseline includes PR #2 (`d412180`, M1 candidate), PR #4 (`f3ce739`, standalone model selector), and PR #3 (`5454f13`, storefront redesign).

Paths are relative to `businesshub-studio/`. From that directory, `path@5454f131` resolves with `git.exe show 5454f131:./<path>`. From the repository root (`D:\work\antigravity`), use `git.exe show 5454f131:businesshub-studio/<path>`. The inventory is based on pinned source and test files. Browser behavior, live providers, real-store Shopify sync, deployments and database runtime were outside this verification.

## 1. What the product is

BusinessHub Studio is a Chinese-first e-commerce operations workspace for cross-border DTC merchant teams. Studio covers only the independent storefront plus selected supporting tools. One merchant-owned product record supplies the facts, prices, stock, media and copy used across storefronts, product detail pages and supported sales-channel listings. Customers visit the storefront or sales channel. Merchant teams prepare and review the work in Studio. The application delivery requires automatic site-list maintenance and site listing (F24) and site frontend visual beautification (F25). The D&T or external functions in F13–F20 are outside Studio application delivery. The existing gflow and ffmpeg pipelines stay external. Self-media short video is outside this delivery.

The current cloud workflow uses tenant-scoped access, human review of AI copy, budget controls and an append-only audit log for recorded actions. The architecture sets out an independent-storefront service in Phases 0–3, including managed publishing. The v1 owner statement extends that vision to omnichannel and China growth operations. The current delivery scope for companion tools and growth features is recorded in §6 (Q1 and Q7). `docs/product-architecture.md@5454f131:7-51`, `server/src/app.ts@5454f131:1315-1849`, `server/sql/migrations/sqlite/001-initial.sql@5454f131:160-184`

## 2. Core purpose

- Shorten the path from a new product to an independent storefront by reusing approved product facts and copy. Shopify product sync is a supporting tool (F10).
- Keep people in control. AI prepares draft copy. A permitted team member can accept, reject or revoke a suggestion. Revocation restores the previous field subject to the conflict check and creates a new workspace revision (F08). The publishing goal is explicit approval and a recoverable release for customer-facing changes (F04).
- Turn stock, missing copy and storefront readiness into tasks the team can assign and resolve. Studio may use data from authoritative external platforms to analyze post-launch performance and recommend adjustments (F21). The architecture proposes median time from tenant creation to first successful site publish, draft-to-review turnaround and rollback time once the publish boundary is settled. `docs/product-architecture.md@5454f131:382-392` (§8)

## 3. Final presentation form

BusinessHub Studio v0.2.0 is a Simplified Chinese React and Vite workbench backed by a Node.js server (22.5.0 or later). The Windows and macOS launchers use `127.0.0.1` by default, with port 4173 for the workbench and 4180 for the API. Teams can connect to a shared tenant service with scheduled inspections. The browser can keep workspace state and IndexedDB media locally. Workspace JSON can sync to the server. Image files stay in the originating browser. SQLite is the declared acceptance database. PostgreSQL has an experimental adapter. `app/package.json@5454f131:4`, `server/package.json@5454f131:4-7`, `README.md@5454f131:23-49`, `start-businesshub.cmd@5454f131:13-18`, `start-businesshub.command@5454f131:327-338`, `server/src/index.ts@5454f131:43-65`, `server/sql/postgres-schema.sql@5454f131`

The operator interface declares `zh-CN`. Price display hardcodes `en-US` and `USD` in `money()`. Cross-border DTC is the target market. Localized storefront content and language selection are required in this delivery (Q2 and F22). Regional currency and price lists are deferred to a later upgrade (F26). `app/index.html@5454f131:2`, `app/src/domain/model.ts@5454f131:266-269`

The operator uses Overview, Catalog, Storefront, Automations, Tasks and Cloud. The pinned app produces deployable static storefront and product detail page (PDP) ZIPs, supports Shopify product sync and CSV exchange, and prepares draft AI copy. A ZIP can come from a draft. This delivery requires hosted publishing, hosted preview and hosted production (F04), automatic site-list maintenance and site listing (F24), and site frontend visual beautification (F25). The gflow and ffmpeg pipelines stay external. Self-media short video and Douyin CLI (F19) are outside the application delivery. Other independent-site platforms follow the Shopify pilot (F10–F11). `app/src/domain/model.ts@5454f131:152-159`, `app/src/domain/staticExport.ts@5454f131:121-139`, `app/src/domain/staticExport.ts@5454f131:733-786`

## 4. Functions

The status column describes the pinned implementation. Delivery requirements are identified in the findings and §6.

- **in code** means the stated capability has an application path at the pin.
- **partial** means a material subset or component exists and the stated capability has an identified gap.
- **not yet** means the stated capability had no functional match in the pinned implementation search.

| ID | Function | Status | Finding | Evidence |
| --- | --- | --- | --- | --- |
| F01 | Single-SKU catalog, import and media | in code | CRUD and approval on a flat product record, validated CSV import and bidirectional Shopify CSV are implemented. Each record has one SKU and stock count, a USD-formatted price, and up to five IndexedDB image references with required alt text. Optional compare-at pricing is part of the same record. F02 covers richer assortment and import-job rollback. | `app/src/features.tsx@5454f131:714`, `app/src/domain/model.ts@5454f131:10-49`, `app/src/domain/model.ts@5454f131:266-269`, `app/src/domain/catalogActions.ts@5454f131:194`, `app/src/domain/csvImport.ts@5454f131`, `app/src/domain/shopifyCsv.ts@5454f131`, `app/src/domain/imageStorage.ts@5454f131:132`, `app/src/domain/productImages.ts@5454f131`, `app/src/ProductThumbCell.tsx@5454f131` |
| F02 | Variant families, collections and site-specific assortment | partial | A single site draft can select approved catalog products through `SiteDraft.productIds`. The wider model still needs parent/variant SKUs and option records, rule-based collections, per-site publication records and batch import rollback. | `app/src/domain/model.ts@5454f131:25-49`, `app/src/domain/model.ts@5454f131:133-150`, `app/src/domain/store.ts@5454f131:260-275`, `docs/product-architecture.md@5454f131:136-162`, search F02 |
| F03 | Storefront and product detail page builder, preview and export | partial | The pinned single-site builder offers five fixed themes and a static ZIP with `index.html` and `products/<slug>.html`. The preview and export use shared `STOREFRONT_THEME_TOKENS` with separate renderers. The preview switches the main image via `site-pdp-thumb-btn`. Export emits `detail-thumb-img` images with no gallery switcher. Page block composition, a content CMS, and configurable navigation and redirect records are gaps. This delivery requires preview interactions to support full-site export and export of a single element or block. A separately exported element or block can go live on its own, overwriting the original while other blocks stay unchanged. Before go-live, search the rest of the site for conflicts. If retained copy or assets conflict with the replacement, show a reminder and offer one-click modify-and-replace so the live frontend information stays accurate and consistent (Q4). F04 covers hosting and publishing. F12 covers runtime generation. | `app/src/features.tsx@5454f131:199-231`, `app/src/features.tsx@5454f131:349-370`, `app/src/features.tsx@5454f131:2642`, `app/src/domain/model.ts@5454f131:133-150`, `app/src/domain/staticExport.ts@5454f131:423-441`, `app/src/domain/staticExport.ts@5454f131:503-505` (`renderSiteCss`), `app/src/domain/staticExport.ts@5454f131:733-786` (`renderIndexHtml`, `renderProductHtml`), `app/src/domain/staticExport.ts@5454f131:815` (`findBrokenLinks`), `app/src/domain/staticExport.ts@5454f131:958` (`packageStaticSite`) |
| F04 | Site drafts, release snapshots and hosted publishing | partial | Teams can compare versioned snapshots. Restoring one backs up the current site draft, restores site settings to the workspace, keeps the current product master data and creates a new snapshot. A ZIP can be labeled `draft`. This delivery requires hosted publishing with hosted preview and production (Q3). At the pin, managed preview and production environments, domain verification, DNS/TLS, atomic activation, scheduled site publishing, release health checks and production rollback remain roadmap capabilities. | `app/src/domain/store.ts@5454f131:460-469`, `app/src/domain/releaseHistory.ts@5454f131:195`, `app/src/domain/releaseHistory.ts@5454f131:435-477`, `app/src/domain/staticExport.ts@5454f131:121-139`, `app/src/domain/staticExport.ts@5454f131:990-991`, `server/src/modules/workspace/permissions.ts@5454f131:20-24`, `docs/product-architecture.md@5454f131:184-192`, search F04 |
| F05 | Workflows, task board and scheduled inspections | in code | Three built-in checks cover stock, copy completeness and site readiness. `autoRunOnChange` enables checks on changes. Tasks link to the affected view, deduplicate and resolve when the condition clears. The tenant scheduler checks for due runs every 60 seconds, supports run-now and can send webhook alerts. Custom branching, templates and SLAs remain roadmap items. | `app/src/domain/model.ts@5454f131`, `app/src/domain/store.ts@5454f131:166-176`, `app/src/domain/store.ts@5454f131:333-437`, `app/src/features.tsx@5454f131:4151-4203`, `server/src/index.ts@5454f131:43-65`, `server/src/app.ts@5454f131:2341-2414`, `server/src/db/repository.ts@5454f131`, search F05 |
| F06 | Team tenants, members, permissions, sync and audit | partial | Tenant sessions, fixed tenant roles, role upsert, revision-checked workspace sync and server-side change authorization exist. Cloud snapshot history is protected against edits, deletion and reordering. The audit endpoint reads append-only records for logged actions. The member form only adds a member or changes a role, and a new account requires a password. There is no tenant member listing, removal or immediate revocation of an active member session through membership administration. Roles are tenant-level, and the workspace holds one site. Cloud sync moves JSON references without IndexedDB media binaries. Versioned SQLite migrations are in the acceptance path. PostgreSQL remains experimental. | `server/src/app.ts@5454f131:924-1229`, `server/src/app.ts@5454f131:2415-2431`, `server/src/contracts.ts@5454f131:183-196`, `server/src/db/repository.ts@5454f131:96`, `server/src/modules/workspace/permissions.ts@5454f131:14-61`, `server/src/db/migrations.ts@5454f131`, `server/sql/migrations/sqlite/001-initial.sql@5454f131:160-184`, `server/sql/postgres-schema.sql@5454f131:165-182`, `app/src/cloudFeatures.tsx@5454f131:2180-2230`, `app/src/domain/imageStorage.ts@5454f131:132`, `docs/product-architecture.md@5454f131:392`, search F06 |
| F07 | Workspace backup and recovery | partial | Browser and tenant workspace JSON import/export are implemented. The browser checks backup data and reports missing media references. Workspace JSON omits image files, so moving to another browser requires the team to upload its media there. SQLite migration backups serve database recovery. | `app/src/domain/backup.ts@5454f131:13-33`, `app/src/App.tsx@5454f131:822`, `app/src/domain/imageStorage.ts@5454f131:132`, `server/src/app.ts@5454f131:1234-1314`, `server/src/db/migrations.ts@5454f131` |
| F08 | AI copy suggestions, provider choice, budgets and human review | in code | Single product and site suggestions and batches for missing product copy support provider choice, daily USD budgets, circuit checks and accept, reject and revoke. Provider requests have time and size limits. Acceptance records the previous text and, for products, the previous status. Revocation restores that field and restores `ready` only when the saved status was `ready` and the current status is `review`. It updates the product timestamp and saves a new workspace revision. A later field edit returns `409 REVOKE_CONFLICT` unless the caller explicitly forces the revoke. | `app/src/cloudFeatures.tsx@5454f131:621-655`, `server/src/modules/ai/providers.ts@5454f131`, `server/src/modules/outbound.ts@5454f131:8`, `server/src/app.ts@5454f131:1315-1647`, `server/src/app.ts@5454f131:1688-1732`, `server/src/app.ts@5454f131:1755-1828`, `server/sql/migrations/sqlite/002-suggestion-previous-status.sql@5454f131` |
| F09 | Per-generation choice of a specific AI model | partial | The standalone selector and state module have component/domain tests and a browser fixture. Product generation currently selects a provider and uses its configured model. The selector has no production mount. Neither generation request schema accepts a specific model ID. | `app/src/ModelSelector.tsx@5454f131:55`, `app/src/domain/modelSelector.ts@5454f131:178`, `app/e2e/fixtures/modelSelectorHarness.tsx@5454f131:6-51`, `app/src/domain/cloudClient.ts@5454f131:557-598`, `server/src/contracts.ts@5454f131:351-370`, `server/src/modules/ai/providers.ts@5454f131`, search F09 |
| F10 | Shopify listing publishing and reconciliation | partial | Sandbox and token-backed HTTP paths cover catalog pull, approved-product push, conflict resolution and signed webhooks. Real Shopify is disabled by default. Production real-mode startup requires versioned AES-256-GCM credential keys and fails closed if validation fails. The connector uses bounded outbound HTTP. OAuth start supplies an authorization URL and callback target. The callback handler and token exchange are missing. Automated tests cover sandbox sync and fixture HTTP. Live real-store sync is unverified. Other independent-site platforms follow the Shopify pilot (Q6). | `server/src/app.ts@5454f131:425-437`, `server/src/app.ts@5454f131:810-920`, `server/src/app.ts@5454f131:1852-2340`, `server/src/modules/shopify/connector.ts@5454f131`, `server/src/modules/shopify/credentials.ts@5454f131`, `server/src/modules/outbound.ts@5454f131`, `app/src/cloudFeatures.tsx@5454f131`, `server/test/server.test.ts@5454f131:686`, `server/test/m1-outbound-http.test.ts@5454f131`, search F10 |
| F11 | Listing publishing to other independent-site platforms | not yet | Shopify is the only sales-channel publishing connector in the pinned source. Follow up with other independent-site platforms after the Shopify pilot (Q6). | Search F11 and the connector and script inventory below. |
| F12 | Runtime-skill generation of custom storefronts | not yet | At the pin, the “UI/UX Pro Max” dial adjusts a fixed template. F03 accounts for the five preset themes. `generateSite` validates a merchant-configured draft, selects approved products, saves the draft and adds a review task when needed. Runtime skill invocation, generated themes and bespoke multi-page layout generation have no functional match. This delivery requires runtime skills to autonomously create new site visuals and interactions with custom page structure and styles. Template application is excluded (Q4). F03 covers export and separate go-live. | `app/src/domain/model.ts@5454f131:60-123`, `app/src/domain/store.ts@5454f131:260-292`, `app/src/domain/staticExport.ts@5454f131:502-505`, `app/src/domain/staticExport.ts@5454f131:733-781`, `app/src/features.tsx@5454f131:3271`, search F12 |
| F13 | Mall campaign registration | not yet | D&T / external. Outside Studio application delivery. No application path was found at the pin. | Search F13 for channel campaign enrollment and registration. |
| F14 | Batch short-video production | not yet | D&T / external. Outside Studio application delivery. V1 records a team-operated TVC workflow. The existing gflow and ffmpeg pipelines stay external. Self-media short video is outside this delivery. | Search F14, `knowledge-base/01-Product/product-definition.md@5d91e4bd` |
| F15 | Live-stream monitoring | not yet | D&T / external. Outside Studio application delivery. No application path was found at the pin. | Search F15 for live-room ingestion, monitoring and alerts. |
| F16 | Ad placement | not yet | D&T / external. Outside Studio application delivery. No application path was found at the pin. The pinned architecture described multi-channel publishing including ads in Phase 3. | Search F16, `docs/product-architecture.md@5454f131:375-379` |
| F17 | Competitor analysis | not yet | D&T / external. Outside Studio application delivery. No application path was found at the pin. | Search F17 for competitor data collection, comparison and reporting. |
| F18 | Short-video analysis | not yet | D&T / external. Outside Studio application delivery. No application path was found at the pin. | Search F18 for video metrics and performance analysis. |
| F19 | Douyin CLI operations | not yet | D&T / external. Outside Studio application delivery. Douyin CLI is not mandatory for this project (Q6). No application path was found at the pin. V1 included a Douyin command-line tool in the product direction. | Search F19 and the connector and script inventory below. `knowledge-base/01-Product/product-definition.md@5d91e4bd` |
| F20 | Trending products and supply-chain search | not yet | D&T / external. Outside Studio application delivery. Matches at the pin cover local assortment selection, an example supplier task, readiness prompts and AI copy defaults. | Search F20, `app/src/App.tsx@5454f131:2264`, `app/src/features.tsx@5454f131:4844`, `server/src/app.ts@5454f131:327`, `server/src/modules/ai/providers.ts@5454f131:535` |
| F21 | Operating overview and performance reporting | partial | The overview summarizes catalog readiness, pending work and site health. The pinned architecture lists traffic, conversion, GMV or revenue, advertising return on spend and channel attribution as roadmap capabilities. External platforms are authoritative. Studio may ingest their data, analyze it for optimization and recommend adjustments (Q5). | `app/src/App.tsx@5454f131:2471`, `app/src/App.tsx@5454f131:2710`, `app/src/domain/store.ts@5454f131`, `app/src/domain/dashboard.test.ts@5454f131`, `docs/product-architecture.md@5454f131:361-378`, search F21 |
| F22 | Localized storefront content and language selection | not yet | Required in this delivery for cross-border DTC (Q2). At the pin, the operator workspace declares `zh-CN` and exported pages declare `lang="en"`. Locale switching and translation groups have no functional match. F26 records the later regional pricing upgrade. | `app/index.html@5454f131:2`, `app/src/domain/staticExport.ts@5454f131:363`, `app/src/domain/staticExport.ts@5454f131:466`, `docs/product-architecture.md@5454f131:361-366`, search F22 |
| F23 | Native cart, checkout, orders, payment, fulfillment and refunds | not yet | Not found. Storefronts and product pages can link to an external seller. The pinned architecture lists native commerce in its Phase 2 plan. External platforms are authoritative for this delivery. Studio may ingest their data, analyze it for optimization and recommend adjustments (Q5). | `app/src/App.tsx@5454f131:2194`, `app/src/domain/model.ts@5454f131:40`, `app/src/domain/model.ts@5454f131:148`, `app/src/domain/staticExport.ts@5454f131:444-448`, `docs/product-architecture.md@5454f131:283-289`, `docs/product-architecture.md@5454f131:368-373`, search F23 |
| F24 | Automatic site-list maintenance and site listing | not yet | Required in this delivery (Q1 and Q7). The pinned workspace holds one site draft. No automatic site-list maintenance or site listing path was found. | `app/src/domain/model.ts@5454f131:133-150`, `app/src/domain/store.ts@5454f131:260-275`, F06 and search evidence below. |
| F25 | Site frontend visual beautification | not yet | Required in this delivery (Q1 and Q7). Runtime skills must autonomously produce new storefront visuals and interactions (F12 and Q4). Preview must support full-site and single-element or single-block export and separate go-live with conflict handling (F03). The pinned builder offers fixed themes. | F03 and F12, `app/src/domain/store.ts@5454f131:260-292` |
| F26 | Regional currency and price lists | not yet | Deferred to a later upgrade (Q2). At the pin, `money()` hardcodes `en-US` and `USD`. Regional currency and price lists have no functional match. | `app/src/domain/model.ts@5454f131:266-269`, `docs/product-architecture.md@5454f131:361-366`, search F22 |

### Search evidence

Run from `businesshub-studio/`. Replace `<pattern>` with the text following the row ID. Exit 1 means no matches within this tracked source scope.

```powershell
git.exe grep -n -I -i -E -e '<pattern>' 5d91e4bd -- ./app/src ./server/src ./server/sql ./scripts ':(exclude,glob)**/*.test.*' ':(exclude,glob)**/*.spec.*' ':(exclude,glob)**/serverWorkspaceFixtures.ts' ':(exclude,glob)**/styles.css'
```

```text
F02  productVariant|variantSchema|optionValues|ProductSitePublication|sitePublicationSchema|importJob|CollectionSchema
F04  verifyDomain|domain.?verif|customDomain|custom_domain|/domains|deploySite|publishRelease|atomicRelease|SiteEnvironment|previewDomain|publish.schedule|schedule.publish|release.health
F05  TaskTemplate|WorkflowRun|automationDefinition|SLA.escalat
F11  amazon marketplace|taobao|tmall|jingdong|pinduoduo|woocommerce|aliexpress|lazada|shopee|tiktok.?shop|temu|marketplace.{0,24}(connector|push|publish)|淘宝|天猫|京东|拼多多
F12  ui.?ux.pro.max|stitch|full.?site|generate(site|storefront|theme|layout)|PageBlock|ContentItem|全站生成|一键建站
F13  mall.?campaign|campaign.{0,30}(registr|enroll|sign.?up)|marketplace.{0,20}promotion|商城活动|活动报名|大促报名
F14  ffmpeg|gflow|\btvc\b|video.{0,30}(generat|render|batch)|(generat|render|batch).{0,20}video|videoAsset|短视频生成|批量短视频
F15  livestream|live.?stream|live.?room|直播
F16  ad.?placement|ad.?campaign|google.ads|meta.ads|advertis|广告投放
F17  competitor|competitive.analysis|竞品|竞争对手
F18  short.?video|video.{0,20}(analy|metric|insight)|短视频|视频分析
F19  douyin|tiktok|抖音
F20  trending.product|product.trend|trend.{0,12}search|supply.?chain|supplier.{0,20}search|1688|热销趋势|爆款|选品|供应链|供应商
F21  page.?views|impressions|conversion.rate|sales.report|attribution|visitor.count|\bgmv\b|\broas\b|经营报表|曝光量|转化率|访问量|归因
F22  translationGroup|localizedContent|PriceList|translation_group|supported_locales|i18n|地区价格表|翻译组
F23  (create|submit|checkout|place|refund)(Order|Payment|Cart|Refund)|stripe|/(orders|payments|cart|refunds|shipments)([^a-z]|$)|退款|支付|购物车|订单|结算
F24  site.?list|site.?registry|list.?sites|multi.?site|site.?directory
```

F12 returned 11 preset and draft-related matches. F20 returned seven non-feature matches for local selection, examples and copy. F23 returned six external-checkout references. The remaining patterns in the block returned zero matches. F24 returned zero matches when run against the pinned source and script directories without path exclusions.

- F06 · `git.exe grep -n -E -e 'memberships|/audit-logs|/workspace' 5d91e4bd -- ./server/src/app.ts` finds the single member-admin `POST /memberships` at line 1078 and the audit and workspace routes. The signed-in user's own tenant memberships are not a tenant roster.
- F09 · `git.exe grep -n -E -e 'ModelSelector|initialSelectorState|generationSubmitted' 5d91e4bd -- ./app/src ./app/e2e ./server/src` finds the state module, component, tests and browser fixture. The production callers and generation contracts in F08–F09 provide provider selection.
- F10 · `git.exe grep -n -I -i -E -e 'oauth|callback|access_token' 5d91e4bd -- ./server/src` finds OAuth start, the callback target and authorization URL construction. It finds no callback handler or token exchange.
- F11 and F19 · `git.exe ls-tree -r --name-only 5d91e4bd -- ./scripts/ ./server/src/modules/` inventories the tracked scripts and connector modules.

## 5. Differences from v1

- Advance the inventory from `5aec9807` to the v0.2.0 code pin `5454f131` and docs-only main pin `5d91e4bd`. The code changes include PR #2 (`d412180`, M1), PR #4 (`f3ce739`, standalone ModelSelector) and PR #3 (`5454f13`, visual redesign). Use pinned paths and reproducible searches for the three status values.
- Give the flat catalog its own implemented scope. Track variants, collections and multi-site assortment separately. Record the shared themes and remaining gallery gap in the static builder. Track draft recovery, managed publishing and runtime skill generation by their own behavior.
- Record PR #2's server-side workspace authorization and cloud snapshot protection. Team cloud remains partial because member listing, revocation and cross-device image sync are open. Workspace backups have a separate media recovery gap. SQLite remains the acceptance database.
- Record AI copy generation, spend controls and the field-level review actions. Specific-model choice remains partial until production wiring exists.
- Keep Shopify partial pending its OAuth callback and real-store verification. Follow up with other independent-site platforms after the Shopify pilot (F10–F11). Automatic site-list maintenance and site listing (F24) and site frontend visual beautification (F25) are required. F13–F20 are D&T or external and are outside Studio application delivery. The gflow and ffmpeg pipelines stay external. Self-media short video and Douyin CLI are outside this delivery.
- Give performance reporting, localization and native commerce explicit status. Record the `zh-CN` operator UI and hardcoded `en-US` / `USD` price display. Record the delivery decisions for market and language, hosted publishing, runtime generation and export, commerce authority and platform sequencing in §6. He sets the completion gates and priority order (Q8).

## 6. Ryan's product decisions

### Q1 · Product boundary and operating outputs (1.1)

> Studio covers only the independent storefront plus selected supporting tools. The items listed are D&T projects, right? Is this reversed? What we need is automatic site-list maintenance and site listing, and site frontend visual beautification. These two must appear in the application delivery. The existing gflow and ffmpeg pipelines stay external. Self-media short video is not something needed at this stage.

The previous draft reversed the Studio and D&T scope. The D&T or external functions in F13–F20 are outside Studio application delivery. F24 and F25 are required in the Studio application delivery.

### Q2 · Merchant market, language and currency (1.2)

> Cross-border DTC. Localized storefront content and language selection are required in this delivery. Regional currency or price lists are not required for now, or belong to a later upgrade item.

### Q3 · Hosted publishing, preview and production (1.3)

> Hosted publishing, while also providing hosted preview and production.

### Q4 · Runtime generation, export and separate go-live (1.4)

> Use runtime skills to generate custom page structure and styles. Do not apply templates. Newly and autonomously produce site beautification visuals and interactions. Interactions in preview must support both full-site export and export of a single element or block alone. The meaning is: only a single element or block can be exported and, with the other blocks unchanged, that element or block alone can go live separately, overwriting the original block. At the same time, before going live, search/retrieve whether separately replacing this block will conflict with the other parts. For example, if other blocks still retain old copy or assets that conflict with the newly launched element or copy, a reminder must be given, and a one-click modify-and-replace function must be provided, to ensure the accuracy and consistency of the frontend information going live.

### Q5 · Commerce and reporting authority (1.5)

> Take external platforms as authoritative. Studio may ingest data and perform optimization analysis, providing adjustment recommendations.

### Q6 · Shopify pilot and follow-up platforms (1.6)

> Douyin CLI is not mandatory for this project. Follow up with other independent-site platforms after the Shopify pilot.

### Q7 · Studio delivery scope (1.7)

> Same as 1.1.

Q7 applies the scope correction in Q1. Both F24 (automatic site-list maintenance and site listing) and F25 (site frontend visual beautification) are required in the application delivery. The gflow and ffmpeg pipelines stay external. Self-media short video is outside Studio application delivery.

### Q8 · Completion gates and priority order (1.8)

> He evaluates and advances on his own.

He sets the completion gates and priority order.

## 7. Deferred decision

### Item 2 · WS3 decision timing

> WS3 Option C weakening points: decide only after both reviews approve. Do not decide now.

## Convergence notes

- **F03, F12 and F25 · Builder and generation.** F03 retains `partial` because the fixed-template ZIP lacks the preview's gallery switching. F03 credits the five preset themes. F12 and F25 are `not yet` because `generateSite` saves a configured draft and queues review. The required runtime-skill generation, preview export, separate go-live and conflict handling are recorded in Q4.
- **F04 · Draft recovery and production rollback.** Snapshot comparison and restoration write workspace state and leave product master data intact. A draft ZIP can be exported. Q3 requires hosted publishing with hosted preview and production. Managed production activation and rollback have no implementation at the pin.
- **F06 and F07 · Team cloud.** F06 takes `partial` because role upsert and revision-checked JSON sync cover only part of member administration and collaboration. Tenant roster, immediate revocation and media binary sync are open. F07 tracks portable recovery independently. Q8 records that He sets the gates and priority order.
- **F08 and F09 · Copy revocation and model choice.** F08 credits field-level revocation with the saved-status rule, conflict check and new workspace revision. It makes no workspace-wide undo promise. F09 keeps the fixture-backed selector partial until the product and server contracts carry the chosen model.
- **F22, F26 and §3 · Market and localization.** §3 records the `zh-CN` interface and hardcoded `en-US` / `USD` price format. Q2 requires localized storefront content and language selection for cross-border DTC. Regional currency and price lists are a later upgrade.
- **F10, §§2 and 5, and Q1–Q8 · Review completeness.** F10 records opt-in real Shopify, credential validation, tests and the OAuth and live verification gaps. §2 uses the architecture's metric terms and §5 records the merge history. The inventory retains both source inventories and records the corrected delivery scope in F13–F20 and F24–F26. Q1–Q8 record Ryan's answers. §7 records the deferred WS3 decision.
