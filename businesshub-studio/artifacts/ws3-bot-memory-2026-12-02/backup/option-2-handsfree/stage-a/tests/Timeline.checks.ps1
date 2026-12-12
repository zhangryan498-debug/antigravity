$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Boundary.ps1"
. "$PSScriptRoot\..\package\Pins.ps1"
. "$PSScriptRoot\..\package\Timeline.ps1"

function Assert-Timeline($Condition, [string]$Message) {
    if (!$Condition) { throw $Message }
}
function Get-TimelineLines([IO.MemoryStream]$Stream) {
    $bytes = $Stream.ToArray()
    Assert-Timeline ($bytes.Length -gt 0 -and $bytes[$bytes.Length - 1] -eq 10) 'Missing LF'
    Assert-Timeline (!($bytes.Length -ge 3 -and $bytes[0] -eq 239 -and $bytes[1] -eq 187 -and $bytes[2] -eq 191)) 'BOM present'
    $text = [Text.UTF8Encoding]::new($false, $true).GetString($bytes)
    Assert-Timeline (!$text.Contains("`r")) 'CR present'
    @($text.TrimEnd("`n").Split("`n"))
}
function Get-LineHash([string]$Line) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Line)))).Replace('-', '').ToLowerInvariant() }
    finally { $sha.Dispose() }
}
function Sync-StageATimelineStream($Stream) {
    $Stream.Flush()
    $script:syncLengths.Add($Stream.Length)
}
$fields = 'seq','utc','elapsedMs','nonce','stage','step','host','sid','session','privilege','inputPins','expected','observed','nativeExitCode','failureCategory','hold','recovery','prevEventSha256','event'
foreach ($case in 'success','effect-throw','effect-output','readback-false','readback-throw','readback-output','cleanup-failure','tamper','gap','truncate','truncate-record','closed','return') {
    $receipt = $null
    Invoke-BoundaryCase {
        param($request,$root)
        $script:syncLengths = [Collections.Generic.List[long]]::new()
        $stream = [IO.MemoryStream]::new()
        $counts = @{ effect = 0; readback = 0; forward = 0; cleanup = 0; closed = 0 }
        $chain = New-StageATimeline $stream 'fixture-nonce' 'S-1-5-21-1-2-3-1000'
        $effect = {
            $counts.effect++
            $lines = @(Get-TimelineLines $stream)
            Assert-Timeline (($lines[-1] | ConvertFrom-Json).event -ceq 'intent') 'Intent not visible before effect'
            Assert-Timeline ($script:syncLengths.Count -gt 0 -and $script:syncLengths[-1] -eq $stream.Length) 'Intent not flushed before effect'
            if ($case -in 'effect-throw','cleanup-failure') { throw 'RAW_EFFECT_SECRET' }
            if ($case -eq 'effect-output') { 'RAW_EFFECT_SECRET'; return 0 }
            return [int]0
        }
        $readback = {
            param($code)
            $counts.readback++
            if ($case -in 'effect-throw','effect-output','cleanup-failure') {
                Assert-Timeline ($null -eq $code) 'Invented native code'
            } else { Assert-Timeline ($code -is [int] -and $code -eq 0) 'Wrong native code' }
            if ($case -eq 'readback-throw') { throw 'RAW_READBACK_SECRET' }
            if ($case -eq 'readback-output') { 'RAW_READBACK_SECRET'; return $true }
            return [bool]($case -ne 'readback-false')
        }
        $errorText = ''
        $output = @()
        try { $output = @(Invoke-StageATransition $chain 'check' $effect $readback) } catch { $errorText = $_.Exception.Message }
        $failing = $case -in 'effect-throw','effect-output','readback-false','readback-throw','readback-output','cleanup-failure'
        if ($failing) {
            $category = if ($case -in 'effect-throw','effect-output','cleanup-failure') { 'effect' } else { 'readback' }
            Assert-Timeline ($errorText -ceq $category) 'First failure category not sanitized'

            try { Invoke-StageATransition $chain 'check' { $counts.forward++; [int]0 } { param($code) $true } } catch { }
            Assert-Timeline ($counts.forward -eq 0) 'Forward effect ran after failure'

            try { Invoke-StageATransition $chain 'cleanup' { $counts.cleanup++; [int]0 } { param($code) if ($case -eq 'cleanup-failure') { throw 'RAW_CLEANUP_SECRET' }; $true } } catch { }
            Assert-Timeline ($counts.cleanup -eq 1) 'Cleanup was not allowed'
        } else { Assert-Timeline (!$errorText) 'Unexpected transition failure' }
        Assert-Timeline ($counts.effect -eq 1) 'Wrong effect count'
        Assert-Timeline ($counts.readback -eq 1) 'Wrong readback count'
        Assert-Timeline (($output -join '') -notmatch 'RAW_' -and $errorText -notmatch 'RAW_') 'Unexpected output leaked'
        $lines = @(Get-TimelineLines $stream)
        $expectedEvents = if ($failing) { 4 } else { 2 }
        Assert-Timeline ($lines.Count -eq $expectedEvents) 'Missing intent/readback pair'
        $previous = '0' * 64
        for ($i = 0; $i -lt $lines.Count; $i++) {
            $record = $lines[$i] | ConvertFrom-Json
            foreach ($field in $fields) { Assert-Timeline ($null -ne $record.PSObject.Properties[$field]) "Missing field $field" }
            Assert-Timeline ($record.seq -eq ($i + 1) -and $record.prevEventSha256 -ceq $previous) 'Sequence or predecessor mismatch'
            $expectedEvent = if ($i % 2) { 'readback' } else { 'intent' }
            Assert-Timeline ($record.event -ceq $expectedEvent) 'Invalid event order'
            Assert-Timeline ($record.nonce -ceq 'fixture-nonce' -and $record.stage -ceq 'A' -and $record.host -ceq 'worker1' -and
                $record.sid -ceq 'S-1-5-21-1-2-3-1000' -and $record.privilege -ceq 'Limited' -and $record.session -eq 1 -and
                $record.hold -ceq 'HOLD' -and $record.utc -match '\+00:00$' -and $record.elapsedMs -ge 0) 'Invalid provenance'
            $pins = Get-StageAPinDigests
            foreach ($key in $pins.Keys) { Assert-Timeline ($record.inputPins.$key -ceq $pins[$key]) 'Invalid input pin' }
            Assert-Timeline ($lines[$i] -notmatch 'RAW_(EFFECT|READBACK|CLEANUP)_SECRET') 'Raw exception leaked into record'
            $previous = Get-LineHash $lines[$i]
        }
        Assert-Timeline ($script:syncLengths.Count -ge $lines.Count -and $script:syncLengths[-1] -eq $stream.Length) 'Events not flushed'
        if ($case -eq 'cleanup-failure') {
            $failures = @($lines | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.failureCategory })
            Assert-Timeline ($failures.Count -gt 0 -and $failures[-1].failureCategory -ceq 'effect') 'Cleanup replaced first failure'
        }
        if ($case -eq 'tamper') { $stream.Position = 0; $stream.WriteByte(88) }
        if ($case -eq 'gap') {
            $bytes = [Text.Encoding]::UTF8.GetBytes(($lines[1..($lines.Count - 1)] -join "`n") + "`n")
            $stream.SetLength(0); $stream.Write($bytes, 0, $bytes.Length)
        }
        if ($case -eq 'truncate') { $stream.SetLength($stream.Length - 1) }
        if ($case -eq 'truncate-record') { $stream.SetLength([Text.Encoding]::UTF8.GetByteCount($lines[0]) + 1) }
        $closeError = $null
        try { $head = Close-StageATimeline $chain } catch { $closeError = $_ }
        if ($case -in 'tamper','gap','truncate','truncate-record') { Assert-Timeline ($null -ne $closeError) 'Corruption accepted' }
        else {
            Assert-Timeline ($null -eq $closeError -and $head -ceq $previous) 'Incorrect close head'
            if ($case -eq 'closed') {
                $before = $stream.Length
                try { Invoke-StageATransition $chain 'cleanup' { $counts.closed++; [int]0 } { param($code) $true } } catch { }
                Assert-Timeline ($counts.closed -eq 0 -and $stream.Length -eq $before) 'Closed chain changed'
            }
            if ($case -eq 'return') {
                $fresh = [IO.MemoryStream]::new(); $digest = 'a' * 64; $sealed = $stream.ToArray()
                $returnChain = New-StageAReturnTimeline $fresh $chain $digest
                Invoke-StageATransition $returnChain 'return-health' { [int]0 } { param($code) $true }
                $returnLines = @(Get-TimelineLines $fresh); $first = $returnLines[0] | ConvertFrom-Json
                Assert-Timeline ($first.seq -eq 1 -and $first.prevEventSha256 -ceq $head -and $returnLines[0].Contains($digest)) 'Return chain not bound to measurement'
                Assert-Timeline ([Convert]::ToBase64String($stream.ToArray()) -ceq [Convert]::ToBase64String($sealed)) 'Measurement chain changed'
                $null = Close-StageATimeline $returnChain
            }
        }
    } ([ref]$receipt)
    Assert-BoundaryObservation $receipt
    Write-Output "PASS $case outsideWrites=0 privilegedCalls=0"
}

