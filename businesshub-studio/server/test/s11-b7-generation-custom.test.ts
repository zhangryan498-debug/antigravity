import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { SqliteRepository } from "../src/db/repository.js";
import { dispatchCustomSpendAlerts, runAcceptedCustomGeneration } from "../src/modules/ai/acceptance.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

const repos: SqliteRepository[] = [];
afterEach(async () => { for (const repo of repos.splice(0)) await repo.close(); });

async function fixture() {
  const repo = new SqliteRepository();
  repos.push(repo);
  const keys = { activeVersion: "1", keys: { "1": randomUUID() } };
  const owner = await repo.registerUserWithTenant({ email: "owner@example.invalid", password: randomUUID(),
    displayName: "Owner", tenantName: "Test" });
  const actor = { tenantId: owner.tenant.id, userId: owner.user.id };
  const call = (action: Parameters<typeof repo.customAi>[0]["action"]) => repo.customAi({ ...actor, action }, keys);
  await call({ kind: "policy", enabled: true, ceilingMicros: 5, timezone: "UTC" });
  const config = { name: "Gateway", protocol: "openai-compatible", baseUrl: "https://gateway.example", apiKey: randomUUID() };
  const ref = { configRef: String((await call({ ...config, kind: "create" })).configRef), revision: 1 };
  await call({ kind: "consent", ...ref, category: "site" });
  await call({ kind: "price", ...ref, model: "alpha", input: 1, output: 2 });
  const context = { target: { kind: "site", field: "headline" } as const, state: createDefaultStudioSeed() };
  return { repo, actor, ref, call, config, send: (fake: ReturnType<typeof outboundFixture>, selection: unknown, caller = actor) =>
    runAcceptedCustomGeneration(repo, caller, selection, context,
      { lookup: fake.lookup, httpsRequest: fake.request as unknown as typeof import("node:https").request }, keys) };
}

it.each([
  ["alpha", true, null], ["different", true, null], ["x".repeat(300), true, null],
  [undefined, true, "PROVIDER_IDENTITY_INVALID"], ["", true, "PROVIDER_IDENTITY_INVALID"],
  ["  ", true, "PROVIDER_IDENTITY_INVALID"], ["y".repeat(300), false, "OUTPUT_SCHEMA_INVALID"],
] as const)("settles returned identity %s and valid output %s", async (model, valid, code) => {
  const f = await fixture();
  const content = valid ? '{"content":"Copy"}' : "{}";
  const body = { model, choices: [{ message: { content } }], usage: { prompt_tokens: 1, completion_tokens: 2 } };
  const fake = outboundFixture({ chunks: [Buffer.from(JSON.stringify(body))] });
  const result = f.send(fake, { ...f.ref, model: "alpha" });
  if (code) await expect(result).rejects.toMatchObject({ code });
  else await expect(result).resolves.toMatchObject({ costUsd: 0.000005,
    identityStatus: model === "alpha" ? "verified" : "unverified_model_identity",
    ...(model !== "alpha" && { identityNotice: "unverified model identity" }) });
  expect(fake.calls).toHaveLength(1);
  expect((await f.call({ kind: "audit" })).rows).toMatchObject([{ requested_id: "alpha",
    returned_id: model?.slice(0, 256) ?? null, audit_ref: expect.stringMatching(/^[a-f0-9]{32}$/) }]);
  const sinks = { modal: vi.fn(), "in-app": vi.fn() };
  const dispatch = () => dispatchCustomSpendAlerts(f.repo, f.actor, sinks);
  await Promise.all([dispatch(), dispatch(), dispatch()]);
  for (const sink of Object.values(sinks)) expect(sink).toHaveBeenCalledTimes(2);
});

it("rejects invalid selections and foreign, stale or revoked references before dispatch", async () => {
  const f = await fixture();
  const fake = outboundFixture();
  for (const input of [f.ref, { ...f.ref, url: f.config.baseUrl }, { ...f.ref, revision: 2 },
    { ...f.ref, configRef: "tampered" }]) await expect(f.send(fake, input)).rejects.toThrow();
  await expect(f.send(fake, f.ref, { ...f.actor, userId: randomUUID() })).rejects.toThrow();
  expect((await f.call({ kind: "audit" })).rows).toEqual([]);
  await f.call({ kind: "revoke", ...f.ref });
  await expect(f.send(fake, f.ref)).rejects.toThrow();
  expect(fake.lookup).not.toHaveBeenCalled();
  expect(fake.calls).toHaveLength(0);
});

it("records only a dispatched timeout and leaves spend uncounted", async () => {
  const f = await fixture();
  const fake = outboundFixture({ hang: "body" });
  vi.useFakeTimers();
  try {
    const failed = expect(f.send(fake, { ...f.ref, model: "alpha" })).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
    await vi.advanceTimersByTimeAsync(25_001);
    await failed;
    expect(fake.calls).toHaveLength(1);
    expect((await f.call({ kind: "audit" })).rows).toMatchObject([{ requested_id: "alpha", returned_id: null }]);
    expect((await f.call({ kind: "alerts" })).rows).toEqual([]);
  } finally { vi.useRealTimers(); }
});

it("revalidates an explicit selection against the edited revision", async () => {
  const f = await fixture();
  const body = { model: "alpha", choices: [{ message: { content: '{"content":"Copy"}' } }] };
  const fake = outboundFixture({ chunks: [Buffer.from(JSON.stringify(body))] });
  await f.send(fake, { ...f.ref, model: "alpha" });
  expect((await f.call({ kind: "settings", ...f.ref })).pin).toMatchObject({ model_id: "alpha" });
  await f.call({ ...f.config, ...f.ref, kind: "edit", name: "Edited", apiKey: undefined });
  const revised = { ...f.ref, revision: 2 };
  expect((await f.call({ kind: "settings", ...revised })).pin).toBeNull();
  await expect(f.send(fake, { ...f.ref, model: "alpha" })).rejects.toThrow("CONFIG_UNAVAILABLE");
  await f.send(fake, { ...revised, model: "alpha" });
  expect((await f.call({ kind: "settings", ...revised })).pin).toMatchObject({ model_id: "alpha" });
  expect(fake.calls).toHaveLength(2);
});
