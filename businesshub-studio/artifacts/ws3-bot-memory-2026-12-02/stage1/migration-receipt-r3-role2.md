# WS3 Stage 1 step 1.3a - r3 migration receipt, Role 2 (Frontend & Art)

Assignment fb2b50a3 (slice 1). Status: STOPPED after the first re-file, at the first deviation (step 3 of the brief). 1 of 18 keys re-filed; 17 not touched.

Inputs (hashes verified on disk this turn):
- Plan v3.1 `joint/plan.md` SHA-256 9E6B6FF4F74286BAD8420904A7B848CEF2055CD62F47301C5751D086F950E8D1 (step 1.3a, line 54; key list line 65).
- Register r3 `stage1/filing-list-reconciled-r3.md` SHA-256 BEB88B908486A8498435B7EAD0339A0CA35F0F6C6FFBB6B5D7E9C69BD4919C2C.
- Step 1.2 receipt `stage1/filing-receipt-role2.md` SHA-256 47B93C8C25DF449590D6B7B68A974DC8463E0B55528A255AEF1E4A7CC0ED2878.

## Pre-write capture (before any write in this slice)

- Live section label as the store presents it: "businesshub-studio Frontend & Art"; store section id `team:26bece60-9c9c-423f-8181-e3cefc8b0a9f` in `C:\Users\28030\.openmausbot\team-memory.json`.
- Store snapshot before the first write: SHA-256 6BFCCF24F73E1223DC22080676BD94E959D72FA95DE0E16D6B962C789763EC14 (copy kept in my bot folder, ws3-r3\pre-write-store.json).
- Section held 22 entries, 22 distinct keys, all status accepted, all replaces = [], all from my step 1.2 thread be2407a1. Each of the 22 IDs equals the step 1.2 receipt: 22 of 22 match, 0 extra, 0 missing. Nothing has been written to this section since that receipt.
- Selected set as presented to me this turn: "Loaded 19 of 22 accepted notes". The 19 shown map by name to every key except `businesshub/owner`, `businesshub/builders-write-in-parallel` and `businesshub/image-generation-route`. The prompt shows names, not IDs, so the mapping is by name, one name per key.
- Other sections at capture: unsectioned 0; `team:9a8a8341-...` 13; `team:8c9f8ecf-...` (Framework & Backend) 22.

Key to stored ID map at capture (r2 order):

key | stored ID | bytes (name + detail, UTF-8)
--- | --- | ---
businesshub/owner | da05bd04-f031-4783-a95f-4a8038e8904a | 324
businesshub/builders-write-in-parallel | 072e4f26-1753-46d2-963a-a9c1e3512280 | 292
businesshub/image-generation-route | 41b95cf3-a669-46a7-a06e-60516ad0cbb8 | 230
businesshub/image-route-preference | cf2c92e4-5213-4d07-8147-400b87443ed8 | 174
M0-BASELINE | aa639287-d6ae-4be4-8610-ff802a794db8 | 244
GOV-REVIEW | e7292198-df6c-45cd-a06b-25335055d8a5 | 295
M1-BRANCH | 159d7a2d-7acd-4722-89f1-253d18c84f36 | 271
M1-PR2 | d1ff47d5-c150-41b0-9aa6-5451908118c0 | 327
M0-D6 | af7bbeb6-416d-4a8d-b7ee-3abba04ae50c | 172
M0-D7-UPGRADES | f4255ec6-419a-4b45-beb2-a61d1b19bf5d | 248
M0-D8 | 9cf181dc-81e5-447f-b614-9782437522d5 | 240
WS2-COMPUTE | c2218e61-e484-4f93-a370-d61f61a16dec | 238
WS2-DRIVE | 0fdb0701-b936-4bc7-bd0a-53a131b47399 | 223
WS2-DRIVE-PROBE | 33a400a5-87eb-4d03-a4cb-33919241ff23 | 310
WS2-TWO-INSTANCE | 0004b426-2779-42ce-87a0-44a4e9ad4c0f | 206
WS3-FILING | 207b7bca-a4b3-438b-80ab-6430fe2ad95f | 310
WS3-VERDICT-MEMORY | 6bda8e3c-0331-44b4-adcc-88db7b8c0219 | 305
WS3-BACKUP | 7911653c-fc74-4384-a243-5f55a546172a | 225
WS3-TRIAL | de409598-48ed-4ea2-8bae-6e52bf52a9c8 | 312
BH-BASE-02 | e48f7735-8c72-4d4a-8ba5-30e92cac1a81 | 295
BH-BASE-03 | b2860545-db09-45a8-aca4-56645a69be3b | 211
FE-WORKTREE-ISOLATION | a9befd24-ea49-4fa3-b56b-d372f21c9ed9 | 381

