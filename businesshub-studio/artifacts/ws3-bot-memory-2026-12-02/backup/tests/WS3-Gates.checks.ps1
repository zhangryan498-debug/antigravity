# Synthetic WS3 r8 gate checks for Windows PowerShell 5.1. The temporary tree uses no live inputs.
param([switch]$SharedPolicyOnly, [switch]$ReconciliationOnly, [switch]$ApprovalInputHelpers)
function Get-InvalidPolicyFixtures {
    $stamp = '20240229T235959Z'
    $nextStamp = '20240301T000000Z'
    $digest = 'a' * 64
    $nextDigest = 'b' * 64
    $json = '{"schema":2,"policyRevision":1,"gateProfile":"' + $ws3GateProfile +
        '","limits":{"maxMarkdownFileBytes":4194304,"maxTeamMemoryBytes":8388608,"maxTotalBytes":134217728,"maxFiles":4096,"maxManifestBytes":4194304},' +
        '"revocations":{"blockedVersions":["' + $stamp + '","' + $nextStamp + '"],"blockedContentSha256":["' + $digest + '","' + $nextDigest + '"]}}'

    $invalid = [ordered]@{
        legacy = $json.Replace('"schema":2', '"schema":1')
        schemaString = $json.Replace('"schema":2', '"schema":"2"')
        schemaDecimal = $json.Replace('"schema":2', '"schema":2.0')
        schemaExponent = $json.Replace('"schema":2', '"schema":2e0')
        revisionZero = $json.Replace('"policyRevision":1', '"policyRevision":0')
        revisionNegative = $json.Replace('"policyRevision":1', '"policyRevision":-1')
        revisionBoolean = $json.Replace('"policyRevision":1', '"policyRevision":true')
        revisionString = $json.Replace('"policyRevision":1', '"policyRevision":"1"')
        revisionNull = $json.Replace('"policyRevision":1', '"policyRevision":null')
        missingRevision = $json.Replace('"policyRevision":1,', '')
        wrongKeyCase = $json.Replace('"schema"', '"Schema"')
        wrongProfile = $json.Replace($ws3GateProfile, $ws3GateProfile.ToUpperInvariant())
        profileNonString = $json.Replace('"' + $ws3GateProfile + '"', '[]')
        profileNul = $json.Replace($ws3GateProfile, $ws3GateProfile + '\u0000')
        unknownRootKey = $json.Replace('"schema":2', '"schema":2,"label":"synthetic"')
        duplicateRootKey = $json.Replace('"schema":2', '"schema":2,"schema":2')
        duplicateFoldedKey = $json.Replace('"schema":2', '"schema":2,"SCHEMA":2')
        duplicateEscapedKey = $json.Replace('"schema":2', '"schema":2,"\u0073chema":2')
        wrongLimitKeyCase = $json.Replace('"maxFiles"', '"MaxFiles"')
        unknownLimitKey = $json.Replace('"maxFiles":4096', '"maxFiles":4096,"maxConf":1')
        duplicateLimitKey = $json.Replace('"maxFiles":4096', '"maxFiles":4096,"maxFiles":1')
        missingLimitKey = $json.Replace('"maxFiles":4096,', '')
        limitsNotObject = [regex]::Replace($json, '"limits":\{[^}]+\}', '"limits":[]')
        wrongRevocationKeyCase = $json.Replace('"blockedVersions"', '"BlockedVersions"')
        unknownRevocationKey = $json.Replace('"blockedVersions":', '"extra":[],"blockedVersions":')
        missingRevocationKey = $json.Replace('"blockedVersions":["' + $stamp + '","' + $nextStamp + '"],', '')
        duplicateRevocationKey = $json.Replace('"blockedVersions":', '"blockedVersions":[],"blockedVersions":')
        revocationsNotObject = [regex]::Replace($json, '"revocations":\{[^}]+\}', '"revocations":[]')
        stampsNotArray = $json.Replace('["' + $stamp + '","' + $nextStamp + '"]', '"' + $stamp + '"')
        digestsNotArray = $json.Replace('["' + $digest + '","' + $nextDigest + '"]', '{}')
        stampsNullMember = $json.Replace('"' + $stamp + '"', 'null')
        digestsNumericMember = $json.Replace('"' + $digest + '"', '1')
        invalidDay = $json.Replace($stamp, '20230229T235959Z')
        invalidTime = $json.Replace($stamp, '20240229T240000Z')
        invalidStampCase = $json.Replace($stamp, $stamp.ToLowerInvariant())
        invalidStampOffset = $json.Replace($stamp, '20240229T235959+00:00')
        duplicateStamp = $json.Replace($nextStamp, $stamp)
        unsortedStamps = $json.Replace($stamp, '20240401T000000Z')
        invalidDigestCase = $json.Replace($digest, $digest.ToUpperInvariant())
        invalidDigestLength = $json.Replace($digest, 'a' * 63)
        invalidDigestSuffix = $json.Replace($digest, $digest + ' ')
        duplicateDigest = $json.Replace($nextDigest, $digest)
        unsortedDigests = $json.Replace($digest, 'c' * 64)
        markdownAboveTotal = $json.Replace('"maxTotalBytes":134217728', '"maxTotalBytes":4194303')
        teamAboveTotal = $json.Replace('"maxTotalBytes":134217728', '"maxTotalBytes":8388607')
        trailingJson = $json + '{}'
        rootArray = '[' + $json + ']'
    }
    $maxima = [ordered]@{
        maxMarkdownFileBytes = 4194304
        maxTeamMemoryBytes = 8388608
        maxTotalBytes = 134217728
        maxFiles = 4096
        maxManifestBytes = 4194304
    }
    foreach ($name in $maxima.Keys) {
        $entry = '"' + $name + '":'
        foreach ($badValue in '0', '-1', '"1"', '1.0', [string]($maxima[$name] + 1)) {
            $invalid["$name/$badValue"] = $json.Replace($entry + $maxima[$name], $entry + $badValue)
        }
    }
    return $invalid
}
function Initialize-GrowingApprovalFixture {
    if ("Ws3GrowingApprovalFixture" -as [type]) { return }
    Add-Type -TypeDefinition @"
using System.IO;

public sealed class Ws3GrowingApprovalFixture : FileStream {
    private readonly string path;
    public static int ReadCalls;
    public static long BytesRead;

    public Ws3GrowingApprovalFixture(string path)
        : base(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite) {
        this.path = path;
    }

    public override int Read(byte[] buffer, int offset, int count) {
        int read = base.Read(buffer, offset, count);
        BytesRead += read;
        if (++ReadCalls == 1 && read > 0) {
            using (var tail = new FileStream(path, FileMode.Append, FileAccess.Write, FileShare.ReadWrite)) {
                tail.WriteByte(32);
                tail.WriteByte(32);
            }
        }
        return read;
    }
}
"@
}

