---
title: Audit pass 2 — root leftovers inventory
description: Read-only inventory of leftover directories and files at D:\work\antigravity and D:\work\antigravity\businesshub-studio (2026-12-10, Round 2 remediated).
---

## Audit Pass 2: Root Leftovers Inventory

- **Audit date (local)**: 2026-12-10 (America/Denver, UTC-07:00)
- **Roots audited**: `D:\work\antigravity` (0 leftover items) and `D:\work\antigravity\businesshub-studio` (16 leftover items)
- **Total leftover items**: **16** (`15` directories, `1` file; total measured size across non-reparse files: `1,466,447,799` bytes / ~1.37 GiB)
- **Exclusions applied**: `.git`, `node_modules`, `.worktrees`, `knowledge-base`, `artifacts`, `docs` (plus tracked product files/directories: `README.md`, `.gitattributes`, `.gitignore`, `app`, `server`, `start-businesshub.cmd`, `start-businesshub.command`)
- **Repository topology & `.git` finding**: `git -C D:\work\antigravity rev-parse --show-toplevel` and `git -C D:\work\antigravity\businesshub-studio rev-parse --show-toplevel` both resolve to `D:/work/antigravity`. Pass-2 finding: `D:\work\antigravity\businesshub-studio\.git` is a plain directory (`3,631,864` bytes, `2,673` files, `0` reparse points) holding `v12-review-0ddbc4f6` through `v20-review`, not a Git repository; it is excluded from the inventory table under the `.git` rule. Nested `businesshub-studio/app/artifacts/` and `businesshub-studio/docs/{operations,product}/` appear in `git status --porcelain` because they sit inside `app/` or `docs/`, outside top-level root scope.

## Commands Used

1. Top-level listing & timestamps:
   `Get-ChildItem -LiteralPath <root> -Force | Sort-Object Name` (with `$item.LastWriteTime.ToString('o')`)
2. Recursive directory byte totals (without opening file contents; reparse points skipped to avoid junction double-counting):
   `.NET DirectoryInfo.EnumerateFiles()` / `EnumerateDirectories()` skipping `FileAttributes.ReparsePoint`
3. Git status, ignore, and tracking checks (run against `D:/work/antigravity`):
   - `git -C D:\work\antigravity rev-parse --show-toplevel`
   - `git -C D:\work\antigravity\businesshub-studio rev-parse --show-toplevel`
   - `git -C D:\work\antigravity status --porcelain`
   - `git -C D:\work\antigravity\businesshub-studio status --porcelain`
   - `git -C D:\work\antigravity status --porcelain --ignored=matching -- businesshub-studio/<name>`
   - `git -C D:\work\antigravity ls-files -- businesshub-studio/<name>`
   - `git -C D:\work\antigravity check-ignore -v -- businesshub-studio/<name>`
4. Reference checks:
   - `git -C D:\work\antigravity worktree list`
   - `git -C D:\work\antigravity branch -a`
   - `git -C D:\work\antigravity grep -n -F -- <pattern>`
   - `Select-String` across 30 non-excluded doc/script/manifest files (`package.json`, `*.ps1`, `*.sh`, `*.cmd`, `*.command`, `*.md` under `D:\work\antigravity` excluding `.git`, `node_modules`, `.worktrees`, `artifacts`, `dist`, `test-results`, `playwright-report`, and the candidate dirs), plus Round 2 fixed-string read-only search across `D:\work\antigravity\businesshub-studio\artifacts\**\*.md` and `*.txt` (1,719 non-`node_modules` files; 2,550 `artifacts/**/node_modules` `.md`/`.txt` files checked separately) and `app\artifacts` (0 `.md`/`.txt` files).
5. Status & file integrity verification:
   - `Out-File -Encoding utf8`, `Get-FileHash -Algorithm SHA256`, `git -C D:\work\antigravity diff --stat`, and `git -C D:\work\antigravity diff --cached --stat`

## Top-Level Disposition Summary

- **`D:\work\antigravity`** (4 top-level entries):
  - Excluded (2): `.git`, `.worktrees`
  - Tracked product (2): `businesshub-studio` (75 tracked files total: 55 in `app`, 12 in `server`, 3 in `docs`, plus 5 root files), `README.md` (1 tracked file)
  - Leftover items: **0**
