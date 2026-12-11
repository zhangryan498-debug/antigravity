# WS3 §14 step 1 slice 2 round 3 — Role 1 review

## Conclusion

- **APPROVED.** The pinned round 3 capture revision closes the round 2 finding on named directory alternate data streams (ADS). This is Role 1's verdict for the same-round review.

## Subject of review

- Backend Lead's `backup/delivery-slice2-r3.md` and the exact WS3 artifacts in its round 3 dispatch. All 16 files matched their supplied byte lengths and SHA-256 digests before verification and again before saving this review.

| Artifact | Bytes | SHA-256 |
| --- | ---: | --- |
| `backup/Backup-BotMemory.ps1` | 31861 | `553B75E5BD1093C6E03CBBABC029D3A70DBF517EDA9CB0D6F5D7A193898B294C` |
| `backup/tests/Backup-BotMemory.checks.ps1` | 33328 | `90CD96AB6A4DA14D31C7A4788D7C5EC830C858B806A2636A451B92CFA40A092F` |
| `backup/WS3-Gates.ps1` | 17330 | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |
| `backup/tests/WS3-Gates.checks.ps1` | 15604 | `CC1C82264BD829FC1AEBF1CE0D5DEEF39358F06C6054641947E3456CD5163E42` |

Both shared-gate hashes also match `backup/delivery-slice1-r4.md`.

## Review basis

- [Design §2](../design-r8.md#L137) and [R1](../design-r8.md#L255) require structural rejection before source-body and backup-root access. [The directory guard](Backup-BotMemory.ps1#L47) walks through the source root. [R1 calls it](Backup-BotMemory.ps1#L69) for the root and each queued directory. [The native stream check](Backup-BotMemory.ps1#L333) accepts only `ERROR_HANDLE_EOF` from a failed enumeration and closes the handle when enumeration finds a stream. The call inspects stream metadata.
- [The R1 fixtures](tests/Backup-BotMemory.checks.ps1#L126) verified ten rejections across both dry-run modes. Each of the source root, `workspaces`, the pinned workspace, `memory`, and `memory/log` returned exit `8` at R1 with `sourceBodyOpens=0`, `captureWrites=0`, and `logWritten=0`. Each run preserved the fixture backup snapshot. The candidate-file ADS and out-of-scope directory controls also passed.
- [The shared source reader](Backup-BotMemory.ps1#L193) checks the file and its directory chain before opening a body during C1 or a comparison re-read. [The late ADS fixture](tests/Backup-BotMemory.checks.ps1#L584) added a source-root stream after staging and before C5. W4 returned exit `8` with `sourceBodyOpens=1`, `captureWrites=1`, `logWritten=1`, and `published=0`. Cleanup removed the run's staging and left foreign pending entries and the empty version tree in place.
- [The W5 stop](Backup-BotMemory.ps1#L625) preserves the capture boundary after the required-set and empty-capture checks. A clean normal fixture still reaches W5 exit `9`. [Cleanup and P3](Backup-BotMemory.ps1#L645) preserve the first failure. The harness rechecked the prior P3 failure precedence and accepted class counts, and verified staging ownership and lock release.

### Verification

The harnesses ran in fresh Windows PowerShell 5.1 processes against digest-verified copies under OS temp.

- `powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup/tests/Backup-BotMemory.checks.ps1` exited `0` with 208 passing assertion invocations, including both PowerShell parser checks.
- `powershell.exe -NoProfile -ExecutionPolicy Bypass -File backup/tests/WS3-Gates.checks.ps1` exited `0`. It reported zero parser errors and passed the shared gate, ownership, and directory checks.
- Removing the R1 guard call from a disposable copy made the capture harness exit `1` with `Expected 8 at R1. Got`. Removing only the source-reader guard call from a separate copy made the harness exit `1` with `Failed: C5 source ancestor ADS rejected before comparison body`.

## Remediation items

None.

## Verification boundary

This review used synthetic OS-temp fixtures. The approval covers R0–R4, W1–W4, W5 rules 1–4 and the empty-capture check, pre-publication cleanup, and P3. W5 history rule 5, W6–W10, P1–P2, restore consumption, post-commit reconciliation, and live setup remain unverified. The standalone F41, C5 disappearance, C4 staged digest mismatch, and C7 fallback selection probes from round 2 were outside this round's harness. Repository-wide application build and lint were outside this PowerShell slice.

Round status: complete
Remaining: Role 2's independent verdict on the same round 3 pins.
Next slice: WS3 §14 step 1 slice 3, `backup/Restore-Drill.ps1`, after same-round acceptance.
