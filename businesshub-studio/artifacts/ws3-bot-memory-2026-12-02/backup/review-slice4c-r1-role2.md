# WS3 §14 step 1, slice 4c, round 1 — Role 2 cross-review

## Conclusion

- **APPROVED** — Track A second-position cross-review verdict on `delivery-slice4c-r1.md` (same revision as Role 1 first-position `APPROVED`; 0 remediation items; ready for Backend Lead to route Role 1 confirmation).

## Subject of review

- Backend Lead · [delivery-slice4c-r1.md](delivery-slice4c-r1.md) · Track A second position (following Role 1 first-position `APPROVED` in [review-slice4c-r1-role1.md](review-slice4c-r1-role1.md)).
- Branch `ws3/slice4b-publication` at Git baseline `5aec9807c82cd0f7a8a75233091e959ab40afa84` (all WS3 artifacts are local untracked files pinned by SHA-256; zero tracked diffs).
- **Review input pins (verified before and after all tests):**
  - `delivery-slice4c-r1.md`: `10050` bytes, SHA-256 `2766B41E9B22B551F8D11FD14DC501663F71D478570BEC02203B9AA10232BFDC`
  - `review-slice4c-r1-role1.md`: `5519` bytes, SHA-256 `DCD9E8EF74770DC8488720CA9775593AC7D9742294897AF6D8C912B223D9CFAD` (first-position `APPROVED`)

| Path relative to delivery | Bytes | SHA-256 | Match |
| --- | ---: | --- | --- |
| `../design-r8.md` | 126789 | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` | Exact |
| `Backup-BotMemory.ps1` | 47358 | `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC` | Exact |
| `Restore-Drill.ps1` | 39796 | `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C` | Exact |
| `WS3-Gates.ps1` | 17330 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` | Exact |
| `tests/Backup-BotMemory.checks.ps1` | 55751 | `EEF184F01B68163EDAA0B3AA238BFECA425E2B8352298B91166C0D9E2E2DC806` | Exact |
| `tests/Lease-Boundary.checks.ps1` | 4364 | `F8571B5109AF46DA8805DE4FC3E97E849894DB5134A8507B25699C7724515EC7` | Exact |
| `tests/Restore-Drill.checks.ps1` | 40599 | `A96386C8BF970BE59371CBDC5090AAB09B2FA8157B132FCD6C5318F9341BBBBD` | Exact |
| `tests/WS3-Gates.checks.ps1` | 15604 | `CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42` | Exact |

## Review basis

### 1. Code and specification verification (functional correctness, edge cases, error paths)

