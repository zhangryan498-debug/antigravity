# M3-ART-1 托管发布界面文案规范（Hosted Publishing UI Copy Spec）

- Slice: M3-ART-1 Slice 1 of 3 (copy spec only; `docs/ui-design-system.md` is Slice 2)
- Owner: Art Director (art line); review: Track A, Role 2 first position
- Branch and base: `m3/m3-art-1-copy-spec` from `b7b609bb825fef38f84ef6602d6cfeac149340ef`
- Language: zh-CN UI copy; every string carries an English gloss (`EN:`) for review only. The gloss is not UI text.
- Sources (read-only):
  - `artifacts/next-phase/m3-hosted-publishing/m3-framework-converged-r8.md` L1079 (slice row), L82 and L897 (`NB-5`), L958-961 (`measuredHealth` and incident notices), L969-973 (operator truth states and the three-way distinction), L853 (diff omissions, warnings, blocking codes), L14 (`6A` / `M3-OQ-6`), L846 and L947 (`NB-4` domain replacement), L851, L855, L857 and L859-862 (capture, preview staging, submit, reject, publish, rollback, unpublish), L854 (rollback preview), L887, L890 and L992 (upload consent, missing media, retention), L998-1007 (approval staffing), L1022-1023 (Class 3 withdrawal, Class 4 hard revocation)
  - `artifacts/next-phase/m3-hosted-publishing/m3-oq-decisions-20261215.md` (`M3-OQ-2 = 2-R1`)
  - `server/src/contracts.ts` L745 (domain status), L751 (environment status), L755-759 (`measuredHealth`), L775-787 (`hostingErrors`)
  - `server/sql/migrations/sqlite/010-hosted-publishing.sql` L105 (release status CHECK; same list in `server/sql/postgres-schema.sql` L534)
  - `app/src/domain/imageStorage.ts` L18-19 (`IMAGES_STAY_LOCAL_SENTENCE`)

## 0. 通用约定（Conventions）

### 0.1 术语表（Terminology）

| 中文 | EN | 用法 |
| --- | --- | --- |
| 托管发布 | Hosted Publishing | 面板名称，固定写法 |
| 预览环境 | Preview environment | 只用于审核前查看，不对公众开放 |
| 正式环境 | Production environment | 顾客访问的线上站点 |
| 发布版本 | Release | 一次可发布的站点内容快照，显示为 `v{n}` |
| 线上版本 | Live version | 正式环境当前对外提供的版本 |
| 自定义域名 | Custom domain | 商家自己拥有并在自己的域名服务商处管理的域名 |
| 第三方平台域名 | Platform-managed domain | 例如 `*.myshopify.com`，由平台持有，Studio 不能在其上托管 |
| 私密预览 | Private preview | 需登录并验证身份才能打开的预览 |
| 撤回 | Withdraw | 商品被下架或移出此站点（Class 3）。新版本不再包含它；回滚时，目标版本中的已撤回商品在你明确确认后会重新出现 |
| 强制撤回 | Hard revocation | 因合规、法律或安全原因强制撤下商品、素材或版本（Class 4）。不能出现在任何发布或回滚中 |
| 下线 | Unpublish | 让某个环境停止对外提供页面 |
| 停用域名 | Retire a domain | 让域名不再用于该站点，不删除商家的 DNS 记录 |

### 0.2 硬性规则（Hard rules, yes/no checks）

1. 界面不显示原始 `err.message`、堆栈、内部 ID 或 HTTP 状态码文本：是。
2. 每个错误提示都有三部分：发生了什么 / 原因 / 下一步：是。
3. 未检测到的状态不写成"正常"或"已上线"：是。
4. 不承诺可用率、访问速度或 SEO 效果：是。
5. 状态徽章同时有图标和中文文字，不只靠颜色：是。
6. 占位符统一用 `{name}` 写法，例如 `{version}`、`{siteName}`、`{hostname}`：是。
7. 按钮文字为动词开头，不超过 8 个汉字：是。

## 1. 发布版本状态（Release statuses, 7）

Source: the 7 values come from `server/sql/migrations/sqlite/010-hosted-publishing.sql` L105 (`hosted_releases.status` CHECK). Frozen `contracts.ts` has no release-status enum, so the table follows the frozen migration. See open question Q2.

| 值 | 徽章文字 | EN | 说明文字 | EN gloss |
| --- | --- | --- | --- | --- |
| `draft` | 草稿 | Draft | 尚未提交审核。版本内容在创建时已固定，不能修改；如需修改，请在工作区编辑后创建新版本。 | Not yet submitted. The release content was fixed when it was created and can't be edited; to change it, edit in the workspace and create a new release. |
| `awaiting_review` | 待审核 | Awaiting review | 已提交，等待有审核权限的成员审核。 | Submitted; waiting for a member with review rights. |
| `approved` | 已批准 | Approved | 审核已通过，尚未发布到正式环境。 | Review passed; not yet published to production. |
| `publishing` | 发布中 | Publishing | 正在发布到正式环境，请勿重复操作。 | Publishing to production; do not repeat the action. |
| `published` | 已发布 | Published | 该版本已发布到正式环境。 | This release has been published to production. |
| `failed` | 发布失败 | Publish failed | 本次发布未完成。线上版本保持不变。 | This publish did not complete. The live version is unchanged. |
| `rolled_back` | 已回滚 | Rolled back | 正式环境已回到其他版本，此版本不再对外提供。 | Production moved to another release; this one is no longer served. |

### 1.1 环境状态（Environment status, `contracts.ts` L751）

| 值 | 徽章文字 | EN | 说明文字 | EN gloss |
| --- | --- | --- | --- | --- |
| `empty` | 尚未发布 | Not published yet | 此环境还没有任何版本。 | This environment has no release yet. |
| `live` | 已上线 | Live | 此环境正在对外提供 `v{version}`。 | This environment is serving `v{version}`. |
| `degraded` | 运行异常 | Degraded | 线上版本仍在，但检测发现问题。 | The live version is still there, but monitoring found a problem. |
| `unpublished` | 已下线 | Unpublished | 此环境已停止对外提供页面。 | This environment no longer serves pages. |

### 1.2 域名状态（Domain status, `contracts.ts` L745）

