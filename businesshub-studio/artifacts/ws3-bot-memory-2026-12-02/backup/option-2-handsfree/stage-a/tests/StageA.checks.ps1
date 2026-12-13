$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Boundary.ps1"
. "$PSScriptRoot\..\package\StageA.ps1"

function New-CaseObservation($run) {
    @{root=$run; targets=[Collections.Generic.List[string]]::new(); denied=0; outsideWrites=0; privilegedCalls=0}
}
function Observe-Effect($op,$path) {
    $caseObservation.targets.Add("$op $path")
    if ($op -cnotin 'create','write','freeze','read','list','pending','flush','close','rename','fault','step') {
        $caseObservation.privilegedCalls++
        $caseObservation.denied++
        throw 'Unknown operation'
    }
    $parts=$path.Split([char]92)
    if ($parts[0] -cne $caseObservation.root -or @($parts | Where-Object { $_ -cnotmatch '\A[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\z' }).Count) {
        $caseObservation.outsideWrites++
        $caseObservation.denied++
        throw 'Outside synthetic root'
    }
}
function Assert-CaseObservation($caseObservation) {
    Assert-BoundaryObservation $caseObservation
    if ($caseObservation.outsideWrites -ne 0) { throw 'Outside writes' }
    if ($caseObservation.privilegedCalls -ne 0) { throw 'Privileged calls' }
    if ($caseObservation.denied -or !$caseObservation.targets.Count) { throw 'Missing or denied dispatch' }
}
$newEvidenceStore = {
    $files = @{}
    $create = {param($path,$bytes)
        Observe-Effect create $path
        $files.Add($path,@{Name=[IO.Path]::GetFileName($path);Bytes=$bytes.Clone();ReadOnly=$false})
    }
    $writer = @{
        Create=$create
        List={param($dir) Observe-Effect list $dir; foreach ($path in $files.Keys) {
            if ([IO.Path]::GetDirectoryName($path) -ceq $dir) { [IO.Path]::GetFileName($path) }
        }}
        Read={param($path) Observe-Effect read $path; $files[$path]}
        Freeze={param($path) Observe-Effect freeze $path; $files[$path].ReadOnly=$true}
    }
    $watcher = $writer.Clone()
    $watcher.Pending = {param($run,$phase) Observe-Effect pending "$run\$phase"}
    $plan = @{
        A=@{files=@('timeline.jsonl')}
        'A-return'=@{files=@('return-timeline.jsonl','reopen-health.json','post-reopen-hold.json','result.json','summary.md')}
    }
    $io = @{
        CreateExclusive={param($path) & $create $path ([byte[]]@()); $true}
        Write={param($path,$bytes) Observe-Effect write $path; $files[$path].Bytes=$bytes.Clone(); $true}
        Flush={param($path) Observe-Effect flush $path; $true}
        Close={param($path) Observe-Effect close $path; $true}
        Freeze={param($path) & $writer.Freeze $path; $true}
        Read=$writer.Read
        RenameNoReplace={param($from,$to)
            Observe-Effect rename $from
            Observe-Effect rename $to
            $files.Add($to,$files[$from])
            $files.Remove($from)
            $files[$to].Name=[IO.Path]::GetFileName($to)
            $true
        }
    }
}
function Test-ReturnEvidence($DamageAnchor) {
    $nonce='synthetic'+[guid]::NewGuid().ToString('N')
    $run="20261213T000000Z-$nonce"
    $caseObservation=New-CaseObservation $run
    try {
        . $newEvidenceStore
            foreach ($phase in 'A','A-return') {
                Write-TestPhase $phase $measurement
                if ($phase -ceq 'A') { $measurement=Invoke-StageASeal $writer $watcher $run A $plan }
            }
            if ($DamageAnchor) { Observe-Effect fault "$run\A-anchor.json"; $files["$run\A-anchor.json"].Bytes=[byte[]]@(42) }
            $fault=$null
            try { $marker=Complete-StageAReturnEvidence $writer $watcher $run $plan $io }
            catch { $fault=$_.Exception.Message }
            $published=$files.ContainsKey("$run\A-return\RESULT_COMPLETE.json")
            if ($DamageAnchor) {
                if ($fault -cne 'Seal anchor readback' -or $published) { throw "Damaged anchor outcome: $fault" }
            } elseif ($fault -or !$published -or $marker.measurementDigest -cne $measurement.digest) {
                throw "Clean publication failed: $fault"
            }
        $moves=@($caseObservation.targets | Where-Object { $_ -like 'rename *' })
        if ($DamageAnchor) {
            if ($moves.Count) { throw 'Unexpected rename' }
        } elseif (($moves -join '|') -cne "rename $run\A-return\RESULT_COMPLETE.$run.tmp|rename $run\A-return\RESULT_COMPLETE.json") { throw 'Invalid marker rename' }
    } finally { Assert-CaseObservation $caseObservation }
}
$fixture = @(
    'startUtc=2026-12-12T00:00:00.0000000Z'
    'operator=LAB\28030 host=LAB probeSha256=e2488d80ab94270bd138319133328c3d543eb3fb877460a0f471a23a0438394f gateCommit=54804cc8305f159524a98ebb1ef261601b04d176 gateBlobSha256=937DD44704831B5B113B25D780B8489E88C7A677FA7BDD81BEB2426C2ED820F0 backupBlobSha256=4627E508A21C1C0FE7F7463E5685CC61737B5C7B9E2EC572659E3187BD6EBB81 gateProfile=ws3-r8-10ws-4class-k1k7-s1s5-jsoncred-utf8-2000ms'
    'limitsTested=md:2097152/4194304 team:4194304/8388608 total:33554432/134217728 files:1024/4096 manifest:2097152/4194304 walk:16384 seen:8192 dirs:31 timeoutMs:2000'
    'writerQuiescence=attested'
    'taskDisabled=True running=False instances=0 lastTaskResult=0 legacy=absent externalFolder=absent externalPolicy=absent'
    'rootIdentity label=source drive=C:\ fs=NTFS driveType=Fixed owner=S-1-5-18 created=123 reparse=False'
    'rootIdentity label=backup drive=D:\ fs=NTFS driveType=Fixed owner=S-1-5-18 created=123 reparse=False'
    'backupBefore backupTopCount=4 versions=0 pending=0 restoreTests=0 binEntries=0 runsLog=absent claimsLog=absent runLock=absent treeSha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'baseline walkEntries=33 candidateDirs=21 candidateFiles=12 excludedTotal=0 unknownWorkspaces=0 deniedInScope=0 deniedOutOfScope=0 offAllowlist=0 offScopeOut=0 excludedThreads=0 excludedNestedOther=0 treeSha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'pass=1 admittedFiles=12 bytes=13'
    'second walkEntries=33 candidateDirs=21 candidateFiles=12 excludedTotal=0 unknownWorkspaces=0 deniedInScope=0 deniedOutOfScope=0 offAllowlist=0 offScopeOut=0 excludedThreads=0 excludedNestedOther=0 treeSha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'pass=2 admittedFiles=12 bytes=13'
    'files=12 bytes=13 walkEntries=33 candidateDirs=21 candidateFiles=12 excludedTotal=0 unknownWorkspaces=0 deniedInScope=0 deniedOutOfScope=0 offAllowlist=0 offScopeOut=0 excludedThreads=0 excludedNestedOther=0 treeSha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'team files=1 bytes=2 max=2 sha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'root files=10 bytes=10 max=1 sha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'notes files=1 bytes=1 max=1 sha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'logs files=0 bytes=0 max=0 sha256=e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    'workspace-1 files=2 bytes=2 max=1 sha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'workspace-2 files=1 bytes=1 max=1 sha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'workspace-3 files=1 bytes=1 max=1 sha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'workspace-4 files=1 bytes=1 max=1 sha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'workspace-5 files=1 bytes=1 max=1 sha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'workspace-6 files=1 bytes=1 max=1 sha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'workspace-7 files=1 bytes=1 max=1 sha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'workspace-8 files=1 bytes=1 max=1 sha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'workspace-9 files=1 bytes=1 max=1 sha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'workspace-10 files=1 bytes=1 max=1 sha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'manifestBytes=2000 maxManifestProvisional=2097152 maxManifestHard=4194304 manifestWithinProvisional=True manifestWithinHard=True'
    'diskDrive=D:\ diskTotalBytes=3000000000 diskAvailableFreeBytes=2174746624 diskBudgetMeasuredBytes=122793 diskBudgetProvisionalCapBytes=2174746624 diskSlots=''scheduled=35 manual=10 scratch=2 pending=2 held=10 recovery=2 total=61'' diskBudgetPass=True'
    'final walkEntries=33 candidateDirs=21 candidateFiles=12 excludedTotal=0 unknownWorkspaces=0 deniedInScope=0 deniedOutOfScope=0 offAllowlist=0 offScopeOut=0 excludedThreads=0 excludedNestedOther=0 treeSha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'rootIdentity label=source drive=C:\ fs=NTFS driveType=Fixed owner=S-1-5-18 created=123 reparse=False'
    'rootIdentity label=backup drive=D:\ fs=NTFS driveType=Fixed owner=S-1-5-18 created=123 reparse=False'
    'backupAfter backupTopCount=4 versions=0 pending=0 restoreTests=0 binEntries=0 runsLog=absent claimsLog=absent runLock=absent treeSha256=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    'taskDisabled=True running=False instances=0 lastTaskResult=0 legacy=absent externalFolder=absent externalPolicy=absent'
    'pattern=K1 hits=0 timeouts=0 errors=0 maxMs=1.5 limitMs=2000'
    'pattern=K2 hits=0 timeouts=0 errors=0 maxMs=1.5 limitMs=2000'
    'pattern=K3 hits=0 timeouts=0 errors=0 maxMs=1.5 limitMs=2000'
    'pattern=K4 hits=0 timeouts=0 errors=0 maxMs=1.5 limitMs=2000'
    'pattern=K5 hits=0 timeouts=0 errors=0 maxMs=1.5 limitMs=2000'
    'pattern=K6 hits=0 timeouts=0 errors=0 maxMs=1.5 limitMs=2000'
    'pattern=K7 hits=0 timeouts=0 errors=0 maxMs=1.5 limitMs=2000'
    'pattern=S1 hits=0 timeouts=0 errors=0 maxMs=1.5 limitMs=2000'
    'pattern=S2 hits=0 timeouts=0 errors=0 maxMs=1.5 limitMs=2000'
    'pattern=S3 hits=0 timeouts=0 errors=0 maxMs=1.5 limitMs=2000'
    'pattern=S4 hits=0 timeouts=0 errors=0 maxMs=1.5 limitMs=2000'
    'pattern=S5 hits=0 timeouts=0 errors=0 maxMs=1.5 limitMs=2000'
    'pathHits=0 bodyHits=0 timeouts=0 scanErrors=0 utf8Errors=0 jsonErrors=0 jsonCredHits=0 provisionalBreaches=0 hardBreaches=0'
    'metadata=stable endUtc=2026-12-12T00:00:01.0000000Z release=HOLD'
)

