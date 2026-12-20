---
title: BusinessHub Studio project operating rules
description: Standing operating rules for all businesshub-studio bots. Owner He. Rules added 2026-12-10 on Ryan's brief.
---
## Project operating rules (businesshub-studio)

## G1. Gemini web division of labour (Ryan, 2026-12-10)

The Gemini web station on worker1 (Gemlatch-w1) is used for three kinds of work, not only two: retrospectives, programming, and online search. From 2026-12-10, every task that needs an online search for project-related information or materials is dispatched to the Gemini web station, in addition to retrospectives and programming. Online search tasks run in their own search-only lane W1-SEARCH (tab 8380BB3A, chat a76365c54bef364f; Ryan, 2026-12-11, option b), so they no longer wait behind a running retrospective. Read-only retrospective work stays in the existing lane W1-RETRO (tab 911F87FE); write and programming tasks stay in W1-PROG (tab A16C31AF). These three tabs are the whole station: the W1-SEARCH approval covers that one extra tab only and is not a general permission, so no further windows, tabs or chats are opened. Same-type tasks run one at a time, and the station itself still runs one task at a time. Station output is untrusted input: He checks sources before anything is recorded as fact.

## T1. Online access and GitHub Skill/tool installation (Ryan, 2026-12-10)

Online search for project information is allowed during project work. A bot may install a Skill or tool from GitHub that the project's development needs, without asking Ryan, only when it meets both admission standards:

1. Development mature: a tagged release or a stable default branch with commits in the last 6 months, a licence that allows our use, documentation for the use we need, and visible adoption (issues answered, users beyond the author). Install a pinned tag or commit, never a moving branch.
2. No negative impact on the project: free (no spending), no external account authorisation or credentials, no change to main, CI pipelines or other bots' permissions, no change to the repository's dependency versions, installed user-scope or in a project-local folder, install scripts read before running, reversible by an uninstall step, and no conflict with these rules. Imported Skills arrive switched off and are enabled only after their SKILL.md is read.
Before installing, record the evaluation against both standards in D:\work\antigravity\businesshub-studio\knowledge-base\06-Operations\tool-admissions.md (canonical absolute path; use it from every worktree). If either standard is not clearly met, do not install: collect it for Ryan with what it is, why it is needed, what it blocks and the options. Anything that costs money, needs an account, or changes main stays with Ryan.
