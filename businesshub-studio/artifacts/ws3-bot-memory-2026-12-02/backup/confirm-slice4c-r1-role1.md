# WS3 §14 step 1, slice 4c, round 1 — Role 1 final confirmation

## Conclusion

APPROVED

Track A acceptance is complete for the SHA-256-pinned synthetic P2 retention and last-restorable-copy guard in slice 4c, round 1.

## Subject of review

Backend Lead · `ws3/slice4b-publication` · Git baseline `5aec9807c82cd0f7a8a75233091e959ab40afa84`.

| Incoming artifact | Verified SHA-256 |
| --- | --- |
| [Delivery](delivery-slice4c-r1.md) | `2766B41E9B22B551F8D11FD14DC501663F71D478570BEC02203B9AA10232BFDC` |
| [Role 1 first-position review](review-slice4c-r1-role1.md) | `DCD9E8EF74770DC8488720CA9775593AC7D9742294897AF6D8C912B223D9CFAD` |
| [Role 2 second-position review](review-slice4c-r1-role2.md) | `084D2B43C97057C78BC0025F2D0FFC176710C12A18C72BBC7D0645ACA2714DB0` |

## Review basis

Role 1 issued first-position `APPROVED` on the delivery SHA-256 above. Role 2 then issued second-position `APPROVED`, pinning both that delivery and the Role 1 review by byte count and SHA-256. Both explicitly list no remediation. Role 1 confirms both verdicts on the same revision in round 1.

Each file below matches the byte count and SHA-256 in the delivery and both reviews.

| Path relative to this confirmation | Bytes | Verified SHA-256 |
| --- | ---: | --- |
| `../design-r8.md` | 126789 | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` |
| `Backup-BotMemory.ps1` | 47358 | `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC` |
| `Restore-Drill.ps1` | 39796 | `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C` |
| `WS3-Gates.ps1` | 17330 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |
| `tests/Backup-BotMemory.checks.ps1` | 55751 | `EEF184F01B68163EDAA0B3AA238BFECA425E2B8352298B91166C0D9E2E2DC806` |
| `tests/Lease-Boundary.checks.ps1` | 4364 | `F8571B5109AF46DA8805DE4FC3E97E849894DB5134A8507B25699C7724515EC7` |
| `tests/Restore-Drill.checks.ps1` | 40599 | `A96386C8BF970BE59371CBDC5090AAB09B2FA8157B132FCD6C5318F9341BBBBD` |
| `tests/WS3-Gates.checks.ps1` | 15604 | `CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42` |

Both reviews record exit 0 for all four pinned synthetic suites. Backup passed 260 assertions, Restore-Drill passed 391, Lease-Boundary passed 23, and WS3-Gates passed its parser and gate checks. This confirmation reuses those receipts for the identical pins.

## Host containment

Read-only Windows host checks at 2026-12-10 22:45:47 UTC returned the following results.

```powershell
Test-Path -LiteralPath 'D:\omb-memory-backup' -ErrorAction Stop
# False
@(Get-ScheduledTask -ErrorAction Stop | Where-Object { $_.TaskName -like '*MemoryBackup*' -or $_.TaskPath -like '*MemoryBackup*' }).Count
# 0
```

This verdict covers synthetic slice 4c. Live backup and restore, installation, and scheduled task registration or enablement require separate approval and verification.

## Remediation items

None.
