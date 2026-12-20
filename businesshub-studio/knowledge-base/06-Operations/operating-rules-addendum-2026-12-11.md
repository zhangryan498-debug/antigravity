---
title: BusinessHub Studio — Operating Rules Addendum (2026-12-11)
description: Syncs 2026-12-11 updates to Rules G1 and T1 from docs/operations/project-operating-rules.md and consolidates standing operational guardrails without modifying existing KB pages.
aliases:
  - Operating Rules Addendum
  - Rules G1 T1 2026-12-11
  - Standing Guardrails
---
## BusinessHub Studio — Operating Rules Addendum (2026-12-11)

## Drift notice

The existing vault page [project-operating-rules](../../docs/operations/project-operating-rules.md) reflects the 2026-12-10 text and has drifted behind the authoritative local copy at [docs/operations/project-operating-rules.md](../../docs/operations/project-operating-rules.md). Under the non-destructive gap-fill constraint, existing vault text is left untouched; read this addendum alongside [project-operating-rules](../../docs/operations/project-operating-rules.md) until the daily tidy or a Git-versioning decision reconciles both copies (see [[kb-gap-audit-2026-12-11]]).

## Consolidated standing operational guardrails

New bots must observe these verified project-wide guardrails alongside Rules G1 and T1:

- **Assets & secrets boundary**: Keep all media binaries and art deliverables outside Git under `D:\assets\businesshub-studio\` (`images/`, `copy/`, `video/`) and `C:\assets\businesshub\tvc\`. Never write tokens, API keys, credentials, `.env` content, or endpoint URLs into the repository or knowledge base.
- **Generation & compute limits**: Images use Google Flow (`gflow`, Image Assistant first route; exceptions reported to `He`). TVC video renders via `gflow` (Video Assistant) are capped at `<= 100` credits per run; TVC assembly runs on Colab CPU (`<= 50` CU per run, `colab download` default) or local `ffmpeg 9.1` on `worker1`.
- **Memory & daily tidy**: Record any verdict that sets or changes a standing fact in memory in the same turn. Team memory is currently section-scoped (see retrieval audit in [[kb-gap-audit-2026-12-11]]). The existing daily tidy automation runs at 05:30 Mountain time (do not create another) and logs all moves to `99-Archive` in [[tidy-log]].

## Related pages

- [[Home]]
- [project-operating-rules](../../docs/operations/project-operating-rules.md)
- [[gemini-dispatch]]
- [[tool-admissions]]
- [[team-roster-and-review-chain]]
- [[kb-gap-audit-2026-12-11]]
- [[tidy-log]]
