import { randomUUID } from "node:crypto";
import { TLSSocket } from "node:tls";
import { expect,it,onTestFinished,vi } from "vitest";
import { SqliteRepository, type Row } from "../src/db/repository.js";
import { LocalHostingAdapter } from "../src/modules/hosting/localAdapter.js";
import { handleHostingRoute } from "../src/modules/hosting/routes.js";
import { createJobWorker } from "../src/modules/hosting/jobWorker.js";
import { enqueueVerification } from "../src/modules/hosting/jobQueue.js";
import { storefront } from "../src/modules/hosting/serving.js";
import { canonical,sha256 } from "../src/modules/hosting/manifest.js";
import { socketCounts } from "./v2-offline-guard.mjs";

const stale = "ROLLBACK_WITHDRAWAL_DISCLOSURE_STALE";
const revoked = "ROLLBACK_CONTAINS_REVOKED_CONTENT";
const conflict = "VERSION_CONFLICT";
const hash = (v:unknown) => sha256(canonical(v));

async function fixture(count=2,race?:'preview'|'publish') {
  const repo = new SqliteRepository(":memory:");
  const db = repo.db;
  onTestFinished(async () => { await repo.close(); expect(socketCounts().attempts).toBe(0); });
  const {tenant,user} = await repo.registerUserWithTenant({email:"owner@example.invalid",displayName:"Owner",
    password:randomUUID(),tenantName:"Shop"});
  const tenantId=tenant.id, siteId="site-default", actorId=user.id, now=new Date().toISOString();
  const scope={tenantId,siteId,actorId,role:"owner" as const,email:user.email,traceId:"test",now};
  const one=(sql:string,...args:string[])=>db.prepare(sql).get(...args)!;
  const env=(name="production")=>one("SELECT * FROM site_environments WHERE environment=?",name);
  const row=(id:string)=>one("SELECT * FROM hosted_releases WHERE id=?",id);
  const job=(id:string)=>one("SELECT * FROM hosted_jobs WHERE job_id=?",id);
  for (const name of ["preview","production"]) {
    db.prepare(`INSERT INTO hosted_domains(tenant_id,site_id,id,environment,kind,hostname,is_primary,status,
      domain_generation,ownership_verified_at,tls_verified_at,expires_at,created_by,created_at,updated_at)
      VALUES (?,?,?,?,'custom',?,1,'ready',3,?,?,'2099-01-01T00:00:00.000Z',?,?,?)`)
      .run(tenantId,siteId,name,name,name+".example",now,now,actorId,now,now);
  }
  const state=JSON.parse(String(one("SELECT state_json FROM tenant_workspaces").state_json));
  const product=state.products[0];
  Object.assign(product,{status:"ready",media:[],sku:"offline"});
  function save(ids:string[]) {
    state.site.productIds=ids;
    db.prepare("UPDATE tenant_workspaces SET state_json=?").run(JSON.stringify(state));
  }
  save([product.id]);
  const adapter=new LocalHostingAdapter({sqlitePath:":memory:",hostedDataDir:""},{async *read(){yield Buffer.alloc(0);}});
  const retire=vi.fn();
  const control={policy:"p",bad:"",paths:[] as string[],hook:()=>{}};
  const unexpected=async ():Promise<never>=>{throw Error("unexpected I/O");};
  const worker=()=>createJobWorker(repo,{
    storage:{put:unexpected,remove:unexpected,async *read(){yield await unexpected();}},
    assets:{tier:"tier1",scan:unexpected},hosting:{verifyDomain:unexpected},
    production:{adapter,activePolicyVersion:()=>control.policy,async exchange(serve,host,path){
      expect(db.isTransaction).toBe(false);
      control.paths.push(path);
      const reply=serve(host,path,"GET");
      if (control.paths.length===1) control.hook();
      return path===control.bad ? {...reply,body:Buffer.alloc(0)} : reply;
    }}});
  const poll=()=>worker().poll();
  async function call(path:string,body?:Row,idemKey:string=randomUUID()) {
    const result=await handleHostingRoute(repo,undefined,{tenantId,traceId:"test",method:body?"POST":"GET",
      query:new URLSearchParams(),reserved:[],subPath:"/sites/site-default/hosting/"+path,idemKey},
      async()=>actorId,async()=>body,retire,()=>control.policy,adapter);
    return result!;
  }
  const archive=()=>repo.siteRegistry({...scope,action:{kind:"archive",siteId,revision:1}});
  const capture=()=>call("releases",{expectedWorkspaceRevision:1,expectedSiteRevision:1,
    expectedBaseGeneration:env().generation,expectedBaseReleaseId:env().current_release_id,assetUploadIds:[]});
  const ids:string[]=[];
  for(let i=0;i<count;i++){
    state.site.headline="Shop "+i;
    save([product.id]);
    const {id,bundleKey,contentManifestSha256}= (await capture()).body;
    ids.push(String(id));
    const path="releases/"+id+"/";
    const staging=call(path+"preview",{expectedReleaseVersion:1,expectedPreviewGeneration:i,expectedPreviewReleaseId:ids[i-1]??null});
    if(race==="preview") await Promise.all([staging,expect(Promise.resolve().then(()=>Promise.resolve()).then(()=>archive())).rejects.toMatchObject(blocked)]);
    await staging;
    expect(await poll()).toBe("succeeded");
    await call(path+"submit",{expectedReleaseVersion:2,bundleKey,contentManifestSha256});
    const approved=await call(path+"approve",{expectedReleaseVersion:3,bundleKey,contentManifestSha256,
      expectedBaseGeneration:i,expectedBaseReleaseId:ids[i-1]??null,expectedDomainBindingId:"production",
      expectedDomainGeneration:3,expectedPolicyVersion:"p"});
    if(race==="publish") await call("environments/preview/unpublish",{expectedGeneration:1,expectedPreviousReleaseId:id,reason:"isolate"});
    const publishing=call(path+"publish",{expectedReleaseVersion:4,expectedProductionGeneration:i,expectedPreviousReleaseId:ids[i-1]??null,
      approvalDigest:approved.body.approvalDigest,reason:"ship"});
    if(race==="publish") await Promise.all([publishing,expect(Promise.resolve().then(()=>Promise.resolve()).then(()=>archive())).rejects.toMatchObject(blocked)]);
    await publishing;
    expect(await poll()).toBe("succeeded");
  }
  control.paths=[];
  const [target,live]=ids;
  async function preview(id=target){
    const view=(await call("releases/"+id+"/rollback-preview")).body;
    return {expectedProductionGeneration:view.currentProductionGeneration,expectedPreviousReleaseId:view.incumbentReleaseId,
      confirmedWithdrawnProductIds:view.withdrawnProductIds,rollbackPreviewDigest:view.rollbackPreviewDigest,reason:"restore"};
  }
  const body=count>1?await preview():{};
  const post=(changes:Row={},key?:string,id=target)=>call("releases/"+id+"/rollback",{...body,...changes},key);
  const remove=(name:string,changes:Row={},key?:string)=>call("environments/"+name+"/unpublish",{
    expectedGeneration:env(name).generation,expectedPreviousReleaseId:env(name).current_release_id,reason:"offline",...changes},key);
  const role=(name:string)=>db.prepare("UPDATE memberships SET role=?").run(name);
  const events=()=>db.prepare("SELECT payload_json FROM outbox_events WHERE event_type LIKE 'release.v1.%' ORDER BY rowid").all()
    .map(e=>JSON.parse(String(e.payload_json)));
  async function serve(path="/",name="production"){
    const host=name+".example";
    const socket=Object.assign(Object.create(TLSSocket.prototype),{encrypted:true,servername:host});
    let status=0;
    await storefront(db,adapter,{authorize:async()=>true},"studio.example")(
      {socket,headers:{host},headersDistinct:{host:[host]},method:"GET",url:path} as never,
      {writeHead(n:number){status=n;},end(){}} as never);
    return status;
  }
  return {repo,db,scope,product,env,row,job,one,call,post,preview,remove,poll,archive,capture,save,control,adapter,retire,
    role,events,body,target,live,serve};
}

