# WS3 §14 step 3, round 2 registration receipt

Verified on worker1 at `2026-12-10T23:16:46.8196915Z`. Exactly one task matched `*MemoryBackup*` by name or path. Task Scheduler reports `\OpenMausBot-MemoryBackup` as disabled and never run. Registration read-back meets He's amended F39 criteria. Track A review is pending.

## Round 1 remediation

The [Role 1 round 1 rejection](review-register-r1-role1.md), SHA-256 `A6E82C81FC23BC57986E645F2EC87A99BD0034982CD786FAEA3D0CED0FF2F2FE`, identified the literal `T20:00:00Z` suffix in design r8 §7 line 513 and §10 F39 line 659.

Path 1 exported the live task XML and confirmed it matched the round 1 pin. The registration input replaced only the single `<StartBoundary>` value with `2026-12-10T20:00:00Z`. Reversing the replacement recovered the original XML string exactly. The input kept `<Enabled>false</Enabled>`, the same interactive principal and limited run level, and every other character. `Register-ScheduledTask -Xml … -Force` updated the same root task without a password. All three read-back views returned the offset form, so the ordinal suffix check failed and Path 2 applies.

Path 2 uses [He's F39 amendment](design-r8-amendment-f39.md), SHA-256 `F965DA6AD3D80DCE8E347DB38ADDE64DA1F3285687F95EACF80E2D4C79AC29EE`. [Design r8](../design-r8.md) still matches SHA-256 `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94`.

| Raw read-back | StartBoundary, verbatim | UTC conversion | Ordinal suffix check |
| --- | --- | --- | --- |
| PowerShell | `2026-12-10T13:00:00-07:00` | `2026-12-10T20:00:00Z` | Fail |
| COM | `2026-12-10T13:00:00-07:00` | `2026-12-10T20:00:00Z` | Fail |
| XML | `2026-12-10T13:00:00-07:00` | `2026-12-10T20:00:00Z` | Fail |

The scheduler reported `NextRunTime=2026-12-11T13:00:00.0000000-07:00`, which converts to `2026-12-12T03:00:00.0000000+07:00` in Asia/Jakarta. The fresh [round 2 task XML](register-r2-task.xml) has SHA-256 `BE312B1919069E0179567B9EAE389EF47875EBB38C5050E4FE591CA42082CCB4`. The identical round 1 and round 2 export hashes reflect Windows returning the same offset value after re-registration.

## State and custody

- PowerShell reported `State=Disabled` and `Settings.Enabled=False`. COM reported `State=1` and `Enabled=False`. XML kept `<Enabled>false</Enabled>`.
- PowerShell, COM, and XML showed one daily trigger with `DaysInterval=1`. The action, principal, and settings are identical to the pinned round 1 export. The action retains `-Trigger scheduled`. The principal retains `InteractiveToken` and limited privileges. The settings retain `StartWhenAvailable=True`, `MultipleInstances=IgnoreNew`, and a 30-minute execution limit.
- PowerShell and COM reported `LastTaskResult=267011 (0x00041303)`. PowerShell reported `LastRunTime=1999-11-30T00:00:00.0000000-07:00` and `NumberOfMissedRuns=0`.
- Before and after registration, `D:\omb-memory-backup\versions` contained 0 entries, `runs.log` was absent, and all three installed files matched their approved pins.

| Installed file | SHA-256 |
| --- | --- |
| `Backup-BotMemory.ps1` | `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC` |
| `Restore-Drill.ps1` | `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C` |
| `WS3-Gates.ps1` | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |

This receipt covers §14 step 3. The task stayed disabled. No task execution, dry run, backup, restore drill, or runtime fixture was performed. Artifacts are uncommitted.