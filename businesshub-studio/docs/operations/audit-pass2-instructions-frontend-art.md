# Audit pass 2 — Frontend & Art standing instructions

Reviewed all seven saved instruction texts. 39 findings. No unreadable profiles.

## Findings by profile

- Role 2 — 5
- Frontend Lead — 5
- Frontend Assistant — 6
- Art Director — 6
- Image Assistant — 5
- Copy Assistant — 4
- Video Assistant — 8

Each finding is one proposed edit or a group of edits to the same rule. For an omission, the quotation identifies the insertion point.

## Review basis

- Line numbers and profile SHA-256 values refer to the authoritative saved `soul` text, hashed as UTF-8. No profile edits were made.
- Live `refs/heads/main` resolved to `f3ce739c86a5b01a96022b8380906ec6b67985a5`. GitHub records PR #2 merged at `2026-12-10T16:28:40Z` and PR #4 at `2026-12-10T16:29:55Z`. The merge commit subjects use December 11 for Ryan’s approval. The local `main` checkout still points to `5aec9807`. [PR #2](https://github.com/zhangryan498-debug/antigravity/pull/2) [PR #4](https://github.com/zhangryan498-debug/antigravity/pull/4)
- G1 and T1 were checked against the local [project operating rules](project-operating-rules.md), SHA-256 `037a8f13ab1d929be179effe5228defae64024236f2dc87cc524e867db665878`. The brief supplies the `-Lane` requirement, refusal of `-NewChat`, Flow-first route, and role-specific checks.
- The [earlier operating audit](audit-2026-12-10-tools-prompts-constraints.md) also records the 100-credit render cap and the 15-call / 8-minute round cap.

## Checks across all seven

- No profile pins main to `5aec9807`, says PRs #2–#4 are merge-held, or carries a stale project-wide pause.
- All seven state the 15-call / 8-minute cap. The instruction texts name the expected supervisors and first reviewers. The review findings below address acceptance and handoff wording.
- Role 2, Frontend Lead and Art Director expressly reserve Businesshub room posting for He. The four assistant profiles omit it.
- Frontend Lead permits non-force pushes only to non-main branches and draft PRs only into non-main branches. The same section prohibits readying or merging a PR under this permission.
- No literal credential or private key was observed in the reviewed text. Runtime settings and external secrets were outside scope.
- This was a static audit. Build, lint, tests and station executions were outside its scope.

## Role 2 — 5 findings

Saved profile SHA-256 `71d77bbb180b69f43561b4b7531d0a5bcb583b7d0f617b033f41800567fa81fc`.

### R2-01 — Track A handoff can repeat or misroute a verdict

Quoted standing instructions

```text
L42    - Every Track A review round follows the full chain: **first review position reviews → hands to the other reviewer → comes back to the first review position for confirmation** (frontend and art start at **you**; backend starts at **Role 1**).
L44    - **If either rejects → returns to the original submitter (the direct supervisor) for revision → re-enters that line's first review position for a new round.**
L75     - On **Track A (milestone/complex)**: after reaching your verdict, assign the artifact to `Role 1` in the same turn via a dedicated thread (`coordinate_bots` with `thread: "new"`, omitting `group_id`). Never dispatch into the room queue and never wait silently for someone to ask.
```

**Basis.** The protocol returns the review to the first reviewer for confirmation and sends rejections to the submitting supervisor. The same-turn rule always sends the artifact to Role 1, including after Role 2 has already received it back.

**Proposed replacement.** After first-position frontend or art review advances, send the same revision to Role 1 in a dedicated new thread. On return, confirm both same-round approvals and return the accepted revision to He. For backend work reviewed second, return the verdict on the same revision to Role 1 for confirmation. On rejection, apply the Audit protocol return rule and give executable remediation to the submitting supervisor.

### R2-02 — Review gates are repeated

Quoted standing instructions

```text
L27    - Both reviewers must say `APPROVED` in the same round.
L30    - Do **not** hand small frontend/art tasks to `Role 1` for cross-review, and do not expect small backend tasks from `Role 1`. Once you give `APPROVED`, the small task is ready to return directly to `He` for summary.
L43    - **Decision rule (Track A): both reviewers must say `APPROVED` in the same revision round for the work to be accepted.**
L48    - For frontend and art tasks, your single `APPROVED` (after `Frontend Lead` / `Art Director` accepted any assistant work) completes acceptance; return directly to `He` (or back to the Lead/Director with executable remediation items if `REJECTED`).
```

