# WS3 §14 step 1 slice 2 round 1 delivery

## Scope and interface

Backend Lead reconciled the capture and cleanup logic. Fixture assertions and this evidence table were the bounded assistant-sized portion, completed in the same working tree. The script retains its Windows PowerShell 5.1 argument and single JSON summary interface. It dot-sources the approved gates for paths, credential patterns, decoded JSON and staging ownership. Exact-buffer admission uses ordinal path spelling, numeric byte length and case-normalized ASCII SHA-256. Source and staged digest comparisons use ordinal case-insensitive comparison.

The draft supports fixture capture through W4 and W5 rules 1–4, plus pre-publication cleanup and P3 logging. A clean fixture write run stops at W5 with exit 9 pending the restore contract. W5 history rule 5, W6–W10, P1–P2, post-commit recovery, live protected approval configuration and installation remain separate work. The W4 late-inventory check derives eligible fallback Note paths for W6.

## Section-to-assertion trace

Paths and line numbers are relative to the WS3 artifact directory. F numbers on partial fixtures refer to the capture portions only.

| Design requirement | Implementation | Harness assertion |
| --- | --- | --- |
| §1 and §2 scope, path filtering, optional log directory and directory set | $src:46 | $checks:145, $checks:154, $checks:267, $checks:230, $checks:421 |
| §2 and §4 R1 structure and coverage counters | $src:24 | $checks:124, $checks:129, $checks:136 |
| §3 and §4 R2 names, strict approval input and pre-root stop | $src:468 | $checks:244, $checks:337, $checks:343, $checks:346, $checks:339 |
| §3 and §4 C3a raw gate, K7 amendment and gate errors | $src:227 | $checks:176, $checks:191, $checks:197, $checks:442, $checks:254 |
| §3 and §4 C3b strict JSON, decoded fields and harmless controls | $src:230 | $checks:97, $checks:183, $checks:202, $checks:207, $checks:306, $checks:225 |
| §3 and §4 C3c approved path, numeric length and ordinal digest, mismatch before staging | $src:123 | $checks:313, $checks:316, $checks:322, $checks:333, $checks:431 |
| §4.1 and §4.2 R0, names-only and dry-run boundaries | $src:418 | $checks:61, $checks:83, $checks:249, $checks:278 |
| §4.2 W1 and §7 shared lock and manual or scheduled trigger | $src:492 | $checks:236, $checks:339 |
| §4.2 W2–W3 and §4.3 owned folder reclamation, claim before capture, staged directory and release | $src:500 | $checks:294, $checks:296, $checks:421, $checks:371 |
| §4.2 C1–C2 read-only source handle, strict UTF-8 and torn read | $src:179 | $checks:258, $checks:391, $checks:366 |
| §4.2 C4–C6 staged bytes, source re-read, three attempts, skip and no unapproved write | $src:208 | $checks:421, $checks:366, $checks:391 |
| §4.2 C7 late additions and unchanged version tree | $src:563 | $checks:419, $checks:371 |
| §5 rules 1–4 by name and after capture, only changing skips count as present | $src:170 | $checks:87, $checks:92, $checks:110, $checks:117, $checks:366 |
| §6 local layout through staging and §13 P3 and first-failure precedence | $src:608 | $checks:97, $checks:236, $checks:339, $checks:371, $checks:453, $checks:456 |
 
## Verification

- `powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup\tests\Backup-BotMemory.checks.ps1` exited `0, 0, 0` in three fresh Windows PowerShell 5.1 processes. Each reported 153 passing assertion invocations.
- `powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup\tests\WS3-Gates.checks.ps1` exited `0`. This covers the pinned `MatchCollection.get_Count()` timeout, K7 exception, and ordinal SHA-256 controls at the shared-gate layer. The slice 2 harness checks gate-error propagation with an invalid fixture pattern and leaves the shared file unchanged.
- The live root was absent. The scheduled-task query found zero `*MemoryBackup*` tasks. Capture tests used synthetic trees under OS temp.
- The observed coverage is at the requirement-group level. Individual fault variants still unverified here include every candidate skipped (F41), confirmed disappearance during C5, a forced C4 staged digest mismatch, and inspection of the exact C7 fallback list in a restore. The full publication and scheduler fixtures require the later slices.

## Revision pins

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| backup/Backup-BotMemory.ps1 | 29159 | 9A50BC33E6D4BFE6E151FC35013C22A6319F4B2AA41C14D19D760775F950B98C |
| backup/tests/Backup-BotMemory.checks.ps1 | 25070 | 648B003E534A7735A340073E916CBFAD6E13DEBACD1E98CBC66DBBBD11CF8049 |
| backup/WS3-Gates.ps1 | 17330 | F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7 |
| backup/tests/WS3-Gates.checks.ps1 | 15604 | CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42 |
| design-r8.md | 126789 | 5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94 |
| design-r8-amendment-k7.md | 2198 | 3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99 |
| backup/delivery-slice1-r4.md | 2292 | 9C64DE8A206B23028AE08FE39DC8879A439834247438BC6D923BCDA879379D43 |
| backup/review-slice1-r4-role1.md | 5346 | 77B2F96961BCC33F53FF6624AD7ED80E7B9DDDFA00029F3B4AA18538BD55EF70 |
| backup/review-slice1-r4-role2.md | 9788 | F422DC39F7E3341DF93C314120257C81A04C1BB0418AAFA956CFD0C85DA70508 |
