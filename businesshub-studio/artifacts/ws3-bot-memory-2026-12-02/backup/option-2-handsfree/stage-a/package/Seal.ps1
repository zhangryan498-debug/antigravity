# Stage A synthetic storage contract. List returns relative names, Read returns
# raw Bytes and a Boolean ReadOnly observation. Create must be exclusive.
# The watcher owns its own List/Read, exclusive external anchor and Pending.
function Get-StageASealInventory($Store,$Run,$Phase,[string[]]$Expected,$Measurement,[switch]$Sealed) {
    $ErrorActionPreference = 'Stop'
    if ($Run -isnot [string] -or $Run -cnotmatch '\A[0-9]{8}T[0-9]{6}Z-([A-Za-z0-9_-]{1,128})\z') { throw 'Seal run' }
    $nonce = $Matches[1]
    if ($Phase -isnot [string]) { throw 'Seal phase' }
    switch -CaseSensitive ($Phase) {
        'A' { $prefix = ''; $previous = '0' * 64 }
        'A-return' {
            if ($Measurement -isnot [hashtable] -or $Measurement.head -isnot [string] -or
                $Measurement.head -cnotmatch '\A[0-9a-f]{64}\z' -or $Measurement.digest -isnot [string] -or
                $Measurement.digest -cnotmatch '\A[0-9a-f]{64}\z') { throw 'Seal return binding' }
            $prefix = 'return-'; $previous = $Measurement.head
        }
        default { throw 'Seal phase' }
    }
    $dir = "$Run\$Phase"
    $timeline = $prefix + 'timeline.jsonl'
    $sums = $prefix + 'SHA256SUMS'
    $names = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($name in $Expected) {
        if ($name -cnotmatch '\A[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\z' -or
            $name -in $sums,"$sums.sha256",'RESULT_COMPLETE.json' -or !$names.Add($name)) { throw 'Seal filename' }
    }
    if ($timeline -cnotin $Expected) { throw 'Missing timeline' }
    if ($prefix) {
        foreach ($required in 'reopen-health.json','post-reopen-hold.json','result.json','summary.md') {
            if ($required -cnotin $Expected) { throw 'Missing return record' }
        }
    }
    $entries = @($Expected)
    if ($Sealed) { $entries += $sums,"$sums.sha256" }
    $actual = @(& $Store.List $dir)
    if ($actual.Count -ne $entries.Count) { throw 'Seal inventory entries' }
    foreach ($entry in $entries) {
        if ([array]::IndexOf($actual,$entry) -lt 0) { throw 'Seal inventory entries' }
    }
    $utf8 = [Text.UTF8Encoding]::new($false,$true)
    $lines = [Text.StringBuilder]::new()
    $sorted = [string[]]$Expected.Clone()
    [array]::Sort($sorted,[StringComparer]::Ordinal)
    foreach ($name in $sorted) {
        $file = & $Store.Read "$dir\$name"
        if ($file.Bytes -isnot [byte[]] -or ($Sealed -and ($file.ReadOnly -isnot [bool] -or !$file.ReadOnly))) {
            throw 'Seal payload readback'
        }
        $digest = Get-StageARecordHash $file.Bytes
        $row = "$name`t$($file.Bytes.LongLength)`t$digest"
        if ($name -ceq $timeline) {
            if ($file.Bytes.Length -ge 3 -and $file.Bytes[0] -eq 239 -and
                $file.Bytes[1] -eq 187 -and $file.Bytes[2] -eq 191) { throw 'Seal timeline encoding' }
            $records = $utf8.GetString($file.Bytes).Split([char]10)
            if ($records.Count -lt 3 -or $records.Count % 2 -ne 1 -or $records[-1].Length) { throw 'Seal timeline incomplete' }
            for ($i=0; $i -lt $records.Count-1; $i++) {
                $line = $records[$i]
                $lineBytes = $utf8.GetBytes($line)
                if ($line.Contains("`r") -or $lineBytes.Length -gt 8192) { throw 'Seal timeline encoding' }
                # Windows PowerShell can unwrap singleton arrays during JSON conversion.
                if (!$line.TrimStart().StartsWith('{',[StringComparison]::Ordinal)) { throw 'Seal timeline chain' }
                $event = ConvertFrom-Json -InputObject $line
                $kind = if ($i % 2) { 'readback' } else { 'intent' }
                if ($event -isnot [PSCustomObject]) { throw 'Seal timeline chain' }
                if ($event.seq -isnot [int] -and $event.seq -isnot [long]) { throw 'Seal sequence' }
                if ($event.seq -ne $i+1) { throw 'Seal timeline chain' }
                $fields = @{event=$kind; nonce=$nonce; stage='A'; prevEventSha256=$previous}
                foreach ($key in $fields.Keys) {
                    if ($event.$key -isnot [string] -or
                        ![string]::Equals($event.$key,$fields[$key],[StringComparison]::Ordinal)) { throw 'Seal timeline chain' }
                }
                if ($prefix -and !$i -and ($event.measurementDigest -isnot [string] -or
                    ![string]::Equals($event.measurementDigest,$Measurement.digest,[StringComparison]::Ordinal))) { throw 'Seal return binding' }
                $previous = Get-StageARecordHash $lineBytes
            }
            $row += "`t$previous"
        }
        $null = $lines.Append($row).Append([char]10)
    }
    $bytes = $utf8.GetBytes($lines.ToString())
    $sumHash = Get-StageARecordHash $bytes
    $controls = [ordered]@{}
    $controls[$sums] = $bytes
    $controls["$sums.sha256"] = $utf8.GetBytes("$sumHash`n")
    if ($Sealed) {
        foreach ($key in $controls.Keys) {
            $file = & $Store.Read "$dir\$key"
            if ($file.ReadOnly -isnot [bool] -or !$file.ReadOnly -or $file.Bytes -isnot [byte[]] -or
                [Convert]::ToBase64String($file.Bytes) -cne [Convert]::ToBase64String($controls[$key])) { throw 'Seal control readback' }
        }
    }
    @{ head=$previous; digest=$sumHash; controls=$controls }
}

