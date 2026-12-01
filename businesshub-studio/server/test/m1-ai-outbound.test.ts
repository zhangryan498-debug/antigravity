import { afterEach, describe, expect, it, vi } from "vitest";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { AiRequestBudget, runValidatedSuggestionGeneration } from "../src/modules/ai/providers.js";

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("U-04 AI budget and error resource cleanup", () => {
  it("fails closed at bucket capacity without evicting live tenants; expires old buckets", () => {
    vi.useFakeTimers();
    const budget = new AiRequestBudget();
    for (let i = 0; i < 1024; i++) budget.consume(`tenant-${i}`);
    expect(() => budget.consume("new-tenant")).toThrow("budget is unavailable");
    for (let i = 1; i < 60; i++) budget.consume("tenant-0");
    expect(() => budget.consume("tenant-0")).toThrow("limit reached");
    vi.advanceTimersByTime(59_999);
    expect(() => budget.consume("new-tenant")).toThrow("budget is unavailable");
    vi.advanceTimersByTime(1);
    expect(() => budget.consume("new-tenant")).not.toThrow();
    expect(() => budget.consume("tenant-0")).not.toThrow();
  });

  it("rejects a missing tenant and counts failed attempts without resetting allowance", async () => {
    const requestBudget = new AiRequestBudget();
    expect(() => requestBudget.consume("")).toThrow("budget is unavailable");
    const transport = vi.fn<typeof fetch>(async () => { throw new Error("synthetic-key-must-not-leak"); });
    const run = () => runValidatedSuggestionGeneration("openai", { kind: "site", field: "headline" }, createDefaultStudioSeed(),
      { openaiApiKey: "synthetic-only" }, { tenantId: "failing-tenant", requestBudget, fetchImpl: transport });
    for (let i = 0; i < 60; i++) {
      await expect(run()).rejects.toMatchObject({ errorCode: "PROVIDER_HTTP_ERROR", statusCode: 502, message: "模型网络请求失败，请检查网络连接后重试" });
    }
    await expect(run()).rejects.toMatchObject({ errorCode: "PROVIDER_RATE_LIMITED", statusCode: 429 });
    expect(transport).toHaveBeenCalledTimes(60);
  });

  it.each(["openai", "anthropic", "gemini"] as const)("%s cancels upstream errors and keeps the existing safe HTTP error", async provider => {
    const cancel = vi.fn();
    const stream = new ReadableStream({ start(controller) { controller.enqueue(Buffer.from("synthetic-secret")); }, cancel });
    await expect(runValidatedSuggestionGeneration(provider, { kind: "site", field: "headline" }, createDefaultStudioSeed(),
      { openaiApiKey: "synthetic", anthropicApiKey: "synthetic", geminiApiKey: "synthetic" },
      { tenantId: "error-tenant", requestBudget: new AiRequestBudget(), fetchImpl: async () => new Response(stream, { status: 429 }) }))
      .rejects.toMatchObject({ errorCode: "PROVIDER_HTTP_ERROR", statusCode: 502, retryable: true });
    expect(cancel).toHaveBeenCalledOnce();
  });
});
