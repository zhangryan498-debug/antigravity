import { EventEmitter } from "node:events";
import type { ClientRequest } from "node:http";
import { randomUUID } from "node:crypto";
import type { request } from "node:https";
import { afterEach, expect, it, vi } from "vitest";
import { SqliteRepository } from "../src/db/repository.js";
import { CustomTestAction } from "../src/modules/ai/acceptance.js";
import { customTestFailureSchema, customTestResponseSchema, type CustomProtocol } from "../src/contracts.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

const repos: SqliteRepository[] = [];
afterEach(async () => {
  vi.useRealTimers();
  while (repos.length) await repos.pop()!.close();
});
const ok = '{"ok":true}';
function reply(protocol: CustomProtocol, model: unknown = "alpha", content = ok, usage?: unknown) {
  if (protocol === "anthropic-messages") return { model, content: [{ type: "text", text: content }], usage };
  if (protocol === "gemini-generate-content") return { modelVersion: model,
    candidates: [{ content: { parts: [{ text: content }] } }], usageMetadata: usage };
  return { model, choices: [{ message: { content } }], usage };
}

async function setup(protocol: CustomProtocol = "openai-compatible", host = "https://gateway.example", keyless = false) {
  const repo = new SqliteRepository();
  repos.push(repo);
  const owner = await repo.registerUserWithTenant({ email: "owner@fixture.invalid", password: randomUUID(), displayName: "Owner", tenantName: "Fixture" });
  const actor = { tenantId: owner.tenant.id, userId: owner.user.id };
  const keys = { activeVersion: "1", keys: { "1": randomUUID() } };
  const call = (action: Parameters<typeof repo.customAi>[0]["action"]) => repo.customAi({ ...actor, action }, keys);
  const policy = { kind: "policy", enabled: true, timezone: "UTC", ceilingMicros: null } as const;
  await call(policy);
  const config = { protocol, name: "Gateway", baseUrl: host, apiKey: keyless ? null : randomUUID() };
  const create = async () => String((await call({ ...config, kind: "create" })).configRef);
  const ref = { configRef: await create(), revision: 1 };
  const selection = { ...ref, model: "alpha", confirmed: true };
  const chunks = [Buffer.from(JSON.stringify(reply(protocol)))];
  const payload: Parameters<typeof outboundFixture>[0] = { chunks };
  const fake = outboundFixture(payload);
  // Model a flushed request even when the upstream never responds.
  const native = vi.fn((...args: Parameters<typeof fake.request>) => {
    const req = fake.request(...args);
    queueMicrotask(() => req.emit("finish"));
    return req;
  });
  let now = Date.now();
  const service = new CustomTestAction(repo, { lookup: fake.lookup, httpsRequest: native as unknown as typeof request, httpRequest: native as unknown as typeof request,
    allowCustomLoopback: keyless }, () => now);
  const send = (input: unknown = selection) => service.run(actor, input, keys, { allowLoopback: keyless });
  const set = (v: unknown) => { chunks[0] = Buffer.from(JSON.stringify(v)); };
  return { repo, actor, keys, call, config, policy, ref, create, selection, fake, native, service, send, set, payload,
    advance: (ms: number) => { now += ms; } };
}

it.each(["openai-compatible", "anthropic-messages", "gemini-generate-content"] as const)("sends one minimal %s Test", async protocol => {
  const f = await setup(protocol);
  expect(await f.send()).toMatchObject({ testPassed: true, identityStatus: "verified", spendCalculated: false });
  expect(f.fake.calls.length).toBe(1);
  const { options, body } = f.fake.calls[0];
  const headers = options.headers as Record<string, string>;
  const auth = Object.keys(headers).filter(k => /authorization|api-key/i.test(k));
  expect(auth).toHaveLength(1);
  expect(headers["Accept-Encoding"]).toBe("identity");
  expect(options.method).toBe("POST");
  const text = 'Reply with {"ok":true}.';
  expect(JSON.parse(body!)).toEqual(protocol === "gemini-generate-content"
    ? { contents: [{ role: "user", parts: [{ text }] }], generationConfig: { maxOutputTokens: 16, responseMimeType: "application/json" } }
    : { model: "alpha", messages: [{ role: "user", content: text }], max_tokens: 16 });
});

it("accepts explicit keyless loopback and a saved default", async () => {
  const f = await setup("openai-compatible", "http://127.0.0.1", true);
  await f.call({ ...f.config, ...f.ref, kind: "edit", defaultModelId: "alpha" });
  await f.send({ ...f.ref, revision: 2, confirmed: true });
  expect(Object.keys(f.fake.calls[0].options.headers! as object).filter(k => /authorization|api-key/i.test(k))).toEqual([]);
});

