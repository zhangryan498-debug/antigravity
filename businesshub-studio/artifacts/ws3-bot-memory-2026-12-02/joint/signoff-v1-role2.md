CHANGES REQUESTED

# WS3 round 3 — Sign-off on Joint Draft v1 · Role 2

- Reviewer: Framework Builder & Reviewer (Role 2)
- Written: 2026-12-02, after 21:55 Jakarta time, read-only
- Role 1's sign-off was not read before this was written. No `signoff-v1-role1.md` existed in `joint\` when I started.
- Role 2 compiled Draft v1. Items 1 to 3 below are faults in my own compilation.

## Subject

SHA-256 prefixes computed at the start of this review. All five match the values He pinned at 21:55.

| File | SHA-256 prefix | Pinned | Match |
|---|---|---|---|
| `audit.md` | `78B5B116BC36` | `78B5B116BC36` | yes |
| `synapsevault-eval.md` | `063E58529F5D` | `063E58529F5D` | yes |
| `plan.md` | `DDFA73DC5993` | `DDFA73DC5993` | yes |
| `verdict.md` | `D8F4B29B7AFB` | `D8F4B29B7AFB` | yes |
| `changelog-v1.md` | `AFF1A1825A28` | `AFF1A1825A28` | yes |

## Changes requested

### 1. Item ID: `plan.md` Open items rows 1 and 2; `audit.md` 1.6; `plan.md` Stage 2 "Limits of a pass"; `verdict.md` "Read from code, not seen live"

**Fault.** The draft says Stage 2 closes two "code-read, not live-tested" labels that Stage 2 cannot close.

**Evidence.**

- `plan.md` line 38: "Private indexes are not filled." (changelog K1).
- `audit.md` line 68: nine of ten private indexes are the template, and the host skips a template. The three non-Claude Stage 2 bots (Role 1, Image Assistant, Backend Assistant) are all at 211 B in table 1.2.
- `audit.md` line 111 says it itself: "The nine templates cannot serve as a positive example, because a template is skipped." The next sentence then says "The Stage 2 test in `plan.md` covers this."
- `plan.md` line 135: "Private index delivery on non-Claude engines | code-read, not live-tested | Stage 2".
- So in Stage 2 no non-Claude bot has a private index entry to receive. A 12 of 12 pass shows that department entries reach those bots. It shows nothing about the private index.
- `plan.md` line 136: "Cross-department reach from Frontend & Art | code-read, not live-tested | Stage 2". The open label (`audit.md` line 174) is that a search from Frontend & Art does not reach another department. In Stage 2 the entries are filed in Frontend & Art itself (step 1.2, 1.4), so no answer tests that boundary.
- Effect if left: after a Stage 2 pass both labels would be dropped with no evidence. This is against He's resolution that code-only claims stay labelled.

**Exact change.**

1. `audit.md` 1.6, last sentence. Replace "The Stage 2 test in `plan.md` covers this." with: "Stage 2 in `plan.md` tests delivery of department entries on these engines. It does not test the private index, because Stage 1 leaves the private indexes as templates. This label stays open; no stage of the plan depends on it."
2. `plan.md` Open items, row 1. Replace with two rows:
   - "Department entry delivery on non-Claude engines | code-read, not live-tested | Stage 2, for the tested bots"
   - "Private index delivery on non-Claude engines | code-read, not live-tested | Not closed by this plan. No stage depends on it."
3. `plan.md` Open items, row 2. Replace with: "Search from Frontend & Art does not cross departments | code-read, not live-tested | Not closed by this plan. Stage 2 shows only that entries filed in Frontend & Art reach its bots."
4. `plan.md` Stage 2, "Limits of a pass", last sentence. Replace with: "A pass shows, for the tested bots, that department entries are delivered on all four engines and reach both working departments. It does not test the private index or the cross-department search boundary."
5. `verdict.md` "Read from code, not seen live", closing line. Replace with: "Each stays labelled "code-read, not live-tested" until a stage tests it. No stage of the plan tests the first item."

### 2. Item ID: `plan.md` Stage 2 Method and gate 2a (changelog K17)

**Fault.** The pass condition is undefined when an answer is excluded.

**Evidence.**

- `plan.md` line 57: "An answer that came from the filing thread or from the recent-work digest is recorded as such and does not count."
- `plan.md` line 61: gate 2a needs "12 of 12".
- Role 1 and Role 2 file the drill entries (step 1.4) and are also two of the four tested bots, so an excluded answer is likely, not a corner case.
- The draft does not say whether an excluded answer fails the gate, is asked again, or lowers the total. Two readers can reach opposite results from the same run.

