# WS3 §14 Step 1, Slice 1 — Round 3 Review (Framework Builder & Reviewer, Role 2)

## Conclusion
- **APPROVED** — Track A independent Round 3 Role 2 verdict on WS3 §14 step 1 slice 1 (`backup\WS3-Gates.ps1`, `backup\tests\WS3-Gates.checks.ps1`, and `design-r8-amendment-k7.md`).
- All four Round 3 changes on top of the approved Round 2 baseline (`220871C4…848A`) are verified in Windows PowerShell `5.1.26100.10248`: (1) byte-identical converged `K7` expression across all four files (`296081C4…69A4`), (2) `MatchCollection.get_Count()` timeout propagation into `$counts['errors']`, (3) `StringComparison.OrdinalIgnoreCase` SHA-256 comparison at both `Test-PublishSet` call sites (`:249` and `:273`), and (4) `design-r8-amendment-k7.md` plus round 3 harness coverage with zero regressions.
- **Requirement conflict determination:** Meets the Round 3 brief. The pinned converged `K7` regex (`978` decoded chars / `978` UTF-8 bytes, SHA-256 `296081C4…69A4`) mathematically returns `K7=0` for literal `"token": )` because its converged closer branch requires a bare key. Preserving the locked converged regex verbatim, covering `token = }`, `token: ]`, `token: )`, and `token: ")` in the harness, and naming the `"token": )` gap in `design-r8-amendment-k7.md:7` is the correct baseline-consistent resolution.

## Task Decomposition & Classification
- **Track / Scope:** Track A milestone/complex same-round independent Round 3 review of WS3 §14 step 1 slice 1 in `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02` (read-only except writing this review artifact; no Role 1 review read).
- **Verification axes:** (1) artifact SHA-256, byte size, encoding, and cryptographic proof of exact Round 2 → Round 3 diff; (2) 4-way decoded `K7` equivalence against both convergence files and 3-way PowerShell source-line equivalence; (3) `WS3-Gates.checks.ps1` execution plus independent guarded closer, negative control, and 64 KiB whitespace timing probes; (4) `MatchCollection.get_Count()` timeout propagation into `$counts['errors']`; (5) `Test-PublishSet` `OrdinalIgnoreCase` SHA-256 verification at both `:249` and `:273`; (6) explicit assessment of the `"token": )` requirement conflict; (7) host and repo guardrails.

