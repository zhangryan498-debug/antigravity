# WS3 · Bot memory backup · Converged design r1 (for both Builders' signature)

**Local only.** No off-machine copy exists or is configured until Ryan confirms one of the three options in §12.

- Written by Framework Builder & Reviewer (Role 2), 2026-12-03, Jakarta time. Track A, design convergence after cross-review round 2.
- Inputs (unchanged, read-only):

| Input | SHA-256 |
|---|---|
| `role1\design.md` (Role 1 r1) | `6F95E624F9003F106AD031877FF280411A357A53EFB1CF47D5AE3DEB1211390E` |
| `role2\design.md` (Role 2 r1) | `D7F7C7DCE650F8AE4B30ED3148FC329C193243EE6ACBC1F2438C71AA348B6C36` |
| `review-role1-on-role2.md` (Role 1 review, items 1–6) | `6B74E927…7166` (as posted by He) |
| `review-role2-on-role1.md` (Role 2 review, items 1–7, C1–C18) | `C44AC4F0…4E1E` (as posted by He) |

- Nothing in this file is installed, registered, copied or run. Both Builders must say `APPROVED` on this exact revision (same SHA-256), and He and the user must clear it, before the setup round (§14).

---

## 1. Scope: what is backed up

The payload contains exactly three classes of file, all under the OpenMausBot data root `$r` (`%USERPROFILE%\.openmausbot`):

| Class | Relative path (manifest form, `/` separator) |
|---|---|
| Standing memory | `workspaces/<id>/MEMORY.md`, one per pinned ID |
| Notes | `workspaces/<id>/memory/**/*.md`: every `.md` at every depth under `memory/`, including its top level |
| Team memory | `team-memory.json` at the root |

