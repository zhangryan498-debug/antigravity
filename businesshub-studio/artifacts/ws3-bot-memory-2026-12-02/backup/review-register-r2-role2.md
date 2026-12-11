# WS3 §14 step 3, registration round 2 — Role 2 second-position cross-review

## Conclusion

- **APPROVED** — Track A second-position cross-review verdict on WS3 §14 step 3, registration round 2 (`\OpenMausBot-MemoryBackup` on `worker1`), covering pinned receipt `delivery-register-r2.md` (`FFFDB90EAAAB8326327901F6EED5D4EB47676F8306C36491E50E6C37313D3855`) with `0` remediation items. Same-round Track A acceptance remains pending Role 1 confirmation on this revision.

## Subject of review

- Backend Lead · `worker1` · `ws3/slice4b-publication` (`HEAD=5aec9807c82cd0f7a8a75233091e959ab40afa84`, uncommitted artifacts) · `artifacts\ws3-bot-memory-2026-12-02\backup\delivery-register-r2.md` (SHA-256 `FFFDB90EAAAB8326327901F6EED5D4EB47676F8306C36491E50E6C37313D3855`) · live disabled Windows Scheduled Task `\OpenMausBot-MemoryBackup`.

## Review basis

### 1. SHA-256 pin verification

Read-only `Get-FileHash -Algorithm SHA256` on `worker1` verified all five briefed pins and all five supporting cross-reference files (`10/10` exact matches):

