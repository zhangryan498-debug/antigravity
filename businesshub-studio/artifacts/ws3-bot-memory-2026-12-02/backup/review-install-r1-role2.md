# WS3 §14 step 2, install round 1 — Role 2 review

## Conclusion
- APPROVED — Track A second-position Role 2 verdict on WS3 §14 step 2 install round 1 (`0` remediation items). Covers the installed `D:\omb-memory-backup` layout, ACLs, pinned scripts, and containment evidence at the exact artifact hashes below; final Track A confirmation by Role 1 remains pending (routed by Backend Lead).

## Subject of review
- Backend Lead · `ws3/slice4b-publication` · Git HEAD `5aec9807c82cd0f7a8a75233091e959ab40afa84` · `D:\omb-memory-backup`

| Artifact | Bytes | Independently verified SHA-256 | Role in review |
| --- | ---: | --- | --- |
| [delivery-install-r1.md](delivery-install-r1.md) | 3060 | `C6003BBBECC8E58B22986129AC34D2F1C65A86B4B2D360DB426C79F51E3E5CBD` | Incoming step 2 install receipt (round 1) |
| [review-install-r1-role1.md](review-install-r1-role1.md) | 5018 | `EE198F71289BC87D7FC6C70EBEA8C15552195630F5A516F3A588FDB30387E84F` | Incoming Role 1 first-position `APPROVED` verdict |
| [design-r8.md](../design-r8.md) | 126789 | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` | Governing design (§6, §7, §14), approved by Role 1 & Role 2 in slice 1 r4 |
| [delivery-slice4c-r1.md](delivery-slice4c-r1.md) | 10050 | `2766B41E9B22B551F8D11FD14DC501663F71D478570BEC02203B9AA10232BFDC` | Accepted slice 4c r1 delivery supplying the 3 runtime script pins |
| [confirm-slice4c-r1-role1.md](confirm-slice4c-r1-role1.md) | 2924 | `A6F6E42668ED3D357D19F92359B4384C2AF6021506D805FD5F190C128D8167B6` | Track A final acceptance confirmation for slice 4c r1 (all 4 synthetic suites exit `0`) |

- Slice 1 round 4 design approvals verified on disk: [review-slice1-r4-role1.md](review-slice1-r4-role1.md) (`77B2F96961BCC33F53FF6624AD7ED80E7B9DDDFA00029F3B4AA18538BD55EF70`) and [review-slice1-r4-role2.md](review-slice1-r4-role2.md) both explicitly record `APPROVED` for `design-r8.md` SHA-256 `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94`.
- Incoming Role 1 review ([review-install-r1-role1.md](review-install-r1-role1.md#L5), [L53](review-install-r1-role1.md#L53)) states `APPROVED` with `None.` remediation on the identical receipt, design, slice 4c, and installed script SHA-256 pins.
- Local setup authorization with run-account-only ACL is recorded as Ryan's clearance relayed by He ([delivery-install-r1.md](delivery-install-r1.md#L8)).

## Review basis

Independent read-only audit conducted on 2026-12-10 in Windows PowerShell `5.1.26100.10248` under current run account `文和\28030` (`S-1-5-21-3904220100-1615774556-1724158737-1001`). No installed scripts were executed, no live bot data was opened, and neither `D:\omb-memory-backup` nor Task Scheduler was mutated.

### 1. §7 & §14 step 2 — Installed `bin\` 3-file set, SHA-256 pins, streams, syntax, and execution policy

Checked against [design-r8.md §7](../design-r8.md#L492-L518), [design-r8.md §14](../design-r8.md#L789-L799), [delivery-slice4c-r1.md](delivery-slice4c-r1.md#L14-L23), and [delivery-install-r1.md](delivery-install-r1.md#L10-L18).

- `Get-ChildItem -LiteralPath 'D:\omb-memory-backup\bin' -Force` returned exactly `3` files (`DirectChildCount=3`), zero subdirectories, zero hidden/extra files, and zero reparse points (`Attr=Archive`, `LinkType=` empty).
- Every installed file matched byte length and SHA-256 across all three locations (live `D:\omb-memory-backup\bin\`, repository `artifacts\ws3-bot-memory-2026-12-02\backup\`, and accepted `delivery-slice4c-r1.md` / `delivery-install-r1.md` / `review-install-r1-role1.md`):

| Installed file | Bytes | Verified SHA-256 (`bin\` == repo == slice 4c pin) | ADS (`Get-Item -Stream *`) | PS 5.1 static parse |
| --- | ---: | --- | --- | --- |
| `D:\omb-memory-backup\bin\Backup-BotMemory.ps1` | 47358 | `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC` | `:$DATA:47358` only | `0` errors |
| `D:\omb-memory-backup\bin\Restore-Drill.ps1` | 39796 | `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C` | `:$DATA:39796` only | `0` errors |
| `D:\omb-memory-backup\bin\WS3-Gates.ps1` | 17330 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` | `:$DATA:17330` only | `0` errors |

