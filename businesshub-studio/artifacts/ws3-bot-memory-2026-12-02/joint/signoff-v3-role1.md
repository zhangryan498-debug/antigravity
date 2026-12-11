REJECTED

## Subject of review

Role 1 reviewed this WS3 Stage 1 pair under H-13 and H-14.

| Document | SHA-256 |
|---|---|
| `stage1/filing-list-reconciled-r3.md` | `BEB88B908486A8498435B7EAD0339A0CA35F0F6C6FFBB6B5D7E9C69BD4919C2C` |
| `joint/plan.md` v3 | `DA6EC33D1ECF32A25810917F334CC7EA4171717DBE32164D587C834FC04C3E80` |

## Review basis

- Plan line 40 matches r3. All 49 resolver rows match the signed r2 ordinal, key, revision, state, owner, replacement and full receipt. Each of the 21 shortened PIN entries retains its name and decision text and has exactly one matching trailer. The four original entries and 24 LIST entries match r2. The 22 keys in each department's plan list match the register.
- Plan lines 54-60 put same-key re-filing, real-ID readback, three unpinned drills, 25-ID readback, Ryan's single pin pass per department and pin-flag readback in the required order. Line 56 uses Role 1's drill name and receipt format with caps of 88, 92 and 124 formatted bytes.
- Line 57 requires exact equality. Lines 55 and 59 permit extra IDs. In a synthetic readback, line 55 accepts 22 expected IDs plus one unexpected ID. Line 59 accepts 25 expected pinned IDs plus one unexpected unpinned ID. Both readbacks fail set equality.
- Changelog C1-C12 account for all 14 removed and 32 added lines. C1 discloses the header change. The four decision rows and steps 1.0-1.3 are byte-identical to v2. Gates 2a and 2b retain 12 of 12 and 4 of 4.
- Lines 17, 71, 172 and 175 describe selection of whole entries, pinned first and then newest, within 6,000 UTF-8 bytes including a 200-byte reserve. Line 17 also says the departments currently hold zero entries. Line 34 records 22 stored per department, three outside selection.

## Remediation items

1. In `joint/plan.md` lines 55 and 59, require equality between the selected ID set and the expected current ID set for that department. Apply the same equality check at the line 60 recheck. At step 1.3f require every expected ID to be pinned. Verify that an extra, missing or substituted ID fails each readback and that an unpinned expected ID fails 1.3f.
2. In `joint/plan.md` line 17, identify zero entries as the pre-filing baseline. Verify the current-state wording agrees with H-13 on line 34: 22 stored and 19 selected per department at that readback.
