$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\..\package\Reopen.ps1"
. "$PSScriptRoot\..\package\Watcher.ps1"

function Assert-Case($Condition,$Message) {
    if (!$Condition) { throw "$case / $variant - $Message" }
}
function Enter-StageAWatcher { return $broker }
function Read-StageAWatcherInterval($Run,$Phase) {
    $trace.Add($Phase)
    $index = [array]::IndexOf($phases,$Phase)
    $sample = @{runId=$Run;phase=$Phase;fromTick=[long]$index;toTick=[long]($index+1)
        watcherPid=20;supervisorPid=10;supervisor='Healthy';coverageComplete=$true
        sessionHealthy=$true;timeHealthy=$true;spaceHealthy=$true;writersSafe=$true;watcherHealthy=$true}
    if ($index -ge $exitIndex) { $sample.supervisor='Exited' }
    if ($case -ceq 'ContinuousHealthThroughHandback' -and $Phase -ceq $faultPhase) {
        if ($variant -ceq 'gap') { $sample.fromTick++ } else { $sample[$variant]=$false }
    }
    return $sample
}
function Invoke-StageASeal($Writer,$Watcher,$Run,$Phase,$Plan) {
    $trace.Add("seal-$Phase")
    if (![object]::ReferenceEquals($Writer,$writerView) -or ![object]::ReferenceEquals($Watcher,$watcherView) -or
        [object]::ReferenceEquals($Writer,$Watcher) -or $Run -cne $expectedRun) { throw 'Seal adapter substitution' }
    if ($Phase -ceq 'A' -and $failMeasurement) { throw 'Failed measurement' }
    if ($Phase -ceq 'A-return' -and $variant -ceq 'badReturnAnchor') { throw 'Anchor readback failed' }
    return @{digest='a'*64;head='b'*64}
}
function Invoke-StageAPublish($Watcher,$Run,$Plan,$Io) {
    $trace.Add('marker')
    if (![object]::ReferenceEquals($Watcher,$watcherView) -or $Run -cne $expectedRun) { throw 'Wrong publisher' }
    return @{run=$Run;stage='A';measurementDigest='a'*64;returnDigest='a'*64}
}
function Claim-StageAWatcherReturn($Run,$Reason) {
    $trace.Add("claim-$Reason")
    return @{exclusiveClaim=$true;runId=$Run;reason=$Reason;preQuit=$pins}
}
function Read-StageAWatcherSafety($Run,$Attempt) {
    $trace.Add('safety')
    $seal = if (($failMeasurement -or $exitIndex -eq 0) -and $variant -cne 'falseVerified') { 'Failed' } else { 'Verified' }
    return @{runId=$Run;attempt=$Attempt;pins=$pins.Clone();utc=$at;independentLimitedWatcher=$true
        coverageComplete=$true;writersDrained=$true;profileSafe=($variant -cne 'unsafeProfile')
        zeroProfileWrites=$true;containmentVerified=$true;signInSafetyVerified=$true;holdDisabled=$true
        guardProcesses=0;taskInstances=0;hungWriters=0;sealState=$seal;anchorState=$seal
        independentIncidentSafety=($variant -cne 'unprovenIncident');population='Empty'}
}
function Request-StageAReopen($Run,$Attempt) { $trace.Add('launch') }
function Read-StageAReopenHealth($Run,$Attempt,$DeadlineUtc) {
    return @{runId=$Run;attempt=$Attempt;coverageComplete=$true;utc=$at.AddSeconds(5);state='Ready'
        mainCount=1;image=$pins.image;sid=$pins.sid;session=1;integrity=$pins.integrity
        sameMainThroughoutDwell=$true;responsiveThroughoutDwell=$true;loopbackAppReadyForMain=$true
        pid=42;createdUtc=$at;dwellStartUtc=$at.AddSeconds(1);attemptExitVerified=$false;appProcesses=1}
}

$expectedRun='20261212T120000Z-watcher'
$at=[datetime]::SpecifyKind([datetime]'2026-12-12T12:01:00',[DateTimeKind]::Utc)
$pins=@{image='C:\Users\28030\AppData\Local\Programs\OpenMausBot\OpenMausBot.exe';operator='28030';session=1
    integrity='S-1-16-8192';sid='S-1-5-21-1-2-3-4';rawSha256='a'*64;publisher='publisher';arguments=''
    originalPid=8;originalUtc=$at.AddMinutes(-1);fixedLocalNtfs=$true;nonRedirected=$true
    trustedPublisher=$true;approvedArguments=$true;originalMainVerified=$true}