## Re-filing

One filing, kind decision, key `M0-BASELINE`, name and detail copied from r3 line 76, no aliases. The filing result said "Applied the team memory entry for M0 project baseline" and repeated the text. It carries no stored ID, so the new ID below comes from reading the section back.

key | old ID | new ID | bytes | r3 bytes | exact/differs | pointer | rows with this key (accepted / all)
--- | --- | --- | --- | --- | --- | --- | ---
M0-BASELINE | aa639287-d6ae-4be4-8610-ff802a794db8 | e5b822bd-1563-478e-9bf7-137b5b22e4bd | 161 | 161 | exact (0 bytes differ) | WS3-r3#05 -> one row of the r3 anchor table, key M0-BASELINE | 1 / 2

## Deviation: what the store did (reason for stopping)

Read-back right after the first re-file (store SHA-256 8FC73DA67B48DEF44020328B23F5EC65ED6A94F676DCD8B1F1F97C1D12F04409; copy kept as ws3-r3\post-first-refile-store.json):
- The section array now holds 23 rows, not 22. `M0-BASELINE` appears in 2 rows.
- Row 5 (old position): id aa639287-d6ae-4be4-8610-ff802a794db8, old r2 text unchanged (244 bytes), status changed from `accepted` to `superseded`, new field `supersededBy: e5b822bd-1563-478e-9bf7-137b5b22e4bd`, new field `history` holding the r2 text.
- Row 23 (appended at the end): id e5b822bd-1563-478e-9bf7-137b5b22e4bd, status `accepted`, r3 text byte for byte, `replaces: [{id: aa639287-..., revision: 923f636a00517ae66ca6fcc47ee5b92ed23becdaae0126205f50fbe6b9c22c68}]`, `history` holding the r2 text, source thread ca4a273b.
- Status counts in the section: accepted 22, superseded 1. Among accepted rows every key appears once, and the count of distinct keys is 22.
- So the store did not keep the old text as a live entry, and it did not create a second accepted copy. It did keep the old row in the section, marked superseded. That does not meet the brief's literal test ("the old entry replaced, not duplicated"; key appears exactly once), so filing stopped. Nothing was deleted or edited to fix it.
- The four `businesshub/` copies: IDs and text unchanged (da05bd04, 072e4f26, 41b95cf3, cf2c92e4).
- The other 16 non-`businesshub/` keys after M0-BASELINE (GOV-REVIEW to FE-WORKTREE-ISOLATION) are untouched: same IDs, r2 text, status accepted.
- Other sections: unsectioned and `team:9a8a8341-...` are byte-identical to the pre-write snapshot. Framework & Backend (`team:8c9f8ecf-...`) changed from 22 to 23 rows. Its one new row is `M0-BASELINE`, id 7b23e79a-8f1f-4cb1-a309-3d345b3f42b3, filed by Role 1 in its own slice, not by me. It shows the same store behavior.
- Selected set after the write: not read back this slice (the prompt block is loaded at turn start). Step 1.3b decides the selected-ID check.

## Question for He

Does a row kept with status `superseded` and `supersededBy` pointing at the new accepted row count as "old entry replaced"? If yes, the remaining 17 keys can continue in r2 order, and the step 1.3b and 1.4 ID-set tests should count accepted rows only. Default: yes, count accepted rows. The superseded row is not an accepted note, and the store and the prompt block present accepted notes only ("Loaded N of 22 accepted notes").

## Position

- Last key re-filed: M0-BASELINE (new ID e5b822bd-1563-478e-9bf7-137b5b22e4bd).
- Next key in r2 order: GOV-REVIEW (e7292198-df6c-45cd-a06b-25335055d8a5), once He rules.
- No drills, no pins, nothing deleted, no room post.
