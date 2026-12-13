# WS3 · Bot memory backup · Converged design r7 (single merged revision, for both Builders' signature)

**Local only.** No off-machine copy exists or is configured until Ryan confirms one of the three options in §12.

- Written by Framework Builder & Reviewer (Role 2), 2026-12-03, Jakarta time. Track A. He's assignment `c576044a-5fb6-4124-94fa-1b3b383be3e8`: author `design-r7.md` applying Role 1's executable fixes `(a)`–`(d)` from `converged\signoff-r6-role1.md` (section `可执行整改`) and recording He's Owner ruling on `(e)` (`§1` 10-workspace scope retained pending Ryan's confirmation before setup).
- **Precedence in this revision.** Ryan's WS3 round-3 guardrails (`decisions-ryan-2026-12-02-r3.md`: zero secrets in any backup, no model/engine change, nothing installed before sign-off), He's decisions 1–5, the OQ5 scope ruling, and He's r7 ruling on `(e)` win over everything else. Role 1's fixes `(a)`–`(d)` and He's `(e)` ruling are closed and mapped to exact `design-r7.md` 1-based line numbers in §20 (and `converged\changelog-r7.md`). Earlier closures from r6 (§19, as tightened by §20), r5 (§18), r4 (§16–§17) and r1–r2 (§15) remain intact.
- Inputs (read-only; this round changed none of their bytes):

