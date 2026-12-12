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
    $fields = 0
    for ($i=0; $i -lt $fixture.Count; $i++) {
        $original = $fixture[$i]
        $tokens = [regex]::Matches($original,'[^ ]+')
        foreach ($token in $tokens) {
            $fields++
            foreach ($replacement in '',($token.Value+' '+$token.Value),($token.Value+'!')) {
                $fixture[$i] = $original.Remove($token.Index,$token.Length).Insert($token.Index,$replacement)
                Assert-Rejected ($fixture -join $separator) ''
            }
        }
        $fixture[$i] = $original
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
    "fields=$fields omissions=$fields duplications=$fields inconsistencies=$fields leakageRejected=True"
} ([ref]$boundary)
Assert-BoundaryObservation $boundary
"outsideWrites=$($boundary.outsideWrites) privilegedCalls=$($boundary.privilegedCalls)"
