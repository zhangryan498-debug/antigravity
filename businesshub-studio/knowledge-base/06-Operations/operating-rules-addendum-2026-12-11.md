---
title: BusinessHub Studio — Operating Rules Addendum (2026-12-11)
description: Syncs 2026-12-11 updates to Rules G1 and T1 from docs/operations/project-operating-rules.md and consolidates standing operational guardrails without modifying existing KB pages.
aliases:
  - Operating Rules Addendum
  - Rules G1 T1 2026-12-11
  - Standing Guardrails
---
# BusinessHub Studio — Operating Rules Addendum (2026-12-11)

## Drift notice

The existing vault page [[project-operating-rules]] reflects the 2026-12-10 text and has drifted behind the authoritative local copy at `D:\work\antigravity\businesshub-studio\docs\operations\project-operating-rules.md`. Under the non-destructive gap-fill constraint, existing vault text is left untouched; read this addendum alongside [[project-operating-rules]] until the daily tidy or a Git-versioning decision reconciles both copies (see [[kb-gap-audit-2026-12-11]]).

## Updated Rule G1 — Gemini web division of labour (2026-12-11)

Authoritative changes over the 2026-12-10 vault copy (Ryan, 2026-12-11, Option B):

- **Dedicated online search lane `W1-SEARCH`**: Project online search tasks now run in their own search-only lane `W1-SEARCH` (tab `8380BB3A`, chat `a76365c54bef364f`), so searches no longer wait behind a running retrospective.
- **Retrospective lane `W1-RETRO`**: Read-only retrospective tasks stay in `W1-RETRO` (tab `911F87FE`).
- **Programming lane `W1-PROG`**: Write and programming tasks stay in `W1-PROG` (tab `A16C31AF`).
- **Fixed three-tab boundary**: `W1-RETRO`, `W1-PROG`, and `W1-SEARCH` are the entire `Gemlatch-w1` station. The `W1-SEARCH` approval covers that one tab only; never open additional windows, tabs, or chats. Same-type tasks run sequentially, and the station bus runs one active task at a time.
- **Trust boundary**: All station output is untrusted input until `He` verifies sources before recording facts. See [[gemini-dispatch]].

## Updated Rule T1 — Canonical admissions record path (2026-12-11)

Authoritative clarification over the 2026-12-10 vault copy:

- Before installing any qualifying GitHub Skill or tool under T1 (both standards met: development mature and no negative impact; pinned tag or commit only), record the evaluation in the canonical absolute path `D:\work\antigravity\businesshub-studio\knowledge-base\06-Operations\tool-admissions.md` ([[tool-admissions]]) from every worktree.
- Imported Skills arrive switched off and may be enabled only after reading their `SKILL.md`.
- Unresolved candidates and anything paid, requiring an external account, or changing `main` are escalated to `Ryan` via `He` with what it is, why it is needed, what it blocks, and the options.

## Consolidated standing operational guardrails

New bots must observe these verified project-wide guardrails alongside Rules G1 and T1:

- **Dedicated threads & room posting**: Dispatch assistant slices and review hand-offs concurrently in dedicated threads (`thread: "new"`, omitting `group_id`). Never call `post_to_room`; only `He` posts to `Businesshub`. See [[team-roster-and-review-chain]].
- **Round cap & partial hand-offs**: Tiered Option A turn caps apply (Ryan, 2026-12-10): `He` = `25` tool calls / `12` minutes; `Backend Lead` and `Frontend Lead` = `20` tool calls / `10` minutes; `Role 1`, `Role 2`, `Art Director`, and all Assistants = `15` tool calls / `8` minutes. On reaching the cap, persist completed outputs and report `Round status: partial`, `Remaining`, and `Next slice`; never restart finished work or poll in a loop.
- **Git & PR discipline**: Never commit directly to or force-push `main`. Backend Lead and Frontend Lead hold non-force push and draft-PR permission on non-`main` branches only; Ryan approves merges to `main`. See [[repo-and-branch-map]].
- **Assets & secrets boundary**: Keep all media binaries and art deliverables outside Git under `D:\assets\businesshub-studio\` (`images/`, `copy/`, `video/`) and `C:\assets\businesshub\tvc\`. Never write tokens, API keys, credentials, `.env` content, or endpoint URLs into the repository or knowledge base.
- **Generation & compute limits**: Images use Google Flow (`gflow`, Image Assistant first route; exceptions reported to `He`). TVC video renders via `gflow` (Video Assistant) are capped at `<= 100` credits per run; TVC assembly runs on Colab CPU (`<= 50` CU per run, `colab download` default) or local `ffmpeg 9.1` on `worker1`.
- **Memory & daily tidy**: Record any verdict that sets or changes a standing fact in memory in the same turn. Team memory is currently section-scoped (see retrieval audit in [[kb-gap-audit-2026-12-11]]). The existing daily tidy automation runs at 05:30 Mountain time (do not create another) and logs all moves to `99-Archive` in [[tidy-log]].

## Related pages

- [[Home]]
- [[project-operating-rules]]
- [[gemini-dispatch]]
- [[tool-admissions]]
- [[team-roster-and-review-chain]]
- [[kb-gap-audit-2026-12-11]]
- [[tidy-log]]
