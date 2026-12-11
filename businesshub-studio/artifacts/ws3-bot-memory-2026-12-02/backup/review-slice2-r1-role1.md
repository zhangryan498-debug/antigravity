# WS3 §14 step 1 · Slice 2 round 1 · Role 1 review

## Conclusion

**REJECTED.** Pre-publication logging can overwrite the first capture failure. Its run record also omits the capture class counts required by §13.

## Subject of review

Backend Lead · `backup/delivery-slice2-r1.md` · Track A, capture through W5 rules 1–4, pre-publication cleanup, and P3. The delivery uses exit 9 at the W5 boundary while the restore contract is pending.

## Review basis

### Same-round revision

`Get-Item` and `Get-FileHash -Algorithm SHA256` matched the assignment before review and after the fixture runs. The two shared-gate files match the slice 1 round 4 receipts. The K7 literal in the shared gate matches `design-r8-amendment-k7.md:14` exactly, at 978 UTF-8 bytes and SHA-256 `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4`.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `backup/Backup-BotMemory.ps1` | 29159 | `9A50BC33E6D4BFE6E151FC35013C22A6319F4B2AA41C14D19D760775F950B98C` |
| `backup/tests/Backup-BotMemory.checks.ps1` | 25070 | `648B003E534A7735A340073E916CBFAD6E13DEBACD1E98CBC66DBBBD11CF8049` |
| `backup/WS3-Gates.ps1` | 17330 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |
| `backup/tests/WS3-Gates.checks.ps1` | 15604 | `CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42` |
| `design-r8.md` | 126789 | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` |
| `design-r8-amendment-k7.md` | 2198 | `3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99` |
| `backup/delivery-slice1-r4.md` | 2292 | `9C64DE8A206B23028AE08FE39DC8879A439834247438BC6D923BCDA879379D43` |
| `backup/review-slice1-r4-role1.md` | 5346 | `77B2F96961BCC33F53FF6624AD7ED80E7B9DDDFA00029F3B4AA18538BD55EF70` |
| `backup/review-slice1-r4-role2.md` | 9788 | `F422DC39F7E3341DF93C314120257C81A04C1BB0418AAFA956CFD0C85DA70508` |
| `backup/delivery-slice2-r1.md` | 5344 | `5629612DDA3EE1DEFDE29834039407114C5B9631EB21A64FAE51EA529DF7BEBC` |

### Capture and coverage trace

- `Backup-BotMemory.ps1:24–92,418–486` and harness lines 120–154, 240–249, 261–280 and 335–347 cover the inventory, approval names, required names, and read-only modes. F43 preserved a seeded backup tree through both modes, with zero source body opens in `-NamesOnly`.
- `Backup-BotMemory.ps1:123–168,179–274` and harness lines 175–207, 255–258, 312–333, 349–392 and 428–443 cover read sharing, strict UTF-8, raw and decoded content gates, exact tuple admission, and retry. The write fixtures check zero writes of rejected and unapproved buffers. F42 exercises torn UTF-8 through the dry-run path.
- `Backup-BotMemory.ps1:492–579,589–615` and harness lines 232–238, 270–297, 364–376 and 398–422 cover shared lock refusal, claim and reclaim, staging, late additions, and cleanup. The normal capture fixture checks staged hashes, the directory set, and the open claim. The harness checks an empty `versions` directory. The independent probes below also used a seeded prior version.
- `Backup-BotMemory.ps1:603–608` forms the P3 record from `$result`, `utc`, and `skipped`. There is no capture class count in that record. The accepted entry at lines 265–266 carries path, bytes, digest, and timestamp. C5 specifies class and workspace among the accepted metadata (`design-r8.md:305–307`), and §13 requires class counts in each run line (`design-r8.md:745–748`). Those counts are available at capture time.

### Independent verification

- Windows PowerShell **5.1.26100.10248** ran both existing harnesses from byte-verified OS-temp copies. `WS3-Gates.checks.ps1` exited **0**, including parser, K7, timeout, SHA-256, and ownership controls. `Backup-BotMemory.checks.ps1` exited **0** with **153 passing assertion invocations across 53 case labels**. The harnesses exercised parsing and native helper compilation.
- **F41, all candidates skipped.** A comparison-boundary fixture changed all 13 synthetic candidates on every attempt. The script reported `exit=5`, `step=W5`, `published=0`, `attempts=39`, `sourceBodyOpens=78`, `skippedCount=13`, and `admissionFailures=26`. It staged each of the 13 approved first-attempt buffers once and had zero staged files at W5. One matching exit-5 run record was written. Owned staging was removed and the seeded version stayed byte-identical.
- **C7 fallback selection.** In the same F41 fixture, both Notes showed three changes. One Note was removed just before the C7 inventory. The captured fallback list contained exactly the other Note (`memory/a.md` in the synthetic workspace). It excluded the removed Note, Standing files, and Team memory. Restore consumption of the list remains unverified.
- **C5 disappearance.** An approved optional Note disappeared after staging and before the source comparison. The staged copy was absent at W5. P3 recorded one `vanished|1` entry. A second stable Note satisfied the Notes rule. The run reached the expected slice stop at W5 with `exit=9`, `published=0`, balanced claims, and an unchanged seeded version.
- **C4 staged digest mismatch.** A fixture changed the staged bytes immediately before the C4 hash. The script stopped at W4 with `exit=8`, `published=0`, one stage write, and one source body open. It wrote a matching exit-8 run line, removed owned staging, balanced the claim, and preserved the seeded version.
- **P3 first-failure regression.** Stable malformed fixture JSON should produce W4 exit 3, as the normal control at harness lines 94–102 confirms. With an alternate stream on the existing synthetic `runs.log`, the process returned **8** with `step=W4`, `logWriteFailed=1`, `logWritten=0`, and `logMissing=1`. The previous log bytes and version were unchanged and the lock was released. `Write-Ws3Line` invokes `Assert-RegularFile` for an existing log. The latter calls `Stop-Backup 8`, which changes `$result.exit` before the P3 catch reads it. The held-log fixture at harness lines 446–456 raises an I/O failure without making that assignment. The observed behavior violates `design-r8.md:395–397,737`.

## Remediation items

1. **Preserve the primary exit through cleanup and P3.** In `backup/Backup-BotMemory.ps1:386–395,589–615`, keep the exit in effect when entering each cleanup or logging operation and preserve that value on failure when it is already a failure code. Use exit 1 for an otherwise successful run whose cleanup or logging fails. Verify with malformed synthetic team JSON and a `runs.log` structural rejection. Require process and summary exit 3, `logWriteFailed=1`, `logWritten=0`, `logMissing=1`, unchanged prior log and version, and a released lock. Keep the existing held-log regression.
2. **Write the capture class counts in P3.** In `backup/Backup-BotMemory.ps1:258–266,552–560,603–608`, carry class and workspace with each accepted capture and write the four §6 class counts for the accepted set in the §13 run record. Count each accepted file once, including a file accepted after retry. Verify a fixture with Standing, Note, Log and Team entries plus a skipped Note. Assert the exact four counts and the matching skip record.

## Verification boundary

Review runs used synthetic OS-temp data. Live source and approvals, scheduler registration and process attribution, W5 history rule 5, W6–W10, restore and publication, and P1–P2 remain outside this receipt. The PowerShell harnesses provide the runtime and parser checks for this standalone artifact. Repository-wide application build and lint were outside the slice.

Round status: complete
Remaining: Slice 2 remediation and same-round review of the corrected pins.
Next slice: Backend Lead submits slice 2 round 2 with both P3 fixes and fixture evidence.
