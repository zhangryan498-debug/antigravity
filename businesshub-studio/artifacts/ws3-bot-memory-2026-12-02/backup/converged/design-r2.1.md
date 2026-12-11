# WS3 · Bot memory backup · Converged design r2.1 (for both Builders' signature)

**Local only.** No off-machine copy exists or is configured. He has queued that question for Ryan (§12).

- Written by Framework Builder & Reviewer (Role 2), 2026-12-03, Jakarta time. Track A, design convergence round 3. r2.1 is r2 with the five Project Owner decisions from He (H-1 to H-5, 2026-12-03, Ryan resting) folded in. r2 itself was never signed and is replaced by this file for signature.
- Inputs (read-only, unchanged by this round):

| Input | SHA-256 |
|---|---|
| `converged\design-r2.md` (r2, bytes preserved) | `5D2A66DF5A57E940B7CE5DC56698C3F27D06DC5884F709A7BD798FCE5BF31BDD` |
| `converged\design.md` (r1, the reviewed revision, bytes preserved) | `B6B4CA4F27E71D9F9EA75CE412165E6AC10F8F7F01B4C709713BD636A67D22E5` |
| `review-role1-on-converged-r1.md` (Role 1 verdict, items 1–8) | `1C3BF8E0A72440B7F1A10577FA4B2822FA221E4EC4AFE270D09D66DA36268069` |
| `role1\design.md` (Role 1 r1) | `6F95E624F9003F106AD031877FF280411A357A53EFB1CF47D5AE3DEB1211390E` |
| `role2\design.md` (Role 2 r1, source of S1–S5 at lines 76–80) | `D7F7C7DCE650F8AE4B30ED3148FC329C193243EE6ACBC1F2438C71AA348B6C36` |

- **Changes in r2.1, all from He's decisions (§16 maps each one):**
  - H-1: one daily run at 03:00 Jakarta time, plus a manual run. This replaces the 6-hourly triggers (§7).
  - H-2: the source capture works per file. Each file gets 3 attempts, then it is skipped and logged by name. The whole-run restart and exit 5 are retired (§4, §5, §13).
  - H-3: the existing memory-only scope and fail-closed gate stand. The strict scope reading is open as OQ5.
  - H-4: unchanged (local only, restore into a scratch folder with per-file hash checks).
  - H-5: nothing is registered before both signatures. Install is the next slice (§14).
- Kept from r2 unchanged: §2 path gates, §3 class table, §4.3 reclaim, §8 retention rule, §9 restore phases (schema 3 aside), and the §15 closures, except where §16 names a supersession.
- Nothing in this file is installed, registered, copied or run. Both Builders must say `APPROVED` on this exact revision (same SHA-256), and He must clear it, before the install slice (§14).

---

## 1. Scope: what is backed up

The payload contains exactly three classes of file, all under the OpenMausBot data root `$r` (`%USERPROFILE%\.openmausbot`):

| Class | Relative path (manifest form, `/` separator) |
|---|---|
| Standing memory | `workspaces/<id>/MEMORY.md`, one per pinned ID |
| Notes | `workspaces/<id>/memory/**/*.md`: every `.md` at every depth under `memory/`, including its top level, `memory/log/` and `memory/threads/` |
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