| File | Size / Format | Observed SHA-256 | Pin status |
| --- | --- | --- | --- |
| [delivery-register-r2.md](delivery-register-r2.md) | 3,494 B · UTF-8 no-BOM · LF (34 L) | `FFFDB90EAAAB8326327901F6EED5D4EB47676F8306C36491E50E6C37313D3855` | Match |
| [review-register-r2-role1.md](review-register-r2-role1.md) | 5,132 B · UTF-8 no-BOM · LF (54 L) | `648A2DD49B3CDE8DDA35F3D84A6E6FB3998E8DEDA9397F2623A18741AF958EDB` | Match |
| [design-r8-amendment-f39.md](design-r8-amendment-f39.md) | 1,092 B · UTF-8 no-BOM · LF (11 L) | `F965DA6AD3D80DCE8E347DB38ADDE64DA1F3285687F95EACF80E2D4C79AC29EE` | Match |
| [register-r2-task.xml](register-r2-task.xml) | 3,096 B · UTF-16LE-BOM · CRLF (41 L) | `BE312B1919069E0179567B9EAE389EF47875EBB38C5050E4FE591CA42082CCB4` | Match |
| [../design-r8.md](../design-r8.md) | 126,789 B · UTF-8 no-BOM · LF (884 L) | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` | Match |
| [review-register-r1-role1.md](review-register-r1-role1.md) | 4,703 B · ref in receipt :7 | `A6E82C81FC23BC57986E645F2EC87A99BD0034982CD786FAEA3D0CED0FF2F2FE` | Match |
| [OpenMausBot-MemoryBackup.xml](OpenMausBot-MemoryBackup.xml) | 3,096 B · round 1 export | `BE312B1919069E0179567B9EAE389EF47875EBB38C5050E4FE591CA42082CCB4` | Match (byte-identical to r2 XML) |
| [delivery-register-r1.md](delivery-register-r1.md) | 3,855 B · round 1 receipt | `FEDE55A735AC559BD41FCE5873937610190DF10A3F2085E004720993D96ACF5C` | Match |
| [delivery-install-r1.md](delivery-install-r1.md) | 3,060 B · step 2 install receipt | `C6003BBBECC8E58B22986129AC34D2F1C65A86B4B2D360DB426C79F51E3E5CBD` | Match |
| [confirm-install-r1-role1.md](confirm-install-r1-role1.md) | 1,890 B · step 2 confirmation | `DC4DE371012D4FB116C30BCEF0C2870BDF5CDECB5ACC73917EC107D070C29264` | Match |

Role 1's first-position review ([review-register-r2-role1.md](review-register-r2-role1.md#L5), `:9`, `:17`, `:53`) records `APPROVED` with `None.` remediation items on the exact same receipt SHA-256 `FFFDB90EAAAB8326327901F6EED5D4EB47676F8306C36491E50E6C37313D3855`, amendment `F965DA6A…`, XML `BE312B19…`, and parent design `5BACE424…`.

### 2. Cross-check of Path 1 literal-Z submission and rewrite against F39 amendment

- [design-r8-amendment-f39.md](design-r8-amendment-f39.md#L3-L11) documents He's 2026-12-10 ruling (`d11c4e1f-67a4-4b8d-878e-172ef566ba1e`) amending [design-r8.md §7 line 513](../design-r8.md#L513) and [§10 F39 line 659](../design-r8.md#L659) for registration read-back, conditioned on first submitting literal `Z` and observing Windows rewrite it in a raw read-back view (`:11`).
- [delivery-register-r2.md](delivery-register-r2.md#L9-L19) records Path 1: exporting the live XML matching round 1 pin `BE312B19…`, replacing only `<StartBoundary>` with `2026-12-10T20:00:00Z`, confirming reverse replacement reproduced the original XML verbatim, updating `\OpenMausBot-MemoryBackup` in place with `Register-ScheduledTask -Xml … -Force` without a password while keeping `<Enabled>false</Enabled>` and all other elements unchanged, and observing all three raw read-back views return `2026-12-10T13:00:00-07:00` (failing the pre-amendment ordinal `T20:00:00Z` suffix check), activating Path 2.
- Read-only in-memory verification on `register-r2-task.xml` confirmed exactly one `<StartBoundary>2026-12-10T13:00:00-07:00</StartBoundary>` occurrence (`occOffset=1`), single-occurrence replacement to `2026-12-10T20:00:00Z` (`occZ=1`) yields valid Task XML with `<Enabled>false</Enabled>`, and reversing restores the exact original string (`reverseExact=True`).
- Boundary/DST check: in Windows Task Scheduler v1.3 XML, an explicit UTC offset (`-07:00` or `Z`, unlike floating local timestamps) enables timezone synchronization anchored to the UTC instant (`2026-12-10T20:00:00Z`), so the schedule stays pinned to `03:00` Asia/Jakarta year-round even across `Mountain Standard Time` (`UTC-07:00` / `MDT UTC-06:00`) DST transitions. Requirement 1 of the amendment (`explicit offset or Z`) is functionally sound against DST drift.

### 3. Independent read-only Task Scheduler verification on worker1

Executed read-only on `worker1` at `2026-12-10T23:23:34Z` (`2026-12-10T16:23:34-07:00`, Windows PowerShell `5.1.26100.10248`, effective execution policy `Unrestricted`, local TZ `Mountain Standard Time` `UTC-07:00`, target TZ `SE Asia Standard Time` `UTC+07:00`).

#### Task inventory (PowerShell & COM recursive)

- PowerShell `Get-ScheduledTask` matching `*MemoryBackup*` (name or path): **`1`** (`TaskPath='\'`, `TaskName='OpenMausBot-MemoryBackup'`, `URI='\OpenMausBot-MemoryBackup'`, `State='Disabled'`). Broad scan for `OpenMaus|WS3|MemoryBackup` returned only unrelated existing tasks `\OpenMausBot Server Ensure` and `\OpenMausBot Watchdog` plus `\OpenMausBot-MemoryBackup`.
- COM `Schedule.Service` recursive scan from `\` matching `MemoryBackup`: **`1`** (`Path='\OpenMausBot-MemoryBackup'`, `Name='OpenMausBot-MemoryBackup'`, `State='1'`, `Enabled='False'`).

#### Raw `StartBoundary` across all three views and `NextRunTime` conversion

| View | Verbatim raw `StartBoundary` | Explicit offset / `Z` | Parsed UTC (`DateTimeOffset`) | Ordinal `T20:00:00Z` | Trigger definition |
| --- | --- | --- | --- | --- | --- |
| PowerShell (`Get-ScheduledTask`) | `2026-12-10T13:00:00-07:00` | Yes (`-07:00`) | `2026-12-10T20:00:00Z` | Fail | 1 × `MSFT_TaskDailyTrigger`, `Enabled=True`, `DaysInterval=1`, no repetition/end/delay |
| Task Scheduler COM (`Schedule.Service`) | `2026-12-10T13:00:00-07:00` | Yes (`-07:00`) | `2026-12-10T20:00:00Z` | Fail | 1 × `Type=2` (Daily), `Enabled=True`, `DaysInterval=1` |
| Fresh XML (`Export-ScheduledTask`, COM `.Xml`, `schtasks /Query /XML`) | `2026-12-10T13:00:00-07:00` | Yes (`-07:00`) | `2026-12-10T20:00:00Z` | Fail | 1 × `<CalendarTrigger>` + `<ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay>` |

- **`NextRunTime` (PowerShell `Get-ScheduledTaskInfo` & COM):** `2026-12-11T13:00:00.0000000-07:00` (COM local `2026-12-11T13:00:00.0000000`) → UTC `2026-12-11T20:00:00Z` → Asia/Jakarta (`SE Asia Standard Time`) **`2026-12-12T03:00:00.0000000+07:00`** (`03:00` exact). All three criteria in [design-r8-amendment-f39.md](design-r8-amendment-f39.md#L5-L7) pass.

#### State, never-run evidence, and unchanged original configuration

- **Disabled state:** PowerShell `State='Disabled'`, `Settings.Enabled='False'`; COM `State='1'` (`TASK_STATE_DISABLED`), `Enabled='False'`, `Definition.Settings.Enabled='False'`; fresh XML `<Enabled>false</Enabled>`.
- **Never-run evidence:** PowerShell and COM both reported `LastTaskResult='267011' (0x00041303)` (`SCHED_S_TASK_HAS_NOT_RUN`), `NumberOfMissedRuns='0'`, `LastRunTime='1999-11-30T00:00:00.0000000-07:00'` (COM `1999-11-30T00:00:00.0000000`).
- **XML identity vs round 1 & round 2 pins:** Fresh `Export-ScheduledTask` (`1,547` chars, UTF-16LE-BOM `3,096` B, SHA-256 `BE312B1919069E0179567B9EAE389EF47875EBB38C5050E4FE591CA42082CCB4`) === live COM `$task.Xml` === [register-r2-task.xml](register-r2-task.xml) === round 1 [OpenMausBot-MemoryBackup.xml](OpenMausBot-MemoryBackup.xml) (`ExpXml==ComXml: True`, `ExpXml==DiskText: True`, `ComXml==DiskText: True`).
- **Principal (`design-r8.md:506`):** 1 principal, `Id='Author'`, XML `<UserId>S-1-5-21-3904220100-1615774556-1724158737-1001</UserId>` matching `whoami /user` (`文和\28030`), PowerShell `UserId='28030'`, `LogonType='Interactive'` (COM `3`, XML `InteractiveToken`), `RunLevel='Limited'` (COM `0`, XML `<RunLevel>` omitted = LeastPrivilege). No stored password, no S4U, no elevation.
- **Action (`design-r8.md:507-508`):** 1 `Exec` action, `Execute='C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'`, `Arguments='-NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger scheduled'`, `WorkingDir=''`. Effective execution policy is `Unrestricted`, so omitting `-ExecutionPolicy` conforms to `:508`. `Backup-BotMemory.ps1:527-532` accepts `-Trigger scheduled` (`-cnotin 'manual', 'scheduled'`).
- **Settings (`design-r8.md:505,516`):** `StartWhenAvailable='True'`, `MultipleInstances='IgnoreNew'` (COM `2`), `ExecutionTimeLimit='PT30M'`, `DisallowStartIfOnBatteries='True'`, `StopIfGoingOnBatteries='True'`, `Hidden='False'`, `WakeToRun='False'`.

### 4. Backup custody, `bin\` pins, hygiene, and git state

- `D:\omb-memory-backup` recursive inventory (`Get-ChildItem -Recurse -Force`): exact `7` children (`bin`, `pending`, `restore-tests`, `versions`, and the `3` scripts under `bin`), `0` reparse points, `0` extra NTFS alternate data streams.
- ACL spot check unchanged from step 2: root protected (`AreAccessRulesProtected=True`, owner `文和\28030`, single explicit `FullControl` ACE); all `7` descendants owner `文和\28030`, `Protected=False`, `ExplicitRules=0` (inherited-only).
- `versions` entry count: **`0`** (`pending` and `restore-tests` also `0`).
- `runs.log`: **absent** (`Test-Path D:\omb-memory-backup\runs.log` = `False`, `Test-Path D:\omb-memory-backup\logs\runs.log` = `False`, recursive `runs.log` count = `0`).
- Three installed `bin\` script SHA-256 hashes match both reviewed repository sources and step 2 install receipt (`delivery-install-r1.md`):

| Installed script under `D:\omb-memory-backup\bin` | Size | Observed SHA-256 | Matches source & step 2 pin |
| --- | --- | --- | --- |
| `Backup-BotMemory.ps1` | 47,358 B | `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC` | Match |
| `Restore-Drill.ps1` | 39,796 B | `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C` | Match |
| `WS3-Gates.ps1` | 17,330 B | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` | Match |

