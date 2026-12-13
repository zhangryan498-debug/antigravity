# WS3 4a-alt5 Round 1 Role 1 review

## Conclusion

**APPROVED** for Track A Round 1 Role 1. The submitted slice records the admitted approval digest in schema-3 manifests and revalidates retained data against the current exact approval tuples.

## Subject of review

- Backend Lead · `ws3/slice4b-publication` · local source copies · `delivery-alt5-r1.md`
- Delivery SHA-256 `4F59D8FABC3B286ADC9B579920071760E16259B70318A13DDB571ADB8CAF998C`
- The branch HEAD was `5aec9807c82cd0f7a8a75233091e959ab40afa84`. The delivery and file hashes identify this review revision.

## Review basis

- The exact delivery hash and all 11 cited pins matched, including design r8, the s3c draft amendment, the preceding delivery, three implementation scripts, and five harnesses. The Windows PowerShell 5.1 parser reported zero errors across those eight scripts.
- `WS3-Gates.ps1:250–265` hashes the raw approval bytes and returns the digest with the verified snapshot. R2 parses those same bytes in `Backup-BotMemory.ps1:575–584`. Its schema-3 manifest builder writes `approvalSha256` from that snapshot at `Backup-BotMemory.ps1:768–789`. W10 verifies the staged manifest hash before moving the version into place at `Backup-BotMemory.ps1:819–833`. The publication harness checked the digest on nine publications. The startup harness checked each fixture version against its approval file digest at `tests/Option-C-Startup.checks.ps1:182–206`.
- `Restore-Drill.ps1:296–320,580–629` requires the field and a string of exactly 64 ASCII hexadecimal characters in Phase V before a restore target can be claimed or created. The missing-field, number, short-string, and non-hex fixtures returned exit `9` with `missingOrMismatch`, zero target entries, and unchanged claims. Those assertions are in `tests/Restore-Drill.checks.ps1:16–23,36–40,397–407`.
- The s3c amendment treats the stored digest as capture provenance. `Restore-Drill.ps1:537–546,275–289,401–426` loads the currently pinned approval snapshot and checks names and exact payload tuples against it. `Backup-BotMemory.ps1:694–708,844–898` validates history, expired candidates, and the proposed retained set before pruning. The tuple-preserving rotation in `tests/Backup-BotMemory.checks.ps1:854–894` changed the approval bytes, kept the newest manifest hash, and pruned both eligible expired versions. The withdrawal case at lines 896–908 published the new complete version, then returned P2 exit `9` with `pruneInvalidCheck=admissionFailures`, zero prunes, and a byte-identical expired version.

The delivery lists three runs per suite. I independently ran each suite once with `powershell.exe -NoProfile -NonInteractive -File` on Windows PowerShell `5.1.26100.10248`. All five fresh results matched the reported counts and exit codes.

| Suite | Submitted result per run | Role 1 rerun |
|---|---|---|
| Backup-BotMemory | 279 assertions, exit 0 | 279 assertions, exit 0 |
| Restore-Drill | 427 assertions, exit 0 | 427 assertions, exit 0 |
| Option-C-Startup | 46 assertions, exit 0 | 46 assertions, exit 0 |
| WS3-Gates | 279 assertions, exit 0 | 279 assertions, exit 0 |
| Lease-Boundary | 23 assertions, exit 0 | 23 assertions, exit 0 |

Read-only live verification matched all three installed script hashes reported in the delivery. The task was `Disabled`, enabled `False`, with last result `267011` and principal `28030` (`Interactive`, `Limited`). The versions directory had zero entries and the run log and approval input were absent.

## Remediation items

None.

## Verification limits

A schema-3 manifest from before this slice without `approvalSha256` is rejected. The empty installed versions directory means this compatibility change has no existing installed versions to migrate. Live activation and live approval rotation remain unverified. Track A acceptance still requires Role 2 review and Role 1 confirmation on the same delivery digest.
