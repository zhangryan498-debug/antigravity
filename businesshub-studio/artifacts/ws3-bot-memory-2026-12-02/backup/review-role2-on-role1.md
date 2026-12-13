# WS3 · Bot memory backup · Design round 2 · Role 2 review of Role 1's draft

## Conclusion

- **Verdict: REJECTED** for Role 1 draft r1 as written. Two functional defects would stop it from working (F5 and F9). Everything else is either aligned with my draft or better than it. The remediation items below are the converged decisions C1 to C18 applied to Role 1's draft, and the same list fixes my own draft (S1 to S5).
- Reviewed by Framework Builder & Reviewer (Role 2), 2026-12-03, Jakarta time. Track A, design round 2, cross-review. Role 1 is reviewing my draft at the same time.

## Subject of review

| Draft | Path | Bytes | SHA-256 (re-hashed this turn) |
|---|---|---|---|
| Role 1 r1 (reviewed) | `artifacts\ws3-bot-memory-2026-12-02\backup\role1\design.md` | 16,992 | `6F95E624F9003F106AD031877FF280411A357A53EFB1CF47D5AE3DEB1211390E` |
| Role 2 r1 (compared) | `artifacts\ws3-bot-memory-2026-12-02\backup\role2\design.md` | 23,359 | `D7F7C7DCE650F8AE4B30ED3148FC329C193243EE6ACBC1F2438C71AA348B6C36` |

Both hashes match the ones He posted. `D:\omb-memory-backup` does not exist and no task named `OpenMausBot-MemoryBackup` is registered. I re-checked both this turn. Nothing is installed.

## Review basis (commands run this turn, all read-only)

- **P1 · Wildcard probe** on the artifacts tree, not on bot memory:
  - `Get-ChildItem "<artifacts>\ws3-*\backup" -Recurse -Force -File` returns **0**.
  - `Get-ChildItem "<artifacts>\ws3-*\backup\*\*" -Force -File` (wildcard, no `-Recurse`) returns **2**.
  - `Get-ChildItem -LiteralPath "<artifacts>\ws3-bot-memory-2026-12-02\backup" -Recurse -Force -File` returns **2**.
  - This reproduces the 0-row result from my L5 on a harmless tree. My explanation is an inference that I did not check against the documentation: in Windows PowerShell 5.1, when a path with a wildcard is combined with `-Recurse`, the last path segment acts as a name filter. The command then looks for files literally named `memory` or `backup`.
- **P2 · Scan-pattern probe.** Role 1's pattern (§2, lines 81–89, copied byte-exact) and my S1–S5 (my §2.2) were run against 10 synthetic, harmless prose lines of the kind memory logs contain. Four synthetic key shapes were built at run time. No memory file was opened.
  - Prose lines flagged: Role 1 **6 of 10**, Role 2 **0 of 10**.
  - Fake key shapes caught: Role 1 **4 of 4**, Role 2 **4 of 4**.
  - The 6 prose lines that hit are described below. I do not quote them, so that this file passes the scan:
    1. The HTTP auth-scheme word, capitalised, followed by an ordinary word.
    2. The bearer-scheme word followed by a plural noun.
    3. A shell working-directory label, a colon and a folder path.
    4. A sign-in-token label, a colon and a status word.
    5. A password label, a colon and the word for "nothing set".
    6. The word for a secret, an equals sign and a short phrase.
  - Lines 1–2 hit through the auth-scheme alternative (line 86). Lines 3–6 hit through the named-value alternative (line 88). A plain warning sentence that mentions tokens and secrets, a `max_tokens` setting, a product name that contains "Token" and an e-mail-style URL gave 0 on both pattern sets.

## Findings (numbered; each cites the section of Role 1's draft)

