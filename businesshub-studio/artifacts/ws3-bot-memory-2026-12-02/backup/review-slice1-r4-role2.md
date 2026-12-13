# WS3 §14 step 1, slice 1, Track A round 4 — Role 2 review

## Conclusion
- **APPROVED** — Track A Round 4 Role 2 verdict on WS3 §14 step 1, slice 1 (`backup/WS3-Gates.ps1`, `backup/tests/WS3-Gates.checks.ps1`, `design-r8-amendment-k7.md`, `design-r8.md`, `backup/k7-convergence-role2.md`, `backup/k7-convergence-role1.md`). Both Role 1 Round 3 remediation items and the `977` → `978` metadata correction are independently verified on fresh Windows PowerShell 5.1 processes; all file byte lengths, SHA-256 hashes, and the 4-way 978-character K7 pin match exactly. Blockers: none.

## Subject of review
- **Submitter:** Backend Lead (`backup/delivery-slice1-r4.md`) · WS3 §14 step 1, slice 1, Round 4 (Track A; Role 1 receives the same revision in parallel).
- **Artifact root:** `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02` on repository `HEAD` `5aec9807c82cd0f7a8a75233091e959ab40afa84`.
- **Owner ruling applied:** He explicitly approved the raw-text scope exception for quoted-key bare closers (`K7=0`), retaining the converged 978-character K7 pin.

### Exact reviewed hashes and byte lengths

| File (relative to artifact root) | Expected Bytes | Actual Bytes | SHA-256 | Match |
| --- | ---: | ---: | --- | --- |
| `backup/WS3-Gates.ps1` | 17330 | 17330 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` | Exact (unchanged from R3) |
| `backup/tests/WS3-Gates.checks.ps1` | 15604 | 15604 | `CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42` | Exact |
| `design-r8-amendment-k7.md` | 2198 | 2198 | `3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99` | Exact |
| `design-r8.md` | 126789 | 126789 | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` | Exact |
| `backup/k7-convergence-role2.md` | 15546 | 15546 | `FFB82C60FB5E9C1538F554E66EE913BAB6B3F65CBBFC657D826EE39C013DE810` | Exact |
| `backup/k7-convergence-role1.md` | 7091 | 7091 | `CD6A22D8834DCBDE974A8FB8D107AB034AB49E41CCCFA690DF97BD64BD67252D` | Exact |
| `backup/delivery-slice1-r4.md` (delivery) | 2292 | 2292 | `9C64DE8A206B23028AE08FE39DC8879A439834247438BC6D923BCDA879379D43` | Exact |
| `backup/review-slice1-r3-role1.md` (R3 ref) | — | 6714 | `83926AEDAFAA97D3471CA848BF6FA61EED232D1BDAB7E48B457C267E670B0B92` | Exact |

### Decoded K7 pin and PowerShell literal parity
- **Decoded K7 pin (`backup/WS3-Gates.ps1:31`):** `978` characters / `978` UTF-8 bytes, SHA-256 `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4`.
- **4-way ordinal equality:** exact match (`StringComparison.Ordinal`) across:
  1. `backup/WS3-Gates.ps1:31` (`$gate.K7` after dot-sourcing),
  2. `design-r8-amendment-k7.md:14`,
  3. `backup/k7-convergence-role2.md:159` (after exact `K7: AMEND ` prefix),
  4. `backup/k7-convergence-role1.md:68` (after exact `K7: AMEND ` prefix).
- **3-way PowerShell source line equality:** `backup/WS3-Gates.ps1:31`, `backup/k7-convergence-role2.md:156`, and `backup/k7-convergence-role1.md:65` are ordinally identical (`1001` chars, UTF-8 SHA-256 `F5C99F377F24989157AD00E0FFECEAD33CF9FD40D49F43D2EE14DD956AAF149D`).
- **Stale `977` scan:** `Select-String -Pattern '\b977\b'` across all 6 reviewed files plus `backup/delivery-slice1-r4.md` returned `0` hits (`backup/k7-convergence-role2.md:140` and `design-r8-amendment-k7.md:11` both record `978`).

