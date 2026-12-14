import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { SqliteRepository } from "../src/db/repository.js";
import { runAcceptedCustomBatch } from "../src/modules/ai/acceptance.js";
import { privateSettings } from "../src/modules/ai/settings.js";
import { OUTBOUND_MAX_BYTES } from "../src/modules/outbound.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";
import { setupCustomFixture } from "./s11-b8-fixture-custom.test.js";

const scenarios = [
  ["rename after list","paused",1,1], ["rename at admission","paused",1,1],
  ["default rename after list","completed",3,3], ["default rename at admission","completed",3,3],
  ["price edit","completed",3,3], ["preset edit","completed",3,3], ["revision re-pin","paused",1,1],
  ["consent pause","paused",1,1], ["revoke","halted",1,1], ["delete","halted",1,1],
  ["rotate commit","halted",1,1], ["recipient key re-entry commit","halted",1,1],
  ["failed candidate","completed",3,3], ["membership removal and edit","halted",1,1],
  ["destination denial","halted",1,1], ["oversized input","halted",1,1], ["ordinary failure","halted",2,1],
] as const;

it.each(scenarios)("enforces %s at the next dispatch", async (scenario,state,sends,count) => {
  const repo = new SqliteRepository();
  try {
    const f = await setupCustomFixture(repo);
    const {call} = f;
    const ref = {...f.ref};
    const useDefault = scenario.startsWith("default rename");
    if (useDefault) {
      const updated = await call({kind:"edit",...ref,name:"Fixture",baseUrl:"https://gateway.example/v1",
        protocol:"openai-compatible",defaultModelId:"fixture"});
      ref.revision = Number(updated.revision);
    }
    await call({kind:"consent",...ref,category:"site"});
    const context = () => ({state:createDefaultStudioSeed(),target:{kind:"site",field:"headline"} as const});
    const contexts = [context(),context(),context()];
    const chunks = [Buffer.from(JSON.stringify({model:"fixture",choices:[{message:{content:'{"content":"Copy"}'}}],
      usage:{prompt_tokens:1,completion_tokens:2}}))];
    const wire = outboundFixture({chunks});
    const edit = {kind:"edit",...ref,name:"Fixture",baseUrl:"https://gateway.example/v1",protocol:"openai-compatible"} as const;
    const original = repo.customAi.bind(repo);
    let changed = false;
    const calls = vi.spyOn(repo,"customAi").mockImplementation(async (input,keys) => {
      const rename = async () => {
        changed = true;
        const updated = await original({tenantId:f.tenantId,userId:f.userId,action:{...edit,name:"Renamed"}},f.keys);
        expect(updated.revision).toBe(ref.revision + 1);
      };
      if (!changed && scenario.endsWith("at admission") && input.action.kind === "resolveBatch" && input.action.batch.index === 1)
        await rename();
      const result = await original(input,keys);
      if (!changed && scenario.endsWith("after list") && input.action.kind === "list") await rename();
      if (scenario.includes("rename")) return result;
      if (input.action.kind !== "attempt" || changed) return result;
      changed = true;
      switch (scenario) {
        case "price edit": await call({kind:"price",...ref,model:"fixture",input:1,output:2}); break;
        case "preset edit": await call({...edit,presetModels:["extra"]}); break;
        case "revision re-pin": await call({...edit,name:"Renamed"}); break;
        case "consent pause": repo.db.prepare("DELETE FROM custom_ai_consents WHERE category='site'").run(); break;
        case "revoke": case "delete": await call({kind:"revoke",...ref}); break;
        case "rotate commit": await call({...edit,apiKey:randomUUID()}); break;
        case "recipient key re-entry commit": await call({...edit,baseUrl:"https://other.invalid",apiKey:randomUUID()}); break;
        case "failed candidate": {
          const discovery = outboundFixture({chunks:[Buffer.from('{"data":[]}')]});
          await expect(privateSettings(repo,f.tenantId,f.userId,"PATCH",ref,{apiKey:"candidate"},discovery.client,f.keys))
            .rejects.toMatchObject({code:"PROVIDER_MODEL_LIST_EMPTY"});
          break;
        }
        case "membership removal and edit":
          await call({kind:"beginEdit",...ref});
          await repo.removeMembership(f.tenantId,f.userId);
          break;
        case "destination denial": wire.lookup.mockResolvedValue([{address:"127.0.0.1",family:4}]); break;
        case "oversized input": contexts[1].state.site.brand = "界".repeat(Math.ceil(OUTBOUND_MAX_BYTES/3)); break;
        case "ordinary failure": chunks[0] = Buffer.from("{}"); break;
      }
      return result;
    });
    const result = await runAcceptedCustomBatch(repo,{tenantId:f.tenantId,userId:f.userId},
      {...ref,...(!useDefault && {model:"fixture"})},contexts,wire.client,f.keys);
    expect(result.state,JSON.stringify(result)).toBe(state);
    expect(wire.calls).toHaveLength(sends);
    expect(result.completed).toHaveLength(count);
    for (const item of result.completed) {
      expect(item).toEqual({output:expect.objectContaining({content:"Copy"}),auditRef:expect.stringMatching(/^[a-f0-9]{32}$/)});
      const row = repo.db.prepare("SELECT requested_id,expires_at FROM custom_ai_audit WHERE audit_ref=?").get(item.auditRef);
      expect(row?.requested_id).toBe("fixture");
      expect(Date.parse(String(row?.expires_at))-Date.now()).toBeCloseTo(90*86400000,-5);
    }
    expect(calls.mock.calls.filter(([{action}]) => action.kind === "pin" || action.kind === "clearPin")).toHaveLength(1);
    if (scenario.startsWith("rename")) expect(result).toMatchObject({state:"paused",code:"PIN_REVALIDATION_REQUIRED"});
    if (useDefault) {
      const revisions = result.completed.map(item =>
        repo.db.prepare("SELECT revision FROM custom_ai_audit WHERE audit_ref=?").get(item.auditRef)?.revision);
      expect(revisions).toEqual([ref.revision,ref.revision + 1,ref.revision + 1]);
    }
    if (scenario === "oversized input") expect(result).toMatchObject({code:"PROVIDER_BODY_TOO_LARGE",statusCode:413});
    if (scenario === "destination denial") expect(result).toMatchObject({code:"OUTBOUND_DESTINATION_DENIED"});
    if (scenario === "membership removal and edit") expect(result).toMatchObject({causes:["membership_removed","non_halting_edit"]});
  } finally { await repo.close(); }
});