- **`D:\work\antigravity\businesshub-studio`** (29 top-level entries):
  - Excluded (6): `.git`, `.worktrees`, `artifacts`, `docs` (3 tracked files), `knowledge-base`, `node_modules`
  - Tracked product (7): `.gitattributes` (1), `.gitignore` (1), `app` (55 tracked files), `README.md` (1), `server` (12 tracked files), `start-businesshub.cmd` (1), `start-businesshub.command` (1) — 72 tracked files here + 3 in excluded `docs` = 75 tracked files under `businesshub-studio/`
  - Leftover items: **16** (listed below)

## Leftover Inventory (16 items)

| # | Path | Type | Size (bytes) | Last-Write Time (ISO) | Git Status | References | Proposed Action |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `D:\work\antigravity\businesshub-studio\.mcp-trash` | dir | 304838 | `2026-12-10T09:07:24.6467725-07:00` | untracked (`ls-files=0`, `check-ignore=none`, `?? businesshub-studio/.mcp-trash/`) | `git grep`: none; `worktree`: none; `branch`: none; `docs/scripts`: 6 hits — first: `knowledge-base/05-Retrospective/retro-gemini-handover.md:76`; `artifacts`: none | `archive` — Holds GemLatch task reports cited by `retro-gemini-handover.md:76`; archive referenced reports before removing. |
| 2 | `D:\work\antigravity\businesshub-studio\.review-15b-r1-mx7qr6ww` | dir | 187083731 | `2026-12-03T09:06:51.5891074-07:00` | untracked (`ls-files=0`, `check-ignore=none`, `?? businesshub-studio/.review-15b-r1-mx7qr6ww/`, nested `!!` in `app/dist`, `app/node_modules`, `server/dist`, `server/node_modules`) | `git grep`: none; `worktree`: none; `branch`: none; `docs/scripts`: none; `artifacts`: 4, first `artifacts/ws1-visual-study-2026-12-02/impl/review-slice-15b-role1-round-1.md:33` | `archive` — `review-slice-15b-role1-round-1.md:33` cites `mobile-control.log`/`names.log`/`gate-control.log` kept in this copy; archive root logs before deleting the 187 MB clone. |
| 3 | `D:\work\antigravity\businesshub-studio\.review-f1s2-r2-217a249b` | dir | 180099920 | `2026-12-03T04:11:31.7689801-07:00` | untracked (`ls-files=0`, `check-ignore=none`, `?? businesshub-studio/.review-f1s2-r2-217a249b/`, nested `!!` in `app/dist`, `app/node_modules`, `app/test-results`, `server/dist`, `server/node_modules`) | `git grep`: none; `worktree`: none; `branch`: none; `docs/scripts`: none; `artifacts`: 2, first `artifacts/ai-modes-feasibility-20261202/amendment-a1/r2/impl/review/acceptance-f1-s2-r3-he.md:14` | `delete-after-review` — Round 2 outcome is already captured in `round-2-outcome-f1-s2.md:8`; `acceptance-f1-s2-r3-he.md:14` left it for housekeeping review before deletion. |
| 4 | `D:\work\antigravity\businesshub-studio\.review-v3s2-r1-mx7so7vb` | dir | 179327425 | `2026-12-03T09:54:13.0251205-07:00` | untracked (`ls-files=0`, `check-ignore=none`, `?? businesshub-studio/.review-v3s2-r1-mx7so7vb/`, nested `!!` in `app/dist`, `app/node_modules`, `app/test-results`, `server/dist`, `server/node_modules`) | `git grep`: none; `worktree`: none; `branch`: none; `docs/scripts`: none; `artifacts`: none | `delete-after-review` — Leftover review workspace (7,695 files) with zero `artifacts/` hits; confirm no unique review evidence remains before deleting. |
| 5 | `D:\work\antigravity\businesshub-studio\.review-v3s2-r2-mx7u2we2-jynmr` | dir | 191197141 | `2026-12-03T10:36:59.9506422-07:00` | untracked (`ls-files=0`, `check-ignore=none`, `?? businesshub-studio/.review-v3s2-r2-mx7u2we2-jynmr/`, nested `!!` in `app/dist`, `app/node_modules`, `app/test-results`, `server/dist`, `server/node_modules`) | `git grep`: none; `worktree`: none; `branch`: none; `docs/scripts`: none; `artifacts`: none | `delete-after-review` — Leftover review workspace (8,550 files) with zero `artifacts/` hits; confirm no unique review evidence remains before deleting. |
| 6 | `D:\work\antigravity\businesshub-studio\.review-v3s2-r3-mx7v19vt` | dir | 183465392 | `2026-12-03T11:01:23.6588880-07:00` | untracked (`ls-files=0`, `check-ignore=none`, `?? businesshub-studio/.review-v3s2-r3-mx7v19vt/`, nested `!!` in `app/dist`, `app/node_modules`, `server/dist`, `server/node_modules`) | `git grep`: none; `worktree`: none; `branch`: none; `docs/scripts`: none; `artifacts`: 2, first `artifacts/ai-modes-feasibility-20261202/amendment-a1/r2/impl/review/review-v3-s2-role1-r3.md:40` | `archive` — `review-v3-s2-role1-r3.md:40` and `round-3-outcome-v3-s2.md:7` cite `role1-repeat.log` inside this copy; archive that log before deleting the 183 MB clone. |
| 7 | `D:\work\antigravity\businesshub-studio\.review-ws1-12-r1-mx71le29` | dir | 342151391 | `2026-12-02T21:20:22.0207592-07:00` | untracked (`ls-files=0`, `check-ignore=none`, `?? businesshub-studio/.review-ws1-12-r1-mx71le29/`, nested `!!` in `businesshub-studio` and `parent` build/deps dirs) | `git grep`: none; `worktree`: none; `branch`: none; `docs/scripts`: none; `artifacts`: 4, first `artifacts/ws1-visual-study-2026-12-02/impl/acceptance-slice-12-round-2.md:80` | `archive` — `review-slice-12-role1.md:47-48` and `round-1-outcome-slice-12.md:25` cite `dialog-probe.log` and pixel probe outputs inside this copy; archive logs before deleting the 342 MB clone. |
| 8 | `D:\work\antigravity\businesshub-studio\.verify-ws1-s8-r2-z9efj9bw` | dir | 172621896 | `2026-12-02T12:56:04.0110921-07:00` | untracked (`ls-files=0`, `check-ignore=none`, `?? businesshub-studio/.verify-ws1-s8-r2-z9efj9bw/`, nested `!!` in `app/dist`, `app/node_modules`, `server/dist`, `server/node_modules`) | `git grep`: none; `worktree`: none; `branch`: none; `docs/scripts`: none; `artifacts`: 7, first `artifacts/ws1-visual-study-2026-12-02/impl/acceptance-slice-10-round-1.md:69` | `delete-after-review` — Cited across 7 `artifacts/` docs as an uncleaned temp copy awaiting cleanup clearance; Slice 8/9/10/12 acceptance evidence is already captured there. |
| 9 | `D:\work\antigravity\businesshub-studio\.ws1-s15-r4-role1-1796299771629` | dir | 28919773 | `2026-12-03T05:13:11.3934381-07:00` | untracked (`ls-files=0`, `check-ignore=none`, `?? businesshub-studio/.ws1-s15-r4-role1-1796299771629/`, nested `!!` in `app/dist`, `app/node_modules`, `server/dist`, `server/node_modules`) | `git grep`: none; `worktree`: none; `branch`: none; `docs/scripts`: none; `artifacts`: 3, first `artifacts/ws1-visual-study-2026-12-02/impl/acceptance-slice-15-round-5.md:109` | `delete-after-review` — Temp verification copy left by auto-delete block (`review-slice-15-role1-round-4.md:34`); Slice 15 Round 4/5 outcomes are already captured in `artifacts/`. |
| 10 | `D:\work\antigravity\businesshub-studio\businesshub-studio` | dir | 0 | `2026-12-03T07:43:07.5421163-07:00` | untracked (`ls-files=0`, `check-ignore=none`; omitted from `git status` as empty dir) | `git grep` (`businesshub-studio/businesshub-studio`): none; `worktree`: 0 path-exact (103 substring hits on parent repo path); `branch`: none; `docs/scripts`: none; `artifacts`: none (exact subpath 0; bare substring 3,393, first `artifacts/.f2audit-mx6g99v2/businesshub-studio/app/README.md:16`) | `delete-after-review` — Empty nested directory (`0` bytes, `0` files) with no exact references; safe to remove after confirming nothing targets it. |
| 11 | `D:\work\antigravity\businesshub-studio\cardbd-r18` | dir | 94048 | `2026-12-09T12:46:05.9161506-07:00` | untracked (`ls-files=0`, `check-ignore=none`, `?? businesshub-studio/cardbd-r18/`) | `git grep`: none; `worktree`: none; `branch`: none; `docs/scripts`: 2 hits — first: `knowledge-base/06-Operations/audit-2026-12-10-tools-prompts-constraints.md:39`; `artifacts`: none | `archive` — Non-empty dir (33 files) flagged in pass 1 audit (`audit-2026-12-10-tools-prompts-constraints.md:39`); inspect and archive before removal. |
| 12 | `D:\work\antigravity\businesshub-studio\cardbd-r26` | dir | 15410 | `2026-12-09T13:07:15.9055283-07:00` | untracked (`ls-files=0`, `check-ignore=none`, `?? businesshub-studio/cardbd-r26/`) | `git grep`: none; `worktree`: none; `branch`: none; `docs/scripts`: 2 hits — first: `knowledge-base/06-Operations/audit-2026-12-10-tools-prompts-constraints.md:39`; `artifacts`: none | `archive` — Non-empty dir (6 files) flagged in pass 1 audit (`audit-2026-12-10-tools-prompts-constraints.md:39`); inspect and archive before removal. |
| 13 | `D:\work\antigravity\businesshub-studio\debug.log` | file | 549 | `2026-12-09T07:52:27.4978640-07:00` | untracked (`ls-files=0`, `check-ignore=none`, `?? businesshub-studio/debug.log`) | `git grep`: none; `worktree`: none; `branch`: none; `docs/scripts`: 2 hits — first: `knowledge-base/06-Operations/audit-2026-12-10-tools-prompts-constraints.md:39`; `artifacts`: none (0 outside `node_modules`; 16 third-party hits in `artifacts/**/node_modules`) | `delete-after-review` — Small untracked log (`549` bytes) flagged in pass 1 audit; review log entries then delete. |
| 14 | `D:\work\antigravity\businesshub-studio\mcp-results` | dir | 1166261 | `2026-12-09T10:22:06.6056983-07:00` | untracked (`ls-files=0`, `check-ignore=none`, `?? businesshub-studio/mcp-results/`) | `git grep`: none; `worktree`: none; `branch`: none; `docs/scripts`: none; `artifacts`: none | `archive` — Non-empty dir (11 files, `1.17 MB`) holding saved MCP outputs; archive needed outputs before removing. |
| 15 | `D:\work\antigravity\businesshub-studio\tmp` | dir | 0 | `2026-12-10T06:27:52.3096462-07:00` | untracked (`ls-files=0`, `check-ignore=none`; omitted from `git status` as empty dir) | `git grep`: 4 substring hits — first: `businesshub-studio/app/e2e/static-export.spec.ts:4:import { tmpdir } from "node:os";`; `worktree`: none; `branch`: none; `docs/scripts`: 1 hit (`C:\tmp\gemlatch-task.md` in `retro-gemini-handover.md:72`); `artifacts`: none (exact subpath 0; bare substring 344 CI / 270 CS, first `artifacts/ai-copy-live-20261202/r4/isolated-home/skills/.system/imagegen/references/cli.md:176`) | `delete-after-review` — Empty dir (`0` bytes, `0` files) with no exact repo references; confirm no active script creates it before deleting. |
| 16 | `D:\work\antigravity\businesshub-studio\write-probe` | dir | 24 | `2026-12-09T13:49:43.5102453-07:00` | untracked (`ls-files=0`, `check-ignore=none`, `?? businesshub-studio/write-probe/`) | `git grep`: none; `worktree`: 1 hit (`D:/work/antigravity/businesshub-studio/.worktrees/w1-prog-write-probe 5aec980 [scratch/w1-prog-write-probe]`); `branch`: 1 hit (`+ scratch/w1-prog-write-probe`); `docs/scripts`: 2 hits — first: `knowledge-base/06-Operations/audit-2026-12-10-tools-prompts-constraints.md:39`; `artifacts`: 1, first `artifacts/m1-live-verification/u17-followup/mac-r4-gate1-slice2-pending-probe/worker1-watchdog-qualification/checks.stdout.txt:4` | `delete-after-review` — Scratch probe dir (`24` bytes, 1 file) tied to `w1-prog-write-probe` (`checks.stdout.txt:4` only records branch membership); delete when retiring scratch branch/worktree. |

