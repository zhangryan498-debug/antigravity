APPROVED

# WS3 Stage 1 reconciled filing list r2 | Role 1 sign-off

Role 1 approves the 49 decisions in `filing-list-reconciled-r2.md` for step 1.2 on this revision. On 2 December 2026, I recomputed SHA-256 with `Get-FileHash -Algorithm SHA256` over the 40,778-byte file. It matches the round pin:

`DEBF0604A521788914397765B678544189DACE53DDB21553A76B3BD25F7403E0`

## Storage and mapping checks

| Department | PIN entries | Recomputed UTF-8 bytes | Reported bytes | Limit |
| --- | ---: | ---: | ---: | ---: |
| Framework & Backend | 22 | 5,752 | 5,752 | 6,000 |
| Frontend & Art | 22 | 5,833 | 5,833 | 6,000 |

I decoded all 49 JSON records and measured each name plus its detail, including any newline in the detail. All 49 stored-byte values match the register. All 49 details fit the 600-character limit. The longest is WS1-VISUAL-REVIEW at 597 characters.

I compared the mapping with both cited source lists. All 43 Role 1 IDs and 30 Role 2 IDs appear exactly once. All 73 destinations exist. FE-WORKTREE-ISOLATION is the additional decision introduced by cross-review. I found 49 distinct decision IDs, 49 distinct native keys, zero excluded source IDs, zero CJK characters and zero drill entries.

## Receipt checks

I recomputed all 15 distinct file hashes in the decision rows and the four cited input hashes. All matched. I opened all nine distinct Businesshub messages and matched each first body line to the quoted receipt.

| Decision | Receipt and result |
| --- | --- |
| M1-C1 | PASS. The worker1 PostgreSQL report matches `A0E8F29BF888E0388AA16A000D8C8FD5CC88CF90A78B72E453DCDA866F3778D4`. Line 5 records the technical pass. Line 175 leaves the report for both reviewers. C1 remains open for that review. |
| CONTRACT-U01-APPROVAL | PASS. The U-A1 fixture verdict matches `D77AEC2FC0085ECDE1F9C942EDEF038A0714C61A40FD00A7C4DF75F272719042`. Line 18 gives 409 for a stale revision. Line 25 gives the strict `expectedRevision` request body. |
| CONTRACT-U02 | PASS. Line 20 of that same verified fixture verdict gives `MEMBER_PASSWORD_REQUIRED` for a missing password. |
| FE-WORKTREE-ISOLATION | PASS. Businesshub message `b7d44c1f-a2c1-4902-a7ad-ab85b1e3d87a` matches the full quoted first line and names both frontend roles. The entry is PIN for Frontend & Art only. |
| M0-D1 through M0-D8 | PASS. Message `0f2b43aa-d86e-4647-8b3b-b7113640d986` matches the quoted M0 closure line and records Ryan's answers. |
| WS1-VISUAL-REVIEW | PASS. Both round-4 files read `APPROVED` on line 1. Role 1 SHA-256 is `D38545A56411052BB6C1C175063158727550FBE4EF441FCE4861E01859487585`. Role 2 SHA-256 is `8E6725F9A151087EBF1AFF608ADB10710F8605F5A61A3E4BCB9EA81BA9FD462B`. Both baseline file hashes match. H-9 governs the current LIST entry for Frontend & Art. Implementation awaits a Role 2 branch-and-PR dispatch. |

The four existing Businesshub records retain He's source IDs, keys, revision 1 and accepted state. The Builders' parallel-writing rule binds both departments. Both Flow entries bind Frontend & Art. H-1 through H-9 are accounted for.

Remediation items: none. No entries were filed during this review.
