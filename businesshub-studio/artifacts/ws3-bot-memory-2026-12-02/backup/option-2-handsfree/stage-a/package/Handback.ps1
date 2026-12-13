# Synthetic He-side protocol. The caller serializes wakes for a run. Records
# model He's durable storage across restarts. Adapters return independent
# observations. Nothing here registers a wake, contacts chat or launches an app.
function Assert-HandbackFields($Record, $Expected) {
    if ($Record -isnot [Collections.IDictionary]) { throw 'Missing handback record' }
    foreach ($key in $Expected.Keys) {
        if (!$Record.Contains($key) -or ![object]::Equals($Record[$key],$Expected[$key])) {
            throw "Unexpected handback field $key"
        }
    }
}

function New-StageAHandback($Run,$Thread,$Decision,$Deadline,$Routines,$Records,$He) {
    $ErrorActionPreference = 'Stop'
    if ($Run -isnot [string] -or $Run -cnotmatch '\A[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9_-]{1,128}\z' -or
        $Thread -isnot [string] -or [string]::IsNullOrWhiteSpace($Thread) -or
        $Decision -isnot [string] -or $Decision -cnotmatch '\A[A-Za-z0-9_-]{1,128}\z' -or
        $Deadline -isnot [datetimeoffset] -or $Routines -isnot [Collections.IDictionary]) { throw 'Invalid admission' }
    $marker = "$Run\A-return\RESULT_COMPLETE.json"
    $id = @{run=$Run; stage='A'; thread=$Thread; decision=$Decision; marker=$marker}
    $wake = $id.Clone()
    foreach ($field in 'enabled','scriptGated','restartPersistent','authorizedLaunch','originVerified') { $wake[$field]=$true }
    $wake.owner='He'
    Assert-HandbackFields (& $He.ReadRegistration $Run) $wake
    $prior = @{}
    foreach ($key in $Routines.Keys) {
        if ($Routines[$key] -isnot [bool]) { throw 'Invalid prior routine state' }
        $prior.Add($key,$Routines[$key])
    }
    $pending = $id.Clone()
    $pending.owner='He'
    $pending.deadlineTicks=$Deadline.UtcDateTime.Ticks
    $pending.prior=$prior
    $pending.attempt='unsent'
    $pending.incident=$null
    $Records.Add("acks\$Run-A.pending.json",$pending)
    return $id
}

function Assert-HandbackEvidence($Run,$Watcher,$Plan) {
    $dir="$Run\A-return"
    $entries=@($Plan['A-return'].files)+@('return-SHA256SUMS','return-SHA256SUMS.sha256','RESULT_COMPLETE.json')
    Assert-StageAPublishEntries $Watcher $dir $entries
    # Seal checks the pre-publication inventory. Exclude only the separately
    # verified final marker in the return directory, leaving every other entry.
    $view=@{Read=$Watcher.Read; Pending={}; List={param($path)
        foreach ($entry in @(& $Watcher.List $path)) {
            if ($path -cne $dir -or $entry -cne 'RESULT_COMPLETE.json') { $entry }
        }
    }.GetNewClosure()}
    $measurement=(Invoke-StageASeal $null $view $Run A $Plan -VerifyOnly).digest
    $returned=(Invoke-StageASeal $null $view $Run 'A-return' $Plan -VerifyOnly).digest
    $marker=[ordered]@{run=$Run;stage='A';measurementDigest=$measurement;returnDigest=$returned}
    $json=ConvertTo-Json $marker -Compress
    $bytes=[Text.Encoding]::UTF8.GetBytes($json+[char]10)
    Assert-StageAPublishMarker $Watcher $dir 'RESULT_COMPLETE.json' ([Convert]::ToBase64String($bytes))
    Assert-StageAPublishEntries $Watcher $dir $entries
}

