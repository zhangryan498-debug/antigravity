import type { AddressInfo } from "node:net";
import { createBusinessHubServer } from "../src/app.js";
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { SqliteRepository } from "../src/db/repository.js";
import { privateSettings } from "../src/modules/ai/settings.js";
import { OutboundRequestError } from "../src/modules/outbound.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

it.each(["success", "stale rotation", "stale reconnect", "malformed", "empty", "revoke", "delete", "remove"] as const)(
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
      const replacement = call("PATCH", target, outcome === "stale reconnect" ? {reconnect: true} : {apiKey: "candidate"});
      await began.promise;
      expect((await resolve(1)).apiKey).toBe("old");
      // A queued item resolves its pinned revision at dispatch time.
      const send = vi.fn();
      const queued = async () => send((await resolve(1)).apiKey);
      await queued();
      expect(send.mock.calls).toEqual([["old"]]);
      send.mockClear();
      if (outcome.startsWith("stale")) await call("PATCH", target, {presetModels: ["newer"]});
      if (outcome === "remove") await repo.removeMembership(actor.tenantId, actor.userId);
      if (outcome === "delete") await call("DELETE", target);
      if (outcome === "revoke") await repo.customAi({...actor, action: {kind: "revoke", ...target}});
      response.resolve(Response.json(outcome === "empty" ? {data: []} : outcome === "malformed" ? {} : {data: [{id:"two"}]}));
      if (outcome === "success") {
        await expect(replacement).resolves.toMatchObject({revision: 2});
        expect((await resolve(2)).apiKey).toBe("candidate");
        await expect(queued()).rejects.toThrow();
      } else if (outcome.startsWith("stale")) {
        await expect(replacement).rejects.toThrow("CONFIG_UNAVAILABLE");
        await expect(call("GET", target)).resolves.toMatchObject({presetModels: ["newer"], revision: 1});
        await queued();
        expect(send).toHaveBeenCalledWith("old");
      } else if (outcome === "malformed" || outcome === "empty") {
        await expect(replacement).rejects.toThrow(outcome === "empty" ? "PROVIDER_MODEL_LIST_EMPTY" : "PROVIDER_MODEL_LIST_INVALID");
        await queued();
        expect(send).toHaveBeenCalledWith("old");
      } else {
        await expect(replacement).rejects.toThrow();
        await expect(queued()).rejects.toThrow();
        expect(repo.db.prepare("SELECT count(*) AS n FROM custom_ai_configs").get()?.n).toBe(0);
      }
      expect(send).toHaveBeenCalledTimes(outcome === "empty" || outcome === "malformed" || outcome.startsWith("stale") ? 1 : 0);
    } finally { await repo.close(); }
  });

