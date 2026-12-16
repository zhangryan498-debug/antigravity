# 独立站运营自动化工具 UI 设计系统

> **定位**：面向独立站经营者和运营团队的「可控增长工作台」。
> **文档状态**：设计基线 v1.0，可作为视觉、交互和前端实现的共同契约。
> **目标**：让用户在同一个工作区内完成「建站 → 上架 → 自动化运营 → 观察结果 → 迭代」，并始终知道当前状态、下一步和风险。

---

## 1. 品牌与审美定位

### 1.1 设计判断

**品牌关键词：清晰、可靠、有掌控感、少打扰但有洞察。**

独立站运营同时涉及内容、商品、订单、营销和技术配置。工具不应再制造信息噪音，因此采用“安静的专业感（quietly premium）”而非电商后台常见的高饱和、强警报风格：

- **信息优先于装饰**：颜色主要用于状态和行动层级，插画只用于空状态和成功反馈。
- **数据密度可调**：默认让关键数字、任务和异常一眼可见；列表提供舒适/紧凑两档密度。
- **把复杂性分层**：常用操作在主画布，低频配置在右侧检查器或抽屉，避免把“高级设置”铺满首屏。
- **结果导向**：每个页面都回答「现在发生了什么」「需要我做什么」「做完会影响什么」。
- **可信而不夸张**：成功使用积极的青绿色；告警解释原因和建议，不使用无意义的红色轰炸。

### 1.2 语气与文案

- 用动作和结果命名：`发布站点`、`恢复同步`、`查看受影响订单`，不要使用模糊的 `确定`、`处理`。
- 对用户可见的错误说明“发生了什么 + 如何恢复”；不暴露堆栈、请求 ID（可放在“复制诊断信息”）。
- 量化收益时同时展示口径和时间范围，例如 `转化率 3.8% · 近 7 天`，不只展示大号百分比。
- 自动化动作必须明确影响范围：`将影响 248 位订阅者`，危险动作使用二次确认。
- 首次使用给出路径型引导，不用覆盖式长教程；每一步最多一个主行动。

### 1.3 色彩策略

主背景使用冷暖平衡的浅灰蓝，白色作为工作表面；品牌蓝承担主操作和链接，青绿色承担完成/健康状态，琥珀和红色只用于真正需要注意的情况。颜色必须始终配合文字、图标或形状，不单独承担状态含义。

---

## 2. Design tokens

> 下列 token 是实现基线。CSS 变量、设计工具变量和组件 API 应引用语义 token，避免页面直接使用 primitive 色值。

### 2.1 色彩 tokens

#### Primitive

| Token | 值 | 用途 |
|---|---|---|
| `color.navy.950` | `#0F1B2D` | 深色导航/高对比文字 |
| `color.navy.900` | `#132238` | 标题、主文字 |
| `color.navy.700` | `#33465F` | 次级文字 |
| `color.navy.500` | `#687B93` | 占位符、辅助说明 |
| `color.navy.300` | `#B5C2D1` | 禁用文字、弱分割线 |
| `color.blue.600` | `#2463EB` | 品牌主色、主按钮 |
| `color.blue.700` | `#1E4FC4` | hover/active |
| `color.blue.100` | `#E8F0FF` | 选中背景、品牌提示底色 |
| `color.teal.600` | `#0B947A` | 健康、已完成、增长正向 |
| `color.teal.100` | `#E3F7F1` | 成功底色 |
| `color.amber.700` | `#A96800` | 警告文字、待处理 |
| `color.amber.100` | `#FFF3D6` | 警告底色 |
| `color.red.600` | `#C24149` | 错误、危险动作 |
| `color.red.100` | `#FDEAEC` | 错误底色 |
| `color.indigo.600` | `#5666CC` | 自动化/实验性模块标识 |
| `color.white` | `#FFFFFF` | 卡片和浮层表面 |
| `color.canvas` | `#F6F8FB` | 应用背景 |
| `color.border` | `#DFE7F0` | 默认边框 |
| `color.border.strong` | `#C7D3E0` | 输入框、表格边界 |

#### Semantic

| Token | 默认映射 | 实现规则 |
|---|---|---|
| `color.bg.canvas` | `color.canvas` | 全局应用背景，不放大面积彩色渐变 |
| `color.bg.surface` | `color.white` | 卡片、抽屉、检查器 |
| `color.bg.subtle` | `#F0F4F8` | 表头、分组、禁用区域 |
| `color.text.primary` | `color.navy.900` | 正文对比度至少 7:1（AA/AAA 目标） |
| `color.text.secondary` | `color.navy.700` | 说明文字至少 4.5:1 |
| `color.text.muted` | `color.navy.500` | 不承载唯一关键信息 |
| `color.action.primary` | `color.blue.600` | 白字；按钮 hover 使用 `blue.700` |
| `color.action.secondary` | `color.white` + `border` | 次要行动，不与主按钮竞争 |
| `color.focus` | `#7BA6FF` | 2px 外描边，不能仅依赖颜色变化 |
| `color.status.success` | `color.teal.600` | 同时显示文字或对勾 |
| `color.status.warning` | `color.amber.700` | 同时显示说明和下一步 |
| `color.status.danger` | `color.red.600` | 破坏性动作和阻断错误 |
| `color.status.info` | `color.blue.600` | 帮助性提示、同步状态 |

**对比度要求**：正文/图标与背景至少 4.5:1，大号文字至少 3:1，焦点态与相邻色至少 3:1。图表中不要仅用红绿区分；正负值同时用 `↑/↓`、文字或线型。

### 2.2 字体与排版 tokens

```text
font.family.ui      = Inter, "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif
font.family.mono    = "SFMono-Regular", Consolas, "Liberation Mono", monospace
font.weight.regular = 400
font.weight.medium  = 500
font.weight.semibold= 600
font.weight.bold    = 700
```

中文优先保证字面清晰；数字和英文字母使用 Inter，金额、订单号、代码使用等宽字体。字号以 4px 基线递增：

| Token | 字号 / 行高 | 典型用途 |
|---|---|---|
| `type.display` | `32px / 40px`, 600 | 页面关键指标/发布成功标题（每屏最多 1 个） |
| `type.heading-xl` | `24px / 32px`, 600 | 页面标题 |
| `type.heading-lg` | `18px / 26px`, 600 | 卡片标题、检查器分组 |
| `type.heading-md` | `16px / 24px`, 600 | 表格/区块标题 |
| `type.body` | `14px / 22px`, 400 | 默认正文、控件文字 |
| `type.body-medium` | `14px / 22px`, 500 | 标签、按钮、表格重点 |
| `type.caption` | `12px / 18px`, 400 | 辅助说明、时间、元数据 |
| `type.overline` | `11px / 16px`, 600 | 仅用于小节分类，字距 `0.06em` |

排版规则：正文不低于 14px；标题与正文保持至少一档字号差；长段落最大宽度 680px；数字右对齐；表格表头 12px/500、行内容 14px。

### 2.3 间距 tokens

以 4px 为基数，组件内部优先使用 8 的倍数，保证视觉节奏可预测：

| Token | 值 | 典型用途 |
|---|---:|---|
| `space.0` | `0px` | 无间距 |
| `space.1` | `4px` | 图标与文字、徽标内间距 |
| `space.2` | `8px` | 紧凑控件、标签 |
| `space.3` | `12px` | 表单字段、列表单元 |
| `space.4` | `16px` | 默认组件内边距 |
| `space.5` | `20px` | 卡片内容 |
| `space.6` | `24px` | 区块间距 |
| `space.8` | `32px` | 页面栅格间距 |
| `space.10` | `40px` | 大区块分隔 |
| `space.12` | `48px` | 页面顶部/首屏节奏 |
| `space.16` | `64px` | 空状态呼吸空间 |

页面内容边距：桌面 `32px`，中等屏幕 `24px`，移动端 `16px`。卡片默认内边距 20px；数据表格单元格水平 16px、垂直 12px。

### 2.4 圆角 tokens

| Token | 值 | 典型用途 |
|---|---:|---|
| `radius.none` | `0px` | 数据表连续边缘 |
| `radius.sm` | `6px` | 输入框、徽标、紧凑按钮 |
| `radius.md` | `10px` | 按钮、下拉、卡片 |
| `radius.lg` | `14px` | 页面卡片、抽屉 |
| `radius.xl` | `20px` | 模板预览、引导面板 |
| `radius.full` | `999px` | 状态点、头像、胶囊标签 |

圆角表达层级而非装饰：同一容器内保持一致，不叠加“圆角卡片里的圆角卡片”超过两层。

### 2.5 阴影与层级 tokens

| Token | 值 | 用途 |
|---|---|---|
| `shadow.none` | `none` | 默认表格、平面区域 |
| `shadow.sm` | `0 1px 2px rgba(15,27,45,.06), 0 2px 8px rgba(15,27,45,.04)` | 悬浮卡片、输入聚焦前的层次 |
| `shadow.md` | `0 8px 24px rgba(15,27,45,.12)` | 下拉、浮层、拖拽对象 |
| `shadow.lg` | `0 16px 40px rgba(15,27,45,.16)` | 对话框、模板预览 |
| `shadow.focus` | `0 0 0 3px rgba(123,166,255,.35)` | 键盘焦点的辅助光环 |

```text
z.base       = 0
z.sticky     = 10     // 表头、顶部栏
z.dropdown   = 100
z.overlay    = 200
z.modal      = 300
z.toast      = 400
z.tooltip    = 500
```

