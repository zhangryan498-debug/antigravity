# WS3 Option C implementation alt3 — Role 1 review, Round 1

## Conclusion

**REJECTED**. The Round 1 delivery leaves three governing SHA-256 pins as `undefined`. The accepted design and amendments were independently identified and verified, but the pinned delivery does not identify all three by digest in its governing-pins section.

## Subject of review

- Backend Lead · Track A first review · synthetic approval-admission slice only.
- `ws3/slice4b-publication` at `5aec9807c82cd0f7a8a75233091e959ab40afa84`, with uncommitted WS3 source and fixture copies identified by their file hashes.
- [delivery-alt3-r1.md](delivery-alt3-r1.md) · Round 1 · SHA-256 `3EA5CFC7DC85E71ECD2B902A62D8565E56B963BEC5E1D70D1788D7B2CB03DD24`. Independently recomputed and matched the assignment.

## Review basis

### Governing files

| File | Independently recomputed SHA-256 | Evidence |
| --- | --- | --- |
| [Accepted design r8](../design-r8.md) | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` | Matches the Option C design basis and delivery line 57. Delivery line 7 says `undefined`. The historical `converged/design-r8.md` has different bytes. |
| [K7 amendment](../design-r8-amendment-k7.md) | `3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99` | Matches delivery line 8 and the accepted Slice 1 review. |
| [F39 amendment](design-r8-amendment-f39.md) | `F965DA6AD3D80DCE8E347DB38ADDE64DA1F3285687F95EACF80E2D4C79AC29EE` | Matches the accepted registration review. Its scope is registration read-back. Delivery line 9 says `undefined`. |
| [Option C amendment](design-r8-amendment-s3c-draft.md) | `C9E08DCADB4FB88FB7B5031C095FE88F47B91C2FB46EA917BB97831A7E76B982` | Matches the same-round dual-approved design draft. Delivery line 10 says `undefined`. |
| [Option C installed-script gaps](step4a-alt2-scriptgaps.md) | `6F0A8C5296A7662335284D7DFC8FE41E34EEB3B9C11A0299D2958DB45844862E` | Matches delivery line 11 and the design confirmation. |
| [Option C Role 1 design confirmation](step4a-alt2-confirm-role1.md) | `A39B5F2AE2C9B984202963503726561FB0B1E369028127BC82292E2136426F15` | Matches delivery line 12. The two Round 2 review artifacts also match the hashes in this confirmation. |

The Windows PowerShell AST decodes the K7 expression at [WS3-Gates.ps1:31](WS3-Gates.ps1#L31) to 978 characters and 978 UTF-8 bytes. It matches line 14 of the amendment by ordinal comparison. The decoded SHA-256 is `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4`.

### Submitted copies

Each SHA-256 matches the delivery’s “At receipt” column. Windows PowerShell `5.1.26100.10248` reported zero parser errors for each of these seven files through `[System.Management.Automation.Language.Parser]::ParseFile`.

| File | SHA-256 |
| --- | --- |
| `Backup-BotMemory.ps1` | `3442C2767D04E67F40E203BC53DB3122A17895E067D9DC3E699A1977E6D8195B` |
| `Restore-Drill.ps1` | `BD5278B77E2EF94DF2C489F6E775F42BCC2ADD5155D8724F5316CECFBC9E27C5` |
| `WS3-Gates.ps1` | `8919FA993CEDA0222384C0BC5036EEA7AB738263E9317259308EF328C4A04453` |
| `tests/Backup-BotMemory.checks.ps1` | `A5765E386A513D09FE4AA43CF2593658866C87227AB6B30052582C61CC8BA5E8` |
| `tests/Restore-Drill.checks.ps1` | `4C5FB236A59059282C37E5503579F57242E8FAB05F934EA0323420076840BA4D` |
| `tests/Lease-Boundary.checks.ps1` | `1A3E18E9A0296117BEAB9D745B2C23DA3A5E0C03895BCDE1589C3B7392288918` |
| `tests/WS3-Gates.checks.ps1` | `709031629E46C93BF7BCF59D16019B51B38DE380FE16379E4BAEC722E89DB840` |

### Gap-to-assertion check

| Area | What the submitted source and assertions show |
| --- | --- |
| Approval gate | The live path is fixed and the live pin is unset. The reader validates exact ASCII hex and a canonical fixed-volume path outside both roots. It checks the directory chain, the opened file’s type and identity, its final path, and the default stream. It reads the bytes once and compares the raw SHA-256 before returning bytes. The fixture checks exact bytes, hash case, whitespace mismatch, missing/malformed pins, missing or locked input, both root exclusions, ADS, a leaf junction and a reparse ancestor. The post-preflight fixture points to the pinned bytes and asserts generic failure, zero output, no observed digest and that the fixture hook ran. The file-symlink variant remains unverified. [Gate](WS3-Gates.ps1#L199) · [Native handle checks](WS3-Gates.ps1#L312) · [Assertions](tests/WS3-Gates.checks.ps1#L279) |
| Backup Phase R | A fixture pin is accepted only through the isolated fixture entry point. R1 gathers source metadata. R2 parses the admitted bytes, exits 8 on invalid authority and preserves exit 2 for a missing approved name. R2 precedes W1 and source-body reads. The fixture checks both trigger values for a readable mismatch, verifies the observed digest, and checks zero body opens, zero publication, zero log writes and unchanged backup-tree bytes. Malformed pin and missing input omit the digest. The drill path uses string composition in Phase R. [R2](Backup-BotMemory.ps1#L571) · [Drill path](Backup-BotMemory.ps1#L504) · [Assertions](tests/Backup-BotMemory.checks.ps1#L397) |
| Restore Phase V | Restore initializes the shared native type before the dependent checks. It reads and parses the approval snapshot ahead of version, journal and target access. Invalid authority exits 9. The code retains the `ReadHistory` invalid-input marker and the `reparse` and `altStreams` counters. Fixtures cover fresh validate-only and scratch success, authority refusals with unchanged claims and zero target entries, and reparse/ADS classification. The fallback assertion changes approval bytes after admission and checks two location calls, a supplied fallback and the original digest. [Startup and approval](Restore-Drill.ps1#L512) · [Fallback](Restore-Drill.ps1#L470) · [Fresh restore](tests/Restore-Drill.checks.ps1#L102) · [Refusals](tests/Restore-Drill.checks.ps1#L413) · [Single snapshot assertion](tests/Restore-Drill.checks.ps1#L541) |
| W9 and P3 | Backup passes the original fixture pin to the child drill. The changed-authority fixture requires W9 exit 9, zero publication and zero scratch entries. P3 projects the R2 digest from the result under the W1 lease. The fixture compares the appended row with stdout by digest, `runId`, trigger and exit, and asserts exactly one new row. The pre-lease mismatch produces stdout only. [Drill invocation](Backup-BotMemory.ps1#L465) · [W9](Backup-BotMemory.ps1#L808) · [P3](Backup-BotMemory.ps1#L918) · [Assertions](tests/Backup-BotMemory.checks.ps1#L727) |
| Lease compatibility | With a matching synthetic pin, the existing lease fixtures reach the lease boundary. They assert missing and foreign lease refusal in validation, plus missing, disposed and foreign lease refusal in scratch mode, with unchanged journal and no target entries. The live branch refuses the public lease switches and a fixture pin. [Restore branch checks](Restore-Drill.ps1#L527) · [Lease assertions](tests/Lease-Boundary.checks.ps1#L22) |

### Windows PowerShell 5.1 execution receipts

I checked all 12 entries in the Lead’s [pinned receipt](delivery-alt3-r1.md#L27). Each is reported as a fresh `powershell.exe -NoProfile -NonInteractive -File` process. The delivery records that all seven file hashes matched before and after the batch.

| Harness | Run 1 | Run 2 | Run 3 |
| --- | --- | --- | --- |
| `WS3-Gates.checks.ps1` | 279 assertions, exit 0 | 279 assertions, exit 0 | 279 assertions, exit 0 |
| `Backup-BotMemory.checks.ps1` | 267 assertions, exit 0 | 267 assertions, exit 0 | 267 assertions, exit 0 |
| `Restore-Drill.checks.ps1` | 407 assertions, exit 0 | 407 assertions, exit 0 | 407 assertions, exit 0 |
| `Lease-Boundary.checks.ps1` | 23 assertions, exit 0 | 23 assertions, exit 0 | 23 assertions, exit 0 |

The delivery table supplies the runtime counts and exits. No separate per-run transcripts were present in the reviewed backup folder. The independent reviewer checks were file hashing, source and fixture inspection, PowerShell parsing, and the live read-back below.

### Live read-back

- `Get-ScheduledTask` and `Get-ScheduledTaskInfo` found one root `OpenMausBot-MemoryBackup` task. It was `Disabled`, `Enabled=False`, `LastTaskResult=267011`, on principal `28030` with `Interactive` logon and `Limited` run level.
- Forced enumeration counted zero entries in `D:\omb-memory-backup\versions`. `Test-Path` reported the run log and the fixed live approval file absent.
- `Get-FileHash -Algorithm SHA256` independently matched the three installed baselines in the delivery.

| Installed script | SHA-256 |
| --- | --- |
| `Backup-BotMemory.ps1` | `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC` |
| `Restore-Drill.ps1` | `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C` |
| `WS3-Gates.ps1` | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |

## Remediation items

- **Required, `delivery-alt3-r1.md:7,9,10`.** In a new pinned delivery revision, replace the three `undefined` values with the full SHA-256 digests in the governing-files table above. Label the r8 and K7 paths relative to the delivery folder as `../design-r8.md` and `../design-r8-amendment-k7.md`. Verify every governing entry against `Get-FileHash -Algorithm SHA256`, recheck the seven source and fixture hashes, and return the new delivery digest to Role 1 before cross-review.

## Verification limits

The internal W1 lock move, fresh live-branch simulation, full Phase R filesystem instrumentation, schema-3 provenance and pending-capture checks, and P2 authority-change fixture are later slices. The shared-`28030` risk decision, reviewed live authority and live runtime verification are activation gates outside this Round 1 review.

# WS3 Option C implementation alt3 — Role 1 review, Round 2

## Conclusion

**APPROVED** for the Round 2 governing-pin remediation of the synthetic approval-admission slice. The r8, F39, and Option C entries now carry the independently verified SHA-256 digests, and the r8 and K7 paths resolve relative to the delivery folder.

## Subject of review

- Backend Lead · Track A first review · `ws3/slice4b-publication`.
- [delivery-alt3-r1.md](delivery-alt3-r1.md) · Round 2 · SHA-256 `FBDCD842CA3F172870A9F4227DA36250E2A153AA71B671302849366E71DE7F4E`. Recomputed and matched the submitted revision.

## Review basis

The remediation cites Round 1 delivery SHA-256 `3EA5CFC7DC85E71ECD2B902A62D8565E56B963BEC5E1D70D1788D7B2CB03DD24`, which matches the identifier in the Round 1 rejection, and rejection SHA-256 `56ABD323EFB1A6BFCC722A69F1109E92C2EEEC49C24585DB1EB8F9497D658E5A`, which matches the bytes preceding this appended section.

### Governing files

`Get-FileHash -Algorithm SHA256` matched all six delivery entries and the corresponding Round 1 independent hashes. Paths are relative to the delivery folder.

| Path | Recomputed SHA-256 |
| --- | --- |
| `../design-r8.md` | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` |
| `../design-r8-amendment-k7.md` | `3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99` |
| `design-r8-amendment-f39.md` | `F965DA6AD3D80DCE8E347DB38ADDE64DA1F3285687F95EACF80E2D4C79AC29EE` |
| `design-r8-amendment-s3c-draft.md` | `C9E08DCADB4FB88FB7B5031C095FE88F47B91C2FB46EA917BB97831A7E76B982` |
| `step4a-alt2-scriptgaps.md` | `6F0A8C5296A7662335284D7DFC8FE41E34EEB3B9C11A0299D2958DB45844862E` |
| `step4a-alt2-confirm-role1.md` | `A39B5F2AE2C9B984202963503726561FB0B1E369028127BC82292E2136426F15` |

