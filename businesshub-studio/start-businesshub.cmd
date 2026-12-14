@echo off
setlocal
cd /d "%~dp0" || exit /b 1
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$s=[IO.File]::ReadAllText((Join-Path (Get-Location) 'start-businesshub.cmd')); & ([scriptblock]::Create($s.Substring($s.IndexOf('# POWERSHELL' + ' BEGIN') + 18)))"
exit /b %errorlevel%
# POWERSHELL BEGIN
$ErrorActionPreference = 'Stop'

function Initialize-Native {
    Add-Type -Namespace BusinessHub -Name Owned -MemberDefinition @'
[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
struct Basic {
    public long processTime, jobTime;
    public uint flags;
    public UIntPtr minWorking, maxWorking;
    public uint active;
    public UIntPtr affinity;
    public uint priority, scheduling;
}
[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
struct Limits {
    public Basic basic;
    public ulong readOps, writeOps, otherOps, readBytes, writeBytes, otherBytes;
    public UIntPtr processMemory, jobMemory, peakProcess, peakJob;
}
[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
struct Startup {
    public uint size;
    public IntPtr reserved, desktop, title;
    public uint x, y, width, height, columns, rows, fill, flags;
    public ushort show, reservedLength;
    public IntPtr reservedBytes, input, output, error;
}
[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
struct Child { public IntPtr process, thread; public uint pid, tid; }

[DllImport("kernel32", SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr attrs, string name);
[DllImport("kernel32", SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref Limits limits, uint size);
[DllImport("kernel32", SetLastError=true, CharSet=CharSet.Unicode)] static extern bool CreateProcess(string file, System.Text.StringBuilder args, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string cwd, ref Startup startup, out Child child);
[DllImport("kernel32", SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr child);
[DllImport("kernel32", SetLastError=true)] static extern uint ResumeThread(IntPtr thread);
[DllImport("kernel32")] static extern bool TerminateProcess(IntPtr process, uint code);
[DllImport("kernel32")] static extern bool CloseHandle(IntPtr handle);
[DllImport("kernel32")] static extern uint WaitForSingleObject(IntPtr handle, uint ms);
[DllImport("kernel32")] static extern bool GetExitCodeProcess(IntPtr handle, out uint code);
[DllImport("kernel32")] static extern bool GenerateConsoleCtrlEvent(uint signal, uint group);
[DllImport("kernel32")] static extern IntPtr GetStdHandle(int id);
[DllImport("kernel32", CharSet=CharSet.Unicode)] static extern bool WriteConsole(IntPtr output, string message, uint length, out uint written, IntPtr reserved);
public static void Terminal(string message) {
    uint written;
    if (!WriteConsole(GetStdHandle(-11), message, (uint)message.Length, out written, IntPtr.Zero) || written != message.Length)
        throw new InvalidOperationException("Local console required.");
}
static readonly System.Collections.Generic.HashSet<Owned> active = new System.Collections.Generic.HashSet<Owned>();
delegate bool ConsoleHandler(uint signal);
static readonly ConsoleHandler handler = HandleConsoleClose;
[DllImport("kernel32")] static extern bool SetConsoleCtrlHandler(ConsoleHandler callback, bool add);
static Owned() { Check(SetConsoleCtrlHandler(handler, true)); }
static bool HandleConsoleClose(uint signal) {
    // Ctrl+C is handled by PowerShell finally. Close/logoff/shutdown may bypass it.
    if (signal < 2) return false;
    lock (active) { foreach (var child in new System.Collections.Generic.List<Owned>(active)) child.Stop(); }
    return false;
}
IntPtr job, process;
public uint Pid { get; private set; }
public bool Exited { get { return WaitForSingleObject(process, 0) == 0; } }
public uint Code { get { uint code; Check(GetExitCodeProcess(process, out code)); return code; } }
static void Check(bool ok) { if (!ok) throw new System.ComponentModel.Win32Exception(); }
public static Owned Start(string exe, string args, string cwd, string block) {
    var owned = new Owned();
    var limits = new Limits();
    limits.basic.flags = 0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    var startup = new Startup();
    startup.size = (uint)Marshal.SizeOf(startup);
    var child = new Child();
    var env = Marshal.StringToHGlobalUni(block);
    try {
        owned.job = CreateJobObject(IntPtr.Zero, null);
        Check(owned.job != IntPtr.Zero);
        Check(SetInformationJobObject(owned.job, 9, ref limits, (uint)Marshal.SizeOf(limits)));
        // Suspended, new process group, Unicode environment. Adopt before executing any child code.
        Check(CreateProcess(exe, new System.Text.StringBuilder("\"" + exe + "\" " + args), IntPtr.Zero, IntPtr.Zero, false, 0x604, env, cwd, ref startup, out child));
        owned.process = child.process;
        owned.Pid = child.pid;
        Check(AssignProcessToJobObject(owned.job, child.process));
        Check(ResumeThread(child.thread) != uint.MaxValue);
        lock (active) active.Add(owned);
        return owned;
    } catch {
        if (child.process != IntPtr.Zero) TerminateProcess(child.process, 1);
        owned.CloseHandles();
        throw;
    } finally {
        if (child.thread != IntPtr.Zero) CloseHandle(child.thread);
        Marshal.FreeHGlobal(env);
    }
}
void CloseHandles() {
    if (job != IntPtr.Zero) { CloseHandle(job); job = IntPtr.Zero; }
    if (process != IntPtr.Zero) { CloseHandle(process); process = IntPtr.Zero; }
}
public void Stop() {
    lock (active) {
    try {
        if (process != IntPtr.Zero && !Exited && GenerateConsoleCtrlEvent(1, Pid))
            WaitForSingleObject(process, 1500);
    } finally { CloseHandles(); active.Remove(this); }
    }
}
'@
}

function Get-ChildBlock($extra) {
    $environment = [Collections.Generic.SortedDictionary[string,string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($entry in [Environment]::GetEnvironmentVariables().GetEnumerator()) {
        $environment[$entry.Key] = $entry.Value
    }
    foreach ($key in $extra.Keys) { $environment[$key] = $extra[$key] }
    $block = ($environment.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join [char]0
    $block + [char]0 + [char]0
}

function Start-Owned($exe, $arguments, $directory, $extra) {
    $block = Get-ChildBlock $extra
    $path = (Get-Command $exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
    [BusinessHub.Owned]::Start($path, $arguments, (Resolve-Path $directory).Path, $block)
}

function Run-Owned($exe, $arguments) {
    $child = Start-Owned $exe $arguments '.' @{}
    try {
        while (!$child.Exited) { Start-Sleep -Milliseconds 100 }
        if ($child.Code -ne 0) { throw 'Setup command failed.' }
    } finally { $child.Stop() }
}

function Test-FreePort($address, $port) {
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Parse($address), $port)
    $listener.ExclusiveAddressUse = $true
    try { $listener.Start() } finally { $listener.Stop() }
}

function New-Opaque($length) {
    $bytes = [byte[]]::new($length)
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
}

# HttpWebRequest expands IPv6 in Host on .NET Framework. Send the literal header
# bytes to the validated IP, with HTTP/1.0 close framing and no proxy or redirects.
function Get-HealthResponse($address, $port, [byte[]]$request) {
    $ip = [Net.IPAddress]::Parse($address)
    $client = [Net.Sockets.TcpClient]::new($ip.AddressFamily)
    try {
        try { $client.Connect($ip, $port) }
        catch [Net.Sockets.SocketException] {
            if ($_.Exception.GetBaseException().SocketErrorCode -eq 'ConnectionRefused') { return $null }
            throw
        }
        $stream = $client.GetStream()
        $stream.WriteTimeout = 500
        $stream.Write($request, 0, $request.Length)
        $clock = [Diagnostics.Stopwatch]::StartNew()
        $bytes = [byte[]]::new(16385)
        $count = 0
        do {
            $remaining = 500 - $clock.ElapsedMilliseconds
            if ($remaining -le 0) { throw 'Health response timed out.' }
            $stream.ReadTimeout = $remaining
            $read = $stream.Read($bytes, $count, $bytes.Length - $count)
            $count += $read
            if ($count -eq $bytes.Length) { throw 'Health response too large.' }
        } while ($read -gt 0)
        [Text.UTF8Encoding]::new($false,$true).GetString($bytes,0,$count)
    } finally { $client.Dispose() }
}

function Read-Health($address, $port, $authority, $origin) {
    $request = "GET /health HTTP/1.0`r`nHost: $authority`r`nOrigin: $origin`r`nConnection: close`r`n`r`n"
    $response = Get-HealthResponse $address $port ([Text.Encoding]::ASCII.GetBytes($request))
    if ($null -eq $response) { return $null }
    $parts = $response -split "\r\n\r\n", 2
    if ($parts.Count -ne 2 -or $parts[0] -cnotmatch '\AHTTP/1\.[01] 200(?: [^\r\n]*)?(?:\r\n|\z)' -or
        $parts[1].Length -gt 8192) { throw 'Health response rejected.' }
    $parts[1]
}

function Wait-Worker($worker, $address, $port, $origin) {
    $authority = if ([string]::Equals($address,'::1',[StringComparison]::Ordinal)) { "[::1]:$port" } else { "127.0.0.1:$port" }
    for ($i = 0; $i -lt 50; $i++) {
        if ($worker.Exited) { throw 'Worker exited.' }
        $body = Read-Health $address $port $authority $origin
        if ($null -ne $body) {
            $health = [Windows.Data.Json.JsonObject,Windows.Data.Json,ContentType=WindowsRuntime]::Parse($body)
            $family = if ([string]::Equals($address,'::1',[StringComparison]::Ordinal)) { 'ipv6' } else { 'ipv4' }
            if (![string]::Equals($health.GetNamedString('protocolVersion'),'q13c-r5',[StringComparison]::Ordinal) -or
                ($health.ContainsKey('hostFamily') -and ![string]::Equals($health.GetNamedString('hostFamily'),$family,[StringComparison]::Ordinal)) -or
                $worker.Exited) { throw 'Worker health rejected.' }
            $socket = @(Get-NetTCPConnection -LocalAddress $address -LocalPort $port -State Listen -ErrorAction Stop)
            if ($socket.Count -ne 1 -or $socket[0].OwningProcess -ne $worker.Pid -or $worker.Exited) {
                throw 'Worker listener ownership mismatch.'
            }
            return
        }
        Start-Sleep -Milliseconds 100
    }
    throw 'Worker readiness timed out.'
}

function Initialize-Environment {
    if (![IO.File]::Exists('server/.env')) { [IO.File]::Copy('server/.env.example', 'server/.env') }
}

function Show-Code($code) { [BusinessHub.Owned]::Terminal("$code`r`nPress Ctrl+C to stop BusinessHub.`r`n") }

function Invoke-Launcher {
    $address = $env:BH_LOCAL_WORKER_HOST
    $origin = $env:BH_LOCAL_WORKER_ORIGIN
    $portText = $env:BH_LOCAL_WORKER_PORT
    if ($null -eq $address) { $address = '127.0.0.1' }
    if ($null -eq $origin) { $origin = 'http://127.0.0.1:4173' }
    if ($null -eq $portText) { $portText = '4181' }
    if (!(('127.0.0.1','::1').Contains($address)) -or !(('http://127.0.0.1:4173','http://[::1]:4173').Contains($origin)) -or
        $portText -cnotmatch '\A[1-9][0-9]{3,4}\z' -or [int]$portText -lt 1024 -or [int]$portText -gt 65535 -or
        [int]$portText -in 4173,4180) { throw 'Invalid worker configuration.' }

    $holder = $env:BH_LOCAL_WORKER_HOLDER_USER_ID
    foreach ($key in 'BH_LOCAL_WORKER_ACCOUNT_ID','BH_LOCAL_WORKER_BOOTSTRAP_CODE','BH_LOCAL_WORKER_HOLDER_USER_ID') {
        [Environment]::SetEnvironmentVariable($key, $null, 'Process')
    }
    Test-FreePort $address ([int]$portText)
    Initialize-Native
    Run-Owned node.exe '-e "const [major, minor] = process.versions.node.split(''.'').map(Number); process.exit(major > 22 || (major === 22 && minor >= 5) ? 0 : 1)"'
    Initialize-Environment
    Run-Owned cmd.exe '/d /c npm.cmd --prefix server ci --ignore-scripts --no-audit'
    Run-Owned cmd.exe '/d /c npm.cmd --prefix app ci --ignore-scripts --no-audit'
    Run-Owned cmd.exe '/d /c npm.cmd --prefix server run build'
    Run-Owned node.exe 'server/node_modules/typescript/bin/tsc -p local-worker/tsconfig.build.json'

    $owned = [Collections.Generic.List[object]]::new()
    try {
        $workerEnv = @{
            BH_LOCAL_WORKER_ACCOUNT_ID = New-Opaque 16
            BH_LOCAL_WORKER_BOOTSTRAP_CODE = New-Opaque 32
        }
        if ($null -ne $holder) { $workerEnv.BH_LOCAL_WORKER_HOLDER_USER_ID = $holder }
        $worker = Start-Owned node.exe 'local-worker/dist/httpServer.js' '.' $workerEnv
        $owned.Add($worker)
        Wait-Worker $worker $address ([int]$portText) $origin
        $api = Start-Owned node.exe '--env-file=.env dist/index.js' 'server' @{ HOST='127.0.0.1'; PORT='4180' }
        $owned.Add($api)
        $vite = Start-Owned cmd.exe '/d /c npm.cmd --prefix app run dev -- --host 127.0.0.1 --port 4173 --strictPort' '.' @{}
        $owned.Add($vite)
        if ($worker.Exited) { throw 'Worker exited before code display.' }
        Show-Code $workerEnv.BH_LOCAL_WORKER_BOOTSTRAP_CODE
        while (!$worker.Exited -and !$api.Exited -and !$vite.Exited) { Start-Sleep -Milliseconds 200 }
        if ($worker.Exited -or $api.Exited -or $vite.Code -ne 0) { throw 'BusinessHub service exited.' }
    } finally {
        for ($i = $owned.Count - 1; $i -ge 0; $i--) { $owned[$i].Stop() }
    }
}

try { Invoke-Launcher } catch { [Console]::Error.WriteLine('BusinessHub startup or runtime check failed.'); exit 1 }
