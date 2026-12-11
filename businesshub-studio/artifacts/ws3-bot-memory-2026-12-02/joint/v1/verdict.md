# WS3 — Verdict · Joint Draft v1

- Status: **Draft v1. Not signed.** He runs the sign-off round; both reviewers must post a plain `APPROVED` on this same revision.
- Compiled by: Framework Builder & Reviewer (Role 2), 2026-12-02, after 21:20 Jakarta time
- Detail: `audit.md`, `synapsevault-eval.md`, `plan.md`, `changelog-v1.md` in this folder.

**Mature team Bot memory system exists: NO**

## Reasoning

1. **The mechanism exists and runs.** Standing instructions, department context and the private index each have a path into a bot's prompt. All ten bots have a recent tidy record and an edit journal. The private index is subject to a template filter, an expiry filter and a 200-line / 24,000 B budget.
2. **Nine of ten private long-term indexes are still the template.** Only He has an entry (one). Project facts also exist in topic notes, thread notes, group receipts, logs and project files, so this alone does not mean facts are lost.
3. **Department memory does not cross departments.** All four accepted decisions are in He's one-bot department. Both working departments hold zero. Loading, search and writing are each limited to the caller's own department (code-read by both roles; one live search by Role 1 returned zero).
4. **A cross-department handoff has no reliable pointer to the current version.** The M1 close-out and its group receipts exist, and Role 1 recovered one candidate commit from its own log. No private index or department entry points to it.
5. **The latest tidy pass of every bot skipped the contradiction check** (it starts at 5 notes). The full history is not known. No drill shows a correction reaching both departments.

The drift risk in the brief is real today. It comes from few durable entries, the department boundary, unclear update duty and no tested correction path. It does not come from a missing mechanism.

## On SynapseVault

Beta, MIT, Python ≥ 3.11 with no runtime dependencies. Public since 2026-11-28, 11 commits from one account, three releases. On the pinned commit `918fb45` the upstream CI passed 6 of 6 jobs, and the existing Python on this PC passed a standard-library probe (SQLite 3.54.1, FTS5, WAL).

Nothing of it was run on this PC. Isolation, restore and attachment to our bots have no local evidence. One static finding is open: trace listings do not appear to apply the token's scope. It has not been reproduced and is a pilot entry test.

It is suitable for one isolated pilot with mock data. It is not suitable as the team's memory today.

## Plan

1. **Stage 1** — each chief files the binding decisions in its own department. No install.
2. **Stage 2** — blind handoff test, one bot per engine, 12 of 12. If it passes, stop there.
3. **Stage 3** — isolated pilot of `918fb45`, mock data, loopback only, with rollback. Only if Stage 2 fails and Ryan agrees.

Nothing starts before Ryan confirms. Stage 1 changes memory, so it waits too.

## Decision points for Ryan

1. Authorise Stage 1 memory filing.
2. One-line addition to the three chiefs' standing instructions (the reviewers differ; see `plan.md`).
3. Whether an off-machine backup of the data folder exists, or should be set up.
4. Go or no-go for the Stage 3 pilot, asked only if Stage 2 fails.

## Corrections carried from round 1

Four statements in Role 2's round-1 version were wrong and are withdrawn: Backend Lead has no daily log; Backend Assistant has no daily log and no topic note; every template is 4 lines; SynapseVault has no releases or tags. The correct values are in `audit.md`, section 5. Role 2's round-1 reasoning point "three bots have no daily log" falls with them.

## Read from code, not seen live

- How Codex, Antigravity and the OpenAI-compatible adapter receive the private index.
- Whether an added server mounts on Antigravity, and on the other non-Claude engines in practice.
- Whether an added server can be limited to named bots.

Each stays labelled "code-read, not live-tested" until the stage that tests it.

## Confirmation

No Bot, memory file, skill, setting or environment was changed in any round. Nothing was cloned, installed or run. Round 1 was written by each role without reading the other's version; round 2 was each role's review of the other. Round 3 wrote only the five files in this folder:

- `audit.md`
- `synapsevault-eval.md`
- `plan.md`
- `verdict.md`
- `changelog-v1.md`

This draft is a compilation by Role 2. It is not a sign-off by either reviewer.
