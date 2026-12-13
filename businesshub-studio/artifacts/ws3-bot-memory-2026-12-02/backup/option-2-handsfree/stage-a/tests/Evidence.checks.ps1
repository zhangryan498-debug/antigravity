$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Boundary.ps1"
. "$PSScriptRoot\..\package\Ticket.ps1"
. "$PSScriptRoot\..\package\Evidence.ps1"

function Enter-StageATicket { $fixtureLease }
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
    if ($case -eq 'unsafe-readback' -and $Path -ceq $expectedPaths[1] -and $writes.Contains($Path)) {
        return @{ path=$Path; safeAncestry=$false }
    }
    $reported = $Path
    if ($case -eq 'unexpected-path') { $reported += '.other' }
    $trustees = $expectedSids
    if ($case -eq 'extra-trustee') { $trustees += 'S-1-1-0' }
    if ($case -eq 'missing-trustee') { $trustees = @($operatorSid) }
    @{ path=$reported; safeAncestry=($case -ne 'redirected'); protected=($case -ne 'inheritance')
       owner=$owner; trustees=$trustees }
}
function Invoke-StageAEvidenceCreate($Path, $Security, $AllowedSids) {
    $attempts.Add($Path)
    $i = $writes.Count
    if ($i -ge $expectedPaths.Count -or $Path -cne $expectedPaths[$i] -or
        ($AllowedSids -join '|') -cne ($expectedSids -join '|')) { throw 'Unexpected creation' }
    Assert-StageAEvidenceRecord $Path $expectedSids (ConvertTo-StageAEvidenceRecord $Path $Security)
    $aces = $Security.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])
    if (!$Security.AreAccessRulesProtected -or $aces.Count -ne 3) { throw 'Invalid initial DACL' }
    foreach ($sid in $expectedSids) {
        $match = @($aces | Where-Object { $_.IdentityReference.Value -ceq $sid -and !$_.IsInherited -and
            $_.AccessControlType -eq 'Allow' -and $_.FileSystemRights -eq 'FullControl' -and
            $_.InheritanceFlags -eq 'ContainerInherit,ObjectInherit' -and $_.PropagationFlags -eq 'None' })
        if ($match.Count -ne 1) { throw 'Wrong initial trustee or rights' }
    }
    if ($case -eq 'create-failure') { throw 'Synthetic creation failure' }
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
    'extra-trustee','missing-trustee','owner','unexpected-path','escape','collision','create-failure','unsafe-readback') {
    $receipt = $null
    Invoke-BoundaryCase {
        param($request,$temporaryRoot)
        $known = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        [void]$known.Add($expectedRoot)
        [void]$known.Add("$expectedRoot\acks")
        $fixtureLease = [IO.MemoryStream]::new()
        $attempts = [Collections.Generic.List[string]]::new()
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
        } else {
            if (!$failure -or $fixtureLease.CanRead) { throw "Missing failure or unreleased lease: $case" }
            $expectedAttempts = 0
            $expectedWrites = 0
            switch ($case) {
                'escape' {
                    if ($failure.Exception.Message -cne 'Invalid evidence ticket') { throw 'Nonce guard missed escape' }
                }
                'collision' {
                    $expectedAttempts = 1
                    if ($failure.Exception.GetBaseException() -isnot [IO.IOException]) { throw 'Wrong collision failure' }
                }
                'create-failure' {
                    $expectedAttempts = 1
                    if ($failure.Exception.Message -cne 'Synthetic creation failure') { throw 'Wrong creation failure' }
                }
                'unsafe-readback' {
                    $expectedAttempts = 2
                    $expectedWrites = 2
                    if ($failure.Exception.Message -cne 'Unsafe evidence directory') { throw 'Wrong readback failure' }
                }
            }
            if ($attempts.Count -ne $expectedAttempts -or $writes.Count -ne $expectedWrites) {
                throw "Unexpected creation after rejection: $case"
            }
        }
    } ([ref]$receipt)
    Assert-BoundaryObservation $receipt
    Write-Output "PASS $case outsideWrites=0 privilegedCalls=0"
}
