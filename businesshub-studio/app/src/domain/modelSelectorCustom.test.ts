import { describe, expect, it } from "vitest";
import { customSettingsClient, generateCustomSuggestion, type CloudSession } from "./cloudClient";
import { generationCopy as copy, projectMaskedCustomConfig, type MaskedConfig } from "./customEndpoint";
import { customSelection, generationError, resultWarnings, spendNotice } from "./modelSelectorCustom";

const target = { kind: "product", field: "seoTitle", productId: "item" } as const;
const ref = { configRef: "a".repeat(32), revision: 3 };
const raw: MaskedConfig = {
  ...ref, name: "Personal", baseUrl: "https://example.com/path", protocol: "openai-compatible",
  hasCredential: true, inactive: false, presetModels: ["one"], defaultModelId: "default",
  supportsReasoningEffort: true, reasoningEffort: "low", consentCategories: ["products"], prices: [],
  pin: { model_id: "pinned", reasoning_effort: "medium" },
};
const config = projectMaskedCustomConfig(raw, ref);
const session = { tenant: { id: "team" }, user: { id: "user" }, role: "owner",
  permissions: ["ai:generate", "tenant:manage"] } as CloudSession;
const choice = { model: " free/model ", reasoningEffort: "high" } as const;

describe("single private selection", () => {
  it("projects only generation fields even with a wider caller object", async () => {
    const result = customSelection(config, "products", choice);
    if (!result.ok) throw Error(result.error);
    const extras = { provider: "mock", apiKey: "discard", baseUrl: raw.baseUrl };
    const draft = { name: "A", category: "B" };
    const input = { ...extras, target: { ...target, ...extras }, draft: { ...draft, ...extras }, tone: "short", language: "en" };
    const receipt = { identityStatus: "verified", usageStatus: "returned", spendCalculated: false };
    const response = await generateCustomSuggestion(session, input, { ...extras, ...result.body },
      new AbortController().signal, async (path, options) => {
        expect(path).toBe("/api/v1/tenants/team/suggestions/generate");
        expect(options?.method).toBe("POST");
        expect(JSON.parse(String(options?.body))).toEqual({ target, draft, tone: "short", language: "en",
          ...ref, model: "free/model", reasoningEffort: "high" });
        return Response.json({ suggestion: {}, custom: receipt });
      });
    expect(response.custom).toEqual(receipt);
    expect(customSelection(config, "products", { model: "" })).toEqual({ ok: true, model: "default", body: ref });
  });

  it("requires explicit revalidation and keeps saved pin separate from default", () => {
    expect(config.pin).toEqual({ model: "pinned", reasoningEffort: "medium" });
    const next = { ...config, revision: 4, supportsReasoningEffort: false };
    expect(customSelection(next, "products", config.pin!, true)).toEqual({ ok: false, error: copy.retired[0] });
    expect(customSelection(next, "products", { model: "one", reasoningEffort: "high" }))
      .toEqual({ ok: true, model: "one", body: { ...ref, revision: 4, model: "one" } });
    expect(customSelection({ ...next, supportsReasoningEffort: true }, "products", config.pin!))
      .toMatchObject({ body: { ...ref, revision: 4, ...config.pin } });
    expect(() => projectMaskedCustomConfig(raw, { ...ref, revision: 4 })).toThrow();
  });

  it("blocks incomplete, revoked, held, malformed and unconsented selections", () => {
    for (const fields of [{ defaultModelId: null }, { revision: 0 }, { inactive: true },
      { baseUrl: "https://dashscope.aliyuncs.com" }, { consentCategories: [] }]) {
      expect(customSelection({ ...config, ...fields }, "products", { model: "" }).ok).toBe(false);
    }
    for (const model of ["bad?", "https://example.com", "   "]) {
      expect(customSelection(config, "products", { model }).ok).toBe(false);
    }
    expect(customSelection(config, "site", choice)).toMatchObject({ ok: false, error: expect.stringContaining("https://example.com ") });
  });
});

