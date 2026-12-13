# Bind only the kernel operations used here. Reflection.Emit keeps Windows
# PowerShell 5.1 from creating compiler files outside the evidence boundary.
function Get-StageAEvidenceNativeType {
    $existing = 'WS3.StageAEvidenceNative' -as [type]
    if ($existing) { return $existing }
    $assembly = [AppDomain]::CurrentDomain.DefineDynamicAssembly(
        [Reflection.AssemblyName]::new('WS3.StageAEvidence'), 'Run')
    $type = $assembly.DefineDynamicModule('Native').DefineType('WS3.StageAEvidenceNative','Public,Sealed,Abstract')
    $handle = [Microsoft.Win32.SafeHandles.SafeFileHandle]
    foreach ($spec in @(
        @{ name='CreateFileW'; result=$handle; args=[type[]]@([string],[uint32],[uint32],[IntPtr],[uint32],[uint32],[IntPtr]) }
        @{ name='GetFinalPathNameByHandleW'; result=[uint32]; args=[type[]]@($handle,[Text.StringBuilder],[uint32],[uint32]) }
        @{ name='GetFileInformationByHandleEx'; result=[bool]; args=[type[]]@($handle,[int],[IntPtr],[uint32]) }
        @{ name='GetSecurityInfo'; dll='advapi32.dll'; result=[uint32]; args=[type[]]@($handle,[int],[uint32],[IntPtr],[IntPtr],[IntPtr],[IntPtr],[IntPtr].MakeByRefType()) }
        @{ name='GetSecurityDescriptorLength'; dll='advapi32.dll'; result=[uint32]; args=[type[]]@([IntPtr]) }
        @{ name='LocalFree'; result=[IntPtr]; args=[type[]]@([IntPtr]) }
        @{ name='CreateDirectoryW'; result=[bool]; args=[type[]]@([string],[IntPtr]) }
    )) {
        $dll = 'kernel32.dll'
        if ($spec.dll) { $dll = $spec.dll }
        $method = $type.DefinePInvokeMethod($spec.name,$dll,'Public,Static,PinvokeImpl',
            'Standard',$spec.result,$spec.args,'Winapi','Unicode')
        $method.SetImplementationFlags($method.GetMethodImplementationFlags() -bor [Reflection.MethodImplAttributes]::PreserveSig)
    }
    return $type.CreateType()
}

function Assert-StageAEvidenceTarget($Path) {
    if ($Path -isnot [string] -or $Path -cnotmatch '\AD:\\WS3-Evidence\\[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9_-]{1,128}(?:\\A(?:-return)?)?\z') {
        throw 'Unexpected evidence creation target'
    }
}

