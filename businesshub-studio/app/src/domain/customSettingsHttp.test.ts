import { describe, expect, it, vi } from "vitest";
import { customSettingsClient, type CloudSession } from "./cloudClient";
import {
  connectionCopy as copy, connectionError, CUSTOM_ENDPOINT_COPY, draftFromConfig, projectMaskedCustomConfig,
  testDisplay, validateDraft, type MaskedConfig,
} from "./customEndpoint";
import { editDraftState, startEditState, type CustomEndpointPanelState } from "../CustomEndpointSettings";

const target = { configRef: "a".repeat(32), revision: 4 };
const raw: MaskedConfig = {
  ...target, name: "Gateway", protocol: "openai-compatible", baseUrl: "https://example.com/gateway",
  hasCredential: true, inactive: false, presetModels: ["alpha"], prices: [], consentCategories: [],
  defaultModelId: null, supportsReasoningEffort: false, reasoningEffort: null, pin: null,
};
const saved = projectMaskedCustomConfig(raw, target);
const success = { testPassed: true, requestedModel: "alpha", returnedModel: "alpha",
  identityStatus: "verified", usageStatus: "absent", spendCalculated: false };
const root = "/api/v1/tenants/workspace/ai/custom-";
const url = root + "configs/" + target.configRef + "/4";
function validated(config = saved, candidate = "") {
  const result = validateDraft({ ...draftFromConfig(config), apiKey: candidate }, { editingId: saved.id, configs: [saved] });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result;
}

function harness(responses: unknown[], manage = false) {
  const controller = new AbortController();
  const calls: { path: string; method?: string; body?: unknown }[] = [];
  const fetcher: typeof fetch = async (path, options) => {
    calls.push({ path: String(path), method: options?.method, body: options?.body && JSON.parse(String(options.body)) });
    if (!responses.length) throw new Error("unexpected HTTP call");
    const next = responses.shift();
    return next instanceof Response ? next : Response.json(next);
  };
  const session = { tenant: { id: "workspace" }, permissions: manage ? ["ai:generate", "tenant:manage"] : ["ai:generate"] } as CloudSession;
  return { client: customSettingsClient(session, controller.signal, fetcher), calls, controller };
}

