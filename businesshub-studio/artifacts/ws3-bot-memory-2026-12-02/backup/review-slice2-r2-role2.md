# WS3 §14 Step 1 Slice 2 Round 2 — Independent Audit Review (Role 2)

## Conclusion
- **APPROVED** — Track A Round 2 independent Role 2 verdict on WS3 §14 step 1 slice 2 (capture through W5 rules 1–4, pre-publication cleanup, and P3; Role 1 Round 2 unread, same-round pinned revision). All 13 revision pins match byte-for-byte, both shipped harnesses pass deterministically in Windows PowerShell 5.1 (`Backup-BotMemory.checks.ps1` 179/179 across 65 case labels in 3 fresh processes; `WS3-Gates.checks.ps1` exit `0`), all combined Round 1 remediation items from both Role 1 (items 1–2) and Role 2 (items 1–4) are verified in source, harness, and independent synthetic OS-temp boundary probes, and no regressions were found.

## Subject of review
- **Submitter:** Backend Lead (dispatched for Track A parallel dual review on WS3 §14 step 1 slice 2, round 2)
- **Artifact root:** `D:/work/antigravity/businesshub-studio/artifacts/ws3-bot-memory-2026-12-02`
- **Primary deliverables:** `backup/Backup-BotMemory.ps1`, `backup/tests/Backup-BotMemory.checks.ps1`, `backup/delivery-slice2-r2.md`
- **Shared gates & governance pins:** `backup/WS3-Gates.ps1`, `backup/tests/WS3-Gates.checks.ps1`, `design-r8.md`, `design-r8-amendment-k7.md`, `backup/delivery-slice1-r4.md`, `backup/delivery-slice2-r1.md`, `backup/review-slice1-r4-role1.md`, `backup/review-slice1-r4-role2.md`, `backup/review-slice2-r1-role1.md`, `backup/review-slice2-r1-role2.md`
- **Review boundary:** Capture through W5 rules 1–4, pre-publication cleanup, and P3 (`exit 9` at the W5 boundary pending the restore contract; live approval store fail-closed at `R2` with `exit 8`).
- **Review environment:** Windows PowerShell `5.1.26100.10248`, synthetic OS-temp fixtures only, read-only against all pinned files, git state, and live memory.

## Verified Same-Round Revision Pins

All 13 pinned files matched exact byte lengths and SHA-256 digests before and after review (zero edits to any pinned file):

| Relative path | Bytes (expected / observed) | SHA-256 | Match |
| --- | ---: | --- | --- |
| `backup/Backup-BotMemory.ps1` | 30260 / 30260 | `9A7A17B9E7A52B610AB6FD467C603CB891B96A5ADA992F2D80765A19BA1B1BB2` | PASS |
| `backup/tests/Backup-BotMemory.checks.ps1` | 30789 / 30789 | `F80D384123CD083CAA9A0E677CC2BD2B770CD2DF3A8EF0ECEF6F93967E3E23CA` | PASS |
| `backup/delivery-slice1-r4.md` | 2292 / 2292 | `9C64DE8A206B23028AE08FE39DC8879A439834247438BC6D923BCDA879379D43` | PASS |
| `backup/delivery-slice2-r1.md` | 5344 / 5344 | `5629612DDA3EE1DEFDE29834039407114C5B9631EB21A64FAE51EA529DF7BEBC` | PASS |
| `backup/review-slice1-r4-role1.md` | 5346 / 5346 | `77B2F96961BCC33F53FF6624AD7ED80E7B9DDDFA00029F3B4AA18538BD55EF70` | PASS |
| `backup/review-slice1-r4-role2.md` | 9788 / 9788 | `F422DC39F7E3341DF93C314120257C81A04C1BB0418AAFA956CFD0C85DA70508` | PASS |
| `backup/review-slice2-r1-role1.md` | 7754 / 7754 | `2786C3CA9E47F0B86883A4AD71623B6ABC537045C5234D5AA8BC6A10115AD470` | PASS |
| `backup/review-slice2-r1-role2.md` | 17387 / 17387 | `13053F420EAC8A27CC01CCC79D220B0CBE33E0B9755DCA060B15E0A5A6B1A04A` | PASS |
| `backup/tests/WS3-Gates.checks.ps1` | 15604 / 15604 | `CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42` | PASS |
| `backup/WS3-Gates.ps1` | 17330 / 17330 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` | PASS |
| `design-r8.md` | 126789 / 126789 | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` | PASS |
| `design-r8-amendment-k7.md` | 2198 / 2198 | `3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99` | PASS |
| `backup/delivery-slice2-r2.md` | 9174 / 9174 | `6072D961B2B14B0A8B8868851AE6581133EF5C61903A5E8B86BD7B27EAB22409` | PASS |

