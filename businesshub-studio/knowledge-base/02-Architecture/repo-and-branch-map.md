---
title: BusinessHub Studio — Repository and Branch Map
description: Verified repository layout, worktree isolation conventions, active branch families, local asset roots, and Git exclusion boundaries as of 2026-12-11.
aliases:
  - Repo and Branch Map
  - Branch Map
  - Worktree Map
---
# BusinessHub Studio — Repository and Branch Map

Verified local and remote repository topology for BusinessHub Studio (`businesshub-studio`) on `worker1` as of 2026-12-11.

## Repository roots and baseline state

- **Git super-root (`git-common-dir: ../.git`)**: `D:\work\antigravity` (GitHub remote `origin` slug: `zhangryan498-debug/antigravity`).
- **Project directory inside the repository**: `D:\work\antigravity\businesshub-studio`, holding `app/`, `server/`, `docs/`, `artifacts/`, and `knowledge-base/`.
- **Main branch baseline (verified 2026-12-11)**:
  - `origin/main`: `5454f131` (includes PR #2 `d412180`, PR #4 `f3ce739`, and PR #3 `5454f131`).
  - Local `main` in the current checkout: `5aec9807` (M0 baseline). Bots should compare against `origin/main` before assuming branch ancestry and must never commit directly to or force-push `main`.
  - Changes to `main` require a branch, PR, dual/line review per track, and explicit approval from Ryan.

## Paths excluded from or outside Git

| Path | Git status | Purpose and rule |
|---|---|---|
| `D:\work\antigravity\businesshub-studio\knowledge-base\` | Excluded locally (`.git\info\exclude`, line 9: `businesshub-studio/knowledge-base/`) | Obsidian Markdown vault; not version-controlled. See versioning options in [[kb-gap-audit-2026-12-11]]. |
| `D:\work\antigravity\businesshub-studio\.worktrees\` | Excluded locally (`.git\info\exclude`, line 8: `/businesshub-studio/.worktrees/`) | Isolated per-task git worktrees. |
| `D:\work\antigravity\businesshub-studio\docs\operations\` | Untracked in Git | Operational logs, Audit Pass 2 records, and authoritative `project-operating-rules.md`. See [[kb-gap-audit-2026-12-11]]. |
| `D:\assets\businesshub-studio\` (`images/`, `copy/`, `video/`) | Outside Git (separate volume) | Canonical archive for art, image, copy, and finished TVC deliverables. Media binaries never enter Git or GitHub. |
| `C:\assets\businesshub\tvc\` | Outside Git (separate volume) | Local `gflow` render-queue staging (`queue/`, `done/`, `clips/`, `frames/`, `job.schema.json`, `run-jobs.ps1`). |

## Worktree isolation conventions

- Active implementation, verification, and audit slices run inside dedicated worktrees under `D:\work\antigravity\businesshub-studio\.worktrees\` rather than switching branches in `D:\work\antigravity`.
- Observed worktree prefixes:
  - `backend-*` — Backend Lead and Backend Assistant feature/fix worktrees.
  - `frontend-*` — Frontend Lead and Frontend Assistant worktrees (strictly isolated; never switch, write, or commit in `D:\work\antigravity`).
  - `retro-*` — W1-RETRO test and fix branches.
  - `role1-*` and `role2-*` — Detached-HEAD audit and cross-review worktrees.
  - `m1-*`, `u-17-*`, `ws1-*`, `a1r2-*`, `v1-*`..`v3-*` — Milestone and workstream worktrees.
- Preserve existing branches, worktrees, and review artifacts; never force-checkout over uncommitted changes.

## Remote branch families (verified 2026-12-11)

| Branch family | Verified remote refs (`origin/*`) | Role and status |
|---|---|---|
| `main` | `origin/main` (`5454f13`) | Protected mainline; merges require Ryan's approval. |
| `m1/*` | `origin/m1/candidate` (`de6f10b`), `origin/m1/u17-mac-r4-gate1-node-probe` (`199135a`) | M1 milestone and U-17 Mac r4 probe branches; PR #2 merged into `origin/main` at `d412180`. |
| `ws1/*` | `origin/ws1/visual-redesign` (`ee31c25`), `origin/ws1/pr3-followups` (`28d4cdb`) | Visual redesign stream; PR #3 merged at `5454f13`, follow-up PR #22 open draft. |
| `a1/*`, `a1r2/*` | `origin/a1r2/f2-s1-model-selector` (`1b5e087`); local `a1/b1..b3`, `a1r2/*` | Amendment A1 r2 model-selector slices; PR #4 merged at `f3ce739`. |
| `ws3/*` | `origin/ws3/slice4b-publication` (`082cc4a`) | WS3 bot memory backup publication branch; Track B accepted by Role 1, no PR. |
| `retro/*` | `origin/retro/base-3e4eabe5` (`3e4eabe`), `retro/b1..b7`, `retro/f1..f5` | W1-RETRO test and fix draft PRs (#5–#20). See [[pr-register-addendum-2026-12-11]]. |
| `chore/*`, `scratch/*` | `origin/chore/env-setup` (`e043d37`), `origin/scratch/draft-pr-probe-*` | Closed PR #1 and closed probe PR #21. |

## Related pages

- [[Home]]
- [[project-overview]]
- [[businesshub-readthrough]]
- [[pr-register]]
- [[pr-register-addendum-2026-12-11]]
- [[kb-gap-audit-2026-12-11]]