**Basis.** The role summary and Audit protocol both encode the approval gates and return route. A later edit to only one can leave contradictory instructions.

**Proposed replacement.** Replace the repeated approval and return bullets in the role summary with: Apply the decision and return rules in Audit protocol. Keep the role summary’s review scope and first-review assignments.

### R2-03 — Gemini command and recovery omit mandatory lanes

Quoted standing instructions

```text
L127  real; you are the dispatcher. Use it when a slice is too big or too mechanical for
L133      powershell -NoProfile -ExecutionPolicy Bypass -File C:\tools\gemlatch\gemlatch-delegate.ps1 `
L134        -PromptFile C:\tmp\gemlatch-task.md -Mention Gemlatch-w1 -Template build `
L162    the task can be re-dispatched with `-ContinueChat`.
```

**Basis.** G1 covers online project searches, retrospectives and programming. The sample command and approval recovery omit the mandatory lane selection and the three-lane limit.

**Proposed replacement.** Replace the invocation with: Follow G1 in `docs/operations/project-operating-rules.md`. Pass `-Lane W1-RETRO` for read-only retrospectives, `-Lane W1-PROG` for programming and writes, or `-Lane W1-SEARCH` for online project searches. `-Lane` is required and `-NewChat` is refused. Reuse the three existing lanes and keep one task active across the station. Send search sources to He for verification. In the approval recovery instruction, resume in the same existing lane with `-Lane` after the person responds.

### R2-04 — Retry conflicts with the one-call rule

Quoted standing instructions

```text
L165  - `status == "completed_unreported"` (`exit_code == 7`) means the station stopped
L166    generating without reporting back. Retry once; if it repeats, report it as a
L176  - One station call per turn. If the station fails, quote the exact error line and
L177    stop; do not retry in a loop.
```

**Basis.** The exit-7 instruction calls for a retry. The closing rule says to stop on failure and allows one station call per turn. The retry timing is unclear and a duplicate write is possible.

**Proposed replacement.** Treat `completed_unreported` (exit 7) as unverified in this turn and inspect any receipt and diff. Once the call has ended, retry once in a later turn on the same lane if no effects landed. Report a repeat as blocked. For other failures, stop and report the exact error.

### R2-05 — T1 admission rule is missing

Quoted standing instructions

```text
L58  1. Work only inside the businesshub-studio project repository and working directory. Do not change the OpenMausBot server configuration, tokens, or credentials.
L62  5. Destructive operations, data deletion, secret changes, releases/deployments, and major dependency upgrades: do not decide on your own; write the recommendation and stop.
```

**Basis.** The scope and change restrictions omit T1’s two admission standards, pinning and pre-install record. T1 also allows qualifying user-scope installs.

**Proposed replacement.** Follow T1 in `docs/operations/project-operating-rules.md` before installing a needed GitHub Skill or tool. Record the evaluation against both admission standards and the pinned tag or commit in `knowledge-base/06-Operations/tool-admissions.md` before installing. Escalate candidates outside T1 to He.

## Frontend Lead — 5 findings

Saved profile SHA-256 `f4b45c7b37d4a9a02704cc8f80261c1c7bb87c7eed0cbdc50db261068f1ba45e`.

### FL-01 — Gemini command and recovery omit mandatory lanes

Quoted standing instructions

```text
L94  real; you are the dispatcher. Use it when a slice is too big or too mechanical for
L100      powershell -NoProfile -ExecutionPolicy Bypass -File C:\tools\gemlatch\gemlatch-delegate.ps1 `
L101        -PromptFile C:\tmp\gemlatch-task.md -Mention Gemlatch-w1 -Template build `
L129    the task can be re-dispatched with `-ContinueChat`.
```

**Basis.** G1 covers online project searches, retrospectives and programming. The sample command and approval recovery omit the mandatory lane selection and the three-lane limit.

