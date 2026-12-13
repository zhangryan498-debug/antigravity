# WS3 §14 step 1 slice 4b round 2 · Role 2 second-position review

## Conclusion

- **APPROVED** — Track A independent second-position Role 2 verdict on WS3 §14 step 1 slice 4b round 2 (`delivery-slice4b-r2.md`, 4,075 bytes, SHA-256 `E4096C6482C4916295B152A9CB073D0F21D4FFDEAD9F821628E9E64DE85A15E9`). Both round 1 remediations (P1 partial-append rollback + W2 retry, and P3 Boolean `refresh` at the W6 29-day threshold), the W1/W9/W10 publication boundary, and the P2 deferral to slice 4c pass with zero blocking remediation items.

## Subject of review

- Backend Lead · local branch `ws3/slice4b-publication` · baseline `5aec9807c82cd0f7a8a75233091e959ab40afa84` (`main` identical, tracked git diff empty).
- Delivery: `artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice4b-r2.md` (`4,075` B, SHA-256 `E4096C6482C4916295B152A9CB073D0F21D4FFDEAD9F821628E9E64DE85A15E9`).
- Prior round 1 context reviewed: `backup/review-slice4b-r1-role1.md` (`7,215` B, SHA-256 `8BCD43D0DCFE76984A5CFA0D6F62116D4F9C6231E0BCF12F3AD600893CCEF082`).
- Role 1 round 2 review hash verified on disk (`backup/review-slice4b-r2-role1.md`, `5,854` B, SHA-256 `486A9882ADF5066860CAFBA19AA5E807D4EF0450976D10144ABB629E129EA513`) and left unread during this review to preserve Role 2 independence.

## Verified pins

Paths are relative to `artifacts/ws3-bot-memory-2026-12-02/`. All eight revision pins plus the delivery and Role 1 review hashes matched before and after all test runs.

| Path | Bytes | SHA-256 | Match |
| --- | ---: | --- | --- |
| `design-r8.md` | 126,789 | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` | PASS |
| `backup/Backup-BotMemory.ps1` | 42,938 | `9DD21F6FCAC7CC4BB7131CB84E2C88F441A05AA73269E01B621A0557A1EC90B1` | PASS |
| `backup/Restore-Drill.ps1` | 39,346 | `FE258D493A858126306B60E2454A813EA62BF0A56EF1D4532225343E7BCB4F60` | PASS |
| `backup/WS3-Gates.ps1` | 17,330 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` | PASS |
| `backup/tests/Backup-BotMemory.checks.ps1` | 50,250 | `53C9767A865BC773DAB42BB43DF3BD38BF4469630965921333D06374C48FEC2F` | PASS |
| `backup/tests/Restore-Drill.checks.ps1` | 40,599 | `A96386C8BF970BE59371CBDC5090AAB09B2FA8157B132FCD6C5318F9341BBBBD` | PASS |
| `backup/tests/Lease-Boundary.checks.ps1` | 4,364 | `F8571B5109AF46DA8805DE4FC3E97E849894DB5134A8507B25699C7724515EC7` | PASS |
| `backup/tests/WS3-Gates.checks.ps1` | 15,604 | `CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42` | PASS |

## Review basis

### 1. Code audit (functional correctness, boundary/regression cases, error-handling paths)

