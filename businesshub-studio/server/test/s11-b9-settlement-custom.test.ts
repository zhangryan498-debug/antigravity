import { randomUUID } from "node:crypto";
import { afterEach, expect, it } from "vitest";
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
  // The proposed actions are deliberately exercised against the pre-implementation baseline.
  const call = (action: object) => repo.customAi({ ...actor, action: action as Action }, keys);
  await call({ kind: "policy", enabled: true, timezone: "UTC", ceilingMicros: 10 });
  const configRef = String((await call({ kind: "create", name: "Fixture", protocol: "openai-compatible", baseUrl: "https://gateway.example/v1", apiKey: randomUUID() })).configRef);
  await call({ kind: "price", configRef, revision: 1, model: "alpha", input: 1, output: 2 });
  const authorize = () => call({ kind: "authorizeTest", configRef, revision: 1, requested: "alpha" });
  const settle = (token: unknown, extra: object = {}) => call({ kind: "settleTest", token, returned: "alpha", status: "succeeded", inputTokens: 3, outputTokens: 4, ...extra });
  return { repo, actor, call, configRef, authorize, settle };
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
