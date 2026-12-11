# Synthetic checks for WS3 backup. Windows PowerShell 5.1.
param([switch]$InventoryOnly, [switch]$AuthorityOnly)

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

function Write-Approvals([string[]]$Except = @(), [switch]$LowercaseDigest) {
    $dirs = @('workspaces')
    foreach ($id in $ids) {
        $dirs += "workspaces/$id", "workspaces/$id/memory"
        if ([IO.Directory]::Exists((Join-Path $source "workspaces/$id/memory/log"))) {
            $dirs += "workspaces/$id/memory/log"
        }
    }
    $files = @(Get-ChildItem -LiteralPath $source -File -Recurse -Force | ForEach-Object {
        $path = $_.FullName.Substring($source.Length + 1).Replace('\', '/')
        if ([regex]::IsMatch($path, $allowedFile) -and -not [regex]::IsMatch($path, $deny) -and $path -cnotin $Except) {
            $digest = (Get-FileHash -LiteralPath $_.FullName).Hash
            if ($LowercaseDigest) { $digest = $digest.ToLowerInvariant() }
            @{ path = $path; bytes = $_.Length; sha256 = $digest }
        }
    })
    [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject @{ schema = 1; files = $files; dirs = $dirs } -Depth 5), $utf8)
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
            $publishedManifest.approvalSha256 -ceq (Get-FileHash -LiteralPath $approval).Hash.ToLowerInvariant())
    }
    return $summary
}


function Write-Policy([int]$MaxFiles = 16) {
    $data = @{
        schema = 2; policyRevision = 1; gateProfile = $ws3GateProfile
        limits = @{ maxMarkdownFileBytes = 1024; maxTeamMemoryBytes = 1024; maxTotalBytes = 16384; maxFiles = $MaxFiles; maxManifestBytes = 65536 }
        revocations = @{ blockedVersions = @(); blockedContentSha256 = @() }
    }
    [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $data -Depth 5), $utf8)
}