Note on group-level doc references: `D:\work\antigravity\businesshub-studio\knowledge-base\06-Operations\audit-2026-12-10-tools-prompts-constraints.md:39` (and its copy in `docs\operations\audit-2026-12-10-tools-prompts-constraints.md:39`) also refers to the wildcard groups `.review-*`, `.verify-*`, and `.ws1-*` collectively.

## Proof Nothing Changed (Before / After `git status --porcelain`)

### Before (Baseline)

Both `git -C D:\work\antigravity status --porcelain` and `git -C D:\work\antigravity\businesshub-studio status --porcelain` resolve to `D:/work/antigravity` and produced identical 19-line output, with PowerShell `Out-File -Encoding utf8` SHA-256 **`D72F52418AAD4FC8D88204BBEE3C8E9A245BC24F0EC2C3B170CB18C6E8235224`** (matching Lead baseline), and `git diff --stat` / `git diff --cached --stat` both empty:

```text
?? .worktrees/
?? businesshub-studio/.mcp-trash/
?? businesshub-studio/.review-15b-r1-mx7qr6ww/
?? businesshub-studio/.review-f1s2-r2-217a249b/
?? businesshub-studio/.review-v3s2-r1-mx7so7vb/
?? businesshub-studio/.review-v3s2-r2-mx7u2we2-jynmr/
?? businesshub-studio/.review-v3s2-r3-mx7v19vt/
?? businesshub-studio/.review-ws1-12-r1-mx71le29/
?? businesshub-studio/.verify-ws1-s8-r2-z9efj9bw/
?? businesshub-studio/.ws1-s15-r4-role1-1796299771629/
?? businesshub-studio/app/artifacts/
?? businesshub-studio/artifacts/
?? businesshub-studio/cardbd-r18/
?? businesshub-studio/cardbd-r26/
?? businesshub-studio/debug.log
?? businesshub-studio/docs/operations/
?? businesshub-studio/docs/product/
?? businesshub-studio/mcp-results/
?? businesshub-studio/write-probe/
```

