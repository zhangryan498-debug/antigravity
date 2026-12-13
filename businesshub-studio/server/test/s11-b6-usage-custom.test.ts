import { randomUUID } from "node:crypto";
import { SqliteRepository } from "../src/db/repository.js";
import { expect, it, vi } from "vitest";
import { createDefaultStudioSeed } from "../src/contracts.js";
import * as acceptance from "../src/modules/ai/acceptance.js";
import { generateCustomOpenAi } from "../src/modules/ai/custom.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

const config = { configName: "fixture", baseUrl: "https://provider.example/api/v1", apiKey: "dummy",
  defaultModelId: "alpha", prices: [{ model: "alpha", inputUsdPerMillion: 1, outputUsdPerMillion: 2 }] };
const generation = { configRef: "fixture", revision: 1 };
const context = { target: { kind: "site", field: "headline" } as const, state: createDefaultStudioSeed() };

it.each([["partial", undefined], ["negative", -1], ["decimal", 0.5], ["nonnumeric", "1"]])(
  "accepts output with %s usage without calculating cost", async (_name, completion_tokens) => {
    const response = { model: "alpha", choices: [{ message: { content: JSON.stringify({ content: "Copy" }) } }],
      usage: { prompt_tokens: 1, completion_tokens } };
    const fake = outboundFixture({ chunks: [Buffer.from(JSON.stringify(response))] });
    const result = await generateCustomOpenAi(config, generation, context, fake.client, {});
    expect(result).toMatchObject({ output: { content: "Copy" }, usageStatus: "malformed_usage",
      usageNotice: "malformed usage", spendCalculated: false });
    expect(result).not.toHaveProperty("costUsd");
  });

it("records each threshold once and starts a new spend day at Denver midnight", async () => {
  const repo = new SqliteRepository();
  try {
    const keys = { activeVersion: "1", keys: { "1": randomUUID() } };
    const owner = await repo.registerUserWithTenant({ email: "owner@example.invalid", password: randomUUID(),
      displayName: "Owner", tenantName: "Test" });
    const tenantId = owner.tenant.id;
    const member = await repo.upsertMemberRole({ tenantId, email: "member@example.invalid", role: "editor", password: randomUUID() });
    const admin = await repo.upsertMemberRole({ tenantId, email: "admin@example.invalid", role: "admin", password: randomUUID() });
    const actor = { tenantId, userId: member.userId };
    const call = (action: Parameters<typeof repo.customAi>[0]["action"]) => repo.customAi({ ...actor, action }, keys);
    await repo.customAi({ tenantId, userId: owner.user.id,
      action: { kind: "policy", enabled: true, ceilingMicros: 10, timezone: "America/Denver" } });
    const configRef = String((await call({ kind: "create", protocol: "openai-compatible", name: "Private",
      baseUrl: config.baseUrl, apiKey: randomUUID() })).configRef);
    const ref = { configRef, revision: 1 };
    await call({ kind: "consent", ...ref, category: "site" });
    const price = { kind: "price", ...ref, model: "alpha" } as const;
    const send = (usage?: object) => {
      const body = { model: "alpha", choices: [{ message: { content: JSON.stringify({ content: "Copy" }) } }], usage };
      const fake = outboundFixture({ chunks: [Buffer.from(JSON.stringify(body))] });
      return acceptance.runAcceptedCustomGeneration(repo, actor, { ...ref, model: "alpha" }, context, fake.client, keys);
    };
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-02T06:59:59.999Z"));
    const usage = { prompt_tokens: 2, completion_tokens: 3 };
    await call({ ...price, input: 0, output: 0 });
    await expect(send(usage)).resolves.toMatchObject({ costUsd: 0, spendCalculated: true });
    await call({ ...price, input: null, output: 2 });
    await expect(send(usage)).resolves.toMatchObject({ spendCalculated: false });
    await call({ ...price, input: 1, output: 2 });
    await expect(send()).resolves.toMatchObject({ usageStatus: "absent", spendCalculated: false });
    await expect(send({ prompt_tokens: 2 })).resolves.toMatchObject({ usageNotice: "malformed usage", spendCalculated: false });
    const delivered = new Map<string, { totalSpendUsd: number }>();
    const deliverOnce: acceptance.SpendAlertSinks["modal"] = async (route, display) => {
      const key = JSON.stringify(route);
      if (!delivered.has(key)) delivered.set(key, display);
    };
    const sinks = { "in-app": vi.fn(deliverOnce), modal: vi.fn(deliverOnce) };
    const dispatch = (userId: string) => acceptance.dispatchCustomSpendAlerts(repo, { tenantId, userId }, sinks);
    const managers = [owner.user.id, admin.userId];
    await dispatch(owner.user.id);
    await expect(send(usage)).resolves.toMatchObject({ costUsd: 8 / 1e6 });
    await expect(dispatch(member.userId)).rejects.toThrow("PERMISSION_DENIED");
    expect(sinks["in-app"]).not.toHaveBeenCalled();
    expect(sinks.modal).not.toHaveBeenCalled();

    sinks.modal.mockRejectedValueOnce(new Error("channel offline"));
    await expect(dispatch(owner.user.id)).rejects.toThrow("channel offline");
    await expect(send(usage)).resolves.toMatchObject({ costUsd: 8 / 1e6 });
    await send(usage);
    for (const manager of managers) await dispatch(manager);
    expect(delivered.size).toBe(8);
    vi.setSystemTime(new Date("2026-01-02T07:00:00.000Z"));
    await send(usage);
    for (const manager of managers) {
      await dispatch(manager);
      await dispatch(manager);
      for (const [localDay, threshold, micros] of [
        ["2026-01-01", 80, 8], ["2026-01-01", 100, 16], ["2026-01-02", 80, 8],
      ] as const) {
        for (const channel of ["in-app", "modal"] as const) {
          const route = { tenantId, userId: manager, localDay, threshold, channel };
          const display = { totalSpendUsd: micros / 1e6 };
          expect(sinks[channel]).toHaveBeenCalledWith(route, display);
          expect(delivered.get(JSON.stringify(route))).toEqual(display);
        }
      }
    }
    expect(delivered.size).toBe(12);
  } finally {
    vi.useRealTimers();
    await repo.close();
  }
});
