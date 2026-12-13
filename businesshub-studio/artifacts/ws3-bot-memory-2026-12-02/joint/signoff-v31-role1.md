APPROVED

## Subject of review

Role 1 approves both documents for WS3 Stage 1, round 2.

| Document | SHA-256 |
|---|---|
| Plan v3.1, `joint/plan.md` (27,473 bytes) | `9E6B6FF4F74286BAD8420904A7B848CEF2055CD62F47301C5751D086F950E8D1` |
| Register r3, `stage1/filing-list-reconciled-r3.md` | `BEB88B908486A8498435B7EAD0339A0CA35F0F6C6FFBB6B5D7E9C69BD4919C2C` |

## Round 1 findings

1. **Resolved.** Plan v3.1 line 55 requires the selected ID set to equal the 22 expected current real IDs in each department. Line 59 requires exactly the 25 expected IDs and a pinned flag on each. Line 60 repeats both checks immediately before Stage 2 and after a concurrent acceptance, section label change or correction. The word `include` is absent from all three lines. In synthetic checks of the written rules, the exact set passed at each line. An extra, missing or substituted ID failed at each line. One expected ID with its pin flag cleared failed at lines 59 and 60.
2. **Resolved.** Plan v3.1 line 17 identifies zero entries as the pre-filing baseline. It attributes 22 stored and 19 selected per department to the H-13 readback. Line 34 records 22 stored with three outside selection, which gives 19 selected.

## Review basis

- The archived v3 plan hashes to `DA6EC33D1ECF32A25810917F334CC7EA4171717DBE32164D587C834FC04C3E80`. Comparison with v3.1 found changes only on lines 1, 3, 4, 6, 17, 55, 59 and 60.
- `joint/changelog-v3.md` hashes to `D319906BEB52677FAA9FD0AEC062EDE66CDEAD8AFFA7D05F7321EE8052909E02`. Its first 7,384 bytes hash to `9CC62E6ACCDD21B9FDDA0819DD45C2EEA68F7B0BDEB030DE67D4A018EEE2451F`. The appended rows C13 through C17 account for all eight changed lines.
- Register r3 matches the round 1 digest. Comparison against signed r2 verified all 49 ordinal anchors, stable keys and source metadata, including the full receipts (r3 lines 129-177). The 21 shortened PIN entries retain their names and decision text with the expected ordinal trailer. The four original entries and 24 LIST entries match r2. Each department's 22 real keys match plan lines 64-65.
- Both reviewed documents contain zero CJK characters. The readback tests used synthetic IDs. Live migration, filing and pinning are outside this sign-off.

## Remediation items

None.
