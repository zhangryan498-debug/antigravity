import { randomUUID } from "node:crypto";
import type { request } from "node:https";
import { CustomTestAction } from "../src/modules/ai/acceptance.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";
import { afterEach, expect, it, vi } from "vitest";
import { SqliteRepository } from "../src/db/repository.js";

const repositories: SqliteRepository[] = [];
afterEach(async () => { while (repositories.length) await repositories.pop()!.close(); });

async function fixture() {
  const repo = new SqliteRepository();
  repositories.push(repo);
  const owner = await repo.registerUserWithTenant({ email: "settlement@fixture.invalid", password: randomUUID(), displayName: "Owner", tenantName: "Fixture" });
  const actor = { tenantId: owner.tenant.id, userId: owner.user.id };
  const keys = { activeVersion: "1", keys: { "1": randomUUID() } };
  type Action = Parameters<typeof repo.customAi>[0]["action"];
  // Exercise runtime input validation, including deliberately malformed combinations.
  const call = (action: object) => repo.customAi({ ...actor, action: action as Action }, keys);
  await call({ kind: "policy", enabled: true, timezone: "UTC", ceilingMicros: 10 });
  const configRef = String((await call({ kind: "create", name: "Fixture", protocol: "openai-compatible", baseUrl: "https://gateway.example/v1", apiKey: randomUUID() })).configRef);
  await call({ kind: "price", configRef, revision: 1, model: "alpha", input: 1, output: 2 });
  const authorize = () => call({ kind: "resolve", configRef, revision: 1, testModel: "alpha" });
  const settle = (token: unknown, extra: object = {}) => call({ kind: "attempt", configRef, revision: 1, requested: "alpha", token, returned: "alpha", status: "succeeded", inputTokens: 3, outputTokens: 4, ...extra });
  return { repo, actor, keys, call, configRef, authorize, settle };
}

it("settles the original authorization after editing and repricing", async () => {
  const f = await fixture();
  const { token } = await f.authorize();
  expect(token).toBeTruthy();
  await f.call({ kind: "edit", configRef: f.configRef, revision: 1, name: "Changed", protocol: "anthropic-messages", baseUrl: "https://changed.example/v1", apiKey: randomUUID() });
  await f.call({ kind: "price", configRef: f.configRef, revision: 2, model: "alpha", input: 100, output: 100 });
  const result = await f.settle(token);
  expect(result).toMatchObject({ spendMicros: 11 });
  const audit = await f.call({ kind: "audit" });
  expect(audit.rows).toEqual([expect.objectContaining({ config_ref: f.configRef, endpoint_origin: "https://gateway.example", requested_id: "alpha", returned_id: "alpha" })]);
  expect(f.repo.db.prepare("SELECT revision FROM custom_ai_audit WHERE audit_ref=?").get(String(result.auditRef))).toMatchObject({ revision: 1 });
  expect(f.repo.db.prepare("SELECT * FROM custom_ai_attempt_refs WHERE audit_ref=?").all(String(result.auditRef))).toHaveLength(1);
  expect((await f.call({ kind: "alerts" })).rows).toMatchObject([{ threshold: 80, total_usd_micros: 11 }, { threshold: 100, total_usd_micros: 11 }]);
  expect(f.repo.db.prepare("SELECT * FROM custom_ai_daily_spend").all()).toHaveLength(1);
});

it.each(["forged", "replayed", "released"])("rejects %s settlement tokens", async mode => {
  const f = await fixture();
  const { token } = await f.authorize();
  expect(token).toBeTruthy();
  if (mode === "replayed") await f.settle(token);
  if (mode === "released") await f.call({ kind: "releaseTest", token });
  await expect(f.settle(mode === "forged" ? randomUUID() : token)).rejects.toThrow();
});