### After (Post-Write Verification)

- `git -C D:\work\antigravity status --porcelain` -> 19 lines, `Out-File -Encoding utf8` SHA-256: `D72F52418AAD4FC8D88204BBEE3C8E9A245BC24F0EC2C3B170CB18C6E8235224`
- `git -C D:\work\antigravity\businesshub-studio status --porcelain` -> 19 lines, `Out-File -Encoding utf8` SHA-256: `D72F52418AAD4FC8D88204BBEE3C8E9A245BC24F0EC2C3B170CB18C6E8235224`
- Diff vs. Baseline `git status --porcelain`: **none** (0 changed lines; `businesshub-studio/docs/operations/` was already listed as an untracked directory in baseline); `git diff --stat` empty; `git diff --cached --stat` empty.
- File-level check (`git -C D:\work\antigravity status --porcelain --untracked-files=all -- businesshub-studio/docs/operations`; refreshed listing includes concurrent `audit-pass2-instructions-framework-backend.md` from the Framework & Backend line, plus `audit-pass2-crosscheck-role1.md` and `audit-pass2-instructions-frontend-art.md`):

```text
?? businesshub-studio/docs/operations/audit-2026-12-10-tools-prompts-constraints.md
?? businesshub-studio/docs/operations/audit-pass2-crosscheck-role1.md
?? businesshub-studio/docs/operations/audit-pass2-instructions-framework-backend.md
?? businesshub-studio/docs/operations/audit-pass2-instructions-frontend-art.md
?? businesshub-studio/docs/operations/audit-pass2-root-leftovers.md
?? businesshub-studio/docs/operations/project-operating-rules.md
```

