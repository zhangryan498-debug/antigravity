# WS3 backup design r2 - in-memory string checks (synthetic inputs only).
# Reads only converged\design.md (r1) to prove the r1 deny literal is byte-exact.
# Opens no memory, journal or data-root file. Writes nothing. Prints counts only.
param([string]$R1Design = (Join-Path $PSScriptRoot 'design.md'))
$ErrorActionPreference = 'Stop'
$inv = [Globalization.CultureInfo]::InvariantCulture
$ids = @('1c521d70-a826-4de9-b19e-3bbefa47df0c','1d6f635d-6f51-4eb7-902f-e4ceb69b2bc8','30eb902a-f92e-4d35-a5ce-b55c7f87fbe7','4d6b4803-a9c5-492b-89db-6eb01d9d67f4','77a1b8ce-0ee8-4adc-82f4-2e49e062ec56','8a20bf1b-67ca-4475-bd3e-ed6643f416ce','ac3fa49e-acc1-4a45-9a0b-60d72f1a460e','b052091b-1f57-48ee-aab4-9d074f2efeb7','c4ad8ac4-3acb-4243-a70b-9833472ecda3','eab75551-a797-4a7c-9dea-54044e14714d')
$bot = '(?:' + ($ids -join '|') + ')'
$allowedFile = '^(?:team-memory\.json|workspaces/' + $bot + '/(?:MEMORY\.md|memory/(?:[^/]+/)*[^/]+\.md))\z'
$head = '(?i)(?:^|/)(?:\.|checkpoints(?:/|$)|skills(?:/|$)|providers(?:/|$)|hook-tokens(?:/|$)|memory-journal(?:/|$)|config\.json|bots\.json|sessions\.json|SOUL\.md|id_(?:rsa|dsa|ecdsa|ed25519))|credential|token|secret|passw(?:or)?d|passwd|passphrase|(?:api|private|access)[-_ ]?key|'
$tail = '|[\\:\x00-\x1f]|[ .](?:/|$)'
$denyR1 = $head + '\.(?:env|pem|key|pfx|p12|kdbx|jks|db|db-wal|db-shm)(?:[./]|$)' + $tail
$denyR2 = $head + '\.(?:env|pem|key|pfx|p12|kdbx|jks)(?:[./]|$)|\.db' + $tail
$r1Line = (Get-Content -LiteralPath $R1Design -Encoding UTF8 -TotalCount 69)[68]
$r1Lit = [regex]::Match($r1Line, "^\`$deny = '(.*)'\z").Groups[1].Value
"R1 deny literal byte-exact: " + ($r1Lit -ceq $denyR1)

function Test-Cand([string]$p, [string]$deny) { [regex]::IsMatch($p, $allowedFile) -and -not [regex]::IsMatch($p, $deny) }
$W = 'workspaces/c4ad8ac4-3acb-4243-a70b-9833472ecda3/memory'
$sets = [ordered]@{
  root    = @('x.db-journal', 'x.db3', 'x.db.1', 'x.sqlite.db2')
  note    = @("$W/x.db-journal.md", "$W/x.db3.md", "$W/y.db2.md")
  subdir  = @("$W/sub/x.db-journal.md", "$W/sub/x.db3.md", "$W/a.db/n.md")
  control = @("$W/normal.md", "$W/sub/normal.md", 'workspaces/c4ad8ac4-3acb-4243-a70b-9833472ecda3/MEMORY.md', 'team-memory.json')
}
foreach ($k in $sets.Keys) {
  $a1 = @($sets[$k] | Where-Object { Test-Cand $_ $denyR1 }).Count
  $a2 = @($sets[$k] | Where-Object { Test-Cand $_ $denyR2 }).Count
  "item1 $k n=$($sets[$k].Count) candidates r1=$a1 r2=$a2"
}
$named = @('config.json','config.json.bak.1','.env','.env.local','hook-tokens/x','providers/x','sessions.json','x.db','x.db-wal','x.db-shm','checkpoints/x','x.pem','id_ed25519','memory-journal/x')
$rootDenied = @($named | Where-Object { [regex]::IsMatch($_, $denyR2) }).Count
$inDenied = @($named | ForEach-Object { "$W/$_" + $(if ($_ -like '*.md') { '' } else { '.md' }) } | Where-Object { -not (Test-Cand $_ $denyR2) }).Count
"item1 named exclusions n=$($named.Count) denied-at-root r2=$rootDenied rejected-in-memory r2=$inDenied"

