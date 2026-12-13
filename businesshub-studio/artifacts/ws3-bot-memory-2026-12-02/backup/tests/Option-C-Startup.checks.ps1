# Synthetic registered-layout startup and script-level filesystem trace for WS3 Option C.
param([string]$Case, [string]$Fixture, [switch]$AuthorityOnly)
$ErrorActionPreference = 'Stop'
$assertions = 0
function Assert-Trace([bool]$Condition, [string]$Label) {
    if (-not $Condition) { throw "Failed: $Label" }
    $script:assertions++
}

function Trace-Path($Value, [string]$Operation, [string]$Phase) {
    if (($Value -is [string] -or $Value -is [IO.FileSystemInfo]) -and
        ($Phase -ceq 'R' -or $Case -in 'names', 'dry' -or ($Case -like 'refuse-*' -and $Phase -ceq 'V'))) {
        $path = if ($Value -is [IO.FileSystemInfo]) { $Value.FullName } else { [string]$Value }
        if ($path -and [IO.Path]::IsPathRooted($path)) {
            $path = [IO.Path]::GetFullPath($path)
            if ($path -ieq $backupRoot -or $path.StartsWith($backupRoot + '\', [StringComparison]::OrdinalIgnoreCase)) {
                $trace.Add("$Operation|$path")
            }
        }
    }
    return ,$Value
}

function Add-PathTrace([string]$Code) {
    $tokens = $null
    $errors = $null
    $ast = [Management.Automation.Language.Parser]::ParseInput($Code, [ref]$tokens, [ref]$errors)
    if ($errors.Count) { throw 'Fixture copy does not parse.' }
    $edits = @(foreach ($node in $ast.FindAll({ param($n)
        $n -is [Management.Automation.Language.CommandAst] -or
        $n -is [Management.Automation.Language.MemberExpressionAst]
    }, $true)) {
        $target = $null
        $operation = $null
        if ($node -is [Management.Automation.Language.CommandAst]) {
            if ($node.InvocationOperator -in 'Dot', 'Ampersand') {
                $target = $node.CommandElements[0]
                $operation = 'script'
            } elseif ($node.GetCommandName() -match '^(Get-Item|Get-ChildItem|Test-Path|Resolve-Path|Get-Content|Get-FileHash|Set-Content|Add-Content|Out-File|New-Item|Remove-Item|Copy-Item|Move-Item)$') {
                $operation = $node.GetCommandName()
                for ($i = 1; $i -lt $node.CommandElements.Count; $i++) {
                    $element = $node.CommandElements[$i]
                    if ($element.ParameterName -in 'LiteralPath','Path','Destination','FilePath') {
                        $argument = if ($element.Argument) { $element.Argument } else { $node.CommandElements[$i + 1] }
                        [pscustomobject]@{ Target = $argument.Extent; Operation = $operation }
                    }
                }
                if ($node.CommandElements[1] -isnot [Management.Automation.Language.CommandParameterAst]) {
                    $target = $node.CommandElements[1]
                }
            }
        } elseif ($node -is [Management.Automation.Language.InvokeMemberExpressionAst]) {
            $member = $node.Member.Value
            $type = $node.Expression.TypeName.FullName
            if ($node.Static -and ($type -match '^(System\.)?IO\.(File|Directory|FileStream|DriveInfo)$' -or
                ($type -like 'Ws3*' -and $member -in 'DirectoryHasNoDataStreams','OpenApproval','IsCurrentRegularFile','HasCanonicalPath','CreateNewDirectory','Open'))) {
                $operation = "$type.$member"
                $target = $node.Arguments[0]
                if ($member -in 'Move','Copy','Replace') {
                    [pscustomobject]@{ Target = $node.Arguments[1].Extent; Operation = $operation }
                }
            } elseif (-not $node.Static -and $member -match '^(GetFileSystemInfos|GetFiles|GetDirectories|Enumerate.*|Refresh|Delete|Create|Open.*|MoveTo|CopyTo)$') {
                $operation = $member
                $target = $node.Expression
            }
        } elseif (-not $node.Static -and $node.Member.Value -in 'Exists','Attributes','LastWriteTimeUtc','Length') {
            $operation = $node.Member.Value
            $target = $node.Expression
        }
        if ($target) { [pscustomobject]@{ Target = $target.Extent; Operation = $operation } }
    })
    # Insert wrappers from right to left, keeping nested expressions intact.
    $insertions = foreach ($edit in $edits) {
        [pscustomobject]@{ Offset=$edit.Target.StartOffset; Other=-$edit.Target.EndOffset; Text='$(Trace-Path (' }
        [pscustomobject]@{ Offset=$edit.Target.EndOffset; Other=-$edit.Target.StartOffset; Text=(') ''{0}'' $result.phase)' -f $edit.Operation) }
    }
    foreach ($insertion in ($insertions | Sort-Object Offset, Other -Descending)) {
        $Code = $Code.Insert($insertion.Offset, $insertion.Text)
    }
    return $Code
}

$temp = [IO.Path]::Combine([Environment]::GetFolderPath('LocalApplicationData'), 'Temp')
if ($Case) {
    if ([IO.Path]::GetDirectoryName($Fixture) -ine $temp -or
        [IO.Path]::GetFileName($Fixture) -cnotmatch '\Aws3-backup-fixture-[0-9a-f]{32}\z') { throw 'Invalid fixture root.' }
    $backupRoot = Join-Path $Fixture 'backup'
    $bin = Join-Path $backupRoot 'bin'
    $entry = Join-Path $bin 'Backup-BotMemory.ps1'
    $gates = Join-Path $bin 'WS3-Gates.ps1'
    $drill = Join-Path $bin 'Restore-Drill.ps1'
    $lock = Join-Path $backupRoot 'run.lock'
    $trace = [Collections.Generic.List[string]]::new()
    Assert-Trace ($PSVersionTable.PSVersion.Major -eq 5 -and $PSVersionTable.PSVersion.Minor -eq 1 -and
        -not ('Ws3RestoreNative' -as [type]) -and -not ('Ws3BackupNative' -as [type])) "$Case starts in fresh Windows PowerShell 5.1"
    if ($Case -eq 'restore') {
        $version = @(Get-ChildItem -LiteralPath (Join-Path $backupRoot versions) -Directory)[0].FullName
        $receipt = & $drill -Version $version | ConvertFrom-Json
        Assert-Trace ($LASTEXITCODE -eq 0 -and $receipt.phase -ceq 'W' -and $receipt.verifiedHashes -eq 12) 'Standalone Phase V opens the existing lock and restores'
        $stream = [IO.File]::Open($lock, 'Open', 'ReadWrite', 'None')
        $stream.Dispose()
    } elseif ($Case -like 'refuse-*') {
        $options = @{}
        if ($Case -ceq 'refuse-acquire') { $options.AcquireRunLock = $true }
        else { $options.CreateRunLock = $true }
        $receipt = & $drill @options | ConvertFrom-Json
        Assert-Trace ($LASTEXITCODE -eq 9 -and $receipt.phase -ceq 'V' -and $receipt.offAllowlist -eq 1) 'Live-mode switch refusal'
        Assert-Trace (($trace -join ',') -ceq "script|$gates") 'Restore switch checked before backup-data access'
    } else {
        $trace.Add("launch|$entry")
        $arguments = @(switch ($Case) {
            'f1' { '-Trigger', 'manual' }
            'f2' { '-Trigger', 'manual' }
            'f4' { '-Trigger', 'manual' }
            'manual' { '-Trigger', 'manual' }
            'scheduled' { '-Trigger', 'scheduled' }
            'collision' { '-Trigger', 'scheduled' }
            'names' { '-DryRun', '-NamesOnly' }
            'f20' { '-DryRun', '-NamesOnly' }
            'f21' { '-Trigger', 'manual' }
            'f51-invalid-gate' { '-Trigger', 'scheduled' }
            'f51-maxfiles' { '-Trigger', 'manual' }
            'f51-gate' { '-Trigger', 'scheduled' }
            'f51-gate-manual' { '-Trigger', 'manual' }
            'f51-tag-manual' { '-Trigger', 'manual', '-CorrelationId', 'ReviewSampleOnly' }
            'f51-tag-scheduled' { '-Trigger', 'scheduled', '-CorrelationId', 'ReviewSampleOnly' }
            'mismatch-manual' { '-Trigger', 'manual' }
            'mismatch-scheduled' { '-Trigger', 'scheduled' }
            default { '-DryRun' }
        })
        $probe = @{current=$false; sharingViolation=$false; reopened=$false; hits=0}
        $hook = $null
        if ($Case -in 'manual','scheduled') {
            $hook = Set-PSBreakpoint -Script $entry -Command Write-Output -Action {
                $probe.hits++
                $probe.current = $runLease.IsCurrent($lockPath)
                try { [IO.File]::Open($lockPath, 'Open', 'ReadWrite', 'None').Dispose() }
                catch [IO.IOException] { $probe.sharingViolation = ($_.Exception.GetBaseException().HResult -band 65535) -eq 32 }
            }
        }
        try {
            $raw = @(& $entry @arguments *>&1)
            $exitCode = $LASTEXITCODE
        } finally { if ($hook) { Remove-PSBreakpoint $hook } }
        Assert-Trace ($raw.Count -eq 1 -and $raw[0] -cnotmatch 'ReviewSampleOnly') "$Case single summary without raw label"
        $receipt = $raw[0] | ConvertFrom-Json
        $expectedTrace = "launch|$entry,script|$gates"
        if ($Case -in 'f51-tag-manual','f51-tag-scheduled') { $expectedTrace = "launch|$entry" }
        if (($trace -join ',') -cne $expectedTrace) {
            [pscustomobject]@{ assertions=$assertions; forbidden=@($trace | Select-Object -Skip 2); backupExit=$exitCode } |
                ConvertTo-Json -Compress
            exit 17
        }
        Assert-Trace (($trace -join ',') -ceq $expectedTrace) "$Case Phase R I/O ($($trace -join ','))"
        $actualProcess = [Diagnostics.Process]::GetCurrentProcess()
        Assert-Trace ($receipt.runId -ceq ('{0}-{1}' -f $actualProcess.Id, $actualProcess.StartTime.ToUniversalTime().Ticks)) "$Case process attribution"
        if ($Case -in 'f1','f2','f4') {
            Assert-Trace ($exitCode -eq 3 -and $receipt.exit -eq 3 -and $receipt.step -ceq 'R3' -and
                $receipt.published -eq 0 -and $receipt.sourceBodyOpens -eq 0 -and $receipt.logWritten -eq 0) "$Case missing required input at R3"
        } elseif ($Case -eq 'f20') {
            Assert-Trace ($exitCode -eq 6 -and $receipt.step -ceq 'R3' -and $receipt.sourceBodyOpens -eq 0 -and
                $receipt.deniedInScope -eq 1 -and $receipt.offAllowlist -eq 1 -and
                $receipt.excludedDepth.threads -eq 1 -and $receipt.excludedDepth.other -eq 1 -and $receipt.logWritten -eq 0) 'F20 exclusion counts before body or backup-data I/O'
        } elseif ($Case -like 'f51-tag-*') {
            Assert-Trace ($exitCode -eq 1 -and $receipt.step -ceq 'R0' -and
                $receipt.published -eq 0 -and $receipt.logWritten -eq 0 -and $receipt.sourceBodyOpens -eq 0 -and
                [string]::IsNullOrEmpty($receipt.version)) 'F51 unsupported correlation argument refusal'
        } elseif ($Case -in 'f21','f51-gate','f51-gate-manual') {
            Assert-Trace ($exitCode -eq 2 -and $receipt.step -ceq 'R2' -and $receipt.gate.K2 -gt 0 -and $receipt.approvalInputInvalid -eq 0 -and $receipt.capExceeded -eq 0 -and
                $receipt.sourceBodyOpens -eq 0 -and $receipt.logWritten -eq 0 -and $receipt.published -eq 0) 'F21 path gate before body or backup-data I/O'
        } elseif ($Case -in 'f51-invalid-gate','f51-maxfiles') {
            $invalid = [int]($Case -ceq 'f51-invalid-gate')
            $trigger = if ($invalid) { 'scheduled' } else { 'manual' }
            $observed = (Get-FileHash -LiteralPath (Join-Path $Fixture 'approvals.json')).Hash.ToLowerInvariant()
            Assert-Trace ($exitCode -eq 8 -and $receipt.exit -eq 8 -and $receipt.step -ceq 'R2' -and
                $receipt.trigger -ceq $trigger -and $receipt.approvalSha256 -ceq $observed -and
                $receipt.approvalInputInvalid -eq $invalid -and $receipt.admissionFailures -eq $invalid -and
                $receipt.capExceeded -eq (1 - $invalid) -and $receipt.gate.total -eq 0 -and
                $receipt.published -eq 0 -and $receipt.sourceBodyOpens -eq 0 -and
                $receipt.logWritten -eq 0 -and $receipt.logMissing -eq 1) "$Case R2 refusal counters"
        } elseif ($Case -eq 'f3-dry') {
            Assert-Trace ($exitCode -eq 3 -and $receipt.exit -eq 3 -and $receipt.step -ceq 'R4' -and
                $receipt.sourceBodyOpens -eq 2 -and $receipt.gate.total -eq 0 -and
                $receipt.logWritten -eq 0 -and $receipt.captureWrites -eq 0) 'F3 dry-run stable invalid JSON'
        } elseif ($Case -in 'manual','scheduled') {
            Assert-Trace ($exitCode -eq 0 -and $receipt.logWritten -eq 1 -and $receipt.trigger -ceq $Case) "$Case acquires W1 and records P3"
            $row = Get-Content -LiteralPath (Join-Path $backupRoot 'runs.log') -Tail 1 | ConvertFrom-Json
            $manifest = Get-Content -Raw -LiteralPath (Join-Path $backupRoot "versions/$($receipt.version)/manifest.json") | ConvertFrom-Json
            Assert-Trace ($receipt.published -eq 1 -and $row.runId -ceq $receipt.runId -and $row.trigger -ceq $Case -and
                $manifest.runId -ceq $receipt.runId -and $manifest.trigger -ceq $Case -and
                $manifest.approvalSha256 -ceq $receipt.approvalSha256 -and
                $row.approvalSha256 -ceq $receipt.approvalSha256) "$Case owns the P3 row and manifest under the same pin"
            $stream = [IO.File]::Open($lock, 'Open', 'ReadWrite', 'None')
            try { $probe.reopened = $stream.CanWrite } finally { $stream.Dispose() }
            Assert-Trace ($probe.hits -eq 1 -and $probe.current -and $probe.sharingViolation -and $probe.reopened) "$Case P3 owns same-root lease through summary and releases on return"
        } elseif ($Case -ceq 'collision') {
            $manifest = Get-Content -Raw -LiteralPath (Join-Path $backupRoot "versions/$($receipt.stamp)/manifest.json") | ConvertFrom-Json
            $row = Get-Content -LiteralPath (Join-Path $backupRoot 'runs.log') -Tail 1 | ConvertFrom-Json
            Assert-Trace ($exitCode -ne 0 -and $receipt.published -eq 0 -and $receipt.trigger -ceq 'scheduled' -and
                $row.runId -ceq $receipt.runId -and $row.trigger -ceq 'scheduled' -and
                $manifest.runId -cne $receipt.runId -and $manifest.trigger -ceq 'manual') 'F51 same-second collision preserves original attribution'
        } elseif ($Case -like 'mismatch-*') {
            $observed = (Get-FileHash -LiteralPath (Join-Path $Fixture 'approvals.json')).Hash.ToLowerInvariant()
            Assert-Trace ($exitCode -eq 8 -and $receipt.step -ceq 'R2' -and $receipt.approvalSha256 -ceq $observed -and
                $receipt.trigger -ceq $Case.Substring(9) -and $receipt.sourceBodyOpens -eq 0 -and
                $receipt.approvalInputInvalid -eq 1 -and $receipt.admissionFailures -eq 1 -and $receipt.capExceeded -eq 0 -and
                $receipt.logWritten -eq 0 -and $receipt.published -eq 0) "$Case rejects readable mismatch before W1"
        } else {
            $step = if ($Case -ceq 'names') { 'R3' } else { 'R4' }
            Assert-Trace ($exitCode -eq 0 -and $receipt.step -ceq $step -and $receipt.guard5 -ceq 'notEvaluated' -and
                $receipt.logWritten -eq 0 -and $receipt.published -eq 0 -and
                $receipt.sourceBodyOpens -eq $(if ($Case -ceq 'names') { 0 } else { 24 })) "$Case dry-run result: $($receipt | ConvertTo-Json -Compress -Depth 8)"
        }
    }
    [pscustomobject]@{ assertions=$assertions; case=$Case; p3Probe=$probe; runId=$receipt.runId; trigger=$receipt.trigger; stamp=$receipt.stamp; published=$receipt.published; logMissing=$receipt.logMissing; backupExit=$exitCode; step=$receipt.step; sourceBodyOpens=$receipt.sourceBodyOpens; logWritten=$receipt.logWritten; approvalInputInvalid=$receipt.approvalInputInvalid; admissionFailures=$receipt.admissionFailures; capExceeded=$receipt.capExceeded; gateTotal=$receipt.gate.total; trace=@($trace.ToArray()) } | ConvertTo-Json -Compress
    exit 0
}

$fixtureRoot = Join-Path $temp ('ws3-backup-fixture-' + [guid]::NewGuid().ToString('N'))
$sourceRoot = Join-Path $fixtureRoot 'source'
$backupRoot = Join-Path $fixtureRoot 'backup'
$bin = Join-Path $backupRoot 'bin'
$approval = Join-Path $fixtureRoot 'approvals.json'
$entry = Join-Path $bin 'Backup-BotMemory.ps1'
$lock = Join-Path $backupRoot 'run.lock'
$utf8 = [Text.UTF8Encoding]::new($false)
$sourceDir = Split-Path -Parent $PSScriptRoot
. (Join-Path $sourceDir 'WS3-Gates.ps1')

function Invoke-FreshCase([string]$Name) {
    $json = & "$PSHOME\powershell.exe" -NoProfile -NonInteractive -File $PSCommandPath -Case $Name -Fixture $fixtureRoot
    Assert-Trace ($LASTEXITCODE -eq 0) "$Name child exit 0 ($json)"
    $script:assertions += ($json | ConvertFrom-Json).assertions
    if ($Name -in 'f1','f2','f4') { Write-Output "$Name passed: R3/3, published=0, sourceBodyOpens=0, logWritten=0, two bootstrap code paths, zero traced backup-data operations." }
    if ($Name -eq 'f3-dry') { Write-Output 'F3 dry-run passed: R4/3, two source opens, zero traced backup-data operations.' }
    if ($Name -in 'f20','f21') { Write-Output "$Name passed with zero source body opens and zero traced backup-data operations." }
}

# These direct fixture children establish process identity for synthetic cases.
function Invoke-ObservedCase([string]$Name) {
    $info = [Diagnostics.ProcessStartInfo]::new()
    $info.FileName = Join-Path $PSHOME 'powershell.exe'
    $info.Arguments = "-NoProfile -NonInteractive -File `"$PSCommandPath`" -Case $Name -Fixture `"$fixtureRoot`""
    $info.UseShellExecute = $false
    $info.RedirectStandardOutput = $true
    $info.CreateNoWindow = $true
    $child = [Diagnostics.Process]::Start($info)
    try {
        $identity = '{0}-{1}' -f $child.Id, $child.StartTime.ToUniversalTime().Ticks
        $out = $child.StandardOutput.ReadToEnd()
        $child.WaitForExit()
        Assert-Trace ($child.ExitCode -eq 0 -and $out -cnotmatch 'ReviewSampleOnly') "$Name child exit and output"
        $evidence = $out | ConvertFrom-Json
        Assert-Trace ($evidence.runId -ceq $identity) "$Name child identity"
        Write-Host ("parent={0} child={1} executable={2} args={3} wrapperExit={4} evidence={5}" -f $PID,$identity,$info.FileName,$info.Arguments,$child.ExitCode,$out.Trim())
        if ($Name -ceq 'f51-gate') {
            Assert-Trace ($evidence.trigger -ceq 'scheduled' -and $evidence.logMissing -eq 1) 'F51 refused child missing log'
        }
        $script:assertions += $evidence.assertions
        return $evidence
    } finally { $child.Dispose() }
}
function Set-FixtureLiteral([string]$Code, [string]$Original, [string]$Replacement) {
    if ([regex]::Matches($Code, [regex]::Escape($Original)).Count -ne 1) { throw "Unexpected fixture substitution: $Original" }
    return $Code.Replace($Original, $Replacement)
}

try {
    $exportPath = Join-Path $sourceDir 'register-r2-task.xml'
    Assert-Trace ((Get-FileHash -LiteralPath $exportPath).Hash -ceq 'BE312B1919069E0179567B9EAE389EF47875EBB38C5050E4FE591CA42082CCB4') 'F39 registration export pin'
    [xml]$registration = Get-Content -Raw -LiteralPath $exportPath
    $triggers = @($registration.Task.Triggers.ChildNodes | Where-Object NodeType -EQ Element)
    $boundary = [string]$triggers[0].StartBoundary
    Assert-Trace ($triggers.Count -eq 1 -and $triggers[0].LocalName -ceq 'CalendarTrigger' -and
        $triggers[0].ScheduleByDay.DaysInterval -eq 1 -and $boundary -match '(Z|[+-]\d\d:\d\d)$' -and
        [DateTimeOffset]::Parse($boundary).UtcDateTime.ToString('yyyy-MM-ddTHH:mm:ssZ') -ceq '2026-12-10T20:00:00Z') 'F39 normalized daily boundary'
    $registrationReceipt = Get-Content -Raw -LiteralPath (Join-Path $sourceDir 'delivery-register-r2.md')
    $next = [regex]::Match($registrationReceipt, 'NextRunTime=(\d{4}-[^\s`]+[+-]\d\d:\d\d)')
    Assert-Trace ($next.Success -and [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTimeOffset]::Parse($next.Groups[1].Value),'SE Asia Standard Time').ToString('HH:mm') -ceq '03:00') 'F39 recorded next run in Jakarta'
    $manual = (Select-String -LiteralPath (Join-Path $sourceDir '../design-r8.md') -Pattern '^\s+`& "\$env:SystemRoot.*-Trigger manual`$').Line.Trim().Trim([char]96)
    $tokens = $null; $parseErrors = $null
    $parsed = [Management.Automation.Language.Parser]::ParseInput($manual,[ref]$tokens,[ref]$parseErrors)
    $calls = @($parsed.FindAll({param($ast) $ast -is [Management.Automation.Language.CommandAst]},$true))
    Assert-Trace ($parseErrors.Count -eq 0 -and $parsed.EndBlock.Statements.Count -eq 1 -and $calls.Count -eq 1 -and
        $calls[0].InvocationOperator -eq 'Ampersand' -and $registration.Task.Actions.Exec.Command -ieq "$PSHOME\powershell.exe" -and
        $registration.Task.Actions.Exec.Arguments -ceq '-NoProfile -NonInteractive -File D:\omb-memory-backup\bin\Backup-BotMemory.ps1 -Trigger scheduled') 'F39 command parse and scheduled action'
    Write-Output "F39 registration export, manual parse, raw boundary $boundary and 03:00 Jakarta passed."
    [void][IO.Directory]::CreateDirectory($bin)
    $dirs = @('workspaces') + @(foreach ($id in $ids) { "workspaces/$id"; "workspaces/$id/memory" })
    foreach ($dir in $dirs) { [void][IO.Directory]::CreateDirectory((Join-Path $sourceRoot $dir)) }
    foreach ($path in (@($ids | ForEach-Object { "workspaces/$_/MEMORY.md" }) + 'team-memory.json')) {
        $full = Join-Path $sourceRoot $path
        $body = if ($path -ceq 'team-memory.json') { '{"fixture":true}' } else { 'Synthetic standing memory.' }
        [IO.File]::WriteAllText($full, $body, $utf8)
    }
    $policy = @{
        schema = 2; policyRevision = 1; gateProfile = $ws3GateProfile
        limits = @{ maxMarkdownFileBytes = 1024; maxTeamMemoryBytes = 1024; maxTotalBytes = 16384; maxFiles = 16; maxManifestBytes = 65536 }
        revocations = @{ blockedVersions = @(); blockedContentSha256 = @() }
    }
    [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $policy -Depth 5), $utf8)
    $pin = (Get-FileHash -LiteralPath $approval).Hash
    foreach ($file in 'Backup-BotMemory.ps1','Restore-Drill.ps1','WS3-Gates.ps1') {
        $code = [IO.File]::ReadAllText((Join-Path $sourceDir $file))
        if ($file -ceq 'WS3-Gates.ps1') {
            $code = Set-FixtureLiteral $code "'C:\Program Files\OpenMausBot-WS3-Approval\approved-content-basis.json'" "'$approval'"
            $code = Set-FixtureLiteral $code '$ws3LiveApprovalSha256 = $null' ('$ws3LiveApprovalSha256 = ' + "'$pin'")
        } else {
            $code = Set-FixtureLiteral $code '[IO.Path]::Combine([Environment]::GetFolderPath(''UserProfile''), ''.openmausbot'')' "'$sourceRoot'"
            $code = Set-FixtureLiteral $code '$backup = ''D:\omb-memory-backup''' ('$backup = ' + "'$backupRoot'")
            if ($file -ceq 'Backup-BotMemory.ps1') {
                $code = Set-FixtureLiteral $code '$now = [datetime]::UtcNow' '$now = [datetime]::new(2026,12,1,0,0,0,[DateTimeKind]::Utc).AddDays([int]($Case -ceq ''scheduled''))'
            }
        }
        $instrumented = Add-PathTrace $code
        if ($AuthorityOnly -and $file -ceq 'Restore-Drill.ps1') {
            $instrumented = @'
param($RunLock, $Version, $FallbackVersions, [switch]$ValidateOnly, [switch]$ReadHistory,
    [switch]$VerifyCapturedSubset, $ExpectedParentApprovalSha256, $EligibleFallbackNotePaths)
$manifest = Get-Content -Raw -LiteralPath (Join-Path $Version 'manifest.json') | ConvertFrom-Json
if ($ExpectedParentApprovalSha256 -cne $manifest.approvalSha256) { throw 'Synthetic drill received the wrong parent digest.' }
@{ exit=0; phase='W'; missingRequired=0; verifiedHashes=$manifest.fileCount; fallbackSupplied=0; manifest=$manifest } |
    ConvertTo-Json -Compress -Depth 12
exit 0
'@
        }
        [IO.File]::WriteAllText((Join-Path $bin $file), $instrumented, $utf8)
        if ($file -ceq 'Backup-BotMemory.ps1') { $backupCode = $code }
    }

    $initialFiles = @(Get-ChildItem -File -Recurse -LiteralPath $backupRoot).FullName -join '|'
    Invoke-FreshCase f1
    [IO.File]::WriteAllText((Join-Path $sourceRoot "workspaces/$($ids[0])/memory/note.md"), 'Synthetic standing memory.', $utf8)
    $teamPath = Join-Path $sourceRoot 'team-memory.json'
    $savedTeam = Join-Path $fixtureRoot 'saved-team.json'
    [IO.File]::Move($teamPath, $savedTeam)
    Invoke-FreshCase f2
    [IO.File]::WriteAllText($teamPath, '{broken', $utf8)
    Invoke-FreshCase f3-dry
    [IO.File]::Copy($savedTeam, $teamPath, $true)
    $standingPath = Join-Path $sourceRoot "workspaces/$($ids[0])/MEMORY.md"
    $savedStanding = Join-Path $fixtureRoot 'saved-standing.md'
    [IO.File]::Move($standingPath, $savedStanding)
    Invoke-FreshCase f4
    [IO.File]::Move($savedStanding, $standingPath)
    $memory = Join-Path $sourceRoot "workspaces/$($ids[0])/memory"
    $extras = Join-Path $fixtureRoot 'saved-exclusions'
    [void][IO.Directory]::CreateDirectory($extras)
    foreach ($name in '.env.md','stray.txt') { [IO.File]::WriteAllText((Join-Path $memory $name), 'Fixture.', $utf8) }
    foreach ($name in 'threads','other') { [void][IO.Directory]::CreateDirectory((Join-Path $memory $name)) }
    Invoke-FreshCase f20
    foreach ($name in '.env.md','stray.txt','threads','other') { Move-Item -LiteralPath (Join-Path $memory $name) -Destination $extras }
    $gatePath = Join-Path $memory ('A' + 'KIAABCDEFGHIJKLMNOP.md')
    [IO.File]::WriteAllText($gatePath, 'Fixture.', $utf8)
    Invoke-FreshCase f21
    $gatesPath = Join-Path $bin 'WS3-Gates.ps1'
    $validGates = [IO.File]::ReadAllText($gatesPath)
    [IO.File]::WriteAllText($gatesPath, (Set-FixtureLiteral $validGates $pin ('0' * 64)), $utf8)
    Invoke-ObservedCase 'f51-invalid-gate' | Out-Null
    [IO.File]::WriteAllText($gatesPath, $validGates, $utf8)
    $beforeManual = Invoke-ObservedCase 'f51-gate'
    Move-Item -LiteralPath $gatePath -Destination $extras
    Invoke-FreshCase names
    Invoke-FreshCase dry
    $validPolicy = [IO.File]::ReadAllBytes($approval)
    $policy.limits.maxFiles = 11
    [IO.File]::WriteAllText($approval, (ConvertTo-Json -InputObject $policy -Depth 5), $utf8)
    $limitedPin = (Get-FileHash -LiteralPath $approval).Hash
    [IO.File]::WriteAllText($gatesPath, (Set-FixtureLiteral $validGates $pin $limitedPin), $utf8)
    Invoke-ObservedCase 'f51-maxfiles' | Out-Null
    [IO.File]::WriteAllBytes($approval, $validPolicy)
    [IO.File]::WriteAllText($gatesPath, $validGates, $utf8)
    Assert-Trace ((@(Get-ChildItem -File -Recurse -LiteralPath $backupRoot).FullName -join '|') -ceq $initialFiles) 'F20/F22 create no data, log row or manifest'
    $manualSuccess = Invoke-ObservedCase manual
    $firstManifest = Join-Path $backupRoot 'versions/20261201T000000Z/manifest.json'
    $manualManifest = Get-Content -Raw -LiteralPath $firstManifest | ConvertFrom-Json
    Move-Item -LiteralPath (Join-Path $extras ([IO.Path]::GetFileName($gatePath))) -Destination $gatePath
    $afterManual = Invoke-ObservedCase 'f51-gate'
    $manualRefusal = Invoke-ObservedCase 'f51-gate-manual'
    Assert-Trace ($beforeManual.runId -cne $afterManual.runId -and
        $beforeManual.runId -cne $manualManifest.runId -and $afterManual.runId -cne $manualManifest.runId -and
        $afterManual.stamp -ceq $manualManifest.createdUtc -and $manualManifest.trigger -ceq 'manual') 'F51 same fixture second, independent children'
    $rows = @(Get-Content -LiteralPath (Join-Path $backupRoot 'runs.log') | ForEach-Object { $_ | ConvertFrom-Json })
    Assert-Trace ($rows.Count -eq 1 -and $rows[0].runId -ceq $manualManifest.runId) 'F51 only prior manual success owns a log row'
    foreach ($tagCase in 'f51-tag-manual','f51-tag-scheduled') { [void](Invoke-ObservedCase $tagCase) }
    Move-Item -LiteralPath $gatePath -Destination $extras
    Write-Output 'F51 direct children passed gate refusal before/after manual success, same fixture second and unsupported tag refusal.'
    $firstManifestHash = (Get-FileHash -LiteralPath $firstManifest).Hash
    [IO.File]::WriteAllText((Join-Path $sourceRoot "workspaces/$($ids[0])/memory/note.md"), 'Scheduled mutation.', $utf8)
    Invoke-FreshCase collision
    Assert-Trace ((Get-FileHash -LiteralPath $firstManifest).Hash -ceq $firstManifestHash) 'F51 same-second collision preserves original manifest bytes'
    $scheduledSuccess = Invoke-ObservedCase scheduled
    $artifactOwners = @(Get-Content -LiteralPath (Join-Path $backupRoot 'runs.log') | ForEach-Object { $_ | ConvertFrom-Json })
    $artifactOwners += @(Get-ChildItem -LiteralPath (Join-Path $backupRoot 'versions') -Directory | ForEach-Object {
        Get-Content -Raw -LiteralPath (Join-Path $_.FullName 'manifest.json') | ConvertFrom-Json
    })
    foreach ($pair in @(@($manualSuccess,$manualRefusal),@($scheduledSuccess,$afterManual))) {
        $success,$refusal = $pair
        $records = @(foreach ($item in $pair) {
            [pscustomobject]@{ label='ReviewSampleOnly'; runId=$item.runId; trigger=$item.trigger; published=$item.published }
        })
        Assert-Trace ($success.runId -cne $refusal.runId -and $success.trigger -ceq $refusal.trigger -and
            $success.published -eq 1 -and $refusal.backupExit -eq 2 -and $refusal.logMissing -eq 1) 'F51 distinct same-trigger positive and negative children'
        foreach ($bound in @($refusal,$null)) {
            $matchesForChild = @($records | Where-Object { $bound -and $_.runId -ceq $bound.runId -and $_.trigger -ceq $bound.trigger })
            $owned = @($artifactOwners | Where-Object { $bound -and $_.runId -ceq $bound.runId -and $_.trigger -ceq $bound.trigger })
            Assert-Trace ($owned.Count -eq 0) 'F51 no other child log or manifest claimed'
            if ($bound) {
                Assert-Trace ($matchesForChild.Count -eq 1 -and $matchesForChild[0].published -eq 0) 'F51 bound negative selects only its own record'
            } else {
                Assert-Trace ($matchesForChild.Count -eq 0) 'F51 withheld identity leaves publication unknown'
            }
        }
        Write-Output "F51 synthetic trigger=$($success.trigger) success=$($success.runId) refusal=$($refusal.runId) boundPublished=0 withheldPublished=unknown crossClaims=0"
    }
    foreach ($item in Get-ChildItem -LiteralPath $backupRoot -Force -Recurse) {
        Assert-Trace (-not $item.Name.Contains('ReviewSampleOnly')) 'F51 fixture filename label absent'
        if (-not $item.PSIsContainer) {
            $bytes = [IO.File]::ReadAllBytes($item.FullName)
            $payload = [Text.Encoding]::GetEncoding(28591).GetString($bytes)
            foreach ($encoding in @([Text.Encoding]::UTF8,[Text.Encoding]::Unicode,[Text.Encoding]::BigEndianUnicode)) {
                $needle = [Text.Encoding]::GetEncoding(28591).GetString($encoding.GetBytes('ReviewSampleOnly'))
                Assert-Trace (-not $payload.Contains($needle)) 'F51 fixture bytes label absent'
            }
        }
    }
    $claim = 'p-20261202T000000Z-0123456789abcdef'
    [void][IO.Directory]::CreateDirectory((Join-Path $backupRoot "pending/$claim"))
    $claims = Join-Path $backupRoot 'claims.log'
    [IO.File]::AppendAllText($claims, ("claim $claim" + "`n"), $utf8)
    $claimsHash = (Get-FileHash -LiteralPath $claims).Hash
    $runsHash = (Get-FileHash -LiteralPath (Join-Path $backupRoot 'runs.log')).Hash
    Invoke-FreshCase names
    Invoke-FreshCase dry
    Assert-Trace ((Get-FileHash -LiteralPath $claims).Hash -ceq $claimsHash -and
        (Get-FileHash -LiteralPath (Join-Path $backupRoot 'runs.log')).Hash -ceq $runsHash -and
        [IO.Directory]::Exists((Join-Path $backupRoot "pending/$claim"))) 'F43 dry modes leave attributed pending claim and prior P3 evidence intact'
    $publishedVersions = @(Get-ChildItem -LiteralPath (Join-Path $backupRoot 'versions') -Directory)
    Assert-Trace ($publishedVersions.Count -gt 0) 'startup fixture publishes a version'
    foreach ($version in $publishedVersions) {
        $manifest = Get-Content -LiteralPath (Join-Path $version.FullName 'manifest.json') -Raw | ConvertFrom-Json
        Assert-Trace ($manifest.approvalSha256 -ceq $pin.ToLowerInvariant()) 'startup manifest records the synthetic approval digest'
    }
    if (-not $AuthorityOnly) {
        Invoke-FreshCase restore
        Invoke-FreshCase refuse-acquire
        Invoke-FreshCase refuse-create
    }
    $runs = Join-Path $backupRoot 'runs.log'
    $beforeMismatch = (Get-FileHash -LiteralPath $runs).Hash
    $approvalBytes = [IO.File]::ReadAllBytes($approval)
    [IO.File]::AppendAllText($approval, [Environment]::NewLine, $utf8)
    Invoke-FreshCase mismatch-manual
    Invoke-FreshCase mismatch-scheduled
    Assert-Trace ((Get-FileHash -LiteralPath $runs).Hash -ceq $beforeMismatch) 'R2 refusals preserve the prior P3 rows'
    [IO.File]::WriteAllBytes($approval, $approvalBytes)
    $marker = '$inventory = Get-Inventory'
    $probes = [ordered]@{
        'probe-provider' = "[void](Test-Path -LiteralPath '$lock')"
        'probe-dotnet' = "[void][IO.File]::Exists('$lock')"
        'probe-native' = "[void][Ws3BackupNative]::DirectoryHasNoDataStreams('$lock')"
    }
    foreach ($probe in $probes.Keys) {
        $mutated = Set-FixtureLiteral $backupCode $marker ($probes[$probe] + [Environment]::NewLine + '    ' + $marker)
        [IO.File]::WriteAllText($entry, (Add-PathTrace $mutated), $utf8)
        $json = & "$PSHOME\powershell.exe" -NoProfile -NonInteractive -File $PSCommandPath -Case $probe -Fixture $fixtureRoot
        $exitCode = $LASTEXITCODE
        $receipt = $json | ConvertFrom-Json
        $operation = @{ 'probe-provider'='Test-Path'; 'probe-dotnet'='IO.File.Exists'; 'probe-native'='Ws3BackupNative.DirectoryHasNoDataStreams' }[$probe]
        Assert-Trace ($exitCode -eq 17 -and $receipt.backupExit -eq 0 -and ($receipt.forbidden -join ',') -ceq "$operation|$lock") "$probe rejects the injected metadata access"
        Write-Output "$probe detected $operation on fixture run.lock (trace exit $exitCode)."
        $script:assertions += $receipt.assertions
    }
    [pscustomobject]@{ assertions=$assertions; status='passed' } | ConvertTo-Json -Compress
} finally {
    if ([IO.Path]::GetDirectoryName($fixtureRoot) -ieq $temp -and
        [IO.Path]::GetFileName($fixtureRoot) -cmatch '\Aws3-backup-fixture-[0-9a-f]{32}\z' -and
        [IO.Directory]::Exists($fixtureRoot)) { [IO.Directory]::Delete($fixtureRoot, $true) }
}