| 值 | 徽章文字 | EN | 说明文字 | EN gloss |
| --- | --- | --- | --- | --- |
| `pending_ownership` | 待验证所有权 | Ownership pending | 请在你的域名服务商处添加下方 TXT 记录。 | Add the TXT record below at your DNS provider. |
| `verified_ownership` | 所有权已验证 | Ownership verified | 所有权已确认，正在准备 HTTPS 证书。 | Ownership confirmed; preparing the HTTPS certificate. |
| `tls_pending` | 证书准备中 | Certificate pending | HTTPS 证书正在签发，完成后状态会自动更新。 | The HTTPS certificate is being issued; the status updates automatically when it's done. |
| `ready` | 已就绪 | Ready | 域名可以用于此环境。 | The domain can be used for this environment. |
| `failed` | 验证失败 | Verification failed | 验证未通过，请查看原因后重试。 | Verification failed; check the reason and try again. |
| `suspended` | 已暂停 | Suspended | 所有权证明不再有效，域名暂停使用。 | Ownership proof is no longer valid; the domain is paused. |
| `retired` | 已停用 | Retired | 此域名不再用于该站点。 | This domain is no longer used for this site. |

## 2. 运行状况（measuredHealth）

Source: `contracts.ts` L756. L1079 names 4 values; the frozen contract has a fifth value, `unknown`, so copy for it is included too.

| 值 | 徽章文字 | EN | 说明文字 | EN gloss | 语气 |
| --- | --- | --- | --- | --- | --- |
| `healthy` | 运行正常 | Healthy | 最近一次检测（{checkedAt}）正常。 | Last check ({checkedAt}) passed. | 成功 |
| `stale` | 检测已过期 | Check out of date | 检测结果已超过有效期，当前状况未确认。 | The check result has expired; current health is unconfirmed. | 警告 |
| `unobserved` | 尚未检测 | Not checked yet | 此环境没有线上版本，或还没有检测记录。 | This environment has no live version or no check yet. | 警告 |
| `degraded` | 运行异常 | Degraded | 检测发现问题：{detail}。线上版本未被自动撤下。 | A check found a problem: {detail}. The live version was not taken down automatically. | 错误 |
| `unknown` | 状况未知 | Unknown | 暂时无法判断运行状况，请稍后刷新。 | Health cannot be determined right now; refresh later. | 警告 |

检测来源标签（`source`, L757）：`none` 无检测 (EN: no check)；`pre_commit_probe` 发布前检测 (EN: pre-publish check)；`post_commit_monitor` 发布后监测 (EN: post-publish monitor)；`domain_monitor` 域名监测 (EN: domain monitor)。

## 3. 运营真实状态与事件通知（Operator truth states and incident notices）

Source: r8 L972. The production card always shows the last known live version separately from `measuredHealth`.

| 编号 | 状态 | 卡片主文字 | EN | 辅助文字 | EN gloss |
| --- | --- | --- | --- | --- | --- |
| T1 | 线上版本已知 | 线上版本 `v{M}` | Live version `v{M}` | 运行状况见下方徽章。 | Health is shown in the badge below. |
| T2 | 首次发布失败 | 尚未上线（无线上版本） | Not live yet (no live version) | 首次发布未完成，正式环境没有对外提供任何页面。 | The first publish did not complete; production serves no pages. |
| T3 | 候选版本失败 | `v{N}` 发布失败，线上仍为 `v{M}` | `v{N}` failed; `v{M}` is still live | 顾客看到的仍是 `v{M}`。修复后可重新提交。 | Customers still see `v{M}`. Fix the issue and resubmit. |
| T4 | 提交结果未确认 | 发布结果尚未确认 | Publish result not confirmed yet | 请先刷新状态，确认结果后再决定是否重试。 | Refresh the status first, then decide whether to retry. |

T4 的主按钮只能是"刷新状态"（EN: Refresh status）；刷新完成前不显示"重试"。

### 3.1 被动站点事件通知（Passive site-scoped incident notices）

- 只向该站点的授权成员显示；使用 `aria-live="polite"`；不抢焦点；不自动回滚或下线：是。
- 发布后异常：`{siteName}` 正式环境检测到异常：{detail}。线上版本 `v{M}` 未被自动撤下。 EN: `{siteName}` production found a problem: {detail}. Live version `v{M}` was not taken down automatically.
- 域名证明异常：`{hostname}` 的所有权证明不再有效，访问可能受影响。 EN: Ownership proof for `{hostname}` is no longer valid; access may be affected.
- 链接文字：查看托管发布 EN: View Hosted Publishing
- 关闭按钮：知道了 EN: Got it（只隐藏通知，不改变状态）

## 4. 未包含与阻止发布列表（Omission and blocker lists）

Source: r8 L853 (diff returns omissions, warnings and blocking codes).

| 列表 | 标题 | EN | 空状态 | EN gloss |
| --- | --- | --- | --- | --- |
| 阻止发布 | 阻止发布的问题（{count}） | Issues blocking publish ({count}) | 没有阻止发布的问题。 | No issues block publishing. |
| 未包含 | 未包含在此版本中的内容（{count}） | Not included in this release ({count}) | 所有内容都已包含。 | Everything is included. |
| 提醒 | 发布前请留意（{count}） | Check before publishing ({count}) | 没有需要留意的事项。 | Nothing to check. |

- 阻止项格式：{itemName} — 使用第 10 节中该错误代码的"发生了什么"文字，附"查看修复方法"链接。EN: {itemName} — the "what happened" text for that code in section 10, with a "See how to fix" link.
- 未包含项格式：{itemName}：{reason}。EN: {itemName}: {reason}.
- 未包含原因：已撤回 (EN: withdrawn)；已强制撤回 (EN: hard-revoked)；超出媒体限制 (EN: over media limits)；商品未分配到此站点 (EN: product not assigned to this site)。
- 未获上传同意的图片不列入"未包含"：商品仍引用这些图片时，列为阻止项 `RELEASE_MEDIA_MISSING`，无法创建版本。EN: Images without upload consent are not "not included": while a product still references them, they are listed as the blocker `RELEASE_MEDIA_MISSING` and no release can be created.
- 列表存在阻止项时，"提交审核"和"发布"按钮禁用，并显示：请先处理 {count} 个阻止发布的问题。EN: Resolve {count} blocking issues first.

## 5. 对话框（Dialogs）

所有对话框：焦点锁定、Esc 关闭、关闭后焦点回到触发按钮；取消按钮统一为"取消"（EN: Cancel）。

### 5.1 提交审核与审核（Review）

