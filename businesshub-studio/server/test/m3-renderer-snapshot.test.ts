import { randomUUID,createHash } from "node:crypto";
import { afterEach, expect, it } from "vitest";
import { socketCounts } from "./v2-offline-guard.mjs";
import { SqliteRepository } from "../src/db/repository.js";
import { handleHostingRoute } from "../src/modules/hosting/routes.js";
import { render, sellerLink } from "../src/modules/hosting/renderer.js";
import { buildManifest } from "../src/modules/hosting/manifest.js";
import * as golden from "../../app/src/domain/staticExport";
import { rollbackPreviewSchema } from "../../app/src/domain/hostedPublishing";

const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const repos:SqliteRepository[]=[];
afterEach(()=>{
  for (const repo of repos.splice(0)) repo.db.close();
  expect(socketCounts().external).toBe(0);
});

async function setup() {
  const repo=new SqliteRepository();
  repos.push(repo);
  const {db}=repo;
  const {tenant,user}=await repo.registerUserWithTenant({email:"stage@example.invalid",displayName:"Stage",password:randomUUID(),tenantName:"Shop"});
  const t=tenant.id, s="site-default", actor=user.id;
  const state=JSON.parse(String(db.prepare("SELECT state_json FROM tenant_workspaces").get()?.state_json));
  const p=state.products[0], q=state.products[1];
  Object.assign(p,{name:"A <B> & 'C'",description:'"><script>bad()</script>',status:"ready",palette:"sage",media:[],
    externalUrl:"https://merchant.example/shop?a=1&b=2",privateNotes:"PRIVATE",stock:123456,seoTitle:"PRIVATE",cost:"PRIVATE"});
  Object.assign(q,{status:"ready",media:[]});
  Object.assign(state.site,{generated:true,productIds:[p.id],brand:"A & B",headline:"<Head>",externalStoreUrl:"http://store.example/buy",
    faqItems:[{q:"Q?",a:"<A>"}],shippingPolicy:"<ship>",previewCredential:"PRIVATE"});
  const save=()=>db.prepare("UPDATE tenant_workspaces SET state_json=? WHERE tenant_id=?").run(JSON.stringify(state),t);
  save();
  const domain=(env:string)=>db.prepare(`INSERT INTO hosted_domains(tenant_id,site_id,id,environment,kind,hostname,is_primary,status,
    domain_generation,ownership_verified_at,tls_verified_at,expires_at,created_by,created_at,updated_at)
    VALUES (?,?,?,?,'custom',?,1,'ready',1,'2026-01-01','2026-01-01','2099-01-01',?,'now','now')`).run(t,s,env,env,env+".merchant.example",actor);
  const body={expectedWorkspaceRevision:1,expectedSiteRevision:1,expectedBaseGeneration:0,expectedBaseReleaseId:null,assetUploadIds:[]};
  const call=async(path:string,method="GET",payload:unknown=undefined,idemKey=randomUUID(),who=actor)=>{
    const [suffix,params]=path.split("?");
    const result=await handleHostingRoute(repo,undefined,{tenantId:t,method,traceId:"trace",reserved:[],idemKey,
      subPath:"/sites/"+s+"/hosting/releases"+suffix,query:new URLSearchParams(params)},async()=>who,async()=>payload);
    expect(result?.status).toBe(method==="GET"?200:201);
    return result!.body;
  };
  const post=(extra={},key=randomUUID())=>call("","POST",{...body,...extra},key);
  const row=(id:unknown)=>db.prepare("SELECT * FROM hosted_releases WHERE id=?").get(String(id))!;
  return {db,t,s,actor,state,p,q,save,domain,post,call,row,body};
}

