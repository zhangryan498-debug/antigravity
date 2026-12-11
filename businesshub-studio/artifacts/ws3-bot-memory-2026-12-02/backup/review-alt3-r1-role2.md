# WS3 Option C implementation alt3 — Role 2 cross-review, Round 2

## Conclusion

- **APPROVED** — Track A second-position Role 2 independent cross-review of WS3 Option C alt3 (synthetic approval-admission slice), **Round 2**, on exact [delivery-alt3-r1.md](delivery-alt3-r1.md) SHA-256 `FBDCD842CA3F172870A9F4227DA36250E2A153AA71B671302849366E71DE7F4E` (matching Role 1's Round 2 `APPROVED` section starting at line 85 of [review-alt3-r1-role1.md](review-alt3-r1-role1.md), SHA-256 `85F8F20F4E3A8C2C2A8601A580890CCCE108C324DE1B44E8785324D2F14A28C5`). Zero blocking remediation items.

## Subject of review

- Backend Lead · Track A second-position cross-review · WS3 Option C alt3 synthetic approval-admission slice (Round 2).
- Local Git branch `ws3/slice4b-publication` at `HEAD` `5aec9807c82cd0f7a8a75233091e959ab40afa84` (`git diff --stat` and `git diff --cached --stat` empty; WS3 source/fixture copies and receipts are uncommitted under `artifacts/ws3-bot-memory-2026-12-02/backup/`).
- Delivery receipt: [delivery-alt3-r1.md](delivery-alt3-r1.md) · Round 2 · `7554` bytes · SHA-256 `FBDCD842CA3F172870A9F4227DA36250E2A153AA71B671302849366E71DE7F4E` (independently recomputed; matches assignment and Role 1 Round 2).
- First-position review: [review-alt3-r1-role1.md](review-alt3-r1-role1.md) · `13169` bytes · SHA-256 `85F8F20F4E3A8C2C2A8601A580890CCCE108C324DE1B44E8785324D2F14A28C5` (Round 2 `APPROVED` begins at line 85; bytes `0..9760` (`9761` bytes) preceding Round 2 independently hash to `56ABD323EFB1A6BFCC722A69F1109E92C2EEEC49C24585DB1EB8F9497D658E5A`, matching the Round 1 rejection digest cited at `delivery-alt3-r1.md:16` and `review-alt3-r1-role1.md:98`).

## Review basis

### 1. Governing pins (6/6 + decoded K7 pin)

Independently recomputed with `Get-FileHash -Algorithm SHA256` relative to `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02\backup`:

| Path | Bytes | Recomputed SHA-256 | Status |
| --- | ---: | --- | --- |
| `../design-r8.md` | 126789 | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` | Match (`delivery-alt3-r1.md:7`, `review-alt3-r1-role1.md:106`) |
| `../design-r8-amendment-k7.md` | 2198 | `3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99` | Match (`delivery-alt3-r1.md:8`, `review-alt3-r1-role1.md:107`) |
| `design-r8-amendment-f39.md` | 1092 | `F965DA6AD3D80DCE8E347DB38ADDE64DA1F3285687F95EACF80E2D4C79AC29EE` | Match (`delivery-alt3-r1.md:9`, `review-alt3-r1-role1.md:108`) |
| `design-r8-amendment-s3c-draft.md` | 5977 | `C9E08DCADB4FB88FB7B5031C095FE88F47B91C2FB46EA917BB97831A7E76B982` | Match (`delivery-alt3-r1.md:10`, `review-alt3-r1-role1.md:109`) |
| `step4a-alt2-scriptgaps.md` | 10019 | `6F0A8C5296A7662335284D7DFC8FE41E34EEB3B9C11A0299D2958DB45844862E` | Match (`delivery-alt3-r1.md:11`, `review-alt3-r1-role1.md:110`) |
| `step4a-alt2-confirm-role1.md` | 3686 | `A39B5F2AE2C9B984202963503726561FB0B1E369028127BC82292E2136426F15` | Match (`delivery-alt3-r1.md:12`, `review-alt3-r1-role1.md:111`) |

- Decoded K7 pin check (`WS3-Gates.ps1:31` via Windows PowerShell `5.1.26100.10248` `Parser::ParseFile` `StringConstantExpressionAst`): decoded length `978` chars, `978` UTF-8 bytes, ordinal-equal (`StringComparison.Ordinal`) to `../design-r8-amendment-k7.md:14`, SHA-256 `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4` (matches `delivery-alt3-r1.md:8` and `review-alt3-r1-role1.md:113`).

### 2. Tested source and fixture pins (7/7 + PowerShell 5.1 AST)

All seven submitted files matched `delivery-alt3-r1.md:52-58` and `review-alt3-r1-role1.md:121-127` both before and after running the synthetic harnesses (`REPO_HASH_MISMATCHES=0`), with zero parser errors under Windows PowerShell `5.1.26100.10248`:

| File | Bytes | AST errors | Recomputed SHA-256 |
| --- | ---: | ---: | --- |
| `Backup-BotMemory.ps1` | 48054 | 0 | `3442C2767D04E67F40E203BC53DB3122A17895E067D9DC3E699A1977E6D8195B` |
| `Restore-Drill.ps1` | 33858 | 0 | `BD5278B77E2EF94DF2C489F6E775F42BCC2ADD5155D8724F5316CECFBC9E27C5` |
| `WS3-Gates.ps1` | 28908 | 0 | `8919FA993CEDA0222384C0BC5036EEA7AB738263E9317259308EF328C4A04453` |
| `tests/Backup-BotMemory.checks.ps1` | 57864 | 0 | `A5765E386A513D09FE4AA43CF2593658866C87227AB6B30052582C61CC8BA5E8` |
| `tests/Restore-Drill.checks.ps1` | 43953 | 0 | `4C5FB236A59059282C37E5503579F57242E8FAB05F934EA0323420076840BA4D` |
| `tests/Lease-Boundary.checks.ps1` | 4746 | 0 | `1A3E18E9A0296117BEAB9D745B2C23DA3A5E0C03895BCDE1589C3B7392288918` |
| `tests/WS3-Gates.checks.ps1` | 21004 | 0 | `709031629E46C93BF7BCF59D16019B51B38DE380FE16379E4BAEC722E89DB840` |

### 3. Synthetic-mapping and edge-case verification (`delivery-alt3-r1.md:24-31`)

1. **Shared approval snapshot reader (`WS3-Gates.ps1:199-269,273,312-349` <-> `tests/WS3-Gates.checks.ps1:279-359`):**
   - Verified fixed live path `C:\Program Files\OpenMausBot-WS3-Approval\approved-content-basis.json` (`:199`) and unset fail-closed `$ws3LiveApprovalSha256 = $null` (`:200`).
   - Verified `Read-Ws3ApprovalSnapshot`: strict 64 ASCII hex digest check, canonical fixed-volume path, exclusion of both `$SourceRoot` and `$BackupRoot`, `Test-Ws3DirectoryChain`, non-reparse `[IO.FileInfo]` leaf, `OpenApproval` via `CreateFileW` (`GenericRead`, `ShareRead`, `OpenExisting`, `OpenReparsePoint`), post-open `IsCurrentRegularFile` (volume + file index + non-directory/non-reparse), `HasCanonicalPath` (`GetFinalPathNameByHandleW` against `\\?\` prefix), post-open `Test-Ws3DirectoryChain`, default `:$DATA` stream check, single-read `MemoryStream` SHA-256, `$ObservedDigest` set only after structural/stream/read checks succeed, ordinal case-insensitive digest comparison, and generic `[IO.InvalidDataException]::new('Invalid approval snapshot.')` concealing approval contents/paths while forwarding `Ws3Counter` (`reparse`/`altStreams`).
   - Verified fixtures cover exact raw bytes with uppercase pin, whitespace mismatch (emitting observed digest), missing/malformed/short pins, missing/locked inputs, root exclusions, directory leaf, named-stream path and default leaf with ADS, reparse ancestor and leaf junctions, and deterministic post-preflight parent redirection pointing to identical pinned bytes (`Set-PSBreakpoint` on `Add-Ws3RestoreNativeSupport`, verifying `Fired=$true`, generic error, zero output, `$null` observed digest).
2. **Backup Phase R2 and exit codes (`Backup-BotMemory.ps1:143,519-588` <-> `tests/Backup-BotMemory.checks.ps1:397-451`):**
   - Verified `-FixtureApprovalSha256` is gated on `-FixtureRoot` (`:535`, exit `1` otherwise), fixture root is restricted to `LocalAppData\Temp\ws3-backup-fixture-[a-f0-9]{32}` on a fixed drive (`:548-551`), and the non-fixture branch binds `$ws3LiveApprovalPath` and `$ws3LiveApprovalSha256` (`:558-561`).
   - Verified `Read-Approvals([byte[]]$Bytes)` parses verified snapshot bytes under schema `1` (`:143-148`), R2 executes before W1 and source-body reads (`:571-588`), invalid authority/pin mismatch exits `8` with `admissionFailures++` and conditional `$result.approvalSha256` (`:576-584`), and missing approved name under valid authority preserves exit `2` (`:585-588`).
   - Verified fixtures check pinned dry-run match, raw-byte whitespace mismatch on both `manual` and `scheduled` triggers (exit `8`, observed digest, `sourceBodyOpens=0`, `logWritten=0`, `published=0`, unchanged backup snapshot), malformed pin (omitted digest, unchanged backup), missing name (exit `2`), invalid schema (exit `8`), and missing input (exit `8`, omitted digest, unchanged backup).
3. **Phase R drill path & W9 fixture binding (`Backup-BotMemory.ps1:465-480,504,808-825` <-> `tests/Backup-BotMemory.checks.ps1:726-744`):**
   - Verified `$drillScript = [IO.Path]::Combine($PSScriptRoot, 'Restore-Drill.ps1')` (`:504`) uses pure string composition and `Invoke-Ws3Drill` (`:465-480`) passes `FixtureRoot` and `FixtureApprovalSha256` only when `$hasFixture`.
   - Verified W9 breakpoint fixture mutates `approvals.json` to `'{}'` after R2 and asserts exit `9`, `admissionFailures=1`, `published=0`, `logWritten=1`, zero `restore-tests` entries, and exactly one appended `runs.log` row.
4. **Stdout & lease-gated P3 `approvalSha256` (`Backup-BotMemory.ps1:575-584,918-945` <-> `tests/Backup-BotMemory.checks.ps1:397-450,726-741`):**
   - Verified `$result.approvalSha256` is populated on readable R2 reads/mismatches and projected into `runs.log` via `foreach ($key in $result.Keys)` (`:936`) exclusively inside `if ($null -ne $runLease)` (`:918`).
   - Verified pre-lease mismatch outputs digest to stdout only, while W9 failure row matches stdout on `approvalSha256`, `runId`, `trigger`, and `exit=9`.
5. **Restore Phase V admission & single snapshot (`Restore-Drill.ps1:56,509-563` <-> `tests/Restore-Drill.checks.ps1:102-115,413-456,541-556`):**
   - Verified live branch refuses `-AcquireRunLock`, `-CreateRunLock`, and `-FixtureApprovalSha256` (`:528-530`) and wires `$ws3LiveApprovalPath` / `$ws3LiveApprovalSha256` (`:533-534`); shared `Add-Ws3RestoreNativeSupport` initializes before lock/path checks (`:536`); `Read-Ws3ApprovalSnapshot` + `Read-Approvals` run ahead of `Get-VersionLocation` (`:550-562`), setting `approvalInputInvalid=1` for `$ReadHistory`, preserving `reparse`/`altStreams` counters, recording `approvalSha256` when observed, and exiting `9` via `Stop-Drill admissionFailures`.
   - Verified fixtures cover fresh `-NoProfile` validate-only and scratch runs, mismatch and malformed pin in both modes with unchanged `claims.log` and zero `restore-tests` entries, missing/schema/ADS/reparse-junction refusals, and single-snapshot reuse across primary and fallback (`Get-VersionLocation` breakpoint mutating `approvals.json`, verifying 2 calls, exit `0`, `fallbackSupplied=1`, original digest).
6. **Shared native initializer & lease-boundary compatibility (`WS3-Gates.ps1:273+`, `Restore-Drill.ps1:526-547` <-> `tests/Lease-Boundary.checks.ps1:13-55`):**
   - Verified `Lease-Boundary.checks.ps1` supplies matching `-FixtureApprovalSha256`, passing Phase V approval admission so missing, foreign, and disposed lease cases exercise the lease checks in both validation and scratch modes (`exit=9`, `phase='V'`, `admissionFailures=0`, lock and journal bytes unchanged, zero `restore-tests` entries).

### 4. Test receipts and independent Windows PowerShell 5.1 execution

- Confirmed zero live-path/task/git references (`omb-memory-backup|Program Files|ScheduledTask|schtasks|git `) across all 4 test harnesses (`count=0` on each).
- Verified delivery table (`delivery-alt3-r1.md:37-42`) records 3x fresh runs each (`WS3-Gates` 279, `Backup-BotMemory` 267, `Restore-Drill` 407, `Lease-Boundary` 23; all exit `0`).
- **Independent Role 2 fresh runs (`powershell.exe -NoProfile -NonInteractive -File`, PS `5.1.26100.10248`):**
  - *Redirected-TEMP fail-closed check* (`TEMP=C:\Users\28030\.openmausbot\tmp\agy\ac0a3dfd6ddd`): `WS3-Gates.checks.ps1` passed (`279 assertions, exit 0`, `3366 ms`); `Backup-BotMemory.checks.ps1`, `Restore-Drill.checks.ps1`, and `Lease-Boundary.checks.ps1` all exited `1` at fixture-root validation (`LocalAppData\Temp` allowlist enforced), leaving `0` `ws3-*` temp directories (`REDIR_TEMP_WS3=0`).
  - *Isolated `LocalAppData\Temp` fresh runs* (`TEMP=TMP=C:\Users\28030\AppData\Local\Temp`, 1x each):
    - `tests/WS3-Gates.checks.ps1`: **exit 0** (`3406 ms`, `{"assertions":279,"status":"passed"}`)
    - `tests/Backup-BotMemory.checks.ps1`: **exit 0** (`70595 ms`, all cases passed through F40 W9 & F49 prune-block; zero failures)
    - `tests/Restore-Drill.checks.ps1`: **exit 0** (`21605 ms`, `{"assertions":407,"status":"passed"}`)
    - `tests/Lease-Boundary.checks.ps1`: **exit 0** (`1031 ms`, all cases passed through W9 foreign lease; zero failures)
    - Temp cleanliness: `LOCAL_NEW_TEMP=0`, `REDIR_TEMP_WS3=0` (note: three pre-existing `ws3-backup-fixture-*` folders dated `2026-12-10 13:55:57` existed before this review and were left untouched).

### 5. Read-only live read-back (before and after, zero mutation)

- Scheduled task: exactly 1 root `*MemoryBackup*` task (`\OpenMausBot-MemoryBackup`), `State=Disabled`, `Enabled=False`, `LastTaskResult=267011`, `UserId=28030`, `LogonType=Interactive`, `RunLevel=Limited`.
- Live backup storage (`D:\omb-memory-backup`): top-level items `bin, pending, restore-tests, versions`; forced count of `versions` = `0`; `runs.log` present = `False`.
- Live approval authority: `C:\Program Files\OpenMausBot-WS3-Approval` present = `False`; `C:\Program Files\OpenMausBot-WS3-Approval\approved-content-basis.json` present = `False`.
- Installed scripts under `D:\omb-memory-backup\bin` unchanged before and after (`INST_MISMATCH=0`):
  - `Backup-BotMemory.ps1`: `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC`
  - `Restore-Drill.ps1`: `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C`
  - `WS3-Gates.ps1`: `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7`
- Git repository (`D:\work\antigravity\businesshub-studio`): branch `ws3/slice4b-publication`, `HEAD=5aec9807c82cd0f7a8a75233091e959ab40afa84`, tracked `git diff` and `git diff --cached` empty.

## Verification limits and non-blocking observations

- **Deferred later slices (out of scope here):** internal W1 lock acquisition inside `Backup-BotMemory.ps1`, fresh live-branch startup simulation, full Phase R provider/.NET/native filesystem instrumentation, schema-3 manifest `approvalSha256` writer/reader provenance and pending-capture validation, and P2 authority-change fixture.
- **Activation gates (held):** Ryan's shared-`28030` risk decision, creation and review of the live approval file and pinned digest, script installation, and live runtime execution remain separate gates.
- **Host/run limits:** file-symlink approval leaf variant remains unverified on this host (privilege-dependent; junction leaf + post-preflight parent redirection verified); Role 2 executed 1x fresh run per harness (3x repeat table supplied by Backend Lead without separate transcript files); repository app/server build/lint/test suites were not run (no tracked repo code modified).
- **Non-blocking observations:**
  1. `WS3-Gates.ps1:245` inspects alternate streams via path (`Get-Item -LiteralPath $Path -Stream '*'`) while holding the `ShareRead` approval handle; in a future hardening pass, consider handle-bound stream inspection or re-verifying file identity after the stream check.
  2. `tests/Backup-BotMemory.checks.ps1`, `tests/Restore-Drill.checks.ps1`, and `tests/Lease-Boundary.checks.ps1` derive fixture roots via `[IO.Path]::GetTempPath()` whereas the scripts enforce `LocalAppData\Temp`, so redirected-TEMP shells fail closed unless `TEMP`/`TMP` points to `LocalAppData\Temp` (known from prior WS3 rounds).
  3. `review-alt3-r1-role1.md:54` (Round 1 historical section) cites `delivery-alt3-r1.md#L27`, which shifted to line 33 in Round 2 after the remediation block was inserted.

## Remediation items

None.
