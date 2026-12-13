# WS3 §14 step 1 slice 4b round 2 delivery

Synthetic W9 publication is ready for first-position Track A review. Installation under §14 step 2 remains on hold. P2 retention is deferred to slice 4c.

Round 2 supersedes [round 1 delivery](delivery-slice4b-r1.md) (`3CD63868D8116853296F61FCFACBE2D873CE1854CFD7BD0D113F345457FB6B49)). The [round 1 Role 1 rejection](review-slice4b-r1-role1.md) is preserved (`8BCD43D0DCFE76984A5CFA0D6F62116D4F9C6231E0BCF12F3AD600893CCEF082`).

## Remediation cross-reference

1. **Torn P1 release blocks W2.** [The line writer](Backup-BotMemory.ps1#L433) opens the existing file for positioned writes and records its starting length under the W1 lease. It truncates to that length and flushes on a handled append or flush failure. P1 still returns exit 1 after W10 has committed, P3 logs the failure, and W2 can release the still-open claim on the next run. [The fixture](tests/Backup-BotMemory.checks.ps1#L744) injects a flushed partial release into a synthetic copy of the corrected writer. It observes the prefix on disk before throwing and checks exact journal rollback, the still-open claim, the committed manifest digest, one P3 result, and subsequent W2 reconciliation using the original script. The pre-write ADS refusal case remains covered. Abrupt termination and failure of the rollback itself were outside this injection.
2. **P3 lacks the refresh field.** [The result](Backup-BotMemory.ps1#L12) starts with Boolean `refresh=false`. [W6](Backup-BotMemory.ps1#L710) stores its decision on the result. The W7 manifest and P3 record use the same value. [The harness](tests/Backup-BotMemory.checks.ps1#L681) checks the Boolean type and value for an ordinary changed publication, the exactly-29-day unchanged run, and the unchanged refresh one second after the threshold.

## Verification

Fresh Windows PowerShell 5.1.26100.10248 processes ran the tests with `-NoProfile -NonInteractive` using synthetic fixtures. Each publication total sums the harness's per-case counts. The gate total counts calls to `Assert-Check`. Restore reports its own total. The lease total counts passing assertion lines.

| Harness | Run | PID | Assertions | Exit |
| --- | ---: | ---: | ---: | ---: |
| Backup-BotMemory.checks.ps1 | 1 | 11932 | 250 | 0 |
| Backup-BotMemory.checks.ps1 | 2 | 35620 | 250 | 0 |
| Backup-BotMemory.checks.ps1 | 3 | 44748 | 250 | 0 |
| WS3-Gates.checks.ps1 | 1 | 26892 | 218 | 0 |
| Restore-Drill.checks.ps1 | 1 | 43804 | 391 | 0 |
| Lease-Boundary.checks.ps1 | 1 | 39904 | 23 | 0 |

The live backup root `D:\omb-memory-backup` was absent before and after verification, and zero scheduled task names matched `MemoryBackup|WS3|BotMemory|OpenMausBot.*Backup`. All eight pins matched before and after verification.

## Revision pins

Paths are relative to the WS3 artifact directory. The review request carries this delivery file's SHA-256. These local files identify the revision on `ws3/slice4b-publication` at baseline `5aec9807c82cd0f7a8a75233091e959ab40afa84`.

| Path | Status | SHA-256 |
| --- | --- | --- |
| design-r8.md | Governing design | 5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94 |
| backup/Backup-BotMemory.ps1 | Changed in round 2 | 9DD21F6FCAC7CC4BB7131CB84E2C88F441A05AA73269E01B621A0557A1EC90B1 |
| backup/Restore-Drill.ps1 | Slice 4b change carried from round 1 | FE258D493A858126306B60E2454A813EA62BF0A56EF1D4532225343E7BCB4F60 |
| backup/WS3-Gates.ps1 | Unchanged dependency | F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7 |
| backup/tests/Backup-BotMemory.checks.ps1 | Changed in round 2 | 53C9767A865BC773DAB42BB43DF3BD38BF4469630965921333D06374C48FEC2F |
| backup/tests/Restore-Drill.checks.ps1 | Unchanged dependency | A96386C8BF970BE59371CBDC5090AAB09B2FA8157B132FCD6C5318F9341BBBBD |
| backup/tests/Lease-Boundary.checks.ps1 | Slice 4b change carried from round 1 | F8571B5109AF46DA8805DE4FC3E97E849894DB5134A8507B25699C7724515EC7 |
| backup/tests/WS3-Gates.checks.ps1 | Unchanged dependency | CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42 |
