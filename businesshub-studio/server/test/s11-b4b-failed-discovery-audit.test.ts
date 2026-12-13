import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { SqliteRepository } from "../src/db/repository.js";
import { privateSettings } from "../src/modules/ai/settings.js";
import { OutboundRequestError } from "../src/modules/outbound.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

const failures = [
  ["invalid", 422, "VALIDATION_FAILED", false],
  ["non-http", 422, "VALIDATION_FAILED", false],
  ["unparseable", 422, "VALIDATION_FAILED", false],
  ["policy", 422, "OUTBOUND_DESTINATION_DENIED", false],
  ["dns", 422, "OUTBOUND_DESTINATION_DENIED", false],
  ["network", 502, "OUTBOUND_NETWORK_ERROR", true],
  ["401", 502, "PROVIDER_HTTP_ERROR", false],
  ["429", 502, "PROVIDER_HTTP_ERROR", true],
  ["500", 502, "PROVIDER_HTTP_ERROR", true],
  ["redirect", 502, "OUTBOUND_REDIRECT_DENIED", false],
  ["size", 502, "PROVIDER_BODY_TOO_LARGE", false],
  ["encoding", 502, "OUTBOUND_ENCODING_DENIED", false],
  ["timeout", 504, "PROVIDER_TIMEOUT", true],
  ["invalid-json", 502, "PROVIDER_MODEL_LIST_INVALID", false],
  ["invalid-list", 502, "PROVIDER_MODEL_LIST_INVALID", false],
  ["empty", 422, "PROVIDER_MODEL_LIST_EMPTY", false],
] as const;

const protocols = ["openai-compatible", "anthropic-messages", "gemini-generate-content"] as const;
it.each(protocols.flatMap(protocol => failures.map(([kind, statusCode, code, retryable]) =>
  ({protocol, kind, statusCode, code, retryable}))))("audits failed create and edit for $protocol / $kind", async ({protocol, kind, statusCode, code, retryable}) => {
  const repo = new SqliteRepository();
  try {
    const {tenant, user} = await repo.registerUserWithTenant({email:"owner@fixture.invalid", password:randomUUID(), displayName:"Owner", tenantName:"Tenant"});
    const actor = {tenantId:tenant.id, userId:user.id};
    const keys = {activeVersion:"1", keys:{"1":randomUUID()}};
    await repo.customAi({...actor, action:{kind:"policy",enabled:true,timezone:"UTC",ceilingMicros:null}});
    const good = outboundFixture({chunks:[Buffer.from('{"data":[{"id":"one"}]}')]});
    const initial = {configName:"saved", baseUrl:"https://original.example", apiKey:"original"};
    const created = await privateSettings(repo, tenant.id,user.id,"POST",undefined,initial,good.client,keys);
    const saved = {configRef:String(created.configRef),revision:1};
    const configs = () => repo.db.prepare("SELECT * FROM custom_ai_configs").all();
    const before = configs();
    for (const target of [undefined,saved]) {
      const f = outboundFixture({
        status: kind === "redirect" ? 302 : Number(kind) || 200,
        headers: kind === "size" ? {"content-length":"99999999"} : kind === "encoding" ? {"content-encoding":"gzip"} : {},
        chunks: [Buffer.from(kind === "empty" ? JSON.stringify(protocol === "gemini-generate-content" ? {models:[]} : {data:[]}) : kind === "invalid-json" ? "upstream-marker" : "{}")],
      });
      if (kind === "dns") f.lookup.mockResolvedValue([{address:"10.2.3.4",family:4}]);
      if (kind === "network" || kind === "timeout") vi.spyOn(f.client,"requestCustom").mockRejectedValue(new OutboundRequestError(code,statusCode,"upstream-marker"));
      const baseUrl = kind === "invalid" ? "https://name:private-marker@candidate.example/private-marker?q=private-marker#private-marker"
        : kind === "non-http" ? "ftp://candidate.example/private-marker" : kind === "unparseable" ? "private-marker" : kind === "policy" ? "http://candidate.example" : "https://candidate.example/private-marker";
      const body = {...initial, protocol,baseUrl,apiKey:"failed-credential-marker"};
      await expect(privateSettings(repo,tenant.id,user.id,target ? "PATCH" : "POST",target,body,f.client,keys)).rejects.toMatchObject({statusCode,code,retryable});
      expect(configs()).toEqual(before);
      const rows = repo.db.prepare(`SELECT a.*, t.* FROM custom_ai_audit a JOIN custom_ai_attempt_refs r USING(audit_ref)
        JOIN ai_attempts t ON t.id=r.attempt_id ORDER BY a.rowid`).all();
      expect(rows).toHaveLength(target ? 2 : 1);
      const row = rows.at(-1)!;
      expect(row).toMatchObject({endpoint_origin: (kind === "unparseable" || kind === "non-http") ? "" : kind === "policy" ? "http://candidate.example" : "https://candidate.example",
        provider:"custom:" + protocol, model:"discovery",status:"failed",error_code:code,input_tokens:0,output_tokens:0,estimated_usd_micros:0});
      expect(row.config_ref === saved.configRef).toBe(Boolean(target));
      expect(Date.parse(String(row.expires_at))-Date.parse(String(row.created_at))).toBe(90*86400000);
      expect(JSON.stringify(rows)).not.toMatch(/private-marker|failed-credential-marker|upstream-marker|10\.2\.3\.4/);
      for (const table of ["custom_ai_daily_spend","custom_ai_threshold_alerts"]) expect(repo.db.prepare("SELECT * FROM " + table).all()).toEqual([]);
    }
    const changes = () => repo.db.prepare("SELECT total_changes() AS n").get();
    const n = changes();
    const audit = await repo.customAi({...actor, action:{kind:"audit"}});
    expect(changes()).toEqual(n);
    expect((audit.rows as {endpoint_origin: string | null}[]).map(row => row.endpoint_origin)).toEqual(
      Array(2).fill(kind === "unparseable" || kind === "non-http" ? null :
        kind === "policy" ? "http://candidate.example" : "https://candidate.example"));
    for (const row of audit.rows as object[]) expect(Object.keys(row).sort()).toEqual(["audit_ref","config_ref","endpoint_origin","identity_status","requested_id","returned_id"]);
  } finally { await repo.close(); }
});

it("rechecks membership, tenant and policy before writing a failed attempt", async () => {
  const repo = new SqliteRepository();
  try {
    const {tenant, user} = await repo.registerUserWithTenant({email:"owner@fixture.invalid", password:randomUUID(), displayName:"Owner", tenantName:"Tenant"});
    const actor = {tenantId:tenant.id, userId:user.id};
    const action = {kind:"failedDiscovery", origin:"https://candidate.example", protocol:"openai-compatible", errorCode:"PROVIDER_TIMEOUT"} as const;
    async function denied(tenantId: string, userId: string) {
      const changes = () => repo.db.prepare("SELECT total_changes() AS n").get();
      const before = changes();
      await expect(repo.customAi({tenantId,userId,action})).rejects.toMatchObject({code:"PERMISSION_DENIED"});
      expect(changes()).toEqual(before);
    }
    await denied(tenant.id, user.id);
    await repo.customAi({...actor, action:{kind:"policy", enabled:true, timezone:"UTC", ceilingMicros:null}});
    await denied(tenant.id, randomUUID());
    await denied(randomUUID(), user.id);
    repo.db.prepare("DELETE FROM memberships WHERE tenant_id=? AND user_id=?").run(tenant.id,user.id);
    await denied(tenant.id, user.id);
  } finally { await repo.close(); }
});