## Subject of review
- Backend Lead · WS3 §14 step 1 slice 1, Round 3 (`D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02\`, `main@5aec9807c82cd0f7a8a75233091e959ab40afa84` untouched):
  - `backup\WS3-Gates.ps1` — `17,330` bytes, UTF-8 no-BOM LF (`322` lines), SHA-256 `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` (matches brief pin)
  - `backup\tests\WS3-Gates.checks.ps1` — `14,964` bytes, UTF-8 no-BOM LF (`265` lines), SHA-256 `69176EF484AA80F5B912A5E8CBCEFB315CA093553582A8B1D94B48EE691AFEB4` (matches brief pin)
  - `design-r8-amendment-k7.md` — `1,833` bytes, UTF-8 no-BOM CRLF (`15` lines), SHA-256 `7FD63F1C6208262ECC5D5CC8174B1266A2B08CD111CEE2B96A3F474E817C0DD3` (matches brief pin)
- Reference baselines verified on disk:
  - `design-r8.md` — `126,620` bytes, UTF-8 no-BOM LF (`884` lines), SHA-256 `E67E030576F06FBF782BE66A27A5A23B183033A98C55A946A71D8EC97DDE12A8`
  - Round 2 approved `WS3-Gates.ps1` baseline — `17,129` bytes, SHA-256 `220871C4E1C5BDEB883F19227F9E2AD80C78DB5D9364511BE0C1F65514CE848A`
  - `backup\k7-convergence-role1.md` — `7,091` bytes, SHA-256 `CD6A22D8834DCBDE974A8FB8D107AB034AB49E41CCCFA690DF97BD64BD67252D`
  - `backup\k7-convergence-role2.md` — `15,546` bytes, SHA-256 `B85EAA0E7DF1144FAD91BB92DC20D665641119A11B70DD4EBE520BA62B93768A`
  - `backup\review-slice1-r2-role2.md` — `10,908` bytes, SHA-256 `6D88112235E6D131C03F7DE9444B1F529FD22DB11D62F95CFA02DF4AF203932E`

## Review basis

### 1. Exact Round 2 → Round 3 diff and 4-way K7 convergence equivalence
- **Cryptographic diff proof (`WS3-Gates.ps1`):** Reverting only four lines in `backup\WS3-Gates.ps1` (`:31` K7 back to `design-r8.md:194`, `:78` `.get_Count()` back to `.Count`, `:249` and `:273` `-not [string]::Equals(..., [StringComparison]::OrdinalIgnoreCase)` back to `-ine`) reconstructs **`17,129` bytes** with SHA-256 **`220871C4E1C5BDEB883F19227F9E2AD80C78DB5D9364511BE0C1F65514CE848A`** (`MATCHES_R2_PIN=True`). This proves all other `318/322` lines are byte-for-byte unchanged from the approved Round 2 baseline.
- **Non-K7 `design-r8.md` definition blocks:** `$ids` (`:3-14` vs `design-r8.md:81-92`), `$bot..$deny` (`:16-19` vs `:122-125`), and `$credKey..$gate` excluding `K7` (`:21-30,32-37` vs `:184-193,195-200`) all match `design-r8.md` byte-for-byte (`ids=True`, `allow=True`, `gateNonK7=True`).
- **4-way decoded K7 equivalence (`ALL4_DECODED_EQ=True`):**
  - Dot-sourced `$gate.K7` (`backup\WS3-Gates.ps1:31`): `978` chars / `978` UTF-8 bytes / `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4`
  - `design-r8-amendment-k7.md:14`: `978` chars / `978` UTF-8 bytes / `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4`
  - `backup\k7-convergence-role1.md:68` (after `K7: AMEND `): `978` chars / `978` UTF-8 bytes / `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4`
  - `backup\k7-convergence-role2.md:159` (after `K7: AMEND `): `978` chars / `978` UTF-8 bytes / `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4`
  - *(Factual precision note: the brief refers to a "977-character expression", inheriting a counting typo from `k7-convergence-role2.md:140`; the actual decoded expression length is **978 characters / 978 UTF-8 bytes**, and `design-r8-amendment-k7.md` avoids stating a wrong length and pins the exact SHA-256 above.)*
- **3-way PowerShell source-line equivalence (`ALL3_PSLINE_EQ=True`):** `backup\WS3-Gates.ps1:31`, `backup\k7-convergence-role1.md:65`, and `backup\k7-convergence-role2.md:156` are ordinal-identical (`1,001` chars / `1,001` UTF-8 bytes / SHA-256 `F5C99F377F24989157AD00E0FFECEAD33CF9FD40D49F43D2EE14DD956AAF149D`).
- **`design-r8-amendment-k7.md` citation accuracy:** `design-r8.md:194` is verified to be the exact `K7 = '...'` definition line in section 3 (`187–200`).

### 2. Synthetic harness execution (`PS 5.1.26100.10248`)
Command run from `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02`:
```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup\tests\WS3-Gates.checks.ps1
```
Exit code: **`0`**. Output:
```text
Parser 0 errors; allowedFile 5 accept/8 reject; allowedDir 4 accept/3 reject; OQ5 9/9 pinned and 9/9 shape; deny exclusions pass
K1-K7/S1-S5 12/12; K7 short/symbol 10/10; F48 0/8 hits; F10 0/10 hits
Decoded JSON and F25/F44 directory checks pass; F24 manifest omission rejected
Top-level JSON, wrapped scalars, path roots, junction rejection, and exact ownership checks pass; temporary tree removed
Round 3: K7 standalone closers and 65,536-space comment pass
Round 3: MatchCollection timeout throws and the content gate reports an error
Round 3: SHA-256 case control passes and 65-character U+00AD injection is rejected
```

### 3. Guarded closer cases and long whitespace timing
- **Harness coverage (`WS3-Gates.checks.ps1:86-96`):** Tests `'token = }'`, `'token: ]'`, `'token: )'`, and `'token: ")'` (`K7 >= 1, errors == 0`), plus `'token:' + (' ' * 65536) + '# harmless comment'` (`total == 0, errors == 0, elapsed < 2s`).
- **Independent closer and negative-control probes (`Test-ContentGate -Text`):**
  - **Matches (`K7=1, total=1, err=0`):** `token = }`, `token: ]`, `token: )`, `token: ")`, `token: '}`, ``token: `]``, `  token = }`, `  token:   ]`, `line1\ntoken: )`, `line1\n  token = }`, valid quoted-value JSON `{"token":"}"}`, `{"token":")"}`, `{"token":"]"}`, and openers `token: (`, `token: {`.
  - **Zero-hit controls (`K7=0, total=0, err=0`):** `"token": )`, `"token": }`, `"token": ]`, `"token": ")`, `"token": '}`, `'token': )`, `` `token`: ) ``, `{"token": )}`, `{"token": }`, `{"token": ]}`, `{"token":null}`, `{"token":""}`, `{"token":"none"}`, `{token: }`, `(token: )`, `[token: ]`, `(token: null)`, `a; token: )`, `line1\n"token": )`, `max_tokens: )`.
