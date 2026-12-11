# WS3 §14 step 1 slice 3 round 2 delivery

## Interface and scope

`Restore-Drill.ps1 -Version <path> [-FallbackVersions <path[]>] [-ValidateOnly]` returns a single JSON count summary with exit 0 on success or 9 on failure. Validation-only writes zero target entries. Pending inputs require an in-process caller to hold an exclusive handle to the current regular `run.lock`, including in validation-only mode. The handle stays with the caller. The `-VerifyCapturedSubset` path verifies the exact missing set and the captured files under that lock. Standalone published-version validation remains read-only.

Fixture inputs must be direct children of the Windows profile’s `LocalAppData\Temp` on a fixed local drive, with the synthetic backup or restore prefix. Live runs fail closed pending protected approval setup. W9 and P2 caller integration in the approved capture script remains outside this slice. Review used synthetic data only.

## Round 1 remediation

| Finding | Design and implementation | Verification |
| --- | --- | --- |
| 1. Local path admission | [§2](../design-r8.md#L110), [§6](../design-r8.md#L458), [§9 V1–V2](../design-r8.md#L556). [Directory boundary and streams](Restore-Drill.ps1#L319), [version admission and on-disk spelling](Restore-Drill.ps1#L581). | [Raw syntax, redirected temp, ordinal spelling, junctions, and bounded stream checks](tests/Restore-Drill.checks.ps1#L261). The stream-boundary check runs the actual directory verification functions on a test-owned ancestor. |
| 2. Borrowed lock ownership | [§4 W9](../design-r8.md#L359), [§4.3](../design-r8.md#L416), [§9](../design-r8.md#L556). [Native file identity and sharing checks](Restore-Drill.ps1#L150), [pending lock admission](Restore-Drill.ps1#L681). | [Missing, shared, delete-shared, replaced and ADS lock cases, standalone contention and valid caller-owned handles](tests/Restore-Drill.checks.ps1#L159). |
| 3. Journal framing and durability | [§4.3 claim-before-create](../design-r8.md#L416), [§9 Phase C](../design-r8.md#L582). [Validated journal handle, strict UTF-8 and LF framing, balances and flushed append](Restore-Drill.ps1#L251). A failed append attempts to restore the previous length before any scratch creation or release. | [Truncated, malformed, negative-balance, invalid UTF-8, BOM and unwritable journals](tests/Restore-Drill.checks.ps1#L125). Each retains exact prior bytes and creates zero scratch. OS-level write and rollback failure were not injected. |
| 4. Manifest record shapes | [§6 manifest](../design-r8.md#L458), [§9 V3–V4](../design-r8.md#L560). [Separate record loops and shared name uniqueness](Restore-Drill.ps1#L499). | [Admitted skipped entry control and exchanged record shapes](tests/Restore-Drill.checks.ps1#L222). |
| 5. Manifest raw paths | [§2 shared gate](../design-r8.md#L110), [§9 V3–V4](../design-r8.md#L560). The parser passes spelling verbatim to the approved shared gate. | [Backslashes in each of files, skipped and dirs](tests/Restore-Drill.checks.ps1#L222). |
| 6. Design regression gaps | [§3](../design-r8.md#L143), [K7 amendment](../design-r8-amendment-k7.md), [§9 V5–V7](../design-r8.md#L566), [§10](../design-r8.md#L609). | [F28 and unconfigured entry](tests/Restore-Drill.checks.ps1#L375), [F53 approval and reparse cases](tests/Restore-Drill.checks.ps1#L389), [F10/F48 and invalid payload controls](tests/Restore-Drill.checks.ps1#L424), [F40/F54 and corrupt or unapproved fallback](tests/Restore-Drill.checks.ps1#L474). Windows denied file symlink creation without elevation. The approval-path reparse case used a junction instead. |

## Verification

- Windows PowerShell `5.1.26100.10248`, effective `Unrestricted`. Commands used `-NoProfile -NonInteractive -File` under the host policy.
- `tests\Restore-Drill.checks.ps1` ran in three fresh processes. Each exited 0 and passed 366 assertions.
- `tests\WS3-Gates.checks.ps1` and `tests\Backup-BotMemory.checks.ps1` each exited 0. All four approved script and harness pins match round 1 and the prior approved revisions.
- `Test-Path -LiteralPath D:\omb-memory-backup` returned False. The count for `OpenMausBot-MemoryBackup` was zero. No synthetic backup or restore fixture roots remained.

## Revision pins

Paths are relative to the WS3 artifact directory. Both round 2 verdicts must cite this delivery SHA-256 and the same pins.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| backup/Restore-Drill.ps1 | 37943 | 56DAEBAF5F8572E3C24AC150BCACA3B167498FFB9976CCFA7E97E3188D50ED26 |
| backup/tests/Restore-Drill.checks.ps1 | 39055 | 8B02849F5708C88CC6BEF69FDE014FF314E88C67FAC912B98919696ED0A3B5D1 |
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
| backup/delivery-slice3-r1.md | 4692 | F391F5448EAE487340581D13B630C813C65464B6797F2DC01786587BAC4E9132 |
| backup/review-slice3-r1-role1.md | 6599 | 367A26325EDAF569C8E41C74F34A959B5377AD7459E22A3F2130B62256F02F33 |
| backup/review-slice3-r1-role2.md | 19966 | 8BBE8D0DEBD3B8E29EAA12BB8F002E18AAFAD65B30A647AA8909E044EB68951C |
