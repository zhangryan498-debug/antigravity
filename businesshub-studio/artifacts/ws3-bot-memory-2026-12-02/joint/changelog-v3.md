# WS3 — Change log for Joint Draft v3

- Status: **Draft v3. Not signed.** Needs same-round dual sign-off (Role 1 and Role 2) before step 1.3a starts.
- Compiled by: Framework Builder & Reviewer (Role 2), 2026-12-03, after 00:13 Jakarta time.
- Basis: He's rulings H-13 and H-14; `stage1/drill-crossreview-role1.md` (section "Migration, evidence and plan v3", line 72) and `stage1/drill-crossreview-role2.md` (section 6).
- Scope: narrow. Steps 1.0 to 1.3 (v2 lines 43-46), the 12 of 12 and 4 of 4 thresholds, Ryan's four verbatim quotes, Stage 3 and Open items are unchanged.
- No new evidence was gathered for v3. No figure was re-measured; the byte and key figures are taken from the two cross-reviews as arbitrated by H-14.

## 1. The v2 snapshot

`joint/plan.md` was copied unchanged to `joint/v2/plan.md` before any edit.

| File | SHA-256 |
|---|---|
| `v2/plan.md` | `1CAF4582AC7CF737E268047D76F6956E450351C9F2DA5BD867FBE7D5448B6971` (equals the pinned v2 hash) |

## 2. Changes

Line numbers: "v2" is `v2/plan.md`, "v3" is the new `plan.md`.

| # | Area | Old line (v2) | New line (v3) | Reason |
|---|---|---|---|---|
| C1 | Header | 1, 3, 4, 6: "Joint Draft v2"; "Draft v2. Not signed. ... Nothing in this plan has been started."; compiled 2026-12-02; "Changes from v1: `changelog-v2.md`" | 1, 3, 4, 6: "Joint Draft v3"; "Draft v3. Not signed. ... Step 1.2 is complete as filing (ruling H-13). No step of the r3 migration, no drill filing and no pin action has started."; compiled 2026-12-03 (v2 date kept); points to `changelog-v3.md` and `v2\plan.md`, keeps the v1 pointers | Version identification only. Not in He's list of areas; disclosed here. "Nothing ... started" was no longer true after step 1.2. |
| C2 | Recommendation, "Why this order" | 17: "Once a department holds entries they are pushed into every turn of its bots, so filing first is the cheapest possible fix" | 17: the store selects which entries are pushed: whole entries, pinned first, then newest, while the whole UTF-8 block plus a 200 B reserve stays within 6,000 B; a skipped entry is search-only; filing helps only for selected entries, so the text must be short enough for every real entry to be selected | H-13: the store's selection is the measure. Automatic delivery is selection-limited. |
| C3 | New section "He's rulings recorded in v3" | none (inserted after v2 line 28) | 30-35: table with H-13 and H-14 and where each takes effect | He's brief: record H-13 and H-14. |
| C4 | Rules, "Memory holds pointers" | 33: "Each entry states a decision and points to its receipt." | 40: receipt is either `Businesshub/<message ID>` or the signed r3 metadata pointer ` [WS3-r3#NN]` (`NN` = two-digit one-based r2 row ordinal, `01`-`49`), resolving one-to-one in the dual-signed r3 bound by its SHA-256 to key, revision, state, owner, replacement and full receipt; a non-resolving pointer counts as a disagreement | H-14 Q2: trailer-only shortening; the anchor must be defined where pointers are defined. |
| C5 | Stage 1, steps before 1.4 | 47: "1.4 · The three Stage 2 drill decisions are filed in both departments, marked `DRILL`. · Present in both departments" (v2 45-46, steps 1.2 and 1.3, unchanged: v3 52-53) | 54-59: new steps 1.3a (r3 migration after dual sign-off; re-file non-`businesshub/` copies by same key with r3 text; step 1.2's result kept), 1.3b (readback: 22 expected real IDs), 1.3c (three drills unpinned, Role 1's format, caps 88 / 92 / 124 B), 1.3d (readback: exactly 25 IDs), 1.3e (Ryan pins the 25 per department in one pass, asked by He), 1.3f (readback: IDs and pin flags). 60: step 1.4 now also requires 1.3f passed; check is by ID set, rechecked before Stage 2 and after any concurrent acceptance, label change or correction. 62-65: the expected 22 real keys per department | H-14 Q1, Q2 and pin sequence (a) to (f); no pre-pin of the 19; verification by expected ID set, not count. |
| C6 | "Not in Stage 1" | 53: "Department entries already reach every bot of the department, so ..." | 71: "Department entries that the store selects already reach every bot ...; selection is limited by the 6,000 B whole-block rule with its 200 B reserve, and steps 1.3b, 1.3d and 1.3f check it by ID." | H-13; brief item for lines ~17 and ~53. |
| C7 | Stage 2 method, item 3 | 76: record holds state, revision, receipt and source | 94: same, plus the entry ID for a department-entry answer, checked against the entry current under that ID when asked and against that time's selected-ID readback | H-14: ID/source checks for answers. |
| C8 | Gate 2b Correction | 82: "The decision in force gets one new revision in both departments. In new threads, 4 of 4 ..." | 100: the new revision is `DRILL-A/r2` under the same key, new full receipt ID, same 88 B cap; before the threads a readback shows the A/r2 ID selected and pinned, the A/r1 ID absent, the other 24 IDs unchanged. "4 of 4", the exclusion rule and "the total stays 4" unchanged | H-14: correction by same key with ID check. |
| C9 | Drill withdrawal | 90: "withdraws only the three drill entries it filed." | 108: withdraws them by current IDs (A/r2, B, C); readback then shows the three drill IDs absent and the 22 expected real IDs still selected | H-14: ID check for withdrawal. |
| C10 | Limits of a pass | 92: delivery credited only where the recorded source shows the entry was used | 110: adds that selected IDs and evidence of use are kept apart (a readback shows presence in the block, not use); credit also needs the entry ID to have been selected when asked. One-bot-per-engine, untested second OpenAI-compatible bot, private index and cross-department search limits unchanged | Brief: separate selected IDs from evidence of use; keep blind-test and engine limits. |
| C11 | Trade-offs, Delivery | 154: "Department entries pushed into every turn (6,000 B budget), search on top" | 172: selected entries pushed into every turn (whole entries, pinned first, then newest) while the whole UTF-8 block plus a 200 B reserve fits 6,000 B; skipped entries search-only | H-13; whole UTF-8 block plus 200 B reserve. |
| C12 | Trade-offs, Size | 157: "6,000 B pushed per department" | 175: per department, 6,000 B for the whole pushed block in UTF-8 bytes (header, markers and entry lines) with a 200 B reserve, about 5,450 B of entry lines | Same. "About 5,450 B" follows Role 1's 538-548 B of header, markers and reserve. |

