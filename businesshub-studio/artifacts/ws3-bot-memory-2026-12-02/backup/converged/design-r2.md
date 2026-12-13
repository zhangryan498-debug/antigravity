# WS3 · Bot memory backup · Converged design r2 (for both Builders' signature)

**Local only.** No off-machine copy exists or is configured until Ryan confirms one of the three options in §12.

- Written by Framework Builder & Reviewer (Role 2), 2026-12-03, Jakarta time. Track A, design convergence round 3, revision after Role 1's REJECTED verdict on r1.
- Inputs (read-only, unchanged by this round):

| Input | SHA-256 |
|---|---|
| `converged\design.md` (r1, the reviewed revision, bytes preserved) | `B6B4CA4F27E71D9F9EA75CE412165E6AC10F8F7F01B4C709713BD636A67D22E5` |
| `review-role1-on-converged-r1.md` (Role 1 verdict, items 1–8) | `1C3BF8E0A72440B7F1A10577FA4B2822FA221E4EC4AFE270D09D66DA36268069` |
| `role1\design.md` (Role 1 r1) | `6F95E624F9003F106AD031877FF280411A357A53EFB1CF47D5AE3DEB1211390E` |
| `role2\design.md` (Role 2 r1, source of S1–S5 at lines 76–80) | `D7F7C7DCE650F8AE4B30ED3148FC329C193243EE6ACBC1F2438C71AA348B6C36` |

- Kept from r1 unchanged, as Role 1 accepted them: fixed UTC 6-hourly triggers (§7) and non-blocking reads with the whole-set recheck (§4 steps 4–5).
- Item closures are listed in §15 with the place each one closes and its mechanical acceptance check.
- Nothing in this file is installed, registered, copied or run. Both Builders must say `APPROVED` on this exact revision (same SHA-256), and He and the user must clear it, before the setup round (§14).

---

## 1. Scope: what is backed up

The payload contains exactly three classes of file, all under the OpenMausBot data root `$r` (`%USERPROFILE%\.openmausbot`):

| Class | Relative path (manifest form, `/` separator) |
|---|---|
| Standing memory | `workspaces/<id>/MEMORY.md`, one per pinned ID |
| Notes | `workspaces/<id>/memory/**/*.md`: every `.md` at every depth under `memory/`, including its top level |
| Team memory | `team-memory.json` at the root |

In addition, the **directory set** is part of every version: the ten required `workspaces/<id>/memory` folders and every subfolder under them that passes §2, **including empty ones** (§6 `dirs`).

**Pinned workspace IDs** (changed only by a reviewed edit of this design):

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

**The file count is live and growing. No fixed number is a quota.** The last observation (r1, 2026-12-03 01:06 Jakarta, names and sizes only) was 10 + 31 + 1 = 42 files, 1,083,049 bytes. This round made no new observation of the data root. Every guard in §5 is relative to the previous published manifest.