function Invoke-StageAEvidenceCreate($Path, $Security, $AllowedSids) {
    Assert-StageAEvidenceTarget $Path
    $account = [Security.Principal.NTAccount]::new([Environment]::MachineName, '28030')
    $operator = $account.Translate([Security.Principal.SecurityIdentifier])
    $trusted = $operator.Value,'S-1-5-18','S-1-5-32-544'
    if ([Security.Principal.WindowsIdentity]::GetCurrent().User -ne $operator -or
        ![string]::Equals(($AllowedSids -join '|'),($trusted -join '|'),[StringComparison]::Ordinal)) {
        throw 'Unexpected evidence operator'
    }
    Assert-StageAEvidenceRecord $Path $trusted (ConvertTo-StageAEvidenceRecord $Path $Security)
    $native = Get-StageAEvidenceNativeType
    $handles = [Collections.Generic.List[Microsoft.Win32.SafeHandles.SafeFileHandle]]::new()
    $blob = [IntPtr]::Zero
    $attributes = [IntPtr]::Zero
    $tagInfo = [Runtime.InteropServices.Marshal]::AllocHGlobal(8)
    try {
        # Pin every ancestor against write/delete opens. Use its volume GUID
        # path for the next open, so drive-letter remapping cannot redirect it.
        $parts = $Path.Substring(3).Split('\')
        $parent = 'D:\'
        for ($i = 0; $i -lt $parts.Count; $i++) {
            # READ_CONTROL | READ_ATTRIBUTES, share read only, OPEN_EXISTING, BACKUP_SEMANTICS | OPEN_REPARSE_POINT.
            $h = $native::CreateFileW($parent,0x20080,1,[IntPtr]::Zero,3,0x02200000,[IntPtr]::Zero)
            $handles.Add($h)
            if ($h.IsInvalid) { throw 'Cannot pin evidence parent' }
            $name = [Text.StringBuilder]::new(1024)
            $length = $native::GetFinalPathNameByHandleW($h,$name,1024,1)
            if (!$length -or $length -ge 1024) { throw 'Unverified final parent path' }
            $final = $name.ToString()
            if ($i -eq 0) {
                if ($final -inotmatch '\A\\\\\?\\Volume\{[0-9a-f-]{36}\}\\\z') { throw 'Redirected volume root' }
                $volumeRoot = $final
            } elseif (![string]::Equals($parent,$final,[StringComparison]::OrdinalIgnoreCase)) {
                throw 'Redirected evidence ancestor'
            }
            # FILE_ATTRIBUTE_TAG_INFO on the pinned handle, including the volume root.
            if (!$native::GetFileInformationByHandleEx($h,9,$tagInfo,8)) { throw 'Unreadable pinned ancestor' }
            $flags = [IO.FileAttributes][Runtime.InteropServices.Marshal]::ReadInt32($tagInfo)
            if (!($flags -band [IO.FileAttributes]::Directory) -or ($flags -band [IO.FileAttributes]::ReparsePoint)) {
                throw 'Unsafe pinned ancestor'
            }
            if ($i -gt 0) {
                $sd = [IntPtr]::Zero
                try {
                    $zero = [IntPtr]::Zero
                    # SE_FILE_OBJECT, OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION.
                    if ($native::GetSecurityInfo($h,1,5,$zero,$zero,$zero,$zero,[ref]$sd) -ne 0 -or $sd -eq $zero) {
                        throw 'Unreadable pinned parent security'
                    }
                    $length = $native::GetSecurityDescriptorLength($sd)
                    if (!$length -or $length -gt 1048576) { throw 'Invalid pinned parent security' }
                    $bytes = [byte[]]::new($length)
                    [Runtime.InteropServices.Marshal]::Copy($sd,$bytes,0,$length)
                    $acl = [Security.AccessControl.DirectorySecurity]::new()
                    $acl.SetSecurityDescriptorBinaryForm($bytes)
                    $record = ConvertTo-StageAEvidenceRecord $final $acl
                    Assert-StageAEvidenceRecord $final $AllowedSids $record
                } finally {
                    if ($sd -ne [IntPtr]::Zero) { $null = $native::LocalFree($sd) }
                }
            }
            $parent = $volumeRoot + ($parts[0..$i] -join '\')
        }

        $bytes = $Security.GetSecurityDescriptorBinaryForm()
        $blob = [Runtime.InteropServices.Marshal]::AllocHGlobal($bytes.Length)
        [Runtime.InteropServices.Marshal]::Copy($bytes,0,$blob,$bytes.Length)
        # SECURITY_ATTRIBUTES contains DWORD length, aligned pointer, BOOL inherit.
        $size = 3 * [IntPtr]::Size
        $attributes = [Runtime.InteropServices.Marshal]::AllocHGlobal($size)
        [Runtime.InteropServices.Marshal]::WriteInt32($attributes,$size)
        [Runtime.InteropServices.Marshal]::WriteIntPtr($attributes,[IntPtr]::Size,$blob)
        [Runtime.InteropServices.Marshal]::WriteInt32($attributes,2 * [IntPtr]::Size,0)
        if (!$native::CreateDirectoryW($parent,$attributes)) { throw 'Exclusive protected creation failed' }
    } finally {
        [Runtime.InteropServices.Marshal]::FreeHGlobal($tagInfo)
        [Runtime.InteropServices.Marshal]::FreeHGlobal($attributes)
        [Runtime.InteropServices.Marshal]::FreeHGlobal($blob)
        foreach ($h in $handles) { $h.Dispose() }
    }
}

function New-StageAEvidenceDirectory($Path, $AllowedSids) {
    Assert-StageAEvidenceTarget $Path
    Assert-StageAEvidenceDirectory ([IO.Path]::GetDirectoryName($Path)) $AllowedSids
    $security = [Security.AccessControl.DirectorySecurity]::new()
    $security.SetOwner([Security.Principal.SecurityIdentifier]::new($AllowedSids[0]))
    $security.SetAccessRuleProtection($true,$false)
    foreach ($value in $AllowedSids) {
        $sid = [Security.Principal.SecurityIdentifier]::new($value)
        $security.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
            $sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
    }
    Invoke-StageAEvidenceCreate $Path $security $AllowedSids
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
    ConvertTo-StageAEvidenceRecord $dir.FullName ($dir.GetAccessControl())
}

function ConvertTo-StageAEvidenceRecord($Path, $acl) {
    $sidType = [Security.Principal.SecurityIdentifier]
    $descriptor = [Security.AccessControl.RawSecurityDescriptor]::new($acl.GetSecurityDescriptorBinaryForm(),0)
    if ($null -eq $descriptor.DiscretionaryAcl) { throw 'Missing evidence DACL' }
    $sids = foreach ($ace in $descriptor.DiscretionaryAcl) {
        if ($ace.AceType -ne 'AccessAllowed' -or $ace.IsInherited) { throw 'Unexpected evidence ACE' }
        $ace.SecurityIdentifier.Value
    }
    @{ path=$Path; safeAncestry=$true; protected=$acl.AreAccessRulesProtected
       owner=$acl.GetOwner($sidType).Value; trustees=@($sids) }
}

function Assert-StageAEvidenceDirectory($Path, $AllowedSids) {
    Assert-StageAEvidenceRecord $Path $AllowedSids (Read-StageAEvidenceDirectory $Path)
}

function Assert-StageAEvidenceRecord($Path, $AllowedSids, $record) {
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
