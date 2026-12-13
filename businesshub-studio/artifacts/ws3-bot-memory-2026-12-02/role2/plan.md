# WS3 — Setup and integration plan (Role 2, independent version, round 1)

For Ryan's confirmation. Nothing in this plan has been started.

- Basis: `audit.md` (verdict NO) and `synapsevault-eval.md` in this folder.

## Recommendation

Do two things in order, and decide them separately.

1. **Stage A — fill the memory the team already has.** No install. This closes the drift risk on its own and is needed whatever store is used.
2. **Stage B — pilot SynapseVault in isolation**, pinned to one commit, after a code read. Adopt it for the team only if the pilot passes the gates below.

Reason for the order: the audit found an empty store, not a missing one (9 of 10 MEMORY.md files are templates). SynapseVault does not make bots write memory, and it is 5 days old with one author. Putting it first would add a second empty store and unreviewed code to every bot.

## Requirements

| # | Requirement | Stage A | Stage B |
|---|---|---|---|
| R1 | A bot starting a new session knows current project state without searching | Yes: MEMORY.md is loaded every session | Only if the bot calls the vault |
| R2 | Decisions reach every bot they bind | Partly: needs entries filed per section | Yes: one shared vault |
| R3 | A changed decision replaces the old one | Yes: supersede on one entry | Yes: `supersedes`, revisions, `as_of` |
| R4 | Every memory edit is auditable and revertible | Yes: journal with hashes | Yes: revisions and recall traces |
| R5 | Works on all four engines in use | Yes: already does | Unknown: needs test |
| R6 | No secrets in memory | By rule | By rule plus screening of "common" key formats |
| R7 | Nothing leaves this PC | Yes | Yes: loopback-only daemon |

## Trade-offs

| | Stage A only | Stage A + SynapseVault |
|---|---|---|
| New software | None | Unreviewed Python daemon + MCP server |
| Sharing across bots | By section, through team memory | One vault for all |
| Delivery to the bot | Pushed every session | Pulled by tool call |
| Capacity | 200 lines / 24 KB per bot, plus topic notes | Stated up to about 10,000 facts |
| Contradiction handling | Tidy pass, starts at 5 notes, never run yet | Built in |
| Sources of truth | One | Two, needs a precedence rule |
| Effort | Hours | Days, plus upkeep |
| Rollback | Revert entries from the journal | Remove MCP entry, stop daemon, delete folder |

## Compatibility on this machine

- Windows 11 Home 64-bit: listed as supported by the README.
- Python 3.11+: not on PATH (Store stubs only). CPython 3.12.16 managed by uv is present and can be called by absolute path. No new Python install is needed for a pilot.
- Ports 8775 and 8776 are free.
- Not yet known: whether that Python's SQLite has FTS5; whether an added MCP server mounts for Codex, Antigravity and OpenAI-compatible bots.

## Stage A — rollout (no install)

| Step | Action | Owner | Check |
|---|---|---|---|
| A1 | Agree a short list of what counts as durable: baseline and branch rules, current milestone state, accepted contracts, open conditions from reviews, standing decisions by Ryan | He, Role 1, Role 2 | List posted in the group chat |
| A2 | Each chief writes the entries for their section into team memory; each bot writes its own role-specific facts into its MEMORY.md. Verified facts only, no secrets | He, Role 1, Role 2, each bot | Both department keys in `team-memory.json` are non-empty; no MEMORY.md is 211 bytes |
| A3 | File each team decision under the section of the bots it binds, not only under He's | He | The Flow image-route entry is visible to Image Assistant in a fresh thread |
| A4 | Add one line to the review protocol: a verdict that sets or changes a standing fact is recorded in memory in the same turn | He proposes, Ryan confirms (SOUL.md change) | Line present in the three chiefs' instructions |
| A5 | Fresh-session test: open a new thread with each of three bots on different engines and ask for current M1 state and the branch rule, with no context given | Role 2 | Answers match the recorded entries |
| A6 | Move review evidence that verdicts cite out of private workspaces into `artifacts\` in the repo | Leads | Paths in verdicts resolve inside the repo |

Rollback for Stage A: each memory edit is in `memory-journal\<botId>.ndjson` with `canRevert: true`; team memory entries are removed the same way they were added. A4 is reverted by restoring the previous SOUL.md text.

## Stage B — SynapseVault pilot (only after Ryan says go)

| Step | Action | Gate to pass |
|---|---|---|
| B0 | Record the exact commit to pilot (today: `918fb45`). Read the source of the daemon, the MCP server, token handling and the session scanner | No network call other than loopback; no write outside its own data folder; scanner off by default |
| B1 | Clone that commit into its own empty folder outside the repo and outside `.openmausbot`. Run with the uv-managed Python by absolute path. No `pip install`, no scheduled task, no auto-start | Folder is self-contained |
| B2 | Run `python -m unittest discover -s tests/v2 -v` | 44 of 44 pass on this PC |
| B3 | Start the daemon on `127.0.0.1:8775` by hand. Confirm `/v1/health` and that it listens on loopback only | One loopback listener |
| B4 | Issue one `contributor` token and one `reader` token. Load 20–30 Stage A facts by hand. Leave the session scanner and the LLM curator off | Facts stored; recall returns them with a trace id |
| B5 | Back up `config.json`, add the MCP stdio server for **one** bot only (proposed: Role 2), restart | That bot lists the vault's tools |
| B6 | Repeat B5 for one bot on each other engine (Codex, Antigravity, OpenAI-compatible) | Tools mount on all four, or the pilot stops here |
| B7 | Run the A5 fresh-session test against the vault for one week, alongside native memory | Vault answers are at least as correct as native memory, with no stale fact served |
| B8 | Report to Ryan with results; propose team rollout or removal | Ryan decides |

Rules during the pilot:

- Native MEMORY.md and team memory stay the source of truth. The vault is a mirror; on conflict the native entry wins.
- No secrets, tokens or `.env` content in the vault. The vault file is not encrypted.
- Tokens are stored by the tool under DPAPI; they are never pasted into chat, files or the repo.
- The README's "one-click deploy prompt" is not used.

Rollback for Stage B: remove the SynapseVault entry from `mcpServers` (or restore the `config.json` backup from B5) and restart; stop the daemon process; delete the pilot folder and its vault file. No scheduled task or PATH change will exist to undo. Native memory is untouched throughout, so nothing is lost.

## Decision points for Ryan

| # | Decision | Recommended |
|---|---|---|
| D1 | Approve Stage A now? | Yes |
| D2 | Approve the one-line protocol addition (A4), which changes standing instructions? | Yes |
| D3 | Approve a Stage B pilot at all, given a 5-day-old single-author repo? | Yes, isolated, after B0 passes; otherwise wait for a tagged release |
| D4 | Which bot pilots first? | Role 2, then one bot per other engine |
| D5 | May the session scanner or the LLM auto-curator ever be turned on? | No during the pilot |
| D6 | Is the paid Pro kit ($49 one-time) in scope? | No; single-machine free track only |
| D7 | Is there an off-machine backup of `C:\Users\28030\.openmausbot`? If not, set one up? | Confirm; this is the larger loss risk either way |

## Open items the plan depends on

- Whether team memory filed under one section can be read by bots in another (audit, section 4).
- Whether added MCP servers mount on every engine (step B6 answers it).
- Source code of SynapseVault has not been read (step B0 answers it).