**Exact change.** `plan.md` Stage 2 Method, add after the sentence on line 57: "An excluded answer is asked once more in another new thread. If the second answer is also excluded, it counts as wrong. The total stays 12."

Apply the same sentence to gate 2b with "The total stays 4."

### 3. Item ID: changelog K21; `plan.md` decision 4 (Role 1's decision point ③)

**Fault.** Part of a Role 1 point was dropped with no stated reason.

**Evidence.**

- `role1\cross-review.md` line 174, decision ③: Ryan names the curator, the operator and restore owner, the first members, the readable scope, whether redacted content may reach the chosen models, and the retention period.
- Changelog K21: "Operator, readable scope, retention ... Folded into decision 4."
- `plan.md` line 129, decision 4, names only the operator and the retention period. First members, readable scope and the question about content reaching the models are not in it.
- Changelog 3.6 says the model question "is in the 'What leaves this PC' rule". That rule (`plan.md` line 25) is conditional on Ryan asking; it does not ask him.

**Exact change.**

1. `plan.md` decision 4, Recommended column. Replace the second sentence with: "A "go" also names the operator (curation, tokens, restore), confirms the participant list (Role 2 first, then one bot per other engine), confirms that mock records may be sent to those bots' model providers, and sets the retention period for pilot data."
2. Changelog K21, "Why" column. Replace with: "They only matter if the pilot goes ahead. Readable scope is not asked: the pilot holds mock data only, in the scopes fixed by entry tests E4 and E6."

## Checked and found in order

**He's round-3 resolutions.** All present: verdict NO (`verdict.md` line 7, `audit.md` line 10); Stage 1 per department (`plan.md` lines 12, 32); Stage 2 one bot per engine, 12 of 12, stop on a pass (lines 13, 61, 66); Stage 3 pinned at `918fb45`, mock data only, only if Stage 2 fails and Ryan agrees (lines 74 to 77); trace-scope finding kept as "Not reproduced by anyone" and made entry test E4 (`synapsevault-eval.md` line 63, `plan.md` line 89); one list of four decisions, identical in `plan.md` and `verdict.md`; no Chinese text in any of the five files (searched). Code-only claims are labelled, except for the closure fault in item 1.

**My own round-2 rows (changelog section 4).** I read every row against the draft. Each is adopted or has a reason: A8 "has never run" replaced by K3; M2 reduced by K5 and K6; M3 kept as an overlap by K4; N5 kept without the rupiah figure; P6 config backup changed by K15; D6 reduced to "the group record decides" by K12; the approval gate on the Stage 0 list dropped with its reason; "each bot records its own role facts" dropped by K1. I accept all of these.

**Role 1's points (changelog section 3).** I read every CHANGE and MISSING row of `role1\cross-review.md` against the draft. Apart from item 3, I found no row dropped. Three rows are carried in shorter form, and I judge them acceptable; Role 1 may rule otherwise:

- Line 29 (skills): the draft drops my wrong claim (K5) and names two loading paths, not Role 1's three-way distinction.
- Line 107 (R5): Role 1 requires both OpenAI-compatible models before use by all bots. The draft states the limit (`plan.md` line 70) and follows He's "one bot per engine".
- Line 124 (B5): Role 1 forbids changing the working team's configuration if a server can only be shared with all bots. Step 3.1 adds the entry, tests, and removes it if scoping fails.

## My position on the points left for sign-off

| Point | Position |
|---|---|
| K17, "unprompted" as a hard gate | No. Count a correct answer by either route and report the search count, as drafted, with the fix in item 2. |
| N-3, Image Assistant and Backend Assistant | Accept. |
| K22, standing-instruction line | Unchanged: yes. Leaving it to Ryan with both positions is correct. |
| K19 gate 2b, N-4 drill entries, K20, K21 | Accept, with item 3 for K21. |

## Scope kept

Read-only. No Bot, memory, skill, setting or environment was changed. Nothing was installed, cloned or run, and no SynapseVault code was executed. No tracked file, branch or PR was touched. The only file written is this one. A short record is posted in the Businesshub group chat.

## Not verified

- No fact in Draft v1 was re-measured on this PC in this round. The review compares the five files with the two cross-reviews and with each other.
- Role 1's source reading of SynapseVault is still accepted, not re-verified.