describe("generation evidence", () => {
  const receipt = { identityStatus: "verified", usageStatus: "returned", spendCalculated: false } as const;
  it("verified response omits IDs, mismatch shows both and pricing", () => {
    expect(resultWarnings(receipt)).toEqual([]);
    const [warning] = resultWarnings({ ...receipt, identityStatus: "unverified_model_identity",
      requestedModel: "one", returnedModel: "two", spendCalculated: true });
    expect(warning.badge).toBe("unverified model identity");
    expect(warning.message).toContain('requested "one", but the endpoint returned "two"');
    expect(warning.message).toContain("Spend was calculated");
  });
  it.each(["missing", "empty"])("maps %s identity to the same server refusal", reason => {
    expect(generationError({ code: "PROVIDER_IDENTITY_INVALID", statusCode: 502, message: reason }, config, "one", target))
      .toBe(copy.PROVIDER_IDENTITY_INVALID);
  });
  it.each(["absent", "malformed_usage"] as const)("shows %s independently of identity", usageStatus => {
    const warnings = resultWarnings({ ...receipt, identityStatus: "unverified_model_identity", usageStatus });
    expect(warnings[1]).toEqual({ badge: copy[usageStatus][0], message: copy[usageStatus][1] });
    expect(warnings[1].message).toContain("was not");
  });
  it.each([
    ["PROVIDER_BODY_TOO_LARGE", 413, copy.oversize], ["PROVIDER_BODY_TOO_LARGE", 502, copy.PROVIDER_BODY_TOO_LARGE],
    ["PROVIDER_TIMEOUT", 504, "may still have processed and billed it"], ["OUTPUT_SCHEMA_INVALID", 502, "70-character"],
    ["CONFIG_UNAVAILABLE", 409, copy.CONFIG_UNAVAILABLE], ["CUSTOM_CONSENT_REQUIRED", 403, "https://example.com before"],
    ["PROVIDER_MODEL_NOT_FOUND", 502, 'model "one"'], ["PERMISSION_DENIED", 403, copy.PERMISSION_DENIED],
    ["OUTBOUND_NETWORK_ERROR", 502, copy.OUTBOUND_NETWORK_ERROR], ["OUTBOUND_ENCODING_DENIED", 502, copy.OUTBOUND_ENCODING_DENIED],
    ["OUTBOUND_REDIRECT_DENIED", 502, copy.OUTBOUND_REDIRECT_DENIED], ["LLM_MODEL_NOT_ALLOWED", 422, copy.LLM_MODEL_NOT_ALLOWED],
  ] as const)("renders %s %i without upstream text", (code, statusCode, expected) => {
    const message = generationError({ code, statusCode, message: "private details" }, config, "one", target);
    expect(message).toContain(expected);
    expect(message).not.toContain("private details");
  });
});

describe("workspace threshold delivery", () => {
  const policy = { enabled: true, ceilingMicros: 10000000, timezone: "UTC" };
  const localDay = "2026-12-14";
  const item = { localDay, threshold: 80, totalUsdMicros: 8000000 };
  const summary = { ...policy, localDay, alerts: [item] };

  it("reads only the tenant summary without query parameters and denies insufficient roles or permissions", async () => {
    const calls: string[] = [];
    const signal = new AbortController().signal;
    const read = (actor: CloudSession) => customSettingsClient(actor, signal, async (url, options) => {
      calls.push(String(options?.method) + " " + url);
      expect(options?.signal).toBe(signal);
      return Response.json(summary);
    }).alerts();
    await expect(read({ ...session, role: "editor" })).rejects.toMatchObject({ statusCode: 403 });
    await expect(read({ ...session, permissions: ["ai:generate"] })).rejects.toMatchObject({ statusCode: 403 });
    await expect(read(session)).resolves.toEqual(summary);
    expect(calls).toEqual(["GET /api/v1/tenants/team/ai/custom-alerts"]);
  });

  it.each([
    { ...summary, timezone: "private details" },
    { ...summary, alerts: [{ ...item, model: "private" }] },
    { ...summary, alerts: [{ ...item, totalUsdMicros: -1 }] },
    { ...summary, alerts: [{ ...item, localDay: "2026-12-13" }] },
    { ...summary, alerts: [{ ...item, threshold: 100 }, item] },
  ])("rejects inconsistent or private summary data %#", async payload => {
    const client = customSettingsClient(session, new AbortController().signal, async () => Response.json(payload));
    await expect(client.alerts()).rejects.toThrow();
  });
  it.each(["owner", "admin"] as const)("deduplicates each channel, local day and threshold for %s", role => {
    const seen = new Set<string>();
    for (const threshold of [80, 100] as const) for (const channel of ["in-app", "modal"] as const) {
      for (const localDay of ["2026-12-13", "2026-12-14"]) {
        const route = { tenantId: "team", userId: "user", localDay, threshold, channel };
        const display = { totalSpendUsd: 11, configRef: config.id, model: "private details" };
        const deliver = (actor: CloudSession) => spendNotice(actor, policy, { route, display }, seen);
        expect(deliver({ ...session, role: "editor" })).toBeUndefined();
        expect(deliver({ ...session, user: { ...session.user, id: "other" } })).toBeUndefined();
        const notice = deliver({ ...session, role });
        expect(notice?.message).toContain("$11.00");
        expect(notice?.title ?? notice?.message).toContain(threshold + "%");
        expect(JSON.stringify(notice)).not.toMatch(/private details|aaaaaaa/);
        expect(deliver({ ...session, role })).toBeUndefined();
      }
    }
    expect(seen.size).toBe(8);
  });
});