## Review basis

### 1. Remediation Item 1 — Timeout fixture isolation (`backup/review-slice1-r3-role1.md:62`)
- **Code inspected (`backup/tests/WS3-Gates.checks.ps1:108-125`):**
  - Line 110 isolates `$gate = [ordered]@{ K7 = '^(a+)+$' }` inside `try`, restored in `finally` at line 124.
  - Line 111 defines `$timeoutInput = ('a' * 64) + '!'`.
  - Lines 113–120 call `[regex]::Matches($timeoutInput, $gate.K7, [Text.RegularExpressions.RegexOptions]::None, [TimeSpan]::FromMilliseconds(1)).get_Count()` and assert `$_.Exception.GetBaseException() -is [Text.RegularExpressions.RegexMatchTimeoutException]` (rethrowing non-timeout exceptions).
  - Lines 121–122 invoke `Test-ContentGate -Text $timeoutInput` and assert `$counts.errors -eq 1 -and $counts.total -eq 0`.
- **Gate implementation (`backup/WS3-Gates.ps1:75-85`):** unchanged from Round 3; line 78 forces evaluation via `.get_Count()` with `[TimeSpan]::FromSeconds(2)` inside `try` and increments `$counts['errors']` on catch.
- **Independent fresh PS 5.1 (`5.1.26100.10248`) verification:**
  - Lazy `[regex]::Matches(...)` constructs without throwing (`lazyConstructOk=True`), and forced `.get_Count()` throws `RegexMatchTimeoutException` (`directGetCountThrows=True`).
  - Harness form (`$gate = [ordered]@{ K7 = '^(a+)+$' }`): `errors=1 total=0 K7=0` (`2016.8 ms`).
  - Full 12-class `$gate` with only `K7` substituted by `'^(a+)+$'`: `errors=1 total=0 nonZero=[]` (`1991.8 ms`); standalone `K6` on `('a' * 64) + '!'` returned `hits=0` in `4.391 ms` — proving complete isolation from K6 and all other 11 classes even when the entire class table runs.
  - `Test-ContentGate -Json` on JSON string `'"' + $timeoutInput + '"'` with K7 substituted also propagated the timeout into `errors=1 total=0`.
  - `$gate` restoration confirmed after `finally` (`keys=12`, `k7Len=978`).

### 2. Remediation Item 2 — Quoted-key bare closer scope exception & test coverage (`backup/review-slice1-r3-role1.md:63`)
- **Governing amendment (`design-r8-amendment-k7.md:3-11`):**
  - Line 3 states the amendment replaces `design-r8.md` section 3, line 194 for WS3 step 1 slice 1 rounds 3 and 4.
  - Line 7 explicitly documents the owner-approved scope boundary: `K7=1` for `token = }`, `token: ]`, `token: )`, and `token: ")`; `K7=0` for quoted-key bare closers (`"token": )`, `"token": }`, `"token" = }`) and inline bare closers (`{token: }`, `(token: )`, `[token: ]`); and both raw K7 and `Test-JsonCredentialFields` recognizing valid JSON `{"token":")"}`.
- **Design cross-references (`design-r8.md:33,210`):**
  - Line 33 ends with: `The [K7 amendment](design-r8-amendment-k7.md) defines the raw-text closer exceptions.`
  - Line 210 ends with: `See the [K7 amendment](design-r8-amendment-k7.md) for raw-text closer exceptions.`
- **Harness assertions (`backup/tests/WS3-Gates.checks.ps1:86-99`):**
  - Lines 86–89 assert all 4 standalone closer positives (`token = }`, `token: ]`, `token: )`, `token: ")`) return exact `K7=1`, `total=1`, `errors=0`.
  - Lines 91–94 assert all 3 quoted-key bare closer exceptions (`"token": )`, `"token": }`, `"token" = }`) and all 3 inline controls (`{token: }`, `(token: )`, `[token: ]`) return exact `K7=0`, `total=0`, `errors=0`.
  - Lines 96–99 assert valid JSON `{"token":")"}` returns `K7=1`, `errors=0` in raw `Test-ContentGate -Text` and `1` in `Test-JsonCredentialFields`.