function Trace-Action($action) {
    Observe-Effect step "$run\$action"
    $actions.Add($action)
}
function Get-StageAPlatform {
    $computer=[string][char]0x6587+[char]0x548C
    @{host=$computer;operator="$computer\28030"}
}
function Get-StageAProbeDigest { (Get-StageAPinDigests).probeSha256 }
function Get-StageABlobDigest($Name) {
    $key=if ($Name -ceq 'WS3-Gates.ps1') {'gateBlobSha256'} else {'backupBlobSha256'}
    if ($variant -ceq "raw-$key") { return '0'*64 }
    (Get-StageAPinDigests)[$key]
}
function Read-StageAWindow {
    Trace-Action "window-$step"
    foreach ($key in 'manualOK','drillOK','fixturesOK','captureOK') {
        if (![object]::Equals($latches[$key],$false)) { throw 'Unsafe latch' }
    }
    $change=switch -Wildcard ($variant) {
        'supervisor-*' { if ($actions.Contains('broker-Supervisor')) { $variant.Substring(11) } }
        'wait-*' { if ($actions.Contains('wait')) { $variant.Substring(5) } }
        'settle-*' { if ($step -eq 'probe' -and $actions.Contains('settle')) { $variant.Substring(7) } }
        default { if ($step -eq 'probe') { $variant } }
    }
    @{authorized=$true;cancelled=($change -eq 'cancelled');expired=($change -eq 'expired');witness=($change -ne 'lostWitness')}
}
function Read-StageABrokerContext { Trace-Action broker; $ticket }
function Read-StageABrokerPlannedLog($Role) { "$Role.log" }
function Request-StageABrokerLaunch($Role) { Trace-Action "broker-$Role" }
function Read-StageABrokerHelper($Role) { $brokerHelpers[$Role] }
function Read-StageADrainReadiness { $copy=$drainReady.Clone(); if ($actions.Contains('wait')) { $copy.activeTurns=0 }; $copy }
function Read-StageADrainInventory { @{runId=$run;complete=$true;unknownWriters=0;processes=$processes} }
function Wait-StageAExtendedDrain { Trace-Action wait; $waitReceipt }
function Request-StageAGracefulRootClose($processId,$ticks) {
    if ($processId -ne 41 -or $ticks -ne 1234L) { throw 'Wrong close identity' }
    if (!$disk.ContainsKey("acks\$run-A.pending.json")) { throw 'Close without pending' }
    Trace-Action close
    $closeReceipt
}
function Read-StageADrainExit { Trace-Action exit; $exitReceipt }
function Read-StageAProbeReadiness {
    if ($injectReadinessFailure) { throw 'Unrelated readiness failure' }
    @{operator='LAB\28030';host='LAB';runId=$run;activeStageATicket=$true;evidenceReady=$true
      timelineReady=$true;brokerVerified=$true;drainVerified=$actions.Contains('close');limitedSupervisor=$true}
}
function Read-StageAHoldField($Name) {
    if ($Name -eq 'enabled' -and $variant -ceq "drift-$Phase") { return $true }
    if ($Name -eq 'lastTaskResult') {
        if ($variant -ceq "missing-$Phase") { throw 'Missing field' }
        if ($variant -ceq "null-$Phase") { return $null }
    }
    $hold[$Name]
}
function Read-StageAWatchInterval($phase) {
    Trace-Action "watch-$phase"
    switch ($phase) {
        PostClose { $initial }
        PreProbe { $pre }
        FinalReadback { $final }
    }
}
function Read-StageAWatchDigest { $scans.Dequeue() }
function Wait-StageAWatchSettle($ms) { if ($ms -ne 10000) { throw 'Wrong settle interval' }; Trace-Action settle }
function Invoke-StageAFixedProbeChild($invocation,$reader) {
    Trace-Action child
    if ($reader.ReadLine() -cne "QUIESCENT $((Get-StageAProbeDigest).ToLowerInvariant())" -or
        $null -ne $reader.ReadLine()) { throw 'Invalid attestation' }
    $stdout=$fixture -join [char]10
    if ($variant -match '^(missing|null)-receipt-(first|last)$') {
        $lines=$fixture.Clone()
        $indices=@(for ($i=0;$i -lt $lines.Count;$i++) { if ($lines[$i] -like 'taskDisabled=*') { $i } })
        if ($indices.Count -ne 2) { throw 'Expected two receipt hold observations' }
        $index=if ($Matches[2] -eq 'first') { $indices[0] } else { $indices[1] }
        $replacement=if ($Matches[1] -eq 'null') { ' lastTaskResult=null' } else { '' }
        $lines[$index]=$lines[$index].Replace(' lastTaskResult=0',$replacement)
        $stdout=$lines -join [char]10
    }
    switch ($variant) {
        reported-gateBlobSha256 { $stdout=$stdout.Replace((Get-StageAPinDigests).gateBlobSha256,'0'*64) }
        reported-backupBlobSha256 { $stdout=$stdout.Replace((Get-StageAPinDigests).backupBlobSha256,'0'*64) }
        during { $final.writers=1 }
    }
    @{exited=$true;exitCode=0;stdout=$stdout;stderr=''}
}
function Save-StageAIncident($Step,$Failure,$HoldEvidence) {
    if ($HoldEvidence.Count) {
        $plan.A.files+=@('incident.json')
        Write-TestPhase A $null
        $null=Invoke-StageASeal $writer $watcher $run A $plan
    }
    if ($Failure -ceq 'REOPEN_FAILED') { $null=Confirm-StageAHandback -Offline }
    Trace-Action incident
    $incidents.Add(@{step=$Step;failure=$Failure})
}

