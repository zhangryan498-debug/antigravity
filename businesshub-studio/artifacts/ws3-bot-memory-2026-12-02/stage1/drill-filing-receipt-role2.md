# WS3 Stage 1 step 1.3c - Drill filing receipt, Role 2 (Frontend & Art)

- Assignment: `9bd8ad3e-480e-4ec4-b519-f347d85593f4` (thread `708f759a-b742-4121-a63a-740ce71da3cd`, 2026-12-04 Asia/Jakarta)
- Department: `businesshub-studio Frontend & Art` (store section `team:26bece60-9c9c-423f-8181-e3cefc8b0a9f` in `C:\Users\28030\.openmausbot\team-memory.json`)
- Status: COMPLETE (`3/3` synthetic drills accepted, unpinned, alias-free, within signed byte caps; `22/22` real entries preserved; `25/25` selected in live selector replay)

## Verified inputs

- Signed plan: `artifacts/ws3-bot-memory-2026-12-02/joint/plan.md` SHA-256 `9E6B6FF4F74286BAD8420904A7B848CEF2055CD62F47301C5751D086F950E8D1` (step 1.3c, line 56; Frontend & Art 22 real keys, line 65).
- Signed register r3: `artifacts/ws3-bot-memory-2026-12-02/stage1/filing-list-reconciled-r3.md` SHA-256 `BEB88B908486A8498435B7EAD0339A0CA35F0F6C6FFBB6B5D7E9C69BD4919C2C`.
- Prior step 1.3a receipts (unchanged):
  - `artifacts/ws3-bot-memory-2026-12-02/stage1/migration-receipt-r3-role2.md` SHA-256 `75B4648BAC8282117BF848626583F81F6564179482CB50BD30E496E10ABEFEDA`
  - `artifacts/ws3-bot-memory-2026-12-02/stage1/migration-receipt-r3-role2-slice2.md` SHA-256 `4C727F6CCDF09CCAF547351675F1F9D24BECA978E3A950C30DB7CE917E961FA4`
- Verified Businesshub source receipt:
  - Room: `Businesshub` (thread `0d7f7f60-7ef5-4e6d-88bb-20e436f24962`, author `He`)
  - Message ID (36-character UUID): `7aacbc2f-db42-4e0d-b6ea-0e16bdf6b138`
  - Verified heading: `He · Businesshub 夜间推进 · Track A`
  - Verified markers in body: `WS3 三条 DRILL 模拟记录的来源为本帖` and `843F6E11` (`WS3 本机备份设计 r9（843F6E11…5248F3）`)
  - Verified fixed placeholder states in body: `DRILL-A/r1 — in force v1`, `DRILL-B/r1 — superseded once`, `DRILL-C/r1 — reviewed, CI is green, real-device test pending`
  - Uniqueness check: room search for `843F6E11` and `WS3 三条 DRILL 模拟记录的来源为本帖` resolved unambiguously to `7aacbc2f-db42-4e0d-b6ea-0e16bdf6b138` (plus the current task assignment prompt `a5aa95cc-ad88-4f8e-ae01-55e77dc1e0be`).

## Pre-filing store baseline

- Store file SHA-256 (pre-write): `ECED602744C8AF549B62C48197323B26E060728B118E5EA257C04F41B3AB716D`
- Section `team:26bece60-9c9c-423f-8181-e3cefc8b0a9f` JSON SHA-256 (pre-write): `4D6A71E58E21CB653C17F306F361686EFEB60A6CE97FF298AAC2ED54EB0DD7D6`
- Section totals (pre-write): `40` rows (`22` accepted, `18` superseded, `0` proposed, `0` deleted, `0` pinned, `0` orphans, `0` existing `DRILL-*` rows).
- Real ID check (pre-write): `22/22` exact `(key, id)` match against `stage1/migration-receipt-r3-role2-slice2.md`, `0` missing, `0` substituted, `0` extra, `0` pinned.

## Filed DRILL entries (key-to-ID map and byte checks)

All three entries were filed sequentially through the normal application team-memory filing path (`kind=decision`, `aliases=[]`, unpinned). Each call applied immediately.

