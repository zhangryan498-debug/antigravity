# WS3 §14 step 1 slice 2 round 2 delivery

Both reviewers rejected round 1. Their verdict files are pinned below. Round 2 addresses their combined findings in the capture script, synthetic harness and this evidence file. The command interface is unchanged. The JSON summary and P3 run record add `classCounts` with `standing`, `notes`, `logs` and `team`. C5 retains class and workspace per accepted file, with an empty workspace for the root team record.

## Round 1 remediation cross-reference

| Review finding | Round 2 change | Regression evidence |
| --- | --- | --- |
| Role 2 item 1, blank arguments | Reject empty and whitespace-only option values at R0. Derive trigger and fixture mode from explicit option presence. | `backup/tests/Backup-BotMemory.checks.ps1:474`, `backup/tests/Backup-BotMemory.checks.ps1:477` |
| Role 1 item 1 and Role 2 item 2, failure precedence | Keep structural exit 8 at W1 and preserve the prior failure across claim cleanup and P3. The held-log test still passes. | `backup/tests/Backup-BotMemory.checks.ps1:510`, `backup/tests/Backup-BotMemory.checks.ps1:518`, `backup/tests/Backup-BotMemory.checks.ps1:527`, `backup/tests/Backup-BotMemory.checks.ps1:544` |
| Role 2 item 3, name inventory | Ignore unrelated siblings, reject unsafe in-scope entries, and count every unlisted workspace folder without descending into it. | `backup/tests/Backup-BotMemory.checks.ps1:493`, `backup/tests/Backup-BotMemory.checks.ps1:496`, `backup/tests/Backup-BotMemory.checks.ps1:502` |
| Role 2 item 4, traceability | Write artifact-relative source and assertion references with UTF-8 no BOM and LF. | File format and assertion references validated after writing. |
| Role 1 item 2, class counts | Count accepted capture entries by class. Skip records still identify excluded captures. | `backup/tests/Backup-BotMemory.checks.ps1:371`, `backup/tests/Backup-BotMemory.checks.ps1:400` |

## Section-to-assertion trace

