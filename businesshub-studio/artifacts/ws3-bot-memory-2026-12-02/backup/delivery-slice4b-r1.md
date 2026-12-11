# WS3 §14 step 1 slice 4b round 1 delivery

Synthetic W9 publication is ready for Track A review. §14 step 2 remains on hold.

## Scope and contract

- [Backup-BotMemory.ps1](Backup-BotMemory.ps1) verifies version history, compares captures, and stages the manifest and payload. W9 runs the physical restore drill under the original W1 lease. W10 rechecks the manifest digest, ownership, and lease before moving the pending directory into `versions`.
- W9 rejects invalid drill receipts with exit 9. The W10 name-collision test expects exit 1 and preserves the existing version tree. If P1 cannot append the release after W10, the run exits 1 with `published=1` and the committed version remains in place. P3 records the outcome before releasing the W1 lease.
- [Restore-Drill.ps1](Restore-Drill.ps1) verifies history under the caller's lease and supports verification of the captured subset for a claimed pending version. Standalone restore still rejects incomplete published snapshots. The publication summary identifies the version and manifest digest. P2 retention is deferred to slice 4c.

## Verification

All harnesses ran against the pins below in fresh Windows PowerShell 5.1.26100.10248 processes with `-NoProfile -NonInteractive`. Publication totals sum the harness's per-case counts. Gates totals count `Assert-Check` invocations. Restore reports its own total. Lease totals count passing assertion lines.

| Harness | Run | PID | Assertions | Exit |
| --- | ---: | ---: | ---: | ---: |
| Backup-BotMemory.checks.ps1 | 1 | 34880 | 240 | 0 |
| Backup-BotMemory.checks.ps1 | 2 | 53604 | 240 | 0 |
| Backup-BotMemory.checks.ps1 | 3 | 48332 | 240 | 0 |
| WS3-Gates.checks.ps1 | 1 | 55736 | 218 | 0 |
| Restore-Drill.checks.ps1 | 1 | 28576 | 391 | 0 |
| Lease-Boundary.checks.ps1 | 1 | 46248 | 23 | 0 |

The first gates invocation also exited 0. Its counter used script scope and reported zero. A second fresh process used a global counter and measured 218 assertions.

The P1 injected release failure passed in each publication run. The final read-only check found `D:\omb-memory-backup` absent and zero scheduled task names matching `MemoryBackup|WS3|BotMemory|OpenMausBot.*Backup`. The scripts and harnesses used synthetic fixtures only.

## Revision pins

Paths are relative to the WS3 artifact directory. The review request carries this delivery file's own SHA-256. The source and test changes are identified by file hashes on the local `ws3/slice4b-publication` worktree at baseline `5aec9807c82cd0f7a8a75233091e959ab40afa84`.

| Path | Status against slice 4a | SHA-256 |
| --- | --- | --- |
| design-r8.md | Governing design | 5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94 |
| backup/Backup-BotMemory.ps1 | Changed | 346C80AEC45ACEABC9C3F52C6F67DDCC7DD5177AB170A4D2B4F6D4C10B4550A4 |
| backup/Restore-Drill.ps1 | Changed | FE258D493A858126306B60E2454A813EA62BF0A56EF1D4532225343E7BCB4F60 |
| backup/WS3-Gates.ps1 | Unchanged dependency | F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7 |
| backup/tests/Backup-BotMemory.checks.ps1 | Changed | 23071C9E53B20750F48358FBCB5B2FEB46288ED54D8D3BE9F51B119859BABF41 |
| backup/tests/Restore-Drill.checks.ps1 | Unchanged dependency | A96386C8BF970BE59371CBDC5090AAB09B2FA8157B132FCD6C5318F9341BBBBD |
| backup/tests/Lease-Boundary.checks.ps1 | Changed | F8571B5109AF46DA8805DE4FC3E97E849894DB5134A8507B25699C7724515EC7 |
| backup/tests/WS3-Gates.checks.ps1 | Unchanged dependency | CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42 |
