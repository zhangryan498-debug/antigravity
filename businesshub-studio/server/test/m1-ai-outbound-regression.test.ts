import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { SqliteRepository } from "../src/db/repository.js";
import { runValidatedSuggestionGeneration, type ProviderEnvConfig } from "../src/modules/ai/providers.js";

// Same executable assertions on 5aec980, the rejected revision and the fix.
// All provider traffic is synthetic; only the HTTP harness listens (port 0).
const maxBytes = 6 * 1024 * 1024;
const providers = ["openai", "anthropic", "gemini"] as const;
const config: ProviderEnvConfig = {
  openaiApiKey: "synthetic-openai-key", anthropicApiKey: "synthetic-anthropic-key", geminiApiKey: "synthetic-gemini-key",
  openaiBaseUrl: "http://trusted-model.internal:9443/openai", anthropicBaseUrl: "http://trusted-model.internal:9443/anthropic",
  geminiBaseUrl: "http://trusted-model.internal:9443/gemini", requestTimeoutMs: 25_000, allowMockFallback: true,
};
let sequence = 0;
const target = { kind: "site" as const, field: "headline" as const };
function reply(provider: string) {
  const text = JSON.stringify({ content: "Synthetic copy", rationale: "Synthetic facts" });
  return JSON.stringify(provider === "openai" ? { model: "gpt-4o-mini", choices: [{ message: { content: text } }], usage: { prompt_tokens: 1, completion_tokens: 1 } } :
    provider === "anthropic" ? { model: "claude-3-5-haiku-latest", content: [{ type: "text", text }], usage: { input_tokens: 1, output_tokens: 1 } } :
      { modelVersion: "gemini-2.5-flash", candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 } });
}
function generate(provider: typeof providers[number], fetchImpl: typeof fetch, options: { tone?: string; tenantId?: string; timeoutMs?: number } = {}) {
  return runValidatedSuggestionGeneration(provider, target, createDefaultStudioSeed(), { ...config, requestTimeoutMs: options.timeoutMs ?? config.requestTimeoutMs },
    { tenantId: options.tenantId ?? `unit-${sequence++}`, fetchImpl, tone: options.tone });
}
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("U-04 AI outbound before/after regressions", () => {
  it.each(providers)("%s keeps trusted operator destinations and successful validated outputs", async provider => {
    const transport = vi.fn<typeof fetch>(async () => new Response(reply(provider)));
    const result = await generate(provider, transport);
    expect(result).toMatchObject({ provider, output: { content: "Synthetic copy" } });
    expect(String(transport.mock.calls[0][0])).toMatch(/^http:\/\/trusted-model\.internal:9443\//);
  });

  it.each(providers)("%s permits exactly 6 MiB request bytes and rejects the next UTF-8 byte before transport", async provider => {
    const transport = vi.fn<typeof fetch>(async () => new Response(reply(provider)));
    await generate(provider, transport, { tone: "x" });
    const overhead = Buffer.byteLength(String(transport.mock.calls[0][1]?.body)) - 1;
    transport.mockClear();
    const tone = "x".repeat(maxBytes - overhead - 3) + "界";
    await expect(generate(provider, transport, { tone })).resolves.toMatchObject({ provider });
    expect(Buffer.byteLength(String(transport.mock.calls[0][1]?.body))).toBe(maxBytes);
    transport.mockClear();
    await expect(generate(provider, transport, { tone: tone + "x" })).rejects.toMatchObject({ errorCode: "PROVIDER_BODY_TOO_LARGE", statusCode: 413 });
    expect(transport).not.toHaveBeenCalled();
  });

  it.each(providers)("%s permits exactly 6 MiB response bytes but cancels an overflowing stream", async provider => {
    const json = reply(provider);
    const atLimit = Buffer.from(json + " ".repeat(maxBytes - Buffer.byteLength(json)));
    await expect(generate(provider, async () => new Response(atLimit))).resolves.toMatchObject({ provider });
    let timer: ReturnType<typeof setTimeout>;
    const cancel = vi.fn(() => clearTimeout(timer));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(atLimit); controller.enqueue(Buffer.from("x")); timer = setTimeout(() => controller.close(), 5); }, cancel,
    });
    await expect(generate(provider, async () => new Response(stream))).rejects.toMatchObject({ errorCode: "PROVIDER_BODY_TOO_LARGE", statusCode: 502 });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it.each(providers)("%s rejects an advertised oversized response without reading it", async provider => {
    let timer: ReturnType<typeof setTimeout>;
    const cancel = vi.fn(() => clearTimeout(timer));
    const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(Buffer.from(reply(provider))); timer = setTimeout(() => controller.close(), 5); }, cancel });
    await expect(generate(provider, async () => new Response(stream, { headers: { "Content-Length": String(maxBytes + 1) } })))
      .rejects.toMatchObject({ errorCode: "PROVIDER_BODY_TOO_LARGE", statusCode: 502 });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it.each(providers)("%s keeps the deadline through a stalled response body and cancels it", async provider => {
    vi.useFakeTimers();
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; }, cancel });
    let error: unknown;
    const pending = generate(provider, async () => new Response(stream), { timeoutMs: 40 }).catch(value => { error = value; });
    try {
      await vi.advanceTimersByTimeAsync(39);
      expect(error).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(error).toMatchObject({ errorCode: "PROVIDER_TIMEOUT", statusCode: 504 });
      expect(cancel).toHaveBeenCalledOnce();
    } finally {
      // Release even an unpatched adapter so fail-before never leaves a hanging task.
      if (!cancel.mock.calls.length) { controller.enqueue(Buffer.from(reply(provider))); controller.close(); }
      await pending;
    }
  });

  it.each(providers)("%s bounds stalled headers even when a synthetic transport ignores abort", async provider => {
    vi.useFakeTimers();
    let release!: (response: Response) => void;
    let error: unknown;
    const transport = vi.fn<typeof fetch>(() => new Promise(resolve => { release = resolve; }));
    const pending = generate(provider, transport, { timeoutMs: 40 }).catch(value => { error = value; });
    try {
      await vi.advanceTimersByTimeAsync(40);
      expect(error).toMatchObject({ errorCode: "PROVIDER_TIMEOUT", statusCode: 504 });
      expect(transport.mock.calls[0][1]?.signal?.aborted).toBe(true);
    } finally { release(new Response(reply(provider))); await pending; }
  });

  it("shares a fixed-window allowance across providers, resets at 60s, and separates tenants", async () => {
    vi.useFakeTimers();
    const tenantId = `rate-${sequence++}`;
    let provider: typeof providers[number] = "openai";
    const transport = vi.fn<typeof fetch>(async () => new Response(reply(provider)));
    for (let i = 0; i < 60; i++) { provider = providers[i % 3]; await generate(provider, transport, { tenantId }); }
    await expect(generate(provider, transport, { tenantId })).rejects.toMatchObject({ errorCode: "PROVIDER_RATE_LIMITED", statusCode: 429 });
    expect(transport).toHaveBeenCalledTimes(60);
    await expect(generate(provider, transport, { tenantId: tenantId + "-other" })).resolves.toMatchObject({ provider });
    await vi.advanceTimersByTimeAsync(60_000);
    await expect(generate(provider, transport, { tenantId })).resolves.toMatchObject({ provider });
  });

  it("single/batch HTTP calls share the tenant budget; another SQLite tenant remains usable", async () => {
    const repo = new SqliteRepository(":memory:");
    const transport = vi.fn<typeof fetch>(async input => new Response(reply(String(input).includes("anthropic") ? "anthropic" : String(input).includes("gemini") ? "gemini" : "openai")));
    const server = createBusinessHubServer({ repo, appEnv: "development", providerConfig: { ...config, requestTimeoutMs: 25_000 }, fetchImpl: transport });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      async function register(suffix: string) {
        const response = await fetch(`${base}/api/v1/auth/register`, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: `u04-${suffix}@example.test`, password: "SyntheticPassword123!", displayName: "Synthetic", tenantName: `Synthetic ${suffix}` }) });
        expect(response.status).toBe(201);
        return response.json();
      }
      const first = await register("first"), second = await register("second");
      const request = (session: typeof first, path: string, body: unknown) => fetch(`${base}/api/v1/tenants/${session.tenant.id}${path}`, {
        method: "POST", headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      for (let i = 0; i < 59; i++) {
        expect((await request(first, "/suggestions/generate", { provider: "openai", target })).status).toBe(201);
      }
      const before = await repo.listSuggestions(first.tenant.id, 1000);
      const batch = await request(first, "/suggestions/batch-generate", { provider: "anthropic", fields: ["description", "seoTitle"] });
      expect(batch.status).toBe(429);
      expect((await batch.json()).error.code).toBe("PROVIDER_RATE_LIMITED");
      expect(await repo.listSuggestions(first.tenant.id, 1000)).toHaveLength(before.length + 1);
      const denied = await request(first, "/suggestions/generate", { provider: "gemini", target });
      expect(denied.status).toBe(429);
      expect((await denied.json()).error.code).toBe("PROVIDER_RATE_LIMITED");
      expect(transport).toHaveBeenCalledTimes(60);
      expect((await request(second, "/suggestions/generate", { provider: "gemini", target })).status).toBe(201);
      expect((await request(second, "/suggestions/batch-generate", { provider: "anthropic", fields: ["description", "seoTitle"] })).status).toBe(201);
      expect(transport).toHaveBeenCalledTimes(63);
      // Offline mock keeps working even when this tenant's outbound allowance is exhausted.
      expect((await request(first, "/suggestions/generate", { provider: "mock", target })).status).toBe(201);
      expect(transport).toHaveBeenCalledTimes(63);
    } finally {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      await repo.close();
    }
  });
});
