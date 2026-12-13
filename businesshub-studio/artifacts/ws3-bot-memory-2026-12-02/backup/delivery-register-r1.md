# WS3 §14 step 3, round 1 registration receipt

On 2026-12-10 at 23:08 UTC, Windows Task Scheduler reported exactly one `*MemoryBackup*` task, `\OpenMausBot-MemoryBackup`. It was registered disabled and has never run. The trigger instant and recurrence match the design. Windows returned an offset timestamp, which fails the literal `Z` read-back requirement. Track A review is pending.

## Approved inputs and registration

- [Design r8](../design-r8.md#L492) SHA-256 `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94`. Section 14, line 795 authorizes registration in the disabled state at this step.
- [Step 2 install receipt](delivery-install-r1.md) SHA-256 `C6003BBBECC8E58B22986129AC34D2F1C65A86B4B2D360DB426C79F51E3E5CBD`. [Role 1 final confirmation](confirm-install-r1-role1.md) SHA-256 `DC4DE371012D4FB116C30BCEF0C2870BDF5CDECB5ACC73917EC107D070C29264`.
- Preflight found zero matching tasks in name or path, zero version entries, and no `runs.log`. The current Windows identity matched the approved install run account. The effective Windows PowerShell 5.1 policy was `Unrestricted`.
- Registration used `New-ScheduledTaskSettingsSet -Disable` before `Register-ScheduledTask`. The registration used neither `-Force` nor a password. The setup date was taken in UTC. The explicit boundary supplied was `2026-12-10T20:00:00Z`.

## Scheduler read-back against design r8

| Design line | Read-back |
| --- | --- |
| 494, 795 | One matching task, name `OpenMausBot-MemoryBackup`, path `\`, state `Disabled`, settings `Enabled=False`. |
| 495–497, 512–515 | One active daily trigger definition, interval `1`. PowerShell, Task Scheduler COM and exported XML all returned `2026-12-10T13:00:00-07:00`. That is `2026-12-10T20:00:00Z`, or December 11 at 03:00 Jakarta. The returned string fails the literal suffix check at line 513. The scheduler-reported next time, `2026-12-11T13:00:00-07:00`, converts to December 12 at 03:00 Jakarta. |
| 498, 505, 516 | `StartWhenAvailable=True`, `MultipleInstances=IgnoreNew`, `ExecutionTimeLimit=PT30M`. |
| 506, 516 | One principal, the install run-account SID. PowerShell returned `Interactive` and `Limited`. The XML records `InteractiveToken`, and Task Scheduler COM reported run level `0` (limited). |
| 507–508, 516 | One action. Executable `C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`. Arguments `-NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger scheduled`. |
| 509–510 | Zero matching tasks before registration. All three installed files matched their pinned approved sources before and after registration. |
| 517–518, 796–799 | Execution checks are outside step 3. This step did not enable or start the task or execute a backup, dry run, restore drill, or fixture. |

## Never-run and custody evidence

`Get-ScheduledTaskInfo` reported `LastTaskResult=267011 (0x00041303)`, `LastRunTime=1999-11-30T00:00:00.0000000-07:00`, and `NumberOfMissedRuns=0`. The result is the Windows [never-run status](https://learn.microsoft.com/en-us/windows/win32/taskschd/task-scheduler-error-and-success-constants). The raw fields are retained here. After registration, `D:\omb-memory-backup\versions` still contained zero entries and `D:\omb-memory-backup\runs.log` remained absent.

| Installed script | Verified SHA-256 |
| --- | --- |
| Backup-BotMemory.ps1 | `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC` |
| Restore-Drill.ps1 | `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C` |
| WS3-Gates.ps1 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |

The [exported task XML](OpenMausBot-MemoryBackup.xml) preserves Task Scheduler's output. Its SHA-256 is `BE312B1919069E0179567B9EAE389EF47875EBB38C5050E4FE591CA42082CCB4`. The work remains uncommitted on `ws3/slice4b-publication`.