describe("locked private settings HTTP", () => {
  it("keeps every settings string in the signed copy", async () => {
    const fsModule = "node:fs";
    const { readFileSync } = await import(fsModule);
    const doc = readFileSync(new URL("../../../docs/copy/sweep11-custom-endpoint.md", import.meta.url), "utf8");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(doc.replace(/\r?\n/g, "\r\n")));
    expect(Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("").toUpperCase()).toBe("07190C660F28C785D293BF1854470026B960A83DEB74DABC6E70C3AF2D7818C1");
    function check(value: unknown) {
      if (typeof value === "string") expect(doc.includes(value), value).toBe(true);
      else Object.values(value as object).forEach(check);
    }
    check([copy, CUSTOM_ENDPOINT_COPY]);
  });

  it.each([true, false])("reads redacted member policy enabled=%s without management or discovery", async enabled => {
    const policy = { enabled, timezone: null, ceilingMicros: null };
    const { client, calls } = harness([policy, { rows: [{ config_ref: saved.id, revision: 4, name: raw.name }] }, raw]);
    const current = await client.policy();
    expect(current).toEqual(policy);
    expect(await client.audit()).toEqual([]);
    expect(await client.list(current.enabled)).toEqual(enabled ? [saved] : []);
    expect(calls.map(c => c.path)).toEqual(enabled ? [root + "policy", root + "configs", url] : [root + "policy"]);
    expect(calls.every(c => c.method === "GET")).toBe(true);
  });

  it("sends policy and restricted audit on manager paths", async () => {
    const policy = { enabled: true, timezone: "UTC", ceilingMicros: 1000000 };
    const { client, calls } = harness([policy, { rows: [] }], true);
    expect(await client.updatePolicy(policy)).toEqual(policy);
    await client.audit();
    expect(calls).toEqual([{ method: "PUT", path: root + "policy", body: policy }, { method: "GET", path: root + "audit" }]);
  });

  it.each(["site", "products"] as const)("records only %s and uses server categories independently of Test", async category => {
    const { client, calls } = harness([{ consentCategories: ["products", "site"] }]);
    expect(await client.consent(saved, category)).toEqual(["products", "site"]);
    expect(calls).toEqual([{ path: url + "/consent", method: "POST", body: { category } }]);
  });

  it("discards stale reads after a context switch before fetching private details", async () => {
    const { controller, calls, client } = harness([{ rows: [{ config_ref: saved.id, revision: 4 }] }, raw]);
    const read = client.list(true);
    controller.abort();
    await expect(read).rejects.toMatchObject({ name: "AbortError" });
    expect(calls).toHaveLength(1);
  });

  it("creates with configName, reads name and hasCredential, masks and filters server presets", async () => {
    const candidate = crypto.randomUUID();
    const { client, calls } = harness([Response.json(target, { status: 201 }),
      { ...raw, apiKey: candidate, presetModels: ["alpha", "", "alpha", "beta", 1] }]);
    const result = await client.save(validated(saved, candidate));
    expect(calls[0]).toMatchObject({ path: root + "configs", method: "POST", body: { configName: raw.name, apiKey: candidate } });
    expect(result.config).toEqual({ ...saved, presetModels: ["alpha", "beta"] });
    expect(JSON.stringify(result)).not.toContain(candidate);
    expect(result.message).toBe("Saved. Models listed; generation not yet tested.");
  });

  it.each(["protocol", "baseUrl"] as const)("clears the candidate and presets on %s edit and requires re-entry", async field => {
    const state: CustomEndpointPanelState = { optedIn: true, editing: null, configs: [saved], revokedId: null,
      revokingId: null, ceilingDraft: "", ceilingError: null };
    const typed = editDraftState(startEditState(state, saved), { apiKey: crypto.randomUUID() }, false);
    const change = field === "protocol" ? { protocol: "anthropic-messages" as const } : { baseUrl: "https://example.org" };
    const draft = editDraftState(typed, change, false).editing!.draft;
    expect(draft.apiKey).toBe("");
    expect(draft.presetModels).toEqual([]);
    expect(validateDraft(draft, { editingId: saved.id, configs: [saved] })).toMatchObject({ ok: false });
    const { client, calls } = harness([target, { ...raw, ...change, presetModels: ["beta"] }]);
    const result = await client.save(validated({ ...saved, ...change }, crypto.randomUUID()), saved);
    expect(calls[0]).toMatchObject({ method: "PATCH", body: { presetModels: [] } });
    expect(result.config.presetModels).toEqual(["beta"]);
    expect(result.summary).toBe(copy.replaced);
  });

  it.each(["PROVIDER_MODEL_LIST_EMPTY", "PROVIDER_MODEL_LIST_INVALID", "PROVIDER_TIMEOUT"] as const)(
    "discards rotation on %s and keeps the active revision", async code => {
      const before = structuredClone(saved);
      const { client, calls } = harness([Response.json({ error: { code } }, { status: 502 })]);
      await expect(client.save(validated(saved, crypto.randomUUID()), saved).catch(e => { throw connectionError(e); }))
        .rejects.toBe(copy.discovery[code]);
      expect(saved).toEqual(before);
      expect(calls).toHaveLength(1);
    });

  it("rejects malformed or unusable discovery readback", () => {
    for (const presetModels of [null, ["", "a?"]]) {
      expect(() => projectMaskedCustomConfig({ ...raw, presetModels } as MaskedConfig, target, true)).toThrow();
    }
  });

  it("keeps price and preset changes separate from reconnect and deletion", async () => {
    const price = { model: "alpha", inputUsdPerMillion: 0, outputUsdPerMillion: 2 };
    const { client, calls } = harness([{}, { ...raw, prices: [price] }, target, raw, target, raw, {}]);
    await client.save(validated({ ...saved, prices: [price] }), saved);
    await client.save(validated({ ...saved, presetModels: ["gamma"] }), saved);
    await client.save(validated(), saved, true);
    await client.revoke(saved);
    expect(calls.map(c => c.method)).toEqual(["PATCH", "GET", "PATCH", "GET", "PATCH", "GET", "DELETE"]);
    expect(calls[0].body).toEqual({ price });
    expect(calls[2].body).not.toHaveProperty("apiKey");
    expect(calls[2].body).not.toHaveProperty("reconnect");
    expect(calls[4].body).toMatchObject({ reconnect: true });
  });

  it("held save stays inactive, with no Test even on explicit confirmation", async () => {
    const baseUrl = "https://dashscope-intl.aliyuncs.com";
    const { client, calls } = harness([target, { ...raw, baseUrl, inactive: true, presetModels: [] }]);
    const result = await client.save(validated({ ...saved, baseUrl }, crypto.randomUUID()));
    expect(result.message).toBe(copy.held);
    expect(await client.test(result.config, "alpha", true)).toBeNull();
    expect(calls.map(c => c.method)).toEqual(["POST", "GET"]);
  });
});

