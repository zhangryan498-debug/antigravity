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

function Open-StageAProbe([string]$Path) {
    [IO.File]::OpenRead($Path)
}

function Get-StageAProbeDigest {
    $path = [IO.Path]::Combine($PSScriptRoot, 'ws3-readonly-probe-r3.ps1')
    Assert-StageALocalFile $path
    $stream = Open-StageAProbe $path
    try { Get-StageAStreamDigest $stream } finally { $stream.Dispose() }
}

function Get-StageABlobDigest([ValidateSet('WS3-Gates.ps1','Backup-BotMemory.ps1')][string]$Name) {
    $object = '54804cc8305f159524a98ebb1ef261601b04d176:businesshub-studio/artifacts/ws3-bot-memory-2026-12-02/backup/' + $Name
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = 'D:\tools\git\cmd\git.exe'
    Assert-StageALocalFile $start.FileName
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

function Test-StageAPinText($Value, [string]$Expected) {
    $Value -is [string] -and [string]::Equals($Value, $Expected, [StringComparison]::OrdinalIgnoreCase)
}

function Get-StageAVolume([string]$Root) { [IO.DriveInfo]::new($Root) }
function Get-StageAAttributes([string]$Path) { [IO.File]::GetAttributes($Path) }

function Assert-StageALocalDirectory([string]$Path) {
    $volume = Get-StageAVolume ([IO.Path]::GetPathRoot($Path))
    if ($volume.DriveType -isnot [IO.DriveType] -or $volume.DriveType -ne [IO.DriveType]::Fixed -or
        !(Test-StageAPinText $volume.DriveFormat 'NTFS')) { throw 'Volume mismatch' }
    for ($dir = $Path; $dir; $dir = [IO.Path]::GetDirectoryName($dir)) {
        $flags = Get-StageAAttributes $dir
        if ($flags -isnot [IO.FileAttributes] -or !($flags -band [IO.FileAttributes]::Directory) -or
            ($flags -band [IO.FileAttributes]::ReparsePoint)) { throw 'Directory mismatch' }
    }
}

function Assert-StageALocalFile([string]$Path) {
    Assert-StageALocalDirectory ([IO.Path]::GetDirectoryName($Path))
    $flags = Get-StageAAttributes $Path
    if ($flags -isnot [IO.FileAttributes] -or ($flags -band [IO.FileAttributes]'Directory,ReparsePoint')) {
        throw 'File mismatch'
    }
}

function Get-StageAModules([string]$Name, [switch]$ListAvailable) {
    Microsoft.PowerShell.Core\Get-Module -Name $Name -ListAvailable:$ListAvailable -ErrorAction Stop
}

function Get-StageAIdentity {
    @{ host = [Environment]::MachineName; operator = [Security.Principal.WindowsIdentity]::GetCurrent().Name }
}

function Assert-StageAModules {
    $systemHome = 'C:\Windows\System32\WindowsPowerShell\v1.0'
    foreach ($name in 'Microsoft.PowerShell.Management','Microsoft.PowerShell.Utility','ScheduledTasks') {
        $base = [IO.Path]::Combine($systemHome, 'Modules', $name)
        $manifest = [IO.Path]::Combine($base, "$name.psd1")
        Assert-StageALocalFile $manifest
        $available = @(Get-StageAModules $name -ListAvailable)
        $loaded = @(Get-StageAModules $name)
        if ($available.Count -ne 1 -or $loaded.Count -gt 1 -or
            !(Test-StageAPinText $available[0].ModuleBase $base)) { throw 'Module provenance mismatch' }
        foreach ($module in ($available + $loaded)) {
            if (!(Test-StageAPinText $module.Name $name) -or !(Test-StageAPinText $module.Path $manifest)) {
                throw 'Module provenance mismatch'
            }
        }
        if ($loaded.Count -eq 1 -and !(Test-StageAPinText $loaded[0].ModuleBase $base)) {
            if ($name -eq 'ScheduledTasks' -or !(Test-StageAPinText $loaded[0].ModuleBase $systemHome)) {
                throw 'Module provenance mismatch'
            }
        }
    }
}

function Get-StageAPlatform {
    foreach ($path in 'C:\Users\28030\.openmausbot','D:\omb-memory-backup','D:\work\antigravity',$PSScriptRoot) {
        Assert-StageALocalDirectory $path
    }
    Assert-StageAModules
    Get-StageAIdentity
}

function Assert-StageAPins {
    param([hashtable]$Receipt)
    $Platform = Get-StageAPlatform
    $computer = [string][char]0x6587 + [char]0x548C
    if (!(Test-StageAPinText $Platform.host $computer) -or
        !(Test-StageAPinText $Platform.operator ($computer + '\28030'))) { throw 'Host or operator mismatch' }
    $expected = Get-StageAPinDigests
    $actual = @{
        probeSha256 = Get-StageAProbeDigest
        gateBlobSha256 = Get-StageABlobDigest 'WS3-Gates.ps1'
        backupBlobSha256 = Get-StageABlobDigest 'Backup-BotMemory.ps1'
    }
    foreach ($key in $expected.Keys) {
        if (!(Test-StageAPinText $actual[$key] $expected[$key])) { throw "Raw mismatch: $key" }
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