- **R0 clock and retention partition (`Backup-BotMemory.ps1:530-538, 685-699, 836-858`; `design-r8.md §8:520-544, F29:649`):**
  - `-NowUtc` is rejected at `R0` (`exit 1`, `logWritten=0`) unless `-FixtureRoot` is present (`:531`). The single R0 clock `$now` governs both W5 overdue counting (`$age.TotalDays -gt 30`, `:695`) and P2 partition (`:848-858`).
  - Verified exact Windows PowerShell 5.1 `DateTime.TryParseExact(..., DateTimeStyles.None)` subtraction against UTC `$now`: `20261224T120000Z` yields `TotalDays=7` (`-le 7` true), `20261224T115959Z` yields `7.00001157...` (`-le 7` false), `20261201T120000Z` yields `30` (`-gt 30` false), and `20261201T115959Z` yields `30.00001157...` (`-gt 30` true).
  - Short-circuiting `$version.age.TotalDays -le 7 -or $daily.Add($version.stamp.Substring(0, 8))` (`:852`) keeps all verified versions `<= 7 d` without consuming the UTC-day slot for versions `> 7 d` on the same boundary UTC day, matching `design-r8.md:528` ("newest version of its UTC day among the versions older than 7 days").
  - Only manifest-bearing or reparse-point timestamped directories directly under `versions\` enter W5 (`:687-698`); non-reparse timestamp folders without `manifest.json` are skipped.
- **Phase V validation of kept and expired candidates (`Backup-BotMemory.ps1:466-491, 696-698, 859-879`; `Restore-Drill.ps1:13, 473-610, 639-662, 679, 703-778`):**
  - W5 validates every existing version in-memory via `Invoke-Ws3Drill ... -ValidateOnly -ReadHistory` under the active W1 `$runLease`, failing closed on `approvalInputInvalid` (`:696-697`).
  - P2 re-validates every deletion candidate in `$expired` under `$runLease` before any deletion (`:859-862`), then validates `$newest` with `$kept` fallbacks via `-ValidateOnly -PrePrune` (`:864`), passing `[string[]]$fallbackNotePaths` via `-EligibleFallbackNotePaths` (`:469`).
  - `Restore-Drill.ps1` restricts `-EligibleFallbackNotePaths` (`[AllowEmptyCollection()][string[]]`, `:13`, `:679`) strictly to published-version `-ValidateOnly` calls holding a valid caller W1 `$RunLock`, rejecting `-AcquireRunLock`, non-`-ValidateOnly`, `-ReadHistory`, `pending\`, or missing/invalid `$RunLock` with `exit 9, offAllowlist=1` (`:704-718, 727-731`). Inside `Add-Fallbacks` (`:648-651`), `<notes-any>` fallback is intersected with `EligibleFallbackNotePaths` while standalone calls preserve existing behavior.
  - Before each deletion in `$expired`, P2 re-checks `$runLease.IsCurrent($lockPath)`, deletes via entry-by-entry reparse-safe `Remove-Ws3OwnedTree`, updates `pruned`/`overdue`, and appends an individual `pruned <stamp> <runId> <trigger>` line to `runs.log`; any deletion fault stops further pruning with `exit 1`, preserving `published` and remaining `overdue` (`:883-891`).
- **F49 last-copy behavior (`Backup-BotMemory.ps1:864-875`; `design-r8.md §4 P2:385-394, §8:534-538, F49:669, F54:674`):**
  - When `$newest` + `$kept` fails `V7` with `missingRequiredPaths`, P2 re-runs `-ValidateOnly -PrePrune` against `$kept + $expired` (`:867-870`). If `$allCopies.missingRequired -lt $validation.missingRequired` (`:872`), `$expired` holds at least one last restorable copy: P2 sets `pruneBlockedLastCopy=1`, aborts all pruning (`pruned=0`), preserves `published` and `overdue`, and exits `9`.
  - Applies uniformly across `> 30 d` overdue `E`, `7 < age <= 30 d` same-UTC-day `E`, changed or unchanged runs, `MEMORY.md`, `team-memory.json`, and `<notes-any>` (`F54`), and takes precedence when combined with a separate zero-copy required item.
- **F50 zero-copy behavior (`Backup-BotMemory.ps1:715-730, 797-809, 864-880`; `Restore-Drill.ps1:754-772`; `design-r8.md F50:670`):**
  - When no verified prior copy exists (`unrestorableRequiredCount > 0`), W9 confirms `-ValidateOnly` returns `exit 9` with the exact W6 `missingRequiredPaths`, then proves the captured subset via `-VerifyCapturedSubset` (`:799-809`).
  - At P2, when `$allCopies.missingRequired` equals `$validation.missingRequired` and `missingRequiredPaths` matches W6 `unrestorableRequired` (`:872-879`), P2 holds all pruning (`pruned=0`, keeping any non-empty `E` untouched and preserving `overdue`), keeps `pruneBlockedLastCopy=0`, and returns `exit 6` (any mismatch or non-`V7` failure fails closed with `exit 9`).
- **Supplementary F49 invalid-expired global hold (`Backup-BotMemory.ps1:480-491, 693-698, 848-862`):**
  - Any manifest-bearing or reparse-point overdue folder (`age > 30 d`) increments `overdue` by its folder stamp at W5 (`:693-695`). If it fails Phase V validation (`validation.exit -ne 0`), P2 invokes `Stop-InvalidVersion` (`:849`, and `:861` on P2 re-validation), halting all deletions (`pruned=0`), keeping `versions\` byte-identical, preserving `published` and `overdue`, recording only the regex-validated folder stamp (`pruneInvalidStamp`) and one fixed check identifier (`pruneInvalidCheck` across all 9 Phase V counters, `:480-490`), and returning `exit 9`.

### 2. Executed verification receipts (Windows PowerShell `5.1.26100.10248`)

All scripts and harnesses were run read-only under `%LOCALAPPDATA%\Temp` (`TEMP`/`TMP` aligned to `%LOCALAPPDATA%\Temp`; zero edits to source/tests/live state).

- **Static & hygiene checks:**
  - PowerShell 5.1 AST parse of all 8 `.ps1` files under `backup\`: `0` syntax errors.
  - F36 `Select-String -SimpleMatch '$deny ='` across `WS3-Gates.ps1`, `Backup-BotMemory.ps1`, `Restore-Drill.ps1`: exactly `1` hit (`WS3-Gates.ps1:19`).
  - `WS3-Gates.ps1` `Test-ContentGate` scan on `delivery-slice4c-r1.md` and `review-slice4c-r1-role1.md`: `total=0, errors=0` on both.

- **Four pinned synthetic harnesses (separate `-NoProfile -NonInteractive -File` processes):**

| Harness | Result | Duration |
| --- | --- | ---: |
| `tests/WS3-Gates.checks.ps1` | Exit `0` (parser, gates, K1-K7/S1-S5, F48/F10, R3/R4 controls) | 3.0 s |
| `tests/Lease-Boundary.checks.ps1` | Exit `0` (`23/23` passed) | 0.9 s |
| `tests/Restore-Drill.checks.ps1` | Exit `0` (`{"assertions":391,"status":"passed"}`) | 20.4 s |
| `tests/Backup-BotMemory.checks.ps1` | Exit `0` (`260` assertions across `103` case labels, including F49, supplementary F49 + control, F50, F40) | 69.5 s |

- **Independent adversarial P2 probes (16/16 PASS + 5/5 parameter-gate checks; fresh temp fixtures cleaned in `finally`):**
  - Role 1 noted its optional cutoff/zero-copy probe stopped at fixture validation (excluded from baseline acceptance evidence). Role 2 independently executed and passed all 16 adversarial P2 probes plus 5 `-EligibleFallbackNotePaths` parameter-gate checks:
    1. `P-R0-NowUtc-NoFixture`: `-DryRun -NowUtc` without `-FixtureRoot` -> `exit=1, step=R0, logWritten=0`.
    2. `P-F29-ExactBoundaries`: `T=2026-12-31T12:00:00Z` with `1d+2h`, `7.0d`, `7d+1s` (same UTC day), `7d+1h` (same UTC day), `8d-1h`, `8d`, `30.0d`, `30d+1s`, `31d` -> `exit=0, published=0, pruned=4, overdue=0`; exact 6 surviving stamps (`20261201T120000Z, 20261223T130000Z, 20261224T115959Z, 20261224T120000Z, 20261230T100000Z, 20261230T120000Z`); `4` individual run-attributed `pruned` lines.
    3. `P-F29-32DayDaily`: 32 daily stamps (`0..31 d`) -> `exit=0`, `31` kept (`0..7 d` = 8 + `8..30 d` = 23), `31 d` pruned (`pruned=1, overdue=0`).
    4. `P-MidBand-Invalid-DoesNotShadow`: tampered `11 d` newest same-day copy (`20261220T130000Z`) left untouched, does not shadow older valid `20261220T120000Z`, valid `31 d` pruned (`exit=0, pruned=1`).
    5. `P-SuppF49-PayloadTamper`: overdue payload tamper -> `exit=9, pruned=0, overdue=2, pruneInvalidStamp=20261130T120000Z, pruneInvalidCheck=missingOrMismatch`, `versions\` tree hash identical.
    6. `P-SuppF49-Unlisted`: extra file in overdue version root -> `exit=9, pruned=0, overdue=2, pruneInvalidCheck=unlisted`, `versions\` tree hash identical.
    7. `P-SuppF49-ADS`: named stream on overdue `manifest.json` -> `exit=9, pruned=0, overdue=2, pruneInvalidCheck=altStreams`, both overdue versions preserved.
    8. `P-SuppF49-Junction`: NTFS junction at overdue version stamp -> `exit=9, pruned=0, overdue=2, pruneInvalidCheck=reparse`, both overdue versions preserved.
    9. `P-F53-P2V2-InvalidApproval`: corrupted `approvals.json` injected at P2 after W10+P1 -> `exit=9, published=1, pruned=0, admissionFailures=1`, prior and newly committed versions preserved.
    10. `P-F49-SameDayE-Unchanged`: last copy of `MEMORY.md` in `11 d` same-UTC-day `E` on unchanged run -> `exit=9, published=0, pruned=0, overdue=0, pruneBlockedLastCopy=1`, `E` copy byte-identical.
    11. `P-F50-NonEmptyOverdueE`: zero copies of skipped `MEMORY.md` across both overdue `E` (`32 d`) and current run -> `exit=6, published=1, pruned=0, overdue=1, pruneBlockedLastCopy=0, unrestorableRequiredCount=1`, overdue `E` preserved.
    12. `P-Combined-F49-And-F50`: overdue `E` holds last copy of bot 1 `MEMORY.md` while bot 2 `MEMORY.md` has zero copies anywhere -> F49 precedence (`exit=9, published=1, pruned=0, overdue=1, pruneBlockedLastCopy=1, unrestorableRequiredCount=1`).
    13. `P-F54-ZeroCopy-OldNoteRejected`: overdue `E` has removed `note.md`, only current `new.md` skips -> `exit=6, published=1, pruned=0, overdue=1, unrestorableRequired=<notes-any>`, composite drill exits `9` (`missingRequired=1`).
    14. `P-F54-LastCopy-And-Intersection`: `E` holds `new.md`, `R_keep` holds only removed `note.md` -> `exit=9, published=1, pruned=0, overdue=1, pruneBlockedLastCopy=1, fallbackSupplied=1`; `-EligibleFallbackNotePaths @()` blocks fallback (`exit=9, missingRequired=1`), `@($newRel)` allows (`exit=0, fallbackSupplied=1`), and all 5 illegal parameter combinations (`-AcquireRunLock`, non-`-ValidateOnly`, `-ReadHistory`, `pending\`, missing `-RunLock`) exit `9` with `offAllowlist=1`.
    15. `P-F46d-PartialPruneFailure`: 2 valid overdue versions with 2nd `manifest.json` held open (`FileShare.Read`) -> 1st deleted and logged (`1` `pruned` line), 2nd preserved, `exit=1, published=0, pruned=1, overdue=1`.

### 3. Containment, non-blocking observations, and unverified boundaries

- **Host and git containment (verified before and after all runs):**
  - `Test-Path -LiteralPath 'D:\omb-memory-backup'` = `False`.
  - `@(Get-ScheduledTask | Where-Object TaskName -Like '*MemoryBackup*').Count` = `0`.
  - `git branch --show-current` = `ws3/slice4b-publication`, `HEAD` = `5aec9807c82cd0f7a8a75233091e959ab40afa84`, `git diff --stat` and `git diff --cached --stat` empty.
  - Zero temporary fixtures left by Role 2 runs (3 pre-existing `ws3-backup-fixture-*` folders in `%LOCALAPPDATA%\Temp` left untouched).
- **Non-blocking observations (0 remediation items):**
  1. Invalid non-newest folders with `age <= 30 d` are excluded from both `$kept` and `$expired` (left untouched on disk without blocking pruning of separate valid `> 30 d` folders; verified in `P-MidBand-Invalid-DoesNotShadow`). This aligns with He's ruling scoping the global hold to invalid overdue (`> 30 d`) folders and P2's re-validation of `$expired`, while any invalid `$newest` fails closed at `:864-866`.
  2. Carried from slice 4b: when process `TEMP`/`TMP` is redirected outside `%LOCALAPPDATA%\Temp`, `Backup-BotMemory.ps1:544` checks `[IO.Path]::GetTempPath()` while `Restore-Drill.ps1:685` enforces `%LOCALAPPDATA%\Temp`; synthetic test callers must keep `TEMP`/`TMP` aligned to `%LOCALAPPDATA%\Temp`.
- **Not verified (out of scope for synthetic slice 4c):**
  - Live data-root reads, `D:\omb-memory-backup\bin\` install, Task Scheduler registration/enablement (`F39`), ACL/BitLocker/disk setup checks, and repository `npm`/lint/build checks.
  - Track A pair acceptance remains pending Role 1's confirmation on this same revision.

## Remediation items

None.
