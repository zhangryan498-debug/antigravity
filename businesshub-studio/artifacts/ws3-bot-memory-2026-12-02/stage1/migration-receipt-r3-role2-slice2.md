# WS3 Stage 1 step 1.3a - r3 migration receipt, Role 2 (Frontend & Art), slices 2, 3 and 4

Slice 2: assignment 5a7aa1ba, under ruling H-16. Slice 3: assignment 5548d6d4, 2026-12-03. Slice 4: assignment 70573aaf, 2026-12-03.
Round status after slice 4: COMPLETE. All 18 non-businesshub/ keys hold r3 text and are checked in the store (M0-BASELINE from slice 1, 8 from slice 2, 6 from slice 3, 3 from slice 4).

Inputs:
- Plan v3.1 `joint/plan.md` lines 62-65 (expected key set).
- Register r3 `stage1/filing-list-reconciled-r3.md` SHA-256 BEB88B908486A8498435B7EAD0339A0CA35F0F6C6FFBB6B5D7E9C69BD4919C2C (matches; re-measured at slice 4 start).
- Store `C:\Users\28030\.openmausbot\team-memory.json`:
  - before slice 2: 8FC73DA67B48DEF44020328B23F5EC65ED6A94F676DCD8B1F1F97C1D12F04409 (equals the slice 1 post-write hash)
  - after slice 2, which is also before slice 3: EFD94C45FA2FE028DD93D2A1C05A54AAA2BDED147CF550537D0D1148A16A86F1
  - after slice 3: 4D0F2C0F91D7A72B5C61397288AC95775770656F159D4AB73E1B7EBBDA48396C (measured by me before and after the slice 3 read-back)
  - before slice 4: E135CE409E70BDA9A2B36D6454871828027DC4F9D9EA68D6586052132AB70083 (measured by me at slice 4 start; equals the hash in He's slice 3 check)
  - FINAL, after slice 4: DAC187CA59B23A8AC1B3E81E273EF683AA562D768DDFC591EFCD010ACD8704EC (measured before and after the slice 4 read-back; they match)

## Filings (r2 order)

Each filing: kind decision, same stable key, name and detail copied from the r3 JSON line, no aliases. Every filing result said "Applied the team memory entry for <name>" and repeated the text exactly. New IDs come from the read-back.

Read-back method (slice 4): Node `JSON.parse` on the store, section `team:26bece60-9c9c-423f-8181-e3cefc8b0a9f`. Name and detail are compared against the r3 `{"id"` JSON lines both with each whitespace run counted as one space and with plain string equality; both passed for all 18 keys. Script (read-only): `C:\Users\28030\.openmausbot\workspaces\c4ad8ac4-3acb-4243-a70b-9833472ecda3\scripts\ws3-slice4-check.js`.

key | slice | r3 anchor | old ID | new ID | detail bytes (r3) | name+detail bytes (r3) | r3 match (store) | old row superseded -> new ID
--- | --- | --- | --- | --- | --- | --- | --- | ---
M0-BASELINE | 1 | WS3-r3#05 | aa639287-d6ae-4be4-8610-ff802a794db8 | e5b822bd-1563-478e-9bf7-137b5b22e4bd | 142 | 161 | name and detail equal | yes
GOV-REVIEW | 2 | WS3-r3#06 | e7292198-df6c-45cd-a06b-25335055d8a5 | 3fd9c27c-9d56-43c2-8b1b-29aa744a307c | 190 | 211 | name and detail equal | yes
M1-BRANCH | 2 | WS3-r3#07 | 159d7a2d-7acd-4722-89f1-253d18c84f36 | f5e75eda-7c4a-4552-9e44-3069292f1d4d | 167 | 191 | name and detail equal | yes
M1-PR2 | 2 | WS3-r3#08 | d1ff47d5-c150-41b0-9aa6-5451908118c0 | 08589eb7-4d3d-48a7-b4d2-6e07480d03f8 | 194 | 210 | name and detail equal | yes
M0-D6 | 2 | WS3-r3#17 | af7bbeb6-416d-4a8d-b7ee-3abba04ae50c | c4672356-e6c0-4487-8f67-6f30f2d0ce85 | 68 | 92 | name and detail equal | yes
M0-D7-UPGRADES | 2 | WS3-r3#20 | f4255ec6-419a-4b45-beb2-a61d1b19bf5d | 3e1d2e8f-2c80-4e00-99da-e7a2e1c53e48 | 156 | 181 | name and detail equal | yes
M0-D8 | 2 | WS3-r3#21 | 9cf181dc-81e5-447f-b614-9782437522d5 | 757c245c-9056-46c5-8c0d-772e7f8befaa | 156 | 175 | name and detail equal | yes
WS2-COMPUTE | 2 | WS3-r3#36 | c2218e61-e484-4f93-a370-d61f61a16dec | a123f578-82c6-4cef-95f1-93b51dc24ea2 | 125 | 145 | name and detail equal | yes
WS2-DRIVE | 2 | WS3-r3#37 | 0fdb0701-b936-4bc7-bd0a-53a131b47399 | 3bafd807-fc05-41bc-ad97-ff0bb4341ed4 | 114 | 131 | name and detail equal | yes
WS2-DRIVE-PROBE | 3 | WS3-r3#38 | 33a400a5-87eb-4d03-a4cb-33919241ff23 | 827585e2-5bd3-464c-9c08-ecb78577df99 | 211 | 232 | name and detail equal | yes
WS2-TWO-INSTANCE | 3 | WS3-r3#39 | 0004b426-2779-42ce-87a0-44a4e9ad4c0f | cd3f6ddd-c0c9-4828-a16b-0d06652218a7 | 123 | 145 | name and detail equal | yes
WS3-FILING | 3 | WS3-r3#40 | 207b7bca-a4b3-438b-80ab-6430fe2ad95f | ce6f8eac-81e1-4952-91fa-36c7aefa24bb | 167 | 191 | name and detail equal | yes
WS3-VERDICT-MEMORY | 3 | WS3-r3#41 | 6bda8e3c-0331-44b4-adcc-88db7b8c0219 | 580ee5dd-fad1-4f2f-8ad7-1862f7e06c7e | 152 | 179 | name and detail equal | yes
WS3-BACKUP | 3 | WS3-r3#42 | 7911653c-fc74-4384-a243-5f55a546172a | 411e3eb4-9a1e-410a-b25f-8effa1cd8f41 | 137 | 159 | name and detail equal | yes
WS3-TRIAL | 3 | WS3-r3#43 | de409598-48ed-4ea2-8bae-6e52bf52a9c8 | f68d540c-8884-426e-8c78-dd422963fafc | 191 | 209 | name and detail equal | yes
BH-BASE-02 | 4 | WS3-r3#44 | e48f7735-8c72-4d4a-8ba5-30e92cac1a81 | 94d200b6-16b1-4d5c-b81b-39c312806679 | 127 | 140 | name and detail equal | yes
BH-BASE-03 | 4 | WS3-r3#45 | b2860545-db09-45a8-aca4-56645a69be3b | 3eb3e18b-5ab2-4ebe-bddc-f3e81b93a72e | 129 | 144 | name and detail equal | yes
FE-WORKTREE-ISOLATION | 4 | WS3-r3#49 | a9befd24-ea49-4fa3-b56b-d372f21c9ed9 | 5bf00bb0-dd16-409d-8c9f-5feded5da3c1 | 285 | 312 | name and detail equal | yes

For each of the 18 keys: there is exactly 1 accepted row, kind is decision, aliases are [], and there is exactly 1 superseded row whose supersededBy equals the accepted ID.

## Section totals (read-back after slice 4)

40 rows: 22 accepted and 18 superseded, with 0 proposed or deleted, 0 orphan superseded rows (every supersededBy names an accepted row) and 0 pinned. There are 22 distinct accepted keys, equal to the Frontend & Art set on plan v3.1 lines 62-65 (the 18 keys above plus businesshub/owner, businesshub/builders-write-in-parallel, businesshub/image-generation-route and businesshub/image-route-preference). Script result: ALL18_OK true, TOTALS_OK true.

## Position

- All 18 non-businesshub/ keys are migrated. Last key filed: FE-WORKTREE-ISOLATION.
- Nothing was refused and nothing conflicted.
- Nothing was deleted. No pins were changed, no drills were run and nothing was posted to the room. In slice 4 the four businesshub/ records, the 15 earlier keys, r3, plan.md and all other sections were not touched.
