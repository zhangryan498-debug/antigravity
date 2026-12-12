# Synthetic checks for WS3 backup. Windows PowerShell 5.1.
param([switch]$InventoryOnly, [switch]$AuthorityOnly, [switch]$UninstallOnly, [switch]$F55Only)

$ErrorActionPreference = 'Stop'
$backupScript = Join-Path $PSScriptRoot '..\Backup-BotMemory.ps1'
. (Join-Path $PSScriptRoot '..\WS3-Gates.ps1')
$utf8 = [Text.UTF8Encoding]::new($false)
$passes = [ordered]@{}
$fixture = Join-Path ([IO.Path]::GetTempPath()) ('ws3-backup-fixture-' + [guid]::NewGuid().ToString('N'))
$source = Join-Path $fixture 'source'
$backup = Join-Path $fixture 'backup'
$approval = Join-Path $fixture 'approvals.json'
$workspace = "workspaces/$($ids[0])"
$note = "$workspace/memory/normal.md"
$team = 'team-memory.json'

function Assert-Case([string]$Case, [bool]$Passed) {
    if (-not $Passed) { throw "Failed: $Case" }
    if (-not $passes.Contains($Case)) { $passes[$Case] = 0 }
    $passes[$Case]++
}

function Set-FixtureFile([string]$Path, [string]$Text) {
    $fullPath = Join-Path $source $Path
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($fullPath))
    [IO.File]::WriteAllText($fullPath, $Text, $utf8)
}

function Block-FixtureDigest([string]$Path) {
    $policy = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($approval))
    $policy.revocations.blockedContentSha256 = @((Get-FileHash -LiteralPath $Path).Hash.ToLowerInvariant())
    [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $policy -Depth 5), $utf8)
}

function Get-BackupSnapshot([string]$Root = $backup) {
    if (-not [IO.Directory]::Exists($Root)) { return 'absent' }
    return (@(Get-ChildItem -LiteralPath $Root -Force -Recurse |
        Sort-Object FullName | ForEach-Object {
            if ($_.PSIsContainer) { "d|$($_.FullName)" }
            else { "f|$($_.FullName)|$((Get-FileHash -LiteralPath $_.FullName).Hash)" }
        }) -join [char]10)
}

function Invoke-Backup([int]$Expected, [string]$Step, [string[]]$Options = @('-DryRun'),
    [string]$FixturePath = $fixture, [int]$Published = 0, [switch]$RejectDrill, [string]$Pin) {
    $fault = $null
    if ($RejectDrill) {
        # Keep capture-only assertions isolated from the history created by a successful publication.
        $boundary = Select-String -LiteralPath $backupScript -SimpleMatch '$fallbacks = @($history'
        $fault = Set-PSBreakpoint -Script $backupScript -Line $boundary.LineNumber -Action {
            [IO.File]::Delete($manifestPath)
        }
    }
    try {
        if (-not $PSBoundParameters.ContainsKey('Pin')) {
            $Pin = if ([IO.File]::Exists($approval)) { (Get-FileHash -LiteralPath $approval).Hash } else { '0' * 64 }
        }
        $lines = @(& $backupScript -FixtureRoot $FixturePath -FixtureApprovalSha256 $Pin @Options)
        $actual = $LASTEXITCODE
    } finally {
        if ($fault) { Remove-PSBreakpoint -Breakpoint $fault }
    }
    if ($lines.Count -ne 1) { throw "Expected one summary at $Step." }
    $summary = ConvertFrom-Json -InputObject $lines[0]
    $process = [Diagnostics.Process]::GetCurrentProcess()
    if ($actual -ne $Expected -or $summary.exit -ne $actual -or $summary.step -cne $Step -or $summary.published -ne $Published) {
        throw "Expected $Expected at $Step. Got $($lines[0])"
    }
    Assert-Case 'R0 run identity and summary' ($summary.runId -ceq ('{0}-{1}' -f $PID, $process.StartTime.ToUniversalTime().Ticks) -and
        $summary.stamp -cmatch '\A\d{8}T\d{6}Z\z' -and $summary.phase -ceq $Step.Substring(0, 1) -and
        $summary.version -ceq $(if ($Published) { $summary.stamp } else { '' }) -and
        $null -eq $summary.PSObject.Properties['skipped'])
    if ($Published) {
        $manifestPath = Join-Path $FixturePath "backup/versions/$($summary.version)/manifest.json"
        $publishedManifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
        Assert-Case 'W10 manifest records the admitted approval digest' (
            $publishedManifest.approvalSha256 -ceq $Pin.ToLowerInvariant())
    }
    return $summary
}


function Write-Policy([int]$MaxFiles = 16, [int]$TeamBytes = 1024, [int]$TotalBytes = 16384) {
    $data = @{
        schema = 2; policyRevision = 1; gateProfile = $ws3GateProfile
        limits = @{ maxMarkdownFileBytes = 1024; maxTeamMemoryBytes = $TeamBytes; maxTotalBytes = $TotalBytes; maxFiles = $MaxFiles; maxManifestBytes = 65536 }
        revocations = @{ blockedVersions = @(); blockedContentSha256 = @() }
    }
    [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $data -Depth 5), $utf8)
}

function New-CaptureFixtureDriver([string]$Bin) {
    [void][IO.Directory]::CreateDirectory($Bin)
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot '..\WS3-Gates.ps1') -Destination $Bin
    $driver = Join-Path $Bin 'Backup-BotMemory.ps1'
    Copy-Item -LiteralPath $backupScript -Destination $driver
    # Validate staged files for capture-only cases. The W9 scratch-copy case uses the real drill.
    $child = @'
param($RunLock,$Version,$FallbackVersions,[switch]$ValidateOnly,[switch]$ReadHistory,
    [switch]$VerifyCapturedSubset,$ExpectedParentApprovalSha256,$EligibleFallbackNotePaths,$FixtureRoot,$FixtureApprovalSha256)
$manifest = Get-Content (Join-Path $Version 'manifest.json') -Raw | ConvertFrom-Json
if ($manifest.schema -ne 4 -or @($manifest.PSObject.Properties.Name).Count -ne 17) { throw 'Expected schema 4 17-field manifest.' }
if ($manifest.approvalSha256 -cne $ExpectedParentApprovalSha256) { throw 'Fixture pin mismatch.' }
foreach ($file in $manifest.files) {
    $body = Get-Item (Join-Path "$Version/payload" $file.path)
    if ($body.Length -ne $file.bytes -or (Get-FileHash $body.FullName).Hash -ine $file.sha256) { throw 'Invalid capture.' }
}
$supplied = 0
if (!$manifest.classCounts.notes -and $manifest.fallbackNotePaths.Count) {
    foreach ($prior in $FallbackVersions) {
        $old = Get-Content (Join-Path $prior 'manifest.json') -Raw | ConvertFrom-Json
        $copy = $old.files | Where-Object { $_.path -cin $manifest.fallbackNotePaths } | Select-Object -First 1
        if ($copy -and (Get-FileHash (Join-Path "$prior/payload" $copy.path)).Hash -ieq $copy.sha256) {
            $supplied = 1
            break
        }
    }
}
$missing = @($manifest.unrestorableRequired)
$exitCode = if ($missing.Count -and !$VerifyCapturedSubset) { 9 } else { 0 }
@{ exit=$exitCode; phase=$(if ($exitCode) {'V'} else {'W'}); manifest=$manifest; missingRequired=$missing.Count
    missingRequiredPaths=$missing; verifiedHashes=$manifest.fileCount+$supplied; fallbackSupplied=$supplied
    admissionFailures=0; approvalInputInvalid=0; capExceeded=0 } | ConvertTo-Json -Depth 12 -Compress
exit $exitCode
'@
    [IO.File]::WriteAllText((Join-Path $Bin 'Restore-Drill.ps1'),$child,$utf8)
    return $driver
}

