# WS3 §14 step 1 slice 3 round 3 · Role 2 review

## Conclusion

- **APPROVED** — Track A independent second-position Role 2 verdict on WS3 §14 step 1 slice 3 round 3 (`backup/delivery-slice3-r3.md`, 4,704 bytes, SHA-256 `BF8DF891EB607C158C91C0A338B65914E1E5235BCE5F7B3CAD48A2B1F59F9616`). Round 2 lock-ownership remediation is functionally correct, enforced prior to journal reads across all pending modes, preserves journal bytes and scratch on rejection, keeps caller-owned disposal intact, and passes all pinned harnesses and independent adversarial checks. Ready for Role 1 same-revision pair confirmation.

## Subject of review

- Backend Lead · `artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice3-r3.md` (4,704 B, UTF-8 no-BOM LF, SHA-256 `BF8DF891EB607C158C91C0A338B65914E1E5235BCE5F7B3CAD48A2B1F59F9616`)
- `backup/Restore-Drill.ps1` (38,203 B, 814 L, UTF-8 no-BOM LF, SHA-256 `7272015E05AD377D7F089ED2BFB39C6F6A26B7F9A0729B4D5262A6FB4F826411`)
- `backup/tests/Restore-Drill.checks.ps1` (40,599 B, 625 L, UTF-8 no-BOM LF, SHA-256 `A96386C8BF970BE59371CBDC5090AAB09B2FA8157B132FCD6C5318F9341BBBBD`)
- Peer Role 1 verdict file verified by digest only (body unread during independent review): `backup/review-slice3-r3-role1.md` (5,520 B, SHA-256 `61DC3C3A1E2690B9C13AC0E928773BDC0B4F5DFA958E48F9AB43FFCD0C8004E5`)

## Review basis

### 1. Revision pin and parser integrity
- Verified `backup/delivery-slice3-r3.md` exact byte length (`4704`), encoding (UTF-8 no-BOM LF), and SHA-256 (`BF8DF891EB607C158C91C0A338B65914E1E5235BCE5F7B3CAD48A2B1F59F9616`).
- Mechanically verified **17/17** referenced byte lengths and SHA-256 digests in the revision pin table below (all 17 exact matches before and after test execution).
- Parsed all 6 PowerShell files via `[Management.Automation.Language.Parser]::ParseFile`: `0` parse errors across `WS3-Gates.ps1`, `tests/WS3-Gates.checks.ps1`, `Backup-BotMemory.ps1`, `tests/Backup-BotMemory.checks.ps1`, `Restore-Drill.ps1`, and `tests/Restore-Drill.checks.ps1`.