- 提交标题：提交 `v{N}` 审核 EN: Submit `v{N}` for review
- 提交正文：版本内容在创建时已固定，提交后也不能修改。如需修改，请在工作区编辑后创建新版本。EN: The release content was fixed when it was created and can't be edited after submission either. To change it, edit in the workspace and create a new release.
- 审核规则说明（站点有 2 位及以上审核成员）：此版本的创建人和提交人不能审核，请由其他有审核权限的成员批准。EN: The site has two or more approvers, so the creator and submitter of this release can't review it; ask a different member with review rights.
- 审核规则说明（站点只有 1 位审核成员）：你是此站点唯一有审核权限的成员，可以审核自己创建或提交的版本，本次批准会记入审计记录。EN: You are the site's only member with review rights, so you can review a release you created or submitted; this approval is recorded in the audit log.
- 提交按钮：提交审核 EN: Submit for review
- 审核标题：审核 `v{N}` EN: Review `v{N}`
- 审核正文：请在预览环境中查看此版本，并核对下方变更与阻止发布列表。EN: View this release in the preview environment and check the changes and blocker list below.
- 审核按钮：批准 EN: Approve；退回 EN: Reject
- 发布人提示（批准人不能发布时）：此版本由你批准，且站点还有其他可发布成员或多位审核成员，需要由其他有发布权限的成员发布。EN: You approved this release and the site has other publishers or several approvers, so a different member with publish rights must publish it.
- 核对示例（r8 L1002、L1005、L1007）：
  - 只有 1 位 owner：显示"唯一审核成员"说明；owner 本人批准（记入审计）后自行发布。EN: Solo owner: the sole-approver note shows; the owner approves (audited) and publishes.
  - 1 位 operator + 1 位 owner：operator 创建并提交，owner 批准，operator 发布；owner 尝试发布时显示发布人提示。EN: Operator plus owner: the operator creates and submits, the owner approves, the operator publishes; the owner sees the publisher note on publish.
  - 1 位 owner + 1 位 admin：owner 创建并提交，admin 批准，owner 发布；admin 尝试发布时显示发布人提示。EN: Owner plus admin: the owner creates and submits, the admin approves, the owner publishes; the admin sees the publisher note on publish.

### 5.2 退回（Rejection）

- 标题：退回 `v{N}` EN: Reject `v{N}`
- 正文：请写明需要修改的内容，提交人会看到这段说明。退回后版本回到草稿，内容保持不变；如需修改，请在工作区编辑后创建新版本。EN: Say what needs to change; the submitter will see this note. The release returns to draft with its content unchanged; to change it, edit in the workspace and create a new release.
- 输入框标签：退回原因（必填） EN: Reason (required)
- 空值提示：请填写退回原因。EN: Enter a reason.
- 按钮：确认退回 EN: Confirm rejection

### 5.3 审核失效后重新提交（Stale-approval re-submit）

- 标题：审核已失效 EN: Approval no longer valid
- 正文（域名验证续期，同一域名）：批准后，此版本所用域名的所有权验证已续期，原审核不再有效。版本内容和域名都没有变化，请重新提交同一版本审核。EN: The domain's ownership verification was renewed after approval, so the approval no longer applies. The release content and domain are unchanged; resubmit this same release for review.（按钮：重新提交审核 EN: Resubmit for review；仅在此版本仍可提交时显示。EN: shown only while this release is still eligible for submission.）
- 正文（已更换域名）：批准后，此环境已更换为新域名，此版本不能再提交或发布。请在工作区用新域名创建新版本，暂存到预览环境并通过预览验证后再提交审核。EN: This environment switched to a new domain after approval, so this release can't be submitted or published. Create a new release on the new domain from the workspace, stage and verify it on preview, then submit it for review.（按钮：前往工作区创建新版本 EN: Create a new release in the workspace；不显示"重新提交审核"。EN: "Resubmit for review" is not shown.）
- 正文（规则变更）：批准后，发布规则已更新，原审核不再有效。需要重新审核后才能发布。EN: Publishing rules changed after approval, so the approval no longer applies. Review again before publishing.（按钮：重新提交审核 EN: Resubmit for review）
- 核对示例（r8 L946；§5.7）：验证续期时显示"重新提交审核"，提交的是同一版本；更换域名后只引导创建并预览新版本。EN: Renewal shows "Resubmit for review" for the same release; after a replacement, the merchant is sent to create and preview a new release.

### 5.4 回滚前确认：反向差异与撤回说明（Pre-confirmation reverse-diff rollback withdrawal disclosure）

- 标题：回滚到 `v{target}`？ EN: Roll back to `v{target}`?
- 正文（有线上版本时）：正式环境将从 `v{current}` 回到 `v{target}`。确认前请查看顾客将看到的变化。EN: Production will go from `v{current}` back to `v{target}`. Check what customers will see before confirming.
- 正文（下线后没有线上版本时）：正式环境目前没有线上版本。确认后，`v{target}` 将重新上线，"将新增"中的内容都会出现在线上。EN: Production has no live version now. After you confirm, `v{target}` goes live again and everything under "Will be added" appears.
- 差异分组：将新增（{count}） EN: Will be added；将变更（{count}） EN: Will change；将移除（{count}） EN: Will be removed；不变（{count}） EN: Unchanged
- 撤回说明（已撤回商品，Class 3）：以下 {count} 个商品目前已撤回，但包含在 `v{target}` 中。确认回滚后，它们会在正式环境重新出现：{list}。EN: These {count} products are currently withdrawn but are part of `v{target}`. After you confirm the rollback, they will reappear in production: {list}.
- 确认勾选（{count} 大于 0 时必选）：我已了解以上 {count} 个已撤回商品会重新出现。EN: I understand these {count} withdrawn products will reappear.
- 强制撤回阻止（Class 4）：`v{target}` 包含 {count} 项被强制撤回的内容，无法回滚到此版本：{list}。请选择其他版本。EN: `v{target}` contains {count} hard-revoked items and can't be restored: {list}. Choose another release.（"确认回滚"按钮禁用）
- 输入框标签：回滚原因（必填） EN: Rollback reason (required)
- 输入说明：说明为什么需要回滚，此原因会记入审计记录。EN: Say why you're rolling back; this is recorded in the audit log.
- 空值提示：请填写回滚原因。EN: Enter a reason for the rollback.
- 按钮：确认回滚 EN: Confirm rollback（填写原因并完成必选确认前禁用）
- 说明过期时：查看后，已撤回商品列表或反向差异发生了变化，之前的确认已失效。请重新加载，查看最新影响后再次确认。EN: The withdrawn-product list or reverse diff changed after you looked, so your earlier confirmation no longer applies. Reload, review the latest impact, and confirm again.（按钮：重新加载 EN: Reload）
- 核对示例（r8 L854、L861、L1022-1023）：
  - 只有已撤回商品：显示撤回说明和确认勾选；勾选并填写原因后可以回滚。EN: Withdrawn only: the withdrawal notice and checkbox show; rollback proceeds after the box is ticked and a reason is entered.
  - 包含强制撤回内容：显示强制撤回阻止，不能回滚。EN: Hard-revoked content: the hard-revocation block shows; rollback is not possible.
  - 确认后撤回列表变化：显示"说明过期"，重新加载后再次确认。EN: List changed after confirmation: the stale notice shows; reload and confirm again.
  - 下线后没有线上版本：显示"下线后没有线上版本"正文，比较方向为"无线上版本 → `v{target}`"。EN: Nothing live after unpublish: the no-live-version body shows; the comparison is "no live version → `v{target}`".

