---
title: BusinessHub Studio — Repository and Branch Map
description: Verified repository layout, CI and protected-tree guards, worktree isolation conventions, active branch families and Draft PRs, local asset roots, and Git exclusion boundaries as of 2026-12-14.
aliases:
  - Repo and Branch Map
  - Branch Map
  - Worktree Map
---
## BusinessHub Studio — Repository and Branch Map

Verified local and remote repository topology for BusinessHub Studio (`businesshub-studio`) on `worker1` as of `2026-12-14`.

## Repository roots and baseline state

- **Git super-root (`git-common-dir: ../.git`)**: `D:\work\antigravity` (GitHub remote `origin` slug: `zhangryan498-debug/antigravity`).
- **Project directory inside the repository**: `D:\work\antigravity\businesshub-studio`, holding `app/`, `server/`, `local-worker/`, `scripts/`, `docs/`, `artifacts/`, and `knowledge-base/`.
- **Main branch baseline (verified `2026-12-14`)**:
  - `origin/main`: `04687a58` (`04687a5845192e9d4ff454d78c62818c1cfd790f`, merged PR `#102` `S11-F5`).
  - Historical anchors preserved for reference: M0 baseline `5aec9807`, M1/WS1/A1 r2 snapshot `5454f131`, and KB/operations Git-tracking merge PR `#23` (`5d91e4bd`).
  - Bots must always branch from and compare against `origin/main` rather than a stale local `main` ref, and must never commit directly to or force-push `main`.
  - Changes to `main` require a branch, PR, review per track, and explicit approval from Ryan.

## CI gate and protected-tree guards (verified `2026-12-14`)

- **CI workflow (`.github/workflows/businesshub-check.yml`, name `BusinessHub SQLite check`):**
  - Triggers on `push` to `main` and on `pull_request` for paths `businesshub-studio/**` and `.github/workflows/businesshub-check.yml` (`permissions: contents: read`).
  - Runs job `check` on `ubuntu-latest` (`Node 22`, `working-directory: businesshub-studio`): `npm --prefix app ci`, `npm --prefix server ci`, `npm --prefix app run check:rules` (rule-doc checks `C2`/`C3`/`C4`/`C8`/`C5`/`C6`/`C9` plus `check-rule-docs.c9.test.mjs`; standalone `check-rule-docs.mjs` also provides `c1` and `c4b`), Playwright Chromium installation, and `npm --prefix app run check`.
- **Protected-tree guard (`businesshub-studio/server/test/s11-b10-cli-boundary.test.ts`):**
  - Pins reviewed server baselines and rejects unreviewed modifications to protected trees and runtime dispatch inventories.
  - Current pinned hashes on `origin/main` (`04687a58`, latest `reviewedBaselines` row `d4b1bd93`):
    - `server/src/app.ts` blob SHA-1: `e1e52948` (`e1e52948337fe030d03b80da0927c0816f0f4d15`)
    - `server/src` tree SHA-1: `0588c483` (`0588c4831fa779abcb2717c77871164f45109fd5`)
    - `server/sql` frozen tree SHA-1: `e31904f8` (`e31904f8b4b6b0480e0eae91714c859d7de8e9d3`)
    - Guarded dispatch inventory: `48` predicates, `54` rows, digest `30104979df6c898d9b8f4b6ecaf11e1a2df592620ba1b34c76137f602b4c4c12`.
  - Suite `P2`–`P7` also enforces runtime package allowlists, `local-worker/` isolation, `D4-06A` `zh-CN` copy preservation, offline guards, and `cliBridge` boundary traps.

## Paths excluded from or outside Git

| Path | Git status | Purpose and rule |
| --- | --- | --- |
| `D:\work\antigravity\businesshub-studio\.worktrees\` | Excluded locally (`.git\info\exclude`, line 8: `/businesshub-studio/.worktrees/`) | Isolated per-task git worktrees. |
| `D:\assets\businesshub-studio\` (`images/`, `copy/`, `video/`) | Outside Git | Canonical archive for art, image, copy, and finished TVC deliverables. Media binaries never enter Git or GitHub. |
| `C:\assets\businesshub\tvc\` | Outside Git (separate volume) | Local `gflow` render-queue staging (`queue/`, `done/`, `clips/`, `frames/`, `job.schema.json`, `run-jobs.ps1`). |

Note: `businesshub-studio/knowledge-base/` and `businesshub-studio/docs/operations/` are tracked in Git on `main` since PR `#23` (`5d91e4bd`, `2026-12-11`), with `C6` enforcing that media binaries remain strictly outside Git.

