# Framework & Backend PIN filing receipts

Signed r2 SHA-256: DEBF0604A521788914397765B678544189DACE53DDB21553A76B3BD25F7403E0.
Department section: team:8c9f8ecf-3420-4260-a798-fa215ff0af96. H-11 links each r2 decision to its store-assigned entry ID by key. Stored bytes count the UTF-8 name and detail.
An exact row matches both r2 fields byte for byte. H-10 means that each line feed in the r2 detail was stored as one space. The name and all other detail bytes match.

| r2 id | Key | Revision | Stored entry id | Stored UTF-8 bytes | Comparison |
| --- | --- | --- | --- | ---: | --- |
| ab81e3f1-1cae-4c90-bcb8-1fa88ce6baca | businesshub/owner | 1 | 464cccfe-ffe2-4f94-b179-f2b3d11b448d | 324 | exact |
| b37f86af-e683-4c85-a151-7199ae5f03f6 | businesshub/builders-write-in-parallel | 1 | 21e494ff-c21e-4ee2-b890-0fd1ff875afe | 292 | exact |
| M0-BASELINE | M0-BASELINE | r1 | ac480dba-708c-4054-93db-a6bb308b6442 | 244 | H-10 |
| GOV-REVIEW | GOV-REVIEW | r1 | baeaf31d-907d-4f41-8271-36f16f1d70d3 | 295 | H-10 |
| M1-BRANCH | M1-BRANCH | r1 | c47e96cc-3c46-44e5-9150-a699d8071c79 | 271 | H-10 |
| M1-PR2 | M1-PR2 | r1 | ec7e1649-46f7-47ac-9c64-02272c014f82 | 327 | H-10 |
| M0-D2C | M0-D2C | r1 | 531a4f57-603c-4d95-ab7f-cbc518a955dc | 206 | H-10 |
| M0-D2E | M0-D2E | r1 | f51641cf-b1bd-4781-bca1-7020d7d6303c | 204 | H-10 |
| M0-D6 | M0-D6 | r1 | 652fb809-de90-4481-bbe5-e1f1296629d2 | 172 | H-10 |
| M0-D7-UPGRADES | M0-D7-UPGRADES | r1 | a77aa396-30f7-492f-b54c-f8b26188c8be | 248 | H-10 |
| M0-D8 | M0-D8 | r1 | 6d7edb6d-2535-4fe0-9753-e9778f866397 | 240 | H-10 |
| M1-C2 | M1-C2 | r1 | 80aeda4e-49fc-463d-b0ec-db3c7e3f586f | 294 | H-10 |
| WS2-COMPUTE | WS2-COMPUTE | r1 | 1551db09-c7ba-49e8-92be-c5febb245855 | 238 | H-10 |
| WS2-DRIVE | WS2-DRIVE | r1 | 968eaf21-8c5d-4250-8fb0-df79f8e56e40 | 223 | H-10 |
| WS2-DRIVE-PROBE | WS2-DRIVE-PROBE | r1 | 3a7c2817-293e-4ade-a997-dbbbd4dd9562 | 310 | H-10 |
| WS2-TWO-INSTANCE | WS2-TWO-INSTANCE | r1 | 934c86be-02c7-4c83-b78c-a38aa8c8fc90 | 206 | H-10 |
| WS3-FILING | WS3-FILING | r1 | e1f174b3-0fba-4562-8182-8e2726325c50 | 310 | H-10 |
| WS3-VERDICT-MEMORY | WS3-VERDICT-MEMORY | r1 | dfea27a4-4942-4b6d-b65f-0686c1a7abae | 305 | H-10 |
| WS3-BACKUP | WS3-BACKUP | r1 | 6b773847-1cb7-4758-9342-35c1ae0a62fd | 225 | H-10 |
| WS3-TRIAL | WS3-TRIAL | r1 | 2e75d1ce-92a4-4532-b99b-b24659b4cc82 | 312 | H-10 |
| BH-BASE-02 | BH-BASE-02 | r1 | 9e877264-04f9-499a-a2d4-41a32c2568c4 | 295 | H-10 |
| BH-BASE-03 | BH-BASE-03 | r1 | 907ecc40-fd14-44a1-b0e8-fb44d80a2fda | 211 | H-10 |

All 22 PINs verified. Stored names and details total 5,752 of 6,000 UTF-8 bytes.
BH-BASE-03 is the final PIN in signed r2 order. Under H-12, signed r2 is the LIST register.

## Slice 1 readback

Section counts before and after slice 1 were 0/0 for Unscoped, 5/6 for businesshub-studio, 0/3 for Framework & Backend and 0/6 for Frontend & Art. He added the project entry and Role 2 added the six Frontend & Art entries. All pre-existing entries matched their initial hashes.
M0-BASELINE was already stored after slice 1. At byte offset 130 its detail contained a space in place of a line feed. H-10 verifies that existing entry in slice 2.

## Slice 2 readback

| Section | Before | After |
| --- | ---: | ---: |
| Unscoped | 0 | 0 |
| businesshub-studio | 6 | 6 |
| Framework & Backend | 3 | 6 |
| Frontend & Art | 15 | 18 |

All pre-existing entries matched their initial records, allowing JSON property order to differ.
Concurrent addition in Frontend & Art: WS3-FILING (recorded source Framework Builder & Reviewer (Role 2)).
Concurrent addition in Frontend & Art: WS3-VERDICT-MEMORY (recorded source Framework Builder & Reviewer (Role 2)).
Concurrent addition in Frontend & Art: WS3-BACKUP (recorded source Framework Builder & Reviewer (Role 2)).

## Slice 3 readback

| Section | Before | After |
| --- | ---: | ---: |
| Unscoped | 0 | 0 |
| businesshub-studio | 8 | 8 |
| Framework & Backend | 6 | 10 |
| Frontend & Art | 22 | 22 |

Verified stored order, unique keys and IDs, UTF-8 names and details under H-10, and byte totals against signed r2.

## Slice 4 readback

| Section | Before | After |
| --- | ---: | ---: |
| Unscoped | 0 | 0 |
| businesshub-studio | 8 | 8 |
| Framework & Backend | 10 | 21 |
| Frontend & Art | 22 | 22 |

21 PINs verified in signed r2 order, with unique keys and stored IDs. 2 exact and 19 H-10. The verified names and details total 5541 UTF-8 bytes.
The ten existing Framework & Backend entries retained their original content and IDs.
All three other sections retained their original contents.

## Slice 5 readback

| Section | Before | After |
| --- | ---: | ---: |
| Unscoped | 0 | 0 |
| businesshub-studio | 9 | 9 |
| Framework & Backend | 21 | 22 |
| Frontend & Art | 22 | 22 |

All 22 stored keys match the signed r2 PIN order. Keys and stored IDs are unique. Two entries match byte for byte. The other 20 pass H-10 with only line feeds replaced by spaces.
BH-BASE-03 accounts for the final 211 bytes. The 21 prior entries retained their contents and IDs.
All three other sections retained their original contents.
