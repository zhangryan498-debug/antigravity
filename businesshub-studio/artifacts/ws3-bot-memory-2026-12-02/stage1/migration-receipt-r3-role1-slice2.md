# WS3 r3 migration receipt, Framework & Backend, slices 1-4

Plan v3.1 step 1.3a. Section `team:8c9f8ecf-3420-4260-a798-fa215ff0af96`. Register r3 SHA-256 `BEB88B908486A8498435B7EAD0339A0CA35F0F6C6FFBB6B5D7E9C69BD4919C2C`. Slice 1 receipt SHA-256 `AAC9F6381F068B0151CFB6F16C3BAB127F775CCE158E17CF02AE76F3C976A9FB`.

## Store snapshots

| Snapshot | UTC | Whole-store SHA-256 | Department rows | Accepted rows |
| --- | --- | --- | ---: | ---: |
| Slice 2 before | 2026-12-02T17:43:08.891Z | BE3EC59CC3F3EB48F14EBF9ADBBD76CCFF47A1EDF683C9D26C5BBB46F42C3370 | 23 | 22 |
| Slice 2 after | 2026-12-02T17:44:12.723Z | EFD94C45FA2FE028DD93D2A1C05A54AAA2BDED147CF550537D0D1148A16A86F1 | 31 | 22 |
| Slice 3 before | 2026-12-02T17:48:19.367Z | 4D0F2C0F91D7A72B5C61397288AC95775770656F159D4AB73E1B7EBBDA48396C | 31 | 22 |
| Slice 3 after | 2026-12-02T17:49:57.224Z | E135CE409E70BDA9A2B36D6454871828027DC4F9D9EA68D6586052132AB70083 | 38 | 22 |
| Slice 4 before | 2026-12-02T17:53:51.932Z | DAC187CA59B23A8AC1B3E81E273EF683AA562D768DDFC591EFCD010ACD8704EC | 38 | 22 |
| Slice 4 after | 2026-12-02T17:54:37.234Z | 620EB7A39D159CE7A179149FCF6AD44B098F65C11B7214039FF24D2E80BAA891 | 42 | 22 |

Whole-store hashes include all departments. Other departments can file independently. Scope checks below compare individual Framework & Backend rows.

## Results in signed r2 order

The byte columns measure the accepted record in UTF-8. The total adds the name and detail without a separator. An exact match requires separate JavaScript string equality for both fields against the JSON records in r3. Both links pass when the previous row names the accepted ID in supersededBy and the accepted row contains the previous ID in replaces[].id.

