$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\..\package\Publish.ps1"

function Assert-Publish($ok,$message) { if (!$ok) { throw $message } }
function Invoke-StageASeal($Writer,$Watcher,$Run,$Phase,$Plan,[switch]$VerifyOnly) {
    $events.Add("seal:$Phase")
    Assert-Publish $VerifyOnly 'seal must be verify-only'
    if ($case -ceq "seal:$Phase") { throw 'seal fault' }
    if ($Phase -ceq 'A') { return @{digest=('a'*64)} }
    return @{digest=('b'*64)}
}

function Test-Publish($case) {
    $run='20261212T120000Z-synthetic'
    $dir="$run\A-return"
    $temp="$dir\RESULT_COMPLETE.$run.tmp"
    $final="$dir\RESULT_COMPLETE.json"
    $plan=@{A=@{files=@('measurement.json')};'A-return'=@{files=@('result.json','summary.md')}}
    $files=@{}
    $events=[Collections.Generic.List[string]]::new()
    foreach ($leaf in @($plan['A-return'].files)+@('return-SHA256SUMS','return-SHA256SUMS.sha256')) {
        $files["$dir\$leaf"]=@{Name=$leaf;Bytes=[Text.Encoding]::UTF8.GetBytes($leaf);ReadOnly=$true}
    }
    $original=@{}
    foreach ($key in @($files.Keys)) { $original[$key]=[Convert]::ToBase64String($files[$key].Bytes) }
    if ($case -ceq 'leftover-temp') { $files[$temp]=@{Name="RESULT_COMPLETE.$run.tmp";Bytes=[byte[]]@(7);ReadOnly=$true} }
    if ($case -ceq 'leftover-final') { $files[$final]=@{Name='RESULT_COMPLETE.json';Bytes=[byte[]]@(8);ReadOnly=$true} }
    $watcher=@{List={param($path)
        $events.Add('list')
        if ($case -ceq 'list') { throw 'list fault' }
        foreach ($key in @($files.Keys)) {
            if ($key.StartsWith("$path\",[StringComparison]::Ordinal)) {
                $leaf=$key.Substring($path.Length+1)
                if (!$leaf.Contains('\')) { $leaf }
            }
        }
    }}
    $io=@{
        CreateExclusive={param($path) $events.Add('create'); if ($case -ceq 'create') { throw 'create fault' }; if ($files.ContainsKey($path)) { throw 'exists' }; $files[$path]=@{Name="RESULT_COMPLETE.$run.tmp";Bytes=[byte[]]@();ReadOnly=$false} }
        Write={param($path,$bytes) $events.Add('write'); if ($case -cin 'write','disk-full') { throw 'write fault' }; $files[$path].Bytes=[byte[]]$bytes.Clone() }
        Flush={param($path) $events.Add('flush'); if ($case -ceq 'flush') { throw 'flush fault' } }
        Close={param($path) $events.Add('close'); if ($case -ceq 'close') { throw 'close fault' } }
        Freeze={param($path) $events.Add('freeze'); if ($case -ceq 'freeze') { throw 'freeze fault' }; $files[$path].ReadOnly=$true }
        Read={param($path)
            $kind=if ($path -ceq $temp) {'staged'} else {'final'}
            $events.Add("read:$kind")
            if ($case -ceq "read:$kind") { throw 'read fault' }
            if (!$files.ContainsKey($path)) { throw 'missing' }
            $f=$files[$path]
            $copy=@{Name=$f.Name;Bytes=[byte[]]$f.Bytes.Clone();ReadOnly=$f.ReadOnly}
            if ($case -ceq "corrupt:$kind") { $copy.Bytes=[Text.Encoding]::UTF8.GetBytes('{}') }
            if ($case -ceq "name:$kind") { $copy.Name='wrong.json' }
            if ($case -ceq "attribute-type:$kind") { $copy.ReadOnly='true' }
            if ($case -ceq "writable:$kind") { $copy.ReadOnly=$false }
            $copy
        }
        RenameNoReplace={param($from,$to)
            $events.Add('rename')
            if ($case -ceq 'rename') { throw 'rename fault' }
            if ($case -ceq 'race') { $files[$to]=@{Name='RESULT_COMPLETE.json';Bytes=[byte[]]@(9);ReadOnly=$true} }
            if ($files.ContainsKey($to)) { throw 'exists' }
            $files[$to]=$files[$from]; $files[$to].Name='RESULT_COMPLETE.json'; if ($case -cne 'temp-after-rename') { $files.Remove($from) }
            if ($case -ceq 'extra-after-rename') { $files["$dir\other.tmp"]=@{} }
        }
    }
    $threw=$false; $marker=$null
    try { $marker=Invoke-StageAPublish $watcher $run $plan $io } catch { $threw=$true }
    if ($case -ceq 'ok') {
        Assert-Publish (!$threw) 'success threw'
        Assert-Publish ($null -ne $marker) 'missing marker object'
        Assert-Publish ($marker.Count -eq 4 -and $marker.run -ceq $run -and $marker.stage -ceq 'A') 'unexpected publication result'
        $doc=[Text.Encoding]::UTF8.GetString($files[$final].Bytes) | ConvertFrom-Json
        foreach ($pair in @(@('run',$run),@('stage','A'),@('measurementDigest',('a'*64)),@('returnDigest',('b'*64)))) {
            Assert-Publish ([string]::Equals($doc.($pair[0]),$pair[1],[StringComparison]::Ordinal)) "marker field $($pair[0])"
        }
        $order=@('seal:A','seal:A-return','create','write','flush','close','freeze','read:staged','rename','read:final')
        $last=-1
        foreach ($event in $order) { $i=$events.IndexOf($event); Assert-Publish ($i -gt $last) "order: $event"; $last=$i }
        Assert-Publish $files[$final].ReadOnly 'final writable'
        Assert-Publish (!$files.ContainsKey($temp)) 'temp remains after success'
    } else { Assert-Publish $threw "expected failure: $case" }
    if ($case -cin 'seal:A','seal:A-return','list','leftover-temp','leftover-final') {
        Assert-Publish (!$events.Contains('create')) "staged after rejected precondition: $case"
    }
    if ($case -cin 'write','disk-full','flush') {
        Assert-Publish ($events.Contains('close') -and !$events.Contains('rename')) "open or renamed after fault: $case"
    }
    if ($case -cin 'close','freeze','read:staged','corrupt:staged','writable:staged','name:staged','attribute-type:staged') {
        Assert-Publish (!$events.Contains('rename')) "renamed invalid stage: $case"
    }
    foreach ($key in $original.Keys) {
        Assert-Publish ($files.ContainsKey($key) -and $files[$key].ReadOnly -and [Convert]::ToBase64String($files[$key].Bytes) -ceq $original[$key]) "sealed file changed: $key"
    }
    if ($case -ceq 'race') { Assert-Publish ($files[$final].Bytes[0] -eq 9) 'race replaced final' }
    if ($case -ceq 'leftover-final') { Assert-Publish ($files[$final].Bytes[0] -eq 8) 'existing final replaced' }
    if ($case -ceq 'leftover-temp') { Assert-Publish ($files[$temp].Bytes[0] -eq 7) 'existing temp replaced' }
    Assert-Publish (!($events | Where-Object { $_ -match 'PASS|delivery' })) 'unexpected PASS or delivery operation'
}

foreach ($case in @('ok','seal:A','seal:A-return','list','create','write','disk-full','flush','close','freeze','read:staged','read:final','rename','corrupt:staged','corrupt:final','name:staged','name:final','writable:staged','writable:final','leftover-temp','leftover-final','race','attribute-type:staged','attribute-type:final','temp-after-rename','extra-after-rename')) { Test-Publish $case }
'Publish synthetic checks passed'
