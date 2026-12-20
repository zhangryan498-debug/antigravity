---
title: BusinessHub Studio — PR Register Addendum (2026-12-14)
description: Verified post-M2 and Sweep #11 PR register covering PRs #1 through #103 on zhangryan498-debug/antigravity anchored at origin/main 04687a58, supplementing pr-register.md and pr-register-addendum-2026-12-11.md without altering historical snapshots.
aliases:
  - PR Register Addendum 2026-12-14
  - PR Register 2026-12-14
  - Post-M2 Sweep 11 PR Register
---
## BusinessHub Studio — PR Register Addendum (2026-12-14)

## Baseline and non-destructive notice

Historical snapshots [[pr-register]] (baseline `5aec9807`, PRs `#2`–`#15`) and [[pr-register-addendum-2026-12-11]] (baseline `5454f131`, PRs `#1`–`#22`) are preserved intact. This addendum records the verified repository PR state on `zhangryan498-debug/antigravity` as of `2026-12-14`, anchored strictly at `origin/main` = `04687a5845192e9d4ff454d78c62818c1cfd790f` (`04687a58`, PR `#102`) and live GitHub PR metadata (`#1`–`#103`).

### PR count reconciliation (`#1`–`#103`)

| Range | Total | MERGED | OPEN (Draft / Ready) | CLOSED (Draft / Ready) |
| --- | ---: | ---: | --- | --- |
| `#1`–`#103` | 103 | 92 | 4 (`4` draft / `0` ready) | 7 (`6` draft / `1` ready) |
| `#1`–`#22` | 22 | 19 | 0 (`0` draft / `0` ready) | 3 (`2` draft / `1` ready) |
| `#23`–`#103` | 81 | 73 | 4 (`4` draft / `0` ready) | 4 (`4` draft / `0` ready) |
| `#23`–`#102` | 80 | 73 | 3 (`3` draft / `0` ready) | 4 (`4` draft / `0` ready) |

### State delta for `#1`–`#22` since `2026-12-11`

- **Unchanged since `2026-12-11`:** `#1` (`CLOSED` ready, `2026-12-03`), `#2` (`MERGED` `d412180d`, `2026-12-10`), `#3` (`MERGED` `5454f131`, `2026-12-10`), `#4` (`MERGED` `f3ce739c`, `2026-12-10`), `#21` (`CLOSED` draft, `2026-12-10`).
- **Merged after `2026-12-11`:** `#5`–`#18` merged into `retro/base-3e4eabe5` (`#20` merged into `retro/f5-submit-error-mapping` on `#17`), and the consolidated `retro/base-3e4eabe5` line landed on `origin/main` via PR `#41` (`1a268eae`, `2026-12-11`); `#22` (`ws1/pr3-followups`) merged directly into `main` (`3119fa09`, `2026-12-11`).
- **Closed after `2026-12-11`:** `#19` (`retro/b6-migration-backup-tests`) closed unmerged on `2026-12-11`; its database prerequisites and regression test landed on `main` via PR `#25` (`1daaeb36`) and PR `#32` (`a9dc7c1a`).

## Merged PRs — Part C, Governance, Knowledge Base, WS1 & Retro

Covers all `48` post-`2026-12-11` merges in the governance, rule-checks, KB, WS1, WS3, maintenance, and retro lines (`#5`–`#18`, `#20`, `#22`–`#29`, `#32`–`#49`, `#52`–`#55`, `#64`, `#68`, `#82`).