it.each(["owner","admin"])("locks %s fast rollback and reconciles one displaced activation",async role=>{
  const f=await fixture();
  const {db,post,job,row,body,target,live,control,env}=f;
  f.role(role);
  const [a,b]=await Promise.all([post({},"same"),post({},"same")]);
  expect(a).toEqual(b);
  expect(a.status).toBe(202);
  const id=String(a.body.releaseId),j=String(a.body.jobId);
  expect(a.body).toMatchObject({releaseNumber:3,version:1});
  expect(job(j)).toMatchObject({expected_domain_generation:null,expected_generation:2,expected_release_version:1,
    expected_previous_release_id:live,operation:"production_rollback",target_id:id});
  const r=row(id);
  expect(r).toMatchObject({kind:"rollback",status:"publishing",version:1,approved_by:null,approval_digest:null,
    approved_domain_binding_id:null,approved_domain_generation:null,approved_policy_version:null,approved_at:null,
    fast_path_domain_generation:3,rollback_of_release_id:target,confirmed_withdrawn_products_sha256:hash([])});
  expect(r.rollback_fast_path_digest).toBe(hash([f.scope.actorId,"restore",target,live,
    [r.bundle_key,r.content_manifest_sha256],"production",[3,2],"p",hash([])]));
  expect(r.rollback_fast_path_digest).not.toBe(body.rollbackPreviewDigest);
  await expect(post({reason:"other"},"same")).rejects.toMatchObject({code:"IDEMPOTENCY_KEY_CONFLICT"});
  f.role("operator");
  await expect(post({},"same")).rejects.toMatchObject({code:"PERMISSION_DENIED",statusCode:403});
  await expect(post()).rejects.toMatchObject({code:"PERMISSION_DENIED"});
  f.role(role);
  const sibling=env("preview");
  expect(await f.poll()).toBe("succeeded");
  expect(env()).toMatchObject({generation:3,current_release_id:id});
  expect(env("preview")).toEqual(sibling);
  expect(row(id)).toMatchObject({status:"published",version:2});
  expect(row(live)).toMatchObject({status:"rolled_back",version:7});
  expect(row(target).status).toBe("published");
  for(const file of JSON.parse(String(r.content_manifest_json)).files){
    expect(control.paths).toContain("/"+file.path);
    expect(control.paths).toContain("/v/"+String(r.bundle_key).slice(0,16)+"/"+file.path);
  }
  const [first,last]=f.events().slice(-2);
  expect(first.type).toBe("release.v1.published");
  expect(last).toMatchObject({type:"release.v1.rolled_back",stream_seq:first.stream_seq+1,
    data:{displaced_release_id:live,displaced_release_version:7,release_id:id,release_version:2}});
  expect(first.event_id).not.toBe(last.event_id);
  expect(f.one("SELECT * FROM hosted_activations WHERE job_id=?",j)).toMatchObject({displaced_by_rollback:1,reason:"restore"});
  db.prepare("UPDATE hosted_jobs SET status='running',lease_expires_at=NULL WHERE job_id=?").run(j);
  expect(await f.poll()).toBe("succeeded");
  expect(f.events().at(-1)).toEqual(last);
  await post(await f.preview(live),"reuse",live);
  expect(await f.poll()).toBe("succeeded");
  expect(row(live).status).toBe("rolled_back");
  const verification=await f.repo.mediaTransaction(f.scope,enqueueVerification(f.scope,"production",3));
  expect(job(verification.jobId).expected_domain_generation).toBe(3);
});

