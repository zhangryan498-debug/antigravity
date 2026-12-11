# WS3 · Bot memory backup · Design r12 (frozen draft for Track A review)

Role 1 prepared r12 for He on 2026-12-04, Jakarta time. The frozen input is `design-r11.md`, SHA-256 `9F4FEF0FD63DD1FA5272C1078F8CFE74702413F9DE422086EE56692550C7876F`. Section 13 resolves the fallback eligibility and required-set finding from `signoff-r11-role1.md` (SHA-256 `7ED46F002EC18BC6A2977C0BEEB17AD408956B977C9A7970FDD6F215BB536065`). Sections 15–17 retain the earlier findings and acceptance cases.

The backup stays local. Ryan's WS3 round-3 decisions, He's decisions 1–5 and the OQ5 exclusions govern §§1–14. The design covers ten pinned workspaces and root team memory. He must obtain Ryan's confirmation of that scope. Setup requires both Builders to approve the same r12 hash in one round and clearance from He and Ryan.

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
- **`Test-DirSet`** (one function, in `D:\omb-memory-backup-bin\WS3-Gates.ps1`) passes only if all of the following hold:
  - (a) the physically walked directory set equals `D` exactly (ordinal comparison, after `\` is normalised to `/`);
  - (b) the 21 required entries are in `D`;
  - (c) every entry matches `$allowedDir` and does not hit `$deny`;
  - (d) every entry's parent is in `D`, or the entry is top-level.
- An entry that is walked but is not in `D` fails the check and is counted as `unlisted`. Examples: `workspaces/<unlisted id>`, `workspaces/<id>/other`, `workspaces/<id>/memory/threads`, a stray top-level folder. An entry that is in `D` but is not walked also fails.
- Examples (F25): with no `memory/log` folder anywhere, |`D`| = 21. With one `memory/log` folder, |`D`| = 22.

**Pinned workspace IDs** (covers **He** `1c521d70-…`, **Role 1** `b052091b-…`, **Role 2** `c4ad8ac4-…`, and the 7 department bots; retained per He's r7 ruling on `(e)` from `decisions-ryan-2026-12-02-r3.md` lines 8–9 `D1` & `D3` pending Ryan's pre-setup confirmation — see §14; changed only by a reviewed edit of this design):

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
- The historical count does not establish how many of those 31 notes pass the current depth rule. The authorized live NamesOnly inventory reports the current `excludedDepth` counts at §14 step 5. F20 uses synthetic names only.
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
- `$ids`, `$allowedFile`, `$allowedDir`, `$deny`, `$credKey`, `$harmlessPlaceholder`, `$runIdPattern`, `$correlationIdPattern`, the §3 `$gate` class table, `Test-ContentGate`, `Test-JsonCredentialFields`, `Test-ApprovedPathList`, `Test-FreeTextAdmission`, `Test-ManifestSafeSources`, `Test-DirSet` and `Test-Owned` (§4.3) are defined once, in `D:\omb-memory-backup-bin\WS3-Gates.ps1`.
- Load the two entry points from `D:\omb-memory-backup-bin\`. Each dot-sources the fixed `WS3-Gates.ps1` in that same sibling directory using its absolute path. §7 pins all three files. Startup uses an outside-data-root working directory, the system PowerShell executable with `-NoProfile`, and absolute paths for reviewed inputs. No startup path lookup, fallback search or diagnostic probes the data root.
- Neither of the other two scripts contains its own `$deny =` assignment.

```powershell
$bot = '(?:' + ($ids -join '|') + ')'
$allowedFile = '^(?:team-memory\.json|workspaces/' + $bot + '/(?:MEMORY\.md|memory/(?:log/)?[^/]+\.md))\z'
$allowedDir  = '^(?:workspaces|workspaces/' + $bot + '(?:/memory(?:/log)?)?)\z'
$deny = '(?i)(?:^|/)(?:\.|checkpoints(?:/|$)|skills(?:/|$)|providers(?:/|$)|hook-tokens(?:/|$)|memory-journal(?:/|$)|config\.json|bots\.json|sessions\.json|SOUL\.md|id_(?:rsa|dsa|ecdsa|ed25519))|credential|token|secret|passw(?:or)?d|passwd|passphrase|(?:api|private|access)[-_ ]?key|\.(?:env|pem|key|pfx|p12|kdbx|jks)(?:[./]|$)|\.db|[\\:\x00-\x1f]|[ .](?:/|$)'
```

- **Allow-list and approved-path-list gate on source-nameable note paths (OQ5; `signoff-r6-role1.md` fix `(b)`).** The syntactic note segment `memory/(?:log/)?[^/]+\.md` accepts at `R1` only a single file name directly in `memory/` or directly in `memory/log/`, **and is gated at `§4.2 R2` against the approved path list**:
  - `[^/]+` cannot cross `/`. So the rule rejects `memory/threads/a.md`, `memory/a/b.md`, `memory/log/a/b.md` and `memory/a/log/x.md`.
  - Because `memory/(?:log/)?[^/]+\.md` has a source-nameable filename segment (unlike fixed `team-memory.json` and `workspaces/<id>/MEMORY.md`), passing `$allowedFile`, `¬$deny`, §2, and `$gate` alone never admits a note name: at `§4.2 R2`, `Test-ApprovedPathList` checks every source-nameable note path in `C` (and every candidate path in `C`) against the attested path list in `approved-content-basis.json` (§3 capture-mode path admission, `Ordinal`). Any unlisted path is reported as an integer count only (`unapprovedPathCount`) and stops the run at `R2` (`exit 2`, `0` backup-root I/O) before that name is written anywhere (`F53`).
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
  1. **`S-Meta`** consists of reviewed payload-file names and closed DS directory names admitted under §§1–3, script-generated UTC stamps, a process-generated `runId`, trigger and status enums, claim names, SHA-256 digests, integer counters and fixed boolean fields. `correlationProvided` records only the presence of the optional argument. Caller text, caller-derived strings and free-form messages have no output field. C7 defines the closed skip reasons. `Test-ManifestSafeSources` enforces the closed metadata schema. Summaries emit counts and fixed operational fields only.
  2. **Safe source `S-ReviewedText` (whole-file reviewed payload content bound to exact path and exact raw-byte SHA-256; fix `(a)`):** **every** payload file that enters the backup or restore target — every Markdown file (`workspaces/<id>/MEMORY.md`, `workspaces/<id>/memory/*.md`, `workspaces/<id>/memory/log/*.md`) **and every shared JSON file (`team-memory.json`)** — is admitted **exclusively by whole-file exact normalised relative path + exact raw-byte `SHA-256`** via read-only `artifacts\ws3-bot-memory-2026-12-02\backup\approved-content-basis.json` (outside `D:\omb-memory-backup\` and outside `$r`, so Phase R keeps **0 reads and 0 writes** on `D:\omb-memory-backup\`; `-AdmissionBasis <path>` is permitted only for `-DryRun` or synthetic fixture roots and refused when `$SourceRoot` is live `$r`):
     - **Basis schema 2.** Accept only a regular default-stream file, structurally safe through its ancestors, strict UTF-8 JSON without NUL, passing the twelve content classes and recursive credential checks. Top level has exactly `schema: 2` and a nonempty `files` array. Each row has exactly `path`, `captureSha256` and a nonempty `revisions` array. Each row names a payload file matching `$allowedFile`, passing `$deny` exclusion, §2 structural rules and the content gate, use canonical separators and are unique under OrdinalIgnoreCase. Lookups use Ordinal. Each revision has exactly `sha256`, `reviewedBy`, `reviewedUtc`, `zeroSecretAttested` and `revoked`. Require a nonblank reviewer, valid UTC review time, literal true attestation and a boolean revocation flag. Digests are uppercase 64-hex, unique within the row. Reject duplicate keys, unknown fields, conflicting rows, dangling pointers and leaf-only approvals. A non-null capture pointer must name one unrevoked reviewed revision in that row. Null disables capture for that path. No reviewer text enters output.
     - **Updates and withdrawal.** To approve B after A, append the separately reviewed (path, B) revision and move the capture pointer. A keeps its restore grant until explicitly revoked. To revoke A, retain its record, mark only (path, A) revoked, and clear or replace the pointer in the same reviewed update if it selected A. Reviewing a new basis is a human action outside backup and restore.
     - **One lookup with an explicit purpose.** Use the current reviewed basis outside both roots. A manifest's `admissionBasisSha256` identifies the capture-time document. Never require it to equal today's basis digest. An old basis or the snapshot itself cannot reinstate a revoked grant.
       - `Test-ApprovedPathList` at R2 requires an exact reviewed path with a valid capture pointer. V3 checks the recorded spelling against the retained reviewed path row. Name review grants no payload write.
       - In `files[].path`, `skipped[].path`, `fallbackEligiblePaths[]`, `fallbackEligibleNotes[]` and `unrestorableRequired[]`, the name must match a reviewed file row. Only a physical payload buffer receives a byte-grant check. `dirs[]` is closed structural metadata. Check canonical spelling, uniqueness, DS, `$allowedDir`, `$deny` exclusion and the twelve-class path scan. Directory rows are invalid in `basis.files`. The generated manifest is S-Meta and needs no payload grant.
       - `Test-FreeTextAdmission(path, rawBytes, purpose)` hashes the exact bytes including any BOM. For `capture` (R4, C3c and W8), require equality with the active capture pointer. For `restore` (V6 and restore Phase W, primary or fallback), require an individually attested, unrevoked revision with that exact path and digest. Decode, structure, content and manifest gates also apply. JSON property names and string leaves share the whole-file rule.
     - A failed byte grant blocks writing the affected buffer. A hard Phase R failure exits before W1 with zero backup-root operations including claims and logging. Restore Phase V rejects before any target operation. Failure first detected under the backup lock follows the existing P3 cleanup and logging rules.

**Inputs and strict pre-write ordering (Role 1 r4 item 1; Role 2 r4 item 2; `signoff-r5-role1.md` item 1; `signoff-r6-role1.md` fixes `(a)` & `(b)`).** Each gate runs in memory before opening its corresponding output:
1. **Relative paths, basis availability, and approved-path-list check (`§4 R2`, in Phase R, 0 I/O on `D:\omb-memory-backup\`):** every relative path string in `C` and `D` is scanned with `$gate` (`K1`–`K7`, `S1`–`S5`) (`>0` -> **exit 2**). In every mode (`normal`, `-DryRun`, and `-DryRun -NamesOnly`, which opens `0` source payload files in `$r`), `R2` loads and validates `approved-content-basis.json` from its path outside `D:\omb-memory-backup\` (missing, unattested, or hitting `$gate`/`Test-JsonCredentialFields` -> **exit 2**; decode/schema/structural failure or forbidden `jsonStrings` -> **exit 8**), and runs `Test-ApprovedPathList` on every source-nameable note path (and fixed path) in `C`: if any path in `C` is unlisted in `basis.files`, `R2` reports only the count (`unapprovedPathCount`, `unadmittedFreeText`) and stops immediately with **exit 2** (`0` backup-root reads/writes, `bufferWrites=0`, `0` occurrences of the unlisted name in backup dir, `manifest.json`, `runs.log`, `claims.log`, or stdout).
2. **Raw text.** Decode in C2, then scan all twelve classes in C3a. In normal mode C1–C3c first run for root JSON in R4 before W1. For Markdown they run in W4. A content hit exits 2 before staging the affected bytes.
3. **Parsed JSON.** C3b follows the raw gate. Scan decoded property names, string values and synthesized property/value pairs, then recursively apply `Test-JsonCredentialFields`. For names matching `$credKey`, permit only null, empty string, empty array or object, or a `$harmlessPlaceholder` string. A hit exits 2. Stable malformed JSON exits 3 after the raw gate, per C3b.
4. **Exact byte grant.** C3c uses the capture-purpose lookup in §3. An unreviewed hash exits 2 with `unadmittedFreeText > 0` before C4, without retrying the rejected bytes. F53(c) exercises this in normal R4, where even acquiring `run.lock` fails the zero-write assertion.
5. **Finalised manifest (W7).** `Test-ManifestSafeSources` accepts only schema-5 S-Meta fields. Apply the field-specific file-name and DS directory rules above. Scan the exact final bytes `M` with `$gate` and `Test-JsonCredentialFields` before opening `manifest.json`. A violation returns exit 2 with zero manifest writes.
6. **Rechecks.** W8 rereads staged bytes and repeats capture admission. V2/V3 validate each primary or fallback manifest, V5/V6 validate its bytes using restore grants, and restore Phase W rechecks restored files under the same restore rules. A Phase V failure exits 9 before any target write.

`-DryRun` runs inputs 1–4 in memory only (`§4 R4`) without opening or reading `D:\omb-memory-backup\`.

- **Where a hit or admission failure leads (aligned with §13).**
  - A `$gate`, `Test-JsonCredentialFields`, `Test-ManifestSafeSources`, or `Test-FreeTextAdmission` failure on the backup side (`R2`, `R4`, `W4 C3a`, `W4 C3b`, `W4 C3c`, `W7` or `W8`) gives **exit 2**.
  - Any such failure inside a restore (`§9 V2, V6` or `Phase W`, whether in `W9`, `P2`, or a standalone/composite drill) gives **exit 9** (`0` target entries created when stopped in Phase V).
  - Before the commit, both mean `published=0` and the `versions\` tree is untouched. No staged file ever holds unreviewed, modified, or pattern-hit bytes (`bufferWrites=0`), because `C3a`, `C3b`, and `C3c` all complete in memory before `C4` opens any staging file.
- **Decoding.** Strict UTF-8 (`UTF8Encoding($false, $true)` after stripping an optional UTF-8 BOM; embedded NUL `\x00` is also rejected as a decode error). Invalid bytes, NUL or an unsupported encoding give **exit 8** (`§13`), unless C2 (in R4 or W4) shows the source changed under a torn read.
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
| `Test-ApprovedPathList` and `Test-FreeTextAdmission` | §3, R2/R4, C3c, W8 and restore V6/Phase W | Enforce exact reviewed names, current capture grants and unrevoked per-hash restore grants. F53 checks the zero-write boundaries. |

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
- **Phase R.** From child process creation through R4, the entry point and shared gate load from the sibling script directory. Every mode reads the reviewed outside-root basis at R2. Source access follows §4.1. Across startup and Phase R, reads and writes on `D:\omb-memory-backup\` itself and all descendants must both equal zero, including opens, metadata probes, enumeration, locks, claims and logs. A Phase R exit emits only its counts-only stdout receipt (`runId`, `trigger`, `exit`, `logWritten=0`) and process exit code.
- **Phase W** is the first phase that may touch the backup root. `W1` acquires `run.lock`. Every run that acquires `run.lock` executes `P3` in a `finally` block before releasing `run.lock`, so **every under-lock failure from the W1 ordering check through P2 writes its `runId`-stamped run line to `runs.log`** (unless `P3` itself cannot write `runs.log` or the process is terminated forcibly by the OS). Phase W ends at the commit point, `W10`.
- **Phase P.** P1/P2 follow the successful W6/W10 paths below. P3 also runs on every under-lock rejection. A successful W10 commit survives any later failure.

The first failing step sets the exit code (§13). The source is never opened for writing, locked against the app, or renamed, in any phase.

### 4.1 Modes

| Mode | Steps run | Source payload bodies opened | Backup root (`D:\omb-memory-backup\`) | `runs.log` lines written |
|---|---|---|---|---|
| `-DryRun -NamesOnly` (isolated F20 or authorized §14 step 5 inventory) | R0–R3 | **0** source files opened (`R2` reads only `approved-content-basis.json` outside `$r` and outside backup root) | **0 reads, 0 writes** (not opened, not read, not created) | **0** (stdout + exit code) |
| `-DryRun` (F22) | R0–R4 | source payload + `approved-content-basis.json` (outside backup root), read-only in memory | **0 reads, 0 writes** (not opened, not read, not created) | **0** (stdout + exit code) |
| normal (`-Trigger scheduled` or `-Trigger manual`) | R0–R4, W1–W10, P1–P3 | outside-root basis in R2, root JSON in R4, remaining source reads under W4 | zero root operations before W1 | one P3 line if the lock is acquired and logging succeeds |

- Every run (dry-run and normal) emits one counts-only summary line on stdout carrying `runId`, `correlationProvided` (boolean), `phase`, `step`, `stamp`, `trigger`, `exit`, `published`, `version`, `logWritten`, `pruned`, `unapprovedPathCount`, `unadmittedFreeText`, `unrestorableRequiredCount`, and gate/file counts, containing **zero memory text, zero filenames of any kind, and zero exception messages**.
- A dry run's exit code is the code of the steps it evaluated: `0`, `2`, `3`, `5`, `6` or `8`. It can never return `1` after `R0`, and never `4` or `9`.
- §5 rule 5 needs the previous version under the backup root. A dry run does not evaluate it and prints `guard5=notEvaluated`.
- §10 F20 exercises NamesOnly in the isolated fixture tree. After isolated acceptance, the authorized setup uses §14 step 5 for the live name counts and the separate read-only live probe.

### 4.2 Steps

**Phase R: source enumeration/admission with outside-root scripts and basis (0 reads/writes on `D:\omb-memory-backup\`)**

- **R0 Clock, arguments and per-process `runId` (`signoff-r5-role1.md` item 3; `signoff-r6-role1.md` fix `(c)`).**
  - Take a single UTC clock reading. This is the run stamp `<stamp>`, `yyyyMMddTHHmmssZ`, invariant culture. §8 and §13 also use this reading.
   - R0 time determines the proposed version name. W1 admits it under the lock only when strictly later than every committed version. Separate processes may still have distinct run IDs in the same second.
  - `-Trigger` is `scheduled` or `manual`; a dry run uses `dryrun` when `-Trigger` is omitted.
  - **Generate an independent `runId` on every process start (caller-supplied `runId` forbidden):**
    - Every process start unconditionally generates its own fresh `runId = r-<stamp>-<trigger>-<hex16>`, where `<hex16>` is 8 cryptographic random bytes generated inside `R0` from `RNGCryptoServiceProvider` in lowercase hex (`$runIdPattern = '^r-\d{8}T\d{6}Z-(?:scheduled|manual|dryrun)-[0-9a-f]{16}\z'`).
    - Reject `-RunId` (exit 1). Keep optional `-CorrelationId <tag>` and its input contract (`^[A-Za-z0-9_-]{1,64}\z`, zero content-gate hits). Validate silently in memory. Record only `correlationProvided=true` if supplied, false if omitted. Discard the text. Both valid and invalid inputs use fixed messages/counters. Argument echoes, validation exceptions containing the value, command lines, hashes, encodings and derived identifiers must never reach stdout, stderr, diagnostics, claims, run logs, manifests, file names or any other script-controlled output. Validate within the script so parameter binding cannot print a rejected value. No caller field participates in ownership.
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
    - Missing basis, no attested content or a content/credential gate hit gives exit 2 with a counts-only summary, `logWritten=0` and zero backup-root I/O.
    - if the basis fails §2 regular-file/reparse/stream checks, strict UTF-8 decode, or `schema = 2` whole-file JSON validation (including any forbidden `jsonStrings` property) -> **exit 8** (`logWritten=0`, `0` reads/writes on `D:\omb-memory-backup\`).
   - Check every fixed and source-nameable path in `C` using the §3 capture path rule. Count unapproved paths and stop at R2 with exit 2. `unapprovedPathCount` and `unadmittedFreeText` contain counts only. No unlisted name is written to any output. Backup-root operations and `logWritten` are zero.
- **R3 Required set by name.** Apply §5 rules 1, 2 and 4, and the absence part of rule 3, to the names in `C` and `D` only. No source file body is opened. Failure gives exit 3 (`logWritten=0`, backup root untouched). `-NamesOnly` stops here.
- **R4 Read-only admission.** NamesOnly has already stopped at R3 and never opens source bodies.
   - Normal mode processes only `team-memory.json` here. Execute C1–C3c (including strict UTF-8, raw scan before parse, recursive structured checks and exact current capture grant) on one open/read buffer. Keep the admitted bytes immutable with their hash, original handle metadata, attempt count and observations. This is the first half of the actual JSON capture attempt. Nothing in the backup root is touched, including the lock, staging, claims, logs, reclaim or cleanup.
   - On a hard preflight failure return the existing exit code (2 for gate/admission, 3 for stable malformed JSON, 8 for stable decode/structure/timeout). Emit the counts-only process summary, `published=0, logWritten=0`. W1 and P3 are unreachable on this path. For transient read/torn-read faults use the per-file C6 budget and backoff here. A terminal per-file skip carries an empty JSON capture and a skip entry to C7/W5, allowing other stable files to proceed. It never supplies bytes to C4. Hard rejection can never be downgraded to a skip.
   - With an admitted buffer, W4 continues that very attempt at C4, stages only the immutable JSON buffer, then runs C5 against the live source with the original handle metadata. If C5 requests a retry, remove the staged copy and use C1–C3c and C5 again with the remaining attempts. Before C4 on a retry require the newly read bytes to equal the original admitted bytes under the same current capture grant. Stage only the admitted buffer. Identity/metadata for the retry window come from that attempt's C1. Verification reads never become staging inputs. At most four attempts in total across R4 and W4. A failure first detected after W1 follows normal cleanup and P3.
   - Full `-DryRun` processes every candidate entirely in memory as follows.
  - For each candidate, run `W4` steps `C1`–`C3c` in memory (including `Test-FreeTextAdmission` against the basis loaded at `R2`; `0` reads/writes on `D:\omb-memory-backup\`).
  - In place of staging (`C4`), re-read the source read-only and compare its SHA-256 and metadata with `C1`.
  - Use the same retry and backoff as `C6`, and count would-be skips `K`.
  - After probing all candidates, perform the C7 final name listing and derive the same skip states in memory. Evaluate §5 rules 1–4 on `S ∪ K` and check whether `S` is empty.
   - The dry-run probe outputs only the counts summary and stops. Normal R4 hands its JSON disposition to W4.
  - **Exit:** `2` (any `$gate`, `Test-JsonCredentialFields`, or `C3c` `Test-FreeTextAdmission` failure) or `8` as in `C2`–`C3c`; `3` if `C3b` finds stable invalid JSON in `team-memory.json` or §5 rules 1–4 fail on `S ∪ K`; `5` if `S` is empty; `6` for coverage gaps or a would-be skip; otherwise `0`.

**Phase W: backup root, up to the commit point**

- **W1 Exclusive run lock.** This is the first step that may create or open anything under the backup root.
  - Open `D:\omb-memory-backup\run.lock` with `FileMode.OpenOrCreate`, `FileAccess.ReadWrite` and `FileShare.None`, and hold it until `P3` finishes. If opening `run.lock` fails because another run holds it (or cannot be opened): exit 4 (`published=0`, `logWritten=0`; a lock-refused process never writes to `runs.log` without the lock).
  - Both the scheduled task (`-Trigger scheduled`) and the manual command (`-Trigger manual`) take this exact lock (§7). The task also sets `MultipleInstances IgnoreNew`.
  - Once `run.lock` is held, the remainder of the run executes inside `try { ... } finally { P3; release run.lock }`.
   - **W1 stamp ordering.** Under that handle, before W2 reclaim, claims, staging or drilling, enumerate the direct final version directories in `versions\`. Parse canonical UTC names `yyyyMMddTHHmmssZ` strictly and take the ordinal maximum. Include partial snapshots and stamped final directories even when their payload has become unreadable, corrupt or revoked. Never lower the bound by choosing an older verified manifest. Setup initializes the empty `versions\` directory. A successful empty listing admits the first run. If a trustworthy bound cannot be established (including unsafe structure or a failed listing), fail closed at `W1-inventory` with exit 1 through P3.
   - With a bound, require `stamp > newestCommittedStamp`. Equality or an earlier stamp gives `phase=W, step=W1-stale-stamp, exit=1, published=0, version=null, pruned=0`. P3 appends and flushes one local run line carrying this disposition, the original UTC stamp, trigger and process run ID. Stdout repeats the disposition and reports `logWritten=1` on success. Preserve the W1 failure step through finally. A P3 fault uses its ordinary log-loss rule. Both W1 under-lock failures skip W2–W10 and P1/P2. Claims, staging, reclaim, publication and pruning each occur zero times. Only the lock and the P3 receipt may be written. Release the lock after P3. A fresh process takes a new R0 stamp.
- **W2 Reclaim interrupted copies** (§4.3, `Test-Owned`), under the lock.
- **W3 Claim staging.** Claim and create `pending\p-<stamp>-<hex16>\` (§4.3), then `payload\`, then every directory in `D` under it.
- **W4 Per-file capture.** Process candidates in ordinal order. Reuse R4's pending JSON attempt or terminal skip. Markdown begins at C1. Each file has one initial attempt and up to three retries across both phases.
  - **C1 Read.**
    - Open the source with `FileMode.Open`, `FileAccess.Read` and `FileShare.ReadWrite -bor FileShare.Delete`. This puts no lock on the app, and the source is never opened for write.
    - Record the identity (volume serial + file index from `GetFileInformationByHandle` on the open handle), the length and `LastWriteTimeUtc`.
    - Read all bytes into buffer `B`, compute `h1` = SHA-256(`B`), and close.
     - File or parent not found during any source read ends capture for that path immediately. Drop any staged copy, record `reason=vanished` and the actual attempt number. Preserve any proven hash difference. C7 alone sets `presentAtEnd`. A later reappearance cannot restart this capture.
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
       - Use the §3 `capture` rule with R2's validated basis. Historical-only revisions may supply restore bytes but cannot be staged as a current capture.
    - **If the whole-file entry is missing, `zeroSecretAttested` is not `true`, or `h1` differs by even 1 byte from the reviewed SHA-256 (including changing only a harmless property name in `team-memory.json`) -> stop immediately with exit 2 (`unadmittedFreeText > 0`, `published=0`, `bufferWrites=0`; `C4` is never entered and `C6` never retries unreviewed or modified bytes; `F53`).**
  - **C4 Stage.** Write `B` to `payload\<path>`, close, re-read the staged file and hash it as `hs`. If `hs` ≠ `h1`, that is a backup-side write fault: exit 8.
  - **C5 Re-read the source after staging.**
    - Reopen the source with the `C1` share mode. Compare identity, length and `LastWriteTimeUtc` with `C1`. Read all bytes and hash them as `h2`.
    - If everything is equal and `h2` = `hs` = `h1`, the file is **accepted**. `{class, workspace, path, bytes, sha256 = h1, lastWriteUtc}` and `B` are added to the source capture record `S`.
     - A successful reread with a different raw SHA-256 proves `observedChange=true`. A difference in identity, length or `LastWriteTimeUtc` also forces C6, even when bytes match. Track such differences separately in memory. Missing and I/O outcomes follow C1/C6. Apply every check after staging, including to the preflight JSON buffer.
  - **C6 Retry and distinct skip classification (`signoff-r6-role1.md` fix `(d)`).**
    - Delete this file's staged copy (if `C4` created one). The copy is inside the run's own claimed folder and has no reparse point.
     - Across attempts, remember complete successful raw source-read digests for this exact path, including C1, diagnostic rereads and C5. Latch `observedChange=true` only on two distinct such digests. A staged hash, metadata difference, incomplete read or I/O exception cannot establish it. Track metadata discrepancies on comparable observations independently. A later stable attempt still accepts the file.
    - Wait 0.5 s, 1 s, then 2 s before the 2nd, 3rd and 4th attempt, and retry from `C1`.
    - If the 4th attempt also fails, no staged copy remains and the file is added to `K` (and the batch continues with the next file):
       - If a content difference was proved, set `reason=changing-after-3-retries`. Otherwise, if metadata instability was observed, set `reason=metadata-unstable-after-3-retries`.
       - Otherwise set `reason=read-error-after-3-retries`. All three exhausted reasons require `attempts=4`. A missing-path observation has already ended the file as `vanished`.
  - **C7 Final name listing (`C_final`): late-addition count and still-present confirmation for `K` (`signoff-r6-role1.md` fix `(d)`).**
    - After the last candidate in `C`, re-walk the source names once using the exact `R1` `-LiteralPath` rules (`0` files opened), producing the final normalised relative path set `C_final`.
    - Any path in `C_final \ C` is counted in `addedDuringRun=N` (count only; `0` filenames written anywhere; not part of this version; picked up on a later run once reviewed into `approved-content-basis.json.files`). This does not change the exit code.
     - For each skipped path, set `presentAtEnd` from exact Ordinal membership in the successful final listing. An enumeration failure cannot establish absence. Treat it as an error. Keep `vanished` if any read returned not-found, including when the name reappears. For any other exhausted skip absent from the final listing, set `reason=vanished-at-final-listing` and preserve the actual content-change evidence.
     - W4, W5 and V3 share the following skip table. For a skipped row, `presentAtEnd` is W5's only visibility input. Count the name once if true and zero times if false. A skipped file contributes no captured bytes. W6, P2 and V7 use the C7 fallback eligibility arrays below. V3 verifies those arrays on each stored manifest.

| Final reason | Attempts | observedChange | presentAtEnd | Eligible for same-path fallback |
|---|---:|---|---|---|
| changing-after-3-retries | 4 | true | true | yes |
| metadata-unstable-after-3-retries | 4 | false | true | no |
| read-error-after-3-retries | 4 | false | true | no |
| vanished | 1–4 | actual boolean | either boolean, from C7 | no |
| vanished-at-final-listing | 4 | actual boolean | false | no |

    - Derive once from `K` (and persist in `manifest.json` at `W7` so **`W6`, `P2`, and `§9 V7` share the exact same result**):
      - `K_active` (`fallbackEligiblePaths`) = `{ e.path | e ∈ K, e.reason == 'changing-after-3-retries' && e.observedChange === true && e.presentAtEnd === true }`;
      - `K_notes_active` (`fallbackEligibleNotes`) = `{ p ∈ K_active | p is a Note under memory/*.md or memory/log/*.md }`.

  **Stable-source acceptance.** Staged digest `hs`, original digest `h1` and post-stage source digest `h2` must agree. The before/after identity, length and `LastWriteTimeUtc` must also agree. Every discrepancy retries. Only distinct successful source hashes establish content change.

  Every skip records `{path, reason, attempts, observedChange, presentAtEnd}` according to the C7 table.
  - **A skipped file is left out of this run's snapshot. It is never filled in with a copy from an earlier version.**
  - Earlier versions stay in retention (§8) and remain restorable as they are, with `P2` protecting the last restorable copy only for a qualifying same-path `K_active` / `K_notes_active` item.
- **W5 Required set and count guard** (§5).
   - Apply §5 to the captured files and the final visibility of skipped paths. A reappeared `vanished` path is visible by name only. It has zero captured bytes and zero fallback eligibility.
  - Rule 5 runs against the newest verified version's manifest.
  - Failure: exit 3. If `S` is empty (every candidate skipped): exit 5.
- **W6 Decide and check shared same-path fallback coverage for skipped required items (`signoff-r4-role1.md` item 2; `signoff-r5-role1.md` item 5; `signoff-r6-role1.md` fix `(d)`).**
   - Use exactly the two C7 eligibility arrays. A skipped path qualifies only for `changing-after-3-retries` with proved byte change and final visibility. All other reasons, including a reappeared path or metadata-only instability, supply zero older files.
  - Evaluate required items missing from `S`:
    - any `workspaces/<id>/MEMORY.md` missing from `S`: satisfied **iff** its path is in `K_active` **and** `versions\` holds a `§9 V1–V6`-valid physical copy at that **exact same relative path** (if skipped as `read-error-after-3-retries`, it is not in `K_active` and cannot take an older copy);
    - `team-memory.json` missing from `S`: satisfied **iff** `'team-memory.json' ∈ K_active` **and** `versions\` holds a `§9 V1–V6`-valid whole-file-approved physical copy of `team-memory.json` (valid JSON);
    - **Notes when `S` has `0` Notes (`memory/*.md` and `memory/log/*.md`):** satisfied **if and only if** `K_notes_active` is non-empty **and** at least one path `p_note ∈ K_notes_active` has a `§9 V1–V6`-valid physical copy at that **exact same normalised relative path `p_note`** (`Ordinal`) in `versions\`. **Any older version's note at `q ∉ K_notes_active` — including a note removed before the run, a note with persistent read failure (`read-error-after-3-retries`), or another note ineligible under the C7 table — is strictly disqualified and never supplies an old copy (`F55`).**
  - With `run.lock` held, check published candidates under `versions\` in descending canonical commit-stamp order. W6 consumes the existing §9 V1–V6 integrity result directly (the same checks as §4.2 reconciliation Axis 2). Only a passing candidate can supply a verified manifest or a qualifying physical copy. For the comparison below, select the first passing manifest, including an integrity-valid partial version whose V7 completeness check would fail. The public restore exit code is never the W6 selection predicate.
    - Any missing `MEMORY.md` or `team-memory.json` lacking a qualifying `K_active` same-path `V1–V6`-valid copy across `versions\`, and — when `S` has `0` Notes and **no** `p_note ∈ K_notes_active` has a `V1–V6`-valid copy at `p_note` across `versions\` — every present-at-end skipped Note (`{ e.path | e ∈ K, e is a Note, e.presentAtEnd === true }`, sorted ordinally), is added to `unrestorableRequired` (`unrestorableRequiredCount = unrestorableRequired.Count`), so `W7` records `fallbackEligiblePaths`, `fallbackEligibleNotes`, and `unrestorableRequired` in `manifest.json` and `P3` records them in `runs.log` (`F50`, `F55`).
   - **Version comparison.** After computing same-path availability, compare the current result with the newest published manifest selected by the V1–V6 check above while still holding the W1 lock. Use ordinal, canonical set equality for (1) captured `(path, sha256)`, (2) `D`, (3) skipped `(path, reason, observedChange, presentAtEnd)`, (4) `fallbackEligiblePaths`, (5) `fallbackEligibleNotes`, and (6) `unrestorableRequired` and its checked count. A difference in any component, or absence of a previous version, means `changed=true`. Include partial snapshots passing V1–V6 in this comparison. A run ID, timestamp, attempt counter or argument-presence flag alone cannot force a version. On change, use W7–W10 even when captured hashes, directory names and skipped paths are identical.
  - `refresh`: not `changed`, and the newest verified version is older than 29 days (§8).
  - If neither holds: delete the run's own staging folder, append its `release` line, and set `published=0`. Skip `W7`–`W10` and `P1`, and go to `P2`.
- **W7 Finalise the manifest (RI-3; `signoff-r5-role1.md` items 1 & 3).**
  - Build the manifest object (`schema = 5`, §6) strictly from safe source `S-Meta` (zero free-text fields), with every field fixed now:
     - `runId` generated in R0, `correlationProvided` (boolean), `createdUtc` from the exact R0 UTC second, `trigger`, `refresh` and `admissionBasisSha256` (SHA-256 of the validated R2 basis).
    - the class and workspace counts, plus the `R1`, `R2` and `W4` gate counts (including `unapprovedPathCount = 0` and `unadmittedFreeText = 0`) and `excludedDepth`;
    - `dirs` = `D`, `files`, `skipped` (`{path, reason, attempts, observedChange, presentAtEnd}`), `fallbackEligiblePaths` (`K_active`), `fallbackEligibleNotes` (`K_notes_active`), `unrestorableRequiredCount`, `unrestorableRequired` and `addedDuringRun`.
    - Validate all file-name fields against the reviewed rows as specified in §3. Validate `dirs[]` against DS and its closed structural path and scan rules. The independent physical directory comparison follows in W8.
  - Serialise it once to its final bytes `M` (UTF-8, no BOM, LF). **After `W7` no field changes and `M` is never re-serialised.**
  - Run `Test-ManifestSafeSources`, `$gate`, and `Test-JsonCredentialFields` on `M` in memory before opening `manifest.json`. A violation or hit gives **exit 2** (`0` manifest writes). A regex timeout or error gives **exit 8**.
  - Then write `M` as `manifest.json`, re-read it, and compare its SHA-256 with SHA-256(`M`). A difference gives exit 8.
  - The bytes renamed at `W10` are `M`.
- **W8 Staging recheck and reconcile.**
   - Re-read the staged manifest, verify its exact W7 bytes, and repeat its schema, field-specific safe-source and content/credential checks. For each physical payload file repeat the file path, content, structured JSON where applicable, and exact capture-purpose byte checks. A content/admission failure gives exit 2. Apply DS and the path scans to directories, with physical parity in the following reconciliation.
  - Then `Test-PublishSet -Source S -Skipped K -Manifest M -Staged <pending>` compares three sets: `S`, the parsed `M`, and an **independent `-LiteralPath` walk** of the staged `payload\`.
    - For each workspace and each class, the relative paths, lengths and SHA-256 values must be identical.
    - Directories are compared with `Test-DirSet` (§1).
    - Every path in `K` must be absent from staging and listed in `M`'s `skipped`.
  - On any difference: exit 9.
- **W9 Pre-publish drill (`signoff-r4-role1.md` item 2; `signoff-r5-role1.md` items 4 & 5).**
  - When `unrestorableRequiredCount == 0` (either no required item was skipped, or existing `versions\` supply a `V1–V6`-valid physical copy at the **exact same relative path** for every skipped required item / `p_note ∈ K_notes_active`):
    - Run `D:\omb-memory-backup-bin\Restore-Drill.ps1 -Version <pending> -FallbackVersions <existingVersions>` (§9 Phase V, C and W) into `restore-tests\d-<stamp>-<hex16>\data\`, restoring `S` plus the same-path Phase-V-verified fallback copies and verifying the complete required set on disk (`exit 0`).
  - When `unrestorableRequiredCount > 0` (a required item or all `K_notes_active` paths lacked any same-path `V1–V6`-valid copy across `versions\`, e.g., `F50`, `F54`, `F55`):
    - First confirm `Restore-Drill.ps1 -Version <pending> -FallbackVersions <existingVersions> -ValidateOnly` returns `exit 9` with the exact same missing `unrestorableRequired` path set;
    - Then verify snapshot integrity of the captured subset in `<pending>` (`§9 V1–V6`, `Test-DirSet`, Phase C write of captured `V5` buffers to `restore-tests\d-<stamp>-<hex16>\data\`, Phase W per-file SHA-256 match with `S` and §3 re-scan including `Test-FreeTextAdmission`) so every captured file is proven intact and restorable before `W10` commits the partial snapshot under He decision 2 (while `manifest.json` and `runs.log` record `unrestorableRequired`, and standalone/unbacked `Restore-Drill.ps1` continues to return `exit 9`).
  - On any unexpected failure or mismatch: exit 9.
  - On success, delete the drill folder and append its `release` line (§4.3).
- **W10 Commit: rename (Role 1 item 4 on r2).**
  - Rename `pending\p-…\` to `versions\<stamp>\` on the same volume, in one operation.
   - Keep the same uninterrupted W1 lock through rename and P3. Publish the admitted R0 stamp unchanged. Successful W10 names therefore increase strictly with commit order. A partial commit advances the same ordering bound as a complete commit.
  - If the name already exists, or the rename fails: exit 1 with `published=0`, and nothing is replaced.
  - **The successful return of this rename is the commit point.** From that moment the run holds `published=1` and `version=<stamp>` (bound to this run's `runId` and `trigger` inside `versions\<stamp>\manifest.json`). No later step can change those values.

**Failure before the commit (`R0`–`W10`).**
- `published=0`, and the `versions\` tree is unchanged.
- If the failure occurred in `R0`–`R4` (normal or dry-run), nothing under `D:\omb-memory-backup\` was opened, read or created (`logWritten=0`, `0` backup-root I/O).
- If W1 fails to acquire the lock, exit 4 and write zero run lines. If W1 rejects inventory or stamp order after acquisition, leave the version tree and claims unchanged and go directly to P3 for the local failure receipt (§13).
- If the failure occurred in `W2`–`W10` (under `run.lock`), the run deletes its own claimed `pending\` and drill folders with the §4.3 per-entry link checks, appends their `release` lines, and **proceeds to `P3` in `finally` to write this run's `runId`-stamped failure line to `runs.log`** before releasing `run.lock` (if cleanup fails, open claims remain for the next `W2` reclaim).
- So a failed `W2`–`W10` run that finishes cleanup leaves `0` entries under `pending\` and `restore-tests\` and records `1` failure line in `runs.log` (unless `P3` itself faults).
- Exit 0 and exit 6 are not failures.

**Phase P: after `W6` / `W10` (failures here never undo the commit)**

- **P1 Release** (when `W10` ran). Append `release <p-name>` to `claims.log`.
  - If this fails: record exit 1 (`published` stays `1`), skip `P2`, and run `P3` in `finally`.
  - The open claim then names a folder that no longer exists; `W2` and §11 ignore such claims, and the next `W2` appends its `release` line.
- **P2 Retention and last-restorable-copy guard** (§8; `signoff-r4-role1.md` item 2; `signoff-r5-role1.md` item 5). Runs after every run that reached `W6` without failing (and passed `P1` if `W10` ran).
  1. Partition all existing versions `AllV` under `versions\` using the `R0` clock reading into the proposed kept set `R_keep` (newest version `V_newest`) and the expired deletion candidates `E` (§8). Count `overdueBefore = |{v ∈ AllV : age > 30 days}|`.
   2. Validate the newest published manifest with `Restore-Drill.ps1 -Version V_newest -FallbackVersions (R_keep \ {V_newest}) -ValidateOnly`. Choose the greatest committed directory stamp under W1, including a partial version. After W10 this is necessarily the version just committed. On an unchanged run validate the existing maximum. A stale W1 exit never evaluates P2. V7 uses its own V3-verified eligibility arrays. An older version supplies eligible physical bytes only. Its older skip reasons or permissions never supersede the selected manifest.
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
     - Reject any record whose trigger differs. A caller label or its presence flag cannot identify a run. Require the expected ID independently captured from this specific child's stdout.
     - **With `expectedRunId` independently bound to that specific process instance (direct CLI/manual/fixture spawn reading `runId` from that child `Process` handle's own stdout summary line):**
       - Search `runs.log` strictly for `runId == expectedRunId` and `trigger == expectedTrigger`:
         - found -> `logMissing=0`, `ownership=verified`, `published = line.published` (for 1, require the named manifest to match the bound run ID and trigger; for 0, require a null version and no matching published manifest). When comparing folder counts, take both inventories inside the target run's exclusive interval. Its delta equals `published − prunedByRunId`. A process-lifetime delta may include another run's commit and cannot attribute it;
         - absent -> **`logMissing=1`**, inspect `versions\*\manifest.json` strictly for `manifest.runId == expectedRunId` and `manifest.trigger == expectedTrigger`:
           - match found at `versions\<v>\` -> **`ownership=verified`, `published=1`, `version=<v>`** (`P3` log-write failure after `W10` commit, `F52`, `F54`);
           - no match in `versions\` -> **`ownership=verified`, `published=0`** (Phase R / lock refusal, or pre-commit under-lock W1–W10 rejection with missing log, `F51`, `F52`).
       - Any record in `runs.log` or `versions\` carrying a different `runId` (including an earlier or same-second call of the **same `trigger`** that reused the **same `-CorrelationId`**) is **never claimed** (`F51c`, `F52c`).
     - **When task/execution instance and `runId` cannot be bound independently (including `Get-ScheduledTaskInfo` checks where Task Scheduler exposes only `LastRunTime` and `LastTaskResult` without capturing child stdout `runId`, or any invocation whose own process stdout was lost):**
       - With no independent process binding return `published=unknown, version=null, logMissing=1, ownership=undetermined`. Claim zero logs or versions. Leave `snapshotValid` and `restoreComplete` unevaluated for this instance. Audit other records by their own identities separately. The same answer applies before and after a possible W10 commit, regardless of matching time, exit code, trigger, label or an apparently unique record.
  2. **Axis 2 — Version folder and manifest integrity (`snapshotValid` ∈ `{0, 1}`, evaluated whenever `published == 1`):**
     - Run `§9 V1–V6` + `Test-DirSet` + `manifest.files` walk parity on `versions\<v>\` (**excluding `V7`**).
     - `V1–V6` pass -> **`snapshotValid=1`**: proves `manifest.json` (`schema=5`, `runId`, `trigger`, `createdUtc`, `skipped`, `unrestorableRequired`) and every captured payload file in `versions\<v>\payload\` are structurally valid, hash-verified, zero-secret (`$gate = 0`, `Test-JsonCredentialFields = 0`), and backed by `approved-content-basis.json` (`Test-FreeTextAdmission = 0`), **even when `unrestorableRequiredCount > 0`** (`F50`, `F54`, `F55`).
     - `V1–V6` fail -> `snapshotValid=0` (`corruptPublishedVersion=1`, exit `9`).
  3. **Axis 3 — Restore completeness (`restoreComplete` ∈ `{0, 1}`, evaluated separately via `§9 V7`):**
     - Standalone `Restore-Drill.ps1 -Version versions\<v> -ValidateOnly` tests `V7` on `versions\<v>` alone (`restoreComplete=1` on `exit 0`; `restoreComplete=0` with `exit 9` when any required item was skipped); composite `-FallbackVersions` tests same-path `V7` across retained versions.
     - In the combined `F50 + F52` case (`F54`), Axis 1 reports **`published=1, logMissing=1, ownership=verified`**, Axis 2 reports **`snapshotValid=1`** and reads `unrestorableRequired` from `versions\<v>\manifest.json`, and Axis 3 reports **`restoreComplete=0`** with missing items named while standalone/unbacked `Restore-Drill.ps1` **still returns `exit 9`**.

A version this run published is never deleted or renamed by this run's own failure handling. It stays visible.

**Why the reads do not block.** The source is opened read-only with `FileShare.ReadWrite | Delete`, so the app's writes and its replace-by-rename always succeed. Holding `FileShare.Read` would deny them. The run never writes to, locks or renames a source file.

**Residual.**
- Each published file is verified unchanged across its own copy window and bound to its reviewed `(path, sha256)` entry in `approved-content-basis.json`.
- A version can mix files captured a few seconds apart, so application-level changes spanning several notes are not verified as a set.
- A skipped file is missing from that version only. If the skip is eligible and an earlier version holds a verified copy at that **exact same relative path**, `P2` refuses to prune the last restorable copy (`F49`); if no version holds a same-path copy of a skipped required item (or of any `K_notes_active` note when `S` has `0` Notes), `manifest.json` and `runs.log` flag the exact missing path(s) in `unrestorableRequired` (`F50`, `F54`, `F55`) and `Restore-Drill.ps1` fails (`exit 9`) until a run captures it.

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
- **Backup-side presence.** R4 dry-run and W5 count a captured path or a skipped path with `presentAtEnd=true` from C7. This includes a name that reappeared after a not-found read. That entry remains uncaptured and ineligible. A finally absent path does not count. Restore requires verified bytes under V7.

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
   - Removed notes and all ineligible skip reasons in the C7 table supply zero old files in W6, P2, V7 and Phase C.

## 6. Location, access and manifest

- **Backup data root:** `D:\omb-memory-backup\`, outside the source data root and the git top level `D:\work\antigravity`. **Installed script directory:** local sibling `D:\omb-memory-backup-bin\`, outside both source and data roots. It contains the reviewed `Backup-BotMemory.ps1`, `Restore-Drill.ps1` and `WS3-Gates.ps1`. Only the data root holds backup records and payloads.
- **Reviewed free-text admission basis (outside backup root):** `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02\backup\approved-content-basis.json`, read-only during backup (`R2`, `R4`, `W4 C3c`, `W8`) and restore (`§9 V6`, `Phase W`) so Phase R performs `0` reads and `0` writes on `D:\omb-memory-backup\`.

- **Layout under `D:\omb-memory-backup\`:**
  - `versions\<stamp>\`, holding exactly `manifest.json` and `payload\`;
  - `pending\p-…\` and `restore-tests\d-…\` (§4.3);
  - `run.lock`, `runs.log`, `claims.log`.
- **Data-root access list:** inheritance off. Full control only for the run account and the designated restore administrator. Until Ryan names a restore administrator (OQ2), the default is the run account alone.
- **Script-directory access.** Install the three named regular, default-stream files under the exact local sibling path. Verify canonical paths and ancestors without following a reparse point. Disable ACL inheritance there and protect the files from replacement through their parent. Grant the normal limited run identity read/execute. Only authorized local installation maintenance may write or replace code. Verify the owner, effective permissions and the absence of write/delete/replace access for the normal task token and other ordinary users. Preserve the separate data-root ACL. If this separation cannot be established, setup stops before enabling or launching the job.
- **Setup checks, recorded in the setup report:**
  - free space on D:, at least 500 MB;
  - BitLocker protection state of D: (Shell property, no elevation);
  - whether C: and D: share a physical disk (`Get-Partition`).
- **Manifest (`schema=5`, safe source `S-Meta` only — zero free-text fields and zero unapproved paths, fixes `(b)`, `(c)`, `(d)`)**, finalised once at `§4 W7`:
   - `schema` (5), `runId`, `correlationProvided` (JSON boolean), `createdUtc`, `trigger`, `refresh` and `admissionBasisSha256` (§4 W7). The closed schema rejects a caller-label string or any unrecognized field.
  - `fileCount`, `classCounts` (standing, notes, logs, team) and `perWorkspace` `{id: {standing, notes, logs}}`;
  - `gate`:
    - the `R1` path counts and the `R2` and `W4` content/admission counts (one per class `K1`–`K7` and `S1`–`S5`, `unapprovedPathCount`, `unadmittedFreeText`, total, errors);
    - plus `deniedInScope`, `offAllowlist`, `unknownWorkspaces` and `excludedDepth` `{threads, other}`;
    - the `W7` scan of `M` cannot be recorded inside `M`, so it goes to `runs.log` as `manifestGate`;
  - `dirs`: the sorted set `D` under rule DS (§1), with closed directory-name and scan checks (§3);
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
  - **Both before and after the scheduled task is enabled**, an on-demand manual backup always invokes the pinned script directly under the run account from the verified script directory via the PowerShell call operator `&` with `-Trigger manual`:
    `& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File D:\omb-memory-backup-bin\Backup-BotMemory.ps1 -Trigger manual`
  - F39 checks the manual command with the Windows PowerShell 5.1 parser before exercising the two entry points in isolation.
  - `Start-ScheduledTask` executes the task's registered `-Trigger scheduled` action verbatim and therefore **must not** be used as the manual entry point (if `Start-ScheduledTask` is invoked during scheduler testing, it is a scheduled-trigger test and writes `trigger=scheduled`).
  - Both entry points (the scheduled task action passing `-Trigger scheduled` and the direct `& "..."` manual command passing `-Trigger manual`) execute the exact same hash-pinned `D:\omb-memory-backup-bin\Backup-BotMemory.ps1` and contend on the exact same `§4 W1` exclusive `D:\omb-memory-backup\run.lock` (`exit 4` on overlap, `F19`).
- **Settings:** `-StartWhenAvailable`, `-MultipleInstances IgnoreNew`, `-ExecutionTimeLimit` 30 minutes.
- **Principal:** the current Windows user, `-LogonType Interactive`, `-RunLevel Limited`. No stored password, no S4U and no elevation.
- **Action:** `New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -WorkingDirectory 'D:\omb-memory-backup-bin' -Argument '-NoProfile -NonInteractive -File D:\omb-memory-backup-bin\Backup-BotMemory.ps1 -Trigger scheduled'`.
- **Execution policy, conditional.** If the effective policy is `RemoteSigned`, `Unrestricted` or `Bypass`, the action and manual command carry no `-ExecutionPolicy` flag. If it is `Restricted` or `AllSigned`, setup stops and reports (OQ3).
- **Registration:** `Register-ScheduledTask` without `-Force`. If a task with that name exists, setup stops.
- **Script pinning.** The reviewed setup sources are `artifacts\ws3-bot-memory-2026-12-02\backup\{WS3-Gates,Backup-BotMemory,Restore-Drill}.ps1`. Record each exact relative filename and SHA-256 in the reviewed setup record outside the data root. Compare all three installed siblings against those independent pins after copying and before the first manual launch and task enablement. Verify the §6 code ACL and fixed paths at the same checks. Each entry resolves its shared gate only at the reviewed sibling path. Any path, ACL or hash mismatch blocks launch/enablement pending correction. No script or expected hash is sourced from the data root.
- **Setup read-back and verbatim trigger verification (`F39`):**
  - the trigger count is `1`, its `StartBoundary` ends in `T20:00:00Z`, `DaysInterval` is `1`, and `NextRunTime` converted to Jakarta time shows `03:00`;
   - verify the exact executable, sibling working directory, absolute sibling `-File` argument, `-Trigger scheduled`, `StartWhenAvailable`, `MultipleInstances IgnoreNew` and `RunLevel Limited`. Record the sibling directory and file ACL read-back and all three installed SHA-256 comparisons; require 3/3 matches.
  - `F39` executes the §7 `& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" ... -Trigger manual` command **verbatim** (in the isolated test environment with changed synthetic reviewed input, before any live task enablement) to verify `trigger=manual` and matching `runId` across stdout, `manifest.json`, and `runs.log`, executes the scheduled-action command to verify `trigger=scheduled`, and verifies shared `run.lock` contention (`F19`).
- **Enablement order:** register disabled, run the first backup via the verbatim §7 manual command (`-Trigger manual`), pass the standalone §9 drill (`exit 0`, which requires `unrestorableRequiredCount=0` and all required files physically present) and all §10 fixtures (`F1`–`F55`), then enable.

## 8. Retention and last-restorable-copy protection (enforced at P2 of every run that reached W6)

> **Keep every verified version from the last 7 days. For older versions, keep only the newest verified version of each UTC day. Delete versions older than 30 days only after confirming that the retained version set still holds a verified physical copy at the exact same relative path for every required file (and at least one currently skipped active note path when the newest version has zero notes).**

Ages are `now − createdUtc`, using the single `R0` clock reading. The clock can be injected with `-NowUtc` for fixtures only. The script refuses that switch when the source root is the live data root.
W1 has already required the R0 stamp to exceed the greatest committed stamp before any run can reach P2. Order committed versions by canonical UTC directory stamp. On a published version V3 binds the manifest time to this stamp. Select the maximum as `V_newest`, then validate it before any pruning. An unreadable or invalid latest primary follows P2's hold; an older valid manifest cannot silently replace it.

- **Precise age rule (partitions `AllV` into `R_keep` and `E`).**
  - A version with `age ≤ 7 days` is in `R_keep`.
  - A version with `7 < age ≤ 30 days` is in `R_keep` only if it is the newest version of its UTC day among the versions older than 7 days; older same-day versions are in `E`.
  - A version with `age > 30 days` is in `E`.
- **Refresh before expiry.**
  - If the complete W6 comparison is unchanged and the newest verified version is older than 29 days, `W6` sets `refresh`.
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
- **Forget requests.** Revoke every affected exact path/digest in the current reviewed basis, including historical revisions containing the withdrawn text. Clear or move an affected capture pointer. V6 rejects the retired bytes in primary and fallback versions. Changing the capture pointer alone does not revoke a historical grant. Physical pruning of affected versions remains an owner decision.

## 9. Restore (drill and manual); safe-source admission and required-file completeness verified before any write

`D:\omb-memory-backup-bin\Restore-Drill.ps1 -Version <path> [-FallbackVersions <path[]>] [-ValidateOnly]` is used:
- as a standalone drill (`-FallbackVersions` omitted: **must** restore a complete required set from `<Version>` alone, or fail with `exit 9`);
- during setup enablement (§7 / §14 step 6, standalone on the first backup: **must** exit `0`);
- before pruning (`§4 P2`, `-FallbackVersions (R_keep \ {V_newest}) -ValidateOnly`: verifies `R_keep` holds a complete same-path Phase-V-valid required set before any expired version in `E` can be deleted);
- before publish (`§4 W9`, composite drill with existing `versions\`, or `V1–V6` snapshot verification after confirming `-ValidateOnly` returns `9` when `unrestorableRequiredCount > 0`);
- in Axis 2 (`V1`–`V6`) and Axis 3 (`V7`) of missing-log / post-publish reconciliation (`§4.2`, `F52`, `F54`);
- as the required precondition of a manual restore.

For an operation selecting the latest committed primary, choose the greatest canonical stamped directory, including partial versions. Validate that primary and use its eligibility alone. For a named historical primary, keep the explicit choice. Search only supplied strictly older fallback versions in descending commit-stamp order, excluding the primary itself. The W9 pending primary uses its admitted R0 stamp as the cutoff. An older candidate must pass V1–V6 before any of its bytes qualify.

**Phase V.** Before opening any restore target, load the current reviewed schema-2 basis outside both roots. Missing, invalid, unreadable or unsafe authority fails closed with exit 9 and zero target writes. Use one validated basis for this restore's primary and all fallback candidates. Revalidate against current authority for each new restore or retention check.
- **V1** `manifest.json` is a regular file.
  - It is not a directory, its only stream is `:$DATA`, and there is no reparse point on it, on the version folder or on any ancestor up to `D:\omb-memory-backup\`.
  - Read it once, decode it as strict UTF-8 and parse it.
- **V2** Run `Test-ManifestSafeSources` (verifying `S-Meta` fields only — zero free-text fields), `$gate`, and `Test-JsonCredentialFields` on the manifest bytes.
- **V3** Check the manifest contents:
   - Require `schema=5`, a valid process-generated `runId` with embedded trigger equal to `manifest.trigger`, boolean `correlationProvided`, upper-case 64-hex `admissionBasisSha256`, and `fileCount` equal to the number of files. The digest is provenance only. Reject raw-label fields.
   - Require `createdUtc` at the canonical R0 UTC second and the same stamp in `runId`. For a published version require equality with its final directory stamp; for W9 require equality with the pending claim's stamp. Reject mismatches before selection of any fallback bytes.
  - every `path` in `files`, `skipped`, `fallbackEligiblePaths`, `fallbackEligibleNotes`, and `unrestorableRequired` matches `$allowedFile`, does not hit `$deny`, passes §2 structural rejects, and passes `Test-ApprovedPathList` against `approved-content-basis.json.files` (`files` and `skipped` are disjoint and unique under `OrdinalIgnoreCase`; every entry in `unrestorableRequired` is listed in `skipped` with `presentAtEnd === true`);
   - Validate each skip against the complete C7 table, including attempt bounds and boolean types. For `vanished`, accept either final visibility and exclude it from fallback even if earlier reads proved a change. Derive both sorted eligibility arrays from `skipped` and require exact equality with the manifest.
  - `unrestorableRequiredCount` = the size of `unrestorableRequired`;
   - Each `dirs[]` entry is canonical, unique, passes the §2 structural checks, `$allowedDir`, `$deny` exclusion and the §3 path scan. Require DS (b)–(d), then prove physical parity in V4. These directory entries receive no `basis.files` lookup. V5/V6 perform byte admission on physical payload files only.
- **V4** An independent `-LiteralPath` walk of `payload\` gives the same file set as `files`, and no `skipped` path is present. Its directory set passes `Test-DirSet` against `dirs`, including condition (a).
- **V5** Read each payload file once into memory. It must be a regular file with `:$DATA` only and no reparse point. Its length and SHA-256 must equal the manifest's, and its bytes must decode as strict UTF-8 (no NUL).
- **V6** Scan every V5 buffer and approved path with the §3 gates. Parse root JSON and check decoded names, values, pairs and recursive credential fields. Require `Test-FreeTextAdmission` in restore mode for every physical payload, including JSON, primary and fallback. Only a currently unrevoked exact `(path, raw-byte SHA-256)` grant qualifies. A missing/revoked grant or modified byte returns exit 9 with zero restore-target writes.
- **V7 Required-set completeness sharing `C7`'s observed-change + final-listing fallback set (closes `signoff-r4-role1.md` item 2, `signoff-r5-role1.md` item 5 & `signoff-r6-role1.md` fix `(d)`).**
  - Recompute `classCounts` and `perWorkspace` from `files` and compare them with `manifest.json`.
  - **A skipped file is NEVER counted as present by name alone in `V7`, and an older note at a different relative path or for a read-error / vanished skip NEVER satisfies a skipped note.** Every required item must be satisfied by an actual in-memory verified buffer (`V1`–`V6` passed):
    1. All 10 `workspaces/<id>/MEMORY.md` files;
    2. Root `team-memory.json`, parsed as valid JSON from its whole-file-verified buffer;
    3. All 10 `workspaces/<id>/memory` directories in `dirs` (§5 rule 2);
    4. At least 1 Note (`workspaces/<id>/memory/*.md` or `workspaces/<id>/memory/log/*.md`) with a verified buffer.
  - **Single-version drill (`-FallbackVersions` omitted):** every item in (1)–(4) must be physically present in `<Version>`'s own `V5` buffers. **If any required file (or all Notes) was skipped or is missing from `<Version>`, `missingRequired` is incremented, `unrestorableRequired` counts are printed, and `Restore-Drill.ps1` fails with `exit 9` (`0` target entries created; `F40`, `F50`, `F54`, `F55`).**
  - **Composite drill / pre-prune check (`-FallbackVersions` supplied; shares `W6` & `P2`'s exact `C7` sets):**
     - Read the eligibility arrays from the selected newest/explicit `<Version>` after V3 verifies them against C7. Only a finally visible `changing-after-3-retries` path with proved content change can use an older copy. Metadata-only, read-error, disappeared/reappeared, finally absent and previously removed paths cannot supply an older note. Never substitute a candidate version's own eligibility list.
    - For each missing `MEMORY.md` or `team-memory.json`: it must belong to `K_active`, and `-FallbackVersions` (searched newest-first by `createdUtc`) must contain a version `V_fb` passing **full `V1`–`V6`** (including whole-file `Test-FreeTextAdmission`, plus valid JSON parse for `team-memory.json`) whose `V_fb.files` contains that **exact same normalised relative path** (`Ordinal`).
    - When `<Version>.files` contains **`0` Notes**: `K_notes_active` must be non-empty, and `-FallbackVersions` (newest-first) must contain at least one version `V_fb` passing **full `V1`–`V6`** whose `V_fb.files` contains a Note at the **exact same normalised relative path `p_note ∈ K_notes_active`** (`Ordinal`). Select the newest qualifying `(V_fb, p_note)` and bind **only** that verified `p_note` buffer into `F_sup`. **No file in `V_fb.files` at any relative path outside `K_active` is ever selected or copied (`F55`).**
    - If any missing required item (or all `p_note ∈ K_notes_active` when `<Version>.files` has `0` Notes) still has **no** qualifying same-path `V1–V6`-valid buffer across `<Version>` ∪ `-FallbackVersions`, increment `missingRequired`, report the missing path(s), and **fail with `exit 9` (`0` target entries created; `F50`, `F54`, `F55`)**.

Any non-zero counter in `V1`–`V7` means **exit 9, and no target folder is created.** Every public restore invocation, including `-ValidateOnly` with or without `-FallbackVersions`, requires V7 completeness before success. `-ValidateOnly` stops after validation and returns `0` on pass or `9` on failure. W6 reuses the internal V1–V6 result under the backup lock. There is no public switch to omit V7.

**Phase C: copy.**
- Claim and create the target (§4.3 for drills) only after confirming it does not exist.
- Create every `dirs` entry (plus `workspaces/<id>/memory/log` if the bound same-path fallback Note `p_note` from `F_sup` sits under `memory/log`), then write `<Version>`'s **`V5` buffers** and any bound same-path fallback buffers from **`F_sup`**. Nothing is re-read from disk.
- Write the default stream only. A drill target is always outside live memory.

**Phase W: independent check of the result, with per-file hash and admission re-verification** (He decision 4; `signoff-r5-role1.md` items 1 & 5).
- Walk the target with `-LiteralPath`.
- Report `files`, `dirs`, `verifiedHashes`, `missingRequired`, `missingOrMismatch`, `unlisted`, `excludedPaths`, `offAllowlist`, `altStreams`, `reparse`, `contentHits`, `unadmittedFreeText`, `contentErrors`, `fallbackSupplied` and `skippedInVersion`, with §3 (`$gate`, `Test-JsonCredentialFields` on `team-memory.json`, and `Test-FreeTextAdmission` in restore mode against `approved-content-basis.json`) re-run on the restored bytes, and confirm every fallback-supplied file path belongs to `K_active`.
- **Pass** requires all of the following. Otherwise: **exit 9**.
  - `files` = `verifiedHashes` = (`fileCount + fallbackSupplied`) > 0;
  - all 10 `MEMORY.md` files, valid-JSON `team-memory.json`, and ≥ 1 Note are physically present and hash-verified in the target (`missingRequired = 0`);
  - `Test-DirSet` passes for the walked directory set against the expected directory set;
  - every other error/hit count (`missingOrMismatch`, `unlisted`, `excludedPaths`, `offAllowlist`, `altStreams`, `reparse`, `contentHits`, `unadmittedFreeText`, `contentErrors`) is `0`.

The script prints counts only.

**Manual restore** into the data root is outside this design's automation. It needs all of the following:
- Ryan's explicit go each time;
- the app stopped;
- a review of forget requests after the primary and fallback versions were captured, with all affected exact path/hash pairs explicitly revoked in the current basis;
- **a Phase V pass (`exit 0`, including `V6` `unadmittedFreeText = 0`, `V7` `missingRequired = 0` with same-path `K_active` fallback enforcement, and full §3 checks) in the same session on `-Version <target>` (plus explicit operator-named `-FallbackVersions` for same-path `K_active` entries only), copying only the in-memory `V5`/`F_sup` buffers;**
- if a required path has `unrestorableRequired` across all retained versions (`0` same-path physical copies exist anywhere), `Phase V` returns `exit 9` and manual restore of that version set is **blocked** until the operator explicitly authorises partial recovery with full awareness of the missing path.

A version (or fallback version) that fails `V1`–`V7` cannot meet this precondition.

## 10. Setup-round fixtures (synthetic trees only, never live memory)

**Snapshot definitions:**
- **Tree hash:** the SHA-256 of the sorted `path|sha256` list of all files under a folder (by default `versions\`), taken before and after.
- **Root snapshot:** the SHA-256 of the sorted list of every directory path plus every `path|sha256` file entry under the fixture backup root (the isolated harness's data root). It includes `claims.log`, `runs.log` and `run.lock`, and whether each one exists, plus an explicit I/O probe count (`backupRootReads`, `backupRootWrites`).
- **Counter scope.** Attribute operations by child process tree and exact directory boundary (root itself or a descendant). Start before the production child loads its entry script and end at process exit. Count data-root opens, reads, stats and enumerations, and all writes including create/delete even when undone. Count code loads in the local sibling separately; its name shares a string prefix with the data root. An unchanged tree hash alone cannot prove zero I/O. `bufferWrites` counts writes of a rejected buffer. `restoreTargetWrites` includes target creation. NamesOnly counts source-payload opens separately from sibling script and outside-root basis reads.
- **Entries left:** children under `pending\` or `restore-tests\`, or files in a restore target, after the run ends.
- **Version delta:** `count(versions\ after) − count(versions\ before)` for one serialized mutation interval. For F55(h), snapshot immediately after B releases the lock and before A resumes, then after A releases it.
- **Synthetic basis.** Keep one current capture grant per path. In a moving-source fixture let C1 repeatedly return approved A and the post-stage C5 return different B. C5 hashes and discards B. Stable attempts return approved bytes on both reads. An unreviewed C1 buffer still fails admission. Start root I/O counters at child invocation and include lock creation, claims, staging, rename, deletes, cleanup and all logging. Exclude fixture preparation and independent read-back.

Rows specify expected process `(exit, published)` outcomes. The reconciler may separately report unknown. Every pre-commit failure leaves `versions` unchanged. Earlier origin labels refer to frozen r7. Sections 15–17 map the findings to their isolated cases.

| # | Fixture | Expected | Origin |
|---|---|---|---|
| F1 | First run, Notes empty in the source | (3,0) at R3; backup root `0` reads/`0` writes (`logWritten=0`) | r1-4 |
| F2 | `team-memory.json` absent | (3,0) at R3; backup root `0` reads/`0` writes (`logWritten=0`) | r1-8 |
| F3 | Valid UTF-8 root JSON, no content hit, stable invalid JSON in normal and full dry-run modes | Both exit (3,0) at R4 C3b after the verification reread, zero backup-root I/O and zero run-log lines | r1-8, R4-R2-2 |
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
| F20 | Run `-DryRun -NamesOnly` on synthetic candidate names only. Use the minimal F25 tree and its synthetic outside-root basis. Under one pinned `memory/` add two file names (`sample.db.md`, `readme.txt`) and two directory names (`threads`, `archive`). | Expect (6,0) with `deniedInScope=1`, `offAllowlist=1`, `excludedDepth.threads=1`, `excludedDepth.other=1` and `logWritten=0`. From child launch to exit require each count independently: host-live memory directory enumerations=0, metadata reads=0, file opens=0; fixture source body opens=0; isolated backup-root reads=0, writes=0. Account for attempted access, including failures, using §10 counter scope without probing the live tree. | r1-1, RI-1, OQ5, r9 item 3 |
| F21 | Note named with a synthetic K2 shape, clean body | (2,0) at R2; backup root `0` reads/`0` writes (`logWritten=0`) | r1-2 |
| F22 | `-DryRun` on a fixture tree | counts printed, `guard5=notEvaluated`; backup root `0` reads/`0` writes (root snapshot unchanged) | r1-2, RI-1 |
| F23 | Note body with a synthetic no-digit bearer value of 30 characters | (2,0), class S4 ≥ 1, K4 = 0 | r1-3 |
| F24 | Function test of `Test-PublishSet`: `S` has one `memory/` note and one `memory/log/` note; the manifest and staging both omit the log note | mismatch; end-to-end with the same fault injected into staging: (9,0) | r1-4 |
| F25 | Minimal complete tree: ten pinned MEMORY.md files, root team-memory.json, one top-level note p, no log folders. Approve exactly these 12 file paths and raw digests. In a separate control add one empty allowed memory/log directory. Also exercise the original populated-log case with one additional approved log note. | Minimal: 12 file grants, 21 DS directories, intersection empty. W7 and W8 pass, backup (0,1), standalone V1–V7 and restore exit 0 with 12 verified files, 21 directories, missingRequired=0, fallbackSupplied=0. Empty-log variant passes with 12 files/22 directories; populated-log variant passes with 13/22. In each case staged and restored walks equal dirs, with zero directory byte-grant lookups. | DS, r8 finding 2 |
| F26 | Previous notes 10, current 5, and separately current 4 | (0,1) and (3,0) | r1-4 |
| F27 | Version whose payload body holds a synthetic positive, with length and hash equal to the manifest | Phase V exit 9, 0 target entries; manual-restore precondition not met; clean control exit 0 | r1-5 |
| F28 | `manifest.json` replaced by a directory, and separately by a junction | Phase V exit 9, no target | r1-5 |
| F29 | Retention with the clock fixed at T = `2026-12-31T12:00:00Z`; complete versions created at `20261224T120000Z` (7 d), `20261223T130000Z` (8 d − 1 h), `20261223T120000Z` (8 d), `20261201T120000Z` (30 d), `20261130T120000Z` (31 d); separate daily case: seed the 31 complete stamps 1..31 days before `T`, change reviewed content, and let W10 at `T` publish the day-0 version before P2 | 5-stamp deletions: **0,0,1,0,1**; 32-day daily schedule check keeps **`8` (`0..7` d) + `23` (`8..30` d) = `31` versions** and deletes `31` d | r1-6, RI-6, R4-R2-3 |
| F30 | Content unchanged for 31 days, two complete versions on the same UTC day 31 days ago | (0,1); SHA-256 of `M` = staged `manifest.json` = published `manifest.json`; published `refresh=true`; then versions older than 30 days = 0 | r1-6, RI-3 |
| F31 | As F30, but the refresh drill (W9) is forced to fail | (9,0), no pruning, tree hash unchanged, `overdue=2` logged in `runs.log`, 0 entries left | r1-6 |
| F32 | Process killed after the staging folder is created | next run: that `p-` folder removed; `pending\foo` and an unclaimed `p-…`-shaped folder untouched; `foreignPending=2`; tree hash unchanged | r1-7 |
| F33 | Process killed after the drill folder is created | next run: that `d-` folder removed; `restore-tests\bar` untouched; `foreignDrill=1`; tree hash unchanged | r1-7 |
| F34 | A note with invalid UTF-8, stable on re-read | (8,0), 0 entries left, `1` `exit=8` line in `runs.log` | r1-8 |
| F35 | Unchanged content plus an extra GUID folder | (6,0) | r1-8 |
| F36 | `Select-String -SimpleMatch '$deny ='` over the three `D:\omb-memory-backup-bin\` scripts | exactly 1 hit, in `WS3-Gates.ps1` | r1-1 |
| F37 | One note changes during attempts 1 and 2, then stays stable | accepted on attempt 3; `skipped` empty; (0,1) | fix 2 |
| F38 | Depth: `memory\x.md`, `memory\log\y.md`, `memory\threads\t.md`, `memory\a\b.md`, `memory\a\log\d.md`, `memory\log\z\c.md` | only `x.md` and `log/y.md` staged; `excludedDepth.threads=1`, `excludedDepth.other=2` (`a`, `log/z`); those three folders never entered; (0,1) | fix 4, OQ5 |
| **F39** | **Task read-back after registration (§7) + verbatim manual-command execution on changed synthetic input** | `1` trigger, `StartBoundary` ends in `T20:00:00Z`, `DaysInterval` `1`, `NextRunTime` is `03:00` Jakarta, task action passes `-Trigger scheduled`; invoking the §7 manual command **verbatim** (`& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File D:\omb-memory-backup-bin\Backup-BotMemory.ps1 -Trigger manual` inside the isolated setup/sandbox test against changed reviewed synthetic input) parses with `0` errors, publishes `(0,1)`, and writes `trigger=manual` + identical `runId` across stdout, `manifest.json`, and `runs.log`; invoking the scheduled-action command writes `trigger=scheduled`; both contend on `run.lock` (`F19`). Read back the exact sibling action and working directory, §6 ACLs and 3/3 installed file hashes, with both children loading the same pinned gate there. Use distinct increasing successful stamps and changed reviewed inputs for the two triggers. In separate isolated pre-launch controls change one installed byte or grant the limited token write access: verification rejects each, children started=0, task enabled=0 | fix 1, D 1, R4-R1-3, R4-R2-1, **R5-R1-2** |
| F40 | With a complete prior version `V_0` already in `versions\`, one `MEMORY.md` is rewritten on every read | backup returns `(6,1)`; the changing `MEMORY.md` is in `skipped`; §5 rule 1 passes; `unrestorableRequiredCount=0`; composite `Restore-Drill.ps1 -Version V_1 -FallbackVersions @(V_0)` passes (`exit 0`, `fallbackSupplied=1`), whereas standalone `Restore-Drill.ps1 -Version V_1` (without `-FallbackVersions`) **fails with `exit 9`** (`missingRequired=1`) | fix 2, R4-R1-2 |
| F41 | Every candidate rewritten on every read | (5,0), 0 entries left, tree hash unchanged | fix 2 |
| F42 | One note gives a torn read: invalid UTF-8 on attempt 1, valid on attempt 2 | accepted on attempt 2, (0,1), no exit 8 | fix 2 |
| F43 | Fixture backup root with no `run.lock` and a claimed interrupted `p-` folder (open claim in `claims.log`, partial payload); run `-DryRun -NamesOnly`, then `-DryRun` | both: root snapshot unchanged (`backupRootReads=0`, `backupRootWrites=0`); `run.lock` not created; the claimed folder still present; `-NamesOnly` body opens = 0 | RI-1, **R5-R1-3** |
| F44 | Starting from the 21-directory F25 tree, remove each required directory (a) from the walk only, (b) from walk and manifest. Insert each of workspaces/<id>/other, workspaces/<unlisted GUID> or top-level extra (c) in the walk only, (d) in both. Independently add memory/threads and memory/log/deeper below a pinned workspace to both. | Test-DirSet rejects 21/21, 21/21, 3/3, 3/3 and both deep cases. For each malformed restore input Phase V exits 9, target writes=0. A post-W7 physical-only staging mismatch fails W8 reconciliation (9,0). A matching allowed memory/log in walk and dirs passes with zero directory grants. | DS, OQ5, r8 finding 2 |
| F45 | Normal content change, newest version 1 day old | (0,1), published `refresh=false`, SHA-256 of `M` = staged = published | RI-3 |
| F46 | Commit-point injection, versions `before` = 2: (a) W9 drill fails; (b) P1 `claims.log` append fails; (c) P2 pre-prune Phase V fails; (d) P2 deletion fails after one prune; (e) no fault, one prune | (a) (9,0), delta 0; (b) (1,1), delta 1; (c) (9,1), delta 1, nothing pruned; (d) (1,1), delta 0, one `pruned` line; (e) (0,1), delta 0, one `pruned` line. In all five cases `P3` writes `1` `runs.log` line with `runId`, delta = `published − pruned`, and the published version exists | RI-4 |
| F47 | Uninstall (§11) on a fixture root holding F32's and F33's foreign items (`pending\foo`, an unclaimed `p-…`, `restore-tests\bar`) plus one owned `p-` and one owned `d-` | owned folders gone; foreign items' tree hash unchanged; `pending\` and `restore-tests\` kept because they are non-empty; the clean sibling code directory, `run.lock`, `runs.log`, `claims.log` gone; `versions\` unchanged; residue reported as `foreignPending=2 foreignDrill=1`. Control without foreign items: `pending\` and `restore-tests\` removed, data-root residue = `versions\` only. With an extra or hash-mismatched file in the sibling, keep it and its directory, report `keptBin` and verify its original tree entry | RI-5 |
| F48 | Harmless-placeholder & token-budget control: reviewed `team-memory.json` and a reviewed Markdown note containing structured and labelled credential fields set **only** to empty values and harmless placeholders (`""`, `null`, `none`, `<redacted>`, `[REDACTED]`, `<placeholder>`, `***`, `{}`, `[]`) plus token-count settings (`max_tokens: 4096`, `openai_max_token = 1024`, `max-token: 512`) | gate total `0` across all 12 classes (`K1`–`K7`, `S1`–`S5`), `Test-JsonCredentialFields = 0`, and `unadmittedFreeText = 0`; `bufferWrites` succeeds and run publishes `(0,1)` | R4-R1-1, **R5-R1-1** |
| F49 | Last restorable copy protected from `P2` cleanup: `versions\20261129T200000Z\` (`32` d old, in `E`) holds the sole physical copy of bot 1's `MEMORY.md`; `versions\20261225T200000Z\` (`6` d old, in `R_keep`) skipped bot 1's `MEMORY.md`; at `T = 2026-12-31T20:00:00Z`, bot 1's `MEMORY.md` again rewrites on every read while another note changes | W4 skips only bot 1's `MEMORY.md`; W9 composite drill passes using `20261129T200000Z`; W10 publishes `20261231T200000Z` (`published=1`); P2 step 2 (`-FallbackVersions @(20261225T200000Z) -ValidateOnly`) exits `9` because `R_keep` lacks bot 1's `MEMORY.md`; **P2 aborts cleanup (`pruned=0`, `20261129T200000Z` kept intact on disk)**, logs `pruneBlockedLastCopy=1` and `overdue=1` in `runs.log`, preserves `20261231T200000Z`, and exits `(9,1)` (delta `+1`) | R4-R1-2 |
| F50 | First-backup skip with zero prior copies anywhere: empty `versions\`; bot 1's `MEMORY.md` rewrites on every read while the other 9 `MEMORY.md` files, `team-memory.json` and notes are stable | W4 skips only bot 1's `MEMORY.md`; W10 publishes `(6,1)` with `unrestorableRequiredCount=1` and `unrestorableRequired=['workspaces/1c521d70-a826-4de9-b19e-3bbefa47df0c/MEMORY.md']` in `manifest.json` and `runs.log`; `Restore-Drill.ps1` (standalone and `-FallbackVersions AllV`) **fails with `exit 9`** (`missingRequired=1`, `0` target entries; see `F54` for combined `F50+F52`) | R4-R1-2, **R5-R1-4** |
| **F51** | Keep a prior successful run. Exercise scheduled R2 failure alone, before a successful manual run, and in the same second as a successful manual run (also exercise W1 refusal). In (c), two children of the same trigger receive `-CorrelationId ReviewSampleOnly`. Run both trigger types, with sequential and same-second starts. Child 1 succeeds and child 2 stops at R2. | Phase R root I/O = 0. Child 2 reports (2,0) with its own distinct ID. Bound stdout gives `published=0, logMissing=1, ownership=verified`. Without binding use `published=unknown, logMissing=1, ownership=undetermined`. Claim zero old or cross-trigger records. Both calls emit only `correlationProvided=true`. Search all child output streams, diagnostics, filenames and bytes under the backup and restore roots. Raw tag occurrences = 0. Omitted argument gives false. | r7 findings 3, 4 |
| **F52** | Force P3 log loss after W10. Also test a scheduled pre-commit W4 failure then a manual success, cross-trigger same-second executions, and (c) two same-trigger children reusing `ReviewSampleOnly`. In separate (c) trials, abort child 2 before W10 or let it commit V2, lose its log, then withhold its stdout from the reconciler. Use distinct stamps when both children commit. | With its stdout bound, child 2's ID and trigger give verified publication 0 before W10, or 1 with V2 afterward. A complete committed version gives `snapshotValid=1, restoreComplete=1`. Without binding both trials give `published=unknown, version=null, logMissing=1, ownership=undetermined`, zero old records claimed, other axes unevaluated. Each process's own publication stays 0 or 1. Assert zero raw-label occurrences across all F51 outputs including failure streams. | r7 findings 3, 4 |
| **F53(a–b)** | Reviewed Markdown and root JSON, followed by an unlisted harmless note name (stable and changing variants) | Reviewed input publishes (0,1). Unlisted name stops at R2 (2,0), count only, root I/O zero and name occurrences zero across all outputs. | r7 path and byte gates |
| **F53(c)** | Start with the complete clean F25 fixture. Approve root JSON with key `detail`. Before normal startup change only the key to `details`, preserving every leaf. Separately prepare an otherwise valid restore input containing that modified JSON, with length/hash updated so V5 passes. | Pattern and credential scans pass. Launch the real §7 manual child and, in a separate trial, the scheduled-action child in the isolated environment. Observe both script loads in the sibling. Each normal child exits 2 at R4 C3c before W1. `published=0, logWritten=0, backupRootReads=0, backupRootWrites=0` from process creation, including metadata, enumeration, lock, claim, staging, cleanup and P3. Root inventory unchanged. Restore V6 exits 9, `restoreTargetWrites=0` including directory creation. NamesOnly exits 0 on these approved names with zero source-payload opens and zero data-root I/O. Clean control stages the preflight buffer. Inject a post-preflight source change and require C5 to retry, skip, or subsequently fail admission. No unreviewed bytes enter staging. | r7 finding 1 |
| **F53(d–f)** | (d) Change one harmless Markdown byte, then copy reviewed bytes to another listed path with a different grant. (e) Remove the basis. (f) Modify retained bytes or revoke their grant. | (d) W4 C3c exits 2 before writing that buffer. (e) R2 exits 2, root I/O zero. (f) Restore exits 9 before target writes. | original F53 |
| **F53(g)** | At one path approve A and publish complete VA, then approve B and publish complete VB. Keep both versions and the other required files valid. With today's basis independently restore each version to a fresh target. Then revoke only (path,A), keep B current, and repeat. | Before withdrawal both exit 0, reproducing exactly A and B despite VA's older basis digest. New capture of A while B is current exits 2. After withdrawal VA exits 9, target writes zero. VB exits 0 and restores B. Fallback bytes need the same per-hash grant. The same digest at another path grants no authority here. | r7 finding 2 |
| **F54** | **Combined `F50 + F52` (first-backup skipped required file + `W10` commit + `P3` `runs.log` write failure):** empty `versions\`; bot 1's `MEMORY.md` rewrites on every read (`observedChange=true, presentAtEnd=true`) while the other 9 `MEMORY.md` files, whole-file `team-memory.json` and notes are reviewed and stable; `W9` confirms `-ValidateOnly` returns `9` and verifies `V1–V6` on the captured subset; `W10` renames to `versions\<stamp>\`; `P3` `runs.log` write is forced to fail | Single run exits `(1,1)` (`logWritten=0`) with process-generated `runId` on stdout. Three-axis reconciliation on `(runId, trigger)` reports: Axis 1 **`published=1, logMissing=1, ownership=verified`** (unbound task check -> `published=unknown, logMissing=1, ownership=undetermined`, other axes unevaluated); Axis 2 **`snapshotValid=1`** (`V1–V6` pass on `versions\<stamp>\`); Axis 3 **`restoreComplete=0`** with missing item `workspaces/1c521d70-a826-4de9-b19e-3bbefa47df0c/MEMORY.md` read from `manifest.unrestorableRequired`. Independent `Restore-Drill.ps1 -Version versions\<stamp>` (standalone and `-FallbackVersions AllV`) **still returns `exit 9`** (`missingRequired=1`, `0` target entries) | R5-R1-4, **R6-R1-c** |
| **F55(a–d)** | Isolate each case with all ten standing memories, valid root JSON and only the named notes. Keep prior versions within seven days. (a) Replace the only prior note with an unbacked changing note at a different path. (b) The prior note has four read errors and is finally present, alone and then alongside an unbacked changing note. (c) The changing prior note disappears before C7, alone and then alongside an unbacked changing note. (d) The only prior note changes bytes on each attempt and remains at its exact path. | (a,b) Publish (6,1), composite V7 exits 9, old notes supplied = 0. (c) As sole note W5 fails (3,0). With the other note publish (6,1), V7 exits 9 and supplies zero old notes. (d) W6 locates the retained copy, P2 verifies the retained set, composite V7 exits 0 with exactly one verified same-path note. Standalone V7 exits 9. | original F55 and finding 5 control |
| **F55(e–f)** | Retain a copy of the only note. Across all four attempts both successful reads, before and after staging, return identical bytes. In (e) only the timestamp changes. In (f) replace the file with identical bytes at a different file identity, without an intervening not-found result. | Both exhaust C6. Final presence true, `reason=metadata-unstable-after-3-retries`, `observedChange=false`. W5 counts the name, V3 accepts the row, W6 records the missing required note. P2 and composite V7 obtain zero old notes. V7 exits 9, zero target writes. F55(d) supplies the positive control. | r7 finding 5 |
| **F55(g)** | A retained version has note p. During capture a read returns not-found for p. Recreate p before C7 and keep another note q stable. | C7 records `vanished, presentAtEnd=true`. W5 counts p by name. W6 excludes p from both eligibility lists. V3 passes. Restore exits 0 using q, with zero old copies of p and zero p entries in the target. With p as the sole note, W5 still sees its name, W6 records it as unrestorable and composite V7 exits 9 with zero target writes. | r7 finding 6 |
| **F55(h)** | V0 holds the only note p. Run twice at distinct stamps within seven days, with all other captured files and directories stable. Run 1 sees four actual hash changes and final presence. Run 2 gets four read errors on the same p, final presence and no proved hash difference. | V1 publishes (6,1), eligibility includes p, missing list empty, composite supplies one V0 copy. For run 2, the skipped p has `presentAtEnd=true` and `observedChange=false`. W5 counts 1 visible Note, captured Notes=0, eligible Notes=0. Run 2 publishes a distinct V2 (6,1) despite equal captured hashes, directories and skipped names. Its reason is `read-error-after-3-retries`, both eligibility arrays are empty, `unrestorableRequired=[p]`. P2 uses V2, supplies zero old notes and prunes zero. Direct composite V7 on V2 with V1 and V0 available exits 9, zero old notes and zero target writes. | r7 finding 7 |
| **F55(h), reversed start/commit order** | Use the same complete V0 containing p. All stamps are within seven days. A takes T1 at R0 and waits before W1. B starts at T2 > T1, sees the changing-but-present p, commits V1 at T2, passes P2 with one eligible V0 note and releases its lock. Resume A. Independently repeat the W1 check with a fresh process stamped exactly T2. Then C starts at T3 > T2 and sees the four pure read errors, p still present. | B publishes (6,1). A acquires the now-free lock and returns (1,0), step=W1-stale-stamp, version=null, pruned=0. Exactly one flushed P3 line matches A's run ID, trigger, step and exit; stdout logWritten=1. For A: W2, claims, stage creation, W10 and P2 each run 0 times. The version names/tree hash and claims bytes measured after B are unchanged, V1 remains latest. The equal-stamp process gives the same receipt under its own distinct ID. F19's held-lock trial still exits 4, logWritten=0. For C, W5 counts the still-present read-error p as 1 Note. Its fallback eligibility is 0. C publishes V2 (6,1) at T3. Versions in order are exactly V0, V1, V2. V2 has no eligible paths or notes, unrestorableRequired=[p]. P2 selects V2, old notes supplied=0, pruned=0. Composite V7 with V1 and V0 offered exits 9, old notes=0, target writes=0. | r8 finding 4 |
| **F55(h), repeat V2 at T4** | Following C at T3, start a fresh run at T4 > T3 under the same seven-day window for V0, V1, V2 and T4. Repeat V2's captured `(path, sha256)` set, directory set and skipped tuples exactly: p remains the sole Note, has four pure read errors and is present at C7. Keep the same reviewed basis. | W5 visible Notes=1. Both eligibility arrays are empty, `unrestorableRequired=[p]`, count=1. Under W1 the W6 V1–V6 comparison selects V2; all six canonical components match. `changed=false`, `refresh=false`. Expect (6,0), version delta=0, pruned=0, old copies of p supplied=0. Versions remain exactly V0, V1, V2. P2 checks V2 with no expired candidates. Separately run public composite `-ValidateOnly` on V2 with V1 and V0 offered: exit 9, old copies of p supplied=0, restore-target writes=0. | r9 items 1–2 |
| **F55(i)** | Seed a recent complete version with two approved top-level notes p and q. Keep q and all ten standing files and root JSON stable. For p return four generic read errors, never not-found and never a differing successful digest. After attempt 4 remove p before the successful C7 name-only listing. Retain its old physical copy. | W5 sees just q as a Note (1 of 2 meets the 50% guard). Publish (6,1). In manifest and P3, the p tuple is exactly `vanished-at-final-listing\|4\|false\|false` after its path. Both eligibility arrays and unrestorableRequired are empty. Captured p entries=0. V3 passes. Standalone and composite with the old version both exit 0, restore the verified q, fallbackSupplied=0, old p supplied=0 and target p entries=0. F55(b) retains the finally present read-error control; F55(c) retains the proved-change/finally-absent control. | r8 finding 3 |

## 11. Uninstall and rollback (Role 1 item 5 on r2)

1. Run `Disable-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup'`. Wait until its state is not `Running` and `run.lock` opens exclusively. Keep that handle until step 6.
2. Run `Unregister-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup' -Confirm:$false`.
3. Verify that `Get-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup' -ErrorAction SilentlyContinue` returns nothing.
4. **Inventory before deleting anything** (read-only):
   - inventory the separate installed script directory `D:\omb-memory-backup-bin\` by exact path and SHA-256 for regular files; preserve foreign or unsafe entries without following links;
   - every child of `pending\` and `restore-tests\`, classified with the same `Test-Owned` as §4.3 into **owned** and **foreign**;
   - every other child of the root, classified as **foreign-root** unless it is `versions\`, `pending\`, `restore-tests\`, `run.lock`, `runs.log` or `claims.log`;
   - `versions\` names and count, and the access-list entries the setup granted.

   Record the tree hash of each foreign item and of `versions\`.
5. **Delete owned children only.**
   - Use the §4.3 deletion: entry-by-entry reparse checks, never following a link.
   - Foreign children and foreign-root items are never opened for writing, renamed or deleted.
   - This step runs while `claims.log` still exists, because ownership is read from it.
6. **Delete setup files.**
   - In the exact sibling script directory remove only the three known direct-child names whose regular default-stream file and SHA-256 match the reviewed install record. Keep a modified file, foreign name or unsafe entry and report `keptBin=N`.
   - Delete `run.lock` (after closing the step 1 handle), `runs.log` and `claims.log`.
   - Prove the canonical path and each ancestor safe for its specific root. Restrict code-file cleanup to direct children of `D:\omb-memory-backup-bin\`. Restrict data cleanup to authorized paths below `D:\omb-memory-backup\`. A shared textual prefix does not establish containment.
7. Remove the inventoried sibling script directory, and the data-root `pending\` and `restore-tests\` directories, with non-recursive deletes only if each is empty and structurally safe.
8. `versions\` is deleted only on Ryan's explicit go. The root itself is removed only if it is then empty.
9. **Verify the residue honestly.** Inventory the data root and separate script directory independently using the same literal-path, link-safe walk. Record an absent root as absent. The residue must be exactly the following, and the setup or rollback report states each count:
   - `versions\` with the inventoried names and an unchanged tree hash (unless removal was authorised);
   - every foreign and foreign-root item from step 4, with its tree hash unchanged;
   - their parent folders;
   - separately, any kept entries in the sibling script directory and their unchanged safe-file hashes.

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

The process's own `published` is 1 exactly after successful W10 rename and 0 beforehand. Later failures preserve it. For a normal run that reaches W6, `changed || refresh` selects W7–W10. When both flags are false, W6 skips W7–W10 and P1 and proceeds to P2. The table below covers the process. Reconciliation without an independent instance binding always returns `published=unknown, version=null, logMissing=1, ownership=undetermined`, with no attributed integrity or restore result.

| Code | Meaning | Where it can arise | `published` | `runs.log` line written by this run? |
|---:|---|---|---|---|
| 0 | OK, no coverage gap | end of normal or dry run | 1 if W10 commits, otherwise 0 (including dry runs) | Yes (`P3`), except `0` in `-DryRun` |
| 1 | Invalid args, disallowed `-RunId`, or invalid `-CorrelationId` (`R0`); under-lock `W1-stale-stamp` or `W1-inventory` rejection; `W10` rename failure; `P1` release-append, `P2` deletion or `P3` `runs.log` write failure; unexpected error | `R0`, under-lock `W1`, `W10`, `P1`–`P3` | `0` at `R0`/`W1`/`W10`; **`1`** at `P1`–`P3` if `W10` succeeded (`0` if W6 skips W10) | **No** at `R0` (pre-root) or when `P3` write itself fails (`logMissing=1`); **Yes** at under-lock `W1`, `W10`, `P1`, `P2` |
| 2 | Backup-side content, credential-field, manifest-safe-source, or free-text admission gate failure (`K1`–`K7`, `S1`–`S5`, `Test-JsonCredentialFields`, `Test-ManifestSafeSources`, `Test-FreeTextAdmission`) | `R2`, `R4`, `W4 C3a`, `W4 C3b`, `W4 C3c`, `W7`, `W8` | 0 | **No** at `R2`/`R4` (backup root `0` reads/`0` writes, `logMissing=1`); **Yes** at `W4 C3a`–`C3c`, `W7`, `W8` |
| 3 | Required set: absent file or folder, `team-memory.json` not JSON after `C3a` = 0 (stable), Notes = 0, count guard | `R3`, `R4`, `W4 C3b`, `W5` | 0 | **No** at `R3`/`R4` (backup root `0` reads/`0` writes, `logMissing=1`); **Yes** at `W4 C3b`, `W5` |
| 4 | `run.lock` held by another instance | `W1` | 0 | **No** (`W1` refuses to touch `runs.log` without `run.lock`; `logMissing=1`) |
| 5 | Every candidate file skipped (`S` empty); in `-DryRun`, every candidate would be skipped | `W5`, `R4` | 0 | **No** at `R4`; **Yes** at `W5` |
| 6 | No step failed, with coverage gaps (`skipped` > 0, `unknownWorkspaces`, `deniedInScope`, `offAllowlist`, `unrestorableRequiredCount` > 0) | end of normal or dry run | 1 if W10 commits, otherwise 0 (including dry runs) | Yes (`P3`), except `0` in `-DryRun` |
| 8 | Stable decode error, invalid/corrupt `approved-content-basis.json` structure (`R2`), staging write fault (`W4 C4`, `W7` re-read), regex timeout, structural reject | `R1`–`R4`, `W4 C2`/`C3a`/`C3b`/`C4`, `W7` | 0 | **No** at `R1`–`R4` (backup root `0` reads/`0` writes); **Yes** at `W4`, `W7` |
| 9 | Reconcile (`W8`), pre-publish drill (`W9`), any restore-side content/free-text/missing-required failure (`§9 V1`–`V7`, `Phase W`), or `P2` pre-prune same-path restorable-set / last-copy protection (`pruneBlockedLastCopy=1`) | `W8`, `W9`, `P2` | `0` at `W8`/`W9`; **`1`** at `P2` if `W10` succeeded (`0` if W6 skips W10) | **Yes** (`P3`) |

- **Precedence.** The first failing step in §4 order sets the code. Code 6 applies only when no step failed. `excludedDepth` and `addedDuringRun` are counted but never set a code.
- **Run record (`runs.log`), unique `runId` attribution, and exact boundary on "one line per run" (`signoff-r4-role1.md` item 4; `signoff-r5-role1.md` items 3 & 4).**
  - Every normal run that acquires `W1` `run.lock` and whose `P3` write succeeds appends **one** run line to `runs.log` (UTF-8, LF, safe source `S-Meta` only), whether the run succeeded (`0`, `6`) or failed under the lock in `W1`–`P2` (`1`, `2`, `3`, `5`, `8`, `9`).
  - **Exact exit paths that write `0` lines to `runs.log` (and how each is attributed and verified):**
    1. **Dry-run modes (`-DryRun`, `-DryRun -NamesOnly`):** read-only by design; `0` reads and `0` writes on `D:\omb-memory-backup\`; verified by stdout summary line (`runId`, `trigger=dryrun`), `$LASTEXITCODE`, and unchanged root snapshot (`F20`, `F22`, `F43`).
    2. **Phase R failures in a normal run (`R0` exit `1`; `R1` exit `8`; `R2` exit `2` or `8` including unlisted note paths `unapprovedPathCount > 0`; `R3` exit `3`; normal R4 hard JSON preflight exit `2`, `3` or `8`):** forbidden by `RI-1` from performing **any** read or write under `D:\omb-memory-backup\`; verified by counts-only stdout (`runId`, `trigger`, `unapprovedPathCount`, `logWritten=0`, zero filenames), process exit code or task `LastTaskResult`, `0` backup-root I/O, and per-process `(runId, trigger)` attribution rejecting prior logs, cross-trigger runs, and same-trigger runs reusing `-CorrelationId` (`F51`, `F53b`).
    3. **`W1` lock refusal (`exit 4`):** forbidden from writing `runs.log` without `run.lock`; verified by stdout (`runId`, `trigger`, `step=W1`, `exit=4`, `logWritten=0`) and process/`LastTaskResult` exit `4`, never crediting the lock-holder's log or version to the refused run (`F19`, `F51b`).
    4. **`P3` `runs.log` write failure (`exit 1` with `logWritten=0`) or forcible OS termination before `finally`:** reconciled across the three axes in §4.2: when `expectedRunId` was captured directly from **that specific process instance's stdout** and `(expectedRunId, expectedTrigger)` matches `versions\<stamp>\manifest.json`, Axis 1 reports `published=1, logMissing=1, ownership=verified`, Axis 2 runs `§9 V1–V6` (`snapshotValid`), and Axis 3 runs `§9 V7` (`restoreComplete` + `manifest.unrestorableRequired`); **whenever task/execution instance and `runId` cannot be bound independently (including `Get-ScheduledTaskInfo` checks without captured child stdout `runId`), reconciliation reports `published=unknown, version=null, logMissing=1, ownership=undetermined` and never claims any old, concurrent, or `correlationId`-matching record (`F52`, `F54`, `F32`, `F33`)**.
  - **Fields in each `runs.log` run line (`S-Meta` only):**
    - `runId` (`r-<stamp>-<trigger>-<hex16>`, minted per process at `R0`), `correlationProvided` (boolean only), `utc` (`<stamp>`), `trigger` (`scheduled` or `manual`), `phase` and `step` of the disposition, `exit`, `published`, `version` (stamp or null), `refresh`, `attempts`, `admissionBasisSha256`;
    - class counts, gate counts (`K1`–`K7`, `S1`–`S5`, `unapprovedPathCount`, `unadmittedFreeText`, total, errors), `manifestGate`, `excludedDepth.threads`, `excludedDepth.other`, `addedDuringRun`, `removedSincePrevious`, `overdue`, `pruneBlockedLastCopy`, `foreignPending`, `foreignDrill`, `pruned` count;
    - `skippedCount`, `skipped` (`<relative path>|<reason>|<attempts>|<observedChange>|<presentAtEnd>`, sorted by path), `fallbackEligiblePaths`, `fallbackEligibleNotes`, `unrestorableRequiredCount` and `unrestorableRequired` (sorted unbacked required relative paths).
  - `runs.log` also gets one `pruned <stamp> by <runId>` line per deletion (`§4 P2`).
  - **Approved-path guarantee on logged names (`signoff-r6-role1.md` fix `(b)`):** the only file names in `runs.log` are the relative paths in `skipped`, `fallbackEligiblePaths`, `fallbackEligibleNotes`, and `unrestorableRequired`. **Every such path has already matched an attested entry in `approved-content-basis.json.files` (`Test-ApprovedPathList`) at `R2`** in addition to `$allowedFile`, `¬$deny`, §2 structural rules, and `$gate`; an unlisted note path stops the run at `R2` (`logWritten=0`) before that name can ever be written to `runs.log`, `manifest.json`, or `D:\omb-memory-backup\` (`F53b`).
  - No memory text, no other file name and no exception text is written.

**Failure matrix (per-file and run outcomes).**

| Situation | What the run does | Recorded | Exit, published |
|---|---|---|---|
| Non-required file actually changing after 3 retries and still present at `C7` (with ≥ 1 stable Note in `S`) | Skipped (`observedChange=true, presentAtEnd=true`), staged copy deleted, run continues | `skipped` entry `<path>\|changing-after-3-retries\|4\|true\|true` in `runs.log` and in the new `manifest.json` if W10 commits | 6 if no step fails. `published` follows W10. |
| Four pure read errors, p still present in the successful C7 listing | Record read-error-after-3-retries. W5 counts p by name. W6/P2/V7 supply zero old p copies. | `<path>\|read-error-after-3-retries\|4\|false\|true`. Apply W6's required-set test with the remaining captured or eligible paths (F55b, h). | 6 if guards pass and no step fails. `published` follows W10. |
| Four exhausted attempts with no read-time not-found, p absent in the successful C7 listing | C7 overrides the provisional C6 reason. W5 omits p; both eligibility arrays exclude it. Preserve observedChange from actual source hashes. | `<path>\|vanished-at-final-listing\|4\|false\|false` for pure read errors or metadata-only instability; `<path>\|vanished-at-final-listing\|4\|true\|false` for proved byte change. F55(i) restores q only; F55(c) covers prior byte change. | (3,0) if W5 fails. With guards passing and no step failure, exit 6. `published` follows W10. |
| For a missing required `MEMORY.md` or `team-memory.json`, its path is in C7's `fallbackEligiblePaths` and has a physical `V1–V6`-valid copy at the exact same relative path in `R_keep`. When `S` has zero Notes, the Note requirement is satisfied if at least one C7 `fallbackEligibleNotes` path has such a copy in `R_keep`. | W6 checks the full V7 required set using the capture and fallback copies across `versions\\`. If W6 takes W7–W10, W9 selects its drill using the global gap count. P2 checks the full retained set under V7. | Record `skipped` and both C7 eligibility arrays. Record `unrestorableRequiredCount=0` only when the full W6 required-set check passes (F40, F55(d)). Record any remaining missing paths under the shortage rule below. | 6 if no step fails. `published` follows W10. |
| P2 finds a required item unsatisfied under V7 with `R_keep`, and `E` holds its last qualifying same-path copy under C7 and V1–V6 | If W6 takes W7–W10, W10 commits the current snapshot after W9 passes. P2 blocks pruning (`pruned=0`) to keep the last same-path copy. | `pruneBlockedLastCopy=1`, `overdue=N`, `skipped` entry (`F49`) | 9 on the P2 block. `published` follows W10. |
| A required `MEMORY.md` or `team-memory.json` missing from `S` fails either C7 `fallbackEligiblePaths` membership or the exact same-path physical `V1–V6` copy check across `versions\\`. This row also applies when `S` has zero Notes and no C7 `fallbackEligibleNotes` path has such a copy across `versions\\`. | Preserve the per-file skip and disqualify ineligible or removed notes. W6 selects W7–W10 for `changed` or `refresh`. If both flags are false, skip W7–W10 and P1 and go to P2. Public standalone and composite `Restore-Drill.ps1` on a snapshot with this shortage fail V7 with exit `9` and zero target writes. | `unrestorableRequiredCount=N`, `unrestorableRequired=<exact paths>` in `runs.log` and in the new `manifest.json` if W10 commits (`F50`, `F55(a–c, h)`). | 6 if the backup has no step failure. `published=1` on a successful W10 commit and `published=0` when W6 skips W10. |
| **Combined `F50 + F52`: first-backup required skip commits at `W10`, then `P3` `runs.log` write fails** | **`versions\<stamp>\` stays published; 3-axis `(runId, trigger)` check reports `published=1, logMissing=1, snapshotValid=1, restoreComplete=0` + `manifest.unrestorableRequired`; standalone/AllV drill exits `9`** | **stdout (`runId`, `published=1`, `logWritten=0`, `unrestorableRequiredCount=1`); `manifest.json` (`F54`)** | **1, 1** |
| **Unapproved source-nameable note path at `R2` (`Test-ApprovedPathList`)** | **Report integer count `unapprovedPathCount` only and stop in Phase R before writing that name anywhere (`0` backup-root I/O)** | **counts-only stdout (`unapprovedPathCount`, `logWritten=0`); `0` occurrences of name in backup dir, `manifest.json`, `runs.log`, `claims.log`, stdout (`F53b`)** | **2, 0** |
| Missing basis or failed exact-byte grant | Missing basis fails R2. Pre-existing root JSON change fails R4, zero backup-root I/O. Markdown mismatch at W4 stops before writing that buffer and follows P3. W8 repeats capture admission. | Counts-only stdout for Phase R, run record if lock acquired and P3 succeeds | 2, 0 |
| File changed mid-copy across reviewed revisions, stable on retry 1–3 | Accepted on that attempt | `attempts` total | 0 (or 6 for another gap) if no step fails. `published` follows W10. |
| Torn read (UTF-8 decode fails at `C2`, or JSON parse fails at `C3b` after `C3a` = 0, and source re-read differs) | Treated as a changed file: retry via `C6`, then skip if all 4 attempts fail | as above | as above |
| Malformed root JSON with a content hit | C3a precedes parse and retry, including in normal preflight | Counts-only R4 summary and `logWritten=0` on preflight failure | 2, 0 |
| Read reports not-found | Skip immediately. C7 records actual final visibility. If reappeared, W5 counts the name and V3 accepts `vanished, presentAtEnd=true`. This path supplies zero captured or older bytes. | `skipped` with actual attempt count and evidence (F55g) | 6 if guards pass and no step fails. `published` follows W10. |
| Required path still absent at C7 | W5 fails the required-set guard | Counts in run log, or stdout only if already absent at R3 | 3, 0 |
| Every candidate skipped | Nothing to publish; own staging removed | `skipped` entries in `runs.log` | 5, 0 |
| File added after enumeration | Not in this version | `addedDuringRun` | unaffected |
| Folder deeper than `memory/` or `memory/log/`, including `memory/threads/` | Never entered | `excludedDepth.threads` / `.other` | unaffected |
| Content or credential-field gate hit at `R2` (path name) | Fail closed in Phase R; backup root `0` reads/`0` writes | stdout (`runId`, `logWritten=0`), task `LastTaskResult` (`F21`, `F51`) | 2, 0 |
| Content or credential-field gate hit at `W4 C3a`/`C3b`, `W7` or `W8` | Fail closed (`bufferWrites=0` at `C3a`/`C3b`/`W7`); own staging removed; versions untouched | gate counts in `runs.log` (`F9`) | 2, 0 |
| Content hit, unadmitted/modified free text, or missing same-path required file inside a restore (`§9 V1`–`V7`, `Phase W`) | Fail closed; `0` target entries in Phase V | drill counts (`F14`–`F18`, `F27`, `F40`, `F50`, `F53e`, `F54`, `F55`) | 9; 0 before commit |
| Stable decode error or invalid basis structure | Fail; own staging removed (or pre-root if in Phase R) | counts | 8, 0 |
| `W10` rename fails | Nothing replaced; own staging removed | counts in `runs.log` | 1, 0 |
| W1 held; R0 stamp is at or before the newest committed stamp | Skip W2–W10 and P1/P2; zero claims, zero staging, zero publication, zero pruning. Release only after P3. | One local P3 line with matched run ID/trigger, phase=W, step=W1-stale-stamp, exit=1, published=0, version=null, pruned=0; stdout logWritten=1 on successful flush (F55h). | 1, 0 |
| `P1` `claims.log` append or `P2` deletion fails after `W10` | Published version stays in `versions\`; `P3` writes `runs.log` | `runs.log` (`published=1`, `F46b/d`) | 1, 1 |
| `P3` `runs.log` write fails after complete `W10` | Published version stays in `versions\`; 3-axis `(runId, trigger)` check confirms `published=1, snapshotValid=1, restoreComplete=1` | stdout `logWritten=0`; daily check flags `logMissing=1` (`F52`) | 1, 1 |

- **F12 conflict with r2 resolved.** r2's F12 expected a whole-set restart. r4–r7 has no whole-set restart, so F12 publishes without the added file and counts it as `addedDuringRun`.
- **Default reader (`signoff-r4-role1.md` item 4; `signoff-r5-role1.md` items 3 & 4; `signoff-r6-role1.md` fix `(c)`).** He checks `Get-ScheduledTaskInfo` (`LastRunTime`, `LastTaskResult`), `runs.log`, and `versions\` at the first project check of each day — **matching runs strictly by process-generated `(runId, trigger)` (never using a caller-reusable `correlationId`, never using `(trigger, time window, exit code)` heuristics, never crediting a `trigger == 'manual'` record to `scheduled`, and never claiming an older or concurrent same-type `runs.log` line or version for another run)**:
  - He reports any of these to Ryan (OQ4):
    - a non-zero `exit` in `runs.log`, a non-zero `LastTaskResult`, `unapprovedPathCount` > 0, or `unadmittedFreeText` > 0 (new/edited memory path or whole-file bytes awaiting review into `approved-content-basis.json.files`);
     - `published=unknown, version=null, logMissing=1, ownership=undetermined` whenever execution and ID lack independent binding. Never count unknown as zero. A bound process missing its log uses the three axes in §4.2.
    - any `skipped` entry, **`unrestorableRequiredCount` > 0** ("required path not yet restorable"), or **`pruneBlockedLastCopy=1`**;
    - `excludedDepth` different from the previous run;
    - `overdue` > 0 or `foreign*` > 0;
    - a broken publication/reconciliation rule (§4.2) or `snapshotValid=0`;
    - no fully verified (`exit=0`, `logMissing=0`, `snapshotValid=1`, `restoreComplete=1`, `unrestorableRequiredCount=0`) run in the last 26 h (one daily run plus 2 h).
  - The same file appearing in `skipped` on 2 runs in a row is reported as a stuck file.

## 14. Enablement and verification boundary

- Setup requires Role 1 and Role 2 to approve the exact same hash in the same round, clearance from He and Ryan, and Ryan's confirmation of the ten-workspace plus root-JSON scope (`decisions-ryan-2026-12-02-r3.md`, lines 8–9, SHA-256 `9FB917745230CDB3D1775D516FCCDB931EF20E1583C9FDEFFDB18A9F34C07D61`). In the locked decisions, D1's three chiefs apply to the step 1.0 memory test and D3 requests bot-memory backup. If Ryan narrows scope, revise the design before setup.
- **Setup order:**
  1. Write `WS3-Gates.ps1`, `Backup-BotMemory.ps1`, `Restore-Drill.ps1` and the reviewed `approved-content-basis.json` in `artifacts\ws3-bot-memory-2026-12-02\backup\`, using §3 basis schema 2, then review and hash-pin them.
  2. Run all §10 synthetic fixtures (`F1`–`F55`, including `F39` verbatim `& "$env:SystemRoot\..."` manual invocation on changed synthetic input) in an isolated temp harness before creating either host directory. F20 uses only synthetic candidate names and must pass all six I/O counters in its row. Give the isolated harness its own D: namespace with the same two absolute sibling paths so F39/F53(c) exercise the exact production entry points against synthetic inputs.
  3. Prepare the local data root and its empty `versions\` directory under the §6 data ACL. Install the three hash-pinned scripts in the separate `D:\omb-memory-backup-bin\` directory, leaving the reviewed basis at its repository path. Verify both ACLs, canonical containment, all three installed hashes and the two launch paths under §§6–7.
  4. Register `OpenMausBot-MemoryBackup` disabled (`-Trigger scheduled` in the task action).
  5. After isolated acceptance and with the §14 clearances, run the live `-DryRun -NamesOnly` inventory as a separate setup operation. Require zero live source body opens, zero backup-root reads and zero backup-root writes. Review non-zero inventory counts before enablement. Handle live candidate content review for `approved-content-basis.json` separately from NamesOnly and run the read-only `-DryRun` probe with zero backup-root reads and writes.
  6. Run the first live backup via the verbatim §7 manual command (`& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File D:\omb-memory-backup-bin\Backup-BotMemory.ps1 -Trigger manual`), then run the standalone §9 drill (`Restore-Drill.ps1 -Version <firstVersion>`, which must exit `0` with `unadmittedFreeText=0` and `missingRequired=0`).
  7. Enable the scheduled task and verify read-back (`F39`).

**Draft verification boundary.** F1–F55 are acceptance specifications for later isolated execution against reviewed scripts. This draft authorizes no live reads, backup or restore, installation, task registration, provider changes or external copies. Historical checks and decision traces are in the pinned r7 §§14–20. They describe that earlier revision only.

## Open questions (default applies until answered)

- **OQ1** Off-machine option (§12). Default: none, local only.
- **OQ2** Restore administrator identity (§6). Default: the run account only.
- **OQ3** Execution policy `Restricted` or `AllSigned` (§7). Default: stop at setup and report.
- **OQ4** Who reads failures (§13). Default: He's daily first check.
- **OQ5** Answered by He's scope ruling (§1 and frozen r7 §17).

## 15. R7 finding-to-fixture map

| R7 finding | Retained rule in r9 | Named case and expected outcome |
|---|---|---|
| 1. Zero writes on failed preflight | §4 R3/R4, W4 C4/C5, §9 V5/V6 | F53(c) pre-edited JSON key exits 2 before W1. Root writes from startup including claims and logging = 0. Restore exits 9, target writes = 0. NamesOnly body opens = 0. |
| 2. Historical approvals and revocation | §3 basis schema 2, §8 forget requests, §9 V6 and restore Phase W | F53(g) VA and VB restore independently after B becomes current. Revoking only A gives 9 and zero writes for A, and 0 with verified B for B. |
| 3. Unknown publication | §4 W10 and reconciliation Axis 1, §13 daily check | F52(c) loses binding before and after commit. Both report unknown, missing log, undetermined ownership and zero records claimed. |
| 4. Caller-label suppression | §3 S-Meta, §4 R0/W7/P3, §§6/9/13 | F51(c) and F52(c) reuse one harmless tag. Zero raw occurrences in child outputs and persisted names/bytes. IDs stay distinct. Only the bound ID and trigger identify a record. |
| 5. Metadata and content changes | §4 C1/C5/C6/C7, §9 V3/V7 | F55(e,f) retry on timestamp-only and identical-byte replacement. Both supply zero old files. F55(d) with actual hash changes supplies one same-path file. |
| 6. Reappeared path | §4 C1/C7/W5, §5 presence, §9 V3/V7 | F55(g) retains the not-found reason and final presence. V3 passes, the stable second note restores, and the reappeared path is absent from the target. |
| 7. Restore eligibility triggers a version | §4 W6/W7/W10/P2, §9 V7 | F55(h) publishes V2 after read errors replace proved byte changes. P2 and composite V7 use V2 and obtain zero old notes despite V0 and V1 remaining available. |

**Compatibility and rollback.** The proposed basis and manifest use schema 2 and schema 5 respectively. The latter identifies boolean caller metadata and the C7 state rules. The r7 formats were design proposals. A legacy document needs explicit review before use. Unknown schemas fail closed. A retained manifest cannot grant historical approval. Only the proposed backup, restore and reconciliation readers are affected. With setup held, withdrawing the draft returns the design to review without converting or deleting data.

## 16. R8 findings and r9 acceptance

| Finding from signoff-r8-role1.md | Normative rules and affected operations | Isolated acceptance |
|---|---|---|
| 1. I/O from process launch | §§2, 4, 6–7, 10–11, 14 separate executable code, basis, data and restore targets. | F39 resolves both launches and all three pins outside the data root. F53(c) requires 0 data-root reads and 0 writes from launch, 0 restore-target writes on V6 rejection, and 0 payload opens in NamesOnly. |
| 2. Directory and file authority | §§1–4, 6, 9 apply closed DS metadata checks to dirs and exact byte grants to physical payload files. | F25 passes W7/W8 and standalone restore with 12 file grants and 21 directories. F44 rejects missing, unknown and deep directories before a restore write. |
| 3. Final listing after read errors | §4 C6/C7, §5 W5 presence, §9 V3/V7 and §13 failure matrix preserve actual change evidence and use final visibility. | F55(i) records four attempts with both booleans false, restores q and supplies zero old p. F55(b,c) distinguish present read errors and proved byte change. |
| 4. Monotonic version order | §4 R0/W1/W6/W10/P2/P3, §§8–9 and §13 use the canonical committed stamp, one held lock and a run-bound local receipt. | F55(h) covers serial, inverted and equal starts. A stale holder exits 1 before claims and pruning. A later fresh read-error version publishes with no fallback for p. F19 retains the exit-4 lock-contention control. |

The planned layout change places the three reviewed script copies in the sibling code directory and updates both launch paths and their ACL/hash read-back. The version name format, basis schema, manifest schema, source scope, schedule and retention window remain in force. With setup held, rollback means withdrawing r9 and returning the frozen r8 and its sign-offs to design review.

## 17. R9 findings and r10 acceptance

| Item from signoff-r9-role1.md | Normative clause | Isolated acceptance |
|---|---|---|
| 1. Visibility of a skipped Note | §4 C7/W5 and §5 count `presentAtEnd` only for skip-row visibility. C7 derives the eligibility arrays for W6/P2/V7. | F55(h) run C counts p once, eligibility zero, V2 published (6,1). F55(i) keeps the absent control: p contributes zero to presence and eligibility, q restores and no old p is supplied. |
| 2. Partial comparison baseline | §4 W6 uses the locked V1–V6 integrity result shared with Axis 2. §9 V7 still gates public restore and `-ValidateOnly`. | F55(h) at T4 repeats V2 within seven days. W6 compares with V2 and returns the unchanged path, yielding (6,0), zero added or pruned versions and zero old p supplied. Composite validation of V2 exits 9 with zero target writes. |
| 3. Source of NamesOnly inputs | §§1, 4.1, 10 F20 and 14 steps 2 and 5 define separate isolated and authorized live operations. | Isolated F20 reports the four seeded counts. Host-live enumeration, metadata reads and file opens, fixture body opens, and isolated data-root reads and writes must each be zero. The subsequent live inventory has its own zero-body and zero-data-root-I/O checks. |

These changes affect the planned count guard, version comparison and setup checks. They require no schema or data migration. Setup remains held under §14. To withdraw r10, return the frozen r9 and its two sign-offs to design review.
