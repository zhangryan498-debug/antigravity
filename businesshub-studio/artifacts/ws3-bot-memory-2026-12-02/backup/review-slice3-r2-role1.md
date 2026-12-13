# WS3 §14 step 1 slice 3 round 2 · Role 1 review

## Conclusion

**REJECTED** · Track A first-position review. Path-level sharing probes cannot establish the supplied handle’s exclusive ownership. Round 1 finding 2 remains open.

## Subject of review

Backend Lead · `backup/delivery-slice3-r2.md` · SHA-256 `6D5A4D3DE38811583C90A2001BFCCF02A4A1AC6E839FCA431580737B4586DE68`.

## Review basis

- Matched the delivery hash, length and SHA-256 of all 15 listed inputs, and six PowerShell parses. Git HEAD was `5aec9807c82cd0f7a8a75233091e959ab40afa84` before and after the tests. The file pins identify the local artifact revision.
- Ran `powershell.exe -NoProfile -NonInteractive -File <harness>` with Windows PowerShell `5.1.26100.10248` under the effective `Unrestricted` host policy. Three fresh `Restore-Drill.checks.ps1` processes each exited `0` and returned `{"assertions":366,"status":"passed"}`. The pinned `WS3-Gates.checks.ps1` and `Backup-BotMemory.checks.ps1` both exited `0`. The checked temp and test roots had zero residual fixture directories.
- The path guard rejects invalid raw syntax, checks ordinal containment and on-disk spelling, and bounds directory stream inspection. The harness passed its path, junction, stream and redirected-temp cases. [Path and stream checks](Restore-Drill.ps1#L308) · [Version admission](Restore-Drill.ps1#L581) · [Harness](tests/Restore-Drill.checks.ps1#L261)
- The journal parser checks the opened file, strict UTF-8, final LF, record syntax and running balances. The restore flushes its claim before creating scratch. The supplied journal rejection cases preserved the bytes and created zero targets. The manifest parses separate `files` and `skipped` records, enforces shared ordinal-ignore-case uniqueness, and tests original paths against the shared rules. The approval, content and fallback cases also passed. [Journal](Restore-Drill.ps1#L251) · [Claim and create](Restore-Drill.ps1#L741) · [Manifest](Restore-Drill.ps1#L493) · [Harness](tests/Restore-Drill.checks.ps1#L125)
- **Lock ownership.** `IsCurrentRegularFile` verifies file identity. Each `DeniesAccess` probe reopens the pathname. Windows checks sharing against all relevant open handles, so the returned sharing violation has no per-handle attribution. The probe cannot establish that the borrowed `FileStream` itself denies delete sharing. The harness checks `FileShare.Delete` with a single borrowed handle in isolation. A surviving delete-capable open could invalidate the pathname used to serialize capture, restore and reclaim. This finding comes from source review. [Native probes](Restore-Drill.ps1#L133) · [Borrowed entry](Restore-Drill.ps1#L681) · [Harness](tests/Restore-Drill.checks.ps1#L159) · [Round 1 lock requirement](review-slice3-r1-role1.md#L21) · [Design §4.3](../design-r8.md#L423)

## Remediation items

1. At `Restore-Drill.ps1:144–154` and `:681–687`, require an in-process lease issued by the W1 acquisition path that opens the exact current regular `run.lock` with `FileShare.None`. Verify the issued lease and current file identity before reading the journal. Keep disposal with the caller. At `tests/Restore-Drill.checks.ps1:159–217`, verify an issued current lease succeeds and stays open in both pending modes. Verify raw streams and stale leases fail in phase `V` with exit `9`, preserve the exact journal bytes and create zero scratch entries. Use the same acquisition contract at W9 integration and list any changed dependency in the next delivery pins.

## Verification boundary

The review used synthetic fixtures. A junction exercised the approval reparse guard. File symlinks, OS-level write and rollback faults, protected approval setup, W9 and P2 caller integration, pruning and scheduled enablement remain unverified.

## Revision pins

All paths are relative to the WS3 artifact directory.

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