避免用阴影表示选中状态；选中优先使用 2px 品牌描边 + 浅蓝底色，拖拽时才提升阴影。

### 2.6 动效 tokens

动效用于说明因果和空间关系，不用于拖慢工作：

| Token | 值 | 典型用途 |
|---|---:|---|
| `motion.fast` | `120ms` | hover、颜色、勾选 |
| `motion.base` | `180ms` | 抽屉、下拉、列表变化 |
| `motion.slow` | `280ms` | 模态框、页面区块展开 |
| `motion.easing.standard` | `cubic-bezier(.2,.8,.2,1)` | 常规进入/位移 |
| `motion.easing.exit` | `cubic-bezier(.4,0,1,1)` | 离开/收起 |
| `motion.easing.spring` | `cubic-bezier(.2,1.2,.3,1)` | 拖拽释放、成功反馈（谨慎） |

- 抽屉从右侧进入 180ms；对话框缩放从 `0.98 → 1` 并淡入 180ms。
- 保存成功只做图标/文案变化，不闪烁整页。
- 任何动画遵守 `prefers-reduced-motion: reduce`：只保留即时状态变化，不使用位移和循环动画。
- 加载不使用无限旋转作为唯一反馈；优先骨架屏，超过 1 秒才显示进度信息。

---

## 3. 布局与导航

### 3.1 应用壳层

桌面基准尺寸为 `1440 × 900`：

```text
┌──────────────────────────────────────────────────────────────────────┐
│  顶部栏 64px：工作区切换 / 全局搜索 / 帮助 / 通知 / 用户             │
├──────────┬───────────────────────────────────────────────┬───────────┤
│ 侧导航    │ 页面标题栏（标题、范围、主行动）               │           │
│ 240px     ├───────────────────────────────────────────────┤ 检查器/   │
│           │ 内容区：最大宽度 1360px，水平居中                 │ 抽屉       │
│           │                                               │ 320px      │
└──────────┴───────────────────────────────────────────────┴───────────┘
```

- 顶部栏固定在视口上方；侧导航桌面固定，滚动时保持当前分组可见。
- 内容区采用 12 列栅格，列间距 24px；最低可用内容宽度 720px。
- 页面标题栏高 72px，标题左、范围/面包屑次之、主行动右对齐；标题栏滚动时可吸顶。
- 右侧检查器仅在编辑器上下文出现；宽 320px（最小 280px），可折叠为 48px 图标栏。
- 不使用全宽彩色 banner 抢夺主任务；重要系统状态使用标题栏下的可关闭告警条。

### 3.2 响应式断点

| 断点 | 行为 |
|---|---|
| `≥1280px` | 侧导航 240px；画布 + 检查器并排；数据表显示全部关键列 |
| `1024–1279px` | 侧导航可收缩到 72px；检查器改右侧抽屉；表格允许横向滚动 |
| `768–1023px` | 侧导航改顶部/抽屉；双栏卡片变单栏；画布工具栏合并 |
| `<768px` | 运营浏览和审批优先；编辑器进入“画布/检查器”互斥模式；表格转卡片或按列隐藏 |
| `<480px` | 页面边距 16px；主按钮可满宽；不把复杂画布压缩为不可操作的小窗 |

移动端不承诺完整搭建能力：可查看、评论、预览、发布审批；复杂拖拽建议提示“请在更大屏幕编辑”。

### 3.3 信息架构与导航

侧导航按用户任务而非数据对象分组：

1. **概览**：今日概览、待办与异常。
2. **店铺**：站点列表、页面、主题、域名与发布。
3. **商品与订单**：商品、库存、订单、客户。
4. **增长自动化**：自动化流程、营销活动、优惠券。
5. **数据**：销售、渠道、漏斗、归因。
6. **设置**：团队权限、集成、账单、审计日志。

规则：

- 当前项使用 3px 左侧品牌线 + `blue.100` 背景 + 文字/图标同时变色。
- 侧导航分组标题可折叠，但当前路径所在组不可自动折叠。
- 站点/工作区切换器显示名称、环境（生产/预览）和最近使用；切换前若有未保存编辑，先提示保存或放弃。
- 全局搜索支持页面、商品、订单、客户和帮助文档；结果必须显示类型、所属站点与更新时间。
- 面包屑只用于三级及以上页面；返回按钮不能替代浏览器后退。

---

## 4. 关键页面线框与交互

以下线框以 1440px 桌面为基准。每个页面必须有清晰的首要行动（Primary CTA）和可恢复的次要路径。

### 4.1 概览 Dashboard

```text
┌────────────────────────────────────────────────────────────────────┐
│ 概览                         站点：Aurora / 近 7 天       [导出] [⋯] │
├────────────────────────────────────────────────────────────────────┤
│ [待处理任务 8] [销售额 ¥128k ↑12%] [转化率 3.8% ↑0.4pp] [同步健康] │
├───────────────────────────────┬────────────────────────────────────┤
│ 销售与转化趋势（可切换指标）     │ 待处理任务                         │
│ [折线图 / 日期范围 / 渠道筛选]    │ ○ 审核 3 个自动化  [去处理]         │
│                               │ ! 2 个商品库存不足 [查看]            │
├───────────────────────────────┴────────────────────────────────────┤
│ 自动化运行概况                    最近活动 / 异常                  │
│ [运行中] [成功率] [节省时间]       时间线；失败项可展开原因与重试       │
└────────────────────────────────────────────────────────────────────┘
```

设计判断与实现：

- KPI 卡片只保留 4 个，点击进入带好筛选条件的详情；趋势必须显示比较周期和数据更新时间。
- 首屏先给行动和健康度，再给图表；没有数据时不渲染空坐标轴，改用同尺寸的解释型空状态。
- 图表 tooltip 支持键盘焦点，提供可访问的数据表切换；不能用颜色单独表示多个系列。
- “待处理任务”按阻断程度排序，显示预计影响范围和下一步，不按创建时间堆积。

### 4.2 店铺/项目列表

```text
┌────────────────────────────────────────────────────────────────────┐
│ 店铺                                      [搜索] [筛选] [+ 新建店铺] │
│ 全部 12    草稿 3    预览 4    已发布 5                            │
├────────────────────────────────────────────────────────────────────┤
│ □  店铺/域名       状态       最近发布       自动化       ⋯          │
│ □  Aurora          已发布     2 小时前        健康         [打开]     │
│ □  Mono Home       草稿       昨天            待配置       [继续编辑] │
├────────────────────────────────────────────────────────────────────┤
│ 选中后出现批量栏：已选 2 项  [发布] [复制] [归档] [取消选择]         │
└────────────────────────────────────────────────────────────────────┘
```

- 列表行高度 64px；状态徽标、域名和更新时间同屏可读。
- 新建流程先选择模板/从零开始，再设置站点名；不在列表里塞长表单。
- 归档是软删除，默认进入归档区；批量发布前展示每个站点的阻塞项摘要。

### 4.3 商品与订单工作台

```text
┌────────────────────────────────────────────────────────────────────┐
│ 订单                       全部 1,248  待支付 32  待发货 18  [导出] │
│ [搜索订单号/邮箱] [状态] [渠道] [日期] [保存视图]                  │
├────────────────────────────────────────────────────────────────────┤
│ □ 订单号      客户       金额       支付/履约      创建时间    ⋯     │
│ □ #10482      …          ¥398      已支付/待发货   10:42       ›     │
├────────────────────────────────────────────────────────────────────┤
│ 侧抽屉：订单摘要 → 时间线 → 商品 → 收货信息 → 操作日志             │
│ [标记已发货] [发送通知]；危险操作放在 ⋯ 并二次确认                 │
└────────────────────────────────────────────────────────────────────┘
```

- 筛选条件显示为可移除的 chip，刷新或离开页面后仍保留在 URL/保存视图中。
- 订单详情用右抽屉保持列表上下文；抽屉中需要深链的记录可“在新页面打开”。
- 金额、数量、时间等表格数据右对齐或按自然语言对齐，禁止截断订单状态；窄屏改为摘要卡片。

### 4.4 自动化流程列表/编辑器

列表页展示流程状态、触发器、最近运行、成功率和受影响人数；提供“复制为草稿”而不是直接修改生产流程。

```text
┌────────────────────────────────────────────────────────────────────┐
│ 自动化流程                          [筛选] [导入] [+ 新建自动化]    │
├────────────────────────────────────────────────────────────────────┤
│ 流程名称       触发器           状态       近 7 天       最近运行     │
│ 新客欢迎       注册完成         运行中     成功 98.4%    5 分钟前     │
│ 弃购召回       购物车放弃       草稿       —             —            │
└────────────────────────────────────────────────────────────────────┘

编辑器：
┌──────────────┬────────────────────────────────────┬───────────────┐
│ 节点库/大纲    │ 流程画布                              │ 节点检查器      │
│ 触发器         │ [触发] ─→ [条件] ─→ [邮件] ─→ [结束] │ 名称、参数、测试  │
│ 条件           │ 缩放 / 小地图 / 撤销重做               │ 错误与影响范围   │
│ 动作           │                                      │ [保存草稿]       │
└──────────────┴────────────────────────────────────┴───────────────┘
```

- 流程节点通过 `类型 + 状态 + 简短摘要` 识别；错误节点在节点内显示图标，顶部汇总阻塞问题。
- 发布按钮旁显示版本号和影响估算；发布后可查看运行日志和一键停用。
- 节点配置改变会标记“未保存”，离开页面必须拦截；自动保存只保存草稿，不等同于发布。

