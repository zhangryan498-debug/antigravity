$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Boundary.ps1"
. "$PSScriptRoot\..\package\Pins.ps1"
. "$PSScriptRoot\..\package\Timeline.ps1"
. "$PSScriptRoot\..\package\Seal.ps1"

function Assert-Seal($condition,$message) { if (!$condition) { throw $message } }
function Get-FixtureSnapshot($files) {
    $rows = foreach ($key in ($files.Keys | Sort-Object)) {
        "$key $($files[$key].ReadOnly) $([Convert]::ToBase64String($files[$key].Bytes))"
    }
    $rows -join "`n"
}

foreach ($targetPhase in 'A','A-return') {
    foreach ($case in 'clean','truncate','changed-sums','changed-digest','extra','missing-anchor','writable','partial-create','watcher-loss','binding') {
        if ($case -eq 'binding' -and $targetPhase -eq 'A') { continue }
        $receipt = $null
        Invoke-BoundaryCase {
            param($request,$root)
            $run = '20261212T000000Z-test'
            $files = @{}
            $status = @{pending=$true; incidents=@(); writerCreates=0; anchors=0}
            $plan = @{}
            $list = {param($dir) foreach ($key in $files.Keys) { if ([IO.Path]::GetDirectoryName($key) -ceq $dir) { [IO.Path]::GetFileName($key) } }}
            $read = {param($key) if (!$files.ContainsKey($key)) { throw 'missing fixture' }; $files[$key]}
            $create = {param($key,$bytes) $files.Add($key,@{Bytes=$bytes.Clone(); ReadOnly=$false})}
            $freeze = {param($key) $files[$key].ReadOnly=$true}
            $writer = @{List=$list;Read=$read;Freeze=$freeze;Create={
                param($key,$bytes)
                if ($case -eq 'partial-create' -and $key -ceq "$run\$targetPhase\$sum.sha256") { throw 'synthetic full disk' }
                & $create $key $bytes
                $status.writerCreates++
            }}
            $watcher = @{List=$list;Read=$read;Freeze=$freeze;Create={
                param($key,$bytes)
                if ($case -eq 'watcher-loss' -and $key -ceq "$run\$targetPhase-anchor.json") { throw 'synthetic watcher loss' }
                & $create $key $bytes
                $status.anchors++
            };Pending={param($id,$stage) Assert-Seal ($id -ceq $run) 'wrong pending run'; $status.incidents += $stage}}
            $sum = if ($targetPhase -ceq 'A') { 'SHA256SUMS' } else { 'return-SHA256SUMS' }
            $failure = ''
            foreach ($stage in 'A','A-return') {
                $stream = [IO.MemoryStream]::new()
                if ($stage -ceq 'A') {
                    $chain = New-StageATimeline $stream 'test' 'S-1-5-21-1-2-3-1000'
                    $measurement = $chain
                    $name = 'timeline.jsonl'
                    $payload = @('z.txt','B.txt')
                    $step = 'check'
                } else {
                    $digest = $seal.digest
                    if ($case -eq 'binding') { $digest = 'f' * 64 }
                    $chain = New-StageAReturnTimeline $stream $measurement $digest
                    $name = 'return-timeline.jsonl'
                    $payload = @('reopen-health.json','post-reopen-hold.json','result.json','summary.md')
                    $step = 'return-health'
                }
                Invoke-StageATransition $chain $step { [int]0 } { $true }
                $plan[$stage] = @{files=@($payload)+$name;head=(Close-StageATimeline $chain)}
                foreach ($leaf in $payload) { & $create "$run\$stage\$leaf" ([Text.Encoding]::UTF8.GetBytes($leaf)) }
                & $create "$run\$stage\$name" $stream.ToArray()
                try { $seal = Invoke-StageASeal $writer $watcher $run $stage $plan }
                catch { $failure = $_.Exception.Message }
                if ($stage -ceq $targetPhase) { break }
                Assert-Seal (!$failure) "measurement fixture failed $failure"
            }
            $dir = "$run\$targetPhase"
            if ($case -in 'partial-create','watcher-loss','binding') {
                $reason = @{ 'partial-create'='synthetic full disk'; 'watcher-loss'='synthetic watcher loss'; 'binding'='Seal return binding' }
                Assert-Seal ($failure -ceq $reason[$case]) "wrong write failure $failure"
                Assert-Seal ($files.ContainsKey("$dir\$name") -and !$files.ContainsKey("$run\$targetPhase-anchor.json")) 'lost payload or false anchor'
                if ($case -ne 'binding') { Assert-Seal ($files.ContainsKey("$dir\$sum")) 'lost partial control' }
            } else {
                Assert-Seal (!$failure) "initial seal failed $failure"
                $rows = [Text.Encoding]::UTF8.GetString($files["$dir\$sum"].Bytes).TrimEnd([char]10).Split([char]10)
                $order = [string[]]@($plan[$targetPhase].files)
                [array]::Sort($order,[StringComparer]::Ordinal)
                for ($i=0; $i -lt $order.Count; $i++) {
                    $raw = $files["$dir\$($order[$i])"].Bytes
                    $expected = "$($order[$i])`t$($raw.Length)`t$(Get-StageARecordHash $raw)"
                    if ($order[$i] -ceq $name) { $expected += "`t$($plan[$targetPhase].head)" }
                    Assert-Seal ($rows[$i] -ceq $expected) 'inventory row'
                }
                switch ($case) {
                    'truncate' { $file=$files["$dir\$name"]; $file.Bytes=[byte[]]$file.Bytes[0..($file.Bytes.Length-2)] }
                    'changed-sums' { $files["$dir\$sum"].Bytes[0]=0 }
                    'changed-digest' { $files["$dir\$sum.sha256"].Bytes[0]=0 }
                    'extra' { & $create "$dir\leftover.tmp" ([byte[]]@(1)) }
                    'missing-anchor' { $files.Remove("$run\$targetPhase-anchor.json") }
                    'writable' { $files["$dir\$name"].ReadOnly=$false }
                }
                $before = Get-FixtureSnapshot $files
                try { $null = Invoke-StageASeal $writer $watcher $run $targetPhase $plan -VerifyOnly }
                catch { $failure = $_.Exception.Message }
                Assert-Seal (($case -eq 'clean') -eq !$failure) "unexpected verification result $failure"
                Assert-Seal ((Get-FixtureSnapshot $files) -ceq $before) 'verification changed evidence'
            }
            $incidents = if ($case -eq 'clean') { 0 } else { 1 }
            Assert-Seal ($status.pending -and $status.incidents.Count -eq $incidents) 'pending state'
            if ($incidents) { Assert-Seal ($status.incidents[0] -ceq $targetPhase) 'wrong incident phase' }
            Assert-Seal (!$files.ContainsKey("$run\A-return\RESULT_COMPLETE.json")) 'false publication'
        } ([ref]$receipt)
        Assert-BoundaryObservation $receipt
        Write-Output "$targetPhase $case PASS outsideWrites=0 privilegedCalls=0"
    }
}
