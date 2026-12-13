# Synthetic restore boundary and complete-version checks.
param([switch]$FixtureOnly)
$ErrorActionPreference = 'Stop'
$script = Join-Path (Split-Path $PSScriptRoot -Parent) 'Restore-Drill.ps1'
$root = Join-Path ([IO.Path]::GetTempPath()) ('ws3-restore-fixture-' + [guid]::NewGuid().ToString('N'))
$backup = Join-Path $root 'backup'
$assertions = 0
function Assert-Check([bool]$Condition, [string]$Message) {
    $script:assertions++
    if (-not $Condition) { throw "Assertion $script:assertions failed: $Message" }
}
function Get-FixturePin {
    $path = Join-Path $root 'approvals.json'
    if ([IO.File]::Exists($path)) { return (Get-FileHash -LiteralPath $path).Hash }
    return '0' * 64
}
function Invoke-Drill([string]$Location, [string[]]$Fallback, [switch]$ValidateOnly, [string]$Fixture = $root,
    [string]$Pin = (Get-FixturePin)) {
    $output = @(& $script -FixtureRoot $Fixture -FixtureApprovalSha256 $Pin -Version $Location -FallbackVersions $Fallback -ValidateOnly:$ValidateOnly)
    $exitCode = $LASTEXITCODE
    Assert-Check ($output.Count -eq 1) 'one counts-only JSON summary'
    $receipt = $output[0] | ConvertFrom-Json
    Assert-Check ($exitCode -eq $receipt.exit) 'process and summary exits agree'
    return $receipt
}
function Write-Json([string]$Path, $Value) {
    [IO.File]::WriteAllText($Path, (ConvertTo-Json -InputObject $Value -Depth 20 -Compress), $encoding)
}
function Get-FileRecord([string]$Path, [string]$Tree) {
    $file = Get-Item -LiteralPath (Join-Path $Tree $Path)
    return @{ path=$Path; bytes=$file.Length; sha256=(Get-FileHash -LiteralPath $file.FullName).Hash
        lastWriteUtc='2026-12-01T00:00:00Z' }
}
function Get-ApprovalRecord($Record) {
    return @{ path=$Record.path; bytes=$Record.bytes; sha256=$Record.sha256 }
}
function Assert-Rejected([string]$Counter, [int]$Minimum = 1, [string]$Location = $version, [string]$Fixture = $root, [string[]]$Fallback) {
    $line = (Select-String -LiteralPath $script -SimpleMatch 'if (-not [Ws3RestoreNative]::CreateNewDirectory($target))').LineNumber
    $global:Ws3PrewriteTargets = 0
    $hook = Set-PSBreakpoint -Script $script -Line $line -Action { $global:Ws3PrewriteTargets++ }
    try {
    foreach ($validate in $false,$true) {
    $receipt = Invoke-Drill $Location -Fixture $Fixture -Fallback $Fallback -ValidateOnly:$validate
    Assert-Check ($receipt.exit -eq 9 -and $receipt.phase -ceq 'V' -and $receipt.$Counter -ge $Minimum) "Phase V rejects with $Counter"
    Assert-Check ([IO.File]::ReadAllText($claimsPath) -ceq $initialClaims) 'Phase V failure added no claims'
    Assert-Check (@(Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force).Count -eq 0) 'Phase V failure created no target'
    Assert-Check ($global:Ws3PrewriteTargets -eq 0) "no target creation for $Counter validate=$validate"
    }
    } finally { Remove-PSBreakpoint -Breakpoint $hook; Remove-Variable Ws3PrewriteTargets -Scope Global }
}
try {
    [void][IO.Directory]::CreateDirectory((Join-Path $backup 'versions'))
    [void][IO.Directory]::CreateDirectory((Join-Path $backup 'restore-tests'))
    [IO.File]::WriteAllText((Join-Path $backup 'run.lock'), '')
    . (Join-Path (Split-Path $PSScriptRoot -Parent) 'WS3-Gates.ps1')
    $encoding = [Text.UTF8Encoding]::new($false)
    $approvalData = [ordered]@{schema=2; policyRevision=1; gateProfile=$ws3GateProfile
        limits=@{maxFiles=100; maxMarkdownFileBytes=65536; maxTeamMemoryBytes=65536; maxTotalBytes=1048576; maxManifestBytes=1048576}
        revocations=@{blockedVersions=@(); blockedContentSha256=@()} }
    Write-Json (Join-Path $root 'approvals.json') $approvalData
    $version = Join-Path $backup 'versions\20261201T000000Z'
    $output = @(& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File $script -FixtureRoot $root -FixtureApprovalSha256 (Get-FixturePin) -Version $version)
    $code = $LASTEXITCODE
    Assert-Check ($code -eq 9) 'missing version exits 9'
    Assert-Check ($output.Count -eq 1) 'one JSON summary'
    $result = $output[0] | ConvertFrom-Json
    Assert-Check ($result.exit -eq 9 -and $result.phase -ceq 'V') 'failure occurs in phase V'
    Assert-Check ($result.missingOrMismatch -gt 0 -or $result.reparse -gt 0) 'missing version is counted'
    Assert-Check (-not (Test-Path -LiteralPath (Join-Path $backup 'claims.log'))) 'no claim on V failure'
    Assert-Check (@(Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force).Count -eq 0) 'no target on V failure'
    $output = @(& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File $script -FixtureRoot $root -FixtureApprovalSha256 (Get-FixturePin) -Version 'relative')
    $code = $LASTEXITCODE
    Assert-Check ($code -eq 9 -and $output.Count -eq 1) 'relative version rejected with one summary'
    $result = $output[0] | ConvertFrom-Json
    Assert-Check ($result.offAllowlist -eq 1 -and $result.phase -ceq 'V') 'relative version counted as off allowlist'
    Assert-Check (-not (Test-Path -LiteralPath (Join-Path $backup 'claims.log'))) 'no claim after invalid version'
    . (Join-Path (Split-Path $PSScriptRoot -Parent) 'WS3-Gates.ps1')
    $payload = Join-Path $version 'payload'
    [void][IO.Directory]::CreateDirectory($payload)
    $dirs = [Collections.Generic.List[string]]::new()
    $dirs.Add('workspaces')
    foreach ($id in $ids) {
        $dirs.Add("workspaces/$id")
        $dirs.Add("workspaces/$id/memory")
    }
    $dirs.Sort([StringComparer]::Ordinal)
    foreach ($dir in $dirs) { [void][IO.Directory]::CreateDirectory((Join-Path $payload $dir)) }
    $paths = [Collections.Generic.List[string]]::new()
    $paths.Add('team-memory.json')
    foreach ($id in $ids) { $paths.Add("workspaces/$id/MEMORY.md") }
    $paths.Add("workspaces/$($ids[0])/memory/note.md")
    $paths.Sort([StringComparer]::Ordinal)
    $files = @(); $approved = @()
    foreach ($path in $paths) {
        $content = if ($path -ceq 'team-memory.json') { '{}' } else { 'Synthetic fixture.' }
        $destination = Join-Path $payload $path
        [IO.File]::WriteAllText($destination, $content, [Text.UTF8Encoding]::new($false))
        $item = Get-Item -LiteralPath $destination
        $hash = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash.ToLowerInvariant()
        $files += @{ path=$path; bytes=$item.Length; sha256=$hash; lastWriteUtc='2026-12-01T00:00:00Z' }
        $approved += @{ path=$path; bytes=$item.Length; sha256=$hash }
    }
    $perWorkspace = @{}
    foreach ($id in $ids) { $perWorkspace[$id] = @{ standing=1; notes=[int]($id -ceq $ids[0]); logs=0 } }
    $gateCounts = @{}
    foreach ($key in $gate.Keys) { $gateCounts[$key] = 0 }
    foreach ($key in @('total','errors','deniedInScope','offAllowlist','unknownWorkspaces')) { $gateCounts[$key] = 0 }
    $gateCounts.excludedDepth = @{ threads=0; other=0 }
    $encoding = [Text.UTF8Encoding]::new($false)
    Write-Json (Join-Path $root 'approvals.json') $approvalData
    $manifest = @{ schema=4; createdUtc='20261201T000000Z'; runId='1-1'; trigger='manual'; refresh=$false;
        approvalSha256=(Get-FixturePin).ToLowerInvariant();
        fileCount=12; classCounts=@{standing=10; notes=1; logs=0; team=1}; perWorkspace=$perWorkspace;
        gate=$gateCounts; dirs=@($dirs.ToArray()); files=@($files); skipped=@(); fallbackNotePaths=@();
        unrestorableRequiredCount=0; unrestorableRequired=@(); addedDuringRun=0 }
    [IO.File]::WriteAllText((Join-Path $version 'manifest.json'), ($manifest | ConvertTo-Json -Depth 20 -Compress), $encoding)
    $output = @(& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File $script -FixtureRoot $root -FixtureApprovalSha256 (Get-FixturePin) -Version $version -ValidateOnly)
    $code = $LASTEXITCODE
    Assert-Check ($code -eq 0 -and $output.Count -eq 1) "validate-only exits 0 with one summary: $($output -join ' ')"
    $result = $output[0] | ConvertFrom-Json
    Assert-Check ($result.exit -eq 0 -and $result.files -eq 12 -and $result.verifiedHashes -eq 12 -and $result.dirs -eq 21 -and $result.missingRequired -eq 0) 'validate-only verifies complete fixture'
    Assert-Check (-not (Test-Path -LiteralPath (Join-Path $backup 'claims.log'))) 'validate-only leaves claims absent'
    Assert-Check (@(Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force).Count -eq 0) 'validate-only leaves target absent'
    $output = @(& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File $script -FixtureRoot $root -FixtureApprovalSha256 (Get-FixturePin) -Version $version)
    $code = $LASTEXITCODE
    Assert-Check ($code -eq 0 -and $output.Count -eq 1) "verified copy exits 0 with one summary: $($output -join ' ')"
    $result = $output[0] | ConvertFrom-Json
    Assert-Check ($result.exit -eq 0 -and $result.phase -ceq 'W' -and $result.files -eq 12 -and $result.verifiedHashes -eq 12 -and $result.dirs -eq 21 -and $result.missingRequired -eq 0) 'verified copy checks complete fixture'
    $claims = @([IO.File]::ReadAllLines((Join-Path $backup 'claims.log')))
    Assert-Check ($claims.Count -eq 2 -and $claims[0] -cmatch '^claim (d-\d{8}T\d{6}Z-[0-9a-f]{16})$' -and $claims[1] -ceq ('release ' + $Matches[1])) 'one matching claim and release'
    Assert-Check (@(Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force).Count -eq 0) 'completed scratch folder removed'

    $manifestPath = Join-Path $version 'manifest.json'
    $approvalsPath = Join-Path $root 'approvals.json'
    $claimsPath = Join-Path $backup 'claims.log'
    $initialClaims = [IO.File]::ReadAllText($claimsPath)
    $note = "workspaces/$($ids[0])/memory/note.md"
    $noteFile = Join-Path $payload $note
    $noteBytes = [IO.File]::ReadAllBytes($noteFile)
    $teamFile = Join-Path $payload 'team-memory.json'
    $teamBytes = [IO.File]::ReadAllBytes($teamFile)
    $standingFile = Join-Path $payload "workspaces/$($ids[0])/MEMORY.md"
    $standingBytes = [IO.File]::ReadAllBytes($standingFile)
    $baseManifest = [IO.File]::ReadAllText($manifestPath)

    # Reproduce the startup fixture's mixed line endings without changing the journal grammar.
    $journalRecord = 'claim p-20261202T000000Z-0123456789abcdef'
    [IO.File]::AppendAllText($claimsPath, $journalRecord + [Environment]::NewLine, $encoding)
    $journalFault = Invoke-Drill $version
    Assert-Check ($journalFault.exit -eq 9 -and $journalFault.phase -ceq 'V' -and
        $journalFault.missingOrMismatch -eq 1) 'CRLF fixture claim is outside the reviewed journal grammar'
    [IO.File]::WriteAllText($claimsPath, $initialClaims + $journalRecord + [char]10, $encoding)
    $journalControl = Invoke-Drill $version
    Assert-Check ($journalControl.exit -eq 0 -and $journalControl.verifiedHashes -eq 12) 'same LF claim permits standalone restore'
    [IO.File]::WriteAllText($claimsPath, $initialClaims, $encoding)

    # F53 authority must fail before any version, claim or scratch access in every mode.
    $missingVersion = Join-Path $backup 'versions\20000101T000000Z'
    $missingPending = Join-Path $backup 'pending\p-20000101T000000Z-0123456789abcdef'
    foreach ($mode in @(@{Version=$missingVersion}, @{Version=$missingVersion;ValidateOnly=$true},
            @{Version=$missingVersion;ReadHistory=$true;ValidateOnly=$true},
            @{Version=$missingVersion;EligibleFallbackNotePaths=@();ValidateOnly=$true},
            @{Version=$missingPending;VerifyCapturedSubset=$true})) {
        $output = @(& $script -FixtureRoot $root -FixtureApprovalSha256 (Get-FixturePin) -ExpectedParentApprovalSha256 ('0' * 64) @mode)
        $fault = $output[0] | ConvertFrom-Json
        Assert-Check ($LASTEXITCODE -eq 9 -and $output.Count -eq 1 -and $fault.phase -ceq 'V' -and
            $fault.approvalInputInvalid -eq 1 -and $fault.admissionFailures -eq 1 -and $fault.capExceeded -eq 0 -and
            $fault.missingOrMismatch -eq 0) 'parent pin mismatch precedes version lookup'
    }
    Assert-Check ([IO.File]::ReadAllText($claimsPath) -ceq $initialClaims -and
        @(Get-ChildItem (Join-Path $backup 'restore-tests') -Force).Count -eq 0) 'authority refusal leaves scratch and claims untouched'

    $originalPolicy = [IO.File]::ReadAllBytes($approvalsPath)
    . (Join-Path $PSScriptRoot 'WS3-Gates.checks.ps1') -ApprovalInputHelpers
    Invoke-ApprovalInputCases $approvalsPath $script {
        param($label,$casePin,$script)
        $fault = Invoke-Drill $version -Pin $casePin -ValidateOnly:($label -ceq 'exact')
        $positive = $label -ceq 'exact'
        $targets = @(Get-ChildItem (Join-Path $backup 'restore-tests') -Force).Count
        $unchanged = [IO.File]::ReadAllText($claimsPath) -ceq $initialClaims
        Assert-Check ($fault.exit -eq $(if ($positive){0}else{9}) -and $fault.phase -ceq 'V' -and
            $fault.approvalInputInvalid -eq [int](!$positive) -and $fault.admissionFailures -eq [int](!$positive) -and
            $fault.capExceeded -eq 0 -and $targets -eq 0 -and $unchanged) "V approval input $label"
        Write-Output "V2 $label exit=$($fault.exit) invalid=$($fault.approvalInputInvalid) admission=$($fault.admissionFailures) cap=$($fault.capExceeded) claimsUnchanged=$unchanged targets=$targets"
    }
    foreach ($legacy in 1,2,3) {
        $manifest.schema = $legacy
        Write-Json $manifestPath $manifest
        Assert-Rejected 'missingOrMismatch'
    }
    $manifest.schema = 4
    $manifest.unexpected = 1
    Write-Json $manifestPath $manifest
    Assert-Rejected 'missingOrMismatch'
    $manifest.Remove('unexpected')
    $manifest.schema = 4
    Write-Json $manifestPath $manifest

    $padded = [byte[]]::new($ws3MaxApprovalBytes)
    $originalPolicy.CopyTo($padded,0)
    for ($i = $originalPolicy.Length; $i -lt $padded.Length; $i++) { $padded[$i] = 32 }
    [IO.File]::WriteAllBytes($approvalsPath,$padded)
    $exact = Invoke-Drill $version -ValidateOnly
    Assert-Check ($exact.exit -eq 0 -and $exact.verifiedHashes -eq 12) 'one MiB policy admits prior-pin retained data'
    [IO.File]::AppendAllText($approvalsPath,' ',$encoding)
    $overflow = Invoke-Drill $version
    Assert-Check ($overflow.exit -eq 9 -and $overflow.approvalInputInvalid -eq 1 -and
        $overflow.admissionFailures -eq 1 -and $overflow.capExceeded -eq 0) 'approval overflow is an authority fault'
    [IO.File]::WriteAllBytes($approvalsPath,$originalPolicy)

    $extraVersion = Join-Path $backup 'versions\20260101T000000Z'
    Copy-Item -LiteralPath $version -Destination $extraVersion -Recurse
    $extraManifest = Join-Path $extraVersion 'manifest.json'
    $extraData = Get-Content $extraManifest -Raw | ConvertFrom-Json
    $extraData.createdUtc = '20260101T000000Z'
    Write-Json $extraManifest $extraData
    $control = Invoke-Drill $extraVersion -ValidateOnly
    Assert-Check ($control.exit -eq 0 -and $control.verifiedHashes -eq 12) 'independent healthy fallback'
    $opens = @(Select-String -LiteralPath $script -SimpleMatch '$stream = [IO.File]::OpenRead($Path)')
    $creates = @(Select-String -LiteralPath $script -SimpleMatch 'if (-not [Ws3RestoreNative]::CreateNewDirectory($target))')
    Assert-Check ($opens.Count -eq 1 -and $creates.Count -eq 1) 'unique payload and target probes'
    $hooks = @(Set-PSBreakpoint -Script $script -Line $opens[0].LineNumber -Action {
        if ($Path -match '[\\/]payload[\\/]') { $global:Ws3PayloadOpens++ }
    })
    $hooks += Set-PSBreakpoint -Script $script -Line $creates[0].LineNumber -Action { $global:Ws3ScratchCreates++ }
    try {
    foreach ($validate in $true,$false) {
        $global:Ws3PayloadOpens = 0
        $global:Ws3ScratchCreates = 0
        $control = Invoke-Drill $version @($extraVersion) -ValidateOnly:$validate
        Assert-Check ($control.exit -eq 0 -and $control.verifiedHashes -eq 12 -and $global:Ws3PayloadOpens -ge 12 -and
            $global:Ws3ScratchCreates -eq [int](!$validate)) 'healthy payload probe calibration'
        Write-Output "F53d healthy validate=$validate opens=$global:Ws3PayloadOpens creates=$global:Ws3ScratchCreates"
        [IO.File]::WriteAllText($claimsPath,$initialClaims,$encoding)
    foreach ($stamp in '20260101T000000Z','20261201T000000Z') {
        $approvalData.revocations.blockedVersions = @($stamp)
        Write-Json $approvalsPath $approvalData
        $global:Ws3PayloadOpens = 0
        $global:Ws3ScratchCreates = 0
        $heldReceipt = Invoke-Drill $version @($extraVersion) -ValidateOnly:$validate
        Assert-Check ($heldReceipt.phase -ceq 'V' -and $global:Ws3PayloadOpens -eq 0 -and $global:Ws3ScratchCreates -eq 0 -and
            [IO.File]::ReadAllText($claimsPath) -ceq $initialClaims) 'held before payload and scratch'
        Write-Output "F53d held=$stamp validate=$validate opens=$global:Ws3PayloadOpens creates=$global:Ws3ScratchCreates phase=$($heldReceipt.phase) exit=$($heldReceipt.exit) heldCount=$($heldReceipt.versionHeld) invalid=$($heldReceipt.approvalInputInvalid) admission=$($heldReceipt.admissionFailures) cap=$($heldReceipt.capExceeded)"
        Assert-Check ($heldReceipt.exit -eq 9 -and $heldReceipt.versionHeld -eq 1 -and $heldReceipt.admissionFailures -eq 1 -and
            $heldReceipt.approvalInputInvalid -eq 0 -and $heldReceipt.capExceeded -eq 0) 'held primary or unused fallback blocks scratch'
        Assert-Rejected 'versionHeld' -Fallback @($extraVersion)
    }
    $approvalData.revocations.blockedVersions = @()
    Write-Json $approvalsPath $approvalData
    }
    } finally {
        Remove-PSBreakpoint -Breakpoint $hooks
        Remove-Variable Ws3PayloadOpens,Ws3ScratchCreates -Scope Global
    }
    [IO.Directory]::Delete($extraVersion,$true)
    [IO.File]::WriteAllBytes($approvalsPath, $originalPolicy)

    foreach ($i in 1..15) {
        [IO.File]::WriteAllText((Join-Path $version "extra-$i"), '')
        if ($i -in 1,14,15) {
            $fault = Invoke-Drill $version -ValidateOnly
            Assert-Check ($fault.exit -eq 9 -and $fault.unlisted -eq [int]($i -lt 15) -and
                $fault.capExceeded -eq [int]($i -eq 15)) "root has $(2+$i) entries"
        }
    }
    foreach ($i in 1..15) { [IO.File]::Delete((Join-Path $version "extra-$i")) }

    $limits = $approvalData.limits
    $savedLimits = $limits.Clone()
    $total = (@($files | ForEach-Object { $_.bytes }) | Measure-Object -Sum).Sum
    foreach ($case in @(@('maxMarkdownFileBytes',$standingBytes.Length), @('maxTeamMemoryBytes',$teamBytes.Length),
            @('maxTotalBytes',$total), @('maxFiles',$files.Count), @('maxManifestBytes',([IO.FileInfo]$manifestPath).Length))) {
        $key = $case[0]
        foreach ($delta in 0,1) {
            $limits[$key] = [long]$case[1] - $delta
            if ($key -ceq 'maxTotalBytes') {
                $limits.maxMarkdownFileBytes = $standingBytes.Length
                $limits.maxTeamMemoryBytes = $teamBytes.Length
            }
            Write-Json $approvalsPath $approvalData
            $receipt = Invoke-Drill $version -ValidateOnly
            Assert-Check ($receipt.exit -eq (9 * $delta) -and $receipt.capExceeded -eq $delta -and
                $receipt.approvalInputInvalid -eq 0) "$key exact limit and one over"
            if ($delta) { Assert-Rejected 'capExceeded' }
        }
        foreach ($name in $savedLimits.Keys) { $limits[$name] = $savedLimits[$name] }
    }
    [IO.File]::WriteAllBytes($approvalsPath, $originalPolicy)

    # File count overflow must win even when enumeration encounters the extra note first.
    $extraNote = Join-Path $payload "workspaces/$($ids[0])/memory/extra.md"
    [IO.File]::WriteAllText($extraNote, 'fixture', $encoding)
    try {
        foreach ($limit in $files.Count, ($files.Count + 1)) {
            $limits.maxFiles = $limit
            Write-Json $approvalsPath $approvalData
            foreach ($validate in $false,$true) {
                $fault = Invoke-Drill $version -ValidateOnly:$validate
                Assert-Check ($fault.exit -eq 9 -and $fault.phase -ceq 'V' -and
                    $fault.capExceeded -eq [int]($limit -eq $files.Count) -and
                    $fault.unlisted -eq [int]($limit -gt $files.Count)) 'physical file overflow versus in-bound extra note'
                Assert-Check ([IO.File]::ReadAllText($claimsPath) -ceq $initialClaims -and
                    @(Get-ChildItem (Join-Path $backup 'restore-tests') -Force).Count -eq 0) 'tree refusal precedes scratch'
            }
        }
    } finally {
        [IO.File]::Delete($extraNote)
        $limits.maxFiles = $savedLimits.maxFiles
        [IO.File]::WriteAllBytes($approvalsPath, $originalPolicy)
    }

    # Add one byte to the owned scratch file only after Phase C has finished.
    $limits.maxMarkdownFileBytes = $standingBytes.Length
    Write-Json $approvalsPath $approvalData
    $phaseW = Set-PSBreakpoint -Script $script -Command Read-VerifiedTree -Action {
        if ($result.phase -ceq 'W') { [IO.File]::AppendAllText((Join-Path $data $note), 'x') }
    }
    try { $fault = Invoke-Drill $version } finally { Remove-PSBreakpoint $phaseW }
    Assert-Check ($fault.exit -eq 9 -and $fault.phase -ceq 'W' -and $fault.capExceeded -eq 1 -and
        $fault.missingOrMismatch -eq 0) 'scratch capacity fault retains its counter'
    $afterClaims = [IO.File]::ReadAllLines($claimsPath)
    Assert-Check ($afterClaims.Count -eq 4 -and $afterClaims[2] -cmatch '^claim (d-\S+)$' -and
        $afterClaims[3] -ceq ('release ' + $Matches[1]) -and @(Get-ChildItem (Join-Path $backup 'restore-tests')).Count -eq 0) 'scratch cleanup balances ownership'
    $initialClaims = [IO.File]::ReadAllText($claimsPath)
    $limits.maxMarkdownFileBytes = $savedLimits.maxMarkdownFileBytes
    [IO.File]::WriteAllBytes($approvalsPath, $originalPolicy)


    # Inject directory 32 inside the last accepted directory, before its cursor opens.
    $logs = @($ids | ForEach-Object { "workspaces/$_/memory/log" })
    $walkManifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
    $savedManifest = [IO.File]::ReadAllBytes($manifestPath)
    $walkManifest.dirs = [string[]]@($walkManifest.dirs + $logs)
    [Array]::Sort($walkManifest.dirs, [StringComparer]::Ordinal)
    foreach ($logDir in $logs) { [void][IO.Directory]::CreateDirectory((Join-Path $payload $logDir)) }
    $limits.maxFiles = $files.Count
    Write-Json $approvalsPath $approvalData
    Write-Json $manifestPath $walkManifest
    $enqueue = (Select-String -LiteralPath $script -SimpleMatch '$folders.Enqueue($entry)').LineNumber
    try {
        foreach ($stage in 'validate','scratch','output') {
            foreach ($kind in 'file','dir','root') {
                if ($stage -ceq 'output' -and $kind -ceq 'root') { continue }
                $phase = if ($stage -ceq 'output') { 'W' } else { 'V' }
                $p = @{phase=$phase; kind=$kind; high=-1; hits=0; injected=''; relative="workspaces/$($ids[0])/memory/overflow.md"}
                $global:Ws3RestoreBound = $p
                $beforeClaims = [IO.File]::ReadAllLines($claimsPath)
                $hooks = @()
                try {
                    if ($kind -ceq 'root') {
                        foreach ($i in 1..16) { [IO.File]::WriteAllText((Join-Path $version "surplus-$i"),'') }
                    } elseif ($kind -ceq 'file') {
                        $hooks += Set-PSBreakpoint -Script $script -Command Read-VerifiedTree -Action {
                            $s = $global:Ws3RestoreBound
                            if ($result.phase -ceq $s.phase) {
                                $tree = if ($s.phase -ceq 'W') { $data } else { Join-Path $Location.FullName 'payload' }
                                $s.injected = Join-Path $tree $s.relative
                                [IO.File]::WriteAllText($s.injected,'extra')
                            }
                        }
                    } else {
                        $hooks += Set-PSBreakpoint -Script $script -Line $enqueue -Action {
                            $s = $global:Ws3RestoreBound
                            if ($result.phase -ceq $s.phase -and $walked.Count -eq 31) {
                                $s.injected = Join-Path $entry.FullName 'overflow'
                                [void][IO.Directory]::CreateDirectory($s.injected)
                            }
                        }
                    }
                    $hooks += Set-PSBreakpoint -Script $script -Command Stop-Drill -Action {
                        $s = $global:Ws3RestoreBound
                        $s.hits++
                        switch ($s.kind) {
                            'dir'  { $s.high = $walked.Count }
                            'file' { $s.high = $paths.Count }
                            'root' { $s.high = $entries.Count }
                        }
                    }
                    $fault = Invoke-Drill $version -ValidateOnly:($stage -ceq 'validate')
                    $limit = switch ($kind) { file { $files.Count } dir { 31 } root { 16 } }
                    $label = "F53(c) $stage $kind phase=$($fault.phase) high=$($p.high) exit=$($fault.exit) cap=$($fault.capExceeded) mismatch=$($fault.missingOrMismatch)"
                    Assert-Check ($fault.exit -eq 9 -and $fault.phase -ceq $phase -and $fault.capExceeded -eq 1 -and
                        $fault.missingOrMismatch -eq 0 -and $p.high -eq $limit -and $p.hits -eq 1) $label
                    $claimsNow = [IO.File]::ReadAllLines($claimsPath)
                    if ($phase -ceq 'V') {
                        Assert-Check ([IO.File]::ReadAllText($claimsPath) -ceq $initialClaims) "$label claims"
                    } else {
                        Assert-Check ($claimsNow.Count -eq $beforeClaims.Count + 2 -and $claimsNow[-2] -cmatch '^claim (d-\S+)$' -and
                            $claimsNow[-1] -ceq ('release ' + $Matches[1])) "$label release"
                        $initialClaims = [IO.File]::ReadAllText($claimsPath)
                    }
                    Assert-Check (@(Get-ChildItem (Join-Path $backup 'restore-tests') -Force).Count -eq 0) "$label cleanup"
                    Write-Output "$label cleanup=passed"
                } finally {
                    foreach ($hook in $hooks) { Remove-PSBreakpoint $hook }
                    if ($kind -ceq 'root') {
                        foreach ($i in 1..16) { [IO.File]::Delete((Join-Path $version "surplus-$i")) }
                    } elseif ($phase -ceq 'V' -and $p.injected) {
                        if ($kind -ceq 'dir') { [IO.Directory]::Delete($p.injected) } else { [IO.File]::Delete($p.injected) }
                    }
                    Remove-Variable Ws3RestoreBound -Scope Global
                }
            }
        }
    } finally {
        foreach ($logDir in $logs) { [IO.Directory]::Delete((Join-Path $payload $logDir)) }
        [IO.File]::WriteAllBytes($manifestPath,$savedManifest)
        $limits.maxFiles = $savedLimits.maxFiles
        [IO.File]::WriteAllBytes($approvalsPath,$originalPolicy)
    }

    $afterRead = {
        $s = $global:Ws3ReadProbe
        if (-not $s.path -or $Stream.Name -ine $s.path) { return }
        if ($s.reads -eq 0) {
            $s.first = $read
            $s.offset = $Stream.Position
            $s.before = $Stream.Length
            $s.cap = $MaxBytes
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
        } elseif ($s.reads -eq 1) {
            $s.next = $read
            $s.buffered = $buffer.Length
        }
        $s.reads++
    }
    $gateFile = Join-Path (Split-Path $script -Parent) 'WS3-Gates.ps1'
    $readLine = (Select-String -LiteralPath $gateFile -SimpleMatch 'if ($read -eq 0) { return @{ ok = $true').LineNumber
    # Fit the remaining synthetic tail in the second 64 KiB read.
    $growthPolicy = Get-Content $approvalsPath -Raw | ConvertFrom-Json
    $growthPolicy.limits.maxManifestBytes = 8192
    Write-Json $approvalsPath $growthPolicy
    foreach ($validate in $true,$false) {
        $s = @{ reads=0; synthetic=$true; denied=$false; path=[IO.Path]::GetFullPath($manifestPath) }
        $global:Ws3ReadProbe = $s
        $observe = Set-PSBreakpoint -Script $gateFile -Line $readLine -Action $afterRead
        try { $row = Invoke-Drill $version -ValidateOnly:$validate }
        finally {
            Remove-PSBreakpoint $observe
            if ($s.tail) { $s.tail.Dispose() }
            Remove-Variable Ws3ReadProbe -Scope Global
        }
        $detail = "F53(c) V syntheticTail validate=$validate first=$($s.first) offset=$($s.offset) before=$($s.before) cap=$($s.cap) after=$($s.after) next=$($s.next) denied=$($s.denied) exit=$($row.exit) capExceeded=$($row.capExceeded)"
        Assert-Check ($s.reads -eq 2 -and $s.first -gt 0 -and $s.offset -eq $s.first -and
                    $s.before -eq $s.offset -and $s.before -le $s.cap -and $s.after -eq $s.cap + 1 -and
                    $s.buffered -eq $s.first -and $s.buffered + $s.next -eq $s.after -and
                    (-not $s.synthetic -or $s.denied) -and
            $row.exit -eq 9 -and $row.phase -ceq 'V' -and $row.capExceeded -eq 1 -and
            [IO.File]::ReadAllText($claimsPath) -ceq $initialClaims -and
            @(Get-ChildItem (Join-Path $backup 'restore-tests') -Force).Count -eq 0) $detail
        Write-Host $detail
    }

    [IO.File]::WriteAllBytes($approvalsPath, $originalPolicy)
    # Review item 3: reject damaged or unwritable journals before creating scratch.
    $journalPending = 'p-20261201T000000Z-abcdef0123456789'
    $activeLine = "claim $journalPending`n"
    $journalFailures = [Collections.Generic.List[string]]::new()
    foreach ($case in @('truncated', 'malformed', 'negative', 'invalid-utf8', 'bom', 'unwritable')) {
        $bytes = switch ($case) {
            'truncated' { $encoding.GetBytes($activeLine + 'claim p-20261201T000000Z-0123456789abcdef') }
            'malformed' { $encoding.GetBytes($activeLine + "garbage line`n") }
            'negative' { $encoding.GetBytes($activeLine + "release d-20261201T000000Z-0123456789abcdef`n") }
            'invalid-utf8' { [byte[]]($encoding.GetBytes($activeLine) + @(0xff, 0x0a)) }
            'bom' { [byte[]](@(0xef, 0xbb, 0xbf) + $encoding.GetBytes($activeLine)) }
            'unwritable' { $encoding.GetBytes($activeLine) }
        }
        [IO.File]::WriteAllBytes($claimsPath, $bytes)
        $journalHandle = $null
        try {
            if ($case -ceq 'unwritable') { $journalHandle = [IO.File]::Open($claimsPath, 'Open', 'Read', 'Read') }
            $output = @(& $script -FixtureRoot $root -FixtureApprovalSha256 (Get-FixturePin) -Version $version)
            $code = $LASTEXITCODE
            $receipt = if ($output.Count -eq 1) { $output[0] | ConvertFrom-Json } else { $null }
            $same = [Convert]::ToBase64String([IO.File]::ReadAllBytes($claimsPath)) -ceq [Convert]::ToBase64String($bytes)
            $scratch = @(Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force).Count
            $assertions += 3
            if ($code -ne 9 -or $null -eq $receipt -or $receipt.exit -ne 9 -or $receipt.phase -cne 'V' -or -not $same -or $scratch -ne 0) {
                $journalFailures.Add("$case : exit=$code receipt=$($output -join ' ') claimsUnchanged=$same scratch=$scratch")
            }
        } finally {
            if ($journalHandle) { $journalHandle.Dispose() }
            Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force | Remove-Item -Recurse -Force
            [IO.File]::WriteAllText($claimsPath, $initialClaims, $encoding)
        }
    }
    if ($journalFailures.Count) { throw ($journalFailures -join "`n") }

    # Review item 2: only the exclusive handle to the current lock admits pending drills.
    $lockPath = Join-Path $backup 'run.lock'
    $pendingName = 'p-20261201T000000Z-1234567890abcdef'
    $pending = Join-Path $backup "pending\$pendingName"
    [void][IO.Directory]::CreateDirectory((Split-Path $pending -Parent))
    Copy-Item -LiteralPath $version -Destination $pending -Recurse
    [IO.File]::AppendAllText($claimsPath, "claim $pendingName`n", $encoding)
    $lockClaims = [IO.File]::ReadAllBytes($claimsPath)
    $lockFailures = [Collections.Generic.List[string]]::new()
    foreach ($case in @('missing', 'raw-exclusive', 'shared', 'delete-share', 'stale-raw', 'stale-lease', 'ads', 'contention')) {
        foreach ($validate in @($false, $true)) {
            if ($case -ceq 'contention' -and $validate) { continue }
            $borrowed = $null; $live = $null
            try {
                if ($case -ceq 'raw-exclusive') { $borrowed = [IO.File]::Open($lockPath, 'Open', 'ReadWrite', 'None') }
                if ($case -ceq 'shared') { $borrowed = [IO.File]::Open($lockPath, 'Open', 'ReadWrite', 'ReadWrite') }
                if ($case -ceq 'delete-share') { $borrowed = [IO.File]::Open($lockPath, 'Open', 'ReadWrite', 'Delete') }
                if ($case -ceq 'stale-raw') {
                    $borrowed = [IO.File]::Open($lockPath, 'Open', 'ReadWrite', 'Delete')
                    [IO.File]::Move($lockPath, "$lockPath.old")
                    [IO.File]::WriteAllText($lockPath, '')
                    $live = [IO.File]::Open($lockPath, 'Open', 'ReadWrite', 'None')
                }
                if ($case -ceq 'stale-lease') {
                    $borrowed = & $script -FixtureRoot $root -AcquireRunLock
                    Assert-Check ($LASTEXITCODE -eq 0 -and $borrowed.IsOpen) 'issued lease initially open'
                    $borrowed.Dispose()
                    Assert-Check (-not $borrowed.IsOpen) 'disposed lease is stale'
                    [IO.File]::Move($lockPath, "$lockPath.old")
                    [IO.File]::WriteAllText($lockPath, '')
                    $live = & $script -FixtureRoot $root -AcquireRunLock
                    Assert-Check ($LASTEXITCODE -eq 0 -and $live.IsOpen) 'replacement lease takes the current lock'
                }
                if ($case -ceq 'ads') {
                    Set-Content -LiteralPath $lockPath -Stream evil -Value 'synthetic'
                    $rejected = & $script -FixtureRoot $root -AcquireRunLock | ConvertFrom-Json
                    Assert-Check ($LASTEXITCODE -eq 9 -and $rejected.phase -ceq 'V' -and $rejected.altStreams -ge 1) 'issuer refuses a lock with ADS'
                    $borrowed = [IO.File]::Open($lockPath, 'Open', 'ReadWrite', 'None')
                }
                if ($case -ceq 'contention') { $live = [IO.File]::Open($lockPath, 'Open', 'ReadWrite', 'None') }
                $argsForDrill = @{ Version=$(if ($case -ceq 'contention') { $version } else { $pending }); FixtureRoot=$root; ExpectedParentApprovalSha256=(Get-FixturePin); FixtureApprovalSha256=(Get-FixturePin); ValidateOnly=$validate }
                if ($null -ne $borrowed) { $argsForDrill.RunLock = $borrowed }
                $output = @(& $script @argsForDrill)
                $code = $LASTEXITCODE
                if ($case -ceq 'stale-lease') { Assert-Check ($live.IsOpen) 'rejecting a stale lease preserves the replacement lease' }
                $receipt = if ($output.Count -eq 1) { $output[0] | ConvertFrom-Json } else { $null }
                $unchanged = [Convert]::ToBase64String([IO.File]::ReadAllBytes($claimsPath)) -ceq [Convert]::ToBase64String($lockClaims)
                $scratch = @(Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force).Count
                $assertions += 3
                if ($code -ne 9 -or $null -eq $receipt -or $receipt.exit -ne 9 -or $receipt.phase -cne 'V' -or -not $unchanged -or $scratch -ne 0) {
                    $lockFailures.Add("$case validate=$validate : exit=$code receipt=$($output -join ' ') claimsUnchanged=$unchanged scratch=$scratch")
                }
            } finally {
                if ($borrowed) { $borrowed.Dispose() }
                if ($live) { $live.Dispose() }
                if ($case -clike 'stale-*' -and (Test-Path -LiteralPath "$lockPath.old")) { Remove-Item -LiteralPath "$lockPath.old" -Force }
                if ($case -ceq 'ads') { Remove-Item -LiteralPath $lockPath -Stream evil -ErrorAction SilentlyContinue }
                Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force | Remove-Item -Recurse -Force
                [IO.File]::WriteAllBytes($claimsPath, $lockClaims)
            }
        }
    }
    $held = & $script -FixtureRoot $root -AcquireRunLock
    Assert-Check ($LASTEXITCODE -eq 0 -and $held.IsOpen -and -not $held.PSObject.Properties['IsOpen'].IsSettable) 'issued lease has read-only open state'
    try {
        foreach ($validate in @($true, $false)) {
            $output = @(& $script -Version $pending -FixtureRoot $root -FixtureApprovalSha256 (Get-FixturePin) -ExpectedParentApprovalSha256 (Get-FixturePin) -RunLock $held -ValidateOnly:$validate)
            $receipt = if ($output.Count -eq 1) { $output[0] | ConvertFrom-Json } else { $null }
            $assertions += 2
            if ($LASTEXITCODE -ne 0 -or $null -eq $receipt -or $receipt.exit -ne 0 -or -not $held.IsOpen) {
                $lockFailures.Add("exclusive validate=$validate : $($output -join ' '); leaseOpen=$($held.IsOpen)")
            }
        }
    } finally { $held.Dispose() }
    # Reacquire the same exclusive fixture lease for both pending-manifest boundaries.
    $held = & $script -FixtureRoot $root -AcquireRunLock
    $pendingManifest = Join-Path $pending 'manifest.json'
    $savedManifest = [IO.File]::ReadAllBytes($pendingManifest)
    $savedPolicy = [IO.File]::ReadAllBytes($approvalsPath)
    try {
        $doc = Get-Content $approvalsPath -Raw | ConvertFrom-Json
        $manifestDoc = Get-Content $pendingManifest -Raw | ConvertFrom-Json
        $manifestDoc.approvalSha256 = '0' * 64
        Write-Json $pendingManifest $manifestDoc
        $length = (Get-Item $pendingManifest).Length
        foreach ($over in 0,1) {
            $doc.limits.maxManifestBytes = $length - $over
            Write-Json $approvalsPath $doc
            $pin = (Get-FixturePin).ToLowerInvariant()
            $manifestDoc.approvalSha256 = $pin
            Write-Json $pendingManifest $manifestDoc
            $claimsBefore = [IO.File]::ReadAllText($claimsPath)
            $row = & $script -Version $pending -FixtureRoot $root -FixtureApprovalSha256 $pin -ExpectedParentApprovalSha256 $pin -RunLock $held -ValidateOnly | ConvertFrom-Json
            $detail = "F53(c) pending manifest bytes=$length cap=$($doc.limits.maxManifestBytes) exit=$($row.exit) capExceeded=$($row.capExceeded)"
            Assert-Check ($held.IsOpen -and (Get-Item $pendingManifest).Length -eq $length -and
                $LASTEXITCODE -eq 9*$over -and $row.exit -eq 9*$over -and $row.capExceeded -eq $over -and
                $row.admissionFailures -eq 0 -and [IO.File]::ReadAllText($claimsPath) -ceq $claimsBefore -and
                @(Get-ChildItem (Join-Path $backup 'restore-tests') -Force).Count -eq 0) $detail
            Write-Host $detail
        }
    } finally {
        $held.Dispose()
        [IO.File]::WriteAllBytes($approvalsPath,$savedPolicy)
        [IO.File]::WriteAllBytes($pendingManifest,$savedManifest)
    }
    Assert-Check (-not $held.IsOpen) 'caller closes its lease'
    [IO.File]::WriteAllText($claimsPath, $initialClaims, $encoding)
    Remove-Item -LiteralPath (Split-Path $pending -Parent) -Recurse -Force
    if ($lockFailures.Count) { throw ($lockFailures -join "`n") }

    # Review items 4 and 5: reject exchanged entry shapes and noncanonical separators.
    $claimBytes = [IO.File]::ReadAllBytes($claimsPath)
    $skipRecord = [pscustomobject]@{path="workspaces/$($ids[0])/memory/skip.md"; reason='vanished'; attempts=1; observedChange=$false; presentAtEnd=$false}
    $control = $baseManifest | ConvertFrom-Json
    $control.skipped = @($skipRecord)
    Write-Json $manifestPath $control
    $receipt = Invoke-Drill $version -ValidateOnly
    Assert-Check ($receipt.exit -eq 0 -and $receipt.skippedInVersion -eq 1) 'valid skipped entry is admitted'
    $savedPolicyBytes = [IO.File]::ReadAllBytes($approvalsPath)
    try {
        $doc = Get-Content -LiteralPath $approvalsPath -Raw | ConvertFrom-Json
        $combined = $control.files.Count + $control.skipped.Count
        foreach ($over in 0,1) {
            $doc.limits.maxFiles = $combined - $over
            Write-Json $approvalsPath $doc
            $row = Invoke-Drill $version -ValidateOnly
            Assert-Check ($row.exit -eq (9 * $over) -and $row.capExceeded -eq $over -and
                $row.admissionFailures -eq 0 -and $row.approvalInputInvalid -eq 0) "combined files plus skipped over=$over"
            if ($over) { Assert-Rejected 'capExceeded' }
            Write-Output "F53(c) files=$($control.files.Count) skipped=$($control.skipped.Count) limit=$($doc.limits.maxFiles) exit=$($row.exit) cap=$($row.capExceeded)"
        }
    } finally { [IO.File]::WriteAllBytes($approvalsPath,$savedPolicyBytes) }
    $regressionFailures = [Collections.Generic.List[string]]::new()
    foreach ($case in @('swapped', 'files', 'skipped', 'dirs')) {
        $fixture = $baseManifest | ConvertFrom-Json
        if ($case -ceq 'swapped') {
            $fixture.skipped = @($fixture.files | Where-Object { $_.path -ceq $note })
            $fixture.files = @($fixture.files | ForEach-Object { if ($_.path -ceq $note) { $skipRecord } else { $_ } })
        } elseif ($case -ceq 'files') {
            ($fixture.files | Where-Object { $_.path -ceq $note }).path = $note.Replace('/', '\')
        } elseif ($case -ceq 'skipped') {
            $badSkip = $skipRecord.PSObject.Copy()
            $badSkip.path = $badSkip.path.Replace('/', '\')
            $fixture.skipped = @($badSkip)
        } else {
            $fixture.dirs = @($fixture.dirs | ForEach-Object { if ($_ -ceq "workspaces/$($ids[0])/memory") { $_.Replace('/', '\') } else { $_ } })
        }
        Write-Json $manifestPath $fixture
        $receipt = Invoke-Drill $version
        $counter = if ($case -ceq 'swapped') { 'missingOrMismatch' } else { 'excludedPaths' }
        $sameClaims = [Convert]::ToBase64String([IO.File]::ReadAllBytes($claimsPath)) -ceq [Convert]::ToBase64String($claimBytes)
        $scratchCount = @(Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force).Count
        $assertions += 3
        if ($receipt.exit -ne 9 -or $receipt.phase -cne 'V' -or $receipt.$counter -lt 1 -or -not $sameClaims -or $scratchCount -ne 0) {
            $regressionFailures.Add("$case : $($receipt | ConvertTo-Json -Compress); claimsUnchanged=$sameClaims; scratch=$scratchCount")
        }
        if ($case -ceq 'skipped') {
            Write-Output "Malformed skipped path exit=$($receipt.exit) excludedPaths=$($receipt.excludedPaths) missingOrMismatch=$($receipt.missingOrMismatch) unchangedClaims=$sameClaims scratch=$scratchCount"
        }
        [IO.File]::WriteAllBytes($claimsPath, $claimBytes)
    }
    Write-Json $approvalsPath $approvalData
    [IO.File]::WriteAllText($manifestPath, $baseManifest, $encoding)
    if ($regressionFailures.Count) { throw ($regressionFailures -join "`n") }

    # Review item 1: validate local path syntax, containment, casing and streams before copy.
    $versionsPath = Join-Path $backup 'versions'
    $stampName = Split-Path $version -Leaf
    foreach ($badVersion in @("$versionsPath\..\versions\$stampName", "$versionsPath\.\$stampName", "$version ", "$version.", "\\?\$version")) {
        Assert-Rejected 'offAllowlist' -Location $badVersion
    }
    Assert-Rejected 'offAllowlist' -Fixture "$root\..\$(Split-Path $root -Leaf)"
    Assert-Rejected 'offAllowlist' -Fixture "$root "
    $similarParent = Join-Path $backup ('vers' + [char]0x00AD + 'ions')
    $similarVersion = Join-Path $similarParent $stampName
    [void][IO.Directory]::CreateDirectory($similarVersion)
    try { Assert-Rejected 'offAllowlist' -Location $similarVersion }
    finally { [IO.Directory]::Delete($similarVersion, $false); [IO.Directory]::Delete($similarParent, $false) }
    $renamePath = Join-Path $backup 'versions-test-rename'
    $uppercasePath = Join-Path $backup 'VERSIONS'
    [IO.Directory]::Move($versionsPath, $renamePath)
    try {
        [IO.Directory]::Move($renamePath, $uppercasePath)
        Assert-Rejected 'offAllowlist'
    } finally {
        if (Test-Path -LiteralPath $uppercasePath) { [IO.Directory]::Move($uppercasePath, $renamePath) }
        [IO.Directory]::Move($renamePath, $versionsPath)
    }
    $redirectedRoot = Join-Path $root ('ws3-restore-fixture-' + [guid]::NewGuid().ToString('N'))
    $savedTmp = $env:TMP
    $savedTemp = $env:TEMP
    try {
        $env:TMP = $root
        $env:TEMP = $root
        Assert-Rejected 'offAllowlist' -Fixture $redirectedRoot -Location (Join-Path $redirectedRoot "backup\versions\$stampName")
    } finally {
        $env:TMP = $savedTmp
        $env:TEMP = $savedTemp
    }
    $fixtureLink = Join-Path (Split-Path $root -Parent) ('ws3-restore-fixture-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Junction -Path $fixtureLink -Target $root | Out-Null
    try {
        Assert-Rejected 'reparse' -Fixture $fixtureLink -Location (Join-Path $fixtureLink "backup\versions\$stampName")
    } finally { [IO.Directory]::Delete($fixtureLink, $false) }
    $relocatedBackup = Join-Path $root 'backup-for-junction-check'
    [IO.Directory]::Move($backup, $relocatedBackup)
    try {
        New-Item -ItemType Junction -Path $backup -Target $relocatedBackup | Out-Null
        Assert-Rejected 'reparse'
    } finally {
        if (Test-Path -LiteralPath $backup) { [IO.Directory]::Delete($backup, $false) }
        [IO.Directory]::Move($relocatedBackup, $backup)
    }
    foreach ($streamTarget in @($backup, $versionsPath, $approvalsPath)) {
        $streamPath = '\\?\' + $streamTarget + ':fixture'
        [IO.File]::WriteAllBytes($streamPath, [byte[]]@(65))
        try { Assert-Rejected 'altStreams' } finally { [IO.File]::Delete($streamPath) }
    }
    # Run the same boundary walk with an ADS on a test-owned ancestor.
    $parserTokens = $null
    $parserErrors = $null
    $restoreAst = [Management.Automation.Language.Parser]::ParseFile($script, [ref]$parserTokens, [ref]$parserErrors)
    $directoryFunctions = $restoreAst.FindAll({ param($node)
        $node -is [Management.Automation.Language.FunctionDefinitionAst] -and
            $node.Name -cin 'Assert-Directory','Test-WithinDirectory'
    }, $false)
    $checkBoundary = [scriptblock]::Create(($directoryFunctions.Extent.Text -join "`n") + "`nAssert-Directory `$args[0] `$args[1]")
    $streamPath = '\\?\' + $root + ':fixture'
    [IO.File]::WriteAllBytes($streamPath, [byte[]]@(65))
    try {
        & $checkBoundary $versionsPath $backup
        Assert-Check ($true) 'directory verification ignores an ADS above its boundary'
    } finally { [IO.File]::Delete($streamPath) }
    Assert-Check ([Convert]::ToBase64String([IO.File]::ReadAllBytes($claimsPath)) -ceq [Convert]::ToBase64String($claimBytes)) 'path cases preserve journal bytes'

    # F14-F18: corruption, required-file loss, excluded paths, duplicate spelling and links.
    [IO.File]::WriteAllText($noteFile, 'Changed fixture.', $encoding)
    Assert-Rejected 'missingOrMismatch'
    [IO.File]::WriteAllBytes($noteFile, $noteBytes)
    [IO.File]::Delete($standingFile)
    Assert-Rejected 'missingRequired'
    [IO.File]::WriteAllBytes($standingFile, $standingBytes)
    $excluded = Join-Path $payload '.env'
    [IO.File]::WriteAllText($excluded, 'Synthetic fixture.', $encoding)
    Assert-Rejected 'excludedPaths'
    [IO.File]::Delete($excluded)
    $collision = (Get-FileRecord $note $payload)
    $collision.path = $note.Replace('note.md','NOTE.md')
    $manifest.files = @($files) + $collision
    $manifest.fileCount++
    Write-Json $manifestPath $manifest
    Assert-Rejected 'unlisted'
    $manifest.files = $files
    $manifest.fileCount--
    Write-Json $manifestPath $manifest
    $link = Join-Path $payload "workspaces/$($ids[0])/memory/log"
    New-Item -ItemType Junction -Path $link -Target (Join-Path $backup 'restore-tests') | Out-Null
    try { Assert-Rejected 'reparse' } finally { [IO.Directory]::Delete($link, $false) }
    Set-Content -LiteralPath $noteFile -Stream 'fixture' -Value 'Synthetic stream.'
    try { Assert-Rejected 'altStreams' } finally { Remove-Item -LiteralPath $noteFile -Stream 'fixture' }
    $memoryDir = Split-Path $noteFile -Parent
    $streamPath = '\\?\' + $memoryDir + ':fixture'
    [IO.File]::WriteAllBytes($streamPath, [byte[]]@(65))
    try { Assert-Rejected 'altStreams' } finally { [IO.File]::Delete($streamPath) }

    $manifest.createdUtc = '20261202T000000Z'
    Write-Json $manifestPath $manifest
    Assert-Rejected 'missingOrMismatch'
    $manifest.createdUtc = '20261201T000000Z'
    $manifest.fileCount = '12'
    Write-Json $manifestPath $manifest
    Assert-Rejected 'missingOrMismatch'
    $manifest.fileCount = 12
    $manifest.Remove('runId')
    Write-Json $manifestPath $manifest
    Assert-Rejected 'missingOrMismatch'
    $manifest.runId = '1-1'
    $captureApprovalSha256 = $manifest.approvalSha256
    $manifest.Remove('approvalSha256')
    Write-Json $manifestPath $manifest
    Assert-Rejected 'missingOrMismatch'
    foreach ($invalidDigest in @(42, ('a' * 63), ('g' * 64))) {
        $manifest.approvalSha256 = $invalidDigest
        Write-Json $manifestPath $manifest
        Assert-Rejected 'missingOrMismatch'
    }
    $manifest.approvalSha256 = $captureApprovalSha256
    [IO.File]::WriteAllText($manifestPath, $baseManifest, $encoding)

    # F28 and unconfigured entry: reject invalid manifest objects and live setup.
    if (-not $FixtureOnly) {
        $output = @(& $script -Version $version)
        $receipt = $output[0] | ConvertFrom-Json
        Assert-Check ($LASTEXITCODE -eq 9 -and $output.Count -eq 1 -and $receipt.exit -eq 9 -and
            $receipt.phase -ceq 'V' -and $receipt.admissionFailures -eq 1) 'unconfigured entry fails closed'
        Assert-Check ([IO.File]::ReadAllText($claimsPath) -ceq $initialClaims) 'unconfigured entry adds no claims'
        Assert-Check (@(Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force).Count -eq 0) 'unconfigured entry creates no target'
    }
    [IO.File]::Delete($manifestPath)
    [void][IO.Directory]::CreateDirectory($manifestPath)
    try { Assert-Rejected 'missingOrMismatch' } finally { [IO.Directory]::Delete($manifestPath, $false) }
    New-Item -ItemType Junction -Path $manifestPath -Target $payload | Out-Null
    try { Assert-Rejected 'reparse' } finally { [IO.Directory]::Delete($manifestPath, $false) }
    [IO.File]::WriteAllText($manifestPath, $baseManifest, $encoding)

    # F53: protected input missing, invalid, or missing the exact admitted bytes.
    $pin = Get-FixturePin
    $approvalBytes = [IO.File]::ReadAllBytes($approvalsPath)
    [IO.File]::AppendAllText($approvalsPath, "`n", $encoding)
    try {
        foreach ($validate in $true, $false) {
            $receipt = Invoke-Drill $version -ValidateOnly:$validate -Pin $pin
            Assert-Check ($receipt.exit -eq 9 -and $receipt.admissionFailures -eq 1 -and
                $receipt.approvalSha256 -ceq (Get-FixturePin).ToLowerInvariant()) 'raw approval mismatch returns observed digest only'
            $receipt = Invoke-Drill $version -ValidateOnly:$validate -Pin 'malformed'
            Assert-Check ($receipt.exit -eq 9 -and $receipt.admissionFailures -eq 1 -and
                $null -eq $receipt.PSObject.Properties['approvalSha256']) 'malformed pin fails before hashing'
        }
        Assert-Check ([IO.File]::ReadAllText($claimsPath) -ceq $initialClaims) 'pin refusal leaves claims unchanged'
        Assert-Check (@(Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force).Count -eq 0) 'pin refusal creates no target'
    } finally { [IO.File]::WriteAllBytes($approvalsPath, $approvalBytes) }
    [IO.File]::Delete($approvalsPath)
    Assert-Rejected 'admissionFailures'
    Write-Json $approvalsPath @{schema=2; dirs=$approvalData.dirs; files=$approved}
    Assert-Rejected 'admissionFailures'
    $approvalData.gateProfile = 'wrong'
    Write-Json $approvalsPath $approvalData
    Assert-Rejected 'admissionFailures'
    $approvalData.gateProfile = $ws3GateProfile
    Write-Json $approvalsPath @{schema=1; dirs=$approvalData.dirs; files=@($approved) + @($approved[0])}
    Assert-Rejected 'admissionFailures'
    Write-Json $approvalsPath $approvalData
    Set-Content -LiteralPath $approvalsPath -Stream fixture -Value 'Synthetic stream.'
    try { Assert-Rejected 'admissionFailures' } finally { Remove-Item -LiteralPath $approvalsPath -Stream fixture }
    $approvalSource = Join-Path $root 'approval-link-target.json'
    [IO.File]::Move($approvalsPath, $approvalSource)
    try {
        New-Item -ItemType Junction -Path $approvalsPath -Target $payload | Out-Null
        $receipt = Invoke-Drill $version -Pin $pin
        try {
            Assert-Check ($receipt.exit -eq 9 -and $receipt.phase -ceq 'V' -and
                $receipt.reparse -eq 1 -and $receipt.admissionFailures -eq 1) 'approval reparse leaf fails admission'
            Assert-Check ([IO.File]::ReadAllText($claimsPath) -ceq $initialClaims -and
                @(Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force).Count -eq 0) 'approval reparse writes nothing'
        } finally { [IO.Directory]::Delete($approvalsPath, $false) }
    } finally { [IO.File]::Move($approvalSource, $approvalsPath) }

    $denyDigest = (Get-FileHash $teamFile).Hash.ToLowerInvariant()
    foreach ($deniedPath in 'team-memory.json',$note) {
        if ($deniedPath -ceq $note) {
            [IO.File]::WriteAllText($teamFile,'{"v":1}',$encoding)
            [IO.File]::WriteAllBytes($noteFile,$teamBytes)
        }
        $manifest.files = @(foreach ($entry in $files) { Get-FileRecord $entry.path $payload })
        Write-Json $manifestPath $manifest
        foreach ($validate in $true,$false) {
            $control = Invoke-Drill $version -ValidateOnly:$validate
            Assert-Check ($control.exit -eq 0 -and $control.verifiedHashes -eq 12) 'coherent replay control'
            [IO.File]::WriteAllText($claimsPath,$initialClaims,$encoding)
            $approvalData.revocations.blockedContentSha256 = @($denyDigest)
            Write-Json $approvalsPath $approvalData
            $row = Invoke-Drill $version -ValidateOnly:$validate
            Assert-Check ($row.phase -ceq 'V' -and $row.exit -eq 9 -and $row.admissionFailures -eq 1 -and
                $row.approvalInputInvalid -eq 0 -and $row.capExceeded -eq 0 -and $row.missingOrMismatch -eq 0) 'digest rejection counters'
            Assert-Rejected 'admissionFailures'
            Write-Output "F53d path=$deniedPath digest=$denyDigest validate=$validate healthy=$($control.exit) exit=$($row.exit) phase=V invalid=0 admission=1 cap=0 targetCreates=0 claimsUnchanged=True"
            $approvalData.revocations.blockedContentSha256 = @()
            Write-Json $approvalsPath $approvalData
        }
    }
    [IO.File]::WriteAllBytes($teamFile,$teamBytes)
    [IO.File]::WriteAllBytes($noteFile,$noteBytes)
    foreach ($proseBytes in @($teamBytes, $encoding.GetBytes('Unapproved synthetic prose.'))) {
        [IO.File]::WriteAllBytes($noteFile, $proseBytes)
        $record = Get-FileRecord $note $payload
        $manifest.files = @(foreach ($entry in $files) { if ($entry.path -ceq $note) { $record } else { $entry } })
        Write-Json $manifestPath $manifest
        $approvalData.revocations.blockedContentSha256 = @($record.sha256.ToLowerInvariant())
        Write-Json $approvalsPath $approvalData
        Assert-Rejected 'admissionFailures'
        $approvalData.revocations.blockedContentSha256 = @()
        Write-Json $approvalsPath $approvalData
    }
    [IO.File]::WriteAllBytes($noteFile, $noteBytes)
    $manifest.files = $files

    # F27 and K7: the manifest and approval hashes agree with each synthetic variant.
    $prose = @(
        'Rotated the token budget for the copy run to 4000 tokens.'
        'The password field label stays as in the terminology table.'
        'Bearer of the bad news: slice 3 was rejected in round 1.'
        'api_key handling is described in providers.ts and never logged.'
        'Secret: none; the review found no credential in the diff.'
        'Use Basic authentication only on the mock server.'
        'Token Plan keys are not rejected as a category.'
        'See https://example.invalid/docs for the access key rotation guide.'
        'pwd: D:\work\antigravity\businesshub-studio'
        'The refresh token expires after 30 days according to the doc.'
    ) -join "`n"
    foreach ($case in @(
        @{path=$note; text='token = }'; counter='contentHits'},
        @{path=$note; text='"token": )'; counter=''},
        @{path=$note; bytes=[byte[]]@(0xff); counter='contentErrors'},
        @{path=$note; bytes=[byte[]]@(65, 0, 66); counter='contentErrors'},
        @{path=$note; text=$prose; counter=''},
        @{path=$note; text="max-token: 512`npwd = <unset>`npassword: none; token: ***"; counter=''},
        @{path='team-memory.json'; text='{"api_key":"","token":null,"api_secret":"none","client_secret":"<redacted>","password":"[REDACTED]","private_key":"<placeholder>","access_key":"***","credentials":{},"secret":[],"max_tokens":4096,"openai_max_token":1024}'; counter=''},
        @{path='team-memory.json'; text='{"to\u006ben":"\u0029"}'; counter='contentHits'},
        @{path='team-memory.json'; text='{"fixture":1,}'; counter='contentErrors'}
    )) {
        $file = Join-Path $payload $case.path
        try {
            $variant = if ($case.ContainsKey('bytes')) { $case.bytes } else { $encoding.GetBytes($case.text) }
            [IO.File]::WriteAllBytes($file, [byte[]]$variant)
            $record = Get-FileRecord $case.path $payload
            $manifest.files = @(foreach ($entry in $files) { if ($entry.path -ceq $case.path) { $record } else { $entry } })
            Write-Json $manifestPath $manifest
            Write-Json $approvalsPath $approvalData
            if ($case.counter) { Assert-Rejected $case.counter }
            else {
                $receipt = Invoke-Drill $version -ValidateOnly
                Assert-Check ($receipt.exit -eq 0 -and $receipt.verifiedHashes -eq 12 -and $receipt.contentHits -eq 0) 'approved harmless control passes V5 and V6'
            }
        } finally {
            if ($case.path -ceq $note) { [IO.File]::WriteAllBytes($file, $noteBytes) }
            else { [IO.File]::WriteAllBytes($file, $teamBytes) }
        }
    }
    $manifest.files = $files
    Write-Json $manifestPath $manifest
    Write-Json $approvalsPath $approvalData

    # F25/F40/F50/F54: exact physical fallback and directory union.
    $fallback = Join-Path $backup 'versions\20261130T000000Z'
    Copy-Item -LiteralPath $version -Destination $fallback -Recurse
    $fallbackPayload = Join-Path $fallback 'payload'
    $fallbackManifestPath = Join-Path $fallback 'manifest.json'
    $fallbackManifest = [IO.File]::ReadAllText($fallbackManifestPath) | ConvertFrom-Json
    $fallbackManifest.createdUtc = '20261130T000000Z'
    Write-Json $fallbackManifestPath $fallbackManifest
    $standing = "workspaces/$($ids[0])/MEMORY.md"
    [IO.File]::Delete($standingFile)
    $manifest.files = @($files | Where-Object path -cne $standing)
    $manifest.fileCount = 11
    $manifest.classCounts.standing = 9
    $manifest.perWorkspace[$ids[0]].standing = 0
    $manifest.skipped = @(@{path=$standing; reason='changing-after-3-attempts'; attempts=3; observedChange=$true; presentAtEnd=$true})
    $manifest.unrestorableRequiredCount = 1
    $manifest.unrestorableRequired = @($standing)
    Write-Json $manifestPath $manifest
    Assert-Rejected 'missingRequired'
    $receipt = Invoke-Drill $version @() -ValidateOnly
    Assert-Check ($receipt.exit -eq 9 -and $receipt.missingRequired -eq 1 -and $receipt.unrestorableRequiredCount -eq 1) 'F50 missing standing file without fallback'
    $receipt = Invoke-Drill $version @($fallback) -ValidateOnly
    Assert-Check ($receipt.exit -eq 0 -and $receipt.fallbackSupplied -eq 1 -and $receipt.verifiedHashes -eq 12) 'F40 physical fallback supplies standing file'
    # Both physical versions fit separately. The longer primary note and the fallback standing file exceed the composite budget.
    $larger = $encoding.GetBytes(('n' * ($noteBytes.Length + 1)))
    [IO.File]::WriteAllBytes($noteFile, $larger)
    $originalFiles = $manifest.files
    $manifest.files = @(foreach ($entry in $originalFiles) {
        if ($entry.path -ceq $note) { Get-FileRecord $note $payload } else { $entry }
    })
    Write-Json $manifestPath $manifest
    $limits.maxTotalBytes = $total
    $limits.maxMarkdownFileBytes = $larger.Length
    $limits.maxTeamMemoryBytes = $teamBytes.Length
    Write-Json $approvalsPath $approvalData
    foreach ($validate in $false,$true) {
        $fault = Invoke-Drill $version @($fallback) -ValidateOnly:$validate
        Assert-Check ($fault.exit -eq 9 -and $fault.phase -ceq 'V' -and $fault.fallbackSupplied -eq 1 -and
            $fault.capExceeded -eq 1 -and $fault.admissionFailures -eq 0) 'composite byte limit before scratch'
    }
    Assert-Rejected 'capExceeded' -Fallback @($fallback)
    $limits.maxTotalBytes = $total + 1
    $limits.maxFiles = $files.Count
    Write-Json $approvalsPath $approvalData
    foreach ($validate in $true,$false) {
        $receipt = Invoke-Drill $version @($fallback) -ValidateOnly:$validate
        Assert-Check ($receipt.exit -eq 0 -and $receipt.fallbackSupplied -eq 1 -and $receipt.verifiedHashes -eq $files.Count) 'composite exact count and bytes'
    }
    $initialClaims = [IO.File]::ReadAllText($claimsPath)
    # Fallbacks replace counted skips. Inject one extra zero-byte buffer after real assembly.
    $budget = (Select-String -LiteralPath $script -SimpleMatch 'Assert-CompositeBudget $primary.buffers').LineNumber
    $global:Ws3CompositeInjections = 0
    $inject = Set-PSBreakpoint -Script $script -Line $budget -Action {
        if ($result.fallbackSupplied -eq 1 -and $primary.buffers.Count -eq $policy.limits.maxFiles) {
            $primary.buffers.Add('synthetic-extra', @{bytes=0})
            $global:Ws3CompositeInjections++
        }
    }
    try {
        Assert-Rejected 'capExceeded' -Fallback @($fallback)
        Assert-Check ($global:Ws3CompositeInjections -eq 2) 'one extra buffer in each mode'
    } finally { Remove-PSBreakpoint -Breakpoint $inject; Remove-Variable Ws3CompositeInjections -Scope Global }

    foreach ($key in $savedLimits.Keys) { $limits[$key] = $savedLimits[$key] }
    [IO.File]::WriteAllBytes($approvalsPath, $originalPolicy)
    [IO.File]::WriteAllBytes($noteFile, $noteBytes)
    $manifest.files = $originalFiles
    Write-Json $manifestPath $manifest

    $snapshotPin = Get-FixturePin
    foreach ($validate in $true, $false) {
        foreach ($compound in $false, $true) {
            $fallbackArgs = if ($compound) { @($fallback) } else { @() }
            foreach ($binding in 'fixture', 'parent') {
                $pins = @{ FixtureApprovalSha256=$snapshotPin }
                if ($binding -ceq 'parent') { $pins.ExpectedParentApprovalSha256 = '0' * 64 }
                else { $pins.FixtureApprovalSha256 = '0' * 64 }
                $out = @(& $script -FixtureRoot $root -Version $version -FallbackVersions $fallbackArgs -ValidateOnly:$validate @pins)
                $code = $LASTEXITCODE
                $fault = $out[0] | ConvertFrom-Json
                Assert-Check ($out.Count -eq 1 -and $code -eq 9 -and $fault.exit -eq 9 -and $fault.phase -ceq 'V' -and
                    $fault.approvalInputInvalid -eq 1 -and $fault.admissionFailures -eq 1 -and $fault.capExceeded -eq 0 -and
                    [IO.File]::ReadAllText($claimsPath) -ceq $initialClaims -and
                    @(Get-ChildItem (Join-Path $backup 'restore-tests') -Force).Count -eq 0) 'Phase V authority rejection before writes'
                Write-Output "Phase V validateOnly=$validate fallback=$compound binding=$binding exit=9 invalid=1 admission=1 cap=0 claimDelta=0 targets=0"
            }
        }
    }
    $snapshotBytes = [IO.File]::ReadAllBytes($approvalsPath)
    $script:ws3SnapshotProbe = @{ Hits=0 }
    $afterAdmission = Set-PSBreakpoint -Script $script -Command Get-VersionLocation -Action {
        if ($ws3SnapshotProbe.Hits++ -eq 0) { [IO.File]::WriteAllText($approvalPath, '{}') }
    }
    try {
        foreach ($validate in $true,$false) {
            $ws3SnapshotProbe.Hits = 0
            [IO.File]::WriteAllBytes($approvalsPath,$snapshotBytes)
            $receipt = Invoke-Drill $version @($fallback) -ValidateOnly:$validate -Pin $snapshotPin
            Assert-Check ($ws3SnapshotProbe.Hits -eq 2 -and $receipt.exit -eq 0 -and $receipt.fallbackSupplied -eq 1 -and
                $receipt.approvalSha256 -ceq $snapshotPin.ToLowerInvariant() -and
                [IO.File]::ReadAllText($approvalsPath) -ceq '{}') 'primary and fallback reuse the admitted snapshot'
        }
        $initialClaims = [IO.File]::ReadAllText($claimsPath)
    } finally {
        Remove-PSBreakpoint -Breakpoint $afterAdmission
        Remove-Variable -Scope Script -Name ws3SnapshotProbe
        [IO.File]::WriteAllBytes($approvalsPath, $snapshotBytes)
    }
    $manifest.skipped = @(@{path=$standing; reason='vanished'; attempts=1; observedChange=$false; presentAtEnd=$false})
    $manifest.unrestorableRequiredCount = 0
    $manifest.unrestorableRequired = @()
    Write-Json $manifestPath $manifest
    Assert-Rejected 'missingRequired' -Fallback @($fallback)
    $manifest.skipped = @(@{path=$standing; reason='changing-after-3-attempts'; attempts=3; observedChange=$true; presentAtEnd=$true})
    Write-Json $manifestPath $manifest
    $fallbackStanding = Join-Path $fallbackPayload $standing
    [IO.File]::WriteAllText($fallbackStanding, 'Unapproved synthetic fallback prose.', $encoding)
    Assert-Rejected 'missingOrMismatch' -Fallback @($fallback)
    $savedFallbackFiles = $fallbackManifest.files
    $fallbackManifest.files = @(foreach ($entry in $savedFallbackFiles) {
        if ($entry.path -ceq $standing) { Get-FileRecord $standing $fallbackPayload } else { $entry }
    })
    Write-Json $fallbackManifestPath $fallbackManifest
    $approvalData.revocations.blockedContentSha256 = @((Get-FileHash $fallbackStanding).Hash.ToLowerInvariant())
    Write-Json $approvalsPath $approvalData
    Assert-Rejected 'admissionFailures' -Fallback @($fallback)
    $approvalData.revocations.blockedContentSha256 = @()
    Write-Json $approvalsPath $approvalData
    [IO.File]::WriteAllBytes($fallbackStanding, $standingBytes)
    $fallbackManifest.files = $savedFallbackFiles
    Write-Json $fallbackManifestPath $fallbackManifest
    $unrelated = Join-Path $backup 'versions\20261128T000000Z'
    Copy-Item -LiteralPath $fallback -Destination $unrelated -Recurse
    $fallbackManifest.createdUtc = '20261128T000000Z'
    Write-Json (Join-Path $unrelated 'manifest.json') $fallbackManifest
    $fallbackManifest.createdUtc = '20261130T000000Z'

    $logDir = "workspaces/$($ids[0])/memory/log"
    $logNote = "$logDir/current.md"
    [IO.Directory]::CreateDirectory((Join-Path $fallbackPayload $logDir)) | Out-Null
    [IO.File]::WriteAllBytes((Join-Path $fallbackPayload $logNote), $noteBytes)
    $logRecord = Get-FileRecord $logNote $fallbackPayload
    $ordinalPaths = [string[]]@($paths.ToArray() + $logNote)
    [Array]::Sort($ordinalPaths, [StringComparer]::Ordinal)
    $fallbackManifest.files = @(foreach ($path in $ordinalPaths) { Get-FileRecord $path $fallbackPayload })
    $ordinalDirs = [string[]]@($dirs.ToArray() + $logDir)
    [Array]::Sort($ordinalDirs, [StringComparer]::Ordinal)
    $fallbackManifest.dirs = $ordinalDirs
    $fallbackManifest.fileCount++
    $fallbackManifest.classCounts.logs++
    $fallbackManifest.perWorkspace.($ids[0]).logs++
    Write-Json $fallbackManifestPath $fallbackManifest

    [IO.File]::WriteAllBytes($standingFile, $standingBytes)
    [IO.File]::Delete($noteFile)
    $manifest.files = @($files | Where-Object path -cne $note)
    $manifest.classCounts.standing = 10
    $manifest.classCounts.notes = 0
    $manifest.perWorkspace[$ids[0]].standing = 1
    $manifest.perWorkspace[$ids[0]].notes = 0
    $manifest.skipped = @(@{path=$logNote; reason='changing-after-3-attempts'; attempts=3; observedChange=$true; presentAtEnd=$true})
    $manifest.fallbackNotePaths = @($logNote)
    $manifest.unrestorableRequired = @($logNote)
    $manifest.unrestorableRequiredCount = 1
    Write-Json $manifestPath $manifest
    Assert-Rejected 'missingRequired'
    Assert-Rejected 'missingRequired' -Fallback @($unrelated)
    $receipt = Invoke-Drill $version @($fallback)
    Assert-Check ($receipt.exit -eq 0 -and $receipt.phase -ceq 'W' -and $receipt.fallbackSupplied -eq 1 -and
        $receipt.dirs -eq 22 -and $receipt.files -eq 12) "F54 log Note and directory union: $($receipt | ConvertTo-Json -Compress)"

    $older = Join-Path $backup 'versions\20261129T000000Z'
    [IO.Directory]::CreateDirectory($older) | Out-Null
    $receipt = Invoke-Drill $version @($older,$fallback) -ValidateOnly
    Assert-Check ($receipt.exit -eq 0 -and $receipt.fallbackSupplied -eq 1) 'newest eligible fallback checked before unused older version'
    $manifest.skipped += @{path=$note; reason='changing-after-3-attempts'; attempts=3; observedChange=$true; presentAtEnd=$true}
    $manifest.fallbackNotePaths += $note
    $manifest.unrestorableRequired += $note
    $manifest.unrestorableRequiredCount = 2
    Write-Json $manifestPath $manifest
    $receipt = Invoke-Drill $version @($fallback) -ValidateOnly
    Assert-Check ($receipt.exit -eq 0 -and $receipt.dirs -eq 22 -and $receipt.fallbackSupplied -eq 1) 'ordinal fallback selects log/current before note'

    # W9 borrows the capture lock and verifies the admitted subset only for a claimed pending version.
    $pendingName = 'p-20261201T000000Z-1234567890abcdef'
    $pending = Join-Path $backup "pending\$pendingName"
    [IO.Directory]::CreateDirectory((Split-Path $pending -Parent)) | Out-Null
    Copy-Item -LiteralPath $version -Destination $pending -Recurse
    $pendingManifest = Join-Path $pending 'manifest.json'
    $heldLock = & $script -FixtureRoot $root -AcquireRunLock
    Assert-Check ($LASTEXITCODE -eq 0 -and $heldLock.IsOpen) 'W9 acquisition returns an open lease'
    try {
        $beforeClaim = [IO.File]::ReadAllText($claimsPath)
        $receipt = & $script -Version $pending -FixtureRoot $root -FixtureApprovalSha256 (Get-FixturePin) -ExpectedParentApprovalSha256 (Get-FixturePin) -RunLock $heldLock -VerifyCapturedSubset | ConvertFrom-Json
        Assert-Check ($LASTEXITCODE -eq 9 -and $receipt.phase -ceq 'V') 'unclaimed pending rejected'
        Assert-Check ([IO.File]::ReadAllText($claimsPath) -ceq $beforeClaim) 'unclaimed pending creates no drill claim'
        [IO.File]::AppendAllText($claimsPath, "claim $pendingName" + [char]10, $encoding)
        $manifest.approvalSha256 = '0' * 64
        Write-Json $pendingManifest $manifest
        $fault = & $script -Version $pending -FixtureRoot $root -FixtureApprovalSha256 (Get-FixturePin) -ExpectedParentApprovalSha256 (Get-FixturePin) -RunLock $heldLock -ValidateOnly | ConvertFrom-Json
        Assert-Check ($fault.exit -eq 9 -and $fault.admissionFailures -eq 1 -and $fault.approvalInputInvalid -eq 0 -and $fault.capExceeded -eq 0) 'pending provenance must match'
        $manifest.approvalSha256 = (Get-FixturePin).ToLowerInvariant()
        Write-Json $pendingManifest $manifest

        $receipt = & $script -Version $pending -FixtureRoot $root -FixtureApprovalSha256 (Get-FixturePin) -ExpectedParentApprovalSha256 (Get-FixturePin) -RunLock $heldLock -ValidateOnly | ConvertFrom-Json
        Assert-Check ($LASTEXITCODE -eq 9 -and $receipt.exit -eq 9 -and $receipt.missingRequired -eq 2) 'locked ValidateOnly reports incomplete pending version'
        $receipt = & $script -Version $pending -FixtureRoot $root -FixtureApprovalSha256 (Get-FixturePin) -ExpectedParentApprovalSha256 (Get-FixturePin) -RunLock $heldLock -VerifyCapturedSubset | ConvertFrom-Json
        Assert-Check ($LASTEXITCODE -eq 0 -and $receipt.phase -ceq 'W' -and $receipt.verifiedHashes -eq 11 -and
            $receipt.missingRequired -eq 2 -and $receipt.fallbackSupplied -eq 0) 'W9 verifies the captured subset with two known missing Notes'
        Assert-Check ($heldLock.IsOpen) 'W9 preserves the caller-owned lock'
        $pendingClaims = @([IO.File]::ReadAllLines($claimsPath))
        Assert-Check ($pendingClaims[-2] -cmatch '^claim (d-20261201T000000Z-[a-f0-9]{16})$' -and
            $pendingClaims[-1] -ceq ('release ' + $Matches[1])) 'W9 claims and releases with the capture stamp'
        $manifest.unrestorableRequired = @()
        $manifest.unrestorableRequiredCount = 0
        Write-Json $pendingManifest $manifest
        $receipt = & $script -Version $pending -FixtureRoot $root -FixtureApprovalSha256 (Get-FixturePin) -ExpectedParentApprovalSha256 (Get-FixturePin) -RunLock $heldLock -VerifyCapturedSubset | ConvertFrom-Json
        Assert-Check ($LASTEXITCODE -eq 9 -and $receipt.phase -ceq 'V') 'W9 rejects a missing-set mismatch'
        $receipt = & $script -Version $pending -FixtureRoot $root -FixtureApprovalSha256 (Get-FixturePin) -ExpectedParentApprovalSha256 (Get-FixturePin) -RunLock $heldLock -FallbackVersions @($fallback) | ConvertFrom-Json
        Assert-Check ($LASTEXITCODE -eq 0 -and $receipt.phase -ceq 'W' -and $receipt.verifiedHashes -eq 12 -and
            $receipt.fallbackSupplied -eq 1) 'W9 verifies the composite restore under the capture lock'
        Assert-Check (@(Get-ChildItem -LiteralPath (Join-Path $backup 'restore-tests') -Force).Count -eq 0) 'W9 scratch removed'
    } finally { $heldLock.Dispose() }

    [pscustomobject]@{ assertions = $assertions; status = 'passed' } | ConvertTo-Json -Compress
} finally {
    $temp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
    if ([IO.Path]::GetDirectoryName($root.TrimEnd('\')) -eq $temp -and
        [IO.Path]::GetFileName($root) -cmatch '\Aws3-restore-fixture-[a-f0-9]{32}\z' -and
        (Test-Path -LiteralPath $root)) { Remove-Item -LiteralPath $root -Recurse -Force }
}
