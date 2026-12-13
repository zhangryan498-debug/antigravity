import { randomUUID } from "node:crypto";
import type { request } from "node:https";
import { expect, it, vi } from "vitest";
import { SqliteRepository } from "../src/db/repository.js";
import { CustomTestAction } from "../src/modules/ai/acceptance.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

it.each([
  ["malformed JSON", "not JSON", "json_parse"],
  ["wrong content", '{"ok":false}', "ok_field_mismatch"],
])("retains restricted Test failure detail for %s until expiry", async (_name, content, failedCheck) => {
  const repo = new SqliteRepository();
  try {
    const owner = await repo.registerUserWithTenant({ email: "owner@audit-fixture.invalid", password: randomUUID(), displayName: "Owner", tenantName: "Fixture" });
    const actor = { tenantId: owner.tenant.id, userId: owner.user.id };
    const keys = { activeVersion: "1", keys: { "1": randomUUID() } };
    const call = (action: Parameters<typeof repo.customAi>[0]["action"]) => repo.customAi({ ...actor, action }, keys);
    await call({ kind: "policy", enabled: true, ceilingMicros: null, timezone: "UTC" });
    const configRef = String((await call({ kind: "create", name: "Fixture", protocol: "openai-compatible", baseUrl: "https://gateway.example", apiKey: randomUUID() })).configRef);
    const body = { model: "alpha", choices: [{ message: { content } }] };
    const fake = outboundFixture({ chunks: [Buffer.from(_name === "malformed JSON" ? content : JSON.stringify(body))] });
    const native = ((...args: Parameters<typeof fake.request>) => {
      const req = fake.request(...args);
      queueMicrotask(() => req.emit("finish"));
      return req;
    }) as typeof request;
    const service = new CustomTestAction(repo, { lookup: fake.lookup, httpsRequest: native, httpRequest: native });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    await expect(service.run(actor, { configRef, revision: 1, model: "alpha", confirmed: true }, keys))
      .rejects.toMatchObject({ code: "TEST_RESPONSE_INVALID", failedCheck });
    const audit = await call({ kind: "audit" });
    expect(audit.rows).toHaveLength(1);
    expect.soft(audit.rows[0]).toMatchObject({ config_ref: configRef, endpoint_origin: "https://gateway.example", failed_check: failedCheck });
    const ref = String(audit.rows[0].audit_ref);
    const attempt = repo.db.prepare(`SELECT a.status, a.reason, a.error_code, r.audit_ref FROM ai_attempts a
      JOIN custom_ai_attempt_refs r ON r.attempt_id = a.id WHERE r.audit_ref = ?`).get(ref);
    expect.soft(attempt).toMatchObject({ status: "failed", reason: failedCheck, error_code: "TEST_RESPONSE_INVALID", audit_ref: ref });
    vi.setSystemTime(new Date("2026-03-31T23:59:59.999Z"));
    expect.soft((await call({ kind: "audit" })).rows).toHaveLength(1);
    vi.setSystemTime(new Date("2026-04-01T00:00:00.000Z"));
    expect((await call({ kind: "audit" })).rows).toEqual([]);
  } finally {
    vi.useRealTimers();
    await repo.close();
  }
});

