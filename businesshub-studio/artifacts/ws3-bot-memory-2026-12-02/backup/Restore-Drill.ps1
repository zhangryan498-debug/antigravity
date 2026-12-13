# WS3 r8 scratch restore. FixtureRoot is limited to isolated OS-temp fixtures.
[CmdletBinding()]
param(
    [string]$Version,
    [string[]]$FallbackVersions,
    [switch]$ValidateOnly,
    [string]$FixtureRoot,
    [object]$RunLock,
    [switch]$VerifyCapturedSubset,
    [switch]$AcquireRunLock,
    [switch]$CreateRunLock,
    [switch]$ReadHistory,
    [AllowEmptyCollection()][string[]]$EligibleFallbackNotePaths,
    [string]$FixtureApprovalSha256,
    [string]$ExpectedParentApprovalSha256
)

$ErrorActionPreference = 'Stop'
$utf8 = [Text.UTF8Encoding]::new($false, $true)
$invariant = [Globalization.CultureInfo]::InvariantCulture
$stampFormat = "yyyyMMdd'T'HHmmss'Z'"
$stampPattern = '\A[0-9]{8}T[0-9]{6}Z\z'
$stamp = [datetime]::UtcNow.ToString($stampFormat, $invariant)
$result = [ordered]@{
    exit = 9; phase = 'V'; files = 0; dirs = 0; verifiedHashes = 0
    missingRequired = 0; missingOrMismatch = 0; unlisted = 0; excludedPaths = 0; offAllowlist = 0
    altStreams = 0; reparse = 0; contentHits = 0; contentErrors = 0; admissionFailures = 0
    approvalInputInvalid = 0; capExceeded = 0; versionHeld = 0
    fallbackSupplied = 0; skippedInVersion = 0; unrestorableRequiredCount = 0
}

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

function Read-Json([string]$Text, [switch]$TeamMemory) {
    if ($TeamMemory) { return ,([Ws3RestoreNative]::ReadTeamMemoryJson($Text)) }
    # Windows PowerShell's ConvertFrom-Json accepts syntax outside JSON.
    if (-not [Ws3RestoreNative]::IsJson($Text)) { throw 'Invalid JSON.' }
    if ($Text.Trim() -ceq 'null') { return ,$null }
    return ,((ConvertFrom-Json -InputObject ('{"value":' + $Text + '}')).value)
}

function Read-BoundedFile([string]$Path, [long]$Limit) {
    Assert-RegularFile $Path
    $stream = [IO.File]::OpenRead($Path)
    try {
        if (-not [Ws3RestoreNative]::IsCurrentRegularFile($Path, $stream.SafeFileHandle)) { Stop-Drill missingOrMismatch }
        $read = Read-Ws3BoundedStream $stream $Limit
        if ($read.status -ceq 'capExceeded') { Stop-Drill capExceeded }
        if (-not $read.ok) { Stop-Drill missingOrMismatch }
        return ,$read.bytes
    } finally { $stream.Dispose() }
}

function Assert-Unheld([string]$Stamp) {
    if (Test-Ws3VersionHeld $policy $Stamp) {
        $result.versionHeld = 1
        Stop-Drill admissionFailures
    }
}

function Assert-CompositeBudget($Buffers) {
    if ($Buffers.Count -gt $policy.limits.maxFiles) { Stop-Drill capExceeded }
    $total = 0L
    foreach ($entry in $Buffers.Values) {
        $total += $entry.bytes
        if ($total -gt $policy.limits.maxTotalBytes) { Stop-Drill capExceeded }
    }
}

function Open-ClaimJournal([string]$Path, [IO.FileMode]$Mode, [switch]$ReadOnly) {
    Assert-Directory $backup
    if ($Mode -eq [IO.FileMode]::Open) { Assert-RegularFile $Path }
    $access = if ($ReadOnly) { [IO.FileAccess]::Read } else { [IO.FileAccess]::ReadWrite }
    $options = if ($ReadOnly) { [IO.FileOptions]::None } else { [IO.FileOptions]::WriteThrough }
    $stream = [IO.FileStream]::new($Path, $Mode, $access, [IO.FileShare]::Read, 1, $options)
    try {
        if (-not [Ws3RestoreNative]::IsCurrentRegularFile($Path, $stream.SafeFileHandle)) { Stop-Drill missingOrMismatch }
        Assert-RegularFile $Path
        return $stream
    } catch {
        $stream.Dispose()
        throw
    }
}

