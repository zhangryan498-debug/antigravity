# Caller owns the exclusive read/write stream and supplies the admitted ticket identity.
function New-StageATimeline($Stream, $Nonce, $Sid) {
    if (($Stream -isnot [IO.MemoryStream] -and $Stream -isnot [IO.FileStream]) -or
        !$Stream.CanSeek -or !$Stream.CanRead -or !$Stream.CanWrite -or $Stream.Length -ne 0 -or
        $Nonce -isnot [string] -or $Nonce -cnotmatch '\A[A-Za-z0-9_-]{1,128}\z' -or
        $Sid -isnot [string] -or $Sid -cnotmatch '\AS-1-5-21-(?:[0-9]+-){3}[0-9]+\z') { throw 'timeline input' }
    @{
        stream=$Stream; nonce=$Nonce; sid=$Sid; timer=[Diagnostics.Stopwatch]::StartNew()
        pins=(Get-StageAPinDigests); head=('0' * 64); seq=0; length=0L
        firstFailure=$null; closed=$false; broken=$false; busy=$false
        measurementDigest=$null; origin=('0' * 64); returnStarted=$false
    }
}

function Get-StageARecordHash([byte[]]$Bytes) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { [BitConverter]::ToString($sha.ComputeHash($Bytes)).Replace('-', '').ToLowerInvariant() }
    finally { $sha.Dispose() }
}

function Sync-StageATimelineStream($Stream) {
    if ($Stream -is [IO.FileStream]) { $Stream.Flush($true) } else { $Stream.Flush() }
}

function Assert-StageATimelineBytes($Chain) {
    $stream = $Chain.stream
    if ($stream.Length -ne $Chain.length) { throw 'timeline length' }
    $stream.Position = 0
    $previous = $Chain.origin
    $encoding = [Text.UTF8Encoding]::new($false,$true)
    # Scan LF-delimited raw records. Never normalize CR, BOM or missing delimiters.
    $line = [IO.MemoryStream]::new()
    $count = 0
    try {
        while (($byte = $stream.ReadByte()) -ne -1) {
            if ($byte -ne 10) {
                if ($byte -eq 13 -or $line.Length -ge 8192) { throw 'timeline record' }
                $line.WriteByte($byte)
                continue
            }
            $bytes = $line.ToArray()
            $record = ConvertFrom-Json -InputObject ($encoding.GetString($bytes)) -ErrorAction Stop
            $count++
            if ($record.seq -ne $count -or $record.prevEventSha256 -cne $previous) { throw 'timeline gap' }
            $previous = Get-StageARecordHash $bytes
            $line.SetLength(0)
        }
        if ($line.Length -or $count -ne $Chain.seq -or $previous -cne $Chain.head) { throw 'timeline digest' }
    } finally { $line.Dispose() }
}

function Write-StageATimelineEvent($Chain,$Step,$Event,$Observed,$Code,$TransitionFault) {
    $record = [ordered]@{
        seq=($Chain.seq + 1); utc=[DateTimeOffset]::UtcNow.ToString('o'); elapsedMs=$Chain.timer.ElapsedMilliseconds
        nonce=$Chain.nonce; stage='A'; step=$Step; host='worker1'; sid=$Chain.sid; session=1; privilege='Limited'
        inputPins=$Chain.pins; expected='verified'; observed=$Observed; nativeExitCode=$Code
        failureCategory=$Chain.firstFailure; transitionFault=$TransitionFault
        hold='HOLD'; recovery=($Step -cin 'cleanup','containment','launch','return-health')
        prevEventSha256=$Chain.head; event=$Event
    }
    if ($Chain.measurementDigest -and !$Chain.seq) { $record.measurementDigest = $Chain.measurementDigest }
    $bytes = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $record -Compress -Depth 4))
    $stream = $Chain.stream
    $stream.Position = $Chain.length
    $stream.Write($bytes,0,$bytes.Length)
    $stream.WriteByte(10)
    Sync-StageATimelineStream $stream
    $Chain.head = Get-StageARecordHash $bytes
    $Chain.seq++
    $Chain.length += $bytes.Length + 1
}

