# WS3 §14 step 1, slice 4c, round 1 delivery

The synthetic P2 retention and last-restorable-copy guard is ready for first-position Track A review. This revision is local to `ws3/slice4b-publication` at baseline `5aec9807c82cd0f7a8a75233091e959ab40afa84`. The WS3 artifacts are local files pinned by SHA-256.

## Implementation

- [Backup-BotMemory.ps1](Backup-BotMemory.ps1#L837) uses the R0 clock for both retention thresholds and the overdue count. It validates the newest version with the proposed kept fallbacks under the W1 lease before deleting any candidate. It checks verified expired candidates for missing required files, logs the last-copy hold, and preserves the current publication result. For zero-copy skips, it preserves history and returns exit 6.
- [Restore-Drill.ps1](Restore-Drill.ps1#L713) accepts the current C7 eligible Notes paths for the published-version `-ValidateOnly` call under the caller's lease. This limits fallback Notes to the intersection with the primary manifest's eligible paths. Standalone restore calls retain their existing parameters and behavior.
- Per He's ruling, an invalid overdue folder counts by its folder stamp. It prevents every deletion. P3 records the folder stamp and fixed restore check identifier in one run record. Successful deletions get individual run-attributed records.
- [Backup-BotMemory.checks.ps1](tests/Backup-BotMemory.checks.ps1#L823) proves the last-copy hold after publication, the F50 zero-copy path, the invalid-expired hold with an unchanged versions tree, and the successful pruning control. The fixture helper scopes its own breakpoint so cleanup preserves caller-installed fault hooks.

## Revision pins

| Path relative to this delivery | Bytes | SHA-256 |
| --- | ---: | --- |
| `../design-r8.md` | 126789 | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` |
| `Backup-BotMemory.ps1` | 47358 | `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC` |
| `Restore-Drill.ps1` | 39796 | `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C` |
| `WS3-Gates.ps1` | 17330 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |
| `tests/Backup-BotMemory.checks.ps1` | 55751 | `EEF184F01B68163EDAA0B3AA238BFECA425E2B8352298B91166C0D9E2E2DC806` |
| `tests/Lease-Boundary.checks.ps1` | 4364 | `F8571B5109AF46DA8805DE4FC3E97E849894DB5134A8507B25699C7724515EC7` |
| `tests/Restore-Drill.checks.ps1` | 40599 | `A96386C8BF970BE59371CBDC5090AAB09B2FA8157B132FCD6C5318F9341BBBBD` |
| `tests/WS3-Gates.checks.ps1` | 15604 | `CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42` |

## Verification

Windows PowerShell 5.1.26100.10248 ran all four synthetic harnesses. Backup passed 260 assertions, Restore-Drill passed 391, Lease-Boundary passed 23, and WS3-Gates exited 0. The F49 supplementary case exercised exit 9, `published=0`, `pruned=0`, `overdue=2`, an unchanged versions tree and one P3 line with the invalid stamp and failed check. After repairing the synthetic manifest, the control pruned both expired folders and logged both deletions.

```text
Test-Path -LiteralPath 'D:\omb-memory-backup'
False
@(Get-ScheduledTask | Where-Object TaskName -Like '*MemoryBackup*').Count
0
```

The absence and task count were verified before and after the harness run.

### Backup-BotMemory.checks.ps1

```text
> powershell.exe -NoProfile -NonInteractive -File artifacts\ws3-bot-memory-2026-12-02\backup\tests\Backup-BotMemory.checks.ps1
PS5.1 parser 2 passed
R0 run identity and summary 111 passed
R0 invalid arguments 1 passed
F1 1 passed
F2 1 passed
F3 2 passed
W1 starts with no lock file 1 passed
W1 creates run.lock 1 passed
P3 overlaps both backup entry points 1 passed
P3 contender emits one summary 2 passed
W1 refuses separate process while P3 holds the lease 2 passed
P3 releases lease before backup returns 1 passed
Restore opens the existing W1 lock 1 passed
F4 1 passed
required memory folder absent 1 passed
R1 candidate ADS 1 passed
R1 fixture has named directory stream 5 passed
R1 directory ADS rejected before source bodies 10 passed
R1 unrelated directory ADS ignored 1 passed
R1 off allowlist 1 passed
F6 dry-run 1 passed
F7 1 passed
F8 dry-run 1 passed
F9 dry-run note 14 passed
F9 dry-run team JSON 4 passed
K7 bare closer 4 passed
K7 quoted key and inline closer 6 passed
K7 JSON closer rejected before staging 1 passed
K7 decoded escaped JSON closer 1 passed
F10 dry-run 1 passed
F25 dry-run with log 1 passed
F25 dry-run without log 1 passed
F19 held lock 2 passed
F21 1 passed
F22 1 passed
F23 1 passed
F34 1 passed
F38 dry-run 1 passed
F43 2 passed
F32 synthetic residue 1 passed
F33 synthetic residue 1 passed
F48 dry-run 1 passed
F53 dry-run exact tuple 1 passed
F53 lowercase SHA-256 spelling 1 passed
F53 same SHA-256 wrong length 1 passed
F53 dry-run changed tuple 3 passed
F53 missing name 1 passed
F51 pre-lock scheduled rejection 1 passed
F53 invalid input 1 passed
F53 unreadable input 1 passed
F53 root unchanged 1 passed
comparison fixture hook 1 passed
F11 retry changed unapproved buffers without staging 1 passed
P3 class counts exclude skipped Note 1 passed
W3 and P3 release staging and lock 1 passed
F42 torn UTF-8 retry 1 passed
P3 accepted retry counted once 1 passed
late addition fixture hook 1 passed
F12 late file counted without capture 1 passed
W3 claim and C4 staged bytes and directory set 1 passed
F53 normal unapproved buffer prevented before any write 1 passed
gate error fixture hook 1 passed
shared gate error fails closed 1 passed
P3 log failure preserves first failure 1 passed
P3 no stale run-line reuse 1 passed
R0 blank fixture path never enumerates source 2 passed
R0 blank trigger never enumerates source 2 passed
R1 out-of-scope junction ignored 1 passed
R1 in-scope junction rejected 1 passed
R1 non-GUID unlisted workspace never entered 1 passed
W1 lock ADS is a structural failure 1 passed
W1 backup junction is a structural failure 1 passed
P3 runs.log ADS preserves primary exit 1 passed
claims ADS fixture hook 1 passed
Cleanup claims.log ADS preserves primary exit and P3 1 passed
C5 source ancestor ADS rejected before comparison body 1 passed
W9 physical drill uses original W1 lease 1 passed
W10 commits the exact manifest once 1 passed
P2 contention preserves published version and run log 1 passed
P3 changed publication refresh is Boolean false 1 passed
W6 unchanged snapshot stops at P2 after exactly 29 days 1 passed
P3 exactly 29 days refresh is Boolean false 1 passed
P3 after 29 days refresh is Boolean true 1 passed
W6 refreshes unchanged snapshot after 29 days 1 passed
W9 rejects V2 approval failure 1 passed
W10 rejects name collision after W9 passes 1 passed
W9 and W10 failure preserve version tree 1 passed
W9 and W10 failure release all staging and drill claims 1 passed
W9 Phase W mismatch rolls back and removes drill data 1 passed
P1 failure preserves W10 commit and records failure 1 passed
P1 write fault has unique target 1 passed
P1 partial release fault fires and rolls back bytes 1 passed
P1 failed release retains matching open claim and manifest 1 passed
P3 records one partial release failure 1 passed
W2 retry closes same claim and preserves committed manifest 1 passed
F49 supplementary invalid expired version blocks all pruning 1 passed
F49 supplementary P3 logs invalid stamp and check only 1 passed
F49 supplementary valid control prunes both expired versions 1 passed
F50 W9 proves the captured subset and records exact missing required path 1 passed
F50 P3 records exact unrestorable path and retention counters 1 passed
F50 standalone restore refuses the incomplete snapshot 1 passed
F40 W9 uses the verified prior copy without filling the snapshot 1 passed
F49 last restorable copy prevents all pruning after publication 1 passed
Exit 0
```

### Restore-Drill.checks.ps1

```text
> powershell.exe -NoProfile -NonInteractive -File artifacts\ws3-bot-memory-2026-12-02\backup\tests\Restore-Drill.checks.ps1
{"assertions":391,"status":"passed"}
Exit 0
```

### Lease-Boundary.checks.ps1

```text
> powershell.exe -NoProfile -NonInteractive -File artifacts\ws3-bot-memory-2026-12-02\backup\tests\Lease-Boundary.checks.ps1
W1 acquisition returns open lease passed
missing lease rejected in validation passed
missing lease preserves lock bytes passed
missing lease preserves journal bytes passed
missing lease preserves foreign lease passed
foreign lease rejected in validation passed
foreign lease preserves lock bytes passed
foreign lease preserves journal bytes passed
foreign lease preserves foreign lease passed
W9 same-root lease acquired passed
W9 same-root lease disposed passed
W9 missing lease rejected in write mode passed
W9 missing lease preserves journal bytes passed
W9 missing lease creates no restore entries passed
W9 missing lease preserves foreign lease passed
W9 disposed lease rejected in write mode passed
W9 disposed lease preserves journal bytes passed
W9 disposed lease creates no restore entries passed
W9 disposed lease preserves foreign lease passed
W9 foreign lease rejected in write mode passed
W9 foreign lease preserves journal bytes passed
W9 foreign lease creates no restore entries passed
W9 foreign lease preserves foreign lease passed
Exit 0
```

### WS3-Gates.checks.ps1

```text
> powershell.exe -NoProfile -NonInteractive -File artifacts\ws3-bot-memory-2026-12-02\backup\tests\WS3-Gates.checks.ps1
Parser 0 errors; allowedFile 5 accept/8 reject; allowedDir 4 accept/3 reject; OQ5 9/9 pinned and 9/9 shape; deny exclusions pass
K1-K7/S1-S5 12/12; K7 short/symbol 10/10; F48 0/8 hits; F10 0/10 hits
Decoded JSON and F25/F44 directory checks pass; F24 manifest omission rejected
Top-level JSON, wrapped scalars, path roots, junction rejection, and exact ownership checks pass; temporary tree removed
Round 4: K7 standalone, quoted-key, inline, and JSON closer checks and 65,536-space comment pass
Round 3: MatchCollection timeout throws and the content gate reports an error
Round 3: SHA-256 case control passes and 65-character U+00AD injection is rejected
Exit 0
```
