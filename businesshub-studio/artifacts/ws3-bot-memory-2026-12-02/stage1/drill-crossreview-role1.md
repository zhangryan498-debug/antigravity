REJECTED

# WS3 step 1.4 | Role 1 cross-review of Role 2

Role 2 correctly identified the existing three-entry push gap in each department. Its 504-byte drill allocation would surrender additional real entries. Recommend a dual-signed r3 that restores all 22 real decisions, full Businesshub receipt pointers for the drills, and native pins to protect those 25 entries against a later oversized acceptance.

Subject: `stage1/drill-budget-proposal-role2.md`, SHA-256 `E18B18F0BB41AF544A6AC2DFFF02AAA92305C20630B792090C563946025490D8`. This is Role 1's recommendation for reconciliation. He holds the peer verdict and arbitration.

## Disputed points

| Claim or question | Finding | Evidence |
|---|---|---|
| Role 2 lines 9-46: three real entries already miss the push. | Confirmed. Each store holds 22 accepted decisions, with empty aliases and zero native pins. Selection loads 19. H-13 supersedes H-8 for push accounting. Step 1.2 remains complete as filing. | `server/index.js:9794,9815-9821`; current replay below. |
| Lines 50-58: newest drills displace real entries at any size. | Reject the universal claim. At the observed department-name lengths, the 132-byte Role 1 example displaces zero real keys. With the longest Frontend label in He's range it displaces `businesshub/image-route-preference`. My previous 1-byte margin is insufficient. | Selector replay on the same snapshot with 133 and 128 bytes available in Frontend. |
| Lines 52-56, 68-75: the larger slots consume real capacity. | Confirmed. For three 80-byte payloads, Backend also skips `GOV-REVIEW` and Frontend also skips `businesshub/image-route-preference`. At 150 bytes each, Frontend also loses `M0-BASELINE`. This is a cost of those sizes. | Replay with 294 or 504 formatted bytes, ordinary unpinned drills and the named labels. |
| Lines 62-65: pin a smaller real set and admit three unpinned drills. | Pins establish priority. They cannot fit an oversized protected set. Simply pinning the current 19 leaves six existing omissions across the departments. A later unpinned acceptance can also outrank unpinned drills. | `server/index.js:9819-9821`; the 900-byte case below. |
| Lines 29-32, 63, 107-108: who can pin, and does the screen expose it? | Yes. The installed Team memory screen renders a per-entry Pin/Unpin button. Its click submits the inverse flag and current `expectedRevision`. Ryan is the operator for any human action. Bot filing exposes no pin field. A pin edit changes the timestamp, history and store revision. A same-key replacement inherits the prior flag. | `ui/assets/TeamMapPage-Bwx1ffrs.js:1` (`teamMemory.pin`, `aria-pressed`); `ui/assets/locale-en-ByK-PSoO.js:20`; `server/index.js:9798,9805-9811,11636-11638,15229-15231`. Code-read only; no screen interaction. |
| Lines 65, 87: a loaded count can verify delivery. | A count cannot identify a missing or substituted key. Compare `loadedIds` to the expected current IDs. Delivery credit also requires evidence that the bot used that department entry. | `server/index.js:9819-9821,11632-11633`; `joint/plan.md:74-77,92`. |
| Lines 89-100: leave additional entries search-only or shorten later. | Shorten before filing drills. This recovers both departments' missing decisions and accommodates a new 512-byte formatted entry. A plan v3 and a signed register r3 are required for the representation change. | Projected r3 and exact key sets below; `joint/plan.md:33,45-47,92`. |

## Selector and byte evidence

