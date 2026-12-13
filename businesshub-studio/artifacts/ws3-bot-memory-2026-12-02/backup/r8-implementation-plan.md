# WS3 r8 §3 synthetic implementation plan

## Scope and release order

This plan covers implementation and synthetic verification under §(4), cutover precondition (3). The source of truth is the project copy of `artifacts/ws3-bot-memory-2026-12-02/backup/design-r8-amendment-drift-converged.md`, with raw SHA-256 `FFB17EAE151ADE2EC23699995EC3927FBE728D6BCEAC74C4433623EA94253FB0`. Use §(4) lines 220–229 in order, then the complete §(5) matrix. The four accepted changes at §(6) lines 264–271 define the scope, including the existing manual live-restore safeguards.

He releases the first implementation slice after reading this plan. Backend Lead delivers each slice on its own branch and PR with the base, head, allowed files, check commands, exit codes and case results. Sequence shared-script work in order. All execution in this step uses isolated synthetic roots and fixture approvals. Keep the scheduled task and all live entry points held. Any later cutover, approval-folder creation or activation is governed by §(4) and requires He's separate release after same-revision Track A dual approval on the implementation and synthetic checks. PR #34 and main are outside this plan.

## Verified baseline

The root checkout is `D:\work\antigravity`, branch `ws3/slice4b-publication`, HEAD `082cc4a8eefe636033b2875d4efe915f74a458ad`. The §(4) line references are for **that commit plus the four hash-pinned local files** from Backend Lead's S1 parser-fix round 2. See `delivery-s1fix-r2.md` and `live-s1/confirmation-s1fix-r2.md` in the project backup directory.

| File relative to the backup directory | Committed raw blob SHA-256 at HEAD | Reviewed working-file SHA-256 | Unstaged diff |
| --- | --- | --- | --- |
| `WS3-Gates.ps1` | `AC36A543FDEB9343DA088C414D7478A62106CAAF92EBC63B762FD59ABCAD4D49` | `6B63B6630B18787A52A159A3B890107E4A75FCD68ABA339351BA25AB1E1C21F5` | +50/−8. Shared strict decoder retains ordinary empty and `__type` keys with duplicate-key and depth checks. |
| `Backup-BotMemory.ps1` | `44F127B99495DB453570F0F3929560D275A361B021D7551DF2E59A8074F65F4D` | `A3978C525EBBB0FE93EF03C3D71A7F87B39594074B386C7FE0881AFB60AED171` | +4/−3. Team-memory capture and staged verification use the strict decoder. |
| `Restore-Drill.ps1` | `B3EC4F98B8F450B027D856EF95936C4C3594B79DAF0446906DCC1C2912E90BA0` | `F28F700C96E849FE33E525760A144E015969C54B0318EFC27D3836A34C205BB8` | +5/−4. Restore verifies team-memory through the same decoder. |
| `tests/Backup-BotMemory.checks.ps1` | — | `70C9FE4AD4EBEE69BA7B144228C405167DBDFD238F6B68B0625BC81BCBFA5A97` | +15/−0. Adds synthetic capture and restore coverage for the empty-key, large JSON, and failure cases. |

All three HEAD blobs differ from the §(4) pins. All four local files match the dual-reviewed S1 delivery. Preserve the root edits in place and adopt their exact bytes as the reviewed starting point on the isolated implementation line. They are the prior parser fix that §(4) assumes. The planning branch is documentation only and starts at `082cc4a8`.

On He's release, use a clean commit descended from `082cc4a8` with these exact four raw file hashes, if one is supplied. The local ref history checked during preflight showed only the earlier committed script versions. If a matching commit is unavailable, He can release a separate baseline-only import into a dedicated worktree from `082cc4a8` using the four reviewed byte copies. Verify all four file hashes and committed blob hashes on the isolated anchor, preserving line endings. Keep this import distinct from amendment changes and leave the root index and working files untouched. Slice 01 starts from that verified anchor. Each later slice starts from its predecessor's recorded commit, preserving the reviewed ancestry. A missing or mismatched pin blocks the affected slice until the exact bytes are recovered.

## Slice branches and worktrees

Create each worktree when its slice is released. Use `D:\work\antigravity\businesshub-studio\.worktrees\<branch leaf>` and the exact predecessor commit, so no slice uses the root checkout. File paths below are relative to `businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/` in each worktree. Slice tests run the named cases at the changed helper or phase boundary as soon as it exists. Where scripts change a shared contract across rows, test the producer and consumer in their respective slices and run the full cross-script scenario in slice 11. A component pass is evidence for that slice only. The implementation candidate is the stack through slice 11.

### 01 — Gate profile and bounds (§4 line 220)

- Branch `ws3/r8-01-gate-constants`. Worktree leaf `r8-01-gate-constants`.
- Files `WS3-Gates.ps1`, `tests/WS3-Gates.checks.ps1`.
- Add the exact profile and hard constants. Keep the current compiled scope, sole deny assignment, credential scanner and gate timeout.
- Pass `F36` and existing gate cases `F1–F10`. Assert the profile, approval ceiling, five hard policy maxima and four walk bounds against the pinned §(1)/§(4) values used by `F53(b,c)`.

