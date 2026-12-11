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
    Copy-Item (Join-Path $PSScriptRoot '..\WS3-Gates.ps1') $Bin
    $code = [IO.File]::ReadAllText($backupScript)
    $call = '-Manifest $parsedManifest -Staged $stagePath))'
    if ([regex]::Matches($code,[regex]::Escape($call)).Count -ne 1) { throw 'Missing W8 fixture boundary.' }
    $driver = Join-Path $Bin 'Backup-BotMemory.ps1'
    [IO.File]::WriteAllText($driver,$code.Replace($call,'-Manifest $parsedManifest -Staged $stagePath -Policy $policy).ok)'),$utf8)
    # Downstream restore still consumes schema 1. Check actual bytes at the child boundary.
    $child = @'
param($RunLock,$Version,$FallbackVersions,[switch]$ValidateOnly,[switch]$ReadHistory,
    [switch]$VerifyCapturedSubset,$ExpectedParentApprovalSha256,$EligibleFallbackNotePaths,$FixtureRoot,$FixtureApprovalSha256)
$manifest = Get-Content (Join-Path $Version 'manifest.json') -Raw | ConvertFrom-Json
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
    $backupScript = New-CaptureFixtureDriver (Join-Path $fixture 'capture-bin')
    $endLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$late = Get-Inventory').LineNumber
    $firstLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$first = Read-Source $Path').LineNumber
    $compareLine = (Select-String -LiteralPath $backupScript -SimpleMatch '$comparison = Read-Source $Path').LineNumber
    $stagedLine = (Select-String -LiteralPath $backupScript -SimpleMatch 'Assert-RegularFile $target').LineNumber
    foreach ($mode in 'manual','dry') {
        foreach ($case in 'denied','oversized','later denied','later oversized','team denied','team oversized','comparison growth','stage growth','total','retry','skip','torn JSON','torn UTF8','all changing','missing standing','fallback') {
            if ($mode -eq 'dry' -and $case -eq 'stage growth') { continue }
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
                        if ($t.case -ceq 'comparison growth') { [IO.File]::WriteAllText($t.file,('Y' * 17)) }
                        elseif ($t.case -in 'skip','missing standing','fallback' -or ($t.case -eq 'retry' -and $t.n -lt 3) -or ($t.case -like 'later*' -and $t.n -eq 1)) {
                            [IO.File]::WriteAllText($t.file,('test' + $t.n))
                        } elseif ($t.case -like 'torn*' -and $t.n -eq 1) { [IO.File]::WriteAllText($t.file,'{}') }
                    }
                }
                $hooks += Set-PSBreakpoint -Script $backupScript -Line $stagedLine -Action {
                    if ($Path -ceq $global:Ws3CaptureTest.path -and $global:Ws3CaptureTest.case -ceq 'stage growth') {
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
    # Bridge W8 only in the synthetic copy until slice 08 updates the production caller.
    $code = [IO.File]::ReadAllText($backupScript)
    $legacyW8 = '-Manifest $parsedManifest -Staged $stagePath))'
    if ([regex]::Matches($code, [regex]::Escape($legacyW8)).Count -ne 1) {
        throw 'Expected one W8 call to bridge in the synthetic backup.'
    }
    $backupScript = Join-Path $bin 'Backup-BotMemory.ps1'
    [IO.File]::WriteAllText($backupScript, $code.Replace($legacyW8,
        '-Manifest $parsedManifest -Staged $stagePath -Policy $policy).ok)'), $utf8)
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

try {
    foreach ($script in $backupScript, $PSCommandPath) {
        $tokens = $null
        $errors = $null
        [void][Management.Automation.Language.Parser]::ParseFile($script, [ref]$tokens, [ref]$errors)
        Assert-Case 'PS5.1 parser' ($errors.Count -eq 0)
    }
    if ($AuthorityOnly) { Test-CaptureLimits; Test-Authority }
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
