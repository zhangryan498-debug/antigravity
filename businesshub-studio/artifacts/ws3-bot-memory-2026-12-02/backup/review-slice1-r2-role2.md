# WS3 §14 Step 1, Slice 1 — Round 2 Review (Framework Builder & Reviewer, Role 2)

## Conclusion
- **APPROVED** (K7 excluded / pending convergence) — Track A independent Round 2 Role 2 verdict on WS3 §14 step 1 slice 1 (`backup\WS3-Gates.ps1` and `backup\tests\WS3-Gates.checks.ps1`) against approved `design-r8.md` (`E67E0305…12A8`).
- All four non-K7 Round 1 remediation items (Role 2 items 1–3 and Role 1 item 2) are fixed and verified in Windows PowerShell `5.1.26100.10248`, with zero regressions against `design-r8.md` §§1–4 and §11.
- `K7` (`backup\WS3-Gates.ps1:31`) remains byte-identical to `design-r8.md:194` and is **pending convergence** in the separate K7 convergence threads (excluded from rejection in this round per He's dispatch; any K7 amendment will require fresh verification on the updated hash).

## Task Decomposition & Classification
- **Track / Scope:** Track A milestone/complex same-round independent Round 2 review of WS3 §14 step 1 slice 1, scoped to all non-K7 Round 1 remediation items (Role 2 items 1–3, Role 1 item 2) plus regression checks against `design-r8.md` §§1–4, 11.
- **Verification axes:** (1) SHA-256, byte size, encoding, and r8 definition-block identity; (2) Backend Lead harness execution in Windows PowerShell 5.1; (3) independent reproducers for Role 2 items 1–3 and Role 1 item 2; (4) `Test-PublishSet`, `Test-Owned`, `Test-DirSet`, `Test-Ws3DirectoryChain`, and `Test-ContentGate` regression checks in isolated temp directories; (5) host and repository guardrails (`D:\omb-memory-backup` absent, zero WS3 scheduled tasks, zero script edits).

## Subject of review
- Backend Lead · WS3 §14 step 1 slice 1 (working tree under `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02\`, `main@5aec9807c82cd0f7a8a75233091e959ab40afa84` untouched):
  - Approved design: `design-r8.md` — `126,620 B`, UTF-8 no-BOM LF (`884` lines), SHA-256 `E67E030576F06FBF782BE66A27A5A23B183033A98C55A946A71D8EC97DDE12A8`
  - `backup\WS3-Gates.ps1` — `17,129 B`, UTF-8 no-BOM LF (`322` lines), SHA-256 `220871C4E1C5BDEB883F19227F9E2AD80C78DB5D9364511BE0C1F65514CE848A`
  - `backup\tests\WS3-Gates.checks.ps1` — `12,330 B`, UTF-8 no-BOM LF (`216` lines), SHA-256 `B1E2014774C3725CADA0A1D328AE2F8BDBFB28D0AE6665AFFD6F30D17266A1A4`
- Round 1 baselines referenced: `backup\review-slice1-role1.md` (`5,084 B`, SHA-256 `4C0E4D81…DCC7`) and `backup\review-slice1-role2.md` (`14,855 B`, SHA-256 `79547BCF…3364`).
- Read-only scope honored: zero scripts modified; zero live memory files read; only `backup\review-slice1-r2-role2.md` written (uncommitted).

## K7 Status
- **Pending convergence.** `backup\WS3-Gates.ps1:31` is byte-identical to `design-r8.md:194` (`k7_line31_exact=True`). Per He's dispatch, K7 is intentionally unchanged in this revision while settled in the separate K7 convergence threads and is excluded from this verdict.

## Review basis

### 1. Hashes, encoding, definition blocks, and Backend Lead harness (`PS 5.1.26100.10248`)
- All three input hashes and byte sizes match He's dispatch verbatim (`BOM=False`, `CR=False`, pure LF).
- Byte-for-byte equality with `design-r8.md` confirmed unchanged:
  - `$ids` (`design-r8.md:81-92` vs `WS3-Gates.ps1:3-14`): `True`
  - `$bot..$deny` (`design-r8.md:122-125` vs `WS3-Gates.ps1:16-19`): `True`
  - `$credKey..$gate` (`design-r8.md:184-200` vs `WS3-Gates.ps1:21-37`): `True`
- Harness rerun (`powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup\tests\WS3-Gates.checks.ps1`) exited `0`:
  - `Parser 0 errors; allowedFile 5 accept/8 reject; allowedDir 4 accept/3 reject; OQ5 9/9 pinned and 9/9 shape; deny exclusions pass`
  - `K1-K7/S1-S5 12/12; K7 short/symbol 10/10; F48 0/8 hits; F10 0/10 hits`
  - `Decoded JSON and F25/F44 directory checks pass; F24 manifest omission rejected`
  - `Top-level JSON, wrapped scalars, path roots, junction rejection, and exact ownership checks pass; temporary tree removed`
- Verified `backup\tests\` contains no leftover `ws3-checks-*` folder after the run (`Backup-BotMemory.checks.ps1`, `WS3-Gates.checks.ps1` only).

### 2. Round 1 remediation verification (4 of 4 FIXED)
1. **Role 2 Item 1 — PS 5.1 `PSCustomObject` / `PSObject` type checks (`WS3-Gates.ps1:90-112, 115-138`; `WS3-Gates.checks.ps1:90-98`): FIXED.**
   - `Get-Ws3JsonMembers` and `Test-JsonCredentialFields` now handle `$null`, `[string]`, `[System.Collections.IDictionary]`, and `[System.Collections.IList]` before testing `$Value.psobject.BaseObject -is [System.Management.Automation.PSCustomObject]`.
   - Independent PS 5.1 reproducers:
     - `Test-ContentGate -Json (ConvertFrom-Json '"\u0073k-Ab3Ab3Ab3Ab3Ab3Ab3Ab3Ab3"')` → `K2=1 S1=1 tot=2 err=0` (was `tot=0` bypass in R1).
     - `Test-ContentGate -Json (ConvertFrom-Json '"\u0074oken = !"')` → `K7=1 tot=1 err=0` (was `tot=0` bypass in R1).
     - `ConvertFrom-Json '[{"\u0074oken":"!"}]'` → `Get-Ws3JsonMembers` count `1`, `Test-JsonCredentialFields` = `1`, `Test-ContentGate -Json` `K7=2 tot=2 err=0` (was `9` spurious Array properties in R1).
     - Nested `ConvertFrom-Json '[["\u0073k-Ab3Ab3Ab3Ab3Ab3Ab3Ab3Ab3"]]'` → `K2=1 S1=1 tot=2 err=0`.
     - `Test-JsonCredentialFields ([ordered]@{ pwd = [psobject]0; secret = [psobject]$false; token = [psobject]$true })` → `3` (was `0` bypass in R1).
     - Edge cases verified: top-level `""`, `null`, `[]`, `{}`, `123`, `false`, `true`, `{"secret":[]}`, `{"secret":{}}` all return `tot=0 err=0`; `{"secret":[0]}`, `{"secret":{"a":null}}`, `{"token":"   "}` all trigger `K7` (`f=1`, `err=0`); `(@()).psbase.Count` verified `Int32` `0`; `ArrayList`, `Generic.List[object]`, `[psobject]`-wrapped `string`/`IList`/`IDictionary`, and dictionary keys named `Keys`/`Count` all behave per §3.
2. **Role 2 Item 2 — Trailing-separator and drive-root normalization (`WS3-Gates.ps1:168-174, 177-196, 290`; `WS3-Gates.checks.ps1:180-194`): FIXED.**
   - Added `Get-Ws3NormalizedDirectoryPath`, normalizing both `$Directory.FullName` and `$Boundary.FullName` in `Test-Ws3DirectoryChain` and `[IO.Path]::GetFullPath($BackupRoot)` in `Test-Owned` while preserving drive roots (`D:\`).
   - Verified: `Get-Ws3NormalizedDirectoryPath 'D:\'` → `'D:\'`, `'D:\foo\'` → `'D:\foo'`, `'D:\foo\\'` → `'D:\foo'`, `'\\srv\share\'` → `'\\srv\share'`, `[IO.DirectoryInfo]::new('D:\\').FullName` → `'D:\'`.
   - Verified: volume-root chain (`True`), clean chain with trailing `\` on `$Directory` and `$Boundary` (`True`), junction inside chain with trailing `\` on `$Boundary` (`False`), junction on `$Boundary` itself (`False`), `Test-Owned` with trailing `\` on both `$Path` and `$BackupRoot` (`True`).
3. **Role 2 Item 3 — Exact on-disk directory casing in `Test-Owned` (`WS3-Gates.ps1:311-315`; `WS3-Gates.checks.ps1:204-206`): FIXED.**
   - `Test-Owned` now checks actual on-disk directory entries under `$root` (`$parentMatch`) and `$parent` (`$childMatch`) using both `-ceq` and `[string]::Equals(..., [StringComparison]::Ordinal)` via `Get-ChildItem -Directory -Force` after validating the non-reparse chain.
   - Verified in isolated `$env:TEMP` fixture: foreign `pending\p-20261210T120004Z-0123456789ABCDEF` called with lowercase `$Path` and open lowercase claim returns `False` (was `True` in R1); wrong-case on-disk `Pending\...` and `Restore-Tests\...` return `False`; exact-case `pending\p-...` and `restore-tests\d-...` with open claims return `True`.
4. **Role 1 Item 2 — Ordinal / OrdinalIgnoreCase comparisons (`WS3-Gates.ps1:185, 294, 297, 299, 307-308, 312, 314`; `WS3-Gates.checks.ps1:184, 196-203`): FIXED.**
   - Normalized ancestor comparisons use `StringComparison.OrdinalIgnoreCase` (`$root.ToUpperInvariant()` accepted; `$root + U+00AD` rejected).
   - Literal parent names and full `claim`/`release` lines use `StringComparison.Ordinal`: `pend<U+00AD>ing`, `cl<U+00AD>aim <name>`, `CLAIM <name>`, `"claim <name> "`, and `$null` claims all return `False`; `re<U+00AD>lease <name>` does not close an open claim (`True`).

### 3. Regression & guardrail checks against `design-r8.md` §§1–4, 11
- **`Test-PublishSet` full disk-walk regression suite (isolated `$env:TEMP` tree, cleaned in `finally`, `tmp_cleaned=True`):**
  - Valid 22-dir staged tree (including 0-byte file, wildcard-bracket `note[1].md`, and valid `skipped`) → `True`.
  - Case mismatch on disk (`EMPTY.md` vs `empty.md`), NTFS ADS `:hidden` on payload file, skipped file present on disk, junction inside `payload\`, and modified same-length payload file → all `False`.
- **`Test-Owned` additional regression checks:** re-claimed (`2` claims, `1` release) → `True`; released claim, nonexistent claimed directory, file named `p-…`, junction `$BackupRoot`, and junction inside claimed directory → all `False`.
- **Host & repo guardrails:** `D:\omb-memory-backup` exists = `False`; `0` WS3 / `OpenMausBot-MemoryBackup` scheduled tasks (only pre-existing app tasks `\OpenMausBot Server Ensure` and `\OpenMausBot Watchdog` exist); `git rev-parse HEAD` = `5aec9807c82cd0f7a8a75233091e959ab40afa84` with zero tracked changes.
- **Unverified / out of scope:** K7 convergence outcome (separate threads); Slice 2 (`Backup-BotMemory.ps1`); Slice 3 (`Restore-Drill.ps1`); end-to-end §10 fixtures F1–F55; live setup/uninstall.

### 4. Non-blocking observations (no regression; do not block Slice 1)
- `backup\WS3-Gates.ps1:249` (and `:273`): `$file.sha256 -ine $expected[$path].sha256` is unchanged from Round 1 and uses PowerShell's culture-sensitive `-ine`. In a direct synthetic `Test-PublishSet` probe, a 65-character manifest `sha256` with an embedded Unicode soft hyphen (`U+00AD`) returned `pub_manifest_shy_sha256=True`. Unreachable in normal `W7`→`W8` execution because `W7` serializes `M` from validated 64-hex `$Source` hashes and verifies `SHA-256(manifest.json) == SHA-256(M)` before `W8`, but replacing `-ine` at lines `249` and `273` with `-not [string]::Equals(..., [StringComparison]::OrdinalIgnoreCase)` is recommended if `WS3-Gates.ps1` is next edited.
- `backup\WS3-Gates.ps1:171-173` (`Get-Ws3NormalizedDirectoryPath`): passing a raw unnormalized `'D:\\'` string directly returns `'D:'`; not reachable through any in-file caller because lines `181–182` and `290` pass `[IO.DirectoryInfo].FullName` or `[IO.Path]::GetFullPath(...)` (which collapse `'D:\\'` to `'D:\'`).
- Carried forward from Round 1: `Test-PublishSet:234-243` matches `skipped` by `path` only (not `reason`/`attempts`, which §9 V3 validates); PowerShell 5.1 `Get-Item -Stream '*'` returns 0 streams on directories (file ADS check at `:267-268` works as required); `WS3-Gates.checks.ps1` does not directly exercise the disk-walk path of `Test-PublishSet` (`:253-279`), which Slices 2–3 cover via `F24`/`F44`.

## Remediation items
- none (K7 at `backup\WS3-Gates.ps1:31` pending convergence in separate K7 convergence threads)

Verdict: APPROVED
