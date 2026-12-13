# Shared WS3 r8 gates for Windows PowerShell 5.1.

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

# Section 3. Scan raw or decoded JSON inputs. Callers map errors and hits to exit codes.
function Test-ContentGate {
    [CmdletBinding(DefaultParameterSetName = 'Text')]
    param(
        [Parameter(Mandatory, ParameterSetName = 'Text')][AllowEmptyString()][string]$Text,
        [Parameter(Mandatory, ParameterSetName = 'Json')][AllowNull()][AllowEmptyCollection()][object]$Json
    )

    $counts = [ordered]@{}
    foreach ($class in $gate.Keys) { $counts[$class] = 0L }
    $counts['total'] = 0L
    $counts['errors'] = 0L
    $timeout = [TimeSpan]::FromSeconds(2)

    if ($PSCmdlet.ParameterSetName -eq 'Text') {
        $inputs = @($Text)
    } else {
        try {
            $inputs = @(Get-Ws3JsonMembers $Json | ForEach-Object {
                if ($null -ne $_.Name) {
                    $_.Name
                    $valueText = if ($_.Value -is [string]) { $_.Value } else {
                        ConvertTo-Json -InputObject $_.Value -Depth 100 -Compress -ErrorAction Stop -WarningAction Stop
                    }
                    "$($_.Name)=$valueText"
                }
                if ($_.Value -is [string]) { $_.Value }
            })
            $counts['K7'] = Test-JsonCredentialFields -Json $Json
            $counts['total'] = $counts['K7']
        } catch {
            $counts['errors']++
            return $counts
        }
    }

    foreach ($inputText in $inputs) {
        foreach ($class in $gate.Keys) {
            try {
                $hits = [regex]::Matches($inputText, $gate[$class], [Text.RegularExpressions.RegexOptions]::None, $timeout).get_Count()
                $counts[$class] += $hits
                $counts['total'] += $hits
            } catch {
                $counts['errors']++
            }
        }
    }
    return $counts
}

