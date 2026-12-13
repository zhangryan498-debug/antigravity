$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Boundary.ps1"
. "$PSScriptRoot\..\package\Pins.ps1"
. "$PSScriptRoot\..\package\Watch.ps1"
. "$PSScriptRoot\..\package\Probe.ps1"

$pin = 'e2488d80ab94270bd138319133328c3d543eb3fb877460a0f471a23a0438394f'
$gates = 'activeStageATicket','evidenceReady','timelineReady','brokerVerified','drainVerified','limitedSupervisor'
$packagePath = [IO.Path]::GetFullPath("$PSScriptRoot\..\package\ws3-readonly-probe-r3.ps1")
foreach ($entry in @({ Invoke-StageAProbe },{ Invoke-StageAFixedProbeChild },{ Confirm-StageAProbeAggregate })) {
    $boundary = $null
    Invoke-BoundaryCase {
        $denied = $false
        try { & $entry } catch { $denied = $true }
        if (!$denied) { throw 'Unconfigured adapter accepted' }
    } ([ref]$boundary)
    Assert-BoundaryObservation $boundary
    "unconfigured outsideWrites=$($boundary.outsideWrites) privilegedCalls=$($boundary.privilegedCalls)"
}
function Assert-FakeInput([IO.TextReader]$Reader) {
    if (![string]::Equals($Reader.ReadLine(),"QUIESCENT $pin",[StringComparison]::Ordinal) -or
        $null -ne $Reader.ReadLine()) { throw 'Invalid stdin' }
}

function Read-StageAProbeReadiness {
    $trace.Add('ready')
    $ready = @{runId=$run}
    foreach ($gate in $gates) { $ready[$gate] = $case -cne $gate }
    $ready
}
function Assert-StageAPins {
    $trace.Add('pins')
    if ($case -eq 'pins') { throw 'Wrong blob' }
}
function Get-StageAProbeDigest {
    $trace.Add('hash')
    if ($case -eq 'preHash' -or ($case -eq 'postHash' -and $trace.Contains('child'))) { return ('0'*64) }
    $pin.ToUpperInvariant()
}
function Invoke-StageAHoldCheck($Phase,$Before) {
    $trace.Add($Phase)
    if ($Phase -ceq 'After' -and ![object]::ReferenceEquals($Before,$baseline)) { throw 'Wrong hold baseline' }
    if ($Phase -ceq 'Before') { return $baseline }
    @{phase=$Phase;safe=($case -ne 'After')}
}
function Start-StageAWatchPreProbe {
    $trace.Add('watch')
    if ($case -eq 'gap') { throw 'Observer gap' }
    $receipt = [object]::new()
    if ($case -ne 'unverified') {
        $identity = if ($case -eq 'wrongRun') { 'other' } else { $run }
        $script:watchReceipts.Add($receipt,@{run=$identity})
    }
    $receipt
}
function Complete-StageAWatchFinalReadback($Receipt) {
    $trace.Add('final')
    if (!$script:watchReceipts.Remove($Receipt) -or $case -eq 'final') { throw 'Final watch failed' }
    'WatchVerifiedThroughFinalReadback'
}
function Invoke-StageAFixedProbeChild($Invocation,[IO.TextReader]$InputReader) {
    $attempts.Add(1)
    if (($trace -join ',') -cne 'ready,pins,Before,hash,watch') { throw 'Premature child' }
    $trace.Add('child')
    if ($Invocation.Count -ne 5 -or $Invocation.executable -cne 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe' -or
        $Invocation.version -cne '5.1' -or $Invocation.integrity -cne 'Limited' -or
        ![object]::Equals($Invocation.fresh,$true) -or $Invocation.arguments.Count -ne 4 -or
        ($Invocation.arguments -join '|') -cne "-NoProfile|-NonInteractive|-File|$packagePath") { throw 'Wrong launch' }
    Assert-FakeInput $InputReader
    if ($case -eq 'childError') { throw 'Child unavailable' }
    $stdout = if ($case -eq 'empty') { '' } elseif ($case -eq 'body') { 'synthetic private text' } else { 'release=HOLD' }
    $stderr = if ($case -eq 'stderr') { 'synthetic error' } else { '' }
    @{exited=($case -ne 'running');exitCode=[int]($case -eq 'nonzero');stdout=$stdout;stderr=$stderr}
}
function Confirm-StageAProbeAggregate($Stdout,$Stderr) {
    $trace.Add('aggregate')
    if ($Stdout -cne 'release=HOLD' -or $Stderr -cne '') { throw 'Unexpected stream content' }
    @{aggregateOnly=$true}
}

$cases = @('pass','override','premature','extraLine','missingLine','wrongCase','Before','pins','preHash',
    'gap','wrongRun','unverified','postHash','After','final','childError','running','nonzero','empty','stderr','body','replay') + $gates
foreach ($case in $cases) {
    $run = "20261212T010203Z-$case"
    $trace = [Collections.Generic.List[string]]::new()
    $attempts = [Collections.Generic.List[int]]::new()
    $baseline = @{phase='Before';safe=($case -ne 'Before')}
    $boundary = $null
    Invoke-BoundaryCase {
        $denied = $false
        try {
            switch ($case) {
                'override' { Invoke-StageAProbe -ProbePath 'alternate.ps1' }
                'premature' { Invoke-StageAFixedProbeChild @{} ([IO.StringReader]::new('')) }
                'extraLine' { Assert-FakeInput ([IO.StringReader]::new("QUIESCENT $pin`n`n")) }
                'missingLine' { Assert-FakeInput ([IO.StringReader]::new('')) }
                'wrongCase' { Assert-FakeInput ([IO.StringReader]::new("QUIESCENT $($pin.ToUpperInvariant())`n")) }
                default {
                    $output = Invoke-StageAProbe
                    if ($case -eq 'replay') { $trace.Clear(); $null = Invoke-StageAProbe }
                }
            }
        } catch { $denied = $true }
        if ($denied -ne ($case -ne 'pass')) { throw "Unexpected verdict: $case" }
        if ($case -eq 'pass' -and (!$output.aggregateOnly -or
            ($trace -join ',') -cne 'ready,pins,Before,hash,watch,child,hash,After,final,aggregate')) { throw 'Incomplete pass' }
        $launched = $case -in 'pass','postHash','After','final','childError','running','nonzero','empty','stderr','body'
        if ($attempts.Count -ne [int]($launched -or $case -in 'replay','premature')) { throw "Wrong child count: $case" }
        if ($trace.Contains('child') -ne $launched) { throw "Unexpected launch: $case" }
        if ($launched -and ($trace -join ',') -notmatch 'child,hash,After,final') { throw 'Missing final checks' }
    } ([ref]$boundary)
    Assert-BoundaryObservation $boundary
    "$case outsideWrites=$($boundary.outsideWrites) privilegedCalls=$($boundary.privilegedCalls)"
}