| Input | SHA-256 |
|---|---|
| `decisions-ryan-2026-12-02-r3.md` (Ryan's WS3 round-3 decisions `D4(a)`, `D1`, `D3`) | `9FB917745230CDB3D1775D516FCCDB931EF20E1583C9FDEFFDB18A9F34C07D61` |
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
| `converged\design-r5.md` (r5, APPROVED by Role 2, REJECTED by Role 1 on 5 items) | `7D115E4B4B5FF328A02F18F9B50DFDF378CE3774313D8A50719FD4A89CB02813` |
| `converged\signoff-r5-role1.md` (Role 1's verdict on r5, items 1–5) | `2FC527CEC100B96A0B1F17C29BA3685ABB44C51F26BC6A0AD18FB982EEF55CE5` |
| `converged\signoff-r5-role2.md` (Role 2's verdict on r5) | `B7A13DB14FA6A3BDD7203A36C3FB4A6A5A5A02C5258EC950F0CD2DA1268762FF` |
| `converged\design-r6.md` (r6, APPROVED by Role 2; REJECTED by Role 1 on items 1–3, items 4–5 APPROVED) | `BBE3A92975039E48DCD0DDF4CCCCD6A52182B52462EE58A0DDBD795A08D23850` |
| `converged\signoff-r6-role1.md` (Role 1's verdict on r6, section `可执行整改` fixes `(a)`–`(e)`) | `5019F9F5C074ADA956C74E0688D1105C48A9C509D3C4F443695D019815CE7964` |
| `converged\signoff-r6-role2.md` (Role 2's verdict on r6) | `14B7C7F2244834B350D345F33FB0AC693B470DA5B16E1D63BED230E8E457F5F5` |

- **Preserved intact from r5 and r6:**
  - the OQ5 four-path scope (`team-memory.json` at root, `workspaces/<id>/MEMORY.md`, top-level `workspaces/<id>/memory/*.md`, top-level `workspaces/<id>/memory/log/*.md`), rule DS, and `Test-DirSet`;
  - all 10 pinned bot workspace IDs (`He`, `Role 1`, `Role 2`, and the 7 department bots) plus whole-file root `team-memory.json` (retained under He's `(e)` ruling, §20);
  - all 12 secret/credential regex classes (`K1`–`K7`, `S1`–`S5`), `$credKey`, `$harmlessPlaceholder`, `Test-JsonCredentialFields`, pre-parse `C2` -> `C3a` -> `C3b` ordering, `& "$env:SystemRoot\..."` `-Trigger manual` entry, 3-axis (`published` / `snapshotValid` / `restoreComplete`) reconciliation (`F54`), `P2` last-restorable-copy guard, 31-version daily retention bound, ownership-checked reclaim/uninstall (`Test-Owned`), zero external-trial steps, and local-only storage until Ryan selects an off-machine option (§12).
- **Applied in r7 (`signoff-r6-role1.md` fixes `(a)`–`(d)` and He's `(e)` ruling; exact line mapping in §20):**
  1. **Fix (a) — Shared JSON whole-file admission (`signoff-r6-role1.md` items 1 & 2, r6 lines 157–169, 314–319, 588):** removes the `S-Struct` leaf exemption and the `jsonStrings` leaf-only branch completely; every shared JSON entering the backup (`team-memory.json`) is approved exclusively by whole-file exact normalised relative path (`'team-memory.json'`) + exact raw-byte `SHA-256` (`zeroSecretAttested = true`) in `approved-content-basis.json.files`. Extends `F53` with a `team-memory.json` sample changing only a harmless property name (`backupWrites = 0` and `restoreTargetWrites = 0`).
  2. **Fix (b) — Source-nameable note filenames (`signoff-r6-role1.md` item 2, r6 lines 122, 156, 166, 270–274, 506–508, 766–768):** at `R2`, checks every source-nameable note path in `C` (`workspaces/<id>/memory/*.md` and `workspaces/<id>/memory/log/*.md`, alongside all candidate paths in `C`) against the approved path list in `approved-content-basis.json.files` (`Test-ApprovedPathList`); any unlisted name is reported as a count only (`unapprovedPathCount`) and stops the run at `R2` (`exit 2`, `0` backup-root reads/writes) before writing that name anywhere. Extends `F53` with an unvetted harmless note name asserting backup dir, `manifest.json`, and `runs.log` (plus `claims.log` and stdout) contain no such name.
  3. **Fix (c) — Per-process `runId` and strict run attribution (`signoff-r6-role1.md` item 1, r6 lines 259–262, 413–421, 798–801):** each process start at `R0` unconditionally generates its own `runId`; `-RunId` is removed and a caller-reusable `-CorrelationId` value never serves as `runId` or an attribution lookup value; removes time-window/exit-code attribution (`r6` line 420) so whenever task instance and `runId` cannot be bound independently, Axis 1 retains `logMissing=1, ownership=undetermined`. Extends `F51`/`F52` with two same-type calls reusing `-CorrelationId`, second missing its log, proving the old record is not claimed while Phase R keeps `0` reads/writes on the backup root.
  4. **Fix (d) — Fallback notes: read failure vs. observed change + `C7` final listing (`signoff-r6-role1.md` item 1, r6 lines 297–298, 323–335, 342–349, 598–600):** separates persistent read failure (`read-error-after-3-retries`, `observedChange=false`) from observed content change (`observedChange=true`), uses `C7`'s final name listing (`C_final`) to confirm `presentAtEnd=true` (`vanished-at-final-listing` when absent at `C7`), and shares the resulting `fallbackEligibleNotes` (`K_notes_active`) across `W6`, `P2`, and `V7`. Extends `F55` to verify persistent read failure -> no old copy, vanished at final listing -> no old copy, and still present + actually changed same-path -> filled.
  5. **Ruling (e) — Supervisor scope (`signoff-r6-role1.md` item 3, He's Owner ruling: NOT adopted in r7):** retains r6's §1 scope (all 10 pinned project workspaces + whole-file root `team-memory.json` under fix `(a)`) based on Ryan's verbatim `D1` and `D3` in `decisions-ryan-2026-12-02-r3.md` (lines 8–9), with He asking Ryan to confirm this reading before any setup (§20).
- Nothing in this file is installed, registered, copied or run. Before the setup round (§14), both Builders must say `APPROVED` on this exact revision (same SHA-256), and He and the user must clear it.

---

## 1. Scope: what is backed up

The payload contains exactly these files, all under the OpenMausBot data root `$r` (`%USERPROFILE%\.openmausbot`), and nothing else:

| Class | Relative path (manifest form, `/` separator) |
|---|---|
| Standing memory | `workspaces/<id>/MEMORY.md`, one per pinned ID |
| Notes | `workspaces/<id>/memory/*.md` (top level of `memory/` only) |
| Logs (counted with Notes) | `workspaces/<id>/memory/log/*.md` (top level of `memory/log/` only) |
| Team memory | `team-memory.json` at the data-folder root only (admitted whole-file by exact path + raw-byte SHA-256 under §3, fix `(a)`) |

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

**Pinned workspace IDs** (covers **He** `1c521d70-…`, **Role 1** `b052091b-…`, **Role 2** `c4ad8ac4-…`, and the 7 department bots; retained per He's r7 ruling on `(e)` from `decisions-ryan-2026-12-02-r3.md` lines 8–9 `D1` & `D3` pending Ryan's pre-setup confirmation — see §20; changed only by a reviewed edit of this design):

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
- No later round observed the data root again. So how many of those 31 notes sit deeper than r4–r7 allows is unknown. The setup round's `-DryRun -NamesOnly` reports it as `excludedDepth` (§10 F20).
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
- `$ids`, `$allowedFile`, `$allowedDir`, `$deny`, `$credKey`, `$harmlessPlaceholder`, `$runIdPattern`, `$correlationIdPattern`, the §3 `$gate` class table, `Test-ContentGate`, `Test-JsonCredentialFields`, `Test-ApprovedPathList`, `Test-FreeTextAdmission`, `Test-ManifestSafeSources`, `Test-DirSet` and `Test-Owned` (§4.3) are defined once, in `bin\WS3-Gates.ps1`.
- `Backup-BotMemory.ps1` and `Restore-Drill.ps1` both dot-source that file. All three files are hash-pinned (§7).
- Neither of the other two scripts contains its own `$deny =` assignment.

```powershell
$bot = '(?:' + ($ids -join '|') + ')'
$allowedFile = '^(?:team-memory\.json|workspaces/' + $bot + '/(?:MEMORY\.md|memory/(?:log/)?[^/]+\.md))\z'
$allowedDir  = '^(?:workspaces|workspaces/' + $bot + '(?:/memory(?:/log)?)?)\z'
$deny = '(?i)(?:^|/)(?:\.|checkpoints(?:/|$)|skills(?:/|$)|providers(?:/|$)|hook-tokens(?:/|$)|memory-journal(?:/|$)|config\.json|bots\.json|sessions\.json|SOUL\.md|id_(?:rsa|dsa|ecdsa|ed25519))|credential|token|secret|passw(?:or)?d|passwd|passphrase|(?:api|private|access)[-_ ]?key|\.(?:env|pem|key|pfx|p12|kdbx|jks)(?:[./]|$)|\.db|[\\:\x00-\x1f]|[ .](?:/|$)'
```

- **Allow-list and approved-path-list gate on source-nameable note paths (OQ5; `signoff-r6-role1.md` fix `(b)`).** The syntactic note segment `memory/(?:log/)?[^/]+\.md` accepts at `R1` only a single file name directly in `memory/` or directly in `memory/log/`, **and is gated at `§4.2 R2` against the approved path list**:
  - `[^/]+` cannot cross `/`. So the rule rejects `memory/threads/a.md`, `memory/a/b.md`, `memory/log/a/b.md` and `memory/a/log/x.md`.
  - Because `memory/(?:log/)?[^/]+\.md` has a source-nameable filename segment (unlike fixed `team-memory.json` and `workspaces/<id>/MEMORY.md`), passing `$allowedFile`, `¬$deny`, §2, and `$gate` alone never admits a note name: at `§4.2 R2`, `Test-ApprovedPathList` checks every source-nameable note path in `C` (and every candidate path in `C`) against the attested path list in `approved-content-basis.json` (`files[*].path` with `zeroSecretAttested === true`, `Ordinal`). Any unlisted path is reported as an integer count only (`unapprovedPathCount`) and stops the run at `R2` (`exit 2`, `0` backup-root I/O) before that name is written anywhere (`F53`).
  - `$allowedDir` accepts only `workspaces`, a pinned `workspaces/<id>`, its `memory` and its `memory/log`.
  - r2's any-depth form, and draft B's, are not used.
  - `$deny` is byte-identical to r2, r4, r5 and r6.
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

## 3. Content gate and whole-file reviewed payload admission (zero-secret pre-write gate)

**Safe data sources and zero-secret admission rule (closes `signoff-r5-role1.md` item 1 and `signoff-r6-role1.md` fixes `(a)` & `(b)`; Ryan guardrail "No secrets in any backup"; He decision 3).**
- Unclassified free text, unapproved note filenames, and leaf-only-approved JSON files are **never** passed through. Across backup staging (`payload\`), `manifest.json`, `runs.log`, `claims.log`, stdout, and restore targets, a byte sequence may be written **if and only if** it belongs to one of **two** deterministic safe data sources **and** passes all pattern and credential-field gates (the r6 `S-Struct` leaf exemption and `jsonStrings` leaf-only branch are **deleted**):
  1. **Safe source `S-Meta` (script-synthesised operational metadata and approved-list relative paths; fixes `(b)` & `(d)`):** fixed-schema UTC stamps (`yyyyMMddTHHmmssZ`), per-process `runId` (`^r-\d{8}T\d{6}Z-(?:scheduled|manual|dryrun)-[0-9a-f]{16}\z`), optional validated `correlationId` (`$correlationIdPattern = '^[A-Za-z0-9_-]{1,64}\z'` passing `$gate`, never used as `runId`), `trigger` enum (`scheduled` | `manual` | `dryrun`), booleans (`refresh`, `observedChange`, `presentAtEnd`), integer counts, 64-hex SHA-256 digests, claim names (`p-…`, `d-…`), the closed 4-value skip `reason` enum (`changing-after-3-retries` | `read-error-after-3-retries` | `vanished` | `vanished-at-final-listing`), normalised `/` directory paths in `D` passing `$allowedDir` + `¬$deny` + §2 + `$gate`, and normalised `/` file relative paths that have passed `$allowedFile`, `¬$deny`, §2, `$gate`, **and `Test-ApprovedPathList` against `approved-content-basis.json` `files[*].path` (`zeroSecretAttested === true`) at `R2`**. An unlisted note filename never enters `S-Meta`. `S-Meta` contains **zero** free-text prose and is the **only** source permitted in `manifest.json`, `runs.log`, `claims.log`, and stdout summary lines (`Test-ManifestSafeSources`).
  2. **Safe source `S-ReviewedText` (whole-file reviewed payload content bound to exact path and exact raw-byte SHA-256; fix `(a)`):** **every** payload file that enters the backup or restore target — every Markdown file (`workspaces/<id>/MEMORY.md`, `workspaces/<id>/memory/*.md`, `workspaces/<id>/memory/log/*.md`) **and every shared JSON file (`team-memory.json`)** — is admitted **exclusively by whole-file exact normalised relative path + exact raw-byte `SHA-256`** via read-only `artifacts\ws3-bot-memory-2026-12-02\backup\approved-content-basis.json` (outside `D:\omb-memory-backup\` and outside `$r`, so Phase R keeps **0 reads and 0 writes** on `D:\omb-memory-backup\`; `-AdmissionBasis <path>` is permitted only for `-DryRun` or synthetic fixture roots and refused when `$SourceRoot` is live `$r`):
     - **Schema and integrity of `approved-content-basis.json` (`schema = 1`, whole-file `files` array only):** regular file (`:$DATA` only, no reparse point on itself or ancestors), strict UTF-8 (no NUL), valid JSON passing `$gate` and `Test-JsonCredentialFields` (`0` hits), containing **only** `schema` (`1`) and `files` (non-empty array of `{path, sha256, reviewedBy, reviewedUtc, zeroSecretAttested}`, unique `path` under `OrdinalIgnoreCase`). **Leaf-only `jsonStrings` / `jsonPointer` entries are forbidden and rejected (`exit 8` at `R2`; `exit 9` in `§9 Phase V`).** Every `path` must match `$allowedFile`, `¬$deny`, §2 structural rules, and `$gate` (`0` hits); `sha256` must match `^[0-9A-F]{64}\z` (uppercase SHA-256 hex).
     - **Exact whole-file path-and-bytes binding (`Test-ApprovedPathList` + `Test-FreeTextAdmission`):**
       - **Approved-path check (`Test-ApprovedPathList` at `R2` and `§9 V3`):** a candidate relative path `p` passes **iff** `approved-content-basis.json.files` contains an entry with `path == p` (`Ordinal`), `zeroSecretAttested === true`, and non-empty `reviewedBy` / `reviewedUtc`.
       - **Whole-file raw-byte check (`Test-FreeTextAdmission` at `W4 C3c`, `W8`, `§9 V6`, and `Phase W`):** a payload file — **whether `.md` or shared JSON `team-memory.json`** — at normalised path `p` with raw bytes `B` (`h1 = SHA-256(B)`) passes **iff** `approved-content-basis.json.files` contains an entry with `path == p` (`Ordinal`), `sha256 == h1` (`OrdinalIgnoreCase`), `zeroSecretAttested === true`, and non-empty `reviewedBy` / `reviewedUtc`. **There is no branch that approves only JSON string leaves and copies the raw file.**
     - **Stop before any buffer or name write when basis is missing, path is unlisted, or any byte changed:** if `approved-content-basis.json` is absent, `R2` stops before Phase W (`exit 2`, `0` backup-root I/O); if any source-nameable note path in `C` is absent from `basis.files`, `R2` reports only `unapprovedPathCount` and stops before writing that name anywhere (`exit 2`, `0` backup-root I/O); if `B` differs by even 1 byte from the reviewed `sha256` — **including changing only a harmless JSON property name in `team-memory.json` with identical leaf values** — or is copied to another path `p' ≠ p`, `Test-FreeTextAdmission` increments `unadmittedFreeText` and **halts before opening or writing any target buffer** (`bufferWrites=0` on backup `exit 2`; `targetWrites=0` on restore `exit 9`). Every `S-ReviewedText` file must **also** pass all 12 `$gate` classes (`K1`–`K7`, `S1`–`S5`) and `Test-JsonCredentialFields`.

**Inputs and strict pre-write ordering (Role 1 r4 item 1; Role 2 r4 item 2; `signoff-r5-role1.md` item 1; `signoff-r6-role1.md` fixes `(a)` & `(b)`).** All checks run **in memory, before any target byte or unapproved filename is written**:
1. **Relative paths, basis availability, and approved-path-list check (`§4 R2`, in Phase R, 0 I/O on `D:\omb-memory-backup\`):** every relative path string in `C` and `D` is scanned with `$gate` (`K1`–`K7`, `S1`–`S5`) (`>0` -> **exit 2**). In every mode (`normal`, `-DryRun`, and `-DryRun -NamesOnly`, which opens `0` source payload files in `$r`), `R2` loads and validates `approved-content-basis.json` from its path outside `D:\omb-memory-backup\` (missing, unattested, or hitting `$gate`/`Test-JsonCredentialFields` -> **exit 2**; decode/schema/structural failure or forbidden `jsonStrings` -> **exit 8**), and runs `Test-ApprovedPathList` on every source-nameable note path (and fixed path) in `C`: if any path in `C` is unlisted in `basis.files`, `R2` reports only the count (`unapprovedPathCount`, `unadmittedFreeText`) and stops immediately with **exit 2** (`0` backup-root reads/writes, `bufferWrites=0`, `0` occurrences of the unlisted name in backup dir, `manifest.json`, `runs.log`, `claims.log`, or stdout).
2. **Raw decoded payload text (`§4 W4 C3a`, before JSON parse, whole-file lookup, retry or staging write):** immediately after `C2` decodes strict UTF-8 into string `T`, `$gate` (`K1`–`K7`, `S1`–`S5`) runs on `T`. Any hit stops the run with **exit 2** (`0` writes to `payload\`, no retry via `C6`).
3. **Parsed JSON structure (`§4 W4 C3b`, for `team-memory.json`, after `C3a` = 0 and before `C3c`/`C4`):** after `team-memory.json` parses as JSON, `$gate` runs on every decoded property name, every decoded string value, and every synthesized property-and-value pair (catching `\uXXXX`-escaped values and labels), **and** `Test-JsonCredentialFields` recursively inspects every property `(name, value)`: if `name` matches `$credKey`, `value` must be `$null`, `""`, `[]`, `{}`, or a string matching `$harmlessPlaceholder`; any other value (including short strings, symbols, numbers, booleans, or non-empty arrays/objects) counts as a `K7` hit and stops the run with **exit 2** (`bufferWrites=0`).
4. **Whole-file exact path-and-bytes admission (`§4 W4 C3c`, after `C3a`/`C3b` = 0 and strictly before `C4`):** `Test-FreeTextAdmission` verifies whole-file `(path, h1)` for **both** `.md` files **and** shared JSON `team-memory.json` against `approved-content-basis.json.files`. Any missing `(path, h1)` entry, `zeroSecretAttested != true`, or modified raw-byte hash (`sha256 != h1`, including a harmless-property-name-only edit in `team-memory.json`) stops the run immediately with **exit 2** (`unadmittedFreeText > 0`, `published=0`, **`bufferWrites=0`**, no `C4` write and no `C6` retry).
5. **Finalised manifest (`§4 W7`, before `manifest.json` write):** `Test-ManifestSafeSources` verifies `manifest.json` (`schema = 4`) contains **only** `S-Meta` fields (zero free-text strings and zero paths outside `basis.files`), and `$gate` + `Test-JsonCredentialFields` run on the exact final manifest bytes `M` before `manifest.json` is opened for writing (`>0` -> **exit 2**, `0` manifest writes).
6. **Defence-in-depth rechecks (`§4 W8` and `§9 V2, V3, V6, Phase W`):** `$gate`, `Test-JsonCredentialFields`, `Test-ManifestSafeSources`, `Test-ApprovedPathList`, and whole-file `Test-FreeTextAdmission` (against `approved-content-basis.json.files` for every `.md` file and `team-memory.json`) run again on re-read staged files (`W8`), in memory on every restore version and fallback version before any restore target is created (`§9 V2, V3, V6` -> **exit 9**, `0` target writes on missing basis, unapproved path, or any modified byte including harmless JSON property names), and on restored files on disk (`§9 Phase W` -> **exit 9**).

`-DryRun` runs inputs 1–4 in memory only (`§4 R4`) without opening or reading `D:\omb-memory-backup\`.

- **Where a hit or admission failure leads (aligned with §13).**
  - A `$gate`, `Test-JsonCredentialFields`, `Test-ManifestSafeSources`, or `Test-FreeTextAdmission` failure on the backup side (`R2`, `R4`, `W4 C3a`, `W4 C3b`, `W4 C3c`, `W7` or `W8`) gives **exit 2**.
  - Any such failure inside a restore (`§9 V2, V6` or `Phase W`, whether in `W9`, `P2`, or a standalone/composite drill) gives **exit 9** (`0` target entries created when stopped in Phase V).
  - Before the commit, both mean `published=0` and the `versions\` tree is untouched. No staged file ever holds unreviewed, modified, or pattern-hit bytes (`bufferWrites=0`), because `C3a`, `C3b`, and `C3c` all complete in memory before `C4` opens any staging file.
- **Decoding.** Strict UTF-8 (`UTF8Encoding($false, $true)` after stripping an optional UTF-8 BOM; embedded NUL `\x00` is also rejected as a decode error). Invalid bytes, NUL or an unsupported encoding give **exit 8** (`§13`), unless `§4 W4 C2` shows the source changed under a torn read.
- **`team-memory.json` syntax.** After `C2` and `C3a` both pass (`0` secret hits), `team-memory.json` that fails JSON parsing and is stable on immediate re-read (`§4 W4 C3b`) is a **required-set failure** (**exit 3**, `§5` rule 3).
- **Match timeout:** 2 seconds per input and class, through `[regex]::Matches($text, $pattern, [Text.RegularExpressions.RegexOptions]::None, [TimeSpan]::FromSeconds(2)).Count`. A timeout is exit 8.
- **Output:** one count per class (`K1`–`K7`, `S1`–`S5`), `unadmittedFreeText`, a total and an error count. No match, line, line number, file name next to a hit, or exception text is ever written anywhere.
- A blocked run is never auto-redacted. Reviewing new/updated legitimate memory entries into `approved-content-basis.json` or removing accidental sensitive text goes through He and the Builders / Ryan.

**Class table (`K1`–`K6` and `S1`–`S5` byte-identical to r2/r4/r5; `K7`, `$credKey` and `$harmlessPlaceholder` byte-identical to r5).**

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
| `K7` (added in r5) | `signoff-r4-role1.md` item 1 | blocks any non-empty, non-placeholder value (any length ≥ 1, any character set, quoted/unquoted/unclosed-quote/structured, plus multi-line quoted JSON keys) on any recognized credential field (`$credKey`), while exempting `$harmlessPlaceholder`, empty literals (`""`, `''`, `{}`, `[]`), token-count keys (`max_tokens`, etc.), and bare working-directory (`pwd` + colon + drive/root path) prose; paired with `Test-JsonCredentialFields` at `C3b`/`W7`/`V6` |
| `S1`–`S5` | Role 2 r1 lines 76–80, byte-exact | separate classes since r2 |
| `Test-ApprovedPathList` & `Test-FreeTextAdmission` (r6, tightened in r7) | `signoff-r5-role1.md` item 1; `signoff-r6-role1.md` fixes `(a)` & `(b)` | enforces `S-Meta` / `S-ReviewedText` only (`S-Struct` and `jsonStrings` removed); `R2` checks every note/candidate path against `approved-content-basis.json.files` (`unapprovedPathCount` count only, stops before writing name); `C3c` & `§9 V6` require whole-file exact `(path, sha256)` for every `.md` and `team-memory.json` (`bufferWrites=0` and `targetWrites=0` on any modified byte or harmless property-name change) |

**Pinned 10 harmless explanatory prose lines (`F10`, carried from `r2-string-checks.ps1:75-85`; 0 hits across all 12 classes `K1`–`K7`, `S1`–`S5`, and passes `C3c` when its reviewed `(path, sha256)` is in the fixture's basis):**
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
- **Phase R** reads the source (and, in modes that inspect content, the read-only `approved-content-basis.json` outside `D:\omb-memory-backup\`) only. **Nothing under `D:\omb-memory-backup\` is opened, read, stat'ed or created in Phase R**, not even `run.lock`, `claims.log` or `runs.log` (`0` reads and `0` writes on the backup root). Consequently, a Phase R exit (`R0`–`R4`) writes `0` lines to `runs.log` and is reported via its stdout summary line (`runId`, `trigger`, `exit`, `logWritten=0`) and process/`LastTaskResult` exit code (§13).
- **Phase W** is the first phase that may touch the backup root. `W1` acquires `run.lock`. Every run that acquires `run.lock` executes `P3` in a `finally` block before releasing `run.lock`, so **every failure in `W2`–`W10` and `P1`–`P2` writes its `runId`-stamped run line to `runs.log`** (unless `P3` itself cannot write `runs.log` or the process is terminated forcibly by the OS). Phase W ends at the commit point, `W10`.
- **Phase P** runs after `W6` (unchanged) or `W10` (committed). Failures in Phase P never undo `W10`.

The first failing step sets the exit code (§13). The source is never opened for writing, locked against the app, or renamed, in any phase.

### 4.1 Modes

| Mode | Steps run | Source payload bodies opened | Backup root (`D:\omb-memory-backup\`) | `runs.log` lines written |
|---|---|---|---|---|
| `-DryRun -NamesOnly` (F20) | R0–R3 | **0** source files opened (`R2` reads only `approved-content-basis.json` outside `$r` and outside backup root) | **0 reads, 0 writes** (not opened, not read, not created) | **0** (stdout + exit code) |
| `-DryRun` (F22) | R0–R4 | source payload + `approved-content-basis.json` (outside backup root), read-only in memory | **0 reads, 0 writes** (not opened, not read, not created) | **0** (stdout + exit code) |
| normal (`-Trigger scheduled` or `-Trigger manual`) | R0–R3, W1–W10, P1–P3 | `approved-content-basis.json` at `R2`, source payload at `W4`, then the backup root from `W1` | **0 reads, 0 writes** in Phase R; active from `W1` on | **1** for every run that acquires `W1` `run.lock` and completes `P3`; **0** if stopped at `R0`–`R3`, refused at `W1`, or faulted at `P3` (§13) |

- Every run (dry-run and normal) emits one counts-only summary line on stdout carrying `runId`, `correlationId` (`""` when omitted), `phase`, `step`, `stamp`, `trigger`, `exit`, `published`, `version`, `logWritten`, `unapprovedPathCount`, `unadmittedFreeText`, `unrestorableRequiredCount`, and gate/file counts, containing **zero memory text, zero filenames of any kind, and zero exception messages**.
- A dry run's exit code is the code of the steps it evaluated: `0`, `2`, `3`, `5`, `6` or `8`. It can never return `1` after `R0`, and never `4` or `9`.
- §5 rule 5 needs the previous version under the backup root. A dry run does not evaluate it and prints `guard5=notEvaluated`.
- The setup round uses `-DryRun -NamesOnly` for the live name counts (F20), and `-DryRun` for the read-only live probe.

### 4.2 Steps

**Phase R: source and outside-root admission basis only (0 reads/writes on `D:\omb-memory-backup\`)**

- **R0 Clock, arguments and per-process `runId` (`signoff-r5-role1.md` item 3; `signoff-r6-role1.md` fix `(c)`).**
  - Take a single UTC clock reading. This is the run stamp `<stamp>`, `yyyyMMddTHHmmssZ`, invariant culture. §8 and §13 also use this reading.
  - `-Trigger` is `scheduled` or `manual`; a dry run uses `dryrun` when `-Trigger` is omitted.
  - **Generate an independent `runId` on every process start (caller-supplied `runId` forbidden):**
    - Every process start unconditionally generates its own fresh `runId = r-<stamp>-<trigger>-<hex16>`, where `<hex16>` is 8 cryptographic random bytes generated inside `R0` from `RNGCryptoServiceProvider` in lowercase hex (`$runIdPattern = '^r-\d{8}T\d{6}Z-(?:scheduled|manual|dryrun)-[0-9a-f]{16}\z'`).
    - `-RunId` does **not** exist and is rejected as an invalid argument (`exit 1`). A caller may optionally pass `-CorrelationId <tag>` matching `$correlationIdPattern` (`^[A-Za-z0-9_-]{1,64}\z`) and passing `$gate` (`0` hits; otherwise `exit 1`), stored only as an informational `correlationId` value (`""` when omitted). **A caller-reusable correlation value never serves as `runId` and never participates in run attribution (`Axis 1`, `F51`, `F52`).**
    - This process-generated `runId` (together with `trigger`) is carried identically into the stdout process summary line, `manifest.json` (`W7`), and `runs.log` (`P3`).
  - Invalid arguments give exit 1 (`logWritten=0`, backup root untouched).
- **R1 Enumerate names. No file is opened.**
  - Walk with `-LiteralPath` and an explicit queue only, per pinned workspace, plus `team-memory.json` at the root. A wildcard path combined with `-Recurse` is banned.
  - Apply §2 to every file and directory name. The walk enters only `memory\` and `memory\log\`.
  - A structural reject gives exit 8 (`logWritten=0`, backup root untouched).
  - Count `unknownWorkspaces`, `deniedInScope`, `offAllowlist`, `excludedDepth.threads` and `excludedDepth.other`.
  - Result: the candidate list `C` in ordinal path order, and the directory set `D` under rule DS (§1).
- **R2 Name gate, admission-basis load, and approved-path-list check (`signoff-r5-role1.md` item 1; `signoff-r6-role1.md` fixes `(a)` & `(b)`).**
  - Run §3 (`$gate`) on every relative path in `C` and `D`. A hit gives exit 2; an error or timeout gives exit 8 (`logWritten=0`, `0` reads/writes on `D:\omb-memory-backup\`; §10 F21, F51).
  - Read and validate `approved-content-basis.json` from its pinned path outside `D:\omb-memory-backup\` and outside `$r` (§3; `0` source payload files in `$r` opened in `-NamesOnly`):
    - if the basis file is missing, has `0` attested `files` entries, or hits `$gate` / `Test-JsonCredentialFields` -> **exit 2** (`unadmittedFreeText=1`, `logWritten=0`, `bufferWrites=0`, `0` reads/writes on `D:\omb-memory-backup\`);
    - if the basis fails §2 regular-file/reparse/stream checks, strict UTF-8 decode, or `schema = 1` whole-file JSON validation (including any forbidden `jsonStrings` property) -> **exit 8** (`logWritten=0`, `0` reads/writes on `D:\omb-memory-backup\`).
  - **Approved-path-list check on source-nameable note paths (`Test-ApprovedPathList`, fix `(b)`):** check every source-nameable note path in `C` (`workspaces/<id>/memory/*.md` and `workspaces/<id>/memory/log/*.md`, alongside every fixed candidate path in `C`) against `{ e.path | e ∈ basis.files, e.zeroSecretAttested === true }` (`Ordinal`). If any path in `C` is not in that approved path list, set `unapprovedPathCount = N` (and `unadmittedFreeText = N`, **count only — zero filenames emitted**), and **stop immediately at `R2` with exit 2 before writing that name anywhere** (`logWritten=0`, `bufferWrites=0`, `0` reads/writes on `D:\omb-memory-backup\`, so backup dir, `manifest.json`, `runs.log`, `claims.log`, and stdout contain no such name; §10 `F53`).
- **R3 Required set by name.** Apply §5 rules 1, 2 and 4, and the absence part of rule 3, to the names in `C` and `D` only. No source file body is opened. Failure gives exit 3 (`logWritten=0`, backup root untouched). `-NamesOnly` stops here.
- **R4 Dry-run probe** (`-DryRun` only; never in a normal run; Role 2 r4 item 2; `signoff-r5-role1.md` item 1).
  - For each candidate, run `W4` steps `C1`–`C3c` in memory (including `Test-FreeTextAdmission` against the basis loaded at `R2`; `0` reads/writes on `D:\omb-memory-backup\`).
  - In place of staging (`C4`), re-read the source read-only and compare its SHA-256 and metadata with `C1`.
  - Use the same retry and backoff as `C6`, and count would-be skips `K`.
  - After probing all candidates, evaluate §5 rules 1–4 on `S ∪ K` (and check whether `S` is empty).
  - Nothing is written anywhere. Print counts (with `runId` and `trigger=dryrun`) and stop.
  - **Exit:** `2` (any `$gate`, `Test-JsonCredentialFields`, or `C3c` `Test-FreeTextAdmission` failure) or `8` as in `C2`–`C3c`; `3` if `C3b` finds stable invalid JSON in `team-memory.json` or §5 rules 1–4 fail on `S ∪ K`; `5` if `S` is empty; `6` for coverage gaps or a would-be skip; otherwise `0`.

**Phase W: backup root, up to the commit point**

- **W1 Exclusive run lock.** This is the first step that may create or open anything under the backup root.
  - Open `D:\omb-memory-backup\run.lock` with `FileMode.OpenOrCreate`, `FileAccess.ReadWrite` and `FileShare.None`, and hold it until `P3` finishes. If opening `run.lock` fails because another run holds it (or cannot be opened): exit 4 (`published=0`, `logWritten=0`; a lock-refused process never writes to `runs.log` without the lock).
  - Both the scheduled task (`-Trigger scheduled`) and the manual command (`-Trigger manual`) take this exact lock (§7). The task also sets `MultipleInstances IgnoreNew`.
  - Once `run.lock` is held, the remainder of the run executes inside `try { ... } finally { P3; release run.lock }`.
- **W2 Reclaim interrupted copies** (§4.3, `Test-Owned`), under the lock.
- **W3 Claim staging.** Claim and create `pending\p-<stamp>-<hex16>\` (§4.3), then `payload\`, then every directory in `D` under it.
- **W4 Per-file capture: decode, scan, parse, verify free-text basis, stage, then re-read the source** (He decision 2; Role 1 r4 item 1; Role 2 r4 item 2; `signoff-r5-role1.md` item 1). For each candidate in `C`, in order. A file gets at most **4 attempts: the first plus up to 3 retries.**
  - **C1 Read.**
    - Open the source with `FileMode.Open`, `FileAccess.Read` and `FileShare.ReadWrite -bor FileShare.Delete`. This puts no lock on the app, and the source is never opened for write.
    - Record the identity (volume serial + file index from `GetFileInformationByHandle` on the open handle), the length and `LastWriteTimeUtc`.
    - Read all bytes into buffer `B`, compute `h1` = SHA-256(`B`), and close.
    - Source not found (`FileNotFoundException` / `DirectoryNotFoundException`): the file is skipped immediately with `reason = 'vanished'`, `observedChange = false`, `presentAtEnd = false`. No retry.
    - A sharing violation or another read I/O error: record a read failure for this attempt (`observedChange` is **not** set — a read failure never counts as an observed content change, fix `(d)`) and go to `C6`.
  - **C2 Decode strict UTF-8 only.**
    - Reject embedded NUL (`0x00`) and decode `B` as strict UTF-8 (BOM allowed). **Do not parse JSON here.**
    - On decode failure, re-read the source once and hash it:
      - if that re-read succeeds with a hash differing from `h1`, set `observedChange = true` (torn mid-write read) and go to `C6` (if the re-read itself fails with a read I/O error, go to `C6` without setting `observedChange`, or skip as `vanished` if not found);
      - if it equals `h1`, the file has a stable decode error -> **exit 8** (`published=0`, `0` writes of `B`).
  - **C3a Raw-text content gate on decoded UTF-8 text `T`, in memory, before JSON parse, admission lookup, retry or staging write.**
    - Run §3 `$gate` (`K1`–`K7`, `S1`–`S5`) on `T`.
    - **Any hit -> exit 2 immediately (`published=0`, `bufferWrites=0`; never retries via `C6`, even if `team-memory.json` also has broken JSON syntax or is changing across reads).**
    - Any regex timeout or error -> **exit 8**.
  - **C3b Structured JSON parse and decoded-field content gate (`team-memory.json` only, in memory, before `C3c`/`C4`).**
    - Parse `T` as JSON. On JSON parse failure, re-read the source once and hash it:
      - if that re-read succeeds with a hash differing from `h1`, set `observedChange = true` (torn mid-write read) and go to `C6` (if re-read hits a read I/O error, go to `C6` without setting `observedChange`, or `vanished` if not found);
      - if it equals `h1` (with `C3a` already `0`), `team-memory.json` has stable invalid JSON -> **exit 3** (`published=0`, `bufferWrites=0`).
    - Walk the parsed JSON structure recursively: run `$gate` (`K1`–`K7`, `S1`–`S5`) on every decoded property name, decoded string value and property-value pair, and run `Test-JsonCredentialFields` (§3) on every `(name, value)` pair.
    - **Any hit -> exit 2 (`published=0`, `bufferWrites=0`).** Any regex timeout -> **exit 8**.
  - **C3c Whole-file reviewed admission gate (`Test-FreeTextAdmission`, in memory, strictly before `C4`; `signoff-r5-role1.md` item 1 & `signoff-r6-role1.md` fix `(a)`).**
    - Verify whole-file `S-ReviewedText` admission for **every** candidate file — **both** `.md` files **and** shared JSON `team-memory.json` — against `approved-content-basis.json.files` loaded at `R2`:
      - require an active `zeroSecretAttested === true` entry in `approved-content-basis.json.files` matching **both** exact normalised relative path `path` (`Ordinal`) and exact raw-byte `sha256 == h1` (`OrdinalIgnoreCase`), with non-empty `reviewedBy` / `reviewedUtc` (**the r6 leaf-only `jsonStrings` / `S-Struct` branch is removed**).
    - **If the whole-file entry is missing, `zeroSecretAttested` is not `true`, or `h1` differs by even 1 byte from the reviewed SHA-256 (including changing only a harmless property name in `team-memory.json`) -> stop immediately with exit 2 (`unadmittedFreeText > 0`, `published=0`, `bufferWrites=0`; `C4` is never entered and `C6` never retries unreviewed or modified bytes; `F53`).**
  - **C4 Stage.** Write `B` to `payload\<path>`, close, re-read the staged file and hash it as `hs`. If `hs` ≠ `h1`, that is a backup-side write fault: exit 8.
  - **C5 Re-read the source after staging.**
    - Reopen the source with the `C1` share mode. Compare identity, length and `LastWriteTimeUtc` with `C1`. Read all bytes and hash them as `h2`.
    - If everything is equal and `h2` = `hs` = `h1`, the file is **accepted**. `{class, workspace, path, bytes, sha256 = h1, lastWriteUtc}` and `B` are added to the source capture record `S`.
    - If the reopen/re-read succeeds and `h2` ≠ `h1` or identity, length, or `LastWriteTimeUtc` differs from `C1`, set **`observedChange = true`** and go to `C6`. (If reopen finds the source gone, delete the staged copy and skip as `vanished` with `presentAtEnd = false`; if reopen hits a sharing/read I/O error, go to `C6` without setting `observedChange = true`.)
  - **C6 Retry and distinct skip classification (`signoff-r6-role1.md` fix `(d)`).**
    - Delete this file's staged copy (if `C4` created one). The copy is inside the run's own claimed folder and has no reparse point.
    - Also set `observedChange = true` whenever two different attempts `i < j` on this file both completed `C1` and observed different `(h1, length, LastWriteTimeUtc, identity)`. **A read/sharing I/O failure never sets `observedChange = true`.**
    - Wait 0.5 s, 1 s, then 2 s before the 2nd, 3rd and 4th attempt, and retry from `C1`.
    - If the 4th attempt also fails, no staged copy remains and the file is added to `K` (and the batch continues with the next file):
      - if `observedChange === true`: provisionally `reason = 'changing-after-3-retries'` (`attempts = 4`, subject to `C7`'s final name listing);
      - if `observedChange === false` (persistent sharing/read I/O failure without any observed content change): **`reason = 'read-error-after-3-retries'`** (`attempts = 4`, `observedChange = false`, **never** eligible for fallback).
  - **C7 Final name listing (`C_final`): late-addition count and still-present confirmation for `K` (`signoff-r6-role1.md` fix `(d)`).**
    - After the last candidate in `C`, re-walk the source names once using the exact `R1` `-LiteralPath` rules (`0` files opened), producing the final normalised relative path set `C_final`.
    - Any path in `C_final \ C` is counted in `addedDuringRun=N` (count only; `0` filenames written anywhere; not part of this version; picked up on a later run once reviewed into `approved-content-basis.json.files`). This does not change the exit code.
    - **Confirm still-existing skipped candidates against `C_final`:** for every skipped entry `e ∈ K`, set `e.presentAtEnd = (e.path ∈ C_final)` (`Ordinal`). If `e.reason == 'changing-after-3-retries'` and `e.presentAtEnd === false` (the file vanished before `C7`'s final name listing), reclassify **`e.reason = 'vanished-at-final-listing'`** (`observedChange = true, presentAtEnd = false`).
    - Derive once from `K` (and persist in `manifest.json` at `W7` so **`W6`, `P2`, and `§9 V7` share the exact same result**):
      - `K_active` (`fallbackEligiblePaths`) = `{ e.path | e ∈ K, e.reason == 'changing-after-3-retries' && e.observedChange === true && e.presentAtEnd === true }`;
      - `K_notes_active` (`fallbackEligibleNotes`) = `{ p ∈ K_active | p is a Note under memory/*.md or memory/log/*.md }`.

  **The comparison that decides an attempt:** the SHA-256 of the staged copy as re-read from disk (`C4`) must equal the SHA-256 of the source as re-read from disk after staging (`C5`). Identity, length and `LastWriteTimeUtc` must also be unchanged. Any difference sets `observedChange = true` and makes that attempt a retry.

  Each skip adds `{path, reason, attempts, observedChange, presentAtEnd}` to `K` (where every `path` already passed `Test-ApprovedPathList` at `R2`). Reasons are the closed enum `changing-after-3-retries`, `read-error-after-3-retries`, `vanished`, and `vanished-at-final-listing`.
  - **A skipped file is left out of this run's snapshot. It is never filled in with a copy from an earlier version.**
  - Earlier versions stay in retention (§8) and remain restorable as they are, with `P2` protecting the last restorable copy only for a qualifying same-path `K_active` / `K_notes_active` item.
- **W5 Required set and count guard** (§5).
  - Rules 1–4 run on `S ∪ K` under §5's present rule (`presentAtEnd === true` at `C7`; both `vanished` and `vanished-at-final-listing` are absent).
  - Rule 5 runs against the newest verified version's manifest.
  - Failure: exit 3. If `S` is empty (every candidate skipped): exit 5.
- **W6 Decide and check shared same-path fallback coverage for skipped required items (`signoff-r4-role1.md` item 2; `signoff-r5-role1.md` item 5; `signoff-r6-role1.md` fix `(d)`).**
  - Use the exact shared `C7` sets `K_active` (`fallbackEligiblePaths`) and `K_notes_active` (`fallbackEligibleNotes`) — containing **only** paths with `observedChange === true` **and** `presentAtEnd === true` (`reason == 'changing-after-3-retries'`). **Persistent read failures (`read-error-after-3-retries`), mid-run vanishes (`vanished`), `C7` final-listing vanishes (`vanished-at-final-listing`), and notes removed before the run (§5) are excluded from `K_active` and `K_notes_active` and never qualify for an older copy in `W6`, `P2`, or `§9 V7` (`F55`).**
  - Evaluate required items missing from `S`:
    - any `workspaces/<id>/MEMORY.md` missing from `S`: satisfied **iff** its path is in `K_active` **and** `versions\` holds a `§9 V1–V6`-valid physical copy at that **exact same relative path** (if skipped as `read-error-after-3-retries`, it is not in `K_active` and cannot take an older copy);
    - `team-memory.json` missing from `S`: satisfied **iff** `'team-memory.json' ∈ K_active` **and** `versions\` holds a `§9 V1–V6`-valid whole-file-approved physical copy of `team-memory.json` (valid JSON);
    - **Notes when `S` has `0` Notes (`memory/*.md` and `memory/log/*.md`):** satisfied **if and only if** `K_notes_active` is non-empty **and** at least one path `p_note ∈ K_notes_active` has a `§9 V1–V6`-valid physical copy at that **exact same normalised relative path `p_note`** (`Ordinal`) in `versions\`. **Any older version's note at `q ∉ K_notes_active` — including a note removed before the run, a note with persistent read failure (`read-error-after-3-retries`), or a note absent from `C7`'s final name listing (`vanished` / `vanished-at-final-listing`) — is strictly disqualified and never supplies an old copy (`F55`).**
  - Check existing versions under `versions\` (newest first) in `-ValidateOnly` mode (§9 `V1`–`V6`):
    - Any missing `MEMORY.md` or `team-memory.json` lacking a qualifying `K_active` same-path `V1–V6`-valid copy across `versions\`, and — when `S` has `0` Notes and **no** `p_note ∈ K_notes_active` has a `V1–V6`-valid copy at `p_note` across `versions\` — every present-at-end skipped Note (`{ e.path | e ∈ K, e is a Note, e.presentAtEnd === true }`, sorted ordinally), is added to `unrestorableRequired` (`unrestorableRequiredCount = unrestorableRequired.Count`), so `W7` records `fallbackEligiblePaths`, `fallbackEligibleNotes`, and `unrestorableRequired` in `manifest.json` and `P3` records them in `runs.log` (`F50`, `F55`).
  - `changed`: the sorted `(path, sha256)` set of `S`, the directory set `D`, or the skipped path set differs from the newest verified version's.
  - `refresh`: not `changed`, and the newest verified version is older than 29 days (§8).
  - If neither holds: delete the run's own staging folder, append its `release` line, and set `published=0`. Skip `W7`–`W10` and `P1`, and go to `P2`.
- **W7 Finalise the manifest (RI-3; `signoff-r5-role1.md` items 1 & 3).**
  - Build the manifest object (`schema = 4`, §6) strictly from safe source `S-Meta` (zero free-text fields), with every field fixed now:
    - `runId` = the `R0` process-generated unique run identifier, `correlationId` = the optional `R0` caller tag (`""` when omitted; never used for attribution), `createdUtc` = the `R0` stamp, `trigger`, `refresh` = the `W6` value, and `admissionBasisSha256` = uppercase SHA-256 of the `R2`-validated `approved-content-basis.json`;
    - the class and workspace counts, plus the `R1`, `R2` and `W4` gate counts (including `unapprovedPathCount = 0` and `unadmittedFreeText = 0`) and `excludedDepth`;
    - `dirs` = `D`, `files`, `skipped` (`{path, reason, attempts, observedChange, presentAtEnd}`), `fallbackEligiblePaths` (`K_active`), `fallbackEligibleNotes` (`K_notes_active`), `unrestorableRequiredCount`, `unrestorableRequired` and `addedDuringRun`.
  - Serialise it once to its final bytes `M` (UTF-8, no BOM, LF). **After `W7` no field changes and `M` is never re-serialised.**
  - Run `Test-ManifestSafeSources`, `$gate`, and `Test-JsonCredentialFields` on `M` in memory before opening `manifest.json`. A violation or hit gives **exit 2** (`0` manifest writes). A regex timeout or error gives **exit 8**.
  - Then write `M` as `manifest.json`, re-read it, and compare its SHA-256 with SHA-256(`M`). A difference gives exit 8.
  - The bytes renamed at `W10` are `M`.
- **W8 Staging recheck and reconcile.**
  - Rerun §3 (`$gate`, `Test-JsonCredentialFields`, `Test-FreeTextAdmission`, and `Test-ManifestSafeSources`) on every re-read staged file and `manifest.json`. A hit or admission failure gives exit 2.
  - Then `Test-PublishSet -Source S -Skipped K -Manifest M -Staged <pending>` compares three sets: `S`, the parsed `M`, and an **independent `-LiteralPath` walk** of the staged `payload\`.
    - For each workspace and each class, the relative paths, lengths and SHA-256 values must be identical.
    - Directories are compared with `Test-DirSet` (§1).
    - Every path in `K` must be absent from staging and listed in `M`'s `skipped`.
  - On any difference: exit 9.
- **W9 Pre-publish drill (`signoff-r4-role1.md` item 2; `signoff-r5-role1.md` items 4 & 5).**
  - When `unrestorableRequiredCount == 0` (either no required item was skipped, or existing `versions\` supply a `V1–V6`-valid physical copy at the **exact same relative path** for every skipped required item / `p_note ∈ K_notes_active`):
    - Run `bin\Restore-Drill.ps1 -Version <pending> -FallbackVersions <existingVersions>` (§9 Phase V, C and W) into `restore-tests\d-<stamp>-<hex16>\data\`, restoring `S` plus the same-path Phase-V-verified fallback copies and verifying the complete required set on disk (`exit 0`).
  - When `unrestorableRequiredCount > 0` (a required item or all `K_notes_active` paths lacked any same-path `V1–V6`-valid copy across `versions\`, e.g., `F50`, `F54`, `F55`):
    - First confirm `Restore-Drill.ps1 -Version <pending> -FallbackVersions <existingVersions> -ValidateOnly` returns `exit 9` with the exact same missing `unrestorableRequired` path set;
    - Then verify snapshot integrity of the captured subset in `<pending>` (`§9 V1–V6`, `Test-DirSet`, Phase C write of captured `V5` buffers to `restore-tests\d-<stamp>-<hex16>\data\`, Phase W per-file SHA-256 match with `S` and §3 re-scan including `Test-FreeTextAdmission`) so every captured file is proven intact and restorable before `W10` commits the partial snapshot under He decision 2 (while `manifest.json` and `runs.log` record `unrestorableRequired`, and standalone/unbacked `Restore-Drill.ps1` continues to return `exit 9`).
  - On any unexpected failure or mismatch: exit 9.
  - On success, delete the drill folder and append its `release` line (§4.3).
- **W10 Commit: rename (Role 1 item 4 on r2).**
  - Rename `pending\p-…\` to `versions\<stamp>\` on the same volume, in one operation.
  - If the name already exists, or the rename fails: exit 1 with `published=0`, and nothing is replaced.
  - **The successful return of this rename is the commit point.** From that moment the run holds `published=1` and `version=<stamp>` (bound to this run's `runId` and `trigger` inside `versions\<stamp>\manifest.json`). No later step can change those values.

**Failure before the commit (`R0`–`W10`).**
- `published=0`, and the `versions\` tree is unchanged.
- If the failure occurred in `R0`–`R3` (or `R4` in `-DryRun`), nothing under `D:\omb-memory-backup\` was opened, read or created (`logWritten=0`, `0` backup-root I/O).
- If the failure occurred at `W1`, `run.lock` was not acquired (`logWritten=0`).
- If the failure occurred in `W2`–`W10` (under `run.lock`), the run deletes its own claimed `pending\` and drill folders with the §4.3 per-entry link checks, appends their `release` lines, and **proceeds to `P3` in `finally` to write this run's `runId`-stamped failure line to `runs.log`** before releasing `run.lock` (if cleanup fails, open claims remain for the next `W2` reclaim).
- So a failed `W2`–`W10` run that finishes cleanup leaves `0` entries under `pending\` and `restore-tests\` and records `1` failure line in `runs.log` (unless `P3` itself faults).
- Exit 0 and exit 6 are not failures.

**Phase P: after `W6` / `W10` (failures here never undo the commit)**

- **P1 Release** (when `W10` ran). Append `release <p-name>` to `claims.log`.
  - If this fails: record exit 1 (`published` stays `1`), skip `P2`, and run `P3` in `finally`.
  - The open claim then names a folder that no longer exists; `W2` and §11 ignore such claims, and the next `W2` appends its `release` line.
- **P2 Retention and last-restorable-copy guard** (§8; `signoff-r4-role1.md` item 2; `signoff-r5-role1.md` item 5). Runs after every run that reached `W6` without failing (and passed `P1` if `W10` ran).
  1. Partition all existing versions `AllV` under `versions\` using the `R0` clock reading into the proposed kept set `R_keep` (newest version `V_newest`) and the expired deletion candidates `E` (§8). Count `overdueBefore = |{v ∈ AllV : age > 30 days}|`.
  2. **Pre-prune restorable-set verification (with same-path Note restriction):** run `bin\Restore-Drill.ps1 -Version V_newest -FallbackVersions (R_keep \ {V_newest}) -ValidateOnly` (§9 Phase V, where `V7` restricts Note fallback candidates strictly to `K_notes_active` at the exact same relative path).
     - If `V_newest` fails `V1`–`V6` or structural/manifest checks: **stop pruning (`pruned=0`), set `overdue = overdueBefore`, keep `published` unchanged, and set exit `9`** (then proceed to `P3`).
     - If `V7` fails because one or more required items (or all `p_note ∈ K_notes_active` when `V_newest.files` has `0` Notes) have **no** `V1–V6`-valid physical copy at that exact same relative path in `R_keep`:
       - Test via `Restore-Drill.ps1 -Version V_newest -FallbackVersions (AllV \ {V_newest}) -ValidateOnly` whether `E` holds a qualifying same-path `V1–V6`-valid copy:
         - **Last-copy protection triggered (`pruneBlockedLastCopy=1`):** if `E` holds the last qualifying same-path copy, **stop pruning immediately (`pruned=0`, zero versions deleted)**, set `pruneBlockedLastCopy=1` and `overdue = overdueBefore`, keep `published` unchanged (`1` if `W10` committed, `0` if unchanged), and **set exit `9`** (`§10 F49`).
         - **Zero qualifying copies exist anywhere (`unrestorableRequiredCount > 0` and `E` holds no same-path copy either, e.g., `F50`, `F54`, `F55`):** if `E` is non-empty, hold pruning (`pruned=0`, `overdue = overdueBefore`) so history is untouched until a complete required set is captured; if `E` is empty, `pruned=0`, `overdue=0`, and exit stays `6` with `unrestorableRequired` explicitly reported in `manifest.json` and `runs.log`.
  3. Only when step 2 passes (`exit 0`, `missingRequired = 0` across `R_keep`): delete the versions in `E` one at a time. Immediately after each successful deletion, append `pruned <stamp> by <runId>` to `runs.log`.
  4. A deletion error stops further pruning: set exit `1`, set `overdue` to the count of remaining `> 30 d` versions, and keep `published` unchanged. Versions already deleted stay deleted with their `pruned` lines recorded.
- **P3 Log (`finally` for every run that acquired `W1` `run.lock`).**
  - Append and flush exactly one run line to `runs.log` (§13, carrying `runId`, `utc=<stamp>`, `trigger`), set `logWritten=1`, emit the stdout summary line, and release `run.lock`.
  - If writing or flushing `runs.log` fails: `published` stays unchanged (`1` if `W10` succeeded, `0` otherwise), `logWritten=0`, exit code becomes `1` (if it was `0` or `6`; an earlier non-zero failure exit code is preserved on stdout alongside `logWriteFailed=1`, or exit `1` when `W10`/`P2` had succeeded as in `F52`/`F54`), emit the stdout summary line (still carrying `runId`, `trigger`, `published`, `version`, `unrestorableRequiredCount`), and release `run.lock`.

**Run attribution and three-axis reconciliation when checking publication or missing logs (closes `signoff-r5-role1.md` items 3 & 4 and `signoff-r6-role1.md` fix `(c)`; fixtures F46, F51, F52, F54).**
- **Never match by `utc >= LastRunTimeUtc`, `<stamp>`, `(trigger, time window, exit code)`, or a caller-reusable `correlationId`, and never conflate publication with standalone restore completeness.** Every check evaluates a target execution instance (`expectedTrigger ∈ {'scheduled','manual'}`, plus `expectedRunId` **only** when independently captured from that specific child process instance's own stdout summary line) across **three separate axes**:
  1. **Axis 1 — Run attribution and commit identity (`logMissing`, `ownership`, `published`):**
     - **Trigger and correlation-value gates (categorical):** a `runs.log` line or `versions\<v>\manifest.json` whose `trigger != expectedTrigger` is **disqualified immediately**. A caller-reusable `correlationId` **never** serves as `runId` and is **never** queried to claim a `runs.log` line or `versions\<v>\manifest.json` (`F51c`, `F52c`).
     - **With `expectedRunId` independently bound to that specific process instance (direct CLI/manual/fixture spawn reading `runId` from that child `Process` handle's own stdout summary line):**
       - Search `runs.log` strictly for `runId == expectedRunId` and `trigger == expectedTrigger`:
         - found -> `logMissing=0`, `ownership=verified`, `published = line.published` (cross-checked against `versions\<line.version>\manifest.json` having `manifest.runId == expectedRunId` and `manifest.trigger == expectedTrigger`, and `count(versions\ after) − count(versions\ before) == published − prunedByRunId`);
         - absent -> **`logMissing=1`**, inspect `versions\*\manifest.json` strictly for `manifest.runId == expectedRunId` and `manifest.trigger == expectedTrigger`:
           - match found at `versions\<v>\` -> **`ownership=verified`, `published=1`, `version=<v>`** (`P3` log-write failure after `W10` commit, `F52`, `F54`);
           - no match in `versions\` -> **`ownership=verified`, `published=0`** (pre-lock Phase R / `W1` exit or pre-commit `W2`–`W10` abort with missing log, `F51`, `F52`).
       - Any record in `runs.log` or `versions\` carrying a different `runId` (including an earlier or same-second call of the **same `trigger`** that reused the **same `-CorrelationId`**) is **never claimed** (`F51c`, `F52c`).
     - **When task/execution instance and `runId` cannot be bound independently (including `Get-ScheduledTaskInfo` checks where Task Scheduler exposes only `LastRunTime` and `LastTaskResult` without capturing child stdout `runId`, or any invocation whose own process stdout was lost):**
       - **Time-window / single-record / exit-code matching is forbidden** (the r6 line 420 rule is removed): without an independent binding between that specific task execution instance and `runId`, reconciliation **must always retain `logMissing=1` and `ownership=undetermined`** (`published=0` for the unbound task instance), **never** claiming any existing or concurrent `runs.log` line or `versions\<v>\manifest.json` (whether `scheduled` or `manual`, whether sharing a timestamp, exit code, or `correlationId`), and auditing any unlinked `runs.log` / `versions\` records separately on their own `runId` (`F51`, `F52`).
  2. **Axis 2 — Version folder and manifest integrity (`snapshotValid` ∈ `{0, 1}`, evaluated whenever `published == 1`):**
     - Run `§9 V1–V6` + `Test-DirSet` + `manifest.files` walk parity on `versions\<v>\` (**excluding `V7`**).
     - `V1–V6` pass -> **`snapshotValid=1`**: proves `manifest.json` (`schema=4`, `runId`, `trigger`, `createdUtc`, `skipped`, `unrestorableRequired`) and every captured payload file in `versions\<v>\payload\` are structurally valid, hash-verified, zero-secret (`$gate = 0`, `Test-JsonCredentialFields = 0`), and backed by `approved-content-basis.json` (`Test-FreeTextAdmission = 0`), **even when `unrestorableRequiredCount > 0`** (`F50`, `F54`, `F55`).
     - `V1–V6` fail -> `snapshotValid=0` (`corruptPublishedVersion=1`, exit `9`).
  3. **Axis 3 — Restore completeness (`restoreComplete` ∈ `{0, 1}`, evaluated separately via `§9 V7`):**
     - Standalone `Restore-Drill.ps1 -Version versions\<v> -ValidateOnly` tests `V7` on `versions\<v>` alone (`restoreComplete=1` on `exit 0`; `restoreComplete=0` with `exit 9` when any required item was skipped); composite `-FallbackVersions` tests same-path `V7` across retained versions.
     - In the combined `F50 + F52` case (`F54`), Axis 1 reports **`published=1, logMissing=1, ownership=verified`**, Axis 2 reports **`snapshotValid=1`** and reads `unrestorableRequired` from `versions\<v>\manifest.json`, and Axis 3 reports **`restoreComplete=0`** with missing items named while standalone/unbacked `Restore-Drill.ps1` **still returns `exit 9`**.

A version this run published is never deleted or renamed by this run's own failure handling. It stays visible.

**Why the reads do not block.** The source is opened read-only with `FileShare.ReadWrite | Delete`, so the app's writes and its replace-by-rename always succeed. Holding `FileShare.Read` would deny them. The run never writes to, locks or renames a source file.

**Residual.**
- Each published file is verified unchanged across its own copy window and bound to its reviewed `(path, sha256)` entry in `approved-content-basis.json`.
- A version can mix files captured a few seconds apart, so application-level changes spanning several notes are not verified as a set.
- A skipped file is missing from that version only. If an earlier version holds a verified copy at that **exact same relative path**, `P2` refuses to prune the last restorable copy (`F49`); if no version holds a same-path copy of a skipped required item (or of any `K_notes_active` note when `S` has `0` Notes), `manifest.json` and `runs.log` flag the exact missing path(s) in `unrestorableRequired` (`F50`, `F54`, `F55`) and `Restore-Drill.ps1` fails (`exit 9`) until a run captures it.

### 4.3 Interrupted copies: one naming and ownership rule (also used by §11; Role 1 item 5 on r2)

| | Staging | Drill |
|---|---|---|
| Created as | `pending\p-<stamp>-<hex16>\` | `restore-tests\d-<stamp>-<hex16>\` |
| Name regex (case-sensitive) | `^p-\d{8}T\d{6}Z-[0-9a-f]{16}\z` | `^d-\d{8}T\d{6}Z-[0-9a-f]{16}\z` |

- `<stamp>` is the run's `R0` stamp. `<hex16>` is 8 bytes from `RNGCryptoServiceProvider` in lowercase hex. The folder is created only after its absence is confirmed.
- **Claim before create.**
  - Under the lock, the run appends `claim <name>` to `D:\omb-memory-backup\claims.log` and flushes it, then creates the folder.
  - When the folder is consumed (renamed into `versions\`, or deleted), the run appends `release <name>`.
  - `claims.log` holds only these names (`S-Meta`), never memory text or file names.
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
- **The backup-side present rule (per-file skip rule preserved; He decision 2; `signoff-r6-role1.md` fix `(d)`).** During backup (`R4` and `W5`), a skipped file counts as present on disk **iff `presentAtEnd === true` in `C7`'s final name listing** (`reason ∈ {'changing-after-3-retries', 'read-error-after-3-retries'}`), so one busy file does not abort capturing the remaining stable files. Both `vanished` and `vanished-at-final-listing` (`presentAtEnd === false`) are **absent**. (**Important:** in `W6`, `P2`, and §9 `V7`, **only** `changing-after-3-retries` (`observedChange === true && presentAtEnd === true`) is eligible for same-path fallback; `read-error-after-3-retries` (`observedChange === false`) is **never** eligible to take an older copy.)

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
- **First run under r4–r7.** Rule 5 compares only those previous manifest paths that match `$allowedFile`. A drop caused only by the narrower OQ5 scope therefore never trips rule 5.
- **Loss against the previous inventory (`signoff-r5-role1.md` item 5).**
  - Paths in the previous manifest that are now absent and not skipped are counted as `removedSincePrevious=N` (count only).
  - A removal that stays within rule 5 publishes.
  - **A removed note, a `vanished` note, a `vanished-at-final-listing` note (`presentAtEnd === false` at `C7`), and a `read-error-after-3-retries` note (`observedChange === false`) are never put back from an older version — neither into a snapshot (`W4 C6`) nor as a fallback candidate in `W6`, `P2`, `V7` or `Phase C` (`F55`).**

## 6. Location, access and manifest

- **Root:** `D:\omb-memory-backup\`, outside the source data root and outside the git top level `D:\work\antigravity`.
- **Reviewed free-text admission basis (outside backup root):** `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02\backup\approved-content-basis.json`, read-only during backup (`R2`, `R4`, `W4 C3c`, `W8`) and restore (`§9 V6`, `Phase W`) so Phase R performs `0` reads and `0` writes on `D:\omb-memory-backup\`.
- **Layout under `D:\omb-memory-backup\`:**
  - `bin\WS3-Gates.ps1`, `bin\Backup-BotMemory.ps1`, `bin\Restore-Drill.ps1` (pinned copies, §7);
  - `versions\<stamp>\`, holding exactly `manifest.json` and `payload\`;
  - `pending\p-…\` and `restore-tests\d-…\` (§4.3);
  - `run.lock`, `runs.log`, `claims.log`.
- **Access list:** inheritance off. Full control only for the run account and the designated restore administrator. Until Ryan names a restore administrator (OQ2), the default is the run account alone.
- **Setup checks, recorded in the setup report:**
  - free space on D:, at least 500 MB;
  - BitLocker protection state of D: (Shell property, no elevation);
  - whether C: and D: share a physical disk (`Get-Partition`).
- **Manifest (`schema=4`, safe source `S-Meta` only — zero free-text fields and zero unapproved paths, fixes `(b)`, `(c)`, `(d)`)**, finalised once at `§4 W7`:
  - `schema` (`4`), `runId` (`r-<stamp>-<trigger>-<hex16>`, generated per process at `R0`), `correlationId` (`""` or validated tag; never used as `runId`), `createdUtc` (the `R0` stamp, equal to the version folder name), `trigger` (`scheduled` or `manual`), `refresh` (the `W6` boolean), and `admissionBasisSha256` (64-char uppercase SHA-256 of `approved-content-basis.json`);
  - `fileCount`, `classCounts` (standing, notes, logs, team) and `perWorkspace` `{id: {standing, notes, logs}}`;
  - `gate`:
    - the `R1` path counts and the `R2` and `W4` content/admission counts (one per class `K1`–`K7` and `S1`–`S5`, `unapprovedPathCount`, `unadmittedFreeText`, total, errors);
    - plus `deniedInScope`, `offAllowlist`, `unknownWorkspaces` and `excludedDepth` `{threads, other}`;
    - the `W7` scan of `M` cannot be recorded inside `M`, so it goes to `runs.log` as `manifestGate`;
  - `dirs`: the sorted set `D` under rule DS (§1);
  - `files`: an array of `{path, bytes, sha256, lastWriteUtc}` — every `path` already verified against `approved-content-basis.json.files` (`Test-ApprovedPathList`) at `R2`;
  - `skipped`: an array of `{path, reason, attempts, observedChange, presentAtEnd}`, sorted by path (empty when nothing was skipped; every `path` already verified against `approved-content-basis.json.files` at `R2`, because any unapproved note path stopped the run at `R2` before Phase W);
  - `fallbackEligiblePaths` (`K_active`) and `fallbackEligibleNotes` (`K_notes_active`): sorted arrays of exact `R2`-approved relative paths with `reason == 'changing-after-3-retries'`, `observedChange === true`, and `presentAtEnd === true` (confirmed by `C7`'s final name listing and shared identically across `W6`, `P2`, and `§9 V7`);
  - `unrestorableRequiredCount` and `unrestorableRequired`: sorted array of exact `R2`-approved relative paths (`workspaces/<id>/MEMORY.md`, `team-memory.json`, or present-at-end skipped Note path(s) when `files` has `0` Notes and no `p_note ∈ fallbackEligibleNotes` has a same-path `V1–V6`-valid copy in existing `versions\`) lacking a qualifying same-path `V1–V6`-valid copy at `W6` (empty when every required item is either in `files` or backed by a qualifying `K_active` / `K_notes_active` same-path verified prior version);
  - `addedDuringRun`.

  Paths are relative to `$r`. For `dirs`, they are relative to the payload root, which mirrors `$r`. All paths use `/` and are sorted ordinally. Every comparison normalises `\` to `/` first.

## 7. Schedule, task and script (He decision 1; Role 1 r4 item 3 & Role 2 r4 item 1; `signoff-r5-role1.md` item 2)

- **Task:** `OpenMausBot-MemoryBackup` at task path `\`.
- **Trigger: one run a day at 03:00 Jakarta time, which is 20:00 UTC on the previous UTC day.**
  - There is exactly one trigger. It is created with `New-ScheduledTaskTrigger -Daily -DaysInterval 1 -At ...` and then given an explicit `StartBoundary` of `<setup date>T20:00:00Z`, with the `Z` suffix.
  - Jakarta has no daylight saving time, so the local time never moves.
  - A run missed while the computer is off starts when the computer is next available (`-StartWhenAvailable`).
- **Manual on-demand run (unified before and after task enablement; closes `signoff-r5-role1.md` item 2).**
  - **Both before and after the scheduled task is enabled**, an on-demand manual backup always invokes the pinned script directly under the run account via the PowerShell call operator `&` with `-Trigger manual`:
    `& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger manual`
  - Verified in Windows PowerShell 5.1 with `[System.Management.Automation.Language.Parser]::ParseInput` (`0` syntax errors; §14).
  - `Start-ScheduledTask` executes the task's registered `-Trigger scheduled` action verbatim and therefore **must not** be used as the manual entry point (if `Start-ScheduledTask` is invoked during scheduler testing, it is a scheduled-trigger test and writes `trigger=scheduled`).
  - Both entry points (the scheduled task action passing `-Trigger scheduled` and the direct `& "..."` manual command passing `-Trigger manual`) execute the exact same hash-pinned `D:\omb-memory-backup\bin\Backup-BotMemory.ps1` and contend on the exact same `§4 W1` exclusive `D:\omb-memory-backup\run.lock` (`exit 4` on overlap, `F19`).
- **Settings:** `-StartWhenAvailable`, `-MultipleInstances IgnoreNew`, `-ExecutionTimeLimit` 30 minutes.
- **Principal:** the current Windows user, `-LogonType Interactive`, `-RunLevel Limited`. No stored password, no S4U and no elevation.
- **Action:** `New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument '-NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger scheduled'`.
- **Execution policy, conditional.** If the effective policy is `RemoteSigned`, `Unrestricted` or `Bypass`, the action and manual command carry no `-ExecutionPolicy` flag. If it is `Restricted` or `AllSigned`, setup stops and reports (OQ3).
- **Registration:** `Register-ScheduledTask` without `-Force`. If a task with that name exists, setup stops.
- **Script pinning:** the reviewed sources are `artifacts\ws3-bot-memory-2026-12-02\backup\{WS3-Gates,Backup-BotMemory,Restore-Drill}.ps1`, written in the setup round alongside reviewed `approved-content-basis.json`. All three `.ps1` copies under `bin\` must have the approved SHA-256.
- **Setup read-back and verbatim trigger verification (`F39`):**
  - the trigger count is `1`, its `StartBoundary` ends in `T20:00:00Z`, `DaysInterval` is `1`, and `NextRunTime` converted to Jakarta time shows `03:00`;
  - the registered action passes `-Trigger scheduled`, plus `StartWhenAvailable`, `MultipleInstances IgnoreNew`, `RunLevel Limited`, and `Get-FileHash` of all three `bin\` scripts;
  - `F39` executes the §7 `& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" ... -Trigger manual` command **verbatim** (in the isolated test environment with changed synthetic reviewed input, before any live task enablement) to verify `trigger=manual` and matching `runId` across stdout, `manifest.json`, and `runs.log`, executes the scheduled-action command to verify `trigger=scheduled`, and verifies shared `run.lock` contention (`F19`).
- **Enablement order:** register disabled, run the first backup via the verbatim §7 manual command (`-Trigger manual`), pass the standalone §9 drill (`exit 0`, which requires `unrestorableRequiredCount=0` and all required files physically present) and all §10 fixtures (`F1`–`F55`), then enable.

## 8. Retention and last-restorable-copy protection (enforced at P2 of every run that reached W6)

> **Keep every verified version from the last 7 days. For older versions, keep only the newest verified version of each UTC day. Delete versions older than 30 days only after confirming that the retained version set still holds a verified physical copy at the exact same relative path for every required file (and at least one currently skipped active note path when the newest version has zero notes).**

Ages are `now − createdUtc`, using the single `R0` clock reading. The clock can be injected with `-NowUtc` for fixtures only. The script refuses that switch when the source root is the live data root.

- **Precise age rule (partitions `AllV` into `R_keep` and `E`).**
  - A version with `age ≤ 7 days` is in `R_keep`.
  - A version with `7 < age ≤ 30 days` is in `R_keep` only if it is the newest version of its UTC day among the versions older than 7 days; older same-day versions are in `E`.
  - A version with `age > 30 days` is in `E`.
- **Refresh before expiry.**
  - If content is unchanged and the newest verified version is older than 29 days, `W6` sets `refresh`.
  - The run then publishes a fresh version from the current capture through `W7`–`W10`: manifest finalised with `refresh=true`, reconcile, drill, commit.
  - Only then does `P2` evaluate pruning. A current restore point therefore always exists before old ones go.
- **Pre-prune restorable-set and same-path last-copy guard (`§4 P2` step 2; closes `signoff-r4-role1.md` item 2 & `signoff-r5-role1.md` item 5).**
  - Before deleting **any** version in `E`, `P2` runs `Restore-Drill.ps1 -Version V_newest -FallbackVersions (R_keep \ {V_newest}) -ValidateOnly` (§9 Phase V).
  - That check requires `V_newest` itself to pass `V1`–`V6`, **and** requires every required item missing from `V_newest.files` to have a `V1–V6`-valid physical copy at the **exact same relative path** inside `R_keep` (for Notes when `V_newest.files` has `0` Notes: at least one `p_note ∈ K_notes_active` from `V_newest.skipped` with `reason == 'changing-after-3-retries'` must have a `V1–V6`-valid physical copy at that exact `p_note` inside `R_keep`; older removed notes at other paths never qualify).
  - **If pruning `E` would delete the last qualifying same-path physical copy of any required item (`pruneBlockedLastCopy=1`):** `P2` **aborts pruning (`0` deletions)**, leaves every version in `E` intact on disk, keeps any newly published version in `versions\`, records `pruneBlockedLastCopy=1` and `overdue=|{v ∈ AllV : age > 30 days}|` in `runs.log`, and exits **`9`** (`F49`).
  - **If a required item (or every `p_note ∈ K_notes_active` when `V_newest.files` has `0` Notes) has zero qualifying same-path copies across `AllV` (`unrestorableRequiredCount > 0`, e.g., `F50`, `F54`, `F55`):** no qualifying copy exists in `E`, and if `E` is non-empty on a later run `P2` likewise holds pruning (`pruned=0`, `overdue=N`), while `manifest.json` and `runs.log` report `unrestorableRequiredCount` and `unrestorableRequired` (`F50`, `F55`).
- **If the refresh or its drill fails** before the commit:
  - nothing is pruned, and every existing version stays byte-identical;
  - the run logs `overdue=N` (versions older than 30 days) at `P3`;
  - it exits with the failing step's code, with `published=0`.
- **Prune mechanics.** Only folders directly under `versions\` qualify. Their names must match `^\d{8}T\d{6}Z\z`, they must contain `manifest.json`, and they must have no reparse point. Each deletion is followed immediately by its `pruned <stamp> by <runId>` line (`§4 P2`).
- **Worst case under the daily schedule (closes `signoff-r4-role2.md` item 3).** The scheduled run publishes at most one version per UTC day. Evaluated at `now = createdUtc` of the latest daily version, `age ≤ 7 days` keeps ages `0..7` days inclusive (**`8`** versions) and `7 < age ≤ 30 days` keeps one version per UTC day for ages `8..30` days inclusive (**`23`** versions), giving **`8 + 23 = 31` versions** (plus any changed manual runs from the last 7 days, and any overdue versions temporarily held by `pruneBlockedLastCopy=1`). At the r1 observed payload size (~1.08 MB), `31` versions take about **`34 MB`**, plus about `1.1 MB` per extra manual or held version.
- **Forget requests.** Older versions still hold material a bot was later told to forget; removing the retired entry from `approved-content-basis.json` immediately blocks restoring that forgotten text at `§9 V6` while the owner reviews and authorises pruning affected versions.

## 9. Restore (drill and manual); safe-source admission and required-file completeness verified before any write

`bin\Restore-Drill.ps1 -Version <path> [-FallbackVersions <path[]>] [-ValidateOnly]` is used:
- as a standalone drill (`-FallbackVersions` omitted: **must** restore a complete required set from `<Version>` alone, or fail with `exit 9`);
- during setup enablement (§7 / §14 step 6, standalone on the first backup: **must** exit `0`);
- before pruning (`§4 P2`, `-FallbackVersions (R_keep \ {V_newest}) -ValidateOnly`: verifies `R_keep` holds a complete same-path Phase-V-valid required set before any expired version in `E` can be deleted);
- before publish (`§4 W9`, composite drill with existing `versions\`, or `V1–V6` snapshot verification after confirming `-ValidateOnly` returns `9` when `unrestorableRequiredCount > 0`);
- in Axis 2 (`V1`–`V6`) and Axis 3 (`V7`) of missing-log / post-publish reconciliation (`§4.2`, `F52`, `F54`);
- as the required precondition of a manual restore.

**Phase V: validate, all in memory, before anything is written.** First load and validate `approved-content-basis.json` (§3; whole-file `files` array only — if missing, unreadable, invalid `schema=1`, containing a forbidden `jsonStrings` property, or hitting `$gate`/`Test-JsonCredentialFields`, increment `unadmittedFreeText` and return `exit 9` immediately with `0` target writes). Each check adds to a counter.
- **V1** `manifest.json` is a regular file.
  - It is not a directory, its only stream is `:$DATA`, and there is no reparse point on it, on the version folder or on any ancestor up to `D:\omb-memory-backup\`.
  - Read it once, decode it as strict UTF-8 and parse it.
- **V2** Run `Test-ManifestSafeSources` (verifying `S-Meta` fields only — zero free-text fields), `$gate`, and `Test-JsonCredentialFields` on the manifest bytes.
- **V3** Check the manifest contents:
  - `schema` = 4, `runId` matches `$runIdPattern` with embedded `<trigger>` equal to `manifest.trigger`, `correlationId` is `""` or matches `$correlationIdPattern`, `admissionBasisSha256` matches `^[0-9A-F]{64}\z`, and `fileCount` = the size of `files`;
  - every `path` in `files`, `skipped`, `fallbackEligiblePaths`, `fallbackEligibleNotes`, and `unrestorableRequired` matches `$allowedFile`, does not hit `$deny`, passes §2 structural rejects, and passes `Test-ApprovedPathList` against `approved-content-basis.json.files` (`files` and `skipped` are disjoint and unique under `OrdinalIgnoreCase`; every entry in `unrestorableRequired` is listed in `skipped` with `presentAtEnd === true`);
  - every `skipped.reason` is in `{changing-after-3-retries, read-error-after-3-retries, vanished, vanished-at-final-listing}` with exact boolean invariants (`changing-after-3-retries` <=> `observedChange === true && presentAtEnd === true`; `read-error-after-3-retries` => `observedChange === false`; `vanished` or `vanished-at-final-listing` => `presentAtEnd === false`), and `fallbackEligiblePaths` / `fallbackEligibleNotes` equal the exact derived subsets of `skipped`;
  - `unrestorableRequiredCount` = the size of `unrestorableRequired`;
  - `dirs` satisfies rule DS conditions (b), (c) and (d) (§1).
- **V4** An independent `-LiteralPath` walk of `payload\` gives the same file set as `files`, and no `skipped` path is present. Its directory set passes `Test-DirSet` against `dirs`, including condition (a).
- **V5** Read each payload file once into memory. It must be a regular file with `:$DATA` only and no reparse point. Its length and SHA-256 must equal the manifest's, and its bytes must decode as strict UTF-8 (no NUL).
- **V6** Run §3 (`$gate`, `Test-JsonCredentialFields` and recursive JSON property/value `$gate` when the file is `team-memory.json`, **and whole-file `Test-FreeTextAdmission` against `approved-content-basis.json.files` binding exact `(path, sha256)` for every `.md` file AND shared JSON `team-memory.json` — zero leaf-only exemptions**) on every payload buffer from `V5`, and run `$gate` on every path in `files`, `skipped`, `fallbackEligiblePaths`, `fallbackEligibleNotes`, `unrestorableRequired` and `dirs` (`signoff-r5-role1.md` item 1; `signoff-r6-role1.md` fixes `(a)` & `(b)`). Any unreviewed or modified byte — including changing only a harmless property name in `team-memory.json` — increments `unadmittedFreeText` (`>0` -> `exit 9`, **`0` restore-target writes**, `F53`).
- **V7 Required-set completeness sharing `C7`'s observed-change + final-listing fallback set (closes `signoff-r4-role1.md` item 2, `signoff-r5-role1.md` item 5 & `signoff-r6-role1.md` fix `(d)`).**
  - Recompute `classCounts` and `perWorkspace` from `files` and compare them with `manifest.json`.
  - **A skipped file is NEVER counted as present by name alone in `V7`, and an older note at a different relative path or for a read-error / vanished skip NEVER satisfies a skipped note.** Every required item must be satisfied by an actual in-memory verified buffer (`V1`–`V6` passed):
    1. All 10 `workspaces/<id>/MEMORY.md` files;
    2. Root `team-memory.json`, parsed as valid JSON from its whole-file-verified buffer;
    3. All 10 `workspaces/<id>/memory` directories in `dirs` (§5 rule 2);
    4. At least 1 Note (`workspaces/<id>/memory/*.md` or `workspaces/<id>/memory/log/*.md`) with a verified buffer.
  - **Single-version drill (`-FallbackVersions` omitted):** every item in (1)–(4) must be physically present in `<Version>`'s own `V5` buffers. **If any required file (or all Notes) was skipped or is missing from `<Version>`, `missingRequired` is incremented, `unrestorableRequired` counts are printed, and `Restore-Drill.ps1` fails with `exit 9` (`0` target entries created; `F40`, `F50`, `F54`, `F55`).**
  - **Composite drill / pre-prune check (`-FallbackVersions` supplied; shares `W6` & `P2`'s exact `C7` sets):**
    - Read `K_active = <Version>.fallbackEligiblePaths` and `K_notes_active = <Version>.fallbackEligibleNotes` (verified in `V3` to equal `{ e.path | e ∈ <Version>.skipped, e.reason == 'changing-after-3-retries' && e.observedChange === true && e.presentAtEnd === true }` and its Note subset). **Paths with persistent read failure (`read-error-after-3-retries`, `observedChange === false`), mid-run vanish (`vanished`), `C7` final-listing vanish (`vanished-at-final-listing`, `presentAtEnd === false`), or prior source removal (§5) are excluded from `K_active` and `K_notes_active` and can never obtain an older copy (`F55`).**
    - For each missing `MEMORY.md` or `team-memory.json`: it must belong to `K_active`, and `-FallbackVersions` (searched newest-first by `createdUtc`) must contain a version `V_fb` passing **full `V1`–`V6`** (including whole-file `Test-FreeTextAdmission`, plus valid JSON parse for `team-memory.json`) whose `V_fb.files` contains that **exact same normalised relative path** (`Ordinal`).
    - When `<Version>.files` contains **`0` Notes**: `K_notes_active` must be non-empty, and `-FallbackVersions` (newest-first) must contain at least one version `V_fb` passing **full `V1`–`V6`** whose `V_fb.files` contains a Note at the **exact same normalised relative path `p_note ∈ K_notes_active`** (`Ordinal`). Select the newest qualifying `(V_fb, p_note)` and bind **only** that verified `p_note` buffer into `F_sup`. **No file in `V_fb.files` at any relative path outside `K_active` is ever selected or copied (`F55`).**
    - If any missing required item (or all `p_note ∈ K_notes_active` when `<Version>.files` has `0` Notes) still has **no** qualifying same-path `V1–V6`-valid buffer across `<Version>` ∪ `-FallbackVersions`, increment `missingRequired`, report the missing path(s), and **fail with `exit 9` (`0` target entries created; `F50`, `F54`, `F55`)**.

Any non-zero counter in `V1`–`V7` means **exit 9, and no target folder is created.** With `-ValidateOnly`, the script stops here and returns `0` on pass or `9` on failure.

**Phase C: copy.**
- Claim and create the target (§4.3 for drills) only after confirming it does not exist.
- Create every `dirs` entry (plus `workspaces/<id>/memory/log` if the bound same-path fallback Note `p_note` from `F_sup` sits under `memory/log`), then write `<Version>`'s **`V5` buffers** and any bound same-path fallback buffers from **`F_sup`**. Nothing is re-read from disk.
- Write the default stream only. A drill target is always outside live memory.

**Phase W: independent check of the result, with per-file hash and admission re-verification** (He decision 4; `signoff-r5-role1.md` items 1 & 5).
- Walk the target with `-LiteralPath`.
- Report `files`, `dirs`, `verifiedHashes`, `missingRequired`, `missingOrMismatch`, `unlisted`, `excludedPaths`, `offAllowlist`, `altStreams`, `reparse`, `contentHits`, `unadmittedFreeText`, `contentErrors`, `fallbackSupplied` and `skippedInVersion`, with §3 (`$gate`, `Test-JsonCredentialFields` on `team-memory.json`, and `Test-FreeTextAdmission` against `approved-content-basis.json`) re-run on the restored bytes, and confirm every fallback-supplied file path belongs to `K_active`.
- **Pass** requires all of the following. Otherwise: **exit 9**.
  - `files` = `verifiedHashes` = (`fileCount + fallbackSupplied`) > 0;
  - all 10 `MEMORY.md` files, valid-JSON `team-memory.json`, and ≥ 1 Note are physically present and hash-verified in the target (`missingRequired = 0`);
  - `Test-DirSet` passes for the walked directory set against the expected directory set;
  - every other error/hit count (`missingOrMismatch`, `unlisted`, `excludedPaths`, `offAllowlist`, `altStreams`, `reparse`, `contentHits`, `unadmittedFreeText`, `contentErrors`) is `0`.

The script prints counts only.

**Manual restore** into the data root is outside this design's automation. It needs all of the following:
- Ryan's explicit go each time;
- the app stopped;
- a review of the forget requests made after the target version's (and any fallback version's) `createdUtc`, with `approved-content-basis.json` updated to revoke any forgotten entry;
- **a Phase V pass (`exit 0`, including `V6` `unadmittedFreeText = 0`, `V7` `missingRequired = 0` with same-path `K_active` fallback enforcement, and full §3 checks) in the same session on `-Version <target>` (plus explicit operator-named `-FallbackVersions` for same-path `K_active` entries only), copying only the in-memory `V5`/`F_sup` buffers;**
- if a required path has `unrestorableRequired` across all retained versions (`0` same-path physical copies exist anywhere), `Phase V` returns `exit 9` and manual restore of that version set is **blocked** until the operator explicitly authorises partial recovery with full awareness of the missing path.

A version (or fallback version) that fails `V1`–`V7` cannot meet this precondition.

## 10. Setup-round fixtures (synthetic trees only, never live memory)

**Snapshot definitions:**
- **Tree hash:** the SHA-256 of the sorted `path|sha256` list of all files under a folder (by default `versions\`), taken before and after.
- **Root snapshot:** the SHA-256 of the sorted list of every directory path plus every `path|sha256` file entry under the fixture backup root (`D:\omb-memory-backup` substitute). It includes `claims.log`, `runs.log` and `run.lock`, and whether each one exists, plus an explicit I/O probe count (`backupRootReads`, `backupRootWrites`).
- **Entries left:** children under `pending\` or `restore-tests\`, or files in a restore target, after the run ends.
- **Version delta:** `count(versions\ after) − count(versions\ before)`.
- **Synthetic basis:** unless a fixture specifically tests missing/unreviewed/modified free text (`F53`), the fixture harness supplies a synthetic `-AdmissionBasis` outside the fixture backup root binding the fixture's reviewed synthetic test payloads so each fixture isolates its target behaviour.

Each result is reported as `(exit, published)`. Unless a row says otherwise, every failing case leaves the `versions\` tree hash unchanged and `0` entries left. Origin labels: `r1-k` (Role 1 on r1), `RI-k` (Role 1 on r2), `fix k` / `D k` (He), `R4-R1-k` / `R4-R2-k` (r4 sign-offs, §18), `R5-R1-k` (`signoff-r5-role1.md` item `k`, §19), **`R6-R1-a`..`R6-R1-d` (`signoff-r6-role1.md` fixes `(a)`–`(d)`, §20)**.

| # | Fixture | Expected | Origin |
|---|---|---|---|
| F1 | First run, Notes empty in the source | (3,0) at R3; backup root `0` reads/`0` writes (`logWritten=0`) | r1-4 |
| F2 | `team-memory.json` absent | (3,0) at R3; backup root `0` reads/`0` writes (`logWritten=0`) | r1-8 |
| F3 | `team-memory.json` valid UTF-8, `0` secret hits (`C3a`), not valid JSON, stable on re-read — tested in both normal mode and `-DryRun` | normal: `(3,0)` at `W4 C3b` (`bufferWrites=0`, `runs.log` gets `1` `exit=3` line with `runId`); `-DryRun`: exit `3` at `R4`, backup root `0` reads/`0` writes | r1-8, R4-R2-2 |
| F4 | One `MEMORY.md` absent | (3,0) at R3; backup root `0` reads/`0` writes (`logWritten=0`) | — |
| F5 | Total below 50% of the previous version | (3,0) at W5 | — |
| F6 | Extra unlisted GUID folder, changed content | (6,1), `unknownWorkspaces=1`, folder never opened | r1-8 |
| F7 | Root: `config.json`, `config.json.bak.1`, `.env`, `.env.local`, `hook-tokens\x`, `providers\x`, `sessions.json`, `x.db`, `x.db-wal`, `x.db-shm`, `x.db-journal`, `x.db3`, `checkpoints\x`, `x.pem`, `id_ed25519`, `memory-journal\x` | 0 read, 0 staged | r1-1, D 3 |
| F8 | Directly in an allowed `memory\` and in `memory\log\`: the F7 names with `.md` appended, plus `x.db-journal.md`, `x.db3.md`, `log\x.db-journal.md`, `log\x.db3.md`, `a.db\n.md`; controls `normal.md`, `log\normal.md` | 0 excluded read, 0 excluded staged, controls published, exit 6 with `deniedInScope` ≥ 1 | r1-1, D 3 |
| F9 | Runtime-built synthetic positives: (a) one per class `K1`–`K7` and `S1`–`S5` in a note body, including for `K7` both structured credential fields (`JSON`/`YAML` short/symbol non-empty values) and explicitly labelled text assignments (`:` and `=` forms with short/symbol values); (b) `team-memory.json` with a short non-empty credential property and separately with a `\uXXXX`-escaped secret (`C3b`); (c) malformed-JSON `team-memory.json` containing a synthetic secret, both stable and rewritten on all 4 reads (`C3a` before parse/retry) | every subcase exits `(2,0)` at `C3a` or `C3b` **before `C4`** (`bufferWrites=0`, positive never written to any staged file, `0` entries left, `versions\` tree hash unchanged; `-DryRun` exits `2` at `R4` with backup root `0` reads/`0` writes) | r1-3, RI-2, D 3, R4-R1-1, R4-R2-2, **R5-R1-1** |
| F10 | The 10 pinned harmless explanatory prose lines (§3 lines 1–10) in a reviewed note body | gate total `0` across all 12 classes (`K1`–`K7`, `S1`–`S5`), `unadmittedFreeText=0`, `(0,1)` end-to-end | r1-3, R4-R1-1, **R5-R1-1** |
| F11 | One note rewritten on every read (each source re-read after staging differs across pre-attested synthetic revisions), **plus** one other note updated once before the run and stable during it | (6,1). The changing note is listed in `manifest.json` `skipped` and `runs.log` as `<path>\|changing-after-3-retries\|4`; no staged copy of it exists. The stable updated note is published, and its W9 drill restore has SHA-256 equal to the source's | fix 2, fix 3, RI-2, D 2 |
| F12 | A note added after enumeration | (0,1) when other content changed; `addedDuringRun=1`; the new note is not in this version; the next run publishes it once reviewed | fix 3 |
| F13 | No change, newest version 1 day old | (0,0), P2 ran, 0 entries left | r1-6 |
| F14–F18 | Drill: payload altered, required/listed file deleted, extra `.env`, case-duplicate path, junction `payload\` subfolder | exit 9; F17–F18 (and missing required file / altered unbacked payload) fail in Phase V with no target | D 4, R4-R1-2 |
| F19 | Concurrent overlap while one backup holds `run.lock`: launch a second instance via the verbatim §7 `-Trigger manual` command, and separately via `-Trigger scheduled` | both second instances exit `4` at `W1` (`published=0`, `logWritten=0`), leaving the active run, `runs.log`, and `versions\` undisturbed | D 1, R4-R1-3, R4-R2-1, **R5-R1-2** |
| F20 | `-DryRun -NamesOnly` over live candidate names | `deniedInScope`, `offAllowlist`, `excludedDepth.threads` and `excludedDepth.other` reported; **0 file bodies opened**; backup root `0` reads/`0` writes; any non-zero count is reviewed before enablement | r1-1, RI-1, OQ5 |
| F21 | Note named with a synthetic K2 shape, clean body | (2,0) at R2; backup root `0` reads/`0` writes (`logWritten=0`) | r1-2 |
| F22 | `-DryRun` on a fixture tree | counts printed, `guard5=notEvaluated`; backup root `0` reads/`0` writes (root snapshot unchanged) | r1-2, RI-1 |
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
| **F39** | **Task read-back after registration (§7) + verbatim manual-command execution on changed synthetic input** | `1` trigger, `StartBoundary` ends in `T20:00:00Z`, `DaysInterval` `1`, `NextRunTime` is `03:00` Jakarta, task action passes `-Trigger scheduled`; invoking the §7 manual command **verbatim** (`& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger manual` inside the isolated setup/sandbox test against changed reviewed synthetic input) parses with `0` errors, publishes `(0,1)`, and writes `trigger=manual` + identical `runId` across stdout, `manifest.json`, and `runs.log`; invoking the scheduled-action command writes `trigger=scheduled`; both contend on `run.lock` (`F19`) | fix 1, D 1, R4-R1-3, R4-R2-1, **R5-R1-2** |
| F40 | With a complete prior version `V_0` already in `versions\`, one `MEMORY.md` is rewritten on every read | backup returns `(6,1)`; the changing `MEMORY.md` is in `skipped`; §5 rule 1 passes; `unrestorableRequiredCount=0`; composite `Restore-Drill.ps1 -Version V_1 -FallbackVersions @(V_0)` passes (`exit 0`, `fallbackSupplied=1`), whereas standalone `Restore-Drill.ps1 -Version V_1` (without `-FallbackVersions`) **fails with `exit 9`** (`missingRequired=1`) | fix 2, R4-R1-2 |
| F41 | Every candidate rewritten on every read | (5,0), 0 entries left, tree hash unchanged | fix 2 |
| F42 | One note gives a torn read: invalid UTF-8 on attempt 1, valid on attempt 2 | accepted on attempt 2, (0,1), no exit 8 | fix 2 |
| F43 | Fixture backup root with no `run.lock` and a claimed interrupted `p-` folder (open claim in `claims.log`, partial payload); run `-DryRun -NamesOnly`, then `-DryRun` | both: root snapshot unchanged (`backupRootReads=0`, `backupRootWrites=0`); `run.lock` not created; the claimed folder still present; `-NamesOnly` body opens = 0 | RI-1, **R5-R1-3** |
| F44 | `Test-DirSet` negatives on the F25 control tree (21 entries): (a) remove each required directory from the staged walk only; (b) remove it from both the walk and `dirs`; (c) add `workspaces/<id>/other`, `workspaces/<unlisted GUID>` or a top-level `extra` to the walk only; (d) add it to both | every case fails (21/21, 21/21, 3/3, 3/3) and end-to-end gives exit 9. Controls: adding an existing `workspaces/<id>/memory/log` to both passes; adding `workspaces/<id>/memory/threads` to both fails | RI-2, OQ5 |
| F45 | Normal content change, newest version 1 day old | (0,1), published `refresh=false`, SHA-256 of `M` = staged = published | RI-3 |
| F46 | Commit-point injection, versions `before` = 2: (a) W9 drill fails; (b) P1 `claims.log` append fails; (c) P2 pre-prune Phase V fails; (d) P2 deletion fails after one prune; (e) no fault, one prune | (a) (9,0), delta 0; (b) (1,1), delta 1; (c) (9,1), delta 1, nothing pruned; (d) (1,1), delta 0, one `pruned` line; (e) (0,1), delta 0, one `pruned` line. In all five cases `P3` writes `1` `runs.log` line with `runId`, delta = `published − pruned`, and the published version exists | RI-4 |
| F47 | Uninstall (§11) on a fixture root holding F32's and F33's foreign items (`pending\foo`, an unclaimed `p-…`, `restore-tests\bar`) plus one owned `p-` and one owned `d-` | owned folders gone; foreign items' tree hash unchanged; `pending\` and `restore-tests\` kept because they are non-empty; `bin\`, `run.lock`, `runs.log`, `claims.log` gone; `versions\` unchanged; residue reported as `foreignPending=2 foreignDrill=1`. Control without foreign items: `pending\` and `restore-tests\` removed, residue = `versions\` only | RI-5 |
| F48 | Harmless-placeholder & token-budget control: reviewed `team-memory.json` and a reviewed Markdown note containing structured and labelled credential fields set **only** to empty values and harmless placeholders (`""`, `null`, `none`, `<redacted>`, `[REDACTED]`, `<placeholder>`, `***`, `{}`, `[]`) plus token-count settings (`max_tokens: 4096`, `openai_max_token = 1024`, `max-token: 512`) | gate total `0` across all 12 classes (`K1`–`K7`, `S1`–`S5`), `Test-JsonCredentialFields = 0`, and `unadmittedFreeText = 0`; `bufferWrites` succeeds and run publishes `(0,1)` | R4-R1-1, **R5-R1-1** |
| F49 | Last restorable copy protected from `P2` cleanup: `versions\20261129T200000Z\` (`32` d old, in `E`) holds the sole physical copy of bot 1's `MEMORY.md`; `versions\20261225T200000Z\` (`6` d old, in `R_keep`) skipped bot 1's `MEMORY.md`; at `T = 2026-12-31T20:00:00Z`, bot 1's `MEMORY.md` again rewrites on every read while another note changes | W4 skips only bot 1's `MEMORY.md`; W9 composite drill passes using `20261129T200000Z`; W10 publishes `20261231T200000Z` (`published=1`); P2 step 2 (`-FallbackVersions @(20261225T200000Z) -ValidateOnly`) exits `9` because `R_keep` lacks bot 1's `MEMORY.md`; **P2 aborts cleanup (`pruned=0`, `20261129T200000Z` kept intact on disk)**, logs `pruneBlockedLastCopy=1` and `overdue=1` in `runs.log`, preserves `20261231T200000Z`, and exits `(9,1)` (delta `+1`) | R4-R1-2 |
| F50 | First-backup skip with zero prior copies anywhere: empty `versions\`; bot 1's `MEMORY.md` rewrites on every read while the other 9 `MEMORY.md` files, `team-memory.json` and notes are stable | W4 skips only bot 1's `MEMORY.md`; W10 publishes `(6,1)` with `unrestorableRequiredCount=1` and `unrestorableRequired=['workspaces/1c521d70-a826-4de9-b19e-3bbefa47df0c/MEMORY.md']` in `manifest.json` and `runs.log`; `Restore-Drill.ps1` (standalone and `-FallbackVersions AllV`) **fails with `exit 9`** (`missingRequired=1`, `0` target entries; see `F54` for combined `F50+F52`) | R4-R1-2, **R5-R1-4** |
| **F51** | **Phase R `R2` rejection & unlogged attribution across 4 cases (incl. same-type correlation reuse):** fixture root holds green `V_prev` (`runs.log` `exit=0`); **(base)** `-Trigger scheduled` hits `R2` (`exit 2`, `logWritten=0`); **(a) scheduled fail then manual success:** 3 min later, clean `-Trigger manual` succeeds `(0,1)`; **(b) cross-trigger same-second start (`T_0`):** `-Trigger scheduled` hits `R2` (and separately `W1` `exit 4`) in `T_0` while `-Trigger manual` publishes `versions\<T_0>\`; **(c) two same-type calls reusing `-CorrelationId 'corr-dup-01'` (`scheduled`+`scheduled` and `manual`+`manual`, sequential and same-second):** Call 1 succeeds `(0,1)` writing `runId_1` and `correlationId='corr-dup-01'` to `runs.log` and `V_1\manifest.json`; Call 2 of the **same trigger** reuses `-CorrelationId 'corr-dup-01'`, mints a distinct `runId_2 != runId_1` at `R0`, and stops at `R2` (`exit 2`, `logWritten=0`) | **Every Phase R failure performs `0` reads and `0` writes on `D:\omb-memory-backup\`** (`backupRootReads=0, backupRootWrites=0`). In all 4 subcases (`base`, `a`, `b`, `c`), reconciling the unlogged run rejects `V_prev`, rejects cross-trigger records, **and in `(c)` rejects Call 1's same-type `runs.log` line and `V_1` despite identical `trigger`, reused `correlationId`, or same-second timestamp (`0` old records claimed)**: with Call 2's own stdout `runId_2` -> `published=0, logMissing=1, ownership=verified`; when task instance and `runId` cannot be bound independently (`Get-ScheduledTaskInfo` alone / lost stdout) -> **`published=0, logMissing=1, ownership=undetermined`** | R4-R1-4, R5-R1-3, **R6-R1-c** |
| **F52** | **Post-lock `P3` `runs.log` write failure & attribution across 4 cases (incl. same-type correlation reuse):** fixture root holds `V_prev`; **(base)** `-Trigger scheduled` commits `versions\<stamp>\` at `W10`, then `P3` `runs.log` write fails (`exit 1, published=1, logWritten=0`); **(a) scheduled unlogged `W4` failure then manual success**; **(b) cross-trigger same-second start (`T_0`)**; **(c) two same-type calls reusing `-CorrelationId 'corr-dup-01'` (`scheduled`+`scheduled` and `manual`+`manual`):** Call 1 commits `V_1` `(0,1)` and writes `runId_1` + `correlationId='corr-dup-01'` to `runs.log` and `V_1\manifest.json`; Call 2 of the **same trigger** reuses `-CorrelationId 'corr-dup-01'`, mints `runId_2 != runId_1` at `R0`, and misses its `runs.log` line at `P3` (tested both on pre-`W10` abort `published=0` and post-`W10` commit of `V_2` `published=1`) | Base with stdout `runId`: `published=1, snapshotValid=1, restoreComplete=1, logMissing=1, ownership=verified`; without independent `(taskInstance, runId)` binding -> **`logMissing=1, ownership=undetermined`**. Subcases `(a)` & `(b)`: `0` manual logs/versions attributed to the scheduled run. **Subcase `(c)`: `'corr-dup-01'` is ignored for attribution and Call 1's old `runs.log` line and `V_1` (`runId_1`) are never claimed** (with Call 2's stdout `runId_2`: pre-`W10` -> `published=0, logMissing=1, ownership=verified`, post-`W10` -> `published=1, version=V_2, logMissing=1, ownership=verified`; without independent `(taskInstance, runId_2)` binding -> **`logMissing=1, ownership=undetermined`**, `0` old records claimed) | R4-R1-4, R5-R1-3, R5-R1-4, **R6-R1-c** |
| **F53** | **Whole-file payload & filename admission gate (`S-Meta` / `S-ReviewedText`):** using harmless non-secret inputs only: **(a)** `.md` files and whole-file `team-memory.json` whose exact `(path, sha256)` are attested in `approved-content-basis.json.files`; **(b) unvetted harmless note name** (`workspaces/<bot1>/memory/unvetted-harmless-note.md` absent from `basis.files`, tested both stable and rewriting on every read); **(c) shared JSON harmless-property-name-only change:** `team-memory.json` with identical string leaf values (`$gate=0`, `Test-JsonCredentialFields=0`) where **only one harmless property name** changes (e.g. `"detail"` -> `"details"`), tested on both backup and `Restore-Drill.ps1`; **(d)** basis-listed `.md` note modified by 1 harmless byte, or bytes copied to another basis-listed `.md` path with a different attested hash; **(e)** `approved-content-basis.json` missing at `R2`; **(f)** `Restore-Drill.ps1` Phase V on modified `.md` byte or revoked basis entry | **(a)** publishes `(0,1)` (`unapprovedPathCount=0, unadmittedFreeText=0`); **(b) stops at `R2` with `(2,0)` (`unapprovedPathCount=1`, `backupRootReads=0, backupRootWrites=0, bufferWrites=0, logWritten=0`), and backup dir (all entry names & contents), `manifest.json`, `runs.log`, `claims.log`, and stdout contain `0` occurrences of `unvetted-harmless-note.md`**; **(c) backup stops at `W4 C3c` with `(2,0)` (`bufferWrites=0`, `0` backup writes) and `Restore-Drill.ps1` fails at `§9 V6` with `exit 9` (`0` restore-target writes)**; **(d)** stops at `W4 C3c` `(2,0)` (`bufferWrites=0`); **(e)** stops at `R2` `(2,0)` (`backupRootReads=0, backupRootWrites=0, bufferWrites=0`); **(f)** fails at `§9 V6` (`exit 9`, `0` target writes) | R5-R1-1, **R6-R1-a**, **R6-R1-b** |
| **F54** | **Combined `F50 + F52` (first-backup skipped required file + `W10` commit + `P3` `runs.log` write failure):** empty `versions\`; bot 1's `MEMORY.md` rewrites on every read (`observedChange=true, presentAtEnd=true`) while the other 9 `MEMORY.md` files, whole-file `team-memory.json` and notes are reviewed and stable; `W9` confirms `-ValidateOnly` returns `9` and verifies `V1–V6` on the captured subset; `W10` renames to `versions\<stamp>\`; `P3` `runs.log` write is forced to fail | Single run exits `(1,1)` (`logWritten=0`) with process-generated `runId` on stdout. Three-axis reconciliation on `(runId, trigger)` reports: Axis 1 **`published=1, logMissing=1, ownership=verified`** (unbound task check -> `logMissing=1, ownership=undetermined`); Axis 2 **`snapshotValid=1`** (`V1–V6` pass on `versions\<stamp>\`); Axis 3 **`restoreComplete=0`** with missing item `workspaces/1c521d70-a826-4de9-b19e-3bbefa47df0c/MEMORY.md` read from `manifest.unrestorableRequired`. Independent `Restore-Drill.ps1 -Version versions\<stamp>` (standalone and `-FallbackVersions AllV`) **still returns `exit 9`** (`missingRequired=1`, `0` target entries) | R5-R1-4, **R6-R1-c** |
| **F55** | **Fallback note eligibility across 4 cases (removed before run, persistent read failure, vanished at `C7` final listing, and same-path observed change still present at `C7`):** `V_0` captures reviewed `old-note.md`, `readfail-note.md`, and `vanish-end-note.md` (plus all 10 `MEMORY.md` and `team-memory.json`). **(a) Removed before run:** `old-note.md` removed before `V_1`, unbacked `new-note.md` changes & stays at `C7`. **(b) Persistent read failure:** `V_0` holds `readfail-note.md`; on `V_1` (`0` Notes in `S`), `readfail-note.md` fails with sharing/read I/O error on all 4 attempts (`observedChange=false, presentAtEnd=true`, `reason='read-error-after-3-retries'`, tested both alone and alongside unbacked changing `new-note.md`). **(c) Vanished at `C7` final listing:** `V_0` holds `vanish-end-note.md`; on `V_1`, `vanish-end-note.md` changes across 4 attempts (`observedChange=true`) then is deleted before `C7`'s final name listing (`presentAtEnd=false`, `reason='vanished-at-final-listing'`, tested alongside unbacked changing `new-note.md` so `V_1` reaches `W6`/`P2`/`V7`, and alone where `W5` exits `(3,0)`). **(d) Positive control (still present at `C7` + actually changed same-path):** `V_1b` captures reviewed `new-note.md`; on `V_2`, `new-note.md` actually changes content across attempts (`observedChange=true`) and remains in `C7`'s `C_final` (`presentAtEnd=true`, `reason='changing-after-3-retries'`) | `W6`, `P2`, and `§9 V7` share `manifest.fallbackEligibleNotes`: **(a)** `old-note.md` rejected -> `(6,1)`, standalone & composite drills **`exit 9`** (`0` old copies); **(b) persistent read failure -> `readfail-note.md ∉ fallbackEligibleNotes`, `V_0`'s copy is NOT obtained (`fallbackSupplied=0`, composite drill `exit 9`, `0` target writes)**; **(c) vanished at final listing -> `vanish-end-note.md ∉ fallbackEligibleNotes`, `V_0`'s copy is NOT obtained (`fallbackSupplied=0`, composite drill `exit 9` when paired with unbacked note, `(3,0)` when sole note)**; **(d) still present & actually changed same-path -> `new-note.md ∈ fallbackEligibleNotes`, `W6`/`P2` pass (`unrestorableRequiredCount=0`), composite `Restore-Drill.ps1 -Version V_2 -FallbackVersions @(V_1b, V_0)` returns `exit 0` (`fallbackSupplied=1`, restoring `new-note.md` only and `0` copies of `old-note.md`, `readfail-note.md`, or `vanish-end-note.md`), while standalone drill on `V_2` still returns `exit 9`** | R5-R1-5, **R6-R1-d** |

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

Whichever option is chosen copies only a verified local version (passing §9 Phase V with `unadmittedFreeText = 0` and `missingRequired = 0`), through the same §2/§3 gates, and keeps 8 weekly versions off-machine.

## 13. Exit codes, publication record, run record and failure matrix

The exit code, commit identity (`published`), snapshot integrity (`snapshotValid`), and restore completeness (`restoreComplete`) are **independent fields** (RI-4; `signoff-r5-role1.md` item 4). `published` ∈ {0, 1} is **1 if and only if this run's `W10` rename succeeded**. A later failure never resets it.

| Code | Meaning | Where it can arise | `published` | `runs.log` line written by this run? |
|---:|---|---|---|---|
| 0 | OK, no coverage gap | end of normal or dry run | 0 (unchanged/dry-run) or 1 (changed or refresh) | Yes (`P3`), except `0` in `-DryRun` |
| 1 | Invalid args, disallowed `-RunId`, or invalid `-CorrelationId` (`R0`); `W10` rename failure; `P1` release-append, `P2` deletion or `P3` `runs.log` write failure; unexpected error | `R0`, `W10`, `P1`–`P3` | `0` at `R0`/`W10`; **`1`** at `P1`–`P3` if `W10` succeeded (`0` if `W6` unchanged) | **No** at `R0` (pre-root) or when `P3` write itself fails (`logMissing=1`); **Yes** at `W10`, `P1`, `P2` |
| 2 | Backup-side content, credential-field, manifest-safe-source, or free-text admission gate failure (`K1`–`K7`, `S1`–`S5`, `Test-JsonCredentialFields`, `Test-ManifestSafeSources`, `Test-FreeTextAdmission`) | `R2`, `R4`, `W4 C3a`, `W4 C3b`, `W4 C3c`, `W7`, `W8` | 0 | **No** at `R2`/`R4` (backup root `0` reads/`0` writes, `logMissing=1`); **Yes** at `W4 C3a`–`C3c`, `W7`, `W8` |
| 3 | Required set: absent file or folder, `team-memory.json` not JSON after `C3a` = 0 (stable), Notes = 0, count guard | `R3`, `R4`, `W4 C3b`, `W5` | 0 | **No** at `R3`/`R4` (backup root `0` reads/`0` writes, `logMissing=1`); **Yes** at `W4 C3b`, `W5` |
| 4 | `run.lock` held by another instance | `W1` | 0 | **No** (`W1` refuses to touch `runs.log` without `run.lock`; `logMissing=1`) |
| 5 | Every candidate file skipped (`S` empty); in `-DryRun`, every candidate would be skipped | `W5`, `R4` | 0 | **No** at `R4`; **Yes** at `W5` |
| 6 | No step failed, with coverage gaps (`skipped` > 0, `unknownWorkspaces`, `deniedInScope`, `offAllowlist`, `unrestorableRequiredCount` > 0) | end of normal or dry run | 0 (unchanged/dry-run) or 1 (changed or refresh) | Yes (`P3`), except `0` in `-DryRun` |
| 8 | Stable decode error, invalid/corrupt `approved-content-basis.json` structure (`R2`), staging write fault (`W4 C4`, `W7` re-read), regex timeout, structural reject | `R1`–`R4`, `W4 C2`/`C3a`/`C3b`/`C4`, `W7` | 0 | **No** at `R1`–`R4` (backup root `0` reads/`0` writes); **Yes** at `W4`, `W7` |
| 9 | Reconcile (`W8`), pre-publish drill (`W9`), any restore-side content/free-text/missing-required failure (`§9 V1`–`V7`, `Phase W`), or `P2` pre-prune same-path restorable-set / last-copy protection (`pruneBlockedLastCopy=1`) | `W8`, `W9`, `P2` | `0` at `W8`/`W9`; **`1`** at `P2` if `W10` succeeded (`0` if `W6` unchanged) | **Yes** (`P3`) |

- **Precedence.** The first failing step in §4 order sets the code. Code 6 applies only when no step failed. `excludedDepth` and `addedDuringRun` are counted but never set a code.
- **Run record (`runs.log`), unique `runId` attribution, and exact boundary on "one line per run" (`signoff-r4-role1.md` item 4; `signoff-r5-role1.md` items 3 & 4).**
  - Every normal run that acquires `W1` `run.lock` and whose `P3` write succeeds appends **one** run line to `runs.log` (UTF-8, LF, safe source `S-Meta` only), whether the run succeeded (`0`, `6`) or failed in `W2`–`P2` (`1`, `2`, `3`, `5`, `8`, `9`).
  - **Exact exit paths that write `0` lines to `runs.log` (and how each is attributed and verified):**
    1. **Dry-run modes (`-DryRun`, `-DryRun -NamesOnly`):** read-only by design; `0` reads and `0` writes on `D:\omb-memory-backup\`; verified by stdout summary line (`runId`, `trigger=dryrun`), `$LASTEXITCODE`, and unchanged root snapshot (`F20`, `F22`, `F43`).
    2. **Phase R failures in a normal run (`R0` exit `1`; `R1` exit `8`; `R2` exit `2` or `8` including unlisted note paths `unapprovedPathCount > 0`; `R3` exit `3`):** forbidden by `RI-1` from performing **any** read or write under `D:\omb-memory-backup\`; verified by counts-only stdout (`runId`, `trigger`, `unapprovedPathCount`, `logWritten=0`, zero filenames), process exit code or task `LastTaskResult`, `0` backup-root I/O, and per-process `(runId, trigger)` attribution rejecting prior logs, cross-trigger runs, and same-trigger runs reusing `-CorrelationId` (`F51`, `F53b`).
    3. **`W1` lock refusal (`exit 4`):** forbidden from writing `runs.log` without `run.lock`; verified by stdout (`runId`, `trigger`, `step=W1`, `exit=4`, `logWritten=0`) and process/`LastTaskResult` exit `4`, never crediting the lock-holder's log or version to the refused run (`F19`, `F51b`).
    4. **`P3` `runs.log` write failure (`exit 1` with `logWritten=0`) or forcible OS termination before `finally`:** reconciled across the three axes in §4.2: when `expectedRunId` was captured directly from **that specific process instance's stdout** and `(expectedRunId, expectedTrigger)` matches `versions\<stamp>\manifest.json`, Axis 1 reports `published=1, logMissing=1, ownership=verified`, Axis 2 runs `§9 V1–V6` (`snapshotValid`), and Axis 3 runs `§9 V7` (`restoreComplete` + `manifest.unrestorableRequired`); **whenever task/execution instance and `runId` cannot be bound independently (including `Get-ScheduledTaskInfo` checks without captured child stdout `runId`), reconciliation retains `logMissing=1` and `ownership=undetermined` and never claims any old, concurrent, or `correlationId`-matching record (`F52`, `F54`, `F32`, `F33`)**.
  - **Fields in each `runs.log` run line (`S-Meta` only):**
    - `runId` (`r-<stamp>-<trigger>-<hex16>`, minted per process at `R0`), `correlationId` (`""` or validated tag; never used for attribution), `utc` (`<stamp>`), `trigger` (`scheduled` or `manual`), `exit`, `published`, `version` (stamp or empty), `refresh`, `attempts`, `admissionBasisSha256`;
    - class counts, gate counts (`K1`–`K7`, `S1`–`S5`, `unapprovedPathCount`, `unadmittedFreeText`, total, errors), `manifestGate`, `excludedDepth.threads`, `excludedDepth.other`, `addedDuringRun`, `removedSincePrevious`, `overdue`, `pruneBlockedLastCopy`, `foreignPending`, `foreignDrill`, `pruned` count;
    - `skippedCount`, `skipped` (`<relative path>|<reason>|<attempts>|<observedChange>|<presentAtEnd>`, sorted by path), `fallbackEligibleNotes`, `unrestorableRequiredCount` and `unrestorableRequired` (sorted unbacked required relative paths).
  - `runs.log` also gets one `pruned <stamp> by <runId>` line per deletion (`§4 P2`).
  - **Approved-path guarantee on logged names (`signoff-r6-role1.md` fix `(b)`):** the only file names in `runs.log` are the relative paths in `skipped`, `fallbackEligibleNotes`, and `unrestorableRequired`. **Every such path has already matched an attested entry in `approved-content-basis.json.files` (`Test-ApprovedPathList`) at `R2`** in addition to `$allowedFile`, `¬$deny`, §2 structural rules, and `$gate`; an unlisted note path stops the run at `R2` (`logWritten=0`) before that name can ever be written to `runs.log`, `manifest.json`, or `D:\omb-memory-backup\` (`F53b`).
  - No memory text, no other file name and no exception text is written.

**Failure matrix (per-file and run outcomes).**

| Situation | What the run does | Recorded | Exit, published |
|---|---|---|---|
| Non-required file actually changing after 3 retries and still present at `C7` (with ≥ 1 stable Note in `S`) | Skipped (`observedChange=true, presentAtEnd=true`), staged copy deleted, run continues | `skipped` entry `<path>\|changing-after-3-retries\|4\|true\|true` in `manifest.json` & `runs.log` | 6, 1 if changed (0 if not) |
| Persistent sharing/read I/O failure across all 4 attempts (`observedChange=false`) | Skipped as `read-error-after-3-retries`; **excluded from `fallbackEligiblePaths`/`fallbackEligibleNotes` (`W6`/`P2`/`V7` never pull an old copy)** | `skipped` entry `<path>\|read-error-after-3-retries\|4\|false\|<presentAtEnd>`; if `S` has `0` Notes (or required file), added to `unrestorableRequired` & drill exits `9` (`F55b`) | 6, 1 if changed (0 if not) |
| File observed changing during `C1`–`C6` then absent from `C7`'s final name listing (`presentAtEnd=false`) | Reclassified at `C7` as `vanished-at-final-listing`; **absent at `W5` and excluded from `fallbackEligibleNotes` (no old copy ever obtained)** | `<path>\|vanished-at-final-listing\|4\|true\|false` (`(3,0)` if required/last Note; `(6,1)` & drill `exit 9` if paired with unbacked changing Note, `F55c`) | 3,0 or 6,1 |
| Required file (or sole Note in `fallbackEligibleNotes`, `observedChange=true && presentAtEnd=true`) skipped, prior `V1–V6`-valid copy exists at the **exact same relative path**, and `P2` keeps it in `R_keep` | Skipped in this version; `W9` composite drill verifies same-path fallback copy; `R_keep` retains it | `skipped` entry + `fallbackEligibleNotes`, `unrestorableRequiredCount=0` (`F40`, `F55d`) | 6, 1 if changed (0 if not) |
| Required file (or sole Note in `fallbackEligibleNotes`) skipped, and `P2` would delete its last same-path restorable copy in `E` | `W10` publishes current snapshot (if changed), `P2` aborts all pruning (`pruned=0`) to keep the last same-path copy | `pruneBlockedLastCopy=1`, `overdue=N`, `skipped` entry (`F49`) | 9, 1 if `W10` published (0 if unchanged) |
| Required file skipped with zero qualifying copies, **or** `S` has `0` Notes while `fallbackEligibleNotes` has no prior same-path copy (incl. removed, `read-error-after-3-retries`, or `vanished-at-final-listing` notes in `versions\`) | Per-file skip preserved; ineligible/removed notes disqualified; `W10` commits partial snapshot; standalone & composite `Restore-Drill.ps1` exit `9` | `unrestorableRequiredCount=N`, `unrestorableRequired=<exact paths>` (`F50`, `F55a–c`) | 6, 1 |
| **Combined `F50 + F52`: first-backup required skip commits at `W10`, then `P3` `runs.log` write fails** | **`versions\<stamp>\` stays published; 3-axis `(runId, trigger)` check reports `published=1, logMissing=1, snapshotValid=1, restoreComplete=0` + `manifest.unrestorableRequired`; standalone/AllV drill exits `9`** | **stdout (`runId`, `published=1`, `logWritten=0`, `unrestorableRequiredCount=1`); `manifest.json` (`F54`)** | **1, 1** |
| **Unapproved source-nameable note path at `R2` (`Test-ApprovedPathList`)** | **Report integer count `unapprovedPathCount` only and stop in Phase R before writing that name anywhere (`0` backup-root I/O)** | **counts-only stdout (`unapprovedPathCount`, `logWritten=0`); `0` occurrences of name in backup dir, `manifest.json`, `runs.log`, `claims.log`, stdout (`F53b`)** | **2, 0** |
| **Missing `approved-content-basis.json`, or whole-file `(path, sha256)` mismatch on `.md` or `team-memory.json` (incl. harmless JSON property-name change, `R2`, `W4 C3c`, `W7`, `W8`)** | **Stop before any target buffer write (`bufferWrites=0`); Phase R `R2` performs `0` backup-root reads/writes** | **`unadmittedFreeText` in stdout (at `R2`) or `runs.log` (at `W4 C3c`/`W7`/`W8`) (`F53c–e`)** | **2, 0** |
| File changed mid-copy across reviewed revisions, stable on retry 1–3 | Accepted on that attempt | `attempts` total | 0 (or 6 for another gap), 1 if changed |
| Torn read (UTF-8 decode fails at `C2`, or JSON parse fails at `C3b` after `C3a` = 0, and source re-read differs) | Treated as a changed file: retry via `C6`, then skip if all 4 attempts fail | as above | as above |
| Malformed-JSON `team-memory.json` containing a secret (stable or changing) | Caught at `C3a` before JSON parse or `C6` retry; fail closed with `0` buffer writes | gate counts in `runs.log` (`F9`) | 2, 0 |
| File vanished during the run (not required; never eligible for Note fallback) | Skipped, no retry | `skipped` entry `<path>\|vanished\|1`, `removedSincePrevious` | 6, 1 if changed |
| Required file vanished (`MEMORY.md`, `team-memory.json`, or last Note vanished leaving `0` present Notes) | Required-set failure | `runs.log` counts (or stdout `logWritten=0` if absent at `R3`) | 3, 0 |
| Every candidate skipped | Nothing to publish; own staging removed | `skipped` entries in `runs.log` | 5, 0 |
| File added after enumeration | Not in this version | `addedDuringRun` | unaffected |
| Folder deeper than `memory/` or `memory/log/`, including `memory/threads/` | Never entered | `excludedDepth.threads` / `.other` | unaffected |
| Content or credential-field gate hit at `R2` (path name) | Fail closed in Phase R; backup root `0` reads/`0` writes | stdout (`runId`, `logWritten=0`), task `LastTaskResult` (`F21`, `F51`) | 2, 0 |
| Content or credential-field gate hit at `W4 C3a`/`C3b`, `W7` or `W8` | Fail closed (`bufferWrites=0` at `C3a`/`C3b`/`W7`); own staging removed; versions untouched | gate counts in `runs.log` (`F9`) | 2, 0 |
| Content hit, unadmitted/modified free text, or missing same-path required file inside a restore (`§9 V1`–`V7`, `Phase W`) | Fail closed; `0` target entries in Phase V | drill counts (`F14`–`F18`, `F27`, `F40`, `F50`, `F53e`, `F54`, `F55`) | 9; 0 before commit |
| Stable decode error or invalid basis structure | Fail; own staging removed (or pre-root if in Phase R) | counts | 8, 0 |
| `W10` rename fails | Nothing replaced; own staging removed | counts in `runs.log` | 1, 0 |
| `P1` `claims.log` append or `P2` deletion fails after `W10` | Published version stays in `versions\`; `P3` writes `runs.log` | `runs.log` (`published=1`, `F46b/d`) | 1, 1 |
| `P3` `runs.log` write fails after complete `W10` | Published version stays in `versions\`; 3-axis `(runId, trigger)` check confirms `published=1, snapshotValid=1, restoreComplete=1` | stdout `logWritten=0`; daily check flags `logMissing=1` (`F52`) | 1, 1 |

- **F12 conflict with r2 resolved.** r2's F12 expected a whole-set restart. r4–r7 has no whole-set restart, so F12 publishes without the added file and counts it as `addedDuringRun`.
- **Default reader (`signoff-r4-role1.md` item 4; `signoff-r5-role1.md` items 3 & 4; `signoff-r6-role1.md` fix `(c)`).** He checks `Get-ScheduledTaskInfo` (`LastRunTime`, `LastTaskResult`), `runs.log`, and `versions\` at the first project check of each day — **matching runs strictly by process-generated `(runId, trigger)` (never using a caller-reusable `correlationId`, never using `(trigger, time window, exit code)` heuristics, never crediting a `trigger == 'manual'` record to `scheduled`, and never claiming an older or concurrent same-type `runs.log` line or version for another run)**:
  - He reports any of these to Ryan (OQ4):
    - a non-zero `exit` in `runs.log`, a non-zero `LastTaskResult`, `unapprovedPathCount` > 0, or `unadmittedFreeText` > 0 (new/edited memory path or whole-file bytes awaiting review into `approved-content-basis.json.files`);
    - **`logMissing=1` and `ownership=undetermined`** whenever a task instance and `runId` cannot be bound independently (including `Get-ScheduledTaskInfo` checks where Task Scheduler does not capture the child process's stdout `runId`; or `logMissing=1, ownership=verified` only when a direct invocation's own stdout-captured `runId` is absent from `runs.log` and checked against `versions\<stamp>\manifest.json` across the §4.2 three-axis check, reporting `published`, `snapshotValid`, `restoreComplete`, and any `unrestorableRequired` separately);
    - any `skipped` entry, **`unrestorableRequiredCount` > 0** ("required path not yet restorable"), or **`pruneBlockedLastCopy=1`**;
    - `excludedDepth` different from the previous run;
    - `overdue` > 0 or `foreign*` > 0;
    - a broken publication/reconciliation rule (§4.2) or `snapshotValid=0`;
    - no fully verified (`exit=0`, `logMissing=0`, `snapshotValid=1`, `restoreComplete=1`, `unrestorableRequiredCount=0`) run in the last 26 h (one daily run plus 2 h).
  - The same file appearing in `skipped` on 2 runs in a row is reported as a stuck file.

## 14. Enablement and verification boundary

- The setup round starts only after Role 1 and Role 2 both say `APPROVED` on this file's SHA-256 in the same round, and He and the user have cleared it (including Ryan's confirmation of He's `(e)` scope reading in §20). Nothing is registered as a live scheduled job before that (He decision 5).
- **Setup order:**
  1. Write `WS3-Gates.ps1`, `Backup-BotMemory.ps1`, `Restore-Drill.ps1` and the reviewed `approved-content-basis.json` in `artifacts\ws3-bot-memory-2026-12-02\backup\`, then review and hash-pin them.
  2. Run all §10 synthetic fixtures (`F1`–`F55`, including `F39` verbatim `& "$env:SystemRoot\..."` manual invocation on changed synthetic input) in an isolated temp harness before creating `D:\omb-memory-backup\`.
  3. Install the hash-pinned copies of the three `.ps1` scripts into `D:\omb-memory-backup\bin\` (keeping `approved-content-basis.json` at its reviewed path outside `D:\omb-memory-backup\`).
  4. Register `OpenMausBot-MemoryBackup` disabled (`-Trigger scheduled` in the task action).
  5. Take the `-DryRun -NamesOnly` (`F20`) and `-DryRun` (`F22`) counts (verifying `0` backup-root I/O and reviewing all live candidate files into `approved-content-basis.json`).
  6. Run the first live backup via the verbatim §7 manual command (`& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger manual`), then run the standalone §9 drill (`Restore-Drill.ps1 -Version <firstVersion>`, which must exit `0` with `unadmittedFreeText=0` and `missingRequired=0`).
  7. Enable the scheduled task and verify read-back (`F39`).

**Results carried from earlier rounds plus r7 in-memory checks** (synthetic/harmless inputs only; zero live memory files opened, zero files created outside `artifacts\ws3-bot-memory-2026-12-02\backup\converged\`):

| Check | Result | Source |
|---|---|---|
| `$allowedFile` (13 cases: 5 accept, 8 reject), `$allowedDir` (7 cases: 4 accept, 3 reject), He's OQ5 samples (9/9), `$deny` exclusions | all pass as expected | draft A + re-verified |
| `2026-12-03T20:00:00Z` converted with Windows `SE Asia Standard Time` | `2026-12-04 03:00` Jakarta | draft A |
| **§7 manual command & embedded PowerShell blocks parsed with Windows PowerShell 5.1 `[System.Management.Automation.Language.Parser]::ParseInput`** | **`0` parse errors (`errors=0`, `Ampersand`, `-Trigger manual`)** | **r6 + re-verified on r7** |
| **r7 Fix `(a)` + `(b)` in-memory check (`Test-ApprovedPathList` & whole-file `Test-FreeTextAdmission`, `F53a–f`):** whole-file reviewed `.md` & `team-memory.json` (`writes=1`); unvetted harmless note name stopped at `R2` (`backupWrites=0`, `0` name occurrences in backup dir, manifest, log, claims, stdout); `team-memory.json` changing **only a harmless property name** (`backupWrites=0` at `C3c`, `restoreTargetWrites=0` at `V6`); 1-byte modified / moved `.md` / missing basis (`writes=0`) | **`writes=1` for reviewed; `0` backup & restore writes and `0` unvetted-name leaks across all negative cases** | **r7 round (`signoff-r6-role1.md` fixes `(a)` & `(b)`)** |
| `K1`–`K7` and `S1`–`S5` extracted from this file: 12/12 per-class positives, 10/10 `K7` structured & labelled short/symbol positives, 8/8 `F48` harmless-placeholder & `max_tokens` controls (`0` hits), 10/10 `F10` pinned prose lines (`0` hits) | `12/12`, `10/10`, `0/8`, `0/10` | r5–r6 + re-verified on r7 |
| **r7 Fix `(c)` + `(d)` in-memory simulation (`F51a–c`, `F52a–c`, `F54`, `F55a–d`):** two same-type calls reusing `-CorrelationId` with 2nd missing log (`0` old records claimed, Phase R `0` backup-root I/O); unbound `(taskInstance, runId)` retains `logMissing=1, ownership=undetermined`; `F55` persistent read failure (`drill=9, fallbackSupplied=0`), vanished at `C7` final listing (`drill=9, fallbackSupplied=0`), and still-present observed same-path change (`drill=0, fallbackSupplied=1`) | **`0` misattributions; `logMissing=1, ownership=undetermined` when unbound; `F55` negatives `0` old copies, positive `fallbackSupplied=1`** | **r7 round (`signoff-r6-role1.md` fixes `(c)` & `(d)`)** |
| **Self secret scan of `design-r7.md` across all 12 `$gate` classes (`K1`–`K7`, `S1`–`S5`), old-schedule search, and external-trial-name search** | **`0` hits on all checks** | **r7 round** |
| 32-day daily schedule evaluation against §8 (`0..31` d at `now = T`) and 5-stamp `F29` check | `8` (`0..7` d) + `23` (`8..30` d) = `31` versions kept; `F29` deletions `0,0,1,0,1` | draft B + r5 |
| **Host non-installation & baseline hash check** (`Test-Path D:\omb-memory-backup`, `*MemoryBackup*` scheduled tasks, and SHA-256 of `decisions-ryan-2026-12-02-r3.md`, `design-r5.md`, `signoff-r5-role*.md`, `design-r6.md`, `signoff-r6-role*.md`) | **`False`, `0` tasks, and all 7 prior hashes unchanged** | **r7 round** |

**Not verified** (no script implementation exists yet; all belong to the setup round):
- end-to-end execution of `F1`–`F55` against the setup-round `.ps1` scripts;
- `Test-DirSet`, `Test-PublishSet`, `Test-JsonCredentialFields`, `Test-ApprovedPathList`, `Test-FreeTextAdmission`, `Test-ManifestSafeSources`, per-file retry timing, and `GetFileInformationByHandle` P/Invoke in the live script implementation;
- reparse-point and alternate-stream checks in reclaim, drill and uninstall;
- `F20`'s live `deniedInScope`, `offAllowlist`, `unapprovedPathCount` and `excludedDepth` counts, and initial review of live memory files into `approved-content-basis.json`;
- ACLs, BitLocker and disk checks, and live Windows Task Scheduler registration/read-back (`F39`).

This round created only `converged\design-r7.md`, `converged\changelog-r7.md`, and the Round 7 sign-off files under `converged\`, left `design-r6.md`, `signoff-r6-role1.md`, `signoff-r6-role2.md`, `design-r5.md`, and `decisions-ryan-2026-12-02-r3.md` byte-identical, created nothing at `D:\omb-memory-backup`, registered `0` tasks, and opened `0` live memory, `.env`, or credential files.

## Open questions (default applies until answered)

- **OQ1** Off-machine option (§12). Default: none, local only.
- **OQ2** Restore administrator identity (§6). Default: the run account only.
- **OQ3** Execution policy `Restricted` or `AllSigned` (§7). Default: stop at setup and report.
- **OQ4** Who reads failures (§13). Default: He's daily first check.
- **OQ5** Answered by He's scope ruling (§1, §17).

---

## 15. Earlier closures

Role 1's round 3 items `r1-1` to `r1-8` (review `1C3BF8E0…8069`) stay closed as in r2 §15, r4 §15 and r5 §15, with r6 tightening `r1-3` (free-text reviewed basis `S-ReviewedText`), `r1-5`/`r1-6` (same-path Note fallback restriction and 3-axis publish/restore separation), and `r1-8` (`runId` + `trigger` attribution). Earlier closures (`R1-1`…`R1-6`, `R2-1`…`R2-7`, `C1`–`C18`, `S1`–`S5`) carry over except where superseded by r2, r4, r5 (§18) or r6 (§19).

## 16. Closure tables from r4

### 16.1 He's fixes 1–5 on r2 (from draft A, updated for r6)

| Fix | Closed in r6 | Mechanical acceptance |
|---|---|---|
| 1 Daily 03:00 Jakarta plus manual | §7 trigger, verbatim `& "..."` `-Trigger manual` command, read-back; §8 `31`-version worst case; §13 26 h rule | `Parser::ParseInput` on §7 command = `0` errors; `0` hits for old schedule strings; `F19`, `F39`. |
| 2 Re-read and hash the source after staging; per-file retry 3; skip only that file; batch continues | §4 `W4 C1–C7`; failure-before-commit; §5 backup-side present rule; §8/§9 same-path fallback & `unrestorableRequired` | `C5` follows `C4` after `C2`/`C3a`–`C3c`. Setup: `F11`, `F37`, `F40`, `F41`, `F42`, `F49`, `F50`, `F55`. |
| 3 Log every skipped file by relative path and reason; failure-matrix row; F12 | §13 `runs.log` `runId`, `skipped` & `unrestorableRequired`, failure matrix rows, F12 note; §6 manifest (`schema=4`); §9 `V3`, `V7` | Setup: `F11`, `F12`, `F49`, `F50`, `F54`, `F55`. |
| 4 Narrow allow-list | §1 table; §2 `$allowedFile`, `$allowedDir`, excluded-depth rule; §6 `excludedDepth` | §14 13/13, 7/7, 9/9 checks. Setup: `F38`, `F20`. |
| 5 Trace table | §17, §18 and §19 | §17 traces decisions 1–5, OQ5 and `RI-1`…`RI-6`; §18 preserves r5 closures; §19 traces `signoff-r5-role1.md` items 1–5. |

### 16.2 Role 1's six items on r2 (from draft B; labelled RI-1 to RI-6)

| Item | Closed in r6 | Mechanical acceptance |
|---|---|---|
| RI-1 Read-only path before any modifying step | §4 phases R/W/P; `R0`–`R4` before `W1` (`approved-content-basis.json` outside `D:\omb-memory-backup\`, keeping `0` backup-root reads/writes in Phase R); §4.1 modes table | Setup: `F43`, `F20`, `F22`, `F21`, `F51`, `F53d`. |
| RI-2 Directory set includes structural parents, one rule in every place | §1 rule DS and `Test-DirSet` (a)–(d); §4 `R1`, `W3`, `W8`, `W9`; §6 `dirs`; §9 `V3`, `V4`, `Phase W` | Setup: `F25` (21 and 22), `F44`. |
| RI-3 Final manifest fixed before it is scanned | §4 `W6` → `W7` (finalise `schema=4` from `S-Meta` once, `Test-ManifestSafeSources` + `$gate` + `Test-JsonCredentialFields` on `M`, write `M`); §6 fields; §8 refresh path | Setup: `F30`, `F45`, `F50`, `F54`. |
| RI-4 Commit at the rename; failures before and after it | §4 `W10` commit point, failure-before-commit, Phase P (`P1`–`P3`), `(runId, trigger)` 3-axis reconciliation; §3; §13 | Setup: `F46`, `F51`, `F52`, `F54`; `F27` and `F14`–`F18` give `9`. |
| RI-5 Uninstall reuses ownership and keeps unknown items | §4.3 `Test-Owned` (single definition); §11 steps 4–9 | Setup: `F47`. |
| RI-6 F29 recomputation | §10 `F29` (pinned T and five created stamps, deletions `0,0,1,0,1`, plus `31`-version daily check) | In-memory verification (§14). Setup: `F29`. |

## 17. Trace: He's decisions 1–5, the OQ5 ruling and Role 1's six items → sections

| Source | Rule | Section(s) | Conflict in the merge and resolution | Mechanical check |
|---|---|---|---|---|
| He decision 1 Schedule | Once a day at 03:00 Jakarta, plus a manual on-demand run; not several runs a day | §7; §8 worst case; §13 26 h rule | r6 adds `&` before the quoted path in §7 so PS 5.1 parses with `0` errors (§19 row 2) | `Parser::ParseInput` `0` errors; `1` trigger `T20:00:00Z`; `F19`, `F39` |
| He decision 2 Safe read | No locks on live files, never write them; stage, hash, then re-read the source and compare; retry up to 3 times, then skip and log by name; never fail the whole run for one changing file | §4 `W4 C1–C7`; §5 present rule; §8/§9 same-path fallback & `unrestorableRequired`; §13 | r6 restricts Note fallbacks to same-path `K_notes_active` so removed notes are never resurrected (§19 row 5) and separates `published` from `restoreComplete` (§19 row 4) | `ReadWrite \| Delete` share mode; `F11`, `F37`, `F40`, `F41`, `F42`, `F49`, `F50`, `F54`, `F55` |
| He decision 3 Contents | Memory files only; no `config.json`, keys, tokens, `.env` or credential files; fail closed on a secret pattern | §1; §2; §3 (`S-Meta`/`S-Struct`/`S-ReviewedText`, `K1`–`K7`, `S1`–`S5`, `Test-JsonCredentialFields`, `Test-FreeTextAdmission`); §4 `R2`, `W4 C3a–C3c`, `W7`, `W8` | r6 closes unlabelled free-text admission via `approved-content-basis.json` binding exact `(path, sha256)` with `bufferWrites=0` on missing/modified basis (§19 row 1) | §14 checks; `F7`–`F10`, `F21`, `F23`, `F38`, `F48`, `F53` |
| He decision 4 Destination and verification | Local only; verification is a restore into a scratch folder with per-file hash comparison; no external accounts, no off-machine copy | §6 root; §9 `V5`–`V7` and `Phase W` `verifiedHashes`; §4 `W9`; §12 nothing chosen | r6 verifies `Test-FreeTextAdmission` in `V6`/`Phase W` and same-path Note completeness in `V7` (§19 rows 1, 4, 5) | `F11`, `F14`–`F18`, `F25`, `F27`, `F28`, `F40`, `F49`, `F50`, `F53`–`F55` |
| He decision 5 Install | Nothing registered as a live scheduled job until both Builders sign the same revision | Header; §7 enablement order; §14 | none | `D:\omb-memory-backup` absent and `0` `*MemoryBackup*` tasks exist |
| OQ5 Scope (final ruling) | Exactly `team-memory.json` (root only), `workspaces/<id>/MEMORY.md`, `workspaces/<id>/memory/*.md` (top level), `workspaces/<id>/memory/log/*.md`; `memory/threads/`, other subfolders and deeper levels not read, not staged, counted by folder only; a skipped file is never filled into a version's own payload from an older copy | §1; §2; §4 `W4 C6`; §6 `excludedDepth`; §13 | Kept byte-for-byte (`$allowedFile`, `$allowedDir`, rule DS) | 13/13, 7/7, 9/9 path checks; `F20`, `F38`, `F44` |
| RI-1 to RI-6 | Read-only Phase R, rule DS, single manifest finalisation, `W10` commit point, `Test-Owned` uninstall, pinned `F29` | §1, §4, §6, §8, §9, §10, §11, §13 | r6 preserves `0` backup-root I/O in Phase R (`approved-content-basis.json` outside backup root) and adds `(runId, trigger)` 3-axis reconciliation (§19 rows 1, 3, 4) | `F20`–`F22`, `F25`, `F29`, `F30`, `F43`–`F47`, `F51`–`F54` |

## 18. Preserved r5 closures (`signoff-r4-role1.md` items 1–4 and `signoff-r4-role2.md` items 1–3)

All six r5 closures remain in force as tightened by r6 (§19): (1) `K7` + `$credKey` + `$harmlessPlaceholder` + `Test-JsonCredentialFields` (`F9`, `F10`, `F48`), extended in r6 with `Test-FreeTextAdmission` (`F53`); (2) `P2` last-restorable-copy protection + `V7` physical required-set check (`F40`, `F49`, `F50`), tightened in r6 to same-path `K_notes_active` (`F55`) and 3-axis reconciliation (`F54`); (3) unified `-Trigger manual` entry (`F19`, `F39`), fixed in r6 with `&` for PS 5.1 parsing; (4) `finally` `P3` logging + missing-log reconciliation (`F51`, `F52`), tightened in r6 with unique `(runId, trigger)` attribution and `ownership=undetermined`; (5) `C2` -> `C3a` -> `C3b` ordering + `R4` exit `3` (`F3`, `F9`); (6) `8 + 23 = 31` daily retention capacity (`F29`).

## 19. Resolution table: `signoff-r5-role1.md` (items 1–5)

Historical r6 closure record: every item from `converged\signoff-r5-role1.md` (`2FC527CEC100B96A0B1F17C29BA3685ABB44C51F26BC6A0AD18FB982EEF55CE5`) is preserved below (line numbers in this §19 table refer to `design-r6.md` `BBE3A929…3850`; where r7 tightens rows 1, 3, and 5, §20 governs and maps exact `design-r7.md` 1-based line numbers).

| Item (`signoff-r5-role1.md` lines 20–24) | Changed section / lines in `design-r6.md` | How it is verified |
|---|---|---|
| **1 · Free-text admission** (`1. **自由正文准入。** 在 design-r5.md §3、§4 R2/C3/W7 和 §9 明确可写入的安全数据来源。保留自由文本时，准入依据须绑定经审定可备份的确切内容及路径。缺少依据或内容变更时，在写入相关缓冲区前停止。用无害样本验证已审字节可通过、未审正文及修改后的字节均写入 0 次，并保留 F9/F10/F48 的模式检查。`) | §2 (lines 115–118); §3 (lines 152–228); §4.1–§4.2 `R2`, `R4`, `W4 C3a–C3c`, `W7`, `W8` (lines 239–250, lines 270–282, lines 292–337, lines 353–368); §6 (lines 487, lines 499–509); §9 Phase V `V2`/`V6` & Phase W (lines 575–588, lines 610–617); §10 `F9`, `F10`, `F48`, `F53` (lines 651–652, line 686, line 691); §13 (lines 743–795); §14 (lines 823–833) | Defines the 3 safe sources (`S-Meta`, `S-Struct`, `S-ReviewedText`) and `Test-FreeTextAdmission` + `Test-ManifestSafeSources`, binding free text to exact normalised relative path and exact `SHA-256` in `approved-content-basis.json` (`zeroSecretAttested=true`, stored outside `D:\omb-memory-backup\`) and halting with `bufferWrites=0` before `C4`/`W7`/`Phase C` when missing, unreviewed or modified. Verified in this round in PS 5.1 on harmless samples (`writes=1` for reviewed bytes; `writes=0` on unreviewed prose, 1-byte modified prose, moved-path prose, and missing basis) plus `F9` (`12/12` + `10/10`), `F10` (`0/10`), `F48` (`0/8`), and setup fixture `F53`. |
| **2 · Manual entry** (`2. **人工入口。** 在 §7 第 495 行的双引号可执行文件路径前加 PowerShell 调用运算符 &。用 PowerShell 5.1 的 Parser.ParseInput 验证原文修订后为 0 个语法错误。实现阶段的 F39 应逐字调用这条命令，用有变更的合成输入验证 trigger=manual，并保留 F19 共用锁的检查。`) | §7 (lines 513–536, manual command at line 522); §10 `F19`, `F39` (line 657, line 677); §14 (lines 817, line 826) | Adds `& ` before the quoted executable path in §7 (`& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger manual`). Verified in this round with Windows PowerShell 5.1 `[System.Management.Automation.Language.Parser]::ParseInput` returning `0` errors; setup `F39` invokes that command verbatim on changed synthetic input to assert `trigger=manual` across stdout, `manifest.json`, and `runs.log`, keeping `F19` shared `run.lock` overlap (`exit 4`). |
| **3 · Run attribution when log is missing** (`3. **缺日志时的运行归属。** 在 §4 第 248、391–400 行及 §13 第 729–735、767–770 行给日志、清单、进程结果使用可核对的唯一运行标识，并核对触发类型。无法证明归属时保留 logMissing=1 和归属未定。扩展 F51/F52，覆盖计划任务失败后人工成功、人工与计划任务在同一秒启动两例；人工记录或版本均不得归入失败的计划任务，Phase R 仍对备份根目录零读写。`) | §4–§4.2 `R0`, `P3`, Axis 1 attribution (lines 230–263, lines 405–421); §6 (line 500); §9 `V3` (line 581); §10 `F43`, `F51`, `F52` (line 681, lines 689–690); §13 (lines 756–768, lines 798–807); §14 (line 829) | Mints/pre-binds one unique `runId` (`r-<stamp>-<trigger>-<hex16>`) and `trigger` across stdout, `manifest.json`, and `runs.log`; disqualifies any cross-trigger record/version immediately; keeps `logMissing=1` and `ownership=undetermined` whenever ownership cannot be proven; keeps `approved-content-basis.json` outside `D:\omb-memory-backup\` so Phase R has `0` reads/`0` writes on the backup root. Verified by PS 5.1 simulation (§14) and extended `F51`/`F52` covering (a) scheduled failure then manual success and (b) same-second start (`0` manual logs/versions attributed to failed scheduled task). |
| **4 · Publish and restore integrity** (`4. **新增 · 发布与恢复完整性。** §4 第 354–362 行允许 W10 发布显式缺项的 F50 版本，第 398–400 行却要求版本通过 Phase V 才确认发布，而 §9 第 570 行规定该版本独立验证必败。将对账改为分别核对本次提交身份、版本目录与清单，以及本次恢复完整性。组合 F50 和 F52，预期同一次运行报告 published=1、logMissing=1 和缺项，独立演练仍返回 9。`) | §4.2 `W9`–`W10`, Axis 1–Axis 3 reconciliation (lines 369–380, lines 409–428); §9 intro & `V7` (lines 565–573, lines 589–602); §10 `F50`, `F52`, `F54` (line 688, line 690, line 692); §13 (lines 741, lines 761, line 776, lines 798–807); §14 (line 829) | Splits reconciliation into Axis 1 commit identity (`published` via `(runId, trigger)` + `versions\<stamp>\manifest.json`), Axis 2 version folder & manifest integrity (`snapshotValid` via `§9 V1–V6` + `Test-DirSet` + `manifest.files` walk parity), and Axis 3 restore completeness (`restoreComplete` via `§9 V7`). Verified by PS 5.1 simulation (§14) and combined `F50 + F52` fixture `F54`: single run reports `published=1`, `logMissing=1`, `snapshotValid=1`, `restoreComplete=0` and `manifest.unrestorableRequired`, while standalone/AllV `Restore-Drill.ps1` still exits `9`. |
| **5 · Fallback notes restricted to same skipped path** (`5. **新增 · 回退笔记必须对应本次跳过的路径。** §4 第 324 行及 §9 第 569–577 行允许用旧版任意一条笔记满足 <notes-any>，而 §5 第 451–454 行要求不带回已移除笔记。将 W6、P2 和 V7 的笔记候选限制为本次 skipped 中仍在源端、因持续变化而跳过的同一相对路径。用两条不同路径验证：旧笔记已移除，新笔记本轮持续变化且从无副本，应记录缺项、演练返回 9；只有找到新笔记同路径的合格旧副本才可补齐。`) | §4.2 `W6`, `W9`, `P2` (lines 342–352, lines 369–376, lines 395–404); §5 (lines 465, lines 479–482); §6 (line 508); §8 (lines 540, lines 552–556); §9 `V7`, Phase C/W & Manual restore (lines 589–628); §10 `F55` (line 693); §13 (lines 773–775, line 788); §14 (line 829) | Restricts `W6`, `P2`, `V7`, and `Phase C` Note fallback candidates strictly to an older `V1–V6`-valid copy at the **exact same normalised relative path** `p_note ∈ K_notes_active` (`skipped` with `reason == 'changing-after-3-retries'`, still present at source), disqualifying removed (`§5`) and `vanished` notes. Verified by PS 5.1 simulation (§14) and two-path fixture `F55`: removed `old-note.md` + new constantly-changing `new-note.md` (`0` prior copies) records `new-note.md` in `unrestorableRequired` and drill exits `9`; only a prior `V1–V6`-valid copy at the exact `new-note.md` path passes (`exit 0`, `0` removed notes restored). |

Where this design is stricter than a decision, the stricter rule stands, as He allowed. Any unreviewed/modified free text, any content/credential-field hit, or any stable invalid-UTF-8 file stops the run before writing (`exit 2` or `8`, `bufferWrites=0`). Decision 2's "never fail the whole run" covers reviewed files that keep changing across reads, and Ryan's zero-secret guardrail + He decision 3 require failing closed.

## 20. Change log and r7 line mapping: `signoff-r6-role1.md` fixes `(a)`–`(d)` and He's `(e)` ruling

### 20.1 Summary of changes from `design-r6.md` (`BBE3A92975039E48DCD0DDF4CCCCD6A52182B52462EE58A0DDBD795A08D23850`)
- **Fix `(a)` — Shared JSON whole-file admission (`signoff-r6-role1.md` line 27):** deletes `S-Struct` (`$safeStructScalar`) and `jsonStrings` leaf-only approval so `team-memory.json` enters the backup and restore target **only** when `approved-content-basis.json.files` attests whole-file exact path `'team-memory.json'` + exact raw-byte `SHA-256(B)` (`zeroSecretAttested === true`); extends `F53` with a `team-memory.json` sample changing only a harmless property name (`backupWrites = 0`, `restoreTargetWrites = 0`).
- **Fix `(b)` — Source-nameable note filenames (`signoff-r6-role1.md` line 28):** adds `Test-ApprovedPathList` at `R2` in Phase R checking every source-nameable note path in `C` (`workspaces/<id>/memory/*.md` and `workspaces/<id>/memory/log/*.md`, alongside all candidate paths in `C`) against `approved-content-basis.json.files`; an unlisted path is reported as an integer count only (`unapprovedPathCount`) and stops at `R2` (`exit 2`, `0` backup-root I/O) before writing that name anywhere; extends `F53` with an unvetted harmless note name asserting backup dir, `manifest.json`, `runs.log`, `claims.log`, and stdout contain `0` occurrences of that name.
- **Fix `(c)` — Per-process `runId` and strict run attribution (`signoff-r6-role1.md` line 29):** every process start at `R0` generates its own `runId`; removes `-RunId`; restricts optional `-CorrelationId` to a non-attribution tag that never serves as `runId`; removes the r6 line 420 time-window/exit-code attribution branch so whenever task instance and `runId` cannot be bound independently, reconciliation retains `logMissing=1, ownership=undetermined`; extends `F51` and `F52` with two same-type calls reusing `-CorrelationId` where the second misses its log (old record not claimed; Phase R keeps `0` reads/writes on the backup root).
- **Fix `(d)` — Fallback notes: read failure vs. observed change + `C7` final listing (`signoff-r6-role1.md` line 30):** separates persistent read failure (`read-error-after-3-retries`, `observedChange=false`) from observed content change (`observedChange=true`), uses `C7`'s final name listing (`C_final`) to confirm `presentAtEnd=true` (reclassifying vanished items as `vanished-at-final-listing`), and persists `fallbackEligiblePaths` / `fallbackEligibleNotes` so `W6`, `P2`, and `§9 V7` share the exact same result; extends `F55` for persistent read failure (no old copy), vanished at final listing (no old copy), and still present + actually changed same-path (filled).
- **He's Owner ruling on Role 1's fix `(e)` — Supervisor scope (`signoff-r6-role1.md` line 31): NOT adopted in `design-r7.md`.**
  - **Ruling:** keep `design-r6.md`'s §1 workspace scope intact — all **10 pinned project workspaces** (`He`, `Role 1`, `Role 2`, and the 7 department bots) plus root `team-memory.json` (admitted whole-file under fix `(a)`).
  - **Verbatim basis in `decisions-ryan-2026-12-02-r3.md` (`9FB917745230CDB3D1775D516FCCDB931EF20E1583C9FDEFFDB18A9F34C07D61`):**
    - Line 8 (`D1 scope`): `"Scope of 'the supervisor's memory': Include He and all chiefs (not He alone — covering all three chiefs: He, Role 1, and Role 2)."` — scopes the step 1.0 existing-memory test (`joint/plan.md` lines 25, 49, 165).
    - Line 9 (`D3`): `"Bot memory backup: Set up a backup for bot memory."` — sets the bot-memory backup scope with no supervisor-only limit.
  - **Pre-setup hold & governance:** He is asking Ryan to confirm this reading before any setup (§14) begins; setup remains gated on same-SHA dual `APPROVED` sign-off plus He and Ryan's release, and if Ryan narrows the backup scope to the 3 supervisors, that narrowing will be authored as a separate later revision before any installation or backup run.

### 20.2 Exact `design-r7.md` 1-based line mapping for fixes `(a)`–`(d)` and ruling `(e)`

| Item (`signoff-r6-role1.md` lines 27–31) | Target r6 lines | Exact 1-based lines in `design-r7.md` | Normative change & fixture verification |
|---|---|---|---|
| **Fix `(a)` · Shared JSON whole-file admission** | `157–169`, `314–319`, `588` (plus `F53` at `691`) | Header: 37; §1: 55; §2: 119–122; §3: 159–167, 169–175, 220; §4.2 `R2`: 274–279, `W4 C3c`: 319–322; §9 `Phase V` / `V6`: 586, 599; §10 `F53`: 702; §13: 794; §14: 842 | Removes `S-Struct` and `jsonStrings`; approves `team-memory.json` solely by whole-file exact path + raw-byte `SHA-256` in `approved-content-basis.json.files`; `F53(c)` verifies changing only a harmless JSON property name yields `0` backup writes and `0` restore-target writes. |
| **Fix `(b)` · Source-nameable note filenames** | `122`, `156`, `166`, `270–274`, `506–508`, `766–768` (plus `F53` at `691`) | Header: 38; §2: 126–136; §3: 161, 170; §4.1: 247–251; §4.2 `R2`: 274–279; §6: 516–519; §9 `V3`: 591–596; §10 `F53`: 702; §13: 777–779, 793; §14: 842 | `R2` checks every source-nameable note path in `C` against `approved-content-basis.json.files` (`Test-ApprovedPathList`), reports `unapprovedPathCount` only, and stops at `R2` before writing that name; `F53(b)` asserts backup dir, `manifest.json`, `runs.log`, `claims.log`, and stdout contain no such name. |
| **Fix `(c)` · Run attribution & per-process `runId`** | `259–262`, `413–421`, `798–801` (plus `F51`/`F52` at `689–690`) | Header: 39; §4.2 `R0`: 260–267, `Axis 1`: 419–431; §6: 508–509; §9 `V3`: 591–596; §10 `F51`–`F52`: 700–701, `F54`: 703; §13: 757, 771–773, 812–815; §14: 844 | Each process start at `R0` mints its own `runId`; `-RunId` removed; reusable `-CorrelationId` never serves as `runId`; unbound `(taskInstance, runId)` retains `logMissing=1, ownership=undetermined`; `F51(c)` & `F52(c)` prove old record is not claimed on correlation reuse while Phase R keeps `0` backup-root reads/writes. |
| **Fix `(d)` · Fallback notes: read failure vs. observed change + `C7` final listing** | `297–298`, `323–335`, `342–349`, `598–600` (plus `F55` at `693`) | Header: 40; §4.2 `C1`–`C2`: 302–308, `C5`–`C7`: 324–347, `W5`–`W6`: 348–359, `W7`: 363–367; §5: 475, 492; §6: 516–519; §9 `V3`: 591–596, `V7`: 600–611; §10 `F55`: 704; §13: 786–791; §14: 844 | Distinguishes `read-error-after-3-retries` (`observedChange=false`) from observed change, uses `C7`'s `C_final` to confirm `presentAtEnd=true` (`vanished-at-final-listing` when absent), and shares `fallbackEligibleNotes` across `W6`, `P2`, and `V7`; `F55(a)–(d)` verifies persistent read failure -> no old copy, vanished at final listing -> no old copy, and still-present observed same-path change -> filled. |
| **Ruling `(e)` · Supervisor scope (He ruling: NOT adopted in r7)** | `44–75`, `77–91`, `469–472`, `592–595`, `615` | Header: 41; §1 scope & 10 pinned `$ids`: 48–79, 81–96; §5 required set: 479–482; §9 `V7` / `Phase W`: 603–606, 626; §14 pre-setup gate: 825; §20 ruling & verbatim basis: 932–937 | Keeps r6's 10 pinned project workspaces + whole-file root `team-memory.json` per Ryan's verbatim `D1` (line 8) and `D3` (line 9) in `decisions-ryan-2026-12-02-r3.md`; He is confirming this reading with Ryan before any §14 setup. |