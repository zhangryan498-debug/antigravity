# Stage A supplies no live adapters. All times use the observer's monotonic clock.
function Read-StageAWatchInterval([string]$Phase) { throw 'Watch observation unavailable' }
function Read-StageAWatchDigest { throw 'Refreshed metadata unavailable' }
function Wait-StageAWatchSettle([int]$Milliseconds) { throw 'Watch settle unavailable' }

function Assert-WatchField($Record, $Key, $Expected) {
    if ($Record -isnot [Collections.IDictionary] -or
        !([Collections.IDictionary]$Record).Contains($Key) -or
        ![object]::Equals($Expected, $Record[$Key])) { throw "Invalid watch field: $Key" }
}

function Assert-WatchInterval($Record, $Phase, $Run, $Observer, $Start) {
    Assert-WatchField $Record 'phase' $Phase
    Assert-WatchField $Record 'runId' $Run
    Assert-WatchField $Record 'observerId' $Observer
    Assert-WatchField $Record 'fromMs' $Start
    if ($Record.toMs -isnot [long] -or $Record.toMs -lt $Start) { throw 'Invalid interval end' }
    foreach ($field in 'limited','exclusionHeld','jobsStopped','processCoverage','taskInstanceCoverage',
                       'accessKnown','sessionHealthy','timeHealthy','spaceHealthy','heartbeatHealthy') {
        Assert-WatchField $Record $field $true
    }
    foreach ($field in 'appProcesses','providerProcesses','backupProcesses','writers','newWork','observerGaps') {
        Assert-WatchField $Record $field 0
    }
}

function Assert-WatchScan($Scan, $Run, $Observer) {
    Assert-WatchField $Scan 'runId' $Run
    Assert-WatchField $Scan 'observerId' $Observer
    Assert-WatchField $Scan 'refreshed' $true
    if ($Scan.startMs -isnot [long] -or $Scan.endMs -isnot [long] -or
        $Scan.startMs -lt 0 -or $Scan.endMs -lt $Scan.startMs -or
        $Scan.digest -isnot [string] -or $Scan.digest -cnotmatch '\A[0-9a-f]{64}\z') {
        throw 'Invalid metadata scan'
    }
}

function Invoke-StageAWatch {
    [CmdletBinding()] param()
    $ErrorActionPreference = 'Stop'
    $initial = Read-StageAWatchInterval 'PostClose'
    if ($initial.runId -isnot [string] -or $initial.runId -cnotmatch '\A[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9_-]{1,128}\z' -or
        $initial.observerId -isnot [string] -or [string]::IsNullOrWhiteSpace($initial.observerId) -or
        $initial.fromMs -isnot [long] -or $initial.fromMs -lt 0) { throw 'Missing watch identity or start' }
    $run = $initial.runId
    $observer = $initial.observerId
    Assert-WatchInterval $initial 'PostClose' $run $observer $initial.fromMs
    Assert-WatchField $initial 'drainResult' 'ReadyForPostCloseInventory'
    $covered = $initial.toMs
    $first = Read-StageAWatchDigest
    Assert-WatchScan $first $run $observer
    if ($first.startMs -lt $covered) { throw 'Stale first scan' }
    $digest = $first.digest
    $firstEnd = $first.endMs
    $null = Wait-StageAWatchSettle 10000
    $second = Read-StageAWatchDigest
    Assert-WatchScan $second $run $observer
    if (($second.startMs - $firstEnd) -ne 10000 -or
        ![string]::Equals($digest,$second.digest,[StringComparison]::Ordinal)) { throw 'Metadata comparison failed' }
    $secondEnd = $second.endMs
    $final = Read-StageAWatchInterval 'FinalReadback'
    Assert-WatchInterval $final 'FinalReadback' $run $observer $covered
    Assert-WatchField $final 'finalReadbackComplete' $true
    if ($final.readbackMs -isnot [long] -or $final.readbackMs -lt $secondEnd -or
        $final.readbackMs -gt $final.toMs) { throw 'Readback outside watch coverage' }
    'WatchVerifiedThroughFinalReadback'
}
