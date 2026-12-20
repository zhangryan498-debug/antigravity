---
title: BusinessHub codebase read-through findings (He, 2026-12-01)
description: He's own full read-through of businesshub-studio at HEAD 5aec980 — architecture facts and issues found, used to check the Role 1 / Role 2 unified opinion.
aliases: [businesshub audit, businesshub findings, read-through, next-phase review baseline]
---

Repo: D:\work\antigravity\businesshub-studio, main @ 5aec980. No CI (.github absent). Read in full: docs, server (index, app.ts, contracts, repository SQLite+Postgres, ai/providers, shopify/connector, test list), app domain layer, configs, launchers; UI files (App.tsx, features.tsx, cloudFeatures.tsx, styles.css, ui-design-system.md) read in full by He's fork.

## Architecture facts

- app: React 18 + Vite 6 + TS + zod; local-first, state in localStorage `businesshub-studio:v1`, images in IndexedDB `businesshub-media:v1` (never synced to server; backup excludes images).
- server: Node>=22.5 raw node:http monolith, one ~2400-line if-chain router in app.ts; SQLite (node:sqlite) default, Postgres if DATABASE_URL; DDL re-applied on each start, no migration tool.
- Whole workspace stored as one JSON blob per tenant (tenant_workspaces.state_json) — diverges from normalized model in docs/product-architecture.md.
- contracts.ts duplicates app/src/domain/model.ts (not a shared package). Workflow rules duplicated: app store.ts runWorkflow vs server executeServerAutomationRun.
- Cloud sync: manual "sync" button only -> PUT /workspace with whole state; 409 VERSION_CONFLICT banner offers pull or admin-only force overwrite via /migrate/import-backup (no expectedRevision).
- Tests: server 7 big scenario tests (SQLite only; Postgres untested); unit 178 it/test lines (README says 178); e2e 102 test lines in 15 specs (README says 98). Playwright reuseExistingServer:true on 4180 can hit a dev server with real data.
- Versions: README v0.3.0, packages 0.2.0, AI user agent 0.3.0. app/README says pnpm but lockfile is npm.

## Issues found (evidence in code)

Security/RBAC:

- PUT /workspace guarded only by workspace:write + count heuristics (fewer products -> catalog:delete; more releases -> release:publish): editor/operator can set ready without catalog:approve, change prices/site, swap products at same count; release:rollback unused (restore adds a release -> needs publish).
- UI enforces permissions only in cloudFeatures; Catalog/Builder/Flows/Board never read permissions.
- Bearer token in sessionStorage (XSS-readable) although server supports HttpOnly cookie.
- SHOPIFY_TOKEN_SECRET has no prod guard: connector.ts falls back to hard-coded "businesshub-dev-local-secret-do-not-use-in-prod".
- upsertMemberRole default password "ChangeMe123!"; UI prefills new-member password "MemberPass!2026"; admin can grant owner; no member removal / tenant switch endpoints.
- scheduler notifyWebhookUrl any http(s) URL (SSRF); 500 handler leaks raw err.message; CSRF passes cookie requests with no Origin; webhook payload honors simulateFailure in prod code; duplicate-email register -> 500 not 409; sessions never purged; rate-limit buckets never pruned; Idempotency keyed by (tenant,key) only, saved non-atomically; import-backup unconditional overwrite.
Shopify:
- OAuth start points to /api/v1/shopify/oauth/callback which does not exist; state nonce not stored.
- Admin REST API 2024-10 (outdated version; REST product APIs legacy vs GraphQL); only first variant; limit=50 no pagination; inventory_quantity write via variant.
- Push sequential, mappings saved after loop -> partial failure can duplicate; "retrying" webhook status has no background worker; Postgres upsertShopifyMappings not transactional; sandbox remote store in-memory.
AI:
- Budget only pre-checked (concurrent overspend); batch generate synchronous (20 products x 2 fields x 25s); mid-batch error discards response though suggestions persisted; accept/revoke non-atomic; stale default models (gpt-4o-mini, claude-3-5-haiku-latest, gemini-2.5-flash); prompts and errors Chinese-only, language fixed zh-CN in UI.
Ops/infra:
- Scheduler = per-process setInterval, no lock (double-run multi-instance); outbox events written never consumed.
- SQLite vs Postgres drift: PG authenticateUser ignores tenant status; slug differs; outbox payload differs; PG audit list no tiebreak.
- vite dev host 0.0.0.0 exposes dev server on LAN.
Frontend:
- App.tsx ~3000 lines / features.tsx ~4900 / cloudFeatures ~2000 monolith components; business rules in UI (overview health weights, task routing by Chinese substrings, threshold clamp).
- commit() sets state before save -> silent divergence on quota failure (toast only, contradicts design doc 5.3).
- SKU duplicate check case-sensitive in editor, export fails on lowercase-duplicate slugs.
- localStorage releases snapshot full products; critical size ~16 products worst case.
- README "100% same-source" preview vs export claim is false: preview is JSX with different paddings, hero art, fallbacks, headings language, footer, product page model.
- Design-token drift vs docs/ui-design-system.md (colors, font DM Sans vs Inter, topbar 68 vs 64, focus ring, breakpoints); styles.css re-declares ~40 selectors.
- a11y: modals without focus trap/aria-modal, div role=button cards, window.confirm; i18n: all strings hard-coded Chinese, export lang="en" with Chinese text.
- Perf: global keydown effect re-subscribes each render; JSON.stringify compares per keystroke; effects with new-array deps run every render.
