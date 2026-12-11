# WS3 Stage 1 step 1.2 - filing receipt, Role 2 (Frontend & Art)

Assignments 63dfc9c3 (slice 1), ab1f9ced (slice 2) and 4c9fee8f (slice 3). Status: 22 of 22 PIN entries stored; 4 exact, 18 verified under H-10, 0 failing. PIN filing for Frontend & Art is complete.
Source: `stage1/filing-list-reconciled-r2.md`, SHA-256 DEBF0604A521788914397765B678544189DACE53DDB21553A76B3BD25F7403E0. PIN rows only, in r2 file order.
Section filed into: businesshub-studio Frontend & Art (`team:26bece60-9c9c-423f-8181-e3cefc8b0a9f`) in `C:\Users\28030\.openmausbot\team-memory.json`.
Test (He, ruling H-10): stored name is byte-identical to r2; stored detail is byte-identical to the r2 detail with each line feed replaced by one space. "exact" means name and detail are byte-identical with no replacement.
Ids (He, ruling H-11): the store assigns its own entry id; the r2 id is carried by the key and by the line below.

## Entries filed

r2 id | key | revision | stored entry id | stored UTF-8 bytes (name + detail) | exact or H-10

ab81e3f1-1cae-4c90-bcb8-1fa88ce6baca | businesshub/owner | 1 | da05bd04-f031-4783-a95f-4a8038e8904a | 324 | exact
b37f86af-e683-4c85-a151-7199ae5f03f6 | businesshub/builders-write-in-parallel | 1 | 072e4f26-1753-46d2-963a-a9c1e3512280 | 292 | exact
6efe70eb-4fb0-424c-8ad9-f232a2081b26 | businesshub/image-generation-route | 1 | 41b95cf3-a669-46a7-a06e-60516ad0cbb8 | 230 | exact
4bf949db-67d3-4e26-924f-96b60019ff64 | businesshub/image-route-preference | 1 | cf2c92e4-5213-4d07-8147-400b87443ed8 | 174 | exact
M0-BASELINE | M0-BASELINE | r1 | aa639287-d6ae-4be4-8610-ff802a794db8 | 244 | H-10
GOV-REVIEW | GOV-REVIEW | r1 | e7292198-df6c-45cd-a06b-25335055d8a5 | 295 | H-10
M1-BRANCH | M1-BRANCH | r1 | 159d7a2d-7acd-4722-89f1-253d18c84f36 | 271 | H-10
M1-PR2 | M1-PR2 | r1 | d1ff47d5-c150-41b0-9aa6-5451908118c0 | 327 | H-10
M0-D6 | M0-D6 | r1 | af7bbeb6-416d-4a8d-b7ee-3abba04ae50c | 172 | H-10
M0-D7-UPGRADES | M0-D7-UPGRADES | r1 | f4255ec6-419a-4b45-beb2-a61d1b19bf5d | 248 | H-10
M0-D8 | M0-D8 | r1 | 9cf181dc-81e5-447f-b614-9782437522d5 | 240 | H-10
WS2-COMPUTE | WS2-COMPUTE | r1 | c2218e61-e484-4f93-a370-d61f61a16dec | 238 | H-10
WS2-DRIVE | WS2-DRIVE | r1 | 0fdb0701-b936-4bc7-bd0a-53a131b47399 | 223 | H-10
WS2-DRIVE-PROBE | WS2-DRIVE-PROBE | r1 | 33a400a5-87eb-4d03-a4cb-33919241ff23 | 310 | H-10
WS2-TWO-INSTANCE | WS2-TWO-INSTANCE | r1 | 0004b426-2779-42ce-87a0-44a4e9ad4c0f | 206 | H-10
WS3-FILING | WS3-FILING | r1 | 207b7bca-a4b3-438b-80ab-6430fe2ad95f | 310 | H-10
WS3-VERDICT-MEMORY | WS3-VERDICT-MEMORY | r1 | 6bda8e3c-0331-44b4-adcc-88db7b8c0219 | 305 | H-10
WS3-BACKUP | WS3-BACKUP | r1 | 7911653c-fc74-4384-a243-5f55a546172a | 225 | H-10
WS3-TRIAL | WS3-TRIAL | r1 | de409598-48ed-4ea2-8bae-6e52bf52a9c8 | 312 | H-10
BH-BASE-02 | BH-BASE-02 | r1 | e48f7735-8c72-4d4a-8ba5-30e92cac1a81 | 295 | H-10
BH-BASE-03 | BH-BASE-03 | r1 | b2860545-db09-45a8-aca4-56645a69be3b | 211 | H-10
FE-WORKTREE-ISOLATION | FE-WORKTREE-ISOLATION | r1 | a9befd24-ea49-4fa3-b56b-d372f21c9ed9 | 381 | H-10

## Read-back

- Every line above was read back from the Frontend & Art section after the last filing. The section holds 22 entries, each r2 PIN key once, no key outside r2, and the stored order equals the r2 order.
- Total PIN bytes stored in Frontend & Art: 5833 of 6,000.
- Section entry counts, start of slice 1 / start of slice 2 / end of slice 2 / start of slice 3 / end of slice 3: unsectioned 0 / 0 / 0 / 0 / 0; businesshub-studio 5 / 6 / 6 / 8 / 8; Framework & Backend 0 / 3 / 4 / 6 / 6 (Role 1, not written by me); Frontend & Art 0 / 6 / 18 / 18 / 22.
- The businesshub-studio section grew from 6 to 8 between the end of slice 2 and the start of slice 3. He states the 7th (`businesshub/ai-copywriting-modes-verdict`) is his own. The 8th was already present at the start of slice 3 and was not identified by me. I wrote neither. The count did not change during slice 3.
- Correction to the slice 1 receipt: the businesshub-studio section went from 5 to 6 entries during slice 1. The 6th is `ws3/memory-rule-standing-instruction`, which He states is his own, filed from another thread. I did not write it. The earlier line saying the section held the same 5 ids before and after was wrong.
- Rows M0-BASELINE and GOV-REVIEW, reported as not byte-identical in slice 1, are verified under H-10 and were not re-filed or edited.
- Slice 2 was interrupted by an application restart after nine filings (M1-BRANCH to WS2-TWO-INSTANCE). The section was read back before continuing; no key is stored twice.
- Slice 3 filed WS3-TRIAL, BH-BASE-02, BH-BASE-03 and FE-WORKTREE-ISOLATION, in that order, after a read-back showed none of the four was stored.
- The filing action takes only kind, key, name, detail and aliases. Revision, state, owner and receipt are stored only where the r2 detail text carries them.

## Position

- Last key filed: FE-WORKTREE-ISOLATION.
- Next PIN key in r2 order: none. All 22 are filed.
- LIST rows: none filed.