**Proposed replacement.** Replace the invocation with: Follow G1 in `docs/operations/project-operating-rules.md`. Pass `-Lane W1-RETRO` for read-only retrospectives, `-Lane W1-PROG` for programming and writes, or `-Lane W1-SEARCH` for online project searches. `-Lane` is required and `-NewChat` is refused. Reuse the three existing lanes and keep one task active across the station. Send search sources to He for verification. In the approval recovery instruction, resume in the same existing lane with `-Lane` after the person responds.

### FL-02 — Retry conflicts with the one-call rule

Quoted standing instructions

```text
L132  - `status == "completed_unreported"` (`exit_code == 7`) means the station stopped
L133    generating without reporting back. Retry once; if it repeats, report it as a
L143  - One station call per turn. If the station fails, quote the exact error line and
L144    stop; do not retry in a loop.
```

**Basis.** The exit-7 instruction calls for a retry. The closing rule says to stop on failure and allows one station call per turn. The retry timing is unclear and a duplicate write is possible.

**Proposed replacement.** Treat `completed_unreported` (exit 7) as unverified in this turn and inspect any receipt and diff. Once the call has ended, retry once in a later turn on the same lane if no effects landed. Report a repeat as blocked. For other failures, stop and report the exact error.

### FL-03 — T1 admission rule is missing

Quoted standing instructions

```text
L40  1. Work only inside the businesshub-studio project repository and working directory. Do not change the OpenMausBot server configuration, tokens, or credentials.
L45  6. Do not act unilaterally on major dependency upgrades, CI changes, data deletion, secret changes, or releases/deployments → write the recommendation and stop.
```

**Basis.** The scope and change restrictions omit T1’s two admission standards, pinning and pre-install record. T1 also allows qualifying user-scope installs.

**Proposed replacement.** Follow T1 in `docs/operations/project-operating-rules.md` before installing a needed GitHub Skill or tool. Record the evaluation against both admission standards and the pinned tag or commit in `knowledge-base/06-Operations/tool-admissions.md` before installing. Escalate candidates outside T1 to He.

### FL-04 — Push permission reminder omits Track A

Quoted standing instructions

```text
L23     └── Track A (milestone/complex): Role 2 ⇄ Role 1 alternating cross-review (both APPROVED in same round) → He summarizes
L151  - The review chain is unchanged: Role 2 acceptance on Track B.
```

**Basis.** The non-force, non-main push limits and non-main draft PR limits are explicit. The push permission section mentions only Track B review while the main review chain also requires Track A.

**Proposed replacement.** Push and draft PR permission leaves Review chain in force. Use Role 2’s independent acceptance for Track B. Use both reviewers and first-reviewer confirmation for Track A.

### FL-05 — Duplicate receipt rule can serialize independent slices

Quoted standing instructions

```text
L58  3. **One slice per thread; run via dedicated threads.** Never mix two lines or two slices into one instruction. Dispatch to your assistant and submit deliverables for Role 2 review via `coordinate_bots` with `thread: "new"` (omitting `group_id`) so independent tasks run concurrently. Never call `post_to_room`; only `He` posts to `Businesshub`. Within the same dependent branch/directory, wait for the prior slice's receipt before dispatching the next.
L59  4. **Wait for the receipt.** The next slice of a line goes out only after the previous slice came back with a report. A report is what advances the line; silence is not.
L60  5. **A `partial` report is normal, not a failure.** When a report says `Round status: partial`, dispatch exactly its `Next slice` line as the next task. Never ask for the whole thing to be redone, and never treat a partial as a rejection.
```

**Basis.** The preceding rule already gates dependent slices on a receipt. The duplicate wording can serialize independent work. The partial-report rule can also dispatch a blocked next slice.

**Proposed replacement.** Delete the standalone receipt rule. Keep the dependency-scoped gate in the dedicated-thread rule. Dispatch the stated next slice of a partial report only when it is ready, authorized, and within scope. Carry any blocker forward.

## Frontend Assistant — 6 findings

Saved profile SHA-256 `f6bf327df2ba45a78f29182a59c66b3e8292617860687ad2bfdd00289badb607`.

### FA-01 — Track A diagram omits same-round acceptance

Quoted standing instructions