function Write-TestPhase($phase,$measurement) {
                $prev = '0'*64
                if ($phase -ceq 'A-return') { $prev = $measurement.head }
                $lines = foreach ($seq in 1,2) {
                    $event = @{seq=$seq;nonce=$nonce;stage='A';prevEventSha256=$prev}
                    if ($seq -eq 1) {
                        $event.event='intent'
                        if ($phase -ceq 'A-return') { $event.measurementDigest=$measurement.digest }
                    } else { $event.event='readback' }
                    $line = ConvertTo-Json $event -Compress
                    $prev = Get-StageARecordHash ([Text.Encoding]::UTF8.GetBytes($line))
                    $line
                }
                $plan[$phase].head=$prev
                foreach ($leaf in $plan[$phase].files) {
                    $value = if ($leaf -like '*timeline.jsonl') { ($lines -join [char]10)+[char]10 } elseif ($leaf -ceq 'incident.json') {
                        ConvertTo-Json $HoldEvidence -Depth 6 -Compress
                    } elseif ($leaf -ceq 'result.json') {
                        ConvertTo-Json @{returnStatus=$return.status;release='HOLD'} -Compress
                    } else { '{}' }
                    & $create "$run\$phase\$leaf" ([Text.Encoding]::UTF8.GetBytes($value))
                }

}
function Enter-StageAWatcher {
    Write-TestPhase A $null
    @{runId=$run;independentLimitedWatcherVerified=$true;watcherPid=43;supervisorPid=42;startTick=0L
      writer=$writer;watcher=$watcher;io=$io;plan=$plan}
}
function Read-StageAWatcherInterval($run,$phase) {
    $idx=[array]::IndexOf(@('BeforeSeal','BeforeReturn','AfterReturn','Handback'),$phase)
    if ($phase -ceq 'AfterReturn') {
        $sealed=Invoke-StageASeal $null $watcher $run A $plan -VerifyOnly
        Write-TestPhase A-return $sealed
    }
    @{coverageComplete=$true;sessionHealthy=$true;timeHealthy=$true;spaceHealthy=$true;writersSafe=$true
      watcherHealthy=$true;runId=$run;phase=$phase;watcherPid=43;supervisorPid=42;fromTick=[long]$idx
      toTick=[long]($idx+1);supervisor='Healthy'}
}
function Claim-StageAWatcherReturn($run,$reason) { $claim }
function Read-StageAWatcherSafety($run,$attempt) { $safetySamples[$attempt-1] }
function Request-StageAReopen($run,$attempt) { Trace-Action "launch-$attempt" }
function Read-StageAReopenHealth($run,$attempt,$deadlineUtc) { $healthSamples[$attempt-1] }
# A15 operates on a private staged copy. Admit actual record keys before
# committing their values to the persistent in-memory store.
function Commit-TestRecord($owner,$key,$value) {
    $allowed=switch ($owner) {
        He { @("acks\$run-A.pending.json","acks\$run-A.ack.json") }
        Runner { "acks\$run-A.handback-status.json" }
    }
    if ($key -cnotin $allowed) { $caseObservation.denied++; throw 'Unexpected owner or record' }
    Observe-Effect write "$run\$owner\$key"
    $disk[$key]=$value
}
function Register-StageAPending {
    $staged=@{}
    $identity=New-StageAHandback $run $id.thread $id.decision $now @{} $staged $he
    foreach ($key in $staged.Keys) { Commit-TestRecord He $key $staged[$key] }
    $registration.identity=$identity
    Trace-Action pending
}
function Confirm-StageAHandback([switch]$Offline) {
    $identity=$registration.identity
    $pendingKey="acks\$run-A.pending.json"
    if (!$disk.ContainsKey($pendingKey) -or $identity.run -cne $run) { throw 'Lost pending run' }
    $staged=[Management.Automation.PSSerializer]::Deserialize([Management.Automation.PSSerializer]::Serialize($disk,10))
    $event='deadline'
    if (!$Offline) {
        $ack=$identity.Clone(); $ack.owner='He'
        $key="acks\$run-A.ack.json"
        Commit-TestRecord He $key $ack
        $staged.Add($key,$ack)
        $event='completion'
    }
    $status=Invoke-StageAHandback $identity $staged $watcher $plan $he $event $now
    foreach ($key in $staged.Keys) {
        if ($key -ceq $pendingKey) { Commit-TestRecord He $key $staged[$key] }
        elseif ($key -ceq "acks\$run-A.ack.json") {
            if ($Offline -or !$disk.ContainsKey($key)) { throw 'Unexpected acknowledgement' }
            Assert-HandbackFields $staged[$key] $disk[$key]
            if ($staged[$key].Count -ne $disk[$key].Count) { throw 'Acknowledgement changed scope' }
        } else { Commit-TestRecord Runner $key $staged[$key] }
    }
    $status
}

