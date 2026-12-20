// P1-4 three-part VS-COPY-05 error copy (slice-11b).
// Strings and precedence follow impl/slice-11-copy/copy.md §2.1 / §5.1
// (SHA-256 EC6A43BF93BF058F18D4CE3EFAEABA727EF6A2B432898182562A654794E1BDAF).
// Raw err.message is never interpolated.
import { CloudApiError } from "./domain/cloudClient";
import type { hostingErrors } from "./domain/hostedPublishing";

export type InlineSuggestionField = "description" | "seoTitle";

interface CloudErrorFields {
  statusCode: unknown;
  code: unknown;
  retryable: unknown;
}

function asCloudApiError(err: unknown): CloudErrorFields | null {
  if (err instanceof CloudApiError) {
    return { statusCode: err.statusCode, code: err.code, retryable: err.retryable };
  }
  if (err instanceof Error) {
    const e = err as Error & Partial<CloudErrorFields>;
    if (
      e.name === "CloudApiError" ||
      (typeof e.statusCode === "number" && typeof e.code === "string")
    ) {
      return { statusCode: e.statusCode, code: e.code, retryable: e.retryable };
    }
  }
  return null;
}

function isNonTimeout4xx(statusCode: unknown): boolean {
  return (
    typeof statusCode === "number" &&
    statusCode >= 400 &&
    statusCode < 500 &&
    statusCode !== 408 &&
    statusCode !== 499
  );
}

function renderInlineSuggestionCopy(
  field: InlineSuggestionField,
  outcomeWord: string,
  part2: string,
  part3: string,
): string {
  const fieldLabel = field === "description" ? "详情描述建议" : "SEO 标题建议";
  return `${fieldLabel}${outcomeWord}，${part2}。${part3}。`;
}

