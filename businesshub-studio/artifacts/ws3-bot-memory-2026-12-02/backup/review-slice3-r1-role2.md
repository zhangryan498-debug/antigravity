# WS3 §14 Step 1 Slice 3 Round 1 Review — Framework Builder & Reviewer (Role 2)

## Conclusion

- **REJECTED** — Track A independent Role 2 review of WS3 §14 step 1 slice 3 round 1 (`delivery-slice3-r1.md`, SHA-256 `F391F5448EAE487340581D13B630C813C65464B6797F2DC01786587BAC4E9132`). Six executable remediation items must be fixed and verified before acceptance (local root containment and canonical path validation, inherited `-RunLock` ownership and `pending\` lock enforcement, `claims.log` journal durability and integrity, manifest `files`/`skipped` array type confusion, manifest backslash bypass of `$deny`, and missing synthetic harness coverage).

## Subject of review

- **Submitter / line:** Backend Lead · WS3 §14 step 1 slice 3 round 1 (`Restore-Drill.ps1` + `tests/Restore-Drill.checks.ps1`)
- **Delivery record:** `artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice3-r1.md` (`4692` B, UTF-8 no-BOM LF, SHA-256 `F391F5448EAE487340581D13B630C813C65464B6797F2DC01786587BAC4E9132`)
- **Review independence:** `backup/review-slice3-r1-role1.md` (`6599` B, SHA-256 `367A26325EDAF569C8E41C74F34A959B5377AD7459E22A3F2130B62256F02F33`) was verified by hash pin only and left unread during this review.
- **Out of slice (unverified):** Live protected approval configuration, capture caller W9/P2 integration in `Backup-BotMemory.ps1`, live `D:\omb-memory-backup` / Task Scheduler setup, and repository `app/` / `server/` build/lint/test.

## Verified revision pins

All 12 pins from `delivery-slice3-r1.md`, plus `delivery-slice3-r1.md` and `review-slice3-r1-role1.md`, matched byte-for-byte on disk before and after review (paths relative to `artifacts/ws3-bot-memory-2026-12-02/`):

| File | Bytes | Line Endings / BOM | Verified SHA-256 |
| --- | ---: | --- | --- |
| `backup/delivery-slice3-r1.md` | 4692 | LF / no-BOM | `F391F5448EAE487340581D13B630C813C65464B6797F2DC01786587BAC4E9132` |
| `backup/review-slice3-r1-role1.md` | 6599 | LF / no-BOM | `367A26325EDAF569C8E41C74F34A959B5377AD7459E22A3F2130B62256F02F33` |
| `backup/Restore-Drill.ps1` | 31310 | LF / no-BOM | `19B51A256457FDC1A63A39D56E4985C424BE260A7194BC5017D3F77D95D2EBFA` |
| `backup/tests/Restore-Drill.checks.ps1` | 20347 | LF / no-BOM | `FE139E065755A9B21078E11392ED3AB64BFC8FAECFE50B699576C676D6BFF75B` |
| `backup/WS3-Gates.ps1` | 17330 | LF / no-BOM | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |
| `backup/tests/WS3-Gates.checks.ps1` | 15604 | LF / no-BOM | `CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42` |
| `backup/Backup-BotMemory.ps1` | 31861 | CRLF / no-BOM | `553B75E5BD1093C6E03CBBABC029D3A70DBF517EDA9CB0D6F5D7A193898B294C` |
| `backup/tests/Backup-BotMemory.checks.ps1` | 33328 | CRLF / no-BOM | `90CD96AB6A4DA14D31C7A4788D7C5EC830C858B806A2636A451B92CFA40A092F` |
| `design-r8.md` | 126789 | LF / no-BOM | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` |
| `design-r8-amendment-k7.md` | 2198 | CRLF / no-BOM | `3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99` |
| `backup/delivery-slice1-r4.md` | 2292 | CRLF / no-BOM | `9C64DE8A206B23028AE08FE39DC8879A439834247438BC6D923BCDA879379D43` |
| `backup/delivery-slice2-r3.md` | 8809 | LF / no-BOM | `D2FC5849A2F2F58EA5F6A8E9BE5E17C496DE488998808A059357477F80EF411B` |
| `backup/review-slice2-r3-role1.md` | 4393 | LF / no-BOM | `7D1787854074E518637BECCABFD56289428C85FBB534B509FEA209F19F72C984` |
| `backup/review-slice2-r3-role2.md` | 11761 | LF / no-BOM | `18E570CDCA9C8F4B2E4EFA0A0ADF32E6378D49C5B645210519D299B67C41C177` |

## Review basis

### 1. Environment, baseline harnesses, and F36 check

- **Host PowerShell / execution policy:** Windows PowerShell `5.1.26100.10248`, effective `LocalMachine = Unrestricted` (all commands invoked without `-ExecutionPolicy` override).
- **F36 single `$deny =` definition:** `Select-String -SimpleMatch '$deny ='` over `WS3-Gates.ps1`, `Backup-BotMemory.ps1`, and `Restore-Drill.ps1` returned exactly 1 hit: `WS3-Gates.ps1:19`.
- **Delivered check suites (fresh processes):**
  - `tests\WS3-Gates.checks.ps1` -> `EXIT=0` (K7 round 4 closers, 65,536-space comment, timeout, U+00AD, `Test-DirSet`, `Test-PublishSet`, `Test-Owned` all pass).
  - `tests\Backup-BotMemory.checks.ps1` -> `EXIT=0` (all slice 2 checks pass).
  - `tests\Restore-Drill.checks.ps1` -> 3 fresh runs: `EXIT=0`, `0`, `0`; each output `{"assertions":136,"status":"passed"}`.
- **Host / repo isolation:** `git rev-parse HEAD` = `5aec9807c82cd0f7a8a75233091e959ab40afa84` with zero tracked diffs, `Test-Path 'D:\omb-memory-backup'` = `False`, `WS3_TASKS=0`, zero leftover `ws3-*` temp fixtures after probes.

### 2. Independent code audit and synthetic OS-temp reproduction evidence

All probes ran strictly against ephemeral OS-temp fixtures (`ws3-restore-fixture-<32hex>`, deleted in `finally`) without modifying any repo or artifact file.

#### Finding 1 — Local root containment and canonical path validation (`Restore-Drill.ps1:215-226, 475-485, 533-543`)

1. **Unpinned OS temp / env redirection (`Restore-Drill.ps1:533-539`):** `[IO.Path]::GetTempPath()` trusts caller-overridable `$env:TMP` / `$env:TEMP` with no check that `$fixture` / `$backup` resides on a local fixed volume and is strictly outside live memory (`%USERPROFILE%\.openmausbot`), the git top level (`D:\work\antigravity`), and the live backup root (`D:\omb-memory-backup`), and no `Assert-Directory $fixture` check before computing `$backup` / `$approvalPath`.
   - Repro (`POC1d_TMP_redirect`, using a synthetic sub-folder inside OS temp): setting `$env:TMP` and `$env:TEMP` redirected the accepted fixture root and returned `exit=0` (`phase="V", files=12, verifiedHashes=12`).
2. **Traversal, trailing whitespace/dot, and on-disk casing bypass in `Get-VersionLocation` (`Restore-Drill.ps1:475-485`):** `Get-VersionLocation` calls `[IO.Path]::GetFullPath($Path).TrimEnd('\')` before rejecting `..` segments or trailing spaces/dots (violating design r8 §2 structural rejects), and compares `$location.Parent.Name -ceq 'versions'` / `$location.Name -cmatch $stampPattern` against the caller-supplied string rather than on-disk directory names (unlike `Test-Owned` in `WS3-Gates.ps1:311-315`).
   - Repro (`POC1a_dotdot_version`): `-Version ...\backup\versions\..\versions\20261201T000000Z` -> `exit=0`.
   - Repro (`POC1b_trailspace_version`): `-Version "...\20261201T000000Z "` -> `exit=0`.
   - Repro (`POC1c_ondisk_case_VERSIONS`): renaming `versions` on disk to `VERSIONS` and passing `versions\20261201T000000Z` -> `exit=0`.
3. **Unbounded ancestor stream walk outside `$backup` (`Restore-Drill.ps1:215-226`):** `Assert-Directory` breaks its ADS loop only when `$dir.FullName -ieq $backup -or $dir.FullName -ieq $dir.Root.FullName`. When `Read-Approvals` calls `Assert-RegularFile $approvalPath`, `$approvalPath`'s parent (`$fixture`) is outside `$backup`, so the loop never hits `$backup` and walks every OS/user ancestor up to `C:\` (`$fixture`, `Temp`, `Local`, `AppData`, `Users\<user>`, `Users`, `C:\`).
   - Repro (`POC1f_ads_on_fixture_parent`): adding a named stream on `$fixture` caused `Read-Approvals` to fail with `exit=9, altStreams=1, admissionFailures=1`.
4. **Non-blocking integration note (`Restore-Drill.ps1:537` vs `Backup-BotMemory.ps1:501`):** `Restore-Drill.ps1:537` allows only `ws3-restore-fixture-[a-f0-9]{32}` whereas approved `Backup-BotMemory.ps1:501` creates `ws3-backup-fixture-[a-f0-9]{32}` (`POC1e_backup_fixture_prefix`: `exit=9, offAllowlist=1`). Flagged now so W9/P2 capture integration can share one fixture root cleanly.

#### Finding 2 — Inherited `-RunLock` ownership and `pending\` lock discipline (`Restore-Drill.ps1:545-573`)

`Restore-Drill.ps1:560-566` accepts any caller-supplied `-RunLock` satisfying `$RunLock.CanRead -and $RunLock.CanWrite -and $RunLock.Name -ieq $lockPath`, skips `Assert-RegularFile $lockPath` completely when `-RunLock` is passed, never verifies handle identity (`GetFileInformationByHandle` volume serial + file index) against the live regular `$lockPath`, and never proves exclusive ownership (`FileShare.None`). Additionally, `Restore-Drill.ps1:545-548` allows a standalone caller to execute a full Phase C/W drill against `pending\p-...` without `-RunLock`, and lets `-ValidateOnly` read `claims.log` / `Test-Owned` for `pending\` without a lock.
- Repro (`POC2a_nonexclusive_RunLock`): passing a `FileStream` opened with `FileShare.ReadWrite` -> `exit=0, phase="W"` (wrote scratch + `claims.log` with non-exclusive lock).
- Repro (`POC2b_RunLock_with_ADS_on_lockfile`): attaching `run.lock:evil` ADS while passing `-RunLock` -> `exit=0, phase="W"` (`altStreams=0`).
- Repro (`POC2c_stale_replaced_RunLock_while_other_holds_real_lock`): opening `$staleLock` with `FileShare.Delete`, moving `run.lock` aside, recreating `run.lock`, holding an exclusive `FileShare.None` lock on the live `run.lock`, and passing `$staleLock` as `-RunLock` -> `exit=0, phase="W"` while another exclusive lock holder owned the live `run.lock`!
- Repro (`POC2d_pending_without_RunLock`): running `-Version ...\backup\pending\p-...` with NO `-RunLock` -> `exit=0, phase="W"`.

#### Finding 3 — `claims.log` journal durability and integrity (`Restore-Drill.ps1:199-208, 567-573, 615-621, 646-662`)

1. **Line concatenation corrupts `claims.log` and strands scratch (`Restore-Drill.ps1:199-208, 615-620, 648-655`):** `Write-Ws3Line` appends `$Line + [char]10` directly without verifying that an existing non-empty `claims.log` is valid UTF-8, passes §4.3 claim grammar/balance (unlike `Backup-BotMemory.ps1:559-566`), and ends with LF (`0x0A`).
   - Repro (`POC3a_claims_no_trailing_LF`): with `claims.log` containing `claim p-20261201T000000Z-abcdef0123456789` (no trailing LF), `Restore-Drill.ps1` passed V/C/W, concatenated `claim d-...` onto the same line (`claim p-20261201T000000Z-abcdef0123456789claim d-20261201T000000Z-9d6c22d1266776d4<LF>`), then failed `Test-Owned` in `finally` (`exit=9, missingOrMismatch=1`), **stranding `restore-tests\d-20261201T000000Z-9d6c22d1266776d4` on disk** and corrupting `claims.log` (breaking both W9's `p-` claim and future W2 reclaim).
   - Repro (`POC3c_claims_corrupt_preexisting`): pre-populating `claims.log` with `garbage line` and an unbalanced `release d-...` returned `exit=0, phase="W"` instead of failing closed before Phase C.
   - Control (`POC3b_claims_UTF8_BOM`): `.NET` `File::ReadAllLines` strips UTF-8 BOM on read (`exit=0`), but strict raw-byte / LF / grammar validation is still absent.
2. **TOCTOU and partial-write state tracking (`Restore-Drill.ps1:201-207, 616-620`):** `Write-Ws3Line` opens `claims.log` with `FileShare.Read` after a separate `Assert-RegularFile` check without verifying the opened `SafeFileHandle` is non-reparse and matches the regular file, and `$claim = $name` (line 617) / `$ownedPath = $target` (line 620) are assigned only after `Write-Ws3Line` / `CreateDirectory` return, so a failure after bytes hit disk (e.g., `Flush($true)` error) or partial directory creation leaves untracked journal/directory state.

#### Finding 4 — Manifest `files` vs `skipped` array type confusion (`Restore-Drill.ps1:394-424`)

`Read-Version` concatenates `@($manifest.files) + @($manifest.skipped)` into a single loop and classifies each record by presence of `.reason` (line 399), checking only total counts at line 422. Swapping an equal number of entries between `manifest.files` and `manifest.skipped` bypasses V3 and V4 completely and restores a file declared in `manifest.skipped`.
- Repro (`POC4_files_skipped_swap`): placing `{path: ".../skip.md", reason: "vanished", attempts: 1}` inside `manifest.files` and moving `{path: ".../note.md", bytes, sha256, lastWriteUtc}` into `manifest.skipped` returned **`exit=0, phase="W", files=12, verifiedHashes=12, skippedInVersion=1`**.

#### Finding 5 — Manifest backslash `\` path bypasses `$deny` (`Restore-Drill.ps1:396, 423-424, 440`)

`Read-Version` executes `.Replace('\', '/')` on `manifest.files`, `manifest.skipped`, and `manifest.dirs` **before** calling `Assert-Path` (which checks `$deny` containing `[\\:\x00-\x1f]`), `Assert-OrdinalOrder`, and `$approvals.names`. This violates §1/§6 (canonical `/` manifest form) and §2/§9 V3 (`\` structural reject) and is inconsistent with `fallbackNotePaths`, `unrestorableRequired`, and `Read-Approvals`, which reject `\`.
- Repro (`POC5_manifest_backslash_paths`): replacing every `/` with `\` in `manifest.files` and `manifest.dirs` returned **`exit=0, phase="W", files=12, verifiedHashes=12`**.

#### Finding 6 — Synthetic harness coverage gaps (`tests/Restore-Drill.checks.ps1`)

Controls verified separately during review (`POC1g_live_fail_closed` -> `exit=9, admissionFailures=1`; `POC6a_F28_manifest_dir` -> `exit=9, missingOrMismatch=1`; `POC6b_F54_unrelated_old_note_rejected` -> `exit=9, missingRequired=1`; `POC6c_vanished_req_no_fallback` -> `exit=9, missingRequired=1`; `POC6d_lock_contention_standalone` -> `exit=9, missingOrMismatch=1`) confirm those paths currently fail closed at runtime, but `tests/Restore-Drill.checks.ps1` does not test them or any of Findings 1–5.

## Remediation items

1. **`backup/Restore-Drill.ps1:215-226, 475-485, 533-543` — Enforce local root containment, strict path syntax, on-disk casing, and bounded stream checks:**
   - In lines 533–543: reject raw `..` segments, trailing spaces/dots, or non-local/UNC paths in `$FixtureRoot`; verify the resolved `$fixture` sits on a `Fixed` local drive outside `%USERPROFILE%\.openmausbot`, `D:\work\antigravity`, and `D:\omb-memory-backup` (and validate against the host's real local temp location rather than blindly trusting a redirected `$env:TMP`/`$env:TEMP` outside local temp); call `Assert-Directory` on `$fixture` before deriving `$backup` / `$approvalPath`. (Also consider accepting `ws3-backup-fixture-[a-f0-9]{32}` or documenting one shared fixture prefix for slice 4 W9/P2 integration.)
   - In `Get-VersionLocation` (lines 475–485): reject raw `..`, trailing space/dot, or `\\?\` segments in `$Path` before calling `GetFullPath`, and verify actual on-disk casing of `versions` / `pending` and `<stamp>` / `p-...` via `Get-ChildItem -LiteralPath ... -Directory -Force` with `-ceq` (matching `Test-Owned` in `WS3-Gates.ps1:311-315`).
   - In `Assert-Directory` (lines 215–226): add an explicit boundary parameter (default `$backup`, and `$fixture` / approval parent for `Read-Approvals`) so the ADS walk stops at that boundary instead of walking OS/user ancestors up to `C:\`, while keeping `Test-Ws3DirectoryChain` to the volume root.
   - **Verify:** Synthetic OS-temp tests prove `..` traversal, trailing space/dot, on-disk `VERSIONS` rename, `$env:TMP` redirection to a disallowed root, and junctioned `$fixture`/`$backup` all exit `9` in Phase V with zero claims/targets, while an unrelated ADS outside the approval/backup boundary does not cause false failure (and an ADS on `$backup`, `versions`, or `approvals.json` still exits `9`).

2. **`backup/Restore-Drill.ps1:545-573` — Enforce real inherited `-RunLock` ownership and `pending\` lock discipline:**
   - Require `-RunLock` whenever `$isPending` is true (or reject non-`-RunLock` Phase C/W and unowned `pending\` invocations with `offAllowlist`, exit `9`, and document exact `-ValidateOnly` policy on `pending\`).
   - Whenever `$null -ne $RunLock`: run `Assert-RegularFile $lockPath` (rejecting reparse points and ADS on `run.lock`), compare `GetFileInformationByHandle` identity `(VolumeSerialNumber, FileIndexHigh, FileIndexLow)` between `$RunLock.SafeFileHandle` and a metadata-only (`dwDesiredAccess = 0`, `FILE_FLAG_OPEN_REPARSE_POINT`) handle on live `$lockPath`, and prove exclusive ownership by verifying a non-blocking `GENERIC_READ` and `GENERIC_WRITE` open attempt on `$lockPath` fails with `ERROR_SHARING_VIOLATION` (Win32 error `32`).
   - **Verify:** Synthetic OS-temp tests prove `FileShare.ReadWrite` `-RunLock`, `run.lock` with ADS, stale/renamed/replaced `run.lock` while another handle owns the live `run.lock`, and standalone `pending\` Phase C/W without `-RunLock` all exit `9` in Phase V with zero `claims.log` writes and zero `restore-tests\` entries, while a genuine exclusive `FileShare.None` handle on live `run.lock` passes W9.

3. **`backup/Restore-Drill.ps1:199-208, 567-573, 615-621, 646-662` — Enforce `claims.log` journal integrity and durability:**
   - Before reading or appending to `claims.log`, validate existing raw bytes (strict UTF-8 without NUL, no partial/unterminated last line — non-empty file must end with `0x0A`, every line matches `\A(claim|release) ([pd]-\d{8}T\d{6}Z-[a-f0-9]{16})\z`, and per-name claim balance never drops below `0`, matching `Backup-BotMemory.ps1:559-566`). Fail closed in Phase V (`exit 9`, zero target creation, zero append) if `claims.log` is malformed or truncated.
   - In `Write-Ws3Line` (lines 199–208): verify handle regularity (`GetFileInformationByHandle` non-reparse) on the opened stream, use exclusive/non-shared write (`FileShare.None` or `FileShare.Read` with verified length/offset advance) and `Flush($true)` (and `FileOptions.WriteThrough` where supported), and handle failure before/after claim write cleanly so a failed claim/create never leaves an unowned directory or corrupts an existing open `p-...` claim.
   - **Verify:** Synthetic OS-temp tests prove `claims.log` lacking trailing LF, `claims.log` containing malformed lines or negative balance, and unwritable `claims.log` fail closed with `exit=9`, zero bytes appended to `claims.log`, existing `claim p-...` intact, and zero stranded directories under `restore-tests\`.

4. **`backup/Restore-Drill.ps1:394-424` — Separate `manifest.files` and `manifest.skipped` parsing loops:**
   - Replace the combined `@($manifest.files) + @($manifest.skipped)` loop with two explicit loops: validate every item in `$manifest.files` strictly as `[pscustomobject]` with exact shape `@('path','bytes','sha256','lastWriteUtc')`, and every item in `$manifest.skipped` strictly as `[pscustomobject]` with exact shape `@('path','reason','attempts')`, sharing `$seen` (`OrdinalIgnoreCase`) for cross-list uniqueness.
   - **Verify:** Synthetic OS-temp test swapping one `files` entry and one `skipped` entry between the two JSON arrays fails in Phase V with `exit=9`, `missingOrMismatch >= 1`, zero claims, and zero targets.

5. **`backup/Restore-Drill.ps1:396, 423-424, 440` — Reject raw backslashes in `manifest.json` paths before `$deny`:**
   - Remove `.Replace('\', '/')` from `Read-Version` lines 396, 423, 424, and 440 so `$entry.path` and `$dir` are validated verbatim against `Assert-Path` (`$deny` rejects `\`), `Assert-OrdinalOrder`, and `$approvals.names`.
   - **Verify:** Synthetic OS-temp test with `\` separators in `manifest.files`, `manifest.skipped`, or `manifest.dirs` fails in Phase V with `exit=9`, `excludedPaths >= 1`, zero claims, and zero targets.

6. **`backup/tests/Restore-Drill.checks.ps1` — Add synthetic OS-temp regression coverage for Items 1–5 and missing design r8 controls:**
   - Add automated assertions covering: Items 1–5 negative controls above; F28 (`manifest.json` as directory and separately as junction); F54 negative (unrelated `old.md` in fallback rejected when `fallbackNotePaths` names only `new.md`); F40 `vanished` required file not filled by fallback; live unconfigured fail-closed (omitted `-FixtureRoot`); standalone `run.lock` contention; F53 same-bytes-wrong-path, unapproved prose, conflicting/symlinked/ADS `approvals.json`, and corrupt/unapproved fallback version; and V5/V6 invalid UTF-8 / NUL / invalid `team-memory.json` JSON / F10 / F48 controls.
   - **Verify:** Run `WS3-Gates.checks.ps1`, `Backup-BotMemory.checks.ps1`, and three fresh processes of `Restore-Drill.checks.ps1` under host PowerShell 5.1 with no `-ExecutionPolicy` override; all exit `0` with zero leftover temp fixtures and untouched host/repo state.
