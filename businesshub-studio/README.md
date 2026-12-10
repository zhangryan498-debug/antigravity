# BusinessHub Studio v0.2.0（四大核心板块全链路交互闭环版）

独立站商家自动化运营与品牌视觉工作台：以**商品主数据与多模型可逆文案中枢**为事实底座，串联**品牌视觉与静态站点门面工坊（UI/UX Pro Max 令牌驱动）**、**可控运营自动化与自动核销任务看板**，以及**Shopify 外部平台双向同步连接器**。

## 四大核心业务板块

1. **商品与多模型 AI 内容中枢（`Catalog` + `Cloud AI` · `P0-A` 门禁通过）**
   - 支持单品维护、7 列标准 CSV 校验导入、**Shopify 官方标准商品 CSV 双向导入导出**，以及 IndexedDB 本地高清原图管理。
   - 商品编辑弹窗内嵌「就地文案助手」，云端工作台支持 **OpenAI / Anthropic / Gemini** 单条生成与缺文案商品一键批量生成；所有采纳与撤销均经服务端二次读回逐字节校验，支持 `ready -> review -> ready` 原状态无损还原与 `409 REVOKE_CONFLICT` 乱序覆盖保护。
2. **品牌视觉与站点门面工坊（`Storefront Studio` · `UI/UX Pro Max` 驱动）**
   - 内置 **5 套独立站主题体系**（Minimal Atelier / Soft Goods / Objects 01 / Noir Monograph / Botanica Terra）、圆角风格与留白呼吸密度拨盘、信任卖点标签栏、品牌故事长文、`<details>` 交互式 FAQ 问答、配送退换政策与可选外部结算跳转链接。
   - **画布全链路可交互预览**：支持顶部导航切换锚点、点击任意商品卡片直接进入画布内「商品详情页（PDP）」切换多图与查看规格，且与导出的零外部依赖 `.zip` 静态部署包 100% 同源一致。
3. **可控运营自动化与任务协同看板（`Controllable Flows` + `Task Board` · `P1-B`）**
   - 支持自定义低库存阈值、开启目录变更即时自动巡检，以及连接云端后的**后台脱离浏览器定时巡检与 Webhook 告警通知**。
   - 任务卡片内置「去处理 →」一键直达对应 SKU 或门面工坊；当商品完成补货或补齐文案后，系统自动将对应待办核销归档为「已完成」。
4. **外部平台连接器（`Shopify Connector` 垂直切片 · `P1-A`）**
   - 支持 AES-256-GCM 加密保存真实 Shopify Admin API Token、生成 OAuth 2.0 授权链接，或开启显式标注的「沙箱模拟店铺」离线演练商品拉取、已审核商品（`ready`）推送、字段级双向冲突对比裁决，以及 HMAC-SHA256 验签的幂等 Webhook 重试队列。

## 全站交互快捷入口

- 左上工作区切换弹层、顶栏 `Cmd/Ctrl + K` 全局即时搜索面板、顶栏通知与待办行动中心、右上/左下账户与会话菜单、侧栏交互式「帮助与静态部署指南」、总览「预览站点」全屏可交互店铺弹窗均已全链路贯通。

## 环境要求与一键启动

- **Node.js >= 22.5.0**（Intel / Apple Silicon macOS、Linux 或 Windows；已兼容 Node 22 / 24 / 26）
- **macOS 一键启动**：解压后直接双击根目录下的 `start-businesshub.command`（若 macOS 首次拦截下载脚本，在终端执行一次 `xattr -cr start-businesshub.command && chmod +x start-businesshub.command` 后即可随时双击启动）。 The macOS launcher now matches the Windows one: Node >= 22.5.0 gate, `npm ci --ignore-scripts --no-audit` lockfile installs on every start, runtime `node --env-file` loading of `server/.env` (never shell-sourced, never printed), a clear nonzero exit when port 4180/4173 is already occupied (it never kills unrelated processes), and shutdown limited to its own process groups. Bash fixture suite: `bash test/launcher-macos.test.sh` (the fixtures do not exercise macOS hardware itself).

- **Windows 一键启动**：双击根目录的 start-businesshub.cmd。启动器按锁文件安装当前平台依赖并加载 server/.env。打开 http://127.0.0.1:4173 使用工作台，关闭两个窗口停止服务。

- **Dev/preview network binding (U-O7)**: `npm run dev` and `npm run preview` bind `127.0.0.1` by default; the API server already defaults to loopback. LAN exposure is explicit opt-in only: set `BUSINESSHUB_DEV_HOST=0.0.0.0` (any host address is accepted) or use the Vite CLI, e.g. `npm run dev -- --host 0.0.0.0` (`--host` with no value listens on all interfaces). The `/api` proxy is unchanged: target `VITE_API_PROXY_TARGET`, default `http://127.0.0.1:4180`.

## 手动命令行启动与全量测试

### M1 统一检查（SQLite 门禁）

在 `businesshub-studio/` 目录运行：

```bash
npm --prefix app ci
npm --prefix server ci
npm --prefix app exec -- playwright install chromium
npm --prefix app run check
```

`check` 按顺序运行 ESLint、工具链自检、前后端类型检查、前后端构建、全部领域/服务端测试和 Playwright 回归；任一步失败即返回非零退出码。ESLint 检查语法及常见逻辑错误，TypeScript 负责名称与声明校验；此阶段不强制重排现有代码格式。

检查使用专属本机端口 `43178` / `43180`、独立内存 SQLite，拒绝复用已运行服务。检查子进程不继承数据库地址、外部服务凭据或 `NODE_OPTIONS`，Vite 的 `m1-check` 模式不读取开发者本地环境配置。占用检查端口时会失败，请释放对应测试实例后重跑。检查只生成可再生的构建和测试产物，不改写业务数据或源码。

PostgreSQL 为实验性适配器，本命令的通过不代表 PostgreSQL 通过。GitHub `antigravity` 的 PR 检查配置位于仓库根目录 `.github/workflows/businesshub-check.yml`；M1 仅准备本地配置，不推送、不发布。

工具链迁移：两端继续按锁文件执行 `npm ci`，原有依赖版本不变，应用新增固定版本的 ESLint 开发依赖。回滚时回退工具链提交并重新执行 `npm ci`；无需数据迁移。

```bash
# 1. 后端编译、启动与集成安全门禁测试（7 大全链路集成测试）
cd server
npm install --ignore-scripts
cp -n .env.example .env
npm run build
npm test
npm run dev

# 2. 前端开发、生产构建与领域单测（14 个单测套件 / 178 项测试）
cd ../app
npm install --ignore-scripts
npm test
npm run build
npm run dev

# 3. 全栈 Playwright E2E 回归（15 个套件 / 98 项端到端浏览器测试）
npx playwright install chromium
npm run test:e2e
```
