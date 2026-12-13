# WS3 Option C shared W1 lock · 4a-alt4, round 1

Status: synthetic verification complete on `ws3/slice4b-publication`. Source copies and receipt are uncommitted. This revision is submitted for Track A round 1.

## Governing and implementation SHA-256 pins

- `../design-r8.md` — `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94`
- `design-r8-amendment-f39.md` — `F965DA6AD3D80DCE8E347DB38ADDE64DA1F3285687F95EACF80E2D4C79AC29EE`
- `design-r8-amendment-s3c-draft.md` — `C9E08DCADB4FB88FB7B5031C095FE88F47B91C2FB46EA917BB97831A7E76B982`
- `delivery-alt3-r1.md` — `FBDCD842CA3F172870A9F4227DA36250E2A153AA71B671302849366E71DE7F4E`
- `Backup-BotMemory.ps1` — `E1378CE079D6EBED9A84369ECCB487B9E29AF109A34B4070E458B3FD95AAC5AB`
- `Restore-Drill.ps1` — `5AE55528F680FC292DA96C9C5DB63F1C41FB396D1923884C586AA6C92634E49A`
- `WS3-Gates.ps1` — `AC36A543FDEB9343DA088C414D7478A62106CAAF92EBC63B762FD59ABCAD4D49`
- `tests/Option-C-Startup.checks.ps1` — `4EA45931A53146755ABA2E7F79B95FDAEC5CF3CEE7CBCD52DFD67270E7BCFE30`

## Interface and behavior

- Backup calls `Open-Ws3RunLockLease -BackupRoot $backup -Create` internally at W1 after R2 and R3. The helper returns one exclusive read/write lease for the same root. Backup owns it through P3, then disposes it. Backup reports exit 4 when the lock cannot open and exit 8 for rejected structure.
- The shared helper checks the volume-to-root chain, directory streams, the regular default-stream lock, and the opened file's name and identity. It repeats structure checks after opening and disposes the lease on any post-open failure. Restore uses the helper for the existing-lock path after Phase V and keeps the fixture-only acquisition switches. The public command arguments and manifest format are preserved.
- `tests/Option-C-Startup.checks.ps1` runs each simulated live-branch case in a fresh Windows PowerShell 5.1 process with the native types initially absent. The test substitutes synthetic roots and the fixture pin in temporary script copies under a synthetic `backup/bin`. It traces script-level path arguments and filesystem-object metadata before W1 and accounts for the launcher and sibling gate import. It checks successful manual and scheduled starts, F20, F22, standalone scratch restore with the existing lock, switch refusal and R2 mismatch with prior P3 rows present. Three negative controls each make the same trace assertion reject a provider, .NET or native metadata probe. This is script-level tracing, with derived native operations accounted for at the PowerShell call site rather than by a kernel trace.

## Verification

Each result comes from a fresh process launched with `powershell.exe -NoProfile -NonInteractive -File tests/<harness>.checks.ps1`. The process version is 5.1.26100.10248. The first two Restore runs and first Startup run were recorded in the implementation turn. The continuation completed the third Restore run, two Startup runs and a new three-run Backup batch after the earlier batch receipt expired. Source, harness and design digests matched before and after the continuation.

| Harness | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| WS3-Gates | 279 assertions, exit 0 | 279 assertions, exit 0 | 279 assertions, exit 0 |
| Lease-Boundary | 23 assertions, exit 0 | 23 assertions, exit 0 | 23 assertions, exit 0 |
| Restore-Drill | 407 assertions, exit 0 | 407 assertions, exit 0 | 407 assertions, exit 0 |
| Backup-BotMemory | 267 assertions, exit 0 | 267 assertions, exit 0 | 267 assertions, exit 0 |
| Option-C-Startup | 44 assertions, exit 0 | 44 assertions, exit 0 | 44 assertions, exit 0 |

SHA-256 of unchanged harnesses exercised by this revision:

- `tests/Backup-BotMemory.checks.ps1` — `A5765E386A513D09FE4AA43CF2593658866C87227AB6B30052582C61CC8BA5E8`
- `tests/Restore-Drill.checks.ps1` — `4C5FB236A59059282C37E5503579F57242E8FAB05F934EA0323420076840BA4D`
- `tests/Lease-Boundary.checks.ps1` — `1A3E18E9A0296117BEAB9D745B2C23DA3A5E0C03895BCDE1589C3B7392288918`

Backend Assistant's isolated real-file symlink probe on PowerShell 5.1 exited 1 with “Administrator privilege required for this operation.” The unchanged `tests/WS3-Gates.checks.ps1` digest was independently rechecked as `709031629E46C93BF7BCF59D16019B51B38DE380FE16379E4BAEC722E89DB840`. File-symlink rejection remains unverified.

## Live read-back

Read-only checks before and after: one root task, Disabled, enabled false, LastTaskResult 267011, principal 28030, Interactive, Limited. Zero versions. The run log and the live approval file are absent. Installed script SHA-256 values matched before and after:

- `Backup-BotMemory.ps1` — `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC`
- `Restore-Drill.ps1` — `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C`
- `WS3-Gates.ps1` — `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7`

Track A review proceeds in order from Role 1 review to Role 2 cross-review and Role 1 confirmation, all pinned to this receipt's SHA-256. Live activation is outside the scope of this slice.
