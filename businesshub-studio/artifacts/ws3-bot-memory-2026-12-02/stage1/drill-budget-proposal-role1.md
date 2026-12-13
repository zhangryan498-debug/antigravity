PROPOSAL

# WS3 step 1.4 | Role 1 | Drill filing budget

File three unpinned decision records per department. Use the same three versioned Businesshub receipt labels in both departments. Cap the three formatted rows at **133 bytes combined**, including the Stage 2 correction. On the inspected store this preserves every real ID already selected and adds all three drills to both prompts. All 22 real entries already cannot fit together in either prompt.

## What the installed selector counts

All app citations below refer to `C:\Users\28030\AppData\Local\Programs\openmausbot\resources\server\`.

| Rule | Installed source |
|---|---|
| Each department reads its own section. Only `accepted` entries enter prompt selection. The native `pinned` field is an optional boolean. New proposals normalize kind, name, detail, aliases and key. A fresh key has no pin flag. Acceptance sets `updatedAt` to the current time. | `index.js:9794`, `9801`, `9803-9809`, `9815` |
| Sort by the native pin flag descending (missing means false), then `updatedAt` descending (newest first). The r2 `PIN` label gives no priority in this comparison. | `index.js:9819` |
| The cap is 6,000 bytes. The fixed text includes two opening newlines, the section-specific header with its quoted label, the begin marker and the end marker. Each row adds a leading newline, `- `, the name, any formatted alias list, a ` [YYYY-MM-DD]` suffix for a decision, `: ` and the detail. The store key, stored ID, history and source metadata have no separate rendered fields. | `index.js:9794`, `9815-9821`; section label at `chunk-ZIJFZC4T.js:17` |
| Admit the whole row when `Buffer.byteLength(textSoFar + row + end, "utf8") + 200 <= 6000`. Equality fits. A larger candidate is skipped and the loop tries the next candidate. The 200 bytes reserve space for the eventual loaded-count and search notice. Selection leaves skipped entries accepted and searchable in their department. | `index.js:9814-9821` |

## Read-only result and eviction answer

I ran the installed `promptSelection` method in memory against the two accepted arrays in `C:\Users\28030\.openmausbot\team-memory.json`. Both held 22 decisions with empty aliases and zero native pins. The signed r2 input was `stage1/filing-list-reconciled-r2.md`, SHA-256 `DEBF0604A521788914397765B678544189DACE53DDB21553A76B3BD25F7403E0`.

| Bytes or count | Framework & Backend | Frontend & Art |
|---|---:|---:|
| Stored name + detail for all 22 | 5,752 | 5,833 |
| Raw headroom against 6,000 | 248 | 167 |
| Header, markers and 200-byte reserve | 543 | 538 |
| Formatted rows for all 22, including 18 extra bytes per decision | 6,148 | 6,229 |
| Selection charge to include all 22 | 6,691 | 6,767 |
| Real IDs selected before drills | 19 | 19 |
| Formatted bytes of those 19 rows | 5,234 | 5,329 |
| Bytes available while retaining those exact IDs | **223** | **133** |

Before drills, Backend already omits `businesshub/owner`, `businesshub/builders-write-in-parallel` and `M0-BASELINE`. Frontend already omits `businesshub/owner`, `businesshub/builders-write-in-parallel` and `businesshub/image-generation-route`.

**Would ordinary newest-first filing displace a real entry? Yes, it can.** For a measured example, three distinct placeholder decisions totaling 119 bytes of name and detail consume 173 formatted bytes (45 + 47 + 81). Both raw budgets admit them. Backend keeps its 19 real IDs. Frontend loses `businesshub/image-route-preference` as soon as the third drill is accepted. **Would the filing below displace a real entry? No.** The selector keeps the same 19 real IDs in each department and selects all three drills. That gives 22 selected out of 25 accepted per department.

## Filing method

1. He assigns one immutable Businesshub receipt to each version. Its exact first line is the unique label shown in the name column below. The label is the receipt pointer, its `/rN` suffix gives the revision, and `DRILL-` marks the fixture. Before filing, resolve each label to exactly one of He's drill receipts in Businesshub and record its message ID with the expected answer. Use separate labels for A/r1 and A/r2. The decision wording and expected answers are He's to fix.
2. Use stable keys `DRILL-A`, `DRILL-B` and `DRILL-C`. File identical copies in both departments as `kind=decision`, with empty aliases and the native pin flag unset. Put the semantic state in the detail. B remains an accepted fixture describing a superseded decision so Stage 2 can retrieve it. `HW test` in C means the real-device test.

| Stable key | Stored name / receipt label | Placeholder detail | Name + detail bytes | Formatted bytes | Slot cap, formatted |
|---|---|---|---:|---:|---:|
| DRILL-A | `DRILL-A/r1` | `in force` | 18 | 36 | 37 |
| DRILL-B | `DRILL-B/r1` | `superseded` | 20 | 38 | 38 |
| DRILL-C | `DRILL-C/r1` | `reviewed CI OK HW test pending` | 40 | 58 | 58 |
| **Total** | | | **78** | **132** | **133** |

At the slot maxima, the payload caps are 19, 20 and 40 bytes. Their sum of 79 fits both raw allowances. With the worked placeholders the rendered margin after all three is 91 bytes in Backend and 1 byte in Frontend. Even the full 133-byte allocation fits the selector's inclusive boundary.

3. Before the first write, replay the exact proposed strings, including A/r2, against fresh department snapshots. Compare `loadedIds` by identity. At every prefix, require the original real ID set plus every accepted drill ID. Check the same condition on readback after each acceptance and before the next write. The installed read-only department view exposes `loadedIds` (`index.js:11632-11633`). Recompute on any change to the real entries, labels or aliases. If the check fails, hold filing for a shorter receipt label or detail that still conveys the full state.
4. For gate 2b, use the same key `DRILL-A`, the label `DRILL-A/r2` and its new receipt. Apply the same byte cap. Acceptance supersedes the prior same-key revision (`index.js:9805-9809`). Verify one accepted A per department, both current labels, and the real ID sets. At withdrawal, check the current revisions and verify the original selected sets after the drills are withdrawn.

The read-only replay covered every insertion order and partial set, both A revisions and the slot maxima. It also checked the actual superseded status of old A in the simulated correction. This is a selection result. Runtime handoff, receipt resolution for He's future labels and unaided answers are verified during filing and Stage 2.

## Plan impact

**Change `joint/plan.md`? No. Lines requiring amendment: none.** The versioned group label meets the receipt rule at line 33. Both department copies and their revisions remain checkable under lines 46-47. The three meanings at line 61, source recording and exclusion at lines 72-77, the 12/12 and 4/4 gates at lines 81-82, and withdrawal at line 90 remain applicable.

Line 92, **Limits of a pass**, applies as written. Only an answer demonstrably using its loaded department entry earns delivery credit. Record search-assisted answers separately and apply the filing-thread and recent-work exclusions. Neither the code replay nor a 12/12 result proves automatic delivery of all 22 real entries, private-index delivery or cross-department search isolation.
