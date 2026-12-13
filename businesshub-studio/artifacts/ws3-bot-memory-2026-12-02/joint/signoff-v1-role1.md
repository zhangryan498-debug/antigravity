CHANGES REQUESTED

1. **H6 / K17 — Limit what Stage 2 proves.** In `plan.md:57–70,135–136` and `audit.md:111`, record the first unaided answer before any search, then record the retrieved answer and source if needed. Either route may earn a 2a pass. A pass establishes a correct handoff for the four tested bots. Credit a department entry only where the recorded source shows it was used. Keep private-index delivery on non-Claude engines and direct team search across the department boundary labelled **code-read, not live-tested** for the untested paths. Step 1.4 puts identical fixtures in both departments, and Stage 1 leaves private indexes empty for these testers (`plan.md:34,38`). Either search or a local department copy can yield 12/12 without exercising those paths.
2. **R1-X B5 / K15 — Prove per-bot exposure before touching the working team.** Change `plan.md:97` so the operator first demonstrates named-reader visibility and nonparticipant exclusion in an isolated OpenMausBot instance with mock identities. If that evidence is unavailable, stop before registering the service in the working configuration. The current step adds it before checking exposure. The ordinary add route has no demonstrated per-bot guarantee (`synapsevault-eval.md:91–95`). This restores the condition marked adopted in `changelog-v1.md:172` from `../role1/cross-review.md:124`.
3. **R1-X B0 / E3 — Match the write-boundary claim to its evidence.** In `plan.md:88`, require a record of the pilot process's actual write destinations before passing E3. Leave E3 unverified if the observation covers only the pilot folder and its parent. Listings of those two directories cannot establish the stated machine-wide result. The original condition covers the allowed write paths (`../role1/cross-review.md:119,170`).
4. **K19 / R1-X Stage D — Retest the failure that justified the pilot.** In `plan.md:98–102`, seed the same three mock decisions with revisions and receipt pointers. Before recommending wider use, record whether the pilot resolves each cited native failure. If only gate 2b failed, repeat the corrected-revision handoff with all four bots. The 12 initial answers in step 3.3 and the storage checks in 3.4 can both pass while a bot still cites the old revision (`plan.md:61–68`, `../role1/cross-review.md:172`).
5. **N-4 — Withdraw drills on either outcome.** At `plan.md:66–68`, put withdrawal after both outcome branches. On failure, first retain the question, observed answer, expected revision and receipt. Each chief then checks the current revision and withdraws only the three drill entries it filed. Line 66 specifies withdrawal only on a pass, while decision 1 and `changelog-v1.md:76` cover withdrawal after Stage 2.
6. **H2 / R1-X A3 — Check entries only in departments they bind.** In `plan.md:31–34`, give each decision its applicable departments. Have He compare the filing receipts from those departments with the source ID and revision. Require both copies for shared decisions and all drills. Step 1.2 limits filing by applicability, but step 1.3 requires two copies of every entry. The Flow rule for Image Assistant illustrates the difference (`audit.md:119`).
7. **H7 / K21 — Complete decision 4 and keep one decision list.** In `plan.md:129`, keep operator and retention together and specify the approved participant-to-mock-scope assignments for a go decision. Line 80 sets token constraints but leaves those assignments open. The changelog says readable scope was folded into decision 4 (`changelog-v1.md:66,216`). Replace the second numbered list at `verdict.md:35–40` with a link to the four decisions in the plan.
8. **H5 / K10 — Correct the inventory history.** Replace “differ only by time of reading” in `changelog-v1.md:55`. Distinguish the earlier counting errors for Backend Lead and Backend Assistant from later growth in the Frontend Assistant log and journal counts. The Backend Assistant files already existed before inspection (`audit.md:156–157,163,168`). Keep the accepted totals of 19 logs and 10 journals.

## Rulings on the seven compiler choices

| Choice | Role 1 ruling |
|---|---|
| K22, standing instructions | Keep both positions for Ryan in decision 2. Role 1 recommends retaining the existing instructions. |
| K17, unaided recall | Accept search-assisted answers for 2a and report unaided results separately. There is no separate unaided pass threshold. |
| N-3, downstream participants | Accept Image Assistant and Backend Assistant. Together with the reviewers they cover four engines and both working departments. This samples one OpenAI-compatible model. |
| K19, correction | Keep gate 2b at 4/4 on the new revision. Item 4 applies if this gate triggers the pilot. |
| N-4, drill authority | Keep filing, one correction and withdrawal under decision 1, with the failure cleanup in item 5. |
| K20, optional features | Keep the scanner, auto-curator and paid kit off throughout the pilot. |
| K21, operator and retention | Keep both under decision 4 and include the readable scopes specified in item 7. |

## Revision and coverage

Role 1 independently reviewed the English Joint Draft v1 on 2026-12-02. All 90 round-2 row references and review labels match the changelog in order (24 audit, 23 evaluation, 35 plan, 8 verdict). Sections 3.1 and 3.6 also account for the open questions, proposed stages and Ryan's decisions. The reasons for dropping the empty-state test and leaving the standing-instruction decision to Ryan are recorded in K18 and K22.

The maturity verdict remains **NO**. The draft preserves departmental filing, a four-engine 12/12 blind handoff, the correction gate, and a stop on native success. A mock-only pilot pinned at `918fb45` requires a documented native failure and Ryan's agreement. The trace-scope finding remains **not reproduced**, with E4 before attachment. Businesshub receipts retain approval authority.

| Reviewed file | SHA-256 |
|---|---|
| audit.md | `78B5B116BC3632EBF384A70BFAABD76E29F094418285D16E37CDD63690BA738F` |
| synapsevault-eval.md | `063E58529F5D17112B10931B4D8A437750BDE49AB7638A5B9958218BC9DD9838` |
| plan.md | `DDFA73DC59932246BCDF77BD27AF17E870BA0215724D2CDB7EF9B1619D82D95B` |
| verdict.md | `D8F4B29B7AFBE4753B5B07128B7025E3DF57B57C80B804CCBDAA2FB005655008` |
| changelog-v1.md | `AFF1A1825A28FD27D0A05A1F9C6AFDDF47125B2AB860942DB2E22023E1C84AAD` |

This round reviewed documents only. No Bot, memory, skill, setting, branch or environment changed. Nothing was installed or cloned, and no SynapseVault code or handoff test ran.
