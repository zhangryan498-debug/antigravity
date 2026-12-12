# WS3 r8 backup. The live approval pin remains unset pending reviewer approval.
# FixtureRoot is limited to an isolated WS3 fixture directory under the OS temp folder.
$ErrorActionPreference = 'Stop'
$utf8 = [Text.UTF8Encoding]::new($false, $true)
$process = [Diagnostics.Process]::GetCurrentProcess()
$now = [datetime]::UtcNow
$result = [ordered]@{
    runId = ('{0}-{1}' -f $PID, $process.StartTime.ToUniversalTime().Ticks)
    trigger = ''
    stamp = $now.ToString("yyyyMMdd'T'HHmmss'Z'", [Globalization.CultureInfo]::InvariantCulture)
    phase = 'R'; step = 'R0'; exit = 0
    published = 0; version = ''; refresh = $false; logWritten = 0; logMissing = 0; logWriteFailed = 0
    approvalInputInvalid = 0; capExceeded = 0; heldVersions = 0; heldOverdue = 0
    admissionFailures = 0; unknownWorkspaces = 0; deniedInScope = 0; offAllowlist = 0
    excludedDepth = [ordered]@{ threads = 0; other = 0 }
    sourceBodyOpens = 0; attempts = 0; skippedCount = 0; addedDuringRun = 0
    captureWrites = 0; foreignPending = 0; foreignDrill = 0
    pruned = 0; overdue = 0; pruneBlockedLastCopy = 0
    classCounts = [ordered]@{ standing = 0; notes = 0; logs = 0; team = 0 }
}

function Stop-Backup([int]$Code) {
    $result.exit = $Code
    throw [OperationCanceledException]::new('WS3 run stopped.')
}

