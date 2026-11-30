# GPT BusinessHub 独立站商家：产品域模型与信息架构

> **文档状态**：MVP 领域基线（可供产品、设计、后端和数据团队评审）  
> **适用对象**：使用 GPT BusinessHub 经营独立站的品牌商家、运营团队和代运营机构  
> **目标**：把“商品—站点—内容—发布—运营”串成一条可追踪、可回滚、可自动化的经营链路。本文件只定义产品和数据边界，不规定前端实现。

## 0. 产品假设与设计原则

GPT BusinessHub 是面向独立站商家的 SaaS 工作台。商家在其中维护商品和品牌内容，通过一个或多个站点对外发布，并使用 GPT 辅助生成、检查和执行运营工作。消费者只访问发布后的独立站，不直接进入商家工作台。

核心原则：

1. **商家数据归属租户**：所有资源都可追溯到 `tenant_id`；跨租户读取和写入默认禁止。
2. **草稿与线上分离**：任何编辑先进入草稿，发布是有版本号的显式动作；线上版本不因保存草稿而改变。
3. **内容和商品解耦**：商品是可售卖的结构化事实，内容是可编辑的表达；页面只引用二者，不复制主数据。
4. **自动化可解释、可暂停、可重放**：每次运行保留触发来源、输入快照、动作结果和失败原因，GPT 产出必须经过规则或人工确认才可影响线上内容。
5. **权限最小化**：默认按租户隔离，再按站点、资源和动作授权；敏感动作（发布、域名、批量删除）需要明确权限。
6. **先可运营，再求全**：MVP 先覆盖一个商家从入驻到发布首个商品站点的闭环，不在首版承诺完整订单、支付、广告和多仓库存。

### 0.1 术语

| 术语 | 定义 |
|---|---|
| 租户（Tenant） | 一个商家组织或代运营客户空间，拥有独立数据边界、成员和账单/配额。 |
| 站点（Site） | 租户对外运营的一个独立站品牌/域名及其页面、主题和发布环境。 |
| 商品（Product） | 面向消费者展示和销售的商品主记录；可含多个 SKU/变体。 |
| 内容（Content） | 独立于商品的页面、文章、FAQ、公告、导航等可编辑内容。 |
| 发布（Release） | 将选定版本的商品、页面、主题和配置作为一个可审计单元推到线上。 |
| 运营工作流（Automation） | 由事件或定时器触发，执行规则、GPT 建议、通知或任务创建的一组动作。 |
| 任务（Task） | 需要一个或多个成员完成的可追踪工作项，可来自人工创建或自动化。 |

## 1. 目标用户与职责

### 1.1 用户角色

| 角色 | 典型目标 | 首版所需能力 |
|---|---|---|
| 商家所有者/管理员 | 建立品牌站点、控制成员和上线风险 | 创建租户/站点、管理域名与成员、全量查看、发布/回滚、审计 |
| 商品/采购经理 | 维护商品事实、价格和库存可售性 | 导入/编辑商品与 SKU、批量校验、设置站点可见性 |
| 内容/品牌编辑 | 维护品牌表达和转化页面 | 编辑页面、文章、FAQ、SEO、媒体，提交审核 |
| 运营/增长经理 | 定期上新、促销、内容分发和复盘 | 创建发布、配置简单自动化、查看任务与运行记录 |
| 客服/审核人员 | 检查内容、处理异常和客户反馈 | 查看线上内容、标记问题、执行被授权的任务；不能直接改价格或发布 |
| 代运营机构成员（可选） | 同时服务多个商家 | 机构租户下的客户空间成员隔离；仅访问被授权客户站点 |
| 消费者（外部） | 浏览、搜索和购买商品 | 只读访问已发布站点；不属于工作台成员体系 |

### 1.2 典型 JTBD

- “我有一批 SKU，希望在不破坏线上页面的情况下导入、补齐图片和 SEO，并一次发布。”
- “我想让 GPT 根据品牌语气生成商品描述，但需要看到来源、差异和审核状态后再上线。”
- “我想知道上周哪些页面被谁改过、为什么没有发布，以及失败时如何恢复到上个稳定版本。”
- “我希望低库存、内容过期和发布失败自动生成任务并通知负责的人，而不是依赖群聊提醒。”

## 2. 信息架构（工作台与站点）

工作台一级导航建议固定为：

