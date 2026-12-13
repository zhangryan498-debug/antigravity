import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { SqliteRepository } from "../src/db/repository.js";
import { privateSettings } from "../src/modules/ai/settings.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

it.each(["success", "malformed", "empty", "revoke", "delete", "remove"] as const)(
  "commits candidate only after successful discovery (%s)", async outcome => {
    const repo = new SqliteRepository();
    const keys = {activeVersion: "1", keys: {"1": randomUUID()}};
    try {
      const user = await repo.registerUserWithTenant({email: "user@fixture.invalid", password: "fixture-pass",
        displayName: "User", tenantName: "Tenant"});
      const actor = {tenantId: user.tenant.id, userId: user.user.id};
      await repo.customAi({...actor, action: {kind: "policy", enabled: true, timezone: "UTC", ceilingMicros: null}});
      const wire = outboundFixture({chunks: [Buffer.from('{"data":[{"id":"one"}]}')]});
      const call = (method: string, target?: {configRef: string; revision: number}, body?: unknown) =>
        privateSettings(repo, actor.tenantId, actor.userId, method, target, body, wire.client, keys);
      const created = await call("POST", undefined, {configName: "Fixture", baseUrl: "https://models.example.com", apiKey: "old"});
      const target = {configRef: String(created?.configRef), revision: 1};
      const resolve = (revision: number) => repo.customAi({...actor, action: {kind: "resolve", ...target, revision}}, keys);
      await call("GET", target);
      await call("PATCH", target, {presetModels: ["one", "manual"]});
      await call("PATCH", target, {price: {model: "one", inputUsdPerMillion: 0, outputUsdPerMillion: null}});
      expect(wire.calls).toHaveLength(1);
      const began = Promise.withResolvers<void>();
      const response = Promise.withResolvers<Response>();
      vi.spyOn(wire.client, "requestCustom").mockImplementationOnce(async () => {
        began.resolve();
        return response.promise;
      });
      const replacement = call("PATCH", target, {apiKey: "candidate"});
      await began.promise;
      expect((await resolve(1)).apiKey).toBe("old");
      // A queued item resolves its pinned revision at dispatch time.
      const send = vi.fn();
      const queued = async () => send((await resolve(1)).apiKey);
      if (outcome === "remove") await repo.removeMembership(actor.tenantId, actor.userId);
      if (outcome === "delete") await call("DELETE", target);
      if (outcome === "revoke") await repo.customAi({...actor, action: {kind: "revoke", ...target}});
      response.resolve(Response.json(outcome === "empty" ? {data: []} : outcome === "malformed" ? {} : {data: [{id:"two"}]}));
      if (outcome === "success") {
        await expect(replacement).resolves.toMatchObject({revision: 2});
        expect((await resolve(2)).apiKey).toBe("candidate");
        await expect(queued()).rejects.toThrow();
      } else if (outcome === "malformed" || outcome === "empty") {
        await expect(replacement).rejects.toThrow(outcome === "empty" ? "PROVIDER_MODEL_LIST_EMPTY" : "PROVIDER_MODEL_LIST_INVALID");
        await queued();
        expect(send).toHaveBeenCalledWith("old");
      } else {
        await expect(replacement).rejects.toThrow();
        await expect(queued()).rejects.toThrow();
        expect(repo.db.prepare("SELECT count(*) AS n FROM custom_ai_configs").get()?.n).toBe(0);
      }
      expect(send).toHaveBeenCalledTimes(outcome === "empty" || outcome === "malformed" ? 1 : 0);
    } finally { await repo.close(); }
  });

it("enforces opt-in and keeps held settings offline until a newly credentialed destination connects", async () => {
  const repo = new SqliteRepository();
  try {
    const owner = await repo.registerUserWithTenant({email: "held@fixture.invalid", password: "fixture-pass",
      displayName: "Owner", tenantName: "Held"});
    const {tenant, user} = owner;
    const keys = {activeVersion: "1", keys: {"1": randomUUID()}};
    const wire = outboundFixture({chunks: [Buffer.from('{"data":[{"id":"fresh"}]}')]});
    const call = (method: string, target?: {configRef: string; revision: number}, body?: unknown) =>
      privateSettings(repo, tenant.id, user.id, method, target, body, wire.client, keys);
    const input = {configName: "held", baseUrl: "https://dashscope.aliyuncs.com", apiKey: "old", presetModels: ["held-model"]};
    await expect(call("POST", undefined, input)).rejects.toThrow("PERMISSION_DENIED");
    await repo.customAi({tenantId: tenant.id, userId: user.id, action: {kind: "policy", enabled: true, timezone: "UTC", ceilingMicros: null}});
    const saved = await call("POST", undefined, input);
    const target = {configRef: String(saved?.configRef), revision: 1};
    const masked = await call("GET", target);
    expect(masked).toMatchObject({hasCredential: true, inactive: true});
    expect(masked).not.toHaveProperty("apiKey");
    const baseUrl = "https://models.example.com";
    await expect(call("PATCH", target, {baseUrl})).rejects.toThrow("CREDENTIAL_REENTRY_REQUIRED");
    expect(wire.calls).toHaveLength(0);
    await call("PATCH", target, {baseUrl, apiKey: "replacement"});
    await expect(call("GET", {...target, revision: 2})).resolves.toMatchObject({inactive: false, presetModels: ["fresh"]});
    await expect(call("PATCH", target, {reconnect: true})).rejects.toThrow("CONFIG_UNAVAILABLE");
    await call("PATCH", {...target, revision: 2}, {reconnect: true});
    expect(wire.calls).toHaveLength(2);
  } finally { await repo.close(); }
});
