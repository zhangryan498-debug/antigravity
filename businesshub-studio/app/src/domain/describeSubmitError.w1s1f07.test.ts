// Retro F5 / W1-S1-F07: pins which server error codes `describeSubmitError`
// maps to localized Copy-1 / Copy-1A messages and which remain unmapped today.
import { describe, expect, it } from "vitest";
import { CloudApiError } from "./cloudClient";
import { D4, D4_ADDENDUM, describeSubmitError, fillModel } from "./modelSelectorWiring";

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

describe("describeSubmitError — unmapped server error codes", () => {
  it.fails("maps AI_CIRCUIT_OPEN to a localized message", () => {
    const result = describeSubmitError(apiError(429, "AI_CIRCUIT_OPEN"), facts);
    expect(result).not.toBeNull();
  });

  it.fails("maps BUDGET_EXCEEDED to a localized message", () => {
    const result = describeSubmitError(apiError(429, "BUDGET_EXCEEDED"), facts);
    expect(result).not.toBeNull();
  });

  it.fails("maps LLM_CREDENTIAL_KEY_INVALID to a localized message", () => {
    const result = describeSubmitError(apiError(503, "LLM_CREDENTIAL_KEY_INVALID"), facts);
    expect(result).not.toBeNull();
  });

  it.fails("maps LLM_CREDENTIAL_KEY_UNAVAILABLE to a localized message", () => {
    const result = describeSubmitError(apiError(503, "LLM_CREDENTIAL_KEY_UNAVAILABLE"), facts);
    expect(result).not.toBeNull();
  });

  it.fails("maps PROVIDER_NOT_CONFIGURED to a localized message", () => {
    const result = describeSubmitError(apiError(400, "PROVIDER_NOT_CONFIGURED"), facts);
    expect(result).not.toBeNull();
  });

  it.fails("maps PROVIDER_HTTP_ERROR with upstream 500 to a localized message", () => {
    const result = describeSubmitError(
      apiError(502, "PROVIDER_HTTP_ERROR", "Provider returned HTTP 500"),
      facts,
    );
    expect(result).not.toBeNull();
  });

  it.fails("maps PROVIDER_IDENTITY_INVALID to a localized message", () => {
    const result = describeSubmitError(apiError(502, "PROVIDER_IDENTITY_INVALID"), facts);
    expect(result).not.toBeNull();
  });

  it.fails("maps PROVIDER_TIMEOUT to a localized message", () => {
    const result = describeSubmitError(apiError(504, "PROVIDER_TIMEOUT"), facts);
    expect(result).not.toBeNull();
  });

  it.fails("maps PROVIDER_BODY_TOO_LARGE to a localized message", () => {
    const result = describeSubmitError(apiError(413, "PROVIDER_BODY_TOO_LARGE"), facts);
    expect(result).not.toBeNull();
  });

  it.fails("maps PROVIDER_RATE_LIMITED to a localized message", () => {
    const result = describeSubmitError(apiError(429, "PROVIDER_RATE_LIMITED"), facts);
    expect(result).not.toBeNull();
  });
});