### 4.5 数据与分析

- 顶部统一筛选：日期、站点、渠道、货币；筛选条件应可复制为 URL。
- 首屏 2 个核心指标 + 1 个趋势图 + 1 个可行动洞察，避免仪表盘墙。
- 每张图提供 `查看数据`、`下载 CSV`、`定义`（口径/时区/去重规则）。
- 数据延迟或采样时，指标旁显示 `数据截至 10:42` 和 info tooltip；不能伪装实时。

---

## 5. 状态与反馈交互原则

### 5.1 空状态（Empty）

空状态必须回答“为什么为空”和“下一步做什么”，避免仅放一张插画。

| 类型 | 内容结构 | 示例主行动 |
|---|---|---|
| 首次使用 | 轻量图示 + 价值说明 + 1 个起步步骤 | `选择模板` |
| 筛选无结果 | 说明当前筛选 + 清除筛选 | `清除筛选` |
| 权限不可见 | 权限原因 + 联系管理员路径 | `申请访问` |
| 暂无数据 | 口径/时间范围说明 + 配置入口 | `连接数据源` |
| 完成态 | 结果摘要 + 可选下一步 | `查看已发布站点` |

插画最大 160×120px，颜色使用 `blue.100/teal.100`，不抢主行动。空状态主文案不超过两行，按钮使用具体动词。

### 5.2 错误与恢复

- **字段错误**：在字段下方显示原因和修复提示，输入框保留用户内容并自动聚焦第一个错误。
- **页面级阻断**：顶部错误条说明影响范围，给 `重试`、`查看状态` 或 `联系支持`，不要只显示“出错了”。
- **部分失败**：结果列表标记成功/失败数量，提供 `仅重试失败项`；不要让用户重复成功操作。
- **网络断开**：顶部出现非模态连接条；可继续编辑的内容进入本地草稿队列，并显示“待同步”。
- **冲突**：明确谁在何时修改，提供“查看差异 / 保留我的 / 使用最新版本”；禁止静默覆盖。
- 所有错误状态提供可复制的诊断 ID，但不要求用户理解技术细节。

### 5.3 加载与保存

- 首次加载使用与最终布局一致的骨架屏：文字用灰条，图表用轮廓；避免整页旋转。
- 页面超过 1 秒显示骨架，超过 3 秒显示阶段文案（如“正在读取商品 2/5”）；超过 10 秒提供取消或后台继续。
- 按钮提交后进入 `处理中`，保留按钮宽度，防止布局跳动；成功后在原位置显示对勾/“已保存”。
- 轻量保存使用右上角 `自动保存于 10:42`；失败时升为警告并提供重试，不能仅用 toast 一闪而过。
- Toast 仅用于非阻断反馈，持续 4–6 秒；具有操作的 toast 提供单一动作（如 `撤销`）。

### 5.4 批量操作

1. 列表首列复选框支持全选当前页；全选后明确提示 `已选本页 50 项，选择全部 1,248 项`。
2. 批量栏固定在列表顶部/底部，不随行滚动消失；显示“已选数量”和撤销选择入口。
3. 操作按风险分层：发布/启用为主色，导出/复制为次要，归档/删除为危险。
4. 提交前确认影响范围、不可逆性和失败处理；不要只问 `确定吗？`。
5. 执行中显示进度 `42/248`，允许关闭面板并转为后台任务；页面提供任务中心入口。
6. 完成时报告成功/跳过/失败三类数量，提供下载失败清单、仅重试失败项和撤销（若可逆）。
7. 批量操作具有幂等键，重复点击不会创建重复订单、活动或发布版本。

### 5.5 键盘与无障碍

- 所有可点击元素可 Tab 到达，焦点使用 `color.focus` 2px 描边；模态框打开后焦点进入，关闭后回到触发元素。
- `Enter` 提交/打开，`Esc` 关闭浮层/取消拖拽，`Cmd/Ctrl + Z` 撤销，`Cmd/Ctrl + Shift + Z` 重做。
- 表格提供行级语义、表头关联和键盘进入详情；颜色状态同时有文字/图标。
- 文本、控件和图标遵循 WCAG AA；触控目标至少 40×40px（移动端 44×44px）。
- 动效、自动刷新和声音不阻断屏幕阅读器；重要状态通过 `aria-live` 以简短文案播报。

---

## 6. 独立站搭建器：画布与预览交互

### 6.1 编辑器结构

```text
┌─────────────────────────────────────────────────────────────────────┐
│ [返回] 页面名称  • 草稿已保存       [撤销][重做] [预览] [保存] [发布] │
├─────────────┬───────────────────────────────────────┬───────────────┤
│ 页面/图层     │ 画布工具栏 + 响应式设计画布              │ 检查器          │
│ 页面列表      │ ┌─────────────────────────────────┐ │ 内容/样式/高级  │
│ 图层树        │ │      Desktop / Tablet / Mobile │ │ 表单控件        │
│ 区块库        │ │           页面画布               │ │ 受影响断点提示  │
│               │ └─────────────────────────────────┘ │               │
└─────────────┴───────────────────────────────────────┴───────────────┘
```

- 左侧三种视图互斥切换：`页面`（路由）、`图层`（结构）、`区块`（可插入内容）；切换不丢失滚动位置。
- 中间画布是“真实页面比例 + 编辑叠层”，不在编辑器里渲染与生产环境不同的假布局。
- 右侧检查器按 `内容 / 布局 / 样式 / 高级` 分组；高级字段默认折叠，改动立即在画布反馈。
- 顶部始终显示草稿/同步状态、当前断点、撤销重做和发布；发布不是保存的同义词。

### 6.2 画布操作

- **选中**：点击元素显示 2px 蓝色边界、尺寸标签和父级面包屑；双击进入文本编辑，`Esc` 回到元素选中。
- **拖拽**：拖入时显示插入线和目标区块高亮；松开前预览位置，松开后可撤销。不可放置区域显示禁止光标和原因。
- **调整大小**：提供边缘手柄、键盘方向键微调（`Shift` 加速）；默认使用约束布局，不鼓励绝对定位破坏响应式。
- **多选/复制**：`Shift + Click` 多选同层元素，`Cmd/Ctrl + D` 复制；跨区块复制时检查依赖并提示字体/图片是否随之复制。
- **对齐与间距**：拖动时显示 8px 网格吸附和同级参考线；允许在检查器输入精确值，不能只靠鼠标拖到“差不多”。
- **画布导航**：空格+拖动平移，`+/-` 缩放，`0` 适配画布，`1` 100%；缩放范围 25–200%，当前比例持久化。
- **层级**：图层树支持折叠、锁定、隐藏、重命名；隐藏/锁定状态仅影响编辑器，不改变发布结果（除非用户明确修改可见性）。
- **撤销历史**：按语义动作记录（“移动 Hero 区块”而非每个像素），至少保留本次会话 50 步；切换页面不清空历史。

### 6.3 响应式断点模型

- 默认断点：`Mobile ≤767px`、`Tablet 768–1199px`、`Desktop ≥1200px`；实际渲染以项目主题配置为准。
- 从大屏到小屏继承样式，只有用户显式改写才产生断点覆盖；检查器标明“继承自 Desktop”或“仅 Mobile”。
- 在画布上切换断点时，顶部显示“正在编辑 Tablet”；避免用户误以为改动会自动适配全部尺寸。
- 对溢出、文字截断、图片比例和点击目标做实时检查，问题显示在画布边缘并可跳转到对应设置。
- 断点切换不会重置滚动位置、选择状态或未提交内容。

### 6.4 预览模式

预览与编辑是不同模式：预览隐藏选择边界和检查器，使用真实链接、动画和表单交互；顶部提供：

- 设备切换：Desktop / Tablet / Mobile，自定义宽度；显示当前 viewport 尺寸。
- `在新标签打开预览`：使用带权限校验的预览 URL，标记 `Preview`，禁止搜索引擎索引。
- 页面导航和点击测试：链接、菜单、购物车、弹窗在预览中可操作；危险写操作使用测试数据并明确提示。
- 比较模式：并排或滑块对比当前草稿与线上版本，差异按区块高亮。
- 预览加载失败时保留编辑上下文，显示 `重新加载预览` 和 `返回编辑`，不要把用户踢出编辑器。

### 6.5 保存、协作与发布

- 自动保存草稿，顶部状态依次为 `编辑中` → `保存中` → `已保存于 10:42`；离线时为 `本地保存，待同步`。
- 多人协作显示头像和当前编辑区；同一元素被他人占用时显示锁定提示，仍允许查看但不能覆盖。
- 发布前检查清单：未配置域名、缺少必填 SEO、图片过大、断点溢出、未处理链接、未保存变更。每条提供直接修复入口。
- 发布确认显示版本摘要、变更区块、预览链接、预计生效范围；`发布到线上`使用主按钮，`取消`保持草稿。
- 发布生成不可变版本和时间线，可一键回滚到上一稳定版本；回滚是新发布，不删除历史。
- 发布中可离开页面，任务中心报告进度和失败原因；同一版本不得重复发布。

### 6.6 搭建器内容组件基线

每个区块组件至少声明：`id`、可见名称、内容字段、响应式字段、可访问名称、预览图、依赖资源、支持的嵌套类型。首批组件建议：

- 布局：容器、分栏、栅格、间距分隔；
- 内容：标题、富文本、图片、视频、按钮、图标；
- 商务：商品卡、商品网格、价格、购物车入口、优惠码；
- 信任与增长：评价、FAQ、倒计时、订阅表单；
- 导航：页头、页脚、面包屑、移动菜单。