| PR | Merged (UTC) | Branch (`head` -> `base`) | Merge Commit | Scope & verified summary |
| --- | --- | --- | --- | --- |
| #5 | 2026-12-11 | `retro/f1-selector-tests` -> `retro/base-3e4eabe5` | `18247364` | Test W1-S8-F01 selector lifecycle and default-unavailable state (into retro base; on `main` via #41). |
| #6 | 2026-12-11 | `retro/b1-model-write-tests` -> `retro/base-3e4eabe5` | `bdfdd7e3` | Test stale remembered-model writes for W1-S6-F01 (into retro base; on `main` via #41). |
| #7 | 2026-12-11 | `retro/f2-wiring-unknown-test` -> `retro/base-3e4eabe5` | `176b3adc` | Test W1-S1-F01 unknown-outcome controller reconciliation (into retro base; on `main` via #41). |
| #8 | 2026-12-11 | `retro/b2-model-write-order` -> `retro/base-3e4eabe5` | `b29df437` | Fix B2 model write order to keep newer selection (retargeted into retro base; on `main` via #41). |
| #9 | 2026-12-11 | `retro/f3-selector-stale-token` -> `retro/base-3e4eabe5` | `0401f83d` | Test W1-S10-F01 selector token refresh and unmount behavior (into retro base; on `main` via #41). |
| #10 | 2026-12-11 | `retro/b3-pg-membership-prefs` -> `retro/base-3e4eabe5` | `c2f1bde2` | Test-only B3 PostgreSQL membership preference cascade W1-S9-F02 (into retro base; on `main` via #41). |
| #11 | 2026-12-11 | `retro/b4-server-shutdown` -> `retro/base-3e4eabe5` | `39414b43` | Test W1-S10-F03 server startup and shutdown behavior (into retro base; on `main` via #41). |
| #12 | 2026-12-11 | `retro/f4-editor-generation` -> `retro/base-3e4eabe5` | `6a8bcae1` | Test W1-S10-F04 inline editor generation reproduction (into retro base; on `main` via #41). |
| #13 | 2026-12-11 | `retro/f4-fix-editor-generation` -> `retro/base-3e4eabe5` | `9908dc2a` | Fix W1-S10-F04 editor unsaved edits, error clear, and cancel (into retro base; on `main` via #41). |
| #14 | 2026-12-11 | `retro/b4-fix-server-shutdown` -> `retro/base-3e4eabe5` | `520e040e` | Fix W1-S10-F03 shutdown ordering and package-relative paths (into retro base; on `main` via #41). |
| #15 | 2026-12-11 | `retro/f4-fix-server-draft` -> `retro/base-3e4eabe5` | `566ee679` | Fix F4 server prompt to use product draft fields (into retro base; on `main` via #41). |
| #16 | 2026-12-11 | `retro/b5-offline-guard-tests` -> `retro/base-3e4eabe5` | `67f2fa6b` | Test B5 offline guard wire stub configuration isolation (into retro base; on `main` via #41). |
| #17 | 2026-12-11 | `retro/f5-submit-error-mapping` -> `retro/base-3e4eabe5` | `3145ae79` | Fix F5 mapping of W1-S1-F07 submit error codes to `zh-CN` (into retro base; on `main` via #41). |
| #18 | 2026-12-11 | `retro/b7-offline-guard-gaps` -> `retro/base-3e4eabe5` | `0ee311f6` | Characterize B7 offline guard gaps (retargeted into retro base; on `main` via #41). |
| #20 | 2026-12-11 | `retro/f5-fix-submit-error-mapping` -> `retro/f5-submit-error-mapping` | `4464a3bd` | Fix W1-S1-F07 `zh-CN` error mapping into PR #17 branch (on `main` via #17 and #41). |
| #22 | 2026-12-11 | `ws1/pr3-followups` -> `main` | `3119fa09` | Close PR #3 WS1 follow-ups (stale comment and fixed wait). |
| #23 | 2026-12-11 | `docs/kb-and-operations-into-git` -> `main` | `5d91e4bd` | Track `knowledge-base/` and `docs/operations/` in Git on `main`. |
| #24 | 2026-12-11 | `docs/kb-ops-sync-1` -> `main` | `4bf253c4` | Sync knowledge base and `docs/operations/` after PR #23. |
| #25 | 2026-12-11 | `db/pr19-prereqs-on-main` -> `main` | `1daaeb36` | Backport database prerequisites for PR #19 onto `main`. |
| #26 | 2026-12-11 | `rules/c3-lane-tab-check` -> `main` | `de47a573` | Add rule-doc check `C3` for G1 lane/tab consistency. |
| #27 | 2026-12-11 | `rules/c2-round-cap-check` -> `main` | `8bc95508` | Add rule-doc check `C2` round cap and harden `C3` scan. |
| #28 | 2026-12-11 | `rules/wire-checks-ci` -> `main` | `ed64b931` | Wire rule-doc checks via `check:rules` npm script and CI. |
| #29 | 2026-12-11 | `rules/delete-16-outdated` -> `main` | `4a6e41cd` | Delete 16 outdated rule-text items from inventory iii. |
| #32 | 2026-12-11 | `retro/b6-f06-on-main-v2` -> `main` | `a9dc7c1a` | Add W1-S10-F06 database regression test to `main`. |
| #33 | 2026-12-11 | `docs/redact-privacy-notes` -> `main` | `f5774b3d` | Redact privacy details in three operational and KB files. |
| #34 | 2026-12-11 | `docs/product-definition-v2-answers` -> `main` | `205c02bc` | Record product definition v2 decisions (items 1.1 to 1.8). |
| #35 | 2026-12-11 | `docs/link-cleanup` -> `main` | `70dab682` | Fix dangling KB wikilinks after rule-text deletions. |
| #36 | 2026-12-11 | `docs/dispatch-log-sync` -> `main` | `513caac7` | Sync redacted dispatch-log operational notes. |
| #37 | 2026-12-11 | `docs/no-time-caps` -> `main` | `f4b80aa8` | Drop minute limits from round caps; `C2` counts calls only. |
| #38 | 2026-12-11 | `ci/push-main` -> `main` | `8e8f826b` | Run BusinessHub CI workflow on pushes to `main`. |
| #39 | 2026-12-11 | `retro/f6-a1r2-v3-e2e-stability` -> `retro/base-3e4eabe5` | `e497168d` | Fix `a1r2-v3` `openGeneration` wait for hydrated revision (into retro base; on `main` via #41). |
| #40 | 2026-12-11 | `ws1/slice-21-prep-port` -> `main` | `2464e273` | Extract `ToastFrame` component and test toast role and icon. |
| #41 | 2026-12-11 | `retro/base-3e4eabe5` -> `main` | `1a268eae` | Consolidate `retro/base-3e4eabe5` test and fix line into `main`. |
| #42 | 2026-12-11 | `rules/c4-tool-admissions` -> `main` | `2e75f058` | Add `C4` tool-admissions rule check (Part C slice 3). |
| #43 | 2026-12-12 | `ci/o3-wire-ws1-gate` -> `main` | `744c930b` | Wire WS1 visual gate into `check` and retire `ws1-check`. |
| #44 | 2026-12-12 | `rules/c8-wikilinks` -> `main` | `6180339e` | Add `C8` rule check verifying `knowledge-base/` wikilinks. |
| #45 | 2026-12-12 | `ws1/s12-touch-targets` -> `main` | `b4f9e415` | Keep touch floor off component widths and checkbox box. |
| #46 | 2026-12-12 | `ui/sweep12-s1` -> `main` | `721fd999` | Apply sweep12 UI fixes S1-D8, S1-D3, S1-D1, and P0-7. |
| #47 | 2026-12-12 | `rules/c5-secret-scan` -> `main` | `9b09866e` | Add `C5` secret-pattern checks to rule chain. |
| #48 | 2026-12-12 | `ws1/s12-copy` -> `main` | `7475456d` | Apply #12 slice 2 copy rows (S1-D2, VS-COPY-01, D4-07, D4-10). |
| #49 | 2026-12-12 | `rules/c6-media-allowlist` -> `main` | `845155fd` | Add `C6` check rejecting tracked media in repository. |
| #52 | 2026-12-12 | `rules/c9-map-status` -> `main` | `95d47926` | Add `C9` check verifying repository map Git status claims. |
| #53 | 2026-12-12 | `rules/c10-product-invariants` -> `main` | `1b6db2e2` | Add `C10` validating site product references and timestamps. |
| #54 | 2026-12-12 | `rules/c1-c4b-copy-sync` -> `main` | `8ce0bbfb` | Enforce canonical rule paths and reject placeholder admissions (`C1`/`C4b`). |
| #55 | 2026-12-12 | `ws1/s12-button-min-height` -> `main` | `32ad827c` | Keep taller button min-heights under touch-target floor. |
| #64 | 2026-12-13 | `ws3/option2-stage-a` -> `main` | `f4d2aec3` | WS3 Option 2 Stage A implementation (merged code; live execution held). |
| #68 | 2026-12-13 | `ws1/flake-touchtarget-160` -> `main` | `844d8305` | Open touch-target views at mobile width to fix `:160` flake. |
| #82 | 2026-12-13 | `chore/upgrade-zod-vitest` -> `main` | `edeee45b` | Upgrade Zod and Vitest to v4 across `app` and `server`. |

