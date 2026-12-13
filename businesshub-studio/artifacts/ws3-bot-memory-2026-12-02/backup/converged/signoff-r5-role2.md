APPROVED

# WS3 Bot-Memory Backup · Converged Design r5 · Role 2 Sign-Off

- **Verdict:** `APPROVED`
- **Target file:** `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02\backup\converged\design-r5.md`
- **Target SHA-256:** `7D115E4B4B5FF328A02F18F9B50DFDF378CE3774313D8A50719FD4A89CB02813` (`116,537` bytes, UTF-8 no BOM, LF, `872` lines)
- **Prior Role 2 sign-off dispositioned:** `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02\backup\converged\signoff-r4-role2.md` (`11,257` bytes, SHA-256 `1A41E3618FB555E4FEEA89ECEB17902F689AA583F30065BA92C745844A18834E`)

## Conclusion
- **APPROVED** — Role 2 (`Framework Builder & Reviewer (Role 2)`) Track A Round 5 sign-off approves `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02\backup\converged\design-r5.md` (SHA-256 `7D115E4B4B5FF328A02F18F9B50DFDF378CE3774313D8A50719FD4A89CB02813`, `116,537` bytes) with `0` open items and `0` new findings. Every item from `signoff-r4-role2.md` (`1A41E3618FB555E4FEEA89ECEB17902F689AA583F30065BA92C745844A18834E`) — and every cross-merged item from `signoff-r4-role1.md` (`3A6372571F20AB113637CBCE218F20348016935AD62ADF5A7FF1E227343F5FE6`) — is resolved without regression, and the design keeps zero secrets in backups.

## Subject of review
- Framework Builder & Reviewer (Role 2) converged merge · `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02\backup\converged\design-r5.md` (`116,537` bytes, UTF-8 no BOM, LF, `872` lines, SHA-256 `7D115E4B4B5FF328A02F18F9B50DFDF378CE3774313D8A50719FD4A89CB02813`)

## Disposition of every item from `signoff-r4-role2.md` (`1A41E3618FB555E4FEEA89ECEB17902F689AA583F30065BA92C745844A18834E`)

### Remediation items (`signoff-r4-role2.md:31-38`)

1. **Item 1 (`signoff-r4-role2.md:31,36` — Post-enablement manual run logged `trigger=scheduled` via `Start-ScheduledTask` instead of `trigger=manual`)**
   - **Disposition:** **RESOLVED** — `design-r5.md` `§7` (`lines 486–511`), `§10 F19` (`line 631`) & `F39` (`line 651`), `§14` step 5 (`line 786`), and `§18` row 3 (`line 867`).
   - **Verification:** `§7:493-497` unifies pre- and post-enablement manual runs on direct invocation of `"$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger manual` under the run account and shared `§4 W1` `D:\omb-memory-backup\run.lock` (`exit 4` on overlap). `§7:496` explicitly forbids `Start-ScheduledTask` as a manual entry point and keeps the registered task action (`§7:500`) exclusively on `-Trigger scheduled`. `F19` and `F39` verify `trigger=scheduled` from the task action, `trigger=manual` from the direct command, and shared `run.lock` contention across both entry points.

2. **Item 2 (`signoff-r4-role2.md:14,32,37` — `W4 C2–C3` parsed `team-memory.json` as JSON before raw-text secret scan + `-DryRun` `R4` omitted exit `3`)**
   - **Disposition:** **RESOLVED** — `design-r5.md` `§3` (`lines 158–172`), `§4.2 R4` (`lines 259–265`), `§4.2 W4 C2–C3b` (`lines 282–296`), `§5` rule 3 (`line 443`), `§10 F3` & `F9` (`lines 619, 625`), `§13` (`lines 718–719, 751–752`), and `§18` row 5 (`line 869`).
   - **Verification:** `W4` now runs in strict pre-write order in memory before `C4`: `C2` (`:282-286`) decodes strict UTF-8 only (torn UTF-8 re-read differs → `C6`; stable decode error → `exit 8`, `0` writes); `C3a` (`:287-290`) immediately runs `$gate` (`K1`–`K7`, `S1`–`S5`) on raw decoded UTF-8 text `T` before JSON parse or `C6` retry (any hit → `exit 2`, `published=0`, `bufferWrites=0`, even when `team-memory.json` has broken JSON syntax or changes on every read); `C3b` (`:291-296`) parses `team-memory.json` as JSON (torn re-read differs → `C6`; stable invalid JSON with `C3a=0` → `exit 3`, `bufferWrites=0`) and then runs `$gate` on decoded property names, string values, and `name=value` pairs plus recursive `Test-JsonCredentialFields` (any hit → `exit 2`, `bufferWrites=0`). `§4.2 R4:265` explicitly includes exit `3` for stable invalid JSON in `team-memory.json` and post-probe `§5` rules 1–4 failures, and `F3` / `F9` test all cases in normal and `-DryRun` modes.

