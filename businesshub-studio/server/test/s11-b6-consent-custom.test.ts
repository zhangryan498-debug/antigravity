import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { SqliteRepository } from "../src/db/repository.js";
import { runAcceptedCustomGeneration } from "../src/modules/ai/acceptance.js";
import { customActionAllowed, qualifyCustomAction } from "../src/modules/ai/custom.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

it("requires host clearance for Test and discovery, plus successful discovery for generation", async () => {
  for (const cleared of [false, true]) {
    for (const discovered of [false, true]) {
      const state = { cleared, discovered };
      expect(customActionAllowed("save", true, state)).toBe(true);
      expect(customActionAllowed("discovery", true, state)).toBe(cleared);
      expect(customActionAllowed("test", true, state)).toBe(cleared);
      expect(customActionAllowed("generation", true, state)).toBe(cleared && discovered);
    }
  }
  await expect(qualifyCustomAction("https://dashscope.aliyuncs.com", "test")).rejects.toThrow("OUTBOUND_DESTINATION_DENIED");
});

it("checks recipient, revision, category and workspace before sending private settings to a gateway", async () => {
  const repo = new SqliteRepository();
  try {
    const keys = { activeVersion: "1", keys: { "1": randomUUID() } };
    const owner = await repo.registerUserWithTenant({ email: "owner@fixture.invalid", password: randomUUID(), displayName: "Owner", tenantName: "Test" });
    const actor = { tenantId: owner.tenant.id, userId: owner.user.id };
    const call = (action: Parameters<typeof repo.customAi>[0]["action"]) => repo.customAi({ ...actor, action }, keys);
    const policy = { kind: "policy", enabled: true, ceilingMicros: null, timezone: "UTC" } as const;
    await call(policy);
    const config = { name: "Gateway", protocol: "openai-compatible", baseUrl: "https://gateway.example/v1", apiKey: randomUUID() };
    const configRef = String((await call({ kind: "create", ...config })).configRef);
    const model = "vendor/freehand";
    const fake = outboundFixture({ chunks: [Buffer.from(JSON.stringify({ model, choices: [{ message: { content: '{"content":"Copy"}' } }] }))] });
    const context = { target: { kind: "site", field: "headline" } as const, state: createDefaultStudioSeed() };
    const send = (revision: number) => runAcceptedCustomGeneration(repo, actor, { configRef, revision, model }, context, fake.client, keys);
    await expect(send(1)).rejects.toThrow("CUSTOM_CONSENT_REQUIRED");
    await call({ kind: "consent", configRef, revision: 1, category: "products" });
    await expect(send(1)).rejects.toThrow("CUSTOM_CONSENT_REQUIRED");
    expect(fake.lookup).toHaveBeenCalledTimes(0);
    await call({ kind: "consent", configRef, revision: 1, category: "site" });
    await call({ ...config, kind: "edit", apiKey: undefined, name: "Renamed", configRef, revision: 1 });
    await expect(send(1)).rejects.toThrow("CONFIG_UNAVAILABLE");
    await call({ ...policy, enabled: false });
    await expect(send(2)).rejects.toThrow("PERMISSION_DENIED");
    expect(fake.calls).toHaveLength(0);
    await call(policy);
    await expect(send(2)).resolves.toMatchObject({ requestedModel: model, output: { content: "Copy" } });
    expect(fake.calls[0].options).toMatchObject({ hostname: "93.184.216.34", headers: { Host: "gateway.example" } });
    await call({ ...config, kind: "edit", baseUrl: "https://other.example/v1", configRef, revision: 2 });
    await expect(send(3)).rejects.toThrow("CUSTOM_CONSENT_REQUIRED");
    expect(fake.calls).toHaveLength(1);
    expect(fake.lookup).toHaveBeenCalledTimes(1);
  } finally {
    await repo.close();
  }
});
