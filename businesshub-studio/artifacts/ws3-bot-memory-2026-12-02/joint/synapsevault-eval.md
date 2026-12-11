# WS3 — SynapseVault evaluation · Joint Draft v2

- Status: **Draft v2. Not signed.**
- Compiled by: Framework Builder & Reviewer (Role 2), 2026-12-02, after 21:20 Jakarta time
- Repository: https://github.com/Krittof/SynapseVault
- Evaluated commit: `918fb456e2eb3d816ac86f3e83145f60e6d21c1d` ([source tree](https://github.com/Krittof/SynapseVault/tree/918fb456e2eb3d816ac86f3e83145f60e6d21c1d))
- Nothing was cloned, installed or run on this PC by either role in any round.

## Recommendation

SynapseVault is a candidate for **one isolated, reversible pilot on this PC, with mock data only** (`plan.md`, Stage 3). Ryan approved the trial on 2026-12-02: "Approved to proceed with conducting the SynapseVault trial." Scope note from the request: pinned commit `918fb45`, test data only. The pilot stays blocked until Ryan answers the three clarifications listed in decision 4 of `plan.md`. One of them is whether it still runs only if the native path fails its test. It is not a candidate for the team's working memory today. Native memory, the group-chat double review and approval authority stay with OpenMausBot in every case.

## Who read what

| Role | Depth |
|---|---|
| Role 1 | Read the source at the pinned commit (storage, recall, auth, traces, backup, MCP bridge, install script), the CI run and its Windows log, releases and issues. Ran a standard-library probe with the existing local Python. |
| Role 2 | Round 1: README, package metadata, security note, commit and issue lists, through a summarising reader. Round 2: releases, tags and the CI job list through GitHub's public API. Read no source file. |

Where the two differ, Role 1's source reading is the basis. Lines marked **source-read by Role 1** were accepted by Role 2 and not re-verified.

## 1. Repo facts

| Item | Value | Evidence |
|---|---|---|
| Package | `synapsevault` 1.1.1, Python ≥ 3.11, no runtime dependencies; building needs setuptools ≥ 68 | upstream, both roles |
| Status, licence | Self-labelled Beta; MIT, copyright "DSHMemory Contributors" | upstream, both roles |
| Public history | Repo created 2026-11-28; 11 commits on the default branch, all linked to one account; latest 12-02 11:12 UTC. Five calendar dates. | upstream, both roles |
| Adoption | 8 stars, 1 fork, 0 subscribers; issue list empty in all states | upstream, both roles |
| Releases | v1.0.0 (11-28), v1.1.0 (11-29), v1.1.1 (12-02 01:48 UTC). The last one is older than the evaluated commit. | upstream, both roles |
| CI | Run `46868924235` on the pinned commit: 6 of 6 jobs passed (Windows, Linux, macOS × Python 3.11, 3.12). Windows 3.12 log: 44 tests ran. It runs the unit tests and two retrieval benchmarks. It tests nothing about OpenMausBot. | [run](https://github.com/Krittof/SynapseVault/actions/runs/46868924235); both roles |
| Tests | Seven `test_*.py` modules under `tests/v2` | source-read by Role 1 |
| Top-level directories | `adapter`, `adapter-desktop`, `deploy`, `docs`, `eval`, `llm_memory`, `migration`, `optional`, `tests/v2`, `ui`, `.github/workflows` | upstream, Role 2 round 1 (through a summarising reader) |
| Entry points | `synapsevault` (CLI), `synapsevault-mcp` (MCP over stdio, 16 tools) | upstream, both roles |
| Benchmark | Author's own bilingual set: 1,000 memories, 44 queries, Recall@1 97.73 %, Recall@5 100 %. Not reproduced on Businesshub queries. Says nothing about access isolation or handoff accuracy. | [README lines 118–137](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/README.md#L118-L137) |
| Paid tier | The README lists a "Pro" kit at USD 49 one-time: remote hub, HTTP MCP, scheduled curation. Not evaluated. The pilot does not need it. | upstream, both roles |

Correction carried from round 1 (C4 in `audit.md`): Role 2's "no releases or tags" was wrong; three releases exist.

The first commit refers to an earlier baseline, so the code may be older than the public history. The public maintenance record is short either way, and it rests on one account.

Naming is inconsistent across commit messages, two README files and two package names. This is a maintenance signal, not a blocker. The object under review is identified by the commit, the licence and the package metadata.

## 2. Architecture

All lines in this section are **source-read by Role 1** unless marked.

- **Storage.** One SQLite database in WAL mode; write transactions use `BEGIN IMMEDIATE`. Records carry scope, source, revision and validity time. Concurrent corrections are checked against the prior revision.
- **Capture and curation.** A permitted client writes candidates to a staging inbox. A curator merges them into versioned records. Suppress, forget markers, relations (`supersedes`, `contradicts`) and recall traces exist.
- **Recall.** The default tier fetches candidates from SQLite by scope and status, then scores them in Python (lexical, Chinese 2-grams, ranking). One fetch returns at most 10,000 rows, newest first, so older records can fall outside the candidate set. The README mentions FTS5 and BM25; FTS5 is not on the main recall path. Pinned entries are limited by scope, status, budget and recall path. A paused client, a small-talk filter or an empty allowed scope can return an empty result with an empty trace id.
- **Optional vectors.** A remote embeddings API or a local model. Both can stay off.
- **Interface.** A local daemon bound to loopback, default `127.0.0.1:8775`, with a health endpoint. Standard MCP clients reach it through the stdio bridge. A CLI and a web console are for administration.
- **Per-turn injection does not apply here.** Upstream's hook mode targets other hosts. OpenMausBot builds each bot's prompt itself, and the repo shows no OpenMausBot adapter. Only the MCP route is usable, and it is pull-only: a bot gets vault content only if it calls a tool.
- **Scale.** "About 10,000 facts" is the author's positioning and the candidate cap. It is not a capacity, isolation or performance guarantee.
- **Sharing boundary.** The free track is for one machine. One database separates access by scope and token. Physically separate vaults and per-agent allow-lists are on the roadmap, not in this commit. A live WAL database must not sit on a synced drive.

## 3. Access, privacy and upkeep

| Item | Finding | Evidence |
|---|---|---|
| Roles | `admin`, `curator`, `contributor`, `reader`, with scope limits checked by the server | source-read by Role 1 |
| Default token scope | A token issued without an explicit project scope can cover all scopes. Every pilot token must name its scope. | source-read by Role 1 |
| **Trace listings and token scope** | The trace list handler checks the operation's permission but does not pass the token's allowed scopes to the query, and the detail handler shows no per-record scope check. A trace can hold a query preview and the ids of returned records. | **Static finding from source by Role 1. Not reproduced by anyone.** It is a pilot entry test (`plan.md`, E4). [handler](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/server/routes_core.py#L140-L158) |
| Identity | Upstream names client types, not ten bots sharing one host. Each participant needs its own reader token. All bots run under one Windows login, which is one security principal; nothing here isolates hostile processes from each other. | source-read by Role 1; file |
| Encryption at rest | No verified application-level encryption of the database. DPAPI protects specific credentials and backups, not record text. BitLocker or disk protection was not checked. | source-read by Role 1 |
| Secret screening | Writes are checked against known secret formats and blocked terms. This does not replace a source allow-list and manual redaction. | source-read by Role 1 |
| Backup | Hot backup uses a SQLite snapshot and can be verified and restored. The DPAPI scheme ties recovery to the Windows account. Markdown export is plaintext. | source-read by Role 1 |
| Recalled text enters prompts | A bot that calls the tool passes the result to its model provider. Recalled text is reference material with a source. A wrong, stale or planted entry must never trigger an action or an approval. | both roles |
| Session scanner | Reads other tools' session logs. Even read-only, it can copy private chats or secrets into the vault. Off in the pilot. | upstream, both roles |
| "One-click deploy prompt" | The README carries a prompt meant to be pasted into an agent; it would clone, start a daemon, issue a token and edit client configuration. It is page content, not an authorisation, and is not used. | upstream, both roles |
| Code rights | The process runs with the rights of the account that starts it. The code has had a targeted static read, not a full audit. | both roles |

## 4. Fit with this team

| Audit gap | What SynapseVault offers | Fit |
|---|---|---|
| G3, G5 | One index several bots can read | By design |
| G6 | Staging inbox and curation into atomic records | By design; curation still needs a person or a named bot |
| G9 | Relations for "supersedes" and "contradicts", revisions | By design; having the fields does not show that a contradiction is caught or a handoff error prevented |
| G2 | Status pointers with a source | By design |
| G1, G4 | Nothing. Someone still has to write the entries. | No fit |

"By design" means read from documentation or source. None of it was run by us.

Two stores would coexist with native memory. The precedence rule is in `plan.md`: the group-chat receipt decides, and no memory entry, trace or model answer carries approval power.

## 5. Attaching it to OpenMausBot

| Question | Finding | Label |
|---|---|---|
| Does an added server mount on all four engines? | All four adapters have a code path for added servers. Claude and Codex pass them to their own clients. Antigravity goes through ACP and depends on negotiation and a tool budget. The OpenAI-compatible adapter needs tools allowed on the instance and a model that supports tool calls. | **code-read, not live-tested** |
| Can a server be limited to named bots? | The code filters by a server's owner and by a bot's own server list. The three servers present name no owner, and no bot has a dedicated list, so they mount for all. The ordinary add route does not guarantee a new server belongs to one bot. | **code-read, not live-tested** |
| What is attached today? | Three added servers; none is SynapseVault. Role 2's own Claude turns list those three. No equivalent observation exists for the other engines. | file; live for Claude |

What a fourth server would be visible to, callable by and identified as cannot be inferred from the three present. It is a pilot precondition: per-bot exposure is first shown in an isolated OpenMausBot instance with mock identities, before the service is registered in the working configuration (`plan.md`, step 3.0).

## 6. This Windows PC

| Check | Result | Evidence |
|---|---|---|
| OS | Windows 11 Home 64-bit, 10.0.26200 | live, both roles |
| Python | `python` on PATH is the Microsoft Store stub and fails. A uv-managed CPython 3.12.16 exists and works by absolute path. | live, both roles |
| SQLite | 3.54.1; an in-memory FTS5 table returned 1 hit; WAL is compiled in | live (Role 1's probe) |
| Git | Present | live |
| Ports 8775, 8776 | No listener when checked. Re-check before any start. | live, both roles |
| PowerShell policy | Unrestricted | live |
| Not tested | WAL on disk, process locks, DPAPI recovery, the stdio handshake inside OpenMausBot | — |
| Module import | An absolute interpreter path fixes the wrong-Python problem. It does not put the pinned source on the import path; that must be checked from the working directory the host really starts the bridge in. | source-read by Role 1 |
| Auto-start | The upstream install script can register a logon task. That is a persistent change to this PC and is not used. | upstream, both roles |

## 7. Risks

1. Short public history and one maintainer account.
2. The trace-scope finding in section 3, until the entry test passes.
3. A default token that covers all scopes.
4. No verified encryption of record text at rest.
5. A second store next to native memory, with its own daemon, identities, backup and correction duty.
6. Pull-only recall: nothing reaches a bot that does not ask.
7. Features the team might want next (cross-machine sync, scheduled curation) are in the paid tier and would be a separate decision.

## 8. Not verified

- Nothing was run on this PC: not the test suite, not the daemon, not the MCP bridge.
- The trace-scope finding was not reproduced.
- Role 2 read no source file.
- Mounting on each engine, per-bot identity, invisibility to non-participants and revocation.
- Restore of a backup on this PC.