- Secret/credential/tunnel/endpoint scan on `delivery-register-r2.md`, `design-r8-amendment-f39.md`, and `register-r2-task.xml`: `0` hits across all three files.
- Git custody in `D:\work\antigravity\businesshub-studio`: branch `ws3/slice4b-publication` at `5aec9807c82cd0f7a8a75233091e959ab40afa84`; `git diff` (`0` B) and `git diff --cached` (`0` B) clean; zero tracked modifications; no task or backup script was altered or executed.

### 5. Non-blocking notes and unverified boundaries

- **Historical evidence not directly re-executed (read-only audit):** round 1 pre-registration zero-task state, Path 1 transient `Register-ScheduledTask -Xml … -Force` execution, and He's raw assignment text `d11c4e1f-67a4-4b8d-878e-172ef566ba1e` outside this thread (evidenced via pinned `design-r8-amendment-f39.md` and `delivery-register-r2.md`).
- **Out-of-scope later §14 steps (not verified here):** §14 step 4 live source inspection / approval input / `-DryRun -NamesOnly` (`F20`) / `-DryRun` (`F22`), step 5 first manual backup, step 6 standalone §9 drill and §10 fixtures (`F1`–`F55`, including the runtime portion of `F39`), and step 7 task enablement & post-enablement read-back. Note for step 7 planning: Windows Task Scheduler will continue returning the explicit `-07:00` offset after enablement, so confirm before step 7 whether `design-r8-amendment-f39.md` also governs step 7 post-enablement read-back.
- Repository app/server tests, build, and lint were not run because this review covers uncommitted WS3 backup artifacts and read-only OS task state only.

## Remediation items

None.
