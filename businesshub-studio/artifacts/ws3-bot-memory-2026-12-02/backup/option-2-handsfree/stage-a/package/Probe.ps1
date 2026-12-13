# Stage A has no live launch adapter. Only the isolated harness replaces these.
function Confirm-StageAProbeAggregate([string]$Stdout, [string]$Stderr) { throw 'Aggregate validation unavailable' }
function Read-StageAProbeReadiness { throw 'Approved probe window unavailable' }
function Invoke-StageAFixedProbeChild($Invocation, [IO.TextReader]$InputReader) {
    throw 'Limited child adapter unavailable'
}

$script:attemptedProbeRuns = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)

function Invoke-StageAProbe {
    [CmdletBinding(PositionalBinding=$false)] param()
    $ErrorActionPreference = 'Stop'
    $ready = Read-StageAProbeReadiness
    foreach ($field in 'activeStageATicket','evidenceReady','timelineReady','brokerVerified','drainVerified','limitedSupervisor') {
        Assert-WatchField $ready $field $true
    }
    if ($ready.runId -isnot [string] -or $ready.runId -cnotmatch '\A[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9_-]{1,128}\z') {
        throw 'Missing probe run identity'
    }
    Assert-StageAPins
    $before = Invoke-StageAHoldCheck Before
    Assert-WatchField $before 'phase' 'Before'
    Assert-WatchField $before 'safe' $true
    $digest = Get-StageAProbeDigest
    $expected = (Get-StageAPinDigests).probeSha256
    if ($digest -isnot [string] -or ![string]::Equals($expected,$digest,[StringComparison]::OrdinalIgnoreCase)) {
        throw 'Pre-probe digest mismatch'
    }
    $invocation = @{
        executable = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
        arguments = @('-NoProfile','-NonInteractive','-File',([IO.Path]::Combine($PSScriptRoot,'ws3-readonly-probe-r3.ps1')))
        version = '5.1'
        integrity = 'Limited'
        fresh = $true
    }
    $watch = Start-StageAWatchPreProbe
    $state = $null
    if ($null -eq $watch -or !$script:watchReceipts.TryGetValue($watch,[ref]$state) -or
        ![string]::Equals($ready.runId,$state.run,[StringComparison]::Ordinal)) { throw 'Missing matching watch' }
    if (!$script:attemptedProbeRuns.Add($ready.runId)) { throw 'Probe already attempted' }

    $reader = [IO.StringReader]::new("QUIESCENT $($digest.ToLowerInvariant())`r`n")
    try {
        $result = Invoke-StageAFixedProbeChild $invocation $reader
    } finally {
        $reader.Dispose()
        # Attempt all independent final checks even when the child or a check fails.
        try {
            $postDigest = Get-StageAProbeDigest
        } finally {
            try { $after = Invoke-StageAHoldCheck After $before }
            finally { $coverage = Complete-StageAWatchFinalReadback $watch }
        }
    }
    if (![object]::Equals($coverage,'WatchVerifiedThroughFinalReadback') -or
        ![object]::Equals($postDigest,$digest)) { throw 'Post-probe verification failed' }
    Assert-WatchField $after 'phase' 'After'
    Assert-WatchField $after 'safe' $true
    Assert-WatchField $result 'exited' $true
    Assert-WatchField $result 'exitCode' 0
    Assert-WatchField $result 'stderr' ''
    if ($result.stdout -isnot [string] -or [string]::IsNullOrWhiteSpace($result.stdout)) { throw 'Missing aggregate stdout' }
    # The A11 validator consumes streams in memory before any persistence.
    $aggregate = Confirm-StageAProbeAggregate $result.stdout $result.stderr
    Assert-WatchField $aggregate 'aggregateOnly' $true
    $aggregate
}