**F1 · §1 table, lines 11–13 · File set: the counts agree (resolved).**
- Role 1 counts 10 `MEMORY.md`, 24 Markdown files under `memory\` and 1 `team-memory.json`, which is 35 files. My L14 gives the same 35 files (667,159 bytes: 34 `.md` and 1 `.json`).
- The breakdowns are consistent. Role 1 reports 10 `log` folders and 2 `threads` folders. I report 2 topic notes, 19 daily logs and 3 conversation notes.
- `team-memory.json` is a live file. Role 1 saw 11,817 and then 13,689 bytes; I saw 9,379, then 10,971, then 11,817. This matters for F9.
- No change needed.

**F2 · §1 row "memory-journal\", line 16 · Both drafts exclude it (resolved; closes my O1).**
- Role 1's reason is stronger than mine. A change journal can bring back material that a bot was told to forget. Restoring from it would undo a forget.
- Converged: Out of the scheduled backup. A separate copy would need Ryan to decide the scope and someone to be allowed to open one file. It is not part of this design.

**F3 · §1 line 7 and §2 lines 60–74 · Hard-coded 10 IDs or a GUID shape.**
- Role 1's explicit ID list is the better scope control: only this project's bots are copied. My GUID-shape rule would also take in any bot that is later added on this host.
- Gap: §4 step 1 (line 103) aborts on "unknown type" but does not say what happens to a new GUID folder under `workspaces\`. As written, that folder is silently left out of the backup.
- Remediation: see C3.

**F4 · §2 line 57 and the `$deny` pattern, line 75 · Exclusions: both drafts agree on the items. Two items are missing from Role 1's pattern.**
- Covered in both drafts:
  - `config.json` and its backups. Role 1's pattern has no terminator after `config\.json`, so it also catches `config.json.bak.*`.
  - Every `.env*` file, through the dot-segment rule and the `.env` extension rule.
  - Key files: `*.key`, `*.pem`, `*.pfx`, `*.p12`, `*.kdbx`, `*.jks` and `id_*`.
  - `checkpoints\`.
  - `hook-tokens\`, through the `token` substring.
- Not named in Role 1's pattern or text: `providers\`, `sessions.json`, `*.db`, `*.db-wal` and `*.db-shm`. Today only the allow-list keeps them out.
- Role 1 adds protections that my draft lacks. These are adopted in C5:
  - deny dot-leading segments;
  - deny control characters, `\` and `:`;
  - deny a trailing dot or space;
  - deny alternate data streams, duplicate relative paths and reparse points at every level.
- Both drafts deny paths that contain `token`, `secret` or `credential`. A future topic note with such a name would therefore fail the run. This is accepted: the run fails closed, and C4 makes it visible.

**F5 · §2 lines 81–92 · The content-scan gate would block normal runs (blocking defect).**
- P2 shows 6 of 10 harmless prose lines hit Role 1's pattern. Two alternatives cause this:
  - line 86: the auth-scheme words followed by 6 or more characters, case-insensitive;
  - line 88: a label word followed by `:` or `=` and any value, with no minimum length and no character-class limit.
- Bot memory talks about tokens, keys and passwords every day. With this pattern the gate is very likely to block every run, so no version would ever be published. That would leave the "no backup" risk in place and teach people to ignore the gate.
- My S1–S5 caught the same 4 of 4 fake shapes with 0 prose hits.
- Role 1 adds two shapes that my draft lacks: `ASIA` keys and a URL that carries credentials before an `@`. Both are adopted.
- Remediation: see C6.

**F6 · §2 line 78 · Role 1 scans before writing; my draft writes and then scans. Role 1's way is better (adopt).**
- Role 1's gate runs on the bytes read from the source, before anything is written to the staging area. Its other features:
  - strict UTF-8 decoding;
  - JSON unescaping for the team file;
  - the generated manifest is also scanned;
  - a 2-second match timeout;
  - counts only.
- In my §2.2, a secret would reach disk in `_staging\` before being removed. Adopted in C6.

**F7 · §1 lines 26–32, §6 lines 135–155 · Wildcard enumeration: Role 1 does not use the failing form (resolved).**
- Role 1's backup enumeration and restore walk use `-LiteralPath` with a queue.
- Its census commands use wildcards without `-Recurse` (lines 36, 42 and 43). P1 shows that form works.
- The failing form is a wildcard combined with `-Recurse`. Converged rule (C7): the script uses `-LiteralPath` only, and a wildcard path with `-Recurse` is banned.

**F8 · §4 step 1, line 103 · The count guard is not quantified.**
- "Abnormal size change" has no threshold, and the first run, which has no previous manifest, has no rule.
- Mine (§2.3) has thresholds but no list of required files.
- Remediation: see C4.

**F9 · §4 step 2, line 104 · Opening the source files with `FileShare.Read` blocks the app's writes (blocking defect).**
- While these handles are held, OpenMausBot cannot open a memory file for writing. It also cannot replace one by rename, because the share mode does not include `Delete`.
- `team-memory.json` changes within seconds (F1). Neither draft knows whether the app retries after a sharing violation. So a backup run could make a bot's memory write fail.
- A backup must not change how the thing it protects behaves. Role 1 aims for a cross-file point-in-time cut, but for independent notes that is not worth this risk.
- Remediation: see C8.

**F10 · §3 first bullet, line 96 · Location.**
- The two drafts use different roots: `D:\Backups\BusinessHub-WS3\` and `D:\omb-memory-backup\`. The inner layouts differ too.
- Role 1 adds several things that my draft lacks:
  - an access list limited to the run account and the restore administrator;
  - a check of the target volume, free space and disk encryption;
  - an explicit note that a backup on the same host does not survive loss of the machine.
- Converged in C9.

**F11 · §4 step 5, line 107 · Retention.**
- Role 1 keeps 30 daily versions. Mine keeps everything for 14 days, then daily to 90 days, then monthly to 12 months.
- Role 1's point about forgetting applies directly here. Every old version keeps material that a bot was later told to forget, so a 12-month tail makes that exposure 12 times longer.
- Role 1's rule that rotation happens only after a new version passes verification is adopted.
- Converged in C10.

**F12 · §5, line 111 · Schedule and run account.**
- Role 1 runs once a day at 03:15 Jakarta time. A daily run can lose up to 24 hours of memory, and memory changes many times a day.
- The cost of running more often is small: about 0.67 MB per version, and an unchanged run publishes nothing.
- Role 1 adds three things my draft lacks, all adopted:
  - fixed UTC trigger times, so a change of time zone does not move the runs;
  - skip a run when one is already in progress;
  - restore drill on the first version before periodic runs are enabled.
- "A normal account with source-read and backup-write rights" is ambiguous. If it means a dedicated account, that needs a stored password or S4U, which my draft rules out.
- Converged in C11 and C12.

**F13 · §4 line 101 and §5 line 111 · Where the scheduled task points.**
- The draft lives in `artifacts\`, inside the git top level `D:\work\antigravity`. §5 says the task runs "the reviewed fixed script path" but does not say that the path is outside the repository.
- A `git clean` or a branch switch could change or remove a script that runs from `artifacts\`.
- Converged in C13.

**F14 · §6, lines 115–201 · Restore test.**
- Role 1's script is stronger than mine. It:
  - validates every manifest path against allow and deny;
  - requires the 10 `MEMORY.md` and the team file;
  - rejects alternate streams and reparse points;
  - checks the version layout;
  - creates the empty target only after an existence check;
  - compares the backup and the restored copy file by file.
- Three gaps:
  - It stops at the first error, so a failed drill gives no per-check counts.
  - It does not re-run the content gate on the restored copy.
  - It has no table of negative cases to demonstrate.
- My §6 has the negative-case table and the re-scan, but it has a bug: my V3 compares `\` paths with manifest paths. With the `/` separator of C2, every file would count as unlisted (S1).
- Converged in C14.

**F15 · §7, lines 205–207 · Rollback (aligned).**
- Both drafts:
  - remove the task first;
  - delete backup versions only on Ryan's explicit go;
  - leave off-machine media and keys to separate confirmation;
  - change nothing in the source data.
- Role 1 adds a check that each path belongs to the setup and refuses recursive deletes in the source or the repository. It verifies removal with `Get-ScheduledTask` instead of `schtasks`. Both are adopted.
- Two items are missing from both drafts:
  - removing the empty `\BusinessHub\` task folder;
  - removing the access-list entries that the setup granted.
- Converged in C15.

**F16 · §3 second bullet, line 97 · Off-machine copy: both drafts say it needs confirmation (aligned).**
- Role 1 proposes an encrypted removable drive (BitLocker To Go), copied weekly, checked by hash on another controlled computer and stored elsewhere.
- I proposed a private GitHub repository, or a Google Drive folder.
- All three use Ryan's accounts or media, and all stay **needs confirmation**. Converged in C16.

## Findings on my own draft (for the converged version)

- **S1 · My §6, V3:** the relative paths use `\`, but the manifest uses `/` (C2). Normalise with `.Replace('\','/')` before comparing.
- **S2 · My §2.2:** the scan runs on the staged copy, after the write. Replace it with scan-before-write (F6, C6).
- **S3 · My §4, retention:** the 12-month monthly tail is withdrawn (F11, C10).
- **S4 · My §5:** `schtasks /TR` with embedded quotes is replaced by the scheduled-task cmdlets (C12). This closes the quoting half of my O6.
- **S5 · My §1:** the GUID-shape rule gives way to Role 1's explicit ID list, with the new-workspace signal (C3).

## Converged design (proposed decisions for both roles to sign)

**C1 · Scope.**
- Exactly these 35 files as of 2026-12-02:
  - `workspaces/<id>/MEMORY.md` (10);
  - `workspaces/<id>/memory/**/*.md` (24);
  - `team-memory.json` (1).
- Each run writes its own manifest; the count 35 is not fixed.
- Out: `memory-journal\`, `SOUL.md` mirrors, `bots.json`, `history.ndjson`, skills, `memory-upkeep.json`, `section-contexts.json`, databases and everything else.
- `SOUL.md` remains an open scope question for Ryan (my O2). The default is Out.

**C2 · Manifest.**
- `schema=1`, `fileCount`, and a `files` array of `{path, bytes, sha256, lastWriteUtc}`.
- `path` is relative to the source root, uses `/`, and is sorted ordinally.
- The manifest also records the gate counts per class.
- Timestamps are UTC and written with the invariant culture.

**C3 · Workspace IDs.**
- The allow-list is Role 1's explicit 10-ID list (§2, lines 60–71).
- A folder under `workspaces\` that is not on the list does not stop the run. The known set is still published, the run exits with **code 6**, and `runs.log` records `unknown_workspaces=N` (a count, no name).
- The list changes only through a reviewed edit.
- Trade-off: stopping all backups because one new bot appeared would harm the 10 covered bots. Publishing with a distinct exit code keeps the gap visible without losing coverage.

**C4 · Count guard: fail, exit code 3, nothing published.**
- The run fails when any of these is missing or unreadable: the 10 `MEMORY.md`, the 10 `memory\` folders, or `team-memory.json`.
- It also fails when the total is 0, or below 50% of the previous published version's `fileCount`.
- On the first run, the required set above must be complete.

**C5 · Path gates.**
- Allow-list: Role 1's `$allowedFile` and `$allowedDir`, with C3's IDs.
- Deny-list: Role 1's `$deny`, plus explicit `providers`, `hook-tokens`, `sessions.json` and `*.db`, `*.db-wal`, `*.db-shm` segments.
- The run also rejects reparse points at every level, alternate data streams, duplicate relative paths, and paths that are absolute or traverse upward.
- Both gates apply at enumeration, before publishing and at restore.
- The setup round shows a deny-hit count of 0 on the current 35 paths.

**C6 · Content gate.**
- Patterns: Role 2's S1–S5, plus Role 1's `ASIA` shape and the credentials-in-URL shape.
- Role 1's line 86 and line 88 alternatives are not adopted (F5).
- The gate runs on the bytes read from the source, before anything is written. Other rules:
  - strict UTF-8; the team JSON is parsed and its unescaped strings are scanned;
  - the manifest is also scanned;
  - 2-second match timeout;
  - output is one count per class, a total, and an error count. No match, line, line number or file name next to a hit is ever shown.
- A hit, error or timeout stops the run with exit code 2 and nothing is published.
- A blocked run is not auto-redacted. Fixing memory goes through the owning bot via He.
- Setup round:
  - a dry run on the live set must total 0, reported as counts only;
  - a fixture run must show that each class catches its synthetic shape;
  - the P2 prose lines must give 0.

**C7 · Enumeration.**
- `-LiteralPath` and a queue walk only.
- A wildcard path combined with `-Recurse` is banned (F7).

**C8 · Consistency, per file.**
- Open with `FileShare.ReadWrite | FileShare.Delete`, so the app is never blocked.
- For each file:
  1. Record its length and `LastWriteTimeUtc`.
  2. Read the bytes and hash them.
  3. Record the stats again and hash the source again.
  4. Accept only when the stats are unchanged and the hashes are equal.
- For `team-memory.json`, the bytes must also parse as JSON.
- Otherwise wait 2 seconds and retry, at most 3 times. After that, exit code 5 and nothing is published.
- Before publishing, enumerate again and compare the path set (Role 1). A difference counts as a failed attempt for the whole run.
- Consistency is per file, not across files. This is accepted for independent notes; `lastWriteUtc` in the manifest shows the skew.

**C9 · Location.**
- Root: `D:\omb-memory-backup\`, outside the git top level. He confirmed it does not exist today.
- Inner layout (Role 1's names):
  - `bin\`;
  - `versions\<yyyyMMddTHHmmssZ>\` containing exactly `manifest.json` and `payload\`;
  - `pending\<random>\`;
  - `restore-tests\<random>\`;
  - `runs.log`.
- Access list: the run account and the restore administrator only, with inheritance off.
- Setup checks: free space, BitLocker status of D:, and whether C: and D: are the same physical disk (my O5).
- A version is published by one rename from `pending\` to `versions\` on the same volume. An existing name means the run fails.
- A run whose (path, sha256) set equals the latest version's publishes nothing and logs `unchanged`.

**C10 · Retention.**
- Keep every version for 7 days.
- Then keep the newest version of each day, up to 30 days. Nothing older is kept.
- Pruning:
  - runs only after a new version has passed verification;
  - never removes the newest verified version;
  - removes only folders directly under `versions\` whose names match the stamp pattern and that contain a `manifest.json`.
- When a bot is told to forget something, old versions still contain it. The owner reviews which versions are affected and authorises what to do with them. This rule is Role 1's, line 107.

**C11 · Schedule.**
- Every 6 hours, on fixed UTC triggers at 17:15, 23:15, 05:15 and 11:15. These are 00:15, 06:15, 12:15 and 18:15 Jakarta time.
- A missed run starts when the machine is next available. A run is skipped when one is already in progress.
- Periodic runs are enabled only after the first version has passed the C14 drill.

**C12 · Task.**
- `\BusinessHub\WS3-BotMemory-Backup` (Role 1's name and folder).
- Runs as the current Windows user, only while logged on. No stored password and no elevation.
- If Role 1 meant a dedicated account, that needs Ryan's approval for a stored credential and is not the default.
- Registered with `Register-ScheduledTask`, `New-ScheduledTaskAction` and `New-ScheduledTaskTrigger`, not with `schtasks /TR` (S4).
- Action: `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1`.
- `runs.log` holds the time, result and counts only.

**C13 · Script.**
- The draft lives at `artifacts\ws3-bot-memory-2026-12-02\backup\Backup-BotMemory.ps1`.
- The installed copy is at `D:\omb-memory-backup\bin\` and its SHA-256 equals the approved draft. The task points only at the installed copy.
- Windows PowerShell 5.1 and .NET only. Nothing is installed.

**C14 · Restore test.**
- Base: Role 1's §6 script (lines 117–198) with three changes:
  1. Each check emits a count instead of stopping at the first error. The result is `files`, `verifiedHashes`, `missingOrMismatch`, `unlisted`, `excludedPaths`, `offAllowlist` and `altStreams`.
  2. The C6 content gate runs again on the restored copy.
  3. The target is always a new, empty `restore-tests\<random>\`.
- Pass condition: `files` = `fileCount` > 0, and every other count is 0.
- The setup round demonstrates my §6 negative-case table, each with its output:
  - a changed file;
  - a deleted file;
  - an added `.env`;
  - a planted S5 line in a fixture tree;
  - a file rewritten during the copy;
  - a run with no change.
- Restoring into the live data folder is manual and separate. It needs Ryan's explicit go each time, with the app stopped, and a check of the forget records made after the backup.

**C15 · Rollback.**
1. Disable the task, wait until no instance is running, then `Unregister-ScheduledTask -TaskPath '\BusinessHub\' -TaskName 'WS3-BotMemory-Backup' -Confirm:$false`.
2. Remove the `\BusinessHub\` task folder if it is empty.
3. Verify: `Get-ScheduledTask -TaskPath '\BusinessHub\' -TaskName 'WS3-BotMemory-Backup' -ErrorAction SilentlyContinue` returns nothing.
4. Delete `bin\`, `pending\`, `restore-tests\` and `runs.log`. First check that each path is under `D:\omb-memory-backup\` and contains no reparse point. Never delete recursively under the source root or the repository.
5. Remove the access-list entries that the setup granted.
6. Delete `versions\` only on Ryan's explicit go. Off-machine media and keys are Ryan's to handle.
7. Verify with `Test-Path -LiteralPath 'D:\omb-memory-backup'`. It returns `False`, or only `versions\` remains when step 6 was not approved.
- The source data, bot settings and app automations are never changed by the setup.

**C16 · Off-machine copy: needs confirmation.**
- Until Ryan confirms, the setup is local only, and the converged design says so in its first line.
- The options for Ryan, with nothing chosen for him:

| Option | Needs | Trade-off |
|---|---|---|
| (a) An encrypted removable drive, weekly; Role 1's option | Ryan's media, who may handle it, and a recovery key kept separately | No third party and no new credential on the host. It is manual, so it can lapse. |
| (b) A private GitHub repository | Ryan creates the repository, approves storing memory text with a third party, and a push credential on the host | Automatic, with diffs between versions. The text is stored with a third party. |
| (c) A Google Drive folder | Ryan's account and approval | The upload depends on the app it protects. |

- Whichever is chosen applies the same allow-list and the same gates. Off-machine retention follows Role 1: the last 8 weekly versions.

**C17 · Failure visibility (my O4).**
- The exit codes are 0 (ok or unchanged), 2 (content gate), 3 (count guard), 4 (lock held), 5 (unstable source) and 6 (published, with unknown workspaces).
- Who reads `runs.log` after a failure is left for He to decide. The default: He's first turn of each day reads the last line of `runs.log`, counts only.

**C18 · Enablement.**
- The setup round starts only after:
  - Role 1 and Role 2 both say `APPROVED` on the same revision of the converged design;
  - He and the user have cleared it.
- This review installs nothing.

## Remediation items for Role 1's draft (one per line)

1. `role1\design.md` §2 lines 81–89: replace the pattern with C6's set. Verify: the P2 prose lines give 0, and the 4 synthetic shapes give 4.
2. `role1\design.md` §4 step 2, line 104: replace `FileShare.Read` handle holding with C8's non-blocking per-file stability check. Verify: the source is opened with `ReadWrite|Delete` and the rewrite-during-copy fixture gives exit code 5.
3. `role1\design.md` §2 line 75: add `providers`, `hook-tokens`, `sessions.json` and the `*.db*` segments to `$deny`. Verify: the deny-hit count on the current 35 paths is 0, and each added name is rejected in the fixture.
4. `role1\design.md` §4 step 1, line 103: replace "abnormal size change" with C4's thresholds and C3's exit code 6 rule. Verify: fixtures with 0 files, half the files, a missing `MEMORY.md` and an extra GUID folder give exit codes 3, 3, 3 and 6.
5. `role1\design.md` §4 line 101 and §5 line 111: state that the task runs the installed copy under `D:\omb-memory-backup\bin\` with a pinned SHA-256 (C13), and that it runs as the current user, logged on only (C12). Verify: the text names both.
6. `role1\design.md` §6, lines 175–198: emit per-check counts and re-run the content gate on the restored copy (C14). Verify: the six negative cases each produce their expected counts.
7. `role1\design.md` §3, §4 step 5 and §5: change the root, the retention and the schedule to C9, C10 and C11. Verify: the text matches the converged list.

## Secret scan of this file

Scanned with both drafts' content patterns (Role 1 §2 lines 81–89 and Role 2 S1–S5). The result is reported in the turn report, as counts only.
