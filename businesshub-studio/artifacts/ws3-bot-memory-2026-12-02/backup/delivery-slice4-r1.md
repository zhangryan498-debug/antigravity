# WS3 §14 step 1 slice 4 round 1 preflight

**Status: blocked before implementation and review. Hold §14 step 2.**

The slice 3 delivery SHA-256 is `BF8DF891EB607C158C91C0A338B65914E1E5235BCE5F7B3CAD48A2B1F59F9616`. Its six script and harness pins and both review receipt hashes matched the assignment. This preflight supersedes none of those pins.

- [Backup W1](Backup-BotMemory.ps1#L543) opens or creates the lock as a raw stream. The [reviewed drill lease](Restore-Drill.ps1#L145) only opens a pre-existing file. Capture needs first-run creation semantics and must preserve its W1 contention exit 4 and P3 disposal boundary.
- [Backup W5](Backup-BotMemory.ps1#L624) stops at exit 9. There is no W9 caller or P2 retention branch to wire. The [approved capture delivery](delivery-slice2-r3.md#L33) defers W5 history, W6–W10, and P1–P2. W9 requires a finalized, verified pending manifest. P2 requires a published primary and a computed retention set. [Current preflight](Backup-BotMemory.ps1#L523) also blocks non-fixture backup pending protected approval integration.
- [Restore dispatch](Restore-Drill.ps1#L696) requires a lease for pending versions and rejects an expressly supplied lease for published versions. A retention-specific invocation must distinguish P2 from standalone published validation, which currently has a read-only lease-free contract. The assistant's additional harness exercises **pending** validation, so it is preflight evidence only.
- The [r8 sign-off](../signoff-r8-role2.md#L8) and assignment named SHA-256 `E67E030576F06FBF782BE66A27A5A23B183033A98C55A946A71D8EC97DDE12A8`. The local [r8 file](../design-r8.md) is 126,789 bytes and hashes to `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94`, matching slice 3. LF normalization yielded the same hash. Confirm the governing design pin before implementing the missing stages or changing install scripts.

## Verification

Fresh Windows PowerShell 5.1 processes with `-NoProfile -NonInteractive` ran each harness once, using synthetic inputs. All exited 0. Gates count uses a command breakpoint on `Assert-Check`. Capture count sums the harness's per-case totals. Restore reports its own total.

| Harness | Passing assertions |
| --- | ---: |
| WS3-Gates | 218 |
| Backup-BotMemory | 208 |
| Restore-Drill | 391 |
| Lease-Boundary (assistant's additional pending checks) | 9 |

Post-check: `Test-Path D:\omb-memory-backup` returned `False`. No scheduled tasks matched `WS3|BotMemory|OpenMausBot.*Backup`. No live memory was opened, no scripts were installed, and no review of slice 4 was requested.

## Observed baseline SHA-256

| File | SHA-256 |
| --- | --- |
| WS3-Gates.ps1 | F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7 |
| Backup-BotMemory.ps1 | 553B75E5BD1093C6E03CBBABC029D3A70DBF517EDA9CB0D6F5D7A193898B294C |
| Restore-Drill.ps1 | 7272015E05AD377D7F089ED2BFB39C6F6A26B7F9A0729B4D5262A6FB4F826411 |
| tests/WS3-Gates.checks.ps1 | CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42 |
| tests/Backup-BotMemory.checks.ps1 | 90CD96AB6A4DA14D31C7A4788D7C5EC830C858B806A2636A451B92CFA40A092F |
| tests/Restore-Drill.checks.ps1 | A96386C8BF970BE59371CBDC5090AAB09B2FA8157B132FCD6C5318F9341BBBBD |
| tests/Lease-Boundary.checks.ps1 | E0DEF321F3968B5D15FE0986396A877BC7334ABF77439233E0C374556F14F1F8 |

Once the governing pin is established, start with synthetic W1 acquisition, preserving create-if-absent and contention behavior. Stage the missing history and publication phases ahead of W9 integration, then implement the P2 guard and prove its lease behavior before any install.