### 2. Functional correctness of round 2 lock-ownership remediation
- **Sealed `FileShare.None` lease (`Restore-Drill.ps1:145–161`):** `Ws3RestoreNative+RunLockLease` is `public sealed`, holds `private readonly FileStream stream`, has a `private` constructor calling `File.Open(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None)`, and exposes only `Open(path)`, read-only `IsOpen` (`stream.CanWrite`), `IsCurrent(path)`, and `Dispose()`. Because `IsOpen` short-circuits before `stream.SafeFileHandle`, checking a disposed lease returns `false` without throwing `ObjectDisposedException`. `IsCurrent(path)` verifies `IsOpen`, path match (`OrdinalIgnoreCase`), and `IsCurrentRegularFile(path, stream.SafeFileHandle)` (`:134–143`: opens `path` with `OpenReparsePoint`, rejects `DirectoryOrReparse`, and matches `Volume`, `IndexHigh`, and `IndexLow`).
- **Lease factory and synthetic W1 entry (`Restore-Drill.ps1:348–359`, `:687–694`):** `Open-RunLockLease` runs `Assert-RegularFile $Path`, opens `RunLockLease.Open($Path)`, verifies `$lease.IsCurrent($Path)` and `Assert-RegularFile $Path` again (disposing on any throw). `-AcquireRunLock` rejects incompatible parameters (`-Version`, `-FallbackVersions`, `-ValidateOnly`, `-VerifyCapturedSubset`, `-RunLock`) with `offAllowlist`, emits the single lease with `exit 0` without assigning `$lock` (so `finally` does not dispose it), and fails closed with `exit 9` and Phase `V` JSON summary when `run.lock` is missing, a directory, a junction, carries ADS, or is already held.
- **Pre-journal enforcement across all pending modes (`Restore-Drill.ps1:696–723`):** Pending copy, pending `-ValidateOnly`, and pending `-VerifyCapturedSubset` all require non-null `-RunLock`, verify `$RunLock -is [Ws3RestoreNative+RunLockLease]` (`:710`), run `Assert-RegularFile $lockPath` (`:711`, catching ADS attached after acquisition), and verify `$RunLock.IsCurrent($lockPath)` (`:712`) strictly before opening/reading `claims.log` (`:717–722`) or reading `manifest.json`/payload (`:724`).
- **Rejection preservation and disposal ownership (`Restore-Drill.ps1:709–715`, `:764–770`, `:796–811`):** Every Phase `V` rejection happens before `Add-ClaimLine` (`:765`) and `CreateNewDirectory` (`:769`), preserving exact `claims.log` bytes and keeping `restore-tests\` empty. Pending paths never assign `$RunLock` to `$lock`, leaving disposal solely with the caller on both success and rejection. Standalone published copy (`:713–715`, `:810`) acquires via `Open-RunLockLease` and disposes `$lock` in `finally`; standalone published `-ValidateOnly` stays read-only without acquiring `run.lock` or opening `claims.log`.

### 3. Measured test execution (Windows PowerShell `5.1.26100.10248`, `LocalMachine = Unrestricted`)
- **Pinned restore harness (`backup/tests/Restore-Drill.checks.ps1`, 3 fresh `-NoProfile -NonInteractive -File` runs under Windows user default `TEMP`/`TMP` = `C:\Users\28030\AppData\Local\Temp`):**
  - Run 1: `exit 0`, `{"assertions":391,"status":"passed"}`
  - Run 2: `exit 0`, `{"assertions":391,"status":"passed"}`
  - Run 3: `exit 0`, `{"assertions":391,"status":"passed"}`
  - Runner-environment note: this agent shell overrides process `TEMP`/`TMP` to `C:\Users\28030\.openmausbot\tmp\agy\ac0a3dfd6ddd` (inside `%USERPROFILE%\.openmausbot`). Under that redirected process `TEMP`, `Restore-Drill.checks.ps1` fails at Assertion 4 because `Restore-Drill.ps1:671–677` intentionally rejects fixture roots outside `%LOCALAPPDATA%\Temp` or inside `.openmausbot` (`{"exit":9,"phase":"V",...,"offAllowlist":1,...}`). Restoring `TEMP`/`TMP` to the Windows user value `%LOCALAPPDATA%\Temp` passes 3/3 runs cleanly.
- **Pinned upstream harnesses (fresh PS 5.1 `-NoProfile -NonInteractive -File`, verified both as-is and under `%LOCALAPPDATA%\Temp`):**
  - `backup/tests/WS3-Gates.checks.ps1`: `exit 0`
  - `backup/tests/Backup-BotMemory.checks.ps1`: `exit 0`
- **Independent Role 2 adversarial PS 5.1 verification (`50/50` assertions passed, `exit 0`, ephemeral fixture & script removed):**
  - Reflection proof: `Ws3RestoreNative+RunLockLease` is sealed, `0` public constructors, `0` public fields, single read-only `IsOpen` property.
  - Active `FileShare.None` proof: while a lease is held, concurrent `Read`, `Write`, and `ReadWrite` opens, `[IO.File]::Move`, `[IO.File]::Delete`, and a second `-AcquireRunLock` all fail (`IOException` / `exit 9` Phase `V`) while the first lease remains open.
  - Pre-journal lock enforcement across all 3 pending modes (copy, `-ValidateOnly`, `-VerifyCapturedSubset`) with corrupt `claims.log`: missing `-RunLock`, raw exclusive `FileStream`, disposed lease, and live cross-fixture lease all fail with `exit 9`, `phase="V"`, `offAllowlist=1`, `missingOrMismatch=0`, byte-identical `claims.log`, and `0` scratch entries.
  - Post-acquisition lock ADS (`run.lock:evil` attached while lease is live): all 3 pending modes fail before journal read with `exit 9`, `phase="V"`, `altStreams=1`, `missingOrMismatch=0`, byte-identical `claims.log`, `0` scratch entries, and caller lease still open.
  - Post-lock failures (corrupt `claims.log`, absent `claims.log`) fail in Phase `V` with `exit 9`, preserve `claims.log` state and empty scratch, and keep caller lease open; valid claims allow all 3 pending modes to exit `0` while keeping caller lease open until caller `Dispose()`; double `Dispose()` is idempotent.
  - Guard rails: `-AcquireRunLock` rejects missing `run.lock` (without creating it), missing `-FixtureRoot` (`admissionFailures=1`), directory/junction `run.lock`, and incompatible parameters (`offAllowlist=1`); published versions reject `-RunLock` in copy and `-ValidateOnly`; `-VerifyCapturedSubset` rejects published and `-ValidateOnly`; published `-ValidateOnly` succeeds read-only under an active lock; standalone published copy disposes its own lease on completion.

### 4. Host and repository invariants
- Git repository (`D:\work\antigravity\businesshub-studio`): `HEAD` unchanged at `5aec9807c82cd0f7a8a75233091e959ab40afa84`; tracked `git diff` and `git diff --cached` empty.
- Live backup root `D:\omb-memory-backup`: absent (`False`).
- Scheduled tasks: `0` WS3/BotMemory backup tasks registered (only pre-existing `\OpenMausBot Server Ensure`, `\OpenMausBot Watchdog`, and 5 built-in Windows `Backup` tasks).
- Temp hygiene: `0` leftover `ws3-restore-fixture-*` or `ws3-backup-fixture-*` directories in both `%LOCALAPPDATA%\Temp` and runner `%TEMP%`.

## Remediation items

- none

## Non-blocking observations

- `backup/delivery-slice3-r3.md:5` links `Restore-Drill.ps1#L144` (blank line directly above `public sealed class RunLockLease` at `:145`; `Open-RunLockLease` is at `:348`).
- `backup/tests/Restore-Drill.checks.ps1:4` builds `$root` from `[IO.Path]::GetTempPath()`, whereas `Restore-Drill.ps1:671` intentionally pins `$temp` to `[Environment]::GetFolderPath('LocalApplicationData')\Temp`; runners that override process `TEMP`/`TMP` must use `%LOCALAPPDATA%\Temp` when invoking the harness.
- `backup/Restore-Drill.ps1:689` checks `$Version -or $FallbackVersions` by truthiness rather than `$PSBoundParameters.ContainsKey(...)` (benign for empty string or empty array).
- `RunLockLease` opens `run.lock` with `FileMode.Open` (existing file) for this slice; future W1 production integration must preserve `design-r8.md §4 W1` (`FileMode.OpenOrCreate`) when creating `run.lock` on a fresh backup root.