The PowerShell AST at [WS3-Gates.ps1:31](WS3-Gates.ps1#L31) decodes to 978 characters and 978 UTF-8 bytes. The text matches line 14 of the K7 amendment, and SHA-256 `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4` matches the delivery and Round 1 rejection.

### Source and fixture copies

`Get-FileHash -Algorithm SHA256` matched all seven Round 2 “At receipt” digests and the seven hashes independently checked in Round 1. The four harness rows preserve the same 12 run entries, each with exit 0.

| Path | Recomputed SHA-256 |
| --- | --- |
| `Backup-BotMemory.ps1` | `3442C2767D04E67F40E203BC53DB3122A17895E067D9DC3E699A1977E6D8195B` |
| `Restore-Drill.ps1` | `BD5278B77E2EF94DF2C489F6E775F42BCC2ADD5155D8724F5316CECFBC9E27C5` |
| `WS3-Gates.ps1` | `8919FA993CEDA0222384C0BC5036EEA7AB738263E9317259308EF328C4A04453` |
| `tests/Backup-BotMemory.checks.ps1` | `A5765E386A513D09FE4AA43CF2593658866C87227AB6B30052582C61CC8BA5E8` |
| `tests/Restore-Drill.checks.ps1` | `4C5FB236A59059282C37E5503579F57242E8FAB05F934EA0323420076840BA4D` |
| `tests/Lease-Boundary.checks.ps1` | `1A3E18E9A0296117BEAB9D745B2C23DA3A5E0C03895BCDE1589C3B7392288918` |
| `tests/WS3-Gates.checks.ps1` | `709031629E46C93BF7BCF59D16019B51B38DE380FE16379E4BAEC722E89DB840` |

## Remediation items

None.

## Verification limits

This review used the prior synthetic execution receipts and the Backend Lead’s reported read-only live check. Independent verification in Round 2 covered file identity, the remediation references, and the decoded K7 pin. Fresh runtime verification and Role 2 review of this delivery revision remain pending.
