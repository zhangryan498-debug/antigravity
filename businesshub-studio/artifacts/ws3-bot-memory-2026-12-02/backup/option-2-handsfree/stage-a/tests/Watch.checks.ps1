$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Boundary.ps1"
. "$PSScriptRoot\..\package\Watch.ps1"

function Read-StageAWatchInterval([string]$Phase) {
    $trace.Add($Phase)
    if ($Phase -ceq 'PostClose') { return $initial }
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
    CoverageGap=@('final','fromMs',3L)
    CoverageOverlap=@('final','fromMs',1L)
    LostObserver=@('final','observerId','other')
    WrongRun=@('second','runId','other')
    StaleFirst=@('first','startMs',1L)
    EarlySecond=@('second','startMs',10003L)
    LateSecond=@('second','startMs',10005L)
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
foreach ($phase in 'initial','final') {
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
        $final = $initial.Clone()
        $final.phase='FinalReadback'
        $final.fromMs=2L
        $final.toMs=10008L
        $final.readbackMs=10007L
        $final.finalReadbackComplete=$true
        $first = @{runId=$run;observerId='observer1';startMs=3L;endMs=4L;digest=('a'*64);refreshed=$true}
        $second=$first.Clone()
        $second.startMs=10004L
        $second.endMs=10006L
        $records=@{initial=$initial;final=$final;first=$first;second=$second}
        $trace=[Collections.Generic.List[string]]::new()
        if ($name -ne 'Pass') {
            $phase,$key,$value=$cases[$name]
            $records[$phase][$key]=$value
        }
        $scans=[Collections.Queue]::new()
        $scans.Enqueue($first)
        $scans.Enqueue($second)
        $failed=$false
        $result=[Collections.Generic.List[object]]::new()
        try { Invoke-StageAWatch | ForEach-Object { $result.Add($_) } } catch { $failed=$true }
        if ($name -eq 'Pass') {
            if ($failed -or $result.Count -ne 1 -or $result[0] -cne 'WatchVerifiedThroughFinalReadback' -or
                ($trace -join ',') -cne 'PostClose,scan,wait10000,scan,FinalReadback') { throw 'Invalid positive receipt' }
        } elseif (!$failed -or $result.Count) { throw "Expected denial: $name" }
    } ([ref]$receipt)
    Assert-BoundaryObservation $receipt
    if ($receipt.targets.Count -ne 0) { throw 'Unexpected dispatch' }
    "$name outsideWrites=$($receipt.outsideWrites) privilegedCalls=$($receipt.privilegedCalls)"
}
"PASS $($cases.Count) synthetic watch cases"
