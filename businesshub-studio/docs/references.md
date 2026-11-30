# 电商架构与视觉参考

> **用途**：为 GPT BusinessHub 独立站商家工作台的产品、信息架构和视觉实现提供可核查的公开参考。本文只记录公开资料中的可借鉴模式，不代表与任何平台存在官方合作或已完成集成。  
> **检索日期**：2026-11-20（Asia/Shanghai）  
> **范围**：公开 GitHub 仓库、仓库许可证及 Shopify Theme Store 的公开主题页。

## 1. 先说边界：BusinessHub 接入仍是待核实假设

本文中的 **GPT BusinessHub** 指当前项目要建设的商家运营工作台/独立站产品概念。公开检索未发现可证明其为 Shopify、Medusa、Vercel 或其他来源的官方 API、官方模板或官方集成。因此：

- 不把本项目描述成“已接入 BusinessHub 官方 API”，也不从参考项目推断 BusinessHub 的认证、商品、订单或发布协议。
- 下面的 Provider、Storefront API、Shopify token、Medusa 模块等只作为外部系统的**适配器候选**；真正接入前需向 BusinessHub/目标平台的官方团队核实 API 文档、授权方式、数据处理协议、速率限制和商业许可。
- 当前项目可以先以本地/演示数据完成“商品—站点生成—运营自动化—任务”体验，再把数据层封装为可替换的 adapter，不应把某一参考平台的字段名硬编码成产品事实。

## 2. 来源总览

