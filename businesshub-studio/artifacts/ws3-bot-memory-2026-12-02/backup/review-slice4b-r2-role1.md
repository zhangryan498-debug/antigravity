# WS3 §14 step 1 slice 4b round 2 · Role 1 first-position review

## Conclusion

**APPROVED** for first-position Track A review of the pinned synthetic W9 publication slice. Both round 1 remediation items passed independent verification. Track A acceptance awaits Role 2 review and Role 1 confirmation on this revision.

## Subject of review

Backend Lead · `ws3/slice4b-publication` at baseline `5aec9807c82cd0f7a8a75233091e959ab40afa84`. The eight local artifact hashes identify the submitted revision.

[Round 2 delivery](delivery-slice4b-r2.md) · 4,075 bytes · SHA-256 `E4096C6482C4916295B152A9CB073D0F21D4FFDEAD9F821628E9E64DE85A15E9`.

[Round 1 verdict](review-slice4b-r1-role1.md) · SHA-256 `8BCD43D0DCFE76984A5CFA0D6F62116D4F9C6231E0BCF12F3AD600893CCEF082` verified after the checks.

## Verified pins

All eight SHA-256 values matched before and after execution. Paths are relative to the WS3 artifact directory.

| Path | SHA-256 |
| --- | --- |
| `design-r8.md` | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` |
| `backup/Backup-BotMemory.ps1` | `9DD21F6FCAC7CC4BB7131CB84E2C88F441A05AA73269E01B621A0557A1EC90B1` |
| `backup/Restore-Drill.ps1` | `FE258D493A858126306B60E2454A813EA62BF0A56EF1D4532225343E7BCB4F60` |
| `backup/WS3-Gates.ps1` | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |
| `backup/tests/Backup-BotMemory.checks.ps1` | `53C9767A865BC773DAB42BB43DF3BD38BF4469630965921333D06374C48FEC2F` |
| `backup/tests/Restore-Drill.checks.ps1` | `A96386C8BF970BE59371CBDC5090AAB09B2FA8157B132FCD6C5318F9341BBBBD` |
| `backup/tests/Lease-Boundary.checks.ps1` | `F8571B5109AF46DA8805DE4FC3E97E849894DB5134A8507B25699C7724515EC7` |
| `backup/tests/WS3-Gates.checks.ps1` | `CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42` |

## Review basis

- **P1 and W2 recovery.** The shared line writer seeks to the original file length and truncates and flushes to that length on a handled append or flush failure. W10 sets `published=1` and saves the digest before P1. P1 failure returns `exit=1` and reaches P3 with the W1 lease held. The injected fault flushed `release p` and read those bytes back before throwing. Afterward, the fixture confirmed byte-for-byte journal restoration, one open claim for the committed version's former staging folder, the matching manifest digest, and exactly one P3 failure line with `exit=1` and `published=1`. The next run of the pinned script exited `0` at P2 after W2 closed the same claim and preserved the committed manifest digest. The pre-write ADS refusal also passed. [Writer](Backup-BotMemory.ps1#L433), [W2 release](Backup-BotMemory.ps1#L614), [W10 and P1](Backup-BotMemory.ps1#L793), [P3](Backup-BotMemory.ps1#L841), [fixture](tests/Backup-BotMemory.checks.ps1#L734), [design](../design-r8.md#L382).

- **P3 Boolean refresh.** The result initializes `refresh` to Boolean `false`. W6 applies the strict older-than-29-days comparison, W7 takes that value for the manifest, and P3 copies it to the run record. The harness read Boolean `false` for an ordinary changed publication and for an unchanged snapshot at exactly 29 days. The exact boundary kept one published version. At 29 days plus one second, the unchanged snapshot published and logged Boolean `true`, and the committed manifest reported `refresh=true`. [Result](Backup-BotMemory.ps1#L7), [W6](Backup-BotMemory.ps1#L703), [W7](Backup-BotMemory.ps1#L733), [fixture](tests/Backup-BotMemory.checks.ps1#L681), [design](../design-r8.md#L327), [log fields](../design-r8.md#L745).

- **Publication regression coverage.** The same suites verified W9 under the original W1 lease, rejection of missing, disposed and foreign leases, F40 verified fallback, F50 captured-subset verification, W9 Phase W failure, and W10 collision handling. The W9 and W10 failure cases preserved existing versions. W10's successful run reported the hash of the exact manifest bytes committed on disk. [Publication fixture](tests/Backup-BotMemory.checks.ps1#L661), [fallback fixtures](tests/Backup-BotMemory.checks.ps1#L833), [lease fixture](tests/Lease-Boundary.checks.ps1#L23).

### Independent checks

Each harness ran once in a fresh Windows PowerShell `5.1.26100.10248` process with `-NoProfile -NonInteractive`. Gates counted `Assert-Check` calls with a command breakpoint. Publication summed its reported per-case counts. Restore reported its own total, and Lease emitted one passing line per assertion.

| Harness | Assertions passed | Exit |
| --- | ---: | ---: |
| `Backup-BotMemory.checks.ps1` | 250 | 0 |
| `WS3-Gates.checks.ps1` | 218 | 0 |
| `Restore-Drill.checks.ps1` | 391 | 0 |
| `Lease-Boundary.checks.ps1` | 23 | 0 |

- Windows PowerShell parsed all seven pinned `.ps1` files with zero syntax errors.
- A temporary copy of the writer with `SetLength($start)` removed failed the pinned publication harness at `Failed: P1 partial release fault fires and rolls back bytes` with exit `1`. The isolated copy was removed.
- The publication count agrees with the Lead's three fresh 250-assertion runs reported in the delivery. The Gates, Restore and Lease counts agree with the Lead's receipt.
- Before and after verification, `D:\omb-memory-backup` was absent and the scheduled task name check for `MemoryBackup|WS3|BotMemory|OpenMausBot.*Backup` returned zero matches.

## Remediation items

None.

The failure injection covered a handled partial write. Abrupt termination and a failure of the rollback itself remain unverified. P2 retention and last-copy protection are deferred to slice 4c. Live installation under §14 step 2 remains held.

Round status: complete  
Remaining: Role 2 review and Role 1 confirmation for the same round 2 revision.  
Next slice: Role 2 reviews WS3 §14 step 1 slice 4b round 2 at delivery SHA-256 E4096C6482C4916295B152A9CB073D0F21D4FFDEAD9F821628E9E64DE85A15E9.
