# WS3 §14 step 2, round 1 install receipt

Install verified at 2026-12-10 22:50:34 UTC. Track A review pending.

## Approved inputs

Design pin from [design-r8.md §14](../design-r8.md#L789) `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94`. The original r8 design sign-offs cover the base design. [Role 1](review-slice1-r4-role1.md) and [Role 2](review-slice1-r4-role2.md) approved the exact amended design and K7 amendment in slice 1 round 4.
Script pins come from [delivery-slice4c-r1.md](delivery-slice4c-r1.md) `2766B41E9B22B551F8D11FD14DC501663F71D478570BEC02203B9AA10232BFDC` and the [final Track A confirmation](confirm-slice4c-r1-role1.md). Ryan cleared local setup with the run-account-only ACL, as relayed by He.

## Installed files

The complete `D:/omb-memory-backup/bin` file inventory follows. SHA-256 was read back from disk. All three files parsed in Windows PowerShell 5.1.26100.10248 and had only their unnamed data stream.

| Script | Bytes | Approved SHA-256 | Installed SHA-256 |
| --- | ---: | --- | --- |
| Backup-BotMemory.ps1 | 47358 | A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC | A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC |
| Restore-Drill.ps1 | 39796 | 605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C | 605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C |
| WS3-Gates.ps1 | 17330 | F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7 | F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7 |

## Access and volume

The current Windows user is `文和\28030` (`S-1-5-21-3904220100-1615774556-1724158737-1001`). The root DACL is protected. It has one explicit Full Control allow rule for this SID, inherited by its directories and files. Owner and ACL read-back passed on all eight objects.

```
D:\omb-memory-backup 文和\28030:(OI)(CI)(F)

D:\omb-memory-backup\bin 文和\28030:(I)(OI)(CI)(F)

D:\omb-memory-backup\pending 文和\28030:(I)(OI)(CI)(F)

D:\omb-memory-backup\restore-tests 文和\28030:(I)(OI)(CI)(F)

D:\omb-memory-backup\versions 文和\28030:(I)(OI)(CI)(F)

D:\omb-memory-backup\bin\Backup-BotMemory.ps1 文和\28030:(I)(F)

D:\omb-memory-backup\bin\Restore-Drill.ps1 文和\28030:(I)(F)

D:\omb-memory-backup\bin\WS3-Gates.ps1 文和\28030:(I)(F)

Successfully processed 8 files; Failed processing 0 files
```

D: is fixed NTFS with 354871377920 bytes free (minimum 500 MB). The Shell reported `Int32:0` for `System.Volume.BitLockerProtection` on D:. This is the raw Shell property. C: and D: share physical disk 0. The effective Windows PowerShell execution policy was `Unrestricted`.

## Containment

Scheduled tasks with a name or task path matching `*MemoryBackup*` were 0 before and 0 after. The versions, pending and restore-tests directories each have zero entries. The runtime lock and logs are absent, so there are zero runs.log lines.
The install checks did not execute the scripts or open live bot data. The repository status matched its pre-install baseline before receipt creation.