function Get-StageAAnchorBytes($Run,$Phase,$Inventory) {
    $json = ConvertTo-Json ([ordered]@{run=$Run;phase=$Phase;privilege='Limited';digest=$Inventory.digest;head=$Inventory.head}) -Compress
    return ,([Text.Encoding]::UTF8.GetBytes("$json`n"))
}

# Expected file lists and closed chain heads come from the admitted run.
# VerifyOnly performs fresh reads and never creates or repairs evidence.
function Invoke-StageASeal($Writer,$Watcher,$Run,$Phase,$Plan,[switch]$VerifyOnly) {
    $ErrorActionPreference = 'Stop'
    if ($Run -isnot [string] -or $Run -cnotmatch '\A[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9_-]{1,128}\z' -or
        $Phase -isnot [string] -or $Phase -cnotin 'A','A-return') { throw 'Invalid seal target' }
    if (!$VerifyOnly -and [object]::ReferenceEquals($Writer,$Watcher)) { throw 'Seal independent watcher' }
    $measurement = $null
    $current = 'A'
    try {
        foreach ($current in @('A','A-return')) {
            $dir = "$Run\$current"
            $expected = $Plan[$current].files
            $head = $Plan[$current].head
            if (!$VerifyOnly -and $current -ceq $Phase) {
                $inventory = Get-StageASealInventory $Writer $Run $current $expected $measurement
                if ($inventory.head -cne $head) { throw 'Seal closed head' }
                foreach ($key in $inventory.controls.Keys) { & $Writer.Create "$dir\$key" ($inventory.controls[$key].Clone()) }
                foreach ($key in @($expected) + @($inventory.controls.Keys)) { & $Writer.Freeze "$dir\$key" }
            }
            $verified = Get-StageASealInventory $Watcher $Run $current $expected $measurement -Sealed
            if (!$VerifyOnly -and $current -ceq $Phase -and $verified.digest -cne $inventory.digest) {
                throw 'Seal changed during readback'
            }
            if ($verified.head -cne $head) { throw 'Seal closed head' }
            $anchor = "$Run\$current-anchor.json"
            $bytes = Get-StageAAnchorBytes $Run $current $verified
            $expectedAnchor = [Convert]::ToBase64String($bytes)
            if (!$VerifyOnly -and $current -ceq $Phase) {
                & $Watcher.Create $anchor ($bytes.Clone())
                & $Watcher.Freeze $anchor
            }
            $receipt = & $Watcher.Read $anchor
            if ($receipt.Bytes -isnot [byte[]] -or $receipt.ReadOnly -isnot [bool] -or !$receipt.ReadOnly -or
                [Convert]::ToBase64String($receipt.Bytes) -cne $expectedAnchor) { throw 'Seal anchor readback' }
            if ($current -ceq $Phase) { return @{head=$verified.head;digest=$verified.digest} }
            $measurement = $verified
        }
    } catch {
        $first = $_
        try { $null = & $Watcher.Pending $Run $current } catch { }
        throw $first
    }
}
