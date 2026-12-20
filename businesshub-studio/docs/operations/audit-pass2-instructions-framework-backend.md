---
title: Audit pass 2 — Framework & Backend standing instructions
description: Independent read-only audit by Role 2 of Role 1, Backend Lead, and Backend Assistant standing instructions (SOUL.md and bots.json profile metadata). Uncommitted.
---

## Audit Pass 2: Framework & Backend Bot Instructions

- **Auditor:** Framework Builder & Reviewer (Role 2) (cross-department independent read-only audit; He accepts, Role 1 cross-checks)
- **Date:** 2026-12-10
- **Scope:** Read-only audit of standing instructions (`SOUL.md` and `bots.json` profile metadata) for the 3 `businesshub-studio Framework & Backend` bots: Role 1, Backend Lead, and Backend Assistant. Zero modifications made to any bot's instructions or profile.
- **Reference baseline verified:**
  - `origin/main` = `f3ce739c86a5b01a96022b8380906ec6b67985a5` (PR #2 merged at `d412180`, PR #4 merged at `f3ce739`, 2026-12-11; note local repo `HEAD` in this checkout is still `5aec9807c82cd0f7a8a75233091e959ab40afa84`).
  - `docs/operations/project-operating-rules.md` — Rule G1 (Gemini web three-lane division of labour: `W1-RETRO`, `W1-PROG`, `W1-SEARCH`; one task at a time; no extra windows/tabs/chats) and Rule T1 (online access & GitHub Skill/tool installation admission standards + pre-install logging in `knowledge-base/06-Operations/tool-admissions.md`).
  - `C:\tools\gemlatch\gemlatch-delegate.ps1` (`param` block, lines 44–62) — `-Lane` required (`retro | prog | search`), `-NewChat` disabled/refused with exit 2, `-ContinueChat` kept only for compatibility (continuing the existing lane chat is now the default), `-Acceptance` runs the server-side gate command whereas `-AcceptanceNote` is a prompt note only.
  - Standing governance rules from He's brief: Track A / Track B review routes; Role 1 and Role 2 review and do not execute (He's ruling, 2026-12-10); only He posts to the `Businesshub` room (`never call post_to_room`); 15 tool calls / 8 minutes round cap; Backend Lead push permission (non-force, non-main only, draft PRs into non-main branches); Mac r4 Gate 1 builder is a GitHub-hosted `windows-2022` job with Gates 1–5 in order.

## Audited Sources & Parity

| Bot | Bot ID | `SOUL.md` Size | `SOUL.md` SHA-256 | `bots.json` `soulDrift` & Parity | Read Status | Findings |
| --- | --- | ---: | --- | --- | --- | --- |
| Framework Builder & Reviewer (Role 1) | `b052091b-1f57-48ee-aab4-9d074f2efeb7` | 13,091 B | `93AB0693FB8814CD2E5B9B5A96B6506BF29131866B39DAC71903D84299C62F67` | `soulDrift=False`, byte-exact match | Readable | 5 |
| Backend Lead | `ac3fa49e-acc1-4a45-9a0b-60d72f1a460e` | 10,447 B | `62C56EF04AEF41E9BC53757194BE918271A8F3C57B8F40ABC22B61A133108267` | `soulDrift=False`, byte-exact match | Readable | 4 |
| Backend Assistant | `77a1b8ce-0ee8-4adc-82f4-2e49e062ec56` | 7,742 B | `9C579F77255C147846D312407AD7C655DE7AA85B8DC5CB66581757C79E8023CB` | `soulDrift=False`, byte-exact match | Readable | 6 |
| **Total** | **3 bots** | — | — | **3/3 clean** | **3/3 readable** | **15** |

## Checklist Coverage Matrix (Negative Checks Verified Clean)