$phases='BeforeSeal','BeforeReturn','AfterReturn','Handback'
$cases=[ordered]@{
    ExitBeforeSealing=@('incident')
    ExitAfterSealing=@('recovery')
    ContinuousHealthThroughHandback=@('gap','coverageComplete','sessionHealthy','timeHealthy','spaceHealthy','writersSafe','watcherHealthy')
    OnlySafeReturn=@('unsafeProfile','unprovenIncident','falseVerified')
    IndependentAnchors=@('valid','aliased','badReturnAnchor')
    NoProofRetry=@('sealFault')
    FailedMeasurementSuppressesMarker=@('sealFault')
}
foreach ($case in $cases.Keys) {
    foreach ($variant in $cases[$case]) {
        $faultPhases=if ($case -ceq 'ContinuousHealthThroughHandback') { $phases } else { 'none' }
        foreach ($faultPhase in $faultPhases) {
            $writerView=[object]::new()
            $watcherView=[object]::new()
            $broker=@{runId=$expectedRun;startTick=[long]0;supervisorPid=10;watcherPid=20
                independentLimitedWatcherVerified=$true;writer=$writerView;watcher=$watcherView;plan=@{};io=@{}}
            if ($variant -ceq 'aliased') { $broker.watcher=$writerView }
            $exitIndex=switch ($case) { 'ExitBeforeSealing' {0} 'ExitAfterSealing' {1} default {4} }
            $failMeasurement=$variant -cin 'unprovenIncident','falseVerified','sealFault'
            $trace=[Collections.Generic.List[string]]::new()
            $outcome=Invoke-StageAWatcher
            Assert-Case ($outcome.release -ceq 'HOLD') 'Release escaped HOLD'
            switch ($case) {
                'ExitBeforeSealing' {
                    Assert-Case (($trace -join ',') -ceq 'BeforeSeal,BeforeReturn,claim-SupervisorLoss,safety,launch,AfterReturn,Handback' -and
                        $outcome.returnStatus -ceq 'Ready' -and !$outcome.markerPublished) 'Wrong incident recovery'
                }
                'ExitAfterSealing' {
                    Assert-Case (($trace -join ',') -ceq 'BeforeSeal,seal-A,BeforeReturn,claim-SupervisorLoss,safety,launch,AfterReturn,seal-A-return,marker,Handback' -and
                        $outcome.status -ceq 'Published' -and $outcome.monitoredThroughHandback) 'Lost sealed recovery'
                }
                'ContinuousHealthThroughHandback' {
                    Assert-Case ($trace[-1] -ceq $faultPhase -and !$outcome.monitoredThroughHandback -and
                        $outcome.status -ceq 'Incident') "Continued after fault at $faultPhase"
                }
                'OnlySafeReturn' {
                    Assert-Case ($trace.Contains('safety') -and !$trace.Contains('launch') -and !$trace.Contains('marker') -and
                        $outcome.returnStatus -ceq 'REOPEN_FAILED') 'Unsafe return'
                }
                'IndependentAnchors' {
                    if ($variant -ceq 'valid') {
                        Assert-Case ($outcome.markerPublished -and $trace.Contains('seal-A') -and $trace.Contains('seal-A-return')) 'Missing independent seals'
                    } else { Assert-Case (!$trace.Contains('marker') -and !$outcome.markerPublished) 'Bad anchor published' }
                }
                'NoProofRetry' {
                    Assert-Case (($trace -join ',') -ceq 'BeforeSeal,seal-A,BeforeReturn,claim-Abort,safety,launch,AfterReturn,Handback') 'Retried or resumed proof'
                }
                'FailedMeasurementSuppressesMarker' {
                    Assert-Case (!$outcome.measurementSealed -and $outcome.returnStatus -ceq 'Ready' -and
                        $outcome.monitoredThroughHandback -and !$trace.Contains('marker') -and !$outcome.markerPublished) 'Published failed measurement'
                }
            }
        }
    }
    "PASS $case"
}