| Key | Previous ID | New accepted ID | Detail bytes | Name + detail bytes | r3 match | Previous status | Both links |
| --- | --- | --- | ---: | ---: | --- | --- | --- |
| M0-BASELINE | ac480dba-708c-4054-93db-a6bb308b6442 | 7b23e79a-8f1f-4cb1-a309-3d345b3f42b3 | 142 | 161 | exact | superseded | pass |
| GOV-REVIEW | baeaf31d-907d-4f41-8271-36f16f1d70d3 | 689b1b3e-5067-4595-ad5b-7955e39155c1 | 190 | 211 | exact | superseded | pass |
| M1-BRANCH | c47e96cc-3c46-44e5-9150-a699d8071c79 | ddc7f3fb-f493-4451-8141-f54ce36fff76 | 167 | 191 | exact | superseded | pass |
| M1-PR2 | ec7e1649-46f7-47ac-9c64-02272c014f82 | 688194bc-d5ef-424a-8ac9-077d4621eb34 | 194 | 210 | exact | superseded | pass |
| M0-D2C | 531a4f57-603c-4d95-ab7f-cbc518a955dc | ed9706da-6c30-4daa-9aef-f961207b82d6 | 100 | 131 | exact | superseded | pass |
| M0-D2E | f51641cf-b1bd-4781-bca1-7020d7d6303c | fb909f2b-a1e5-4082-b703-0c7f07a6a6a3 | 112 | 129 | exact | superseded | pass |
| M0-D6 | 652fb809-de90-4481-bbe5-e1f1296629d2 | 3414a95a-d8b3-4f84-a088-f1bb8ed8e536 | 68 | 92 | exact | superseded | pass |
| M0-D7-UPGRADES | a77aa396-30f7-492f-b54c-f8b26188c8be | d7762c9c-76b9-4a24-bf1f-e7c5237e21cd | 156 | 181 | exact | superseded | pass |
| M0-D8 | 6d7edb6d-2535-4fe0-9753-e9778f866397 | 5ebd97d7-35f0-4c34-a431-2919adf75247 | 156 | 175 | exact | superseded | pass |
| M1-C2 | 80aeda4e-49fc-463d-b0ec-db3c7e3f586f | 49337fe3-1b73-4fda-9c18-4670953c0b26 | 133 | 148 | exact | superseded | pass |
| WS2-COMPUTE | 1551db09-c7ba-49e8-92be-c5febb245855 | 6f729b35-2c4e-4259-886a-94174b51ef4d | 125 | 145 | exact | superseded | pass |
| WS2-DRIVE | 968eaf21-8c5d-4250-8fb0-df79f8e56e40 | 522c6fb0-333d-475f-93a0-7c06c652e327 | 114 | 131 | exact | superseded | pass |
| WS2-DRIVE-PROBE | 3a7c2817-293e-4ade-a997-dbbbd4dd9562 | 215c8c43-2015-497a-96b3-ecbc21fbe6f8 | 211 | 232 | exact | superseded | pass |
| WS2-TWO-INSTANCE | 934c86be-02c7-4c83-b78c-a38aa8c8fc90 | a324f7c2-1c88-4d16-86b6-b59131ce1b97 | 123 | 145 | exact | superseded | pass |
| WS3-FILING | e1f174b3-0fba-4562-8182-8e2726325c50 | d2ab9354-eac1-4526-95d6-2ead089c6a26 | 167 | 191 | exact | superseded | pass |
| WS3-VERDICT-MEMORY | dfea27a4-4942-4b6d-b65f-0686c1a7abae | 4f906c52-6f1d-4ee1-b44f-fd2980093647 | 152 | 179 | exact | superseded | pass |
| WS3-BACKUP | 6b773847-1cb7-4758-9342-35c1ae0a62fd | a7c6d079-a8da-40ca-9000-f83124e2d21f | 137 | 159 | exact | superseded | pass |
| WS3-TRIAL | 2e75d1ce-92a4-4532-b99b-b24659b4cc82 | 27f86d39-d391-4962-a873-460a226afdb8 | 191 | 209 | exact | superseded | pass |
| BH-BASE-02 | 9e877264-04f9-499a-a2d4-41a32c2568c4 | 81403883-0514-4375-819b-afe9c9156dc6 | 127 | 140 | exact | superseded | pass |
| BH-BASE-03 | 907ecc40-fd14-44a1-b0e8-fb44d80a2fda | 839b2f7a-e355-42c6-921d-115d9b551761 | 129 | 144 | exact | superseded | pass |

## Verification through slice 3

- Node parsed the store and register JSON. Slice 1 passed for M0-BASELINE. All eight slice 2 records passed independent readback. The former checker compared a replacement object directly with an ID. Reading its `id` field resolves all eight failures.
- Slice 3 received 7 applied acknowledgments and verified 7 replacements. Across all three slices, 16 of 20 keys have one exact r3 decision with empty aliases, one superseded predecessor and both links.
- The section has 38 rows, 22 accepted rows, 22 distinct accepted keys, 16 superseded rows, 0 proposed rows and 0 deleted rows. The accepted key set matches the original 22 keys.
- All 20 protected records matched their pre-write hashes. These cover both businesshub/ records and both rows for each of the nine earlier filings. The 4 deferred records also match their complete pre-write records. The seven previous records kept their names, details, kinds, aliases and pin state.

## Final verification

- Node JSON.parse read the live store. All 20 registered names and details match r3 exactly, including whitespace. Each key has one accepted decision with an empty alias list and one superseded predecessor. All 20 links pass in both directions.
- The section holds 42 rows, comprising 22 accepted and 20 superseded. The 22 distinct accepted keys match the Framework & Backend list on lines 62-65 of the signed plan. Proposed, deleted, orphaned and pinned rows each total zero.
- Slice 4 received four applied acknowledgments in the requested order. The 34 section rows outside those four keys and the businesshub/ records across sections matched their pre-write hashes.
- The slice 4 after snapshot records the SHA-256 of the exact whole-store bytes used for these checks.

Round status: complete
Remaining: none in Framework & Backend step 1.3a.
Next slice: none for this department under step 1.3a.