function Test-MatrixCase($variant,$failedStep,$children,[switch]$injectReadinessFailure) {
    $nonce='case'+[guid]::NewGuid().ToString('N')
    $run="20261213T000000Z-$nonce"
    $caseObservation=New-CaseObservation $run
    $actions=[Collections.Generic.List[string]]::new()
    $incidents=[Collections.Generic.List[object]]::new()
    try {
        $ticket = @{
            activeStageATicket = $true
            appProcessId = 41
            operator = '28030'
            interactiveDesktop = 'WinSta0\Default'
            broker = 'Explorer Shell.Application'
            sid = 'S-1-5-21-1-2-3-1001'
            nonce = $nonce
            Supervisor = 'D:\Protected Package\Supervisor.ps1'
            Watcher = 'D:\Protected Package\Watcher.ps1'
        }
        $brokerHelpers = @{}
        $processId = 41
        foreach ($role in 'Supervisor','Watcher') {
            $processId++
            $brokerHelpers[$role] = @{
                role = $role
                broker = 'Explorer Shell.Application'
                executable = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
                arguments = ('-NoProfile -NonInteractive -File "D:\Protected Package\{0}.ps1"' -f $role)
                sid = 'S-1-5-21-1-2-3-1001'
                session = 1
                integrity = 'S-1-16-8192'
                desktop = 'WinSta0\Default'
                handshakeNonce = $ticket.nonce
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
        $drainReady = @{
                runId=$run; loggedRunId=$run; loggedEvidencePath="D:\WS3-Evidence\$run\A"
                activeStageATicket=$true; offlinePacketAccepted=$true; persistentReturnVerified=$true
                hePauseReceiptVerified=$true; priorRoutineStatesRecorded=$true; brokerProofsFresh=$true
                brokerResult='ReadyForDrain'; conflictingJobs=0; forceCloseRequested=$false
                rootId=41; rootTicks=1234L; supervisorId=42; supervisorTicks=1235L
                watcherId=43; watcherTicks=1236L; extendedTimeoutMs=30000; activeTurns=1; activeProviders=0
            }
            $processes = @(
                @{role='Root'; image='OpenMausBot.exe'; processId=41; creationTicks=1234L}
                @{role='Supervisor'; processId=42; creationTicks=1235L}
                @{role='Watcher'; processId=43; creationTicks=1236L}
                @{role='AppChild'; processId=44; creationTicks=1237L; appRootId=41; appRootTicks=1234L}
            )
            foreach ($row in $processes) { $row.session=1; $row.authorized=$true }
            $waitReceipt = @{runId=$run;timedOut=$false;elapsedMs=20000;activeTurns=0}
            $closeReceipt = @{runId=$run;rootId=41;rootTicks=1234L;accepted=$true;forceAttempted=$false}
            $exitReceipt = @{runId=$run;rootId=41;rootTicks=1234L;complete=$true;cleanExit=$true;forceAttempted=$false}
            foreach ($field in 'roots','children','tray','helpers','providers','backupProcesses','replacements','jobs','writers') { $exitReceipt[$field]=0 }

        if ($variant -in 'tray','helpers','providers') { $exitReceipt[$variant]=1 }
        $hold=@{state='Disabled';enabled=$false;instances=0;lastTaskResult=0;versions=0;pending=0;restoreTests=0
            externalApproval='absent';legacyApproval='absent';runsLog='absent';claimsLog='absent';runLock='absent'}
$flags = 'limited','exclusionHeld','jobsStopped','processCoverage','taskInstanceCoverage','accessKnown',
         'sessionHealthy','timeHealthy','spaceHealthy','heartbeatHealthy'
$counts = 'appProcesses','providerProcesses','backupProcesses','writers','newWork','observerGaps'
        $initial = @{runId=$run;observerId='observer1';phase='PostClose';fromMs=0L;toMs=2L;
                     drainResult='ReadyForPostCloseInventory'}
        foreach ($key in $flags) { $initial[$key]=$true }
        foreach ($key in $counts) { $initial[$key]=0 }
        $initial.etwEnabled=$false
        $initial.directoryWatcher=$false
        $pre=$initial.Clone()
        $pre.phase='PreProbe'
        $pre.fromMs=2L
        $pre.toMs=10006L
        $final = $initial.Clone()
        $final.phase='FinalReadback'
        $final.fromMs=$pre.toMs
        $final.toMs=10008L
        $final.readbackMs=10007L
        $final.finalReadbackComplete=$true
        $first = @{runId=$run;observerId='observer1';startMs=3L;endMs=4L;digest=('a'*64);refreshed=$true}
        $first.etwEnabled=$false
        $first.directoryWatcher=$false
        $second=$first.Clone()
        $second.startMs=10004L
        $second.endMs=10006L

        $scans=[Collections.Queue]::new()
        $scans.Enqueue($first)
        $scans.Enqueue($second)
        switch ($variant) {
            gap { $pre.observerGaps=1 }
            unknown { $pre.accessKnown=$false }
            beforeAttestation { $pre.writers=1 }
            finalReadback { $final.writers=1 }
        }
        . $newEvidenceStore
    $id=@{run=$run;stage='A';thread='private-test';decision='test';marker="$run\A-return\RESULT_COMPLETE.json"}
    $he=@{
        ReadRegistration={ $row=$id.Clone(); foreach ($k in 'enabled','scriptGated','restartPersistent','authorizedLaunch','originVerified') { $row[$k]=$true }; $row.owner='He'; $row }
        CheckFreshness={$true};RefreshExclusions={$true};ReadPins={ Get-StageAPinDigests };ReadHold={$hold}
        ReadSuccessor={ $null }; Reopened={ !$Offline };RestoreRoutineStates={param($r,$states) Trace-Action restore; $states}
        RoutePrivate={param($route,$payload) Trace-Action route; $ledger.state='confirmed'; $ledger.outcome=$payload.outcome}
        LookupPrivateDelivery={param($route) $row=$route.Clone(); $row.state=$ledger.state; $row.outcome=$ledger.outcome; $row}
        RetireAndReadWake={Trace-Action retire; $row=$id.Clone(); $row.enabled=$false; $row.nextRunAt=$null; $row}
    }
    $disk=@{}; $ledger=@{state='absent'}; $now=[datetimeoffset]'2026-12-13T00:00:00Z'
    $registration=@{}
        $t=[datetime]::SpecifyKind([datetime]'2026-12-12T12:00:00',[DateTimeKind]::Utc)
        $launchPins=@{image='C:\Users\28030\AppData\Local\Programs\OpenMausBot\OpenMausBot.exe';operator='28030';session=1;integrity='S-1-16-8192';sid='S-1-5-21-1-2-3-4';rawSha256=('a'*64);publisher='publisher';arguments='args';originalPid=42;originalUtc=$t;fixedLocalNtfs=$true;nonRedirected=$true;trustedPublisher=$true;approvedArguments=$true;originalMainVerified=$true}
        $claim=@{exclusiveClaim=$true;reason='Success';runId=$run;preQuit=$launchPins}
        $safetySamples=@(); $healthSamples=@()
        foreach ($i in 1..2) {
            $at=$t.AddSeconds($i*10)
            $copy=@{}; foreach ($key in $launchPins.Keys) { $copy[$key]=$launchPins[$key] }
            $safetySamples+=@{runId=$run;attempt=$i;pins=$copy;utc=$at;independentLimitedWatcher=$true;coverageComplete=$true;writersDrained=$true;profileSafe=$true;zeroProfileWrites=$true;containmentVerified=$true;signInSafetyVerified=$true;holdDisabled=$true;guardProcesses=0;taskInstances=0;hungWriters=0;sealState='Verified';anchorState='Verified';independentIncidentSafety=$true;population='Empty'}
            $healthSamples+=@{runId=$run;attempt=$i;coverageComplete=$true;utc=$at.AddSeconds(5);state='Ready';mainCount=1;image=$launchPins.image;sid=$launchPins.sid;session=1;integrity=$launchPins.integrity;sameMainThroughoutDwell=$true;responsiveThroughoutDwell=$true;loopbackAppReadyForMain=$true;pid=100+$i;createdUtc=$at;dwellStartUtc=$at.AddSeconds(1);attemptExitVerified=$false;appProcesses=1}
        }

        if ($variant -ceq 'reopenFailure') {
            foreach ($sample in $healthSamples) { $sample.state='Exited'; $sample.attemptExitVerified=$true; $sample.appProcesses=0; $sample.mainCount=0 }
        }
        $result=Invoke-StageAMatrixRun
        if ($variant -ceq 'reopenFailure' -and
            ($result.failure -cne 'REOPEN_FAILED' -or !$actions.Contains('launch-2') -or
             !$files.ContainsKey("$run\A-return-anchor.json") -or $files.ContainsKey("$run\A-return\RESULT_COMPLETE.json"))) { throw "Recovery path: $($result.failure)" }

        $cause=switch -Wildcard ($variant) {
            'gap' { 'Invalid watch field: observerGaps' }
            'unknown' { 'Invalid watch field: accessKnown' }
            'drift-*' { 'Invalid watch field: safe' }
            '*-Before' { 'Invalid watch field: safe' }
            '*-After' { 'Invalid watch field: safe' }
            'beforeAttestation' { 'Invalid watch field: writers' }
            'during' { 'Invalid watch field: writers' }
            'finalReadback' { 'Invalid watch field: writers' }
            '*receipt-first' { 'Invalid aggregate record' }
            '*receipt-last' { 'Inconsistent aggregate record' }
            'reported-*' { 'Invalid aggregate record' }
            'raw-*' { 'Raw mismatch: '+$variant.Substring(4) }
            'supervisor-*' { 'Stage A window closed' }
            'wait-*' { 'Stage A window closed' }
            'settle-*' { 'Stage A window closed' }
            { $_ -in 'cancelled','expired','lostWitness' } { 'Stage A window closed' }
            { $_ -in 'tray','helpers','providers' } { "Drain mismatch: $variant" }
            'reopenFailure' { 'REOPEN_FAILED' }
        }
        if ($failedStep -and $result.failure -cne @($cause)[0]) { throw "$variant unexpected cause: $($result.failure)" }
        if ($variant -like 'settle-*' -and !$actions.Contains('settle')) { throw 'Missing settle event' }
        if ($variant -like 'supervisor-*' -or $variant -like 'wait-*') {
            $expected='window-entry,pending,window-broker,broker,window-broker,broker-Supervisor,window-broker'
            if ($failedStep -ceq 'drain') { $expected+=',broker-Watcher,window-drain,wait,window-drain' }
            if (($actions -join ',') -cne "$expected,incident" -or $incidents[0].step -cne $failedStep) {
                throw "$variant unexpected dispatch trace: $($actions -join ',')"
            }
        }
        if ($variant -like 'drift-*') {
            $phase=$variant.Substring(6)
            $null=Invoke-StageASeal $null $watcher $run A $plan -VerifyOnly
            $record=ConvertFrom-Json ([Text.Encoding]::UTF8.GetString($files["$run\A\incident.json"].Bytes))
            if ($record.$phase.phase -cne $phase -or $record.$phase.containment -cne 'unsafe/unverified' -or
                ![object]::Equals($record.$phase.observations.enabled,$true) -or
                $files.ContainsKey("$run\A-return\RESULT_COMPLETE.json")) { throw 'Invalid sealed drift evidence' }
        }
        $pendingKey="acks\$run-A.pending.json"
        $statusKey="acks\$run-A.handback-status.json"
        $ackKey="acks\$run-A.ack.json"
        $expectedRecords=@()
        if ($variant -like 'settle-*') {
            $lastSettle=$actions.IndexOf('settle')
            if ($actions[$lastSettle+1] -cne 'watch-PreProbe' -or $actions[$lastSettle+2] -cne 'window-probe') {
                throw 'Missing post-settle window check'
            }
        }
        if ($failedStep -cne 'entry') { $expectedRecords+="write $run\He\$pendingKey" }
        if (!$failedStep) { $expectedRecords+="write $run\He\$ackKey" }
        if (!$failedStep -or $variant -ceq 'reopenFailure') {
            $expectedRecords+="write $run\He\$pendingKey","write $run\Runner\$statusKey"
            $durable=$disk[$statusKey]
            if ($durable.run -cne $run -or $disk[$pendingKey].run -cne $run -or
                $durable.deliveryToRyan -cne $result.delivery -or
                ![object]::Equals($durable.pendingDelivery,[bool]$failedStep)) { throw 'Durable status mismatch' }
        }
        $actual=@($caseObservation.targets | Where-Object { $_ -like "write $run\*\acks\*" })
        if ((@($actual | Sort-Object) -join '|') -cne (@($expectedRecords | Sort-Object) -join '|')) { throw 'Unexpected record writes' }
        if (!$failedStep) {
            $order='pending','broker','broker-Supervisor','broker-Watcher','wait','close','exit','watch-PostClose','settle','watch-PreProbe','child','watch-FinalReadback'
            if ((@($actions | Where-Object { $_ -cin $order }) -join ',') -cne ($order -join ',')) { throw 'Unexpected proof order' }
        }
        if ($result.failedStep -cne $failedStep -or $result.release -cne 'HOLD') { throw "$variant failed at $($result.failedStep): $($result.failure)" }
        if (@($actions | Where-Object { $_ -ceq 'child' }).Count -ne $children) { throw "$variant probe count" }
        $launchCount=@($actions | Where-Object { $_ -like 'launch-*' }).Count
        $expectedLaunches=if ($variant -ceq 'reopenFailure') { 2 } elseif (!$failedStep) { 1 } else { 0 }
        if ($launchCount -ne $expectedLaunches) { throw "$variant unexpected return launch count" }
        if ($failedStep) {
            if ($result.status -cne 'Incident' -or $incidents.Count -ne 1 -or $result.delivery -cne 'unverified' -or
                $actions[-1] -cne 'incident' -or @($actions | Where-Object { $_ -like 'window-*' })[-1] -cne "window-$failedStep") {
                throw "$variant advanced after failure"
            }
        } elseif ($result.status -cne 'PASS' -or $result.delivery -cne 'verified' -or $incidents.Count) { throw "$variant lost handback" }
    } finally { Assert-CaseObservation $caseObservation }
    "$variant PASS children=$children outsideWrites=0 privilegedCalls=0"
}
Test-ReturnEvidence $true
Test-ReturnEvidence $false
'Seal to Publish integration: 2 cases passed'


foreach ($variant in 'tray','helpers','providers') { Test-MatrixCase $variant drain 0 }
foreach ($variant in 'gap','unknown','beforeAttestation','drift-Before','missing-Before','null-Before','cancelled','expired','lostWitness','settle-cancelled','settle-expired','settle-lostWitness') { Test-MatrixCase $variant probe 0 }
foreach ($variant in 'during','finalReadback','drift-After','missing-After','null-After','missing-receipt-first','null-receipt-first','missing-receipt-last','null-receipt-last','reported-gateBlobSha256','reported-backupBlobSha256') { Test-MatrixCase $variant probe 1 }
foreach ($variant in 'raw-gateBlobSha256','raw-backupBlobSha256') { Test-MatrixCase $variant entry 0 }

foreach ($change in 'cancelled','expired','lostWitness') {
    Test-MatrixCase "supervisor-$change" broker 0
    Test-MatrixCase "wait-$change" drain 0
}

Test-MatrixCase clean $null 1
Test-MatrixCase expectedLiveApp $null 1
Test-MatrixCase reopenFailure return 1

foreach ($variant in 'gap','drift-Before') {
    $rejection=$null
    try { Test-MatrixCase $variant probe 0 -injectReadinessFailure }
    catch { $rejection=$_.Exception.Message }
    if ($rejection -cne "$variant unexpected cause: Unrelated readiness failure") { throw 'Readiness control escaped' }
    "$variant unrelated readiness rejected"
}
