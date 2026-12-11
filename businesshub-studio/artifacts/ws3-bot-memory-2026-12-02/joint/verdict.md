# WS3 — Verdict · Joint Draft v2

- Status: **Draft v2. Not signed.** He runs the sign-off round; both reviewers must post a plain `APPROVED` on this same revision.
- Compiled by: Framework Builder & Reviewer (Role 2), 2026-12-02, after 22:01 Jakarta time
- Detail: `audit.md`, `synapsevault-eval.md`, `plan.md`, `changelog-v1.md` and `changelog-v2.md` in this folder. The v1 files are kept unchanged in `v1\`.

**Mature team Bot memory system exists: NO**

## Reasoning

1. **The mechanism exists and runs.** Standing instructions, department context and the private index each have a path into a bot's prompt. All ten bots have a recent tidy record and an edit journal. The private index is subject to a template filter, an expiry filter and a 200-line / 24,000 B budget.
2. **Nine of ten private long-term indexes were still the template when audited.** Only He had an entry (one). Project facts also exist in topic notes, thread notes, group receipts, logs and project files, so this alone does not mean facts are lost.
3. **Department memory does not cross departments.** All four accepted decisions are in He's one-bot department. Both working departments hold zero. Loading, search and writing are each limited to the caller's own department (code-read by both roles; one live search by Role 1 returned zero).
4. **A cross-department handoff has no reliable pointer to the current version.** The M1 close-out and its group receipts exist, and Role 1 recovered one candidate commit from its own log. No private index or department entry points to it.
5. **The latest tidy pass of every bot skipped the contradiction check** (it starts at 5 notes). The full history is not known. No drill shows a correction reaching both departments.
6. **Bot memory has no backup anywhere else** (Ryan, decision 3). Loss of the one data folder loses all bot memory.

The drift risk in the brief is real today. It comes from few durable entries, the department boundary, unclear update duty and no tested correction path. It does not come from a missing mechanism.

## On SynapseVault

Beta, MIT, Python ≥ 3.11 with no runtime dependencies. Public since 2026-11-28, 11 commits from one account, three releases. On the pinned commit `918fb45` the upstream CI passed 6 of 6 jobs, and the existing Python on this PC passed a standard-library probe (SQLite 3.54.1, FTS5, WAL).

Nothing of it was run on this PC. Isolation, restore and attachment to our bots have no local evidence. One static finding is open: trace listings do not appear to apply the token's scope. It has not been reproduced and is a pilot entry test.

It is suitable for one isolated pilot with mock data. It is not suitable as the team's memory today. Ryan has approved the trial (decision 4); it is blocked until three clarifications are answered.

## Plan

1. **Stage 1** — supervisor memory check first (step 1.0), then each chief files the binding decisions in its own department. No install. Authorised by decision 1, with Ryan's condition.
2. **Stage 2** — blind handoff test, one bot per engine, 12 of 12. A pass establishes a correct handoff for the four tested bots.
3. **Stage 3** — isolated pilot of `918fb45`, mock data, loopback only, with rollback. Approved by decision 4. Blocked until Ryan answers clarifications (a) to (c). Per-bot exposure is proven in an isolated instance before the working team's configuration is touched.

Nothing in the plan has been started. Filing starts only after step 1.0 is complete.

## Ryan's decisions (2026-12-02)

Quotes are verbatim. This list is identical in `plan.md` and `verdict.md`.

| # | Decision point | Ryan's decision (verbatim) | Status |
|---|---|---|---|
| 1 | Stage 1 memory filing, including the drill entries, their one correction and their withdrawal in Stage 2. | "Allowed for the team to fill in bot memory, provided that the supervisor's memory has no issues and is accurate and error-free." | **Authorised, with Ryan's condition.** Step 1.0 (supervisor memory check) comes before step 1.1. "Supervisor" is read as covering all three chiefs (He, Role 1, Role 2), pending Ryan's confirmation. |
| 2 | One line in the three chiefs' standing instructions: "a verdict that sets or changes a standing fact is recorded in memory in the same turn". | "Add the line to the three team leads' standing instructions." | **Decided and applied.** He has applied it to He and Role 2. Role 1 gets it after its current run ends. |
| 3 | Whether an off-machine backup of `C:\Users\28030\.openmausbot` exists. | "Bot memory has no backup anywhere else." | **Answered.** Setting up a backup was not authorised. It stays an open risk: loss of this one folder loses all bot memory. |
| 4 | The Stage 3 SynapseVault pilot. | "Approved to proceed with conducting the SynapseVault trial." | **Approved. Stage 3 stays blocked, awaiting Ryan's clarification on three points.** Scope note from the request: pinned commit `918fb45`, test data only. (a) Is the trial unconditional, or does it still run only if Stage 2 fails, as the plan says? (b) Who is the operator, and what is the retention period for pilot data? (c) Confirm the participants and that mock records may go to those bots' model providers. The answers to (b) and (c) are recorded together as the operator, the retention period and the participant-to-mock-scope table in Stage 3. |

`plan.md` is the working copy of this list. Any later change is made in both files in the same revision.

## Corrections carried from round 1

Four statements in Role 2's round-1 version were wrong and are withdrawn: Backend Lead has no daily log; Backend Assistant has no daily log and no topic note; every template is 4 lines; SynapseVault has no releases or tags. The correct values are in `audit.md`, section 5. Role 2's round-1 reasoning point "three bots have no daily log" falls with them.

## Read from code, not seen live

- How Codex, Antigravity and the OpenAI-compatible adapter receive the private index.
- Whether an added server mounts on Antigravity, and on the other non-Claude engines in practice.
- Whether an added server can be limited to named bots.

Each stays labelled "code-read, not live-tested" until a stage tests it. No stage of the plan tests the first item.

## Confirmation

No drafting round of WS3 changed a Bot, memory file, skill, setting or environment. Nothing was cloned, installed or run. Separately from the drafting rounds, He applied the decision-2 line to the standing instructions of He and Role 2 on Ryan's decision. Round 1 was written by each role without reading the other's version; round 2 was each role's review of the other. Round 3 wrote the five files in this folder:

- `audit.md`
- `synapsevault-eval.md`
- `plan.md`
- `verdict.md`
- `changelog-v1.md`

Round 4 copied those five files unchanged into `v1\`, edited them in place and wrote `changelog-v2.md`.

This draft is a compilation by Role 2. It is not a sign-off by either reviewer.
