# WS3 §14 step 2, install round 1 — Role 1 review

## Conclusion

APPROVED

Track A first-position approval covers the installed copies and setup evidence at the exact receipt pin below. Role 2 review and first-position confirmation remain pending.

## Subject of review

Backend Lead · `ws3/slice4b-publication` · Git HEAD `5aec9807c82cd0f7a8a75233091e959ab40afa84` · `D:\omb-memory-backup`.

| Input | Independently verified SHA-256 |
| --- | --- |
| [Install receipt, round 1](delivery-install-r1.md) | `C6003BBBECC8E58B22986129AC34D2F1C65A86B4B2D360DB426C79F51E3E5CBD` |
| [Amended design r8](../design-r8.md) | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` |
| [Accepted slice 4c delivery](delivery-slice4c-r1.md) | `2766B41E9B22B551F8D11FD14DC501663F71D478570BEC02203B9AA10232BFDC` |

Both [Role 1](review-slice1-r4-role1.md#L5) and [Role 2](review-slice1-r4-role2.md#L4) explicitly approved the amended design at that SHA-256 in slice 1, round 4. The local setup clearance is recorded by the installer as relayed by He. [The accepted slice 4c confirmation](confirm-slice4c-r1-role1.md#L19) supplies the prior synthetic test receipts on the same pins. All four suites exited `0`.

## Review basis

Independent read-back on 2026-12-10 UTC in Windows PowerShell `5.1.26100.10248`.

### §6 — Location, ACL and volume

- `Get-Item` and `Get-ChildItem -Force` found exactly four ordinary directories at `D:\omb-memory-backup`: `bin`, `pending`, `restore-tests`, and `versions`. The root and all seven descendants were free of reparse points. The root is outside Git top level `D:\work\antigravity`.
- `Get-Acl` passed on all eight objects. Each owner SID matched the run account, `S-1-5-21-3904220100-1615774556-1724158737-1001`. The root DACL is protected and canonical, with one explicit Full Control allow rule for that SID (`ContainerInherit, ObjectInherit` and no propagation restriction). Each descendant has one inherited Full Control allow rule for that SID and zero explicit rules. Directory rules propagate to files and subdirectories.
- `icacls.exe D:\omb-memory-backup /T` exited `0`, with eight objects processed and zero failures. It showed one `(OI)(CI)(F)` rule at the root, one `(I)(OI)(CI)(F)` rule on each child directory, and one `(I)(F)` rule on each installed file, all for the same run account.
- `Get-CimInstance Win32_LogicalDisk` showed fixed NTFS on D: with `354871259136` bytes free, above the `500 MB` minimum. The unelevated Shell property `System.Volume.BitLockerProtection` returned raw `Int32:0`, matching the receipt. `Get-Partition` placed C: and D: on physical disk `0`. [Design §6](../design-r8.md#L461) · [Receipt lines 20–44](delivery-install-r1.md#L20).

### §7 — Script pinning and execution policy

`Get-ChildItem -Force` found exactly the three ordinary files below in `bin`. `Get-FileHash` on each installed file and its repository source matched the accepted pin and the install receipt. `Get-Item -Stream '*'` found only `:$DATA` on each installed file. Static `Parser.ParseFile` reported zero errors for each.

| Installed file | Bytes | SHA-256 |
| --- | ---: | --- |
| `Backup-BotMemory.ps1` | 47358 | `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC` |
| `Restore-Drill.ps1` | 39796 | `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C` |
| `WS3-Gates.ps1` | 17330 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |

`Get-ExecutionPolicy` returned `Unrestricted`, which meets the §7 setup check. [Design §7](../design-r8.md#L492) · [Receipt lines 10–18 and 44](delivery-install-r1.md#L10).

### §14 — Step 2 containment and Git status

- `Get-ChildItem -Force` returned zero entries in each of `versions`, `pending`, and `restore-tests`. `Test-Path` returned `False` for `run.lock`, `runs.log`, and `claims.log`.
- `Get-ScheduledTask` returned zero matches when filtering `TaskName` **or** `TaskPath` for `*MemoryBackup*`. The receipt separately records zero matches before and after installation. Registration and the later live checks remain pending under [design §14](../design-r8.md#L789). This review used read-only metadata, hashing and static parsing. Execution evidence is outside step 2.
- The installer reports a zero Git status delta before writing the receipt. That historical result is receipt evidence. The receipt contains no raw pre-install snapshot for independent comparison. Before writing this verdict, `git --no-optional-locks status --porcelain=v1 --untracked-files=all` showed zero tracked changes and one untracked WS3 install receipt at `businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-install-r1.md`. [Receipt lines 46–49](delivery-install-r1.md#L46).
- The independent pre-write and post-write Git status comparison for this review showed exactly one added status row, the untracked verdict at `businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-install-r1-role1.md`.

## Remediation items

None.