$gate = [ordered]@{
  K1 = '(?im)-----BEGIN[\x20]+(?:[A-Z0-9]+[\x20]+)*PRIVATE[\x20]+KEY-----'
  K2 = '(?im)\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[\w-]{30,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b'
  K3 = '(?im)\beyJ[\w-]{5,}\.eyJ[\w-]{5,}\.[\w-]{6,}'
  K4 = '(?im)\b(?:Bearer|Basic)[\t\x20]+(?=[A-Za-z0-9+/_=.-]*[0-9])[A-Za-z0-9+/_=.-]{16,}'
  K5 = '(?im)\b[a-z][a-z0-9+.-]*://[^/\s@:]+:[^/\s@]+@'
  K6 = '(?im)["'']?(?:[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|(?:access[_-]?|refresh[_-]?|auth[_-]?)?token|passw(?:or)?d|passwd|pwd|passphrase|private[_-]?key)["'']?[\t\x20]*[:=][\t\x20]*["'']?[A-Za-z0-9+/_-]{16,}'
  S1 = 'sk-[A-Za-z0-9_\-]{20,}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_\-]{35}|xox[baprs]-[A-Za-z0-9\-]{10,}'
  S2 = '-----BEGIN [A-Z ]*PRIVATE KEY-----'
  S3 = 'eyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}'
  S4 = '(?i)bearer\s+[A-Za-z0-9._\-]{20,}'
  S5 = '(?i)(api[_-]?key|secret|token|password|passwd|pwd)\s*["'']?\s*[:=]\s*["'']?[A-Za-z0-9+/_\-]{16,}'
}
$to = [TimeSpan]::FromSeconds(2)
function Get-Hits([string]$text, [string[]]$names) { $n = 0; foreach ($c in $names) { $n += [regex]::Matches($text, $gate[$c], [Text.RegularExpressions.RegexOptions]::None, $to).Count }; $n }
$r1Set = @('K1','K2','K3','K4','K5','K6'); $r2Set = @($gate.Keys)

$fname = ('s' + 'k-proj-') + ('Qx7' * 8)
$p = "$W/$fname.md"
$man = [ordered]@{ schema = 1; files = @([ordered]@{ path = $p; bytes = 16; sha256 = ('0' * 64) }) } | ConvertTo-Json -Depth 4 -Compress
"item2 path-rule candidate=" + [int](Test-Cand $p $denyR2) + " body-hits=" + (Get-Hits 'plain synthetic note body' $r2Set) + " path-hits=" + (Get-Hits $p $r2Set) + " manifest-hits=" + [int]((Get-Hits $man $r2Set) -gt 0)

$bearer = ('Bea' + 'rer ') + ('abcdefghij' * 3)
"item3 no-digit long bearer: S4=" + (Get-Hits $bearer @('S4')) + " r1-converged=" + (Get-Hits $bearer $r1Set) + " r2=" + [int]((Get-Hits $bearer $r2Set) -gt 0)
$pos = [ordered]@{
  K1 = '-----BEGIN ' + 'RSA PRIVATE' + ' KEY-----'
  K2 = ('A' + 'KIA') + 'ABCDEFGHIJKLMNOP'
  K3 = 'eyJ' + 'hbGciOi' + '.eyJ' + 'zdWIiOi' + '.' + 'abcdef123'
  K4 = ('Bas' + 'ic ') + 'dXNlcjpwYXNzd29yZDE2'
  K5 = 'https://' + 'user' + ':' + 'pw12' + '@' + 'example.invalid/'
  K6 = ('api' + '_key') + ' = ' + ('Zq9' * 6)
  S1 = ('s' + 'k-') + ('Ab3' * 8)
  S2 = '-----BEGIN ' + 'PRIVATE' + ' KEY-----'
  S3 = 'eyJ' + ('a' * 12) + '.eyJ' + ('b' * 12) + '.' + ('c' * 12)
  S4 = $bearer
  S5 = ('pass' + 'word') + '= ' + ('Zq9' * 6)
}
$own = @($pos.Keys | Where-Object { (Get-Hits $pos[$_] @($_)) -ge 1 }).Count
"item3 per-class synthetic positives detected by own class: $own of $($pos.Count)"
$prose = @(
  'Rotated the token budget for the copy run to 4000 tokens.',
  'The password field label stays as in the terminology table.',
  'Bearer of the bad news: slice 3 was rejected in round 1.',
  'api_key handling is described in providers.ts and never logged.',
  'Secret: none; the review found no credential in the diff.',
  'Use Basic authentication only on the mock server.',
  'Token Plan keys are not rejected as a category.',
  'See https://example.invalid/docs for the access key rotation guide.',
  'pwd: D:\work\antigravity\businesshub-studio',
  'The refresh token expires after 30 days according to the doc.')
