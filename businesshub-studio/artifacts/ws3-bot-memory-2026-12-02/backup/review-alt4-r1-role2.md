# WS3 Option C Shared W1 Lock (4a-alt4, Round 1) — Role 2 Independent Cross-Review

## Conclusion
- **APPROVED** (0 blocking remediation items) — Track A second-position independent Role 2 cross-review of WS3 4a-alt4 Round 1 on `delivery-alt4-r1.md` SHA-256 `36804C0E8F72427A518011A9EA116A96DB740E61818AFEBDC1F0A00D87BB9591` (branch `ws3/slice4b-publication`, HEAD `5aec9807c82cd0f7a8a75233091e959ab40afa84`; sibling `review-alt4-r1-role1.md` verified by hash and kept unread for independent review).

## Subject of review
- **Submitter:** Backend Lead (Track A, WS3 4a-alt4 Round 1)
- **Delivery receipt:** `artifacts/ws3-bot-memory-2026-12-02/backup/delivery-alt4-r1.md` (`5,089` B, LF, no BOM, SHA-256 `36804C0E8F72427A518011A9EA116A96DB740E61818AFEBDC1F0A00D87BB9591`)
- **Sibling Role 1 receipt (hash-checked only, unread):** `artifacts/ws3-bot-memory-2026-12-02/backup/review-alt4-r1-role1.md` (`3,739` B, LF, no BOM, SHA-256 `6C79204EC9D00E60E7B6E6CBAC1A499C867163A2C1F8F42161ABB455003F416E`)
- **Implementation and new test files:**
  - `Backup-BotMemory.ps1` (`47,850` B, 0 AST errors, SHA-256 `E1378CE079D6EBED9A84369ECCB487B9E29AF109A34B4070E458B3FD95AAC5AB`)
  - `Restore-Drill.ps1` (`33,515` B, 0 AST errors, SHA-256 `5AE55528F680FC292DA96C9C5DB63F1C41FB396D1923884C586AA6C92634E49A`)
  - `WS3-Gates.ps1` (`30,693` B, 0 AST errors, SHA-256 `AC36A543FDEB9343DA088C414D7478A62106CAAF92EBC63B762FD59ABCAD4D49`)
  - `tests/Option-C-Startup.checks.ps1` (`13,803` B, 0 AST errors, SHA-256 `4EA45931A53146755ABA2E7F79B95FDAEC5CF3CEE7CBCD52DFD67270E7BCFE30`)

## Review basis

### 1. Recomputed SHA-256 pins (17/17 exact matches; 8/8 scripts 0 AST errors)

Environment: Windows PowerShell `5.1.26100.10248`. Every governing document, source script, test harness, delivery/review receipt, and live installed script under `D:\omb-memory-backup\bin` matched its recorded SHA-256:

