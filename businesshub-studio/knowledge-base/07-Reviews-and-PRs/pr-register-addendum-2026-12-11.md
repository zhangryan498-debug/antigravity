---
title: BusinessHub Studio — PR Register Addendum (2026-12-11)
description: Complete verified snapshot of PRs #1 through #22 on zhangryan498-debug/antigravity as of 2026-12-11, supplementing stale pr-register.md without modifying existing text.
aliases:
  - PR Register Addendum
  - PR Register 2026-12-11
  - Current PR Register
---
## BusinessHub Studio — PR Register Addendum (2026-12-11)

## Baseline and drift notice

The existing page [[pr-register]] lists `main` at `5aec9807`, marks PRs #2–#4 as `merge-held`, omits PR #1, and stops at PR #15. Under the non-destructive gap-fill constraint, [[pr-register]] is left untouched until daily tidy reconciles it; this addendum records the full verified state of PRs #1–#22 on `zhangryan498-debug/antigravity` as of 2026-12-11 (`origin/main` at `5454f131`, local `main` at `5aec9807`).

## Verified PR register (#1–#22)

| PR | State | Branch (`head` -> `base`) | Head SHA | Scope & latest verified status |
| --- | --- | --- | --- | --- |
| #1 | `CLOSED` (ready) | `chore/env-setup` -> `main` | `e043d37d` | Environment setup config; closed per Ryan (2026-12-03). |
| #2 | `MERGED` (ready) | `m1/candidate` -> `main` | `de6f10b1` | M1 candidate / U-17; merged into `origin/main` at `d412180` (2026-12-11). |
| #3 | `MERGED` (ready) | `ws1/visual-redesign` -> `main` | `ee31c258` | WS1 visual redesign; merged into `origin/main` at `5454f131` (2026-12-11). |
| #4 | `MERGED` (ready) | `a1r2/f2-s1-model-selector` -> `main` | `1b5e087c` | A1 r2 F2-S1 model selector; merged into `origin/main` at `f3ce739` (2026-12-11). |
| #5 | `OPEN` (draft) | `retro/f1-selector-tests` -> `retro/base-3e4eabe5` | `7c4f9c15` | W1-S8-F01 selector lifecycle tests; Role 2 `APPROVED` R2 (per [[pr-register]]). |
| #6 | `OPEN` (draft) | `retro/b1-model-write-tests` -> `retro/base-3e4eabe5` | `616b8fd8` | W1-S6-F01 stale remembered-model tests; Role 1 `APPROVED` R2 (paired with #8). |
| #7 | `OPEN` (draft) | `retro/f2-wiring-unknown-test` -> `retro/base-3e4eabe5` | `d6044f28` | W1-S1-F01 unknown-outcome reconcile test; `APPROVED` (per [[pr-register]]). |
| #8 | `OPEN` (draft) | `retro/b2-model-write-order` -> `retro/b1-model-write-tests` | `e2d66f72` | W1-S6-F01 keep newer remembered model fix; Role 1 `APPROVED` R2. |
| #9 | `OPEN` (draft) | `retro/f3-selector-stale-token` -> `retro/base-3e4eabe5` | `0ee76539` | W1-S10-F01 selector token refresh & unmount test; Role 2 `APPROVED` R2. |
| #10 | `OPEN` (draft) | `retro/b3-pg-membership-prefs` -> `retro/base-3e4eabe5` | `d20067fe` | W1-S9-F02 PostgreSQL membership preference cascade test; Role 1 `APPROVED` R1. |
| #11 | `OPEN` (draft) | `retro/b4-server-shutdown` -> `retro/base-3e4eabe5` | `dbfd5e89` | W1-S10-F03 server startup/shutdown tests; Role 1 `APPROVED`. |
| #12 | `OPEN` (draft) | `retro/f4-editor-generation` -> `retro/base-3e4eabe5` | `ad290db4` | W1-S10-F04 inline editor generation test; Role 2 `APPROVED` R2. |
| #13 | `OPEN` (draft) | `retro/f4-fix-editor-generation` -> `retro/f4-editor-generation` | `8c7be9d5` | W1-S10-F04 client unsaved-edits/error/cancel fix; Role 2 `APPROVED` R2. |
| #14 | `OPEN` (draft) | `retro/b4-fix-server-shutdown` -> `retro/b4-server-shutdown` | `af642da4` | W1-S10-F03 shutdown ordering & path fix; Role 1 `APPROVED`. |
| #15 | `OPEN` (draft) | `retro/f4-fix-server-draft` -> `retro/f4-editor-generation` | `50a6eeab` | W1-S10-F04 server product draft fields fix; Role 1 `APPROVED`. |
| #16 | `OPEN` (draft) | `retro/b5-offline-guard-tests` -> `retro/base-3e4eabe5` | `539b0b31` | Retro B5 wire stub configuration isolation; open draft. |
| #17 | `OPEN` (draft) | `retro/f5-submit-error-mapping` -> `retro/base-3e4eabe5` | `cd0f5d5b` | W1-S1-F07 submit error code mapping test; Role 2 Track B `APPROVED` (2026-12-10); stays open draft. |
| #18 | `OPEN` (draft) | `retro/b7-offline-guard-gaps` -> `retro/b5-offline-guard-tests` | `502482f8` | Retro B7 offline guard gaps; Track B `APPROVED` by Role 1 (incl. body refresh). |
| #19 | `OPEN` (draft) | `retro/b6-migration-backup-tests` -> `retro/base-3e4eabe5` | `96755fcf` | Retro B6 W1-S10-F06 migration/startup tests; approved; Route A one-file PR from `main` dispatched (2026-12-11). |
| #20 | `OPEN` (draft) | `retro/f5-fix-submit-error-mapping` -> `retro/f5-submit-error-mapping` | `2547ecf6` | W1-S1-F07 submit error `zh-CN` copy mapping fix; copy sign-off Track B `APPROVED` by Role 2; E2E copy fix pushed (`2547ecf6`), Role 2 Track B `APPROVED_WITH_CONDITIONS` (2026-12-10), CI run `48613193745` (`BusinessHub SQLite check`) completed `success` on `2547ecf6`. |
| #21 | `CLOSED` (draft) | `scratch/draft-pr-probe-head` -> `scratch/draft-pr-probe-base` | `be5d3c28` | Closed scratch probe for draft PR script. |
| #22 | `OPEN` (draft) | `ws1/pr3-followups` -> `main` | `28d4cdb4` | Close PR #3 follow-ups (stale comment, fixed wait); Role 2 `APPROVED_WITH_CONDITIONS`, CI green, stays draft. |

## Non-PR publication note

- `origin/ws3/slice4b-publication` (`082cc4a8`) was pushed and Track B accepted by Role 1 on 2026-12-11 with no PR opened; live WS3 activation awaits Ryan's decision.

## Related pages

- [[Home]]
- [[pr-register]]
- [[repo-and-branch-map]]
- [[kb-gap-audit-2026-12-11]]