"item3 own harmless prose proxy (not P2 originals): lines-hit r2=" + @($prose | Where-Object { (Get-Hits $_ $r2Set) -gt 0 }).Count + " of $($prose.Count)"

function Test-Below([int]$prev, [int]$cur) { (2 * $cur) -lt $prev }
"item4 threshold prev10/cur5 fail=" + (Test-Below 10 5) + " prev10/cur4 fail=" + (Test-Below 10 4)

function U([int]$y,[int]$mo,[int]$d,[int]$h,[int]$mi) { [datetime]::new($y,$mo,$d,$h,$mi,0,[DateTimeKind]::Utc) }
function Get-Prune([datetime[]]$created, [datetime]$now) {
  $best = @{}
  foreach ($c in $created) { if (($now - $c).TotalDays -gt 7) { $k = $c.ToString('yyyyMMdd', $inv); if (-not $best.ContainsKey($k) -or $c -gt $best[$k]) { $best[$k] = $c } } }
  @($created | Where-Object { $a = ($now - $_).TotalDays; ($a -gt 30) -or (($a -gt 7) -and ($best[$_.ToString('yyyyMMdd', $inv)] -ne $_)) })
}
$now = U 2026 12 31 12 0
$vs = @($now.AddDays(-7), $now.AddDays(-8).AddHours(-2), $now.AddDays(-8).AddHours(-1), $now.AddDays(-30), $now.AddDays(-31))
$del = Get-Prune $vs $now
"item6 boundaries 7/8a/8b/30/31 deleted=" + (($vs | ForEach-Object { [int]($del -contains $_) }) -join ',')
$v = @((U 2026 11 1 0 10), (U 2026 11 1 5 15)); $now2 = U 2026 12 2 6 15
$r1Left = @($v | Where-Object { ($now2 - $_).TotalDays -gt 30 }).Count
$newestAge = ($now2 - ($v | Sort-Object | Select-Object -Last 1)).TotalDays
$refresh = $newestAge -gt 29
$after = @($v + $now2); $left = $after | Where-Object { -not ((Get-Prune $after $now2) -contains $_) }
"item6 unchanged-31d: r1 over30-left=$r1Left r2 refresh=$refresh over30-left=" + @($left | Where-Object { ($now2 - $_).TotalDays -gt 30 }).Count + " kept=" + @($left).Count

$rxP = '^p-\d{8}T\d{6}Z-[0-9a-f]{16}\z'; $rxD = '^d-\d{8}T\d{6}Z-[0-9a-f]{16}\z'
$st = $now.ToString("yyyyMMdd'T'HHmmss'Z'", $inv); $rh = -join ((1..16) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })
$names = @("p-$st-$rh", "d-$st-$rh", [guid]::NewGuid().ToString('N'), $st, 'foo', "p-$st-$($rh.ToUpper())")
"item7 pending-match=" + (($names | ForEach-Object { [int][regex]::IsMatch($_, $rxP) }) -join ',') + " drill-match=" + (($names | ForEach-Object { [int][regex]::IsMatch($_, $rxD) }) -join ',')

function Resolve-Result($fail, [bool]$changed, [int]$gaps) {
  if ($fail -eq 'teamParse') { return '(3,0)' }; if ($fail -eq 'decode') { return '(8,0)' }
  $pub = [int]$changed; $code = if ($gaps -gt 0) { 6 } else { 0 }; "($code,$pub)"
}
"item8 " + ((Resolve-Result 'teamParse' $true 0), (Resolve-Result 'decode' $true 0), (Resolve-Result $null $false 1), (Resolve-Result $null $true 1) -join ' ')
