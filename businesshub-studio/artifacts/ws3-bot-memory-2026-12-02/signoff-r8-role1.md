# WS3 bot-memory backup design r8 · Role 1 Track A sign-off

## Conclusion

APPROVED

## Subject of review

- Backend Lead · design round 8 · Track A Role 1 review.
- `design-r8.md` · 126,620 bytes · SHA-256 `E67E030576F06FBF782BE66A27A5A23B183033A98C55A946A71D8EC97DDE12A8`.
- `response-r8.md` · 3,083 bytes · SHA-256 `8855004B4FF6CB366EF8A9E44A652BF7F0EB5F0A23AFA53C9F029AD75ACE4F5E`.
- `signoff-r7-role1.md` · SHA-256 `DE485248E0F29D8A57CAE2D22B41BCC143364C4CF3EE73B32B652C556C3A2C7D`.

## Review basis

1. **F53 publication state.** `design-r8.md` lines 615 and 673 exempt the post-commit P2 case from the unchanged versions-tree rule. The changed run passes R2 and W9, commits at W10, passes P1 and faults at V2 in P2. It must return exit 9 with `published=1`, `pruned=0`, zero target entries, unchanged prior versions and the new version present (version delta `+1`). The separate W9 case requires `(9,0)` and an unchanged versions tree. The standalone V2 case requires exit 9. All three require zero target entries and `admissionFailures=1` in the applicable result. These expectations agree with W9/W10 and P1/P2 (lines 359–388), V2 (line 560), F46(c) (line 666) and §13 (lines 723, 735 and 771).
2. **Historical references.** `design-r8.md` line 7 restores path guidance omitted from r7, and `response-r8.md` maps that edit. The stated bases resolve all 14 repository-local entries in the input table. Their SHA-256 values match. Both external r3 paths and their recorded digests agree with `backup/converged/design-r4.md` lines 16–17. The live external files were outside this review.
3. **Pinned r5 text.** Raw byte comparisons including line endings matched §1 (4,908 bytes, r8 lines 43–109), §2 (3,809 bytes, r8 lines 110–152) and all ten F10 control lines (620 bytes, r8 lines 214–223) against `backup/converged/design-r5.md`.
4. **Revision scope.** `git diff --no-index` for r7 to r8 returned 1 with four hunks and five lines replaced. A raw comparison confirmed that the only changed lines are 1 (revision metadata), 6–7 (response links and reference paths), 615 (fixture exception) and 673 (F53). Each maps to `response-r8.md`. The r6-to-r8 diff retains the r6-to-r7 edits outside those five lines. The inherited retry wording at r8 lines 31 and 633 follows the three-attempt rule mapped in both responses.
5. **Input integrity.** Local SHA-256 and size checks on both r8 inputs matched the submission before and after review. All five baseline file digests in the response also matched.

## Remediation items

None.

## Verification boundary

This is a static Role 1 verdict on the exact r8 design and response above. Track A acceptance requires Role 2 approval on the same pair in this round. Fixtures, live backup and restore, and Task Scheduler remain unverified. Repository tests, build and lint are outside the design-only scope.
