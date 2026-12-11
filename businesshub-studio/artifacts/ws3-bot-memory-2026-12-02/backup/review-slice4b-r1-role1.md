# WS3 §14 step 1 slice 4b round 1 · Role 1 first-position review

## Conclusion

**REJECTED**. A partial P1 append can block the next backup at W2. P3 also omits the required `refresh` field from the run record.

## Subject of review

Backend Lead · local `ws3/slice4b-publication` · baseline `5aec9807c82cd0f7a8a75233091e959ab40afa84`. This delivery uses pinned local artifact files. The four changed files are identified by the delivery pins.

[Delivery](delivery-slice4b-r1.md) · 3,543 bytes · SHA-256 `3CD63868D8116853296F61FCFACBE2D873CE1854CFD7BD0D113F345457FB6B49`.

## Verified pins

Paths are relative to the WS3 artifact directory. All eight matched before and after execution.

| Path | SHA-256 |
| --- | --- |
| `design-r8.md` | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` |
| `backup/Backup-BotMemory.ps1` | `346C80AEC45ACEABC9C3F52C6F67DDCC7DD5177AB170A4D2B4F6D4C10B4550A4` |
| `backup/Restore-Drill.ps1` | `FE258D493A858126306B60E2454A813EA62BF0A56EF1D4532225343E7BCB4F60` |
| `backup/WS3-Gates.ps1` | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |
| `backup/tests/Backup-BotMemory.checks.ps1` | `23071C9E53B20750F48358FBCB5B2FEB46288ED54D8D3BE9F51B119859BABF41` |
| `backup/tests/Restore-Drill.checks.ps1` | `A96386C8BF970BE59371CBDC5090AAB09B2FA8157B132FCD6C5318F9341BBBBD` |
| `backup/tests/Lease-Boundary.checks.ps1` | `F8571B5109AF46DA8805DE4FC3E97E849894DB5134A8507B25699C7724515EC7` |
| `backup/tests/WS3-Gates.checks.ps1` | `CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42` |

## Review basis

- **W9 and lease.** Backup acquires W1 once and calls restore in process with that lease. Pending restore checks lease type, current file identity and the staged directory claim. The native lease opens with `FileShare.None`. Only standalone restore owns its local lock. History validation checks published payloads before W6 uses them as fallback candidates. W9 verifies a complete composite when fallback is available. For a first partial backup it requires the exact V7 missing set and verifies the captured subset on disk. The lease and restore harnesses checked absent, disposed and foreign leases, incomplete standalone restore, F40 fallback and F50 subset handling. [Backup lines 457–466, 565–571 and 658–772](Backup-BotMemory.ps1#L457), [Restore lines 147–164 and 708–831](Restore-Drill.ps1#L147), [Lease harness lines 23–54](tests/Lease-Boundary.checks.ps1#L23).
- **W9 rollback and W10.** W7 serializes the manifest once. After the physical drill, backup checks the stored digest, lease and ownership before the single directory move. The move sets `published=1`, the version and the digest. The publication harness verified the committed digest, W9 V2 rejection, a Phase W mismatch and exit `1` on a W10 collision. Failed pre-commit runs preserved the versions tree and cleared their claims when cleanup succeeded. [Backup lines 725–790](Backup-BotMemory.ps1#L725), [publication harness lines 664–726 and 738–784](tests/Backup-BotMemory.checks.ps1#L664).
- **P1, P3 and P2.** The pinned harness's P1 pre-write refusal preserved the W10 version and logged the failure. P3 writes under the original lease, emits the summary and disposes the lease in its inner `finally`. Independent F52 write refusal preserved the exact manifest digest and prior log bytes, returned `exit=1 published=1 logWritten=0 logWriteFailed=1 logMissing=1`, and allowed an exclusive lock reopen. Successful W6/W10 paths reach `retentionPending=1`. P1 failure skips that boundary. [Backup lines 785–849](Backup-BotMemory.ps1#L785), [publication harness lines 120–150 and 728–736](tests/Backup-BotMemory.checks.ps1#L120).

### Independent checks

Each pinned harness ran in a fresh Windows PowerShell `5.1.26100.10248` process with `-NoProfile -NonInteractive`.

| Harness | Runs | Assertions per run | Exit |
| --- | ---: | ---: | ---: |
| `Backup-BotMemory.checks.ps1` | 3 | 240 | 0 each |
| `WS3-Gates.checks.ps1` | 1 | 218 | 0 |
| `Restore-Drill.checks.ps1` | 1 | 391 | 0 |
| `Lease-Boundary.checks.ps1` | 1 | 23 | 0 |

Windows PowerShell parsed all seven pinned scripts with zero syntax errors. The harness totals agree with the Lead's receipt. A read-only check found `D:\omb-memory-backup` absent and zero scheduled task names matching `MemoryBackup|WS3|BotMemory|OpenMausBot.*Backup`.

### Blocking observations

1. **P1 leaves an unrecoverable claim tail after a partial append.** The shared writer appends and flushes without restoring the previous length on failure. The P1 catch keeps the version committed, as required. W2 rejects the malformed line before it can reconcile the open claim. A synthetic writer wrote and flushed only `release p` before raising an I/O error. The first run returned `P1 exit=1 published=1 logWritten=1` and retained the manifest. The immediate retry returned `W2 exit=1 published=0 logWritten=1` with the manifest still present and the torn claim tail still on disk. The pinned P1 test injects a refusal before the append opens. The design requires the next W2 to release the orphaned claim. [Backup lines 433–442, 577–610 and 785–793](Backup-BotMemory.ps1#L433), [existing restore rollback lines 297–309](Restore-Drill.ps1#L297), [design lines 382–384 and 423–436](../design-r8.md#L382).
2. **P3 omits the refresh marker.** W6 calculates `$refresh` and W7 writes it to the manifest. P3 builds the run record from `$result`, which never receives the value. The focused synthetic run refreshed an unchanged version at 29 days plus one second. The committed manifest had `refresh=true` and the matching log line had no `refresh` property. Section 13 requires that field in each run line. [Backup lines 698–730 and 833–840](Backup-BotMemory.ps1#L698), [design lines 745–748](../design-r8.md#L745).

## Remediation items

1. `backup/Backup-BotMemory.ps1:433` and `backup/tests/Backup-BotMemory.checks.ps1:728`. Capture the original journal length under W1 and truncate and flush to that length if a claim append or flush fails. Use the restore journal's rollback pattern and preserve the committed W10 version. Inject a P1 write that persists a prefix before throwing. Verify exactly one P3 line with `exit=1 published=1`, a well-formed journal with the claim still open, and a subsequent W2 that closes that claim while leaving the committed manifest digest intact.
2. `backup/Backup-BotMemory.ps1:7,702,835` and `backup/tests/Backup-BotMemory.checks.ps1:681`. Initialize `refresh` as a Boolean false in the run result and assign the W6 decision before W7. Assert the matching P3 record has Boolean `refresh=true` on an unchanged refresh older than 29 days and Boolean `false` on the exactly-29-day unchanged run and an ordinary changed publication.

P2 retention and last-copy protection remain deferred to slice 4c. The independent fault checks used synthetic fixtures and controlled failures. Live setup, live source reads and scheduled-process reconciliation were outside this review.

Round status: complete  
Remaining: Correct both blockers and submit a new pinned revision.  
Next slice: Role 1 reviews the revised slice 4b delivery in the next Track A round.
