# WS3 §14 step 1 slice 3 round 3 delivery

## Round 2 remediation

[Role 1’s round 2 finding](review-slice3-r2-role1.md) required proof that the supplied handle itself was opened with `FileShare.None`. The [lease factory](Restore-Drill.ps1#L144) now opens the handle with that sharing mode and keeps it private. Pending restores require the sealed, in-process lease type and verify the lease is live and matches the current regular `run.lock` before reading the claims journal. The caller owns disposal. The standalone copy path uses the same factory and disposes its own lease. This implements the single-lock contract in [§4 W1 and W9](../design-r8.md#L271) and [§4.3](../design-r8.md#L416).

The internal synthetic acquisition entry is `Restore-Drill.ps1 -FixtureRoot <path> -AcquireRunLock`. It returns one opaque lease and exit 0. It opens an existing, validated lock in the admitted fixture root and exits 9 with the Phase V count summary on rejection. The pending caller passes the lease to `-RunLock`. The restore command’s count schema and exit codes are the same as [round 2](delivery-slice3-r2.md). Published-version validation is read-only. The approved backup and shared gate scripts are still pinned at their approved revisions. Wiring this acquisition contract into production W1 and W9, P2 integration, and protected live approval configuration are future integration work. Live restore remains fail-closed.

The [synthetic lock cases](tests/Restore-Drill.checks.ps1#L159) cover missing and raw streams including an exclusive raw stream, disposed leases after replacement, lock ADS and standalone contention. Rejections preserve exact journal bytes and leave scratch empty. Both pending modes accept a current issued lease, which stays open until the caller disposes it. All round 2 regressions remain in the harness. Earlier design references cover manifest, path, journal and content checks, including the [K7 amendment](../design-r8-amendment-k7.md).

## Verification

- Three fresh Windows PowerShell 5.1 processes ran `tests\Restore-Drill.checks.ps1` with `-NoProfile -NonInteractive -File` under the host execution policy. All three exited 0 with 391 assertions each.
- The approved `tests\WS3-Gates.checks.ps1` and `tests\Backup-BotMemory.checks.ps1` each exited 0. Their four script and harness pins matched.
- The live root `D:\omb-memory-backup` was absent. The matching scheduled task count and leftover fixture root count were both zero.
- Round 2’s test limits still apply. The approval-path reparse control used a junction because creating a file symlink required elevation. OS-level append and rollback faults were not injected.

## Revision pins

Paths are relative to the WS3 artifact directory. Both round 3 verdicts must identify this delivery hash and the same pins.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| backup/Restore-Drill.ps1 | 38203 | 7272015E05AD377D7F089ED2BFB39C6F6A26B7F9A0729B4D5262A6FB4F826411 |
| backup/tests/Restore-Drill.checks.ps1 | 40599 | A96386C8BF970BE59371CBDC5090AAB09B2FA8157B132FCD6C5318F9341BBBBD |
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
| backup/delivery-slice3-r2.md | 6040 | 6D5A4D3DE38811583C90A2001BFCCF02A4A1AC6E839FCA431580737B4586DE68 |
| backup/review-slice3-r2-role1.md | 5593 | D20C73F64F91274AD6BF5162355C977492D726A0CD3F5396A42065B60D4379FF |
