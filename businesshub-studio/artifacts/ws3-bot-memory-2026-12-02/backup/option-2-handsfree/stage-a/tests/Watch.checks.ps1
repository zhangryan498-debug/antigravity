$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Boundary.ps1"
. "$PSScriptRoot\..\package\Watch.ps1"

$stubs = @(
    { Read-StageAWatchInterval 'PostClose' }
    { Read-StageAWatchDigest }
    { Wait-StageAWatchSettle 9999 }
    { Start-StageAWatchPreProbe }
    { Complete-StageAWatchFinalReadback ([object]::new()) }
    { Invoke-StageAWatch }
)
foreach ($stub in $stubs) {
    $receipt=$null
    Invoke-BoundaryCase {
        $denied=$false
        try { & $stub } catch { $denied=$true }
        if (!$denied) { throw "Unmocked entry accepted: $stub" }
    } ([ref]$receipt)
    Assert-BoundaryObservation $receipt
    "$stub outsideWrites=$($receipt.outsideWrites) privilegedCalls=$($receipt.privilegedCalls)"
}

& {
    $calls = [Collections.Generic.List[int]]::new()
    function Start-Sleep([int]$Milliseconds) { $calls.Add($Milliseconds) }
    Wait-StageAWatchSettle 10000
    if ($calls.Count -ne 1 -or $calls[0] -ne 10000) { throw 'Wrong settle delay' }
}

function Read-StageAWatchInterval([string]$Phase) {
    $trace.Add($Phase)
    if ($Phase -ceq 'PostClose') { return $initial }
    if ($Phase -ceq 'PreProbe') { return $pre }
    if ($Phase -ceq 'FinalReadback') { return $final }
    throw 'Unexpected observation request'
}
function Read-StageAWatchDigest {
    $trace.Add('scan')
    $scans.Dequeue()
}
function Wait-StageAWatchSettle([int]$Milliseconds) {
    $trace.Add("wait$Milliseconds")
}

$cases = [ordered]@{
    Pass=$null
    QuietScansOnly=@('final','exclusionHeld',$null)
    WrongDrain=@('initial','drainResult','Pending')
    CoverageGap=@('final','fromMs',10007L)
    CoverageOverlap=@('final','fromMs',10005L)
    LostObserver=@('final','observerId','other')
    WrongRun=@('second','runId','other')
    StaleFirst=@('first','startMs',1L)
    EarlySecond=@('second','startMs',10003L)
    Jitter1=$null
    Jitter16=$null
    JitterLostTime=@('pre','timeHealthy',$false)
    JitterShortCoverage=@('pre','toMs',10006L)
    PreGap=@('pre','fromMs',3L)
    PreOverlap=@('pre','fromMs',1L)
    ImpossibleDate=@('all','runId','99999999T999999Z-bad')
    February30=@('all','runId','20260230T120000Z-bad')
    PaddedObserver=@('all','observerId',' observer1 ')
    NewlineObserver=@('all','observerId',"obs`n1")
    NulObserver=@('all','observerId',"obs`01")
    ChangedTree=@('second','digest',('b'*64))
    InvalidDigest=@('first','digest','')
    FirstCached=@('first','refreshed',$false)
    SecondCached=@('second','refreshed',$false)
    ScanIdentity=@('second','observerId','other')
    ReversedScan=@('second','endMs',0L)
    IncompleteReadback=@('final','finalReadbackComplete',$false)
    BeforeScan=@('final','readbackMs',10004L)
    AfterCoverage=@('final','readbackMs',10009L)
    UnknownWriterCount=@('final','writers',$null)
    CoercedPrivilege=@('final','limited','true')
}
$flags = 'limited','exclusionHeld','jobsStopped','processCoverage','taskInstanceCoverage','accessKnown',
         'sessionHealthy','timeHealthy','spaceHealthy','heartbeatHealthy'
