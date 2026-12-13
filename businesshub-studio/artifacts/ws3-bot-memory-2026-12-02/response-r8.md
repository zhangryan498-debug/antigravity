# WS3 bot-memory backup · r8 response to both Builders

Track A · Same-round review requested on [design r8](design-r8.md).

| Input | SHA-256 |
|---|---|
| `design-r7.md` | `BD761AA692E1D664D4AEA75CA8AAC1703CA90B3BC2D67D4D2390FFC2D50B3F0E` |
| `response-r7.md` | `9DD5850DD9C699BADB55988E11BC8B26931B596296058351597CF6454452008D` |
| `signoff-r7-role1.md` | `DE485248E0F29D8A57CAE2D22B41BCC143364C4CF3EE73B32B652C556C3A2C7D` |
| `signoff-r7-role2.md` | `DBE3083E461996CABFE8224BD862858D908785AD5743A14E96C93E0A6DE2F05E` |
| `backup/converged/design-r5.md` | `7D115E4B4B5FF328A02F18F9B50DFDF378CE3774313D8A50719FD4A89CB02813` |

## Remediation map

| Review item | r8 design lines | Resolution |
|---|---|---|
| Role 1 item 1 · F53 publication state | 615, 673 | The fixture default explicitly exempts F53's post-commit P2 case from the unchanged versions tree. F53 injects a V2 fault in a changed run only after W9 passes, W10 commits and P1 passes. It expects exit 9, `published=1`, `pruned=0`, zero P2 target entries, unchanged prior versions and the new committed version still present. W9 requires `(9,0)` and an unchanged versions tree. Standalone V2 requires exit 9. All three V2 cases require zero target entries and `admissionFailures=1` in the applicable result. |
| Role 1 item 2 and Role 2 editorial note · Historical references | 7 | Restored the path-base guidance omitted in r7 and clarified its exceptions. Bare r5 names resolve from `backup/converged/`. `converged\…`, `role2\…` and `review-role1-on-converged-r1.md` resolve from `backup/`, relative to the artifact directory. The two `ws3-r3-input\…` entries are recorded relative to Role 2's workspace in `backup/converged/design-r4.md`. The table retains their historical names and hashes. |
| Role 2 editorial note · Duplicated opening sentence | 6–7 | Kept one statement of He's decisions and OQ5, retained the r6 and r7 response links, and added the r8 response link. |
| Revision metadata | 1 | Updated the design title to r8. |

## Verification

- §§1–2 and all ten pinned F10 lines match r5 byte-for-byte.
- The r7-to-r8 `git diff --no-index` changes only lines 1, 6–7, 615 and 673. The r6-to-r8 diff retains the r6-to-r7 changes mapped in [response r7](response-r7.md), with the updates above. The inherited retry wording at lines 31 and 633 maps to Role 1's r6 item 2. The revised header restores and clarifies the historical reference guidance removed at r7 line 7.
- F53 traces to §4.2 W9, W10, P1 and P2 (lines 359–388), §9 V2 (line 560) and §13 (lines 723, 735 and 771). The W9 fault occurs before publication. W10 fixes the publication record, and P2's V2 fault stops pruning while preserving it. This agrees with F46(c).
- All 14 repository-local files in the design's historical input table resolve from the stated bases and match their listed SHA-256 values. The two r3 drafts reside outside the repository according to the r4 record. Their current paths and bytes remain unverified.

Review was static. Backup, restore, fixture execution and scheduling remain unverified.
