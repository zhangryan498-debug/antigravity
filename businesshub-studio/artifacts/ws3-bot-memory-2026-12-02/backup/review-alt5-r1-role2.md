# WS3 4a-alt5 Round 1 Role 2 cross-review

## Conclusion

- **APPROVED** — Track A second-position independent Role 2 cross-review of WS3 4a-alt5 Round 1 (synthetic approval provenance in schema-3 manifests, Phase V missing/malformed fail-closed gate before target creation, and P2 approval rotation fixtures). Zero blocking remediation items. Returned to Backend Lead for Role 1 confirmation on the exact same delivery SHA-256.

## Subject of review

- Backend Lead · `ws3/slice4b-publication` (HEAD `5aec9807c82cd0f7a8a75233091e959ab40afa84`, local uncommitted copies under `artifacts/ws3-bot-memory-2026-12-02/backup/`)
- Delivery file: `delivery-alt5-r1.md` (4,060 B) — SHA-256 `4F59D8FABC3B286ADC9B579920071760E16259B70318A13DDB571ADB8CAF998C`
- Role 1 Round 1 review: `review-alt5-r1-role1.md` (3,980 B, `APPROVED` on same delivery SHA-256) — SHA-256 `D68679EB9C8C98902355B673665F5D124A72AECB5AEB1B704A831A3E983C7CB3`

## Review basis

### 1. Pin and parser verification (13/13 pins exact, 8/8 scripts 0 parse errors)

All 11 pins cited in `delivery-alt5-r1.md` plus `delivery-alt5-r1.md` and `review-alt5-r1-role1.md` matched byte-for-byte on disk, and `[System.Management.Automation.Language.Parser]::ParseFile` on Windows PowerShell `5.1.26100.10248` returned `0` parse errors across all 8 PowerShell scripts:

| File | Bytes | Verified SHA-256 | Alt4 -> Alt5 |
|---|---:|---|---|
| `../design-r8.md` | 126,789 | `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94` | Unchanged |
| `design-r8-amendment-s3c-draft.md` | 5,977 | `C9E08DCADB4FB88FB7B5031C095FE88F47B91C2FB46EA917BB97831A7E76B982` | Unchanged |
| `delivery-alt4-r1.md` | 5,089 | `36804C0E8F72427A518011A9EA116A96DB740E61818AFEBDC1F0A00D87BB9591` | Preceding delivery |
| `Backup-BotMemory.ps1` | 47,905 | `44F127B99495DB453570F0F3929560D275A361B021D7551DF2E59A8074F65F4D` | Updated (0 parse err) |
| `Restore-Drill.ps1` | 33,647 | `B3EC4F98B8F450B027D856EF95936C4C3594B79DAF0446906DCC1C2912E90BA0` | Updated (0 parse err) |
| `WS3-Gates.ps1` | 30,693 | `AC36A543FDEB9343DA088C414D7478A62106CAAF92EBC63B762FD59ABCAD4D49` | Unchanged (0 parse err) |
| `tests/Backup-BotMemory.checks.ps1` | 59,729 | `133E36CC72A1BAABD6B233FEF4F03E23955910B449552490EB3C56F47512EF23` | Updated (0 parse err) |
| `tests/Restore-Drill.checks.ps1` | 44,446 | `14A66400A0F71D6A62BC895EAE8F27F28488B0FFD01ECFFF77744A40ED2FDC54` | Updated (0 parse err) |
| `tests/Option-C-Startup.checks.ps1` | 14,294 | `6178A1AA4CD8040EB5780E93A034DF5DAEC8301C85529A0846F352DD794A6A77` | Updated (0 parse err) |
| `tests/Lease-Boundary.checks.ps1` | 4,746 | `1A3E18E9A0296117BEAB9D745B2C23DA3A5E0C03895BCDE1589C3B7392288918` | Unchanged (0 parse err) |
| `tests/WS3-Gates.checks.ps1` | 21,004 | `709031629E46C93BF7BCF59D16019B51B38DE380FE16379E4BAEC722E89DB840` | Unchanged (0 parse err) |

### 2. Source-level correctness, boundary, and error-path audit