function Invoke-ApprovalInputCases($Path, $FixtureScript, [scriptblock]$Check) {
    $encoding = [Text.UTF8Encoding]::new($false)
    $original = [IO.File]::ReadAllBytes($Path)
    $pin = (Get-FileHash -LiteralPath $Path).Hash
    $fixtureBin = Join-Path (Split-Path $Path) 'approval-input-bin'
    [void][IO.Directory]::CreateDirectory($fixtureBin)
    $entry = Join-Path $fixtureBin ([IO.Path]::GetFileName($FixtureScript))
    Copy-Item -LiteralPath $FixtureScript -Destination $entry
    $gatesPath = Join-Path $fixtureBin 'WS3-Gates.ps1'
    Copy-Item -LiteralPath (Join-Path (Split-Path $FixtureScript) 'WS3-Gates.ps1') -Destination $gatesPath
    try {
        foreach ($case in (Get-InvalidPolicyFixtures).GetEnumerator()) {
            [IO.File]::WriteAllText($Path,$case.Value,$encoding)
            & $Check $case.Key (Get-FileHash -LiteralPath $Path).Hash $entry
        }
        [IO.File]::WriteAllBytes($Path,$original)
        & $Check 'pin-mismatch' ('0' * 64) $entry
        $locked = [IO.File]::Open($Path,'Open','ReadWrite','None')
        try { & $Check 'unreadable' $pin $entry } finally { $locked.Dispose() }
        Set-Content -LiteralPath $Path -Stream fixture -Value 'fixture' -NoNewline
        try { & $Check 'ADS' $pin $entry } finally { Remove-Item -LiteralPath $Path -Stream fixture }
        [IO.File]::Delete($Path)
        & $Check 'missing' $pin $entry
        [void][IO.Directory]::CreateDirectory($Path)
        try { & $Check 'directory' $pin $entry } finally { [IO.Directory]::Delete($Path) }
        New-Item -ItemType Junction -Path $Path -Target $fixtureBin | Out-Null
        try { & $Check 'reparse' $pin $entry } finally { [IO.Directory]::Delete($Path) }
        $exact = $encoding.GetString($original).PadRight(1048576)
        [IO.File]::WriteAllText($Path,$exact,$encoding)
        $exactPin = (Get-FileHash -LiteralPath $Path).Hash
        & $Check 'exact' $exactPin $entry
        [IO.File]::AppendAllText($Path,' ',$encoding)
        & $Check 'oversize' (Get-FileHash -LiteralPath $Path).Hash $entry
        [IO.File]::WriteAllText($Path,$exact,$encoding)
        $body = [IO.File]::ReadAllText($gatesPath)
        $open = '[Ws3RestoreNative]::OpenApproval($Path)'
        if ($body.Split(@($open),[StringSplitOptions]::None).Count -ne 2) { throw 'Approval opener moved' }
        Initialize-GrowingApprovalFixture
        [Ws3GrowingApprovalFixture]::ReadCalls = 0
        [Ws3GrowingApprovalFixture]::BytesRead = 0
        [IO.File]::WriteAllText($gatesPath,$body.Replace($open,'[Ws3GrowingApprovalFixture]::new($Path)'),$encoding)
        & $Check 'mid-read-growth' $exactPin $entry
        if ([Ws3GrowingApprovalFixture]::BytesRead -ne 1048577 -or ([IO.FileInfo]$Path).Length -ne 1048578) {
            throw 'Growth sentinel was not exercised'
        }
        [IO.File]::WriteAllBytes($Path,$original)
        [IO.File]::WriteAllBytes(($Path + '.other'),$original)
        $redirect = '[Ws3RestoreNative]::OpenApproval(($Path + ''.other''))'
        [IO.File]::WriteAllText($gatesPath,$body.Replace($open,$redirect),$encoding)
        & $Check 'redirected-handle' $pin $entry
    } finally {
        [IO.File]::WriteAllBytes($Path,$original)
        [IO.File]::Delete(($Path + '.other'))
        [IO.Directory]::Delete($fixtureBin,$true)
    }
}
if ($ApprovalInputHelpers) { return }

$ErrorActionPreference = 'Stop'
$scriptPath = Join-Path $PSScriptRoot '..\WS3-Gates.ps1'
$tokens = $null
$parseErrors = $null
[void][System.Management.Automation.Language.Parser]::ParseFile($scriptPath, [ref]$tokens, [ref]$parseErrors)

$assertions = 0
function Assert-Check([bool]$Passed, [string]$Case) {
    $script:assertions++
    if (-not $Passed) { throw "Failed: $Case" }
}

Assert-Check ($parseErrors.Count -eq 0) 'PowerShell parser'
. $scriptPath

