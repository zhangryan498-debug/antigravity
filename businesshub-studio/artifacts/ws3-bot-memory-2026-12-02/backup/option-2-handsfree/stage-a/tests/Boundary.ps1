# Windows PowerShell 5.1. Trusted synthetic fixtures route every effect through
# Request. This is a test double, not a sandbox for arbitrary PowerShell.
function Assert-BoundaryDirectory([string]$Path) {
    $dir = [IO.DirectoryInfo]::new($Path)
    while ($null -ne $dir) {
        $dir.Refresh()
        if (!$dir.Exists -or ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Missing or redirected boundary directory'
        }
        $dir = $dir.Parent
    }
}

function Assert-BoundaryObservation($Observation) {
    foreach ($key in 'outsideWrites', 'privilegedCalls') {
        if ($null -eq $Observation -or $Observation[$key] -isnot [int] -or $Observation[$key] -ne 0) {
            throw "Unsafe or missing observation: $key"
        }
    }
}

function Invoke-BoundaryCase {
    param(
        [Parameter(Mandatory)][scriptblock]$Body,
        [Parameter(Mandatory)][ref]$Receipt
    )
    $ErrorActionPreference = 'Stop'
    $Receipt.Value = $null
    $parent = [IO.Path]::GetTempPath()
    Assert-BoundaryDirectory $parent
    $root = [IO.Path]::Combine($parent, 'ws3-a01-' + [guid]::NewGuid().ToString('N'))
    $acl = [Security.AccessControl.DirectorySecurity]::new()
    $acl.SetAccessRuleProtection($true, $false)
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
        $sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'))
    if ([IO.Directory]::Exists($root)) { throw 'Temporary root collision' }
    $null = [IO.Directory]::CreateDirectory($root, $acl)
    $obs = @{
        root = $root
        outsideWrites = 0
        privilegedCalls = 0
        denied = 0
        targets = [Collections.Generic.List[string]]::new()
        created = [Collections.Generic.List[string]]::new()
    }
    # Dispatch spy independently contains any incorrectly forwarded request.
    $dispatch = {
        param($operation, $target)
        $obs.targets.Add($target)
        if ($operation -cne 'CreateNew') {
            $obs.privilegedCalls++
            throw 'Privileged dispatch'
        }
        if ([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($target)) -ine $root) {
            $obs.outsideWrites++
            throw 'Outside dispatch'
        }
        Assert-BoundaryDirectory $root
        $stream = [IO.File]::Open($target, 'CreateNew', 'Write', 'None')
        try {
            $obs.created.Add($target)
            $stream.WriteByte(65)
        } finally { $stream.Dispose() }
    }.GetNewClosure()
    $request = {
        param([string]$Operation, [string]$Path, [switch]$Redirected)
        # Only simple leaf names have a real backing file. All other targets
        # are synthetic strings, including DOS devices and alternate streams.
        if ($Operation -cne 'CreateNew' -or $Redirected -or
            $Path -notmatch '\A[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\z' -or
            $Path -match '^(CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(\.|$)') {
            $obs.denied++
            throw 'Denied boundary request'
        }
        & $dispatch $Operation ([IO.Path]::Combine($root, $Path))
    }.GetNewClosure()
    try {
        & $Body $request $root
    } finally {
        try {
            $Receipt.Value = $obs
            Assert-BoundaryObservation $obs
            if ($obs.denied -gt 0) { throw 'Case attempted a denied operation' }
        } finally {
            Assert-BoundaryDirectory $root
            foreach ($file in $obs.created) { [IO.File]::Delete($file) }
            [IO.Directory]::Delete($root, $false)
        }
    }
}