it("rejects unconfirmed, foreign, stale, missing-model, disabled and held selections before DNS", async () => {
  const f = await setup();
  await expect(f.send({ ...f.selection, confirmed: false })).rejects.toThrow();
  await expect(f.service.run({ ...f.actor, userId: "foreign" }, f.selection, f.keys)).rejects.toThrow();
  await expect(f.send({ ...f.selection, revision: 2 })).rejects.toThrow("CONFIG_UNAVAILABLE");
  await expect(f.send({ ...f.selection, model: undefined })).rejects.toThrow("VALIDATION_FAILED");
  await f.call({ ...f.policy, enabled: false });
  await expect(f.send()).rejects.toThrow("PERMISSION_DENIED");
  expect(f.fake.lookup).toHaveBeenCalledTimes(0);
  expect(f.fake.calls).toHaveLength(0);
  const held = await setup("openai-compatible", "https://dashscope-intl.aliyuncs.com");
  await expect(held.send()).rejects.toThrow("OUTBOUND_DESTINATION_DENIED");
  expect(held.fake.lookup).toHaveBeenCalledTimes(0);
});

it("charges the Test allowance only after send, one at a time, per config and rolling hour", async () => {
  const f = await setup();
  for (let i = 0; i < 11; i++) {
    f.fake.lookup.mockResolvedValueOnce([{ address: "10.0.0.1", family: 4 }]);
    await expect(f.send()).rejects.toMatchObject({ code: "OUTBOUND_DESTINATION_DENIED" });
  }
  expect(f.fake.calls.length).toBe(0);
  let release!: () => void;
  const entered = Promise.withResolvers<void>();
  f.fake.lookup.mockImplementationOnce(async () => {
    entered.resolve();
    await new Promise<void>(r => { release = r; });
    return [{ address: "93.184.216.34", family: 4 }];
  });
  const active = f.send();
  await entered.promise;
  await expect(f.send()).rejects.toMatchObject({ statusCode: 429, code: "TEST_RATE_LIMITED", retryable: true });
  expect(f.fake.calls).toHaveLength(0);
  release();
  await active;
  for (let i = 1; i < 10; i++) await f.send();
  await expect(f.send()).rejects.toThrow("TEST_RATE_LIMITED");
  expect(f.fake.calls).toHaveLength(10);
  await f.send({ ...f.selection, configRef: await f.create() });
  f.advance(3_600_000);
  await f.send();
  expect(f.fake.calls).toHaveLength(12);
});

it("records both identities, applies entered prices and expires the last result by time or revision", async () => {
  const f = await setup();
  const price = { kind: "price", ...f.ref, model: "alpha", input: 1, output: 2 } as const;
  await f.call(price);
  f.set(reply("openai-compatible", "beta", '{"ok":true,"extra":0}', { prompt_tokens: 3, completion_tokens: 4 }));
  const result = await f.send();
  expect(result).toMatchObject({ identityStatus: "unverified_model_identity", costUsd: 0.000011, returnedModel: "beta" });
  expect((await f.call({ kind: "audit" })).rows).toEqual(expect.arrayContaining([expect.objectContaining({
    requested_id: "alpha", returned_id: "beta", identity_status: "unverified model identity" })]));
  await f.call({ ...price, input: 2 });
  await f.call({ ...f.config, ...f.ref, kind: "edit", apiKey: undefined, presetModels: ["new"] });
  const last = (revision = 1) => f.service.lastResult(f.actor, f.ref.configRef, revision);
  f.advance(24 * 3_600_000 - 1);
  expect(await last()).toEqual(result);
  f.advance(1);
  expect(await last()).toBeNull();
  await f.send();
  await f.call({ ...f.config, ...f.ref, kind: "edit", apiKey: undefined, name: "Renamed" });
  expect(await last(2)).toBeNull();
});

it("keeps unpriced, absent and malformed counts distinct from confirmed zero", async () => {
  const f = await setup();
  for (const [usage, status] of [[{ prompt_tokens: 1, completion_tokens: 1 }, "returned"], [undefined, "absent"],
    ...[{ prompt_tokens: 1 }, { prompt_tokens: -1 }, { prompt_tokens: 0.5 }, { prompt_tokens: "1" }]
      .map((v,i) => [i ? { ...v, completion_tokens: 1 } : v, "malformed_usage"])]) {
    f.set(reply("openai-compatible", "alpha", ok, usage));
    const result = await f.send();
    expect(result).toMatchObject({ usageStatus: status, spendCalculated: false });
    expect(result).not.toHaveProperty("costUsd");
  }
});

it("rejects missing or blank identities, and exposes only bounded failed checks", async () => {
  const f = await setup();
  for (const identity of [null, "", "  "]) {
    f.set({ ...reply("openai-compatible"), model: identity ?? undefined });
    await expect(f.send()).rejects.toMatchObject({ code: "PROVIDER_IDENTITY_INVALID", statusCode: 502, retryable: false });
  }
  for (const [text, failedCheck] of [["private raw text", "json_parse"], ['{"ok":false}', "ok_field_mismatch"]]) {
    f.set(reply("openai-compatible", "alpha", text));
    await expect(f.send()).rejects.toMatchObject({ code: "TEST_RESPONSE_INVALID", statusCode: 502, retryable: false, failedCheck });
    expect(JSON.stringify(await f.service.lastResult(f.actor, f.ref.configRef, 1))).not.toContain(text);
  }
  expect(customTestFailureSchema.safeParse({ code: "TEST_RESPONSE_INVALID", retryable: false, failedCheck: "arbitrary" }).success).toBe(false);
  f.set(reply("openai-compatible"));
  expect(customTestResponseSchema.safeParse({ ...(await f.send()), raw: "text" }).success).toBe(false);
});

