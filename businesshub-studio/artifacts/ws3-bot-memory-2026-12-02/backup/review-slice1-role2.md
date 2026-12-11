# WS3 Slice 1 Review — Framework Builder & Reviewer (Role 2)

Verdict: REJECTED

## Conclusion
- **REJECTED** — Track A same-round independent Role 2 verdict on WS3 §14 step 1 slice 1 (`backup\WS3-Gates.ps1` and `backup\tests\WS3-Gates.checks.ps1`) against approved `design-r8.md` (`E67E0305…12A8`).
- **Question 1 (Faithfulness to r8 §§1–4, 11):** **No.** All three r8 definition blocks (`$ids`, `$bot..$deny`, `$credKey..$gate`), `Test-DirSet`, and the core `Test-PublishSet` / `Test-Owned` logic match r8, and Backend Lead's harness passes. However, a Windows PowerShell 5.1 type bug (`[pscustomobject]` resolves to `[System.Management.Automation.PSObject]`, not `[PSCustomObject]`) causes a reproduced **`C3b` secret-gate bypass** on valid top-level JSON strings with `\uXXXX`-escaped secrets, spurious `.NET Array` property enumeration on top-level JSON arrays, and a **`Test-JsonCredentialFields` bypass** on `PSObject`-wrapped scalars. Two additional boundary defects affect `Test-Ws3DirectoryChain` (trailing `\` on `$Boundary`) and `Test-Owned` (case-insensitive NTFS mismatch allowing lowercase `$Path` to mark an uppercase-hex foreign folder as owned).
- **Question 2 (Raw `K7` disposition for `token = }`):** **Acceptable as designed — no r8 design amendment required** (full rationale below).

## Subject of review
- Backend Lead · WS3 §14 step 1 slice 1 (working tree in `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02\`, `main@5aec9807c82cd0f7a8a75233091e959ab40afa84` untouched):
  - Approved design: `design-r8.md` — `126,620 B`, UTF-8 no-BOM LF (`884` lines), SHA-256 `E67E030576F06FBF782BE66A27A5A23B183033A98C55A946A71D8EC97DDE12A8`
  - `backup\WS3-Gates.ps1` — `15,629 B`, UTF-8 no-BOM LF (`298` lines), SHA-256 `B29211834BC7E9F7A5561E6785F03255975E94F79DBFAB7097AB99F50375528F`
  - `backup\tests\WS3-Gates.checks.ps1` — `7,703 B`, UTF-8 no-BOM LF (`151` lines), SHA-256 `6A73B470E42567ED83A96B4E6988B1FACA36DCFB9ADA937498E072B9B98796DC`
- Scope note: `backup\converged\*` ignored per brief; no Role 1 review read; no live memory files read; `D:\omb-memory-backup` verified absent (`False`); no scripts edited or installed.

## K7 Disposition (`token = }`)
**Disposition: Acceptable as designed. Do not amend `design-r8.md`'s `K7` regex.**

1. **Exact implementation match:** `backup\WS3-Gates.ps1:21-37` is byte-identical (`2,690` chars) to `design-r8.md:184-200`, including `K7` at `WS3-Gates.ps1:31` / `design-r8.md:194`.
2. **Why raw `K7` returns `0` for `token = }`:** The unquoted-value alternative at the end of `K7` is `[^\s,;\r\n})\]#'"`]+`. Excluding `}`, `)`, `]`, `,`, `;`, `#` from unquoted values is deliberate and necessary so empty values before structural delimiters or comments do not false-positive under `K7` while keeping matching linear under the 2-second regex timeout. Verified on Windows PowerShell 5.1:
   - Empty delimited/commented controls return `0` hits: `{token: }`, `(token: )`, `[token: ]`, `token: # comment`, `token: ; next`, `token: , next`.
   - Removing `}` from the negated character class without context-sensitive balanced-brace parsing would falsely flag empty fields like `{token: }` or `{token=}`.
3. **Structured and quoted forms are already blocked:** Verified on Windows PowerShell 5.1:
   - Raw `K7` returns `1` hit for `{"token":"}"}`, `token = "}"`, `token = '}'`, ``token = `}` ``, and mid-value delimiters (`token = a}b`, `token = a#b`).
   - Parsed JSON `Test-JsonCredentialFields` returns `1` hit for `{"token":"}"}`, `{"token":")"}`, `{"token":"]"}`, `{"token":"#"}`, `{"token":";"}`, `{"token":","}`, and `{"items":[{"\u0074oken":"}"}]}` (`Test-ContentGate -Json` returns `K7 >= 1`, `errors = 0`).
