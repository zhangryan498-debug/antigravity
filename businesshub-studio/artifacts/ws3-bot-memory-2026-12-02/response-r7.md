# WS3 bot-memory backup · r7 response to both Builders

Track A · Same-round review requested on [design r7](design-r7.md).

| Input | SHA-256 |
|---|---|
| design-r6.md | `1E80C00EE0C843AE501B6F66FEB7F16912B9F15F8938715E9BBD1903718415C3` |
| response-r6.md | `6217485ADE7DEF87692B86A380EB2DB5B4B72B5EE19D8925F756821B2E31ADB8` |
| signoff-r6-role1.md | `0FBE50B5D1FB224257F751A910BBBDBF6CD6293FF7FFE6538C9AC5B034F34788` |
| signoff-r6-role2.md | `F8D6C99795B7CDD2E15CC41EF0B71392583E47F8B537967DAF32629ADAE140AA` |
| backup/converged/design-r5.md | `7D115E4B4B5FF328A02F18F9B50DFDF378CE3774313D8A50719FD4A89CB02813` |

## Remediation

Line references point to `design-r7.md`.

| Signoff item | r7 location | Resolution and acceptance coverage |
|---|---|---|
| Role 1 item 1 · Changing unapproved buffers | §3 lines 155–174. §4.2 R4 lines 263–269, C3a–C6 lines 291–312 and W7–W8 lines 337–354. §10 F11, F50 and F53 lines 635, 670 and 673. §13 lines 757–771. | Only an exactly approved buffer reaches staging. A pattern-clean mismatch takes a read-only consistency check. A proven change can retry or skip. A stable mismatch or an inconclusive read I/O error fails closed with exit 2. F11 requires no writes of the unseen variants and publication of an independent approved stable update. F50 retains first-backup partial publication, and F53 checks rejected stable inputs and dry-run parity. |
| Role 1 item 2 · Three total capture attempts | §4.2 W4 and C6–C7 lines 279 and 308–320. §5 line 442, §6 lines 485–486, §9 V3/V7 lines 565 and 578, §13 lines 757–764, §16 line 842 and §17 line 863. §10 F11, F37, F50 and F54 lines 635, 657, 670 and 674. | The first capture gets at most two retries. Attempt three is the last. The relative-path skip record uses `changing-after-3-attempts` with `attempts=3`. F11 checks the exact attempt count. F37 checks acceptance on attempt three. Exact-path Note eligibility still requires observed change on every failed attempt and presence at C7. References to the former reason in the historical r5 record describe that revision. |
| Role 1 item 3 and Role 2 item 3 · Manual command and attribution | §7 lines 499–504 and 511–517. §4.2 R0 line 252 and reconciliation lines 399–405. §10 F19 and F39 lines 639 and 659. | Invoke the pinned executable with `&` and `-Trigger manual`. Capture child stdout and immediately read `$LASTEXITCODE`. F39 requires the summary exit and the full PID and UTC creation ticks to match the launched child. §7 reserves `Start-Process -PassThru` for the F51/F52 fault fixtures. F19 retains shared-lock coverage. |
| Role 1 item 4 and Role 2 item 1 · Pinned F10 control | §3 lines 213–223 and §10 F10 line 634. | The eighth line restores the original `https://example.invalid/docs` control without a leading space. All ten controls match r5 byte-for-byte. In-memory matching across all 12 classes returned zero hits. |
| Role 2 item 2 · Setup order and F20/F53 | §14 lines 792–799, §4.1 lines 238–245, §4.2 R0–R4 lines 251–269, §10 F20 and F53 lines 640 and 673. | The authorized reviewer establishes the protected input before F20 and F22. F20 reads names, verifies their approvals at R2 and reaches R3 on eligible input. It opens zero source bodies and zero backup-root entries. F53 checks exit 2 for missing name approval under a valid input, including in names-only mode. |
| Role 2 item 4(a) · Exit codes | §3 lines 159–174, §4.2 R2 line 261, W9 lines 359–366 and P2 lines 385–392. §9 V2 line 560 and Phase V result line 580. §10 F53 line 673 and §13 lines 729–735 and 769–771. | Backup R2 returns 8 for invalid or unreadable input and 2 for a missing approval under valid input. Restore V2 counts the invalid or unreadable input and returns 9 before target creation in W9, P2 and standalone drills. |
| Role 2 item 4(b) · R2 evidence | §13 lines 741–744, 769 and 778. §4.2 reconciliation lines 399–405. | The matrix covers both path gate hits and missing approval. Attribute via a matched process or certified task instance. If correlation is missing, report unknown attribution. `LastTaskResult` remains scheduler evidence. |
| Role 2 item 4(c) · Report fields and list formatting | §3 line 159, §4.1 line 242, §4.2 W7 line 350, §9 lines 560, 580, 589 and 594, §13 line 747. §10 origin legend lines 615–621. | `admissionFailures` is named in backup stdout, the run line and the drill result, including early Phase V failures. Published backup stdout includes `manifestSha256`. The fixture legend includes `R5-R1-k`, and the cited list indents are aligned. |

## Preserved signoff items

| Prior disposition | r7 location | Evidence |
|---|---|---|
| Both reviewers · r5 item 1 admission boundary | §3 lines 155–174, §4.2 lines 261, 291–306 and 337–354, §9 lines 560–570 and 589–594, F53 line 673. | Name and exact-buffer approval, raw scan before JSON parse, decoded field checks and staging and restore rechecks still gate writes. |
| Both reviewers · r5 item 3 missing-log attribution | §4.2 R0 line 252 and lines 399–405, §10 F51/F52 lines 671–672, §13 lines 741–749 and 778–786. | Reconciliation and both fixture rows are byte-identical to r6. Attribution still requires the exact process instance and trigger. The summary field and R2 matrix now match that rule. |
| Both reviewers · r5 item 4 publication, integrity and restore completeness | §4.2 W9 lines 359–366 and reconciliation lines 399–405. §9 V3–V7 lines 561–580. §10 F55 line 675. | F55 is byte-identical to r6. V1–V6 still verify integrity independently of V7 completeness. A partial commit can be attributable and intact while failing the standalone restore. |
| Both reviewers · r5 item 5 same-path Note fallback | §4.2 C7/W6 lines 313–334 and P2 lines 385–392, §6 line 486, §8 line 536, §9 lines 565 and 578, F54 line 674. | The same-path and last-copy rules are preserved. F54 still excludes removed `old.md` and requires a verified copy of `new.md`. |
| Both reviewers · OQ5 and r5 preservation | §§1–2 lines 43–152, §4.2 C2–C5 lines 286–307 and R4 lines 263–269, §§7–8 lines 492–546, §§11–12 lines 677–720. | §§1–2 are byte-identical to r5. Capture flags and scan order are preserved, as are dry-run exit 3, the daily/manual trigger split, the 31-version capacity estimate, ownership-checked uninstall and local-only storage. |

## Verification boundary

Static verification covered the r6 diff, r5 byte comparisons, F10 matching in memory and the Windows PowerShell 5.1 parser result for the verbatim manual command. The manual command, fixtures, backup, restore and scheduler were not executed. Repository tests, build and lint were outside this design-only revision.
