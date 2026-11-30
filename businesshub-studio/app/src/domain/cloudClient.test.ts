import { describe, expect, it } from "vitest";
import {
  CloudApiError,
  fetchHealth,
  formatUsdFromMicros,
  generateSuggestion,
  pushWorkspace,
  type CloudSession,
} from "./cloudClient";
import { createSeed } from "./seed";

const fakeSession: CloudSession = {
  token: "tok_test_123",
  user: { id: "u1", email: "miko@atelier-noma.example", displayName: "Miko" },
  tenant: {
    id: "ten_demo",
    slug: "atelier-noma",
    name: "Atelier Noma",
    dailyBudgetUsdMicros: 5_000_000,
    aiCircuitOpen: false,
  },
  role: "owner",
  permissions: ["workspace:read", "workspace:write", "ai:generate", "ai:accept"],
  revision: 2,
};

describe("cloudClient Stage C dual-track & N3 contract", () => {
  it("parses /api/v1/health provider readiness without leaking keys", async () => {
    const fakeFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          ok: true,
          driver: "sqlite",
          promptVersion: "n3-v1.0",
          providers: {
            openai: { configured: true, defaultModel: "gpt-4o-mini" },
            anthropic: { configured: false, defaultModel: "claude-3-5-haiku-latest" },
            gemini: { configured: true, defaultModel: "gemini-2.5-flash" },
            mock: { configured: true, defaultModel: "editorial-local-v1" },
          },
        }),
        { status: 200, headers: { "X-Trace-Id": "trc_abc" } },
      );

    const health = await fetchHealth("http://127.0.0.1:4180", fakeFetch);
    expect(health.ok).toBe(true);
    expect(health.providers.openai.configured).toBe(true);
    expect(health.providers.anthropic.configured).toBe(false);
    expect(health.providers.gemini.configured).toBe(true);
  });

  it("surfaces 409 VERSION_CONFLICT with server currentRevision and attaches Idempotency-Key", async () => {
    let seenHeaders: Record<string, string> = {};
    const fakeFetch: typeof fetch = async (_input, init) => {
      seenHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({
          error: {
            code: "VERSION_CONFLICT",
            message: "版本冲突：服务端版本已推进到 4",
            currentRevision: 4,
          },
        }),
        { status: 409, headers: { "X-Trace-Id": "trc_conflict" } },
      );
    };

    await expect(
      pushWorkspace(fakeSession, createSeed(), 2, "sync", "", fakeFetch),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "VERSION_CONFLICT",
      currentRevision: 4,
      traceId: "trc_conflict",
    } satisfies Partial<CloudApiError>);
    expect(seenHeaders["Idempotency-Key"]).toBeTruthy();
    expect(seenHeaders.Authorization).toBe("Bearer tok_test_123");
  });

  it("sends structured target & provider to /suggestions/generate and formats USD micros", async () => {
    let postedBody: unknown = null;
    const fakeFetch: typeof fetch = async (_input, init) => {
      postedBody = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({
          suggestion: {
            id: "sug_1",
            tenantId: "ten_demo",
            target: { kind: "product", productId: "p-shirt", field: "description" },
            content: "透气亚麻衬衫",
            generatedBy: "gemini:gemini-2.5-flash",
            source: "llm_suggestion",
            promptVersion: "n3-v1.0",
            reviewStatus: "pending",
            cost: { inputTokens: 120, outputTokens: 30, estimatedUsdMicros: 450 },
            createdBy: "u1",
            createdAt: new Date().toISOString(),
          },
        }),
        { status: 201 },
      );
    };

    const res = await generateSuggestion(
      fakeSession,
      {
        provider: "gemini",
        target: { kind: "product", productId: "p-shirt", field: "description" },
        tone: "自然克制",
      },
      "",
      fakeFetch,
    );
    expect(res.suggestion.generatedBy).toBe("gemini:gemini-2.5-flash");
    expect(postedBody).toEqual({
      provider: "gemini",
      target: { kind: "product", productId: "p-shirt", field: "description" },
      tone: "自然克制",
    });
    expect(formatUsdFromMicros(125_000)).toBe("$0.1250");
  });
});