function Test-SharedPolicyHelpers {
    $before = $script:assertions
    $utf8 = [Text.UTF8Encoding]::new($false, $true)
    $stamp = '20240229T235959Z'
    $nextStamp = '20240301T000000Z'
    $digest = 'a' * 64
    $nextDigest = 'b' * 64
    $json = '{"schema":2,"policyRevision":1,"gateProfile":"' + $ws3GateProfile +
        '","limits":{"maxMarkdownFileBytes":4194304,"maxTeamMemoryBytes":8388608,"maxTotalBytes":134217728,"maxFiles":4096,"maxManifestBytes":4194304},' +
        '"revocations":{"blockedVersions":["' + $stamp + '","' + $nextStamp + '"],"blockedContentSha256":["' + $digest + '","' + $nextDigest + '"]}}'

    $policy = Read-Ws3ApprovalPolicy ($utf8.GetBytes($json))
    Assert-Check ($policy.schema -eq 2 -and $policy.policyRevision -eq 1 -and
        $policy.limits.maxTotalBytes -eq 134217728 -and $policy.limits.maxFiles -eq 4096 -and
        $policy.limits.maxManifestBytes -eq 4194304 -and $policy.revocations.blockedVersions.Count -eq 2 -and
        $policy.revocations.blockedContentSha256.Count -eq 2) 'F53(b) exact hard maxima and populated revocations'
    $wideRevision = Read-Ws3ApprovalPolicy ($utf8.GetBytes($json.Replace('"policyRevision":1', '"policyRevision":9223372036854775809')))
    Assert-Check ($wideRevision.policyRevision.ToString() -ceq '9223372036854775809') 'F53(b) exact wide revision'
    $emptyPolicy = Read-Ws3ApprovalPolicy ($utf8.GetBytes($json.Replace('["' + $stamp + '","' + $nextStamp + '"]', '[]').Replace('["' + $digest + '","' + $nextDigest + '"]', '[]')))
    Assert-Check ($emptyPolicy.revocations.blockedVersions.Count -eq 0 -and $emptyPolicy.revocations.blockedContentSha256.Count -eq 0) 'F53(b) empty arrays'

    $tightJson = $json.Replace('"maxMarkdownFileBytes":4194304', '"maxMarkdownFileBytes":1').
        Replace('"maxTeamMemoryBytes":8388608', '"maxTeamMemoryBytes":2').
        Replace('"maxTotalBytes":134217728', '"maxTotalBytes":2').
        Replace('["' + $stamp + '","' + $nextStamp + '"]', '["' + $stamp + '"]')
    $tightPolicy = Read-Ws3ApprovalPolicy ($utf8.GetBytes($tightJson))
    Assert-Check ((Get-Ws3ClassMaxBytes -Policy $tightPolicy -Class 'notes') -eq 1 -and
        (Get-Ws3ClassMaxBytes -Policy $tightPolicy -Class 'team') -eq 2 -and
        $tightPolicy.revocations.blockedVersions.Count -eq 1) 'F53(b,c) lower limits, equality with total and singleton array'
    $invalid = Get-InvalidPolicyFixtures
    foreach ($case in $invalid.GetEnumerator()) {
        $failure = $null
        try { $null = Read-Ws3ApprovalPolicy ($utf8.GetBytes($case.Value)) }
        catch [IO.InvalidDataException] { $failure = $_ }
        Assert-Check ($null -ne $failure -and $failure.Exception.Message -ceq 'Invalid approval policy.') "F53(b) $($case.Key)"
    }
    $failure = $null
    try { $null = Read-Ws3ApprovalPolicy ([byte[]](0xc3, 0x28)) }
    catch [IO.InvalidDataException] { $failure = $_ }
    Assert-Check ($null -ne $failure) 'F53(b) invalid UTF-8'

    foreach ($class in 'standing', 'notes', 'logs', 'team') {
        $expected = if ($class -ceq 'team') { 8388608 } else { 4194304 }
        Assert-Check ((Get-Ws3ClassMaxBytes -Policy $policy -Class $class) -eq $expected) "F53(c) $class class limit"
    }
    $failure = $null
    try { $null = Get-Ws3ClassMaxBytes -Policy $policy -Class 'unknown' }
    catch [ArgumentException] { $failure = $_ }
    Assert-Check ($null -ne $failure) 'F53(c) unknown class rejected'

    foreach ($size in 0, 65535, 65536, 65537) {
        $data = [byte[]]::new($size)
        if ($size) { $data[$size - 1] = 42 }
        $stream = [IO.MemoryStream]::new($data)
        try {
            $read = Read-Ws3BoundedStream -Stream $stream -MaxBytes 65536
            if ($size -le 65536) {
                Assert-Check ($read.ok -and $read.status -ceq 'ok' -and $read.bytes -is [byte[]] -and
                    [Convert]::ToBase64String($read.bytes) -ceq [Convert]::ToBase64String($data) -and
                    $stream.Position -eq $size -and $stream.CanRead) "F53(c) $size bytes"
            } else {
                Assert-Check (-not $read.ok -and $read.status -ceq 'capExceeded' -and
                    $null -eq $read.bytes -and $stream.Position -eq 0) 'F53(c) static overflow rejected before reading'
            }
        } finally { $stream.Dispose() }
    }
    $read = Read-Ws3BoundedStream -Stream $stream -MaxBytes 65536
    Assert-Check (-not $read.ok -and $read.status -ceq 'error' -and $null -eq $read.bytes) 'F53(c) closed stream error'

    Add-Type -TypeDefinition @'
using System;
using System.IO;

public sealed class Ws3BoundedReadFixture : MemoryStream {
    private readonly bool fail;
    public int BytesRead { get; private set; }

    public Ws3BoundedReadFixture(byte[] bytes, bool failAfterFirstRead) : base(bytes) {
        fail = failAfterFirstRead;
    }

    // The first length check sees an exact-cap file before two bytes arrive.
    public override long Length { get { return base.Length - (BytesRead == 0 ? 2 : 0); } }

    public override int Read(byte[] buffer, int offset, int count) {
        if (fail && BytesRead != 0) throw new IOException("Synthetic read failure.");
        int read = base.Read(buffer, offset, Math.Min(count, 701));
        BytesRead += read;
        return read;
    }
}
'@
    foreach ($fail in $false, $true) {
        $stream = [Ws3BoundedReadFixture]::new([byte[]]::new(65538), $fail)
        try {
            $read = Read-Ws3BoundedStream -Stream $stream -MaxBytes 65536
            $expectedStatus = if ($fail) { 'error' } else { 'capExceeded' }
            $expectedRead = if ($fail) { 701 } else { 65537 }
            Assert-Check (-not $read.ok -and $read.status -ceq $expectedStatus -and $null -eq $read.bytes -and
                $stream.BytesRead -eq $expectedRead) "F53(c) chunked read $expectedStatus"
        } finally { $stream.Dispose() }
    }

    foreach ($value in $digest, $nextDigest) {
        Assert-Check (Test-Ws3DigestDenied -Policy $policy -Sha256 $value) 'F53(d) exact digest match'
    }
    foreach ($value in $digest.ToUpperInvariant(), ('c' * 64), $digest.Substring(1), ($digest + [char]0)) {
        Assert-Check (-not (Test-Ws3DigestDenied -Policy $policy -Sha256 $value)) 'F53(d) distinct digest'
    }
    foreach ($value in $stamp, $nextStamp) {
        Assert-Check (Test-Ws3VersionHeld -Policy $policy -Stamp $value) 'F53(d) exact version match'
    }
    foreach ($value in $stamp.ToLowerInvariant(), '20240229T235958Z', $stamp.Substring(1), ($stamp + [char]0)) {
        Assert-Check (-not (Test-Ws3VersionHeld -Policy $policy -Stamp $value)) 'F53(d) distinct version'
    }
    Assert-Check (-not (Test-Ws3DigestDenied -Policy $emptyPolicy -Sha256 $digest) -and
        -not (Test-Ws3VersionHeld -Policy $emptyPolicy -Stamp $stamp)) 'F53(d) empty revocations'

    $requiredDirs = @('workspaces') + @(foreach ($id in $ids) { "workspaces/$id"; "workspaces/$id/memory" })
    $optionalDirs = @(foreach ($id in $ids) { "workspaces/$id/memory/log" })
    $allDirs = $requiredDirs + $optionalDirs
    Assert-Check ($requiredDirs.Count -eq 21 -and $optionalDirs.Count -eq 10 -and
        (Test-DirSet $requiredDirs $requiredDirs) -and (Test-DirSet $allDirs $allDirs)) 'F25 rule DS with zero or all optional dirs'
    foreach ($dir in $allDirs) {
        Assert-Check (Test-Ws3PathInFixedScope -Path $dir -Directory) "F25 directory $dir"
    }
    $incomplete = @($allDirs | Where-Object { $_ -cne $requiredDirs[2] })
    Assert-Check (-not (Test-Ws3PathInFixedScope -Path 'workspaces/unpinned' -Directory) -and
        -not (Test-Ws3PathInFixedScope -Path "$($optionalDirs[0])/extra" -Directory) -and
        -not (Test-DirSet $incomplete $incomplete)) 'F44 directory closure'
    $root = $requiredDirs[1]
    foreach ($path in 'team-memory.json', "$root/MEMORY.md", "$root/memory/Road map.md", "$root/memory/log/Design note.md") {
        Assert-Check (Test-Ws3PathInFixedScope -Path $path) "F38 allowed file $path"
    }
    foreach ($path in 'Team-Memory.json', "$root/memory/nested/note.md", "$root/memory/.hidden.md",
        "$root/memory/secret.md", "$root/memory/Note.MD", "$root\memory\Note.md", "workspaces/unpinned/MEMORY.md") {
        Assert-Check (-not (Test-Ws3PathInFixedScope -Path $path)) "F38 excluded file $path"
    }
    Write-Output ('Slice 03 F53(b,c,d) and F25/F38/F44: {0} assertions passed' -f ($script:assertions - $before))
}

