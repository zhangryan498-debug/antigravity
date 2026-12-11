PROPOSAL

# WS3 step 1.4 pre-work - drill filing budget, Role 2 (Frontend & Art)

Assignment 31bd4f6d, 2026-12-02. Written independently; Role 1's file was not read. Nothing was filed, edited or withdrawn. Code location: `C:\Users\28030\AppData\Local\Programs\openmausbot\resources\server\index.js` (15,462 lines, SHA-256 3648FD48826C8442523D63234B58A047985EDAA0A197C2AB7E16B6A00B79AEC5). The file is minified; line numbers are those of the file as installed.

## 0. Finding that changes the question

**Three of the 22 real entries are already outside the push in each department, before any drill is filed.** The 6,000 B limit applies to the whole prompt block, not to name plus detail, so the 248 B and 167 B headroom figures do not exist. Measured as the store measures, Frontend & Art is 767 B over and Framework & Backend is 691 B over.

| Department | Stored | Loaded now | Not loaded now (searchable only) |
|---|---|---|---|
| Frontend & Art | 22 | 19 | `businesshub/owner`, `businesshub/builders-write-in-parallel`, `businesshub/image-generation-route` |
| Framework & Backend | 22 | 19 | `businesshub/owner`, `businesshub/builders-write-in-parallel`, `M0-BASELINE` |

- Source: my replay of the selection code below against `team-memory.json` as stored at about 23:45 Jakarta time.
- Live confirmation, Frontend & Art only: the team memory block in my own turn ends with "Loaded 19 of 22 accepted notes" and lacks exactly those three entries. Framework & Backend is replay only.

## 1. The store's actual push selection (acceptance 2)

| Point | What the code does | Where |
|---|---|---|
| Which entries | Entries of the bot's own department with status `accepted` | index.js 9815, `promptSelection(section)` |
| Order | `pinned` entries first, then update time **descending** (newest first): `Number(b.pinned??!1)-Number(a.pinned??!1)||b.updatedAt-a.updatedAt` | index.js 9819 |
| Limit | `TEAM_MEMORY_PROMPT_MAX_BYTES=6e3` | index.js 9794 |
| How bytes are counted | UTF-8 bytes of the whole block so far (header, begin marker, every loaded line), plus the candidate line, plus the end marker, **plus a 200 B reserve**: `Buffer.byteLength(text+line+end,"utf8")+200>TEAM_MEMORY_PROMPT_MAX_BYTES` | index.js 9820 |
| One line | Line feed, `- `, name, aliases if any, ` [YYYY-MM-DD]` for kind `decision` (the update date), `: `, detail. For a decision with no aliases that is name + detail + 18 B | index.js 9819-9820 |
| Boundary | An entry that does not fit is **skipped and the loop continues**, so a later, smaller entry can still load. Skipped entries stay stored and searchable; the block ends with "Loaded N of M accepted notes" | index.js 9820-9821 |
| Pinned flag | Exists in the entry schema as an optional boolean. No stored entry carries it today (0 of 22 in each department) | index.js 9794; `team-memory.json` |
| Setting the flag | Accepted only by the app's own edit route (`PATCH /api/team-memory/<id>`, body field `pinned`, with `expectedRevision`). Every edit sets the update time to now | index.js 11636-11638; 9810 |
| Setting the flag from a bot | **Not found.** The filing action takes kind, key, name, detail and aliases only | filing action as offered to me; index.js 11634 for the create route |
| Read-only check of the result | The list route returns `loadedIds`, the ids actually pushed | index.js 11633. Not called by me |

Fixed bytes of the block (header with department label, begin and end markers): Frontend & Art 338, Framework & Backend 343.

**Working formula.** With n decision entries and no aliases, everything loads only if

- Frontend & Art: sum(name + detail) + 18 x n <= 5,462
- Framework & Backend: sum(name + detail) + 18 x n <= 5,457

| Department | name + detail (H-8 measure) | Lines as the store counts them | Line budget | Over by |
|---|---|---|---|---|
| Frontend & Art | 5,833 | 6,229 | 5,462 | 767 |
| Framework & Backend | 5,752 | 6,148 | 5,457 | 691 |

Ruling H-8 (name + detail at most 6,000) is therefore not the store's test. The 19 entries loaded today use 5,329 B (Frontend & Art) and 5,234 B (Framework & Backend) of the line budget.

## 2. Would three drills push real entries out? (acceptance 3)

**Yes.** A drill is the newest entry and nothing is pinned, so the three drills load first and the oldest real entries that no longer fit are skipped. Replay with three unpinned drills:

| Drill size (name + detail) | Frontend & Art: real entries not loaded | Framework & Backend: real entries not loaded |
|---|---|---|
| none (today) | 3: owner, builders-write-in-parallel, image-generation-route | 3: owner, builders-write-in-parallel, M0-BASELINE |
| 80 B each | 4: adds `businesshub/image-route-preference` | 4: adds `GOV-REVIEW` |
| 150 B each | 5: adds `businesshub/image-route-preference`, `M0-BASELINE` | 4: adds `GOV-REVIEW` |