function Read-ClaimLines([IO.FileStream]$Journal) {
    $Journal.Position = 0
    $buffer = [IO.MemoryStream]::new()
    try {
        $Journal.CopyTo($buffer)
        $text = $utf8.GetString($buffer.ToArray())
    } finally { $buffer.Dispose() }
    if ($text.Length -eq 0) { return }
    if (-not $text.EndsWith("`n", [StringComparison]::Ordinal)) { Stop-Drill missingOrMismatch }
    $lines = $text.Substring(0, $text.Length - 1).Split([char]10)
    $balances = [Collections.Generic.Dictionary[string,int]]::new([StringComparer]::Ordinal)
    foreach ($line in $lines) {
        if ($line -cnotmatch '\A(claim|release) ([pd]-\d{8}T\d{6}Z-[a-f0-9]{16})\z') { Stop-Drill missingOrMismatch }
        $name = $Matches[2]
        if (-not $balances.ContainsKey($name)) { $balances.Add($name, 0) }
        $balances[$name] += $(if ($Matches[1] -ceq 'claim') { 1 } else { -1 })
        if ($balances[$name] -lt 0) { Stop-Drill missingOrMismatch }
    }
    $lines
}

function Add-ClaimLine([IO.FileStream]$Journal, [string]$Line) {
    $start = $Journal.Length
    $Journal.Position = $start
    try {
        $bytes = $utf8.GetBytes($Line + [char]10)
        $Journal.Write($bytes, 0, $bytes.Length)
        if ($Journal.Length -ne $start + $bytes.Length) { Stop-Drill missingOrMismatch }
        $Journal.Flush($true)
    } catch {
        $Journal.SetLength($start)
        $Journal.Flush($true)
        throw
    }
}

function Stop-Drill([string]$Counter) {
    $result[$Counter]++
    throw [OperationCanceledException]::new('Restore verification failed.')
}

function Get-LocalDirectoryPath([string]$Path) {
    if ($Path -cnotmatch '\A[A-Za-z]:\\[^\\]+(?:\\[^\\]+)*\z' -or
        $Path.Substring(3) -match '[/:*?"<>|\x00-\x1f]|[. ](?:\\|$)') { Stop-Drill offAllowlist }
    return [IO.Path]::GetFullPath($Path)
}