it.each([
  { status: "succeeded", errorCode: "TEST_RESPONSE_INVALID", failedCheck: "json_parse" },
  { status: "failed", errorCode: "TEST_RESPONSE_INVALID", failedCheck: "unknown" },
  { status: "failed", errorCode: "PROVIDER_IDENTITY_INVALID", failedCheck: "json_parse" },
  { status: "failed", errorCode: "TEST_RESPONSE_INVALID", failedCheck: null },
  { status: "failed", errorCode: null, failedCheck: "json_parse" },
  { status: "failed", failedCheck: "ok_field_mismatch" },
])("rejects invalid Test failure combinations %#", async outcome => {
  const f = await fixture();
  const { token } = await f.authorize();
  expect(token).toBeTruthy();
  await expect(f.settle(token, outcome)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
});

it.each([
  { errorCode: "TEST_RESPONSE_INVALID" },
  { errorCode: "OUTPUT_SCHEMA_INVALID", failedCheck: "json_parse" },
])("rejects Test-only detail on generation attempts %#", async detail => {
  const f = await fixture();
  await expect(f.call({ kind: "attempt", configRef: f.configRef, revision: 1, requested: "alpha", returned: "alpha", status: "failed", inputTokens: null, outputTokens: null, ...detail })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
});

it.each(["revoke", "remove member", "disable", "price", "edit"])("settles an in-flight Test after %s", async change => {
  const f = await fixture();
  const raw = {model:"alpha", choices:[{message:{content:'{"ok":true}'}}], usage:{prompt_tokens:3,completion_tokens:4}};
  const fake = outboundFixture({chunks:[Buffer.from(JSON.stringify(raw))]});
  let resume!: () => void;
  let started!: () => void;
  const sent = new Promise<void>(resolve => { started = resolve; });
  const native = (options: Parameters<typeof fake.request>[0], callback: Parameters<typeof fake.request>[1]) => {
    const req = fake.request(options, response => { resume = () => callback(response); started(); });
    queueMicrotask(() => req.emit("finish"));
    return req;
  };
  const service = new CustomTestAction(f.repo, {lookup:fake.lookup, httpsRequest:native as unknown as typeof request});
  const ref = {configRef:f.configRef, revision:1};
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(new Date("2026-01-01T01:00:00Z"));
  try {
    const pending = service.run(f.actor, {...ref, model:"alpha",confirmed:true}, f.keys);
    await sent;
    await f.call({ kind:"policy",enabled:change !== "disable",ceilingMicros:1000,timezone:"America/Denver" });
    if (change === "remove member") f.repo.db.prepare("DELETE FROM memberships WHERE tenant_id=? AND user_id=?").run(f.actor.tenantId,f.actor.userId);
    if (change === "revoke") await f.call({kind:"revoke",...ref});
    if (change === "price") await f.call({kind:"price",...ref,model:"alpha",input:99,output:99});
    if (change === "edit") await f.call({kind:"edit",...ref,name:"New",baseUrl:"https://new.example",protocol:"anthropic-messages",apiKey:randomUUID()});
    resume();
    await expect(pending).resolves.toMatchObject({testPassed:true,costUsd:0.000011});
    const row = f.repo.db.prepare(`SELECT a.config_ref,a.revision,a.endpoint_origin,t.provider,t.model,t.status
      FROM custom_ai_audit a JOIN custom_ai_attempt_refs r ON r.audit_ref=a.audit_ref
      JOIN ai_attempts t ON t.id=r.attempt_id`).all();
    expect(row).toEqual([{config_ref:f.configRef,revision:1,endpoint_origin:"https://gateway.example",
      provider:"custom:openai-compatible",model:"custom",status:"succeeded"}]);
    expect(f.repo.db.prepare("SELECT local_day,user_id FROM custom_ai_daily_spend").all()).toEqual([{local_day:"2026-01-01",user_id:f.actor.userId}]);
    expect(f.repo.db.prepare("SELECT threshold,total_usd_micros FROM custom_ai_threshold_alerts ORDER BY threshold").all())
      .toEqual([{threshold:80,total_usd_micros:11},{threshold:100,total_usd_micros:11}]);
    if (change === "edit") expect(await service.lastResult(f.actor,f.configRef,2)).toBeNull();
  } finally { vi.useRealTimers(); }
});

it("rejects a foreign settlement without consuming the owner's token", async () => {
  const f = await fixture();
  const {token} = await f.authorize();
  const action = {kind:"attempt",configRef:f.configRef,revision:1,requested:"alpha",returned:"alpha",
    token:String(token),inputTokens:3,outputTokens:4} as const;
  for (const foreign of [{...f.actor,userId:randomUUID()},{...f.actor,tenantId:randomUUID()}]) {
    await expect(f.repo.customAi({...foreign,action})).rejects.toMatchObject({code:"VALIDATION_FAILED"});
  }
  const results = await Promise.allSettled([f.settle(token),f.settle(token)]);
  expect(results.map(result => result.status).sort()).toEqual(["fulfilled","rejected"]);
  expect(f.repo.db.prepare("SELECT id FROM ai_attempts").all()).toHaveLength(1);
});

it.each(["missing", "malformed", "unpriced", "timeout"])("leaves %s settlement uncounted", async condition => {
  const f = await fixture();
  if (condition === "unpriced") await f.call({kind:"price",configRef:f.configRef,revision:1,model:"alpha",input:null,output:null});
  const {token} = await f.authorize();
  const extra = condition === "timeout" ? {status:"failed",errorCode:"PROVIDER_TIMEOUT"} :
    condition === "missing" ? {inputTokens:null} : condition === "malformed" ? {outputTokens:-1} : {};
  expect(await f.settle(token,extra)).toMatchObject({spendMicros:null});
  expect(f.repo.db.prepare("SELECT * FROM custom_ai_daily_spend").all()).toEqual([]);
  const audit = await f.call({kind:"audit"});
  expect(Object.keys(audit.rows[0]).sort()).toEqual(["audit_ref","config_ref","endpoint_origin","identity_status","requested_id","returned_id"]);
});

it.each(["viewer", "inactive"])("rechecks %s membership at Test authorization", async state => {
  const f = await fixture();
  if (state === "viewer") f.repo.db.prepare("UPDATE memberships SET role='viewer' WHERE user_id=?").run(f.actor.userId);
  else f.repo.db.prepare("DELETE FROM memberships WHERE user_id=?").run(f.actor.userId);
  await expect(f.authorize()).rejects.toMatchObject({code:"PERMISSION_DENIED"});
});

it.each([
  [256, true], [257, true], [257, false],
] as const)("settles a %i-character returned ID after revoke (ok=%s)", async (length, ok) => {
  const f = await fixture();
  const returned = "x".repeat(length);
  const raw = { model: returned, choices: [{ message: { content: JSON.stringify({ok}) } }], usage: { prompt_tokens: 3, completion_tokens: 4 } };
  const fake = outboundFixture({ chunks: [Buffer.from(JSON.stringify(raw))] });
  let resume!: () => void;
  let started!: () => void;
  const sent = new Promise<void>(resolve => { started = resolve; });
  const native = (options: Parameters<typeof fake.request>[0], callback: Parameters<typeof fake.request>[1]) => {
    const req = fake.request(options, response => { resume = () => callback(response); started(); });
    queueMicrotask(() => req.emit("finish"));
    return req;
  };
  const service = new CustomTestAction(f.repo, { lookup: fake.lookup, httpsRequest: native as unknown as typeof request });
  const ref = { configRef: f.configRef, revision: 1 };
  const pending = service.run(f.actor, { ...ref, model: "alpha", confirmed: true }, f.keys);
  const outcome = pending.then(value => ({ value }), error => ({ error }));
  await sent;
  await f.call({ kind: "revoke", ...ref });
  resume();
  const result = await outcome;
  if (ok) expect.soft(result).toMatchObject({ value: { testPassed: true, returnedModel: returned, identityStatus: "unverified_model_identity", costUsd: 0.000011 } });
  else expect.soft(result).toMatchObject({ error: { code: "TEST_RESPONSE_INVALID", failedCheck: "ok_field_mismatch" } });
  const audit = f.repo.db.prepare("SELECT a.revision, a.requested_id, a.returned_id FROM custom_ai_audit a JOIN custom_ai_attempt_refs r ON r.audit_ref=a.audit_ref").all();
  expect.soft(audit).toEqual([{ revision: 1, requested_id: "alpha", returned_id: returned }]);
  const attempts = f.repo.db.prepare("SELECT * FROM ai_attempts").all();
  expect.soft(attempts).toHaveLength(1);
  expect.soft(JSON.stringify(attempts)).not.toContain(returned);
  expect.soft(JSON.stringify(attempts)).not.toContain("alpha");
  expect.soft(f.repo.db.prepare("SELECT * FROM custom_ai_attempt_refs").all()).toHaveLength(1);
  const spend = f.repo.db.prepare("SELECT * FROM custom_ai_daily_spend").all();
  expect.soft(spend).toHaveLength(1);
  if (spend.length === 1) expect.soft(Number(`${(spend[0] as { spend_units: string }).spend_units}e-324`)).toBe(11);
  expect.soft(f.repo.db.prepare("SELECT threshold,total_usd_micros FROM custom_ai_threshold_alerts ORDER BY threshold").all())
    .toEqual([{ threshold: 80, total_usd_micros: 11 }, { threshold: 100, total_usd_micros: 11 }]);
});

it("keeps generation returned and requested ID length guards", async () => {
  const f = await fixture();
  const attempt = { kind: "attempt", configRef: f.configRef, revision: 1, requested: "alpha", returned: "x".repeat(256), status: "succeeded", inputTokens: 3, outputTokens: 4 };
  await expect(f.call(attempt)).resolves.toBeDefined();
  await expect(f.call({ ...attempt, returned: "x".repeat(257) })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  await expect(f.call({ ...attempt, requested: "x".repeat(257), returned: "alpha" })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  await expect(f.call({ kind: "resolve", configRef: f.configRef, revision: 1, testModel: "x".repeat(257) })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
});
