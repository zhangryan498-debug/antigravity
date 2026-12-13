$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\..\package\Timeline.ps1"
. "$PSScriptRoot\..\package\Seal.ps1"

function Assert-Seal($condition,$message) { if (!$condition) { throw $message } }
function Assert-Fault($action,$expected) {
    $observed = ''
    try { $null = & $action } catch { $observed = $_.Exception.Message }
    Assert-Seal ($observed -ceq $expected) "expected [$expected], got [$observed]"
}

function Get-Snapshot($prefix) {
    $(foreach ($key in ($files.Keys | Sort-Object)) {
        if ($key.StartsWith($prefix,[StringComparison]::Ordinal)) {
            "$key $($files[$key].ReadOnly) $([Convert]::ToBase64String($files[$key].Bytes))"
        }
    }) -join "`n"
}

function Set-Payload($path,$bytes) { $files[$path] = @{Bytes=$bytes; ReadOnly=$false} }

# Rehash the second record and supply its head even when testing malformed
# first records, so a stale closed head cannot explain a rejection.
function Set-Timeline($phase,$variant) {
    $first = [ordered]@{seq=1;event='intent';nonce='test';stage='A';prevEventSha256=('0'*64)}
    if ($phase -ceq 'A-return') {
        $first.prevEventSha256 = $measurement.head
        $first.measurementDigest = $measurement.digest
    }
    if ($variant -match '^(empty|singleton)-(.+)$') {
        $field = $Matches[2]
        if ($Matches[1] -eq 'empty') { $first[$field] = @() }
        else { $first[$field] = @($first[$field]) }
    }
    switch ($variant) {
        'wrong-prev' { $first.prevEventSha256 = 'f'*64 }
        'binding' { $first.measurementDigest = 'f'*64 }
        'float' { $first.seq = 1.5 }
        'ordinal' { $first.event = 'in' + [char]0 + 'tent' }
    }
    $line = ConvertTo-Json $first -Compress
    switch ($variant) {
        'wrapped' { $line = "[$line]" }
        'empty-record' { $line = '[]' }
        'cr' { $line += "`r" }
        'bom' { $line = [char]0xfeff + $line }
    }
    if ($variant -in '8192','8193') {
        $first.pad = [string]([char]0x754c) * 2500
        $line = ConvertTo-Json $first -Compress
        $line += ' ' * ([int]$variant - $utf8.GetByteCount($line))
        Assert-Seal ($utf8.GetByteCount($line) -eq [int]$variant) 'byte boundary fixture'
    }
    $second = ConvertTo-Json ([ordered]@{seq=2;event='readback';nonce='test';stage='A'
        prevEventSha256=(Get-StageARecordHash $utf8.GetBytes($line))}) -Compress
    $plan[$phase].head = Get-StageARecordHash $utf8.GetBytes($second)
    $path = "$run\$phase\$($plan[$phase].files[-1])"
    $files[$path].Bytes = $utf8.GetBytes("$line`n$second`n")
}