function Test-ReconciliationHelpers {
    $before = $script:assertions
    $temp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
    $root = Join-Path $temp ('ws3-reconcile-' + [guid]::NewGuid().ToString('N'))
    Assert-Check ([IO.Path]::GetDirectoryName($root) -ceq $temp.TrimEnd('\') -and
        -not (Test-Path -LiteralPath $root)) 'reconciliation fixture is new and under temp'
    $pendingName = 'p-20261210T120000Z-0123456789abcdef'
    $scratchName = 'd-20261210T120000Z-0123456789abcdef'
    $staged = Join-Path $root "pending\$pendingName"
    $scratch = Join-Path $root "restore-tests\$scratchName"
    $payload = Join-Path $staged 'payload'
    $claim = "claim $pendingName"
    $scratchClaim = "claim $scratchName"
    $required = @('workspaces') + @(foreach ($id in $ids) { "workspaces/$id"; "workspaces/$id/memory" })
    $allDirs = $required + @(foreach ($id in $ids) { "workspaces/$id/memory/log" })
    $notePath = "workspaces/$($ids[0])/memory/log/Note.md"
    $stagedNote = Join-Path $payload $notePath
    $stagedTeam = Join-Path $payload 'team-memory.json'
    $extra = Join-Path $payload "workspaces/$($ids[0])/memory/extra.md"
    $policy = @{limits=@{maxFiles=2; maxMarkdownFileBytes=3; maxTeamMemoryBytes=5; maxTotalBytes=8}}

    function Assert-Reconciliation([string]$Reason, [string]$Case) {
        $result = Test-PublishSet -Source $source -Skipped $skipped -Manifest $manifest -Staged $staged -Policy $policy
        Assert-Check ($result -is [hashtable] -and $result.Count -eq 2 -and $result.reason -ceq $Reason -and
            $result.ok -is [bool] -and $result.ok -eq ($Reason -ceq 'ok')) "$Case (returned $($result.reason))"
    }

    function Assert-WalkCap([bool]$Directories, [int]$Count) {
        $walked = [Collections.Generic.List[string]]::new()
        $fault = $null
        try {
            Get-Ws3TreeEntries ([IO.DirectoryInfo]::new($payload)) -Payload -MaxFiles 2 | ForEach-Object {
                if (($_ -is [IO.DirectoryInfo]) -eq $Directories) { $walked.Add($_.Name) }
            }
        } catch { $fault = $_ }
        Assert-Check ($null -ne $fault -and $fault.Exception.Data['Ws3Counter'] -ceq 'capExceeded' -and
            $walked.Count -eq $Count) 'F53(c) walk stops before emitting the overflowing entry'
    }

    try {
        foreach ($dir in $allDirs) { [void][IO.Directory]::CreateDirectory((Join-Path $payload $dir)) }
        [void][IO.Directory]::CreateDirectory($scratch)
        [IO.File]::WriteAllText((Join-Path $staged 'manifest.json'), '{}')
        [IO.File]::WriteAllBytes($stagedNote, [byte[]]::new(3))
        [IO.File]::WriteAllBytes($stagedTeam, [byte[]]::new(5))
        $files = @(
            @{path='team-memory.json'; bytes=5; sha256=(Get-FileHash -LiteralPath $stagedTeam).Hash}
            @{path=$notePath; bytes=3; sha256=(Get-FileHash -LiteralPath $stagedNote).Hash}
        )
        $source = @{files=$files; dirs=$allDirs}
        $records = @($files | ForEach-Object { @{path=$_.path; bytes=$_.bytes; sha256=$_.sha256.ToLowerInvariant()} })
        $manifest = @{files=$records; dirs=$allDirs; skipped=@(); fileCount=2}
        $skipped = @()
        Assert-Reconciliation 'ok' 'F25/F53(c) exact file, dir, class and total limits with optional empty logs and SHA-256 case difference'
        Assert-Check (Test-Owned $staged $root @($claim)) 'F53(c) exact-limit ownership includes manifest and payload wrappers'

        $manifest.files = @($records[0])
        $manifest.fileCount = 1
        Assert-Reconciliation 'mismatch' 'F24 omitted log before walk'
        $manifest.files = $records
        $manifest.fileCount = 2
        $records[1].sha256 = $records[1].sha256.Insert(8, [string][char]0x00AD)
        Assert-Reconciliation 'mismatch' 'manifest SHA-256 rejects 65 characters with U+00AD'
        $records[1].sha256 = $files[1].sha256
        $skipped = @(@{path="workspaces/$($ids[0])/memory/skipped.md"})
        Assert-Reconciliation 'capExceeded' 'F53(c) source files plus skipped entries over limit'
        $manifest.skipped = $skipped
        $skipped = @()
        Assert-Reconciliation 'capExceeded' 'F53(c) manifest files plus skipped entries over limit'
        $manifest.skipped = @()

        $source.dirs = $required | Where-Object { $_ -cne "workspaces/$($ids[0])/memory" }
        $manifest.dirs = $source.dirs
        Assert-Reconciliation 'mismatch' 'F44 required directory omitted from both inputs'
        $source.dirs = $allDirs
        $manifest.dirs = $allDirs
        $policy.limits.maxTotalBytes = 7
        Assert-Reconciliation 'capExceeded' 'F53(c) cumulative staged bytes exceed limit by one'
        $policy.limits.maxTotalBytes = 10
        [IO.File]::WriteAllBytes($stagedNote, [byte[]]::new(4))
        Assert-Reconciliation 'capExceeded' 'F53(c) Markdown bytes exceed class limit by one'
        [IO.File]::WriteAllBytes($stagedNote, [byte[]]@(0, 0, 1))
        Assert-Reconciliation 'mismatch' 'F53(c) same-size staged hash mismatch'
        [IO.File]::WriteAllBytes($stagedNote, [byte[]]::new(2))
        Assert-Reconciliation 'mismatch' 'F53(c) in-bound staged length mismatch'
        [IO.File]::WriteAllBytes($stagedNote, [byte[]]::new(3))
        [IO.File]::WriteAllBytes($stagedTeam, [byte[]]::new(6))
        Assert-Reconciliation 'capExceeded' 'F53(c) team bytes exceed class limit by one'
        [IO.File]::WriteAllBytes($stagedTeam, [byte[]]::new(5))

        $boundedRead = (Get-Command Read-Ws3BoundedStream).ScriptBlock
        & {
            $growth = [Ws3BoundedReadFixture]::new([byte[]]::new(5), $false)
            function Read-Ws3BoundedStream($Stream, $MaxBytes) {
                if ($Stream.Name -ceq $stagedNote) { return (& $boundedRead -Stream $growth -MaxBytes $MaxBytes) }
                return (& $boundedRead -Stream $Stream -MaxBytes $MaxBytes)
            }
            try {
                Assert-Reconciliation 'capExceeded' 'F53(c) staged growth is a capacity result'
                Assert-Check ($growth.BytesRead -eq 4) 'F53(c) staged growth stops at limit plus one'
            } finally { $growth.Dispose() }
        }

        [IO.File]::WriteAllText($extra, 'x')
        Assert-Reconciliation 'capExceeded' 'F53(c) physical file limit plus one'
        Assert-WalkCap $false 2
        Assert-Check (Test-Owned $staged $root @($claim)) 'F53(c) over-cap pending stays eligible for owned cleanup'
        foreach ($name in 'one', 'two', 'three') { [IO.File]::WriteAllBytes((Join-Path $scratch $name), [byte[]]::new(9)) }
        Assert-Check (Test-Owned $scratch $root @($scratchClaim)) 'F53(c) over-cap scratch stays eligible for owned cleanup'
        $policy.limits.maxFiles = 3
        Assert-Reconciliation 'mismatch' 'F53(c) same extra file is an in-bound mismatch at the higher limit'
        [IO.File]::Delete($extra)

        $lastDir = Get-Ws3TreeEntries ([IO.DirectoryInfo]::new($payload)) -Payload -MaxFiles 2 |
            Where-Object { $_ -is [IO.DirectoryInfo] } | Select-Object -Last 1
        $overflowDir = Join-Path $lastDir.FullName 'extra'
        [void][IO.Directory]::CreateDirectory($overflowDir)
        try {
            Assert-Reconciliation 'capExceeded' 'F53(c) physical directory limit plus one'
            Assert-WalkCap $true $ws3MaxAllowedDirs
        } finally { [IO.Directory]::Delete($overflowDir) }

        Set-Content -LiteralPath $stagedNote -Stream 'synthetic' -Value 'x'
        Assert-Reconciliation 'mismatch' 'F53(c) staged ADS fails closed'
        Remove-Item -LiteralPath $stagedNote -Stream 'synthetic'
        foreach ($tree in $payload, $scratch) {
            $junction = Join-Path $tree 'junction'
            New-Item -ItemType Junction -Path $junction -Target (Split-Path -Parent $staged) | Out-Null
            try {
                if ($tree -ceq $payload) {
                    Assert-Reconciliation 'mismatch' 'F53(c) staged reparse fails closed'
                    Assert-Check (-not (Test-Owned $staged $root @($claim))) 'F53(c) pending reparse fails ownership'
                } else {
                    Assert-Check (-not (Test-Owned $scratch $root @($scratchClaim))) 'F53(c) scratch reparse fails ownership'
                }
            } finally { [IO.Directory]::Delete($junction) }
        }
        Assert-Check (-not (Test-Owned $staged $root @($claim, "release $pendingName"))) 'F53(c) balanced pending claim fails ownership'
        Assert-Check (-not (Test-Owned $scratch $root @($scratchClaim, "release $scratchName"))) 'F53(c) balanced scratch claim fails ownership'
    } finally {
        if ([IO.Directory]::Exists($root)) { [IO.Directory]::Delete($root, $true) }
    }
    Assert-Check (-not (Test-Path -LiteralPath $root)) 'reconciliation fixture removed'
    Write-Output ('Slice 04 F24/F25/F44/F53(c): {0} assertions passed' -f ($script:assertions - $before))
}

Test-SharedPolicyHelpers
if ($SharedPolicyOnly) { return }
Test-ReconciliationHelpers
if ($ReconciliationOnly) { return }

Assert-Check ($ws3GateProfile -ceq 'ws3-r8-10ws-4class-k1k7-s1s5-jsoncred-utf8-2000ms') 'ws3GateProfile'
Assert-Check ($ws3MaxApprovalBytes -eq 1048576) 'ws3MaxApprovalBytes'
Assert-Check ($ws3HardMaxMarkdownBytes -eq 4194304) 'ws3HardMaxMarkdownBytes'
Assert-Check ($ws3HardMaxTeamMemoryBytes -eq 8388608) 'ws3HardMaxTeamMemoryBytes'
Assert-Check ($ws3HardMaxTotalBytes -eq 134217728) 'ws3HardMaxTotalBytes'
Assert-Check ($ws3HardMaxFiles -eq 4096) 'ws3HardMaxFiles'
Assert-Check ($ws3HardMaxManifestBytes -eq 4194304) 'ws3HardMaxManifestBytes'
Assert-Check ($ws3MaxAllowedDirs -eq 31) 'ws3MaxAllowedDirs'
Assert-Check ($ws3MaxInventorySeenEntries -eq 8192) 'ws3MaxInventorySeenEntries'
Assert-Check ($ws3MaxInventoryWalkEntries -eq 16384) 'ws3MaxInventoryWalkEntries'
Assert-Check ($ws3MaxVersionRootEntries -eq 16) 'ws3MaxVersionRootEntries'
Write-Output 'WS3 r8 gate profile and hard bounds: 11/11 exact values'

$denyFiles = $scriptPath, (Join-Path $PSScriptRoot '..\Backup-BotMemory.ps1'), (Join-Path $PSScriptRoot '..\Restore-Drill.ps1')
$denyAssignments = @(Select-String -LiteralPath $denyFiles -SimpleMatch '$deny =')
Assert-Check ($denyAssignments.Count -eq 1 -and [IO.Path]::GetFileName($denyAssignments[0].Path) -ceq 'WS3-Gates.ps1') 'F36 sole deny assignment'
Write-Output 'F36: exactly one deny assignment in WS3-Gates.ps1'

$w = "workspaces/$($ids[0])"
$unlisted = 'workspaces/00000000-0000-0000-0000-000000000000'

$fileYes = @('team-memory.json', "$w/MEMORY.md", "$w/memory/x.md", "$w/memory/log/x.md", "$w/memory/log.md")
$fileNo = @("$w/memory/a/b.md", "$w/memory/log/a/b.md", "$w/memory/a/log/x.md",
    "$w/memory/x.txt", "$w/memory/x.md/y.md", "$w/memory/.md", "$unlisted/MEMORY.md", ("team-memory.json" + [char]10))
$dirYes = @('workspaces', $w, "$w/memory", "$w/memory/log")
$dirNo = @("$w/memory/a", "$w/memory/log/a", "$w/memory/a/log")
Assert-Check (@($fileYes | Where-Object { [regex]::IsMatch($_, $allowedFile) }).Count -eq 5) 'file accept'
Assert-Check (@($fileNo | Where-Object { [regex]::IsMatch($_, $allowedFile) }).Count -eq 0) 'file reject'
Assert-Check (@($dirYes | Where-Object { [regex]::IsMatch($_, $allowedDir) }).Count -eq 4) 'dir accept'
Assert-Check (@($dirNo | Where-Object { [regex]::IsMatch($_, $allowedDir) }).Count -eq 0) 'dir reject'

$oq5 = [ordered]@{
    'team-memory.json' = $true
    "$w/MEMORY.md" = $true
    "$w/memory/x.md" = $true
    "$w/memory/log/y.md" = $true
    "$w/memory/threads/t.md" = $false
    "$w/memory/a/b.md" = $false
    "$w/memory/a/log/d.md" = $false
    "$w/memory/log/z/c.md" = $false
    "$w/memory/team-memory.json" = $false
}
$shape = $allowedFile.Replace($bot, 'x')
foreach ($path in $oq5.Keys) {
    $expected = $oq5[$path]
    Assert-Check ([regex]::IsMatch($path, $allowedFile) -eq $expected) 'OQ5 pinned ID'
    Assert-Check ([regex]::IsMatch($path.Replace($w, 'workspaces/x'), $shape) -eq $expected) 'OQ5 shape'
}
Assert-Check (-not [regex]::IsMatch('workspaces/x/MEMORY.md', $allowedFile)) 'unpinned ID'
Assert-Check (-not [regex]::IsMatch("$w/memory/X.MD", $allowedFile)) 'case-sensitive file'
$denied = @('config.json.bak.1','bots.json','SOUL.md','.env.local','hook-tokens/x','providers/x',
    'sessions.json','x.db-journal.md','x.db3.md','a.db2/n.md','checkpoints/x','x.pem','id_ed25519',
    'memory-journal/x','skills/x','secret.md','credential.md','a.md:stream','../x.md','bad /x.md')
foreach ($path in $denied) {
    Assert-Check ([regex]::IsMatch($path, $deny)) 'deny rule at root'
    Assert-Check ([regex]::IsMatch("$w/memory/$path", $deny)) 'deny rule under memory'
}
Assert-Check (-not [regex]::IsMatch("$w/memory/log/normal.md", $deny)) 'deny control'

$positive = [ordered]@{
    K1 = '-----BEGIN ' + 'RSA PRIVATE' + ' KEY-----'
    K2 = ('A' + 'KIA') + 'ABCDEFGHIJKLMNOP'
    K3 = 'eyJ' + 'hbGciOi' + '.eyJ' + 'zdWIiOi' + '.' + 'abcdef123'
    K4 = 'Basic ' + 'dXNlcjpwYXNzd29yZDE2'
    K5 = 'https://' + 'user' + ':' + 'pw12' + '@example.invalid/'
    K6 = 'api_key = ' + ('Zq9' * 6)
    K7 = 'api_key = !'
    S1 = ('s' + 'k-') + ('Ab3' * 8)
    S2 = '-----BEGIN ' + 'PRIVATE' + ' KEY-----'
    S3 = 'eyJ' + ('a' * 12) + '.eyJ' + ('b' * 12) + '.' + ('c' * 12)
    S4 = 'Bearer ' + ('abcdefghij' * 3)
    S5 = 'password= ' + ('Zq9' * 6)
}
foreach ($class in $positive.Keys) {
    $counts = Test-ContentGate -Text $positive[$class]
    Assert-Check ($counts[$class] -ge 1 -and $counts.errors -eq 0) "class $class"
}

$k7 = @('{"token":"x"}', '{"api_key":"!"}', '{"pwd":0}', '{"secret":false}', '{"credentials":[0]}',
    '{"client_secret":{"test":null}}', 'password: "@!"', 'auth_token = !', 'private_key: x',
    ('{"access_key":' + [char]10 + '"?"}'))
foreach ($sample in $k7) {
    $counts = Test-ContentGate -Text $sample
    Assert-Check ($counts.K7 -ge 1 -and $counts.errors -eq 0) 'K7 raw short/symbol'
    if ($sample.StartsWith('{')) {
        $parsed = ConvertFrom-Json -InputObject $sample
        Assert-Check ((Test-JsonCredentialFields $parsed) -eq 1) 'K7 structured short/symbol'
    }
}

foreach ($sample in 'token = }', 'token: ]', 'token: )', 'token: ")') {
    $counts = Test-ContentGate -Text $sample
    Assert-Check ($counts.K7 -eq 1 -and $counts.total -eq 1 -and $counts.errors -eq 0) "K7 standalone closer: $sample"
}

foreach ($sample in '"token": )', '"token": }', '"token" = }', '{token: }', '(token: )', '[token: ]') {
    $counts = Test-ContentGate -Text $sample
    Assert-Check ($counts.K7 -eq 0 -and $counts.total -eq 0 -and $counts.errors -eq 0) "K7 bare closer control: $sample"
}

$quotedJson = '{"token":")"}'
$counts = Test-ContentGate -Text $quotedJson
Assert-Check ($counts.K7 -eq 1 -and $counts.errors -eq 0) 'K7 raw quoted JSON closer value'
Assert-Check ((Test-JsonCredentialFields (ConvertFrom-Json -InputObject $quotedJson)) -eq 1) 'K7 structured JSON closer value'

$comment = 'token:' + (' ' * 65536) + '# harmless comment'
$timer = [Diagnostics.Stopwatch]::StartNew()
$counts = Test-ContentGate -Text $comment
$timer.Stop()
Assert-Check ($counts.total -eq 0 -and $counts.errors -eq 0) 'K7 long whitespace comment has no hits or errors'
Assert-Check ($timer.Elapsed.TotalSeconds -lt 2) 'K7 long whitespace comment completes under two seconds'

$originalGate = $gate
try {
    $gate = [ordered]@{ K7 = '^(a+)+$' }
    $timeoutInput = ('a' * 64) + '!'
    $timeoutThrown = $false
    try {
        [void][regex]::Matches($timeoutInput, $gate.K7, [Text.RegularExpressions.RegexOptions]::None,
            [TimeSpan]::FromMilliseconds(1)).get_Count()
    } catch {
        $timeoutThrown = $_.Exception.GetBaseException() -is [Text.RegularExpressions.RegexMatchTimeoutException]
        if (-not $timeoutThrown) { throw }
    }
    Assert-Check $timeoutThrown 'MatchCollection get_Count throws RegexMatchTimeoutException'
    $counts = Test-ContentGate -Text $timeoutInput
    Assert-Check ($counts.errors -eq 1 -and $counts.total -eq 0) 'content gate counts regex timeout as an error'
} finally {
    $gate = $originalGate
}

$escaped = ConvertFrom-Json '{"outer":[{"\u0074oken":"!"},{"note":"\u0073k-Ab3Ab3Ab3Ab3Ab3Ab3Ab3Ab3"}]}'
$counts = Test-ContentGate -Json $escaped
Assert-Check ($counts.K7 -ge 1 -and $counts.K2 -ge 1 -and $counts.errors -eq 0) 'decoded JSON scans'
Assert-Check ((Test-JsonCredentialFields ([ordered]@{Keys='test';token='x';credential=[ordered]@{Count=0}})) -eq 2) 'dictionary member names'

$counts = Test-ContentGate -Json (ConvertFrom-Json '"\u0073k-Ab3Ab3Ab3Ab3Ab3Ab3Ab3Ab3"')
Assert-Check ($counts.K2 -ge 1 -and $counts.S1 -ge 1 -and $counts.errors -eq 0) 'decoded top-level JSON string'
$counts = Test-ContentGate -Json (ConvertFrom-Json '"\u0074oken = !"')
Assert-Check ($counts.K7 -ge 1 -and $counts.errors -eq 0) 'decoded top-level credential assignment'
$escapedArray = ConvertFrom-Json '[{"\u0074oken":"!"}]'
Assert-Check (@(Get-Ws3JsonMembers $escapedArray).Count -eq 1) 'decoded top-level array member count'
Assert-Check ((Test-JsonCredentialFields $escapedArray) -eq 1) 'decoded top-level array credential count'
$wrapped = [ordered]@{ pwd = [psobject]0; secret = [psobject]$false; token = [psobject]$true }
Assert-Check ((Test-JsonCredentialFields $wrapped) -eq 3) 'wrapped JSON credential scalars'

$controls = @(
    '{"api_key":"","token":null,"api_secret":"none"}'
    '{"client_secret":"<redacted>","password":"[REDACTED]"}'
    '{"private_key":"<placeholder>","access_key":"***"}'
    '{"credentials":{},"secret":[]}'
    '{"max_tokens":4096,"openai_max_token":1024}'
    'max-token: 512'
    'pwd = <unset>'
    'password: none; token: ***'
)
foreach ($sample in $controls) {
    $counts = Test-ContentGate -Text $sample
    Assert-Check ($counts.total -eq 0 -and $counts.errors -eq 0) 'F48 raw control'
    if ($sample.StartsWith('{')) {
        $counts = Test-ContentGate -Json (ConvertFrom-Json -InputObject $sample)
        Assert-Check ($counts.total -eq 0 -and $counts.errors -eq 0) 'F48 parsed control'
    }
}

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
)
foreach ($sample in $prose) {
    $counts = Test-ContentGate -Text $sample
    Assert-Check ($counts.total -eq 0 -and $counts.errors -eq 0) 'F10 pinned line'
}