### 5.5 下线（Unpublish）

- 标题：下线{environmentName}？ EN: Unpublish {environmentName}?
- 正文：下线后，{hostname} 将不再显示站点页面。发布历史会保留，你可以稍后重新发布。EN: After unpublishing, {hostname} stops showing site pages. Release history is kept, and you can publish again later.
- 输入框标签：下线原因（必填） EN: Unpublish reason (required)
- 输入说明：说明为什么需要下线，此原因会记入审计记录。EN: Say why you're unpublishing; this is recorded in the audit log.
- 空值提示：请填写下线原因。输入站点名称只用于确认操作，不能代替原因。EN: Enter a reason. Typing the site name only confirms the action; it isn't a reason.
- 确认输入：请输入站点名称 {siteName} 以确认。EN: Type the site name {siteName} to confirm.
- 按钮：确认下线 EN: Confirm unpublish（填写原因并输入站点名称前禁用）

### 5.6 设置域名（Domain setup）

- 标题：添加{environmentName}域名 EN: Add {environmentName} domain
- 正文：请输入你自己拥有的域名。预览环境和正式环境需要使用两个不同的域名。EN: Enter a domain you own. Preview and production need two different domains.
- 输入框标签：域名 EN: Domain
- 输入提示：只能包含字母、数字、点和连字符。EN: Letters, numbers, dots and hyphens only.
- 下一步说明：在你的域名服务商处添加以下 TXT 记录，然后选择"检查记录"。EN: Add this TXT record at your DNS provider, then choose "Check record".
- 设为主域名说明：验证完成后，域名显示"已就绪"，但不会自动成为主域名。选择"设为主域名"后，此环境才会使用它。EN: Once verified, the domain shows "Ready" but doesn't become primary automatically. Choose "Set as primary" so this environment uses it.
- 已就绪但不是主域名时：{hostname} 已就绪，但还不是{environmentName}的主域名。请选择"设为主域名"。EN: {hostname} is ready but isn't the primary domain for {environmentName} yet. Choose "Set as primary".
- 预览要求：预览环境有已就绪并设为主域名的域名后，即可创建版本并暂存到预览环境，不需要正式域名。EN: Once preview has a domain that is ready and set as primary, you can create a release and stage it on preview; no production domain is needed.
- 正式环境要求：正式环境还没有已就绪并设为主域名的域名时，创建的版本只能用于预览，之后也不能提交审核或发布。正式域名就绪并设为主域名后，请在工作区创建新版本，暂存到预览环境并通过预览验证，再提交审核。提交时正式域名也需要仍处于已就绪状态。EN: A release created while production has no domain that is ready and set as primary is preview-only and can never be submitted or published. Once a production domain is ready and set as primary, create a new release from the workspace, stage and verify it on preview, then submit it for review. The production domain must still be ready when you submit.
- 按钮：添加域名 EN: Add domain；检查记录 EN: Check record；设为主域名 EN: Set as primary
- 核对示例（r8 L845、L851、L855、L857）：
  - 域名已就绪但未设为主域名时，仍提示"设为主域名"。EN: A ready but non-primary domain still prompts "Set as primary".
  - 只有预览主域名、没有正式主域名：可以创建版本并暂存到预览环境，该版本标为仅预览。EN: Preview primary only, no production primary: a release can be created and staged on preview, and it is marked preview-only.
  - 正式域名设为主域名后：原仅预览版本仍不能提交；新建的版本在通过预览验证前也不能提交。EN: After a production domain is set as primary: the earlier preview-only release still can't be submitted, and the new release can't be submitted until its preview is verified.

### 5.7 更换域名（Domain replacement）

- 标题：更换{environmentName}域名 EN: Replace {environmentName} domain
- 正文：更换域名分 4 步。EN: Replacing the domain takes 4 steps.
  1. 添加并验证新域名；如果新域名已作为候选域名添加，直接继续验证，无需再次添加。此步骤不改变 {oldHostname} 当前的提供状态，实际状况以运行状况徽章为准。EN: Add and verify the new domain; if it's already added as a candidate, just finish its verification instead of adding it again. This step doesn't change what {oldHostname} currently serves; its actual health is shown by the health badge.
  2. 如果此环境有线上版本（包括运行异常状态），先下线{environmentName}。从此步骤起，{oldHostname} 停止提供页面。EN: If this environment has a live version (including a degraded one), unpublish {environmentName} first. {oldHostname} stops serving pages from this step.
  3. 将新域名设为主域名。这一步会自动停用旧域名，之后无需再单独停用。EN: Set the new domain as primary. This retires the old domain automatically; you don't need to retire it afterwards.
  4. 用新域名创建新版本：预览环境在暂存成功后恢复访问；正式环境在新版本暂存到预览环境并通过预览验证、提交审核、获得批准并发布成功后恢复访问。EN: Create a new release on the new domain: preview is back once staging succeeds; production is back once the new release is staged and verified on preview, submitted, approved and published successfully.
- 中断说明：从第 2 步起，此环境的页面无法访问，直到新版本在预览环境暂存成功，或在正式环境发布成功为止。EN: From step 2, pages are unavailable until a new release is staged on preview or published to production successfully.
- 仅预览版本说明：正式域名就绪并设为主域名前创建的版本只能用于预览：可以暂存到预览环境查看，但不能提交审核或发布，正式域名就绪后也不会改变。正式域名就绪并设为主域名后，请在工作区创建新版本，暂存到预览环境并通过预览验证后再提交审核。EN: Releases created before a production domain is ready and set as primary are preview-only: they can be staged and viewed on preview but can't be submitted or published, and this doesn't change once production is ready. Once a production domain is ready and set as primary, create a new release from the workspace, stage and verify it on preview, then submit it for review.
- 需先下线时：此环境仍有线上版本，需要先下线才能更换域名。EN: This environment still has a live version; unpublish it before replacing the domain.
- 按钮：开始更换 EN: Start replacement

