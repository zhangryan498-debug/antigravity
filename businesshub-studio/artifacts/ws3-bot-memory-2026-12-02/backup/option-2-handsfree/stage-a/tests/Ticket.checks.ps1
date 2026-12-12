$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. "$PSScriptRoot\Boundary.ps1"
. "$PSScriptRoot\..\package\Ticket.ps1"
if ($PSVersionTable.PSVersion.Major -ne 5 -or $PSVersionTable.PSVersion.Minor -ne 1) {
    throw 'Requires Windows PowerShell 5.1'
}
"Windows PowerShell $($PSVersionTable.PSVersion)"

function New-TestTerms {
    @{
        worker='worker1'; operator='28030'; sid='S-1-5-21-11-22-33-1001'; session='1'
        integrity='S-1-16-8192'; stage='A'; nonce='synthetic-nonce-001'
        opens='2030-01-01T00:00:00Z'; expires='2030-01-01T00:10:00Z'
        decisionHash='3C7A1A7A460877C4C511A9B72C11A6D5E4A38F2F8D56CDF40C43E69C71F35496'
        packageHash=('a' * 64); inputHashes=@{probe=('b' * 64); plan=('c' * 64)}
        actions=@('verify-hold','measure'); returnThread='synthetic-He-origin'
    }
}
function Enter-StageATicketLock {
    if ($state.busy -or ($state.lease -and $state.lease.CanWrite)) { throw 'Machine lock unavailable' }
    $state.lease = [IO.MemoryStream]::new()
    return $state.lease
}
function Read-StageATicketPolicy { $policy }
function Read-StageATicketStore { $store }
function Read-StageATicketIdentity { $identity }
function Get-StageATicketUtc { $utc }
function New-StageATicketRecord($Nonce) {
    $state.attempts++
    if ($state.recordBusy -or $state.records.ContainsKey($Nonce)) { return $false }
    $state.records.Add($Nonce,'started')
    return $true
}

$fields = (New-TestTerms).Keys | Where-Object { $_ -notin 'actions','inputHashes' }
$cases = @('accept','empty','multiple','unprotected','unknownProtection','extra','missing',
    'actionOrder','actionExtra','actionScalar','inputName','inputCount','inputProbe','inputPlan',
    'identityWorker','identityOperator','identitySid','identitySession','identityIntegrity','nonInteractive',
    'lockBusy','recordBusy','overlap','replay','partial','early','expired','nonUtc','invalidBounds','wrongDecision')
foreach ($field in $fields) { $cases += "replace-$field" }
foreach ($case in $cases) {
    $observation = $null
    Invoke-BoundaryCase -Receipt ([ref]$observation) -Body {
        $ticket = New-TestTerms
        $policy = New-TestTerms
        $identity = @{ worker='worker1'; operator='28030'; sid='S-1-5-21-11-22-33-1001'
                       session='1'; integrity='S-1-16-8192'; interactive=$true }
        $store = @{ Protected=$true; Tickets=@($ticket) }
        $state = @{ busy=$false; recordBusy=$false; lease=$null; records=@{}; attempts=0 }
        $utc = [datetime]::new(2030,1,1,0,0,0,[DateTimeKind]::Utc)
        $expected = $null
        $attempts = 0
        $held = $null
        switch -wildcard ($case) {
            accept { $attempts = 1 }
            'replace-*' {
                $field = $case.Substring(8)
                $ticket[$field] += [char]0
                $expected = "Ticket mismatch: $field"
            }
            empty { $store.Tickets = @(); $expected = 'Expected one ticket' }
            multiple { $store.Tickets += (New-TestTerms); $expected = 'Expected one ticket' }
            unprotected { $store.Protected = $false; $expected = 'Unprotected ticket store' }
            unknownProtection { $store.Protected = 'true'; $expected = 'Unprotected ticket store' }
            extra { $ticket.resume = $true; $expected = 'Ticket schema mismatch' }
            missing { $ticket.Remove('stage'); $expected = 'Ticket schema mismatch' }
            actionOrder { [array]::Reverse($ticket.actions); $expected = 'Ticket mismatch: actions' }
            actionExtra { $ticket.actions += 'other'; $expected = 'Invalid action list' }
            actionScalar { $ticket.actions = 'verify-hold'; $expected = 'Invalid action list' }
            inputName {
                $ticket.inputHashes.Remove('plan')
                $ticket.inputHashes.other = $policy.inputHashes.plan
                $expected = 'Invalid input inventory'
            }
            inputCount { $ticket.inputHashes.Remove('probe'); $expected = 'Invalid input inventory' }
            'inputP*' {
                $key = $case.Substring(5).ToLowerInvariant()
                $ticket.inputHashes[$key] = 'd' * 64
                $expected = 'Ticket mismatch: inputHashes'
            }
            'identity*' {
                $field = $case.Substring(8).ToLowerInvariant()
                $identity[$field] = 'wrong'
                $expected = "Ticket mismatch: identity.$field"
            }
            nonInteractive { $identity.interactive = $false; $expected = 'Interactive identity required' }
            lockBusy { $state.busy = $true; $expected = 'Machine lock unavailable' }
            recordBusy { $state.recordBusy = $true; $expected = 'Exclusive record unavailable'; $attempts = 1 }
            overlap {
                $held = Enter-StageATicket
                $ticket.nonce = $policy.nonce = 'another-run'
                $expected = 'Machine lock unavailable'; $attempts = 1
            }
            replay {
                (Enter-StageATicket).Dispose()
                $expected = 'Exclusive record unavailable'; $attempts = 2
            }
            partial {
                $state.records.Add($ticket.nonce,'partial')
                $expected = 'Exclusive record unavailable'; $attempts = 1
            }
            early { $utc = $utc.AddTicks(-1); $expected = 'Outside ticket window' }
            expired { $utc = $utc.AddMinutes(10); $expected = 'Outside ticket window' }
            nonUtc { $utc = $utc.ToLocalTime(); $expected = 'Outside ticket window' }
            invalidBounds { $ticket.expires = $policy.expires = $policy.opens; $expected = 'Outside ticket window' }
            wrongDecision {
                $ticket.decisionHash = $policy.decisionHash = 'd' * 64
                $expected = 'Ticket mismatch: decisions'
            }
            default { throw "Unknown case $case" }
        }
        $errorText = $null
        $lease = $null
        try { $lease = Enter-StageATicket } catch { $errorText = $_.Exception.Message }
        if ($expected -cne $errorText) { throw "$case expected [$expected], got [$errorText]" }
        if ($state.attempts -ne $attempts) { throw "$case record attempt count" }
        if ($case -in 'accept','overlap','replay','partial') {
            if ($state.records.Count -ne 1 -or !$state.records.ContainsKey('synthetic-nonce-001')) {
                throw "$case incorrect record"
            }
        } elseif ($state.records.Count) { throw "$case consumed nonce" }
        if ($case -eq 'partial' -and $state.records[$ticket.nonce] -cne 'partial') { throw 'Resumed partial record' }
        if ($case -eq 'accept') {
            if (![object]::ReferenceEquals($lease,$state.lease) -or !$lease.CanWrite) { throw 'Lease ownership lost' }
            $lease.Dispose()
        } elseif ($case -eq 'overlap') {
            if (!$held.CanWrite) { throw 'Released another run lock' }
            $held.Dispose()
        } elseif ($state.lease -and $state.lease.CanWrite) { throw 'Leaked machine lock' }
    }
    Assert-BoundaryObservation $observation
    if ($observation.targets.Count -or $observation.created.Count) { throw 'Unexpected effect' }
    "PASS $case outsideWrites=0 privilegedCalls=0"
}
