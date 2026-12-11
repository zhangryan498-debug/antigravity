# WS3 — Change log for Joint Draft v2

- Status: **Draft v2. Not signed.**
- Compiled by: Framework Builder & Reviewer (Role 2), 2026-12-02, after 22:01 Jakarta time
- Purpose: map every item of the two v1 sign-offs (`signoff-v1-role1.md`, `signoff-v1-role2.md`) and Ryan's four decisions to where and how Draft v2 handles it.
- No new evidence was gathered in round 4. No fact was re-measured.
- Locations are given by section, step or row name. Step numbers are those of Draft v2.

## 1. The v1 snapshot

The five v1 files were copied unchanged into `v1\` before any edit. Their SHA-256 values match the values both reviewers pinned.

| File in `v1\` | SHA-256 |
|---|---|
| `audit.md` | `78B5B116BC3632EBF384A70BFAABD76E29F094418285D16E37CDD63690BA738F` |
| `synapsevault-eval.md` | `063E58529F5D17112B10931B4D8A437750BDE49AB7638A5B9958218BC9DD9838` |
| `plan.md` | `DDFA73DC59932246BCDF77BD27AF17E870BA0215724D2CDB7EF9B1619D82D95B` |
| `verdict.md` | `D8F4B29B7AFBE4753B5B07128B7025E3DF57B57C80B804CCBDAA2FB005655008` |
| `changelog-v1.md` | `AFF1A1825A28FD27D0A05A1F9C6AFDDF47125B2AB860942DB2E22023E1C84AAD` |

## 2. Ryan's decisions (2026-12-02)

The quotes are recorded verbatim in the decision list, which is identical in `plan.md` and `verdict.md` (section "Ryan's decisions (2026-12-02)").

| # | Ryan's decision (verbatim) | How Draft v2 records it | Location |
|---|---|---|---|
| 1 | "Allowed for the team to fill in bot memory, provided that the supervisor's memory has no issues and is accurate and error-free." | Authorised, with Ryan's condition. New step 1.0 "Supervisor memory check" before step 1.1. "Supervisor" is read as covering all three chiefs, pending Ryan's confirmation. | `plan.md` decision 1, Stage 1 step 1.0 and its note, Open items row 1; `verdict.md` decision 1, Plan item 1 |
| 2 | "Add the line to the three team leads' standing instructions." | Decided and applied. He has applied it to He and Role 2. Role 1 gets it after its current run ends. | `plan.md` decision 2, Open items row 3; `verdict.md` decision 2, Confirmation; `audit.md` section 7 |
| 3 | "Bot memory has no backup anywhere else." | Answered. Setting up a backup was not authorised. Kept as an open risk. | `plan.md` decision 3, Open items last row; `verdict.md` decision 3, Reasoning point 6; `audit.md` G11, section 3, section 6 |
| 4 | "Approved to proceed with conducting the SynapseVault trial." | Approved. Scope note from the request: pinned commit `918fb45`, test data only. Points (a), (b) and (c) are listed as awaiting Ryan's clarification and are not resolved here. Stage 3 stays blocked until they are answered. | `plan.md` decision 4, Stage 3 status, Open items row 2; `verdict.md` decision 4, Plan item 3; `synapsevault-eval.md` Recommendation |

## 3. Role 1's items (R1-1 to R1-8)

| Item | Subject | Disposition | Location in Draft v2 |
|---|---|---|---|
| R1-1 | H6 / K17: limit what Stage 2 proves | **Applied, merged with R2-1 in one wording.** The first unaided answer is recorded before any search; the retrieved answer and its source are recorded separately. Either route may earn a 2a pass. A pass establishes a correct handoff for the four tested bots. A department entry is credited only where the recorded source shows it was used. The two untested paths keep the label "code-read, not live-tested". | `plan.md` Stage 2 Method (items 1 to 3), gate 2a, "Limits of a pass", Open items rows 4 to 6; `audit.md` 1.6 last paragraph; `verdict.md` "Read from code, not seen live" closing line |
| R1-2 | R1-X B5 / K15: prove per-bot exposure before touching the working team | **Applied as a precondition.** New step 3.0: named-reader visibility and nonparticipant exclusion are shown in an isolated OpenMausBot instance with mock identities. If that evidence is unavailable, the pilot stops before the service is registered in the working configuration. Step 3.1 runs only after 3.0 passes. | `plan.md` steps 3.0 and 3.1, Open items row "Per-bot server exposure"; `verdict.md` Plan item 3; `synapsevault-eval.md` section 5 closing line |
| R1-3 | R1-X B0 / E3: match the write-boundary claim to its evidence | **Applied.** E3 requires a record of the pilot process's actual write destinations. E3 is left unverified if the observation covers only the pilot folder and its parent. | `plan.md` entry test E3, Open items row "Pilot write boundary" |
| R1-4 | K19 / R1-X Stage D: retest the failure that justified the pilot | **Applied.** Step 3.3 seeds the same three mock decisions with revisions and receipt pointers. New step 3.4 records whether the pilot resolves each cited native failure; if only gate 2b failed, the corrected-revision handoff is repeated with all four bots. The report states that record before any recommendation of wider use. Because clarification (a) is open, step 3.4 also says what is recorded if Stage 2 logged no failure. | `plan.md` steps 3.3, 3.4 and 3.7. Later steps are renumbered: v1 3.4 is 3.5, v1 3.5 is 3.6, v1 3.6 is 3.7. |
| R1-5 | N-4: withdraw drills on either outcome | **Applied.** Withdrawal follows both outcome branches. On failure, the question, observed answer, expected revision and receipt are retained first. Each chief checks the current revision and withdraws only the three drill entries it filed. | `plan.md` Stage 2, "Drill withdrawal, on either outcome" and "If a gate fails" |
| R1-6 | H2 / R1-X A3: check entries only in departments they bind | **Applied.** Step 1.1 gives each decision its applicable departments. In step 1.3 He compares the filing receipts from those departments with the source id and revision. Both copies are required for shared decisions and all drills. The Flow rule is the example. | `plan.md` Stage 1 steps 1.1, 1.2 (check column) and 1.3 |
| R1-7 | H7 / K21: complete decision 4 and keep one decision list | **Applied, merged with R2-3 in one wording, with two notes.** Operator and retention stay together under decision 4. The participant-to-mock-scope assignments are a table in Stage 3. Note 1: by He's round-4 instruction these are not settled by the compilers; they are proposed and listed under clarifications (b) and (c), awaiting Ryan. Note 2: Role 1 asked for a link in `verdict.md` in place of the second list. He's round-4 instruction is one list kept identical in both files, so `verdict.md` carries an identical copy and names `plan.md` as the working copy. There is no second, different list. | `plan.md` decision 4, Stage 3 "Operator and retention" and "Participants and mock scopes"; `verdict.md` "Ryan's decisions (2026-12-02)" and the line under the table |
| R1-8 | H5 / K10: correct the inventory history | **Applied.** "differ only by time of reading" is replaced. The row now separates Role 2's counting errors for Backend Lead and Backend Assistant (the files already existed before the inspection) from the later growth of the Frontend Assistant log count and the journal file count. The accepted totals of 19 logs and 10 journals are kept. | `changelog-v1.md` row K10 |

## 4. Role 1's seven rulings

| Ruling | Role 1's ruling | Disposition | Location in Draft v2 |
|---|---|---|---|
| K22, standing instructions | Keep both positions for Ryan in decision 2 | **Overtaken by Ryan's decision 2.** Ryan decided to add the line. The decision is recorded as decided and applied, with its status. The two reviewer positions remain in the v1 record (`v1\plan.md`, decision 2). | `plan.md` and `verdict.md` decision 2 |
| K17, unaided recall | Accept search-assisted answers for 2a; report unaided results separately; no separate unaided threshold | **Applied.** | `plan.md` Stage 2 Method items 1 and 2, gate 2a |
| N-3, downstream participants | Accept Image Assistant and Backend Assistant; this samples one OpenAI-compatible model | **Applied.** "(proposed)" is removed from the Stage 2 bot table. The one-model limit is stated. | `plan.md` Stage 2 "Bots" and "Limits of a pass" |
| K19, correction | Keep gate 2b at 4 of 4 on the new revision; item 4 applies if this gate triggers the pilot | **Applied.** | `plan.md` gate 2b and step 3.4 |
| N-4, drill authority | Keep filing, one correction and withdrawal under decision 1, with the failure cleanup of item 5 | **Applied.** | `plan.md` decision 1 and Stage 2 "Drill withdrawal, on either outcome" |
| K20, optional features | Keep the scanner, auto-curator and paid kit off throughout the pilot | **Applied.** The fixed setting now says "throughout the pilot". | `plan.md` Stage 3 fixed settings, "Loopback only" |
| K21, operator and retention | Keep both under decision 4 and include the readable scopes of item 7 | **Applied, with R1-7 and R2-3.** Awaiting Ryan under clarifications (b) and (c). | `plan.md` decision 4 and Stage 3 participant table; `changelog-v1.md` row K21 |

## 5. Role 2's items (R2-1 to R2-3)

| Item | Subject | Disposition | Location in Draft v2 |
|---|---|---|---|
| R2-1 | Stage 2 cannot close the two "code-read, not live-tested" labels | **Applied, merged with R1-1 in one wording.** All five exact changes are made. Three sentences are tightened so that they also meet R1-1: delivery of a department entry is credited only where the recorded source shows the entry was used, and the cross-department row gives Role 1's reason (identical fixtures in both departments). In `audit.md` 1.6 "leaves the private indexes as templates" became "does not fill the private indexes", because decision 2 may now add entries to a chief's private index. | `audit.md` 1.6 last paragraph; `plan.md` Open items rows 4 to 6 and Stage 2 "Limits of a pass"; `verdict.md` "Read from code, not seen live" closing line |
| R2-2 | Gate result undefined when an answer is excluded | **Applied.** An excluded answer is asked once more in another new thread. A second exclusion counts as wrong. The total stays 12 for gate 2a and 4 for gate 2b. | `plan.md` Stage 2 Method item 4, gate 2b |
| R2-3 | Part of Role 1's decision point 3 was dropped from decision 4 | **Applied, merged with R1-7 in one wording.** Decision 4 now carries the operator, the participant list, the question whether mock records may go to those bots' model providers, and the retention period, as clarifications (b) and (c). Role 2's proposed sentence "Readable scope is not asked" is withdrawn in favour of Role 1's item 7 and ruling K21: readable scope is asked, as the participant-to-mock-scope table. The K21 "Why" cell is rewritten to match. | `plan.md` decision 4 and Stage 3 participant table; `changelog-v1.md` rows K21 and "Ryan 3" in section 3.6 |

## 6. Overlaps resolved with one wording

| Overlap | Wording used | Why it meets both |
|---|---|---|
| R1-1 with R2-1 | "A pass establishes a correct handoff for the four tested bots. ... Delivery of a department entry is credited only for the answers whose recorded source shows that the entry was used. ... A pass therefore does not test the private index or the cross-department search boundary. Both keep the label "code-read, not live-tested"." | It keeps Role 2's two open labels and the split of the open-items row, and it adds Role 1's source condition and unaided-first record. |
| R1-7 with R2-3 | Decision 4, clarifications (b) and (c), plus the Stage 3 participant-to-mock-scope table. | It keeps operator and retention together and asks about scopes (Role 1), and it restores participants and the model-provider question (Role 2). |

## 7. Other changes in Draft v2

| Change | Location |
|---|---|
| Titles and status lines say Draft v2 | All four content files |
| "If both gates pass: stop" no longer says that no pilot is proposed. Whether the trial runs after a pass is clarification (a) and is not answered here. | `plan.md` Stage 2 "If both gates pass", Stage 3 status |
| The decision list moved up, directly after the recommendation, and became a record of decisions taken | `plan.md`, `verdict.md` |
| Reasoning point 2 is put in the past tense ("when audited"), because decision 2 lets the chiefs' indexes change | `verdict.md` Reasoning |
| Step 3.0 notes that setting up the isolated instance is itself part of the pilot and waits for the same clarifications | `plan.md` step 3.0 |

## 8. Still open after Draft v2

1. Ryan's confirmation that "supervisor" in decision 1 covers all three chiefs.
2. Ryan's answers to decision 4 clarifications (a), (b) and (c). Stage 3 is blocked until then.
3. The decision-2 line in Role 1's standing instructions, after Role 1's current run ends.
4. No off-machine backup exists. Setting one up is not authorised.
5. Role 1's ruling on the two notes under R1-7 (proposed, not approved, scope table; identical copy in place of a link).
6. The two "code-read, not live-tested" labels that no stage of the plan closes.

## 9. Scope kept in round 4

Changed: the five joint files, edited in place. New: `v1\` with five unchanged copies, and this file. No Bot, memory, skill, setting, branch, PR or environment was changed by this round. Nothing was installed or cloned. No SynapseVault code ran. No Stage 1 filing was done. No file was deleted.