it.each(["openai-compatible", "anthropic-messages", "gemini-generate-content"])(
  "preserves omitted settings on %s partial edits", async protocol => {
    const repo = new SqliteRepository();
    try {
      const {tenant, user} = await repo.registerUserWithTenant({email: "edit@fixture.invalid", password: randomUUID(),
        displayName: "Owner", tenantName: "Edits"});
      await repo.customAi({tenantId: tenant.id, userId: user.id,
        action: {kind: "policy", enabled: true, timezone: "UTC", ceilingMicros: null}});
      const keys = {activeVersion: "1", keys: {"1": randomUUID()}};
      const wire = outboundFixture({chunks: [Buffer.from(JSON.stringify(protocol === "gemini-generate-content"
        ? {models: [{name: "models/listed"}]} : {data: [{id: "listed"}]}))]});
      const call = (method: string, target?: {configRef: string; revision: number}, body?: unknown) =>
        privateSettings(repo, tenant.id, user.id, method, target, body, wire.client, keys);
      const created = await call("POST", undefined, {configName: "Initial", baseUrl: "https://provider.example", apiKey: randomUUID(),
        protocol, presetModels: ["manual"], supportsReasoningEffort: true, reasoningEffort: "high"});
      const target = {configRef: String(created?.configRef), revision: 1};
      for (const [body, presets, calls] of [
        [{configName: "Renamed"}, ["manual", "listed"], 1],
        [{presetModels: ["explicit"]}, ["explicit"], 1],
        [{reconnect: true}, ["explicit", "listed"], 2],
      ] as const) {
        const saved = await call("PATCH", target, body);
        target.revision = Number(saved?.revision);
        expect(await call("GET", target)).toMatchObject({protocol, presetModels: presets, supportsReasoningEffort: true,
          reasoningEffort: "high", hasCredential: true});
        expect(wire.calls).toHaveLength(calls);
      }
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

it("enforces owner scope and revision retirement through authenticated HTTP saves", async () => {
  const repo = new SqliteRepository();
  const keys = {activeVersion: "1", keys: {"1": randomUUID()}};
  const reply = {chunks: [Buffer.from('{"data":[{"id":"first"}]}')]};
  const wire = outboundFixture(reply);
  const server = createBusinessHubServer({repo, outboundClient: wire.client, aiCredentialKeys: keys});
  try {
    const {tenant, user} = await repo.registerUserWithTenant({email: "owner@fixture.invalid", password: randomUUID(),
      displayName: "Owner", tenantName: "HTTP"});
    const admin = await repo.upsertMemberRole({tenantId: tenant.id, email: "admin@fixture.invalid", role: "admin", password: randomUUID()});
    const ownerToken = await repo.createSession(user.id, tenant.id);
    const adminToken = await repo.createSession(admin.userId, tenant.id);
    await repo.customAi({tenantId: tenant.id, userId: user.id,
      action: {kind: "policy", enabled: true, timezone: "UTC", ceilingMicros: null}});
    await new Promise<void>(ready => server.listen(0, "127.0.0.1", ready));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant.id}/ai/custom-configs`;
    async function request(method: string, suffix: string, status: number, body?: unknown, token = ownerToken) {
      const response = await fetch(base + suffix, {method, headers: {"Content-Type": "application/json",
        ...(token ? {Authorization: `Bearer ${token}`} : {})}, body: JSON.stringify(body)});
      const payload = await response.json();
      expect(response.status, JSON.stringify(payload)).toBe(status);
      return payload;
    }
    await request("GET", "", 401, undefined, "");
    expect((await request("GET", "?userId=other", 422)).error.code).toBe("INVALID_AI_CONTEXT");
    const key = randomUUID();
    const input = {configName: "First", baseUrl: "https://provider.example", apiKey: key};
    await request("POST", "", 422, {...input, userId: admin.userId});
    const {configRef} = await request("POST", "", 201, input);
    let revision = 1;
    const path = () => `/${configRef}/${revision}`;
    const read = () => request("GET", path(), 200);
    const patch = (body: unknown) => request("PATCH", path(), 200, body);
    for (const method of ["GET", "PATCH", "DELETE"])
      await request(method, path(), 403, method === "PATCH" ? {apiKey: randomUUID()} : undefined, adminToken);
    const reads = vi.spyOn(repo, "customAi");
    const masked = await read();
    expect(masked).toMatchObject({hasCredential: true, presetModels: ["first"]});
    expect(masked).not.toHaveProperty("apiKey");
    expect(JSON.stringify([masked, await request("GET", "", 200)])).not.toContain(key);
    expect(reads.mock.calls.map(([input]) => input.action.kind)).toEqual(["list", "settings", "list"]);
    expect(await patch({presetModels: []})).toMatchObject({revision});
    expect((await read()).presetModels).toEqual([]);
    const price = {model: "first", inputUsdPerMillion: 1, outputUsdPerMillion: null};
    await patch({price});
    expect(await read()).toMatchObject({revision, prices: [price]});
    for (const body of [{configName: "Second"}, {defaultModelId: "first"}, {supportsReasoningEffort: true, reasoningEffort: "low"}]) {
      const oldPath = path();
      expect(await patch(body)).toMatchObject({revision: ++revision});
      await request("GET", oldPath, 409);
      const resolved = await repo.customAi({tenantId: tenant.id, userId: user.id, action: {kind: "resolve", configRef, revision}}, keys);
      expect(resolved.apiKey).toBe(key);
    }
    expect(wire.calls).toHaveLength(1);
    const snapshot = () => repo.db.prepare("SELECT * FROM custom_ai_configs").all();
    const saved = snapshot();
    for (const [failure, status, code, retryable] of [
      [new OutboundRequestError("OUTBOUND_DESTINATION_DENIED", 422, "denied"), 422, "OUTBOUND_DESTINATION_DENIED", false],
      [new OutboundRequestError("PROVIDER_TIMEOUT", 504, "timeout"), 504, "PROVIDER_TIMEOUT", true],
      [new Response(null, {status: 503}), 502, "PROVIDER_HTTP_ERROR", true],
      [new Response(null, {status: 401}), 502, "PROVIDER_HTTP_ERROR", false],
      [Response.json({}), 502, "PROVIDER_MODEL_LIST_INVALID", false],
      [Response.json({data: []}), 422, "PROVIDER_MODEL_LIST_EMPTY", false],
    ] as const) {
      const discovery = vi.spyOn(wire.client, "requestCustom");
      if (failure instanceof Error) discovery.mockRejectedValueOnce(failure);
      else discovery.mockResolvedValueOnce(failure);
      const response = await request("PATCH", path(), status, {apiKey: randomUUID()});
      expect(response.error).toMatchObject({code, retryable});
      expect(snapshot()).toEqual(saved);
      discovery.mockRestore();
    }
    for (const [protocol, list, model] of [
      ["anthropic-messages", '{"data":[{"id":"anthropic"}]}', "anthropic"],
      ["gemini-generate-content", '{"models":[{"name":"models/gemini"}]}', "gemini"],
    ]) {
      await request("PATCH", path(), 422, {protocol});
      reply.chunks = [Buffer.from(list)];
      const oldPath = path();
      const replacement = randomUUID();
      expect(await patch({protocol, apiKey: replacement})).toMatchObject({revision: ++revision});
      await request("GET", oldPath, 409);
      expect((await read()).presetModels).toEqual([model]);
      const resolved = await repo.customAi({tenantId: tenant.id, userId: user.id, action: {kind: "resolve", configRef, revision}}, keys);
      expect(resolved.apiKey).toBe(replacement);
    }
    expect(wire.calls).toHaveLength(3);
    const heldUrl = "https://dashscope.aliyuncs.com";
    const resolveKey = async (ref: string, rev: number) => (await repo.customAi({
      tenantId: tenant.id, userId: user.id, action: {kind: "resolve", configRef: ref, revision: rev},
    }, keys)).apiKey;
    const originalKey = await resolveKey(configRef, revision);
    const activeSnapshot = snapshot();
    expect((await request("PATCH", path(), 409, {baseUrl: heldUrl, apiKey: randomUUID()})).error.code)
      .toBe("CONFIG_UNAVAILABLE");
    expect(snapshot()).toEqual(activeSnapshot);
    expect(await resolveKey(configRef, revision)).toBe(originalKey);

    const heldKey = randomUUID();
    const held = await request("POST", "", 201, {configName: "Held", baseUrl: heldUrl, apiKey: heldKey});
    const heldPath = `/${held.configRef}/${held.revision}`;
    expect(await request("GET", heldPath, 200)).toMatchObject({inactive: true, hasCredential: true});
    const bothConfigs = snapshot();
    expect((await request("PATCH", heldPath, 409, {apiKey: randomUUID()})).error.code).toBe("CONFIG_UNAVAILABLE");
    expect(snapshot()).toEqual(bothConfigs);
    expect(await resolveKey(held.configRef, held.revision)).toBe(heldKey);
    await request("PATCH", heldPath, 200, {presetModels: ["offline"]});
    expect(await request("GET", heldPath, 200)).toMatchObject({inactive: true, presetModels: ["offline"]});
    await request("DELETE", heldPath, 200);
    expect(snapshot()).toEqual(activeSnapshot);
    expect(await resolveKey(configRef, revision)).toBe(originalKey);
    await request("DELETE", path(), 200);
    expect((await request("GET", "", 200)).rows).toEqual([]);
    const policy = {enabled: true, timezone: "America/Denver", ceilingMicros: 2000000};
    const operator = await repo.upsertMemberRole({tenantId: tenant.id, email: "ops@fixture.invalid", role: "operator", password: randomUUID()});
    const operatorToken = await repo.createSession(operator.userId, tenant.id);
    const auditPath = "/../custom-audit";
    const policyPath = "/../custom-policy";
    await request("GET", auditPath, 401, undefined, "");
    await request("GET", auditPath, 403, undefined, operatorToken);
    await request("PUT", policyPath, 403, policy, operatorToken);
    await request("PUT", policyPath, 422, {...policy, tenantId: tenant.id});
    await request("PUT", policyPath, 422, {...policy, ceilingMicros: -1});
    for (const token of [ownerToken, adminToken]) {
      await request("PUT", policyPath, 200, policy, token);
      const changes = () => repo.db.prepare("SELECT total_changes() AS n").get()?.n;
      const before = changes();
      expect(await request("GET", policyPath, 200, undefined, token)).toMatchObject(policy);
      await request("GET", auditPath + "?userId=other", 422, undefined, token);
      const audit = await request("GET", auditPath, 200, undefined, token);
      expect(audit.rows).toHaveLength(9);
      expect(audit.rows.map((row: {endpoint_origin: string}) => row.endpoint_origin).sort())
        .toEqual([heldUrl, ...Array(8).fill(input.baseUrl)].sort());
      for (const row of audit.rows) {
        expect(row).toEqual({audit_ref: expect.stringMatching(/^[a-f0-9]{32}$/), config_ref: expect.stringMatching(/^[a-f0-9]{32}$/),
          endpoint_origin: expect.any(String), requested_id: null, returned_id: null, identity_status: null});
      }
      expect(changes()).toBe(before);
    }
    repo.db.prepare("UPDATE custom_ai_audit SET expires_at=?").run(new Date(0).toISOString());
    expect((await request("GET", auditPath, 200)).rows).toEqual([]);
    expect(wire.calls).toHaveLength(3);
  } finally {
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    await repo.close();
  }
});