组件库的“可用”状态必须包含移动端行为和空数据预览，不允许只提供桌面截图。

---

## 7. 实现验收清单

### 视觉

- [ ] 页面只通过 semantic token 取色、字号、间距和圆角；未出现孤立魔法数字。
- [ ] 主色只用于主行动、选中、链接和关键图表；错误/警告不泛滥。
- [ ] 1440px、1024px、768px、390px 均有可用布局，表格不会遮挡主行动。
- [ ] 默认、hover、active、focus、disabled、loading、error 状态齐全。

### 交互

- [ ] 每个页面有一个明确 Primary CTA；危险动作有影响范围和可恢复路径。
- [ ] 所有异步操作有开始、进行中、成功、失败状态，失败可重试且不重复成功结果。
- [ ] 空状态、筛选无结果、无权限和网络错误都有具体下一步。
- [ ] 批量操作报告成功/跳过/失败，并支持仅重试失败项。
- [ ] 编辑器改动可撤销、自动保存与发布明确区分，预览与线上版本可比较。

### 可访问性与性能

- [ ] 键盘可完成主要任务，焦点可见，弹层有焦点管理。
- [ ] 状态不依赖单一颜色；图表有数据表/文本替代。
- [ ] 首屏优先加载结构骨架，图片懒加载；保存/发布期间不阻塞其他可安全操作。
- [ ] 支持 `prefers-reduced-motion`，无必要的循环动效和自动跳转。

---

## 8. M2 多站点工作区扩展契约（增量）

> **权威细则**：本节为 v1.0 设计系统的增量扩展，不修改既有第 1–7 节契约；完整文案表、状态映射、角色能力矩阵与 3 段式错误文案以 `artifacts/next-phase/m2-framework/m2-ui-copy-spec.md` 为准（依据锁定框架 `m2-framework-converged.md`、`m2-oq-decisions-20261212.md`、`m2-size-limit-decision-20261212.md`、`addendum-a1/a1-converged.md` 与 `addendum-a1/a1-q-decisions-20261212.md`：`OQ-1 = B`、`OQ-2 = B`、`OQ-3 = B1`、`OQ-4 = B`、`OQ-5 = B`、`OQ-6 = B`、`OQ-7 = A`、`OQ-8 = B`、`OQ-9` 50 非归档站点上限，以及 `Q1 = A`、`Q2 = B`、`Q3 = A`、`Q4 = A`、`Q5 = B`、`Q6 = A`、`Q7 = A`）。

### 8.1 标准中文术语、角色权限边界与范围护栏

- **导航保持 6 个顶层路由不变**：`站点目录`、`当前站点切换器`、`单站选品`、`商户收录数据源与对账` 与 `站点清单导出` 收纳于现有站点工作台内，`单站成员权限` 收纳于云端工作台内。
- **核心实体与操作术语（全界面统一）**：`站点`、`默认站点`（`site-default`）、`站点标识（slug）`、`站点目录`、`当前站点切换器`、`单站选品`、`商户收录数据源与对账`、`站点清单（sites-index.json）`（`GET /sites/manifest`，`Q4 = A`）、`单站成员权限`、`发布快照`；操作按钮使用具体动词：`新建站点`、`编辑站点信息`、`归档站点`、`恢复站点`、`手动暂停收录`、`确认重新收录`、`上传并替换数据源`、`导出站点清单（sites-index.json）`、`切换站点`、`授予站点角色`、`移除站点角色`。
- **生命周期状态（`Q5 = B`、`Q2 = B`、`Q3 = A`、`OQ-7 = A` 仅可恢复归档）**：`草稿`（`draft`）、`启用中`（`active`，自首个已保存发布快照起生效并在存在发布历史期间保持；收录仍同时要求已生成草稿与发布快照）、`已归档`（`archived`，不计入 50 站点上限，`默认站点` 同样可归档与恢复）。
- **收录状态与恢复提示（`§2d`、`Q6 = A`、`Q7 = A`）**：3 项规范收录态为 `已收录`（`listed`）、`未收录`（`unlisted`）、`已移出收录`（`delisted`，自动移出），并通过图标与文案显式区分 `已手动暂停收录`（`delisted` + `MANUAL_HOLD`）与恢复后的 `待人工确认重新收录`（`RELIST_REQUIRED`）；6 项规范原因码为 `ARCHIVED`（`站点已归档`）、`DRAFT_NOT_GENERATED`（`尚未生成草稿`）、`NO_READY_PRODUCT`（`无有效已就绪选品`）、`NO_SAVED_RELEASE`（`尚无发布快照`）、`SOURCE_BLOCKED`（`商户数据源禁收`）、`MANUAL_HOLD`（`已手动暂停收录`）。
- **单站选品标记（`OQ-8 = B`）**：`publicationState` 包括 `已分配`（`assigned`）、`已标注展示`（`published`，仅作运营展示标记，无 M3 线上托管效果）、`已排除`（`excluded`，永不计入有效选品）；`featured` 为 `主推`（仅强调有效项，不改排序且不覆盖 `已排除`）。
- **单站权限与防锁定（`Q1 = A`）**：单站角色仅在 6 项非管理权限内授权（`workspace:read`、`site:write`、`site:list_manage`、`release:publish`、`ai:generate`、`ai:accept`），`只读访客`/`审核员`/`商品运营`（`merchandiser`）在站点维度均为只读（生成站点 AI 内容须同时具备 `site:write`）；非默认站点未显式授权前隐藏（`404 SITE_NOT_FOUND`），单站绑定替换租户角色投影，永不授予 `tenant:manage`，`owner`/`admin` 受防锁定保护。
- **范围护栏**：M2 仅支持可恢复归档（`OQ-7 = A`）、**不包含**入站 HTTP 请求大小上限拒绝文案（已由 M2-R1 移除）、**不包含**默认站点归档拒绝文案（`Q3 = A`），亦**不宣布**任何新增字节上限。

### 8.2 状态徽标 WS1 Token 映射与非颜色识别规则

- **零未 token 化原始色值**：M2 状态徽标仅允许复用 `app/src/styles.css` 既有 `:root` CSS 变量与 `.status-chip` / `.status-*` 语义类，禁止写入任何未在 `app/src/styles.css` 定义的原始色值。
- **对比度契约（WCAG AA `>= 4.5:1`）**：在 `11px–12px` 徽标文案与 `12×12` 图标上，前景色必须使用深阶 `var(--*-ink)` / `var(--ink-600)` / `var(--ink-700)` / `var(--indigo)` token，搭配对应 `var(--*-soft)` 背景与 `1px` `var(--*-border)` / `var(--line-strong)` 描边。
- **强制“图标 + 中文标签”非颜色双编码**：每个激活状态徽标均须在 `.status-chip` 内渲染 `app/src/Icon.tsx` 既有 `12×12` 线框图标（`aria-hidden="true"`）与中文标签，禁止仅用颜色或孤立圆点传达状态：

| 状态 / 提示 | 中文标签 | CSS 语义类 | 前景 / 背景 / 边框 Token（`app/src/styles.css`） | 非颜色图标（`Icon.tsx`） |
|---|---|---|---|---|
| 生命周期：`draft` | `草稿` | `.status-chip.status-neutral` | `var(--ink-600)` / `var(--ink-100)` / `1px solid var(--line-strong)` | `pen` |
| 生命周期：`active`（`Q5 = B`） | `启用中` | `.status-chip.status-info` | `var(--blue-ink)` / `var(--blue-soft)` / `1px solid var(--blue-border)` | `globe` |
| 生命周期：`archived`（`Q3 = A`） | `已归档` | `.status-chip.status-neutral` | `var(--ink-700)` / `var(--surface-soft)` / `1px dashed var(--line-strong)` | `layers` |
| 收录状态：`listed` | `已收录` | `.status-chip.status-success` | `var(--teal-ink)` / `var(--teal-soft)` / `1px solid var(--teal-border)` | `check` |
| 收录状态：`unlisted` | `未收录` | `.status-chip.status-neutral` | `var(--ink-600)` / `var(--ink-100)` / `1px solid var(--line-strong)` | `circle` |
| 收录状态：`delisted`（自动） | `已移出收录` | `.status-chip.status-danger` | `var(--red-ink)` / `var(--red-soft)` / `1px solid var(--red-border)` | `alert` |
| 收录状态：`delisted`（`MANUAL_HOLD`） | `已手动暂停收录` | `.status-chip.status-warning` | `var(--amber-ink)` / `var(--amber-soft)` / `1px solid var(--amber-border)` | `pause` |
| 恢复待确认：`RELIST_REQUIRED` | `待人工确认重新收录` | `.status-chip.status-info` | `var(--blue-ink)` / `var(--blue-soft)` / `1px solid var(--blue-border)` | `repeat` |
| 原因码：`ARCHIVED` | `站点已归档` | `.status-chip.status-neutral` | `var(--ink-700)` / `var(--surface-soft)` / `1px dashed var(--line-strong)` | `layers` |
| 原因码：`DRAFT_NOT_GENERATED` | `尚未生成草稿` | `.status-chip.status-warning` | `var(--amber-ink)` / `var(--amber-soft)` / `1px solid var(--amber-border)` | `pen` |
| 原因码：`NO_READY_PRODUCT` | `无有效已就绪选品` | `.status-chip.status-warning` | `var(--amber-ink)` / `var(--amber-soft)` / `1px solid var(--amber-border)` | `package` |
| 原因码：`NO_SAVED_RELEASE` | `尚无发布快照` | `.status-chip.status-warning` | `var(--amber-ink)` / `var(--amber-soft)` / `1px solid var(--amber-border)` | `clock` |
| 原因码：`SOURCE_BLOCKED` | `商户数据源禁收` | `.status-chip.status-danger` | `var(--red-ink)` / `var(--red-soft)` / `1px solid var(--red-border)` | `alert` |
| 选品标记：`assigned` | `已分配` | `.status-chip.status-neutral` | `var(--ink-600)` / `var(--ink-100)` / `1px solid var(--line-strong)` | `package` |
| 选品标记：`published` | `已标注展示` | `.status-chip.status-success` | `var(--teal-ink)` / `var(--teal-soft)` / `1px solid var(--teal-border)` | `check-square` |
| 选品标记：`excluded` | `已排除` | `.status-chip.status-danger` | `var(--red-ink)` / `var(--red-soft)` / `1px solid var(--red-border)` | `x` |
| 选品标记：`featured` | `主推` | `.status-chip.status-info` | `var(--purple-ink)` / `var(--purple-soft)` / `1px solid var(--purple-border)` | `sparkles` |
| 选品降级：非 `ready` 商品 | `未就绪·已排除` | `.status-chip.status-warning` | `var(--amber-ink)` / `var(--amber-soft)` / `1px solid var(--amber-border)` | `clock` |
| 默认站点标识 | `默认站点` | `.status-chip.status-info` | `var(--indigo)` / `var(--indigo-soft)` / `1px solid var(--indigo-border)` | `check-square` |
| 只读权限标识 | `只读` | `.status-chip.status-neutral` | `var(--ink-600)` / `var(--ink-100)` / `1px solid var(--line-strong)` | `help` |

