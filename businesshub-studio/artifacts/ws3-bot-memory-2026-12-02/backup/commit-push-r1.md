# WS3 commit and push receipt, round 1

## Source commit

- Branch refs/heads/ws3/slice4b-publication on origin.
- Source commit ddd2056ecc924d0ce1401ef3461574500ef0a78c and scanned tree 50163e6424b81fe77fd55043ba49cf9abecb4d5c.
- 191 changed source paths, all under businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/.
- design-r8.md SHA-256 5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94.
- backup/delivery-alt5-r1.md SHA-256 4F59D8FABC3B286ADC9B579920071760E16259B70318A13DDB571ADB8CAF998C.

## Staged scan

He rulings 2026-12-11, reports ffd4d982 and abfd3a50.

The scan decoded all 191 staged blobs, including both UTF-16 XML files. It checked for credentialed URLs, email addresses, token and key formats, literal credential assignments, and live memory file or transcript indicators. It found exactly two hits, both allowed. The email within the split URL counted as part of the same hit.

- backup/tests/Backup-BotMemory.checks.ps1:263 — split credentialed URL. <code>('https://' + 'fixture:example&#64;example.invalid/')</code>
- backup/tests/Backup-BotMemory.checks.ps1:336 — AWS access-key-shaped filename. <code>$badName = "$workspace/memory/AKIA&#65;BCDEFGHIJKLMNOP.md"</code>

The receipt uses HTML character references to display the two literals without adding copies that match the scanner. All nine PowerShell scripts passed syntax parsing. Runtime tests were outside this commit-and-push task.

## Remote read-back

| Ref | Before source push | After source push |
| --- | --- | --- |
| refs/heads/main | 5454f1317d8af61d18c32b9260600a198b4c6444 | 5454f1317d8af61d18c32b9260600a198b4c6444 |
| refs/heads/ws3/slice4b-publication | Absent | ddd2056ecc924d0ce1401ef3461574500ef0a78c |

Only the destination branch ref was sent in the non-force push.

## Live state before and after source push

- OpenMausBot-MemoryBackup was Disabled, enabled false, result 267011, principal 28030, Interactive, Limited.
- The versions directory had zero entries. The run log and approval file were absent.
- Installed Backup-BotMemory.ps1 SHA-256 A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC.
- Installed Restore-Drill.ps1 SHA-256 605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C.
- Installed WS3-Gates.ps1 SHA-256 F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7.

## Source commit paths

- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/Backup-BotMemory.ps1
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/OpenMausBot-MemoryBackup.xml
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/Restore-Drill.ps1
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/WS3-Gates.ps1
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/confirm-alt3-r1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/confirm-alt4-r1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/confirm-alt5-r1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/confirm-install-r1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/confirm-register-r2-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/confirm-slice4b-r2-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/confirm-slice4c-r1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/acceptance-r12-he.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/changelog-r7.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/design-r10.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/design-r11.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/design-r12.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/design-r2.1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/design-r2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/design-r4.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/design-r5.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/design-r6.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/design-r7.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/design-r8.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/design-r9.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/design.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/r2-string-checks.ps1
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r10-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r10-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r11-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r11-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r12-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r12-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r2.1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r2.1-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r4-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r4-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r5-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r5-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r6-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r6-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r7-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r7-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r8-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r8-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r9-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/converged/signoff-r9-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-alt3-r1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-alt4-r1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-alt5-r1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-install-r1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-register-r1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-register-r2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice1-r4.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice2-r1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice2-r2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice2-r3.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice3-r1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice3-r2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice3-r3.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice4-r1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice4a-r1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice4b-r1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice4b-r2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/delivery-slice4c-r1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/design-r8-amendment-f39.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/design-r8-amendment-s3-draft.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/design-r8-amendment-s3c-draft.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/k7-convergence-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/k7-convergence-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/register-r2-task.xml
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-alt3-r1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-alt3-r1-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-alt4-r1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-alt4-r1-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-alt5-r1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-alt5-r1-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-install-r1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-install-r1-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-register-r1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-register-r2-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-register-r2-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-role1-on-converged-r1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-role1-on-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-role2-on-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice1-r2-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice1-r2-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice1-r3-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice1-r3-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice1-r4-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice1-r4-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice1-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice2-r1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice2-r1-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice2-r2-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice2-r2-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice2-r3-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice2-r3-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice3-r1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice3-r1-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice3-r2-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice3-r3-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice3-r3-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice4b-r1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice4b-r2-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice4b-r2-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice4c-r1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/review-slice4c-r1-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/role1/design.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/role2/design.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/step4a-account-separation.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/step4a-alt-confirm-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/step4a-alt-options.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/step4a-alt-review-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/step4a-alt-review-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/step4a-alt2-confirm-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/step4a-alt2-review-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/step4a-alt2-review-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/step4a-alt2-scriptgaps.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/tests/Backup-BotMemory.checks.ps1
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/tests/Lease-Boundary.checks.ps1
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/tests/Option-C-Startup.checks.ps1
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/tests/Restore-Drill.checks.ps1
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/tests/WS3-Gates.checks.ps1
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/decisions-ryan-2026-12-02-r3.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/design-r6.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/design-r7.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/design-r8-amendment-k7.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/design-r8.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/audit.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/changelog-v1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/changelog-v2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/changelog-v3.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/plan.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/signoff-v1-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/signoff-v1-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/signoff-v2-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/signoff-v2-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/signoff-v3-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/signoff-v3-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/signoff-v31-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/signoff-v31-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/synapsevault-eval.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/v1/audit.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/v1/changelog-v1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/v1/plan.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/v1/synapsevault-eval.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/v1/verdict.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/v2/plan.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/v3/plan.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/joint/verdict.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/response-r6.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/response-r7.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/response-r8.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/role1/audit.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/role1/cross-review.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/role1/plan.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/role1/synapsevault-eval.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/role2/audit.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/role2/cross-review.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/role2/plan.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/role2/synapsevault-eval.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/role2/verdict.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/signoff-r6-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/signoff-r6-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/signoff-r7-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/signoff-r7-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/signoff-r8-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/signoff-r8-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/crossreview-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/crossreview-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/drill-budget-proposal-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/drill-budget-proposal-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/drill-crossreview-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/drill-crossreview-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/drill-filing-receipt-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/drill-filing-receipt-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/filing-list-reconciled-r2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/filing-list-reconciled-r3.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/filing-list-reconciled.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/filing-list-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/filing-list-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/filing-receipt-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/filing-receipt-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/migration-receipt-r3-role1-slice2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/migration-receipt-r3-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/migration-receipt-r3-role2-slice2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/migration-receipt-r3-role2.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/pin-lists-verified.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/signoff-reconciled-r2-role1.md
- businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/stage1/signoff-reconciled-r2-role2.md