it("binds each disclosure field on both sides of the queue",async()=>{
  const f=await fixture();
  const {scope,target,row,body,env,db}=f;
  const before=env();
  const tuple=[scope.tenantId,scope.siteId,2,f.live,target,row(target).bundle_key,row(target).content_manifest_sha256,[],"8b-Permissive-Withdrawal"];
  expect(body.rollbackPreviewDigest).toBe(hash(tuple));
  const evidence=tuple.map((_,i)=>hash(tuple.with(i,i===2?3:i===7?["extra"]:"changed")));
  for(const value of [...evidence,undefined,"xyz"]){
    await expect(f.post({rollbackPreviewDigest:value})).rejects.toMatchObject({code:stale,statusCode:409});
    const j=String((await f.post()).body.jobId);
    db.prepare("UPDATE hosted_jobs SET progress_json=? WHERE job_id=?").run(JSON.stringify({accepted:{rollbackPreviewDigest:value}}),j);
    expect(await f.poll()).toBe("failed");
    expect(f.job(j).safe_error_code).toBe(stale);
    expect(env()).toEqual(before);
  }
});

it("preserves private evidence across retry and worker restart",async()=>{
  const f=await fixture();
  const j=String((await f.post()).body.jobId);
  const accepted=JSON.stringify({accepted:{rollbackPreviewDigest:f.body.rollbackPreviewDigest}});
  expect(f.job(j).progress_json).toBe(accepted);
  vi.spyOn(f.adapter,"resolveServingMap").mockRejectedValueOnce(Error("temporary"));
  expect(await f.poll()).toBe("queued");
  expect(f.job(j).progress_json).toBe(accepted);
  expect(JSON.stringify(await f.call("jobs/"+j))).not.toContain("accepted");
  f.db.prepare("UPDATE hosted_jobs SET next_run_at=created_at WHERE job_id=?").run(j);
  expect(await f.poll()).toBe("succeeded");
  expect(f.job(j).progress_json).toBe(accepted);
  expect(await f.poll()).toBeUndefined();
});

