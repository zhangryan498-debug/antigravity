APPROVED

# WS3 Stage 1, step 1.4 - Role 2 sign-off, round 2 (plan v3.1 + register r3)

- Reviewer: Framework Builder & Reviewer (Role 2), Track A, 2026-12-03 after 00:31 Jakarta time
- Verdict: APPROVED for both documents below, with no remediation items.
- This is a fresh review of the round 2 hashes. I compiled v3.1, but every check below was rerun in this turn from the files on disk, not taken from my compile report.

## Subject of review

| Document | Bytes | SHA-256 |
|---|---:|---|
| `joint/plan.md` (v3.1) | 27473 | `9E6B6FF4F74286BAD8420904A7B848CEF2055CD62F47301C5751D086F950E8D1` |
| `stage1/filing-list-reconciled-r3.md` (r3, unchanged since round 1) | 56351 | `BEB88B908486A8498435B7EAD0339A0CA35F0F6C6FFBB6B5D7E9C69BD4919C2C` |

Comparison base: `joint/v3/plan.md`, 26600 B, SHA-256 `DA6EC33D1ECF32A25810917F334CC7EA4171717DBE32164D587C834FC04C3E80`.
Signed r3 source: `stage1/filing-list-reconciled-r2.md`, SHA-256 `DEBF0604A521788914397765B678544189DACE53DDB21553A76B3BD25F7403E0`. This matches r3 line 5.

## Review basis

### 1. Role 1 round 1 items (`signoff-v3-role1.md`, SHA-256 `FC54A5EC27C728142DC76EE5BB6B84ADF058CD53ED2B5ACE70417E5232C82C41`)

- **Item 1 (exact ID-set equality plus pin flags): resolved.**
  - v3.1 line 55 (1.3b): "the selected ID set equals the set of 22 expected current real IDs ... exactly 22 IDs, none missing, none substituted and none extra. An extra, missing or substituted ID fails."
  - v3.1 line 59 (1.3f): "the selected ID set equals the set of 25 expected IDs ... exactly 25 IDs, none missing, none substituted and none extra. Every one of the 25 carries the pinned flag. An extra, missing or substituted ID fails, and an unpinned expected ID fails."
  - v3.1 line 60 (1.4 recheck): requires the same equality test and pin-flag test, reruns both immediately before Stage 2 and after any concurrent acceptance, section label change or correction, and states the same fail conditions.
  - Role 1's synthetic cases now fail as required: 22 expected plus 1 unexpected fails at line 55 ("none extra"), and 25 expected pinned plus 1 unexpected unpinned fails at line 59 ("none extra"). An expected ID that is unpinned fails at lines 59 and 60.
  - Consistency with line 57 (1.3d, unchanged): line 57 says "exactly the 22 expected real IDs plus the three drill IDs: 25 IDs, none missing and none substituted". "Exactly" already excludes extras. Lines 55, 59 and 60 apply the same set-equality test, with "none extra" written out. There is no conflict.
- **Item 2 (line 17 baseline versus current state): resolved.**
  - v3.1 line 17: "The pre-filing baseline was zero entries in both working departments ... The current state, as of the H-13 readback, is 22 entries stored and 19 selected per department (ruling H-13)."
  - Line 34 (H-13) says "22 of 22 stored per department. Three real entries per department are not selected today." 22 - 3 = 19 selected, which agrees with line 17.

### 2. Nothing else changed against v3

A line-by-line comparison of `joint/v3/plan.md` and `joint/plan.md` (both LF-only, no CR) shows 194 lines in each, with no lines added or removed. Exactly 8 lines differ:

| Line | Change | Changelog row (`changelog-v3.md`) |
|---|---|---|
| 1, 3, 4, 6 | Version identification: title "v3.1", status "Draft v3.1. Not signed." (rest of line 3 unchanged), compile time 00:27 with v3/v2 history, change pointers C13 to C17 / C1 to C12 | C13 (changelog line 71) |
| 17 | Pre-filing baseline versus current state | C14 (line 72) |
| 55 | 1.3b exact set equality | C15 (line 73) |
| 59 | 1.3f exact set equality plus pin flags | C16 (line 74) |
| 60 | 1.4 recheck with the same equality and pin-flag tests | C17 (line 75) |

No other line differs, so steps 1.0 to 1.3a, 1.3c to 1.3e, the rulings table (lines 32 to 35), the rules at line 40, and every Stage 2 and gate line are byte-identical to the v3 I approved in round 1.

### 3. r3 against step 1.3a (line 54) and the line 40 anchor definition

I compared all 49 JSONL rows of r3 with those of signed r2 (DEBF0604...03E0):

- 49 of 49 source IDs and stable keys match, in order.
- 21 rows end in ` [WS3-r3#NN]`, where `NN` is the row's own two-digit, one-based ordinal, and each holds exactly one such trailer. For all 21, the r3 detail with the trailer removed equals the r2 detail up to the first newline, byte for byte. All 21 names are unchanged. This is the r3 text defined at line 54: "the signed r2 prose up to the first newline, then ` [WS3-r3#NN]`".
- The other 28 rows (the 4 `businesshub/` records and the 24 LIST rows) are byte-identical to r2. No `businesshub/` record carries a trailer, which matches line 54.
- Trailer ordinals in use: 05 06 07 08 11 13 17 20 21 26 36 37 38 39 40 41 42 43 44 45 49, each used once.
- The anchor resolver has 49 rows, `WS3-r3#01` to `WS3-r3#49`, in order. Each row's stable key equals the key of the JSONL row with the same ordinal, so each pointer resolves one-to-one, as line 40 requires. The row columns are stable key, revision, state, owner, replaces and full original receipt, the fields line 40 names.
- No key is added or removed (49 in r2, 49 in r3), which matches line 54's "no key is added or removed".

### 4. Line count note

The plan has 194 lines. The file holds 194 LF characters and ends in LF, and v3 has the same count. My compile report gave 195 because it counted the elements of a split on LF, which includes the empty element after the final newline. He's count of 194 is correct. The content is unaffected.

### Non-blocking observation (not a condition)

The exact-equality tests at lines 55, 59 and 60 make any decision accepted into a department between step 1.3a and Stage 2 a readback failure. Line 60 already reruns the tests "after any concurrent acceptance". The live consequence is a stop-and-report to He, not a silent pass. This is the intended strictness.

## Remediation items

- none

## Scope kept

I read files under `artifacts/ws3-bot-memory-2026-12-02/` only and wrote only this file. I did not edit the plan, r3, the changelog, receipts or team memory, and I did not file, pin or post anything. I made no branch or PR change, and main stays at 5aec980.
