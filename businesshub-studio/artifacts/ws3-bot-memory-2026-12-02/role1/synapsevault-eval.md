# SynapseVault 技术评估 · Role 1 独立稿

**建议 Ryan 仅考虑单机、单项目、可撤销的试点。** 该软件适合索引少量已确认的跨部门决定。现有原生记忆、群内双审和审批权继续由 OpenMausBot 管理。项目尚处 Beta，追踪记录的访问边界和本机恢复流程都需要先验证。

## 评估对象与成熟度

2026-12-02 通过 GitHub 只读接口读取公开仓库及文件，固定评估提交为 `918fb456e2eb3d816ac86f3e83145f60e6d21c1d`，读取时为 `main`。没有下载并运行上游代码。[固定源码树](https://github.com/Krittof/SynapseVault/tree/918fb456e2eb3d816ac86f3e83145f60e6d21c1d)

| 项目 | 实际证据 |
|---|---|
| 身份、许可 | Python 包名 `synapsevault`，包版本 1.1.1，自标 Beta。MIT 许可，版权署名 DSHMemory Contributors。分发副本须保留版权及许可声明。[包元数据](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/pyproject.toml#L5-L22) · [LICENSE](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/LICENSE) |
| 活动与维护 | 仓库创建于 2026-11-28；在默认分支读到全部 11 次提交，关联的 GitHub 作者账号均为 Krittof，最近提交于 12-02 11:12 UTC。快照有 8 stars、1 fork、0 open issues。观察期仅四天，长期维护及故障响应缺少历史样本。[仓库元数据](https://api.github.com/repos/Krittof/SynapseVault) · [该修订的提交历史](https://github.com/Krittof/SynapseVault/commits/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/) |
| 发布 | 有 v1.0.0、v1.1.0、v1.1.1 三个正式发布记录。v1.1.1 于 12-02 01:48 UTC 发布，早于本次评估的分支提交；重现本报告应固定上面的 SHA。[发布页](https://github.com/Krittof/SynapseVault/releases/tag/v1.1.1) |
| 持续集成 | 核对该 SHA 的上游运行 `46868924235`，Windows、Linux、macOS 各跑 Python 3.11 和 3.12，6/6 作业成功。工作流执行标准库单测和两套检索基准。它没有测试本机 OpenMausBot 集成。[CI 配置](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/.github/workflows/ci.yml) · [实际运行](https://github.com/Krittof/SynapseVault/actions/runs/46868924235) |
| 性能证据 | 作者的双语基准在 1,000 条记忆、44 个查询上报告 Recall@1 为 97.73%，Recall@5 为 100%。未在 Businesshub 的跨部门查询上复测。该结果不回答访问隔离或交接准确率。[原始结果](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/README.md#L118-L137) · [基准程序](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/eval/benchmark_v2.py) |

## 架构与适用范围

- **数据流。** 外部客户端可把候选事实写入暂存箱，由具有整理权限的角色归并，再落入版本化的 SQLite。活动记录含范围、来源、版本及有效时间。支持并发更正时的版本核对、抑制、遗忘标记、关联及检索来源追踪。SQLite 使用 WAL，写事务使用 `BEGIN IMMEDIATE`。[存储模式](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/core/db.py#L19-L55) · [事务](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/core/db.py#L268-L302) · [写入与更正](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/core/store.py) · [暂存与整理](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/core/inbox.py)
- **检索。** 默认 Tier 0 用本地词法检索、中文二元词、双语搜索词、排序去重和固定条目。README 提及 FTS5，但已检查的主查询先按范围和状态从 SQLite 取候选，再用 Python 打分。存储层单次最多返回 10,000 条，按更新时间排序，超出后较旧记忆可能进不了候选集。适合精简的决定目录，整批历史导入会增加漏检和隐私成本。远程向量接口或本地模型均为可选项。[中文分词](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/core/lexical.py#L53-L90) · [召回实现](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/core/retrieval.py#L316-L345) · [候选上限](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/core/store.py#L255-L296) · [可选层](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/README.md#L32-L47)
- **与 Bot 的接口。** 本地 Python 守护进程绑定回环地址，默认 `127.0.0.1:8775`。标准 MCP 客户端通过 stdio 桥接回环 HTTP，可先查索引，再取时间线和详情。命令行和网页控制台用于管理。现有扫描器面向 Codex 等指定客户端；在审阅的源树和扫描器中未找到 OpenMausBot 原生适配器。支持 MCP 只提供调用接口，是否自动在新任务调用、怎样按 Bot 分配凭据都要单独验证。[守护进程](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/server/daemon.py#L243-L270) · [stdio 客户端](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/clients/mcp_stdio.py#L420-L439) · [扫描器](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/core/session_scanner.py)
- **共享边界。** 免费 MIT 仓库的 Track 1 面向一台机器。现版在一个库内以 scope 和凭据划分逻辑权限，物理独立库与逐代理白名单列在后续路线图。跨设备 Pro Hub 单独分发，本轮未评估。不得把正在写入的 WAL 库放在 Drive 等同步盘当作跨机共享机制。[免费版本边界](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/README.md#L259-L279) · [多库路线图](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/docs/ROADMAP_MULTI_VAULT.md#L1-L28)

## 权限、隐私与维护代价

| 项目 | 对本团队的含义 |
|---|---|
| 读写分工 | 服务端有 admin、curator、contributor、reader 四种角色及范围限制。发放时必须显式填写项目范围；默认可覆盖所有范围。日常 Bot 只拿项目 reader，整理和管理分别授权。Windows DPAPI 可保护凭据，不能据此认为 SQLite 正文已加密，或认为同一 Windows 账号下的多个进程是独立安全主体。[鉴权实现](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/core/auth.py#L134-L176) · [Windows 凭据保护](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/core/platform_paths.py#L54-L95) |
| 追踪数据 | 本修订的追踪读取按操作鉴权；列表处理未把凭据允许的范围传给查询，详情处理也未体现逐条范围审核。追踪可保存查询预览及返回记录的标识。这是静态审阅发现，本机未复现。试点数据和查询内容应只含全体试点成员均可查看的信息；混合私密部门数据前须有经审计的隔离边界。[读权限](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/core/auth.py#L30-L35) · [追踪处理](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/server/routes_core.py#L140-L158) · [追踪字段](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/core/recall_trace.py#L37-L74) |
| 保密和备份 | 写入有已知秘密格式与禁词检查，不能替代来源白名单和人工脱敏。热备份使用 SQLite 快照，可校验和恢复；Windows 默认 DPAPI 方案有账号恢复约束。Markdown 导出只可作明文阅读副本。试点如调用外部模型，模型仍可能看到所取回的片段，应限制输入和输出。[写入筛查](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/core/policy.py) · [备份实现](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/core/backup.py) · [导出实现](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/llm_memory/core/export_md.py) |

## 这台 Windows 机器

| 检查 | 本轮结果 |
|---|---|
| 操作系统 | Windows 11 家庭版中文版，64 位，`10.0.26200`。OpenMausBot 可执行文件版本 `0.1.192`。 |
| 解释器与依赖 | 普通 `python` 命中 Microsoft Store 占位程序，启动失败。现有可用解释器为 `C:\Users\28030\AppData\Roaming\uv\python\cpython-3.12.16-windows-x86_64-none\python.exe`。用它实际读到 Python 3.12.16、SQLite 3.54.1。在内存库建 FTS5 表并查询，命中 1 条；编译选项 `OMIT_WAL=0`。磁盘 WAL、进程锁和 DPAPI 未实测。上游运行时第三方依赖为空；若构建 Python 包，构建后端要求 setuptools ≥68。[包配置](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/pyproject.toml#L1-L12) |
| 启动方式 | 上游 Windows 脚本可指定解释器与数据目录，并可选注册登录计划任务。本轮仅审阅。拟用明确的解释器路径，试点手动启动，在本地 NTFS 独立目录保存数据库。安装包静态资源和 OpenMausBot 中的 stdio 握手需在试点中验证。[Windows 安装脚本](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/deploy/install.ps1#L9-L25) · [可选自启动](https://github.com/Krittof/SynapseVault/blob/918fb456e2eb3d816ac86f3e83145f60e6d21c1d/deploy/install.ps1#L58-L74) |
| 当前接入 | 查询本 Bot 可见的自定义服务清单，未见 SynapseVault 或 llm-memory 名称。未启动、安装、克隆或挂载 SynapseVault，未安装依赖。上游六作业成功与本机解释器检查是两组独立证据；本机端到端接入仍待验证。 |

试点的范围、验收和退出步骤见 [实施计划](plan.md)。