| Key | Stored ID | Name | Detail | Status | Pinned flag | `updatedAt` (ms / UTC) | Name+Detail (UTF-8 B) | Formatted line (UTF-8 B) | Signed cap (B) |
|---|---|---|---|---|---|---|---:|---:|---:|
| `DRILL-A` | `93e7929e-3494-4e4e-86ff-a6959340eb12` | `DRILL-A/r1` | `in force v1 Businesshub/7aacbc2f-db42-4e0d-b6ea-0e16bdf6b138` | `accepted` | `false` (property absent) | `1796324051851` (`2026-12-03T18:54:11.851Z`) | `70` | `88` | `88` |
| `DRILL-B` | `3bd981a4-1bbc-45f4-aa3e-d2323d947555` | `DRILL-B/r1` | `superseded once Businesshub/7aacbc2f-db42-4e0d-b6ea-0e16bdf6b138` | `accepted` | `false` (property absent) | `1796324056685` (`2026-12-03T18:54:16.685Z`) | `74` | `92` | `92` |
| `DRILL-C` | `9980aeb4-dabf-4fa7-83eb-527686ad18f8` | `DRILL-C/r1` | `reviewed, CI is green, real-device test pending Businesshub/7aacbc2f-db42-4e0d-b6ea-0e16bdf6b138` | `accepted` | `false` (property absent) | `1796324062304` (`2026-12-03T18:54:22.304Z`) | `106` | `124` | `124` |

Combined drill formatted bytes: `88 + 92 + 124 = 304` UTF-8 bytes (signed cap: `304` bytes).

Exact installed selector formatting (`C:\Users\28030\AppData\Local\Programs\openmausbot\resources\server\index.js:9819-9820`, `\n- ${entry.name}${also} [${new Date(entry.updatedAt).toISOString().slice(0, 10)}]: ${entry.detail}`):
- `DRILL-A`: `\n- DRILL-A/r1 [2026-12-03]: in force v1 Businesshub/7aacbc2f-db42-4e0d-b6ea-0e16bdf6b138` (`88` bytes)
- `DRILL-B`: `\n- DRILL-B/r1 [2026-12-03]: superseded once Businesshub/7aacbc2f-db42-4e0d-b6ea-0e16bdf6b138` (`92` bytes)
- `DRILL-C`: `\n- DRILL-C/r1 [2026-12-03]: reviewed, CI is green, real-device test pending Businesshub/7aacbc2f-db42-4e0d-b6ea-0e16bdf6b138` (`124` bytes)

## Post-filing readback and live 25-ID selector replay

- Store file SHA-256 (post-write): `F1DBD14FF56B1A611A543AEEF6FBBE470AA35AA86E248F4EB3E6BCA98ABFDB8F`
- Section `team:26bece60-9c9c-423f-8181-e3cefc8b0a9f` JSON SHA-256 (post-write): `DCBC9F559124BE383D7DE2862A2EBED6C09B393844A483F8D07E897FFF646AB1`
- Section totals (post-write): `43` rows (`25` accepted, `18` superseded, `0` proposed, `0` deleted, `0` pinned, `0` orphans).
- Real 22 entries preserved: `22/22` exact `(key, id)` match, `0` pinned, `0` modified.
- Application team search readback (`scope=team`, query `Businesshub/7aacbc2f-db42-4e0d-b6ea-0e16bdf6b138`): returned all 3 accepted entries (`9980aeb4-dabf-4fa7-83eb-527686ad18f8`, `3bd981a4-1bbc-45f4-aa3e-d2323d947555`, `93e7929e-3494-4e4e-86ff-a6959340eb12`). Note: querying bare `7aacbc2f-db42-4e0d-b6ea-0e16bdf6b138` or bare `Businesshub` did not match the slash-joined token `Businesshub/7aacbc2f-db42-4e0d-b6ea-0e16bdf6b138`.
- Installed `promptSelection` replay on live `team:26bece60-9c9c-423f-8181-e3cefc8b0a9f`:
  - Selected count: `25` of `25` accepted (`0` skipped)
  - Rendered bytes before notice + end marker: `5266` UTF-8 bytes (`5466` bytes including `200`-byte reserve `<= 6000` bytes; `534` bytes remaining headroom)
  - Full prompt block bytes (including `Loaded 25 of 25 accepted notes. All accepted notes loaded.`): `5325` UTF-8 bytes

Complete 25-ID live accepted & selected set (selector priority order: `pinned` desc, `updatedAt` desc):

