APPROVED

# WS3 Bot-Memory Backup · Converged Design r8 · Role 2 Sign-Off

- **Verdict:** `APPROVED`
- **Reviewer:** Framework Builder & Reviewer (Role 2) · Track A Round 8 (`4a335491-c01f-4591-94c6-c02292ad348f`)
- **Target file:** `D:\work\antigravity\businesshub-studio\artifacts\ws3-bot-memory-2026-12-02\backup\converged\design-r8.md`
- **Target SHA-256:** `D99EBF9A68923E3783C294107190ACB7136BDCF6863C4B6B2C67C454F3A74A75` (`136,489` bytes, UTF-8 no BOM, LF `CR=0`, `842` lines)
- **Cited frozen inputs verified untouched:**
  - `design-r7.md`: `5A461CC5FEEC1EDE577737C9F0258CF7C5BE7A801EBCE9921D16C155AF8753CD` (`171,268` bytes, `947` lines)
  - `signoff-r7-role1.md`: `7D80F8E9B229A6609995E1382C7D6945BB5B36E124611F7EC38B7D79757FE763` (`6,799` bytes, `28` lines)
  - `signoff-r7-role2.md`: `89C3E23FF7030A3A2A56F076BB7F5E8C33E5877583D49DEFE9F62A04C1B031A6` (`7,076` bytes, `43` lines)
  - `changelog-r7.md`: `1DA59D36B5FC63400847C253CEE9D23E1101A6322CFBF0914F9A73AC2355B927` (`5,673` bytes, `26` lines)
  - `decisions-ryan-2026-12-02-r3.md`: `9FB917745230CDB3D1775D516FCCDB931EF20E1583C9FDEFFDB18A9F34C07D61` (`2,035` bytes, `21` lines)
  - `r2-string-checks.ps1`: `196B1D6B7C106220F1E0AD360D1AED6D81E113CC5CE496AAB37245FE4CFB9AC2` (`8,932` bytes, `117` lines)

## Conclusion
- **APPROVED** — Role 2 (`Framework Builder & Reviewer (Role 2)`) signs `APPROVED` on `design-r8.md` (`SHA-256` `D99EBF9A68923E3783C294107190ACB7136BDCF6863C4B6B2C67C454F3A74A75`, `136,489` bytes, `842` lines) in Track A Round 8 with `0` remediation items; design approval is separate from script execution, and setup remains held pending same-round Role 1 sign-off and He + Ryan clearance.

## Subject of review
- `Framework Builder & Reviewer (Role 1)` · `artifacts\ws3-bot-memory-2026-12-02\backup\converged\design-r8.md` (`SHA-256` `D99EBF9A68923E3783C294107190ACB7136BDCF6863C4B6B2C67C454F3A74A75`, `136,489` bytes, `842` lines)

## Review basis

### 1. Finding-by-finding closure of `signoff-r7-role1.md` (lines 20–26)

