# Baseline on production 2ac2064cfd26109d6d8529b4a0f62b835caa674f:
# Original 26 checks passed. The 18 mutator false/missing/ambiguous cases
# failed: every callback result was accepted instead of rejecting publication.
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\..\package\Publish.ps1"

function Assert-Publish($ok,$message) { if (!$ok) { throw $message } }
function Invoke-StageASeal($Writer,$Watcher,$Run,$Phase,$Plan,[switch]$VerifyOnly) {
    Assert-Publish ($null -eq $Writer -and [object]::ReferenceEquals($Watcher,$expectedWatcher) -and $Run -ceq $expectedRun -and [object]::ReferenceEquals($Plan,$expectedPlan)) 'seal arguments'
    $events.Add("seal:$Phase")
    Assert-Publish $VerifyOnly 'seal must be verify-only'
    if ($case -ceq "seal:$Phase") { throw 'seal fault' }
    if ($case -ceq 'drift' -and $Phase -ceq 'A' -and @($events | Where-Object { $_ -ceq 'seal:A' }).Count -eq 2) { return @{digest=('c'*64)} }
    if ($case -ceq 'mutable-seal') {
        if ($Phase -ceq 'A-return') { $sharedSeal.digest=('c'*64); return @{digest=('b'*64)} }
        return $sharedSeal
    }
    if ($case -clike 'digest:*' -and $Phase -ceq 'A') {
        $bad=switch ($case.Substring(7)) { 'upper' {'A'*64} 'short' {'a'*63} 'long' {'a'*65} 'nonhex' {'g'*64} 'lf' {('a'*64)+"`n"} 'null' {$null} 'integer' {42} }
        return @{digest=$bad}
    }
    if ($Phase -ceq 'A') { return @{digest=('a'*64)} }
    return @{digest=('b'*64)}
}

function Result-Mutator($operation) {
    if ($case -ceq "$operation-false") { return $false }
    if ($case -ceq "$operation-missing") { return }
    if ($case -ceq "$operation-ambiguous") { return $true,$true }
    return $true
}