# Section 3. Enumerate decoded members without flattening array-valued properties.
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
    Get-Ws3JsonMembers $Json | ForEach-Object {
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

# Section 1, rule DS. Inputs are relative directory paths.
function Test-DirSet {
    param([string[]]$Walked, [string[]]$Expected, [ref]$Unlisted)

    $wanted = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    $actual = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    $valid = $true
    foreach ($entry in $Expected) {
        $path = ([string]$entry).Replace('\', '/')
        if (-not $wanted.Add($path) -or -not [regex]::IsMatch($path, $allowedDir) -or [regex]::IsMatch($path, $deny)) {
            $valid = $false
        }
    }
    $extra = 0
    foreach ($entry in $Walked) {
        $path = ([string]$entry).Replace('\', '/')
        if (-not $actual.Add($path)) { $valid = $false }
        if (-not $wanted.Contains($path)) { $extra++ }
    }
    if ($null -ne $Unlisted) { $Unlisted.Value = $extra }
    if (-not $valid -or -not $actual.SetEquals($wanted) -or -not $wanted.Contains('workspaces')) { return $false }
    foreach ($id in $ids) {
        if (-not $wanted.Contains("workspaces/$id") -or -not $wanted.Contains("workspaces/$id/memory")) { return $false }
    }
    # The allowlist permits only one optional level, whose parents are required above.
    return $true
}

function Get-Ws3NormalizedDirectoryPath {
    param([string]$FullPath)

    $root = [IO.Path]::GetPathRoot($FullPath)
    if ($FullPath.Length -gt $root.Length) { return $FullPath.TrimEnd('\') }
    return $FullPath
}

# Sections 2, 4.2 W8 and 4.3. Check ancestors from the trusted boundary down.
function Test-Ws3DirectoryChain {
    param([IO.DirectoryInfo]$Directory, [IO.DirectoryInfo]$Boundary)

    if ($null -eq $Directory -or $null -eq $Boundary) { return $false }
    $Directory = [IO.DirectoryInfo]::new((Get-Ws3NormalizedDirectoryPath $Directory.FullName))
    $boundaryPath = Get-Ws3NormalizedDirectoryPath $Boundary.FullName
    $chain = [Collections.Generic.Stack[IO.DirectoryInfo]]::new()
    while ($null -ne $Directory -and
        -not [string]::Equals($Directory.FullName, $boundaryPath, [StringComparison]::OrdinalIgnoreCase)) {
        $chain.Push($Directory)
        $Directory = $Directory.Parent
    }
    if ($null -eq $Directory) { return $false }
    $chain.Push($Directory)
    foreach ($folder in $chain) {
        $entry = Get-Item -LiteralPath $folder.FullName -Force -ErrorAction Stop
        if ($entry -isnot [IO.DirectoryInfo] -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) { return $false }
    }
    return $true
}

# Option C approval authority. The reviewer-approved digest has yet to be issued.
$ws3LiveApprovalPath = 'C:\Program Files\OpenMausBot-WS3-Approval\approved-content-basis.json'
$ws3LiveApprovalSha256 = $null

function Read-Ws3ApprovalSnapshot {
    param([string]$Path, [string]$ExpectedDigest, [string]$SourceRoot, [string]$BackupRoot,
        [ref]$ObservedDigest)

    $ObservedDigest.Value = $null
    $category = $null
    try {
        if ($ExpectedDigest -cnotmatch '\A[0-9A-Fa-f]{64}\z' -or
            $Path -cnotmatch '\A[A-Za-z]:\\[^\\]+(?:\\[^\\]+)*\z' -or
            $Path.Substring(3) -match '[/:*?"<>|\x00-\x1f]|[. ](?:\\|$)' -or
            -not [string]::Equals([IO.Path]::GetFullPath($Path), $Path, [StringComparison]::OrdinalIgnoreCase)) {
            throw 'Invalid input.'
        }
        foreach ($root in $SourceRoot, $BackupRoot) {
            if ([string]::Equals($Path, $root, [StringComparison]::OrdinalIgnoreCase) -or
                $Path.StartsWith($root.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) {
                throw 'Invalid input.'
            }
        }
        $parent = [IO.DirectoryInfo]::new([IO.Path]::GetDirectoryName($Path))
        if ([IO.DriveInfo]::new($parent.Root.FullName).DriveType -ne [IO.DriveType]::Fixed) {
            throw 'Invalid input.'
        }
        if (-not (Test-Ws3DirectoryChain $parent $parent.Root)) {
            $category = 'reparse'
            throw 'Invalid input.'
        }
        $leaf = Get-Item -LiteralPath $Path -Force -ErrorAction Stop
        if ($leaf.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            $category = 'reparse'
            throw 'Invalid input.'
        }
        if ($leaf -isnot [IO.FileInfo]) { throw 'Invalid input.' }

        Add-Ws3RestoreNativeSupport
        $stream = [Ws3RestoreNative]::OpenApproval($Path)
        try {
            if (-not [Ws3RestoreNative]::IsCurrentRegularFile($Path, $stream.SafeFileHandle) -or
                -not [Ws3RestoreNative]::HasCanonicalPath($Path, $stream.SafeFileHandle) -or
                -not (Test-Ws3DirectoryChain $parent $parent.Root)) {
                $category = 'reparse'
                throw 'Invalid input.'
            }
            $streams = @(Get-Item -LiteralPath $Path -Stream '*' -Force -ErrorAction Stop)
            if ($streams.Count -ne 1 -or $streams[0].Stream -cne ':$DATA') {
                $category = 'altStreams'
                throw 'Invalid input.'
            }
            if ($stream.Length -gt $ws3MaxApprovalBytes) { throw 'Invalid input.' }
            $readLimit = $ws3MaxApprovalBytes + 1
            $chunk = [byte[]]::new(64KB)
            $buffer = [IO.MemoryStream]::new()
            try {
                while ($buffer.Length -lt $readLimit) {
                    $count = [int][Math]::Min($chunk.Length, ($readLimit - $buffer.Length))
                    $read = $stream.Read($chunk, 0, $count)
                    if ($read -eq 0) { break }
                    $buffer.Write($chunk, 0, $read)
                }
                if ($buffer.Length -eq $readLimit) { throw 'Invalid input.' }
                $bytes = $buffer.ToArray()
            } finally { $buffer.Dispose() }
        } finally { $stream.Dispose() }

        $sha = [Security.Cryptography.SHA256]::Create()
        try { $digest = [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '').ToLowerInvariant() }
        finally { $sha.Dispose() }
        if ($digest -cnotmatch '\A[0-9a-f]{64}\z') { throw 'Invalid input.' }
        $ObservedDigest.Value = $digest
        if (-not [string]::Equals($digest, $ExpectedDigest, [StringComparison]::OrdinalIgnoreCase)) {
            throw 'Invalid input.'
        }
        return @{ Bytes = $bytes; Sha256 = $digest }
    } catch {
        $failure = [IO.InvalidDataException]::new('Invalid approval snapshot.')
        if ($category) { $failure.Data['Ws3Counter'] = $category }
        throw $failure
    }
}

# The caller owns the checked handle and positions it at the start of the file.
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

# Input is the raw bytes from the caller's pinned approval snapshot.
function Read-Ws3ApprovalPolicy {
    param([byte[]]$Bytes)

    try {
        if ($Bytes.Length -gt $ws3MaxApprovalBytes) { throw 'Invalid input.' }
        $text = [Text.UTF8Encoding]::new($false, $true).GetString($Bytes)
        if ($text.StartsWith([string][char]0xFEFF, [StringComparison]::Ordinal)) { $text = $text.Substring(1) }
        Add-Ws3RestoreNativeSupport
        $policy = [Ws3RestoreNative]::ReadApprovalPolicyJson($text)

        $maxima = @{
            maxMarkdownFileBytes = $ws3HardMaxMarkdownBytes
            maxTeamMemoryBytes = $ws3HardMaxTeamMemoryBytes
            maxTotalBytes = $ws3HardMaxTotalBytes
            maxFiles = $ws3HardMaxFiles
            maxManifestBytes = $ws3HardMaxManifestBytes
        }
        $revocationFormats = @{
            blockedVersions = '\A[0-9]{8}T[0-9]{6}Z\z'
            blockedContentSha256 = '\A[0-9a-f]{64}\z'
        }
        $keys = @('schema', 'policyRevision', 'gateProfile', 'limits', 'revocations')
        if ($policy -isnot [Collections.Generic.Dictionary[string,object]] -or $policy.Count -ne $keys.Count) {
            throw 'Invalid input.'
        }
        foreach ($key in $keys) {
            if (-not $policy.ContainsKey($key)) { throw 'Invalid input.' }
        }
        $revision = $policy['policyRevision']
        if ($policy['schema'] -isnot [long] -or $policy['schema'] -ne 2 -or
            ($revision -isnot [long] -and $revision -isnot [bigint]) -or $revision -lt 1 -or
            $policy['gateProfile'] -isnot [string] -or
            -not [string]::Equals($policy['gateProfile'], $ws3GateProfile, [StringComparison]::Ordinal)) {
            throw 'Invalid input.'
        }

        $limits = $policy['limits']
        if ($limits -isnot [Collections.Generic.Dictionary[string,object]] -or $limits.Count -ne $maxima.Count) {
            throw 'Invalid input.'
        }
        foreach ($key in $maxima.Keys) {
            $value = $limits[$key]
            if ($value -isnot [long] -or $value -lt 1 -or $value -gt $maxima[$key]) {
                throw 'Invalid input.'
            }
        }
        if ($limits['maxMarkdownFileBytes'] -gt $limits['maxTotalBytes'] -or
            $limits['maxTeamMemoryBytes'] -gt $limits['maxTotalBytes']) {
            throw 'Invalid input.'
        }

        $revocations = $policy['revocations']
        if ($revocations -isnot [Collections.Generic.Dictionary[string,object]] -or
            $revocations.Count -ne $revocationFormats.Count) {
            throw 'Invalid input.'
        }
        foreach ($key in $revocationFormats.Keys) {
            $entries = $revocations[$key]
            if ($entries -isnot [Collections.Generic.List[object]]) { throw 'Invalid input.' }
            $previous = $null
            foreach ($entry in $entries) {
                if ($entry -isnot [string] -or $entry -cnotmatch $revocationFormats[$key] -or
                    [string]::CompareOrdinal($previous, $entry) -ge 0) {
                    throw 'Invalid input.'
                }
                if ($key -ceq 'blockedVersions') {
                    $when = [datetime]::MinValue
                    if (-not [datetime]::TryParseExact($entry, "yyyyMMdd'T'HHmmss'Z'",
                            [Globalization.CultureInfo]::InvariantCulture,
                            [Globalization.DateTimeStyles]'AssumeUniversal, AdjustToUniversal', [ref]$when)) {
                        throw 'Invalid input.'
                    }
                }
                $previous = $entry
            }
        }
        return ,$policy
    } catch {
        throw [IO.InvalidDataException]::new('Invalid approval policy.')
    }
}

function Get-Ws3ClassMaxBytes {
    param($Policy, [string]$Class)

    switch -CaseSensitive -Regex ($Class) {
        '\Ateam\z' { return $Policy.limits.maxTeamMemoryBytes }
        '\A(?:standing|notes|logs)\z' { return $Policy.limits.maxMarkdownFileBytes }
        default { throw [ArgumentException]::new('Unknown WS3 payload class.') }
    }
}

function Test-Ws3PathInFixedScope {
    param([string]$Path, [switch]$Directory)

    $allowed = if ($Directory) { $allowedDir } else { $allowedFile }
    return ([regex]::IsMatch($Path, $allowed) -and -not [regex]::IsMatch($Path, $deny))
}

function Test-Ws3DigestDenied {
    param($Policy, [string]$Sha256)

    return $Policy.revocations.blockedContentSha256.Contains($Sha256)
}

function Test-Ws3VersionHeld {
    param($Policy, [string]$Stamp)

    return $Policy.revocations.blockedVersions.Contains($Stamp)
}

function Assert-Ws3RunLockPath([IO.DirectoryInfo]$Root, [string]$Path, [switch]$AllowMissing) {
    $category = if (-not (Test-Ws3DirectoryChain $Root $Root.Root)) {
        'reparse'
    } elseif (-not [Ws3RestoreNative]::DirectoryHasNoDataStreams($Root.FullName)) {
        'altStreams'
    } elseif (-not $AllowMissing -or (Test-Path -LiteralPath $Path)) {
        $item = Get-Item -LiteralPath $Path -Force -ErrorAction Stop
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            'reparse'
        } elseif ($item -isnot [IO.FileInfo]) {
            'missingOrMismatch'
        } else {
            $streams = @(Get-Item -LiteralPath $Path -Stream '*' -Force -ErrorAction Stop)
            if ($streams.Count -ne 1 -or $streams[0].Stream -cne ':$DATA') { 'altStreams' }
        }
    }
    if ($category) {
        $failure = [IO.InvalidDataException]::new('Invalid run lock path.')
        $failure.Data['Ws3Counter'] = $category
        throw $failure
    }
}

function Open-Ws3RunLockLease([string]$BackupRoot, [switch]$Create) {
    Add-Ws3RestoreNativeSupport
    $root = [IO.DirectoryInfo]::new($BackupRoot)
    $path = [IO.Path]::Combine($root.FullName, 'run.lock')
    Assert-Ws3RunLockPath $root $path -AllowMissing:$Create
    $lease = [Ws3RestoreNative+RunLockLease]::Open($path, $Create.IsPresent)
    try {
        if (-not $lease.IsCurrent($path)) {
            $failure = [IO.InvalidDataException]::new('Run lock identity could not be verified.')
            $failure.Data['Ws3Counter'] = 'missingOrMismatch'
            throw $failure
        }
        Assert-Ws3RunLockPath $root $path
        return $lease
    } catch {
        $lease.Dispose()
        throw
    }
}

function Add-Ws3RestoreNativeSupport {
    if ('Ws3RestoreNative' -as [type]) { return }
    Add-Type -Language CSharp -ReferencedAssemblies 'System.dll', 'System.Core.dll', 'System.Numerics.dll' -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.IO;

using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using Microsoft.Win32.SafeHandles;


public static class Ws3RestoreNative {
    private const uint ShareAll = 7;
    private const uint OpenExisting = 3;
    private const uint OpenReparsePoint = 0x00200000;
    private const uint DirectoryOrReparse = 0x410;

    [StructLayout(LayoutKind.Sequential)]
    private struct FileInformation {
        public uint Attributes;
        public System.Runtime.InteropServices.ComTypes.FILETIME Created, Accessed, Written;
        public uint Volume, SizeHigh, SizeLow, LinkCount, IndexHigh, IndexLow;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true, SetLastError = true)]
    private static extern SafeFileHandle CreateFileW(string path, uint access, uint share,
        IntPtr security, uint disposition, uint flags, IntPtr template);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CreateDirectoryW(string path, IntPtr security);

    public static bool CreateNewDirectory(string path) { return CreateDirectoryW(path, IntPtr.Zero); }

    [DllImport("kernel32.dll", ExactSpelling = true, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetFileInformationByHandle(SafeFileHandle handle, out FileInformation data);

    public static bool IsCurrentRegularFile(string path, SafeFileHandle handle) {
        using (var current = CreateFileW(path, 0, ShareAll, IntPtr.Zero, OpenExisting, OpenReparsePoint, IntPtr.Zero)) {
            FileInformation actual, supplied;
            return !current.IsInvalid && GetFileInformationByHandle(current, out actual)
                && GetFileInformationByHandle(handle, out supplied)
                && ((actual.Attributes | supplied.Attributes) & DirectoryOrReparse) == 0
                && actual.Volume == supplied.Volume
                && actual.IndexHigh == supplied.IndexHigh && actual.IndexLow == supplied.IndexLow;
        }
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern uint GetFinalPathNameByHandleW(SafeFileHandle handle,
        System.Text.StringBuilder path, uint capacity, uint flags);

    public static bool HasCanonicalPath(string path, SafeFileHandle handle) {
        var canonical = new System.Text.StringBuilder(path.Length + 5);
        uint written = GetFinalPathNameByHandleW(handle, canonical, (uint)canonical.Capacity, 0);
        return written > 0 && written < canonical.Capacity
            && String.Equals(canonical.ToString(), @"\\?\" + path, StringComparison.OrdinalIgnoreCase);
    }

    public static FileStream OpenApproval(string path) {
        const uint GenericRead = 0x80000000;
        const uint ShareRead = 1;
        var handle = CreateFileW(path, GenericRead, ShareRead, IntPtr.Zero, OpenExisting, OpenReparsePoint, IntPtr.Zero);
        try {
            FileInformation info;
            if (handle.IsInvalid || !GetFileInformationByHandle(handle, out info)
                || (info.Attributes & DirectoryOrReparse) != 0) {
                throw new IOException("Invalid approval handle.");
            }
            return new FileStream(handle, FileAccess.Read);
        } catch {
            handle.Dispose();
            throw;
        }
    }

    public sealed class RunLockLease : IDisposable {
        private readonly FileStream stream;

        private RunLockLease(string path, bool create) {
            stream = File.Open(path, create ? FileMode.OpenOrCreate : FileMode.Open,
                FileAccess.ReadWrite, FileShare.None);
        }

        public static RunLockLease Open(string path, bool create) { return new RunLockLease(path, create); }
        public bool IsOpen { get { return stream.CanWrite; } }

        public bool IsCurrent(string path) {
            return IsOpen && String.Equals(stream.Name, path, StringComparison.OrdinalIgnoreCase)
                && IsCurrentRegularFile(path, stream.SafeFileHandle)
                && HasCanonicalPath(path, stream.SafeFileHandle);
        }

        public void Dispose() { stream.Dispose(); }
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct StreamData {
        public long StreamSize;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 296)]
        public string StreamName;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true, SetLastError = true)]
    private static extern IntPtr FindFirstStreamW(string path, int infoLevel, out StreamData data, uint flags);

    [DllImport("kernel32.dll", ExactSpelling = true)]
    private static extern bool FindClose(IntPtr handle);

    public static bool DirectoryHasNoDataStreams(string path) {
        const int ErrorHandleEof = 38;
        StreamData data;
        // A directory has no unnamed data stream, so any result means a named stream exists.
        IntPtr handle = FindFirstStreamW(path, 0, out data, 0);
        if (handle == new IntPtr(-1)) return Marshal.GetLastWin32Error() == ErrorHandleEof;
        FindClose(handle);
        return false;
    }

    private static readonly Regex Token = new Regex(
        @"\G[ \t\r\n]*(?:""(?:[^""\\\x00-\x1F]|\\(?:[""\\/bfnrt]|u[0-9a-fA-F]{4}))*""|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|true|false|null|[{}\[\]:,])",
        RegexOptions.CultureInvariant, TimeSpan.FromSeconds(2));
    private static readonly Regex Escape = new Regex(@"\\(u[0-9a-fA-F]{4}|.)");

    private static string DecodeString(string token) {
        return Escape.Replace(token.Substring(1, token.Length - 2), match => {
            string code = match.Groups[1].Value;
            switch (code) {
                case "b": return "\b";
                case "f": return "\f";
                case "n": return "\n";
                case "r": return "\r";
                case "t": return "\t";
                default:
                    return code.Length == 1 ? code : ((char)Convert.ToInt32(code.Substring(1), 16)).ToString();
            }
        });
    }

    private sealed class JsonReader {
        private readonly string text;
        private readonly bool decode;
        private readonly bool preserveWideIntegers;
        private int next;
        private string token;

        internal JsonReader(string value, bool decode, bool preserveWideIntegers = false) {
            text = value;
            this.decode = decode;
            this.preserveWideIntegers = preserveWideIntegers;
            Advance();
        }

        private void Advance() {
            Match match = Token.Match(text, next);
            token = match.Success ? match.Value.TrimStart(' ', '\t', '\r', '\n') : "";
            if (match.Success) next += match.Length;
        }

        private bool Take(string expected) {
            if (token != expected) return false;
            Advance();
            return true;
        }

        private bool Value(int depth, out object value) {
            value = null;
            if (depth > 100 || token.Length == 0) return false;
            bool members = Take("{");
            if (members || Take("[")) {
                var names = members ? new HashSet<string>(StringComparer.OrdinalIgnoreCase) : null;
                var fields = decode && members ? new Dictionary<string, object>(StringComparer.Ordinal) : null;
                var items = decode && !members ? new List<object>() : null;
                value = members ? (object)fields : items;
                string close = members ? "}" : "]";
                if (Take(close)) return true;
                do {
                    string name = null;
                    if (members) {
                        if (!token.StartsWith("\"", StringComparison.Ordinal)) return false;
                        name = DecodeString(token);
                        if (!names.Add(name)) return false;
                        Advance();
                        if (!Take(":")) return false;
                    }
                    object child;
                    if (!Value(depth + 1, out child)) return false;
                    if (fields != null) fields.Add(name, child);
                    if (items != null) items.Add(child);
                } while (Take(","));
                return Take(close);
            }
            if (token == "}" || token == "]" || token == ":" || token == ",") return false;
            if (decode) value = DecodeScalar(token);
            Advance();
            return true;
        }

        private object DecodeScalar(string token) {
            if (token[0] == '"') return DecodeString(token);
            if (token == "null") return null;
            if (token == "true") return true;
            if (token == "false") return false;

            var culture = System.Globalization.CultureInfo.InvariantCulture;
            long integer;
            decimal fraction;
            double floating;
            if (long.TryParse(token, System.Globalization.NumberStyles.Integer, culture, out integer)) return integer;
            // Policy revisions have no specified upper bound. Keep integer tokens exact.
            if (preserveWideIntegers && token.IndexOf('.') < 0 && token.IndexOf('e') < 0 && token.IndexOf('E') < 0) {
                return System.Numerics.BigInteger.Parse(token, System.Globalization.NumberStyles.Integer, culture);
            }
            if (decimal.TryParse(token, System.Globalization.NumberStyles.Number, culture, out fraction)) return fraction;
            if (double.TryParse(token, System.Globalization.NumberStyles.Float, culture, out floating)) return floating;
            throw new FormatException("JSON number is out of range.");
        }

        internal bool Complete(out object value) {
            return Value(0, out value) && token.Length == 0 && text.Substring(next).Trim(' ', '\t', '\r', '\n').Length == 0;
        }
    }

    public static bool IsJson(string text) {
        object ignored;
        return new JsonReader(text, false).Complete(out ignored);
    }

    public static object ReadApprovalPolicyJson(string text) {
        object value;
        if (!new JsonReader(text, true, true).Complete(out value)) throw new FormatException("Invalid JSON.");
        return value;
    }

    // Team memory needs ordinary dictionary keys, including empty strings and __type.
    public static object ReadTeamMemoryJson(string text) {
        object value;
        if (!new JsonReader(text, true).Complete(out value)) throw new FormatException("Invalid JSON.");
        return value;
    }
}
'@
}

# Sections 2, 4.2 W8 and 4.3. Enumerate one level at a time, checking before descent.
function Get-Ws3TreeEntries {
    param(
        [IO.DirectoryInfo]$Root,
        [switch]$Payload,
        [int]$MaxFiles = $ws3HardMaxFiles
    )

    if ($Payload -and ($MaxFiles -le 0 -or $MaxFiles -gt $ws3HardMaxFiles)) { throw 'Invalid payload file limit.' }
    if ($Root.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Invalid tree root.' }

    $prefix = $Root.FullName.TrimEnd('\') + '\'
    $files = 0
    $dirs = 0
    $walk = [Collections.Generic.Stack[Collections.Generic.IEnumerator[IO.FileSystemInfo]]]::new()
    $walk.Push($Root.EnumerateFileSystemInfos().GetEnumerator())
    try {
        while ($walk.Count -gt 0) {
            $cursor = $walk.Peek()
            if (-not $cursor.MoveNext()) {
                $walk.Pop().Dispose()
                continue
            }
            $entry = $cursor.Current
            if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Invalid tree entry.' }
            $directory = $entry -is [IO.DirectoryInfo]
            if ($Payload) {
                if ($directory) { $dirs++ } else { $files++ }
                if ($files -gt $MaxFiles -or $dirs -gt $ws3MaxAllowedDirs -or
                    ($files + $dirs) -gt ($MaxFiles + $ws3MaxAllowedDirs)) {
                    $fault = [IO.InvalidDataException]::new('Payload tree exceeds capacity.')
                    $fault.Data['Ws3Counter'] = 'capExceeded'
                    throw $fault
                }
                $path = $entry.FullName.Substring($prefix.Length).Replace('\', '/')
                if (-not (Test-Ws3PathInFixedScope -Path $path -Directory:$directory)) { throw 'Invalid payload entry.' }
            }
            $entry
            if ($directory) { $walk.Push($entry.EnumerateFileSystemInfos().GetEnumerator()) }
        }
    } finally {
        while ($walk.Count -gt 0) { $walk.Pop().Dispose() }
    }
}

# Section 4.2 W8. Staged is the pending directory. Policy is the parsed approval policy.
function Test-PublishSet {
    param($Source, $Skipped, $Manifest, [string]$Staged, $Policy)

    if ($null -eq $Policy) { throw 'Publish reconciliation requires an approval policy.' }
    $ErrorActionPreference = 'Stop'
    $mismatch = @{ ok = $false; reason = 'mismatch' }
    $capacity = @{ ok = $false; reason = 'capExceeded' }

    try {
        $maxFiles = $Policy.limits.maxFiles
        if (($Source.files.Count + $Skipped.Count) -gt $maxFiles -or
            ($Manifest.files.Count + $Manifest.skipped.Count) -gt $maxFiles -or
            $Manifest.fileCount -gt $maxFiles -or
            $Source.dirs.Count -gt $ws3MaxAllowedDirs -or $Manifest.dirs.Count -gt $ws3MaxAllowedDirs) {
            return $capacity
        }

        $expected = [Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
        $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
        foreach ($file in $Source.files) {
            $path = $file.path.Replace('\', '/')
            if (-not $seen.Add($path) -or -not (Test-Ws3PathInFixedScope $path)) { return $mismatch }
            if ($file.bytes -lt 0 -or -not [regex]::IsMatch($file.sha256, '\A[0-9a-fA-F]{64}\z')) { return $mismatch }
            $expected.Add($path, $file)
        }
        $skips = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        foreach ($record in $Skipped) {
            $path = $record.path.Replace('\', '/')
            if (-not $seen.Add($path) -or -not (Test-Ws3PathInFixedScope $path)) { return $mismatch }
            [void]$skips.Add($path)
        }
        foreach ($record in $Manifest.skipped) {
            if (-not $skips.Remove($record.path.Replace('\', '/'))) { return $mismatch }
        }
        if ($skips.Count -ne 0 -or -not (Test-DirSet -Walked $Manifest.dirs -Expected $Source.dirs)) { return $mismatch }

        $seenManifest = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        foreach ($file in $Manifest.files) {
            $path = $file.path.Replace('\', '/')
            if (-not $seenManifest.Add($path) -or -not $expected.ContainsKey($path)) { return $mismatch }
            if ($file.bytes -ne $expected[$path].bytes -or -not [string]::Equals($file.sha256, $expected[$path].sha256, [StringComparison]::OrdinalIgnoreCase)) { return $mismatch }
        }
        if ($seenManifest.Count -ne $expected.Count -or $Manifest.fileCount -ne $expected.Count) { return $mismatch }

        $payload = [IO.DirectoryInfo]::new((Join-Path $Staged 'payload'))
        $boundary = [IO.DirectoryInfo]::new([IO.Path]::GetPathRoot($payload.FullName))
        if (-not (Test-Ws3DirectoryChain $payload $boundary)) { return $mismatch }
        $prefix = $payload.FullName.TrimEnd('\') + '\'
        $dirs = [Collections.Generic.List[string]]::new()
        $remaining = [long]$Policy.limits.maxTotalBytes
        $matches = $true
        $sha = [Security.Cryptography.SHA256]::Create()
        try {
            Get-Ws3TreeEntries $payload -Payload -MaxFiles $maxFiles | ForEach-Object {
                $entry = $_
                $path = $entry.FullName.Substring($prefix.Length).Replace('\', '/')
                if ($entry -is [IO.DirectoryInfo]) {
                    $dirs.Add($path)
                    return
                }

                if ($entry -isnot [IO.FileInfo]) { throw 'Invalid staged file.' }
                $streams = @(Get-Item -LiteralPath $entry.FullName -Stream '*' -Force -ErrorAction Stop)
                if ($streams.Count -ne 1 -or $streams[0].Stream -cne ':$DATA') { throw 'Invalid staged file streams.' }

                $classLimit = if ($path -ceq 'team-memory.json') {
                    $Policy.limits.maxTeamMemoryBytes
                } else {
                    $Policy.limits.maxMarkdownFileBytes
                }
                $maxBytes = [Math]::Min($remaining, [long]$classLimit)
                $stream = [IO.File]::OpenRead($entry.FullName)
                try {
                    $read = Read-Ws3BoundedStream -Stream $stream -MaxBytes $maxBytes
                    if ($read.status -ceq 'capExceeded' -or $stream.Length -gt $maxBytes) {
                        $fault = [IO.InvalidDataException]::new('Staged payload exceeds capacity.')
                        $fault.Data['Ws3Counter'] = 'capExceeded'
                        throw $fault
                    }
                    if (-not $read.ok) { throw 'Staged payload read failed.' }
                    $remaining -= $read.bytes.LongLength
                    # Continue after an in-bound mismatch so an overflow later in the walk wins.
                    $record = $expected[$path]
                    if ($null -eq $record -or $stream.Length -ne $record.bytes -or $read.bytes.LongLength -ne $record.bytes) {
                        $matches = $false
                        return
                    }
                    $hash = [BitConverter]::ToString($sha.ComputeHash($read.bytes)).Replace('-', '')
                    if (-not [string]::Equals($hash, $record.sha256, [StringComparison]::OrdinalIgnoreCase)) {
                        $matches = $false
                    }
                    [void]$expected.Remove($path)
                } finally {
                    $stream.Dispose()
                }
            }
        } finally {
            $sha.Dispose()
        }
        if (-not $matches -or $expected.Count -ne 0 -or -not (Test-DirSet -Walked $dirs.ToArray() -Expected $Manifest.dirs)) {
            return $mismatch
        }
        return @{ ok = $true; reason = 'ok' }
    } catch {
        if ($_.Exception.Data['Ws3Counter'] -ceq 'capExceeded') { return $capacity }
        return $mismatch
    }
}

# Sections 4.3 and 11. Supply the claims-log lines read under the caller's lock.
function Test-Owned {
    param([string]$Path, [string]$BackupRoot, [string[]]$Claims)

    try {
        $root = [IO.DirectoryInfo]::new((Get-Ws3NormalizedDirectoryPath ([IO.Path]::GetFullPath($BackupRoot))))
        $child = [IO.DirectoryInfo]::new($Path)
        $parent = $child.Parent
        if ($null -eq $parent -or $null -eq $parent.Parent -or
            -not [string]::Equals($parent.Parent.FullName, $root.FullName, [StringComparison]::OrdinalIgnoreCase)) {
            return $false
        }
        if ([string]::Equals($parent.Name, 'pending', [StringComparison]::Ordinal)) {
            $pattern = '^p-\d{8}T\d{6}Z-[0-9a-f]{16}\z'
        } elseif ([string]::Equals($parent.Name, 'restore-tests', [StringComparison]::Ordinal)) {
            $pattern = '^d-\d{8}T\d{6}Z-[0-9a-f]{16}\z'
        } else {
            return $false
        }
        if (-not [regex]::IsMatch($child.Name, $pattern)) { return $false }
        $open = 0
        foreach ($line in $Claims) {
            if ([string]::Equals($line, "claim $($child.Name)", [StringComparison]::Ordinal)) { $open++ }
            if ([string]::Equals($line, "release $($child.Name)", [StringComparison]::Ordinal)) { $open-- }
        }
        if ($open -le 0 -or -not (Test-Ws3DirectoryChain $child $root)) { return $false }
        $parentMatch = Get-ChildItem -LiteralPath $root.FullName -Directory -Force -ErrorAction Stop |
            Where-Object { $_.Name -ceq $parent.Name -and [string]::Equals($_.Name, $parent.Name, [StringComparison]::Ordinal) }
        $childMatch = Get-ChildItem -LiteralPath $parent.FullName -Directory -Force -ErrorAction Stop |
            Where-Object { $_.Name -ceq $child.Name -and [string]::Equals($_.Name, $child.Name, [StringComparison]::Ordinal) }
        if (-not $parentMatch -or -not $childMatch) { return $false }
        Get-Ws3TreeEntries $child | Out-Null
        return $true
    } catch {
        return $false
    }
}

