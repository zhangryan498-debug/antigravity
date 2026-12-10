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
