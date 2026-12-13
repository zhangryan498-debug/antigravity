# Synthetic lease boundary checks; no live backup or bot memory is used.
$ErrorActionPreference = 'Stop'
$drill = Join-Path $PSScriptRoot '..\Restore-Drill.ps1'
$root = Join-Path ([IO.Path]::GetTempPath()) ('ws3-restore-fixture-' + [guid]::NewGuid().ToString('N'))
$foreignRoot = Join-Path ([IO.Path]::GetTempPath()) ('ws3-restore-fixture-' + [guid]::NewGuid().ToString('N'))
function Assert-Check([bool]$Condition, [string]$Name) {
    if (-not $Condition) { throw "Failed: $Name" }
    Write-Output "$Name passed"
}
. (Join-Path $PSScriptRoot '..\WS3-Gates.ps1')
$policy = @{ schema=2; policyRevision=1; gateProfile=$ws3GateProfile
    limits=@{maxFiles=100; maxMarkdownFileBytes=65536; maxTeamMemoryBytes=65536; maxTotalBytes=1048576; maxManifestBytes=1048576}
    revocations=@{blockedVersions=@(); blockedContentSha256=@()} } | ConvertTo-Json -Depth 5
try {
    foreach ($fixture in @($root, $foreignRoot)) {
        [void][IO.Directory]::CreateDirectory((Join-Path $fixture 'source'))
        $backup = Join-Path $fixture 'backup'
        [void][IO.Directory]::CreateDirectory((Join-Path $backup 'pending\p-20261201T000000Z-0123456789abcdef'))
        [IO.File]::WriteAllText((Join-Path $fixture 'approvals.json'), $policy)
        [IO.File]::WriteAllBytes((Join-Path $backup 'run.lock'), [byte[]](1,2,3,4))
        [IO.File]::WriteAllText((Join-Path $backup 'claims.log'), "claim p-20261201T000000Z-0123456789abcdef`n", [Text.UTF8Encoding]::new($false))
    }
    $backup = Join-Path $root 'backup'
    $lockPath = Join-Path $backup 'run.lock'
    $journal = Join-Path $backup 'claims.log'
    $pending = Join-Path $backup 'pending\p-20261201T000000Z-0123456789abcdef'
    $pin = (Get-FileHash -LiteralPath (Join-Path $root 'approvals.json')).Hash
    $lockBefore = [Convert]::ToBase64String([IO.File]::ReadAllBytes($lockPath))
    $journalBefore = [Convert]::ToBase64String([IO.File]::ReadAllBytes($journal))
    $lease = & $drill -FixtureRoot $foreignRoot -AcquireRunLock
    Assert-Check ($LASTEXITCODE -eq 0 -and $null -ne $lease -and $lease.IsOpen) 'W1 acquisition returns open lease'
    try {
        $disposedLease = & $drill -FixtureRoot $root -AcquireRunLock
        Assert-Check ($LASTEXITCODE -eq 0 -and $null -ne $disposedLease -and $disposedLease.IsOpen) 'W9 same-root lease acquired'
        $disposedLease.Dispose()
        Assert-Check (-not $disposedLease.IsOpen) 'W9 same-root lease disposed'
        $restoreTests = Join-Path $backup 'restore-tests'
        foreach ($validate in $true, $false) {
            foreach ($case in 'missing', 'disposed', 'foreign') {
                $arguments = @{ FixtureRoot=$root; FixtureApprovalSha256=$pin; ExpectedParentApprovalSha256=$pin; Version=$pending; ValidateOnly=$validate }
                if ($case -ceq 'disposed') { $arguments.RunLock = $disposedLease }
                if ($case -ceq 'foreign') { $arguments.RunLock = $lease }
                $output = @(& $drill @arguments)
                $code = $LASTEXITCODE
                $receipt = if ($output.Count -eq 1) { $output[0] | ConvertFrom-Json } else { $null }
                Assert-Check ($code -eq 9 -and $null -ne $receipt -and $receipt.exit -eq 9 -and $receipt.phase -ceq 'V' -and $receipt.admissionFailures -eq 0 -and
                    $receipt.offAllowlist -eq 1 -and $receipt.approvalInputInvalid -eq 0 -and $receipt.capExceeded -eq 0 -and
                    $receipt.approvalSha256 -ceq $pin.ToLowerInvariant()) "W9 $case lease rejected after schema 2 admission validate=$validate"
                Assert-Check ([Convert]::ToBase64String([IO.File]::ReadAllBytes($journal)) -ceq $journalBefore) "W9 $case lease preserves journal bytes"
                Assert-Check ([Convert]::ToBase64String([IO.File]::ReadAllBytes($lockPath)) -ceq $lockBefore) "$case preserves lock bytes"
                $entries = if ([IO.Directory]::Exists($restoreTests)) { @([IO.Directory]::EnumerateFileSystemEntries($restoreTests)) } else { @() }
                Assert-Check ($entries.Count -eq 0) "W9 $case lease creates no restore entries"
                Assert-Check ($lease.IsOpen) "W9 $case lease preserves foreign lease"
            }
        }
        $foreignBackup = Join-Path $foreignRoot 'backup'
        $foreignLock = Join-Path $foreignBackup 'run.lock'
        Assert-Check ($lease.IsCurrent($foreignLock)) 'foreign lease remains current on its own root'
        $global:Ws3LeaseReads = 0
        $hook = Set-PSBreakpoint -Script $drill -Command Read-Version -Action { $global:Ws3LeaseReads++ }
        try {
            $arguments.FixtureRoot = $foreignRoot
            $arguments.ValidateOnly = $true
            $arguments.Version = Join-Path $foreignBackup ('pending/' + (Split-Path $pending -Leaf))
            $control = & $drill @arguments | ConvertFrom-Json
            Assert-Check ($global:Ws3LeaseReads -eq 1 -and $control.offAllowlist -eq 0 -and
                $control.approvalSha256 -ceq $pin.ToLowerInvariant()) 'foreign lease usable for pending read on its own root'
        } finally { Remove-PSBreakpoint $hook; Remove-Variable Ws3LeaseReads -Scope Global }
    } finally { if ($lease) { $lease.Dispose() } }
    $stream = [IO.File]::Open($foreignLock, 'Open', 'ReadWrite', 'None')
    try { Assert-Check $stream.CanWrite 'exclusive reacquisition after release' } finally { $stream.Dispose() }
} finally {
    $temp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
    foreach ($fixture in @($root, $foreignRoot)) {
        if ([IO.Path]::GetDirectoryName($fixture.TrimEnd('\')) -eq $temp -and
            [IO.Path]::GetFileName($fixture) -cmatch '\Aws3-restore-fixture-[a-f0-9]{32}\z' -and
            [IO.Directory]::Exists($fixture)) { [IO.Directory]::Delete($fixture, $true) }
    }
}