1. **总览**：站点健康、待审核/待发布任务、自动化失败、关键经营指标（MVP 先做状态卡，不做完整 BI）。
2. **站点**：站点列表、主题、页面、导航、域名、SEO 默认配置、发布历史。
3. **商品**：商品列表、分类/集合、SKU/变体、价格、媒体、站点上架状态、导入校验。
4. **内容**：页面、文章/公告、FAQ、媒体库、翻译/本地化状态。
5. **发布**：草稿差异、审核、发布队列、历史版本、回滚。
6. **运营自动化**：规则/工作流、运行记录、失败重试、暂停开关。
7. **任务**：我的任务、团队看板、SLA/逾期、来源和关联资源。
8. **团队与设置**：成员、角色、站点权限、租户设置、审计日志、配额/集成。

站点前台建议的最小信息架构：

- 首页（品牌卖点、主推商品、内容入口）
- 商品列表/集合页
- 商品详情页（商品事实、媒体、FAQ、SEO）
- 内容详情页（文章/公告）
- 关于/联系/政策页
- 404 与系统状态页

页面不直接持有商品字段，使用 `ProductReference` 或 `CollectionReference` 区块引用商品/集合。这样商品改名、换图或下架后，所有引用可被检查，而不产生多个不一致副本。

## 3. 核心领域实体

以下实体是产品概念和 API 边界的基线。字段名为建议名，不要求一次性全部落库。

### 3.1 租户、身份与权限

#### Tenant（租户）

- `id`, `name`, `slug`, `status`（trial/active/suspended/closed）
- `default_locale`, `timezone`, `plan`, `quota`
- `created_at`, `updated_at`

一个租户是所有商家数据的顶层归属。租户关闭后数据进入保留/导出期，不立即物理删除。租户不能被普通成员创建跨租户引用。

#### User / Membership

- `User`：登录身份（`id`, `email`, `display_name`, `locale`, `status`）。
- `Membership`：用户加入租户的关系（`tenant_id`, `user_id`, `role_ids`, `status`, `invited_by`）。
- 同一用户可加入多个租户，但每次请求必须明确当前租户上下文；不可把一个租户的成员资格当成另一个租户授权。

#### Role / Permission / PolicyBinding

权限采用“角色模板 + 资源范围 + 动作”的组合：

- 动作：`read`, `create`, `update`, `delete`, `submit_review`, `approve`, `publish`, `rollback`, `manage_settings`。
- 资源：`tenant`, `site`, `product`, `content`, `release`, `automation`, `task`, `asset`, `audit_log`。
- 范围：租户全局、指定 `site_id`、指定集合/资源；默认拒绝。
- 建议内置角色：Owner、Admin、Merchandiser、Editor、Operator、Reviewer、Viewer。角色可复制成租户自定义角色。

MVP 必须在服务端校验权限，不以 UI 隐藏按钮作为安全边界。发布、回滚、域名验证、批量删除、导出成员数据需要单独动作权限，并写入审计日志。

### 3.2 站点与品牌呈现

#### Site（站点）

- `id`, `tenant_id`, `name`, `slug`, `status`（setup/active/paused/archived）
- `default_locale`, `supported_locales`, `currency`, `timezone`
- `brand_profile_id`, `theme_id`, `current_release_id`
- `created_at`, `updated_at`

一个租户可拥有多个站点；站点之间默认不共享线上配置，商品和内容可通过显式关联复用。

#### Domain / SiteEnvironment

- `Domain`：`site_id`, `hostname`, `kind`（custom/subdomain/preview）, `verification_status`, `is_primary`。
- `SiteEnvironment`：`site_id`, `name`（draft/preview/production）, `current_release_id`。

MVP 只支持每站点一个生产环境、一个系统预览域名和一个主自定义域名；DNS/SSL 验证应是异步状态机，不能阻塞工作台其他编辑。

#### Theme / Page / PageBlock / Navigation

- `Theme`：站点的设计令牌、模板版本和可配置槽位。
- `Page`：`site_id`, `type`（home/collection/product/content/custom/system）, `path`, `locale`, `status`, `seo`, `version`。
- `PageBlock`：`page_id`, `type`, `position`, `props`, `bindings`；`bindings` 存引用而非复制商品事实。
- `Navigation` / `NavigationItem`：站点级菜单、目标类型和排序。
- `Redirect`：旧路径到新路径的映射，发布时校验冲突。

MVP 页面编辑器可先提供有限区块（Hero、商品集合、富文本、图片、FAQ、CTA），通过 `block_type + versioned_props` 扩展，避免把任意前端组件直接暴露为数据契约。

### 3.3 商品与商品信息

