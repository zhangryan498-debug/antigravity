# WS3 §14 step 1, slice 4c, round 1 — Role 1 review

## Conclusion

APPROVED

## Subject of review

Backend Lead · [slice 4c round 1 delivery](delivery-slice4c-r1.md) · Track A first position. The delivery identifies branch `ws3/slice4b-publication` and Git baseline `5aec9807c82cd0f7a8a75233091e959ab40afa84`. The review covers the local artifacts identified by the file pins.

- Delivery SHA-256 `2766B41E9B22B551F8D11FD14DC501663F71D478570BEC02203B9AA10232BFDC`
- Governing [design r8](../design-r8.md) SHA-256 `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94`
- All eight file sizes and SHA-256 values matched before and after verification.

| Path relative to delivery | Bytes | SHA-256 |
| --- | ---: | --- |
| `../design-r8.md` | 126789 | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` |
| `Backup-BotMemory.ps1` | 47358 | `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC` |
| `Restore-Drill.ps1` | 39796 | `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C` |
| `WS3-Gates.ps1` | 17330 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |
| `tests/Backup-BotMemory.checks.ps1` | 55751 | `EEF184F01B68163EDAA0B3AA238BFECA425E2B8352298B91166C0D9E2E2DC806` |
| `tests/Lease-Boundary.checks.ps1` | 4364 | `F8571B5109AF46DA8805DE4FC3E97E849894DB5134A8507B25699C7724515EC7` |
| `tests/Restore-Drill.checks.ps1` | 40599 | `A96386C8BF970BE59371CBDC5090AAB09B2FA8157B132FCD6C5318F9341BBBBD` |
| `tests/WS3-Gates.checks.ps1` | 15604 | `CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42` |

## Review basis

### P2 and restore verification

- R0 fixes the clock once. W5 parses the version folder stamp and counts ages over 30 days by that stamp. P2 retains ages through 7 days and the newest verified copy per UTC day in the band over 7 through 30 days. It revalidates deletion candidates before pruning. [Backup-BotMemory.ps1](Backup-BotMemory.ps1#L533), [version inventory](Backup-BotMemory.ps1#L682), [P2 partition](Backup-BotMemory.ps1#L837), [design §8](../design-r8.md#L520)
- The same W1 lease covers candidate and retained-version checks. The retained check verifies V1–V6 before V7 checks the required physical copies. P2 limits eligible fallback Notes to the intersection of the primary manifest and the current C7 evidence. The deletion loop checks the lease before each deletion and appends an attributed `pruned <stamp> <runId> <trigger>` line after each successful deletion. [Backup-BotMemory.ps1](Backup-BotMemory.ps1#L466), [P2 checks and deletion](Backup-BotMemory.ps1#L859), [Restore-Drill.ps1](Restore-Drill.ps1#L639), [lease and validation](Restore-Drill.ps1#L713)
- A V7 gap in the retained set triggers a second check with the eligible deletion candidates. A copy found only there produces `pruneBlockedLastCopy=1` and exit 9. With zero eligible copies across all versions and the same missing set recorded at W6, exit 6 holds history. A manifest-bearing overdue version that fails integrity validation stops before any deletion. P3 preserves `published`, records `pruned=0` and the overdue count, and adds only the stamp and a fixed check identifier as the invalid-version diagnostic. [P2 guard](Backup-BotMemory.ps1#L847), [diagnostic fields](Backup-BotMemory.ps1#L480), [P3 record](Backup-BotMemory.ps1#L922), [design §4 P2](../design-r8.md#L385)

### Independent harness receipts

Windows PowerShell `5.1.26100.10248`. Each pinned harness ran in a separate process with `-NoProfile -NonInteractive -File`.

| Check | Result |
| --- | --- |
| `tests/Backup-BotMemory.checks.ps1` | Exit 0, 260 assertions |
| `tests/Restore-Drill.checks.ps1` | Exit 0, 391 assertions |
| `tests/Lease-Boundary.checks.ps1` | Exit 0, 23 assertions |
| `tests/WS3-Gates.checks.ps1` | Exit 0, including parser, gates, path and ownership controls |

- F49 last-copy case preserved the old copy byte-for-byte and retained the newly published version. `exit=9`, `published=1`, `pruned=0`, `overdue=2`, `pruneBlockedLastCopy=1`. [F49 assertions](tests/Backup-BotMemory.checks.ps1#L912)
- Supplementary F49 preserved the entire versions tree, counted both overdue stamps and appended one P3 record with `20261130T120000Z` and `missingOrMismatch`. `exit=9`, `published=0`, `pruned=0`, `overdue=2`. Repairing the manifest let the control prune both expired versions and emit both attributed deletion lines. `exit=0`, `published=0`, `pruned=2`, `overdue=0`. [Supplementary F49 and control](tests/Backup-BotMemory.checks.ps1#L823)
- F50 proved W9 restored every captured file. Both the partial manifest and P3 named the same skipped standing-memory path. Backup returned `exit=6`, `published=1`, `pruned=0`, `overdue=0`. The standalone validation returned `exit=9` with `missingRequired=1`. [F50 assertions](tests/Backup-BotMemory.checks.ps1#L881)

### Containment and scope

- `Test-Path -LiteralPath 'D:\omb-memory-backup'` returned `False` before and after the checks.
- `@(Get-ScheduledTask | Where-Object TaskName -Like '*MemoryBackup*').Count` returned `0` before and after the checks.
- Live execution, install and enablement are outside this synthetic review. Track A acceptance still requires Role 2 review and Role 1 confirmation on the same revision.
- A supplemental fixture setup did not produce complete evidence for all added probes. The four pinned harness results above are the executed acceptance tests. The P2 code review covers the cutoff and hold branches directly.

## Remediation items

None.
