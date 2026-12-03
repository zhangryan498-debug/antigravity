# V3-S1 整改交验回执

分支：a1r2/v3-s1-wire-stub；本次为 165eb2aeb072482c841eb41a8ea805ed3cab64cf 后普通追加，最初基线 473428f89839fa7ad8f47c3d412d5142b6ca3863。项目绝对路径：D:/work/antigravity/businesshub-studio/.worktrees/v3-s1-wire-stub/businesshub-studio。冻结 SHA 见最终回报。

## 第二轮拒绝项对照（本次整改）

R2-1：transport 通过原生 Request 构造器合并 input/init，兼容 string、URL、Request；观察只读取有效请求的克隆，待转发正文未被观察消费。转发保留 Request 的方法、鉴权和正文及 init 覆盖。三种输入各一次回环 200、原目标观察相同，adapterRequests=3、substituteAttempts=0、realHostAttempts=0；stub 精确收到 3 次。额外四个回归分别覆盖全部、仅 headers、仅 body、仅 method 的覆盖；对鉴权值仅作布尔比较，不输出内容。原错误目标、停 stub 后负测保留。

R2-2：两种凭据的真实 handler/adapter 用例均加入 identity:null；断言 HTTP 502 / PROVIDER_IDENTITY_INVALID，对应一次调用已计入 transport 和 stub 的精确次数。断连后 transport 总数各为 8。

## 第一轮整改（已保留）

R1-1：启动器从同一合格列表派生三条路由的服务端默认。实际 launcher 子进程通过两种运行时凭据保存 settings，未设租户默认时 effectiveDefault 为第一项；显式第二项和随后省略 model 均 201，stub 收到 second/first，重新 GET 显示 rememberedModel=null。Bailian eligibility 未改变。

R1-2：transport 在 URL/正文解析及转发前一请求一条安全观察；stub 也在验证前计数非控制请求。原官方 host、path、鉴权头存在布尔、fixture model 被保留，其他值用固定占位符。独立测试验证相同 path/model 的两地区 host 不同，wrong host/model/extra 可由精确操作断言检出；无效 JSON/缺少 model 返回 400 且各计一次；无效 URL 也计一次。拒绝恰计一次，停 stub 后额外尝试仍可被独立观察检出。没有原始敏感字段进入证据。

R1-3：所有日志统一写为 UTF-8，verification.log 通过 Node 单一流生成；逐文件严格 UTF-8 解码与 NUL 检查，最终扫描纳入验证日志。name-status 对照基线完整 Git diff。

## 验收第 1–6 项

1. v3-s1-stub-tests.log：17 passed / 0 failures。真实服务成功 schema、401/403、计数和非法 Host 拒绝均覆盖；五种已宣传的 wire 分别经过真实 adapter 解析，含 Bailian 两地区。
2. V3_FAIL_CLOSED：两种合成凭据均在断连后得到 502 PROVIDER_HTTP_ERROR；独立观察各记录八次 adapter 请求，realHostAttempts=0、substituteAttempts=0。控制负测故意的 host/model 替换或非回环目标在独立用例中报告，真实外部调用为零。
3. 无测试环境配置的五个正式 base URLs 回归通过。生产源码零改动，正式入口未导入测试脚本。
4. stub-runbook.md 给出真实启动命令、环境变量名、配置、操作断言、读取计数和停止清理方式。
5. secret-scan.log 对全部交付证据进行严格 UTF-8、NUL 和凭据模式扫描，只输出计数。运行时值另通过响应与 stub 记录的布尔断言检查，不打印凭据。
6. build.log、lint.log、server-suite.log、verification.log 记录实际退出码与检查。ESLint 和 lockfile 与可复用依赖工作树哈希相同，使用原有 lint 命令完整路径范围，无安装或清单变更。远端证据仅为本地缓存 origin/a1r2/v3* 跟踪引用；未实时查询远端，因为本轮零外部调用约束，不 fetch/push。

本次无 app、依赖、CI、生产源码或数据接口改动。只交 S1，请 Role 1 独立首审；未代评，未触碰审核文件，未启动 S2，未宣称 V1–V3 或线上验证通过。
