$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. "$PSScriptRoot\Boundary.ps1"
. "$PSScriptRoot\..\package\Pins.ps1"

$version = $PSVersionTable.PSVersion
if ($version.Major -ne 5 -or $version.Minor -ne 1) { throw 'Requires Windows PowerShell 5.1' }
"Windows PowerShell $version"
$pins = Get-StageAPinDigests
if ($pins.probeSha256 -cne 'E2488D80AB94270BD138319133328C3D543EB3FB877460A0F471A23A0438394F' -or
    $pins.gateBlobSha256 -cne '937DD44704831B5B113B25D780B8489E88C7A677FA7BDD81BEB2426C2ED820F0' -or
    $pins.backupBlobSha256 -cne '4627E508A21C1C0FE7F7463E5685CC61737B5C7B9E2EC572659E3187BD6EBB81') { throw 'Frozen pins changed' }

# Independent known answers for binary inputs 00 FF {00,01,02} 0D 0A.
function Get-StageAPinDigests {
    @{
        probeSha256 = 'bb75760ffc0f888b518da7651eb752baa55e1525c75c573d8735835edb6c3c01'
        gateBlobSha256 = '78b616c5b9b6b3c72b82dfeb33a404b9705c640c2277e8ca150b6d70bd9449d4'
        backupBlobSha256 = 'a21a155fe9307503abbd44454cd70138b3c25925596e53fe49ad0df9a35ad108'
    }
}
function Get-StageAIdentity { $identityFixture }
function Get-StageAVolume($Root) { $volumeFixture }
function Get-StageAAttributes($Path) {
    if ($Path -eq $faultPath) { return $faultFlags }
    if ($Path -match '\.(exe|ps1|psd1)$') { return [IO.FileAttributes]::Normal }
    return [IO.FileAttributes]::Directory
}

function Get-StageAModules($Name, [switch]$ListAvailable) {
    $systemHome = 'C:\Windows\System32\WindowsPowerShell\v1.0'
    $base = "$systemHome\Modules\$Name"
    $module = @{ Name=$Name; ModuleBase=$base; Path="$base\$Name.psd1" }
    if (!$ListAvailable -and $Name -ne 'ScheduledTasks') { $module.ModuleBase = $systemHome }
    if ($Name -eq 'Microsoft.PowerShell.Utility') {
        if ($ListAvailable) {
            switch ($case) {
                missingModule { return }
                duplicateAvailable { $module }
                availablePath { $module.Path = 'X:\shadow.psd1' }
                availableBase { $module.ModuleBase = $systemHome }
                moduleNameNull { $module.Name += [char]0 }
                availablePathNull { $module.Path += [char]0 }
                availableBaseNull { $module.ModuleBase += [char]0 }
            }
        } else {
            switch ($case) {
                duplicateLoaded { $module }
                loadedPath { $module.Path = 'X:\shadow.psd1' }
                loadedBase { $module.ModuleBase = 'X:\other' }
                loadedPathNull { $module.Path += [char]0 }
                loadedBaseNull { $module.ModuleBase += [char]0 }
            }
        }
    }
    if (!$ListAvailable -and $Name -eq 'ScheduledTasks') {
        if ($case -eq 'scheduledHome') { $module.ModuleBase = $systemHome }
        elseif ($case -ne 'scheduledLoaded') { return }
    }
    $module
}

