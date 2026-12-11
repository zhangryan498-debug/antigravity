# WS3 Option C implementation · alt3, Track A review round 2

**Status:** Synthetic approval admission slice verified on local branch `ws3/slice4b-publication`. The source copies and this receipt are uncommitted. Track A review round 2 is pending.

## Governing pins

- `../design-r8.md` — `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94`
- `../design-r8-amendment-k7.md` — `3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99`. Decoded K7 pin — `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4`.
- `design-r8-amendment-f39.md` — `F965DA6AD3D80DCE8E347DB38ADDE64DA1F3285687F95EACF80E2D4C79AC29EE`
- `design-r8-amendment-s3c-draft.md` — `C9E08DCADB4FB88FB7B5031C095FE88F47B91C2FB46EA917BB97831A7E76B982`
- `step4a-alt2-scriptgaps.md` — `6F0A8C5296A7662335284D7DFC8FE41E34EEB3B9C11A0299D2958DB45844862E`
- `step4a-alt2-confirm-role1.md` — `A39B5F2AE2C9B984202963503726561FB0B1E369028127BC82292E2136426F15`

## Round 1 remediation

Role 1 rejected the previous delivery at SHA-256 `3EA5CFC7DC85E71ECD2B902A62D8565E56B963BEC5E1D70D1788D7B2CB03DD24`. The rejection receipt had SHA-256 `56ABD323EFB1A6BFCC722A69F1109E92C2EEEC49C24585DB1EB8F9497D658E5A`.

The required item at former lines 7, 9 and 10 is addressed by the three full, recomputed r8, F39 and Option C digests above. The r8 and K7 paths now resolve relative to this receipt. All six governing file hashes and all seven previously tested file hashes were rechecked. This is a receipt-only correction. The recorded 12 test results still apply to the same seven source and fixture hashes.

## Implemented gap locations and fixtures

| Gap | Source | Synthetic assertion |
|---|---|---|
| Fixed approval path, separate digest, guarded raw-byte snapshot | `WS3-Gates.ps1:199–269,273,327–349` | `tests/WS3-Gates.checks.ps1:279–359`: exact bytes and uppercase pin, whitespace mismatch, malformed or missing pin, missing or locked input, roots, directory leaf, reparse, streams, and a matching-byte redirection installed after preflight. |
| Backup R2 pins before decoding and preserves exit 2 and exit 8 | `Backup-BotMemory.ps1:143,519–583` | `tests/Backup-BotMemory.checks.ps1:397–450`: match, manual and scheduled mismatches, malformed pin, missing file, missing-name case, zero source opens and unchanged backup tree on refusal. |
| Resolve drill path in Phase R and bind fixture arguments at invocation | `Backup-BotMemory.ps1:465–479,504` | `tests/Backup-BotMemory.checks.ps1:727–741`: altered authority rejects W9 with no publication or scratch entries. Complete Phase R provider/.NET/native instrumentation remains due. |
| Backup stdout and lease-gated P3 approval digest | `Backup-BotMemory.ps1:575–583,936` | `tests/Backup-BotMemory.checks.ps1:397–450,727–741`: readable mismatch emits observed digest only to stdout. W9 failure row and stdout preserve the R2 digest by run ID and trigger. Manifest field remains due. |
| Phase V authority before version, journal or target access | `Restore-Drill.ps1:56,509–563` | `tests/Restore-Drill.checks.ps1:102–112,413–458`: fresh validate-only and scratch match. Mismatch, malformed pin, missing input and reparse leaf return 9 with unchanged claims and zero target entries. `tests/Restore-Drill.checks.ps1:536–555` checks one snapshot across primary and fallback. |
| Move restore native initializer and keep the fixture lease surface exercised | `WS3-Gates.ps1:273+`, `Restore-Drill.ps1:526–547` | `tests/Lease-Boundary.checks.ps1:13–51`: missing, foreign and disposed leases reach lease checks under matching authority. Direct internal W1 acquisition and fresh live-branch simulation remain due. |

