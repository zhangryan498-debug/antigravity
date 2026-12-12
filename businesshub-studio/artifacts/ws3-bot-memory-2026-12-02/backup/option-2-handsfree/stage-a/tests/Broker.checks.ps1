$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Boundary.ps1"
. "$PSScriptRoot\..\package\Broker.ps1"

function Read-StageABrokerContext { return $script:ticket }
function Read-StageABrokerPlannedLog($Role) { return $script:plannedLogs[$Role] }
function Request-StageABrokerLaunch($Role) {
    if ($Role -cnotin 'Supervisor','Watcher' -or $Role -in $script:launches) { throw 'Unexpected launch' }
    $script:launches += $Role
}
function Read-StageABrokerHelper($Role) {
    if (($script:launches -join ',') -cne 'Supervisor,Watcher') { throw 'Incomplete launch' }
    $script:reads += $Role
    return $script:helpers[$Role]
}

$cases = [ordered]@{
    ExpectedLiveApp = @()
    AlteredArguments = @('Supervisor','arguments','-NoProfile','arguments')
    HelperLoss = @('Watcher','alive',$false,'alive')
    FailedParentExitSurvival = @('Supervisor','survivedParentExit',$false,'survivedParentExit')
    IndependentRecoveryUnavailable = @('Watcher','recoveryWithoutSupervisor',$false,'recoveryWithoutSupervisor')
    WrongSession = @('Supervisor','session',2,'session')
    WrongSid = @('Watcher','sid','unknown','sid')
    ElevatedIntegrity = @('Supervisor','integrity','S-1-16-12288','integrity')
    WrongDesktop = @('Watcher','desktop','unknown','desktop')
    ReplayedHandshake = @('Watcher','handshakeNonce','old','handshakeNonce')
    LiveAppPid = @('Supervisor','processId',17,'Invalid helper identity')
    DuplicatePid = @('Watcher','processId',31,'Invalid helper identity')
    SharedLog = @('Watcher','logIdentity','Supervisor.log','Invalid helper log')
    WrongBroker = @('Supervisor','broker','unknown','broker')
    WrongExecutable = @('Watcher','executable','powershell.exe','executable')
}
$pathError = 'Invalid protected entry path'
$preflight = [ordered]@{
    InactiveTicket = @('activeStageATicket',$false,'Broker mismatch: activeStageATicket')
    NoLiveApp = @('appProcessId',0,'Expected live app unavailable')
    RelativeEntry = @('Supervisor','package\Supervisor.ps1',$pathError)
    UncEntry = @('Watcher','\\host\package\Watcher.ps1',$pathError)
    NullEntry = @('Supervisor',$null,$pathError)
    MissingEntry = @('Watcher',$null,$pathError)
    TraversalEntry = @('Supervisor','D:\Protected\..\Supervisor.ps1',$pathError)
    DuplicateEntry = @('Watcher','D:\Protected Package\Supervisor.ps1',$pathError)
    CaseOnlyEntry = @('Watcher','d:\protected package\supervisor.ps1',$pathError)
    BlankSegment = @('Watcher','D:\ \Watcher.ps1',$pathError)
    PaddedSegment = @('Watcher','D:\Protected \Watcher.ps1',$pathError)
    PaddedLeaf = @('Supervisor','D:\Protected\ Supervisor.ps1',$pathError)
    UnicodeEntry = @('Watcher',("D:\Pack{0}ge\Watcher.ps1" -f [char]0xe1),$pathError)
    EmptyNonce = @('nonce','','Missing run identity')
    NewlineNonce = @('nonce',('abc' + [char]10),'Missing run identity')
    ControlNonce = @('nonce',('a' + [char]0 + 'b'),'Missing run identity')
    OversizedNonce = @('nonce',('a' * 129),'Missing run identity')
}
$plannedDenials = [ordered]@{
    PlannedPaddedLog = @('Watcher',' Watcher.log ')
    PlannedNulLog = @('Supervisor',('sup' + [char]0 + 'log'))
    PlannedDuplicateLog = @('Watcher','SUPERVISOR.LOG')
}
$cases.Add('MismatchedLog', @('Watcher','logIdentity','other.log','Invalid helper log'))
$cases.Add('PaddedLog', @('Watcher','logIdentity',' Supervisor.log ','Invalid helper log'))
$cases.Add('ControlLog', @('Watcher','logIdentity',('log' + [char]10 + 'id'),'Invalid helper log'))
$cases.Add('NulLog', @('Supervisor','logIdentity',('log' + [char]0 + 'id'),'Invalid helper log'))
$cases.Add('CaseOnlyLog', @('Watcher','logIdentity','SUPERVISOR.LOG','Invalid helper log'))
foreach ($field in 'limited','outsideAppTree','outsideAppJob','outsideAppConsole','noInheritedPipes',
         'protectedPaths','privateLocalIpc','independentLog','freshHeartbeat') {
    $cases.Add("Refuse-$field", @('Watcher',$field,'true',$field))
}

