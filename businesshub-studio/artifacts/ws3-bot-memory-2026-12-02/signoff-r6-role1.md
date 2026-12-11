REJECTED

# WS3 bot-memory backup design r6 · Role 1 Track A sign-off

## Conclusion

The draft can abort a scheduled backup before a changing file reaches the per-file skip rule. It also allows four total attempts where this round requires three. The manual entry is syntactically valid but omits the requested call operator, and one previously approved F10 control was replaced without a linked remediation.

## Subject of review

- Backend Lead's root-level `design-r6.md`, SHA-256 `1E80C00EE0C843AE501B6F66FEB7F16912B9F15F8938715E9BBD1903718415C3`.
- Root-level `response-r6.md`, SHA-256 `6217485ADE7DEF87692B86A380EB2DB5B4B72B5EE19D8925F756821B2E31ADB8`.
- Comparison baseline `backup/converged/design-r5.md`, SHA-256 `7D115E4B4B5FF328A02F18F9B50DFDF378CE3774313D8A50719FD4A89CB02813`. The Role 1 and Role 2 r5 sign-offs match the digests at r6 lines 25–26.
- The archived `backup/converged/design-r6.md` is a separate artifact with SHA-256 `BBE3A92975039E48DCD0DDF4CCCCD6A52182B52462EE58A0DDBD795A08D23850`. Its sign-offs provide no verdict on this submission.

## Review basis

| Role 1 r5 item | r6 disposition and evidence |
|---|---|
| 1. Free-text admission binding | **Resolved for the admission boundary.** §3 lines 155–167 binds approved names and exact `(path, length, SHA-256)` for whole-file buffers, including raw JSON. §4 R2/C3c/W7/W8 and §9 V2/V6 and Phase W enforce this before writing or while verifying staged and restored bytes. F53 specifies moved, unapproved and changed-buffer controls. The interaction with the changing-file rule remains blocking below. |
| 2. §7 manual entry | **Not resolved as specified.** §7 lines 497–502 uses `Start-Process` with `-Trigger manual`. PowerShell 5.1 parses it with zero errors and reports no `Ampersand` invocation. The r5 command gives two errors. Adding `&` to that command gives zero errors and an `Ampersand` invocation. F39 checks the written command and F19 retains shared-lock coverage. |
| 3. Missing-log attribution | **Resolved at design level.** §4 R0 and lines 397–403 and §13 line 775 bind run ID to process ID and creation time, match the expected trigger and leave attribution and publication unknown when the exact task-to-process join is missing. F51/F52 cover later manual success and same-second launches. |
| 4. Publication and restore integrity | **Resolved at design level.** §4 lines 397–403, §9 V1–V7 and §10 F55 separate W10 attribution and V1–V6 integrity from V7 completeness. The combined F50/F52 case requires `published=1`, `logMissing=1`, the named missing path and standalone exit `9`, with a separate integrity failure for altered bytes. |
| 5. Same-path fallback Notes | **Resolved for the candidate selection rule.** §4 C7/W6/P2 (lines 311–332, 383–389), §9 V7 (line 576) and F54 require an actual change, source presence at C7 and an eligible physical copy at that exact skipped path. Removed `old.md` cannot supply `new.md`. The C3c blocker below can prevent a real change from reaching this rule. |

**OQ5.** §1 lines 45–58 and §2 lines 121–149 cover root `team-memory.json`, pinned `workspaces/<id>/MEMORY.md`, top-level `memory/*.md` and top-level `memory/log/*.md`. `memory/threads/` and deeper paths are excluded by folder. Checks on the extracted patterns admitted 4/4 in-scope samples and rejected 11/11 out-of-scope samples. §4 C4/C5 retains the staged re-read and separate source re-read with SHA-256 and identity checks. §3 adds protected admission and retains the secret pattern and credential-field gates. The retry limit and per-file outcome fail this round's OQ5 criterion.

**r5 preservation.** The diff preserves the daily and manual trigger split, the raw scan before JSON parsing, dry-run exit `3`, the 12 scan patterns, OQ5 path patterns, local-only storage and the daily retention window. The 32-day calculation gives `8 + 23 = 31`. Identity and fallback evidence justify the manifest schema change. F10's eighth pinned control changed at r6 line 221 without a linked fix. Both sets of 10 prose lines gave zero regex hits in memory.

## Remediation items

1. `design-r6.md` §3 lines 155–174, §4 C3c/C5/C6 lines 301–310, §10 F11/F50/F53 and §13 lines 754–767. Keep the zero-write gate on every unapproved buffer. Give a pattern-clean, unapproved read a read-only consistency check so a proven ongoing change can use the bounded per-file retry and skip path. A stable unapproved buffer must still fail closed. Test with approved first bytes, unseen harmless bytes on later attempts and an independent approved stable change. Require the changed file to be logged and omitted, zero writes of its unapproved variants, and publication of the stable change.
2. `design-r6.md` §4 W4/C6 and the C7 eligibility rule, §10 F11/F54 and §13 failure matrix. Enforce three total capture attempts per this round's brief and align `attempts` and the reason text throughout the design. Test that a file still changing on attempt three is omitted and logged by relative path, with no fourth capture attempt. Keep the exact-path fallback restricted to observed changes still present at C7.
3. `design-r6.md` §7 line 499 and §10 F39. Use the PowerShell `&` call operator on the pinned executable and capture that invocation's stdout and exit result. Keep the `manual` argument, fresh process evidence and shared lock. Require zero parser errors and an `Ampersand` invocation from the verbatim line, then verify F39 and F19 on a synthetic tree in the setup round.
4. `design-r6.md` §3 line 221 and §10 F10. Restore the eighth r5 prose control verbatim. Keep any additional wording as a separate sample. Verify zero gate hits on all ten original controls.

## Verification boundary

Static design review, SHA-256 comparison, a full r5-to-r6 text diff and in-memory PowerShell 5.1 checks. Only this sign-off was written. Repository tests, build and lint were not run because the submission is design text. F1–F55, backup, restore, scheduler behavior and actual memory were not exercised.
