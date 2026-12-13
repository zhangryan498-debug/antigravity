# WS3 §14 Step 1 Slice 2 Round 1 — Independent Audit Review (Role 2)

## Conclusion
- **REJECTED** — Track A Round 1 independent Role 2 verdict on WS3 §14 step 1 slice 2 (capture and pre-publication cleanup boundary; Role 1 unread, same-round pinned revision). While all 10 revision pins match, both shipped harnesses pass in Windows PowerShell 5.1 (`Backup-BotMemory.checks.ps1` 153/153 across 3 fresh processes; `WS3-Gates.checks.ps1` exit 0), and the core C1–C7 capture/admission/reclaim flows and stated-gap probes (F41, C5 vanished, forced C4 digest mismatch) behave cleanly, independent boundary and adversarial testing uncovered **4 blocking defects** (empty `-FixtureRoot ""` silently falling through to live `%USERPROFILE%\.openmausbot` and `-Trigger ""` accepted; `Stop-Backup 8` clobbering first-failure exit codes in `finally`/`P3` and `W1` clobbering structural-reject exit `8` to `4`; unexpanded `$src:`/`$checks:` variables and mixed CRLF/LF in `delivery-slice2-r1.md`; and `Get-Inventory` scope-boundary defects on out-of-scope junctions and non-GUID `workspaces\` folders).

## Subject of review
- **Submitter:** Backend Lead (dispatched for Track A parallel dual review on WS3 §14 step 1 slice 2, round 1)
- **Artifact root:** `D:/work/antigravity/businesshub-studio/artifacts/ws3-bot-memory-2026-12-02`
- **Primary deliverables:** `backup/Backup-BotMemory.ps1`, `backup/tests/Backup-BotMemory.checks.ps1`, `backup/delivery-slice2-r1.md`
- **Shared gates & governance pins:** `backup/WS3-Gates.ps1`, `backup/tests/WS3-Gates.checks.ps1`, `design-r8.md`, `design-r8-amendment-k7.md`, `backup/delivery-slice1-r4.md`, `backup/review-slice1-r4-role1.md`, `backup/review-slice1-r4-role2.md`
- **Review environment:** Windows PowerShell `5.1.26100.10248`, synthetic OS-temp fixtures only, read-only against all pinned files and live state.

## Verified Same-Round Revision Pins

All 10 pinned files matched exact byte lengths and SHA-256 digests before and after review (zero edits to any pinned file):

| Relative path | Bytes (expected / observed) | SHA-256 | Match |
| --- | ---: | --- | --- |
| `backup/Backup-BotMemory.ps1` | 29159 / 29159 | `9A50BC33E6D4BFE6E151FC35013C22A6319F4B2AA41C14D19D760775F950B98C` | PASS |
| `backup/tests/Backup-BotMemory.checks.ps1` | 25070 / 25070 | `648B003E534A7735A340073E916CBFAD6E13DEBACD1E98CBC66DBBBD11CF8049` | PASS |
| `backup/WS3-Gates.ps1` | 17330 / 17330 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` | PASS |
| `backup/tests/WS3-Gates.checks.ps1` | 15604 / 15604 | `CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42` | PASS |
| `design-r8.md` | 126789 / 126789 | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` | PASS |
| `design-r8-amendment-k7.md` | 2198 / 2198 | `3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99` | PASS |
| `backup/delivery-slice1-r4.md` | 2292 / 2292 | `9C64DE8A206B23028AE08FE39DC8879A439834247438BC6D923BCDA879379D43` | PASS |
| `backup/review-slice1-r4-role1.md` | 5346 / 5346 | `77B2F96961BCC33F53FF6624AD7ED80E7B9DDDFA00029F3B4AA18538BD55EF70` | PASS |
| `backup/review-slice1-r4-role2.md` | 9788 / 9788 | `F422DC39F7E3341DF93C314120257C81A04C1BB0418AAFA956CFD0C85DA70508` | PASS |
| `backup/delivery-slice2-r1.md` | 5344 / 5344 | `5629612DDA3EE1DEFDE29834039407114C5B9631EB21A64FAE51EA529DF7BEBC` | PASS |

## Review basis

### 1. Shipped harness execution & static invariant checks
- `powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup\tests\WS3-Gates.checks.ps1`: exited `0` (7 summary lines; covers `MatchCollection.get_Count()` timeout, K7 amendment, ordinal SHA-256 + `U+00AD` controls, `Test-DirSet`, `Test-PublishSet`, `Test-Owned`).
- `powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup\tests\Backup-BotMemory.checks.ps1` in 3 fresh Windows PowerShell 5.1 processes:
  - Run 1: `exit=0`, 53 output lines, `153` assertion invocations passed (`19604 ms`)
  - Run 2: `exit=0`, 53 output lines, `153` assertion invocations passed (`19513 ms`)
  - Run 3: `exit=0`, 53 output lines, `153` assertion invocations passed (`19480 ms`)
- **F36 single-definition gate check** (`Select-String -Path backup\*.ps1 -SimpleMatch '$deny ='`): exactly 1 hit (`WS3-Gates.ps1:19`); `Backup-BotMemory.ps1:445` dot-sources `WS3-Gates.ps1` cleanly.
- **Capture boundary & live-root fail-closed check:**
  - `Backup-BotMemory.ps1:471` fails closed in live mode (`-not $fixture`) at `R2` with `admissionFailures++` and `exit 8` pending protected approval setup integration.
  - `Backup-BotMemory.ps1:575-580` halts clean fixture write runs at `W5` with `exit 9` pending the restore contract, cleaning staging in `finally` and leaving `versions\` untouched (`published=0`, `version=''`).
  - `Backup-BotMemory.ps1:604-616` keeps `skipped` relative paths in `runs.log` only and excludes them from stdout (`Backup-BotMemory.checks.ps1:63`), matching `design-r8.md` §4.1:242 and §13:750.
  - `Backup-BotMemory.ps1:215-275, 559-568` correctly implements C1–C6 read-only share mode (`ReadWrite | Delete`), `GetFileInformationByHandle` identity/length/reparse checks, strict UTF-8 + NUL rejection, C3a before JSON parse/retry, C3b decoded JSON scan, C3c exact-buffer `(ordinal path, numeric byte length, case-normalized ASCII SHA-256)` check before staging, C4 re-read digest check, C5 post-stage source comparison, C6 3-attempt backoff/cleanup, and C7 late-inventory counting + `fallbackNotePaths` derivation (ordinal order, 3 proven source changes, still present at C7).

### 2. Validation of stated gaps in `delivery-slice2-r1.md:35` (synthetic OS-temp probes)
- **F41 (every candidate rewritten on every read):** Probe `E3` mutated every candidate at `$comparison = Read-Source $Path` during `-Trigger manual`: exited `5` at `step=W5`, `skippedCount=13`, `attempts=39`, `pendingCount=0` (staging removed, `runs.log` written). Matches §4.2 W5, §5, §10 F41.
- **Confirmed disappearance during C5:** Probe `E1` deleted non-required `second.md` at `$comparison = Read-Source $Path` after C4 staging: exited `9` at `step=W5`, `skippedCount=1`, `runs.log` recorded `skipped=["workspaces/1c521d70-a826-4de9-b19e-3bbefa47df0c/memory/second.md|vanished|1"]`, staged copy deleted. Matches §4.2 C5/C6:320.
- **Forced C4 staged digest mismatch:** Probe `E2` altered `$target` immediately before `$stagedDigest = Get-Digest`: exited `8` at `step=W4`, `pendingCount=0` (staging cleaned). Matches §4.2 C4:304.
- **Top-level JSON & empty-file controls (Probe `D1`):** `team-memory.json` values `""`, `null`, `[]`, `{"a":1}` and a 0-byte note all passed dry-run (`exit=0`, `step=R4`, `gateTotal=0`, `gateErr=0`); a top-level `\u0041`-escaped synthetic K2/S1 JSON string was caught at `C3b` (`exit=2`, `step=R4`, `gateTotal=2`, `gateErr=0`).
- **Out-of-slice gaps:** `fallbackNotePaths` consumption in W6/W7/W9/P2, W5 rule 5 history guard, W6–W10 publication, P1–P2, post-commit reconciliation, live protected approval configuration, and installation/scheduler are properly deferred outside slice 2.

### 3. Blocking defects reproduced in Windows PowerShell 5.1 (synthetic OS-temp probes)

1. **R0 empty-string argument bypass (`Backup-BotMemory.ps1:424-436, 449-458`):**
   - **Probe `A1` (`-DryRun -FixtureRoot ""`):** Executed in an isolated child process with `USERPROFILE` redirected to a synthetic OS-temp directory containing `.openmausbot\team-memory.json` (zero live memory touched). Observed:
     `ec=8 step=R2 candidateFiles=1 candidateDirs=0 admissionFailures=1`
     Because `:425` checks only `([string]$args[$index]).StartsWith('-')`, `""` is accepted; `:433` sets `$fixture = ''`; `:449` `if ($fixture)` evaluates `$false`, silently falling through to `$source = Join-Path $env:USERPROFILE '.openmausbot'` and `$backup = 'D:\omb-memory-backup'` and executing `R1` enumeration against the live root path instead of failing at `R0` with `exit 1`.
   - **Probe `A2` (`-FixtureRoot <fixture> -DryRun -Trigger ""`):** Observed `ec=0 step=R4 trigger=''`. Line `:435` (`$trigger -and $trigger -cnotin 'manual', 'scheduled'`) skips validation when `$trigger` is empty `""`, violating `design-r8.md` §4.2 R0:253–254.

2. **First-failure exit-code clobber in `finally`/`P3` and `W1` structural-reject clobber (`Backup-BotMemory.ps1:19-22, 493-498, 591-613`):**
   - `Stop-Backup([int]$Code)` (`:19-22`) unconditionally mutates `$result.exit = $Code` before throwing. Structural assertions (`Assert-Entry`, `Assert-Directory`, `Assert-RegularFile`) call `Stop-Backup 8`, which clobbers exit codes when invoked inside `try/catch` blocks:
   - **Probe `B2` (`P3` `runs.log` ADS after `W4` exit 3):** With `team-memory.json` set to `{broken` (`W4 C3b` exit `3`) and an ADS on `runs.log`, `Write-Ws3Line` (`:608`) -> `Assert-RegularFile` -> `Stop-Backup 8` overwrote `$result.exit` from `3` to `8`. Observed: `ec=8 step=W4 logWritten=0 logWriteFailed=1` (expected `exit=3` per §4.2 P3:397 and §13:737; additionally, after a future `exit 0`/`6` commit, a `runs.log` structural fault would emit `8` instead of `1`).
   - **Probe `B3` (`finally` `claims.log` ADS after `W4` exit 3):** Same `W4` exit `3`, with an ADS attached to `claims.log` before `finally`. `Write-Ws3Line $claimsPath` (`:598`) -> `Assert-RegularFile` -> `Stop-Backup 8` overwrote `$result.exit` from `3` to `8`, and `P3` then logged `exit=8` in `runs.log`. Observed: `ec=8 step=W4 logWritten=1 lastLogExit=8` (expected `exit=3` in both stdout and `runs.log` per §13:737).
   - **Probes `B1a` (`run.lock` ADS) and `B1b` (`backup` root junction) at `W1`:** `Assert-RegularFile $lockPath` (`:496`) and `Assert-Directory $backup` (`:494`) both raised `Stop-Backup 8`, which `:498` `catch { Stop-Backup 4 }` unconditionally overwrote with `4`. Observed: `B1a: ec=4 step=W1 logWritten=0`; `B1b: ec=4 step=W1 logWritten=0 logMissing=1` (expected `exit=8` per §2:143 and §13:734).

3. **Coverage trace unexpanded template variables and mixed line endings (`backup/delivery-slice2-r1.md:14-28, 40-49`):**
   - Line 11 states "Paths and line numbers are relative to the WS3 artifact directory," but all 14 rows (`:15-28`) contain literal unexpanded variables `$src:<line>` and `$checks:<line>` instead of relative paths `backup/Backup-BotMemory.ps1:<line>` and `backup/tests/Backup-BotMemory.checks.ps1:<line>`.
   - Line-ending inspection reported `BOM=False`, `CRLF=25`, `LFOnly=24` (mixed CRLF/LF within the same Markdown file).

4. **`Get-Inventory` scope-boundary defects (`Backup-BotMemory.ps1:59-69`):**
   - **Probe `C1` (out-of-scope junction at `$source\skills`):** Observed `ec=8 step=R1`. Line `:61` invokes `Assert-Entry $entry` on every enumerated child of `$r`, `workspaces\`, and `workspaces\<id>\` before filtering out-of-scope entries (`skills\`, `providers\`, `checkpoints\`, etc., excluded by `design-r8.md` §1:100-108). Per §2:137, structural checks apply to candidates, their ancestors up to `$r`, and in-scope `memory\`/`memory\log\` entries—not unrelated out-of-scope siblings at `$r`.
   - **Probe `C2` (non-GUID folder `workspaces\extra-bot`):** Observed `ec=0 unknownWorkspaces=0 opens=26`. Line `:66-67` restricts `unknownWorkspaces` counting via `[guid]::TryParseExact($entry.Name, 'D', [ref]$workspaceId)`, silently ignoring non-GUID folders directly under `workspaces\`. `design-r8.md` §2:144 specifies: "A folder under `workspaces\` that is not in `$ids` is never entered. The run logs `unknownWorkspaces=N` (count only). If no failure occurs, it ends with exit 6 (§13)."

### 4. Non-blocking observations (informational only)
- **PS 5.1 `ConvertFrom-Json` empty JSON key (`Probe D1`):** `team-memory.json` containing valid RFC 8259 JSON `{"": "val"}` passes `[Ws3BackupNative]::IsJson` then throws inside Windows PowerShell 5.1 `ConvertFrom-Json` (empty PSNoteProperty name), yielding `exit=3` at `R4`/`W4 C3b`. Acceptable PS 5.1 runtime boundary unless empty-key JSON is ever required.
- **C2/C3b comparison I/O error (`Backup-BotMemory.ps1:258-271`):** When `$stableFailure -in 3, 8` and `$comparison = Read-Source $Path` returns `state = 'io'`, the loop retries via `C6` and after 3 I/O failures skips the file as `changing-after-3-attempts` (which counts as present at `W5`) rather than failing closed as `C3c` does at `:269`. Worth tightening if a fail-closed rule is desired for C2/C3b comparison I/O faults.
- **F9(c) dynamic variant (`design-r8.md:633`):** `Backup-BotMemory.checks.ps1:179-183` exercises static malformed JSON containing a secret and proves `sourceBodyOpens -eq 1` (confirming `C3a` stops before re-read/retry), though a hook-rewritten malformed-JSON subcase is not directly executed.

### 5. Environment & boundary invariants verified
- `D:\omb-memory-backup` absent (`False`) before and after review.
- Scheduled tasks matching `MemoryBackup|WS3|BotMemory`: `0`.
- Live OpenMausBot memory (`%USERPROFILE%\.openmausbot`): never read or modified.
- Git `HEAD`: `5aec9807c82cd0f7a8a75233091e959ab40afa84`; no commits, no pushes, no edits to any tracked file, harness, gate, or write-probe branch/worktree.

## Remediation items

1. **`backup/Backup-BotMemory.ps1:424-436, 449-458` -> reject empty/whitespace option values and key `-FixtureRoot`/`-Trigger` presence on `$options.ContainsKey(...)` -> verify in `backup/tests/Backup-BotMemory.checks.ps1`:**
   - Change `:425` to `if (++$index -ge $args.Count -or [string]::IsNullOrWhiteSpace([string]$args[$index]) -or ([string]$args[$index]).StartsWith('-')) { Stop-Backup 1 }`.
   - Change `:435` to check `($options.ContainsKey('-Trigger') -and $trigger -cnotin 'manual', 'scheduled')` and `:449` to `if ($options.ContainsKey('-FixtureRoot'))` so `-FixtureRoot ""` can never fall through to live `$env:USERPROFILE\.openmausbot` and `-DryRun -Trigger ""` fails at `R0`.
   - Verify with synthetic assertions in `Backup-BotMemory.checks.ps1` that both `-DryRun -Trigger ""` and `-DryRun -FixtureRoot ""` (run in an isolated child with synthetic `USERPROFILE` or verified to stop at `R0` before `$source` is touched) exit `1` at `step=R0` with `sourceBodyOpens=0` and `candidateFiles` unset.

2. **`backup/Backup-BotMemory.ps1:19-22, 493-498, 591-613` -> preserve first-failure exit codes in `finally`/`P3` and preserve `W1` structural-reject exit `8` -> verify in `backup/tests/Backup-BotMemory.checks.ps1`:**
   - Stop `Assert-Entry`/`Assert-Directory`/`Assert-RegularFile` (or `Stop-Backup`) from overwriting an already-set non-zero `$result.exit` during `finally` cleanup (`:591-602`) and `P3` logging (`:603-613`): save `$priorExit = $result.exit` before each `finally` `try` block and in its `catch` restore `$result.exit = if ($priorExit -in 0, 6) { 1 } else { $priorExit }` (or have structural helpers throw a distinct exception rather than mutating `$result.exit`).
   - In `W1` (`:493-498`), preserve structural-reject exit `8` from `Assert-Directory $backup` and `Assert-RegularFile $lockPath` instead of overwriting it with `Stop-Backup 4` (e.g., `if ($result.exit -eq 8) { throw }` before `Stop-Backup 4`).
   - Verify with synthetic assertions in `Backup-BotMemory.checks.ps1`: (a) `W1` `run.lock` ADS and `$backup` junction exit `8` at `step=W1` (`logWritten=0`), (b) `P3` `runs.log` ADS after a `W4` exit `3` preserves `exit=3` (`logWritten=0`, `logWriteFailed=1`, `logMissing=1`), and (c) `finally` `claims.log` ADS after a `W4` exit `3` preserves `exit=3` in both stdout and `runs.log`.

3. **`backup/Backup-BotMemory.ps1:59-69` -> restrict `Assert-Entry` to in-scope paths and count all unlisted folders under `workspaces\` in `unknownWorkspaces` -> verify in `backup/tests/Backup-BotMemory.checks.ps1`:**
   - At `:59-64`, invoke `Assert-Entry $entry` only when `$inMemory` is true or the entry matches an in-scope path/name (case-insensitive match against `$allowedDir` or `$allowedFile`, plus `workspaces/<id>` parent checks) so out-of-scope siblings at `$r`, `workspaces\`, or `workspaces\<id>\` (such as a `skills\` junction) are ignored per `design-r8.md` §1:100-108 and §2:137 while all candidates, their ancestors, and all `memory\`/`memory\log\` entries still fail closed with exit `8`.
   - At `:65-69`, remove the `[guid]::TryParseExact` filter so any directory directly under `workspaces\` whose name is `-cnotin $ids` increments `$counts.unknownWorkspaces++` and is never entered, matching `design-r8.md` §2:144.
   - Verify with synthetic assertions in `Backup-BotMemory.checks.ps1`: (a) a junction at `$source\skills` exits `0` without opening its target while a junction under `$source\workspaces\<id>\memory\` still exits `8` at `step=R1`, and (b) `workspaces\extra-bot\MEMORY.md` increments `unknownWorkspaces=1`, is never opened, and exits `6` in `-DryRun`.

4. **`backup/delivery-slice2-r1.md:14-28` (or Round 2 delivery file) -> expand all `$src:`/`$checks:` trace references to real artifact-relative paths and normalize line endings to LF -> verify with regex and byte scan:**
   - Replace every `$src:<line>` with `backup/Backup-BotMemory.ps1:<line>` and every `$checks:<line>` with `backup/tests/Backup-BotMemory.checks.ps1:<line>` updated to the revised Round 2 line numbers, and write the delivery markdown as UTF-8 without BOM with LF-only line endings.
   - Verify `Select-String -LiteralPath backup\delivery-slice2-r2.md -Pattern '\$(src|checks)'` returns 0 matches and CRLF count is `0`.
