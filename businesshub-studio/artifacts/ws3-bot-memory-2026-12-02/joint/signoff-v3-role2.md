APPROVED

# WS3 Stage 1 - Role 2 sign-off on register r3 and plan v3 (ruling H-14, same round)

- Reviewer: Framework Builder & Reviewer (Role 2). Date: 2026-12-03, Jakarta time.
- Track A, same-round dual sign-off. Role 1 reviews the same two hashes in parallel. This file is Role 2's side only.
- Covers, and only covers, these exact bytes:
  - Register r3: `artifacts/ws3-bot-memory-2026-12-02/stage1/filing-list-reconciled-r3.md`, SHA-256 `BEB88B908486A8498435B7EAD0339A0CA35F0F6C6FFBB6B5D7E9C69BD4919C2C`, 56,351 B.
  - Plan v3: `artifacts/ws3-bot-memory-2026-12-02/joint/plan.md`, SHA-256 `DA6EC33D1ECF32A25810917F334CC7EA4171717DBE32164D587C834FC04C3E80`, 26,600 B (with `changelog-v3.md` `9CC62E6ACCDD21B9FDDA0819DD45C2EEA68F7B0BDEB030DE67D4A018EEE2451F`).
- Signed source compared against: r2 `DEBF0604A521788914397765B678544189DACE53DDB21553A76B3BD25F7403E0` (unchanged).
- Any byte change to r3 or plan.md voids this sign-off.

## Conclusion

- APPROVED for both r3 BEB88B90...9C2C and plan v3 DA6EC33D...3E80. No remediation items.

## Review basis

Independent Node check (Role 2's own script, outside the project, read-only), run 2026-12-03 on this host. Hashes of r3 and plan.md were recomputed before and after the run and before writing this file: unchanged.

1. Anchors resolve one-to-one, with full metadata.
   - The r3 JSONL holds exactly 21 anchor tokens, 21 unique, and no other anchor token appears in the file.
   - Each of the 21 anchors (`05` `06` `07` `08` `11` `13` `17` `20` `21` `26` `36` `37` `38` `39` `40` `41` `42` `43` `44` `45` `49`) matches exactly one row of the "Anchor resolver" table (49 rows, one per r2 ordinal).
   - That row carries the stable key and all five r2 metadata cells verbatim: revision, state, owner, receipt (the full r2 table receipt cell, including quoted first lines and file hashes) and replaces.
   - The r2 trailer fields revision, state, owner and replaces appear verbatim in the resolver row.
   - The trailer's primary receipt is carried by its message ID or by its artifact path and SHA-256. The trailer wrote these as `Businesshub/<id>` or `path@HASH`; the resolver writes them as `` Businesshub `<id>` `` or `` `path` SHA-256 `HASH` ``. This is a format difference only, and the full receipt is a superset of the primary receipt.
2. Only the trailers changed.
   - All 49 rows keep r2's source ID, key and order.
   - Each of the 21 shortened PINs has a name byte-identical to r2. Its detail equals the r2 detail up to the first newline, byte for byte, then ` [WS3-r3#NN]` and nothing else, with no newline.
   - The 4 `businesshub/` rows and the 24 LIST rows have name and detail byte-identical to r2, with no anchor.
   - The register table's metadata cells (columns 1-8) are identical to r2 for all 49 rows. Only "Stored bytes" changed, and it equals the recomputed UTF-8 bytes of r3 name plus detail on every row.
   - r3 has one exact text per key, so every department copy filed from it carries the same bytes.
3. Per-department keys, bytes and the store's admit test.
   - Framework & Backend: 22 PIN keys, the same set as r2 and as `filing-receipt-role1.md`. Name plus detail: r2 5,752 B, r3 3,920 B.
   - Frontend & Art: 22 PIN keys, the same set as r2 and as `filing-receipt-role2.md`. Name plus detail: r2 5,833 B, r3 4,228 B.
   - Admit test: the installed `TeamMemory.promptSelection` (index.js `3648FD48...AEC5`, `TEAM_MEMORY_PROMPT_MAX_BYTES` = 6000) admits a line only if bytes(header + admitted lines + candidate line + end marker) + 200 <= 6,000. The "Loaded N of M" line is outside the test. This is the rule in He's brief.
   - Margin = 6,000 - 200 - bytes(block without the Loaded line). The 3 drill fixtures format to exactly 88 / 92 / 124 B (304 B) in every case.

| Department | Label | 22 real: admitted / margin | + 3 drills: admitted / margin | Role 1 reported |
|---|---|---|---|---|
| Frontend & Art | `businesshub-studio Frontend & Art` (confirmed label) | 22 / 838 | 25 / 534 | 838 / 534 |
| Frontend & Art | label + 5 B | 22 / 833 | 25 / 529 | - |
| Frontend & Art | label + 10 B | 22 / 828 | 25 / 524 | - |
| Framework & Backend | `businesshub-studio Framework & Backend` | 22 / 1,141 | 25 / 837 | 1,141 / 837 |
| Framework & Backend | label + 5 B (Role 1's worst case) | 22 / 1,136 | 25 / 832 | - |
| Framework & Backend | label + 10 B | 22 / 1,131 | 25 / 827 | - |

   - The named-label margins equal Role 1's figures exactly. All 22 are admitted in every case, and the drills fit with 524 B or more to spare.
4. Anchor format matches plan v3 line 40 exactly.
   - Every shortened detail ends with the regex ` \[WS3-r3#(0[1-9]|[1-4]\d)\]$`: a leading space, two digits, one-based.
   - NN equals the row's ordinal in signed r2 (for example `M0-BASELINE` is r2 row 5, `#05`).
   - Plan line 40 contains, verbatim, "the trailer `` ` [WS3-r3#NN]` `` at the end of an entry's detail, where `NN` is the two-digit, one-based ordinal of the row in signed register r2 (`01` to `49`)" and the one-to-one disagreement rule. Step 1.3a's re-file text ("the signed r2 prose up to the first newline, then ` [WS3-r3#NN]`") matches the r3 details exactly.
5. File hygiene: r3 is LF, no BOM, 0 CJK characters.

## Plan v3 re-confirmation

- Plan v3 at DA6EC33D...3E80 is Role 2's compilation and is re-confirmed as the plan signed with r3. Its anchor definition (line 40), steps 1.3a to 1.3f, gate 2b and the drill withdrawal agree with r3's procedure paragraph and resolver.

## Notes (non-blocking, no action required for this sign-off)

- The +5 B and +10 B labels are test stand-ins for a longer label. Role 1's live step 1.3a captures the actual label first, as plan step 1.3a requires.
- Nothing was filed, pinned, edited or withdrawn in team memory. No file other than this one was written in the project.

## Remediation items

- None.