it("requires renewed withdrawal disclosure at enqueue and commit",async()=>{
  const f=await fixture();
  const j=String((await f.post()).body.jobId);
  f.save([]);
  await expect(f.post()).rejects.toMatchObject({code:stale,statusCode:409});
  expect(await f.poll()).toBe("failed");
  expect(f.job(j).safe_error_code).toBe(stale);
  const fresh=await f.preview();
  expect(fresh.confirmedWithdrawnProductIds).toEqual([f.product.id]);
  await expect(f.post({...fresh,confirmedWithdrawnProductIds:[]})).rejects.toMatchObject({code:stale});
  await f.post(fresh);
  expect(await f.poll()).toBe("succeeded");
});

it.each([
  ["renewal","UPDATE hosted_domains SET domain_generation=4","APPROVAL_STALE_DOMAIN"],
  ["host","UPDATE hosted_domains SET hostname='other.example' WHERE environment='production'","APPROVAL_STALE_DOMAIN"],
  ["proof","UPDATE hosted_domains SET expires_at='2020-01-01T00:00:00.000Z'","DOMAIN_PROOF_EXPIRED"],
  ["actor","UPDATE memberships SET role='operator'","PERMISSION_DENIED"],
  ["policy","","APPROVAL_STALE_POLICY"],
  ["base","UPDATE hosted_releases SET base_generation=1 WHERE kind='rollback'",conflict],
  ["previous","UPDATE hosted_releases SET base_release_id=NULL WHERE kind='rollback'",conflict],
  ["generation","UPDATE site_environments SET generation=8 WHERE environment='production'",conflict],
  ["predecessor","UPDATE site_environments SET current_release_id=(SELECT id FROM hosted_releases WHERE release_number=1) WHERE environment='production'",conflict],
  ["probe","","RELEASE_CHECK_FAILED"],
  ["digest","UPDATE hosted_releases SET reason='other' WHERE kind='rollback'","RELEASE_CHECK_FAILED"]
])("refuses %s drift during private probe",async(kind,sql,code)=>{
  const f=await fixture();
  const j=String((await f.post()).body.jobId);
  let before=f.env();
  f.control.hook=()=>{if(sql) f.db.exec(sql); before=f.env();};
  if(kind==="policy") f.control.policy="other";
  if(kind==="probe") f.control.bad="/assets/site.css";
  expect(await f.poll()).toBe("failed");
  expect(f.job(j).safe_error_code).toBe(code);
  expect(f.env()).toEqual(before);
  if(kind==="probe") expect(f.one("SELECT * FROM hosted_release_checks WHERE job_id=?",j).check_stage).toBe("health_probe");
  if(kind==="host"||kind==="proof") await expect(f.post()).rejects.toMatchObject({code});
});

it("rejects stale pairs, current target, absent bytes and missing reason",async()=>{
  const f=await fixture();
  await expect(f.post({expectedProductionGeneration:1})).rejects.toMatchObject({code:conflict});
  await expect(f.post({expectedPreviousReleaseId:null})).rejects.toMatchObject({code:conflict});
  await expect(f.preview(f.live)).rejects.toMatchObject({code:"INVALID_STATE"});
  await expect(f.post({reason:" "})).rejects.toMatchObject({code:"VALIDATION_FAILED"});
  vi.spyOn(f.adapter,"resolveServingMap").mockRejectedValueOnce(Error("missing"));
  await expect(f.post()).rejects.toThrow("missing");
  expect(f.env().current_release_id).toBe(f.live);
});

