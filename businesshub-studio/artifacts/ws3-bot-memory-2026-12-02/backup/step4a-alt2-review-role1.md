# WS3 step 4a-alt2 — Track A, Option C, Round 2

## Conclusion

- APPROVED. This is Role 1’s initial review of the two pinned Round 2 design drafts. The three Round 1 remediation items are resolved in the design.

## Subject of review

- Backend Lead · `design-r8-amendment-s3c-draft.md` · SHA-256 `C9E08DCADB4FB88FB7B5031C095FE88F47B91C2FB46EA917BB97831A7E76B982`
- Backend Lead · `step4a-alt2-scriptgaps.md` · SHA-256 `6F0A8C5296A7662335284D7DFC8FE41E34EEB3B9C11A0299D2958DB45844862E`
- This verdict supersedes the Round 1 rejection at this path. Its prior SHA-256 was `8073AC37767E2466AE20D942E43B76B3595DBBEC4DF44747F3D3CA95CB64D3F5`.

## Review basis

- `Get-FileHash -Algorithm SHA256` matched both drafts, the prior verdict and the r8 baseline `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94`. Both drafts decoded as strict UTF-8 without a BOM. All 28 source-range references resolved in installed scripts and repository fixtures. The installed hashes matched the gap list.

  | Installed script | SHA-256 |
  | --- | --- |
  | `Backup-BotMemory.ps1` | `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC` |
  | `Restore-Drill.ps1` | `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C` |
  | `WS3-Gates.ps1` | `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7` |

- Round 1 item 1. The cross-reference at gap-list line 37 matches the shared initializer and common startup at lines 19 and 21. The installed initializer runs only in the fixture branch at `Restore-Drill.ps1:692`. Directory and lock checks at lines 329–363 depend on its type. The revised common startup initializes the type before either check. Gap-list line 31 requires fresh `-NoProfile` processes with the type absent at entry. It covers W1 for both triggers and standalone Phase V through the existing-lock path.
- Round 1 item 2. The cross-reference at gap-list line 38 matches amendment line 21 and gap-list lines 19–21 and 31. The installed W1 path calls the public restore switches at `Backup-BotMemory.ps1:586–599`. The revision moves create-or-open into backup W1 after R2 and R3. The independent switch entry at `Restore-Drill.ps1:701–709` stays fixture-only. The fixtures specify live-branch refusal before backup-data access, contention exit `4`, foreign-lease rejection and same-root lease ownership through P3 for both triggers.
- Round 1 item 3. The cross-reference at gap-list line 39 matches amendment line 19 and gap-list lines 17 and 29. The registered entry and `Backup-BotMemory.ps1:540` account for the two pinned code paths. Line 501 computes the drill path and lines 466–477 invoke it later. The Phase R exception permits read-only startup access to the entry and shared gate scripts and path resolution required to open them. All backup-data opens, reads, metadata checks, enumerations and writes are excluded. Zero writes are allowed anywhere under the backup root. The synthetic production layout covers manual, scheduled, F20 and F22 paths and requires the metadata-only negative control to fail the I/O assertion.
- Amendment lines 7 and 25 preserve the exact enforcement line and Ryan risk paragraph checked in Round 1. Lines 9–11 retain principal `28030` at `Limited` and specify the fixed external default-stream input `C:\Program Files\OpenMausBot-WS3-Approval\approved-content-basis.json`. They require review of the same full digest in the approval revision, He’s dispatch log and the separately pinned `WS3-Gates.ps1`. Gap-list line 15 requires a non-reparse path chain, opened-instance validation and SHA-256 over the exact bytes sent to the strict parser. Amendment line 27 records the dependence on the reviewed runtime and pin under the shared identity. The approval digest is pending.
- Amendment lines 13–15 and gap-list lines 16, 18 and 21–22 preserve R2 exit `8` for invalid authority before backup-data I/O and source-body reads. A readable mismatch reports the observed digest in stdout with `published=0` and `logWritten=0`. A valid authority with a missing name remains R2 exit `2`. The new manifest carries `approvalSha256` before scan and publication. A normal P3 row carries it only under the W1 lease, subject to existing log-write failure handling. Dry runs and lease refusals create neither record. The synthetic checks join stdout, the P3 row and the manifest by `runId` and `trigger` and forbid attributing a prior row.
- Each restore invocation validates one approval snapshot before version and journal access and uses it for primary and fallback checks. Invalid authority exits Phase V with `9` and zero target entries. The revised reader handles both exact schema-3 shapes. Retained versions are revalidated against current exact tuples and applicable forget decisions. Gap-list lines 30–31 cover W9 refusal before publication and P2 refusal after publication with zero prunes and prior versions intact.

## Remediation items

- None.

This was static design review. Fixture execution, live task and ACL state, approval digest publication, installation and runtime behavior remain unverified in this round. Track A acceptance awaits Role 2 review of these exact pins and Role 1 confirmation. Ryan’s risk decision and any live authorization remain separate.
