# WS3-C3 r2. Windows PowerShell 5.1. No imports, overrides or live authorization.
$ErrorActionPreference = 'Stop'
$WarningPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$probeGateCommit = '54804cc8305f159524a98ebb1ef261601b04d176'
$probeGateBlobSha256 = '937DD44704831B5B113B25D780B8489E88C7A677FA7BDD81BEB2426C2ED820F0'
$probeBackupBlobSha256 = '4627E508A21C1C0FE7F7463E5685CC61737B5C7B9E2EC572659E3187BD6EBB81'
$probeTimeoutMs = 2000
$provisionalLimits = [ordered]@{
    maxMarkdownFileBytes = 2097152
    maxTeamMemoryBytes = 4194304
    maxTotalBytes = 33554432
    maxFiles = 1024
    maxManifestBytes = 2097152
}
$ws3GateProfile = 'ws3-r8-10ws-4class-k1k7-s1s5-jsoncred-utf8-2000ms'
$ws3MaxApprovalBytes = 1048576
$ws3HardMaxMarkdownBytes = 4194304
$ws3HardMaxTeamMemoryBytes = 8388608
$ws3HardMaxTotalBytes = 134217728
$ws3HardMaxFiles = 4096
$ws3HardMaxManifestBytes = 4194304
$ws3MaxAllowedDirs = 31
$ws3MaxInventorySeenEntries = 8192
$ws3MaxInventoryWalkEntries = 16384
$ws3MaxVersionRootEntries = 16

$ids = @(
    '1c521d70-a826-4de9-b19e-3bbefa47df0c' # He (Chief of Staff)
    '1d6f635d-6f51-4eb7-902f-e4ceb69b2bc8' # Art Director
    '30eb902a-f92e-4d35-a5ce-b55c7f87fbe7' # Image Assistant
    '4d6b4803-a9c5-492b-89db-6eb01d9d67f4' # Frontend Assistant
    '77a1b8ce-0ee8-4adc-82f4-2e49e062ec56' # Backend Assistant
    '8a20bf1b-67ca-4475-bd3e-ed6643f416ce' # Frontend Lead
    'ac3fa49e-acc1-4a45-9a0b-60d72f1a460e' # Backend Lead
    'b052091b-1f57-48ee-aab4-9d074f2efeb7' # Framework Builder & Reviewer (Role 1)
    'c4ad8ac4-3acb-4243-a70b-9833472ecda3' # Framework Builder & Reviewer (Role 2)
    'eab75551-a797-4a7c-9dea-54044e14714d' # Copy Assistant
)

$bot = '(?:' + ($ids -join '|') + ')'
$allowedFile = '^(?:team-memory\.json|workspaces/' + $bot + '/(?:MEMORY\.md|memory/(?:log/)?[^/]+\.md))\z'
$allowedDir  = '^(?:workspaces|workspaces/' + $bot + '(?:/memory(?:/log)?)?)\z'
$deny = '(?i)(?:^|/)(?:\.|checkpoints(?:/|$)|skills(?:/|$)|providers(?:/|$)|hook-tokens(?:/|$)|memory-journal(?:/|$)|config\.json|bots\.json|sessions\.json|SOUL\.md|id_(?:rsa|dsa|ecdsa|ed25519))|credential|token|secret|passw(?:or)?d|passwd|passphrase|(?:api|private|access)[-_ ]?key|\.(?:env|pem|key|pfx|p12|kdbx|jks)(?:[./]|$)|\.db|[\\:\x00-\x1f]|[ .](?:/|$)'

$credKey = '(?i)^(?:(?!(?:max|min|num|total|input|output|prompt|completion|cached|reasoning)[_-]?tokens?\b)[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|private[_-]?key|(?:access[_-]?|refresh[_-]?|auth[_-]?|bearer[_-]?|session[_-]?|id[_-]?|bot[_-]?|api[_-]?)?token|passw(?:or)?d|passwd|pwd|passphrase|credential(?:s)?)\z'
$harmlessPlaceholder = '(?i)^(?:null|nil|~|none|n/a|na|unset|empty|omitted|redacted|\[redacted\]|<redacted>|<placeholder>|<none>|<unset>|<omitted>|<empty>|<api[_-]?key>|<secret>|<token>|<password>|\*{3,}|\.{3})\z'

