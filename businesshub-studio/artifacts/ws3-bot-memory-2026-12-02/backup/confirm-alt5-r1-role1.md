# WS3 4a-alt5 Round 1 Role 1 confirmation

## Conclusion

**APPROVED.** Role 1 confirms Track A Round 1 acceptance of WS3 4a-alt5 for synthetic approval provenance in schema-3 manifests, Phase V validation, and P2 approval rotation. Both reviewers explicitly approved the same delivery revision in Round 1.

## Subject of review

Backend Lead · `ws3/slice4b-publication` · local delivery

| Round 1 record | SHA-256 |
| --- | --- |
| [Delivery](delivery-alt5-r1.md) | `4F59D8FABC3B286ADC9B579920071760E16259B70318A13DDB571ADB8CAF998C` |
| [Role 1 first-position approval](review-alt5-r1-role1.md) | `D68679EB9C8C98902355B673665F5D124A72AECB5AEB1B704A831A3E983C7CB3` |
| [Role 2 cross-review approval](review-alt5-r1-role2.md) | `E2EF7CA0C8EEA937791313CA150F0DAFF608DB248E11A38923EEED0AFC0393AC` |

## Review basis

`Get-FileHash -Algorithm SHA256` matched all three records. The two reviews record `APPROVED` at line 5 and cite the same delivery digest at line 10. The Role 2 review also cites the Role 1 review digest at line 11.

Each reviewer independently ran all five synthetic suites in fresh Windows PowerShell 5.1 processes. The receipts record 1,054 assertions per reviewer and exit `0` for all five suites. Phase V rejected missing or malformed `approvalSha256` before creating a restore target. A tuple-preserving rotation pruned both eligible expired versions and preserved the newest manifest. A rotation that withdrew an expired version's tuple blocked pruning with exit `9` and preserved that version byte-for-byte.

## Remediation items

None.

## Verification limits

- This confirmation verifies the three pinned records. Test results and read-only observations of the installed task and files come from the pinned receipts.
- Live activation, scheduled runs, live approval creation and rotation, and live restore remain unverified. The reviewers observed a disabled scheduled task and an empty installed versions directory. Phase V rejects pre-slice schema-3 manifests that lack `approvalSha256`.
- Real NTFS file-symlink rejection remains unverified on worker1. Role 2's extra stdin probe returned no output, and its observation about a withdrawn tuple on a non-expired version comes from static analysis.
- Application and server build, lint, and tests were outside this slice.