export function formatInlineSuggestionError(
  err: unknown,
  field: InlineSuggestionField,
): string {
  const cloud = asCloudApiError(err);
  if (cloud) {
    const { code, statusCode, retryable } = cloud;
    if (code === "NETWORK_UNREACHABLE" || statusCode === 0) {
      return renderInlineSuggestionCopy(
        field,
        "结果未确认",
        "与云端服务连接中断，已填表单内容未变",
        "请前往云端页候选建议审核队列核对，或手动编辑",
      );
    }
    if (
      code === "UNAUTHENTICATED" ||
      code === "SESSION_EXPIRED" ||
      code === "UNAUTHORIZED"
    ) {
      return renderInlineSuggestionCopy(
        field,
        "未生成",
        "云端租户会话已过期或失效，已填表单内容未变",
        "请前往云端页重新连接租户会话，或直接编辑表单",
      );
    }
    if (code === "PERMISSION_DENIED" || code === "TENANT_ACCESS_DENIED") {
      return renderInlineSuggestionCopy(
        field,
        "未生成",
        "当前账号无此租户的生成权限，已填表单内容未变",
        "请在云端页切换有权限的成员账号，或手动编辑",
      );
    }
    if (code === "AI_CIRCUIT_OPEN") {
      return renderInlineSuggestionCopy(
        field,
        "未生成",
        "租户成本熔断已开启并暂停生成，已填表单内容未变",
        "请租户管理员在云端页关闭熔断，或手动编辑",
      );
    }
    if (code === "BUDGET_EXCEEDED") {
      return renderInlineSuggestionCopy(
        field,
        "未生成",
        "租户今日模型预算已达上限，已填表单内容未变",
        "请联系管理员核对预算，明日再试或手动编辑",
      );
    }
    if (code === "PROVIDER_NOT_CONFIGURED") {
      return renderInlineSuggestionCopy(
        field,
        "未生成",
        "当前服务端未配置可用模型通道，已填表单内容未变",
        "请联系管理员配置模型通道，或手动编辑",
      );
    }
    if (code === "TARGET_NOT_FOUND") {
      return renderInlineSuggestionCopy(
        field,
        "未生成",
        "该商品未同步至云端或已归档，已填表单内容未变",
        "请先确保未归档并在云端页同步，或手动编辑",
      );
    }
    if (
      code === "VALIDATION_FAILED" ||
      code === "INVALID_JSON" ||
      code === "PAYLOAD_TOO_LARGE" ||
      (code === "PROVIDER_BODY_TOO_LARGE" && statusCode === 413)
    ) {
      return renderInlineSuggestionCopy(
        field,
        "未生成",
        "服务端未能处理生成所需数据，已填表单内容未变",
        "请手动编辑该字段，或联系管理员排查请求异常",
      );
    }
    if (
      (code === "RATE_LIMITED" || code === "PROVIDER_RATE_LIMITED") &&
      retryable !== false
    ) {
      return renderInlineSuggestionCopy(
        field,
        "未生成",
        "当前生成请求过于频繁，已填表单内容未变",
        "请稍候重试，或手动编辑该字段",
      );
    }
    if (
      code === "PROVIDER_HTTP_ERROR" ||
      code === "OUTPUT_SCHEMA_INVALID" ||
      code === "PROVIDER_TIMEOUT" ||
      code === "PROVIDER_BODY_TOO_LARGE"
    ) {
      if (retryable === true) {
        return renderInlineSuggestionCopy(
          field,
          "未生成",
          "模型服务响应异常或超时，已填表单内容未变",
          "请稍后重试，或手动编辑该字段",
        );
      }
      return renderInlineSuggestionCopy(
        field,
        "未生成",
        "模型服务响应异常，已填表单内容未变",
        "请联系管理员检查模型服务，或手动编辑该字段",
      );
    }
    if (isNonTimeout4xx(statusCode)) {
      return renderInlineSuggestionCopy(
        field,
        "未生成",
        "服务端拒绝本次生成请求，已填表单内容未变",
        "请核对云端会话状态，或手动编辑该字段",
      );
    }
    return renderInlineSuggestionCopy(
      field,
      "结果未确认",
      "云端服务响应异常，已填表单内容未变",
      "请前往云端页候选建议审核队列核对，或手动编辑",
    );
  }
  return renderInlineSuggestionCopy(
    field,
    "结果未确认",
    "响应结果读取异常，已填表单内容未变",
    "请前往云端页候选建议审核队列核对，或手动编辑",
  );
}

export function formatDemoConnectError(err: unknown): string {
  if (
    err instanceof Error &&
    (err.name === "WorkspaceRejectedError" ||
      (err as { code?: unknown }).code === "WORKSPACE_REJECTED")
  ) {
    return "连接演示租户未完成，服务端工作区未通过校验，仍为本地模式且本地数据未变。请登录其他账号，或继续本地模式。";
  }
  const cloud = asCloudApiError(err);
  if (cloud) {
    const { code, statusCode, retryable } = cloud;
    if (code === "NETWORK_UNREACHABLE" || statusCode === 0) {
      return "连接演示租户未完成，无法连接云端服务，当前仍为本地模式且本地数据未变。请检查服务连接后重试，或继续本地模式。";
    }
    if (code === "DEMO_SESSION_DISABLED") {
      return "连接演示租户未完成，生产环境已禁用演示会话，仍为本地模式且本地数据未变。请登录或注册账号，或继续本地模式。";
    }
    if (code === "RATE_LIMITED" && retryable !== false) {
      return "连接演示租户未完成，连接请求过于频繁，当前仍为本地模式且本地数据未变。请稍候重新连接，或继续使用本地模式。";
    }
    if (
      code === "UNAUTHENTICATED" ||
      code === "SESSION_EXPIRED" ||
      code === "UNAUTHORIZED"
    ) {
      return "连接演示租户未完成，会话失效未能读取工作区，当前仍为本地模式且本地数据未变。请重新点击连接，或登录商家账号。";
    }
    if (code === "TENANT_ACCESS_DENIED" || code === "PERMISSION_DENIED") {
      return "连接演示租户未完成，无权读取工作区，当前仍为本地模式且本地数据未变。请登录有权限的商家账号，或继续本地模式。";
    }
    if (code === "VALIDATION_FAILED") {
      return "连接演示租户未完成，服务端工作区未通过校验，仍为本地模式且本地数据未变。请登录其他账号，或继续本地模式。";
    }
    if (isNonTimeout4xx(statusCode)) {
      return "连接演示租户未完成，服务端拒绝本次连接请求，仍为本地模式且本地数据未变。请登录商家账号，或继续使用本地模式。";
    }
    return "连接演示租户未完成，云端服务响应异常，当前仍为本地模式且本地数据未变。请稍后重试，或继续在本地模式编辑。";
  }
  return "演示租户连接状态未确认，本地商品数据未被替换。请查看当前租户，再决定是否重新连接。";
}

