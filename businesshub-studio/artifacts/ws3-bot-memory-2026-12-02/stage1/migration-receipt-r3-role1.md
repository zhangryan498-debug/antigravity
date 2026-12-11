# WS3 r3 migration receipt - Framework & Backend

## Pre-write capture

Captured 2026-12-02T17:38:01.923Z. The store maps the live label `businesshub-studio Framework & Backend` to `team:8c9f8ecf-3420-4260-a798-fa215ff0af96`.
Plan v3.1 SHA-256: 9E6B6FF4F74286BAD8420904A7B848CEF2055CD62F47301C5751D086F950E8D1. Register r3 SHA-256: BEB88B908486A8498435B7EAD0339A0CA35F0F6C6FFBB6B5D7E9C69BD4919C2C.
Prior filing receipt SHA-256: 17A99494ADC66BF8D4DD78B3A4196EAD8803D09424ADA6415F9A787908F3ADBC. Signed r2 SHA-256: DEBF0604A521788914397765B678544189DACE53DDB21553A76B3BD25F7403E0.
All 22 accepted keys, stored IDs, names, details and byte counts reconcile to the prior receipt. The 20 r2 detail trailers match with the previously recorded line-feed normalization. No intervening change to these fields was found.
The installed selector ran on this live section. Its 19 selected IDs appear below, marked yes. The three exclusions also match the section delivered at the start of this turn.

| Key | Stored ID | Decision revision | Selected before filing |
| --- | --- | --- | --- |
| businesshub/owner | 464cccfe-ffe2-4f94-b179-f2b3d11b448d | 1 | no |
| businesshub/builders-write-in-parallel | 21e494ff-c21e-4ee2-b890-0fd1ff875afe | 1 | no |
| M0-BASELINE | ac480dba-708c-4054-93db-a6bb308b6442 | r1 | no |
| GOV-REVIEW | baeaf31d-907d-4f41-8271-36f16f1d70d3 | r1 | yes |
| M1-BRANCH | c47e96cc-3c46-44e5-9150-a699d8071c79 | r1 | yes |
| M1-PR2 | ec7e1649-46f7-47ac-9c64-02272c014f82 | r1 | yes |
| M0-D2C | 531a4f57-603c-4d95-ab7f-cbc518a955dc | r1 | yes |
| M0-D2E | f51641cf-b1bd-4781-bca1-7020d7d6303c | r1 | yes |
| M0-D6 | 652fb809-de90-4481-bbe5-e1f1296629d2 | r1 | yes |
| M0-D7-UPGRADES | a77aa396-30f7-492f-b54c-f8b26188c8be | r1 | yes |
| M0-D8 | 6d7edb6d-2535-4fe0-9753-e9778f866397 | r1 | yes |
| M1-C2 | 80aeda4e-49fc-463d-b0ec-db3c7e3f586f | r1 | yes |
| WS2-COMPUTE | 1551db09-c7ba-49e8-92be-c5febb245855 | r1 | yes |
| WS2-DRIVE | 968eaf21-8c5d-4250-8fb0-df79f8e56e40 | r1 | yes |
| WS2-DRIVE-PROBE | 3a7c2817-293e-4ade-a997-dbbbd4dd9562 | r1 | yes |
| WS2-TWO-INSTANCE | 934c86be-02c7-4c83-b78c-a38aa8c8fc90 | r1 | yes |
| WS3-FILING | e1f174b3-0fba-4562-8182-8e2726325c50 | r1 | yes |
| WS3-VERDICT-MEMORY | dfea27a4-4942-4b6d-b65f-0686c1a7abae | r1 | yes |
| WS3-BACKUP | 6b773847-1cb7-4758-9342-35c1ae0a62fd | r1 | yes |
| WS3-TRIAL | 2e75d1ce-92a4-4532-b99b-b24659b4cc82 | r1 | yes |
| BH-BASE-02 | 9e877264-04f9-499a-a2d4-41a32c2568c4 | r1 | yes |
| BH-BASE-03 | 907ecc40-fd14-44a1-b0e8-fb44d80a2fda | r1 | yes |

## Re-filed entries

Bytes count the UTF-8 name and detail. Each field is compared separately to its signed r3 value.

| Key | Old ID | New ID | Bytes | Exact/differs |
| --- | --- | --- | ---: | --- |
| M0-BASELINE | ac480dba-708c-4054-93db-a6bb308b6442 | 7b23e79a-8f1f-4cb1-a309-3d345b3f42b3 | 161 | exact |

## First replacement and stop

Post-write readback at 2026-12-02T17:39:09.580Z. The section contains 22 distinct keys, 22 accepted records and 23 stored records including history. Each of the 22 expected keys has one accepted record.
The store retained two records under M0-BASELINE. The previous ID `ac480dba-708c-4054-93db-a6bb308b6442` now has status `superseded`. The new ID `7b23e79a-8f1f-4cb1-a309-3d345b3f42b3` has status `accepted` and its `replaces` field points to that previous ID.
The filing acknowledgment confirmed application and returned the new text. The new ID in the table comes from the resulting stored record, read immediately after filing.
Both fields of the accepted record match r3 byte for byte (161 UTF-8 bytes in total). Its pointer `[WS3-r3#05]` resolves to exactly one r3 anchor row for M0-BASELINE. The superseded record retains its previous text.
Filing stopped at the required first readback because the unfiltered store contains two records for the key. The other 19 migration keys retain their prior IDs and text. Both businesshub/ copies retain their prior IDs and exact text. All 22 accepted records are unpinned.
Next key in r2 order: GOV-REVIEW, anchor WS3-r3#06. Further filing awaits He's ruling on whether the one-record requirement applies to accepted records only.
