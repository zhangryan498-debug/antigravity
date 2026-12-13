# Fixed live sources and handles require a separate reviewed launch contract.
function Open-StageATicketMutex($Scope) { throw 'Machine lock unavailable' }
function Get-StageATicketSnapshot { throw 'Protected ticket store unavailable' }
function Read-StageATicketPolicy { throw 'Approved release unavailable' }
function Get-StageATicketToken { throw 'Interactive identity unavailable' }
function Get-StageATicketUtc { [datetime]::UtcNow }
function Open-StageATicketRecord($Nonce, $Mode, $Share) { throw 'Exclusive record unavailable' }

function Enter-StageATicketLock {
    $claim = Open-StageATicketMutex 'Machine'
    if ($claim -isnot [hashtable] -or $claim['acquired'] -isnot [bool] -or !$claim['acquired'] -or
        $claim['handle'] -isnot [IDisposable]) { throw 'Machine lock unavailable' }
    if (![string]::Equals($claim['scope'], 'Machine', [StringComparison]::Ordinal)) {
        $claim['handle'].Dispose()
        throw 'Machine lock unavailable'
    }
    return $claim['handle']
}

function Read-StageATicketStore($OperatorSid) {
    $snapshot = Get-StageATicketSnapshot
    if ($snapshot -isnot [hashtable]) { throw 'Unprotected ticket store' }
    foreach ($flag in 'fixedSource','ancestryVerified','inheritanceDisabled') {
        if ($snapshot[$flag] -isnot [bool] -or !$snapshot[$flag]) { throw 'Unprotected ticket store' }
    }
    $allowed = $OperatorSid,'S-1-5-18','S-1-5-32-544'
    if ($snapshot['writerSids'] -isnot [array] -or !$snapshot['writerSids'].Length -or
        [array]::IndexOf($allowed,$snapshot['ownerSid']) -lt 0) { throw 'Unprotected ticket store' }
    foreach ($sid in $snapshot['writerSids']) {
        if ($sid -isnot [string] -or [array]::IndexOf($allowed,$sid) -lt 0) { throw 'Unprotected ticket store' }
    }
    return $snapshot
}

function Read-StageATicketIdentity {
    $token = Get-StageATicketToken
    if ($token -isnot [hashtable]) { throw 'Interactive identity unavailable' }
    if ($token['groupSids'] -isnot [array] -or
        [array]::IndexOf($token['groupSids'],'S-1-5-4') -lt 0) { throw 'Interactive identity required' }
    return $token
}

function New-StageATicketRecord($Nonce) {
    $handle = Open-StageATicketRecord $Nonce ([IO.FileMode]::CreateNew) ([IO.FileShare]::None)
    if ($handle -isnot [IDisposable]) { throw 'Exclusive record unavailable' }
    $handle.Dispose()
}

function Test-TicketExactKeys($Dictionary, $Expected) {
    if ($Dictionary -isnot [hashtable] -or $Dictionary.get_Count() -ne $Expected.Count) { return $false }
    $names = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    foreach ($key in $Dictionary.get_Keys()) {
        if ($key -isnot [string]) { return $false }
        [void]$names.Add($key)
    }
    foreach ($key in $Expected) {
        if ($key -isnot [string] -or !$names.Contains($key)) { return $false }
    }
    return $true
}

function Assert-TicketText($Value, $Expected, $Field) {
    if ($Value -isnot [string] -or $Expected -isnot [string] -or
        [string]::IsNullOrWhiteSpace($Expected) -or
        ![string]::Equals($Value, $Expected, [StringComparison]::Ordinal)) {
        throw "Ticket mismatch: $Field"
    }
}

function Enter-StageATicket {
    [CmdletBinding()] param()
    $ErrorActionPreference = 'Stop'
    $lease = Enter-StageATicketLock
    if ($lease -isnot [IDisposable]) { throw 'Machine lock unavailable' }
    $accepted = $false
    try {
        $policy = Read-StageATicketPolicy
        if ($policy -isnot [hashtable] -or $policy['sid'] -isnot [string] -or
            [string]::IsNullOrWhiteSpace($policy['sid'])) { throw 'Approved release unavailable' }
        $store = Read-StageATicketStore $policy['sid']
        if ($store.Tickets -isnot [array] -or $store.Tickets.Count -ne 1) { throw 'Expected one ticket' }
        $ticket = $store.Tickets[0]
        $identity = Read-StageATicketIdentity
        $fields = 'decisionHash','worker','operator','sid','session','integrity','stage','opens','expires',
                  'nonce','packageHash','returnThread','actions','inputHashes'
        if (!(Test-TicketExactKeys $ticket $fields)) { throw 'Ticket schema mismatch' }
        foreach ($field in $fields) {
            if ($field -in 'actions','inputHashes') { continue }
            Assert-TicketText $ticket[$field] $policy[$field] $field
        }
        Assert-TicketText $policy.decisionHash '3C7A1A7A460877C4C511A9B72C11A6D5E4A38F2F8D56CDF40C43E69C71F35496' 'decisions'
        Assert-TicketText $policy.worker 'worker1' 'worker'
        Assert-TicketText $policy.operator '28030' 'operator'
        Assert-TicketText $policy.session '1' 'session'
        Assert-TicketText $policy.integrity 'S-1-16-8192' 'integrity'
        Assert-TicketText $policy.stage 'A' 'stage'
        foreach ($field in 'worker','operator','sid','session','integrity') {
            Assert-TicketText $identity[$field] $policy[$field] "identity.$field"
        }
        if ($policy.packageHash -cnotmatch '\A[0-9A-Fa-f]{64}\z') { throw 'Invalid package hash' }
        $inputs = $policy.inputHashes
        if ($inputs -isnot [hashtable] -or !$inputs.get_Count() -or
            !(Test-TicketExactKeys $ticket.inputHashes @($inputs.get_Keys()))) { throw 'Invalid input inventory' }
        foreach ($key in $inputs.get_Keys()) {
            if ($inputs[$key] -cnotmatch '\A[0-9A-Fa-f]{64}\z') { throw 'Invalid input inventory' }
            Assert-TicketText $ticket.inputHashes[$key] $inputs[$key] 'inputHashes'
        }
        if ($policy.actions -isnot [array] -or !$policy.actions.Count -or $ticket.actions -isnot [array] -or
            $ticket.actions.Count -ne $policy.actions.Count) { throw 'Invalid action list' }
        for ($i = 0; $i -lt $policy.actions.Count; $i++) {
            Assert-TicketText $ticket.actions[$i] $policy.actions[$i] 'actions'
        }

        $utcStyle = [Globalization.DateTimeStyles]'AssumeUniversal,AdjustToUniversal'
        $utcFormat = "yyyy-MM-dd'T'HH:mm:ss'Z'"
        $opens = [datetime]::ParseExact($policy.opens, $utcFormat, [cultureinfo]::InvariantCulture, $utcStyle)
        $expires = [datetime]::ParseExact($policy.expires, $utcFormat, [cultureinfo]::InvariantCulture, $utcStyle)
        $now = Get-StageATicketUtc
        if ($now -isnot [datetime] -or $now.Kind -ne [DateTimeKind]::Utc -or $now -lt $opens -or $now -ge $expires) {
            throw 'Outside ticket window'
        }

        # Create-only, even after a partial run. Only the lock is released on failure.
        New-StageATicketRecord $ticket.nonce
        $accepted = $true
        # The caller retains the machine lock until the entire run ends.
        return $lease
    } finally {
        if (!$accepted) { $lease.Dispose() }
    }
}
