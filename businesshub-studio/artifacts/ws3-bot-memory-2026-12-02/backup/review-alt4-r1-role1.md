# WS3 4a-alt4 Round 1 Role 1 review

## Conclusion

**APPROVED** for the synthetic shared W1 lock and Phase R slice. Track A acceptance requires Role 2 cross-review and Role 1 confirmation on the same delivery hash.

## Subject of review

- Backend Lead · `ws3/slice4b-publication` · `delivery-alt4-r1.md`
- Delivery SHA-256 `36804C0E8F72427A518011A9EA116A96DB740E61818AFEBDC1F0A00D87BB9591`

## Review basis

- `Get-FileHash -Algorithm SHA256` matched the delivery and all 12 source, harness, and governing artifact pins in `delivery-alt4-r1.md:5–14,34–40`. The linked implementation gap list also matched the pin in `delivery-alt3-r1.md:11`. The Windows PowerShell 5.1 parser returned zero errors for the three implementation scripts and all five harnesses.
- `WS3-Gates.ps1:177–195,273–313,355–375,394–412` checks the volume-to-root chain, backup-root streams, and the regular default-stream lock. The shared helper opens the lock for exclusive read/write access, compares the opened handle's volume, file ID, and canonical path, and repeats the structural check. An independent synthetic fault at the second structural check preserved the `altStreams` failure category and allowed an immediate exclusive reopen after the helper threw.
- `Backup-BotMemory.ps1:571–606,912–945` calls the helper directly at W1 after successful R2 and R3. A lock open refusal exits `4` and a structural rejection exits `8`. Neither path writes a P3 row. `tests/Backup-BotMemory.checks.ps1:118–161,322–328,610–624` covers lock creation, separate manual and scheduled contenders during P3, exclusive reopen after P3, and rejection of a named stream and a backup-root junction.
- `Restore-Drill.ps1:497–570,663–677` refuses both independent lock switches in the live branch before backup-data access. Common startup initializes native support before native-dependent checks. Standalone scratch restore checks approval before acquiring the existing lock. In-process drills verify the caller's current same-root lease. The startup and lease harnesses cover fresh-process scratch restore and refusal of missing, foreign, or disposed caller leases.
- `tests/Option-C-Startup.checks.ps1:10–80,94–145,184–228` checks the two allowed bootstrap reads in fresh `-NoProfile` processes for manual and scheduled startup, F20, F22, and readable R2 mismatch with prior P3 rows. It checks the prior log hash stays intact after both mismatches. The provider, .NET, and native metadata controls each caused the trace assertion to exit `17` while the backup command itself exited `0`.

The delivery records three fresh Windows PowerShell 5.1.26100.10248 runs for each harness. I independently reran each harness once with `powershell.exe -NoProfile -NonInteractive -File` using the pinned copies.

| Harness | Recorded result per run, 3 runs | Role 1 rerun |
|---|---|---|
| WS3-Gates | 279 assertions, exit 0 | 279 assertions, exit 0 |
| Lease-Boundary | 23 assertions, exit 0 | 23 assertions, exit 0 |
| Restore-Drill | 407 assertions, exit 0 | 407 assertions, exit 0 |
| Backup-BotMemory | 267 assertions, exit 0 | 267 assertions, exit 0 |
| Option-C-Startup | 44 assertions, exit 0 | 44 assertions, exit 0 |

Read-only live verification matched all three installed script hashes. It showed one disabled root task, last result `267011`, principal `28030` with `Interactive` logon and `Limited` run level, zero version directories, and absent run log and approval file.

## Remediation items

None.

## Verification limits

The Phase R trace covers script-level call sites. Live execution and kernel-level I/O were outside this review. File-symlink rejection remains unverified because the reported probe required administrator privileges.
