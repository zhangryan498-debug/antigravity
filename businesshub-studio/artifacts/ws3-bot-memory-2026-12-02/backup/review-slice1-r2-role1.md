# WS3 §14 step 1, slice 1 · Role 1 Track A review · Round 2

## Conclusion

All four in-scope round 1 remediation items pass. The changes preserve the reviewed gate and ownership behavior under r8 §§1–4 and 11. K7 is pending convergence.

## Subject of review

Backend Lead's hash-pinned working files under `artifacts/ws3-bot-memory-2026-12-02` at repository HEAD `5aec9807c82cd0f7a8a75233091e959ab40afa84`. The two scripts are untracked working-tree artifacts.

| File | Bytes | Verified SHA-256 |
| --- | ---: | --- |
| `backup/WS3-Gates.ps1` | 17,129 | `220871C4E1C5BDEB883F19227F9E2AD80C78DB5D9364511BE0C1F65514CE848A` |
| `backup/tests/WS3-Gates.checks.ps1` | 12,330 | `B1E2014774C3725CADA0A1D328AE2F8BDBFB28D0AE6665AFFD6F30D17266A1A4` |

Design `design-r8.md` SHA-256 `E67E030576F06FBF782BE66A27A5A23B183033A98C55A946A71D8EC97DDE12A8`.

## Review basis

1. **Role 2 item 1 · decoded JSON.** `WS3-Gates.ps1:90–137` handles strings, dictionaries and lists before the fully qualified `PSCustomObject` base-type check. The harness at `WS3-Gates.checks.ps1:85–98` passed the decoded top-level string checks (`K2` and `S1` hits, decoded credential assignment hit, zero errors), the array check (one member and one credential field), and the wrapped scalar check (three hits). Independent harmless nested JSON, null and empty-array controls returned zero errors. The nested control also returned zero hits.
2. **Role 2 item 2 · path normalization.** `WS3-Gates.ps1:168–195,289–295` normalizes the directory and boundary, preserves the volume-root separator and reuses the helper for `BackupRoot`. The harness at `WS3-Gates.checks.ps1:180–194` accepted the bare volume root and the clean chain with trailing separators and rejected a junction in the chain.
3. **Role 2 item 3 · on-disk directory spelling.** `WS3-Gates.ps1:310–316` checks the exact ordinal parent and child spellings by enumerating the two parent levels after the reparse-chain check. The harness at `WS3-Gates.checks.ps1:196–206` accepted exact-case claimed directories and rejected both a wrong-case child and a wrong-case ownership parent on disk.
4. **Role 1 item 2 · ordinal ownership.** `WS3-Gates.ps1:181–195,289–310` compares ancestors with `OrdinalIgnoreCase` and compares the literal parent names and complete claim and release lines with `Ordinal`. The independent in-memory reproducer used stubbed directory metadata. Open `pending` and `restore-tests` claims and a case-only ancestor variant passed. A distinct release spelling left the exact claim open. An exact release, distinct ancestor and parent spellings, and a distinct claim line all returned `False` with zero filesystem calls in the stubs. The harness independently passed the physical equivalents at `WS3-Gates.checks.ps1:196–206`.

- **r8 §§1–2 and 3.** The three pinned definition blocks at `WS3-Gates.ps1:3–14,16–19,21–37` match `design-r8.md:81–92,122–125,184–200` by ordinal comparison. `Test-DirSet` at `WS3-Gates.ps1:140–166` retains required directories, ordinal equality and optional `memory/log` closure. The content helpers retain the class counts and error count contract in `design-r8.md:161–178`.
- **r8 §4 W8 and §§4.3, 11.** `WS3-Gates.ps1:222–282` still reconciles source and manifest before the independent staged walk. The rerun of the instrumented F24 probe returned `False` with zero walk-boundary calls for an omitted log file. The complete manifest reached the boundary once, where the stub stopped the walk. The ownership and junction results above cover the changed helper used for reclaim and uninstall.
- **Harness command.** `powershell.exe -NoProfile -NonInteractive -File backup/tests/WS3-Gates.checks.ps1`, relative to the artifact directory. Windows PowerShell `5.1.26100.10248` Desktop, exit `0`. Parser errors `0`. File allowlist `5/8` accept/reject, directory allowlist `4/3`, OQ5 `9/9` pinned and `9/9` shape, and deny exclusions passed. The bundled regex fixtures reported `12/12` class positives, `10/10` bundled short/symbol positives, F48 `0/8` hits and F10 `0/10` hits. F25, F44, F24, the three Role 2 checks and the exact ownership checks passed. The harness removed its fixture tree.

## Remediation items

None in this round. K7 is pending convergence in the separate design review.

The review verified helper behavior with synthetic inputs. The full staged filesystem walk, alternate-stream cases, backup and restore entry points, uninstall, F1–F55 and repository-wide build and lint were outside this slice's verification. `D:\omb-memory-backup` was absent before and after testing.

Round status: complete
Remaining: K7 convergence and same-round acceptance.
Next slice: WS3 §14 step 1, slice 2, `backup/Backup-BotMemory.ps1`, after slice 1 acceptance.

Verdict: APPROVED