1. **Provenance capture and single verified snapshot (`WS3-Gates.ps1:250-265`, `Backup-BotMemory.ps1:575-584,768-789,819-833`):**
   - `Read-Ws3ApprovalSnapshot` reads raw bytes once from the opened non-reparse handle, hashes them to lowercase 64-hex (`ToLowerInvariant()`), records `ObservedDigest` prior to comparing against `ExpectedDigest` (preserving stdout observed digest reporting on R2 mismatch with `exit=8`, `published=0`, `logWritten=0`), and returns `@{ Bytes; Sha256 }`.
   - `Backup-BotMemory.ps1:768-776` writes `approvalSha256 = $snapshot.Sha256` into every newly published schema-3 manifest (including refreshes), scans the serialized manifest with both `Test-ContentGate -Text` and `Test-ContentGate -Json` (`:780-783`), hashes it (`:784`), verifies staged manifest bytes after write (`:789`), and re-verifies the staged manifest digest immediately before W10 atomic move (`:823`).
   - All 7 occurrences of `approvalSha256` in `Backup-BotMemory.ps1` sit in lines `471-770`. `tests/Backup-BotMemory.checks.ps1:84-89` independently checks `manifest.approvalSha256` against the fixture approval file on every publication, and `tests/Option-C-Startup.checks.ps1:202-207` verifies every published startup manifest against the synthetic pin.

2. **Provenance vs current-tuple admission (`design-r8-amendment-s3c-draft.md:15`, `Restore-Drill.ps1:275-292,315,401-404,537-546`):**
   - `Restore-Drill.ps1:537-546` loads and verifies the **current** pinned approval snapshot once per drill invocation before reading versions or creating targets.
   - `Restore-Drill.ps1:315` validates `manifest.approvalSha256` solely as capture provenance (a 64-ASCII-hex string) and intentionally does **not** compare it for equality against `$observedApprovalDigest`.
   - Admission of retained and fallback versions is enforced against the **current** approval snapshot: name admission at `Restore-Drill.ps1:401-404` (files, skips, dirs) and exact `(path, bytes, sha256)` tuple admission at `Restore-Drill.ps1:286-289`. A tuple-preserving approval rotation therefore passes validation without rewriting retained manifests, whereas a tuple withdrawal fails closed with `admissionFailures`.

3. **Missing/malformed `approvalSha256` Phase V fail-closed gate (`Restore-Drill.ps1:305,315,461,580,617-635`):**
   - `Assert-Shape` (`:305`) requires exact case-sensitive field presence `approvalSha256`; `:315` enforces `[string]` matching `\A[0-9a-fA-F]{64}\z` (using `\z` so trailing newlines and non-ASCII characters are rejected). Duplicate case-variant JSON keys fail earlier in `[Ws3RestoreNative]::IsJson` (`WS3-Gates.ps1:480`).
   - `Read-Version` executes in Phase `V` for both primary (`:580`) and fallback (`:461`) versions, strictly before `claims.log` creation/append (`:628-630`) and restore-target directory creation (`:633`).
   - Failure returns exit `9` in phase `V` with `missingOrMismatch >= 1`, zero restore-target entries, and unchanged `claims.log`. `tests/Restore-Drill.checks.ps1:397-407` exercises missing field, non-string (`42`), short string (63 chars), and non-hex (`'g' * 64`) via `Assert-Rejected 'missingOrMismatch'` (`:36-41`), checking exit `9`, phase `V`, unchanged claims, and zero target entries. Pre-slice schema-3 manifests without `approvalSha256` are rejected; `D:\omb-memory-backup\versions` has zero entries, so no installed version requires migration.

4. **Both P2 rotation fixtures (`Backup-BotMemory.ps1:694-709,844-899`, `tests/Backup-BotMemory.checks.ps1:854-908`):**
   - **Tuple-preserving rotation (`tests/Backup-BotMemory.checks.ps1:883-894`):** appending a newline rotates the raw approval bytes/digest while keeping exact tuples identical. W5 and P2 revalidate retained and expired versions against the current tuples (`r.approvalSha256 -cne oldManifest.approvalSha256`), publish nothing (`published=0`), preserve the newest manifest hash unchanged, and prune both eligible expired copies (`pruned=2`, `overdue=0`, both `pruned` lines plus the run row in `runs.log`).
   - **Tuple-withdrawing rotation (`tests/Backup-BotMemory.checks.ps1:896-908`):** replacing `publication.md` and rewriting approvals withdraws the old tuple. W5 excludes non-admitted history, W7-W10 publishes the new complete version with the new capture digest (`published=1`), and P2 hits `:856-857` on the overdue expired candidate (`20261129T120000Z`), calling `Stop-InvalidVersion` with exit `9`, `pruneInvalidStamp=20261129T120000Z`, `pruneInvalidCheck=admissionFailures`, `pruned=0`, `overdue=1`, leaving the expired version byte-identical.

