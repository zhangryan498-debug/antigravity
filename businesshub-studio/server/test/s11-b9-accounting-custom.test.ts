import { randomUUID } from "node:crypto";
import type { request } from "node:https";
import { afterEach, expect, it } from "vitest";
import { SqliteRepository } from "../src/db/repository.js";
import { CustomTestAction } from "../src/modules/ai/acceptance.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

const repos: SqliteRepository[] = [];
afterEach(async () => { while (repos.length) await repos.pop()!.close(); });

async function setup(content: string, usage: unknown, model: string | null = "alpha", priced = true) {
  const repo = new SqliteRepository();
  repos.push(repo);
  const owner = await repo.registerUserWithTenant({ email: "owner@fixture.invalid", password: randomUUID(), displayName: "Owner", tenantName: "Fixture" });
  const actor = { tenantId: owner.tenant.id, userId: owner.user.id };
  const keys = { activeVersion: "1", keys: { "1": randomUUID() } };
  const call = (action: Parameters<typeof repo.customAi>[0]["action"]) => repo.customAi({ ...actor, action }, keys);
  await call({ kind: "policy", enabled: true, timezone: "UTC", ceilingMicros: 10 });
  const configRef = String((await call({ kind: "create", protocol: "openai-compatible", name: "Gateway",
    baseUrl: "https://gateway.example", apiKey: randomUUID() })).configRef);
  const ref = { configRef, revision: 1 };
  if (priced) await call({ kind: "price", ...ref, model: "alpha", input: 1, output: 2 });
  const body = { model: model ?? undefined, choices: [{ message: { content } }], usage };
  const fake = outboundFixture({ chunks: [Buffer.from(JSON.stringify(body))] });
  const native: typeof request = ((...args: Parameters<typeof fake.request>) => {
    const req = fake.request(...args);
    queueMicrotask(() => req.emit("finish"));
    return req;
  }) as typeof request;
  const service = new CustomTestAction(repo, { lookup: fake.lookup, httpsRequest: native, httpRequest: native });
  return { send: () => service.run(actor, { ...ref, model: "alpha", confirmed: true }, keys),
    alerts: async () => (await call({ kind: "alerts" })).rows };
}

const counts = { prompt_tokens: 3, completion_tokens: 4 };
it.each([
  ["success", '{"ok":true}', "alpha", null],
  ["ok false", '{"ok":false}', "alpha", { code: "TEST_RESPONSE_INVALID", failedCheck: "ok_field_mismatch" }],
  ["invalid JSON", "invalid JSON", "alpha", { code: "TEST_RESPONSE_INVALID", failedCheck: "json_parse" }],
  ["missing identity", '{"ok":true}', null, { code: "PROVIDER_IDENTITY_INVALID" }],
] as const)("accounts for %s with returned usage", async (_name, content, model, failure) => {
  const f = await setup(content, counts, model);
  if (failure) await expect(f.send()).rejects.toMatchObject(failure);
  else await expect(f.send()).resolves.toMatchObject({ testPassed: true, spendCalculated: true, costUsd: 0.000011 });
  expect(await f.alerts()).toMatchObject([
    { threshold: 80, total_usd_micros: 11 }, { threshold: 100, total_usd_micros: 11 },
  ]);
});

it.each([
  ["absent", undefined, true],
  ["malformed", { prompt_tokens: 3 }, true],
  ["unpriced", counts, false],
] as const)("does not alert for %s failure usage", async (_name, usage, priced) => {
  const f = await setup('{"ok":false}', usage, "alpha", priced);
  await expect(f.send()).rejects.toMatchObject({ code: "TEST_RESPONSE_INVALID", failedCheck: "ok_field_mismatch" });
  expect(await f.alerts()).toEqual([]);
});
