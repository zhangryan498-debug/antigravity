import { describe, expect, it } from "vitest";
import { customSettingsClient, generateCustomSuggestion, type CloudSession } from "./cloudClient";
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

describe("spend alert acknowledgement boundary", () => {
  const actor = { tenant: { id: "team" }, role: "admin", permissions: ["tenant:manage"] } as CloudSession;
  const localDay = "2026-12-15";
  const alert = { localDay, threshold: 80, totalUsdMicros: 9000000 };
  it.each([
    { claimed: true, alert: { ...alert, threshold: 100 } },
    { claimed: true, alert: { ...alert, localDay: "2026-12-14" } },
    { claimed: true, alert: { ...alert, totalUsdMicros: -1 } },
    { claimed: true, alert: { ...alert, user: "private" } },
    { claimed: false, alert }, { claimed: true, alert: null },
  ])("rejects malformed or mismatched winner %#", async payload => {
    const client = customSettingsClient(actor, new AbortController().signal, async () => Response.json(payload));
    await expect(client.ackAlert(localDay, 80)).rejects.toThrow();
  });

  it("denies acknowledgement to non-managers before transport", async () => {
    const client = customSettingsClient({ ...actor, role: "editor" }, new AbortController().signal,
      async () => { throw Error("unexpected transport"); });
    await expect(client.ackAlert(localDay, 80)).rejects.toMatchObject({ statusCode: 403 });
  });
});
