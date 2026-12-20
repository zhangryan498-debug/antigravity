import { createHash,randomBytes,randomUUID } from "node:crypto";
import { TLSSocket } from "node:tls";
import { expect,it,onTestFinished,vi } from "vitest";
import { SqliteRepository, type Row } from "../src/db/repository.js";
import { LocalHostingAdapter } from "../src/modules/hosting/localAdapter.js";
import { handleHostingRoute } from "../src/modules/hosting/routes.js";
import { createJobWorker } from "../src/modules/hosting/jobWorker.js";
import { createOutboxConsumer } from "../src/modules/hosting/outboxConsumer.js";
import { executeDomainVerifyJob,suspendDomain } from "../src/modules/hosting/domainVerifier.js";
import { enqueueVerification } from "../src/modules/hosting/jobQueue.js";
import { previewStorefront } from "../src/modules/hosting/previewAccess.js";
import { intakeAsset,deriveVerifiedAssetObjectKey } from "../src/modules/hosting/mediaIntake.js";

const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64");
const asset=createHash("sha256").update(png).digest("hex");
const image="/images/"+asset+".png";
import { canonical,sha256 } from "../src/modules/hosting/manifest.js";
import { socketCounts } from "./v2-offline-guard.mjs";

const stale = "ROLLBACK_WITHDRAWAL_DISCLOSURE_STALE";
const revoked = "ROLLBACK_CONTAINS_REVOKED_CONTENT";
const conflict = "VERSION_CONFLICT";
const hash = (v:unknown) => sha256(canonical(v));