function Invoke-StageAHandback($Identity,$Records,$Watcher,$Plan,$He,$Event,$Now) {
    $ErrorActionPreference='Stop'
    $run=$Identity.run
    if ($run -isnot [string] -or $run -cnotmatch '\A[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9_-]{1,128}\z') { throw 'Invalid run' }
    $id=@{run=$run;stage='A';marker="$run\A-return\RESULT_COMPLETE.json";thread=$Identity.thread;decision=$Identity.decision}
    $pending=$Records["acks\$run-A.pending.json"]
    Assert-HandbackFields $Identity $id
    Assert-HandbackFields $pending $id
    Assert-HandbackFields $pending @{owner='He'}
    if ($pending.deadlineTicks -isnot [long] -or $pending.prior -isnot [Collections.IDictionary]) { throw 'Invalid pending record' }
    if ($Event -isnot [string] -or $Event -cnotin 'completion','deadline','healthy-start' -or
        $Now -isnot [datetimeoffset] -or ($Event -ceq 'deadline' -and $Now.UtcDateTime.Ticks -lt $pending.deadlineTicks)) { throw 'Invalid wake' }
    $statusKey="acks\$run-A.handback-status.json"
    # Only He-owned pending state can suppress a restoration or wake retirement.
    $status=@{run=$run; decision=$id.decision; outcome='incident'; release='HOLD'; handbackAck='unverified'
        deliveryToRyan='unverified'; pendingDelivery=$true; wakeRetired=$false; routinesRestored=$false}

    try {
        Assert-HandbackEvidence $run $Watcher $Plan
        Assert-HandbackFields (& $He.ReadPins $run) (Get-StageAPinDigests)
        $hold=& $He.ReadHold $run
        foreach ($key in 'state','enabled','instances','lastTaskResult','externalApproval','legacyApproval',
            'versions','pending','restoreTests','runsLog','claimsLog','runLock') {
            if (!(Test-StageAHoldField $key $hold[$key])) { throw 'Current hold unverified' }
        }
        foreach ($check in 'CheckFreshness','RefreshExclusions') {
            if (![object]::Equals((& $He[$check] $run),$true)) { throw $check }
        }
        $status.outcome='verified'
    } catch {
        if ($_.Exception.Message -ceq 'CheckFreshness') { $pending.incident='new-approved-window-required' }
        elseif (!$pending.incident) { $pending.incident='evidence-unverified' }
    }
    if ($pending.incident) { $status.outcome=$pending.incident }

    $Records[$statusKey]=$status

    # Restore only the routine states recorded by He before shutdown.
    if ([object]::Equals($pending.routinesRestored,$true)) { $status.routinesRestored=$true }
    elseif ([object]::Equals((& $He.Reopened $run),$true)) {
        $observed=& $He.RestoreRoutineStates $run ($pending.prior.Clone())
        Assert-HandbackFields $observed $pending.prior
        if ($observed.Count -ne $pending.prior.Count) { throw 'Unexpected routine scope' }
        $status.routinesRestored=$true
        $pending.routinesRestored=$true
    }

    $ackKey="acks\$run-A.ack.json"
    if ($Records.Contains($ackKey)) {
        $ack=$id.Clone(); $ack.owner='He'
        Assert-HandbackFields $Records[$ackKey] $ack
        $status.handbackAck='verified'
    }
    # The lookup is also required on the first wake, including after a crash
    # between an external send and its receipt. Unknown never permits retry.
    $route=@{run=$run;decision=$id.decision;thread=$id.thread;via='front-desk';recipient='Ryan';private=$true;owner='He'}
    $receipt=& $He.LookupPrivateDelivery ($route.Clone())
    Assert-HandbackFields $receipt $route
    if ([object]::Equals($receipt.state,'absent') -and $pending.attempt -cne 'confirmed' -and $status.handbackAck -ceq 'verified') {
        $pending.attempt='uncertain'
        $payload=@{run=$run;decision=$id.decision;outcome=$status.outcome;release='HOLD'}
        try { $null=& $He.RoutePrivate ($route.Clone()) $payload } catch { }
        $receipt=& $He.LookupPrivateDelivery ($route.Clone())
        Assert-HandbackFields $receipt $route
    }
    if ([object]::Equals($receipt.state,'confirmed')) {
        $pending.attempt='confirmed'
        $status.deliveryToRyan='verified'
        $status.pendingDelivery=$false
    } elseif ($pending.attempt -ceq 'uncertain') { $status.deliveryIncident='delivery-unverified' }

    if ([object]::Equals($pending.wakeRetired,$true)) {
        $status.wakeRetired=$true
        return $status
    }
    if ($status.pendingDelivery) {
        $successor=$id.Clone(); $successor.durable=$true; $successor.enabled=$true
        $successor.distinct=$true; $successor.scriptGated=$true; $successor.owner='He'
        try { Assert-HandbackFields (& $He.ReadSuccessor $run) $successor } catch { return $status }
    }
    $retired=$id.Clone(); $retired.enabled=$false; $retired.nextRunAt=$null
    Assert-HandbackFields (& $He.RetireAndReadWake $run) $retired
    $pending.wakeRetired=$true
    $status.wakeRetired=$true
    return $status
}