#### Product（商品）

- 识别：`id`, `tenant_id`, `external_ref`, `handle`, `status`（draft/active/archived）。
- 展示：`title`, `subtitle`, `description`, `brand`, `category_id`, `tags`。
- 销售约束：`requires_shipping`, `tax_code`（如需要）、`availability`。
- 运营：`seo`, `default_media_ids`, `created_by`, `updated_by`, `version`。

商品描述应区分“事实字段”和“GPT 建议字段”：事实字段（规格、原产地、材质、合规声明）由商家确认；文案建议带 `generated_by`, `source`, `prompt_version`, `review_status`，不得静默覆盖已批准事实。

#### ProductVariant / Price / InventorySnapshot

- `ProductVariant`：`product_id`, `sku`, `option_values`, `barcode`, `weight`, `status`。
- `Price`：`variant_id`, `currency`, `amount_minor`, `compare_at_minor`, `effective_from/to`；金额始终使用最小货币单位和 ISO 货币码。
- `InventorySnapshot`：`variant_id`, `available`, `reserved`, `as_of`；MVP 只读同步/人工录入，不把它当作订单系统的权威库存。

#### Collection / ProductSitePublication

- `Collection`：站点或租户范围的商品集合，支持手动选择和简单规则（标签、分类、状态）。
- `ProductSitePublication`：`product_id`, `site_id`, `visibility`（hidden/draft/published）, `path`, `sort_order`, `published_at`。

商品主记录可服务多个站点，但上架、路径、SEO 和排序属于站点关联，不能放在 Product 的全局字段中。`handle` 在一个站点+语言下必须唯一。

#### ImportJob（导入任务）

记录 CSV/API 导入的来源、映射、校验结果、错误行和幂等键。导入先生成预览和错误报告，确认后才写入商品；大批量变更必须能按批次回滚或重新运行。

### 3.4 内容与媒体

#### ContentItem

统一内容抽象，`type` 至少包括 `page`, `article`, `announcement`, `faq`, `policy`；字段建议：

- `id`, `tenant_id`, `site_id`, `type`, `slug`, `locale`
- `title`, `summary`, `body`（结构化文档或受控富文本）, `seo`
- `status`（draft/in_review/approved/archived）, `version`, `published_at`
- `source`（manual/import/ai_assisted）, `review_status`

同一内容的多语言版本通过 `translation_group_id` 关联，不把翻译文本混在一个不可审计的 JSON 中。MVP 可以先支持单语言和手工复制翻译。

#### Asset（媒体资源）

- `id`, `tenant_id`, `storage_key`, `mime_type`, `width`, `height`, `bytes`, `alt_text`, `license`
- `hash`, `variants`, `scan_status`, `usage_refs`

上传应先进入扫描/处理状态，页面引用的是稳定的 Asset ID；删除前检查引用，并保留软删除窗口。MVP 需限制文件类型、大小和租户配额。

### 3.5 发布与版本

#### ChangeSet / Release

- `ChangeSet`：某次编辑涉及的资源和版本差异（资源类型、ID、基线版本、目标版本、变更摘要）。
- `Release`：`id`, `site_id`, `number`, `status`（draft/awaiting_review/approved/publishing/published/failed/rolled_back）, `created_by`, `approved_by`, `base_release_id`, `manifest`, `error`。
- `ReleaseItem`：发布清单中的 ProductSitePublication、Page、ContentItem、Theme、Navigation、Redirect 等资源及版本。

发布流程建议：创建草稿 → 计算差异 → 校验引用/SEO/权限 → 提交审核 → 审核批准 → 发布 → 健康检查 → 标记线上版本。任何步骤失败都保留失败发布，不覆盖上一个 `published` 版本。回滚以旧 Release 生成新的回滚发布，而不是直接改写历史。

#### AuditLog

不可变地记录 `actor`, `tenant_id`, `site_id`, `action`, `resource_type/id`, `request_id`, `before/after摘要`, `reason`, `created_at`。敏感字段只存脱敏摘要；支持按租户、站点、资源和时间查询。

### 3.6 运营自动化

#### AutomationDefinition

- `id`, `tenant_id`, `site_id?`, `name`, `status`（draft/active/paused/archived）
- `trigger`：事件（如 `product.created`、`release.failed`）、定时器或手动触发
- `conditions`：资源范围、标签、状态、时间窗等受控条件
- `actions`：创建任务、发送通知、调用 GPT 草拟、提交检查、请求审核
- `version`, `last_run_at`, `owner_id`