foreach ($case in 'probe-exit','check-exit','return-steps','recovery','gate-missing','gate-false','gate-nonboolean','gate-multiple','cleanup-fault') {
    $receipt = $null
    Invoke-BoundaryCase {
        param($request,$root)
        $script:syncLengths = [Collections.Generic.List[long]]::new()
        $stream = [IO.MemoryStream]::new()
        $chain = New-StageATimeline $stream 'fixture-nonce' 'S-1-5-21-1-2-3-1000'
        $calls = @{ count = 0 }
        if ($case -in 'probe-exit','check-exit') {
            $step = if ($case -eq 'probe-exit') { 'probe' } else { 'check' }
            $err = ''
            try { Invoke-StageATransition $chain $step { [int]7 } { param($code) $code -eq 7 } } catch { $err = $_.Exception.Message }
            if ($case -eq 'check-exit') { Assert-Timeline (!$err) 'Non-probe exit rejected'; return }
            $record = (Get-TimelineLines $stream)[-1] | ConvertFrom-Json
            Assert-Timeline ($err -ceq 'probe-exit' -and $record.nativeExitCode -eq 7 -and $record.observed -ceq 'verified' -and $record.transitionFault -ceq 'probe-exit' -and $record.failureCategory -ceq 'probe-exit') 'Probe exit not recorded as failure'
            try { Invoke-StageATransition $chain 'check' { $calls.count++; [int]0 } { $true } } catch { Assert-Timeline ($_.Exception.Message -ceq 'probe-exit') 'Original failure lost' }
            Assert-Timeline ($calls.count -eq 0) 'Forward check dispatched'
            return
        }
        if ($case -eq 'cleanup-fault') {
            try { Invoke-StageATransition $chain 'check' { [int]0 } { $false } } catch { }
            $err = ''
            try { Invoke-StageATransition $chain 'cleanup' { throw 'RAW_CLEANUP_SECRET' } { $true } } catch { $err = $_.Exception.Message }
            $lines = @(Get-TimelineLines $stream); $record = $lines[-1] | ConvertFrom-Json
            Assert-Timeline ($err -ceq 'readback' -and $record.transitionFault -ceq 'effect' -and $record.observed -ceq 'verified' -and $record.failureCategory -ceq 'readback' -and ($lines -join '') -notmatch 'RAW_CLEANUP_SECRET') 'Cleanup fault lost or leaked'
            return
        }
        if ($case -eq 'recovery') {
            try { Invoke-StageATransition $chain 'check' { [int]0 } { $false } } catch { }
            foreach ($step in 'containment','cleanup') {
                $err = ''; try { Invoke-StageATransition $chain $step { $calls.count++; [int]0 } { $true } } catch { $err = $_.Exception.Message }
                Assert-Timeline ($err -ceq 'readback') 'Measurement recovery lost original failure'
            }
            Assert-Timeline ($calls.count -eq 2) 'Measurement recovery not dispatched'
        } else { Invoke-StageATransition $chain 'check' { [int]0 } { $true } }
        $null = Close-StageATimeline $chain
        $returnStream = [IO.MemoryStream]::new()
        $returnChain = New-StageAReturnTimeline $returnStream $chain ('a' * 64)
        if ($case -eq 'return-steps') {
            foreach ($step in 'check','entry','pre-close','quiescence','probe') {
                $denied = $false
                try { Invoke-StageATransition $returnChain $step { $calls.count++; [int]0 } { $true } } catch { $denied = $true }
                Assert-Timeline $denied "Return accepted $step"
            }
            Assert-Timeline ($calls.count -eq 0 -and $returnStream.Length -eq 0) 'Return measurement dispatched'
            return
        }
        if ($case -in 'gate-missing','gate-false','gate-nonboolean','gate-multiple') {
            $denied = $false
            try {
                if ($case -eq 'gate-missing') { Invoke-StageATransition $returnChain 'launch' { $calls.count++; [int]0 } { $true } }
                elseif ($case -eq 'gate-false') { Invoke-StageATransition $returnChain 'launch' { $calls.count++; [int]0 } { $true } { $false } }
                elseif ($case -eq 'gate-nonboolean') { Invoke-StageATransition $returnChain 'launch' { $calls.count++; [int]0 } { $true } { 'true' } }
                else { Invoke-StageATransition $returnChain 'launch' { $calls.count++; [int]0 } { $true } { $true; $true } }
            } catch { $denied = $true }
            Assert-Timeline ($denied -and $calls.count -eq 0 -and $returnStream.Length -eq 0) 'Launch gate did not deny before effect'
            return
        }
        foreach ($step in 'launch','return-health','containment','cleanup') {
            $err = ''
            try { Invoke-StageATransition $returnChain $step { $calls.count++; [int]0 } { $true } { $true } } catch { $err = $_.Exception.Message }
            Assert-Timeline ($err -ceq 'readback') "Return $step lost original failure"
        }
        $lines = @(Get-TimelineLines $returnStream)
        Assert-Timeline ($calls.count -eq 6 -and $lines.Count -eq 8) 'Return recovery missing paired records'
        for ($i = 0; $i -lt $lines.Count; $i++) {
            $record = $lines[$i] | ConvertFrom-Json
            $event = if ($i % 2) { 'readback' } else { 'intent' }
            Assert-Timeline ($record.event -ceq $event -and $record.failureCategory -ceq 'readback') 'Return recovery record invalid'
        }
    } ([ref]$receipt)
    Assert-BoundaryObservation $receipt
    Write-Output "PASS regression-$case outsideWrites=0 privilegedCalls=0"
}
