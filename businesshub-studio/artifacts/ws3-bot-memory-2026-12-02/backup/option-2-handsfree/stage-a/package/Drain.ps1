# Fixed Limited adapters. Only the test harness supplies implementations in Stage A.
function Read-StageADrainReadiness { throw 'Drain readiness unavailable' }
function Read-StageADrainInventory { throw 'Process inventory unavailable' }
function Wait-StageAExtendedDrain([int]$TimeoutMs) { throw 'Turn drain unavailable' }
function Request-StageAGracefulRootClose([int]$ProcessId,[long]$CreationTicks) { throw 'Graceful close unavailable' }
function Read-StageADrainExit { throw 'Exit observation unavailable' }

function Assert-DrainField($Record,$Field,$Expected) {
    if ($null -eq $Expected -or $Record -isnot [Collections.IDictionary] -or
        !([Collections.IDictionary]$Record).Contains($Field) -or ![object]::Equals($Record[$Field],$Expected)) {
        throw "Drain mismatch: $Field"
    }
}

function Assert-DrainReady($State) {
    foreach ($field in 'activeStageATicket','offlinePacketAccepted','persistentReturnVerified',
                        'hePauseReceiptVerified','priorRoutineStatesRecorded','brokerProofsFresh') {
        Assert-DrainField $State $field $true
    }
    Assert-DrainField $State 'brokerResult' 'ReadyForDrain'
    Assert-DrainField $State 'conflictingJobs' 0
    Assert-DrainField $State 'forceCloseRequested' $false
    $utc = [datetime]::MinValue
    if ($State.runId -isnot [string] -or
        $State.runId -cnotmatch '\A[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9_-]{1,128}\z' -or
        ![datetime]::TryParseExact($State.runId.Substring(0,16), "yyyyMMdd'T'HHmmss'Z'",
            [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]'AssumeUniversal,AdjustToUniversal',
            [ref]$utc)) {
        throw 'Invalid drain run'
    }
    Assert-DrainField $State 'loggedRunId' $State.runId
    Assert-DrainField $State 'loggedEvidencePath' ("D:\WS3-Evidence\{0}\A" -f $State.runId)
    if ($State.extendedTimeoutMs -isnot [int] -or $State.extendedTimeoutMs -le 0) { throw 'Invalid drain budget' }
}

function Assert-DrainInventory($Inventory,$State) {
    Assert-DrainField $Inventory 'complete' $true
    Assert-DrainField $Inventory 'runId' $State.runId
    Assert-DrainField $Inventory 'unknownWriters' 0
    if ($Inventory.processes -isnot [array]) { throw 'Missing inventory' }
    $seen = @{}
    $roles = @{}
    $allowedRoles = [string[]]@('Root','Supervisor','Watcher','AppChild','Provider')
    foreach ($item in $Inventory.processes) {
        if ($item.processId -isnot [int] -or $item.processId -le 0 -or $seen.ContainsKey($item.processId) -or
            $item.creationTicks -isnot [long] -or $item.creationTicks -le 0) { throw 'Invalid process identity' }
        $seen[$item.processId] = $true
        Assert-DrainField $item 'authorized' $true
        Assert-DrainField $item 'session' 1
        if ($item.role -isnot [string] -or [array]::IndexOf($allowedRoles,$item.role) -lt 0) {
            throw 'Unknown process role'
        }
        if ($item.role -cin 'Root','Supervisor','Watcher') {
            if ($roles.ContainsKey($item.role)) { throw 'Duplicate process role' }
            $roles[$item.role] = $item
            $prefix = $item.role.ToLowerInvariant()
            Assert-DrainField $State ($prefix + 'Id') $item.processId
            Assert-DrainField $State ($prefix + 'Ticks') $item.creationTicks
        } else {
            Assert-DrainField $item 'appRootId' $State.rootId
            Assert-DrainField $item 'appRootTicks' $State.rootTicks
        }
    }
    foreach ($role in 'Root','Supervisor','Watcher') {
        if (!$roles.ContainsKey($role)) { throw 'Incomplete inventory' }
    }
    Assert-DrainField $roles.Root 'image' 'OpenMausBot.exe'
}

function Invoke-StageADrain {
    [CmdletBinding()] param()
    $ErrorActionPreference = 'Stop'
    $state = Read-StageADrainReadiness
    Assert-DrainReady $state
    Assert-DrainInventory (Read-StageADrainInventory) $state
    $wait = Wait-StageAExtendedDrain $state.extendedTimeoutMs
    Assert-DrainField $wait 'runId' $state.runId
    Assert-DrainField $wait 'timedOut' $false
    Assert-DrainField $wait 'activeTurns' 0
    if ($wait.elapsedMs -isnot [int] -or $wait.elapsedMs -lt 0 -or $wait.elapsedMs -ge $state.extendedTimeoutMs) {
        throw 'Drain deadline expired'
    }
    $current = Read-StageADrainReadiness
    Assert-DrainReady $current
    foreach ($key in 'runId','extendedTimeoutMs','rootId','rootTicks','supervisorId','supervisorTicks','watcherId','watcherTicks') {
        Assert-DrainField $current $key $state[$key]
    }
    Assert-DrainField $current 'activeTurns' 0
    Assert-DrainField $current 'activeProviders' 0
    Assert-DrainInventory (Read-StageADrainInventory) $current
    $ack = Request-StageAGracefulRootClose $current.rootId $current.rootTicks
    Assert-DrainField $ack 'accepted' $true
    Assert-DrainField $ack 'forceAttempted' $false
    foreach ($key in 'runId','rootId','rootTicks') { Assert-DrainField $ack $key $current[$key] }
    $exitState = Read-StageADrainExit
    foreach ($key in 'runId','rootId','rootTicks') { Assert-DrainField $exitState $key $current[$key] }
    Assert-DrainField $exitState 'forceAttempted' $false
    Assert-DrainField $exitState 'complete' $true
    Assert-DrainField $exitState 'cleanExit' $true
    foreach ($field in 'roots','children','tray','helpers','providers','backupProcesses','replacements','jobs','writers') {
        Assert-DrainField $exitState $field 0
    }
    'ReadyForPostCloseInventory'
}