$counts = 'appProcesses','providerProcesses','backupProcesses','writers','newWork','observerGaps'
foreach ($phase in 'initial','pre','final','first','second') {
    foreach ($key in 'etwEnabled','directoryWatcher') {
        $cases.Add("$phase-$key-enabled",@($phase,$key,$true))
        $cases.Add("$phase-$key-missing",@($phase,$key,$null))
        $cases.Add("$phase-$key-string",@($phase,$key,'false'))
    }
}
foreach ($phase in 'initial','pre','final') {
    foreach ($key in $flags) { $cases.Add("$phase-$key",@($phase,$key,$false)) }
    foreach ($key in $counts) { $cases.Add("$phase-$key",@($phase,$key,1)) }
}
foreach ($name in $cases.Keys) {
    $receipt = $null
    Invoke-BoundaryCase {
        param($request,$root)
        $run = '20261212T120000Z-synthetic'
        $initial = @{runId=$run;observerId='observer1';phase='PostClose';fromMs=0L;toMs=2L;
                     drainResult='ReadyForPostCloseInventory'}
        foreach ($key in $flags) { $initial[$key]=$true }
        foreach ($key in $counts) { $initial[$key]=0 }
        $initial.etwEnabled=$false
        $initial.directoryWatcher=$false
        $jitter = switch ($name) {
            Jitter1 { 1L }
            { $_ -in 'Jitter16','JitterLostTime','JitterShortCoverage' } { 16L }
            default { 0L }
        }
        $pre=$initial.Clone()
        $pre.phase='PreProbe'
        $pre.fromMs=2L
        $pre.toMs=10006L + $jitter
        $final = $initial.Clone()
        $final.phase='FinalReadback'
        $final.fromMs=$pre.toMs
        $final.toMs=10008L + $jitter
        $final.readbackMs=10007L + $jitter
        $final.finalReadbackComplete=$true
        $first = @{runId=$run;observerId='observer1';startMs=3L;endMs=4L;digest=('a'*64);refreshed=$true}
        $first.etwEnabled=$false
        $first.directoryWatcher=$false
        $second=$first.Clone()
        $second.startMs=10004L + $jitter
        $second.endMs=10006L + $jitter
        $records=@{initial=$initial;pre=$pre;final=$final;first=$first;second=$second}
        $trace=[Collections.Generic.List[string]]::new()
        $positive = $name -in 'Pass','Jitter1','Jitter16'
        $phase = $null
        if (!$positive) {
            $phase,$key,$value=$cases[$name]
            if ($phase -eq 'all') {
                foreach ($record in $records.Values) { $record[$key]=$value }
            } elseif ($name.EndsWith('-missing')) {
                $records[$phase].Remove($key)
            } else {
                $records[$phase][$key]=$value
            }
        }
        $scans=[Collections.Queue]::new()
        $scans.Enqueue($first)
        $scans.Enqueue($second)
        $failed=$false
        $result=[Collections.Generic.List[object]]::new()
        $attestations=0
        $probes=0
        $probeExit=$null
        try {
            $verified=Start-StageAWatchPreProbe
            $attestations++
            $probes++
            $probeExit=0
            $result.Add((Complete-StageAWatchFinalReadback $verified))
        } catch { $failed=$true }
        $expectedCalls=[int]($positive -or $phase -eq 'final')
        if ($attestations -ne $expectedCalls -or $probes -ne $expectedCalls -or
            ($expectedCalls -and $probeExit -ne 0)) { throw "Wrong phase boundary: $name" }
        if ($positive) {
            if ($failed -or $result.Count -ne 1 -or $result[0] -cne 'WatchVerifiedThroughFinalReadback' -or
                ($trace -join ',') -cne 'PostClose,scan,wait10000,scan,PreProbe,FinalReadback') { throw 'Invalid positive receipt' }
            $replayed=$false
            try { $null=Complete-StageAWatchFinalReadback $verified; $replayed=$true } catch {}
            if ($replayed) { throw 'Accepted a consumed receipt' }
            if ($name -eq 'Pass') {
                $scans.Enqueue($first)
                $scans.Enqueue($second)
                if ((Invoke-StageAWatch) -cne 'WatchVerifiedThroughFinalReadback') { throw 'Invalid wrapper receipt' }
            }
        } elseif (!$failed -or $result.Count) { throw "Expected denial: $name" }
    } ([ref]$receipt)
    Assert-BoundaryObservation $receipt
    if ($receipt.targets.Count -ne 0) { throw 'Unexpected dispatch' }
    "$name outsideWrites=$($receipt.outsideWrites) privilegedCalls=$($receipt.privilegedCalls)"
}
"PASS $($cases.Count) synthetic watch cases"
