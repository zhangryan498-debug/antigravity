# WS3 §14 step 1 slice 3 round 3 · Role 1 review

## Conclusion

**APPROVED** · Track A first-position review of the synthetic restore slice. The round 2 lock ownership remediation is verified. Track A acceptance requires Role 2 approval on these same pins and Role 1 confirmation.

## Subject of review

Backend Lead · [delivery-slice3-r3.md](delivery-slice3-r3.md) · SHA-256 `BF8DF891EB607C158C91C0A338B65914E1E5235BCE5F7B3CAD48A2B1F59F9616`.

## Review basis

- Independently matched the delivery SHA-256 and all 17 file lengths and SHA-256 hashes before and after checks. All six pinned PowerShell scripts parsed with zero errors. Git HEAD was `5aec9807c82cd0f7a8a75233091e959ab40afa84` before and after verification. The local artifact pins identify the reviewed revision.
- The sealed `RunLockLease` owns a private read/write `FileStream` opened with `FileShare.None`. `IsCurrent` requires a live lease and verifies the regular file's volume and file ID against the current lock path. The synthetic issuer validates the path and streams before and after acquiring the lock. This meets the exclusive-handle requirement in the round 2 finding and carries the W1 sharing contract into the synthetic W9 restore. [Lease implementation](Restore-Drill.ps1#L134) · [Issuer](Restore-Drill.ps1#L348) · [W1](../design-r8.md#L271) · [Round 2 finding](review-slice3-r2-role1.md#L15)
- Pending copy, validation-only and captured-subset entry all verify the lease before opening `claims.log`. The caller retains disposal. The standalone copy path acquires the same type and disposes it after journal cleanup. Published validation-only bypasses acquisition and leaves the journal and scratch untouched. [Entry guard](Restore-Drill.ps1#L687) · [Disposal](Restore-Drill.ps1#L796) · [Claim contract](../design-r8.md#L423)
- Independently ran the three pinned harnesses using `powershell.exe -NoProfile -NonInteractive -File` under Windows PowerShell `5.1.26100.10248` and the effective `Unrestricted` host policy. No policy flag was supplied. `Restore-Drill.checks.ps1` exited `0` with `{"assertions":391,"status":"passed"}`. Its missing, raw, disposed, ADS and contention cases preserved journal bytes and left zero scratch entries. The valid lease stayed open in pending validation and copy, including the captured-subset control. `WS3-Gates.checks.ps1` and `Backup-BotMemory.checks.ps1` both exited `0`. [Lease cases](tests/Restore-Drill.checks.ps1#L159) · [Captured-subset control](tests/Restore-Drill.checks.ps1#L585)
- A separate synthetic check confirmed that a second acquisition and a live lease from a different fixture failed in phase `V` with exit `9`. The wrong-fixture check covered both pending copy and validation-only. Journal bytes and scratch stayed unchanged. The original lease remained open through the rejection, and reacquisition succeeded after caller disposal.
- The post-check found zero residual restore, backup and shared-gate fixture directories. The live backup root was absent and the `OpenMausBot-MemoryBackup` task count was zero.

## Remediation items

None.

## Verification boundary

Verification used synthetic fixtures. Production W1/W9 and P2 wiring, protected live approval setup, live restore, pruning and scheduled enablement are outside this slice. The approval-path reparse test used a junction. File symlinks and OS-level append and rollback faults remain untested. PowerShell parsing and script harnesses were the independent checks for this artifact review.

## Revision pins

Paths are relative to the WS3 artifact directory. All rows matched length and SHA-256.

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