foreach ($name in (@($cases.Keys) + @($preflight.Keys) + @($plannedDenials.Keys))) {
    $boundary = $null
    Invoke-BoundaryCase {
        param($request, $root)
        $script:reads = @()
        $script:launches = @()
        $script:ticket = @{
            activeStageATicket = $true
            appProcessId = 17
            operator = '28030'
            interactiveDesktop = 'WinSta0\Default'
            broker = 'Explorer Shell.Application'
            sid = 'S-1-5-21-1-2-3-1001'
            nonce = [guid]::NewGuid().ToString('N')
            Supervisor = 'D:\Protected Package\Supervisor.ps1'
            Watcher = 'D:\Protected Package\Watcher.ps1'
        }
        $script:plannedLogs = @{ Supervisor = 'Supervisor.log'; Watcher = 'Watcher.log' }
        $script:helpers = @{}
        $processId = 30
        foreach ($role in 'Supervisor','Watcher') {
            $processId++
            $script:helpers[$role] = @{
                role = $role
                broker = 'Explorer Shell.Application'
                executable = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
                arguments = ('-NoProfile -NonInteractive -File "D:\Protected Package\{0}.ps1"' -f $role)
                sid = 'S-1-5-21-1-2-3-1001'
                session = 1
                integrity = 'S-1-16-8192'
                desktop = 'WinSta0\Default'
                handshakeNonce = $script:ticket.nonce
                processId = $processId
                logIdentity = "$role.log"
                limited = $true
                outsideAppTree = $true
                outsideAppJob = $true
                outsideAppConsole = $true
                noInheritedPipes = $true
                protectedPaths = $true
                privateLocalIpc = $true
                independentLog = $true
                survivedParentExit = $true
                alive = $true
                freshHeartbeat = $true
                recoveryWithoutSupervisor = ($role -eq 'Watcher')
            }
        }
        $mutation = $cases[$name]
        $expectedError = ''
        if ($plannedDenials.Contains($name)) {
            $role, $value = $plannedDenials[$name]
            $script:plannedLogs[$role] = $value
            $expectedError = 'Invalid helper log'
        } elseif ($preflight.Contains($name)) {
            $field, $value, $expectedError = $preflight[$name]
            if ($name -eq 'MissingEntry') { $script:ticket.Remove($field) }
            else { $script:ticket[$field] = $value }
        } elseif ($mutation.Count) {
            $expectedError = $mutation[3]
            if ($expectedError -ceq $mutation[1]) { $expectedError = 'Broker mismatch: ' + $expectedError }
            $script:helpers[$mutation[0]][$mutation[1]] = $mutation[2]
        }
        $failure = ''
        $result = [Collections.Generic.List[object]]::new()
        try { Test-StageABroker | ForEach-Object { $result.Add($_) } } catch { $failure = $_.Exception.Message }
        if ($expectedError) {
            if (($preflight.Contains($name) -or $plannedDenials.Contains($name)) -and ($script:launches.Count -or $script:reads.Count)) {
                throw "Preflight dispatched a helper for $name"
            }
            if ($mutation.Count -and $mutation[1] -eq 'logIdentity') {
                if (($script:launches -join ',') -cne 'Supervisor,Watcher' -or
                    $script:reads[-1] -cne $mutation[0]) { throw "Missing observed log check for $name" }
            }
            if ($failure -cne $expectedError -or $result.Count) {
                throw "Wrong denial for $name ($failure)"
            }
        } elseif ($failure -or $result.Count -ne 1 -or $result[0] -cne 'ReadyForDrain' -or
                  ($script:reads -join ',') -cne 'Supervisor,Watcher') { throw "Unexpected drain result ($failure)" }
        & $request 'CreateNew' 'checked'
    } ([ref]$boundary)
    Assert-BoundaryObservation $boundary
    if ($boundary.created.Count -ne 1) { throw 'Missing private evidence' }
    Write-Output "PASS $name outsideWrites=0 privilegedCalls=0"
}
Write-Output "PASS $($cases.Count + $preflight.Count + $plannedDenials.Count) synthetic cases ($($preflight.Count + $plannedDenials.Count) preflight denials)"
