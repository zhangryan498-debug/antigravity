# WS3 §14 step 1 slice 2 round 3 delivery

## Round 2 remediation

Role 1 rejected round 2 because R1 accepted named alternate data streams on in-scope directories. Role 2 approved that revision. Round 3 adds a directory stream metadata check in the capture script. The check treats a found stream as a structural rejection and accepts the documented no-stream result. R1 checks each visited source directory and its ancestors through the source root. C1 and C5 apply the same check before opening the source file body. Unrelated directories stay out of the walk. The command and summary interfaces are unchanged. [Microsoft FindFirstStreamW reference](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-findfirststreamw)

The new harness reproduced the round 2 failure before the fix. Both dry-run modes now return exit 8 at R1 with zero body opens for each of the source root, workspaces, the pinned workspace, memory, and memory/log. A named stream on an unrelated directory is ignored. A source-root stream introduced after staging produces W4 exit 8 before the comparison body opens and the run cleans up its staged copy.

## Section-to-assertion trace

| Design requirement | Implementation | Harness assertion |
| --- | --- | --- |
| §1–§2 and R1 scope, filtering and directory set | `backup/Backup-BotMemory.ps1:58`, `backup/Backup-BotMemory.ps1:74` | `backup/tests/Backup-BotMemory.checks.ps1:124`, `backup/tests/Backup-BotMemory.checks.ps1:159`, `backup/tests/Backup-BotMemory.checks.ps1:166`, `backup/tests/Backup-BotMemory.checks.ps1:175`, `backup/tests/Backup-BotMemory.checks.ps1:184`, `backup/tests/Backup-BotMemory.checks.ps1:260`, `backup/tests/Backup-BotMemory.checks.ps1:297`, `backup/tests/Backup-BotMemory.checks.ps1:461`, `backup/tests/Backup-BotMemory.checks.ps1:523`, `backup/tests/Backup-BotMemory.checks.ps1:526`, `backup/tests/Backup-BotMemory.checks.ps1:532` |
| §3 and R2 name gate, strict approval input and pre-root exit | `backup/Backup-BotMemory.ps1:520` | `backup/tests/Backup-BotMemory.checks.ps1:274`, `backup/tests/Backup-BotMemory.checks.ps1:367`, `backup/tests/Backup-BotMemory.checks.ps1:369`, `backup/tests/Backup-BotMemory.checks.ps1:373`, `backup/tests/Backup-BotMemory.checks.ps1:376`, `backup/tests/Backup-BotMemory.checks.ps1:482` |
| §3 and C3a raw gate, K7 exception and errors | `backup/Backup-BotMemory.ps1:242` | `backup/tests/Backup-BotMemory.checks.ps1:206`, `backup/tests/Backup-BotMemory.checks.ps1:221`, `backup/tests/Backup-BotMemory.checks.ps1:227`, `backup/tests/Backup-BotMemory.checks.ps1:284`, `backup/tests/Backup-BotMemory.checks.ps1:482` |
| §3 and C3b strict JSON, decoded fields and harmless controls | `backup/Backup-BotMemory.ps1:245` | `backup/tests/Backup-BotMemory.checks.ps1:97`, `backup/tests/Backup-BotMemory.checks.ps1:213`, `backup/tests/Backup-BotMemory.checks.ps1:232`, `backup/tests/Backup-BotMemory.checks.ps1:237`, `backup/tests/Backup-BotMemory.checks.ps1:255`, `backup/tests/Backup-BotMemory.checks.ps1:336` |
| §3 and C3c ordinal digest, exact path and length, mismatch before staging | `backup/Backup-BotMemory.ps1:137` | `backup/tests/Backup-BotMemory.checks.ps1:343`, `backup/tests/Backup-BotMemory.checks.ps1:346`, `backup/tests/Backup-BotMemory.checks.ps1:352`, `backup/tests/Backup-BotMemory.checks.ps1:363`, `backup/tests/Backup-BotMemory.checks.ps1:396`, `backup/tests/Backup-BotMemory.checks.ps1:471` |
| §4.1 and R0 arguments, names-only and dry-run boundaries | `backup/Backup-BotMemory.ps1:465`, `backup/Backup-BotMemory.ps1:484` | `backup/tests/Backup-BotMemory.checks.ps1:61`, `backup/tests/Backup-BotMemory.checks.ps1:83`, `backup/tests/Backup-BotMemory.checks.ps1:279`, `backup/tests/Backup-BotMemory.checks.ps1:308`, `backup/tests/Backup-BotMemory.checks.ps1:504`, `backup/tests/Backup-BotMemory.checks.ps1:507` |
| §4 W1 and §7 shared lock and trigger | `backup/Backup-BotMemory.ps1:543` | `backup/tests/Backup-BotMemory.checks.ps1:266`, `backup/tests/Backup-BotMemory.checks.ps1:369`, `backup/tests/Backup-BotMemory.checks.ps1:540`, `backup/tests/Backup-BotMemory.checks.ps1:548` |
| §4 W2–W3 and §4.3 ownership, reclamation, claim and release | `backup/Backup-BotMemory.ps1:554`, `backup/Backup-BotMemory.ps1:647` | `backup/tests/Backup-BotMemory.checks.ps1:324`, `backup/tests/Backup-BotMemory.checks.ps1:326`, `backup/tests/Backup-BotMemory.checks.ps1:404`, `backup/tests/Backup-BotMemory.checks.ps1:461`, `backup/tests/Backup-BotMemory.checks.ps1:574` |
| §4 C1–C2 source handling, UTF-8 and torn read | `backup/Backup-BotMemory.ps1:193` | `backup/tests/Backup-BotMemory.checks.ps1:288`, `backup/tests/Backup-BotMemory.checks.ps1:396`, `backup/tests/Backup-BotMemory.checks.ps1:424` |
| §4 C4–C6 staging, re-read, retry, and skipped file accounting | `backup/Backup-BotMemory.ps1:222`, `backup/Backup-BotMemory.ps1:282` | `backup/tests/Backup-BotMemory.checks.ps1:396`, `backup/tests/Backup-BotMemory.checks.ps1:424`, `backup/tests/Backup-BotMemory.checks.ps1:430`, `backup/tests/Backup-BotMemory.checks.ps1:461` |
| §4 C7 late inventory and unchanged version tree | `backup/Backup-BotMemory.ps1:618` | `backup/tests/Backup-BotMemory.checks.ps1:404`, `backup/tests/Backup-BotMemory.checks.ps1:459` |
| §5 rules 1–4 by name and after capture | `backup/Backup-BotMemory.ps1:184` | `backup/tests/Backup-BotMemory.checks.ps1:87`, `backup/tests/Backup-BotMemory.checks.ps1:92`, `backup/tests/Backup-BotMemory.checks.ps1:110`, `backup/tests/Backup-BotMemory.checks.ps1:117`, `backup/tests/Backup-BotMemory.checks.ps1:396` |
| §6 class metadata and §13 accepted class counts and P3 exit precedence | `backup/Backup-BotMemory.ps1:282`, `backup/Backup-BotMemory.ps1:610`, `backup/Backup-BotMemory.ps1:647`, `backup/Backup-BotMemory.ps1:666` | `backup/tests/Backup-BotMemory.checks.ps1:401`, `backup/tests/Backup-BotMemory.checks.ps1:430`, `backup/tests/Backup-BotMemory.checks.ps1:493`, `backup/tests/Backup-BotMemory.checks.ps1:557`, `backup/tests/Backup-BotMemory.checks.ps1:574` |
| §2, R1, C1 and C5 named ADS on in-scope directories and ancestors | backup/Backup-BotMemory.ps1:47, backup/Backup-BotMemory.ps1:193, backup/Backup-BotMemory.ps1:333 | backup/tests/Backup-BotMemory.checks.ps1:124, backup/tests/Backup-BotMemory.checks.ps1:139, backup/tests/Backup-BotMemory.checks.ps1:153, backup/tests/Backup-BotMemory.checks.ps1:592 |

