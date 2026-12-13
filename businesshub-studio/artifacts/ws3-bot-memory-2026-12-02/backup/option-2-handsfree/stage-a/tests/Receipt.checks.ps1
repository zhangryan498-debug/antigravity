$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Boundary.ps1"
. "$PSScriptRoot\..\package\Probe.ps1"
. "$PSScriptRoot\..\package\Hold.ps1"
. "$PSScriptRoot\..\package\Receipt.ps1"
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
$boundary = $null
Invoke-BoundaryCase {
    param($request,$root)
    $result = @{exited=$true;exitCode=0}
    $coverage = 'WatchVerifiedThroughFinalReadback'
    $ready = @{operator='LAB\28030';host='LAB'}
    $before = @{observations=@{lastTaskResult=0}}
    $after = @{observations=@{lastTaskResult=0}}
    $separator = [Environment]::NewLine
    $stdout = $fixture -join $separator
    $receipt = Confirm-StageAProbeAggregate $stdout ''
    if (!$receipt.aggregateOnly -or $receipt.stdout -cne $stdout -or $receipt.stderr -cne '') { throw 'Clean receipt lost' }
    function Assert-Rejected($InputText,$ErrorText) {
        try { $null = Confirm-StageAProbeAggregate $InputText $ErrorText }
        catch { return }
        throw 'Invalid receipt reached persistence boundary'
    }
    function Get-WrongToken([string]$Token) {
        switch -CaseSensitive -Regex ($Token) {
            # No independent digest is available for nonempty group payloads.
            '^sha256=a{64}$' { return 'sha256=invalid' }
            '^(.*=)([0-9a-fA-F]{40}|[0-9a-fA-F]{64})$' { return ($Matches[1] + ('b' * $Matches[2].Length)) }
            '^startUtc=' { return 'startUtc=2026-12-13T00:00:00.0000000Z' }
            '^endUtc=' { return 'endUtc=2026-12-11T00:00:00.0000000Z' }
            '^maxMs=' { return 'maxMs=2000' }
            '^max=' { return 'max=4194305' }
            '^diskTotalBytes=' { return 'diskTotalBytes=1' }
            '^diskAvailableFreeBytes=' { return 'diskAvailableFreeBytes=2174746623' }
            '^(.*=)([0-9]+)(.*)$' { return ($Matches[1] + ([long]$Matches[2]+1) + $Matches[3]) }
            '=True$' { return $Token.Replace('True','False') }
            '=False$' { return $Token.Replace('False','True') }
            '^operator=' { return 'operator=OTHER\28030' }
            '^host=' { return 'host=OTHER' }
            '^owner=' { return 'owner=S-1-5-19' }
            '^label=source$' { return 'label=backup' }
            '^label=backup$' { return 'label=source' }
            '^(drive|diskDrive)=' { return ($Matches[1] + '=E:\') }
            '^fs=' { return 'fs=FAT32' }
            '^driveType=' { return 'driveType=Removable' }
            '=absent$' { return $Token.Replace('absent','present') }
            '^pattern=K1$' { return 'pattern=S1' }
            '^pattern=' { return 'pattern=K1' }
            '^release=' { return 'release=GO' }
            '^metadata=' { return 'metadata=changed' }
            '^writerQuiescence=' { return 'writerQuiescence=unknown' }
            '^workspace-1$' { return 'workspace-2' }
            '^workspace-' { return 'workspace-1' }
            '^(baseline|final)$' { return 'second' }
            '^second$' { return 'baseline' }
            '^backupBefore$' { return 'backupAfter' }
            '^backupAfter$' { return 'backupBefore' }
            '^(team|notes|logs)$' { return 'root' }
            '^root$' { return 'logs' }
            '^rootIdentity$' { return 'backupBefore' }
            '[0-9]' { return ([regex]'[0-9]').Replace($Token,'9',1) }
            default { return 'other' }
        }
    }
    $fields = 0
    $syntax = 0
    for ($i=0; $i -lt $fixture.Count; $i++) {
        $original = $fixture[$i]
        $tokens = [regex]::Matches($original,'[^ ]+')
        foreach ($token in $tokens) {
            $fields++
            $wrong = Get-WrongToken $token.Value
            if ($wrong -ceq $token.Value) { throw "Unchanged field: $($token.Value)" }
            if ($wrong -ceq 'sha256=invalid') { $syntax++ }
            foreach ($replacement in '',($token.Value+' '+$token.Value),$wrong) {
                $fixture[$i] = $original.Remove($token.Index,$token.Length).Insert($token.Index,$replacement)
                Assert-Rejected ($fixture -join $separator) ''
            }
        }
        $fixture[$i] = $original
    }
    function New-InventoryCase($Counter,$Count,$WalkEntries) {
        $stdout.Replace('walkEntries=33',"walkEntries=$WalkEntries").Replace('excludedTotal=0',"excludedTotal=$Count").Replace("$Counter=0","$Counter=$Count")
    }
    function Assert-Accepted($Text) {
        $accepted = Confirm-StageAProbeAggregate $Text ''
        if (!$accepted.aggregateOnly -or $accepted.stdout -cne $Text) { throw 'Valid boundary receipt lost' }
    }
    $computer = [string][char]0x6587 + [char]0x548C
    $ready = @{operator="$computer\28030";host=$computer}
    $pinned = $stdout.Replace('LAB',$computer)
    Assert-Accepted $pinned
    Assert-Rejected $pinned.Replace('attested',"attested$computer") ''
    $ready = @{operator='OTHER\28030';host='LAB'}
    Assert-Rejected $stdout.Replace('LAB\28030','OTHER\28030') ''
    foreach ($code in @(0..9) + @(11,12) + @(14..31) + @(127)) {
        $name = 'LAB' + [char]$code
        $ready = @{operator="$name\28030";host=$name}
        Assert-Rejected $stdout.Replace('LAB',$name) ''
    }
    $ready = @{operator='LAB\28030';host='LAB'}
    Assert-Rejected $stdout.Replace($separator,[string][char]13) ''

    $early = '2026-11-01T07:59:59.0000000Z'
    $late = '2026-11-01T08:00:01.0000000Z'
    Assert-Accepted $stdout.Replace('2026-12-12T00:00:00.0000000Z',$early).Replace('2026-12-12T00:00:01.0000000Z',$late)
    Assert-Rejected $stdout.Replace('2026-12-12T00:00:00.0000000Z',$late).Replace('2026-12-12T00:00:01.0000000Z',$early) ''

    $emptyDigest = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    Assert-Rejected $stdout.Replace($fixture[14],$fixture[14].Replace(('a' * 64),$emptyDigest)) ''
    Assert-Accepted (New-InventoryCase offAllowlist 8159 8192)
    foreach ($counter in 'offAllowlist','deniedInScope','excludedNestedOther') {
        Assert-Rejected (New-InventoryCase $counter 8160 8193) ''
    }
    $seenWithThread = (New-InventoryCase offAllowlist 8159 8192).Replace('excludedThreads=0','excludedThreads=1').Replace('walkEntries=8192','walkEntries=8193').Replace('excludedTotal=8159','excludedTotal=8160')
    Assert-Rejected $seenWithThread ''
    Assert-Rejected (New-InventoryCase offAllowlist 8192 8225) ''
    Assert-Accepted (New-InventoryCase offScopeOut 16351 16384)
    Assert-Rejected (New-InventoryCase offScopeOut 16352 16385) ''
    Assert-Accepted (New-InventoryCase excludedThreads 10 43)
    Assert-Rejected (New-InventoryCase excludedThreads 11 44) ''
    $logRows = $fixture.Clone()
    $logRows[15] = $fixture[16].Replace('logs ','notes ')
    $logRows[16] = $fixture[15].Replace('notes ','logs ')
    $logs = $logRows -join $separator
    Assert-Rejected $logs ''
    Assert-Accepted $logs.Replace('candidateDirs=21','candidateDirs=22').Replace('walkEntries=33','walkEntries=34')
    foreach ($observation in $before,$after) {
        $observation.observations.lastTaskResult = 1
        Assert-Rejected $stdout ''
        $observation.observations.lastTaskResult = 0
    }
    foreach ($pair in @(
        @('lastTaskResult=0','lastTaskResult=1'),@('candidateFiles=12','candidateFiles=13'),
        @('excludedTotal=0','excludedTotal=1'),@('pass=2 admittedFiles=12','pass=2 admittedFiles=13'),
        @('workspace-1 files=2','workspace-1 files=3'),@('maxMs=1.5','maxMs=2000'),
        @('manifestBytes=2000','manifestBytes=2097153'),@('diskAvailableFreeBytes=2174746624','diskAvailableFreeBytes=2174746623'),
        @('diskBudgetMeasuredBytes=122793','diskBudgetMeasuredBytes=122794'),
        @('host=LAB','host=OTHER'),@('gateBlobSha256=9','gateBlobSha256=8'),@('backupBlobSha256=4','backupBlobSha256=5')
    )) {
        if (!$stdout.Contains($pair[0])) { throw 'Invalid mutation target' }
        Assert-Rejected $stdout.Replace($pair[0],$pair[1]) ''
    }
    Assert-Rejected ($stdout+$separator+'synthetic body') ''
    Assert-Rejected $stdout 'synthetic diagnostic'
    $coverage = 'WriterDetected'
    Assert-Rejected $stdout ''
    $coverage = 'WatchVerifiedThroughFinalReadback'
    $result.exitCode = 1
    Assert-Rejected $stdout ''
    "fields=$fields omissions=$fields duplications=$fields semanticChanges=$($fields-$syntax) syntaxOnly=$syntax leakageRejected=True"
} ([ref]$boundary)
Assert-BoundaryObservation $boundary
"outsideWrites=$($boundary.outsideWrites) privilegedCalls=$($boundary.privilegedCalls)"