it("requires fresh preview, freezes both hosts deterministically and matches the static exporter public subset",async()=>{
  const {db,state,domain,post,row,call,p}=await setup();
  await expect(post()).rejects.toMatchObject({code:"PREVIEW_DOMAIN_NOT_READY",statusCode:422});
  domain("preview");
  db.exec("UPDATE hosted_domains SET expires_at='2000-01-01'");
  await expect(post()).rejects.toMatchObject({code:"PREVIEW_DOMAIN_NOT_READY"});
  db.exec("UPDATE hosted_domains SET expires_at='2099-01-01'");
  await expect(post({expectedWorkspaceRevision:2})).rejects.toMatchObject({code:"VERSION_CONFLICT"});
  const key=randomUUID(), first=await post({},key);
  expect(await post({},key)).toEqual(first);
  expect(first).toMatchObject({canonicalDomainEnvironment:"preview",canonicalDomainBindingId:"preview",previewOnlyHost:true});
  domain("production");
  const second=await post(),third=await post();
  expect(second).toMatchObject({canonicalDomainEnvironment:"production",canonicalDomainBindingId:"production",previewOnlyHost:false});
  expect(first.bundleKey).not.toBe(second.bundleKey);
  expect(first.contentManifestSha256).not.toBe(second.contentManifestSha256);
  expect(row(third.id).content_manifest_json).toBe(row(second.id).content_manifest_json);
  for (const release of [first,second,third]) {
    const r=row(release.id);
    const input=JSON.parse(String(r.frozen_input_json));
    expect(String(r.frozen_input_json)).not.toMatch(/PRIVATE|123456|previewCredential/);
    const files=render(input,String(r.bundle_key),String(r.canonical_host));
    expect(files).toEqual(render(input,String(r.bundle_key),String(r.canonical_host)));
    expect(hash(String(r.content_manifest_json))).toBe(release.contentManifestSha256);
    const manifest=JSON.parse(String(r.content_manifest_json));
    const goldenSite=golden.buildStaticSite(state,"https://"+r.canonical_host);
    for (const file of files) {
      const original=goldenSite.files.find(f=>f.path===file.path)!.content;
      expect(manifest.files).toContainEqual({path:file.path,bytes:Buffer.byteLength(file.content),sha256:hash(file.content),mimeType:file.mimeType});
      if (file.path.endsWith(".html")) {
        expect(file.content).not.toMatch(/<script| style=|PRIVATE|123456/);
        expect(file.content).toContain('class="'+(file.path==="index.html"?"mini-product":"detail-media")+' palette-sage"');
        for (const match of file.content.matchAll(/(?:href|src)="([^"]+)"/g)) {
          if (/^https?:/.test(match[1])) expect(original).toContain(match[1]);
          else expect(match[1].startsWith("/v/"+String(r.bundle_key).slice(0,16)+"/")).toBe(true);
        }
        expect(file.content).toContain(golden.escapeHtml(p.name));
        expect(file.content).toContain(golden.escapeHtml(file.path==="index.html"?state.site.externalStoreUrl:p.externalUrl));
      } else expect(file.content).toBe(file.path==="sitemap.xml"?original.replace("/index.html</loc>","/</loc>"):original);
    }
  }
  db.exec("UPDATE hosted_domains SET status='suspended' WHERE environment='production'");
  expect(await post()).toMatchObject({previewOnlyHost:true,bundleKey:first.bundleKey});
  await expect(post({expectedBaseReleaseId:"wrong"})).rejects.toMatchObject({code:"VERSION_CONFLICT"});
  await expect(call("/missing")).rejects.toMatchObject({code:"RELEASE_NOT_FOUND"});
  await expect(call("?limit=51")).rejects.toThrow();
  const page=await call("?limit=1");
  expect(page.releases).toMatchObject([{releaseNumber:4}]);
  expect((await call("?limit=1&cursor="+page.nextCursor)).releases).toMatchObject([{id:third.id}]);
  expect(await call("/"+first.id)).toMatchObject({version:1,status:"draft",checks:[],jobId:null});
  expect((await call("/"+second.id+"/diff?limit=1")).items).toHaveLength(1);
});

it("keeps only ready assigned products and blocks an empty production catalog",async()=>{
  const {db,t,s,domain,post,state,save,p,q}=await setup();
  domain("preview");
  state.site.productIds=[p.id,q.id];
  q.status="draft";
  save();
  db.prepare("INSERT INTO site_product_flags(tenant_id,site_id,product_id,publication_state,featured) VALUES (?,?,?,'excluded',0)").run(t,s,p.id);
  expect((await post()).preflight).toMatchObject({omissions:[p.id,q.id]});
  domain("production");
  await expect(post()).rejects.toMatchObject({code:"RELEASE_CHECK_FAILED",statusCode:422});
  q.status="ready";
  q.sku="../bad";
  save();
  await expect(post()).rejects.toMatchObject({code:"RELEASE_CHECK_FAILED"});
  q.sku=p.sku.toLowerCase();
  db.exec("UPDATE site_product_flags SET publication_state='assigned'");
  save();
  await expect(post()).rejects.toMatchObject({code:"RELEASE_CHECK_FAILED"});
});

it("rejects unsafe destinations without contacting them",()=>{
  for(const link of ["javascript:alert(1)","http://127.1","https://[::1]","https://user:pass@shop.example","http://10.0.0.1","https://localhost"])
    expect(()=>sellerLink(link)).toThrow();
});