function Invoke-StageATransition($Chain,$Step,[scriptblock]$Effect,[scriptblock]$Readback,[scriptblock]$LaunchGate) {
    $ErrorActionPreference = 'Stop'
    if ($Step -isnot [string] -or $Step -cnotin 'check','cleanup','entry','pre-close','quiescence','probe','containment','launch','return-health') { throw 'timeline step' }
    if ($Step -cin 'launch','return-health' -and !$Chain.measurementDigest) { throw 'return required' }
    $recovery = $Step -cin 'cleanup','containment','launch','return-health'
    if ($Chain.measurementDigest -and !$recovery) { throw 'measurement required' }
    if ($Chain.broken -and $Chain.firstFailure) { throw $Chain.firstFailure }
    if ($Chain.closed -or $Chain.broken -or $Chain.busy) { throw 'timeline unavailable' }
    if ($Chain.firstFailure -and !$recovery) { throw $Chain.firstFailure }
    $gateDenied = $false
    $Chain.busy = $true
    try {
        Assert-StageATimelineBytes $Chain
        if ($Step -ceq 'launch') {
            $eligible = $false
            if ($null -ne $LaunchGate) {
                try { $eligible = & $LaunchGate *>&1 } catch { $eligible = $false }
            }
            if ($eligible -isnot [bool] -or !$eligible) {
                $gateDenied = $true
                throw 'launch-gate'
            }
        }
        Write-StageATimelineEvent $Chain $Step 'intent' 'pending' $null
        Assert-StageATimelineBytes $Chain
        $ProgressPreference = 'SilentlyContinue'
        $code = $null
        $fault = $null
        try {
            $result = & $Effect *>&1
            if ($result -isnot [int]) { throw 'effect' }
            $code = $result
            if ($Step -ceq 'probe' -and $code -ne 0) { $fault = 'probe-exit' }
        } catch { $fault = 'effect' }
        $verified = $false
        # Even a throwing effect can have changed state. Collect readback on every attempt.
        try {
            $result = & $Readback $code *>&1
            if ($result -isnot [bool] -or !$result) { throw 'readback' }
            $verified = $true
        } catch { if (!$fault) { $fault = 'readback' } }
        if ($fault -and !$Chain.firstFailure) { $Chain.firstFailure = $fault }
        Assert-StageATimelineBytes $Chain
        $observed = if ($verified) { 'verified' } else { 'readback-failed' }
        Write-StageATimelineEvent $Chain $Step 'readback' $observed $code $fault
    } catch {
        if ($gateDenied) {
            if (!$Chain.firstFailure) { $Chain.firstFailure = 'launch-gate' }
            throw $Chain.firstFailure
        }
        $Chain.broken = $true
        if (!$Chain.firstFailure) { $Chain.firstFailure = 'timeline' }
        throw $Chain.firstFailure
    } finally { $Chain.busy = $false }
    if ($Chain.firstFailure) { throw $Chain.firstFailure }
}

function Close-StageATimeline($Chain) {
    if ($Chain.busy -or $Chain.broken -or !$Chain.seq -or $Chain.seq % 2) { throw 'timeline incomplete' }
    try { Assert-StageATimelineBytes $Chain }
    catch { $Chain.broken = $true; throw 'timeline integrity' }
    $Chain.closed = $true
    $Chain.head
}

# The seal owner supplies the independently verified Phase 1 inventory digest.
function New-StageAReturnTimeline($Stream,$Measurement,$MeasurementDigest) {
    if (!$Measurement.closed -or $Measurement.measurementDigest -or $Measurement.returnStarted -or
        $MeasurementDigest -isnot [string] -or $MeasurementDigest -cnotmatch '\A[0-9a-fA-F]{64}\z' -or
        [object]::ReferenceEquals($Stream,$Measurement.stream)) { throw 'return binding' }
    $head = Close-StageATimeline $Measurement
    $chain = New-StageATimeline $Stream $Measurement.nonce $Measurement.sid
    $chain.origin = $head
    $chain.head = $head
    $chain.measurementDigest = $MeasurementDigest.ToLowerInvariant()
    $chain.firstFailure = $Measurement.firstFailure
    $Measurement.returnStarted = $true
    $chain
}