## Round 2 Remediation Cross-Reference

| Item | What Changed | Lines |
| --- | --- | --- |
| R1 | Corrected total byte sum from `1,516,421,547` (~1.41 GiB) to `1,466,447,799` bytes (~1.37 GiB) while keeping `15` directories, `1` file. | L10 |
| R2 | Documented fixed-string search scope across `artifacts\**\*.md`/`*.txt` (1,719 non-`node_modules` files + 2,550 `node_modules` doc/txt files checked separately) and `app\artifacts` (0 files); added `artifacts:` hit counts and first hits on all 16 inventory rows (reproducing #2 = 4, #3 = 2, #6 = 2); updated Proposed Action to `archive` on #2, #6, #7 and updated reasons on #3, #8, #9, #16. | L32, L51–L66 |
| R3 | Added `businesshub-studio\.git` measurement (`3,631,864` bytes, `2,673` files, `v12-review-0ddbc4f6..v20-review`, excluded under `.git` rule); clarified `docs` holds 3 tracked files so `businesshub-studio` sums to 75 tracked files; refreshed `docs/operations` listing noting concurrent `audit-pass2-instructions-framework-backend.md` (plus `audit-pass2-crosscheck-role1.md` and `audit-pass2-instructions-frontend-art.md`). | L12, L40, L43–L44, L103–L112 |
| R4 | Added this Round 2 remediation cross-reference section plus `git diff --stat` / `git diff --cached --stat` proof details. | L34, L102, L114–L121 |
