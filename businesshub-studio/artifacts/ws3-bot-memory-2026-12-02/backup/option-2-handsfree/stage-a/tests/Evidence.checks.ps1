$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Boundary.ps1"
. "$PSScriptRoot\..\package\Ticket.ps1"
. "$PSScriptRoot\..\package\Evidence.ps1"

function Enter-StageATicket { [IO.MemoryStream]::new() }
function Read-StageATicketPolicy {
    @{ operator='28030'; sid=$operatorSid; nonce=$nonce }
}
function Read-StageATicketIdentity { @{ operator='28030'; sid=$operatorSid } }
function Get-StageATicketUtc { [datetime]::new(2026,12,12,12,0,0,[DateTimeKind]::Utc) }
function Get-StageAEvidenceVolume {
    @{ root=$volumeRoot; type=$driveType; format=$format; free=$free }
}
function Read-StageAEvidenceDirectory($Path) {
    if (!$known.Contains($Path)) { throw 'Unexpected read target' }
    $reported = $Path
    if ($case -eq 'unexpected-path') { $reported += '.other' }
    $trustees = $expectedSids
    if ($case -eq 'extra-trustee') { $trustees += 'S-1-1-0' }
    if ($case -eq 'missing-trustee') { $trustees = @($operatorSid) }
    @{ path=$reported; safeAncestry=($case -ne 'redirected'); protected=($case -ne 'inheritance')
       owner=$owner; trustees=$trustees }
}
function New-StageAEvidenceDirectory($Path, $AllowedSids) {
    $i = $writes.Count
    if ($i -ge $expectedPaths.Count -or $Path -cne $expectedPaths[$i] -or
        ($AllowedSids -join '|') -cne ($expectedSids -join '|')) { throw 'Unexpected creation' }
    # A CreateNew marker in the private test root models exclusive allocation.
    & $request CreateNew "directory-$i"
    [void]$writes.Add($Path)
    [void]$known.Add($Path)
}

$operatorSid = 'S-1-5-21-1-2-3-1000'
$expectedSids = $operatorSid,'S-1-5-18','S-1-5-32-544'
$expectedRoot = 'D:\WS3-Evidence'
$key = '20261212T120000Z-fixture'
$run = "$expectedRoot\$key"
$expectedPaths = $run,"$run\A","$run\A-return"
foreach ($case in 'floor','above','one-byte-less','remote','wrong-root','fat','redirected','inheritance',
    'extra-trustee','missing-trustee','owner','unexpected-path','escape','collision') {
    $receipt = $null
    Invoke-BoundaryCase {
        param($request,$temporaryRoot)
        $known = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        [void]$known.Add($expectedRoot)
        [void]$known.Add("$expectedRoot\acks")
        $writes = [Collections.Generic.List[string]]::new()
        $owner = $operatorSid
        $nonce = 'fixture'
        $free = 2443182080L
        $volumeRoot = 'D:\'
        $driveType = 'Fixed'
        $format = 'NTFS'
        switch ($case) {
            'above' { $free++ }
            'one-byte-less' { $free-- }
            'remote' { $driveType = 'Network' }
            'wrong-root' { $volumeRoot = 'E:\' }
            'fat' { $format = 'exFAT' }
            'owner' { $owner = 'S-1-1-0' }
            'escape' { $nonce = '..\elsewhere' }
            'collision' { & $request CreateNew 'directory-0' }
        }
        $failure = $null
        try { $layout = Initialize-StageAEvidence } catch { $failure = $_ }
        if ($case -in 'floor','above') {
            if ($failure) { throw $failure }
            try {
                if ($writes.Count -ne 3 -or $layout.run -cne $run -or
                    $layout.measurement -cne "$run\A" -or $layout.returnDirectory -cne "$run\A-return" -or
                    $layout.anchor -cne "$run\A-anchor.json" -or $layout.returnAnchor -cne "$run\A-return-anchor.json" -or
                    $layout.pending -cne "$expectedRoot\acks\$key-A.pending.json" -or
                    $layout.ack -cne "$expectedRoot\acks\$key-A.ack.json" -or
                    $layout.handback -cne "$expectedRoot\acks\$key-A.handback-status.json") { throw 'Layout mismatch' }
            } finally { $layout.lease.Dispose() }
        } elseif (!$failure -or $writes.Count) { throw "Did not reject $case before creation" }
    } ([ref]$receipt)
    Assert-BoundaryObservation $receipt
    Write-Output "PASS $case outsideWrites=0 privilegedCalls=0"
}
