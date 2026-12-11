# WS3 §14 step 1 slice 3 round 1 delivery

## Interface and scope

`Restore-Drill.ps1 -Version <path> [-FallbackVersions <path[]>] [-ValidateOnly]` produces a single JSON count summary and exits 0 after successful verification or 9 on a restore failure. Section 9 validation-only runs stop in Phase V. Phase C writes verified buffers to the claimed local scratch tree. Phase W independently walks, hashes and scans the restored tree before cleanup and claim release.

The synthetic harness uses an isolated OS-temp fixture root. The in-process W9 entry accepts a caller-owned `-RunLock` for a claimed pending version. `-VerifyCapturedSubset` checks the exact composite missing set against the manifest, then verifies the primary snapshot’s captured subset under that lock. Public restores still require all required files. The current capture slice ends before W9 and P2. Integration in the capture entry point and the protected live approval configuration remain pending. Live invocation fails closed until that configuration is integrated. Manual restore into the data root remains outside this script.

## Design and checks

| Design | Implementation | Synthetic coverage |
| --- | --- | --- |
| [§1–§2](../design-r8.md#L49), [§6](../design-r8.md#L458), [§9 V1, V3–V5](../design-r8.md#L555) | [Structural and manifest verification](Restore-Drill.ps1#L215), [literal tree walk](Restore-Drill.ps1#L289), [schema and counts](Restore-Drill.ps1#L344) | [F14–F18, F25](tests/Restore-Drill.checks.ps1#L125), ADS and junctions, schema/type/identity, exact directory set and content hashes |
| [§3](../design-r8.md#L143), [K7 amendment](../design-r8-amendment-k7.md#L1), [§9 V2, V6](../design-r8.md#L560) | [Approval and content verification](Restore-Drill.ps1#L264) | [F27 and F53, K7](tests/Restore-Drill.checks.ps1#L169), missing/invalid approvals, exact tuples, raw and decoded field checks |
| [§9 V7](../design-r8.md#L571) | [Required set and fallback selection](Restore-Drill.ps1#L487) | [F40, F50 and F54](tests/Restore-Drill.checks.ps1#L212), physical fallback, newest-version and ordinal Note selection, required-file failure and log directory union |
| [§4 W9](../design-r8.md#L359), [§4.3](../design-r8.md#L416), [§9 phases C and W](../design-r8.md#L582) | [Claim, copy, verify and release](Restore-Drill.ps1#L557) | [Standalone success](tests/Restore-Drill.checks.ps1#L103), [W9 composite and subset](tests/Restore-Drill.checks.ps1#L281), borrowed lock, exact missing set, balanced claims and scratch cleanup |

## Verification

Ran from `backup/` with Windows PowerShell 5.1.26100.10248 and the host’s effective `Unrestricted` policy, without an execution-policy override.

- `powershell.exe -NoProfile -NonInteractive -File .\tests\Restore-Drill.checks.ps1` ran in three fresh processes. Exit codes were 0, 0, 0. Each passed 136 assertions.
- The same command form ran `WS3-Gates.checks.ps1` and `Backup-BotMemory.checks.ps1` once each. Both exited 0 and all four approved script and harness pins matched.
- `Test-Path -LiteralPath D:\omb-memory-backup` returned False. The count for `OpenMausBot-MemoryBackup` was zero. Verification used synthetic data only.

## Revision pins

Paths are relative to the WS3 artifact directory. Both reviewer verdicts must cite this delivery file’s hash and the same revision pins.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| backup/Restore-Drill.ps1 | 31310 | 19B51A256457FDC1A63A39D56E4985C424BE260A7194BC5017D3F77D95D2EBFA |
| backup/tests/Restore-Drill.checks.ps1 | 20347 | FE139E065755A9B21078E11392ED3AB64BFC8FAECFE50B699576C676D6BFF75B |
| backup/WS3-Gates.ps1 | 17330 | F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7 |
| backup/tests/WS3-Gates.checks.ps1 | 15604 | CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42 |
| backup/Backup-BotMemory.ps1 | 31861 | 553B75E5BD1093C6E03CBBABC029D3A70DBF517EDA9CB0D6F5D7A193898B294C |
| backup/tests/Backup-BotMemory.checks.ps1 | 33328 | 90CD96AB6A4DA14D31C7A4788D7C5EC830C858B806A2636A451B92CFA40A092F |
| design-r8.md | 126789 | 5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94 |
| design-r8-amendment-k7.md | 2198 | 3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99 |
| backup/delivery-slice1-r4.md | 2292 | 9C64DE8A206B23028AE08FE39DC8879A439834247438BC6D923BCDA879379D43 |
| backup/delivery-slice2-r3.md | 8809 | D2FC5849A2F2F58EA5F6A8E9BE5E17C496DE488998808A059357477F80EF411B |
| backup/review-slice2-r3-role1.md | 4393 | 7D1787854074E518637BECCABFD56289428C85FBB534B509FEA209F19F72C984 |
| backup/review-slice2-r3-role2.md | 11761 | 18E570CDCA9C8F4B2E4EFA0A0ADF32E6378D49C5B645210519D299B67C41C177 |
