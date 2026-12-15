$ErrorActionPreference = 'Stop'
$script:count = 0
$script:failures = 0

function Assert-Source([string]$Name, [bool]$Condition) {
    $script:count++
    if ($Condition) { Write-Host "PASS: $Name" }
    else { $script:failures++; Write-Host "FAIL: $Name" }
}

$launcher = Join-Path (Split-Path $PSScriptRoot -Parent) 'start-businesshub.cmd'
$source = [IO.File]::ReadAllText($launcher)
# Normalize JavaScript string path escapes, separators, and array punctuation for token checks.
$tokens = $source -replace '\\\\', '/' -replace '\\', '/' -replace '[\x22\x27`,\[\]()]', ' '
$tokens = $tokens -replace '\s+', ' '

Assert-Source 'Node 22.5 minimum gate' ($source -match '(?is)(major\s*>\s*22.*major\s*===?\s*22.*minor\s*>=\s*5|22\.5\.0)')
Assert-Source 'server environment initialization' ($tokens -match '(?i)server/\.env' -and $tokens -match '(?i)server/\.env\.example')
foreach ($prefix in @('server', 'app')) {
    Assert-Source "$prefix npm ci" ($tokens -match "(?i)npm(?:\.cmd)?\s+--prefix\s+$prefix\s+ci\b")
}
Assert-Source 'server build' ($tokens -match '(?i)npm(?:\.cmd)?\s+--prefix\s+server\s+run\s+build\b')
Assert-Source 'API loopback and port' ($source -match '127\.0\.0\.1' -and $source -match '\b4180\b' -and $tokens -match '(?i)dist/index\.js')
Assert-Source 'Vite loopback port and strictPort' ($tokens -match '(?i)--host\s+127\.0\.0\.1\s+--port\s+4173\s+--strictPort')
Assert-Source 'repo-local TypeScript invocation' ($tokens -match '(?i)node(?:\.exe)?\s+(?:server|app)/node_modules/typescript/bin/tsc\s+-p\s+local-worker/tsconfig\.build\.json')
Assert-Source 'no bare TypeScript invocation' ($tokens -notmatch '(?i)(?:^|[;&|\s])tsc(?:\.cmd|\.exe)?\s+-p\b')

$identity = 'BH_LOCAL_WORKER_(?:ACCOUNT_ID|BOOTSTRAP_CODE|HOLDER_USER_ID)'
Assert-Source 'private identity identifiers present' (($source -match 'BH_LOCAL_WORKER_ACCOUNT_ID') -and ($source -match 'BH_LOCAL_WORKER_BOOTSTRAP_CODE') -and ($source -match 'BH_LOCAL_WORKER_HOLDER_USER_ID'))
# Static scans detect direct same-line leakage only; aliases and data flow require review and shim tests.
$lines = $source -split '\r?\n'
$envLeak = @($lines | Where-Object { $_ -match $identity -and $_ -match '(?i)(server[/\\]+\.env|writeFile|appendFile|>>?)' })
$argvLeak = @($lines | Where-Object { $_ -match $identity -and $_ -match '(?i)(argv|--(?:account|bootstrap|holder)|spawn(?:Sync)?\s*\([^\r\n]*\[)' })
Assert-Source 'no direct identity env-file write found' ($envLeak.Count -eq 0)
Assert-Source 'no direct identity argv use found' ($argvLeak.Count -eq 0)