- Static AST parsing via `[System.Management.Automation.Language.Parser]::ParseFile(...)` reported `0` errors for all 3 installed files without executing them.
- `Get-ExecutionPolicy` returned `Unrestricted` (`LocalMachine=Unrestricted`; `MachinePolicy`, `UserPolicy`, `Process`, `CurrentUser` all `Undefined`), satisfying [design-r8.md §7](../design-r8.md#L508) (no `-ExecutionPolicy` flag needed; OQ3 stop condition not triggered).

### 2. §6 — Root location, directory layout, protected ACL, and volume checks

Checked against [design-r8.md §6](../design-r8.md#L461-L473), [OQ2](../design-r8.md#L824), and [delivery-install-r1.md](delivery-install-r1.md#L20-L44).

- **Location & complete tree inventory:** `D:\omb-memory-backup` is an ordinary directory (`Attr=Directory`, `LinkType=` empty) outside Git top-level (`git rev-parse --show-toplevel` = `D:/work/antigravity`) and outside the source data root. `Get-ChildItem -LiteralPath 'D:\omb-memory-backup' -Force -Recurse` returned exact `TOTAL_DESCENDANTS=7` (`8` objects total including root):
  - 4 direct child directories under root (`ROOT_DIRECT_CHILDREN=4`, 0 root files): `bin`, `pending`, `restore-tests`, `versions` (all `Attr=Directory`, no reparse points, zero alternate data streams).
  - 3 files under `bin`: the exact 3 pinned scripts listed above.
- **Independent `Get-Acl` read-back across all 8 objects:**
  - Owner on all 8 objects: `文和\28030` (`OwnerSID=S-1-5-21-3904220100-1615774556-1724158737-1001`).
  - `AreAccessRulesCanonical=True` and `RuleCount=1` on all 8 objects (zero Deny rules, zero extraneous principals).
  - Root `D:\omb-memory-backup`: `AreAccessRulesProtected=True` (inheritance disabled), 1 explicit allow rule (`Inherited=False`) for `文和\28030` (`S-1-5-21-3904220100-1615774556-1724158737-1001`), `Rights=FullControl`, `InheritanceFlags=ContainerInherit, ObjectInherit`, `PropagationFlags=None`.
  - All 4 child directories (`bin`, `pending`, `restore-tests`, `versions`): `AreAccessRulesProtected=False`, 1 inherited allow rule (`Inherited=True`) for the same SID, `Rights=FullControl`, `InheritanceFlags=ContainerInherit, ObjectInherit`, `PropagationFlags=None`, 0 explicit rules.
  - All 3 installed files (`bin\*.ps1`): `AreAccessRulesProtected=False`, 1 inherited allow rule (`Inherited=True`) for the same SID, `Rights=FullControl`, `InheritanceFlags=None`, `PropagationFlags=None`, 0 explicit rules.
  - Matches §6 (`inheritance off`, Full Control only for the run account under default OQ2 / Ryan's relayed local setup clearance).
- **Independent `icacls` read-back:**
  - `icacls "D:\omb-memory-backup"` exited `0` (`Successfully processed 1 files; Failed processing 0 files`): `D:\omb-memory-backup 文和\28030:(OI)(CI)(F)`.
  - `icacls "D:\omb-memory-backup" /t` exited `0` (`Successfully processed 8 files; Failed processing 0 files`):

```text
D:\omb-memory-backup 文和\28030:(OI)(CI)(F)
D:\omb-memory-backup\bin 文和\28030:(I)(OI)(CI)(F)
D:\omb-memory-backup\pending 文和\28030:(I)(OI)(CI)(F)
D:\omb-memory-backup\restore-tests 文和\28030:(I)(OI)(CI)(F)
D:\omb-memory-backup\versions 文和\28030:(I)(OI)(CI)(F)
D:\omb-memory-backup\bin\Backup-BotMemory.ps1 文和\28030:(I)(F)
D:\omb-memory-backup\bin\Restore-Drill.ps1 文和\28030:(I)(F)
D:\omb-memory-backup\bin\WS3-Gates.ps1 文和\28030:(I)(F)
```

- **Volume, BitLocker, and physical disk checks (§6 lines 470–473):**
  - `Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='D:'"`: `DriveType=3` (fixed), `FileSystem=NTFS`, `FreeSpace=354871250944` bytes (~330.50 GiB, well above the `500 MB` minimum; minor expected live-volume delta from receipt's `354871377920` and Role 1's `354871259136`).
  - Unelevated Shell property `System.Volume.BitLockerProtection` on `D:\`: `Int32:0` (raw Shell property), matching [delivery-install-r1.md](delivery-install-r1.md#L44).
  - `Get-Partition`: `C:` on `DiskNumber=0, PartitionNumber=3` and `D:` on `DiskNumber=0, PartitionNumber=5` (shared physical disk `0`), matching [delivery-install-r1.md](delivery-install-r1.md#L44).

### 3. §14 — Step 2 containment, Task Scheduler absence, and Git status

Checked against [design-r8.md §14](../design-r8.md#L789-L799) and [delivery-install-r1.md](delivery-install-r1.md#L46-L49).

- **Empty runtime directories:** `Get-ChildItem -Force` returned `0` entries in `D:\omb-memory-backup\versions`, `0` in `D:\omb-memory-backup\pending`, and `0` in `D:\omb-memory-backup\restore-tests`.
- **Absent runtime lock/logs:** `Test-Path` returned `False` for `D:\omb-memory-backup\run.lock`, `D:\omb-memory-backup\runs.log`, and `D:\omb-memory-backup\claims.log` (and zero files exist directly under `D:\omb-memory-backup`).
- **Zero scheduled tasks:**
  - `Get-ScheduledTask` (`215` tasks total) returned `0` tasks matching `*MemoryBackup*`, `*BotMemory*`, `*WS3*`, or `*omb-memory*` by either `TaskName` or `TaskPath`, and `0` tasks whose actions referenced `omb-memory-backup`, `Backup-BotMemory`, `Restore-Drill`, `WS3-Gates`, or `MemoryBackup`.
  - Independent `schtasks.exe /query /fo csv /v` cross-check exited `0` (`415` CSV lines, `0` matches for `MemoryBackup|BotMemory|omb-memory-backup|WS3`).
- **Git status & historical receipt evidence:**
  - Installer's pre-receipt zero Git status delta ([delivery-install-r1.md](delivery-install-r1.md#L49)) is accepted as historical receipt evidence (no raw pre-install snapshot is embedded in the receipt).
  - Current Git state verified pre-write: branch `ws3/slice4b-publication`, `HEAD=5aec9807c82cd0f7a8a75233091e959ab40afa84`, `0` tracked changes (`GIT_TRACKED_DELTA_COUNT=0`), with untracked install artifacts `delivery-install-r1.md` and `review-install-r1-role1.md` under `businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/`.

### 4. Explicitly not verified (out of §14 step 2 review scope)

- Installed scripts in `D:\omb-memory-backup\bin\` were not executed (prior synthetic verification for the identical SHA-256 pins is carried via accepted [delivery-slice4c-r1.md](delivery-slice4c-r1.md) and [confirm-slice4c-r1-role1.md](confirm-slice4c-r1-role1.md)).
- Live OpenMausBot data (`~/.openmausbot`) was not inspected.
- §14 steps 3–7 (disabled task registration, live source read-only inspection & protected approval input, `-DryRun -NamesOnly` / `-DryRun`, first manual backup, standalone restore drill & live F1–F55 fixtures, task enablement and F39 read-back) remain pending separate execution and review.
- Repository build/lint/app/server test suites were not run (no repository source code changed in step 2).
- Historical pre-install Git status delta before `delivery-install-r1.md` creation and He's relay of Ryan's local setup approval are accepted as receipt/brief evidence rather than directly re-verified from primary pre-install logs.

## Remediation items
- none