function Assert-Entry($Entry) {
    if (($Entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        $Entry.Name -cmatch '[\\:\x00-\x1f]|[ .]$' -or $Entry.Name -in '.', '..') {
        Stop-Backup 8
    }
}

function Assert-Directory([string]$Path) {
    $directory = [IO.DirectoryInfo]::new($Path)
    $volume = [IO.DirectoryInfo]::new($directory.Root.FullName)
    if (-not (Test-Ws3DirectoryChain $directory $volume)) { Stop-Backup 8 }
}

function Assert-RegularFile([string]$Path) {
    Assert-Directory ([IO.Path]::GetDirectoryName($Path))
    $entry = Get-Item -LiteralPath $Path -Force
    Assert-Entry $entry
    if ($entry -isnot [IO.FileInfo]) { Stop-Backup 8 }
    $streams = @(Get-Item -LiteralPath $Path -Stream '*' -Force)
    if ($streams.Count -ne 1 -or $streams[0].Stream -cne ':$DATA') { Stop-Backup 8 }
}

function Assert-SourceDirectoryStreams([string]$Path) {
    $directory = [IO.DirectoryInfo]::new($Path)
    $sourceRoot = [IO.DirectoryInfo]::new($source).FullName
    while ($null -ne $directory) {
        if (-not [Ws3BackupNative]::DirectoryHasNoDataStreams($directory.FullName)) { Stop-Backup 8 }
        if ([string]::Equals($directory.FullName, $sourceRoot, [StringComparison]::OrdinalIgnoreCase)) { return }
        $directory = $directory.Parent
    }
    Stop-Backup 8
}

function Stop-BackupCapacity {
    $result.capExceeded++
    Stop-Backup 8
}

function Get-Inventory {
    $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $files = [Collections.Generic.List[string]]::new()
    $dirs = [Collections.Generic.List[string]]::new()
    $queue = [Collections.Generic.Queue[string]]::new()
    $counts = [ordered]@{ unknownWorkspaces = 0; deniedInScope = 0; offAllowlist = 0
        excludedDepth = [ordered]@{ threads = 0; other = 0 } }
    $walkEntries = 0
    $queue.Enqueue('')
    while ($queue.Count -gt 0) {
        $parent = $queue.Dequeue()
        $folder = if ($parent) { Join-Path $source $parent } else { $source }
        Assert-Directory $folder
        Assert-SourceDirectoryStreams $folder
        $entries = [IO.DirectoryInfo]::new($folder).EnumerateFileSystemInfos().GetEnumerator()
        try {
            while ($entries.MoveNext()) {
                if ($walkEntries -ge $ws3MaxInventoryWalkEntries) { Stop-BackupCapacity }
                $walkEntries++
                $entry = $entries.Current
                $path = if ($parent) { "$parent/$($entry.Name)" } else { $entry.Name }
                $inMemory = $parent.EndsWith('/memory', [StringComparison]::Ordinal) -or
                    $parent.EndsWith('/memory/log', [StringComparison]::Ordinal)
                if ($inMemory -or $path -imatch $allowedFile -or $path -imatch $allowedDir) {
                    Assert-Entry $entry
                    if ($seen.Count -ge $ws3MaxInventorySeenEntries) { Stop-BackupCapacity }
                    if (-not $seen.Add($path)) { Stop-Backup 8 }
                }
                if ($entry -is [IO.DirectoryInfo]) {
                    if ($parent -ceq 'workspaces' -and $entry.Name -cnotin $ids) {
                        $counts.unknownWorkspaces++
                        continue
                    }
                    if ([regex]::IsMatch($path, $deny)) {
                        if ($inMemory) { $counts.deniedInScope++ }
                    } elseif ([regex]::IsMatch($path, $allowedDir)) {
                        if ($dirs.Count -ge $ws3MaxAllowedDirs) { Stop-BackupCapacity }
                        $dirs.Add($path)
                        $queue.Enqueue($path)
                    } elseif ($inMemory) {
                        if ($parent.EndsWith('/memory') -and $entry.Name -ceq 'threads') {
                            $counts.excludedDepth.threads++
                        } else { $counts.excludedDepth.other++ }
                    }
                } elseif ([regex]::IsMatch($path, $deny)) {
                    if ($inMemory) { $counts.deniedInScope++ }
                } elseif ([regex]::IsMatch($path, $allowedFile)) {
                    if ($files.Count -ge $ws3HardMaxFiles) { Stop-BackupCapacity }
                    Assert-RegularFile $entry.FullName
                    $files.Add($path)
                } elseif ($inMemory) {
                    $counts.offAllowlist++
                }
            }
        } finally { $entries.Dispose() }
    }
    $files.Sort([StringComparer]::Ordinal)
    $dirs.Sort([StringComparer]::Ordinal)
    return @{ files = $files.ToArray(); dirs = $dirs.ToArray(); counts = $counts }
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
    if (-not [Ws3BackupNative]::IsJson($Text)) { throw 'Invalid JSON.' }
    if ($Text.Trim() -ceq 'null') { return ,$null }
    return ,((ConvertFrom-Json -InputObject ('{"value":' + $Text + '}')).value)
}

function Add-GateCounts($Totals, $Counts) {
    foreach ($key in $Counts.Keys) { $Totals[$key] += $Counts[$key] }
    if ($Counts.errors) { Stop-Backup 8 }
    if ($Counts.total) { Stop-Backup 2 }
}

function Get-SkipComparison($Entries) {
    foreach ($entry in $Entries) { "$($entry.path)|$($entry.reason)|$($entry.observedChange)|$($entry.presentAtEnd)" }
}

function Get-RequiredMissing([string[]]$Paths, [string[]]$Dirs) {
    foreach ($id in $ids) {
        if ("workspaces/$id/MEMORY.md" -cnotin $Paths) { "workspaces/$id/MEMORY.md" }
        if ("workspaces/$id/memory" -cnotin $Dirs) { "workspaces/$id/memory" }
    }
    if ('team-memory.json' -cnotin $Paths) { 'team-memory.json' }
    if (-not @($Paths | Where-Object { $_ -clike '*/memory/*' }).Count) { '<notes-any>' }
}

function Read-Source([string]$RelativePath, [long]$MaxBytes) {
    $path = Join-Path $source $RelativePath
    try {
        Assert-RegularFile $path
        Assert-SourceDirectoryStreams ([IO.Path]::GetDirectoryName($path))
        $stream = [IO.File]::Open($path, 'Open', 'Read', ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
    } catch {
        if ($result.exit) { throw }
        if ($_.CategoryInfo.Category -eq 'ObjectNotFound' -or
            $_.Exception.GetBaseException() -is [IO.FileNotFoundException] -or
            $_.Exception.GetBaseException() -is [IO.DirectoryNotFoundException]) { return @{ state = 'vanished' } }
        return @{ state = 'io' }
    }
    $result.sourceBodyOpens++
    try {
        $metadata = [Ws3BackupNative]::Describe($stream.SafeFileHandle)
        if ($metadata.Reparse) { Stop-Backup 8 }
        $read = Read-Ws3BoundedStream $stream $MaxBytes
        if (-not $read.ok) {
            if ($read.status -ceq 'capExceeded') { return @{ state = 'capExceeded' } }
            return @{ state = 'io' }
        }
        $bytes = $read.bytes
        return @{ state = 'ok'; data = $bytes; size = $bytes.LongLength; sha = Get-Digest $bytes
            identity = $metadata.Identity; modified = $metadata.LastWriteUtc; handleLength = $metadata.Length }
    } catch {
        if ($result.exit) { throw }
        return @{ state = 'io' }
    } finally { $stream.Dispose() }
}

function Test-SameRead($First, $Second) {
    return ([string]::Equals($First.sha, $Second.sha, [StringComparison]::OrdinalIgnoreCase) -and
        [string]::Equals($First.identity, $Second.identity, [StringComparison]::Ordinal) -and
        $First.handleLength -eq $Second.handleLength -and $First.modified -eq $Second.modified -and
        $First.size -eq $First.handleLength -and $Second.size -eq $Second.handleLength)
}

function Add-SourceObservation($Evidence, $Read) {
    if ($Read.state -cne 'ok') { return }
    $metadata = "$($Read.identity)|$($Read.modified.Ticks)|$($Read.handleLength)"
    if ($null -eq $Evidence.digest) { $Evidence.digest = $Read.sha; $Evidence.metadata = $metadata }
    if ($Evidence.digest -cne $Read.sha) { $Evidence.changed = $true }
    if ($Evidence.metadata -cne $metadata -or $Read.size -ne $Read.handleLength) { $Evidence.varied = $true }
}

function Get-Capture([string]$Path, [string]$Payload) {
    $parts = $Path.Split('/')
    $workspace = if ($parts.Length -gt 1) { $parts[1] } else { '' }
    $class = switch ($parts.Length) {
        1 { 'team' }
        3 { 'standing' }
        4 { 'notes' }
        5 { 'logs' }
    }
    $maxBytes = Get-Ws3ClassMaxBytes $policy $class
    $evidence = @{ digest = $null; metadata = $null; changed = $false; varied = $false }
    $target = if ($Payload) { Join-Path $Payload $Path }
    for ($attempt = 1; $attempt -le 3; $attempt++) {
        $result.attempts++
        $first = Read-Source $Path $maxBytes
        Add-SourceObservation $evidence $first
        if ($first.state -ceq 'capExceeded') { Stop-BackupCapacity }
        if ($first.state -eq 'vanished') { return @{ reason = 'vanished'; attempts = $attempt; observedChange = $evidence.changed } }
        if ($first.state -eq 'ok') {
            $stableFailure = 0
            $stage = $false
            try { $decoded = Get-Text $first.data } catch { $stableFailure = 8 }
            if (-not $stableFailure) {
                Add-GateCounts $result.gate (Test-ContentGate -Text $decoded)
                if ($Path -ceq 'team-memory.json') {
                    try { $json = Read-Json $decoded -TeamMemory } catch { $stableFailure = 3 }
                    if (-not $stableFailure) { Add-GateCounts $result.gate (Test-ContentGate -Json $json) }
                }
            }
            if (-not $stableFailure) {
                Assert-ContentAllowed $first.sha
                if ($capturedBytes + $first.size -gt $policy.limits.maxTotalBytes) { Stop-BackupCapacity }
                $stage = $true
            }
            if ($stage -and $Payload) {
                try {
                    [IO.File]::WriteAllBytes($target, $first.data)
                    $result.captureWrites++
                    Assert-RegularFile $target
                    $stream = [IO.File]::OpenRead($target)
                    try { $staged = Read-Ws3BoundedStream $stream $maxBytes }
                    finally { $stream.Dispose() }
                    if ($staged.status -ceq 'capExceeded') {
                        try { [IO.File]::Delete($target) }
                        finally { Stop-BackupCapacity }
                    }
                    if (-not $staged.ok) { Stop-Backup 8 }
                    $stagedDigest = Get-Digest $staged.bytes
                    if (-not [string]::Equals($stagedDigest, $first.sha, [StringComparison]::OrdinalIgnoreCase)) {
                        Stop-Backup 8
                    }
                } catch { Stop-Backup 8 }
            }
            $comparison = Read-Source $Path $maxBytes
            Add-SourceObservation $evidence $comparison
            if ($comparison.state -ceq 'capExceeded') {
                try { if ($stage -and $Payload) { [IO.File]::Delete($target) } }
                finally { Stop-BackupCapacity }
            }
            if ($comparison.state -eq 'vanished') {
                if ($stage -and $Payload) { [IO.File]::Delete($target) }
                return @{ reason = 'vanished'; attempts = $attempt; observedChange = $evidence.changed }
            }
            if ($comparison.state -eq 'ok') {
                $same = Test-SameRead $first $comparison
                if ($stableFailure -in 3, 8) {
                    $same = [string]::Equals($first.sha, $comparison.sha, [StringComparison]::OrdinalIgnoreCase)
                }
                if ($same -and $stableFailure) { Stop-Backup $stableFailure }
                if ($same) {
                    return @{ file = [ordered]@{ class = $class; workspace = $workspace
                        path = $Path; bytes = $first.size; sha256 = $first.sha
                        lastWriteUtc = $first.modified.ToString('o', [Globalization.CultureInfo]::InvariantCulture) } }
                }
            }
            if ($stage -and $Payload) { [IO.File]::Delete($target) }
        }
        if ($attempt -lt 3) { Start-Sleep -Milliseconds (500 * $attempt) }
    }
    $reason = if ($evidence.changed) { 'changing-after-3-attempts' }
              elseif ($evidence.varied) { 'metadata-unstable-after-3-attempts' }
              else { 'read-error-after-3-attempts' }
    return @{ reason = $reason; attempts = 3; observedChange = $evidence.changed }
}

function Add-NativeSupport {
    if ('Ws3BackupNative' -as [type]) { return }
    Add-Type -Language CSharp -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using Microsoft.Win32.SafeHandles;

public static class Ws3BackupNative {
    [StructLayout(LayoutKind.Sequential)]
    private struct FileInfo {
        public uint Attributes, CreationLow, CreationHigh, AccessLow, AccessHigh;
        public uint WriteLow, WriteHigh, Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
    }
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetFileInformationByHandle(SafeFileHandle handle, out FileInfo info);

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

    public sealed class Metadata {
        public bool Reparse;
        public long Length;
        public string Identity;
        public DateTime LastWriteUtc;
    }

    public static Metadata Describe(SafeFileHandle handle) {
        FileInfo info;
        if (!GetFileInformationByHandle(handle, out info))
            throw new IOException("Could not read source handle metadata.");
        return new Metadata {
            Reparse = (info.Attributes & 0x400) != 0,
            Length = ((long)info.SizeHigh << 32) | info.SizeLow,
            Identity = String.Format("{0}:{1}:{2}", info.Volume, info.IndexHigh, info.IndexLow),
            LastWriteUtc = DateTime.FromFileTimeUtc(((long)info.WriteHigh << 32) | info.WriteLow)
        };
    }

    private static readonly Regex Token = new Regex(
        @"\G[ \t\r\n]*(?:""(?:[^""\\\x00-\x1F]|\\(?:[""\\/bfnrt]|u[0-9a-fA-F]{4}))*""|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|true|false|null|[{}\[\]:,])",
        RegexOptions.CultureInvariant, TimeSpan.FromSeconds(2));
    private static readonly Regex Escape = new Regex(@"\\(u[0-9a-fA-F]{4}|.)");

    private static string DecodeName(string token) {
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
        private int next;
        private string token;

        internal JsonReader(string value) { text = value; Advance(); }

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

        private bool Value(int depth) {
            if (depth > 100 || token.Length == 0) return false;
            bool members = Take("{");
            if (members || Take("[")) {
                var names = members ? new HashSet<string>(StringComparer.OrdinalIgnoreCase) : null;
                string close = members ? "}" : "]";
                if (Take(close)) return true;
                do {
                    if (members) {
                        if (!token.StartsWith("\"", StringComparison.Ordinal) || !names.Add(DecodeName(token))) return false;
                        Advance();
                        if (!Take(":")) return false;
                    }
                    if (!Value(depth + 1)) return false;
                } while (Take(","));
                return Take(close);
            }
            if (token == "}" || token == "]" || token == ":" || token == ",") return false;
            Advance();
            return true;
        }

        internal bool Complete() {
            return Value(0) && token.Length == 0 && text.Substring(next).Trim(' ', '\t', '\r', '\n').Length == 0;
        }
    }

    public static bool IsJson(string text) { return new JsonReader(text).Complete(); }
}
'@
}

function Write-Ws3Line([string]$Path, [string]$Line) {
    Assert-Directory ([IO.Path]::GetDirectoryName($Path))
    if (Test-Path -LiteralPath $Path) { Assert-RegularFile $Path }
    $stream = [IO.File]::Open($Path, 'OpenOrCreate', 'Write', 'Read')
    try {
        $start = $stream.Length
        $stream.Position = $start
        try {
            $bytes = $utf8.GetBytes($Line + [char]10)
            $stream.Write($bytes, 0, $bytes.Length)
            $stream.Flush($true)
        } catch {
            $stream.SetLength($start)
            $stream.Flush($true)
            throw
        }
    } finally { $stream.Dispose() }
}

function Remove-Ws3OwnedTree([string]$Path) {
    Assert-Directory $Path
    foreach ($entry in Get-ChildItem -LiteralPath $Path -Force) {
        Assert-Entry $entry
        if ($entry -is [IO.DirectoryInfo]) {
            Remove-Ws3OwnedTree $entry.FullName
        } else {
            [IO.File]::Delete($entry.FullName)
        }
    }
    [IO.Directory]::Delete($Path, $false)
}

function Assert-ContentAllowed([string]$Sha256) {
    if (Test-Ws3DigestDenied $policy $Sha256) {
        $result.admissionFailures++
        Stop-Backup 2
    }
}

function Merge-Ws3ChildFault($Receipt) {
    if ($Receipt.parentMerged) { return }
    $Receipt.parentMerged = $true
    if ([int]$Receipt.approvalInputInvalid -gt 0) { $result.approvalInputInvalid = 1 }
    foreach ($counter in 'admissionFailures', 'capExceeded') {
        $result[$counter] += [int]$Receipt.$counter
    }
    foreach ($counter in 'reparse', 'altStreams') {
        if ($Receipt.$counter) { $result[$counter] += [int]$Receipt.$counter }
    }
}

function Test-Ws3ChildFault($Receipt) {
    foreach ($flag in 'approvalInputInvalid', 'capExceeded', 'admissionFailures', 'versionHeld',
            'reparse', 'altStreams', 'unlisted', 'excludedPaths', 'offAllowlist',
            'contentHits', 'contentErrors', 'missingOrMismatch') {
        if ([int]$Receipt.$flag -gt 0) { return $true }
    }
    return $false
}


function Invoke-Ws3Drill([string]$VersionPath, [string[]]$Fallbacks, [switch]$ValidateOnly,
    [switch]$ReadHistory, [switch]$VerifyCapturedSubset, [switch]$PrePrune) {
    $scope = @{}
    if ($PrePrune) { $scope.EligibleFallbackNotePaths = [string[]]$fallbackNotePaths }
    if ($hasFixture) {
        $scope.FixtureRoot = $fixture
        $scope.FixtureApprovalSha256 = $approvalPin
    }
    $receipt = & $drillScript -RunLock $runLease -Version $VersionPath `
        -FallbackVersions $Fallbacks -ValidateOnly:$ValidateOnly -ReadHistory:$ReadHistory `
        -VerifyCapturedSubset:$VerifyCapturedSubset -ExpectedParentApprovalSha256 $snapshot.Sha256 @scope
    $code = $LASTEXITCODE
    $parsed = Read-Json $receipt
    if ($null -eq $parsed -or $code -ne $parsed.exit) { Stop-Backup 9 }
    Add-Member -InputObject $parsed -NotePropertyName parentMerged -NotePropertyValue $false -Force
    if ($parsed.approvalInputInvalid -gt 0) {
        Merge-Ws3ChildFault $parsed
        Stop-Backup 9
    }
    return $parsed
}

function Stop-InvalidVersion([string]$Stamp, $Receipt) {
    Merge-Ws3ChildFault $Receipt
    $result.pruneInvalidStamp = $Stamp
    $result.pruneInvalidCheck = 'missingOrMismatch'
    foreach ($check in 'reparse', 'altStreams', 'unlisted', 'excludedPaths', 'offAllowlist',
            'contentHits', 'contentErrors', 'admissionFailures', 'capExceeded') {
        if ($Receipt.$check) {
            $result.pruneInvalidCheck = $check
            break
        }
    }
    Stop-Backup 9
}

$drillScript = [IO.Path]::Combine($PSScriptRoot, 'Restore-Drill.ps1')
$runLease = $null
$stagePath = $null
$stageName = $null
$claimsPath = $null
$skips = [Collections.Generic.List[object]]::new()
$captured = [Collections.Generic.List[object]]::new()
try {
    $options = @{}
    for ($index = 0; $index -lt $args.Count; $index++) {
        $option = [string]$args[$index]
        if ($options.ContainsKey($option)) { Stop-Backup 1 }
        switch ($option) {
            { $_ -in '-DryRun', '-NamesOnly' } { $options[$option] = $true }
            { $_ -in '-Trigger', '-FixtureRoot', '-NowUtc', '-FixtureApprovalSha256' } {
                if (++$index -ge $args.Count -or [string]::IsNullOrWhiteSpace([string]$args[$index]) -or
                    ([string]$args[$index]).StartsWith('-')) { Stop-Backup 1 }
                $options[$option] = [string]$args[$index]
            }
            default { Stop-Backup 1 }
        }
    }
    $dry = $options.ContainsKey('-DryRun')
    $names = $options.ContainsKey('-NamesOnly')
    $fixture = $options['-FixtureRoot']
    $trigger = $options['-Trigger']
    $hasTrigger = $options.ContainsKey('-Trigger')
    $hasFixture = $options.ContainsKey('-FixtureRoot')
    if (($names -and -not $dry) -or ($hasTrigger -and $trigger -cnotin 'manual', 'scheduled') -or
        (-not $dry -and -not $hasTrigger) -or
        (-not $hasFixture -and ($options.ContainsKey('-NowUtc') -or $options.ContainsKey('-FixtureApprovalSha256')))) { Stop-Backup 1 }
    if ($hasTrigger) { $result.trigger = $trigger }
    if ($options.ContainsKey('-NowUtc')) {
        $now = [datetime]::ParseExact($options['-NowUtc'], "yyyy-MM-ddTHH:mm:ss'Z'",
            [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal -bor
            [Globalization.DateTimeStyles]::AssumeUniversal)
    }
    $result.stamp = $now.ToString("yyyyMMdd'T'HHmmss'Z'", [Globalization.CultureInfo]::InvariantCulture)
    if ($dry) { $result.guard5 = 'notEvaluated' }
    . (Join-Path $PSScriptRoot 'WS3-Gates.ps1')
    $result.gate = Test-ContentGate -Text ''
    if ($hasFixture) {
        $fixture = [IO.Path]::GetFullPath($fixture).TrimEnd('\')
        $temp = [IO.Path]::Combine([Environment]::GetFolderPath('LocalApplicationData'), 'Temp')
        if ([IO.Path]::GetDirectoryName($fixture) -ine $temp -or
            [IO.Path]::GetFileName($fixture) -cnotmatch '\Aws3-backup-fixture-[a-f0-9]{32}\z' -or
            [IO.DriveInfo]::new([IO.Path]::GetPathRoot($fixture)).DriveType -ne [IO.DriveType]::Fixed) { Stop-Backup 1 }
        Assert-Directory $fixture
        $source = Join-Path $fixture 'source'
        $backup = Join-Path $fixture 'backup'
        $approvalPath = Join-Path $fixture 'approvals.json'
        $approvalPin = $options['-FixtureApprovalSha256']
    } else {
        $source = [IO.Path]::Combine([Environment]::GetFolderPath('UserProfile'), '.openmausbot')
        $backup = 'D:\omb-memory-backup'
        $approvalPath = $ws3LiveApprovalPath
        $approvalPin = $ws3LiveApprovalSha256
    }

    $result.step = 'R1'
    Add-NativeSupport
    $inventory = Get-Inventory
    foreach ($key in $inventory.counts.Keys) { $result[$key] = $inventory.counts[$key] }
    $result.candidateFiles = $inventory.files.Count
    $result.candidateDirs = $inventory.dirs.Count

    $result.step = 'R2'
    $observedApprovalDigest = $null
    try {
        $snapshot = Read-Ws3ApprovalSnapshot -Path $approvalPath -ExpectedDigest $approvalPin -SourceRoot $source -BackupRoot $backup -ObservedDigest ([ref]$observedApprovalDigest)
        $policy = Read-Ws3ApprovalPolicy $snapshot.Bytes
    } catch {
        $result.approvalInputInvalid = 1
        $result.admissionFailures++
        Stop-Backup 8
    } finally {
        if ($observedApprovalDigest) { $result.approvalSha256 = $observedApprovalDigest }
    }
    foreach ($path in ($inventory.files + $inventory.dirs)) {
        Add-GateCounts $result.gate (Test-ContentGate -Text $path)
    }
    foreach ($path in $inventory.dirs) {
        if (-not (Test-Ws3PathInFixedScope -Path $path -Directory)) {
            $result.admissionFailures++
            Stop-Backup 2
        }
    }
    foreach ($path in $inventory.files) {
        if (-not (Test-Ws3PathInFixedScope $path)) {
            $result.admissionFailures++
            Stop-Backup 2
        }
    }
    if ($inventory.files.Count -gt $policy.limits.maxFiles) { Stop-BackupCapacity }

    $result.step = 'R3'
    if (@(Get-RequiredMissing $inventory.files $inventory.dirs).Count) { Stop-Backup 3 }

    if (-not $names) {
        $payload = ''
        if (-not $dry) {
            $result.phase = 'W'
            $result.step = 'W1'
            try {
                $lockPath = [IO.Path]::Combine($backup, 'run.lock')
                $runLease = Open-Ws3RunLockLease -BackupRoot $backup -Create
            } catch {
                if ($_.Exception.Data['Ws3Counter']) { Stop-Backup 8 }
                Stop-Backup 4
            }

            $result.step = 'W2'
            $claimsPath = Join-Path $backup 'claims.log'
            if (Test-Path -LiteralPath $claimsPath) { Assert-RegularFile $claimsPath }
            $claimLines = if ([IO.File]::Exists($claimsPath)) { [IO.File]::ReadAllLines($claimsPath, $utf8) }
            $openClaims = [Collections.Generic.Dictionary[string,int]]::new([StringComparer]::Ordinal)
            foreach ($line in $claimLines) {
                if ($line -cnotmatch '\A(claim|release) ([pd]-\d{8}T\d{6}Z-[a-f0-9]{16})\z') { throw 'Invalid claims log.' }
                $delta = if ($Matches[1] -ceq 'claim') { 1 } else { -1 }
                $name = $Matches[2]
                if (-not $openClaims.ContainsKey($name)) { $openClaims[$name] = 0 }
                $openClaims[$name] += $delta
                if ($openClaims[$name] -lt 0) { throw 'Invalid claim balance.' }
            }
            foreach ($folder in 'pending', 'restore-tests', 'versions') {
                $directoryPath = Join-Path $backup $folder
                if (Test-Path -LiteralPath $directoryPath) { Assert-Directory $directoryPath }
                [void][IO.Directory]::CreateDirectory($directoryPath)
                Assert-Directory $directoryPath
            }
            foreach ($folder in 'pending', 'restore-tests') {
                $countKey = if ($folder -ceq 'pending') { 'foreignPending' } else { 'foreignDrill' }
                foreach ($entry in Get-ChildItem -LiteralPath (Join-Path $backup $folder) -Force) {
                    if (Test-Owned $entry.FullName $backup $claimLines) {
                        Remove-Ws3OwnedTree $entry.FullName
                        Write-Ws3Line $claimsPath "release $($entry.Name)"
                        $openClaims[$entry.Name]--
                    } else { $result[$countKey]++ }
                }
            }
            foreach ($entry in $openClaims.GetEnumerator()) {
                if ($entry.Value -le 0) { continue }
                $folder = if ($entry.Key.StartsWith('p-')) { 'pending' } else { 'restore-tests' }
                if (-not (Test-Path -LiteralPath (Join-Path (Join-Path $backup $folder) $entry.Key))) {
                    for ($count = 0; $count -lt $entry.Value; $count++) { Write-Ws3Line $claimsPath "release $($entry.Key)" }
                }
            }

            $result.step = 'W3'
            $random = [Security.Cryptography.RNGCryptoServiceProvider]::new()
            try {
                $suffix = [byte[]]::new(8)
                $random.GetBytes($suffix)
            } finally { $random.Dispose() }
            $stageName = 'p-' + $result.stamp + '-' + [BitConverter]::ToString($suffix).Replace('-', '').ToLowerInvariant()
            $candidateStage = Join-Path (Join-Path $backup 'pending') $stageName
            if (Test-Path -LiteralPath $candidateStage) { throw 'Staging name already exists.' }
            Write-Ws3Line $claimsPath "claim $stageName"
            if (-not [Ws3RestoreNative]::CreateNewDirectory($candidateStage)) {
                Write-Ws3Line $claimsPath "release $stageName"
                Stop-Backup 1
            }
            $stagePath = $candidateStage
            $payload = Join-Path $stagePath 'payload'
            [void][IO.Directory]::CreateDirectory($payload)
            foreach ($path in $inventory.dirs) { [void][IO.Directory]::CreateDirectory((Join-Path $payload $path)) }
        }
        $result.step = if ($dry) { 'R4' } else { 'W4' }
        [long]$capturedBytes = 0
        foreach ($path in $inventory.files) {
            $capture = Get-Capture $path $payload
            if ($capture.file) {
                $capturedBytes += $capture.file.bytes
                $captured.Add($capture.file)
                $result.classCounts[$capture.file.class]++
            } else {
                $skips.Add([ordered]@{ path = $path; reason = $capture.reason; attempts = $capture.attempts
                    observedChange = $capture.observedChange; presentAtEnd = $capture.reason -cne 'vanished' })
                $result.skippedCount++
            }
        }
        if (-not $dry) {
            $late = Get-Inventory
            $originalPaths = [Collections.Generic.HashSet[string]]::new([string[]]$inventory.files, [StringComparer]::Ordinal)
            $latePaths = [Collections.Generic.HashSet[string]]::new([string[]]$late.files, [StringComparer]::Ordinal)
            $result.addedDuringRun = @($late.files | Where-Object { -not $originalPaths.Contains($_) }).Count
            # These names passed R2 and the same ordinal paths passed R1 structure checks again at C7.
            foreach ($skip in $skips) {
                $skip.presentAtEnd = $latePaths.Contains($skip.path)
                if (-not $skip.presentAtEnd -and $skip.reason -cne 'vanished') { $skip.reason = 'vanished-at-final-listing' }
            }
            $fallbackNotePaths = @($skips | Where-Object { $_.reason -ceq 'changing-after-3-attempts' -and $_.path -clike '*/memory/*' } | ForEach-Object path)
            $result.step = 'W5'
        }
        $present = @($captured | ForEach-Object { $_.path }) +
            @($skips | Where-Object { $_.presentAtEnd } | ForEach-Object { $_.path })
        if (@(Get-RequiredMissing $present $inventory.dirs).Count) { Stop-Backup 3 }
        if ($captured.Count -eq 0) { Stop-Backup 5 }
        if (-not $dry) {
            $versionsPath = Join-Path $backup 'versions'
            Assert-Directory $versionsPath
            $stampFormat = "yyyyMMdd'T'HHmmss'Z'"
            $culture = [Globalization.CultureInfo]::InvariantCulture
            $versions = @(foreach ($entry in (Get-ChildItem -LiteralPath $versionsPath -Directory -Force |
                        Where-Object Name -CMatch '\A[0-9]{8}T[0-9]{6}Z\z' | Sort-Object Name -Descending)) {
                $created = [datetime]::MinValue
                if (-not [datetime]::TryParseExact($entry.Name, $stampFormat, $culture,
                        [Globalization.DateTimeStyles]::None, [ref]$created)) { continue }
                $age = $now - $created
                if (-not ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -and
                    -not (Test-Path -LiteralPath (Join-Path $entry.FullName 'manifest.json'))) { continue }
                $verified = Invoke-Ws3Drill $entry.FullName -ValidateOnly -ReadHistory
                if ([int]$verified.versionHeld -gt 0) {
                    $result.heldVersions++
                    if ($age.TotalDays -gt 30) { $result.heldOverdue++ }
                    continue
                }
                if ($age.TotalDays -gt 30) { $result.overdue++ }
                [pscustomobject]@{ stamp = $entry.Name; path = $entry.FullName; age = $age; validation = $verified }
            })
            $history = @(foreach ($version in $versions) {
                if ($version.validation.exit -eq 0) { @{ path = $version.path; manifest = $version.validation.manifest } }
            })
            $previous = $null
            if ($history.Count) {
                $previous = $history[0].manifest
                $previousPaths = @($previous.files.path) + @($previous.skipped |
                    Where-Object { $_.presentAtEnd } | ForEach-Object path)
                $notes = @($present -clike '*/memory/*').Count
                $previousNotes = @($previousPaths -clike '*/memory/*').Count
                if (2 * $present.Count -lt $previousPaths.Count -or 2 * $notes -lt $previousNotes) { Stop-Backup 3 }
                $currentPaths = @($captured | ForEach-Object path) + @($skips | ForEach-Object path)
                $result.removedSincePrevious = @($previous.files | Where-Object { $_.path -cnotin $currentPaths }).Count
            }

            $result.step = 'W6'
            $missing = [Collections.Generic.List[string]]::new()
            foreach ($need in (Get-RequiredMissing @($captured | ForEach-Object path) $inventory.dirs)) {
                $eligible = if ($need -ceq '<notes-any>') { $fallbackNotePaths } elseif ($need -cin @($skips | Where-Object reason -CEQ 'changing-after-3-attempts' | ForEach-Object path)) { $need }
                $found = $false
                foreach ($prior in $history) {
                    if (@($prior.manifest.files | Where-Object { $_.path -cin $eligible }).Count) {
                        $found = $true
                        break
                    }
                }
                if (-not $found) {
                    if ($need -ceq '<notes-any>') {
                        foreach ($entry in $skips) {
                            if ($entry.presentAtEnd -and $entry.path -clike '*/memory/*') { $missing.Add($entry.path) }
                        }
                    } else { $missing.Add($need) }
                }
            }
            $missing.Sort([StringComparer]::Ordinal)
            $result.unrestorableRequired = $missing.ToArray()
            $result.unrestorableRequiredCount = $missing.Count
            $fileSet = @($captured | ForEach-Object { "$($_.path)|$($_.sha256)" })
            $priorSet = @($previous.files | Where-Object { $null -ne $_ } |
                ForEach-Object { "$($_.path)|$($_.sha256.ToLowerInvariant())" })
            $changed = -not $previous -or ($fileSet -join "`n") -cne ($priorSet -join "`n") -or
                -not (Test-DirSet -Walked $inventory.dirs -Expected $previous.dirs) -or
                ((Get-SkipComparison $skips) -join "`n") -cne ((Get-SkipComparison $previous.skipped) -join "`n") -or
                ($missing -join "`n") -cne ($previous.unrestorableRequired -join "`n") -or
                ($fallbackNotePaths -join "`n") -cne ($previous.fallbackNotePaths -join "`n")
            $result.refresh = -not $changed -and $previous.createdUtc -clt $now.AddDays(-29).ToString(
                "yyyyMMdd'T'HHmmss'Z'", [Globalization.CultureInfo]::InvariantCulture)

            if ($changed -or $result.refresh) {
                $result.step = 'W7'
                if (($captured.Count + $skips.Count) -gt $policy.limits.maxFiles) { Stop-BackupCapacity }
                foreach ($dir in $inventory.dirs) {
                    if (-not (Test-Ws3PathInFixedScope -Path $dir -Directory)) {
                        $result.admissionFailures++
                        Stop-Backup 2
                    }
                }
                if (-not (Test-DirSet -Walked $inventory.dirs -Expected $inventory.dirs)) {
                    $result.admissionFailures++
                    Stop-Backup 2
                }
                $perWorkspace = [ordered]@{}
                foreach ($id in $ids) { $perWorkspace[$id] = [ordered]@{ standing = 0; notes = 0; logs = 0 } }
                [long]$manifestTotalBytes = 0
                $manifestFiles = @(foreach ($file in $captured) {
                    $slash = $file.path.LastIndexOf('/')
                    if (-not (Test-Ws3PathInFixedScope $file.path) -or
                        ($slash -ge 0 -and $file.path.Substring(0, $slash) -cnotin $inventory.dirs)) {
                        $result.admissionFailures++
                        Stop-Backup 2
                    }
                    Assert-ContentAllowed $file.sha256
                    $classLimit = Get-Ws3ClassMaxBytes $policy $file.class
                    if ([long]$file.bytes -lt 0 -or [long]$file.bytes -gt $classLimit) { Stop-BackupCapacity }
                    $manifestTotalBytes += [long]$file.bytes
                    if ($manifestTotalBytes -gt $policy.limits.maxTotalBytes) { Stop-BackupCapacity }
                    if ($file.workspace) { $perWorkspace[$file.workspace][$file.class]++ }
                    [ordered]@{ path = $file.path; bytes = $file.bytes; sha256 = $file.sha256; lastWriteUtc = $file.lastWriteUtc }
                })
                foreach ($skipRecord in $skips) {
                    $slash = $skipRecord.path.LastIndexOf('/')
                    if (-not (Test-Ws3PathInFixedScope $skipRecord.path) -or
                        ($slash -ge 0 -and $skipRecord.path.Substring(0, $slash) -cnotin $inventory.dirs)) {
                        $result.admissionFailures++
                        Stop-Backup 2
                    }
                }
                $manifestGate = [ordered]@{}
                foreach ($key in $result.gate.Keys) { $manifestGate[$key] = $result.gate[$key] }
                foreach ($key in 'deniedInScope', 'offAllowlist', 'unknownWorkspaces', 'excludedDepth') {
                    $manifestGate[$key] = $result[$key]
                }
                $manifest = [ordered]@{
                    schema = 4; createdUtc = $result.stamp; runId = $result.runId; trigger = $trigger
                    approvalSha256 = $snapshot.Sha256
                    refresh = $result.refresh; fileCount = $captured.Count; classCounts = $result.classCounts
                    perWorkspace = $perWorkspace; gate = $manifestGate; dirs = $inventory.dirs
                    files = $manifestFiles; skipped = $skips.ToArray(); fallbackNotePaths = $fallbackNotePaths
                    unrestorableRequiredCount = $missing.Count; unrestorableRequired = $missing.ToArray()
                    addedDuringRun = $result.addedDuringRun
                }
                $manifestText = (ConvertTo-Json -InputObject $manifest -Depth 12 -Compress) + "`n"
                $manifestBytes = $utf8.GetBytes($manifestText)
                if ($manifestBytes.LongLength -gt $policy.limits.maxManifestBytes) { Stop-BackupCapacity }
                $parsedManifest = Read-Json $manifestText
                $result.manifestGate = Test-ContentGate -Text ''
                Add-GateCounts $result.manifestGate (Test-ContentGate -Text $manifestText)
                Add-GateCounts $result.manifestGate (Test-ContentGate -Json $parsedManifest)
                $manifestHash = Get-Digest $manifestBytes
                $manifestPath = Join-Path $stagePath 'manifest.json'
                $stream = [IO.File]::Open($manifestPath, 'CreateNew', 'Write', 'None')
                try { $stream.Write($manifestBytes, 0, $manifestBytes.Length) } finally { $stream.Dispose() }
                Assert-RegularFile $manifestPath
                $manifestStream = [IO.File]::Open($manifestPath, 'Open', 'Read', [IO.FileShare]::ReadWrite)
                try { $writtenManifest = Read-Ws3BoundedStream $manifestStream $policy.limits.maxManifestBytes }
                finally { $manifestStream.Dispose() }
                if ($writtenManifest.status -ceq 'capExceeded') { Stop-BackupCapacity }
                if (-not $writtenManifest.ok -or (Get-Digest $writtenManifest.bytes) -cne $manifestHash) { Stop-Backup 8 }

                $result.step = 'W8'
                [long]$w8Remaining = $policy.limits.maxTotalBytes
                try {
                    Get-Ws3TreeEntries ([IO.DirectoryInfo]::new($payload)) -Payload -MaxFiles $policy.limits.maxFiles | ForEach-Object {
                        $entry = $_
                        if ($entry -is [IO.DirectoryInfo]) { return }
                        Assert-RegularFile $entry.FullName
                        $path = $entry.FullName.Substring($payload.Length + 1).Replace('\', '/')
                        $w8Class = switch ($path.Split('/').Length) {
                            1 { 'team' }
                            3 { 'standing' }
                            4 { 'notes' }
                            5 { 'logs' }
                            default { throw 'Invalid staged payload class.' }
                        }
                        $w8ClassMax = Get-Ws3ClassMaxBytes $policy $w8Class
                        $w8MaxBytes = [long][Math]::Min($w8Remaining, [long]$w8ClassMax)
                        $stagedStream = [IO.File]::Open($entry.FullName, 'Open', 'Read', [IO.FileShare]::ReadWrite)
                        try { $stagedRead = Read-Ws3BoundedStream $stagedStream $w8MaxBytes }
                        finally { $stagedStream.Dispose() }
                        if ($stagedRead.status -ceq 'capExceeded') { Stop-BackupCapacity }
                        if (-not $stagedRead.ok) { Stop-Backup 9 }
                        $bytes = $stagedRead.bytes
                        $w8Remaining -= $bytes.LongLength
                        $text = Get-Text $bytes
                        Add-GateCounts $result.gate (Test-ContentGate -Text $text)
                        if ($path -ceq 'team-memory.json') { Add-GateCounts $result.gate (Test-ContentGate -Json (Read-Json $text -TeamMemory)) }
                        Assert-ContentAllowed (Get-Digest $bytes)
                    }
                } catch {
                    if ($result.exit) { throw }
                    if ($_.Exception.Data['Ws3Counter'] -ceq 'capExceeded' -or
                        ($null -ne $_.Exception.InnerException -and $_.Exception.InnerException.Data['Ws3Counter'] -ceq 'capExceeded')) {
                        Stop-BackupCapacity
                    }
                    throw
                }
                $reconcile = Test-PublishSet -Source @{ files = $captured; dirs = $inventory.dirs } -Skipped $skips `
                    -Manifest $parsedManifest -Staged $stagePath -Policy $policy
                if (-not $reconcile.ok) {
                    if ($reconcile.reason -ceq 'capExceeded') { Stop-BackupCapacity }
                    Stop-Backup 9
                }

                $result.step = 'W9'
                $fallbacks = @($history | ForEach-Object { $_.path })
                if ($missing.Count) {
                    $validation = Invoke-Ws3Drill $stagePath $fallbacks -ValidateOnly
                    if ((Test-Ws3ChildFault $validation) -or
                        $validation.exit -ne 9 -or $validation.phase -cne 'V' -or
                        $validation.missingRequired -ne $missing.Count -or
                        ($validation.missingRequiredPaths -join "`n") -cne ($missing -join "`n")) {
                        Merge-Ws3ChildFault $validation
                        Stop-Backup 9
                    }
                }
                $receipt = Invoke-Ws3Drill $stagePath $fallbacks -VerifyCapturedSubset:($missing.Count -gt 0)
                if ((Test-Ws3ChildFault $receipt) -or
                    $receipt.exit -ne 0 -or $receipt.phase -cne 'W' -or
                    $receipt.missingRequired -ne $missing.Count -or
                    $receipt.verifiedHashes -ne ($captured.Count + $receipt.fallbackSupplied)) {
                    Merge-Ws3ChildFault $receipt
                    Stop-Backup 9
                }
                $result.drillVerifiedHashes = $receipt.verifiedHashes
                $result.fallbackSupplied = $receipt.fallbackSupplied
                $preCommitManifest = $null
                try {
                    Assert-RegularFile $manifestPath
                    Assert-RegularFile $claimsPath
                    Assert-Directory $versionsPath
                    $manifestStream = [IO.File]::Open($manifestPath, 'Open', 'Read', [IO.FileShare]::ReadWrite)
                    try { $preCommitManifest = Read-Ws3BoundedStream $manifestStream $policy.limits.maxManifestBytes }
                    finally { $manifestStream.Dispose() }
                } catch {
                    $result.exit = 0
                    Stop-Backup 9
                }
                if ($preCommitManifest.status -ceq 'capExceeded') { Stop-BackupCapacity }
                try {
                    if (-not $preCommitManifest.ok -or
                        (Get-Digest $preCommitManifest.bytes) -cne $manifestHash -or
                        -not $runLease.IsCurrent($lockPath) -or
                        -not (Test-Owned $stagePath $backup ([IO.File]::ReadAllLines($claimsPath, $utf8)))) {
                        Stop-Backup 9
                    }
                } catch { Stop-Backup 9 }
                $result.step = 'W10'
                [IO.Directory]::Move($stagePath, (Join-Path $versionsPath $result.stamp))
                $result.published = 1
                $result.version = $result.stamp
                $result.manifestSha256 = $manifestHash
                $stagePath = $null
                $result.phase = 'P'
                $result.step = 'P1'
                try { Write-Ws3Line $claimsPath "release $stageName" } catch { Stop-Backup 1 }
            } else {
                if (-not (Test-Owned $stagePath $backup ([IO.File]::ReadAllLines($claimsPath, $utf8)))) { Stop-Backup 9 }
                Remove-Ws3OwnedTree $stagePath
                Write-Ws3Line $claimsPath "release $stageName"
                $stagePath = $null
            }
            $result.phase = 'P'
            $result.step = 'P2'
            if ($result.published) {
                $versions = @($versions + [pscustomobject]@{
                    stamp = $result.stamp; path = (Join-Path $versionsPath $result.stamp)
                    age = [timespan]::Zero; validation = @{ exit = 0 }
                } | Sort-Object stamp -Descending)
            }
            $newest = $versions | Where-Object { $_.validation.exit -eq 0 } | Select-Object -First 1
            if ($null -eq $newest) { Stop-Backup 9 }
            $daily = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
            $kept = [Collections.Generic.List[string]]::new()
            $expired = @(foreach ($version in $versions) {
                if ($version.age.TotalDays -gt 30) {
                    if ($version.validation.exit -ne 0) { Stop-InvalidVersion $version.stamp $version.validation }
                    $version
                } elseif ($version.validation.exit -eq 0) {
                    if ($version.age.TotalDays -le 7 -or $daily.Add($version.stamp.Substring(0, 8))) {
                        if ($version.stamp -cne $newest.stamp) { $kept.Add($version.path) }
                    } else {
                        $version
                    }
                }
            })
            foreach ($candidate in $expired) {
                $validation = Invoke-Ws3Drill $candidate.path -ValidateOnly -ReadHistory
                if ($validation.exit -ne 0) { Stop-InvalidVersion $candidate.stamp $validation }
            }

            $validation = Invoke-Ws3Drill $newest.path $kept.ToArray() -ValidateOnly -PrePrune
            if ($validation.exit -ne 0) {
                if ((Test-Ws3ChildFault $validation) -or $validation.exit -ne 9 -or
                    $validation.phase -cne 'V' -or -not $validation.missingRequiredPaths -or
                    $validation.missingRequired -ne @($validation.missingRequiredPaths).Count) {
                    Merge-Ws3ChildFault $validation
                    Stop-Backup 9
                }
                $allFallbacks = $kept.ToArray() + @($expired | ForEach-Object path)
                $allCopies = if ($expired.Count) {
                    Invoke-Ws3Drill $newest.path $allFallbacks -ValidateOnly -PrePrune
                } else { $validation }
                if ((Test-Ws3ChildFault $allCopies) -or ($allCopies.exit -ne 0 -and
                    ($allCopies.exit -ne 9 -or $allCopies.phase -cne 'V' -or
                     -not $allCopies.missingRequiredPaths -or
                     $allCopies.missingRequired -ne @($allCopies.missingRequiredPaths).Count))) {
                    Merge-Ws3ChildFault $allCopies
                    Stop-Backup 9
                }
                if ($allCopies.missingRequired -lt $validation.missingRequired) {
                    $result.pruneBlockedLastCopy = 1
                    Stop-Backup 9
                }
                if ($result.heldVersions -gt 0 -or
                    ($allCopies.missingRequiredPaths -join '|') -cne ($result.unrestorableRequired -join '|')) {
                    Stop-Backup 9
                }
                Stop-Backup 6
            }

            $runsPath = Join-Path $backup 'runs.log'
            foreach ($candidate in $expired) {
                try {
                    if (-not $runLease.IsCurrent($lockPath)) { Stop-Backup 1 }
                    Remove-Ws3OwnedTree $candidate.path
                    $result.pruned++
                    if ($candidate.age.TotalDays -gt 30) { $result.overdue-- }
                    Write-Ws3Line $runsPath "pruned $($candidate.stamp) $($result.runId) $trigger"
                } catch { Stop-Backup 1 }
            }
        }
    }
    if ($result.skippedCount -or $result.unknownWorkspaces -or $result.deniedInScope -or $result.offAllowlist) {
        $result.exit = 6
    }
} catch {
    if ($result.exit -eq 0) {
        $result.exit = switch -Regex ($result.step) {
            '^R[1-4]$|^W[47]$' { 8 }
            '^W[89]$' { 9 }
            default { 1 }
        }
    }
} finally {
    try {
        if ($null -ne $runLease) {
            if ($stagePath) {
                $priorExit = $result.exit
                try {
                    if (Test-Path -LiteralPath $stagePath) {
                        Assert-RegularFile $claimsPath
                        $claimLines = [IO.File]::ReadAllLines($claimsPath, $utf8)
                        if (-not (Test-Owned $stagePath $backup $claimLines)) { throw 'Staging ownership check failed.' }
                        Remove-Ws3OwnedTree $stagePath
                    }
                    Write-Ws3Line $claimsPath "release $stageName"
                } catch {
                    $result.exit = if ($priorExit -in 0, 6) { 1 } else { $priorExit }
                }
            }
            $priorExit = $result.exit
            try {
                $record = [ordered]@{ utc = $result.stamp }
                foreach ($key in $result.Keys) { $record[$key] = $result[$key] }
                $record.logWritten = 1
                $record.skipped = @($skips | ForEach-Object { "$($_.path)|$($_.reason)|$($_.attempts)|$($_.observedChange.ToString().ToLowerInvariant())|$($_.presentAtEnd.ToString().ToLowerInvariant())" })
                Write-Ws3Line (Join-Path $backup 'runs.log') (ConvertTo-Json -InputObject $record -Depth 12 -Compress)
                $result.logWritten = 1
            } catch {
                $result.exit = if ($priorExit -in 0, 6) { 1 } else { $priorExit }
                $result.logWriteFailed = 1
            }
        }
        if (-not $dry -and -not $result.logWritten) { $result.logMissing = 1 }
        Write-Output (ConvertTo-Json -InputObject $result -Depth 12 -Compress)
    } finally {
        if ($null -ne $runLease) { $runLease.Dispose() }
    }
}
exit $result.exit
