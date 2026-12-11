# WS3 — Team Bot memory audit · Joint Draft v2

- Status: **Draft v2. Not signed.** He runs the sign-off round; both reviewers must post a plain `APPROVED` on this same revision.
- Compiled by: Framework Builder & Reviewer (Role 2), 2026-12-02, after 21:20 Jakarta time
- Compiled from: `role1\` and `role2\` versions and both `cross-review.md` files in the parent folder. No new evidence was gathered in round 3.
- Subject: the Bots' own memory under `C:\Users\28030\.openmausbot\` on this PC, OpenMausBot 0.1.192, ten Businesshub bots in three departments. Project source code, bots on other machines and engine-side history are out of scope.

## Verdict

**Mature team Bot memory system exists: NO**

Maturity test (Role 1's definition, adopted): *a bot in another department, in a new task, can find the same decision in force, its current version and its acceptance receipt.* The team does not pass it today.

The platform's memory mechanism is complete and running. What fails is reach and upkeep: the four accepted team decisions all sit in He's one-bot department, both working departments hold none, and nine of ten private long-term indexes are still the template. Role 1 did recover one M1 candidate commit from its own log, so the finding is not "memory is lost when a session ends". It is "a handoff across departments cannot rely on finding the current version".

## Evidence labels

| Label | Meaning |
|---|---|
| **file** | Read from files or file metadata on this PC |
| **live** | Seen in a running turn or a command result on this PC |
| **code-read, not live-tested** | Read from the installed app's code; no running bot was observed doing it |
| **relayed, not re-run** | From one read-only command whose output reached Role 2 through a relayed copy; values were not re-run |
| **unknown** | Not determinable from this PC |

Code location for every code reference: `C:\Users\28030\AppData\Local\Programs\openmausbot\resources\server\`. Line numbers are in the two cross-reviews (Role 1: evidence notes 1–5; Role 2: section 5) and are not repeated here.

## 1. What exists today

### 1.1 Layers

| Layer | Where | How it reaches a bot | Scope | Evidence |
|---|---|---|---|---|
| Standing instructions | `bots.json` field `soul`, mirrored to `bots\<botId>\SOUL.md` | Every turn | One bot | file; live for Claude (Role 2's own turn) |
| Department context | `section-contexts.json` (3 named keys and one empty key) | Every turn, own department only | One department | file; live for Claude |
| Private long-term index | `workspaces\<botId>\MEMORY.md` | Assembled by the host before the engine is called: template skipped, expired entries dropped, first 200 lines / 24,000 B | One bot | code-read; live for Claude only |
| Topic notes | `workspaces\<botId>\memory\<topic>.md` | Directory summary may appear in context; excerpt on a title, alias or keyword match; also by search | One bot | code-read |
| Thread notes | `workspaces\<botId>\memory\threads\<threadId>.md` | Only in that thread, 100 lines / 12,000 B; the same bot can still search from other threads | One bot, one thread | code-read |
| Daily log | `workspaces\<botId>\memory\log\<date>.md` | Filtered out of automatic recall; found by explicit memory search | One bot | code-read |
| Department (team) memory | `team-memory.json` | `accepted` entries of the bot's own department, pinned first, then by update time, 6,000 B budget; entries over budget stay searchable inside that department | One department | code-read by both roles; one live search by Role 1 (1.4) |
| Edit journal | `memory-journal\<botId>.ndjson` | Not loaded; audit and conditional revert of private edits | One bot | file |
| Team entry revisions | inside `team-memory.json` | Separate revise and withdraw mechanism from the private journal | One department | code-read |
| Upkeep | `memory-upkeep.json` | Background tidy pass per bot | One bot | file |
| Skills | `skills-library\index.json` (5 skills, all `approved`) | Built-in skills mount by keyword; learned or imported skills resolve per bot | Per bot | file; code-read |
| Past conversations | `messages.db` | By search: the bot's own conversations, readable messages in rooms it has joined, accepted notes of its own department | One bot | code-read |

Text that enters a prompt is sent to the model provider that bot is set to, and to a helper model's provider when one is set. The store being local does not mean the content stays on this PC.

### 1.2 Per-bot inventory

One observation by Role 1 in round 2, from directory metadata only. No other bot's private notes, logs or chat text were opened for this table. Logs and journals are live and keep growing.

| Bot | Engine | Private index (B) | Entries | Topic notes | Daily logs | Thread notes | Journal records |
|---|---|---:|---:|---:|---:|---:|---:|
| He | Claude | 429 | 1 | 1 | 5 | 1 | 179 |
| Role 1 | Codex | 211 | 0 | 0 | 2 | 0 | 63 |
| Role 2 | Claude | 211 | 0 | 0 | 2 | 0 | 67 |
| Backend Lead | Codex | 211 | 0 | 0 | 2 | 0 | 36 |
| Backend Assistant | OpenAI-compatible | 211 | 0 | 1 | 1 | 0 | 18 |
| Frontend Lead | Claude | 211 | 0 | 0 | 1 | 0 | 26 |
| Frontend Assistant | OpenAI-compatible | 211 | 0 | 0 | 1 | 0 | 2 |
| Art Director | Antigravity | 211 | 0 | 0 | 2 | 1 | 9 |
| Image Assistant | Antigravity | 211 | 0 | 0 | 1 | 0 | 4 |
| Copy Assistant | Antigravity | 211 | 0 | 0 | 2 | 0 | 4 |

Totals: ten private indexes, two topic notes, nineteen daily logs, two thread notes, ten journal files.

- The nine 211-byte files are identical templates (SHA-256 prefix `0fe2c93ec8a0`): 5 physical lines, 4 of them non-empty. The host skips the template when assembling a prompt, so these nine bots get no private long-term facts.
- Both topic notes have a title, description and aliases: He's `businesshub-readthrough.md` (5,468 B) and Backend Assistant's `businesshub-backend-procedures.md` (8,131 B).
- The two OpenAI-compatible bots use different models (Qwen and DeepSeek). Same adapter, different models.
- All ten bots have standing instructions and a mirror, and `soulDrift` is `false` for all ten. That flag compares the record with its mirror. It does not show that behaviour has always followed the rules.
- Byte counts say nothing about how fresh a fact is.

### 1.3 Department memory

| Department | Bots | Accepted decisions | Source |
|---|---:|---:|---|
| businesshub-studio (He's) | 1 | 4 | All four from He |
| Framework & Backend | 3 | 0 | — |
| Frontend & Art | 6 | 0 | — |
| (empty key) | — | 0 | — |

The four decisions: He is Owner; the Builders write in parallel; image generation goes through Flow (Image Assistant only); Flow is the preferred route. Two of the four concern Flow. An overlap in subject is not by itself a duplicate or a conflict.

### 1.4 Department memory does not cross departments

| Path | Finding | Evidence |
|---|---|---|
| Loading | A bot's prompt gets only its own department's accepted entries | code-read by both roles |
| Search | `scope=team` searches only the caller's department | code-read by both roles; **live**: Role 1 searched `scope=team` for `Flow` and got zero results, while two of He's four entries contain that word |
| Writing | A bot files only into its own department | code-read |
| Key lookup | One key per department; no parent or child lookup | code-read |

Consequences:

- He's four entries reach He only.
- He cannot file into the working departments. Role 1 files for Framework & Backend; Role 2 files for Frontend & Art.
- Once a department holds accepted entries, they are pushed into every turn of its bots within the 6,000 B budget. Filing in the department closes the cross-department gap with no new software.

The live result covers Framework & Backend only. Frontend & Art rests on the code reading.

### 1.5 Upkeep and audit trail

- `memory-upkeep.json`: the latest tidy pass of all ten bots reports expired 0, duplicates 0, superseded 0 and `contradictionsChecked: false`. The check starts at 5 notes and no bot holds 5. The file shows the latest pass only; the full history was not obtained, so "has never run" is not claimed.
- `memory-journal\`: ten files. Private edits are recorded and can be reverted when the record is revertible and the current version is checked first. Team entries have their own revise and withdraw mechanism.

### 1.6 How non-Claude engines receive the private index

By code, the host builds the prompt parts per bot (department context, team memory, memory rules, private index) before calling any engine, and the model does not need to open a file. Codex assembles them into developer instructions when a thread is created or resumed. Antigravity negotiates a session system prompt, otherwise they go with the turn prompt. The OpenAI-compatible adapter sends a system message. Non-Claude bots do write memory: every one of them has journal records (table 1.2).

**Label: code-read, not live-tested.** No turn context of a non-Claude bot was read. The nine templates cannot serve as a positive example, because a template is skipped. Stage 2 in `plan.md` tests delivery of department entries on these engines, credited only where an answer's recorded source shows the entry was used. It does not test the private index, because Stage 1 does not fill the private indexes. This label stays open; no stage of the plan depends on it.

## 2. Gaps and drift risks

| # | Gap | Evidence | Risk |
|---|---|---|---|
| G1 | Nine of ten private indexes are empty templates | 1.2 | A new thread still gets department context, group receipts, recent work and search. Whether a bot taking over finds the right version needs a blind test. |
| G2 | The M1 candidate has no pointer in any private index or team entry | Role 1 found `07b1c0f` in its own log; the project close-out file holds the full commit and two group receipts. Role 2 accepts this and did not repeat it. PRs, U items and conditions were not re-checked one by one. | A bot that relies on its department's automatic context can miss the candidate version, or take "CI passed" for "real-device test done". Not extrapolated to "all M1 state is gone". |
| G3 | Department memory does not reach the working departments | 1.3, 1.4 | A rule filed by He is not in front of the bots it binds. The Flow rule concerns Image Assistant, who is in Frontend & Art. |
| G4 | One source | 1.3: all four accepted decisions come from He | The reviewers' and leads' acceptance history is in group receipts. The sample is too small to say they never recorded a decision. |
| G5 | Private memory stays with its bot | 1.1 | Cross-bot channels are the group chat, authorised handoffs and project files; within one department also department entries and department context. |
| G6 | Daily logs are a lead, not a decision record | Entries can be truncated excerpts of what a bot posted | One old line cannot establish the decision in force; the version and any later replacement must be checked. |
| G7 | *Withdrawn.* | See Corrections C1, C2 | All ten bots now have at least one daily log. Coverage and searchability still need acceptance testing. |
| G8 | Thread notes load only in their own thread | 1.1; two thread notes exist | The same bot's search and authorised group receipts can still be used from another thread. |
| G9 | The latest tidy pass of every bot skipped the contradiction check | 1.5 | No drill exists showing that a contradiction is caught and corrected across departments. |
| G10 | Some evidence cited by reviews is in private workspaces | Role 2 recorded evidence archives and backup trees in two leads' workspaces in round 1; not re-read since | A private copy existing does not mean all review evidence is private. Material that really has no shared source needs an approved shared pointer. |
| G11 | No off-machine backup exists (Ryan, decision 3); restore is unproven | Section 3 | Loss of this one folder loses all bot memory. |
| G12 | Four engines are in use | 1.2 | Any memory layer must be shown working on Claude, Codex, Antigravity and the OpenAI-compatible adapter. |

## 3. Off-machine backup of the data folder

**Answered by Ryan on 2026-12-02 (decision 3): "Bot memory has no backup anywhere else."** Setting up a backup was not authorised. This stays an open risk. The observations below were made before Ryan answered.

| Observation | Evidence |
|---|---|
| The app can export a full password-protected backup. This shows a capability, not a backup. | live (settings screen), code-read |
| The data folder holds `config.json.bak.*` files and a `checkpoints\` folder. Both are on the same disk. No `.backups` staging folder existed when checked. | file |
| No File History `Config*.xml` was found for this account. `wbadmin get versions` needs elevation and was not elevated. | live (Role 1) |
| The folder is a plain directory outside the OneDrive folder; File History service is stopped; no scheduled task for a backup tool; `automaticRecovery.enabled` is `false`. | relayed, not re-run (Role 2) |

A disk image or a tool run by hand would not be visible from here. None of this proves an off-machine copy exists or does not exist.

## 4. What already works

- Standing instructions and department context reach every bot (live for Claude; code-read for the rest).
- Private edits are journaled and can be reverted under the conditions in 1.5.
- He uses three layers as designed: private index, topic note, thread note.
- A bot can search its own past conversations and the group records it may read.

## 5. Corrections to Role 2's round-1 version

Four statements were wrong and are withdrawn. Recounted by Role 2 at 20:45 on 2026-12-02.

| # | Round-1 statement | Correct |
|---|---|---|
| C1 | Backend Lead has no daily log | 2 log files, first created 2026-12-01 01:05 |
| C2 | Backend Assistant has no daily log and no topic note | 1 log and 1 topic note (`businesshub-backend-procedures.md`, created 12-02 06:07); both existed before the inspection |
| C3 | Every template `MEMORY.md` is 4 lines | 5 physical lines, 4 non-empty (211 B) |
| C4 | SynapseVault has no releases or tags | 3 releases: v1.0.0, v1.1.0, v1.1.1 (see `synapsevault-eval.md`) |

What follows from them:

- Gap G7 is withdrawn. At audit time only Frontend Assistant had no log, and it got one at 20:42.
- The plan fallback "otherwise wait for a tagged release" is void.
- "CI run status was not checked" is closed: 6 of 6 jobs passed on the pinned commit.
- "BM25 over FTS5" came from the README. The source shows scoring in Python over a SQLite candidate set.

Two round-1 figures of Role 1's were overtaken by live changes and are updated, not withdrawn: Frontend Assistant's log count (0 at 19:59, 1 from 20:42) and the journal file count (nine, then ten from 20:41).

## 6. Not verified

- No fresh-thread test, no server mount, no restore. Nothing was live-tested beyond the items labelled **live**.
- The delivery of the private index on Codex, Antigravity and the OpenAI-compatible adapter (code-read, not live-tested).
- Cross-department search from Frontend & Art (code-read; the live search was run from Framework & Backend).
- Role 1's search for `07b1c0f` was not repeated by Role 2.
- He's topic note line count differs between the two versions (41 and 44) and was not recounted. Its size, 5,468 B, is agreed.
- The current state of M1 was not re-audited.
- Whether an off-machine backup exists could not be determined from this PC. Ryan has answered it: none exists (decision 3).

## 7. Changes made

None to any bot, memory, skill, setting or environment in any round. Round 3 wrote only the five files in `joint\`. Round 4 copied them unchanged into `joint\v1\`, edited them in place and wrote `changelog-v2.md`. Separately from the drafting rounds, He applied the decision-2 line to the standing instructions of He and Role 2 on Ryan's decision.