| Design requirement | Implementation | Harness assertion |
| --- | --- | --- |
| §1–§2 and R1 scope, filtering and directory set | `backup/Backup-BotMemory.ps1:47`, `backup/Backup-BotMemory.ps1:63` | `backup/tests/Backup-BotMemory.checks.ps1:124`, `backup/tests/Backup-BotMemory.checks.ps1:129`, `backup/tests/Backup-BotMemory.checks.ps1:136`, `backup/tests/Backup-BotMemory.checks.ps1:145`, `backup/tests/Backup-BotMemory.checks.ps1:154`, `backup/tests/Backup-BotMemory.checks.ps1:230`, `backup/tests/Backup-BotMemory.checks.ps1:267`, `backup/tests/Backup-BotMemory.checks.ps1:431`, `backup/tests/Backup-BotMemory.checks.ps1:493`, `backup/tests/Backup-BotMemory.checks.ps1:496`, `backup/tests/Backup-BotMemory.checks.ps1:502` |
| §3 and R2 name gate, strict approval input and pre-root exit | `backup/Backup-BotMemory.ps1:484` | `backup/tests/Backup-BotMemory.checks.ps1:244`, `backup/tests/Backup-BotMemory.checks.ps1:337`, `backup/tests/Backup-BotMemory.checks.ps1:339`, `backup/tests/Backup-BotMemory.checks.ps1:343`, `backup/tests/Backup-BotMemory.checks.ps1:346`, `backup/tests/Backup-BotMemory.checks.ps1:452` |
| §3 and C3a raw gate, K7 exception and errors | `backup/Backup-BotMemory.ps1:230` | `backup/tests/Backup-BotMemory.checks.ps1:176`, `backup/tests/Backup-BotMemory.checks.ps1:191`, `backup/tests/Backup-BotMemory.checks.ps1:197`, `backup/tests/Backup-BotMemory.checks.ps1:254`, `backup/tests/Backup-BotMemory.checks.ps1:452` |
| §3 and C3b strict JSON, decoded fields and harmless controls | `backup/Backup-BotMemory.ps1:233` | `backup/tests/Backup-BotMemory.checks.ps1:97`, `backup/tests/Backup-BotMemory.checks.ps1:183`, `backup/tests/Backup-BotMemory.checks.ps1:202`, `backup/tests/Backup-BotMemory.checks.ps1:207`, `backup/tests/Backup-BotMemory.checks.ps1:225`, `backup/tests/Backup-BotMemory.checks.ps1:306` |
| §3 and C3c ordinal digest, exact path and length, mismatch before staging | `backup/Backup-BotMemory.ps1:126` | `backup/tests/Backup-BotMemory.checks.ps1:313`, `backup/tests/Backup-BotMemory.checks.ps1:316`, `backup/tests/Backup-BotMemory.checks.ps1:322`, `backup/tests/Backup-BotMemory.checks.ps1:333`, `backup/tests/Backup-BotMemory.checks.ps1:366`, `backup/tests/Backup-BotMemory.checks.ps1:441` |
| §4.1 and R0 arguments, names-only and dry-run boundaries | `backup/Backup-BotMemory.ps1:430`, `backup/Backup-BotMemory.ps1:449` | `backup/tests/Backup-BotMemory.checks.ps1:61`, `backup/tests/Backup-BotMemory.checks.ps1:83`, `backup/tests/Backup-BotMemory.checks.ps1:249`, `backup/tests/Backup-BotMemory.checks.ps1:278`, `backup/tests/Backup-BotMemory.checks.ps1:474`, `backup/tests/Backup-BotMemory.checks.ps1:477` |
| §4 W1 and §7 shared lock and trigger | `backup/Backup-BotMemory.ps1:508` | `backup/tests/Backup-BotMemory.checks.ps1:236`, `backup/tests/Backup-BotMemory.checks.ps1:339`, `backup/tests/Backup-BotMemory.checks.ps1:510`, `backup/tests/Backup-BotMemory.checks.ps1:518` |
| §4 W2–W3 and §4.3 ownership, reclamation, claim and release | `backup/Backup-BotMemory.ps1:519`, `backup/Backup-BotMemory.ps1:612` | `backup/tests/Backup-BotMemory.checks.ps1:294`, `backup/tests/Backup-BotMemory.checks.ps1:296`, `backup/tests/Backup-BotMemory.checks.ps1:374`, `backup/tests/Backup-BotMemory.checks.ps1:431`, `backup/tests/Backup-BotMemory.checks.ps1:544` |
| §4 C1–C2 source handling, UTF-8 and torn read | `backup/Backup-BotMemory.ps1:182` | `backup/tests/Backup-BotMemory.checks.ps1:258`, `backup/tests/Backup-BotMemory.checks.ps1:366`, `backup/tests/Backup-BotMemory.checks.ps1:394` |
| §4 C4–C6 staging, re-read, retry, and skipped file accounting | `backup/Backup-BotMemory.ps1:211`, `backup/Backup-BotMemory.ps1:270` | `backup/tests/Backup-BotMemory.checks.ps1:366`, `backup/tests/Backup-BotMemory.checks.ps1:394`, `backup/tests/Backup-BotMemory.checks.ps1:400`, `backup/tests/Backup-BotMemory.checks.ps1:431` |
| §4 C7 late inventory and unchanged version tree | `backup/Backup-BotMemory.ps1:583` | `backup/tests/Backup-BotMemory.checks.ps1:374`, `backup/tests/Backup-BotMemory.checks.ps1:429` |
| §5 rules 1–4 by name and after capture | `backup/Backup-BotMemory.ps1:173` | `backup/tests/Backup-BotMemory.checks.ps1:87`, `backup/tests/Backup-BotMemory.checks.ps1:92`, `backup/tests/Backup-BotMemory.checks.ps1:110`, `backup/tests/Backup-BotMemory.checks.ps1:117`, `backup/tests/Backup-BotMemory.checks.ps1:366` |
| §6 class metadata and §13 accepted class counts and P3 exit precedence | `backup/Backup-BotMemory.ps1:270`, `backup/Backup-BotMemory.ps1:575`, `backup/Backup-BotMemory.ps1:612`, `backup/Backup-BotMemory.ps1:631` | `backup/tests/Backup-BotMemory.checks.ps1:371`, `backup/tests/Backup-BotMemory.checks.ps1:400`, `backup/tests/Backup-BotMemory.checks.ps1:463`, `backup/tests/Backup-BotMemory.checks.ps1:527`, `backup/tests/Backup-BotMemory.checks.ps1:544` |

## Verification

- `powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup\tests\Backup-BotMemory.checks.ps1` exited `0, 0, 0` in three fresh Windows PowerShell 5.1 processes. Each reported 179 passing assertion invocations.
- `powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup\tests\WS3-Gates.checks.ps1` exited `0`. Both approved gate files matched their pinned SHA-256.
- `D:\omb-memory-backup` was absent and the scheduled-task query found zero `*MemoryBackup*` tasks. All runtime inputs were synthetic OS-temp fixtures.
- The round 1 reviewers independently verified F41, C5 disappearance, C4 staged digest mismatch and, in Role 1's review, C7 fallback selection on their reviewed revision. The round 2 harness does not rerun those standalone probes. W5 history rule 5, W6–W10, P1–P2, restore consumption, post-commit reconciliation, live protected approvals and installation remain outside this slice. A clean normal fixture run still stops at W5 with exit 9 pending the restore contract.

## Revision pins

| File | Bytes | SHA-256 |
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