async function fixture(count=2,race?:'preview'|'publish',pair=false) {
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
  Object.assign(product,{status:"ready",media:[{id:"photo",order:0,alt:"sample"}],sku:"offline"});
  const products=[product.id];
  if(pair){
    const extra={...product,id:"zz-extra",name:"Extra item",sku:"extra",media:[]};
    state.products.push(extra);
    products.unshift(extra.id);
  }
  function save(ids:string[]) {
    state.site.productIds=ids;
    db.prepare("UPDATE tenant_workspaces SET state_json=?").run(JSON.stringify(state));
  }
  save(products);
  const blobs=new Map<string,Buffer>();
  const storage={
    async put(key:string,stream:AsyncIterable<Uint8Array>){
      const chunks:Uint8Array[]=[];
      for await(const chunk of stream) chunks.push(chunk);
      blobs.set(key,Buffer.concat(chunks));
    },
    async *read(key:string){yield blobs.get(key)!;},
    async remove(key:string){blobs.delete(key);}
  };
  const adapter=new LocalHostingAdapter({sqlitePath:":memory:",hostedDataDir:""},storage);
  const origin="https://studio.example";
  const handler=previewStorefront(repo,adapter,origin,randomBytes(32));
  const retire=vi.fn();
  const control={images:new Map<string,Buffer>(),policy:"p",bad:"",paths:[] as string[],hook:()=>{}};
  const unexpected=async ():Promise<never>=>{throw Error("unexpected I/O");};
  const worker=()=>createJobWorker(repo,{
    storage,assets:{tier:"tier1",scan:async bytes=>bytes},hosting:{verifyDomain:unexpected},
    production:{adapter,activePolicyVersion:()=>control.policy,async exchange(serve,host,path){
      expect(db.isTransaction).toBe(false);
      control.paths.push(path);
      const reply=serve(host,path,"GET");
      if(path.endsWith(image)) control.images.set(path,reply.body);
      if (control.paths.length===1) await control.hook();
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
  const upload=await intakeAsset(repo,{...scope,action:"assets",method:"POST",id:"",idemKey:"png",
    subPath:"/sites/site-default/hosting/assets",query:new URLSearchParams(),reserved:[],
    body:{productId:product.id,mediaRefId:"photo",consentConfirmed:true,inputSha256:asset,sourceRevision:1}},
    (async function*(){yield png;})(),storage);
  expect(await poll()).toBe("succeeded");
  const uploadId=String(upload.body.targetId);
  expect(one("SELECT * FROM hosted_media_uploads WHERE upload_id=?",uploadId))
    .toMatchObject({validation_state:"verified",sanitized_sha256:asset});
  expect(blobs.get(deriveVerifiedAssetObjectKey(scope,asset))).toEqual(png);
  const capture=(key?:string)=>call("releases",{expectedWorkspaceRevision:1,expectedSiteRevision:1,
    expectedBaseGeneration:env().generation,expectedBaseReleaseId:env().current_release_id,assetUploadIds:[uploadId]},key);
  const ids:string[]=[];
  for(let i=0;i<count;i++){
    state.site.headline="Shop "+i;
    save(products);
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
  control.images.clear();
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
  async function request(path:string,name:string,cookie="",token?:string){
    const host=name+".example";
    const socket=Object.assign(Object.create(TLSSocket.prototype),{encrypted:true,servername:host});
    let status=0, issued="", content:Buffer|undefined;
    await handler({socket,headers:{host,origin,cookie,"sec-fetch-mode":"navigate","sec-fetch-dest":"document",
      "content-type":"application/x-www-form-urlencoded"},headersDistinct:{host:[host],origin:[origin]},
      method:token?"POST":"GET",url:path,async *iterator(){yield Buffer.from("token="+token);}} as never,
      {writeHead(n:number,headers:Record<string,string>){
        status=n;
        issued=headers["Set-Cookie"]?.split(";")[0]??"";
      },end(bytes?:Buffer){content=bytes;}} as never);
    return {status,issued,content};
  }
  async function grant(){
    const receipt=await call("releases/"+env("preview").current_release_id+"/preview-access",
      {expectedPreviewGeneration:env("preview").generation},"");
    expect(receipt.status).toBe(201);
    const exchange=await request("/__preview-access","preview","",String(receipt.body.token));
    expect(exchange.status).toBe(200);
    expect(Boolean(exchange.issued)).toBe(true);
    return exchange.issued;
  }
  async function serve(path="/",name="production",cookie=""){
    return (await request(path,name,cookie)).status;
  }
  return {repo,db,storage,scope,product,env,row,job,one,call,post,preview,remove,poll,archive,capture,save,control,adapter,retire,
    request,grant,uploadId,role,events,body,target,live,serve};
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
  expect(r).toMatchObject({rollback_fast_path:1,preview_only_host:0,approved_domain_environment:null,self_approved:0,
    canonical_domain_environment:"production",base_generation:2,base_release_id:live,fast_path_policy_version:"p"});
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
  expect(await post({},"same")).toEqual(a);
  const sibling=env("preview");
  expect(await f.poll()).toBe("succeeded");
  expect(env()).toMatchObject({generation:3,current_release_id:id});
  expect(env("preview")).toEqual(sibling);
  expect(row(id)).toMatchObject({status:"published",version:2});
  expect(row(live)).toMatchObject({status:"rolled_back",version:7});
  expect(row(target).status).toBe("published");
  expect(f.one("SELECT * FROM audit_logs WHERE action='hosting.rollback'").reason).toBe("restore");
  expect(f.one("SELECT * FROM audit_logs WHERE action='hosting.published' AND resource_id=?",id).actor_id).toBe(f.scope.actorId);
  for(const file of JSON.parse(String(r.content_manifest_json)).files){
    expect(control.paths).toContain("/"+file.path);
    expect(control.paths).toContain("/v/"+String(r.bundle_key).slice(0,16)+"/"+file.path);
  }
  const versioned="/v/"+String(r.bundle_key).slice(0,16)+image;
  for(const path of [image,versioned]){
    expect(control.images.get(path)).toEqual(png);
    expect((await f.request(path,"production")).content).toEqual(png);
  }
  for(const release of [target,id]){
    expect(f.one("SELECT * FROM hosted_release_assets WHERE release_id=?",release))
      .toMatchObject({upload_id:f.uploadId,media_ref_id:"photo",sanitized_sha256:asset});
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
  const queued=await f.post();
  const j=String(queued.body.jobId);
  const accepted=JSON.stringify({accepted:{rollbackPreviewDigest:f.body.rollbackPreviewDigest}});
  expect(f.job(j).progress_json).toBe(accepted);
  vi.spyOn(f.adapter,"resolveServingMap").mockRejectedValueOnce(Error("temporary"));
  expect(await f.poll()).toBe("queued");
  expect(f.row(String(queued.body.releaseId)).status).toBe("publishing");
  expect(f.one("SELECT * FROM hosted_release_checks WHERE job_id=?",j).detail_code).toBe("ADAPTER_UNAVAILABLE");
  expect(f.job(j).progress_json).toBe(accepted);
  expect(JSON.stringify(await f.call("jobs/"+j))).not.toContain("accepted");
  f.db.prepare("UPDATE hosted_jobs SET next_run_at=created_at WHERE job_id=?").run(j);
  expect(await f.poll()).toBe("succeeded");
  expect(f.job(j).progress_json).toBe(accepted);
  const events=f.events();
  expect(await f.poll()).toBeUndefined();
  expect(f.events()).toEqual(events);
});

it("requires renewed withdrawal disclosure at enqueue and commit",async()=>{
  const f=await fixture();
  const before=f.env();
  const j=String((await f.post()).body.jobId);
  f.save([]);
  await expect(f.post()).rejects.toMatchObject({code:stale,statusCode:409});
  expect(await f.poll()).toBe("failed");
  expect(f.job(j).safe_error_code).toBe(stale);
  expect(f.env()).toEqual(before);
  const fresh=await f.preview();
  expect(fresh.confirmedWithdrawnProductIds).toEqual([f.product.id]);
  await expect(f.post({...fresh,confirmedWithdrawnProductIds:[]})).rejects.toMatchObject({code:stale});
  const accepted=await f.post(fresh);
  expect(f.row(String(accepted.body.releaseId))).toMatchObject({confirmed_withdrawn_products_json:canonical([f.product.id]),
    confirmed_withdrawn_products_sha256:hash([f.product.id])});
  expect(await f.poll()).toBe("succeeded");
});

it.each([
  ["renewal","UPDATE hosted_domains SET domain_generation=4","APPROVAL_STALE_DOMAIN"],
  ["host","UPDATE hosted_domains SET hostname='other.example' WHERE environment='production'","APPROVAL_STALE_DOMAIN"],
  ["proof","UPDATE hosted_domains SET expires_at='2020-01-01T00:00:00.000Z'","DOMAIN_PROOF_EXPIRED"],
  ["actor","UPDATE memberships SET role='operator'","PERMISSION_REVOKED"],
  ["policy","","APPROVAL_STALE_POLICY"],
  ["queued generation","UPDATE hosted_jobs SET expected_generation=8 WHERE operation='production_rollback'",conflict],
  ["queued predecessor","UPDATE hosted_jobs SET expected_previous_release_id=NULL WHERE operation='production_rollback'",conflict],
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
  await expect(f.post({},"unknown","missing")).rejects.toMatchObject({code:"RELEASE_NOT_FOUND",statusCode:404});
  await expect(f.preview(f.live)).rejects.toMatchObject({code:"INVALID_STATE"});
  await expect(f.post({reason:" "})).rejects.toMatchObject({code:"VALIDATION_FAILED"});
  const empty=new LocalHostingAdapter({sqlitePath:":memory:",hostedDataDir:""},{async *read(){yield png;}});
  vi.spyOn(f.adapter,"resolveServingMap").mockImplementationOnce(ref=>empty.resolveServingMap(ref));
  await expect(f.post()).rejects.toMatchObject({code:"RELEASE_CHECK_FAILED"});
  expect(f.one("SELECT count(*) AS n FROM hosted_jobs WHERE operation='production_rollback'").n).toBe(0);
  expect(f.env().current_release_id).toBe(f.live);
});

it.each(["production","preview"])("removes only degraded %s without proof",async name=>{
  const f=await fixture();
  const other=name==="production"?"preview":"production",sibling=f.env(other);
  await expect(f.remove(name,{expectedGeneration:1})).rejects.toMatchObject({code:conflict});
  await expect(f.remove(name,{expectedPreviousReleaseId:null})).rejects.toMatchObject({code:conflict});
  await expect(f.remove(name,{expectedReleaseVersion:6})).rejects.toMatchObject({code:"VALIDATION_FAILED"});
  await expect(f.remove(name,{reason:" "})).rejects.toMatchObject({code:"VALIDATION_FAILED"});
  f.db.prepare("UPDATE site_environments SET status='degraded' WHERE environment=?").run(name);
  f.db.prepare("UPDATE hosted_domains SET expires_at='2020-01-01' WHERE environment=?").run(name);
  const result=await f.remove(name,{},"off");
  expect(result.status).toBe(200);
  expect(await f.remove(name,{expectedGeneration:2,expectedPreviousReleaseId:f.live},"off")).toEqual({status:200,body:result.body});
  expect(f.retire).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({environment:name,domainBindingId:name}));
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
  const [published,rolled]=f.events().slice(-2);
  expect(published.type).toBe("release.v1.published");
  expect(rolled).toMatchObject({type:"release.v1.rolled_back",stream_seq:published.stream_seq+1});
  expect(f.events().at(-1).data).toMatchObject({displaced_release_id:null,displaced_release_version:null});
  expect(f.one("SELECT * FROM hosted_activations WHERE operation='rollback'").displaced_by_rollback).toBe(0);
  expect(f.row(f.live)).toEqual(before);
});

it.each(["product","asset","release"])("prioritizes %s revocation over stale disclosure and denies serving",async kind=>{
  const f=await fixture();
  const {db,scope,target,live,product}=f;
  const before=f.env();
  const j=String((await f.post()).body.jobId);
  const grace="/v/"+String(f.row(target).bundle_key).slice(0,16)+image;
  const retire=vi.spyOn(f.adapter,"retireCaches");
  for(const path of [image,grace]) expect((await f.request(path,"production")).content).toEqual(png);
  expect(await f.serve()).toBe(200);
  f.control.hook=async()=>{
    db.prepare("UPDATE hosted_jobs SET progress_json=? WHERE job_id=?").run("bad-json",j);
    f.save([]);
    for(const value of kind==="release"?[target,live]:[kind==="product"?product.id:asset]){
      const result=await handleHostingRoute(f.repo,undefined,{tenantId:scope.tenantId,traceId:"revoke",
        method:"POST",query:new URLSearchParams(),reserved:[],subPath:"/hosting/revocations",idemKey:randomUUID()},
        async()=>scope.actorId,async()=>({siteId:kind==="asset"?null:scope.siteId,targetKind:kind,targetId:value,reason:"remove"}),f.retire);
      expect(result?.status).toBe(201);
    }
  };
  expect(await f.poll()).toBe("failed");
  expect(f.job(j).safe_error_code).toBe(revoked);
  await expect(f.post()).rejects.toMatchObject({code:revoked,statusCode:422});
  const disclosure=await f.call("releases/"+target+"/rollback-preview");
  expect(disclosure.body.eligible).toBe(false);
  expect(disclosure.body.revokedTargets).toContainEqual({targetKind:kind,targetId:kind==="product"?product.id:kind==="asset"?asset:target});
  expect(await f.serve()).toBe(410);
  for(const path of [image,grace]) expect(await f.serve(path)).toBe(410);
  expect(retire).toHaveBeenCalledTimes(3);
  expect(f.env()).toEqual(before);
});

const blocked={code:"SITE_HOSTING_ACTIVE",statusCode:409};
it.each(["production","preview"])("blocks archive on %s alone and retires versioned paths",async name=>{
  const f=await fixture();
  const path="/v/"+String(f.row(f.live).bundle_key).slice(0,16)+"/assets/site.css";
  const cookie=name==="preview"?await f.grant():"";
  expect(await f.serve(path,name,cookie)).toBe(200);
  await f.remove(name==="production"?"preview":"production");
  await expect(f.archive()).rejects.toMatchObject(blocked);
  f.db.prepare("UPDATE site_environments SET status='degraded' WHERE environment=?").run(name);
  await expect(f.archive()).rejects.toMatchObject(blocked);
  await f.remove(name);
  expect(await f.serve(path,name,cookie)).not.toBe(200);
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
  f.db.prepare("UPDATE hosted_jobs SET operation=? WHERE status='queued'").run(op);
  await expect(f.archive()).rejects.toMatchObject(blocked);
  f.db.exec("UPDATE hosted_jobs SET status='running' WHERE status='queued'");
  await expect(f.archive()).rejects.toMatchObject(blocked);
  f.db.exec("UPDATE hosted_jobs SET status='failed' WHERE status='running'");
  await f.archive();
  await expect(f.call(path,request)).rejects.toMatchObject({code:"SITE_NOT_FOUND"});
});

it("invalidates an issued grant across preview retirement and reactivation",async()=>{
  const f=await fixture();
  const input={...f.scope,method:"POST",action:"preview-access",id:f.live,body:{expectedPreviewGeneration:2},
    reserved:[],query:new URLSearchParams(),subPath:"/sites/site-default/hosting/releases/"+f.live+"/preview-access",idemKey:""};
  expect((await f.repo.hosting(input)).body.previewGeneration).toBe(2);
  const cookie=await f.grant(), sibling=f.env();
  expect(await f.serve("/","preview")).toBe(403);
  expect(await f.serve("/","preview",cookie)).toBe(200);
  await f.remove("preview");
  expect(await f.serve("/","preview",cookie)).toBe(410);
  expect(f.env()).toEqual(sibling);
  await expect(f.repo.hosting(input)).rejects.toMatchObject({code:conflict});
  expect(await f.serve("/","preview")).not.toBe(200);
  expect(await f.serve()).toBe(200);
  const next=(await f.capture()).body.id;
  await f.call("releases/"+next+"/preview",{expectedReleaseVersion:1,expectedPreviewGeneration:3,expectedPreviewReleaseId:null});
  expect(await f.poll()).toBe("succeeded");
  expect(await f.serve("/","preview",cookie)).toBe(403);
  expect(await f.serve("/","preview",await f.grant())).toBe(200);
  expect(f.env()).toEqual(sibling);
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

it("requires a fresh authorized rollback after revocation terminates the old job",async()=>{
  const f=await fixture();
  const before=f.env();
  const queued=await f.post({},"old");
  f.role("operator");
  await expect(f.post({},"old")).rejects.toMatchObject({statusCode:403,code:"PERMISSION_DENIED"});
  expect(await f.preview()).toEqual(f.body);
  expect(await f.poll()).toBe("failed");
  expect(f.job(String(queued.body.jobId)).safe_error_code).toBe("PERMISSION_REVOKED");
  expect(f.env()).toEqual(before);
  f.role("admin");
  const fresh=await f.post(await f.preview(),"new");
  expect(fresh.body.jobId).not.toBe(queued.body.jobId);
  expect(await f.poll()).toBe("succeeded");
  expect(f.env().current_release_id).toBe(fresh.body.releaseId);
});

it("rejects corrupt versioned image bytes during C161 without switching",async()=>{
  const f=await fixture();
  const before=f.env();
  f.control.bad="/v/"+String(f.row(f.target).bundle_key).slice(0,16)+image;
  const j=String((await f.post()).body.jobId);
  expect(await f.poll()).toBe("failed");
  expect(f.job(j).safe_error_code).toBe("RELEASE_CHECK_FAILED");
  expect(f.one("SELECT * FROM hosted_release_checks WHERE job_id=?",j).check_stage).toBe("health_probe");
  expect(f.env()).toEqual(before);
});

it("keeps a competing activation when a second rollback loses its base",async()=>{
  const f=await fixture();
  const first=await f.post(), second=await f.post();
  expect(await f.poll()).toBe("succeeded");
  const winner=f.env();
  expect(await f.poll()).toBe("failed");
  const loser=[first,second].find(x=>x.body.releaseId!==winner.current_release_id)!;
  expect(f.job(String(loser.body.jobId)).safe_error_code).toBe(conflict);
  expect(f.env()).toEqual(winner);
  expect(f.events().filter(e=>e.type==="release.v1.rolled_back")).toHaveLength(1);
});

it("rechecks authorization after the retained-byte read before enqueue",async()=>{
  const f=await fixture();
  const resolve=f.adapter.resolveServingMap.bind(f.adapter);
  vi.spyOn(f.adapter,"resolveServingMap").mockImplementationOnce(async ref=>{
    const files=await resolve(ref);
    f.role("operator");
    return files;
  });
  await expect(f.post()).rejects.toMatchObject({statusCode:403,code:"PERMISSION_DENIED"});
  expect(f.one("SELECT count(*) AS n FROM hosted_jobs WHERE operation='production_rollback'").n).toBe(0);
  expect(f.env().current_release_id).toBe(f.live);
});

it("keeps ordinary edits independent of the frozen historical bytes",async()=>{
  const f=await fixture();
  const legacy=()=>f.one("SELECT current_release_id FROM sites WHERE id='site-default'");
  const before=legacy();
  const historical=f.row(f.target);
  f.product.name="Edited after disclosure";
  f.save([f.product.id]);
  const receipt=await f.post();
  expect(await f.poll()).toBe("succeeded");
  expect(legacy()).toEqual(before);
  expect(f.row(String(receipt.body.releaseId))).toMatchObject({frozen_input_json:historical.frozen_input_json,
    content_manifest_sha256:historical.content_manifest_sha256,bundle_key:historical.bundle_key});
  expect(f.row(f.target)).toEqual(historical);
  expect(f.one("PRAGMA foreign_key_check")).toBeUndefined();
});

it("requires sorted confirmation even when the product set is identical",async()=>{
  const f=await fixture(2,undefined,true);
  const before=f.env();
  f.save([]);
  const fresh=await f.preview();
  const sorted=[f.product.id,"zz-extra"].sort();
  expect(fresh.confirmedWithdrawnProductIds).toEqual(sorted);
  const reversed=[...sorted].reverse();
  await expect(f.post({...fresh,confirmedWithdrawnProductIds:reversed})).rejects.toMatchObject({code:stale,statusCode:409});
  const queued=await f.post(fresh);
  f.db.prepare("UPDATE hosted_releases SET confirmed_withdrawn_products_json=? WHERE id=?")
    .run(canonical(reversed),String(queued.body.releaseId));
  expect(await f.poll()).toBe("failed");
  expect(f.job(String(queued.body.jobId)).safe_error_code).toBe(stale);
  expect(f.env()).toEqual(before);
});

it("rejects missing fields and unparseable persisted progress before CAS",async()=>{
  const f=await fixture();
  const before=f.env();
  const body={...f.body};
  delete body.rollbackPreviewDigest;
  await expect(f.call("releases/"+f.target+"/rollback",body)).rejects.toMatchObject({code:stale,statusCode:409});
  for(const value of ["{}","bad-json"]){
    const j=String((await f.post()).body.jobId);
    f.db.prepare("UPDATE hosted_jobs SET progress_json=? WHERE job_id=?").run(value,j);
    expect(await f.poll()).toBe("failed");
    expect(f.job(j).safe_error_code).toBe(stale);
    expect(f.env()).toEqual(before);
  }
});

// 51CE13CA §5.2.1–6 — B6 capture, rejection, replay and transaction boundaries.
async function review(f:Fixture) {
  const result=await f.capture("create");
  expect(await f.capture("create")).toEqual(result);
  const {id,bundleKey,contentManifestSha256}=result.body;
  const path="releases/"+id+"/";
  await f.call(path+"preview",{expectedReleaseVersion:1,expectedPreviewGeneration:f.env("preview").generation,
    expectedPreviewReleaseId:f.env("preview").current_release_id});
  expect(await f.poll()).toBe("succeeded");
  await f.call(path+"submit",{expectedReleaseVersion:2,bundleKey,contentManifestSha256});
  return path+"reject";
}

const rejectBody={expectedReleaseVersion:3,reason:"fix spelling"};
it("B6 rejects with review permission alone, no ready domain, one event and unchanged frozen bytes",async()=>{
  const f=await fixture(0);
  const path=await review(f);
  const id=path.split("/")[1], before=f.row(id);
  f.role("operator");
  await expect(f.call(path,rejectBody)).rejects.toMatchObject({statusCode:403,code:"PERMISSION_DENIED"});
  f.role("reviewer");
  await expect(f.call(path,rejectBody,"")).rejects.toMatchObject({code:"IDEMPOTENCY_KEY_REQUIRED"});
  for(const body of [{},{expectedReleaseVersion:3},{...rejectBody,reason:" \t"},{...rejectBody,reason:1},
    {...rejectBody,extra:true},...[0,-1,1.5,2**53,"3"].map(expectedReleaseVersion=>({...rejectBody,expectedReleaseVersion}))])
    await expect(f.call(path,body)).rejects.toMatchObject({statusCode:422,code:"VALIDATION_FAILED"});
  await expect(f.call(path,{...rejectBody,expectedReleaseVersion:2})).rejects.toMatchObject({statusCode:409,code:conflict});
  f.db.exec("UPDATE hosted_domains SET expires_at=created_at WHERE environment='production'");
  const result=await f.call(path,rejectBody,"reject");
  expect(result).toEqual({status:200,body:{id,version:4,status:"draft",selfApproved:false,approvalDigest:null}});
  expect(await f.call(path,rejectBody,"reject")).toEqual(result);
  await expect(f.call(path,{...rejectBody,reason:"new"},"reject"))
    .rejects.toMatchObject({statusCode:409,code:"IDEMPOTENCY_KEY_CONFLICT"});
  await expect(f.call(path,{...rejectBody,expectedReleaseVersion:4})).rejects.toMatchObject({statusCode:409,code:"INVALID_STATE"});
  const after=f.row(id);
  for(const key of ["frozen_input_json","frozen_input_sha256","bundle_key","content_manifest_json","content_manifest_sha256"])
    expect(after[key]).toBe(before[key]);
  expect(after).toMatchObject({rejected_by:f.scope.actorId,rejected_at:expect.any(String),approved_by:null,approved_at:null,
    approved_domain_environment:null,approved_domain_binding_id:null,approved_domain_generation:null,approved_policy_version:null,
    approval_digest:null,self_approved:0});
  expect(f.db.prepare("SELECT resource_id,reason FROM audit_logs WHERE action='hosting.reject'").all())
    .toEqual([{resource_id:id,reason:rejectBody.reason}]);
  expect(envelopes(f)).toMatchObject(["created","preview_ready","submitted","rejected"].map((name,i)=>({
    type:"release.v1."+name,stream_seq:i+1,data:{release_id:id,release_version:i+1,generation:i===1?1:0}})));
  expect(f.events()[0].data).toMatchObject({status:"draft",previous_release_id:null,bundle_key:before.bundle_key});
  expect(f.events()[3].data).toMatchObject({status:"draft",approval_digest:null});
  const p=await ordered(f,"rejection");
  expect(p.state().projection.releases[id]).toMatchObject({status:"draft",release_version:4});
});

it.each(["capture","reject"])("B6 rolls back %s through final receipt failure",async action=>{
  const f=await fixture(0);
  const path=action==="reject"?await review(f):"";
  const snapshot=()=>["hosted_releases","hosted_release_items","hosted_site_event_streams","audit_logs","outbox_events",
    "idempotency_keys"].map(t=>f.db.prepare("SELECT * FROM "+t).all());
  const before=snapshot();
  f.db.exec("CREATE TEMP TRIGGER abort_save BEFORE INSERT ON idempotency_keys BEGIN SELECT RAISE(ABORT,'abort_save'); END");
  await expect(path?f.call(path,rejectBody):f.capture()).rejects.toThrow(/abort_save/);
  expect(snapshot()).toEqual(before);
});

// r8 L949–957 — check actual outbox rows, including the producer's sequence before fixture seeding.
type Fixture=Awaited<ReturnType<typeof fixture>>;
function envelopes(f:Fixture) {
  return f.db.prepare("SELECT * FROM outbox_events WHERE event_type LIKE '%.v1.%' ORDER BY rowid").all().map((row,i)=>{
    const e=JSON.parse(String(row.payload_json));
    expect(e).toMatchObject({event_id:row.event_id,stream_seq:i+1,version:1,type:row.event_type,occurred_at:row.occurred_at,
      tenant_id:f.scope.tenantId,site_id:f.scope.siteId,actor_id:row.actor_id,trace_id:row.trace_id});
    if(e.type==="domain.v1.state_changed"){
      expect(e.resource).toEqual({type:"domain",id:e.data.domain_binding_id});
      expect(e.data).toMatchObject({environment:expect.any(String),hostname:expect.any(String),is_primary:expect.any(Boolean),
        domain_status:expect.any(String),domain_generation:expect.any(Number),reason_code:expect.toSatisfy((x:unknown)=>x===null||typeof x==="string")});
    }else{
      expect(e.resource).toEqual({type:"release",id:e.data.release_id});
      expect(e.data).toMatchObject({release_number:expect.any(Number),release_version:expect.any(Number),status:expect.any(String),
        kind:expect.any(String),generation:expect.any(Number),bundle_key:expect.any(String),content_manifest_sha256:expect.any(String)});
      expect(e.data).toHaveProperty("previous_release_id");
    }
    return e;
  });
}

function projection(f:Fixture,name:string) {
  const deliver=createOutboxConsumer(f.repo,name);
  const cursor=()=>f.one("SELECT * FROM hosted_event_consumer_cursors WHERE consumer_id=?",name);
  const state=()=>JSON.parse(String(cursor().resource_watermarks_json));
  const gap=async(event:ReturnType<typeof envelopes>[number])=>{
    const other=projection(f,randomUUID());
    expect(await other.deliver(event)).toEqual({outcome:"gap"});
    expect(other.cursor().last_applied_site_seq).toBe(event.stream_seq);
    expect(cursor().last_applied_site_seq).toBe(event.stream_seq);
    expect(state().projection).toEqual(other.state().projection);
  };
  return {deliver,cursor,state,gap};
}

// The fixture inserts two ready bindings before capture. Deliver their initial state first.
async function ordered(f:Fixture,name:string) {
  const p=projection(f,name);
  for(const [i,environment] of ["preview","production"].entries())
    await p.deliver({...f.events()[0],event_id:randomUUID(),stream_seq:i+1,type:"domain.v1.state_changed",
      data:{environment,domain_binding_id:environment,domain_generation:3,hostname:environment+".example",
        domain_status:"ready",is_primary:true,reason_code:null}});
  const events=envelopes(f).map(e=>({...e,stream_seq:e.stream_seq+2}));
  for(const event of events) expect(await p.deliver(event)).toEqual({outcome:"contiguous"});
  return p;
}

async function pair(f:Fixture,p:ReturnType<typeof projection>) {
  const [a,b]=envelopes(f).slice(-2).map(e=>({...e,stream_seq:e.stream_seq+2}));
  expect(b.stream_seq).toBe(a.stream_seq+1);
  for(const e of [a,b]) expect(await p.deliver(e)).toEqual({outcome:"contiguous"});
  await p.gap(b);
  const reverse=projection(f,"reverse");
  expect(await reverse.deliver(b)).toEqual({outcome:"gap"});
  const before=reverse.state();
  expect(await reverse.deliver(a)).toEqual({outcome:"late"});
  expect(reverse.state()).toEqual(before);
  expect(reverse.cursor().last_applied_site_seq).toBe(b.stream_seq);
  expect(before.projection).toEqual(p.state().projection);
  const saved=reverse.cursor();
  expect(await reverse.deliver(b)).toEqual({outcome:"duplicate"});
  expect(reverse.cursor()).toEqual(saved);
  return [a,b];
}

// #9(b) — rollback pair, with and without the incumbent.
it.each([false,true])("recovers reversed rollback after unpublish %s",async removed=>{
  const f=await fixture();
  const p=await ordered(f,"ordered");
  if(removed){
    await f.remove("production");
    const e=envelopes(f).at(-1);
    await p.deliver({...e,stream_seq:e.stream_seq+2});
    await p.gap({...e,stream_seq:e.stream_seq+2});
  }
  const old=p.state().releases[f.live];
  const {body}=await f.post(await f.preview());
  expect(await f.poll()).toBe("succeeded");
  const [first,last]=await pair(f,p);
  const saved=p.state();
  expect(await p.deliver({...last,event_id:randomUUID(),stream_seq:first.stream_seq})).toEqual({outcome:"late"});
  expect(p.state()).toEqual(saved);
  expect(first.type).toBe("release.v1.published");
  expect(last).toMatchObject({type:"release.v1.rolled_back",data:{release_version:2,rollback_of_release_id:f.target,
    displaced_release_id:removed?null:f.live,displaced_release_version:removed?null:f.row(f.live).version}});
  expect(p.state().releases[String(body.releaseId)]).toEqual([2,last.stream_seq]);
  expect(p.state().releases[f.live]).toEqual(removed?old:[f.row(f.live).version,last.stream_seq]);
});

// r8 L863 / #9 — open tasks survive preview and resolve on successful production activation.
it("isolates failure tasks and projects terminal failure and resolution",async()=>{
  const f=await fixture();
  const p=await ordered(f,"tasks");
  f.control.bad="/assets/site.css";
  const {body}=await f.post();
  expect(await f.poll()).toBe("failed");
  const e=envelopes(f).at(-1);
  expect(e.type).toBe("release.v1.failed");
  const failed={...e,stream_seq:e.stream_seq+2};
  await p.deliver(failed);
  await p.gap(failed);
  const get=()=>f.call("failure-tasks");
  expect(await get()).toMatchObject({status:200,body:{tasks:[{siteId:f.scope.siteId,releaseId:body.releaseId,
    status:"open",safeErrorCode:e.data.safe_error_code,failedAtProductionGeneration:2}]}});
  const other=await f.repo.registerUserWithTenant({email:"other@example.invalid",displayName:"Other",password:randomUUID(),tenantName:"Else"});
  const read=(tenantId:string,actorId:string,siteId:string)=>handleHostingRoute(f.repo,undefined,{
    tenantId,traceId:"read",method:"GET",query:new URLSearchParams(),reserved:[],idemKey:"",
    subPath:"/sites/"+siteId+"/hosting/failure-tasks"},async()=>actorId,async()=>undefined);
  expect((await read(other.tenant.id,other.user.id,"site-default"))?.body).toEqual({tasks:[]});
  await expect(read(f.scope.tenantId,other.user.id,"site-default")).rejects.toMatchObject({code:"SITE_NOT_FOUND"});
  f.db.exec(`INSERT INTO sites(tenant_id,id,slug,name,lifecycle_status,draft_json,releases_json,created_at,updated_at)
    SELECT tenant_id,'sibling','sibling','Sibling','active',draft_json,'[]',created_at,updated_at FROM sites
    WHERE tenant_id=(SELECT tenant_id FROM hosted_failure_tasks)`);
  expect((await read(f.scope.tenantId,f.scope.actorId,"sibling"))?.body).toEqual({tasks:[]});
  f.control.bad="";
  const path=await review(f);
  await f.call(path,rejectBody);
  expect((await get()).body.tasks).toHaveLength(1);
  await f.post(await f.preview());
  expect(await f.poll()).toBe("succeeded");
  expect((await get()).body).toEqual({tasks:[]});
  for(const row of envelopes(f).slice(e.stream_seq)) await p.deliver({...row,stream_seq:row.stream_seq+2});
  await p.gap({...envelopes(f).at(-1),stream_seq:envelopes(f).length+2});
});

// NB-4 / #9(a) — real retire and replacement emissions.
it("advances unused binding on retire and recovers reversed primary replacement",async()=>{
  const f=await fixture(1);
  await f.remove("production");
  const p=await ordered(f,"domains");
  const base={environment:"production",expectedEnvironmentGeneration:2,expectedIncumbentPrimaryId:"production",
    expectedIncumbentPrimaryGeneration:3};
  const add=async(hostname:string)=>String((await f.call("domains",{...base,hostname})).body.id);
  async function next(){
    const e=envelopes(f).at(-1);
    const event={...e,stream_seq:e.stream_seq+2};
    expect(await p.deliver(event)).toEqual({outcome:"contiguous"});
    await p.gap(event);
  }
  const unused=await add("unused.shop.org");
  await next();
  await f.call("domains/"+unused+"/retire",{environment:"production",expectedDomainGeneration:1});
  await next();
  expect(p.state().domains[unused]).toBe(2);
  expect(p.state().projection.domains[unused].domain_status).toBe("retired");
  const candidate=await add("new.shop.org");
  await next();
  f.db.prepare("UPDATE hosted_domains SET status='ready',ownership_verified_at=?,tls_verified_at=?,expires_at=? WHERE id=?")
    .run(f.scope.now,f.scope.now,"2099-01-01T00:00:00.000Z",candidate);
  await f.call("domains/"+candidate+"/promote",{...base,expectedDomainGeneration:1});
  const [old,current]=await pair(f,p);
  expect(old.data).toMatchObject({domain_binding_id:"production",is_primary:false,domain_status:"retired"});
  expect(current.data).toMatchObject({domain_binding_id:candidate,is_primary:true,domain_status:"ready"});
});

// R3/R4 — independently perturb stored health and the consumer image before each fixed-pointer change.
for(const environment of ["production","preview"] as const){
  for(const cause of ["DOMAIN_PROOF_EXPIRED","DOMAIN_PROOF_SUSPENDED","DOMAIN_NOT_READY"] as const){
    it.each(["storage","projection","both","neither"])(environment+" "+cause+" and renewal with %s alert",async mode=>{
      const f=await fixture(1);
      const p=await ordered(f,"health");
      const sibling=environment==="production"?"preview":"production";
      const before=f.env(sibling);
      function alerts(){
        if(mode==="storage"||mode==="both") f.db.prepare(`UPDATE site_environments SET status='degraded',
          health_status='degraded',health_source='post_commit_monitor',health_detail_code='OTHER' WHERE environment=?`).run(environment);
        const state=p.state();
        if(mode==="projection"||mode==="both") Object.assign(state.projection.environments[environment],{
          status:"degraded",health_status:"degraded",health_source:"post_commit_monitor",health_detail_code:"PROJECTED"});
        else Object.assign(state.projection.environments[environment],{status:"live",health_status:"healthy",
          health_source:"pre_commit_probe",health_detail_code:null});
        f.db.prepare("UPDATE hosted_event_consumer_cursors SET resource_watermarks_json=? WHERE consumer_id='health'")
          .run(JSON.stringify(state));
      }
      async function verify(expectedDomainGeneration:number,ok:boolean){
        const {body}=await f.call("domains/"+environment+"/verify",{environment,expectedDomainGeneration});
        const checks={expected:()=>({ownership:"ok",addresses:["192.0.2.1"],cname:""}),txt:async()=>["ok"],
          ingress:async()=>({addresses:["192.0.2.1"]}),tls:async()=>ok};
        const adapter=new LocalHostingAdapter({sqlitePath:":memory:",hostedDataDir:""},f.storage,undefined,checks);
        const job={...f.scope,jobId:String(body.jobId)};
        if(ok){
          const beforeRetry=envelopes(f);
          const tls=checks.tls;
          checks.tls=async()=>{throw Error("offline");};
          expect(await executeDomainVerifyJob(f.repo,job,adapter)).toBe("queued");
          expect(envelopes(f)).toEqual(beforeRetry);
          expect(f.one("SELECT last_error_code FROM hosted_domains WHERE id=?",environment).last_error_code).toBe(cause);
          f.db.prepare("UPDATE hosted_jobs SET next_run_at=? WHERE job_id=?").run(f.scope.now,job.jobId);
          checks.tls=tls;
        }
        expect(await executeDomainVerifyJob(f.repo,job,adapter)).toBe(ok?"succeeded":"failed");
      }
      async function compare(generation:number,reason:string|null){
        const e=envelopes(f).at(-1);
        const event={...e,stream_seq:e.stream_seq+2};
        expect(e.data).toMatchObject({environment,domain_generation:generation,reason_code:reason,
          domain_status:reason===null?"ready":reason==="DOMAIN_NOT_READY"?"failed":"suspended"});
        expect(await p.deliver(event)).toEqual({outcome:"contiguous"});
        await p.gap(event);
        expect(f.env(sibling)).toEqual(before);
        expect(f.env(environment)).toMatchObject({generation:1,active_domain_generation:generation});
        if(mode==="storage"||mode==="both") expect(f.env(environment).health_detail_code).toBe("OTHER");
      }
      alerts();
      if(cause==="DOMAIN_NOT_READY") await verify(3,false);
      else {
        if(cause==="DOMAIN_PROOF_EXPIRED") f.db.prepare("UPDATE hosted_domains SET expires_at=created_at WHERE id=?").run(environment);
        const suspend=()=>f.repo.mediaTransaction(f.scope,suspendDomain(f.scope,environment,3,cause));
        expect(await suspend()).toEqual({changed:true});
        expect(await suspend()).toEqual({changed:false});
      }
      await compare(4,cause);
      alerts();
      await verify(4,true);
      await compare(5,null);
    });
  }
}

// INV-07 / F24 — GET /sites/manifest serialization in all four snapshot/traffic combinations.
it.each([true,false])("keeps sites-index.json v1 byte-identical with snapshot %s",async snapshot=>{
  const f=await fixture(1);
  const {name,slug}=f.one("SELECT name,slug FROM sites");
  const workspace=JSON.parse(String(f.one("SELECT state_json FROM tenant_workspaces").state_json));
  const site={...workspace.site,generated:true};
  const history=[{siteId:f.scope.siteId,id:"static",version:7,createdAt:f.scope.now,site,products:[f.product]}];
  f.db.prepare("UPDATE tenant_workspaces SET state_json=?").run(JSON.stringify({...workspace,site,releases:snapshot?history:[]}));
  f.db.exec("UPDATE sites SET listing_state='listed',listing_delist_source=NULL,auto_maintain_listing=1");
  const bytes=async()=>Buffer.from(JSON.stringify(await f.repo.siteRegistry({...f.scope,action:{kind:"manifest"}}))+"\n");
  const expected=Buffer.from(JSON.stringify({schemaVersion:1,sites:snapshot?
    [{siteId:f.scope.siteId,slug,name,releaseId:"static",releaseVersion:7}]:[]})+"\n");
  expect(await bytes()).toEqual(expected);
  f.db.exec("UPDATE sites SET listing_state='delisted',listing_delist_source='manual',auto_maintain_listing=0");
  expect(await bytes()).toEqual(Buffer.from('{"schemaVersion":1,"sites":[]}\n'));
  expect(f.env().status).toBe("live");
  f.db.exec("UPDATE sites SET listing_state='listed',listing_delist_source=NULL,auto_maintain_listing=1");
  await f.remove("production");
  expect(await bytes()).toEqual(expected);
});
