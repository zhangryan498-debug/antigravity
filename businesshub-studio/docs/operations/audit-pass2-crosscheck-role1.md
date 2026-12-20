# Audit pass 2 cross-check · Framework & Backend

Date: 2026-12-10  
Reviewer: Framework Builder & Reviewer (Role 1)  
Scope: Role 2's 15 findings on the Role 1, Backend Lead, and Backend Assistant profiles.

## Review basis

- The [source audit](audit-pass2-instructions-framework-backend.md) re-hashed to `D6B085F36B1F569668A38336C983B9C0DF0D905F61A2CB8463520DB494F4271B` before inspection.
- The three saved `bots.json` instruction strings and `SOUL.md` mirrors matched the audit's SHA-256 values and sizes of 13,091, 10,447, and 7,742 bytes, respectively. Each recorded `soulDrift=false`. Name, title, description, and section also matched. Line references below use those snapshots.
- G1 and T1 were read from the [local operating rules](project-operating-rules.md#project-operating-rules-businesshub-studio). The file exists in the working directory and is untracked. It is absent from the recorded `origin/main` tree. Local `HEAD` was `5aec9807c82cd0f7a8a75233091e959ab40afa84`. The local `origin/main` ref was `f3ce739c86a5b01a96022b8380906ec6b67985a5` and its history contains the PR #2 and #4 merges at `d412180` and `f3ce739`. The merge subjects cite an approval date of 2026-12-11. Those labels are distinct from the Git commit timestamps. Remote refs were inspected locally.
- Static inspection of `C:\tools\gemlatch\gemlatch-delegate.ps1:44–60,116–122,138–152` confirmed lane validation, the refusal of `-NewChat`, separate `-Acceptance` and `-AcceptanceNote` forwarding, and the manual approval path. `-ContinueChat` occurs only in the parameter declaration. The wrapper emits stage and exit markers around the delegate output.
- He's 2026-12-10 “Process change: reviewers review, leads execute” notice established reviewer-only execution boundaries, Track B as the default, and one review per finished slice. The current assignment supplies Ryan's intake and dispatch-first requirement. The Lead's saved push grant and He's 2026-12-10 Businesshub notice both state the Lead-only standing grant for non-force pushes to non-main branches.

## Per-finding dispositions

CONFIRMED means the finding and proposed fix are usable. NEEDS-CHANGE means the underlying issue stands and the wording below corrects the rationale or remedy. WRONG would mean the finding has no basis in the checked sources.

### Role 1

- **R1-F1 — NEEDS-CHANGE.** `SOUL.md:20,125–150` permits a path for Role 1 to order station writes outside the named Lead chain. That is the conflict with He's ruling. The text shows delegated writes. Replace line 20 with “Converge milestone framework proposals with Role 2, dispatch eligible backend milestone work through Backend Lead, and audit delivered slices. The responsible Lead owns engineering execution and work sent to Backend Assistant or the writing lane. Refer Track B execution requests to He.” At line 61, require review of the Lead's test, build, and lint receipts for the submitted revision. Escalate missing evidence through the applicable route. Replace the remediation clause at line 45 with the Lead handoff in M1.
- **R1-F2 — NEEDS-CHANGE.** The example at `:133–135` omits required `-Lane`, passes a prompt note, and advertises write mode. `:157–167` still points to legacy continuation and leaves retry timing ambiguous. Replace `:123–177` with the shared G1 wording below and this Role 1 rule. “When an audit needs station work, route execution through the responsible Lead or He under the applicable track and review the resulting receipt. Use `W1-RETRO` for retrospective evidence and `W1-SEARCH` for project search evidence. Keep `W1-PROG` with the executing line.”
- **R1-F3 — CONFIRMED.** The hard rules at `:58–63` and station section at `:123–177` lack a T1 reference. The proposed addition points to the admission standards, pinning, pre-install log, disabled-by-default imports, and the operations reserved for Ryan. Apply T1's escalation requirement for every unclear standard by reference to the full rule.
- **R1-F4 — NEEDS-CHANGE.** `:44` returns a rejection to the direct supervisor, while the unconditional `:75` advances every verdict to Role 2. The proposed change also overlooks the final backend confirmation and leaves conditional verdicts ambiguous. Replace `:75` with “On Track A, send first-position backend approvals to Role 2 in a dedicated thread and send second-position frontend or art approvals back to Role 2 for confirmation. On a backend return from Role 2, confirm the same revision and send the accepted result to He when both reviewers explicitly approve it. Return a rejection or open conditions to the original submitting lead with concrete remediation or required evidence. Acceptance requires both explicit approvals on the same revision in the same round.”
- **R1-F5 — NEEDS-CHANGE.** `:24–31,38–48,75–76` repeat track or focus rules. The audit's replacement still repeats the focus at `:40`. Replace the track and focus bullets at `:24–31` with “Apply the Track A and Track B routes and review criteria in Audit protocol below.” Keep verdict and remediation requirements at `:32–34`, reviewer ownership and thresholds in Audit protocol, and only timing and routing mechanics in Round discipline.

### Backend Lead

- **BL-F1 — NEEDS-CHANGE.** `:100–102,109–129` confirm the stale command, missing lane routing, prompt note versus executable gate, and legacy continuation. Replace `:90–144` with the shared G1 wording below and this Lead rule. “First apply your intake and delegation rules. Use `W1-PROG` for write slices you own or explicitly assign within the backend line. Give the station one bounded task and pass the executable verification command in `-Acceptance` for a write slice.”
- **BL-F2 — NEEDS-CHANGE.** `:40–46` has no T1 reference. The proposed addition omits the import safeguard and leaves unclear admission criteria without a route. Add the shared T1 wording below and this sentence. “Send unresolved T1 assessments and reserved actions to Ryan through He.”
- **BL-F3 — CONFIRMED.** `:151` names only Track B while `:21–28` preserves both routes. Use the proposed two-track replacement. A reference to the complete Review chain section also preserves the same-revision requirement and Role 1's first position.
- **BL-F4 — NEEDS-CHANGE.** `:150` leaves the comparison time and evidence source unspecified. A local tracking ref may remain unchanged while the remote moves. Replace `:150` with “Before each push, resolve the exact non-main destination and read the remote destination SHA, or record that the destination is new. Confirm a fast-forward for an existing destination. Record remote `refs/heads/main` before and after the push and send only the intended branch refspec. Report the destination's actual old and new SHAs and any movement on main. If main moved concurrently, retain the push receipt and attribute changes only when the evidence establishes their source.”

### Backend Assistant

- **BA-F1 — NEEDS-CHANGE.** `:84–86,93–113` confirm the same stale station guidance as BL-F1. Replace `:74–128` with the shared G1 wording below and this Assistant rule. “Use `W1-PROG` only for the light, bounded work Backend Lead assigned to you, after checking the assigned scope. Pass the executable verification command in `-Acceptance` for a write slice and return the verified result to Backend Lead.”
- **BA-F2 — NEEDS-CHANGE.** `:36–41` has no T1 reference. The proposed addition omits the import safeguard and leaves the escalation route ambiguous. Add the shared T1 wording below and this sentence. “Send unresolved T1 assessments and reserved actions to Backend Lead for escalation through He to Ryan.”
- **BA-F3 — CONFIRMED.** `:25–27,43–55` govern delivery and reporting without a Businesshub posting boundary. The proposed `:27` replacement correctly makes Backend Lead the recipient in the assigned thread and reserves room posts to He.
- **BA-F4 — NEEDS-CHANGE.** `:15,50–53` require the interface/data section and the three closing lines, while `:59–71` omits them. Present both in one valid Markdown template. Make `:15` and `:50–53` refer to that template so future edits affect one source. Use the Lead's exact `## Interface / data changes` heading.

  ```text
  ## Conclusion
  - What was delivered and whether it is ready for review.

  ## Changes
  - Changed files and the change in each.

  ## Interface / data changes
  - Signatures, migrations, and compatibility impact, or none.

  ## Verification
  - Command and result, or not verified + reason.

  ## Assumptions and risks
  - Assumptions, risks, or none.

  Round status: complete | partial
  Remaining: <one line, or "none">
  Next slice: <the exact next piece, or "none">
  ```

- **BA-F5 — CONFIRMED.** `:48–49` names art drafts and media generation in backend round discipline. The proposed backend examples preserve persistence before reporting and the bounded-turn rule. Examples such as a bounded test or local refactor are sufficient.
- **BA-F6 — NEEDS-CHANGE.** `:37` requires a branch and PR but leaves the Assistant's remote authority unspecified. `Backend Lead:146–153` grants the Lead the defined standing permissions. Replace `:37` with “Work on a non-main branch, use imperative commit subjects of at most 72 characters, and send the branch and commit to Backend Lead. Backend Lead handles authorized pushes and draft PRs. Remote writes require explicit authorization that covers Backend Assistant. Force-pushing, including `--force-with-lease`, rewriting existing history, and deleting remote branches are prohibited.”

## Shared replacement wording

### G1 station section

> For project station work, use `-Lane retro -Template recon` for read-only retrospectives, `-Lane prog -Template build` for eligible write work, and `-Lane search` for project online search. Reuse the existing lane chat. Run one task at a time across the station. Keep the three existing tabs and chats. `-NewChat` is forbidden, and `-ContinueChat` is unnecessary. Preserve the running task. Use one station call per turn.
>
> Prepare a task-specific prompt file within the approved scope. Include the repository, exact scope, and a mechanically checkable completion criterion. For write work, verify a clean worktree, pass the executable check via `-Acceptance`, and have a person handle any native approval card. `-AcceptanceNote` conveys text to the station. Use only the remote-write authority actually granted to the executing bot.
>
> Determine status from the exit code and available report. Verify results against the primary sources or diff. Exit 4 requires a person to handle the pending approval. Report exit 2 and its blocker. On exit 7, read available evidence and report the unresolved result. Retry at most once in a later turn, on the same lane, after verifying the previous call has ended and a replay would avoid duplicate changes. If the result remains unresolved, report the blocker. Keep credentials and private connection details out of outputs.

### T1 hard rule

> Follow G1 for project online search and T1 for GitHub Skill and tool admissions in `docs/operations/project-operating-rules.md`. Before installation, verify both full admission standards, pin a tag or commit, and record the assessment in `knowledge-base/06-Operations/tool-admissions.md`. Keep imported Skills disabled until you have read their `SKILL.md`. Escalate when either standard is unclear. Ryan decides on anything paid, requiring an external account, or changing main.

## Findings missing from pass 2

- **M1 · Reviewer execution and cadence.** `Role 1:45` can be read as telling the reviewer to apply peer remediation, and `:61` requires the reviewer to run tests, build and lint. In addition to the R1-F1 fix, replace the remediation clause at `:45` with “Return the peer's concrete remediation to the submitting lead or escalate a documented disagreement through He. Keep acceptance pending.” In `:65–78` state that Track B is the default and review each finished slice once. A partial delivery can contain a finished slice. An in-progress check belongs with the Lead until there is a finished slice to submit.
- **M2 · Validate readiness before follow-on dispatch.** `Backend Lead:54,59–60` can be read as sending whatever a partial report lists next. At `:60` use “Validate the reported next slice against the original scope, ownership and dependencies. Dispatch it as stated once ready. Escalate a real scope conflict to the original dispatcher.” At `Role 1:78` require the same exact round-cap and reply-contract lines that `Backend Lead:55–57` already specifies for dispatches.
- **M3 · Station prompt, receipt, and retry.** `Role 1:133–169,176`, `Backend Lead:100–136,143`, and `Backend Assistant:84–120,127` use the same prompt filename, imply the wrapper emits a standalone JSON result, and combine retry-on-7 with a one-call-per-turn stop rule. The shared G1 replacement covers distinct prompt files, exit and report verification, and a bounded later-turn retry. Preserve the single-task rule during recovery. The installed wrapper's `-Force` option is described as cancelling an active task.
- **M4 · Assistant's Track A completion summary.** `Backend Assistant:22` names both reviewers and omits the same-revision decision rule. Replace the final “He summarizes” with “He summarizes after both reviewers approve the same revision in the same round and the first reviewer confirms.” Backend Lead remains the Assistant's point of submission.
- **M5 · Operating-rule availability.** The audit cites G1/T1 without noting that its source file is local and untracked. He should identify the authoritative copy available to affected bots before issuing replacement text that depends on that path.

## Intake and dispatch first · Ryan, 2026-12-10

Proposed exact lines for the audited profiles:

- **Role 1, under Backend line lead.** “On receipt, first decompose and classify the task by track, owner and readiness. Dispatch every ready backend milestone engineering slice to Backend Lead before other ready work, and flag Assistant-sized pieces for the Lead to assign. Engineering dispatch requires a locked framework. Then do your own framework or review work. He dispatches Track B engineering directly to Backend Lead.”
- **Backend Lead, under How you dispatch work.** “On receipt, first decompose and classify the task into light, bounded Backend Assistant slices and important work you own. Dispatch every ready Assistant slice in its dedicated thread before starting your own execution. Send dependent slices once their prerequisites are met.”
- **Backend Assistant, companion line under Your obligations.** “On receipt, first decompose and classify the assigned slice into work within your scope and work for Backend Lead to decide. Flag lead-owned or out-of-scope pieces to Backend Lead before executing your assigned in-scope work.”

## Acceptance conditions

The 15 dispositions are 4 CONFIRMED and 11 NEEDS-CHANGE. Before using the audit to revise profiles, use the corrected wording, account for the additional findings, and make the authoritative G1/T1 text available to each affected bot. He owns the acceptance decision and any later profile changes.

Verification was static. Station behavior, builds, tests, and lint were not verified because this round reviewed instructions and produced only the cross-check report.

Verdict: APPROVED_WITH_CONDITIONS