## Merged PRs — M2 Multi-Site & Addendum A1 (`100%` merged)

Covers all `18` M2 Multi-Site & Addendum A1 PRs (`#50`, `#51`, `#56`–`#63`, `#70`, `#74`–`#77`, `#80`, `#85`, `#87`), closing with M2-S10 Round 3 zero-defect visual and `zh-CN` copy QA sign-off (`06aebd0f`).

| PR | Merged (UTC) | Branch (`head` -> `base`) | Merge Commit | Scope & verified summary |
| --- | --- | --- | --- | --- |
| #50 | 2026-12-12 | `m2/s6a-local-multisite` -> `main` | `fdea9285` | M2-S6a local multi-site domain support. |
| #51 | 2026-12-12 | `m2/s2-migration-006` -> `main` | `8e645793` | M2-S2 add tenant sites migration 006 and migrate workspaces. |
| #56 | 2026-12-12 | `m2/s1-ui-copy-spec` -> `main` | `ce6cb572` | M2-S1 multi-site UI copy, WS1 badge token, and 3-part error spec. |
| #57 | 2026-12-12 | `m2/r1-remove-request-limit` -> `main` | `5363e5a5` | M2-R1 replace inbound body-size refusals with shared memory admission. |
| #58 | 2026-12-12 | `m2/s1-copy-delta` -> `main` | `d29e1d39` | M2-S1 copy delta aligned to Addendum A1 Q1–Q7. |
| #59 | 2026-12-12 | `m2/s3-site-permissions` -> `main` | `2ec53e58` | M2-S3 site permissions (roles, live visibility, bound replay). |
| #60 | 2026-12-13 | `m2/s4-site-registry` -> `main` | `5b52c4df` | M2-S4 site registry implementation. |
| #61 | 2026-12-13 | `m2/s5a-site-writes` -> `main` | `827e1665` | M2-S5a scoped site writes and catalog pruning. |
| #62 | 2026-12-13 | `m2/s5b-site-actions` -> `main` | `1b09f7a2` | M2-S5b scope releases, suggestions, and readiness to sites. |
| #63 | 2026-12-13 | `m2/s6b-cloud-sync` -> `main` | `6c39edfc` | M2-S6b cloud sync client, upload confirmation, and F24 reconciler. |
| #70 | 2026-12-13 | `m2/s7-site-directory-ui` -> `main` | `d46590ce` | M2-S7 site directory and assortment UI. |
| #74 | 2026-12-13 | `m2/s8-cloud-role-grants` -> `main` | `d9422414` | M2-S8 cloud per-site role grants and capability gating. |
| #75 | 2026-12-13 | `m2/s8b-cloud-site-wiring` -> `main` | `60539f8f` | M2-S8b wire cloud site writes and hydration (F1). |
| #76 | 2026-12-13 | `m2/s8c-overview-overflow` -> `main` | `4b32fc4b` | M2-S8c wrap long site overview names at 390px. |
| #77 | 2026-12-13 | `m2/s9-e2e-coverage` -> `main` | `5801bdc7` | M2-S9 multi-site end-to-end test coverage. |
| #80 | 2026-12-13 | `m2/s10a-qa-remediation` -> `main` | `e5bdf663` | M2-S10a resolve site controls, navigation, and listing feedback QA. |
| #85 | 2026-12-13 | `m2/s10b-listing-task-copy` -> `main` | `2d841c6f` | M2-S10b refresh listing task titles with site names. |
| #87 | 2026-12-13 | `m2/s10-visual-qa-r3` -> `main` | `06aebd0f` | M2-S10 Round 3 zero-defect visual and `zh-CN` copy QA sign-off. |