### 3. Independent synthetic reruns (Windows PowerShell 5.1.26100.10248)

All five test suites were independently rerun in fresh `powershell.exe -NoProfile -NonInteractive -File` processes (1,054 assertions total, 5/5 exit `0`). Because the agent shell redirects `TEMP`/`TMP` to `C:\Users\28030\.openmausbot\tmp\agy\ac0a3dfd6ddd` while `Backup-BotMemory.ps1:548` and `Restore-Drill.ps1:503` enforce `LocalApplicationData\Temp`, `Lease-Boundary.checks.ps1` failed closed under the redirected shell `TEMP` (confirming fail-closed allowlist enforcement) and passed when `TEMP`/`TMP` were aligned to `C:\Users\28030\AppData\Local\Temp`:

| Suite | Environment | Result | Duration |
|---|---|---|---:|
| `tests/WS3-Gates.checks.ps1` | Fresh PS 5.1 | 279 assertions, exit 0 | 3,394 ms |
| `tests/Option-C-Startup.checks.ps1` | Fresh PS 5.1 | 46 assertions, exit 0 | 20,925 ms |
| `tests/Lease-Boundary.checks.ps1` | Fresh PS 5.1 (`LocalAppData\Temp`) | 23 assertions, exit 0 | 1,122 ms |
| `tests/Restore-Drill.checks.ps1` | Fresh PS 5.1 (`LocalAppData\Temp`) | 427 assertions, exit 0 | 22,763 ms |
| `tests/Backup-BotMemory.checks.ps1` | Fresh PS 5.1 (`LocalAppData\Temp`) | 279 assertions, exit 0 | 74,199 ms |

### 4. Live host and repository invariants (verified before and after)

- Branch `ws3/slice4b-publication` at HEAD `5aec9807c82cd0f7a8a75233091e959ab40afa84`; zero tracked staged/unstaged diffs; no commits, pushes, PRs, or room posts.
- `D:\omb-memory-backup` untouched: `versions` has `0` entries, `runs.log` absent, `0` approval files; installed `bin\` hashes match `Backup-BotMemory.ps1` (`A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC`), `Restore-Drill.ps1` (`605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C`), `WS3-Gates.ps1` (`F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7`).
- Scheduled task `\OpenMausBot-MemoryBackup` unchanged: `State=Disabled`, `Enabled=False`, `LastTaskResult=267011`, principal `28030`, `Interactive`, `Limited`.

## Remediation items

none

## Non-blocking observations

1. **Test harness temp-dir alignment (pre-existing):** `tests/Lease-Boundary.checks.ps1`, `tests/Restore-Drill.checks.ps1`, and `tests/Backup-BotMemory.checks.ps1` build fixture roots under `[IO.Path]::GetTempPath()` while production scripts enforce `LocalApplicationData\Temp`; shells with redirected `TEMP`/`TMP` must align `TEMP`/`TMP` to `LocalApplicationData\Temp` (`tests/Option-C-Startup.checks.ps1` already uses `LocalApplicationData\Temp`).
2. **Non-expired withdrawn-tuple behavior (static trace):** When a retained version is `<=30` days old and fails current-tuple admission after an approval rotation with no expired versions present, `Backup-BotMemory.ps1` excludes it from `$history` (incrementing `$result.admissionFailures`), publishes the new valid snapshot, and leaves pruning unblocked until an invalid version ages `>30` days (when `:856-857` blocks pruning with exit `9`, `pruneInvalidCheck=admissionFailures`); standalone restore rejects it immediately with exit `9`.

## Verification limits

- An extra stdin-piped Role 2 adversarial probe returned empty stdout (not verified beyond static analysis); all five official suites (1,054 assertions) passed in full, including missing/non-string/short/non-hex `approvalSha256` cases and both P2 rotation fixtures.
- Live activation, live approval file creation, live approval rotation, and live scheduled task execution remain outside synthetic scope and unverified.
- Real NTFS file-symlink rejection remains unverified on worker1 due to non-elevated privilege limits (previously documented in `delivery-alt4-r1.md`).
- Unrelated repository app/server build, lint, and test suites were not run (zero tracked diffs on `ws3/slice4b-publication`).
- `Backup-BotMemory.ps1:1-449` was verified via PS 5.1 AST parsing (`0` errors), `approvalSha256` grep (`0` occurrences in lines `1-449`), and the 279-assertion synthetic suite rather than a line-by-line diff against alt4.
