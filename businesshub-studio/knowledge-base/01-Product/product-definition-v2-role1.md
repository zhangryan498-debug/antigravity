---
title: BusinessHub Studio product definition
description: Role 1 draft of the owner's product definition for Track A convergence.
---

## BusinessHub Studio product definition v2 · Role 1 draft

## 1. What the product is

BusinessHub Studio is a Chinese-first e-commerce operations workspace for independent-store merchants and their teams. The merchant keeps one authoritative record for each product. The team reuses its facts, images and approved copy across storefront and product detail pages, channel listings and short video. After launch, the same workspace should help operators manage promotions, live streams, ads and the work those activities generate.

The merchant's tenant owns its records and controls who can edit, approve and publish. The team works in drafts and uses explicit releases to decide what customers see. Customers visit the published storefront or sales channel. The architecture describes these boundaries in §§0–5. `docs/product-architecture.md@5454f131`

## 2. Core purpose

- Shorten the time from importing the first SKU to putting an approved storefront in front of customers. Reuse the same product facts when preparing the next listing, page or video.
- Give the merchant control over what goes out. AI prepares suggestions, and a permitted team member decides what to accept. Budgets, attribution, audit history and recoverable releases let the team trace decisions and correct mistakes.
- Make day-to-day operations easier to act on. Show missing content, stock risks and work awaiting review, assign the next task, and use channel performance to guide later work. The architecture proposes first-publish time, approval turnaround and recovery time as measures of the first operating loop. `docs/product-architecture.md@5454f131`

## 3. Final presentation form

- A Simplified Chinese React workspace backed by a Node server. A merchant can start it locally with `start-businesshub.cmd` on Windows or `start-businesshub.command` on macOS. A team can connect the browser workspace to a shared tenant service for collaboration. Browser state and image storage support local work, while cloud operations use the connected server. At the reviewed revision, SQLite is the acceptance database and PostgreSQL has an experimental adapter. `app/index.html@5454f131`, `app/src/domain/store.ts@5454f131`, `app/src/domain/imageStorage.ts@5454f131`, `server/src/index.ts@5454f131`, `README.md@5454f131`
- The merchant works from the overview, catalog, storefront builder, automations, task board and cloud workbench. Customers see the storefront or listing produced from the approved release. The intended outputs are deployable storefronts and product detail pages, approved channel listings, short-video files and operating reports. A Douyin command-line entry point is part of the v1 product direction.
- The Phase 0–3 roadmap starts with onboarding a merchant and publishing its first site. It then moves to repeatable operation, a commercial loop, and scale across agencies, sites and channels. The roadmap places full checkout and order management beyond the MVP. The ownership of commerce in the final product is an open decision below. `docs/product-architecture.md@5454f131` (§§5.5 and 7)

## 4. Functions

**Source revision:** `5454f1317d8af61d18c32b9260600a198b4c6444`, the supplied main revision. Paths are relative to `businesshub-studio/`. **In code** means an application path exists for the stated function. **Partial** means a narrower version or component exists. **Not yet** means the stated function was not found in the pinned source. This is source evidence. Live provider calls, deployment and browser behavior were not exercised for this draft.

For a table entry that says “search”, use its pattern in the command below. Backslashes before table pipes are Markdown escapes. The search covers tracked application, server and script files. For searches with matches, the entry describes what the matches implement.

```powershell
git.exe grep -n -I -i -E -e '<pattern>' 5454f131 -- app/src server/src server/sql scripts ':(exclude,glob)**/*.test.*' ':(exclude,glob)**/serverWorkspaceFixtures.ts' ':(exclude,glob)**/styles.css'
```