**The file count is live and growing. No fixed number is a quota.** Latest observation (r2.1, 2026-12-03 about 01:58 Jakarta, names and counts only, no file opened): 10 standing + 33 notes (3 top-level, 26 under `memory/log/`, 4 under `memory/threads/` in 2 workspaces, 0 non-`.md`) + 1 team file = 44 files. First-level folders under `memory\`: `log` (10 workspaces), `threads` (2). Every guard in §5 is relative to the previous published manifest.

**H-3 reading.** He's decision 3 limits contents to memory files ("each bot's MEMORY.md, memory/*.md and memory/log/") and bans config, keys, tokens, `.env` and credential files. This design keeps r2's scope above. Every file in it is a memory file, and every banned class is already excluded below. Two classes sit outside a strict reading of the parenthesis: `memory/threads/**/*.md` (4 files today, per-conversation notes) and `team-memory.json` (team notes). Both stay **in** by default, because Ryan confirmed that memory has no backup elsewhere. He confirms or narrows this in OQ5. Narrowing is a one-line change to `$allowedFile`, and the strict-form regex was checked in memory in this round (§14).

**Out of scope, never read by the backup:**
- `memory-journal\`: restoring from the change journal could bring back material a bot was told to forget. A separate journal copy needs Ryan's decision and is not part of this design.
- `SOUL.md` mirrors: the app's bot record is the source of truth.
- `config.json` and every backup of it, `.env*`, `hook-tokens\`, `providers\`, `sessions.json`, **every name matching `*.db*` in any path segment**, `checkpoints\`, key and key-container files, `bots.json`, `history.ndjson`, `skills\`, `memory-upkeep.json`, `section-contexts.json`, and every other path in the data root.

## 2. Path gates (allow, deny, structure)

Unchanged from r2.

A path is a candidate only if it matches the allow rule and does not match the deny rule. Both rules run on the relative path **before** the file is opened and before anything is created under the backup root. The same rules run again on the manifest before staging (§4 step 7), on the staged set (§4 step 10) and in restore Phase V (§9).

**Single definition (closes item 1, reuse part).** `$ids`, `$allowedFile`, `$allowedDir`, `$deny` and the §3 class table are defined once, in `bin\WS3-Gates.ps1`, which `Backup-BotMemory.ps1` and `Restore-Drill.ps1` both dot-source. All three files are hash-pinned (§7). Neither of the other two scripts contains its own `$deny =` assignment.

```powershell
$bot = '(?:' + ($ids -join '|') + ')'
$allowedFile = '^(?:team-memory\.json|workspaces/' + $bot + '/(?:MEMORY\.md|memory/(?:[^/]+/)*[^/]+\.md))\z'
$allowedDir  = '^(?:workspaces|workspaces/' + $bot + '(?:/memory(?:/[^/]+)*)?)\z'
$deny = '(?i)(?:^|/)(?:\.|checkpoints(?:/|$)|skills(?:/|$)|providers(?:/|$)|hook-tokens(?:/|$)|memory-journal(?:/|$)|config\.json|bots\.json|sessions\.json|SOUL\.md|id_(?:rsa|dsa|ecdsa|ed25519))|credential|token|secret|passw(?:or)?d|passwd|passphrase|(?:api|private|access)[-_ ]?key|\.(?:env|pem|key|pfx|p12|kdbx|jks)(?:[./]|$)|\.db|[\\:\x00-\x1f]|[ .](?:/|$)'
```

- **Change from r1 (item 1):** r1's `\.(?:…|db|db-wal|db-shm)(?:[./]|$)` is split. The key-file suffixes keep their terminator. The database part becomes a bare `\.db`, case-insensitive. Because `.` never crosses `/`, `\.db` matches exactly when some path segment matches the glob `*.db*`. That covers rollback journals (`*.db-journal`), versioned names (`*.db3`, `*.db2`, `*.db.1`), every r1 name, and a `.md` appended to any of them, at the root, in a note name and in a folder name.
- **Structural rejects at every level** (file and each ancestor up to `$r`): reparse points, alternate data stream names, absolute paths, `..` segments, a trailing dot or space, control characters, `\` or `:` inside a segment, and duplicate relative paths compared with `OrdinalIgnoreCase`. A structural reject stops the run with exit 8 and nothing is published. (This is a tamper signal, not a source change, so H-2's per-file skip does not apply.)
- **Unlisted workspace ID.** A folder under `workspaces\` that is not in `$ids` is never entered. The run logs `unknownWorkspaces=N` (count only) and ends with exit 6 if no failure occurs (§13).
- **Denied path inside an allowed folder.** A file or folder under an allowed `memory\` folder that hits `$deny` is never opened or entered. The run logs `deniedInScope=N` and ends with exit 6.
- **Non-`.md` files under `memory\`** are never opened, are logged as `offAllowlist=N` and cause exit 6.
- Expected result for every excluded class: **0 excluded files read, 0 staged.**

## 3. Content gate

**Inputs (closes item 2 and the input side of item 5).** The gate scans three kinds of input, all **in memory, before any write**:
1. every captured payload buffer (and, for `team-memory.json`, every decoded key, value and `key=value` pair);
2. every relative path string that will be written, staged, restored or logged in `skips.log` (§13);
3. the exact manifest bytes that will be written.

It runs again, as a defence-in-depth recheck, on the staged files after writing (§4 step 9), and on the restored copy in every drill (§9 Phase W).

- **Fail closed (H-3).** Any hit in any input, from any file, ends the whole run with exit 2 and publishes nothing. H-2's per-file skip never applies to a gate hit. A file with a secret-shaped match is never "skipped and carried on".
- Decoding: strict UTF-8 (BOM allowed). Invalid bytes, NUL or an unsupported encoding make that file **undecodable**. Under H-2 it is skipped with reason `decode` (§4 step 4). It is never written, because it cannot be scanned.
- `team-memory.json` that decodes but does not parse as JSON is skipped with reason `json` (§4 step 4).
- Match timeout: 2 seconds per input and class, through `[regex]::Matches($text, $pattern, [Text.RegularExpressions.RegexOptions]::None, [TimeSpan]::FromSeconds(2)).Count`. A timeout is exit 8, because an input that cannot be certified is treated as a possible hit.
- Output: one count per class, a total and an error count. No match, line, line number, file name next to a hit, or exception text is ever written anywhere.
- A blocked run is never auto-redacted. Fixing memory goes through the owning bot via He.

**Class table (closes item 3).** Unchanged from r2. r1's converged K1–K6 stay as written. Role 2 r1's S1–S5 (`role2\design.md` lines 76–80) are added **verbatim** as their own classes. The set is therefore a strict superset of both K1–K6 and S1–S5: no coverage of the original S4 (a long bearer value with no digit) or of any other S class can be lost through the K4/K6 tightening. Role 1's untightened lines 86/88 stay out, because they flag harmless prose.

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

**Safe-read contract (H-2).** The backup takes no lock on any file under `$r` and never writes there:
- every source open is `FileMode.Open`, `FileAccess.Read`, `FileShare.ReadWrite -bor FileShare.Delete`;
- no `LockFile`, `LockFileEx`, `FileStream.Lock`, `FileShare.None` or `FileShare.Read` is ever used on a source path (the only `FileShare.None` in the scripts is `run.lock`, §4 step 1);
- nothing under `$r` is created, renamed, deleted, or has its attributes, timestamps or access list changed;
- every write-capable open goes through one helper, `Open-BackupWrite`, which refuses any path that is not under `D:\omb-memory-backup\` after full-path resolution.

1. **Exclusive run lock.** Open `D:\omb-memory-backup\run.lock` with `FileMode.OpenOrCreate`, `FileAccess.ReadWrite`, `FileShare.None`, and hold it for the whole run. If that fails: exit 4. The task also uses `MultipleInstances IgnoreNew`. A manual run (§7) takes the same lock.
2. **Reclaim interrupted copies** (§4.3), under the lock.
3. **Enumerate (pass A).** `-LiteralPath` and an explicit queue walk only, per pinned workspace, plus `team-memory.json`. A wildcard path combined with `-Recurse` is banned. Apply §2 to every file and directory. Record the directory set `D` (every walked directory under the ten `memory\` roots that passes §2, empty ones included).
4. **Capture each file into the in-memory staging buffer, with per-file retry (H-2).** For each candidate in ordinal path order, up to **3 attempts**:
   1. Open with the safe-read contract above.
   2. Record the file identity (volume serial + file index from `GetFileInformationByHandle` on the open handle), the length and `LastWriteTimeUtc`.
   3. Read all bytes into the staging buffer, compute SHA-256 and close the handle.
   4. **Re-read the source:** reopen, then re-check identity, length, `LastWriteTimeUtc` and a second SHA-256 of a fresh full read.
   5. The attempt succeeds only if every value in 4.4 equals 4.2–4.3. Otherwise, and on any I/O error in 4.1–4.4 (for example a sharing violation or the file being replaced), wait 1 s and start the next attempt.

   After the third failed attempt, the file is **skipped for this run** with reason `changed` (values differed) or `io` (I/O error). It joins the skip list `K`. The run continues. A file that is stable but fails strict UTF-8 decoding is skipped with reason `decode`. A `team-memory.json` that decodes but does not parse as JSON is skipped with reason `json`. Neither reason is retried, because the bytes will not change between attempts. A file that no longer exists at its first open is not a skip. It is counted as `removedDuringRun` and leaves the candidate set.

   The result is the **source capture record** `S`: per file `{class, workspace, path, bytes, sha256, lastWriteUtc}` plus the buffers, the skip list `K` (`{path, reason}`), and `D`.

   **Why the buffer comes first and the folder second.** H-2 asks for each file to be copied to staging, hashed, and compared with a re-read of the source. The in-memory buffer is that staging copy. The buffer is written to `pending\` only in step 9, after the step 7 gate has passed. This keeps r2's stricter rule (Role 1 item 2) that nothing reaches disk before the content gate.
5. **Set-level recheck (pass B).** Re-enumerate as in step 3.
   - A path that is new since pass A is captured under step 4's rules.
   - A path that has gone is dropped from `S` and counted in `removedDuringRun`.
   - For each file in `S`, identity, length and `LastWriteTimeUtc` are compared again, plus a third SHA-256 from a fresh read. If any value changed, the file is captured again with whatever remains of its 3-attempt budget, and is otherwise skipped with reason `changed`.
   - The pass repeats at most 3 times in total. After the third pass, any path still unsettled is skipped.
   - **No path through this step fails the whole run.** r2's whole-set restart and exit 5 are retired.
6. **Carry forward and required set** (§5), computed **from `S`, `K` and the newest verified version only**.
   - **Carry forward.** For each path in `K` that the newest verified version holds, read that version's payload bytes once. The length and SHA-256 must equal that version's manifest entry, and the bytes must pass §3. If so, add them to `S` as a **carried** entry with `carriedFrom = <stamp>`. If not, the path stays skipped without a carry, `carried=false`. Carried bytes come from a version that passed its own drill, so each new version is still a complete restore point.
   - Then apply §5. Exit 3 on failure.
7. **Pre-write gate (item 2).** Serialise the manifest (§6) to its final bytes `M` in memory: UTF-8, no BOM, LF. Run §3 on every payload buffer (carried ones included), on every relative path in `S`, `K` and `D`, and on `M`. Any hit is exit 2. Any error or timeout is exit 8. **Nothing exists under `pending\` yet.** `-DryRun` stops here, prints counts only, and creates nothing. The install slice uses this mode for the read-only live count.
8. **Decide what to publish.**
   - `changed` = the sorted `(path, sha256)` set of `S`, or `D`, or the skip list `K`, differs from the newest verified version.
   - `refresh` = not `changed`, and the newest verified version is older than 29 days (§8).
   - Neither: `published=0`, go to step 13.
9. **Stage.** Claim and create `pending\p-<stamp>-<hex16>\` (§4.3), then `payload\`. Create every directory in `D` under `payload\`, then write each buffer from `S` and `M`. These are the same bytes that step 7 checked; nothing is read from the source again. Re-read every staged file and `manifest.json`, compare each SHA-256 with `S` and with the SHA-256 of `M`, and rerun §3 on the re-read bytes.
10. **Reconcile against the source (closes item 4).** `Test-PublishSet -Source S -Manifest M -Staged <pending>` compares three sets: `S` (and `D`), the parsed manifest, and an **independent `-LiteralPath` walk** of the staged `payload\`. For each workspace and each class, the relative paths, lengths and SHA-256 values must be identical, and the directory set must be identical, including all ten required `memory` folders and the empty ones. The manifest's `skipped` list must equal `K`, and no skipped path without a carry may appear in staging. The manifest and staging agreeing with each other is not enough. On any difference: exit 9, nothing published.
11. **Pre-publish drill.** Run §9 (Phase V, C and W) from `pending\…` into `restore-tests\d-<stamp>-<hex16>\data\`, a scratch folder outside the data root. In addition, compare the restored file set and directory set with `S` and `D` exactly as in step 10, with a **per-file SHA-256 comparison** (H-4). On any difference: exit 9. On success, delete the drill folder and append its release line (§4.3).
12. **Publish.** Rename `pending\p-…\` to `versions\<stamp>\` on the same volume in one operation. If the name exists, the run fails and nothing is replaced. Append the release line. Set `published=1`. `<stamp>` is `yyyyMMddTHHmmssZ`, formatted with the invariant culture.
13. **Retention** (§8), after **every** run that reached this step: changed, refresh or unchanged.
14. **Log** one line to `runs.log`, plus one `skips.log` line per entry in `K` (§13), and release the lock.

**Why the reads do not block.** Holding `FileShare.Read` would deny the app's writes and its replace-by-rename. Steps 4–5 keep Role 1's goals (stable identities, a stable path set, at most 3 attempts) without locking the app out. Under H-2 they work per file, so one busy file can no longer stop the whole backup.

**Residual.** Consistency is verified per file and as a set across the capture window. Application-level transactions spanning several notes remain unverified. A version that holds carried entries mixes capture times. The manifest says which entries and which source versions they came from.

### 4.3 Interrupted copies: one naming and reclaim rule (closes item 7)

Unchanged from r2.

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

All rules are evaluated on the source capture record `S` and the skip list `K` (§4 step 6), never on staging or the manifest. A **skipped file is present, not absent**: it exists at the source and could not be captured consistently in this run.

| # | Rule | Exit |
|---|---|---|
| 1 | Any of the 10 `MEMORY.md` files is absent from the enumeration (not merely skipped) | 3 |
| 2 | Any of the 10 `memory\` folders is absent | 3 |
| 3 | `team-memory.json` is absent from the enumeration (a parse failure is a skip with reason `json`, §4 step 4) | 3 |
| 4 | The Notes class in `S` ∪ `K` is empty (0 across all ten folders), on the first run and on every run | 3 |
| 5 | A previous published version exists, and `2 × total < previous total` or `2 × notes < previous notes`, where `total` and `notes` count `S` ∪ `K` (integer arithmetic; exactly 50% passes, below 50% fails) | 3 |
| 6 | **Nothing captured:** `S` holds no freshly captured file (all skipped or carried) | 3 |
| — | A structural reject or a regex timeout | 8 (§13) |

- Rule 6 is the only case where skips can stop a run. It fires only when every file failed, which is not "one file" in H-2's sense. Without it, a run that captured nothing could publish an all-carried copy and look healthy.
- A workspace whose `memory\` folder exists but is empty is valid, provided rule 4 holds across all ten.
- **Loss against the previous inventory.** Paths in the previous manifest that are absent from `S` ∪ `K` are counted as `removedSincePrevious=N` (count only). A removal that stays within rule 5 publishes. A removed note is never put back from an older version. Carry-forward (§4 step 6) applies only to paths that still exist at the source and were skipped.

## 6. Location, access and manifest

- **Root:** `D:\omb-memory-backup\`, on this machine, outside the source data root and outside the git top level `D:\work\antigravity` (H-4: local only).
- **Layout:**
  - `bin\WS3-Gates.ps1`, `bin\Backup-BotMemory.ps1`, `bin\Restore-Drill.ps1` (pinned copies, §7);
  - `versions\<stamp>\`, holding exactly `manifest.json` and `payload\`;
  - `pending\p-…\`, `restore-tests\d-…\` (§4.3);
  - `run.lock`, `runs.log`, `skips.log`, `claims.log`.
- **Access list:** inheritance off. Full control only for the run account and the designated restore administrator. The default is the run account alone until Ryan names a restore administrator (OQ2).
- **Install-slice checks, recorded in the install report:**
  - free space on D:, at least 500 MB;
  - BitLocker protection state of D: (Shell property, no elevation);
  - whether C: and D: share a physical disk (`Get-Partition`).
- **Manifest (`schema=3`; r2 was 2):**
  - `createdUtc`;
  - `trigger` (`scheduled` or `manual`);
  - `refresh` (true when published by §8's refresh rule);
  - `fileCount` (entries in `files`, carried ones included);
  - `classCounts` (standing, notes, team) and `perWorkspace` `{id: {standing, notes}}`;
  - `gate` counts (one per class, total, errors, `deniedInScope`, `offAllowlist`, `unknownWorkspaces`);
  - `dirs`: the sorted directory set `D`;
  - `files`: an array of `{path, bytes, sha256, lastWriteUtc}`, with `carriedFrom: <stamp>` on carried entries only;
  - `skipped`: an array of `{path, reason, carried}`, where `reason` ∈ {`changed`, `io`, `decode`, `json`}. It is empty when nothing was skipped.

  Paths are relative to `$r`, use `/`, and are sorted ordinally. Every comparison normalises `\` to `/` first. Every path in `skipped` passed §2 and §3 before it was written.

## 7. Schedule, task and script (H-1)

- **Task:** `OpenMausBot-MemoryBackup` at task path `\`.
- **Trigger: one, daily, at 03:00 Jakarta time.** Jakarta is UTC+07:00 all year with no daylight saving (checked: `SE Asia Standard Time`, `SupportsDaylightSavingTime = False`). The trigger is `New-ScheduledTaskTrigger -Daily -DaysInterval 1` with `StartBoundary` = `<date>T20:00:00Z` (20:00 UTC on the previous calendar day). The `Z` suffix is read back at install.
- **Manual on-demand run (H-1).** Once the task is installed: `Start-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup'`, which uses the same principal, script and lock. Before the task exists (the first run of the install slice), or as an operator command: the exact action command line below, run by hand as the same user, plus `-Trigger manual`. The two kinds of run are identical except for the manifest's `trigger` field. A manual run while another run holds the lock gets exit 4 and changes nothing.
- **Settings:** `-StartWhenAvailable` (a 03:00 run missed while the computer was off runs at the next start), `-MultipleInstances IgnoreNew`, `-ExecutionTimeLimit` 30 minutes.
- **Principal:** the current Windows user, `-LogonType Interactive`, `-RunLevel Limited`. No stored password, no S4U and no elevation.
- **Action:** `New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument '-NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger scheduled'`.
- **Execution policy, conditional.** If the effective policy is `RemoteSigned`, `Unrestricted` or `Bypass`, the action carries no flag. If it is `Restricted` or `AllSigned`, install stops and reports (OQ3).
- **Registration:** `Register-ScheduledTask` without `-Force`. If a task with that name exists, install stops.
- **Script pinning:** the reviewed sources are `artifacts\ws3-bot-memory-2026-12-02\backup\{WS3-Gates,Backup-BotMemory,Restore-Drill}.ps1`, written in the install slice. All three copies under `bin\` must have the approved SHA-256.
- **Install verification:** read back the action, exactly **one** trigger with `DaysInterval` = 1 and `StartBoundary` ending `T20:00:00Z`, `StartWhenAvailable`, `MultipleInstances`, `RunLevel` and `NextRunTime` (which must show 03:00 local time), plus `Get-FileHash` of all three `bin\` scripts.
- **Enablement order:** register disabled, run the first backup by hand, pass the §9 drill and the §10 fixtures, then enable.

## 8. Retention (one rule, enforced on every successful run; closes item 6)

Unchanged from r2 except for the worst-case count.

> **Keep every verified version from the last 7 days. For older versions, keep only the newest verified version of each UTC day. Nothing older than 30 days survives a successful run.**

Ages are `now − createdUtc`, from a single UTC clock reading taken at step 1. The clock is injectable (`-NowUtc`) for fixtures only, and the script refuses that switch when the source root is the live data root.

- **Precise rule.** A version with age ≤ 7 days is kept. A version with 7 < age ≤ 30 days is kept only if it is the newest of its UTC day among the versions older than 7 days. A version older than 30 days is deleted.
- The scheduled run is at 20:00 UTC, so each scheduled version falls on its own UTC day. The per-day rule only thins out manual runs.
- **Refresh before expiry.** If content is unchanged and the newest verified version is older than 29 days, step 8 sets `refresh`. The run then publishes a fresh version from the current capture through steps 9–12 (staging, reconcile, drill). Only after that does it prune. A current restore point therefore always exists before old ones go.
- **Before any deletion:** the version that will be newest after pruning passes restore Phase V (§9) in validate-only mode, which writes nothing. If it fails: no pruning, exit 9.
- **If the refresh or its drill fails:** no pruning. Every existing version stays byte-identical. `overdue=N` (versions older than 30 days) is logged, and the run exits with the failing step's code.
- **Carried entries** are copies inside the newer version, so pruning the version they came from loses nothing.
- **Prune mechanics:** only folders directly under `versions\` whose names match `^\d{8}T\d{6}Z\z`, that contain `manifest.json`, and that have no reparse point. Each deletion is appended to `runs.log` as a stamp only.
- **Worst case (daily schedule):** at most 7 scheduled + 23 daily = 30 versions, plus any manual runs in the last 7 days. That is about 33 MB at today's size of about 1.1 MB per version. r2's 6-hourly worst case was 51.
- **Forget requests:** older versions still hold material a bot was later told to forget. The owner reviews which versions are affected and authorises what to do with them.

## 9. Restore (drill and manual); content verified before any write (closes item 5)

`bin\Restore-Drill.ps1 -Version <path> [-ValidateOnly]` is used before every publish (§4 step 11), before pruning (§8, `-ValidateOnly`), as a standalone drill and as the required precondition of a manual restore. Drill targets are always scratch folders under `restore-tests\`, never the data root (H-4).

**Phase V: validate, all in memory, before anything is written.** Each check adds to a counter.
- V1 `manifest.json` is a regular file. It is not a directory, its only stream is `:$DATA`, and there is no reparse point on it, on the version folder or on any ancestor up to `D:\omb-memory-backup\`. Read it once, decode strict UTF-8 and parse it.
- V2 Run §3 on the manifest bytes.
- V3 `schema` is 2 or 3, and `fileCount` = the size of `files`. Every `path` is unique (`OrdinalIgnoreCase`), matches `$allowedFile`, does not hit `$deny`, and passes the §2 structural rejects. Every `dirs` entry matches `$allowedDir` and does not hit `$deny`, and the ten required `memory` folders are listed. For schema 3, every `skipped` path passes the same three checks, and every skipped path with `carried = false` is absent from `files`.
- V4 An independent `-LiteralPath` walk of `payload\` gives the same file set as `files` and the same directory set as `dirs`.
- V5 Read each payload file once into memory. It must be a regular file with `:$DATA` only and no reparse point. Its length and SHA-256 must equal the manifest's.
- V6 Run §3 on every payload buffer from V5 and on every path in `files`, `dirs` and `skipped`.
- V7 Recompute `classCounts` and `perWorkspace` from the paths and compare them with the manifest. Apply §5 rules 1–4 to `files` ∪ `skipped`, parsing the team file from its V5 buffer when it is in `files`.

Any non-zero counter means **exit 9, and no target folder is created.** With `-ValidateOnly`, the script stops here.

**Phase C: copy.**
- Claim and create the target (§4.3 for drills) only after confirming it does not exist.
- Create every `dirs` entry, then write the **V5 buffers**. Nothing is re-read from the version.
- Default stream only. A drill target is always outside live memory.

**Phase W: independent check of the result, per file (H-4).**
- Walk the target with `-LiteralPath`.
- Hash every restored file and compare it with its manifest entry, file by file.
- Report `files`, `dirs`, `verifiedHashes`, `missingOrMismatch`, `unlisted`, `excludedPaths`, `offAllowlist`, `altStreams`, `reparse`, `contentHits` and `contentErrors`, with §3 re-run on the restored bytes.
- **Pass:** `files` = `verifiedHashes` = `fileCount` > 0, the walked directory set equals `dirs`, and every other count is 0. Otherwise exit 9.

The script prints counts only.

**Manual restore** into the data root is outside this design's automation. It needs all of the following:
- Ryan's explicit go each time;
- the app stopped;
- a review of the forget requests made after the version's `createdUtc`;
- **a Phase V pass (exit 0, content gate included) on that version in the same session, copying only the V5 buffers.**

A version that fails V2 or V6 cannot meet this precondition.

## 10. Install-slice fixtures (synthetic trees only, never live memory)

Each failing case must leave every published version byte-identical. This is checked by the **tree hash**: the SHA-256 of the sorted `path|sha256` list of all files under `versions\`, taken before and after. "New entries" means children created under `pending\` or `restore-tests\`, or files created in a restore target. Each result is reported as `(exit, published)`. Rows marked **H-2** or **H-1** were changed or added in r2.1.

| # | Fixture | Expected | Item |
|---|---|---|---|
| F1 | First run, Notes empty in the source | (3,0) | 4 |
| F2 | `team-memory.json` absent | (3,0) | 8 |
| F3 | `team-memory.json` valid UTF-8, not JSON, previous version holds it | (6,1), `skipped=1` reason `json`, carried from the previous version. With no previous version: (6,1) and `carried=false` (**H-2**) | 8 |
| F4 | One `MEMORY.md` absent | (3,0) | — |
| F5 | Total below 50% of the previous version | (3,0) | — |
| F6 | Extra unlisted GUID folder, changed content | (6,1), `unknownWorkspaces=1`, folder never opened | 8 |
| F7 | Root: `config.json`, `config.json.bak.1`, `.env`, `.env.local`, `hook-tokens\x`, `providers\x`, `sessions.json`, `x.db`, `x.db-wal`, `x.db-shm`, `x.db-journal`, `x.db3`, `checkpoints\x`, `x.pem`, `id_ed25519`, `memory-journal\x` | 0 read, 0 staged | 1 |
| F8 | Under an allowed `memory\`: the F7 names with `.md` appended, plus `x.db-journal.md`, `x.db3.md` at the top level, `sub\x.db-journal.md`, `sub\x.db3.md`, `a.db\n.md`; control `normal.md`, `sub\normal.md` | 0 excluded read, 0 excluded staged, controls published, exit 6 with `deniedInScope` ≥ 1 | 1 |
| F9 | One synthetic positive per class K1–K6 and S1–S5, in a note body, built at run time | exit 2, matching class ≥ 1, 0 new entries | 3 |
| F10 | The 10 original P2 prose lines (Role 2 review, probe P2) | gate total 0 over all 11 classes | 3 |
| F11 | One note rewritten continuously throughout the capture, others stable, previous version exists | (6,1), `skipped=1` reason `changed`, its path in `skips.log` and the manifest, its bytes carried, every other file captured fresh (**H-2**) | — |
| F12 | A file added during the capture | captured in pass B, (0,1) (**H-2**) | — |
| F13 | No change, newest version 1 day old | (0,0), retention ran | 6 |
| F14–F18 | Drill: payload altered, deleted, extra `.env`, case-duplicate path, junction `payload\` subfolder | exit 9; F17–F18 in Phase V with no target | — |
| F19 | Second instance while one runs (scheduled + manual) | exit 4 | — |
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
| F34 | A note with invalid UTF-8, others valid | (6,1), `skipped=1` reason `decode`, its bytes never written; carried if the previous version holds it (**H-2**) | 8 |
| F35 | Unchanged content plus an extra GUID folder | (6,0) | 8 |
| F36 | `Select-String -SimpleMatch '$deny ='` over the three `bin\` scripts | exactly 1 hit, in `WS3-Gates.ps1` | 1 |
| F37 | One note held open by another process with `FileShare.None` for the whole run | (6,1), `skipped=1` reason `io` after exactly 3 attempts, other files captured (**H-2**) | — |
| F38 | Source untouched: before and after a full run on the fixture source, compare the sorted `path|length|sha256|LastWriteTimeUtc|Attributes` list and the SDDL of every entry | identical (**H-2**) | — |
| F39 | Static safe-read check over the three `bin\` scripts: `FileShare]::None` appears once (the `run.lock` open); `LockFile`, `.Lock(` and `FileShare]::Read)` appear 0 times; every `FileAccess]::Write`/`ReadWrite` and `New-Item`/`Set-Content`/`Out-File`/`Move-Item`/`Remove-Item` call sits inside `Open-BackupWrite` or takes a path proven under `D:\omb-memory-backup\` | counts as stated (**H-2**) | — |
| F40 | Every candidate held with `FileShare.None` | (3,0) by §5 rule 6, nothing published (**H-2**) | — |
| F41 | One file holds a synthetic K2 value **and** another file is skipped | (2,0); the gate hit is not turned into a skip (**H-3**) | 3 |
| F42 | Install read-back on a throwaway task name in the fixture run: one daily trigger, `DaysInterval` 1, `StartBoundary` ends `T20:00:00Z`, `NextRunTime` shows 03:00 local; then unregistered | as stated (**H-1**) | — |
| F43 | Manual run with `-Trigger manual` on unchanged content, then on changed content | (0,0), then (0,1) with manifest `trigger = manual` (**H-1**) | — |

## 11. Uninstall and rollback

Unchanged from r2, plus `skips.log`.

1. `Disable-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup'`. Wait until its state is not `Running` and `run.lock` opens exclusively.
2. `Unregister-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup' -Confirm:$false`.
3. Verify that `Get-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup' -ErrorAction SilentlyContinue` returns nothing.
4. Inventory before deleting anything: `bin\` (with the three hashes), `pending\`, `restore-tests\`, `run.lock`, `runs.log`, `skips.log`, `claims.log`, `versions\` (names and count) and the access-list entries the install granted.
5. Delete `bin\`, `pending\`, `restore-tests\`, `run.lock`, `runs.log`, `skips.log` and `claims.log`. Each path must be proven to be under `D:\omb-memory-backup\`, with no reparse point on itself or its ancestors.
6. `versions\` is deleted only on Ryan's explicit go.
7. Verify with `Get-ChildItem -LiteralPath 'D:\omb-memory-backup' -Force`. The result is either an absent root (after authorised full removal) or exactly `versions\` with the inventoried names.

Install and rollback never change the source data, bot settings or app automations.

## 12. Off-machine copy: waiting for Ryan (H-4)

Nothing is chosen, and nothing is created: no external account, no upload and no removable-media copy. He has queued the authorization question for Ryan. The options are unchanged from r1:

| Option | Needs from Ryan | Trade-off |
|---|---|---|
| (a) Encrypted removable drive (BitLocker To Go), weekly, hash re-checked on another controlled computer | Media, handler, a separately kept recovery key | No third party. Manual, so it can lapse. |
| (b) Private GitHub repository on Ryan's account | Repository, approval to store memory text with a third party, a push credential | Automatic. The text sits with a third party. |
| (c) Google Drive folder on Ryan's account | Account and approval | The upload depends on the app it protects. |

Whichever is chosen copies only a verified local version, through the same gates, and keeps 8 weekly versions off-machine. It needs its own reviewed design revision.

## 13. Exit codes and publication record (closes item 8)

Exit code and publication are **independent fields**. Every run records `published` ∈ {0, 1}, the number of versions this run renamed into `versions\`.

| Code | Meaning | `published` |
|---:|---|---|
| 0 | OK, no coverage gap, nothing skipped | 0 (unchanged) or 1 (changed or refresh) |
| 1 | Setup or unexpected script error | 0 |
| 2 | Content gate hit (pre-write, staging recheck or drill), in any file: fail closed | 0 |
| 3 | Required set: absent file or folder, Notes = 0, count guard, nothing captured (§5 rule 6) | 0 |
| 4 | Run lock held | 0 |
| 5 | **Retired in r2.1** (H-2). Never emitted; reserved so old logs stay readable | — |
| 6 | No failure, with coverage gaps (`unknownWorkspaces`, `deniedInScope`, `offAllowlist`) or **skipped files** (`skipped` > 0) | 0 (unchanged) or 1 (changed or refresh) |
| 8 | Structural reject, regex timeout, or an I/O error on the backup root itself (not on a source file) | 0 |
| 9 | Reconcile (§4 step 10), drill, Phase V, or the pre-prune validation failed | 0 |

- Precedence: the first failing step in §4 order sets the code. 6 applies only when no step failed.
- `runs.log`, one line per run, with these fields only: UTC time, trigger, exit, `published`, `refresh`, class counts, gate counts, `skipped`, `carried`, `removedDuringRun`, `removedSincePrevious`, `overdue`, `foreignPending`, `foreignDrill`, pruned count and version stamp. No names or text.
- **`skips.log` (H-2: "log it by name")**, one line per skipped file: UTC time, run stamp, reason (`changed`, `io`, `decode`, `json`), `carried` (true/false) and the relative path. The path is written only after it has passed §2 and the §3 path scan. No content, hash or exception text is written.
- **Default reader:** He reads the last `runs.log` line, any `skips.log` lines from that run and `LastTaskResult` at the first project check of each day. Any non-zero code, `skipped` > 0, `overdue` > 0, `foreign*` > 0, or no successful run in the last 26 hours (the daily 03:00 slot plus 2 hours of slack) is reported to Ryan (OQ4).

## 14. Enablement and verification boundary (H-5)

- **Nothing is registered as a scheduled job, enabled or disabled, until Role 1 and Role 2 have both said `APPROVED` on this file's SHA-256 in the same round, and He has cleared it.** Until then, nothing is created under `D:\omb-memory-backup\`.
- **Next WS3 slices after the same-round signature, as He set them:**
  - (a) Install and run once with a restore check. The order is: write the three scripts in `artifacts\` → review → install the pinned copies → register the task disabled → `-DryRun` counts → first manual run → §9 drill → §10 fixtures → enable.
  - (b) Stage 2 existing-memory verification (bda54762) with its 3 test entries.
  - (c) The final list of 25 entries per department, ready for Ryan to Pin.

**What this design round verified (2026-12-03, in memory and names-only metadata).**

| Check | Result |
|---|---|
| r2 inputs unchanged: `design-r2.md` SHA-256 | `5D2A66DF…1BDD`, equal to the r2 receipt |
| Live names-only count under the 10 `memory\` folders (no file opened, no bytes read) | 10 `MEMORY.md`; 33 notes = 3 top-level + 26 `log/` + 4 `threads/`; 0 non-`.md`; `team-memory.json` present |
| H-1: 03:00 on 2026-12-04 in `SE Asia Standard Time` converted to UTC | `2026-12-03T20:00:00Z`; `SupportsDaylightSavingTime = False` |
| OQ5 strict-form `$allowedFile` (MEMORY.md, `memory/*.md`, `memory/log/**/*.md`; no team file, no `threads/`), 10 cases | 10 of 10 as intended |
| OQ5 strict-form `$allowedDir`, 7 cases | 7 of 7 as intended |
| r2's in-memory checks (items 1–8) | carry over. §2 and §3 regexes are byte-identical to r2 |

**Not verified in this round** (no implementation exists; all of this belongs to the install slice):
- every §10 fixture end-to-end, including the r2.1 rows F3, F11, F12, F34 and F37–F43;
- F10 against the **original** P2 prose lines;
- F20: the live deny-hit count under r2's `\.db`;
- file identity through P/Invoke, ACLs, BitLocker and disk checks, task read-back on the real task.

This round created nothing under `D:\`, registered no task, and opened no memory or journal content. The only data-root access was the names-only directory listing above.

## Open questions (default applies until answered)

- **OQ1** Off-machine option (§12). Default: none, local only. He is queuing this for Ryan.
- **OQ2** Restore administrator identity (§6). Default: the run account only.
- **OQ3** Execution policy `Restricted` or `AllSigned` (§7). Default: stop at install and report.
- **OQ4** Who reads failures and skips (§13). Default: He's daily first check.
- **OQ5 (for He, H-3 scope).** Should `team-memory.json` and `memory/threads/**/*.md` stay in the backup? Default: **both stay in** (§1 H-3 reading). If He narrows the scope: swap in the strict-form regex checked in §14, drop the Team class, §5 rule 3, F2 and F3, and re-sign. Those are the only changes.

---

## 15. Closure of Role 1's round 3 items (review `1C3BF8E0…8069`)

Carried from r2. Where a row conflicts with §16, §16 takes precedence.

| Item | r1 location (Role 1) | Closed in r2 | Mechanical acceptance |
|---|---|---|---|
| 1 Full `*.db*` exclusion, reused everywhere | :59, :69–72, :278–279, :356 | §1 out-of-scope list; §2 `$deny` (`\.db`) and the single-definition rule; §9 V3/V6; §10 F7, F8, F20, F36 | In memory: 0/0/0 database-shaped candidates at root / note / subfolder, 4/4 controls, 14/14 named. Install: F7–F8 give 0 excluded read and 0 staged with controls published; F36 shows exactly one `$deny =`. |
| 2 Scan names and manifest before staging | :63, :81, :122–137 | §3 inputs 1–3; §4 step 7 (pre-write gate, nothing under `pending\`), step 9 (writes the checked bytes, then rechecks); `-DryRun` | In memory: path rule 1, body 0, manifest 1. Install: F21 (2,0) with 0 new entries; F22 dry run leaves the root's child list unchanged. |
| 3 Restore original S4 coverage | :89–112, :280–281, :361, :378 | §3: S1–S5 verbatim beside K1–K6 (strict superset) | In memory: the no-digit bearer hits S4 (1), was 0 under r1; 11 of 11 per-class positives. Install: F9, F23, F10 (original P2 lines → 0). |
| 4 Source capture record is the publish baseline | :120–137, :150–161, :238–256 | §4 steps 3–6 (`S`, `K`, `D`), step 10 `Test-PublishSet`, step 11 drill vs `S`; §5 evaluated on `S` ∪ `K`, integer 50% rule; §6 `dirs`, `perWorkspace` | In memory: 10 → 5 passes, 10 → 4 fails. Install: F1 (3,0); F24 mismatch and (9,0); F25 (0,1) with all 10 folders; F26 (0,1)/(3,0). |
| 5 Content verified before restore writes | :236–256, :260–264 | §9 V1, V2 and V6 (gate before writing), V7; Phase C copies the V5 buffers; Phase W per-file hashes; manual-restore precondition | Install: F27 Phase V exit 9, 0 target entries, precondition not met, clean control 0; F28 exit 9. |
| 6 Retention on every successful run | :135–139, :220–232, :284, :382 | §4 step 8 `refresh`, step 13; §8 precise rule, refresh before expiry, pre-prune Phase V, failure keeps everything and logs `overdue` | In memory: ages 7/8−1h/8/30/31 d give deletions 0,1,0,0,1; unchanged 31 d leaves 0 over 30 d (r1: 2). Install: F13, F29, F30, F31. |
| 7 One naming and reclaim rule | :136–146, :166–172, :249–251, :295–301 | §4.3; §6 layout; §11 inventory | In memory: each regex matches only its own name shape (6 samples). Install: F32, F33 with tree hash unchanged and foreign folders untouched. |
| 8 Exit codes and publication record | :83–87, :135, :150–155, :274, :321–332 | §13 `published` as its own field, precedence rule. **r2.1 (H-2):** team-not-JSON and decode errors now give (6,1) with a skip, not (3,0)/(8,0) | Install: F3, F34 (new expectations), F35, F6. |

Earlier closures (R1-1…R1-6, R2-1…R2-7, C1–C18, S1–S5 self-findings) carry over from r1 §"Resolution table" without change, except where the rows above or §16 supersede them: C5's deny literal, C6's class set, C10's retention enforcement, C17's exit table, and the r1/r2 fixed UTC 6-hourly triggers.

## 16. Project Owner decisions H-1 to H-5 (He, 2026-12-03): where each is applied

Rule given by He: if this design already had a stricter rule, the stricter rule stands.

| # | He's decision | Applied in | Stricter rule kept from r2 | Mechanical acceptance |
|---|---|---|---|---|
| H-1 | Daily at 03:00 Jakarta, plus a manual on-demand run; not every 6 hours | §7 (one daily trigger at `T20:00:00Z`, `Start-ScheduledTask` or the same command line with `-Trigger manual`), §8 worst case 30 + manual, §13 26-hour staleness | `StartWhenAvailable`; same lock for both kinds of run | F19, F42, F43; install read-back |
| H-2 | No locks and no writes on live files. Copy to staging, hash, re-read the source and compare. Retry up to 3 times, then skip that file and log it by name. Never fail the whole run for one file | §4 safe-read contract and steps 4–6, §5 (skip ≠ absent, rule 6), §6 `skipped`/`carriedFrom`, §13 exit 5 retired, exit 6 with `skipped`, `skips.log` | The staging copy is held in memory until the step 7 gate passes (Role 1 item 2). Carry-forward keeps each version complete. Structural rejects and regex timeouts stay whole-run (tamper signals, not source changes) | F3, F11, F12, F34, F37, F38, F39, F40 |
| H-3 | Memory files only; no config, keys, tokens, `.env` or credentials; fail closed on a known secret pattern in staging | §1 scope, unchanged, with the OQ5 reading; §3 fail closed across all files | r2 scans before any write as well as in staging and in the restore | F7, F8, F9, F21, F23, F41; OQ5 |
| H-4 | Local only; verify by restoring into a scratch folder with per-file hash comparison; no new external accounts and no off-machine copy | §6 root on this machine, §4 step 11 and §9 Phase W per-file hashes, §12 nothing created | r2 also runs Phase V before any restore write | F14–F18, F27, F28 |
| H-5 | Nothing registered as a live scheduled job until both Builders sign the same revision; install is the next slice | §14 | r2 also requires He's clearance and registers disabled first | No `OpenMausBot-MemoryBackup` task exists and `D:\omb-memory-backup\` does not exist at the time of signature |