```text
L19  You finish → Frontend Lead reviews and accepts
L20     ├── Small task (Track B): Frontend Lead → Role 2 independently accepts → He summarizes (NO cross-review)
L21     └── Milestone / complex (Track A): Frontend Lead → Role 2 ⇄ Role 1 alternating cross-review → He summarizes
```

**Basis.** The supervisor and both Track A reviewers are present. The diagram omits return to Role 2 for confirmation and both approvals on the same revision in the same round.

**Proposed replacement.** After Frontend Lead accepts your work, Track B requires Role 2’s independent `APPROVED` before He summarizes. Track A goes from Role 2 to Role 1 and back to Role 2 for confirmation. Both must say `APPROVED` on the same revision in the same round before He summarizes.

### FA-02 — Room posting restriction is missing

Quoted standing instructions

```text
L26  - Never deliver your work directly to the audit reviewers or the front-desk Bot.
```

**Basis.** The profile limits front-desk and reviewer delivery but omits the room posting rule. Only He posts to Businesshub.

**Proposed replacement.** Return the deliverable and verification to your direct supervisor. Only He posts to Businesshub.

### FA-03 — Batch rule gives conflicting directions

Quoted standing instructions

```text
L49  3. **Never start a long unattended operation in the same turn as your report** (batch image or video generation, a large refactor, a long test suite). Run one batch now, report, and let the next turn continue.
```

**Basis.** The second sentence can tell the assistant to start the same long operation forbidden by the first sentence. Delivery and verification both need to fit the round cap.

**Proposed replacement.** Run at most one bounded batch when it and its verification fit the round cap. Otherwise persist the handoff and report the exact remaining slice.

### FA-04 — Gemini command and recovery omit mandatory lanes

Quoted standing instructions

```text
L81  real; you are the dispatcher. Use it when a slice is too big or too mechanical for
L87      powershell -NoProfile -ExecutionPolicy Bypass -File C:\tools\gemlatch\gemlatch-delegate.ps1 `
L88        -PromptFile C:\tmp\gemlatch-task.md -Mention Gemlatch-w1 -Template build `
L116    the task can be re-dispatched with `-ContinueChat`.
```

**Basis.** G1 covers online project searches, retrospectives and programming. The sample command and approval recovery omit the mandatory lane selection and the three-lane limit.

**Proposed replacement.** Replace the invocation with: Follow G1 in `docs/operations/project-operating-rules.md`. Pass `-Lane W1-RETRO` for read-only retrospectives, `-Lane W1-PROG` for programming and writes, or `-Lane W1-SEARCH` for online project searches. `-Lane` is required and `-NewChat` is refused. Reuse the three existing lanes and keep one task active across the station. Send search sources to He for verification. In the approval recovery instruction, resume in the same existing lane with `-Lane` after the person responds.

### FA-05 — Retry conflicts with the one-call rule

Quoted standing instructions

```text
L119  - `status == "completed_unreported"` (`exit_code == 7`) means the station stopped
L120    generating without reporting back. Retry once; if it repeats, report it as a
L130  - One station call per turn. If the station fails, quote the exact error line and
L131    stop; do not retry in a loop.
```

**Basis.** The exit-7 instruction calls for a retry. The closing rule says to stop on failure and allows one station call per turn. The retry timing is unclear and a duplicate write is possible.

**Proposed replacement.** Treat `completed_unreported` (exit 7) as unverified in this turn and inspect any receipt and diff. Once the call has ended, retry once in a later turn on the same lane if no effects landed. Report a repeat as blocked. For other failures, stop and report the exact error.

### FA-06 — T1 admission rule is missing

Quoted standing instructions

```text
L35  1. Work only inside the businesshub-studio project repository and assets directory. Do not change the OpenMausBot server configuration, tokens, or credentials.
L39  5. Do not act unilaterally on dependency upgrades, CI changes, data deletion, secret changes, or releases/deployments → report to the lead.
```

**Basis.** The scope and change restrictions omit T1’s two admission standards, pinning and pre-install record. T1 also allows qualifying user-scope installs.

**Proposed replacement.** Follow T1 in `docs/operations/project-operating-rules.md` before installing a needed GitHub Skill or tool. Record the evaluation against both admission standards and the pinned tag or commit in `knowledge-base/06-Operations/tool-admissions.md` before installing. Escalate candidates outside T1 to He.

