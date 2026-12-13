# WS3 design r8 §3 amendment draft — Option C

**Status.** Draft for Track A review and Ryan's risk decision. Applies to [design r8](../design-r8.md) at SHA-256 `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94`. Keeps the accepted [F39 registration amendment](design-r8-amendment-f39.md) and the existing task principal `28030` at `Limited`, with no re-registration. The [prior Option A amendment](design-r8-amendment-s3-draft.md) is retained as analysis.

## §3 Approval input on worker1

Enforcement: procedural; tamper-evident by pinned SHA-256

Use one dedicated path, `C:\Program Files\OpenMausBot-WS3-Approval\approved-content-basis.json`, outside the source and backup roots. Accept a regular default-stream file. Reject a reparse point at the file or any ancestor and reject alternate data streams. Check the approval file and containing directory's ACLs so the `28030` Limited token can traverse and read the input. Only the reviewer workflow may write or replace it. Role 1 drafts and attests the approval, and He records the approved revision. This workflow is procedural and cannot be enforced against processes running as `28030`. The shared Windows identity and silent UAC policy prevent an ACL on worker1 from establishing this separation.

Role 1 approves the exact file bytes and records their full SHA-256 in the approval revision of this amendment. He records the same digest in `docs\operations\he-dispatch-log.md`. Review the digest, approval file and matching runtime pin as one revision before they become eligible for use. The run uses a fixed expected digest in the separately reviewed, hash-pinned `WS3-Gates.ps1`. It never obtains the expected digest from the approval file, backup artifacts or live caller input. The approval digest is pending. This draft neither creates the approval file nor assigns it a digest. For each later revision, repeat the review and reconcile the two external records and runtime pin before using the new file. A missing or invalid pin fails closed.

Backup R2 checks the SHA-256 of the raw bytes and passes those exact verified bytes to the existing strict approval parser. A mismatch, missing input or unreadable input is an invalid authority failure at R2, exit `8`, before any backup-data I/O and before opening source payload. The existing exit `2` still applies for a missing name under a valid approval. Preserve §3 exact `(path, length, SHA-256)` approval, name and parent checks, content scans and review of forget requests before restore. Restore Phase V checks the same external authority before reading versions or creating targets. Invalid authority returns exit `9` with zero target entries. Backup and each invoked drill use one verified approval snapshot per invocation. A drill checks the same pinned digest before using the snapshot for primary and fallback validation.

Record the observed digest as `approvalSha256` in every run's normal `runs.log` row when one is written and in every newly published manifest. Report the digest in the stdout summary when the bytes were read and hashed, including a mismatch. Keep lease-gated logging. A mismatch at R2 produces stdout and exit status only (`published=0`, `logWritten=0`). Dry runs and lease refusals produce no new run row or manifest. Existing log-write failure handling still applies. The manifest digests describe the authority used at capture. A retained version is revalidated against current reviewed exact tuples and applicable forget-request decisions even when the capture digest differs after an approval rotation.

## §4 Phase R and W1 boundary

The registered action loads `D:\omb-memory-backup\bin\Backup-BotMemory.ps1`, which imports its sibling `WS3-Gates.ps1` before R2. Amend the literal backup-root boundary in r8 §4 and the corresponding §10 and §13 checks to allow only read-only startup access to those two pinned code files and path resolution required to open them. Phase R permits zero opens, reads, metadata checks, enumerations or writes for backup data. This covers `run.lock`, `claims.log`, `runs.log`, `versions`, `pending`, `restore-tests` and every other backup-root entry. Phase R permits zero writes anywhere in the backup root. `Restore-Drill.ps1` first loads when a later phase invokes a drill.

After successful R2 and R3, normal backup calls the shared same-root create-or-open lease routine internally at W1. It holds that exclusive lease through P3. The restore command's independent lease switches stay fixture-only, with live calls refused before backup-data access. Standalone scratch restore retains its existing-lock path after Phase V approval validation. In-process backup drills must present the current same-root lease. Restore initializes native support in common startup before any native-dependent path or lock check.

## Accepted risk for Ryan

Any process running as 28030, including every bot, can change the approval input or the task. WS3 detects a changed approval input (hash mismatch stops the run) but cannot prevent it. Prevention needs a separate password account and a UAC policy change, which only Ryan can set up.

The hash check assumes the reviewed runtime and its expected digest are the ones executing. The task, runtime, local evidence and local copies of the pin are also within the shared identity's reach. The two review records support comparison against the approved revision. Runtime activation and Ryan's acceptance are separate from design review.

## Implementation boundary

See [the installed-script gap list](step4a-alt2-scriptgaps.md). The design reuses the registered identity, r8 backup and scratch-restore boundaries, and local synthetic fixtures. Offline source-volume enrollment, an NTFS hard-link enrollment ledger, elevated ETW collectors, a disposable fixture machine, a protected scheduler namespace and the Local Service principal are out of scope. Live-source restore remains subject to r8's separate per-attempt authorization.
