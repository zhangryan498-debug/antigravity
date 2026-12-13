# Observation timestamps use the observer's monotonic clock.
function Read-StageAWatchInterval([string]$Phase) { throw 'Watch observation unavailable' }
function Read-StageAWatchDigest { throw 'Refreshed metadata unavailable' }
function Wait-StageAWatchSettle([int]$Milliseconds) {
    if ($Milliseconds -ne 10000) { throw 'Invalid watch settle interval' }
    Start-Sleep -Milliseconds $Milliseconds
}

function Assert-WatchField($Record, $Key, $Expected) {
    if ($Record -isnot [Collections.IDictionary] -or
        !([Collections.IDictionary]$Record).Contains($Key) -or
        ![object]::Equals($Expected, $Record[$Key])) { throw "Invalid watch field: $Key" }
}

function Assert-WatchInterval($Record, $Phase, $Run, $Observer, $Start) {
    Assert-WatchField $Record 'phase' $Phase
    Assert-WatchField $Record 'runId' $Run
    Assert-WatchField $Record 'observerId' $Observer
    Assert-WatchField $Record 'etwEnabled' $false
    Assert-WatchField $Record 'directoryWatcher' $false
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
    Assert-WatchField $Scan 'etwEnabled' $false
    Assert-WatchField $Scan 'directoryWatcher' $false
    Assert-WatchField $Scan 'refreshed' $true
    if ($Scan.startMs -isnot [long] -or $Scan.endMs -isnot [long] -or
        $Scan.startMs -lt 0 -or $Scan.endMs -lt $Scan.startMs -or
        $Scan.digest -isnot [string] -or $Scan.digest -cnotmatch '\A[0-9a-f]{64}\z') {
        throw 'Invalid metadata scan'
    }
}

# The caller carries an opaque receipt. Its verified boundary stays private
# and can be consumed only once, including when final verification fails.
$script:watchReceipts = [Runtime.CompilerServices.ConditionalWeakTable[object,object]]::new()

function Start-StageAWatchPreProbe {
    [CmdletBinding()] param()
    $ErrorActionPreference = 'Stop'
    $initial = Read-StageAWatchInterval 'PostClose'
    $utc = [datetime]::MinValue
    if ($initial.runId -isnot [string] -or $initial.runId -cnotmatch '\A[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9_-]{1,128}\z' -or
        ![datetime]::TryParseExact($initial.runId.Substring(0,16), "yyyyMMdd'T'HHmmss'Z'",
            [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]'AssumeUniversal,AdjustToUniversal',
            [ref]$utc) -or
        $initial.observerId -isnot [string] -or [string]::IsNullOrWhiteSpace($initial.observerId) -or
        $initial.observerId.Length -ne $initial.observerId.Trim().Length -or $initial.observerId -match '\p{Cc}' -or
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
    if (($second.startMs - $firstEnd) -lt 10000 -or
        ![string]::Equals($digest,$second.digest,[StringComparison]::Ordinal)) { throw 'Metadata comparison failed' }
    $secondEnd = $second.endMs
    $pre = Read-StageAWatchInterval 'PreProbe'
    Assert-WatchInterval $pre 'PreProbe' $run $observer $covered
    if ($pre.toMs -lt $secondEnd) { throw 'Incomplete pre-probe coverage' }
    $receipt = [object]::new()
    $script:watchReceipts.Add($receipt, @{run=$run; observer=$observer; covered=$pre.toMs})
    return $receipt
}

function Complete-StageAWatchFinalReadback($Receipt) {
    $state = $null
    if ($null -eq $Receipt -or !$script:watchReceipts.TryGetValue($Receipt,[ref]$state) -or
        !$script:watchReceipts.Remove($Receipt)) { throw 'Missing verified pre-probe receipt' }
    $final = Read-StageAWatchInterval 'FinalReadback'
    Assert-WatchInterval $final 'FinalReadback' $state.run $state.observer $state.covered
    Assert-WatchField $final 'finalReadbackComplete' $true
    if ($final.readbackMs -isnot [long] -or $final.readbackMs -lt $state.covered -or
        $final.readbackMs -gt $final.toMs) { throw 'Readback outside watch coverage' }
    'WatchVerifiedThroughFinalReadback'
}

function Invoke-StageAWatch {
    [CmdletBinding()] param()
    Complete-StageAWatchFinalReadback (Start-StageAWatchPreProbe)
}