### 5.8 停用域名（Domain retirement）

- 标题：停用 {hostname}？ EN: Retire {hostname}?
- 正文：停用后，Studio 不再在此域名上提供页面。你在域名服务商处的 DNS 记录不会被修改，请自行清理。EN: After retiring, Studio stops serving pages on this domain. Your DNS records at the provider are not changed; clean them up yourself.
- 不可停用时：这是当前主域名或正在使用的域名，不能单独停用。如需改用其他域名，请按"更换域名"操作：此环境有线上版本时先下线，再将新域名设为主域名，旧域名会随之自动停用。只有未设为主域名、也未在使用的候选域名可以在这里直接停用。EN: This is the primary or active domain and can't be retired on its own. To move to another domain, use "Replace domain": unpublish this environment if it has a live version, then set the new domain as primary, which retires this one automatically. Only a candidate domain that isn't primary or in use can be retired here directly.
- 按钮：确认停用 EN: Confirm retirement

## 6. 三种上线方式的区别（Platform launch vs custom DNS vs private preview）

Source: r8 L973 and `M3-OQ-2 = 2-R1`. Show this block in the domain setup panel.

| 方式 | 标题 | 说明 | EN gloss |
| --- | --- | --- | --- |
| (a) 第三方平台上线 | 在第三方平台上开店 | 像 `*.myshopify.com` 这样的地址属于平台，店铺内容留在平台上，由平台托管。Studio 不能在这类地址上发布；若填入，系统会提示不支持此类地址。 | Addresses like `*.myshopify.com` belong to the platform and the store stays there. Studio cannot publish to them. Entering one shows that this kind of address isn't supported. |
| (b) 自定义域名 | 使用你自己的域名 | 你需要准备两个自己拥有的域名：一个用于预览环境，一个用于正式环境。Studio 不提供域名，DNS 记录由你在自己的域名服务商处设置。 | You need two domains you own: one for preview, one for production. Studio provides no domains; you set DNS at your own provider. |
| (c) 私密预览 | 登录后查看预览 | 预览环境只对已登录并通过验证的站点成员开放，不对公众开放。 | Preview is open only to signed-in, verified site members, not to the public. |

## 7. 私密预览"继续"页面（Inert `200` `POST /__preview-access` Continue page, `NB-5`）

Constraints (yes/no): zero inline `script`; zero inline `style`; zero `style=""` attributes; copy readable with JS disabled; page `lang` is `zh-CN`; the continue control is a plain link because `form-action 'none'` blocks form submission.

| 元素 | 中文 | EN gloss |
| --- | --- | --- |
| 页面标题（title） | 私密预览验证成功 · BusinessHub Studio | Private preview verified · BusinessHub Studio |
| 主标题（h1） | 验证成功 | Verified |
| 正文 | 你已通过私密预览验证。选择下方链接打开预览页面。 | You passed private preview verification. Use the link below to open the preview. |
| 链接文字 | 继续打开 {siteName} 的私密预览 | Continue to the private preview of {siteName} |
| 补充说明 | 此预览只供站点成员查看，请勿分享链接。 | This preview is for site members only; do not share the link. |
| 失效提示 | 若页面提示验证已过期，请回到 Studio 重新打开预览。 | If the page says verification expired, return to Studio and open the preview again. |

Accessibility notes: one `h1`; link text names its destination (no bare "点击这里"); body text meets 4.5:1 through the same-origin stylesheet tokens defined in Slice 2.

## 8. 图片本地保存说明替换文案（`IMAGES_STAY_LOCAL_SENTENCE`, `6A`）

Current (`imageStorage.ts` L18-19): "Images are not uploaded to the cloud workspace, synced to other devices, or in JSON backups. Keep originals to re-upload on another device."

Art-approved replacement (spec text only; `M3-FE-2` changes the code):

```text
Images are not included in JSON backups. Keep your original image files so you can add them again after restoring a backup on another device.
```

中文版本：图片不包含在 JSON 备份中。请保留原始图片文件，以便在其他设备上恢复备份后重新添加。

Checks: keeps backup-only meaning (yes); drops the cloud-workspace clause, because hosted upload now exists behind consent (yes); contains neither of the two `6A` forbidden phrases (yes, see grep in the report); length 141 characters, two sentences.

## 9. 托管媒体上传同意对话框（Hosted media upload consent modal）

Source: `6A` limits, r8 L14.

- 标题：上传图片用于托管发布？ EN: Upload images for hosted publishing?
- 正文：发布到预览或正式环境时，此站点商品中的图片需要上传到 Studio 托管存储，供访客查看。只有本站点会使用这些图片。EN: To publish to preview or production, this site's product images must be uploaded to Studio hosted storage so visitors can see them. Only this site uses them.
- 上传位置：Studio 托管存储中仅属于站点 {siteName} 的存储区，原始文件不公开。EN: A storage area in Studio hosted storage that belongs only to site {siteName}; original files are not public.
- 上传文件：{count} 张图片，合计 {size}：{fileList}。EN: {count} images, {size} in total: {fileList}.
- 限制列表标题：上传限制 EN: Upload limits
  - 每张图片不超过 5 MiB EN: Up to 5 MiB per image
  - 每个商品最多 5 张 EN: Up to 5 images per product
  - 每个发布版本合计不超过 100 MiB EN: Up to 100 MiB per release
  - 每个租户合计不超过 1 GiB EN: Up to 1 GiB per tenant