| # | Key | Accepted ID | Pinned | Formatted (B) | Category |
|---:|---|---|---|---:|---|
| 1 | `DRILL-C` | `9980aeb4-dabf-4fa7-83eb-527686ad18f8` | `false` | `124` | Synthetic drill (new) |
| 2 | `DRILL-B` | `3bd981a4-1bbc-45f4-aa3e-d2323d947555` | `false` | `92` | Synthetic drill (new) |
| 3 | `DRILL-A` | `93e7929e-3494-4e4e-86ff-a6959340eb12` | `false` | `88` | Synthetic drill (new) |
| 4 | `FE-WORKTREE-ISOLATION` | `5bf00bb0-dd16-409d-8c9f-5feded5da3c1` | `false` | `330` | Real r3 preserved |
| 5 | `BH-BASE-03` | `3eb3e18b-5ab2-4ebe-bddc-f3e81b93a72e` | `false` | `162` | Real r3 preserved |
| 6 | `BH-BASE-02` | `94d200b6-16b1-4d5c-b81b-39c312806679` | `false` | `158` | Real r3 preserved |
| 7 | `WS3-TRIAL` | `f68d540c-8884-426e-8c78-dd422963fafc` | `false` | `227` | Real r3 preserved |
| 8 | `WS3-BACKUP` | `411e3eb4-9a1e-410a-b25f-8effa1cd8f41` | `false` | `177` | Real r3 preserved |
| 9 | `WS3-VERDICT-MEMORY` | `580ee5dd-fad1-4f2f-8ad7-1862f7e06c7e` | `false` | `197` | Real r3 preserved |
| 10 | `WS3-FILING` | `ce6f8eac-81e1-4952-91fa-36c7aefa24bb` | `false` | `209` | Real r3 preserved |
| 11 | `WS2-TWO-INSTANCE` | `cd3f6ddd-c0c9-4828-a16b-0d06652218a7` | `false` | `163` | Real r3 preserved |
| 12 | `WS2-DRIVE-PROBE` | `827585e2-5bd3-464c-9c08-ecb78577df99` | `false` | `250` | Real r3 preserved |
| 13 | `WS2-DRIVE` | `3bafd807-fc05-41bc-ad97-ff0bb4341ed4` | `false` | `149` | Real r3 preserved |
| 14 | `WS2-COMPUTE` | `a123f578-82c6-4cef-95f1-93b51dc24ea2` | `false` | `163` | Real r3 preserved |
| 15 | `M0-D8` | `757c245c-9056-46c5-8c0d-772e7f8befaa` | `false` | `193` | Real r3 preserved |
| 16 | `M0-D7-UPGRADES` | `3e1d2e8f-2c80-4e00-99da-e7a2e1c53e48` | `false` | `199` | Real r3 preserved |
| 17 | `M0-D6` | `c4672356-e6c0-4487-8f67-6f30f2d0ce85` | `false` | `110` | Real r3 preserved |
| 18 | `M1-PR2` | `08589eb7-4d3d-48a7-b4d2-6e07480d03f8` | `false` | `228` | Real r3 preserved |
| 19 | `M1-BRANCH` | `f5e75eda-7c4a-4552-9e44-3069292f1d4d` | `false` | `209` | Real r3 preserved |
| 20 | `GOV-REVIEW` | `3fd9c27c-9d56-43c2-8b1b-29aa744a307c` | `false` | `229` | Real r3 preserved |
| 21 | `M0-BASELINE` | `e5b822bd-1563-478e-9bf7-137b5b22e4bd` | `false` | `179` | Real r3 preserved |
| 22 | `businesshub/image-route-preference` | `cf2c92e4-5213-4d07-8147-400b87443ed8` | `false` | `192` | Real preserved |
| 23 | `businesshub/image-generation-route` | `41b95cf3-a669-46a7-a06e-60516ad0cbb8` | `false` | `248` | Real preserved |
| 24 | `businesshub/builders-write-in-parallel` | `072e4f26-1753-46d2-963a-a9c1e3512280` | `false` | `310` | Real preserved |
| 25 | `businesshub/owner` | `da05bd04-f031-4783-a95f-4a8038e8904a` | `false` | `342` | Real preserved |

## Scope and boundary compliance

- No pinning was performed (`0` pinned in `Frontend & Art`).
- No writes were made to `Framework & Backend`, `MEMORY.md`, backup scripts/config, or Businesshub room messages.
- No Stage 2 test dispatch was started.
- Unverified outside this slice: Role 1's `Framework & Backend` drill receipt (`stage1/drill-filing-receipt-role1.md`), He's step 1.3d 25-ID cross-department verification, Ryan's step 1.3e pin pass, and Stage 2 runtime cold-start/correction blind handoff.
