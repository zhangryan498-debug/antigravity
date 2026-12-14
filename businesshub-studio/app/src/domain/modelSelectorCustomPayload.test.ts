import { describe, expect, it } from "vitest";
import { generateCustomSuggestion, type CloudSession } from "./cloudClient";
import type { StoredCustomConfig } from "./customEndpoint";
import { customSelection } from "./modelSelectorCustom";

const configRef = "a".repeat(32);
const config: StoredCustomConfig = Object.freeze({
  id: configRef, revision: 3, consentCategories: ["site"], configName: "Gateway",
  protocol: "openai-compatible", baseUrl: "https://provider.example/v1",
  defaultModelId: "default-model", presetModels: ["default-model"],
  supportsReasoningEffort: true, reasoningEffort: "medium", prices: [], credential: "configured",
});

describe("S11-F3a custom single-generation payload", () => {
  it("sends a freehand override once and leaves defaults to the server on the next request", () => {
    const first = customSelection(config, "site", { model: " Vendor/freehand ", reasoningEffort: "high" });
    expect(first.ok && first.body).toStrictEqual({
      configRef, revision: 3, model: "Vendor/freehand", reasoningEffort: "high",
    });
    // B7 pins even a default value if explicitly sent.
    const next = customSelection(config, "site", { model: "" });
    expect(next.ok && next.body).toStrictEqual({ configRef, revision: 3 });
    expect(next.ok && next.model).toBe("default-model");
  });

  it("omits unsupported effort even with a stale override on a keyless local config", () => {
    const result = customSelection({
      ...config, credential: "keyless", baseUrl: "http://127.0.0.1", supportsReasoningEffort: false,
    }, "site", { model: "local", reasoningEffort: "low" });
    expect(result.ok && result.body).toStrictEqual({ configRef, revision: 3, model: "local" });
  });

  it.each(["low", "medium", "high"] as const)("allows an effort-only override of %s", reasoningEffort => {
    const result = customSelection(config, "site", { model: "", reasoningEffort });
    expect(result.ok && result.body).toStrictEqual({ configRef, revision: 3, reasoningEffort });
  });

  it("produces no payload for incomplete, revoked, retired or unconsented selections", () => {
    const invalid: Partial<StoredCustomConfig>[] = [
      { revision: undefined }, { revision: 0 }, { revision: 1.5 }, { revision: Number.MAX_SAFE_INTEGER + 1 },
      { credential: "none" }, { inactive: true }, { defaultModelId: null },
      { id: config.baseUrl }, { consentCategories: ["products"] },
    ];
    for (const patch of invalid) {
      expect(customSelection({ ...config, ...patch }, "site", { model: "" })).not.toHaveProperty("body");
    }
    expect(customSelection(config, "site", { model: "old-pin" }, true)).not.toHaveProperty("body");
  });

  it.each(["   ", "Vendor/model", config.baseUrl])("rejects invalid Gemini override %s", model => {
    const result = customSelection({ ...config, protocol: "gemini-generate-content" }, "site", { model });
    expect(result.ok).toBe(false);
  });

  it("serializes only the allowed target and selection fields even with extra input properties", async () => {
    const session: CloudSession = {
      token: "", user: { id: "u", email: "", displayName: "User" },
      tenant: { id: "t", slug: "t", name: "T", dailyBudgetUsdMicros: 0, aiCircuitOpen: false },
      role: "editor", permissions: ["ai:generate"],
    };
    const input = {
      target: { kind: "site", field: "headline", ...config } as const,
      provider: "auto", model: "official", language: "en",
    };
    const selection = { ...config, configRef, revision: 3, model: "one-off", apiKey: "excluded" };
    const bodies: unknown[] = [];
    await generateCustomSuggestion(session, input, selection, new AbortController().signal, async (_, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return Response.json({ suggestion: {}, custom: {} });
    });
    expect(bodies).toStrictEqual([{
      target: { kind: "site", field: "headline" }, language: "en",
      configRef, revision: 3, model: "one-off", reasoningEffort: "medium",
    }]);
  });
});