- **Independent fresh PS 5.1 probes (exact outputs):**
  - Standalone closer positives (4/4 exact `1`, other 11 classes `0`):
    - `token = }` → `K7=1 total=1 errors=0 otherSum=0`
    - `token: ]` → `K7=1 total=1 errors=0 otherSum=0`
    - `token: )` → `K7=1 total=1 errors=0 otherSum=0`
    - `token: ")` → `K7=1 total=1 errors=0 otherSum=0`
  - Documented zero-count exceptions, inline controls, and extra quote variants (8/8 exact `0`):
    - `"token": )`, `"token": }`, `"token" = }` → `K7=0 total=0 errors=0` each
    - `{token: }`, `(token: )`, `[token: ]` → `K7=0 total=0 errors=0` each
    - `'token': )`, `` `token`: } `` → `K7=0 total=0 errors=0` each
  - Valid JSON closer `{"token":")"}`: raw `Test-ContentGate -Text` → `K7=1 total=1 errors=0`; `Test-JsonCredentialFields` → `1`; `Test-ContentGate -Json` → `K7=2 total=2 errors=0` (1 structured + 1 synthesized `token=)`).
  - Additional standalone edge positives: `  token = }`, `token: ] # trailing`, `token: )  ` → `K7=1 total=1 errors=0` each.
  - 65,536-space stress probes (no regression):
    - `comment`: `K7=0 total=0 errors=0` (`64.28 ms`)
    - `closer`: `K7=1 total=1 errors=0` (`15.91 ms`)
    - `placeholder`: `K7=0 total=0 errors=0` (`69.45 ms`)

### 3. Synthetic harness runs (3 fresh Windows PowerShell 5.1 processes)
Command executed from `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02` under Windows PowerShell `5.1.26100.10248`:

```powershell
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File backup\tests\WS3-Gates.checks.ps1
```

- **Run 1:** `exit=0` (`3193.6 ms`)
- **Run 2:** `exit=0` (`3200.9 ms`)
- **Run 3:** `exit=0` (`3062.4 ms`)

Exact output observed on all three runs:

```text
Parser 0 errors; allowedFile 5 accept/8 reject; allowedDir 4 accept/3 reject; OQ5 9/9 pinned and 9/9 shape; deny exclusions pass
K1-K7/S1-S5 12/12; K7 short/symbol 10/10; F48 0/8 hits; F10 0/10 hits
Decoded JSON and F25/F44 directory checks pass; F24 manifest omission rejected
Top-level JSON, wrapped scalars, path roots, junction rejection, and exact ownership checks pass; temporary tree removed
Round 4: K7 standalone, quoted-key, inline, and JSON closer checks and 65,536-space comment pass
Round 3: MatchCollection timeout throws and the content gate reports an error
Round 3: SHA-256 case control passes and 65-character U+00AD injection is rejected
```

### 4. Environment, isolation, and guardrail verification
- `Test-Path -LiteralPath 'D:\omb-memory-backup'` returned `False`.
- `Get-ScheduledTask -TaskName 'OpenMausBot-MemoryBackup'` returned `0` tasks (only the unrelated host OpenMausBot tasks `OpenMausBot Server Ensure` and `OpenMausBot Watchdog` exist).
- Repository `HEAD` remains `5aec9807c82cd0f7a8a75233091e959ab40afa84`; zero tracked modifications or staged changes; `backup\tests` contains no leftover temporary `ws3-checks-*` directories; write-probe branch/worktree untouched; no reviewed files were modified.

## Blockers
- none

## Remediation items
- none

Verdict: APPROVED