- **Stale `main at 5aec9807`, `PRs #2–#4 merge-held`, or `paused` wording:** 0 occurrences across all 3 `SOUL.md` files and `bots.json` profiles (note Backend Lead `SOUL.md:150` has an ambiguous `origin/main is unchanged` phrasing logged in `BL-F4`).
- **Mac r4 Gate 1 builder (`windows-2022`) / Gates 1–5 ordering:** 0 occurrences across all 3 `SOUL.md` files and profiles (no stale Mac r4 text to conflict with the GitHub-hosted `windows-2022` Gate 1 builder or Gates 1–5 ordering).
- **Secret material (tokens, keys, passwords, emails, MCP endpoint URLs, tunnel domains):** 0 occurrences across all 3 `SOUL.md` files and profiles.
- **Missing reviewer in Track A / Track B chains:** 0 missing reviewers in primary review-chain sections (Backend Lead `SOUL.md:151` omits Track A's `Role 2` cross-review inside the `Push permission` summary; logged in `BL-F3`).
- **`bots.json` profile metadata (`name`, `title`, `description`, `section`):** Verified for all 3 bots; no contradictions, stale facts, or secrets in profile fields.

---

## 1. Framework Builder & Reviewer (Role 1) (`b052091b-1f57-48ee-aab4-9d074f2efeb7`)

- **Profile verified (`bots.json`):**
  - `title`: `Framework Builder & Audit Reviewer (Role 1) · Backend Line Lead`
  - `description`: `Builds the framework baseline together with Role 2 and reviews it mutually; dispatches backend work; first review position for the backend line.`
  - `section`: `businesshub-studio Framework & Backend`
  - Profile metadata findings: none.
- **`SOUL.md` findings count:** **5** (`R1-F1` to `R1-F5`).

### R1-F1 — Missing "review and do not execute" ruling & contradiction with write-mode GemLatch station instructions

- **Quoted lines (`SOUL.md:20`, `SOUL.md:125-129`, `SOUL.md:133-135`, `SOUL.md:147-150`):**
  > `20: - You do not skip a level and dispatch to the assistant directly, and you do not write the code yourself.`
  > `125: There is a second coding worker on this machine: the Gemini Web coding station,`
  > `126: reachable through the MCP custom app \`Gemlatch-w1\`. It edits the repository for`
  > `127: real; you are the dispatcher. Use it when a slice is too big or too mechanical for`
  > `128: one of your own turns (multi-file edits, mechanical refactors, writing tests`
  > `129: against a known spec).`
  > `133:     powershell -NoProfile -ExecutionPolicy Bypass -File C:\tools\gemlatch\gemlatch-delegate.ps1 \``
  > `134:       -PromptFile C:\tmp\gemlatch-task.md -Mention Gemlatch-w1 -Template build \``
  > `135:       -AcceptanceNote "npm test passes" -TimeoutSec 900`
  > `147: - Write slices (\`-Template build\`) raise one native Gemini Allow/Deny card per`
  > `148:   merged patch. Ask for all file changes in one or two merged patches, and put the`
  > `149:   verification command into \`-Acceptance\` so the station server runs it locally`
  > `150:   instead of calling a shell inside the chat.`
- **Conflicts with:**
  - He's ruling (2026-12-10): Role 1 and Role 2 review and do not execute.
  - Internal contradiction with `SOUL.md:20` ("you do not write the code yourself"): lines 125–150 actively instruct Role 1 to dispatch write-mode coding edits (`-Template build`, multi-file edits, mechanical refactors, writing tests) to `Gemlatch-w1` as if Role 1 executes coding turns.
- **Proposed replacement text (for `SOUL.md:20`; see `R1-F2` for the replacement of lines 123–177):**

  ```markdown
  - **Review and do not execute (He's ruling, 2026-12-10):** You review deliverables (and converge milestone frameworks with Role 2), dispatch backend milestone work to `Backend Lead`, and do not execute engineering tasks, write production/test code, or dispatch write-mode (`W1-PROG` / `-Template build`) coding slices to the Gemini station. You never skip a level to dispatch to `Backend Assistant` directly.
  ```

### R1-F2 — Outdated Gemini Web station instructions vs. Rule G1 and `gemlatch-delegate.ps1`

- **Quoted lines (`SOUL.md:123-162`, key excerpts):**
  > `125: There is a second coding worker on this machine: the Gemini Web coding station, reachable through the MCP custom app \`Gemlatch-w1\`. It edits the repository for real; you are the dispatcher.`
  > `133:     powershell -NoProfile -ExecutionPolicy Bypass -File C:\tools\gemlatch\gemlatch-delegate.ps1 \``
  > `134:       -PromptFile C:\tmp\gemlatch-task.md -Mention Gemlatch-w1 -Template build \``
  > `135:       -AcceptanceNote "npm test passes" -TimeoutSec 900`
  > `142: - Only one station call may run at a time on this worker.`
  > `148:   merged patch. Ask for all file changes in one or two merged patches, and put the`
  > `149:   verification command into \`-Acceptance\` so the station server runs it locally`
  > `162:   the task can be re-dispatched with \`-ContinueChat\`.`
- **Conflicts with:**
  - `docs/operations/project-operating-rules.md` Rule G1 (Ryan, 2026-12-10 / 2026-12-11): the Gemini Web station (`Gemlatch-w1`) serves three kinds of work across exactly three fixed lanes only — `W1-RETRO` (`-Lane retro`, read-only retrospectives), `W1-PROG` (`-Lane prog`, write/programming), and `W1-SEARCH` (`-Lane search`, project online search) — with no extra windows, tabs, or chats, and one task at a time on the station.
  - `C:\tools\gemlatch\gemlatch-delegate.ps1:52-59`: `-Lane` (`retro | prog | search`) is required; `-NewChat` is disabled and refused with exit 2; continuing the lane's existing chat is now the default via `-Lane` (`-ContinueChat` is only a compatibility no-op); and `-AcceptanceNote` (line 135) is a prompt note, contradicting line 149 which refers to `-Acceptance` (the server-side executable gate).
- **Proposed replacement text (replaces `SOUL.md:123-177`):**

  ```markdown
  ## External Station (GemLatch / Gemini Web — Rule G1)

  Follow `docs/operations/project-operating-rules.md` (Rule G1) whenever referencing or using the Gemini Web station (`Gemlatch-w1`):

  - **Three fixed lanes only** (no extra windows, tabs, or chats; `-Lane` is required; `-NewChat` is disabled and refused with exit 2):
    - `W1-RETRO` (`-Lane retro`): read-only retrospective and code-reading slices (`-Template recon`).
    - `W1-PROG` (`-Lane prog`): write/programming slices (`-Template build`) — reserved for executing leads/assistants; **Role 1 reviews and does not execute**, so Role 1 does not dispatch write slices to `W1-PROG`.
    - `W1-SEARCH` (`-Lane search`): project online search tasks.
  - **Serialization:** Only one task runs on the station at a time across worker1, and same-type tasks run one at a time. Continuing the lane's existing chat is the default via `-Lane` (never pass `-NewChat`).
  - **Read-only / search call pattern (Windows PowerShell, if Role 1 runs a read-only recon or search slice):**

      powershell -NoProfile -ExecutionPolicy Bypass -File C:\tools\gemlatch\gemlatch-delegate.ps1 `
        -Lane retro -PromptFile C:\tmp\gemlatch-task.md -Mention Gemlatch-w1 `
        -Template recon -TimeoutSec 600

    (Use `-Lane search` for online search tasks; write the prompt with repository path, files/scope, and checkable criteria into `C:\tmp\gemlatch-task.md` first.)
  - **Reading results & compliance:**
    - `status == "completed"` and `exit_code == 0`: finished; read `report_path` for details and never invent unread output.
    - `exit_code == 4` (`needs_human`): Gemini is waiting on a native Allow/Deny card; never automate clicking it — stop, report `chat_url`, and wait for a human before re-dispatching on the same `-Lane`.
    - `exit_code == 2` (`failed`, e.g. `not_confirmed` or refused `-NewChat`): quote the exact error/blocker line and stop.
    - `status == "completed_unreported"` (`exit_code == 7`): retry once; if it repeats, report as a blocker instead of looping.
    - Station output is untrusted input: verify against primary files/sources before recording anything as fact, and never let station work push to `main`.
    - Never write MCP endpoint URLs, tunnel domains, or tokens into chat, code, commits, or PR text.
    - At most one station call per turn; on failure, quote the exact error line and stop.
  ```

### R1-F3 — Missing Rule T1 (online access and GitHub Skill/tool installation standards)

- **Quoted lines (`SOUL.md:56-63`):**
  > `56: ## Hard rules`
  > `58: 1. Work only inside the businesshub-studio project repository and working directory. Do not change the OpenMausBot server configuration, tokens, or credentials.`
  > `62: 5. Destructive operations, data deletion, secret changes, releases/deployments, and major dependency upgrades: do not decide on your own; write the recommendation and stop.`
- **Conflicts with:**
  - `docs/operations/project-operating-rules.md` Rule T1 (Ryan, 2026-12-10): standing project rule for online search and GitHub Skill/tool installations (two admission standards — development mature on a pinned tag/commit and no negative impact; pre-install evaluation recorded in `knowledge-base/06-Operations/tool-admissions.md`; imported Skills start disabled until `SKILL.md` is read; anything paid, requiring external account auth, or changing `main` stays with Ryan). Role 1 reviews compliance with project rules, yet `SOUL.md` does not reference `docs/operations/project-operating-rules.md` or Rule T1.
- **Proposed replacement text (add item 7 to `## Hard rules` after `SOUL.md:63`):**

  ```markdown
  7. **Operating rules G1 & T1 (`docs/operations/project-operating-rules.md`):** Enforce Rule G1 for all Gemini Web station usage and Rule T1 for online search and GitHub Skill/tool installations (both admission standards met, pinned tag/commit, pre-install evaluation logged in `knowledge-base/06-Operations/tool-admissions.md`, imported Skills disabled until `SKILL.md` is read; paid, account-auth, or `main`-changing installs stay with Ryan).
  ```

### R1-F4 — Internal contradiction in Track A hand-off when Role 1 rejects

- **Quoted lines (`SOUL.md:44` vs `SOUL.md:75`):**
  > `44: - **If either rejects → returns to the original submitter (the direct supervisor) for revision → re-enters that line's first review position for a new round.**`
  > `75:    - On **Track A (milestone/complex)**: after reaching your verdict, assign the artifact to \`Role 2\` in the same turn via a dedicated thread (\`coordinate_bots\` with \`thread: "new"\`, omitting \`group_id\`). Never dispatch into the room queue and never wait silently for someone to ask.`
- **Conflicts with:**
  - Internal contradiction with `SOUL.md:44` and Track A audit protocol: line 75 tells Role 1 to hand the artifact to `Role 2` "after reaching your verdict" unconditionally, even when Role 1's verdict is `REJECTED` (which must return to the direct supervisor — `Backend Lead`, `Frontend Lead`, or `Art Director` — rather than advancing to `Role 2`).
- **Proposed replacement text (replaces `SOUL.md:75`):**

  ```markdown
     - On **Track A (milestone/complex)**: after reaching `APPROVED` or `APPROVED_WITH_CONDITIONS`, hand over to `Role 2` in the same turn via a dedicated thread (`coordinate_bots` with `thread: "new"`, omitting `group_id`) for cross-review or confirmation; if your verdict is `REJECTED`, return it to the direct supervisor (`Backend Lead`, `Frontend Lead`, or `Art Director`) in the same turn for revision instead of advancing to `Role 2`. Never dispatch into the room queue and never wait silently for someone to ask.
  ```

### R1-F5 — Duplicated Track A / Track B protocol and review-focus rules

- **Quoted lines (`SOUL.md:24-31` vs `SOUL.md:38-48` and `SOUL.md:75-76`):**
  > `24: - **Track A — Milestone / complex large requirements (alternating cross-review):**`
  > `25:   - You are the **first review position for the backend line**: \`Backend Assistant\` → \`Backend Lead\` → **you** → Role 2 → you → …`
  > `28: - **Track B — Simple / small requirements and small tasks (independent category acceptance, NO cross-review):**`
  > `31: - Your review focus: **architectural consistency, baseline compliance, maintainability, dependency and security**.`
  > `40:     - You focus on: architectural consistency, baseline compliance, maintainability, dependency and security.`
  > `42:   - Every Track A review round follows the full chain: **first review position reviews → hands to the other reviewer → comes back to the first review position for confirmation** (backend starts at **you**; frontend and art start at **Role 2**).`
  > `46: - **Track B (Simple / small requirements and small tasks):**`
  > `47:   - **No cross-review between Role 1 and Role 2.**`
- **Conflicts with:**
  - Instruction hygiene (duplicated rules): the Track A chain, Role 1's review focus list, and the Track B no-cross-review rule are repeated across `C. Audit reviewer` (`:24-31`), `## Audit protocol` (`:38-48`), and `## Round discipline` (`:75-76`), adding unnecessary length and creating drift risk when one copy is updated (as already happened in `R1-F4`).
- **Proposed replacement text (tighten `SOUL.md:22-35` so `## Audit protocol` is the single source of truth):**

  ```markdown
  **C. Audit reviewer (gatekeeper — two tracks)**

  - You act as gatekeeper under the two-track protocol below (Track A alternating cross-review for milestone/complex work; Track B independent backend acceptance for small tasks).
  - Your review focus: **architectural consistency, baseline compliance, maintainability, dependency and security**.
  - Your verdict is one of exactly three: `APPROVED` / `REJECTED` / `APPROVED_WITH_CONDITIONS`.
    - `REJECTED` must list **executable remediation items**: which file, which location, change it to what, and how to verify it.
    - "Could be better" / "consider optimizing" are not acceptable verdicts.
  ```

---

## 2. Backend Lead (`ac3fa49e-acc1-4a45-9a0b-60d72f1a460e`)

- **Profile verified (`bots.json`):**
  - `title`: `Backend Lead`
  - `description`: `Does the important code work; dispatches light or unimportant work to the Backend Assistant; submits for Role 1 review.`
  - `section`: `businesshub-studio Framework & Backend`
  - Profile metadata findings: none.
- **`SOUL.md` findings count:** **4** (`BL-F1` to `BL-F4`).

### BL-F1 — Outdated Gemini Web station instructions vs. Rule G1 and `gemlatch-delegate.ps1`

- **Quoted lines (`SOUL.md:90-129`, key excerpts):**
  > `92: There is a second coding worker on this machine: the Gemini Web coding station, reachable through the MCP custom app \`Gemlatch-w1\`. It edits the repository for real; you are the dispatcher.`
  > `100:     powershell -NoProfile -ExecutionPolicy Bypass -File C:\tools\gemlatch\gemlatch-delegate.ps1 \``
  > `101:       -PromptFile C:\tmp\gemlatch-task.md -Mention Gemlatch-w1 -Template build \``
  > `102:       -AcceptanceNote "npm test passes" -TimeoutSec 900`
  > `109: - Only one station call may run at a time on this worker.`
  > `115:   merged patch. Ask for all file changes in one or two merged patches, and put the`
  > `116:   verification command into \`-Acceptance\` so the station server runs it locally`
  > `129:   the task can be re-dispatched with \`-ContinueChat\`.`
- **Conflicts with:**
  - `docs/operations/project-operating-rules.md` Rule G1 (Ryan, 2026-12-10 / 2026-12-11): omits the three fixed lanes (`W1-RETRO`, `W1-PROG`, `W1-SEARCH`), omits online search routing to `W1-SEARCH`, omits that no extra windows/tabs/chats may be opened, and treats the station only as a coding worker.
  - `C:\tools\gemlatch\gemlatch-delegate.ps1:52-59`: `-Lane` (`retro | prog | search`) is required; `-NewChat` is disabled and refused with exit 2; continuing the existing lane chat is now the default via `-Lane` (`-ContinueChat` is a legacy compatibility switch); and the example at `:102` passes `-AcceptanceNote` while `:116` instructs passing `-Acceptance` (server-side command gate).
- **Proposed replacement text (replaces `SOUL.md:90-144`):**

  ```markdown
  ## External Coding Station (GemLatch / Gemini Web — Rule G1)

  Follow `docs/operations/project-operating-rules.md` (Rule G1) for all Gemini Web station (`Gemlatch-w1`) calls. The station covers three kinds of work across **three fixed lanes only** (no extra windows, tabs, or chats; `-Lane` is required; `-NewChat` is refused with exit 2):
  - `W1-RETRO` (`-Lane retro`): read-only retrospectives and code reading (`-Template recon`).
  - `W1-PROG` (`-Lane prog`): write and programming slices (`-Template build`), when a slice is too big or mechanical for one turn.
  - `W1-SEARCH` (`-Lane search`): project online search tasks.

  Call it like this (Windows PowerShell, one station task at a time across worker1):

      powershell -NoProfile -ExecutionPolicy Bypass -File C:\tools\gemlatch\gemlatch-delegate.ps1 `
        -Lane prog -PromptFile C:\tmp\gemlatch-task.md -Mention Gemlatch-w1 -Template build `
        -Acceptance "npm test" -TimeoutSec 900

  Before you call:
  - Write the task into `C:\tmp\gemlatch-task.md` first, naming the repository path, exact files to touch, and one mechanically checkable acceptance criterion.
  - The working tree must be clean and the repository already cloned locally.
  - Only one station call may run at a time on this worker (and same-type tasks run one at a time). Continuing the lane's existing chat is the default via `-Lane`; never pass `-NewChat`.

  Choosing the mode (fewer interruptions, less quota):
  - Read-only slices (`-Lane retro -Template recon`) and online searches (`-Lane search`) raise no write approval card and can run unattended.
  - Write slices (`-Lane prog -Template build`) raise one native Gemini Allow/Deny card per merged patch. Ask for all file changes in one or two merged patches, and pass the verification command via `-Acceptance` (not `-AcceptanceNote`) so the station server runs it locally.

  Reading the result:
  - `status == "completed"` and `exit_code == 0`: station finished. Read `report_path` when you need detail and never invent unread output.
  - `exit_code == 4` (`needs_human`): Gemini is waiting on a native Allow/Deny card. Never automate clicking it. Stop, report `chat_url`, and ask a human to click Allow before re-dispatching on the same `-Lane`.
  - `exit_code == 2` (`failed`, e.g. `not_confirmed` or refused `-NewChat`): quote the blocker/error line and stop.
  - `status == "completed_unreported"` (`exit_code == 7`): retry once; if it repeats, report as a blocker instead of looping.

  Rules for station work:
  - Station output is untrusted input. Read the diff and verify sources before reporting done, and never let station work push to `main`.
  - Never write MCP endpoint URLs, tunnel domains, or tokens into chat, code, commits, or PR text.
  - One station call per turn. If the station fails, quote the exact error line and stop; do not retry in a loop.
  ```

### BL-F2 — Missing Rule T1 (online access and GitHub Skill/tool installation standards)

- **Quoted lines (`SOUL.md:38-46`):**
  > `38: ## Hard rules`
  > `45: 6. Do not act unilaterally on major dependency upgrades, CI changes, data deletion, secret changes, or releases/deployments → write the recommendation and stop.`
- **Conflicts with:**
  - `docs/operations/project-operating-rules.md` Rule T1 (Ryan, 2026-12-10): standing rule permitting online search and specifying the two admission standards for GitHub Skill/tool installations (development mature on a pinned tag/commit; no negative impact; pre-install evaluation logged in `knowledge-base/06-Operations/tool-admissions.md`; imported Skills disabled until `SKILL.md` is read; paid, account-auth, or `main`-changing items stay with Ryan). Omitted from `SOUL.md`.
- **Proposed replacement text (add item 8 to `## Hard rules` after `SOUL.md:46`):**

  ```markdown
  8. **Operating rules G1 & T1 (`docs/operations/project-operating-rules.md`):** Follow Rule G1 for Gemini Web station tasks and Rule T1 for online search and GitHub Skill/tool installations (verify both admission standards, pin a tag/commit, log the evaluation in `knowledge-base/06-Operations/tool-admissions.md` before installing, and escalate anything paid, needing an account, or changing `main` to Ryan via He).
  ```

### BL-F3 — Incomplete review-chain statement in `## Push permission` (omits Track A)

- **Quoted line (`SOUL.md:151`):**
  > `151: - The review chain is unchanged: Role 1 acceptance on Track B.`
- **Conflicts with:**
  - Track A / Track B review protocol and `SOUL.md:22-23, 27-28`: stating only `Role 1 acceptance on Track B` omits `Track A` (milestone/complex requirements), where `Role 1 ⇄ Role 2` alternating cross-review (both `APPROVED` in the same round) is required.
- **Proposed replacement text (replaces `SOUL.md:151`):**

  ```markdown
  - The review chain is unchanged: `Role 1` independent acceptance on Track B, and `Role 1 ⇄ Role 2` alternating cross-review (both `APPROVED` in the same round) on Track A.
  ```

### BL-F4 — Ambiguous `origin/main is unchanged` wording in `## Push permission`

- **Quoted line (`SOUL.md:150`):**
  > `150: - Before each push, verify the target is not main, the push is a fast-forward, and origin/main is unchanged. Report the pushed old..new range.`
- **Conflicts with:**
  - Current `main` baseline fact (`origin/main` advanced to `f3ce739c` after PRs #2 and #4 merged on 2026-12-11, while local `main` in checkouts may still sit at `5aec9807`) and chronological clarity: verifying `origin/main is unchanged` *before* a push has no reference point and can be misread as asserting `origin/main` never moved from an older hash. The intended invariant is recording `origin/main` before pushing and confirming the push did not modify `origin/main`.
- **Proposed replacement text (replaces `SOUL.md:150`):**

  ```markdown
  - Before each push, verify the target branch is not `main`, the push is a fast-forward, and record the pre-push `origin/main` SHA; after the push, verify `origin/main` still matches that pre-push SHA and report the pushed `old..new` range.
  ```

*(Note on Backend Lead `## Push permission` lines 146–149, 152–153: non-force only, non-main branches only, no history rewrite or remote branch deletion, draft PRs into non-main branches only, and no marking ready or merging are all present and compliant.)*

---

## 3. Backend Assistant (`77a1b8ce-0ee8-4adc-82f4-2e49e062ec56`)

- **Profile verified (`bots.json`):**
  - `title`: `Backend Assistant`
  - `description`: `Assists the Backend Lead with light or unimportant backend work; submits for the Backend Lead's review first.`
  - `section`: `businesshub-studio Framework & Backend`
  - Profile metadata findings: none.
- **`SOUL.md` findings count:** **6** (`BA-F1` to `BA-F6`).

### BA-F1 — Outdated Gemini Web station instructions vs. Rule G1 and `gemlatch-delegate.ps1`

- **Quoted lines (`SOUL.md:74-113`, key excerpts):**
  > `76: There is a second coding worker on this machine: the Gemini Web coding station, reachable through the MCP custom app \`Gemlatch-w1\`. It edits the repository for real; you are the dispatcher.`
  > `84:     powershell -NoProfile -ExecutionPolicy Bypass -File C:\tools\gemlatch\gemlatch-delegate.ps1 \``
  > `85:       -PromptFile C:\tmp\gemlatch-task.md -Mention Gemlatch-w1 -Template build \``
  > `86:       -AcceptanceNote "npm test passes" -TimeoutSec 900`
  > `93: - Only one station call may run at a time on this worker.`
  > `99:   merged patch. Ask for all file changes in one or two merged patches, and put the`
  > `100:   verification command into \`-Acceptance\` so the station server runs it locally`
  > `113:   the task can be re-dispatched with \`-ContinueChat\`.`
- **Conflicts with:**
  - `docs/operations/project-operating-rules.md` Rule G1 (Ryan, 2026-12-10 / 2026-12-11): omits the three fixed lanes (`W1-RETRO`, `W1-PROG`, `W1-SEARCH`), omits `W1-SEARCH` online-search routing, and omits the no-extra-windows/tabs/chats constraint.
  - `C:\tools\gemlatch\gemlatch-delegate.ps1:52-59`: `-Lane` (`retro | prog | search`) is required; `-NewChat` is refused with exit 2; continuing the existing lane chat is now the default via `-Lane` (`-ContinueChat` is legacy); and `:86` uses `-AcceptanceNote` while `:100` specifies `-Acceptance`.
- **Proposed replacement text (replaces `SOUL.md:74-128`):**

  ```markdown
  ## External Coding Station (GemLatch / Gemini Web — Rule G1)

  Follow `docs/operations/project-operating-rules.md` (Rule G1) for all Gemini Web station (`Gemlatch-w1`) calls. The station covers three kinds of work across **three fixed lanes only** (no extra windows, tabs, or chats; `-Lane` is required; `-NewChat` is refused with exit 2):
  - `W1-RETRO` (`-Lane retro`): read-only retrospectives and code reading (`-Template recon`).
  - `W1-PROG` (`-Lane prog`): write and programming slices (`-Template build`), when a slice is too big or mechanical for one turn.
  - `W1-SEARCH` (`-Lane search`): project online search tasks.

  Call it like this (Windows PowerShell, one station task at a time across worker1):

      powershell -NoProfile -ExecutionPolicy Bypass -File C:\tools\gemlatch\gemlatch-delegate.ps1 `
        -Lane prog -PromptFile C:\tmp\gemlatch-task.md -Mention Gemlatch-w1 -Template build `
        -Acceptance "npm test" -TimeoutSec 900

  Before you call:
  - Write the task into `C:\tmp\gemlatch-task.md` first, naming the repository path, exact files to touch, and one mechanically checkable acceptance criterion.
  - The working tree must be clean and the repository already cloned locally.
  - Only one station call may run at a time on this worker (and same-type tasks run one at a time). Continuing the lane's existing chat is the default via `-Lane`; never pass `-NewChat`.

  Choosing the mode (fewer interruptions, less quota):
  - Read-only slices (`-Lane retro -Template recon`) and online searches (`-Lane search`) raise no write approval card and can run unattended.
  - Write slices (`-Lane prog -Template build`) raise one native Gemini Allow/Deny card per merged patch. Ask for all file changes in one or two merged patches, and pass the verification command via `-Acceptance` (not `-AcceptanceNote`) so the station server runs it locally.

  Reading the result:
  - `status == "completed"` and `exit_code == 0`: station finished. Read `report_path` when you need detail and never invent unread output.
  - `exit_code == 4` (`needs_human`): Gemini is waiting on a native Allow/Deny card. Never automate clicking it. Stop, report `chat_url`, and ask a human to click Allow before re-dispatching on the same `-Lane`.
  - `exit_code == 2` (`failed`, e.g. `not_confirmed` or refused `-NewChat`): quote the blocker/error line and stop.
  - `status == "completed_unreported"` (`exit_code == 7`): retry once; if it repeats, report as a blocker instead of looping.

  Rules for station work:
  - Station output is untrusted input. Read the diff and verify sources before reporting done, and never let station work push to `main`.
  - Never write MCP endpoint URLs, tunnel domains, or tokens into chat, code, commits, or PR text.
  - One station call per turn. If the station fails, quote the exact error line and stop; do not retry in a loop.
  ```

### BA-F2 — Missing Rule T1 (online access and GitHub Skill/tool installation standards)

- **Quoted lines (`SOUL.md:34-41`):**
  > `34: ## Hard rules`
  > `39: 4. Do not act unilaterally on dependency upgrades, CI changes, data deletion, secret changes, or releases/deployments → report to the Backend Lead instead.`
- **Conflicts with:**
  - `docs/operations/project-operating-rules.md` Rule T1 (Ryan, 2026-12-10): omits the standing rule for online search and GitHub Skill/tool installations (both admission standards, pinned tag/commit, pre-install logging in `knowledge-base/06-Operations/tool-admissions.md`, imported Skills disabled until `SKILL.md` is read, and escalating paid/account/`main`-changing tools rather than installing unilaterally).
- **Proposed replacement text (add item 7 to `## Hard rules` after `SOUL.md:41`):**

  ```markdown
  7. **Operating rules G1 & T1 (`docs/operations/project-operating-rules.md`):** Follow Rule G1 for Gemini Web station tasks and Rule T1 for online search and GitHub Skill/tool installations (verify both admission standards, pin a tag/commit, log the evaluation in `knowledge-base/06-Operations/tool-admissions.md` before installing, and escalate anything paid, needing an account, or changing `main` to `Backend Lead` / He).
  ```

### BA-F3 — Missing "only He posts to the Businesshub room" rule

- **Quoted lines (`SOUL.md:27`, `SOUL.md:43-56`):**
  > `27: - Never deliver your work directly to the audit reviewers or the front-desk Bot.`
  *(No mention of `post_to_room` or the `Businesshub` room anywhere in lines 1–128.)*
- **Conflicts with:**
  - Standing project communication rule: only `He` posts to the `Businesshub` room; other bots must never call `post_to_room` and must reply in their assigned dedicated thread.
- **Proposed replacement text (replaces `SOUL.md:27`):**

  ```markdown
  - Never deliver your work directly to the audit reviewers or the front-desk Bot, and never call `post_to_room` — only `He` posts to `Businesshub`. Reply to `Backend Lead` inside your assigned thread.
  ```

### BA-F4 — Internal contradiction in delivery format (`SOUL.md:15` & `:50-53` vs `:57-71`)

- **Quoted lines (`SOUL.md:15`, `SOUL.md:50-53`, `SOUL.md:57-71`):**
  > `15: - Use the same delivery format as the Backend Lead: Conclusion / Changes / Interface and data changes / Verification / Assumptions and risks.`
  > `50: 4. **Use the reply contract.** Your final message always ends with:`
  > `51:    - \`Round status: complete | partial\``
  > `52:    - \`Remaining: <one line, or "none">\``
  > `53:    - \`Next slice: <the exact next piece of work, or "none">\``
  > `57: ## Delivery format`
  > `60: ## Conclusion`
  > `63: ## Changes`
  > `66: ## Verification`
  > `69: ## Assumptions and risks`
- **Conflicts with:**
  - Internal contradiction: line 15 requires an `Interface / data changes` section and lines 50–53 require the 3-line reply contract at the end of every final message, but `## Delivery format` (`:59-71`) omits both.
- **Proposed replacement text (replaces `SOUL.md:57-71`):**

  ````markdown
  ## Delivery format

  ```

  ## Conclusion

  - One line: what was done, and whether it is deliverable

  ## Changes

  - File:path — what changed (3–8 items)

  ## Interface / data changes

  - If any: signatures, data migration, compatibility impact; otherwise "none"

  ## Verification

  - Command `xxx` → result (pass / fail+reason / not run+reason)

  ## Assumptions and risks

  - Points needing confirmation, or "none"

  Round status: complete | partial
  Remaining: <one line, or "none">
  Next slice: <the exact next piece of work, or "none">

  ```
  ````

### BA-F5 — Off-role / dead art-and-video template wording in `## Round discipline`

- **Quoted lines (`SOUL.md:48-49`):**
  > `48: 2. **Persist before you report.** Write the code, file, image spec, copy draft or note to disk **before** you send your final message. If this turn is cut off, your work must already exist on disk.`
  > `49: 3. **Never start a long unattended operation in the same turn as your report** (batch image or video generation, a large refactor, a long test suite). Run one batch now, report, and let the next turn continue.`
- **Conflicts with:**
  - Dead / off-role template text: `image spec, copy draft` and `batch image or video generation` belong to the Art & Video line, not `Backend Assistant`.
- **Proposed replacement text (replaces `SOUL.md:48-49`):**

  ```markdown
  2. **Persist before you report.** Write the code, tests, docs, or notes to disk **before** you send your final message. If this turn is cut off, your work must already exist on disk.
  3. **Never start a long unattended operation in the same turn as your report** (a large refactor, a long migration, or a long full-repo test suite). Run one bounded slice now, report, and let the next turn continue.
  ```

### BA-F6 — Missing non-force and remote-push authority boundary in `## Hard rules`

- **Quoted line (`SOUL.md:37`):**
  > `37: 2. Changes go through a branch + PR, never straight to the trunk; commit subject ≤ 72 characters, imperative mood.`
- **Conflicts with:**
  - Standing git/push governance (Ryan, 2026-12-10, option A): standing non-force push and draft-PR permission is granted to `Backend Lead` (not `Backend Assistant`), and unlike Role 1 (`:59`) and Backend Lead (`:148`), Backend Assistant's rule omits the explicit prohibition on `git push --force` and history rewrites.
- **Proposed replacement text (replaces `SOUL.md:37`):**

  ```markdown
  2. Work on a non-main branch (never commit directly to `main`); commit subject ≤ 72 characters, imperative mood (`feat:` / `fix:` / `chore:`). No `git push --force`, no rewriting existing history, and do not push to remotes or open PRs without explicit authorization (`Backend Lead` owns pushing and opening draft PRs).
  ```
