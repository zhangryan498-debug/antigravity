# Loaded after Probe.ps1. The enclosing fixed-child invocation supplies
# approved identity, before/after hold observations and final watch coverage.
function Confirm-StageAProbeAggregate([string]$Stdout, [string]$Stderr) {
    $ErrorActionPreference = 'Stop'
    if (!$Stdout -or $Stdout.Length -gt 32768 -or $Stderr.Length -or
        $Stdout -cmatch '[\x00-\x09\x0b\x0c\x0e-\x1f\x7f]|\r(?!\n)' -or
        ![object]::Equals($result.exitCode,0) -or ![object]::Equals($result.exited,$true) -or
        ![object]::Equals($coverage,'WatchVerifiedThroughFinalReadback')) { throw 'Invalid receipt envelope' }
    $stream = [IO.StringReader]::new($Stdout)
    function Read-Record([string]$Pattern) {
        $record = $stream.ReadLine()
        if ($null -eq $record -or $record -cnotmatch ('\A'+$Pattern+'\z')) { throw 'Invalid aggregate record' }
        $Matches
    }
    function Read-Exact([string]$Expected) {
        if (![string]::Equals($stream.ReadLine(),$Expected,[StringComparison]::Ordinal)) { throw 'Inconsistent aggregate record' }
    }
    $start = (Read-Record 'startUtc=([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{7}Z)')[1]
    $identity = Read-Record 'operator=([^\x00-\x20\x7f\\]{1,63}\\28030) host=([^\x00-\x20\x7f\\]{1,63}) probeSha256=e2488d80ab94270bd138319133328c3d543eb3fb877460a0f471a23a0438394f gateCommit=54804cc8305f159524a98ebb1ef261601b04d176 gateBlobSha256=937DD44704831B5B113B25D780B8489E88C7A677FA7BDD81BEB2426C2ED820F0 backupBlobSha256=4627E508A21C1C0FE7F7463E5685CC61737B5C7B9E2EC572659E3187BD6EBB81 gateProfile=ws3-r8-10ws-4class-k1k7-s1s5-jsoncred-utf8-2000ms'
    if (![object]::Equals($ready.operator,$identity[1]) -or ![object]::Equals($ready.host,$identity[2]) -or
        ![string]::Equals($identity[1],($identity[2] + '\28030'),[StringComparison]::OrdinalIgnoreCase)) { throw 'Unexpected probe identity' }
    $null = Read-Record 'limitsTested=md:2097152/4194304 team:4194304/8388608 total:33554432/134217728 files:1024/4096 manifest:2097152/4194304 walk:16384 seen:8192 dirs:31 timeoutMs:2000'
    $null = Read-Record 'writerQuiescence=attested'
    $hold = Read-Record 'taskDisabled=True running=False instances=0 lastTaskResult=(-?(?:0|[1-9][0-9]{0,9})) legacy=absent externalFolder=absent externalPolicy=absent'
    $last = $before.observations.lastTaskResult
    if (!(Test-StageAHoldField lastTaskResult $last) -or ![object]::Equals($last,$after.observations.lastTaskResult) -or
        [string]$last -cne $hold[1]) { throw 'Hold observation mismatch' }
    $sourceRoot = (Read-Record 'rootIdentity label=source drive=C:\\ fs=NTFS driveType=Fixed owner=(S-1-(?:[0-9]{1,10}-){0,14}[0-9]{1,10}) created=([1-9][0-9]{0,17}) reparse=False')[0]
    $backupRoot = (Read-Record 'rootIdentity label=backup drive=D:\\ fs=NTFS driveType=Fixed owner=(S-1-(?:[0-9]{1,10}-){0,14}[0-9]{1,10}) created=([1-9][0-9]{0,17}) reparse=False')[0]
    $backup = Read-Record 'backupBefore backupTopCount=(0|[1-9][0-9]{0,8}) versions=0 pending=0 restoreTests=0 binEntries=(0|[1-9][0-9]{0,8}) runsLog=absent claimsLog=absent runLock=absent treeSha256=([0-9a-f]{64})'
    if ([int]$backup[1] -lt 4 -or [int]$backup[1]+[int]$backup[2] -gt 16384) { throw 'Invalid backup totals' }
    $walk = Read-Record 'baseline walkEntries=(0|[1-9][0-9]{0,8}) candidateDirs=(0|[1-9][0-9]{0,8}) candidateFiles=(0|[1-9][0-9]{0,8}) excludedTotal=(0|[1-9][0-9]{0,8}) unknownWorkspaces=(0|[1-9][0-9]{0,8}) deniedInScope=(0|[1-9][0-9]{0,8}) deniedOutOfScope=(0|[1-9][0-9]{0,8}) offAllowlist=(0|[1-9][0-9]{0,8}) offScopeOut=(0|[1-9][0-9]{0,8}) excludedThreads=(0|[1-9][0-9]{0,8}) excludedNestedOther=(0|[1-9][0-9]{0,8}) treeSha256=([0-9a-f]{64})'
    $inventory = $walk[0].Substring(9)
    $excluded = 0L
    foreach ($i in 5..11) { $excluded += [int]$walk[$i] }
    $files = [int]$walk[3]
    $dirs = [int]$walk[2]
    $minimumSeen = [long]$dirs + $files + [int]$walk[6] + [int]$walk[8] + [int]$walk[10] + [int]$walk[11]
    if ($minimumSeen -gt 8192 -or [int]$walk[10] -gt 10 -or $excluded -ne [int]$walk[4] -or $dirs -lt 21 -or $dirs -gt 31 -or
        $files -lt 12 -or $files -gt 1024 -or $files+[int]$walk[2]+$excluded -ne [int]$walk[1] -or
        [int]$walk[1] -gt 16384) { throw 'Invalid inventory totals' }
    $pass = Read-Record 'pass=1 admittedFiles=(0|[1-9][0-9]{0,8}) bytes=(0|[1-9][0-9]{0,8})'
    $bytes = [int]$pass[2]
    if ([int]$pass[1] -ne $files -or $bytes -gt 33554432) { throw 'Invalid pass totals' }
    Read-Exact "second $inventory"
    Read-Exact "pass=2 admittedFiles=$files bytes=$bytes"
    Read-Exact "files=$files bytes=$bytes $inventory"
    $groups = @{}
    foreach ($label in @('team','root','notes','logs') + @(1..10 | ForEach-Object { "workspace-$_" })) {
        $row = Read-Record ($label + ' files=(0|[1-9][0-9]{0,8}) bytes=(0|[1-9][0-9]{0,8}) max=(0|[1-9][0-9]{0,8}) sha256=([0-9a-f]{64})')
        $count = [int]$row[1]
        $size = [int]$row[2]
        $max = [int]$row[3]
        $cap = if ($label -eq 'team') { 4194304 } else { 2097152 }
        if ($max -gt $cap -or $max -gt $size -or $size -gt [long]$count*$max -or
            ($label -eq 'team' -and ($count -ne 1 -or !$size)) -or ($label -eq 'root' -and $count -ne 10) -or
            ($label -like 'workspace-*' -and !$count) -or
            (($count -eq 0) -ne ($row[4] -ceq 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'))) { throw 'Invalid group totals' }
        $groups[$label] = @($count,$size,$max)
    }
    if ($groups.logs[0] -gt 0 -and $dirs -eq 21) { throw 'Missing log directory' }
    foreach ($column in 0,1,2) {
        $classes = @(foreach ($label in 'root','notes','logs') { $groups[$label][$column] })
        $spaces = @(foreach ($i in 1..10) { $groups["workspace-$i"][$column] })
        if ($column -eq 2) {
            if (($classes | Measure-Object -Maximum).Maximum -ne ($spaces | Measure-Object -Maximum).Maximum) { throw 'Inconsistent maxima' }
        } else {
            $sum = ($classes | Measure-Object -Sum).Sum
            $expected = if ($column -eq 0) { $files } else { $bytes }
            if ($sum -ne ($spaces | Measure-Object -Sum).Sum -or $sum+$groups.team[$column] -ne $expected) { throw 'Inconsistent group totals' }
        }
    }
    $manifest = [int](Read-Record 'manifestBytes=(0|[1-9][0-9]{0,8}) maxManifestProvisional=2097152 maxManifestHard=4194304 manifestWithinProvisional=True manifestWithinHard=True')[1]
    $disk = Read-Record 'diskDrive=D:\\ diskTotalBytes=([1-9][0-9]{0,17}) diskAvailableFreeBytes=([1-9][0-9]{0,17}) diskBudgetMeasuredBytes=([1-9][0-9]{0,17}) diskBudgetProvisionalCapBytes=2174746624 diskSlots=''scheduled=35 manual=10 scratch=2 pending=2 held=10 recovery=2 total=61'' diskBudgetPass=True'
    if (!$manifest -or $manifest -gt 2097152 -or [long]$disk[2] -lt 2174746624 -or
        [long]$disk[2] -gt [long]$disk[1] -or [long]$disk[3] -ne 61L*($bytes+$manifest)) { throw 'Invalid budget' }
    Read-Exact "final $inventory"
    Read-Exact $sourceRoot
    Read-Exact $backupRoot
    Read-Exact ($backup[0].Replace('backupBefore ','backupAfter '))
    Read-Exact $hold[0]
    foreach ($id in 'K1','K2','K3','K4','K5','K6','K7','S1','S2','S3','S4','S5') {
        $gate = Read-Record ("pattern=$id" + ' hits=0 timeouts=0 errors=0 maxMs=([0-9]{1,4}(?:\.[0-9]{1,15})?) limitMs=2000')
        if ([decimal]::Parse($gate[1],[cultureinfo]::InvariantCulture) -ge 2000) { throw 'Gate exceeded duration' }
    }
    $null = Read-Record 'pathHits=0 bodyHits=0 timeouts=0 scanErrors=0 utf8Errors=0 jsonErrors=0 jsonCredHits=0 provisionalBreaches=0 hardBreaches=0'
    $end = (Read-Record 'metadata=stable endUtc=([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{7}Z) release=HOLD')[1]
    $style = [Globalization.DateTimeStyles]::RoundtripKind
    if ([datetime]::ParseExact($end,'o',[cultureinfo]::InvariantCulture,$style) -lt [datetime]::ParseExact($start,'o',[cultureinfo]::InvariantCulture,$style) -or
        $null -ne $stream.ReadLine()) { throw 'Invalid receipt boundary' }
    @{aggregateOnly=$true; stdout=$Stdout; stderr=$Stderr; exitCode=0}
}