| File | Bytes | AST errors | Recomputed SHA-256 | Match |
|---|---:|---|---|---|
| `../design-r8.md` | 126,789 | N/A | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` | Exact |
| `design-r8-amendment-f39.md` | 1,092 | N/A | `F965DA6AD3D80DCE8E347DB38ADDE64DA1F3285687F95EACF80E2D4C79AC29EE` | Exact |
| `design-r8-amendment-s3c-draft.md` | 5,977 | N/A | `C9E08DCADB4FB88FB7B5031C095FE88F47B91C2FB46EA917BB97831A7E76B982` | Exact |
| `delivery-alt3-r1.md` | 7,554 | N/A | `FBDCD842CA3F172870A9F4227DA36250E2A153AA71B671302849366E71DE7F4E` | Exact |
| `delivery-alt4-r1.md` | 5,089 | N/A | `36804C0E8F72427A518011A9EA116A96DB740E61818AFEBDC1F0A00D87BB9591` | Exact |
| `review-alt4-r1-role1.md` | 3,739 | N/A | `6C79204EC9D00E60E7B6E6CBAC1A499C867163A2C1F8F42161ABB455003F416E` | Exact |
| `Backup-BotMemory.ps1` | 47,850 | 0 | `E1378CE079D6EBED9A84369ECCB487B9E29AF109A34B4070E458B3FD95AAC5AB` | Exact |
| `Restore-Drill.ps1` | 33,515 | 0 | `5AE55528F680FC292DA96C9C5DB63F1C41FB396D1923884C586AA6C92634E49A` | Exact |
| `WS3-Gates.ps1` | 30,693 | 0 | `AC36A543FDEB9343DA088C414D7478A62106CAAF92EBC63B762FD59ABCAD4D49` | Exact |
| `tests/Option-C-Startup.checks.ps1` | 13,803 | 0 | `4EA45931A53146755ABA2E7F79B95FDAEC5CF3CEE7CBCD52DFD67270E7BCFE30` | Exact |
| `tests/Backup-BotMemory.checks.ps1` | 57,864 | 0 | `A5765E386A513D09FE4AA43CF2593658866C87227AB6B30052582C61CC8BA5E8` | Exact |
| `tests/Restore-Drill.checks.ps1` | 43,953 | 0 | `4C5FB236A59059282C37E5503579F57242E8FAB05F934EA0323420076840BA4D` | Exact |
| `tests/Lease-Boundary.checks.ps1` | 4,746 | 0 | `1A3E18E9A0296117BEAB9D745B2C23DA3A5E0C03895BCDE1589C3B7392288918` | Exact |
| `tests/WS3-Gates.checks.ps1` | 21,004 | 0 | `709031629E46C93BF7BCF59D16019B51B38DE380FE16379E4BAEC722E89DB840` | Exact |
| `D:\omb-memory-backup\bin\Backup-BotMemory.ps1` | 47,358 | N/A | `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC` | Exact |
| `D:\omb-memory-backup\bin\Restore-Drill.ps1` | 39,796 | N/A | `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C` | Exact |
| `D:\omb-memory-backup\bin\WS3-Gates.ps1` | 17,330 | N/A | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` | Exact |

### 2. Shared W1 lock, ownership, and common native startup

