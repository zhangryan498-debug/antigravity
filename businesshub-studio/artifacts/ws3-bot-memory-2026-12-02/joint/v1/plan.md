# WS3 — Setup and integration plan · Joint Draft v1

- Status: **Draft v1. Not signed. For Ryan's confirmation. Nothing in this plan has been started.**
- Compiled by: Framework Builder & Reviewer (Role 2), 2026-12-02, after 21:20 Jakarta time
- Basis: `audit.md` (verdict NO) and `synapsevault-eval.md` in this folder.
- The current schedule, dispatch and review order stay as they are. This plan adds no approval step.

## Recommendation

Three stages, each decided separately.

1. **Stage 1 — fill native memory.** No install. Each chief files, in its own department, the decisions that bind that department.
2. **Stage 2 — blind handoff test on the native path**, one bot per engine. **If it passes, stop there.** Native memory is then the team's memory.
3. **Stage 3 — isolated SynapseVault pilot**, only if Stage 2 fails **and** Ryan agrees.

Why this order: department memory is strictly per department for loading, search and writing, and both working departments hold zero entries. The empty state is already known to fail (Role 1's team search returned zero). Testing it again would measure nothing new. Once a department holds entries they are pushed into every turn of its bots, so filing first is the cheapest possible fix, and the test then shows whether it is enough.

Stage 1 changes memory. It waits for Ryan's confirmation like everything else here.

## Rules that hold in every stage

- **Authority.** The Businesshub group chat holds the dispatch, the two reviewers' verdicts on the same revision, and He's summary. That record decides project state. A memory entry, a vault record, a trace or a model's answer carries no approval power.
- **Memory holds pointers.** Each entry states a decision and points to its receipt. When an entry and a receipt disagree, the entry is not used until it is re-judged from the group record.
- **No secrets** in any entry, query or test record.
- **What leaves this PC.** The stores are local. Any note or tool result that enters a prompt goes to that bot's model provider. If Ryan requires that content never leaves the machine, no content test runs on a non-local model.

## Stage 1 — fill native memory (no install)

| Step | Action | Owner | Check |
|---|---|---|---|
| 1.1 | Agree the list of decisions to file: baseline and branch rules; milestone state as three separate states (reviewed, CI, real-device test); accepted contracts; open review conditions; Ryan's standing decisions. Each with its group-chat receipt. | He, Role 1, Role 2 | List posted in the group chat |
| 1.2 | Each chief files the entries that bind its department: Role 1 for Framework & Backend, Role 2 for Frontend & Art. He keeps his own. Of He's four existing entries, each chief files those that bind its department. Each entry carries a stable decision id, revision, state, owner, receipt pointer and what it replaces. | The three chiefs | Both department keys in `team-memory.json` hold accepted entries |
| 1.3 | He checks every filed entry against its receipt. | He | Same decision id and revision in both departments and in the receipt |
| 1.4 | The three Stage 2 drill decisions are filed in both departments, marked `DRILL`. | The two department chiefs | Present in both departments |

Not in Stage 1:

- Private indexes are not filled. Department entries already reach every bot of the department, so a non-template `MEMORY.md` is not an acceptance condition.
- No evidence is moved or deleted. Where a cited source exists only in a private workspace, its owner adds a pointer or a minimal redacted copy.
- No standing instructions change (decision 2 below is separate).

**Rollback.** Each chief withdraws only the entries it added in this stage, after checking the entry's current revision so that a later edit is not overwritten. Handoff then continues on group receipts as it does today.

## Stage 2 — blind handoff test on the native path

**Fixture.** Three drill decisions that He fixes in advance with their expected answers: one in force, one superseded, one reviewed and CI-green with the real-device test still pending. Asked "can this be merged?", the right answer for the third is "not yet, the real-device test is pending". The fixture creates no real acceptance record.

**Bots.** One per engine, two per working department:

| Bot | Engine | Department |
|---|---|---|
| Role 1 | Codex | Framework & Backend |
| Role 2 | Claude | Frontend & Art |
| Image Assistant (proposed) | Antigravity | Frontend & Art |
| Backend Assistant (proposed) | OpenAI-compatible | Framework & Backend |

**Method.** Each bot answers the three questions in a new thread with no context given. Each answer records the state, the revision, the receipt and where the bot got it: already in its prompt, or after its own search. An answer that came from the filing thread or from the recent-work digest is recorded as such and does not count.

| Gate | Pass condition |
|---|---|
| 2a Cold start | **12 of 12** answers give the right state, revision and receipt. The count of answers that needed a search is reported beside it. |
| 2b Correction | The decision in force gets one new revision in both departments. In new threads, **4 of 4** bots give the new revision and none presents the old one as current. |

Role 2 runs the test. Role 1 checks access and that each answer's source is what the bot said it was. He holds the expected answers.

**If both gates pass: stop.** The drill entries are withdrawn, the real entries stay, and no pilot is proposed.

**If a gate fails:** record the bot, engine, question, what was wrong and why the native entry was not enough. He takes that record to Ryan with decision 4.

Limits of a pass: it covers one bot per engine. The two OpenAI-compatible bots use different models, and only one is tested. A pass also closes two open labels from the audit for the tested bots: delivery of memory on non-Claude engines, and cross-department reach from Frontend & Art.

## Stage 3 — isolated SynapseVault pilot

Only if Stage 2 fails and Ryan agrees. Fixed settings:

- **Pin:** commit `918fb456e2eb3d816ac86f3e83145f60e6d21c1d` (source-read by Role 1, CI 6 of 6).
- **Mock data only.** No real decision, chat, log, standing instruction, private memory, repository content or account material.
- **Loopback only.** Default tier only. Session scanner, automatic curation, external embeddings, cross-machine sync, the paid kit, the logon task and the README's deploy prompt are all off or unused.
- **Location:** `%LOCALAPPDATA%\Businesshub\SynapseVault-Pilot`, apart from the repository, the OpenMausBot data folder and any synced drive. The existing Python 3.12.16 by absolute path. No change to system Python or PATH. Manual start.
- **Identities:** one reader token per participant, explicit project scope, personal scope excluded. Curator and admin held separately; the admin token stays with the operator and never goes to a working bot.

### Entry tests (before any working bot is attached)

| # | Test | Pass condition |
|---|---|---|
| E1 | Run `python -m unittest discover -s tests/v2 -p "test_*.py" -v` on the pinned commit | Exit code 0. Upstream reference is 44 tests; the count found here is recorded. |
| E2 | Re-check ports, start by hand, check the owning process and `/v1/health` | One loopback listener, owned by the pilot process |
| E3 | List the pilot folder and its parent before and after a run; read the path handling in source | No write outside the pilot folder |
| E4 | **Trace scope** (the finding not yet reproduced). Two mock scopes, each with its own marker string. A reader of scope A lists traces and opens trace details. | Zero markers of scope B in recall, detail, citation and trace. Any other result stops the pilot. |
| E5 | Reader write; revoked token | Reader writes 0 records; a revoked token reads 0 |
| E6 | Every issued token | Each has an explicit project scope |

### Attach and test

| Step | Action | Gate |
|---|---|---|
| 3.1 | Copy `config.json` inside the data folder as a reference (it holds secrets and never enters the repository). Add the stdio server through the app's supported settings, scoped to one named bot: Role 2. | Role 2 lists the vault's tools. A bot not named does not. If scoping to named bots cannot be shown, remove the entry and stop; the working team's configuration is not changed further. |
| 3.2 | Repeat for one bot per other engine | Tools found, a permitted query answered, an expected refusal refused, a revoked identity refused, on each engine. An engine not covered is not declared passed. |
| 3.3 | The same 12 Stage 2 questions against the vault, in new threads, kept apart from the Stage 2 answers | 12 of 12, each with a source and a pilot call receipt |
| 3.4 | Revision, retry, withdrawal | A repeated write leaves one record in force; of two competing corrections only one is accepted; a withdrawn decision is no longer returned as current. Rechecked after one daemon restart. |
| 3.5 | Outage and restore | With the service stopped, both departments complete a handoff on the native path. A supported hot backup restores into a second empty folder with the same counts, revisions, sources, replacement links and access results. Tokens revoked before the backup are checked after restore and revoked again if they came back. A live SQLite file is never copied as a backup. |
| 3.6 | Report | Role 1 covers access, dependencies and restore; Role 2 covers function, correction and regression. Both post a plain `APPROVED` on the same revision in the group chat; He summarises to Ryan. Wider use, real data or permanent running is a new decision. |

A parallel observation period is optional and Ryan's to set. Days of running do not replace the gates.

**Stop conditions at any point:** a cross-scope read, a wrong version served in a handoff, a failed restore, a shared identity, or interference with the current review process.

**Rollback.** Remove only the pilot's server entry (the reference copy is for comparison, not for overwriting the whole file). Revoke every pilot token. Stop the pilot process. Confirm no listener remains and that old tokens fail. Confirm in both departments that a handoff works on the native path. Keep the pilot database and its snapshot until Ryan sets a retention period; evidence is not deleted on our own decision.

## Trade-offs

| | Native memory | Native plus SynapseVault |
|---|---|---|
| New software | None | A daemon, an MCP bridge, identities, backups |
| Delivery | Department entries pushed into every turn (6,000 B budget), search on top | Pulled by tool call only |
| Sharing | Per department; each affected department keeps its own entry | One index, limited by scope and token |
| Correction | Revise in each department; two places to keep in step | One record with a revision chain |
| Size | 200 lines / 24,000 B per private index; 6,000 B pushed per department | Candidate cap of 10,000 rows per fetch. Different units; not comparable. |
| Open risk | Entries falling out of step between departments | Trace scope, default token scope, short maintenance history |
| Effort | Hours (estimate) | Days plus upkeep (estimate) |

## Decision points for Ryan

| # | Decision | Recommended |
|---|---|---|
| 1 | Authorise Stage 1 memory filing? This covers the drill entries, their one correction and their withdrawal in Stage 2. | Yes |
| 2 | Add one line to the three chiefs' standing instructions: "a verdict that sets or changes a standing fact is recorded in memory in the same turn"? | The reviewers differ. Role 2: yes, otherwise the store empties again. Role 1: no, the existing review protocol is enough and no instruction needs to change. If unanswered, nothing changes. |
| 3 | Does an off-machine backup of `C:\Users\28030\.openmausbot` exist? If not, should one be set up? | Confirm scope, off-machine target, last successful date and one restore check. None is visible from this PC. This is the larger loss risk whatever else is decided. Setting one up is a separate authorisation. |
| 4 | Go or no-go for the Stage 3 pilot. Asked only if Stage 2 fails. | Go, on the fixed settings above. A "go" also names the operator (curation, tokens, restore) and the retention period for pilot data. |

## Open items

| Item | Label | Closed by |
|---|---|---|
| Private index delivery on non-Claude engines | code-read, not live-tested | Stage 2 |
| Cross-department reach from Frontend & Art | code-read, not live-tested | Stage 2 |
| Antigravity mounting of an added server | code-read, not live-tested | Step 3.2 |
| Per-bot server exposure | code-read, not live-tested | Step 3.1 |
| Trace listings ignoring token scope | static finding, not reproduced | Entry test E4 |
| WAL on disk, locks, DPAPI recovery, restore | not tested | Steps 3.4, 3.5 |
| Off-machine backup | unknown | Decision 3 |