// M2-S7 (a1-converged.md L153): three-part site error copy, verbatim from
// m2-ui-copy-spec.md §4 / §4.1 @ 2ec53e58. Raw err.message, stack traces and
// site IDs are never interpolated; SITE_NOT_FOUND is identical for missing,
// cross-tenant and hidden sites (uniform non-disclosure).
export const SITE_ERROR_CODES = [
  "SLUG_DUPLICATE",
  "SITE_NOT_FOUND",
  "PERMISSION_DENIED",
  "VERSION_CONFLICT",
  "IDEMPOTENCY_KEY_CONFLICT",
  "STORAGE_BUDGET_EXCEEDED",
  "SITE_LIMIT_EXCEEDED",
  "VALIDATION_FAILED",
  "REVOKE_CONFLICT",
  "SITE_ALREADY_LISTED",
  "SITE_NOT_ELIGIBLE_FOR_LISTING",
] as const;
export type SiteErrorCode = (typeof SITE_ERROR_CODES)[number];

/** [what happened + preservation, user-safe why, next action] */
export type SiteErrorParts = readonly [string, string, string];

export const SITE_ERROR_PARTS: Readonly<Record<SiteErrorCode, SiteErrorParts>> = {
  SLUG_DUPLICATE: [
    "站点信息未保存",
    "当前租户下已有相同站点标识（slug），已填表单内容已保留",
    "请更换为唯一的英文短横线标识后重新提交",
  ],
  SITE_NOT_FOUND: [
    "无法访问所选站点",
    "当前账号无法查看或操作该站点，原工作区内容未变",
    "请返回站点目录选择可访问站点，或联系租户管理员确认授权",
  ],
  PERMISSION_DENIED: [
    "本次站点操作未执行",
    "当前账号缺少该站点的对应操作权限，本地内容未变",
    "请切换至有权限的站点或账号，或联系租户管理员调整单站成员权限",
  ],
  VERSION_CONFLICT: [
    "站点修改未提交",
    "云端站点版本已更新，当前未保存的本地编辑已完整保留在页面中",
    "请先重新加载最新版本核对差异，再重新应用并保存",
  ],
  IDEMPOTENCY_KEY_CONFLICT: [
    "本次提交已被安全拦截",
    "相同提交标识与已有请求内容不一致，未重复创建或改动站点",
    "请刷新站点目录核对是否已生成目标站点，再发起新请求",
  ],
  STORAGE_BUDGET_EXCEEDED: [
    "本地保存未完成且页面编辑与历史快照已保留",
    "当前工作区数据超出本地存储空间预算",
    "请先导出工作区备份，或精简未保存草稿后再试",
  ],
  SITE_LIMIT_EXCEEDED: [
    "站点创建、恢复或导入未完成且现有数据已保留",
    "本次操作将使租户的非归档站点超过 50 个",
    "请先归档闲置站点释放名额，或复用现有站点后再试",
  ],
  VALIDATION_FAILED: [
    "本次提交未保存且原有配置与草稿已保留",
    "输入字段、选品标记、数据源格式、确认项或角色参数不符合规范",
    "请按页面提示核对修正后重新提交",
  ],
  REVOKE_CONFLICT: [
    "AI 建议撤销未执行且站点当前内容已保留",
    "该建议已被处理或站点版本已更新",
    "请刷新站点详情核对最新建议状态与版本后再试",
  ],
  SITE_ALREADY_LISTED: [
    "重新收录操作未重复执行且站点数据未变",
    "该站点当前已处于已收录状态",
    "请刷新站点目录查看最新收录状态，无需重复确认",
  ],
  SITE_NOT_ELIGIBLE_FOR_LISTING: [
    "站点暂未转为已收录且当前草稿与历史已保留",
    "该站点未处于待确认状态或仍有未解除的收录阻塞项",
    "请先按页面展示的实时原因逐项处理后再确认重新收录",
  ],
};