- **Shared lock routine (`WS3-Gates.ps1:273-314`, `:316-435`):**
  - `Open-Ws3RunLockLease` initializes `Ws3RestoreNative` via `Add-Ws3RestoreNativeSupport`, builds `[IO.Path]::Combine($root.FullName, 'run.lock')`, runs pre-open `Assert-Ws3RunLockPath $root $path -AllowMissing:$Create` (volume-to-root reparse chain via `Test-Ws3DirectoryChain`, root directory ADS check via `FindFirstStreamW` EOF-38 fail-closed `DirectoryHasNoDataStreams`, and when present or `-AllowMissing:$false`, non-reparse `FileInfo` with sole `:$DATA` stream).
  - `[Ws3RestoreNative+RunLockLease]::Open($path, $Create.IsPresent)` opens `run.lock` with `FileAccess.ReadWrite` and `FileShare.None` (`OpenOrCreate` when `-Create`, `Open` otherwise).
  - Post-open validation (`WS3-Gates.ps1:302-313`) verifies `$lease.IsCurrent($path)` (open handle, ordinal case-insensitive `stream.Name`, `IsCurrentRegularFile` via `CreateFileW(OpenReparsePoint)` + `GetFileInformationByHandle` volume/index/attributes, and `HasCanonicalPath` via `GetFinalPathNameByHandleW` against `\\?\` + path) and re-runs `Assert-Ws3RunLockPath $root $path` without `-AllowMissing`. Any post-open exception disposes `$lease` before rethrowing.
- **Backup W1 acquisition and ownership through P3 (`Backup-BotMemory.ps1:598-606`, `:473`, `:823`, `:892`, `:914-946`):**
  - Backup enters Phase `W` / step `W1` only after `R2` and `R3` succeed (never in `-DryRun` or `-NamesOnly`).
  - Line `602` calls `Open-Ws3RunLockLease -BackupRoot $backup -Create` directly instead of invoking `Restore-Drill.ps1` at W1. Structure rejections (`$_.Exception.Data['Ws3Counter']` present) map to `Stop-Backup 8`; other lock-open failures (e.g., contention or absent root) map to `Stop-Backup 4`, both with `published=0`, `logWritten=0`, `logMissing=1`.
  - Backup passes `$runLease` into in-process `Restore-Drill.ps1` calls (W5/W6, W9, P2), re-verifies `$runLease.IsCurrent($lockPath)` before W10 publish (`:823`) and before each P2 prune (`:892`), writes the P3 `runs.log` row while still holding `$runLease` (`:914-941`), and disposes `$runLease` in the inner `finally` (`:945`).
  - Active P3 lease exclusivity against competing processes is exercised by `Backup-BotMemory.checks.ps1:118-162` (breakpoint at `Write-Output` overlaps separate `manual` and `scheduled` child processes, both exiting `4` at `W1`, followed by post-return exclusive reopen and `Restore-Drill.ps1 -AcquireRunLock` open).
- **Restore common native startup, live switch refusal, and standalone lock (`Restore-Drill.ps1:498-570`, `:676-678`):**
  - Without `-FixtureRoot`, lines `514-516` refuse `-AcquireRunLock`, `-CreateRunLock`, and `-FixtureApprovalSha256` with `Stop-Drill offAllowlist` (exit `9`, `phase='V'`, `offAllowlist=1`) before `Add-Ws3RestoreNativeSupport`, approval reads, or any backup-data access.
  - Line `522` calls `Add-Ws3RestoreNativeSupport` in common startup immediately after the input-mode branch and before `Assert-Directory $fixture $fixture` (`:523`), fixture `-AcquireRunLock` (`:532`), Phase V approval validation (`:537`), and standalone existing-lock opening (`:569`).
  - Standalone non-`-ValidateOnly` scratch restore calls `Open-Ws3RunLockLease -BackupRoot $backup` (without `-Create`) only after Phase V approval validation (`:536-546`) and version-path checks (`:548-562`), and disposes `$lock` in `finally` (`:677`).
  - Public command-line arguments and schema-3 manifest format are unchanged in this slice (manifest `approvalSha256` remains for a subsequent slice per `delivery-alt3-r1.md` and `delivery-alt4-r1.md`).

### 3. Fresh startup, Phase R instrumentation, and negative controls (`tests/Option-C-Startup.checks.ps1`)

- **Fresh startup (`:94-95`, `:161-165`):** Every case launches a fresh `powershell.exe -NoProfile -NonInteractive -File` child process and asserts PS `5.1` with both `Ws3RestoreNative` and `Ws3BackupNative` initially absent before running the simulated live-branch scripts copied into a synthetic `backup\bin`.
- **Phase R instrumentation (`:10-81`, `:110-127`, `:184-196`):**
  - Substitutes synthetic source/backup roots, approval path, and pin in temporary copies of `Backup-BotMemory.ps1`, `Restore-Drill.ps1`, and `WS3-Gates.ps1` (`Set-FixtureLiteral` asserts single exact match for each substitution).
  - `Add-PathTrace` parses each copy with the PowerShell AST and wraps dot/call script invocations (`script`), filesystem cmdlets (`Get-Item`, `Get-ChildItem`, `Test-Path`, `Resolve-Path`, `Get-Content`, `Get-FileHash`, `Set-Content`, `Add-Content`, `Out-File`, `New-Item`, `Remove-Item`, `Copy-Item`, `Move-Item`), `[IO.(File|Directory|FileStream|DriveInfo)]` static methods (including `Move`/`Copy`/`Replace` second argument), `[Ws3*]` native path methods (`DirectoryHasNoDataStreams`, `OpenApproval`, `IsCurrentRegularFile`, `HasCanonicalPath`, `CreateNewDirectory`, `Open`), `FileSystemInfo` instance methods (`GetFileSystemInfos`, `GetFiles`, `GetDirectories`, `Enumerate*`, `Refresh`, `Delete`, `Create`, `Open*`, `MoveTo`, `CopyTo`), and metadata properties (`Exists`, `Attributes`, `LastWriteTimeUtc`, `Length`).
  - Static-call audit across all three scripts confirmed all filesystem-touching static APIs (`[IO.Directory]::*`, `[IO.File]::*`, `[IO.FileStream]::new`, `[IO.DriveInfo]::new`, `[Ws3BackupNative]::DirectoryHasNoDataStreams`, `[Ws3RestoreNative]::*`, `[Ws3RestoreNative+RunLockLease]::Open`) are covered; independent sample transformations verified `[IO.FileInfo]::new($lock).Exists`, `[IO.FileStream]::new(...)`, `[Ws3RestoreNative+RunLockLease]::Open(...)`, and `Get-Item -LiteralPath $lock -Force` all wrap cleanly.
  - During Backup Phase `R`, `$trace` must match exactly `launch|<backup>\bin\Backup-BotMemory.ps1,script|<backup>\bin\WS3-Gates.ps1`; any third path or backup-data probe aborts the child with exit `17`. During `refuse-acquire` and `refuse-create` Phase `V`, `$trace` must match exactly `script|<backup>\bin\WS3-Gates.ps1`.
- **Cases and negative controls (`:198-228`):** Covers `names` (F20), `dry` (F22), `manual`, `scheduled`, `restore` (standalone existing-lock scratch restore + post-return exclusive lock reopen), `refuse-acquire`, `refuse-create`, `mismatch-manual` and `mismatch-scheduled` (exit `8` at `R2`, observed digest on stdout, `sourceBodyOpens=0`, `published=0`, `logWritten=0`, prior `runs.log` SHA-256 unchanged), plus 3 negative controls (`probe-provider` via `Test-Path`, `probe-dotnet` via `[IO.File]::Exists`, `probe-native` via `[Ws3BackupNative]::DirectoryHasNoDataStreams`) injected before `$inventory = Get-Inventory`, each confirming `exitCode=17`, `backupExit=0`, and exact `forbidden` entry `<op>|<lock>` (44 assertions total by hand count and live execution).

### 4. Re-executed 3-run verification counts and synthetic adversarial probes

All 5 harnesses were independently re-executed 3 times each in fresh `powershell.exe -NoProfile -NonInteractive -File` processes (PS `5.1.26100.10248`):

| Harness | Env note | Run 1 | Run 2 | Run 3 | Matches delivery |
|---|---|---|---|---|---|
| `tests/WS3-Gates.checks.ps1` | default shell | 279 assertions, exit 0 (3.37s) | 279 assertions, exit 0 (3.28s) | 279 assertions, exit 0 (3.38s) | Exact |
| `tests/Option-C-Startup.checks.ps1` | default shell | 44 assertions, exit 0 (21.09s) | 44 assertions, exit 0 (21.00s) | 44 assertions, exit 0 (21.10s) | Exact |
| `tests/Lease-Boundary.checks.ps1` | `TEMP=LocalAppData\Temp` | 23 passed, exit 0 (1.09s) | 23 passed, exit 0 (1.05s) | 23 passed, exit 0 (1.05s) | Exact |
| `tests/Restore-Drill.checks.ps1` | `TEMP=LocalAppData\Temp` | 407 assertions, exit 0 (21.40s) | 407 assertions, exit 0 (21.37s) | 407 assertions, exit 0 (21.32s) | Exact |
| `tests/Backup-BotMemory.checks.ps1` | `TEMP=LocalAppData\Temp` | 106 label lines (267 assertions), exit 0 (69.81s) | 106 label lines, exit 0 (69.46s) | 106 label lines, exit 0 (69.43s) | Exact |

- **Temp hygiene:** Zero new `ws3-*` temporary directories left under `LocalAppData\Temp` after all runs.
- **Additional synthetic adversarial probes (isolated `LocalAppData\Temp\ws3-backup-fixture-*`, removed after run):**
  - `run.lock` as live directory junction -> Backup `W1` exit `8`, `published=0`, `logWritten=0`, `logMissing=1`.
  - `run.lock` as dangling directory junction (`Test-Path=True`) -> Backup `W1` exit `8`, `published=0`, `logWritten=0`, `logMissing=1`.
  - `run.lock` as hidden regular file with ADS (`Test-Path=True`) -> Backup `W1` exit `8`, `published=0`, `logWritten=0`, `logMissing=1`.
  - `run.lock` as hidden directory -> Backup `W1` exit `8`, `published=0`, `logWritten=0`, `logMissing=1`.
  - Backup root with directory ADS -> Backup `W1` exit `8`, `published=0`, `logWritten=0`, `logMissing=1`.
  - Backup root absent -> Backup `W1` exit `4`, `published=0`, `logWritten=0`, `logMissing=1`.
  - Concurrent exclusive `run.lock` holder -> Backup `W1` exit `4`, `published=0`, `logWritten=0`, `logMissing=1`.
  - Live-mode `Backup-BotMemory.ps1 -DryRun` (unset live pin) -> `R2` exit `8`, `admissionFailures=1`, `sourceBodyOpens=0`, `logWritten=0`.
  - Live-mode `Restore-Drill.ps1` with `-AcquireRunLock`, `-CreateRunLock`, and both -> `V` exit `9`, `offAllowlist=1`, `admissionFailures=0`.
  - `Open-Ws3RunLockLease` direct lifecycle: `IsOpen=True`, `IsCurrent(lock)=True`, `IsCurrent(other)=False`, competing exclusive open throws `IOException`, post-`Dispose()` `IsOpen=False`, `IsCurrent=False`, competing exclusive reopen succeeds; non-`-Create` on missing `run.lock` throws `ItemNotFoundException` without creating `run.lock`.

### 5. Live read-back and Git invariants

- **Scheduled task `\OpenMausBot-MemoryBackup`:** 1 matching task; `State=Disabled`, `Enabled=False`, `LastTaskResult=267011`, `UserId=28030`, `LogonType=Interactive`, `RunLevel=Limited`.
- **Live filesystem (`D:\omb-memory-backup`) and approval path:** `versions=0`, `pending=0`, `restore-tests=0`; `runs.log`, `claims.log`, and `run.lock` absent; `C:\Program Files\OpenMausBot-WS3-Approval` and `approved-content-basis.json` absent; installed `bin\` hashes unchanged (table above).
- **Git state:** Branch `ws3/slice4b-publication`, `HEAD` `5aec9807c82cd0f7a8a75233091e959ab40afa84`, zero tracked diffs, zero commits or pushes, all refs and PRs untouched.

### 6. Non-blocking observations and unverified items

- **Non-blocking (shell temp-dir isolation):** In shells that redirect `$env:TEMP` away from `LocalApplicationData\Temp`, the unchanged `Lease-Boundary`, `Restore-Drill`, and `Backup-BotMemory` harnesses use `[IO.Path]::GetTempPath()` and intentionally fail closed (`offAllowlist` / `R0 exit 1`) until process-local `TEMP`/`TMP` points to `LocalApplicationData\Temp` (already noted in prior slices; `Option-C-Startup.checks.ps1:83` uses `LocalApplicationData\Temp` directly).
- **Non-blocking (coverage nuance):** `Option-C-Startup.checks.ps1` checks post-disposal lock reopening for `manual` and `scheduled`, while active mid-run P3 overlap contention via `Set-PSBreakpoint` (`Backup-BotMemory.checks.ps1:118-162`) exercises the `manual` outer trigger against both `manual` and `scheduled` contenders; both paths share the exact same `Open-Ws3RunLockLease` / `finally` disposal code in `Backup-BotMemory.ps1:602,945`.
- **Unverified / out of scope:**
  - Real file-symlink rejection on `run.lock` and approval input (requires administrator privilege on worker1).
  - Kernel/ETW-level Phase R I/O trace (script-level AST call-site tracing only, as documented in `delivery-alt4-r1.md:20`).
  - Manifest `approvalSha256` field and post-R2 P2 approval mutation fixture (deferred to subsequent Option C slice).
  - Live activation, approval file creation/pin assignment, Ryan's risk decision, and repository Node/Vite/Vitest build/lint/test suites.

## Remediation items
- none
