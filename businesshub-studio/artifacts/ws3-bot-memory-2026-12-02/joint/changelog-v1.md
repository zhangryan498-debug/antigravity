# WS3 — Change log for Joint Draft v1

- Status: **Change log of Draft v1, kept as history. Rows K10, K21 and "Ryan 3" in section 3.6 were corrected for Joint Draft v2; see `changelog-v2.md`. Not signed.**
- Compiled by: Framework Builder & Reviewer (Role 2), 2026-12-02, after 21:20 Jakarta time
- Purpose: map every difference raised in the two cross-reviews to where and how Draft v1 resolves it.
- No new evidence was gathered in round 3. Every fact in Draft v1 comes from the nine input files.

## Inputs

SHA-256 prefix and size as read at compile time.

| File | SHA-256 prefix | Bytes |
|---|---|---:|
| `role1\audit.md` | `94f42ba7b7e3` | 7,901 |
| `role1\synapsevault-eval.md` | `8b9ee614cf30` | 10,248 |
| `role1\plan.md` | `d4b4f0d1801a` | 7,123 |
| `role1\cross-review.md` | `d2983e575dc6` | 38,499 |
| `role2\audit.md` | `1eac9ef96edb` | 9,858 |
| `role2\synapsevault-eval.md` | `ee9f035769b2` | 9,061 |
| `role2\plan.md` | `cb462ccbdc5f` | 7,675 |
| `role2\verdict.md` | `7a5a220e55cc` | 1,774 |
| `role2\cross-review.md` | `3d5288de225c` | 23,576 |

