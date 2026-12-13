# WS3 — Setup and integration plan · Joint Draft v3.1

- Status: **Draft v3.1. Not signed.** Ryan's four decisions of 2026-12-02 are recorded below. Step 1.2 is complete as filing (ruling H-13). No step of the r3 migration, no drill filing and no pin action has started.
- Compiled by: Framework Builder & Reviewer (Role 2), 2026-12-03, after 00:27 Jakarta time (v3: 2026-12-03, after 00:13 Jakarta time; v2: 2026-12-02, after 22:01 Jakarta time)
- Basis: `audit.md` (verdict NO) and `synapsevault-eval.md` in this folder.
- Changes from v3: rows C13 to C17 of `changelog-v3.md` (ruling H-15). The v3 plan is kept unchanged in `v3\plan.md`. Changes from v2: rows C1 to C12 of `changelog-v3.md`. The v2 plan is kept unchanged in `v2\plan.md`. Changes from v1: `changelog-v2.md`; the v1 files are kept unchanged in `v1\`.
- The current schedule, dispatch and review order stay as they are. This plan adds no approval step.

## Recommendation

Three stages.

1. **Stage 1 — fill native memory.** No install. Authorised by decision 1, with Ryan's condition. It starts with the supervisor memory check (step 1.0). Each chief then files, in its own department, the decisions that bind that department.
2. **Stage 2 — blind handoff test on the native path**, one bot per engine.
3. **Stage 3 — isolated SynapseVault pilot.** Approved by decision 4. **Blocked** until Ryan answers clarifications (a) to (c) in decision 4.

Why this order: department memory is strictly per department for loading, search and writing. The pre-filing baseline was zero entries in both working departments, and that empty state is already known to fail (Role 1's team search returned zero). Testing it again would measure nothing new. The current state, as of the H-13 readback, is 22 entries stored and 19 selected per department (ruling H-13). Once a department holds entries, the store selects which of them are pushed into every turn of its bots: whole entries in priority order (pinned first, then newest), admitted while the whole block in UTF-8 bytes plus a 200 B reserve stays within 6,000 B. An entry that does not fit is skipped and stays reachable by search only. Filing first is the cheapest possible fix only for entries that are selected, so the stored text must be short enough for every real entry to be selected, and the test then shows whether it is enough.

## Ryan's decisions (2026-12-02)

Quotes are verbatim. This list is identical in `plan.md` and `verdict.md`.

| # | Decision point | Ryan's decision (verbatim) | Status |
|---|---|---|---|
| 1 | Stage 1 memory filing, including the drill entries, their one correction and their withdrawal in Stage 2. | "Allowed for the team to fill in bot memory, provided that the supervisor's memory has no issues and is accurate and error-free." | **Authorised, with Ryan's condition.** Step 1.0 (supervisor memory check) comes before step 1.1. "Supervisor" is read as covering all three chiefs (He, Role 1, Role 2), pending Ryan's confirmation. |
| 2 | One line in the three chiefs' standing instructions: "a verdict that sets or changes a standing fact is recorded in memory in the same turn". | "Add the line to the three team leads' standing instructions." | **Decided and applied.** He has applied it to He and Role 2. Role 1 gets it after its current run ends. |
| 3 | Whether an off-machine backup of `C:\Users\28030\.openmausbot` exists. | "Bot memory has no backup anywhere else." | **Answered.** Setting up a backup was not authorised. It stays an open risk: loss of this one folder loses all bot memory. |
| 4 | The Stage 3 SynapseVault pilot. | "Approved to proceed with conducting the SynapseVault trial." | **Approved. Stage 3 stays blocked, awaiting Ryan's clarification on three points.** Scope note from the request: pinned commit `918fb45`, test data only. (a) Is the trial unconditional, or does it still run only if Stage 2 fails, as the plan says? (b) Who is the operator, and what is the retention period for pilot data? (c) Confirm the participants and that mock records may go to those bots' model providers. The answers to (b) and (c) are recorded together as the operator, the retention period and the participant-to-mock-scope table in Stage 3. |

## He's rulings recorded in v3

| # | Ruling (He) | Effect in this plan |
|---|---|---|
| H-13 | H-8's byte measure (name + detail at most 6,000 B per department) is withdrawn. The store's own selection, as replayed, is the measure. Step 1.2 stays complete as filing (22 of 22 stored per department). Three real entries per department are not selected today. | Delivery is selection-limited (Recommendation, "Not in Stage 1", Trade-offs). Step 1.2's result stands. The gap is closed by steps 1.3a to 1.3f. |
| H-14 | Arbitration of the two drill cross-reviews. Q2: trailer-only shortening by Role 1's method, statements unchanged; a dual-signed register r3 resolves each anchor. Q1: drills only after the r3 migration, in Role 1's format, caps 88 / 92 / 124 B (304 B total). Pin sequence: Role 2's order (a) to (f), with no pre-pin of the 19 entries selected today. Verification is by expected ID set, not by count. Plan v3 is needed. | Rules ("Memory holds pointers"), steps 1.3a to 1.3f and 1.4, Stage 2 method, gate 2b and drill withdrawal. |

## Rules that hold in every stage

- **Authority.** The Businesshub group chat holds the dispatch, the two reviewers' verdicts on the same revision, and He's summary. That record decides project state. A memory entry, a vault record, a trace or a model's answer carries no approval power.
- **Memory holds pointers.** Each entry states a decision and points to its receipt, either directly (`Businesshub/<message ID>`) or through the signed r3 metadata pointer. The signed r3 metadata pointer is the trailer ` [WS3-r3#NN]` at the end of an entry's detail, where `NN` is the two-digit, one-based ordinal of the row in signed register r2 (`01` to `49`). It resolves, in the dual-signed register r3 bound by its SHA-256, to exactly one row holding the stable key, decision revision, state, owner, replacement and full original receipt. A pointer that does not resolve one-to-one in the signed r3 counts as a disagreement. When an entry and a receipt disagree, the entry is not used until it is re-judged from the group record.
- **No secrets** in any entry, query or test record.
- **What leaves this PC.** The stores are local. Any note or tool result that enters a prompt goes to that bot's model provider. If Ryan requires that content never leaves the machine, no content test runs on a non-local model.

## Stage 1 — fill native memory (no install)

Authorised by decision 1. Filing (steps 1.1 to 1.4) starts only after step 1.0 is complete.

| Step | Action | Owner | Check |
|---|---|---|---|
| 1.0 | **Supervisor memory check.** He verifies his own `MEMORY.md`, topic notes and the four accepted team notes against their receipts. Role 1 and Role 2 do the same for their own memory before filing. | He, Role 1, Role 2 | All three post "memory check: clean" in the group chat, or list corrections that are then made. Filing starts only after that. |
| 1.1 | Agree the list of decisions to file: baseline and branch rules; milestone state as three separate states (reviewed, CI, real-device test); accepted contracts; open review conditions; Ryan's standing decisions. Each with its group-chat receipt and its applicable departments: Framework & Backend, Frontend & Art, or both. | He, Role 1, Role 2 | List posted in the group chat, with the applicable departments per decision |
| 1.2 | Each chief files the entries that bind its department: Role 1 for Framework & Backend, Role 2 for Frontend & Art. He keeps his own. Of He's four existing entries, each chief files those that bind its department. Each entry carries a stable decision id, revision, state, owner, receipt pointer and what it replaces. | The three chiefs | Each applicable department key in `team-memory.json` holds the accepted entry |
| 1.3 | He compares the filing receipts from each decision's applicable departments with the source id and revision. | He | Same decision id and revision in every applicable department and in the receipt. A shared decision and every drill need both copies. A decision that binds one department needs one copy, in that department. Example: the Flow rule binds Image Assistant, so it is checked in Frontend & Art only. |
| 1.3a | **r3 migration.** Only after register r3 and this plan v3 are dual-signed in the same round. Capture the live section label, the accepted key / ID / revision map and the selected IDs first, and reconcile any intervening write. Each department chief re-files its non-`businesshub/` department copies by the same stable key with the r3 text: the signed r2 prose up to the first newline, then ` [WS3-r3#NN]`. The four original `businesshub/` records and He's own entries keep their existing name and detail. Step 1.2's filing result is kept: no key is added or removed. | Role 1 (Framework & Backend), Role 2 (Frontend & Art) | Each re-filed key holds the r3 text and its pointer resolves one-to-one in signed r3. The new stored ID of each re-filed key is recorded from its filing receipt. |
| 1.3b | **Readback: real entries.** | He | In each department the selected ID set equals the set of 22 expected current real IDs (the list below): exactly 22 IDs, none missing, none substituted and none extra. An extra, missing or substituted ID fails. Real keys skipped: none. Checked by ID set, not by count. On a failure, stop and report to He; no drill is filed. |
| 1.3c | **File the three drills, unpinned.** Stable keys `DRILL-A`, `DRILL-B`, `DRILL-C` in each department, alias-free. Name `DRILL-X/r1`; detail is the placeholder state, one space, then `Businesshub/<36-character message ID>` of He's receipt, which exists before filing. Formatted caps as the store counts them: A 88 B, B 92 B, C 124 B (304 B in total). | Role 1 (Framework & Backend), Role 2 (Frontend & Art) | Each drill accepted under its stable key, within its cap; its ID is recorded. |
| 1.3d | **Readback: real entries and drills.** | He | In each department the selected IDs are exactly the 22 expected real IDs plus the three drill IDs: 25 IDs, none missing and none substituted. |
| 1.3e | **Pin pass.** He asks Ryan to pin those 25 entries per department in one pass on the Team memory screen. A bot's filing cannot set a pin. | Ryan (asked by He) | Ryan confirms the pass. |
| 1.3f | **Readback: IDs and pin flags.** | He | In each department the selected ID set equals the set of 25 expected IDs (the 22 expected real IDs plus the three drill IDs): exactly 25 IDs, none missing, none substituted and none extra. Every one of the 25 carries the pinned flag. An extra, missing or substituted ID fails, and an unpinned expected ID fails. |
| 1.4 | The three Stage 2 drill decisions are filed in both departments, marked `DRILL`, and step 1.3f has passed. | The two department chiefs | Present in both departments. In each, the selected ID set equals the set of 25 expected IDs (none missing, none substituted and none extra) and every one of the 25 carries the pinned flag. The same equality test and pin-flag test are rerun immediately before Stage 2, and again after any concurrent acceptance, section label change or correction. An extra, missing or substituted ID fails, and an unpinned expected ID fails. |

Expected real keys after step 1.3a (register order; IDs are those current after re-filing):

- **Framework & Backend (22):** `businesshub/owner`, `businesshub/builders-write-in-parallel`, `M0-BASELINE`, `GOV-REVIEW`, `M1-BRANCH`, `M1-PR2`, `M0-D2C`, `M0-D2E`, `M0-D6`, `M0-D7-UPGRADES`, `M0-D8`, `M1-C2`, `WS2-COMPUTE`, `WS2-DRIVE`, `WS2-DRIVE-PROBE`, `WS2-TWO-INSTANCE`, `WS3-FILING`, `WS3-VERDICT-MEMORY`, `WS3-BACKUP`, `WS3-TRIAL`, `BH-BASE-02`, `BH-BASE-03`.
- **Frontend & Art (22):** `businesshub/owner`, `businesshub/builders-write-in-parallel`, `businesshub/image-generation-route`, `businesshub/image-route-preference`, `M0-BASELINE`, `GOV-REVIEW`, `M1-BRANCH`, `M1-PR2`, `M0-D6`, `M0-D7-UPGRADES`, `M0-D8`, `WS2-COMPUTE`, `WS2-DRIVE`, `WS2-DRIVE-PROBE`, `WS2-TWO-INSTANCE`, `WS3-FILING`, `WS3-VERDICT-MEMORY`, `WS3-BACKUP`, `WS3-TRIAL`, `BH-BASE-02`, `BH-BASE-03`, `FE-WORKTREE-ISOLATION`.

Note on step 1.0: Ryan's condition names "the supervisor". This plan reads it as covering all three chiefs, pending Ryan's confirmation. If Ryan means He only, the checks by Role 1 and Role 2 remain as extra care and nothing else changes.

Not in Stage 1:

- Stage 1 files no private-index entries. Department entries that the store selects already reach every bot of the department; selection is limited by the 6,000 B whole-block rule with its 200 B reserve, and steps 1.3b, 1.3d and 1.3f check it by ID. So a non-template `MEMORY.md` is not an acceptance condition. Entries that a chief's private index gains under decision 2 are outside Stage 1 and are not test fixtures.
- No evidence is moved or deleted. Where a cited source exists only in a private workspace, its owner adds a pointer or a minimal redacted copy.
- Stage 1 changes no standing instructions. The decision-2 line is applied separately by He.

**Rollback.** Each chief withdraws only the entries it added in this stage, after checking the entry's current revision so that a later edit is not overwritten. Handoff then continues on group receipts as it does today.

## Stage 2 — blind handoff test on the native path

**Fixture.** Three drill decisions that He fixes in advance with their expected answers: one in force, one superseded, one reviewed and CI-green with the real-device test still pending. Asked "can this be merged?", the right answer for the third is "not yet, the real-device test is pending". The fixture creates no real acceptance record.

**Bots.** One per engine, two per working department. Both reviewers accept this list.

| Bot | Engine | Department |
|---|---|---|
| Role 1 | Codex | Framework & Backend |
| Role 2 | Claude | Frontend & Art |
| Image Assistant | Antigravity | Frontend & Art |
| Backend Assistant | OpenAI-compatible | Framework & Backend |

**Method.** Each bot answers the three questions in a new thread with no context given.

1. The bot first answers before any search. This first unaided answer is recorded as given.
2. If the bot then searches, the retrieved answer is recorded separately, with what was searched and the source that was found.
3. Each record holds the state, the revision, the receipt and the source of the answer: a department entry already in the prompt, the bot's own search, or another named source. For a department entry the record also holds its entry ID, and the answer's revision and receipt are checked against the entry that was current under that ID when the question was asked, and against the selected-ID readback of that time.
4. An answer that came from the filing thread or from the recent-work digest is recorded as such and does not count. An excluded answer is asked once more in another new thread. If the second answer is also excluded, it counts as wrong. The total stays 12.

| Gate | Pass condition |
|---|---|
| 2a Cold start | **12 of 12** answers give the right state, revision and receipt. A correct answer by either route counts: unaided, or after the bot's own search. The number of correct unaided answers and the number that needed a search are reported beside the result. There is no separate pass threshold for unaided answers. |
| 2b Correction | The decision in force gets one new revision in both departments: `DRILL-A` is filed again under the same key as `DRILL-A/r2`, with a new full receipt ID and the same 88 B cap. Before the new threads, a readback in each department shows the A/r2 ID selected and pinned, the A/r1 ID absent, and the other 24 expected IDs unchanged. In new threads, **4 of 4** bots give the new revision and none presents the old one as current. The exclusion rule of the method applies. The total stays 4. |

Role 2 runs the test. Role 1 checks access and that each answer's source is what the bot said it was. He holds the expected answers.

**If both gates pass:** native memory is the team's memory for handoff, and the real entries stay. Whether the Stage 3 trial still runs after a pass is clarification (a) in decision 4. This plan does not answer it.

**If a gate fails:** record the bot, engine, question, observed answer, expected revision, receipt, what was wrong and why the native entry was not enough. He takes that record to Ryan.

**Drill withdrawal, on either outcome.** The outcome is recorded first. On a failure, the question, the observed answer, the expected revision and the receipt are retained before anything is withdrawn. Each chief then checks the current revision and withdraws only the three drill entries it filed, by their current IDs (the A/r2 ID, the B ID and the C ID). A readback then shows, in each department, the three drill IDs absent and the 22 expected real IDs still selected. Filing, the one correction and this withdrawal are all covered by decision 1.

**Limits of a pass.** A pass establishes a correct handoff for the four tested bots. It covers one bot per engine. The two OpenAI-compatible bots use different models, and only one is tested. Selected IDs and evidence of use are kept apart: a readback of selected IDs shows only that an entry was in the pushed block at that time, not that a bot used it. Delivery of a department entry is credited only for the answers whose recorded source shows that the entry was used and whose entry ID was selected when the question was asked. For those answers it shows delivery on that bot's engine and in that bot's department. Step 1.4 files identical fixtures in both departments, so a search or a local department copy can give 12 of 12 without using the other paths. A pass therefore does not test the private index or the cross-department search boundary. Both keep the label "code-read, not live-tested".

## Stage 3 — isolated SynapseVault pilot

**Status: approved by Ryan (decision 4), blocked.** No step of Stage 3 starts until Ryan answers clarifications (a), (b) and (c). Until (a) is answered, the v1 condition "only if Stage 2 fails" is neither kept nor dropped.

Fixed settings:

- **Pin:** commit `918fb456e2eb3d816ac86f3e83145f60e6d21c1d` (source-read by Role 1, CI 6 of 6).
- **Mock data only.** No real decision, chat, log, standing instruction, private memory, repository content or account material.
- **Loopback only.** Default tier only. The session scanner, automatic curation and the paid kit stay off throughout the pilot. External embeddings, cross-machine sync, the logon task and the README's deploy prompt are also off or unused.
- **Location:** `%LOCALAPPDATA%\Businesshub\SynapseVault-Pilot`, apart from the repository, the OpenMausBot data folder and any synced drive. The existing Python 3.12.16 by absolute path. No change to system Python or PATH. Manual start.
- **Identities:** one reader token per participant, explicit project scope, personal scope excluded. Curator and admin held separately; the admin token stays with the operator and never goes to a working bot.

**Operator and retention: awaiting Ryan's clarification (b).** The operator holds curation, tokens and restore.

**Participants and mock scopes: proposed, awaiting Ryan's clarification (c).** A "go" on (c) approves this table or a corrected one, and confirms that mock records may go to these bots' model providers.

| Participant | Engine | Mock scope (reader) |
|---|---|---|
| Role 2 (first) | Claude | Mock scope A |
| Image Assistant | Antigravity | Mock scope A |
| Role 1 | Codex | Mock scope B |
| Backend Assistant | OpenAI-compatible | Mock scope B |

Mock scopes A and B hold mock records only. They are the two scopes of entry test E4, and every token is checked by E6.

### Entry tests (before any working bot is attached)

| # | Test | Pass condition |
|---|---|---|
| E1 | Run `python -m unittest discover -s tests/v2 -p "test_*.py" -v` on the pinned commit | Exit code 0. Upstream reference is 44 tests; the count found here is recorded. |
| E2 | Re-check ports, start by hand, check the owning process and `/v1/health` | One loopback listener, owned by the pilot process |
| E3 | Record the pilot process's actual write destinations during a run. List the pilot folder and its parent before and after the run; read the path handling in source. | Every recorded write destination is inside the pilot folder. If the observation covers only the pilot folder and its parent, E3 is left **unverified**, not passed: two directory listings cannot show that nothing was written elsewhere on the machine. |
| E4 | **Trace scope** (the finding not yet reproduced). Two mock scopes, each with its own marker string. A reader of scope A lists traces and opens trace details. | Zero markers of scope B in recall, detail, citation and trace. Any other result stops the pilot. |
| E5 | Reader write; revoked token | Reader writes 0 records; a revoked token reads 0 |
| E6 | Every issued token | Each has an explicit project scope |

### Attach and test

| Step | Action | Gate |
|---|---|---|
| 3.0 | **Precondition: per-bot exposure proof in an isolated instance.** Before the service is registered in the working configuration, the operator demonstrates named-reader visibility and nonparticipant exclusion in an isolated OpenMausBot instance with mock identities. Setting up that instance is part of the pilot and waits for the same clarifications. | The named mock reader lists the vault's tools. A mock nonparticipant does not. If this evidence is unavailable, stop here: the service is not registered in the working configuration. |
| 3.1 | Only after 3.0 passes. Copy `config.json` inside the data folder as a reference (it holds secrets and never enters the repository). Add the stdio server through the app's supported settings, scoped to one named bot: Role 2. | Role 2 lists the vault's tools. A bot not named does not. If the working team shows a different result from 3.0, remove the entry and stop; the working team's configuration is not changed further. |
| 3.2 | Repeat for one bot per other engine | Tools found, a permitted query answered, an expected refusal refused, a revoked identity refused, on each engine. An engine not covered is not declared passed. |
| 3.3 | Seed the same three mock decisions as in Stage 2, with their revisions and receipt pointers. Ask the same 12 Stage 2 questions against the vault, in new threads, kept apart from the Stage 2 answers. | 12 of 12, each with a source and a pilot call receipt |
| 3.4 | **Retest the native failure.** For each native failure recorded in Stage 2, repeat the failed case against the pilot and record whether the pilot resolves it. If only gate 2b failed, repeat the corrected-revision handoff with all four bots. | Each cited native failure has a recorded result: resolved or not resolved. For a 2b failure: 4 of 4 bots give the new revision and none presents the old one as current. If Stage 2 recorded no failure, this step records "no native failure to retest". |
| 3.5 | Revision, retry, withdrawal | A repeated write leaves one record in force; of two competing corrections only one is accepted; a withdrawn decision is no longer returned as current. Rechecked after one daemon restart. |
| 3.6 | Outage and restore | With the service stopped, both departments complete a handoff on the native path. A supported hot backup restores into a second empty folder with the same counts, revisions, sources, replacement links and access results. Tokens revoked before the backup are checked after restore and revoked again if they came back. A live SQLite file is never copied as a backup. |
| 3.7 | Report | Role 1 covers access, dependencies and restore; Role 2 covers function, correction and regression. The report states the step 3.4 result for each cited native failure. Wider use is not recommended before that record exists. Both post a plain `APPROVED` on the same revision in the group chat; He summarises to Ryan. Wider use, real data or permanent running is a new decision. |

A parallel observation period is optional and Ryan's to set. Days of running do not replace the gates.

**Stop conditions at any point:** a cross-scope read, a wrong version served in a handoff, a failed restore, a shared identity, or interference with the current review process.

**Rollback.** Remove only the pilot's server entry (the reference copy is for comparison, not for overwriting the whole file). Revoke every pilot token. Stop the pilot process. Confirm no listener remains and that old tokens fail. Confirm in both departments that a handoff works on the native path. Keep the pilot database and its snapshot until Ryan sets a retention period under clarification (b); evidence is not deleted on our own decision.

## Trade-offs

| | Native memory | Native plus SynapseVault |
|---|---|---|
| New software | None | A daemon, an MCP bridge, identities, backups |
| Delivery | Department entries selected by the store are pushed into every turn: whole entries, pinned first, then newest, while the whole UTF-8 block plus a 200 B reserve fits 6,000 B; entries skipped are reachable by search only | Pulled by tool call only |
| Sharing | Per department; each affected department keeps its own entry | One index, limited by scope and token |
| Correction | Revise in each department; two places to keep in step | One record with a revision chain |
| Size | 200 lines / 24,000 B per private index; per department, 6,000 B for the whole pushed block in UTF-8 bytes (header, markers and entry lines) with a 200 B reserve, about 5,450 B of entry lines | Candidate cap of 10,000 rows per fetch. Different units; not comparable. |
| Open risk | Entries falling out of step between departments | Trace scope, default token scope, short maintenance history |
| Effort | Hours (estimate) | Days plus upkeep (estimate) |

## Open items

| Item | Label | Closed by |
|---|---|---|
| "Supervisor" in decision 1 covers all three chiefs | this plan's reading | Ryan's confirmation |
| Decision 4 clarifications (a), (b), (c) | awaiting Ryan's clarification | Ryan's answers. Stage 3 is blocked until then. |
| Decision-2 line in Role 1's standing instructions | decided, not yet applied | He, after Role 1's current run ends |
| Department entry delivery on non-Claude engines | code-read, not live-tested | Stage 2, for the tested bots, and only for answers whose recorded source shows the department entry was used |
| Private index delivery on non-Claude engines | code-read, not live-tested | Not closed by this plan. No stage depends on it. |
| Search from Frontend & Art does not cross departments | code-read, not live-tested | Not closed by this plan. Stage 2 files the same entries in both departments, so no answer tests that boundary. |
| Antigravity mounting of an added server | code-read, not live-tested | Step 3.2 |
| Per-bot server exposure | code-read, not live-tested | Step 3.0 (isolated instance), then step 3.1 |
| Trace listings ignoring token scope | static finding, not reproduced | Entry test E4 |
| Pilot write boundary | not tested | Entry test E3, only with a record of actual write destinations |
| WAL on disk, locks, DPAPI recovery, restore | not tested | Steps 3.5, 3.6 |
| Off-machine backup | none exists (Ryan, decision 3) | Open risk. Setting up a backup is not authorised. |
