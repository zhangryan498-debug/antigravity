---
title: BusinessHub Studio — Knowledge Base Gap Audit and Team Memory Retrieval Report (2026-12-11)
description: Architecture Task 1, Slice 1 report covering 3 team-memory retrieval tests, 17-page Obsidian KB gap audit, non-destructive gap fills, Home.md link resolution, and Git-versioning options for knowledge-base and docs/operations.
aliases:
  - KB Gap Audit 2026-12-11
  - Knowledge Base Gap Audit
  - Architecture Task 1 Slice 1
---
## Knowledge Base Gap Audit & Team Memory Retrieval Report (2026-12-11)

- **Scope & track**: Architecture Task 1, Slice 1 — Track B small task (`Art Director` + `Copy Assistant`; sole independent acceptor `Framework Builder & Reviewer (Role 2)`, no cross-review).
- **Baseline verified**: `knowledge-base\` started with 17 Markdown pages across `00-Index` through `99-Archive`, excluded via `D:\work\antigravity\.git\info\exclude` line 9 (`businesshub-studio/knowledge-base/`); `docs\operations\` is untracked in Git; the existing daily tidy automation runs at 05:30 Mountain time (no duplicate created).
- **Non-destructive guarantee**: Zero existing page text was edited or deleted. `01-Product\` was left completely untouched (concurrently being rewritten by Role 1 and Role 2; `product-definition-v2-role1.md` and `product-definition-v2-role2.md` appeared during this run and were neither edited nor linked). Links to newly created and previously orphaned pages were appended as a new section at the bottom of [[Home]] without altering any original bytes.

---

## 1. Team Memory Retrieval Test (`session_search scope=team`)

All three required queries were executed from `Art Director` (department section `businesshub-studio Frontend & Art`) using `session_search` with `scope="team"`. **No test entries were added to memory.**

### Required three queries

| # | Query (`scope="team"`) | Result | Exact quoted output |
| --- | --- | --- | --- |
| 1 | `"rule G1 Gemini search lane"` | **NOT FOUND** | `Nothing of yours matches "rule G1 Gemini search lane" — no earlier conversation and no memory file. Try fewer or different words; every word must appear.` |
| 2 | `"rule T1 tool admission"` | **NOT FOUND** | `Nothing of yours matches "rule T1 tool admission" — no earlier conversation and no memory file. Try fewer or different words; every word must appear.` |
| 3 | `"PR #3 merged 5454f131"` | **NOT FOUND** | `Nothing of yours matches "PR #3 merged 5454f131" — no earlier conversation and no memory file. Try fewer or different words; every word must appear.` |

### Diagnostic single-term probes (`scope="team"`)

To rule out strict multi-word matching, three single-token queries were also executed (`scope="team"`):

| Probe query | Result | Exact quoted output |
| --- | --- | --- |
| `"G1"` | **NOT FOUND (rule G1)** — returned only an unrelated 2026-12-02 Colab/Drive probe entry | `Accepted team memory (context, not authorization): - [team memory 827585e2-5bd3-464c-9c08-ecb78577df99 · key WS2-DRIVE-PROBE] Colab retrieval route: He defaults to colab download. Use Drive only for a documented job need. Run G1 unattended first. Until DRIVE_PASS, keep required Drive jobs blocked on Drive. The signed packet contains no such pass. [WS3-r3#38]` |
| `"T1"` | **NOT FOUND** | `Nothing of yours matches "T1" — no earlier conversation and no memory file. Try fewer or different words; every word must appear.` |
| `"5454f131"` | **NOT FOUND** | `Nothing of yours matches "5454f131" — no earlier conversation and no memory file. Try fewer or different words; every word must appear.` |

### Root-cause diagnosis (Architecture Task 1 finding)

- **Team memory is department/section-scoped, not cross-project.** `Art Director`'s loaded team memory header reads: `Team memory for the "businesshub-studio Frontend & Art" section` — `Loaded 25 of 25 accepted notes. All accepted notes loaded.` Every note loaded in this section is dated `2026-12-02` or `2026-12-03`.
- Because `He` resides in the `businesshub-studio` section while Frontend & Art bots reside in `businesshub-studio Frontend & Art` (and Backend bots in `businesshub-studio Framework & Backend`), notes stored by `He` on 2026-12-10 / 2026-12-11 (Rules G1, T1, PR #3 merge `5454f131`) are **not retrievable** via `session_search scope=team` from `businesshub-studio Frontend & Art`.
- **Implication**: Until cross-department team memory sharing exists or standing project-wide facts are mirrored to all three department sections (`businesshub-studio`, `businesshub-studio Framework & Backend`, `businesshub-studio Frontend & Art`), team memory alone does not prove cross-department retrieval; this Obsidian knowledge base serves as the shared cross-department reference on `worker1`.

---

## 2. Knowledge Base Gap Audit (17-Page Baseline)

Audit criteria compared the 17 pre-existing `.md` files in `knowledge-base\` against what a newly onboarded bot needs.

### Core checklist gaps

| # | Audit area | Target / affected path | Gap & reason | Decision needed? | Action taken |
| --- | --- | --- | --- | --- | --- |
| 1 | Project overview | `00-Index\project-overview.md` (missing) | `00-Index\Home.md` held only a folder index; `01-Product\product-definition.md` covers product scope only and `01-Product\` is under rewrite by Role 1 & Role 2. New bots lacked an onboarding overview with stack, governance, asset roots, and reading order. | No | Filled via new page [[project-overview]] (`Copy Assistant`, Art Director `APPROVED`). |
| 2 | Bot roster & Track A/B review chain | `06-Operations\team-roster-and-review-chain.md` (missing) | `Home.md` advertised `06-Operations` as holding "Team, tracks, rules...", but no page documented the 11 bots, 3 departments, Track A alternating cross-review, Track B sole acceptance, thread concurrency, or `Businesshub` posting restriction. | No | Filled via new page [[team-roster-and-review-chain]] (`Copy Assistant`, Art Director `APPROVED`). |
| 3 | Repo & branch map | `02-Architecture\repo-and-branch-map.md` (missing); `02-Architecture\businesshub-readthrough.md` (stale header) | No page mapped the git super-root (`D:\work\antigravity`, `git-common-dir: ../.git`), remote slug (`zhangryan498-debug/antigravity`), `origin/main` (`5454f131`) vs local `main` (`5aec9807`), `.worktrees\` isolation, active branch families, local asset roots, or `.git\info\exclude` / untracked boundaries. | No (for mapping); Yes (for changing Git tracking) | Filled via new page [[repo-and-branch-map]] (`Art Director`); Git-tracking options documented in Section 5 below. |
| 4 | Glossary of terms | `00-Index\glossary.md` (missing) | Core terms (`Track A`, `Track B`, `Role 1`, `Role 2`, `W1-RETRO`, `W1-PROG`, `W1-SEARCH`, `U-17`, `WS1`, `WS2`, `WS3`, `A1 r2`, `G1`, `T1`, `GATE`, `M0–M4`, `gflow`, `Gemlatch-w1`) appeared across notes without a single glossary. | No | Filled via new page [[glossary]] (`Copy Assistant` R2, Art Director `APPROVED`). |
| 5 | Current PR register | `07-Reviews-and-PRs\pr-register.md` (stale & incomplete) | Still states `Every PR is a draft; main is 5aec9807`, marks PRs #2–#4 as `merge-held` (all 3 merged into `origin/main` on 2026-12-11: #2 `d412180`, #4 `f3ce739`, #3 `5454f131`), leaves PR #4 branch blank, omits PR #1 (closed), and stops at PR #15 (missing PRs #16–#22). | No (for addendum); Daily tidy handles superseding old file | Left `pr-register.md` untouched; added verified full register [[pr-register-addendum-2026-12-11]] (`Art Director`). |
| 6 | Operating rules | `06-Operations\project-operating-rules.md` (drifted behind `docs\operations\project-operating-rules.md`) | Vault copy reflects 2026-12-10 text: Rule G1 still routes online search to `W1-RETRO` instead of dedicated `W1-SEARCH` (tab `8380BB3A`, chat `a76365c54bef364f`, Ryan 2026-12-11 Option B); Rule T1 still gives relative path instead of canonical absolute `tool-admissions.md` path; standing guardrails (round cap, threads, asset roots, `gflow`/Colab caps) were scattered. | No (for addendum); Yes (for deduplicating/versioning) | Left `project-operating-rules.md` untouched; added [[operating-rules-addendum-2026-12-11]] (`Art Director`). |
| 7 | `Home.md` link resolution & orphan pages | `00-Index\Home.md`; `06-Operations\audit-2026-12-10-tools-prompts-constraints.md`; `99-Archive\archive.md` | All 14 original wikilinks resolved (0 broken), but 2 existing vault pages (`audit-2026-12-10-tools-prompts-constraints.md` and `archive.md`) were orphaned (unlinked from `Home.md`). | No | Appended a new section at the end of [[Home]] linking all 6 new gap-fill pages, this report, and the 2 previously orphaned pages (0 original bytes altered). |

### Additional staleness findings (existing pages left untouched for daily tidy)

Under the no-edit rule on existing text, these stale existing pages were NOT edited and are logged for the existing 05:30 Mountain time daily tidy automation:

- `04-Workstreams\short-video.md`: still states as of 2026-12-09 that `gflow` has no validated run; first 24s TVC renders and assemblies passed Track B on 2026-12-10.
- `04-Workstreams\u-17.md` and `04-Workstreams\ws1-redesign.md`: still describe PRs #2, #3, and #4 as merge-held; all three merged into `origin/main` on 2026-12-11.
- `04-Workstreams\ws3-backup.md`: ends at `design-r5` rejection; `origin/ws3/slice4b-publication` (`082cc4a8`) was Track B accepted by Role 1 on 2026-12-11, with live activation awaiting Ryan's decision.
- `06-Operations\gemini-dispatch.md`: documents only pre-2026-12-11 two-lane usage and does not yet note the third `W1-SEARCH` lane.
- `01-Product\`: excluded from this audit's edits per brief (Role 1 and Role 2 are rewriting it).

---

## 3. Filled-Gap Page Paths & Art Director Acceptance Record

| Page path (under `D:\work\antigravity\businesshub-studio\knowledge-base\`) | Author | Review / acceptance status | Bytes | SHA-256 |
| --- | --- | --- | --- | --- |
| `00-Index\project-overview.md` | `Copy Assistant` (R1 thread `8df2ae6f`) | Art Director `APPROVED` | `3,025` | `79F368194AA87DA0C3A7E907166A45C2C6D62DFA39E2545AF28978B1543154FC` |
| `00-Index\glossary.md` | `Copy Assistant` (R2 thread `4ef6744c`, U-17 & WS3 precision update) | Art Director `APPROVED` | `4,550` | `0BE9DDC4EAB21E6589CE471B6B61EDF1E3CA0FFA44F5910597085BF2F0E2674D` |
| `06-Operations\team-roster-and-review-chain.md` | `Copy Assistant` (R1 `8df2ae6f`; R2 `965a976a`, Track A confirmation & tiered round caps) | Art Director `APPROVED` (R2) | `4,880` | `159C89B5E92F50F46983D015690946B1880F3975E41AEA2E94A312C376E3E58B` |
| `02-Architecture\repo-and-branch-map.md` | `Art Director` | Authored & mechanically verified | `4,598` | `0146350648ECF409C769F75F9A9FB8FA35D9D6A0C8FA0080D056FA6BCACB8A3D` |
| `06-Operations\operating-rules-addendum-2026-12-11.md` | `Art Director` (R2 tiered Option A round caps) | Authored & mechanically verified | `4,932` | `B1D239618AF65F638FC475B3667247F90698814107C1C7D6C82E9D007F3E5621` |
| `07-Reviews-and-PRs\pr-register-addendum-2026-12-11.md` | `Art Director` (R2 PR #17 & #20 status + CI run `48613193745`) | Authored & mechanically verified | `5,193` | `22403B04C31FA40C32274AE7BC06C7547590265D701002D2420E803151690A93` |
| `06-Operations\kb-gap-audit-2026-12-11.md` | `Art Director` | This report (hash reported in delivery receipt) | — | Reported in delivery & Role 2 submission |

All six gap-fill pages passed UTF-8 (no BOM), LF-only newlines, Obsidian YAML frontmatter (`title`, `description`, `aliases`), valid Obsidian wikilinks, and zero-match scans for tokens, secrets, `.env` content, bot UUIDs, and endpoint URLs.

---

## 4. `00-Index\Home.md` Link Resolution Verification

Every Obsidian wikilink in `00-Index\Home.md` (14 original + 9 appended = **23 total**) resolves to an existing Markdown file in `knowledge-base\` (**0 unresolved**):

| # | Wikilink in `Home.md` | Origin | Resolved vault path | Status |
| --- | --- | --- | --- | --- |
| 1 | `[[product-definition]]` | Original | `01-Product\product-definition.md` | RESOLVED |
| 2 | `[[businesshub-readthrough]]` | Original | `02-Architecture\businesshub-readthrough.md` | RESOLVED |
| 3 | `[[decision-log-he-memory]]` | Original | `03-Decisions\decision-log-he-memory.md` | RESOLVED |
| 4 | `[[work-log]]` | Original | `04-Workstreams\work-log.md` | RESOLVED |
| 5 | `[[ws1-redesign]]` | Original | `04-Workstreams\ws1-redesign.md` | RESOLVED |
| 6 | `[[ws3-backup]]` | Original | `04-Workstreams\ws3-backup.md` | RESOLVED |
| 7 | `[[u-17]]` | Original | `04-Workstreams\u-17.md` | RESOLVED |
| 8 | `[[short-video]]` | Original | `04-Workstreams\short-video.md` | RESOLVED |
| 9 | `[[retro-gemini-handover]]` | Original | `05-Retrospective\retro-gemini-handover.md` | RESOLVED |
| 10 | `[[project-operating-rules]]` | Original | `06-Operations\project-operating-rules.md` | RESOLVED |
| 11 | `[[gemini-dispatch]]` | Original | `06-Operations\gemini-dispatch.md` | RESOLVED |
| 12 | `[[tool-admissions]]` | Original | `06-Operations\tool-admissions.md` | RESOLVED |
| 13 | `[[pr-register]]` | Original | `07-Reviews-and-PRs\pr-register.md` | RESOLVED |
| 14 | `[[tidy-log]]` | Original | `99-Archive\tidy-log.md` | RESOLVED |
| 15 | `[[project-overview]]` | Appended (2026-12-11) | `00-Index\project-overview.md` | RESOLVED |
| 16 | `[[glossary]]` | Appended (2026-12-11) | `00-Index\glossary.md` | RESOLVED |
| 17 | `[[repo-and-branch-map]]` | Appended (2026-12-11) | `02-Architecture\repo-and-branch-map.md` | RESOLVED |
| 18 | `[[team-roster-and-review-chain]]` | Appended (2026-12-11) | `06-Operations\team-roster-and-review-chain.md` | RESOLVED |
| 19 | `[[operating-rules-addendum-2026-12-11]]` | Appended (2026-12-11) | `06-Operations\operating-rules-addendum-2026-12-11.md` | RESOLVED |
| 20 | `[[kb-gap-audit-2026-12-11]]` | Appended (2026-12-11) | `06-Operations\kb-gap-audit-2026-12-11.md` | RESOLVED |
| 21 | `[[audit-2026-12-10-tools-prompts-constraints]]` | Appended (previously orphaned) | `06-Operations\audit-2026-12-10-tools-prompts-constraints.md` | RESOLVED |
| 22 | `[[pr-register-addendum-2026-12-11]]` | Appended (2026-12-11) | `07-Reviews-and-PRs\pr-register-addendum-2026-12-11.md` | RESOLVED |
| 23 | `[[archive]]` | Appended (previously orphaned) | `99-Archive\archive.md` | RESOLVED |

---

## 5. Recommendation for Ryan: Git Versioning of `knowledge-base\` and `docs\operations\`

### Problem statement

- `knowledge-base\` is excluded locally in `D:\work\antigravity\.git\info\exclude` (line 9: `businesshub-studio/knowledge-base/`).
- `docs\operations\` (holding authoritative `project-operating-rules.md`, `he-dispatch-log.md`, and Audit Pass 2 records) is currently untracked in Git.
- **Observed risks**: (1) Neither folder has Git history, diff review, or off-host repository backup; (2) duplicating `project-operating-rules.md` across both folders already produced silent rule drift (`W1-SEARCH` and the canonical `tool-admissions.md` path existed in `docs\operations\` but not in `knowledge-base\`); (3) worktrees checked out from `origin/main` do not automatically see updates to untracked or locally excluded operational rules unless accessed via absolute path.

### Options for Ryan's decision (via He)

| Option | Design | Pros | Cons & operational tradeoffs |
| --- | --- | --- | --- |
| **Option A — Track both `docs\operations\` and `knowledge-base\` in `antigravity` via branch/PR** | Remove line 9 from `.git\info\exclude`, commit secret-free `docs\operations\` and `knowledge-base\` via PR to `main`, eliminate the duplicate `project-operating-rules.md`, and enforce a zero-secret/zero-URL check before commits. | Single versioned source of truth across all worktrees; full Git diff history and PR audit trail; eliminates drift between `docs\operations\` and `knowledge-base\`. | Requires changing how the 05:30 MT daily tidy writes (in-place edits on a tracked vault would dirty worktrees unless daily tidy commits on a dedicated docs branch); higher PR/review volume for routine tidy updates; accidental secret/URL risk if a check is bypassed. |
| **Option B (Recommended near-term) — Track `docs\operations\` in Git; keep `knowledge-base\` local-only with a single-source rule** | Commit `docs\operations\` (normative operating rules, audit records, dispatch logs) to Git via PR to `main`; keep `knowledge-base\` excluded in `.git\info\exclude` as the local Obsidian working vault maintained in-place by the 05:30 MT daily tidy; stop duplicating normative rule text in the vault (link/reference `docs\operations\project-operating-rules.md` or sync one-way from it during daily tidy). | Protects authoritative rules and audit evidence in Git with PR review; zero disruption to the in-place 05:30 MT daily tidy automation; keeps high-churn KB edits out of code PR history. | `knowledge-base\` stays outside Git history and needs local snapshot protection (e.g., under WS3 or local backup once authorized); bots reading only `knowledge-base\` rely on daily tidy or addenda to stay synced with `docs\operations\`. |
| **Option C — Dedicated private docs/KB Git repository (or local-only WS3 snapshots)** | Keep `knowledge-base\` excluded from the code repo, and track `knowledge-base\` (and optionally `docs\operations\`) in a separate private Git repo with its own commit cadence, or cover both via secret-free local WS3 snapshots. | Full Markdown version history without polluting application CI/PR queues or worktrees; daily tidy can commit cleanly on its own repo. | Adds a second repository/remote (requires Ryan's approval for new repo setup/permissions) and splits operational docs away from code branches. |

### Recommended action for He to present to Ryan

1. **Adopt Option B now** (version-control `docs\operations\` in Git via a secret-scanned PR to `main`, keep `knowledge-base\` excluded for clean 05:30 MT in-place daily tidy, and make `docs\operations\project-operating-rules.md` the single authoritative source synced one-way into the KB), **with an option to graduate to Option A or Option C** once the daily tidy workflow and WS3 backup scope are finalized.
2. **In parallel (Architecture Task 1 follow-up)**: Resolve the cross-section team-memory retrieval gap identified in Section 1 — either by filing project-wide decisions into all three department sections (`businesshub-studio`, `businesshub-studio Framework & Backend`, `businesshub-studio Frontend & Art`) or by designating `knowledge-base\` as the canonical cross-department memory layer.