it.each(["production","preview"])("removes only degraded %s without proof",async name=>{
  const f=await fixture();
  const other=name==="production"?"preview":"production",sibling=f.env(other);
  await expect(f.remove(name,{expectedGeneration:1})).rejects.toMatchObject({code:conflict});
  await expect(f.remove(name,{expectedPreviousReleaseId:null})).rejects.toMatchObject({code:conflict});
  await expect(f.remove(name,{reason:" "})).rejects.toMatchObject({code:"VALIDATION_FAILED"});
  f.db.prepare("UPDATE site_environments SET status='degraded' WHERE environment=?").run(name);
  f.db.prepare("UPDATE hosted_domains SET expires_at='2020-01-01' WHERE environment=?").run(name);
  const result=await f.remove(name,{},"off");
  expect(result.status).toBe(200);
  expect(await f.remove(name,{expectedGeneration:2,expectedPreviousReleaseId:f.live},"off")).toEqual({status:200,body:result.body});
  expect(f.retire).toHaveBeenCalledTimes(1);
  expect(f.env(name)).toMatchObject({current_release_id:null,status:"unpublished",generation:3,active_domain_binding_id:null,
    active_domain_generation:null,active_bundle_key:null,active_content_manifest_sha256:null,activated_at:null,
    health_status:"unobserved",health_source:"none",health_checked_at:null,health_fresh_until:null,
    health_checked_generation:null,health_detail_code:null});
  expect(f.env(other)).toEqual(sibling);
  expect(f.one("SELECT * FROM audit_logs WHERE action='hosting.unpublish'").reason).toBe("offline");
  expect(f.one("SELECT * FROM hosted_activations WHERE operation='unpublish'").environment).toBe(name);
  expect(f.events().at(-1).type).toBe("release.v1.unpublished");
});

it("rolls back after removal without displacement",async()=>{
  const f=await fixture();
  await f.remove("production");
  const before=f.row(f.live);
  await f.post(await f.preview());
  expect(await f.poll()).toBe("succeeded");
  expect(f.events().at(-1).data).toMatchObject({displaced_release_id:null,displaced_release_version:null});
  expect(f.one("SELECT * FROM hosted_activations WHERE operation='rollback'").displaced_by_rollback).toBe(0);
  expect(f.row(f.live)).toEqual(before);
});

it.each(["product","asset","release"])("prioritizes %s revocation over stale disclosure and denies serving",async kind=>{
  const f=await fixture();
  const {db,scope,target,live,product}=f;
  const asset="c".repeat(64);
  function bindAsset(){
    db.prepare("INSERT INTO hosted_asset_objects VALUES (?,?,?,'image/png',1,1,1,'tier1_structural',1,'tier1_double_pass',?)")
      .run(scope.tenantId,scope.siteId,asset,scope.now);
    db.prepare(`INSERT INTO hosted_media_uploads(tenant_id,site_id,upload_id,product_id,media_ref_id,source_revision,input_sha256,
      consent_recorded,validation_state,sanitized_sha256,uploaded_by,created_at,updated_at)
      VALUES (?,?,'upload',?,'media',1,?,1,'verified',?,?,?,?)`)
      .run(scope.tenantId,scope.siteId,product.id,asset,asset,scope.actorId,scope.now,scope.now);
    for(const id of [target,live]) db.prepare("INSERT INTO hosted_release_assets VALUES (?,?,?,?,'media','upload',?)")
      .run(scope.tenantId,scope.siteId,id,product.id,asset);
  }
  const j=String((await f.post()).body.jobId);
  expect(await f.serve()).toBe(200);
  f.control.hook=()=>{
    if(kind==="asset") bindAsset();
    f.save([]);
    for(const value of kind==="release"?[target,live]:[kind==="product"?product.id:asset]){
      db.prepare(`INSERT INTO hosted_content_revocations(tenant_id,revocation_id,site_id,target_kind,target_id,reason,revoked_by,revoked_at)
        VALUES (?,?,?,?,?,'remove',?,?)`).run(scope.tenantId,randomUUID(),scope.siteId,kind,value,scope.actorId,scope.now);
    }
  };
  expect(await f.poll()).toBe("failed");
  expect(f.job(j).safe_error_code).toBe(revoked);
  await expect(f.post()).rejects.toMatchObject({code:revoked,statusCode:422});
  expect(await f.serve()).toBe(410);
});

