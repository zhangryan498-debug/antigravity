# V1 生产适配器离线契约测试报告

## 交付与证据状态

本轮交付仅为离线契约检查与明确缺口，尚不授予任何集成资格。适用的官方价格检查为 FAIL。全部适用 V1–V3 通过前，不使用正式 API 契约已验证标签。本轮未做任何外部请求、Git fetch、npm 安装或在线价格查询，未读取或使用封存凭据。

- 工作树：D:\work\antigravity\businesshub-studio\.worktrees\v1-adapter-contract
- 分支：a1r2/v1-adapter-contract
- 唯一基线：473428f89839fa7ad8f47c3d412d5142b6ca3863
- 签署修订依据：amendment.md，SHA256 AD7BD45DB98BB0C883C75CB34E7B087D31DDF82458625245E20204F5DAF45E18，V1 行及 backend-slice-plan.md 的 V1 要求。
- 冻结 SHA、tree、唯一父提交及提交后清洁度由最终交付回执提供，避免在提交中写入自身 SHA。
- 审查文件和 round-N-outcome 由两位评审负责，本报告不替代验收。

## 冻结前 REJECTED 整改对照

审查原件：D:\work\antigravity\businesshub-studio\artifacts\ai-modes-feasibility-20261202\amendment-a1\r2\impl\review\review-v1-role1-pre-freeze.md。

| 整改项 | 实施 | 可复核回执 |
|---|---|---|
| 1：控制用例被 spy 截走、零连接为固定文本 | 删除替代正式防护的 spy。测试通过同一个预加载 CJS 模块检查正式函数已安装，再在 controlProbe 中调用真实已安装的 Socket.connect 与 fetch 包装器。原生传输前拒绝。独立 delegation 安全层也拒绝外部目标，主检查失效时控制用例仍不会物理外连。记录尝试、拒绝、转交及实际 socket connect 事件。 | v1-run.log 的 V1_TARGETED：externalAttempts=2、rejectedAttempts=2、controlAttempts=2、controlRejected=2；unexpectedAttempts=0、delegatedTransports=0、externalDelegations=0、externalConnections=0、stubCalls=45、bailianTransports=0。全部为观察量与可失败断言。 |
| 2：只测适配器默认值，生产路由漂移仍可能通过 | 每次生成按 provider/region 从 readAiRouteConfiguration({}) 取得 baseUrl、serverModel，先对独立固定的官方地址和模型断言，再传入真实生产适配器。桩传输另外断言完整 URL、路径和出站模型。 | 三个非 Bailian 元组均经过 config()；地址或模型漂移在请求前失败，路径漂移在桩传输处失败。v1-run.log 中三个正向用例及 42 个失败用例通过。 |

V1_TARGETED 是执行测试的 worker 内相对基线计数；V1_EGRESS 是各进程的计数。编译器或 Vitest 主进程的零计数不代替 worker 中 2 次控制拒绝证据。实际连接计数取自包装 socket 的 connect 事件，不代表操作系统级抓包。定向检查没有任何原生传输转交。

## 按 provider / model / region 分列

| provider | model | region | 离线协议、身份、输出及拒绝路径 | 合成价格算术 | 已核实官方价格 | 本元组总状态 |
|---|---|---|---|---|---|---|
| openai | gpt-4o-mini | global | PASS：生产路由 https://api.openai.com/v1；路径 /chat/completions；鉴权头仅检查存在；准确模型、JSON Object、JSON 指令；精确上游身份、严格 schema、长度、标签、usage；全部列明失败路径显式拒绝且只调用一次桩。 | PASS：合成费率，仅验证整数微美元舍入。 | FAIL：默认合格目录为空，无该元组已核实价格根据；未做外部查询，不以合成值冒充官方价格。 | FAIL：价格及资格缺证，不授予资格。 |
| anthropic | claude-3-5-haiku-latest | global | PASS：生产路由 https://api.anthropic.com；路径 /v1/messages；鉴权头存在；anthropic-version、system JSON 指令、模型和 tokens；精确上游身份、schema、长度、标签、usage；拒绝矩阵均一次桩。 | PASS：同一组合成算术，不是官方费率。 | FAIL：无已核实价格根据；别名对应的官方快照映射未建立。 | FAIL：价格及资格缺证，不授予资格。 |
| gemini | gemini-2.5-flash | global | PASS：生产路由 https://generativelanguage.googleapis.com/v1beta；路径 /models/gemini-2.5-flash:generateContent；鉴权头存在；JSON MIME、systemInstruction、contents、tokens；精确 modelVersion、schema、长度、标签、usage；拒绝矩阵均一次桩。 | PASS：同一组合成算术，不是官方费率。 | FAIL：无已核实价格根据；未推定任何快照别名。 | FAIL：价格及资格缺证，不授予资格。 |
| bailian | qwen3.8-max（仅候选） | cn-beijing | PASS：生产默认 eligibleModels 为空，未发送请求。 | N/A：Condition 5 / J-Q3 尚无合格模型。 | N/A：不可用路径；不得据此建立价格或模型资格。 | N/A：仅不可用路径通过，传输 0。 |
| bailian | qwen3.8-max（仅候选） | ap-southeast-1 | PASS：生产默认 eligibleModels 为空，未发送请求。 | N/A：Condition 5 / J-Q3 尚无合格模型。 | N/A：不可用路径。 | N/A：仅不可用路径通过，传输 0。 |