## Merged PRs — Sweep #11 (`S11-B1`..`S11-F5` + `S11-L1`)

Covers all `23` merged Sweep #11 PRs through PR `#102` (`04687a58`), with all merged §3.5 checkpoints accepted.

| PR | Merged (UTC) | Branch (`head` -> `base`) | Merge Commit | Scope & verified summary |
| --- | --- | --- | --- | --- |
| #65 | 2026-12-13 | `sweep11/s11-b1-input-contract` -> `main` | `5e077c7b` | S11-B1 custom AI input contract. |
| #66 | 2026-12-13 | `sweep11/s11-c1-copy-spec` -> `main` | `ec24f45d` | S11-C1 Sweep #11 UI copy specification. |
| #67 | 2026-12-13 | `sweep11/s11-b2-checked-transport` -> `main` | `3bd6faeb` | S11-B2 checked transport layer. |
| #69 | 2026-12-13 | `sweep11/s11-f1-custom-settings` -> `main` | `6cd72b7f` | S11-F1 private custom endpoint settings domain, validation, and UI (R2). |
| #71 | 2026-12-13 | `sweep11/s11-b5a-openai-compatible` -> `main` | `0900c6b4` | S11-B5a OpenAI-compatible custom generation and discovery. |
| #72 | 2026-12-13 | `sweep11/s11-b5b-anthropic-messages` -> `main` | `42dfa96f` | S11-B5b custom Anthropic generation and model discovery. |
| #73 | 2026-12-13 | `sweep11/s11-b5c-gemini-generate-content` -> `main` | `64ed6d4e` | S11-B5c custom Gemini generation and model discovery. |
| #79 | 2026-12-13 | `sweep11/s11-b3-schema-credentials` -> `main` | `bb1c35fe` | S11-B3 store private custom AI configs and restricted audit history. |
| #83 | 2026-12-13 | `sweep11/s11-c1-addendum2-cli-copy` -> `main` | `d8c64439` | S11-C1 Addendum 2 Q13(c) local worker bridge and CLI copy. |
| #86 | 2026-12-13 | `sweep11/s11-b4-settings-auto-fetch` -> `main` | `aaeeff33` | S11-B4 private AI settings, model discovery, and workspace policy. |
| #88 | 2026-12-13 | `sweep11/s11-b4b-failed-discovery-audit` -> `main` | `2f743f85` | S11-B4b audit failed custom model discovery attempts. |
| #89 | 2026-12-13 | `sweep11/s11-b6-routing-consent-alerts` -> `main` | `021a2a81` | S11-B6 qualify custom routes and record daily spend alerts. |
| #90 | 2026-12-14 | `sweep11/s11-b9-test-action` -> `main` | `d06923c1` | S11-B9 add explicit custom provider Test action. |
| #91 | 2026-12-14 | `sweep11/s11-b10-cli-bridge` -> `main` | `bdd93ec5` | S11-B10 enforce offline CLI bridge ingress and limits. |
| #92 | 2026-12-14 | `sweep11/s11-b4c-consent-policy` -> `main` | `42ac1a8c` | S11-B4c record custom AI consent and expose role-scoped policy. |
| #94 | 2026-12-14 | `sweep11/s11-c1b-post-commit-copy` -> `main` | `5f77f396` | S11-C1b Addendum 3 post-commit sync-failure copy (Q08(d)). |
| #95 | 2026-12-14 | `sweep11/s11-b9b-test-expiry` -> `main` | `1a305897` | S11-B9b report expiry metadata for custom AI test results. |
| #96 | 2026-12-14 | `sweep11/s11-f2-custom-settings-integration-r2` -> `main` | `fcb1605e` | S11-F2 R2 preserve test expiry and recover saved settings. |
| #97 | 2026-12-14 | `sweep11/s11-b7-single-generation` -> `main` | `835f7523` | S11-B7 support custom single-suggestion generation on server. |
| #98 | 2026-12-14 | `sweep11/s11-b7b-custom-alerts` -> `main` | `0ff736c3` | S11-B7b expose passive workspace spend alerts to managers. |
| #99 | 2026-12-14 | `sweep11/s11-b8-batch-generation` -> `main` | `fc5f34e1` | S11-B8 batch generation HTTP routes and acceptance receipts. |
| #101 | 2026-12-14 | `sweep11/s11-l1-launcher` -> `main` | `638ee25c` | S11-L1 update Windows and macOS launchers with worker supervision. |
| #102 | 2026-12-14 | `sweep11/s11-f5-cli-bridge-ui` -> `main` | `04687a58` | S11-F5 add CLI bridge controls and manual quota dashboard. |

