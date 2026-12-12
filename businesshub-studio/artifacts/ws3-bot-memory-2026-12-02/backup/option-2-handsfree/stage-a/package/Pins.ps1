# Windows PowerShell 5.1. Read-only provenance checks. Throws on uncertainty.
function Get-StageAPinDigests {
    @{
        probeSha256 = 'E2488D80AB94270BD138319133328C3D543EB3FB877460A0F471A23A0438394F'
        gateBlobSha256 = '937DD44704831B5B113B25D780B8489E88C7A677FA7BDD81BEB2426C2ED820F0'
        backupBlobSha256 = '4627E508A21C1C0FE7F7463E5685CC61737B5C7B9E2EC572659E3187BD6EBB81'
    }
}

function Get-StageAStreamDigest([IO.Stream]$Stream) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { [BitConverter]::ToString($sha.ComputeHash($Stream)).Replace('-', '') }
    finally { $sha.Dispose() }
}

function Open-StageAProbe {
    [IO.File]::OpenRead([IO.Path]::Combine($PSScriptRoot, 'ws3-readonly-probe-r3.ps1'))
}

function Get-StageAProbeDigest {
    $stream = Open-StageAProbe
    try { Get-StageAStreamDigest $stream } finally { $stream.Dispose() }
}

function Get-StageABlobDigest([ValidateSet('WS3-Gates.ps1','Backup-BotMemory.ps1')][string]$Name) {
    $object = '54804cc8305f159524a98ebb1ef261601b04d176:businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/' + $Name
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = 'C:\Program Files\Git\cmd\git.exe'
    $start.WorkingDirectory = 'D:\work\antigravity'
    $start.Arguments = '--no-replace-objects cat-file blob ' + $object
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    foreach ($key in @($start.EnvironmentVariables.Keys)) {
        if ($key -like 'GIT_*') { $start.EnvironmentVariables.Remove($key) }
    }
    $start.EnvironmentVariables['GIT_NO_LAZY_FETCH'] = '1'
    $process = Start-StageABlobReader $start
    try {
        $errors = $process.StandardError.ReadToEndAsync()
        $digest = Get-StageAStreamDigest $process.StandardOutput.BaseStream
        $process.WaitForExit()
        if ($process.ExitCode -ne 0 -or $errors.Result.Length -ne 0) { throw 'Git blob unavailable' }
        $digest
    } finally { $process.Dispose() }
}

function Start-StageABlobReader([Diagnostics.ProcessStartInfo]$Start) {
    [Diagnostics.Process]::Start($Start)
}

function Assert-StageALocalDirectory([string]$Path) {
    $volume = [IO.DriveInfo]::new([IO.Path]::GetPathRoot($Path))
    if ($volume.DriveType -ne 'Fixed' -or $volume.DriveFormat -ine 'NTFS') { throw 'Volume mismatch' }
    for ($dir = [IO.DirectoryInfo]::new($Path); $null -ne $dir; $dir = $dir.Parent) {
        $dir.Refresh()
        if (!$dir.Exists -or ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Directory mismatch' }
    }
}

function Get-StageAPlatform {
    foreach ($path in 'C:\Users\28030\.openmausbot','D:\omb-memory-backup','D:\work\antigravity',$PSScriptRoot) {
        Assert-StageALocalDirectory $path
    }
    $moduleRoot = 'C:\Windows\System32\WindowsPowerShell\v1.0\Modules'
    foreach ($name in 'Microsoft.PowerShell.Management','Microsoft.PowerShell.Utility','ScheduledTasks') {
        $expectedBase = [IO.Path]::Combine($moduleRoot, $name)
        Assert-StageALocalDirectory $expectedBase
        $modules = @(Microsoft.PowerShell.Core\Get-Module -Name $name)
        if ($modules.Count -eq 0) { $modules = @(Microsoft.PowerShell.Core\Get-Module -ListAvailable -Name $name) }
        if ($modules.Count -ne 1 -or $modules[0].ModuleBase -ine $expectedBase) { throw 'Module provenance mismatch' }
    }
    @{
        host = [Environment]::MachineName
        operator = [Security.Principal.WindowsIdentity]::GetCurrent().Name
        trustedLocalModules = $true
        fixedLocalNtfsRoots = $true
    }
}

function Assert-StageAPins {
    param([hashtable]$Receipt)
    $Platform = Get-StageAPlatform
    if ($Platform.host -isnot [string] -or $Platform.host -ine 'worker1' -or
        $Platform.operator -isnot [string] -or $Platform.operator -ine 'worker1\28030') { throw 'Host or operator mismatch' }
    foreach ($key in 'trustedLocalModules','fixedLocalNtfsRoots') {
        if ($Platform[$key] -isnot [bool] -or !$Platform[$key]) { throw "Unverified $key" }
    }
    $expected = Get-StageAPinDigests
    $actual = @{
        probeSha256 = Get-StageAProbeDigest
        gateBlobSha256 = Get-StageABlobDigest 'WS3-Gates.ps1'
        backupBlobSha256 = Get-StageABlobDigest 'Backup-BotMemory.ps1'
    }
    foreach ($key in $expected.Keys) {
        if ($actual[$key] -isnot [string] -or $actual[$key] -ine $expected[$key]) { throw "Raw mismatch: $key" }
    }
    if ($PSBoundParameters.ContainsKey('Receipt')) {
        if ($null -eq $Receipt -or $Receipt.exitCode -isnot [int] -or $Receipt.exitCode -ne 0 -or
            $Receipt.gateCommit -isnot [string] -or
            ![string]::Equals($Receipt.gateCommit, '54804cc8305f159524a98ebb1ef261601b04d176', [StringComparison]::Ordinal)) {
            throw 'Receipt exit or commit mismatch'
        }
        foreach ($key in $expected.Keys) {
            if ($Receipt[$key] -isnot [string] -or
                ![string]::Equals($Receipt[$key], $actual[$key], [StringComparison]::OrdinalIgnoreCase)) {
                throw "Receipt mismatch: $key"
            }
        }
    }
}