1. **Finding 1 — Preflight zero writes (`signoff-r7-role1.md:20`): VERIFIED**
   - **Authoritative r8 rules:** `§3` (`:130–131`, `:135–137`), `§4.1` (`:211–213`), `§4.2 R4` & `W4` (`:245–248`, `:265`, `:287–295`), `§9 V5–V6` (`:576–577`), `§13` (`:743–744`, `:756`, `:779`), and `§15` (`:834`). Normal-mode `R4` runs `C1–C3c` on root `team-memory.json` strictly before `W1` (`0` backup-root reads/writes: `run.lock`, `claims.log`, `pending\`, and `runs.log` untouched, `P3` unreachable on hard preflight rejection). `W4 C4` stages only the immutable admitted preflight buffer, and `C5` re-checks source identity/metadata/hash across at most 4 attempts (`R4 + W4`), requiring any retry buffer before `C4` to equal the originally admitted bytes under the active capture grant.
   - **Synthetic acceptance cases:** **`F53(c)`** (`:682`: renaming JSON key `detail` to `details` while preserving leaves exits `2` at `R4 C3c` before `W1` with `published=0`, `logWritten=0`, `backupRootReads=0`, `backupRootWrites=0`; restore `V6` exits `9` with `restoreTargetWrites=0`; `-DryRun -NamesOnly` opens `0` source bodies; post-preflight source mutation forces `C5` retry/skip/admission failure with zero unreviewed bytes staged), alongside **`F3`** (`:635`: stable invalid JSON at `R4 C3b` with zero backup-root I/O) and **`F20`/`F43`** (`:648`, `:671`).

2. **Finding 2 — Historical per-hash approvals and per-hash withdrawal (`signoff-r7-role1.md:21`): VERIFIED**
   - **Authoritative r8 rules:** `§3` basis `schema: 2` (`:126–130`), `§4.2 W4 C3c` (`:288–290`), `§8` forget requests (`:552`), `§9 Phase V / V3 / V6 / Phase W / Manual restore` (`:564`, `:570–571`, `:577`, `:588`, `:601`, `:613–614`), and `§15` (`:835`). Each `basis.files` row stores `path`, active `captureSha256` (either `null` to disable capture or an unrevoked revision SHA-256 in that row), and `revisions[]` (`sha256`, `reviewedBy`, `reviewedUtc`, `zeroSecretAttested`, `revoked`). `capture` (`R4`, `C3c`, `W8`) requires equality with `captureSha256`, whereas `restore` (`V6`, restore `Phase W`, primary and fallback) requires an individually attested, unrevoked `(path, sha256)` entry in current authority while treating `manifest.admissionBasisSha256` as provenance only (`:128`, `:570`).
   - **Synthetic acceptance cases:** **`F53(g)`** (`:684`: approving `A` then `B` at one path yields `exit 0` for independent restores of both `VA` and `VB`; capturing `A` while `B` is current exits `2`; revoking only `(path, A)` makes `VA` exit `9` with `restoreTargetWrites=0` while `VB` still restores `B` at `exit 0`, and blocks fallback or cross-path digest reuse).

3. **Finding 3 — Ambiguous / unknown publication when unbound (`signoff-r7-role1.md:22`): VERIFIED**
   - **Authoritative r8 rules:** `§4.2 W10` (`:368`), `§4.2` Axis 1 reconciliation (`:398–409`), `§13` (`:737`, `:758`, `:800`), and `§15` (`:836`). The running process emits its own `published` (`0` before `W10`, `1` on successful `W10` rename), while reconciliation without an independently captured child stdout `expectedRunId` (including `Get-ScheduledTaskInfo` or lost stdout before/after `W10`) unconditionally reports `published=unknown, version=null, logMissing=1, ownership=undetermined`, claims zero logs or versions, leaves `snapshotValid` and `restoreComplete` unevaluated for that instance, and never counts `unknown` as `0` in He's daily check (`:800`).
   - **Synthetic acceptance cases:** **`F52(c)`** (`:680`: losing binding both before `W10` abort and after `W10` commit with lost `P3` log), **`F51`** (`:679`), and **`F54`** (`:685`).

4. **Finding 4 — Caller-label exclusion (`signoff-r7-role1.md:23`): VERIFIED**
   - **Authoritative r8 rules:** `§3 S-Meta` (`:124`), `§4.1` (`:215`), `§4.2 R0 / W7 / Axis 1` (`:229`, `:343`, `:400`, `:407`), `§6` manifest `schema=5` (`:487`), `§9 V2–V3` (`:568`, `:570`), `§13` (`:742`, `:760`), and `§15` (`:837`). Optional `-CorrelationId <tag>` is validated silently inside script code (`^[A-Za-z0-9_-]{1,64}\z`, `$gate = 0`) so PowerShell parameter binding never echoes rejected values, then discarded immediately in `R0`; only boolean `correlationProvided` enters stdout, `manifest.json` (`schema=5`), and `runs.log`, and `Test-ManifestSafeSources`/`V3` reject raw-label fields.
   - **Synthetic acceptance cases:** **`F51(c)`** and **`F52(c)`** (`:679–680`: two same-trigger children reusing harmless `-CorrelationId` tag `ReviewSampleOnly` emit `0` raw-tag occurrences across all child output streams, diagnostics, filenames, and persisted bytes, while attribution relies solely on each process's own `(runId, trigger)`).

5. **Finding 5 — Metadata-only changes vs. content changes (`signoff-r7-role1.md:24`): VERIFIED**
   - **Authoritative r8 rules:** `§4.2 C1 / C2 / C3b / C5 / C6 / C7` (`:268–275`, `:283`, `:293–323`), `§4.2 W5–W6` (`:327`, `:331`), `§9 V3 / V7` (`:572`, `:587`), and `§15` (`:838`). Differences in identity, length, or `LastWriteTimeUtc` still drive `C6` retries, whereas `observedChange=true` latches strictly on two distinct complete successful raw source-read SHA-256 digests (`:298`). Four exhausted attempts with matching bytes and metadata instability classify as `reason=metadata-unstable-after-3-retries, attempts=4, observedChange=false, presentAtEnd=true` (`:301`, `:312`), disqualified from `fallbackEligiblePaths`/`fallbackEligibleNotes`.
   - **Synthetic acceptance cases:** **`F55(e–f)`** (`:687`: timestamp-only change and identical-byte file-identity replacement both produce `metadata-unstable-after-3-retries`, `observedChange=false`, `0` old notes in `P2`/composite `V7`, and `V7` `exit 9` with `0` target writes), contrasted with positive control **`F55(d)`** (`:686`).

6. **Finding 6 — Disappearance and reappearance (`signoff-r7-role1.md:25`): VERIFIED**
   - **Authoritative r8 rules:** `§4.2 C1 / C7 / W5 / W6` (`:270`, `:306–319`, `:327`, `:331`, `:337`), `§5` (`:453`, `:470`), `§9 V3 / V7` (`:571–572`, `:587`), `§13` (`:783`), and `§15` (`:839`). Any `not-found` during source reads ends capture immediately with `reason=vanished` (`attempts=1..4`) without restarting on later reappearance; `C7` records `presentAtEnd` from `C_final`, `W5` counts `presentAtEnd=true` by name, `V3` accepts `vanished` with either `presentAtEnd` boolean (`:314`, `:572`), and `W6`/`P2`/`V7` exclude `vanished` from `K_active`/`K_notes_active` even when earlier reads proved a hash difference. (Minor observation, non-blocking: `§13` `:772`'s `<presentAtEnd>` shorthand for `read-error-after-3-retries` always evaluates to `true` under normative `C7` `:306, :313, :315` and `V3` `:572` because absence from `C_final` reclassifies exhausted skips to `vanished-at-final-listing`.)
   - **Synthetic acceptance cases:** **`F55(g)`** (`:688`: not-found then recreated `p` with stable `q` records `vanished, presentAtEnd=true`, passes `V3`, and restores via `q` with `0` old/target copies of `p`; as sole note, `W5` counts `p` by name, `W6` records `unrestorableRequired=[p]`, and composite `V7` exits `9` with `0` target writes).

7. **Finding 7 — Restore eligibility triggers a new version (`signoff-r7-role1.md:26`): VERIFIED**
   - **Authoritative r8 rules:** `§4.2 W6 / W7 / W10 / P2` (`:337–340`, `:345`, `:368`, `:385–390`), `§8` (`:538`, `:542–545`), `§9 V7` (`:587–590`), and `§15` (`:840`). `W6` compares against the newest verified published manifest (including partial snapshots passing `V1–V6`) across all 6 components: `(1)` captured `(path, sha256)`, `(2)` `D`, `(3)` skipped `(path, reason, observedChange, presentAtEnd)`, `(4)` `fallbackEligiblePaths`, `(5)` `fallbackEligibleNotes`, and `(6)` `unrestorableRequired` and count (`:338`). `P2` and composite `V7` read fallback eligibility exclusively from the selected newest manifest (`:385`, `:587`).
   - **Synthetic acceptance cases:** **`F55(h)`** (`:689`: Run 1 publishes `V1` on `changing-after-3-retries` `p`; Run 2 encounters 4 read errors on `p` with identical other files/dirs, forcing `changed=true` and publishing `V2` with empty eligibility and `unrestorableRequired=[p]`, so `P2` and composite `V7` over `V2 + @(V1, V0)` obtain `0` old notes and exit `9` with `0` target writes).

### 2. Cross-cutting invariants, scope, schedule, and independent checks

- **Bounded source-read/skip policy:** Read-only `FileShare.ReadWrite -bor FileShare.Delete` (`:267`, `:420`), bounded to 1 initial attempt + 3 retries (`0.5 s`, `1 s`, `2 s` backoff; `:248`, `:265`, `:299`) across `R4 + W4`, 2-second regex timeout (`:149`), and 30-minute task limit (`:515`).
- **No older content inserted into new snapshots:** Skipped entries are omitted from staging/payload (`:307`, `:324–325`, `:355`, `:575`, `:586–596`) and filled only into a separate restore target from `F_sup` under `V1–V7` for qualifying `K_active`/`K_notes_active` entries.
- **Lock and claim ownership:** Exclusive `D:\omb-memory-backup\run.lock` acquired at `W1` (`:259–262`, `:514`, `F19`), `claims.log` claim-before-create and `Test-Owned` reclaim/uninstall (`:263–264`, `:427–447`, `F32`, `F33`, `F47`).
- **Secret and scope exclusions:** 10 pinned workspaces + root `team-memory.json`, OQ5 depth exclusions (`memory/threads/` etc. counted by folder only), and `$deny`/`memory-journal/` exclusions retained (`:9–75`, `:87–118`). PowerShell blocks 1–3 (`$ids`, `$allowedFile`, `$allowedDir`, `$deny`, `$credKey`, `$harmlessPlaceholder`, `$gate`) are byte-identical to `design-r7.md`, parse with `0` errors in Windows PowerShell 5.1, yield `0` hits on `design-r8.md`, all cited r7 files, the 10 `F10` prose lines, `ReviewSampleOnly`, and this sign-off, with `0` external-trial references.
- **Synthetic local restore gates, schedule, and non-installation state:** `§9 V1–V7`, `Phase C`, `Phase W`, and manual restore preconditions (`:554–618`) remain intact; daily `03:00` Jakarta (`T20:00:00Z`) schedule (`§7 :504–526`, `:511` manual command `0` PS 5.1 parse errors) and local-only storage (`§12 :723–734`) remain unchanged; host inspection confirmed `OMB_BACKUP_DIR_EXISTS=False`, `BASIS_EXISTS=False`, `MEMORY_BACKUP_TASKS=0`, and zero live memory access.
- **Unverified in this design-only round:** authoring and review of `WS3-Gates.ps1`, `Backup-BotMemory.ps1`, `Restore-Drill.ps1`, and `approved-content-basis.json`; isolated execution of `F1`–`F55`; `D:\omb-memory-backup` creation/ACL/BitLocker checks; Task Scheduler registration (`F39`); Role 1's Track A Round 8 sign-off on `D99EBF9A68923E3783C294107190ACB7136BDCF6863C4B6B2C67C454F3A74A75`; and He + Ryan scope/setup clearance.

## Remediation items
- none