| 来源 | 类型 / 状态 | 许可或使用边界 | 对当前项目的价值 |
|---|---|---|---|
| [Shopify/Dawn](https://github.com/Shopify/dawn) | Shopify 的 source-available 参考主题，README 标明 HTML-first、JS only as needed、服务端渲染和 Online Store 2.0 | [LICENSE.md](https://raw.githubusercontent.com/Shopify/dawn/main/LICENSE.md) 允许的权利限于开发与 Shopify 软件/服务集成或按条件分发 Shopify 主题；**不是通用 MIT 模板** | 借鉴区块化主题、渐进增强、性能/可访问性作为验收标准；不复制代码、图片、主题资产或品牌表达 |
| [medusajs/medusa](https://github.com/medusajs/medusa) | 开源电商平台和可定制框架；README 列出 Store/Admin API、产品/购物车/订单/支付模块、工作流和模块化单体结构 | [LICENSE](https://raw.githubusercontent.com/medusajs/medusa/develop/LICENSE) 说明主体为 MIT；[ENTERPRISE-LICENSE.md](https://raw.githubusercontent.com/medusajs/medusa/develop/ENTERPRISE-LICENSE.md) 明确部分 RBAC/SSO 材料为商业许可 | 借鉴领域模块、工作流/事件、Provider 抽象和 admin/store API 分界；不要把 Enterprise 目录或实现带入本项目 |
| [vercel/commerce](https://github.com/vercel/commerce) | Next.js Commerce 旧仓库；README 明确标为 archived/deprecated，开发迁移到 `vercel/shop` | [license.md](https://raw.githubusercontent.com/vercel/commerce/main/license.md) 为 MIT；归档状态意味着不应作为新项目的最新基线 | 借鉴“更换 commerce provider 而保留 storefront 层”的 adapter 思路；不能把旧仓库的 Shopify 实现当作 BusinessHub 合同 |
| [vercel/shop](https://github.com/vercel/shop) | Vercel Shop 当前参考；README 将 Shopify 负责 commerce、Next.js 负责 app/storefront、Eve 负责 agent，并提供结构化数据、`/llms.txt`、缓存失效等说明 | [LICENSE](https://raw.githubusercontent.com/vercel/shop/main/LICENSE) 为 MIT；其中 Shopify/Vercel 服务、凭据和品牌仍受各自条款约束 | 借鉴 commerce provider 与 storefront 的边界、AI agent 默认关闭/权限与花费保护、面向机器读取的站点输出；不宣称 BusinessHub 兼容这些 API |
| [Shopify Theme Store — Prestige](https://themes.shopify.com/themes/prestige/presets/prestige) | 优质商业主题展示页，定位为高端品牌，公开页描述 30+ 可配置区块、性能和可访问性重点 | 页面显示 **$400 USD**，由 Maestrooo 提供；这是商业主题/素材展示，不是可复制的开源实现 | 借鉴内容层级、品牌叙事、可配置 section 的产品需求和“性能/可访问性”检查项；不下载、截取或复刻其图片、字体、文案、布局细节 |

## 3. 逐项借鉴与落地方式

### 3.1 Shopify Dawn：用“少 JavaScript + 结构化区块”做稳健默认值

**公开资料观察**（以仓库 README 和 LICENSE 为准）：

- Dawn 将自己定位为 HTML-first、JavaScript only as needed、服务器渲染、渐进增强，并把功能默认设为“不添加，除非有明确质量收益”。
- README 建议用它作为 Shopify 主题开发起点，同时强调提交到 Theme Store 的主题需要与 Dawn 有实质差异。
- README 还提到 Theme Check 与 Lighthouse CI，用于持续验证主题质量；许可证只允许特定 Shopify 集成/分发场景。

**当前项目可采用的原则**：

1. 站点生成器将 Hero、商品集合、富文本、FAQ、CTA 等设计为版本化 `PageBlock`，每个区块有稳定 schema；不要把任意 React 组件树直接序列化。
2. 页面首屏优先输出语义 HTML 和可用的静态内容；交互增强（筛选、抽屉、预览）才加载客户端逻辑。
3. 把链接有效性、图片 alt、键盘焦点、响应式布局、首屏性能列为发布前检查，而不只做视觉截图检查。
4. 从 Dawn 借鉴“功能克制”而非其代码。当前项目的 `docs/ui-design-system.md` 已要求信息优先、复杂性分层和状态不只依赖颜色，可与该原则结合。

**不能做的事**：

- 不能把 Dawn 的 Liquid、JavaScript、主题图片、CSS 或组件文件复制到本项目作为通用模板。
- 即使代码层面看似可复用，也要遵守其 LICENSE 中关于 Shopify 互操作/分发的限定；若未来真的要做 Shopify 主题，另行进行许可证审查。

### 3.2 Medusa：把商品/订单/支付与站点呈现、工作流分开

**公开资料观察**：

- README 把 Medusa 描述为构建 B2B、DTC、marketplace 等应用的 commerce building blocks，并列出 product、cart、order、pricing、payment 等模块。
- 仓库结构将 Store/Admin API、核心流程、Commerce Modules、基础设施模块、Provider、Admin dashboard 和集成测试分开；这为模块化单体或未来拆分提供清晰边界。
- `LICENSE` 说明主体 MIT，但 `ENTERPRISE-LICENSE.md` 明确 RBAC 和 SSO 等列出的目录/文件是 Enterprise Materials，需要有效商业协议。

**当前项目可采用的原则**：

1. 沿用产品域模型中的边界：`Catalog` 负责 Product/Variant/Price，`Site & Presentation` 负责 Page/Theme/Navigation，`Release` 负责校验/发布/回滚，`Commerce`（订单、支付、履约）后置。
2. 异步导入、发布、自动化和通知使用任务/事件；业务写入和 Outbox 事件保持幂等，避免 UI 直接跨模块写表。
3. 外部库存、价格、订单等来源通过 `Connector`/provider 适配，记录外部 ID、同步时间和权威来源，不把 Medusa 的字段直接当成 BusinessHub 事实。
4. 可借鉴模块化和工作流设计，但不要复制 Medusa Enterprise 的 RBAC/SSO 实现或目录；本项目的多租户权限应自行设计、实现并另行审查许可证。

### 3.3 Vercel Commerce（归档）：provider adapter 是边界，不是产品承诺

**公开资料观察**：

- README 明确该仓库已归档且模板已废弃，开发迁移到 `vercel/shop`。
- 旧模板把 Shopify provider 封装在 `lib/shopify`，并说明其他 provider 可以替换该层而保留大部分 storefront；README 同时列出 BigCommerce、Medusa、Saleor 等候选。
- 旧仓库许可证为 MIT，但“可用”不等于“当前推荐”：归档状态意味着版本、依赖和安全更新要重新评估。

**当前项目可采用的原则**：

- 定义 `CatalogProvider`、`ContentProvider`、`PublishProvider` 等窄接口；演示阶段接本地 fixture，之后再接已核实的 BusinessHub API。
- 在 API 边界保留 `source`, `external_id`, `synced_at`, `sync_status`，把同步冲突、重试和 webhook 幂等作为一等状态。
- 站点前台不应依赖后台某个 provider 的内部对象；使用项目自己的 Product/Content/PageBlock DTO 和版本化 schema。

**注意**：不能因为旧仓库列出 Shopify/Medusa，就说 BusinessHub 已有同等 provider 或官方适配。这个结论必须等 BusinessHub 官方资料或真实 API 验证。

### 3.4 Vercel Shop：将 commerce、storefront、agent 三层显式隔离

**公开资料观察**（当前 README）：

- README 将职责拆成 Shopify（catalog/cart/checkout/customer/policy）、Next.js（路由、Server Components、缓存/失效、metadata、Markdown、`/llms.txt`、结构化数据）和 Eve（agent session/tools/connections）。
- Shopify token、权限 scope、环境变量是部署前提；customer authentication 和 Shop Agent 默认关闭。
- README 要求启用 agent 前配置 AI Gateway、bot protection、隐私与花费保护；这不是“加一个聊天框”这么简单。
- README 同时描述单 locale 默认、Markets/i18n 技能、Webhook 驱动缓存失效等可选能力。

**当前项目可采用的原则**：

1. 站点内容发布层、商品/订单来源层和 GPT agent 层分开；GPT 只通过显式工具调用、授权 scope 和审计记录访问资源。
2. AI 相关能力默认关闭或按租户/站点开启；发布、价格、订单、删除等高风险动作必须经过策略和人工确认。
3. 为独立站预留机器可读输出（结构化商品数据、sitemap、robots 和可选 Markdown 表示），但先核实目标站点/BusinessHub 的 SEO 与爬虫要求。
4. 外部 webhook 触发缓存或同步时，保存事件 ID、签名验证结果和处理状态；不要以浏览器刷新作为一致性机制。

**不能做的事**：

- 不能把 Shopify 的 Storefront token、权限名或 Eve/Shop Agent 协议当成 BusinessHub 的 API 契约。
- 不能开启面向消费者的 AI agent 而不评估隐私、提示注入、越权调用、bot protection 和费用上限。

### 3.5 Shopify Prestige：借鉴“品牌叙事与配置密度”，不复制商业主题

**公开页观察**：

- Prestige 的公开页面将其定位为高端、品牌导向的主题，展示“30+ highly configurable sections”，同时强调性能和 accessibility。
- 页面显示价格 **$400 USD**，供应商为 Maestrooo；页内图片、文案和视觉呈现是商业主题资产。

**当前项目可采用的原则**：

- 把模板选择呈现为“视觉方向 + 适用场景”，而不是堆满技术选项；当前站点生成器中的 `Minimal Atelier`、`Soft Goods`、`Objects / 01` 可继续用简短定位帮助商家做选择。
- 允许商家在右侧 inspector 配置有限字段（首屏标题、描述、图片、CTA、商品集合），将低频设置收进检查器，符合 `docs/ui-design-system.md` 的信息分层。
- 将“高端感”落在留白、排版、图片比例、内容层级和可读性检查，不用复制 Prestige 的图片、字体、文案、版式或具体 section。
- “30+ 区块”不是 MVP 指标。首版应优先做 5–8 个高频区块，并提供预览、保存草稿、差异检查和回滚；扩展按商家任务而非主题数量驱动。

**不能做的事**：

- 不下载、截取或打包 Shopify Theme Store 页面中的图片、截图、字体、文案、图标和主题代码。
- 不以“参考”之名复刻 Prestige 的独特页面编排、品牌标题或营销素材；若采购主题或使用其代码，必须单独取得许可并保留授权记录。

## 4. 对当前项目的具体映射

当前 `app/src/App.tsx` 已表达出一条可演示的运营闭环：总览、商品、站点生成、运营自动化、任务；当前设计系统进一步规定了深海军蓝导航、白色工作表面、品牌蓝主行动、青绿成功状态、低饱和告警、预览画布和检查器分层。结合上述来源，建议保持以下映射：

| 当前区域 | 参考启发 | 可落地动作（不依赖外部官方集成） |
|---|---|---|
| 总览 | Medusa Admin 的模块化管理思路；Vercel Shop 的状态/缓存可观测性 | 展示站点健康、待审核商品、自动化运行、任务；每个指标链接到对应资源，并标明时间范围和数据来源 |
| 商品 | Medusa Catalog 与 provider adapter 分界 | Product/Variant/Price 先使用项目 DTO；导入、校验、AI 草稿、审核、站点上架分成状态，不把内容生成直接改成线上事实 |
| 站点生成 | Dawn 的区块化/渐进增强；Prestige 的可配置 section 和品牌叙事 | 维护版本化 PageBlock、模板选择、桌面/移动预览、右侧 inspector；发布前做图片/链接/SEO/可访问性检查 |
| 运营自动化 | Medusa workflows/events；Vercel Shop 的 agent 默认关闭与安全开关 | 触发器和动作使用白名单；GPT 生成建议/任务，不默认发布；每次运行保存输入快照、权限、结果、失败和重试 |
| 任务 | 产品域模型中的 Task/AutomationRun | 让导入错误、缺图、发布失败、低库存等事件生成带来源的任务；防止同一 event 重复创建任务 |
| 前台输出 | Dawn 的语义 HTML 和性能；Vercel Shop 的结构化数据/机器可读表面 | 为商品、集合、文章建立稳定 URL、metadata、sitemap/robots 计划；先验证目标平台支持范围再接 API |

## 5. 许可与素材使用清单

### 可借鉴（原则/需求层）

- 公开 README 中描述的架构思想、问题分解和质量指标：如模块边界、渐进增强、性能/可访问性、provider adapter、事件/工作流、AI 默认关闭和权限最小化。
- 本项目自行设计的实体、状态、页面信息架构、交互流程和 design tokens。
- 在许可证允许的情况下使用仓库内的通用思想；实施前仍需保留版本号、URL 和许可证记录。

### 不应直接复制

- 任何仓库的源代码、主题代码、独特 UI 组件实现，除非项目许可证和目标分发方式明确允许，并按要求保留版权/许可文本。
- Shopify Theme Store（尤其 Prestige）的图片、截图、字体、文案、主题代码、品牌名称和独特版式。
- Shopify、Medusa、Vercel、Maestrooo 的商标、logo 或“官方集成/认证”措辞，除非取得授权并能提供证明。
- 外部 API token、示例商店的真实数据、客户资料和生产凭据。

### 每次接入前的最小审查

1. 固定记录上游 URL、仓库 commit/tag、检索日期和许可证原文。
2. 确认目标是“借鉴概念”“依赖库”“复制代码”还是“主题/素材使用”；四者许可风险不同。
3. 检查许可证是否允许当前 SaaS、商用、再分发和修改，尤其注意 Medusa Enterprise 与 Shopify/Dawn 的附加限制。
4. 对外文案只写“兼容性待验证”“计划支持”或“受某规范启发”，不能写“已集成”“官方合作”或“认证”。
5. 将 API schema、权限 scope、webhook 签名和数据处理协议以官方文档为准，公开 GitHub README 只作为初步参考。

## 6. 结论与下一步

1. **MVP 先做自己的域模型与可替换数据适配层**：以现有总览、商品、站点生成、自动化、任务为产品骨架，落地草稿—审核—发布—回滚和任务可追溯。
2. **优先吸收 Dawn 的质量习惯与 Medusa 的边界习惯**：语义/性能/可访问性作为发布检查；商品、内容、站点、发布和自动化模块不跨表直写。
3. **把 Vercel Shop 当作 AI/Storefront 分层参考**：agent 默认关闭、工具调用需授权和审计；不把 Shopify 或 Eve 协议当 BusinessHub 协议。
4. **视觉只借鉴方向**：从 Prestige 观察品牌叙事、留白和 section 配置密度，使用本项目自己的 tokens、素材和文案。
5. **真正对接 BusinessHub 前建立核实清单**：取得官方 API/SDK 文档、认证流程、商品/内容/发布对象、webhook、速率限制、错误码、数据驻留和商业条款，并用契约测试验证 adapter。 