describe("confirmed Test", () => {
  it("sends zero Tests before confirmation or without a model, then exactly one", async () => {
    const { client, calls } = harness([success]);
    await client.test(saved, "alpha", false);
    await client.test(saved, "", true);
    expect(calls).toHaveLength(0);
    expect(await client.test(saved, "alpha", true)).toMatchObject({ warning: false });
    expect(calls).toEqual([{ method: "POST", path: url + "/test", body: { model: "alpha", confirmed: true } }]);
  });

  it("requires strict pass and validates matching, mismatched, missing and blank identity", () => {
    expect(testDisplay(success).warning).toBe(false);
    expect(testDisplay({ ...success, returnedModel: "beta", identityStatus: "unverified_model_identity" }).message)
      .toContain("unverified model identity");
    for (const returnedModel of [undefined, " ", "beta"]) {
      expect(testDisplay({ ...success, returnedModel }).message).toBe(copy.checks.PROVIDER_IDENTITY_INVALID);
    }
    expect(testDisplay({ ...success, testPassed: "true" }).message).toBe(copy.ok_field_mismatch);
  });

  it.each([
    [502, "TEST_RESPONSE_INVALID", "json_parse", copy.json_parse],
    [502, "TEST_RESPONSE_INVALID", "ok_field_mismatch", copy.ok_field_mismatch],
    [502, "PROVIDER_IDENTITY_INVALID", undefined, copy.checks.PROVIDER_IDENTITY_INVALID],
    [429, "TEST_RATE_LIMITED", undefined, copy.limit],
    [504, "PROVIDER_TIMEOUT", undefined, copy.checks.PROVIDER_TIMEOUT],
  ] as const)("maps %s %s %s without retries", async (status, code, failedCheck, expected) => {
    const { client, calls } = harness([Response.json({ error: { code, failedCheck } }, { status })]);
    const display = await client.test(saved, "alpha", true).catch(e => connectionError(e, true));
    expect(display).toBe(expected);
    expect(calls).toHaveLength(1);
  });

  it("uses revision-scoped passive status and server expiry, never another Test", async () => {
    const { client, calls } = harness([{ lastResult: success }, { lastResult: success }, { lastResult: null }]);
    const clock = vi.spyOn(Date, "now").mockReturnValue(100);
    try {
      expect((await client.last(saved))?.expires).toBe(86400100);
      expect((await client.last({ ...saved, presetModels: [] }))?.warning).toBe(false);
      expect(await client.last({ ...saved, revision: 5 })).toBeNull();
      expect(calls[2].path).toContain("/5/test");
      expect(calls.every(c => c.method === "GET")).toBe(true);
    } finally { clock.mockRestore(); }
  });
});