function Test-Publish($case) {
    $run='20261212T120000Z-synthetic'
    $dir="$run\A-return"
    $temp="$dir\RESULT_COMPLETE.$run.tmp"
    $final="$dir\RESULT_COMPLETE.json"
    $plan=@{A=@{files=@('measurement.json')};'A-return'=@{files=@('result.json','summary.md')}}
    $files=@{}
    $events=[Collections.Generic.List[string]]::new()
    $sharedSeal=@{digest=('a'*64)}
    switch ($case) { 'invalid-run' {$run='../invalid'} 'run-int' {$run=42} 'run-empty' {$run=''} 'run-slash' {$run='20261212T120000Z-a/b'} 'run-space' {$run='20261212T120000Z-bad space'} }
    if ($case -ceq 'reserved-sums') { $plan['A-return'].files=@('result.json','RETURN-SHA256SUMS') }
    if ($case -ceq 'expected-non-string') { $plan['A-return'].files=@('result.json',42) }
    if ($case -ceq 'reserved-final') { $plan['A-return'].files=@('result.json','result_complete.JSON') }
    if ($case -ceq 'reserved-temp') { $plan['A-return'].files=@('result.json','result_complete.X.TMP') }
    if ($case -ceq 'case-collision') { $plan['A-return'].files=@('result.json','RESULT.JSON') }
    foreach ($leaf in @($plan['A-return'].files)+@('return-SHA256SUMS','return-SHA256SUMS.sha256')) {
        $files["$dir\$leaf"]=@{Name=$leaf;Bytes=[Text.Encoding]::UTF8.GetBytes($leaf);ReadOnly=$true}
    }
    if ($case -ceq 'missing-entry') { $null=$files.Remove("$dir\summary.md") }
    $original=@{}
    foreach ($key in @($files.Keys)) { $original[$key]=[Convert]::ToBase64String($files[$key].Bytes) }
    if ($case -ceq 'other-temp') { $files["$dir\RESULT_COMPLETE.other.tmp"]=@{} }
    if ($case -ceq 'leftover-temp') { $files[$temp]=@{Name="RESULT_COMPLETE.$run.tmp";Bytes=[byte[]]@(7);ReadOnly=$true} }
    if ($case -ceq 'leftover-final') { $files[$final]=@{Name='RESULT_COMPLETE.json';Bytes=[byte[]]@(8);ReadOnly=$true} }
    $watcher=@{List={param($path)
        Assert-Publish ($path -ceq $dir) 'list path'
        $events.Add('list')
        if ($case -ceq 'duplicate-list') { 'result.json' }
        if ($case -ceq 'concurrent-final' -and $files.ContainsKey($temp)) {
            $files[$final]=@{Name='RESULT_COMPLETE.json';Bytes=[byte[]]@(9);ReadOnly=$true}
        }
        if ($case -ceq 'list') { throw 'list fault' }
        foreach ($key in @($files.Keys)) {
            if ($key.StartsWith("$path\",[StringComparison]::Ordinal)) {
                $leaf=$key.Substring($path.Length+1)
                if ($case -ceq 'case-list' -and $leaf -ceq 'RESULT_COMPLETE.json') { $leaf.ToLowerInvariant() }
                elseif (!$leaf.Contains('\')) { $leaf }
            }
        }
    }}
    $expectedText=('{"run":"{0}","stage":"A","measurementDigest":"{1}","returnDigest":"{2}"}'.Replace('{0}',[string]$run).Replace('{1}',('a'*64)).Replace('{2}',('b'*64))) + [char]10
    $expectedBytes=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($expectedText))
    $io=@{
        CreateExclusive={param($path) Assert-Publish ($path -ceq $temp) 'CreateExclusive path'; $events.Add('create'); if ($case -ceq 'create') { throw 'create fault' }; if ($files.ContainsKey($path)) { throw 'exists' }; $files[$path]=@{Name="RESULT_COMPLETE.$run.tmp";Bytes=[byte[]]@();ReadOnly=$false}; Result-Mutator create }
        Write={param($path,$bytes) Assert-Publish ($path -ceq $temp) 'Write path'
            Assert-Publish ($bytes -is [byte[]] -and [Convert]::ToBase64String($bytes) -ceq $expectedBytes) 'Write bytes'
            $events.Add('write'); if ($case -cin 'write','disk-full','write-close') { throw 'write fault' }; $files[$path].Bytes=[byte[]]$bytes.Clone(); Result-Mutator write }
        Flush={param($path) Assert-Publish ($path -ceq $temp) 'Flush path'; $events.Add('flush'); if ($case -cin 'flush','flush-close') { throw 'flush fault' }; Result-Mutator flush }
        Close={param($path) Assert-Publish ($path -ceq $temp) 'Close path'; $events.Add('close'); if ($case -cin 'close','write-close','flush-close') { throw 'close fault' }; Result-Mutator close }
        Freeze={param($path) Assert-Publish ($path -ceq $temp) 'Freeze path'; $events.Add('freeze'); if ($case -ceq 'freeze') { throw 'freeze fault' }; $files[$path].ReadOnly=$true; Result-Mutator freeze }
        Read={param($path)
            Assert-Publish ($path -ceq $temp -or $path -ceq $final) 'read path'
            $kind=if ($path -ceq $temp) {'staged'} else {'final'}
            $events.Add("read:$kind")
            if ($case -ceq "read:$kind") { throw 'read fault' }
            if (!$files.ContainsKey($path)) { throw 'missing' }
            $f=$files[$path]
            $copy=@{Name=$f.Name;Bytes=[byte[]]$f.Bytes.Clone();ReadOnly=$f.ReadOnly}
            if ($case -ceq "corrupt:$kind") { $copy.Bytes=[Text.Encoding]::UTF8.GetBytes('{}') }
            if ($case -clike "edit:$kind`:*") {
                $text=[Text.Encoding]::UTF8.GetString($copy.Bytes)
                switch ($case.Substring(("edit:$kind`:").Length)) {
                    'run' { $text=$text.Replace($run,'20261212T120000Z-other') }
                    'stage' { $text=$text.Replace('"stage":"A"','"stage":"B"') }
                    'measurement' { $text=$text.Replace(('a'*64),('c'*64)) }
                    'return' { $text=$text.Replace(('b'*64),('c'*64)) }
                    'extra' { $text=$text.Replace('}',',"verdict":"PASS"}') }
                    'bom' { $text=[char]0xFEFF+$text }
                    'crlf' { $text=$text.Replace("`n","`r`n") }
                    'no-lf' { $text=$text.TrimEnd([char]10) }
                }
                $copy.Bytes=[Text.Encoding]::UTF8.GetBytes($text)
            }
            if ($case -ceq 'case-read' -and $kind -ceq 'final') { $copy.Name='result_complete.json' }
            if ($case -ceq "name:$kind") { $copy.Name='wrong.json' }
            if ($case -ceq "attribute-type:$kind") { $copy.ReadOnly='true' }
            if ($case -ceq "writable:$kind") { $copy.ReadOnly=$false }
            $copy
        }
        RenameNoReplace={param($from,$to)
            Assert-Publish ($from -ceq $temp -and $to -ceq $final) 'rename paths'
            $events.Add('rename')
            if ($case -ceq 'rename') { throw 'rename fault' }
            if ($case -ceq 'race') { $files[$to]=@{Name='RESULT_COMPLETE.json';Bytes=[byte[]]@(9);ReadOnly=$true} }
            if ($files.ContainsKey($to)) { throw 'exists' }
            $files[$to]=$files[$from]; $files[$to].Name='RESULT_COMPLETE.json'; if ($case -cne 'temp-after-rename') { $null = $files.Remove($from) }
            if ($case -ceq 'extra-after-rename') { $files["$dir\other.tmp"]=@{} }; Result-Mutator rename
        }
    }
    $expectedWatcher=$watcher; $expectedRun=$run; $expectedPlan=$plan
    $threw=$false; $marker=$null; $errorMessage=$null
    try { $marker=Invoke-StageAPublish $watcher $run $plan $io } catch { $threw=$true; $errorMessage=$_.Exception.Message }
    if ($case -cin 'write-close','flush-close') {
        $expected=if ($case -ceq 'write-close') { 'write fault' } else { 'flush fault' }
        Assert-Publish ($errorMessage -ceq $expected) "primary error lost: $case ($errorMessage)"
        Assert-Publish ($events.Contains('close') -and !$events.Contains('freeze') -and !$events.Contains('rename')) "close or rename: $case"
    }
    if ($case -cin 'run-int','run-empty','run-slash','run-space','reserved-sums') { Assert-Publish (!$events.Contains('create')) "created: $case"; if ($case -cne 'reserved-sums') { Assert-Publish ($events.Count -eq 0) "invalid run reached seal: $case" } }
    if ($case -cin 'invalid-run','drift','mutable-seal','expected-non-string','reserved-final','reserved-temp','case-collision') {
        Assert-Publish (!$events.Contains('create')) "created despite rejection: $case"
        if ($case -ceq 'invalid-run') { Assert-Publish ($events.Count -eq 0) 'invalid run reached seal' }
        if ($case -ceq 'expected-non-string') { Assert-Publish ($errorMessage -ceq 'Invalid publication entry') 'non-string entry accepted or wrong failure' }
        if ($case -cin 'reserved-final','reserved-temp') { Assert-Publish ($errorMessage -ceq 'Reserved publication entry') "wrong reserved-entry failure: $case" }
        if ($case -ceq 'case-collision') { Assert-Publish ($errorMessage -ceq 'Duplicate publication entry') 'wrong collision failure' }
        if ($case -cin 'drift','mutable-seal') { Assert-Publish ($errorMessage -ceq 'Publication seal digest mismatch') "wrong drift error: $case ($errorMessage)" }
    }
    if ($case -ceq 'ok') {
        Assert-Publish (!$threw) 'success threw'
        Assert-Publish ($null -ne $marker) 'missing marker object'
        Assert-Publish ($marker.Count -eq 4 -and $marker.run -ceq $run -and $marker.stage -ceq 'A') 'unexpected publication result'
        $doc=[Text.Encoding]::UTF8.GetString($files[$final].Bytes) | ConvertFrom-Json
        foreach ($pair in @(@('run',$run),@('stage','A'),@('measurementDigest',('a'*64)),@('returnDigest',('b'*64)))) {
            Assert-Publish ([string]::Equals($doc.($pair[0]),$pair[1],[StringComparison]::Ordinal)) "marker field $($pair[0])"
        }
        Assert-Publish ($marker.measurementDigest -ceq ('a'*64) -and $marker.returnDigest -ceq ('b'*64)) 'returned digests'
        Assert-Publish (($events -join ',') -ceq 'seal:A,seal:A-return,seal:A,list,create,write,flush,close,freeze,read:staged,list,rename,list,read:final') 'exact event sequence'
        Assert-Publish $files[$final].ReadOnly 'final writable'
        Assert-Publish (!$files.ContainsKey($temp)) 'temp remains after success'
    } else { Assert-Publish $threw "expected failure: $case" }
    if ($case -clike 'digest:*') { Assert-Publish ($errorMessage -ceq 'Invalid publication digest' -and !$events.Contains('create')) "invalid digest: $case ($errorMessage)" }
    if ($case -clike 'edit:staged:*') { Assert-Publish (!$events.Contains('rename')) "staged edit renamed: $case" }
    if ($case -cin 'seal:A','seal:A-return','list','leftover-temp','leftover-final') {
        Assert-Publish (!$events.Contains('create')) "staged after rejected precondition: $case"
    }
    if ($case -cin 'write','disk-full','flush') {
        Assert-Publish ($events.Contains('close') -and !$events.Contains('rename')) "open or renamed after fault: $case"
    }
    if ($case -cin 'close','freeze','read:staged','corrupt:staged','writable:staged','name:staged','attribute-type:staged') {
        Assert-Publish (!$events.Contains('rename')) "renamed invalid stage: $case"
    }
    if ($case -match '^(create|write|flush|close|freeze)-(false|missing|ambiguous)$') {
        Assert-Publish (!$events.Contains('rename')) "rename after failed prerequisite: $case"
        if ($case -match '^(write|flush)-') { Assert-Publish ($events.Contains('close')) "close omitted: $case" }
    }
    if ($case -match '^(create|write|flush|close|freeze|rename)-(false|missing|ambiguous)$') {
        Assert-Publish ($null -eq $marker) "false success marker: $case"
    }
    if ($case -cin 'duplicate-list','missing-entry','other-temp') {
        Assert-Publish (!$events.Contains('create')) "created after directory fault: $case"
    }
    if ($case -ceq 'concurrent-final') {
        Assert-Publish ($events.Contains('read:staged') -and !$events.Contains('rename') -and $files[$final].Bytes[0] -eq 9) 'concurrent final replaced'
    }
    if ($case -cin 'case-list','case-read') {
        Assert-Publish ($events.Contains('rename') -and $null -eq $marker) "accepted case variant: $case"
    }
    if ($case -ceq 'disk-full') {
        Assert-Publish ($files.ContainsKey($temp)) 'missing failed staging file'
        $events.Clear()
        $retryFault=$null
        try { $null=Invoke-StageAPublish $watcher $run $plan $io } catch { $retryFault=$_.Exception.Message }
        Assert-Publish ($retryFault -ceq 'Unexpected publication entry' -and !$events.Contains('create')) 'retry bypassed leftover staging file'
    }
    foreach ($key in $original.Keys) {
        Assert-Publish ($files.ContainsKey($key) -and $files[$key].ReadOnly -and [Convert]::ToBase64String($files[$key].Bytes) -ceq $original[$key]) "sealed file changed: $key"
    }
    if ($case -ceq 'race') { Assert-Publish ($files[$final].Bytes[0] -eq 9) 'race replaced final' }
    if ($case -ceq 'leftover-final') { Assert-Publish ($files[$final].Bytes[0] -eq 8) 'existing final replaced' }
    if ($case -ceq 'leftover-temp') { Assert-Publish ($files[$temp].Bytes[0] -eq 7) 'existing temp replaced' }
    Assert-Publish (!($events | Where-Object { $_ -match 'PASS|delivery' })) 'unexpected PASS or delivery operation'
}

foreach ($case in @('duplicate-list','missing-entry','other-temp','concurrent-final','case-list','case-read','digest:upper','digest:short','digest:long','digest:nonhex','digest:lf','digest:null','digest:integer','run-int','run-empty','run-slash','run-space','reserved-sums','write-close','flush-close','invalid-run','expected-non-string','reserved-final','reserved-temp','case-collision','drift','mutable-seal','ok','seal:A','seal:A-return','list','create','write','disk-full','flush','close','freeze','read:staged','read:final','rename','corrupt:staged','corrupt:final','name:staged','name:final','writable:staged','writable:final','leftover-temp','leftover-final','race','attribute-type:staged','attribute-type:final','temp-after-rename','extra-after-rename')) { Test-Publish $case; Write-Output "PASS $case" }
foreach ($kind in @('staged','final')) { foreach ($edit in @('run','stage','measurement','return','extra','bom','crlf','no-lf')) { $case="edit:${kind}:$edit"; Test-Publish $case; Write-Output "PASS $case" } }
$failures=0
foreach ($operation in @('create','write','flush','close','freeze','rename')) {
    foreach ($shape in @('false','missing','ambiguous')) {
        $case="$operation-$shape"
        try { Test-Publish $case; Write-Output "PASS $case" }
        catch { $failures++; Write-Output "FAIL $case : $($_.Exception.Message)" }
    }
}
if ($failures) { throw "$failures mutator contract cases failed" }
'Publish synthetic checks passed'

# Real timeline and seal, backed by synthetic memory storage.
. "$PSScriptRoot\..\package\Timeline.ps1"
. "$PSScriptRoot\..\package\Seal.ps1"
function Get-StageAPinDigests { @{fixture=('0' * 64)} }

function Test-PublishIntegration($case) {
    $run='20261212T120000Z-integration'
    $files=@{}
    $created=[Collections.Generic.List[string]]::new()
    $read={param($key) if (!$files.ContainsKey($key)) { throw 'missing fixture' }; $files[$key]}
    $list={param($dir) foreach ($key in @($files.Keys)) {
        if ($key.StartsWith("$dir\",[StringComparison]::Ordinal)) {
            $leaf=$key.Substring($dir.Length+1)
            if (!$leaf.Contains('\')) { $leaf }
        }
    }}
    $create={param($key,$bytes) if ($files.ContainsKey($key)) { throw 'exists' }; $files[$key]=@{Bytes=[byte[]]$bytes.Clone();ReadOnly=$false;Name=($key.Substring($key.LastIndexOf('\')+1))}}
    $freeze={param($key) $files[$key].ReadOnly=$true}
    $writer=@{Read=$read;List=$list;Create=$create;Freeze=$freeze}
    $watcher=@{Read=$read;List=$list;Create=$create;Freeze=$freeze;Pending={param($id,$phase)}}
    $io=@{
        CreateExclusive={param($key) $created.Add($key); & $create $key ([byte[]]@()); $true}
        Write={param($key,$bytes) $files[$key].Bytes=[byte[]]$bytes.Clone(); $true}
        Flush={param($key) $true}; Close={param($key) $true}
        Freeze={param($key) & $freeze $key; $true}; Read=$read
        RenameNoReplace={param($from,$to) if ($files.ContainsKey($to)) { throw 'exists' }; $files[$to]=$files[$from]; $files[$to].Name='RESULT_COMPLETE.json'; $null=$files.Remove($from); $true}
    }
    $plan=@{A=@{files=@('timeline.jsonl')};'A-return'=@{files=@('return-timeline.jsonl','reopen-health.json','post-reopen-hold.json','result.json','summary.md')}}
    $stream=[IO.MemoryStream]::new()
    $returnStream=[IO.MemoryStream]::new()
    try {
        $chain=New-StageATimeline $stream 'integration' 'S-1-5-21-1-2-3-1000'
        Invoke-StageATransition $chain 'check' { [int]0 } { $true }
        $plan.A.head=Close-StageATimeline $chain
        & $create "$run\A\timeline.jsonl" $stream.ToArray()
        $measurement=Invoke-StageASeal $writer $watcher $run 'A' $plan
        $returnChain=New-StageAReturnTimeline $returnStream $chain $measurement.digest
        Invoke-StageATransition $returnChain 'return-health' { [int]0 } { $true }
        $plan['A-return'].head=Close-StageATimeline $returnChain
        & $create "$run\A-return\return-timeline.jsonl" $returnStream.ToArray()
        foreach ($leaf in @('reopen-health.json','post-reopen-hold.json','result.json','summary.md')) { & $create "$run\A-return\$leaf" ([Text.Encoding]::UTF8.GetBytes($leaf)) }
        $returnSeal=Invoke-StageASeal $writer $watcher $run 'A-return' $plan
        switch ($case) {
            'measurement-anchor' { $files["$run\A-anchor.json"].Bytes[0]=0 }
            'return-anchor' { $files["$run\A-return-anchor.json"].Bytes[0]=0 }
            'return-sums' { $files["$run\A-return\return-SHA256SUMS"].Bytes[0]=0 }
        }
        $result=$null; $fault=$null
        try { $result=Invoke-StageAPublish $watcher $run $plan $io } catch { $fault=$_.Exception.Message }
        if ($case -ceq 'success') {
            Assert-Publish (!$fault -and $created.Count -eq 1) "integration success: $fault"
            $marker=[Text.Encoding]::UTF8.GetString($files["$run\A-return\RESULT_COMPLETE.json"].Bytes) | ConvertFrom-Json
            Assert-Publish ($marker.measurementDigest -ceq $measurement.digest -and $marker.returnDigest -ceq $returnSeal.digest) 'integration digest mismatch'
            Assert-Publish ($result.measurementDigest -ceq $measurement.digest -and $result.returnDigest -ceq $returnSeal.digest) 'integration result digest mismatch'
        } else {
            $expected=if ($case -ceq 'return-sums') {'Seal control readback'} else {'Seal anchor readback'}
            Assert-Publish ($fault -ceq $expected -and $null -eq $result -and $created.Count -eq 0) "integration $case : $fault"
            Assert-Publish (!$files.ContainsKey("$run\A-return\RESULT_COMPLETE.json")) "integration $case created marker"
        }
    } finally { $stream.Dispose(); $returnStream.Dispose() }
}
foreach ($case in @('success','measurement-anchor','return-anchor','return-sums')) {
    Test-PublishIntegration $case
    Write-Output "PASS integration-$case"
}