# Load only the actual launcher functions. Exercise orchestration with fake process,
# HTTP, listener and console boundaries. Never invoke the batch or service entry point.
$payload = $source.Substring($source.IndexOf('# POWERSHELL' + ' BEGIN') + 18)
$entry = $payload.LastIndexOf('try { Invoke-Launcher }')
if ($entry -lt 1) { throw 'Missing launcher entry point.' }
. ([scriptblock]::Create($payload.Substring(0,$entry)))
Initialize-Native # Compile the native signatures only.
Assert-Source 'owned job adopts suspended child before resume' ($source -match '(?s)CreateProcess\(exe.*?0x604.*?Check\(AssignProcessToJobObject.*?Check\(ResumeThread')
Assert-Source 'cleanup targets owned groups and jobs' ($source -match 'GenerateConsoleCtrlEvent\(1, Pid\)' -and $source -match '0x2000' -and $source -match 'CloseHandle\(job\)')
Assert-Source 'terminal uses console-only output' ($source -match 'WriteConsole\(GetStdHandle\(-11\)' -and $source -match 'Terminal\("\$code' -and $source -match 'Press Ctrl\+C')
function Initialize-Native {}
function Test-FreePort($address,$port) {
    $script:steps.Add("port $address $port")
    if ($case -eq 'occupied') { throw 'occupied' }
}
function Initialize-Environment { $script:steps.Add('init') }
function Run-Owned($exe,$arguments) {
    $script:steps.Add("run $exe $arguments")
    $script:publicBlocks.Add((Get-ChildBlock @{}))
}
function Start-Owned($exe,$arguments,$directory,$extra) {
    $script:steps.Add("start $exe $arguments")
    $proc = [pscustomobject]@{ Pid=101+$script:started.Count; Exited=$false; Code=0 }
    $proc | Add-Member ScriptMethod Stop { $script:stopped.Add($this.Pid) }
    $script:started.Add($proc)
    if ($arguments -eq 'local-worker/dist/httpServer.js') {
        $script:workerBlock = Get-ChildBlock $extra
        $script:identity = $extra
        if ($case -eq 'early') { $proc.Exited=$true }
    } else { $script:publicBlocks.Add((Get-ChildBlock $extra)) }
    if ($arguments -like '*--strictPort') {
        $proc.Exited=$true
        if ($case -eq 'exitAtVite') { $script:started[0].Exited=$true }
    }
    return $proc
}
function Get-NetTCPConnection($LocalAddress,$LocalPort,$State) {
    if ($LocalAddress -cne $expectedAddress -or $LocalPort -ne $expectedPort -or $State -ne 'Listen') { throw 'listener mismatch' }
    [pscustomobject]@{OwningProcess=$(if ($case -eq 'foreign') { 909 } else { 101 })}
}
function Get-HealthResponse($address, $port, [byte[]]$request) {
    # Capture precisely the bytes and destination passed to the socket boundary.
    $script:urls.Add("$address|$port")
    $wire = [Text.Encoding]::ASCII.GetString($request)
    $script:requests.Add($wire)
    if ($case -eq 'timeout' -or ($case -eq 'retry' -and $requests.Count -eq 1)) { return $null }
    $status = 200
    $body = '{"protocolVersion":"q13c-r5"}'
    switch ($case) {
        '403' { $status=403 }
        'redirect' { $status=302 }
        'stale' { $body='{"protocolVersion":"q13c-r4"}' }
        'missing' { $body='{}' }
        'invalid' { $body='{' }
        'trailingComma' { $body='{"protocolVersion":"q13c-r5",}' }
        'wrongReportedFamily' { $body='{"protocolVersion":"q13c-r5","hostFamily":"ipv6"}' }
        'midProbeExit' { $script:started[0].Exited=$true }
        'array' { $body='{"protocolVersion":["q13c-r5"]}' }
        'case' { $body='{"ProtocolVersion":"q13c-r5"}' }
        'nulVersion' { $body='{"protocolVersion":"q13c-r5\u0000"}' }
        'softVersion' { $body='{"protocolVersion":"q13c-r5\u00ad"}' }
        'nulFamily' { $body='{"protocolVersion":"q13c-r5","hostFamily":"ipv4\u0000"}' }
        'familyMismatch' { if (!$wire.Contains("`r`nHost: [::1]:4181`r`n")) { $status=403 } }
        'hostMismatch' { if (!$wire.Contains("`r`nHost: 127.0.0.1:5000`r`n")) { $status=403 } }
    }
    "HTTP/1.0 $status Result`r`nConnection: close`r`n`r`n$body"
}
function Start-Sleep { param($Milliseconds) }
function Show-Code($code) { $script:terminal.Add($code) }

