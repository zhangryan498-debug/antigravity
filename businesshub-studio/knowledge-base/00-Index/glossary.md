---
title: BusinessHub Studio — Glossary
description: Canonical definitions for workflows, reviewer roles, W1 execution lanes, workstreams, operating rules, and tools in BusinessHub Studio.
aliases:
  - Glossary
  - businesshub-studio glossary
---
# BusinessHub Studio — Glossary

Canonical operational terms for BusinessHub Studio (`businesshub-studio`).

| Term | Definition |
|---|---|
| **Track A** | Milestone or complex workflow. Role 1 and Role 2 converge the framework in parallel, dispatch slices to their lines, and run alternating cross-review until both sign `APPROVED` on the same frozen revision in the same round. |
| **Track B** | Small requirement or task workflow. He dispatches directly to Backend Lead, Frontend Lead, or Art Director; the lead or director accepts assistant work first, and the line reviewer (Role 1 for backend; Role 2 for frontend and art) is the sole independent acceptor with no cross-review. |
| **Role 1** | `Framework Builder & Reviewer (Role 1)`: Chief of Staff, Backend Line Lead, and Audit Reviewer (`businesshub-studio Framework & Backend`); serves as Track A co-architect and cross-reviewer, and Track B sole backend acceptor. |
| **Role 2** | `Framework Builder & Reviewer (Role 2)`: Chief of Staff, Frontend & Art Line Lead, and Audit Reviewer (`businesshub-studio Frontend & Art`); serves as Track A co-architect and cross-reviewer, and Track B sole frontend and art acceptor. |
| **W1 lanes** | The three fixed single-tab lanes on Gemlatch-w1: `W1-RETRO` for read-only retrospectives (tab `911F87FE`), `W1-PROG` for write and programming tasks (tab `A16C31AF`), and `W1-SEARCH` for dedicated online search (tab `8380BB3A`, chat `a76365c54bef364f`, added 2026-12-11 under Rule G1). No other windows, tabs, or chats are opened; one active station task runs at a time, and output stays untrusted until He verifies sources. |
| **Gemlatch-w1** | Local Gemini web-dispatch station (`gemlatch` v0.5.1) running on worker1 and hosting the three W1 lanes behind a single-active-task bus (see [[gemini-dispatch]]). |
| **worker1** | Primary Windows execution host running the bot team, local repository, `gflow`, local `ffmpeg 9.1`, and Gemlatch-w1. |
| **U-17** | M1 live-verification and macOS launcher workstream covering `m1/candidate` and Mac r4 retest gates; PR #2 (`m1/candidate`) was historically merge-held and merged into `origin/main` at `d412180` on 2026-12-11 (see [[u-17]] and [[pr-register-addendum-2026-12-11]]). |
| **WS1** | Visual redesign workstream (`ws1/visual-redesign`); PR #3 merged to `origin/main` at `5454f13` (see [[ws1-redesign]]). |
| **WS2** | Colab compute and transfer workstream operating CPU-only by default at `<= 50` CU per run, using `colab download` as the default transfer route over Drive unless a documented job need passes probe. |
| **WS3** | Bot memory backup workstream producing secret-free local snapshots; `design-r5` was rejected by Role 1, and publication branch `ws3/slice4b-publication` (`082cc4a8`) was Track B accepted by Role 1 on 2026-12-11, with live activation awaiting Ryan's decision (see [[ws3-backup]]). |
| **A1 r2** | Amendment A1 revision 2 covering AI copy generation per-generation model choice (`D4`), saving the user's selected model on accept across `B1`–`B4`, `F1`, `F2-S1`, `F2-S2`, `Copy-1/2`, and `V1`–`V3` (see [[work-log]]). |
| **G1** | Standing operating rule (Ryan, 2026-12-10; updated 2026-12-11) routing retrospectives (`W1-RETRO`), programming (`W1-PROG`), and project online search (`W1-SEARCH`) to Gemlatch-w1 (see [project-operating-rules](../../docs/operations/project-operating-rules.md) and [[operating-rules-addendum-2026-12-11]]). |
| **T1** | Standing operating rule (Ryan, 2026-12-10) permitting autonomous GitHub Skill or tool installs that meet two admission standards (development mature and no negative impact), using a pinned tag or commit logged beforehand in [[tool-admissions]]. |
| **GATE** | Highest-priority severity in M0–M4; GATE items (such as U-01, U-02, and U-03) must be fixed before any non-demo account or real credential is used. |
| **M0–M4** | Milestone sequence progressing from the M0 baseline (`main@5aec980`) to M4 readiness evidence under Unified Opinion v2 (35 items). |
| **gflow** | Google Flow generation tool on worker1 used for images (Image Assistant, first route) and TVC video clips (Video Assistant, `<= 100` credits per run). |
| **Daily tidy** | Scheduled daily automation running at 05:30 Mountain time that prunes outdated or wrong knowledge-base and memory facts and records archive moves in [[tidy-log]]. |