$required = @('workspaces') + @(foreach ($id in $ids) { "workspaces/$id"; "workspaces/$id/memory" })
Assert-Check (Test-DirSet ($required.Replace('/', '\')) $required) 'F25 normalized 21 directories'
$withLog = $required + "$w/memory/log"
Assert-Check (Test-DirSet $withLog $withLog) 'F25 22 directories'
foreach ($missing in $required) {
    $reduced = @($required | Where-Object { $_ -cne $missing })
    Assert-Check (-not (Test-DirSet $reduced $required)) 'F44 one missing'
    Assert-Check (-not (Test-DirSet $reduced $reduced)) 'F44 both missing'
}
foreach ($extra in "$w/other", $unlisted, 'extra', "$w/memory/threads") {
    $expanded = $required + $extra
    $unlistedCount = 0
    Assert-Check (-not (Test-DirSet $expanded $required ([ref]$unlistedCount))) 'F44 extra walked'
    Assert-Check ($unlistedCount -eq 1) 'unlisted directory count'
    Assert-Check (-not (Test-DirSet $expanded $expanded)) 'F44 extra in both'
}
$fixture = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot ('ws3-checks-' + [guid]::NewGuid().ToString('N'))))
Assert-Check ([string]::Equals([IO.Path]::GetDirectoryName($fixture), $PSScriptRoot, [StringComparison]::OrdinalIgnoreCase)) 'fixture stays under tests'
Assert-Check (-not (Test-Path -LiteralPath $fixture)) 'fixture is new'
[void][IO.Directory]::CreateDirectory($fixture)
try {
    $root = Join-Path $fixture 'backup'
    $volumeRoot = [IO.Path]::GetPathRoot($root)
    $pendingName = 'p-20261210T120000Z-0123456789abcdef'
    $restoreName = 'd-20261210T120001Z-0123456789abcdef'
    $pending = Join-Path $root "pending\$pendingName"
    $restore = Join-Path $root "restore-tests\$restoreName"
    $foreign = Join-Path $root 'pending\p-20261210T120004Z-0123456789ABCDEF'
    $claim = "claim $pendingName"
    $softHyphen = [char]0x00AD
    $distinctRoot = $root + $softHyphen
    $distinctParent = Join-Path $root "pend$($softHyphen)ing\$pendingName"
    $wrongCaseRoot = Join-Path $fixture 'wrong-case-parent'
    $wrongCaseParent = Join-Path $wrongCaseRoot "Pending\$pendingName"
    foreach ($folder in $pending, $restore, $foreign, $distinctRoot, $distinctParent, $wrongCaseParent) {
        [void][IO.Directory]::CreateDirectory($folder)
    }

    $boundary = [IO.DirectoryInfo]::new($root + '\')
    Assert-Check ((Get-Ws3NormalizedDirectoryPath $volumeRoot) -ceq $volumeRoot) 'volume root keeps separator'
    Assert-Check (Test-Ws3DirectoryChain ([IO.DirectoryInfo]::new($volumeRoot)) ([IO.DirectoryInfo]::new($volumeRoot))) 'volume root chain'
    Assert-Check (Test-Ws3DirectoryChain ([IO.DirectoryInfo]::new($pending + '\')) $boundary) 'clean chain with trailing separators'
    Assert-Check (-not (Test-Ws3DirectoryChain ([IO.DirectoryInfo]::new($pending)) ([IO.DirectoryInfo]::new($distinctRoot)))) 'distinct chain boundary'

    $junction = Join-Path $root 'junction'
    $junctionTarget = Join-Path $fixture 'junction-target'
    [void][IO.Directory]::CreateDirectory((Join-Path $junctionTarget 'leaf'))
    New-Item -ItemType Junction -Path $junction -Target $junctionTarget | Out-Null
    try {
        Assert-Check (-not (Test-Ws3DirectoryChain ([IO.DirectoryInfo]::new((Join-Path $junction 'leaf'))) $boundary)) 'junction in chain with trailing boundary separator'
    } finally {
        [IO.Directory]::Delete($junction)
    }

    Assert-Check (Test-Owned $pending ($root + '\') @($claim)) 'open pending claim'
    Assert-Check (Test-Owned $restore $root @("claim $restoreName")) 'open restore-tests claim'
    Assert-Check (Test-Owned $pending $root.ToUpperInvariant() @($claim)) 'ancestor comparison ignores case'
    Assert-Check (-not (Test-Owned $pending $root @($claim, "release $pendingName"))) 'released claim'
    Assert-Check (-not (Test-Owned $pending $distinctRoot @($claim))) 'distinct backup root'
    Assert-Check (-not (Test-Owned $distinctParent $root @($claim))) 'distinct parent spelling'
    Assert-Check (-not (Test-Owned $pending $root @("cl$($softHyphen)aim $pendingName"))) 'non-identical claim line'
    Assert-Check (Test-Owned $pending $root @($claim, "re$($softHyphen)lease $pendingName")) 'non-identical release line'
    $foreignLower = Join-Path $root 'pending\p-20261210T120004Z-0123456789abcdef'
    Assert-Check (-not (Test-Owned $foreignLower $root @('claim p-20261210T120004Z-0123456789abcdef'))) 'wrong-case on-disk child'
    Assert-Check (-not (Test-Owned (Join-Path $wrongCaseRoot "pending\$pendingName") $wrongCaseRoot @($claim))) 'wrong-case on-disk parent'

} finally {
    [IO.Directory]::Delete($fixture, $true)
}
Assert-Check (-not (Test-Path -LiteralPath $fixture)) 'temporary tree removed'

'Parser 0 errors; allowedFile 5 accept/8 reject; allowedDir 4 accept/3 reject; OQ5 9/9 pinned and 9/9 shape; deny exclusions pass'
'K1-K7/S1-S5 12/12; K7 short/symbol 10/10; F48 0/8 hits; F10 0/10 hits'
'Decoded JSON and F25/F44 directory checks pass; F24 manifest omission rejected'
'Top-level JSON, wrapped scalars, path roots, junction rejection, and exact ownership checks pass; temporary tree removed'
'Round 4: K7 standalone, quoted-key, inline, and JSON closer checks and 65,536-space comment pass'
'Round 3: MatchCollection timeout throws and the content gate reports an error'

# Approval snapshot checks use only a new OS temporary directory.
$approvalFixture = Join-Path ([IO.Path]::GetTempPath()) ('ws3-approval-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($approvalFixture)
try {
    $sourceRoot = Join-Path $approvalFixture 'source'
    $backupRoot = Join-Path $approvalFixture 'backup'
    $approvalDir = Join-Path $approvalFixture 'authority'
    foreach ($dir in $sourceRoot, $backupRoot, $approvalDir) { [void][IO.Directory]::CreateDirectory($dir) }
    $approvalPath = Join-Path $approvalDir 'approvals.json'
    $policy = '{"schema":2,"policyRevision":1,"gateProfile":"ws3-r8-10ws-4class-k1k7-s1s5-jsoncred-utf8-2000ms","limits":{"maxMarkdownFileBytes":2097152,"maxTeamMemoryBytes":4194304,"maxTotalBytes":33554432,"maxFiles":1024,"maxManifestBytes":2097152},"revocations":{"blockedVersions":[],"blockedContentSha256":[]}}'
    $raw = [Text.Encoding]::UTF8.GetBytes($policy)
    [IO.File]::WriteAllBytes($approvalPath, $raw)
    $pin = (Get-FileHash -LiteralPath $approvalPath -Algorithm SHA256).Hash.ToLowerInvariant()
    function Assert-ApprovalFailure($Path, $Pin, $ExpectedObserved, $Case, $Counter) {
        $observed = 'sentinel'
        $output = [Collections.Generic.List[object]]::new()
        $caught = $null
        try {
            Read-Ws3ApprovalSnapshot -Path $Path -ExpectedDigest $Pin -SourceRoot $sourceRoot -BackupRoot $backupRoot -ObservedDigest ([ref]$observed) | ForEach-Object { $output.Add($_) }
        } catch { $caught = $_ }
        Assert-Check ($null -ne $caught) "$Case throws"
        Assert-Check ($caught.Exception -is [IO.InvalidDataException] -and
            $caught.Exception.Message -ceq 'Invalid approval snapshot.' -and
            $null -eq $caught.Exception.InnerException) "$Case sanitized invalid-authority exception"
        Assert-Check ($caught.Exception.Data['Ws3Counter'] -ceq $Counter) "$Case counter"
        Assert-Check ($output.Count -eq 0) "$Case no output"
        Assert-Check ($observed -ceq $ExpectedObserved) "$Case observed digest"
    }
    $observed = 'sentinel'
    $result = @(Read-Ws3ApprovalSnapshot -Path $approvalPath -ExpectedDigest $pin.ToUpperInvariant() -SourceRoot $sourceRoot -BackupRoot $backupRoot -ObservedDigest ([ref]$observed))
    Assert-Check ($result.Count -eq 1) 'matching snapshot emits exactly one object'
    Assert-Check (($result[0].Bytes -is [byte[]]) -and [Convert]::ToBase64String($result[0].Bytes) -ceq [Convert]::ToBase64String($raw)) 'matching raw bytes'
    Assert-Check ($result[0].Sha256 -ceq $pin -and $observed -ceq $pin) 'lowercase returned and observed digest'
    [IO.File]::WriteAllText($approvalPath, $policy.Insert(1, ' '), [Text.UTF8Encoding]::new($false))
    $different = (Get-FileHash -LiteralPath $approvalPath -Algorithm SHA256).Hash.ToLowerInvariant()
    Assert-ApprovalFailure $approvalPath $pin $different 'whitespace mismatch'
    [IO.File]::WriteAllBytes($approvalPath, $raw)
    Assert-ApprovalFailure $approvalPath '' $null 'missing pin'
    Assert-ApprovalFailure $approvalPath ('g' * 64) $null 'malformed pin'
    Assert-ApprovalFailure $approvalPath ('a' * 63) $null 'short pin'
    Assert-ApprovalFailure (Join-Path $approvalDir 'missing.json') $pin $null 'missing file'
    foreach ($root in $sourceRoot, $backupRoot) {
        $inside = Join-Path $root 'approvals.json'
        [IO.File]::WriteAllBytes($inside, $raw)
        Assert-ApprovalFailure $inside $pin $null 'inside root'
    }
    Assert-ApprovalFailure $approvalDir $pin $null 'directory leaf'
    $locked = [IO.File]::Open($approvalPath, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
    try { Assert-ApprovalFailure $approvalPath $pin $null 'unreadable locked file' } finally { $locked.Dispose() }
    $streamPath = $approvalPath + ':fixture'
    Set-Content -LiteralPath $approvalPath -Stream 'fixture' -Value 'synthetic stream' -NoNewline
    Assert-ApprovalFailure $streamPath $pin $null 'named stream path'
    Assert-ApprovalFailure $approvalPath $pin $null 'default leaf with ADS' 'altStreams'
    Remove-Item -LiteralPath $approvalPath -Stream 'fixture'
    $junction = Join-Path $approvalFixture 'redirect'
    New-Item -ItemType Junction -Path $junction -Target $approvalDir | Out-Null
    try { Assert-ApprovalFailure (Join-Path $junction 'approvals.json') $pin $null 'reparse ancestor' 'reparse' } finally { [IO.Directory]::Delete($junction) }
    $link = Join-Path $approvalDir 'link.json'
    New-Item -ItemType Junction -Path $link -Target $sourceRoot | Out-Null
    try { Assert-ApprovalFailure $link $pin $null 'reparse leaf' 'reparse' }
    finally { [IO.Directory]::Delete($link) }

    $exact = [Text.Encoding]::UTF8.GetBytes($policy.PadRight($ws3MaxApprovalBytes))
    [IO.File]::WriteAllBytes($approvalPath, $exact)
    $exactPin = (Get-FileHash -LiteralPath $approvalPath).Hash.ToLowerInvariant()
    $observed = $null
    $result = @(Read-Ws3ApprovalSnapshot -Path $approvalPath -ExpectedDigest $exactPin -SourceRoot $sourceRoot -BackupRoot $backupRoot -ObservedDigest ([ref]$observed))
    Assert-Check ($result.Count -eq 1 -and $result[0].Bytes.Length -eq 1048576 -and
        [Convert]::ToBase64String($result[0].Bytes) -ceq [Convert]::ToBase64String($exact) -and
        $result[0].Sha256 -ceq $exactPin -and $observed -ceq $exactPin) 'exact 1 MiB raw snapshot'

    [IO.File]::WriteAllBytes($approvalPath, [Text.Encoding]::UTF8.GetBytes($policy.PadRight($ws3MaxApprovalBytes + 1)))
    $oversizePin = (Get-FileHash -LiteralPath $approvalPath).Hash
    Assert-ApprovalFailure $approvalPath $oversizePin $null 'matching pin at 1 MiB plus 1'

    # Relax sharing only in the fixture opener. Append after the first real read so
    # the length check sees exactly 1 MiB and the sentinel must observe the growth.
    Initialize-GrowingApprovalFixture
    # Swap only the opener in a scoped copy. Keep all checks and the read loop intact.
    $body = (Get-Command Read-Ws3ApprovalSnapshot).ScriptBlock.ToString()
    $nativeOpen = '[Ws3RestoreNative]::OpenApproval($Path)'
    Assert-Check ($body.Contains($nativeOpen)) 'fixture opener injection point exists'
    [IO.File]::WriteAllBytes($approvalPath, $exact)
    & {
        $fixtureOpen = '[Ws3GrowingApprovalFixture]::new($Path)'
        Set-Item -LiteralPath Function:\local:Read-Ws3ApprovalSnapshot -Value ([scriptblock]::Create($body.Replace($nativeOpen, $fixtureOpen)))
        Assert-ApprovalFailure $approvalPath $exactPin $null 'growth past 1 MiB during the read'
    }
    Assert-Check ([Ws3GrowingApprovalFixture]::ReadCalls -gt 1 -and
        [Ws3GrowingApprovalFixture]::BytesRead -eq 1048577 -and
        ([IO.FileInfo]::new($approvalPath)).Length -eq 1048578) 'read stops at sentinel despite surplus bytes'

    # Supply a different real handle with identical bytes. Let native identity
    # validation reject it independently of hashing and the path preflight.
    [IO.File]::WriteAllBytes($approvalPath, $raw)
    $otherApproval = Join-Path $approvalDir 'other.json'
    [IO.File]::WriteAllBytes($otherApproval, $raw)
    & {
        $fixtureOpen = '[Ws3RestoreNative]::OpenApproval($otherApproval)'
        Set-Item -LiteralPath Function:\local:Read-Ws3ApprovalSnapshot -Value ([scriptblock]::Create($body.Replace($nativeOpen, $fixtureOpen)))
        Assert-ApprovalFailure $approvalPath $pin $null 'different opened file identity' 'reparse'
    }

    # Redirect the already-checked parent before open. The target has the pinned bytes.
    $movedAuthority = Join-Path $approvalFixture 'moved-authority'
    $global:Ws3ApprovalRedirectFixture = @{ Original=$approvalDir; Moved=$movedAuthority; Fired=$false }
    $fault = Set-PSBreakpoint -Script $scriptPath -Command Add-Ws3RestoreNativeSupport -Action {
        $case = $global:Ws3ApprovalRedirectFixture
        [IO.Directory]::Move($case.Original, $case.Moved)
        New-Item -ItemType Junction -Path $case.Original -Target $case.Moved | Out-Null
        $case.Fired = $true
    }
    try {
        Assert-ApprovalFailure $approvalPath $pin $null 'parent redirected after preflight' 'reparse'
        Assert-Check $global:Ws3ApprovalRedirectFixture.Fired 'redirect was installed between preflight and open'
    } finally {
        Remove-PSBreakpoint -Breakpoint $fault
        if ($global:Ws3ApprovalRedirectFixture.Fired) { [IO.Directory]::Delete($approvalDir) }
        Remove-Variable -Scope Global -Name Ws3ApprovalRedirectFixture
    }
} finally {
    [IO.Directory]::Delete($approvalFixture, $true)
}
Assert-Check (-not (Test-Path -LiteralPath $approvalFixture)) 'approval fixture removed'
'F53(b) approval reader / Option C group 1: schema 2 raw pin, whitespace mismatch, invalid/unsafe inputs, exact/+1/growth bounds, handle identity and redirection passed'
[pscustomobject]@{ assertions = $assertions; status = 'passed' } | ConvertTo-Json -Compress
