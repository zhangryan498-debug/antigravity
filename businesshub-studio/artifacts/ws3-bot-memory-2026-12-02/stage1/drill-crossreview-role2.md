APPROVED_WITH_CONDITIONS

# WS3 step 1.4 | Role 2 | Cross-review of Role 1's drill budget proposal

Subject: `stage1/drill-budget-proposal-role1.md`, SHA-256 `BED110659B2B88AB71D0A33F0E256D3D3B6BD949186E8016334B95FDE5AC570C` (7,283 bytes), recomputed by me.

Role 1's reading of the store is correct and its compact drill slot is the right slot. Filed unpinned on a 1 B margin, it does not meet the requirement that no real entry is ever pushed out. The conditions are in section 3.

Sources for every figure below:
- App code: `C:\Users\28030\AppData\Local\Programs\openmausbot\resources\server\index.js`, SHA-256 `3648FD48826C8442523D63234B58A047985EDAA0A197C2AB7E16B6A00B79AEC5`.
- Store: `C:\Users\28030\.openmausbot\team-memory.json`, read at about 23:58 Jakarta time on 2026-12-02. Both departments hold 22 accepted decisions, no aliases, no pinned entry.
- Replay: my own re-implementation of lines 9819-9820 (sort by pinned descending, then update time descending; admit a line when block + line + end marker + 200 is at most 6,000; otherwise skip and continue).

## 1. Where I agree with Role 1

| Point | Role 1 | My replay |
|---|---|---|
| Order, limit, line format, skip-and-continue | `index.js:9794`, `9815-9821` | Same lines, same reading |
| All 22 as the store counts them | 6,148 B (Framework & Backend), 6,229 B (Frontend & Art) | 6,148 and 6,229 |
| Loaded today | 19 of 22 in each department, same three keys skipped | Same |
| Room left while keeping today's 19 | 223 B and 133 B | 223 and 133 |
| Three drill lines of 36 + 38 + 58 = 132 B load without evicting | Yes | Yes, at the label I see (scenario B below) |

## 2. Disputed points

| # | Claim | My finding | Evidence |
|---|---|---|---|
| 1 | Role 2 proposal, section 2: no slot size avoids eviction, so method (a) is not available. | **Wrong; I withdraw it.** Drill lines totalling no more than the room left evict nothing. My replay only tried 80 B and 150 B slots. | Replay scenario B: Frontend & Art keeps 19 real entries with 132 B of drill lines, spare 1 B. |
| 2 | Role 1: filing unpinned at 132 B displaces no real entry. | True only at the exact label and with no later entry. With a header 5 B longer, Frontend & Art loses `businesshub/image-route-preference`. With one later accepted note of 60 B, it loses the same entry. | Replay scenarios B (label +5 B) and C. |
| 3 | Role 1: the section label comes from `chunk-ZIJFZC4T.js:17`. | The function there returns the section key or "General". The header I receive in my own turns reads `"businesshub-studio Frontend & Art"`, which is the label my replay uses (fixed block 338 B). For Framework & Backend I assume the same pattern (343 B); I have not seen that header. | `chunk-ZIJFZC4T.js` `sectionContextLabel`; my own prompt header and its line "Loaded 19 of 22 accepted notes". |
| 4 | Role 1: the pinned flag exists but is not part of the method. | The flag is the only protection that survives a later accepted entry. A pin control exists on the Team memory screen: a pin/unpin button that sends `pinned` with the entry's revision. A bot's filing action cannot set it. | `index.js:9794`, `9810`, `11635-11637` (edit route accepts `pinned`); `resources\ui\assets\TeamMapPage-Bwx1ffrs.js` (button labelled `teamMemory.pin` / `teamMemory.unpin`). Code-read; not seen on screen. |
| 5 | Role 1: plan.md needs no change. | It needs a narrow v3. See section 5. | plan.md lines 17, 47, 92, 154, 157. |
| 6 | Role 2 proposal: a 150 B drill slot. | **Too large; I withdraw it.** With today's 19 pinned, no 168 B drill line fits in Frontend & Art and only one fits in Framework & Backend. | Replay scenario F. |
| 7 | Role 1: receipt pointer is the name label `DRILL-A/r1`, resolved to a Businesshub record held by He. | Acceptable for gate 2a (state, revision, receipt) if He's record with that exact first line exists before filing. Role 1 already states this as step 1. | plan.md lines 76, 81. |

## 3. Conditions on Role 1's proposal