**Pinned workspace IDs** (Role 1's roster, verified against the ten folders by both reviews; changed only by a reviewed edit of this design):

```powershell
$ids = @(
    '1c521d70-a826-4de9-b19e-3bbefa47df0c'
    '1d6f635d-6f51-4eb7-902f-e4ceb69b2bc8'
    '30eb902a-f92e-4d35-a5ce-b55c7f87fbe7'
    '4d6b4803-a9c5-492b-89db-6eb01d9d67f4'
    '77a1b8ce-0ee8-4adc-82f4-2e49e062ec56'
    '8a20bf1b-67ca-4475-bd3e-ed6643f416ce'
    'ac3fa49e-acc1-4a45-9a0b-60d72f1a460e'
    'b052091b-1f57-48ee-aab4-9d074f2efeb7'
    'c4ad8ac4-3acb-4243-a70b-9833472ecda3'
    'eab75551-a797-4a7c-9dea-54044e14714d'
)
```

**The file count is live and growing. No fixed number is a quota.**

| Observation (metadata only) | Standing | Notes | Team | Total | Bytes |
|---|---:|---:|---:|---:|---:|
| Both r1 drafts, 2026-12-02 | 10 | 24 | 1 | 35 | 667,159 (Role 2 L14) |
| Role 1 review, 2026-12-03 00:19:58 Jakarta | 10 | 28 | 1 | 39 | 857,094 |
| This design, 2026-12-03 01:06 Jakarta (literal per-workspace walk, names and sizes only) | 10 | 31 | 1 | **42** | 1,083,049 |

The same 01:06 walk found 10 of 10 `memory\` folders, 0 non-`.md` files under them, 0 reparse points, 0 unlisted workspace folders and 0 candidates hitting the §2 deny rule. Every guard in §5 is relative to the previous published manifest, not to 35, 39 or 42.

**Out of scope, never read by the backup:**
- `memory-journal\`. Reason: the change journal can bring back material a bot was told to forget, so restoring from it would undo a forget. Its 10 `.ndjson` files (21.4 MB at Role 1's count) are neither needed to restore the three classes nor opened. A separate journal copy would need Ryan to decide its scope, and it is not part of this design. (Closes Role 2 O1.)
- `SOUL.md` mirrors. Reason: D3 covers current memory, and the standing instructions' source of truth is the app's bot record, not the mirror. (Closes Role 2 O2. The default "Out" becomes final.)
- `config.json` and every backup of it, `.env*`, `hook-tokens\`, `providers\`, `sessions.json`, `*.db`, `*.db-wal`, `*.db-shm`, `checkpoints\`, key and key-container files, `bots.json`, `history.ndjson`, `skills\`, `memory-upkeep.json`, `section-contexts.json`, and every other path in the data root.

## 2. Path gates (allow, deny, structure)

A path is a candidate only if it matches the allow rule and does not match the deny rule. Both rules are evaluated on the relative path **before** the file is opened and before any destination folder is created. The same rules run again on the manifest before publishing and at restore (§9).

```powershell
$bot = '(?:' + ($ids -join '|') + ')'
$allowedFile = '^(?:team-memory\.json|workspaces/' + $bot + '/(?:MEMORY\.md|memory/(?:[^/]+/)*[^/]+\.md))\z'
$allowedDir  = '^(?:workspaces|workspaces/' + $bot + '(?:/memory(?:/[^/]+)*)?)\z'
$deny = '(?i)(?:^|/)(?:\.|checkpoints(?:/|$)|skills(?:/|$)|providers(?:/|$)|hook-tokens(?:/|$)|memory-journal(?:/|$)|config\.json|bots\.json|sessions\.json|SOUL\.md|id_(?:rsa|dsa|ecdsa|ed25519))|credential|token|secret|passw(?:or)?d|passwd|passphrase|(?:api|private|access)[-_ ]?key|\.(?:env|pem|key|pfx|p12|kdbx|jks|db|db-wal|db-shm)(?:[./]|$)|[\\:\x00-\x1f]|[ .](?:/|$)'
```

- The deny rule is Role 1's `$deny`, made component-aware for the named directories (`providers`, `hook-tokens`, `memory-journal`) and extended with `sessions.json` and the three database suffixes. It is case-insensitive. `config\.json` has no terminator, so `config.json.bak.*` is also denied.
- **Structural rejects at every level** (file and each ancestor up to `$r`): reparse points, alternate data stream names, absolute paths, `..` segments, a trailing dot or space, control characters, `\` or `:` inside a segment, and duplicate relative paths compared with `OrdinalIgnoreCase`. A structural reject stops the run with exit 8 and nothing is published.
- **Unlisted workspace ID.** A folder under `workspaces\` that is not in `$ids` is never entered or read. The run still publishes the covered set, logs `unknownWorkspaces=N` (count only, no name), and exits 6.
- **Denied path inside an allowed folder.** An `.md` under an allowed `memory\` folder that hits `$deny` (for example a topic note whose name contains a deny word) is never opened. The run publishes the rest, logs `deniedInScope=N` and exits 6. This replaces the "fail the whole run" rule in Role 2 C5/F4, so that one note name cannot stop every backup. The gap stays visible through exit 6 (§13).
- **Non-`.md` files under `memory\`** are off the allow-list. They are never opened, are logged as `offAllowlist=N` and cause exit 6.
- Expected result for every excluded class: **0 excluded files read, 0 staged.** The setup round proves this with fixtures at the root and beneath an allowed `memory\` folder (§10).

## 3. Content gate

The gate runs on the bytes read from the source, **before anything is written** to staging. It runs again on the staged files and on the generated manifest before publishing, and on the restored copy in every drill.

- Decoding: strict UTF-8 (BOM allowed). Invalid bytes, NUL or an unsupported encoding count as an error.
- `team-memory.json` must parse as JSON. The gate scans the raw text and also every decoded key, value and `key=value` pair, so JSON escapes cannot hide a match.
- Match timeout: 2 seconds per input, using `[regex]::Matches($text, $pattern, [Text.RegularExpressions.RegexOptions]::None, [TimeSpan]::FromSeconds(2)).Count`.
- Output: one count per class (K1–K6), a total and an error count. No match, line, line number, file name next to a hit, or exception text is ever written anywhere.
- Any hit, parse error, read error or timeout stops the run: exit 2 (hit) or exit 8 (error). Nothing is published and the previous version stays intact. A blocked run is never auto-redacted. Fixing memory goes through the owning bot via He.

**Converged pattern set.** This is the union of both drafts' families: Role 1's lines 83–88 and Role 2's S1–S5. Two alternatives are tightened because the P2 probe (Role 2 review) showed Role 1's originals flag 6 of 10 harmless prose lines.

```powershell
$pattern = @'
(?imx)
    -----BEGIN[\x20]+(?:[A-Z0-9]+[\x20]+)*PRIVATE[\x20]+KEY-----
  | \b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[\w-]{30,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b
  | \beyJ[\w-]{5,}\.eyJ[\w-]{5,}\.[\w-]{6,}
  | \b(?:Bearer|Basic)[\t\x20]+(?=[A-Za-z0-9+/_=.-]*[0-9])[A-Za-z0-9+/_=.-]{16,}
  | \b[a-z][a-z0-9+.-]*://[^/\s@:]+:[^/\s@]+@
  | ["']?(?:[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|(?:access[_-]?|refresh[_-]?|auth[_-]?)?token|passw(?:or)?d|passwd|pwd|passphrase|private[_-]?key)["']?[\t\x20]*[:=][\t\x20]*["']?[A-Za-z0-9+/_-]{16,}
'@
```

| Class | Source | Change |
|---|---|---|
| K1 private-key header | Role 1 :83 (superset of S2) | none |
| K2 provider key shapes, including `ASIA` | Role 1 :84 (superset of S1) | none |
| K3 signed web token | Role 1 :85 (superset of S3) | none |
| K4 HTTP auth-scheme value | Role 1 :86 and S4 | value needs at least 16 characters, at least one of them a digit (was 6+, no digit) |
| K5 credentials in a URL | Role 1 :87 | none |
| K6 named value | Role 1 :88 labels, S5 value shape | value must be 16+ characters from the key charset (was any value of any length) |

- Acceptance (setup round, §10): the 10 P2 prose lines give **0**. At least one synthetic shape per class, built at run time, gives at least 1 hit for that class. The four synthetic key shapes from P2 give 4 of 4.
- Known limit (Role 1 :92, Role 2 :87): a zero-hit scan cannot certify arbitrary unlabeled text. A secret outside K1–K6 passes. The path allow-list is the primary control and the content gate is the second.

## 4. Run procedure and consistency

Windows PowerShell 5.1 and .NET only. Nothing is installed on the host.

1. **Exclusive run lock.** Open `D:\omb-memory-backup\run.lock` with `FileMode.OpenOrCreate`, `FileAccess.ReadWrite`, `FileShare.None` and hold the handle for the whole run. If it cannot be opened, exit 4. This replaces the age-based lock. The task also uses `MultipleInstances IgnoreNew` (§7).
2. **Enumerate (pass A).** Use `-LiteralPath` and an explicit queue walk only, per pinned workspace, from `workspaces\<id>\MEMORY.md` and `workspaces\<id>\memory\`, plus `team-memory.json`. **A wildcard path combined with `-Recurse` is banned.** On this host it returned 0 rows where `-LiteralPath` returned every file (both reviews reproduced this). Apply §2 to each path and each directory.
3. **Required set and count guard.** Apply §5. On failure, exit 3.
4. **Capture, in memory, without blocking the app.** For each candidate in ordinal path order:
   1. Open with `FileMode.Open`, `FileAccess.Read`, `FileShare.ReadWrite -bor FileShare.Delete`.
   2. Record the file identity (volume serial + file index from `GetFileInformationByHandle` on the open handle, through `Add-Type` P/Invoke), the length and `LastWriteTimeUtc`.
   3. Read all bytes, compute SHA-256 and close the handle.
   4. Run the §3 gate on those bytes.
   5. Reopen and re-check identity, length, `LastWriteTimeUtc` and SHA-256. Any difference fails this attempt.
   6. For `team-memory.json`, the bytes must also parse as JSON.
5. **Set-level recheck (Role 1 item 4).** After every file is captured, enumerate again (pass B). The attempt is valid only if:
   - pass B's path set equals pass A's;
   - every file's identity, length and `LastWriteTimeUtc` are unchanged;
   - a third SHA-256 of each source equals the captured hash.

   Otherwise, discard every captured byte, wait 2 seconds and restart from step 2. After **3** attempts, exit 5 and publish nothing.
6. **Unchanged check.** If the sorted `(path, sha256)` set equals the latest published version's, log `unchanged`, publish nothing and exit 0 (or 6 if §2 gaps exist).
7. **Stage.** Create `pending\<random>\payload\` and write only the captured default-stream bytes. Source ACLs, links and other streams are never copied. Write `manifest.json` (§6). Re-read the staged files and check every SHA-256 against the manifest. Run §3 on the staged files and on the manifest.
8. **Pre-publish drill.** Run the §9 restore drill from `pending\<random>\` into a fresh `restore-tests\<random>\`. Every count must pass. Then delete that drill folder (an owned path, checked as in §11).
9. **Publish.** Rename `pending\<random>\` to `versions\<stamp>\` on the same volume, in one operation. If the name already exists, the run fails and nothing is replaced. `<stamp>` is `yyyyMMddTHHmmssZ`, formatted with `[Globalization.CultureInfo]::InvariantCulture`: on this host a culture-dependent format printed `.` instead of `:` for the time separator.
10. **Prune** (§8), only after steps 8 and 9 succeeded.
11. **Log** one line to `runs.log` (§13) and release the lock.

**Why the reads do not block.** Role 1 r1 held `FileShare.Read` handles across the whole set. Those handles deny the app's writes and its replace-by-rename, and `team-memory.json` changes within seconds. A backup must not change how the system it protects behaves. Steps 4–5 keep Role 1's goals: a stable path set, stable file identities, whole-attempt discard and at most 3 attempts. The app is never locked out.

**Residual.** Consistency is verified per file and as a set across the capture window. Application-level transactions spanning several notes remain unverified. `lastWriteUtc` in the manifest shows any skew between files.

Interrupted `pending\` folders are never used for restore. The next run deletes only `pending\` children that it can prove it owns (stamp-pattern name, no reparse point, under the fixed root).

## 5. Required set and count guard (relative)

Exit 3, with nothing published, when any of these holds:

1. Any of the 10 `MEMORY.md` files is missing or unreadable.
2. Any of the 10 `memory\` folders is missing or unreadable.
3. `team-memory.json` is missing, unreadable or does not parse.
4. The Notes class is empty (0 files across all ten folders). This closes Role 1's finding that 10 + 1 files alone could pass.
5. There is a previous published version, and either:
   - the total is below 50% of its `fileCount`; or
   - the Notes count is below 50% of its Notes count.

- **First run** (no previous version): rules 1–4 apply in full.
- **Loss against the previous inventory.** Paths in the previous manifest that are now absent are counted as `removedSincePrevious=N` (count only), even when rule 5 passes. Notes can be deleted or forgotten legitimately, so a removal below the threshold publishes. The count is logged and reviewed at He's check (§13). A removed note is never put back from an older version.

## 6. Location, access and manifest

- **Root:** `D:\omb-memory-backup\`, outside the source data root and outside the git top level `D:\work\antigravity`. It is absent today (re-checked this turn).
- **Layout:**
  - `bin\Backup-BotMemory.ps1` (pinned copy, §7);
  - `bin\Restore-Drill.ps1`;
  - `versions\<stamp>\`, holding exactly `manifest.json` and `payload\`;
  - `pending\<random>\`;
  - `restore-tests\<random>\`;
  - `run.lock`;
  - `runs.log`.
- **Access list:** inheritance off. Full control only for the run account and the designated restore administrator. The default is the run account alone, until Ryan names a restore administrator (OQ2).
- **Setup checks, recorded in the setup report:**
  - free space on D:, at least 500 MB;
  - BitLocker protection state of D:, read without elevation through the Shell `System.Volume.BitLockerProtection` property;
  - whether C: and D: are on the same physical disk (`Get-Partition` disk numbers).
  
  A same-host D: does not survive loss or theft of the machine. Physical independence of C: and D: is unverified until this check runs.
- **Manifest (`schema=1`):**
  - `createdUtc`;
  - `fileCount`;
  - `classCounts` (standing, notes, team);
  - `gate` counts (K1–K6, total, errors, `deniedInScope`, `offAllowlist`, `unknownWorkspaces`);
  - a `files` array of `{path, bytes, sha256, lastWriteUtc}`.

  `path` is relative to `$r`, uses `/`, and is sorted ordinally. Times are UTC, invariant culture. Every comparison of a walked path normalises `\` to `/` first (fixes Role 2 S1).

## 7. Schedule, task and script

- **Task:** `OpenMausBot-MemoryBackup` at task path `\`. This is the name Role 1's review proposed and He checks for. It replaces Role 2 C12's `\BusinessHub\WS3-BotMemory-Backup`, so no task folder is created.
- **Triggers:** every 6 hours, on fixed UTC times 17:15, 23:15, 05:15 and 11:15 (Jakarta 00:15, 06:15, 12:15, 18:15). Each trigger's `StartBoundary` is written with a `Z` suffix, and setup reads it back to prove it.
  - Rationale over Role 1's daily 03:15: memory changes many times a day, and a daily run can lose up to 24 hours.
  - The cost is small: about 1.1 MB per changed version, and an unchanged run publishes nothing (§4 step 6).
  - The forget-exposure bound is set by retention (§8), not by frequency.
- **Settings** (`New-ScheduledTaskSettingsSet`):
  - `-StartWhenAvailable`, so a missed run starts at the next opportunity;
  - `-MultipleInstances IgnoreNew`;
  - `-ExecutionTimeLimit` 30 minutes.
- **Principal:** the current Windows user, `-LogonType Interactive`, `-RunLevel Limited`. No stored password, no S4U and no elevation. A dedicated account would need Ryan's approval for a stored credential and is not the default.
- **Action** (built with `New-ScheduledTaskAction`, never `schtasks /TR`):
  - `-Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"`
  - `-Argument '-NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1'`
- **Execution policy, conditional.** There is no unconditional override. Setup reads `Get-ExecutionPolicy -List`:
  - If the effective policy already allows a local unsigned script (`RemoteSigned`, `Unrestricted` or `Bypass`), the action carries no `-ExecutionPolicy` flag.
  - If it is `Restricted` or `AllSigned`, setup stops and reports to He for Ryan's choice (OQ3). The options are a process-scoped `-ExecutionPolicy RemoteSigned` in this one action, or signing the script.
- **Registration:** `Register-ScheduledTask` **without `-Force`**. If a task with that name already exists, setup stops and replaces nothing.
- **Script pinning:**
  - The reviewed source is `artifacts\ws3-bot-memory-2026-12-02\backup\Backup-BotMemory.ps1` (with `Restore-Drill.ps1`), to be written in the setup round.
  - The installed copies under `bin\` must have the same SHA-256 as the approved source. The task points only at `bin\`, never at `artifacts\`, so a `git clean` or a branch switch cannot change what runs.
- **Setup verification:** read back with `Get-ScheduledTask` and `Get-ScheduledTaskInfo`. Check:
  - the action executable and arguments;
  - the four trigger `StartBoundary` values;
  - `StartWhenAvailable`, `MultipleInstances` and `RunLevel`;
  - `NextRunTime`;
  - `Get-FileHash` of both `bin\` scripts against the pinned values.
- **Enablement order:** register the task **disabled**, run the first backup by hand, pass the §9 drill and the §10 fixtures, then enable the task.

## 8. Retention (one rule)

> **Keep every verified version from the last 7 days. For older versions, keep only the newest verified version of each UTC day. Delete anything older than 30 days.**

- This merges Role 1's "30 daily versions" and Role 2's "7 days all, then daily to 30".
- The maximum age is 30 days in both. That is the forget-exposure bound Role 1 argued for, and it ends Role 2 r1's 12-month tail.
- The worst case is about 28 + 23 = 51 versions, about 56 MB at today's size.
- **Pruning:**
  - runs only after a new version has passed its drill and been published;
  - never removes the newest verified version;
  - removes only folders directly under `versions\` whose names match `^\d{8}T\d{6}Z$`, that contain `manifest.json` and that have no reparse point;
  - is skipped entirely after any failed run.
- **Forget requests:** older versions still hold material a bot was later told to forget. The owner reviews which versions are affected and authorises what to do with them. Old versions are never used to silently restore deleted material.

## 9. Restore drill (fails closed)

`bin\Restore-Drill.ps1 -Version <path>` is used before every publish (§4 step 8) and as a standalone drill. It is based on Role 1's §6 script, with Role 2's counts and negative cases.

**Phase V: validate, before anything is written.** Each check below adds to a counter:
- manifest `schema` = 1, and `fileCount` equals the size of `files`;
- every `path` is unique (`OrdinalIgnoreCase`), matches `$allowedFile`, does not hit `$deny`, and passes the §2 structural rejects (no traversal, no absolute path, no `:` stream);
- the independently walked `payload\` path set, normalised to `/`, equals the manifest set;
- every payload file's length and SHA-256 equal the manifest's;
- no reparse point on any payload file or on any ancestor up to the version folder;
- no alternate data stream (`Get-Item -LiteralPath <f> -Stream *` returns exactly `:$DATA`);
- the required set from §5 rules 1–4 is present.

Any non-zero counter means **exit 9, and no target folder is created.**

**Phase C: copy.**
- Create `restore-tests\<random>\` only after confirming that it does not exist.
- Write the default-stream bytes only. The target is always outside live memory.

**Phase W: independent check of the result.**
- Walk the target with `-LiteralPath`.
- Report `files`, `verifiedHashes`, `missingOrMismatch`, `unlisted`, `excludedPaths`, `offAllowlist`, `altStreams`, `reparse`, `contentHits` and `contentErrors`. The content counts come from re-running §3 on the restored copy.
- **Pass:** `files` = `verifiedHashes` = `fileCount` > 0, and every other count is 0. Any discrepancy exits 9.

The drill prints counts only and never prints file text.

**Live restore** into the data root is manual and outside this design's automation. It needs all of the following:
- Ryan's explicit go each time;
- the app stopped;
- a review of the forget requests made after the version's `createdUtc`;
- a passed Phase V on that version.

## 10. Setup-round fixtures (synthetic trees only, never live memory)

Each failing case must leave the previous published version byte-identical, checked by hashing its manifest before and after.

| # | Fixture | Expected |
|---|---|---|
| F1 | First run, Notes empty | exit 3, nothing published |
| F2 | `team-memory.json` missing | exit 3 |
| F3 | `team-memory.json` not valid JSON | exit 3 (rule 3) |
| F4 | One `MEMORY.md` missing | exit 3 |
| F5 | Total below 50% of the previous version | exit 3 |
| F6 | Extra unlisted GUID folder under `workspaces\` | publish, exit 6, `unknownWorkspaces=1`, folder never opened |
| F7 | Each excluded class at the root: `config.json`, `config.json.bak.1`, `.env`, `.env.local`, `hook-tokens\x`, `providers\x`, `sessions.json`, `x.db`, `x.db-wal`, `x.db-shm`, `checkpoints\x`, `x.pem`, `id_ed25519` | 0 read, 0 staged |
| F8 | Same names placed beneath an allowed `memory\` folder (`.md` variants where the name allows) | 0 read, 0 staged, exit 6 with `deniedInScope` or `offAllowlist` |
| F9 | One synthetic positive per class K1–K6, built at run time | exit 2, the matching class count is at least 1, nothing published |
| F10 | The 10 P2 prose lines | gate total 0 |
| F11 | A file rewritten throughout the capture | exit 5 after 3 attempts |
| F12 | A file added during the capture | the set changes, the run retries, and the next attempt publishes |
| F13 | No change since the last version | `unchanged`, exit 0, nothing published |
| F14 | Drill: payload file altered | exit 9 |
| F15 | Drill: payload file deleted | exit 9 |
| F16 | Drill: extra payload file (an `.env`) | exit 9, `unlisted` and `excludedPaths` at least 1 |
| F17 | Drill: duplicate path in the manifest (case only) | exit 9 in Phase V, no target created |
| F18 | Drill: `payload\` subfolder is a junction | exit 9 in Phase V |
| F19 | A second instance started while one is running | exit 4 |
| F20 | Deny-hit count over the live candidate paths (names only) | 0, as reported by setup |

## 11. Uninstall and rollback

1. `Disable-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup'`. Then wait until `(Get-ScheduledTask …).State` is not `Running` and `run.lock` can be opened exclusively.
2. `Unregister-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup' -Confirm:$false`.
3. Verify that `Get-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup' -ErrorAction SilentlyContinue` returns nothing.
4. Inventory before deleting anything: `bin\` (with script hashes), `pending\`, `restore-tests\`, `run.lock`, `runs.log`, `versions\` (names and count) and the access-list entries the setup granted.
5. Delete `bin\`, `pending\`, `restore-tests\`, `run.lock` and `runs.log`. Each path must first be proven to be under `D:\omb-memory-backup\` with no reparse point on itself or its ancestors. Never delete recursively under the source root or the repository.
6. `versions\` is deleted only on Ryan's explicit go. Without it, the versions and their access list stay as they are, and the record says so.
7. Verify with `Get-ChildItem -LiteralPath 'D:\omb-memory-backup' -Force` (not `Test-Path` alone). The result must be either an absent root, after authorised full removal, or exactly `versions\` with the inventoried set of names.

Setup and rollback never change the source data, bot settings or app automations. The project review record is preserved.

## 12. Off-machine copy: needs confirmation (Ryan)

Nothing is chosen. The design stays local-only until Ryan confirms one option.

| Option | Needs from Ryan | Trade-off |
|---|---|---|
| (a) Encrypted removable drive (BitLocker To Go), weekly, hash re-checked on another controlled computer, stored elsewhere | The media, who may handle it, a recovery key kept separately | No third party and no new credential on the host. Manual, so it can lapse. |
| (b) Private GitHub repository on Ryan's account | Creating the repository, approval to store memory text with a third party, a push credential on the host | Automatic, with diffs between versions. The text sits with a third party. |
| (c) Google Drive folder on Ryan's account | The account and approval | The upload depends on the app it protects. |

**Needs confirmation — Ryan.** Whichever is chosen copies only a verified local version, applies the same allow/deny and content gates, and keeps the last 8 weekly versions off-machine. No destination, credential, transfer schedule or provider retention policy is selected here.

## 13. Exit codes and failure visibility

| Code | Meaning | Published? |
|---:|---|---|
| 0 | OK, or `unchanged` | yes / nothing new |
| 1 | Setup or unexpected script error | no |
| 2 | Content gate hit | no |
| 3 | Required set or count guard | no |
| 4 | Run lock held | no |
| 5 | Source unstable after 3 attempts | no |
| 6 | Published with coverage gaps (`unknownWorkspaces`, `deniedInScope`, `offAllowlist`) | yes |
| 8 | Read, decode, parse, timeout or structural reject | no |
| 9 | Restore drill failed | no |

- `runs.log` holds one line per run with these fields only: UTC time, exit code, the class counts, gate counts, `removedSincePrevious`, attempts and the version stamp. It never holds names or text.
- **Default reader:** He reads the last `runs.log` line and `Get-ScheduledTaskInfo` `LastTaskResult` at the first project check of each day, counts only. Any non-zero code, or no success in the last 24 hours, is reported to Ryan (OQ4).

## 14. Enablement and verification boundary

- The setup round starts only after:
  - Role 1 and Role 2 both say `APPROVED` on this file's SHA-256 in the same round; and
  - He and the user have cleared it.
- Setup order: write the scripts in `artifacts\` → review → install the pinned copies → register the task disabled → first manual run → §9 drill → §10 fixtures → enable.
- This design round only read metadata (names and sizes) under the data root. It opened no memory or journal contents, created nothing under `D:\`, and registered no task.

## Open questions (default applies until answered)

- **OQ1** Off-machine option (§12). Default: none, local only.
- **OQ2** Restore administrator identity (§6). Default: the run account only.
- **OQ3** If the execution policy is `Restricted` or `AllSigned` (§7). Default: stop at setup and report.
- **OQ4** Who reads failures (§13). Default: He's daily first check.

---

## Resolution table: Role 1's six items and Role 2's seven items

| Item | Source | Resolution | Section |
|---|---|---|---|
| R1-1 File set and journal | review-role1-on-role2 :32 | Ten pinned IDs. `.md` at every depth under `memory\`, including the top level. Journal excluded for the forgotten-material reason (O1 closed). `SOUL.md` excluded (O2 closed). An unlisted ID is never read and gives exit 6. Count stated as live: 35 → 39 → 42. | §1, §2 |
| R1-2 Exclusions before any copy | :33 | One case-insensitive, component-aware `$deny` (Role 1 base, plus `providers`, `hook-tokens`, `memory-journal`, `sessions.json`, `*.db*`), evaluated before open and before any destination is created. The same rules run at restore. Fixtures at the root and beneath `memory\`. 0 excluded files read or staged. | §2, §9, §10 F7–F8 |
| R1-3 Content gate and empty enumeration | :34 | Literal per-workspace enumeration. A read error stops the run. Required: 10 standing files, 10 folders, the team file and Notes ≥ 1. Relative loss check against the previous manifest, plus `removedSincePrevious`. Scan before write, again on staging and the manifest. Strict UTF-8, and the team JSON is parsed with keys and values scanned. Both drafts' pattern families as a union (K1–K6). Any hit, error or timeout blocks, counts only. Fixtures F1–F3 and F9. Limit statement kept. | §3, §4, §5, §10 |
| R1-4 Snapshot consistency | :35 | Exclusive run-lock handle replaces the age-based lock. Whole-set enumerate → capture → re-enumerate → identity, length, time and hash recheck. Discard the whole attempt and retry from enumeration, at most 3. Fixtures F11–F12. **Not adopted:** holding `FileShare.Read` handles. Non-blocking `ReadWrite\|Delete` is kept so the app's writes are never refused (trade-off in §4). | §4 |
| R1-5 Restore must fail closed | :36 | Phase V validates schema, unique paths, roster, counts, sizes, hashes, traversal, streams and reparse points (files and ancestors) before any write. Fresh empty target outside live memory. Independent walk. Any discrepancy exits 9. Altered, deleted, extra, duplicate-path and junction fixtures. | §9, §10 F14–F18 |
| R1-6 Schedule, retention, uninstall | :37 | Task `OpenMausBot-MemoryBackup`, Limited, Interactive. No `-Force`. No unconditional execution-policy override. Read back action, triggers, missed-run, overlap and script hash. Uninstall: disable, wait, unregister, inventory, verify the root's actual children. **Schedule and retention:** one 30-day rule (§8). Schedule every 6 h rather than daily, with the rationale in §7. | §7, §8, §11 |
| R2-1 Replace Role 1's pattern (F5) | review-role2-on-role1 :326 | Role 1's :86 and :88 kept as classes but tightened (K4: 16+ with a digit; K6: 16+ key-charset value). P2 prose 0 is a setup acceptance check. | §3, §10 F10 |
| R2-2 `FileShare.Read` blocks app writes (F9) | :327 | Reads use `ReadWrite\|Delete`. Rewrite-during-capture gives exit 5. | §4, §10 F11 |
| R2-3 Deny additions | :328 | `providers`, `hook-tokens`, `sessions.json`, `*.db`, `*.db-wal`, `*.db-shm` added (plus `memory-journal`). The live deny-hit count was 0 on 42 candidate paths at 01:06. | §2, §10 F7, F20 |
| R2-4 Count guard and unknown workspaces | :329 | Required set, Notes ≥ 1, 50% relative thresholds → exit 3. Extra GUID → exit 6. | §5, §13, §10 F1–F6 |
| R2-5 Installed copy, pinned hash, run account | :330 | The task runs only `bin\` copies with a SHA-256 equal to the approved source. Current user, logged on, Limited. | §7 |
| R2-6 Restore counts and re-scan | :331 | Per-check counts. §3 re-run on the restored copy. Six negative cases plus Role 1's. | §9, §10 |
| R2-7 Root, retention, schedule | :332 | Root `D:\omb-memory-backup\`. Retention one rule, 30-day bound. 6-hourly fixed UTC triggers. | §6, §7, §8 |

### Mapping of Role 2 decisions C1–C18 and self-findings S1–S5

| Decision | Status in this design | Section |
|---|---|---|
| C1 Scope | Kept. The "exactly 35" wording is replaced by the live count. `SOUL.md` is closed as Out. | §1 |
| C2 Manifest | Kept. Adds `classCounts`, the gate fields and `createdUtc`. | §6 |
| C3 Workspace IDs, exit 6 | Kept. | §2, §13 |
| C4 Count guard | Kept, plus Notes ≥ 1, the Notes-class threshold and `removedSincePrevious`. | §5 |
| C5 Path gates | Kept. **Changed:** a deny hit inside an allowed folder skips that file and gives exit 6, instead of failing the run. | §2 |
| C6 Content gate | **Changed:** union of both families, with K4 and K6 tightened. | §3 |
| C7 Literal enumeration | Kept. | §4 |
| C8 Per-file consistency | Kept, plus Role 1's set-level recheck and file identity. | §4 |
| C9 Location | Kept. Adds `run.lock`, and a drill before each publish. | §6, §4 |
| C10 Retention | Kept as the single rule. | §8 |
| C11 Schedule | Kept. Registered disabled until the first drill passes. | §7 |
| C12 Task | **Changed:** name `OpenMausBot-MemoryBackup` at `\`. Execution policy is conditional. No `-Force`. | §7 |
| C13 Script pinning | Kept, plus `Restore-Drill.ps1`. | §7 |
| C14 Restore test | Kept, merged with Role 1 item 5. Exit 9. | §9 |
| C15 Rollback | **Changed:** no task-folder step. Inventory first. Verify with `Get-ChildItem`. | §11 |
| C16 Off-machine | Kept. All three options need confirmation from Ryan. | §12 |
| C17 Failure visibility | Kept. Codes extended with 1, 8 and 9. | §13 |
| C18 Enablement | Kept. | §14 |
| S1 `\` versus `/` | Fixed: paths are normalised before every comparison. | §6, §9 |
| S2 Scan after write | Fixed: the scan runs before the write. | §3, §4 |
| S3 12-month tail | Withdrawn. | §8 |
| S4 `schtasks /TR` | Replaced by the scheduled-task cmdlets. | §7 |
| S5 GUID-shape rule | Replaced by the pinned IDs. | §1 |