**Out of scope, never read by the backup:**
- `memory-journal\`: restoring from the change journal could bring back material a bot was told to forget. A separate journal copy needs Ryan's decision and is not part of this design.
- `SOUL.md` mirrors: the app's bot record is the source of truth.
- `config.json` and every backup of it, `.env*`, `hook-tokens\`, `providers\`, `sessions.json`, **every name matching `*.db*` in any path segment**, `checkpoints\`, key and key-container files, `bots.json`, `history.ndjson`, `skills\`, `memory-upkeep.json`, `section-contexts.json`, and every other path in the data root.

## 2. Path gates (allow, deny, structure)

A path is a candidate only if it matches the allow rule and does not match the deny rule. Both rules run on the relative path **before** the file is opened and before anything is created under the backup root. The same rules run again on the manifest before staging (§4 step 7), on the staged set (§4 step 10) and in restore Phase V (§9).

**Single definition (closes item 1, reuse part).** `$ids`, `$allowedFile`, `$allowedDir`, `$deny` and the §3 class table are defined once, in `bin\WS3-Gates.ps1`, which `Backup-BotMemory.ps1` and `Restore-Drill.ps1` both dot-source. All three files are hash-pinned (§7). Neither of the other two scripts contains its own `$deny =` assignment.

```powershell
$bot = '(?:' + ($ids -join '|') + ')'
$allowedFile = '^(?:team-memory\.json|workspaces/' + $bot + '/(?:MEMORY\.md|memory/(?:[^/]+/)*[^/]+\.md))\z'
$allowedDir  = '^(?:workspaces|workspaces/' + $bot + '(?:/memory(?:/[^/]+)*)?)\z'
$deny = '(?i)(?:^|/)(?:\.|checkpoints(?:/|$)|skills(?:/|$)|providers(?:/|$)|hook-tokens(?:/|$)|memory-journal(?:/|$)|config\.json|bots\.json|sessions\.json|SOUL\.md|id_(?:rsa|dsa|ecdsa|ed25519))|credential|token|secret|passw(?:or)?d|passwd|passphrase|(?:api|private|access)[-_ ]?key|\.(?:env|pem|key|pfx|p12|kdbx|jks)(?:[./]|$)|\.db|[\\:\x00-\x1f]|[ .](?:/|$)'
```

- **Change from r1 (item 1):** r1's `\.(?:…|db|db-wal|db-shm)(?:[./]|$)` is split. The key-file suffixes keep their terminator. The database part becomes a bare `\.db`, case-insensitive. Because `.` never crosses `/`, `\.db` matches exactly when some path segment matches the glob `*.db*`. That covers rollback journals (`*.db-journal`), versioned names (`*.db3`, `*.db2`, `*.db.1`), every r1 name, and a `.md` appended to any of them, at the root, in a note name and in a folder name.
- **Structural rejects at every level** (file and each ancestor up to `$r`): reparse points, alternate data stream names, absolute paths, `..` segments, a trailing dot or space, control characters, `\` or `:` inside a segment, and duplicate relative paths compared with `OrdinalIgnoreCase`. A structural reject stops the run with exit 8 and nothing is published.
- **Unlisted workspace ID.** A folder under `workspaces\` that is not in `$ids` is never entered. The run logs `unknownWorkspaces=N` (count only) and ends with exit 6 if no failure occurs (§13).
- **Denied path inside an allowed folder.** A file or folder under an allowed `memory\` folder that hits `$deny` is never opened or entered. The run logs `deniedInScope=N` and ends with exit 6.
- **Non-`.md` files under `memory\`** are never opened, are logged as `offAllowlist=N` and cause exit 6.
- Expected result for every excluded class: **0 excluded files read, 0 staged.**

## 3. Content gate

**Inputs (closes item 2 and the input side of item 5).** The gate scans three kinds of input, all **in memory, before any write**:
1. every captured payload buffer (and, for `team-memory.json`, every decoded key, value and `key=value` pair);
2. every relative path string that will be written, staged or restored;
3. the exact manifest bytes that will be written.

It runs again, as a defence-in-depth recheck, on the staged files after writing (§4 step 9), and on the restored copy in every drill (§9 Phase W).

- Decoding: strict UTF-8 (BOM allowed). Invalid bytes, NUL or an unsupported encoding are a **decode error** (exit 8, §13).
- `team-memory.json` that decodes but does not parse as JSON is a **required-set failure** (exit 3, §5 rule 3), not a decode error.
- Match timeout: 2 seconds per input and class, through `[regex]::Matches($text, $pattern, [Text.RegularExpressions.RegexOptions]::None, [TimeSpan]::FromSeconds(2)).Count`. A timeout is exit 8.
- Output: one count per class, a total and an error count. No match, line, line number, file name next to a hit, or exception text is ever written anywhere.
- A blocked run is never auto-redacted. Fixing memory goes through the owning bot via He.

**Class table (closes item 3).** r1's converged K1–K6 stay as written. Role 2 r1's S1–S5 (`role2\design.md` lines 76–80) are added **verbatim** as their own classes. The set is therefore a strict superset of both K1–K6 and S1–S5: no coverage of the original S4 (a long bearer value with no digit) or of any other S class can be lost through the K4/K6 tightening. Role 1's untightened lines 86/88 stay out, because they flag harmless prose.

```powershell
$gate = [ordered]@{
  K1 = '(?im)-----BEGIN[\x20]+(?:[A-Z0-9]+[\x20]+)*PRIVATE[\x20]+KEY-----'
  K2 = '(?im)\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[\w-]{30,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b'
  K3 = '(?im)\beyJ[\w-]{5,}\.eyJ[\w-]{5,}\.[\w-]{6,}'
  K4 = '(?im)\b(?:Bearer|Basic)[\t\x20]+(?=[A-Za-z0-9+/_=.-]*[0-9])[A-Za-z0-9+/_=.-]{16,}'
  K5 = '(?im)\b[a-z][a-z0-9+.-]*://[^/\s@:]+:[^/\s@]+@'
  K6 = '(?im)["'']?(?:[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|(?:access[_-]?|refresh[_-]?|auth[_-]?)?token|passw(?:or)?d|passwd|pwd|passphrase|private[_-]?key)["'']?[\t\x20]*[:=][\t\x20]*["'']?[A-Za-z0-9+/_-]{16,}'
  S1 = 'sk-[A-Za-z0-9_\-]{20,}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_\-]{35}|xox[baprs]-[A-Za-z0-9\-]{10,}'
  S2 = '-----BEGIN [A-Z ]*PRIVATE KEY-----'
  S3 = 'eyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}'
  S4 = '(?i)bearer\s+[A-Za-z0-9._\-]{20,}'
  S5 = '(?i)(api[_-]?key|secret|token|password|passwd|pwd)\s*["'']?\s*[:=]\s*["'']?[A-Za-z0-9+/_\-]{16,}'
}
```

(`''` is PowerShell's escaped single quote inside a single-quoted string. The regex sees `'`.)

| Class | Source | Note |
|---|---|---|
| K1–K3, K5 | Role 1 :83–:85, :87 | unchanged from r1 |
| K4 | Role 1 :86, tightened | 16+ characters, at least one digit |
| K6 | Role 1 :88 labels, S5 value shape | 16+ key-charset value |
| S1–S5 | Role 2 r1 lines 76–80, byte-exact | restored as separate classes in r2; S4 is the one item 3 names |

