# Synthetic registered-layout startup and script-level filesystem trace for WS3 Option C.
param([string]$Case, [string]$Fixture)
$ErrorActionPreference = 'Stop'
$assertions = 0
function Assert-Trace([bool]$Condition, [string]$Label) {
    if (-not $Condition) { throw "Failed: $Label" }
    $script:assertions++
}

function Trace-Path($Value, [string]$Operation, [string]$Phase) {
    if (($Value -is [string] -or $Value -is [IO.FileSystemInfo]) -and
        ($Phase -ceq 'R' -or ($Case -like 'refuse-*' -and $Phase -ceq 'V'))) {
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
            'manual' { '-Trigger', 'manual' }
            'scheduled' { '-Trigger', 'scheduled' }
            'names' { '-DryRun', '-NamesOnly' }
            'mismatch-manual' { '-Trigger', 'manual' }
            'mismatch-scheduled' { '-Trigger', 'scheduled' }
            default { '-DryRun' }
        })
        $receipt = & $entry @arguments | ConvertFrom-Json
        $exitCode = $LASTEXITCODE
        $expectedTrace = "launch|$entry,script|$gates"
        if (($trace -join ',') -cne $expectedTrace) {
            [pscustomobject]@{ assertions=$assertions; forbidden=@($trace | Select-Object -Skip 2); backupExit=$exitCode } |
                ConvertTo-Json -Compress
            exit 17
        }
        Assert-Trace (($trace -join ',') -ceq $expectedTrace) "$Case Phase R I/O ($($trace -join ','))"
        if ($Case -in 'manual','scheduled') {
            Assert-Trace ($exitCode -eq 0 -and $receipt.logWritten -eq 1 -and $receipt.trigger -ceq $Case) "$Case acquires W1 and records P3"
            $row = Get-Content -LiteralPath (Join-Path $backupRoot 'runs.log') -Tail 1 | ConvertFrom-Json
            Assert-Trace ($row.runId -ceq $receipt.runId -and $row.trigger -ceq $Case) "$Case owns its P3 row"
            $stream = [IO.File]::Open($lock, 'Open', 'ReadWrite', 'None')
            $stream.Dispose()
        } elseif ($Case -like 'mismatch-*') {
            $observed = (Get-FileHash -LiteralPath (Join-Path $Fixture 'approvals.json')).Hash.ToLowerInvariant()
            Assert-Trace ($exitCode -eq 8 -and $receipt.step -ceq 'R2' -and $receipt.approvalSha256 -ceq $observed -and
                $receipt.trigger -ceq $Case.Substring(9) -and $receipt.sourceBodyOpens -eq 0 -and
                $receipt.logWritten -eq 0 -and $receipt.published -eq 0) "$Case rejects readable mismatch before W1"
        } else {
            $step = if ($Case -ceq 'names') { 'R3' } else { 'R4' }
            Assert-Trace ($exitCode -eq 0 -and $receipt.step -ceq $step -and $receipt.guard5 -ceq 'notEvaluated' -and
                $receipt.logWritten -eq 0 -and $receipt.published -eq 0 -and
                ($Case -cne 'names' -or $receipt.sourceBodyOpens -eq 0)) "$Case dry-run result: $($receipt | ConvertTo-Json -Compress -Depth 8)"
        }
    }
    [pscustomobject]@{ assertions=$assertions; case=$Case } | ConvertTo-Json -Compress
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
}

function Set-FixtureLiteral([string]$Code, [string]$Original, [string]$Replacement) {
    if ([regex]::Matches($Code, [regex]::Escape($Original)).Count -ne 1) { throw "Unexpected fixture substitution: $Original" }
    return $Code.Replace($Original, $Replacement)
}

try {
    [void][IO.Directory]::CreateDirectory($bin)
    $dirs = @('workspaces') + @(foreach ($id in $ids) { "workspaces/$id"; "workspaces/$id/memory" })
    foreach ($dir in $dirs) { [void][IO.Directory]::CreateDirectory((Join-Path $sourceRoot $dir)) }
    $files = @(foreach ($path in @($ids | ForEach-Object { "workspaces/$_/MEMORY.md" }) + "workspaces/$($ids[0])/memory/note.md" + 'team-memory.json') {
        $full = Join-Path $sourceRoot $path
        $body = if ($path -ceq 'team-memory.json') { '{"fixture":true}' } else { 'Synthetic standing memory.' }
        [IO.File]::WriteAllText($full, $body, $utf8)
        @{ path=$path; bytes=(Get-Item -LiteralPath $full).Length; sha256=(Get-FileHash -LiteralPath $full).Hash }
    })
    [IO.File]::WriteAllText($approval, (@{ schema=1; dirs=$dirs; files=$files } | ConvertTo-Json -Depth 5), $utf8)
    $pin = (Get-FileHash -LiteralPath $approval).Hash
    foreach ($file in 'Backup-BotMemory.ps1','Restore-Drill.ps1','WS3-Gates.ps1') {
        $code = [IO.File]::ReadAllText((Join-Path $sourceDir $file))
        if ($file -ceq 'WS3-Gates.ps1') {
            $code = Set-FixtureLiteral $code "'C:\Program Files\OpenMausBot-WS3-Approval\approved-content-basis.json'" "'$approval'"
            $code = Set-FixtureLiteral $code '$ws3LiveApprovalSha256 = $null' ('$ws3LiveApprovalSha256 = ' + "'$pin'")
        } else {
            $code = Set-FixtureLiteral $code '[IO.Path]::Combine([Environment]::GetFolderPath(''UserProfile''), ''.openmausbot'')' "'$sourceRoot'"
            $code = Set-FixtureLiteral $code '$backup = ''D:\omb-memory-backup''' ('$backup = ' + "'$backupRoot'")
        }
        $instrumented = Add-PathTrace $code
        [IO.File]::WriteAllText((Join-Path $bin $file), $instrumented, $utf8)
        if ($file -ceq 'Backup-BotMemory.ps1') { $backupCode = $code }
    }

    Invoke-FreshCase names
    Invoke-FreshCase dry
    Invoke-FreshCase manual
    Invoke-FreshCase scheduled
    $publishedVersions = @(Get-ChildItem -LiteralPath (Join-Path $backupRoot 'versions') -Directory)
    Assert-Trace ($publishedVersions.Count -gt 0) 'startup fixture publishes a version'
    foreach ($version in $publishedVersions) {
        $manifest = Get-Content -LiteralPath (Join-Path $version.FullName 'manifest.json') -Raw | ConvertFrom-Json
        Assert-Trace ($manifest.approvalSha256 -ceq $pin.ToLowerInvariant()) 'startup manifest records the synthetic approval digest'
    }
    Invoke-FreshCase restore
    Invoke-FreshCase refuse-acquire
    Invoke-FreshCase refuse-create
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
        $script:assertions += $receipt.assertions
    }
    [pscustomobject]@{ assertions=$assertions; status='passed' } | ConvertTo-Json -Compress
} finally {
    if ([IO.Path]::GetDirectoryName($fixtureRoot) -ieq $temp -and
        [IO.Path]::GetFileName($fixtureRoot) -cmatch '\Aws3-backup-fixture-[0-9a-f]{32}\z' -and
        [IO.Directory]::Exists($fixtureRoot)) { [IO.Directory]::Delete($fixtureRoot, $true) }
}