function Test-Case($phase,$case,$mode,$errorText) {
    $files = @{}
    $incidents = [Collections.Generic.List[string]]::new()
    $read = {param($key) if (!$files.ContainsKey($key)) { throw 'missing fixture' }; $files[$key]}
    $list = {param($dir) foreach ($key in $files.Keys) {
        if ([IO.Path]::GetDirectoryName($key) -ceq $dir) { [IO.Path]::GetFileName($key) }
    }}
    $freeze = {param($key) $files[$key].ReadOnly = $true}
    $create = {param($key,$bytes) $files.Add($key,@{Bytes=$bytes.Clone();ReadOnly=$false})}
    $writer = @{Read=$read;List=$list;Freeze=$freeze;Create={param($key,$bytes)
        if ($case -eq 'partial-create' -and $key -ceq "$targetDirectory\$targetSum.sha256") { throw 'full disk' }
        & $create $key $bytes
    }}
    $watcher = @{Read=$read;List=$list;Freeze=$freeze;Create={param($key,$bytes)
        if ($key -ceq $fixtureAnchor) {
            if ($case -in 'watcher-loss','double-fault') { throw 'watcher loss' }
            if ($case -eq 'mutable-anchor') { $bytes[0] = 0 }
        }
        & $create $key $bytes
    };Pending={param($id,$stage)
        Assert-Seal ($id -ceq $run) 'incident run'
        $incidents.Add($stage)
        if ($case -eq 'double-fault') { throw 'pending loss' }
    }}
    $dir = "$run\$phase"
    $fixtureAnchor = "$run\$phase-anchor.json"
    $sum = if ($phase -ceq 'A') { 'SHA256SUMS' } else { 'return-SHA256SUMS' }
    $targetDirectory = $dir
    $targetSum = $sum
    $plan = @{
        A=@{files=@('a.txt','Z.txt','timeline.jsonl')}
        'A-return'=@{files=@('reopen-health.json','post-reopen-hold.json','result.json','summary.md','return-timeline.jsonl')}
    }
    foreach ($stage in 'A','A-return') {
        foreach ($leaf in $plan[$stage].files) { Set-Payload "$run\$stage\$leaf" $utf8.GetBytes($leaf) }
        Set-Timeline $stage clean
        if ($stage -ceq $phase) { break }
        $measurement = Invoke-StageASeal $writer $watcher $run A $plan
    }
    $timeline = "$dir\$($plan[$phase].files[-1])"
    $payload = "$dir\$($plan[$phase].files[0])"
    if ($mode -eq 'verify') { $null = Invoke-StageASeal $writer $watcher $run $phase $plan }
    switch ($case) {
        'truncate' { $raw=$files[$timeline].Bytes; $files[$timeline].Bytes=[byte[]]$raw[0..($raw.Length-2)] }
        'changed-sums' { $files["$dir\$sum"].Bytes[0]=0 }
        'changed-digest' { $files["$dir\$sum.sha256"].Bytes[0]=0 }
        'extra' { Set-Payload "$dir\extra" ([byte[]]@(1)) }
        'missing-anchor' { $files.Remove($fixtureAnchor) }
        'writable' { $files[$timeline].ReadOnly=$false }
        'writable-control' { $files["$dir\$sum.sha256"].ReadOnly=$false }
        'writable-anchor' { $files[$fixtureAnchor].ReadOnly=$false }
        'nonbool-anchor' { $files[$fixtureAnchor].ReadOnly=1 }
        'bad-anchor' { $files[$fixtureAnchor].Bytes[0]=0 }
        'payload' { $files[$payload].Bytes[0]=0 }
        'bad-phase1' { $files["$run\A-anchor.json"].Bytes[0]=0 }
        'marker-plan' { $plan[$phase].files += 'RESULT_COMPLETE.json' }
        'missing-required' { $plan[$phase].files = @($plan[$phase].files -ne 'summary.md') }
        'same-writer' { $writer=$watcher }
        default { Set-Timeline $phase $case }
    }
    $before = Get-Snapshot ''
    $phase1 = Get-Snapshot "$run\A\"
    $phase1Anchor = Get-Snapshot "$run\A-anchor.json"
    $result = $null
    $fault = ''
    try {
        if ($mode -eq 'verify') { $result = Invoke-StageASeal $null $watcher $run $phase $plan -VerifyOnly }
        else { $result = Invoke-StageASeal $writer $watcher $run $phase $plan }
    } catch { $fault = $_.Exception.Message }
    Assert-Seal ($fault -ceq $errorText) "$phase $case $mode expected [$errorText], got [$fault]"
    if ($errorText) {
        Assert-Seal ($null -eq $result) 'false success'
        if ($case -eq 'same-writer') { Assert-Seal (!$incidents.Count) 'invalid call touched watcher' }
        else {
            $expectedPhase = if ($case -eq 'bad-phase1') { 'A' } else { $phase }
            Assert-Seal ($incidents.Count -eq 1 -and $incidents[0] -ceq $expectedPhase) 'pending incident'
        }
    } else {
        Assert-Seal ($result.head -ceq $plan[$phase].head -and !$incidents.Count) 'clean seal'
        $order = if ($phase -ceq 'A') { 'Z.txt','a.txt','timeline.jsonl' }
        else { 'post-reopen-hold.json','reopen-health.json','result.json','return-timeline.jsonl','summary.md' }
        $rows=$utf8.GetString($files["$dir\$sum"].Bytes)
        $expectedRows = foreach ($leaf in $order) {
            $raw = $files["$dir\$leaf"].Bytes
            $row = "$leaf`t$($raw.Length)`t$(Get-StageARecordHash $raw)"
            if ($leaf -ceq $plan[$phase].files[-1]) { $row += "`t$($result.head)" }
            $row
        }
        Assert-Seal ($rows -ceq (($expectedRows -join "`n")+"`n")) 'ordinal inventory'
    }
    if ($phase -ceq 'A-return') {
        Assert-Seal ((Get-Snapshot "$run\A\") -ceq $phase1 -and (Get-Snapshot "$run\A-anchor.json") -ceq $phase1Anchor) 'changed Phase 1'
    }
    if ($mode -eq 'verify' -or $case -eq 'bad-phase1') { Assert-Seal ((Get-Snapshot '') -ceq $before) 'changed evidence' }
    if ($case -in 'partial-create','watcher-loss','double-fault','mutable-anchor') {
        Assert-Seal ($files.ContainsKey($payload) -and $files.ContainsKey("$dir\$sum")) 'lost partial evidence'
        if ($case -eq 'mutable-anchor') { Assert-Seal ($files[$fixtureAnchor].Bytes[0] -eq 0) 'lost damaged anchor' }
        else { Assert-Seal (!$files.ContainsKey($fixtureAnchor)) 'false anchor' }
    }
    Assert-Seal (!$files.ContainsKey("$run\A-return\RESULT_COMPLETE.json")) 'false marker'
    "$phase $case $mode PASS"
}

$run = '20261212T000000Z-test'
$utf8 = [Text.UTF8Encoding]::new($false,$true)
foreach ($phase in 'A','A-return') {
    $malformed = @{wrapped='Seal timeline chain'; 'empty-record'='Seal timeline chain'; ordinal='Seal timeline chain'
        float='Seal sequence';cr='Seal timeline encoding';bom='Seal timeline encoding';'8193'='Seal timeline encoding'}
    $fields = @('event','nonce','stage','prevEventSha256')
    if ($phase -ceq 'A-return') {
        $fields += 'measurementDigest'
        $malformed.binding='Seal return binding'
        $malformed['wrong-prev']='Seal timeline chain'
    }
    foreach ($field in $fields) {
        foreach ($shape in 'empty','singleton') {
            $malformed["$shape-$field"] = if ($field -eq 'measurementDigest') { 'Seal return binding' } else { 'Seal timeline chain' }
        }
    }
    foreach ($mode in 'seal','verify') {
        Test-Case $phase clean $mode ''
        foreach ($key in $malformed.Keys) { Test-Case $phase $key $mode $malformed[$key] }
    }
    Test-Case $phase 8192 seal ''
    $writeFaults = @{'partial-create'='full disk';'watcher-loss'='watcher loss';'double-fault'='watcher loss'
        'same-writer'='Seal independent watcher';'mutable-anchor'='Seal anchor readback';'marker-plan'='Seal filename'}
    foreach ($key in $writeFaults.Keys) { Test-Case $phase $key seal $writeFaults[$key] }
    $damage = @{truncate='Seal timeline incomplete';'changed-sums'='Seal control readback';'changed-digest'='Seal control readback'
        extra='Seal inventory entries';'missing-anchor'='missing fixture';writable='Seal payload readback'
        'writable-control'='Seal control readback';'writable-anchor'='Seal anchor readback';'nonbool-anchor'='Seal anchor readback'
        'bad-anchor'='Seal anchor readback';payload='Seal control readback'}
    foreach ($key in $damage.Keys) { Test-Case $phase $key verify $damage[$key] }
}
Test-Case A-return bad-phase1 seal 'Seal anchor readback'
Test-Case A-return missing-required seal 'Missing return record'

Assert-Fault { Get-StageASealInventory $null @() A @() $null } 'Seal run'
Assert-Fault { Get-StageASealInventory $null $run @('A') @() $null } 'Seal phase'
Assert-Fault { Invoke-StageASeal $null $null $run @('A') @{} } 'Invalid seal target'
Assert-Fault { Invoke-StageASeal $null $null $run 'a' @{} } 'Invalid seal target'
'4 target guards PASS'
foreach ($bad in @($null,[pscustomobject]@{head='a'*64;digest='a'*64},@{head=@('a'*64);digest='a'*64},
    @{head='a'*64;digest=@('a'*64)},@{head='A'*64;digest='a'*64},@{head='a'*64;digest='a'*63})) {
    Assert-Fault { Get-StageASealInventory $null $run A-return @() $bad } 'Seal return binding'
}
'6 measurement guards PASS'
