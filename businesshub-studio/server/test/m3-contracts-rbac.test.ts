import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { SqliteRepository } from "../src/db/repository.js";
import { createBusinessHubServer } from "../src/app.js";
import { hostedPermissions } from "../src/modules/workspace/permissions.js";

const site = "/sites/site-default/hosting";
const domains = site+"/domains";
const rev = "/hosting/revocations";
const reason = {targetKind:"product",targetId:"p",reason:"withdraw"};
const base = {expectedEnvironmentGeneration:0,expectedIncumbentPrimaryId:null,expectedIncumbentPrimaryGeneration:0};
const digest = "a".repeat(64);
const stamp = new Date().toISOString();
let close:()=>Promise<void>;
afterEach(async()=>{await close?.()});

async function setup() {
  const repo = new SqliteRepository();
  const {tenant,user} = await repo.registerUserWithTenant({email:"m3@example.invalid",displayName:"M",password:randomUUID(),tenantName:"M3"});
  const token = await repo.createSession(user.id,tenant.id);
  const db = repo.db;
  const retireCaches = vi.fn();
  const server = createBusinessHubServer({repo,appEnv:"development",corsOrigin:"https://studio.merchant.org",retireCaches});
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  close = async()=>{await new Promise<void>(resolve=>server.close(()=>resolve()));await repo.close()};
  const origin = "http://127.0.0.1:"+(server.address() as AddressInfo).port+"/api/v1/tenants/";
  async function call(path:string,body?:unknown,key:string=randomUUID(),headers:Record<string,string>={Authorization:"Bearer "+token},tenantId=tenant.id) {
    const r = await fetch(origin+tenantId+path,{method:body?"POST":"GET",
      headers:{...headers,"Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify(body)});
    const data = await r.json();
    return {status:r.status,data,code:data.error?.code};
  }
  function role(value:string) {db.prepare("UPDATE memberships SET role=? WHERE user_id=?").run(value,user.id)}
  function ready(id:string) {
    db.prepare(`UPDATE hosted_domains SET status='ready',ownership_verified_at=?,tls_verified_at=?,
      expires_at='2099-01-01T00:00:00.000Z' WHERE id=?`).run(stamp,stamp,id);
  }
  function events() {
    return db.prepare("SELECT payload_json FROM outbox_events WHERE event_type='domain.v1.state_changed' ORDER BY rowid")
      .all().map(r=>JSON.parse(String(r.payload_json)));
  }
  return {repo,db,token,call,role,ready,events,tenant,retireCaches};
}

it("keeps hosted permissions independent",()=>{
  expect(hostedPermissions.operator).toEqual([...hostedPermissions.editor,"hosting:publish"]);
  expect(hostedPermissions.viewer).toEqual(["hosting:read","hosting:preview"]);
  expect(hostedPermissions.merchandiser).toEqual(hostedPermissions.viewer);
  expect(hostedPermissions.reviewer).toEqual([...hostedPermissions.viewer,"hosting:approve"]);
  for (const [role,permissions] of Object.entries(hostedPermissions)) {
    for (const p of ["hosting:rollback","hosting:revoke","hosting:domain_manage","hosting:unpublish"] as const)
      expect(permissions.includes(p)).toBe(["owner","admin"].includes(role));
  }
});

it("checks authentication, origin, live site and permission before canonical replay",async()=>{
  const {db,call,role,token,events} = await setup();
  const body = {...base,environment:"preview",hostname:"NotMyShopify.com"};
  expect((await call(domains,body,"")).status).toBe(400);
  const first = await call(domains,body,"key");
  expect(first.status).toBe(201);
  expect((await call(domains,{hostname:"notmyshopify.com",environment:"preview",...base},"key")).data).toEqual(first.data);
  expect((await call(domains,{...body,environment:"production"},"key")).code).toBe("IDEMPOTENCY_KEY_CONFLICT");
  expect((await call(domains,body,"key",{})).status).toBe(401);
  expect((await call(domains,body,"key",{cookie:"bhs_session="+token,origin:"https://bad.invalid"})).code).toBe("CSRF_ORIGIN_MISMATCH");
  expect((await call(domains,undefined,"read",undefined,"foreign")).status).toBe(404);
  role("operator");
  expect((await call(domains,body,"key")).status).toBe(403);
  expect((await call(domains,{...body,hostname:"changed.org"},"key")).status).toBe(403);
  role("owner");
  db.exec("UPDATE idempotency_keys SET created_at=datetime('now','-89 days')");
  expect((await call(domains,body,"key")).status).toBe(201);
  db.exec("UPDATE idempotency_keys SET created_at=datetime('now','-91 days')");
  expect((await call(domains,body,"key")).code).toBe("HOSTNAME_IN_USE");
  expect(events()).toHaveLength(1);
});

it.each(["preview","production"])("guards %s registration, verification, replacement and retirement",async environment=>{
  const {db,call,ready,events,token,tenant,retireCaches,role} = await setup();
  const other = environment==="preview"?"production":"preview";
  const input = {...base,environment,hostname:"notmyshopify.com"};
  const pair = (await call(site+"/environments")).data.environments;
  expect(pair.map(e=>e.environment)).toEqual(["preview","production"]);
  for (const e of pair) expect(e).toMatchObject({activeDomainBindingId:null,activeDomainGeneration:null,primaryHostname:null,measuredHealth:{status:"unobserved"}});
  for (const hostname of ["myshopify.com","A.MyShopify.com","x.y.myshopify.com"])
    expect(await call(domains,{...input,hostname})).toMatchObject({status:422,code:"PLATFORM_MANAGED_DOMAIN_UNSUPPORTED_FOR_STUDIO_HOSTING"});
  for (const hostname of ["localhost","127.0.0.1","studio.merchant.org","sub.example.com","bad_name.org"])
    expect((await call(domains,{...input,hostname})).status).toBe(422);
  expect((await call(domains,{...input,expectedEnvironmentGeneration:1})).code).toBe("VERSION_CONFLICT");
  const first = (await call(domains,input)).data;
  expect(first).toMatchObject({domainGeneration:1,status:"pending_ownership",isPrimary:false});
  expect((await call(domains,{...input,environment:other})).code).toBe("HOSTNAME_IN_USE");
  expect((await call(domains,{...input,hostname:"second.org"})).code).toBe("DOMAIN_SLOT_OCCUPIED");
  const path = domains+"/"+first.id;
  const version = {environment,expectedDomainGeneration:1};
  for (const operation of ["verify","retire","promote"]) {
    const args = operation==="promote"?{...base,...version}:version;
    expect((await call(path+"/"+operation,{...args,environment:other})).code).toBe("DOMAIN_ENVIRONMENT_MISMATCH");
    expect((await call(path+"/"+operation,{...args,expectedDomainGeneration:2})).code).toBe("VERSION_CONFLICT");
  }
  const queued = await call(path+"/verify",{environment},"job",{Authorization:"Bearer "+token,"If-Match":'"1"'});
  expect(queued.status).toBe(202);
  expect((await call(path+"/verify",version,"job")).data).toEqual(queued.data);
  expect((await call(path+"/retire",version,"job")).code).toBe("IDEMPOTENCY_KEY_CONFLICT");
  expect(db.prepare("SELECT target_id,expected_domain_generation FROM hosted_jobs").get()).toEqual({target_id:first.id,expected_domain_generation:1});
  expect((await call(site+"/jobs/"+queued.data.jobId)).data).toMatchObject({status:"queued",targetId:first.id});
  expect((await call(site+"/jobs/missing")).code).toBe("JOB_NOT_FOUND");
  expect((await call(domains)).data.domains[0].isPrimary).toBe(false);
  const promote = {...base,...version};
  expect((await call(path+"/promote",promote)).code).toBe("DOMAIN_NOT_READY");
  db.exec("UPDATE hosted_domains SET status='suspended'");
  expect((await call(path+"/promote",promote)).code).toBe("DOMAIN_PROOF_SUSPENDED");
  ready(first.id);
  db.exec("UPDATE hosted_domains SET expires_at='2000-01-01'");
  expect((await call(path+"/promote",promote)).code).toBe("DOMAIN_PROOF_EXPIRED");
  ready(first.id);
  const race = await Promise.all([call(path+"/promote",promote),call(path+"/promote",promote)]);
  expect(race.map(r=>r.status).sort()).toEqual([200,409]);
  expect(events().map(e=>e.stream_seq)).toEqual([1,2]);
  expect((await call(path+"/retire",{...version,expectedDomainGeneration:2})).code).toBe("DOMAIN_RETIRE_FORBIDDEN_PRIMARY_OR_ACTIVE");
  expect((await call(domains,{...input,hostname:"second.org"})).code).toBe("VERSION_CONFLICT");
  const incumbent = {expectedIncumbentPrimaryId:first.id,expectedIncumbentPrimaryGeneration:2};
  const second = (await call(domains,{...input,...incumbent,hostname:"second.org"})).data;
  ready(second.id);
  expect(retireCaches).not.toHaveBeenCalled();
  const replace = domains+"/"+second.id+"/promote";
  db.exec("CREATE TRIGGER stop_event BEFORE INSERT ON outbox_events WHEN json_extract(NEW.payload_json,'$.stream_seq')=5 BEGIN SELECT RAISE(ABORT,'fixture'); END");
  expect((await call(replace,{...promote,...incumbent})).status).toBe(500);
  expect(events()).toHaveLength(3);
  expect(db.prepare("SELECT id FROM hosted_domains WHERE is_primary").get()?.id).toBe(first.id);
  db.exec("DROP TRIGGER stop_event");
  expect(retireCaches).not.toHaveBeenCalled();
  const target = {tenantId:tenant.id,siteId:"site-default",environment,domainBindingId:first.id,hostname:first.hostname};
  const replacement = {...promote,...incumbent};
  const duringRetirement:unknown[] = [];
  retireCaches.mockImplementationOnce(()=>{
    duringRetirement.push(db.isTransaction,db.prepare("SELECT id FROM hosted_domains WHERE is_primary").get()?.id,events().length);
    throw new Error("temporary offline failure");
  });
  expect(await call(replace,replacement,"replace")).toMatchObject({status:503,code:"ADAPTER_UNAVAILABLE"});
  expect(duringRetirement).toEqual([false,second.id,5]);
  expect(retireCaches.mock.calls).toEqual([[target]]);
  role("operator");
  expect((await call(replace,replacement,"replace")).status).toBe(403);
  role("owner");
  const recovered = await call(replace,replacement,"replace");
  expect(recovered.status).toBe(200);
  expect(recovered.data).toMatchObject({id:second.id,isPrimary:true});
  expect(recovered.data).not.toHaveProperty("caches");
  expect((await call(replace,replacement,"replace")).data).toEqual(recovered.data);
  expect(retireCaches.mock.calls).toEqual([[target],[target]]);
  expect(db.prepare("SELECT count(*) n FROM audit_logs WHERE action='hosting.promote' AND resource_id=?").get(second.id)?.n).toBe(1);
  expect(db.prepare("SELECT count(*) n FROM idempotency_keys WHERE idem_key='replace'").get()?.n).toBe(1);
  expect(events().slice(-2).map(e=>[e.stream_seq,e.data.domain_binding_id,e.data.is_primary])).toEqual([[4,first.id,false],[5,second.id,true]]);
  const third = (await call(domains,{...input,...incumbent,expectedIncumbentPrimaryId:second.id,hostname:"third.org"})).data;
  const retire = domains+"/"+third.id+"/retire";
  expect((await call(retire,version)).status).toBe(200);
  expect((await call(retire,version)).code).toBe("DOMAIN_ALREADY_RETIRED");
  expect(events().at(-1)).toMatchObject({stream_seq:7,data:{domain_generation:2,domain_status:"retired",reason_code:null}});
  expect(db.prepare("SELECT count(*) n FROM audit_logs WHERE action='hosting.retire'").get()?.n).toBe(1);
});

it("pages only currently visible revocations and checks live manager access",async()=>{
  const {db,call,role,tenant} = await setup();
  db.prepare("INSERT INTO sites(tenant_id,id,slug,name,draft_json,created_at,updated_at) VALUES (?,'hidden','hidden','Hidden','{}',?,?)").run(tenant.id,stamp,stamp);
  expect((await call(rev,{...reason,reason:" "})).status).toBe(422);
  expect((await call(rev,{...reason,siteId:"foreign"})).status).toBe(404);
  for (const siteId of [null,"site-default","hidden"]) expect((await call(rev,{...reason,siteId},String(siteId))).status).toBe(201);
  role("viewer");
  expect((await call(rev,reason,"null")).status).toBe(403);
  for (const id of ["hidden","foreign"]) {
    expect((await call(rev+"?siteId="+id)).code).toBe("SITE_NOT_FOUND");
    expect((await call("/sites/"+id+"/hosting/domains")).code).toBe("SITE_NOT_FOUND");
  }
  const page = (await call(rev+"?limit=1")).data;
  const rest = (await call(rev+"?cursor="+page.nextCursor)).data;
  expect([...page.revocations,...rest.revocations].map(r=>r.siteId).sort()).toEqual([null,"site-default"]);
  expect(rest.nextCursor).toBeNull();
  expect(db.prepare("SELECT count(*) n FROM audit_logs WHERE action='hosting.revocations'").get()?.n).toBe(3);
  expect((await call(rev)).data.revocations.every(r=>r.reason===reason.reason)).toBe(true);
});

it.each(["preview","production"])("blocks live and degraded %s switches and retires active and grace caches",async environment=>{
  const {call,db,ready,tenant,retireCaches,role} = await setup();
  const input = {...base,environment,hostname:"first.org"};
  const first = (await call(domains,input)).data;
  ready(first.id);
  const promote = {...base,environment,expectedDomainGeneration:1};
  expect((await call(domains+"/"+first.id+"/promote",promote)).status).toBe(200);
  const incumbent = {expectedIncumbentPrimaryId:first.id,expectedIncumbentPrimaryGeneration:2};
  const next = (await call(domains,{...input,...incumbent,hostname:"second.org"})).data;
  ready(next.id);
  const scope = {tenant_id:tenant.id,site_id:"site-default"};
  const domain = first;
  const times = { created_at:stamp, updated_at:stamp };
  const release = {
    ...scope, ...times, id:'r', release_number:1, kind:'standard', status:'draft', version:1, base_generation:0,
    source_workspace_revision:7, source_site_revision:1, renderer_version:'1', canonical_host:domain.hostname,
    canonical_domain_environment:environment, canonical_domain_binding_id:domain.id, preview_only_host:environment==='preview',
    frozen_input_json:'{}', frozen_input_sha256:digest, bundle_key:digest, content_manifest_json:'{}',
    content_manifest_sha256:digest, artifact_count:1, artifact_total_bytes:1, diff_summary_json:'{}', preflight_json:'{}',
    created_by:'author', approved_domain_environment:null,
  };
  const proof = {
    approved_by:'reviewer', approved_domain_environment:'production', approved_domain_binding_id:domain.id,
    approved_domain_generation:1, approved_policy_version:'v1', approval_digest:digest,
  };
  const reviewed = {
    ...release, ...proof, status:'approved', preview_verified_at:stamp, submitted_by:'author', submitted_at:stamp, approved_at:stamp,
  };
  const job = {
    ...scope, ...times, job_id:'j', operation:'production_publish', target_id:'r', status:'running', stage:'commit',
    expected_release_version:1, expected_generation:0, initiating_actor_id:'publisher', max_attempts:3, next_run_at:stamp, trace_id:'trace',
  };
  const activation = {
    ...scope, ...proof, environment:'production', generation:1, base_generation:0, operation:'publish',
    job_id:'j', new_release_id:'r', domain_binding_id:domain.id, domain_generation:1, policy_version:'v1',
    frozen_input_sha256:digest, bundle_key:digest, content_manifest_sha256:digest, actor_id:'publisher', occurred_at:stamp,
  };
  function insert(table:string,row:Record<string,string|number|boolean|null>) {
    const keys = Object.keys(row);
    db.prepare("INSERT INTO "+table+" ("+keys.join(",")+") VALUES ("+keys.map(()=>"?").join(",")+")")
      .run(...Object.values(row).map(v=>typeof v==="boolean"?Number(v):v));
  }
  insert("hosted_releases",release);
  if (environment==="production") {
    insert("hosted_releases",{...release,id:"old",release_number:2,bundle_key:"b".repeat(64)});
    insert("hosted_jobs",job);
    insert("hosted_activations",{...activation,domain_binding_id:first.id,approved_domain_binding_id:first.id,
      base_generation:1,generation:2,previous_release_id:"old"});
  }
  for (const status of ["live","degraded"]) {
    db.prepare(`UPDATE site_environments SET status=?,current_release_id='r',generation=2,active_domain_binding_id=?,
      active_domain_generation=2,active_bundle_key=?,active_content_manifest_sha256=?,health_status=?,
      health_source='pre_commit_probe',activated_at=? WHERE environment=?`)
      .run(status,first.id,digest,digest,status==="live"?"healthy":"degraded",stamp,environment);
    expect(await call(domains+"/"+next.id+"/promote",{...promote,...incumbent,expectedEnvironmentGeneration:2}))
      .toMatchObject({status:409,code:"LIVE_RELEASE_HOST_MISMATCH"});
    expect((await call(site+"/environments")).data.environments.find(e=>e.environment===environment))
      .toMatchObject({status,activeHostname:first.hostname,measuredHealth:{status:"stale"}});
  }
  db.prepare("UPDATE site_environments SET active_domain_binding_id=? WHERE environment=?").run(next.id,environment);
  expect((await call(domains+"/"+next.id+"/retire",{environment,expectedDomainGeneration:1})).code)
    .toBe("DOMAIN_RETIRE_FORBIDDEN_PRIMARY_OR_ACTIVE");
  for (const releaseId of environment==="production"?["r","old"]:["r"]) {
    insert("hosted_release_items",{...scope,release_id:releaseId,item_kind:"product",stable_item_id:"p",
      ordinal:0,source_version:"1",change_type:"added",output_path:"product",content_sha256:digest,public_snapshot_json:"{}"});
  }
  const failedBundle = environment==="production" ? "b".repeat(64) : digest;
  let reject = true;
  retireCaches.mockImplementation(async target=>{
    if (target.bundleKey===failedBundle && reject) {
      reject = false;
      throw new Error("offline retry");
    }
  });
  expect(await call(rev,reason,"retry")).toMatchObject({status:503,code:"ADAPTER_UNAVAILABLE"});
  const stored = db.prepare("SELECT * FROM hosted_content_revocations").all();
  expect(stored).toHaveLength(1);
  role("viewer");
  expect((await call(rev,reason,"retry")).status).toBe(403);
  role("owner");
  expect((await call(rev,{...reason,reason:"changed"},"retry")).status).toBe(409);
  expect(retireCaches.mock.calls.filter(([target])=>target.bundleKey===failedBundle)).toHaveLength(1);
  const recovered = await call(rev,reason,"retry");
  expect(recovered.status).toBe(201);
  expect(recovered.data.revocationId).toBe(stored[0].revocation_id);
  expect(recovered.data).not.toHaveProperty("caches");
  expect((await call(rev,reason,"retry")).data).toEqual(recovered.data);
  expect(db.prepare("SELECT * FROM hosted_content_revocations").all()).toEqual(stored);
  expect(db.prepare("SELECT count(*) n FROM audit_logs WHERE action='hosting.revocations'").get()?.n).toBe(1);
  expect(db.prepare("SELECT count(*) n FROM idempotency_keys WHERE idem_key='retry'").get()?.n).toBe(1);
  const expected = environment==="production"?[digest,failedBundle,failedBundle]:[digest,digest];
  expect(retireCaches.mock.calls.map(([target])=>target.bundleKey).sort()).toEqual(expected);
  retireCaches.mockClear();
  for (const targetId of ["r","old","missing"]) {
    expect((await call(rev,{...reason,targetKind:"release",targetId})).status).toBe(201);
  }
  expect(retireCaches.mock.calls.map(([target])=>target.bundleKey)).toEqual(environment==="production"?[digest,"b".repeat(64)]:[digest]);
});

it("preserves strict request schemas, defaults and cursor validation",async()=>{
  const {call} = await setup();
  const input = {...base,environment:"production",hostname:" Shop.Merchant.org "};
  expect((await call(domains,{...input,extra:true})).status).toBe(422);
  expect((await call(domains,{...input,expectedEnvironmentGeneration:-1})).status).toBe(422);
  expect((await call(domains,input)).data.hostname).toBe("shop.merchant.org");
  expect((await call(rev,{...reason,extra:true})).status).toBe(422);
  expect((await call(rev,{...reason,reason:"  withdraw  "})).data).toMatchObject({siteId:null,reason:"withdraw"});
  for (const query of ["limit=0","limit=51","limit=1.5","cursor=bad"])
    expect((await call(rev+"?"+query)).status).toBe(422);
});

it("scopes jobs and revocations to real tenants and enforces global hostname uniqueness",async()=>{
  const {repo,db,tenant,call} = await setup();
  const other = await repo.registerUserWithTenant({
    email:"other@example.invalid",displayName:"Other",password:randomUUID(),tenantName:"Other",
  });
  const token = await repo.createSession(other.user.id,other.tenant.id);
  const headers = {Authorization:"Bearer "+token};
  const input = {...base,environment:"production",hostname:"merchant.org"};
  const created = await call(domains,input,"domain");
  expect((await call(domains,input,"domain",headers,other.tenant.id)).code).toBe("HOSTNAME_IN_USE");
  const job = await call(domains+"/"+created.data.id+"/verify",{environment:"production",expectedDomainGeneration:1});
  expect(job.status).toBe(202);
  expect(await call(site+"/jobs/"+job.data.jobId,undefined,"read",headers,other.tenant.id))
    .toMatchObject({status:404,code:"JOB_NOT_FOUND"});
  db.prepare("INSERT INTO sites(tenant_id,id,slug,name,draft_json,created_at,updated_at) VALUES (?,'other','other','Other','{}',?,?)")
    .run(other.tenant.id,stamp,stamp);
  expect((await call(rev+"?siteId=other")).code).toBe("SITE_NOT_FOUND");
  expect((await call(rev,{...reason,siteId:"other"})).code).toBe("SITE_NOT_FOUND");
  db.prepare("INSERT INTO memberships(id,tenant_id,user_id,role,status,created_at) VALUES (?,?,?,'admin','active',?)")
    .run(randomUUID(),tenant.id,other.user.id,stamp);
  expect((await call(domains,input,"domain",headers)).code).toBe("IDEMPOTENCY_KEY_CONFLICT");
  const first = await call(rev,reason,"immutable",headers);
  expect(first.status).toBe(201);
  expect((await call(rev,{...reason,reason:"changed"},"immutable",headers)).code).toBe("IDEMPOTENCY_KEY_CONFLICT");
  expect((await call(rev)).data.revocations).toEqual([first.data]);
});
