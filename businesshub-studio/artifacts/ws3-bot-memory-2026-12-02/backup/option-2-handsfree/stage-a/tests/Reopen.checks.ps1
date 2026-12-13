$ErrorActionPreference = 'Stop'
function Test-ReopenSource([byte[]]$Bytes, [switch]$SkipDigest) {
    if ($Bytes -contains 13 -or ($Bytes.Length -ge 3 -and $Bytes[0] -eq 239 -and $Bytes[1] -eq 187 -and $Bytes[2] -eq 191)) { return $false }
    try { $Source=[Text.UTF8Encoding]::new($false,$true).GetString($Bytes) } catch { return $false }
    $tokens=$null; $errors=$null
    $tree=[Management.Automation.Language.Parser]::ParseInput($Source,[ref]$tokens,[ref]$errors)
    if ($errors.Count) { return $false }
    $functions=@('Enter-StageAReopen','Read-StageAReopenSafety','Request-StageAReopen','Read-StageAReopenHealth','Assert-ReopenValue','Invoke-StageAReopen')
    $commands=@('Assert-ReopenValue','Enter-StageAReopen','Read-StageAReopenSafety','Request-StageAReopen','Read-StageAReopenHealth')
    $statements=@($tree.EndBlock.Statements)
    if ($statements.Count -ne $functions.Count) { return $false }
    foreach ($statement in $statements) {
        if ($statement -isnot [Management.Automation.Language.FunctionDefinitionAst] -or $statement.Name -cnotin $functions) { return $false }
    }
    if (@($statements.Name | Select-Object -Unique).Count -ne $functions.Count) { return $false }
    foreach ($node in $tree.FindAll({param($n) $true},$true)) {
        if ($node -is [Management.Automation.Language.RedirectionAst]) { return $false }
        if ($node -is [Management.Automation.Language.CommandAst] -and ($node.InvocationOperator -ne [Management.Automation.Language.TokenKind]::Unknown -or $node.GetCommandName() -cnotin $commands)) { return $false }
        if ($node -is [Management.Automation.Language.VariableExpressionAst] -and $node.VariablePath.UserPath -match ':') { return $false }
        if ($node -is [Management.Automation.Language.InvokeMemberExpressionAst] -and $node.Extent.Text -cnotin @('$Record.Contains($Key)','$safeUtc.AddSeconds(120)','[object]::Equals($Record[$Key], $Expected)','[string]::IsNullOrWhiteSpace($pins.publisher)')) { return $false }
        if ($node -is [Management.Automation.Language.AttributeAst] -and $node.Extent.Text -cne '[CmdletBinding()]') { return $false }
        if ($node -is [Management.Automation.Language.TypeExpressionAst] -or $node -is [Management.Automation.Language.ConvertExpressionAst]) {
            $type=if ($node -is [Management.Automation.Language.TypeExpressionAst]) { $node.TypeName.FullName } else { $node.Type.TypeName.FullName }
            if ($type -cnotin @('Collections.IDictionary','object','string','int','datetime','CmdletBinding')) { return $false }
        }
    }
    if ($SkipDigest) { return $true }
    $sha=[Security.Cryptography.SHA256]::Create()
    try { $digest=([BitConverter]::ToString($sha.ComputeHash($Bytes))).Replace('-','') } finally { $sha.Dispose() }
    return $digest -ceq 'DEF25D82070D67672C16AFB8BB456DA7FB042F1CCD78842DA2BB33DC2677BF33'
}
$bytes=[IO.File]::ReadAllBytes("$PSScriptRoot\..\package\Reopen.ps1")
if (!(Test-ReopenSource $bytes)) { throw 'Package source admission failed' }
$source=[Text.Encoding]::UTF8.GetString($bytes)
foreach ($badBytes in @(([byte[]](239,187,191) + $bytes), ($bytes + [byte]13))) {
    if (Test-ReopenSource $badBytes -SkipDigest) { throw 'Invalid package encoding accepted' }
}
$negative=@(
    $source.Replace('[CmdletBinding()]','[System.Diagnostics.DebuggerStepThrough()]'),
    ($source+"`nGet-Date"),
    $source.Replace("throw 'Return claim unavailable'", 'Get-Date'),
    $source.Replace("throw 'Return claim unavailable'", '& $x'),
    $source.Replace("throw 'Return claim unavailable'", '$env:PATH'),
    $source.Replace("throw 'Return claim unavailable'", "'x' > x"),
    $source.Replace("throw 'Return claim unavailable'", "[IO.File]::Delete('x')")
)
foreach ($bad in $negative) { if (Test-ReopenSource ([Text.Encoding]::UTF8.GetBytes($bad)) -SkipDigest) { throw 'Source gate negative control accepted' } }
. ([scriptblock]::Create($source))
function Enter-StageAReopen { $script:trace.Add('claim'); return $script:claim }
function Read-StageAReopenSafety($Run,$Attempt) { $script:trace.Add("safety:$Run`:$Attempt"); if (($name -eq 'MutateFirst' -and $Attempt -eq 1) -or ($name -eq 'MutateRetry' -and $Attempt -eq 2)) {
        $script:claim.preQuit.rawSha256='b'*64
        $script:safety[$Attempt-1].pins.rawSha256='b'*64
    }
    return $script:safety[$Attempt-1]
}
function Request-StageAReopen($Run,$Attempt) { $script:trace.Add("launch:$Run`:$Attempt"); $script:effects.launches++
    if ($name -eq 'MutateIdentity') {
        foreach ($key in 'image','sid') {
            $script:claim.preQuit[$key]='changed'
            $script:health[0][$key]='changed'
        }
    }
    if ($name -eq 'Advance') { $script:safety[0].utc=$script:safety[0].utc.AddSeconds(150) }
}
function Read-StageAReopenHealth($Run,$Attempt,$DeadlineUtc) {
    $script:trace.Add("health:$Run`:$Attempt")
    $script:observedDeadlines.Add($DeadlineUtc)
    if ($name -eq 'Rewind') { $script:safety[0].utc=$t }
    return $script:health[$Attempt-1]
}
function Assert-Check($Condition,$Message) { if (!$Condition) { throw $Message } }
$cases = [ordered]@{ Success='Ready'; Abort='Ready'; SupervisorLoss='Ready'; Survivor='Ready'; Retry='Ready'; Exhaust='REOPEN_FAILED'; ExitUnverified='REOPEN_FAILED'; StaleRetry='REOPEN_FAILED'; Late='REOPEN_FAILED'; WrongSurvivor='REOPEN_FAILED'; Tray='REOPEN_FAILED'; SealIncident='Ready'; AnchorIncident='Ready'; SealUnsafe='REOPEN_FAILED'; UnknownSeal='REOPEN_FAILED'; Claim='REOPEN_FAILED'; Guard='REOPEN_FAILED'; Writer='REOPEN_FAILED'; Profile='REOPEN_FAILED'; Dwell='REOPEN_FAILED'; Identity='REOPEN_FAILED' }
foreach ($key in 'image','operator','session','integrity','sid','rawSha256','publisher','arguments','originalPid','originalUtc','fixedLocalNtfs','nonRedirected','trustedPublisher','approvedArguments','originalMainVerified') { $cases["Pin-$key"]='REOPEN_FAILED' }
$cases.MissingLoopback='REOPEN_FAILED'; $cases.UnresponsiveSurvivor='REOPEN_FAILED'; $cases.PartialPopulation='REOPEN_FAILED'
$cases.DuplicateMain='REOPEN_FAILED'; $cases.StaleCreation='REOPEN_FAILED'; $cases.RetryChangedPins='REOPEN_FAILED'
$cases.DeadlineBoundary='Ready'; $cases.AckIndependent='Ready'
foreach ($key in 'independentLimitedWatcher','coverageComplete','writersDrained','profileSafe','zeroProfileWrites','containmentVerified','signInSafetyVerified','holdDisabled','guardProcesses','taskInstances','hungWriters') { $cases["Safety-$key"]='REOPEN_FAILED' }
$beforeSafety='ReasonAbort','ReasonSuccess','ReasonMixed','ReasonInt','ClaimRun','MissingHash','BadHash','BadUtcKind'
$beforeLaunch='MutateFirst','ShadowWrong','ShadowNull','StaleSafety','SafetyRun','SafetyAttempt','SurvivorOnSuccess'
$afterLaunch='MixedState','ExitMain','ExitMissing','ExitApps','ReadyExited','MutateIdentity','Advance','Rewind',
             'EarlyDwell','LateDwell','HealthRun','HealthAttempt','HealthCoverage','MutateRetry','RetrySurvivor'
