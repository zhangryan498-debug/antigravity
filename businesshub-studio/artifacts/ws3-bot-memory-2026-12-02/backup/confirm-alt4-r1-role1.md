# WS3 4a-alt4 Round 1 Role 1 confirmation

## Conclusion

**APPROVED.** Role 1 confirms Track A Round 1 acceptance of the synthetic WS3 Option C shared W1 lock and Phase R startup slice. Both reviewers explicitly approved the same delivery revision in Round 1.

## Subject of review

Backend Lead · `ws3/slice4b-publication`

| Round 1 record | SHA-256 |
| --- | --- |
| [Delivery](delivery-alt4-r1.md) | `36804C0E8F72427A518011A9EA116A96DB740E61818AFEBDC1F0A00D87BB9591` |
| [Role 1 first-position approval](review-alt4-r1-role1.md) | `6C79204EC9D00E60E7B6E6CBAC1A499C867163A2C1F8F42161ABB455003F416E` |
| [Role 2 independent cross-review approval](review-alt4-r1-role2.md) | `DC527AC9406033C854117E8F869DFE5B125E523EE3E2F00D21C130D75A573A7E` |

## Review basis

`Get-FileHash -Algorithm SHA256` matched all three submitted digests. The Role 1 receipt records `APPROVED` at line 5 and identifies the delivery digest at line 10. The Role 2 receipt records `APPROVED` on that same delivery digest at line 4 and identifies the Role 1 review digest at line 9. Both list zero remediation items.

The delivery records three fresh Windows PowerShell 5.1 runs per harness. Role 1 independently ran each harness once, and Role 2 independently ran each three times. The pinned receipts record exit `0` for every run and the following assertion counts.

| Harness | Assertions per run |
| --- | ---: |
| WS3-Gates | 279 |
| Lease-Boundary | 23 |
| Restore-Drill | 407 |
| Backup-BotMemory | 267 |
| Option-C-Startup | 44 |

## Remediation items

None.

## Verification limits

- Phase R verification traces script-level filesystem call sites in fresh PowerShell processes using synthetic roots. The covered Backup startup cases recorded the launcher and sibling gate import as the two Phase R paths. Kernel/ETW-level Phase R I/O and live execution remain unverified.
- Real file-symlink rejection for `run.lock` and the approval input remains unverified. The isolated PowerShell 5.1 probe exited `1` with `Administrator privilege required for this operation.`
- Test results in this confirmation come from the pinned delivery and reviewer receipts.
