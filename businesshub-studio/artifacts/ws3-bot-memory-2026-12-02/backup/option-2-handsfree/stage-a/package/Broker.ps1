# Stage A has no live broker. These reads fail closed until independently
# approved Windows observations and an active A03 ticket lease are available.
function Read-StageABrokerContext { throw 'Active broker context unavailable' }
function Read-StageABrokerPlannedLog([string]$Role) { throw 'Planned broker log unavailable' }
function Request-StageABrokerLaunch([string]$Role) { throw 'Explorer broker unavailable' }
function Read-StageABrokerHelper([string]$Role) { throw 'Helper observation unavailable' }

function Confirm-BrokerField($Record, $Name, $Expected) {
    if ($Record -isnot [Collections.IDictionary] -or
        ![object]::Equals($Record[$Name], $Expected)) { throw "Broker mismatch: $Name" }
}

function Confirm-BrokerLog($Identity, $Existing) {
    if ($Identity -isnot [string] -or [string]::IsNullOrWhiteSpace($Identity) -or
        $Identity.Length -ne $Identity.Trim().Length -or $Identity -match '\p{Cc}' -or
        $Identity -in $Existing) { throw 'Invalid helper log' }
}

function Test-StageABroker {
    [CmdletBinding()] param()
    $ErrorActionPreference = 'Stop'
    $context = Read-StageABrokerContext
    Confirm-BrokerField $context 'activeStageATicket' $true
    Confirm-BrokerField $context 'operator' '28030'
    Confirm-BrokerField $context 'interactiveDesktop' 'WinSta0\Default'
    Confirm-BrokerField $context 'broker' 'Explorer Shell.Application'
    if ($context.sid -isnot [string] -or $context.sid -cnotmatch '\AS-1-5-21-(?:[0-9]+-){3}[0-9]+\z' -or
        $context.nonce -isnot [string] -or $context.nonce -cnotmatch '\A[A-Za-z0-9_-]{1,128}\z') {
        throw 'Missing run identity'
    }
    if ($context.appProcessId -isnot [int] -or $context.appProcessId -le 0) {
        throw 'Expected live app unavailable'
    }
    $segment = '[A-Za-z0-9_-](?:[A-Za-z0-9 _-]*[A-Za-z0-9_-])?'
    $pathPattern = "\A[A-Za-z]:\\(?:$segment\\)+$segment\.ps1\z"
    $entries = @{}
    foreach ($role in 'Supervisor','Watcher') {
        $entry = $context[$role]
        if ($entry -isnot [string] -or $entry -cnotmatch $pathPattern) {
            throw 'Invalid protected entry path'
        }
        $entries[$role] = $entry
    }
    if ([string]::Equals($entries.Supervisor, $entries.Watcher, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Invalid protected entry path'
    }
    $plannedLogs = @{}
    foreach ($role in 'Supervisor','Watcher') {
        $identity = Read-StageABrokerPlannedLog $role
        Confirm-BrokerLog $identity $plannedLogs.Values
        $plannedLogs[$role] = $identity
    }
    foreach ($role in 'Supervisor','Watcher') {
        $null = Request-StageABrokerLaunch $role
    }
    $identities = @($context.appProcessId)
    $logs = @()
    foreach ($role in 'Supervisor','Watcher') {
        $helper = Read-StageABrokerHelper $role
        $entry = $entries[$role]
        $fields = @{
            role = $role
            broker = 'Explorer Shell.Application'
            executable = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
            arguments = ('-NoProfile -NonInteractive -File "{0}"' -f $entry)
            sid = $context.sid
            session = 1
            integrity = 'S-1-16-8192'
            desktop = $context.interactiveDesktop
            handshakeNonce = $context.nonce
        }
        foreach ($key in $fields.Keys) { Confirm-BrokerField $helper $key $fields[$key] }
        foreach ($key in 'limited','outsideAppTree','outsideAppJob','outsideAppConsole',
                  'noInheritedPipes','protectedPaths','privateLocalIpc','independentLog',
                  'survivedParentExit','alive','freshHeartbeat') {
            Confirm-BrokerField $helper $key $true
        }
        if ($helper.processId -isnot [int] -or $helper.processId -le 0 -or
            $helper.processId -in $identities) { throw 'Invalid helper identity' }
        Confirm-BrokerLog $helper.logIdentity $logs
        if (![string]::Equals($helper.logIdentity, $plannedLogs[$role], [StringComparison]::Ordinal)) {
            throw 'Invalid helper log'
        }
        $identities += $helper.processId
        $logs += $helper.logIdentity
        if ($role -eq 'Watcher') { Confirm-BrokerField $helper 'recoveryWithoutSupervisor' $true }
    }
    return 'ReadyForDrain'
}