4. **Defense-in-depth admission boundary (`design-r8.md` §3, lines 155–160):** Under r8, `K7` is a mandatory pre-write pattern gate paired with exact `(path, length, SHA-256)` human-authorized buffer admission (`C3c`), not the sole gate. Raw unquoted lone-delimiter text in a Markdown note still cannot stage without explicit reviewer approval of those exact bytes.
5. **Documented residual boundary:** Unquoted plain-text values *starting* with a structural delimiter (`token = }`, `token = }secret123`, `token = #secret123`, `token = )secret123`, `token = ]secret123`) return `0` hits on raw `K7` and rely on quoting, JSON parsing, or `C3c` exact-buffer approval. In `Test-ContentGate -Json` (`WS3-Gates.ps1:63`), synthesizing unquoted `"$($_.Name)=$valueText"` gives `token=}` (`0` hits from `K7` regex on that string alone), which is still blocked by `Test-JsonCredentialFields` (`K7 = 1`). No r8 regex amendment is warranted.

## Review basis

### 1. Verified passes (Windows PowerShell `5.1.26100.10248`)
- **Hash & encoding re-verification:** All three input files match He's hashes verbatim; UTF-8 without BOM, pure LF.
- **Byte-for-byte definition block equality (`design-r8.md` vs `WS3-Gates.ps1`):**
  - `$ids` (`design-r8.md:81-92` vs `WS3-Gates.ps1:3-14`, `665` chars): `True`
  - `$bot..$deny` (`design-r8.md:122-125` vs `WS3-Gates.ps1:16-19`, `585` chars): `True`
  - `$credKey..$gate` (`design-r8.md:184-200` vs `WS3-Gates.ps1:21-37`, `2,690` chars): `True`
- **Backend Lead harness (`powershell.exe -NoProfile -NonInteractive -File backup\tests\WS3-Gates.checks.ps1`):**
  - Exit `0`:
    - `Parser 0 errors; allowedFile 5 accept/8 reject; allowedDir 4 accept/3 reject; OQ5 9/9 pinned and 9/9 shape; deny exclusions pass`
    - `K1-K7/S1-S5 12/12; K7 short/symbol 10/10; F48 0/8 hits; F10 0/10 hits`
    - `Decoded JSON and F25/F44 directory checks pass; F24 manifest omission rejected`