MVP 只支持白名单触发器和动作，禁止任意脚本执行。GPT 动作只能生成草稿/建议或创建任务；直接发布需要独立人工审批。

#### AutomationRun / ActionRun

保存 `run_id`, `definition_version`, `trigger_event_id`, `input_snapshot`, `status`, `started_at`, `finished_at`, `retry_count` 以及每个动作的输出摘要。使用事件 ID + 动作序号幂等，支持暂停后重试和死信队列。

### 3.7 任务与工作流

#### Task / TaskTemplate / WorkflowRun

- `Task`：`id`, `tenant_id`, `site_id?`, `title`, `description`, `status`（todo/in_progress/blocked/done/canceled）, `priority`, `assignee_id`, `reviewer_id`, `due_at`, `source_type/id`, `linked_resource_refs`。
- `TaskTemplate`：重复工作（上新、审核、发布检查）的字段、默认负责人、SLA 和检查清单。
- `WorkflowRun`：将多个 Task 按顺序或依赖组织起来，保存当前节点和上下文。

任务既可人工创建，也可由自动化生成。状态变更、负责人变更、完成/驳回需有时间线；关闭任务不能删除关联的发布或自动化运行记录。

### 3.8 可选但需预留的商业实体

MVP 不实现订单与结算，但数据边界应预留：`Customer`, `Cart`, `Order`, `Payment`, `Shipment`, `Refund`, `Promotion`。这些实体属于 Commerce 域，不能为了展示商品把支付、订单状态塞入 Product 或 Site。未来接入外部电商/支付时，通过 Connector 和异步事件同步，保留外部系统 ID。

## 4. 关键关系与一致性规则

```text
Tenant
 ├─ Membership / Role / AuditLog
 ├─ Site ── Domain / Theme / Page / Navigation / Release
 │          └─ ProductSitePublication ── Product ── Variant ── Price
 ├─ ContentItem / Asset
 ├─ AutomationDefinition ── AutomationRun
 └─ Task / WorkflowRun
```

1. **所有权**：Product、ContentItem、Asset 先归属 Tenant；Site 是可选的展示范围。任何关联创建时校验双方属于同一租户。
2. **站点可见性**：产品是否对外可见由 Product 状态、ProductSitePublication 状态、所属 Release 三者共同决定，不能只看 `Product.status`。
3. **版本并发**：编辑接口携带 `version` 或 ETag；版本不匹配返回冲突，不覆盖他人的草稿。
4. **发布原子性**：一个 Release 要么完整切换，要么保持旧版本；资源校验失败不产生部分线上结果。
5. **删除策略**：已发布资源默认归档/软删除；物理删除需无引用、权限和保留期检查。
6. **事件可靠性**：事务写入和领域事件使用 Outbox；消费者按 `event_id` 幂等。跨域调用不共享数据库表。
7. **时间与金额**：数据库统一 UTC 存储并返回带时区的 ISO 8601；展示时使用站点时区。金额使用整数最小单位，禁止浮点。
8. **GPT 追溯**：保存模型/版本、输入引用、提示模板版本、输出和审核者；不要把客户隐私或未授权数据放入提示。

## 5. MVP 用户旅程与验收边界

### 5.1 商家入驻与首站点初始化

1. 所有者注册并创建租户，选择默认语言、时区、货币。
2. 创建站点并选择基础主题，获得预览域名。
3. 邀请商品经理、编辑和运营人员，按站点授予角色。
4. 设置品牌名称、Logo、主色、联系信息和基础 SEO。
5. **验收**：新租户只能读取自己的数据；无商品时仍可预览首页；成员在被撤销后立即失去站点权限；初始化失败可重试且不重复建站。

### 5.2 导入商品并准备商品页

1. 商品经理上传 CSV 或逐条创建商品、SKU、价格和媒体。
2. 系统返回字段映射和逐行校验；错误行可修正后重试，成功行显示导入批次。
3. 编辑选择 GPT 辅助生成标题/卖点/描述，查看事实引用和差异，人工接受后进入草稿。
4. 商品经理将商品关联集合，设置站点路径、可见性和排序。
5. **验收**：缺少必填字段、重复 SKU、冲突路径、异常金额不能进入待发布；GPT 产出不会直接上线；导入可按批次审计。

### 5.3 编辑首页和内容并发布