`-FixtureApprovalSha256` applies only within the isolated OS-temp fixture boundary. The live digest remains unset pending the separate reviewed authority revision. Approval schema stays 1 and the current manifest format is preserved in this slice.

## Verification

Each cell lists the assertion count and process exit from a fresh Windows PowerShell 5.1 process launched with `powershell.exe -NoProfile -NonInteractive -File tests/<harness>.checks.ps1`. SHA-256 checks before and after the batch matched all seven tested files below.

| Harness | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| WS3-Gates.checks.ps1 | 279 assertions, exit 0 | 279 assertions, exit 0 | 279 assertions, exit 0 |
| Backup-BotMemory.checks.ps1 | 267 assertions, exit 0 | 267 assertions, exit 0 | 267 assertions, exit 0 |
| Restore-Drill.checks.ps1 | 407 assertions, exit 0 | 407 assertions, exit 0 | 407 assertions, exit 0 |
| Lease-Boundary.checks.ps1 | 23 assertions, exit 0 | 23 assertions, exit 0 | 23 assertions, exit 0 |

Backend Assistant supplied the common approval fixtures. Backend Lead accepted the fixture work after replacing the privilege-dependent file symlink with a junction at the leaf and adding a deterministic parent redirection after preflight. The latter points to the exact pinned bytes and is refused before hashing. The file-symlink variant remains unverified on this host.


## Local baseline and current source file SHA-256

| File | Before | At receipt |
|---|---|---|

| Backup-BotMemory.ps1 | A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC | 3442C2767D04E67F40E203BC53DB3122A17895E067D9DC3E699A1977E6D8195B |
| Restore-Drill.ps1 | 605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C | BD5278B77E2EF94DF2C489F6E775F42BCC2ADD5155D8724F5316CECFBC9E27C5 |
| WS3-Gates.ps1 | F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7 | 8919FA993CEDA0222384C0BC5036EEA7AB738263E9317259308EF328C4A04453 |
| tests/Backup-BotMemory.checks.ps1 | EEF184F01B68163EDAA0B3AA238BFECA425E2B8352298B91166C0D9E2E2DC806 | A5765E386A513D09FE4AA43CF2593658866C87227AB6B30052582C61CC8BA5E8 |
| tests/Restore-Drill.checks.ps1 | A96386C8BF970BE59371CBDC5090AAB09B2FA8157B132FCD6C5318F9341BBBBD | 4C5FB236A59059282C37E5503579F57242E8FAB05F934EA0323420076840BA4D |
| tests/Lease-Boundary.checks.ps1 | F8571B5109AF46DA8805DE4FC3E97E849894DB5134A8507B25699C7724515EC7 | 1A3E18E9A0296117BEAB9D745B2C23DA3A5E0C03895BCDE1589C3B7392288918 |
| tests/WS3-Gates.checks.ps1 | CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42 | 709031629E46C93BF7BCF59D16019B51B38DE380FE16379E4BAEC722E89DB840 |
| delivery-alt3-r1.md | Absent | The digest is recorded separately from its own bytes. |

## Read-only live read-back

Before and after: task Disabled / disabled / 267011 / 28030 Limited, 0 versions, runs.log absent, approval absent. Final values: Disabled / enabled=False / 267011 / 28030 Limited, versions=0, runs.log present=False, approval present=False. Final design-r8.md hash: 5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94.

| Installed script | Before and after SHA-256 |
|---|---|
| Backup-BotMemory.ps1 | A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC |
| Restore-Drill.ps1 | 605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C |
| WS3-Gates.ps1 | F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7 |


## Remaining scope

Track A review proceeds in order: Role 1, Role 2, Role 1 confirmation on one delivery hash.

Next implementation group: shared W1 lock routine with fresh-process startup and Phase R instrumentation, followed by schema-3 provenance/pending-capture validation and the P2 authority-change fixture.

Ryan's shared-28030 decision and reviewed live approval pin remain activation gates. This work used source copies and synthetic fixtures only.