- 保留说明：图片会随引用它们的发布版本一起保留：90 天内的发布版本、最近 10 个已发布版本和你固定的版本都会保留其图片。当前版本不会自动删除已上传的图片。EN: Images are kept with the releases that reference them: releases from the last 90 days, the last 10 published releases and any pinned releases keep their images. The current version never deletes uploaded images automatically.
- 范围说明：本次同意只适用于站点 {siteName}，共 {count} 张图片，合计 {size}。EN: This consent covers site {siteName} only: {count} images, {size} in total.
- 备份说明：上传后，图片仍不包含在 JSON 备份中。EN: After upload, images are still not in JSON backups.
- 主按钮：同意并上传 EN: Agree and upload
- 次按钮：暂不上传 EN: Not now（选择后不上传任何图片，也不会从商品中移除图片。EN: nothing is uploaded and no image is removed from products.）
- 不上传与移除引用的区别：暂不上传不等于移除图片引用。商品仍引用的图片未上传时，无法创建版本，并显示阻止项 `RELEASE_MEDIA_MISSING`。如不需要这些图片，请在工作区从商品中移除它们。EN: Not uploading isn't the same as removing the image reference. While a product still references an image that isn't uploaded, no release can be created and the blocker `RELEASE_MEDIA_MISSING` shows. If you don't need the images, remove them from the products in the workspace.

## 10. p14ErrorCopy 三段式错误文案（hostingErrors, 36 codes）

Source: `contracts.ts` L775-787. Every row has three parts; no row shows or points to a raw `err.message`. Mandatory L1079 codes are marked ★.