1. 编辑在草稿环境调整首页区块、导航、FAQ 和 SEO，不影响线上站点。
2. 选择要发布的商品/页面，创建 Release，系统展示差异和引用检查结果。
3. 编辑提交审核；审核员查看差异、评论并批准或退回。
4. 有发布权限的运营点击发布，系统异步执行并显示进度、健康检查和线上版本号。
5. **验收**：发布失败不影响旧线上版本；成功后生产环境只显示同一 Release 的一致内容；每次发布可查看操作者和变更；回滚生成可审计的新 Release。

### 5.4 运营自动化与任务协作

1. 运营创建规则：“商品进入草稿且缺图”或“发布失败”时创建任务并通知指定角色。
2. 系统接收事件，创建唯一 AutomationRun 和 Task，写入来源资源。
3. 负责人处理任务、上传媒体或修正文案；审核员检查并关闭任务。
4. 失败运行可查看动作级错误并重试；管理员可暂停规则。
5. **验收**：同一事件不重复创建任务；停用规则不再消费新事件；任务逾期可筛选；所有自动化动作有运行历史。

### 5.5 MVP 明确不做

- 完整购物车、支付、订单、物流、退款和税务结算。
- 多仓实时库存、复杂促销/会员/订阅。
- 任意代码/脚本自动化、无审核的 GPT 自动发布。
- 多渠道同步（广告、社交、电商平台）和高级 BI 归因。
- 全自动多语言翻译与复杂本地法规合规判断。

## 6. 建议的 API 与数据结构边界

### 6.1 服务/模块边界

MVP 可先部署为模块化单体，但代码和数据库访问按以下边界组织，未来再拆服务：

| 模块 | 负责 | 不负责 |
|---|---|---|
| Identity & Tenancy | 登录、租户上下文、成员、角色、策略 | 商品或页面业务判断 |
| Site & Presentation | 站点、域名、主题、页面区块、导航、重定向 | 商品事实与订单 |
| Catalog | Product、Variant、Price、Collection、导入、站点上架 | 页面布局、支付 |
| Content & Asset | 内容版本、媒体上传/处理、翻译关联 | 发布切换策略 |
| Release | 差异、校验、审批、发布、回滚、健康检查 | 直接编辑商品/页面 |
| Automation | 定时/事件触发、动作编排、运行和重试 | 直接绕过权限写资源 |
| Work Management | Task、模板、工作流、评论和 SLA | 资源事实主数据 |
| Audit & Notification | 审计、站内/邮件通知、事件投递 | 业务资源所有权 |
| Commerce（后续） | 顾客、订单、支付、履约、退款 | MVP 站点编辑 |

### 6.2 REST API 建议

所有路径带租户上下文，推荐：`/api/v1/tenants/{tenantId}/...`；若使用当前租户头，也必须在服务端绑定并校验 `tenant_id`。

- 身份与成员：`GET/POST /memberships`、`PATCH /memberships/{id}`、`GET /roles`。
- 站点：`GET/POST /sites`、`GET/PATCH /sites/{siteId}`、`POST /sites/{siteId}/domains/verify`、`GET /sites/{siteId}/settings`。
- 商品：`GET/POST /products`、`PATCH /products/{id}`、`POST /products/import-jobs`、`GET /import-jobs/{id}`、`POST /products/{id}/site-publications`、`GET /collections`。
- 内容与媒体：`GET/POST /content-items`、`PATCH /content-items/{id}`、`POST /assets/upload-intents`、`POST /assets/{id}/complete`。
- 发布：`POST /sites/{siteId}/releases`、`GET /releases/{id}/diff`、`POST /releases/{id}/submit`、`POST /releases/{id}/approve`、`POST /releases/{id}/publish`、`POST /releases/{id}/rollback`。
- 自动化：`GET/POST /automations`、`PATCH /automations/{id}`、`POST /automations/{id}/pause`、`GET /automation-runs`、`POST /automation-runs/{id}/retry`。
- 任务：`GET/POST /tasks`、`PATCH /tasks/{id}`、`POST /tasks/{id}/transition`、`GET /workflow-runs/{id}`。
- 查询：统一支持 `cursor`, `limit`, `sort`, `status`, `updated_after`, `q`；详情返回 `version`, `updated_at`, `links` 和权限可用动作。

写操作遵循：

- 资源更新携带 `If-Match`/`version`；冲突返回 `409 VERSION_CONFLICT`。
- 导入、发布、媒体处理、域名验证、自动化运行均为异步，返回 `202`、资源 ID 和状态查询链接。
- 可重试写操作接受 `Idempotency-Key`；重复请求返回第一次结果。
- 错误采用稳定码（如 `TENANT_ACCESS_DENIED`, `VALIDATION_FAILED`, `RELEASE_CHECK_FAILED`），附字段级问题，不把内部堆栈返回客户端。
- 发布/回滚/批量操作要求 `reason`（可选时也建议记录），统一写审计日志。