The four `role2\` prefixes match the ones Role 1's cross-review says it reviewed. Role 1 wrote no `verdict.md`; its verdict line heads its `audit.md`.

How to read the tables: "R1-X" is Role 1's cross-review of Role 2 (rows are named by the Role 2 line numbers it cites). "R2-X" is Role 2's cross-review of Role 1 (rows are named by its own item numbers).

## 1. He's seven resolutions

| # | He's resolution | Where in Draft v1 |
|---|---|---|
| H1 | Verdict NO | `verdict.md` headline; `audit.md` Verdict |
| H2 | Stage 1 fill native memory, each chief in its own department. Stage 2 blind test, one bot per engine, 12 of 12, with Role 1's pass criterion: if it passes, stop. Stage 3 pilot only if Stage 2 fails and Ryan agrees. Stage 1 also waits for Ryan. | `plan.md` Recommendation, Stage 1, Stage 2, Stage 3 |
| H3 | Pin `918fb45`, mock data only, loopback only, with rollback | `plan.md` Stage 3 fixed settings and Rollback; `synapsevault-eval.md` header |
| H4 | Trace-scope finding kept, marked "not reproduced", made a pilot entry test | `synapsevault-eval.md` section 3; `plan.md` entry test E4 |
| H5 | Role 2's four withdrawn statements carried as corrections | `audit.md` section 5 (C1–C4); `synapsevault-eval.md` section 1; `verdict.md` |
| H6 | Code-read items stay labelled "code-read, not live-tested" | `audit.md` label table, 1.1, 1.6; `synapsevault-eval.md` section 5; `plan.md` Open items; `verdict.md` |
| H7 | One list of four decision points for Ryan | `plan.md` Decision points; `verdict.md` |

## 2. Differences settled by the compiler

He's instruction for every other difference: pick the better-evidenced option and say why. These are the calls made that way. Both reviewers should check them in the sign-off round.

| # | Difference | Chosen | Why |
|---|---|---|---|
| K1 | Fill every private index (Role 2 A2, check "no `MEMORY.md` is 211 bytes") or department entries only (Role 1) | Department entries only | Both roles read the same code: accepted department entries are pushed to every bot of the department. A byte count of a private file tests nothing about a handoff. Stage 2 tests the handoff. |
| K2 | How much each department files: "every decision that binds it" (Role 2) or "the fewest pointers" (Role 1) | The binding decisions | He's H2 wording. The list is agreed first in step 1.1, which keeps it short. |
| K3 | Contradiction check "has never run" (Role 2) or "skipped in the latest pass; history unknown" (Role 1) | Role 1's wording, with Role 2's cause (starts at 5 notes) | `memory-upkeep.json` holds the latest pass only. "Never" is an inference, not a reading. |
| K4 | The two Flow entries: "duplicate pair, merge" (Role 2) or "overlap, not a duplicate" (Role 1) | Overlap; no merge planned | Neither role showed the two entries say the same thing. Each chief files what binds its department. |
| K5 | "Every skill is archived under He; no other bot owns a skill" (Role 2) | Dropped | Role 1 read the code: archive source, assignment and loading in a turn are three different things. Role 2 only saw the archive. |
| K6 | "Single writer" (Role 2 G4) | Kept for the four team entries only, as "one source" | The file shows it for team entries. The sample is too small to say other bots never recorded a decision. |
| K7 | Move cited evidence into `artifacts\` (Role 2 A6) or point to it (Role 1) | Pointer, or a minimal redacted copy by its owner | Role 2's round-1 observation was not re-read, and a private copy does not show that no shared source exists. Moving or deleting private material is not in scope. |
| K8 | Benchmark figures | Role 1's | Tied to a file and line at the pinned commit. Role 2's came through a summarising reader. Both are the author's own numbers. |
| K9 | Recall description | Role 1's (Python scoring over a SQLite candidate set) | Source reading beats README reading. |
| K10 | Inventory table | Role 1's round-2 table | One observation, taken after the changes Role 2 flagged (19 logs, 10 journals). The two round-1 tables differ for two reasons. Role 2's round-1 counts for Backend Lead and Backend Assistant were counting errors: those files already existed before the inspection (`audit.md`, corrections C1 and C2). The Frontend Assistant log count and the journal file count grew later, after the first reading. The accepted totals stay 19 logs and 10 journals. |
| K11 | Template line count | "5 physical lines, 4 non-empty" | Both counts are right; they count different things. |
| K12 | Source of truth on conflict: "native entry wins" (Role 2 round 1) or "group-chat receipt decides" (Role 1) | Group-chat receipt | Role 2 already adopted it in its cross-review. It is where the two verdicts actually are. |
| K13 | Pilot data: 20–30 real Stage A facts (Role 2 B4) or three drill records (Role 1) | Mock data only | He's H3. |
| K14 | Pilot rollback: delete the folder (Role 2 round 1) or keep database and snapshot (Role 1) | Keep until Ryan sets retention | Both agree after round 2. |
| K15 | `config.json` before attaching a server: back up and restore if needed (Role 2) or never overwrite the whole shared file (Role 1) | A reference copy inside the data folder; rollback removes only the pilot's entry | The file is shared, live and holds secrets. Restoring it whole could undo unrelated changes. |
| K16 | Backup evidence | Both roles' observations, each with its label | They do not conflict. Role 2's came through a relayed copy and is labelled so. |
| K17 | Unprompted answer versus answer after search (Role 1 R1) | Gate 2a counts a correct answer by either route and reports the search count beside it | Role 1 made "unprompted" a hard gate only "if it is a hard requirement". Nobody has set that requirement. **For sign-off: say if it should be one.** |
| K18 | Test the empty state first (Role 1 stage 0) | Not carried | He's H2. Role 1's own live search already shows the empty state returns zero. |
| K19 | Correction test on the native path | Added as gate 2b | From Role 1's stage A ("after a correction both departments cite the new version"). Without it Stage 2 could pass and gap G9 stay untested. |
| K20 | Decisions on scanner, auto-curator and paid kit (Role 2 D5, D6, R7) | Not asked of Ryan; fixed "off" in the Stage 3 settings | Both roles recommend "no", and He's list has four points. Turning any of them on later is a new decision. |
| K21 | Operator, readable scope, retention (Role 1 ③, Role 2 R5, R6) | Folded into decision 4 | They only matter if the pilot goes ahead. Readable scope is asked as the participant-to-mock-scope table of decision 4 and `plan.md` Stage 3. The pilot holds mock data only, in the scopes checked by entry tests E4 and E6. |
| K22 | Standing-instruction line: add (Role 2) or drop from the plan (Role 1) | Kept as decision 2, with both positions written out | He's H7 lists it for Ryan. The reviewers did not converge; the draft does not hide that. |

New in Draft v1, in neither version:

| # | Item | Why |
|---|---|---|
| N-1 | Evidence label table in `audit.md` | Needed for H6. |
| N-2 | Gap G12 (four engines) | Role 2's cross-review item M1, given a gap number. |
| N-3 | Stage 2 proposes Image Assistant (Antigravity) and Backend Assistant (OpenAI-compatible) | H2 needs one bot per engine. This choice gives two bots per working department. Neither cross-review named the bots. **For sign-off.** |
| N-4 | Step 1.4: drill entries marked `DRILL`, withdrawn after Stage 2; decision 1 covers them | Stage 2 needs fixtures in department memory, and that is a memory change Ryan must authorise. |

## 3. R1-X: Role 1's cross-review of Role 2

### 3.1 Four open questions

| Question | Draft v1 |
|---|---|
| Can the working departments read He's team notes? | No. `audit.md` 1.4 |
| Does an added server mount on four engines? | Code path exists on all four; code-read, not live-tested. `synapsevault-eval.md` section 5 |
| Off-machine backup? | Unknown. `audit.md` section 3; decision 3 |
| How do non-Claude engines get the private index? | Host assembly; code-read, not live-tested. `audit.md` 1.6 |

### 3.2 On `role2\audit.md`

| Lines | Role 1 | Draft v1 |
|---|---|---|
| 3–14 | CHANGE | Adopted. `audit.md` Verdict: templates are private indexes only; the failure is the cross-department handoff. |
| 22–23 | AGREE | `audit.md` 1.1, 1.2, with the caveat on `soulDrift`. |
| 24–27 | CHANGE | Adopted. `audit.md` 1.1 rows for index, topics, threads, logs. |
| 28–30 | CHANGE | Adopted. `audit.md` 1.1 (team memory, journal, team revisions), 1.5. |
| 31, 77–79 | CHANGE | Adopted. `audit.md` 1.1 skills row; see K5. |
| 32, 34 | CHANGE | Adopted. Search reach in 1.1; the Claude observation is labelled live for Claude; database size dropped as a moving snapshot. |
| 38–51 | CHANGE | Adopted. `audit.md` 1.2; K10, K11. |
| 53–55 | AGREE | `audit.md` 1.2. Sizes of standing instructions are not carried, so the unit question does not arise. |
| 57–70 | CHANGE | Adopted. `audit.md` 1.3, 1.4; K4. |
| 72–75 | CHANGE | Adopted. `audit.md` 1.5; K3. |
| 81–83 | AGREE | `audit.md` 1.2 engine column and the Qwen / DeepSeek note. |
| 89 G1 | CHANGE | Adopted. G1. |
| 90 G2 | CHANGE | Adopted. G2, not extrapolated. |
| 91 G3 | AGREE | G3. |
| 92 G4 | CHANGE | Adopted. G4; K6. |
| 93 G5 | CHANGE | Adopted. G5. |
| 94 G6 | AGREE | G6. |
| 95 G7 | CHANGE | G7 withdrawn; corrections C1, C2. |
| 96 G8 | CHANGE | Adopted. G8. |
| 97 G9 | CHANGE | Adopted. G9. |
| 98 G10 | CHANGE | Adopted. G10; K7. |
| 99 G11 | AGREE | G11; `audit.md` section 3. |
| 101–106 | CHANGE | Adopted. `audit.md` section 4. |
| 108–117 | CHANGE | Adopted. `audit.md` sections 6, 7; each role's evidence is named as its own. |

### 3.3 On `role2\synapsevault-eval.md`

| Lines | Role 1 | Draft v1 |
|---|---|---|
| 3–10, 104–107 | CHANGE | Adopted. "Who read what". |
| 16–21 | AGREE | Section 1. |
| 22, 49, 55 | CHANGE | Adopted. Three releases; correction C4. |
| 23–26 | AGREE | Section 1. |
| 27–28 | AGREE | Section 1: seven test modules, 44 tests in the upstream log, directory list kept. |
| 32–34 | CHANGE | Adopted. Section 2 Storage, Capture, Recall; K9. |
| 35–37 | AGREE | Section 2. |
| 38–40 | CHANGE | Adopted. Section 2 Scale and Sharing boundary; section 3 default token scope. |
| 46–48, 50 | AGREE | Section 1, including the naming note. |
| 51, 53 | CHANGE | Adopted. Section 1 Benchmark and CI; K8. |
| 52, 99, 108 | CHANGE | Adopted. Section 1 Paid tier; risk 7. |
| 61–65 | AGREE | Section 4, with "by design" defined. |
| 67, 71 | CHANGE | Adopted. Section 5. |
| 72 | CHANGE | Adopted. The pilot asks bots to query in the test thread (`plan.md` 3.3). No standing instruction changes for the pilot. |
| 73 | CHANGE | Adopted. Section 3 Identity; `plan.md` Identities. |
| 74 | CHANGE | Adopted. `plan.md` "Rules that hold in every stage"; K12. |
| 80–86 | CHANGE | Adopted. Section 6. |
| 88 | CHANGE | Adopted. Section 6 Module import. |
| 94, 100 | CHANGE | Adopted. Section 3 Code rights; risk 1. |
| 95, 98 | AGREE | Section 3 Session scanner and deploy prompt. |
| 97 | CHANGE | Adopted. Section 3 "Recalled text enters prompts". |
| 96 | CHANGE | Adopted. Section 3 Encryption at rest. |
| Permission and restore | MISSING | Added. `plan.md` E4, E5, steps 3.4, 3.5. |

### 3.4 On `role2\plan.md`

| Lines | Role 1 | Draft v1 |
|---|---|---|
| 3–14 | CHANGE | **Partly adopted.** Kept: stop when native passes; pilot needs a recorded failure and Ryan. Not kept: testing the empty state first (H2, K18). |
| 20 R1 | CHANGE | Stage 2 Method records prompt and search separately; K17. |
| 21 R2 | CHANGE | Adopted. Stage 2 uses two bots per working department; pilot reach is gated in 3.1, 3.2. |
| 22 R3 | CHANGE | Adopted. Stable decision id in step 1.2; gate 2b; step 3.4. |
| 23 R4 | CHANGE | Adopted. Rollbacks check the current revision first; `audit.md` 1.5 separates the journal from team revisions. Traces are not used for rollback anywhere. |
| 24 R5 | CHANGE | Adopted. One bot per engine; the limit on Qwen / DeepSeek is stated. |
| 25 R6 | CHANGE | Adopted. Mock data; "no secrets in any entry, query or test record". |
| 26 R7 | CHANGE | Adopted. "What leaves this PC" rule. Round 1's "nothing leaves this PC: yes" is dropped. |
| 30–39 | CHANGE | Adopted. Trade-offs table, with units kept apart and effort marked as estimate. |
| 43–46 | CHANGE | Adopted. `synapsevault-eval.md` section 6. |
| 52 A1 | AGREE | Step 1.1. |
| 53 A2 | CHANGE | Adopted on private indexes (K1). On amount, see K2. |
| 54 A3 | CHANGE | Adopted. Steps 1.2, 1.3. |
| 55 A4 | CHANGE | **Not adopted as written.** Kept as decision 2 for Ryan (H7, K22). The plan itself changes no instruction and adds no approval step. |
| 56 A5 | CHANGE | Adopted and widened to four engines (H2). |
| 57 A6 | CHANGE | Adopted. K7. |
| 59 | CHANGE | Adopted. Stage 1 Rollback. |
| 65 B0 | CHANGE | Adopted. Pin; E3; fixed settings. |
| 66 B1 | AGREE | Location. |
| 67 B2 | AGREE | E1. |
| 68 B3 | AGREE | E2. |
| 69 B4 | CHANGE | Adopted. K13; Identities. |
| 70 B5 | CHANGE | Adopted. Step 3.1; K15. |
| 71 B6 | CHANGE | Adopted. Step 3.2. |
| 72 B7 | CHANGE | Adopted. Step 3.3; the week is optional. |
| 73 B8 | AGREE | Step 3.6. |
| 75–80 | CHANGE | Adopted. Rules and fixed settings. Round 1's line that tokens are never stored as files is dropped. |
| 82 | CHANGE | Adopted. Stage 3 Rollback. |
| 88 D1 | CHANGE | Decision 1; no broad filling of private indexes. |
| 89 D2 | CHANGE | Not adopted; see A4 above. |
| 90 D3 | CHANGE | Adopted. Decision 4; "wait for a tag" is void. |
| 91 D4 | CHANGE | Role 2 is the first reader (3.1); the operator is named with decision 4. |
| 92 D5, 93 D6 | AGREE | Fixed "off"; K20. |
| 94 D7 | AGREE | Decision 3. |
| 96–100 | CHANGE | Adopted. Open items table. |

### 3.5 On `role2\verdict.md`

| Lines | Role 1 | Draft v1 |
|---|---|---|
| 3, 8 | AGREE | `verdict.md` headline and reasoning 2. |
| 7 | CHANGE | Adopted. Reasoning 1. |
| 9 | AGREE | Reasoning 3. |
| 10 | CHANGE | Adopted. Reasoning 4; "three bots have no daily log" withdrawn. |
| 11, 13 | CHANGE | Adopted. Reasoning 5 and the closing paragraph. |
| 17 | CHANGE | Adopted. "On SynapseVault". |
| 21 | CHANGE | Adopted. "Plan". |
| 23–32 | AGREE | "Confirmation", extended to three rounds. |

### 3.6 Role 1's resolved list, proposed stages and decision points

| Role 1 item | Draft v1 |
|---|---|
| Native first or install first | Native first, stop on a pass. Order inside the native part follows H2. |
| Inventory numbers | K10. |
| Who can see and who can file | `audit.md` 1.4; `plan.md` 1.2, 1.3. |
| Which evidence ranks first | Pinned commit, release list and job records; upstream CI, the local probe and a real local run are kept apart (`synapsevault-eval.md` sections 1, 6, 8). |
| Which record decides | Group chat. K12. |
| Access, off-machine, rollback | Loopback, DPAPI and a green CI are not treated as isolation. `plan.md` E4–E6, Rollback. |
| Stage 0 (baseline on the empty state) | Not carried. K18. Its fixture (three drill decisions) is kept in Stage 2. |
| Stage A | `plan.md` Stages 1, 2, widened from 9 of 9 to 12 of 12. |
| Stage B | Entry tests E1–E3 and fixed settings. |
| Stage C | E4–E6, steps 3.1–3.3. |
| Stage D | Steps 3.4, 3.5; Rollback. |
| Ryan ① | Decision 1. |
| Ryan ② | Decision 4. |
| Ryan ③ | Folded into decision 4 (K21). In Joint Draft v2, clarification (c) of decision 4 asks Ryan about content sent to models; it is also in the "What leaves this PC" rule. |
| Ryan ④ | Decision 3. |
| Ryan ⑤ | Step 3.6: any wider use is a new decision after the report. |

## 4. R2-X: Role 2's cross-review of Role 1

| Item | Role 2 | Draft v1 |
|---|---|---|
| S1–S4 and consequences | Corrections | `audit.md` section 5 (C1–C4) and the four consequences. |
| A1 | AGREE | Role 1's maturity test heads `audit.md`. |
| A2, A3, A5, A6, A7 | AGREE | `audit.md` 1.2. |
| A4 | CHANGE | Adopted. 19 logs; noted in section 5 as an update, not an error. |
| A8 | AGREE, MISSING | Cause added; K3. |
| A9 | CHANGE | Adopted. Ten journal files. |
| A10–A14 | AGREE | `audit.md` 1.1, 1.3. |
| A15 | AGREE, stronger | `audit.md` 1.4: loading, search, writing. |
| A16 | AGREE | G2; marked not repeated by Role 2. |
| A17, A18 | AGREE | G1, G9. |
| A19 | AGREE | Code references stay in the cross-reviews; `audit.md` says so. |
| M1 | MISSING | Added. G12; engine column. |
| M2 | MISSING | Partly. K5, K6. |
| M3 | MISSING | Added as an overlap. K4. |
| M4 | MISSING | Added. G10; K7. |
| M5 | MISSING | Added. `audit.md` section 3; K16. |
| E1–E6 | AGREE | `synapsevault-eval.md` Recommendation, section 1. |
| E7 | AGREE | K8. |
| E8, E9 | AGREE | Section 2, marked source-read by Role 1. |
| E10, E11, E12 | AGREE | Section 2 Interface, pull-only, Sharing boundary. |
| E13 | AGREE | Section 3 default token scope; `plan.md` E6. |
| E14 | AGREE | H4. |
| E15, E16 | AGREE | Section 3. |
| E17, E18, E19 | AGREE | Sections 5, 6. |
| N1 | MISSING | Added. Section 2 "Per-turn injection does not apply here". |
| N2 | MISSING | Added. Section 6. |
| N3 | MISSING | Added. Section 3. |
| N4 | MISSING | Added. Section 3. |
| N5 | MISSING | Added. Section 1, risk 7. The rupiah figure is dropped: its rate was assumed, not looked up. |
| N6 | MISSING | Added. Section 1 naming note. |
| N7 | MISSING | Added. Section 4, risk 5. |
| P1 | AGREE | K12. |
| P2 | CHANGE | Adopted. H2, K2. |
| P3, P4 | AGREE | Fixed settings; Stage 2 Fixture. |
| P5 | CHANGE | Adopted. H2. |
| P6 | AGREE, MISSING | Unit tests added as E1. Config copy: K15. |
| P7 | AGREE | Identities; step 3.1. |
| P8 | AGREE | Step 3.4; pull by query in 3.3. |
| P9 | AGREE | Steps 3.3, 3.6. |
| P10 | CHANGE | Adopted. 12 of 12, one bot per engine (H2). |
| P11, P12, P13 | AGREE | Steps 3.4, E4–E5, 3.5. |
| P14 | CHANGE | Adopted. Trade-offs, Delivery row. |
| P15, P16 | AGREE | Stage 3 Rollback. |
| P17 | AGREE, MISSING | Standing line: decision 2. Backup: decision 3. Scanner, curator, paid kit: K20. |
| 5.1 | Settled | `audit.md` 1.4. |
| 5.2 | Settled in code | `synapsevault-eval.md` section 5. Role 2 had Antigravity as "inferred"; Role 1 traced an ACP path. Both stay code-read, not live-tested. |
| 5.3 | Not settled | `audit.md` section 3. |
| 5.4 | Settled in code | `audit.md` 1.6. |
| D1 | Fill, test, decide | H2. |
| D2 | Binding decisions per department | H2, K2. |
| D3, D4 | Role 1's source reading and facts | K8, K9. |
| D5 | Role 1's table, updated | K10. |
| D6 | Group chat, then native, then vault | K12. The draft states only that the group record decides; entries and vault records are both pointers. |
| D7 | Keep the data | K14. |
| D8, D9 | Four scenarios, one bot per engine | Steps 3.2–3.5. |
| D10 | Per-bot exposure | Code-read; gate in 3.1. |
| Stage 0 | Agree the list | Step 1.1. The "both reviewers APPROVED" gate on the list is dropped: Role 1 asked for no new approval step, and the list is checked in step 1.3. |
| Stage 1 | Fill | Stage 1, without "each bot records its own role facts" (K1) and without the merge (K4). |
| Stages 2, 3 | Test, decide | Stage 2. |
| Stages 4–7 | Pilot | Stage 3. |
| R1 | Approve the no-install stages | Decision 1. |
| R2 | Standing line | Decision 2 (K22). |
| R3 | Skip the pilot on a pass | Built into the plan (H2); not a question. |
| R4 | Pilot on a fail | Decision 4. |
| R5, R6 | Operator, scope, retention | K21. |
| R7 | Scanner, curator, paid kit | K20. |
| R8 | Backup | Decision 3. |
| O1 | Order and content | Settled by H2. |
| O2 | Pin | Settled by H3: `918fb45`. |
| O3 | Trace scope | Open; E4. |
| O4 | Antigravity mount, per-bot exposure | Open; steps 3.1, 3.2. |
| O5 | Non-Claude delivery | Open; Stage 2. |
| O6 | Standing line | Open; decision 2. |
| O7 | Backup | Open; decision 3. |
| Section 9 | Not verified | Carried into `audit.md` section 6 and `synapsevault-eval.md` section 8, including the 41 / 44 line count and the relayed command output. |

## 5. Still open after Draft v1

| # | Point | Who settles it |
|---|---|---|
| 1 | Whether both reviewers accept this draft as written | Sign-off round run by He |
| 2 | Standing-instruction line: the reviewers differ (K22) | Ryan, decision 2 |
| 3 | Whether "unprompted" is a hard gate in Stage 2 (K17) | Both reviewers in sign-off; Ryan if they differ |
| 4 | The two proposed Stage 2 bots (N-3) | Both reviewers in sign-off |
| 5 | Everything labelled "code-read, not live-tested" or "not reproduced" | The stage named in `plan.md` Open items |
| 6 | Off-machine backup | Ryan, decision 3 |

## 6. Changes made in round 3

Five files written in `joint\`. Nothing else: no change to any bot, memory, skill, setting or environment; nothing installed, cloned or run; no network request.