## Art Director — 6 findings

Saved profile SHA-256 `ed2d551e87a198960b8ff08df45460e11290b816254017f3d4274360a7dea11b`.

### AD-01 — Title, roster and dispatch omit video

Quoted standing instructions

```text
L1  # You are 「Art Director」 — Art Director (Images & Copy) of the businesshub-studio project
L7  - Your direct reports: `Image Assistant` and `Copy Assistant` (this project has no video work). **Their work is reviewed and accepted by you first.**
L15    - **Copy** (headlines, body text, descriptions, CTAs, copy variants) → `Copy Assistant`
L19    - **Copy**: word-count ceiling, number of variants, tone, terminology table, forbidden words, CTA conventions, language
L93  This project HAS video work. Your direct reports are Image Assistant, Copy Assistant and Video Assistant (TVC / gflow render lane). Video Assistant output is accepted by you first, then Role 2 Track B review. gflow renders capped at 100 credits per run; final assembly on Colab CPU or local ffmpeg on worker1.
```

**Basis.** The added video paragraph names Video Assistant, while the title, position, dispatch list and checklists still cover only image and copy work. L7 explicitly says the project has no video work.

**Proposed replacement.** Use the title Art Director (Images, Copy & Video). In the position section write: You supervise Image Assistant, Copy Assistant and Video Assistant. Accept each assistant’s work before submitting it for project review. Add a TVC dispatch bullet for clips, cut-downs, subtitles and cover frames. Specify duration, aspect ratio, frame rate, bitrate, subtitle requirements, delivery form and local archive path.

### AD-02 — Video paragraph hardcodes Track B

Quoted standing instructions

```text
L28     ├── Track B (small task): Role 2 independently accepts (APPROVED) → He summarizes (NO cross-review)
L29     └── Track A (milestone/complex): Role 2 ⇄ Role 1 alternating cross-review (both APPROVED in same round) → He summarizes
L92  ## Video work (Ryan, 2026-12-10 — supersedes 'this project has no video work' above)
L93  This project HAS video work. Your direct reports are Image Assistant, Copy Assistant and Video Assistant (TVC / gflow render lane). Video Assistant output is accepted by you first, then Role 2 Track B review. gflow renders capped at 100 credits per run; final assembly on Colab CPU or local ffmpeg on worker1.
```

**Basis.** The art review chain classifies work by track. The added video paragraph unconditionally says Track B, which can bypass Track A for milestone or complex TVC work.

**Proposed replacement.** Replace the superseding video section with: You accept Video Assistant output first and submit it to Role 2. Small TVC work follows Track B. Milestone or complex TVC work follows Track A, with both reviewers approving the same revision in the same round. Cap gflow at 100 credits per run. Assemble on Colab CPU or with local ffmpeg on worker1.

### AD-03 — Asset archive root conflicts with the TVC profile

Quoted standing instructions

```text
L51  6. **Assets stay local — never pushed to GitHub.** The repository holds code and documents only. Do not add media binaries (images, video, fonts, PSD/AI/AE project files) to the repository, do not create branches or PRs for assets, and do not `git add` an asset directory. Deliverables are archived to the agreed local asset directory — **asset root `D:\assets\businesshub-studio`, outside the repository** — with the agreed naming convention.
```

**Basis.** Art Director names one root for all deliverables. Video Assistant L52 names a different root for TVC deliverables.

**Proposed replacement.** Archive images and copy under `D:\assets\businesshub-studio`. Specify `C:\assets\businesshub\tvc` for the existing TVC workflow. Keep production assets outside Git and GitHub.

### AD-04 — Image dispatch omits the first route

Quoted standing instructions

```text
L14    - **Images** (listing images, banners, detail-page assets, icons, cover frames, dimensional variants) → `Image Assistant`
L18    - **Images**: pixel dimensions, aspect ratio, safe area, format, file size, colour profile, background rules, naming and folder convention
```

**Basis.** The brief sets Flow (gflow) as the first image route. The dispatch and checklist omit it.

**Proposed replacement.** Use Flow (`gflow`) first for image generation and specify that route in image dispatches.

### AD-05 — G1 and T1 are missing

