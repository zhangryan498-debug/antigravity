# WS3 · Bot memory backup · Converged design r4 (single merged revision, for both Builders' signature)

**Local only.** No off-machine copy exists or is configured until Ryan confirms one of the three options in §12.

- Written by Framework Builder & Reviewer (Role 2), 2026-12-03, Jakarta time. Track A. He's assignment 8ceb236b: one merged revision of the two r3 drafts. The Role 2 thread that received 8ceb236b is the only writer of this file.
- **Precedence in this merge.** He's decisions 1–5 and the OQ5 scope ruling win over everything else. Role 1's six items on r2 come next, then text carried from r2. §17 lists every conflict and how it was resolved.
- Inputs (read-only; this round changed none of their bytes):

| Input | SHA-256 |
|---|---|
| `converged\design.md` (r1) | `B6B4CA4F27E71D9F9EA75CE412165E6AC10F8F7F01B4C709713BD636A67D22E5` |
| `converged\design-r2.md` (r2) | `5D2A66DF5A57E940B7CE5DC56698C3F27D06DC5884F709A7BD798FCE5BF31BDD` |
| `converged\design-r2.1.md` (r2.1, He's decisions; Role 1 REJECTED it) | `23F7F3D05087441F507E4BD2FDA84C031725F9C8FB61DE8B187D2B6130A9D92F` |
| `converged\signoff-r2.1-role1.md` (Role 1's verdict on r2.1) | `D1E3F9B4574D40C955308BAA01683CB8B50A3F9BCDF35232B6A111E9D5902FB3` |
| `converged\r2-string-checks.ps1` (r2 check script, kept as the record) | `196B1D6B7C106220F1E0AD360D1AED6D81E113CC5CE496AAB37245FE4CFB9AC2` |
| r3 draft A: He's fixes 1–5 and the OQ5 ruling. It was once `converged\design-r3.md`, was overwritten there, and was rebuilt byte-exact from its writing session's record. It is kept outside the repo in Role 2's workspace as `ws3-r3-input\r3-7C955A7E-recovered.md` | `7C955A7E7DFC6E510DB73F000484BE31A680B77B15E6727B86D6BFB8249E3A64` |
| r3 draft B: Role 1's six items on r2. It was once `converged\design-r3.md` and was moved out of `converged\` at about 02:06. It is kept in Role 2's workspace as `ws3-r3-input\six-items-on-r2-B48B4E2A.md` | `B48B4E2ABC1C9597E8A60C39726B1E0C4C716739DB0E0B0A3BB22BD6A563F040` |
| `review-role1-on-converged-r1.md` (Role 1 verdict on r1, items 1–8) | `1C3BF8E0A72440B7F1A10577FA4B2822FA221E4EC4AFE270D09D66DA36268069` |
| `role2\design.md` (Role 2 r1, source of S1–S5 at lines 76–80) | `D7F7C7DCE650F8AE4B30ED3148FC329C193243EE6ACBC1F2438C71AA348B6C36` |

- Neither r3 draft is on disk under `converged\`, and this round did not recreate `design-r3.md`. r4 replaces both drafts.
- **Taken from draft A:**
  - the OQ5 scope and the narrowed allow-list;
  - the daily 03:00 Jakarta trigger plus a manual run;
  - the per-file sequence of stage, re-read the source, then compare, with up to 3 retries and a skip of that file only;
  - skip logging and the failure matrix;
  - the decision trace.
- **Taken from draft B, Role 1's six items on r2:**
  1. a read-only phase that runs before anything under the backup root is touched, with the `-DryRun` and `-DryRun -NamesOnly` modes;
  2. directory-set rule DS and `Test-DirSet`;
  3. the manifest is finalised once, before it is scanned and written;
  4. the commit point is the rename, and later failures never reset the publication record;
  5. uninstall reuses the ownership test and keeps foreign items;
  6. F29 is recomputed with its own ages.
- **Role 1's two points on r2.1** (`signoff-r2.1-role1.md`):
  - when retries run out, the result is a per-file skip record, not a batch failure (F11 is no longer (5,0));
  - the scope question is closed by He's OQ5 ruling.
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

**The file count is live and growing. No fixed number is a quota.**
- The last observation was in r1, at 2026-12-03 01:06 Jakarta, using names and sizes only, under the wider r2 allow-list: 10 + 31 + 1 = 42 files, 1,083,049 bytes.
- No later round observed the data root again. So how many of those 31 notes sit deeper than r4 allows is unknown. The setup round's `-DryRun -NamesOnly` reports it as `excludedDepth` (§10 F20).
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
- `$ids`, `$allowedFile`, `$allowedDir`, `$deny`, the §3 class table, `Test-DirSet` and `Test-Owned` (§4.3) are defined once, in `bin\WS3-Gates.ps1`.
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
  - `$deny` is byte-identical to r2.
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

## 3. Content gate

**Inputs.** The gate scans three kinds of input, all **in memory, before they are written**:
1. Every relative path string that will be written, staged, logged or restored, at §4 R2.
2. Every captured payload buffer, before it is written to staging, at §4 W4 step C3. For `team-memory.json`, this includes every decoded key, value and `key=value` pair.
3. The exact final manifest bytes `M`, at §4 W7, after `M` is final.

It runs again as a defence-in-depth recheck:
- on the staged files after writing (§4 W8);
- on every restored copy (§9 V2, V6 and Phase W).

`-DryRun` runs inputs 1 and 2 in memory only (§4 R4).

- **Where a hit leads (aligned with §13; Role 1 item 4).**
  - A hit on the backup side (R2, R4, W4 C3, W7 or W8) gives **exit 2**.
  - A hit inside a restore gives **exit 9**. This covers §9 V2, V6 and Phase W, whether in the pre-publish drill (W9), the pre-prune check (P2) or a standalone drill.
  - Before the commit, both mean `published=0` and the `versions\` tree is untouched. No staged file ever holds hit bytes from a payload buffer, because C3 runs before C4 writes (He decision 3: fail closed).
- **Decoding.** Strict UTF-8 (a BOM is allowed). Invalid bytes, NUL or an unsupported encoding are a **decode error** (exit 8, §13). The exception is a torn read: §4 W4 step C2 shows the source changed under the read.
- `team-memory.json` that decodes but does not parse as JSON is a **required-set failure** (exit 3, §5 rule 3). The same C2 exception applies.
- **Match timeout:** 2 seconds per input and class, through `[regex]::Matches($text, $pattern, [Text.RegularExpressions.RegexOptions]::None, [TimeSpan]::FromSeconds(2)).Count`. A timeout is exit 8.
- **Output:** one count per class, a total and an error count. No match, line, line number, file name next to a hit, or exception text is ever written anywhere.
- A blocked run is never auto-redacted. Fixing memory goes through the owning bot via He.

**Class table (unchanged from r2).** K1–K6 sit beside Role 2 r1's S1–S5, which are copied verbatim. The set is a strict superset of both.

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
| S1–S5 | Role 2 r1 lines 76–80, byte-exact | separate classes since r2 |

- Known limit: a zero-hit scan cannot certify arbitrary unlabeled text. The path allow-list is the primary control and the content gate is the second.

## 4. Run procedure, modes and commit point

Windows PowerShell 5.1 and .NET only. Nothing is installed on the host. The steps run in three phases, in this order (Role 1 item 1):
- **Phase R** reads the source only. **Nothing under `D:\omb-memory-backup\` is opened, read or created in Phase R**, not even `run.lock` or `claims.log`.
- **Phase W** is the first phase that may touch the backup root. Staging and the per-file comparison (He decision 2) happen here, because staging is a write under the backup root. Phase W ends at the commit point, W10.
- **Phase P** runs after the commit. Its failures never undo the commit.

The first failing step sets the exit code (§13). The source is never opened for writing, locked against the app, or renamed, in any phase.

### 4.1 Modes

| Mode | Steps run | File bodies opened | Backup root |
|---|---|---|---|
| `-DryRun -NamesOnly` (F20) | R0–R3 | **0**: enumeration of names only | not opened, not read, not created |
| `-DryRun` (F22) | R0–R4 | source payload only, read-only, in memory (R4) | not opened, not read, not created |
| normal (`-Trigger scheduled` or `-Trigger manual`) | R0–R3, W1–W10, P1–P3 | source payload, then the backup root | from W1 on |

- A dry run prints counts only.
  - Its exit code is the code of the steps it evaluated: 0, 2, 3, 5, 6 or 8. It can never return 1 after R0, and never 4 or 9.
  - §5 rule 5 needs the previous version under the backup root. A dry run does not evaluate it and prints `guard5=notEvaluated`.
- The setup round uses `-DryRun -NamesOnly` for the live name counts (F20), and `-DryRun` for the read-only live probe.

### 4.2 Steps

**Phase R: source only**

- **R0 Clock and arguments.**
  - Take a single UTC clock reading. This is the run stamp `<stamp>`, `yyyyMMddTHHmmssZ`, invariant culture. §8 also uses this reading.
  - `-Trigger` is `scheduled` or `manual`; a dry run needs neither.
  - Invalid arguments give exit 1.
- **R1 Enumerate names. No file is opened.**
  - Walk with `-LiteralPath` and an explicit queue only, per pinned workspace, plus `team-memory.json` at the root. A wildcard path combined with `-Recurse` is banned.
  - Apply §2 to every file and directory name. The walk enters only `memory\` and `memory\log\`.
  - A structural reject gives exit 8.
  - Count `unknownWorkspaces`, `deniedInScope`, `offAllowlist`, `excludedDepth.threads` and `excludedDepth.other`.
  - Result: the candidate list `C` in ordinal path order, and the directory set `D` under rule DS (§1).
- **R2 Name gate.** Run §3 on every relative path in `C` and `D`. A hit gives exit 2. An error or timeout gives exit 8.
- **R3 Required set by name.** Apply §5 rules 1, 2 and 4, and the absence part of rule 3, to the names in `C` and `D` only. No file body is opened. Failure gives exit 3. `-NamesOnly` stops here.
- **R4 Dry-run probe** (`-DryRun` only; never in a normal run).
  - For each candidate, run W4 steps C1–C3 in memory.
  - In place of staging (C4), re-read the source read-only and compare its SHA-256 and metadata with C1.
  - Use the same retry and backoff as C6, and count would-be skips.
  - Nothing is written anywhere. Print counts only and stop.
  - Exit: 2 or 8 as in C2–C3; 5 if every candidate would be skipped; 6 for coverage gaps or a would-be skip; otherwise 0.

**Phase W: backup root, up to the commit point**

- **W1 Exclusive run lock.** This is the first step that may create anything under the backup root.
  - Open `D:\omb-memory-backup\run.lock` with `FileMode.OpenOrCreate`, `FileAccess.ReadWrite` and `FileShare.None`, and hold it for the whole run. If that fails: exit 4.
  - A scheduled run and a manual run take the same lock. The task also uses `MultipleInstances IgnoreNew`.
- **W2 Reclaim interrupted copies** (§4.3, `Test-Owned`), under the lock.
- **W3 Claim staging.** Claim and create `pending\p-<stamp>-<hex16>\` (§4.3), then `payload\`, then every directory in `D` under it.
- **W4 Per-file capture: copy, then re-read the source** (He decision 2). For each candidate in `C`, in order. A file gets at most **4 attempts: the first plus up to 3 retries.**
  - **C1 Read.**
    - Open the source with `FileMode.Open`, `FileAccess.Read` and `FileShare.ReadWrite -bor FileShare.Delete`. This puts no lock on the app, and the source is never opened for write.
    - Record the identity (volume serial + file index from `GetFileInformationByHandle` on the open handle), the length and `LastWriteTimeUtc`.
    - Read all bytes into buffer `B`, compute `h1` = SHA-256(`B`), and close.
    - Source not found: the file is skipped with reason `vanished`. No retry.
    - A sharing violation or another read I/O error: this attempt failed (go to C6).
  - **C2 Decode.**
    - Decode as strict UTF-8. For `team-memory.json`, also parse it as JSON.
    - On failure, re-read the source once and hash it.
      - If that hash differs from `h1`, the read was torn. This attempt failed (go to C6).
      - If it equals `h1`, the file really is bad: a decode error gives exit 8, a JSON failure gives exit 3.
  - **C3 Content gate on `B`, in memory, before the write.** Any hit: exit 2. No staged file ever holds the hit bytes.
  - **C4 Stage.** Write `B` to `payload\<path>`, close, re-read the staged file and hash it as `hs`. If `hs` ≠ `h1`, that is a backup-side write fault: exit 8.
  - **C5 Re-read the source after staging.**
    - Reopen the source with the C1 share mode. Compare identity, length and `LastWriteTimeUtc` with C1. Read all bytes and hash them as `h2`.
    - If everything is equal and `h2` = `hs` = `h1`, the file is **accepted**. `{class, workspace, path, bytes, sha256 = h1, lastWriteUtc}` and `B` are added to the source capture record `S`.
  - **C6 Changed mid-copy.**
    - Otherwise, delete this file's staged copy. The copy is inside the run's own claimed folder and has no reparse point.
    - Wait 0.5 s, 1 s, then 2 s before the 2nd, 3rd and 4th attempt, and retry from C1.
    - If the 4th attempt also fails, the file is **skipped** with reason `changing-after-3-retries`. No staged copy remains, and the run continues with the next file. **The batch does not exit for a skipped file.**
    - A read I/O error that persists through all 4 attempts is skipped under the same reason. The reason names the retry rule, not the cause.
  - **C7 Late additions.** After the last candidate, re-walk the names only (R1 rules, no file opened).
    - A file present now that is not in `C` is counted in `addedDuringRun=N`.
    - It is not part of this version; the next run picks it up.
    - This does not change the exit code.

  **The comparison that decides an attempt:** the SHA-256 of the staged copy as re-read from disk (C4) must equal the SHA-256 of the source as re-read from disk after staging (C5). Identity, length and `LastWriteTimeUtc` must also be unchanged. Any difference makes that attempt a retry.

  Each skip adds `{path, reason, attempts}` to the skip list `K`. Reasons are exactly `changing-after-3-retries` and `vanished`.
  - **A skipped file is left out of this run's snapshot. It is never filled in with a copy from an earlier version.**
  - Earlier versions stay in retention (§8) and remain restorable as they are.
- **W5 Required set and count guard** (§5).
  - Rules 1–4 run on `S` ∪ `K` under §5's present rule.
  - Rule 5 runs against the newest verified version's manifest.
  - Failure: exit 3. If `S` is empty (every candidate skipped): exit 5.
- **W6 Decide.**
  - `changed`: the sorted `(path, sha256)` set of `S`, the directory set `D`, or the skipped path set differs from the newest verified version's.
  - `refresh`: not `changed`, and the newest verified version is older than 29 days (§8).
  - If neither holds: delete the run's own staging folder, append its `release` line, and set `published=0`. Skip W7–W10 and P1, and go to P2.
- **W7 Finalise the manifest (Role 1 item 3).**
  - Build the manifest object (§6) with every field fixed now:
    - `createdUtc` = the R0 stamp;
    - `trigger`;
    - `refresh` = the W6 value;
    - the class and workspace counts;
    - the R1, R2 and W4 gate counts;
    - `excludedDepth`;
    - `dirs` = `D`;
    - `files`, `skipped` and `addedDuringRun`.
  - Serialise it once to its final bytes `M` (UTF-8, no BOM, LF). **After W7 no field changes and `M` is never re-serialised.**
  - Run §3 on `M`. A hit gives exit 2. An error or timeout gives exit 8.
  - Then write `M` as `manifest.json`, re-read it, and compare its SHA-256 with SHA-256(`M`). A difference gives exit 8.
  - The bytes renamed at W10 are `M`.
- **W8 Staging recheck and reconcile.**
  - Rerun §3 on every re-read staged file. A hit gives exit 2.
  - Then `Test-PublishSet -Source S -Skipped K -Manifest M -Staged <pending>` compares three sets: `S`, the parsed `M`, and an **independent `-LiteralPath` walk** of the staged `payload\`.
    - For each workspace and each class, the relative paths, lengths and SHA-256 values must be identical.
    - Directories are compared with `Test-DirSet` (§1).
    - Every path in `K` must be absent from staging and listed in `M`'s `skipped`.
  - On any difference: exit 9.
- **W9 Pre-publish drill.**
  - Run §9 (Phase V, C and W) from `pending\…` into `restore-tests\d-<stamp>-<hex16>\data\`.
  - In addition, compare the restored file set with `S` as in W8, and check the restored directory set with `Test-DirSet`.
  - On any difference: exit 9.
  - On success, delete the drill folder and append its `release` line (§4.3).
- **W10 Commit: rename (Role 1 item 4).**
  - Rename `pending\p-…\` to `versions\<stamp>\` on the same volume, in one operation.
  - If the name already exists, or the rename fails: exit 1 with `published=0`, and nothing is replaced.
  - **The successful return of this rename is the commit point.** From that moment the run holds `published=1` and `version=<stamp>`. No later step can change either value.

**Failure before the commit (R0–W10).**
- `published=0`, and the `versions\` tree is unchanged.
- After W3, the run deletes its own claimed `pending\` and drill folders under the lock, with the §4.3 per-entry link checks, and appends their `release` lines.
- If that cleanup itself fails, the folders keep their open claims and the next run's W2 reclaims them.
- So a failed run that finishes its cleanup leaves 0 entries under `pending\` and `restore-tests\`.
- Exit 0 and exit 6 are not failures.

**Phase P: after the commit (failures here never undo the commit)**

- **P1 Release.** Append `release <p-name>` to `claims.log`.
  - If this fails: exit 1, and `published` stays 1.
  - The open claim then names a folder that no longer exists. W2 and §11 ignore such claims, and the next W2 appends their `release` line.
- **P2 Retention** (§8). This runs after every run that reached W6 without failing.
  1. Before any deletion, the version that will be newest after pruning passes §9 Phase V in validate-only mode. If it fails: exit 9, nothing is pruned, and `published` is unchanged.
  2. Delete the expired versions one at a time. Immediately after each successful deletion, append `pruned <stamp>` to `runs.log`.
  3. A deletion error stops pruning: exit 1, and `published` is unchanged. The versions already deleted stay deleted, and their `pruned` lines record them.
- **P3 Log.** Write one line to `runs.log` (§13) and release the lock. If the log write fails: exit 1, and `published` is unchanged.

**How to check publication (He's check and fixture F46).** Two equations must hold:
- `count(versions\ after) − count(versions\ before)` = `published − pruned`, where `pruned` is the number of `pruned` lines this run wrote;
- `published=1` if and only if the run line carries `version=<stamp>` and `versions\<stamp>\` exists.

A version this run published is never deleted or renamed by this run's own failure handling. It stays visible.

**Why the reads do not block.** The source is opened read-only with `FileShare.ReadWrite | Delete`, so the app's writes and its replace-by-rename always succeed. Holding `FileShare.Read` would deny them. The run never writes to, locks or renames a source file.

**Residual.**
- Each published file is verified unchanged across its own copy window.
- A version can mix files captured a few seconds apart, so application-level changes spanning several notes are not verified as a set.
- A skipped file is missing from that version only. The previous version still holds its last stable copy, and the next run retries the file.

### 4.3 Interrupted copies: one naming and ownership rule (also used by §11; Role 1 item 5)

| | Staging | Drill |
|---|---|---|
| Created as | `pending\p-<stamp>-<hex16>\` | `restore-tests\d-<stamp>-<hex16>\` |
| Name regex (case-sensitive) | `^p-\d{8}T\d{6}Z-[0-9a-f]{16}\z` | `^d-\d{8}T\d{6}Z-[0-9a-f]{16}\z` |

- `<stamp>` is the run's R0 stamp. `<hex16>` is 8 bytes from `RNGCryptoServiceProvider` in lowercase hex. The folder is created only after its absence is confirmed.
- **Claim before create.**
  - Under the lock, the run appends `claim <name>` to `D:\omb-memory-backup\claims.log` and flushes it, then creates the folder.
  - When the folder is consumed (renamed into `versions\`, or deleted), the run appends `release <name>`.
  - `claims.log` holds only these names, never memory text or file names.
- **Ownership test `Test-Owned`** (one definition, used by W2 and §11). A child of `pending\` or `restore-tests\` is owned only if all of these hold:
  - it is a direct child of that folder;
  - its name matches that folder's regex;
  - `claims.log` has an open claim for it (more `claim` lines than `release` lines);
  - it has no reparse point on itself, on any entry inside it, or on any ancestor up to `D:\omb-memory-backup\`.
- Owned folders are deleted. The delete checks for reparse points entry by entry and never follows a link. After the delete, the run appends `release <name>`.
- Any other child is left untouched. It is counted as `foreignPending=N` or `foreignDrill=N` in `runs.log` (count only) and is shown at He's check.
- An open claim whose folder no longer exists (the trace of a P1 failure) is not an ownership candidate. W2 appends its `release` line.
- `versions\<stamp>` names match neither regex, so published versions can never be reclaim candidates.

## 5. Required set and count guard (relative)

- Rules 1, 2 and 4, and the absence part of rule 3, run first by name at §4 R3. No body is opened there.
- Rules 1–5 then run at §4 W5 on the source capture record `S` and the skip list `K`. They never run on staging or the manifest.
- **The present rule.** A file skipped as `changing-after-3-retries` exists in the source, so it counts as present. A file skipped as `vanished` is absent.

| # | Rule | Exit |
|---|---|---|
| 1 | Any of the 10 `MEMORY.md` files is absent | 3 |
| 2 | Any of the 10 `memory\` folders is absent | 3 |
| 3 | `team-memory.json` is absent, or decodes as UTF-8 but does not parse as JSON (stable, §4 C2) | 3 |
| 4 | The Notes class (`memory/*.md` plus `memory/log/*.md`, present per the rule above) is empty across all ten folders, on the first run and on every run | 3 |
| 5 | A previous published version exists, and `2 × total < previous total` or `2 × notes < previous notes`, where total and notes count present files (integer arithmetic; exactly 50% passes, below 50% fails) | 3 |
| — | `S` is empty: every candidate was skipped | 5 |
| — | A stable decode error, a staging write fault, a regex timeout or a structural reject | 8 (§13) |

- A workspace whose `memory\` folder exists but is empty is valid, provided rule 4 holds across all ten.
- **First run under r4.** Rule 5 compares only those previous manifest paths that match r4's `$allowedFile`. A drop caused only by the narrower scope therefore never trips rule 5.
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
  - `createdUtc` (the R0 stamp, equal to the version folder name) and `trigger` (`scheduled` or `manual`);
  - `refresh` (the W6 value);
  - `fileCount`;
  - `classCounts` (standing, notes, logs, team) and `perWorkspace` `{id: {standing, notes, logs}}`;
  - `gate`:
    - the R1 path counts and the R2 and W4 content counts (one per class, total, errors);
    - plus `deniedInScope`, `offAllowlist`, `unknownWorkspaces` and `excludedDepth` `{threads, other}`;
    - the W7 scan of `M` cannot be recorded inside `M`, so it goes to `runs.log` as `manifestGate`;
  - `dirs`: the sorted set `D` under rule DS (§1);
  - `files`: an array of `{path, bytes, sha256, lastWriteUtc}`;
  - `skipped`: an array of `{path, reason, attempts}`, sorted by path (empty when nothing was skipped);
  - `addedDuringRun`.

  Paths are relative to `$r`. For `dirs`, they are relative to the payload root, which mirrors `$r`. All paths use `/` and are sorted ordinally. Every comparison normalises `\` to `/` first.

## 7. Schedule, task and script (He decision 1)

- **Task:** `OpenMausBot-MemoryBackup` at task path `\`.
- **Trigger: one run a day at 03:00 Jakarta time, which is 20:00 UTC on the previous UTC day.**
  - There is exactly one trigger. It is created with `New-ScheduledTaskTrigger -Daily -DaysInterval 1 -At ...` and then given an explicit `StartBoundary` of `<setup date>T20:00:00Z`, with the `Z` suffix.
  - Jakarta has no daylight saving time, so the local time never moves.
  - A run missed while the computer is off starts when the computer is next available (`-StartWhenAvailable`).
- **Manual on-demand run.**
  - Once the task is enabled: `Start-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup'`.
  - Before enablement (the first manual run in the enablement order), the run account invokes `powershell.exe -NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger manual` directly.
  - Both paths run the same pinned script under the same lock (§4 W1). Both write the same run record with `trigger=manual`.
  - The scheduled action passes `-Trigger scheduled`.
- **Settings:** `-StartWhenAvailable`, `-MultipleInstances IgnoreNew`, `-ExecutionTimeLimit` 30 minutes.
- **Principal:** the current Windows user, `-LogonType Interactive`, `-RunLevel Limited`. No stored password, no S4U and no elevation.
- **Action:** `New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument '-NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger scheduled'`.
- **Execution policy, conditional.** If the effective policy is `RemoteSigned`, `Unrestricted` or `Bypass`, the action carries no flag. If it is `Restricted` or `AllSigned`, setup stops and reports (OQ3).
- **Registration:** `Register-ScheduledTask` without `-Force`. If a task with that name exists, setup stops.
- **Script pinning:** the reviewed sources are `artifacts\ws3-bot-memory-2026-12-02\backup\{WS3-Gates,Backup-BotMemory,Restore-Drill}.ps1`, written in the setup round. All three copies under `bin\` must have the approved SHA-256.
- **Setup read-back (F39):**
  - the trigger count is 1;
  - its `StartBoundary` ends in `T20:00:00Z`;
  - `DaysInterval` is 1;
  - `NextRunTime`, converted to Jakarta time, shows 03:00;
  - plus the action, `StartWhenAvailable`, `MultipleInstances`, `RunLevel`, and `Get-FileHash` of all three `bin\` scripts.
- **Enablement order:** register disabled, run the first backup by hand, pass the §9 drill and the §10 fixtures, then enable.

## 8. Retention (one rule, enforced at P2 of every run that reached W6)

> **Keep every verified version from the last 7 days. For older versions, keep only the newest verified version of each UTC day. Nothing older than 30 days survives a successful run.**

Ages are `now − createdUtc`, using the single R0 clock reading. The clock can be injected with `-NowUtc` for fixtures only. The script refuses that switch when the source root is the live data root.

- **Precise rule.**
  - A version with age ≤ 7 days is kept.
  - A version with 7 < age ≤ 30 days is kept only if it is the newest version of its UTC day among the versions older than 7 days.
  - A version older than 30 days is deleted.
- **Refresh before expiry.**
  - If content is unchanged and the newest verified version is older than 29 days, W6 sets `refresh`.
  - The run then publishes a fresh version from the current capture through W7–W10: manifest finalised with `refresh=true`, reconcile, drill, commit.
  - Only then does P2 prune. A current restore point therefore always exists before old ones go.
- **Before any deletion:** P2 step 1, the Phase V validate-only pass, which writes nothing.
- **If the refresh or its drill fails** before the commit:
  - nothing is pruned, and every existing version stays byte-identical;
  - the run logs `overdue=N` (versions older than 30 days);
  - it exits with the failing step's code, with `published=0`.
- **Prune mechanics.** Only folders directly under `versions\` qualify. Their names must match `^\d{8}T\d{6}Z\z`, they must contain `manifest.json`, and they must have no reparse point. Each deletion is followed immediately by its `pruned <stamp>` line (§4 P2).
- **Worst case under the daily schedule.** The scheduled run publishes at most one version per UTC day. That gives about 7 + 23 = 30 versions, plus any changed manual runs from the last 7 days. At today's size that is about 33 MB, plus about 1.1 MB per manual version.
- **Forget requests.** Older versions still hold material a bot was later told to forget. The owner reviews which versions are affected and authorises what to do with them.

## 9. Restore (drill and manual); content verified before any write

`bin\Restore-Drill.ps1 -Version <path> [-ValidateOnly]` is used:
- before every publish (§4 W9);
- before pruning (§4 P2, `-ValidateOnly`);
- as a standalone drill;
- as the required precondition of a manual restore.

**Phase V: validate, all in memory, before anything is written.** Each check adds to a counter.
- **V1** `manifest.json` is a regular file.
  - It is not a directory, its only stream is `:$DATA`, and there is no reparse point on it, on the version folder or on any ancestor up to `D:\omb-memory-backup\`.
  - Read it once, decode it as strict UTF-8 and parse it.
- **V2** Run §3 on the manifest bytes.
- **V3** Check the manifest contents:
  - `schema` = 3, and `fileCount` = the size of `files`;
  - every `path` in `files` and `skipped` is unique across both (`OrdinalIgnoreCase`), matches `$allowedFile`, does not hit `$deny`, and passes the §2 structural rejects;
  - every `skipped.reason` is `changing-after-3-retries` or `vanished`;
  - `dirs` satisfies rule DS conditions (b), (c) and (d) (§1).
- **V4** An independent `-LiteralPath` walk of `payload\` gives the same file set as `files`, and no `skipped` path is present. Its directory set passes `Test-DirSet` against `dirs`, including condition (a).
- **V5** Read each payload file once into memory. It must be a regular file with `:$DATA` only and no reparse point. Its length and SHA-256 must equal the manifest's.
- **V6** Run §3 on every payload buffer from V5, and on every path in `files`, `skipped` and `dirs`.
- **V7** Recompute `classCounts` and `perWorkspace` from the `files` paths and compare them with the manifest. Then apply §5 rules 1–4:
  - the present set is `files` plus the `changing-after-3-retries` entries of `skipped`;
  - the team file is parsed from its V5 buffer when it is in `files`.

Any non-zero counter means **exit 9, and no target folder is created.** With `-ValidateOnly`, the script stops here.

**Phase C: copy.**
- Claim and create the target (§4.3 for drills) only after confirming it does not exist.
- Create every `dirs` entry, then write the **V5 buffers**. Nothing is re-read from the version.
- Write the default stream only. A drill target is always outside live memory.

**Phase W: independent check of the result, with per-file hash comparison** (He decision 4).
- Walk the target with `-LiteralPath`.
- Report `files`, `dirs`, `verifiedHashes`, `missingOrMismatch`, `unlisted`, `excludedPaths`, `offAllowlist`, `altStreams`, `reparse`, `contentHits`, `contentErrors` and `skippedInVersion`, with §3 re-run on the restored bytes.
- **Pass** requires all of the following. Otherwise: exit 9.
  - `files` = `verifiedHashes` = `fileCount` > 0;
  - `Test-DirSet` passes for the walked directory set against `dirs`;
  - every other count except `skippedInVersion` is 0.

The script prints counts only.

**Manual restore** into the data root is outside this design's automation. It needs all of the following:
- Ryan's explicit go each time;
- the app stopped;
- a review of the forget requests made after the version's `createdUtc`;
- **a Phase V pass (exit 0, content gate included) on that version in the same session, copying only the V5 buffers;**
- for each path in that version's `skipped`, the operator names the earlier version that supplies it, and that version passes Phase V too.

A version that fails V2 or V6 cannot meet this precondition.

## 10. Setup-round fixtures (synthetic trees only, never live memory)

**Snapshot definitions:**
- **Tree hash:** the SHA-256 of the sorted `path|sha256` list of all files under a folder (by default `versions\`), taken before and after.
- **Root snapshot:** the SHA-256 of the sorted list of every directory path plus every `path|sha256` file entry under the fixture backup root. It includes `claims.log`, `runs.log` and `run.lock`, and whether each one exists.
- **Entries left:** children under `pending\` or `restore-tests\`, or files in a restore target, after the run ends.
- **Version delta:** `count(versions\ after) − count(versions\ before)`.

Each result is reported as `(exit, published)`. Unless a row says otherwise, every failing case leaves the `versions\` tree hash unchanged and 0 entries left. Origin labels:
- `rN-k`: Role 1's round 3 item k on r1.
- `RI-k`: Role 1's item k on r2.
- `fix k`: He's fix k.
- `D k`: He's decision k.

| # | Fixture | Expected | Origin |
|---|---|---|---|
| F1 | First run, Notes empty in the source | (3,0) at R3; backup root not opened | r1-4 |
| F2 | `team-memory.json` absent | (3,0) at R3 | r1-8 |
| F3 | `team-memory.json` valid UTF-8, not JSON, stable on re-read | (3,0) at W4 C2 | r1-8 |
| F4 | One `MEMORY.md` absent | (3,0) at R3 | — |
| F5 | Total below 50% of the previous version | (3,0) at W5 | — |
| F6 | Extra unlisted GUID folder, changed content | (6,1), `unknownWorkspaces=1`, folder never opened | r1-8 |
| F7 | Root: `config.json`, `config.json.bak.1`, `.env`, `.env.local`, `hook-tokens\x`, `providers\x`, `sessions.json`, `x.db`, `x.db-wal`, `x.db-shm`, `x.db-journal`, `x.db3`, `checkpoints\x`, `x.pem`, `id_ed25519`, `memory-journal\x` | 0 read, 0 staged | r1-1, D 3 |
| F8 | Directly in an allowed `memory\` and in `memory\log\`: the F7 names with `.md` appended, plus `x.db-journal.md`, `x.db3.md`, `log\x.db-journal.md`, `log\x.db3.md`, `a.db\n.md`; controls `normal.md`, `log\normal.md` | 0 excluded read, 0 excluded staged, controls published, exit 6 with `deniedInScope` ≥ 1 | r1-1, D 3 |
| F9 | One synthetic positive per class K1–K6 and S1–S5, in a note body, built at run time | (2,0), matching class ≥ 1, the positive never present in any staged file, 0 entries left, `versions\` tree hash unchanged | r1-3, RI-2, D 3 |
| F10 | The 10 original P2 prose lines (Role 2 review, probe P2) | gate total 0 over all 11 classes | r1-3 |
| F11 | One note rewritten on every read (each source re-read after staging differs), **plus** one other note updated once before the run and stable during it | (6,1). The changing note is listed in the manifest's `skipped` and in the `runs.log` line as `<path>|changing-after-3-retries|4`; no staged copy of it exists and it is not in the version. The stable updated note is published, and its W9 drill restore has SHA-256 equal to the source's | fix 2, fix 3, RI-2, D 2 |
| F12 | A note added after enumeration | (0,1) when other content changed; `addedDuringRun=1`; the new note is not in this version; the next run publishes it | fix 3 |
| F13 | No change, newest version 1 day old | (0,0), P2 ran, 0 entries left | r1-6 |
| F14–F18 | Drill: payload altered, deleted, extra `.env`, case-duplicate path, junction `payload\` subfolder | exit 9; F17–F18 fail in Phase V with no target | D 4 |
| F19 | Second instance while one runs (scheduled plus manual) | exit 4 | D 1 |
| F20 | `-DryRun -NamesOnly` over live candidate names | `deniedInScope`, `offAllowlist`, `excludedDepth.threads` and `excludedDepth.other` reported; **0 file bodies opened**; backup root not opened; any non-zero count is reviewed before enablement | r1-1, RI-1, OQ5 |
| F21 | Note named with a synthetic K2 shape, clean body | (2,0) at R2; backup root not opened | r1-2 |
| F22 | `-DryRun` on a fixture tree | counts printed, `guard5=notEvaluated`; root snapshot unchanged | r1-2, RI-1 |
| F23 | Note body with a synthetic no-digit bearer value of 30 characters | (2,0), class S4 ≥ 1, K4 = 0 | r1-3 |
| F24 | Function test of `Test-PublishSet`: `S` has one `memory/` note and one `memory/log/` note; the manifest and staging both omit the log note | mismatch; end-to-end with the same fault injected into staging: (9,0) | r1-4 |
| F25 | Good control: one workspace has notes and a `memory\log\` note, nine have empty `memory\` folders | (0,1); `dirs` has exactly 22 entries (the 21 required plus that `memory/log`); staged and restored walks pass `Test-DirSet`. Control with no `memory\log\` anywhere: `dirs` = 21 | r1-4, RI-2 |
| F26 | Previous notes 10, current 5, and separately current 4 | (0,1) and (3,0) | r1-4 |
| F27 | Version whose payload body holds a synthetic positive, with length and hash equal to the manifest | Phase V exit 9, 0 target entries; manual-restore precondition not met; clean control exit 0 | r1-5 |
| F28 | `manifest.json` replaced by a directory, and separately by a junction | Phase V exit 9, no target | r1-5 |
| F29 | Retention with the clock fixed at T = `2026-12-31T12:00:00Z`; versions created at `20261224T120000Z` (7 d), `20261223T130000Z` (8 d − 1 h), `20261223T120000Z` (8 d), `20261201T120000Z` (30 d), `20261130T120000Z` (31 d) | deletions, in that order: **0,0,1,0,1** (the 8 d − 1 h version is the newest of 2026-12-23, so 8 d goes) | r1-6, RI-6 |
| F30 | Content unchanged for 31 days, two versions on the same UTC day 31 days ago | (0,1); SHA-256 of `M` = staged `manifest.json` = published `manifest.json`; published `refresh=true`; then versions older than 30 days = 0 | r1-6, RI-3 |
| F31 | As F30, but the refresh drill (W9) is forced to fail | (9,0), no pruning, tree hash unchanged, `overdue=2` logged, 0 entries left | r1-6 |
| F32 | Process killed after the staging folder is created | next run: that `p-` folder removed; `pending\foo` and an unclaimed `p-…`-shaped folder untouched; `foreignPending=2`; tree hash unchanged | r1-7 |
| F33 | Process killed after the drill folder is created | next run: that `d-` folder removed; `restore-tests\bar` untouched; `foreignDrill=1`; tree hash unchanged | r1-7 |
| F34 | A note with invalid UTF-8, stable on re-read | (8,0), 0 entries left | r1-8 |
| F35 | Unchanged content plus an extra GUID folder | (6,0) | r1-8 |
| F36 | `Select-String -SimpleMatch '$deny ='` over the three `bin\` scripts | exactly 1 hit, in `WS3-Gates.ps1` | r1-1 |
| F37 | One note changes during attempts 1 and 2, then stays stable | accepted on attempt 3; `skipped` empty; (0,1) | fix 2 |
| F38 | Depth: `memory\x.md`, `memory\log\y.md`, `memory\threads\t.md`, `memory\a\b.md`, `memory\a\log\d.md`, `memory\log\z\c.md` | only `x.md` and `log/y.md` staged; `excludedDepth.threads=1`, `excludedDepth.other=2` (`a`, `log/z`); those three folders never entered; (0,1) | fix 4, OQ5 |
| F39 | Task read-back after registration (§7) | 1 trigger, `StartBoundary` ends in `T20:00:00Z`, `DaysInterval` 1, `NextRunTime` is 03:00 Jakarta; a manual run logs `trigger=manual` | fix 1, D 1 |
| F40 | A `MEMORY.md` rewritten on every read | (6,1); it is listed in `skipped`; rule 1 still passes; Phase V7 passes | fix 2 |
| F41 | Every candidate rewritten on every read | (5,0), 0 entries left, tree hash unchanged | fix 2 |
| F42 | One note gives a torn read: invalid UTF-8 on attempt 1, valid on attempt 2 | accepted on attempt 2, (0,1), no exit 8 | fix 2 |
| F43 | Fixture backup root with no `run.lock` and a claimed interrupted `p-` folder (open claim in `claims.log`, partial payload); run `-DryRun -NamesOnly`, then `-DryRun` | both: root snapshot unchanged (every directory, every file byte, `claims.log`, `runs.log`); `run.lock` not created; the claimed folder still present; `-NamesOnly` body opens = 0 | RI-1 |
| F44 | `Test-DirSet` negatives on the F25 control tree (21 entries): (a) remove each required directory from the staged walk only; (b) remove it from both the walk and `dirs`; (c) add `workspaces/<id>/other`, `workspaces/<unlisted GUID>` or a top-level `extra` to the walk only; (d) add it to both | every case fails (21/21, 21/21, 3/3, 3/3) and end-to-end gives exit 9. Controls: adding an existing `workspaces/<id>/memory/log` to both passes; adding `workspaces/<id>/memory/threads` to both fails | RI-2, OQ5 |
| F45 | Normal content change, newest version 1 day old | (0,1), published `refresh=false`, SHA-256 of `M` = staged = published | RI-3 |
| F46 | Commit-point injection, versions `before` = 2: (a) W9 drill fails; (b) P1 `claims.log` append fails; (c) P2 pre-prune Phase V fails; (d) P2 deletion fails after one prune; (e) no fault, one prune | (a) (9,0), delta 0; (b) (1,1), delta 1; (c) (9,1), delta 1, nothing pruned; (d) (1,1), delta 0, one `pruned` line; (e) (0,1), delta 0, one `pruned` line. In every case delta = `published − pruned` and the published version exists | RI-4 |
| F47 | Uninstall (§11) on a fixture root holding F32's and F33's foreign items (`pending\foo`, an unclaimed `p-…`, `restore-tests\bar`) plus one owned `p-` and one owned `d-` | owned folders gone; foreign items' tree hash unchanged; `pending\` and `restore-tests\` kept because they are non-empty; `bin\`, `run.lock`, `runs.log`, `claims.log` gone; `versions\` unchanged; residue reported as `foreignPending=2 foreignDrill=1`. Control without foreign items: `pending\` and `restore-tests\` removed, residue = `versions\` only | RI-5 |

## 11. Uninstall and rollback (Role 1 item 5)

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

Whichever option is chosen copies only a verified local version, through the same gates, and keeps 8 weekly versions off-machine.

## 13. Exit codes, publication record, run record and failure matrix

The exit code and publication are **independent fields** (Role 1 item 4). `published` ∈ {0, 1} is **1 if and only if this run's W10 rename succeeded**. A later failure never resets it.

| Code | Meaning | Where it can arise | `published` |
|---:|---|---|---|
| 0 | OK, no coverage gap | — | 0 (unchanged) or 1 (changed or refresh) |
| 1 | Argument, setup or unexpected error; W10 rename failure; P1 release-append, P2 deletion or P3 log-write failure | R0, W10, P1–P3 | 0 at R0/W10; **1** at P1–P3 if W10 succeeded |
| 2 | Backup-side content gate hit: path names, payload buffer before staging, manifest, staging recheck | R2, R4, W4 C3, W7, W8 | 0 |
| 3 | Required set: absent file or folder, `team-memory.json` not JSON (stable), Notes = 0, count guard | R3, R4, W4 C2, W5 | 0 |
| 4 | Run lock held | W1 | 0 |
| 5 | Every candidate file skipped (`S` empty); in `-DryRun`, every candidate would be skipped | W5, R4 | 0 |
| 6 | No failure, with coverage gaps: `skipped` > 0, `unknownWorkspaces`, `deniedInScope`, `offAllowlist` | end of run | 0 (unchanged) or 1 (changed or refresh) |
| 8 | Stable decode error (any file, team file included), staging write fault (W4 C4, W7 re-read), regex timeout, structural reject | R1–R4, W4, W7 | 0 |
| 9 | Reconcile (W8), pre-publish drill (W9), any restore-side content hit (§9 V2, V6, Phase W), or the pre-prune Phase V (P2) | W8, W9, P2 | 0 at W8/W9; **1** at P2 if W10 succeeded |

- **Precedence.** The first failing step in §4 order sets the code. Code 6 applies only when no step failed. `excludedDepth` and `addedDuringRun` are counted but never set a code.
- **Consistency rule** (checked by F46 and at He's check):
  - version delta = `published − pruned`;
  - `published=1` ⇔ `version=<stamp>` is in the run line ⇔ `versions\<stamp>\` exists after the run.

**Run record.** `runs.log` gets one run line per run, in UTF-8 with LF, with these fields only:
- UTC time, `trigger` (`scheduled` or `manual`), exit, `published`, `version` (stamp or empty), `refresh`, attempts total;
- class counts, gate counts, `manifestGate`, `excludedDepth.threads`, `excludedDepth.other`, `addedDuringRun`, `removedSincePrevious`, `overdue`, `foreignPending`, `foreignDrill`, `pruned` count;
- `skippedCount` and **`skipped`: every skipped file as `<relative path>|<reason>|<attempts>`**, sorted by path.

`runs.log` also gets one `pruned <stamp>` line per deletion (§4 P2).
- The only file names in `runs.log` are the relative paths of skipped files. Each one has already passed `$allowedFile`, `$deny`, the structural rejects and the §3 name gate (R2).
- No memory text, no other file name and no exception text is written.
- For a published version, the manifest's `skipped` array holds the same entries.

**Failure matrix (per-file and run outcomes).**

| Situation | What the run does | Logged | Exit, published |
|---|---|---|---|
| **File still changing after 3 retries** | **Skipped: staged copy deleted, run continues with the next file** | **`skipped` entry `<path>|changing-after-3-retries|4`** | **6, and the run publishes the rest normally (1 if changed, 0 if not)** |
| File changed mid-copy, stable on retry 1–3 | Accepted on that attempt | attempts total | 0 (or 6 for another gap), 1 if changed |
| Torn read (decode or JSON fails, source re-read differs) | Treated as a changed file: retry, then skip as above | as above | as above |
| File vanished during the run (not required) | Skipped, no retry | `skipped` entry `<path>|vanished|1`, `removedSincePrevious` | 6, 1 if changed |
| Required file vanished (`MEMORY.md`, `team-memory.json`) | Required-set failure | counts | 3, 0 |
| Required file still changing after 3 retries | Skipped; counts as present (§5) | `skipped` entry | 6, 1 if changed |
| Every candidate skipped | Nothing to publish; own staging removed | `skipped` entries | 5, 0 |
| File added after enumeration | Not in this version | `addedDuringRun` | unaffected |
| Folder deeper than `memory/` or `memory/log/`, including `memory/threads/` | Never entered | `excludedDepth.threads` / `.other` | unaffected |
| Content-gate hit on the backup side | Fail closed; own staging removed; versions untouched | gate counts only | 2, 0 |
| Content-gate hit inside a restore (drill or pre-prune) | Fail closed | gate counts only | 9; 0 before the commit |
| Stable decode error | Fail; own staging removed | counts | 8, 0 |
| W10 rename fails | Nothing replaced; own staging removed | counts | 1, 0 |
| P1 or P3 write fails after the commit | Version stays published | as far as writable | 1, 1 |

- **F12 conflict with r2 resolved.** r2's F12 expected a whole-set restart. r4 has no whole-set restart, so F12 now expects the run to publish without the added file and to count it as `addedDuringRun`.
- **Default reader.** He reads the last run line and `LastTaskResult` at the first project check of each day.
  - He reports any of these to Ryan (OQ4):
    - a non-zero code;
    - any `skipped` entry;
    - `excludedDepth` different from the previous run;
    - `overdue` > 0 or `foreign*` > 0;
    - a broken consistency rule;
    - no successful run in the last 26 h (one daily run plus 2 h).
  - The same file appearing in `skipped` on 2 runs in a row is reported as a stuck file.

## 14. Enablement and verification boundary

- The setup round starts only after Role 1 and Role 2 both say `APPROVED` on this file's SHA-256 in the same round, and He and the user have cleared it. Nothing is registered as a live scheduled job before that (He decision 5).
- **Setup order:**
  1. Write the three scripts in `artifacts\`, then review them.
  2. Install the pinned copies.
  3. Register the task disabled.
  4. Take the `-DryRun -NamesOnly` and `-DryRun` counts.
  5. Do the first manual run.
  6. Run the §9 drill and the §10 fixtures.
  7. Enable.

**Results carried from the two r3 drafts.** These checks were run in memory on synthetic inputs only, in the drafts' own rounds. The regexes, `$gate`, §5 rule 5 and §8 are byte-identical in r4, so these results hold for r4 as written:

| Check | Result | Source |
|---|---|---|
| `$allowedFile`, 13 cases (5 accept: team file, `MEMORY.md`, `memory/x.md`, `memory/log/x.md`, `memory/log.md`; 8 reject: `memory/a/b.md`, `memory/log/a/b.md`, `memory/a/log/x.md`, `memory/x.txt`, `memory/x.md/y.md`, `memory/.md`, unlisted GUID, trailing newline) | 13 of 13 as expected | draft A |
| `$allowedDir`, 7 cases (accept `workspaces`, `<id>`, `memory`, `memory/log`; reject `memory/a`, `memory/log/a`, `memory/a/log`) | 7 of 7 as expected | draft A |
| He's OQ5 samples with the ID slot set to `x` (shape test), and again with a pinned ID | 9 of 9 and 9 of 9; pinned rule rejects `workspaces/x/MEMORY.md` | draft A |
| `2026-12-03T20:00:00Z` converted with the Windows `SE Asia Standard Time` zone | 2026-12-04 03:00 Jakarta | draft A |
| Dry-run modes on a fixture root with a claimed interrupted `p-` folder | root snapshot unchanged, no lock created, `-NamesOnly` body opens 0 | draft B (RI-1) |
| Manifest finalised before its scan: F30 and a normal change | `refresh` equal in run and manifest; `M` = staged = published | draft B (RI-3) |
| Commit-point cases (F46 a–e) | delta = `published − pruned` in all five | draft B (RI-4) |
| Uninstall with foreign and owned items (F47) | foreign tree hash unchanged, owned left 0 | draft B (RI-5) |
| F29 with its own times | deletions 0,0,1,0,1 | draft B (RI-6) |

**Checks on this exact file (r4 round).** These are reported in the round report together with this file's SHA-256, because a file cannot hold its own hash:
- He's 7 allow-list samples, run on the `$allowedFile` line extracted from this file;
- the 13 and 7 cases above, re-run on the extracted lines;
- the old-schedule text search;
- BOM and line-ending checks.

**Not verified** (no implementation exists; all of these belong to the setup round):
- every §10 fixture end-to-end;
- `Test-DirSet` under r4's narrower walk. Draft B modelled it under the any-depth walk. The 21 required entries are unchanged, but F25's 22-entry case and F44's `memory/threads` control are new in r4;
- per-file retry timing, and `GetFileInformationByHandle` through P/Invoke;
- reparse-point and link checks in reclaim and uninstall;
- F10 against the original P2 prose lines;
- F20's live `deniedInScope`, `offAllowlist` and `excludedDepth` counts. No data-root name has been read since r1;
- ACLs, BitLocker and disk checks, and the task read-back (F39).

This round created nothing under `D:\` outside this file, registered no task, and opened no memory or journal content.

## Open questions (default applies until answered)

- **OQ1** Off-machine option (§12). Default: none, local only.
- **OQ2** Restore administrator identity (§6). Default: the run account only.
- **OQ3** Execution policy `Restricted` or `AllSigned` (§7). Default: stop at setup and report.
- **OQ4** Who reads failures (§13). Default: He's daily first check.
- **OQ5** Answered by He's scope ruling (§1, §17).

---

## 15. Earlier closures

Role 1's round 3 items r1-1 to r1-8 (review `1C3BF8E0…8069`) stay closed as in r2 §15, with these r4 changes:
- step references follow §4's R/W/P labels;
- item 1's F8 uses `log\` instead of `sub\`;
- item 4's F24 and F25 use `memory/log/` instead of a deep note;
- item 6's F29 is the RI-6 recomputation;
- item 8's exit 5 now means "every candidate skipped".

Earlier closures (R1-1…R1-6, R2-1…R2-7, C1–C18, S1–S5) carry over from r1, except where r2 §15 or this revision supersedes them.

## 16. Closure tables

### 16.1 He's fixes 1–5 on r2 (from draft A)

| Fix | Closed in r4 | Mechanical acceptance |
|---|---|---|
| 1 Daily 03:00 Jakarta plus manual | §7 trigger, manual run, read-back; §8 worst case; §13 26 h rule | A case-insensitive search of this file for the old schedule strings named in He's acceptance criteria gives 0 hits. The search strings live in the round report, not here, so the file cannot match itself. §7 states `T20:00:00Z`. Setup: F39. |
| 2 Re-read and hash the source after staging; per-file retry 3; skip only that file; batch continues | §4 W4 C1–C7; failure-before-commit paragraph; §5 present rule; exit 5 redefined | C5 (source re-read) follows C4 (staged write). Setup: F11, F37, F40, F41, F42. |
| 3 Log every skipped file by relative path and reason; failure-matrix row; F12 | §13 run record `skipped`, failure matrix first row, F12 note; §6 manifest `skipped`; §9 V3, V7 | The failure matrix's first row reads "File still changing after 3 retries": skipped, logged, publishes. Setup: F11, F12. |
| 4 Narrow allow-list | §1 table; §2 `$allowedFile`, `$allowedDir`, excluded-depth rule; §6 `excludedDepth` | §14 7 samples, 13/13, 7/7. Setup: F38, F20. |
| 5 Trace table | §17 | §17 has one row for each of decisions 1–5, OQ5 and Role 1's items 1–6. |

### 16.2 Role 1's six items on r2 (from draft B; labelled RI-1 to RI-6)

| Item | Closed in r4 | Mechanical acceptance |
|---|---|---|
| RI-1 Read-only path before any modifying step | §4 phases R/W/P; R0–R4 before W1; §4.1 modes table (`-NamesOnly` = R0–R3, 0 bodies; `-DryRun` = R0–R4; backup root untouched by both) | Setup: F43, F20, F22, F21 (exit at R2, root not opened). |
| RI-2 Directory set includes structural parents, one rule in every place | §1 rule DS and `Test-DirSet` (a)–(d); §4 R1, W3, W8, W9; §6 `dirs`; §9 V3, V4, Phase W | Setup: F25 (21 and 22), F44. |
| RI-3 Final manifest fixed before it is scanned | §4 W6 (decide) → W7 (finalise and serialise once, scan `M`, write `M`); §6 fields; §8 refresh path | Setup: F30, F45. |
| RI-4 Commit at the rename; failures before and after it | §4 W10 commit point, failure-before-commit paragraph, Phase P, "How to check publication"; §3 "where a hit leads"; §13 table and consistency rule | Setup: F46; F27 and F14–F18 give 9, as §13 does for restore-side hits. |
| RI-5 Uninstall reuses ownership and keeps unknown items | §4.3 `Test-Owned` (single definition); §11 steps 4–9 | Setup: F47. |
| RI-6 F29 recomputed with its own ages | §10 F29 (pinned T and five created stamps, deletions 0,0,1,0,1) | Carried in-memory result (§14). Setup: F29. r2 and `r2-string-checks.ps1` stay byte-identical. |

## 17. Trace: He's decisions 1–5, the OQ5 ruling and Role 1's six items → sections

| Source | Rule | Section(s) | Conflict in the merge and resolution | Mechanical check |
|---|---|---|---|---|
| He decision 1 Schedule | Once a day at 03:00 Jakarta, plus a manual on-demand run; not several runs a day | §7; §8 worst case; §13 26 h rule | Draft B §7 still carried the r2 multi-run trigger table. **Decision 1 wins**: that table is dropped entirely | 0 hits for the §16.1 fix 1 search; exactly one trigger with `T20:00:00Z`; F39 |
| He decision 2 Safe read | No locks on live files, never write them; stage, hash, then re-read the source and compare; retry up to 3 times, then skip and log by name; never fail the whole run for one changing file | §4 W4 C1–C7 and "Why the reads do not block"; §5 present rule; §13 | Draft B's R2–R3 used an in-memory set-level recheck with a whole-set restart and an exit 5 for "source unstable". **Decision 2 wins**: per-file stage, re-read and compare, per-file skip; the whole-set restart is removed and exit 5 means every candidate was skipped. Because staging is a write, it sits in Phase W (W4), not Phase R | C1 share mode `ReadWrite | Delete`, read-only; C5 after C4; F11, F37, F40, F41, F42 |
| He decision 3 Contents | Memory files only; no `config.json`, keys, tokens, `.env` or credential files; fail closed on a secret pattern | §1; §2 `$allowedFile`, `$deny`; §3; §4 R2, W4 C3, W7, W8 | Draft A sent restore-side hits to exit 2; draft B sent them to exit 9. **Role 1's exit 9 is kept**: both fail closed with `published=0` before the commit and versions untouched, so decision 3 holds either way | §14 regex results; F7, F8, F9, F21, F23, F38 |
| He decision 4 Destination and verification | Local only; verification is a restore into a scratch folder with per-file hash comparison; no external accounts, no off-machine copy | §6 root; §9 V5 and Phase W `verifiedHashes`; §4 W9; §12 nothing chosen | none | F11 (stable note restores with equal hash), F14–F18, F25, F27, F28 |
| He decision 5 Install | Nothing registered as a live scheduled job until both Builders sign the same revision | Header; §7 enablement order; §14 | none | This round created nothing under `D:\` and registered no task |
| OQ5 Scope (final ruling; replaces decision 3's wording) | Exactly `team-memory.json` (root only), `workspaces/<id>/MEMORY.md`, `workspaces/<id>/memory/*.md` (top level), `workspaces/<id>/memory/log/*.md`; `memory/threads/`, other subfolders and deeper levels not read, not staged, counted by folder only; a skipped file is never filled from an older copy | §1; §2; §4 W4 C6; §6 `excludedDepth`; §13 | Draft B's §1 and §2 used any-depth notes (`memory/**/*.md`, `(?:[^/]+/)*`). **OQ5 wins**: r4 uses draft A's `$allowedFile` and `$allowedDir`, and rule DS is narrowed to `memory` and `memory/log` | He's 7 samples on the extracted `$allowedFile` line; F38, F44 |
| Role 1 item 1 (RI-1) Read-only phase and modes | Nothing under the backup root is opened before the first write step; dry-run modes never touch it | §4 Phase R, §4.1 | Draft A took the lock and reclaimed before enumerating. **RI-1 is adopted**: lock and reclaim move to W1–W2. Draft A's in-memory dry run becomes R4 | F43, F20, F22 |
| Role 1 item 2 (RI-2) Directory set rule DS | One definition of `D`, with structural parents and empty folders, used in every place | §1 DS, `Test-DirSet`; §4; §6; §9 | Adopted, narrowed by OQ5 (see that row) | F25, F44 |
| Role 1 item 3 (RI-3) Manifest final before scan | Every manifest field fixed and serialised once, then scanned, then written | §4 W7 | Compatible with decision 2: payload staging (W4) now precedes `M`, but `M` is still finalised once, scanned, then written, and never re-serialised | F30, F45 |
| Role 1 item 4 (RI-4) Commit point and publication record | `published` is tied to the W10 rename and never reset by later failures | §4 W10, Phase P; §13 | Adopted; draft A's exit table is rewritten to the "where" and `published` columns | F46 |
| Role 1 item 5 (RI-5) Uninstall ownership | Uninstall reuses `Test-Owned`, deletes owned items only, keeps foreign items | §4.3; §11 | Draft A's whole-folder delete is replaced | F47 |
| Role 1 item 6 (RI-6) F29 recomputation | F29 uses its own pinned clock and ages | §10 F29; §14 | Draft A's loose F29 wording is replaced by draft B's pinned row | F29 |

Where this design is stricter than a decision, the stricter rule stands, as He allowed. A stable invalid-UTF-8 file, or a content-gate hit in any one file, still stops the whole run (exit 8 or 2). Decision 2's "never fail the whole run" covers files that keep changing, and decision 3 requires failing closed.
