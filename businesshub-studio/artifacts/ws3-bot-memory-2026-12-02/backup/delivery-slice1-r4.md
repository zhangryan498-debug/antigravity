# WS3 step 1 slice 1 round 4 delivery

## Remediation evidence

1. [Timeout fixture](tests/WS3-Gates.checks.ps1#L109-L125) uses `('a' * 64) + '!'` with the substitute K7 pattern. The direct `MatchCollection.get_Count()` assertion checks for `RegexMatchTimeoutException`. The gate assertion checks `errors=1` and `total=0`.
2. [K7 amendment](../design-r8-amendment-k7.md#L7) records the quoted-key bare closer exception. [Design lines 33](../design-r8.md#L33) and [210](../design-r8.md#L210) point to the amendment. [Harness lines 86–99](tests/WS3-Gates.checks.ps1#L86-L99) assert four standalone positives at one hit each, three quoted-key and three inline negatives at zero hits and zero errors, and the valid JSON closer value in both raw and structured checks.
3. [Role 2 metadata](k7-convergence-role2.md#L140) records 978 characters. The decoded K7 pin has 978 UTF-8 bytes and SHA-256 `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4`. Ordinal equality passed against both convergence records and the governing amendment.

From the WS3 artifact directory, `powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup\tests\WS3-Gates.checks.ps1` exited `0, 0, 0` in three fresh Windows PowerShell 5.1 processes. `Select-String` with pattern `\b9[7]7\b` found zero stale annotations in the six files below. The parent round 3 reviews preserve the historical finding. `Test-Path -LiteralPath 'D:\omb-memory-backup'` returned `False`. `Get-ScheduledTask` returned zero tasks named `OpenMausBot-MemoryBackup`.

## Files for both reviewers

Paths are relative to the WS3 artifact directory.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| backup/WS3-Gates.ps1 | 17330 | F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7 |
| backup/tests/WS3-Gates.checks.ps1 | 15604 | CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42 |
| design-r8-amendment-k7.md | 2198 | 3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99 |
| design-r8.md | 126789 | 5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94 |
| backup/k7-convergence-role2.md | 15546 | FFB82C60FB5E9C1538F554E66EE913BAB6B3F65CBBFC657D826EE39C013DE810 |
| backup/k7-convergence-role1.md | 7091 | CD6A22D8834DCBDE974A8FB8D107AB034AB49E41CCCFA690DF97BD64BD67252D |

