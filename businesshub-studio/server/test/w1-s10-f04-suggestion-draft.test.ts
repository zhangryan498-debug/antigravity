import { Server, Socket } from "node:net";
import { Readable } from "node:stream";
import { afterEach, expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";
import { buildSafePrompts } from "../src/modules/ai/providers.js";
import { syntheticPricedModels } from "./synthetic-model-prices.js";

afterEach(() => vi.restoreAllMocks());

it("W1-S10-F04 uses validated unsaved product fields in the provider prompt with zero sockets", async () => {
  const listen = vi.spyOn(Server.prototype, "listen").mockImplementation(() => {
    throw new Error("Unexpected socket listener");
  });
  const connect = vi.spyOn(Socket.prototype, "connect").mockImplementation(() => {
    throw new Error("Unexpected socket connection");
  });
  const repo = new SqliteRepository(":memory:");
  try {
    const { tenant, user } = await repo.registerUserWithTenant({
      email: "draft@example.test",
      password: "SyntheticPassword123!",
      displayName: "Draft tester",
      tenantName: "Draft shop",
    });
    const token = await repo.createSession(user.id, tenant.id);
    const { state } = await repo.getWorkspace(tenant.id);
    const saved = state.products.find(product => product.id === "p-shirt")!;
    const target = { kind: "product", productId: saved.id, field: "seoTitle" } as const;
    const legacy = buildSafePrompts({ target, state, maxChars: 70 });
    const model = "draft-fixture";
    const [priced] = syntheticPricedModels("openai", [{ modelId: model, displayName: model }]);
    const transport = vi.fn<typeof fetch>(async () => Response.json({
      model,
      choices: [{ message: { content: JSON.stringify({ content: "Fixture title", rationale: "Fixture" }) } }],
      usage: { prompt_tokens: 12, completion_tokens: 4 },
    }));
    const server = createBusinessHubServer({
      repo,
      providerConfig: { openaiApiKey: "synthetic-only", openaiModel: model, modelRegion: "global",
        modelPrice: priced.price, allowMockFallback: false },
      fetchImpl: transport,
    });

    function generate(fields: object = {}) {
      const request = Object.assign(Readable.from([JSON.stringify({ provider: "openai", target, ...fields })]), {
        method: "POST",
        url: `/api/v1/tenants/${tenant.id}/suggestions/generate`,
        socket: {},
        headers: { authorization: `Bearer ${token}` },
      });
      return new Promise<{ status: number; body: unknown }>(resolve => {
        let status = 0;
        server.emit("request", request, {
          writeHead(code: number) { status = code; },
          end(body: string) { resolve({ status, body: JSON.parse(body) }); },
        });
      });
    }

    expect(await generate()).toMatchObject({ status: 201 });
    expect(JSON.parse(String(transport.mock.calls[0][1]?.body)).messages).toEqual([
      { role: "system", content: legacy.systemPrompt },
      { role: "user", content: legacy.userPrompt },
    ]);

    const draft = { name: "Draft linen jacket", category: "Outerwear" };
    expect(await generate({ draft })).toMatchObject({ status: 201 });
    const messages = JSON.parse(String(transport.mock.calls[1][1]?.body)).messages;
    expect(messages[1].content).toContain(`"name":"${draft.name}"`);
    expect(messages[1].content).toContain(`"category":"${draft.category}"`);
    expect(messages[1].content).not.toContain(saved.name);
    expect(messages[1].content).not.toContain(saved.category);
    expect((await repo.getWorkspace(tenant.id)).state).toEqual(state);

    for (const [invalid, path] of [
      [{ ...draft, name: "x".repeat(121) }, "draft.name"],
      [{ ...draft, category: 17 }, "draft.category"],
    ] as const) {
      expect(await generate({ draft: invalid })).toEqual({
        status: 422,
        body: { error: {
          code: "VALIDATION_FAILED",
          message: expect.any(String),
          issues: [{ path, message: expect.any(String) }],
        } },
      });
    }
    expect(transport).toHaveBeenCalledTimes(2);
    expect(listen).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  } finally {
    await repo.close();
  }
});