| Function | Status | Evidence at `5454f131` |
| --- | --- | --- |
| Product catalog, SKUs, import and media | in code | `app/src/features.tsx@5454f131` (`Catalog`) and `app/src/domain/model.ts@5454f131` (`productInputSchema`) cover the product record, SKU, price, stock and images. `app/src/domain/csvImport.ts@5454f131` validates imports, `app/src/domain/shopifyCsv.ts@5454f131` reads and writes Shopify CSV, and `app/src/domain/imageStorage.ts@5454f131` stores images in IndexedDB. |
| Variant families and site-specific assortment | partial | `app/src/domain/model.ts@5454f131` defines one SKU, price and stock count per product record and a single `SiteDraft` with selected product IDs. A parent/variant model and per-site publication records were not found. Search `productVariant\|variantSchema\|optionValues\|ProductSitePublication\|sitePublicationSchema`. |
| Storefront and product detail page builder, preview and ZIP export | in code | `app/src/features.tsx@5454f131` (`Builder`, `InteractiveStorefrontCanvas`) and `app/src/domain/staticExport.ts@5454f131` (`buildStaticSite`, `packageStaticSite`) use shared theme tokens. A preview thumbnail button switches the main image. Export lays out thumbnails as static images. |
| Drafts, release history and production publishing | partial | `app/src/domain/store.ts@5454f131` creates versioned snapshots. `app/src/domain/releaseHistory.ts@5454f131` compares them and restores a site draft. `server/src/modules/workspace/permissions.ts@5454f131` guards changes to cloud snapshots. Managed production activation, custom-domain verification and scheduled site publishing were not found. Search `verifyDomain\|domain.?verif\|/domains\|deploySite\|publishRelease\|atomicRelease\|previewDomain\|publish.schedule\|schedule.publish\|release.health\|staging\|自定义域名`. |
| Workflows, task board and scheduled operations checks | in code | `app/src/domain/store.ts@5454f131` runs workspace rules and transitions tasks. `app/src/features.tsx@5454f131` renders the controls. `server/src/app.ts@5454f131` provides scheduler configuration and run-now, and `server/src/index.ts@5454f131` runs the background timer. |
| Team tenants, members, permissions, sync and audit | in code | `server/src/app.ts@5454f131` handles registration, membership, tenant access, revision-checked workspace reads and writes, and audit entries for key actions. `server/src/modules/workspace/permissions.ts@5454f131` enforces action permissions. `app/src/cloudFeatures.tsx@5454f131` provides push, pull, member management and audit views. The workspace model has one site and tenant-level roles. |
| Workspace backup and recovery | partial | `app/src/domain/backup.ts@5454f131` and `app/src/App.tsx@5454f131` support local JSON export and import. `server/src/app.ts@5454f131` provides tenant backup import and export. The browser backup contains image references, so restoring it on another device requires re-uploading the image files. |
| AI copy suggestions, cost controls and human review | in code | `app/src/cloudFeatures.tsx@5454f131` submits single suggestions for product or site copy and batches for missing product copy. `server/src/modules/ai/providers.ts@5454f131` has OpenAI, Anthropic and Gemini adapters. `server/src/app.ts@5454f131` checks the tenant budget and circuit breaker, stores suggestions for review, and handles accept, reject and revoke. |
| Per-generation choice of a specific AI model | partial | `app/src/cloudFeatures.tsx@5454f131` sends a provider per request. `server/src/contracts.ts@5454f131` defines that request, and `server/src/modules/ai/providers.ts@5454f131` chooses the configured provider model. `app/src/ModelSelector.tsx@5454f131` and `app/src/domain/modelSelector.ts@5454f131` exist and are exercised by `app/e2e/fixtures/modelSelectorHarness.tsx@5454f131`. A product entry point using that selector was not found in the search `ModelSelector\|initialSelectorState\|generationSubmitted`. |
| Shopify listing publishing and reconciliation | partial | `server/src/app.ts@5454f131` and `server/src/modules/shopify/connector.ts@5454f131` cover token-based pull, push of approved products, conflict resolution and webhooks. OAuth start builds the authorization URL. The callback and token-exchange handler were not found. Search `oauth\|callback\|access_token` returned the start route and a redirect target. |
| Listing publishing to other channels | not yet | Not found. Search `douyin\|tiktok\|taobao\|tmall\|jingdong\|pinduoduo\|amazon marketplace\|marketplace.{0,24}(connector\|push\|publish)\|抖音\|淘宝\|天猫\|京东\|拼多多`. |
| Full-site generation by a UI/UX skill | not yet | No runtime skill-driven generation found. Search `ui.?ux.pro.max\|stitch\|full.?site\|generate(site\|storefront\|theme\|layout)\|全站生成\|一键建站` found fixed themes in `app/src/domain/model.ts@5454f131` and `generateSite` in `app/src/domain/store.ts@5454f131`, which saves a merchant-configured draft and selects approved products. |
| Mall campaign registration | not yet | Not found. Search `mall.?campaign\|campaign.{0,30}(registr\|enroll\|sign.?up)\|marketplace.{0,20}promotion\|商城活动\|活动报名\|大促报名`. |
| Batch short-video production | not yet | No application workflow found. Search `ffmpeg\|gflow\|tvc\|video.{0,30}(generat\|render\|batch)\|(generat\|render\|batch).{0,20}video\|短视频生成\|批量短视频`. V1 records a team-run TVC workflow using gflow and ffmpeg. |
| Live-stream monitoring | not yet | Not found. Search `livestream\|live.?stream\|live.?room\|直播间\|直播监控\|直播`. |
| Ad placement | not yet | Not found. Search `ad.?placement\|ad.?campaign\|google.ads\|meta.ads\|advertis\|广告投放`. |
| Competitor analysis | not yet | Not found. Search `competitor\|competitive.analysis\|竞品\|竞争对手`. |
| Short-video analysis | not yet | Not found. Search `short.?video\|video.{0,20}(analy\|metric\|insight)\|短视频\|视频分析`. |
| Douyin CLI operations | not yet | Not found. Search `douyin\|tiktok\|抖音`. `git ls-tree -r --name-only 5454f131 -- scripts server/src/modules` showed project tooling and AI, workspace and Shopify modules. |
| Trending product and supply-chain search | not yet | No external discovery workflow found. Search `trending.product\|product.trend\|trend.{0,12}search\|supply.?chain\|supplier.{0,20}search\|热销趋势\|选品\|供应链\|供应商` found local product-selection copy and supplier-related placeholder text. |
| Operating overview and growth reporting | partial | `app/src/App.tsx@5454f131` (`Overview`) shows workspace readiness, task and site-health indicators. Traffic, conversion and attribution reporting were not found. Search `page.?views\|impressions\|conversion.rate\|sales.report\|attribution\|visitor.count\|经营报表\|曝光量\|转化率\|访问量\|归因`. |
| Multilingual storefront content and regional price lists | not yet | Not found. Search `translationGroup\|localizedContent\|PriceList\|translation_group\|地区价格表\|翻译组`. |
| Native cart, payment, orders and refunds | not yet | No native commerce endpoints found. Search `(create\|submit\|checkout\|place\|refund)(Order\|Payment\|Cart\|Refund)\|stripe\|/(orders\|payments\|cart\|refunds)([^a-z]\|$)\|退款\|支付\|购物车\|订单\|结算` found external checkout links in `app/src/features.tsx@5454f131` and `app/src/domain/staticExport.ts@5454f131`. |

