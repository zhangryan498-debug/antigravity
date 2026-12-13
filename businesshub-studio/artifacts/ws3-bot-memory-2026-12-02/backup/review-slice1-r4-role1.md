# WS3 §14 step 1, slice 1, Track A round 4 — Role 1

## Conclusion

**APPROVED** for the round 4 revision of slice 1 in this Role 1 review. Both round 3 remediation items are closed on the fingerprints below.

## Subject of review

Backend Lead’s `backup/delivery-slice1-r4.md` and its six pinned artifacts. Paths are relative to `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02`.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `backup/delivery-slice1-r4.md` | 2292 | `9C64DE8A206B23028AE08FE39DC8879A439834247438BC6D923BCDA879379D43` |
| `backup/review-slice1-r3-role1.md` | 6714 | `83926AEDAFAA97D3471CA848BF6FA61EED232D1BDAB7E48B457C267E670B0B92` |
| `backup/WS3-Gates.ps1` | 17330 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |
| `backup/tests/WS3-Gates.checks.ps1` | 15604 | `CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42` |
| `design-r8-amendment-k7.md` | 2198 | `3C484697B1CCBA00AFFD1A260EBF006B059231B58DEDA27BD31D18291AD97F99` |
| `design-r8.md` | 126789 | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` |
| `backup/k7-convergence-role2.md` | 15546 | `FFB82C60FB5E9C1538F554E66EE913BAB6B3F65CBBFC657D826EE39C013DE810` |
| `backup/k7-convergence-role1.md` | 7091 | `CD6A22D8834DCBDE974A8FB8D107AB034AB49E41CCCFA690DF97BD64BD67252D` |

All eight SHA-256 values and all seven specified byte lengths matched. The round 3 review’s hash also matched, and its observed length was 6,714 bytes. A second size and hash check after the tests matched every input above.

## Review basis

1. **Timeout isolation.** `backup/tests/WS3-Gates.checks.ps1:108–125` uses `('a' * 64) + '!'`, calls `.get_Count()` directly, checks the exception type, and asserts `errors=1` and `total=0` through the gate. `backup/WS3-Gates.ps1:75–83` forces match evaluation inside the `try` and increments the error count on exception. An independent probe kept all classes active. The unmodified gate returned `total=0, errors=0` on the 65-character input. Substituting only K7 in memory made `.get_Count()` throw `RegexMatchTimeoutException`, and `Test-ContentGate` returned `K7=0, total=0, errors=1`. Substituting `.Count` for `.get_Count()` in the function body in memory produced `total=0, errors=0`, which the round 4 assertion rejects.
2. **Quoted-key exception.** The assignment records He’s approval of the quoted-key bare closer exception with the converged pin retained. `design-r8-amendment-k7.md:3` explicitly replaces the older K7 listing at `design-r8.md:194`. The design links to the amendment at lines 33 and 210. The amendment states the exact closer outcomes at line 7, and the harness asserts them at `backup/tests/WS3-Gates.checks.ps1:86–99`. Independent Windows PowerShell results follow.

| Synthetic input or group | K7 | Total | Errors |
| --- | ---: | ---: | ---: |
| `token = }`, `token: ]`, `token: )`, `token: ")` | 1 each | 1 each | 0 each |
| `"token": )`, `"token": }`, `"token" = }` | 0 each | 0 each | 0 each |
| `{token: }`, `(token: )`, `[token: ]` | 0 each | 0 each | 0 each |
| `{"token":")"}` | 1 | 1 | 0 |
| `token:` followed by 65,536 spaces and `# harmless comment` | 0 | 0 | 0 |
| `token = <redacted>` | 0 | 0 | 0 |

The valid JSON control also returned exactly `1` through `Test-JsonCredentialFields`. The long comment completed in 59.29 ms during the independent probe.

**Decoded K7 pin.** The runtime value from `backup/WS3-Gates.ps1:31` has **978 characters and 978 UTF-8 bytes**, with SHA-256 `296081C4D71C411B2620DCD3EF37D9D21BCAD2E458602D35CCD77C21AEEC69A4`. Ordinal comparison passed against `design-r8-amendment-k7.md:14`, `backup/k7-convergence-role1.md:68`, and `backup/k7-convergence-role2.md:159`. The final probe accounted for the `K7: AMEND ` prefix on the convergence records. The annotation at `backup/k7-convergence-role2.md:140` says 978, and the six revised files contain zero stale 977 annotations.

## Verification

Windows PowerShell `5.1.26100.10248` Desktop. Each harness invocation used a fresh process from the artifact directory.

```powershell
powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File backup\tests\WS3-Gates.checks.ps1
```

- Harness exits were `0, 0, 0`. All three runs reported a clean parser, passing gate checks, and removal of the synthetic fixture tree.
- The independent probe exited `0` in its own Windows PowerShell 5.1 process. Its initial comparison stopped at the convergence record prefix. The corrected probe passed all three ordinal comparisons and the behavioral checks.
- `Test-Path -LiteralPath 'D:\omb-memory-backup'` returned `False` before and after testing. A read-only scheduled-task query found zero task names matching `*MemoryBackup*` before and after testing, including `OpenMausBot-MemoryBackup`. The harness left zero `ws3-checks-*` fixture directories.
- Live setup, scheduled execution, and end-to-end backup and restore remain unverified. This round covers the synthetic gate artifacts.

## Remediation items

None. No blockers within this slice.

Round status: complete
Remaining: Role 2’s same-revision verdict and Role 1’s same-round confirmation for Track A acceptance.
Next slice: WS3 §14 step 1, slice 2, `backup/Backup-BotMemory.ps1` and `backup/tests/Backup-BotMemory.checks.ps1`, after slice 1 acceptance.