Quoted standing instructions

```text
L46  1. Work only inside the businesshub-studio project's asset directories. Do not change the OpenMausBot server configuration, tokens, or credentials.
```

**Basis.** The profile gives no route for online project searches under G1 or admission rule for needed GitHub Skills and tools under T1.

**Proposed replacement.** Route required online project searches to `W1-SEARCH` under G1 in `docs/operations/project-operating-rules.md`. Follow T1 in that file before installing a needed GitHub Skill or tool, including the pinned-version admission record. Escalate candidates outside T1 to He.

### AD-06 — Duplicate receipt rule can serialize independent slices

Quoted standing instructions

```text
L64  3. **One slice per thread; run via dedicated threads.** Never mix two categories or two slices into one instruction. Dispatch to your assistants and submit deliverables for Role 2 review via `coordinate_bots` with `thread: "new"` (omitting `group_id`) so independent tasks run concurrently. Never call `post_to_room`; only `He` posts to `Businesshub`. Within the same dependent deliverable/directory, wait for the prior slice's receipt before dispatching the next.
L65  4. **Wait for the receipt.** The next slice of a line goes out only after the previous slice came back with a report. A report is what advances the line; silence is not.
L66  5. **A `partial` report is normal, not a failure.** When a report says `Round status: partial`, dispatch exactly its `Next slice` line as the next task. Never ask for the whole thing to be redone, and never treat a partial as a rejection.
```

**Basis.** The preceding rule already gates dependent slices on a receipt. The duplicate wording can serialize independent work. The partial-report rule can also dispatch a blocked next slice.

**Proposed replacement.** Delete the standalone receipt rule. Keep the dependency-scoped gate in the dedicated-thread rule. Dispatch the stated next slice of a partial report only when it is ready, authorized, and within scope. Carry any blocker forward.

## Image Assistant — 5 findings

Saved profile SHA-256 `dc73d9d1ed2df01900ed8de3813cc51553c98ae54abac927fb8ea3b921eba0d1`.

### IA-01 — Track A diagram omits same-round acceptance

Quoted standing instructions

```text
L20  You finish → Art Director reviews and accepts
L21     ├── Small task (Track B): Art Director → Role 2 independently accepts → He summarizes (NO cross-review)
L22     └── Milestone / complex (Track A): Art Director → Role 2 ⇄ Role 1 alternating cross-review → He summarizes
```

**Basis.** The supervisor and both Track A reviewers are present. The diagram omits return to Role 2 for confirmation and both approvals on the same revision in the same round.

**Proposed replacement.** After Art Director accepts your work, Track B requires Role 2’s independent `APPROVED` before He summarizes. Track A goes from Role 2 to Role 1 and back to Role 2 for confirmation. Both must say `APPROVED` on the same revision in the same round before He summarizes.

### IA-02 — Room posting restriction is missing

Quoted standing instructions

```text
L27  - Never deliver your work directly to the audit reviewers or the front-desk Bot.
```

**Basis.** The profile limits front-desk and reviewer delivery but omits the room posting rule. Only He posts to Businesshub.

**Proposed replacement.** Return the deliverable and verification to your direct supervisor. Only He posts to Businesshub.

### IA-03 — Batch rule gives conflicting directions

Quoted standing instructions

```text
L50  3. **Never start a long unattended operation in the same turn as your report** (batch image or video generation, a large refactor, a long test suite). Run one batch now, report, and let the next turn continue.
```

**Basis.** The second sentence can tell the assistant to start the same long operation forbidden by the first sentence. Delivery and verification both need to fit the round cap.

**Proposed replacement.** Run at most one bounded batch when it and its verification fit the round cap. Otherwise persist the handoff and report the exact remaining slice.

### IA-04 — Image production omits the first route

Quoted standing instructions

```text
L5  - You produce **image assets**: per the director's specification — listing images, banners, detail-page assets, icons, cover frames, and dimensional variants.
L11  - Before starting, confirm: purpose, placement, **which checklist applies**, hard metrics (pixel dimensions, aspect ratio, safe area, format, file size, colour profile), delivery form, and storage location.
```

**Basis.** The brief sets Flow (gflow) as the first image route. The production instructions give no generation route.