it.each(["rotation","revocation","policy disable","membership removal"])("settles the admitted item after %s", async race => {
  const repo = new SqliteRepository();
  try {
    const {ref,call,tenantId,userId} = await setupCustomFixture(repo);
    await call({kind:"policy",enabled:true,ceilingMicros:5,timezone:"UTC"});
    await call({kind:"price",...ref,model:"fixture",input:1,output:2});
    const batch = {ref:"b".repeat(32),index:0};
    const resolve = {kind:"resolveBatch",...ref,model:"fixture",batch} as const;
    const {token} = await call(resolve);
    if (race === "rotation") expect(await call({kind:"edit",...ref,name:"Fixture",protocol:"openai-compatible",
      baseUrl:"https://gateway.example/v1",apiKey:"replacement"})).toMatchObject({revision:2});
    if (race === "revocation") await call({kind:"revoke",...ref});
    if (race === "policy disable") await call({kind:"policy",enabled:false,timezone:"UTC",ceilingMicros:null});
    if (race === "membership removal") await repo.removeMembership(tenantId,userId);
    await expect(call(resolve)).rejects.toThrow();
    const attempt = {kind:"attempt",...ref,requested:"fixture",returned:"fixture",batchToken:String(token),
      batch,inputTokens:1,outputTokens:2} as const;
    await expect(call({...attempt,batch:{...batch,index:1}})).rejects.toThrow();
    const receipt = await call(attempt);
    expect(receipt.spendMicros).toBe(5);
    await expect(call(attempt)).rejects.toThrow();
    const row = repo.db.prepare(`SELECT a.revision,a.requested_id,a.returned_id,t.status,b.item_index FROM custom_ai_audit a
      JOIN custom_ai_attempt_refs r USING(audit_ref) JOIN ai_attempts t ON t.id=r.attempt_id
      JOIN custom_ai_batch_entries b USING(audit_ref) WHERE b.batch_ref=? AND a.audit_ref=?`).get(batch.ref,String(receipt.auditRef));
    expect(row).toEqual({revision:1,requested_id:"fixture",returned_id:"fixture",status:"succeeded",item_index:0});
    expect(repo.db.prepare("SELECT spend_units FROM custom_ai_daily_spend WHERE tenant_id=? AND user_id=?").get(tenantId,userId))
      .toEqual({spend_units:(5n*10n**324n).toString()});
    expect(repo.db.prepare("SELECT threshold,total_usd_micros FROM custom_ai_threshold_alerts ORDER BY threshold").all())
      .toEqual([{threshold:80,total_usd_micros:5},{threshold:100,total_usd_micros:5}]);
  } finally { await repo.close(); }
});