- **Isolated temp-directory verification of `Test-PublishSet` and `Test-Owned` (under `$env:TEMP`, removed in `finally`; zero live memory touched):**
  - `Test-PublishSet` (`WS3-Gates.ps1:208-269`): returns `True` on valid 22-dir staged tree including 0-byte file, wildcard-bracket filename `note[1].md` (`Get-Item -LiteralPath ... -Stream '*'` returns `1` stream `:$DATA`), and valid `skipped` list; returns `False` on case mismatch vs disk (`EMPTY.md` vs `empty.md`), skipped file present in `payload\`, modified same-length payload file, NTFS alternate data stream on payload file (`:hidden`), and directory junction inside `payload\`.
  - `Test-Owned` (`WS3-Gates.ps1:272-297`): returns `True` on valid open-claimed `pending\p-…` (with or without trailing `\`), valid `restore-tests\d-…`, and re-claimed (`2` claims, `1` release); returns `False` on released claim, unclaimed folder, `versions\<stamp>`, nonexistent claimed path (`P1` trace), cross-prefix `d-…` in `pending\`, file named `p-…`, uppercase hex path, junction child, and junction inside child.
  - `Test-DirSet` (`WS3-Gates.ps1:139-164`): enforces §1 rule DS conditions (a)–(d) (`Ordinal` after `\` → `/`, 21 required dirs, `$allowedDir`/`$deny`, parent closure implied because only `memory/log` is optional and its ancestors are required, plus `Unlisted` count).

### 2. Reproduced blocking defects

#### Defect 1 (Critical — `C3b` secret-gate & `Test-JsonCredentialFields` bypass)
- **Locations:** `backup\WS3-Gates.ps1:93-110` (`Get-Ws3JsonMembers`) and `backup\WS3-Gates.ps1:125-131` (`Test-JsonCredentialFields`).
- **Root cause:** In Windows PowerShell 5.1, `[pscustomobject].FullName` is `System.Management.Automation.PSObject` (not `System.Management.Automation.PSCustomObject`), and `ConvertFrom-Json` returns its top-level value wrapped in a `PSObject`.
- **Reproduced evidence:**
  - `[pscustomobject].FullName` = `System.Management.Automation.PSObject`
  - `ConvertFrom-Json '"\u0073k-Ab3Ab3Ab3Ab3Ab3Ab3Ab3Ab3"'` (RFC 8259 valid JSON string with `\u0073`-escaped `K2`/`S1` secret):
    - `rawTot=0` (`C3a` does not see unescaped `sk-`), `isPsc=True`, `isStr=True`, `BaseObject -is [PSCustomObject]=False`.
    - `Get-Ws3JsonMembers` hits line `99` (`elseif ($Value -is [pscustomobject])`) before line `107` (`elseif ($Value -is [string])`), emitting only `[{"Name":"Length","Value":27}]` (`memCnt=1`) and dropping the string value completely.
    - `Test-ContentGate -Json` returns `total=0 K2=0 S1=0 err=0` — **complete `C3b` bypass** violating `design-r8.md` §3 line 164 ("`$gate` runs on ... every decoded string value").
  - `ConvertFrom-Json '"\u0074oken = !"'`: same complete bypass (`rawTot=0`, `jsonK7=0`, `jsonTot=0`, `err=0`).
  - `ConvertFrom-Json '[{"\u0074oken":"!"}]'`: hits line `99` before line `105` (`IList`), enumerating 8 `.NET Array` properties (`Length`, `LongLength`, `Rank`, `SyncRoot`, `IsReadOnly`, `IsFixedSize`, `IsSynchronized`, `Count`; `memCnt=9`) and only reaching array elements accidentally because `Object[].SyncRoot` returns an unwrapped `Object[]` (an `IList` whose `SyncRoot` is a separate lock object, such as `ArrayList` or `List<T>`, would silently skip all elements).
  - `Test-JsonCredentialFields ([ordered]@{ pwd = [psobject]0; secret = [psobject]$false; token = [psobject]$true })`: enters line `127` (`$value -is [pscustomobject]`), finds `@($value.PSObject.Properties).Count -eq 0` (`True` for wrapped scalars), and returns **`0` instead of `3`**, violating `design-r8.md` §3 line 164 (numbers and booleans in credential fields must count as `K7` hits).

#### Defect 2 (Helper contract bug — trailing `\` on `$Boundary` and drive-root `$BackupRoot`)
- **Locations:** `backup\WS3-Gates.ps1:167-182` (`Test-Ws3DirectoryChain`) and `backup\WS3-Gates.ps1:276` (`Test-Owned`).
- **Reproduced evidence:**
  - `Test-Ws3DirectoryChain ([IO.DirectoryInfo]::new($dDir)) ([IO.DirectoryInfo]::new($root + '\'))` returns **`False`** on a clean directory chain because `$Directory.Parent.FullName` has no trailing `\` while `$Boundary.FullName` retains its trailing `\`, so `-ine` never terminates at `$Boundary` (notable because `design-r8.md` writes `D:\omb-memory-backup\` with a trailing `\` throughout §§4, 6, 9, 11, so Slice 2/3 callers invoking `Test-Ws3DirectoryChain` directly will fail closed erroneously).
  - In `Test-Owned` (`WS3-Gates.ps1:276`), `[IO.Path]::GetFullPath($BackupRoot).TrimEnd('\')` turns a drive root such as `'D:\'` into `'D:'` (which resolves to the process's current directory on `D:`, not `D:\`).

#### Defect 3 (Case-insensitive NTFS foreign-folder mis-ownership in `Test-Owned`)
- **Locations:** `backup\WS3-Gates.ps1:276-291` (`Test-Owned`).
- **Reproduced evidence:**
  - Creating foreign folder `pending\p-20261210T120004Z-0123456789ABCDEF` (uppercase hex, foreign under §4.3 case-sensitive regex `^p-\d{8}T\d{6}Z-[0-9a-f]{16}\z`) and calling `Test-Owned -Path (Join-Path $pending 'p-20261210T120004Z-0123456789abcdef') -BackupRoot $root -Claims @('claim p-20261210T120004Z-0123456789abcdef')` returns **`True`**.
  - Because `Test-Owned` validates `$parent.Name` and `$child.Name` only against the caller-supplied `$Path` string and NTFS resolves `Get-Item -LiteralPath` case-insensitively, any caller constructing `$Path` from `claims.log` (rather than `Get-ChildItem`) can misclassify an uppercase-hex foreign directory as owned and delete it under §4.3 / §11.

### 3. Non-blocking observations (do not block Slice 1 by themselves)
- `backup\WS3-Gates.ps1:220-228` (`Test-PublishSet`): verifies `$Skipped` and `$Manifest.skipped` by `path` only, so a mismatched `reason`/`attempts` (`changing-after-3-attempts|3` vs `vanished|1`) returned `True`. While §4.2 W8 only names path presence/absence in `skipped` and §9 V3 validates `reason`/`attempts`, checking `(path, reason, attempts)` equality against `$Skipped` in `Test-PublishSet` is recommended hardening.
- `backup\tests\WS3-Gates.checks.ps1`: intentionally performs no filesystem writes, so `Test-Owned`, `Test-Ws3DirectoryChain`, `Get-Ws3TreeEntries`, and the disk-walk half of `Test-PublishSet` (`WS3-Gates.ps1:239-265`) have zero calls in Backend Lead's harness. Slices 2–3 must cover these thoroughly in §10 fixtures (`F24`, `F32`, `F33`, `F47`).
- `backup\WS3-Gates.ps1:247-250`: `Get-Item -LiteralPath <dir> -Stream '*'` in PowerShell 5.1 returns 0 items even when an ADS exists on a directory (`Dir with ADS streams count: 0`); file ADS detection (`WS3-Gates.ps1:253-254`) works as required by §9 V1/V5.

## Remediation items
1. `backup\WS3-Gates.ps1:93-110` (`Get-Ws3JsonMembers`) and `backup\WS3-Gates.ps1:125-131` (`Test-JsonCredentialFields`) → Handle `$null`, `[string]`, `[System.Collections.IDictionary]`, and `[System.Collections.IList]` **before** checking for a `PSCustomObject`, and replace `-is [pscustomobject]` in both functions with `$Value.psobject.BaseObject -is [System.Management.Automation.PSCustomObject]` (and `$value.psobject.BaseObject -is [System.Management.Automation.PSCustomObject]` at line 127) → Verify in Windows PowerShell 5.1 by adding assertions to `backup\tests\WS3-Gates.checks.ps1` and running it: (a) `Test-ContentGate -Json (ConvertFrom-Json '"\u0073k-Ab3Ab3Ab3Ab3Ab3Ab3Ab3Ab3"')` returns `K2 -ge 1`, `S1 -ge 1`, `errors -eq 0`; (b) `Test-ContentGate -Json (ConvertFrom-Json '"\u0074oken = !"')` returns `K7 -ge 1`, `errors -eq 0`; (c) `@(Get-Ws3JsonMembers (ConvertFrom-Json '[{"\u0074oken":"!"}]')).Count -eq 1` and `Test-JsonCredentialFields` returns `1`; (d) `Test-JsonCredentialFields ([ordered]@{ pwd = [psobject]0; secret = [psobject]$false; token = [psobject]$true })` returns `3`.
2. `backup\WS3-Gates.ps1:167-182` (`Test-Ws3DirectoryChain`) and `backup\WS3-Gates.ps1:276` (`Test-Owned`) → Normalize non-root trailing backslashes on both `$Directory.FullName` and `$Boundary.FullName` inside `Test-Ws3DirectoryChain` (preserving root `X:\`, e.g., trim trailing `\` only when length exceeds `[IO.Path]::GetPathRoot($full).Length`), and apply the same root-safe normalization to `$BackupRoot` in `Test-Owned:276` → Verify in Windows PowerShell 5.1 that `Test-Ws3DirectoryChain ([IO.DirectoryInfo]::new($dir)) ([IO.DirectoryInfo]::new($boundary + '\'))` returns `True` for a valid non-reparse chain (and `False` when any segment is a junction) and that root-path normalization preserves `X:\`.
3. `backup\WS3-Gates.ps1:276-291` (`Test-Owned`) → Verify actual on-disk directory entry casing under `$root` (matching `$parent.Name` with `-ceq` against `Get-ChildItem -LiteralPath $root.FullName -Directory -Force`) and under `$parent` (matching `$child.Name` with `-ceq` against `Get-ChildItem -LiteralPath $parent.FullName -Directory -Force`) before returning `True`, so case-insensitive NTFS lookup cannot treat an uppercase-hex foreign folder as owned when `$Path` has lowercase spelling → Verify in Windows PowerShell 5.1 on a temporary directory that `pending\p-20261210T120004Z-0123456789ABCDEF` returns `False` even when `Test-Owned` is called with lowercase `pending\p-20261210T120004Z-0123456789abcdef` and an open lowercase claim, while exact-case `pending\p-20261210T120000Z-0123456789abcdef` returns `True`.