No slot size avoids this. Method (a), a slot inside 248 B / 167 B, is not available because that headroom is negative.

## 3. Method (acceptance 4): method (b), pin the real push set, file drills unpinned

1. **He rules which real entries are the push set in each department**, sized so that three drill lines still fit. The rest stay stored and searchable, as three already are.
2. **The push set is pinned** through the app's own memory edit, the only place the flag is accepted. A bot cannot do this with its filing action; who performs it is He's ruling. Name and detail do not change, so the H-10 test still holds. The edit sets the update time to now, so the date shown on the line and the store's revision of that entry change.
3. **The three drills are filed unpinned**, each within the slot. Pinned entries sort ahead of every unpinned entry, so a drill can never displace a pinned real entry, whatever its size or time.
4. **Check before Stage 2 starts:** `loadedIds` (or the "Loaded N of M" line in a bot's turn) for each department contains every pinned real entry and all three drills.
5. **Withdrawal** as plan.md line 90 states. The pins stay.

**Slot size: 150 B of name + detail per drill** (168 B per line, 504 B for three).

| Department | Line budget | Minus three drill lines | Used by the 19 loaded today | Must leave the push set |
|---|---|---|---|---|
| Frontend & Art | 5,462 | 4,958 | 5,329 | at least 371 B of lines |
| Framework & Backend | 5,457 | 4,953 | 5,234 | at least 281 B of lines |

In name + detail terms, a pinned set of k entries fits when sum(name + detail) <= 4,958 - 18 x k (Frontend & Art) or 4,953 - 18 x k (Framework & Backend). That is one or two more real entries per department outside the push than today, chosen by ruling instead of by age.

Worked example, placeholder text only (the receipt pointer is a 48 B group-chat record id):

Each line below gives: name; detail; bytes of name + detail with the 13 B statement placeholder; bytes of the fixed fields; bytes left for He's statement in a 150 B slot.

- name `DRILL-A`; detail `DRILL | r1 | in force | Businesshub/00000000-0000-0000-0000-000000000000 | <statement A>`; 95 B; fixed 82 B; left 68 B.
- name `DRILL-B`; detail `DRILL | r1 | superseded | Businesshub/00000000-0000-0000-0000-000000000000 | <statement B>`; 97 B; fixed 84 B; left 66 B.
- name `DRILL-C`; detail `DRILL | r1 | reviewed + CI green, real-device test pending | Businesshub/00000000-0000-0000-0000-000000000000 | <statement C>`; 132 B; fixed 119 B; left 31 B.

The fixed fields are the name, the `DRILL` mark, revision, state, receipt pointer and separators. A smaller slot is possible but leaves under 15 B for the statement in `DRILL-A` at 96 B and none in `DRILL-C`.

**Effect on Stage 2 "Limits of a pass".** A pass still shows delivery only for answers whose recorded source shows the entry was used. Two limits are added: the real entries outside the push set are reachable by search only, and a drill answer counts as push delivery only if that drill's id was in the loaded set at the time of the question.

**If pinning is refused or cannot be done:** file drills of at most 80 B each. Replay shows one more real entry per department leaves the push for the drill window (`businesshub/image-route-preference` in Frontend & Art, `GOV-REVIEW` in Framework & Backend) and returns on withdrawal. This does not meet "no real entry pushed out" and I do not recommend it.

**Not proposed here, but the lasting fix:** a filing-list revision that shortens the 22 details (the trailer of revision, state, owner and record id costs 70 to 110 B per entry) so that all 22 fit the line budget. It needs a new signed list and re-filing.

## 4. Does plan.md change? (acceptance 5)

**Yes, a narrow v3.** Steps 1.0 to 1.4 (lines 39 to 47) do not change. These lines do:

- Line 17: "Once a department holds entries they are pushed into every turn of its bots" is true only for entries inside the block limit; three real entries per department are outside it today.
- Line 92 (Limits of a pass): add the two limits in section 3.
- Lines 154 and 157: "6,000 B budget" / "6,000 B pushed per department" should say the limit covers the whole block with a 200 B reserve, about 5,460 B of lines.
- A new step before 1.4 for the pin and the `loadedIds` check.

Outside plan.md: `joint/audit.md` line 40 is correct but silent on direction (newest first) and on what the 6,000 B covers; ruling H-8 needs replacing by the line formula; the push set needs a ruling.

## 5. Not verified

- Framework & Backend loaded set: replay only, no live turn seen.
- The edit route and the list route were read in code, not called. Whether the app's Team memory screen shows a pin control was not checked.
- How the store computes its revision after a pin edit was not read.
- Non-Claude engines: whether they receive the same block is still code-read only.
