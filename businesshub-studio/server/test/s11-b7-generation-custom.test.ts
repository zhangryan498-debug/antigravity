import { createServer } from "node:http";
import { once } from "node:events";
import { OUTBOUND_MAX_BYTES, OutboundClient } from "../src/modules/outbound.js";
import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { SqliteRepository } from "../src/db/repository.js";
import { dispatchCustomSpendAlerts, runAcceptedCustomGeneration } from "../src/modules/ai/acceptance.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

const repos: SqliteRepository[] = [];
afterEach(async () => { for (const repo of repos.splice(0)) await repo.close(); });

async function fixture(baseUrl = "https://gateway.example", protocol = "openai-compatible", defaultModelId?: string) {
  const repo = new SqliteRepository();
  repos.push(repo);
  const keys = { activeVersion: "1", keys: { "1": randomUUID() } };
  const owner = await repo.registerUserWithTenant({ email: "owner@example.invalid", password: randomUUID(),
    displayName: "Owner", tenantName: "Test" });
  const actor = { tenantId: owner.tenant.id, userId: owner.user.id };
  const call = (action: Parameters<typeof repo.customAi>[0]["action"]) => repo.customAi({ ...actor, action }, keys);
  await call({ kind: "policy", enabled: true, ceilingMicros: 5, timezone: "UTC" });
  const config = { name: "Gateway", protocol, baseUrl, defaultModelId, supportsReasoningEffort: true, apiKey: randomUUID() };
  const ref = { configRef: String((await call({ ...config, kind: "create" })).configRef), revision: 1 };
  await call({ kind: "consent", ...ref, category: "site" });
  await call({ kind: "price", ...ref, model: "alpha", input: 1, output: 2 });
  const context = { target: { kind: "site", field: "headline" } as const, state: createDefaultStudioSeed() };
  const sendWith = (transport: Parameters<typeof runAcceptedCustomGeneration>[4], selection: unknown, caller = actor) =>
    runAcceptedCustomGeneration(repo, caller, selection, context, transport, keys, { allowLoopback: true });
  return { repo, actor, ref, call, config, context, sendWith, send: (fake: ReturnType<typeof outboundFixture>, selection: unknown, caller = actor) =>
    sendWith({ lookup: fake.lookup, httpsRequest: fake.request as unknown as typeof import("node:https").request }, selection, caller) };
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

it.each(["client", "options"])("records a dispatched timeout through %s and leaves spend uncounted", async mode => {
  const f = await fixture();
  const fake = outboundFixture({ hang: "body" });
  vi.useFakeTimers();
  try {
    const transport = mode === "client" ? fake.client : { lookup: fake.lookup, httpsRequest: fake.request as unknown as typeof import("node:https").request };
    const failed = expect(f.sendWith(transport, { ...f.ref, model: "alpha" })).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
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

it.each(["client", "options"])("audits a flushed request followed by disconnect through %s", async mode => {
  let received = "";
  const server = createServer((req, res) => {
    req.setEncoding("utf8");
    req.on("data", chunk => { received += chunk; });
    req.on("end", () => res.destroy());
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing loopback port");
    const f = await fixture("http://127.0.0.1:" + address.port);
    const options = { allowCustomLoopback: true };
    const transport = mode === "client" ? new OutboundClient(options) : options;
    await expect(f.sendWith(transport, { ...f.ref, model: "alpha" })).rejects.toMatchObject({ code: "OUTBOUND_NETWORK_ERROR" });
    expect(JSON.parse(received)).toMatchObject({ model: "alpha" });
    expect((await f.call({ kind: "audit" })).rows).toMatchObject([{ requested_id: "alpha", returned_id: null }]);
    expect((await f.call({ kind: "alerts" })).rows).toEqual([]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

it.each(["client", "options"])("audits each runtime DNS refusal through %s", async mode => {
  const f = await fixture(undefined, undefined, "alpha");
  const fake = outboundFixture();
  fake.lookup.mockResolvedValue([{ family: 4, address: "127.0.0.1" }]);
  const options = { lookup: fake.lookup, httpsRequest: fake.request as unknown as typeof import("node:https").request };
  const transport = mode === "client" ? fake.client : options;
  await f.call({ kind: "pin", ...f.ref, model: "prior", effort: null });
  const operations = vi.spyOn(f.repo, "customAi");
  for (const [index, choice] of [{ model: "alpha" }, {}].entries()) {
    await expect(f.sendWith(transport, { ...f.ref, ...choice })).rejects.toMatchObject({
      statusCode: 422, code: "OUTBOUND_DESTINATION_DENIED",
    });
    const { pin } = await f.call({ kind: "settings", ...f.ref });
    if (choice.model) expect(pin).toMatchObject({ model_id: "alpha" });
    else expect(pin).toBeNull();
    const attempts = operations.mock.calls.map(([input]) => input.action).filter(action => action.kind === "attempt");
    expect(attempts).toHaveLength(index + 1);
    expect(attempts[index]).toMatchObject({ requested: "alpha", inputTokens: 0, outputTokens: 0 });
    const linked = f.repo.db.prepare("SELECT t.status,t.error_code FROM custom_ai_audit a " +
      "JOIN custom_ai_attempt_refs r ON a.audit_ref=r.audit_ref JOIN ai_attempts t ON t.id=r.attempt_id").all();
    expect(linked).toHaveLength(index + 1);
    for (const row of linked) expect(row).toEqual({ status: "failed", error_code: "OUTBOUND_DESTINATION_DENIED" });
    expect((await f.call({ kind: "audit" })).rows).toHaveLength(index + 1);
    expect(f.repo.db.prepare("SELECT spend_units FROM custom_ai_daily_spend").all()).toEqual([{ spend_units: "0" }]);
    expect(fake.lookup).toHaveBeenCalledTimes(index + 1);
    expect(fake.calls).toHaveLength(0);
  }
});

it("rejects a statically held host before pin mutation, audit or DNS", async () => {
  const f = await fixture("https://dashscope.aliyuncs.com", undefined, "alpha");
  const fake = outboundFixture();
  await f.call({ kind: "pin", ...f.ref, model: "prior", effort: null });
  const operations = vi.spyOn(f.repo, "customAi");
  for (const choice of [{ model: "alpha" }, {}]) {
    await expect(f.send(fake, { ...f.ref, ...choice })).rejects.toMatchObject({ statusCode: 422, code: "OUTBOUND_DESTINATION_DENIED" });
  }
  expect(operations.mock.calls.some(([{ action }]) => action.kind === "pin" || action.kind === "clearPin")).toBe(false);
  expect((await f.call({ kind: "settings", ...f.ref })).pin).toMatchObject({ model_id: "prior" });
  expect((await f.call({ kind: "audit" })).rows).toEqual([]);
  expect(fake.lookup).not.toHaveBeenCalled();
  expect(fake.calls).toHaveLength(0);
});

it.each(["openai-compatible", "anthropic-messages", "gemini-generate-content"])(
  "checks %s selection and serialized UTF-8 size before any mutation", async protocol => {
    const f = await fixture(undefined, protocol, "saved");
    const other = await f.call({ ...f.config, kind: "create", name: "Without consent" });
    await f.call({ ...f.ref, kind: "pin", model: "prior", effort: null });
    const operations = vi.spyOn(f.repo, "customAi");
    const fake = outboundFixture();
    const request = vi.spyOn(fake.client, "requestCustom");
    for (const choice of [{ model: "explicit" }, {}]) {
      await expect(f.sendWith(fake.client, { ...f.ref, ...choice, unexpected: true })).rejects.toMatchObject({ statusCode: 422 });
      await expect(f.sendWith(fake.client, { ...f.ref, ...choice, configRef: other.configRef })).rejects.toMatchObject({ statusCode: 403 });
      await expect(f.sendWith(fake.client, { ...f.ref, ...choice, revision: 2 })).rejects.toMatchObject({ code: "CONFIG_UNAVAILABLE" });
      f.context.state.site.brand = "\u754c".repeat(Math.ceil(OUTBOUND_MAX_BYTES / 3));
      await expect(f.sendWith(fake.client, { ...f.ref, ...choice })).rejects.toMatchObject({ statusCode: 413, code: "PROVIDER_BODY_TOO_LARGE" });
    }
    expect(operations.mock.calls.some(([{ action }]) => action.kind === "pin" || action.kind === "clearPin")).toBe(false);
    expect((await f.call({ ...f.ref, kind: "settings" })).pin).toMatchObject({ model_id: "prior" });
    expect((await f.call({ kind: "audit" })).rows).toEqual([]);
    expect(request).not.toHaveBeenCalled();
    expect(fake.calls).toHaveLength(0);
  });

it.each(["PROVIDER_HTTP_ERROR", "PROVIDER_TIMEOUT", "PROVIDER_IDENTITY_INVALID", "OUTPUT_SCHEMA_INVALID"])(
  "retains the committed pin or reset after %s", async code => {
    const f = await fixture(undefined, undefined, "saved");
    for (const choice of [{ model: "explicit" }, {}]) {
      const fake = outboundFixture({ status: code === "PROVIDER_HTTP_ERROR" ? 503 : 200,
        hang: code === "PROVIDER_TIMEOUT" ? "body" : undefined,
        chunks: [Buffer.from(code === "OUTPUT_SCHEMA_INVALID" ? '{"model":"saved"}' : '{}')] });
      if (code === "PROVIDER_TIMEOUT") vi.useFakeTimers();
      try {
        const failed = expect(f.send(fake, { ...f.ref, ...choice })).rejects.toMatchObject({ code });
        if (code === "PROVIDER_TIMEOUT") await vi.advanceTimersByTimeAsync(25_001);
        await failed;
      } finally { vi.useRealTimers(); }
      expect(fake.calls).toHaveLength(1);
      const { pin } = await f.call({ kind: "settings", ...f.ref });
      if (choice.model) expect(pin).toMatchObject({ model_id: choice.model });
      else expect(pin).toBeNull();
    }
  });

it("clears only the caller's selected tuple", async () => {
  const f = await fixture(undefined, undefined, "saved");
  const other = await f.repo.registerUserWithTenant({ email: "other@example.invalid", password: randomUUID(),
    displayName: "Other", tenantName: "Other" });
  const callOther = (action: Parameters<typeof f.call>[0]) =>
    f.repo.customAi({ tenantId: other.tenant.id, userId: other.user.id, action });
  await callOther({ kind: "policy", enabled: true, ceilingMicros: null, timezone: "UTC" });
  const local = { name: "Other", protocol: "openai-compatible", baseUrl: "http://localhost", apiKey: null };
  const created = await callOther({ kind: "create", ...local });
  const otherRef = { configRef: String(created.configRef), revision: 2 };
  await callOther({ kind: "edit", ...local, ...otherRef, revision: 1, name: "Revised" });
  await callOther({ kind: "pin", ...otherRef, model: "other", effort: null });
  const sibling = await f.call({ ...f.config, kind: "create", name: "Sibling" });
  const siblingRef = { configRef: String(sibling.configRef), revision: 1 };
  await f.call({ kind: "pin", ...siblingRef, model: "sibling", effort: null });
  f.repo.db.prepare("INSERT INTO ai_model_preferences (tenant_id,user_id,provider,region,model_id,display_name) VALUES (?,?,?,?,?,?)")
    .run(f.actor.tenantId, f.actor.userId, "openai", "global", "official", "Official");
  const wire = { model: "saved", choices: [{ message: { content: '{"content":"Copy"}' } }] };
  const fake = outboundFixture({ chunks: [Buffer.from(JSON.stringify(wire))] });
  await f.send(fake, { ...f.ref, reasoningEffort: "high" });
  expect((await f.call({ kind: "settings", ...f.ref })).pin).toMatchObject({ model_id: "saved", reasoning_effort: "high" });
  await f.send(fake, f.ref);
  expect((await f.call({ kind: "settings", ...f.ref })).pin).toBeNull();
  expect((await f.call({ kind: "settings", ...siblingRef })).pin).toMatchObject({ model_id: "sibling" });
  expect((await callOther({ kind: "settings", ...otherRef })).pin).toMatchObject({ model_id: "other" });
  expect(f.repo.db.prepare("SELECT model_id FROM ai_model_preferences").all()).toEqual([{ model_id: "official" }]);
});
