// Retro F5 / W1-S1-F07: pins which server error codes `describeSubmitError`
// maps to localized Copy-1 / Copy-1A messages and to the F07 fallback rows.
import { describe, expect, it } from "vitest";
import { CloudApiError } from "./cloudClient";
import { D4, D4_ADDENDUM, SUBMIT_ERROR_COPY, describeSubmitError, fillModel } from "./modelSelectorWiring";

const apiError = (statusCode: number, code: string, message = code) =>
  new CloudApiError({ statusCode, code, message });

const facts = { modelLabel: "Model B", provider: "openai" };

describe("describeSubmitError — mapped server error codes", () => {
  it("maps 403 PERMISSION_DENIED to D4-07A", () => {
    const result = describeSubmitError(apiError(403, "PERMISSION_DENIED"), facts);
    expect(result).not.toBeNull();
    expect(result).toBe(D4["D4-07A"]);
  });

  it("maps 403 TENANT_ACCESS_DENIED to D4-07A", () => {
    const result = describeSubmitError(apiError(403, "TENANT_ACCESS_DENIED"), facts);
    expect(result).not.toBeNull();
    expect(result).toBe(D4["D4-07A"]);
  });

  it("maps 403 MEMBERSHIP_REQUIRED to D4-07A", () => {
    const result = describeSubmitError(apiError(403, "MEMBERSHIP_REQUIRED"), facts);
    expect(result).not.toBeNull();
    expect(result).toBe(D4["D4-07A"]);
  });

  it("maps LLM_MODEL_NOT_ALLOWED to D4-06A", () => {
    const result = describeSubmitError(apiError(409, "LLM_MODEL_NOT_ALLOWED"), facts);
    expect(result).not.toBeNull();
    expect(result).toBe(fillModel(D4["D4-06A"], "Model B"));
  });

  it("maps LLM_MODEL_UNAVAILABLE to D4-06B", () => {
    const result = describeSubmitError(apiError(409, "LLM_MODEL_UNAVAILABLE"), facts);
    expect(result).not.toBeNull();
    expect(result).toBe(fillModel(D4["D4-06B"], "Model B"));
  });

  it("maps LLM_ROUTE_UNSUPPORTED to D4-A-18", () => {
    const result = describeSubmitError(apiError(409, "LLM_ROUTE_UNSUPPORTED"), facts);
    expect(result).not.toBeNull();
    expect(result).toBe(D4_ADDENDUM["D4-A-18"]);
  });

  it("maps LLM_ROUTE_CHANGED to D4-A-19", () => {
    const result = describeSubmitError(apiError(409, "LLM_ROUTE_CHANGED"), facts);
    expect(result).not.toBeNull();
    expect(result).toBe(D4_ADDENDUM["D4-A-19"]);
  });

  it("maps LLM_CREDENTIAL_UNAVAILABLE to D4-A-20", () => {
    const result = describeSubmitError(apiError(503, "LLM_CREDENTIAL_UNAVAILABLE"), facts);
    expect(result).not.toBeNull();
    expect(result).toBe(D4_ADDENDUM["D4-A-20"]);
  });

  it("maps PROVIDER_HTTP_ERROR with upstream 401 to D4-11", () => {
    const result = describeSubmitError(
      apiError(502, "PROVIDER_HTTP_ERROR", "Provider returned HTTP 401"),
      facts,
    );
    expect(result).not.toBeNull();
    expect(result).toBe(fillModel(D4["D4-11"], "Model B", "OpenAI"));
  });

  it("maps PROVIDER_HTTP_ERROR with upstream 403 to D4-11", () => {
    const result = describeSubmitError(
      apiError(502, "PROVIDER_HTTP_ERROR", "Provider returned HTTP 403"),
      facts,
    );
    expect(result).not.toBeNull();
    expect(result).toBe(fillModel(D4["D4-11"], "Model B", "OpenAI"));
  });
});

describe("describeSubmitError — formerly unmapped server error codes (F07 fix)", () => {
  it("maps AI_CIRCUIT_OPEN to a localized message", () => {
    const result = describeSubmitError(apiError(429, "AI_CIRCUIT_OPEN"), facts);
    expect(result).toBe("当前租户已开启 AI 成本熔断开关，已暂停 AI 生成；请由管理员关闭熔断开关后重试。");
    expect(result).toBe(SUBMIT_ERROR_COPY.AI_CIRCUIT_OPEN);
  });

  it("maps BUDGET_EXCEEDED to a localized message", () => {
    const result = describeSubmitError(apiError(429, "BUDGET_EXCEEDED"), facts);
    expect(result).toBe("当前租户今日 AI 生成预算已达上限；请明日再试，或由管理员调整每日预算后重试。");
  });

  it("maps LLM_CREDENTIAL_KEY_INVALID to a localized message", () => {
    const result = describeSubmitError(apiError(503, "LLM_CREDENTIAL_KEY_INVALID"), facts);
    expect(result).toBe(
      "服务端 API 凭据加密配置无效，无法执行本次生成；请由管理员检查服务端加密配置后重试。",
    );
  });

  it("maps LLM_CREDENTIAL_KEY_UNAVAILABLE to a localized message", () => {
    const result = describeSubmitError(apiError(503, "LLM_CREDENTIAL_KEY_UNAVAILABLE"), facts);
    expect(result).toBe("服务端 API 凭据加密配置当前不可用，无法执行本次生成；请稍后重试，若持续失败请联系管理员。");
  });

  it("maps PROVIDER_NOT_CONFIGURED to a localized message", () => {
    const result = describeSubmitError(apiError(400, "PROVIDER_NOT_CONFIGURED"), facts);
    expect(result).toBe("当前 AI 服务商尚未完成可用配置，无法执行本次生成；请由管理员检查服务商、区域与 API 凭据配置后重试。");
  });

  it("maps PROVIDER_HTTP_ERROR with upstream 500 to a localized message", () => {
    const result = describeSubmitError(
      apiError(502, "PROVIDER_HTTP_ERROR", "Provider returned HTTP 500"),
      facts,
    );
    expect(result).toBe("服务商 OpenAI 暂时无法处理模型 Model B 的请求，请稍后重试。");
    expect(result).not.toContain("HTTP 500");
  });

  it("maps PROVIDER_IDENTITY_INVALID to a localized message", () => {
    const result = describeSubmitError(apiError(502, "PROVIDER_IDENTITY_INVALID"), facts);
    expect(result).toBe("服务商 OpenAI 返回的响应未通过校验，本次生成未完成；请稍后重试。");
  });

  it("maps PROVIDER_TIMEOUT to a localized message", () => {
    const result = describeSubmitError(apiError(504, "PROVIDER_TIMEOUT"), facts);
    expect(result).toBe("服务商 OpenAI 响应超时，本次生成未完成；请稍后重试。");
  });

  it("maps PROVIDER_BODY_TOO_LARGE to a localized message", () => {
    const result = describeSubmitError(apiError(413, "PROVIDER_BODY_TOO_LARGE"), facts);
    expect(result).toBe("本次生成请求或返回内容超出服务端大小上限；请精简输入内容后重试，若持续失败请联系管理员。");
  });

  it("maps PROVIDER_RATE_LIMITED to a localized message", () => {
    const result = describeSubmitError(apiError(429, "PROVIDER_RATE_LIMITED"), facts);
    expect(result).toBe("当前租户的 AI 生成请求已触发服务端频率限制；请稍后重试。");
  });
});