### 8.3 状态反馈与防误操作规范（六大 M2 界面）

- **空状态**：复用 `EmptyState` 组件骨架（`role="status"`、图标 + 标题 + 说明 + 单一具体动词按钮），覆盖六大界面（`站点目录`、`当前站点切换器`、`单站选品`、`商户收录数据源与对账`、`站点清单导出`、`单站成员权限`），区分“首次/无条目”与“筛选无结果”（完整逐字表见 `m2-ui-copy-spec.md` §3）。
- **加载态**：按钮复用 `BusyLabel` 固定宽度切换（`idle` / `active`），列表与预览区优先渲染 `SkeletonRegion`（`.async-pending` / `.skeleton-stack` / `.skeleton-bar`，`aria-busy="true"`），超过 3 秒补充阶段文案。
- **拒绝与只读态（非泄露原则）**：对不可访问或不存在的目标站点一律展示统一中性文案（`无法访问所选站点` / `当前账号无法查看或操作该站点`），不得区分“不存在”与“无权限”，不得回显隐藏站点 ID；非管理员访问 `商户收录数据源与对账` 时展示 `tenant:manage` 权限提示且不得读取快照。
- **重试态**：说明中断原因、确认未保存的本地更改或上一版已生效快照未受影响，并提供单一明确重试动作（如 `重新加载` / `重试切换` / `重新保存` / `重新导出`）。
- **高风险与防丢失拦截**：
  - 切换站点时若存在未保存草稿，必须弹出拦截框（复用焦点锁定与顶层 `Esc` 关闭模式），提供 `保存并切换`、`放弃更改并切换`、`取消`。
  - 归档确认必须说明可恢复性、发布历史/审计保留与释放 1 个非归档配额（`Q2 = B`），归档 `默认站点` 时补充旧路由指向固定、允许共享保存但冻结草稿编辑说明（`Q3 = A`）；恢复确认必须提示 50 个非归档站点上限，仅已移出收录或已手动暂停收录的站点需要人工确认重新收录。
  - 手动暂停收录（`POST /sites/:siteId/delist`）与人工确认重新收录（`POST /sites/:siteId/relist`，携带 `confirm: true` 与修订号，`Q7 = A`）均须经确认弹窗；仍存在阻塞项时展示实时 `Q6 = A` 原因。
  - 商户数据源替换（`PUT /sites/listing-source`）须经管理员确认弹窗，明确仅读取 UTF-8 JSON 内容（不访问本地路径、URL 或后台文件），展示来源追溯（版本号、更新人、UTC 更新时间，相同重试保留原追溯）与每 15 分钟 UTC 自动对账（`system:scheduler`）说明，并说明 `sites: []` 清除外部禁收且稀疏禁收不隐藏草稿。
  - 单站选品降级为非 `ready` 时保留草稿与标记但屏蔽预览/就绪巡检/新发布与导出；主目录移除商品时同步清除单站选品与标记并重算收录，历史发布快照不变。
  - 静态清单导出（`GET /sites/manifest?download=1` -> `sites-index.json`）明确仅含已授权的 `已收录` 站点紧凑 JSON、不含草稿/成员/数据源/原因/凭据/隐藏总数、不部署不改收录，无合格站点时返回 `sites:[]`。

### 8.4 3 段式错误文案规则（`p14ErrorCopy` 契约）

所有 M2 错误提示必须遵循 `app/src/p14ErrorCopy.ts` 的 3 段式结构（**发生了什么与数据保留状态 + 用户可读原因 + 明确下一步**），**严禁拼接原始 `err.message`、堆栈或隐藏站点 ID**（诊断 `traceId` 仅可置于次要“复制诊断信息”入口）。完整逐字文案定义见 `m2-ui-copy-spec.md` §4，覆盖全部 9 个基础错误码与 2 个 `§2d` 收录错误码（共 11 项）：

- `SLUG_DUPLICATE`：保留表单输入，提示租户内 `slug` 重复并引导更换唯一标识。
- `SITE_NOT_FOUND`：统一非泄露文案，不区分不存在与无权访问。
- `PERMISSION_DENIED`：说明当前账号缺少对应权限且本地内容未变，引导切换站点/账号或联系管理员。
- `VERSION_CONFLICT`：明确告知未保存的本地编辑已完整保留，引导先重新加载最新版本核对差异后再重新应用保存。
- `IDEMPOTENCY_KEY_CONFLICT`：说明相同提交标识与已有请求冲突且未重复创建或改动，引导刷新站点目录核对后重试。
- `STORAGE_BUDGET_EXCEEDED`：仅保留既有本地存储预算拒绝语义（`LOCAL_STORAGE_BUDGET_UNITS`），说明不删除历史快照且保留页面编辑，**不宣布任何新增字节上限**（亦无入站 HTTP 请求上限拒绝文案）。
- `SITE_LIMIT_EXCEEDED`（`Q2 = B`）：明确本次操作将使租户的非归档站点超过 50 个（适用于新建、复制、恢复与本地导入），引导归档闲置站点释放名额或复用现有站点（不引导销毁或不可恢复操作）。
- `VALIDATION_FAILED`：说明表单字段、选品标记、数据源结构、`confirm: true` 确认项或角色授权参数不合规范且原有数据已保留，引导按页面提示修正后重试。
- `REVOKE_CONFLICT`：说明站点 AI 建议已被处理或站点版本已更新且当前内容已保留，引导刷新站点详情核对最新状态后再试。
- `SITE_ALREADY_LISTED`（`§2d`）：说明该站点已处于 `已收录` 状态且未重复改动，引导刷新目录核对，无需重复确认。
- `SITE_NOT_ELIGIBLE_FOR_LISTING`（`§2d`）：说明该站点未处于待确认状态或仍有未解除阻塞项且草稿与历史已保留，引导按实时原因逐项处理后再确认重新收录。

### 8.5 M2 增量验收补充项

- [ ] M2 全部状态徽标（生命周期、`§2d` 收录态、`MANUAL_HOLD`、`RELIST_REQUIRED`、`Q6 = A` 原因码与 `OQ-8 = B` 选品标记）仅引用 `app/src/styles.css` 既有 token，同时具备 `Icon.tsx` 图标与中文标签，且对比度 `>= 4.5:1`。
- [ ] 390px 窄屏下站点目录、切换器、选品列表、商户数据源与对账、站点清单导出与单站成员权限面板零横向溢出，多字状态徽标正常折行不遮挡操作按钮。
- [ ] 桌面端命中区 `>= 32px`（图标）/ `>= 36px`（文本按钮），窄屏/粗指针 `>= 44×44px`；单站选品排序与标记、全部确认弹窗焦点锁定与顶层 `Esc` 关闭均支持纯键盘操作并遵守 `prefers-reduced-motion`。

---

## 9. Sweep #11 自定义端点与官方订阅 CLI 设计契约（增量）

> **权威细则**：本节为 v1.0 设计系统在 `origin/main` 基线（`04687a5845192e9d4ff454d78c62818c1cfd790f`）上的增量扩展，**不修改**既有第 1–8 节契约；完整逐字文案表、错误码、披露条款与 `J-Q4` 中性约束以 `businesshub-studio/docs/copy/sweep11-custom-endpoint.md`（blob `3933cdd9`）为准，覆盖已合入的 `S11-F2`（私有自定义端点设置、出站同意与受限主机态）与 `S11-F5`（本地官方订阅 CLI 桥接控制与配额看板）。

### 9.1 规范 UI 术语、语言保真与 `J-Q4` 中性规则

