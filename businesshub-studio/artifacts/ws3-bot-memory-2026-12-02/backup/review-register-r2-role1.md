# WS3 §14 step 3, registration round 2 — Role 1 first-position review

## Conclusion

**APPROVED.** The disabled registration of `\OpenMausBot-MemoryBackup` on worker1 meets the amended F39 registration criteria. Same-round Track A acceptance remains pending.

## Subject of review

Backend Lead · worker1 · WS3 §14 step 3 · [round 2 registration receipt](delivery-register-r2.md) · SHA-256 `FFFDB90EAAAB8326327901F6EED5D4EB47676F8306C36491E50E6C37313D3855`.

## Review basis

`Get-FileHash -Algorithm SHA256` matched all four submitted pins.

| Input | Observed SHA-256 |
| --- | --- |
| [Round 2 receipt](delivery-register-r2.md) | `FFFDB90EAAAB8326327901F6EED5D4EB47676F8306C36491E50E6C37313D3855` |
| [F39 amendment](design-r8-amendment-f39.md) | `F965DA6AD3D80DCE8E347DB38ADDE64DA1F3285687F95EACF80E2D4C79AC29EE` |
| [Round 2 task XML](register-r2-task.xml) | `BE312B1919069E0179567B9EAE389EF47875EBB38C5050E4FE591CA42082CCB4` |
| [Parent design r8](../design-r8.md) | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` |

The [round 1 rejection](review-register-r1-role1.md#L43) matched SHA-256 `A6E82C81FC23BC57986E645F2EC87A99BD0034982CD786FAEA3D0CED0FF2F2FE`. The original literal suffix requirement is in [design r8 §7](../design-r8.md#L513) and [§10 F39](../design-r8.md#L659). The [pinned round 2 receipt](delivery-register-r2.md#L9) records that Path 1 submitted `2026-12-10T20:00:00Z` as the sole XML change with the task still disabled. It records Windows returning the offset form after the update. The [amendment](design-r8-amendment-f39.md#L11) records He's conditional ruling in assignment `d11c4e1f-67a4-4b8d-878e-172ef566ba1e`. The Path 1 submission is historical evidence from the receipt. This review independently reproduced the offset read-back and verified the Path 2 criteria.

### Independent worker1 read-back

At `2026-12-10T23:19:28.4447618Z`, I queried `Get-ScheduledTask`, `Get-ScheduledTaskInfo`, Task Scheduler COM, and a fresh in-memory `Export-ScheduledTask`.

| View | Verbatim StartBoundary | Parsed UTC | Daily trigger |
| --- | --- | --- | --- |
| PowerShell | `2026-12-10T13:00:00-07:00` | `2026-12-10T20:00:00Z` | One `MSFT_TaskDailyTrigger`, `DaysInterval=1` |
| COM | `2026-12-10T13:00:00-07:00` | `2026-12-10T20:00:00Z` | One trigger of type `2`, `DaysInterval=1` |
| Fresh XML | `2026-12-10T13:00:00-07:00` | `2026-12-10T20:00:00Z` | One `CalendarTrigger` with `ScheduleByDay` and `DaysInterval=1` |

Each raw boundary carries the explicit `-07:00` offset. Independent `DateTimeOffset` parsing returned the exact approved UTC instant in all three views. PowerShell reported `NextRunTime=2026-12-11T13:00:00.0000000-07:00`. It converted to `2026-12-12T03:00:00.0000000+07:00` in Jakarta via Windows `SE Asia Standard Time`. COM returned the same local next run time and Jakarta conversion.

- **Count and state.** Exactly one task name or path matched `*MemoryBackup*`. The task was `\OpenMausBot-MemoryBackup`. PowerShell reported `Disabled` and `Settings.Enabled=False`. COM reported `State=1` and `Enabled=False`. Fresh XML contained `<Enabled>false</Enabled>`.
- **Never-run state.** PowerShell and COM reported `LastTaskResult=267011 (0x00041303)` and zero missed runs. PowerShell reported `LastRunTime=1999-11-30T00:00:00.0000000-07:00`.
- **Original configuration.** The fresh export matched the round 2 XML and live COM XML by ordinal text comparison. The [original round 1 XML](OpenMausBot-MemoryBackup.xml) independently matched the same SHA-256 and had identical text. The single principal resolved to the same SID in PowerShell, COM, XML, the original task, and the approved installer receipt. PowerShell reported `Interactive` and `Limited`. COM reported `LogonType=3` and `RunLevel=0`. Both live APIs showed `StartWhenAvailable=True`, `IgnoreNew` for multiple instances, and `PT30M`. The one action was `C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe` with arguments `-NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger scheduled`. The effective Windows PowerShell execution policy was `Unrestricted`.
- **Backup custody.** `Get-ChildItem -Force` found zero entries in `D:\omb-memory-backup\versions`. `Test-Path` returned `False` for `D:\omb-memory-backup\runs.log`.

Each installed script under `D:\omb-memory-backup\bin` matched the current reviewed repository copy and the approved pin in the [step 2 install receipt](delivery-install-r1.md). That receipt independently matched SHA-256 `C6003BBBECC8E58B22986129AC34D2F1C65A86B4B2D360DB426C79F51E3E5CBD`.

| Script | Observed SHA-256 |
| --- | --- |
| `Backup-BotMemory.ps1` | `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC` |
| `Restore-Drill.ps1` | `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C` |
| `WS3-Gates.ps1` | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |

This was a read-only review of the task and backup state. The dry runs, first backup, restore drill, runtime F39 checks, and enablement remain later steps in [§14](../design-r8.md#L796).

## Remediation items

None.