### 02 — Raw approval snapshot (§4 line 221)

- Branch `ws3/r8-02-approval-snapshot`. Worktree leaf `r8-02-approval-snapshot`.
- Files `WS3-Gates.ps1`, `tests/WS3-Gates.checks.ps1`.
- Bound the raw read before parsing. Keep canonical external path and opened-handle checks, the raw SHA-256 pin and fixture-only pin override.
- Pass `F53(b)` approval-reader cases and §(5) Option C group 1. Check exact 1 MiB, 1 MiB + 1, grow-during-read, handle redirection, unreadable/unsafe input and altered bytes under the same pin. Overflow yields invalid authority and emits neither approval text nor digest.

### 03 — Shared policy and bounded reads (§4 line 222)

- Branch `ws3/r8-03-policy-helpers`. Worktree leaf `r8-03-policy-helpers`.
- Files `WS3-Gates.ps1`, `tests/WS3-Gates.checks.ps1`.
- Add the structured bounded-read helper, strict closed-world schema 2 parser, class limits, fixed-scope helper and exact digest/version predicates. Preserve the strict team-memory decoder.
- Pass `F53(b)` policy schema/profile/type/duplicate/canonicalization and limits cases, `F53(c)` bounded-read exact and overflow cases, and `F53(d)` exact revocation helper cases. Exercise the 21 required plus 10 optional directory closure and conforming Note names for `F25`, `F38` and `F44`.

### 04 — Reconciliation and ownership walks (§4 line 223)

- Branch `ws3/r8-04-tree-walks`. Worktree leaf `r8-04-tree-walks`.
- Files `WS3-Gates.ps1`, `tests/WS3-Gates.checks.ps1`.
- Stream and bound payload walks, then return structured reconciliation outcomes from `Test-PublishSet`. Stream structural ownership independently of payload budgets and preserve claim checks. Update helper tests to inspect the new result. Slice 08 switches the backup caller to the structured result.
- Pass `F24`, `F25`, `F44` and helper-level `F53(c)`. Exercise exact-limit ownership with the wrappers, structurally safe over-cap trees, closed failure on reparse, and distinct bounded-cap and in-bound mismatch results.

### 05 — Inventory and receipt fields (§4 line 224)

- Branch `ws3/r8-05-inventory`. Worktree leaf `r8-05-inventory`.
- Files `Backup-BotMemory.ps1`, `tests/Backup-BotMemory.checks.ps1`.
- Initialize the four receipt counters and stream inventory at both R1 and C7 with the specified total-entry, seen-entry, candidate and directory bounds before accumulation. Preserve scan-error and gate-hit routing.
- Pass the R1 inventory cases in `F51` and the matching R1/C7 cases in `F53(c)`. Cover 4,097 candidate files and 8,193 excluded in-scope entries separately. R1 opens zero bodies and does zero backup-data I/O with `logWritten=0`. C7 preserves the capacity receipt through owned cleanup and P3.

### 06 — R2 and child receipt handling (§4 line 225)

- Branch `ws3/r8-06-authority-receipts`. Worktree leaf `r8-06-authority-receipts`.
- Files `Backup-BotMemory.ps1`, `tests/Backup-BotMemory.checks.ps1`, `tests/Option-C-Startup.checks.ps1`.
- Replace tuple authority with schema 2 and check the snapshot and policy before any R2 path gate. Bind every drill call to the R2 digest. Merge invalid authority immediately and once. Leave other receipts for the relevant fatal caller, including expired-version handling. Slice 10 implements the child-side digest parameter and acceptance.
- Pass `F20`, `F22`, `F43`, `F51`, `F53(b)` and Option C group 2 phase cases, using synthetic child receipts until slice 10. Distinguish invalid-authority-before-path-hit, valid-authority path denial and the policy file-count breach. Keep two checked bootstrap code reads, zero backup-data I/O in Phase R and in both dry modes, and exact attribution and single-merge counters.

### 07 — Bounded capture and retry accounting (§4 line 226)

- Branch `ws3/r8-07-capture`. Worktree leaf `r8-07-capture`.
- Files `Backup-BotMemory.ps1`, `tests/Backup-BotMemory.checks.ps1`.
- Bound source, staged and comparison reads. Enforce per-class, cumulative and digest-denial checks at the approved points. Release the in-flight byte allowance on mutation, retry or skip and commit bytes only for accepted captures.
- Pass `F11a/b`, `F37`, `F41`, `F42` and capture cases of `F53(c,d)`, `F54` and `F55`. Include C1, C4 and C5 capacity faults, torn reads, and rejected buffers on the first and later attempts. Denied or oversized buffers incur zero staging writes and zero further retry. Repeat the specified denial and body cap cases in dry run.

