# WS3 §14 step 1 · Slice 2 round 3 · Role 2 review

## Conclusion

- **APPROVED** — Independent Role 2 verdict on WS3 §14 step 1 slice 2 round 3 (`Backup-BotMemory.ps1`, `Backup-BotMemory.checks.ps1`, `delivery-slice2-r3.md`, and pinned slice 1 shared gates). Round 2's blocking finding (named ADS on in-scope directories and ancestors) is remediated at R1, C1/C5/C3c source reads, and C7 late inventory with metadata-only Win32 enumeration, full regression coverage, intact shared gate pins, and strict slice boundaries. Role 1's round 3 review was not read.

## Subject of review

- Backend Lead · `artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice2-r3.md` and the 15 files it pins (16 pinned files total).
- Scope: WS3 design r8 capture slice (R0–R4, W1–W4, W5 rules 1–4 and empty-capture boundary, pre-publication cleanup, and P3), Track A parallel dual review (Round 3, superseding Role 2 Round 2 receipt `backup/review-slice2-r2-role2.md`).

## Review basis

### 1. Revision pin verification (16/16 exact)

All 16 files pinned in the brief matched exact byte length and SHA-256 before and after review on Windows PowerShell `5.1.26100.10248`:

| Artifact-relative path | Bytes | SHA-256 |
| --- | ---: | --- |
| `backup/Backup-BotMemory.ps1` | 31861 | `553B75E5BD1093C6E03CBBABC029D3A70DBF517EDA9CB0D6F5D7A193898B294C` |
| `backup/tests/Backup-BotMemory.checks.ps1` | 33328 | `90CD96AB6A4DA14D31C7A4788D7C5EC830C858B806A2636A451B92CFA40A092F` |
| `backup/delivery-slice1-r4.md` | 2292 | `9C64DE8A206B23028AE08FE39DC8879A439834247438BC6D923BCDA879379D43` |
| `backup/delivery-slice2-r1.md` | 5344 | `5629612DDA3EE1DEFDE29834039407114C5B9631EB21A64FAE51EA529DF7BEBC` |
| `backup/delivery-slice2-r2.md` | 9174 | `6072D961B2B14B0A8B8868851AE6581133EF5C61903A5E8B86BD7B27EAB22409` |
| `backup/review-slice1-r4-role1.md` | 5346 | `77B2F96961BCC33F53FF6624AD7ED80E7B9DDDFA00029F3B4AA18538BD55EF70` |
| `backup/review-slice1-r4-role2.md` | 9788 | `F422DC39F7E3341DF93C314120257C81A04C1BB0418AAFA956CFD0C85DA70508` |
| `backup/review-slice2-r1-role1.md` | 7754 | `2786C3CA9E47F0B86883A4AD71623B6ABC537045C5234D5AA8BC6A10115AD470` |
| `backup/review-slice2-r1-role2.md` | 17387 | `13053F420EAC8A27CC01CCC79D220B0CBE33E0B9755DCA060B15E0A5A6B1A04A` |
| `backup/review-slice2-r2-role1.md` | 7716 | `CD991C4370DF6FC473378802F4A0B9DA06B186523F36BA5EFD1BFC40095512F8` |
| `backup/review-slice2-r2-role2.md` | 13989 | `F517B8363D43E996C43D7F70FC847182C60281EC988310B992CCD6E4950CC4D1` |
| `backup/tests/WS3-Gates.checks.ps1` | 15604 | `CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42` |
| `backup/WS3-Gates.ps1` | 17330 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |
| `design-r8.md` | 126789 | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` |
| `design-r8-amendment-k7.md` | 2198 | `3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99` |
| `backup/delivery-slice2-r3.md` | 8809 | `D2FC5849A2F2F58EA5F6A8E9BE5E17C496DE488998808A059357477F80EF411B` |

Both shared gate files (`backup/WS3-Gates.ps1` and `backup/tests/WS3-Gates.checks.ps1`) are byte-identical to the approved slice 1 revision.

### 2. Round 2 finding remediation and static audit

- **Directory stream metadata check (`backup/Backup-BotMemory.ps1:320-341`):** `Ws3BackupNative.DirectoryHasNoDataStreams` invokes Win32 `FindFirstStreamW(path, 0, out data, 0)` with Unicode `StreamData` (`long StreamSize` + `ByValTStr` `SizeConst = 296`; verified `[Runtime.InteropServices.Marshal]::SizeOf` = `600` bytes, matching `WIN32_FIND_STREAM_DATA`). Because NTFS directories have no unnamed `$DATA` stream, any valid handle is closed with `FindClose` and rejected (`false`); `INVALID_HANDLE_VALUE` returns `true` only on `ERROR_HANDLE_EOF` (`38`), failing closed on all other Win32 errors.
- **Ancestor chain walk (`backup/Backup-BotMemory.ps1:47-56`):** `Assert-SourceDirectoryStreams` normalizes both `$Path` and `$source` through `[IO.DirectoryInfo]::new(...)` and checks every directory from `$Path` up through `$source` inclusive, stopping with exit `8` on any stream or if the chain fails to reach `$source`.
- **Call ordering and coverage:**
  - **R1 (`backup/Backup-BotMemory.ps1:69-70`) and C7 (`:618`):** `Get-Inventory` calls `Assert-Directory $folder` (reparse-point and directory-chain verification via `Test-Ws3DirectoryChain`) before `Assert-SourceDirectoryStreams $folder` for `$source` and every enqueued in-scope directory (`workspaces`, `workspaces/<id>`, `workspaces/<id>/memory`, `workspaces/<id>/memory/log`). Out-of-scope directories (`skills`, unlisted workspaces, `memory/threads`, other excluded depth folders, and denied folders under `memory/`) are never enqueued or entered.
  - **C1, C5, C2/C3b/C3c source reads (`backup/Backup-BotMemory.ps1:193-206`):** `Read-Source` calls `Assert-RegularFile $path` (which validates the directory chain for reparse points and file ADS) and then `Assert-SourceDirectoryStreams ([IO.Path]::GetDirectoryName($path))` before `[IO.File]::Open` and before `$result.sourceBodyOpens++`. Any structural exit (`$result.exit` non-zero) rethrows past the `vanished`/`io` catch branch (`:200`).
- **F36 and slice boundaries:**
  - Single `$deny =` assignment verified: `backup/WS3-Gates.ps1` = `1` (`:19`), `backup/Backup-BotMemory.ps1` = `0`.
  - Capture boundary preserved: normal clean runs halt at W5 with `Stop-Backup 9` (`backup/Backup-BotMemory.ps1:634`), leaving `versions/` untouched; no W5 history rule 5, W6–W10, P1–P2, restore consumption, installer, scheduled task registration, or live-root mutation exists in the script or checks.
- **Delivery trace audit (`backup/delivery-slice2-r3.md`):**
  - Strict UTF-8 without BOM, `53` LF, `0` CR, `0` unresolved placeholders (`$src:`, `$checks:`, `TODO`, `TBD`).
  - `95` total line references checked (`0` out-of-bounds): all `60/60` unique check references point to exact `Assert-Case` lines, and `19/20` unique source references point to exact non-empty lines (including `:47`, `:193`, `:333` and harness `:124`, `:139`, `:153`, `:592`).
  - **Non-blocking observation:** `backup/delivery-slice2-r3.md:22` cites `backup/Backup-BotMemory.ps1:222` for C4–C6; line `:222` is a blank separator line directly above `function Test-SameRead` (`:223`) and `function Get-Capture` (`:230`), with C4–C6 spanning `:257–298`. Because all executable code, regression checks, and functional trace rows verify cleanly, this 1-line documentation offset is non-blocking.

### 3. Regression harness execution (Windows PowerShell 5.1.26100.10248)

- `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File backup\tests\WS3-Gates.checks.ps1` → exit `0` (`7` lines).
- `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File backup\tests\Backup-BotMemory.checks.ps1` in 3 fresh processes → exit `0, 0, 0` (`23992 ms`, `24040 ms`, `24080 ms`), each reporting `69` assertion labels and `208` passing assertion invocations, including:
  - `R1 candidate ADS 1 passed` (`:124`)
  - `R1 fixture has named directory stream 5 passed` (`:136`)
  - `R1 directory ADS rejected before source bodies 10 passed` (`:139` — 5 in-scope directory levels x 2 dry-run modes)
  - `R1 unrelated directory ADS ignored 1 passed` (`:153`)
  - `C5 source ancestor ADS rejected before comparison body 1 passed` (`:592`)

### 4. Independent synthetic OS-temp adversarial probes

Executed against fresh `ws3-backup-fixture-<hex32>` fixtures under `%TEMP%` (cleaned up in `finally`), without touching live memory or repository files:

- **Absent backup root and trailing-backslash `-FixtureRoot`:**
  - Clean fixture with trailing `\`: `exit=0`, `step=R4`, `sourceBodyOpens=24`, backup root stayed absent.
  - Named ADS independently on `$source` and on `workspaces/<id>/memory` with absent backup root across `-DryRun`, `-DryRun -NamesOnly`, `-Trigger manual`, and trailing-`\` `-DryRun`: every run returned `exit=8`, `step=R1`, `sourceBodyOpens=0`, `captureWrites=0`, `logWritten=0` (`logMissing=1` for manual), and backup root remained absent.
- **Directory stream edge cases on an empty `workspaces/<id>/memory/log`:**
  - 0-byte named ADS (`:empty0`, `len=0`): `exit=8`, `step=R1`, `sourceBodyOpens=0`.
  - `:Zone.Identifier` (`len=26`): `exit=8`, `step=R1`, `sourceBodyOpens=0`.
  - Exclusively locked named ADS (`FileShare.None` held open during run): `exit=8`, `step=R1`, `sourceBodyOpens=0` (confirms stream-name metadata enumeration without opening stream bodies).
  - Multiple concurrent named ADS (`:s1`, `:s2`): `exit=8`, `step=R1`, `sourceBodyOpens=0`.
- **Out-of-scope and excluded directories with named ADS (must remain out of walk, not exit `8`):**
  - `skills` → `exit=0`, `step=R4`, `sourceBodyOpens=24`.
  - `workspaces/extra-bot` → `exit=6`, `step=R4`, `sourceBodyOpens=24`, `unknownWorkspaces=1`.
  - `workspaces/<id>/memory/threads` → `exit=0`, `step=R4`, `sourceBodyOpens=24`, `excludedDepth.threads=1`.
  - `workspaces/<id>/memory/a.db` → `exit=6`, `step=R4`, `sourceBodyOpens=24`, `deniedInScope=1`.
- **Mid-run C1, C5 deep ancestor, C3c comparison, and C7 late-inventory injections:**
  - C1 injection on `workspaces/<id>/memory` after R1: `-DryRun` returned `exit=8`, `step=R4`, `sourceBodyOpens=4`, `captureWrites=0`; `-Trigger manual` returned `exit=8`, `step=W4`, `sourceBodyOpens=4`, `captureWrites=2`, `logWritten=1`, `pending=0`, `versions=0` (stopped before opening the first file under `memory/`).
  - C5 deep-ancestor injection on `workspaces/<id>` right before `$comparison = Read-Source $Path` for `workspaces/<id>/memory/normal.md`: `exit=8`, `step=W4`, `sourceBodyOpens=5` (comparison body not opened), `captureWrites=3`, `logWritten=1`, `pending=0`, `versions=0`, lock released.
  - C3c unapproved-buffer comparison re-read with `workspaces/<id>/memory` ADS injected before comparison: `exit=8` (structural reject takes precedence over exit `2` per `design-r8.md:303`), `step=W4`, `sourceBodyOpens=5`, `captureWrites=2` (`0` writes of the unapproved buffer), `admissionFailures=1`, `logWritten=1`, `pending=0`.
  - C7 late-inventory injection on `workspaces/<id2>/memory` before `$late = Get-Inventory`: `exit=8`, `step=W4`, `sourceBodyOpens=24`, `captureWrites=12`, `logWritten=1`, `pending=0`, `versions=0`.
- **Negative control (isolated OS-temp copy only, deleted in `finally`):** muting `Assert-SourceDirectoryStreams` calls reproduced the Round 2 failure (`exit=0`, `step=R4`, `sourceBodyOpens=24`) on the same `workspaces/<id>/memory` ADS fixture where the pinned Round 3 script returned `exit=8`, `step=R1`, `sourceBodyOpens=0`.

### 5. Host and repository safety

- `D:\omb-memory-backup` remains absent (`False`).
- Matching WS3 scheduled tasks: `0`.
- Repository `main` untouched at `5aec9807c82cd0f7a8a75233091e959ab40afa84` with empty `git diff --stat` and `git diff --cached --stat`; write-probe worktree (`scratch/w1-prog-write-probe`) untouched; live `~/.openmausbot` unopened; all temporary probe fixtures deleted.

## Remediation items

- none

## Verification boundary

- All runtime checks used synthetic OS-temp fixtures only.
- Role 1's independent Round 3 review was not read; Track A same-round acceptance requires Role 1 `APPROVED` on the identical pinned revision.
- Outside slice 2 and unverified here: W5 history rule 5, W6–W10, P1–P2, restore consumption, post-commit reconciliation, live protected approval setup, installation, Task Scheduler registration, and repository-wide Node/TypeScript build/lint.

Round status: complete
Remaining: Wait for Role 1 independent Round 3 verdict on the identical pins for Track A same-round acceptance.
Next slice: WS3 §14 step 1 next capture/restore slice after dual Round 3 approval.