当前没有适用的合格混合 Qwen 正向调用；enable_thinking:false、JSON Object 和 Bailian 标签正向证明均为 N/A，未绕过暂停。非 Bailian 请求断言不含 enable_thinking。所有元组均未做 live verification。

## 具体断言与范围

三个非 Bailian 适配器的每个元组包括成功路径和 14 个负向路径：401、403、未知模型 404、429、500、503、超时、身份缺失、身份不匹配、外层错误 JSON、模型内容错误 JSON、无效 schema、内容超长和缺少 usage。正向使用精确身份，不提供没有文档根据的快照映射。所有失败均断言 LlmSuggestionError、状态码、归属元组、没有 output/content、没有合成凭据泄露、没有默认 fetch、没有第二次或替代调用。

未知模型覆盖为固定官方模型请求遭上游 unknown-model 404 后显式失败；不是模型发现或本地资格检查。内容限制沿用 TARGET_FIELD_MAX_LENGTH 和 providerOutputSchema；本轮未修改生产实现。

合成费率为每百万输入 token 150000 微美元、每百万输出 token 600000 微美元。输入 10、输出 5，合计 4.5 微美元一次 half-up 舍入为 5 微美元。凭据全部运行时生成，断言和证据不输出值。既有 server 全套含其已有桩用例；此处 Bailian 传输 0 特指定向 V1 新增用例，所有运行外部 Bailian 调用均为 0。

## 命令、退出码及日志

以下从工作树根运行。每份日志尾部 V1_COMMAND_EXIT 保存同次新鲜退出码。

| 命令 | 结果 | 证据 |
|---|---|---|
| node businesshub-studio/server/test/v1-run-offline.mjs focus | exit 0；48 passed，0 failed | v1-run.log |
| node businesshub-studio/server/test/v1-run-offline.mjs server | exit 0；29 文件通过，1071 passed，1 skipped | v1-server.log |
| node businesshub-studio/server/test/v1-run-offline.mjs lint | exit 0；原有 ESLint 配置、文件范围与 --max-warnings 0 | v1-lint.log |
| node businesshub-studio/server/test/v1-run-offline.mjs build | exit 0；现有 server tsc build | v1-build.log |
| node businesshub-studio/server/test/v1-scan-evidence.mjs artifacts/ai-modes-feasibility-20261202/amendment-a1/r2/impl/v1 | 日志、报告、JSON 和文本证据全部扫描；模式在测试专用脚本内；4 组合成自检；命中数以 v1-secret-scan.log 为准 | v1-secret-scan.log |

运行器复用原 scripts/test.mjs 的隔离环境和 server 全套命令，添加预加载外连防护。循环回本机地址只供既有 HTTP 测试使用。依赖为本机已有 node_modules junction；app 复用来源工作树同基线依赖，未安装依赖、未修改来源树。lint/build 通过。完整 npm --prefix app run check 未运行：本切片仅新增 server 测试及证据；已分别运行既有 lint、server 全套和 server build，未声称 UI、E2E 或 V3 已通过。此前进程回执已不可收取，因此安全重跑并保存本次最终退出码。

## Git、限制与后续

git diff --name-status、git diff --check、本地跟踪引用及来源工作树状态记录在 v1-git-before-freeze.log。只新增 server/test/ 测试及本目录证据。最终提交后再次核查 HEAD、tree、父提交、范围、清洁度；结果在交付回执中。未 fetch，本地 origin/a1r2/v1* 观察结果不得解释为远端实时状态。

无已确认生产缺陷，生产修复 0。未 push、amend、rebase、squash、force 或合并；未改 main 或来源分支。后续先交 Role 1 首审，再依 Track A 对同一冻结提交完成双审。官方价格与资格缺口保持 FAIL；本轮不越权建立官方价格根据、开放 Bailian 或授予集成资格。