### Differences from v1

- Replaced the `5aec9807` inventory with a `5454f131` source check. The product aim remains one merchant-owned record feeding production and operations.
- Split AI copy and approval from specific-model choice. Copy generation, provider selection, budgets and review are in main. The specific-model selector has a component and a harness, with production wiring still open at this pin.
- Kept the storefront and detail-page builder as implemented. Named a concrete preview/export gap and distinguished deployable ZIPs and restorable snapshots from managed publishing.
- Replaced the broad cloud permission caveat with observed coverage and limits. Tenant access and action checks exist. The model has one site per workspace, and the JSON backup omits local image files.
- Kept Shopify publishing partial and separated other channels. Confirmed token-based sync and OAuth start, identified the missing callback, and kept the external TVC workflow and runtime UI/UX-skill generation out of the implemented application inventory.
- Brought in the architecture's first-site journey and Phase 0–3 boundaries. Added explicit status for the richer catalog model, releases, reporting, localization and native commerce.

### Open questions for Ryan

1. What must count as the first successful publish for a merchant: deployment of an exported storefront, or managed domains and production rollback inside Studio?
2. Which channel should follow the Shopify pilot, and which single merchant action should that integration prove first? Where does the Douyin CLI fit?
3. Should full-site generation choose and populate approved themes, or should it generate new page structures and styling? Which preview behaviors must carry into the published export?
4. Which outputs should Studio own in-app in the first operating release, and which can stay with specialist workflows? Short-video production, live monitoring and operating reports are the immediate choices.
5. In the final product, should Studio own checkout and orders, or should external platforms remain authoritative while Studio synchronizes the operating data?
