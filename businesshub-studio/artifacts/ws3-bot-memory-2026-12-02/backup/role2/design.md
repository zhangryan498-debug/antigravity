# WS3 · Bot memory backup · Design round 1 · Role 2 independent draft

- Author: Framework Builder & Reviewer (Role 2). Written without reading `backup\role1\`.
- Basis: `decisions-ryan-2026-12-02-r3.md` row D3 ("Bot memory backup: Set up a backup for bot memory.") and its guardrails.
- Date of all listings: 2026-12-02, 23:04–23:07 Jakarta time, on the host that holds `C:\Users\28030\.openmausbot` (Windows PowerShell 5.1.26100.9818).
- Status of this round: design only. Nothing was installed, copied, scheduled or deleted. No file under `.openmausbot` was opened; only names, sizes, counts and timestamps were listed. The commands are quoted in Appendix A as L1–L14.
- Abbreviation: `<DATA>` = `C:\Users\28030\.openmausbot`.

## 1. What is backed up (allow-list)

The backup copies exactly three path shapes. Anything that does not match one of them is not copied, whatever the deny-list in section 2 says.

| # | Allow-list entry | Listing | Found | Why in |
|---|---|---|---|---|
| A1 | `<DATA>\workspaces\<botId>\MEMORY.md` | L3, L5b | 10 files, one per workspace, 211–2,828 bytes | Each bot's long-term memory file. |
| A2 | `<DATA>\workspaces\<botId>\memory\**\*.md` | L5b | 24 files in 10 workspaces: 2 topic notes, 19 daily logs under `memory\log\`, 3 conversation notes under `memory\threads\` | Topic notes, daily logs and per-conversation notes. Only `.md` is accepted; L14 shows the set holds no other extension today. |
| A3 | `<DATA>\team-memory.json` | L1, L11 | 1 file, 11,817 bytes at 23:04:39 | The team-memory store. It is the only top-level file whose name says team memory (L4). |

Total at listing time (L14): **35 files, 667,159 bytes**, 34 `.md` and 1 `.json`. No reparse point exists inside any `memory\` folder (L5b, `reparse=False` on every row).

`<botId>` must match a 36-character GUID. All 10 workspace folders do (L3).

Candidates considered and their decision:

| Candidate | Listing | Decision | Why |
|---|---|---|---|
| `bots\<botId>\SOUL.md` (10 files, 63,368 bytes) | L4, L7 | **Out** | Standing instructions, not memory. They are a mirror; the record in `bots.json` is the source of truth. D3 names memory only, and I do not widen it. See open point O2. |
| `bots.json` (219,000 bytes) | L1 | **Out** | App-owned record of every bot's setup (model, folder, approval level). It is not memory, it is rewritten by the running app, and a hand restore races the next save. Its content was not opened, so it is treated as possibly sensitive. |
| `bots\<botId>\history.ndjson` (10 files), `bots\*\data.duckdb`, `bots\*\sheet.json` | L7 | **Out** | Histories and a bot's data tables, not memory. |
| Skills: `workspaces\<botId>\skills\**` (1 file, in He's workspace), `skills-library\`, `skill-state\` | L2, L5b, L8 | **Out** | Procedures, not memory. They have their own revision store. |
| `memory-journal\<botId>.ndjson` (10 files, 15,973,868 bytes) | L6 | **Out in this draft** | The name suggests a change journal for memory, but the content was not opened in this read-only round, so I cannot state what it holds or that it is free of secrets. It is 24 times the size of the allow-list and is appended to all day. See open point O1. |
| `memory-upkeep.json` (4,175 bytes) | L1, L11 | **Out** | By name, state of the upkeep job, not memory. Not needed to restore A1–A3. |
| `section-contexts.json` (2,817 bytes) | L1, L11 | **Out** | Shared section context that the person manages in settings. It is reference text, not bot memory. |
| Everything else inside `workspaces\<botId>\` (8,684 files: evidence folders, zips, logs, scripts) | L3, L9 | **Out** | Work output, not memory. This area also holds 5 `.env*` files (L10b), which is the main reason the allow-list is by path shape and not "the workspace folder". |
| `messages.db`, `runtime.db`, `bursts.db` and their `-wal`/`-shm` files | L1 | **Out** | Conversations and runtime state in live SQLite files (62 MB plus a 4 MB write-ahead log). Not memory files, and not safe to file-copy while the app runs. |
| `task-workspaces\`, `attachments\`, `events\`, `tool-results\`, `decisions\`, `usage\` | L2 | **Out** | Thread files, uploads, logs. Not memory. |
| `providers\*\projects\*\memory\` | L4 | **Out** | Engine-side folders that live under `providers\`, which also holds a sign-in token file (L4). The whole `providers\` tree is in section 2. |

Bots that live on the person's other computers are not on this host and are outside this design.

## 2. What is never backed up, and the gates

### 2.1 Deny-list

These are refused even if a later edit of the allow-list would let them in. The script checks every staged path against this list after the copy and before publishing.

| Never backed up | Listing | Count seen |
|---|---|---|
| `config.json` and every `config.json.bak.*` | L1 | 1 + 10 backups |
| Any `.env*` file | L10b | 5 under `workspaces\` |
| `hook-tokens\` | L2, L4 | 98 files |
| `providers\` (holds a sign-in token file) | L2, L4 | 919 files |
| `attachment-names.key`, any `*.key`, `*.pem` | L1, L4 | 1 |
| Any file or folder whose name contains `token`, `credential` or `secret` | L4 | — |
| `checkpoints\` | L2 | 2,241 files |
| `bots.json`, `sessions.json`, `*.db`, `*.db-wal`, `*.db-shm` | L1 | — |

Deny pattern, applied to each relative path (case-insensitive):

```
(?i)(^|\\)(config\.json[^\\]*|\.env[^\\]*|bots\.json|sessions\.json|checkpoints|hook-tokens|providers|[^\\]*\.key|[^\\]*\.pem|[^\\]*token[^\\]*|[^\\]*credential[^\\]*|[^\\]*secret[^\\]*|[^\\]*\.db(-wal|-shm)?)(\\|$)
```

Allow pattern, which every relative path must match:

```
^(team-memory\.json|workspaces\\[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\(MEMORY\.md|memory\\.+\.md))$
```

### 2.2 Secret-scan gate (content)

The gate runs on the staged copy, never on the live files, and before the snapshot is published. It reports **counts only**: one integer per pattern class and one total. It never prints a match, a line, a line number or a file name with a match next to it. A total above 0 blocks the run: the staging folder is removed, no snapshot is published, the exit code is 2, and the run log records the counts.

| Class | Pattern (.NET regex) |
|---|---|
| S1 provider key shapes | `sk-[A-Za-z0-9_\-]{20,}` · `gh[pousr]_[A-Za-z0-9]{36,}` · `github_pat_[A-Za-z0-9_]{40,}` · `AKIA[0-9A-Z]{16}` · `AIza[0-9A-Za-z_\-]{35}` · `xox[baprs]-[A-Za-z0-9\-]{10,}` |
| S2 private key block | `-----BEGIN [A-Z ]*PRIVATE KEY-----` |
| S3 signed web token | `eyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}` |
| S4 bearer value | `(?i)bearer\s+[A-Za-z0-9._\-]{20,}` |
| S5 named value | `(?i)(api[_-]?key|secret|token|password|passwd|pwd)\s*["']?\s*[:=]\s*["']?[A-Za-z0-9+/_\-]{16,}` |

Design choices:

- The patterns match values, not words. Memory logs discuss tokens and keys in prose all day; a word-level pattern would block every run and train everyone to ignore the gate.
- A blocked run is not auto-fixed. Redacting memory is a memory change and goes through the owning bot, not through the backup script.
- Not adopted: comparing staged content against the real values in `config.json`. It would make the backup script a reader of secrets, which is a worse trade than the gap it closes.
- Known limit: a secret in a shape outside S1–S5 passes. The path allow-list is the primary control; the scan is the second one.

### 2.3 Count guard

The script fails the run (exit code 3, nothing published) when the staged set has fewer than one `MEMORY.md` per workspace folder, has 0 files, or has under half the file count of the previous snapshot. Reason: in this round the wildcard form `Get-ChildItem "<DATA>\workspaces\*\memory" -Recurse -Force -File` returned **0 rows** on this host (L5), while the per-workspace literal form returned all 24 (L5b). An enumeration that silently returns nothing would otherwise publish an empty "successful" backup. The script must use the literal form.

## 3. Destination

### 3.1 Local, versioned (recommended, no confirmation needed beyond approval of this design)

`D:\omb-memory-backup\` — does not exist today (L12). It is outside the repository: the git top level is `D:\work\antigravity`, and this path is not under it. Drive D: has 339.5 GB free (L12). It is a different volume from the source on C:.

```
D:\omb-memory-backup\
  bin\Backup-BotMemory.ps1        approved script, SHA-256 pinned in the converged design
  snapshots\<yyyyMMddTHHmmssZ>\   one folder per published snapshot (UTC stamp)
      data\team-memory.json
      data\workspaces\<botId>\MEMORY.md
      data\workspaces\<botId>\memory\...
      manifest.json                path, bytes, sha256, lastWriteUtc per file; counts; gate counts
  _staging\                       work area, empty between runs
  restore-test\                   targets of restore verification
  runs.log                        one line per run: stamp, result, counts. No file content.
```

Versioning is by snapshot folder plus manifest, not by a git repository. Reasons: restore verification stays three plain commands; pruning does not rewrite history; and on this host `git` resolves to a `.cmd` shim in the user profile (L12), which is one more thing that can be missing when a scheduled task runs.

Not verified: whether C: and D: are the same physical disk. If they are, the local copy protects against deletion and corruption but not against disk loss. That is what 3.2 is for.

### 3.2 Off-machine — **needs confirmation** (Ryan's account and approval)

| Option | What it needs | Notes |
|---|---|---|
| **O-A (recommended): a private GitHub repository**, one commit per changed snapshot, pushed by the same script | Ryan creates the private repository and approves that memory text is stored with a third party. Needs a push credential on this host, which I did not check. | Text diffs between versions; the host's push protection acts as a third secret gate. Content is not encrypted at rest beyond the provider's own. |
| O-B: a Google Drive folder in Ryan's account, one zip per day | Ryan's Google account and approval. | Works without git. No diffs, and the upload path would run through a bot's connected app, so the backup would depend on the app it protects. |

Until Ryan confirms one of them, the setup is local only and the converged design must say so in its first line.

## 4. Mechanism

- **Language:** Windows PowerShell 5.1, built-in cmdlets only (`Get-ChildItem`, `Copy-Item`, `Get-FileHash`, `Select-String`, `ConvertFrom-Json`). No module, no install.
- **Draft location:** `artifacts\ws3-bot-memory-2026-12-02\backup\Backup-BotMemory.ps1` after convergence. Each role's draft stays in its own `backup\roleN\` until then. `artifacts/` is untracked, so the draft is not in the repository's tracked code. Not written in this round; this file specifies it.
- **Installed location (setup round only):** `D:\omb-memory-backup\bin\Backup-BotMemory.ps1`, a copy whose SHA-256 equals the approved draft. The task does not point into the repository folder, so a branch switch or clean cannot change what runs.
- **Formats:** timestamps are UTC, written with the invariant culture. This host prints dates as `dd/MM/yyyy` and uses a decimal comma (L1, L12), so nothing may depend on the default culture. Manifest is UTF-8 JSON. Hashes are SHA-256.

Run sequence:

1. Take a lock file in `_staging\`; if one younger than 30 minutes exists, exit 4 (a run is in progress).
2. Enumerate A1–A3 with literal paths, one workspace at a time.
3. Copy each file into `_staging\<stamp>\data\` (see consistency below).
4. Path gates: allow pattern and deny pattern (2.1). Count guard (2.3). Secret-scan gate (2.2).
5. Write `manifest.json`.
6. If the set of (path, sha256) equals the previous snapshot's, publish nothing and log `unchanged`.
7. Otherwise rename `_staging\<stamp>` to `snapshots\<stamp>` (one rename on the same volume), then run retention.
8. Append one line to `runs.log`. Exit 0.

The script only reads from `<DATA>`. It never writes, renames or deletes there.

**Consistency (a file being written mid-copy).** This is a real case here, not a theoretical one: `team-memory.json` was 9,379 bytes at L1, 10,971 at L4 a few seconds later and 11,817 at L11. Per file:

1. Record source length and `LastWriteTimeUtc`.
2. Copy to staging, then hash the staged copy.
3. Re-read source length and `LastWriteTimeUtc` and hash the source.
4. Accept when both stats are unchanged and the two hashes are equal. Otherwise wait 2 seconds and repeat, at most 3 times.
5. For A3, also parse the staged copy with `ConvertFrom-Json` and discard the result; a parse error counts as a failed attempt. This catches a half-written JSON file that happened to be stable for two seconds.
6. A file that is still unstable after 3 attempts fails the whole run (exit 5, nothing published). A snapshot is all files or none.

Limit: the snapshot is consistent per file, not across files. Two memory files changed in the same second may be captured one before and one after. For independent markdown notes that is acceptable; the manifest's per-file `lastWriteUtc` shows it.

**Retention.**

- Keep every snapshot for 14 days.
- Then keep the newest snapshot of each day up to 90 days.
- Then keep the newest snapshot of each month up to 12 months.
- Pruning removes only folders directly under `snapshots\` whose name matches `^\d{8}T\d{6}Z$` and which contain a `manifest.json`. It never follows a path outside `D:\omb-memory-backup\snapshots\`.
- Size estimate at today's 0.67 MB per snapshot and four runs a day, before the "unchanged" skip: about 38 MB for the 14-day window.

## 5. Schedule

- **Runner: a Windows scheduled task named `OpenMausBot-MemoryBackup`.** Not an OpenMausBot automation. An automation wakes a bot, so every run would cost a model turn, pass through a model, and stop working exactly when the app is the thing that broke. A backup should not depend on what it backs up.
- **When:** every 6 hours, at 00:15, 06:15, 12:15 and 18:15 Jakarta time. Missed runs start when the machine is next available.
- **As:** the current Windows user, only while logged on. No stored password, no elevated rights.
- **Action:** `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "D:\omb-memory-backup\bin\Backup-BotMemory.ps1"`
- **Registration command for the setup round (not run now):**

```powershell
schtasks /Create /TN "OpenMausBot-MemoryBackup" /SC HOURLY /MO 6 /ST 00:15 /F /TR "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"D:\omb-memory-backup\bin\Backup-BotMemory.ps1\""
```

  The "start when available" setting is not reachable from this command and is set with `Set-ScheduledTask` in the setup round. The embedded-quote form above must be tested in the setup round: PowerShell 5.1 on this host is known to mangle a double quote passed to a native program.
- **Failure visibility:** the exit code is the task's last result, and `runs.log` has the reason. A run that is blocked by a gate is silent otherwise; see open point O4.
- Nothing is installed in this round. `schtasks.exe` exists on the host (L12).

## 6. Restore verification

Restore always goes into a new empty folder. It never writes to `<DATA>`. Exact commands, with `<stamp>` replaced by a snapshot name:

```powershell
$snap = 'D:\omb-memory-backup\snapshots\<stamp>'
$out  = 'D:\omb-memory-backup\restore-test\<stamp>'
if (Test-Path -LiteralPath $out) { throw 'restore target already exists' }
New-Item -ItemType Directory -Path $out | Out-Null
robocopy "$snap\data" "$out" /E /COPY:DAT /R:1 /W:1 /NFL /NDL /NJH /NP
if ($LASTEXITCODE -ge 8) { throw "robocopy failed: $LASTEXITCODE" }

$man   = Get-Content -LiteralPath "$snap\manifest.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$files = @(Get-ChildItem -LiteralPath $out -Recurse -Force -File)

# V1 file count
'V1 restored={0} manifest={1}' -f $files.Count, @($man.files).Count

# V2 SHA-256 per file
$bad = 0
foreach ($e in $man.files) {
  $p = Join-Path $out $e.path
  if (-not (Test-Path -LiteralPath $p)) { $bad++; continue }
  if ((Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash -ne $e.sha256) { $bad++ }
}
'V2 missing_or_mismatch={0}' -f $bad

# V3 no file that the manifest does not list
$known = @{}; foreach ($e in $man.files) { $known[$e.path.ToLowerInvariant()] = 1 }
$rel   = @($files | ForEach-Object { $_.FullName.Substring($out.Length + 1) })
'V3 unlisted={0}' -f @($rel | Where-Object { -not $known.ContainsKey($_.ToLowerInvariant()) }).Count

# V4 no excluded path, V5 every path on the allow-list
$deny  = '(?i)(^|\\)(config\.json[^\\]*|\.env[^\\]*|bots\.json|sessions\.json|checkpoints|hook-tokens|providers|[^\\]*\.key|[^\\]*\.pem|[^\\]*token[^\\]*|[^\\]*credential[^\\]*|[^\\]*secret[^\\]*|[^\\]*\.db(-wal|-shm)?)(\\|$)'
$allow = '^(team-memory\.json|workspaces\\[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\(MEMORY\.md|memory\\.+\.md))$'
'V4 excluded_present={0}' -f @($rel | Where-Object { $_ -match $deny }).Count
'V5 off_allowlist={0}'    -f @($rel | Where-Object { $_ -notmatch $allow }).Count
```

Pass condition: `V1` shows two equal numbers above 0; `V2`, `V3`, `V4` and `V5` each print 0; robocopy's exit code is below 8. The secret-scan gate of 2.2 is run once more on `$out` and must total 0.

Boundary cases the setup round must demonstrate, each with its output:

| Case | Expected |
|---|---|
| A file is changed in the restored copy | `V2` = 1 |
| A file is deleted from the restored copy | `V1` unequal, `V2` = 1 |
| A file named `.env` is added to the restored copy | `V3` = 1, `V4` = 1, `V5` = 1 |
| A planted line in a **test fixture tree** (not in live memory) that matches class S5 | Gate total 1, run blocked, exit code 2, no snapshot published, nothing printed but counts |
| The source file is rewritten during the copy (fixture tree, a loop that appends) | Retry, then exit 5, no snapshot published |
| A run with no change since the last snapshot | `unchanged`, snapshot count stays the same |

Restoring into the live `<DATA>` folder is a separate, manual act. It overwrites current memory, so it needs Ryan's explicit go each time, with the app stopped. It is not part of the scheduled setup.

## 7. Rollback (remove the setup completely)

1. Remove the task: `schtasks /Delete /TN "OpenMausBot-MemoryBackup" /F`
2. Verify it is gone: `schtasks /Query /TN "OpenMausBot-MemoryBackup"` must report that the task does not exist.
3. Remove the script and work areas: delete `D:\omb-memory-backup\bin\`, `_staging\` and `restore-test\`.
4. Snapshots: deleting `D:\omb-memory-backup\snapshots\` destroys the backups themselves. It is done only on Ryan's explicit go. Without that go, rollback stops after step 3 and the snapshots stay as plain files that nothing touches.
5. Off-machine copy, if one was set up: Ryan deletes the private repository or the Drive folder in his own account. No bot does this.
6. Verify: `Test-Path 'D:\omb-memory-backup'` is `False` (or lists `snapshots\` only, when step 4 was not approved).

Nothing in `<DATA>`, in the repository's tracked code, in any bot's settings or in the app's own automations is changed by the setup, so nothing there needs to be undone. The drafts under `artifacts\ws3-bot-memory-2026-12-02\backup\` stay as the record.

## Open points for the cross-review and for He

- **O1 · `memory-journal\`.** In or out? I left it out because its content is unverified and it is 16 MB of live appends. If it is the only record of earlier memory states, it may be worth a separate, less frequent copy. Deciding needs someone to be allowed to open one file.
- **O2 · `SOUL.md`.** Out, on a strict reading of D3. If Ryan's intent is "be able to rebuild a bot", the 10 mirrors (63 KB) are the cheapest addition. That is a scope question for Ryan, not something to default.
- **O3 · Off-machine option.** Needs Ryan's confirmation (3.2). Local-only until then.
- **O4 · Who is told when a run is blocked.** The task is silent. Proposal: the first chief to start a turn after a failed run reads the last line of `runs.log`; or a daily automation that reads only `runs.log`. Not decided here.
- **O5 · Same physical disk for C: and D:** not verified.
- **O6 · Execution policy and the quoted `/TR` argument** are not tested; both are setup-round checks.

## Appendix A · Listing commands (all read-only; `$r = 'C:\Users\28030\.openmausbot'`)

- **L1** `Get-ChildItem -LiteralPath $r -Force | Select-Object Mode, Length, LastWriteTime, Name | Format-Table -AutoSize`
- **L2** `Get-ChildItem -LiteralPath $r -Force -Directory | ForEach-Object { $f = Get-ChildItem -LiteralPath $_.FullName -Recurse -Force -File -ErrorAction SilentlyContinue; $m = $f | Measure-Object Length -Sum; '{0,-28} files={1,-7} bytes={2}' -f $_.Name, $m.Count, $m.Sum }`
- **L3** `Get-ChildItem -LiteralPath "$r\workspaces" -Force -Directory | ForEach-Object { ... Test-Path "$w\MEMORY.md"; @(Get-ChildItem "$w\memory" -Recurse -Force -File).Count; @(Get-ChildItem "$w\skills" -Recurse -Force -File).Count; @(Get-ChildItem $w -Recurse -Force -File).Count; child names }`
- **L4** `Get-ChildItem -LiteralPath $r -Recurse -Force -Depth 4 | Where-Object { $_.Name -match 'memory|team|SOUL|about|\.env|token|credential|secret|\.key$|\.pem$' -and $_.FullName -notmatch '\\checkpoints\\|\\node_modules\\' } | Select-Object -First 120` (type, length, relative path)
- **L5** `Get-ChildItem "$r\workspaces\*\memory" -Recurse -Force -File` → 0 rows (the wildcard quirk recorded in 2.3)
- **L5b** `Get-ChildItem -LiteralPath "$r\workspaces" -Directory -Force | ForEach-Object { foreach ($sub in 'memory','skills') { $p = Join-Path $_.FullName $sub; if (Test-Path -LiteralPath $p) { Get-ChildItem -LiteralPath $p -Recurse -Force } }; Get-Item -LiteralPath (Join-Path $_.FullName 'MEMORY.md') }` (type, length, relative path, reparse flag)
- **L6** `Get-ChildItem "$r\memory-journal" -Recurse -Force`
- **L7** `Get-ChildItem "$r\bots" -Recurse -Force -File | Group-Object Name` (name, count, bytes)
- **L8** `Get-ChildItem "$r\skills-library" -Force | ForEach-Object { $_.Name }`
- **L9** `Get-ChildItem "$r\workspaces" -Recurse -Force -File | Where-Object { $_.FullName -notmatch '\\memory\\' -and $_.Name -ne 'MEMORY.md' } | Group-Object Extension | Sort-Object Count -Descending | Select-Object -First 8`
- **L10b** `Get-ChildItem -LiteralPath "$r\workspaces" -Recurse -Force -File -Filter '.env*'` (count and trimmed relative path only)
- **L11** `Get-Item "$r\team-memory.json","$r\section-contexts.json","$r\memory-upkeep.json"` (name, length, last write time)
- **L12** `Get-Command git, robocopy, node, python, tar, schtasks`; `$PSVersionTable.PSVersion`; `Get-PSDrive -PSProvider FileSystem`; `Test-Path 'D:\backups'`; `Test-Path 'D:\omb-memory-backup'` → `False`. Correction: the path tested in the run was `D:\openmausbot-memory-backup` (also `False`); `D:\omb-memory-backup` is re-tested in the round-1 verification command and reported with this file.
- **L13** `Get-ChildItem 'D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02' -Force`; `Test-Path '...\backup'` → did not exist before this file was written
- **L14** the A1–A3 enumeration of section 1, then `$set.Count`, `($set | Measure-Object Length -Sum).Sum`, `$set | Group-Object Extension` → 35 files, 667,159 bytes, `.md` x34, `.json` x1