- **语言保真与跨模式隔离（零串扰）**：
  - `docs/copy/sweep11-custom-endpoint.md`（§§2–15，`S11-C1` 及 Addendum 1–3）对 Sweep #11 新增界面统一锁定英文逐字文案；本节规范说明采用中文，所有界面标签、徽标、披露语与报错文案**必须逐字引用英文规范文案**，禁止擅自意译或改写。
  - 所有非 CLI 模式（`A1 r2 §A`）**原样保留**已签核的 `D4-06A` 中文提示（`所选模型 {model} 不在当前租户、服务商与区域的已授权列表中；请从列表中改选可用模型后重试。`），严禁将自定义端点术语混入 CLI 提示或改写既有 `D4` 文案。
- **`S11-F2` 私有自定义端点规范术语（`CustomEndpointSettings` / `DefaultModelSettings`）**：
  - 面板与开关：`Private custom endpoints`、`Allow members to configure private custom endpoints`（`tenant:manage` 租户开启项）、`Use tenant default`、`Use <ownerName>'s default`、`Private configuration (<ownerName>)`。
  - 凭据与保存：`API credential`（只写密文输入）、`Saved. Models listed; generation not yet tested.`（`Q07(c)` 逐字保存态）、`Saved locally. No endpoint request was sent, and your active revision was not changed.`、`Reload the latest configuration`（`Q08(d)` 回读失败专用刷新按钮）、`Daily spend alert ceiling (USD)`。
  - 受限主机与同意门控：`Inactive (held host)`、`Confirm outbound data sharing for this endpoint`、`Confirm and continue`、`unverified model identity`。
- **`S11-F5` 官方订阅 CLI 桥接与配额规范术语（`CliQuotaDashboard` / `GenerationModelField`）**：
  - 配额看板：`CLI quota status`、`Visible to the account holder and to workspace owners and administrators.`、`Refresh quota`、`Refreshing quota status...`、`Refresh all 9`、`Status unavailable`、`0% remaining`。
  - 本地配对与单次调用控制：`Pair local CLI worker`、`One-time pairing code`、`Pair local worker`、`Local worker paired`、`Disconnect local worker`、`CLI model (this invocation only)`、`Reasoning effort (this invocation only)`、`Local CLI data disclosure`、`Local preview (unsaved)`、`CLI default model`、`Model identity missing`、`Model identity mismatch`、`Verified model`。
- **`J-Q4` 中性文案与零回显红线**：
  1. **禁止供应商/套餐/档位营销词**：严禁出现 `Pro`、`Plus`、`Max`、`Team`、`Enterprise`、`Tier`、`Plan`、`套餐` 等订阅档位名称或促销夸张修饰语。
  2. **禁止上游计费类型臆测**：面对 `401`/`403`/`429` 或配额耗尽，不得推断“余额不足/欠费/预付费耗尽”，仅陈述客观访问或窗口状态。
  3. **零凭据与零敏感回显**：严禁在正文、错误横幅、审计表或退役凭据表中回显 API 密钥、Bearer 令牌或一次性配对码。
  4. **零原始上游正文与零虚构账单**：严禁回显上游原始 HTTP 响应体、Test 原始回复文本或 CLI `stdout`/`stderr`；用户手填单价严禁标注为官方已校验账单；CLI/自定义失败严禁承诺自动回退云端或后台静默重试。

### 9.2 `S11-F2` 与 `S11-F5` 状态徽标 WS1 Token 映射与非颜色识别规则

- **零原始十六进制色值**：Sweep #11 新增与演进样式**仅允许引用** `app/src/styles.css`（`04687a58`）既有 `:root` CSS 变量，禁止写入任何未 token 化的原始十六进制色值或 `rgb`/`rgba` 常量；后续样式收敛应优先复用 `--space-1` 至 `--space-4`、`--radius-md`、`--radius-lg`、`--radius-pill` 与 `--text-sm` 替代残余像素字面量。
- **高对比度前景规则（WCAG AA `>= 4.5:1`）**：状态文字、表单校验错误与告警说明优先使用深阶前景变量（`var(--teal-ink)`、`var(--amber-ink)`、`var(--red-ink)`、`var(--blue-ink)`、`var(--ink-600)`、`var(--ink-700)`、`var(--ink-900)`），避免在浅底上仅用中亮阶告警色（如 `.status-warning` 既有的 `var(--amber)`）承载小号关键文案。
- **非颜色双编码规则（文案 + ARIA + 图标）**：
  - 任何状态徽标、受限主机提示、配额不可用/耗尽态或错误横幅**严禁仅靠颜色表达语义**，必须同时提供清晰可见的规范文案与语义化 ARIA（非阻断状态与刷新进度用 `role="status"`；阻断报错、权限拒绝与模型身份告警用 `role="alert"`；凭据吊销确认用 `role="alertdialog"`；表单校验配合 `aria-invalid` 与 `aria-describedby`；异步按钮配合 `aria-busy`；受限禁用按钮配合 `disabled` 与 `aria-describedby`）。
  - 依据第 8.2 节规范，徽标与告警条建议搭配 `app/src/Icon.tsx` 既有 `12×12` 装饰性线框图标（`aria-hidden="true"`）构成“图标 + 文本 + 语义色彩”三重识别；`04687a58` 现状中 Sweep #11 组件尚未接入 `Icon.tsx` 图标且存在少量 ARIA/芯片标记缺口，已作为下游非阻断整改项记入只读对账审计 `s11-ui-design-copy-parity-audit.md`。

| 所属面 | 状态 / 元素 | 规范展示文案（逐字） | 现网 / 目标语义类与 WS1 `:root` Token（`app/src/styles.css@04687a58`） | 非颜色识别与 ARIA 契约（含建议 `Icon.tsx` 图标） |
|---|---|---|---|---|
| `S11-F2` | 私有端点配置卡片与设置面板 | `Private custom endpoints` / `Private configuration (<ownerName>)` | `.card`（`var(--surface)` / `var(--line)` / `var(--radius-lg)`）+ `.custom-endpoints__card`（`1px solid var(--blue-border)` / 目标圆角 `var(--radius-md)`） | 卡片标题 + 归属说明文本；面板 `<fieldset>` 联动 `disabled`、`aria-busy`、`aria-labelledby` |
| `S11-F2` | 辅助说明与字段提示 | `Q07(c)` 接入披露、单价说明、路径提示 | `.custom-endpoints__helper`（`var(--ink-placeholder)` / `var(--text-sm)`）、`.field-hint`（`var(--ink-600)`；基线 `var(--ink-500)`） | 清晰纯文本辅助说明；表单字段以 `aria-describedby` 关联 |
| `S11-F2` | 校验错误、加载失败与凭据拒绝 | `copy.errors.*`、`connectionCopy.discovery.*`、`PERMISSION_DENIED` | `.custom-endpoints__error` / `.field-error`（`var(--red-ink)`；目标徽标底/边 `var(--red-soft)` / `var(--red-border)`） | `role="alert"` + `aria-invalid="true"` + 错误原因与刷新按钮；建议图标 `alert` |
| `S11-F2` | 凭据重填提醒、模型身份告警与 Test 警示 | `Q08(a)` 重填提醒、`unverified model identity` | `.custom-endpoints__notice`（`var(--amber-ink)`；目标徽标底/边 `var(--amber-soft)` / `var(--amber-border)`） | `role="status"`（重填/提醒）或 `role="alert"`（身份告警）+ 显式警示文案；建议图标 `alert` |
| `S11-F2` | 受限主机离线保存与禁用态 | `Inactive (held host)` | 目标 `.status-chip` 告警阶（`var(--amber-ink)` / `var(--amber-soft)` / `1px solid var(--amber-border)` / `var(--radius-pill)`） | 粗体状态标签 + 跳过说明 + Test 按钮 `disabled`；下游需补 `role="status"`、`aria-describedby` 与图标 `pause` |
| `S11-F2` | 租户默认只读与不可用默认提示（宿主） | `D4-07B`（只读）、`D4-01C`（默认不可用） | `.status-chip.status-neutral`（`var(--ink-600)` / `var(--ink-100)` / `var(--radius-pill)`）、`.status-warning`（现网 `var(--amber)` / `var(--amber-soft)`，目标深阶 `var(--amber-ink)`） | 可见中文状态文案 + `role="status"`；下游需为只读徽标补 `role="status"` 与图标 `help`/`alert` |
| `S11-F5` | 本地 CLI 配额看板与指标卡片 | `CLI quota status` / 指标键值表 | `.cli-quota`、`.cli-quota-cards`（`var(--space-4)`、`var(--space-3)`）、`.cli-quota dl`（`var(--space-1)`、`tabular-nums`）、`.cli-quota dt`（`var(--ink-600)` / 目标 `var(--text-sm)`）、`.cli-quota dd`（`var(--space-2)`） | 语义化 `<dl>/<dt>/<dd>` 配对，数字等宽对齐，支持窄屏 `auto-fit` 折行与 `overflow-wrap: anywhere` |
| `S11-F5` | 本地工作站已配对与已验证模型态 | `Local worker paired` / `Verified model` | 目标 `.status-chip` 成功阶（`var(--teal-ink)` / `var(--teal-soft)` / `1px solid var(--teal-border)` / `var(--radius-pill)`） | `role="status"` + 显式已配对/已验证标签；建议图标 `check` |
| `S11-F5` | 配额不可用与未配对态（非阻断） | `Status unavailable` | 目标 `.status-chip.status-neutral`（`var(--ink-600)` / `var(--ink-100)` / `1px solid var(--line-strong)` / `var(--radius-pill)`） | `role="status"` + “不阻断提交”与手动刷新指引；建议图标 `circle` |
| `S11-F5` | 窗口配额 0% 耗尽态（非阻断） | `0% remaining` | 目标 `.status-chip` 告警阶（`var(--amber-ink)` / `var(--amber-soft)` / `1px solid var(--amber-border)` / `var(--radius-pill)`） | `role="status"` + “不阻断提交”与手动刷新指引；建议图标 `clock` |
| `S11-F5` | 本地未保存预览与单次模型/推理控制 | `Local preview (unsaved)` / `CLI model (this invocation only)` | 按钮复用 `.button-primary`（`var(--on-accent)` / `var(--indigo)` / hover `var(--indigo-deep)` / `var(--shadow-xs)` / `var(--radius-md)` / `var(--dur-fast)` / `var(--ease-standard)` / `var(--ease)`）与 `.button-secondary`（`var(--ink-700)` / `var(--surface)` / `var(--line-strong)` / hover `var(--ink-900)` / `var(--surface-soft)` / `var(--line-control)`） | 表单控件具备 `<label>`、`aria-invalid`、`aria-describedby` 与 `min-height: 44px`；未保存预览下游建议补 `.status-chip`、`role="status"` 与图标 `pen` |
| `S11-F5` | 配额刷新中与全量 9 项刷新进度 | `Refreshing quota status...` / `Refresh all 9` | 文本态 `role="status"` + 目标信息阶徽标（`var(--blue-ink)` / `var(--blue-soft)` / `1px solid var(--blue-border)`） | `role="status"` 实时播报进度与部分失败汇总；刷新按钮下游建议补 `aria-busy` 与图标 `repeat` |
| `S11-F5` | 模型身份缺失/不匹配、权限拒绝与本地调用失败 | `Model identity missing` / `Model identity mismatch` / `bridgeCopy.denied` | `.field-error`（`var(--red-ink)`）或告警阶（`var(--amber-ink)` / `var(--amber-soft)` / `var(--amber-border)`） | `role="alert"` + 明确未改动草稿说明与下一步操作；建议图标 `alert` |