## Worktree isolation conventions

- Active implementation, verification, and audit slices run inside dedicated worktrees under `D:\work\antigravity\businesshub-studio\.worktrees\` rather than switching branches in `D:\work\antigravity`.
- Observed worktree prefixes:
  - `backend-*` — Backend Lead and Backend Assistant feature/fix worktrees.
  - `frontend-*` — Frontend Lead and Frontend Assistant worktrees (strictly isolated; never switch, write, or commit in `D:\work\antigravity`).
  - `art-*` — Art Director documentation and design-contract worktrees.
  - `retro-*` — W1-RETRO test and fix branches (consolidated via PR `#41`).
  - `role1-*` and `role2-*` — Detached-HEAD audit and cross-review worktrees.
  - `m1-*`, `m2-*`, `sweep11-*`, `u-17-*`, `ws1-*`, `a1r2-*`, `v1-*`..`v3-*` — Milestone and workstream worktrees.
- Preserve existing branches, worktrees, and review artifacts; never force-checkout over uncommitted changes.

## Remote branch families & active Draft PRs (verified `2026-12-14`)

| Branch family | Verified status (`2026-12-14`) | Role, merges, and active holds |
| --- | --- | --- |
| `main` | `origin/main` (`04687a58`) | Protected mainline; merges require review per track and Ryan's approval. |
| `m1/*` | Merged via PR `#2` (`d412180d`) | M1 milestone complete. Mac r4 (`3135c0ca`) stays on strict HOLD for manual execution on Ryan's Mac (`worker1` excluded; see [[u-17]]). |
| `m2/*` | `100%` merged (`#50`..`#87`) | M2 Multi-Site & Addendum A1 complete through M2-S10 Round 3 sign-off (`06aebd0f`). |
| `sweep11/*` | Merged through `S11-F5` (`#102`, `04687a58`) | Private custom AI & local CLI bridge (`S11-B1`..`S11-F5` + `S11-L1`). Open Draft PRs: `#93` (`sweep11/s11-f2-custom-settings-integration` -> `sweep11/s11-b4c-consent-policy`, `15f89498`, superseded by `#96`) and `#100` (`sweep11/s11-f3a-single-generation-ui` -> `main`, `11053449`, paused on Codex weekly limit alongside unpushed `S11-B7c` `cdc2957e`). |
| `ws1/*`, `ui/*` | Merged (`#3`, `#22`, `#40`, `#45`, `#46`, `#48`, `#55`, `#68`) | WS1 visual redesign and Sweep #12 visual/copy fixes landed on `main`. |
| `ws3/*` | PR `#64` (`f4d2aec3`) merged; Draft PR `#81` (`48ffa67a`) open | `ws3/option2-stage-a-live-adapters` -> `main` (`#81`, partial draft). Live `worker1` / WS3 execution stays strictly on HOLD awaiting Ryan's decision (see [[ws3-backup]]). |
| `docs/*`, `rules/*`, `ci/*` | Merged (`#23`..`#54`); Draft PR `#103` (`fc52e53d`) open | KB/operations tracking, rule-doc CI checks (`C1`–`C10`), and open Draft PR `#103` (`docs/s11-ui-design-system-s9` -> `main`). |
| `retro/*` | Consolidated via PR `#41` (`1a268eae`) | W1-RETRO test and fix line (`#5`–`#18`, `#20`, `#39`) merged into `main`; `#19` closed and backported via `#25`/`#32`. |
| `a1/*`, `a1r2/*`, `chore/*`, `scratch/*` | Merged (`#4`, `#82`) or closed (`#1`, `#21`, `#30`, `#31`) | Historical A1 r2 model selector, Zod/Vitest v4 upgrade (`#82`), and closed probe branches. |

## Related pages

- [[Home]]
- [[project-overview]]
- [[businesshub-readthrough]]
- [[pr-register]]
- [[pr-register-addendum-2026-12-11]]
- [[pr-register-addendum-2026-12-14]]
- [[kb-gap-audit-2026-12-11]]
- [[u-17]]
- [[ws3-backup]]