export function renderSiteErrorCopy(code: SiteErrorCode): string {
  const [what, why, next] = SITE_ERROR_PARTS[code];
  return `${what}，${why}。${next}。`;
}

/** §4 row 3 policy note: manager-only operations (tenant:manage). */
export const SITE_MANAGER_PERMISSION_DENIED_COPY =
  "本次操作未执行，本地内容未变。当前账号没有租户管理权限。请联系租户所有者或管理员处理。";
/** §4: merchant listing source version conflict (409). */
export const LISTING_SOURCE_VERSION_CONFLICT_COPY =
  "数据源未替换，原有快照已保留。提交的版本与当前内容冲突、版本过旧或跳过了下一版本。请重新加载数据源，核对内容后按下一版本提交。";
/** Copy gap (not in the S1 spec): the selected listing-source file could not be read. */
export const LISTING_SOURCE_READ_FAILED_COPY =
  "数据源未替换，原有快照已保留。所选文件无法读取。请确认文件仍可访问后重新选择。";
/** §4.1 network unreachable / statusCode 0. */
export const SITE_NETWORK_ERROR_COPY =
  "站点操作结果未确认，与云端服务连接中断，未保存的本地编辑已保留在当前页面。请检查网络连接后刷新站点状态，再决定是否重试。";
/** §4.1 unexpected fallback. */
export const SITE_FALLBACK_ERROR_COPY =
  "站点操作未完成，云端服务响应异常，当前未保存的本地编辑已保留。请稍后重试，或复制诊断信息联系管理员排查。";

export function isSiteErrorCode(code: unknown): code is SiteErrorCode {
  return typeof code === "string" && (SITE_ERROR_CODES as readonly string[]).includes(code);
}

export type SiteErrorContext = {
  /** The action needs tenant:manage (create, archive/restore, grants, source). */
  managerOnly?: boolean;
  /** The action targets the merchant listing source (GET/PUT /sites/listing-source). */
  listingSource?: boolean;
};

/**
 * Maps a CloudApiError, a local command result ({ code }) or a bare code to
 * site copy. Only the code and status are read; the message never is.
 */
export function formatSiteError(err: unknown, context: SiteErrorContext = {}): string {
  let code: unknown;
  let statusCode: unknown;
  const cloud = asCloudApiError(err);
  if (cloud) {
    code = cloud.code;
    statusCode = cloud.statusCode;
  } else if (typeof err === "string") {
    code = err;
  } else if (err !== null && typeof err === "object") {
    code = (err as { code?: unknown }).code;
  }
  if (code === "NETWORK_UNREACHABLE" || statusCode === 0) return SITE_NETWORK_ERROR_COPY;
  if (context.listingSource && code === "VERSION_CONFLICT") {
    return LISTING_SOURCE_VERSION_CONFLICT_COPY;
  }
  if (context.listingSource && code === "READ_FAILED") return LISTING_SOURCE_READ_FAILED_COPY;
  if (context.managerOnly && code === "PERMISSION_DENIED") {
    return SITE_MANAGER_PERMISSION_DENIED_COPY;
  }
  if (isSiteErrorCode(code)) return renderSiteErrorCopy(code);
  return SITE_FALLBACK_ERROR_COPY;
}

