import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

let repo: SqliteRepository;
let server: ReturnType<typeof createBusinessHubServer>;
let base: string;
let ownerToken: string;
let tokens: Record<string, string>;
let actor: {tenantId: string; userId: string};
let ref: string;
let wire: ReturnType<typeof outboundFixture>;
const policy = {enabled: true, timezone: "America/Denver", ceilingMicros: 2000000};
const keys = {activeVersion: "1", keys: {"1": randomUUID()}};

beforeEach(async () => {
  repo = new SqliteRepository();
  const {tenant, user} = await repo.registerUserWithTenant({email: "owner@fixture.invalid", password: randomUUID(), displayName: "Owner", tenantName: "Fixture"});
  actor = {tenantId: tenant.id, userId: user.id};
  ownerToken = await repo.createSession(user.id, tenant.id);
  tokens = {owner: ownerToken};
  for (const role of ["admin", "merchandiser", "editor", "operator", "reviewer", "viewer"] as const) {
    const member = await repo.upsertMemberRole({tenantId: tenant.id, email: `${role}@fixture.invalid`, role, password: randomUUID()});
    tokens[role] = await repo.createSession(member.userId, tenant.id);
  }
  await repo.customAi({...actor, action: {kind: "policy", ...policy}});
  const created = await repo.customAi({...actor, action: {kind: "create", name: "Offline", protocol: "openai-compatible", baseUrl: "http://localhost:1234/v1", apiKey: null}}, keys);
  ref = String(created.configRef);
  wire = outboundFixture({chunks: []});
  server = createBusinessHubServer({repo, outboundClient: wire.client, aiCredentialKeys: keys});
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant.id}/ai`;
});

afterEach(async () => {
  expect(wire.calls).toHaveLength(0);
  expect(wire.lookup).toHaveBeenCalledTimes(0);
  await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
  await repo.close();
});

async function request(method: string, path: string, status: number, body?: unknown, token = ownerToken, raw = false) {
  const response = await fetch(base + path, {method, headers: {Authorization: `Bearer ${token}`, "Content-Type": "application/json"},
    body: body === undefined ? undefined : raw ? String(body) : JSON.stringify(body)});
  const result = await response.json();
  expect(response.status, result.error?.code).toBe(status);
  return result;
}
const configPath = (revision: string | number = 1) => `/custom-configs/${ref}/${revision}`;
const consent = (revision: string | number = 1) => `${configPath(revision)}/consent`;

it.each(["products", "site"] as const)("persists and repeats %s consent", async category => {
  for (let i = 0; i < 2; i++) {
    const result = await request("POST", consent(), 200, {category});
    expect(result).toEqual({consentCategories: [category]});
    expect((await request("GET", configPath(), 200)).consentCategories).toEqual([category]);
  }
});

it("returns both consents in repository order and keeps only non-recipient edits", async () => {
  await request("POST", consent(), 200, {category: "site"});
  expect(await request("POST", consent(), 200, {category: "products"})).toEqual({consentCategories: ["products", "site"]});
  expect((await request("GET", configPath(), 200)).consentCategories).toEqual(["products", "site"]);
  await repo.customAi({...actor, action: {kind: "edit", configRef: ref, revision: 1, name: "Renamed", protocol: "openai-compatible", baseUrl: "http://localhost:1234/v1", apiKey: undefined}}, keys);
  expect((await request("GET", configPath(2), 200)).consentCategories).toEqual(["products", "site"]);
  await repo.customAi({...actor, action: {kind: "edit", configRef: ref, revision: 2, name: "Renamed", protocol: "openai-compatible", baseUrl: "http://localhost:5678/v1", apiKey: null}}, keys);
  expect((await request("GET", configPath(3), 200)).consentCategories).toEqual([]);
});

it("rejects invalid consent input, context, permissions and stale revisions", async () => {
  expect((await request("POST", consent(), 400, "{", ownerToken, true)).error.code).toBe("INVALID_JSON");
  for (const body of [{}, {category: "other"}, {category: "Site"}, {category: " site"}, ["site"], {category: ["site"]}, {category: "site", userId: actor.userId}])
    expect((await request("POST", consent(), 422, body)).error.code).toBe("VALIDATION_FAILED");
  expect((await request("POST", consent("9007199254740992"), 422, {category: "site"})).error.code).toBe("VALIDATION_FAILED");
  expect((await request("POST", consent() + "?userId=x", 422, {category: "site"})).error.code).toBe("INVALID_AI_CONTEXT");
  for (const invalid of [consent(0), consent("01"), consent().replace(ref, "Z".repeat(32))])
    await request("POST", invalid, 404, {category: "site"});
  for (const role of ["admin", "editor", "viewer"])
    expect((await request("POST", consent(), 403, {category: "site"}, tokens[role])).error.code).toBe("PERMISSION_DENIED");
  expect((await request("POST", consent(2), 409, {category: "site"})).error.code).toBe("CONFIG_UNAVAILABLE");
  await repo.customAi({...actor, action: {kind: "policy", ...policy, enabled: false}});
  expect((await request("POST", consent(), 403, {category: "site"})).error.code).toBe("PERMISSION_DENIED");
});

it("reads policy by role and reserves policy writes and audit for managers", async () => {
  for (const role of ["owner", "admin"]) {
    expect(await request("GET", "/custom-policy", 200, undefined, tokens[role])).toEqual(policy);
    await request("PUT", "/custom-policy", 200, policy, tokens[role]);
    await request("GET", "/custom-audit", 200, undefined, tokens[role]);
  }
  for (const role of ["merchandiser", "editor", "operator"]) {
    expect(await request("GET", "/custom-policy", 200, undefined, tokens[role])).toEqual({enabled: true, timezone: null, ceilingMicros: null});
    await request("PUT", "/custom-policy", 403, policy, tokens[role]);
    await request("GET", "/custom-audit", 403, undefined, tokens[role]);
  }
  for (const role of ["reviewer", "viewer"]) {
    await request("GET", "/custom-policy", 403, undefined, tokens[role]);
    await request("PUT", "/custom-policy", 403, policy, tokens[role]);
    await request("GET", "/custom-audit", 403, undefined, tokens[role]);
  }
  for (const [method, path, body] of [["GET", "/custom-policy", undefined], ["PUT", "/custom-policy", policy], ["GET", "/custom-audit", undefined]] as const)
    expect((await request(method, path + "?userId=x", 422, body)).error.code).toBe("INVALID_AI_CONTEXT");
  await repo.customAi({...actor, action: {kind: "policy", ...policy, enabled: false}});
  expect(await request("GET", "/custom-policy", 200, undefined, tokens.editor)).toEqual({enabled: false, timezone: null, ceilingMicros: null});
  repo.db.prepare("DELETE FROM custom_ai_workspace WHERE tenant_id=?").run(actor.tenantId);
  expect(await request("GET", "/custom-policy", 200)).toEqual({enabled: false, timezone: null, ceilingMicros: null});
  expect(await request("GET", "/custom-policy", 200, undefined, tokens.editor)).toEqual({enabled: false, timezone: null, ceilingMicros: null});
});
