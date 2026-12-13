$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/Boundary.ps1"
$builder = "$PSScriptRoot/Build-Package.ps1"
$package = (Resolve-Path "$PSScriptRoot/../package").Path
$frozen = [IO.File]::ReadAllBytes("$package/SHA256SUMS")
$encoding = [Text.UTF8Encoding]::new($false)
# Validate the source set before copying ordinary files into the private root.
$sourceText = & $builder $package
$reference = [Convert]::ToBase64String($frozen)
if ([Convert]::ToBase64String($encoding.GetBytes($sourceText)) -cne $reference) {
    throw 'Source package differs from frozen manifest'
}
foreach ($case in 'clean', 'added', 'missing', 'modified', 'probe') {
    $receipt = $null
    Invoke-BoundaryCase -Receipt ([ref]$receipt) -Body {
        param($request, $root)
        foreach ($file in Get-ChildItem -LiteralPath $package -Force) {
            if ($case -eq 'missing' -and $file.Name -ceq 'Probe.ps1') { continue }
            & $request 'CreateNew' $file.Name
            $target = Join-Path $root $file.Name
            $bytes = [IO.File]::ReadAllBytes($file.FullName)
            if (($case -eq 'modified' -and $file.Name -ceq 'Probe.ps1') -or
                ($case -eq 'probe' -and $file.Name -ceq 'ws3-readonly-probe-r3.ps1')) {
                $bytes[0] = $bytes[0] -bxor 1
            }
            [IO.File]::WriteAllBytes($target, $bytes)
        }
        if ($case -eq 'added') { & $request 'CreateNew' 'extra.txt' }
        $failure = $null
        try {
            $candidate = & $builder $root
            if ([Convert]::ToBase64String($encoding.GetBytes($candidate)) -cne $reference) {
                throw 'Manifest bytes differ'
            }
        } catch { $failure = $_.Exception.Message }
        $expected = @{added='Unexpected package entry'; missing='Missing package file: Probe.ps1'
                      modified='Manifest bytes differ'; probe='Frozen probe mismatch'}
        if ($failure -cne $expected[$case]) { throw "Unexpected $case result: $failure" }
    }
    Assert-BoundaryObservation $receipt
    "$case passed outsideWrites=$($receipt.outsideWrites) privilegedCalls=$($receipt.privilegedCalls)"
}