3. **Item 3 (`signoff-r4-role2.md:33,38` — `§8` daily retention worst-case scheduled count stated `7 + 23 = 30` (~`33 MB`) instead of `8 + 23 = 31` (~`34 MB`))**
   - **Disposition:** **RESOLVED** — `design-r5.md` `§8` (`line 537`), `§10 F29` (`line 641`), `§14` (`line 798`), and `§18` row 6 (`line 870`).
   - **Verification:** `§8:537` updates the worst-case scheduled version count to `8 + 23 = 31` versions (~`34 MB` at ~`1.08 MB`/version, plus changed manual runs in the last 7 days and any overdue versions temporarily held by `pruneBlockedLastCopy=1`), matching inclusive `age <= 7 days` (`0..7` d = `8`) and `7 < age <= 30 days` (`8..30` d = `23`). Independent 32-day (`0..31` d) evaluation in Windows PowerShell 5.1 confirms `DAILY32_KEPT=31` and `F29_DEL=0,0,1,0,1`.

### Explicit acceptance-criteria dispositions carried from `signoff-r4-role2.md:11-18`

- **Criterion 1 (Hash & byte integrity):** **RESOLVED / CONFIRMED** — `design-r5.md` verified before reading at `116,537` bytes, UTF-8 no BOM (`HAS_BOM=False`), LF (`CR=0`, `LF=872`), SHA-256 `7D115E4B4B5FF328A02F18F9B50DFDF378CE3774313D8A50719FD4A89CB02813`.
- **Criterion 2 (Zero secrets enter any backup — exclusion list + pre-copy secret & credential-field scan):** **RESOLVED / CONFIRMED** (the sole `r4` `C2–C3` ordering defect is closed in `§4.2 W4 C2–C3b`, and `§3` adds `K7` + `$credKey` + `$harmlessPlaceholder` + `Test-JsonCredentialFields`; see dedicated confirmation section below).
- **Criterion 3 (Memory scope covers He, Role 1, and Role 2):** **CONFIRMED** (`§1:42-90`, `§2:118-123`, `§5:439-445`). Pinned `$ids` (`10` UUIDs) includes **He** (`1c521d70-a826-4de9-b19e-3bbefa47df0c`), **Role 1** (`b052091b-1f57-48ee-aab4-9d074f2efeb7`), and **Role 2** (`c4ad8ac4-3acb-4243-a70b-9833472ecda3`) plus the 7 department bots, backing up only root `team-memory.json`, `workspaces/<id>/MEMORY.md`, top-level `workspaces/<id>/memory/*.md`, and top-level `workspaces/<id>/memory/log/*.md`, while excluding `memory/threads/` and deeper folders (`excludedDepth`).
- **Criterion 4 (Restore-drill steps & last-restorable-copy protection):** **CONFIRMED & STRENGTHENED** (`§4.2 W6, W9, P2:320-358, 377-386`, `§8:527-532`, `§9:540-598`, `§10 F40, F49, F50`). Standalone `Restore-Drill.ps1` (`§9 V7:563-570`) never counts a skipped file as present and exits `9` (`0` target entries) whenever any required file is missing; `-FallbackVersions` (`:571`) verifies full Phase V (`V1`–`V6`) physical fallback buffers; `P2` (`:379-384`) blocks expired pruning (`pruned=0`, `pruneBlockedLastCopy=1`, `overdue=N`, `exit 9`) if deleting `E` would remove the last restorable physical copy (`F49`), and `W6`/`W7`/`P3` explicitly flag `unrestorableRequired` on a first-backup skip with zero prior copies (`F50`).
- **Criterion 5 (Stage 2 vs SynapseVault trial independence):** **CONFIRMED** (`§14`, full-file search `SYNAPSEVAULT_HITS=0`). Nothing in `design-r5.md` invokes or configures SynapseVault (`918fb456e2eb3d816ac86f3e83145f60e6d21c1d`); if Stage 2 passes, the SynapseVault trial does not run.
- **Criterion 6 (Off-machine destination independence):** **CONFIRMED** (`§12:698-709`, `OQ1:812`). Default is strictly local (`D:\omb-memory-backup\`); options `(a)`–`(c)` remain unselected pending Ryan's confirmation.

## Confirmation that the design keeps zero secrets in backups
- **Confirmed.** `design-r5.md` enforces zero secret admission across two deterministic pre-write layers before any byte reaches staging, published `versions\`, `manifest.json`, `runs.log`, or a restore target:
  1. **Strict path allow-list + deny-list before file open (`§1:42-105`, `§2:107-148`, `§4.2 R1:251-256`):** `$allowedFile`, `$allowedDir` (case-sensitive `[regex]::IsMatch`), and `$deny` exclude `config.json*`, `.env*`, `hook-tokens\`, `providers\`, `sessions.json`, `*.db*` in any path segment, `checkpoints\`, `skills\`, `memory-journal\`, `SOUL.md`, `bots.json`, SSH/TLS/key containers, `memory/threads/`, deeper folders, unlisted workspaces, and path names containing credential/token/secret/key terms (`0` excluded files read, `0` staged).
  2. **Pre-write in-memory pattern and credential-field gate (`§3:150-219`, `§4.2 R2, R4, W4 C3a–C3b, W7, W8`, `§9 V2, V6, Phase W`):** scans candidate/directory path names (`R2`), raw decoded UTF-8 text before JSON parse or retry (`C3a`), decoded JSON property names/values/`name=value` pairs plus recursive `Test-JsonCredentialFields` (`C3b`), finalised `manifest.json` bytes (`W7`), re-read staged files (`W8`), and restore inputs/outputs (`V2`, `V6`, `Phase W`) across all 12 classes (`K1`–`K7`, `S1`–`S5`) and `$credKey`/`$harmlessPlaceholder`. Any non-empty, non-placeholder value on a recognized credential field (structured JSON/YAML or labelled text assignment, any length >= 1 and any character set, including `\uXXXX`-escaped JSON strings/keys) or any listed key/token/URI/header match fails closed (`exit 2` on backup with `published=0` and `bufferWrites=0`; `exit 9` on restore with `0` target entries in Phase V), logging class hit counts only and never printing secret text, matched lines, or filenames next to hits (`§3:174`, `§13:739-740`). `§3:152-156` also transparently records the deterministic boundary that arbitrary unlabelled free-form prose without a recognized credential label or listed token/key pattern cannot be semantically classified by regex, making `§1`–`§2` path isolation the primary control alongside `§3`.

## Review basis
- Verified `design-r5.md` SHA-256 (`7D115E4B4B5FF328A02F18F9B50DFDF378CE3774313D8A50719FD4A89CB02813`, `116,537` bytes) before reading; read `design-r5.md` (`lines 1–872`), `signoff-r4-role2.md` (`lines 1–38`), and `signoff-r4-role1.md` (`lines 1–25`) in full; cross-checked `§4`/`§13` `P3` `finally` logging and `<stamp>`/`LastRunTime` + `manifest.json` `logMissing=1` reconciliation (`F51`, `F52`); and ran read-only in-memory Windows PowerShell 5.1 verification on the extracted code blocks without installing, registering, or running any backup job:
  ```text
  SIZE=116537 HAS_BOM=False CR=0 LF=872 PS_BLOCKS=3
  IDS_COUNT=10 HE=True R1=True R2=True
  PATH_FILES_ACCEPT=5/5 CASE_SENSITIVE_MEMORY_MD_REJECTED=True PATH_DIRS_ACCEPT=4/4 REJECT=7/7
  ALL_GATE_CLASSES_FIRED=12/12 K7_POSITIVES=10/10 F10_TOTAL_HITS=0 F48_TOTAL_HITS=0
  C3B_ESCAPED_VAL=True C3B_ESCAPED_KEY=True C3B_NESTED=True MANIFEST_HITS=0/0
  F29_DEL=0,0,1,0,1 DAILY32_KEPT=31
  SELF_GATE_HITS=0 SYNAPSEVAULT_HITS=0 BACKUP_ROOT_EXISTS=False TASKS_COUNT=0
  ```
- **Verification boundary (not verified in this design-review round):** Setup-round `.ps1` script implementation (`WS3-Gates.ps1`, `Backup-BotMemory.ps1`, `Restore-Drill.ps1`), live execution of `F1`–`F52`, `D:\omb-memory-backup` creation/ACL/BitLocker checks, and Windows Task Scheduler registration/read-back were not run, per read-only scope (`§14:801-808`). Sealed worktrees (`783320a4`, `6f871c71`, `419ee212`, `627135b5`), `.env`, live bot memory, `design-r5.md`, `design-r4.md`, and all prior sign-offs were untouched.

## New findings
- None (`0` new findings).

## Remediation items
- none
