import { createHash,randomBytes,randomUUID } from "node:crypto";
import { TLSSocket } from "node:tls";
import { expect,it,onTestFinished,vi } from "vitest";
import { SqliteRepository, type Row } from "../src/db/repository.js";
import { LocalHostingAdapter } from "../src/modules/hosting/localAdapter.js";
import { handleHostingRoute } from "../src/modules/hosting/routes.js";
import { createJobWorker } from "../src/modules/hosting/jobWorker.js";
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
  const capture=()=>call("releases",{expectedWorkspaceRevision:1,expectedSiteRevision:1,
    expectedBaseGeneration:env().generation,expectedBaseReleaseId:env().current_release_id,assetUploadIds:[uploadId]});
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
  return {repo,db,scope,product,env,row,job,one,call,post,preview,remove,poll,archive,capture,save,control,adapter,retire,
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
