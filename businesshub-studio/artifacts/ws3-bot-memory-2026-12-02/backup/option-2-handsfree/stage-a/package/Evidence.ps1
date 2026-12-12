# The exclusive directory adapter must create with the protected DACL in the
# same operation against verified parents. Block until that adapter is reviewed.
function New-StageAEvidenceDirectory($Path, $AllowedSids) {
    throw 'Exclusive protected directory creation unavailable'
}

function Get-StageAEvidenceVolume {
    $drive = [IO.DriveInfo]::new('D:\')
    @{ type = $drive.DriveType.ToString(); format = $drive.DriveFormat
       root = $drive.RootDirectory.FullName; free = $drive.AvailableFreeSpace }
}

function Read-StageAEvidenceDirectory($Path) {
    $dir = [IO.DirectoryInfo]::new($Path)
    for ($parent = $dir; $null -ne $parent; $parent = $parent.Parent) {
        $parent.Refresh()
        if (!$parent.Exists -or ($parent.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Missing or redirected evidence ancestry'
        }
    }
    $sidType = [Security.Principal.SecurityIdentifier]
    $acl = $dir.GetAccessControl()
    $descriptor = [Security.AccessControl.RawSecurityDescriptor]::new($acl.GetSecurityDescriptorBinaryForm(),0)
    if ($null -eq $descriptor.DiscretionaryAcl) { throw 'Missing evidence DACL' }
    $sids = foreach ($ace in $descriptor.DiscretionaryAcl) {
        if ($ace.AceType -ne 'AccessAllowed' -or $ace.IsInherited) { throw 'Unexpected evidence ACE' }
        $ace.SecurityIdentifier.Value
    }
    @{ path=$dir.FullName; safeAncestry=$true; protected=$acl.AreAccessRulesProtected
       owner=$acl.GetOwner($sidType).Value; trustees=@($sids) }
}

function Assert-StageAEvidenceDirectory($Path, $AllowedSids) {
    $record = Read-StageAEvidenceDirectory $Path
    if ($record -isnot [hashtable] -or $record.path -isnot [string] -or
        ![string]::Equals($record.path,$Path,[StringComparison]::Ordinal) -or $record.safeAncestry -isnot [bool] -or !$record.safeAncestry -or
        $record.protected -isnot [bool] -or !$record.protected -or $record.owner -isnot [string] -or
        [Array]::IndexOf($AllowedSids,$record.owner) -lt 0 -or $record.trustees -isnot [array]) {
        throw 'Unsafe evidence directory'
    }
    foreach ($sid in $record.trustees) {
        if ($sid -isnot [string] -or [Array]::IndexOf($AllowedSids,$sid) -lt 0) { throw 'Unexpected evidence trustee' }
    }
    foreach ($sid in $AllowedSids) {
        if ([Array]::IndexOf($record.trustees,$sid) -lt 0) { throw 'Missing evidence trustee' }
    }
}

function Assert-StageAEvidenceReserve {
    $drive = Get-StageAEvidenceVolume
    if ($drive -isnot [hashtable] -or $drive.root -isnot [string] -or ![string]::Equals($drive.root,'D:\',[StringComparison]::Ordinal) -or
        $drive.type -isnot [string] -or ![string]::Equals($drive.type,'Fixed',[StringComparison]::Ordinal) -or $drive.format -isnot [string] -or
        ![string]::Equals($drive.format,'NTFS',[StringComparison]::Ordinal) -or $drive.free -isnot [long] -or $drive.free -lt 2443182080L) {
        throw 'Evidence volume or pre-quit reserve rejected'
    }
}

function Initialize-StageAEvidence {
    [CmdletBinding()] param()
    $ErrorActionPreference = 'Stop'
    $lease = Enter-StageATicket
    try {
        $policy = Read-StageATicketPolicy
        $identity = Read-StageATicketIdentity
        Assert-TicketText $policy.operator '28030' 'operator'
        Assert-TicketText $identity.operator '28030' 'operator'
        Assert-TicketText $policy.sid $identity.sid 'sid'
        if ($policy.sid -cnotmatch '\AS-1-5-21-(?:[0-9]+-){3}[0-9]+\z' -or
            $policy.nonce -isnot [string] -or $policy.nonce -cnotmatch '\A[A-Za-z0-9_-]{1,128}\z') {
            throw 'Invalid evidence ticket'
        }
        $utc = Get-StageATicketUtc
        if ($utc -isnot [datetime] -or $utc.Kind -ne 'Utc') { throw 'UTC required' }
        $key = $utc.ToString("yyyyMMdd'T'HHmmss'Z'",[cultureinfo]::InvariantCulture) + '-' + $policy.nonce
        $root = 'D:\WS3-Evidence'
        $run = "$root\$key"
        $sids = $policy.sid,'S-1-5-18','S-1-5-32-544'
        Assert-StageAEvidenceReserve
        Assert-StageAEvidenceDirectory $root $sids
        Assert-StageAEvidenceDirectory "$root\acks" $sids
        foreach ($path in $run,"$run\A","$run\A-return") {
            New-StageAEvidenceDirectory $path $sids
            Assert-StageAEvidenceDirectory $path $sids
        }
        Assert-StageAEvidenceReserve
        return @{ lease=$lease; run=$run; measurement="$run\A"; returnDirectory="$run\A-return"
                  anchor="$run\A-anchor.json"; returnAnchor="$run\A-return-anchor.json"
                  pending="$root\acks\$key-A.pending.json"; ack="$root\acks\$key-A.ack.json"
                  handback="$root\acks\$key-A.handback-status.json" }
    } catch {
        $lease.Dispose()
        throw
    }
}
