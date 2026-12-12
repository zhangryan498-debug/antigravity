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
function Get-StageAPlatform { $platformFixture }
function Open-StageAProbe { [IO.MemoryStream]::new($bytes.probeSha256) }
function Start-StageABlobReader($Start) {
    $prefix = '--no-replace-objects cat-file blob 54804cc8305f159524a98ebb1ef261601b04d176:businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/'
    if ($Start.WorkingDirectory -ine 'D:\work\antigravity' -or $Start.FileName -ine 'C:\Program Files\Git\cmd\git.exe') {
        throw 'Wrong Git source'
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
    if ($case -eq 'checkoutOnly') { $process.ExitCode = 1 }
    $process | Add-Member ScriptMethod WaitForExit {}
    $process | Add-Member ScriptMethod Dispose { $this.StandardOutput.BaseStream.Dispose(); $this.StandardError.Dispose() }
    $process
}

$keys = 'probeSha256','gateBlobSha256','backupBlobSha256'
$cases = @('entry','receipt','checkoutOnly','commit','commitTrailingNull','host','operator','trustedLocalModules','fixedLocalNtfsRoots')
foreach ($key in $keys) { $cases += "raw-$key","reported-$key","reportedTrailingNull-$key" }
foreach ($case in $cases) {
    $observation = $null
    Invoke-BoundaryCase -Receipt ([ref]$observation) -Body {
        param($request,$root)
        $platformFixture = @{ host='worker1'; operator='worker1\28030'; trustedLocalModules=$true; fixedLocalNtfsRoots=$true }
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
            host { $platformFixture.host = 'other'; $expectedError = 'Host or operator mismatch' }
            operator { $platformFixture.operator = 'other\28030'; $expectedError = 'Host or operator mismatch' }
            trustedLocalModules { $platformFixture.trustedLocalModules = 'unknown'; $expectedError = 'Unverified trustedLocalModules' }
            fixedLocalNtfsRoots { $platformFixture.fixedLocalNtfsRoots = $false; $expectedError = 'Unverified fixedLocalNtfsRoots' }
        }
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