function Open-StageAProbe($Path) {
    if (![string]::Equals($Path,$probePath,[StringComparison]::OrdinalIgnoreCase)) { throw 'Wrong probe source' }
    [IO.MemoryStream]::new($bytes.probeSha256)
}
function Start-StageABlobReader($Start) {
    $prefix = '--no-replace-objects cat-file blob 54804cc8305f159524a98ebb1ef261601b04d176:businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/'
    if ($Start.WorkingDirectory -ine 'D:\work\antigravity' -or ![string]::Equals($Start.FileName,'D:\tools\git\cmd\git.exe',[StringComparison]::OrdinalIgnoreCase)) {
        throw 'Wrong Git source'
    }
    $gitEnvironment = @($Start.EnvironmentVariables.Keys | Where-Object { $_ -like 'GIT_*' })
    if ($gitEnvironment.Count -ne 1 -or $Start.EnvironmentVariables['GIT_NO_LAZY_FETCH'] -cne '1') {
        throw 'Unexpected Git environment'
    }
    $key = switch -CaseSensitive ($Start.Arguments) {
        ($prefix + 'WS3-Gates.ps1') { 'gateBlobSha256' }
        ($prefix + 'Backup-BotMemory.ps1') { 'backupBlobSha256' }
        default { throw 'Wrong Git command or source object' }
    }
    $requests.Add($key)
    $process = [pscustomobject]@{
        StandardOutput = @{ BaseStream = [IO.MemoryStream]::new($bytes[$key]) }
        StandardError = [IO.StringReader]::new('')
        ExitCode = 0
    }
    if ($case -eq 'stderr') { $process.StandardError = [IO.StringReader]::new('synthetic diagnostic') }
    if ($case -eq 'checkoutOnly') { $process.ExitCode = 1 }
    $process | Add-Member ScriptMethod WaitForExit {}
    $process | Add-Member ScriptMethod Dispose { $this.StandardOutput.BaseStream.Dispose(); $this.StandardError.Dispose() }
    $process
}

$keys = 'probeSha256','gateBlobSha256','backupBlobSha256'
$cases = @('entry','receipt','checkoutOnly','commit','commitTrailingNull','host','operator','trustedLocalModules','fixedLocalNtfsRoots')
foreach ($key in $keys) { $cases += "raw-$key","reported-$key","reportedTrailingNull-$key" }
$moduleFailures = 'missingModule','duplicateAvailable','duplicateLoaded','availablePath','availableBase','loadedPath','loadedBase',
    'availablePathNull','availableBaseNull','loadedPathNull','loadedBaseNull','moduleNameNull','scheduledHome'
$cases += $moduleFailures
$cases += 'scheduledLoaded','stderr','nullReceipt','nonzeroReceipt','uppercaseCommit','hostNull','operatorNull','rawDigestNull',
    'missingDirectory','redirectedDirectory','volumeNull','wrongFormat','gitMissing','gitRedirected','gitParentRedirected',
    'probeMissing','probeRedirected','manifestMissing','manifestRedirected'
