$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\..\package\Timeline.ps1"
. "$PSScriptRoot\..\package\Seal.ps1"
. "$PSScriptRoot\..\package\Publish.ps1"
. "$PSScriptRoot\..\package\Pins.ps1"
. "$PSScriptRoot\..\package\Hold.ps1"
. "$PSScriptRoot\..\package\Handback.ps1"

function New-HandbackFixture {
    $run = '20261212T120000Z-handback'
    $files = @{}
    $read = { param($key) if (!$files.ContainsKey($key)) { throw 'missing fixture' }; $files[$key] }.GetNewClosure()
    $list = { param($dir) foreach ($key in @($files.Keys)) {
        if ($key.StartsWith("$dir\", [StringComparison]::Ordinal)) {
            $leaf = $key.Substring($dir.Length + 1)
            if (!$leaf.Contains('\')) { $leaf }
        }
    } }.GetNewClosure()
    $create = { param($key,$bytes) if ($files.ContainsKey($key)) { throw 'exists' }
        $files[$key] = @{Name=$key.Substring($key.LastIndexOf('\')+1); Bytes=[byte[]]$bytes.Clone(); ReadOnly=$false}
    }.GetNewClosure()
    $freeze = { param($key) $files[$key].ReadOnly = $true }.GetNewClosure()
    $writer = @{Read=$read; List=$list; Create=$create; Freeze=$freeze}
    $watcher = @{Read=$read; List=$list; Create=$create; Freeze=$freeze; Pending={param($id,$phase)}}
    $io = @{
        CreateExclusive={param($key) & $create $key ([byte[]]@()); $true}.GetNewClosure()
        Write={param($key,$bytes) $files[$key].Bytes=[byte[]]$bytes.Clone(); $true}.GetNewClosure()
        Flush={param($key) $true}; Close={param($key) $true}
        Freeze={param($key) & $freeze $key; $true}.GetNewClosure(); Read=$read
        RenameNoReplace={param($from,$to) if ($files.ContainsKey($to)) { throw 'exists' }
            $files[$to]=$files[$from]; $files[$to].Name=$to.Substring($to.LastIndexOf('\')+1)
            $null=$files.Remove($from); $true }.GetNewClosure()
    }
    $plan = @{A=@{files=@('timeline.jsonl')}; 'A-return'=@{files=@('return-timeline.jsonl','reopen-health.json','post-reopen-hold.json','result.json','summary.md')}}
    $stream=[IO.MemoryStream]::new(); $returnStream=[IO.MemoryStream]::new()
    try {
        $chain=New-StageATimeline $stream 'handback' 'S-1-5-21-1-2-3-1000'
        Invoke-StageATransition $chain 'check' { [int]0 } { $true }
        $plan.A.head=Close-StageATimeline $chain
        & $create "$run\A\timeline.jsonl" $stream.ToArray()
        $measurement=Invoke-StageASeal $writer $watcher $run A $plan
        $returnChain=New-StageAReturnTimeline $returnStream $chain $measurement.digest
        Invoke-StageATransition $returnChain 'return-health' { [int]0 } { $true }
        $plan['A-return'].head=Close-StageATimeline $returnChain
        & $create "$run\A-return\return-timeline.jsonl" $returnStream.ToArray()
        foreach ($leaf in @('reopen-health.json','post-reopen-hold.json','result.json','summary.md')) {
            & $create "$run\A-return\$leaf" ([Text.Encoding]::UTF8.GetBytes($leaf))
        }
        $null=Invoke-StageASeal $writer $watcher $run 'A-return' $plan
        $null=Invoke-StageAPublish $watcher $run $plan $io
    } finally { $stream.Dispose(); $returnStream.Dispose() }
    return @{Run=$run; Plan=$plan; Watcher=$watcher; Files=$files}
}

$fixture=New-HandbackFixture
if (!$fixture.Files.ContainsKey("$($fixture.Run)\A-return\RESULT_COMPLETE.json")) { throw 'Missing publication marker' }
'PASS handback fixture marker'

function Assert-HandbackTest($ok,$detail) { if (!$ok) { throw "Fixture assertion failed: $detail" } }

function Test-HandbackCase($case) {
    $fixture=New-HandbackFixture
    $run=$fixture.Run
    $dir="$run\A-return"
    $id=@{run=$run;stage='A';thread='original-private-thread';decision='decision-01';marker="$dir\RESULT_COMPLETE.json"}
    $registration=$id.Clone()
    foreach ($field in 'enabled','scriptGated','restartPersistent','authorizedLaunch','originVerified') { $registration[$field]=$true }
    $registration.owner='He'
    $successor=$id.Clone()
    foreach ($field in 'enabled','distinct','durable','scriptGated') { $successor[$field]=$true }
    $successor.owner='He'
    $wakeReadback=$id.Clone(); $wakeReadback.enabled=$false; $wakeReadback.nextRunAt=$null
    $prior=@{daily=$true;weekly=$false}
    $runtime=@{sends=0;retires=0;ledger='absent';lookup=0;restores=0}
    $hold=@{state='Disabled'; enabled=$false; instances=0; lastTaskResult=0; versions=0; pending=0; restoreTests=0
        externalApproval='absent';legacyApproval='absent';runsLog='absent';claimsLog='absent';runLock='absent'}
    $pins=Get-StageAPinDigests
    $he=@{
        ReadRegistration={ $registration }
        ReadSuccessor={ if ($case -ceq 'successor') { $successor } }
        RetireAndReadWake={ $runtime.retires++; $wakeReadback }
        ReadHold={ $hold }; ReadPins={ $pins }
        CheckFreshness={ $case -cne 'stale' }; RefreshExclusions={ $case -cne 'changed-exclusions' }
        Reopened={ $case -cne 'offline' -or $runtime.online -eq $true }
        RestoreRoutineStates={ param($r,$states) $runtime.restores++; $runtime.routines=$states.Clone(); $runtime.routines }
        LookupPrivateDelivery={ param($route)
            $runtime.lookup++
            $receipt=$route.Clone(); $receipt.state=$runtime.ledger
            $receipt.outcome=if ($runtime.payload) { $runtime.payload.outcome } else { $null }
            if ($case -ceq 'foreign-outcome' -and $receipt.state -ceq 'confirmed') { $receipt.outcome='evidence-unverified' }
            if ($case -ceq 'foreign-receipt') { $receipt.decision='other' }
            $receipt
        }
        RoutePrivate={ param($route,$payload)
            $runtime.sends++; $runtime.payload=$payload; $runtime.route=$route
            if ($case -ceq 'failed-send') { throw 'offline' }
            if ($case -cin 'ambiguous','late-changed') { $runtime.ledger='unknown' } else { $runtime.ledger='confirmed' }
        }
    }
    if ($case -ceq 'offline') {
        $offlineMarker=$fixture.Files[$id.marker]
        $fixture.Files.Remove($id.marker)
    }
    $disk=@{}
    $now=[datetimeoffset]'2026-12-12T12:00:00Z'
    if ($case -ceq 'unverified-registration') { $registration.scriptGated=$false }
    try { $identity=New-StageAHandback $run $id.thread $id.decision $now $prior $disk $he }
    catch { if ($case -ceq 'unverified-registration' -and !$disk.Count) { return }; throw }
    Assert-HandbackTest ($case -cne 'unverified-registration') 'registration accepted'
    # Only the durable records survive simulated shutdown. An unrelated pending
    # run and an older latest pointer must be untouched by the resumed turn.
    if ($case -ceq 'offline') { $fixture.Files.Add($id.marker,$offlineMarker) }
    $disk=[Management.Automation.PSSerializer]::Deserialize([Management.Automation.PSSerializer]::Serialize($disk,8))
    $disk['latest-complete']='older-run'
    $disk['acks\older-run-A.pending.json']=@{sentinel=1}
    $ack=$id.Clone(); $ack.owner='He'
    if ($case -cnotin 'no-ack','successor') { $disk["acks\$run-A.ack.json"]=$ack }
    $event='healthy-start'
    switch ($case) {
        'expiry' { $event='deadline'; $fixture.Files.Remove($id.marker) }
        'missing-marker' { $fixture.Files.Remove($id.marker) }
        'disk-full' { $fixture.Files.Remove($id.marker); $fixture.Files["$dir\RESULT_COMPLETE.$run.tmp"]=@{} }
        'pending-identity' { $disk["acks\$run-A.pending.json"].thread='foreign' }
        'pending-path' { $disk["acks\$run-A.pending.json"].marker='older\A-return\RESULT_COMPLETE.json' }
        'foreign-ack' { $ack.run='other' }
        'wrong-marker' { $fixture.Files[$id.marker].Bytes=[byte[]]@(0) }
        'control' { $fixture.Files["$dir\return-SHA256SUMS.sha256"].ReadOnly=$false }
        'payload' { $fixture.Files["$dir\summary.md"].Bytes=[byte[]]@(0) }
        'measurement-anchor' { $fixture.Files["$run\A-anchor.json"].ReadOnly=$false }
        'return-anchor' { $fixture.Files["$run\A-return-anchor.json"].ReadOnly=$false }
        'extra' { $fixture.Files["$dir\extra"]=@{} }
        'pins' { $pins.probeSha256='wrong' }
        'hold' { $hold.legacyApproval='present' }
        'retirement-readback' { $wakeReadback.nextRunAt=$now }
        'invalid-incident' { $disk["acks\$run-A.pending.json"].incident='private diagnostic' }
        'invalid-prior' { $disk["acks\$run-A.pending.json"].prior.daily='unknown' }
        'invalid-attempt' { $disk["acks\$run-A.pending.json"].attempt='invalid' }
        'invalid-retired' { $disk["acks\$run-A.pending.json"].wakeRetired='true' }
        'invalid-restored' { $disk["acks\$run-A.pending.json"].routinesRestored='true' }
        'private-delivery' { $event='completion' }
        'offline' { $runtime.online=$true }
    }
    $disk=[Management.Automation.PSSerializer]::Deserialize([Management.Automation.PSSerializer]::Serialize($disk,8))
    $argsForWake=@($identity,$disk,$fixture.Watcher,$fixture.Plan,$he,$event,$now)
    $reject=$case -cin 'pending-identity','pending-path','foreign-ack','foreign-receipt','retirement-readback','invalid-incident','invalid-prior','invalid-attempt','invalid-retired','invalid-restored','foreign-outcome'
    try { $status=Invoke-StageAHandback @argsForWake }
    catch {
        if (!$reject) { throw }
        if ($case -clike 'invalid-*') { Assert-HandbackTest ($runtime.sends -eq 0 -and $runtime.retires -eq 0 -and $runtime.restores -eq 0) 'invalid record caused effects'; return }
        if ($case -ceq 'foreign-outcome') { Assert-HandbackTest ($runtime.retires -eq 0) 'foreign outcome retired wake'; return }
        if ($case -ceq 'retirement-readback') {
            Assert-HandbackTest (!$disk["acks\$run-A.handback-status.json"].wakeRetired) 'retired before readback'
        } else { Assert-HandbackTest ($runtime.sends -eq 0 -and $runtime.retires -eq 0) 'foreign identity used' }
        return
    }
    Assert-HandbackTest (!$reject) 'invalid evidence accepted'
    $outcome=switch ($case) {
        'stale' { 'new-approved-window-required' }
        { $_ -cin 'expiry','missing-marker','disk-full','wrong-marker','control','payload','measurement-anchor','return-anchor','extra','pins','hold','changed-exclusions' } { 'evidence-unverified' }
        default { 'verified' }
    }
    Assert-HandbackTest ($status.outcome -ceq $outcome -and $status.release -ceq 'HOLD') "outcome $($status.outcome), expected $outcome"
    Assert-HandbackTest ($disk['acks\older-run-A.pending.json'].sentinel -eq 1) 'other run changed'
    Assert-HandbackTest ($status.routinesRestored -and $runtime.routines.daily -and !$runtime.routines.weekly) 'routine states'
    if ($case -cin 'no-ack','successor') {
        Assert-HandbackTest ($status.handbackAck -ceq 'unverified' -and $status.pendingDelivery -and !$runtime.sends) 'pending ack'
        Assert-HandbackTest ($status.wakeRetired -eq ($case -ceq 'successor')) 'successor before retirement'
        return
    }
    Assert-HandbackTest ($status.handbackAck -ceq 'verified' -and $runtime.sends -eq 1) 'ack and send'
    Assert-HandbackFields $runtime.route @{owner='He';via='front-desk';recipient='Ryan';private=$true;thread=$id.thread;decision=$id.decision;run=$run}
    Assert-HandbackFields $runtime.payload @{run=$run;decision=$id.decision;outcome=$outcome;release='HOLD'}
    Assert-HandbackTest ($runtime.payload.Count -eq 4) 'allowlisted fields'
    if ($case -cin 'confirmed-unknown','confirmed-absent','changed-marker','changed-freshness','late-changed','corrupt-confirmation') {
        if ($case -ceq 'confirmed-unknown') { $runtime.ledger='unknown' }
        if ($case -ceq 'confirmed-absent') { $runtime.ledger='absent' }
        if ($case -cin 'changed-marker','late-changed') { $fixture.Files.Remove($id.marker) }
        if ($case -ceq 'changed-freshness') { $case='stale' }
        if ($case -ceq 'late-changed') { $runtime.ledger='confirmed' }
        if ($case -ceq 'corrupt-confirmation') { $disk["acks\$run-A.pending.json"].confirmation.thread='foreign' }
        $disk=[Management.Automation.PSSerializer]::Deserialize([Management.Automation.PSSerializer]::Serialize($disk,8))
        $argsForWake=@($identity,$disk,$fixture.Watcher,$fixture.Plan,$he,$event,$now)
        if ($case -ceq 'corrupt-confirmation') {
            try { $null=Invoke-StageAHandback @argsForWake } catch {
                Assert-HandbackTest ($runtime.sends -eq 1 -and $runtime.restores -eq 1 -and $runtime.retires -eq 1) 'corrupt proof caused repeat effects'
                return
            }
            throw 'Foreign persisted confirmation accepted'
        }
        $status=Invoke-StageAHandback @argsForWake
        $changed=$case -cin 'changed-marker','late-changed','stale'
        Assert-HandbackTest ($runtime.sends -eq 1 -and $status.release -ceq 'HOLD') 'repeat sent or released'
        Assert-HandbackTest ($status.deliveredOutcome -ceq 'verified' -and !$status.pendingDelivery) 'original confirmation lost'
        if ($changed) { Assert-HandbackTest ($status.outcome -cne 'verified' -and $status.deliveryToRyan -ceq 'unverified') 'new incident attributed to original receipt' }
        else { Assert-HandbackTest ($status.outcome -ceq 'verified' -and $status.deliveryToRyan -ceq 'verified') 'confirmed delivery lost on restart' }
        return
    }
    if ($case -cin 'failed-send','ambiguous') {
        Assert-HandbackTest ($status.deliveryToRyan -ceq 'unverified' -and $status.pendingDelivery -and !$status.wakeRetired -and $status.deliveryIncident) 'lost pending send'
        if ($case -ceq 'failed-send') { return }
        $disk=[Management.Automation.PSSerializer]::Deserialize([Management.Automation.PSSerializer]::Serialize($disk,8))
        $argsForWake=@($identity,$disk,$fixture.Watcher,$fixture.Plan,$he,$event,$now)
        $status=Invoke-StageAHandback @argsForWake
        Assert-HandbackTest ($runtime.sends -eq 1 -and $status.pendingDelivery) 'ambiguous send repeated'
        $runtime.ledger='confirmed'
        $disk=[Management.Automation.PSSerializer]::Deserialize([Management.Automation.PSSerializer]::Serialize($disk,8))
        $argsForWake=@($identity,$disk,$fixture.Watcher,$fixture.Plan,$he,$event,$now)
        $status=Invoke-StageAHandback @argsForWake
    }
    if ($case -ceq 'duplicate-wake') {
        $disk=[Management.Automation.PSSerializer]::Deserialize([Management.Automation.PSSerializer]::Serialize($disk,8))
        $argsForWake=@($identity,$disk,$fixture.Watcher,$fixture.Plan,$he,$event,$now)
        $status=Invoke-StageAHandback @argsForWake
        Assert-HandbackTest ($runtime.restores -eq 1 -and $runtime.retires -eq 1) 'duplicate side effect'
    }
    Assert-HandbackTest ($runtime.sends -eq 1 -and $status.deliveryToRyan -ceq 'verified' -and !$status.pendingDelivery -and $status.wakeRetired) 'delivery retirement'
}

$failures=0
foreach ($case in 'confirmed-unknown','confirmed-absent','changed-marker','changed-freshness','late-changed','invalid-incident','invalid-prior','invalid-attempt','invalid-retired','invalid-restored','foreign-outcome','unverified-registration','private-delivery','older-pointer','offline','duplicate-wake','expiry',
    'missing-marker','disk-full','pending-identity','pending-path','foreign-ack','foreign-receipt','wrong-marker',
    'control','payload','measurement-anchor','return-anchor','extra','pins','hold','stale','changed-exclusions',
    'no-ack','failed-send','ambiguous','successor','retirement-readback','corrupt-confirmation') {
    try { Test-HandbackCase $case; "PASS $case" } catch { $failures++; "FAIL ${case}: $($_.Exception.Message)" }
}

if ($failures) { throw "$failures handback cases failed" }