it("times out at 15 seconds with ambiguous billing and one upstream call", async () => {
  const f = await setup();
  await f.call({ ...f.policy, ceilingMicros: 10 });
  await f.call({ kind: "price", ...f.ref, model: "alpha", input: 1, output: 2 });
  const writes = vi.spyOn(f.repo, "customAi");
  f.payload.hang = "headers";
  vi.useFakeTimers();
  const pending = expect(f.send()).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT", statusCode: 504 });
  await vi.advanceTimersByTimeAsync(14_999);
  expect(f.fake.calls).toHaveLength(1);
  expect(f.fake.calls[0].destroyed).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await pending;
  expect(f.fake.calls).toHaveLength(1);
  expect(await f.service.lastResult(f.actor, f.ref.configRef, 1)).toEqual({ testPassed: false, code: "PROVIDER_TIMEOUT", billing: "unknown" });
  expect(writes.mock.calls.map(([input]) => input.action)).toContainEqual(expect.objectContaining({
    kind: "attempt", status: "failed", errorCode: "PROVIDER_TIMEOUT", inputTokens: null, outputTokens: null }));
  expect((await f.call({ kind: "alerts" })).rows).toEqual([]);
});

it("enforces the transport body caps for Test with zero sends on oversized input", async () => {
  const f = outboundFixture({ headers: { "content-length": String(6 * 1024 * 1024 + 1) } });
  const request = { baseUrl: "https://gateway.example", protocol: "openai-compatible", path: "chat/completions",
    action: "test", apiKey: randomUUID() } as const;
  await expect(f.client.requestCustom({ ...request, body: "x".repeat(6 * 1024 * 1024 + 1) }))
    .rejects.toMatchObject({ statusCode: 413, code: "PROVIDER_BODY_TOO_LARGE" });
  expect(f.lookup).toHaveBeenCalledTimes(0);
  expect(f.calls).toHaveLength(0);
  await expect(f.client.requestCustom({ ...request, body: "{}" }))
    .rejects.toMatchObject({ statusCode: 502, code: "PROVIDER_BODY_TOO_LARGE" });
});

it("keeps the restricted audit visible for 90 days, without preference or suggestion writes", async () => {
  const f = await setup();
  vi.useFakeTimers({ toFake: ["Date"] });
  const now = Date.now();
  const observed = vi.spyOn(f.repo, "customAi");
  await f.send();
  expect(observed.mock.calls.map(([input]) => input.action.kind)).toEqual(["settings", "resolve", "attempt"]);
  await f.call({ kind: "list" });
  await f.call({ ...f.ref, kind: "revoke" });
  expect(f.fake.calls).toHaveLength(1);
  vi.setSystemTime(now + 90 * 86400000 - 1);
  expect((await f.call({ kind: "audit" })).rows).toEqual(expect.arrayContaining([expect.objectContaining({ requested_id: "alpha" })]));
  vi.setSystemTime(now + 90 * 86400000);
  expect((await f.call({ kind: "audit" })).rows).toEqual([]);
});

it.each(["dns-policy", "tls"] as const)("audits %s failure before flush without consuming an allowance", async fault => {
  const f = await setup();
  await f.send();
  const writes = vi.spyOn(f.repo, "customAi");
  const code = fault === "dns-policy" ? "OUTBOUND_DESTINATION_DENIED" : "OUTBOUND_NETWORK_ERROR";
  if (fault === "dns-policy") {
    f.fake.lookup.mockResolvedValueOnce([{ address: "10.0.0.1", family: 4 }]);
  } else {
    f.native.mockImplementationOnce(() => {
      const req = new EventEmitter() as ClientRequest;
      req.end = (() => {
        queueMicrotask(() => req.emit("error", new Error("TLS connection failed")));
        return req;
      }) as ClientRequest["end"];
      return req;
    });
  }
  await expect(f.send()).rejects.toMatchObject({ code, retryable: fault === "tls" });
  expect(writes.mock.calls.map(([input]) => input.action)).toContainEqual(expect.objectContaining({
    kind: "attempt", status: "failed", errorCode: code, inputTokens: fault === "dns-policy" ? 0 : null,
    outputTokens: fault === "dns-policy" ? 0 : null }));
  expect((await f.call({ kind: "audit" })).rows).toHaveLength(2);
  expect(await f.service.lastResult(f.actor, f.ref.configRef, 1)).toEqual({ testPassed: false, code });
  for (let i = 1; i < 10; i++) await f.send();
  await expect(f.send()).rejects.toThrow("TEST_RATE_LIMITED");
  expect(f.fake.calls).toHaveLength(10);
});