const blocked={code:"SITE_HOSTING_ACTIVE",statusCode:409};
it.each(["production","preview"])("blocks archive on %s alone and retires versioned paths",async name=>{
  const f=await fixture();
  const path="/v/"+String(f.row(f.live).bundle_key).slice(0,16)+"/assets/site.css";
  expect(await f.serve(path,name)).toBe(200);
  await f.remove(name==="production"?"preview":"production");
  await expect(f.archive()).rejects.toMatchObject(blocked);
  f.db.prepare("UPDATE site_environments SET status='degraded' WHERE environment=?").run(name);
  await expect(f.archive()).rejects.toMatchObject(blocked);
  await f.remove(name);
  expect(await f.serve(path,name)).not.toBe(200);
  await f.archive();
  expect(f.one("SELECT lifecycle_status FROM sites").lifecycle_status).toBe("archived");
});

it.each(["preview_stage","production_publish","production_rollback"])("serializes archive against queued/running %s",async op=>{
  const f=await fixture(0);
  const id=String((await f.capture()).body.id);
  const path="releases/"+id+"/preview";
  const request={expectedReleaseVersion:1,expectedPreviewGeneration:0,expectedPreviewReleaseId:null};
  const queued=f.call(path,request);
  await queued;
  f.db.prepare("UPDATE hosted_jobs SET operation=?").run(op);
  await expect(f.archive()).rejects.toMatchObject(blocked);
  f.db.exec("UPDATE hosted_jobs SET status='running'");
  await expect(f.archive()).rejects.toMatchObject(blocked);
  f.db.exec("UPDATE hosted_jobs SET status='failed'");
  await f.archive();
  await expect(f.call(path,request)).rejects.toMatchObject({code:"SITE_NOT_FOUND"});
});

it("refuses a new grant after preview retirement",async()=>{
  const f=await fixture();
  const input={...f.scope,method:"POST",action:"preview-access",id:f.live,body:{expectedPreviewGeneration:2},
    reserved:[],query:new URLSearchParams(),subPath:"/sites/site-default/hosting/releases/"+f.live+"/preview-access",idemKey:""};
  expect((await f.repo.hosting(input)).body.previewGeneration).toBe(2);
  await f.remove("preview");
  await expect(f.repo.hosting(input)).rejects.toMatchObject({code:conflict});
  expect(await f.serve("/","preview")).not.toBe(200);
  expect(await f.serve()).toBe(200);
});

it("rolls back both event writes and displacement on an outbox failure",async()=>{
  const f=await fixture();
  await f.post();
  const before=f.env(),events=f.events(),old=f.row(f.live);
  f.db.exec(`CREATE TEMP TRIGGER stop_pair BEFORE INSERT ON outbox_events WHEN NEW.event_type='release.v1.rolled_back'
    BEGIN SELECT RAISE(ABORT,'event interrupted'); END`);
  await expect(f.poll()).rejects.toThrow("event interrupted");
  expect(f.env()).toEqual(before);
  expect(f.events()).toEqual(events);
  expect(f.row(f.live)).toEqual(old);
});

it("rejects the job after lease loss without changing traffic",async()=>{
  const f=await fixture();
  const j=String((await f.post()).body.jobId);
  const before=f.env();
  f.control.hook=()=>{f.db.prepare("UPDATE hosted_jobs SET lease_epoch=lease_epoch+1 WHERE job_id=?").run(j);};
  expect(await f.poll()).toBe("running");
  expect(f.env()).toEqual(before);
});

it("rejects targets absent from the production ledger",async()=>{
  const f=await fixture();
  const draft=String((await f.capture()).body.id);
  await expect(f.post({},"draft",draft)).rejects.toMatchObject({code:"INVALID_STATE"});
});

it("requires the sorted list hash even with the original accepted digest",async()=>{
  const f=await fixture();
  const j=String((await f.post()).body.jobId);
  f.db.prepare("UPDATE hosted_releases SET confirmed_withdrawn_products_sha256=? WHERE kind='rollback'").run(hash(["x"]));
  expect(await f.poll()).toBe("failed");
  expect(f.job(j).safe_error_code).toBe(stale);
  expect(f.env().current_release_id).toBe(f.live);
});

it.each(["preview","publish"] as const)("orders archive against a real %s enqueue",async race=>{
  const f=await fixture(1,race);
  expect(f.env().status).toBe("live");
  expect(f.one("SELECT lifecycle_status FROM sites").lifecycle_status).not.toBe("archived");
});
