// P1-4 three-part VS-COPY-05 error copy (slice-11b).
// Strings and precedence follow impl/slice-11-copy/copy.md §2.1 / §5.1
// (SHA-256 EC6A43BF93BF058F18D4CE3EFAEABA727EF6A2B432898182562A654794E1BDAF).
// Raw err.message is never interpolated.
import { CloudApiError } from "./domain/cloudClient";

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