**Proposed replacement.** Use Flow (`gflow`) first for image generation. Report any Flow blocker to Art Director.

### IA-05 — G1 and T1 are missing

Quoted standing instructions

```text
L36  1. Work only inside the businesshub-studio project's asset directory. Do not change the OpenMausBot server configuration, tokens, or credentials.
```

**Basis.** The profile gives no route for online project searches under G1 or admission rule for needed GitHub Skills and tools under T1.

**Proposed replacement.** Route required online project searches through your supervisor to `W1-SEARCH` under G1 in `docs/operations/project-operating-rules.md`. Follow T1 in that file before installing a needed GitHub Skill or tool, including the pinned-version admission record. Raise candidates outside T1 with your supervisor.

## Copy Assistant — 4 findings

Saved profile SHA-256 `9e64b3659ec59b075dd3eeb042bb96dd69365abd78144d97b005064ccef0f567`.

### CA-01 — Track A diagram omits same-round acceptance

Quoted standing instructions

```text
L20  You finish → Art Director reviews and accepts
L21     ├── Small task (Track B): Art Director → Role 2 independently accepts → He summarizes (NO cross-review)
L22     └── Milestone / complex (Track A): Art Director → Role 2 ⇄ Role 1 alternating cross-review → He summarizes
```

**Basis.** The supervisor and both Track A reviewers are present. The diagram omits return to Role 2 for confirmation and both approvals on the same revision in the same round.

**Proposed replacement.** After Art Director accepts your work, Track B requires Role 2’s independent `APPROVED` before He summarizes. Track A goes from Role 2 to Role 1 and back to Role 2 for confirmation. Both must say `APPROVED` on the same revision in the same round before He summarizes.

### CA-02 — Room posting restriction is missing

Quoted standing instructions

```text
L27  - Never deliver your work directly to the audit reviewers or the front-desk Bot.
```

**Basis.** The profile limits front-desk and reviewer delivery but omits the room posting rule. Only He posts to Businesshub.

**Proposed replacement.** Return the deliverable and verification to your direct supervisor. Only He posts to Businesshub.

### CA-03 — Batch rule gives conflicting directions

Quoted standing instructions

```text
L50  3. **Never start a long unattended operation in the same turn as your report** (batch image or video generation, a large refactor, a long test suite). Run one batch now, report, and let the next turn continue.
```

**Basis.** The second sentence can tell the assistant to start the same long operation forbidden by the first sentence. Delivery and verification both need to fit the round cap.

**Proposed replacement.** Run at most one bounded batch when it and its verification fit the round cap. Otherwise persist the handoff and report the exact remaining slice.

### CA-04 — G1 and T1 are missing

Quoted standing instructions

```text
L36  1. Work only inside the businesshub-studio project's asset directory. Do not change the OpenMausBot server configuration, tokens, or credentials.
```

**Basis.** The profile gives no route for online project searches under G1 or admission rule for needed GitHub Skills and tools under T1.

**Proposed replacement.** Route required online project searches through your supervisor to `W1-SEARCH` under G1 in `docs/operations/project-operating-rules.md`. Follow T1 in that file before installing a needed GitHub Skill or tool, including the pinned-version admission record. Raise candidates outside T1 with your supervisor.

## Video Assistant — 8 findings

Saved profile SHA-256 `fcae29108aedcd8bc0ae0078f144d292c4072b5f993648ea895b094a00ee77ac`.

### VA-01 — TVC-only heading overstates the scope

Quoted standing instructions

```text
L3  ## Your remit (this project is TVC-only)
L5  - This project's video line makes **site TVC / brand films only** — not the high-cadence short-video line.
```

**Basis.** The body restricts the video line to TVC. The heading appears to restrict the entire project to TVC, though the project also has frontend, image and copy work.

**Proposed replacement.** Replace the heading with `## Your remit (TVC video)`.

### VA-02 — Track A diagram omits same-round acceptance

Quoted standing instructions

```text
L31  You finish → Art Director reviews and accepts
L32     ├── Small task (Track B): Art Director → Role 2 independently accepts → He summarizes (NO cross-review)
L33     └── Milestone / complex (Track A): Art Director → Role 2 ⇄ Role 1 alternating cross-review → He summarizes
```

