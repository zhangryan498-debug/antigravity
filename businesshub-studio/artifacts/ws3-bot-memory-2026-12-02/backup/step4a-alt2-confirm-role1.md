# WS3 step 4a-alt2 — Role 1 formal confirmation

## Conclusion

**APPROVED** for static design. Track A, Option C, Round 2. Role 1 confirms that both reviewers explicitly approved the same two draft revisions in Round 2. This completes Track A acceptance for those exact design drafts.

## Subject of review

| Role in Round 2 | File | SHA-256 |
| --- | --- | --- |
| Backend Lead amendment draft | [design-r8-amendment-s3c-draft.md](design-r8-amendment-s3c-draft.md) | `C9E08DCADB4FB88FB7B5031C095FE88F47B91C2FB46EA917BB97831A7E76B982` |
| Backend Lead installed-script gap draft | [step4a-alt2-scriptgaps.md](step4a-alt2-scriptgaps.md) | `6F0A8C5296A7662335284D7DFC8FE41E34EEB3B9C11A0299D2958DB45844862E` |
| Role 1 initial `APPROVED` verdict | [step4a-alt2-review-role1.md](step4a-alt2-review-role1.md) | `AE0B799F9066CCC1D004BDE231C45C783CB5B40E3B45C26AE4EF131BCAEF135F` |
| Role 2 independent `APPROVED` verdict | [step4a-alt2-review-role2.md](step4a-alt2-review-role2.md) | `E7BFD7AF3183402C40BAD31B4AAC14ACB52F7B8C9DCF2D6958AA732FB183FF1B` |

## Review basis

Recomputed all four SHA-256 digests from the file bytes. Both verdicts identify Track A, Option C, Round 2 and list both draft filenames with the same full digests shown above. Role 2 also identifies the exact Role 1 Round 2 verdict by filename and digest.

Both verdicts close the three Round 1 design findings. The design specifies common native initialization before dependent checks, internal W1 lease acquisition after R2 and R3 with independent restore lease switches limited to fixtures, and a two-file read-only startup exception with zero Phase R backup-data I/O and zero backup-root writes.

## Remediation items

None.

## Open implementation notes

Role 2 recorded the following non-blocking items for the implementation round.

1. Give the shared native initializer a distinct name or unify initialization. The gates import at `Backup-BotMemory.ps1:540` must preserve the existing `Add-NativeSupport` behavior at line 302. Initialize shared native support before R2 opened-instance validation so `-DryRun` and `-NamesOnly` can use `IsCurrentRegularFile`, and W3 at line 648 can use `CreateNewDirectory`.
2. Preserve distinct failure categories in the shared approval and lock helpers for reparse points, alternate streams, and mismatched or invalid approval. Preserve backup exits `8` and `4`, and the restore counters `reparse`, `altStreams`, `admissionFailures`, and `missingOrMismatch` covered by `tests/Restore-Drill.checks.ps1:406–428`.
3. Keep the argument and caller-lease checks ordered so `tests/Lease-Boundary.checks.ps1:11–16` still exercises missing, foreign, and disposed lease rejection. Update the synthetic fixture to supply `approvals.json` if Phase V approval validation would otherwise stop those cases early.
4. Include the closing braces when editing the three anchored ranges. They fall at `Restore-Drill.ps1:364`, `Backup-BotMemory.ps1:478`, and `Restore-Drill.ps1:662`.

## Pending decisions and verification

Ryan’s risk decision remains pending. The shared `28030` identity and silent UAC policy leave the approval input, task, runtime, and local evidence within reach of processes running as that identity. Tamper detection depends on executing the reviewed runtime with its pinned digest. The approval file creation, digest publication, and reconciliation with the runtime pin remain pending.

Implementation and synthetic fixture runs remain unverified. This confirmation checked the four pinned review artifacts. Installation, task activation, and live execution require separate authorization. Live-source restore remains subject to r8’s per-attempt authorization.