### 6.3 事件边界

通过 Outbox 发布版本化事件，例如：

- `product.v1.created`, `product.v1.updated`, `product.v1.site_publication_changed`
- `content.v1.submitted_for_review`, `asset.v1.processed`
- `release.v1.created`, `release.v1.approved`, `release.v1.published`, `release.v1.failed`, `release.v1.rolled_back`
- `automation.v1.run_started`, `automation.v1.run_finished`, `automation.v1.run_failed`
- `task.v1.created`, `task.v1.overdue`, `task.v1.completed`

事件信封至少包含 `event_id`, `type`, `version`, `occurred_at`, `tenant_id`, `site_id?`, `actor_id?`, `resource`, `data`, `trace_id`。事件消费者不能依赖生产者数据库事务实时可见，应以事件中的资源版本或再读 API 为准。

### 6.4 存储和部署边界

- **关系型数据库**：租户、成员、商品、内容元数据、发布和任务的事务事实；所有租户表带 `tenant_id`，重要表加复合唯一索引。
- **对象存储**：原始媒体、处理后的图片、导出文件；数据库只保存 metadata 和稳定 key。
- **队列/任务运行器**：导入、媒体处理、发布、自动化、通知；有重试上限和死信记录。
- **缓存**：会话、权限短缓存、预览读缓存；不作为商品/发布事实来源。
- **搜索（后续或轻量启用）**：商品/内容全文搜索，索引必须带租户过滤；不能绕过主库权限。
- **遥测**：按租户、站点、Release 和 AutomationRun 关联 trace，敏感字段脱敏。

## 7. 后续扩展路线

### Phase 0：MVP 交付（0–3 个月）

- 单租户隔离、成员/角色、一个站点和预览域名。
- Product + Variant + Price + Asset，CSV 导入和商品/集合页。
- 有限区块页面、内容/FAQ/SEO，草稿—审核—发布—回滚。
- 基础任务、事件触发自动化（创建任务/通知）、审计日志。
- GPT 仅用于生成草稿、校验和改写建议，所有线上变更人工确认。

### Phase 1：可重复经营（3–6 个月）

- 多语言内容、翻译组、地区货币/价格表和多站点复用。
- 站点模板/主题版本、批量编辑、定时发布、发布前链接/SEO/图片质量检查。
- 自动化条件/分支、任务模板和 SLA、邮件/Slack 等通知连接器。
- 基础经营仪表盘：访问、商品曝光、内容发布、发布失败和任务完成率。

### Phase 2：商业闭环（6–12 个月）

- Commerce 域：顾客、购物车、订单、支付、履约、退款；接入外部支付/物流并明确系统权威。
- 库存同步、促销、优惠码、订阅商品；幂等和对账优先于 UI 丰富度。
- 多环境（preview/staging/production）、审批策略、定时/分批发布和变更窗口。
- GPT 运营 Copilot：基于授权数据生成周报、候选实验和任务，不直接执行高风险操作。

### Phase 3：规模化与生态（12 个月后）

- 代理/集团多租户管理、跨站点模板市场、细粒度 ABAC 和审计导出。
- 多渠道发布（社媒、广告、市场平台）、实验与归因、实时搜索和推荐。
- 工作流编排器、外部 Webhook/Connector、可验证的 AI 工具调用与策略沙箱。
- 数据仓库、分层指标定义、区域合规、数据驻留和企业 SSO/SCIM。

## 8. MVP 成功指标与风险检查

建议首版跟踪可直接证明闭环的指标：

- 新租户从创建到首个站点成功发布的中位时长。
- 首次导入成功率、商品字段完整率、发布失败率和回滚耗时。
- 草稿到审核的周转时间、自动化重复任务率、任务按期完成率。
- GPT 建议采纳率、人工驳回原因、AI 产出导致的线上回滚次数。
- 租户隔离/权限拒绝测试通过率、审计覆盖率和异步任务死信率。

上线前必须演练：跨租户访问、成员撤销即时生效、并发编辑冲突、发布中断、回滚、重复 Webhook、导入重复提交、媒体病毒/格式校验、备份恢复和租户导出。以上检查是产品域模型的一部分，而不是上线后的补丁。
