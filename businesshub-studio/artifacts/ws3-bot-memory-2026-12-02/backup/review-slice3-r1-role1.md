# WS3 §14 step 1 slice 3 round 1 · Role 1 review

## Conclusion

**REJECTED** for the pinned synthetic restore slice. The backup-root comparison, inherited lock check, and claim append each fail to enforce a required boundary.

## Subject of review

Backend Lead · WS3 §14 step 1 slice 3 round 1. Delivery `backup/delivery-slice3-r1.md` SHA-256 `F391F5448EAE487340581D13B630C813C65464B6797F2DC01786587BAC4E9132`.

## Review basis

- Verified the delivery SHA-256 and the byte length and SHA-256 of all 12 listed files before the review and again before writing this verdict. The pinned K7 expression decoded to 978 UTF-8 bytes with SHA-256 `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4`, matching the amendment. [K7 amendment](../design-r8-amendment-k7.md#L11)
- Ran `powershell.exe -NoProfile -NonInteractive -File .\tests\Restore-Drill.checks.ps1` in a fresh Windows PowerShell 5.1.26100.10248 process. Exit 0, 136 assertions passed. Both approved regression harnesses, `WS3-Gates.checks.ps1` and `Backup-BotMemory.checks.ps1`, exited 0 from hash-identical copies in OS temp. The host's effective policy was `Unrestricted`, with no override.
- Phase V checks the manifest's fixed fields, workspace and class counts, physical file and directory membership, hashes, strict UTF-8 and the approved path/length/digest tuple. The restore calls the pinned raw and decoded credential gates. The harness exercises corrupt and missing payloads, ADS and junction rejection, invalid or missing approvals, and the amended K7 cases. [Implementation](Restore-Drill.ps1#L264) · [Harness](tests/Restore-Drill.checks.ps1#L125) · [Design §3](../design-r8.md#L153) · [Design §9 V1–V6](../design-r8.md#L556)
- The supplied fixtures verify complete standalone restores, read-only validation, exact skipped-path fallback, newest-first and ordinal Note selection, and the directory union for a fallback log Note. With a genuinely exclusive caller handle, the W9 composite and captured-subset cases pass, keep that handle open, and finish with balanced claims and empty scratch. The three failures below come from source review. The pinned harness exercises the normal lock and complete-log cases. [Implementation](Restore-Drill.ps1#L487) · [Harness](tests/Restore-Drill.checks.ps1#L212) · [Design §9 V7](../design-r8.md#L571)

## Remediation items

1. **Require ordinal containment for version inputs.** At [Restore-Drill.ps1:475–482](Restore-Drill.ps1#L475), the `-ine` comparison of the version grandparent with `$backup` is culture-sensitive. Distinct directory names can compare equal. The later directory walk checks links from the drive root and does not enforce descent from the configured backup root. On this host, a harmless string comparison confirmed equality under `-ieq` but inequality under `OrdinalIgnoreCase`. Compare canonical filesystem paths using explicit ordinal comparison at fixture and version admission, and validate the version directory chain against the configured backup root before enumerating it. Verify that a distinct parent is rejected in V with exit 9, before reading a manifest or writing a claim or target. [Fixture admission](Restore-Drill.ps1#L533) · [Directory check](Restore-Drill.ps1#L215) · [Design §6](../design-r8.md#L461)
2. **Require proof of exclusive W1 lock ownership at the W9 entry.** At [Restore-Drill.ps1:557–572](Restore-Drill.ps1#L557), the borrowed branch tests readability, writability and the stream name. Those checks also accept a shared stream. Phase C then writes in the namespace that W2 reclaims under W1. Accept a live lock lease issued by the validated `FileShare.None` opener for this backup root, using a common acquisition contract for W1 and the restore, and leave disposal with the caller. Verify rejection in V with exit 9 and zero claims or targets for an unverified handle. Keep the exclusive-handle success and caller-ownership assertions. [W1 opener](Backup-BotMemory.ps1#L542) · [Harness](tests/Restore-Drill.checks.ps1#L281) · [Design §4.3](../design-r8.md#L423)
3. **Require a complete journal record before creating scratch.** At [Restore-Drill.ps1:199–207](Restore-Drill.ps1#L199) and [Restore-Drill.ps1:613–621](Restore-Drill.ps1#L613), an interrupted prior append can leave a final fragment without LF. Appending the next claim directly joins it to that fragment. Phase C can then write scratch without a standalone claim that cleanup recognizes, and W2 can refuse the malformed log before reclaiming it. Under the existing lock, validate the present journal's UTF-8, LF framing and claim records before appending. Refuse before target creation on a partial record. Verify that an interrupted synthetic journal leaves both the journal bytes and scratch unchanged, and retain the successful claim/release test. [Restore cleanup](Restore-Drill.ps1#L647) · [W2 journal check](Backup-BotMemory.ps1#L554) · [Design §4.3](../design-r8.md#L423)

## Verification boundary

Live protected approval configuration, capture integration at W9 and P2, the P2 current-run C7 restriction and pruning outcome, and scheduled setup remain unverified. The review executed synthetic fixtures only.

## Revision pins

All rows below matched the delivery record.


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