## Review basis

### 1. Shipped harness execution & static invariant checks
- `powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup\tests\WS3-Gates.checks.ps1`: exited `0` (7 summary lines; parser, `allowedFile`/`allowedDir`/OQ5/`deny`, K1–K7/S1–S5, decoded JSON, `Test-DirSet`, `Test-PublishSet`, `Test-Owned`, K7 amendment + 65,536-space comment, `MatchCollection.get_Count()` timeout, SHA-256 case + `U+00AD` controls all pass).
- `powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup\tests\Backup-BotMemory.checks.ps1` in 3 fresh Windows PowerShell 5.1 processes:
  - Run 1: `exit=0`, `65` case lines, `179` passing assertion invocations (`22413 ms`)
  - Run 2: `exit=0`, `65` case lines, `179` passing assertion invocations (`22470 ms`)
  - Run 3: `exit=0`, `65` case lines, `179` passing assertion invocations (`22377 ms`)
- **F36 single-definition gate check** (`Select-String -Path backup\*.ps1 -SimpleMatch '$deny ='`): exactly 1 hit (`WS3-Gates.ps1:19`); `Backup-BotMemory.ps1:460` dot-sources `WS3-Gates.ps1` cleanly.
- **Delivery format & trace verification (`backup/delivery-slice2-r2.md`):**
  - Encoding/line-ending scan: `9174` bytes, `BOM=False`, `CR=False` (UTF-8 without BOM, LF-only).
  - Template-variable scan (`\$(src|checks)`): `0` matches.
  - Mechanical line-reference verification: all `backup/Backup-BotMemory.ps1:<line>` and `backup/tests/Backup-BotMemory.checks.ps1:<line>` citations in both the remediation table (`:9-13`) and section-to-assertion trace (`:19-31`) resolve to the exact stated functions, statements, and `Assert-Case` calls.

### 2. Combined Round 1 remediation verification
1. **Role 2 item 1 — R0 blank arguments & explicit option presence (`Backup-BotMemory.ps1:430-452, 462, 487`):**
   - `:437-438` rejects missing, empty, whitespace-only (`[string]::IsNullOrWhiteSpace`), or dash-prefixed values for `-Trigger`, `-FixtureRoot`, and `-NowUtc` at `R0` (`exit 1`).
   - `:448-452, 462, 487` key trigger validation and fixture-vs-live routing on `$options.ContainsKey(...)` (`$hasTrigger`, `$hasFixture`), preventing empty `-FixtureRoot ""` from falling through to `$env:USERPROFILE\.openmausbot` and preventing `-DryRun -Trigger ""` from bypassing `-Trigger` validation.
   - Shipped regression coverage verified at `Backup-BotMemory.checks.ps1:468-480` (`:474` and `:477`, redirecting `USERPROFILE` to the synthetic fixture root for `''` and `'   '`).
2. **Role 1 item 1 & Role 2 item 2 — Failure precedence at W1, cleanup, and P3 (`Backup-BotMemory.ps1:508-517, 610-639`):**
   - `W1` (`:514-517`) preserves structural exit `8` from `Assert-Directory $backup` and `Assert-RegularFile $lockPath` via `if ($result.exit) { throw }` before mapping lock-open failures to `Stop-Backup 4` (matching `design-r8.md` §2:143 and §4.2 W1:274).
   - `finally` staging/claim cleanup (`:612-623`) and `P3` logging (`:625-636`) each snapshot `$priorExit = $result.exit` before `try` and restore `if ($priorExit -in 0, 6) { 1 } else { $priorExit }` on `catch`, preserving first-failure codes across both structural (`Assert-RegularFile` -> `Stop-Backup 8`) and I/O failures while promoting `0`/`6` to `1` per `design-r8.md` §4.2 P3:397 and §13:737.
   - Shipped regression coverage verified at `Backup-BotMemory.checks.ps1:456-466` (held `runs.log` preserved), `:510` (`W1` `run.lock` ADS -> `exit 8`), `:518` (`W1` `$backup` junction -> `exit 8`), `:527` (`P3` `runs.log` ADS after `W4` exit `3` -> `exit 3`, unchanged log hash, empty `versions/`, lock released), and `:544` (`claims.log` ADS after `W4` exit `3` -> `exit 3` in both stdout and `runs.log`).