$probePath = [IO.Path]::GetFullPath("$PSScriptRoot\..\package\ws3-readonly-probe-r3.ps1")
# Child of the invoking shell; the process exits with the focused suite.
$env:GIT_STAGE_A_SYNTHETIC = 'remove-me'
$env:GIT_NO_LAZY_FETCH = '0'
foreach ($case in $cases) {
    $observation = $null
    Invoke-BoundaryCase -Receipt ([ref]$observation) -Body {
        param($request,$root)
        $machine = [string][char]0x6587 + [char]0x548C
        $identityFixture = @{ host=$machine; operator=$machine + '\28030' }
        $volumeFixture = @{ DriveType=[IO.DriveType]::Fixed; DriveFormat='NTFS' }
        $faultPath = $null
        $faultFlags = $null
        $gitPath = 'D:\tools\git\cmd\git.exe'
        $manifest = 'C:\Windows\System32\WindowsPowerShell\v1.0\Modules\ScheduledTasks\ScheduledTasks.psd1'
        $report = Get-StageAPinDigests
        $report.gateCommit = '54804cc8305f159524a98ebb1ef261601b04d176'
        $report.exitCode = 0
        $requests = [Collections.Generic.List[string]]::new()
        $bytes = @{}
        $expectedError = $null
        for ($i = 0; $i -lt $keys.Count; $i++) {
            $key = $keys[$i]
            $bytes[$key] = [byte[]](0,255,$i,13,10)
            if ($case -eq 'receipt') {
                $report[$key] = $report[$key].Substring(0,32).ToUpperInvariant() + $report[$key].Substring(32)
            }
            if ($case -eq "reportedTrailingNull-$key") {
                $report[$key] += [char]0
                $expectedError = "Receipt mismatch: $key"
            }
            if ($case -eq "raw-$key") { $bytes[$key][0] = 1; $expectedError = "Raw mismatch: $key" }
            if ($case -eq "reported-$key") { $report[$key] = '0' * 64; $expectedError = "Receipt mismatch: $key" }
        }
        switch ($case) {
            checkoutOnly {
                # Even a zero-status receipt and the correct bytes on stdout cannot replace a missing Git object.
                $expectedError = 'Git blob unavailable'
            }
            commit { $report.gateCommit = '0' * 40; $expectedError = 'Receipt exit or commit mismatch' }
            commitTrailingNull { $report.gateCommit += [char]0; $expectedError = 'Receipt exit or commit mismatch' }
            host { $identityFixture.host = 'other'; $expectedError = 'Host or operator mismatch' }
            operator { $identityFixture.operator = 'other\28030'; $expectedError = 'Host or operator mismatch' }
            trustedLocalModules { $faultPath = $manifest; $faultFlags = [IO.FileAttributes]::Directory; $expectedError = 'File mismatch' }
            fixedLocalNtfsRoots { $volumeFixture.DriveType = [IO.DriveType]::Network; $expectedError = 'Volume mismatch' }
            wrongFormat { $volumeFixture.DriveFormat = 'FAT32'; $expectedError = 'Volume mismatch' }
            volumeNull { $volumeFixture.DriveFormat += [char]0; $expectedError = 'Volume mismatch' }
            hostNull { $identityFixture.host += [char]0; $expectedError = 'Host or operator mismatch' }
            operatorNull { $identityFixture.operator += [char]0; $expectedError = 'Host or operator mismatch' }
            rawDigestNull {
                function Get-StageAProbeDigest { $report.probeSha256 + [char]0 }
                $expectedError = 'Raw mismatch: probeSha256'
            }
            nullReceipt { $report = $null; $expectedError = 'Receipt exit or commit mismatch' }
            nonzeroReceipt { $report.exitCode = 1; $expectedError = 'Receipt exit or commit mismatch' }
            uppercaseCommit { $report.gateCommit = $report.gateCommit.ToUpperInvariant(); $expectedError = 'Receipt exit or commit mismatch' }
            stderr { $expectedError = 'Git blob unavailable' }
            missingDirectory { $faultPath = 'D:\work'; $expectedError = 'Directory mismatch' }
            redirectedDirectory { $faultPath = 'D:\work'; $faultFlags = [IO.FileAttributes]'Directory,ReparsePoint'; $expectedError = 'Directory mismatch' }
            gitMissing { $faultPath = $gitPath; $expectedError = 'File mismatch' }
            probeMissing { $faultPath = $probePath; $expectedError = 'File mismatch' }
            manifestMissing { $faultPath = $manifest; $expectedError = 'File mismatch' }
            gitRedirected { $faultPath = $gitPath; $faultFlags = [IO.FileAttributes]::ReparsePoint; $expectedError = 'File mismatch' }
            probeRedirected { $faultPath = $probePath; $faultFlags = [IO.FileAttributes]::ReparsePoint; $expectedError = 'File mismatch' }
            manifestRedirected { $faultPath = $manifest; $faultFlags = [IO.FileAttributes]::ReparsePoint; $expectedError = 'File mismatch' }
            gitParentRedirected { $faultPath = 'D:\tools'; $faultFlags = [IO.FileAttributes]'Directory,ReparsePoint'; $expectedError = 'Directory mismatch' }
            { $_ -in $moduleFailures } { $expectedError = 'Module provenance mismatch' }
        }
        if ($case -eq 'entry') { Assert-StageALocalDirectory $root }
        $errorText = $null
        try {
            if ($case -eq 'entry') { Assert-StageAPins } else { Assert-StageAPins -Receipt $report }
        } catch { $errorText = $_.Exception.Message }
        if ($expectedError -cne $errorText) { throw "$case expected [$expectedError], got [$errorText]" }
        if (!$expectedError -and ($requests -join ',') -cne 'gateBlobSha256,backupBlobSha256') { throw 'Missing independent object reads' }
    }
    Assert-BoundaryObservation $observation
    if ($observation.targets.Count -ne 0 -or $observation.created.Count -ne 0) { throw 'Unexpected test effect' }
    "PASS $case outsideWrites=0 privilegedCalls=0"
}
