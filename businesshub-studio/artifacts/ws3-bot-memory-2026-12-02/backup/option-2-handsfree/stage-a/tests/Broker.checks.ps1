$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Boundary.ps1"
. "$PSScriptRoot\..\package\Broker.ps1"

function Read-StageABrokerContext { return $script:ticket }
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
foreach ($field in 'limited','outsideAppTree','outsideAppJob','outsideAppConsole','noInheritedPipes',
         'protectedPaths','privateLocalIpc','independentLog','freshHeartbeat') {
    $cases.Add("Refuse-$field", @('Watcher',$field,'true',$field))
}

foreach ($name in $cases.Keys) {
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
        if ($mutation.Count) { $script:helpers[$mutation[0]][$mutation[1]] = $mutation[2] }
        $failure = ''
        $result = @()
        try { $result = @(Test-StageABroker) } catch { $failure = $_.Exception.Message }
        if ($mutation.Count) {
            if ($failure -notin @($mutation[3], ('Broker mismatch: ' + $mutation[3])) -or $result.Count) {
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
Write-Output "PASS $($cases.Count) synthetic cases"