// m3-ui-copy-spec.md §10 — 发生了什么 / 原因 / 下一步
export const HOSTED_ERROR_PARTS: Readonly<Record<keyof typeof hostingErrors, SiteErrorParts>> = {
  SITE_NOT_FOUND: [
    "找不到该站点。",
    "站点可能已删除，或你没有访问权限。",
    "返回站点列表重新选择。",
  ],
  JOB_NOT_FOUND: [
    "找不到该发布任务。",
    "任务记录可能已过期。",
    "刷新托管发布面板查看最新状态。",
  ],
  DOMAIN_NOT_FOUND: [
    "找不到该域名。",
    "它可能已被移除，或属于其他站点。",
    "刷新域名列表后重试。",
  ],
  RELEASE_NOT_FOUND: [
    "找不到该发布版本。",
    "该版本不属于此站点，或已不可用。",
    "在发布历史中重新选择版本。",
  ],
  ASSET_NOT_FOUND: [
    "找不到该图片素材。",
    "素材可能已删除或被强制撤回。",
    "重新上传图片，或在工作区从商品中移除它。",
  ],
  PERMISSION_DENIED: [
    "你没有执行此操作的权限。",
    "你在此站点的角色不含该托管发布权限。",
    "请站点管理员为你分配相应角色。",
  ],
  SEPARATION_OF_DUTIES_REQUIRED: [
    "此操作需要由其他成员完成。",
    "站点有 2 位及以上审核成员时，创建人和提交人不能审核；站点有其他可发布成员或多位审核成员时，批准人不能发布。只有 1 位审核成员且没有其他可发布成员时，可由本人审核并发布（记入审计）。",
    "审核请由其他有审核权限的成员完成；发布请由其他有发布权限的成员完成。",
  ],
  IDEMPOTENCY_KEY_REQUIRED: [
    "请求未能处理。",
    "页面版本可能过旧，缺少防重复提交标识。",
    "刷新页面后重试；仍失败请联系管理员。",
  ],
  IDEMPOTENCY_KEY_CONFLICT: [
    "此操作与之前的一次提交冲突。",
    "同一操作已用不同内容提交过。",
    "刷新查看上次结果，再决定是否重新操作。",
  ],
  VERSION_CONFLICT: [
    "内容已被他人更新。",
    "打开页面后，发布或域名设置已变化。",
    "刷新核对最新内容后重新操作。",
  ],
  APPROVAL_STALE_DOMAIN: [
    "审核已失效。",
    "批准后，此版本所用域名的验证已续期（域名不变），或此环境已更换为新域名。",
    "验证续期：版本内容未变且仍可提交时，重新提交同一版本审核。已更换域名：在工作区用新域名创建新版本，暂存到预览环境并通过预览验证后再提交审核。",
  ],
  APPROVAL_STALE_POLICY: [
    "审核已失效：发布规则已变更。",
    "批准后，发布规则（如强制撤回或媒体限制）已更新。",
    "重新提交审核。",
  ],
  DOMAIN_PROOF_EXPIRED: [
    "域名所有权验证已过期。",
    "验证超过有效期，需要再次确认所有权。",
    "在域名设置中重新验证，按提示更新 TXT 记录。",
  ],
  DOMAIN_PROOF_SUSPENDED: [
    "域名验证已暂停。",
    "所有权证明不再有效，例如 TXT 记录被删除。",
    "恢复 TXT 记录后重新验证。",
  ],
  DOMAIN_NOT_READY: [
    "域名尚未就绪。",
    "所有权验证或 HTTPS 证书尚未完成。",
    "等待状态变为\"已就绪\"后再操作。",
  ],
  DOMAIN_DNS_MISMATCH: [
    "域名的 DNS 设置不正确。",
    "DNS 记录未按要求设置，或 TXT 值不一致。",
    "对照域名设置中的说明修改记录，再选\"检查记录\"。",
  ],
  DOMAIN_ENVIRONMENT_MISMATCH: [
    "域名与环境不匹配。",
    "预览域名不能用于正式环境，反之亦然。",
    "为该环境选择对应的域名。",
  ],
  DOMAIN_RETIRE_FORBIDDEN_PRIMARY_OR_ACTIVE: [
    "无法停用此域名。",
    "它是当前主域名，或正在为线上版本提供访问。",
    "如需改用其他域名，请更换域名：有线上版本时先下线此环境，再将新域名设为主域名，此域名会随之自动停用，无需再次停用。",
  ],
  DOMAIN_ALREADY_RETIRED: [
    "此域名已停用。",
    "之前已停用，例如更换域名时已自动停用，无需重复操作。",
    "刷新域名列表；如需使用请重新添加。",
  ],
  HOSTNAME_IN_USE: [
    "该域名已被使用。",
    "它已在使用中：可能已添加到此环境，也可能绑定在其他站点或环境。",
    "先查看此环境的域名列表。如已作为候选域名在列表中：已有候选域名无需重复添加。按需完成验证。若要更换主域名且此环境仍有线上版本（包括运行异常），请先按\"更换域名\"流程下线此环境，再选择\"设为主域名\"。没有线上版本时，候选域名就绪后可直接设为主域名。如已是主域名但未就绪或验证已过期，在该域名上重新验证，无需下线。如不在列表中，换一个域名，或先在原处释放它：主域名需通过更换域名释放，未使用的候选域名可直接停用。",
  ],
  DOMAIN_SLOT_OCCUPIED: [
    "该环境已有待处理的域名。",
    "每个环境同一时间只能有一个候选域名。",
    "如果现有候选域名就是你要用的域名：已有候选域名无需重复添加。按需完成验证。若要更换主域名且此环境仍有线上版本（包括运行异常），请先按\"更换域名\"流程下线此环境，再选择\"设为主域名\"。没有线上版本时，候选域名就绪后可直接设为主域名。如需改用其他域名，先停用现有候选域名，再添加新域名。",
  ],
  LIVE_RELEASE_HOST_MISMATCH: [
    "线上版本与域名不一致。",
    "此环境仍有线上版本（包括运行异常状态），不能直接将其他域名设为主域名。",
    "先下线此环境，再选择\"设为主域名\"。",
  ],
  SITE_HOSTING_ACTIVE: [
    "站点仍在托管发布中。",
    "环境仍有线上版本，或有发布任务正在排队或进行中，此操作需要先下线。",
    "先下线对应环境，再执行此操作。",
  ],
  ROLLBACK_WITHDRAWAL_DISCLOSURE_STALE: [
    "回滚说明已过期。",
    "查看后，线上版本、已撤回商品列表或反向差异发生了变化，之前的确认已失效。",
    "重新加载回滚影响，查看最新的已撤回商品和差异后再次确认。",
  ],
  INVALID_STATE: [
    "当前状态下无法执行此操作。",
    "版本或环境状态已改变，例如已在发布中。",
    "刷新后查看当前状态。",
  ],
  PAYLOAD_TOO_LARGE: [
    "上传内容过大。",
    "超出限制：每张图片 5 MiB，每个商品 5 张，每个版本 100 MiB，每个租户 1 GiB。",
    "压缩或减少图片后重试。",
  ],
  PLATFORM_MANAGED_DOMAIN_UNSUPPORTED_FOR_STUDIO_HOSTING: [
    "不支持第三方平台域名。",
    "*.myshopify.com 等地址属于平台，Studio 不能在其上发布。",
    "改用你自己拥有的自定义域名。",
  ],
  PREVIEW_DOMAIN_NOT_READY: [
    "预览域名尚未就绪。",
    "预览环境还没有已就绪、已设为主域名且验证有效的域名，无法创建版本或暂存预览。",
    "先在\"预览环境\"中确认主域名：还没有预览域名时，添加并验证一个，再选择\"设为主域名\"。已有预览候选域名时：已有候选域名无需重复添加。按需完成验证。若要更换主域名且此环境仍有线上版本（包括运行异常），请先按\"更换域名\"流程下线此环境，再选择\"设为主域名\"。没有线上版本时，候选域名就绪后可直接设为主域名。主域名未就绪或验证已过期时，在该域名上重新验证，无需添加新域名，也无需下线。预览主域名就绪后，再创建版本。",
  ],
  PRODUCTION_DOMAIN_NOT_READY: [
    "此版本仅供预览。",
    "此版本创建时正式环境还没有已就绪并设为主域名的域名，因此只能用于预览，不能提交审核或发布。",
    "先检查正式主域名。继续使用当前主域名时，验证有效且已就绪即可跳过设置，否则在原域名上重新验证，无需下线。首次设置或更换域名时，已有候选域名无需重复添加，没有时再添加。按需完成验证。候选域名就绪后，若正式环境仍有线上版本（包括运行异常），先按\"更换域名\"流程下线正式环境，再选择\"设为主域名\"。没有线上版本时可直接设为主域名。然后在工作区创建新版本，暂存到预览环境并通过预览验证后再提交审核。原版本仍仅供预览，不能提交。",
  ],
  RELEASE_CHECK_FAILED: [
    "发布前检查未通过。",
    "版本中有阻止发布的问题。",
    "查看\"阻止发布的问题\"列表，逐项修复。",
  ],
  RELEASE_MEDIA_MISSING: [
    "版本缺少图片。",
    "商品引用的部分图片尚未上传到托管存储，例如未获上传同意。",
    "在上传对话框中同意上传；如不需要这些图片，请在工作区从商品中移除它们后再创建版本。",
  ],
  ROLLBACK_CONTAINS_REVOKED_CONTENT: [
    "无法回滚到该版本。",
    "目标版本包含被强制撤回的内容。",
    "选择其他版本回滚。",
  ],
  RELEASE_CONTAINS_REVOKED_CONTENT: [
    "版本包含被强制撤回的内容。",
    "部分商品或素材在创建版本后被强制撤回。",
    "已创建的版本不能修改。请在工作区移除这些内容，创建新版本后重新提交审核。",
  ],
  VALIDATION_FAILED: [
    "填写的信息有误。",
    "有字段格式不正确，例如域名只能含字母、数字、点和连字符。",
    "按字段下方提示修改后重试。",
  ],
  RATE_LIMITED: [
    "操作过于频繁。",
    "短时间内请求次数过多。",
    "稍等片刻后再试。",
  ],
  ADAPTER_UNAVAILABLE: [
    "托管服务暂时不可用。",
    "暂时无法连接托管服务，本次操作未执行。",
    "稍后重试；持续出现请联系管理员。",
  ],
};

export const HOSTED_FALLBACK_ERROR_COPY =
  "托管发布操作结果未确认。未能获取有效的响应。请刷新托管发布面板核对最新状态，再决定是否重试。";

export function formatHostedError(err: unknown): string {
  const code = err && typeof err === "object" && "code" in err ? err.code : err;
  if (typeof code !== "string" || !Object.prototype.hasOwnProperty.call(HOSTED_ERROR_PARTS, code)) {
    return HOSTED_FALLBACK_ERROR_COPY;
  }
  return HOSTED_ERROR_PARTS[code as keyof typeof hostingErrors].join("");
}