function Test-CaptureLimits {
    function Start-Sleep { param([int]$Milliseconds, [int]$Seconds) }
    function Get-FileHash {
        param([Parameter(Position=0)][string]$Path, [string]$LiteralPath)
        $p = if ($LiteralPath) { $LiteralPath } else { $Path }
        $s = [Security.Cryptography.SHA256]::Create()
        try { [pscustomobject]@{ Hash = [BitConverter]::ToString($s.ComputeHash([IO.File]::ReadAllBytes($p))).Replace('-', ''); Path = $p } }
        finally { $s.Dispose() }
    }
    $realDriver = [IO.Path]::GetFullPath($backupScript)
    $captureDriver = New-CaptureFixtureDriver (Join-Path $fixture 'capture-bin')
    $backupScript = $captureDriver
    $endLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$late = Get-Inventory').LineNumber
    $firstLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$first = Read-Source $Path').LineNumber
    $compareLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$comparison = Read-Source $Path').LineNumber
    $stagedLine = (Select-String -LiteralPath $backupScript -SimpleMatch 'Assert-RegularFile $target').LineNumber
    foreach ($mode in 'manual','dry') {
        foreach ($case in 'C4 locked growth','C5 locked growth','denied','oversized','later denied','later oversized','team denied','note replay denied','team oversized','comparison growth','stage growth','total','retry','skip','torn JSON','torn UTF8','all changing','missing standing','fallback') {
            if ($mode -eq 'dry' -and $case -in 'stage growth','C4 locked growth','C5 locked growth') { continue }
            if ($mode -eq 'dry' -and $case -in 'all changing','missing standing','fallback') { continue }
            $backupScript = if ($mode -eq 'manual' -and $case -eq 'skip') { $realDriver } else { $captureDriver }
            $caseRoot = Join-Path ([IO.Path]::GetTempPath()) ('ws3-backup-fixture-' + [guid]::NewGuid().ToString('N'))
            $source = Join-Path $caseRoot 'source'
            $backup = Join-Path $caseRoot 'backup'
            $approval = Join-Path $caseRoot 'approvals.json'
            [void][IO.Directory]::CreateDirectory($backup)
            foreach ($id in $ids) {
                [void][IO.Directory]::CreateDirectory((Join-Path $source "workspaces/$id/memory"))
                Set-FixtureFile "workspaces/$id/MEMORY.md" 'standing'
            }
            Set-FixtureFile $team '{}'
            Set-FixtureFile $note 'clean'
            Set-FixtureFile "$workspace/memory/other.md" 'other'
            if ($case -eq 'fallback') { [IO.File]::Delete((Join-Path $source "$workspace/memory/other.md")) }
            Write-Policy
            $policyDoc = Get-Content -Raw $approval | ConvertFrom-Json
            $policyDoc.limits.maxTeamMemoryBytes = 16
            $policyDoc.limits.maxMarkdownFileBytes = 16
            $exact = 2 + 8 * $ids.Count + 10
            $policyDoc.limits.maxTotalBytes = $exact
            if ($case -eq 'total') { $policyDoc.limits.maxTotalBytes = $exact - 1 }
            Set-FixtureFile $note 'blocked'
            $policyDoc.revocations.blockedContentSha256 = @((Get-FileHash (Join-Path $source $note)).Hash.ToLowerInvariant())
            Set-FixtureFile $note 'clean'
            [IO.File]::WriteAllText($approval, ($policyDoc | ConvertTo-Json -Depth 5), $utf8)
            $pathUnderTest = $note
            if ($case -like 'team *') {
                $pathUnderTest = $team
                if ($case -eq 'team denied') {
                    $policyDoc.revocations.blockedContentSha256 = @((Get-FileHash (Join-Path $source $team)).Hash.ToLowerInvariant())
                    [IO.File]::WriteAllText($approval, ($policyDoc | ConvertTo-Json -Depth 5), $utf8)
                } else {
                    # Keep the Markdown cap above this length to detect a wrong class lookup.
                    $policyDoc.limits.maxMarkdownFileBytes = 32
                    [IO.File]::WriteAllText($approval, ($policyDoc | ConvertTo-Json -Depth 5), $utf8)
                    Set-FixtureFile $team ('"' + ('x' * 15) + '"')
                }
            }
            if ($case -eq 'team denied') { $replayPolicy = [IO.File]::ReadAllBytes($approval) }
            if ($case -eq 'note replay denied') {
                Set-FixtureFile $team '{ }'
                Set-FixtureFile $note '{}'
                [IO.File]::WriteAllBytes($approval,$replayPolicy)
            }
            if ($case -eq 'missing standing') { $pathUnderTest = "$workspace/MEMORY.md" }
            if ($case -eq 'fallback') {
                $seed = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-11-01T00:00:00Z') -FixturePath $caseRoot -Published 1
            }
            if ($case -like 'torn*') {
                if ($case -eq 'torn JSON') { $pathUnderTest = $team }
                if ($case -eq 'torn JSON') { Set-FixtureFile $team '{' }
                else { [IO.File]::WriteAllBytes((Join-Path $source $pathUnderTest), [byte[]]@(255)) }
            }
            $probe = @{ path = $pathUnderTest; file = Join-Path $source $pathUnderTest; sibling = Join-Path $source "$workspace/memory/other.md"; case = $case; n = 0; writes = 0 }
            $global:Ws3CaptureTest = $probe
            $hooks = @()
            try {
                if ($backupScript -eq $realDriver) {
                    $realDrill = Join-Path (Split-Path $realDriver) 'Restore-Drill.ps1'
                    $site = @(Select-String -LiteralPath $realDrill -SimpleMatch '$verified = Read-VerifiedTree $data')
                    Assert-Case 'F11a unique scratch verification boundary' ($site.Count -eq 1)
                    $probe.siblingPath = "$workspace/memory/other.md"
                    $hooks += Set-PSBreakpoint -Script $realDrill -Line $site[0].LineNumber -Action {
                        $t = $global:Ws3CaptureTest
                        $t.scratchHash = (Get-FileHash -LiteralPath (Join-Path $data $t.siblingPath)).Hash
                        $t.drilledVersion = $Version
                    }
                }
                $hooks += Set-PSBreakpoint -Script $backupScript -Line $firstLine -Action {
                    $t = $global:Ws3CaptureTest
                    if ($Path -ceq $t.path) {
                        $t.n++
                        if ($t.n -eq 1) { $t.writes = $result.captureWrites; $t.claim = $stageName }
                        if ($t.case -ceq 'denied' -or ($t.case -ceq 'later denied' -and $t.n -eq 2)) {
                            [IO.File]::WriteAllText($t.file,'blocked')
                        }
                        if ($t.case -ceq 'oversized' -or ($t.case -ceq 'later oversized' -and $t.n -eq 2)) {
                            [IO.File]::WriteAllText($t.file,('X' * 17))
                        }
                    }
                }
                $hooks += Set-PSBreakpoint -Script $backupScript -Line $compareLine -Action {
                    $t = $global:Ws3CaptureTest
                    if ($t.case -eq 'all changing') {
                        $body = if ($Path -ceq 'team-memory.json') { '{"v":' + $attempt + '}' } else { 'test' + $attempt }
                        [IO.File]::WriteAllText((Join-Path $source $Path),$body)
                    } elseif ($Path -ceq $t.path) {
                        if ($t.case -eq 'skip' -and $t.n -eq 1) {
                            [IO.File]::WriteAllText($t.sibling,'fresh')
                        }
                        if ($t.case -in 'comparison growth','C5 locked growth') { [IO.File]::WriteAllText($t.file,('Y' * 17)) }
                        elseif ($t.case -in 'skip','missing standing','fallback' -or ($t.case -eq 'retry' -and $t.n -lt 3) -or ($t.case -like 'later*' -and $t.n -eq 1)) {
                            [IO.File]::WriteAllText($t.file,('test' + $t.n))
                        } elseif ($t.case -like 'torn*' -and $t.n -eq 1) { [IO.File]::WriteAllText($t.file,'{}') }
                    }
                }
                $hooks += Set-PSBreakpoint -Script $backupScript -Line $stagedLine -Action {
                    if ($Path -ceq $global:Ws3CaptureTest.path -and $global:Ws3CaptureTest.case -in 'stage growth','C4 locked growth') {
                        [IO.File]::WriteAllText($target,('Z' * 17))
                    }
                }
                $hooks += Set-PSBreakpoint -Script $backupScript -Line $endLine -Action {
                    $t = $global:Ws3CaptureTest
                    $file = Join-Path $payload $t.path
                    $t.staged = if ([IO.File]::Exists($file)) { [IO.File]::ReadAllText($file) }
                    $t.committed = $capturedBytes
                    $t.stageCount = @(Get-ChildItem $payload -File -Recurse).Count
                }
                if ($case -like 'C? locked growth') {
                    $condition = if ($case -eq 'C4 locked growth') { 'if ($staged.status' } else { 'if ($comparison.state -ceq' }
                    $line = (Select-String -LiteralPath $backupScript -SimpleMatch $condition).LineNumber
                    $hooks += Set-PSBreakpoint -Script $backupScript -Line $line -Action {
                        $t = $global:Ws3CaptureTest
                        if ($Path -ceq $t.path) {
                            # An open read handle on Windows denies deletion of the staged file.
                            $t.lock = [IO.File]::OpenRead($target)
                        }
                    }
                    $hooks += Set-PSBreakpoint -Script $backupScript -Command Stop-Backup -Action {
                        if ($global:Ws3CaptureTest.lock) { $global:Ws3CaptureTest.lock.Dispose() }
                    }
                }
                $skipped = $case -in 'skip','missing standing','fallback'
                $success = $skipped -or $case -in 'retry','torn JSON','torn UTF8'
                $expected = if ($case -like '*denied') { 2 } elseif ($skipped) { 6 } elseif ($case -eq 'all changing') { 5 } elseif ($success) { 0 } else { 8 }
                $opts = if ($mode -eq 'dry') { '-DryRun' } else { '-Trigger','manual' }
                $step = if ($mode -eq 'dry') { 'R4' } else { 'W4' }
                $publish = $mode -eq 'manual' -and $success
                if ($publish) { $step = 'P2' }
                if ($case -eq 'all changing') { $step = 'W5' }
                if ($case -eq 'all changing' -and $mode -eq 'manual') {
                    [void][IO.Directory]::CreateDirectory((Join-Path $backup 'versions'))
                    $versionsBefore = Get-BackupSnapshot (Join-Path $backup 'versions')
                }
                if ($case -eq 'fallback') { $opts += '-NowUtc','2026-11-02T00:00:00Z' }
                $r = Invoke-Backup $expected $step $opts -FixturePath $caseRoot -Published ([int]$publish)
                if ($case -like 'C? locked growth') {
                    Assert-Case "$case exits 8 and reports capacity despite denied deletion" (
                        $null -ne $probe.lock -and $r.exit -eq 8 -and $r.capExceeded -eq 1)
                }
                Assert-Case "$mode $case classification" ($r.capExceeded -eq [int]($expected -eq 8) -and
                    $r.admissionFailures -eq [int]($expected -eq 2) -and $r.approvalInputInvalid -eq 0)
                if ($case -in 'team denied','note replay denied') {
                    $digest = (Get-FileHash $probe.file).Hash.ToLowerInvariant()
                    $blocked = (Get-Content $approval -Raw | ConvertFrom-Json).revocations.blockedContentSha256
                    Assert-Case "$mode $case identical digest before staging" ($blocked.Count -eq 1 -and
                        $blocked[0] -ceq $digest -and $probe.n -eq 1 -and $probe.writes -eq $r.captureWrites -and
                        ($case -ne 'team denied' -or $r.captureWrites -eq 0))
                    Write-Host "F53d $mode $case path=$pathUnderTest digest=$digest attempts=$($probe.n) writesBefore=$($probe.writes) writesAfter=$($r.captureWrites) published=$($r.published) exit=$($r.exit) invalid=$($r.approvalInputInvalid) admission=$($r.admissionFailures) cap=$($r.capExceeded)"
                }
                if ($case -ne 'total') {
                    $attempts = if ($skipped -or $case -in 'all changing','retry') { 3 } elseif ($success -or $case -like 'later*') { 2 } else { 1 }
                    Assert-Case "$mode $case attempts" ($probe.n -eq $attempts)
                }
                if ($mode -eq 'dry') { Assert-Case "$case dry writes" ($r.captureWrites -eq 0 -and $r.logWritten -eq 0) }
                elseif ($publish) {
                    $version = Join-Path $backup "versions/$($r.version)"
                    $manifest = Get-Content (Join-Path $version 'manifest.json') -Raw | ConvertFrom-Json
                    $path = Join-Path "$version/payload" $pathUnderTest
                    $sum = ($manifest.files | Measure-Object bytes -Sum).Sum
                    $expectedBody = if ($case -eq 'retry') { 'test2' } else { '{}' }
                    $extraWrites = if ($skipped) { 3 } elseif ($case -eq 'retry') { 2 } else { 0 }
                    Assert-Case "$case capture accounting at publication" ($probe.committed -eq $sum -and
                        $probe.stageCount -eq $manifest.fileCount -and $r.captureWrites -eq $manifest.fileCount + $extraWrites -and
                        $r.attempts -eq $r.candidateFiles + $attempts - 1)
                    if ($skipped) {
                        Assert-Case "$case discards changed bytes" ($null -eq $probe.staged -and ![IO.File]::Exists($path) -and
                            $manifest.skipped.Count -eq 1 -and $manifest.skipped[0].path -ceq $pathUnderTest -and
                            $manifest.skipped[0].reason -ceq 'changing-after-3-attempts' -and $manifest.skipped[0].attempts -eq 3)
                    } else {
                        Assert-Case "$case accepted stage and publication" ($probe.staged -ceq $expectedBody -and
                            [IO.File]::ReadAllText($path) -ceq $expectedBody -and !$manifest.skipped.Count)
                    }
                    if ($case -eq 'skip') {
                        $rows = @(Get-Content -LiteralPath (Join-Path $backup 'runs.log') |
                            ForEach-Object { ConvertFrom-Json -InputObject $_ } | Where-Object runId -CEQ $r.runId)
                        $entry = $manifest.skipped[0]
                        $tuple = "$($entry.path)|$($entry.reason)|$($entry.attempts)|$($entry.observedChange.ToString().ToLowerInvariant())|$($entry.presentAtEnd.ToString().ToLowerInvariant())"
                        Assert-Case 'F11a successful run has one matching runs.log row with exit 6 published 1' (
                            $rows.Count -eq 1 -and $rows[0].exit -eq 6 -and $rows[0].published -eq 1)
                        Assert-Case 'F11a single runs.log skipped tuple matches manifest path reason and 3 attempts' (
                            $tuple -ceq "$pathUnderTest|changing-after-3-attempts|3|true|true" -and
                            $rows[0].skipped -is [array] -and $rows[0].skipped.Count -eq 1 -and $rows[0].skipped[0] -ceq $tuple)
                        Assert-Case 'F11a changed sibling published under original pin' (
                            [IO.File]::ReadAllText((Join-Path $version "payload/$workspace/memory/other.md")) -ceq 'fresh')
                        $record = @($manifest.files | Where-Object path -CEQ $probe.siblingPath)
                        Assert-Case 'F11a W9 restored sibling digest equals manifest and changed source' (
                            $probe.drilledVersion -ceq (Join-Path (Join-Path $backup 'pending') $probe.claim) -and
                            $record.Count -eq 1 -and $probe.scratchHash -ieq $record[0].sha256 -and
                            $probe.scratchHash -ieq (Get-FileHash -LiteralPath $probe.sibling).Hash -and
                            $r.approvalSha256 -ieq (Get-FileHash -LiteralPath $approval).Hash)
                    }
                    if ($case -eq 'fallback') {
                        Assert-Case 'F55 exact prior path' ($manifest.fallbackNotePaths.Count -eq 1 -and
                            $manifest.fallbackNotePaths[0] -ceq $note -and !$manifest.unrestorableRequiredCount -and
                            $r.fallbackSupplied -eq 1 -and [IO.File]::ReadAllText((Join-Path $backup "versions/$($seed.version)/payload/$note")) -ceq 'clean')
                    }
                    if ($case -eq 'missing standing') {
                        Assert-Case 'F54 first snapshot missing standing' ($manifest.unrestorableRequiredCount -eq 1 -and
                            $manifest.unrestorableRequired[0] -ceq $pathUnderTest -and !$r.fallbackSupplied)
                    }
                } elseif ($case -eq 'all changing') {
                    Assert-Case 'F41 version tree hash preserved' ((Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $versionsBefore)
                    Assert-Case 'F41 zero surviving entries' ($probe.committed -eq 0 -and $probe.stageCount -eq 0 -and
                        $r.attempts -eq 3 * $r.candidateFiles -and $r.captureWrites -eq $r.attempts -and
                        @(Get-ChildItem (Join-Path $backup 'pending')).Count -eq 0 -and
                        @(Get-ChildItem (Join-Path $backup 'versions')).Count -eq 0)
                } else {
                    $writes = if ($case -eq 'total') { $ids.Count + 2 }
                        elseif ($case -like 'later*' -or $case -like '*growth') { $probe.writes + 1 } else { $probe.writes }
                    $log = (Get-Content (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json)
                    Assert-Case "$case writes cleanup and P3" ($r.captureWrites -eq $writes -and $log.exit -eq $expected -and
                        $log.capExceeded -eq $r.capExceeded -and $log.admissionFailures -eq $r.admissionFailures -and
                        @(Get-ChildItem (Join-Path $backup 'pending')).Count -eq 0)
                    if ($case -in 'denied','oversized','later denied','later oversized') {
                        $claims = @(Get-Content -LiteralPath (Join-Path $backup 'claims.log'))
                        Assert-Case "F11b $case attributed claim and release" ($probe.claim -cmatch ('^p-' + $r.stamp + '-[0-9a-f]{16}$') -and
                            $claims.Count -eq 2 -and $claims[0] -ceq "claim $($probe.claim)" -and $claims[1] -ceq "release $($probe.claim)")
                        Assert-Case "F11b $case single P3 counters" (@(Get-Content -LiteralPath (Join-Path $backup 'runs.log')).Count -eq 1 -and
                            $log.runId -ceq $r.runId -and $log.trigger -ceq 'manual' -and $log.step -ceq 'W4' -and
                            $log.exit -eq $expected -and $log.published -eq 0 -and $log.logWritten -eq 1 -and
                            $log.approvalInputInvalid -eq 0 -and $log.admissionFailures -eq [int]($expected -eq 2) -and
                            $log.capExceeded -eq [int]($expected -eq 8) -and $log.approvalSha256 -ieq (Get-FileHash $approval).Hash)
                    }
                }
            } finally {
                foreach ($hook in $hooks) { Remove-PSBreakpoint -Breakpoint $hook }
                if ($probe.lock) { $probe.lock.Dispose() }
                Remove-Variable Ws3CaptureTest -Scope Global
                if ([IO.Path]::GetDirectoryName($caseRoot) -ieq [IO.Path]::GetTempPath().TrimEnd('\') -and
                    [IO.Path]::GetFileName($caseRoot) -cmatch '\Aws3-backup-fixture-[a-f0-9]{32}\z') {
                    [IO.Directory]::Delete($caseRoot,$true)
                }
            }
        }
    }
}

function Test-Authority {
    $bin = Join-Path $fixture 'bin'
    [void][IO.Directory]::CreateDirectory($bin)
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot '..\WS3-Gates.ps1') -Destination $bin
    $sourceBackupScript = $backupScript
    $backupScript = Join-Path $bin 'Backup-BotMemory.ps1'
    Copy-Item -LiteralPath $sourceBackupScript -Destination $backupScript
    $probe = @{ fault = ''; pin = ''; calls = [Collections.Generic.List[string]]::new() }
    $global:Ws3AuthorityFixture = $probe
    try {
        $fake = @'
param($RunLock, $Version, $FallbackVersions, [switch]$ValidateOnly, [switch]$ReadHistory,
    [switch]$VerifyCapturedSubset, $ExpectedParentApprovalSha256, $EligibleFallbackNotePaths,
    $FixtureRoot, $FixtureApprovalSha256)
$probe = $global:Ws3AuthorityFixture
$call = "$($result.step)|$ReadHistory|$ValidateOnly"
$probe.calls.Add($call)
if ($ExpectedParentApprovalSha256 -cne $probe.pin -or $FixtureRoot -cne $fixture) {
    throw 'Synthetic drill did not receive the R2 digest and fixture root.'
}
$manifest = Get-Content -LiteralPath (Join-Path $Version 'manifest.json') -Raw | ConvertFrom-Json
if ($manifest.schema -ne 4 -or @($manifest.PSObject.Properties.Name).Count -ne 17) {
    throw 'Expected schema 4 17-field manifest.'
}
$child = @{ exit = 0; phase = 'W'; missingRequired = 0; fallbackSupplied = 0; verifiedHashes = $manifest.fileCount
    approvalInputInvalid = 0; admissionFailures = 0; capExceeded = 0; manifest = $manifest }
if ($result.step -ceq $probe.fault) {
    $child.exit = 9
    $child.phase = 'V'
    $child.approvalInputInvalid = 1
    $child.admissionFailures = 1
    $child.approvalSha256 = 'c' * 64
} elseif (($probe.fault -ceq 'cached' -and $result.step -ceq 'W5') -or
          ($probe.fault -ceq 'fresh' -and $result.step -ceq 'P2' -and $ReadHistory)) {
    $child.exit = 9
    $child.capExceeded = 1

} elseif ($probe.fault -ceq 'admission' -and $result.step -ceq 'W9') {
    $child.exit = 9
    $child.admissionFailures = 1
}
$child | ConvertTo-Json -Depth 12 -Compress
exit $child.exit
'@
        [IO.File]::WriteAllText((Join-Path $bin 'Restore-Drill.ps1'), $fake, $utf8)
        foreach ($id in $ids) {
            [void][IO.Directory]::CreateDirectory((Join-Path $source "workspaces/$id/memory"))
            Set-FixtureFile "workspaces/$id/MEMORY.md" 'Synthetic standing memory.'
        }
        Set-FixtureFile $team '{"fixture":true}'
        Set-FixtureFile $note 'Synthetic note.'
        $badName = "$workspace/memory/AKIAABCDEFGHIJKLMNOP.md"
        Set-FixtureFile $badName 'Synthetic path gate case.'
        Write-Policy
        $pin = (Get-FileHash -LiteralPath $approval).Hash
        $r = Invoke-Backup 8 R2 @('-Trigger', 'scheduled') -Pin ('0' * 64)
        Assert-Case 'F51/F53(b) invalid pin precedes path gate' (
            $r.approvalInputInvalid -eq 1 -and $r.admissionFailures -eq 1 -and $r.capExceeded -eq 0 -and
            $r.gate.total -eq 0 -and $r.sourceBodyOpens -eq 0 -and $r.logWritten -eq 0 -and
            $r.logMissing -eq 1 -and $r.trigger -ceq 'scheduled' -and $r.approvalSha256 -ceq $pin.ToLowerInvariant())
        . (Join-Path $PSScriptRoot 'WS3-Gates.checks.ps1') -ApprovalInputHelpers
        Invoke-ApprovalInputCases $approval $backupScript {
            param($label,$casePin,$backupScript)
            $positive = $label -ceq 'exact'
            $expected = if ($positive) { 2 } else { 8 }
            $row = Invoke-Backup $expected R2 @('-Trigger','manual') -Pin $casePin
            Assert-Case "R2 approval input $label" ($row.approvalInputInvalid -eq [int](!$positive) -and
                $row.admissionFailures -eq [int](!$positive) -and $row.capExceeded -eq 0 -and
                $row.logWritten -eq 0 -and $row.published -eq 0 -and $row.sourceBodyOpens -eq 0 -and
                $row.gate.K2 -eq [int]$positive -and (Get-BackupSnapshot) -ceq 'absent')
            Write-Output "R2 $label exit=$($row.exit) invalid=$($row.approvalInputInvalid) admission=$($row.admissionFailures) cap=$($row.capExceeded) logWritten=$($row.logWritten) published=$($row.published)"
        }
        $r = Invoke-Backup 2 R2 @('-DryRun', '-NamesOnly')
        Assert-Case 'F51 valid authority permits path-gate classification' (
            $r.approvalInputInvalid -eq 0 -and $r.capExceeded -eq 0 -and $r.gate.K2 -eq 1 -and
            $r.sourceBodyOpens -eq 0 -and $r.logWritten -eq 0)
        [IO.File]::Delete((Join-Path $source $badName))
        $requiredDir = Join-Path $source "workspaces/$($ids[-1])/memory"
        [IO.Directory]::Delete($requiredDir, $false)
        $r = Invoke-Backup 3 R3 @('-DryRun', '-NamesOnly')
        Assert-Case 'R3 missing required directory under valid authority' (
            $r.approvalSha256 -ceq $pin.ToLowerInvariant() -and $r.approvalInputInvalid -eq 0 -and
            $r.admissionFailures -eq 0 -and $r.capExceeded -eq 0 -and
            $r.sourceBodyOpens -eq 0 -and $r.logWritten -eq 0)
        [void][IO.Directory]::CreateDirectory($requiredDir)
        $bodyFiles = @(Get-ChildItem -LiteralPath $source -File -Recurse)
        $limits = [ordered]@{
            maxFiles = $bodyFiles.Count
            maxTeamMemoryBytes = (Get-Item (Join-Path $source $team)).Length
            maxMarkdownFileBytes = ($bodyFiles | Where-Object Extension -eq '.md' | Measure-Object Length -Maximum).Maximum
            maxTotalBytes = ($bodyFiles | Measure-Object Length -Sum).Sum
        }
        foreach ($key in $limits.Keys) {
            foreach ($over in 0,1) {
                Write-Policy
                $doc = Get-Content -LiteralPath $approval -Raw | ConvertFrom-Json
                foreach ($k in $limits.Keys) { $doc.limits.$k = $limits[$k] }
                $doc.limits.$key -= $over
                [IO.File]::WriteAllText($approval, ($doc | ConvertTo-Json -Depth 5), $utf8)
                $step = if ($over -and $key -ceq 'maxFiles') { 'R2' } else { 'R4' }
                $row = Invoke-Backup (8 * $over) $step @('-DryRun')
                Assert-Case "F53(c) dry $key actual=$($limits[$key]) over=$over step=$step" (
                    $row.capExceeded -eq $over -and $row.admissionFailures -eq 0 -and
                    $row.approvalInputInvalid -eq 0 -and $row.captureWrites -eq 0 -and
                    $row.logWritten -eq 0 -and (Get-BackupSnapshot) -ceq 'absent' -and
                    ($step -cne 'R2' -or $row.sourceBodyOpens -eq 0))
            }
        }
        Write-Policy -MaxFiles 11
        $r = Invoke-Backup 8 R2 @('-Trigger', 'manual')
        Assert-Case 'F51 valid policy file-count overflow' (
            $r.approvalInputInvalid -eq 0 -and $r.admissionFailures -eq 0 -and $r.capExceeded -eq 1 -and
            $r.sourceBodyOpens -eq 0 -and $r.logWritten -eq 0 -and $r.trigger -ceq 'manual')
        foreach ($invalid in 'schema1', 'unknown key', 'oversize', 'missing') {
            switch ($invalid) {
                'schema1' { [IO.File]::WriteAllText($approval, '{"schema":1,"dirs":[],"files":[]}', $utf8) }
                'unknown key' { [IO.File]::WriteAllText($approval, '{"schema":2,"unexpected":true}', $utf8) }
                'oversize' { [IO.File]::WriteAllBytes($approval, [byte[]]::new($ws3MaxApprovalBytes + 1)) }
                'missing' { [IO.File]::Delete($approval) }
            }
            $r = Invoke-Backup 8 R2
            Assert-Case "F53(b) $invalid R2 classification" (
                $r.approvalInputInvalid -eq 1 -and $r.admissionFailures -eq 1 -and $r.capExceeded -eq 0 -and
                $r.sourceBodyOpens -eq 0 -and $r.gate.total -eq 0 -and $r.logWritten -eq 0 -and
                ($invalid -notin 'oversize','missing' -or -not $r.approvalSha256))
        }
        Assert-Case 'F51 R2 exits before backup root creation' ((Get-BackupSnapshot) -ceq 'absent')
        Write-Policy
        $probe.pin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()
        $first = @('-Trigger','manual','-NowUtc','2026-11-01T00:00:00Z')
        [void][IO.Directory]::CreateDirectory($backup)
        $r = Invoke-Backup 0 P2 $first -Published 1
        $original = Join-Path $backup "versions/$($r.stamp)"
        $originalSnapshot = Get-BackupSnapshot $original
        $runs = Join-Path $backup 'runs.log'
        $freshOptions = @('-Trigger','scheduled','-NowUtc','2026-11-02T00:00:00Z')
        $oldOptions = @('-Trigger','scheduled','-NowUtc','2026-12-02T00:00:00Z')
        foreach ($case in 'W5', 'W9', 'P2', 'admission', 'cached', 'fresh') {
            $probe.fault = $case
            $probe.calls.Clear()
            $options = $freshOptions
            $auth = [int]($case -in 'W5','W9','P2')
            $admission = [int]($auth -or $case -ceq 'admission')
            $capacity = [int]($case -in 'cached','fresh')
            $published = 0
            $step = $case
            $notes = 'Synthetic note.'
            switch ($case) {
                'W9' { $notes = 'Changed note.' }
                'admission' { $notes = 'Changed note.'; $step = 'W9' }
                'cached' { $options = $oldOptions; $step = 'P2'; $published = 1 }
                'fresh' { $options = @('-Trigger','scheduled','-NowUtc','2026-12-03T00:00:00Z'); $step = 'P2' }
            }
            $previousRows = @(Get-Content -LiteralPath $runs).Count
            Set-FixtureFile $note $notes
            $r = Invoke-Backup 9 $step $options -Published $published
            $rows = @(Get-Content -LiteralPath $runs)
            $row = $rows[-1] | ConvertFrom-Json
            Assert-Case "$case merges once and preserves R2 in stdout and P3" (
                $rows.Count -eq ($previousRows + 1) -and $row.runId -ceq $r.runId -and $row.step -ceq $step -and
                $row.trigger -ceq 'scheduled' -and $r.trigger -ceq 'scheduled' -and $row.exit -eq 9 -and
                $row.logWritten -eq 1 -and $r.logWritten -eq 1 -and $row.published -eq $published -and
                $row.approvalSha256 -ceq $probe.pin -and $r.approvalSha256 -ceq $probe.pin -and
                $row.approvalInputInvalid -eq $auth -and $r.approvalInputInvalid -eq $auth -and
                $row.admissionFailures -eq $admission -and $r.admissionFailures -eq $admission -and
                $row.capExceeded -eq $capacity -and $r.capExceeded -eq $capacity)
            Assert-Case "$case retains prior version and cleans pending" (
                $r.pruned -eq 0 -and $row.pruned -eq 0 -and (Get-BackupSnapshot $original) -ceq $originalSnapshot -and
                @(Get-ChildItem -LiteralPath (Join-Path $backup 'pending') -Force).Count -eq 0)
            Assert-Case "$case final child call is fatal" ($probe.calls[-1].StartsWith("$step|") -or
                ($case -ceq 'cached' -and $probe.calls[-1].StartsWith('W9|')))
            if ($case -in 'W9','admission') {
                Assert-Case "$case no second W9 call" (@($probe.calls -like 'W9|*').Count -eq 1)
            }
            if ($case -in 'cached','fresh') {
                Assert-Case "$case expired receipt identifies cap and revalidation count" (
                    $r.pruneInvalidStamp -ceq ([IO.Path]::GetFileName($original)) -and $r.pruneInvalidCheck -ceq 'capExceeded' -and
                    @($probe.calls -like 'P2|True|*').Count -eq [int]($case -ceq 'fresh'))
            }
        }
    } finally {
        Remove-Variable -Name Ws3AuthorityFixture -Scope Global
    }
}

function Test-InventoryCapacity {
    $lateInventory = Select-String -LiteralPath $backupScript -SimpleMatch '$late = Get-Inventory'
    Assert-Case 'C7 inventory fixture hook' (@($lateInventory).Count -eq 1)

    foreach ($case in 'candidate files', 'excluded entries') {
        $fixture = Join-Path ([IO.Path]::GetTempPath()) ('ws3-backup-fixture-' + [guid]::NewGuid().ToString('N'))
        $source = Join-Path $fixture 'source'
        $backup = Join-Path $fixture 'backup'
        $approval = Join-Path $fixture 'approvals.json'
        $prepared = Join-Path $fixture 'late-log'
        $log = Join-Path $source "$workspace/memory/log"
        $probe = @{ prepared = $prepared; log = $log; injected = $false; backupRootReads = 0 }
        $global:Ws3InventoryFixture = $probe
        try {
            foreach ($id in $ids) {
                [void][IO.Directory]::CreateDirectory((Join-Path $source "workspaces/$id/memory"))
                Set-FixtureFile "workspaces/$id/MEMORY.md" 'Synthetic standing memory.'
            }
            Set-FixtureFile $note 'Synthetic approved note.'
            Set-FixtureFile $team '{"fixture":true}'
            $baseCandidates = $ids.Count + 2
            Write-Policy
            $pin = (Get-FileHash -LiteralPath $approval).Hash

            [void][IO.Directory]::CreateDirectory($prepared)
            if ($case -ceq 'candidate files') {
                $batchCount = 4098 - $baseCandidates
                $extension = 'md'
            } else {
                $batchCount = 8194
                $extension = 'txt'
            }
            for ($index = 0; $index -lt $batchCount; $index++) {
                [IO.File]::WriteAllText((Join-Path $prepared "entry-$index.$extension"), 'Synthetic inventory entry.', $utf8)
            }

            $probe.limit = if ($case -ceq 'candidate files') { 4096 } else { 8192 }
            $probe.hits = 0
            $capHook = Set-PSBreakpoint -Script $backupScript -Command Stop-BackupCapacity -Action {
                $p = $global:Ws3InventoryFixture
                if ($p.limit -eq 4096) { $p.collection = $files } else { $p.collection = $seen }
                $p.atGuard = $p.collection.Count
                $p.guardLine = (Get-PSCallStack)[0].ScriptLineNumber
                $p.hits++
            }
            [IO.Directory]::Move($prepared, $log)
            $readProbe = Set-PSBreakpoint -Script $backupScript -Variable backup -Mode Read -Action {
                if ($result.step -ceq 'R1') { $global:Ws3InventoryFixture.backupRootReads++ }
            }
            try {
                $r = Invoke-Backup 8 R1 @('-Trigger', 'scheduled') -FixturePath $fixture -Pin $pin
            } finally { Remove-PSBreakpoint -Breakpoint $readProbe }
            Assert-Case "F51/F53(c) R1 $case capacity receipt" (
                $r.capExceeded -eq 1 -and $r.approvalInputInvalid -eq 0 -and $r.admissionFailures -eq 0 -and
                $r.heldVersions -eq 0 -and $r.heldOverdue -eq 0 -and $r.trigger -ceq 'scheduled')
            Assert-Case "F51/F53(c) R1 $case pre-lock rejection" (
                $r.sourceBodyOpens -eq 0 -and $r.captureWrites -eq 0 -and $r.logWritten -eq 0 -and
                $r.logMissing -eq 1 -and $probe.backupRootReads -eq 0 -and (Get-BackupSnapshot $backup) -ceq 'absent')

            Assert-Case "F53(c) R1 $case guard=$($probe.guardLine) high=$($probe.atGuard) final=$($probe.collection.Count)" (
                $probe.hits -eq 1 -and $probe.atGuard -eq $probe.limit -and $probe.collection.Count -eq $probe.limit)
            [IO.Directory]::Move($log, $prepared)
            [void][IO.Directory]::CreateDirectory($backup)
            $hook = Set-PSBreakpoint -Script $backupScript -Line $lateInventory.LineNumber -Action {
                $fixtureProbe = $global:Ws3InventoryFixture
                [IO.Directory]::Move($fixtureProbe.prepared, $fixtureProbe.log)
                $fixtureProbe.injected = $true
            }
            try {
                $r = Invoke-Backup 8 W4 @('-Trigger', 'scheduled') -FixturePath $fixture -Pin $pin
            } finally { Remove-PSBreakpoint -Breakpoint $hook }
            Assert-Case "F53(c) C7 $case guard=$($probe.guardLine) high=$($probe.atGuard) final=$($probe.collection.Count)" (
                $probe.hits -eq 2 -and $probe.atGuard -eq $probe.limit -and $probe.collection.Count -eq $probe.limit)
            Assert-Case "F53(c) C7 $case capacity receipt" (
                $probe.injected -and $r.capExceeded -eq 1 -and $r.approvalInputInvalid -eq 0 -and
                $r.admissionFailures -eq 0 -and $r.heldVersions -eq 0 -and $r.heldOverdue -eq 0 -and
                $r.sourceBodyOpens -eq (2 * $baseCandidates) -and $r.captureWrites -eq $baseCandidates)
            $claims = [IO.File]::ReadAllLines((Join-Path $backup 'claims.log'), $utf8)
            Assert-Case "F53(c) C7 $case owned cleanup" (
                $claims.Count -eq 2 -and $claims[0] -cmatch '^claim (p-[^ ]+)$' -and $claims[1] -ceq "release $($Matches[1])" -and
                @(Get-ChildItem -LiteralPath (Join-Path $backup 'pending') -Force).Count -eq 0 -and
                @(Get-ChildItem -LiteralPath (Join-Path $backup 'versions') -Force).Count -eq 0)
            $runs = [IO.File]::ReadAllLines((Join-Path $backup 'runs.log'), $utf8)
            Assert-Case "F53(c) C7 $case single P3 row" ($runs.Count -eq 1)
            $p3 = ConvertFrom-Json -InputObject $runs[0]
            Assert-Case "F53(c) C7 $case P3 preserves receipt" (
                $r.logWritten -eq 1 -and $r.logMissing -eq 0 -and $r.logWriteFailed -eq 0 -and
                $p3.approvalSha256 -ceq $pin.ToLowerInvariant() -and $p3.runId -ceq $r.runId -and $p3.trigger -ceq $r.trigger -and $p3.step -ceq $r.step -and
                $p3.exit -eq 8 -and $p3.capExceeded -eq 1 -and $p3.published -eq 0 -and $p3.logWritten -eq 1 -and
                $p3.approvalInputInvalid -eq 0 -and $p3.heldVersions -eq 0 -and $p3.heldOverdue -eq 0)
        } finally {
            if ($capHook) { Remove-PSBreakpoint $capHook }
            Remove-Variable -Name Ws3InventoryFixture -Scope Global
            if ([IO.Directory]::Exists($fixture)) { [IO.Directory]::Delete($fixture, $true) }
        }
    }
}

function Test-RejectedSource([string]$Path, [string]$Class, [string]$Label, [switch]$Changing) {
    $driver = [IO.Path]::GetFullPath($backupScript)
    $checks = @(Select-String -LiteralPath $driver -SimpleMatch '[IO.File]::WriteAllBytes($target, $first.data)')
    $reads = @(Select-String -LiteralPath $driver -CaseSensitive -SimpleMatch '$stream = [IO.File]::Open($path,')
    if ($checks.Count -ne 1 -or $reads.Count -ne 1) { throw 'Missing F9 trace point.' }
    $global:Ws3Denied = @{ path=$Path; writes=0; opens=0; changing=[bool]$Changing }
    $hooks = @()
    try {
        $hooks += Set-PSBreakpoint -Script $driver -Line $checks[0].LineNumber -Action {
            if ($Path -ceq $global:Ws3Denied.path) { $global:Ws3Denied.writes++ }
        }
        $hooks += Set-PSBreakpoint -Script $driver -Line $reads[0].LineNumber -Action {
            if ($RelativePath -ceq $global:Ws3Denied.path) {
                $global:Ws3Denied.opens++
                if ($global:Ws3Denied.changing) {
                    [IO.File]::WriteAllText($path, ('{"token":"!' + $global:Ws3Denied.opens + '"'), $utf8)
                }
            }
        }
        $before = Get-BackupSnapshot
        $dry = Invoke-Backup 2 R4
        Assert-Case "F9 $Label dry R4/2" ($dry.gate.$Class -gt 0 -and $dry.captureWrites -eq 0 -and
            $dry.logWritten -eq 0 -and $global:Ws3Denied.opens -eq 1 -and (Get-BackupSnapshot) -ceq $before)
        $versions = Join-Path $backup 'versions'
        $prior = Get-BackupSnapshot $versions
        $normal = Invoke-Backup 2 W4 @('-Trigger','manual')
        Assert-Case "F9 $Label normal W4/2" ($normal.gate.$Class -gt 0 -and $global:Ws3Denied.opens -eq 2 -and
            $global:Ws3Denied.writes -eq 0 -and (Get-BackupSnapshot $versions) -ceq $prior -and
            @(Get-ChildItem -Force -LiteralPath (Join-Path $backup 'pending')).Count -eq 0)
    } finally {
        foreach ($hook in $hooks) { Remove-PSBreakpoint -Breakpoint $hook }
        Remove-Variable Ws3Denied -Scope Global
    }
}

function Test-SourcePublication([string]$Label, [int]$ExitCode, [string[]]$ExtraPaths, [string]$UnknownWorkspace) {
    $root = Join-Path ([IO.Path]::GetTempPath()) ('ws3-backup-fixture-' + [guid]::NewGuid().ToString('N'))
    $driver = [IO.Path]::GetFullPath($backupScript)
    $expected = @($team) + @($ids | ForEach-Object { "workspaces/$_/MEMORY.md" }) + @($note) + $ExtraPaths
    $hooks = @()
    $global:Ws3SourceTrace = @{ dirs = @(); reads = @(); writes = @() }
    try {
        [void][IO.Directory]::CreateDirectory((Join-Path $root 'backup'))
        Copy-Item -LiteralPath $source -Destination (Join-Path $root 'source') -Recurse
        Copy-Item -LiteralPath $approval -Destination (Join-Path $root 'approvals.json')
        $sites = @(
            @('$entries = [IO.DirectoryInfo]::new($folder)', { $global:Ws3SourceTrace.dirs += $parent }),
            @('$stream = [IO.File]::Open($path,', { $global:Ws3SourceTrace.reads += $RelativePath }),
            @('[IO.File]::WriteAllBytes($target, $first.data)', { $global:Ws3SourceTrace.writes += $Path })
        )
        foreach ($site in $sites) {
            $line = @(Select-String -LiteralPath $driver -CaseSensitive -SimpleMatch $site[0])
            if ($line.Count -ne 1) { throw "Ambiguous trace point: $($site[0])" }
            $hooks += Set-PSBreakpoint -Script $driver -Line $line[0].LineNumber -Action $site[1]
        }
        if ($Label -in 'F7','F10') {
            $drill = Join-Path (Split-Path $driver) 'Restore-Drill.ps1'
            $walk = @(Select-String -LiteralPath $drill -SimpleMatch '$verified = Read-VerifiedTree $data')
            $stage = @(Select-String -LiteralPath $driver -SimpleMatch '$result.step = ''W8''')
            Assert-Case "F25 $Label walk trace sites" ($walk.Count -eq 1 -and $stage.Count -eq 1)
            $hooks += Set-PSBreakpoint -Script $driver -Line $stage[0].LineNumber -Action {
                $global:Ws3SourceTrace.staged = @(Get-ChildItem -LiteralPath $payload -Directory -Recurse | ForEach-Object { $_.FullName.Substring($payload.Length + 1).Replace('\','/') })
            }
            $hooks += Set-PSBreakpoint -Script $drill -Line $walk[0].LineNumber -Action {
                $global:Ws3SourceTrace.restored = @(Get-ChildItem -LiteralPath $data -Directory -Recurse | ForEach-Object { $_.FullName.Substring($data.Length + 1).Replace('\','/') })
            }
        }
        $receipt = Invoke-Backup $ExitCode P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z') -FixturePath $root -Pin $pin -Published 1
        $manifest = Get-Content -Raw -LiteralPath (Join-Path $root "backup/versions/$($receipt.version)/manifest.json") | ConvertFrom-Json
        foreach ($set in @('reads','writes')) {
            $actual = @($global:Ws3SourceTrace[$set] | Sort-Object -Unique)
            Assert-Case "$Label exact $set" (@(Compare-Object $expected $actual -CaseSensitive).Count -eq 0)
        }
        Assert-Case "$Label exact published set" ($manifest.schema -eq 4 -and $receipt.gate.total -eq 0 -and
            @(Compare-Object $expected @($manifest.files.path) -CaseSensitive).Count -eq 0)
        if ($Label -in 'F7','F10') {
            $count = if ($Label -eq 'F10') { 22 } else { 21 }
            Assert-Case "F25 $count manifest staged restored directories" ($manifest.dirs.Count -eq $count -and
                (Test-DirSet $manifest.dirs $global:Ws3SourceTrace.staged) -and (Test-DirSet $manifest.dirs $global:Ws3SourceTrace.restored))
        }
        if ($UnknownWorkspace) {
            Assert-Case 'F6 unknown workspace never enumerated' ($receipt.unknownWorkspaces -eq 1 -and
                $global:Ws3SourceTrace.dirs.Count -gt 0 -and
                @($global:Ws3SourceTrace.dirs | Where-Object { $_ -like "$UnknownWorkspace*" }).Count -eq 0)
            $repeat = Invoke-Backup 6 P2 @('-Trigger','manual','-NowUtc','2026-12-02T12:00:00Z') -FixturePath $root -Pin $pin
            Assert-Case 'F35 unchanged content with unknown workspace' ($repeat.unknownWorkspaces -eq 1 -and $repeat.published -eq 0)
        }
        if ($Label -eq 'F8') { Assert-Case 'F8 denied in scope' ($receipt.deniedInScope -gt 0) }
        if ($Label -eq 'F38') {
            Assert-Case 'F38 excluded directories never entered' ($receipt.excludedDepth.threads -eq 1 -and $receipt.excludedDepth.other -eq 2 -and
                @(Compare-Object @($manifest.dirs) @($global:Ws3SourceTrace.dirs | Where-Object { $_ } | Sort-Object -Unique) -CaseSensitive).Count -eq 0)
        }
    } finally {
        foreach ($hook in $hooks) { Remove-PSBreakpoint -Breakpoint $hook }
        Remove-Variable Ws3SourceTrace -Scope Global
        if ([IO.Directory]::Exists($root)) { [IO.Directory]::Delete($root,$true) }
    }
}

function Test-ChildAuthorityMutation {
    $drill = Join-Path $PSScriptRoot '../Restore-Drill.ps1'
    $entry = Select-String -LiteralPath $backupScript -SimpleMatch '$receipt = & $drillScript -RunLock'
    $read = Select-String -LiteralPath $drill -SimpleMatch '$snapshot = Read-Ws3ApprovalSnapshot'
    $create = Select-String -LiteralPath $drill -SimpleMatch '::CreateNewDirectory($target)'
    $compare = Select-String -LiteralPath $backupScript -SimpleMatch '$comparison = Read-Source $Path'
    foreach ($site in $entry,$read,$create,$compare) {
        Assert-Case 'Child authority unique trace site' (@($site).Count -eq 1 -and $site.LineNumber -gt 0)
    }
    foreach ($case in 'W5','W9','P2-unchanged','P2-published') {
        $fixture = Join-Path ([IO.Path]::GetTempPath()) ('ws3-backup-fixture-' + [guid]::NewGuid().ToString('N'))
        $source = Join-Path $fixture 'source'
        $backup = Join-Path $fixture 'backup'
        $approval = Join-Path $fixture 'approvals.json'
        $versions = Join-Path $backup 'versions'
        $step = $case.Split('-')[0]
        $published = [int]($case -ceq 'P2-published')
        $hooks = @()
        $global:Ws3Mutation = @{ step=$step; calls=0; reads=0; creates=0; changes=0; standing="workspaces/$($ids[0])/MEMORY.md" }
        try {
            [void][IO.Directory]::CreateDirectory($backup)
            foreach ($id in $ids) {
                [void][IO.Directory]::CreateDirectory((Join-Path $source "workspaces/$id/memory"))
                Set-FixtureFile "workspaces/$id/MEMORY.md" 'standing'
            }
            Set-FixtureFile $team '{"fixture":true}'
            Set-FixtureFile $note 'note'
            Write-Policy -MaxFiles 32
            $pin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()
            if ($case -ceq 'W9') {
                $hooks += Set-PSBreakpoint -Script $backupScript -Line $compare.LineNumber -Action {
                    $t = $global:Ws3Mutation
                    if ($Path -ceq $t.standing) {
                        $t.changes++
                        [IO.File]::WriteAllText((Join-Path $source $Path), "change-$($t.changes)")
                    }
                }
            }
            $seedExit = if ($case -ceq 'W9') { 6 } else { 0 }
            $seed = Invoke-Backup $seedExit P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z') -Published 1
            $old = Join-Path $versions $seed.version
            $tree = Get-BackupSnapshot $old
            $runs = Join-Path $backup 'runs.log'
            $rowCount = [IO.File]::ReadAllLines($runs).Length
            if ($published -or $case -ceq 'W9') { Set-FixtureFile $note 'changed' }
            $hooks += Set-PSBreakpoint -Script $backupScript -Line $entry.LineNumber -Action {
                $t = $global:Ws3Mutation
                if ($result.step -ceq $t.step) {
                    $t.calls++
                    $t.validate = [bool]$ValidateOnly
                    $t.history = [bool]$ReadHistory
                    $t.parentPin = $snapshot.Sha256
                    [IO.File]::WriteAllText($approvalPath, '{}')
                }
            }
            $hooks += Set-PSBreakpoint -Script $drill -Line $read.LineNumber -Action {
                if ($global:Ws3Mutation.calls) {
                    $global:Ws3Mutation.reads++
                    $global:Ws3Mutation.childHash = (Get-FileHash -LiteralPath $approvalPath).Hash.ToLowerInvariant()
                }
            }
            $hooks += Set-PSBreakpoint -Script $drill -Line $create.LineNumber -Action {
                if ($global:Ws3Mutation.calls) { $global:Ws3Mutation.creates++ }
            }
            $r = Invoke-Backup 9 $step @('-Trigger','manual','-NowUtc','2026-12-02T12:00:00Z') -Published $published -Pin $pin
            $rows = [IO.File]::ReadAllLines($runs)
            $p3 = $rows[-1] | ConvertFrom-Json
            $t = $global:Ws3Mutation
            Assert-Case "Child authority $case real validator and zero target attempts" (
                $t.calls -eq 1 -and $t.validate -and $t.history -eq ($case -ceq 'W5') -and
                $t.reads -eq 1 -and $t.creates -eq 0 -and $t.parentPin -ceq $pin -and
                $t.childHash -ceq (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant() -and $t.childHash -cne $pin)
            foreach ($out in $r,$p3) {
                Assert-Case "Child authority $case stdout and P3" (
                    $out.exit -eq 9 -and $out.published -eq $published -and $out.approvalInputInvalid -eq 1 -and
                    $out.admissionFailures -eq 1 -and $out.capExceeded -eq 0 -and $out.approvalSha256 -ceq $pin -and $out.pruned -eq 0)
            }
            $entries = @(Get-ChildItem -Force -LiteralPath $versions)
            Assert-Case "Child authority $case version tree and single P3 row" (
                $entries.Count -eq (1+$published) -and (Get-BackupSnapshot $old) -ceq $tree -and
                $rows.Length -eq ($rowCount+1) -and $p3.runId -ceq $r.runId -and
                @(Get-ChildItem -Force -LiteralPath (Join-Path $backup 'restore-tests')).Count -eq 0 -and
                @(Get-ChildItem -Force -LiteralPath (Join-Path $backup 'pending')).Count -eq 0)
            Write-Output ("ChildAuthorityEvidence " + (@{case=$case; trace=$t; priorTree=$tree; versions=$entries.Name; stdout=$r; p3=$p3} | ConvertTo-Json -Depth 6 -Compress))
        } finally {
            foreach ($hook in $hooks) { Remove-PSBreakpoint -Breakpoint $hook }
            Remove-Variable Ws3Mutation -Scope Global
            if ([IO.Directory]::Exists($fixture)) { [IO.Directory]::Delete($fixture,$true) }
        }
    }
}

function Test-Publication {
    function Start-Sleep { param([int]$Milliseconds, [int]$Seconds) }
    function Get-FileHash {
        param([Parameter(Position=0)][string]$Path, [string]$LiteralPath)
        $p = if ($LiteralPath) { $LiteralPath } else { $Path }
        $s = [Security.Cryptography.SHA256]::Create()
        try { [pscustomobject]@{ Hash = [BitConverter]::ToString($s.ComputeHash([IO.File]::ReadAllBytes($p))).Replace('-', ''); Path = $p } }
        finally { $s.Dispose() }
    }
    $pubBin = Join-Path $fixture 'pub-bin'
    [void][IO.Directory]::CreateDirectory($pubBin)
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot '..\WS3-Gates.ps1') -Destination $pubBin
    $pubDriver = Join-Path $pubBin 'Backup-BotMemory.ps1'
    Copy-Item -LiteralPath $backupScript -Destination $pubDriver
    $pubDrill = Join-Path $pubBin 'Restore-Drill.ps1'
    $childCode = @'
param(
    [string]$Version,
    [string[]]$FallbackVersions,
    [switch]$ValidateOnly,
    [string]$FixtureRoot,
    [object]$RunLock,
    [switch]$VerifyCapturedSubset,
    [switch]$ReadHistory,
    [AllowEmptyCollection()][string[]]$EligibleFallbackNotePaths,
    [string]$FixtureApprovalSha256,
    [string]$ExpectedParentApprovalSha256
)
$ErrorActionPreference = 'Stop'
$parentStep = if ($null -ne $RunLock -and (Get-Variable -Name result -ErrorAction SilentlyContinue)) { [string]$result.step } else { 'standalone' }
if (-not (Get-Command -Name Read-Ws3ApprovalSnapshot -ErrorAction SilentlyContinue)) {
    . (Join-Path $PSScriptRoot 'WS3-Gates.ps1')
}
$childUtf8 = [Text.UTF8Encoding]::new($false, $true)
$restrictNotes = $PSBoundParameters.ContainsKey('EligibleFallbackNotePaths')
$probe = $global:Ws3PubProbe
if ($null -ne $probe) {
    $fbJoined = if ($FallbackVersions) { $FallbackVersions -join ';' } else { '' }
    $probe.calls.Add("$parentStep|$ReadHistory|$ValidateOnly|$VerifyCapturedSubset|$Version|$fbJoined")
}
$out = [ordered]@{
    exit = 9; phase = 'V'; files = 0; dirs = 0; verifiedHashes = 0
    missingRequired = 0; missingOrMismatch = 0; unlisted = 0; excludedPaths = 0; offAllowlist = 0
    altStreams = 0; reparse = 0; contentHits = 0; contentErrors = 0
    approvalInputInvalid = 0; capExceeded = 0; versionHeld = 0; admissionFailures = 0
    fallbackSupplied = 0; skippedInVersion = 0; unrestorableRequiredCount = 0
}
function Emit-Child([int]$Code) {
    $out.exit = $Code
    if ($parentStep -ceq 'W5' -and (Split-Path -Leaf $Version) -ceq '20261210T180000Z') { $probe.recentReceipt = $out }
    Write-Output (ConvertTo-Json -InputObject $out -Depth 12 -Compress)
    exit $Code
}
$cSource = Join-Path $FixtureRoot 'source'
$cBackup = Join-Path $FixtureRoot 'backup'
$cApproval = Join-Path $FixtureRoot 'approvals.json'
$observed = $null
try {
    $cSnap = Read-Ws3ApprovalSnapshot -Path $cApproval -ExpectedDigest $FixtureApprovalSha256 -SourceRoot $cSource -BackupRoot $cBackup -ObservedDigest ([ref]$observed)
    $cPolicy = Read-Ws3ApprovalPolicy $cSnap.Bytes
    if ($ExpectedParentApprovalSha256 -and -not [string]::Equals($ExpectedParentApprovalSha256, $cSnap.Sha256, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Parent digest mismatch.'
    }
} catch {
    if ($observed) { $out.approvalSha256 = $observed }
    $out.approvalInputInvalid = 1
    $out.admissionFailures = 1
    $out.capExceeded = 0
    Emit-Child 9
}
$out.approvalSha256 = $cSnap.Sha256
if ($null -ne $RunLock) {
    $cLock = Join-Path $cBackup 'run.lock'
    if ($RunLock -isnot [Ws3RestoreNative+RunLockLease] -or -not $RunLock.IsCurrent($cLock)) {
        $out.offAllowlist = 1
        Emit-Child 9
    }
}
$loc = [IO.DirectoryInfo]::new($Version)
$isPending = [string]::Equals($loc.Parent.Name, 'pending', [StringComparison]::Ordinal)
if (-not $isPending -and (Test-Ws3VersionHeld $cPolicy $loc.Name)) {
    $out.versionHeld = 1
    $out.admissionFailures = 1
    Emit-Child 9
}
foreach ($fb in @($FallbackVersions)) {
    if ([string]::IsNullOrEmpty($fb)) { continue }
    $fbLoc = [IO.DirectoryInfo]::new($fb)
    if (Test-Ws3VersionHeld $cPolicy $fbLoc.Name) {
        $out.versionHeld = 1
        $out.admissionFailures = 1
        Emit-Child 9
    }
}
if ($isPending) {
    $cClaims = [IO.File]::ReadAllLines((Join-Path $cBackup 'claims.log'), $childUtf8)
    if (-not (Test-Owned -Path $loc.FullName -BackupRoot $cBackup -Claims $cClaims)) {
        $out.missingOrMismatch = 1
        Emit-Child 9
    }
}
function Read-ChildVersion([IO.DirectoryInfo]$VerDir, [bool]$PendingVer) {
    $mPath = Join-Path $VerDir.FullName 'manifest.json'
    if (-not [IO.File]::Exists($mPath)) {
        $out.missingOrMismatch++
        Emit-Child 9
    }
    $mStream = [IO.File]::Open($mPath, 'Open', 'Read', [IO.FileShare]::ReadWrite)
    try { $mRead = Read-Ws3BoundedStream $mStream $cPolicy.limits.maxManifestBytes }
    finally { $mStream.Dispose() }
    if ($mRead.status -ceq 'capExceeded') { $out.capExceeded = 1; Emit-Child 9 }
    if (-not $mRead.ok) { $out.missingOrMismatch = 1; Emit-Child 9 }
    $mText = $childUtf8.GetString($mRead.bytes)
    if ($null -ne $probe -and $probe.scanChildPayloads) {
        $mGate = Test-ContentGate -Text $mText
        if ($mGate.errors) { $out.contentErrors += $mGate.errors; Emit-Child 9 }
        if ($mGate.total) { $out.contentHits += $mGate.total; Emit-Child 9 }
    }
    $mObj = ConvertFrom-Json -InputObject $mText
    $expectedFields = 'schema,createdUtc,runId,trigger,approvalSha256,refresh,fileCount,classCounts,perWorkspace,gate,dirs,files,skipped,fallbackNotePaths,unrestorableRequiredCount,unrestorableRequired,addedDuringRun'
    if (($mObj.PSObject.Properties.Name -join ',') -cne $expectedFields -or $mObj.schema -ne 4) {
        $out.missingOrMismatch = 1
        Emit-Child 9
    }
    if (Test-Ws3VersionHeld $cPolicy ([string]$mObj.createdUtc)) {
        $out.versionHeld = 1
        $out.admissionFailures = 1
        Emit-Child 9
    }
    if ($PendingVer -and -not [string]::Equals([string]$mObj.approvalSha256, $cSnap.Sha256, [StringComparison]::OrdinalIgnoreCase)) {
        $out.admissionFailures = 1
        Emit-Child 9
    }
    $mFiles = @($mObj.files)
    $mSkips = @($mObj.skipped)
    if (($mFiles.Count + $mSkips.Count) -gt $cPolicy.limits.maxFiles -or $mObj.fileCount -gt $cPolicy.limits.maxFiles -or $mFiles.Count -ne $mObj.fileCount) {
        $out.capExceeded = 1
        Emit-Child 9
    }
    $payRoot = Join-Path $VerDir.FullName 'payload'
    $buffers = [Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
    [long]$verBytes = 0
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        foreach ($entry in $mFiles) {
            $rel = [string]$entry.path
            $fPath = Join-Path $payRoot $rel
            if (-not [IO.File]::Exists($fPath)) { $out.missingOrMismatch = 1; Emit-Child 9 }
            $cls = switch ($rel.Split('/').Length) { 1 { 'team' } 3 { 'standing' } 4 { 'notes' } 5 { 'logs' } }
            $clsMax = Get-Ws3ClassMaxBytes $cPolicy $cls
            $fs = [IO.File]::Open($fPath, 'Open', 'Read', [IO.FileShare]::ReadWrite)
            try { $fr = Read-Ws3BoundedStream $fs $clsMax }
            finally { $fs.Dispose() }
            if ($fr.status -ceq 'capExceeded') { $out.capExceeded = 1; Emit-Child 9 }
            if (-not $fr.ok) { $out.missingOrMismatch = 1; Emit-Child 9 }
            $verBytes += $fr.bytes.LongLength
            if ($verBytes -gt $cPolicy.limits.maxTotalBytes) { $out.capExceeded = 1; Emit-Child 9 }
            $fHash = [BitConverter]::ToString($sha.ComputeHash($fr.bytes)).Replace('-', '').ToLowerInvariant()
            if ($fr.bytes.LongLength -ne [long]$entry.bytes -or -not [string]::Equals($fHash, [string]$entry.sha256, [StringComparison]::OrdinalIgnoreCase)) {
                $out.missingOrMismatch = 1
                Emit-Child 9
            }
            try { $decoded = $childUtf8.GetString($fr.bytes) } catch { $out.contentErrors = 1; Emit-Child 9 }
            if ($null -ne $probe -and $probe.scanChildPayloads) {
                $g = Test-ContentGate -Text $decoded
                if ($g.errors) { $out.contentErrors += $g.errors; Emit-Child 9 }
                if ($g.total) { $out.contentHits += $g.total; Emit-Child 9 }
                if ($rel -ceq 'team-memory.json') {
                    try { $tj = [Ws3RestoreNative]::ReadTeamMemoryJson($decoded) } catch { $out.contentErrors = 1; Emit-Child 9 }
                    $jg = Test-ContentGate -Json $tj
                    if ($jg.errors) { $out.contentErrors += $jg.errors; Emit-Child 9 }
                    if ($jg.total) { $out.contentHits += $jg.total; Emit-Child 9 }
                }
            }
            if (Test-Ws3DigestDenied $cPolicy $fHash) {
                $out.admissionFailures = 1
                Emit-Child 9
            }
            $buffers.Add($rel, @{ bytes = $fr.bytes.LongLength; sha256 = $fHash })
        }
    } finally { $sha.Dispose() }
    $skipMap = [Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
    foreach ($s in $mSkips) { $skipMap[[string]$s.path] = [string]$s.reason }
    return @{ manifest = $mObj; buffers = $buffers; skips = $skipMap }
}
$primary = Read-ChildVersion $loc $isPending
if ($ReadHistory) {
    if ($null -ne $probe -and $probe.historyFaults.ContainsKey($loc.Name) -and
        (-not $probe.freshOnly -or $parentStep -ceq 'P2')) {
        $hf = $probe.historyFaults[$loc.Name]
        foreach ($k in $hf.Keys) { $out[$k] = $hf[$k] }
        Emit-Child 9
    }
    $out.manifest = $primary.manifest
    Emit-Child 0
}
$reqPaths = @($ids | ForEach-Object { "workspaces/$_/MEMORY.md" }) + 'team-memory.json'
function Get-ChildMissing($Bufs) {
    foreach ($rp in $reqPaths) { if (-not $Bufs.ContainsKey($rp)) { $rp } }
    if (-not @($Bufs.Keys | Where-Object { $_ -clike '*/memory/*' }).Count) { '<notes-any>' }
}
$captureCount = $primary.buffers.Count
[long]$captureBytes = 0
foreach ($b in $primary.buffers.Values) { $captureBytes += [long]$b.bytes }
$fbDirs = @(foreach ($fb in @($FallbackVersions)) { if (-not [string]::IsNullOrEmpty($fb)) { [IO.DirectoryInfo]::new($fb) } }) | Sort-Object Name -Descending
foreach ($fbLoc in $fbDirs) {
    $curMiss = @(Get-ChildMissing $primary.buffers)
    if (-not $curMiss.Count) { break }
    $fbVer = Read-ChildVersion $fbLoc $false
    foreach ($need in $curMiss) {
        $cand = $need
        if ($need -ceq '<notes-any>') {
            $cand = $null
            foreach ($np in @($primary.manifest.fallbackNotePaths)) {
                if ($restrictNotes -and $np -cnotin $EligibleFallbackNotePaths) { continue }
                if ($fbVer.buffers.ContainsKey([string]$np)) { $cand = [string]$np; break }
            }
        } elseif (-not $primary.skips.ContainsKey($need) -or $primary.skips[$need] -cne 'changing-after-3-attempts') {
            continue
        }
        if ($cand -and $fbVer.buffers.ContainsKey($cand)) {
            $primary.buffers.Add($cand, $fbVer.buffers[$cand])
            $out.fallbackSupplied++
        }
    }
}
$finalMissing = [string[]]@(foreach ($need in (Get-ChildMissing $primary.buffers)) {
    if ($need -ceq '<notes-any>') {
        $present = @($primary.manifest.skipped | Where-Object { $_.presentAtEnd -and $_.path -clike '*/memory/*' })
        if ($present.Count) { $present | ForEach-Object path } else { $need }
    } else { $need }
})
[Array]::Sort($finalMissing, [StringComparer]::Ordinal)
$out.missingRequired = $finalMissing.Count
if ($ValidateOnly -and ($isPending -or $restrictNotes)) {
    $out.missingRequiredPaths = [string[]]$finalMissing
}
if ($null -ne $probe -and $probe.faultStep -ceq $parentStep -and
    (-not $probe.requireExpired -or $fbDirs.Name -ccontains '20261125T120000Z')) {
    foreach ($fk in $probe.faultFields.Keys) { $out[$fk] = $probe.faultFields[$fk] }
    Emit-Child 9
}
[long]$compositeBytes = 0
foreach ($b in $primary.buffers.Values) { $compositeBytes += [long]$b.bytes }
if ($primary.buffers.Count -gt $cPolicy.limits.maxFiles -or $compositeBytes -gt $cPolicy.limits.maxTotalBytes) {
    $out.capExceeded = 1
    Emit-Child 9
}
if ($VerifyCapturedSubset) {
    $unrest = [string[]]@($primary.manifest.unrestorableRequired)
    if (-not $finalMissing.Count -or ($finalMissing -join '|') -cne ($unrest -join '|') -or
        $captureCount -gt $cPolicy.limits.maxFiles -or $captureBytes -gt $cPolicy.limits.maxTotalBytes) {
        $out.missingOrMismatch = 1
        Emit-Child 9
    }
    $out.fallbackSupplied = 0
    $out.phase = 'W'
    $out.files = $captureCount
    $out.verifiedHashes = $captureCount
    Emit-Child 0
}
if ($finalMissing.Count) { Emit-Child 9 }
if ($ValidateOnly) {
    $out.files = $primary.buffers.Count
    $out.verifiedHashes = $primary.buffers.Count
    Emit-Child 0
}
$out.phase = 'W'
$out.files = $primary.buffers.Count
$out.verifiedHashes = $primary.buffers.Count
Emit-Child 0
'@
    [IO.File]::WriteAllText($pubDrill, $childCode, $utf8)
    $drillTokens = $null
    $drillErrors = $null
    [void][Management.Automation.Language.Parser]::ParseFile($pubDrill, [ref]$drillTokens, [ref]$drillErrors)
    Assert-Case 'PS5.1 synthetic publication drill parser' ($drillErrors.Count -eq 0)

    $backupScript = $pubDriver
    $probe = @{
        calls = [Collections.Generic.List[string]]::new()
        historyFaults = @{}
        faultStep = ''
        faultFields = @{}
        scanChildPayloads = $false
    }
    $global:Ws3PubProbe = $probe

    function New-PubRoot {
        $root = Join-Path ([IO.Path]::GetTempPath()) ('ws3-backup-fixture-' + [guid]::NewGuid().ToString('N'))
        [void][IO.Directory]::CreateDirectory((Join-Path $root 'backup'))
        foreach ($id in $ids) {
            $memDir = Join-Path $root "source/workspaces/$id/memory"
            [void][IO.Directory]::CreateDirectory($memDir)
            [IO.File]::WriteAllText((Join-Path $root "source/workspaces/$id/MEMORY.md"), 'standing', $utf8)
        }
        [IO.File]::WriteAllText((Join-Path $root "source/$team"), '{"ok":true}', $utf8)
        [IO.File]::WriteAllText((Join-Path $root "source/$note"), 'note-v1', $utf8)
        return $root
    }

    function Remove-PubRoot([string]$Root) {
        if ($Root -and [IO.Directory]::Exists($Root) -and
            [IO.Path]::GetDirectoryName($Root) -ieq [IO.Path]::GetTempPath().TrimEnd('\') -and
            [IO.Path]::GetFileName($Root) -cmatch '\Aws3-backup-fixture-[a-f0-9]{32}\z') {
            [IO.Directory]::Delete($Root, $true)
        }
    }

    function Assert-CleanPendingAndBalancedClaims([string]$BackupDir) {
        $pendingCount = @(Get-ChildItem -LiteralPath (Join-Path $BackupDir 'pending') -Force).Count
        $restoreCount = @(Get-ChildItem -LiteralPath (Join-Path $BackupDir 'restore-tests') -Force).Count
        $cPath = Join-Path $BackupDir 'claims.log'
        $unbalanced = 0
        if ([IO.File]::Exists($cPath)) {
            $balances = @{}
            foreach ($ln in [IO.File]::ReadAllLines($cPath, $utf8)) {
                $parts = $ln -split ' '
                if (-not $balances.ContainsKey($parts[1])) { $balances[$parts[1]] = 0 }
                $balances[$parts[1]] += $(if ($parts[0] -ceq 'claim') { 1 } else { -1 })
            }
            $unbalanced = @($balances.Values | Where-Object { $_ -ne 0 }).Count
        }
        return ($pendingCount -eq 0 -and $restoreCount -eq 0 -and $unbalanced -eq 0)
    }

    function Get-Ws3Reconciliation([string]$BackupDir, [string]$BoundRunId, [string]$BoundTrigger) {
        if ([string]::IsNullOrEmpty($BoundRunId) -or [string]::IsNullOrEmpty($BoundTrigger)) {
            return @{ published = 'unknown'; version = $null; logMissing = 1; ownership = 'undetermined' }
        }
        $rPath = Join-Path $BackupDir 'runs.log'
        $matchedLine = $null
        if ([IO.File]::Exists($rPath)) {
            foreach ($ln in [IO.File]::ReadAllLines($rPath, $utf8)) {
                if ($ln -match '^\s*\{') {
                    $obj = ConvertFrom-Json -InputObject $ln
                    if ($obj.runId -ceq $BoundRunId -and $obj.trigger -ceq $BoundTrigger) { $matchedLine = $obj }
                }
            }
        }
        $verRoot = Join-Path $BackupDir 'versions'
        $matchedVer = $null
        $matchedManifest = $null
        if ([IO.Directory]::Exists($verRoot)) {
            foreach ($vd in Get-ChildItem -LiteralPath $verRoot -Directory -Force) {
                $mp = Join-Path $vd.FullName 'manifest.json'
                if ([IO.File]::Exists($mp)) {
                    $mo = Get-Content -LiteralPath $mp -Raw | ConvertFrom-Json
                    if ($mo.runId -ceq $BoundRunId -and $mo.trigger -ceq $BoundTrigger) {
                        $matchedVer = $vd.Name
                        $matchedManifest = $mo
                    }
                }
            }
        }
        $logMissing = if ($null -eq $matchedLine) { 1 } else { 0 }
        $pub = if ($null -ne $matchedLine) { [int]$matchedLine.published } elseif ($null -ne $matchedVer) { 1 } else { 0 }
        $snapValid = 0
        $restComplete = 0
        $unrest = @()
        if ($pub -eq 1 -and $null -ne $matchedVer) {
            $fRoot = [IO.Path]::GetDirectoryName($BackupDir)
            $fPin = (Get-FileHash -LiteralPath (Join-Path $fRoot 'approvals.json')).Hash
            $vPath = Join-Path $verRoot $matchedVer
            $valRaw = & $pubDrill -FixtureRoot $fRoot -FixtureApprovalSha256 $fPin -Version $vPath -ValidateOnly
            $valExit = $LASTEXITCODE
            $valObj = ConvertFrom-Json -InputObject $valRaw
            $faultSum = [int]$valObj.approvalInputInvalid + [int]$valObj.capExceeded + [int]$valObj.admissionFailures +
                [int]$valObj.versionHeld + [int]$valObj.missingOrMismatch + [int]$valObj.unlisted +
                [int]$valObj.contentHits + [int]$valObj.contentErrors
            $snapValid = [int]($matchedManifest.schema -eq 4 -and $faultSum -eq 0)
            $restComplete = [int]($valExit -eq 0 -and $valObj.missingRequired -eq 0)
            $unrest = @($matchedManifest.unrestorableRequired)
        }
        return @{
            published = $pub; version = $matchedVer; logMissing = $logMissing; ownership = 'verified'
            snapshotValid = $snapValid; restoreComplete = $restComplete; unrestorableRequired = $unrest
        }
    }

    function Test-F55Publication {
        # Exercise each C7 outcome with its own retained baseline and the real V7 reader.
        foreach ($variant in 'a','b','b-pair','c','c-pair','d','e','f','g','g-sole','i') {
            $fixture = New-PubRoot
            $source = Join-Path $fixture 'source'
            $backup = Join-Path $fixture 'backup'
            $approval = Join-Path $fixture 'approvals.json'
            $q = "$workspace/memory/q.md"
            $hooks = @()
            $global:Ws3F55 = @{ variant=$variant; p=$note; q=$q; lock=$null; attempts=0; restored=@() }
            try {
                if ($variant -eq 'i') { Set-FixtureFile $q 'stable-q' }
                Write-Policy -MaxFiles 32
                $pin = (Get-FileHash $approval).Hash
                $seed = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z') -FixturePath $fixture -Published 1
                if ($variant -eq 'a') { [IO.File]::Delete((Join-Path $source $note)) }
                if ($variant -in 'a','b-pair','c-pair','g') { Set-FixtureFile $q 'stable-q' }
                $firstLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$first = Read-Source $Path').LineNumber
                $compareLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$comparison = Read-Source $Path').LineNumber
                $lateLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$late = Get-Inventory').LineNumber
                $hooks += Set-PSBreakpoint -Script $backupScript -Line $firstLine -Action {
                    $st = $global:Ws3F55
                    if ($Path -ceq $st.p) {
                        $st.attempts++
                        $full = Join-Path $source $Path
                        if ($st.variant -in 'b','b-pair','i' -and !$st.lock) { $st.lock = [IO.File]::Open($full,'Open','ReadWrite','None') }
                        if ($st.variant -in 'g','g-sole') { [IO.File]::Delete($full) }
                    }
                }
                $hooks += Set-PSBreakpoint -Script $backupScript -Line $compareLine -Action {
                    $st = $global:Ws3F55
                    $full = Join-Path $source $Path
                    if (($Path -ceq $st.p -and $st.variant -in 'c','c-pair','d') -or
                        ($Path -ceq $st.q -and $st.variant -in 'a','b-pair','c-pair')) {
                        [IO.File]::AppendAllText($full,'x')
                    } elseif ($Path -ceq $st.p -and $st.variant -eq 'e') {
                        [IO.File]::SetLastWriteTimeUtc($full,[IO.File]::GetLastWriteTimeUtc($full).AddSeconds(2))
                    } elseif ($Path -ceq $st.p -and $st.variant -eq 'f') {
                        [IO.File]::Copy($full,"$full.tmp")
                        [IO.File]::Replace("$full.tmp",$full,"$full.old")
                        [IO.File]::Delete("$full.old")
                    }
                }
                $hooks += Set-PSBreakpoint -Script $backupScript -Line $lateLine -Action {
                    $st = $global:Ws3F55
                    $full = Join-Path $source $st.p
                    if ($st.lock) { $st.lock.Dispose(); $st.lock=$null }
                    if ($st.variant -in 'c','c-pair','i') { [IO.File]::Delete($full) }
                    if ($st.variant -in 'g','g-sole') { [IO.File]::WriteAllText($full,'reappeared') }
                }
                $exitCode = if ($variant -eq 'c') { 3 } else { 6 }
                $step = if ($variant -eq 'c') { 'W5' } else { 'P2' }
                $r = Invoke-Backup $exitCode $step @('-Trigger','manual','-NowUtc','2026-12-02T12:00:00Z') -FixturePath $fixture -Published ([int]($variant -ne 'c'))
                $row = Get-Content (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
                $expected = switch -Wildcard ($variant) {
                    'a' { "$q|changing-after-3-attempts|3|true|true" }
                    'b*' { "$note|read-error-after-3-attempts|3|false|true" }
                    'c*' { "$note|vanished-at-final-listing|3|true|false" }
                    'd' { "$note|changing-after-3-attempts|3|true|true" }
                    'e' { "$note|metadata-unstable-after-3-attempts|3|false|true" }
                    'f' { "$note|metadata-unstable-after-3-attempts|3|false|true" }
                    'g*' { "$note|vanished|1|false|true" }
                    'i' { "$note|vanished-at-final-listing|3|false|false" }
                }
                if ($variant -like '*-pair') { $expected = @($expected,"$q|changing-after-3-attempts|3|true|true") }
                Assert-Case "F55 $variant exact skip tuples and P2 prune" (($row.skipped -join ',') -ceq ($expected -join ',') -and $r.pruned -eq 0)
                if ($variant -eq 'c') { continue }
                $version = Join-Path $backup "versions/$($r.version)"
                $m = Get-Content (Join-Path $version 'manifest.json') -Raw | ConvertFrom-Json
                $eligible = if ($variant -in 'a','b-pair','c-pair') { $q } elseif ($variant -eq 'd') { $note } else { '' }
                $restorable = $variant -in 'd','g','i'
                $missingNames = switch ($variant) {
                    'b-pair' { $note; $q }
                    { $_ -in 'a','c-pair' } { $q }
                    { $_ -in 'b','e','f','g-sole' } { $note }
                }
                Assert-Case "F55 $variant W6 eligibility and missing" (($m.fallbackNotePaths -join '|') -ceq $eligible -and
                    ($m.unrestorableRequired -join '|') -ceq ($missingNames -join '|') -and $m.unrestorableRequiredCount -eq @($missingNames | Where-Object { $_ }).Count -and $r.fallbackSupplied -eq [int]($variant -eq 'd'))
                $realDrill = Join-Path $PSScriptRoot '../Restore-Drill.ps1'
                $line = (Select-String -LiteralPath $realDrill -SimpleMatch '$verified = Read-VerifiedTree $data').LineNumber
                $hooks += Set-PSBreakpoint -Script $realDrill -Line $line -Action {
                    $global:Ws3F55.restored = @(Get-ChildItem $data -File -Recurse | Where-Object DirectoryName -like '*\memory' | ForEach-Object Name)
                }
                foreach ($composite in 0,1) {
                    $opts = @{}
                    if ($composite) { $opts.FallbackVersions = @(Join-Path $backup "versions/$($seed.version)") }
                    $global:Ws3F55.restored = @()
                    $d = & $realDrill -FixtureRoot $fixture -FixtureApprovalSha256 $pin -Version $version @opts | ConvertFrom-Json
                    $ok = $restorable -and ($variant -ne 'd' -or $composite)
                    $names = if (!$ok) { '' } elseif ($variant -eq 'd') { 'normal.md' } else { 'q.md' }
                    Assert-Case "F55 $variant V7 composite=$composite exit fallback and target notes" (
                        $d.exit -eq $(if ($ok) {0} else {9}) -and $d.fallbackSupplied -eq [int]($variant -eq 'd' -and $ok) -and
                        ($global:Ws3F55.restored -join ',') -ceq $names -and ($ok -or $d.files -eq 0))
                }
                if ($variant -eq 'e') {
                    $global:Ws3F55.variant = 'b'
                    $changed = Invoke-Backup 6 P2 @('-Trigger','manual','-NowUtc','2026-12-03T12:00:00Z') -FixturePath $fixture -Published 1
                    $repeat = Invoke-Backup 6 P2 @('-Trigger','manual','-NowUtc','2026-12-04T12:00:00Z') -FixturePath $fixture -Published 0
                    $next = Get-Content (Join-Path $backup "versions/$($changed.version)/manifest.json") -Raw | ConvertFrom-Json
                    Assert-Case 'F55 e reason-only transition publishes once' ($next.skipped[0].reason -ceq 'read-error-after-3-attempts' -and
                        ($next.files.sha256 -join ',') -ceq ($m.files.sha256 -join ',') -and ($next.unrestorableRequired -join ',') -ceq $note -and
                        $next.fallbackNotePaths.Count -eq 0 -and $repeat.published -eq 0)
                }
            } finally {
                if ($global:Ws3F55.lock) { $global:Ws3F55.lock.Dispose() }
                foreach ($hook in $hooks) { Remove-PSBreakpoint -Breakpoint $hook }
                Remove-Variable Ws3F55 -Scope Global
                Remove-PubRoot $fixture
            }
        }

        # F55(d) & F55(b/h): V0 -> V1 (proven byte change, fallbackSupplied=1) -> V2 (3 I/O errors, fallbackNotePaths=[], unrestorableRequired=[p]) -> T4 repeat (6,0)
        $caseRoot = New-PubRoot
        try {
            $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
            Write-Policy -MaxFiles 32
            [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z') -FixturePath $caseRoot -Published 1)
            $compareLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$comparison = Read-Source $Path').LineNumber
            $firstLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$first = Read-Source $Path').LineNumber
            $lateLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$late = Get-Inventory').LineNumber

            $global:Ws3F55h = @{ target = $note; full = (Join-Path $source $note); n = 0; lock = $null }
            $bpChg = Set-PSBreakpoint -Script $backupScript -Line $compareLine -Action {
                $st = $global:Ws3F55h
                if ($Path -ceq $st.target) { $st.n++; [IO.File]::WriteAllText($st.full, "v1-chg-$($st.n)") }
            }
            try {
                $rV1 = Invoke-Backup 6 P2 @('-Trigger','manual','-NowUtc','2026-12-02T12:00:00Z') -FixturePath $caseRoot -Published 1
            } finally { Remove-PSBreakpoint -Breakpoint $bpChg }
            Assert-Case 'F55(d/h) V1 proven byte changes supply 1 verified V0 fallback note' (
                $rV1.fallbackSupplied -eq 1 -and $rV1.unrestorableRequiredCount -eq 0)

            $hooks = @()
            $hooks += Set-PSBreakpoint -Script $backupScript -Line $firstLine -Action {
                $st = $global:Ws3F55h
                if ($Path -ceq $st.target -and $null -eq $st.lock) {
                    $st.lock = [IO.File]::Open($st.full, 'Open', 'ReadWrite', 'None')
                }
            }
            $hooks += Set-PSBreakpoint -Script $backupScript -Line $lateLine -Action {
                $st = $global:Ws3F55h
                if ($null -ne $st.lock) { $st.lock.Dispose(); $st.lock = $null }
            }
            try {
                $rV2 = Invoke-Backup 6 P2 @('-Trigger','manual','-NowUtc','2026-12-03T12:00:00Z') -FixturePath $caseRoot -Published 1
                $mV2 = Get-Content -LiteralPath (Join-Path $backup "versions/$($rV2.version)/manifest.json") -Raw | ConvertFrom-Json
                Assert-Case 'F55(b/h) V2 read errors without proven change publish distinct version with 0 fallback notes' (
                    @($mV2.fallbackNotePaths).Count -eq 0 -and $rV2.fallbackSupplied -eq 0 -and
                    $rV2.unrestorableRequiredCount -eq 1 -and $rV2.unrestorableRequired[0] -ceq $note)

                $history = @(Get-ChildItem (Join-Path $backup 'versions') -Directory | Where-Object Name -CNE $rV2.version | ForEach-Object FullName)
                $realDrill = Join-Path $PSScriptRoot '../Restore-Drill.ps1'
                $direct = & $realDrill -FixtureRoot $fixture -FixtureApprovalSha256 (Get-FileHash $approval).Hash -Version (Join-Path $backup "versions/$($rV2.version)") -FallbackVersions $history | ConvertFrom-Json
                Assert-Case 'F55 h V2 rejects V1 and V0 at V7' ($history.Count -eq 2 -and $direct.exit -eq 9 -and $direct.files -eq 0 -and
                    $direct.fallbackSupplied -eq 0 -and $rV2.pruned -eq 0 -and $mV2.skipped[0].reason -ceq 'read-error-after-3-attempts')
                $rT4 = Invoke-Backup 6 P2 @('-Trigger','manual','-NowUtc','2026-12-04T12:00:00Z') -FixturePath $caseRoot -Published 0
                Assert-Case 'F55(h) T4 repeated V2 state within 7 days skips duplicate publication (6,0)' (
                    $rT4.published -eq 0 -and @(Get-ChildItem -LiteralPath (Join-Path $backup 'versions') -Directory -Force).Count -eq 3)
            } finally {
                if ($null -ne $global:Ws3F55h.lock) { $global:Ws3F55h.lock.Dispose() }
                foreach ($hk in $hooks) { if ($hk) { Remove-PSBreakpoint -Breakpoint $hk } }
                Remove-Variable -Name Ws3F55h -Scope Global -ErrorAction SilentlyContinue
            }
        } finally { Remove-PubRoot $caseRoot }
    }

    try {
        if ($F55Only) { Test-F55Publication; return }
        # 1. Exact schema 4 (17 fields) & F45 (1-day normal change, refresh=false, staged=published manifest SHA-256)
        $caseRoot = New-PubRoot
        try {
            $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
            Write-Policy -MaxFiles 32
            $pin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()
            $r1 = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z') -FixturePath $caseRoot -Published 1
            $m1Path = Join-Path $backup "versions/$($r1.version)/manifest.json"
            $m1 = Get-Content -LiteralPath $m1Path -Raw | ConvertFrom-Json
            $p31 = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
            $expected17 = 'schema,createdUtc,runId,trigger,approvalSha256,refresh,fileCount,classCounts,perWorkspace,gate,dirs,files,skipped,fallbackNotePaths,unrestorableRequiredCount,unrestorableRequired,addedDuringRun'
            Assert-Case 'Schema 4 exact 17 fields and R2 digest parity' (
                $m1.schema -eq 4 -and ($m1.PSObject.Properties.Name -join ',') -ceq $expected17 -and
                $r1.approvalSha256 -ceq $pin -and $p31.approvalSha256 -ceq $pin -and $m1.approvalSha256 -ceq $pin)

            Set-FixtureFile $note 'note-v2-day1'
            $w8Line = (Select-String -LiteralPath $backupScript -SimpleMatch '$result.step = ''W8''').LineNumber
            $global:Ws3F45StagedHash = ''
            $bp = Set-PSBreakpoint -Script $backupScript -Line $w8Line -Action {
                $global:Ws3F45StagedHash = (Get-FileHash -LiteralPath $manifestPath).Hash.ToLowerInvariant()
            }
            try {
                $r2 = Invoke-Backup 0 P2 @('-Trigger','scheduled','-NowUtc','2026-12-02T12:00:00Z') -FixturePath $caseRoot -Published 1
            } finally {
                Remove-PSBreakpoint -Breakpoint $bp
                $stagedHash = $global:Ws3F45StagedHash
                Remove-Variable -Name Ws3F45StagedHash -Scope Global -ErrorAction SilentlyContinue
            }
            $m2Path = Join-Path $backup "versions/$($r2.version)/manifest.json"
            $m2 = Get-Content -LiteralPath $m2Path -Raw | ConvertFrom-Json
            $p32 = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
            Assert-Case 'F45 1-day normal change refresh=false and staged-equals-published hash' (
                $r2.refresh -is [bool] -and -not $r2.refresh -and -not $p32.refresh -and -not $m2.refresh -and
                $m2.schema -eq 4 -and $r2.manifestSha256 -ceq $stagedHash -and
                (Get-FileHash -LiteralPath $m2Path).Hash.ToLowerInvariant() -ceq $stagedHash)
        } finally { Remove-PubRoot $caseRoot }

        $caseRoot = New-PubRoot
        try {
            $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
            Write-Policy -MaxFiles 32
            $pin = (Get-FileHash -LiteralPath $approval).Hash
            $logDir = "$workspace/memory/log"
            foreach ($i in 1..20) { Set-FixtureFile "$logDir/$i.md" "log $i" }
            $seed = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z') -Pin $pin -Published 1
            $manifest = Get-Content -Raw -LiteralPath (Join-Path $backup "versions/$($seed.version)/manifest.json") | ConvertFrom-Json
            $before = Get-BackupSnapshot (Join-Path $backup 'versions')
            [IO.Directory]::Move((Join-Path $source $logDir), (Join-Path $caseRoot 'saved-logs'))
            $r = Invoke-Backup 3 W5 @('-Trigger','manual','-NowUtc','2026-12-02T12:00:00Z') -Pin $pin
            $row = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
            Assert-Case 'F5 total 32 to 12 W5/3 published=0' ($manifest.fileCount -eq 32 -and
                $r.candidateFiles -eq 12 -and 2 * $r.candidateFiles -lt $manifest.fileCount -and
                $row.step -ceq 'W5' -and $row.exit -eq 3 -and $row.published -eq 0 -and $row.runId -ceq $r.runId -and
                (Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $before -and (Assert-CleanPendingAndBalancedClaims $backup))
        } finally { Remove-PubRoot $caseRoot }

        $caseRoot = New-PubRoot
        try {
            $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
            Write-Policy -MaxFiles 32
            $pin = (Get-FileHash -LiteralPath $approval).Hash
            $seed = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z') -Pin $pin -Published 1
            Set-FixtureFile $note 'Updated note.'
            $logDir = "$workspace/memory/log"
            [void][IO.Directory]::CreateDirectory((Join-Path $source $logDir))
            $late = "$workspace/memory/new-topic.md"
            $global:Ws3LateNote = Join-Path $source $late
            $site = @(Select-String -LiteralPath $backupScript -SimpleMatch '$late = Get-Inventory')
            if ($site.Count -ne 1) { throw 'Missing F12 enumeration boundary.' }
            $hook = Set-PSBreakpoint -Script $backupScript -Line $site[0].LineNumber -Action {
                [IO.File]::WriteAllText($global:Ws3LateNote, 'New topic.')
            }
            try {
                $first = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-02T12:00:00Z') -Pin $pin -Published 1
            } finally {
                Remove-PSBreakpoint -Breakpoint $hook
                Remove-Variable Ws3LateNote -Scope Global
            }
            $manifest = Get-Content -Raw -LiteralPath (Join-Path $backup "versions/$($first.version)/manifest.json") | ConvertFrom-Json
            Assert-Case 'F12 run 1 adds empty log directory and omits late Note' ($first.addedDuringRun -eq 1 -and
                $manifest.addedDuringRun -eq 1 -and $manifest.dirs -ccontains $logDir -and $manifest.files.path -cnotcontains $late)
            $logNote = "$logDir/2026-12-03.md"
            Set-FixtureFile $logNote 'New log.'
            Set-FixtureFile $team '{"updated":true}'
            $second = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-03T12:00:00Z') -Pin $pin -Published 1
            $version = Join-Path $backup "versions/$($second.version)"
            $manifest = Get-Content -Raw -LiteralPath (Join-Path $version 'manifest.json') | ConvertFrom-Json
            foreach ($relative in $note,$late,$logNote,$team) {
                $matches = @($manifest.files | Where-Object path -CEQ $relative)
                $original = Get-Item -LiteralPath (Join-Path $source $relative)
                Assert-Case "F12/F53a exact tuple $relative" ($manifest.schema -eq 4 -and $manifest.approvalSha256 -ieq $pin -and
                    $matches.Count -eq 1 -and $matches[0].bytes -eq $original.Length -and
                    $matches[0].sha256 -ieq (Get-FileHash -LiteralPath $original.FullName).Hash)
            }
            $restore = & (Join-Path $PSScriptRoot '../Restore-Drill.ps1') -FixtureRoot $caseRoot -Version $version -FixtureApprovalSha256 $pin | ConvertFrom-Json
            Assert-Case 'F53a standalone scratch restore verifies all drifted bytes' ($LASTEXITCODE -eq 0 -and $restore.phase -ceq 'W' -and
                $restore.verifiedHashes -eq $manifest.fileCount -and (Assert-CleanPendingAndBalancedClaims $backup))
            $before = Get-BackupSnapshot (Join-Path $backup 'versions')
            $unchanged = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-04T12:00:00Z') -Pin $pin
            Assert-Case 'F13 next day unchanged P2/0 published=0' ($unchanged.pruned -eq 0 -and
                (Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $before -and (Assert-CleanPendingAndBalancedClaims $backup))
        } finally { Remove-PubRoot $caseRoot }

        # 2. F26: Previous notes 10 -> current 4 fails (3,0) at W5; current 5 publishes (0,1)
        $caseRoot = New-PubRoot
        try {
            $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
            [IO.File]::Delete((Join-Path $source $note))
            for ($i = 1; $i -le 10; $i++) { Set-FixtureFile ("$workspace/memory/n{0:D2}.md" -f $i) "note-$i" }
            Write-Policy -MaxFiles 32
            $pin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()
            $seed = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z') -FixturePath $caseRoot -Published 1
            $verBefore = Get-BackupSnapshot (Join-Path $backup 'versions')
            for ($i = 5; $i -le 10; $i++) { [IO.File]::Delete((Join-Path $source ("$workspace/memory/n{0:D2}.md" -f $i))) }
            $rFail = Invoke-Backup 3 W5 @('-Trigger','manual','-NowUtc','2026-12-02T12:00:00Z') -FixturePath $caseRoot -Published 0
            $rowFail = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
            Assert-Case 'F26 10 to 4 notes rejected (3,0) at W5 with owned cleanup' (
                $rowFail.exit -eq 3 -and $rowFail.step -ceq 'W5' -and $rowFail.published -eq 0 -and
                $rowFail.approvalSha256 -ceq $pin -and $rFail.approvalSha256 -ceq $pin -and
                (Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $verBefore -and
                (Assert-CleanPendingAndBalancedClaims $backup))

            Set-FixtureFile "$workspace/memory/n05.md" 'note-5'
            $rPass = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-02T12:01:00Z') -FixturePath $caseRoot -Published 1
            Assert-Case 'F26 10 to 5 notes publishes (0,1) with removedSincePrevious=5' (
                $rPass.removedSincePrevious -eq 5 -and $rPass.classCounts.notes -eq 5)
            Set-FixtureFile "$workspace/memory/n05.md" 'Changed for directory reconciliation.'
            $required = @('workspaces') + @(foreach ($id in $ids) { "workspaces/$id"; "workspaces/$id/memory" })
            $extra = @("$workspace/other",'workspaces/00000000-0000-0000-0000-000000000000','extra')
            $site = @(Select-String -LiteralPath $backupScript -SimpleMatch '$reconcile = Test-PublishSet')
            if ($site.Count -ne 1) { throw 'Missing F44 reconciliation boundary.' }
            $index = 0
            foreach ($path in ($required + $extra)) {
                foreach ($both in $false,$true) {
                    $index++
                    $fault = @{ path=$path; remove=($path -cin $required); both=$both; saved=(Join-Path $caseRoot "f44-$index"); fired=0 }
                    $global:Ws3DirFault = $fault
                    $hook = Set-PSBreakpoint -Script $backupScript -Line $site[0].LineNumber -Action {
                        $f = $global:Ws3DirFault
                        $target = Join-Path $payload $f.path
                        if ($f.remove) {
                            [IO.Directory]::Move($target, $f.saved)
                            if ($f.both) { $parsedManifest.dirs = @($parsedManifest.dirs | Where-Object { $_ -cne $f.path }) }
                        } else {
                            [void][IO.Directory]::CreateDirectory($target)
                            if ($f.both) { $parsedManifest.dirs = @($parsedManifest.dirs) + $f.path }
                        }
                        $f.fired++
                    }
                    try {
                        $failed = Invoke-Backup 9 W8 @('-Trigger','manual','-NowUtc','2026-12-03T12:00:00Z') -Pin $pin
                        Assert-Case "F44 $path both=$both W8/9" ($fault.fired -eq 1 -and $failed.capExceeded -eq 0 -and
                            $failed.published -eq 0 -and (Assert-CleanPendingAndBalancedClaims $backup))
                    } finally {
                        Remove-PSBreakpoint -Breakpoint $hook
                        Remove-Variable Ws3DirFault -Scope Global
                    }
                }
            }
        } finally { Remove-PubRoot $caseRoot }

        # 3. W5 Held / Valid / Cached-Invalid History Partition & F27 Payload Positive
        $caseRoot = New-PubRoot
        $probe.scanChildPayloads = $true
        try {
            $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
            Write-Policy -MaxFiles 32
            for ($i = 1; $i -le 6; $i++) { Set-FixtureFile ("$workspace/memory/h{0:D2}.md" -f $i) "hist-$i" }
            [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-10-15T12:00:00Z') -FixturePath $caseRoot -Published 1)
            $polInit = Get-Content -LiteralPath $approval -Raw | ConvertFrom-Json
            $polInit.revocations.blockedVersions = @('20261015T120000Z')
            [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $polInit -Depth 5), $utf8)
            for ($i = 5; $i -le 6; $i++) { [IO.File]::Delete((Join-Path $source ("$workspace/memory/h{0:D2}.md" -f $i))) }
            [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-02T12:00:00Z') -FixturePath $caseRoot -Published 1)
            [IO.File]::Delete((Join-Path $source "$workspace/memory/h04.md"))
            $validVer = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-03T12:00:00Z') -FixturePath $caseRoot -Published 1
            for ($i = 4; $i -le 8; $i++) { Set-FixtureFile ("$workspace/memory/h{0:D2}.md" -f $i) "held-recent-$i" }
            [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-04T12:00:00Z') -FixturePath $caseRoot -Published 1)
            Set-FixtureFile "$workspace/memory/h08.md" 'cached-invalid-recent'
            [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-04T13:00:00Z') -FixturePath $caseRoot -Published 1)

            # Tamper 20261204T130000Z payload + manifest to carry an F27 synthetic positive matching manifest length & hash
            $f27Pos = 'Synthetic key ' + (('A' + 'KIA') + 'ABCDEFGHIJKLMNOP')
            $f27Dir = Join-Path $backup 'versions/20261204T130000Z'
            $f27BodyPath = Join-Path $f27Dir "payload/$note"
            [IO.File]::WriteAllText($f27BodyPath, $f27Pos, $utf8)
            $f27Item = Get-Item -LiteralPath $f27BodyPath
            $f27Hash = (Get-FileHash -LiteralPath $f27BodyPath).Hash.ToLowerInvariant()
            $f27ManPath = Join-Path $f27Dir 'manifest.json'
            $f27Man = Get-Content -LiteralPath $f27ManPath -Raw | ConvertFrom-Json
            foreach ($fe in $f27Man.files) {
                if ($fe.path -ceq $note) { $fe.bytes = $f27Item.Length; $fe.sha256 = $f27Hash }
            }
            [IO.File]::WriteAllText($f27ManPath, ((ConvertTo-Json -InputObject $f27Man -Depth 12 -Compress) + "`n"), $utf8)

            $pinBeforeHold = (Get-FileHash -LiteralPath $approval).Hash
            $f27Check = & $pubDrill -FixtureRoot $caseRoot -FixtureApprovalSha256 $pinBeforeHold -Version $f27Dir -ValidateOnly | ConvertFrom-Json
            $f27Exit = $LASTEXITCODE
            $cleanCheck = & $pubDrill -FixtureRoot $caseRoot -FixtureApprovalSha256 $pinBeforeHold -Version (Join-Path $backup "versions/$($validVer.version)") -ValidateOnly | ConvertFrom-Json
            $cleanExit = $LASTEXITCODE
            Assert-Case 'F27 positive matching manifest hash rejected in Phase V and clean control passes' (
                $f27Exit -eq 9 -and $f27Check.contentHits -gt 0 -and $cleanExit -eq 0 -and
                @(Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force).Count -eq 0)

            # Hold overdue 20261015T120000Z and recent 20261204T120000Z; shrink live notes to 2 (allowed vs 4-note valid 20261203, would fail W5 vs 9-note held/invalid)
            for ($i = 2; $i -le 8; $i++) {
                $p = Join-Path $source ("$workspace/memory/h{0:D2}.md" -f $i)
                if ([IO.File]::Exists($p)) { [IO.File]::Delete($p) }
            }
            $pol = Get-Content -LiteralPath $approval -Raw | ConvertFrom-Json
            $pol.policyRevision = 2
            $pol.revocations.blockedVersions = @('20261015T120000Z', '20261204T120000Z')
            [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $pol -Depth 5), $utf8)
            $rotPin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()
            $probe.calls.Clear()
            $rPart = Invoke-Backup 0 P2 @('-Trigger','scheduled','-NowUtc','2026-12-05T12:00:00Z') -FixturePath $caseRoot -Published 1
            $p3Part = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
            $w9Call = @($probe.calls | Where-Object { $_.StartsWith('W9|') })[0]
            Assert-Case 'W5 partitions held recent, held overdue, valid, and non-expired cached invalid without counter pollution' (
                $rPart.heldVersions -eq 2 -and $rPart.heldOverdue -eq 1 -and $rPart.overdue -eq 0 -and
                $rPart.admissionFailures -eq 0 -and $rPart.capExceeded -eq 0 -and $rPart.approvalInputInvalid -eq 0 -and
                $p3Part.heldVersions -eq 2 -and $p3Part.heldOverdue -eq 1 -and $p3Part.overdue -eq 0 -and
                $p3Part.admissionFailures -eq 0 -and $p3Part.capExceeded -eq 0 -and $p3Part.approvalSha256 -ceq $rotPin -and
                $w9Call -notmatch '20261015T120000Z|20261204T120000Z|20261204T130000Z' -and
                [IO.Directory]::Exists((Join-Path $backup 'versions/20261015T120000Z')) -and
                [IO.Directory]::Exists((Join-Path $backup 'versions/20261204T120000Z')) -and
                [IO.Directory]::Exists($f27Dir))

            # Advance to 2027-01-04T11:00:00Z so 20261205T120000Z is 29.96d (<=30) while cached unheld F27 20261204T130000Z is 30.92d (>30) -> P2 stops from cached W5 receipt with zero P2 ReadHistory calls
            Set-FixtureFile $note 'note-after-30d'
            $probe.calls.Clear()
            $rExp = Invoke-Backup 9 P2 @('-Trigger','scheduled','-NowUtc','2027-01-04T11:00:00Z') -FixturePath $caseRoot -Published 1
            $p3Exp = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
            Assert-Case 'W5 cached expired F27 receipt stops P2 once with zero P2 ReadHistory calls' (
                $rExp.heldVersions -eq 2 -and $rExp.heldOverdue -eq 2 -and $rExp.overdue -eq 3 -and
                $rExp.pruneInvalidStamp -ceq '20261204T130000Z' -and $rExp.pruneInvalidCheck -ceq 'contentHits' -and
                $rExp.pruned -eq 0 -and $p3Exp.published -eq 1 -and $p3Exp.approvalSha256 -ceq $rotPin -and
                @($probe.calls | Where-Object { $_.StartsWith('P2|True|') }).Count -eq 0)

            # F27 staged payload positive injected before W8 fails closed (2,0)
            $w8Line = (Select-String -LiteralPath $backupScript -SimpleMatch '$result.step = ''W8''').LineNumber
            $global:Ws3W8Pos = $f27Pos
            $global:Ws3W8Note = $note
            $verSnap = Get-BackupSnapshot (Join-Path $backup 'versions')
            $bp = Set-PSBreakpoint -Script $backupScript -Line $w8Line -Action {
                [IO.File]::WriteAllText((Join-Path $payload $global:Ws3W8Note), $global:Ws3W8Pos)
            }
            try {
                Set-FixtureFile $note 'note-w8-gate'
                $rW8Gate = Invoke-Backup 2 W8 @('-Trigger','manual','-NowUtc','2027-01-05T12:05:00Z') -FixturePath $caseRoot -Published 0
                Assert-Case 'F27 W8 staged payload positive rejected (2,0) with owned cleanup' (
                    $rW8Gate.gate.K2 -gt 0 -and $rW8Gate.capExceeded -eq 0 -and
                    (Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $verSnap -and
                    (Assert-CleanPendingAndBalancedClaims $backup))
            } finally {
                Remove-PSBreakpoint -Breakpoint $bp
                Remove-Variable -Name Ws3W8Pos, Ws3W8Note -Scope Global -ErrorAction SilentlyContinue
            }
        } finally {
            $probe.scanChildPayloads = $false
            Remove-PubRoot $caseRoot
        }

        # 4. F29 (5-stamp deletions 0,0,1,0,1 and 32-day daily retention = 31 kept), F30 & F31 (31d unchanged refresh & failed W9 refresh)
        $caseRoot = New-PubRoot
        try {
            $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
            Write-Policy -MaxFiles 32
            $stamps5 = @('2026-11-30T12:00:00Z','2026-12-01T12:00:00Z','2026-12-23T12:00:00Z','2026-12-23T13:00:00Z','2026-12-24T12:00:00Z')
            for ($idx = 0; $idx -lt $stamps5.Count; $idx++) {
                Set-FixtureFile $note "f29-$idx"
                [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc',$stamps5[$idx]) -FixturePath $caseRoot -Published 1)
            }
            $rF29a = Invoke-Backup 0 P2 @('-Trigger','scheduled','-NowUtc','2026-12-31T12:00:00Z') -FixturePath $caseRoot -Published 0
            $delVec = foreach ($s in '20261224T120000Z','20261223T130000Z','20261223T120000Z','20261201T120000Z','20261130T120000Z') {
                [int](-not [IO.Directory]::Exists((Join-Path $backup "versions/$s")))
            }
            Assert-Case 'F29 5-stamp deletion vector is 0,0,1,0,1' (
                ($delVec -join ',') -ceq '0,0,1,0,1' -and $rF29a.pruned -eq 2 -and $rF29a.overdue -eq 0)
        } finally { Remove-PubRoot $caseRoot }

        $caseRoot = New-PubRoot
        try {
            $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
            Write-Policy -MaxFiles 32
            $tmpl = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-11-30T12:00:00Z') -FixturePath $caseRoot -Published 1
            $tmplDir = Join-Path $backup 'versions/20261130T120000Z'
            $tmplMan = Get-Content -LiteralPath (Join-Path $tmplDir 'manifest.json') -Raw | ConvertFrom-Json
            $baseT = [datetime]::ParseExact('2026-12-31T12:00:00Z', "yyyy-MM-ddTHH:mm:ss'Z'", [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]'AssumeUniversal, AdjustToUniversal')
            for ($d = 30; $d -ge 1; $d--) {
                $st = $baseT.AddDays(-$d).ToString("yyyyMMdd'T'HHmmss'Z'", [Globalization.CultureInfo]::InvariantCulture)
                $dst = Join-Path $backup "versions/$st"
                Copy-Item -LiteralPath $tmplDir -Destination $dst -Recurse
                $tmplMan.createdUtc = $st
                [IO.File]::WriteAllText((Join-Path $dst 'manifest.json'), ((ConvertTo-Json -InputObject $tmplMan -Depth 12 -Compress) + "`n"), $utf8)
            }
            Set-FixtureFile $note 'f29-day0'
            $rF29b = Invoke-Backup 0 P2 @('-Trigger','scheduled','-NowUtc','2026-12-31T12:00:00Z') -FixturePath $caseRoot -Published 1
            $rem = @(Get-ChildItem -LiteralPath (Join-Path $backup 'versions') -Directory -Force)
            Assert-Case 'F29 32-day daily schedule keeps 8 + 23 = 31 versions and prunes day 31' (
                $rF29b.pruned -eq 1 -and $rF29b.overdue -eq 0 -and $rem.Count -eq 31 -and
                -not [IO.Directory]::Exists($tmplDir))
        } finally { Remove-PubRoot $caseRoot }

        $caseRoot = New-PubRoot
        try {
            $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
            Write-Policy -MaxFiles 32
            $pin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()
            [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-11-30T10:00:00Z') -FixturePath $caseRoot -Published 1)
            Set-FixtureFile $note 'f30-same-day-second'
            [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-11-30T12:00:00Z') -FixturePath $caseRoot -Published 1)
            $beforeF31 = Get-BackupSnapshot (Join-Path $backup 'versions')

            # F31: Refresh W9 drill forced to fail -> (9,0), overdue=2, tree unchanged, 0 entries left
            $probe.faultStep = 'W9'
            $probe.faultFields = @{ missingOrMismatch = 1 }
            try {
                $rF31 = Invoke-Backup 9 W9 @('-Trigger','scheduled','-NowUtc','2026-12-31T12:00:00Z') -FixturePath $caseRoot -Published 0
            } finally {
                $probe.faultStep = ''
                $probe.faultFields = @{}
            }
            $p3F31 = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
            Assert-Case 'F31 failed refresh W9 drill preserves both 31d versions with overdue=2 and clean staging' (
                $rF31.refresh -eq $true -and $rF31.pruned -eq 0 -and $rF31.overdue -eq 2 -and
                $p3F31.exit -eq 9 -and $p3F31.published -eq 0 -and $p3F31.overdue -eq 2 -and $p3F31.pruned -eq 0 -and
                $p3F31.approvalSha256 -ceq $pin -and (Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $beforeF31 -and
                (Assert-CleanPendingAndBalancedClaims $backup))

            # F30: Clean refresh after 31d unchanged -> (0,1), refresh=true, staged=published hash, 0 versions > 30d left
            $w8Line = (Select-String -LiteralPath $backupScript -SimpleMatch '$result.step = ''W8''').LineNumber
            $global:Ws3F30Staged = ''
            $bp = Set-PSBreakpoint -Script $backupScript -Line $w8Line -Action {
                $global:Ws3F30Staged = (Get-FileHash -LiteralPath $manifestPath).Hash.ToLowerInvariant()
            }
            try {
                $rF30 = Invoke-Backup 0 P2 @('-Trigger','scheduled','-NowUtc','2026-12-31T12:00:00Z') -FixturePath $caseRoot -Published 1
            } finally {
                Remove-PSBreakpoint -Breakpoint $bp
                $f30Staged = $global:Ws3F30Staged
                Remove-Variable -Name Ws3F30Staged -Scope Global -ErrorAction SilentlyContinue
            }
            $mF30Path = Join-Path $backup 'versions/20261231T120000Z/manifest.json'
            $mF30 = Get-Content -LiteralPath $mF30Path -Raw | ConvertFrom-Json
            $survivingF30 = @(Get-ChildItem -LiteralPath (Join-Path $backup 'versions') -Directory -Force)
            Assert-Case 'F30 31d unchanged refresh publishes schema 4 refresh=true and prunes both 31d versions' (
                $mF30.schema -eq 4 -and $mF30.refresh -eq $true -and $rF30.refresh -eq $true -and
                $rF30.pruned -eq 2 -and $rF30.overdue -eq 0 -and $survivingF30.Count -eq 1 -and
                $rF30.manifestSha256 -ceq $f30Staged -and
                (Get-FileHash -LiteralPath $mF30Path).Hash.ToLowerInvariant() -ceq $f30Staged)
        } finally { Remove-PubRoot $caseRoot }

        # 5. F46 (a)-(e): Commit-point injection with versions before = 2
        foreach ($sub in 'a','b','c','d','e') {
            $caseRoot = New-PubRoot
            $bp = $null
            try {
                $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
                Write-Policy -MaxFiles 32
                $pin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()
                if ($sub -ceq 'd') {
                    [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-11-24T12:00:00Z') -FixturePath $caseRoot -Published 1)
                    Set-FixtureFile $note 'f46-v2'
                    [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-11-25T12:00:00Z') -FixturePath $caseRoot -Published 1)
                } else {
                    [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-11-25T12:00:00Z') -FixturePath $caseRoot -Published 1)
                    Set-FixtureFile $note 'f46-v2'
                    [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-25T12:00:00Z') -FixturePath $caseRoot -Published 1)
                }
                Set-FixtureFile $note "f46-change-$sub"
                $beforeCount = @(Get-ChildItem -LiteralPath (Join-Path $backup 'versions') -Directory -Force).Count
                $runsPath = Join-Path $backup 'runs.log'
                $beforeLines = @(Get-Content -LiteralPath $runsPath).Count
                $expExit = 0; $expStep = 'P2'; $expPub = 1; $expPruned = 1; $expDelta = 0
                switch ($sub) {
                    'a' {
                        $probe.faultStep = 'W9'; $probe.faultFields = @{ missingOrMismatch = 1 }
                        $expExit = 9; $expStep = 'W9'; $expPub = 0; $expPruned = 0; $expDelta = 0
                    }
                    'b' {
                        $p1Line = (Select-String -LiteralPath $backupScript -SimpleMatch '$result.step = ''P1''').LineNumber
                        $bp = Set-PSBreakpoint -Script $backupScript -Line ($p1Line + 1) -Action {
                            Set-Content -LiteralPath $claimsPath -Stream 'fixture' -Value 'f46b'
                        }
                        $expExit = 1; $expStep = 'P1'; $expPub = 1; $expPruned = 0; $expDelta = 1
                    }
                    'c' {
                        $probe.faultStep = 'P2'; $probe.faultFields = @{ missingOrMismatch = 1 }
                        $expExit = 9; $expStep = 'P2'; $expPub = 1; $expPruned = 0; $expDelta = 1
                    }
                    'd' {
                        $delLine = (Select-String -LiteralPath $backupScript -SimpleMatch 'Remove-Ws3OwnedTree $candidate.path').LineNumber
                        $global:Ws3F46Lock = $null
                        $bp = Set-PSBreakpoint -Script $backupScript -Line $delLine -Action {
                            if ($candidate.stamp -ceq '20261124T120000Z') {
                                $global:Ws3F46Lock = [IO.File]::Open((Join-Path $candidate.path 'manifest.json'), 'Open', 'Read', 'None')
                            }
                        }
                        $expExit = 1; $expStep = 'P2'; $expPub = 1; $expPruned = 1; $expDelta = 0
                    }
                }
                $rF46 = Invoke-Backup $expExit $expStep @('-Trigger','manual','-NowUtc','2026-12-31T12:00:00Z') -FixturePath $caseRoot -Published $expPub
                $afterCount = @(Get-ChildItem -LiteralPath (Join-Path $backup 'versions') -Directory -Force).Count
                $addedLines = @(Get-Content -LiteralPath $runsPath | Select-Object -Skip $beforeLines)
                $p3Row = $addedLines[-1] | ConvertFrom-Json
                $prunedLines = @($addedLines | Where-Object { $_ -clike 'pruned *' })
                Assert-Case "F46($sub) commit-point outcome and P3 delta accounting" (
                    $beforeCount -eq 2 -and ($afterCount - $beforeCount) -eq $expDelta -and
                    $expDelta -eq ($rF46.published - $rF46.pruned) -and $rF46.pruned -eq $expPruned -and
                    $p3Row.runId -ceq $rF46.runId -and $p3Row.published -eq $expPub -and $p3Row.pruned -eq $expPruned -and
                    $p3Row.approvalSha256 -ceq $pin -and $prunedLines.Count -eq $expPruned -and
                    (-not $expPub -or [IO.File]::Exists((Join-Path $backup 'versions/20261231T120000Z/manifest.json'))))
            } finally {
                $probe.faultStep = ''; $probe.faultFields = @{}
                if ($bp) { Remove-PSBreakpoint -Breakpoint $bp }
                if (Get-Variable -Name Ws3F46Lock -Scope Global -ErrorAction SilentlyContinue) {
                    if ($null -ne $global:Ws3F46Lock) { $global:Ws3F46Lock.Dispose() }
                    Remove-Variable -Name Ws3F46Lock -Scope Global -ErrorAction SilentlyContinue
                }
                Remove-PubRoot $caseRoot
            }
        }

        # 6. F52 & F54: Post-W10 P3 log loss, pre-commit missing-log attribution, and combined F50+F52 3-axis reconciliation
        $caseRoot = New-PubRoot
        try {
            $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
            Write-Policy -MaxFiles 32
            $pin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()
            $runsPath = Join-Path $backup 'runs.log'

            function Invoke-F52Child([string]$Trigger, [string]$Instant, [int]$Expected, [string]$Step) {
                $start = New-Object Diagnostics.ProcessStartInfo
                $start.FileName = Join-Path $PSHOME 'powershell.exe'
                $start.Arguments = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "{0}" -FixtureRoot "{1}" -FixtureApprovalSha256 {2} -Trigger {3} -NowUtc {4}' -f $pubDriver, $caseRoot, $pin, $Trigger, $Instant
                $start.UseShellExecute = $false
                $start.CreateNoWindow = $true
                $start.RedirectStandardOutput = $true
                $child = [Diagnostics.Process]::Start($start)
                try {
                    $expectedRunId = '{0}-{1}' -f $child.Id, $child.StartTime.ToUniversalTime().Ticks
                    $manualOutput = $child.StandardOutput.ReadToEnd()
                    $child.WaitForExit()
                    Assert-Case "F52 observed $Trigger $Step exit" ($child.ExitCode -eq $Expected)
                } finally { $child.Dispose() }
                $manualLines = @($manualOutput.TrimEnd([char]13, [char]10) -split '\r?\n')
                Assert-Case 'F52 child emits one JSON summary' ($manualLines.Count -eq 1)
                $summary = ConvertFrom-Json -InputObject $manualLines[0]
                Assert-Case "F52 observed $Trigger $Step identity" ($summary.runId -ceq $expectedRunId -and
                    $summary.trigger -ceq $Trigger -and $summary.exit -eq $Expected -and $summary.step -ceq $Step)
                Write-Host "F52 child=$expectedRunId trigger=$Trigger step=$Step stamp=$($summary.stamp) exit=$Expected published=$($summary.published)"
                return $summary
            }
            $prior = Invoke-F52Child scheduled '2026-12-01T12:00:00Z' 0 P2
            Set-FixtureFile $team '{"token":")"}'
            $heldLog = [IO.File]::Open($runsPath, 'Open', 'ReadWrite', 'None')
            try {
                $rPre = Invoke-F52Child scheduled '2026-12-02T12:00:00Z' 2 W4
            } finally { $heldLog.Dispose() }
            Set-FixtureFile $team '{"ok":true}'
            Set-FixtureFile $note 'f52-change-1'
            $rMan = Invoke-F52Child manual '2026-12-02T12:00:00Z' 0 P2
            Assert-Case 'F52 manual child publishes at the scheduled instant' (
                $rMan.published -eq 1 -and $rMan.stamp -ceq $rPre.stamp -and $rMan.version -ceq $rMan.stamp)
            $manualManifest = Get-Content -LiteralPath (Join-Path $backup "versions/$($rMan.version)/manifest.json") -Raw | ConvertFrom-Json
            Assert-Case 'F52 manual child manifest records the approval digest' ($manualManifest.approvalSha256 -ceq $pin)
            Assert-Case 'F52 scheduled and manual identities differ' ($rPre.runId -cne $rMan.runId)
            Assert-Case 'F52 scheduled pre-commit log flags' (
                $rPre.logWritten -eq 0 -and $rPre.logWriteFailed -eq 1 -and $rPre.logMissing -eq 1)
            $recPre = Get-Ws3Reconciliation $backup $rPre.runId 'scheduled'
            Assert-Case 'F52 bound scheduled reconciliation' (
                $rPre.published -eq 0 -and $null -eq $recPre.version -and $recPre.published -eq 0 -and $recPre.logMissing -eq 1 -and $recPre.ownership -ceq 'verified')
            $recUnbound = Get-Ws3Reconciliation $backup '' 'scheduled'
            Assert-Case 'F52 unbound scheduled reconciliation' (
                $recUnbound.published -ceq 'unknown' -and $recUnbound.ownership -ceq 'undetermined')

            # F52 post-W10 commit with P3 log loss -> (1,1) and 3-axis complete reconciliation
            Set-FixtureFile $note 'f52-change-2'
            $heldLog = [IO.File]::Open($runsPath, 'Open', 'ReadWrite', 'None')
            try {
                $rPost = Invoke-F52Child scheduled '2026-12-03T12:00:00Z' 1 P2
            } finally { $heldLog.Dispose() }
            Set-FixtureFile $note 'f52-later-manual'
            $later = Invoke-F52Child manual '2026-12-04T12:00:00Z' 0 P2
            Assert-Case 'F52 later manual owns distinct version and all four children differ' (
                $later.published -eq 1 -and $later.version -cgt $rPost.version -and
                @(@($rPre,$rMan,$rPost,$later).runId | Sort-Object -Unique).Count -eq 4)
            foreach ($trial in @($rPre,$rPost)) {
                $records = @($prior,$trial | ForEach-Object {
                    [pscustomobject]@{ label='ReviewSampleOnly'; runId=$_.runId; trigger=$_.trigger }
                })
                $match = @($records | Where-Object { $_.runId -ceq $trial.runId -and $_.trigger -ceq $trial.trigger })
                Assert-Case 'F52 same-trigger reused synthetic label selects only observed trial child' (
                    $prior.published -eq 1 -and $prior.trigger -ceq $trial.trigger -and $prior.runId -cne $trial.runId -and
                    $match.Count -eq 1 -and $match[0].runId -ceq $trial.runId)
                $withheld = Get-Ws3Reconciliation $backup '' $trial.trigger
                Assert-Case 'F52 withheld identity leaves both axes unevaluated and claims no version' (
                    $withheld.published -ceq 'unknown' -and $withheld.ownership -ceq 'undetermined' -and
                    $null -eq $withheld.version -and $withheld.logMissing -eq 1 -and
                    -not $withheld.ContainsKey('snapshotValid') -and -not $withheld.ContainsKey('restoreComplete'))
            }
            $recPost = Get-Ws3Reconciliation $backup $rPost.runId 'scheduled'
            $recPostUnbound = Get-Ws3Reconciliation $backup '' ''
            Assert-Case 'F52 post-W10 P3 log loss reconciles published=1 snapshotValid=1 restoreComplete=1' (
                $rPost.logWritten -eq 0 -and $rPost.logWriteFailed -eq 1 -and $rPost.logMissing -eq 1 -and
                $rPost.published -eq 1 -and $recPost.version -ceq $rPost.version -and $rPost.approvalSha256 -ceq $pin -and $recPost.published -eq 1 -and $recPost.logMissing -eq 1 -and
                $recPost.ownership -ceq 'verified' -and $recPost.snapshotValid -eq 1 -and $recPost.restoreComplete -eq 1 -and
                $recPostUnbound.published -ceq 'unknown' -and $null -eq $recPostUnbound.version)
            Set-FixtureFile $note 'f52-contention'
            $contention = @{}
            $lockHeld = Select-String -LiteralPath $pubDriver -SimpleMatch '$result.step = ''W2'''
            $hook = Set-PSBreakpoint -Script $pubDriver -Line $lockHeld.LineNumber -Action {
                $contention.loser = Invoke-F52Child manual '2026-12-05T12:00:00Z' 4 W1
            }
            try {
                $winner = Invoke-Backup 0 P2 @('-Trigger','scheduled','-NowUtc','2026-12-05T12:00:00Z') -FixturePath $caseRoot -Published 1
            } finally { Remove-PSBreakpoint -Breakpoint $hook }
            $loser = $contention.loser
            $rec = Get-Ws3Reconciliation $backup $loser.runId 'manual'
            Assert-Case 'F51/F52 same-second W1 loser claims no winner artifacts' (
                $loser.exit -eq 4 -and $loser.published -eq 0 -and $loser.stamp -ceq $winner.stamp -and
                $loser.runId -cne $winner.runId -and $loser.logWritten -eq 0 -and
                $null -eq $rec.version -and $rec.logMissing -eq 1 -and $rec.published -eq 0)
        } finally { Remove-PubRoot $caseRoot }

        # F54: Combined F50 + F52 (first-backup required MEMORY.md skip + W10 commit + P3 log loss)
        $caseRoot = New-PubRoot
        try {
            $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
            Write-Policy -MaxFiles 32
            $pin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()
            $standing0 = "workspaces/$($ids[0])/MEMORY.md"
            $compareLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$comparison = Read-Source $Path').LineNumber
            $global:Ws3F54 = @{ target = $standing0; full = (Join-Path $source $standing0); n = 0 }
            $bp = Set-PSBreakpoint -Script $backupScript -Line $compareLine -Action {
                $st = $global:Ws3F54
                if ($Path -ceq $st.target) {
                    $st.n++
                    [IO.File]::WriteAllText($st.full, "mut-$($st.n)")
                }
            }
            $heldLog = [IO.File]::Open((Join-Path $backup 'runs.log'), 'OpenOrCreate', 'ReadWrite', 'None')
            try {
                $rF54 = Invoke-Backup 1 P2 @('-Trigger','scheduled','-NowUtc','2026-12-01T12:00:00Z') -FixturePath $caseRoot -Published 1
            } finally {
                $heldLog.Dispose()
                Remove-PSBreakpoint -Breakpoint $bp
                Remove-Variable -Name Ws3F54 -Scope Global -ErrorAction SilentlyContinue
            }
            $rec54 = Get-Ws3Reconciliation $backup $rF54.runId 'scheduled'
            $rec54Unbound = Get-Ws3Reconciliation $backup '' 'scheduled'
            Assert-Case 'F54 combined F50+F52 reconciles published=1 logMissing=1 snapshotValid=1 restoreComplete=0' (
                $rF54.logWritten -eq 0 -and $rF54.logWriteFailed -eq 1 -and $rF54.logMissing -eq 1 -and
                $rF54.unrestorableRequiredCount -eq 1 -and $rF54.unrestorableRequired[0] -ceq $standing0 -and
                $rF54.approvalSha256 -ceq $pin -and $rec54.published -eq 1 -and $rec54.logMissing -eq 1 -and
                $rec54.ownership -ceq 'verified' -and $rec54.snapshotValid -eq 1 -and $rec54.restoreComplete -eq 0 -and
                $rec54.unrestorableRequired[0] -ceq $standing0 -and $rec54Unbound.published -ceq 'unknown')
        } finally { Remove-PubRoot $caseRoot }

        # Exercise the real snapshot writer and scratch restore for both same-path populations.
        & {
            $backupScript = Join-Path $PSScriptRoot '../Backup-BotMemory.ps1'
            $restoreScript = Join-Path $PSScriptRoot '../Restore-Drill.ps1'
            $newNote = "$workspace/memory/new.md"
            $oldNote = "$workspace/memory/old.md"
            foreach ($exact in 0,1) {
                $fixture = New-PubRoot
                $hooks = @()
                try {
                    $source = Join-Path $fixture 'source'
                    $backup = Join-Path $fixture 'backup'
                    $approval = Join-Path $fixture 'approvals.json'
                    Write-Policy -MaxFiles 32
                    $pin = (Get-FileHash $approval).Hash
                    [IO.File]::Move((Join-Path $source $note), (Join-Path $source $oldNote))
                    if ($exact) { Set-FixtureFile $newNote 'verified prior new' }
                    $seed = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-11-25T12:00:00Z') -Published 1
                    $prior = Join-Path $backup "versions/$($seed.version)"
                    $before = Get-BackupSnapshot $prior
                    [IO.File]::Delete((Join-Path $source $oldNote))
                    Set-FixtureFile $newNote 'initial new'
                    $global:Ws3NoteCheck = @{ path = $newNote; full = (Join-Path $source $newNote); writes = 0; restored = @(); body = '' }
                    $line = (Select-String -LiteralPath $backupScript -SimpleMatch '$comparison = Read-Source $Path').LineNumber
                    $hooks += Set-PSBreakpoint -Script $backupScript -Line $line -Action {
                        $st = $global:Ws3NoteCheck
                        if ($Path -ceq $st.path) {
                            $st.writes++
                            [IO.File]::WriteAllText($st.full, "new revision $($st.writes)")
                        }
                    }
                    $expected = if ($exact) { 9 } else { 6 }
                    $r = Invoke-Backup $expected P2 @('-Trigger','manual','-NowUtc','2026-12-31T12:00:00Z') -Published 1
                    $version = Join-Path $backup "versions/$($r.version)"
                    $m = Get-Content (Join-Path $version 'manifest.json') -Raw | ConvertFrom-Json
                    $missing = if ($exact) { '' } else { $newNote }
                    Assert-Case "F54 exact=$exact changing new.md and retained history" (
                        $global:Ws3NoteCheck.writes -eq 3 -and $m.skipped.Count -eq 1 -and $m.skipped[0].path -ceq $newNote -and
                        $m.skipped[0].attempts -eq 3 -and $m.skipped[0].reason -ceq 'changing-after-3-attempts' -and
                        ($m.fallbackNotePaths -join '|') -ceq $newNote -and ($m.unrestorableRequired -join '|') -ceq $missing -and
                        $r.pruneBlockedLastCopy -eq $exact -and $r.overdue -eq 1 -and $r.pruned -eq 0 -and
                        (Get-BackupSnapshot $prior) -ceq $before)
                    $line = (Select-String -LiteralPath $restoreScript -SimpleMatch '$verified = Read-VerifiedTree $data').LineNumber
                    $hooks += Set-PSBreakpoint -Script $restoreScript -Line $line -Action {
                        $st = $global:Ws3NoteCheck
                        $st.restored = @(Get-ChildItem $data -Recurse -File | Where-Object DirectoryName -like '*\memory' | ForEach-Object Name)
                        if (Test-Path (Join-Path $data $st.path)) { $st.body = [IO.File]::ReadAllText((Join-Path $data $st.path)) }
                    }
                    foreach ($composite in 0,1) {
                        $opts = @{}
                        if ($composite) { $opts.FallbackVersions = @($prior) }
                        $claims = [IO.File]::ReadAllLines((Join-Path $backup 'claims.log')).Count
                        $d = & $restoreScript -FixtureRoot $fixture -FixtureApprovalSha256 $pin -Version $version @opts | ConvertFrom-Json
                        $code = $LASTEXITCODE
                        $ok = $exact -and $composite
                        $expectedExit = if ($ok) { 0 } else { 9 }
                        Assert-Case "F54 exact=$exact composite=$composite scratch contents and exit" (
                            $code -eq $expectedExit -and $d.exit -eq $code -and $d.missingRequired -eq [int](-not $ok) -and
                            $d.fallbackSupplied -eq [int]$ok -and
                            [IO.File]::ReadAllLines((Join-Path $backup 'claims.log')).Count -eq ($claims + 2 * [int]$ok) -and
                            @(Get-ChildItem (Join-Path $backup 'restore-tests') -Force).Count -eq 0 -and
                            $(if ($ok) { ($global:Ws3NoteCheck.restored -join '|') -ceq 'new.md' -and $global:Ws3NoteCheck.body -ceq 'verified prior new' }
                              else { $d.files -eq 0 -and $global:Ws3NoteCheck.restored.Count -eq 0 }))
                    }
                } finally {
                    foreach ($hook in $hooks) { Remove-PSBreakpoint -Breakpoint $hook }
                    Remove-Variable Ws3NoteCheck -Scope Global -ErrorAction SilentlyContinue
                    Remove-PubRoot $fixture
                }
            }
        }

        foreach ($publish in 0,1) {
            foreach ($scenario in 'valid','cached','fresh','corrupt') {
                $caseRoot = New-PubRoot
                try {
                    $fixture = $caseRoot
                    $source = Join-Path $fixture 'source'
                    $backup = Join-Path $fixture 'backup'
                    $approval = Join-Path $fixture 'approvals.json'
                    Write-Policy -MaxFiles 32
                    foreach ($day in '2026-11-25','2026-12-10','2026-12-11') {
                        Set-FixtureFile $note $day
                        [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc',($day + 'T12:00:00Z')) -Published 1)
                    }
                    $heldStamp = '20261211T120000Z'
                    $oldStamp = '20261125T120000Z'
                    $policy = Get-Content $approval -Raw | ConvertFrom-Json
                    $policy.revocations.blockedVersions = @($heldStamp)
                    if ($scenario -ceq 'cached') { $policy.limits.maxManifestBytes = 8192 }
                    [IO.File]::WriteAllText($approval, (ConvertTo-Json $policy -Depth 8), $utf8)
                    $heldDir = Join-Path $backup "versions/$heldStamp"
                    $oldDir = Join-Path $backup "versions/$oldStamp"
                    $invalid = Join-Path $backup 'versions/20261210T180000Z'
                    Copy-Item (Join-Path $backup 'versions/20261210T120000Z') $invalid -Recurse
                    $pin = (Get-FileHash $approval).Hash.ToLowerInvariant()
                    if ($scenario -ceq 'valid') {
                        $recentManifest = Join-Path $invalid 'manifest.json'
                        $body = [IO.File]::ReadAllText($recentManifest).Replace('20261210T120000Z','20261210T180000Z')
                        Assert-Case 'recent version stamp' (($body | ConvertFrom-Json).createdUtc -ceq '20261210T180000Z')
                        $probe.recentReceipt = $null
                        [IO.File]::WriteAllText($recentManifest, $body.PadRight($policy.limits.maxManifestBytes + 1), $utf8)
                    } else { $probe.historyFaults['20261210T180000Z'] = @{ admissionFailures = 1 } }
                    if ($scenario -ne 'valid') {
                        if ($scenario -eq 'cached') {
                            $mp = Join-Path $oldDir 'manifest.json'
                            [IO.File]::WriteAllText($mp, ([IO.File]::ReadAllText($mp).PadRight($policy.limits.maxManifestBytes + 1)), $utf8)
                        } elseif ($scenario -eq 'corrupt') {
                            [IO.File]::WriteAllText((Join-Path $oldDir 'manifest.json'), '{}', $utf8)
                        } else {
                            $probe.historyFaults[$oldStamp] = @{ capExceeded = 1 }
                            $probe.freshOnly = $true
                        }
                    }
                    if ($scenario -eq 'fresh') {
                        # Keep the recent copy invalid even while the injected old-version fault is restricted to P2.
                        [IO.File]::WriteAllText((Join-Path $invalid 'manifest.json'), '{}', $utf8)
                    }
                    $hs = Get-BackupSnapshot $heldDir
                    $os = Get-BackupSnapshot $oldDir
                    $ix = Get-BackupSnapshot $invalid
                    $keptDir = Join-Path $backup 'versions/20261210T120000Z'
                    $ks = Get-BackupSnapshot $keptDir
                    Set-FixtureFile $note $(if ($publish) { 'new note' } else { '2026-12-10' })
                    $probe.calls.Clear()
                    $capacityFault = [int]($scenario -in 'cached','fresh')
                    $invalidCheck = if ($scenario -eq 'corrupt') { 'missingOrMismatch' } else { 'capExceeded' }
                    $fault = [int]($scenario -ne 'valid')
                    $r = Invoke-Backup (9 * $fault) P2 @('-Trigger','manual','-NowUtc','2026-12-31T12:00:00Z') -Published $publish
                    $row = Get-Content (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
                    if ($scenario -ceq 'valid') {
                        $recent = $probe.recentReceipt
                        $other = @('admissionFailures','approvalInputInvalid','missingRequired','missingOrMismatch','unlisted','excludedPaths','offAllowlist','altStreams','reparse','contentHits','contentErrors','versionHeld') | Where-Object { $recent[$_] -ne 0 }
                        Assert-Case "recent capacity-only W5 published=$publish" ($recent.exit -eq 9 -and $recent.capExceeded -eq 1 -and -not $other -and $r.exit -eq 0)
                    }
                    Assert-Case "F49c $scenario published=$publish exact hold and child accounting" (
                        $r.heldVersions -eq 1 -and $r.heldOverdue -eq 0 -and $r.admissionFailures -eq 0 -and
                        $r.pruned -eq (1-$fault) -and $r.overdue -eq $fault -and $r.capExceeded -eq $capacityFault -and
                        $row.capExceeded -eq $capacityFault -and $row.published -eq $publish -and $row.exit -eq $r.exit -and
                        $row.pruned -eq $r.pruned -and $row.overdue -eq $r.overdue -and
                        $row.approvalSha256 -ceq $pin -and $r.approvalSha256 -ceq $pin -and
                        $row.runId -ceq $r.runId -and $row.approvalInputInvalid -eq 0 -and
                        $row.admissionFailures -eq 0 -and $r.approvalInputInvalid -eq 0 -and
                        @($probe.calls -like "W5|True|*$oldStamp*").Count -eq 1 -and
                        @($probe.calls -like 'W5|True|*20261210T180000Z*').Count -eq 1 -and
                        (Get-BackupSnapshot $heldDir) -ceq $hs -and (Get-BackupSnapshot $invalid) -ceq $ix -and
                        (Get-BackupSnapshot $keptDir) -ceq $ks -and
                        (Get-BackupSnapshot $oldDir) -ceq $(if ($fault) { $os } else { 'absent' }) -and
                        (-not $fault -or ($r.pruneInvalidCheck -ceq $invalidCheck -and $row.pruneInvalidCheck -ceq $invalidCheck -and $r.pruneInvalidStamp -ceq $oldStamp -and $row.pruneInvalidStamp -ceq $oldStamp)) -and
                        @($probe.calls -like "P2|True|*$oldStamp*").Count -eq [int]($scenario -in 'valid','fresh'))
                } finally {
                    $probe.historyFaults.Clear()
                    $probe.freshOnly = $false
                    Remove-PubRoot $caseRoot
                }
            }
        }

        foreach ($publish in 0,1) {
            foreach ($failure in 'delete','append','append-and-P3') {
                $caseRoot = New-PubRoot
                $breakpoints = @()
                $global:Ws3RetentionLock = $null
                try {
                    $fixture = $caseRoot
                    $source = Join-Path $fixture 'source'
                    $backup = Join-Path $fixture 'backup'
                    $approval = Join-Path $fixture 'approvals.json'
                    Write-Policy -MaxFiles 32
                    $days = @('2026-11-25','2026-11-26','2026-12-10')
                    if ($failure -cne 'delete') { $days = @('2026-11-24') + $days }
                    $expired = $days.Count - 1
                    $pin = (Get-FileHash $approval).Hash.ToLowerInvariant()
                    foreach ($day in $days) {
                        Set-FixtureFile $note $day
                        [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc',($day + 'T12:00:00Z')) -Published 1)
                    }
                    $versions = Join-Path $backup 'versions'
                    $runs = Join-Path $backup 'runs.log'
                    $before = [IO.File]::ReadAllLines($runs).Count
                    $last = Join-Path $versions '20261124T120000Z'
                    $second = Join-Path $versions '20261125T120000Z'
                    $lastSnapshot = Get-BackupSnapshot $last
                    if ($publish) { Set-FixtureFile $note 'new note' }
                    if ($failure -ceq 'delete') {
                        $line = (Select-String -LiteralPath $backupScript -SimpleMatch 'Remove-Ws3OwnedTree $candidate.path').LineNumber
                        $breakpoints += Set-PSBreakpoint -Script $backupScript -Line $line -Action {
                            if ($candidate.stamp -ceq '20261125T120000Z') {
                                $global:Ws3RetentionLock = [IO.File]::Open((Join-Path $candidate.path 'manifest.json'),'Open','Read','None')
                            }
                        }
                    } else {
                        $line = (Select-String -LiteralPath $backupScript -SimpleMatch 'Write-Ws3Line $runsPath "pruned').LineNumber
                        $breakpoints += Set-PSBreakpoint -Script $backupScript -Line $line -Action {
                            if ($candidate.stamp -ceq '20261125T120000Z') {
                                $global:Ws3RetentionLock = [IO.File]::Open($runsPath,'Open','Read','None')
                            }
                        }
                        if ($failure -ceq 'append') {
                            $line = (Select-String -LiteralPath $backupScript -SimpleMatch '$record = [ordered]@{ utc').LineNumber
                            $breakpoints += Set-PSBreakpoint -Script $backupScript -Line $line -Action {
                                if ($global:Ws3RetentionLock) { $global:Ws3RetentionLock.Dispose() }
                            }
                        }
                    }
                    $r = Invoke-Backup 1 P2 @('-Trigger','manual','-NowUtc','2026-12-31T12:00:00Z') -Published $publish
                    if ($global:Ws3RetentionLock) { $global:Ws3RetentionLock.Dispose() }
                    $delta = @([IO.File]::ReadAllLines($runs) | Select-Object -Skip $before)
                    $pruned = if ($failure -ceq 'delete') { 1 } else { 2 }
                    $lost = [int]($failure -ceq 'append-and-P3')
                    Assert-Case "F53(c) candidate 2 $failure published=$publish disk stdout and attributed lines" (
                        $r.pruned -eq $pruned -and $r.overdue -eq ($expired-$pruned) -and $r.approvalSha256 -ceq $pin -and
                        $r.logWritten -eq (1-$lost) -and $r.logWriteFailed -eq $lost -and $r.logMissing -eq $lost -and
                        -not [IO.Directory]::Exists((Join-Path $versions '20261126T120000Z')) -and
                        [IO.Directory]::Exists($second) -eq ($pruned -eq 1) -and
                        (Get-BackupSnapshot $last) -ceq $lastSnapshot -and $delta.Count -eq (2-$lost) -and
                        $delta[0] -ceq "pruned 20261126T120000Z $($r.runId) manual")
                    if (-not $lost) {
                        $row = $delta[1] | ConvertFrom-Json
                        Assert-Case "F53(c) candidate 2 $failure published=$publish P3" (
                            $row.runId -ceq $r.runId -and $row.exit -eq 1 -and $row.published -eq $publish -and
                            $row.pruned -eq $pruned -and $row.overdue -eq ($expired-$pruned) -and $row.approvalSha256 -ceq $pin)
                    }
                } finally {
                    if ($global:Ws3RetentionLock) { $global:Ws3RetentionLock.Dispose() }
                    Remove-Variable -Scope Global -Name Ws3RetentionLock
                    foreach ($bp in $breakpoints) { Remove-PSBreakpoint -Breakpoint $bp }
                    Remove-PubRoot $caseRoot
                }
            }
        }

        foreach ($scenario in 'last-copy','held-copy','missing','missing-log','keep-fault','all-fault') {
            foreach ($publish in 0,1) {
                $caseRoot = New-PubRoot
                $bp = $null
                $logLock = $null
                try {
                    $fixture = $caseRoot
                    $source = Join-Path $fixture 'source'
                    $backup = Join-Path $fixture 'backup'
                    $approval = Join-Path $fixture 'approvals.json'
                    Write-Policy -MaxFiles 32
                    $hasOld = $scenario -in 'last-copy','held-copy','all-fault'
                    if ($hasOld) {
                        [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-11-25T12:00:00Z') -Published 1)
                    }
                    $standing = "$workspace/MEMORY.md"
                    $global:Ws3RetentionChange = @{ path = $standing; full = (Join-Path $source $standing); serial = 0 }
                    $line = (Select-String -LiteralPath $backupScript -SimpleMatch '$comparison = Read-Source $Path').LineNumber
                    $bp = Set-PSBreakpoint -Script $backupScript -Line $line -Action {
                        $state = $global:Ws3RetentionChange
                        if ($Path -ceq $state.path) {
                            $state.serial++
                            [IO.File]::WriteAllText($state.full, "revision-$($state.serial)")
                        }
                    }
                    if ($scenario -ceq 'held-copy') {
                        $policy = Get-Content $approval -Raw | ConvertFrom-Json
                        $policy.revocations.blockedVersions = @('20261125T120000Z')
                        [IO.File]::WriteAllText($approval, (ConvertTo-Json $policy -Depth 8), $utf8)
                    }
                     $seedExit = if ($scenario -ceq 'held-copy') { 9 } else { 6 }
                    [void](Invoke-Backup $seedExit P2 @('-Trigger','manual','-NowUtc','2026-12-10T12:00:00Z') -Published 1)
                    $old = Join-Path $backup 'versions/20261125T120000Z'
                    $recent = Join-Path $backup 'versions/20261210T120000Z'
                    $oldSnapshot = Get-BackupSnapshot $old
                    $recentSnapshot = Get-BackupSnapshot $recent
                    if ($scenario -in 'keep-fault','all-fault') {
                        $probe.faultStep = 'P2'
                        $probe.faultFields = @{ capExceeded = 1 }
                        $probe.requireExpired = $scenario -ceq 'all-fault'
                    }
                    if ($scenario -ceq 'missing-log') {
                        $logLock = [IO.File]::Open((Join-Path $backup 'runs.log'), 'Open', 'ReadWrite', 'None')
                    }
                    if ($publish) { Set-FixtureFile $note 'new note' }
                    $expected = switch ($scenario) { 'missing' { 6 } 'missing-log' { 1 } default { 9 } }
                    $probe.calls.Clear()
                    $r = Invoke-Backup $expected P2 @('-Trigger','manual','-NowUtc','2026-12-31T12:00:00Z') -Published $publish
                    $blocked = [int]($scenario -ceq 'last-copy')
                    $held = [int]($scenario -ceq 'held-copy')
                    $overdue = [int]($hasOld -and -not $held)
                    $cap = [int]($scenario -in 'keep-fault','all-fault')
                    $pin = (Get-FileHash $approval).Hash.ToLowerInvariant()
                    Assert-Case "P2 $scenario published=$publish guards and retained bytes" (
                        $r.pruned -eq 0 -and $r.overdue -eq $overdue -and $r.heldVersions -eq $held -and
                        $r.heldOverdue -eq $held -and $r.pruneBlockedLastCopy -eq $blocked -and
                        $r.capExceeded -eq $cap -and $r.admissionFailures -eq 0 -and $r.approvalSha256 -ceq $pin -and
                        (Get-BackupSnapshot $old) -ceq $oldSnapshot -and (Get-BackupSnapshot $recent) -ceq $recentSnapshot)
                    if ($held) {
                        Assert-Case "F49b excluded held fallback published=$publish" (
                            ($r.unrestorableRequired -join '|') -ceq $standing -and
                            @($probe.calls -like 'W9|*20261125T120000Z*').Count -eq 0)
                    }
                    if ($blocked) {
                        $restored = & (Join-Path $PSScriptRoot '../Restore-Drill.ps1') -FixtureRoot $caseRoot -FixtureApprovalSha256 $pin -Version $old -ValidateOnly | ConvertFrom-Json
                        Assert-Case "F49a expired copy restore eligibility published=$publish" ($LASTEXITCODE -eq 0 -and $restored.exit -eq 0)
                    }
                    if ($logLock) {
                        Assert-Case "F54 stdout after P3 loss published=$publish" (
                            $r.logMissing -eq 1 -and $r.logWritten -eq 0 -and $r.logWriteFailed -eq 1 -and
                            ($r.unrestorableRequired -join '|') -ceq $standing)
                    } else {
                        $row = Get-Content (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
                        Assert-Case "P3 $scenario published=$publish" (
                            $row.exit -eq $expected -and $row.published -eq $publish -and $row.pruned -eq 0 -and
                            $row.approvalSha256 -ceq $pin -and $row.overdue -eq $overdue -and
                            $row.pruneBlockedLastCopy -eq $blocked -and $row.capExceeded -eq $cap)
                    }
                } finally {
                    if ($bp) { Remove-PSBreakpoint -Breakpoint $bp }
                    if ($logLock) { $logLock.Dispose() }
                    Remove-Variable -Scope Global -Name Ws3RetentionChange -ErrorAction SilentlyContinue
                    $probe.faultFields = @{}
                    $probe.faultStep = ''
                    $probe.requireExpired = $false
                    Remove-PubRoot $caseRoot
                }
            }
        }

        Test-F55Publication

        # 8. F53(b,c) Publication Gates: Exact-limit Test-Owned, W7/W8/W9 local capacity (8,0) vs mismatch (9,0), grow-during-read, W9 all 12 child fault flags & real composite cap with zero second calls
        $caseRoot = New-PubRoot
        try {
            $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
            foreach ($id in $ids) { Set-FixtureFile "workspaces/$id/memory/log/day.md" 'log' }
            $exactFiles = @(Get-ChildItem -LiteralPath $source -File -Recurse).Count
            $exactBytes = (Get-ChildItem -LiteralPath $source -File -Recurse | Measure-Object -Property Length -Sum).Sum
            Write-Policy -MaxFiles $exactFiles
            $pol = Get-Content -LiteralPath $approval -Raw | ConvertFrom-Json
            $pol.limits.maxTotalBytes = [int]$exactBytes
            $pol.limits.maxMarkdownFileBytes = 64
            $pol.limits.maxTeamMemoryBytes = 64
            [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $pol -Depth 5), $utf8)
            $rCal = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z') -FixturePath $caseRoot -Published 1
            $exactManLen = (Get-Item -LiteralPath (Join-Path $backup "versions/$($rCal.version)/manifest.json")).Length
            Set-FixtureFile $note 'note-v2'
            $pol.limits.maxManifestBytes = [int]$exactManLen
            [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $pol -Depth 5), $utf8)
            $rExact = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:01:00Z') -FixturePath $caseRoot -Published 1
            Assert-Case 'F53(c) exact-limit pending tree (maxFiles + 31 dirs + wrappers, exact maxTotalBytes & maxManifestBytes) passes Test-Owned and publishes' (
                $rExact.candidateDirs -eq 31 -and $rExact.candidateFiles -eq $exactFiles -and $rExact.capExceeded -eq 0)

            # W7 pre-write maxManifestBytes + 1 -> (8,0), capExceeded=1, 0 manifest written, owned cleanup
            Set-FixtureFile $note 'note-v3'
            $pol.limits.maxTotalBytes = [int]($exactBytes + 1)
            $pol.limits.maxManifestBytes = [int]($exactManLen - 1)
            [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $pol -Depth 5), $utf8)
            $pin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()
            $verSnap = Get-BackupSnapshot (Join-Path $backup 'versions')
            $rW7Pre = Invoke-Backup 8 W7 @('-Trigger','manual','-NowUtc','2026-12-01T12:02:00Z') -FixturePath $caseRoot -Published 0
            $p3W7Pre = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
            Assert-Case 'F53(c) W7 pre-write maxManifestBytes+1 fails (8,0) capExceeded=1 with owned cleanup' (
                $rW7Pre.capExceeded -eq 1 -and $p3W7Pre.exit -eq 8 -and $p3W7Pre.capExceeded -eq 1 -and
                $p3W7Pre.approvalSha256 -ceq $pin -and (Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $verSnap -and
                (Assert-CleanPendingAndBalancedClaims $backup))

            # Restore ample manifest cap for W7/W8/W9 grow-during-read, capacity vs mismatch, and over-cap Test-Owned cleanup
            $pol.limits.maxManifestBytes = 8192
            $pol.limits.maxTotalBytes = [int]($exactBytes + 1)
            [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $pol -Depth 5), $utf8)
            $pin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()

            $w7Line = (Select-String -LiteralPath $backupScript -SimpleMatch '$result.step = ''W7''').LineNumber
            $w8Line = (Select-String -LiteralPath $backupScript -SimpleMatch '$result.step = ''W8''').LineNumber
            $pubSetLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$reconcile = Test-PublishSet').LineNumber
            $w9PreLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$preCommitManifest = $null').LineNumber
            $chunkLine = (Select-String -LiteralPath (Join-Path $pubBin 'WS3-Gates.ps1') -SimpleMatch '$chunk = [byte[]]::new(64KB)').LineNumber

            $afterReadLine = (Select-String -LiteralPath (Join-Path $pubBin 'WS3-Gates.ps1') -SimpleMatch 'if ($read -eq 0) { return @{ ok = $true').LineNumber
            # W7 (captured + skips) > maxFiles -> (8,0) capExceeded=1
            $bp = Set-PSBreakpoint -Script $backupScript -Line ($w7Line + 1) -Action {
                $skips.Add([ordered]@{ path = 'team-memory.json'; reason = 'vanished'; attempts = 1; observedChange = $false; presentAtEnd = $false })
            }
            try {
                Set-FixtureFile $note 'note-w7c'
                $rW7Count = Invoke-Backup 8 W7 @('-Trigger','manual','-NowUtc','2026-12-01T12:03:00Z') -FixturePath $caseRoot -Published 0
                Assert-Case 'F53(c) W7 files+skipped > maxFiles fails (8,0) capExceeded=1' (
                    $rW7Count.capExceeded -eq 1 -and (Assert-CleanPendingAndBalancedClaims $backup))
            } finally { Remove-PSBreakpoint -Breakpoint $bp }

            $afterRead = {
                $s = $global:Ws3ReadProbe
                if (-not $s.path -or $Stream.Name -ine $s.path) { return }
                if ($s.reads -eq 0) {
                    $s.first = $read
                    $s.offset = $Stream.Position
                    $s.before = $Stream.Length
                    $s.cap = $MaxBytes
                    if ($s.synthetic) {
                        try {
                            $writer = [IO.File]::Open($s.path, 'Open', 'Write', 'ReadWrite')
                            $writer.Dispose()
                        } catch {
                            $s.denied = ($_.Exception.GetBaseException().HResult -band 65535) -eq 32
                        }
                        # Keep the validated handle open. Only the next Read consumes the synthetic tail.
                        $s.tail = [IO.MemoryStream]::new([byte[]]::new($MaxBytes + 1 - $s.before))
                        Add-Member -InputObject $Stream -MemberType ScriptMethod -Name Read -Force -Value {
                            param($bytes, $index, $length)
                            $global:Ws3ReadProbe.tail.Read($bytes, $index, $length)
                        }
                        $s.after = $s.before + $s.tail.Length
                    } else {
                        $writer = [IO.File]::Open($s.path, 'Open', 'Write', 'ReadWrite')
                        try {
                            $writer.Position = $writer.Length
                            $pad = [byte[]]::new($MaxBytes + 1 - $writer.Length)
                            $writer.Write($pad, 0, $pad.Length)
                            $writer.Flush($true)
                            $s.after = $writer.Length
                        } finally { $writer.Dispose() }
                    }
                } elseif ($s.reads -eq 1) {
                    $s.next = $read
                    $s.buffered = $buffer.Length
                }
                $s.reads++
            }
            $gateFile = Join-Path $pubBin 'WS3-Gates.ps1'
            foreach ($site in 'source-dry','source','C4','W7','W8','W9') {
                Set-FixtureFile $note 'probe18'
                $pol.limits.maxTotalBytes = 4096
                [IO.File]::WriteAllText($approval, (ConvertTo-Json $pol -Depth 5), $utf8)
                $pin = (Get-FileHash $approval).Hash.ToLowerInvariant()
                $s = @{ reads=0; synthetic=($site -eq 'C4'); denied=$false }
                $global:Ws3ReadProbe = $s
                $anchor = switch -Wildcard ($site) {
                    'source*' { '$read = Read-Ws3BoundedStream $stream $MaxBytes' }
                    'C4' { '$staged = Read-Ws3BoundedStream' }
                    'W7' { '$writtenManifest = Read-Ws3BoundedStream' }
                    'W8' { '$stagedRead = Read-Ws3BoundedStream' }
                    'W9' { '$preCommitManifest = Read-Ws3BoundedStream' }
                }
                $countHook = $null
                if ($site -eq 'W7') {
                    $pol.limits.maxFiles = $exactFiles + 1
                    [IO.File]::WriteAllText($approval, (ConvertTo-Json $pol -Depth 5), $utf8)
                    $pin = (Get-FileHash $approval).Hash.ToLowerInvariant()
                    $countHook = Set-PSBreakpoint -Script $backupScript -Line ($w7Line + 1) -Action {
                        $skips.Add([ordered]@{path="$workspace/memory/vanished.md"; reason='vanished'; attempts=1; observedChange=$false; presentAtEnd=$false})
                        $s.files = $captured.Count
                        $s.skipped = $skips.Count
                    }
                }
                $arm = Set-PSBreakpoint -Script $backupScript -Line (Select-String -LiteralPath $backupScript -SimpleMatch $anchor).LineNumber -Action {
                    if ($site -in 'W7','W9') { $s.path = $manifestStream.Name }
                    elseif ($site -eq 'W8') {
                        if ($stagedStream.Name -ieq [IO.Path]::GetFullPath((Join-Path $payload $note))) { $s.path = $stagedStream.Name }
                    } elseif ($site -eq 'C4' -or $RelativePath -ceq $note) { $s.path = $stream.Name }
                }
                $observe = Set-PSBreakpoint -Script $gateFile -Line $afterReadLine -Action $afterRead
                $step = switch ($site) { 'source-dry' {'R4'} 'source' {'W4'} 'C4' {'W4'} default {$site} }
                $dryMode = $site -eq 'source-dry'
                $opts = if ($dryMode) { '-DryRun' } else { '-Trigger','manual','-NowUtc','2026-12-01T12:04:30Z' }
                $beforeTree = Get-BackupSnapshot $backup
                try {
                    $row = Invoke-Backup 8 $step $opts -FixturePath $caseRoot
                } finally {
                    if ($countHook) { Remove-PSBreakpoint $countHook; $pol.limits.maxFiles = $exactFiles }
                    Remove-PSBreakpoint $arm,$observe
                    if ($s.tail) { $s.tail.Dispose() }
                    Remove-Variable Ws3ReadProbe -Scope Global
                    Set-FixtureFile $note 'probe18'
                }
                $clean = if ($dryMode) {
                    $row.captureWrites -eq 0 -and $row.logWritten -eq 0 -and (Get-BackupSnapshot $backup) -ceq $beforeTree
                } else {
                    $record = Get-Content (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
                    $record.runId -ceq $row.runId -and $record.step -ceq $step -and $record.exit -eq 8 -and
                        $record.published -eq 0 -and $record.capExceeded -eq 1 -and $record.approvalSha256 -ceq $pin -and
                        (Assert-CleanPendingAndBalancedClaims $backup)
                }
                if ($site -eq 'W7') {
                    Assert-Case "F53(c) W7 advanced to bounded manifest read with files=$($s.files) skipped=$($s.skipped) maxFiles=$($exactFiles + 1)" (
                        $s.files -eq $exactFiles -and $s.skipped -eq 1 -and $s.reads -eq 2)
                }
                Assert-Case "F53(c) $site syntheticTail=$($s.synthetic) first=$($s.first) offset=$($s.offset) before=$($s.before) cap=$($s.cap) after=$($s.after) next=$($s.next) denied=$($s.denied) exit=$($row.exit) published=$($row.published) capExceeded=$($row.capExceeded)" (
                    $s.reads -eq 2 -and $s.first -gt 0 -and $s.offset -eq $s.first -and
                    $s.before -eq $s.offset -and $s.before -le $s.cap -and $s.after -eq $s.cap + 1 -and
                    $s.buffered -eq $s.first -and $s.buffered + $s.next -eq $s.after -and
                    (-not $s.synthetic -or $s.denied) -and $clean -and
                    $row.capExceeded -eq 1 -and $row.approvalSha256 -ceq $pin -and
                    (Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $verSnap)
            }

            # W7 post-write grow-during-read (8,0, capExceeded=1) vs W7 in-bound hash mismatch (8,0, capExceeded=0)
            $w7OpenLine = @(Select-String -LiteralPath $backupScript -SimpleMatch '$manifestStream = [IO.File]::Open($manifestPath')[0].LineNumber
            foreach ($w7Mode in 'grow','mismatch') {
                $global:Ws3GrowMode = $w7Mode
                $global:Ws3Fired = $false
                $global:Ws3GatesPath = Join-Path $pubBin 'WS3-Gates.ps1'
                $global:Ws3ChunkLn = if ($w7Mode -ceq 'grow') { $afterReadLine } else { $chunkLine }
                $global:Ws3DynBp = $null
                $bp = Set-PSBreakpoint -Script $backupScript -Line $w7OpenLine -Action {
                    $global:Ws3DynBp = Set-PSBreakpoint -Script $global:Ws3GatesPath -Line $global:Ws3ChunkLn -Action {
                        if (-not $global:Ws3Fired) {
                            $global:Ws3Fired = $true
                            $fs = [IO.File]::Open($manifestPath, 'Open', 'Write', [IO.FileShare]::ReadWrite)
                            try {
                                if ($global:Ws3GrowMode -ceq 'grow') {
                                    $fs.Position = $fs.Length
                                    $pad = [byte[]]::new($MaxBytes + 1 - $fs.Length)
                                    $fs.Write($pad, 0, $pad.Length)
                                } else {
                                    $fs.Position = 0
                                    $fs.WriteByte([byte][char]' ')
                                }
                                $fs.Flush($true)
                            } finally { $fs.Dispose() }
                            if ($global:Ws3DynBp) { Remove-PSBreakpoint -Breakpoint $global:Ws3DynBp; $global:Ws3DynBp = $null }
                        }
                    }
                }
                try {
                    Set-FixtureFile $note "w7-$w7Mode!"
                    $pol.limits.maxTotalBytes = [int]((Get-ChildItem -LiteralPath $source -File -Recurse | Measure-Object -Property Length -Sum).Sum)
                    [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $pol -Depth 5), $utf8)
                    $rW7Read = Invoke-Backup 8 W7 @('-Trigger','manual','-NowUtc','2026-12-01T12:04:00Z') -FixturePath $caseRoot -Published 0
                } finally {
                    if ($bp) { Remove-PSBreakpoint -Breakpoint $bp }
                    if ($global:Ws3DynBp) { Remove-PSBreakpoint -Breakpoint $global:Ws3DynBp; $global:Ws3DynBp = $null }
                }
                $expCap = [int]($w7Mode -ceq 'grow')
                Assert-Case "F53(c) W7 post-write $w7Mode classification (capExceeded=$expCap)" (
                    $global:Ws3Fired -and $rW7Read.capExceeded -eq $expCap -and
                    (Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $verSnap -and
                    (Assert-CleanPendingAndBalancedClaims $backup))
                Remove-Variable -Name Ws3GrowMode, Ws3Fired, Ws3GatesPath, Ws3ChunkLn, Ws3DynBp -Scope Global -ErrorAction SilentlyContinue
            }

            # W8 streaming walk overflow (maxFiles+1), W8 grow-during-read, Test-PublishSet capExceeded (8,0) vs mismatch (9,0), and over-cap Test-Owned cleanup
            foreach ($w8Case in 'walk-overflow','walk-dir','pubset-dir','w8-grow','pubset-file-cap','pubset-byte-cap','pubset-mismatch','f24-missing-log') {
                Set-FixtureFile $note 'note-w8!'
                $curTotal = (Get-ChildItem -LiteralPath $source -File -Recurse | Measure-Object -Property Length -Sum).Sum
                $pol.limits.maxFiles = if ($w8Case -ceq 'pubset-mismatch') { $exactFiles + 2 } else { $exactFiles }
                $pol.limits.maxTotalBytes = [int]($curTotal + 32)
                [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $pol -Depth 5), $utf8)
                $pin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()
                $global:Ws3W8Case = $w8Case
                $global:Ws3W8Note = $note
                $global:Ws3W8Log = "workspaces/$($ids[0])/memory/log/day.md"
                $global:Ws3W8Extra = "$workspace/memory/extra.md"
                $global:Ws3Fired = $false
                $global:Ws3GatesPath = Join-Path $pubBin 'WS3-Gates.ps1'
                $global:Ws3ChunkLn = $afterReadLine
                $global:Ws3DynBp = $null
                $hooks = @()
                $global:Ws3Walk = @{ active=$false; files=0; dirs=0; faults=0; extra=$false }
                if ($w8Case -in 'walk-overflow','pubset-file-cap','walk-dir','pubset-dir') {
                    $yieldLine = (Select-String -LiteralPath $global:Ws3GatesPath -Pattern '^            \$entry$').LineNumber
                    $faultLine = (Select-String -LiteralPath $global:Ws3GatesPath -SimpleMatch "'Payload tree exceeds capacity.'").LineNumber
                    $hooks += Set-PSBreakpoint -Script $global:Ws3GatesPath -Line $yieldLine -Action {
                        $s = $global:Ws3Walk
                        if ($s.active -and $Payload) {
                            if ($directory) {
                                $s.dirs++
                                if ($s.dirs -eq 31 -and $global:Ws3W8Case -in 'walk-dir','pubset-dir') {
                                    [void][IO.Directory]::CreateDirectory((Join-Path $entry.FullName 'overflow'))
                                    $s.extra = $true
                                }
                            } else { $s.files++ }
                        }
                    }
                    $hooks += Set-PSBreakpoint -Script $global:Ws3GatesPath -Line $faultLine -Action {
                        $s = $global:Ws3Walk
                        if ($s.active) {
                            $s.faults++
                            $s.guard = if ($directory) { $dirs } else { $files }
                        }
                    }
                }
                if ($w8Case -in 'walk-overflow','walk-dir','f24-missing-log') {
                    $hooks += Set-PSBreakpoint -Script $backupScript -Line ($w8Line + 1) -Action {
                        $global:Ws3Walk.active = $true
                        if ($global:Ws3W8Case -ceq 'walk-dir') { return }
                        if ($global:Ws3W8Case -ceq 'walk-overflow') {
                            [IO.File]::WriteAllText((Join-Path $payload $global:Ws3W8Extra), 'extra')
                        } else {
                            [IO.File]::Delete((Join-Path $payload $global:Ws3W8Log))
                        }
                    }
                } elseif ($w8Case -ceq 'w8-grow') {
                    $hooks += Set-PSBreakpoint -Script $backupScript -Line ($w8Line + 1) -Action {
                        $global:Ws3DynBp = Set-PSBreakpoint -Script $global:Ws3GatesPath -Line $global:Ws3ChunkLn -Action {
                            if (-not $global:Ws3Fired -and [string]::Equals($Stream.Name, (Join-Path $payload $global:Ws3W8Note), [StringComparison]::OrdinalIgnoreCase)) {
                                $global:Ws3Fired = $true
                                $fs = [IO.File]::Open((Join-Path $payload $global:Ws3W8Note), 'Open', 'Write', [IO.FileShare]::ReadWrite)
                                try {
                                    $fs.Position = $fs.Length
                                    $pad = [byte[]]::new($MaxBytes + 1 - $fs.Length)
                                    $fs.Write($pad, 0, $pad.Length)
                                    $fs.Flush($true)
                                } finally { $fs.Dispose() }
                                if ($global:Ws3DynBp) { Remove-PSBreakpoint -Breakpoint $global:Ws3DynBp; $global:Ws3DynBp = $null }
                            }
                        }
                    }
                } else {
                    $hooks += Set-PSBreakpoint -Script $backupScript -Line $pubSetLine -Action {
                        $global:Ws3Walk.active = $true
                        switch ($global:Ws3W8Case) {
                            'pubset-file-cap' { [IO.File]::WriteAllText((Join-Path $payload $global:Ws3W8Extra), 'extra') }
                            'pubset-byte-cap' { [IO.File]::WriteAllText((Join-Path $payload $global:Ws3W8Note), ('B' * 80)) }
                            'pubset-mismatch' { [IO.File]::WriteAllText((Join-Path $payload $global:Ws3W8Note), 'NOTE-W8!') }
                        }
                    }
                }
                $isCap = $w8Case -in 'walk-overflow','walk-dir','pubset-dir','w8-grow','pubset-file-cap','pubset-byte-cap'
                $expCode = if ($isCap) { 8 } else { 9 }
                try {
                    $rW8 = Invoke-Backup $expCode W8 @('-Trigger','scheduled','-NowUtc','2026-12-01T12:05:00Z') -FixturePath $caseRoot -Published 0
                } finally {
                    foreach ($hk in $hooks) { if ($hk) { Remove-PSBreakpoint -Breakpoint $hk } }
                    if ($global:Ws3DynBp) { Remove-PSBreakpoint -Breakpoint $global:Ws3DynBp; $global:Ws3DynBp = $null }
                }
                $s = $global:Ws3Walk
                if ($w8Case -in 'walk-overflow','pubset-file-cap','walk-dir','pubset-dir') {
                    $isDir = $w8Case -like '*-dir'
                    $high = if ($isDir) { $s.dirs } else { $s.files }
                    $limit = if ($isDir) { 31 } else { $exactFiles }
                    Assert-Case "F53(c) W8 $w8Case yielded=$high guard=$($s.guard) faults=$($s.faults)" (
                        $s.faults -eq 1 -and $high -eq $limit -and $s.guard -eq $limit+1 -and $s.extra -eq $isDir)
                }
                Remove-Variable Ws3Walk -Scope Global
                $p3W8 = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
                Assert-Case "F53(c)/F24 W8 $w8Case routes to ($expCode,0) with exact capExceeded=$([int]$isCap) and over-cap Test-Owned cleanup" (
                    $rW8.capExceeded -eq [int]$isCap -and $p3W8.exit -eq $expCode -and $p3W8.capExceeded -eq [int]$isCap -and
                    $rW8.admissionFailures -eq 0 -and $rW8.approvalInputInvalid -eq 0 -and
                    $p3W8.approvalSha256 -ceq $pin -and $rW8.approvalSha256 -ceq $pin -and
                    (Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $verSnap -and
                    (Assert-CleanPendingAndBalancedClaims $backup))
                Remove-Variable -Name Ws3W8Case, Ws3W8Note, Ws3W8Log, Ws3W8Extra, Ws3Fired, Ws3GatesPath, Ws3ChunkLn, Ws3DynBp -Scope Global -ErrorAction SilentlyContinue
            }

            # Reparse point inside owned pending tree fails Test-Owned closed ($false) and does not traverse external target
            $extTarget = Join-Path $caseRoot 'reparse-outside'
            [void][IO.Directory]::CreateDirectory($extTarget)
            $sentinel = Join-Path $extTarget 'keep.txt'
            [IO.File]::WriteAllText($sentinel, 'untouched', $utf8)
            $global:Ws3ReparseTarget = $extTarget
            $global:Ws3InjectedJunc = ''
            $global:Ws3HeldStage = ''
            $bp = Set-PSBreakpoint -Script $backupScript -Line ($w8Line + 1) -Action {
                $global:Ws3HeldStage = $stagePath
                $global:Ws3InjectedJunc = Join-Path $payload "workspaces/$($ids[0])/memory/junc"
                [void](New-Item -ItemType Junction -Path $global:Ws3InjectedJunc -Target $global:Ws3ReparseTarget)
            }
            try {
                $rRep = Invoke-Backup 9 W8 @('-Trigger','manual','-NowUtc','2026-12-01T12:06:00Z') -FixturePath $caseRoot -Published 0
                $ownedCheck = Test-Owned -Path $global:Ws3HeldStage -BackupRoot $backup -Claims ([IO.File]::ReadAllLines((Join-Path $backup 'claims.log'), $utf8))
                Assert-Case 'F53(c) reparse inside pending fails Test-Owned closed without traversing target' (
                    -not $ownedCheck -and [IO.Directory]::Exists($global:Ws3HeldStage) -and
                    [IO.File]::Exists($sentinel) -and $rRep.capExceeded -eq 0 -and
                    (Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $verSnap)
            } finally {
                Remove-PSBreakpoint -Breakpoint $bp
                if ($global:Ws3InjectedJunc -and [IO.Directory]::Exists($global:Ws3InjectedJunc)) {
                    [IO.Directory]::Delete($global:Ws3InjectedJunc, $false)
                }
                if ($global:Ws3HeldStage -and [IO.Directory]::Exists($global:Ws3HeldStage)) {
                    [IO.Directory]::Delete($global:Ws3HeldStage, $true)
                }
                if ([IO.File]::Exists((Join-Path $backup 'claims.log'))) {
                    [IO.File]::Delete((Join-Path $backup 'claims.log'))
                }
                Remove-Variable -Name Ws3ReparseTarget, Ws3InjectedJunc, Ws3HeldStage -Scope Global -ErrorAction SilentlyContinue
            }

            # W9 pre-commit manifest re-read: static/grow-during-read capExceeded -> (8,0, capExceeded=1) vs in-bound mismatch -> (9,0, capExceeded=0)
            foreach ($w9PreMode in 'static-cap','grow-cap','hash-mismatch') {
                Set-FixtureFile $note "w9pre-$w9PreMode"
                $pol.limits.maxTotalBytes = 4096
                $pol.limits.maxManifestBytes = 8192
                [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $pol -Depth 5), $utf8)
                $pin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()
                $global:Ws3PreMode = $w9PreMode
                $global:Ws3Fired = $false
                $global:Ws3GatesPath = Join-Path $pubBin 'WS3-Gates.ps1'
                $global:Ws3ChunkLn = $afterReadLine
                $global:Ws3DynBp = $null
                $hooks = @()
                if ($w9PreMode -ceq 'grow-cap') {
                    $hooks += Set-PSBreakpoint -Script $backupScript -Line $w9PreLine -Action {
                        $global:Ws3DynBp = Set-PSBreakpoint -Script $global:Ws3GatesPath -Line $global:Ws3ChunkLn -Action {
                            if (-not $global:Ws3Fired) {
                                $global:Ws3Fired = $true
                                $fs = [IO.File]::Open($manifestPath, 'Open', 'Write', [IO.FileShare]::ReadWrite)
                                try {
                                    $fs.Position = $fs.Length
                                    $pad = [byte[]]::new($MaxBytes + 1 - $fs.Length)
                                    $fs.Write($pad, 0, $pad.Length)
                                    $fs.Flush($true)
                                } finally { $fs.Dispose() }
                                if ($global:Ws3DynBp) { Remove-PSBreakpoint -Breakpoint $global:Ws3DynBp; $global:Ws3DynBp = $null }
                            }
                        }
                    }
                } else {
                    $hooks += Set-PSBreakpoint -Script $backupScript -Line $w9PreLine -Action {
                        if ($global:Ws3PreMode -ceq 'static-cap') {
                            [IO.File]::WriteAllBytes($manifestPath, [byte[]]::new(8193))
                        } else {
                            [IO.File]::WriteAllText($manifestPath, '{}')
                        }
                    }
                }
                $isCap = $w9PreMode -like '*-cap'
                $expCode = if ($isCap) { 8 } else { 9 }
                try {
                    $rPreW9 = Invoke-Backup $expCode W9 @('-Trigger','manual','-NowUtc','2026-12-01T12:07:00Z') -FixturePath $caseRoot -Published 0
                } finally {
                    foreach ($hk in $hooks) { if ($hk) { Remove-PSBreakpoint -Breakpoint $hk } }
                    if ($global:Ws3DynBp) { Remove-PSBreakpoint -Breakpoint $global:Ws3DynBp; $global:Ws3DynBp = $null }
                }
                $p3PreW9 = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
                Assert-Case "F53(c) W9 pre-commit $w9PreMode routes to ($expCode,0) with capExceeded=$([int]$isCap)" (
                    $rPreW9.capExceeded -eq [int]$isCap -and $p3PreW9.exit -eq $expCode -and
                    $p3PreW9.capExceeded -eq [int]$isCap -and $p3PreW9.approvalSha256 -ceq $pin -and
                    (Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $verSnap -and
                    (Assert-CleanPendingAndBalancedClaims $backup))
                Remove-Variable -Name Ws3PreMode, Ws3Fired, Ws3GatesPath, Ws3ChunkLn, Ws3DynBp -Scope Global -ErrorAction SilentlyContinue
            }
        } finally { Remove-PubRoot $caseRoot }

        # W9 Real Composite Capacity Overrun with Exact Expected Missing Set + All 12 Child Fault Flags Before Missing-Only Predicate
        $caseRoot = New-PubRoot
        try {
            $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
            $s0 = "workspaces/$($ids[0])/MEMORY.md"
            $s1 = "workspaces/$($ids[1])/MEMORY.md"
            Set-FixtureFile $s0 ('A' * 40)
            Write-Policy -MaxFiles 32
            $pol = Get-Content -LiteralPath $approval -Raw | ConvertFrom-Json
            $pol.limits.maxTotalBytes = 180
            $pol.limits.maxMarkdownFileBytes = 180
            $pol.limits.maxTeamMemoryBytes = 180
            [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $pol -Depth 5), $utf8)
            $pin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()
            $compareLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$comparison = Read-Source $Path').LineNumber

            # Seed V0 missing s1 (so V0 holds 40-byte s0, lacks s1)
            $global:Ws3Comp = @{ paths = @($s1); src = $source; n = 0 }
            $bp = Set-PSBreakpoint -Script $backupScript -Line $compareLine -Action {
                $st = $global:Ws3Comp
                if ($Path -cin $st.paths) { $st.n++; [IO.File]::WriteAllText((Join-Path $st.src $Path), "m-$($st.n)") }
            }
            try {
                [void](Invoke-Backup 6 P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z') -FixturePath $caseRoot -Published 1)
            } finally { Remove-PSBreakpoint -Breakpoint $bp }
            $verSnap = Get-BackupSnapshot (Join-Path $backup 'versions')

            # Run 2: grow note so captured subset <= 180 (passes W4/W7/W8), skip both s0 and s1; V0 supplies 40-byte s0 -> composite > 180 while missing exact [s1]!
            Set-FixtureFile $note ('N' * 95)
            $global:Ws3Comp = @{ paths = @($s0, $s1); src = $source; n = 0 }
            $bp = Set-PSBreakpoint -Script $backupScript -Line $compareLine -Action {
                $st = $global:Ws3Comp
                if ($Path -cin $st.paths) { $st.n++; [IO.File]::WriteAllText((Join-Path $st.src $Path), "m2-$($st.n)") }
            }
            $decisionLine = (Select-String -LiteralPath $backupScript -SimpleMatch 'if ((Test-Ws3ChildFault $validation) -or' | Select-Object -First 1).LineNumber
            $childHook = Set-PSBreakpoint -Script $backupScript -Line $decisionLine -Action {
                $global:Ws3Comp.child = $validation
            }
            try {
                $probe.calls.Clear()
                $rComp = Invoke-Backup 9 W9 @('-Trigger','scheduled','-NowUtc','2026-12-02T12:00:00Z') -FixturePath $caseRoot -Published 0
                $p3Comp = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
                Assert-Case 'F53(c) W9 composite maxTotalBytes overrun with exact missingRequiredPaths rejected (9,0) with zero second calls' (
                    $global:Ws3Comp.child.missingRequired -eq 1 -and @($global:Ws3Comp.child.missingRequiredPaths).Count -eq 1 -and
                    $global:Ws3Comp.child.missingRequiredPaths[0] -ceq $s1 -and $global:Ws3Comp.child.capExceeded -eq 1 -and
                    @($probe.calls -like 'W9|*|*|True|*').Count -eq 0 -and $rComp.approvalSha256 -ceq $pin -and
                    $p3Comp.runId -ceq $rComp.runId -and $p3Comp.published -eq 0 -and
                    $p3Comp.admissionFailures -eq 0 -and $p3Comp.approvalInputInvalid -eq 0 -and
                    $rComp.capExceeded -eq 1 -and $rComp.admissionFailures -eq 0 -and $rComp.approvalInputInvalid -eq 0 -and
                    $p3Comp.exit -eq 9 -and $p3Comp.capExceeded -eq 1 -and $p3Comp.approvalSha256 -ceq $pin -and
                    @($probe.calls | Where-Object { $_.StartsWith('W9|') }).Count -eq 1 -and
                    (Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $verSnap -and
                    (Assert-CleanPendingAndBalancedClaims $backup))
            } finally { Remove-PSBreakpoint -Breakpoint $bp,$childHook }

            # Replay the same physical history with the production parent and its sibling child.
            & {
                $backupScript = Join-Path $PSScriptRoot '../Backup-BotMemory.ps1'
                $drill = Join-Path $PSScriptRoot '../Restore-Drill.ps1'
                $st = $global:Ws3Comp
                $st.child = $null
                $st.calls = 0
                $hooks = @()
                try {
                    $cmp = (Select-String -LiteralPath $backupScript -SimpleMatch '$comparison = Read-Source $Path').LineNumber
                    $decision = (Select-String -LiteralPath $backupScript -SimpleMatch 'if ((Test-Ws3ChildFault $validation) -or' | Select-Object -First 1).LineNumber
                    $hooks += Set-PSBreakpoint -Script $backupScript -Line $cmp -Action {
                        $s = $global:Ws3Comp
                        if ($Path -cin $s.paths) { $s.n++; [IO.File]::WriteAllText((Join-Path $s.src $Path), "real-$($s.n)") }
                    }
                    $hooks += Set-PSBreakpoint -Script $backupScript -Line $decision -Action { $global:Ws3Comp.child = $validation }
                    $entry = (Select-String -LiteralPath $drill -SimpleMatch '$result = [ordered]@{').LineNumber
                    $budget = (Select-String -LiteralPath $drill -SimpleMatch 'Assert-CompositeBudget $primary.buffers').LineNumber
                    $hooks += Set-PSBreakpoint -Script $drill -Line $entry -Action {
                        if ($Version -match '[\\/]pending[\\/]') {
                            $global:Ws3Comp.calls++
                            $global:Ws3Comp.validate = [bool]$ValidateOnly
                            $global:Ws3Comp.subset = [bool]$VerifyCapturedSubset
                        }
                    }
                    $hooks += Set-PSBreakpoint -Script $drill -Line $budget -Action {
                        if ($isPending) { $global:Ws3Comp.bytes = ($primary.buffers.Values | ForEach-Object { $_.bytes } | Measure-Object -Sum).Sum }
                    }
                    $r = Invoke-Backup 9 W9 @('-Trigger','scheduled','-NowUtc','2026-12-02T12:01:00Z') -Published 0
                    $row = Get-Content (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
                    $c = $st.child
                    Write-Output "production W9 bytes=$($st.bytes) max=180 calls=$($st.calls) validate=$($st.validate) subset=$($st.subset) receipt=$($c | ConvertTo-Json -Compress)"
                    Assert-Case 'production W9 composite over cap, exact missing and no retry' (
                        $st.calls -eq 1 -and $st.validate -and -not $st.subset -and $st.bytes -gt 180 -and
                        $c.phase -ceq 'V' -and $c.exit -eq 9 -and $c.fallbackSupplied -eq 1 -and $c.missingRequired -eq 1 -and
                        ($c.missingRequiredPaths -join '|') -ceq $s1 -and $c.capExceeded -eq 1 -and
                        $c.admissionFailures -eq 0 -and $c.approvalInputInvalid -eq 0 -and
                        $r.capExceeded -eq 1 -and $row.capExceeded -eq 1 -and $r.admissionFailures -eq 0 -and
                        $row.admissionFailures -eq 0 -and $r.approvalInputInvalid -eq 0 -and $row.approvalInputInvalid -eq 0 -and
                        $row.exit -eq 9 -and $row.published -eq 0 -and $row.runId -ceq $r.runId -and
                        $r.approvalSha256 -ceq $pin -and $row.approvalSha256 -ceq $pin -and
                        (Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $verSnap -and (Assert-CleanPendingAndBalancedClaims $backup))
                } finally { foreach ($hook in $hooks) { Remove-PSBreakpoint -Breakpoint $hook } }
            }

            # All 12 child fault flags + real post-R2 approvals.json mutation when $missing.Count -eq 1 -> every one rejected before missing-only predicate with zero second W9 calls
            Set-FixtureFile $note 'note-small'
            $pol.limits.maxTotalBytes = 4096
            $pol.limits.maxMarkdownFileBytes = 1024
            $pol.limits.maxTeamMemoryBytes = 1024
            [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $pol -Depth 5), $utf8)
            $pin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()
            $savedApproval = [IO.File]::ReadAllBytes($approval)
            $fallbacksLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$fallbacks = @($history').LineNumber

            $allFlags = @(
                'approvalInputInvalid', 'capExceeded', 'admissionFailures', 'versionHeld',
                'reparse', 'altStreams', 'unlisted', 'excludedPaths', 'offAllowlist',
                'contentHits', 'contentErrors', 'missingOrMismatch', 'postR2DiskMutation'
            )
            foreach ($flagCase in $allFlags) {
                $global:Ws3Comp = @{ paths = @($s1); src = $source; n = 0; bp = $null }
                $hooks = @()
                $cmpBp = Set-PSBreakpoint -Script $backupScript -Line $compareLine -Action {
                    $st = $global:Ws3Comp
                    if ($Path -cin $st.paths) {
                        $st.n++
                        [IO.File]::WriteAllText((Join-Path $st.src $Path), "f-$($st.n)")
                        if ($st.n -ge 3 -and $st.bp) {
                            Remove-PSBreakpoint -Breakpoint $st.bp
                            $st.bp = $null
                        }
                    }
                }
                $global:Ws3Comp.bp = $cmpBp
                if ($flagCase -ceq 'postR2DiskMutation') {
                    $hooks += Set-PSBreakpoint -Script $backupScript -Line $fallbacksLine -Action {
                        [IO.File]::WriteAllText($approvalPath, '{"schema":2}')
                    }
                } else {
                    $probe.faultStep = 'W9'
                    $fields = @{ $flagCase = 1 }
                    if ($flagCase -ceq 'approvalInputInvalid') {
                        $fields['admissionFailures'] = 1
                        $fields['approvalSha256'] = 'd' * 64
                    }
                    $probe.faultFields = $fields
                }
                try {
                    $probe.calls.Clear()
                    $rFlag = Invoke-Backup 9 W9 @('-Trigger','manual','-NowUtc','2026-12-03T12:00:00Z') -FixturePath $caseRoot -Pin $pin -Published 0
                } finally {
                    $probe.faultStep = ''; $probe.faultFields = @{}
                    if ($global:Ws3Comp.bp) { Remove-PSBreakpoint -Breakpoint $global:Ws3Comp.bp; $global:Ws3Comp.bp = $null }
                    foreach ($hk in $hooks) { if ($hk) { Remove-PSBreakpoint -Breakpoint $hk } }
                    [IO.File]::WriteAllBytes($approval, $savedApproval)
                }
                $p3Flag = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
                $expAuth = [int]($flagCase -in 'approvalInputInvalid','postR2DiskMutation')
                $expAdm = [int]($expAuth -or $flagCase -ceq 'admissionFailures')
                $expCap = [int]($flagCase -ceq 'capExceeded')
                $expRep = [int]($flagCase -ceq 'reparse')
                $expAlt = [int]($flagCase -ceq 'altStreams')
                Assert-Case "F53(b,c) W9 rejects $flagCase before missing-only predicate with zero second calls and preserves R2 digest" (
                    @($probe.calls | Where-Object { $_.StartsWith('W9|') }).Count -eq 1 -and
                    $rFlag.approvalInputInvalid -eq $expAuth -and $p3Flag.approvalInputInvalid -eq $expAuth -and
                    $rFlag.admissionFailures -eq $expAdm -and $p3Flag.admissionFailures -eq $expAdm -and
                    $rFlag.capExceeded -eq $expCap -and $p3Flag.capExceeded -eq $expCap -and
                    ([int]$rFlag.reparse) -eq $expRep -and ([int]$rFlag.altStreams) -eq $expAlt -and
                    $rFlag.approvalSha256 -ceq $pin -and $p3Flag.approvalSha256 -ceq $pin -and
                    (Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $verSnap -and
                    (Assert-CleanPendingAndBalancedClaims $backup))
            }
            Remove-Variable -Name Ws3Comp -Scope Global -ErrorAction SilentlyContinue
        } finally { Remove-PubRoot $caseRoot }
    } finally {
        Remove-Variable -Name Ws3PubProbe -Scope Global -ErrorAction SilentlyContinue
    }
}

function Test-UninstallFixture {
    # Import only the deletion helpers. Executing the backup entry point would run a backup.
    $tokens = $null
    $errors = $null
    $ast = [Management.Automation.Language.Parser]::ParseFile($backupScript, [ref]$tokens, [ref]$errors)
    if ($errors.Count) { throw 'Cannot load cleanup helpers.' }
    foreach ($name in 'Assert-Entry', 'Assert-Directory', 'Remove-Ws3OwnedTree') {
        $definition = @($ast.EndBlock.Statements | Where-Object {
            $_ -is [Management.Automation.Language.FunctionDefinitionAst] -and $_.Name -ceq $name
        })
        if ($definition.Count -ne 1) { throw "Missing cleanup helper $name" }
        . ([scriptblock]::Create($definition[0].Extent.Text))
    }
    function Stop-Backup([int]$Code) { throw "Fixture path rejected ($Code)." }
    function Get-TreeDigest($Path) {
        $snapshot = Get-BackupSnapshot $Path
        $sha = [Security.Cryptography.SHA256]::Create()
        try { return [BitConverter]::ToString($sha.ComputeHash($utf8.GetBytes($snapshot))).Replace('-', '') }
        finally { $sha.Dispose() }
    }
    function Assert-FixtureTarget($Path) {
        $full = [IO.Path]::GetFullPath($Path)
        if (-not $created.ContainsKey($full) -or -not $full.StartsWith(($root + '\'), [StringComparison]::OrdinalIgnoreCase)) {
            throw "Outside generated fixture: $full"
        }
        Assert-Directory ([IO.Path]::GetDirectoryName($full))
        Assert-Entry (Get-Item -LiteralPath $full -Force)
    }
    Write-Output "Windows PowerShell $($PSVersionTable.PSVersion)"
    foreach ($case in 'foreign', 'clean') {
        $root = Join-Path $fixture $case
        if (Test-Path -LiteralPath $root) { throw 'Fixture already exists.' }
        $created = @{}
        $p = 'p-20261201T000000Z-0123456789abcdef'
        $d = 'd-20261201T000000Z-0123456789abcdef'
        $expectedForeign = @()
        if ($case -ceq 'foreign') {
            $expectedForeign = @('pending\foo','pending\p-20261201T000001Z-abcdef0123456789','restore-tests\bar')
        }
        $files = @('bin\backup.ps1','versions\20261201T000000Z\manifest.json','claims.log','runs.log','run.lock',
            "pending\$p\payload","restore-tests\$d\payload") + @($expectedForeign | ForEach-Object { "$_\payload" })
        foreach ($rel in $files) {
            $path = Join-Path $root $rel
            [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path))
            $body = if ($rel -ceq 'claims.log') { "claim $p`nclaim $d`n" } else { "synthetic $rel" }
            [IO.File]::WriteAllText($path, $body, $utf8)
            for ($entry = $path; $entry -ne $root; $entry = [IO.Path]::GetDirectoryName($entry)) { $created[$entry] = $true }
        }
        $lock = [IO.File]::Open((Join-Path $root 'run.lock'), 'Open', 'ReadWrite', 'None')
        try {
            $scheduler = @{ registered = $true; running = $false; enabled = $false }
            $scheduler.registered = $false
            Assert-Case "$case simulated task removed" (-not ($scheduler.registered -or $scheduler.running -or $scheduler.enabled))
            $pin = 'BA6F0B833E9099FC2CA22DAE2F5C6B830DA54FCEB06423E83EE9ABF0CC1C1E62'
            $bin = Join-Path $root 'bin\backup.ps1'
            $observed = (Get-FileHash -LiteralPath $bin).Hash
            Assert-Case "$case inventory bin matches pin" ($observed -ceq $pin)
            $versions = Join-Path $root 'versions'
            $kept = @{'versions' = Get-TreeDigest $versions}
            $owned = @()
            $claims = [IO.File]::ReadAllLines((Join-Path $root 'claims.log'))
            $counts = @{}
            foreach ($parent in 'pending','restore-tests') {
                $counts[$parent] = 0
                foreach ($child in Get-ChildItem -LiteralPath (Join-Path $root $parent) -Force) {
                    $rel = "$parent\$($child.Name)"
                    if (Test-Owned $child.FullName $root $claims) { $owned += $rel }
                    else { $kept[$rel] = Get-TreeDigest $child.FullName; $counts[$parent]++ }
                }
            }
            $inventory = @(Get-ChildItem -LiteralPath $root -Force -Recurse | ForEach-Object { $_.FullName.Substring($root.Length+1) } | Sort-Object)
            Assert-Case "$case complete inventory" ($inventory.Count -eq $created.Count -and
                @($inventory | Where-Object { -not $created.ContainsKey((Join-Path $root $_)) }).Count -eq 0)
            Assert-Case "$case classified both owned children" ($owned.Count -eq 2 -and $owned -ccontains "pending\$p" -and $owned -ccontains "restore-tests\$d")
            Write-Output "$case before entries=$($inventory -join ',') owned=$($owned -join ',') binSHA256=$observed setupAclGrants=0"
            Write-Output "$case before hashes=$($kept | ConvertTo-Json -Compress)"
            foreach ($rel in $owned) {
                $path = Join-Path $root $rel
                Assert-FixtureTarget $path
                foreach ($entry in Get-ChildItem -LiteralPath $path -Recurse -Force) { Assert-FixtureTarget $entry.FullName }
                if (-not (Test-Owned $path $root ([IO.File]::ReadAllLines((Join-Path $root 'claims.log'))))) { throw 'Lost ownership.' }
                Remove-Ws3OwnedTree $path
            }
            Assert-FixtureTarget $bin
            if ((Get-FileHash -LiteralPath $bin).Hash -ceq $pin) { [IO.File]::Delete($bin) }
        } finally { $lock.Dispose() }
        foreach ($rel in 'run.lock','runs.log','claims.log') {
            $path = Join-Path $root $rel
            Assert-FixtureTarget $path
            [IO.File]::Delete($path)
        }
        foreach ($rel in 'bin','pending','restore-tests') {
            $path = Join-Path $root $rel
            Assert-FixtureTarget $path
            if (@(Get-ChildItem -LiteralPath $path -Force).Count -eq 0) { [IO.Directory]::Delete($path,$false) }
        }
        $expected = @('versions','versions\20261201T000000Z','versions\20261201T000000Z\manifest.json')
        if ($expectedForeign.Count) { $expected += 'pending','restore-tests' }
        foreach ($rel in $expectedForeign) { $expected += $rel,"$rel\payload" }
        $actual = @(Get-ChildItem -LiteralPath $root -Force -Recurse | ForEach-Object { $_.FullName.Substring($root.Length+1) } | Sort-Object)
        Assert-Case "$case exact residue" (-not (Compare-Object ($expected | Sort-Object) $actual -CaseSensitive))
        foreach ($rel in @('versions') + $expectedForeign) {
            $digest = Get-TreeDigest (Join-Path $root $rel)
            Assert-Case "$case preserved $rel" ($digest -ceq $kept[$rel])
            Write-Output "$case after hash $rel=$digest"
        }
        Assert-Case "$case foreign counters" ($counts.pending -eq @( $expectedForeign -like 'pending\*' ).Count -and
            $counts['restore-tests'] -eq @( $expectedForeign -like 'restore-tests\*' ).Count)
        Write-Output "$case after entries=$($actual -join ',') foreignPending=$($counts.pending) foreignDrill=$($counts['restore-tests'])"
    }
}

if ($UninstallOnly) {
    Test-UninstallFixture
    Write-Output "F47 assertions: $($passes.Count) passed"
    exit 0
}


try {
    foreach ($script in $backupScript, $PSCommandPath) {
        $tokens = $null
        $errors = $null
        [void][Management.Automation.Language.Parser]::ParseFile($script, [ref]$tokens, [ref]$errors)
        Assert-Case 'PS5.1 parser' ($errors.Count -eq 0)
    }
    if ($F55Only) { Test-Publication }
    elseif ($AuthorityOnly) { Test-ChildAuthorityMutation; Test-CaptureLimits; Test-Authority; Test-Publication }
    else { Test-InventoryCapacity }
    if ($InventoryOnly -or $AuthorityOnly -or $F55Only) {
        $total = 0
        foreach ($case in $passes.Keys) {
            Write-Output "$case $($passes[$case]) passed"
            $total += $passes[$case]
        }
        Write-Output "Focused backup assertions: $total passed"
        exit 0
    }
    Set-FixtureFile $team '{"fixture":true}'
    foreach ($id in $ids) {
        [void][IO.Directory]::CreateDirectory((Join-Path $source "workspaces/$id/memory"))
        Set-FixtureFile "workspaces/$id/MEMORY.md" 'Synthetic standing memory.'
    }
    $r = Invoke-Backup 1 R0 @('-NamesOnly')
    Assert-Case 'R0 invalid arguments' ($r.sourceBodyOpens -eq 0 -and $r.logWritten -eq 0 -and
        (Get-BackupSnapshot) -eq 'absent')
    Write-Policy -MaxFiles 32 -TeamBytes 4194304 -TotalBytes 8388608
    $policyBytes = [IO.File]::ReadAllBytes($approval)
    $pin = (Get-FileHash -LiteralPath $approval).Hash
    $r = Invoke-Backup 3 R3 -Options @('-Trigger', 'manual') -Pin $pin
    Assert-Case F1 ($r.sourceBodyOpens -eq 0 -and $r.logWritten -eq 0 -and
        $r.approvalSha256 -ceq $pin.ToLowerInvariant() -and (Get-BackupSnapshot) -ceq 'absent')
    Write-Output ("F1 " + ($r | ConvertTo-Json -Compress -Depth 5))
    Set-FixtureFile $note 'Synthetic approved note.'
    [IO.File]::Delete((Join-Path $source $team))
    $r = Invoke-Backup 3 R3 @('-Trigger','manual') -Pin $pin
    Assert-Case F2 ($r.sourceBodyOpens -eq 0 -and $r.logWritten -eq 0 -and (Get-BackupSnapshot) -eq 'absent')
    Write-Output ("F2 " + ($r | ConvertTo-Json -Compress -Depth 5))

    Set-FixtureFile $team '{broken'
    $r = Invoke-Backup 3 R4
    Assert-Case F3 ($r.captureWrites -eq 0 -and (Get-BackupSnapshot) -eq 'absent')
    [void][IO.Directory]::CreateDirectory($backup)
    $lockPath = Join-Path $backup 'run.lock'
    $runsPath = Join-Path $backup 'runs.log'
    Assert-Case 'W1 starts with no lock file' (-not [IO.File]::Exists($lockPath))
    $p3Probe = @{
        backupScript = [IO.Path]::GetFullPath($backupScript)
        fixture = $fixture
        approvalPin = (Get-FileHash -LiteralPath $approval).Hash
        children = @()
    }
    $global:Ws3FixtureP3Probe = $p3Probe
    # Pause at summary emission to overlap real backup entry points without a timing race.
    $p3Breakpoint = Set-PSBreakpoint -Script $backupScript -Command Write-Output -Action {
        $probe = $global:Ws3FixtureP3Probe
        foreach ($trigger in 'manual', 'scheduled') {
            $versionTree = Get-BackupSnapshot (Join-Path $backup 'versions')
            $runDigest = (Get-FileHash -LiteralPath $runsPath).Hash
            $lines = @(& "$PSHOME\powershell.exe" -NoProfile -NonInteractive -File $probe.backupScript -FixtureRoot $probe.fixture -FixtureApprovalSha256 $probe.approvalPin -Trigger $trigger)
            $probe.children += @{ trigger = $trigger; exitCode = $LASTEXITCODE; lines = $lines
                isolated = ((Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $versionTree -and
                    (Get-FileHash -LiteralPath $runsPath).Hash -ceq $runDigest -and $runLease.IsCurrent($lockPath)) }
        }
    }
    try {
        $r = Invoke-Backup 3 W4 @('-Trigger', 'manual')
    } finally {
        Remove-PSBreakpoint -Breakpoint $p3Breakpoint
        Remove-Variable -Name Ws3FixtureP3Probe -Scope Global
    }
    Assert-Case 'W1 creates run.lock' ([IO.File]::Exists($lockPath))
    $invalidJsonRow = Get-Content -LiteralPath $runsPath -Tail 1 | ConvertFrom-Json
    Assert-Case F3 ($r.captureWrites -eq 0 -and $r.logWritten -eq 1 -and $r.sourceBodyOpens -eq 2 -and
        $r.gate.total -eq 0 -and $invalidJsonRow.exit -eq 3 -and $invalidJsonRow.runId -ceq $r.runId -and
        @(Get-Content -LiteralPath $runsPath).Count -eq 1 -and
        @(Get-ChildItem -LiteralPath (Join-Path $backup 'pending')).Count -eq 0)
    Assert-Case 'P3 overlaps both backup entry points' ($p3Probe.children.Count -eq 2)
    foreach ($child in $p3Probe.children) {
        Assert-Case 'P3 contender emits one summary' ($child.lines.Count -eq 1)
        Assert-Case "F19 $($child.trigger) contender preserves lease log and versions" $child.isolated
        $receipt = ConvertFrom-Json -InputObject $child.lines[0]
        Assert-Case 'W1 refuses separate process while P3 holds the lease' (
            $child.exitCode -eq 4 -and $receipt.exit -eq 4 -and $receipt.step -ceq 'W1' -and
            $receipt.trigger -ceq $child.trigger -and $receipt.published -eq 0 -and
            $receipt.logWritten -eq 0 -and $receipt.runId.Split('-')[0] -ne [string]$PID)
    }
    $lockProbe = [IO.File]::Open($lockPath, 'Open', 'ReadWrite', 'None')
    try { Assert-Case 'P3 releases lease before backup returns' ($lockProbe.CanWrite) }
    finally { $lockProbe.Dispose() }
    $restoreLease = & (Join-Path $PSScriptRoot '..\Restore-Drill.ps1') -FixtureRoot $fixture -AcquireRunLock
    try {
        Assert-Case 'Restore opens the existing W1 lock' ($LASTEXITCODE -eq 0 -and $restoreLease.IsOpen -and
            $restoreLease.IsCurrent($lockPath))
    } finally {
        if ($restoreLease -is [IDisposable]) { $restoreLease.Dispose() }
    }
    Set-FixtureFile $team '{"fixture":true}'

    $standing = "$workspace/MEMORY.md"
    [IO.File]::Delete((Join-Path $source $standing))
    $before = Get-BackupSnapshot
    $r = Invoke-Backup 3 R3
    Assert-Case F4 ($r.sourceBodyOpens -eq 0 -and (Get-BackupSnapshot) -ceq $before)
    Set-FixtureFile $standing 'Synthetic standing memory.'

    $requiredFolder = Join-Path $source "workspaces/$($ids[1])/memory"
    [IO.Directory]::Delete($requiredFolder)
    $r = Invoke-Backup 3 R3
    Assert-Case 'required memory folder absent' ($r.sourceBodyOpens -eq 0 -and (Get-BackupSnapshot) -ceq $before)
    [void][IO.Directory]::CreateDirectory($requiredFolder)

    $notePath = Join-Path $source $note
    Set-Content -LiteralPath $notePath -Stream 'fixture' -Value 'Synthetic alternate stream.'
    try {
        $r = Invoke-Backup 8 R1 @('-DryRun', '-NamesOnly')
        Assert-Case 'R1 candidate ADS' ($r.sourceBodyOpens -eq 0 -and (Get-BackupSnapshot) -ceq $before)
    } finally { Remove-Item -LiteralPath $notePath -Stream 'fixture' }
    # Use extended paths so .NET can address a named stream on a directory in PS5.1.
    $logFolder = Join-Path $source "$workspace/memory/log"
    [void][IO.Directory]::CreateDirectory($logFolder)
    foreach ($directory in $source, (Join-Path $source 'workspaces'), (Join-Path $source $workspace),
        (Join-Path $source "$workspace/memory"), $logFolder) {
        $streamPath = '\\?\' + $directory + ':fixture'
        [IO.File]::WriteAllBytes($streamPath, [byte[]]@(65))
        try {
            Assert-Case 'R1 fixture has named directory stream' (([IO.File]::ReadAllBytes($streamPath)).Length -eq 1)
            foreach ($opts in @(@('-DryRun'), @('-DryRun', '-NamesOnly'))) {
                $r = Invoke-Backup 8 R1 $opts
                Assert-Case 'R1 directory ADS rejected before source bodies' ($r.sourceBodyOpens -eq 0 -and
                    $r.captureWrites -eq 0 -and $r.logWritten -eq 0 -and (Get-BackupSnapshot) -ceq $before)
            }
        } finally { [IO.File]::Delete($streamPath) }
    }
    [IO.Directory]::Delete($logFolder)

    $excludedDir = Join-Path $source 'skills'
    [void][IO.Directory]::CreateDirectory($excludedDir)
    $streamPath = '\\?\' + $excludedDir + ':fixture'
    [IO.File]::WriteAllBytes($streamPath, [byte[]]@(65))
    try {
        $r = Invoke-Backup 0 R4
        Assert-Case 'R1 unrelated directory ADS ignored' ($r.sourceBodyOpens -eq 24 -and (Get-BackupSnapshot) -ceq $before)
    } finally { [IO.Directory]::Delete($excludedDir) }

    Set-FixtureFile "$workspace/memory/excluded.txt" 'Synthetic excluded file.'
    $r = Invoke-Backup 6 R4
    Assert-Case 'R1 off allowlist' ($r.offAllowlist -eq 1 -and $r.sourceBodyOpens -eq 24)
    [IO.File]::Delete((Join-Path $source "$workspace/memory/excluded.txt"))

    $unknown = 'workspaces/00000000-0000-0000-0000-000000000000'
    Set-FixtureFile "$unknown/MEMORY.md" 'password: !'
    $r = Invoke-Backup 6 R4
    Assert-Case 'F6 dry-run' ($r.unknownWorkspaces -eq 1 -and $r.sourceBodyOpens -eq 24)
    Test-SourcePublication F6 6 @() $unknown
    [IO.Directory]::Delete((Join-Path $source $unknown), $true)

    $excluded = @('config.json', 'config.json.bak.1', '.env', '.env.local', 'hook-tokens/x', 'providers/x',
        'sessions.json', 'x.db', 'x.db-wal', 'x.db-shm', 'x.db-journal', 'x.db3', 'checkpoints/x',
        'x.pem', 'id_ed25519', 'memory-journal/x')
    foreach ($path in $excluded) { Set-FixtureFile $path 'password: !' }
    $r = Invoke-Backup 0 R4
    Assert-Case F7 ($r.sourceBodyOpens -eq 24 -and $r.gate.total -eq 0)
    Test-SourcePublication F7 0 @()

    Set-FixtureFile "$workspace/memory/log/normal.md" 'Synthetic log.'
    foreach ($base in "$workspace/memory", "$workspace/memory/log") {
        foreach ($path in $excluded) { Set-FixtureFile "$base/$path.md" 'password: !' }
        Set-FixtureFile "$base/a.db/n.md" 'password: !'
    }
    $r = Invoke-Backup 6 R4
    Assert-Case 'F8 dry-run' ($r.deniedInScope -gt 0 -and $r.sourceBodyOpens -eq 26 -and $r.gate.total -eq 0)
    Test-SourcePublication F8 6 @("$workspace/memory/log/normal.md")
    foreach ($base in "$workspace/memory", "$workspace/memory/log") {
        foreach ($entry in Get-ChildItem -LiteralPath (Join-Path $source $base) -Force) {
            if ($entry.Name -cnotin 'normal.md', 'log') {
                if ($entry.PSIsContainer) { [IO.Directory]::Delete($entry.FullName, $true) }
                else { [IO.File]::Delete($entry.FullName) }
            }
        }
    }

    $positives = @(
        ('-----BEGIN RSA PRIVATE' + ' KEY-----'), (('A' + 'KIA') + 'ABCDEFGHIJKLMNOP'),
        ('eyJ' + 'hbGciOi.eyJzdWIiOi.abcdef123'), ('Basic ' + 'dXNlcjpwYXNzd29yZDE2'),
        ('https://' + 'fixture:example@example.invalid/'), ('api_key = ' + ('Zq9' * 6)),
        '{"token":"!"}', 'api_key = !', 'password: ?', (('s' + 'k-') + ('Ab3' * 8)),
        ('-----BEGIN PRIVATE' + ' KEY-----'), ('eyJ' + ('a' * 12) + '.eyJ' + ('b' * 12) + '.' + ('c' * 12)),
        ('Bearer ' + ('abcdefghij' * 3)), ('password= ' + ('Zq9' * 6))
    )
    $classes = 'K1','K2','K3','K4','K5','K6','K7','K7','K7','S1','S2','S3','S4','S5'
    for ($i = 0; $i -lt $positives.Count; $i++) {
        Set-FixtureFile $note $positives[$i]
        Test-RejectedSource $note $classes[$i] "note $i $($classes[$i])"
    }
    Set-FixtureFile $note 'Synthetic approved note.'
    foreach ($positive in '{"token":"!"}', '{"to\u006ben":"!"}', '{"value":"\u0041KIAABCDEFGHIJKLMNOP"}', '{"token":"!"') {
        Set-FixtureFile $team $positive
        $class = if ($positive.Contains('value')) { 'K2' } else { 'K7' }
        Test-RejectedSource $team $class "team $class"
    }
    Test-RejectedSource $team K7 'changing malformed team' -Changing
    Set-FixtureFile $team '{"group":{"":{"note":"synthetic"}'
    $r = Invoke-Backup 3 R4
    Assert-Case 'Malformed JSON under empty key fails closed' ($r.captureWrites -eq 0)
    Set-FixtureFile $team '{"group":{"":{"to\u006ben":"!"}}}'
    $r = Invoke-Backup 2 R4
    Assert-Case 'Escaped credential under empty key fails closed' ($r.captureWrites -eq 0 -and $r.sourceBodyOpens -eq 1)
    Set-FixtureFile $team '{"fixture":true}'

    foreach ($sample in 'token = }', 'token: ]', 'token: )', 'token: ")') {
        Set-FixtureFile $note $sample
        $r = Invoke-Backup 2 R4
        Assert-Case 'K7 bare closer' ($r.gate.K7 -eq 1 -and $r.gate.errors -eq 0 -and $r.captureWrites -eq 0)
    }
    foreach ($sample in '"token": )', '"token": }', '"token" = }', '{token: }', '(token: )', '[token: ]') {
        Set-FixtureFile $note $sample
        $r = Invoke-Backup 0 R4
        Assert-Case 'K7 quoted key and inline closer' ($r.gate.K7 -eq 0 -and $r.gate.errors -eq 0)
    }
    Set-FixtureFile $team '{"token":")"}'
    $r = Invoke-Backup 2 W4 @('-Trigger', 'manual')
    Assert-Case 'K7 JSON closer rejected before staging' ($r.gate.K7 -eq 1 -and $r.sourceBodyOpens -eq 1 -and
        $r.captureWrites -eq 0 -and @(Get-ChildItem -LiteralPath (Join-Path $backup 'pending')).Count -eq 0)
    Set-FixtureFile $team '{"to\u006ben":")"}'
    $r = Invoke-Backup 2 W4 @('-Trigger', 'manual')
    Assert-Case 'K7 decoded escaped JSON closer' ($r.gate.K7 -gt 0 -and $r.sourceBodyOpens -eq 1 -and $r.captureWrites -eq 0)
    Set-FixtureFile $team '{"fixture":true}'

    $prose = @(
        'Rotated the token budget for the copy run to 4000 tokens.',
        'The password field label stays as in the terminology table.',
        'Bearer of the bad news: slice 3 was rejected in round 1.',
        'api_key handling is described in providers.ts and never logged.',
        'Secret: none; the review found no credential in the diff.',
        'Use Basic authentication only on the mock server.',
        'Token Plan keys are not rejected as a category.',
        'See https://example.invalid/docs for the access key rotation guide.',
        'pwd: D:\work\antigravity\businesshub-studio',
        'The refresh token expires after 30 days according to the doc.'
    )
    Set-FixtureFile $note ($prose -join [char]10)
    $r = Invoke-Backup 0 R4
    Assert-Case 'F10 dry-run' ($r.gate.total -eq 0)
    Test-SourcePublication F10 0 @("$workspace/memory/log/normal.md")
    Assert-Case 'F25 dry-run with log' ($r.candidateDirs -eq 22)
    [IO.Directory]::Delete((Join-Path $source "$workspace/memory/log"), $true)
    $r = Invoke-Backup 0 R4
    Assert-Case 'F25 dry-run without log' ($r.candidateDirs -eq 21)

    $runLock = [IO.File]::Open((Join-Path $backup 'run.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
    try {
        foreach ($trigger in 'manual', 'scheduled') {
            $r = Invoke-Backup 4 W1 @('-Trigger', $trigger)
            Assert-Case 'F19 held lock' ($r.logWritten -eq 0 -and $r.trigger -ceq $trigger)
        }
    } finally { $runLock.Dispose() }

    $badName = "$workspace/memory/AKIAABCDEFGHIJKLMNOP.md"
    Set-FixtureFile $badName 'Clean synthetic body.'
    $r = Invoke-Backup 2 R2
    Assert-Case F21 ($r.sourceBodyOpens -eq 0 -and $r.logWritten -eq 0)
    [IO.File]::Delete((Join-Path $source $badName))
    $before = Get-BackupSnapshot
    $r = Invoke-Backup 0 R4
    Assert-Case F22 ($r.guard5 -ceq 'notEvaluated' -and (Get-BackupSnapshot) -ceq $before)

    Set-FixtureFile $note ('Bearer ' + ('abcdefghij' * 3))
    $r = Invoke-Backup 2 R4
    Assert-Case F23 ($r.gate.S4 -gt 0 -and $r.gate.K4 -eq 0)
    [IO.File]::WriteAllBytes((Join-Path $source $note), [byte[]]@(0xFF))
    $r = Invoke-Backup 8 W4 @('-Trigger', 'scheduled')
    $invalidRows = @(Get-Content -LiteralPath $runsPath | ForEach-Object { $_ | ConvertFrom-Json } |
        Where-Object { $_.runId -ceq $r.runId -and $_.stamp -ceq $r.stamp -and $_.trigger -ceq 'scheduled' -and $_.exit -eq 8 })
    Assert-Case F34 ($r.logWritten -eq 1 -and $invalidRows.Count -eq 1 -and @(Get-ChildItem -LiteralPath (Join-Path $backup 'pending')).Count -eq 0)

    Set-FixtureFile $note 'Clean synthetic body.'
    Set-FixtureFile "$workspace/memory/log/y.md" 'Synthetic log.'
    foreach ($path in 'threads/t.md', 'a/b.md', 'a/log/d.md', 'log/z/c.md') {
        Set-FixtureFile "$workspace/memory/$path" 'password: !'
    }
    $r = Invoke-Backup 0 R4
    Assert-Case 'F38 dry-run' ($r.excludedDepth.threads -eq 1 -and $r.excludedDepth.other -eq 2 -and
        $r.sourceBodyOpens -eq 26 -and $r.gate.total -eq 0)
    Test-SourcePublication F38 0 @("$workspace/memory/log/y.md")

    [IO.File]::Delete((Join-Path $backup 'run.lock'))
    $claim = 'p-20261231T120000Z-0123456789abcdef'
    $pending = Join-Path $backup "pending/$claim"
    [void][IO.Directory]::CreateDirectory($pending)
    [IO.File]::WriteAllText((Join-Path $pending 'partial'), 'fixture', $utf8)
    [IO.File]::AppendAllText((Join-Path $backup 'claims.log'), ("claim $claim" + [char]10), $utf8)
    $before = Get-BackupSnapshot
    $r = Invoke-Backup 0 R3 @('-DryRun', '-NamesOnly')
    Assert-Case F43 ($r.sourceBodyOpens -eq 0 -and (Get-BackupSnapshot) -ceq $before)
    $r = Invoke-Backup 0 R4
    Assert-Case F43 ($r.sourceBodyOpens -eq 26 -and (Get-BackupSnapshot) -ceq $before)

    # Materialize the interrupted process's disk state without killing a live worker.
    $foreignPending = Join-Path $backup 'pending/foo'
    $unclaimed = Join-Path $backup 'pending/p-20261231T120000Z-0000000000000000'
    $drillName = 'd-20261231T120000Z-0123456789abcdef'
    $ownedDrill = Join-Path $backup "restore-tests/$drillName"
    $foreignDrill = Join-Path $backup 'restore-tests/bar'
    foreach ($folder in $foreignPending, $unclaimed, $ownedDrill, $foreignDrill) {
        [void][IO.Directory]::CreateDirectory($folder)
        [IO.File]::WriteAllText((Join-Path $folder 'partial'), 'synthetic residue', $utf8)
    }
    [IO.File]::AppendAllText((Join-Path $backup 'claims.log'), ("claim $drillName" + [char]10), $utf8)
    $foreignHashes = @{}
    foreach ($dir in $foreignPending,$unclaimed,$foreignDrill) { $foreignHashes[$dir] = Get-BackupSnapshot $dir }
    $r = Invoke-Backup 9 W9 @('-Trigger', 'manual') -RejectDrill
    foreach ($dir in $foreignPending,$unclaimed,$foreignDrill) {
        Assert-Case 'F32/F33 foreign tree bytes preserved' ((Get-BackupSnapshot $dir) -ceq $foreignHashes[$dir])
    }
    Assert-Case 'F32 synthetic residue' ($r.foreignPending -eq 2 -and -not [IO.Directory]::Exists($pending) -and
        [IO.Directory]::Exists($unclaimed) -and [IO.Directory]::Exists($foreignPending))
    Assert-Case 'F33 synthetic residue' ($r.foreignDrill -eq 1 -and -not [IO.Directory]::Exists($ownedDrill) -and
        [IO.Directory]::Exists($foreignDrill))
    $before = Get-BackupSnapshot

    Set-FixtureFile $team '{"token":"","password":null,"api_key":"<redacted>","credential":[],"auth_token":{},"max_tokens":4096}'
    Set-FixtureFile $note ('secret: none' + [char]10 + 'token = [REDACTED]' + [char]10 +
        'api_key = <placeholder>' + [char]10 + 'password: ***' + [char]10 +
        'openai_max_token = 1024' + [char]10 + 'max-token: 512')
    $r = Invoke-Backup 0 R4
    Assert-Case 'F48 dry-run' ($r.gate.total -eq 0)
    Test-SourcePublication F48 0 @("$workspace/memory/log/y.md")

    Set-FixtureFile $note 'exact'
    $other = "$workspace/memory/other.md"
    Set-FixtureFile $other 'other'
    $r = Invoke-Backup 0 R4
    $approvedPin = (Get-FileHash -LiteralPath $approval).Hash
    $beforePinCases = Get-BackupSnapshot
    Assert-Case 'R2 pinned dry-run succeeds without writes' ($r.admissionFailures -eq 0 -and
        $r.approvalSha256 -ceq $approvedPin.ToLowerInvariant() -and $r.logWritten -eq 0)
    [IO.File]::AppendAllText($approval, "`n", $utf8)
    foreach ($trigger in 'manual', 'scheduled') {
        $r = Invoke-Backup 8 R2 @('-Trigger', $trigger) -Pin $approvedPin
        Assert-Case 'R2 raw-byte mismatch writes nothing' ($r.approvalSha256 -ceq
            (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant() -and $r.sourceBodyOpens -eq 0 -and
            $r.logWritten -eq 0 -and $r.published -eq 0 -and (Get-BackupSnapshot) -ceq $beforePinCases)
    }
    $r = Invoke-Backup 8 R2 @('-Trigger', 'scheduled') -Pin 'malformed'
    Assert-Case 'R2 malformed pin writes nothing' ($null -eq $r.PSObject.Properties['approvalSha256'] -and
        $r.sourceBodyOpens -eq 0 -and $r.logWritten -eq 0 -and (Get-BackupSnapshot) -ceq $beforePinCases)
    [IO.File]::WriteAllBytes($approval, $policyBytes)
    $r = Invoke-Backup 0 R4 -Pin $approvedPin.ToLowerInvariant()
    Assert-Case 'F53 lowercase pin' ($r.admissionFailures -eq 0 -and $r.sourceBodyOpens -eq 28)
    foreach ($control in 'exact-at-other-path', 'unapproved-prose', 'one-byte-change') {
        Set-FixtureFile $note 'exact'
        Set-FixtureFile $other 'other'
        switch ($control) {
            'exact-at-other-path' { Set-FixtureFile $other 'exact' }
            'unapproved-prose' { Set-FixtureFile $note 'Unapproved synthetic prose.' }
            'one-byte-change' { Set-FixtureFile $note 'exacT' }
        }
        $r = Invoke-Backup 0 R4 -Pin $approvedPin
        Assert-Case 'F53 benign drift under original pin' ($r.admissionFailures -eq 0 -and $r.captureWrites -eq 0)
    }
    Set-FixtureFile $badName 'Clean synthetic body.'
    $r = Invoke-Backup 2 R2 @('-DryRun', '-NamesOnly') -Pin $approvedPin
    Assert-Case 'F51 gate-positive name' ($r.gate.K2 -gt 0 -and $r.sourceBodyOpens -eq 0)
    $r = Invoke-Backup 2 R2 @('-Trigger', 'scheduled')
    Assert-Case 'F51 pre-lock scheduled rejection' ($r.logWritten -eq 0 -and $r.logMissing -eq 1 -and
        $r.sourceBodyOpens -eq 0 -and $r.trigger -ceq 'scheduled' -and (Get-BackupSnapshot) -ceq $before)
    [IO.File]::Delete((Join-Path $source $badName))
    [IO.File]::WriteAllText($approval, '{"schema":1,"dirs":[],"files":[],"extra":true}', $utf8)
    $r = Invoke-Backup 8 R2
    Assert-Case 'F53 invalid input' ($r.admissionFailures -eq 1 -and $r.sourceBodyOpens -eq 0)
    [IO.File]::Delete($approval)
    $r = Invoke-Backup 8 R2
    Assert-Case 'F53 unreadable input' ($r.admissionFailures -eq 1 -and $r.sourceBodyOpens -eq 0 -and
       $null -eq $r.PSObject.Properties['approvalSha256'] -and (Get-BackupSnapshot) -ceq $beforePinCases)
    Assert-Case 'F53 root unchanged' ((Get-BackupSnapshot) -ceq $before)

    # Change the fixture at the actual source comparison boundary, without timing races.
    $comparisonLine = @(Select-String -LiteralPath $backupScript -SimpleMatch '$comparison = Read-Source $Path')
    Assert-Case 'comparison fixture hook' ($comparisonLine.Count -eq 1)
    $global:Ws3FixtureComparison = @{ note = $note; fullPath = $notePath; encoding = $utf8; changes = 0 }
    $hook = Set-PSBreakpoint -Script $backupScript -Line $comparisonLine[0].LineNumber -Action {
        $fixtureChange = $global:Ws3FixtureComparison
        if ($Path -ceq $fixtureChange.note -and $fixtureChange.changes -lt $fixtureChange.limit) {
            $fixtureChange.changes++
            [IO.File]::WriteAllText($fixtureChange.fullPath, ('clean variant ' + $fixtureChange.changes), $fixtureChange.encoding)
        }
    }
    try {
        Set-FixtureFile $note 'First approved variant.'
        [IO.File]::WriteAllBytes($approval, $policyBytes)
        $global:Ws3FixtureComparison.limit = 3
        $r = Invoke-Backup 9 W9 @('-Trigger', 'manual', '-NowUtc', '2026-12-31T12:00:00Z') -RejectDrill
        $run = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
        Assert-Case 'F11 admitted attempts discarded after three changes' (
            $global:Ws3FixtureComparison.changes -eq 3 -and $r.attempts -eq 16 -and
            $r.admissionFailures -eq 0 -and $r.captureWrites -eq 16 -and $r.skippedCount -eq 1 -and
            $run.skipped[0] -ceq "$note|changing-after-3-attempts|3|true|true" -and $run.runId -ceq $r.runId -and
            $r.stamp -ceq '20261231T120000Z')
        Assert-Case 'P3 class counts exclude skipped Note' ($run.classCounts.standing -eq 10 -and
            $run.classCounts.notes -eq 1 -and $run.classCounts.logs -eq 1 -and $run.classCounts.team -eq 1 -and
            $run.skipped.Count -eq 1 -and $run.skipped[0] -ceq "$note|changing-after-3-attempts|3|true|true")
        Assert-Case 'W3 and P3 release staging and lock' (
            @(Get-ChildItem -LiteralPath (Join-Path $backup 'pending') -Force).Count -eq 2 -and
            (Test-Path -LiteralPath $foreignPending) -and (Test-Path -LiteralPath $unclaimed) -and
            @(Get-ChildItem -LiteralPath (Join-Path $backup 'versions') -Force).Count -eq 0)
        $lockProbe = [IO.File]::Open((Join-Path $backup 'run.lock'), 'Open', 'Read', 'None')
        $lockProbe.Dispose()

        [IO.File]::WriteAllBytes($notePath, [byte[]]@(0xFF))
        $global:Ws3FixtureComparison.changes = 0
        $global:Ws3FixtureComparison.limit = 1
        $before = Get-BackupSnapshot
        $r = Invoke-Backup 0 R4
        Assert-Case 'F42 torn UTF-8 retry' ($global:Ws3FixtureComparison.changes -eq 1 -and
            $r.attempts -eq 15 -and $r.skippedCount -eq 0 -and (Get-BackupSnapshot) -ceq $before)
        [IO.File]::WriteAllBytes($notePath, [byte[]]@(0xFF))
        $global:Ws3FixtureComparison.changes = 0
        $r = Invoke-Backup 9 W9 @('-Trigger', 'manual') -RejectDrill
        $run = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
        Assert-Case 'P3 accepted retry counted once' ($r.attempts -eq 15 -and $run.classCounts.notes -eq 2 -and
            $run.classCounts.standing -eq 10 -and $run.classCounts.logs -eq 1 -and $run.classCounts.team -eq 1 -and
            $run.skipped.Count -eq 0)
    } finally {
        Remove-PSBreakpoint -Breakpoint $hook
        Remove-Variable -Name Ws3FixtureComparison -Scope Global
    }

    $lateFile = "$workspace/memory/late.md"
    $lastCaptureLine = @(Select-String -LiteralPath $backupScript -SimpleMatch '$late = Get-Inventory')
    Assert-Case 'late addition fixture hook' ($lastCaptureLine.Count -eq 1)
    $global:Ws3LateFixture = @{ fullPath = Join-Path $source $lateFile; matches = 0; dirsMatch = $false; claimOpen = $false }
    $hook = Set-PSBreakpoint -Script $backupScript -Line $lastCaptureLine[0].LineNumber -Action {
        $probe = $global:Ws3LateFixture
        $stagedDirs = @(Get-ChildItem -LiteralPath $payload -Directory -Recurse |
            ForEach-Object { $_.FullName.Substring($payload.Length + 1).Replace('\', '/') })
        $probe.dirsMatch = Test-DirSet $inventory.dirs $stagedDirs
        $claims = [IO.File]::ReadAllLines($claimsPath, $utf8)
        $probe.claimOpen = Test-Owned $stagePath $backup $claims
        foreach ($candidate in $inventory.files) {
            $staged = Get-FileHash -LiteralPath (Join-Path $payload $candidate)
            $original = Get-FileHash -LiteralPath (Join-Path $source $candidate)
            if ([string]::Equals($staged.Hash, $original.Hash, [StringComparison]::OrdinalIgnoreCase)) { $probe.matches++ }
        }
        [IO.File]::WriteAllText($probe.fullPath, 'Synthetic late note.')
    }
    try {
        $r = Invoke-Backup 9 W9 @('-Trigger', 'scheduled') -RejectDrill
        Assert-Case 'F12 late file counted without capture' ($r.addedDuringRun -eq 1 -and
            $r.sourceBodyOpens -eq 28 -and $r.captureWrites -eq 14 -and $r.admissionFailures -eq 0)
        Assert-Case 'W3 claim and C4 staged bytes and directory set' ($global:Ws3LateFixture.claimOpen -and
            $global:Ws3LateFixture.matches -eq 14 -and $global:Ws3LateFixture.dirsMatch)
    } finally {
        Remove-PSBreakpoint -Breakpoint $hook
        Remove-Variable -Name Ws3LateFixture -Scope Global
    }

    Set-FixtureFile $team '{"fixture":"denied"}'
    Block-FixtureDigest (Join-Path $source $team)
    $r = Invoke-Backup 2 W4 @('-Trigger', 'manual')
    Assert-Case 'F53 revoked team digest rejected before staging' ($r.admissionFailures -eq 1 -and
        $r.sourceBodyOpens -eq 1 -and $r.captureWrites -eq 0 -and $r.logWritten -eq 1)
    Set-FixtureFile $team '{"fixture":true}'
    [IO.File]::WriteAllBytes($approval, $policyBytes)

    $r2Line = @(Select-String -LiteralPath $backupScript -SimpleMatch '$result.step = ''R2''')
    Assert-Case 'gate error fixture hook' ($r2Line.Count -eq 1)
    $hook = Set-PSBreakpoint -Script $backupScript -Line $r2Line[0].LineNumber -Action { $gate['K7'] = '[' }
    try {
        $before = Get-BackupSnapshot
        $r = Invoke-Backup 8 R2
        Assert-Case 'shared gate error fails closed' ($r.gate.errors -eq 1 -and $r.gate.total -eq 0 -and
            $r.sourceBodyOpens -eq 0 -and (Get-BackupSnapshot) -ceq $before)
    } finally { Remove-PSBreakpoint -Breakpoint $hook }

    $runsPath = Join-Path $backup 'runs.log'
    $previousLog = (Get-FileHash -LiteralPath $runsPath).Hash
    Set-FixtureFile $team '{broken'
    $heldRunsLog = [IO.File]::Open($runsPath, 'Open', 'ReadWrite', 'None')
    try {
        $r = Invoke-Backup 3 W4 @('-Trigger', 'scheduled')
        Assert-Case 'P3 log failure preserves first failure' ($r.logWriteFailed -eq 1 -and
            $r.logWritten -eq 0 -and $r.logMissing -eq 1 -and $r.captureWrites -eq 0)
    } finally { $heldRunsLog.Dispose() }
    Assert-Case 'P3 no stale run-line reuse' ((Get-FileHash -LiteralPath $runsPath).Hash -ceq $previousLog)

    $originalProfile = $env:USERPROFILE
    $env:USERPROFILE = $fixture
    try {
        [void][IO.Directory]::CreateDirectory((Join-Path $fixture '.openmausbot'))
        foreach ($value in '', '   ') {
            $r = Invoke-Backup -Expected 1 -Step R0 -FixturePath $value
            Assert-Case 'R0 blank fixture path never enumerates source' ($null -eq $r.PSObject.Properties['candidateFiles'] -and
                $r.sourceBodyOpens -eq 0 -and $r.logWritten -eq 0)
            $r = Invoke-Backup 1 R0 @('-DryRun', '-Trigger', $value)
            Assert-Case 'R0 blank trigger never enumerates source' ($null -eq $r.PSObject.Properties['candidateFiles'] -and
                $r.sourceBodyOpens -eq 0 -and $r.logWritten -eq 0)
        }
    } finally { $env:USERPROFILE = $originalProfile }

    Set-FixtureFile $team '{"fixture":true}'
    $junctionTarget = Join-Path $fixture 'junction-target'
    [void][IO.Directory]::CreateDirectory($junctionTarget)
    $outOfScope = Join-Path $source 'skills'
    $inScope = Join-Path $source "workspaces/$($ids[1])/memory/log"
    foreach ($junction in $outOfScope, $inScope) {
        [void](New-Item -ItemType Junction -Path $junction -Target $junctionTarget)
        try {
            if ($junction -ceq $outOfScope) {
                $r = Invoke-Backup 0 R4
                Assert-Case 'R1 out-of-scope junction ignored' ($r.candidateFiles -eq 15 -and $r.sourceBodyOpens -eq 30)
            } else {
                $r = Invoke-Backup 8 R1
                Assert-Case 'R1 in-scope junction rejected' ($r.sourceBodyOpens -eq 0 -and $r.logWritten -eq 0)
            }
        } finally { [IO.Directory]::Delete($junction) }
    }
    Set-FixtureFile 'workspaces/extra-bot/MEMORY.md' 'Synthetic excluded workspace.'
    $r = Invoke-Backup 6 R4
    Assert-Case 'R1 non-GUID unlisted workspace never entered' ($r.unknownWorkspaces -eq 1 -and $r.sourceBodyOpens -eq 30)
    [IO.File]::Delete((Join-Path $source 'workspaces/extra-bot/MEMORY.md'))
    [IO.Directory]::Delete((Join-Path $source 'workspaces/extra-bot'))

    $lockPath = Join-Path $backup 'run.lock'
    Set-Content -LiteralPath $lockPath -Stream 'fixture' -Value 'Synthetic lock stream.'
    try {
        $r = Invoke-Backup 8 W1 @('-Trigger', 'manual')
        Assert-Case 'W1 lock ADS is a structural failure' ($r.sourceBodyOpens -eq 0 -and $r.logWritten -eq 0)
    } finally { Remove-Item -LiteralPath $lockPath -Stream 'fixture' }
    $originalBackup = Join-Path $fixture 'backup-original'
    [IO.Directory]::Move($backup, $originalBackup)
    try {
        [void](New-Item -ItemType Junction -Path $backup -Target $originalBackup)
        try {
            $r = Invoke-Backup 8 W1 @('-Trigger', 'manual')
            Assert-Case 'W1 backup junction is a structural failure' ($r.sourceBodyOpens -eq 0 -and $r.logWritten -eq 0)
        } finally { [IO.Directory]::Delete($backup) }
    } finally { [IO.Directory]::Move($originalBackup, $backup) }

    Set-FixtureFile $team '{broken'
    Set-Content -LiteralPath $runsPath -Stream 'fixture' -Value 'Synthetic log stream.'
    try {
        $r = Invoke-Backup 3 W4 @('-Trigger', 'scheduled')
        Assert-Case 'P3 runs.log ADS preserves primary exit' ($r.logWriteFailed -eq 1 -and
            $r.logWritten -eq 0 -and $r.logMissing -eq 1 -and
            (Get-FileHash -LiteralPath $runsPath).Hash -ceq $previousLog -and
            @(Get-ChildItem -LiteralPath (Join-Path $backup 'versions') -Force).Count -eq 0)
        $lockProbe = [IO.File]::Open($lockPath, 'Open', 'Read', 'None')
        $lockProbe.Dispose()
    } finally { Remove-Item -LiteralPath $runsPath -Stream 'fixture' }

    $captureStep = @(Select-String -LiteralPath $backupScript -SimpleMatch '$result.step = if ($dry)')
    Assert-Case 'claims ADS fixture hook' ($captureStep.Count -eq 1)
    $hook = Set-PSBreakpoint -Script $backupScript -Line $captureStep[0].LineNumber -Action {
        Set-Content -LiteralPath $claimsPath -Stream 'fixture' -Value 'Synthetic claims stream.'
    }
    $fixtureClaims = Join-Path $backup 'claims.log'
    try {
        $r = Invoke-Backup 3 W4 @('-Trigger', 'manual')
        $run = Get-Content -LiteralPath $runsPath -Tail 1 | ConvertFrom-Json
        Assert-Case 'Cleanup claims.log ADS preserves primary exit and P3' ($r.logWritten -eq 1 -and
            $run.exit -eq 3 -and $run.step -ceq 'W4' -and
            @(Get-Item -LiteralPath $fixtureClaims -Stream 'fixture').Count -eq 1)
    } finally {
        Remove-PSBreakpoint -Breakpoint $hook
        if (Get-Item -LiteralPath $fixtureClaims -Stream 'fixture' -ErrorAction SilentlyContinue) {
            Remove-Item -LiteralPath $fixtureClaims -Stream 'fixture'
        }
    }

    Set-FixtureFile $team '{"fixture":true}'
    $global:Ws3FixtureLateStream = '\\?\' + $source + ':fixture'
    $hook = Set-PSBreakpoint -Script $backupScript -Line $comparisonLine[0].LineNumber -Action {
        [IO.File]::WriteAllBytes($global:Ws3FixtureLateStream, [byte[]]@(65))
    }
    try {
        $r = Invoke-Backup 8 W4 @('-Trigger', 'manual')
        Assert-Case 'C5 source ancestor ADS rejected before comparison body' (
            $r.sourceBodyOpens -eq 1 -and $r.captureWrites -eq 1 -and $r.logWritten -eq 1 -and
            @(Get-ChildItem -LiteralPath (Join-Path $backup 'pending') -Force).Count -eq 2 -and
            @(Get-ChildItem -LiteralPath (Join-Path $backup 'versions') -Force).Count -eq 0)
    } finally {
        Remove-PSBreakpoint -Breakpoint $hook
        [IO.File]::Delete($global:Ws3FixtureLateStream)
        Remove-Variable -Name Ws3FixtureLateStream -Scope Global
    }

    foreach ($folder in $foreignPending, $unclaimed, $foreignDrill) {
        [IO.File]::Delete((Join-Path $folder 'partial'))
        [IO.Directory]::Delete($folder, $false)
    }
    $versions = Join-Path $backup 'versions'
    $originalVersion = Join-Path $versions '20261201T120000Z'
    $existingManifest = Join-Path $originalVersion 'manifest.json'
    $readHistory = Select-String -LiteralPath $backupScript -SimpleMatch '$fallbacks = @($history'
    # Cross the serializer size boundary without exercising the content regex timeout.
    $emptyKeyTeamJson = '{"group":{"":{"note":"synthetic"}},"__type":"benign"' + (' ' * 2097153) + '}'
    Assert-Case 'Team JSON fixture exceeds parser size boundary' ($emptyKeyTeamJson.Length -gt 2097152)
    Set-FixtureFile $team $emptyKeyTeamJson
    $global:Ws3PublicationProbe = @{ held = $false }
    $holdProbe = Set-PSBreakpoint -Script $backupScript -Line $readHistory.LineNumber -Action {
        $global:Ws3PublicationProbe.held = $runLease.IsCurrent($lockPath)
    }
    try {
        $r = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z') -Published 1
        Assert-Case 'W9 physical drill uses original W1 lease' ($global:Ws3PublicationProbe.held -and
            $r.drillVerifiedHashes -eq $r.candidateFiles -and ($r.pruned -eq 0 -and $r.overdue -eq 0 -and $r.pruneBlockedLastCopy -eq 0))
    } finally {
        Remove-PSBreakpoint -Breakpoint $holdProbe
        Remove-Variable -Name Ws3PublicationProbe -Scope Global
    }
    Assert-Case 'Team JSON with a nested empty key survives capture and restore validation' (
        $r.drillVerifiedHashes -eq $r.candidateFiles -and
        [IO.File]::ReadAllText((Join-Path $originalVersion "payload/$team"), $utf8) -ceq $emptyKeyTeamJson)
    $originalHash = (Get-FileHash -LiteralPath $existingManifest).Hash
    Assert-Case 'W10 commits the exact manifest once' ($r.manifestSha256 -ieq $originalHash -and
        @(Get-ChildItem -LiteralPath $versions).Count -eq 1)
    $beforeContention = Get-BackupSnapshot
    $heldLock = [IO.File]::Open($lockPath, 'Open', 'ReadWrite', 'None')
    try {
        $contended = Invoke-Backup 4 W1 @('-Trigger','manual','-NowUtc','2027-02-01T12:00:00Z')
    } finally { $heldLock.Dispose() }
    Assert-Case 'P2 contention preserves published version and run log' (
        $contended.published -eq 0 -and $contended.logWritten -eq 0 -and
        (Get-BackupSnapshot) -ceq $beforeContention)
    $firstLog = Get-Content -LiteralPath $runsPath | Select-Object -Last 1 | ConvertFrom-Json
    Assert-Case 'P3 changed publication refresh is Boolean false' ($firstLog.refresh -is [bool] -and $firstLog.refresh -eq $false)
    $r = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-30T12:00:00Z')
    Assert-Case 'W6 unchanged snapshot stops at P2 after exactly 29 days' (($r.pruned -eq 0 -and $r.overdue -eq 0 -and $r.pruneBlockedLastCopy -eq 0) -and
        @(Get-ChildItem -LiteralPath $versions).Count -eq 1)
    $boundaryLog = Get-Content -LiteralPath $runsPath | Select-Object -Last 1 | ConvertFrom-Json
    Assert-Case 'P3 exactly 29 days refresh is Boolean false' ($boundaryLog.refresh -is [bool] -and $boundaryLog.refresh -eq $false)
    $r = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-30T12:00:01Z') -Published 1
    $refreshLog = Get-Content -LiteralPath $runsPath | Select-Object -Last 1 | ConvertFrom-Json
    Assert-Case 'P3 after 29 days refresh is Boolean true' ($refreshLog.refresh -is [bool] -and $refreshLog.refresh -eq $true)
    $refreshed = Get-Content -LiteralPath (Join-Path $versions '20261230T120001Z/manifest.json') -Raw | ConvertFrom-Json
    Assert-Case 'W6 refreshes unchanged snapshot after 29 days' ($refreshed.refresh -and
        $r.drillVerifiedHashes -eq $refreshed.fileCount)

    Set-FixtureFile "$workspace/memory/publication.md" 'Synthetic publication change.'
    $before = @(Get-ChildItem -LiteralPath $versions -File -Recurse | Get-FileHash | ForEach-Object Hash) -join '|'
    $runCount = @(Get-Content -LiteralPath $runsPath).Count
    $approvalBytes = [IO.File]::ReadAllBytes($approval)
    $beforeW9Pin = (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant()
    $fault = Set-PSBreakpoint -Script $backupScript -Line $readHistory.LineNumber -Action {
        [IO.File]::WriteAllText($approvalPath, '{}')
    }
    try {
        $r = Invoke-Backup 9 W9 @('-Trigger','manual','-NowUtc','2026-12-31T12:00:00Z')
        Assert-Case 'W9 rejects changed authority without publishing or restoring' ($r.admissionFailures -eq 1 -and
            $r.published -eq 0 -and $r.logWritten -eq 1 -and
            @(Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force).Count -eq 0 -and
            @(Get-Content -LiteralPath $runsPath).Count -eq ($runCount + 1))
        $w9Row = Get-Content -LiteralPath $runsPath -Tail 1 | ConvertFrom-Json
        Assert-Case 'W9 failure preserves the R2 digest in stdout and P3' ($r.approvalSha256 -ceq $beforeW9Pin -and
            $w9Row.approvalSha256 -ceq $beforeW9Pin -and $w9Row.runId -ceq $r.runId -and
            $w9Row.trigger -ceq $r.trigger -and $w9Row.exit -eq 9)
    } finally {
        Remove-PSBreakpoint -Breakpoint $fault
        [IO.File]::WriteAllBytes($approval, $approvalBytes)
    }
    $r = Invoke-Backup 1 W10 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z')
    Assert-Case 'W10 rejects name collision after W9 passes' ($r.drillVerifiedHashes -gt 0 -and $r.logWritten -eq 1)
    $after = @(Get-ChildItem -LiteralPath $versions -File -Recurse | Get-FileHash | ForEach-Object Hash) -join '|'
    Assert-Case 'W9 and W10 failure preserve version tree' ($after -ceq $before)
    Assert-Case 'W9 and W10 failure release all staging and drill claims' (
        @(Get-ChildItem -LiteralPath (Join-Path $backup 'pending') -Force).Count -eq 0 -and
        @(Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force).Count -eq 0 -and
        @(Get-Content -LiteralPath (Join-Path $backup 'claims.log') |
            ForEach-Object { ($_ -split ' ')[1] } | Group-Object | Where-Object Count -NE 2).Count -eq 0)

    $drillScript = Join-Path $PSScriptRoot '..\Restore-Drill.ps1'
    $verifyLine = Select-String -LiteralPath $drillScript -SimpleMatch '$verified = Read-VerifiedTree $data'
    $fault = Set-PSBreakpoint -Script $drillScript -Line $verifyLine.LineNumber -Action {
        [IO.File]::Delete((Join-Path $data 'team-memory.json'))
    }
    try {
        $r = Invoke-Backup 9 W9 @('-Trigger','manual','-NowUtc','2026-12-31T12:01:00Z')
        Assert-Case 'W9 Phase W mismatch rolls back and removes drill data' ($r.logWritten -eq 1 -and
            @(Get-ChildItem -LiteralPath (Join-Path $backup 'pending') -Force).Count -eq 0 -and
            @(Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force).Count -eq 0 -and
            (@(Get-ChildItem -LiteralPath $versions -File -Recurse | Get-FileHash | ForEach-Object Hash) -join '|') -ceq $before)
    } finally { Remove-PSBreakpoint -Breakpoint $fault }

    $releaseLine = Select-String -LiteralPath $backupScript -SimpleMatch '$result.step = ''P1'''
    $fault = Set-PSBreakpoint -Script $backupScript -Line ($releaseLine.LineNumber + 1) -Action {
        Set-Content -LiteralPath $claimsPath -Stream 'fixture' -Value 'Synthetic P1 failure.'
    }
    try {
        $r = Invoke-Backup 1 P1 @('-Trigger','manual','-NowUtc','2026-12-31T12:02:00Z') -Published 1
        Assert-Case 'P1 failure preserves W10 commit and records failure' ($r.logWritten -eq 1 -and
            [IO.File]::Exists((Join-Path $versions '20261231T120200Z/manifest.json')))
    } finally { Remove-Item -LiteralPath (Join-Path $backup 'claims.log') -Stream 'fixture'; Remove-PSBreakpoint -Breakpoint $fault }

    Set-FixtureFile "$workspace/memory/partial-release.md" 'Distinct synthetic partial release publication.'
    $writeLine = @(Select-String -LiteralPath $backupScript -SimpleMatch '$stream.Write($bytes, 0, $bytes.Length)')
    Assert-Case 'P1 write fault has unique target' ($writeLine.Count -eq 1)
    $global:Ws3PartialRelease = @{ fired = 0; before = $null; claim = ''; prefixSeen = $false }
    $instrumentedDir = Join-Path $fixture 'instrumented'
    [void][IO.Directory]::CreateDirectory($instrumentedDir)
    foreach ($name in 'WS3-Gates.ps1', 'Restore-Drill.ps1') {
        Copy-Item -LiteralPath (Join-Path (Split-Path $backupScript) $name) -Destination $instrumentedDir
    }
    $instrumentedScript = Join-Path $instrumentedDir 'Backup-BotMemory.ps1'
    $scriptText = [IO.File]::ReadAllText($backupScript)
    $target = '$stream.Write($bytes, 0, $bytes.Length)'
    $injection = @'
if ($result.step -ceq 'P1' -and $Line -clike 'release p*' -and $global:Ws3PartialRelease.fired -eq 0) {
    $probe = $global:Ws3PartialRelease
    $probe.fired++
    $probe.claim = $Line.Substring(8)
    $reader = [IO.File]::Open($Path, 'Open', 'Read', 'ReadWrite')
    try {
        $probe.before = New-Object byte[] $reader.Length
        $offset = 0
        while ($offset -lt $probe.before.Length) {
            $count = $reader.Read($probe.before, $offset, $probe.before.Length - $offset)
            if ($count -eq 0) { throw 'Could not read prior journal bytes.' }
            $offset += $count
        }
    } finally { $reader.Dispose() }
    $prefix = $utf8.GetBytes('release p')
    $stream.Write($prefix, 0, $prefix.Length)
    $stream.Flush($true)
    $reader = [IO.File]::Open($Path, 'Open', 'Read', 'ReadWrite')
    try {
        $reader.Position = $start
        $observed = New-Object byte[] $prefix.Length
        $count = $reader.Read($observed, 0, $observed.Length)
        $probe.prefixSeen = $count -eq $prefix.Length -and
            [Convert]::ToBase64String($observed) -ceq [Convert]::ToBase64String($prefix)
    } finally { $reader.Dispose() }
    throw [IO.IOException]::new('Synthetic partial release failure.')
}
$stream.Write($bytes, 0, $bytes.Length)
'@
    [IO.File]::WriteAllText($instrumentedScript, $scriptText.Replace($target, $injection), $utf8)
    $originalBackupScript = $backupScript
    try {
        $backupScript = $instrumentedScript
        $r = Invoke-Backup 1 P1 @('-Trigger','manual','-NowUtc','2027-01-01T12:00:00Z') -Published 1
    } finally { $backupScript = $originalBackupScript }
    $probe = $global:Ws3PartialRelease
    Remove-Variable -Name Ws3PartialRelease -Scope Global
    $claims = Join-Path $backup 'claims.log'
    $claimLines = [IO.File]::ReadAllLines($claims, $utf8)
    $partialManifest = Join-Path $versions '20270101T120000Z/manifest.json'
    $partialHash = (Get-FileHash -LiteralPath $partialManifest).Hash
    $failureLog = @(Get-Content -LiteralPath $runsPath | Where-Object { $_ -match '^\s*\{' } | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.stamp -ceq '20270101T120000Z' })
    Assert-Case 'P1 partial release fault fires and rolls back bytes' ($probe.fired -eq 1 -and $probe.prefixSeen -and
        [Convert]::ToBase64String([IO.File]::ReadAllBytes($claims)) -ceq [Convert]::ToBase64String($probe.before))
    Assert-Case 'P1 failed release retains matching open claim and manifest' (
        @($claimLines | Where-Object { $_ -ceq "claim $($probe.claim)" }).Count -eq 1 -and
        @($claimLines | Where-Object { $_ -ceq "release $($probe.claim)" }).Count -eq 0 -and
        $r.manifestSha256 -ieq $partialHash)
    Assert-Case 'P3 records one partial release failure' ($failureLog.Count -eq 1 -and
        $failureLog[0].exit -eq 1 -and $failureLog[0].published -eq 1)
    $r = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2027-01-01T12:00:01Z')
    $claimLines = [IO.File]::ReadAllLines($claims, $utf8)
    Assert-Case 'W2 retry closes same claim and preserves committed manifest' (
        @($claimLines | Where-Object { $_ -ceq "release $($probe.claim)" }).Count -eq 1 -and
        (Get-FileHash -LiteralPath $partialManifest).Hash -ceq $partialHash)

    # Supplementary F49: the current version is complete, so only the invalid expired version can block pruning.
    $validStamp = '20261129T120000Z'
    $invalidStamp = '20261130T120000Z'
    $validExpired = Join-Path $versions $validStamp
    $invalidExpired = Join-Path $versions $invalidStamp
    $currentVersion = [IO.Path]::GetDirectoryName($partialManifest)
    Copy-Item -LiteralPath $currentVersion -Destination $validExpired -Recurse
    Copy-Item -LiteralPath $currentVersion -Destination $invalidExpired -Recurse
    $oldManifest = Get-Content -LiteralPath $partialManifest -Raw | ConvertFrom-Json
    $oldManifest.createdUtc = $validStamp
    [IO.File]::WriteAllText((Join-Path $validExpired 'manifest.json'),
        (ConvertTo-Json -InputObject $oldManifest -Depth 12 -Compress), $utf8)
    $versionsBefore = Get-BackupSnapshot $versions
    $linesBefore = @(Get-Content -LiteralPath $runsPath).Count
    $r = Invoke-Backup 9 P2 @('-Trigger','manual','-NowUtc','2027-01-01T12:00:02Z')
    Assert-Case 'F49 supplementary invalid expired version blocks all pruning' (
        $r.pruned -eq 0 -and $r.overdue -eq 2 -and $r.pruneBlockedLastCopy -eq 0 -and
        [IO.Directory]::Exists($invalidExpired) -and [IO.Directory]::Exists($validExpired) -and
        (Get-BackupSnapshot $versions) -ceq $versionsBefore)
    $newLines = @(Get-Content -LiteralPath $runsPath | Select-Object -Skip $linesBefore)
    $invalidLog = $newLines[0] | ConvertFrom-Json
    Assert-Case 'F49 supplementary P3 logs invalid stamp and check only' (
        $newLines.Count -eq 1 -and $invalidLog.exit -eq 9 -and $invalidLog.published -eq 0 -and
        $invalidLog.pruned -eq 0 -and $invalidLog.overdue -eq 2 -and
        $invalidLog.pruneInvalidStamp -ceq $invalidStamp -and $invalidLog.pruneInvalidCheck -ceq 'missingOrMismatch' -and
        $newLines[0] -cnotmatch 'createdUtc|Synthetic publication change')
    $oldManifest.createdUtc = $invalidStamp
    [IO.File]::WriteAllText((Join-Path $invalidExpired 'manifest.json'),
        (ConvertTo-Json -InputObject $oldManifest -Depth 12 -Compress), $utf8)
    # Rotate the approval bytes while preserving their exact tuple set.
    [IO.File]::AppendAllText($approval, [Environment]::NewLine, $utf8)
    $r = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2027-01-01T12:00:03Z')
    Assert-Case 'P2 accepts retained and expired versions after a tuple-preserving approval rotation' (
        $r.approvalSha256 -cne $oldManifest.approvalSha256 -and $r.published -eq 0 -and
        (Get-FileHash -LiteralPath $partialManifest).Hash -ceq $partialHash)
    $newLines = @(Get-Content -LiteralPath $runsPath | Select-Object -Skip ($linesBefore + 1))
    Assert-Case 'F49 supplementary valid control prunes both expired versions' (
        $r.pruned -eq 2 -and $r.overdue -eq 0 -and [IO.Directory]::Exists($currentVersion) -and
        -not [IO.Directory]::Exists($validExpired) -and -not [IO.Directory]::Exists($invalidExpired) -and
        $newLines.Count -eq 3 -and $newLines[0] -ceq "pruned $invalidStamp $($r.runId) manual" -and
        $newLines[1] -ceq "pruned $validStamp $($r.runId) manual")

    # An expired version with a withdrawn tuple cannot pass the existing pre-prune check.
    Copy-Item -LiteralPath $currentVersion -Destination $validExpired -Recurse
    $oldManifest.createdUtc = $validStamp
    $oldPath = Join-Path $validExpired 'manifest.json'
    [IO.File]::WriteAllText($oldPath, (ConvertTo-Json -InputObject $oldManifest -Depth 12 -Compress), $utf8)
    $expiredBefore = Get-BackupSnapshot $validExpired
    Set-FixtureFile "$workspace/memory/publication.md" 'Replacement synthetic publication content.'
    Block-FixtureDigest (Join-Path $validExpired "payload/$workspace/memory/publication.md")
    $r = Invoke-Backup 9 P2 @('-Trigger','manual','-NowUtc','2027-01-01T12:00:04Z') -Published 1
    Assert-Case 'P2 revalidates old tuples after approval rotation and holds pruning on rejection' (
        $r.approvalSha256 -cne $oldManifest.approvalSha256 -and $r.pruneInvalidStamp -ceq $validStamp -and
        $r.pruneInvalidCheck -ceq 'admissionFailures' -and $r.pruned -eq 0 -and $r.overdue -eq 1 -and
        (Get-BackupSnapshot $validExpired) -ceq $expiredBefore)

    & {
        $originalSource = $source
        $fixture = Join-Path ([IO.Path]::GetTempPath()) ('ws3-backup-fixture-' + [guid]::NewGuid().ToString('N'))
        $source = Join-Path $fixture 'source'
        $backup = Join-Path $fixture 'backup'
        $approval = Join-Path $fixture 'approvals.json'
        [void][IO.Directory]::CreateDirectory($backup)
        try {
            Copy-Item -LiteralPath $originalSource -Destination $source -Recurse
            $stable = 'Stable synthetic standing.'
            Set-FixtureFile $standing $stable
            [IO.File]::WriteAllBytes($approval, $policyBytes)
            $global:Ws3RequiredChange = @{ path = $standing; source = (Join-Path $source $standing); count = 0 }
            $fault = Set-PSBreakpoint -Script $backupScript -Line $comparisonLine.LineNumber -Action {
                $probe = $global:Ws3RequiredChange
                if ($Path -ceq $probe.path) {
                    $probe.count++
                    [IO.File]::WriteAllText($probe.source, "Synthetic revision $($probe.count).")
                }
            }
            try {
                $r = Invoke-Backup 6 P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z') -Published 1
                $version = Join-Path $backup 'versions/20261201T120000Z'
                $m = Get-Content -LiteralPath (Join-Path $version 'manifest.json') -Raw | ConvertFrom-Json
                Assert-Case 'F50 W9 proves the captured subset and records exact missing required path' (
                    $m.unrestorableRequiredCount -eq 1 -and $m.unrestorableRequired[0] -ceq $standing -and
                    $r.pruned -eq 0 -and $r.overdue -eq 0 -and $r.pruneBlockedLastCopy -eq 0 -and
                    $r.drillVerifiedHashes -eq $m.fileCount -and -not [IO.File]::Exists((Join-Path $version "payload/$standing")))
                $f50Log = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
                Assert-Case 'F50 P3 records exact unrestorable path and retention counters' (
                    $f50Log.unrestorableRequiredCount -eq 1 -and $f50Log.unrestorableRequired[0] -ceq $standing -and
                    $f50Log.pruned -eq 0 -and $f50Log.overdue -eq 0 -and $f50Log.pruneBlockedLastCopy -eq 0)
                $validation = & $drillScript -FixtureRoot $fixture -FixtureApprovalSha256 (Get-FileHash -LiteralPath $approval).Hash -Version $version -ValidateOnly | ConvertFrom-Json
                Assert-Case 'F50 standalone restore refuses the incomplete snapshot' ($LASTEXITCODE -eq 9 -and $validation.missingRequired -eq 1)
            } finally { Remove-PSBreakpoint -Breakpoint $fault }

            Set-FixtureFile $standing $stable
            $r = Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-02T12:00:00Z') -Published 1
            $fault = Set-PSBreakpoint -Script $backupScript -Line $comparisonLine.LineNumber -Action {
                $probe = $global:Ws3RequiredChange
                if ($Path -ceq $probe.path) {
                    $probe.count++
                    [IO.File]::WriteAllText($probe.source, "Synthetic revision $($probe.count).")
                }
            }
            try {
                $r = Invoke-Backup 6 P2 @('-Trigger','manual','-NowUtc','2026-12-03T12:00:00Z') -Published 1
                $version = Join-Path $backup 'versions/20261203T120000Z'
                Assert-Case 'F40 W9 uses the verified prior copy without filling the snapshot' (
                    $r.fallbackSupplied -eq 1 -and $r.unrestorableRequiredCount -eq 0 -and
                    $r.drillVerifiedHashes -eq $r.candidateFiles -and -not [IO.File]::Exists((Join-Path $version "payload/$standing")))

                Set-FixtureFile $standing $stable
                Set-FixtureFile "$workspace/memory/retention.md" 'Synthetic retention case.'
                $lastCopy = Join-Path $backup 'versions/20261202T120000Z'
                $lastCopyBefore = Get-BackupSnapshot $lastCopy
                $r = Invoke-Backup 9 P2 @('-Trigger','manual','-NowUtc','2027-01-02T12:00:00Z') -Published 1
                $newest = Join-Path $backup 'versions/20270102T120000Z'
                $f49Log = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
                Assert-Case 'F49 last restorable copy prevents all pruning after publication' (
                    $r.pruned -eq 0 -and $r.overdue -eq 2 -and $r.pruneBlockedLastCopy -eq 1 -and
                    $r.fallbackSupplied -eq 1 -and $r.unrestorableRequiredCount -eq 0 -and
                    $f49Log.pruned -eq 0 -and $f49Log.overdue -eq 2 -and $f49Log.pruneBlockedLastCopy -eq 1 -and
                    [IO.File]::Exists((Join-Path $lastCopy "payload/$standing")) -and
                    (Get-BackupSnapshot $lastCopy) -ceq $lastCopyBefore -and
                    [IO.Directory]::Exists((Join-Path $backup 'versions/20261201T120000Z')) -and
                    -not [IO.File]::Exists((Join-Path $version "payload/$standing")) -and
                    [IO.File]::Exists((Join-Path $newest 'manifest.json')) -and
                    -not [IO.File]::Exists((Join-Path $newest "payload/$standing")))
            } finally { Remove-PSBreakpoint -Breakpoint $fault }
        } finally {
            Remove-Variable -Name Ws3RequiredChange -Scope Global -ErrorAction SilentlyContinue
            if ([IO.Path]::GetDirectoryName($fixture) -ieq [IO.Path]::GetTempPath().TrimEnd('\') -and
                [IO.Path]::GetFileName($fixture) -cmatch '\Aws3-backup-fixture-[a-f0-9]{32}\z') {
                [IO.Directory]::Delete($fixture, $true)
            }
        }
    }

} finally {
    if (-not ($InventoryOnly -or $AuthorityOnly -or $F55Only)) {
        foreach ($case in $passes.Keys) { Write-Output "$case $($passes[$case]) passed" }
    }
    if ([IO.Directory]::Exists($fixture)) { [IO.Directory]::Delete($fixture, $true) }
}
exit 0
