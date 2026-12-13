# WS3 §14 step 1 · Slice 2 round 2 · Role 1 review

## Conclusion

**REJECTED.** The Round 1 corrections passed. R1 still accepts an in-scope directory with a named alternate data stream, contrary to the structural rejection rule in §2.

## Subject of review

Backend Lead · `backup/delivery-slice2-r2.md` and the 12 files it pins. This is the independent Role 1 verdict for the exact Round 2 revision. Scope covers capture and pre-publication cleanup.

## Review basis

### Same-round revision

All 13 lengths and SHA-256 hashes matched the brief. The two shared gate files match the accepted slice 1 pins.

| Artifact-relative path | Bytes | SHA-256 |
| --- | ---: | --- |
| backup/Backup-BotMemory.ps1 | 30260 | 9A7A17B9E7A52B610AB6FD467C603CB891B96A5ADA992F2D80765A19BA1B1BB2 |
| backup/tests/Backup-BotMemory.checks.ps1 | 30789 | F80D384123CD083CAA9A0E677CC2BD2B770CD2DF3A8EF0ECEF6F93967E3E23CA |
| backup/delivery-slice1-r4.md | 2292 | 9C64DE8A206B23028AE08FE39DC8879A439834247438BC6D923BCDA879379D43 |
| backup/delivery-slice2-r1.md | 5344 | 5629612DDA3EE1DEFDE29834039407114C5B9631EB21A64FAE51EA529DF7BEBC |
| backup/review-slice1-r4-role1.md | 5346 | 77B2F96961BCC33F53FF6624AD7ED80E7B9DDDFA00029F3B4AA18538BD55EF70 |
| backup/review-slice1-r4-role2.md | 9788 | F422DC39F7E3341DF93C314120257C81A04C1BB0418AAFA956CFD0C85DA70508 |
| backup/review-slice2-r1-role1.md | 7754 | 2786C3CA9E47F0B86883A4AD71623B6ABC537045C5234D5AA8BC6A10115AD470 |
| backup/review-slice2-r1-role2.md | 17387 | 13053F420EAC8A27CC01CCC79D220B0CBE33E0B9755DCA060B15E0A5A6B1A04A |
| backup/tests/WS3-Gates.checks.ps1 | 15604 | CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42 |
| backup/WS3-Gates.ps1 | 17330 | F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7 |
| design-r8.md | 126789 | 5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94 |
| design-r8-amendment-k7.md | 2198 | 3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99 |
| backup/delivery-slice2-r2.md | 9174 | 6072D961B2B14B0A8B8868851AE6581133EF5C61903A5E8B86BD7B27EAB22409 |

### Round 1 corrections

- R0 rejects empty and whitespace-only fixture and trigger values before inventory. `Backup-BotMemory.ps1:430–452,462–477` checks option presence explicitly. The blank fixture regression used a synthetic `USERPROFILE`. `backup/tests/Backup-BotMemory.checks.ps1:468–480`.
- W1 preserves exit 8 for a structurally invalid lock or backup root and returns exit 4 for the held-lock control. Claim cleanup and P3 snapshot the prior exit. The held `runs.log`, `runs.log` ADS and `claims.log` ADS tests preserve the original W4 exit 3. The `runs.log` ADS case leaves the previous log bytes intact, emits `logWritten=0`, `logMissing=1`, `logWriteFailed=1`, and releases the lock. The claims fault still writes the W4 exit 3 to P3. `backup/Backup-BotMemory.ps1:508–517,609–638` and `backup/tests/Backup-BotMemory.checks.ps1:232–238,456–466,506–550`.
- R1 ignores the unrelated `skills` junction, rejects an in-scope `memory/log` junction at R1, and counts the unlisted non-GUID workspace once without opening its contents. `backup/Backup-BotMemory.ps1:47–91` and `backup/tests/Backup-BotMemory.checks.ps1:484–504`.
- C5 retains class and workspace for accepted files. P3 records `classCounts`. The skipped-note regression records `standing=10`, `notes=1`, `logs=1`, `team=1` and the matching skip. A separate accepted retry records `notes=2`, with the other class counts unchanged and an empty skip list. `backup/Backup-BotMemory.ps1:267–278,571–579,625–632` and `backup/tests/Backup-BotMemory.checks.ps1:361–402`.
- The delivery cross-reference uses artifact-relative paths. I checked all 99 source and assertion references for valid, nonempty lines and traced the Round 1 fixes to their assertions. The delivery is strict UTF-8 without BOM, with 55 LF and zero CR bytes. It contains zero unresolved `$src:` or `$checks:` placeholders.

