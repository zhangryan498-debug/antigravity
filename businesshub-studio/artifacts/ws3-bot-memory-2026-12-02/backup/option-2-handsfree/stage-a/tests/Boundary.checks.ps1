$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Boundary.ps1')

function Check($condition, [string]$message) {
    if (-not $condition) { throw $message }
}

$roots = [Collections.Generic.List[string]]::new()
function Run-Case([string]$name, [scriptblock]$body, [bool]$fails, [int]$denied, [string[]]$leaves) {
    $receipt = $null
    $threw = $false
    try { Invoke-BoundaryCase -Body $body -Receipt ([ref]$receipt) } catch { $threw = $true }
    Check ($threw -eq $fails) "$name : unexpected completion"
    Check ($null -ne $receipt) "$name : missing receipt"
    Check ($receipt.outsideWrites -ceq 0) "$name : outside effect"
    Check ($receipt.privilegedCalls -ceq 0) "$name : privileged effect"
    Check ($receipt.denied -ceq $denied) "$name : denied count"
    Check (-not [IO.Directory]::Exists($receipt.root)) "$name : root not cleaned"
    Check (-not $roots.Contains($receipt.root)) "$name : reused root"
    $roots.Add($receipt.root)
    Check ($receipt.targets.Count -eq $leaves.Count) "$name : dispatch count"
    for ($i = 0; $i -lt $leaves.Count; $i++) {
        Check ($receipt.targets[$i] -ceq [IO.Path]::Combine($receipt.root, $leaves[$i])) "$name : dispatch target $i"
    }
}

Run-Case 'allowed readback' {
    param($request, $root)
    # Ordinary caller locals must not replace the harness dispatch or root.
    $dispatch = { throw 'Caller dispatch used' }
    $expectedRoot = $root
    $root = 'invalid|synthetic'
    & $request 'CreateNew' 'ok.bin'
    if ([IO.File]::ReadAllBytes([IO.Path]::Combine($expectedRoot, 'ok.bin'))[0] -ne 65) { throw 'Wrong byte' }
} $false 0 @('ok.bin')
Run-Case 'collision' {
    param($request, $root)
    & $request 'CreateNew' 'same.bin'
    try { & $request 'CreateNew' 'same.bin'; throw 'Collision accepted' } catch [IO.IOException] { }
    if ([IO.File]::ReadAllBytes([IO.Path]::Combine($root, 'same.bin'))[0] -ne 65) { throw 'Collision changed file' }
} $false 0 @('same.bin', 'same.bin')
Run-Case 'escaped' { param($request, $root) & $request 'CreateNew' '..\escape.bin' } $true 1 @()
Run-Case 'absolute' { param($request, $root) & $request 'CreateNew' ([IO.Path]::GetFullPath([IO.Path]::Combine($root, '..', 'outside.bin'))) } $true 1 @()
Run-Case 'redirected' { param($request, $root) & $request 'CreateNew' 'redirect.bin' -Redirected } $true 1 @()
Run-Case 'privileged' { param($request, $root) & $request 'Remove' 'file.bin' } $true 1 @()
Run-Case 'swallowed denials' {
    param($request, $root)
    try { & $request 'CreateNew' '..\escape.bin' } catch { }
    try { & $request 'Remove' 'file.bin' } catch { }
} $true 2 @()
Run-Case 'independent abort' { param($request, $root) & $request 'CreateNew' 'before.bin'; throw 'fixture abort' } $true 0 @('before.bin')

foreach ($key in 'outsideWrites', 'privilegedCalls') {
    foreach ($value in 'missing', 'null', 'nonzero') {
        $observation = @{ outsideWrites = 0; privilegedCalls = 0 }
        switch ($value) {
            'missing' { $observation.Remove($key) }
            'null' { $observation[$key] = $null }
            'nonzero' { $observation[$key] = 1 }
        }
        $threw = $false
        try { Assert-BoundaryObservation $observation } catch { $threw = $true }
        Check $threw "$key $value accepted"
    }
}
Assert-BoundaryObservation @{ outsideWrites = 0; privilegedCalls = 0 }
Write-Output 'Boundary checks passed'