- **Independent 64 KiB whitespace timing probes (all `err=0`, all `< 130 ms` vs `2,000 ms` timeout):**
  - `token:` + `65,536` spaces + `# harmless comment` → `63.5 ms` (`K7=0, total=0`)
  - `token:` + `65,536` spaces + EOL → `63.7 ms` (`K7=0, total=0`)
  - `token:` + `65,536` spaces + `}` → `15.1 ms` (`K7=1, total=1`)
  - `token:` + `65,536` spaces + `)` → `14.8 ms` (`K7=1, total=1`)
  - `token:` + `65,536` spaces + `null` → `63.0 ms` (`K7=0, total=0`)
  - `token:` + `65,536` spaces + `x` → `17.6 ms` (`K7=1, total=1`)
  - `65,536` leading spaces + `token: }` → `7.9 ms` (`K7=1, total=1`)
  - `65,536` leading spaces + `token: ` + `65,536` spaces + `# c` → `67.5 ms` (`K7=0, total=0`)
  - `"token":` + `65,536` spaces + `# c` → `128.8 ms` (`K7=0, total=0`)
  - `"token":\n` + `65,536` spaces + `# c` → `66.5 ms` (`K7=0, total=0`)

### 4. Timeout propagation into the existing `errors` count
- **Implementation (`WS3-Gates.ps1:78-83`):** Changed `.Count` to `.get_Count()` on the only `[regex]::Matches(...)` call in the file; `$counts['errors']++` remains in the existing `catch` block (`Test-JsonCredentialFields:121,126` already use `[regex]::IsMatch`, which throws `RegexMatchTimeoutException` directly without a lazy `MatchCollection`).
- **Harness coverage (`WS3-Gates.checks.ps1:98-115`):** Temporarily replaces `$gate.K7` with `'^(a+)+$'`, asserts direct `.get_Count()` throws `RegexMatchTimeoutException`, asserts `Test-ContentGate -Text` returns `errors -eq 1 -and total -eq 0`, and restores `$gate.K7` in `finally`.
- **Independent PS 5.1 verification (`'^(a+)+$'` on `('a' * 10000) + '!'`):**
  - Old PS `.Count` property: did NOT throw (silently returned `$null` — confirming the R2 fail-open bug).
  - New `.get_Count()`: threw `System.Text.RegularExpressions.RegexMatchTimeoutException`.
  - `Test-ContentGate -Text` with 1 timed-out class (`K7`): `errors=1, total=0, K7=0`.
  - `Test-ContentGate -Text` with 2 timed-out classes (`K7`, `S5`): `errors=2, total=0` (accumulates per class error without aborting remaining classes).
  - `Test-ContentGate -Json` (`{"note":"<evil>"}`) with 2 timed-out classes (`K7`, `S5`): `errors=2, total=0` (propagates cleanly in the `-Json` parameter set as well).

### 5. Ordinal case-insensitive SHA-256 comparison at both `Test-PublishSet` call sites
- **Implementation (`WS3-Gates.ps1:249` and `:273`):** Both SHA-256 comparison sites now use `-not [string]::Equals(..., [StringComparison]::OrdinalIgnoreCase)`; no remaining `-ine` or `-ieq` operators exist in `WS3-Gates.ps1`.
- **Independent isolated `$env:TEMP` fixture (`TMP_CLEANED=True`):**
  - Site `:249` (manifest vs source) case-insensitivity (`upper src / lower man`): `True`
  - Site `:273` (`Get-FileHash` uppercase vs source) case-insensitivity (`lower src / lower man`): `True`
  - Both sites mixed case (`mixed src / upper man`) and exact (`upper src / upper man`): `True`
  - Site `:249` `U+00AD` 65-char injection (`upper src / shy65 man`): `False`
  - Site `:231` source regex gate (`shy65 src / upper man`): `False`
  - Site `:249` malformed/mismatch (`upper src / null man`, `upper src / empty man`, `upper src / wrong man`): all `False`
  - Site `:273` disk-hash mismatch (`wrong src / wrong man`, and same-length `5`-byte tampered payload file `'hello' → 'world'`): all `False`
  - Direct PS 5.1 control: `[string]::Equals($upperHash, $shy65, [StringComparison]::OrdinalIgnoreCase)` → `False`, whereas old `-not ($upperHash -ine $shy65)` → `True`.