## 3. Checks on this revision

| Check | Result |
|---|---|
| v2 snapshot hash | equals `1CAF4582…6971` |
| Compare-Object v2 vs v3 (UTF-8 lines) | 46 lines: 14 v2 lines removed (1, 3, 4, 6, 17, 33, 47, 53, 76, 82, 90, 92, 154, 157), 32 v3 lines added. All inside C1 to C12 |
| Ryan's four verbatim quotes | all four present unchanged; v2 rows 25-28 are byte-identical lines in v3 |
| CJK characters in v3 `plan.md` | 0 |
| Line endings | LF, no BOM, as v2 |

## 4. Not verified

- H-13 wording is taken from He's message in the review thread, not from a file on disk.
- That a same-key re-file keeps or drops a pin, and that the A/r2 re-file inherits A/r1's pin, is code-read by Role 1 only. Step 1.3a comes before the pin pass and gate 2b checks the pin flag by readback, so the plan does not depend on it.
- Register r3 does not exist yet. Role 1 compiles it in parallel; the `[WS3-r3#NN]` definition here must match it.
- Nothing was filed, pinned, edited or withdrawn in team memory.

## 5. Plan v3.1 (ruling H-15)

- Compiled by: Framework Builder & Reviewer (Role 2), 2026-12-03, after 00:27 Jakarta time. Rows C13 to C17 below are appended; sections 1 to 4 above are unchanged.
- Basis: Role 1 sign-off `joint/signoff-v3-role1.md` (`FC54A5EC…2C41`), REJECTED on plan v3, remediation items 1 and 2. He's ruling H-15 accepts both items as valid. Role 1 confirmed register r3 in full; r3 is not changed and stays at `BEB88B908486A8498435B7EAD0339A0CA35F0F6C6FFBB6B5D7E9C69BD4919C2C`.
- Scope: the version header (lines 1, 3, 4, 6) and lines 17, 55, 59 and 60. No line was added or removed: both files have 195 lines, so v3 and v3.1 line numbers are the same.

