foreach ($module in 'Pins','Hold','Broker','Drain','Watch','Probe','Receipt','Reopen','Watcher','Handback') {
    . "$PSScriptRoot\$module.ps1"
}
. "$PSScriptRoot\Timeline.ps1"
. "$PSScriptRoot\Seal.ps1"
. "$PSScriptRoot\Publish.ps1"

# Called after healthy return and post-return hold evidence have been recorded.
function Complete-StageAReturnEvidence($Writer, $Watcher, $Run, $Plan, $Io) {
    $null = Invoke-StageASeal $Writer $Watcher $Run 'A-return' $Plan
    Invoke-StageAPublish $Watcher $Run $Plan $Io
}

# The window and incident adapters stay closed until supplied by a trusted caller.
function Read-StageAWindow { throw 'Approved Stage A window unavailable' }
function Save-StageAIncident($Step,$Failure) { throw 'Incident store unavailable' }
function Confirm-StageAHandback { throw 'Independent handback unavailable' }

function Invoke-StageAMatrixRun {
    [CmdletBinding()] param()
    $ErrorActionPreference='Stop'
    $latches=@{manualOK=$false;drillOK=$false;fixturesOK=$false;captureOK=$false}
    $outcome=@{release='HOLD';status='Incident';delivery='unverified';latches=$latches}
    try {
        foreach ($step in 'entry','broker','drain','probe','return','handback') {
            $window=Read-StageAWindow
            if (![object]::Equals($window.authorized,$true) -or
                ![object]::Equals($window.cancelled,$false) -or
                ![object]::Equals($window.expired,$false) -or
                ![object]::Equals($window.witness,$true)) { throw 'Stage A window closed' }
            switch ($step) {
                entry { Assert-StageAPins }
                broker { if ((Test-StageABroker) -cne 'ReadyForDrain') { throw 'Broker failed' } }
                drain { if ((Invoke-StageADrain) -cne 'ReadyForPostCloseInventory') { throw 'Drain failed' } }
                probe {
                    $proof=Invoke-StageAProbe
                    if (![object]::Equals($proof.aggregateOnly,$true)) { throw 'Missing validated aggregate' }
                }
                return {
                    $observed=Invoke-StageAWatcher
                    if ($observed.returnStatus -ceq 'REOPEN_FAILED') { throw 'REOPEN_FAILED' }
                    foreach ($field in 'measurementSealed','returnSealed','markerPublished','monitoredThroughHandback') {
                        if (![object]::Equals($observed[$field],$true)) { throw 'Unverified return evidence' }
                    }
                    if ($observed.returnStatus -cne 'Ready' -or $observed.status -cne 'Published') { throw 'Return failed' }
                }
                handback {
                    $ack=Confirm-StageAHandback
                    if ($ack.handbackAck -cne 'verified' -or $ack.deliveryToRyan -cne 'verified' -or
                        $ack.outcome -cne 'verified') { throw 'Unverified handback' }
                    $outcome.delivery='verified'
                }
            }
        }
        $outcome.status='PASS'
    } catch {
        $outcome.failedStep=$step
        $outcome.failure=$_.Exception.Message
        $null=Save-StageAIncident $step $outcome.failure
    }
    $outcome
}
