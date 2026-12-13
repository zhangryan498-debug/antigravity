# WS3 4a-alt5 Round 1 delivery

Local, uncommitted source copies on `ws3/slice4b-publication`. Scope is synthetic approval provenance and P2 rotation coverage. Track A reviews are pending.

## Design and file SHA-256 pins

- `../design-r8.md` — `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94`
- `design-r8-amendment-s3c-draft.md` — `C9E08DCADB4FB88FB7B5031C095FE88F47B91C2FB46EA917BB97831A7E76B982`
- `delivery-alt4-r1.md` — `36804C0E8F72427A518011A9EA116A96DB740E61818AFEBDC1F0A00D87BB9591`
- `Backup-BotMemory.ps1` — `44F127B99495DB453570F0F3929560D275A361B021D7551DF2E59A8074F65F4D`
- `Restore-Drill.ps1` — `B3EC4F98B8F450B027D856EF95936C4C3594B79DAF0446906DCC1C2912E90BA0`
- `WS3-Gates.ps1` — `AC36A543FDEB9343DA088C414D7478A62106CAAF92EBC63B762FD59ABCAD4D49`
- `tests/Backup-BotMemory.checks.ps1` — `133E36CC72A1BAABD6B233FEF4F03E23955910B449552490EB3C56F47512EF23`
- `tests/Restore-Drill.checks.ps1` — `14A66400A0F71D6A62BC895EAE8F27F28488B0FFD01ECFFF77744A40ED2FDC54`
- `tests/Option-C-Startup.checks.ps1` — `6178A1AA4CD8040EB5780E93A034DF5DAEC8301C85529A0846F352DD794A6A77`
- `tests/Lease-Boundary.checks.ps1` — `1A3E18E9A0296117BEAB9D745B2C23DA3A5E0C03895BCDE1589C3B7392288918`
- `tests/WS3-Gates.checks.ps1` — `709031629E46C93BF7BCF59D16019B51B38DE380FE16379E4BAEC722E89DB840`

## Behavior and compatibility

- Backup writes the admitted raw-byte SHA-256 from its R2 approval snapshot to `approvalSha256` in every new schema-3 manifest. Existing stdout and P3 capture-digest reporting already use the same snapshot.
- Restore Phase V requires a string of exactly 64 hexadecimal characters. Missing or malformed values fail with exit 9 and `missingOrMismatch` before any restore target is created. A pre-slice schema-3 manifest without this field is rejected. The installed version count is zero.
- The s3c amendment defines the manifest value as capture provenance. P2 uses Phase V with current exact tuples even when the capture digest differs. A tuple-preserving approval rotation allowed validation of the retained newest version and pruning of both eligible expired copies. The newest manifest hash stayed unchanged. After a tuple withdrawal, the newer complete version published, the expired candidate failed current admission, and the existing P2 guard stopped pruning with exit 9. The expired version stayed byte-identical.
- Restore fixtures cover a missing field, a non-string, a short digest and non-hex characters. Startup fixtures and the Backup publication helper independently compare published manifest digests with the fixture approval file.

## Synthetic verification

Each run used a fresh Windows PowerShell 5.1.26100.10248 process via `powershell.exe -NoProfile -NonInteractive -File tests/<suite>.checks.ps1`.

| Suite | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| Backup-BotMemory | 279 assertions, exit 0 | 279 assertions, exit 0 | 279 assertions, exit 0 |
| Restore-Drill | 427 assertions, exit 0 | 427 assertions, exit 0 | 427 assertions, exit 0 |
| Option-C-Startup | 46 assertions, exit 0 | 46 assertions, exit 0 | 46 assertions, exit 0 |
| WS3-Gates | 279 assertions, exit 0 | 279 assertions, exit 0 | 279 assertions, exit 0 |
| Lease-Boundary | 23 assertions, exit 0 | 23 assertions, exit 0 | 23 assertions, exit 0 |

## Live read-back

Read-only snapshots matched before and after. The root OpenMausBot-MemoryBackup task is Disabled, enabled false, LastTaskResult 267011, principal 28030, Interactive, Limited. The versions directory has zero entries. The run log and approval file are absent. Installed bin SHA-256:

- `Backup-BotMemory.ps1` — `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC`
- `Restore-Drill.ps1` — `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C`
- `WS3-Gates.ps1` — `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7`

Live activation and live approval rotation remain outside this synthetic evidence. Track A requires Role 1 review, Role 2 review and Role 1 confirmation on this delivery's SHA-256.
