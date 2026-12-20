---
title: BusinessHub Studio — Project Overview
description: Onboarding overview of BusinessHub Studio architecture, governance, current post-M2 and Sweep #11 baseline, workspace boundaries, and reading order for new bots.
aliases:
  - Project Overview
  - businesshub-studio overview
---
## BusinessHub Studio — Project Overview

## What this project is

BusinessHub Studio (`businesshub-studio`) is a local-first e-commerce operations workspace built for a merchant team, with a `zh-CN` UI as the primary interface. The application stack pairs a React 18, Vite 6, and TypeScript client with a Node (`>= 22.5`) server and an isolated `local-worker/` CLI bridge. SQLite serves as the database acceptance gate across milestones M0–M4, while PostgreSQL remains experimental. Detailed scope and product definitions live in [[product-definition]] (note that the `01-Product` directory is maintained by Role 1 and Role 2), and codebase architecture findings are documented in [[businesshub-readthrough]].

## Current baseline & milestone status (`2026-12-14`)

- **Mainline (`origin/main`):** `04687a58` (`04687a5845192e9d4ff454d78c62818c1cfd790f`, merged PR `#102` `S11-F5` on `2026-12-14`). See [[pr-register-addendum-2026-12-14]] for the complete verified PR register (`#1`–`#103`).
- **M1, M2 Multi-Site & Addendum A1:** `100%` merged on `main`, closing M2 with M2-S10 Round 3 zero-defect visual and `zh-CN` copy QA sign-off (PR `#87`, `06aebd0f`).
- **Sweep #11 (Private Custom AI & Local CLI Bridge):** Merged on `main` through `S11-F5` (PR `#102`, `04687a58`) including `S11-L1` launcher supervision (PR `#101`, `638ee25c`), with all merged §3.5 checkpoints accepted.
- **Paused & in-progress lines:**
  - `S11-B7c` (unpushed local commit `cdc2957e`) and held Draft PR `#100` (`S11-F3a`) are paused on the Codex weekly quota limit, holding dependent waves (`S11-F3b`/`S11-F4`).
  - M3/M4 blind Role 2 R1 proposal work is in progress.
  - Open/held Draft PRs as of `2026-12-14`: `#81` (WS3 Stage A live adapters partial), `#93` (earlier S11-F2 draft targeting B4c; R2 merged as `#96`), `#100` (`S11-F3a`), and `#103` (`docs/ui-design-system.md` Section 9 Sweep #11 contract).
- **Strict HOLDs:** Live `worker1` / `WS3` execution remains strictly on HOLD awaiting Ryan's shared-account risk decision ([[ws3-backup]]); Mac r4 (`3135c0ca`) remains strictly on HOLD for manual execution on Ryan's Mac with `worker1` excluded ([[u-17]]).

## Governance & ownership

Human decision-maker Ryan sets project direction and approves escalations, budgets, and releases. Since 2026-12-01, He (Chief of Staff) serves as Project Owner of `businesshub-studio`, consolidating reviews and acting as the sole poster to the `Businesshub` room. Milestone or complex deliverables follow Track A (parallel framework alignment and alternating cross-review between Role 1 and Role 2), while small bounded tasks follow Track B (direct dispatch by He, line lead or Art Director acceptance, and single-reviewer acceptance). Standing project decisions and operational rules are recorded in [[decision-log-he-memory]], [project-operating-rules](../../docs/operations/project-operating-rules.md), and [[operating-rules-addendum-2026-12-11]].

## Workspace, assets & vault boundaries

Source code lives under `D:\work\antigravity\businesshub-studio`, with branch, CI gate, and worktree isolation rules detailed in [[repo-and-branch-map]]. All media and standalone art deliverables remain strictly outside Git under `D:\assets\businesshub-studio` (`images/`, `copy/`, and `video/`), alongside `C:\assets\businesshub\tvc` for queued `gflow` render staging. This vault (`knowledge-base/`) and `docs/operations/` have been tracked in Git on `main` since PR `#23` (`5d91e4bd`, `2026-12-11`, superseding the pre-PR `#23` local `.git/info/exclude` setup); the vault is tidied daily at 05:30 Mountain time, with archive entries recorded in [[tidy-log]].

## New-bot onboarding reading order

Read the knowledge base in this sequence before accepting a slice:

1. [[Home]] and [[project-overview]] — vault layout, current baseline, scope, and workspace boundaries.
2. [[team-roster-and-review-chain]] — 11-bot hierarchy, Track A and Track B routing, and thread conventions.
3. [project-operating-rules](../../docs/operations/project-operating-rules.md) and [[operating-rules-addendum-2026-12-11]] — Rules G1 and T1, Gemlatch-w1 lane routing, and tool admission checks.
4. [[repo-and-branch-map]] — `origin/main` baseline, CI/protected-tree guards, worktree isolation, and active branches/PRs.
5. [[glossary]] — canonical project terms, lanes, workstreams, and severity labels.
6. [[pr-register]], [[pr-register-addendum-2026-12-11]], [[pr-register-addendum-2026-12-14]], and active workstreams: [[work-log]], [[ws1-redesign]], [[ws3-backup]], [[u-17]], and [[short-video]].
