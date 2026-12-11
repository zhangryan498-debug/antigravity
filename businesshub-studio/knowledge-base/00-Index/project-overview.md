---
title: BusinessHub Studio — Project Overview
description: Onboarding overview of BusinessHub Studio architecture, governance, workspace boundaries, and reading order for new bots.
aliases:
  - Project Overview
  - businesshub-studio overview
---
# BusinessHub Studio — Project Overview

## What this project is

BusinessHub Studio (`businesshub-studio`) is a local-first e-commerce operations workspace built for a merchant team, with a `zh-CN` UI as the primary interface. The application stack pairs a React 18, Vite 6, and TypeScript client with a Node (`>= 22.5`) server. SQLite serves as the database acceptance gate across milestones M0–M4, while PostgreSQL remains experimental. Detailed scope and product definitions live in [[product-definition]] (note that the `01-Product` directory is maintained by Role 1 and Role 2), and codebase architecture findings are documented in [[businesshub-readthrough]].

## Governance & ownership

Human decision-maker Ryan sets project direction and approves escalations, budgets, and releases. Since 2026-12-01, He (Chief of Staff) serves as Project Owner of `businesshub-studio`, consolidating reviews and acting as the sole poster to the `Businesshub` room. Milestone or complex deliverables follow Track A (parallel framework alignment and alternating cross-review between Role 1 and Role 2), while small bounded tasks follow Track B (direct dispatch by He, line lead or Art Director acceptance, and single-reviewer acceptance). Standing project decisions and operational rules are recorded in [[decision-log-he-memory]], [project-operating-rules](../../docs/operations/project-operating-rules.md), and [[operating-rules-addendum-2026-12-11]].

## Workspace, assets & vault boundaries

Source code lives under `D:\work\antigravity\businesshub-studio`, with branch and worktree isolation rules detailed in [[repo-and-branch-map]]. All media and standalone art deliverables remain strictly outside Git under `D:\assets\businesshub-studio` (`images/`, `copy/`, and `video/`), alongside `C:\assets\businesshub\tvc` for queued `gflow` render staging. This vault (`knowledge-base\`) is excluded from Git tracking via `.git/info/exclude` (line 9) and is tidied daily at 05:30 Mountain time, with archive entries recorded in [[tidy-log]].

## New-bot onboarding reading order

Read the knowledge base in this sequence before accepting a slice:

1. [[Home]] and [[project-overview]] — vault layout, scope, and workspace boundaries.
2. [[team-roster-and-review-chain]] — 11-bot hierarchy, Track A and Track B routing, and thread conventions.
3. [project-operating-rules](../../docs/operations/project-operating-rules.md) and [[operating-rules-addendum-2026-12-11]] — Rules G1 and T1, Gemlatch-w1 lane routing, and tool admission checks.
4. [[repo-and-branch-map]] — main baseline, worktree isolation, and branch rules.
5. [[glossary]] — canonical project terms, lanes, workstreams, and severity labels.
6. [[pr-register]], [[pr-register-addendum-2026-12-11]], and active workstreams: [[work-log]], [[ws1-redesign]], [[ws3-backup]], [[u-17]], and [[short-video]].