### 9.3 交互反馈、披露门控与非阻断运行规范

- **仅接入时展示凭据披露（`Q07(c)`）与回读失败不回滚（`Q08(d)`）**：
  - 连接设置披露文案仅在首次接入或重填凭据/重连时展示，明确凭据静态加密、严格绑定当前配置/协议/Base URL 且拉取模型列表不发送店铺数据；修改 `baseUrl` 或 `protocol` 时即时展示 `Q08(a)` 行内重填提醒。
  - 实时 `S-2` 保存成功必须逐字展示 `Saved. Models listed; generation not yet tested.`；仅改本地单价/预设时确认未发出外部请求且未改激活修订；服务端已提交但后续脱敏回读失败时，严禁谎称回滚，必须展示独立 `Reload the latest configuration` 按钮。
- **显式 Test 确认与无密钥本地回环披露（`S-10` B.2 第 5 项、`Q17(b)`）**：
  - Test 必须经可展开确认区（`aria-expanded`）显式触发，逐字告知将使用用户密钥向 `<endpointOrigin>` 发送一条短虚构消息、不发送任何店铺数据且可能产生约 200 tokens 计费；启用无密钥本地回环时在其下方另起一行展示 `Q17(b)` 无密钥说明；Test 结果仅展示结构化通过/告警/过期态，不回显原始响应正文。
- **按目标端点确认的出站数据披露与同意门控（`10b(ii)`、`Q09(a)`）**：
  - 使用原生 `<details>`/`<summary>` 列出允许出站的 `buildSafePrompts(ctx)` 字段范围与明确排除项，配合显式勾选框与禁用守卫（`disabled={!approved}`）控制 `Confirm and continue`；当目标 origin 或出站数据类别变更时要求重新同意，未变更时复用既有同意。
- **受限主机（Held-Host）阻断态（`Q05(a)(i)`、`Q05(b)(i)`、`OQ-9a(ii)`）**：
  - 主机处于资格核查暂停期时，允许离线保存为 `Inactive (held host)` 并跳过实时模型拉取（零出站请求），禁用 Test 按钮（`disabled={held}`）并阻断生成调用，同时展示原因与替代路径说明。
- **非阻断式 CLI 配额看板、手动刷新与本地预览（`Q14(d)`、`OQ-C1`/`C2`/`C6`、`D1`、`3c`）**：
  - `Status unavailable`、未配对工作站引导与 `0% remaining` **均属纯状态提示，严禁阻断 CLI 生成提交**；不支持自动轮询轰炸，由用户手动点击 `Refresh quota` 或 `Refresh all 9`，刷新期间通过 `role="status"` 播报 `Refreshing quota status...`、完成计数与部分失败摘要。
  - `CLI model (this invocation only)` 与 `Reasoning effort (this invocation only)` 仅作用于当次请求，不写入默认偏好；超出静态审核列表的模型拒绝在 `role="alert"` 中给出允许列表引导且不覆盖非 CLI `D4-06A`。
  - `D1` 本地预览默认保持 `Local preview (unsaved)`，仅在用户显式点击应用后写入本地草稿；`3c` 本地批量支持随时取消并准确汇报已完成/未开始数量，不静默回退云端。
- **触控与窄屏适配**：保持 `.cli-controls select` / `.cli-quota input` 最小命中高度 `44px`、长标识 `overflow-wrap: anywhere`、`auto-fit` 响应式配额卡片栅格，以及价格/审计/退役凭据表格的 `.custom-endpoints__scroll` 容器级横向滚动（禁止整页横向溢出）。

### 9.4 下游待合入范围边界（`S11-F3a` R2 与 `S11-F3b`）

- 以下能力在 `origin/main`（`04687a58`）上**尚未合入前端 UI**，明确列为下游待实现切片；本设计系统**严禁**提前虚构未实现的 CSS Token、组件类名或状态徽标：
  1. **`S11-F3a` R2（每日消费预警 80% / 100% 确认弹窗与应用内通知 UI）**：当前 `04687a58` 仅包含设置页中的 `Daily spend alert ceiling (USD)` 数值配置项（`CustomEndpointSettings.tsx:439-463`），尚未实现 `80%`/`100%` 预警确认弹窗、确认回执态与通知横幅。
  2. **`S11-F3b`（私有自定义端点批量生成暂停 / 同意门控 / 固定修订重校验 / 终止 UI）**：当前 `04687a58` 已合入的批量 UI 仅涵盖 `S11-F5` 本地 CLI `3c` 批量（`CliQuotaDashboard.tsx:271-395`）与 `M2` 官方/既有批量（`cloudFeatures.tsx:1344-1381`），尚未实现私有自定义端点专属批量暂停、重同意、Pin 重校验与终止界面。
  3. **自定义端点运行期生成接线（`S11-F3a` / `S11-F3b` 宿主接线）**：`CloudWorkbench`（`cloudFeatures.tsx`）与 `Catalog`/`Builder`/`SiteWorkspace`（`features.tsx`）中的自定义端点选择器、运行期同意门控、受限主机阻断提示、`L198-199` 重新同意/复用提示以及 `DefaultModelSettings.tsx:201` 的 `allowLoopback` 显式透传，均随下游切片补齐。

### 9.5 Sweep #11 增量验收补充项

- [ ] Sweep #11 全部可见文案与 `docs/copy/sweep11-custom-endpoint.md` 保持逐字一致，`J-Q4` 营销词/计费臆测/凭据回显/原始正文回显检查零违例，非 CLI `D4-06A` 中文提示保持未改动。
- [ ] Sweep #11 新增与改动样式仅引用 `app/src/styles.css` 既有 `:root` 变量，零原始十六进制色值与未 token 化色值；文本与状态对比度满足 WCAG AA `>= 4.5:1`。
- [ ] 受限主机态、配额 `Status unavailable` / `0% remaining`、刷新中与错误/警告态均具备非颜色可见文案与规范 ARIA（`role="status"`/`role="alert"`/`aria-invalid`/`aria-describedby`/`aria-busy`），且 `Status unavailable` 与 `0% remaining` 不阻断 CLI 提交。
- [ ] 未对下游待实现切片（`S11-F3a` R2 预警确认 UI、`S11-F3b` 自定义批量 UI）编造未落地 Token、状态或组件契约。

## 10. M3 托管发布设计契约（增量）

本节是 `M3-FE-1` 至 `M3-FE-4` 托管发布界面的设计契约，依据锁定框架 `m3-framework-converged-r8.md`（`C4FA95BA`）L974 与 L1079。全部可见文案以 `artifacts/next-phase/m3-hosted-publishing/m3-ui-copy-spec.md`（`d2fbbd7a`，Role 2 第 2 轮 APPROVED）为唯一来源；本节只规定 Token、图标、ARIA 与交互规则，不另写文案。

### 10.1 范围与 Token 护栏

- **零原始十六进制色值与零新增 Token**：M3 新增样式仅引用 `app/src/styles.css`（`b7b609bb`）既有 `:root` 变量，禁止写入原始十六进制色值或 `rgb`/`rgba` 常量，也不新增任何 CSS 变量。
- **徽标形态**：所有 M3 状态徽标复用 `.status-chip` 形态：文字 `var(--*-ink)`、底色 `var(--*-soft)`、描边 `1px solid var(--*-border)`、圆角 `var(--radius-pill)`。
- **允许的 6 组三元组**（均为既有变量）：
  1. 成功阶：`var(--teal-ink)` / `var(--teal-soft)` / `var(--teal-border)`
  2. 信息/进行中阶：`var(--blue-ink)` / `var(--blue-soft)` / `var(--blue-border)`
  3. 已批准阶：`var(--purple-ink)` / `var(--purple-soft)` / `var(--purple-border)`
  4. 告警阶：`var(--amber-ink)` / `var(--amber-soft)` / `var(--amber-border)`
  5. 错误阶：`var(--red-ink)` / `var(--red-soft)` / `var(--red-border)`
  6. 中性阶：`var(--ink-600)` / `var(--ink-100)` / `var(--line-strong)`（与第 9.2 节 `.status-chip.status-neutral` 一致）