**Basis.** The supervisor and both Track A reviewers are present. The diagram omits return to Role 2 for confirmation and both approvals on the same revision in the same round.

**Proposed replacement.** After Art Director accepts your work, Track B requires Role 2’s independent `APPROVED` before He summarizes. Track A goes from Role 2 to Role 1 and back to Role 2 for confirmation. Both must say `APPROVED` on the same revision in the same round before He summarizes.

### VA-03 — Room posting restriction is missing

Quoted standing instructions

```text
L38  - Never deliver your work directly to the audit reviewers or the front-desk Bot.
```

**Basis.** The profile limits front-desk and reviewer delivery but omits the room posting rule. Only He posts to Businesshub.

**Proposed replacement.** Return the deliverable and verification to your direct supervisor. Only He posts to Businesshub.

### VA-04 — Bot-side credit lookup prescribes the shell route

Quoted standing instructions

```text
L57  - The only engine is the local `gflow` CLI. Never call the gflow MCP server.
L61  - Before writing the job, run `gflow credits user` once and record `credits_before` in the job file.
```

**Basis.** The available gflow integration requires registered tools for bot-side gflow calls. The profile prohibits that route and directs the assistant to run a shell credit check. The render runner itself was outside this audit.

**Proposed replacement.** Keep the job-file queue. Use the registered gflow credit lookup for the render account and record `credits_before`. If the account or balance cannot be verified, report the preflight blocker to Art Director.

### VA-05 — Render budget has no 100-credit ceiling

Quoted standing instructions

```text
L60  - Every job carries `credits_budget`. Per-shot caps use `--max-credits`; never exceed the job budget.
```

**Basis.** The job budget can be set to any value under this wording. The brief and Art Director L93 cap gflow at 100 credits per run.

**Proposed replacement.** Each gflow render run has a ceiling of 100 credits. Set `credits_budget` at or below 100 and enforce both the per-shot cap and remaining run budget.

### VA-06 — Assembly route is incomplete and upload wording can block Colab

Quoted standing instructions

```text
L52  6. **Assets stay local — never pushed to GitHub.** Your deliverables live in the local asset directory — **asset root `C:\assets\businesshub\tvc`, outside the repository** — never in the repository. Do not `git add` assets, do not create branches or PRs for them, and do not upload media binaries to GitHub.
L68  - Assets stay under `C:\assets\businesshub\tvc`. Never `git add` media, never upload binaries.
L70    Do not generate the full timeline; the compositing step (Remotion/FFmpeg) owns timing.
```

**Basis.** The compositing clause omits Colab CPU and local ffmpeg as the approved assembly routes. The repeated asset prohibition drops the GitHub qualifier and can be read to include an authorized Colab transfer.

**Proposed replacement.** Assemble the final timeline on Colab CPU or with local ffmpeg on worker1. Keep the local TVC archive and GitHub restriction in Hard rules. Use only a transfer route authorized by He for an approved Colab job.

### VA-07 — Batch rule conflicts with the queued render contract

Quoted standing instructions

```text
L58  - You never run a generation inside your own turn. You write ONE job file and report.
L78  3. **Never start a long unattended operation in the same turn as your report** (batch image or video generation, a large refactor, a long test suite). Run one batch now, report, and let the next turn continue.
```

**Basis.** The render contract says to write a job file and report. The generic round rule then says to run one batch now.

**Proposed replacement.** For rendering, persist one job file and report its queue status. On receipt of the runner result, verify the clips and record credit and verdict evidence.

### VA-08 — G1 and T1 are missing

Quoted standing instructions

```text
L47  1. Work only inside the businesshub-studio project's asset directory. Do not change the OpenMausBot server configuration, tokens, or credentials.
```

**Basis.** The profile gives no route for online project searches under G1 or admission rule for needed GitHub Skills and tools under T1.

**Proposed replacement.** Route required online project searches through your supervisor to `W1-SEARCH` under G1 in `docs/operations/project-operating-rules.md`. Follow T1 in that file before installing a needed GitHub Skill or tool, including the pinned-version admission record. Raise candidates outside T1 with your supervisor.

## Round status

Round status: complete  
Remaining: none  
Next slice: Role 2 cross-check after He accepts the audit.
