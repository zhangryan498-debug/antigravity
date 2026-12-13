# WS3 · Bot memory backup · Converged design r8 (for both Builders' signature)

**Local only.** No off-machine copy exists or is configured until Ryan confirms one of the three options in §12.

- Drafted by Backend Lead for He on 2026-12-10. Track A, same-round dual review.
- He's decisions 1–5 and OQ5 govern this revision. [Response r8](response-r8.md) maps the r7 sign-offs. [Response r7](response-r7.md) maps the r6 sign-offs. [Response r6](response-r6.md) maps Role 1's r5 sign-off.
- For historical references, resolve bare r5 filenames from `backup/converged/` and the table's `converged\…`, `role2\…` and `review-role1-on-converged-r1.md` from `backup/`. Both `ws3-r3-input\…` paths are relative to Role 2's workspace, as recorded in `backup/converged/design-r4.md`. Repository paths here are relative to this document's directory.

| Input | SHA-256 |
|---|---|
| `converged\design.md` (r1) | `B6B4CA4F27E71D9F9EA75CE412165E6AC10F8F7F01B4C709713BD636A67D22E5` |
| `converged\design-r2.md` (r2) | `5D2A66DF5A57E940B7CE5DC56698C3F27D06DC5884F709A7BD798FCE5BF31BDD` |
| `converged\design-r2.1.md` (r2.1, He's decisions; Role 1 REJECTED it) | `23F7F3D05087441F507E4BD2FDA84C031725F9C8FB61DE8B187D2B6130A9D92F` |
| `converged\signoff-r2.1-role1.md` (Role 1's verdict on r2.1) | `D1E3F9B4574D40C955308BAA01683CB8B50A3F9BCDF35232B6A111E9D5902FB3` |
| `converged\signoff-r2.1-role2.md` (Role 2's verdict on r2.1) | `F28483AC14FFED451433AA870178A437A5ADBFC1A082E1645E056F97B14A54CB` |
| `converged\r2-string-checks.ps1` (r2 check script, kept as the record) | `196B1D6B7C106220F1E0AD360D1AED6D81E113CC5CE496AAB37245FE4CFB9AC2` |
| r3 draft A: He's fixes 1–5 and the OQ5 ruling (`ws3-r3-input\r3-7C955A7E-recovered.md`) | `7C955A7E7DFC6E510DB73F000484BE31A680B77B15E6727B86D6BFB8249E3A64` |
| r3 draft B: Role 1's six items on r2 (`ws3-r3-input\six-items-on-r2-B48B4E2A.md`) | `B48B4E2ABC1C9597E8A60C39726B1E0C4C716739DB0E0B0A3BB22BD6A563F040` |
| `review-role1-on-converged-r1.md` (Role 1 verdict on r1, items 1–8) | `1C3BF8E0A72440B7F1A10577FA4B2822FA221E4EC4AFE270D09D66DA36268069` |
| `role2\design.md` (Role 2 r1, source of S1–S5 at lines 76–80) | `D7F7C7DCE650F8AE4B30ED3148FC329C193243EE6ACBC1F2438C71AA348B6C36` |
| `converged\design-r4.md` (r4, REJECTED by both Builders) | `464F56C156CCD22671FF2C6B5D2FE85BE1093740732F02EB128C7879C074FEAE` |
| `converged\signoff-r4-role1.md` (Role 1's verdict on r4, items 1–4) | `3A6372571F20AB113637CBCE218F20348016935AD62ADF5A7FF1E227343F5FE6` |
| `converged\signoff-r4-role2.md` (Role 2's verdict on r4, items 1–3) | `1A41E3618FB555E4FEEA89ECEB17902F689AA583F30065BA92C745844A18834E` |
| `design-r5.md` | `7D115E4B4B5FF328A02F18F9B50DFDF378CE3774313D8A50719FD4A89CB02813` |
| `signoff-r5-role1.md` | `2FC527CEC100B96A0B1F17C29BA3685ABB44C51F26BC6A0AD18FB982EEF55CE5` |
| `signoff-r5-role2.md` | `B7A13DB14FA6A3BDD7203A36C3FB4A6A5A5A02C5258EC950F0CD2DA1268762FF` |

- **Preserved from r4 through r5:**
  - the OQ5 four-path scope (`team-memory.json` at root, `workspaces/<id>/MEMORY.md`, top-level `workspaces/<id>/memory/*.md`, top-level `workspaces/<id>/memory/log/*.md`), rule DS, and `Test-DirSet`;
  - all 10 pinned bot workspace IDs (`He`, `Role 1`, `Role 2`, and the 7 department bots);
  - the daily 03:00 Jakarta (`20:00Z`) schedule, per-file `ReadWrite | Delete` capture + post-stage source re-read + per-file skip, ownership-checked reclaim/uninstall (`Test-Owned`), local-only storage until Ryan selects an off-machine option (§12), and zero external/trial integrations.
- **Historical r5 changes recorded in §18:**
  1. **Secret admission & explicit acceptance scope (Role 1 item 1):** adds named regex class `K7` plus recursive `Test-JsonCredentialFields` (`$credKey` + `$harmlessPlaceholder`) so any non-empty, non-placeholder value in a recognized credential field (both structured fields and explicitly labelled text assignments, regardless of length or character set) blocks before `C4` with `0` buffer writes, adds harmless-placeholder fixture `F48` and pinned prose control `F10`, and explicitly states the pattern/field-based acceptance scope in §3. The [K7 amendment](design-r8-amendment-k7.md) defines the raw-text closer exceptions.
  2. **Last restorable copy & drill required-file enforcement (Role 1 item 2):** removes the `changing-after-3-retries` exemption from single-version `§9 V7` so a drill fails (`exit 9`) whenever a required file is missing without a Phase-V-verified fallback copy; requires `§4 P2` / `§8` to verify before deleting any expired version that every required file missing from the newest version still has a Phase-V-verified physical copy inside the proposed kept set `R_keep` (stopping pruning, keeping the published version, and logging `pruneBlockedLastCopy=1` + `overdue=N` if deletion would remove the last copy, or logging `unrestorableRequired` when skipped on the very first backup with zero prior copies), proven by `F49` and `F50`.
  3. **Unified manual trigger entry point (Role 1 item 3 + Role 2 item 1):** unifies pre- and post-enablement manual runs on direct invocation of `Backup-BotMemory.ps1 -Trigger manual` under the shared `run.lock`, keeping the scheduled task action exclusively for `-Trigger scheduled`, proven by `F19` and `F39`.
  4. **Failure logging & independent reconciliation when `runs.log` is untouched or unwritable (Role 1 item 4):** guarantees `P3` runs in `finally` under `run.lock` for every `W2`–`P2` path, defines the exact exit paths that cannot write `runs.log` (dry-run modes, Phase R failures before touching the backup root, `W1` lock contention, and `P3` write failure / hard kill), specifies timestamp + `manifest.json` + process/`LastTaskResult` reconciliation with `logMissing=1` (never crediting a prior run's log line), and proves both cases in `F51` and `F52`.
  5. **`W4 C2–C3` pre-parse secret scan & `-DryRun` exit-3 alignment (Role 2 item 2):** splits `C2` (strict UTF-8 decode only), `C3a` (raw-text `§3` scan before JSON parse or retry), and `C3b` (`team-memory.json` JSON parse + decoded JSON field scan before `C4`), and includes exit `3` in `§4.2 R4`, proven by `F3` and `F9`.
  6. **Daily retention capacity count (Role 2 item 3):** fixes `§8` worst-case scheduled count to `8 + 23 = 31 versions` (~`34 MB`).
- Nothing in this file is installed, registered, copied or run. Before the setup round (§14), both Builders must say `APPROVED` on this exact revision (same SHA-256), and He and the user must clear it.

---

## 1. Scope: what is backed up

The payload contains exactly these files, all under the OpenMausBot data root `$r` (`%USERPROFILE%\.openmausbot`), and nothing else:

| Class | Relative path (manifest form, `/` separator) |
|---|---|
| Standing memory | `workspaces/<id>/MEMORY.md`, one per pinned ID |
| Notes | `workspaces/<id>/memory/*.md` (top level of `memory/` only) |
| Logs (counted with Notes) | `workspaces/<id>/memory/log/*.md` (top level of `memory/log/` only) |
| Team memory | `team-memory.json` at the data-folder root only |

**Everything else under `memory/` is excluded (OQ5 ruling).** This covers `memory/threads/`, every other folder under `memory/` except `log/`, and every folder under `memory/log/`:
- None of these folders is entered. Their files are not read and not staged.
- The run record counts them **by folder only**, as `excludedDepth`, split into `excludedDepth.threads` (folders named `threads` directly under `memory/`) and `excludedDepth.other` (all the rest).
- No file inside them is listed or counted.
- A file named `team-memory.json` anywhere other than the root is out of scope.

**Directory set, rule DS (single definition; Role 1 item 2, narrowed by OQ5).** Every version also carries the directory set `D`, defined once here. §4 R1, W3, W8 and W9, §6 `dirs` and §9 V3, V4 and Phase W all use this rule and no other.
- `D` is the **parent closure** of every directory the R1 walk enters under the ten `workspaces/<id>/memory` roots and that passes §2: each such directory plus every ancestor up to, but not including, `$r`.
- The walk enters only `memory` and `memory/log` (§2). So `D` is exactly the **21 required entries**, plus each `workspaces/<id>/memory/log` that exists, **including empty ones**:
  - `workspaces`;
  - the ten `workspaces/<id>`;
  - the ten `workspaces/<id>/memory`.
- `D` never contains any of these:
  - `$r` itself;
  - `payload` or the version folder;
  - an excluded folder (`memory/threads`, any other `memory` subfolder, any folder under `memory/log`). Excluded folders are counted in `excludedDepth`, not listed in `D`.
- **`Test-DirSet`** (one function, in `bin\WS3-Gates.ps1`) passes only if all of the following hold:
  - (a) the physically walked directory set equals `D` exactly (ordinal comparison, after `\` is normalised to `/`);
  - (b) the 21 required entries are in `D`;
  - (c) every entry matches `$allowedDir` and does not hit `$deny`;
  - (d) every entry's parent is in `D`, or the entry is top-level.
- An entry that is walked but is not in `D` fails the check and is counted as `unlisted`. Examples: `workspaces/<unlisted id>`, `workspaces/<id>/other`, `workspaces/<id>/memory/threads`, a stray top-level folder. An entry that is in `D` but is not walked also fails.
- Examples (F25): with no `memory/log` folder anywhere, |`D`| = 21. With one `memory/log` folder, |`D`| = 22.

**Pinned workspace IDs** (covers **He** `1c521d70-…`, **Role 1** `b052091b-…`, **Role 2** `c4ad8ac4-…`, and the 7 department bots; changed only by a reviewed edit of this design):

```powershell
$ids = @(
    '1c521d70-a826-4de9-b19e-3bbefa47df0c' # He (Chief of Staff)
    '1d6f635d-6f51-4eb7-902f-e4ceb69b2bc8' # Art Director
    '30eb902a-f92e-4d35-a5ce-b55c7f87fbe7' # Image Assistant
    '4d6b4803-a9c5-492b-89db-6eb01d9d67f4' # Frontend Assistant
    '77a1b8ce-0ee8-4adc-82f4-2e49e062ec56' # Backend Assistant
    '8a20bf1b-67ca-4475-bd3e-ed6643f416ce' # Frontend Lead
    'ac3fa49e-acc1-4a45-9a0b-60d72f1a460e' # Backend Lead
    'b052091b-1f57-48ee-aab4-9d074f2efeb7' # Framework Builder & Reviewer (Role 1)
    'c4ad8ac4-3acb-4243-a70b-9833472ecda3' # Framework Builder & Reviewer (Role 2)
    'eab75551-a797-4a7c-9dea-54044e14714d' # Copy Assistant
)
```

**The file count is live and growing. No fixed number is a quota.**
- The last observation was in r1, at 2026-12-03 01:06 Jakarta, using names and sizes only, under the wider r2 allow-list: 10 + 31 + 1 = 42 files, 1,083,049 bytes.
- No later round observed the data root again. So how many of those 31 notes sit deeper than r4/r5 allows is unknown. The setup round's `-DryRun -NamesOnly` reports it as `excludedDepth` (§10 F20).
- Every guard in §5 is relative to the previous published manifest.

**Out of scope, never read by the backup:**
- `memory-journal\`. Restoring from the change journal could bring back material a bot was told to forget. A separate journal copy needs Ryan's decision and is not part of this design.
- `SOUL.md` mirrors. The app's bot record is the source of truth.
- All of the following, plus every other path in the data root:
  - `config.json` and every backup of it;
  - `.env*`, `hook-tokens\`, `providers\`, `sessions.json`;
  - **every name matching `*.db*` in any path segment**;
  - `checkpoints\`, key and key-container files;
  - `bots.json`, `history.ndjson`, `skills\`, `memory-upkeep.json`, `section-contexts.json`.

## 2. Path gates (allow, deny, structure)

A path is a candidate only if it matches the allow rule and does not match the deny rule.
- Both rules run on the relative path **before** the file is opened, at §4 R1. That is in Phase R, before anything under the backup root is opened or created.
- The same rules run again on the manifest at §4 W7, on the staged set at §4 W8, and in restore Phase V (§9).

**Single definition.**
- `$ids`, `$allowedFile`, `$allowedDir`, `$deny`, `$credKey`, `$harmlessPlaceholder`, the §3 `$gate` class table, `Test-ContentGate`, `Test-JsonCredentialFields`, `Test-DirSet` and `Test-Owned` (§4.3) are defined once, in `bin\WS3-Gates.ps1`.
- `Backup-BotMemory.ps1` and `Restore-Drill.ps1` both dot-source that file. All three files are hash-pinned (§7).
- Neither of the other two scripts contains its own `$deny =` assignment.

```powershell
$bot = '(?:' + ($ids -join '|') + ')'
$allowedFile = '^(?:team-memory\.json|workspaces/' + $bot + '/(?:MEMORY\.md|memory/(?:log/)?[^/]+\.md))\z'
$allowedDir  = '^(?:workspaces|workspaces/' + $bot + '(?:/memory(?:/log)?)?)\z'
$deny = '(?i)(?:^|/)(?:\.|checkpoints(?:/|$)|skills(?:/|$)|providers(?:/|$)|hook-tokens(?:/|$)|memory-journal(?:/|$)|config\.json|bots\.json|sessions\.json|SOUL\.md|id_(?:rsa|dsa|ecdsa|ed25519))|credential|token|secret|passw(?:or)?d|passwd|passphrase|(?:api|private|access)[-_ ]?key|\.(?:env|pem|key|pfx|p12|kdbx|jks)(?:[./]|$)|\.db|[\\:\x00-\x1f]|[ .](?:/|$)'
```

- **Allow-list (OQ5).** The note part `memory/(?:log/)?[^/]+\.md` accepts exactly one file name, either directly in `memory/` or directly in `memory/log/`.
  - `[^/]+` cannot cross `/`. So the rule rejects `memory/threads/a.md`, `memory/a/b.md`, `memory/log/a/b.md` and `memory/a/log/x.md`.
  - `$allowedDir` accepts only `workspaces`, a pinned `workspaces/<id>`, its `memory` and its `memory/log`.
  - r2's any-depth form, and draft B's, are not used.
  - `$deny` is byte-identical to r2 and r4.
- `$allowedFile` and `$allowedDir` are matched with `[regex]::IsMatch`, which is case-sensitive. PowerShell's `-match` is case-insensitive and is not used for them.
- **Database names.** The database part of `$deny` is a bare `\.db`, case-insensitive.
  - `.` never crosses `/`, so `\.db` matches exactly when some path segment matches the glob `*.db*`.
  - That covers `*.db-journal`, `*.db3`, `*.db2`, `*.db.1`, and the same names with `.md` appended.
- **Structural rejects at every level** (the file and each ancestor up to `$r`):
  - reparse points and alternate data stream names;
  - absolute paths and `..` segments;
  - a trailing dot or space, control characters, and `\` or `:` inside a segment;
  - duplicate relative paths, compared with `OrdinalIgnoreCase`.

  A structural reject stops the run with exit 8, and nothing is published.
- **Unlisted workspace ID.** A folder under `workspaces\` that is not in `$ids` is never entered. The run logs `unknownWorkspaces=N` (count only). If no failure occurs, it ends with exit 6 (§13).
- **Denied path inside an allowed folder.** A file or folder directly in `memory\` or `memory\log\` that hits `$deny` is never opened or entered. The run logs `deniedInScope=N` and ends with exit 6.
- **Non-`.md` files directly in `memory\` or `memory\log\`** are never opened. They are logged as `offAllowlist=N` and cause exit 6.
- **Excluded depth (OQ5).** A folder directly under `memory\` other than `log\`, or any folder directly under `memory\log\`, is never entered.
  - Each such folder is counted once in `excludedDepth.threads` or `excludedDepth.other`, in the run record and the manifest.
  - This is the designed scope, so it does not change the exit code.
  - He's daily check reads the count (§13).
- Expected result for every excluded class: **0 excluded files read, 0 staged.**

## 3. Content gate (pre-write pattern and credential-field gate)

**Admission boundary (He decision 3 and Role 1 r5 item 1).** Every memory payload, including all text values in `team-memory.json`, requires approval of its exact path and raw bytes. Pattern and field checks remain mandatory because a reviewer can miss a recognized credential. Pattern matches and unclassified text both fail closed.

- A user-authorized reviewer inspects each exact candidate path and byte buffer in memory and approves it only after confirming it contains no secrets. Review covers the names of parent directories too. A payload approval records only canonical relative path, raw byte length and SHA-256. Separate name approvals cover allowed directories, including empty required memory directories. Compare canonical paths ordinally with the same spelling. The reviewer hashes the same buffer they inspected. A changed name or changed bytes requires its own approval. No wildcard, pathname-only payload approval, source-generated approval or automatic enrollment is valid.
- Keep the approval records in a local read-only input for the backup and restore account, outside both the source and backup roots, with writes restricted to the authorized reviewer. Supply its absolute path through protected setup configuration shared by both entry points. Require a regular default-stream file with a strict schema. Reject reparse points and conflicting records. Verify that only the reviewer can modify or replace the approval file through its parent directory. Load one validated snapshot per run. Retain authorized records for retained versions so restores can check the original paths and bytes. The approval records contain no payload text and are outside the backup.
- R2 validates the names and parent paths before they enter the manifest or staging. C3c, W7, W8 and §9 require an exact approved `(path, length, SHA-256)` tuple for every buffer eligible to be written. A missing name or stable unapproved buffer returns backup exit 2. C3c sends a buffer with a proven source change to the read-only retry and skip decision, with zero writes of that buffer. An unreadable or invalid protected input returns backup exit 8 at R2. During restore Phase V, including the W9 and P2 drills, an unreadable or invalid approval input or missing approval increments the Phase V error count and returns restore exit 9 with zero target entries. Report `admissionFailures` as an integer count of failed approval input validations and missing name or exact-buffer matches, including a C3c mismatch sent to C6. Report `0` when no check failed. Include only counts for admission failures.

**Inputs and strict pre-write ordering (Role 1 item 1; Role 2 item 2).** All checks run **in memory, before any target byte is written**:
1. **Relative paths (§4 R2):** scan every relative path in `C` and `D` with `$gate` (`K1`–`K7`, `S1`–`S5`) and verify its name approval before Phase R ends.
2. **Raw decoded payload text (`§4 W4 C3a`, before JSON parse, retry or staging write):** immediately after `C2` decodes strict UTF-8 into string `T`, `$gate` (`K1`–`K7`, `S1`–`S5`) runs on `T`. Any hit stops the run with **exit 2** (`0` writes to `payload\`, no retry via `C6`).
3. **Parsed JSON structure (`§4 W4 C3b`, for `team-memory.json`, after `C3a` = 0 and before `C4`):** after `team-memory.json` parses as JSON, `$gate` runs on every decoded property name, every decoded string value, and every synthesized `name=value` string (catching `\uXXXX`-escaped tokens and labels), **and** `Test-JsonCredentialFields` recursively inspects every property `(name, value)`: if `name` matches `$credKey`, `value` must be `$null`, `""`, an empty array `[]`, an empty object `{}`, or a string matching `$harmlessPlaceholder`; any other value (including short strings, symbols, numbers, booleans, or non-empty arrays/objects) counts as a `K7` hit and stops the run with **exit 2** (`0` writes to `payload\`).
4. **Exact-buffer admission (`§4 W4 C3c`):** after the raw scan and applicable JSON parse and checks, match the approved `(path, length, SHA-256)` against the exact raw buffer `B` that C4 would write.
5. **Finalised manifest (`§4 W7`):** construct metadata only from fixed fields, trusted run identity, admitted paths and measurements. Scan the exact final bytes `M` and run `Test-JsonCredentialFields` before writing.
6. **Rechecks:** repeat pattern, field and admission checks on staged payload (`§4 W8`) and restore inputs and outputs (`§9 V2, V6` and Phase W).

`-DryRun` runs the source checks in memory only (`§4 R4`) without opening the backup root.

- **Where a hit leads (aligned with §13).**
  - A backup-side gate hit or admission rejection gives **exit 2**. A C3c mismatch with proof of a source change follows C6. An invalid or unreadable approval input at R2 gives **exit 8**.
  - A failed gate or admission check inside a restore gives **exit 9**, whether at W9, P2 or during a standalone drill.
  - A failure before commit leaves `published=0` and the versions tree untouched. C3a–C3c complete before C4 opens a staging file for that buffer.
- **Decoding.** Strict UTF-8 (`UTF8Encoding($false, $true)` after stripping an optional UTF-8 BOM; embedded NUL `\x00` is also rejected as a decode error). Invalid bytes, NUL or an unsupported encoding give **exit 8** (`§13`), unless `§4 W4 C2` shows the source changed under a torn read.
- **`team-memory.json` syntax.** After `C2` and `C3a` both pass (`0` secret hits), `team-memory.json` that fails JSON parsing and is stable on immediate re-read (`§4 W4 C3b`) is a **required-set failure** (**exit 3**, `§5` rule 3).
- **Match timeout:** 2 seconds per input and class, through `[regex]::Matches($text, $pattern, [Text.RegularExpressions.RegexOptions]::None, [TimeSpan]::FromSeconds(2)).Count`. A timeout is exit 8.
- **Output:** one count per class (`K1`–`K7`, `S1`–`S5`), a total and an error count. No match, line, line number, file name next to a hit, or exception text is ever written anywhere.
- A blocked run is never auto-redacted. Fixing memory goes through the owning bot via He.

**Class table (`K1`–`K6` and `S1`–`S5` byte-identical to r2/r4; `K7`, `$credKey` and `$harmlessPlaceholder` added in r5).**

```powershell
$credKey = '(?i)^(?:(?!(?:max|min|num|total|input|output|prompt|completion|cached|reasoning)[_-]?tokens?\b)[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|private[_-]?key|(?:access[_-]?|refresh[_-]?|auth[_-]?|bearer[_-]?|session[_-]?|id[_-]?|bot[_-]?|api[_-]?)?token|passw(?:or)?d|passwd|pwd|passphrase|credential(?:s)?)\z'
$harmlessPlaceholder = '(?i)^(?:null|nil|~|none|n/a|na|unset|empty|omitted|redacted|\[redacted\]|<redacted>|<placeholder>|<none>|<unset>|<omitted>|<empty>|<api[_-]?key>|<secret>|<token>|<password>|\*{3,}|\.{3})\z'

$gate = [ordered]@{
  K1 = '(?im)-----BEGIN[\x20]+(?:[A-Z0-9]+[\x20]+)*PRIVATE[\x20]+KEY-----'
  K2 = '(?im)\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[\w-]{30,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b'
  K3 = '(?im)\beyJ[\w-]{5,}\.eyJ[\w-]{5,}\.[\w-]{6,}'
  K4 = '(?im)\b(?:Bearer|Basic)[\t\x20]+(?=[A-Za-z0-9+/_=.-]*[0-9])[A-Za-z0-9+/_=.-]{16,}'
  K5 = '(?im)\b[a-z][a-z0-9+.-]*://[^/\s@:]+:[^/\s@]+@'
  K6 = '(?im)["'']?(?:[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|(?:access[_-]?|refresh[_-]?|auth[_-]?)?token|passw(?:or)?d|passwd|pwd|passphrase|private[_-]?key)["'']?[\t\x20]*[:=][\t\x20]*["'']?[A-Za-z0-9+/_-]{16,}'
  K7 = '(?im)(?:^|(?<=[\s,{(\[;?&]))["''`]?(?:(?!(?:max|min|num|total|input|output|prompt|completion|cached|reasoning)[_-]?tokens?\b)[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|private[_-]?key|(?:access[_-]?|refresh[_-]?|auth[_-]?|bearer[_-]?|session[_-]?|id[_-]?|bot[_-]?|api[_-]?)?token|passw(?:or)?d|passwd|pwd(?![\t\x20]*:[\t\x20]*(?:[A-Za-z]:[\\/]|/))|passphrase|credential(?:s)?)["''`]?(?:(?<=["''`])[\t\x20]*:[\t\x20]*(?:\r?\n[\t\x20]*)?|[\t\x20]*[:=][\t\x20]*)(?!(?:$|[\r\n#]|(?:""|''''|``|\{\s*\}|\[\s*\])(?=$|[\t\x20,;\r\n})\]#])|["''`]?(?:null|nil|~|none|n/a|na|unset|empty|omitted|redacted|\[redacted\]|<redacted>|<placeholder>|<none>|<unset>|<omitted>|<empty>|<api[_-]?key>|<secret>|<token>|<password>|\*{3,}|\.{3})["''`]?(?=$|[\t\x20,;\r\n})\]#])))(?:"(?:\\.|[^"\\\r\n])+"|''(?:\\.|[^''\\\r\n])+''|`[^`\r\n]+`|["''`][^\s,;\r\n})\]#]+|[^\s,;\r\n})\]#''"`]+)'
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
| `K1`–`K3`, `K5` | Role 1 :83–:85, :87 | unchanged from r1 |
| `K4` | Role 1 :86, tightened | 16+ characters, at least one digit |
| `K6` | Role 1 :88 labels, S5 value shape | kept for r2/r4 compatibility (16+ key-charset value) |
| **`K7` (new in r5)** | **`signoff-r4-role1.md` item 1** | **blocks any non-empty, non-placeholder value (any length ≥ 1, any character set, quoted/unquoted/unclosed-quote/structured, plus multi-line quoted JSON keys) on any recognized credential field (`$credKey`), while exempting `$harmlessPlaceholder`, empty literals (`""`, `''`, `{}`, `[]`), token-count keys (`max_tokens`, etc.), and bare working-directory (`pwd` + colon + drive/root path) prose; paired with `Test-JsonCredentialFields` at `C3b`/`W7`/`V6`**. See the [K7 amendment](design-r8-amendment-k7.md) for raw-text closer exceptions. |
| `S1`–`S5` | Role 2 r1 lines 76–80, byte-exact | separate classes since r2 |

**Pinned 10 harmless explanatory prose lines (`F10`, carried from `r2-string-checks.ps1:75-85`; 0 hits across all 12 classes `K1`–`K7`, `S1`–`S5`):**
1. `Rotated the token budget for the copy run to 4000 tokens.`
2. `The password field label stays as in the terminology table.`
3. `Bearer of the bad news: slice 3 was rejected in round 1.`
4. `api_key handling is described in providers.ts and never logged.`
5. `Secret: none; the review found no credential in the diff.`
6. `Use Basic authentication only on the mock server.`
7. `Token Plan keys are not rejected as a category.`
8. `See https://example.invalid/docs for the access key rotation guide.`
9. `pwd: D:\work\antigravity\businesshub-studio`
10. `The refresh token expires after 30 days according to the doc.`

## 4. Run procedure, modes and commit point

Windows PowerShell 5.1 and .NET only. Nothing is installed on the host. The steps run in three phases, in this order (Role 1 item 1):
- **Phase R** reads source and protected admission inputs only. **Nothing under `D:\omb-memory-backup\` is opened, read or created in Phase R**, including `run.lock`, `claims.log` and `runs.log`. R0–R4 write zero run-log lines. The process summary and exit result supply evidence for these exits (§13).
- **Phase W** is the first phase that may touch the backup root. `W1` acquires `run.lock`. Every run that acquires `run.lock` executes `P3` in a `finally` block before releasing `run.lock`, so **every failure in `W2`–`W10` and `P1`–`P2` writes its run line to `runs.log`** (unless `P3` itself cannot write `runs.log` or the process is terminated forcibly by the OS). Phase W ends at the commit point, `W10`.
- **Phase P** runs after `W6` (unchanged) or `W10` (committed). Failures in Phase P never undo `W10`.

The first failing step sets the exit code (§13). The source is never opened for writing, locked against the app, or renamed, in any phase.

### 4.1 Modes

| Mode | Steps run | File bodies opened | Backup root | `runs.log` lines written |
|---|---|---|---|---|
| `-DryRun -NamesOnly` (F20) | R0–R3 | **0**: enumeration of names only | not opened, not read, not created | **0** (stdout + exit code) |
| `-DryRun` (F22) | R0–R4 | source payload only, read-only, in memory (R4) | not opened, not read, not created | **0** (stdout + exit code) |
| normal (`-Trigger scheduled` or `-Trigger manual`) | R0–R3, W1–W10, P1–P3 | source payload, then the backup root | from W1 on | **1** for every run that acquires `W1` `run.lock` and completes `P3`; **0** if stopped at `R0`–`R3`, refused at `W1`, or faulted at `P3` (§13) |

- Each run that emits a result writes one stdout summary (`runId`, `trigger`, `stamp`, `phase`, `step`, `exit`, `published`, `version`, `logWritten`, `admissionFailures` and the other counts). Include `manifestSha256` whenever `published=1`. The summary includes zero memory text, filenames or exception messages.
- A dry run's exit code is the code of the steps it evaluated: `0`, `2`, `3`, `5`, `6` or `8`. It can never return `1` after `R0`, and never `4` or `9`.
- §5 rule 5 needs the previous version under the backup root. A dry run does not evaluate it and prints `guard5=notEvaluated`.
- After the authorized reviewer establishes the protected approval input (§14 step 4), the setup round uses `-DryRun -NamesOnly` for the live name counts (F20), then `-DryRun` for the read-only live probe (F22).

### 4.2 Steps

**Phase R: source only**

- **R0 Clock and arguments.**
  - Take one UTC reading for `<stamp>` (`yyyyMMddTHHmmssZ`, invariant culture) and retention. Set `runId` before validation from the host-local process instance: the current OS process ID and its UTC process creation time in ticks. Encode both as decimal integers separated by a hyphen. Use the same ID in the process result, run log and manifest. The process instance identifies the run independently of the second-resolution version stamp.
  - `-Trigger` is `scheduled` or `manual`; a dry run needs neither.
  - Invalid arguments give exit 1 (`logWritten=0`, backup root untouched).
- **R1 Enumerate names. No file is opened.**
  - Walk with `-LiteralPath` and an explicit queue only, per pinned workspace, plus `team-memory.json` at the root. A wildcard path combined with `-Recurse` is banned.
  - Apply §2 to every file and directory name. The walk enters only `memory\` and `memory\log\`.
  - A structural reject gives exit 8 (`logWritten=0`, backup root untouched).
  - Count `unknownWorkspaces`, `deniedInScope`, `offAllowlist`, `excludedDepth.threads` and `excludedDepth.other`.
  - Result: the candidate list `C` in ordinal path order, and the directory set `D` under rule DS (§1).
- **R2 Name gate.** Run §3 patterns on every relative path in `C` and `D`, then verify those names against the protected approvals and their parent closure. A pattern hit or missing name approval gives exit 2. An invalid or unreadable approval input, gate error or timeout gives exit 8. No source body or backup-root entry is opened at R2 (`logWritten=0`; F21, F51, F53).
- **R3 Required set by name.** Apply §5 rules 1, 2 and 4, and the absence part of rule 3, to the names in `C` and `D` only. No file body is opened. Failure gives exit 3 (`logWritten=0`, backup root untouched). `-NamesOnly` stops here.
- **R4 Dry-run probe** (`-DryRun` only; never in a normal run; Role 2 item 2).
  - For each candidate, run W4 steps C1–C3c in memory. A C3c mismatch uses its own read-only comparison and routes directly to C6 on a proven change.
  - For an approved buffer, replace staging (`C4`) and the post-stage check (`C5`) with one read-only source re-read. Compare its SHA-256, identity, length and `LastWriteTimeUtc` with `C1`. Admit the approved buffer to the dry-run capture set only if they agree.
  - Use the same retry and backoff as `C6`, and count would-be skips `K`.
  - After probing all candidates, evaluate §5 rules 1–4 on `S ∪ K` (and check whether `S` is empty).
  - Nothing is written anywhere. Print counts only and stop.
  - **Exit:** `2` or `8` as in C2–C3c, `3` for stable invalid team JSON at C3b or a §5 rules 1–4 failure on `S ∪ K`, `5` if `S` is empty, `6` for coverage gaps or a would-be skip, otherwise `0`.

**Phase W: backup root, up to the commit point**

- **W1 Exclusive run lock.** This is the first step that may create or open anything under the backup root.
  - Open `D:\omb-memory-backup\run.lock` with `FileMode.OpenOrCreate`, `FileAccess.ReadWrite` and `FileShare.None`, and hold it until `P3` finishes. If opening `run.lock` fails because another run holds it (or cannot be opened): exit 4 (`published=0`, `logWritten=0`; a lock-refused process never writes to `runs.log` without the lock).
  - Both the scheduled task (`-Trigger scheduled`) and the manual command (`-Trigger manual`) take this exact lock (§7). The task also sets `MultipleInstances IgnoreNew`.
  - Once `run.lock` is held, the remainder of the run executes inside `try { ... } finally { P3; release run.lock }`.
- **W2 Reclaim interrupted copies** (§4.3, `Test-Owned`), under the lock.
- **W3 Claim staging.** Claim and create `pending\p-<stamp>-<hex16>\` (§4.3), then `payload\`, then every directory in `D` under it.
- **W4 Per-file capture: decode, scan, parse, admit, stage, then re-read the source** (He decision 2). For each candidate in `C`, in order. A file gets at most **3 total capture attempts: the initial attempt plus up to 2 retries.** A comparison re-read within an attempt does not start another capture attempt.
  - **C1 Read.**
    - Open the source with `FileMode.Open`, `FileAccess.Read` and `FileShare.ReadWrite -bor FileShare.Delete`. This puts no lock on the app, and the source is never opened for write.
    - Record the identity (volume serial + file index from `GetFileInformationByHandle` on the open handle), the length and `LastWriteTimeUtc`.
    - Read all bytes into buffer `B`, compute `h1` = SHA-256(`B`), and close.
    - Source not found: the file is skipped with reason `vanished`. No retry.
    - A sharing violation or another read I/O error: this attempt failed (go to `C6`).
  - **C2 Decode strict UTF-8 only.**
    - Reject embedded NUL (`0x00`) and decode `B` as strict UTF-8 (BOM allowed). **Do not parse JSON here.**
    - On decode failure, re-read the source once and hash it:
      - if that hash differs from `h1`, the read was torn -> go to `C6`;
      - if it equals `h1`, the file has a stable decode error -> **exit 8** (`published=0`, `0` writes of `B`).
  - **C3a Raw-text content gate on decoded UTF-8 text `T`, in memory, before JSON parse, retry or staging write.**
    - Run §3 `$gate` (`K1`–`K7`, `S1`–`S5`) on `T`.
    - **Any hit -> exit 2 immediately (`published=0`, `bufferWrites=0`; never retries via `C6`, even if `team-memory.json` also has broken JSON syntax or is changing across reads).**
    - Any regex timeout or error -> **exit 8**.
  - **C3b Structured JSON parse and decoded-field content gate (`team-memory.json` only, in memory, before `C4`).**
    - Parse `T` as JSON. On JSON parse failure, re-read the source once and hash it:
      - if that hash differs from `h1`, the read was torn -> go to `C6`;
      - if it equals `h1` (with `C3a` already `0`), `team-memory.json` has stable invalid JSON -> **exit 3** (`published=0`, `bufferWrites=0`).
    - Walk the parsed JSON structure recursively: run `$gate` (`K1`–`K7`, `S1`–`S5`) on every decoded property name, decoded string value and `name=value` pair, and run `Test-JsonCredentialFields` (§3) on every `(name, value)` pair.
    - **Any hit -> exit 2 (`published=0`, `bufferWrites=0`).** Any regex timeout -> **exit 8**.
  - **C3c Exact-buffer admission.** Match the canonical relative path, byte length and `h1` against the protected approvals (§3) on every attempt. Only an exact match reaches C4.
    - On a miss, increment `admissionFailures` and keep `B` in memory. Reopen the same source path read-only with the C1 share mode and §2 structural checks. Compare the re-read SHA-256, identity, length and `LastWriteTimeUtc` with C1. Use this read for comparison only.
    - An observed difference goes to C6 with source-change evidence, before any staging write for that attempt. Confirmed disappearance uses the C1 `vanished` outcome. A structural reject gives exit 8. A matching read or a comparison I/O error without proof of change gives exit 2, `published=0`, with zero writes of `B`.
  - **C4 Stage.** Write `B` to `payload\<path>`, close, re-read the staged file and hash it as `hs`. If `hs` ≠ `h1`, that is a backup-side write fault: exit 8.
  - **C5 Re-read the source after staging.**
    - Reopen the source with the `C1` share mode. Compare identity, length and `LastWriteTimeUtc` with `C1`. Read all bytes and hash them as `h2`.
    - If everything is equal and `h2` = `hs` = `h1`, the file is **accepted**. `{class, workspace, path, bytes, sha256 = h1, lastWriteUtc}` and `B` are added to the source capture record `S`.
  - **C6 Retry or skip.**
    - Otherwise, delete this file's staged copy (if `C4` created one). The copy is inside the run's own claimed folder and has no reparse point.
    - After failed capture attempt 1 or 2, wait 0.5 s or 1 s respectively and retry from C1.
    - After failed capture attempt 3, skip this file as `changing-after-3-attempts` and continue with the next file. No staged copy of the skipped file remains. This applies to a proven source change at C3c or C5, including on the final attempt.
    - A capture read I/O error that persists through all 3 attempts uses the same reason. Capture read I/O errors alone supply no source-change evidence. C3c still requires proof of change to retry an unapproved buffer.
  - **C7 Late additions.** After the last candidate, re-walk the names only (`R1` rules, no file opened).
    - A file present now that is not in `C` is counted in `addedDuringRun=N`.
    - It is not part of this version; the next run picks it up.
    - This does not change the exit code.

  **The comparison that decides an attempt:** for an approved buffer, the staged SHA-256 (C4) must match the source SHA-256 after staging (C5), and source identity, length and `LastWriteTimeUtc` must agree with C1. For an unapproved buffer that has passed C3a–C3b, the read-only C3c comparison can establish a change and lead to C6. Only an approved buffer can be accepted.

  Each skip adds `{path, reason, attempts}` to `K`. Reasons are exactly `changing-after-3-attempts` (`attempts=3`) and `vanished` (the attempt on which absence was confirmed). Record in `fallbackNotePaths` only skipped Notes with reason `changing-after-3-attempts` whose three failed attempts each showed a source change and whose exact relative path is still present and passes the name and structure gates at C7. A persistent I/O error alone does not qualify. Keep this list sorted ordinally.
  - **A skipped file is left out of this run's snapshot. It is never filled in with a copy from an earlier version.**
  - Earlier versions stay in retention (§8) and remain restorable as they are, with `P2` protecting the last restorable copy of any skipped required file.
- **W5 Required set and count guard** (§5).
  - Rules 1–4 run on `S ∪ K` under §5's present rule.
  - Rule 5 runs against the newest verified version's manifest.
  - Failure: exit 3. If `S` is empty (every candidate skipped): exit 5.
- **W6 Decide and check fallback coverage for skipped required items (Role 1 item 2).**
  - Identify any required item missing from `S` because it was skipped as `changing-after-3-attempts` in `K`:
    - any missing `workspaces/<id>/MEMORY.md`;
    - missing `team-memory.json`;
    - `<notes-any>` if `S` has zero Notes while `K` has at least one Note counted present under §5. Only the exact relative paths in `fallbackNotePaths` can supply it.
  - Search existing versions newest first for verified physical copies (§9 V1–V6). Use the same path for each missing required file. For the Notes requirement, use only a path in this run's `fallbackNotePaths`. An unrelated or removed note cannot satisfy it.
  - Record missing items with no eligible physical copy in `unrestorableRequired`, sorted ordinally. For `<notes-any>`, W7 records that identifier and the eligible path list. P3 also reports the skipped paths and missing identifier.
  - `changed`: the sorted `(path, sha256)` set of `S`, the directory set `D`, the skipped path set or `fallbackNotePaths` differs from the newest verified version's.
  - `refresh`: not `changed`, and the newest verified version is older than 29 days (§8).
  - If neither holds: delete the run's own staging folder, append its `release` line, and set `published=0`. Skip `W7`–`W10` and `P1`, and go to `P2`.
- **W7 Finalise the manifest (Role 1 item 3 on r2).**
  - Build the manifest object (§6) with every field fixed now:
    - `createdUtc` = the `R0` stamp;
    - `runId` and `trigger` from R0;
    - `refresh` = the `W6` value;
    - the class and workspace counts;
    - the `R1`, `R2` and `W4` gate counts;
    - `excludedDepth`;
    - `dirs` = `D`;
    - `files`, `skipped`, `fallbackNotePaths`, `unrestorableRequiredCount`, `unrestorableRequired` and `addedDuringRun`.
  - Verify names against R2 approvals and verify every `files` tuple against the same approvals used at C3c. `fallbackNotePaths` must be a subset of the qualifying skips from C7. An approval miss gives exit 2. Populate no free-text fields from the source.
  - Serialise it once to its final bytes `M` (UTF-8, no BOM, LF). **After `W7` no field changes and `M` is never re-serialised.**
  - Run §3 (`$gate` and `Test-JsonCredentialFields`) on `M`. A hit gives exit 2. An error or timeout gives exit 8.
  - Then write `M` as `manifest.json`, re-read it, and compare its SHA-256 with SHA-256(`M`). A difference gives exit 8. After commit, report SHA-256(`M`) as `manifestSha256` in the process summary.
  - The bytes renamed at `W10` are `M`.
- **W8 Staging recheck and reconcile.**
  - Rerun §3 on every re-read staged file, including the exact tuple check. A hit or missing approval gives exit 2.
  - Then `Test-PublishSet -Source S -Skipped K -Manifest M -Staged <pending>` compares three sets: `S`, the parsed `M`, and an **independent `-LiteralPath` walk** of the staged `payload\`.
    - For each workspace and each class, the relative paths, lengths and SHA-256 values must be identical.
    - Directories are compared with `Test-DirSet` (§1).
    - Every path in `K` must be absent from staging and listed in `M`'s `skipped`.
  - On any difference: exit 9.
- **W9 Pre-publish drill (Role 1 item 2).**
  - When `unrestorableRequiredCount == 0` (either no required item was skipped, or existing `versions\` supply a Phase-V-valid physical copy for every skipped required item):
    - Run `bin\Restore-Drill.ps1 -Version <pending> -FallbackVersions <existingVersions>` (§9 Phase V, C and W) into `restore-tests\d-<stamp>-<hex16>\data\`, restoring `S` plus the Phase-V-verified fallback copies of any skipped required items and verifying the complete required set on disk.
  - When `unrestorableRequiredCount > 0` (a required item was skipped and no prior physical copy exists anywhere in `versions\` yet, e.g., `F50`):
    - Require V1–V6 to pass and the composite V7 validation to return exit 9 with the exact missing set calculated by W6.
    - Then verify the captured subset in `<pending>` (`V1`–`V6`, `Test-DirSet`, Phase C write to `restore-tests\d-<stamp>-<hex16>\data\`, Phase W per-file SHA-256 comparison with `S` and §3 re-scan) so every captured file is proven restorable before `W10` publishes the partial snapshot under He decision 2 (while `manifest.json` and `runs.log` explicitly flag `unrestorableRequired` as not yet restorable, and standalone `Restore-Drill.ps1` continues to fail with `exit 9`).
  - On any unexpected failure or mismatch: exit 9.
  - On success, delete the drill folder and append its `release` line (§4.3).
- **W10 Commit: rename (Role 1 item 4 on r2).**
  - Rename `pending\p-…\` to `versions\<stamp>\` on the same volume, in one operation.
  - If the name already exists, or the rename fails: exit 1 with `published=0`, and nothing is replaced.
  - **The successful return of this rename is the commit point.** From that moment the run holds `published=1` and `version=<stamp>`. No later step can change either value.

**Failure before the commit (`R0`–`W10`).**
- `published=0`, and the `versions\` tree is unchanged.
- If the failure occurred in `R0`–`R3` (or `R4` in `-DryRun`), nothing under `D:\omb-memory-backup\` was opened or created (`logWritten=0`).
- If the failure occurred at `W1`, `run.lock` was not acquired (`logWritten=0`).
- If the failure occurred in `W2`–`W10` (under `run.lock`), the run deletes its own claimed `pending\` and drill folders with the §4.3 per-entry link checks, appends their `release` lines, and **proceeds to `P3` in `finally` to write this run's failure line to `runs.log`** before releasing `run.lock` (if cleanup fails, open claims remain for the next `W2` reclaim).
- So a failed `W2`–`W10` run that finishes cleanup leaves `0` entries under `pending\` and `restore-tests\` and records `1` failure line in `runs.log` (unless `P3` itself faults).
- Exit 0 and exit 6 are not failures.

**Phase P: after `W6` / `W10` (failures here never undo the commit)**

- **P1 Release** (when `W10` ran). Append `release <p-name>` to `claims.log`.
  - If this fails: record exit 1 (`published` stays `1`), skip `P2`, and run `P3` in `finally`.
  - The open claim then names a folder that no longer exists; `W2` and §11 ignore such claims, and the next `W2` appends its `release` line.
- **P2 Retention and last-restorable-copy guard** (§8; Role 1 item 2). Runs after every run that reached `W6` without failing (and passed `P1` if `W10` ran).
  1. Partition all existing versions `AllV` under `versions\` using the `R0` clock reading into the proposed kept set `R_keep` (newest version `V_newest`) and the expired deletion candidates `E` (§8). Count `overdueBefore = |{v ∈ AllV : age > 30 days}|`.
  2. **Pre-prune restorable-set verification:** run `bin\Restore-Drill.ps1 -Version V_newest -FallbackVersions (R_keep \ {V_newest}) -ValidateOnly` (§9). During this in-memory check and the E check below, restrict the persisted `fallbackNotePaths` further to the same paths eligible in the current run's C7 inventory. An unchanged backup keeps that eligibility list identical by W6.
     - If `V_newest` fails `V1`–`V6` or structural/manifest checks: **stop pruning (`pruned=0`), set `overdue = overdueBefore`, keep `published` unchanged, and set exit `9`** (then proceed to `P3`).
     - If `V7` fails because one or more required items missing from `V_newest.files` have **no** Phase-V-valid physical copy in `R_keep`:
       - Test whether `AllV` (`E`) holds a Phase-V-valid physical copy of any such required item:
         - **Last-copy protection triggered (`pruneBlockedLastCopy=1`):** if `E` holds the last restorable copy, **stop pruning immediately (`pruned=0`, zero versions deleted)**, set `pruneBlockedLastCopy=1` and `overdue = overdueBefore`, keep `published` unchanged (`1` if `W10` committed, `0` if unchanged), and **set exit `9`** (`§10 F49`).
         - **Zero copies have ever existed (`unrestorableRequiredCount > 0` and `E` holds no copy either):** if `E` is non-empty, hold pruning as well (`pruned=0`, `overdue = overdueBefore`) so history is untouched until a full required set is captured; if `E` is empty (e.g., first backup `§10 F50`), `pruned=0`, `overdue=0`, and exit stays `6` with `unrestorableRequired` explicitly reported in `manifest.json` and `runs.log`.
  3. Only when step 2 passes with zero missing required items across `R_keep`: delete the versions in `E` one at a time. Immediately log each successful deletion as `pruned <stamp> <runId> <trigger>` in `runs.log`.
  4. A deletion error stops further pruning: set exit `1`, set `overdue` to the count of remaining `> 30 d` versions, and keep `published` unchanged. Versions already deleted stay deleted with their deletion lines recorded.
- **P3 Log (`finally` for every run that acquired `W1` `run.lock`).**
  - Append and flush exactly one run line to `runs.log` (§13), set `logWritten=1`, emit the stdout summary line, and release `run.lock`.
  - If writing or flushing `runs.log` fails: `published` stays unchanged (`1` if `W10` succeeded, `0` otherwise), `logWritten=0`, exit code becomes `1` (if it was `0` or `6`; an earlier non-zero failure exit code is preserved on stdout alongside `logWriteFailed=1`, or exit `1` when `W10`/`P2` had succeeded as in `F52`), emit the stdout summary line, and release `run.lock`.

**Publication, integrity and missing-log reconciliation (F46, F51, F52, F55).**

1. Establish the observed process instance and expected trigger. For manual runs use the launched process and its stdout summary and exit result. For a scheduled run, use task-instance evidence that identifies the exact child process instance and its action/completion result. §13 defines the minimum evidence. Match both `runId` and `trigger` in each run line and manifest. Timestamp and version counts are corroboration only.
2. If there is no valid, uniquely matched run line, report `logMissing=1`. A proven pre-lock exit reports `published=0` from that process result. A same-stamp version owned by another run has no bearing on this result. For a post-lock exit or termination, inspect committed version directories for exactly one manifest with this run ID and trigger.
3. Confirm a committed version only under `versions\`, with the folder stamp equal to the manifest's `createdUtc`, an exact identity match and a valid V1–V6 check (§9) covering manifest shape, paths, admitted payload bytes and hashes. Compare the manifest SHA-256 with the process evidence when available. A W10 commit receipt with a failed disk check preserves the known publication fact and reports the integrity failure. With neither a verified version nor an attributable process outcome, report publication as unknown. A matching directory with failed integrity checks cannot establish a verified publication by itself.
4. Report restore completeness independently by applying V7 to the integrity-checked version. Include `unrestorableRequired` from its manifest and the standalone drill's `missingRequired` result. An attributable, intact partial snapshot can therefore report `published=1, logMissing=1, missingRequired=1` and standalone exit `9` (F55). Use the matched process or scheduler exit result when available.
5. If the process instance or expected trigger cannot be proved, report `logMissing=1`, `attribution=unknown` and `published=unknown` for this run. Keep any task result separately as scheduler evidence. In a controlled fixture, corroborate the result with `delta = published − pruned` using only deletion lines for that run ID and trigger.

A version this run published is never deleted or renamed by this run's own failure handling. It stays visible.

**Why the reads do not block.** The source is opened read-only with `FileShare.ReadWrite | Delete`, so the app's writes and its replace-by-rename always succeed. Holding `FileShare.Read` would deny them. The run never writes to, locks or renames a source file.

**Residual.**
- Each published file is verified unchanged across its own copy window.
- A version can mix files captured a few seconds apart, so application-level changes spanning several notes are not verified as a set.
- A skipped file is missing from that version only. If an earlier version holds a verified copy, `P2` refuses to prune the last restorable copy (`F49`); if no version has ever captured a skipped required file, `manifest.json` and `runs.log` explicitly flag `unrestorableRequired` (`F50`) and `Restore-Drill.ps1` fails (`exit 9`) until a run captures it.

### 4.3 Interrupted copies: one naming and ownership rule (also used by §11; Role 1 item 5 on r2)

| | Staging | Drill |
|---|---|---|
| Created as | `pending\p-<stamp>-<hex16>\` | `restore-tests\d-<stamp>-<hex16>\` |
| Name regex (case-sensitive) | `^p-\d{8}T\d{6}Z-[0-9a-f]{16}\z` | `^d-\d{8}T\d{6}Z-[0-9a-f]{16}\z` |

- `<stamp>` is the run's `R0` stamp. `<hex16>` is 8 bytes from `RNGCryptoServiceProvider` in lowercase hex. The folder is created only after its absence is confirmed.
- **Claim before create.**
  - Under the lock, the run appends `claim <name>` to `D:\omb-memory-backup\claims.log` and flushes it, then creates the folder.
  - When the folder is consumed (renamed into `versions\`, or deleted), the run appends `release <name>`.
  - `claims.log` holds only these names, never memory text or file names.
- **Ownership test `Test-Owned`** (one definition, used by `W2` and §11). A child of `pending\` or `restore-tests\` is owned only if all of these hold:
  - it is a direct child of that folder;
  - its name matches that folder's regex;
  - `claims.log` has an open claim for it (more `claim` lines than `release` lines);
  - it has no reparse point on itself, on any entry inside it, or on any ancestor up to `D:\omb-memory-backup\`.
- Owned folders are deleted. The delete checks for reparse points entry by entry and never follows a link. After the delete, the run appends `release <name>`.
- Any other child is left untouched. It is counted as `foreignPending=N` or `foreignDrill=N` in `runs.log` (count only) and is shown at He's check.
- An open claim whose folder no longer exists (the trace of a `P1` failure) is not an ownership candidate. `W2` appends its `release` line.
- `versions\<stamp>` names match neither regex, so published versions can never be reclaim candidates.

## 5. Required set and count guard (backup capture side, relative)

- Rules 1, 2 and 4, and the absence part of rule 3, run first by name at `§4 R3`. No body is opened there.
- Rules 1–4 also run on `S ∪ K` at `§4 R4` (`-DryRun`), and rules 1–5 run at `§4 W5` on the source capture record `S` and the skip list `K`.
- **The backup-side present rule (per-file skip rule preserved; He decision 2).** During backup (`R4` and `W5`), a file skipped as `changing-after-3-attempts` exists in the source, so it counts as present so that one actively written file does not abort capturing the remaining stable files. A file skipped as `vanished` is absent. (**Important:** §9 `Restore-Drill.ps1` does **not** treat a skipped required file as present without an actual Phase-V-verified physical copy; see §8 and §9 `V7`.)

| # | Rule | Exit |
|---|---|---|
| 1 | Any of the 10 `MEMORY.md` files is absent | 3 |
| 2 | Any of the 10 `memory\` folders is absent | 3 |
| 3 | `team-memory.json` is absent, or decodes as UTF-8 and passes `C3a` (`0` secret hits) but does not parse as JSON (stable on re-read, `§4 W4 C3b`) | 3 |
| 4 | The Notes class (`memory/*.md` plus `memory/log/*.md`, present per the rule above) is empty across all ten folders, on the first run and on every run | 3 |
| 5 | A previous published version exists, and `2 × total < previous total` or `2 × notes < previous notes`, where total and notes count present files (integer arithmetic; exactly 50% passes, below 50% fails) | 3 |
| — | `S` is empty: every candidate was skipped | 5 |
| — | A stable decode error, a staging write fault, a regex timeout or a structural reject | 8 (§13) |

- A workspace whose `memory\` folder exists but is empty is valid, provided rule 4 holds across all ten.
- **First run under r4/r5.** Rule 5 compares only those previous manifest paths that match `$allowedFile`. A drop caused only by the narrower OQ5 scope therefore never trips rule 5.
- **Loss against the previous inventory.**
  - Paths in the previous manifest that are now absent and not skipped are counted as `removedSincePrevious=N` (count only).
  - A removal that stays within rule 5 publishes.
  - A removed note is never put back from an older version.

## 6. Location, access and manifest

- **Root:** `D:\omb-memory-backup\`, outside the source data root and outside the git top level `D:\work\antigravity`.
- **Layout:**
  - `bin\WS3-Gates.ps1`, `bin\Backup-BotMemory.ps1`, `bin\Restore-Drill.ps1` (pinned copies, §7);
  - `versions\<stamp>\`, holding exactly `manifest.json` and `payload\`;
  - `pending\p-…\` and `restore-tests\d-…\` (§4.3);
  - `run.lock`, `runs.log`, `claims.log`.
- **Access list:** inheritance off. Full control only for the run account and the designated restore administrator. Until Ryan names a restore administrator (OQ2), the default is the run account alone.
- **Setup checks, recorded in the setup report:**
  - free space on D:, at least 500 MB;
  - BitLocker protection state of D: (Shell property, no elevation);
  - whether C: and D: share a physical disk (`Get-Partition`).
- **Manifest (`schema=3`)**, finalised once at §4 W7:
  - `createdUtc` (the R0 stamp, equal to the published version folder name), `runId` (R0 process instance) and `trigger` (`scheduled` or `manual`);
  - `refresh` (the `W6` value);
  - `fileCount`;
  - `classCounts` (standing, notes, logs, team) and `perWorkspace` `{id: {standing, notes, logs}}`;
  - `gate`:
    - the `R1` path counts and the `R2` and `W4` content counts (one per class `K1`–`K7` and `S1`–`S5`, total, errors);
    - plus `deniedInScope`, `offAllowlist`, `unknownWorkspaces` and `excludedDepth` `{threads, other}`;
    - the `W7` scan of `M` cannot be recorded inside `M`, so it goes to `runs.log` as `manifestGate`;
  - `dirs`: the sorted set `D` under rule DS (§1);
  - `files`: an array of `{path, bytes, sha256, lastWriteUtc}`;
  - `skipped`: an array of `{path, reason, attempts}`, sorted by path (empty when nothing was skipped);
  - `fallbackNotePaths`: sorted canonical paths from C7, each present in `skipped` as `changing-after-3-attempts` and eligible under §4 W4;
  - `unrestorableRequiredCount` and `unrestorableRequired`: sorted required identifiers (`workspaces/<id>/MEMORY.md`, `team-memory.json` or `<notes-any>`) with zero eligible verified physical copies at W6;
  - `addedDuringRun`.

  Paths are relative to `$r`. For `dirs`, they are relative to the payload root, which mirrors `$r`. All paths use `/` and are sorted ordinally. Every comparison normalises `\` to `/` first.

## 7. Schedule, task and script (He decision 1; Role 1 item 3 & Role 2 item 1)

- **Task:** `OpenMausBot-MemoryBackup` at task path `\`.
- **Trigger: one run a day at 03:00 Jakarta time, which is 20:00 UTC on the previous UTC day.**
  - There is exactly one trigger. It is created with `New-ScheduledTaskTrigger -Daily -DaysInterval 1 -At ...` and then given an explicit `StartBoundary` of `<setup date>T20:00:00Z`, with the `Z` suffix.
  - Jakarta has no daylight saving time, so the local time never moves.
  - A run missed while the computer is off starts when the computer is next available (`-StartWhenAvailable`).
- **Manual on-demand run (unified before and after task enablement; closes `signoff-r4-role1.md` item 3 & `signoff-r4-role2.md` item 1).**
  - **Both before and after the scheduled task is enabled**, an on-demand manual backup always invokes the pinned script directly under the run account with `-Trigger manual`:
    `& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger manual`
  - Capture this invocation's stdout by assigning the command's output to a variable (prefix the unchanged command with `$summary = `). Read `$LASTEXITCODE` immediately after the call and compare it with the stdout summary's `exit`. Require exactly one summary, `trigger=manual`, and a full `runId` equal to the launched child's PID and UTC process creation time in ticks (§4.2 R0). For attribution, corroborate both values with process creation evidence for this invocation, joined by the launching PowerShell process and the pinned executable and arguments. If that join is missing or ambiguous, apply §4.2's unknown-attribution rule. Reserve `Start-Process -PassThru` for the F51/F52 fault fixtures.
  - `Start-ScheduledTask` executes the task's registered `-Trigger scheduled` action verbatim and therefore **must not** be used as the manual entry point (if `Start-ScheduledTask` is invoked during scheduler testing, it is a scheduled-trigger test and writes `trigger=scheduled`).
  - Both entry points (the scheduled task action passing `-Trigger scheduled` and the direct manual command passing `-Trigger manual`) execute the exact same hash-pinned `D:\omb-memory-backup\bin\Backup-BotMemory.ps1` and contend on the exact same `§4 W1` exclusive `D:\omb-memory-backup\run.lock` (`exit 4` on overlap).
- **Settings:** `-StartWhenAvailable`, `-MultipleInstances IgnoreNew`, `-ExecutionTimeLimit` 30 minutes.
- **Principal:** the current Windows user, `-LogonType Interactive`, `-RunLevel Limited`. No stored password, no S4U and no elevation.
- **Action:** `New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument '-NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger scheduled'`.
- **Execution policy, conditional.** If the effective policy is `RemoteSigned`, `Unrestricted` or `Bypass`, the action and manual command carry no `-ExecutionPolicy` flag. If it is `Restricted` or `AllSigned`, setup stops and reports (OQ3).
- **Registration:** `Register-ScheduledTask` without `-Force`. If a task with that name exists, setup stops.
- **Script pinning:** the reviewed sources are `artifacts\ws3-bot-memory-2026-12-02\backup\{WS3-Gates,Backup-BotMemory,Restore-Drill}.ps1`, written in the setup round. All three copies under `bin\` must have the approved SHA-256.
- **Setup read-back and trigger verification (F39):**
  - the trigger count is `1`;
  - its `StartBoundary` ends in `T20:00:00Z`;
  - `DaysInterval` is `1`;
  - `NextRunTime`, converted to Jakarta time, shows `03:00`;
  - the registered action passes `-Trigger scheduled`, plus `StartWhenAvailable`, `MultipleInstances IgnoreNew`, `RunLevel Limited`, and `Get-FileHash` of all three `bin\` scripts;
  - fixture runs verify separately that the scheduled-action entry records `trigger=scheduled`, the unified manual command (`-Trigger manual`) records `trigger=manual`, and both share `run.lock` (`F19`).
- **Enablement order:** register disabled, run the first backup via the manual command (`-Trigger manual`), pass the standalone §9 drill (`exit 0`, which requires `unrestorableRequiredCount=0` and all required files physically present) and all §10 fixtures, then enable.

## 8. Retention and last-restorable-copy protection (enforced at P2 of every run that reached W6)

> **Keep every verified version from the last 7 days. For older versions, keep only the newest verified version of each UTC day. Delete versions older than 30 days only after confirming that the retained version set still holds a verified physical copy of every required file.**

Ages are `now − createdUtc`, using the single `R0` clock reading. The clock can be injected with `-NowUtc` for fixtures only. The script refuses that switch when the source root is the live data root.

- **Precise age rule (partitions `AllV` into `R_keep` and `E`).**
  - A version with `age ≤ 7 days` is in `R_keep`.
  - A version with `7 < age ≤ 30 days` is in `R_keep` only if it is the newest version of its UTC day among the versions older than 7 days; older same-day versions are in `E`.
  - A version with `age > 30 days` is in `E`.
- **Refresh before expiry.**
  - If content is unchanged and the newest verified version is older than 29 days, `W6` sets `refresh`.
  - The run then publishes a fresh version from the current capture through `W7`–`W10`: manifest finalised with `refresh=true`, reconcile, drill, commit.
  - Only then does `P2` evaluate pruning. A current restore point therefore always exists before old ones go.
- **Pre-prune restorable-set and last-copy guard (`§4 P2` step 2; closes `signoff-r4-role1.md` item 2).**
  - Before deleting **any** version in `E`, `P2` runs `Restore-Drill.ps1 -Version V_newest -FallbackVersions (R_keep \ {V_newest}) -ValidateOnly` (§9 Phase V).
  - Require V1–V6 for `V_newest` and an eligible verified physical copy in `R_keep` for every missing required item. For Notes, use only the same skipped path allowed by §4 P2 and §9 V7.
  - **If pruning `E` would delete the last restorable physical copy of any required item (`pruneBlockedLastCopy=1`):** `P2` **aborts pruning (`0` deletions)**, leaves every version in `E` intact on disk, keeps any newly published version in `versions\`, records `pruneBlockedLastCopy=1` and `overdue=|{v ∈ AllV : age > 30 days}|` in `runs.log`, and exits **`9`** (`F49`).
  - **If a required item was skipped on the first backup and has never had a physical copy in any version (`unrestorableRequiredCount > 0`):** no copy exists in `E` to lose (and if `E` is non-empty on a later run, `P2` likewise holds pruning with `overdue=N`), while `manifest.json` and `runs.log` explicitly report `unrestorableRequiredCount` and `unrestorableRequired` so the operator sees immediately that the path is **not yet restorable** (`F50`).
- **If the refresh or its drill fails** before the commit:
  - nothing is pruned, and every existing version stays byte-identical;
  - the run logs `overdue=N` (versions older than 30 days) at `P3`;
  - it exits with the failing step's code, with `published=0`.
- **Prune mechanics.** Only folders directly under `versions\` qualify. Their names must match `^\d{8}T\d{6}Z\z`, they must contain `manifest.json`, and they must have no reparse point. Each deletion is followed immediately by its run-attributed deletion line (§4 P2).
- **Worst case under the daily schedule (closes `signoff-r4-role2.md` item 3).** The scheduled run publishes at most one version per UTC day. Evaluated at `now = createdUtc` of the latest daily version, `age ≤ 7 days` keeps ages `0..7` days inclusive (**`8`** versions) and `7 < age ≤ 30 days` keeps one version per UTC day for ages `8..30` days inclusive (**`23`** versions), giving **`8 + 23 = 31` versions** (plus any changed manual runs from the last 7 days, and any overdue versions temporarily held by `pruneBlockedLastCopy=1`). At the r1 observed payload size (~1.08 MB), `31` versions take about **`34 MB`**, plus about `1.1 MB` per extra manual or held version.
- **Forget requests.** Older versions still hold material a bot was later told to forget. The owner reviews which versions are affected and authorises what to do with them.

## 9. Restore (drill and manual); required-file completeness and content verified before any write

`bin\Restore-Drill.ps1 -Version <path> [-FallbackVersions <path[]>] [-ValidateOnly]` is used:
- as a standalone drill (`-FallbackVersions` omitted: **must** restore a complete required set from `<Version>` alone, or fail with `exit 9`);
- during setup enablement (§7 / §14 step 6, standalone on the first backup: **must** exit `0`);
- before pruning (`§4 P2`, `-FallbackVersions (R_keep \ {V_newest}) -ValidateOnly`: verifies `R_keep` holds a complete Phase-V-valid required set before any expired version in `E` can be deleted);
- before publish (`§4 W9`, composite drill with existing `versions\`, or snapshot verification after confirming `-ValidateOnly` returns `9` when `unrestorableRequiredCount > 0`);
- as the required precondition of a manual restore.

**Phase V: validate, all in memory, before anything is written.** Each check adds to a counter.
- **V1** `manifest.json` is a regular file.
  - It is not a directory, its only stream is `:$DATA`, and there is no reparse point on it, on the version folder or on any ancestor up to `D:\omb-memory-backup\`.
  - Read it once, decode it as strict UTF-8 and parse it.
- **V2** Run §3 (`$gate` and `Test-JsonCredentialFields`) on the manifest bytes. Load the protected approvals as in §3 before validating any payload. An invalid or unreadable approval input increments `admissionFailures` and returns exit 9 with zero target entries. This applies in W9, P2 and a standalone drill.
- **V3** Check the manifest contents:
  - `schema` = 3, and `fileCount` = the size of `files`;
  - Validate the R0 format of `runId`, enum values for `trigger`, and stamp format for `createdUtc`. For a committed version, require the folder stamp to equal `createdUtc`. Versions missing r6 admission or identity metadata cannot supply a verified fallback and trigger the existing fail-closed pruning guard.
  - every `path` in `files` and `skipped` is unique across both (`OrdinalIgnoreCase`), matches `$allowedFile`, does not hit `$deny`, and passes the §2 structural rejects;
  - every `skipped.reason` is `changing-after-3-attempts` (`attempts=3`) or `vanished` (`attempts` is an integer from 1 through 3). `fallbackNotePaths` is unique, sorted ordinally and contains only exact Note paths present in `skipped` with reason `changing-after-3-attempts`;
  - `unrestorableRequiredCount` = the size of `unrestorableRequired`;
  - `dirs` satisfies rule DS conditions (b), (c) and (d) (§1). Require the fixed manifest fields and types in section 6. Compare classCounts and perWorkspace with files.
- **V4** An independent `-LiteralPath` walk of `payload\` gives the same file set as `files`, and no `skipped` path is present. Its directory set passes `Test-DirSet` against `dirs`, including condition (a).
- **V5** Read each payload file once into memory. It must be a regular file with `:$DATA` only and no reparse point. Its length and SHA-256 must equal the manifest's, and its bytes must decode as strict UTF-8 (no NUL).
- **V6** Scan each V5 buffer with §3, including strict JSON parsing and decoded field checks for `team-memory.json`, and require an exact protected approval for its path, length and SHA-256. Verify approved names and scan all paths in `files`, `skipped` and `dirs`. This applies separately to each fallback version. Outputs use only the verified buffers.
- **V7 Required-set completeness on actual verified copies (closes `signoff-r4-role1.md` item 2 & He drill criterion).**
  - **A skipped file is NEVER counted as present by name alone in `V7`.** Every required item must be satisfied by an actual in-memory verified buffer:
    1. All 10 `workspaces/<id>/MEMORY.md` files;
    2. Root `team-memory.json`, parsed as valid JSON from its verified buffer;
    3. All 10 `workspaces/<id>/memory` directories in `dirs` (§5 rule 2);
    4. At least 1 Note (`workspaces/<id>/memory/*.md` or `workspaces/<id>/memory/log/*.md`) with a verified buffer.
  - **Single-version drill (`-FallbackVersions` omitted):** every item in (1)–(4) must be physically present in `<Version>`'s own `V5` buffers. **If any required file (or all Notes) was skipped or is missing from `<Version>`, `missingRequired` is incremented, `unrestorableRequired` counts are printed, and `Restore-Drill.ps1` fails with `exit 9` (`0` target entries created).**
  - **Composite drill / pre-prune check (`-FallbackVersions` supplied):** for a missing required file listed as `changing-after-3-attempts`, search for the same path only. When `<Version>` holds zero Notes, the only candidate Note paths are the primary manifest's `fallbackNotePaths`, which records the C7 source check at capture. P2 also applies its current-run restriction (§4). Search fallback versions newest first by `createdUtc` and, for multiple eligible Notes in the same version, pick the first eligible path in ordinal order. Validate each selected fallback version with V1–V6 and bind only the required verified buffers as `F_sup`. Report the missing identifier and exit 9 with zero target entries if any required item remains unsatisfied. A standalone historical restore uses the selected snapshot's C7 record and the manual restore forget-request review below.

Any non-zero counter in `V1`–`V7` means **exit 9, and no target folder is created.** Include `admissionFailures` in the drill result even when Phase V stops the drill. With `-ValidateOnly`, the script stops here and returns `0` on pass or `9` on failure.

**Phase C: copy.**
- Claim and create the target (§4.3 for drills) only after confirming it does not exist.
- Create every `dirs` entry (plus `workspaces/<id>/memory/log` if a fallback Note from `F_sup` sits under `memory/log`), then write `<Version>`'s **`V5` buffers** and any bound fallback buffers from **`F_sup`**. Nothing is re-read from disk.
- Write the default stream only. A drill target is always outside live memory.

**Phase W: independent check of the result, with per-file hash comparison** (He decision 4).
- Walk the target with `-LiteralPath`.
- Report `files`, `dirs`, `verifiedHashes`, `missingRequired`, `missingOrMismatch`, `unlisted`, `excludedPaths`, `offAllowlist`, `altStreams`, `reparse`, `contentHits`, `contentErrors`, `admissionFailures`, `fallbackSupplied` and `skippedInVersion`. Repeat §3 on the restored bytes, including exact admission at the same relative paths and decoded field checks on `team-memory.json`.
- **Pass** requires all of the following. Otherwise: **exit 9**.
  - `files` = `verifiedHashes` = (`fileCount + fallbackSupplied`) > 0;
  - all 10 `MEMORY.md` files, valid-JSON `team-memory.json`, and ≥ 1 Note are physically present and hash-verified in the target (`missingRequired = 0`);
  - `Test-DirSet` passes for the walked directory set against the expected directory set;
  - every other error/hit count (`missingOrMismatch`, `unlisted`, `excludedPaths`, `offAllowlist`, `altStreams`, `reparse`, `contentHits`, `contentErrors`, `admissionFailures`) is `0`.

The script prints counts only.

**Manual restore** into the data root is outside this design's automation. It needs all of the following:
- Ryan's explicit go each time;
- the app stopped;
- a review of the forget requests made after the target version's (and any fallback version's) `createdUtc`;
- **a Phase V pass (`exit 0`, including `V7` `missingRequired = 0` and full §3 content/credential-field checks) in the same session on `-Version <target>` (plus explicit operator-named `-FallbackVersions` for any path in `<target>`'s `skipped`), copying only the in-memory `V5`/`F_sup` buffers;**
- if a required path has `unrestorableRequired` across all retained versions (`0` physical copies exist anywhere), `Phase V` returns `exit 9` and manual restore of that version set is **blocked** until the operator explicitly authorises partial recovery with full awareness of the missing path.

A version (or fallback version) that fails `V1`–`V7` cannot meet this precondition.

## 10. Setup-round fixtures (synthetic trees only, never live memory)

**Snapshot definitions:**
- **Tree hash:** the SHA-256 of the sorted `path|sha256` list of all files under a folder (by default `versions\`), taken before and after.
- **Root snapshot:** the SHA-256 of the sorted list of every directory path plus every `path|sha256` file entry under the fixture backup root. It includes `claims.log`, `runs.log` and `run.lock`, and whether each one exists.
- **Entries left:** children under `pending\` or `restore-tests\`, or files in a restore target, after the run ends.
- **Version delta:** `count(versions\ after) − count(versions\ before)`.

Each result is reported as `(exit, published)`. Unless a row says otherwise, every failing case leaves the `versions\` tree hash unchanged and `0` entries left. The F53 post-commit P2 case is an exception to the unchanged-tree default. Provide independent reviewer approvals for every benign fixture input expected to stage, including each benign variant read on a retry. Withhold approval where a fixture tests admission. Take fixture-only snapshots outside the tested process. Origin labels:
- `r1-k`: Role 1's round 3 item `k` on r1.
- `RI-k`: Role 1's item `k` on r2.
- `fix k`: He's fix `k`.
- `D k`: He's decision `k`.
- `R4-R1-k` / `R4-R2-k`: Role 1's / Role 2's sign-off item `k` on r4 (§18).
- `R5-R1-k`: Role 1's sign-off item `k` on r5.

| # | Fixture | Expected | Origin |
|---|---|---|---|
| F1 | First run, Notes empty in the source | (3,0) at R3; backup root not opened (`logWritten=0`) | r1-4 |
| F2 | `team-memory.json` absent | (3,0) at R3; backup root not opened (`logWritten=0`) | r1-8 |
| F3 | `team-memory.json` valid UTF-8, `0` secret hits (`C3a`), not valid JSON, stable on re-read — tested in both normal mode and `-DryRun` | normal: `(3,0)` at `W4 C3b` (`bufferWrites=0`, `runs.log` gets `1` `exit=3` line); `-DryRun`: exit `3` at `R4`, root snapshot unchanged (`0` opens) | r1-8, R4-R2-2 |
| F4 | One `MEMORY.md` absent | (3,0) at R3; backup root not opened (`logWritten=0`) | — |
| F5 | Total below 50% of the previous version | (3,0) at W5 | — |
| F6 | Extra unlisted GUID folder, changed content | (6,1), `unknownWorkspaces=1`, folder never opened | r1-8 |
| F7 | Root: `config.json`, `config.json.bak.1`, `.env`, `.env.local`, `hook-tokens\x`, `providers\x`, `sessions.json`, `x.db`, `x.db-wal`, `x.db-shm`, `x.db-journal`, `x.db3`, `checkpoints\x`, `x.pem`, `id_ed25519`, `memory-journal\x` | 0 read, 0 staged | r1-1, D 3 |
| F8 | Directly in an allowed `memory\` and in `memory\log\`: the F7 names with `.md` appended, plus `x.db-journal.md`, `x.db3.md`, `log\x.db-journal.md`, `log\x.db3.md`, `a.db\n.md`; controls `normal.md`, `log\normal.md` | 0 excluded read, 0 excluded staged, controls published, exit 6 with `deniedInScope` ≥ 1 | r1-1, D 3 |
| F9 | Runtime-built synthetic positives: (a) one per class `K1`–`K7` and `S1`–`S5` in a note body, including for `K7` both a structured credential field (`JSON`/`YAML` short/symbol non-empty value) and an explicitly labelled text assignment (`label = value` and `label: value` with short/symbol values); (b) `team-memory.json` with a short non-empty credential property and separately with a `\uXXXX`-escaped secret (`C3b`); (c) malformed-JSON `team-memory.json` containing a synthetic secret, both stable and rewritten on each read (`C3a` before parse/retry) | every subcase exits `(2,0)` at `C3a` or `C3b` **before `C4`** (`bufferWrites=0`, positive never written to any staged file, `0` entries left, `versions\` tree hash unchanged; `-DryRun` exits `2` at `R4` with root untouched) | r1-3, RI-2, D 3, R4-R1-1, R4-R2-2 |
| F10 | The 10 pinned harmless explanatory prose lines (§3 lines 1–10) in a note body | gate total `0` across all 12 classes (`K1`–`K7`, `S1`–`S5`), `(0,1)` end-to-end | r1-3, R4-R1-1 |
| F11 | One Note starts with approved bytes, then changes on every source comparison. On attempts 2 and 3 its capture bytes are unseen, harmless and unapproved. A different Note has an approved stable change. | (6,1). Instrument exactly three C1 attempts for the changing Note, zero writes of either unapproved variant and no staged copy of that Note at W7. The relative path is logged in `manifest.json` `skipped` and `runs.log` as `<path>\|changing-after-3-attempts\|3`. The stable changed Note is published and its W9 drill restore SHA-256 matches the source. | fix 2, fix 3, RI-2, D 2 |
| F12 | A note added after enumeration | (0,1) when other content changed; `addedDuringRun=1`; the new note is not in this version; the next run publishes it | fix 3 |
| F13 | No change, newest version 1 day old | (0,0), P2 ran, 0 entries left | r1-6 |
| F14–F18 | Drill: payload altered, required/listed file deleted, extra `.env`, case-duplicate path, junction `payload\` subfolder | exit 9; F17–F18 (and missing required file) fail in Phase V with no target | D 4, R4-R1-2 |
| F19 | Concurrent overlap while one backup holds `run.lock`: launch a second instance via `-Trigger manual`, and separately via `-Trigger scheduled` | both second instances exit `4` at `W1` (`published=0`, `logWritten=0`), leaving the active run, `runs.log`, and `versions\` undisturbed | D 1, R4-R1-3, R4-R2-1 |
| F20 | `-DryRun -NamesOnly` over live candidate names after §14 step 4 establishes the protected input | R2 verifies name approvals and R3 completes (exit 0 or 6 with the required names present). Report `deniedInScope`, `offAllowlist`, `excludedDepth.threads` and `excludedDepth.other` with **0 source file bodies opened** and **0 backup-root opens**. Review any non-zero count before enablement. | r1-1, RI-1, OQ5 |
| F21 | Note named with a synthetic K2 shape, clean body | (2,0) at R2; backup root not opened (`logWritten=0`) | r1-2 |
| F22 | `-DryRun` on a fixture tree | counts printed, `guard5=notEvaluated`; root snapshot unchanged | r1-2, RI-1 |
| F23 | Note body with a synthetic no-digit bearer value of 30 characters | (2,0), class S4 ≥ 1, K4 = 0 | r1-3 |
| F24 | Function test of `Test-PublishSet`: `S` has one `memory/` note and one `memory/log/` note; the manifest and staging both omit the log note | mismatch; end-to-end with the same fault injected into staging: (9,0) | r1-4 |
| F25 | Good control: one workspace has notes and a `memory\log\` note, nine have empty `memory\` folders | (0,1); `dirs` has exactly 22 entries (the 21 required plus that `memory/log`); staged and restored walks pass `Test-DirSet`. Control with no `memory\log\` anywhere: `dirs` = 21 | r1-4, RI-2 |
| F26 | Previous notes 10, current 5, and separately current 4 | (0,1) and (3,0) | r1-4 |
| F27 | Version whose payload body holds a synthetic positive, with length and hash equal to the manifest | Phase V exit 9, 0 target entries; manual-restore precondition not met; clean control exit 0 | r1-5 |
| F28 | `manifest.json` replaced by a directory, and separately by a junction | Phase V exit 9, no target | r1-5 |
| F29 | Retention with the clock fixed at T = `2026-12-31T12:00:00Z`; complete versions created at `20261224T120000Z` (7 d), `20261223T130000Z` (8 d − 1 h), `20261223T120000Z` (8 d), `20261201T120000Z` (30 d), `20261130T120000Z` (31 d); plus 32 daily complete stamps `0..31` days old at `T` | 5-stamp deletions: **0,0,1,0,1**; 32-day daily schedule check keeps **`8` (`0..7` d) + `23` (`8..30` d) = `31` versions** and deletes `31` d | r1-6, RI-6, R4-R2-3 |
| F30 | Content unchanged for 31 days, two complete versions on the same UTC day 31 days ago | (0,1); SHA-256 of `M` = staged `manifest.json` = published `manifest.json`; published `refresh=true`; then versions older than 30 days = 0 | r1-6, RI-3 |
| F31 | As F30, but the refresh drill (W9) is forced to fail | (9,0), no pruning, tree hash unchanged, `overdue=2` logged in `runs.log`, 0 entries left | r1-6 |
| F32 | Process killed after the staging folder is created | next run: that `p-` folder removed; `pending\foo` and an unclaimed `p-…`-shaped folder untouched; `foreignPending=2`; tree hash unchanged | r1-7 |
| F33 | Process killed after the drill folder is created | next run: that `d-` folder removed; `restore-tests\bar` untouched; `foreignDrill=1`; tree hash unchanged | r1-7 |
| F34 | A note with invalid UTF-8, stable on re-read | (8,0), 0 entries left, `1` `exit=8` line in `runs.log` | r1-8 |
| F35 | Unchanged content plus an extra GUID folder | (6,0) | r1-8 |
| F36 | `Select-String -SimpleMatch '$deny ='` over the three `bin\` scripts | exactly 1 hit, in `WS3-Gates.ps1` | r1-1 |
| F37 | One note changes during attempts 1 and 2, then stays stable | accepted on attempt 3; `skipped` empty; (0,1) | fix 2 |
| F38 | Depth: `memory\x.md`, `memory\log\y.md`, `memory\threads\t.md`, `memory\a\b.md`, `memory\a\log\d.md`, `memory\log\z\c.md` | only `x.md` and `log/y.md` staged; `excludedDepth.threads=1`, `excludedDepth.other=2` (`a`, `log/z`); those three folders never entered; (0,1) | fix 4, OQ5 |
| F39 | Task read-back after registration (§7). Parse the verbatim manual command with Windows PowerShell 5.1 `Parser.ParseInput`. Invoke the exact command and the registered action on the synthetic fixture host with distinct approved stable changes and distinct commit stamps. | Zero parser errors and one top-level invocation with operator `Ampersand`. Capture manual stdout and immediate `$LASTEXITCODE` as in §7 and require the summary exit and full child `runId` to match independent process evidence. Reject PID-only matches and mismatched creation ticks. One daily trigger with `StartBoundary` ending in `T20:00:00Z`, `DaysInterval=1`, Jakarta `NextRunTime` at 03:00 and `-Trigger scheduled`. Each entry publishes with its own full `runId` and expected trigger in its manifest and run line. Both share the F19 lock. | R5-R1-2 |
| F40 | With a complete prior version `V_0` already in `versions\`, one `MEMORY.md` is rewritten on every read | backup returns `(6,1)`; the changing `MEMORY.md` is in `skipped`; §5 rule 1 passes; `unrestorableRequiredCount=0`; composite `Restore-Drill.ps1 -Version V_1 -FallbackVersions @(V_0)` passes (`exit 0`, `fallbackSupplied=1`), whereas standalone `Restore-Drill.ps1 -Version V_1` (without `-FallbackVersions`) **fails with `exit 9`** (`missingRequired=1`) | fix 2, R4-R1-2 |
| F41 | Every candidate rewritten on every read | (5,0), 0 entries left, tree hash unchanged | fix 2 |
| F42 | One note gives a torn read: invalid UTF-8 on attempt 1, valid on attempt 2 | accepted on attempt 2, (0,1), no exit 8 | fix 2 |
| F43 | Fixture backup root with no `run.lock` and a claimed interrupted `p-` folder (open claim in `claims.log`, partial payload); run `-DryRun -NamesOnly`, then `-DryRun` | both: root snapshot unchanged (every directory, every file byte, `claims.log`, `runs.log`); `run.lock` not created; the claimed folder still present; `-NamesOnly` body opens = 0 | RI-1 |
| F44 | `Test-DirSet` negatives on the F25 control tree (21 entries): (a) remove each required directory from the staged walk only; (b) remove it from both the walk and `dirs`; (c) add `workspaces/<id>/other`, `workspaces/<unlisted GUID>` or a top-level `extra` to the walk only; (d) add it to both | every case fails (21/21, 21/21, 3/3, 3/3) and end-to-end gives exit 9. Controls: adding an existing `workspaces/<id>/memory/log` to both passes; adding `workspaces/<id>/memory/threads` to both fails | RI-2, OQ5 |
| F45 | Normal content change, newest version 1 day old | (0,1), published `refresh=false`, SHA-256 of `M` = staged = published | RI-3 |
| F46 | Commit-point injection, versions `before` = 2: (a) W9 drill fails; (b) P1 `claims.log` append fails; (c) P2 pre-prune Phase V fails; (d) P2 deletion fails after one prune; (e) no fault, one prune | (a) (9,0), delta 0; (b) (1,1), delta 1; (c) (9,1), delta 1, nothing pruned; (d) (1,1), delta 0, one `pruned` line; (e) (0,1), delta 0, one `pruned` line. In all five cases `P3` writes `1` `runs.log` line, delta = `published − pruned`, and the published version exists | RI-4 |
| F47 | Uninstall (§11) on a fixture root holding F32's and F33's foreign items (`pending\foo`, an unclaimed `p-…`, `restore-tests\bar`) plus one owned `p-` and one owned `d-` | owned folders gone; foreign items' tree hash unchanged; `pending\` and `restore-tests\` kept because they are non-empty; `bin\`, `run.lock`, `runs.log`, `claims.log` gone; `versions\` unchanged; residue reported as `foreignPending=2 foreignDrill=1`. Control without foreign items: `pending\` and `restore-tests\` removed, residue = `versions\` only | RI-5 |
| **F48** | **Harmless-placeholder & token-budget control:** `team-memory.json` and a Markdown note containing structured and labelled credential fields set **only** to empty values and harmless placeholders (`""`, `null`, `none`, `<redacted>`, `[REDACTED]`, `<placeholder>`, `***`, `{}`, `[]`) plus token-count settings (`max_tokens: 4096`, `openai_max_token = 1024`, `max-token: 512`) | gate total `0` across all 12 classes (`K1`–`K7`, `S1`–`S5`) and `Test-JsonCredentialFields = 0`; `bufferWrites` succeeds and run publishes `(0,1)` | **R4-R1-1** |
| **F49** | **Last restorable copy protected from `P2` cleanup (synthetic scenario 1):** `versions\20261129T200000Z\` (`32` d old, in `E`) holds the sole physical copy of bot 1's `MEMORY.md`; `versions\20261225T200000Z\` (`6` d old, in `R_keep`) skipped bot 1's `MEMORY.md`; at `T = 2026-12-31T20:00:00Z`, bot 1's `MEMORY.md` again rewrites on every read while another note changes | W4 skips only bot 1's `MEMORY.md`; W9 composite drill passes using `20261129T200000Z`; W10 publishes `20261231T200000Z` (`published=1`); P2 step 2 (`Restore-Drill.ps1 -Version 20261231T200000Z -FallbackVersions @(20261225T200000Z) -ValidateOnly`) exits `9` because `R_keep` lacks bot 1's `MEMORY.md`; **P2 aborts cleanup (`pruned=0`, `20261129T200000Z` kept intact on disk)**, logs `pruneBlockedLastCopy=1` and `overdue=1` in `runs.log`, preserves `20261231T200000Z`, and exits `(9,1)` (delta `+1`) | **R4-R1-2** |
| **F50** | **First-backup skip with zero prior copies anywhere (synthetic scenario 2):** empty `versions\`; bot 1's `MEMORY.md` rewrites on every read for all three attempts (each capture variant approved) while the other 9 `MEMORY.md` files, `team-memory.json` and notes are stable | W4 skips only bot 1's `MEMORY.md` (preserving per-file skip); W10 publishes the remaining files `(6,1)` with `unrestorableRequiredCount=1` and `unrestorableRequired=workspaces/1c521d70-a826-4de9-b19e-3bbefa47df0c/MEMORY.md` recorded in both `manifest.json` and `runs.log` (explicitly marking that path not yet restorable); `Restore-Drill.ps1` on that version — both standalone and with `-FallbackVersions AllV` — **fails with `exit 9`** (`missingRequired=1`, `0` target entries) | **R4-R1-2** |
| **F51** | R2 rejects a scheduled run after a previous green run. Observe the failing run in isolation first. Then run a successful manual backup later. Repeat with scheduled and manual launches in the same second. Include a check with task-to-process evidence withheld. | The rejected process returns `(2,0)`, `logWritten=0` and makes zero backup-root opens, reads or writes before exit. In isolation the entire root is byte-identical. With exact evidence report `exit=2, published=0, logMissing=1` for the scheduled run. Without it report `logMissing=1, attribution=unknown, published=unknown`. Reject both prior and manual lines and versions as evidence for that run, including a manual version with the identical stamp. | R5-R1-3 |
| **F52** | A scheduled run commits a complete changed snapshot and then fails its P3 write. A manual run publishes later. Repeat with both runs starting in the same second in a lock-contention case. | The original faulted run returns `(1,1)`; the missing log is reported as `logMissing=1`. Exact identity and trigger select only its own V1–V6-valid version and V7 confirms completeness. The later manual version and line cannot satisfy the match. In the same-second contention case the losing process gets exit 4 and the other run's artifacts never count for it. | R5-R1-3 |
| F53 | Exact approved bytes, then stable controls with the same bytes at another admitted path with a different approved digest, unapproved prose at an approved path, or a one-byte modification. Separately use missing name approval with valid input, and invalid or unreadable approval inputs. | Only the exact approved tuple stages. Stable mismatches exit 2 at C3c with zero writes of the tested buffer. A missing name approval exits 2 at R2, including in F20 mode. Invalid or unreadable input exits 8 at R2. Both R2 failures make zero backup-root opens. Exercise the same invalid or unreadable approval input at §9 V2 in three separate cases, injecting the fault only at the V2 call under test. The standalone drill exits 9 with zero target entries. For W9, pass R2 and inject at W9 V2. Expect `(9,0)`, zero target entries and an unchanged versions tree. For P2, use a changed backup that passes R2 and W9, commits a new version at W10 and passes P1. Inject at P2 V2 during the pre-prune validation of the newly committed version. Expect `(9,1)` (exit 9, `published=1`), `pruned=0` and zero P2 target entries. Each prior version remains present with its tree hash unchanged, and the new committed version remains present (version delta `+1`). Each single admission failure reports `admissionFailures=1` in the applicable stdout summary, run line or drill result. Repeat body cases in dry-run mode. Preserve F9/F10/F48 scan outcomes. | R5-R1-1 |
| F54 | Prior version holds `old.md`, removed from source. The only current Note, `new.md`, is rewritten on all three approved capture attempts. Use one population with no eligible prior `new.md`, then a second with a verified prior `new.md`. Place that version in E for the last-copy check. | First case records `new.md` in `skipped` and `fallbackNotePaths`, plus `<notes-any>` in `unrestorableRequired`. Standalone and composite drills exit 9 with zero target entries. Second case restores exactly `new.md` in the composite drill. Standalone still exits 9. P2 holds all pruning if only E supplies `new.md`. No case restores `old.md`. | R5-R1-5 |
| F55 | Combine F50's first partial snapshot with F52's P3 write failure. Attribute the observed scheduled process exactly. Also test the committed directory with payload bytes altered after the fault. | The intact snapshot reports `published=1, logMissing=1, exit=1` with F50's missing path and `missingRequired=1`. V1–V6 pass, and the independent standalone drill returns 9 with zero target entries. The altered payload fails the publication integrity check even if a matched process receipt independently proves W10 succeeded. | R5-R1-4 |

## 11. Uninstall and rollback (Role 1 item 5 on r2)

1. Run `Disable-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup'`. Wait until its state is not `Running` and `run.lock` opens exclusively. Keep that handle until step 6.
2. Run `Unregister-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup' -Confirm:$false`.
3. Verify that `Get-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup' -ErrorAction SilentlyContinue` returns nothing.
4. **Inventory before deleting anything** (read-only):
   - `bin\` entries with their SHA-256;
   - every child of `pending\` and `restore-tests\`, classified with the same `Test-Owned` as §4.3 into **owned** and **foreign**;
   - every other child of the root, classified as **foreign-root** unless it is `bin\`, `versions\`, `pending\`, `restore-tests\`, `run.lock`, `runs.log` or `claims.log`;
   - `versions\` names and count, and the access-list entries the setup granted.

   Record the tree hash of each foreign item and of `versions\`.
5. **Delete owned children only.**
   - Use the §4.3 deletion: entry-by-entry reparse checks, never following a link.
   - Foreign children and foreign-root items are never opened for writing, renamed or deleted.
   - This step runs while `claims.log` still exists, because ownership is read from it.
6. **Delete setup files.**
   - Delete each `bin\` file whose SHA-256 equals its approved pinned hash. A `bin\` file with another hash, and any other entry in `bin\`, is kept and reported as `keptBin=N`.
   - Delete `run.lock` (after closing the step 1 handle), `runs.log` and `claims.log`.
   - Each path must be proven to be under `D:\omb-memory-backup\`, with no reparse point on itself or its ancestors.
7. **Remove parents only if empty.** `bin\`, `pending\` and `restore-tests\` are each removed with a non-recursive delete, and only if they are empty. A non-empty parent stays.
8. `versions\` is deleted only on Ryan's explicit go. The root itself is removed only if it is then empty.
9. **Verify the residue honestly.** Run `Get-ChildItem -LiteralPath 'D:\omb-memory-backup' -Force -Recurse`. The residue must be exactly the following, and the setup or rollback report states each count:
   - `versions\` with the inventoried names and an unchanged tree hash (unless removal was authorised);
   - every foreign and foreign-root item from step 4, with its tree hash unchanged;
   - their parent folders;
   - any kept `bin\` entries.

   An empty root is required only when there were no foreign items and the removal of `versions\` was authorised.

Setup and rollback never change the source data, bot settings or app automations.

## 12. Off-machine copy: needs confirmation (Ryan)

Unchanged. Nothing is chosen, no external account is created, and no copy leaves this machine (He decision 4).

| Option | Needs from Ryan | Trade-off |
|---|---|---|
| (a) Encrypted removable drive (BitLocker To Go), weekly, hash re-checked on another controlled computer | Media, handler, a separately kept recovery key | No third party. Manual, so it can lapse. |
| (b) Private GitHub repository on Ryan's account | Repository, approval to store memory text with a third party, a push credential | Automatic. The text sits with a third party. |
| (c) Google Drive folder on Ryan's account | Account and approval | The upload depends on the app it protects. |

Whichever option is chosen copies only a verified local version (passing §9 Phase V with `missingRequired = 0`), through the same §2/§3 gates, and keeps 8 weekly versions off-machine.

## 13. Exit codes, publication record, run record and failure matrix

The exit code and publication are **independent fields** (Role 1 item 4 on r2). `published` ∈ {0, 1} is **1 if and only if this run's `W10` rename succeeded**. A later failure never resets it.

| Code | Meaning | Where it can arise | `published` | `runs.log` line written by this run? |
|---:|---|---|---|---|
| 0 | OK, no coverage gap | end of normal or dry run | 0 (unchanged/dry-run) or 1 (changed or refresh) | Yes (`P3`), except `0` in `-DryRun` |
| 1 | Invalid args (`R0`); `W10` rename failure; `P1` release-append, `P2` deletion or `P3` `runs.log` write failure; unexpected error | `R0`, `W10`, `P1`–`P3` | `0` at `R0`/`W10`; **`1`** at `P1`–`P3` if `W10` succeeded (`0` if `W6` unchanged) | **No** at `R0` (pre-root) or when `P3` write itself fails (`logMissing=1`); **Yes** at `W10`, `P1`, `P2` |
| 2 | Backup-side pattern or credential-field hit, or missing path or exact-buffer admission that fails closed | `R2`, `R4`, `W4 C3a–C3c`, `W7`, `W8` | 0 | **No** at R2/R4 (root untouched); **Yes** after W1 if P3 succeeds |
| 3 | Required set: absent file or folder, `team-memory.json` not JSON after `C3a` = 0 (stable), Notes = 0, count guard | `R3`, `R4`, `W4 C3b`, `W5` | 0 | **No** at `R3`/`R4` (backup root untouched, `logMissing=1`); **Yes** at `W4 C3b`, `W5` |
| 4 | `run.lock` held by another instance | `W1` | 0 | **No** (`W1` refuses to touch `runs.log` without `run.lock`) |
| 5 | Every candidate file skipped (`S` empty); in `-DryRun`, every candidate would be skipped | `W5`, `R4` | 0 | **No** at `R4`; **Yes** at `W5` |
| 6 | No step failed, with coverage gaps (`skipped` > 0, `unknownWorkspaces`, `deniedInScope`, `offAllowlist`, `unrestorableRequiredCount` > 0) | end of normal or dry run | 0 (unchanged/dry-run) or 1 (changed or refresh) | Yes (`P3`), except `0` in `-DryRun` |
| 8 | Stable decode error, staging write fault, invalid or unreadable approval input on the backup side (R2), regex timeout or structural reject | `R1–R4`, `W4`, `W7`, `W8` | 0 | **No** in Phase R (root untouched); **Yes** after W1 if P3 succeeds |
| 9 | Reconcile (`W8`), pre-publish drill (`W9`), any restore-side integrity, content, admission or required-file failure (`§9 V1`–`V7`, `Phase W`), or `P2` pre-prune restorable-set / last-copy protection (`pruneBlockedLastCopy=1`) | `W8`, `W9`, `P2`, standalone drill | `0` at `W8`/`W9`; **`1`** at `P2` if `W10` succeeded (`0` if `W6` unchanged) | **Yes** (`P3`) for backup runs after W1 |

- **Precedence.** The first failing step in §4 order sets the code. Code 6 applies only when no step failed. `excludedDepth` and `addedDuringRun` are counted but never set a code.
- **Run record (`runs.log`) and exact boundary on "one line per run" (`signoff-r4-role1.md` item 4).**
  - Every normal run that acquires `W1` `run.lock` and whose `P3` write succeeds appends **one** run line to `runs.log` (UTF-8, LF), whether the run succeeded (`0`, `6`) or failed in `W2`–`P2` (`1`, `2`, `3`, `5`, `8`, `9`).
  - **Exact exit paths that write `0` lines to `runs.log` (and how each is verified instead):**
    1. **Dry runs:** use stdout and the launched process exit. The fixture takes an unchanged root snapshot (F20, F22, F43).
    2. **Phase R failures:** use the matching stdout and process exit or certified task-instance result. The failed process does zero backup-root I/O (F51).
    3. **W1 lock refusal:** use the matching process result (`step=W1, exit=4, logWritten=0`; F19).
    4. **P3 write failure or process termination:** reconcile matched process identity, log absence, and committed directory and manifest integrity under §4.2 (F52, F55).
  - **Fields in each `runs.log` run line:**
    - `runId`, `utc` (`<stamp>`), `trigger` (`scheduled` or `manual`), `exit`, `published`, `version` (stamp or empty), `refresh`, `attempts`;
    - class counts, `admissionFailures` (including failures reported by §9 checks invoked by this run), gate counts (`K1`–`K7`, `S1`–`S5`, total, errors), `manifestGate`, `excludedDepth.threads`, `excludedDepth.other`, `addedDuringRun`, `removedSincePrevious`, `overdue`, `pruneBlockedLastCopy`, `foreignPending`, `foreignDrill`, `pruned` count;
    - `skippedCount`, `skipped` (`<relative path>|<reason>|<attempts>`, sorted by path), `unrestorableRequiredCount` and `unrestorableRequired` (sorted required identifiers with `0` restorable copies anywhere).
  - `runs.log` also gets one `pruned <stamp> <runId> <trigger>` line per deletion (§4 P2).
  - The only file names in `runs.log` are the relative paths in `skipped` and `unrestorableRequired`. Every such path has already passed `$allowedFile`, `$deny`, the §2 structural rejects and the §3 name gate (`R2`).
  - No memory text, no other file name and no exception text is written.

**Failure matrix (per-file and run outcomes).**

| Situation | What the run does | Recorded | Exit, published |
|---|---|---|---|
| **Non-required file still changing after 3 attempts** | **Skipped: staged copy deleted, run continues with the next file** | **`skipped` entry `<path>\|changing-after-3-attempts\|3` in `manifest.json` & `runs.log`** | **6, and the run publishes the rest normally (1 if changed, 0 if not)** |
| **Required file still changing after 3 attempts, prior verified copy exists in `versions\`, and `P2` would NOT delete that last copy** | **Skipped in this version; `W9` composite drill verifies fallback copy; `R_keep` retains fallback copy** | **`skipped` entry, `unrestorableRequiredCount=0` (`F40`)** | **6, 1 if changed (0 if not)** |
| **Required file still changing after 3 attempts, and `P2` would delete its last restorable copy in `E`** | **`W10` publishes current snapshot (if changed), `P2` aborts all pruning (`pruned=0`) to keep the last copy** | **`pruneBlockedLastCopy=1`, `overdue=N`, `skipped` entry (`F49`)** | **9, 1 if `W10` published (0 if unchanged)** |
| **Required file skipped on first backup (zero physical copies exist in any version)** | **Per-file skip preserved: remaining stable files publish; standalone/composite `Restore-Drill.ps1` exits `9`** | **`unrestorableRequiredCount=N`, `unrestorableRequired=<paths>` ("not yet restorable", `F50`)** | **6, 1** |
| File changed mid-copy, stable on attempt 2 or 3 | Accepted on that attempt | `attempts` total | 0 (or 6 for another gap), 1 if changed |
| Torn read (UTF-8 decode fails at `C2`, or JSON parse fails at `C3b` after `C3a` = 0, and source re-read differs) | Treated as a changed file: retry via `C6`, then skip if all 3 attempts fail | as above | as above |
| Malformed-JSON `team-memory.json` containing a secret (stable or changing) | Caught at `C3a` before JSON parse or `C6` retry; fail closed with `0` buffer writes | gate counts in `runs.log` (`F9`) | 2, 0 |
| File vanished during the run (not required) | Skipped once absence is confirmed | `skipped` entry `<path>\|vanished\|<attempts>`, `removedSincePrevious` | 6, 1 if changed |
| Required file vanished (`MEMORY.md`, `team-memory.json`) | Required-set failure | `runs.log` counts (or stdout `logWritten=0` if absent at `R3`) | 3, 0 |
| Every candidate skipped | Nothing to publish; own staging removed | `skipped` entries in `runs.log` | 5, 0 |
| File added after enumeration | Not in this version | `addedDuringRun` | unaffected |
| Folder deeper than `memory/` or `memory/log/`, including `memory/threads/` | Never entered | `excludedDepth.threads` / `.other` | unaffected |
| §3 gate hit, missing name approval, or invalid or unreadable protected input at `R2` | Fail closed in Phase R with zero backup-root opens | stdout counts including `admissionFailures` and `logWritten=0`. For attribution use the matched process result or certified task-instance evidence, or report `attribution=unknown` (§4.2/§13, F21/F51/F53). | 2 for a hit or missing name approval, 8 for invalid or unreadable input. `published=0`. |
| Content hit or stable/unconfirmed exact-buffer rejection at W4 C3a–C3c, or content hit or admission rejection at W7/W8 | Fail closed with zero writes of the rejected buffer at C3a–C3c. Remove owned staging and preserve existing versions. A proven source change at C3c follows C6. | Gate counts and `admissionFailures` in `runs.log` (F9, F11, F53) | 2, 0 on rejection |
| Integrity, content, admission or required-file failure inside a restore (`§9 V1`–`V7`, `Phase W`) | Fail closed with `0` target entries for Phase V failures | Drill counts including `admissionFailures` (F14–F18, F27, F40, F50, F53) | 9. Backup `published=0` before commit and unchanged by P2. |
| Stable decode error | Fail; own staging removed (or pre-root if in Phase R) | counts | 8, 0 |
| `W10` rename fails | Nothing replaced; own staging removed | counts in `runs.log` | 1, 0 |
| `P1` `claims.log` append or `P2` deletion fails after `W10` | Published version stays in `versions\`; `P3` writes `runs.log` | `runs.log` (`published=1`, `F46b/d`) | 1, 1 |
| P3 log write fails after W10 | Publication stands. Verify matched version and payload integrity independently of restore completeness (§4.2). | Process result and independent reconciliation report `logMissing=1` (F52, F55) | 1, 1 |

- **F12 conflict with r2 resolved.** r2's F12 expected a whole-set restart. r4/r5 has no whole-set restart, so F12 publishes without the added file and counts it as `addedDuringRun`.
- **Default reader.** At the first project check each day, He uses `Get-ScheduledTaskInfo`, available Windows task and process evidence, `runs.log` and `versions\` (§4.2). To identify a scheduled invocation, require evidence joining the exact registered task instance to the action's process ID and creation time, including action completion evidence to attribute an exit code. A timestamp or PID alone is insufficient. Where those diagnostics are unavailable or ambiguous, keep attribution unknown. `LastRunTime` and `LastTaskResult` describe scheduler state only.
  - He reports any of these to Ryan (OQ4):
    - a non-zero attributed exit or a non-zero scheduler result with its evidence status;
    - `logMissing=1`, attribution status, and any independently verified publication and restore-completeness result;
    - any `skipped` entry, **`unrestorableRequiredCount` > 0** ("required path not yet restorable"), or **`pruneBlockedLastCopy=1`**;
    - `excludedDepth` different from the previous run;
    - `overdue` > 0 or `foreign*` > 0;
    - a broken publication/reconciliation rule (§4.2);
    - no fully verified (`exit=0`, `logMissing=0`, `unrestorableRequiredCount=0`) run in the last 26 h (one daily run plus 2 h).
  - The same file appearing in `skipped` on 2 runs in a row is reported as a stuck file.

## 14. Enablement and verification boundary

- The setup round starts only after Role 1 and Role 2 both say `APPROVED` on this file's SHA-256 in the same round, and He and the user have cleared it. Nothing is registered as a live scheduled job before that (He decision 5).
- **Setup order:**
  1. Write `WS3-Gates.ps1`, `Backup-BotMemory.ps1` and `Restore-Drill.ps1` in `artifacts\ws3-bot-memory-2026-12-02\backup\`, then review them.
  2. Install the hash-pinned copies into `D:\omb-memory-backup\bin\`.
  3. Register `OpenMausBot-MemoryBackup` disabled (`-Trigger scheduled` in the task action).
  4. Have the authorized reviewer inspect the live source tree read-only outside the backup script and establish the protected approval input (§3). Then run `-DryRun -NamesOnly` (F20) and `-DryRun` (F22) in that order before the first backup.
  5. Run the first backup via the exact manual command in §7.
  6. Run the standalone §9 drill (`Restore-Drill.ps1 -Version <firstVersion>`, which must exit 0 with `missingRequired=0`) and all §10 fixtures (F1–F55).
  7. Enable the scheduled task and verify read-back (`F39`).

**Results carried from earlier rounds plus r5 in-memory checks** (synthetic inputs only; zero live memory files opened):

| Check | Result | Source |
|---|---|---|
| `$allowedFile` (13 cases: 5 accept, 8 reject), `$allowedDir` (7 cases: 4 accept, 3 reject), He's OQ5 samples (9/9), `$deny` exclusions | all pass as expected | draft A + re-verified on r5 |
| `2026-12-03T20:00:00Z` converted with Windows `SE Asia Standard Time` | `2026-12-04 03:00` Jakarta | draft A |
| `K1`–`K7` and `S1`–`S5` extracted from this file: 12/12 per-class positives, 10/10 `K7` structured & labelled short/symbol credential positives, 8/8 `F48` harmless-placeholder & `max_tokens` controls (`0` hits), 10/10 `F10` pinned prose lines (`0` hits) | `12/12`, `10/10`, `0/8`, `0/10` | r5 round |
| Self secret scan of `design-r5.md` across all 12 `$gate` classes (`K1`–`K7`, `S1`–`S5`), old-schedule search, and forbidden trial-name search | `0` hits on all three | r5 round |
| 32-day daily schedule evaluation against §8 (`0..31` d at `now = T`) and 5-stamp `F29` check | `8` (`0..7` d) + `23` (`8..30` d) = `31` versions kept; `F29` deletions `0,0,1,0,1` | draft B + r5 round |
| Host state check (`D:\omb-memory-backup` path and `*MemoryBackup*` scheduled tasks) | `False` (absent) and `0` tasks | r5 round |

**Not verified** (no script implementation exists yet; all belong to the setup round):
- end-to-end execution of F1–F55 against the setup-round scripts, including the protected approval input and scheduled process correlation;
- `Test-DirSet`, `Test-PublishSet`, `Test-JsonCredentialFields`, per-file retry timing, and `GetFileInformationByHandle` P/Invoke in the live script implementation;
- reparse-point and alternate-stream checks in reclaim, drill and uninstall;
- `F20`'s live `deniedInScope`, `offAllowlist` and `excludedDepth` counts (no data-root name has been read since r1);
- ACLs, BitLocker and disk checks, and live Windows Task Scheduler registration/read-back (`F39`).

This revision is a drafting artifact. The §10 fixtures and setup steps remain for the approved setup round.

## Open questions (default applies until answered)

- **OQ1** Off-machine option (§12). Default: none, local only.
- **OQ2** Restore administrator identity (§6). Default: the run account only.
- **OQ3** Execution policy `Restricted` or `AllSigned` (§7). Default: stop at setup and report.
- **OQ4** Who reads failures (§13). Default: He's daily first check.
- **OQ5** Answered by He's scope ruling (§1, §17).

---

## 15. Earlier closures

Role 1's round 3 items `r1-1` to `r1-8` (review `1C3BF8E0…8069`) stay closed as in r2 §15 and r4 §15, with r5 strengthening `r1-3` (`K7` + `Test-JsonCredentialFields`), `r1-5`/`r1-6` (`V7` physical required-file completeness and `P2` last-copy guard), and `r1-8` (`W4 C2–C3b` ordering). Earlier closures (`R1-1`…`R1-6`, `R2-1`…`R2-7`, `C1`–`C18`, `S1`–`S5`) carry over from r1 except where superseded by r2, r4 or §18 below.

## 16. Closure tables from r4

### 16.1 He's fixes 1–5 on r2 (from draft A, updated for r5)

| Fix | Closed in r5 | Mechanical acceptance |
|---|---|---|
| 1 Daily 03:00 Jakarta plus manual | §7 trigger, unified `-Trigger manual` command, read-back; §8 `31`-version worst case; §13 26 h rule | Case-insensitive search of this file for the old schedule strings gives `0` hits; §7 states `T20:00:00Z` and direct `-Trigger manual`. Setup: `F19`, `F39`. |
| 2 Re-read and hash the source after staging; at most three capture attempts per file; skip only that file; batch continues | §4 `W4 C1–C7`; failure-before-commit paragraph; §5 backup-side present rule; §8/§9 fallback & `unrestorableRequired` handling | `C5` (source re-read) follows `C4` (staged write), after `C2`/`C3a`/`C3b`. Setup: `F11`, `F37`, `F40`, `F41`, `F42`, `F49`, `F50`. |
| 3 Log every skipped file by relative path and reason; failure-matrix row; F12 | §13 run record `skipped` & `unrestorableRequired`, failure matrix rows, F12 note; §6 manifest fields; §9 `V3`, `V7` | Failure matrix logs every skip and explicitly distinguishes normal skips, last-copy holds (`F49`), and first-backup unrestorable paths (`F50`). Setup: `F11`, `F12`, `F49`, `F50`. |
| 4 Narrow allow-list | §1 table; §2 `$allowedFile`, `$allowedDir`, excluded-depth rule; §6 `excludedDepth` | §14 13/13, 7/7, 9/9 checks. Setup: `F38`, `F20`. |
| 5 Trace table | §17 and §18 | §17 traces decisions 1–5, OQ5 and `RI-1`…`RI-6`; §18 traces every r4 sign-off item. |

### 16.2 Role 1's six items on r2 (from draft B; labelled RI-1 to RI-6)

| Item | Closed in r5 | Mechanical acceptance |
|---|---|---|
| RI-1 Read-only path before any modifying step | §4 phases R/W/P; `R0`–`R4` before `W1`; §4.1 modes table (`-NamesOnly` = `R0`–`R3`, 0 bodies; `-DryRun` = `R0`–`R4`; backup root untouched by both) | Setup: `F43`, `F20`, `F22`, `F21`, `F51`. |
| RI-2 Directory set includes structural parents, one rule in every place | §1 rule DS and `Test-DirSet` (a)–(d); §4 `R1`, `W3`, `W8`, `W9`; §6 `dirs`; §9 `V3`, `V4`, `Phase W` | Setup: `F25` (21 and 22), `F44`. |
| RI-3 Final manifest fixed before it is scanned | §4 `W6` (decide + `unrestorableRequired`) → `W7` (finalise and serialise once, scan `M`, write `M`); §6 fields; §8 refresh path | Setup: `F30`, `F45`, `F50`. |
| RI-4 Commit at the rename; failures before and after it | §4 `W10` commit point, failure-before-commit, Phase P (`P1`–`P3`), publication & missing-log reconciliation; §3; §13 | Setup: `F46`, `F51`, `F52`; `F27` and `F14`–`F18` give `9`. |
| RI-5 Uninstall reuses ownership and keeps unknown items | §4.3 `Test-Owned` (single definition); §11 steps 4–9 | Setup: `F47`. |
| RI-6 F29 recomputation | §10 `F29` (pinned T and five created stamps, deletions `0,0,1,0,1`, plus `31`-version daily check) | In-memory verification (§14). Setup: `F29`. |

## 17. Trace: He's decisions 1–5, the OQ5 ruling and Role 1's six items → sections

| Source | Rule | Section(s) | Conflict in the merge and resolution | Mechanical check |
|---|---|---|---|---|
| He decision 1 Schedule | Once a day at 03:00 Jakarta, plus a manual on-demand run; not several runs a day | §7; §8 worst case; §13 26 h rule | Draft B §7 carried the r2 multi-run table; dropped in r4. r5 unifies the manual run on direct `-Trigger manual` (§18 row 3) | `0` hits for old schedule strings; `1` trigger with `T20:00:00Z`; `F19`, `F39` |
| He decision 2 Safe read | No locks on live files, never write them; stage, hash, then re-read the source and compare; use at most three capture attempts, then skip and log by name; never fail the whole run for one changing file | §4 `W4 C1–C7`; §5 present rule; §8/§9 fallback & `unrestorableRequired`; §13 | Per-file skip kept for backup capture (`W4`/`W5`); r5 ensures `P2` never deletes the last restorable copy of a skipped required file and flags first-run skips (`§18` row 2) | `ReadWrite \| Delete` share mode; `C5` after `C4`; `F11`, `F37`, `F40`, `F41`, `F42`, `F49`, `F50` |
| He decision 3 Contents | Memory files only; no `config.json`, keys, tokens, `.env` or credential files; fail closed on a secret pattern | §1; §2 `$allowedFile`, `$deny`; §3 (`K1`–`K7`, `S1`–`S5`, `Test-JsonCredentialFields`); §4 `R2`, `W4 C3a–C3b`, `W7`, `W8` | r5 closes non-empty credential fields via `K7` + `Test-JsonCredentialFields`, runs `C3a` before JSON parse/retry, and records the pattern/field acceptance scope (§18 rows 1 & 5) | §14 regex checks; `F7`, `F8`, `F9`, `F10`, `F21`, `F23`, `F38`, `F48` |
| He decision 4 Destination and verification | Local only; verification is a restore into a scratch folder with per-file hash comparison; no external accounts, no off-machine copy | §6 root; §9 `V5`, `V7` and `Phase W` `verifiedHashes`; §4 `W9`; §12 nothing chosen | r5 requires `Restore-Drill.ps1` to verify physical copies of all required files (`missingRequired=0`), failing with `exit 9` when any required file is missing without a verified fallback (§18 row 2) | `F11`, `F14`–`F18`, `F25`, `F27`, `F28`, `F40`, `F49`, `F50` |
| He decision 5 Install | Nothing registered as a live scheduled job until both Builders sign the same revision | Header; §7 enablement order; §14 | none | `D:\omb-memory-backup` absent and `0` `*MemoryBackup*` tasks exist |
| OQ5 Scope (final ruling) | Exactly `team-memory.json` (root only), `workspaces/<id>/MEMORY.md`, `workspaces/<id>/memory/*.md` (top level), `workspaces/<id>/memory/log/*.md`; `memory/threads/`, other subfolders and deeper levels not read, not staged, counted by folder only; a skipped file is never filled into a version's own payload from an older copy | §1; §2; §4 `W4 C6`; §6 `excludedDepth`; §13 | Kept byte-for-byte from r4 (`$allowedFile`, `$allowedDir`, rule DS) | 13/13, 7/7, 9/9 path checks; `F20`, `F38`, `F44` |
| RI-1 to RI-6 | Read-only Phase R, rule DS, single manifest finalisation, `W10` commit point, `Test-Owned` uninstall, pinned `F29` | §1, §4, §6, §8, §9, §10, §11, §13 | All six preserved; r5 refines `RI-1`/`RI-4` log-reconciliation boundaries (`F51`, `F52`) and `RI-6` `31`-version count | `F20`–`F22`, `F25`, `F29`, `F30`, `F43`–`F47`, `F51`, `F52` |

## 18. Historical r5 resolution table

This table records r5's disposition of the r4 sign-offs. Line numbers in this table refer to `backup/converged/design-r5.md`. For r6 dispositions, see [response-r6.md](response-r6.md).
Every item from `converged\signoff-r4-role1.md` (`3A6372571F20AB113637CBCE218F20348016935AD62ADF5A7FF1E227343F5FE6`) and `converged\signoff-r4-role2.md` (`1A41E3618FB555E4FEEA89ECEB17902F689AA583F30065BA92C745844A18834E`) is quoted below using the exact wording of the sign-off files, mapped to exact sections and 1-based line ranges in this file, its fix, and the §10 fixture(s) that prove it.

| Sign-off item (exact wording from sign-off file) | Section / lines in `design-r5.md` | How it is fixed | §10 fixture(s) |
|---|---|---|---|
| **Role 1 item 1 (`signoff-r4-role1.md:18`):** `1. **秘密准入。** 修改 §3 第 154–172、175–202 行、§4 C3 和 §10 F9/F10。在已识别的凭据字段有非空值时阻断暂存，覆盖结构化字段和明确标注的文本赋值，并增加仅含无害占位符的测试。验收时，两类正例都须在 C4 前退出，写入该缓冲区的次数为 0，正常说明文字对照仍通过。若继续承诺任意正文“零秘密”，无法判定的自由文本须在写入前停止；若需求方只要求拦截已列模式，应明确记录这一验收范围。` | §2 (lines 113–123); §3 (lines 150–219); §4.2 `W4 C3a–C3b` (lines 275–315); §10 `F9`, `F10`, `F48` (lines 625–626, line 660) | Adds named pattern `K7` to `$gate` plus `$credKey`, `$harmlessPlaceholder` and recursive `Test-JsonCredentialFields`, blocking any non-empty, non-placeholder value (any length ≥ 1 and any character set, across structured JSON/YAML fields and `label = value` / `label: value` text assignments) at `C3a`/`C3b` with `exit 2` before `C4` (`bufferWrites=0`); pins the 10 normal explanatory prose lines (`F10`) and harmless-placeholder/token-budget control (`F48`) with `0` hits; explicitly records in §3 that the content-gate acceptance scope under He decision 3 covers all listed patterns and recognized credential fields alongside §1–§2 path exclusions rather than arbitrary unlabelled prose. | `F9`, `F10`, `F48` |
| **Role 1 item 2 (`signoff-r4-role1.md:19`):** `2. **最后一份可恢复副本。** 修改 §4 P2 第 339–343 行、§8 第 464–477 行及 §9 第 502–528 行。当前规则将持续变化的必需文件计为在场，验证最新版本时只需核对实际收录的文件；清理旧版本可能删掉人工恢复所需的最后一份实体副本。P2 应在删除前验证仍需补齐的必需文件在拟保留版本里有可恢复副本。若将删掉最后一份，停止本次清理、报告到期积压并保留已发布结果；首次备份即跳过且从无副本时，明确报告该路径尚不可恢复。用两个合成场景分别验证，保留原有逐文件跳过规则。` | §4.2 `W6–W7`, `W9`, `P2` (lines 320–358, lines 377–386); §5 (lines 433–454); §6 (lines 456–484); §8 (lines 513–538); §9 `V7`, Phase C/W & Manual restore (lines 540–598); §13 (lines 710–776); §10 `F14–F18`, `F40`, `F49`, `F50` (line 630, line 652, lines 661–662) | Removes the `changing-after-3-retries` exemption from `§9 V7` so a single-version drill fails (`exit 9`, `missingRequired > 0`) whenever any required file is missing, while `-FallbackVersions` verifies actual Phase-V-valid physical fallback buffers; in `§4 P2` / `§8`, runs `Restore-Drill.ps1 -Version V_newest -FallbackVersions (R_keep \ {V_newest}) -ValidateOnly` before any deletion and, if pruning `E` would remove the last restorable copy, stops pruning (`pruned=0`), logs `pruneBlockedLastCopy=1` and `overdue=N`, keeps `published` unchanged, and exits `9`; when skipped on the very first backup with `0` prior copies anywhere, preserves per-file skip for the remaining files while recording `unrestorableRequiredCount` and `unrestorableRequired` in `manifest.json` and `runs.log` ("not yet restorable") and failing `Restore-Drill.ps1` with `exit 9`. | `F40`, `F49`, `F50` (plus `F14`–`F18`) |
| **Role 1 item 3 (`signoff-r4-role1.md:20`) & Role 2 item 1 (`signoff-r4-role2.md:36`) [same defect, resolved once]:** Role 1: `3. **人工触发记账。** 修改 §7 第 439–446 行及 §10 F39 第 582 行。启用后的人工入口启动已注册任务，而该任务的固定参数是 -Trigger scheduled，与要求记录的 manual 冲突。将启用前后的人工入口统一为直接调用固定脚本并传入 -Trigger manual，计划任务保留现有参数。F39 分别核对两种入口产生的触发字段和共用锁。` · Role 2: `Replace Start-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup' as a -Trigger manual path in §7 with one direct manual command (powershell.exe -NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger manual) used both before and after task enablement under the same Windows account and §4 W1 run.lock, keeping the scheduled task action exclusively for -Trigger scheduled, and update §10 F19 / F39 accordingly` | §7 (lines 486–511); §10 `F19`, `F39` (line 631, line 651); §14 (lines 778–808) | Unifies pre- and post-enablement manual runs on direct invocation of `powershell.exe -NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger manual` under the run account and shared `run.lock`; prohibits `Start-ScheduledTask` as a manual trigger path and keeps the scheduled task action exclusively on `-Trigger scheduled`; updates `F19` and `F39` to verify `trigger=scheduled`, `trigger=manual`, and shared `run.lock` contention (`exit 4`) across both entry points. | `F19`, `F39` |
| **Role 1 item 4 (`signoff-r4-role1.md:21`):** `4. **失败记录。** 修改 §4 第 207–209、327–347 行及 §13 第 652–664、687–694 行。Phase R 失败时禁止接触备份根目录，P3 写日志失败时本轮也可能没有记录，两者都与“每次运行一行”冲突。明确前者以本次进程退出结果报告；后者按本次时间戳与版本清单独立核对，并标明日志缺失。验收增加 R2 拒绝和 W10 成功后 P3 无法写入两例，分别证明根目录未被打开、已发布版本仍能辨认；两例均不得把前一次成功日志算作本次结果。` | §4 (lines 221–228); §4.1 (lines 230–241); §4.2 failure-before-commit, `P3` & publication/reconciliation (lines 364–402); §13 exit table, `runs.log` boundary & He's daily check (lines 710–776); §10 `F51`, `F52` (lines 663–664) | Places `P3` inside `finally` under `W1` `run.lock` so every `W2`–`P2` failure writes `1` `runs.log` line; explicitly enumerates the `0`-line paths (`-DryRun` modes, Phase R `R0`–`R3` pre-root failures, `W1` lock refusal, and `P3` write failure / hard kill); specifies that Phase R / `W1` exits report via current stdout + process/`LastTaskResult` exit code (`logMissing=1` vs task timestamp) while `P3` write failures reconcile independently by `<stamp>` / `LastRunTime` + `versions\<stamp>\manifest.json` and flag `logMissing=1`, strictly forbidding any check from treating an older `runs.log` line as the current run's result. | `F51`, `F52` |
| **Role 2 item 2 (`signoff-r4-role2.md:37`):** `Reorder §4 W4 C2–C3 so C2 decodes strict UTF-8 only (torn UTF-8 re-read differs -> C6; stable invalid UTF-8 -> exit 8), C3a immediately runs the §3 content gate on the decoded UTF-8 text in memory (any hit -> exit 2, published=0, before JSON parse or retry), and C3b (for team-memory.json) then parses JSON (torn re-read differs -> C6; stable invalid JSON with 0 C3a hits -> exit 3) and runs §3 on decoded JSON keys, values, and key=value pairs (any hit -> exit 2), while adding exit 3 (from C3b JSON failure and post-probe §5 rules 1–4) to §4.2 R4:247` | §3 (lines 150–219); §4.2 `R4` & `W4 C2–C3b` (lines 259–265, lines 275–315); §5 rule 3 (lines 433–454); §13 (lines 710–776); §10 `F3`, `F9` (line 619, lines 625–626) | Splits `W4` into `C2` (strict UTF-8 decode only), `C3a` (raw decoded text `§3` scan before JSON parse or `C6` retry -> `exit 2` even when `team-memory.json` has broken JSON and changes on every read), and `C3b` (`team-memory.json` JSON parse -> `exit 3` when stable with `C3a = 0`, followed by decoded JSON property/string/`Test-JsonCredentialFields` scan -> `exit 2`), and adds exit `3` (`C3b` + post-probe §5 rules 1–4) to `§4.2 R4`. | `F3`, `F9` |
| **Role 2 item 3 (`signoff-r4-role2.md:38`):** `Change §8 worst-case daily schedule count from 7 + 23 = 30 versions (~33 MB) to 8 + 23 = 31 versions (~34 MB, matching inclusive age <= 7 days for ages 0..7 d and 7 < age <= 30 days for ages 8..30 d, plus applicable manual versions)` | §8 (lines 513–538); §14 (lines 778–808); §10 `F29` (line 641) | Updates §8 worst-case scheduled version count to `8 + 23 = 31 versions` (~`34 MB` at ~1.08 MB/version, plus changed manual versions in the last 7 days and any versions temporarily held by `pruneBlockedLastCopy=1`), matching inclusive `0..7` d (`8`) + `8..30` d (`23`), and adds the 32-day daily count check to `F29` and §14. | `F29` |

Where this design is stricter than a decision, the stricter rule stands, as He allowed. A stable invalid-UTF-8 file, or a content/credential-field hit in any one file, still stops the whole run (exit 8 or 2). Decision 2's "never fail the whole run" covers files that keep changing, and decision 3 requires failing closed.
