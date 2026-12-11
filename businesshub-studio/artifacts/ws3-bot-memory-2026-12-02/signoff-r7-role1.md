# WS3 bot-memory backup design r7 · Role 1 Track A sign-off

## Conclusion

The r6 capture, setup, manual entry and reporting fixes are present in the design. F53 leaves the post-commit P2 fault subject to a fixture rule that requires an unchanged versions tree. The response also omits a change to the historical source references. Both need correction in the next review round.

## Subject of review

- Backend Lead’s `design-r7.md` · SHA-256 `BD761AA692E1D664D4AEA75CA8AAC1703CA90B3BC2D67D4D2390FFC2D50B3F0E` · 125,774 bytes.
- `response-r7.md` · SHA-256 `9DD5850DD9C699BADB55988E11BC8B26931B596296058351597CF6454452008D` · 6,793 bytes.
- Recomputed both submitted hashes and sizes first. The r5 design, r6 design and response, and both r6 sign-offs also match the baseline digests in `response-r7.md` lines 5–11.

## Review basis

All design line references below are to the submitted r7.

| r6 remediation | Disposition | r7 evidence |
|---|---|---|
| Role 1 item 1 · Changing unapproved buffers | **RESOLVED** | Lines 291–312 retain the raw and applicable JSON gates before C3c. Only an approved tuple reaches C4. On a miss, the comparison stays in memory, evidence of change goes to C6 and a stable or inconclusive mismatch exits 2. Lines 264–269 apply the same decision in dry run. F11 (line 635) requires zero writes of the unseen variants, removal of the changing Note from staging and publication of the independent stable update. |
| Role 1 item 2 · Three total attempts | **RESOLVED** | Lines 279 and 308–320 allow the initial attempt and two retries. Attempt 3 ends in acceptance or per-file skip without a fourth capture. Line 757 specifies `changing-after-3-attempts` with `attempts=3` in the manifest and run line. F11 and F37 (lines 635, 657) cover skip and acceptance on the third attempt. The former reason appears only in the historical r5 account. |
| Role 1 item 3 and Role 2 item 3 · Manual entry | **RESOLVED** | Lines 499–504 use `&` with the pinned executable and `-Trigger manual`, capture stdout and immediately read `$LASTEXITCODE`. They require the summary exit and full child PID plus UTC creation ticks, with unknown attribution for missing or ambiguous evidence. F39 (line 659) rejects PID-only and mismatched-tick evidence. F19 (line 639) retains the shared lock. The verbatim command and capture form parse with zero errors in Windows PowerShell 5.1. The verbatim command has one invocation with operator `Ampersand`. |
| Role 1 item 4 and Role 2 item 1 · F10 line 8 | **RESOLVED** | Lines 214–223 match all ten r5 controls byte-for-byte. Line 221 restores the original non-credential URL control. The ten bodies gave zero matches across the twelve gate classes in memory. F10 retains the end-to-end expectation (line 634). |
| Role 2 item 2 · Setup order and F53 missing name approval | **RESOLVED** | Step 4 (line 796) supplies protected approvals before F20 and then F22. F20 passes through R2 to R3 with eligible names, zero source file body opens and zero backup-root opens (lines 238–245, 255–262, 640). A missing name approval under valid input still returns 2 at R2, including in names-only mode (lines 261, 673, 769). |
| Role 2 item 4(a) · Exit codes | **RESOLVED** | Lines 159, 172–174 and 261 distinguish backup R2 admission rejection (2) from invalid or unreadable input (8). Lines 359–366, 385–388, 560, 580 and 729–735 carry restore V2 rejection as 9 with zero target entries through W9, P2 and standalone. P2 preserves publication and stops pruning. The F53 fixture expectation for the P2 publication state needs the correction below. |
| Role 2 item 4(b) · R2 evidence | **RESOLVED** | Line 769 includes gate hits and missing name approval. Lines 399–405 and 778 require a matched process or certified task-instance result, with unknown attribution when the evidence cannot identify the exact process. `LastTaskResult` describes scheduler state. |
| Role 2 item 4(c) · Fields and formatting | **RESOLVED** | Lines 159, 242, 350, 560, 580, 589–594 and 745–747 name `admissionFailures` in stdout, the run line and the drill result (including an early Phase V return). Published stdout includes `manifestSha256`. Line 621 adds `R5-R1-k`. The list indentation changes retain each item’s parent. |

## Regression checks

- §§1–2 (lines 43–152) matched r5 by raw bytes, including line endings (4,908 and 3,809 bytes). F10 controls 1–10 matched r5 by raw bytes (620 bytes). The approved OQ5 naming scope and exclusions remain in effect.
- The reconciliation block (lines 399–405) and F51/F52/F55 (lines 671–672, 675) match r6 by raw bytes. Exact process identity still governs attribution. An intact partial publication can pass V1–V6 while failing V7; W9 requires the exact missing set before publishing the verified subset (lines 359–366, 560–580).
- Same-path Note fallback remains in force across C7, W6/W7, P2 and V3/V7 (lines 313–347, 385–392, 565, 578). Three demonstrated changes and a qualifying path at C7 are required. F54 (line 674) preserves the rejection of removed `old.md` as a substitute for `new.md` and the last-copy hold.
- `git diff --no-index` on the exact r6 and r7 designs returned 1 with 55 hunks, 85 additions and 82 deletions. The behavior changes and list cleanup trace to the response. The hunk at r7 line 7 adds the response pointer and removes the historical reference-base instruction without mapping that removal in `response-r7.md`. The revision title, removal of the stale retry count in the preamble and F9’s read-count wording follow the revision and retry changes.
- F53 (line 673) specifies a P2 V2 fault but gives no exception to the unchanged-versions rule for failing fixtures at line 615. It permits a changed backup to commit in W10, then fail in P2. Lines 385–388 and 735 require that run to return `(9,1)` and keep its new version, so its versions tree has changed. F46(c) (line 666) already states the corresponding post-commit expectation for a generic Phase V fault.

## Verification boundary

Static design verification covered input hashes, byte comparisons, the r6-to-r7 diff, in-memory F10 matching and PowerShell parsing. Runtime behavior, process evidence, F1–F55, live backup and restore, and Task Scheduler remain unverified. Repository tests, build and lint were outside this design review.

## Verdict and required remediation

REJECTED

1. `design-r7.md` lines 615 and 673 (§10 F53). Specify a changed run that reaches W10 and passes W9 before fault injection at P2 V2, and exempt that case from the unchanged-tree default. Require exit 9, `published=1`, zero prunes, prior versions unchanged, the new committed version still present, zero P2 target entries and `admissionFailures=1`. Keep W9’s pre-commit failure at `(9,0)) and standalone V2 at 9, with zero target entries for both. Verify by tracing F53 against §4 W9/W10/P2 and §13 before submitting the revised design.
2. `design-r7.md` lines 6–26 and `response-r7.md` lines 13–36. Restore the historical reference-base guidance or record its replacement and the reference bases explicitly in the response map. Verify each historical path can be resolved from its stated base and recheck the complete r6-to-revision diff against the response.