| 代码 | HTTP | 发生了什么 | 原因 | 下一步 |
| --- | --- | --- | --- | --- |
| `SITE_NOT_FOUND` | 404 | 找不到该站点。EN: Site not found. | 站点可能已删除，或你没有访问权限。EN: It may be deleted, or you lack access. | 返回站点列表重新选择。EN: Go back to the site list and choose again. |
| `JOB_NOT_FOUND` | 404 | 找不到该发布任务。EN: Publishing job not found. | 任务记录可能已过期。EN: The job record may have expired. | 刷新托管发布面板查看最新状态。EN: Refresh Hosted Publishing to see the latest status. |
| `DOMAIN_NOT_FOUND` | 404 | 找不到该域名。EN: Domain not found. | 它可能已被移除，或属于其他站点。EN: It may be removed or belong to another site. | 刷新域名列表后重试。EN: Refresh the domain list and retry. |
| `RELEASE_NOT_FOUND` | 404 | 找不到该发布版本。EN: Release not found. | 该版本不属于此站点，或已不可用。EN: It is not in this site or no longer available. | 在发布历史中重新选择版本。EN: Pick a release again from history. |
| `ASSET_NOT_FOUND` | 404 | 找不到该图片素材。EN: Image asset not found. | 素材可能已删除或被强制撤回。EN: It may be deleted or hard-revoked. | 重新上传图片，或在工作区从商品中移除它。EN: Upload it again or remove it from the product in the workspace. |
| `PERMISSION_DENIED` | 403 | 你没有执行此操作的权限。EN: You can't do this. | 你在此站点的角色不含该托管发布权限。EN: Your site role lacks this hosted publishing right. | 请站点管理员为你分配相应角色。EN: Ask a site admin for the right role. |
| `SEPARATION_OF_DUTIES_REQUIRED` | 403 | 此操作需要由其他成员完成。EN: A different member must do this. | 站点有 2 位及以上审核成员时，创建人和提交人不能审核；站点有其他可发布成员或多位审核成员时，批准人不能发布。只有 1 位审核成员且没有其他可发布成员时，可由本人审核并发布（记入审计）。EN: With two or more approvers, the creator and submitter can't review; with other publishers or several approvers, the approver can't publish. With one approver and no other publishers, that member may review and publish (audited). | 审核请由其他有审核权限的成员完成；发布请由其他有发布权限的成员完成。EN: Have a different member with review rights review it, or a different member with publish rights publish it. |
| `IDEMPOTENCY_KEY_REQUIRED` | 400 | 请求未能处理。EN: The request could not be processed. | 页面版本可能过旧，缺少防重复提交标识。EN: The page may be outdated and missing its duplicate-protection key. | 刷新页面后重试；仍失败请联系管理员。EN: Refresh and retry; contact an admin if it persists. |
| `IDEMPOTENCY_KEY_CONFLICT` | 409 | 此操作与之前的一次提交冲突。EN: This conflicts with an earlier submission. | 同一操作已用不同内容提交过。EN: The same action was sent earlier with different content. | 刷新查看上次结果，再决定是否重新操作。EN: Refresh to see the earlier result, then decide. |
| `VERSION_CONFLICT` | 409 | 内容已被他人更新。EN: Someone else updated this. | 打开页面后，发布或域名设置已变化。EN: Publishing or domain settings changed after you opened the page. | 刷新核对最新内容后重新操作。EN: Refresh, check the latest, and try again. |
| ★ `APPROVAL_STALE_DOMAIN` | 409 | 审核已失效。EN: Approval no longer valid. | 批准后，此版本所用域名的验证已续期（域名不变），或此环境已更换为新域名。EN: After approval, the domain's verification was renewed (same domain), or this environment switched to a new domain. | 验证续期：版本内容未变且仍可提交时，重新提交同一版本审核。已更换域名：在工作区用新域名创建新版本，暂存到预览环境并通过预览验证后再提交审核。EN: Renewal: if the release is unchanged and still eligible, resubmit the same release for review. Replacement: create a new release on the new domain from the workspace, stage and verify it on preview, then submit it. |
| ★ `APPROVAL_STALE_POLICY` | 409 | 审核已失效：发布规则已变更。EN: Approval expired: rules changed. | 批准后，发布规则（如强制撤回或媒体限制）已更新。EN: Publishing rules (such as hard revocations or media limits) changed after approval. | 重新提交审核。EN: Resubmit for review. |
| ★ `DOMAIN_PROOF_EXPIRED` | 409 | 域名所有权验证已过期。EN: Domain ownership proof expired. | 验证超过有效期，需要再次确认所有权。EN: The proof passed its validity period. | 在域名设置中重新验证，按提示更新 TXT 记录。EN: Verify again in domain settings and update the TXT record. |
| ★ `DOMAIN_PROOF_SUSPENDED` | 409 | 域名验证已暂停。EN: Domain verification suspended. | 所有权证明不再有效，例如 TXT 记录被删除。EN: The proof is no longer valid, for example the TXT record was removed. | 恢复 TXT 记录后重新验证。EN: Restore the TXT record and verify again. |
| ★ `DOMAIN_NOT_READY` | 409 | 域名尚未就绪。EN: Domain not ready. | 所有权验证或 HTTPS 证书尚未完成。EN: Ownership or the HTTPS certificate is not finished. | 等待状态变为"已就绪"后再操作。EN: Wait until the status is "Ready". |
| ★ `DOMAIN_DNS_MISMATCH` | 409 | 域名的 DNS 设置不正确。EN: DNS settings don't match. | DNS 记录未按要求设置，或 TXT 值不一致。EN: DNS records aren't set as required, or the TXT value differs. | 对照域名设置中的说明修改记录，再选"检查记录"。EN: Fix the records per the instructions, then choose "Check record". |
| ★ `DOMAIN_ENVIRONMENT_MISMATCH` | 409 | 域名与环境不匹配。EN: Domain doesn't match the environment. | 预览域名不能用于正式环境，反之亦然。EN: A preview domain can't serve production, and vice versa. | 为该环境选择对应的域名。EN: Choose the domain set up for this environment. |
| ★ `DOMAIN_RETIRE_FORBIDDEN_PRIMARY_OR_ACTIVE` | 409 | 无法停用此域名。EN: This domain can't be retired. | 它是当前主域名，或正在为线上版本提供访问。EN: It is the primary domain or is serving the live version. | 如需改用其他域名，请更换域名：有线上版本时先下线此环境，再将新域名设为主域名，此域名会随之自动停用，无需再次停用。EN: To move to another domain, replace it: unpublish this environment if it has a live version, then set the new domain as primary; this domain is retired automatically, with no further retirement needed. |
| ★ `DOMAIN_ALREADY_RETIRED` | 409 | 此域名已停用。EN: Domain already retired. | 之前已停用，例如更换域名时已自动停用，无需重复操作。EN: It was retired earlier, for example automatically when the domain was replaced. | 刷新域名列表；如需使用请重新添加。EN: Refresh the list; add it again if you need it. |
| `HOSTNAME_IN_USE` | 409 | 该域名已被使用。EN: Domain already in use. | 它已在使用中：可能已添加到此环境，也可能绑定在其他站点或环境。EN: It's already in use: it may already be added to this environment, or be bound to another site or environment. | 先查看此环境的域名列表。如已作为候选域名在列表中：已有候选域名无需重复添加。按需完成验证。若要更换主域名且此环境仍有线上版本（包括运行异常），请先按"更换域名"流程下线此环境，再选择"设为主域名"。没有线上版本时，候选域名就绪后可直接设为主域名。如已是主域名但未就绪或验证已过期，在该域名上重新验证，无需下线。如不在列表中，换一个域名，或先在原处释放它：主域名需通过更换域名释放，未使用的候选域名可直接停用。EN: Check this environment's domain list first. If it's listed as a candidate: Do not add an existing candidate again. Complete verification if needed. To replace a primary while a release is live or degraded, use "Replace domain" to unpublish this environment before choosing "Set as primary". With no live release, promote the ready candidate directly. If it's the primary but isn't ready or its proof expired, verify it again on the same domain; no unpublishing is needed. If it isn't listed, use another domain, or free it where it's used first: replace it there if it's a primary domain, or retire it if it's an unused candidate. |
| `DOMAIN_SLOT_OCCUPIED` | 409 | 该环境已有待处理的域名。EN: This environment already has a pending domain. | 每个环境同一时间只能有一个候选域名。EN: Each environment allows one candidate domain at a time. | 如果现有候选域名就是你要用的域名：已有候选域名无需重复添加。按需完成验证。若要更换主域名且此环境仍有线上版本（包括运行异常），请先按"更换域名"流程下线此环境，再选择"设为主域名"。没有线上版本时，候选域名就绪后可直接设为主域名。如需改用其他域名，先停用现有候选域名，再添加新域名。EN: If the current candidate is the domain you want: Do not add an existing candidate again. Complete verification if needed. To replace a primary while a release is live or degraded, use "Replace domain" to unpublish this environment before choosing "Set as primary". With no live release, promote the ready candidate directly. To use a different domain, retire the current candidate first, then add the new one. |
| `LIVE_RELEASE_HOST_MISMATCH` | 409 | 线上版本与域名不一致。EN: Live release and domain don't match. | 此环境仍有线上版本（包括运行异常状态），不能直接将其他域名设为主域名。EN: This environment still has a live version, including a degraded one, so another domain can't be set as primary directly. | 先下线此环境，再选择"设为主域名"。EN: Unpublish this environment first, then choose "Set as primary". |
| `SITE_HOSTING_ACTIVE` | 409 | 站点仍在托管发布中。EN: Site hosting is still active. | 环境仍有线上版本，或有发布任务正在排队或进行中，此操作需要先下线。EN: An environment is still live, or a publish job is queued or running; this needs unpublishing first. | 先下线对应环境，再执行此操作。EN: Unpublish that environment, then retry. |
| ★ `ROLLBACK_WITHDRAWAL_DISCLOSURE_STALE` | 409 | 回滚说明已过期。EN: Rollback disclosure is out of date. | 查看后，线上版本、已撤回商品列表或反向差异发生了变化，之前的确认已失效。EN: The live version, withdrawn-product list or reverse diff changed after you looked, so your confirmation no longer applies. | 重新加载回滚影响，查看最新的已撤回商品和差异后再次确认。EN: Reload the rollback impact, review the latest withdrawn products and diff, and confirm again. |
| `INVALID_STATE` | 409 | 当前状态下无法执行此操作。EN: Not possible in the current state. | 版本或环境状态已改变，例如已在发布中。EN: The release or environment state changed, for example it is already publishing. | 刷新后查看当前状态。EN: Refresh to see the current state. |
| `PAYLOAD_TOO_LARGE` | 413 | 上传内容过大。EN: Upload too large. | 超出限制：每张图片 5 MiB，每个商品 5 张，每个版本 100 MiB，每个租户 1 GiB。EN: Over limits: 5 MiB per image, 5 per product, 100 MiB per release, 1 GiB per tenant. | 压缩或减少图片后重试。EN: Compress or remove images and retry. |
| ★ `PLATFORM_MANAGED_DOMAIN_UNSUPPORTED_FOR_STUDIO_HOSTING` | 422 | 不支持第三方平台域名。EN: Platform-managed domains aren't supported. | `*.myshopify.com` 等地址属于平台，Studio 不能在其上发布。EN: Addresses like `*.myshopify.com` belong to the platform. | 改用你自己拥有的自定义域名。EN: Use a custom domain you own. |
| ★ `PREVIEW_DOMAIN_NOT_READY` | 422 | 预览域名尚未就绪。EN: Preview domain not ready. | 预览环境还没有已就绪、已设为主域名且验证有效的域名，无法创建版本或暂存预览。EN: Preview has no domain that is ready, set as primary and freshly verified, so no release can be created or staged. | 先在"预览环境"中确认主域名：还没有预览域名时，添加并验证一个，再选择"设为主域名"。已有预览候选域名时：已有候选域名无需重复添加。按需完成验证。若要更换主域名且此环境仍有线上版本（包括运行异常），请先按"更换域名"流程下线此环境，再选择"设为主域名"。没有线上版本时，候选域名就绪后可直接设为主域名。主域名未就绪或验证已过期时，在该域名上重新验证，无需添加新域名，也无需下线。预览主域名就绪后，再创建版本。EN: First check the primary domain under Preview: if there's no preview domain yet, add and verify one, then choose "Set as primary". If a preview candidate already exists: Do not add an existing candidate again. Complete verification if needed. To replace a primary while a release is live or degraded, use "Replace domain" to unpublish this environment before choosing "Set as primary". With no live release, promote the ready candidate directly. If the primary domain isn't ready or its proof has expired, verify it again on the same domain without adding a new one or unpublishing. Once the preview primary is ready, create the release. |
| ★ `PRODUCTION_DOMAIN_NOT_READY` | 422 | 此版本仅供预览。EN: This release is preview-only. | 此版本创建时正式环境还没有已就绪并设为主域名的域名，因此只能用于预览，不能提交审核或发布。EN: Production had no domain that was ready and set as primary when this release was created, so it is preview-only and can't be submitted or published. | 先检查正式主域名。继续使用当前主域名时，验证有效且已就绪即可跳过设置，否则在原域名上重新验证，无需下线。首次设置或更换域名时，已有候选域名无需重复添加，没有时再添加。按需完成验证。候选域名就绪后，若正式环境仍有线上版本（包括运行异常），先按"更换域名"流程下线正式环境，再选择"设为主域名"。没有线上版本时可直接设为主域名。然后在工作区创建新版本，暂存到预览环境并通过预览验证后再提交审核。原版本仍仅供预览，不能提交。EN: Check the production primary first. To keep it, skip setup if it is ready with valid proof. Otherwise, verify it again in place without unpublishing. For first setup or replacement, reuse the candidate or add one if absent. Complete verification if needed. Once the candidate is ready, if production has a live or degraded release, use "Replace domain" to unpublish production before choosing "Set as primary". With no current release, promote directly. Then create a new release from the workspace, stage and verify it on preview, and submit it. The original release stays preview-only and can't be submitted. |
| `RELEASE_CHECK_FAILED` | 422 | 发布前检查未通过。EN: Pre-publish checks failed. | 版本中有阻止发布的问题。EN: The release has blocking issues. | 查看"阻止发布的问题"列表，逐项修复。EN: Fix each item in the blocking issues list. |
| `RELEASE_MEDIA_MISSING` | 422 | 版本缺少图片。EN: Release is missing images. | 商品引用的部分图片尚未上传到托管存储，例如未获上传同意。EN: Some images that products reference aren't in hosted storage, for example because upload wasn't consented. | 在上传对话框中同意上传；如不需要这些图片，请在工作区从商品中移除它们后再创建版本。EN: Consent to upload, or remove those images from the products in the workspace, then create the release. |
| ★ `ROLLBACK_CONTAINS_REVOKED_CONTENT` | 422 | 无法回滚到该版本。EN: Can't roll back to this release. | 目标版本包含被强制撤回的内容。EN: The target release contains hard-revoked content. | 选择其他版本回滚。EN: Choose another release. |
| ★ `RELEASE_CONTAINS_REVOKED_CONTENT` | 422 | 版本包含被强制撤回的内容。EN: Release contains hard-revoked content. | 部分商品或素材在创建版本后被强制撤回。EN: Some products or assets were hard-revoked after the release was created. | 已创建的版本不能修改。请在工作区移除这些内容，创建新版本后重新提交审核。EN: A created release can't be edited. Remove them in the workspace, create a new release and submit it. |
| `VALIDATION_FAILED` | 422 | 填写的信息有误。EN: Some details are invalid. | 有字段格式不正确，例如域名只能含字母、数字、点和连字符。EN: A field has the wrong format, for example domains allow letters, numbers, dots and hyphens only. | 按字段下方提示修改后重试。EN: Fix the field as shown and retry. |
| `RATE_LIMITED` | 429 | 操作过于频繁。EN: Too many requests. | 短时间内请求次数过多。EN: Too many requests in a short time. | 稍等片刻后再试。EN: Wait a moment and retry. |
| `ADAPTER_UNAVAILABLE` | 503 | 托管服务暂时不可用。EN: Hosting service temporarily unavailable. | 暂时无法连接托管服务，本次操作未执行。EN: The hosting service can't be reached; this action did not run. | 稍后重试；持续出现请联系管理员。EN: Retry later; contact an admin if it persists. |