### 6. Explicit review of the `"token": )` requirement conflict
- **Root cause:** In the converged 978-character `K7` expression (`296081C4…69A4`), the guarded closer branch is:
  ```regex
  (?=["'`]?[})\]])(?<=^[\t\x20]*[a-z0-9_-]+[\t\x20]*[:=][\t\x20]*)["'`]?[})\]])
  ```
  Its lookbehind requires a bare key (`[a-z0-9_-]+`) with no surrounding quotes, while `["'`]?` matches an optional unclosed opening quote immediately preceding a closing delimiter value (such as `token: ")`, which matches `K7=1`). On literal `"token": )`, the closing quote of `"token"` sits between the key and `:`, so the lookbehind fails and `K7` returns `0`.
- **Mutual incompatibility:** A round 3 brief cannot simultaneously require (a) pinning the exact converged K7 expression (`296081C4…69A4`) verbatim from both convergence files and (b) matching literal `"token": )`.
- **Alignment with prior Track A convergence:** Both `backup\k7-convergence-role1.md:13,40` (`quoted label "token": }` → `0`) and `backup\k7-convergence-role2.md:20,25,80,110` (`"token": }`, `"token" = }` → `0`) explicitly documented quoted-key bare closers as intentional `K7=0` residual/JSON-context protection (valid JSON `{"token":")"}` already triggers `K7=1` in both raw regex and `Test-JsonCredentialFields`, and Markdown retains `C3c` exact-buffer approval).
- **Verdict on whether this meets the Round 3 brief:** **Yes.** Under baseline governance ("baseline consistency beats local convenience"), Backend Lead could not unilaterally alter a converged framework regex to satisfy a conflicting example. Pinning the exact converged regex (`296081C4…69A4`), exercising `token = }`, `token: ]`, `token: )`, and `token: ")` in `WS3-Gates.checks.ps1:86-89`, and explicitly documenting the `"token": )` gap in `design-r8-amendment-k7.md:7` satisfies the Round 3 brief. If He or Ryan want raw `"token": )` to match in text, that requires a separate Role 1 + Role 2 baseline convergence amendment (including malformed-JSON false-positive and timeout re-verification), not a Round 3 rework edit.

### 7. Guardrails & non-blocking observations
- **Host and repo guardrails:** `D:\omb-memory-backup` absent (`False`); `0` `OpenMausBot-MemoryBackup` scheduled tasks (only pre-existing `\OpenMausBot Server Ensure` and `\OpenMausBot Watchdog` exist); `git rev-parse HEAD` = `5aec9807c82cd0f7a8a75233091e959ab40afa84` with empty tracked/staged diff; no edits outside this review file; no branch, commit, PR, install, live backup run, scheduled task, or room post.
- **Unverified / out of scope:** `backup\tests\Backup-BotMemory.checks.ps1` (Slice 2), Slice 3 (`Restore-Drill.ps1`), end-to-end §10 fixtures F1–F55, and live setup/uninstall.
- **Non-blocking observations:**
  1. `design-r8-amendment-k7.md` uses CRLF (`15` CRLF, `0` LF, UTF-8 no-BOM), whereas `WS3-Gates.ps1`, `WS3-Gates.checks.ps1`, and `design-r8.md` use LF.
  2. `WS3-Gates.checks.ps1:247-251` passes uppercase `$hash` in `$hashSource` and lowercase in `$hashManifest`, so the harness directly exercises ASCII case-insensitivity at `:249` while `:273` compares uppercase to uppercase (verified independently above for lowercase/mixed `$Source`).
  3. `WS3-Gates.checks.ps1` does not assert inline negative controls for the closer branch (`{token: }`, `(token: )`, `[token: ]`, `"token": )`), though all were independently verified at `K7=0, total=0, err=0`.

## Remediation items
- none

Verdict: APPROVED
