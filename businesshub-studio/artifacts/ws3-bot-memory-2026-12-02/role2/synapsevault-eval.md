# WS3 — SynapseVault evaluation (Role 2, independent version, round 1)

- Repository: https://github.com/Krittof/SynapseVault
- Read: 2026-12-02, about 20:00 Jakarta time, signed out, read-only fetch
- Pages read: repo home and README, `commits/main`, `pyproject.toml`, `SECURITY.md`, issue list
- Nothing was cloned, installed or run.

## Summary

SynapseVault is a local memory store for coding agents: one SQLite file, a loopback-only daemon and an MCP server, written against the Python standard library. Its design fits the gaps in our audit on paper. It is five days old, has one author, no releases and no issue history, and none of its claims have been checked by us. It is suitable for an isolated pilot, not for the team's working memory today.

## 1. Repo facts

| Item | Value | Source |
|---|---|---|
| Description | "Local-first, zero-dependency Python 3.11+ unified memory library for multi-Agent AI workflows" | repo home |
| License | MIT | repo home, `pyproject.toml` |
| Stars / forks / watchers | 8 / 1 / 0 | repo home |
| Commits | 11, all by `Krittof`, branch `main` | `commits/main` |
| First commit | 2026-11-28 (`0428c14`, "freeze Track 1 baseline (llm-memory-local from dda4c01)") | `commits/main` |
| Latest commit | 2026-12-02 (`918fb45`, glama.json manifest) | `commits/main` |
| Releases / tags | none listed | repo home |
| Issues | 0 open, 0 closed | issue list |
| Package | `synapsevault` 1.1.1, `requires-python >=3.11`, `dependencies = []` | `pyproject.toml` |
| Classifier | "Development Status :: 4 - Beta" | `pyproject.toml` |
| Entry points | `synapsevault` (CLI), `synapsevault-mcp` (MCP stdio) | `pyproject.toml` |
| Tests | 44-test suite, `python -m unittest discover -s tests/v2 -v` | README |
| Top-level dirs | `adapter`, `adapter-desktop`, `deploy`, `docs`, `eval`, `llm_memory`, `migration`, `optional`, `tests/v2`, `ui`, `.github/workflows` | repo home |

## 2. Architecture (as the README describes it)

- **Store:** one local SQLite vault, WAL mode, FTS5 full-text index.
- **Flow:** capture (MCP `memory_capture`, a host bridge, manual import or an opt-in read-only session watcher) → secret and blocked-term screening → staging inbox → distillation into atomic memories (web console, a curator agent, or an opt-in LLM curator) → recall.
- **Recall:** BM25 over FTS5 with CJK 2-gram tokenising, one-hop relations, MMR reranking, plus `pinned` entries that are always included. Each recall writes a row to `recall_traces` and wraps its output in `<long_term_memory_context trace_id="…">`.
- **Lifecycle:** bi-temporal validity (`as_of`), revision chains, `supersedes` / `contradicts` relations, decay, suppress, tombstones.
- **Optional vector tiers:** an OpenAI-compatible embeddings API, or a local `llama-server` with a `.gguf` model. Default tier needs neither.
- **Two integration modes:** per-turn injection through a `hook-inject` CLI, and a 16-tool MCP stdio server. They can be combined.
- **Access control:** `lm2_…` tokens stored as SHA-256 hashes, four roles (`admin`, `curator`, `contributor`, `reader`), per-agent mount toggle that returns `403 client_unmounted`.
- **Network:** the daemon binds only to `127.0.0.1`, `localhost` or `::1`; other hosts are refused (`SECURITY.md`).
- **Stated sweet spot:** dozens to about 10,000 distilled facts per vault. Stated poor fits include full-codebase RAG and hosted sync.

## 3. Maturity and activity

| Signal | Reading |
|---|---|
| Age | 5 days of public history (2026-11-28 to 2026-12-02) |
| Bus factor | 1 author |
| Adoption | 8 stars, 1 fork, no issues, no external PRs visible |
| Releases | None. Installing means running `main` at some commit |
| Version history | Inconsistent: commit `d06c3ba` says "release SynapseVault v2.0.0", `8e3f960` then says "set initial public release version to 1.0.0", `pyproject.toml` says 1.1.1; the repo keeps both `README.md` and `README_V2.md`; the README calls the package `llm-memory-local` while `pyproject.toml` calls it `synapsevault` |
| Benchmarks | Self-reported and run on the author's own eval set (for example "99.78% token saving", "100% Recall@1 on 12 cross-agent queries"). Not reproduced by us |
| Commercial tie | A paid "llm-memory-hub Pro" kit ($49 one-time, sold on Gumroad) adds hub sync, HTTP MCP, a scheduled curator and deployment tooling. The free track is single-machine and loopback-only |
| CI | `.github/workflows` exists; run status was not checked |

