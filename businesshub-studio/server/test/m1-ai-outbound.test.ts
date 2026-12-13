import { afterEach, describe, expect, it, vi } from "vitest";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { AiRequestBudget, runValidatedSuggestionGeneration } from "../src/modules/ai/providers.js";

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("U-04 AI budget and error resource cleanup", () => {
  it("admits calls beyond both former capacity limits", () => {
    const budget = new AiRequestBudget();
    for (let i = 0; i < 1025; i++) budget.consume("tenant-" + i);
    for (let i = 0; i < 61; i++) budget.consume("tenant-0");
  });

  it("continues failed attempts without a general local AI limit", async () => {
    const transport = vi.fn<typeof fetch>(async () => { throw new Error("synthetic-key-must-not-leak"); });
    const run = () => runValidatedSuggestionGeneration("openai", { kind: "site", field: "headline" }, createDefaultStudioSeed(),
      { openaiApiKey: "synthetic-only" }, { tenantId: "failing-tenant", fetchImpl: transport });
    for (let i = 0; i < 61; i++) {
      await expect(run()).rejects.toMatchObject({ errorCode: "PROVIDER_HTTP_ERROR", statusCode: 502, message: "模型网络请求失败，请检查网络连接后重试" });
    }
    expect(transport).toHaveBeenCalledTimes(61);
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