Installed source root: `C:\Users\28030\AppData\Local\Programs\openmausbot\resources\`. Server `index.js` SHA-256 `3648FD48826C8442523D63234B58A047985EDAA0A197C2AB7E16B6A00B79AEC5`. I ran the installed `promptSelection` method at lines 9815-9821 in memory with the accepted arrays from `C:\Users\28030\.openmausbot\team-memory.json`. I checked the r2 names and H-10-normalized details against signed r2 `DEBF0604A521788914397765B678544189DACE53DDB21553A76B3BD25F7403E0`.

The selector ranks native pins first, newest update first within each class. It includes a whole row when UTF-8 bytes of accumulated text, candidate and end marker, plus 200, are at most 6,000. An oversized row is skipped and selection continues. Each alias-free decision adds 18 framing and date bytes. `sectionContextLabel` uses the trimmed section name (`server/chunk-ZIJFZC4T.js:17`). I swept all 20 rendered label lengths in He's range. Relative to the two `businesshub-studio ...` names, the worst quoted label adds five ASCII bytes; this is a byte-equivalent stress input, not an observed rename.

| Selector charge or margin, in bytes | Framework & Backend | Frontend & Art |
|---|---:|---:|
| Current real rows, all 22 formatted | 6,148 | 6,229 |
| Header, markers and reserve at named / worst label | 543 / 548 | 538 / 543 |
| Current 19 selected; remaining across label range | 218-237 | 128-147 |
| r3 real rows, all 22 formatted | 4,316 | 4,624 |
| Worst-label room after the 22 real rows | 1,136 | 833 |
| Room after three worked drill rows (293 bytes) | 843 | 540 |
| Room after three maximum drill rows (304 bytes) | 832 | 529 |
| **Margin after maximum drills and one more 512-byte row** | **320** | **17** |

## Q1. Protect the drills and the next acceptance

File three distinct, alias-free `decision` fixtures per department after the r3 repair. Use stable keys `DRILL-A`, `DRILL-B`, `DRILL-C`. The name `DRILL-X/r1` supplies the mark and revision. The detail is the placeholder state, one space, then `Businesshub/<36-character-message-ID>`. The pointer resolves directly to He's receipt. He supplies the actual decisions and keeps the blind answer key.

| Stable key | Placeholder state | Worked formatted bytes | Formatted cap |
|---|---|---:|---:|
| `DRILL-A` | `in force` | 85 | 88 |
| `DRILL-B` | `superseded` | 87 | 92 |
| `DRILL-C` | `reviewed, CI green, real-device test pending` | 121 | 124 |

Keep B accepted in the store so the superseded fixture can be retrieved. The A correction uses the same key, `/r2`, a new full receipt ID and the same 88-byte cap. Ryan pins the three current fixtures in each department before blind testing. The corrected A inherits its pin. Use the current ID of A/r2 for verification and withdrawal.

The 512-byte allowance is for a whole new formatted entry, including aliases and dates. The largest existing formatted rows are 345 and 399 bytes. With maximum drills and a newest unpinned 512-byte `EXTRA`, all 26 IDs were selected in both departments. For a legal 900-byte UTF-8 `EXTRA`, both selected all 25 protected IDs and skipped only `EXTRA`. Native priority gives this protection for an ordinary unpinned newcomer of any size. A requirement to push the newcomer itself has a size bound: at the worst labels and maximum drill sizes the inclusive cutoffs are 832 and 529 bytes. Deliberately pinning a new oversized entry changes the priority set and requires a fresh replay.

## Q2. Restore the six missing department copies

Backend currently skips `M0-BASELINE`, `businesshub/builders-write-in-parallel`, and `businesshub/owner`. Frontend currently skips `businesshub/image-generation-route`, `businesshub/builders-write-in-parallel`, and `businesshub/owner`. Restore all six copies. Every existing PIN retains its stable key. The 24 LIST rows stay in the signed register only.

Use this reproducible candidate for r3. Preserve the four original `businesshub/` records' names and details exactly wherever applicable. For every other PIN, keep its name and complete decision prose up to the first newline of signed r2. Replace only the metadata trailer with ` [WS3-r3#NN]`, where `NN` is the two-digit, one-based ordinal of the exact-text JSON row in r2 (`01` through `49`). For example, M0-BASELINE uses `[WS3-r3#05]`. Publish those immutable anchors in the dual-signed r3 register. Each resolves to the stable key, decision revision, state, owner, replacement and full original receipt. Bind the register namespace to its signed SHA-256. Verify one-to-one resolution before use. This moves the trailer metadata to a referenced row and preserves the entire substantive decision on screen. He's original department entries keep their existing representation.

**Exact selected real keys after repair** (listed in register order for comparison; prompt order follows native priority and update time):

- **Framework & Backend (22):** `businesshub/owner`, `businesshub/builders-write-in-parallel`, `M0-BASELINE`, `GOV-REVIEW`, `M1-BRANCH`, `M1-PR2`, `M0-D2C`, `M0-D2E`, `M0-D6`, `M0-D7-UPGRADES`, `M0-D8`, `M1-C2`, `WS2-COMPUTE`, `WS2-DRIVE`, `WS2-DRIVE-PROBE`, `WS2-TWO-INSTANCE`, `WS3-FILING`, `WS3-VERDICT-MEMORY`, `WS3-BACKUP`, `WS3-TRIAL`, `BH-BASE-02`, `BH-BASE-03`.
- **Frontend & Art (22):** `businesshub/owner`, `businesshub/builders-write-in-parallel`, `businesshub/image-generation-route`, `businesshub/image-route-preference`, `M0-BASELINE`, `GOV-REVIEW`, `M1-BRANCH`, `M1-PR2`, `M0-D6`, `M0-D7-UPGRADES`, `M0-D8`, `WS2-COMPUTE`, `WS2-DRIVE`, `WS2-DRIVE-PROBE`, `WS2-TWO-INSTANCE`, `WS3-FILING`, `WS3-VERDICT-MEMORY`, `WS3-BACKUP`, `WS3-TRIAL`, `BH-BASE-02`, `BH-BASE-03`, `FE-WORKTREE-ISOLATION`.

In each department, after filing the selected set is its listed 22 plus `DRILL-A`, `DRILL-B`, `DRILL-C`. Real keys skipped: none. With the 512-byte case also select `EXTRA`; skipped: none. With the 900-byte case select the same 25; skipped: `EXTRA` only. Correction changes the selected A revision, not the stable-key set. Withdrawal removes the three drill IDs and preserves all 22 real keys.

## Migration, evidence and plan v3

1. Obtain same-round dual sign-off on r3 and plan v3 before changing department copies. Capture the live section label, accepted key/ID/revision map, and selected IDs. Reconcile intervening writes before starting the migration. Keep the historical r2 and receipts.
2. Ryan first pins the 19 currently loaded real entries in selector order in each department. The chiefs replace only the non-`businesshub/` department copies, newest original timestamp first, using the same stable keys. Ryan then pins the three recovered real entries in each department. At the worst label, replay of these 42 Backend and 40 Frontend steps kept the original 19 throughout and recovered all 22 without losing any newly recovered key. Expect new stored IDs on replacement. Check the new IDs, native flags and signed register pointers after every step.
3. File and pin the three drills per department as above. This recommends 22 real and three fixture pin actions per department by Ryan. Existing real pins protect real entries during fixture setup. Start Stage 2 only after the current IDs of all 25 appear together. Recheck after a concurrent acceptance, label change, or correction. Compare the selected real IDs again after drill withdrawal. Keep an oversized newcomer accepted and searchable if it cannot fit. Ryan has performed no pin action as part of this review.
4. The replay exercised all three-drill insertion orders and prefixes, both A revisions (old A superseded), both worked and cap-sized rows, and the extra-entry cases across the label range. It establishes selection on a snapshot. Live filing, UI operation and per-engine delivery remain unverified.

**Plan v3: yes.** Amend `joint/plan.md:17,53` to describe selection-limited automatic delivery. At lines 33 and 45-47 define the signed metadata pointer, keep step 1.2's filing result, and add the r3 migration and exact loaded-ID gate before 1.4. At lines 76, 82 and 90 require ID/source checks for answers, correction and withdrawal. At line 92 separate selected IDs from evidence of use; retain the current blind-test and engine limits. At lines 154 and 157 specify the whole UTF-8 block and 200-byte reserve. The existing 12/12 and 4/4 thresholds stand.

**Remediation on the reviewed proposal for the joint revision**

1. `drill-budget-proposal-role2.md:50-58` - replace the universal eviction claim with the measured 132-byte nominal and worst-label cases; verify the actual lost keys.
2. `drill-budget-proposal-role2.md:62-75` - replace the smaller real set and 504-byte allocation with the signed r3 projection, protected keys and bounded drill slots; replay both 512-byte and oversized arrivals.
3. `drill-budget-proposal-role2.md:95-108` - include the installed Pin/Unpin control, Ryan's role, the plan-v3 lines above and ID-based verification at each transition.
