# The admission decision has no live store during Stage A build/review.
function Enter-StageATicketLock { throw 'Machine lock unavailable' }
function Read-StageATicketStore { throw 'Protected ticket store unavailable' }
function Read-StageATicketPolicy { throw 'Approved release unavailable' }
function Read-StageATicketIdentity { throw 'Interactive identity unavailable' }
function Get-StageATicketUtc { [datetime]::UtcNow }
function New-StageATicketRecord($Nonce) { throw 'Exclusive run record unavailable' }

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
        $store = Read-StageATicketStore
        if ($store.Protected -isnot [bool] -or !$store.Protected) { throw 'Unprotected ticket store' }
        if ($store.Tickets -isnot [array] -or $store.Tickets.Count -ne 1) { throw 'Expected one ticket' }
        $ticket = $store.Tickets[0]
        $policy = Read-StageATicketPolicy
        $identity = Read-StageATicketIdentity
        $fields = 'decisionHash','worker','operator','sid','session','integrity','stage','opens','expires',
                  'nonce','packageHash','returnThread','actions','inputHashes'
        if ($ticket -isnot [hashtable] -or $ticket.Count -ne $fields.Count) { throw 'Ticket schema mismatch' }
        foreach ($field in $fields) {
            if (!$ticket.ContainsKey($field)) { throw 'Ticket schema mismatch' }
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
        if ($identity.interactive -isnot [bool] -or !$identity.interactive) { throw 'Interactive identity required' }
        if ($policy.packageHash -cnotmatch '\A[0-9A-Fa-f]{64}\z') { throw 'Invalid package hash' }
        $inputs = $policy.inputHashes
        if ($inputs -isnot [hashtable] -or !$inputs.Count -or $ticket.inputHashes -isnot [hashtable] -or
            $ticket.inputHashes.Count -ne $inputs.Count) { throw 'Invalid input inventory' }
        foreach ($key in $inputs.Keys) {
            if ($key -isnot [string] -or $ticket.inputHashes.Keys -cnotcontains $key -or
                $inputs[$key] -cnotmatch '\A[0-9A-Fa-f]{64}\z') { throw 'Invalid input inventory' }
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
        $created = New-StageATicketRecord $ticket.nonce
        if ($created -isnot [bool] -or !$created) { throw 'Exclusive record unavailable' }
        $accepted = $true
        # The caller retains the machine lock until the entire run ends.
        return $lease
    } finally {
        if (!$accepted) { $lease.Dispose() }
    }
}