The first commit says the code was frozen from an earlier private baseline, so the code is older than five days. The public track record is not.

## 4. Fit with this Bot team

| Audit gap | What SynapseVault offers | Fit |
|---|---|---|
| G3, G5: memory not shared across bots | One vault that every mounted agent reads | Good on paper |
| G6: logs are capture, not memory | Staging inbox plus distillation into atomic facts | Good on paper; distillation still needs a curator |
| G9: no contradiction handling | `supersedes` / `contradicts`, revisions, `as_of` | Good on paper |
| G2: project state not durable | `pinned` guardrail entries | Good on paper |
| G1, G4: bots do not write memory | Nothing. A vault is as empty as MEMORY.md is unless someone writes to it | No fit |

**How it would attach.** OpenMausBot accepts user-added MCP servers (`config.json` already lists three). SynapseVault's MCP stdio server would be a fourth. The per-turn injection mode does not apply: it targets hooks of Cursor, Claude Code, Codex and similar hosts, and OpenMausBot builds each bot's prompt itself.

**Open integration questions, none answered by the repo:**

1. Whether a user-added MCP server is mounted for bots on all four engines here (Claude, Codex, Antigravity, OpenAI-compatible). Unknown; needs a test.
2. Recall would be pull-only. A bot gets vault content only if it decides to call a tool. The native MEMORY.md is pushed every session. A pull-only store is weaker against drift unless standing instructions tell each bot to query it, which is a SOUL.md change for 10 bots.
3. Identity. The README names client types (Cursor, Codex, Claude Code…), not ten bots sharing one host application. Per-bot tokens and roles would have to be mapped by hand.
4. Two sources of truth. Native MEMORY.md, team memory and the vault would coexist. Without a rule for which one wins, drift gets worse, not better.

## 5. Windows compatibility on this machine

| Check | Result on this PC |
|---|---|
| OS | Windows 11 Home, 10.0.26200, 64-bit. README lists Windows 10/11 as supported (`msvcrt` locks, DPAPI credential protection, `deploy\install.ps1`) |
| Python 3.11+ | **Not on PATH.** `python` and `python3` resolve to the 0-byte Microsoft Store stubs; `python --version` fails; no `py` launcher. A uv-managed CPython 3.12.16 exists under `%APPDATA%\uv\python`, and `uv.exe` is installed, so an interpreter is available by absolute path without a new install |
| Git | Present |
| Ports 8775 / 8776 | No listener on either |
| PowerShell policy | LocalMachine `Unrestricted`; the README's ExecutionPolicy pitfall does not apply |
| SQLite FTS5 | Depends on the SQLite built into the Python used. Not checked (would require running Python) |
| Auto-start | `install.ps1 -RegisterTask` creates a Windows scheduled task: a persistent change to this PC |

The README's own pitfalls list names the two problems most likely here: `No module named llm_memory` and the MCP subprocess picking the wrong Python. Both are solved by absolute paths.

## 6. Risks

| Risk | Basis |
|---|---|
| Unreviewed code would run with the user's rights and sit in every bot's tool list | 5-day-old single-author repo, no releases; we have read documentation only |
| The session scanner reads other tools' session logs | README: read-only scanner covering Antigravity, Codex, Cursor, Claude Code and custom folders. Opt-in, but it would pull conversation content, possibly including secrets, into a new store. `SECURITY.md` says screening covers "common" key formats |
| The vault is not encrypted at rest | `SECURITY.md` covers token and key protection (DPAPI), says nothing about the database file |
| Recalled text enters prompts | The project frames recalls as untrusted reference data. A wrong or planted memory would still be read by all ten bots |
| The README carries a "one-click deploy prompt" meant to be pasted into an agent | It would clone, start a daemon, issue a token and edit client config. It was treated as page content and not followed |
| Features the team would want next are in the paid tier | Hub sync, scheduled curator, HTTP MCP |
| Abandonment | One author, days old |

## 7. Not verified

- No source file under `llm_memory/` was read; architecture statements are the README's.
- The test suite and benchmarks were not run.
- CI status, contributor count and language breakdown did not render in the fetched page.
- Fetches went through a summarising reader; quoted strings are short and were taken from its output, not from a local copy of the files.
- Whether the Pro kit is needed for anything in the plan.
