# Trusted adapters supply the admitted broker context, contiguous observations and
# the existing A13 single-use return claim. Until then the watcher stays closed.
function Enter-StageAWatcher { throw 'Watcher context unavailable' }
function Read-StageAWatcherInterval($Run,$Phase) { throw 'Watcher observation unavailable' }
function Claim-StageAWatcherReturn($Run,$Reason) { throw 'Return claim unavailable' }
function Read-StageAWatcherSafety($Run,$Attempt) { throw 'Independent launch evidence unavailable' }

function Invoke-StageAWatcher {
    [CmdletBinding()] param()
    $ErrorActionPreference = 'Stop'
    $result = @{release='HOLD'; status='Incident'; measurementSealed=$false
        returnSealed=$false; markerPublished=$false; returnStatus='Blocked'; monitoredThroughHandback=$false}
    try {
        $context = Enter-StageAWatcher
        $run = $context.runId
        if ($run -isnot [string] -or $run -cnotmatch '\A[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9_-]{1,128}\z' -or
            ![object]::Equals($context.independentLimitedWatcherVerified,$true) -or
            $context.watcherPid -isnot [int] -or $context.watcherPid -le 0 -or
            $context.supervisorPid -isnot [int] -or $context.supervisorPid -le 0 -or
            $context.supervisorPid -eq $context.watcherPid -or !$context.writer -or !$context.watcher -or
            [object]::ReferenceEquals($context.writer,$context.watcher)) { throw 'Invalid broker context' }
        $watcherPid = $context.watcherPid
        $supervisorPid = $context.supervisorPid
        $covered = $context.startTick
        if ($covered -isnot [long] -or $covered -lt 0) { throw 'Missing observation origin' }
        $exited = $false
        # Scope A13's claim and independently observed safety to this run and seal.
        function Enter-StageAReopen {
            $claim = Claim-StageAWatcherReturn $run $reason
            if (![object]::Equals($claim.runId,$run) -or ![object]::Equals($claim.reason,$reason)) {
                throw 'Wrong return claim'
            }
            return $claim
        }
        function Read-StageAReopenSafety($Run,$Attempt) {
            $safe = Read-StageAWatcherSafety $Run $Attempt
            if ($safe -isnot [Collections.IDictionary]) {
                $watchOutcome.measurementSealed = $false
                throw 'Missing safety record'
            }
            if (![object]::Equals($safe.sealState,'Verified') -or ![object]::Equals($safe.anchorState,'Verified')) {
                $watchOutcome.measurementSealed = $false
            }
            if (!$watchOutcome.measurementSealed -and
                (![object]::Equals($safe.sealState,'Failed') -or ![object]::Equals($safe.anchorState,'Failed'))) {
                throw 'Missing independent incident safety path'
            }
            return $safe
        }
        foreach ($phase in 'BeforeSeal','BeforeReturn','AfterReturn','Handback') {
            $sample = Read-StageAWatcherInterval $run $phase
            foreach ($key in 'coverageComplete','sessionHealthy','timeHealthy','spaceHealthy','writersSafe','watcherHealthy') {
                if (![object]::Equals($sample[$key],$true)) { throw "Unverified interval: $key" }
            }
            if (![object]::Equals($sample.runId,$run) -or ![object]::Equals($sample.phase,$phase) -or
                ![object]::Equals($sample.watcherPid,$watcherPid) -or ![object]::Equals($sample.supervisorPid,$supervisorPid) -or
                ![object]::Equals($sample.fromTick,$covered) -or $sample.toTick -isnot [long] -or
                $sample.toTick -le $covered -or $sample.supervisor -isnot [string] -or
                $sample.supervisor -cnotin 'Healthy','Exited' -or ($exited -and $sample.supervisor -cne 'Exited')) {
                throw 'Lost watcher continuity'
            }
            $covered = $sample.toTick
            $exited = $sample.supervisor -ceq 'Exited'
            switch ($phase) {
                'BeforeSeal' {
                    if (!$exited) {
                        try {
                            $measurement = Invoke-StageASeal $context.writer $context.watcher $run 'A' $context.plan
                            $measurementDigest = $measurement.digest
                            if ($measurementDigest -isnot [string] -or $measurementDigest -cnotmatch '\A[0-9a-f]{64}\z') {
                                throw 'Missing measurement seal'
                            }
                            $result.measurementSealed = $true
                        } catch { if (!$result.error) { $result.error = $_.Exception.Message } }
                    }
                }
                'BeforeReturn' {
                    $reason = if ($exited) { 'SupervisorLoss' } elseif ($result.measurementSealed) { 'Success' } else { 'Abort' }
                    # A13 has its own $result. Keep one watcher record across both attempts.
                    $watchOutcome = $result
                    $return = Invoke-StageAReopen
                    $result.returnStatus = $return.status
                }
                'AfterReturn' {
                    try {
                        if ($result.measurementSealed) {
                            $returnSeal = Invoke-StageASeal $context.writer $context.watcher $run 'A-return' $context.plan
                            $returnDigest = $returnSeal.digest
                            if ($returnDigest -isnot [string] -or $returnDigest -cnotmatch '\A[0-9a-f]{64}\z') {
                                throw 'Missing return seal'
                            }
                            $result.returnSealed = $true
                        }
                        if ($result.returnSealed -and [object]::Equals($return.status,'Ready') -and
                            [object]::Equals($return.protectedIncidentOnly,$false)) {
                            $marker = Invoke-StageAPublish $context.watcher $run $context.plan $context.io
                            if (![object]::Equals($marker.run,$run) -or ![object]::Equals($marker.stage,'A') -or
                                ![object]::Equals($marker.measurementDigest,$measurementDigest) -or
                                ![object]::Equals($marker.returnDigest,$returnDigest)) { throw 'Unverified marker' }
                            $result.markerPublished = $true
                        }
                    } catch { if (!$result.error) { $result.error = $_.Exception.Message } }
                }
                'Handback' {
                    $result.monitoredThroughHandback = $true
                    if ($result.markerPublished) { $result.status = 'Published' }
                }
            }
        }
    } catch { if (!$result.error) { $result.error = $_.Exception.Message } }
    return $result
}