### Blocking finding

`design-r8.md:137–143` requires structural rejection of alternate data stream names at every level from an in-scope file through the source root. R1 must return exit 8 before opening source bodies or touching the backup root (`design-r8.md:255–262`). `backup/Backup-BotMemory.ps1:25–45,47–65` checks named streams only in `Assert-RegularFile`. The pinned directory-chain helper checks directory type and reparse points, with no named-stream enumeration (`backup/WS3-Gates.ps1:177–194`).

I created and read back a one-byte synthetic named stream on `workspaces/<pinned-id>/memory`, the parent of two approved Notes. `-DryRun -NamesOnly` returned `exit=0`, `step=R3`, `sourceBodyOpens=0`. Full `-DryRun` returned `exit=0`, `step=R4`, `sourceBodyOpens=26`. Both runs reported `published=0`, `captureWrites=0`, `logWritten=0`, and the fixture backup root stayed absent. With named streams on both the source root and that ancestor, names-only still returned exit 0 at R3. The unrelated `skills` directory stream was ignored as expected. The candidate-file stream control returned exit 8 at R1 with zero body opens. This is an in-scope directory validation gap.

### Independent runtime verification

- Windows PowerShell `5.1.26100.10248`. `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File backup/tests/Backup-BotMemory.checks.ps1` exited 0 with 179 passing assertion invocations, including its parser checks. The same command for `backup/tests/WS3-Gates.checks.ps1` exited 0.
- A temporary copy with the old P3 exit-clobber condition returned W4 exit 8 under the same synthetic `runs.log` ADS fault. The pinned revision returned W4 exit 3. Both signaled the missing log and left its previous hash intact.
- Fresh Round 2 fixture probes confirmed C5 deletion after staging gives a `vanished|1` skip and removes the staged copy. C4 stage digest mismatch returns W4 exit 8 after one source open and one stage write. F41 returns W5 exit 5 with 39 attempts, 78 body opens, 26 admission failures, 13 skips, and zero files staged at W5. C7 retained exactly the one still-present Note with three observed changes and excluded the removed Note, Standing files, and Team memory. Each run preserved the seeded version, released the claim and lock, and wrote a matching run record.

## Remediation items

1. In `backup/Backup-BotMemory.ps1:25–65,182–186`, extend source directory validation to reject named ADS on each in-scope directory and its ancestors through the source root. Use stream-name metadata only and keep unrelated directories out of the walk. Keep the pinned shared gate files intact. Add `backup/tests/Backup-BotMemory.checks.ps1` cases for a named stream on the source root and on an approved Note's `memory` directory independently. Both dry-run modes must exit 8 at R1 with zero body opens and an unchanged or absent backup root. Keep clean, candidate-file ADS and unrelated directory controls. Exercise the same source directory validation during capture re-reads.

## Verification boundary

All runtime inputs were synthetic OS-temp fixtures. This review covers R0–R4, W1–W4, the W5 rules 1–4 and empty-capture boundary, and pre-publication cleanup and P3. W5 history rule 5, W6–W10, P1–P2, restore consumption, post-commit reconciliation, live protected approvals, installation and scheduling remain outside this slice. The normal clean fixture still halts at W5 with exit 9 pending the restore contract. Repository-wide build and lint were outside this standalone PowerShell review.

Round status: complete
Remaining: Fix in-scope directory ADS rejection and submit fresh matching pins.
Next slice: WS3 §14 step 1 slice 2 round 3 directory ADS fix and regression checks.