## Closed (unmerged) PRs since `2026-12-11`

Pre-baseline closed PRs `#1` (`2026-12-03`) and `#21` (`2026-12-10`) remain recorded in [[pr-register-addendum-2026-12-11]]. Together with the `5` PRs below, total unmerged closed PRs across `#1`–`#103` equal `7`.

| PR | State | Branch (`head` -> `base`) | Closed (UTC) | Scope & closure note |
| --- | --- | --- | --- | --- |
| #19 | `CLOSED` (draft) | `retro/b6-migration-backup-tests` -> `retro/base-3e4eabe5` | 2026-12-11 | Superseded by PR #25 and PR #32 backports onto `main`. |
| #30 | `CLOSED` (draft) | `scratch/rules-ci-violation` -> `rules/wire-checks-ci` | 2026-12-11 | Throwaway rule-step red CI verification probe. |
| #31 | `CLOSED` (draft) | `scratch/rules-ci-violation-2` -> `rules/wire-checks-ci` | 2026-12-11 | Throwaway r2 rule-step red CI verification probe. |
| #78 | `CLOSED` (draft) | `m2/s10-visual-qa` -> `m2/s9-e2e-coverage` | 2026-12-13 | M2-S10 Round 1 visual and `zh-CN` copy QA report (superseded by #87). |
| #84 | `CLOSED` (draft) | `m2/s10-visual-qa-r2` -> `m2/s10a-qa-remediation` | 2026-12-13 | M2-S10 Round 2 visual and `zh-CN` copy QA report (superseded by #87). |

