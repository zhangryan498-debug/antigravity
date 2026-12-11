# WS3 — Team Bot memory audit (Role 2, independent version, round 1)

- Author: Framework Builder & Reviewer (Role 2)
- Inspected: 2026-12-02, 19:50–20:20 Jakarta time, read-only
- Subject: the Bots' own memory under `C:\Users\28030\.openmausbot\` (not project source code)
- Role 1's version was not read before writing this.

## Verdict

**Mature team Bot memory system exists: NO**

The platform has a complete memory mechanism, and it runs. What is missing is content and sharing: 9 of 10 bots hold no durable memory at all, the shared team memory holds 4 entries written by one bot, and the two department sections hold none. Project state that must survive a session lives only in chat history, uncurated daily logs and ad-hoc files. The drift risk named in the brief exists today.

The gap is in use and reach, not in the absence of a mechanism. That matters for the plan: a new store does not fix an empty one.

## 1. What exists today

### 1.1 Layers

| Layer | Where | Loaded | Scope |
|---|---|---|---|
| Standing instructions | `bots.json` field `soul`, mirrored to `bots\<botId>\SOUL.md` | Every turn | One bot |
| Section context | `section-contexts.json` (3 sections, 2,817 B) | Every turn | All bots of one section |
| Private long-term memory | `workspaces\<botId>\MEMORY.md` | Every session, first 200 lines / 24 KB | One bot |
| Topic notes | `workspaces\<botId>\memory\<topic>.md` | On demand, found by word match | One bot |
| Thread notes | `workspaces\<botId>\memory\threads\<threadId>.md` | Only in that conversation | One bot, one thread |
| Daily log | `workspaces\<botId>\memory\log\<date>.md` | On demand, by search | One bot |
| Team memory | `team-memory.json` (4,231 B) | See 1.4 | One section key |
| Edit journal | `memory-journal\<botId>.ndjson` | Not loaded; audit and revert only | One bot |
| Upkeep | `memory-upkeep.json` (tidy pass per bot) | Background | One bot |
| Learned skills | `skills-library\skills\*\SKILL.md` (5 skills) | Mounted by keyword | Owned by one bot |
| Conversation history | `messages.db` (41.4 MB + 4.3 MB WAL) | On demand, by search | One bot's own conversations |

Evidence for "loaded every turn": my own turn context for this task contained my SOUL.md text (6,370 bytes), the "Frontend & Art" section context (492 bytes), the statement that MEMORY.md is "shown at the start of every session (up to 200 lines / 24 KB)", this conversation's thread notes ("none yet"), and a five-line digest of my other recent conversations. It contained no team memory entry.

### 1.2 Per-bot inventory

| Bot | MEMORY.md | Real entries | Topic notes | Thread notes | Daily logs | Journal lines |
|---|---|---|---|---|---|---|
| He | 429 B, 1 line | **1** | 1 (5,468 B, 41 lines) | 1 (1,413 B) | 5 files, 255,489 B | 172 |
| Role 1 | 211 B, 4 lines | **0** (template) | 0 | 0 | 2 files, 113,707 B | 61 |
| Role 2 (me) | 211 B, 4 lines | **0** (template) | 0 | 0 | 2 files, 21,754 B | 64 |
| Backend Lead | 211 B, 4 lines | **0** (template) | 0 | 0 | **none** | 36 |
| Backend Assistant | 211 B, 4 lines | **0** (template) | 0 | 0 | **none** | 18 |
| Frontend Lead | 211 B, 4 lines | **0** (template) | 0 | 0 | 1 file, 7,635 B | 21 |
| Frontend Assistant | 211 B, 4 lines | **0** (template) | 0 | 0 | **none** | no file |
| Art Director | 211 B, 4 lines | **0** (template) | 0 | 1 (1,449 B) | 2 files, 3,054 B | 6 |
| Image Assistant | 211 B, 4 lines | **0** (template) | 0 | 0 | 1 file, 2,075 B | 4 |
| Copy Assistant | 211 B, 4 lines | **0** (template) | 0 | 0 | 2 files, 1,498 B | 4 |

The nine 211-byte files are byte-identical placeholders: `# Memory / Durable notes this bot keeps between tasks. The first 200 lines load at the start of every session…`. He's single entry is the 2026-12-01 rule that Role 1 and Role 2 write in parallel.

### 1.3 Standing instructions

All 10 bots have a `soul` in `bots.json` (2,897–8,393 characters) and a mirrored `SOUL.md` (2,927–8,443 B). `soulDrift` is `false` for all 10. This is the one layer that is populated for every bot.

### 1.4 Team memory

`team-memory.json`, version 2, four section keys:

| Key | Section | Entries |
|---|---|---|
| `team:9a8a8341…` | businesshub-studio (He's section) | **4** |
| `team:8c9f8ecf…` | Framework & Backend | **0** |
| `team:26bece60…` | Frontend & Art | **0** |
| `""` | none | 0 |

All 4 entries have `source.botName = "He"`, kind `decision`, status `accepted`: He is Owner; Builders write in parallel; image generation through Flow (Image Assistant only); Flow is the preferred route. Two of the four cover the same subject.

None of these four entries appeared in my turn context. Whether a bot in another section can fetch them by search was not tested (a test would need a tool call outside read-only inspection of files).

### 1.5 Upkeep and journal

- `memory-upkeep.json`: every bot had a tidy pass on 2026-12-02; all report `expired 0, duplicates 0, superseded 0`, and `contradictionsChecked: false` with the note "Contradictions are checked from 5 notes on." No bot has 5 notes, so the contradiction check has never run.
- `memory-journal\*.ndjson`: 9 files, 5 KB–5.3 MB. Each line records one edit with `beforeHash`, `afterHash`, `diff`, `canRevert`. Memory edits are auditable and revertible.

### 1.6 Skills

5 learned skills in `skills-library\index.json`, all `reviewState: approved`, all archived under He's id only. One private skills folder exists (He's). No other bot owns a skill.

### 1.7 Models

The 10 bots run on 4 engines: Claude (He, Role 2, Frontend Lead), Codex (Role 1, Backend Lead), Antigravity/Gemini (Art Director, Image Assistant, Copy Assistant) and an OpenAI-compatible endpoint (Backend Assistant, Frontend Assistant). Any memory layer has to work across all four.

## 2. Gaps and drift risks

| # | Gap | Evidence | Risk |
|---|---|---|---|
| G1 | Durable memory is empty for 9 of 10 bots | 1.2: nine 211-byte template files | A new session of any bot except He starts with no project facts beyond its SOUL.md. Decisions made in chat are not carried forward. |
| G2 | M1 state is in no durable memory layer | No MEMORY.md, topic note or team entry mentions `m1/candidate`, PR #2, U-01…U-17 or the C1/C2 conditions. They appear only in daily logs, one thread note of He's, and files under `artifacts\` and bot workspaces | A bot resuming M1 work in a new thread depends on search finding the right log line. A stale or wrong line is as easy to find as a correct one. |
| G3 | Team memory does not reach the departments | 1.4: 4 entries under He's section, 0 under both department sections; none in my turn context | A rule He records as "team" memory is not in front of the bots who must follow it. Example: the Flow image-route rule concerns Image Assistant, who is in the Frontend & Art section. |
| G4 | Single writer | 1.4 and 1.6: every team entry and every skill comes from He | Decisions made by Role 1, Role 2 or the leads (contracts, review verdicts, conditions) are never promoted to shared memory. |
| G5 | Private memory is not shared | 1.1: MEMORY.md, topic notes, logs and thread notes are per bot; my instructions bar reading other bots' private folders | The only cross-bot channels are the group chat, handed-over briefs and files in the repo. A fact one bot learned is re-derived or missed by the next. |
| G6 | Daily logs are capture, not memory | Logs are one truncated line per message the bot posted (sample: `- 00:13 · from room "Businesshub" · ## Conclusion - **APPROVED_WITH_CONDITIONS.** This is Role 2's first audit…`); Role 1's 2026-12-02 log is 96,122 B in 52 lines | Logs record that something was said, not what was decided or whether it was later reversed. They are unranked and unversioned. |
| G7 | Three bots have no daily log at all | 1.2: Backend Lead, Backend Assistant, Frontend Assistant have no `memory\log` | For these bots, chat history is the only record. Backend Lead did most of the M1 backend work. |
| G8 | Thread notes do not cross threads | 1.1; 2 thread notes exist in total | Work is deliberately spread over many threads (parallel rule). A note taken in one is invisible in the next. |
| G9 | Contradiction checking has never run | 1.5 | When entries do accumulate, there is no evidence yet that conflicts get caught. |
| G10 | Working evidence sits in private workspaces | Backend Lead's workspace holds 29 evidence zips (one is 40 MB); Frontend Lead's holds three backup trees | Evidence that reviews rely on is outside the repo and outside every memory index. It is findable only by whoever knows the path. |
| G11 | No backup of the data folder was found | Only `config.json.bak.*` files exist at the top level; `checkpoints\` holds per-turn snapshots of bot folders | Loss of this one folder loses all bot memory. Not confirmed either way: an external backup would not be visible from here. |

## 3. What already works

- Standing instructions and section context reach every bot every turn (1.1, 1.3). Role rules have not drifted.
- Memory edits are journaled with hashes and can be reverted (1.5).
- He's memory is used as designed: one core rule in MEMORY.md, one topic note with frontmatter, one thread note.
- Past conversations are searchable per bot.

## 4. Not verified

- Whether team memory entries under He's section can be retrieved by bots in other sections.
- Whether an off-machine backup of `.openmausbot` exists.
- The contents of `messages.db`, `runtime.db` and `config.json` values were not read. For `config.json` only top-level key names were listed.
- How bots on the Codex, Antigravity and OpenAI-compatible engines actually receive MEMORY.md; the per-turn evidence above is from my own (Claude) turns.

## 5. Changes made

None. Inspection was read-only. The only files written are the four in `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02\role2\`.