## Verification boundary

- Verified code and pinned harnesses in fresh Windows PowerShell `5.1.26100.10248` with synthetic fixtures only. Approval-path reparse control used a directory junction because creating file symlinks requires elevation. File symlinks, OS-level append/write/rollback faults, W1/W9/P2 production integration, protected live approval setup, pruning, scheduled enablement, and repo app/server build/lint are outside this slice and unverified.

## Revision pins

Paths are relative to `artifacts/ws3-bot-memory-2026-12-02/`. Delivery `backup/delivery-slice3-r3.md` (`4704` bytes, SHA-256 `BF8DF891EB607C158C91C0A338B65914E1E5235BCE5F7B3CAD48A2B1F59F9616`) and all 17 referenced pins verified:

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| backup/Restore-Drill.ps1 | 38203 | 7272015E05AD377D7F089ED2BFB39C6F6A26B7F9A0729B4D5262A6FB4F826411 |
| backup/tests/Restore-Drill.checks.ps1 | 40599 | A96386C8BF970BE59371CBDC5090AAB09B2FA8157B132FCD6C5318F9341BBBBD |
| backup/WS3-Gates.ps1 | 17330 | F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7 |
| backup/tests/WS3-Gates.checks.ps1 | 15604 | CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42 |
| backup/Backup-BotMemory.ps1 | 31861 | 553B75E5BD1093C6E03CBBABC029D3A70DBF517EDA9CB0D6F5D7A193898B294C |
| backup/tests/Backup-BotMemory.checks.ps1 | 33328 | 90CD96AB6A4DA14D31C7A4788D7C5EC830C858B806A2636A451B92CFA40A092F |
| design-r8.md | 126789 | 5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94 |
| design-r8-amendment-k7.md | 2198 | 3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99 |
| backup/delivery-slice1-r4.md | 2292 | 9C64DE8A206B23028AE08FE39DC8879A439834247438BC6D923BCDA879379D43 |
| backup/delivery-slice2-r3.md | 8809 | D2FC5849A2F2F58EA5F6A8E9BE5E17C496DE488998808A059357477F80EF411B |
| backup/review-slice2-r3-role1.md | 4393 | 7D1787854074E518637BECCABFD56289428C85FBB534B509FEA209F19F72C984 |
| backup/review-slice2-r3-role2.md | 11761 | 18E570CDCA9C8F4B2E4EFA0A0ADF32E6378D49C5B645210519D299B67C41C177 |
| backup/delivery-slice3-r1.md | 4692 | F391F5448EAE487340581D13B630C813C65464B6797F2DC01786587BAC4E9132 |
| backup/review-slice3-r1-role1.md | 6599 | 367A26325EDAF569C8E41C74F34A959B5377AD7459E22A3F2130B62256F02F33 |
| backup/review-slice3-r1-role2.md | 19966 | 8BBE8D0DEBD3B8E29EAA12BB8F002E18AAFAD65B30A647AA8909E044EB68951C |
| backup/delivery-slice3-r2.md | 6040 | 6D5A4D3DE38811583C90A2001BFCCF02A4A1AC6E839FCA431580737B4586DE68 |
| backup/review-slice3-r2-role1.md | 5593 | D20C73F64F91274AD6BF5162355C977492D726A0CD3F5396A42065B60D4379FF |