## Current open / held Draft PRs (`2026-12-14`)

| PR | State | Branch (`head` -> `base`) | Head SHA | Scope & hold status |
| --- | --- | --- | --- | --- |
| #81 | `OPEN` (draft) | `ws3/option2-stage-a-live-adapters` -> `main` | `48ffa67a` | WS3 Option 2 Stage A live adapters (partial); held under `worker1`/`WS3` live-run HOLD. |
| #93 | `OPEN` (draft) | `sweep11/s11-f2-custom-settings-integration` -> `sweep11/s11-b4c-consent-policy` | `15f89498` | Earlier S11-F2 draft targeting B4c branch; held open (S11-F2 R2 landed on `main` via PR #96). |
| #100 | `OPEN` (draft) | `sweep11/s11-f3a-single-generation-ui` -> `main` | `11053449` | S11-F3a private custom single-generation UI and live Q02(d) spend alerts; paused on Codex weekly limit. |
| #103 | `OPEN` (draft) | `docs/s11-ui-design-system-s9` -> `main` | `fc52e53d` | Add Section 9 Sweep #11 custom endpoint and CLI UI contract in `docs/ui-design-system.md`. |

## Strict HOLDs and paused lines (`2026-12-14`)

- **`worker1` / WS3 live-run HOLD:** Although WS3 Stage A code landed via PR `#64` (`f4d2aec3`) and partial Draft PR `#81` (`48ffa67a`) remains open, live WS3 execution on `worker1` stays strictly on HOLD awaiting Ryan's shared-account risk decision (see [[ws3-backup]]).
- **Mac r4 `3135c0ca` HOLD:** Mac r4 (`G1-Final` on clean branch `3135c0ca`) remains strictly on HOLD for manual execution on Ryan's Mac; `worker1` is excluded from Mac r4 steps (see [[u-17]]).
- **`S11-B7c` & PR `#100` Codex quota pause:** `S11-B7c` (unpushed local commit `cdc2957e`) and held Draft PR `#100` (`S11-F3a`) are paused at the Codex weekly quota limit; dependent Sweep #11 waves (`S11-F3b`/`S11-F4`) remain gated until quota resets.
- **M3 / M4 proposals:** Blind Role 2 R1 proposal work for M3/M4 planning is in progress under non-GPT capacity.

## Related pages

- [[Home]]
- [[project-overview]]
- [[repo-and-branch-map]]
- [[pr-register]]
- [[pr-register-addendum-2026-12-11]]
- [[u-17]]
- [[ws3-backup]]
