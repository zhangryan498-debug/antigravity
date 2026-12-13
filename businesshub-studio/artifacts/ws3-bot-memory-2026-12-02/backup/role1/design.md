# WS3 机器人记忆备份设计 · Role 1 独立稿 r1

依据 `decisions-ryan-2026-12-02-r3.md` 的 D3。交付给 He 作下一轮交叉评审。本轮只清点源目录元数据；下文的备份、演练、清理与调度均为拟议操作。启用条件是 Role 1 与 Role 2 对同一修订均给出 `APPROVED`。

## 1. 备份范围与清点依据

源根固定为 `C:\Users\28030\.openmausbot`。清点得到的 10 个工作区 ID 与本项目名单逐一相符，包含 He、Role 1、Role 2。下列 `<id>` 仅代表第 2 节列出的这 10 个值。新增或更换 ID 须重新核对。表中路径均相对此根。

| 候选 | 决定 | 本机清点与理由 |
|---|---|---|
| `workspaces\<id>\MEMORY.md` | 纳入 | 10 份，覆盖各机器人的常驻记忆。 |
| `workspaces\<id>\memory\` 下任意深度的普通 `*.md` 文件 | 纳入 | 10 个记忆目录，共 24 份 Markdown，清点时未见其他扩展名。包含根层主题笔记、每日记录和会话笔记；有 10 个 `log`、2 个 `threads` 子目录。新出现的未知格式计数报错并复核范围。 |
| `team-memory.json` | 纳入 | 根目录中单个团队记忆文件。两次按名称、长度清点分别为 11,817 和 13,689 字节。整文件按同一版本保存；清点未读取其内容。 |
| `bots\<id>\SOUL.md`、`bots.json`、`section-contexts.json` | 排除 | 10 份角色指令镜像；后两项为机器人配置和团队说明。恢复记忆无需覆盖这些设置。 |
| `workspaces\<id>\skills\`、`skills-library\`、`skill-state\` | 排除 | 清点到 1 个工作区技能目录及两项全局目录。可执行技能、库与导入状态不属于记忆文档。 |
| `memory-journal\`、`memory-upkeep.json`、`bots\<id>\history.ndjson` | 排除 | 清点到 10 份根日志目录内的 NDJSON、1 个维护文件和 10 份历史记录。备份目标是当前记忆。额外保留历史可能带回已移除的材料。 |
| `task-workspaces\`、`checkpoints\`、数据库、凭据及其他根项 | 排除 | 任务附件、检查点、会话及运行状态超出记忆恢复范围。会话记忆按上面的 `memory\threads\` 规则收录。 |

2026-12-02 执行的 Windows PowerShell 清点命令如下。只取目录项、大小和计数。`24` 是当次清点值，实际备份每次生成自己的清单。

```powershell
$ErrorActionPreference = 'Stop'
$r = 'C:\Users\28030\.openmausbot'
Get-ChildItem -LiteralPath $r -Force -Name | Sort-Object
$ordinary = { -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) }
$w = @(Get-ChildItem -LiteralPath "$r\workspaces" -Directory -Force | Where-Object $ordinary)
$roots = @($w | ForEach-Object { Get-ChildItem -LiteralPath $_.FullName -Force })
$roots | Where-Object { $_.Name -in 'MEMORY.md','memory','skills','SOUL.md' } | Group-Object Name | Select-Object Name,Count | Format-Table -AutoSize
$m = @($roots | Where-Object { $_.Name -eq 'memory' -and $_.PSIsContainer } | Where-Object $ordinary)
$q = [Collections.Generic.Queue[string]]::new()
foreach ($dir in $m) { $q.Enqueue($dir.FullName) }
$files = @(while ($q.Count) { foreach ($f in (Get-ChildItem -LiteralPath $q.Dequeue() -Force)) { if ($f.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }; if ($f.PSIsContainer) { $q.Enqueue($f.FullName) } else { $f } } })
$files | Group-Object Extension | Select-Object Name,Count | Format-Table -AutoSize
"workspaces=$($w.Count)"
"daily_log_dirs=$(@($m | ForEach-Object { Get-ChildItem -LiteralPath $_.FullName -Directory -Force } | Where-Object Name -eq 'log').Count)"
"soul_mirrors=$(@(Get-ChildItem -Path "$r\bots\*\SOUL.md" -File -Force).Count)"
Get-ChildItem -LiteralPath "$r\memory-journal" -Force | Group-Object Extension,PSIsContainer | Select-Object Name,Count | Format-Table -AutoSize
```

```powershell
Get-ChildItem -LiteralPath "$r\workspaces" -Directory -Force | Select-Object -ExpandProperty Name
Get-ChildItem -Path "$r\workspaces\*\memory\*" -Force | Where-Object PSIsContainer | Group-Object Name | Select-Object Name,Count | Format-Table -AutoSize
Get-ChildItem -Path "$r\bots\*" -Directory -Force | Where-Object { -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) } | ForEach-Object { Get-ChildItem -LiteralPath $_.FullName -Force } | Group-Object Name | Select-Object Name,Count | Format-Table -AutoSize
Get-Item -LiteralPath "$r\team-memory.json" | Select-Object Name,Length,Attributes | Format-Table -AutoSize
$PSVersionTable.PSVersion.ToString()
```

首次长度来自以下独立清点。递归统计跳过重解析点。

```powershell
$root = 'C:\Users\28030\.openmausbot'
Get-ChildItem -LiteralPath $root -Force | Where-Object Name -Match 'workspaces|memory|team|section|bots|config|checkpoint|skill|credential|token|^\.env' | Select-Object Name,Length,Attributes
```

## 2. 永久排除与敏感值门禁

仅接受白名单内的普通文件默认数据流。逐级拒绝重解析点、绝对路径、穿越、备用数据流路径和重复相对路径。所有层级均排除 `config.json` 及其备份、`.env` 及变体、凭据、令牌、密码、私钥与密钥容器、`checkpoints\`。只枚举白名单候选；对已知排除项只计数，不打开。若版本或恢复目标含任何排除项，整版验证失败。以下是拟使用的路径规则；`$ids` 来自第 1 节实测名单，也供第 6 节演练使用。

```powershell
$ids = @(
    '1c521d70-a826-4de9-b19e-3bbefa47df0c'
    '1d6f635d-6f51-4eb7-902f-e4ceb69b2bc8'
    '30eb902a-f92e-4d35-a5ce-b55c7f87fbe7'
    '4d6b4803-a9c5-492b-89db-6eb01d9d67f4'
    '77a1b8ce-0ee8-4adc-82f4-2e49e062ec56'
    '8a20bf1b-67ca-4475-bd3e-ed6643f416ce'
    'ac3fa49e-acc1-4a45-9a0b-60d72f1a460e'
    'b052091b-1f57-48ee-aab4-9d074f2efeb7'
    'c4ad8ac4-3acb-4243-a70b-9833472ecda3'
    'eab75551-a797-4a7c-9dea-54044e14714d'
)
$bot = '(?:' + ($ids -join '|') + ')'
$allowedFile = '^(?:team-memory\.json|workspaces/' + $bot + '/(?:MEMORY\.md|memory/(?:[^/]+/)*[^/]+\.md))\z'
$allowedDir = '^(?:workspaces|workspaces/' + $bot + '(?:/memory(?:/[^/]+)*)?)\z'
$deny = '(?i)(?:^|/)(?:\.|checkpoints(?:/|$)|skills(?:/|$)|config\.json|bots\.json|SOUL\.md|id_(?:rsa|dsa|ecdsa|ed25519))|credential|token|secret|passw(?:or)?d|passwd|passphrase|(?:api|private|access)[-_ ]?key|\.(?:env|pem|key|pfx|p12|kdbx|jks)(?:[./]|$)|[\\:\x00-\x1f]|[ .](?:/|$)'
```

采用 .NET 正则检查相对文件名及待写入的完整文本。严格解码 UTF-8（允许 BOM），遇非法字节、NUL 或不支持的编码即中止。对团队 JSON 先验证能解析，再扫描原文及解析后展开的字符串键、值和键值对，覆盖 JSON 转义。对生成的清单也扫描。扫描器设置匹配超时；发现命中、解析失败、超时或读错即中止。日志仅给出命中数及错误数，不输出匹配、行、文件内容或异常原文。

```powershell
$pattern = @'
(?imx)
    -----BEGIN[\x20]+(?:[A-Z0-9]+[\x20]+)*PRIVATE[\x20]+KEY-----
  | \b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[\w-]{30,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b
  | \beyJ[\w-]{5,}\.eyJ[\w-]{5,}\.[\w-]{6,}
  | \b(?:Bearer|Basic)[\t\x20]+[A-Za-z0-9+/_=.-]{6,}
  | \b[a-z][a-z0-9+.-]*://[^/\s@:]+:[^/\s@]+@
  | ["']?(?:[a-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|(?:access[_-]?|refresh[_-]?|auth[_-]?)?token|passw(?:or)?d|passwd|pwd|passphrase|private[_-]?key)["']?[\t\x20]*[:=][\t\x20]*(?:"[^"\r\n]+"|'[^'\r\n]+'|[^\s"',;}\]]+)
'@
```

`[regex]::Matches($text, $pattern, [Text.RegularExpressions.RegexOptions]::None, [TimeSpan]::FromSeconds(2)).Count` 给出计数。所有输入合计为 0 且错误数为 0 才可发布。识别范围包括常见服务密钥、JWT、HTTP 授权串、含口令的 URL、私钥头和凭据赋值。无标签、无特征的任意口令可能不匹配；本轮草案自检的零命中只描述所用模式。

## 3. 目的地与异机副本

- 本地提议为 `D:\Backups\BusinessHub-WS3\versions\<UTC版本>\`，处于仓库和源目录之外。每版含 `manifest.json` 与 `payload\`。仅运行账户及指定恢复管理员可读写。启用时核实目标卷、剩余空间、磁盘加密及 NTFS 权限。D 盘同主机，不能覆盖整机遗失。
- 推荐的异机方案为每周一次将最新已验证版本复制到专用 BitLocker To Go 加密移动盘，在另一台受控电脑复核哈希后断开并异地保管。**needs confirmation**：由 Ryan 确认介质、可接触人员及独立保存的恢复密钥。确认前只规划本地方案。异机端沿用相同白名单与门禁。

## 4. 机制、一致性与保留期

采用本机 Windows PowerShell 5.1 和 .NET 标准库。收敛后脚本草案拟放在 `artifacts\ws3-bot-memory-2026-12-02\backup\Backup-BotMemory.ps1`，保持在未跟踪的交付目录；本轮仅交付设计。用 `yyyyMMddTHHmmssZ` 命名版本，清单格式为 `schema=1`、`fileCount` 和 `files` 数组。每项记录 `path`（源根相对路径，分隔符 `/`）与 `sha256`。按相对路径排序，保留原文件字节。

1. 取得单实例锁。只从白名单各根枚举，逐级验证普通目录并拒绝链接。检查 10 个常驻文件、10 个记忆目录、团队文件均可读。与上次成功清单比较，缺失根、未知类型或异常规模变化中止并报告计数。已移除的普通笔记不从旧版补回。
2. 按稳定顺序以 `FileMode.Open, FileAccess.Read, FileShare.Read` 打开全部候选，保持句柄直到校验完毕。已有写入或替换导致打不开时释放全部句柄，重新开始；每次运行最多尝试 3 次。全部锁定后重新枚举，比对路径集合及源文件身份；复制前后再核对。遇增删、改名或读取错误，丢弃本次未发布版本并计数。保持锁定时间短。
3. 从锁定句柄读取默认数据流，严格解码并通过第 2 节扫描后才允许写入私有暂存区 `D:\Backups\BusinessHub-WS3\pending\<随机ID>\`。从同一批字节生成 SHA-256。只写默认数据流，不继承源 ACL、链接或其他流。关闭源句柄，重读暂存，核对清单路径集合、文件数、逐文件 SHA-256、敏感值及排除项。
4. 校验成功后在同一卷内将完整暂存目录原子移动到 `versions\<UTC版本>`。同名即失败，保持已有版本。读取权限、空间、扫描和一致性失败均保留上一成功版。中途中断的 `pending` 目录不会用于恢复；下次仅处理本工具登记并核实归属的暂存目录。
5. 本地保留最近 30 个成功的每日版本；异机保留最近 8 个成功的每周版本。只有新版本通过独立恢复校验才轮换。清理按已核准的保留策略、已登记目录及固定根执行。记忆被要求遗忘时，旧版本仍可能包含旧内容，需由负责人核对受影响版本并授权处置；不以旧备份静默覆盖当期删除。

## 5. 调度

拟用 Windows 计划任务 `\BusinessHub\WS3-BotMemory-Backup`。每日雅加达时间 03:15，UTC 为前一日 20:15；用固定 UTC 触发时间避免主机时区改变。错过后在下次可用时补跑一次，已有实例运行则跳过。以具备源只读及备份目录写权限的普通账户运行。任务只执行审核通过的固定脚本路径，禁用提权，日志只含时间、状态和计数。首个版本先完成隔离恢复演练，再启用周期运行。本轮没有注册任务。

## 6. 恢复演练与验收命令

在受控的本地 NTFS 目的地运行。先执行第 2 节的 `$ids`、`$allowedFile`、`$allowedDir`、`$deny` 定义，再执行下列命令。选取最新已发布版本，将原始记忆文件恢复到新建的空目录，分别比对备份和恢复件与清单的每一项。目录和文件均逐层检查；路径违规即返回失败。执行期间保持版本只读，演练目录只允许运行账户写入。运行正式恢复前，用相同的敏感值门禁复核输入；真实回灌由负责人另行决定，须核对恢复时间、机器人身份及备份之后的遗忘记录。

```powershell
$ErrorActionPreference = 'Stop'
$base = 'D:\Backups\BusinessHub-WS3'
$versions = Join-Path $base 'versions'
$ver = Get-ChildItem -LiteralPath $versions -Directory -Force |
    Where-Object Name -match '^\d{8}T\d{6}Z$' |
    Sort-Object Name -Descending | Select-Object -First 1
if (!$ver) { throw 'No committed version' }
$payload = Join-Path $ver.FullName 'payload'
$manifest = Join-Path $ver.FullName 'manifest.json'
$restore = Join-Path $base ('restore-tests\' + [guid]::NewGuid().ToString('N'))

function Assert-PlainPath([string]$path) {
    for ($p = Get-Item -LiteralPath $path -Force; $null -ne $p; ) {
        if ($p.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Reparse point' }
        $p = if ($p.PSIsContainer) { $p.Parent } else { $p.Directory }
    }
}
function Get-PayloadFiles([string]$dir) {
    Assert-PlainPath $dir
    $q = [Collections.Generic.Queue[string]]::new()
    $q.Enqueue($dir)
    while ($q.Count) {
        foreach ($item in (Get-ChildItem -LiteralPath $q.Dequeue() -Force)) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Reparse point' }
            $rel = $item.FullName.Substring($dir.Length + 1).Replace('\','/')
            if ($rel -match $deny) { throw 'Excluded path' }
            if ($item.PSIsContainer) {
                if ($rel -notmatch $allowedDir) { throw 'Excluded directory' }
                $q.Enqueue($item.FullName)
            } else {
                if ($rel -notmatch $allowedFile) { throw 'Excluded file' }
                if (@(Get-Item -LiteralPath $item.FullName -Stream * |
                        Where-Object Stream -ne ':$DATA').Count) { throw 'Alternate stream' }
                [pscustomobject]@{ Path = $rel; FullName = $item.FullName }
            }
        }
    }
}

Assert-PlainPath $manifest
Assert-PlainPath $payload
if (@(Get-ChildItem -LiteralPath $ver.FullName -Force).Count -ne 2) { throw 'Unexpected version layout' }
$m = Get-Content -LiteralPath $manifest -Raw -Encoding UTF8 | ConvertFrom-Json
$hashes = @{}
foreach ($row in @($m.files)) {
    $p = [string]$row.path
    if ($p -notmatch $allowedFile -or $p -match $deny -or $hashes.ContainsKey($p) -or
        $row.sha256 -notmatch '^[A-Fa-f0-9]{64}\z') { throw 'Invalid manifest' }
    $hashes.Add($p, $row.sha256)
}
foreach ($p in @('team-memory.json') + @($ids | ForEach-Object { "workspaces/$_/MEMORY.md" })) {
    if (!$hashes.ContainsKey($p)) { throw 'Required file missing' }
}
$src = @(Get-PayloadFiles $payload)
if ($m.schema -ne 1 -or $m.fileCount -ne $hashes.Count -or $src.Count -ne $hashes.Count) {
    throw 'Count mismatch'
}
foreach ($f in $src) {
    if ((Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash -ne $hashes[$f.Path]) {
        throw 'Source hash mismatch'
    }
}
$tests = Split-Path -Parent $restore
if (!(Test-Path -LiteralPath $tests)) { [void][IO.Directory]::CreateDirectory($tests) }
Assert-PlainPath $tests
if (Test-Path -LiteralPath $restore) { throw 'Destination exists' }
[void](New-Item -ItemType Directory -Path $restore -ErrorAction Stop)
if (@(Get-ChildItem -LiteralPath $restore -Force).Count) { throw 'Destination not empty' }
foreach ($f in $src) {
    $out = Join-Path $restore $f.Path
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($out))
    [IO.File]::WriteAllBytes($out, [IO.File]::ReadAllBytes($f.FullName))
}
$dst = @(Get-PayloadFiles $restore)
if ($dst.Count -ne $hashes.Count) { throw 'Restore count mismatch' }
foreach ($f in $dst) {
    if ((Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash -ne $hashes[$f.Path]) {
        throw 'Restore hash mismatch'
    }
}
"files=$($dst.Count) verifiedHashes=$($dst.Count) excludedPaths=0"
```

成功条件为文件数等于清单数、每份 SHA-256 一致、排除路径数为 0。发生异常时演练失败，保留最近可用版本，仅记录失败类别及计数。本轮没有生成版本，也没有执行恢复演练。

## 7. 撤销与清理

1. 禁用 `\BusinessHub\WS3-BotMemory-Backup`，等待现行实例结束，核对无运行实例后注销该任务。停止异机介质轮换。
2. 按部署记录核实专用脚本和本方案创建的日志、暂存区、演练目录、版本目录及异机副本。对照负责人、固定绝对路径、目录标识和卷标，拒绝重解析点、共享目录及任何落在源根或仓库代码树的递归删除。
3. 经 Ryan 明确授权清除保留版本后，仅移除归属经核实的本地/异机备份及专用脚本；处理留存恢复密钥须另获确认。恢复临时授予的目录权限。最后用 `Get-ScheduledTask -TaskPath '\BusinessHub\' -TaskName 'WS3-BotMemory-Backup' -ErrorAction SilentlyContinue` 和 `Test-Path -LiteralPath` 分别核对任务及登记路径均已移除。项目记录按原保管政策保存。撤销无需修改源记忆、模型或引擎。