$previousAccount = $null
$previousCode = $null
foreach ($case in 'v4','v4cross','v6','v6cross','min','max','retry','timeout','occupied','reservedApi','reservedVite','low','high','nonDecimal','badHost','badOrigin','softHost','softOrigin','403','redirect','stale','missing','invalid','trailingComma','wrongReportedFamily','midProbeExit','array','case','nulVersion','softVersion','nulFamily','exitAtVite','early','foreign','familyMismatch','hostMismatch') {
    foreach ($list in 'steps','publicBlocks','urls','terminal') { Set-Variable $list ([Collections.Generic.List[string]]::new()) -Scope Script }
    $script:requests=[Collections.Generic.List[object]]::new()
    $script:started=[Collections.Generic.List[object]]::new()
    $script:stopped=[Collections.Generic.List[int]]::new()
    $script:identity=@{}
    $script:workerBlock=''
    $env:BH_LOCAL_WORKER_HOST=$null
    $env:BH_LOCAL_WORKER_PORT=$null
    $env:BH_LOCAL_WORKER_ORIGIN=$null
    $env:BH_LOCAL_WORKER_HOLDER_USER_ID=$null
    $env:BH_LOCAL_WORKER_ACCOUNT_ID='inherited-acct'
    $env:BH_LOCAL_WORKER_BOOTSTRAP_CODE='inherited-code'
    $expectedAddress='127.0.0.1'
    $expectedOrigin='http://127.0.0.1:4173'
    $expectedPort=4181
    if ($case -in 'v6','v6cross') { $expectedAddress='::1'; $env:BH_LOCAL_WORKER_HOST=$expectedAddress }
    if ($case -in 'v6','v4cross') { $expectedOrigin='http://[::1]:4173'; $env:BH_LOCAL_WORKER_ORIGIN=$expectedOrigin }
    if ($case -eq 'v4cross') { $env:BH_LOCAL_WORKER_HOLDER_USER_ID='designated-holder' }
    $ports=@{min='1024';max='65535';low='1023';high='65536';nonDecimal='1e4';reservedApi='4180';reservedVite='4173'}
    if ($ports.ContainsKey($case)) { $env:BH_LOCAL_WORKER_PORT=$ports[$case] }
    if ($case -in 'min','max') { $expectedPort=[int]$ports[$case] }
    if ($case -eq 'badHost') { $env:BH_LOCAL_WORKER_HOST='localhost' }
    if ($case -eq 'badOrigin') { $env:BH_LOCAL_WORKER_ORIGIN='http://localhost:4173' }
    if ($case -eq 'softHost') { $env:BH_LOCAL_WORKER_HOST='127.0.0.1'+[char]0xad }
    if ($case -eq 'softOrigin') { $env:BH_LOCAL_WORKER_ORIGIN=$expectedOrigin+[char]0xad }
    $success=$true
    try { Invoke-Launcher } catch { $success=$false }
    $valid=$case -in 'v4','v4cross','v6','v6cross','min','max','retry'
    Assert-Source "$case outcome" ($success -eq $valid)
    if ($case -in 'reservedApi','reservedVite','low','high','nonDecimal','badHost','badOrigin','softHost','softOrigin','occupied') {
        Assert-Source "$case preflight refusal" ($steps.Count -eq [int]($case -eq 'occupied') -and $started.Count -eq 0 -and $terminal.Count -eq 0)
        continue
    }
    $authority=if ($expectedAddress -eq '::1') { "[::1]:$expectedPort" } else { "127.0.0.1:$expectedPort" }
    $attempts = if ($case -eq 'timeout') { 50 } elseif ($case -eq 'retry') { 2 } else { 1 }
    if ($case -eq 'early') { Assert-Source 'early exit before HTTP' ($urls.Count -eq 0) }
    else {
        $expectedWire="GET /health HTTP/1.0`r`nHost: $authority`r`nOrigin: $expectedOrigin`r`nConnection: close`r`n`r`n"
        $badDest=@($urls | Where-Object { ![string]::Equals($_,"$expectedAddress|$expectedPort",[StringComparison]::Ordinal) })
        $badWire=@($requests | Where-Object { ![string]::Equals($_,$expectedWire,[StringComparison]::Ordinal) })
        Assert-Source "$case exact serialized request without fallback" ($urls.Count -eq $attempts -and $requests.Count -eq $attempts -and !$badDest.Count -and !$badWire.Count)
    }
    if ($case -eq 'exitAtVite') {
        Assert-Source 'late worker exit withholds code and cleans owned children in reverse order' ($started.Count -eq 3 -and ($stopped -join ',') -eq '103,102,101' -and $terminal.Count -eq 0)
        continue
    }
    if (!$valid) {
        Assert-Source "$case stops only owned worker and withholds code" ($started.Count -eq 1 -and ($stopped -join ',') -eq '101' -and $terminal.Count -eq 0)
        continue
    }
    Assert-Source "$case startup order" (($steps -join '|') -like "port $expectedAddress $expectedPort|run node.exe -e *|init|run cmd.exe *--prefix server ci *|run cmd.exe *--prefix app ci *|run cmd.exe *--prefix server run build|run node.exe server/node_modules/typescript/bin/tsc -p local-worker/tsconfig.build.json|start node.exe local-worker/dist/httpServer.js|start node.exe --env-file=.env dist/index.js|start cmd.exe *--strictPort")
    $account=$identity.BH_LOCAL_WORKER_ACCOUNT_ID
    $code=$identity.BH_LOCAL_WORKER_BOOTSTRAP_CODE
    Assert-Source "$case fresh canonical independent tokens" ($account -cmatch '^[A-Za-z0-9_-]{21}[AQgw]$' -and $code -cmatch '^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$' -and $previousCode -cne $code -and $previousAccount -cne $account)
    $previousCode=$code
    $previousAccount=$account
    $entries=$workerBlock.Split([char]0)
    Assert-Source "$case worker-only environment" ($entries -ccontains "BH_LOCAL_WORKER_ACCOUNT_ID=$account" -and $entries -ccontains "BH_LOCAL_WORKER_BOOTSTRAP_CODE=$code" -and ($publicBlocks -join '').ToUpperInvariant() -notmatch 'BH_LOCAL_WORKER_(ACCOUNT_ID|BOOTSTRAP_CODE|HOLDER_USER_ID)=' -and $workerBlock -notmatch 'inherited-(acct|code)')
    Assert-Source "$case holder designation" ($(if ($case -eq 'v4cross') { $entries -ccontains 'BH_LOCAL_WORKER_HOLDER_USER_ID=designated-holder' } else { $workerBlock -notmatch 'BH_LOCAL_WORKER_HOLDER_USER_ID=' }))
    $publicText=($steps -join '|')+($urls -join '|')
    Assert-Source "$case private output" ($terminal.Count -eq 1 -and $terminal[0] -ceq $code -and !$publicText.Contains($code) -and !$publicText.Contains($account) -and !$publicText.Contains('designated-holder'))
    Assert-Source "$case closes owned tree" (($stopped -join ',') -eq '103,102,101')
}

Write-Host "Assertions: $script:count; failures: $script:failures"
if ($script:failures -gt 0) { exit 1 }