### 5.1 The v3 snapshot

`joint/plan.md` was copied unchanged to `joint/v3/plan.md` before any edit.

| File | SHA-256 |
|---|---|
| `v3/plan.md` | `DA6EC33D1ECF32A25810917F334CC7EA4171717DBE32164D587C834FC04C3E80` (equals the v3 hash both reviewers reviewed in round 1) |

### 5.2 Changes

| # | Area | Old line (v3) | New line (v3.1) | Reason |
|---|---|---|---|---|
| C13 | Header | 1, 3, 4, 6: "Joint Draft v3"; "Draft v3. Not signed."; compiled "after 00:13 Jakarta time (v2: ...)"; "Changes from v2: `changelog-v3.md`. The v2 plan is kept unchanged in `v2\plan.md`." | 1, 3, 4, 6: "Joint Draft v3.1"; "Draft v3.1. Not signed." (rest of line 3 unchanged); compiled "after 00:27 Jakarta time (v3: ... 00:13; v2: ...)"; "Changes from v3: rows C13 to C17 of `changelog-v3.md` (ruling H-15). The v3 plan is kept unchanged in `v3\plan.md`. Changes from v2: rows C1 to C12 of `changelog-v3.md`." (v2 and v1 pointers kept) | Version identification only, as allowed by He's brief. |
| C14 | Recommendation, "Why this order" | 17: "... for loading, search and writing, and both working departments hold zero entries. The empty state is already known to fail ..." | 17: "... for loading, search and writing. The pre-filing baseline was zero entries in both working departments, and that empty state is already known to fail ... The current state, as of the H-13 readback, is 22 entries stored and 19 selected per department (ruling H-13)." The rest of line 17 is unchanged. | Role 1 item 2; H-15. Agrees with line 34 (H-13: 22 of 22 stored per department, three real entries not selected, so 19 selected). |
| C15 | Step 1.3b | 55: "the selected IDs include all 22 expected current real IDs (the list below). ... On a mismatch, stop and report to He" | 55: "the selected ID set equals the set of 22 expected current real IDs (the list below): exactly 22 IDs, none missing, none substituted and none extra. An extra, missing or substituted ID fails. ... On a failure, stop and report to He" | Role 1 item 1; H-15. Exact-set equality, worded as line 57. |
| C16 | Step 1.3f | 59: "the 25 expected IDs are selected and each carries the pinned flag." | 59: "the selected ID set equals the set of 25 expected IDs (the 22 expected real IDs plus the three drill IDs): exactly 25 IDs, none missing, none substituted and none extra. Every one of the 25 carries the pinned flag. An extra, missing or substituted ID fails, and an unpinned expected ID fails." | Role 1 item 1; H-15. Equality plus the pin-flag test. |
| C17 | Step 1.4 recheck | 60: "Present in both departments, with the 25 expected IDs selected and pinned in each. Rechecked by ID set immediately before Stage 2, ..." | 60: "Present in both departments. In each, the selected ID set equals the set of 25 expected IDs (none missing, none substituted and none extra) and every one of the 25 carries the pinned flag. The same equality test and pin-flag test are rerun immediately before Stage 2, ... An extra, missing or substituted ID fails, and an unpinned expected ID fails." | Role 1 item 1 (line 60 recheck); H-15. |

### 5.3 Checks on this revision

| Check | Result |
|---|---|
| v3 snapshot hash | equals `DA6EC33D…3E80` |
| Line-by-line compare v3 vs v3.1 (UTF-8, split on LF) | 195 lines each; lines differ only at 1, 3, 4, 6, 17, 55, 59, 60. Compare-Object: 16 rows (8 removed, 8 added), all inside C13 to C17 |
| "include" in lines 55, 59, 60 | absent in all three |
| Line 17 | contains "pre-filing" and "22 entries stored and 19 selected"; line 34 unchanged |
| Register r3 hash | unchanged, `BEB88B90…9C2C` |
| CJK characters in v3.1 `plan.md` | 0 |
| Line endings | LF, no BOM, as v3 |
| v3.1 `plan.md` SHA-256 | `9E6B6FF4F74286BAD8420904A7B848CEF2055CD62F47301C5751D086F950E8D1` |

### 5.4 Not verified

- H-15 wording is taken from He's brief, not from a file on disk.
- No synthetic readback was run against the v3.1 wording; the fail conditions are stated in the text for the round 2 sign-off to check.
- Nothing was filed, pinned, signed or withdrawn in team memory.