function Test-WithinDirectory([string]$Path, [string]$Boundary) {
    return [string]::Equals($Path, $Boundary, [StringComparison]::OrdinalIgnoreCase) -or
        $Path.StartsWith($Boundary + '\', [StringComparison]::OrdinalIgnoreCase)
}

function Assert-Directory([string]$Path, [string]$Boundary = $backup) {
    $dir = [IO.DirectoryInfo]::new($Path)
    if (-not (Test-WithinDirectory $dir.FullName $Boundary)) { Stop-Drill offAllowlist }
    if (-not (Test-Ws3DirectoryChain $dir ([IO.DirectoryInfo]::new($dir.Root.FullName)))) {
        Stop-Drill reparse
    }
    # Check streams only inside the validated input boundary.
    while ($true) {
        if (-not [Ws3RestoreNative]::DirectoryHasNoDataStreams($dir.FullName)) { Stop-Drill altStreams }
        if ([string]::Equals($dir.FullName, $Boundary, [StringComparison]::OrdinalIgnoreCase)) { break }
        $dir = $dir.Parent
    }
}

function Assert-RegularFile([string]$Path, [string]$Boundary = $backup) {
    Assert-Directory ([IO.Path]::GetDirectoryName($Path)) $Boundary
    $item = Get-Item -LiteralPath $Path -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { Stop-Drill reparse }
    if ($item -isnot [IO.FileInfo]) { Stop-Drill missingOrMismatch }
    $streams = @(Get-Item -LiteralPath $Path -Stream '*' -Force)
    if ($streams.Count -ne 1 -or $streams[0].Stream -cne ':$DATA') { Stop-Drill altStreams }
}

function Assert-Shape($Object, [string[]]$Fields) {
    if ($Object -isnot [pscustomobject] -or
        @($Object.PSObject.Properties.Name).Count -ne $Fields.Count) { Stop-Drill missingOrMismatch }
    foreach ($name in $Fields) {
        if ($name -cnotin @($Object.PSObject.Properties.Name)) { Stop-Drill missingOrMismatch }
    }
}

function Assert-Count($Value) {
    if (($Value -isnot [int] -and $Value -isnot [long]) -or $Value -lt 0) { Stop-Drill missingOrMismatch }
}

function Assert-OrdinalOrder([string[]]$Items) {
    for ($i = 1; $i -lt $Items.Count; $i++) {
        if ([string]::CompareOrdinal($Items[$i - 1], $Items[$i]) -ge 0) { Stop-Drill missingOrMismatch }
    }
}

function Assert-Path([string]$Path, [string]$Allow) {
    if ([regex]::IsMatch($Path, $deny)) { Stop-Drill excludedPaths }
    if (-not [regex]::IsMatch($Path, $Allow)) { Stop-Drill offAllowlist }
    # Win32 device names and invalid filename characters are never regular payload entries.
    if ($Path -match '(?:^|/)(?:CON|PRN|AUX|NUL|COM[1-9\u00b9\u00b2\u00b3]|LPT[1-9\u00b9\u00b2\u00b3])(?:\.|/|$)|[<>"|?*]') {
        Stop-Drill offAllowlist
    }
}

function Assert-Gate($Counts) {
    $result.contentHits += $Counts.total
    $result.contentErrors += $Counts.errors
    if ($Counts.total -or $Counts.errors) { throw [OperationCanceledException]::new('Content gate failed.') }
}

function Read-ScannedText([byte[]]$Bytes) {
    try { $decoded = Get-Text $Bytes } catch { Stop-Drill contentErrors }
    Assert-Gate (Test-ContentGate -Text $decoded)
    return $decoded
}

function Read-ScannedJson([string]$Text, [switch]$TeamMemory) {
    try { $object = Read-Json $Text -TeamMemory:$TeamMemory } catch { Stop-Drill contentErrors }
    Assert-Gate (Test-ContentGate -Json $object)
    return ,$object
}

function Get-Class([string]$Path) {
    if ($Path -ceq 'team-memory.json') { return 'team' }
    if ($Path.EndsWith('/MEMORY.md', [StringComparison]::Ordinal) -and $Path -cnotlike '*/memory/*') { return 'standing' }
    if ($Path -clike '*/memory/log/*') { return 'logs' }
    return 'notes'
}

function Read-VerifiedTree([string]$Root, $Files, [string[]]$Dirs, [switch]$OutputTree) {
    Assert-Directory $Root
    $rootInfo = [IO.DirectoryInfo]::new($Root)
    $folders = [Collections.Generic.Queue[IO.DirectoryInfo]]::new()
    $folders.Enqueue($rootInfo)
    $walked = [Collections.Generic.List[string]]::new()
    $paths = [Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
    $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    while ($folders.Count) {
        $folder = $folders.Dequeue()
        Assert-Directory $folder.FullName
        $cursor = $folder.EnumerateFileSystemInfos().GetEnumerator()
        try { while ($cursor.MoveNext()) {
            $entry = $cursor.Current
            if (($entry -is [IO.DirectoryInfo] -and $walked.Count -ge $ws3MaxAllowedDirs) -or
                ($entry -is [IO.FileInfo] -and $paths.Count -ge $policy.limits.maxFiles)) { Stop-Drill capExceeded }
            if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { Stop-Drill reparse }
            $relative = $entry.FullName.Substring($rootInfo.FullName.Length + 1).Replace('\', '/')
            if (-not $seen.Add($relative)) { Stop-Drill unlisted }
            if ($entry -is [IO.DirectoryInfo]) {
                Assert-Path $relative $allowedDir
                if ($relative -cnotin $Dirs) { Stop-Drill unlisted }
                $walked.Add($relative)
                $folders.Enqueue($entry)
            } else {
                Assert-Path $relative $allowedFile
                $paths.Add($relative, $entry.FullName)
            }
        } } finally { $cursor.Dispose() }
    }
    # Count every physical file before reporting an in-limit membership mismatch.
    foreach ($path in $paths.Keys) {
        if (-not $Files.ContainsKey($path)) { Stop-Drill unlisted }
    }
    if ($OutputTree) {
        $result.files = $paths.Count
        $result.dirs = $walked.Count
    }
    if (-not (Test-DirSet -Walked $walked.ToArray() -Expected $Dirs)) { Stop-Drill missingOrMismatch }
    $result.missingOrMismatch += $Files.Count - $paths.Count
    $buffers = [Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
    $total = 0L
    foreach ($path in $paths.Keys) {
        $cap = Get-Ws3ClassMaxBytes $policy (Get-Class $path)
        $bytes = Read-BoundedFile $paths[$path] ([Math]::Min([long]$cap, [long]($policy.limits.maxTotalBytes - $total)))
        $total += $bytes.LongLength
        $hash = Get-Digest $bytes
        $entry = $Files[$path]
        if ($bytes.LongLength -ne $entry.bytes -or $hash -ine $entry.sha256) {
            $result.missingOrMismatch++
            continue
        }
        $decoded = Read-ScannedText $bytes
        if ($path -ceq 'team-memory.json') { $null = Read-ScannedJson $decoded -TeamMemory }
        if (Test-Ws3DigestDenied $policy $hash) { Stop-Drill admissionFailures }
        $buffers.Add($path, @{ data = $bytes; bytes = $bytes.LongLength; sha256 = $hash })
        if ($OutputTree) { $result.verifiedHashes++ }
    }
    return ,$buffers
}

function Read-Version($Location, [switch]$PrimaryVersion) {
    Assert-Directory $Location.FullName
    $entries = [Collections.Generic.List[IO.FileSystemInfo]]::new()
    $cursor = $Location.EnumerateFileSystemInfos().GetEnumerator()
    try {
        while ($cursor.MoveNext()) {
            if ($entries.Count -ge $ws3MaxVersionRootEntries) { Stop-Drill capExceeded }
            if ($cursor.Current.Attributes -band [IO.FileAttributes]::ReparsePoint) { Stop-Drill reparse }
            $entries.Add($cursor.Current)
        }
    } finally { $cursor.Dispose() }
    if ($entries.Count -ne 2 -or 'manifest.json' -cnotin $entries.Name -or 'payload' -cnotin $entries.Name) {
        Stop-Drill unlisted
    }
    $manifestPath = Join-Path $Location.FullName 'manifest.json'
    $manifest = Read-ScannedJson (Read-ScannedText (Read-BoundedFile $manifestPath $policy.limits.maxManifestBytes))
    Assert-Shape $manifest @('schema','createdUtc','runId','trigger','approvalSha256','refresh','fileCount','classCounts','perWorkspace',
        'gate','dirs','files','skipped','fallbackNotePaths','unrestorableRequiredCount','unrestorableRequired','addedDuringRun')
    Assert-Count $manifest.schema
    Assert-Count $manifest.fileCount
    Assert-Count $manifest.unrestorableRequiredCount
    Assert-Count $manifest.addedDuringRun
    if ($manifest.schema -ne 4 -or $manifest.createdUtc -isnot [string] -or
        $manifest.createdUtc -cnotmatch $stampPattern -or $manifest.runId -isnot [string] -or
        $manifest.runId -cnotmatch '\A[1-9][0-9]{0,9}-[1-9][0-9]{0,18}\z' -or
        $manifest.trigger -isnot [string] -or $manifest.trigger -cnotin 'manual','scheduled' -or
        $manifest.approvalSha256 -isnot [string] -or $manifest.approvalSha256 -cnotmatch '\A[0-9a-fA-F]{64}\z' -or
        $manifest.refresh -isnot [bool] -or $manifest.files -isnot [array] -or
        $manifest.skipped -isnot [array] -or $manifest.dirs -isnot [array] -or
        $manifest.fallbackNotePaths -isnot [array] -or $manifest.unrestorableRequired -isnot [array] -or
        $manifest.files.Count -ne $manifest.fileCount -or
        $manifest.unrestorableRequired.Count -ne $manifest.unrestorableRequiredCount) { Stop-Drill missingOrMismatch }
    Assert-Unheld $manifest.createdUtc
    if ($Location.Parent.Name -ceq 'pending' -and $manifest.approvalSha256 -ine $snapshot.Sha256) { Stop-Drill admissionFailures }
    if (($manifest.files.Count + $manifest.skipped.Count) -gt $policy.limits.maxFiles) { Stop-Drill capExceeded }
    $null = [datetime]::ParseExact($manifest.createdUtc, $stampFormat, $invariant)
    if (($Location.Parent.Name -ceq 'versions' -and $Location.Name -cne $manifest.createdUtc) -or
        ($Location.Parent.Name -ceq 'pending' -and $Location.Name.Substring(2,16) -cne $manifest.createdUtc)) {
        Stop-Drill missingOrMismatch
    }
    $manifestClasses = @('standing','notes','logs','team')
    $workspaceClasses = @('standing','notes','logs')
    Assert-Shape $manifest.classCounts $manifestClasses
    Assert-Shape $manifest.perWorkspace $ids
    Assert-Shape $manifest.gate @(@($gate.Keys) + 'total','errors','deniedInScope','offAllowlist','unknownWorkspaces','excludedDepth')
    Assert-Shape $manifest.gate.excludedDepth @('threads','other')
    Assert-Count $manifest.gate.excludedDepth.threads
    Assert-Count $manifest.gate.excludedDepth.other
    foreach ($property in $manifest.gate.PSObject.Properties) {
        if ($property.Name -cne 'excludedDepth') { Assert-Count $property.Value }
    }

    $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $files = [Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
    $skips = [Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
    $classes = @{standing=0; notes=0; logs=0; team=0}
    $workspaces = @{}
    foreach ($id in $ids) { $workspaces[$id] = @{standing=0; notes=0; logs=0} }
    foreach ($entry in $manifest.files) {
        Assert-Shape $entry @('path','bytes','sha256','lastWriteUtc')
        $path = $entry.path
        if ($path -isnot [string]) { Stop-Drill offAllowlist }
        Assert-Path $path $allowedFile
        if (-not $seen.Add($path)) { Stop-Drill unlisted }
        Assert-Count $entry.bytes
        $lastWrite = [datetimeoffset]::MinValue
        if ($entry.sha256 -isnot [string] -or $entry.sha256 -cnotmatch '\A[0-9a-fA-F]{64}\z' -or
            $entry.lastWriteUtc -isnot [string] -or $entry.lastWriteUtc -cnotmatch '\A\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?Z\z' -or
            -not [datetimeoffset]::TryParse($entry.lastWriteUtc, $invariant, [Globalization.DateTimeStyles]::None, [ref]$lastWrite)) {
            Stop-Drill missingOrMismatch
        }
        $files.Add($path, $entry)
        $class = Get-Class $path
        $classes[$class]++
        if ($class -cne 'team') { $workspaces[$path.Split('/')[1]][$class]++ }
    }
    foreach ($entry in $manifest.skipped) {
        Assert-Shape $entry @('path','reason','attempts','observedChange','presentAtEnd')
        $path = $entry.path
        if ($path -isnot [string]) { Stop-Drill offAllowlist }
        Assert-Path $path $allowedFile
        if (-not $seen.Add($path)) { Stop-Drill unlisted }
        Assert-Count $entry.attempts
        if ($entry.observedChange -isnot [bool] -or $entry.presentAtEnd -isnot [bool] -or $entry.reason -isnot [string] -or
            $entry.reason -cnotin 'vanished','vanished-at-final-listing','changing-after-3-attempts',
                'metadata-unstable-after-3-attempts','read-error-after-3-attempts' -or
            $entry.attempts -notin 1,2,3 -or ($entry.reason -cne 'vanished' -and $entry.attempts -ne 3) -or
            ($entry.reason -ceq 'vanished-at-final-listing' -and $entry.presentAtEnd) -or
            ($entry.reason -like '*-after-3-attempts' -and (-not $entry.presentAtEnd -or
                $entry.observedChange -ne ($entry.reason -ceq 'changing-after-3-attempts')))) {
            Stop-Drill missingOrMismatch
        }
        $skips.Add($path, $entry.reason)
    }
    Assert-OrdinalOrder @($manifest.files | ForEach-Object { $_.path })
    Assert-OrdinalOrder @($manifest.skipped | ForEach-Object { $_.path })
    foreach ($class in $manifestClasses) {
        Assert-Count $manifest.classCounts.$class
        if ($manifest.classCounts.$class -ne $classes[$class]) { Stop-Drill missingOrMismatch }
    }
    foreach ($id in $ids) {
        $counts = $manifest.perWorkspace.$id
        Assert-Shape $counts $workspaceClasses
        foreach ($class in $workspaceClasses) {
            Assert-Count $counts.$class
            if ($counts.$class -ne $workspaces[$id][$class]) { Stop-Drill missingOrMismatch }
        }
    }

    foreach ($dir in $manifest.dirs) {
        if ($dir -isnot [string]) { Stop-Drill offAllowlist }
        Assert-Path $dir $allowedDir
    }
    $dirs = $manifest.dirs
    Assert-OrdinalOrder $dirs
    if (-not (Test-DirSet -Walked $dirs -Expected $dirs)) { Stop-Drill missingOrMismatch }
    foreach ($path in $files.Keys) {
        $parent = $path.LastIndexOf('/')
        if ($parent -ge 0 -and $path.Substring(0,$parent) -cnotin $dirs) { Stop-Drill missingOrMismatch }
    }
    foreach ($path in @($files.Keys) + @($skips.Keys) + $dirs) {
        Assert-Gate (Test-ContentGate -Text $path)
    }
    foreach ($entry in $manifest.fallbackNotePaths) {
        if ($entry -isnot [string] -or $entry -cnotlike '*/memory/*' -or
            -not $skips.ContainsKey($entry) -or $skips[$entry] -cne 'changing-after-3-attempts') { Stop-Drill missingOrMismatch }
    }
    Assert-OrdinalOrder $manifest.fallbackNotePaths
    foreach ($identifier in $manifest.unrestorableRequired) {
        if ($identifier -isnot [string]) { Stop-Drill missingOrMismatch }
        if ($identifier -clike '*/memory/*') {
            if ($classes.notes + $classes.logs -gt 0 -or
                -not @($manifest.skipped |
                    Where-Object { $_.presentAtEnd -and $_.path -ceq $identifier }).Count) {
                Stop-Drill missingOrMismatch
            }
        } elseif ($identifier -cnotin $required -or -not $skips.ContainsKey($identifier)) { Stop-Drill missingOrMismatch }
    }
    Assert-OrdinalOrder $manifest.unrestorableRequired
    $buffers = Read-VerifiedTree (Join-Path $Location.FullName 'payload') $files $dirs
    if ($buffers.Count -ne $files.Count) {
        if ($PrimaryVersion) { $result.missingRequired = @(Get-Missing $buffers).Count }
        throw [OperationCanceledException]::new('Payload verification failed.')
    }
    return @{ buffers = $buffers; dirs = $dirs; manifest = $manifest; skips = $skips }
}

function Get-VersionLocation([string]$Path, [switch]$AllowPending) {
    $location = [IO.DirectoryInfo]::new((Get-LocalDirectoryPath $Path))
    if ($null -eq $location.Parent -or $null -eq $location.Parent.Parent -or
        -not [string]::Equals($location.Parent.Parent.FullName, $backup, [StringComparison]::OrdinalIgnoreCase)) {
        Stop-Drill offAllowlist
    }
    if (-not (([string]::Equals($location.Parent.Name, 'versions', [StringComparison]::Ordinal) -and $location.Name -cmatch $stampPattern) -or
        ($AllowPending -and [string]::Equals($location.Parent.Name, 'pending', [StringComparison]::Ordinal) -and
            $location.Name -cmatch '\Ap-\d{8}T\d{6}Z-[0-9a-f]{16}\z'))) {
        Stop-Drill offAllowlist
    }
    Assert-Directory $location.Parent.FullName
    $actual = Get-ChildItem -LiteralPath $backup -Directory -Force |
        Where-Object { [string]::Equals($_.Name, $location.Parent.Name, [StringComparison]::Ordinal) }
    if ($null -eq $actual) { Stop-Drill offAllowlist }
    $versionEntry = Get-ChildItem -LiteralPath $actual.FullName -Directory -Force |
        Where-Object { [string]::Equals($_.Name, $location.Name, [StringComparison]::Ordinal) }
    if ($null -eq $versionEntry) { Stop-Drill missingOrMismatch }
    Assert-Directory $versionEntry.FullName
    return $versionEntry
}

function Get-Missing($Buffers, $Skipped) {
    foreach ($path in $required) { if (-not $Buffers.ContainsKey($path)) { $path } }
    if (-not @($Buffers.Keys | Where-Object { $_ -clike '*/memory/*' }).Count) {
        $present = @($Skipped | Where-Object { $_.presentAtEnd -and $_.path -clike '*/memory/*' })
        if ($present.Count) { $present | ForEach-Object path } else { '<notes-any>' }
    }
}

function Add-Fallbacks($Primary, $Locations, $Dirs) {
    foreach ($location in $Locations) {
        $missing = @(Get-Missing $Primary.buffers)
        if (-not $missing.Count) { break }
        $fallback = Read-Version $location
        foreach ($need in $missing) {
            $candidate = $need
            if ($need -ceq '<notes-any>') {
                $candidate = $null
                foreach ($path in $Primary.manifest.fallbackNotePaths) {
                    if ($restrictFallbackNotes -and $path -cnotin $EligibleFallbackNotePaths) { continue }
                    if ($fallback.buffers.ContainsKey($path)) { $candidate = $path; break }
                }
            } elseif (-not $Primary.skips.ContainsKey($need) -or $Primary.skips[$need] -cne 'changing-after-3-attempts') {
                continue
            }
            if ($candidate -and $fallback.buffers.ContainsKey($candidate)) {
                $Primary.buffers.Add($candidate, $fallback.buffers[$candidate])
                if ($candidate -clike '*/memory/log/*') { [void]$Dirs.Add($candidate.Substring(0,$candidate.LastIndexOf('/'))) }
                $result.fallbackSupplied++
            }
        }
    }
}

function Remove-DrillTree([string]$Path) {
    Assert-Directory $Path
    foreach ($entry in Get-ChildItem -LiteralPath $Path -Force) {
        if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { Stop-Drill reparse }
        if ($entry -is [IO.DirectoryInfo]) { Remove-DrillTree $entry.FullName }
        else { [IO.File]::Delete($entry.FullName) }
    }
    [IO.Directory]::Delete($Path, $false)
}

$lock = $null
$journal = $null
$claim = $null
$ownedPath = $null
$observedApprovalDigest = $null
$restrictFallbackNotes = $PSBoundParameters.ContainsKey('EligibleFallbackNotePaths')
try {
    . (Join-Path $PSScriptRoot 'WS3-Gates.ps1')
    $required = @($ids | ForEach-Object { "workspaces/$_/MEMORY.md" }) + 'team-memory.json'
    if ($FixtureRoot) {
        $fixture = Get-LocalDirectoryPath $FixtureRoot
        $temp = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Temp'
        $memory = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.openmausbot'
        if (-not [string]::Equals([IO.Path]::GetDirectoryName($fixture), $temp, [StringComparison]::OrdinalIgnoreCase) -or
            [IO.Path]::GetFileName($fixture) -cnotmatch '\Aws3-(?:restore|backup)-fixture-[a-f0-9]{32}\z' -or
            [IO.DriveInfo]::new([IO.Path]::GetPathRoot($fixture)).DriveType -ne [IO.DriveType]::Fixed -or
            (Test-WithinDirectory $fixture $memory) -or (Test-WithinDirectory $fixture 'D:\work\antigravity') -or
            (Test-WithinDirectory $fixture 'D:\omb-memory-backup')) { Stop-Drill offAllowlist }
        $source = [IO.Path]::Combine($fixture, 'source')
        $backup = [IO.Path]::Combine($fixture, 'backup')
        $approvalPath = [IO.Path]::Combine($fixture, 'approvals.json')
        $approvalPin = $FixtureApprovalSha256
    } else {
        if ($AcquireRunLock -or $CreateRunLock -or $PSBoundParameters.ContainsKey('FixtureApprovalSha256')) {
            Stop-Drill offAllowlist
        }
        $source = [IO.Path]::Combine([Environment]::GetFolderPath('UserProfile'), '.openmausbot')
        $backup = 'D:\omb-memory-backup'
        $approvalPath = $ws3LiveApprovalPath
        $approvalPin = $ws3LiveApprovalSha256
    }
    Add-Ws3RestoreNativeSupport
    if ($FixtureRoot) { Assert-Directory $fixture $fixture }

    $lockPath = [IO.Path]::Combine($backup, 'run.lock')
    if ($CreateRunLock -and -not $AcquireRunLock) { Stop-Drill offAllowlist }
    if ($AcquireRunLock) {
        if ($Version -or $FallbackVersions -or $ValidateOnly -or $VerifyCapturedSubset -or $ReadHistory -or
            $restrictFallbackNotes -or $PSBoundParameters.ContainsKey('RunLock') -or
            $PSBoundParameters.ContainsKey('FixtureApprovalSha256')) { Stop-Drill offAllowlist }
        # The synthetic caller owns and disposes the returned lease.
        Open-Ws3RunLockLease -BackupRoot $backup -Create:$CreateRunLock
        exit 0
    }

    try {
        $snapshot = Read-Ws3ApprovalSnapshot -Path $approvalPath -ExpectedDigest $approvalPin -SourceRoot $source -BackupRoot $backup -ObservedDigest ([ref]$observedApprovalDigest)
        $policy = Read-Ws3ApprovalPolicy $snapshot.Bytes
        if (($Version -match '[\\/]pending[\\/][^\\/]+[\\/]?\z' -or $ReadHistory -or $restrictFallbackNotes -or
            $PSBoundParameters.ContainsKey('ExpectedParentApprovalSha256')) -and
            ($ExpectedParentApprovalSha256 -cnotmatch '\A[0-9a-fA-F]{64}\z' -or $ExpectedParentApprovalSha256 -ine $snapshot.Sha256)) {
            throw 'Parent approval digest mismatch.'
        }
    } catch {
        $result.approvalInputInvalid = 1
        $category = $_.Exception.Data['Ws3Counter']
        if ($category -cin 'reparse', 'altStreams') { $result[$category]++ }
        Stop-Drill admissionFailures
    } finally {
        if ($observedApprovalDigest) { $result.approvalSha256 = $observedApprovalDigest }
    }

    $primaryLocation = Get-VersionLocation $Version -AllowPending
    $isPending = $primaryLocation.Parent.Name -ceq 'pending'
    $usesCallerLease = $isPending -or $ReadHistory -or $restrictFallbackNotes
    if (($ReadHistory -and ($isPending -or -not $ValidateOnly -or $FallbackVersions)) -or
        ($restrictFallbackNotes -and ($isPending -or $ReadHistory -or -not $ValidateOnly)) -or
        ($usesCallerLease -and $null -eq $RunLock) -or
        (-not $usesCallerLease -and $PSBoundParameters.ContainsKey('RunLock')) -or
        ($VerifyCapturedSubset -and ($ValidateOnly -or -not $isPending))) { Stop-Drill offAllowlist }
    $seenVersions = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    [void]$seenVersions.Add($primaryLocation.FullName)
    $fallbacks = @(foreach ($path in $FallbackVersions) {
        $location = Get-VersionLocation $path
        if (-not $seenVersions.Add($location.FullName)) { Stop-Drill unlisted }
        $location
    })

    Assert-Unheld $(if ($isPending) { $primaryLocation.Name.Substring(2,16) } else { $primaryLocation.Name })
    foreach ($fallback in $fallbacks) { Assert-Unheld $fallback.Name }
    if ($usesCallerLease) {
        if ($RunLock -isnot [Ws3RestoreNative+RunLockLease]) { Stop-Drill offAllowlist }
        Assert-RegularFile $lockPath
        if (-not $RunLock.IsCurrent($lockPath)) { Stop-Drill offAllowlist }
    } elseif (-not $ValidateOnly) {
        $lock = Open-Ws3RunLockLease -BackupRoot $backup
    }
    $claimsPath = Join-Path $backup 'claims.log'
    if ($isPending -or (-not $ValidateOnly -and (Test-Path -LiteralPath $claimsPath))) {
        $journal = Open-ClaimJournal $claimsPath ([IO.FileMode]::Open) -ReadOnly:$ValidateOnly
        $claimLines = @(Read-ClaimLines $journal)
        if ($isPending -and -not (Test-Owned -Path $primaryLocation.FullName -BackupRoot $backup -Claims $claimLines)) {
            Stop-Drill missingOrMismatch
        }
    }
    $primary = Read-Version $primaryLocation -PrimaryVersion
    if ($ReadHistory) {
        # W5/W6 consume verified physical inventory even when the version is incomplete.
        $result.manifest = $primary.manifest
        $result.exit = 0
        $result | ConvertTo-Json -Depth 12 -Compress
        exit 0
    }
    $result.skippedInVersion = $primary.manifest.skipped.Count
    $result.unrestorableRequiredCount = $primary.manifest.unrestorableRequiredCount
    $dirs = [Collections.Generic.SortedSet[string]]::new([StringComparer]::Ordinal)
    foreach ($dir in $primary.dirs) { [void]$dirs.Add($dir) }
    $restoreBuffers = $primary.buffers
    if ($VerifyCapturedSubset) {
        $restoreBuffers = [Collections.Generic.Dictionary[string,object]]::new($primary.buffers, [StringComparer]::Ordinal)
    }
    Add-Fallbacks $primary @($fallbacks | Sort-Object Name -Descending) $dirs
    $missing = [string[]]@(Get-Missing $primary.buffers $primary.manifest.skipped)
    [Array]::Sort($missing, [StringComparer]::Ordinal)
    $result.missingRequired = $missing.Count
    if ($ValidateOnly -and ($isPending -or $restrictFallbackNotes)) { $result.missingRequiredPaths = $missing }
    Assert-CompositeBudget $primary.buffers
    if ($VerifyCapturedSubset) {
        Assert-CompositeBudget $restoreBuffers
        if (-not $missing.Count -or ($missing -join '|') -cne ($primary.manifest.unrestorableRequired -join '|')) {
            Stop-Drill missingOrMismatch
        }
        $dirs.Clear()
        foreach ($dir in $primary.dirs) { [void]$dirs.Add($dir) }
        $result.fallbackSupplied = 0
    } elseif ($missing.Count) {
        throw [OperationCanceledException]::new('Required files are missing.')
    }

    if ($ValidateOnly) {
        $result.files = $primary.buffers.Count
        $result.dirs = $dirs.Count
        $result.verifiedHashes = $primary.buffers.Count
    } else {
        $parent = Join-Path $backup 'restore-tests'
        Assert-Directory $parent
        $rng = [Security.Cryptography.RNGCryptoServiceProvider]::new()
        try {
            $suffix = [byte[]]::new(8)
            $rng.GetBytes($suffix)
        } finally { $rng.Dispose() }
        $claimStamp = if ($isPending) { $primary.manifest.createdUtc } else { $stamp }
        $name = 'd-' + $claimStamp + '-' + [BitConverter]::ToString($suffix).Replace('-','').ToLowerInvariant()
        $target = Join-Path $parent $name
        if (Test-Path -LiteralPath $target) { Stop-Drill missingOrMismatch }
        if ($null -eq $journal) { $journal = Open-ClaimJournal $claimsPath ([IO.FileMode]::CreateNew) }
        Add-ClaimLine $journal "claim $name"
        $claim = $name
        $result.phase = 'C'
        $data = Join-Path $target 'data'
        if (-not [Ws3RestoreNative]::CreateNewDirectory($target)) { Stop-Drill missingOrMismatch }
        $ownedPath = $target
        [void][IO.Directory]::CreateDirectory($data)
        $expectedDirs = @($dirs)
        foreach ($dir in $expectedDirs) { [void][IO.Directory]::CreateDirectory((Join-Path $data $dir)) }
        foreach ($path in $restoreBuffers.Keys) {
            $file = Join-Path $data $path
            Assert-Directory ([IO.Path]::GetDirectoryName($file))
            $stream = [IO.File]::Open($file, 'CreateNew', 'Write', 'None')
            try {
                $bytes = $restoreBuffers[$path].data
                $stream.Write($bytes, 0, $bytes.Length)
            } finally { $stream.Dispose() }
        }

        $result.phase = 'W'
        $verified = Read-VerifiedTree $data $restoreBuffers $expectedDirs -OutputTree
        if (-not $VerifyCapturedSubset) { $result.missingRequired = @(Get-Missing $verified).Count }
        if ((-not $VerifyCapturedSubset -and $result.missingRequired) -or $result.missingOrMismatch -or
            $result.files -ne ($primary.manifest.fileCount + $result.fallbackSupplied) -or
            $result.verifiedHashes -ne $result.files -or -not $result.files) {
            throw [OperationCanceledException]::new('Restore output verification failed.')
        }
    }
    $result.exit = 0
} catch {
    if ($_.Exception -isnot [OperationCanceledException]) {
        $category = $_.Exception.Data['Ws3Counter']
        if ($category -cnotin 'reparse', 'altStreams') { $category = 'missingOrMismatch' }
        $result[$category]++
    }
} finally {
    try {
        if ($ownedPath -and (Test-Path -LiteralPath $ownedPath)) {
            if (-not (Test-Owned -Path $ownedPath -BackupRoot $backup -Claims @(Read-ClaimLines $journal))) {
                Stop-Drill missingOrMismatch
            }
            Remove-DrillTree $ownedPath
        }
        if ($claim) { Add-ClaimLine $journal "release $claim" }
    } catch {
        if ($_.Exception -isnot [OperationCanceledException]) { $result.missingOrMismatch++ }
        $result.exit = 9
    } finally {
        try { if ($journal) { $journal.Dispose() } }
        finally { if ($lock) { $lock.Dispose() } }
    }
}
$result | ConvertTo-Json -Compress
exit $result.exit