- Known limit: a zero-hit scan cannot certify arbitrary unlabeled text. The path allow-list is the primary control and the content gate is the second.

## 4. Run procedure and consistency

Windows PowerShell 5.1 and .NET only. Nothing is installed on the host. **The first failing step, in this order, sets the exit code** (§13), and every step before step 9 creates nothing under the backup root.

1. **Exclusive run lock.** Open `D:\omb-memory-backup\run.lock` with `FileMode.OpenOrCreate`, `FileAccess.ReadWrite`, `FileShare.None`, and hold it for the whole run. If that fails: exit 4. The task also uses `MultipleInstances IgnoreNew`.
2. **Reclaim interrupted copies** (§4.3), under the lock.
3. **Enumerate (pass A).** `-LiteralPath` and an explicit queue walk only, per pinned workspace, plus `team-memory.json`. A wildcard path combined with `-Recurse` is banned. Apply §2 to every file and directory. Record the directory set `D` (every walked directory under the ten `memory\` roots that passes §2, empty ones included).
4. **Capture, in memory, without blocking the app.** For each candidate in ordinal path order:
   1. Open with `FileMode.Open`, `FileAccess.Read`, `FileShare.ReadWrite -bor FileShare.Delete`.
   2. Record the file identity (volume serial + file index from `GetFileInformationByHandle` on the open handle), the length and `LastWriteTimeUtc`.
   3. Read all bytes, compute SHA-256 and close the handle. An I/O error is exit 8.
   4. Strict UTF-8 decode (exit 8 on failure). For `team-memory.json`, parse it as JSON. A parse failure is exit 3.
   5. Reopen and re-check identity, length, `LastWriteTimeUtc` and SHA-256. Any difference fails the attempt.
   
   The result is the **source capture record** `S`: per file `{class, workspace, path, bytes, sha256, lastWriteUtc}` plus the buffers, and `D`.
5. **Set-level recheck (pass B).** Valid only if the pass-B file set and directory set equal pass A's, and every file's identity, length, `LastWriteTimeUtc` and a third SHA-256 are unchanged. Otherwise discard `S`, wait 2 s and restart at step 3. After 3 attempts, exit 5.
6. **Required set and count guard** (§5), computed **from `S` only**. Exit 3 on failure.
7. **Pre-write gate (item 2).** Serialise the manifest (§6) to its final bytes `M` in memory: UTF-8, no BOM, LF. Run §3 on every payload buffer, every relative path in `S` and `D`, and `M`. Any hit is exit 2. Any error or timeout is exit 8. **Nothing exists under `pending\` yet.** `-DryRun` stops here, prints counts only, and creates nothing. The setup round uses this mode for C6's read-only live count.
8. **Decide what to publish.**
   - `changed` = the sorted `(path, sha256)` set of `S`, or `D`, differs from the newest verified version.
   - `refresh` = not `changed`, and the newest verified version is older than 29 days (§8).
   - Neither: `published=0`, go to step 13.
9. **Stage.** Claim and create `pending\p-<stamp>-<hex16>\` (§4.3), then `payload\`. Create every directory in `D` under `payload\`, then write each buffer from `S` and `M`. These are the same bytes that step 7 checked; nothing is read from the source again. Re-read every staged file and `manifest.json`, compare each SHA-256 with `S` and with the SHA-256 of `M`, and rerun §3 on the re-read bytes.
10. **Reconcile against the source (closes item 4).** `Test-PublishSet -Source S -Manifest M -Staged <pending>` compares three sets: `S` (and `D`), the parsed manifest, and an **independent `-LiteralPath` walk** of the staged `payload\`. For each workspace and each class, the relative paths, lengths and SHA-256 values must be identical, and the directory set must be identical, including all ten required `memory` folders and the empty ones. The manifest and staging agreeing with each other is not enough. On any difference: exit 9, nothing published.
11. **Pre-publish drill.** Run §9 (Phase V, C and W) from `pending\…` into `restore-tests\d-<stamp>-<hex16>\data\`. In addition, compare the restored file set and directory set with `S` and `D` exactly as in step 10. On any difference: exit 9. On success, delete the drill folder and append its release line (§4.3).
12. **Publish.** Rename `pending\p-…\` to `versions\<stamp>\` on the same volume in one operation. If the name exists, the run fails and nothing is replaced. Append the release line. Set `published=1`. `<stamp>` is `yyyyMMddTHHmmssZ`, formatted with the invariant culture.
13. **Retention** (§8), after **every** run that reached this step: changed, refresh or unchanged.
14. **Log** one line to `runs.log` (§13) and release the lock.

**Why the reads do not block.** Holding `FileShare.Read` would deny the app's writes and its replace-by-rename. Steps 4–5 keep Role 1's goals (a stable path set, stable identities, whole-attempt discard, at most 3 attempts) without locking the app out.

**Residual.** Consistency is verified per file and as a set across the capture window. Application-level transactions spanning several notes remain unverified.

### 4.3 Interrupted copies: one naming and reclaim rule (closes item 7)

| | Staging | Drill |
|---|---|---|
| Created as | `pending\p-<stamp>-<hex16>\` | `restore-tests\d-<stamp>-<hex16>\` |
| Name regex | `^p-\d{8}T\d{6}Z-[0-9a-f]{16}\z` | `^d-\d{8}T\d{6}Z-[0-9a-f]{16}\z` |

- `<stamp>` is the run's UTC start time, invariant culture. `<hex16>` is 8 bytes from `RNGCryptoServiceProvider` in lowercase hex. The folder is created only after its absence is confirmed.
- **Claim before create.** Under the lock, the run appends `claim <name>` to `D:\omb-memory-backup\claims.log` and flushes it, then creates the folder. When the folder is consumed (renamed to `versions\`, or deleted after a drill), it appends `release <name>`. `claims.log` holds only these names, never memory text or file names.
- **Ownership test (step 2 of every run, under the lock).** A child of `pending\` or `restore-tests\` is owned only if all of these hold:
  - it is a direct child of that folder;
  - its name matches that folder's regex;
  - `claims.log` has an open claim for it (a claim with no release);
  - it has no reparse point on itself, on any entry inside it, or on any ancestor up to `D:\omb-memory-backup\`.
- Owned folders are deleted. The delete checks for reparse points entry by entry and never follows a link. After the delete, the run appends `release <name>`.
- Any other child is left untouched. It is counted as `foreignPending=N` or `foreignDrill=N` in `runs.log` (count only) and is shown at He's check.
- `versions\<stamp>` names match neither regex, so published versions can never be reclaim candidates.

## 5. Required set and count guard (relative)

All rules are evaluated on the source capture record `S` (§4 step 6), never on staging or the manifest.

| # | Rule | Exit |
|---|---|---|
| 1 | Any of the 10 `MEMORY.md` files is absent | 3 |
| 2 | Any of the 10 `memory\` folders is absent | 3 |
| 3 | `team-memory.json` is absent, or decodes as UTF-8 but does not parse as JSON | 3 |
| 4 | The Notes class in `S` is empty (0 across all ten folders), on the first run and on every run | 3 |
| 5 | A previous published version exists, and `2 × total < previous total` or `2 × notes < previous notes` (integer arithmetic; exactly 50% passes, below 50% fails) | 3 |
| — | An I/O error opening or reading any required or candidate file, or a decode error (including in `team-memory.json`) | 8 (§13) |

- A workspace whose `memory\` folder exists but is empty is valid, provided rule 4 holds across all ten.
- **Loss against the previous inventory.** Paths in the previous manifest that are now absent are counted as `removedSincePrevious=N` (count only). A removal that stays within rule 5 publishes. A removed note is never put back from an older version.

## 6. Location, access and manifest

- **Root:** `D:\omb-memory-backup\`, outside the source data root and outside the git top level `D:\work\antigravity`.
- **Layout:**
  - `bin\WS3-Gates.ps1`, `bin\Backup-BotMemory.ps1`, `bin\Restore-Drill.ps1` (pinned copies, §7);
  - `versions\<stamp>\`, holding exactly `manifest.json` and `payload\`;
  - `pending\p-…\`, `restore-tests\d-…\` (§4.3);
  - `run.lock`, `runs.log`, `claims.log`.
- **Access list:** inheritance off. Full control only for the run account and the designated restore administrator. The default is the run account alone until Ryan names a restore administrator (OQ2).
- **Setup checks, recorded in the setup report:**
  - free space on D:, at least 500 MB;
  - BitLocker protection state of D: (Shell property, no elevation);
  - whether C: and D: share a physical disk (`Get-Partition`).
- **Manifest (`schema=2`):**
  - `createdUtc`;
  - `refresh` (true when published by §8's refresh rule);
  - `fileCount`;
  - `classCounts` (standing, notes, team) and `perWorkspace` `{id: {standing, notes}}`;
  - `gate` counts (one per class, total, errors, `deniedInScope`, `offAllowlist`, `unknownWorkspaces`);
  - `dirs`: the sorted directory set `D`;
  - `files`: an array of `{path, bytes, sha256, lastWriteUtc}`.

  Paths are relative to `$r`, use `/`, and are sorted ordinally. Every comparison normalises `\` to `/` first.

## 7. Schedule, task and script (unchanged except for the third pinned file)

- **Task:** `OpenMausBot-MemoryBackup` at task path `\`.
- **Triggers:** every 6 hours at fixed UTC 17:15, 23:15, 05:15 and 11:15 (Jakarta 00:15, 06:15, 12:15, 18:15). Each `StartBoundary` carries a `Z` suffix and is read back at setup.
- **Settings:** `-StartWhenAvailable`, `-MultipleInstances IgnoreNew`, `-ExecutionTimeLimit` 30 minutes.
- **Principal:** the current Windows user, `-LogonType Interactive`, `-RunLevel Limited`. No stored password, no S4U and no elevation.
- **Action:** `New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument '-NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1'`.
- **Execution policy, conditional.** If the effective policy is `RemoteSigned`, `Unrestricted` or `Bypass`, the action carries no flag. If it is `Restricted` or `AllSigned`, setup stops and reports (OQ3).
- **Registration:** `Register-ScheduledTask` without `-Force`. If a task with that name exists, setup stops.
- **Script pinning:** the reviewed sources are `artifacts\ws3-bot-memory-2026-12-02\backup\{WS3-Gates,Backup-BotMemory,Restore-Drill}.ps1`, written in the setup round. All three copies under `bin\` must have the approved SHA-256.
- **Setup verification:** read back the action, the four `StartBoundary` values, `StartWhenAvailable`, `MultipleInstances`, `RunLevel` and `NextRunTime`, plus `Get-FileHash` of all three `bin\` scripts.
- **Enablement order:** register disabled, run the first backup by hand, pass the §9 drill and the §10 fixtures, then enable.

## 8. Retention (one rule, enforced on every successful run; closes item 6)

> **Keep every verified version from the last 7 days. For older versions, keep only the newest verified version of each UTC day. Nothing older than 30 days survives a successful run.**

Ages are `now − createdUtc`, from a single UTC clock reading taken at step 1. The clock is injectable (`-NowUtc`) for fixtures only, and the script refuses that switch when the source root is the live data root.

- **Precise rule.** A version with age ≤ 7 days is kept. A version with 7 < age ≤ 30 days is kept only if it is the newest of its UTC day among the versions older than 7 days. A version older than 30 days is deleted.
- **Refresh before expiry.** If content is unchanged and the newest verified version is older than 29 days, step 8 sets `refresh`. The run then publishes a fresh version from the current capture through steps 9–12 (staging, reconcile, drill). Only after that does it prune. A current restore point therefore always exists before old ones go.
- **Before any deletion:** the version that will be newest after pruning passes restore Phase V (§9) in validate-only mode, which writes nothing. If it fails: no pruning, exit 9.
- **If the refresh or its drill fails:** no pruning. Every existing version stays byte-identical. `overdue=N` (versions older than 30 days) is logged, and the run exits with the failing step's code.
- **Prune mechanics:** only folders directly under `versions\` whose names match `^\d{8}T\d{6}Z\z`, that contain `manifest.json`, and that have no reparse point. Each deletion is appended to `runs.log` as a stamp only.
- **Worst case:** about 28 + 23 = 51 versions, about 56 MB at today's size.
- **Forget requests:** older versions still hold material a bot was later told to forget. The owner reviews which versions are affected and authorises what to do with them.

## 9. Restore (drill and manual); content verified before any write (closes item 5)

`bin\Restore-Drill.ps1 -Version <path> [-ValidateOnly]` is used before every publish (§4 step 11), before pruning (§8, `-ValidateOnly`), as a standalone drill and as the required precondition of a manual restore.

**Phase V: validate, all in memory, before anything is written.** Each check adds to a counter.
- V1 `manifest.json` is a regular file. It is not a directory, its only stream is `:$DATA`, and there is no reparse point on it, on the version folder or on any ancestor up to `D:\omb-memory-backup\`. Read it once, decode strict UTF-8 and parse it.
- V2 Run §3 on the manifest bytes.
- V3 `schema` = 2 and `fileCount` = the size of `files`. Every `path` is unique (`OrdinalIgnoreCase`), matches `$allowedFile`, does not hit `$deny`, and passes the §2 structural rejects. Every `dirs` entry matches `$allowedDir`, does not hit `$deny`, and the ten required `memory` folders are listed.
- V4 An independent `-LiteralPath` walk of `payload\` gives the same file set as `files` and the same directory set as `dirs`.
- V5 Read each payload file once into memory. It must be a regular file with `:$DATA` only and no reparse point. Its length and SHA-256 must equal the manifest's.
- V6 Run §3 on every payload buffer from V5 and on every path in `files` and `dirs`.
- V7 Recompute `classCounts` and `perWorkspace` from the paths and compare them with the manifest. Apply §5 rules 1–4, with the team file parsed from its V5 buffer.

Any non-zero counter means **exit 9, and no target folder is created.** With `-ValidateOnly`, the script stops here.

**Phase C: copy.**
- Claim and create the target (§4.3 for drills) only after confirming it does not exist.
- Create every `dirs` entry, then write the **V5 buffers**. Nothing is re-read from the version.
- Default stream only. A drill target is always outside live memory.

**Phase W: independent check of the result (kept from r1).**
- Walk the target with `-LiteralPath`.
- Report `files`, `dirs`, `verifiedHashes`, `missingOrMismatch`, `unlisted`, `excludedPaths`, `offAllowlist`, `altStreams`, `reparse`, `contentHits` and `contentErrors`, with §3 re-run on the restored bytes.
- **Pass:** `files` = `verifiedHashes` = `fileCount` > 0, the walked directory set equals `dirs`, and every other count is 0. Otherwise exit 9.

The script prints counts only.

**Manual restore** into the data root is outside this design's automation. It needs all of the following:
- Ryan's explicit go each time;
- the app stopped;
- a review of the forget requests made after the version's `createdUtc`;
- **a Phase V pass (exit 0, content gate included) on that version in the same session, copying only the V5 buffers.**

A version that fails V2 or V6 cannot meet this precondition.

## 10. Setup-round fixtures (synthetic trees only, never live memory)

Each failing case must leave every published version byte-identical. This is checked by the **tree hash**: the SHA-256 of the sorted `path|sha256` list of all files under `versions\`, taken before and after. "New entries" means children created under `pending\` or `restore-tests\`, or files created in a restore target. Each result is reported as `(exit, published)`.

| # | Fixture | Expected | Item |
|---|---|---|---|
| F1 | First run, Notes empty in the source | (3,0) | 4 |
| F2 | `team-memory.json` absent | (3,0) | 8 |
| F3 | `team-memory.json` valid UTF-8, not JSON | (3,0) | 8 |
| F4 | One `MEMORY.md` absent | (3,0) | — |
| F5 | Total below 50% of the previous version | (3,0) | — |
| F6 | Extra unlisted GUID folder, changed content | (6,1), `unknownWorkspaces=1`, folder never opened | 8 |
| F7 | Root: `config.json`, `config.json.bak.1`, `.env`, `.env.local`, `hook-tokens\x`, `providers\x`, `sessions.json`, `x.db`, `x.db-wal`, `x.db-shm`, `x.db-journal`, `x.db3`, `checkpoints\x`, `x.pem`, `id_ed25519`, `memory-journal\x` | 0 read, 0 staged | 1 |
| F8 | Under an allowed `memory\`: the F7 names with `.md` appended, plus `x.db-journal.md`, `x.db3.md` at the top level, `sub\x.db-journal.md`, `sub\x.db3.md`, `a.db\n.md`; control `normal.md`, `sub\normal.md` | 0 excluded read, 0 excluded staged, controls published, exit 6 with `deniedInScope` ≥ 1 | 1 |
| F9 | One synthetic positive per class K1–K6 and S1–S5, in a note body, built at run time | exit 2, matching class ≥ 1, 0 new entries | 3 |
| F10 | The 10 original P2 prose lines (Role 2 review, probe P2) | gate total 0 over all 11 classes | 3 |
| F11 | A file rewritten throughout the capture | (5,0) | — |
| F12 | A file added during the capture | retry, next attempt publishes | — |
| F13 | No change, newest version 1 day old | (0,0), retention ran | 6 |
| F14–F18 | Drill: payload altered, deleted, extra `.env`, case-duplicate path, junction `payload\` subfolder | exit 9; F17–F18 in Phase V with no target | — |
| F19 | Second instance while one runs | exit 4 | — |
| F20 | `-DryRun` deny-hit count over live candidate names (names only) | reported; any hit is reviewed before enablement | 1 |
| F21 | Note named with a synthetic K2 shape, clean body | (2,0), 0 new entries under `pending\` | 2 |
| F22 | `-DryRun` on a fixture tree | counts printed; the child list of `D:\omb-memory-backup\` is unchanged | 2 |
| F23 | Note body with a synthetic no-digit bearer value of 30 characters | (2,0), class S4 ≥ 1, K4 = 0 | 3 |
| F24 | Function test of `Test-PublishSet`: `S` has one top-level and one deep note; the manifest and staging both omit the deep note | mismatch; end-to-end with the same fault injected into staging: (9,0) | 4 |
| F25 | Good control: one workspace has notes, nine have empty `memory\` folders | (0,1); staged and restored `dirs` include all 10 `memory` folders | 4 |
| F26 | Previous notes 10, current 5, and separately current 4 | (0,1) and (3,0) | 4 |
| F27 | Version whose payload body holds a synthetic positive, with length and hash equal to the manifest | Phase V exit 9, 0 target entries; manual-restore precondition not met; clean control exit 0 | 5 |
| F28 | `manifest.json` replaced by a directory, and separately by a junction | Phase V exit 9, no target | 5 |
| F29 | Retention, clock fixed at `T`: versions aged 7 d, 8 d − 1 h and 8 d (same UTC day), 30 d, 31 d | after the run: 7 d kept, the 8 d pair keeps only its newer version, 30 d kept, 31 d deleted | 6 |
| F30 | Content unchanged for 31 days, two versions on the same UTC day 31 days ago | refresh published and drilled, (0,1), versions older than 30 days = 0 | 6 |
| F31 | As F30, but the refresh drill is forced to fail | exit 9, no pruning, tree hash unchanged, `overdue=2` logged | 6 |
| F32 | Process killed after the staging folder is created | next run: that `p-` folder removed; `pending\foo` and an unclaimed `p-…`-shaped folder untouched; `foreignPending=2`; tree hash unchanged | 7 |
| F33 | Process killed after the drill folder is created | next run: that `d-` folder removed; `restore-tests\bar` untouched; `foreignDrill=1`; tree hash unchanged | 7 |
| F34 | A note with invalid UTF-8 | (8,0) | 8 |
| F35 | Unchanged content plus an extra GUID folder | (6,0) | 8 |
| F36 | `Select-String -SimpleMatch '$deny ='` over the three `bin\` scripts | exactly 1 hit, in `WS3-Gates.ps1` | 1 |

## 11. Uninstall and rollback

1. `Disable-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup'`. Wait until its state is not `Running` and `run.lock` opens exclusively.
2. `Unregister-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup' -Confirm:$false`.
3. Verify that `Get-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup' -ErrorAction SilentlyContinue` returns nothing.
4. Inventory before deleting anything: `bin\` (with the three hashes), `pending\`, `restore-tests\`, `run.lock`, `runs.log`, `claims.log`, `versions\` (names and count) and the access-list entries the setup granted.
5. Delete `bin\`, `pending\`, `restore-tests\`, `run.lock`, `runs.log` and `claims.log`. Each path must be proven to be under `D:\omb-memory-backup\`, with no reparse point on itself or its ancestors.
6. `versions\` is deleted only on Ryan's explicit go.
7. Verify with `Get-ChildItem -LiteralPath 'D:\omb-memory-backup' -Force`. The result is either an absent root (after authorised full removal) or exactly `versions\` with the inventoried names.

Setup and rollback never change the source data, bot settings or app automations.

## 12. Off-machine copy: needs confirmation (Ryan)

Unchanged from r1. Nothing is chosen.

| Option | Needs from Ryan | Trade-off |
|---|---|---|
| (a) Encrypted removable drive (BitLocker To Go), weekly, hash re-checked on another controlled computer | Media, handler, a separately kept recovery key | No third party. Manual, so it can lapse. |
| (b) Private GitHub repository on Ryan's account | Repository, approval to store memory text with a third party, a push credential | Automatic. The text sits with a third party. |
| (c) Google Drive folder on Ryan's account | Account and approval | The upload depends on the app it protects. |

Whichever is chosen copies only a verified local version, through the same gates, and keeps 8 weekly versions off-machine.

## 13. Exit codes and publication record (closes item 8)

Exit code and publication are **independent fields**. Every run records `published` ∈ {0, 1}, the number of versions this run renamed into `versions\`.

| Code | Meaning | `published` |
|---:|---|---|
| 0 | OK, no coverage gap | 0 (unchanged) or 1 (changed or refresh) |
| 1 | Setup or unexpected script error | 0 |
| 2 | Content gate hit (pre-write, staging recheck or drill) | 0 |
| 3 | Required set: absent file or folder, `team-memory.json` not JSON, Notes = 0, count guard | 0 |
| 4 | Run lock held | 0 |
| 5 | Source unstable after 3 attempts | 0 |
| 6 | No failure, with coverage gaps (`unknownWorkspaces`, `deniedInScope`, `offAllowlist`) | 0 (unchanged) or 1 (changed or refresh) |
| 8 | I/O read error, strict-UTF-8 decode error (any file, team file included), regex timeout, structural reject | 0 |
| 9 | Reconcile (§4 step 10), drill, Phase V, or the pre-prune validation failed | 0 |

- Precedence: the first failing step in §4 order sets the code. 6 applies only when no step failed.
- `runs.log`, one line per run, with these fields only: UTC time, exit, `published`, `refresh`, class counts, gate counts, `removedSincePrevious`, `overdue`, `foreignPending`, `foreignDrill`, pruned count, attempts and version stamp. No names or text.
- **Default reader:** He reads the last `runs.log` line and `LastTaskResult` at the first project check of each day. Any non-zero code, `overdue` > 0, `foreign*` > 0, or no successful run in 24 hours is reported to Ryan (OQ4).

## 14. Enablement and verification boundary

- The setup round starts only after Role 1 and Role 2 both say `APPROVED` on this file's SHA-256 in the same round, and He and the user have cleared it.
- Setup order: write the three scripts in `artifacts\` → review → install the pinned copies → register the task disabled → `-DryRun` counts → first manual run → §9 drill → §10 fixtures → enable.

**What this design round verified (2026-12-03, in memory, synthetic inputs only).** Script: `converged\r2-string-checks.ps1`. Its SHA-256 is reported in the round receipt. It reads only r1 `design.md` line 69, to prove the r1 deny literal is byte-exact (result `True`). It opens nothing under the data root and writes nothing.

| Check | r1 | r2 |
|---|---|---|
| Item 1: database-shaped candidates surviving allow + deny, at root (4) / note name (3) / subfolder (3) | 0 / 3 / 2 | 0 / 0 / 0 |
| Item 1: plain controls passing (4) | 4 | 4 |
| Item 1: 14 named exclusions rejected at root / under `memory\` | — | 14 / 14 |
| Item 2: K2-shaped file name, path rule → body hits → manifest hit | — | 1 → 0 → 1 (path itself: 2 class hits) |
| Item 3: no-digit long bearer, S4 / converged K1–K6 / r2 set | 1 / 0 / — | detected |
| Item 3: synthetic positive per class, detected by its own class | — | 11 of 11 |
| Item 3: 10 harmless prose lines of my own (a proxy, **not** the P2 originals) | — | 0 of 10 |
| Item 4: threshold, previous 10 → current 5 / 4 | — | pass / fail |
| Item 6: deletions for ages 7 d, 8 d − 1 h, 8 d, 30 d, 31 d (fixed clock) | — | 0, 1, 0, 0, 1 |
| Item 6: unchanged for 31 days, versions older than 30 days remaining | 2 (no prune on unchanged) | 0 (refresh, then prune; 1 kept) |
| Item 7: name regexes on own `p-`, own `d-`, GUID, version stamp, `foo`, uppercase hex | — | `p-` regex matches only the first; `d-` regex only the second |
| Item 8: results for team-not-JSON, decode error, unchanged + gap, changed + gap | — | (3,0) (8,0) (6,0) (6,1) |

**Not verified in this round** (no implementation exists; all of these belong to the setup round):
- every §10 fixture end-to-end, including F24's fault injection, F27–F28 Phase V, F29–F31 retention through the script, and F32–F33 interruption;
- F10 against the **original** P2 prose lines (r2 adds S1–S5, which Role 2's P2 probe measured at 0 of 10, but the combined set was not rerun on those lines);
- F20: the live deny-hit count under r2's broader `\.db`. No data-root name was read this round. r1's count was 0 of 42 at 01:06 Jakarta;
- file identity through P/Invoke, ACLs, BitLocker and disk checks, task read-back.

This round created nothing under `D:\`, registered no task, and opened no memory or journal content.

## Open questions (default applies until answered)

- **OQ1** Off-machine option (§12). Default: none, local only.
- **OQ2** Restore administrator identity (§6). Default: the run account only.
- **OQ3** Execution policy `Restricted` or `AllSigned` (§7). Default: stop at setup and report.
- **OQ4** Who reads failures (§13). Default: He's daily first check.

---

## 15. Closure of Role 1's round 3 items (review `1C3BF8E0…8069`)

| Item | r1 location (Role 1) | Closed in r2 | Mechanical acceptance |
|---|---|---|---|
| 1 Full `*.db*` exclusion, reused everywhere | :59, :69–72, :278–279, :356 | §1 out-of-scope list; §2 `$deny` (`\.db`) and the single-definition rule; §9 V3/V6; §10 F7, F8, F20, F36 | In memory: 0/0/0 database-shaped candidates at root / note / subfolder, 4/4 controls, 14/14 named. Setup: F7–F8 give 0 excluded read and 0 staged with controls published; F36 shows exactly one `$deny =`. |
| 2 Scan names and manifest before staging | :63, :81, :122–137 | §3 inputs 1–3; §4 step 7 (pre-write gate, nothing under `pending\`), step 9 (writes the checked bytes, then rechecks); `-DryRun` for C6 | In memory: path rule 1, body 0, manifest 1. Setup: F21 (2,0) with 0 new entries; F22 dry run leaves the root's child list unchanged. |
| 3 Restore original S4 coverage | :89–112, :280–281, :361, :378 | §3: S1–S5 verbatim beside K1–K6 (strict superset) | In memory: the no-digit bearer hits S4 (1), was 0 under r1; 11 of 11 per-class positives. Setup: F9, F23, F10 (original P2 lines → 0). |
| 4 Source capture record is the publish baseline | :120–137, :150–161, :238–256 | §4 steps 3–6 (`S`, `D`), step 10 `Test-PublishSet`, step 11 drill vs `S`; §5 evaluated on `S`, integer 50% rule; §6 `dirs`, `perWorkspace` | In memory: 10 → 5 passes, 10 → 4 fails. Setup: F1 (3,0); F24 mismatch and (9,0); F25 (0,1) with all 10 folders; F26 (0,1)/(3,0). |
| 5 Content verified before restore writes | :236–256, :260–264 | §9 V1 (manifest is a regular file), V2 and V6 (gate before writing), V7 (recomputed counts); Phase C copies the V5 buffers; Phase W kept; manual-restore precondition | Setup: F27 Phase V exit 9, 0 target entries, precondition not met, clean control 0; F28 exit 9. |
| 6 Retention on every successful run | :135–139, :220–232, :284, :382 | §4 step 8 `refresh`, step 13; §8 precise rule, refresh before expiry, pre-prune Phase V, failure keeps everything and logs `overdue` | In memory: ages 7/8−1h/8/30/31 d give deletions 0,1,0,0,1; unchanged 31 d leaves 0 over 30 d (r1: 2). Setup: F13, F29, F30, F31. |
| 7 One naming and reclaim rule | :136–146, :166–172, :249–251, :295–301 | §4.3 (names, regexes, claim/release in `claims.log`, ownership test, foreign counts); §6 layout; §11 inventory | In memory: each regex matches only its own name shape (6 samples). Setup: F32, F33 with tree hash unchanged and foreign folders untouched. |
| 8 Exit codes and publication record | :83–87, :135, :150–155, :274, :321–332 | §3 (team not JSON → 3, decode → 8); §4 step 4.4; §5 table; §13 `published` as its own field, precedence rule | In memory: (3,0) (8,0) (6,0) (6,1). Setup: F3, F34, F35, F6. |

Earlier closures (R1-1…R1-6, R2-1…R2-7, C1–C18, S1–S5 self-findings) carry over from r1 §"Resolution table" without change, except where the rows above supersede them: C5's deny literal, C6's class set, C10's retention enforcement and C17's exit table.