- 不使用中亮阶色（`var(--amber)`、`var(--red)` 等）承载徽标文字。

### 10.2 M3 状态徽标 WS1 Token 映射与非颜色识别规则

- **非颜色双编码**：每个徽标同时具备 `Icon.tsx` 既有 `12×12` 图标（`aria-hidden="true"`）、可见中文标签与语义色，严禁只靠颜色区分状态。
- **ARIA**：卡片内状态用 `role="status"`；失败与异常态用 `role="alert"` 仅限用户操作触发的即时结果，监测类异常走第 10.3 节被动通知；进行中状态在所属卡片或按钮上设置 `aria-busy="true"`。
- **中文标签**：下表标签与 `m3-ui-copy-spec.md` 第 1、1.1、1.2、2 节逐字一致。

| 分组 | 值 | 中文标签（逐字） | 三元组 | 图标 | ARIA |
| --- | --- | --- | --- | --- | --- |
| 发布版本 | `draft` | 草稿 | 中性阶 | `pen` | `role="status"` |
| 发布版本 | `awaiting_review` | 待审核 | 信息阶 | `clock` | `role="status"` |
| 发布版本 | `approved` | 已批准 | 已批准阶 | `check-square` | `role="status"` |
| 发布版本 | `publishing` | 发布中 | 信息阶 | `repeat` | `role="status"` + `aria-busy="true"` |
| 发布版本 | `published` | 已发布 | 成功阶 | `check` | `role="status"` |
| 发布版本 | `failed` | 发布失败 | 错误阶 | `alert` | `role="alert"`（操作结果）或 `role="status"`（历史列表） |
| 发布版本 | `rolled_back` | 已回滚 | 告警阶 | `undo` | `role="status"` |
| 环境 | `empty` | 尚未发布 | 中性阶 | `circle` | `role="status"` |
| 环境 | `live` | 已上线 | 成功阶 | `globe` | `role="status"` |
| 环境 | `degraded` | 运行异常 | 错误阶 | `alert` | `role="status"` + 第 10.3 节被动通知 |
| 环境 | `unpublished` | 已下线 | 中性阶 | `pause` | `role="status"` |
| 域名 | `pending_ownership` | 待验证所有权 | 告警阶 | `clock` | `role="status"` |
| 域名 | `verified_ownership` | 所有权已验证 | 信息阶 | `check-square` | `role="status"` |
| 域名 | `tls_pending` | 证书准备中 | 信息阶 | `repeat` | `role="status"` + `aria-busy="true"` |
| 域名 | `ready` | 已就绪 | 成功阶 | `check` | `role="status"` |
| 域名 | `failed` | 验证失败 | 错误阶 | `alert` | `role="alert"`（检查记录结果）或 `role="status"`（列表） |
| 域名 | `suspended` | 已暂停 | 告警阶 | `pause` | `role="status"` |
| 域名 | `retired` | 已停用 | 中性阶 | `x` | `role="status"` |
| 运行状况 | `healthy` | 运行正常 | 成功阶 | `check` | `role="status"` |
| 运行状况 | `stale` | 检测已过期 | 告警阶 | `clock` | `role="status"` |
| 运行状况 | `unobserved` | 尚未检测 | 告警阶 | `circle` | `role="status"` |
| 运行状况 | `degraded` | 运行异常 | 错误阶 | `alert` | `role="status"` + 第 10.3 节被动通知 |
| 运行状况 | `unknown` | 状况未知 | 告警阶 | `help` | `role="status"` |

### 10.3 运营真实状态与被动事件通知

- 正式环境卡片把"线上版本"与"运行状况"分两行展示，两者各自带徽标，不合并为一个状态。
- 真实状态 T1-T4（文案见规范第 3 节）：T1 沿用当前 `measuredHealth` 徽标；T2 中性阶 + `circle`；T3 错误阶 + `alert`，同时保留线上版本行；T4 告警阶 + `help`，主按钮为"刷新状态"，刷新进行中按钮设 `aria-busy="true"`，刷新完成前不渲染"重试"。
- 被动站点事件通知：错误阶三元组 + `alert` 图标；容器 `role="status"` 与 `aria-live="polite"`；只向该站点授权成员渲染；不移动焦点、不弹出模态、不自动回滚或下线；关闭只隐藏通知。

### 10.4 交互、焦点与动效规则

- **模态框**：复核、退回、审核失效重新提交、回滚确认、下线、域名设置/更换/停用、媒体上传同意均为 `role="dialog"` + `aria-modal="true"` + `aria-labelledby`；下线、回滚、停用域名三类破坏性确认使用 `role="alertdialog"`。打开时焦点锁定在框内，Esc 关闭，关闭后焦点回到触发按钮。
- **命中区域**：桌面端可点击控件最小 `36px`；`390px` 窄屏与模态框主操作按钮最小 `40px`。
- **焦点环**：所有可聚焦控件使用 `outline: 2px solid var(--indigo)`，不得以 `outline: none` 去除且无替代。
- **忙碌态**：异步按钮与进行中卡片设置 `aria-busy="true"`，并保留可见文字（如"发布中""证书准备中"），不只显示动画。
- **减少动效**：`prefers-reduced-motion: reduce` 下关闭旋转与位移动画，状态即时切换；状态含义不依赖动画。
- **窄屏**：预览与正式环境卡片在 `390px` 下单列堆叠，零整页横向溢出；长域名使用 `overflow-wrap: anywhere`。
- **私密预览"继续"页面（`NB-5`）**：只从同源样式表加载样式，零内联 `script`、零内联 `style`、零 `style=""` 属性；"继续"为普通链接，焦点环规则同上。

### 10.5 托管错误码 3 段式文案规则

- `p14ErrorCopy` 扩展覆盖 `contracts.ts` `hostingErrors` 全部 36 个代码，每条均含"发生了什么 / 原因 / 下一步"三段，逐字取自 `m3-ui-copy-spec.md` 第 10 节。
- 界面严禁显示原始 `err.message`、堆栈、内部 ID 或 HTTP 状态码文字；未知代码回退到第 8.4 节既有通用 3 段式文案，同样不显示原始 `err.message`。
- 错误横幅使用错误阶三元组 + `alert` 图标 + `role="alert"`；表单字段错误另加 `aria-invalid="true"` 与 `aria-describedby`。

### 10.6 对比度证据（WCAG AA）

数值由一次性脚本按 WCAG 2 相对亮度公式从 `app/src/styles.css`（`b7b609bb`）既有变量计算，脚本不入库。全部文字对比度 `>= 4.5:1`，最低 `5.21:1`。

| 三元组 | 文字在 `-soft` 底 | 文字在 `var(--surface)` | 文字在 `var(--surface-soft)` | 文字在 `var(--canvas)` |
| --- | --- | --- | --- | --- |
| 信息阶 `var(--blue-ink)` | 6.10:1 | 6.92:1 | 6.61:1 | 6.43:1 |
| 成功阶 `var(--teal-ink)` | 5.59:1 | 6.24:1 | 5.96:1 | 5.80:1 |
| 告警阶 `var(--amber-ink)` | 5.63:1 | 6.15:1 | 5.87:1 | 5.72:1 |
| 错误阶 `var(--red-ink)` | 5.66:1 | 6.52:1 | 6.23:1 | 6.06:1 |
| 已批准阶 `var(--purple-ink)` | 6.15:1 | 7.15:1 | 6.84:1 | 6.65:1 |
| 中性阶 `var(--ink-600)`（底 `var(--ink-100)`） | 5.21:1 | 5.98:1 | 5.72:1 | 5.56:1 |

焦点环 `var(--indigo)`（非文字，要求 `>= 3:1`）：在 `var(--surface)` 上 6.00:1，在 `var(--surface-soft)` 上 5.74:1。

### 10.7 M3 增量验收补充项

- [ ] M3 全部可见文案与 `m3-ui-copy-spec.md` 逐字一致，第 10.2 节 23 个状态标签无改写。
- [ ] M3 新增样式仅引用既有 `:root` 变量，零原始十六进制色值、零新增 Token；徽标文字对比度满足第 10.6 节 `>= 4.5:1`。
- [ ] 每个状态徽标都有图标 + 中文标签 + 三元组，无纯颜色状态；`aria-busy`、`role="status"`/`role="alert"` 按第 10.2 至 10.4 节设置。
- [ ] 模态框焦点锁定、Esc 关闭并回焦；命中区域 `36px`/`40px`；焦点环 `2px solid var(--indigo)`；`prefers-reduced-motion` 下无旋转与位移动画。
- [ ] 被动事件通知 `aria-live="polite"`、不抢焦点、不自动回滚或下线。
- [ ] `p14ErrorCopy` 覆盖 36/36 个托管错误码，界面零原始 `err.message`。
- [ ] 私密预览"继续"页面零内联脚本与样式，禁用 JS 时可完整阅读和操作。