1. The real push set is pinned in each department before any drill is filed.
2. The three drill lines total at most 120 B as the store counts them (Role 1's example is 132 B). That leaves 8 B under the worst-case label in Frontend & Art.
3. After each drill is accepted, the loaded set is read back and must hold every pinned real entry. Before Stage 2 it must also hold all three drills.
4. plan.md gets the v3 in section 5.

## 4. Replay results

Drill lines are Role 1's: 36, 38 and 58 B. "Label +5 B" is the worst case in He's range (128 B and 218 B of room).

### Frontend & Art

| Scenario | Label as seen | Label +5 B |
|---|---|---|
| A. Today | 19 real loaded, spare 133 | 19 real, spare 128 |
| B. Drills unpinned, nothing pinned | 19 real, 3 drills, spare 1 | **18 real** (loses `businesshub/image-route-preference`), 3 drills |
| C. B plus one later 60 B note | **18 real** (loses `businesshub/image-route-preference`) | **18 real** |
| D. Today's 19 pinned, then drills | 19 real, 3 drills, spare 1 | 19 real, 2 drills (DRILL-A not loaded), spare 32 |
| E. D plus one later 738 B note (the largest possible line) | 19 real, 3 drills; the note is not loaded | 19 real, 2 drills |
| F. Today's 19 pinned, 168 B drill lines | 19 real, 0 drills | 19 real, 0 drills |

### Framework & Backend

| Scenario | Label as assumed | Label +5 B |
|---|---|---|
| A. Today | 19 real, spare 223 | 19 real, spare 218 |
| B. Drills unpinned, nothing pinned | 19 real, 3 drills, spare 91 | 19 real, 3 drills, spare 86 |
| C. B plus one later 60 B note | 19 real, 3 drills, spare 31 | 19 real, 3 drills, spare 26 |
| D. Today's 19 pinned, then drills | 19 real, 3 drills, spare 91 | 19 real, 3 drills, spare 86 |
| E. D plus one later 738 B note | 19 real, 3 drills; the note is not loaded | Same |
| F. Today's 19 pinned, 168 B drill lines | 19 real, 1 drill | 19 real, 1 drill |

In every pinned scenario the 19 real entries stay loaded. Only a drill can drop, and condition 3 catches that.

## 5. Recommendation

### Q1. Filing the drills

1. Ryan pins today's 19 loaded entries in each department on the Team memory screen (38 clicks). Name and detail do not change, so the H-10 test still holds. Each pin sets the update time to now and changes the store's revision.
2. Each chief files the three drills unpinned, in Role 1's format: name `DRILL-A/r1`, detail holding the state, total lines at most 120 B.
3. The loaded set is read back after each acceptance (condition 3).

Margin, worst-case label:
- Real entries: not dependent on bytes. A pinned entry sorts ahead of every drill and every later note (scenario E).
- Drills at 120 B: 8 B in Frontend & Art, 98 B in Framework & Backend. A later accepted note can push a drill out, never a real entry.

Loaded and skipped after this step, both labels:

| Department | Loaded | Skipped (search only) |
|---|---|---|
| Frontend & Art | The 19 loaded today plus DRILL-A, DRILL-B, DRILL-C | `businesshub/owner`, `businesshub/builders-write-in-parallel`, `businesshub/image-generation-route` |
| Framework & Backend | The 19 loaded today plus DRILL-A, DRILL-B, DRILL-C | `businesshub/owner`, `businesshub/builders-write-in-parallel`, `M0-BASELINE` |

The 19 loaded today are all r2 PIN keys of the department except the three in the right-hand column.

### Q2. The three entries not loaded

Pinning cannot bring them in: all 22 need 6,229 B (Frontend & Art) and 6,148 B (Framework & Backend) of lines against 5,462 and 5,457. Moving rows to LIST only makes the gap official. The fix is a shorter text.

1. An r3 of the filing list shortens the trailers only (revision, state, owner, replaces, receipt pointer). The decision statements stay as signed. The trailers hold 1,821 B (Frontend & Art) and 2,072 B (Framework & Backend).
2. Target: name + detail of the 22 PIN rows at most 4,900 B per department. That is a cut of at least 933 B (Frontend & Art) and 852 B (Framework & Backend).
   - Worst-case line budget 5,457 and 5,452, minus 396 B (18 B x 22), minus 132 B of drill lines, leaves 4,929 and 4,924.
3. r3 needs same-round dual sign-off, then each chief re-files its 22 entries by key and Ryan pins all 22.
4. Result when the target is met: 22 real entries and 3 drills loaded in each department, none skipped. This follows from the admit test (everything loads when the total fits); it is not replayed on real text because r3 does not exist yet.

Until r3 is filed, the three entries per department named under Q1 are deliberately search-only, and that is recorded as a known limit. Stage 2 can run in that state because it tests the drills.

## 6. plan.md

**Yes, a narrow v3 with same-round dual sign-off.** Steps 1.0 to 1.3 (lines 43-46) do not change.

| Line | Change |
|---|---|
| 17 | "pushed into every turn" holds only for entries inside the block limit. |
| 47 (step 1.4) | A new step before it: pin the real push set and read back the loaded set. The check for 1.4 becomes "present in both departments and in the loaded set". |
| 92 (Limits of a pass) | Add: real entries outside the push set are reachable by search only; a drill answer counts as delivery only if that drill was in the loaded set when asked. |
| 154, 157 | The 6,000 B limit covers the whole block with a 200 B reserve, about 5,460 B of lines. |

Outside plan.md: `joint/audit.md` line 40 does not give the sort direction or what the 6,000 B covers.

## 7. Not verified

- The Framework & Backend header label and loaded set: replay only.
- The pin button: read in the screen's code, not seen or pressed. Who may call the edit route was not read.
- Whether re-filing a key keeps its pin (`index.js:9805-9809` not read by me). For that reason r3 re-filing comes before the final pin pass.
- Role 1's claim that the old DRILL-A revision stops being accepted after the gate 2b correction.
- Nothing was filed, pinned, edited or withdrawn.