foreach ($case in ($beforeSafety+$beforeLaunch+$afterLaunch)) { $cases[$case]='REOPEN_FAILED' }
foreach ($name in $cases.Keys) {
    $script:observedDeadlines=[Collections.Generic.List[datetime]]::new()
    $script:effects=@{outsideWrites=0;privilegedCalls=0;launches=0}
    $script:trace=[Collections.Generic.List[string]]::new()
    try {
        $t=[datetime]::SpecifyKind([datetime]'2026-12-12T12:00:00',[DateTimeKind]::Utc)
        $pins=@{image='C:\Users\28030\AppData\Local\Programs\OpenMausBot\OpenMausBot.exe';operator='28030';session=1;integrity='S-1-16-8192';sid='S-1-5-21-1-2-3-4';rawSha256=('a'*64);publisher='publisher';arguments='args';originalPid=42;originalUtc=$t;fixedLocalNtfs=$true;nonRedirected=$true;trustedPublisher=$true;approvedArguments=$true;originalMainVerified=$true}
        $run='20261212T120000Z-test'
        $script:claim=@{exclusiveClaim=$true;reason='Success';runId=$run;preQuit=$pins}
        $script:safety=@(); $script:health=@()
        foreach ($i in 1..2) {
            $at=$t.AddSeconds($i*10)
            $copy=@{}; foreach ($key in $pins.Keys) { $copy[$key]=$pins[$key] }
            $script:safety+=@{runId=$run;attempt=$i;pins=$copy;utc=$at;independentLimitedWatcher=$true;coverageComplete=$true;writersDrained=$true;profileSafe=$true;zeroProfileWrites=$true;containmentVerified=$true;signInSafetyVerified=$true;holdDisabled=$true;guardProcesses=0;taskInstances=0;hungWriters=0;sealState='Verified';anchorState='Verified';independentIncidentSafety=$true;population='Empty'}
            $script:health+=@{runId=$run;attempt=$i;coverageComplete=$true;utc=$at.AddSeconds(5);state='Ready';mainCount=1;image=$pins.image;sid=$pins.sid;session=1;integrity=$pins.integrity;sameMainThroughoutDwell=$true;responsiveThroughoutDwell=$true;loopbackAppReadyForMain=$true;pid=100+$i;createdUtc=$at;dwellStartUtc=$at.AddSeconds(1);attemptExitVerified=$false;appProcesses=1}
        }
        switch -Wildcard ($name) {
            'Abort' { $script:claim.reason='Abort' }
            'SupervisorLoss' { $script:claim.reason='SupervisorLoss' }
            'Survivor' { $script:claim.reason='Abort'; $script:safety[0].population='OriginalMain'; $script:health[0].pid=42; $script:health[0].createdUtc=$t }
            'WrongSurvivor' { $script:claim.reason='Abort'; $script:safety[0].population='OriginalMain'; $script:health[0].createdUtc=$t }
            'Retry' { $script:health[0].state='Exited' }
            'Exhaust' { $script:health[0].state='Exited'; $script:health[1].state='Exited' }
            'ExitUnverified' { $script:health[0].state='Exited'; $script:health[0].attemptExitVerified=$false }
            'StaleRetry' { $script:health[0].state='Exited'; $script:safety[1].utc=$script:health[0].utc }
            'Late' { $script:health[0].utc=$script:safety[0].utc.AddSeconds(121) }
            'Tray' { $script:safety[0].population='Tray' }
            'SealIncident' { $script:safety[0].sealState='Failed' }
            'AnchorIncident' { $script:safety[0].anchorState='Failed' }
            'SealUnsafe' { $script:safety[0].sealState='Failed'; $script:safety[0].independentIncidentSafety=$false }
            'UnknownSeal' { $script:safety[0].sealState='Unknown' }
            'Claim' { $script:claim.exclusiveClaim=$false }
            'Guard' { $script:safety[0].guardProcesses=1 }
            'Writer' { $script:safety[0].hungWriters=1 }
            'Profile' { $script:safety[0].profileSafe=$false }
            'Dwell' { $script:health[0].sameMainThroughoutDwell=$false }
            'Identity' { $script:health[0].sid='wrong' }
            'MissingLoopback' { $script:health[0].loopbackAppReadyForMain=$false }
            'UnresponsiveSurvivor' { $script:claim.reason='Abort'; $script:safety[0].population='OriginalMain'; $script:health[0].pid=42; $script:health[0].createdUtc=$t; $script:health[0].responsiveThroughoutDwell=$false }
            'PartialPopulation' { $script:safety[0].population='Partial' }
            'DuplicateMain' { $script:health[0].mainCount=2 }
            'StaleCreation' { $script:health[0].createdUtc=$t }
            'RetryChangedPins' { $script:health[0].state='Exited'; $script:safety[1].pins.rawSha256=('b'*64) }
            'DeadlineBoundary' { $script:health[0].utc=$script:safety[0].utc.AddSeconds(120) }
            'AckIndependent' {
                foreach ($record in $script:claim,$script:health[0]) {
                    $record.handbackAck='verified'; $record.deliveryToRyan='verified'
                    $record.release='LIVE'; $record.pendingDelivery=$false
                }
            }
            'ReasonAbort' { $script:claim.reason=@('Abort') }
            'ReasonSuccess' { $script:claim.reason=@('Success') }
            'ReasonMixed' { $script:claim.reason=@('Abort','Bogus') }
            'ReasonInt' { $script:claim.reason=1 }
            'ClaimRun' { $script:claim.runId='invalid' }
            'MissingHash' { $pins.Remove('rawSha256') }
            'BadHash' { $pins.rawSha256='invalid' }
            'BadUtcKind' { $pins.originalUtc=[datetime]::SpecifyKind($t,'Unspecified') }
            'ShadowWrong' { $pins['Keys']=@(); $script:safety[0].pins=@{image='wrong'} }
            'ShadowNull' { $pins['Keys']=@(); $script:safety[0].pins=$null }
            'StaleSafety' { $script:safety[0].utc=$t }
            'SafetyRun' { $script:safety[0].runId='other' }
            'SafetyAttempt' { $script:safety[0].attempt=2 }
            'SurvivorOnSuccess' { $script:safety[0].population='OriginalMain'; $script:health[0].pid=42; $script:health[0].createdUtc=$t }
            'MutateRetry' { $script:health[0].state='Exited' }
            'RetrySurvivor' { $script:claim.reason='Abort'; $script:health[0].state='Exited'; $script:safety[1].population='OriginalMain' }
            'ReadyExited' { $script:health[0].attemptExitVerified=$true }
            'Advance' {
                $start=$script:safety[0].utc
                $script:health[0].createdUtc=$start.AddSeconds(151)
                $script:health[0].dwellStartUtc=$start.AddSeconds(152)
                $script:health[0].utc=$start.AddSeconds(155)
            }
            'Rewind' { $script:health[0].createdUtc=$t; $script:health[0].dwellStartUtc=$t; $script:health[0].utc=$t.AddSeconds(5) }
            'EarlyDwell' { $script:health[0].dwellStartUtc=$t }
            'LateDwell' { $script:health[0].dwellStartUtc=$script:health[0].utc }
            'HealthRun' { $script:health[0].runId='other' }
            'HealthAttempt' { $script:health[0].attempt=2 }
            'HealthCoverage' { $script:health[0].coverageComplete=$false }
            'Pin-*' { $script:safety[0].pins.Remove($name.Substring(4)) }
            'Safety-*' { $script:safety[0].Remove($name.Substring(7)) }
        }
        foreach ($sample in $script:health) {
            if ($sample.state -ceq 'Exited') {
                $sample.appProcesses=0
                $sample.mainCount=0
                $sample.attemptExitVerified=($name -ne 'ExitUnverified')
            }
        }
        if ($name -in 'MixedState','ExitMain','ExitMissing','ExitApps') {
            $exitSample=$script:health[0]
            $exitSample.state='Exited'; $exitSample.attemptExitVerified=$true
            $exitSample.mainCount=0; $exitSample.appProcesses=0
            switch ($name) {
                MixedState { $exitSample.state=@('Ready','Exited') }
                ExitMain { $exitSample.mainCount=1 }
                ExitMissing { $exitSample.Remove('mainCount') }
                ExitApps { $exitSample.appProcesses=1 }
            }
        }
        $result=Invoke-StageAReopen
        Assert-Check ($result.status -ceq $cases[$name]) "$name status $($result.status)"
        $expectedLaunches=if ($name -in 'Retry','Exhaust') {2} elseif ($name -in $afterLaunch -or $name -in 'Success','Abort','SupervisorLoss','Late','Dwell','Identity','SealIncident','AnchorIncident','ExitUnverified','StaleRetry','MissingLoopback','DuplicateMain','StaleCreation','RetryChangedPins','DeadlineBoundary','AckIndependent') {1} else {0}
        Assert-Check ($script:effects.launches -eq $expectedLaunches) "$name launches $($script:effects.launches)"
        if ($name -in $beforeSafety) { Assert-Check ($script:trace.Count -eq 1) "$name reached safety" }
        if ($name -in $afterLaunch -and $name -notin 'MutateRetry','RetrySurvivor') {
            Assert-Check ($script:trace -notcontains "safety:$run`:2") "$name reached retry safety"
        }
        for ($j=0; $j -lt $script:observedDeadlines.Count; $j++) {
            Assert-Check ($script:observedDeadlines[$j] -eq $t.AddSeconds(120+10*($j+1))) "$name shifted deadline"
        }
        if ($name -eq 'Advance') { Assert-Check ($script:observedDeadlines.Count -eq 1) 'Missing health deadline' }
        if ($result.status -ceq 'REOPEN_FAILED') { Assert-Check $result.protectedIncidentOnly "$name unprotected failure" }
        Assert-Check ($result.attempts -eq $expectedLaunches) "$name attempts"
        Assert-Check ($result.release -ceq 'HOLD' -and $result.handbackAck -ceq 'unverified' -and $result.deliveryToRyan -ceq 'unverified' -and $result.pendingDelivery) "$name delivery"
        if ($name -in 'SealIncident','AnchorIncident','Exhaust') { Assert-Check $result.protectedIncidentOnly "$name incident" }
        if ($name -in 'Success','Abort','SupervisorLoss','Survivor','Retry','DeadlineBoundary','AckIndependent') { Assert-Check (!$result.protectedIncidentOnly) "$name normal readiness incident flag" }
    } finally {
        $allowed=@('claim',"safety:$run`:1","safety:$run`:2","launch:$run`:1","launch:$run`:2","health:$run`:1","health:$run`:2")
        foreach ($effect in $script:trace) { Assert-Check ($effect -cin $allowed) "$name unexpected adapter effect $effect" }
        foreach ($effect in $allowed) { Assert-Check (@($script:trace | Where-Object { $_ -ceq $effect }).Count -le 1) "$name repeated adapter effect $effect" }
        Assert-Check (@($script:trace | Where-Object { $_ -clike 'launch:*' }).Count -eq $script:effects.launches) "$name launch trace"
        if ($name -eq 'Retry') { Assert-Check (($script:trace -join ',') -ceq "claim,safety:$run`:1,launch:$run`:1,health:$run`:1,safety:$run`:2,launch:$run`:2,health:$run`:2") 'retry order' }
        Assert-Check ($script:effects.outsideWrites -eq 0) "$name outside writes"
        Assert-Check ($script:effects.privilegedCalls -eq 0) "$name privileged calls"
    }
    Write-Output "PASS $name"
}
Write-Output "PASS $($cases.Count) cases; synthetic adapters only"