Count: 36 of 36 `hostingErrors` keys; 15 of 15 mandatory ★ codes.

## 11. 完整性核对（Completeness checklist）

| # | L1079 item | Covered by | Result |
| --- | --- | --- | --- |
| 1 | 7 release statuses | Section 1 (plus 1.1 environment, 1.2 domain) | 7/7 |
| 2 | `measuredHealth` healthy/stale/unobserved/degraded | Section 2 | 4/4, plus `unknown` |
| 3 | 4 operator truth states and passive site-scoped incident notices | Section 3 and 3.1 | 4/4 |
| 4 | Omission and blocker lists | Section 4 | yes |
| 5 | Dialogs: review, rejection, stale re-submit, rollback disclosure, unpublish, domain setup, replacement, retirement | Sections 5.1-5.8 | 8/8 |
| 6 | Platform launch vs custom DNS vs private preview | Section 6 | 3/3 |
| 7 | Inert `200` Continue page copy (`NB-5`) | Section 7 | yes |
| 8 | `IMAGES_STAY_LOCAL_SENTENCE` replacement (`6A`) | Section 8 | yes |
| 9 | Hosted media upload consent modal | Section 9 | yes, 4 limits |
| 10 | 3-part `p14ErrorCopy` for every hosted error code | Section 10 | 36/36 codes, 15/15 mandatory |
| 11 | Completeness checklist | Section 11 | yes |

Open questions for Role 2:

- Q1: The brief expects 34 codes at L775-786; frozen `contracts.ts` has 36 keys at L775-787. The spec covers all 36.
- Q2: Frozen `contracts.ts` has no release-status enum. The 7 values come from `010-hosted-publishing.sql` L105.
- Q3: The 4 operator truth states are taken from r8 L972 as T1-T4. Confirm this reading.
