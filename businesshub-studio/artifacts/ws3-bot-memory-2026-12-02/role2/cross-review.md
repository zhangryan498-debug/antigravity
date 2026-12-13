# WS3 — Cross-review of Role 1's version (Role 2, round 2)

- Author: Framework Builder & Reviewer (Role 2)
- Written: 2026-12-02, 20:45–21:30 Jakarta time, read-only
- Reviewed: `artifacts\ws3-bot-memory-2026-12-02\role1\audit.md`, `synapsevault-eval.md`, `plan.md`
- Compared against: my own four files in `role2\`
- Role 1's `cross-review.md` was not read before writing this.

## Summary

Both versions say **Mature team Bot memory system exists: NO**, and that stands.

Role 1's version is the more accurate of the two on facts. Four statements in my round-1 version were wrong and are withdrawn (section 1). Role 1's version has no factual error that I could find; what I ask to change is the order of its plan and a few omissions.

Three of the four open questions are now settled from files on this PC (section 5). The main one changes both plans: team memory is strictly per department, for loading, for search and for writing.

Markers: **AGREE**, **CHANGE** (exact replacement and evidence), **MISSING**. "Accepted, not re-verified" means I take Role 1's evidence and did not repeat the check.

## 1. Corrections to my own round-1 version

Recounted at 20:45 from `C:\Users\28030\.openmausbot\workspaces\<botId>\`.

| # | My round-1 statement | Correct | Evidence |
|---|---|---|---|
| S1 | Backend Lead has no daily log | 2 files, 78,378 B, first created 2026-12-01 01:05 | `memory\log\2026-12-01.md`, `2026-12-02.md` |
| S2 | Backend Assistant has no daily log and no topic note | 1 log (10,544 B) and 1 topic note `businesshub-backend-procedures.md` (8,131 B, created 12-02 06:07) | same folder; both existed before my inspection |
| S3 | Every template `MEMORY.md` is 4 lines | 5 lines (211 B, 5 line breaks, ends with one) | byte count of all nine files |
| S4 | SynapseVault has no releases or tags | 3 releases: v1.0.0 (11-28), v1.1.0 (11-29), v1.1.1 (12-02 01:48 UTC); tags `4ed040d`, `804b51b`, `ac76666` | GitHub releases and tags API, read 12-02 |

Consequences:

- My gap G7 ("three bots have no daily log") is withdrawn. At audit time only Frontend Assistant had none, and it got one at 20:42 today.
- My plan's D3 fallback ("otherwise wait for a tagged release") is void; tagged releases exist.
- My evaluation line "CI: run status was not checked" is closed by Role 1: run `46868924235` on `918fb45`, 6 of 6 jobs `success` (Windows, Linux, macOS × Python 3.11, 3.12). I re-read the job list and it matches.
- My description "BM25 over FTS5" came from the README. Role 1 read the source and found the main recall path scores in Python after a SQLite candidate fetch. Role 1's reading replaces mine.

## 2. Role 1 `audit.md`, item by item

| # | Role 1 item | Verdict | Note |
|---|---|---|---|
| A1 | Verdict NO, with the maturity test "another department can find the same decision, version and receipt in a new task" | AGREE | Same verdict as mine; Role 1's test is the better definition and should head the joint version. |
| A2 | Scope: this PC, OpenMausBot 0.1.192, ten bots, three departments | AGREE | |
| A3 | Per-bot table (index, entries, topics, logs, thread notes, SOUL) | AGREE | Recount matches every file count. Sizes have grown since 19:59 because logs are live (He 258,343 B; Role 1 120,153 B; Role 2 23,664 B; Frontend Lead 9,100 B; Art Director 4,880 B). |
| A4 | Frontend Assistant: 0 logs | CHANGE | Replace with "0 at 19:59; 1 file, 1,046 B, created 20:42". The total becomes 19 log files, not 18. |
| A5 | Nine templates identical; only He has 1 entry | AGREE | |
| A6 | Two topic notes, with frontmatter | AGREE | Sizes match (5,468 B and 8,131 B). |
| A7 | SOUL mirrors match the records; skills: 5, all `approved` | AGREE | `soulDrift` is `false` for all ten. |
| A8 | `memory-upkeep.json`: `contradictionsChecked` false for all | AGREE, MISSING | Add the cause: the check starts at 5 notes and no bot has 5, so it has never run. |
| A9 | `memory-journal\` has nine files | CHANGE | Ten now; Frontend Assistant's was created at 20:41. |
| A10 | Layer table: private index loads per bot, cap 200 lines / 24,000 B | AGREE | |
| A11 | Topics, logs and past conversations: by match or search, not automatic | AGREE | |
| A12 | Thread notes are per thread, cap 100 lines / 12,000 B | AGREE | |
| A13 | Department memory: one section per bot, `accepted` only, pinned first, 6,000 B budget | AGREE | Confirmed in code, see 5.1. |
| A14 | Section table: 4 / 0 / 0 accepted decisions, all from He | AGREE | |
| A15 | The four parent-section decisions do not reach the two working departments through loading | AGREE, stronger | They are also not searchable from another department, and a bot cannot file into another department. See 5.1. |
| A16 | Drift sample `07b1c0f`: in four bots' logs, in no index and no team entry; `scope=team` returned zero | AGREE | Accepted, not re-verified. The zero result is exactly what the code in 5.1 predicts. |
| A17 | Coverage is uneven; recovery depends on query words | AGREE | |
| A18 | No end-to-end proof of correction or restore | AGREE | |
| A19 | Code references [A][B][C] | AGREE | My extraction lands on the same places in `index.js` (9801–9821, 14636, 14853) and `chunk-ZIJFZC4T.js` (16–24). |

Missing from Role 1's audit, present in mine and still valid:

| # | Item | Evidence |
|---|---|---|
| M1 | Four engines are in use, and any layer must work on all of them: Claude (He, Role 2, Frontend Lead), Codex (Role 1, Backend Lead), Antigravity (Art Director, Image Assistant, Copy Assistant), OpenAI-compatible (Backend Assistant, Frontend Assistant) | `bots.json`, field `modelSelection` |
| M2 | Single writer: every team entry and every skill comes from He | `team-memory.json`, `skills-library\index.json` |
| M3 | Two of the four team entries cover the same subject (the Flow image route) | `team-memory.json` |
| M4 | Evidence that reviews cite sits in private bot workspaces, outside the repo and every index | Backend Lead and Frontend Lead workspaces |
| M5 | No backup of the data folder was found | see 5.3 |

## 3. Role 1 `synapsevault-eval.md`, item by item

| # | Role 1 item | Verdict | Note |
|---|---|---|---|
| E1 | Recommendation: single machine, single project, reversible pilot only | AGREE | Same as mine. |
| E2 | Evaluated commit `918fb456…`, nothing downloaded or run | AGREE | Same commit I named. |
| E3 | Package `synapsevault` 1.1.1, Beta, MIT | AGREE | |
| E4 | Repo created 11-28, 11 commits, one author, 8 stars, 1 fork, 0 issues | AGREE | |
| E5 | Three releases; v1.1.1 is older than the evaluated commit | AGREE | Verified; my "none" was wrong (S4). |
| E6 | CI 6 of 6 on that commit; it does not test OpenMausBot | AGREE | Verified. |
| E7 | Author's benchmark figures; not reproduced on our queries | AGREE | My version quotes different README figures. Both are self-reported; the joint version should quote Role 1's, which are tied to a file and line. |
| E8 | Data flow: inbox, curation, versioned SQLite, WAL, `BEGIN IMMEDIATE` | AGREE | Accepted, not re-verified (source read by Role 1 only). |
| E9 | Recall is Python scoring over a SQLite candidate set, capped at 10,000 rows by update time; FTS5 is not on the main path | AGREE | Accepted, not re-verified. Replaces my README-based line. |
| E10 | Loopback daemon on `127.0.0.1:8775`, stdio MCP bridge, no OpenMausBot adapter | AGREE | |
| E11 | MCP gives a callable interface only; automatic use in a new task is not given | AGREE | Same as my "pull-only" point. |
| E12 | Free track is one machine; no live WAL database on a synced drive | AGREE | |
| E13 | Four roles; a token without an explicit project scope can cover all scopes | AGREE | Accepted, not re-verified. This must be an explicit gate in the joint plan. |
| E14 | Trace listing does not pass the token's allowed scopes to the query | AGREE | Accepted, not re-verified, and not reproduced by anyone. Highest-value finding in either version. |
| E15 | DPAPI protects credentials, not the database; same Windows account is one security principal | AGREE | Same as my "vault not encrypted". |
| E16 | Hot backup by SQLite snapshot; Markdown export is plaintext | AGREE | Accepted, not re-verified. |
| E17 | This PC: Windows 11 Home 10.0.26200; `python` is the Store stub; uv CPython 3.12.16 works; SQLite 3.54.1; FTS5 query hit; WAL compiled in | AGREE | Closes my open item "FTS5 not checked". |
| E18 | Disk WAL, process locks and DPAPI were not tested | AGREE | |
| E19 | No SynapseVault server is attached today | AGREE | `config.json` lists three added servers: `chrome-devtools`, `gflow`, `notebooklm`. |

Missing from Role 1's evaluation, present in mine and still valid:

| # | Item |
|---|---|
| N1 | The per-turn injection mode (`hook-inject`) targets other hosts' hooks and does not apply here, because OpenMausBot builds each bot's prompt itself. Only the MCP mode is usable. |
| N2 | Ports 8775 and 8776 had no listener; PowerShell execution policy is `Unrestricted`. |
| N3 | The README carries a "one-click deploy prompt" meant to be pasted into an agent. It must be named as not to be used. |
| N4 | The session scanner reads other tools' session logs. Role 1's plan turns it off; the evaluation should say why. |
| N5 | A paid "Pro" kit (USD 49 one-time, about IDR 800,000 at a rate I assumed, not looked up) holds hub sync, HTTP MCP and the scheduled curator. Features the team may want next are outside the free track. |
| N6 | Version history is inconsistent across commit messages, two README files and two package names. A maintenance signal, not a blocker. |
| N7 | Two sources of truth need a precedence rule. Role 1's plan has one ("以群内记录重新判定"); the evaluation should list it as a risk. |

## 4. Role 1 `plan.md`, item by item

| # | Role 1 item | Verdict | Note |
|---|---|---|---|
| P1 | Group chat stays the authority; retrieval results carry no approval power | AGREE | Stronger than my rule "native entry wins". Adopt Role 1's. |
| P2 | Native layer: each working department stores "one decision in force plus a receipt pointer" | CHANGE | Replace with "each working department stores every decision that binds it, each with its receipt pointer; the four entries under He's section are filed again in both departments by their chiefs". Reason: 5.1 shows nothing under He's section reaches a department, and one entry does not cover baseline rules, milestone state and open review conditions. |
| P3 | Vault holds only decisions all pilot members may read; no chats, logs, SOUL, private memory, repo or account material | AGREE | |
| P4 | Example with three separate states (reviewed, CI green, real-device test pending) | AGREE | Keep as the standard test fixture. |
| P5 | Step 1, native comparison first | CHANGE | Replace "先用现行群记录、两个部门的原生入口" with "first file the agreed entries in both departments (no install), then run the same questions". Reason: both departments hold zero entries, and Role 1's own `scope=team` test already returned zero. Testing the empty state measures nothing new. |
| P6 | Step 2: isolated environment from `918fb45`, absolute Python path, data in `%LOCALAPPDATA%\Businesshub\SynapseVault-Pilot`, manual start, Tier 0 only, no auto-start, no scanner, no auto-curation, no cloud embedding | AGREE, MISSING | Add: run the upstream unit tests on this PC before the daemon is started; back up `config.json` before any server is added. |
| P7 | Step 3: one reader identity per participant, project scope only, `include_personal` off, admin token stays with the operator; stop if one identity is exposed to other bots | AGREE | 5.2 shows the app can limit an added server to one bot. A live check is still required. |
| P8 | Step 4: idempotent write by business id, conditional correction, bots query on pickup, no reliance on injection | AGREE | |
| P9 | Step 5: same blind questions on both paths, one record, both reviewers post `APPROVED` on the same revision, He summarises | AGREE | |
| P10 | Acceptance: cold start, 9 of 9 across two reviewers and one downstream bot, one daemon restart | CHANGE | Replace "一名下游接手者" with "two downstream bots, one on Antigravity and one on the OpenAI-compatible engine", 12 of 12. Reason: the two reviewers cover Codex and Claude only; the team runs four engines. |
| P11 | Acceptance: revision, retry, withdrawal | AGREE | |
| P12 | Acceptance: permission and privacy, zero cross-scope reads in recall, detail, reference and trace | AGREE | This is the runtime test for E14. |
| P13 | Acceptance: outage and restore to a second empty folder; no copy of a live SQLite file | AGREE | |
| P14 | Trade-off paragraph | CHANGE | Replace "原生方案直接复用已验证的搜索和审查流程" with "the native path pushes accepted department entries into every turn (6,000 B budget) and adds search on top". Reason: delivery without a tool call is the native path's main advantage and the paragraph omits it. |
| P15 | Rollback: disconnect, revoke tokens, stop the daemon, keep the database and snapshot until Ryan sets retention | AGREE | Replaces my "delete the pilot folder". Deleting evidence is not ours to decide. |
| P16 | Exit check in both departments | AGREE | |
| P17 | Decisions for Ryan | AGREE, MISSING | Add: whether a line may be added to standing instructions; whether the scanner or auto-curator may ever be on; whether the paid kit is in scope; whether an off-machine backup exists. |

## 5. Open questions settled read-only on this PC

Code location: `C:\Users\28030\AppData\Local\Programs\openmausbot\resources\server\`. Line numbers are from this install (0.1.192).

### 5.1 Can bots in another department retrieve team memory filed under He's section? **No.**

| Path | Code | Meaning |
|---|---|---|
| Loading | `index.js` 14089, 14636, 14853: `teamMemory.systemPrompt(bot.section)` | A bot's prompt gets only its own department's accepted entries. |
| Search | `index.js` 15251: `teamMemory.search(from.section, …)`; 9814: `search(section, …)` filters `this.entries(section)` | `scope=team` searches only the caller's department. |
| Writing | `index.js` 9821: `teamMemory.propose(from.section, …)` | A bot files only into its own department. |
| Key lookup | `chunk-ZIJFZC4T.js` 20: `sectionMemoryKey(section)` | One key per department, no parent or child lookup. |

Consequences for the joint plan:

- He's four entries reach He only. He is the single bot in that department.
- My step A3 ("He files each decision under the department it binds") cannot be done by He. Role 1 files for Framework & Backend; Role 2 files for Frontend & Art.
- Once a department has accepted entries, they are pushed into every turn of its bots. Filling native memory therefore closes the cross-department gap without new software.

### 5.2 Does an added MCP server mount for bots on all four engines? **Declared yes for three; one inferred. Not live-tested.**

- Mounting is gated on `instance.adapter.capabilities.customMcp === true` (`index.js` 14580, 14795).
- `chunk-OLRK2FBZ.js` declares it `true` for `claudeAgent` (line 1264) and `codex` (2340), and for the OpenAI-compatible driver unless that instance turns tools off (2674). The instance in use shows no such switch among its setting names.
- Antigravity: the shared ACP capability set declares it `true` (1534), and an `antigravity-acp` settings folder exists under `providers\`. I did not trace that the `antigravityAgent` driver uses that set. Inferred.
- Per-bot limit exists: `chunk-WYJH4UEY.js` 327 `mcpServerServes(server, botId)` (a server record may name one bot), and line 540 filters by the bot's own server list. The three servers present name no bot, so they mount for all.
- My own Claude turns do list the three added servers. No equivalent observation exists for the other engines.

A live mount test on one bot per engine stays a pilot gate.

### 5.3 Is there an off-machine backup of the data folder? **No sign of one on this PC. Only Ryan can confirm.**

- The folder is a plain directory, not a link, and is outside the OneDrive folder (OneDrive is running, for other folders).
- File History service is stopped and has no configuration.
- Scheduled tasks matching backup tools: only Windows built-ins and "OpenMausBot Server Ensure".
- `config.json` has `automaticRecovery.enabled = false`.
- Inside the folder: ten `config.json.bak.*` files and 7 entries in `checkpoints\`. Both live on the same disk.

A disk image or an external tool run by hand would not be visible from here.

### 5.4 How do non-Claude engines receive `MEMORY.md`? **Through the same prompt assembly, by code. Not observed live.**

- The prompt parts (`section-context`, `team-memory`, `memory-rules`, `memory`) are built per bot in `index.js` 14089, 14636 and 14853. The engine adapter is consulted there for tool capabilities only.
- Non-Claude bots do write memory: `memory-journal\` holds edit records for all nine other bots, including Backend Assistant on the OpenAI-compatible engine (122,804 B) and Role 1 on Codex (3,074,987 B).
- No turn context of a non-Claude bot was read. The fresh-session test in the merged rollout covers it.

## 6. Resolved difference list

| # | Difference | Resolution | Basis |
|---|---|---|---|
| D1 | Sequencing: Role 1 tests native handoff first; Role 2 fills native memory first | Fill, then test, then decide on the pilot | 5.1: the empty state is known to fail; Role 1's blind test becomes the gate after filling. |
| D2 | What the native layer holds | Every binding decision per department, filed by that department's chief | 5.1 |
| D3 | Evidence depth on SynapseVault | Role 1's source reading is the basis of the joint evaluation; my README-level lines that conflict are dropped | Section 1, E9 |
| D4 | Releases and CI | Role 1's facts | S4, E5, E6 |
| D5 | Inventory numbers | Role 1's table, with A4 and A9 updated | Section 1, A3 |
| D6 | Source of truth on conflict | Group chat receipt, then native entry, then vault | P1 |
| D7 | Rollback of pilot data | Keep database and snapshot until Ryan sets retention | P15 |
| D8 | Pilot acceptance | Role 1's four scenarios, widened to one bot per engine | P10 |
| D9 | Pilot participants | Two reviewers plus one Antigravity bot and one OpenAI-compatible bot | M1 |
| D10 | Per-bot server exposure | Supported by the app; live check kept as a gate | 5.2 |

## 7. Proposed merged rollout for round 3

Nothing below is started. Every stage needs Ryan's go.

| Stage | What | Owner | Gate to pass | Rollback |
|---|---|---|---|---|
| 0 | Agree the list of durable facts: baseline and branch rules, milestone state as three separate states (reviewed, CI, real-device), accepted contracts, open review conditions, Ryan's standing decisions. Each with its group-chat receipt. | He, Role 1, Role 2 | List posted in the group chat; both reviewers `APPROVED` on the same revision | None needed |
| 1 | Fill native memory, no install. Role 1 files for Framework & Backend, Role 2 for Frontend & Art, He keeps his own. He's four entries are filed again in both departments, the duplicate pair merged. Each bot records its own role facts. No secrets. | The three chiefs, each bot | Both department keys in `team-memory.json` are non-empty; He checks every entry cites the same revision as its receipt | Remove the entries the way they were added; private edits revert from `memory-journal\` |
| 2 | Blind handoff test on the native path. Three fixture decisions (current, superseded, real-device pending). Fresh threads on four bots, one per engine. | Role 2 runs, Role 1 checks access | 12 of 12 answers give the right state, revision and receipt; record which needed search | None needed |
| 3 | Decision. If stage 2 passes, stop: native memory is the team's memory and the pilot is optional. If it fails, record what failed and ask Ryan for the pilot. | He to Ryan | Ryan's answer | — |
| 4 | Isolated pilot of `918fb45`. Upstream unit tests on this PC first. Role 1's step 2 settings. Mock data only. | Operator named by Ryan | Tests pass; one loopback listener; no write outside the pilot folder; every token has an explicit project scope | Stop the daemon; keep the folder |
| 5 | Attach to one bot, then one per engine. `config.json` backed up first. One reader identity per bot. | Operator; Role 1 checks access | Tools mount on all four engines; the server is visible only to named bots; zero cross-scope reads, traces included | Remove the server entries or restore the backup; revoke tokens |
| 6 | Same blind questions on both paths, plus Role 1's revision, withdrawal and restore scenarios. | Role 1 access and restore; Role 2 function and regression | Role 1's four acceptance rows all pass | As stage 5; database and snapshot kept until Ryan sets retention |
| 7 | Report. Any wider use, real data or permanent running is a new decision. | He to Ryan | Both reviewers `APPROVED` on the same revision | — |

Stop conditions at any stage: a cross-scope read, a wrong version served in a handoff, a failed restore, or interference with the current review process.

Decision points for Ryan:

| # | Decision | Recommended |
|---|---|---|
| R1 | Approve stages 0 to 2 now (no install)? | Yes |
| R2 | May one line be added to the three chiefs' standing instructions: "a verdict that sets or changes a standing fact is recorded in memory in the same turn"? | Yes; without it the store empties again |
| R3 | If stage 2 passes, skip the pilot? | Yes |
| R4 | If stage 2 fails, allow the single-machine mock-data pilot? | Yes, at `918fb45` |
| R5 | Who operates the pilot (curation, tokens, restore)? | One named person or bot; the admin token never goes to a working bot |
| R6 | Which decisions may all pilot members read; how long are pilot data and snapshots kept? | Mock data only in the first round |
| R7 | May the session scanner, the auto-curator or the paid kit be used? | No |
| R8 | Is there an off-machine backup of `C:\Users\28030\.openmausbot`? | Confirm; none is visible, and this is the larger loss risk either way |

## 8. Differences still open

| # | Open point | Who settles it |
|---|---|---|
| O1 | Whether Role 1 accepts "fill first, then test" (D1) and the wider native content (D2) | Role 1 in round 3 |
| O2 | Pin: `918fb45` (source-read, CI green, three commits past the tag) or tag v1.1.1 `ac76666` (a release, not source-read) | Role 1 and Role 2; my pick is `918fb45` |
| O3 | Trace scope finding (E14) has never been reproduced | Stage 5 test |
| O4 | Antigravity mount and per-bot server exposure are read from code, not seen live | Stage 5 test |
| O5 | Non-Claude bots receiving `MEMORY.md` is read from code, not seen live | Stage 2 test |
| O6 | Standing-instruction line (R2) changes three bots' instructions | Ryan |
| O7 | Off-machine backup | Ryan |

## 9. Not verified

- No SynapseVault source file was read by me; items marked "accepted, not re-verified" rest on Role 1's reading.
- Role 1's search test on `07b1c0f` was not repeated.
- The line count of He's topic note differs between the two versions (41 and 44) and was not recounted.
- The backup and journal checks in 5.3 and 5.4 came from one read-only command whose output reached me through a relayed copy after the session was interrupted; the values were not re-run.
- Nothing was live-tested: no fresh-thread test, no server mount, no restore.

## 10. Changes made

None to any bot, memory, skill, setting or environment. Nothing was installed, cloned or run. Network reads: three anonymous requests to GitHub's public API (releases, tags, one CI run). The only file written is this one.
