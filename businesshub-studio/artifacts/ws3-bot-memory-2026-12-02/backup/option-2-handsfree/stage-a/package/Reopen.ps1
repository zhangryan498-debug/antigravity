# Trusted watcher adapters. No live entry until each observation and the exclusive,
# durable once-per-run return claim can be provided by the approved watcher.
function Enter-StageAReopen { throw 'Return claim unavailable' }
function Read-StageAReopenSafety($Run, $Attempt) { throw 'Safety observation unavailable' }
function Request-StageAReopen($Run, $Attempt) { throw 'Limited launch unavailable' }
function Read-StageAReopenHealth($Run, $Attempt, $DeadlineUtc) { throw 'Health observation unavailable' }

function Assert-ReopenValue($Record, $Key, $Expected) {
    if ($Record -isnot [Collections.IDictionary] -or !$Record.Contains($Key) -or
        ![object]::Equals($Record[$Key], $Expected)) { throw "Invalid return evidence: $Key" }
}

function Invoke-StageAReopen {
    [CmdletBinding()] param()
    $ErrorActionPreference = 'Stop'
    $result = @{
        status='REOPEN_FAILED'; protectedIncidentOnly=$true; release='HOLD'; attempts=0
        handbackAck='unverified'; deliveryToRyan='unverified'; pendingDelivery=$true
    }
    try {
        $claim = Enter-StageAReopen
        Assert-ReopenValue $claim 'exclusiveClaim' $true
        $reason = $claim.reason
        if ($reason -isnot [string] -or $reason -cnotin 'Success','Abort','SupervisorLoss' -or
            $claim.runId -isnot [string] -or $claim.runId -cnotmatch '\A[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9_-]{1,128}\z') {
            throw 'Unknown return context'
        }
        $run = $claim.runId
        $pins = $claim.preQuit
        Assert-ReopenValue $pins 'image' 'C:\Users\28030\AppData\Local\Programs\OpenMausBot\OpenMausBot.exe'
        Assert-ReopenValue $pins 'operator' '28030'
        Assert-ReopenValue $pins 'session' 1
        Assert-ReopenValue $pins 'integrity' 'S-1-16-8192'
        foreach ($key in 'fixedLocalNtfs','nonRedirected','trustedPublisher','approvedArguments','originalMainVerified') {
            Assert-ReopenValue $pins $key $true
        }
        if ($pins.sid -isnot [string] -or $pins.sid -cnotmatch '\AS-1-5-21-(?:[0-9]+-){3}[0-9]+\z' -or
            $pins.rawSha256 -isnot [string] -or $pins.rawSha256 -cnotmatch '\A[0-9A-Fa-f]{64}\z' -or
            $pins.publisher -isnot [string] -or [string]::IsNullOrWhiteSpace($pins.publisher) -or
            $pins.arguments -isnot [string] -or $pins.originalPid -isnot [int] -or $pins.originalPid -le 0 -or
            $pins.originalUtc -isnot [datetime] -or $pins.originalUtc.Kind -ne 'Utc') { throw 'Incomplete pins' }
        $pinNames = 'image','operator','session','integrity','sid','rawSha256','publisher','arguments',
                    'originalPid','originalUtc','fixedLocalNtfs','nonRedirected','trustedPublisher',
                    'approvedArguments','originalMainVerified'
        $pinned = @{}
        foreach ($key in $pinNames) { $pinned[$key] = $pins[$key] }
        $previous = $pinned.originalUtc
        $incident = $false
        for ($attempt=1; $attempt -le 2; $attempt++) {
            $safe = Read-StageAReopenSafety $run $attempt
            Assert-ReopenValue $safe 'runId' $run
            Assert-ReopenValue $safe 'attempt' $attempt
            foreach ($key in $pinNames) { Assert-ReopenValue $safe.pins $key $pinned[$key] }
            foreach ($key in 'independentLimitedWatcher','coverageComplete','writersDrained','profileSafe',
                         'zeroProfileWrites','containmentVerified','signInSafetyVerified','holdDisabled') {
                Assert-ReopenValue $safe $key $true
            }
            foreach ($key in 'guardProcesses','taskInstances','hungWriters') { Assert-ReopenValue $safe $key 0 }
            if ($safe.utc -isnot [datetime] -or $safe.utc.Kind -ne 'Utc' -or $safe.utc -le $previous) {
                throw 'Stale safety evidence'
            }
            $safeUtc = $safe.utc
            $deadline = $safeUtc.AddSeconds(120)
            if ($safe.sealState -isnot [string] -or $safe.anchorState -isnot [string] -or $safe.population -isnot [string]) { throw 'Ambiguous return evidence' }
            if ($safe.sealState -ceq 'Failed' -or $safe.anchorState -ceq 'Failed') {
                Assert-ReopenValue $safe 'independentIncidentSafety' $true
                $incident = $true
            }
            if ($safe.sealState -cnotin 'Verified','Failed' -or $safe.anchorState -cnotin 'Verified','Failed') {
                throw 'Unknown seal state'
            }
            $survivor = $reason -cne 'Success' -and $safe.population -ceq 'OriginalMain' -and $attempt -eq 1
            if (!$survivor) {
                Assert-ReopenValue $safe 'population' 'Empty'
                $result.attempts++
                $null = Request-StageAReopen $run $attempt
            }
            $health = Read-StageAReopenHealth $run $attempt $deadline
            Assert-ReopenValue $health 'runId' $run
            Assert-ReopenValue $health 'attempt' $attempt
            Assert-ReopenValue $health 'coverageComplete' $true
            if ($health.utc -isnot [datetime] -or $health.utc.Kind -ne 'Utc' -or
                $health.utc -lt $safeUtc -or $health.utc -gt $deadline) { throw 'Invalid observation time' }
            if (!$survivor -and $health.state -is [string] -and $health.state -ceq 'Exited') {
                Assert-ReopenValue $health 'attemptExitVerified' $true
                Assert-ReopenValue $health 'appProcesses' 0
                Assert-ReopenValue $health 'mainCount' 0
                $previous = $health.utc
                continue
            }
            Assert-ReopenValue $health 'state' 'Ready'
            Assert-ReopenValue $health 'attemptExitVerified' $false
            Assert-ReopenValue $health 'mainCount' 1
            if ($health.appProcesses -isnot [int] -or $health.appProcesses -lt 1) { throw 'Missing app population' }
            foreach ($key in 'image','sid','session','integrity') { Assert-ReopenValue $health $key $pinned[$key] }
            foreach ($key in 'sameMainThroughoutDwell','responsiveThroughoutDwell','loopbackAppReadyForMain') {
                Assert-ReopenValue $health $key $true
            }
            if ($health.pid -isnot [int] -or $health.pid -le 0 -or $health.createdUtc -isnot [datetime] -or
                $health.createdUtc.Kind -ne 'Utc' -or $health.dwellStartUtc -isnot [datetime] -or
                $health.dwellStartUtc.Kind -ne 'Utc' -or $health.dwellStartUtc -lt $safeUtc -or
                $health.dwellStartUtc -lt $health.createdUtc -or $health.dwellStartUtc -ge $health.utc) {
                throw 'Unverified main or dwell'
            }
            if ($survivor) {
                Assert-ReopenValue $health 'pid' $pinned.originalPid
                Assert-ReopenValue $health 'createdUtc' $pinned.originalUtc
            } elseif ($health.createdUtc -lt $safeUtc) { throw 'Stale launch identity' }
            $result.status = 'Ready'
            $result.protectedIncidentOnly = $incident
            break
        }
    } catch {
        $result.status = 'REOPEN_FAILED'
    }
    return $result
}