$gate = [ordered]@{
  K1 = '(?im)-----BEGIN[\x20]+(?:[A-Z0-9]+[\x20]+)*PRIVATE[\x20]+KEY-----'
  K2 = '(?im)\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[\w-]{30,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b'
  K3 = '(?im)\beyJ[\w-]{5,}\.eyJ[\w-]{5,}\.[\w-]{6,}'
  K4 = '(?im)\b(?:Bearer|Basic)[\t\x20]+(?=[A-Za-z0-9+/_=.-]*[0-9])[A-Za-z0-9+/_=.-]{16,}'
  K5 = '(?im)\b[a-z][a-z0-9+.-]*://[^/\s@:]+:[^/\s@]+@'
  K6 = '(?im)["'']?(?:[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|(?:access[_-]?|refresh[_-]?|auth[_-]?)?token|passw(?:or)?d|passwd|pwd|passphrase|private[_-]?key)["'']?[\t\x20]*[:=][\t\x20]*["'']?[A-Za-z0-9+/_-]{16,}'
  K7 = '(?im)(?:^|(?<=[\s,{(\[;?&]))["''`]?(?:(?!(?:max|min|num|total|input|output|prompt|completion|cached|reasoning)[_-]?tokens?\b)[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|private[_-]?key|(?:access[_-]?|refresh[_-]?|auth[_-]?|bearer[_-]?|session[_-]?|id[_-]?|bot[_-]?|api[_-]?)?token|passw(?:or)?d|passwd|pwd(?![\t\x20]*:[\t\x20]*(?:[A-Za-z]:[\\/]|/))|passphrase|credential(?:s)?)["''`]?(?:(?<=["''`])[\t\x20]*:[\t\x20]*(?:\r?\n[\t\x20]*)?|[\t\x20]*[:=][\t\x20]*)(?!(?:$|[\r\n#]|(?:""|''''|``|\{\s*\}|\[\s*\])(?=$|[\t\x20,;\r\n})\]#])|["''`]?(?:null|nil|~|none|n/a|na|unset|empty|omitted|redacted|\[redacted\]|<redacted>|<placeholder>|<none>|<unset>|<omitted>|<empty>|<api[_-]?key>|<secret>|<token>|<password>|\*{3,}|\.{3})["''`]?(?=$|[\t\x20,;\r\n})\]#])))(?:"(?:\\.|[^"\\\r\n])+"|''(?:\\.|[^''\\\r\n])+''|`[^`\r\n]+`|["''`][^\s,;\r\n})\]#]+|[^\s,;\r\n})\]#''"`]+|(?=["''`]?[})\]])(?<=^[\t\x20]*[a-z0-9_-]+[\t\x20]*[:=][\t\x20]*)["''`]?[})\]])'
  S1 = 'sk-[A-Za-z0-9_\-]{20,}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_\-]{35}|xox[baprs]-[A-Za-z0-9\-]{10,}'
  S2 = '-----BEGIN [A-Z ]*PRIVATE KEY-----'
  S3 = 'eyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}'
  S4 = '(?i)bearer\s+[A-Za-z0-9._\-]{20,}'
  S5 = '(?i)(api[_-]?key|secret|token|password|passwd|pwd)\s*["'']?\s*[:=]\s*["'']?[A-Za-z0-9+/_\-]{16,}'
}
function Read-Ws3BoundedStream {
    param([IO.Stream]$Stream, [long]$MaxBytes)

    try {
        if ($MaxBytes -lt 0 -or $MaxBytes -gt $ws3HardMaxTotalBytes) { throw 'Invalid read cap.' }
        if ($Stream.Length -gt $MaxBytes) {
            return @{ ok = $false; status = 'capExceeded'; bytes = $null }
        }

        $chunk = [byte[]]::new(64KB)
        $buffer = [IO.MemoryStream]::new()
        try {
            while ($true) {
                $count = [int][Math]::Min($chunk.Length, ($MaxBytes + 1 - $buffer.Length))
                $read = $Stream.Read($chunk, 0, $count)
                if ($read -eq 0) { return @{ ok = $true; status = 'ok'; bytes = $buffer.ToArray() } }
                if ($buffer.Length + $read -gt $MaxBytes) {
                    return @{ ok = $false; status = 'capExceeded'; bytes = $null }
                }
                $buffer.Write($chunk, 0, $read)
            }
        } finally { $buffer.Dispose() }
    } catch {
        return @{ ok = $false; status = 'error'; bytes = $null }
    }
}
$utf8 = [Text.UTF8Encoding]::new($false, $true)
function Get-Text([byte[]]$Bytes) {
    if ([Array]::IndexOf($Bytes, [byte]0) -ge 0) { throw 'Embedded NUL.' }
    $text = $utf8.GetString($Bytes)
    if ($text.StartsWith([string][char]0xFEFF, [StringComparison]::Ordinal)) {
        return $text.Substring(1)
    }
    return $text
}

function Get-Digest([byte[]]$Bytes) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash($Bytes)).Replace('-', '').ToLowerInvariant() }
    finally { $sha.Dispose() }
}
# Port of Gates JSON reader for the team branch. No compiler, disk assembly or child process.
class Ws3RestoreNative {
    [string] $text
    [int] $next
    [string] $token
    [regex] $lexer
    Ws3RestoreNative([string]$value) {
        $this.text = $value
        $this.lexer = [regex]::new('\G[ \t\r\n]*(?:"(?:[^"\\\x00-\x1F]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|true|false|null|[{}\[\]:,])','CultureInvariant',[TimeSpan]::FromSeconds(2))
        $this.Advance()
    }
    [void] Advance() {
        $match = $this.lexer.Match($this.text,$this.next)
        $this.next += $match.Length
        $this.token = $match.Value.TrimStart()
    }
    [bool] Take([string]$expected) {
        if ($this.token -cne $expected) { return $false }
        $this.Advance()
        return $true
    }
    [object] Value([int]$depth) {
        if ($depth -gt 100 -or !$this.token.Length) { throw 'json' }
        $names = $null; $members = $this.Take('{')
        if ($members -or $this.Take('[')) {
            if ($members) {
                $names = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
                $result = [Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
                $close = '}'
            } else {
                $result = [Collections.Generic.List[object]]::new()
                $close = ']'
            }
            $name = ""
            if (!$this.Take($close)) {
                do {
                    if ($members) {
                        if (!$this.token.StartsWith('"')) { throw 'json' }
                        $name = [regex]::Unescape($this.token.Substring(1,$this.token.Length-2))
                        $this.Advance()
                        if (!$names.Add($name) -or !$this.Take(':')) { throw 'json' }
                        $result.Add($name,$this.Value($depth+1))
                    } else { $result.Add($this.Value($depth+1)) }
                } while ($this.Take(','))
                $name = ""
            if (!$this.Take($close)) { throw 'json' }
            }
            return $result
        }
        $s = $this.token
        $this.Advance()
        if ($s.StartsWith('"')) { return [regex]::Unescape($s.Substring(1,$s.Length-2)) }
        if ($s -ceq 'null') { return $null }
        if ($s -ceq 'true') { return $true }
        if ($s -ceq 'false') { return $false }
        $culture = [Globalization.CultureInfo]::InvariantCulture
        $n = 0L
        $d = [decimal]0
        if ([long]::TryParse($s,'Integer',$culture,[ref]$n)) { return $n }
        if ([decimal]::TryParse($s,'Number',$culture,[ref]$d)) { return $d }
        return [double]::Parse($s,'Float',$culture)
    }
    static [object] ReadTeamMemoryJson([string]$value) {
        $reader = [Ws3RestoreNative]::new($value)
        $parsed = $reader.Value(0)
        if ($reader.token.Length -or $reader.text.Substring($reader.next).Trim([char[]]@(32,9,13,10)).Length) { throw 'json' }
        return $parsed
    }
}
function Read-Json([string]$Text, [switch]$TeamMemory) {
    if ($TeamMemory) { return ,([Ws3RestoreNative]::ReadTeamMemoryJson($Text)) }
    throw 'json'
}
function Get-Ws3JsonMembers {
    param([AllowNull()][AllowEmptyCollection()][object]$Value)

    if ($null -eq $Value) {
        return
    } elseif ($Value -is [string]) {
        [pscustomobject]@{ Name = $null; Value = $Value }
    } elseif ($Value -is [System.Collections.IDictionary]) {
        foreach ($key in $Value.psbase.Keys) {
            $child = $Value[$key]
            [pscustomobject]@{ Name = [string]$key; Value = $child }
            if ($child -isnot [string]) { Get-Ws3JsonMembers $child }
        }
    } elseif ($Value -is [System.Collections.IList]) {
        foreach ($item in $Value) { Get-Ws3JsonMembers $item }
    } elseif ($Value.psobject.BaseObject -is [System.Management.Automation.PSCustomObject]) {
        foreach ($property in $Value.PSObject.Properties) {
            $child = $property.Value
            [pscustomobject]@{ Name = $property.Name; Value = $child }
            if ($child -isnot [string]) { Get-Ws3JsonMembers $child }
        }
    }
}

# Section 3. Return a K7 field violation count for an already parsed JSON value.
function Test-JsonCredentialFields {
    param([AllowNull()][AllowEmptyCollection()][object]$Json)

    $hits = 0L
    $timeout = [TimeSpan]::FromSeconds(2)
    foreach ($_ in (Get-Ws3JsonMembers $Json)) {
        if ($null -ne $_.Name -and [regex]::IsMatch($_.Name, $credKey, 'None', $timeout)) {
            $value = $_.Value
            $harmless = if ($null -eq $value) {
                $true
            } elseif ($value -is [string]) {
                $value.Length -eq 0 -or [regex]::IsMatch($value, $harmlessPlaceholder, 'None', $timeout)
            } elseif ($value -is [System.Collections.IDictionary] -or $value -is [System.Collections.IList]) {
                $value.psbase.Count -eq 0
            } elseif ($value.psobject.BaseObject -is [System.Management.Automation.PSCustomObject]) {
                @($value.PSObject.Properties).Count -eq 0
            } else {
                $false
            }
            if (-not $harmless) { $hits++ }
        }
    }
    return $hits
}
$patterns = [ordered]@{}
foreach ($k in $gate.Keys) { $patterns[$k] = @{hits=0L; timeouts=0; errors=0; maxMs=0.0} }
$statsGate = [ordered]@{pathHits=0L; bodyHits=0L; timeouts=0; scanErrors=0; utf8Errors=0; jsonErrors=0; jsonCredHits=0L; provisionalBreaches=0; hardBreaches=0}
function Test-ContentGate([string]$Text,[switch]$IsPath) {
    $sw = [Diagnostics.Stopwatch]::new()
    foreach ($k in $gate.Keys) {
        $record = $patterns[$k]
        $expired = $false
        $sw.Restart()
        try {
            $hits = [regex]::Matches($Text,$gate[$k],'None',[TimeSpan]::FromMilliseconds($probeTimeoutMs)).get_Count()
            $sw.Stop()
            $record.hits += $hits
            if ($IsPath) { $statsGate.pathHits += $hits } else { $statsGate.bodyHits += $hits }
        } catch {
            if ($_.Exception.GetBaseException() -is [Text.RegularExpressions.RegexMatchTimeoutException]) { $expired = $true }
            else { $record.errors++; $statsGate.scanErrors++ }
        } finally {
            $sw.Stop()
            $ms = $sw.Elapsed.TotalMilliseconds
            if ($ms -gt $record.maxMs) { $record.maxMs = $ms }
            if ($expired -or $ms -ge $probeTimeoutMs) { $record.timeouts++; $statsGate.timeouts++ }
        }
    }
}
function Test-DecodedJson($Json) {
    $statsGate.jsonCredHits += Test-JsonCredentialFields -Json $Json
    foreach ($member in (Get-Ws3JsonMembers $Json)) {
        if ($null -ne $member.Name) {
            Test-ContentGate $member.Name
            $valueText = if ($member.Value -is [string]) { $member.Value } else {
                Microsoft.PowerShell.Utility\ConvertTo-Json -InputObject $member.Value -Depth 100 -Compress -ErrorAction Stop -WarningAction Stop
            }
            Test-ContentGate "$($member.Name)=$valueText"
        }
        if ($member.Value -is [string]) { Test-ContentGate $member.Value }
    }
}
function Assert-Clean {
    foreach ($n in $statsGate.Values) { if ($n) { throw 'gate-or-limit' } }
}
function Format-Counts($Map) {
    return ($(foreach ($key in $Map.Keys) { "$key=$($Map[$key])" }) -join ' ')
}
function Show-Gates {
    foreach ($k in $patterns.Keys) {
        $r = $patterns[$k]
        "pattern=$k hits=$($r.hits) timeouts=$($r.timeouts) errors=$($r.errors) maxMs=$($r.maxMs) limitMs=$probeTimeoutMs"
    }
    Format-Counts $statsGate
}
$unsafe = 0x400 -bor 0x1000 -bor 0x40000 -bor 0x400000
function Assert-DirectoryNoStreams([string]$DirPath) {
    # PS 5.1 Get-Item silently skips directories. Use its underlying FindFirstStreamW helper.
    $type = [psobject].Assembly.GetType('System.Management.Automation.Internal.AlternateDataStreamUtilities',$true)
    $method = $type.GetMethod('GetStreams',[Reflection.BindingFlags]'Static,NonPublic,Public')
    try { $null = $method.Invoke($null,@($DirPath)) }
    catch {
        $cause = $_.Exception.GetBaseException()
        if ($cause -is [ComponentModel.Win32Exception] -and $cause.NativeErrorCode -eq 38) { return }
    }
    throw 'dir-stream'
}
function Assert-LocalDirectory([string]$Path) {
    $root = [IO.Path]::GetPathRoot($Path)
    if ([IO.DriveInfo]::new($root).DriveType -ne 'Fixed') { throw 'drive' }
    $current = $root
    foreach ($part in @('') + $Path.Substring($root.Length).Split('\')) {
        if ($part) { $current = [IO.Path]::Combine($current, $part) }
        $attr = [IO.File]::GetAttributes($current)
        if (-not ($attr -band 16) -or ($attr -band $unsafe)) { throw 'directory' }
        if ($part -and ($current -ieq $source -or $current -ieq $backup -or $current.StartsWith($source+'\',[StringComparison]::OrdinalIgnoreCase) -or $current.StartsWith($backup+'\',[StringComparison]::OrdinalIgnoreCase))) { Assert-DirectoryNoStreams $current }
    }
}

function Get-LocationState([string]$Parent, [string]$Leaf) {
    Assert-LocalDirectory $Parent
    foreach ($item in [IO.DirectoryInfo]::new($Parent).EnumerateFileSystemInfos()) {
        if ([string]::Equals($item.Name, $Leaf, [StringComparison]::OrdinalIgnoreCase)) {
            if ($item.Attributes -band $unsafe) { return 'unsafe' }
            if ($item -is [IO.DirectoryInfo]) { return 'directory' }
            return 'file'
        }
    }
    return 'absent'
}
function Get-RootIdentity([string]$Path,[string]$Label) {
    Assert-LocalDirectory $Path
    $di = [IO.DirectoryInfo]::new($Path)
    $drive = [IO.DriveInfo]::new($di.Root.FullName)
    $owner = $di.GetAccessControl().GetOwner([Security.Principal.SecurityIdentifier]).Value
    if (!$owner -or !$di.Exists -or $drive.DriveFormat -ne 'NTFS') { throw 'directory' }
    return "rootIdentity label=$Label drive=$($drive.Name) fs=$($drive.DriveFormat) driveType=$($drive.DriveType) owner=$owner created=$($di.CreationTimeUtc.Ticks) reparse=False"
}
function Get-TreeDigest($List) {
    $List.Sort([StringComparer]::Ordinal)
    return Get-Digest ($utf8.GetBytes(($List -join [char]10)))
}
function Get-EntryRecord($entry) {
    if (-not ($entry.Attributes -band $unsafe)) {
        $entry.Refresh()
        if (-not $entry.Exists) { throw 'drift' }
    }
    $length = if ($entry -is [IO.FileInfo]) { $entry.Length } else { -1 }
    return "$($entry.Attributes.value__) $($entry.CreationTimeUtc.Ticks) $($entry.LastWriteTimeUtc.Ticks) $length $($entry.FullName.Length) $($entry.FullName)"
}
function Get-BackupTreeInventory {
    Assert-LocalDirectory $backup
    $rows = [Collections.Generic.List[string]]::new()
    $counts = [ordered]@{backupTopCount=0; versions=0; pending=0; restoreTests=0; binEntries=0}
    $queue = [Collections.Generic.Queue[string]]::new()
    $queue.Enqueue($backup)
    foreach ($child in 'versions','pending','restore-tests','bin') { Assert-LocalDirectory "$backup\$child" }
    while ($queue.Count) {
        $path = $queue.Dequeue()
        Assert-LocalDirectory $path
        foreach ($entry in [IO.DirectoryInfo]::new($path).EnumerateFileSystemInfos()) {
            if ($rows.Count -ge $ws3MaxInventoryWalkEntries -or ($entry.Attributes -band $unsafe)) { throw 'backup-inventory' }
            $rows.Add((Get-EntryRecord $entry))
            if ($path -eq $backup) { $counts.backupTopCount++ }
            elseif ($path -eq "$backup\versions") { $counts.versions++ }
            elseif ($path -eq "$backup\pending") { $counts.pending++ }
            elseif ($path -eq "$backup\restore-tests") { $counts.restoreTests++ }
            elseif ($path -eq "$backup\bin") { $counts.binEntries++ }
            if ($entry -is [IO.DirectoryInfo]) { $queue.Enqueue($entry.FullName) }
        }
    }
    $counts.runsLog = Get-LocationState $backup 'runs.log'
    $counts.claimsLog = Get-LocationState $backup 'claims.log'
    $counts.runLock = Get-LocationState $backup 'run.lock'
    $counts.treeSha256 = Get-TreeDigest $rows
    return $counts
}
function Get-TaskEvidence {
    $tasks = @(ScheduledTasks\Get-ScheduledTask -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup' -ErrorAction Stop)
    $info = ScheduledTasks\Get-ScheduledTaskInfo -TaskPath '\' -TaskName 'OpenMausBot-MemoryBackup' -ErrorAction Stop
    $scheduler = [Activator]::CreateInstance([type]::GetTypeFromProgID('Schedule.Service'))
    $scheduler.Connect()
    $instances = $scheduler.GetFolder('\').GetTask('OpenMausBot-MemoryBackup').GetInstances(0).Count
    return @{disabled=($tasks.Count -eq 1 -and $tasks[0].State -eq 'Disabled' -and $tasks[0].Settings.Enabled -eq $false)
        running=($tasks[0].State -eq 'Running' -or $instances -ne 0); instances=$instances; last=$info.LastTaskResult}
}
function Assert-Hold {
    $task = Get-TaskEvidence
    $legacy = Get-LocationState $backup 'approval'
    $external = Get-LocationState $authorityParent 'OpenMausBot-WS3-Approval'
    $policy = switch ($external) {
        'absent' { 'absent' }
        'directory' { Get-LocationState "$authorityParent\OpenMausBot-WS3-Approval" 'approved-content-basis.json' }
        default { 'unknown' }
    }
    "taskDisabled=$($task.disabled) running=$($task.running) instances=$($task.instances) lastTaskResult=$($task.last) legacy=$legacy externalFolder=$external externalPolicy=$policy"
    if (!$task.disabled -or $task.running -or $task.instances -ne 0 -or $null -eq $task.last -or
        $legacy -ne 'absent' -or $external -ne 'absent' -or $policy -ne 'absent') { throw 'hold' }
}
function Assert-File([string]$path) {
    Assert-LocalDirectory ([IO.Path]::GetDirectoryName($path))
    if ([IO.File]::GetAttributes($path) -band ($unsafe -bor 16)) { throw 'file' }
    $streams = @(Microsoft.PowerShell.Management\Get-Item -LiteralPath $path -Stream '*' -Force -ErrorAction Stop)
    if ($streams.Count -ne 1 -or $streams[0].Stream -cne ':$DATA') { throw 'stream' }
}
function Get-Inventory {
    $queue = [Collections.Generic.Queue[string]]::new()
    $queue.Enqueue('')
    $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $files = [Collections.Generic.List[string]]::new()
    $dirs = [Collections.Generic.List[string]]::new()
    $entries = [Collections.Generic.List[string]]::new()
    $meta = @{}
    $c = [ordered]@{unknownWorkspaces=0; deniedInScope=0; deniedOutOfScope=0; offAllowlist=0; offScopeOut=0; excludedThreads=0; excludedNestedOther=0}
    $total = 0L
    while ($queue.Count) {
        $parent = $queue.Dequeue()
        $path = [IO.Path]::Combine($source,$parent.Replace('/','\'))
        Assert-LocalDirectory $path
        $inside = $parent -cmatch '/memory(?:/log)?\z'
        foreach ($item in [IO.DirectoryInfo]::new($path).EnumerateFileSystemInfos()) {
            if ($entries.Count -ge $ws3MaxInventoryWalkEntries) { $statsGate.hardBreaches++; throw 'walk' }
            $entries.Add((Get-EntryRecord $item))
            $rel = if ($parent) { "$parent/$($item.Name)" } else { $item.Name }
            if ($inside -or $rel -imatch $allowedFile -or $rel -imatch $allowedDir) {
                if ($seen.Count -ge $ws3MaxInventorySeenEntries) { $statsGate.hardBreaches++; throw 'structure' }
                if (($item.Attributes -band $unsafe) -or $item.Name -cmatch '[\\:\x00-\x1f]|[ .]$' -or !$seen.Add($rel)) { throw 'structure' }
            }
            if ($item -is [IO.DirectoryInfo] -and $parent -ceq 'workspaces' -and $item.Name -cnotin $ids) {
                $c.unknownWorkspaces++
            } elseif ([regex]::IsMatch($rel,$deny)) {
                if ($inside) { $c.deniedInScope++ } else { $c.deniedOutOfScope++ }
            } elseif ($item -is [IO.DirectoryInfo]) {
                if ([regex]::IsMatch($rel,$allowedDir)) {
                    if ($dirs.Count -ge $ws3MaxAllowedDirs) { $statsGate.hardBreaches++; throw 'directories' }
                    $dirs.Add($rel)
                    $queue.Enqueue($rel)
                } elseif (!$inside) { $c.offScopeOut++ }
                elseif ($parent.EndsWith('/memory') -and $item.Name -ceq 'threads') { $c.excludedThreads++ }
                else { $c.excludedNestedOther++ }
            } elseif ([regex]::IsMatch($rel,$allowedFile)) {
                Assert-File $item.FullName
                $team = $rel -ceq 'team-memory.json'
                $hard = if ($team) { $ws3HardMaxTeamMemoryBytes } else { $ws3HardMaxMarkdownBytes }
                $cap = if ($team) { $provisionalLimits.maxTeamMemoryBytes } else { $provisionalLimits.maxMarkdownFileBytes }
                if ($files.Count -ge $ws3HardMaxFiles -or $item.Length -gt $hard) { $statsGate.hardBreaches++; throw 'hard-capacity' }
                $total += $item.Length
                if ($total -gt $ws3HardMaxTotalBytes) { $statsGate.hardBreaches++; throw 'hard-total' }
                if ($item.Length -gt $cap) { $statsGate.provisionalBreaches++ }
                $files.Add($rel)
                $meta[$rel] = $item
            } elseif ($inside) { $c.offAllowlist++ } else { $c.offScopeOut++ }
        }
    }
    foreach ($id in $ids) {
        if (-not $dirs.Contains("workspaces/$id/memory") -or -not $files.Contains("workspaces/$id/MEMORY.md")) {
            throw 'required'
        }
    }
    if (-not $files.Contains('team-memory.json') -or -not ($files -cmatch '/memory/')) { throw 'required' }
    $files.Sort([StringComparer]::Ordinal)
    $dirs.Sort([StringComparer]::Ordinal)
    if ($total -gt $provisionalLimits.maxTotalBytes -or $files.Count -gt $provisionalLimits.maxFiles) { $statsGate.provisionalBreaches++ }
    $excluded = 0
    foreach ($value in $c.Values) { $excluded += $value }
    if ($entries.Count -ne ($dirs.Count + $files.Count + $excluded)) { throw 'count' }
    $counts = "walkEntries=$($entries.Count) candidateDirs=$($dirs.Count) candidateFiles=$($files.Count) excludedTotal=$excluded $(Format-Counts $c) treeSha256=$(Get-TreeDigest $entries)"
    return @{Files=$files; Dirs=$dirs; Bytes=$total; Counts=$counts; Reasons=$c; Meta=$meta}
}
function Assert-Names($Inventory) {
    foreach ($rel in ($Inventory.Dirs.ToArray() + $Inventory.Files.ToArray())) { Test-ContentGate $rel -IsPath }
    Assert-Clean
}
function Measure-Inventory($Inventory) {
    $rows = [Collections.Generic.List[string]]::new()
    $total = 0L
    foreach ($rel in $Inventory.Files) {
        $item = $Inventory.Meta[$rel]
        $path = $item.FullName
        Assert-File $path
        $team = $rel -ceq 'team-memory.json'
        $hard = if ($team) { $ws3HardMaxTeamMemoryBytes } else { $ws3HardMaxMarkdownBytes }
        try { $stream = [IO.File]::Open($path,'Open','Read','Read') } catch { throw 'read-error' }
        try {
            $read = Read-Ws3BoundedStream $stream $hard
            if ($read.status -ceq 'capExceeded') { $statsGate.hardBreaches++; throw 'hard-capacity' }
            if (!$read.ok) { throw 'read-error' }
            $size = $read.bytes.LongLength
            if ($size -ne $stream.Length -or $size -ne $item.Length) { throw 'drift' }
            $total += $size
            $digest = Get-Digest $read.bytes
            try { $decoded = Get-Text $read.bytes } catch { $statsGate.utf8Errors++; throw 'gate-or-limit' }
            Test-ContentGate $decoded
            if ($team) {
                try { $json = Read-Json $decoded -TeamMemory } catch { $statsGate.jsonErrors++; throw 'gate-or-limit' }
                try { Test-DecodedJson $json } catch { $statsGate.scanErrors++; throw 'gate-or-limit' }
            }
            Assert-Clean
            $rows.Add("$size $digest")
        } finally { $stream.Dispose() }
    }
    if ($rows.Count -ne $Inventory.Files.Count -or $total -ne $Inventory.Bytes) { throw 'count' }
    return ,$rows
}
function Assert-Same($First, $Last) {
    if ($First.Count -ne $Last.Count) { throw 'count' }
    for ($i=0; $i -lt $First.Count; $i++) {
        if (-not [string]::Equals($First[$i], $Last[$i], [StringComparison]::Ordinal)) { throw 'drift' }
    }
}

function Get-Summary($Inventory, $Rows) {
    $groups = @('team','root','notes','logs') + $ids
    $stats = @{}
    foreach ($key in $groups) { $stats[$key] = @{ Count=0; Bytes=0; Max=0; Data=[Text.StringBuilder]::new() } }
    for ($i=0; $i -lt $Rows.Count; $i++) {
        $rel = $Inventory.Files[$i]
        $size = [int]$Rows[$i].Split(' ')[0]
        if ($rel -ceq 'team-memory.json') { $keys = @('team') }
        else {
            $class = if ($rel -cmatch '/memory/log/') { 'logs' } elseif ($rel -cmatch '/memory/') { 'notes' } else { 'root' }
            $keys = @($class, $rel.Split('/')[1])
        }
        foreach ($key in $keys) {
            $s = $stats[$key]
            $s.Count++
            $s.Bytes += $size
            $s.Max = [Math]::Max($s.Max,$size)
            [void]$s.Data.Append($Rows[$i]).Append([char]10)
        }
    }
    "files=$($Rows.Count) bytes=$($Inventory.Bytes) $($Inventory.Counts)"
    foreach ($key in $groups) {
        $s = $stats[$key]
        $hash = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::ASCII.GetBytes($s.Data.ToString()))).Replace('-','').ToLowerInvariant()
        $label = if ($key -in $ids) { 'workspace-' + (1 + [array]::IndexOf($ids,$key)) } else { $key }
        "$label files=$($s.Count) bytes=$($s.Bytes) max=$($s.Max) sha256=$hash"
    }
}
function Measure-ManifestBytes($Inventory,$Rows) {
    $classes = [ordered]@{standing=0; notes=0; logs=0; team=0}
    $perWorkspace = [ordered]@{}
    foreach ($id in $ids) { $perWorkspace[$id] = [ordered]@{standing=0; notes=0; logs=0} }
    $files = @(for ($i=0; $i -lt $Rows.Count; $i++) {
        $rel = $Inventory.Files[$i]
        $parts = $rel.Split('/')
        $class = switch ($parts.Length) { 1 {'team'} 3 {'standing'} 4 {'notes'} 5 {'logs'} }
        $classes[$class]++
        if ($parts.Length -gt 1) { $perWorkspace[$parts[1]][$class]++ }
        $pair = $Rows[$i].Split(' ')
        [ordered]@{path=$rel; bytes=[long]$pair[0]; sha256=$pair[1]; lastWriteUtc=$Inventory.Meta[$rel].LastWriteTimeUtc.ToString('o',[Globalization.CultureInfo]::InvariantCulture)}
    })
    $mg = [ordered]@{}
    foreach ($k in $gate.Keys) { $mg[$k] = 0L }
    $mg.total = 0L
    $mg.errors = 0L
    $c = $Inventory.Reasons
    foreach ($key in 'deniedInScope','offAllowlist','unknownWorkspaces') { $mg[$key] = $c[$key] }
    $mg.excludedDepth = [ordered]@{threads=$c.excludedThreads; other=$c.excludedNestedOther}
    $manifest = [ordered]@{
        schema=4; createdUtc='20261212T000000Z'; runId='00000-000000000000000000'; trigger='scheduled'
        approvalSha256=('0'*64); refresh=$false; fileCount=$files.Count; classCounts=$classes
        perWorkspace=$perWorkspace; gate=$mg; dirs=$Inventory.Dirs.ToArray()
        files=$files; skipped=@(); fallbackNotePaths=@()
        unrestorableRequiredCount=0; unrestorableRequired=@(); addedDuringRun=0
    }
    $serialized = (Microsoft.PowerShell.Utility\ConvertTo-Json -InputObject $manifest -Depth 12 -Compress) + [char]10
    return $utf8.GetByteCount($serialized)
}
function Assert-Manifest([long]$n) {
    $ok = $n -le $provisionalLimits.maxManifestBytes
    $hard = $n -le $ws3HardMaxManifestBytes
    "manifestBytes=$n maxManifestProvisional=$($provisionalLimits.maxManifestBytes) maxManifestHard=$ws3HardMaxManifestBytes manifestWithinProvisional=$ok manifestWithinHard=$hard"
    if (!$ok) { $statsGate.provisionalBreaches++ }
    if (!$hard) { $statsGate.hardBreaches++ }
    if ($n -le 0) { throw 'count' }
    Assert-Clean
}
function Get-DiskBudget([long]$payload,[long]$manifest) {
    $drive = [IO.DriveInfo]::new('D:\')
    if ($drive.DriveType -ne 'Fixed') { throw 'drive' }
    $free = $drive.AvailableFreeSpace
    $measured = 61L * ($payload + $manifest)
    $cap = 61L * ($provisionalLimits.maxTotalBytes + $provisionalLimits.maxManifestBytes)
    $pass = $null -ne $free -and $cap -gt 0 -and $free -ge $cap -and $measured -le $cap
    "diskDrive=D:\ diskTotalBytes=$($drive.TotalSize) diskAvailableFreeBytes=$free diskBudgetMeasuredBytes=$measured diskBudgetProvisionalCapBytes=$cap diskSlots='scheduled=35 manual=10 scratch=2 pending=2 held=10 recovery=2 total=61' diskBudgetPass=$pass"
    if (!$pass) { throw 'disk-budget' }
}
function Get-Roots {
    Get-RootIdentity $source 'source'
    Get-RootIdentity $backup 'backup'
}
function Assert-Backup($tree) {
    if ($tree.versions -or $tree.pending -or $tree.restoreTests -or $tree.runsLog -ne 'absent' -or
        $tree.claimsLog -ne 'absent' -or $tree.runLock -ne 'absent' -or !$tree.treeSha256) { throw 'backup-inventory' }
}
function Assert-Provenance {
    if ([string]::IsNullOrWhiteSpace($operator) -or [string]::IsNullOrWhiteSpace($machine) -or
        $probeSha256 -cnotmatch '^[a-f0-9]{64}\z' -or $probeGateCommit -cnotmatch '^[a-f0-9]{40}\z' -or
        $probeGateBlobSha256 -cnotmatch '^[A-F0-9]{64}\z' -or $probeBackupBlobSha256 -cnotmatch '^[A-F0-9]{64}\z' -or
        !$ws3GateProfile -or $gate.Count -ne 12 -or $provisionalLimits.Count -ne 5) { throw 'receipt' }
}
try {
    "startUtc=$([datetime]::UtcNow.ToString('o'))"
    if ($env:USERPROFILE -ine 'C:\Users\28030' -or $ids.Count -ne 10) { throw 'profile' }
    $source = [IO.Path]::Combine($env:USERPROFILE,'.openmausbot')
    $backup = 'D:\omb-memory-backup'
    $authorityParent = 'C:\Program Files'
    $operator = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $machine = [Environment]::MachineName
    $probeSha256 = Get-Digest ([IO.File]::ReadAllBytes($PSCommandPath))
    Assert-Provenance
    "operator=$operator host=$machine probeSha256=$probeSha256 gateCommit=$probeGateCommit gateBlobSha256=$probeGateBlobSha256 backupBlobSha256=$probeBackupBlobSha256 gateProfile=$ws3GateProfile"
    "limitsTested=md:$($provisionalLimits.maxMarkdownFileBytes)/$ws3HardMaxMarkdownBytes team:$($provisionalLimits.maxTeamMemoryBytes)/$ws3HardMaxTeamMemoryBytes total:$($provisionalLimits.maxTotalBytes)/$ws3HardMaxTotalBytes files:$($provisionalLimits.maxFiles)/$ws3HardMaxFiles manifest:$($provisionalLimits.maxManifestBytes)/$ws3HardMaxManifestBytes walk:$ws3MaxInventoryWalkEntries seen:$ws3MaxInventorySeenEntries dirs:$ws3MaxAllowedDirs timeoutMs:$probeTimeoutMs"
    if ([Console]::ReadLine() -cne "QUIESCENT $probeSha256") { throw 'writer' }
    'writerQuiescence=attested'
    Assert-Hold
    $roots = @(Get-Roots)
    $roots
    $before = Get-BackupTreeInventory
    "backupBefore $(Format-Counts $before)"
    Assert-Backup $before
    $first = Get-Inventory
    "baseline $($first.Counts)"
    Assert-Names $first
    $rows = Measure-Inventory $first
    "pass=1 admittedFiles=$($rows.Count) bytes=$($first.Bytes)"
    $last = Get-Inventory
    "second $($last.Counts)"
    Assert-Same $first.Files $last.Files
    Assert-Same $first.Dirs $last.Dirs
    if ($first.Counts -cne $last.Counts) { throw 'drift' }
    Assert-Names $last
    $again = Measure-Inventory $last
    "pass=2 admittedFiles=$($again.Count) bytes=$($last.Bytes)"
    Assert-Same $rows $again
    $sha = [Security.Cryptography.SHA256]::Create()
    try { Get-Summary $first $rows } finally { $sha.Dispose() }
    $bytes = Measure-ManifestBytes $first $rows
    Assert-Manifest $bytes
    Get-DiskBudget $first.Bytes $bytes
    $final = Get-Inventory
    "final $($final.Counts)"
    if ($first.Counts -cne $final.Counts) { throw 'drift' }
    Assert-Clean
    $post = @(Get-Roots)
    $post
    Assert-Same $roots $post
    $after = Get-BackupTreeInventory
    "backupAfter $(Format-Counts $after)"
    Assert-Backup $after
    if ((Format-Counts $before) -cne (Format-Counts $after)) { throw 'backup-inventory' }
    Assert-Hold
    if ($probeSha256 -cne (Get-Digest ([IO.File]::ReadAllBytes($PSCommandPath)))) { throw 'receipt' }
    Show-Gates
    "metadata=stable endUtc=$([datetime]::UtcNow.ToString('o')) release=HOLD"
    exit 0
} catch {
    $code = $_.Exception.Message
    if ($code -cnotin @('profile','drive','directory','dir-stream','hold','walk','structure','directories','hard-capacity','hard-total','required','file','stream','read-error','count','drift','disk-budget','backup-inventory','gate-or-limit','receipt','writer')) { $code = 'unexpected' }
    Show-Gates
    "metadata=incomplete failReason=$code endUtc=$([datetime]::UtcNow.ToString('o')) release=HOLD"
    exit 1
}
