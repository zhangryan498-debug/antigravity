param([Parameter(Mandatory)][string]$PackageRoot)

$ErrorActionPreference = 'Stop'
$expected = @(
    'Broker.ps1', 'Drain.ps1', 'Evidence.ps1', 'Handback.ps1', 'Hold.ps1',
    'Pins.ps1', 'Probe.ps1', 'Publish.ps1', 'Receipt.ps1', 'Reopen.ps1',
    'Seal.ps1', 'StageA.ps1', 'Ticket.ps1', 'Timeline.ps1', 'Watch.ps1',
    'Watcher.ps1', 'ws3-readonly-probe-r3.ps1'
)
[Array]::Sort($expected, [StringComparer]::Ordinal)
$entries = @(Get-ChildItem -LiteralPath $PackageRoot -Force)
foreach ($entry in $entries) {
    if ($entry.PSIsContainer -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        ($entry.Name -cne 'SHA256SUMS' -and $expected -cnotcontains $entry.Name)) {
        throw 'Unexpected package entry'
    }
}
$lines = foreach ($name in $expected) {
    if ($entries.Name -cnotcontains $name) { throw "Missing package file: $name" }
    $bytes = [IO.File]::ReadAllBytes([IO.Path]::Combine($PackageRoot, $name))
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $digest = [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '') }
    finally { $sha.Dispose() }
    if ($name -ceq 'ws3-readonly-probe-r3.ps1' -and
        ($digest -cne 'E2488D80AB94270BD138319133328C3D543EB3FB877460A0F471A23A0438394F' -or $bytes.Length -ne 34988)) {
        throw 'Frozen probe mismatch'
    }
    "$digest  $($bytes.Length)  $name"
}
[string]::Join("`n", $lines) + "`n"
