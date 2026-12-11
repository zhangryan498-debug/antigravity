# V3-S1 回环 wire stub 操作说明

本片只提供 S1 测试基础设施，不表示 V3 或线上验证通过。生产源码、默认 hosts、应用接口与数据结构均未改动。

## 启动

在 `D:/work/antigravity/businesshub-studio/.worktrees/v3-s1-wire-stub/businesshub-studio` 执行：

1. `npm --prefix server run build`。
2. 第一终端执行 `node scripts/v3-wire-stub.mjs`。
3. 第二终端配置环境变量后执行 `node scripts/v3-test-service.mjs`。必需变量名：`AI_WIRE_TEST_MODE`、`V3_STUB_ORIGIN`、`V3_OBSERVATION_FILE`。可选：`V3_APP_PORT`、`V3_UI_ORIGIN`；stub 可选 `V3_STUB_PORT`。按交付要求不列环境变量值；启动器首个条件规定显式测试模式，transport 首个条件规定数字回环 origin。可执行配置示例见进程自测（不含实际凭据）。
4. 通过正常注册接口创建内存测试租户；通过真实 settings PATCH 保存运行时随机构造的普通／带计划前缀合成凭据。不要从现有账号读取凭据，不要将合成凭据写入命令行、日志、截图或文件。

启动器使用已有 ServerOptions.fetchImpl，三条启用路由和 adapter 默认模型均来自同一合格 fixture 列表。服务端默认是 synthetic-first，另有 synthetic-second；不设租户默认也可先显式选第二项，再省略 model 成功生成并清除 pin。OpenAI、Anthropic、Gemini 合成定价一致：每百万输入 token 为 2,000,000 微美元，输出为 7,000,000 微美元。这不是正式价格。Bailian 的两地区 wire 解析仅供离线 adapter 自测，客户合格列表仍为空。

## 配置与计数

stub 上 POST `/__v3/config`，只接受 status、identity、inputTokens、outputTokens、content、rationale。status 200 成功；401/403 模拟拒绝，经真实 adapter 与 handler 映射为 HTTP 502 / PROVIDER_HTTP_ERROR（D4-11）。identity 未配置时回显请求模型；null 测试缺失身份；其他合成模型测试不匹配。content 空字符串测试无效 schema，超长字符串测试长度拦截。配置响应只返回 configured=true，不返回配置内容。

GET `/__v3/counts` 返回 count、rejectedNonLoopback、requests。每个非控制请求在解析之前计一次，包括拒绝、未知路径、无效 JSON、缺少 model 和非法 Host。请求条目仅有 host、path、hasAuth 布尔值、model。不可识别字段替换为固定占位符；不记录 query、原始 header、正文或凭据。

**独立观测文件** `V3_OBSERVATION_FILE` 在真实 adapter 转发前保存官方原目标，并在 stub 停止后继续记录。文件包含四个计数和 requests 数组，数组每项同样只有上述四字段。Beijing 和国际 DashScope host 分别保留；未知 host/path/model 使用固定占位符，仅公布的 fixture 模型可原样记录。

Playwright 在一次预期操作前读取 requests.length，完成后重新读取文件，并调用 `assertWireOperation(after.requests.slice(beforeLength), expectedRows)`，逐项核对 host/path/hasAuth/model 及总条数。该断言可以检出允许列表内的错误地区 host、错误模型、额外尝试；拒绝后和 stub 停止后同样可用。观察记录本身不推断一次业务操作的期望，S2 必须提供精确 expectedRows，不能仅检查 substituteAttempts 为零。

真实网络只发往数字回环；独立 fetch 观察器在网络前阻断非回环和自动重定向。未知 adapter route 被阻断并计数。此边界保护当前 fetch-based 应用路径，不声称覆盖任意第三方裸 socket。

## fetch 输入兼容

transport 接受 string、URL、Request。使用原生 Request 合并 init 覆盖；方法、headers、body 均按 fetch 语义处理。观察读取克隆，待转发正文保持未消费。三种表示和四组覆盖参数都有回归测试；观察仍仅记录允许的四字段，不输出鉴权值或正文。identity:null 通过真实 handler 返回 502 / PROVIDER_IDENTITY_INVALID，已纳入精确次数断言。

## 停止与验证

先 Ctrl+C 停止 stub，保留服务并提交一次：应返回 502 / PROVIDER_HTTP_ERROR；独立文件增加一次原目标记录，realHostAttempts 和 substituteAttempts 仍为零。再 Ctrl+C 停止服务；内存数据库和运行时加密材料随进程丢弃。只在证据验收后删除明确指定的观察文件，不删除其他工作树或数据。

`npm --prefix server test -- --run test/v3-wire-stub.test.ts` 覆盖两种凭据、实际子进程、默认复位、五种 wire 路由、schema、价格、身份、长度、拒绝、计数和断连。故意的错误 host/model、额外尝试和出站拦截控制测试与正常零替代用例分别报告。所有网络连接均留在回环。

正常启动仍使用 `npm --prefix server start`，不导入这些测试脚本。S2 未启动；UI、batch、可见结果及费用记录仍待同轮双签后验证。
