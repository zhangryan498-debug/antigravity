import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { customGenerationSchema } from "../src/contracts.js";
import { validateCustomConfig, validateCustomGeneration } from "../src/modules/ai/custom.js";
import { SqliteRepository } from "../src/db/repository.js";

const ref = { configRef: "cfg_1-ABC", revision: 1 };
const base = { configName: "Fixture", baseUrl: "https://provider.example/api/v1", apiKey: "dummy", defaultModelId: "default" };

describe("S11-B7 single generation selection", () => {
  it("accepts only opaque references and optional model and effort", () => {
    expect(customGenerationSchema.parse(ref)).toEqual(ref);
    expect(customGenerationSchema.parse({ ...ref, model: " Vendor/model ", reasoningEffort: "high" }))
      .toEqual({ ...ref, model: "Vendor/model", reasoningEffort: "high" });
  });
  it.each(["", "https://fixture.invalid", "a/b", "a b", null, 1])("rejects non-opaque ref %s", configRef => {
    expect(customGenerationSchema.safeParse({ ...ref, configRef }).success).toBe(false);
  });
  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, "1", null])("rejects revision %s", revision => {
    expect(customGenerationSchema.safeParse({ ...ref, revision }).success).toBe(false);
  });
  it.each([{ baseUrl: "https://fixture.invalid" }, { apiKey: "secret" }, { url: "x" }, { key: "x" }, { extra: true }])
    ("rejects extra request fields %o", extra => {
      expect(customGenerationSchema.safeParse({ ...ref, ...extra }).success).toBe(false);
    });
  it.each(["low", "medium", "high"])("accepts effort %s", reasoningEffort => {
    expect(customGenerationSchema.safeParse({ ...ref, reasoningEffort }).success).toBe(true);
  });
  it.each(["none", "minimal", "LOW", "", null, 1])("rejects effort %s", reasoningEffort => {
    expect(customGenerationSchema.safeParse({ ...ref, reasoningEffort }).success).toBe(false);
  });
  it("uses defaults and keeps model and effort overrides request-scoped", () => {
    const config = validateCustomConfig({ ...base, supportsReasoningEffort: true, reasoningEffort: "medium" });
    expect(validateCustomGeneration({ ...ref, model: "freehand/model", reasoningEffort: "high" }, config))
      .toEqual({ ...ref, model: "freehand/model", reasoningEffort: "high" });
    expect(validateCustomGeneration(ref, config)).toEqual({ ...ref, model: "default", reasoningEffort: "medium" });
    expect(config.defaultModelId).toBe("default");
    expect(config.reasoningEffort).toBe("medium");
  });
  it("omits effort for configurations without support", () => {
    const config = validateCustomConfig(base);
    expect(validateCustomGeneration(ref, config)).toEqual({ ...ref, model: "default" });
    expect(() => validateCustomGeneration({ ...ref, reasoningEffort: "low" }, config)).toThrow();
  });
  it("requires a model when no default exists", () => {
    const config = validateCustomConfig({ configName: base.configName, baseUrl: base.baseUrl, apiKey: base.apiKey });
    expect(() => validateCustomGeneration(ref, config)).toThrow();
    expect(validateCustomGeneration({ ...ref, model: "chosen" }, config)).toEqual({ ...ref, model: "chosen" });
  });
  it("isolates config pins and invalidates a pin on revision change", async () => {
    const repo = new SqliteRepository();
    const keys = { activeVersion: "1", keys: { "1": randomUUID() } };
    try {
      const owner = await repo.registerUserWithTenant({ email: "b7@fixture.invalid", password: randomUUID(), displayName: "Owner", tenantName: "Fixture" });
      const actor = { tenantId: owner.tenant.id, userId: owner.user.id };
      const call = (action: Parameters<SqliteRepository["customAi"]>[0]["action"]) => repo.customAi({ ...actor, action }, keys);
      await call({ kind: "policy", enabled: true, timezone: "America/Denver", ceilingMicros: 100 });
      const create = { kind: "create", name: "One", protocol: "openai-compatible", baseUrl: base.baseUrl, apiKey: base.apiKey } as const;
      const first = { configRef: String((await call(create)).configRef), revision: 1 };
      const second = { configRef: String((await call({ ...create, name: "Two" })).configRef), revision: 1 };
      await call({ kind: "pin", ...first, model: "first", effort: null });
      expect((await call({ kind: "settings", ...first })).pin).toMatchObject({ model_id: "first" });
      expect((await call({ kind: "settings", ...second })).pin).toBeNull();
      await call({ ...create, kind: "edit", ...first, name: "Changed", apiKey: undefined });
      await expect(call({ kind: "settings", ...first })).rejects.toThrow("CONFIG_UNAVAILABLE");
      expect((await call({ kind: "settings", ...first, revision: 2 })).pin).toBeNull();
    } finally { await repo.close(); }
  });
});
