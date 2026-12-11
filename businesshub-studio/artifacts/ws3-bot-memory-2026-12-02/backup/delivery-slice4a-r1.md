# WS3 §14 step 1 slice 4a round 1 delivery

Synthetic W1 and P3 are ready for Track A review. §14 step 2 remains on hold.

## Contract and scope

[W1](../design-r8.md#L273) opens the fixture's `run.lock` with `FileMode.OpenOrCreate`, `FileAccess.ReadWrite` and `FileShare.None`. Contention returns exit 4 with `published=0` and `logWritten=0`. Existing structural rejection remains exit 8. [P3](../design-r8.md#L395) attempts the run-log append and flush, emits the existing JSON summary, then releases the handle in an inner `finally`. The lock file remains on disk. The approved [restore opener](Restore-Drill.ps1#L145) can open that file after backup returns.

The CLI, JSON summary, on-disk lock path, and error codes retain their existing contract. The existing fixture-only write boundary and W5 stop still apply. W9 publication and P2 retention are outside this revision.

## Verification

The [capture harness](tests/Backup-BotMemory.checks.ps1) verifies the initial absence and creation of `run.lock`. It pauses the manual owner at P3 summary emission while fresh manual and scheduled contenders each return exit 4 without appending a line. It then opens the lock exclusively in the owner's process after backup returns and verifies the existing restore opener returns a current lease on that path.

Each harness ran in a fresh Windows PowerShell 5.1.26100.10248 process with `-NoProfile -NonInteractive` for each run. Gate assertions were counted at `Assert-Check`. Capture totals sum the per-case counts. Restore reports its own total. Lease totals count passing assertion lines.

| Run | Gate | Capture | Restore | Lease |
| --- | ---: | ---: | ---: | ---: |
| 1 | 218 | 217 | 391 | 9 |
| 2 | 218 | 217 | 391 | 9 |
| 3 | 218 | 217 | 391 | 9 |

All twelve harness processes exited 0. After verification, `Test-Path -LiteralPath 'D:\omb-memory-backup'` returned `False`. A read-only scheduled task query found zero names matching `WS3|BotMemory|OpenMausBot.*Backup`. All script invocations used synthetic fixtures.

## Revision pins

Paths are relative to the WS3 artifact directory. The review request carries the delivery document's own SHA-256.

| Path | SHA-256 |
| --- | --- |
| design-r8.md | 5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94 |
| backup/Backup-BotMemory.ps1 | 47A7E8927A5EB7ADE4F465A78F49214F94E550FD9825B014BB10AB634BE8B4DF |
| backup/tests/Backup-BotMemory.checks.ps1 | C7AFAB4A67BA1C1D6E26523E88F9220B82B586BA016CF40491B9FDE1C0C73C4F |
| backup/Restore-Drill.ps1 | 7272015E05AD377D7F089ED2BFB39C6F6A26B7F9A0729B4D5262A6FB4F826411 |
| backup/WS3-Gates.ps1 | F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7 |
| backup/tests/Lease-Boundary.checks.ps1 | E0DEF321F3968B5D15FE0986396A877BC7334ABF77439233E0C374556F14F1F8 |
| backup/tests/Restore-Drill.checks.ps1 | A96386C8BF970BE59371CBDC5090AAB09B2FA8157B132FCD6C5318F9341BBBBD |
| backup/tests/WS3-Gates.checks.ps1 | CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42 |