3. **Role 2 item 3 — `Get-Inventory` scope boundary & unlisted workspaces (`Backup-BotMemory.ps1:47-96`):**
   - `:64-67` limits `Assert-Entry` and `$seen.Add($path)` to `$inMemory` (`*/memory`, `*/memory/log`) and case-insensitive matches against `$allowedFile`/`$allowedDir`, ignoring unrelated out-of-scope siblings while failing closed (`exit 8`) on every in-scope structural defect.
   - `:69-72` removes the GUID-only filter so any directory directly under `workspaces\` with `$entry.Name -cnotin $ids` increments `$counts.unknownWorkspaces++` and `continue`s without descending, matching `design-r8.md` §2:144.
   - Shipped regression coverage verified at `Backup-BotMemory.checks.ps1:486-504` (`:493` out-of-scope `skills` junction ignored; `:496` in-scope `memory/log` junction rejected at `R1` exit `8`; `:502` non-GUID `workspaces/extra-bot/MEMORY.md` counted with `unknownWorkspaces=1` and never opened).
4. **Role 2 item 4 — Traceability & Markdown formatting (`backup/delivery-slice2-r2.md`):**
   - All artifact-relative paths and line numbers expanded and verified; UTF-8 without BOM and LF-only confirmed.
5. **Role 1 item 2 — C5 metadata (`class`, `workspace`) & P3/summary `classCounts` (`Backup-BotMemory.ps1:17, 268-278, 573-576, 627-631`):**
   - `$result.classCounts` initializes `[ordered]@{ standing = 0; notes = 0; logs = 0; team = 0 }`, matching `design-r8.md` §6:478 and §13:747.
   - C5 returns `[ordered]@{ class; workspace; path; bytes; sha256; lastWriteUtc }` (`:276-278`), matching `design-r8.md` §4.2 C5:307; `$allowedFile` (`WS3-Gates.ps1:17`) strictly restricts slash-split depths to `1` (`team`, `workspace=''`), `3` (`standing`, `workspace=<id>`), `4` (`notes`, `workspace=<id>`), and `5` (`logs`, `workspace=<id>`).
   - Accepted entries increment `classCounts` exactly once (including after retry); skipped files are excluded from `classCounts` and retain their `runs.log` `skipped` entries.
   - Shipped regression coverage verified at `Backup-BotMemory.checks.ps1:371-373` (skipped Note excluded: `10/1/1/1`, 1 skip entry) and `:400-402` (accepted-after-retry Note counted once: `10/2/1/1`, 0 skips).

### 3. Independent adversarial & boundary probes (synthetic OS-temp fixtures)
All probes ran in Windows PowerShell `5.1.26100.10248` against ephemeral OS-temp fixtures cleaned up in `finally` (zero modifications to pinned files):
- **Probe 1 (`R0` argument edge cases):**
  - `-NowUtc ''`, `-NowUtc '   '`, `-NowUtc 'bad-date'`, duplicate case-variant `-DryRun -dryrun`, and uppercase `-Trigger 'Manual'`: all returned `exit=1, step=R0, trigger=''`.
  - Lowercase switches `-dryrun -fixtureroot <fx> -trigger manual`: returned `exit=0, step=R4, trigger='manual'`.
- **Probe 2 (`R1` scope boundary & unlisted workspaces):**
  - Non-GUID `workspaces/extra-bot/MEMORY.md` with secret body (`password: !`): `exit=6, unknownWorkspaces=1, sourceBodyOpens=30, gate.total=0` (never opened).
  - Out-of-scope workspace sibling junction `workspaces/<id0>/extra-junc`: `exit=0, step=R4, unknownWorkspaces=0, sourceBodyOpens=30` (ignored).
  - Unlisted workspace junction `workspaces/unlisted-junc`: `exit=6, step=R4, unknownWorkspaces=1, sourceBodyOpens=30` (counted, never descended).
  - In-scope junctions `workspaces/<id1>/memory/threads` and `workspaces/<id1>/memory/sub`: both failed closed with `exit=8, step=R1, sourceBodyOpens=0`.
- **Probe 3 (`W1` backup-root & lock-path edge cases):**
  - Missing `$backup` directory: `exit=4, step=W1, logWritten=0, logMissing=1` (matches `design-r8.md` §4.2 W1:274: `run.lock` cannot be opened -> exit `4`, zero log writes).
  - `$backup` is a regular file: `exit=8, step=W1`.
  - `run.lock` is a directory: `exit=8, step=W1`.
- **Probe 4 (`C5` accepted metadata & `classCounts` with vanished Note):**
  - Seeded 10 Standing, 2 Notes (`a.md`, `b.md`), 2 Logs (`l1.md`, `l2.md`), 1 Team; deleted `b.md` at `$comparison = Read-Source $Path`.
  - Observed: `exit=9, step=W5, skippedCount=1`, `classCounts = (standing=10, notes=1, logs=2, team=1)` identical in stdout and `runs.log`, `runs.log` `skipped = workspaces/1c521d70-a826-4de9-b19e-3bbefa47df0c/memory/b.md|vanished|1`.
  - Direct `$captured` inspection at `W5` confirmed `14` entries with exact 6-field C5 shape, including `team||team-memory.json|11|64|...Z`, `standing|1c521d70-...|.../MEMORY.md|45|64|...Z`, `notes|1c521d70-...|.../memory/a.md|6|64|...Z`, and `logs|1c521d70-...|.../memory/log/l1.md` + `l2.md`.
- **Probe 5 (`finally`/`P3` exit precedence under double fault and simulated `0`/`6` prior exits):**
  - Double fault (`W4` malformed JSON `exit=3` + ADS on both `claims.log` and `runs.log`): `exit=3, step=W4, logWritten=0, logWriteFailed=1, logMissing=1`, `run.lock` released (`Open(..., None)` succeeded).
  - Simulated prior exit `0` at `:612` + `claims.log` ADS: `exit=1, logWritten=1, runs.log.exit=1`; at `:625` + `runs.log` ADS: `exit=1, logWritten=0, logWriteFailed=1, logMissing=1`.
  - Simulated prior exit `6` at `:612` + `claims.log` ADS: `exit=1, logWritten=1, runs.log.exit=1`; at `:625` + `runs.log` ADS: `exit=1, logWritten=0, logWriteFailed=1, logMissing=1`.

### 4. Unverified / out-of-slice boundary
- Standalone F41 (all candidates rewritten on every attempt), C4 forced staged-digest mismatch, and C7 `fallbackNotePaths` selection probes were independently verified in Round 1 and not re-executed in Round 2 (the C4/C6/C7 control flow is unchanged in Round 2 aside from C5 `class`/`workspace` metadata, which was directly probed above).
- W5 history rule 5, W6–W10 publication, `fallbackNotePaths` consumption by the restore drill, P1–P2, post-commit reconciliation, live protected approval setup, installation/scheduler registration, and repository-wide Node/TypeScript build/lint remain outside slice 2.
- Track A dual-review gate: this receipt records Role 2's independent Round 2 `APPROVED` verdict only; same-round acceptance requires Role 1's independent Round 2 `APPROVED` verdict on the same 13 revision pins.

### 5. Environment & boundary invariants verified
- `D:\omb-memory-backup`: absent (`False`) before and after review.
- Scheduled tasks matching `WS3|BotMemory|MemoryBackup|omb-memory`: `0` (2 unrelated pre-existing host `OpenMausBot` tasks untouched).
- Live OpenMausBot memory (`%USERPROFILE%\.openmausbot`): never read or modified.
- Shared gate files (`backup/WS3-Gates.ps1`, `backup/tests/WS3-Gates.checks.ps1`) and all other pinned files: unchanged byte-for-byte.
- Git `HEAD`: `5aec9807c82cd0f7a8a75233091e959ab40afa84`; no commits, no pushes, no edits to tracked files or the write-probe branch/worktree.

## Remediation items
- none