function New-CaptureFixtureDriver([string]$Bin) {
    [void][IO.Directory]::CreateDirectory($Bin)
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot '..\WS3-Gates.ps1') -Destination $Bin
    $driver = Join-Path $Bin 'Backup-BotMemory.ps1'
    Copy-Item -LiteralPath $backupScript -Destination $driver
    # Downstream restore still consumes schema 1. Check actual bytes at the child boundary.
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
    $backupScript = New-CaptureFixtureDriver (Join-Path $fixture 'capture-bin')
    $endLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$late = Get-Inventory').LineNumber
    $firstLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$first = Read-Source $Path').LineNumber
    $compareLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$comparison = Read-Source $Path').LineNumber
    $stagedLine = (Select-String -LiteralPath $backupScript -SimpleMatch 'Assert-RegularFile $target').LineNumber
    foreach ($mode in 'manual','dry') {
        foreach ($case in 'C4 locked growth','C5 locked growth','denied','oversized','later denied','later oversized','team denied','team oversized','comparison growth','stage growth','total','retry','skip','torn JSON','torn UTF8','all changing','missing standing','fallback') {
            if ($mode -eq 'dry' -and $case -in 'stage growth','C4 locked growth','C5 locked growth') { continue }
            if ($mode -eq 'dry' -and $case -in 'all changing','missing standing','fallback') { continue }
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
                $hooks += Set-PSBreakpoint -Script $backupScript -Line $firstLine -Action {
                    $t = $global:Ws3CaptureTest
                    if ($Path -ceq $t.path) {
                        $t.n++
                        if ($t.n -eq 1) { $t.writes = $result.captureWrites }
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
                if ($case -eq 'fallback') { $opts += '-NowUtc','2026-11-02T00:00:00Z' }
                $r = Invoke-Backup $expected $step $opts -FixturePath $caseRoot -Published ([int]$publish)
                if ($case -like 'C? locked growth') {
                    Assert-Case "$case exits 8 and reports capacity despite denied deletion" (
                        $null -ne $probe.lock -and $r.exit -eq 8 -and $r.capExceeded -eq 1)
                }
                Assert-Case "$mode $case classification" ($r.capExceeded -eq [int]($expected -eq 8) -and
                    $r.admissionFailures -eq [int]($expected -eq 2) -and $r.approvalInputInvalid -eq 0)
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
                        Assert-Case 'F11a changed sibling published under original pin' (
                            [IO.File]::ReadAllText((Join-Path $version "payload/$workspace/memory/other.md")) -ceq 'fresh')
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
                $batchCount = 4097 - $baseCandidates
                $extension = 'md'
            } else {
                $batchCount = 8193
                $extension = 'txt'
            }
            for ($index = 0; $index -lt $batchCount; $index++) {
                [IO.File]::WriteAllText((Join-Path $prepared "entry-$index.$extension"), 'Synthetic inventory entry.', $utf8)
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
                $p3.runId -ceq $r.runId -and $p3.trigger -ceq $r.trigger -and $p3.step -ceq $r.step -and
                $p3.exit -eq 8 -and $p3.capExceeded -eq 1 -and $p3.published -eq 0 -and $p3.logWritten -eq 1 -and
                $p3.approvalInputInvalid -eq 0 -and $p3.heldVersions -eq 0 -and $p3.heldOverdue -eq 0)
        } finally {
            Remove-Variable -Name Ws3InventoryFixture -Scope Global
            if ([IO.Directory]::Exists($fixture)) { [IO.Directory]::Delete($fixture, $true) }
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
$finalMissing = [string[]]@(Get-ChildMissing $primary.buffers)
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

    try {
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
            [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z') -FixturePath $caseRoot -Published 1)
            $runsPath = Join-Path $backup 'runs.log'

            # F52 pre-commit scheduled failure with missing P3 log followed by same-second manual success
            Set-FixtureFile $note 'f52-change-1'
            $probe.faultStep = 'W9'; $probe.faultFields = @{ missingOrMismatch = 1 }
            $heldLog = [IO.File]::Open($runsPath, 'Open', 'ReadWrite', 'None')
            try {
                $rPre = Invoke-Backup 9 W9 @('-Trigger','scheduled','-NowUtc','2026-12-02T12:00:00Z') -FixturePath $caseRoot -Published 0
            } finally {
                $heldLog.Dispose()
                $probe.faultStep = ''; $probe.faultFields = @{}
            }
            # pubDriver loads the fixture gates and uses the synthetic drill alongside it.
            $start = New-Object Diagnostics.ProcessStartInfo
            $start.FileName = Join-Path $PSHOME 'powershell.exe'
            $start.Arguments = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "{0}" -FixtureRoot "{1}" -FixtureApprovalSha256 {2} -Trigger manual -NowUtc 2026-12-02T12:00:00Z' -f $pubDriver, $caseRoot, $pin
            $start.UseShellExecute = $false
            $start.CreateNoWindow = $true
            $start.RedirectStandardOutput = $true
            $child = [Diagnostics.Process]::Start($start)
            try {
                $expectedRunId = '{0}-{1}' -f $child.Id, $child.StartTime.ToUniversalTime().Ticks
                $manualOutput = $child.StandardOutput.ReadToEnd()
                $child.WaitForExit()
                Assert-Case 'F52 manual child exits successfully' ($child.ExitCode -eq 0)
            } finally { $child.Dispose() }
            $manualLines = @($manualOutput.TrimEnd([char]13, [char]10) -split '\r?\n')
            Assert-Case 'F52 manual child emits one JSON summary' ($manualLines.Count -eq 1)
            $rMan = ConvertFrom-Json -InputObject $manualLines[0]
            Assert-Case 'F52 manual child publishes at the scheduled instant' (
                $rMan.exit -eq 0 -and $rMan.step -ceq 'P2' -and $rMan.phase -ceq 'P' -and
                $rMan.trigger -ceq 'manual' -and $rMan.published -eq 1 -and $rMan.stamp -ceq $rPre.stamp -and
                $rMan.version -ceq $rMan.stamp -and $null -eq $rMan.PSObject.Properties['skipped'])
            $manualManifest = Get-Content -LiteralPath (Join-Path $backup "versions/$($rMan.version)/manifest.json") -Raw | ConvertFrom-Json
            Assert-Case 'F52 manual child manifest records the approval digest' ($manualManifest.approvalSha256 -ceq $pin)
            Assert-Case 'F52 manual runId matches observed child identity' ($rMan.runId -ceq $expectedRunId)
            Assert-Case 'F52 scheduled and manual identities differ' ($rPre.runId -cne $rMan.runId)
            Assert-Case 'F52 scheduled pre-commit log flags' (
                $rPre.logWritten -eq 0 -and $rPre.logWriteFailed -eq 1 -and $rPre.logMissing -eq 1)
            $recPre = Get-Ws3Reconciliation $backup $rPre.runId 'scheduled'
            Assert-Case 'F52 bound scheduled reconciliation' (
                $recPre.published -eq 0 -and $recPre.logMissing -eq 1 -and $recPre.ownership -ceq 'verified')
            $recUnbound = Get-Ws3Reconciliation $backup '' 'scheduled'
            Assert-Case 'F52 unbound scheduled reconciliation' (
                $recUnbound.published -ceq 'unknown' -and $recUnbound.ownership -ceq 'undetermined')

            # F52 post-W10 commit with P3 log loss -> (1,1) and 3-axis complete reconciliation
            Set-FixtureFile $note 'f52-change-2'
            $heldLog = [IO.File]::Open($runsPath, 'Open', 'ReadWrite', 'None')
            try {
                $rPost = Invoke-Backup 1 P2 @('-Trigger','scheduled','-NowUtc','2026-12-03T12:00:00Z') -FixturePath $caseRoot -Published 1
            } finally { $heldLog.Dispose() }
            $recPost = Get-Ws3Reconciliation $backup $rPost.runId 'scheduled'
            $recPostUnbound = Get-Ws3Reconciliation $backup '' ''
            Assert-Case 'F52 post-W10 P3 log loss reconciles published=1 snapshotValid=1 restoreComplete=1' (
                $rPost.logWritten -eq 0 -and $rPost.logWriteFailed -eq 1 -and $rPost.logMissing -eq 1 -and
                $rPost.approvalSha256 -ceq $pin -and $recPost.published -eq 1 -and $recPost.logMissing -eq 1 -and
                $recPost.ownership -ceq 'verified' -and $recPost.snapshotValid -eq 1 -and $recPost.restoreComplete -eq 1 -and
                $recPostUnbound.published -ceq 'unknown' -and $null -eq $recPostUnbound.version)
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

        foreach ($publish in 0,1) {
            foreach ($scenario in 'valid','cached','fresh') {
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
                    [IO.File]::WriteAllText($approval, (ConvertTo-Json $policy -Depth 8), $utf8)
                    $heldDir = Join-Path $backup "versions/$heldStamp"
                    $oldDir = Join-Path $backup "versions/$oldStamp"
                    $invalid = Join-Path $backup 'versions/20261212T120000Z'
                    Copy-Item (Join-Path $backup 'versions/20261210T120000Z') $invalid -Recurse
                    $probe.historyFaults['20261212T120000Z'] = @{ admissionFailures = 1 }
                    if ($scenario -ne 'valid') {
                        if ($scenario -eq 'cached') {
                            $mp = Join-Path $oldDir 'manifest.json'
                            [IO.File]::WriteAllText($mp, (' ' * ($policy.limits.maxManifestBytes + 1)), $utf8)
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
                    $fault = [int]($scenario -ne 'valid')
                    $r = Invoke-Backup (9 * $fault) P2 @('-Trigger','manual','-NowUtc','2026-12-31T12:00:00Z') -Published $publish
                    $row = Get-Content (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
                    Assert-Case "F49c $scenario published=$publish exact hold and child accounting" (
                        $r.heldVersions -eq 1 -and $r.heldOverdue -eq 0 -and $r.admissionFailures -eq 0 -and
                        $r.pruned -eq (1-$fault) -and $r.overdue -eq $fault -and $r.capExceeded -eq $fault -and
                        $row.capExceeded -eq $fault -and $row.published -eq $publish -and $row.exit -eq $r.exit -and
                        $row.pruned -eq $r.pruned -and $row.overdue -eq $r.overdue -and
                        $row.approvalSha256 -ceq (Get-FileHash $approval).Hash.ToLowerInvariant() -and
                        (Get-BackupSnapshot $heldDir) -ceq $hs -and (Get-BackupSnapshot $invalid) -ceq $ix -and
                        (Get-BackupSnapshot $keptDir) -ceq $ks -and
                        (Get-BackupSnapshot $oldDir) -ceq $(if ($fault) { $os } else { 'absent' }) -and
                        (-not $fault -or ($r.pruneInvalidCheck -ceq 'capExceeded' -and $r.pruneInvalidStamp -ceq $oldStamp)) -and
                        @($probe.calls -like "P2|True|*$oldStamp*").Count -eq [int]($scenario -ne 'cached'))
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
                    foreach ($day in '2026-11-24','2026-11-25','2026-11-26','2026-12-10') {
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
                    $pin = (Get-FileHash $approval).Hash.ToLowerInvariant()
                    Assert-Case "F53(c) candidate 2 $failure published=$publish disk stdout and attributed lines" (
                        $r.pruned -eq $pruned -and $r.overdue -eq (3-$pruned) -and $r.approvalSha256 -ceq $pin -and
                        $r.logWritten -eq (1-$lost) -and $r.logWriteFailed -eq $lost -and $r.logMissing -eq $lost -and
                        -not [IO.Directory]::Exists((Join-Path $versions '20261126T120000Z')) -and
                        [IO.Directory]::Exists($second) -eq ($pruned -eq 1) -and
                        (Get-BackupSnapshot $last) -ceq $lastSnapshot -and $delta.Count -eq (2-$lost) -and
                        $delta[0] -ceq "pruned 20261126T120000Z $($r.runId) manual")
                    if (-not $lost) {
                        $row = $delta[1] | ConvertFrom-Json
                        Assert-Case "F53(c) candidate 2 $failure published=$publish P3" (
                            $row.runId -ceq $r.runId -and $row.exit -eq 1 -and $row.published -eq $publish -and
                            $row.pruned -eq $pruned -and $row.overdue -eq (3-$pruned) -and $row.approvalSha256 -ceq $pin)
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
                    [void](Invoke-Backup 6 P2 @('-Trigger','manual','-NowUtc','2026-12-10T12:00:00Z') -Published 1)
                    $old = Join-Path $backup 'versions/20261125T120000Z'
                    $recent = Join-Path $backup 'versions/20261210T120000Z'
                    $oldSnapshot = Get-BackupSnapshot $old
                    $recentSnapshot = Get-BackupSnapshot $recent
                    if ($scenario -ceq 'held-copy') {
                        $policy = Get-Content $approval -Raw | ConvertFrom-Json
                        $policy.revocations.blockedVersions = @('20261125T120000Z')
                        [IO.File]::WriteAllText($approval, (ConvertTo-Json $policy -Depth 8), $utf8)
                    }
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
                        $restored = & $pubDrill -FixtureRoot $caseRoot -FixtureApprovalSha256 $pin -Version $old -ValidateOnly | ConvertFrom-Json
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

        # 7. F55 Publication Eligibility Matrix: F55(a), F55(c), F55(g), F55(d), F55(b/h) V0->V1->V2->T4
        $caseRoot = New-PubRoot
        try {
            $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
            Write-Policy -MaxFiles 32
            [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z') -FixturePath $caseRoot -Published 1)
            $otherNote = "$workspace/memory/other.md"
            [IO.File]::Delete((Join-Path $source $note))
            Set-FixtureFile $otherNote 'unbacked-0'
            $compareLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$comparison = Read-Source $Path').LineNumber
            $global:Ws3F55a = @{ target = $otherNote; full = (Join-Path $source $otherNote); n = 0 }
            $bp = Set-PSBreakpoint -Script $backupScript -Line $compareLine -Action {
                $st = $global:Ws3F55a
                if ($Path -ceq $st.target) { $st.n++; [IO.File]::WriteAllText($st.full, "unbacked-$($st.n)") }
            }
            try {
                $r55a = Invoke-Backup 6 P2 @('-Trigger','manual','-NowUtc','2026-12-02T12:00:00Z') -FixturePath $caseRoot -Published 1
            } finally {
                Remove-PSBreakpoint -Breakpoint $bp
                Remove-Variable -Name Ws3F55a -Scope Global -ErrorAction SilentlyContinue
            }
            Assert-Case 'F55(a) unbacked changing note at new path supplies 0 old notes and records <notes-any>' (
                $r55a.fallbackSupplied -eq 0 -and $r55a.unrestorableRequiredCount -eq 1 -and
                $r55a.unrestorableRequired[0] -ceq '<notes-any>')
        } finally { Remove-PubRoot $caseRoot }

        # F55(c) & F55(g): sole vanished note fails (3,0) at W5; changing sole note deleted before C7 drops eligibility; vanished p + stable q publishes (6,1)
        $caseRoot = New-PubRoot
        try {
            $fixture = $caseRoot; $source = Join-Path $caseRoot 'source'; $backup = Join-Path $caseRoot 'backup'; $approval = Join-Path $caseRoot 'approvals.json'
            Write-Policy -MaxFiles 32
            [void](Invoke-Backup 0 P2 @('-Trigger','manual','-NowUtc','2026-12-01T12:00:00Z') -FixturePath $caseRoot -Published 1)
            $firstLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$first = Read-Source $Path').LineNumber
            $lateLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$late = Get-Inventory').LineNumber
            $compareLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$comparison = Read-Source $Path').LineNumber

            # Sole note vanishes during capture -> (3,0) at W5
            $bp1 = Set-PSBreakpoint -Script $backupScript -Line $firstLine -Action {
                if ($Path -clike '*/memory/*') { [IO.File]::Delete((Join-Path $source $Path)) }
            }
            try {
                $r55cSole = Invoke-Backup 3 W5 @('-Trigger','manual','-NowUtc','2026-12-02T12:00:00Z') -FixturePath $caseRoot -Published 0
                Assert-Case 'F55(c) sole vanished note stops (3,0) at W5' ($r55cSole.published -eq 0 -and (Assert-CleanPendingAndBalancedClaims $backup))
            } finally { Remove-PSBreakpoint -Breakpoint $bp1 }

            # Changing sole note disappears right before C7 -> fallbackNotePaths filtered to empty, publishes (6,1) with <notes-any>
            Set-FixtureFile $note 'present-start'
            $global:Ws3F55c = @{ target = $note; full = (Join-Path $source $note); n = 0 }
            $hooks = @()
            $hooks += Set-PSBreakpoint -Script $backupScript -Line $compareLine -Action {
                $st = $global:Ws3F55c
                if ($Path -ceq $st.target) { $st.n++; [IO.File]::WriteAllText($st.full, "chg-$($st.n)") }
            }
            $hooks += Set-PSBreakpoint -Script $backupScript -Line $lateLine -Action {
                [IO.File]::Delete($global:Ws3F55c.full)
            }
            try {
                $r55cLate = Invoke-Backup 6 P2 @('-Trigger','manual','-NowUtc','2026-12-02T12:01:00Z') -FixturePath $caseRoot -Published 1
                $m55c = Get-Content -LiteralPath (Join-Path $backup "versions/$($r55cLate.version)/manifest.json") -Raw | ConvertFrom-Json
                Assert-Case 'F55(c) changing note absent at C7 clears fallbackNotePaths and supplies 0 old notes' (
                    @($m55c.fallbackNotePaths).Count -eq 0 -and $r55cLate.fallbackSupplied -eq 0 -and
                    $r55cLate.unrestorableRequired[0] -ceq '<notes-any>')
            } finally {
                foreach ($hk in $hooks) { if ($hk) { Remove-PSBreakpoint -Breakpoint $hk } }
                Remove-Variable -Name Ws3F55c -Scope Global -ErrorAction SilentlyContinue
            }

            # F55(g): note p vanishes on read, recreated before C7, sibling note q stable -> (6,1), 0 fallback, p absent
            Set-FixtureFile $note 'reappear-p'
            $qNote = "$workspace/memory/q.md"
            Set-FixtureFile $qNote 'stable-q'
            $global:Ws3F55g = @{ p = $note; full = (Join-Path $source $note) }
            $hooks = @()
            $hooks += Set-PSBreakpoint -Script $backupScript -Line $firstLine -Action {
                if ($Path -ceq $global:Ws3F55g.p -and [IO.File]::Exists($global:Ws3F55g.full)) {
                    [IO.File]::Delete($global:Ws3F55g.full)
                }
            }
            $hooks += Set-PSBreakpoint -Script $backupScript -Line $lateLine -Action {
                [IO.File]::WriteAllText($global:Ws3F55g.full, 'reappeared-before-c7')
            }
            try {
                $r55g = Invoke-Backup 6 P2 @('-Trigger','manual','-NowUtc','2026-12-02T12:02:00Z') -FixturePath $caseRoot -Published 1
                $v55g = Join-Path $backup "versions/$($r55g.version)"
                $m55g = Get-Content -LiteralPath (Join-Path $v55g 'manifest.json') -Raw | ConvertFrom-Json
                Assert-Case 'F55(g) vanished-then-recreated note excluded from payload and fallback eligibility while stable q publishes' (
                    $r55g.unrestorableRequiredCount -eq 0 -and $r55g.fallbackSupplied -eq 0 -and
                    @($m55g.fallbackNotePaths).Count -eq 0 -and $m55g.skipped[0].reason -ceq 'vanished' -and
                    -not [IO.File]::Exists((Join-Path $v55g "payload/$note")) -and
                    [IO.File]::Exists((Join-Path $v55g "payload/$qNote")))
            } finally {
                foreach ($hk in $hooks) { if ($hk) { Remove-PSBreakpoint -Breakpoint $hk } }
                Remove-Variable -Name Ws3F55g -Scope Global -ErrorAction SilentlyContinue
            }
        } finally { Remove-PubRoot $caseRoot }

        # F55(d) & F55(b/h): V0 -> V1 (proven byte change, fallbackSupplied=1) -> V2 (3 I/O errors, fallbackNotePaths=[], unrestorableRequired=['<notes-any>']) -> T4 repeat (6,0)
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
                    $rV2.unrestorableRequiredCount -eq 1 -and $rV2.unrestorableRequired[0] -ceq '<notes-any>')

                $rT4 = Invoke-Backup 6 P2 @('-Trigger','manual','-NowUtc','2026-12-04T12:00:00Z') -FixturePath $caseRoot -Published 0
                Assert-Case 'F55(h) T4 repeated V2 state within 7 days skips duplicate publication (6,0)' (
                    $rT4.published -eq 0 -and @(Get-ChildItem -LiteralPath (Join-Path $backup 'versions') -Directory -Force).Count -eq 3)
            } finally {
                if ($null -ne $global:Ws3F55h.lock) { $global:Ws3F55h.lock.Dispose() }
                foreach ($hk in $hooks) { if ($hk) { Remove-PSBreakpoint -Breakpoint $hk } }
                Remove-Variable -Name Ws3F55h -Scope Global -ErrorAction SilentlyContinue
            }
        } finally { Remove-PubRoot $caseRoot }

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

            # W7 (captured + skips) > maxFiles -> (8,0) capExceeded=1
            $bp = Set-PSBreakpoint -Script $backupScript -Line ($w7Line + 1) -Action {
                $skips.Add([ordered]@{ path = 'team-memory.json'; reason = 'vanished'; attempts = 1 })
            }
            try {
                Set-FixtureFile $note 'note-w7c'
                $rW7Count = Invoke-Backup 8 W7 @('-Trigger','manual','-NowUtc','2026-12-01T12:03:00Z') -FixturePath $caseRoot -Published 0
                Assert-Case 'F53(c) W7 files+skipped > maxFiles fails (8,0) capExceeded=1' (
                    $rW7Count.capExceeded -eq 1 -and (Assert-CleanPendingAndBalancedClaims $backup))
            } finally { Remove-PSBreakpoint -Breakpoint $bp }

            # W7 post-write grow-during-read (8,0, capExceeded=1) vs W7 in-bound hash mismatch (8,0, capExceeded=0)
            $w7OpenLine = @(Select-String -LiteralPath $backupScript -SimpleMatch '$manifestStream = [IO.File]::Open($manifestPath')[0].LineNumber
            foreach ($w7Mode in 'grow','mismatch') {
                $global:Ws3GrowMode = $w7Mode
                $global:Ws3Fired = $false
                $global:Ws3GatesPath = Join-Path $pubBin 'WS3-Gates.ps1'
                $global:Ws3ChunkLn = $chunkLine
                $global:Ws3DynBp = $null
                $bp = Set-PSBreakpoint -Script $backupScript -Line $w7OpenLine -Action {
                    $global:Ws3DynBp = Set-PSBreakpoint -Script $global:Ws3GatesPath -Line $global:Ws3ChunkLn -Action {
                        if (-not $global:Ws3Fired) {
                            $global:Ws3Fired = $true
                            $fs = [IO.File]::Open($manifestPath, 'Open', 'Write', [IO.FileShare]::ReadWrite)
                            try {
                                if ($global:Ws3GrowMode -ceq 'grow') {
                                    $fs.Position = $fs.Length
                                    $pad = [byte[]]::new(9000)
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
            foreach ($w8Case in 'walk-overflow','w8-grow','pubset-file-cap','pubset-byte-cap','pubset-mismatch','f24-missing-log') {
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
                $global:Ws3ChunkLn = $chunkLine
                $global:Ws3DynBp = $null
                $hooks = @()
                if ($w8Case -in 'walk-overflow','f24-missing-log') {
                    $hooks += Set-PSBreakpoint -Script $backupScript -Line ($w8Line + 1) -Action {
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
                                    $pad = [byte[]]::new(128)
                                    $fs.Write($pad, 0, $pad.Length)
                                    $fs.Flush($true)
                                } finally { $fs.Dispose() }
                                if ($global:Ws3DynBp) { Remove-PSBreakpoint -Breakpoint $global:Ws3DynBp; $global:Ws3DynBp = $null }
                            }
                        }
                    }
                } else {
                    $hooks += Set-PSBreakpoint -Script $backupScript -Line $pubSetLine -Action {
                        switch ($global:Ws3W8Case) {
                            'pubset-file-cap' { [IO.File]::WriteAllText((Join-Path $payload $global:Ws3W8Extra), 'extra') }
                            'pubset-byte-cap' { [IO.File]::WriteAllText((Join-Path $payload $global:Ws3W8Note), ('B' * 80)) }
                            'pubset-mismatch' { [IO.File]::WriteAllText((Join-Path $payload $global:Ws3W8Note), 'NOTE-W8!') }
                        }
                    }
                }
                $isCap = $w8Case -in 'walk-overflow','w8-grow','pubset-file-cap','pubset-byte-cap'
                $expCode = if ($isCap) { 8 } else { 9 }
                try {
                    $rW8 = Invoke-Backup $expCode W8 @('-Trigger','scheduled','-NowUtc','2026-12-01T12:05:00Z') -FixturePath $caseRoot -Published 0
                } finally {
                    foreach ($hk in $hooks) { if ($hk) { Remove-PSBreakpoint -Breakpoint $hk } }
                    if ($global:Ws3DynBp) { Remove-PSBreakpoint -Breakpoint $global:Ws3DynBp; $global:Ws3DynBp = $null }
                }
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
                $global:Ws3ChunkLn = $chunkLine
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
                                    $pad = [byte[]]::new(9000)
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
            try {
                $probe.calls.Clear()
                $rComp = Invoke-Backup 9 W9 @('-Trigger','scheduled','-NowUtc','2026-12-02T12:00:00Z') -FixturePath $caseRoot -Published 0
                $p3Comp = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
                Assert-Case 'F53(c) W9 composite maxTotalBytes overrun with exact missingRequiredPaths rejected (9,0) with zero second calls' (
                    $rComp.capExceeded -eq 1 -and $rComp.admissionFailures -eq 0 -and $rComp.approvalInputInvalid -eq 0 -and
                    $p3Comp.exit -eq 9 -and $p3Comp.capExceeded -eq 1 -and $p3Comp.approvalSha256 -ceq $pin -and
                    @($probe.calls | Where-Object { $_.StartsWith('W9|') }).Count -eq 1 -and
                    (Get-BackupSnapshot (Join-Path $backup 'versions')) -ceq $verSnap -and
                    (Assert-CleanPendingAndBalancedClaims $backup))
            } finally { Remove-PSBreakpoint -Breakpoint $bp }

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

try {
    foreach ($script in $backupScript, $PSCommandPath) {
        $tokens = $null
        $errors = $null
        [void][Management.Automation.Language.Parser]::ParseFile($script, [ref]$tokens, [ref]$errors)
        Assert-Case 'PS5.1 parser' ($errors.Count -eq 0)
    }
    if ($AuthorityOnly) { Test-CaptureLimits; Test-Authority; Test-Publication }
    else { Test-InventoryCapacity }
    if ($InventoryOnly -or $AuthorityOnly) {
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
    Write-Approvals
    $r = Invoke-Backup 3 R3
    Assert-Case F1 ($r.sourceBodyOpens -eq 0 -and (Get-BackupSnapshot) -eq 'absent')
    Set-FixtureFile $note 'Synthetic approved note.'
    [IO.File]::Delete((Join-Path $source $team))
    Write-Approvals
    $r = Invoke-Backup 3 R3
    Assert-Case F2 ($r.sourceBodyOpens -eq 0 -and (Get-BackupSnapshot) -eq 'absent')

    Set-FixtureFile $team '{broken'
    Write-Approvals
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
            $lines = @(& "$PSHOME\powershell.exe" -NoProfile -NonInteractive -File $probe.backupScript -FixtureRoot $probe.fixture -FixtureApprovalSha256 $probe.approvalPin -Trigger $trigger)
            $probe.children += @{ trigger = $trigger; exitCode = $LASTEXITCODE; lines = $lines }
        }
    }
    try {
        $r = Invoke-Backup 3 W4 @('-Trigger', 'manual')
    } finally {
        Remove-PSBreakpoint -Breakpoint $p3Breakpoint
        Remove-Variable -Name Ws3FixtureP3Probe -Scope Global
    }
    Assert-Case 'W1 creates run.lock' ([IO.File]::Exists($lockPath))
    Assert-Case F3 ($r.captureWrites -eq 0 -and $r.logWritten -eq 1 -and
        @(Get-Content -LiteralPath $runsPath).Count -eq 1 -and
        @(Get-ChildItem -LiteralPath (Join-Path $backup 'pending')).Count -eq 0)
    Assert-Case 'P3 overlaps both backup entry points' ($p3Probe.children.Count -eq 2)
    foreach ($child in $p3Probe.children) {
        Assert-Case 'P3 contender emits one summary' ($child.lines.Count -eq 1)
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
    Write-Approvals
    $before = Get-BackupSnapshot
    $r = Invoke-Backup 3 R3
    Assert-Case F4 ($r.sourceBodyOpens -eq 0 -and (Get-BackupSnapshot) -ceq $before)
    Set-FixtureFile $standing 'Synthetic standing memory.'

    $requiredFolder = Join-Path $source "workspaces/$($ids[1])/memory"
    [IO.Directory]::Delete($requiredFolder)
    Write-Approvals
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
    Write-Approvals
    $logFolder = Join-Path $source "$workspace/memory/log"
    [void][IO.Directory]::CreateDirectory($logFolder)
    Write-Approvals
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
        Write-Approvals
        $r = Invoke-Backup 0 R4
        Assert-Case 'R1 unrelated directory ADS ignored' ($r.sourceBodyOpens -eq 24 -and (Get-BackupSnapshot) -ceq $before)
    } finally { [IO.Directory]::Delete($excludedDir) }

    Set-FixtureFile "$workspace/memory/excluded.txt" 'Synthetic excluded file.'
    Write-Approvals
    $r = Invoke-Backup 6 R4
    Assert-Case 'R1 off allowlist' ($r.offAllowlist -eq 1 -and $r.sourceBodyOpens -eq 24)
    [IO.File]::Delete((Join-Path $source "$workspace/memory/excluded.txt"))

    $unknown = 'workspaces/00000000-0000-0000-0000-000000000000'
    Set-FixtureFile "$unknown/MEMORY.md" 'password: !'
    Write-Approvals
    $r = Invoke-Backup 6 R4
    Assert-Case 'F6 dry-run' ($r.unknownWorkspaces -eq 1 -and $r.sourceBodyOpens -eq 24)
    [IO.Directory]::Delete((Join-Path $source $unknown), $true)

    $excluded = @('config.json', 'config.json.bak.1', '.env', '.env.local', 'hook-tokens/x', 'providers/x',
        'sessions.json', 'x.db', 'x.db-wal', 'x.db-shm', 'x.db-journal', 'x.db3', 'checkpoints/x',
        'x.pem', 'id_ed25519', 'memory-journal/x')
    foreach ($path in $excluded) { Set-FixtureFile $path 'password: !' }
    Write-Approvals
    $r = Invoke-Backup 0 R4
    Assert-Case F7 ($r.sourceBodyOpens -eq 24 -and $r.gate.total -eq 0)

    Set-FixtureFile "$workspace/memory/log/normal.md" 'Synthetic log.'
    foreach ($base in "$workspace/memory", "$workspace/memory/log") {
        foreach ($path in $excluded) { Set-FixtureFile "$base/$path.md" 'password: !' }
        Set-FixtureFile "$base/a.db/n.md" 'password: !'
    }
    Write-Approvals
    $r = Invoke-Backup 6 R4
    Assert-Case 'F8 dry-run' ($r.deniedInScope -gt 0 -and $r.sourceBodyOpens -eq 26 -and $r.gate.total -eq 0)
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
    foreach ($positive in $positives) {
        Set-FixtureFile $note $positive
        Write-Approvals
        $r = Invoke-Backup 2 R4
        Assert-Case 'F9 dry-run note' ($r.captureWrites -eq 0 -and $r.gate.total -gt 0)
    }
    Set-FixtureFile $note 'Synthetic approved note.'
    foreach ($positive in '{"token":"!"}', '{"to\u006ben":"!"}', '{"value":"\u0041KIAABCDEFGHIJKLMNOP"}', '{"token":"!"') {
        Set-FixtureFile $team $positive
        Write-Approvals
        $r = Invoke-Backup 2 R4
        Assert-Case 'F9 dry-run team JSON' ($r.captureWrites -eq 0 -and $r.sourceBodyOpens -eq 1)
    }
    Set-FixtureFile $team '{"group":{"":{"note":"synthetic"}'
    Write-Approvals
    $r = Invoke-Backup 3 R4
    Assert-Case 'Malformed JSON under empty key fails closed' ($r.captureWrites -eq 0)
    Set-FixtureFile $team '{"group":{"":{"to\u006ben":"!"}}}'
    Write-Approvals
    $r = Invoke-Backup 2 R4
    Assert-Case 'Escaped credential under empty key fails closed' ($r.captureWrites -eq 0 -and $r.sourceBodyOpens -eq 1)
    Set-FixtureFile $team '{"fixture":true}'

    foreach ($sample in 'token = }', 'token: ]', 'token: )', 'token: ")') {
        Set-FixtureFile $note $sample
        Write-Approvals
        $r = Invoke-Backup 2 R4
        Assert-Case 'K7 bare closer' ($r.gate.K7 -eq 1 -and $r.gate.errors -eq 0 -and $r.captureWrites -eq 0)
    }
    foreach ($sample in '"token": )', '"token": }', '"token" = }', '{token: }', '(token: )', '[token: ]') {
        Set-FixtureFile $note $sample
        Write-Approvals
        $r = Invoke-Backup 0 R4
        Assert-Case 'K7 quoted key and inline closer' ($r.gate.K7 -eq 0 -and $r.gate.errors -eq 0)
    }
    Set-FixtureFile $team '{"token":")"}'
    Write-Approvals
    $r = Invoke-Backup 2 W4 @('-Trigger', 'manual')
    Assert-Case 'K7 JSON closer rejected before staging' ($r.gate.K7 -eq 1 -and $r.sourceBodyOpens -eq 1 -and
        $r.captureWrites -eq 0 -and @(Get-ChildItem -LiteralPath (Join-Path $backup 'pending')).Count -eq 0)
    Set-FixtureFile $team '{"to\u006ben":")"}'
    Write-Approvals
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
    Write-Approvals
    $r = Invoke-Backup 0 R4
    Assert-Case 'F10 dry-run' ($r.gate.total -eq 0)
    Assert-Case 'F25 dry-run with log' ($r.candidateDirs -eq 22)
    [IO.Directory]::Delete((Join-Path $source "$workspace/memory/log"), $true)
    Write-Approvals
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
    Write-Approvals
    $r = Invoke-Backup 2 R2
    Assert-Case F21 ($r.sourceBodyOpens -eq 0 -and $r.logWritten -eq 0)
    [IO.File]::Delete((Join-Path $source $badName))
    Write-Approvals
    $before = Get-BackupSnapshot
    $r = Invoke-Backup 0 R4
    Assert-Case F22 ($r.guard5 -ceq 'notEvaluated' -and (Get-BackupSnapshot) -ceq $before)

    Set-FixtureFile $note ('Bearer ' + ('abcdefghij' * 3))
    Write-Approvals
    $r = Invoke-Backup 2 R4
    Assert-Case F23 ($r.gate.S4 -gt 0 -and $r.gate.K4 -eq 0)
    [IO.File]::WriteAllBytes((Join-Path $source $note), [byte[]]@(0xFF))
    Write-Approvals
    $r = Invoke-Backup 8 W4 @('-Trigger', 'scheduled')
    Assert-Case F34 ($r.logWritten -eq 1 -and @(Get-ChildItem -LiteralPath (Join-Path $backup 'pending')).Count -eq 0)

    Set-FixtureFile $note 'Clean synthetic body.'
    Set-FixtureFile "$workspace/memory/log/y.md" 'Synthetic log.'
    foreach ($path in 'threads/t.md', 'a/b.md', 'a/log/d.md', 'log/z/c.md') {
        Set-FixtureFile "$workspace/memory/$path" 'password: !'
    }
    Write-Approvals
    $r = Invoke-Backup 0 R4
    Assert-Case 'F38 dry-run' ($r.excludedDepth.threads -eq 1 -and $r.excludedDepth.other -eq 2 -and
        $r.sourceBodyOpens -eq 26 -and $r.gate.total -eq 0)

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
    $r = Invoke-Backup 9 W9 @('-Trigger', 'manual') -RejectDrill
    Assert-Case 'F32 synthetic residue' ($r.foreignPending -eq 2 -and -not [IO.Directory]::Exists($pending) -and
        [IO.Directory]::Exists($unclaimed) -and [IO.Directory]::Exists($foreignPending))
    Assert-Case 'F33 synthetic residue' ($r.foreignDrill -eq 1 -and -not [IO.Directory]::Exists($ownedDrill) -and
        [IO.Directory]::Exists($foreignDrill))
    $before = Get-BackupSnapshot

    Set-FixtureFile $team '{"token":"","password":null,"api_key":"<redacted>","credential":[],"auth_token":{},"max_tokens":4096}'
    Set-FixtureFile $note ('secret: none' + [char]10 + 'token = [REDACTED]' + [char]10 +
        'api_key = <placeholder>' + [char]10 + 'password: ***' + [char]10 +
        'openai_max_token = 1024' + [char]10 + 'max-token: 512')
    Write-Approvals
    $r = Invoke-Backup 0 R4
    Assert-Case 'F48 dry-run' ($r.gate.total -eq 0)

    Set-FixtureFile $note 'exact'
    $other = "$workspace/memory/other.md"
    Set-FixtureFile $other 'other'
    Write-Approvals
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
    Write-Approvals -LowercaseDigest
    $r = Invoke-Backup 0 R4
    Assert-Case 'F53 lowercase SHA-256 spelling' ($r.admissionFailures -eq 0 -and $r.sourceBodyOpens -eq 28)
    $parsed = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($approval))
    $entry = $parsed.files | Where-Object path -CEQ $other
    $entry.bytes++
    [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $parsed -Depth 5), $utf8)
    $r = Invoke-Backup 2 R4
    Assert-Case 'F53 same SHA-256 wrong length' ($r.admissionFailures -eq 1 -and $r.captureWrites -eq 0)
    Write-Approvals
    foreach ($control in 'exact-at-other-path', 'unapproved-prose', 'one-byte-change') {
        Set-FixtureFile $note 'exact'
        Set-FixtureFile $other 'other'
        switch ($control) {
            'exact-at-other-path' { Set-FixtureFile $other 'exact' }
            'unapproved-prose' { Set-FixtureFile $note 'Unapproved synthetic prose.' }
            'one-byte-change' { Set-FixtureFile $note 'exacT' }
        }
        $r = Invoke-Backup 2 R4
        Assert-Case 'F53 dry-run changed tuple' ($r.admissionFailures -eq 1 -and $r.captureWrites -eq 0)
    }
    Write-Approvals @($note)
    $r = Invoke-Backup 2 R2 @('-DryRun', '-NamesOnly')
    Assert-Case 'F53 missing name' ($r.admissionFailures -eq 1 -and $r.sourceBodyOpens -eq 0)
    $r = Invoke-Backup 2 R2 @('-Trigger', 'scheduled')
    Assert-Case 'F51 pre-lock scheduled rejection' ($r.logWritten -eq 0 -and $r.logMissing -eq 1 -and
        $r.sourceBodyOpens -eq 0 -and $r.trigger -ceq 'scheduled' -and (Get-BackupSnapshot) -ceq $before)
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
        Write-Approvals
        $global:Ws3FixtureComparison.limit = 3
        $r = Invoke-Backup 9 W9 @('-Trigger', 'manual', '-NowUtc', '2026-12-31T12:00:00Z') -RejectDrill
        $run = Get-Content -LiteralPath (Join-Path $backup 'runs.log') -Tail 1 | ConvertFrom-Json
        Assert-Case 'F11 retry changed unapproved buffers without staging' (
            $global:Ws3FixtureComparison.changes -eq 3 -and $r.attempts -eq 16 -and
            $r.admissionFailures -eq 2 -and $r.captureWrites -eq 14 -and $r.skippedCount -eq 1 -and
            $run.skipped[0] -ceq "$note|changing-after-3-attempts|3" -and $run.runId -ceq $r.runId -and
            $r.stamp -ceq '20261231T120000Z')
        Assert-Case 'P3 class counts exclude skipped Note' ($run.classCounts.standing -eq 10 -and
            $run.classCounts.notes -eq 1 -and $run.classCounts.logs -eq 1 -and $run.classCounts.team -eq 1 -and
            $run.skipped.Count -eq 1 -and $run.skipped[0] -ceq "$note|changing-after-3-attempts|3")
        Assert-Case 'W3 and P3 release staging and lock' (
            @(Get-ChildItem -LiteralPath (Join-Path $backup 'pending') -Force).Count -eq 2 -and
            (Test-Path -LiteralPath $foreignPending) -and (Test-Path -LiteralPath $unclaimed) -and
            @(Get-ChildItem -LiteralPath (Join-Path $backup 'versions') -Force).Count -eq 0)
        $lockProbe = [IO.File]::Open((Join-Path $backup 'run.lock'), 'Open', 'Read', 'None')
        $lockProbe.Dispose()

        [IO.File]::WriteAllBytes($notePath, [byte[]]@(0xFF))
        $global:Ws3FixtureComparison.changes = 0
        $global:Ws3FixtureComparison.limit = 1
        Write-Approvals @($note)
        $approved = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($approval))
        $validBytes = $utf8.GetBytes('clean variant 1')
        $sha = [Security.Cryptography.SHA256]::Create()
        try { $validHash = [BitConverter]::ToString($sha.ComputeHash($validBytes)).Replace('-', '') }
        finally { $sha.Dispose() }
        $approved.files += [pscustomobject]@{ path = $note; sha256 = $validHash; bytes = $validBytes.Length }
        [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $approved -Depth 5), $utf8)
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
        Write-Approvals
        $r = Invoke-Backup 9 W9 @('-Trigger', 'scheduled') -RejectDrill
        Assert-Case 'F12 late file counted without capture' ($r.addedDuringRun -eq 1 -and
            $r.sourceBodyOpens -eq 28 -and $r.captureWrites -eq 14 -and $r.admissionFailures -eq 0)
        Assert-Case 'W3 claim and C4 staged bytes and directory set' ($global:Ws3LateFixture.claimOpen -and
            $global:Ws3LateFixture.matches -eq 14 -and $global:Ws3LateFixture.dirsMatch)
    } finally {
        Remove-PSBreakpoint -Breakpoint $hook
        Remove-Variable -Name Ws3LateFixture -Scope Global
    }

    Write-Approvals
    Set-FixtureFile $team '{"fixture":"unapproved"}'
    $r = Invoke-Backup 2 W4 @('-Trigger', 'manual')
    Assert-Case 'F53 normal unapproved buffer prevented before any write' ($r.admissionFailures -eq 1 -and
        $r.sourceBodyOpens -eq 2 -and $r.captureWrites -eq 0 -and $r.logWritten -eq 1)
    Set-FixtureFile $team '{"fixture":true}'
    Write-Approvals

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
    Write-Approvals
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
    Write-Approvals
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
    Write-Approvals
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
    Write-Approvals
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
        Write-Approvals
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
    Write-Approvals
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
    Write-Approvals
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
    Write-Approvals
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
            Write-Approvals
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
                Write-Approvals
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

    foreach ($case in $passes.Keys) { Write-Output "$case $($passes[$case]) passed" }
} finally {
    if ([IO.Directory]::Exists($fixture)) { [IO.Directory]::Delete($fixture, $true) }
}
exit 0