## Verification

- `powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup\tests\Backup-BotMemory.checks.ps1` exited `0, 0, 0` in three fresh Windows PowerShell 5.1 processes. Each reported 208 passing assertion invocations.
- `powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup\tests\WS3-Gates.checks.ps1` exited `0`. Both shared-gate pins matched the earlier approved revision.
- The live backup root was absent and zero matching scheduled tasks existed. Runtime checks used synthetic OS-temp fixtures.
- Slice 2 ends at capture through W5 rules 1–4 plus pre-publication cleanup and P3. W5 history rule 5, W6–W10, P1–P2, restore consumption, post-commit reconciliation and live setup remain separate.

## Revision pins

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| backup/Backup-BotMemory.ps1 | 31861 | 553B75E5BD1093C6E03CBBABC029D3A70DBF517EDA9CB0D6F5D7A193898B294C |
| backup/tests/Backup-BotMemory.checks.ps1 | 33328 | 90CD96AB6A4DA14D31C7A4788D7C5EC830C858B806A2636A451B92CFA40A092F |
| backup/delivery-slice1-r4.md | 2292 | 9C64DE8A206B23028AE08FE39DC8879A439834247438BC6D923BCDA879379D43 |
| backup/delivery-slice2-r1.md | 5344 | 5629612DDA3EE1DEFDE29834039407114C5B9631EB21A64FAE51EA529DF7BEBC |
| backup/delivery-slice2-r2.md | 9174 | 6072D961B2B14B0A8B8868851AE6581133EF5C61903A5E8B86BD7B27EAB22409 |
| backup/review-slice1-r4-role1.md | 5346 | 77B2F96961BCC33F53FF6624AD7ED80E7B9DDDFA00029F3B4AA18538BD55EF70 |
| backup/review-slice1-r4-role2.md | 9788 | F422DC39F7E3341DF93C314120257C81A04C1BB0418AAFA956CFD0C85DA70508 |
| backup/review-slice2-r1-role1.md | 7754 | 2786C3CA9E47F0B86883A4AD71623B6ABC537045C5234D5AA8BC6A10115AD470 |
| backup/review-slice2-r1-role2.md | 17387 | 13053F420EAC8A27CC01CCC79D220B0CBE33E0B9755DCA060B15E0A5A6B1A04A |
| backup/review-slice2-r2-role1.md | 7716 | CD991C4370DF6FC473378802F4A0B9DA06B186523F36BA5EFD1BFC40095512F8 |
| backup/review-slice2-r2-role2.md | 13989 | F517B8363D43E996C43D7F70FC847182C60281EC988310B992CCD6E4950CC4D1 |
| backup/tests/WS3-Gates.checks.ps1 | 15604 | CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42 |
| backup/WS3-Gates.ps1 | 17330 | F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7 |
| design-r8.md | 126789 | 5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94 |
| design-r8-amendment-k7.md | 2198 | 3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99 |
