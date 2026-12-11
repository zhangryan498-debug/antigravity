---
title: BusinessHub Studio — Team Roster and Review Chain
description: Eleven-bot department roster, Track A and Track B review chains, acceptance verdicts, and dispatch conventions for BusinessHub Studio.
aliases:
  - Team Roster and Review Chain
  - Review Chain
---
# Team Roster and Review Chain

Operational roster, review routing, and thread conventions for the BusinessHub Studio (`businesshub-studio`) bot team on worker1.

## 11-bot roster

| Department | Bot | Role & Scope | Reports To / Line |
|---|---|---|---|
| `businesshub-studio` | `He` | Chief of Staff and Project Owner; Track B dispatch, sole `Businesshub` room poster, consolidation, Ryan escalations | Ryan |
| `businesshub-studio Framework & Backend` | `Framework Builder & Reviewer (Role 1)` | Chief of Staff, Backend Line Lead, and Audit Reviewer | Co-leads with Role 2 / He |
| `businesshub-studio Framework & Backend` | `Backend Lead` | Core backend implementation; accepts Backend Assistant; non-force push and draft PRs on non-`main` branches | Role 1 |
| `businesshub-studio Framework & Backend` | `Backend Assistant` | Light backend slices | Backend Lead |
| `businesshub-studio Frontend & Art` | `Framework Builder & Reviewer (Role 2)` | Chief of Staff, Frontend & Art Line Lead, and Audit Reviewer | Co-leads with Role 1 / He |
| `businesshub-studio Frontend & Art` | `Frontend Lead` | Core frontend implementation; accepts Frontend Assistant; non-force push and draft PRs on non-`main` branches | Role 2 |
| `businesshub-studio Frontend & Art` | `Frontend Assistant` | Light frontend slices | Frontend Lead |
| `businesshub-studio Frontend & Art` | `Art Director` | Style standards, master visuals and TVC direction, tone rules, and core copy; accepts art assistants | Role 2 |
| `businesshub-studio Frontend & Art` | `Image Assistant` | Image slices; `gflow` first route on worker1 | Art Director |
| `businesshub-studio Frontend & Art` | `Copy Assistant` | Copy and documentation slices | Art Director |
| `businesshub-studio Frontend & Art` | `Video Assistant` | TVC slices via `gflow` (`<= 100` credits/run), Colab CPU (`<= 50` CU), or worker1 `ffmpeg` | Art Director |

## Track B and Track A review chains

### Track B (small tasks)
Track B governs bounded, small requirements dispatched directly by He to Backend Lead, Frontend Lead, or Art Director. When an assistant executes a slice, the corresponding Lead or Art Director reviews and accepts the work first. Once accepted at line level, the deliverable moves to the line's sole independent Reviewer — Role 1 for backend, or Role 2 for frontend and art — with no alternating cross-review. After the Reviewer issues `APPROVED`, He consolidates the result and posts the record to `Businesshub`.

### Track A (milestone and complex work)
Track A governs milestone deliverables (`M0–M4`) and cross-cutting architecture or feature work. Role 1 and Role 2 converge the shared framework in parallel and dispatch bounded slices to their lines simultaneously. After assistant-to-lead or assistant-to-Art-Director acceptance, deliverables enter alternating cross-review between Role 1 and Role 2: backend routes through Role 1 then Role 2 and back to Role 1 for confirmation, while frontend and art route through Role 2 then Role 1 and back to Role 2 for confirmation. Both Role 1 and Role 2 must issue `APPROVED` on the same frozen revision in the same round before He consolidates.

### Verdict meanings
- `APPROVED`: The audited revision passes all specification, verification, and scope checks with no remaining blockers.
- `REJECTED`: The revision fails acceptance; the producer resolves every listed remediation item, resubmits on the assigned thread, and attaches a remediation cross-reference.
- `APPROVED_WITH_CONDITIONS`: The revision passes core scope subject to explicit, bounded conditions that must be fulfilled and verified before final integration or closure.

## Dispatch & operating conventions

All task execution and review hand-offs run concurrently in dedicated threads (`thread: "new"`, omitting `group_id`). Never post directly to `Businesshub` from an assistant, lead, or reviewer turn; only He posts project records to `Businesshub`. Turns operate under Ryan's 2026-12-10 Option A tiered round caps (`He`: 25 tool calls / 12 minutes; `Backend Lead` and `Frontend Lead`: 20 tool calls / 10 minutes; `Role 1`, `Role 2`, `Art Director`, and all Assistants: 15 tool calls / 8 minutes): if a task cannot complete and verify inside one cap, the bot persists current outputs to disk and ends with a `partial` hand-off listing `Round status`, `Remaining`, and `Next slice`, resuming from disk on the next turn. Cross-check standing rules and repository topology in [project-operating-rules](../../docs/operations/project-operating-rules.md), [[operating-rules-addendum-2026-12-11]], [[repo-and-branch-map]], [[project-overview]], [[glossary]], and [[pr-register]].
