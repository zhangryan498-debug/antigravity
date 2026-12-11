# WS3 §14 step 1, slice 1, Track A round 3

## Conclusion

Role 1 rejects this revision. The required harness exited 1 on its first run, and the quoted-key case remains outside the pinned expression's coverage. The exact pin and both hash comparisons are confirmed.

## Subject of review

Backend Lead's working-tree artifacts under `D:/work/antigravity/businesshub-studio/artifacts/ws3-bot-memory-2026-12-02`, on repository HEAD `5aec980`. The previous round's gates approval applied to SHA-256 `220871C4E1C5BDEB883F19227F9E2AD80C78DB5D9364511BE0C1F65514CE848A`.

| Artifact | Bytes | SHA-256 |
| --- | ---: | --- |
| `backup/WS3-Gates.ps1` | 17330 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |
| `backup/tests/WS3-Gates.checks.ps1` | 14964 | `69176EF484AA80F5B912A5E8CBCEFB315CA093553582A8B1D94B48EE691AFEB4` |
| `design-r8-amendment-k7.md` | 1833 | `7FD63F1C6208262ECC5D5CC8174B1266A2B08CD111CEE2B96A3F474E817C0DD3` |

All three sizes and hashes matched the brief before and after the checks.

## Review basis

- **Decoded pin.** Windows PowerShell decoded `backup/WS3-Gates.ps1:31` to 978 characters and 978 UTF-8 bytes. Ordinal equality passed against `backup/k7-convergence-role1.md:68`, `backup/k7-convergence-role2.md:159`, and `design-r8-amendment-k7.md:14`. The decoded SHA-256 is `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4`. The brief and the annotation at `backup/k7-convergence-role2.md:140` give a length of 977. The matching digest and three ordinal comparisons identify the reviewed expression.
- **Guarded closer behavior.** `token = }`, `token: ]`, `token: )`, and `token: ")` each returned `K7=1 total=1 errors=0`. The 65,536-space comment, closer, and placeholder probes returned `K7=0`, `1`, and `0` with zero errors in 62.03, 15.08, and 60.65 ms respectively. The delimiter lookahead at `backup/WS3-Gates.ps1:31` checks for a closer before the backwards prefix scan.
- **Requirement conflict.** The literal `"token": )` returned `K7=0 total=0 errors=0`. The closer lookbehind starts from a bare key. The harness case at `backup/tests/WS3-Gates.checks.ps1:86` puts the opening quote before the value of a bare key. A fully quoted closer value was independently detected. The pin implements the bare-key rule and the disclosed exception in `design-r8-amendment-k7.md:3–9`. It cannot satisfy a round 3 positive assertion for that exact quoted-key input, and the broader coverage claim at `design-r8.md:33,210` still conflicts with the observed result. Approval of that exception or a revised pin is required if the positive remains part of acceptance.
- **Timeout path.** `backup/WS3-Gates.ps1:75–83` forces evaluation via `.get_Count()` inside the `try` and increments `errors` on exception. With a short synthetic input and a substitute K7 pattern in memory, the original gate returned `K7=0 total=0 errors=1`. With the original long fixture, a standalone K6 measurement took 1761.61 ms against the 2-second budget, and the substitute K7 pattern threw `RegexMatchTimeoutException`. The aggregate retry of the timeout case returned `errors=1`. The first failing assertion does not print the actual count. The long fixture leaves the exact-one assertion exposed to an additional K6 timeout.
- **Hash call sites.** `backup/WS3-Gates.ps1:249` compares the manifest hash to the source digest using `[StringComparison]::OrdinalIgnoreCase`. Line 273 applies the same comparison to the staged file's computed SHA-256. Line 231 validates the source digest as 64 ASCII hexadecimal characters.

## Verification

Windows PowerShell `5.1.26100.10248` Desktop. The required command ran from the artifact directory:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup\tests\WS3-Gates.checks.ps1
```

- First run exited `1` at `backup/tests/WS3-Gates.checks.ps1:112` with `Failed: content gate counts regex timeout as an error`.
- The second run and the separate in-memory diagnostic are recorded below. The in-memory diagnostic shortened only the timeout fixture input and added isolated assertions for the two hash call sites. Verification used synthetic inputs and the harness's disposable tree.

```text
Pristine harness rerun exit: 0
Parser 0 errors; allowedFile 5 accept/8 reject; allowedDir 4 accept/3 reject; OQ5 9/9 pinned and 9/9 shape; deny exclusions pass
K1-K7/S1-S5 12/12; K7 short/symbol 10/10; F48 0/8 hits; F10 0/10 hits
Decoded JSON and F25/F44 directory checks pass; F24 manifest omission rejected
Top-level JSON, wrapped scalars, path roots, junction rejection, and exact ownership checks pass; temporary tree removed
Round 3: K7 standalone closers and 65,536-space comment pass
Round 3: MatchCollection timeout throws and the content gate reports an error
Round 3: SHA-256 case control passes and 65-character U+00AD injection is rejected

In-memory diagnostic exit: 
0
Independent hash checks: ASCII case accepted at both sites, same-length mismatch rejected at each site
Parser 0 errors; allowedFile 5 accept/8 reject; allowedDir 4 accept/3 reject; OQ5 9/9 pinned and 9/9 shape; deny exclusions pass
K1-K7/S1-S5 12/12; K7 short/symbol 10/10; F48 0/8 hits; F10 0/10 hits
Decoded JSON and F25/F44 directory checks pass; F24 manifest omission rejected
Top-level JSON, wrapped scalars, path roots, junction rejection, and exact ownership checks pass; temporary tree removed
Round 3: K7 standalone closers and 65,536-space comment pass
Round 3: MatchCollection timeout throws and the content gate reports an error
Round 3: SHA-256 case control passes and 65-character U+00AD injection is rejected
```

## Remediation items

1. `backup/tests/WS3-Gates.checks.ps1:98–114` — Isolate the timeout fixture from K6 by shortening the test input to `('a' * 64) + '!'` or using an equivalent input isolated to the substitute K7. Retain the direct exception assertion and the `errors=1`, `total=0` API assertion. Rerun the pinned harness on Windows PowerShell 5.1 and record the revised hash and exit 0.
2. `design-r8.md:33,210`, `design-r8-amendment-k7.md:3–9`, and `backup/tests/WS3-Gates.checks.ps1:86–89` — Resolve whether the standalone quoted-key example must be positive. Record the explicit exception in the governing design and test its expected zero if the owner accepts the bare-key scope. If the quoted-key positive is required, agree on and pin a revised pattern and add an assertion that the literal produces one hit. Verify the intended result and the existing closer, comment, and placeholder controls against the agreed pin.

Correct the 977-character annotation in the delivery record and convergence metadata to 978 without changing the reviewed digest.

Verdict: REJECTED
