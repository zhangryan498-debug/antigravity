# WS3 §14 step 3, registration round 1 — Role 1 first-position review

## Conclusion

**REJECTED.** The raw `StartBoundary` fails the literal `T20:00:00Z` requirement in design r8 §7 line 513 and §10 F39. The registered instant and observed next run time match the intended schedule. Step 3 acceptance is blocked. Keep the task disabled and hold progression to step 4 pending resolution and review.

## Subject of review

Backend Lead · worker1 · `\OpenMausBot-MemoryBackup` · registration round 1.

## Review basis

`Get-FileHash -Algorithm SHA256` matched all three submitted pins.

| Input | Observed SHA-256 |
| --- | --- |
| [design-r8.md](../design-r8.md) | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` |
| [delivery-register-r1.md](delivery-register-r1.md) | `FEDE55A735AC559BD41FCE5873937610190DF10A3F2085E004720993D96ACF5C` |
| [OpenMausBot-MemoryBackup.xml](OpenMausBot-MemoryBackup.xml) | `BE312B1919069E0179567B9EAE389EF47875EBB38C5050E4FE591CA42082CCB4` |

Independent worker1 read-back at 2026-12-10 23:11 UTC used `Get-ScheduledTask`, `Get-ScheduledTaskInfo`, Task Scheduler COM, and `Export-ScheduledTask` in memory. The fresh parsed export matched the pinned XML.

| Check | Observed evidence |
| --- | --- |
| Count and state | Exactly one task matched `*MemoryBackup*` in name or task path. Name `OpenMausBot-MemoryBackup`, path `\`, PowerShell state `Disabled` and `Settings.Enabled=False`. COM state `1` with `Enabled=False`. |
| Principal | One principal. The PowerShell and XML SIDs matched the current Windows identity, the pinned XML, and the step 2 install receipt. PowerShell reported `Interactive` and `Limited`, XML reported `InteractiveToken`, and COM reported `LogonType=3` and `RunLevel=0`. |
| Action | One action in PowerShell and COM. Both reported executable `C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe` and arguments `-NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger scheduled`. Windows PowerShell `5.1.26100.10248` reported effective policy `Unrestricted`. |
| Trigger | One enabled daily trigger definition with `DaysInterval=1`. PowerShell, COM, and the fresh XML each returned `2026-12-10T13:00:00-07:00`. The ordinal `EndsWith('T20:00:00Z')` check failed in each view. |
| Schedule conversion | The receipt records registration input `2026-12-10T20:00:00Z`. Parsed independently as `DateTimeOffset`, the raw read-back equals that instant and converts to `2026-12-11T03:00:00+07:00` in Jakarta. `NextRunTime=2026-12-11T13:00:00-07:00` converts to `2026-12-12T03:00:00+07:00`. |
| Settings | `StartWhenAvailable=True`, `MultipleInstances=IgnoreNew` (COM `2`), and `ExecutionTimeLimit=PT30M`. |
| Never-run and custody | `LastTaskResult=267011 (0x00041303)` is the scheduler's never-run status. `LastRunTime=1999-11-30T00:00:00.0000000-07:00` and `NumberOfMissedRuns=0` match the receipt. `Get-ChildItem -Force` counted zero entries in `D:\omb-memory-backup\versions`, and `Test-Path` returned `False` for `D:\omb-memory-backup\runs.log`. |

All three installed scripts matched the approved SHA-256 values in the [step 2 install receipt](delivery-install-r1.md) and the current reviewed repository copies. The install receipt itself matched its submitted pin `C6003BBBECC8E58B22986129AC34D2F1C65A86B4B2D360DB426C79F51E3E5CBD`.

| File under `D:\omb-memory-backup\bin` | Observed SHA-256 |
| --- | --- |
| `Backup-BotMemory.ps1` | `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC` |
| `Restore-Drill.ps1` | `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C` |
| `WS3-Gates.ps1` | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |

The pre-registration count and exact registration input are historical evidence from the pinned receipt. This review read the post-registration state only. Dry runs, backup and restore execution, and the runtime portion of F39 are outside this review.

## Remediation items

1. [design-r8.md §7 line 513](../design-r8.md#L513) and [§10 F39 line 659](../design-r8.md#L659) — Submit a new pinned receipt showing that raw scheduler read-back passes the exact suffix check with the task still disabled, or obtain an explicit owner-approved design amendment through He covering both requirements. Under an amendment permitting offset-form read-back, retain the verbatim raw value, require an explicit offset or `Z`, verify that UTC conversion equals the approved setup boundary (`2026-12-10T20:00:00Z` for this registration), and verify that `NextRunTime` converts to 03:00 Jakarta. Repeat the read-only checks and submit the pinned design decision, receipt, and XML for a new Track A review round.