it("binds explicit verified uploads across devices and caps product and release bytes",async()=>{
  const {db,t,s,domain,post,p,save,row}=await setup();
  domain("preview");
  p.media=[{id:"photo",order:0,alt:"<alt>"}];
  save();
  await expect(post()).rejects.toMatchObject({code:"RELEASE_MEDIA_MISSING",statusCode:422});
  const digest=hash("photo");
  db.prepare(`INSERT INTO hosted_asset_objects VALUES (?,?,?,'image/png',1,1,5,'tier1_structural',0,'tier1_double_pass','now')`).run(t,s,digest);
  db.prepare(`INSERT INTO hosted_media_uploads(tenant_id,site_id,upload_id,product_id,media_ref_id,source_revision,input_sha256,
    consent_recorded,validation_state,sanitized_sha256,uploaded_by,created_at,updated_at)
    VALUES (?,?,'upload',?,'photo',1,?,1,'verified',?,'device-one','now','now')`).run(t,s,p.id,digest,digest);
  await expect(post({assetUploadIds:[digest]})).rejects.toMatchObject({code:"RELEASE_MEDIA_MISSING"});
  db.exec("UPDATE hosted_media_uploads SET media_ref_id='different'");
  await expect(post({assetUploadIds:["upload"]})).rejects.toMatchObject({code:"RELEASE_MEDIA_MISSING"});
  db.exec("UPDATE hosted_media_uploads SET media_ref_id='photo'");
  const r=row((await post({assetUploadIds:["upload"]})).id);
  const frozen=JSON.parse(String(r.frozen_input_json));
  expect(render(frozen,String(r.bundle_key),String(r.canonical_host))[0].content).toContain("/v/"+String(r.bundle_key).slice(0,16)+"/images/"+digest+".png");
  expect(()=>buildManifest(frozen,String(r.canonical_host),Array.from({length:21},(_,i)=>({
    mediaRefId:String(i),sanitizedSha256:hash(String(i)),mimeType:"image/png",ext:"png",bytes:5242880,
  })))).toThrow("PAYLOAD_TOO_LARGE");
  p.media=Array(6).fill(p.media[0]);
  save();
  await expect(post()).rejects.toMatchObject({code:"PAYLOAD_TOO_LARGE"});
});

it("compares the actual production pointer and then NULL to the same ledger target without writes",async()=>{
  const {db,t,s,domain,post,call,state,save,p,q,actor}=await setup();
  domain("preview"); domain("production");
  const target=await post();
  const path="/"+target.id+"/rollback-preview";
  await expect(call(path)).rejects.toMatchObject({code:"INVALID_STATE"});
  db.prepare(`INSERT INTO hosted_jobs(tenant_id,site_id,job_id,operation,target_id,status,stage,expected_release_version,
    expected_generation,initiating_actor_id,max_attempts,next_run_at,trace_id,created_at,updated_at)
    VALUES (?,?,'job','production_publish',?,'succeeded','done',1,0,?,1,'now','trace','now','now')`).run(t,s,String(target.id),actor);
  db.exec(`INSERT INTO hosted_activations(tenant_id,site_id,environment,generation,base_generation,operation,job_id,new_release_id,
    domain_binding_id,domain_generation,policy_version,frozen_input_sha256,bundle_key,content_manifest_sha256,actor_id,
    approved_by,approved_domain_environment,approved_domain_binding_id,approved_domain_generation,approved_policy_version,approval_digest,occurred_at)
    SELECT tenant_id,site_id,'production',1,0,'publish','job',id,'production',1,'v1',frozen_input_sha256,bundle_key,
    content_manifest_sha256,created_by,'reviewer','production','production',1,'v1',bundle_key,'now' FROM hosted_releases`);
  const live=(id:unknown)=>db.prepare(`UPDATE site_environments SET status='live',generation=generation+1,current_release_id=?,
    active_domain_binding_id='production',active_domain_generation=1,active_bundle_key=(SELECT bundle_key FROM hosted_releases WHERE id=?),
    active_content_manifest_sha256=(SELECT content_manifest_sha256 FROM hosted_releases WHERE id=?),health_status='healthy',
    health_source='pre_commit_probe',activated_at='now' WHERE environment='production'`).run(String(id),String(id),String(id));
  live(target.id);
  await expect(call(path)).rejects.toMatchObject({code:"INVALID_STATE"});
  state.site.productIds=[q.id];save();
  const incumbent=await post({expectedBaseGeneration:1,expectedBaseReleaseId:target.id});
  live(incumbent.id);
  const writes=()=>db.prepare("SELECT total_changes() AS n").get()?.n;
  const check=async(g:number,previous:unknown)=>{
    const before=writes();
    const result=rollbackPreviewSchema.parse(await call(path));
    expect(writes()).toBe(before);
    expect(result.withdrawnProductIds).toEqual([p.id]);
    expect(result.diff.added).toContain(p.id);
    expect(result.rollbackPreviewDigest).toBe(hash(JSON.stringify([t,s,g,previous,target.id,target.bundleKey,
      target.contentManifestSha256,[p.id],"8b-Permissive-Withdrawal"])));
    return result;
  };
  expect((await check(2,incumbent.id)).diff.removed).toContain(q.id);
  expect((await call("/"+incumbent.id+"/diff")).items).toContainEqual(expect.objectContaining({stableItemId:p.id,changeType:"removed"}));
  db.exec(`UPDATE site_environments SET status='unpublished',generation=3,current_release_id=NULL,active_domain_binding_id=NULL,
    active_domain_generation=NULL,active_bundle_key=NULL,active_content_manifest_sha256=NULL,health_status='unobserved',
    health_source='none',activated_at=NULL WHERE environment='production'`);
  expect((await check(3,null)).diff.removed).toEqual([]);
  db.prepare(`INSERT INTO hosted_content_revocations(tenant_id,revocation_id,target_kind,target_id,reason,revoked_by,revoked_at)
    VALUES (?,'rev','product',?,'test',?,'now')`).run(t,p.id,actor);
  expect(await check(3,null)).toMatchObject({eligible:false,revokedTargets:[{targetKind:"product",targetId:p.id}]});
});