### 08 — History, manifest and publication gates (§4 line 227)

- Branch `ws3/r8-08-publication`. Worktree leaf `r8-08-publication`.
- Files `Backup-BotMemory.ps1`, `tests/Backup-BotMemory.checks.ps1`.
- Partition W5 history, emit the exact 17-field schema 4 manifest, bound W7/W8 reads and W9 pre-commit re-read, and switch W8 to structured reconciliation. At W9 reject all flagged child faults before the missing-only predicate, preserving the original counters and cleanup.
- Pass publication cases of `F26`, `F27`, `F29–F31`, `F45`, `F46`, `F52`, `F54`, `F55` and `F53(b,c)`. Cover held and cached invalid history, local overrun `(8,0)` versus in-bound mismatch `(9,0)`, and W9 child authority/composite capacity `(9,0)` with zero second drill calls. Check the owned cleanup, no new version, exact stdout/P3 counters and R2 digest.

### 09 — Retention, holds and partial prune (§4 line 228)

- Branch `ws3/r8-09-retention`. Worktree leaf `r8-09-retention`.
- Files `Backup-BotMemory.ps1`, `tests/Backup-BotMemory.checks.ps1`.
- Preserve the preexisting publication value on both W10 and unchanged W6 paths. Hold versions out of all prune sets. Resolve cached and fresh child faults before last-copy checks. Preserve zero-prune and intact trees on pre-prune exits. Keep ordered deletion and attributed log appends with actual counts on partial failure.
- Pass `F46`, `F49a–c`, `F50`, `F52`, `F54` and `F53(b,c)` P2 cases on both publication paths. Verify cached expired W5 faults merge once with zero revalidation and that non-expired invalid history does not pollute the receipt. In `F53(c)(i)`, candidate 2 deletion failure leaves `pruned=1`. In `F53(c)(ii)`, start with exactly three unheld overdue candidates. After candidate 2's deletion and failed append, require `exit=1`, original `published`, `pruned=2` and `overdue=1` in stdout and successful P3. Only candidate 1 has a per-version log line. Candidate 3 remains intact. Also verify stdout accounting when the independent P3 append fails.

### 10 — Restore authority, format and bounded verification (§4 line 229)

- Branch `ws3/r8-10-restore`. Worktree leaf `r8-10-restore`.
- Files `Restore-Drill.ps1`, `tests/Restore-Drill.checks.ps1`.
- Bind V2 to the parent digest when applicable and reject held primary and explicit fallbacks before payload access. Verify schema 4, pending provenance, bounded roots and trees, and composite caps before validating or creating scratch. Preserve the reviewed team-memory parser and verified-buffer writes. Keep Phase W cleanup and claim balancing independent of the payload budget.
- Pass `F14–F18`, `F24`, `F25`, `F27`, `F28`, `F40`, `F50`, `F54`, `F55`, Option C group 3 and `F53(b,c,d)` restore cases. Check exact stdout and parent binding in each mode, held unused fallback, retained prior-pin provenance versus pending pin mismatch, 16/17-entry root bounds and in-bound wrong shapes. Require zero prewrite claim/target entries and balanced cleanup after Phase W capacity failure.

### 11 — Full synthetic F-check matrix (§5 lines 243–256)

- Branch `ws3/r8-11-f-checks`. Worktree leaf `r8-11-f-checks`.
- Files `tests/WS3-Gates.checks.ps1`, `tests/Backup-BotMemory.checks.ps1`, `tests/Restore-Drill.checks.ps1`, `tests/Option-C-Startup.checks.ps1`, `tests/Lease-Boundary.checks.ps1`.
- Complete schema 2 fixture pinning and schema 4 expectations. Use fresh Windows PowerShell 5.1 `powershell.exe -NoProfile -NonInteractive -File <suite>` processes with fixture-only roots. Record every F-check ID, subcase, exit, counter, tree and log assertion. Include all four carried-forward Option C groups. The deliberate data-path metadata probe in group 2 must fail its fixture, and the clean controls must pass. Exercise F39 command and registration evidence through the isolation fixture, preserving its approved time-boundary and process/lease attribution. Exercise hold, rotation and rollback outcomes with synthetic evidence only.
- Pass **F1–F55**, including full `F11a/b`, `F49a–c`, `F53(a–d)`, and `F55(a–h)`. Cover positive drift under one pin, exact policy limits and +1, growth during read, authority precedence and parent binding, ownership cleanup, both publication branches, and all four held entry points for every §(5) rollback/resume failure. Keep the unchanged gate, structural, reconciliation and attribution results. Capture suite exit codes, assertion counts, PowerShell parse results, `git diff --check`, candidate commit and script SHA-256s.

Send the final candidate to Role 1 first, then Role 2, then back to Role 1 for confirmation. Both reviewers must approve the same revision in the same round. He owns the next cutover decision under §(4), including the live read-only probe, common hold and four-artifact read-back.
