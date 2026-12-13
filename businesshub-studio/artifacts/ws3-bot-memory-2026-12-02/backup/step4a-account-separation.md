# WS3 §14 step 4a — account separation blocked

Result: NEEDS INPUT. Worker1 cannot enforce the §3 approval-file boundary with the current Windows identities. The scheduled task principal and the shell have the same Windows SID. Owner queries succeeded for all 40 observed OpenMausBot processes, and all 40 matched that SID. The task uses an interactive sign-in and limited privileges. The shell was not elevated. No separate Role 1 Windows identity was evidenced.

## Pins and clean state

- Design r8 SHA-256: `5BACE4249C6C8655B169346AF8CDA588FEC29F3BAC2036AC52E28D572BB28D94`.
- Accepted step 3 round 2 receipt SHA-256: `FFFDB90EAAAB8326327901F6EED5D4EB47676F8306C36491E50E6C37313D3855`.
- Backend Assistant's read-only clean-state check was accepted. Backend Lead independently reproduced the results with `Get-ScheduledTask`, `Get-ScheduledTaskInfo`, `Test-Path`, `Get-ChildItem -Force`, and `Get-FileHash`.
- Task state: Disabled, Enabled=False, LastTaskResult=267011. Versions directory exists with 0 entries, including hidden entries. The run log is absent.
- Backup-BotMemory.ps1 SHA-256: `A8CD0E44A38A872AF0318CD66AFF0D54AE6369126DECBE39EA14C9DD4067CCBC`.
- Restore-Drill.ps1 SHA-256: `605D18BD557DBEC0AE17BB6DBAF9596E9F245DC53E0D42545FA54FA49FDC0E4C`.
- WS3-Gates.ps1 SHA-256: `F8DD6E5DA5517567AD4D97A53A7DEB468EE62DCA4EB99EC7B859457934270AC7`.

## Decision for He

1. Default. Give Role 1 a separate, non-admin Windows identity with read-only access to the scoped source and sole approval-file write and replace rights. Keep the accepted scheduled task principal. Verify an actual Role 1 process runs under the separate identity.
2. Keep Role 1 on the current identity and designate a separate, non-admin backup and restore account. Re-review the task principal and shared setup. The backup currently derives its live source from the running account's Windows profile, so this option needs explicit source configuration and access to the existing source.

For either option, verify effective rights on the approval file and its parent path. The reviewer must be able to write and replace the file. The run account must be able to read it and must be denied modification, deletion, replacement, permission changes, and ownership changes. Use a regular default-stream file outside both roots and check each path component for reparse points.

## Stopped at the identity gate

Live source inventory and tuple draft are pending. Candidate path count and total bytes were not measured. No live memory file was opened. No approval input was created. No task, backup-root or memory changes were made, and no backup, dry run, or drill was executed. Track A review was not started.

The hash-matched scripts also need reviewed live approval-path setup before F20 or F22. The backup entry point assigns its approval path only in fixture mode, and the restore entry point rejects the live branch.
