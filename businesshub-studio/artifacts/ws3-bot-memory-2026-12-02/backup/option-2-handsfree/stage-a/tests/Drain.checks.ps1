$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Boundary.ps1"
. "$PSScriptRoot\..\package\Drain.ps1"

# Each adapter records its call before returning the independent observation.
function Read-StageADrainReadiness {
    $trace.Add('ready')
    $copy = $ready.Clone()
    if ($trace.Contains('wait')) { $copy.activeTurns = 0; if ($name -eq 'LateJob') { $copy.conflictingJobs = 1 } }
    if ($name -like 'Dictionary*') {
        $record = [Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
        foreach ($key in $copy.Keys) { $record.Add($key,$copy[$key]) }
        return $record
    }
    return $copy
}
function Read-StageADrainInventory {
    $trace.Add('inventory')
    if ($name -eq 'ReusedPid' -and $trace.Contains('wait')) { $processes[0].creationTicks++ }
    @{runId=$run;complete=$true;unknownWriters=$unknown;processes=$processes}
}
function Wait-StageAExtendedDrain([int]$TimeoutMs) {
    $trace.Add('wait')
    if ($TimeoutMs -ne 30000) { throw 'Wrong drain budget' }
    $waitReceipt
}
function Request-StageAGracefulRootClose([int]$ProcessId,[long]$CreationTicks) {
    $trace.Add('close')
    if ($ProcessId -ne 41 -or $CreationTicks -ne 1234L) { throw 'Wrong quit target' }
    $closeReceipt
}
function Read-StageADrainExit { $trace.Add('exit'); $exitReceipt }

$initial = 'ready'
$inventory = "$initial,inventory"
$waited = "$inventory,wait"
$late = "$waited,ready"
$full = "$late,inventory,close,exit"
$cases = [ordered]@{
    DictionaryCamelCase=@($full,'')
    DictionaryPascalCase=@($inventory,'Drain mismatch: rootId')
    NullRootTicks=@($inventory,'Drain mismatch: rootTicks')
    BothNullAppRoot=@($inventory,'Drain mismatch: appRootId')
    'Ack-runId'=@("$late,inventory,close",'Drain mismatch: runId')
    'Ack-rootId'=@("$late,inventory,close",'Drain mismatch: rootId')
    'Ack-rootTicks'=@("$late,inventory,close",'Drain mismatch: rootTicks')
    ExpectedLiveApp=@($full,'')
    NonAsciiDigit=@($initial,'Invalid drain run')
    InvalidUtc=@($initial,'Invalid drain run')
    EmbeddedNullRole=@($inventory,'Unknown process role')
    Timeout=@($waited,'Drain mismatch: timedOut')
    Deadline=@($waited,'Drain deadline expired')
    ActiveProvider=@("$late",'Drain mismatch: activeProviders')
    ForceDuringQuit=@("$late,inventory,close",'Drain mismatch: forceAttempted')
    Busy=@($waited,'Drain mismatch: activeTurns')
    LateJob=@($late,'Drain mismatch: conflictingJobs')
    ReusedPid=@("$late,inventory",'Drain mismatch: rootTicks')
    UnknownWriter=@($inventory,'Drain mismatch: unknownWriters')
    WrongSession=@($inventory,'Drain mismatch: session')
    UnauthorizedHelper=@($inventory,'Drain mismatch: authorized')
    WrongApp=@($inventory,'Drain mismatch: image')
    MissingWatcher=@($inventory,'Incomplete inventory')
    Declined=@("$late,inventory,close",'Drain mismatch: accepted')
    ForcedClose=@($full,'Drain mismatch: forceAttempted')
    Unclean=@($full,'Drain mismatch: cleanExit')
}
$gates = 'activeStageATicket','offlinePacketAccepted','persistentReturnVerified','hePauseReceiptVerified',
         'priorRoutineStatesRecorded','brokerProofsFresh','brokerResult','conflictingJobs','forceCloseRequested',
         'loggedRunId','loggedEvidencePath'
foreach ($field in $gates) { $cases["Gate-$field"] = @($initial,"Drain mismatch: $field") }
$counts = 'roots','children','tray','helpers','providers','backupProcesses','replacements','jobs','writers'
foreach ($field in $counts) { $cases["Survivor-$field"] = @($full,"Drain mismatch: $field") }

foreach ($name in $cases.Keys) {
    $boundary = $null
    try {
        Invoke-BoundaryCase {
            param($request,$privateRoot)
            $trace = [Collections.Generic.List[string]]::new()
            $run = '20261212T210000Z-drain'
            if ($name -eq 'NonAsciiDigit') { $run = [string][char]0x0662 + $run.Substring(1) }
            if ($name -eq 'InvalidUtc') { $run = '20261332T250000Z-drain' }
            $ready = @{
                runId=$run; loggedRunId=$run; loggedEvidencePath="D:\WS3-Evidence\$run\A"
                activeStageATicket=$true; offlinePacketAccepted=$true; persistentReturnVerified=$true
                hePauseReceiptVerified=$true; priorRoutineStatesRecorded=$true; brokerProofsFresh=$true
                brokerResult='ReadyForDrain'; conflictingJobs=0; forceCloseRequested=$false
                rootId=41; rootTicks=1234L; supervisorId=42; supervisorTicks=1235L
                watcherId=43; watcherTicks=1236L; extendedTimeoutMs=30000; activeTurns=1; activeProviders=0
            }
            $processes = @(
                @{role='Root'; image='OpenMausBot.exe'; processId=41; creationTicks=1234L}
                @{role='Supervisor'; processId=42; creationTicks=1235L}
                @{role='Watcher'; processId=43; creationTicks=1236L}
                @{role='AppChild'; processId=44; creationTicks=1237L; appRootId=41; appRootTicks=1234L}
            )
            foreach ($row in $processes) { $row.session=1; $row.authorized=$true }
            $unknown = 0
            $waitReceipt = @{runId=$run;timedOut=$false;elapsedMs=20000;activeTurns=0}
            $closeReceipt = @{runId=$run;rootId=41;rootTicks=1234L;accepted=$true;forceAttempted=$false}
            $exitReceipt = @{runId=$run;rootId=41;rootTicks=1234L;complete=$true;cleanExit=$true;forceAttempted=$false}
            foreach ($field in $counts) { $exitReceipt[$field]=0 }
            switch -Wildcard ($name) {
                'Gate-*' {
                    $key = $name.Substring(5)
                    if ($key -eq 'forceCloseRequested') { $ready[$key]=$true }
                    else { $ready.Remove($key) }
                }
                'Survivor-*' { $exitReceipt[$name.Substring(9)]=1 }
                'DictionaryPascalCase' {
                    foreach ($key in 'rootId','rootTicks') {
                        $value = $ready[$key]
                        $ready.Remove($key)
                        $ready[($key.Substring(0,1).ToUpperInvariant() + $key.Substring(1))] = $value
                    }
                }
                'NullRootTicks' { $ready.rootTicks=$null }
                'BothNullAppRoot' {
                    $ready.rootId=$null
                    $processes[3].appRootId=$null
                    $processes=$processes[3,0,1,2]
                }
                'Ack-*' { $closeReceipt[$name.Substring(4)] = 'wrong' }
                'Timeout' { $waitReceipt.timedOut=$true }
                'Deadline' { $waitReceipt.elapsedMs=30000 }
                'ActiveProvider' { $ready.activeProviders=1 }
                'ForceDuringQuit' { $closeReceipt.forceAttempted=$true }
                'Busy' { $waitReceipt.activeTurns=1 }
                'UnknownWriter' { $unknown=1 }
                'EmbeddedNullRole' { $processes[3].role = 'App' + [char]0 + 'Child' }
                'WrongSession' { $processes[0].session=2 }
                'UnauthorizedHelper' { $processes[1].authorized=$false }
                'WrongApp' { $processes[0].image='other.exe' }
                'MissingWatcher' { $processes=$processes[0,1,3] }
                'Declined' { $closeReceipt.accepted=$false }
                'ForcedClose' { $exitReceipt.forceAttempted=$true }
                'Unclean' { $exitReceipt.cleanExit=$false }
            }
            $result = [Collections.Generic.List[object]]::new()
            $failure = ''
            try { Invoke-StageADrain | ForEach-Object { $result.Add($_) } } catch { $failure=$_.Exception.Message }
            $expectedTrace,$expectedError = $cases[$name]
            if (($trace -join ',') -cne $expectedTrace -or $failure -cne $expectedError) {
                throw "Unexpected $name trace [$trace] error [$failure]"
            }
            if ($expectedError) {
                if ($result.Count) { throw 'Output on denial' }
            } elseif ($result.Count -ne 1 -or $result[0] -cne 'ReadyForPostCloseInventory') { throw 'Wrong handoff' }
            & $request 'CreateNew' 'checked'
        } ([ref]$boundary)
        if ($boundary.targets.Count -ne 1 -or $boundary.targets[0] -cne (Join-Path $boundary.root 'checked')) {
            throw 'Unexpected effect'
        }
    } finally {
        Assert-BoundaryObservation $boundary
        Write-Output "$name outsideWrites=$($boundary.outsideWrites) privilegedCalls=$($boundary.privilegedCalls)"
    }
}
Write-Output "PASS $($cases.Count) synthetic drain cases"