- **Round 1 remediation #1 — P1 partial append rollback and W2 retry (`Backup-BotMemory.ps1:433-450, 585-620, 793-801, 824-859`; `tests/Backup-BotMemory.checks.ps1:734-812`)**:
  - `Write-Ws3Line` validates the parent directory and existing regular file, opens with `OpenOrCreate`/`Write`/`Read` under the W1 lease, records `$start = $stream.Length`, seeks to `$start`, writes UTF-8 + LF, and calls `$stream.Flush($true)`. On any handled write or flush exception, `catch` truncates back to `$start`, calls `$stream.Flush($true)`, and rethrows.
  - At `W10` (`:793-801`), `[IO.Directory]::Move` commits the version, immediately sets `published=1`, `version=$result.stamp`, `manifestSha256=$manifestHash`, and clears `$stagePath=$null` before entering `P1`. On `P1` failure, `Stop-Backup 1` skips `P2` (`retentionPending` unset) and skips the exit-6 gap override, `finally` does not re-delete or touch the committed version, `P3` writes one run line (`exit=1, published=1`), and the inner `finally` disposes `$runLease`.
  - Next-run `W2` (`:585-620`) parses the well-formed `claims.log`, detects the open `p-` claim whose `pending\` directory no longer exists (`:614-620`), and appends the matching `release` line while leaving the committed version untouched.
  - The round 2 fixture (`tests/Backup-BotMemory.checks.ps1:744-812`) injects a flushed partial prefix (`release p`) into an isolated synthetic copy of `Write-Ws3Line`, observes the prefix on disk before throwing, confirms exact byte-for-byte rollback, open claim state, manifest digest, one P3 record, and W2 closure using the uninstrumented script while preserving the pre-write ADS refusal case (`:734-742`).
- **Round 1 remediation #2 — P3 Boolean `refresh` at the W6 29-day threshold (`Backup-BotMemory.ps1:12, 703-713, 735, 843-848`; `tests/Backup-BotMemory.checks.ps1:681-693`)**:
  - `$result.refresh` is initialized to `[bool]$false` (`:12`), ensuring pre-W6 failures also emit a Boolean `refresh: false` in P3.
  - At `W6` (`:710-711`), `$result.refresh = -not $changed -and $previous.createdUtc -clt $now.AddDays(-29).ToString("yyyyMMdd'T'HHmmss'Z'", [Globalization.CultureInfo]::InvariantCulture)` short-circuits safely when `$previous` is `$null` and always yields a `[bool]`. Exact 29-day unchanged age evaluates `false`; 29 days + 1 second unchanged evaluates `true`; content changes always evaluate `false` regardless of age.
  - Both `W7` `manifest.json` (`:735`) and `P3` `runs.log` (`:844`) consume `$result.refresh`.
- **W1 / W9 / W10 publication boundary (`Backup-BotMemory.ps1:465-475, 571-583, 667-702, 714-807`; `Restore-Drill.ps1:147-164, 698-835`; `tests/Lease-Boundary.checks.ps1:1-63`)**:
  - `W1` acquires the exclusive `FileShare.None` `[Ws3RestoreNative+RunLockLease]` once in-process (`-AcquireRunLock -CreateRunLock`), passes the live lease into `-ReadHistory` and `W9` drills without relinquishing ownership, and disposes it only in `Backup-BotMemory.ps1`'s inner `finally` (`:857`).
  - `Restore-Drill.ps1:699-736` enforces strict mode/lease boundaries: rejects `-CreateRunLock` without `-AcquireRunLock`, rejects `-AcquireRunLock` combined with drill parameters, rejects `-ReadHistory` on `pending\` or without `-ValidateOnly`/`-RunLock` or with `-FallbackVersions`, rejects `pending\` without a live same-root `RunLockLease` and `Test-Owned` claim, rejects `-RunLock` on standalone `versions\` calls, and rejects `-VerifyCapturedSubset` on standalone or `-ValidateOnly` calls.
  - `W9` (`Backup-BotMemory.ps1:769-792`) executes composite physical drill when `unrestorableRequiredCount == 0` (`F40`), and when `unrestorableRequiredCount > 0` (`F50`) first requires `-ValidateOnly` to return `exit=9, phase=V` with exact `missingRequiredPaths == $missing` before running `-VerifyCapturedSubset` (which clones `$primary.buffers` prior to `Add-Fallbacks`, matches exact `unrestorableRequired`, resets `fallbackSupplied = 0`, and verifies the exact captured subset on disk while standalone restore continues to exit `9`).
  - Pre-`W10` checks (`:783-792`) re-verify `manifestPath` regular-file & exact SHA-256, `claimsPath`, `versionsPath`, `$runLease.IsCurrent($lockPath)`, and `Test-Owned` before the single `[IO.Directory]::Move` (`:794`). Pre-commit failures leave `published=0`, preserve `versions\`, clean owned staging, and release claims.
- **P2 deferral (`delivery-slice4b-r2.md:3`; `Backup-BotMemory.ps1:808-810`)**:
  - P2 retention and last-copy protection remain explicitly deferred to slice 4c. No code in `Backup-BotMemory.ps1` deletes under `versions\`. Both W6-unchanged and W10+P1 success paths cleanly reach `phase='P', step='P2', retentionPending=1`; P1 failure and pre-commit failures skip P2.

### 2. Static & AST checks

- Windows PowerShell `5.1.26100.10248` `Parser::ParseFile` across all 7 `.ps1` scripts: **0 syntax errors** on all 7 files.
- `F36` (`Select-String -SimpleMatch '$deny ='` across `WS3-Gates.ps1`, `Backup-BotMemory.ps1`, `Restore-Drill.ps1`): **1 hit** (`WS3-Gates.ps1:19`).

### 3. Official test harnesses (fresh Windows PowerShell `5.1.26100.10248` `-NoProfile -NonInteractive`)

Executed under standard `%LOCALAPPDATA%\Temp` (`C:\Users\28030\AppData\Local\Temp`):

| Harness | Run | PID | Result | Exit |
| --- | ---: | ---: | --- | ---: |
| `Backup-BotMemory.checks.ps1` | 1 | 49540 | 250 assertions (97 summary lines) | 0 |
| `Backup-BotMemory.checks.ps1` | 2 | 46508 | 250 assertions (97 summary lines) | 0 |
| `Backup-BotMemory.checks.ps1` | 3 | 20604 | 250 assertions (97 summary lines) | 0 |
| `WS3-Gates.checks.ps1` | 1 | 35000 | all checks passed (61 `Assert-Check` call sites) | 0 |
| `Restore-Drill.checks.ps1` | 1 | 47812 | 391 assertions (`{"assertions":391,"status":"passed"}`) | 0 |
| `Lease-Boundary.checks.ps1` | 1 | 56040 | 23/23 passing assertion lines (see non-blocking note) | 0 (`-File`) / 9 (`&` stale `$LASTEXITCODE`) |

### 4. Focused synthetic adversarial checks (isolated fixtures under `%LOCALAPPDATA%\Temp`, cleaned in `finally`)

14 independent assertions executed across 6 synthetic adversarial scenarios (`13/14` matched targeted expectations; the 1 deviation confirmed a valid W7 check rather than a defect):

1. **ADV1a (PASS)** — Injected post-write `$stream.Flush($true)` `IOException` during `P1` after full `release p-...` write: `Write-Ws3Line` rolled back `claims.log` to exact prior 3 lines (`claim p-`, `claim d-`, `release d-`), returned `exit=1, published=1, step=P1, logWritten=1, refresh=false`, omitted `retentionPending`, and preserved exact committed manifest SHA-256.
2. **ADV1b (PASS)** — Ran standalone `Restore-Drill.ps1` on the committed version immediately after `P1` rollback (before any `W2` retry): passed (`exit=0, missingRequired=0, verifiedHashes=12`), confirming the rolled-back open `p-` claim does not impair standalone restore.
3. **ADV1c (PASS)** — Ran uninstrumented `Backup-BotMemory.ps1` retry immediately after: `W2` cleanly closed the exact open `p-` claim (`release p-...` count 1), exited `0` (`published=0, retentionPending=1`), and kept committed manifest SHA-256 unchanged.
4. **ADV2a–d (4/4 PASS)** — Verified W6/P3 Boolean `refresh` across all boundaries: unchanged at `29d - 1s` (`published=0`, P3 `[bool]$false`), unchanged at exact `29d` (`published=0`, P3 `[bool]$false`), content **changed** at `30d` (`published=1`, manifest & P3 `[bool]$false`), and unchanged at `29d + 1s` after that publication (`published=1`, manifest & P3 `[bool]$true`).
5. **ADV3 (PASS)** — Injected partial `runs.log` write (`{"utc":"torn`) during `P3`: `Write-Ws3Line` rolled back `runs.log` byte-identically to pre-run bytes, preserved W10 commit, returned `exit=1, published=1, logWritten=0, logWriteFailed=1, logMissing=1`, and released `run.lock` (verified via exclusive reopen).
6. **ADV4a–c (3/3 PASS)** — Verified `Restore-Drill.ps1` lease/mode boundaries reject standalone `-VerifyCapturedSubset`, `-ReadHistory` without `-RunLock`, and standalone with `-RunLock` (all `exit=9, offAllowlist=1`).
7. **ADV4d (W7 check confirmed)** — Breakpoint query matched both `:753` (W7) and `:787` (W9); firing at `:753` confirmed W7 manifest tamper fails closed (`exit=8, published=0`, staging removed, zero version committed, P3 logged). Post-W9/pre-W10 check at `:783-792` was verified by static code inspection.
8. **ADV5 (PASS)** — Nested partial backup (`V0` skips `bot1/MEMORY.md`; `V1` skips both `bot0/MEMORY.md` and `bot1/MEMORY.md`): `W6`/`W9` resolved `bot0` via `V0`, reported only `bot1` in `unrestorableRequired` (`unrestorableRequiredCount=1`), verified `V1`'s exact captured subset (`fallbackSupplied=0, drillVerifiedHashes=fileCount`), and published `(6,1)` with `skipped.Count=2`.
9. **ADV6 (PASS)** — Combined `P1` post-write flush failure with a coverage-gap run (`skippedCount=1, unrestorableRequiredCount=1`): confirmed failure precedence kept `exit=1` (not overridden by `exit=6`), `published=1`, `logWritten=1`, and omitted `retentionPending`.

### 5. Non-blocking notes, safety invariants & limitations

- **Non-blocking note 1 (TEMP boundary divergence — fails closed)**: `Backup-BotMemory.ps1:528` and `Backup-BotMemory.checks.ps1` use `[IO.Path]::GetTempPath()` (which follows `$env:TEMP`), whereas `Restore-Drill.ps1:682-688` pins `$temp` to `%LOCALAPPDATA%\Temp` and forbids paths inside `.openmausbot`. Under a shell with redirected `TEMP` inside `.openmausbot` (`C:\Users\28030\.openmausbot\tmp\agy\ac0a3dfd6ddd`), `Backup-BotMemory.checks.ps1` fails closed at `W1` (`exit=4, published=0, logWritten=0, sourceBodyOpens=0`). Under standard `%LOCALAPPDATA%\Temp`, all 3 runs pass at 250 assertions each. Consider aligning `Backup-BotMemory.ps1:528` and `Backup-BotMemory.checks.ps1` to `%LOCALAPPDATA%\Temp` in slice 4c.
- **Non-blocking note 2 (`Lease-Boundary.checks.ps1` trailing exit code)**: All 23 assertions pass without error, and `-File` invocation exits `0`, but omitting an explicit trailing `exit 0` leaves `$LASTEXITCODE=9` from line 46's intentional negative `& $drill` check when invoked via `& script; exit $LASTEXITCODE`.
- **Safety invariants verified**: `D:\omb-memory-backup` absent (`False`), `0` scheduled tasks matching `MemoryBackup|WS3|BotMemory|OpenMausBot.*Backup`, zero live `.openmausbot` memory reads, zero commits/pushes/PRs/merges/room posts, `§14` step 2 remains held.
- **Limitations / unverified**: Abrupt process termination / OS crash during `P1`/`P3` writes and failure of `SetLength`/`Flush` inside `Write-Ws3Line`'s rollback `catch` were not injected; post-W9/pre-W10 tamper (`Backup-BotMemory.ps1:787`) and `$runLease` disposal were verified statically rather than via live breakpoint; `WS3-Gates.checks.ps1` runtime loop count (`218`) was not re-instrumented; P2 retention/last-copy protection (deferred to slice 4c), live host setup, scheduled-task correlation, and repository build/lint were outside this slice review.

## Remediation items

- none

Round status: complete
Remaining: Role 1 pair confirmation for Track A slice 4b round 2 acceptance; slice 4c (P2 retention) and §14 step 2 remain held.
Next slice: Backend Lead requests Role 1 pair confirmation on delivery SHA-256 `E4096C6482C4916295B152A9CB073D0F21D4FFDEAD9F821628E9E64DE85A15E9` with this review receipt.
