import { createHash, randomUUID } from "node:crypto";
import { blockedSockets } from "./v2-offline-guard.mjs";
import { request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBusinessHubServer } from "../src/app.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SqliteRepository } from "../src/db/repository.js";
import { handleHostingRoute } from "../src/modules/hosting/routes.js";
import { privateMediaStorage, maxBytes, intakeAsset, deriveQuarantineObjectKey, deriveVerifiedAssetObjectKey } from "../src/modules/hosting/mediaIntake.js";
import { executeAssetValidateJob, validateAsset } from "../src/modules/hosting/assetValidator.js";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const hash = (data:Buffer) => createHash("sha256").update(data).digest("hex");
async function* stream(data:Buffer) { yield data.subarray(0,3); yield data.subarray(3); }
const scanner = async (data:Buffer) => data;
it("measures split PNG and fails closed for tier 2", async()=>{
  await expect(validateAsset(stream(png),hash(png),scanner,"tier1")).resolves.toMatchObject({width:1,height:1,mime:"image/png"});
  await expect(validateAsset(stream(png),hash(png),scanner,"tier2")).rejects.toMatchObject({code:"ADAPTER_UNAVAILABLE"});
});

const siteId="site-default";
const subPath="/sites/site-default/hosting/assets";
const adapter={scan:scanner,tier:"tier1" as const};
const repos:SqliteRepository[]=[];
const servers:Server[]=[];
afterEach(async()=>{
  for(const server of servers.splice(0)) {
    await new Promise<void>(resolve=>server.close(()=>resolve()));
    expect(server.listening).toBe(false);
  }
  for(const r of repos.splice(0)) r.db.close();
  for(const dir of folders.splice(0)) rmSync(dir,{recursive:true,force:true});
  expect(blockedSockets()).toBe(0);
});
async function setup(path?:string) {
  const repo=new SqliteRepository(path);
  repos.push(repo);
  const {db}=repo;
  const {tenant,user}=await repo.registerUserWithTenant({email:"media@example.invalid",displayName:"M",password:randomUUID(),tenantName:"M"});
  const site={tenantId:tenant.id,siteId};
  const state=JSON.parse(String(db.prepare("SELECT state_json FROM tenant_workspaces").get()?.state_json));
  const product=state.products[0];
  product.media=["a","b"].map((id,order)=>({id,order,alt:id}));
  state.site.productIds=[product.id];
  db.prepare("UPDATE tenant_workspaces SET state_json=?").run(JSON.stringify(state));
  const body={productId:product.id,mediaRefId:"a",consentConfirmed:true,inputSha256:hash(png),sourceRevision:1};
  const input={...site,actorId:user.id,method:"POST",subPath,query:new URLSearchParams(),traceId:"trace",reserved:[],
    action:"assets",id:"",idemKey:"first",body};
  const blobs=new Map<string,Buffer>();
  const storage={
    async put(k:string,src:AsyncIterable<Uint8Array>){
      const chunks:Uint8Array[]=[];
      for await (const c of src) chunks.push(c);
      blobs.set(k,Buffer.concat(chunks));
    },
    async *read(k:string){yield* stream(blobs.get(k)!)},
    async remove(k:string){blobs.delete(k)},
  };
  const post=(i:Omit<typeof input,"body"> & {body:unknown}=input,s:AsyncIterable<Uint8Array>=stream(png))=>intakeAsset(repo,i,s,storage);
  const get=(id:string,actor=user.id)=>handleHostingRoute(repo,undefined,{...input,method:"GET",subPath:subPath+"/"+id},
    async()=>actor,async()=>{throw Error("unexpected JSON")});
  const run=(scan=scanner)=>executeAssetValidateJob(repo,{...site,jobId:String(db.prepare("SELECT job_id FROM hosted_jobs ORDER BY rowid DESC").get()?.job_id)},storage,{...adapter,scan});
  const count=(table:string)=>db.prepare("SELECT COUNT(*) AS n FROM "+table).get()?.n;
  for(const table of ["hosted_releases","hosted_release_checks","hosted_activations","site_environments","hosted_failure_tasks","outbox_events"])
    for(const op of ["INSERT","DELETE","UPDATE"]) db.exec(`CREATE TEMP TRIGGER guard_${table}_${op} BEFORE ${op} ON ${table} BEGIN SELECT RAISE(ABORT,'unexpected mutation'); END`);
  return {repo,db,input,post,run,get,site,blobs,count,storage};
}

it("rejects malformed or extra metadata before reading or reserving",async()=>{
  const {input,post,count}=await setup();
  let reads=0;
  async function* source(){reads++;yield png}
  const bad:unknown[]=[
    null,[],{},...Object.keys(input.body).map(key=>Object.fromEntries(Object.entries(input.body).filter(([k])=>k!==key))),
    ...[
      {extra:true},{[Symbol("extra")]:true},{productId:""},{productId:1},{mediaRefId:""},{mediaRefId:false},
      {sourceRevision:0},{sourceRevision:-1},{sourceRevision:1.5},{sourceRevision:"1"},
      {sourceRevision:Number.MAX_SAFE_INTEGER+1},{consentConfirmed:false},{consentConfirmed:"true"},
      {inputSha256:"A".repeat(64)},{inputSha256:"g".repeat(64)},{inputSha256:"a".repeat(63)},
      {inputSha256:"a".repeat(65)},{inputSha256:[input.body.inputSha256]},
    ].map(change=>({...input.body,...change})),
  ];
  for(const body of bad) {
    await expect(post({...input,body},source())).rejects.toMatchObject({statusCode:422,code:"VALIDATION_FAILED"});
  }
  expect(reads).toBe(0);
  for(const table of ["idempotency_keys","hosted_media_uploads","hosted_jobs"]) expect(count(table)).toBe(0);
});

it("replays reordered metadata once and rejects a changed digest without reading again",async()=>{
  const {input,post,count}=await setup();
  let reads=0;
  async function* source(){reads++;yield png}
  const receipt=await post(input,source());
  const {inputSha256,consentConfirmed,sourceRevision,mediaRefId,productId}=input.body;
  const body={inputSha256,consentConfirmed,sourceRevision,mediaRefId,productId};
  expect(await post({...input,body},source())).toEqual(receipt);
  await expect(post({...input,body:{...body,inputSha256:"a".repeat(64)}},source()))
    .rejects.toMatchObject({code:"IDEMPOTENCY_KEY_CONFLICT"});
  expect(reads).toBe(1);
  for(const table of ["idempotency_keys","hosted_media_uploads","hosted_jobs"]) expect(count(table)).toBe(1);
});

it("reserves before consumption, rechecks permissions before replay and deduplicates independent bindings",async()=>{
  const {post,input,db,run,get,blobs,site,count,repo}=await setup();
  async function* source(){
    expect(db.prepare("SELECT validation_state FROM hosted_media_uploads").get()?.validation_state).toBe("reserved");
    expect(count("idempotency_keys")).toBe(1);
    yield png;
  }
  await expect(handleHostingRoute(repo,undefined,input,async()=>input.actorId,async()=>{throw Error("JSON")})).rejects.toMatchObject({statusCode:422});
  const receipt=await post(input,source());
  expect(receipt.status).toBe(202);
  const id=String(receipt.body.targetId);
  expect(blobs.has(deriveQuarantineObjectKey(site,id))).toBe(true);
  expect(await post(input,source())).toEqual(receipt);
  db.exec("UPDATE memberships SET role='viewer'");
  await expect(post()).rejects.toMatchObject({statusCode:403});
  db.exec("UPDATE memberships SET role='owner'");
  expect(await get(id)).toMatchObject({status:200,body:{validationState:"quarantined",bytes:null,width:null,height:null,sanitizedSha256:null,measuredMime:null}});
  await expect(get(hash(png))).rejects.toMatchObject({statusCode:404});
  expect(await run()).toBe("succeeded");
  const verified=await get(id);
  expect(verified?.body).toMatchObject({validationState:"verified",sanitizedSha256:hash(png),bytes:png.length});
  expect(JSON.stringify(verified)).not.toMatch(/quarantine|verified\/|storage/i);
  await post({...input,idemKey:"second",body:{...input.body,mediaRefId:"b"}});
  expect(await run()).toBe("succeeded");
  expect(count("hosted_media_uploads")).toBe(2);
  expect(count("hosted_asset_objects")).toBe(1);
  expect([...blobs.keys()]).toEqual([deriveVerifiedAssetObjectKey(site,hash(png))]);
  expect(db.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='hosting.asset_validate'").get()?.n).toBe(2);
});
it("denies missing consent, unknown binding and quota before reading, abandons oversized or mismatched input",async()=>{
  const {post,input,db,blobs}=await setup();
  let read=false;
  async function* source(){read=true;yield png}
  for(const change of [{consentConfirmed:false},{productId:"other"},{mediaRefId:"other"},{sourceRevision:2}])
    await expect(post({...input,body:{...input.body,...change}},source())).rejects.toBeInstanceOf(Error);
  expect(read).toBe(false);
  await expect(post(input,stream(Buffer.alloc(5242881)))).rejects.toMatchObject({statusCode:413});
  await expect(post(input,stream(Buffer.from("wrong")))).rejects.toMatchObject({statusCode:422});
  expect(blobs.size).toBe(0);
  expect(db.prepare("SELECT COUNT(*) n FROM hosted_media_uploads WHERE validation_state='abandoned'").get()?.n).toBe(2);
  const insert=db.prepare("INSERT INTO hosted_asset_objects VALUES (?,?,?,'image/png',1,1,5242880,'tier1_structural',0,'tier1_double_pass','now')");
  for(let i=0;i<204;i++) insert.run(input.tenantId,siteId,String(i).padStart(64,"0"));
  await expect(post(input,source())).rejects.toMatchObject({statusCode:413});
  expect(read).toBe(false);
});
const transient=async()=>{throw Error("private diagnostic")};
it("redacts retry, retains private quarantine, honors backoff, fences expired lease",async()=>{
  const {post,run,db,blobs}=await setup();
  await post();
  expect(await run(transient)).toBe("queued");
  expect(JSON.stringify(db.prepare("SELECT * FROM hosted_jobs").get())).not.toContain("private diagnostic");
  expect(blobs.size).toBe(1);
  expect(await run()).toBe("queued");
  db.exec("UPDATE hosted_jobs SET next_run_at='2000-01-01T00:00:00Z'");
  expect(await run(async b=>{db.exec("UPDATE hosted_jobs SET lease_expires_at='2000-01-01T00:00:00Z'");return b})).toBe("running");
  expect(db.prepare("SELECT validation_state FROM hosted_media_uploads").get()?.validation_state).toBe("quarantined");
  expect(await run()).toBe("succeeded");
  expect(db.prepare("SELECT lease_epoch FROM hosted_jobs").get()?.lease_epoch).toBe(3);
});
it.each(["succeeded","failed","dead_letter"])("keeps terminal %s immutable",async status=>{
  const {post,run,db,blobs}=await setup();
  await post();
  if(status==="dead_letter") db.exec("UPDATE hosted_jobs SET max_attempts=1");
  expect(await run(status==="succeeded"?scanner:status==="failed"?async()=>Buffer.alloc(0):transient)).toBe(status);
  if(status!=="succeeded") expect(blobs.size).toBe(0);
  const total=()=>db.prepare("SELECT total_changes() n").get()?.n;
  const before=total();
  expect(await run()).toBe(status);
  expect(total()).toBe(before);
});
it.each(["verified","other","abandoned","reserved","rejected","exhausted","quarantined"])("reconciles %s",async state=>{
  const {post,run,db}=await setup();
  await post();
  if(state==="verified" || state==="other"){
    await run();
    db.exec("UPDATE hosted_jobs SET status='queued'");
    if(state==="other") db.exec("UPDATE hosted_media_uploads SET last_job_id=NULL");
  } else {
    db.prepare("UPDATE hosted_media_uploads SET validation_state=?").run(state==="exhausted"?"rejected":state);
    if(["exhausted","quarantined"].includes(state)) db.exec("UPDATE hosted_jobs SET attempt=max_attempts");
  }
  expect(await run()).toBe(state==="verified"?"succeeded":["exhausted","quarantined"].includes(state)?"dead_letter":"failed");
});
it("accepts split JPEG and WebP headers and rejects unsupported, trailing, animated and oversized structures",async()=>{
  const jpeg=Buffer.from("ffd8ffc0000b080001000101011100ffda0008010100003f0001ffd9","hex");
  const webp=Buffer.from("5249464612000000574542505650384c060000002f0000000001","hex");
  for(const data of [jpeg,webp]) await expect(validateAsset(stream(data),hash(data),scanner,"tier1")).resolves.toMatchObject({width:1,height:1});
  const bomb=Buffer.from(png);bomb.writeUInt32BE(99999,16);
  const animated=Buffer.from(webp);animated.write("ANIM",12);
  for(const data of [bomb,animated,Buffer.concat([jpeg,png]),Buffer.from("GIF89a"),Buffer.from("<html>"),Buffer.from("<svg/>")])
    await expect(validateAsset(stream(data),hash(data),scanner,"tier1")).rejects.toMatchObject({statusCode:422});
});
it("retrieves private quarantine after reopening SQLite and permits a second authorized member",async()=>{
  const {mkdtempSync,rmSync}=await import("node:fs");
  const {tmpdir}=await import("node:os");
  const {join}=await import("node:path");
  const dir=mkdtempSync(join(tmpdir(),"m304a-"));
  const path=join(dir,"media.db");
  try {
    const {post,site,storage,repo}=await setup(path);
    const {body}=await post();
    repos.pop();
    repo.db.close();
    const reopened=new SqliteRepository(path);
    try {
      const job={...site,jobId:String(body.jobId)};
      expect(await executeAssetValidateJob(reopened,job,storage,adapter)).toBe("succeeded");
      const {user}=await reopened.registerUserWithTenant({email:"viewer@example.invalid",displayName:"Viewer",password:randomUUID(),tenantName:"Other"});
      const read=()=>handleHostingRoute(reopened,undefined,{tenantId:site.tenantId,method:"GET",subPath:subPath+"/"+body.targetId,
        traceId:"read",query:new URLSearchParams(),reserved:[],idemKey:""},async()=>user.id,async()=>undefined);
      await expect(read()).rejects.toMatchObject({statusCode:404});
      reopened.db.prepare("INSERT INTO memberships(id,tenant_id,user_id,role,status,created_at) VALUES (?,?,?,'viewer','active',?)")
        .run(randomUUID(),site.tenantId,user.id,new Date().toISOString());
      expect(await read()).toMatchObject({status:200,body:{validationState:"verified"}});
      reopened.db.prepare("UPDATE memberships SET status='inactive' WHERE user_id=? AND tenant_id=?").run(user.id,site.tenantId);
      await expect(read()).rejects.toMatchObject({statusCode:404});
    } finally { reopened.db.close(); }
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

const folders:string[]=[];
async function dispatcher(options?:{appEnv:"production"|"development",corsOrigins:string[],rateLimitPerMinute?:number}) {
  const dir=mkdtempSync(join(tmpdir(),"m304a-http-"));
  folders.push(dir);
  const {repo,db,input,site,count}=await setup(join(dir,"media.db"));
  const token=await repo.createSession(input.actorId,site.tenantId);
  if(options) await repo.appendAudit({tenantId:site.tenantId,actorId:input.actorId,actorEmail:"media@example.invalid",
    actorRole:"owner",action:"fixture",resourceType:"site",resourceId:siteId,traceId:"seed",metadata:{}});
  const server=createBusinessHubServer({repo,appEnv:"development",...options});
  const observed:string[][]=[];
  const reads:string[]=[];
  let finishProbe:(()=>void)|undefined;
  server.prependListener("request",(req,res)=>{
    if(req.method==="OPTIONS") {
      const methods=req.rawHeaders.filter((_,i)=>i%2===1 && req.rawHeaders[i-1].toLowerCase()==="access-control-request-method");
      const read=vi.spyOn(req,"read");
      for(const key of ["authorization","cookie","idempotency-key"]) {
        const value=req.headers[key];
        Object.defineProperty(req.headers,key,{configurable:true,get(){reads.push(key);return value;}});
      }
      // Check synchronous return before Node starts draining the request.
      finishProbe=()=>{
        if(read.mock.calls.length) reads.push("read");
        if(res.writableEnded) observed.push(methods);
        read.mockRestore();
      };
    }
    req.on("newListener",event=>{ if(event==="data" || event==="readable") reads.push(event); });
  });
  if(options) server.on("request",()=>{
    finishProbe?.();
    finishProbe=undefined;
  });
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  servers.push(server);
  const url="http://127.0.0.1:"+(server.address() as AddressInfo).port+"/api/v1/tenants/"+site.tenantId+subPath;
  const headers:Record<string,string>={"Authorization":"Bearer "+token,"Content-Type":"image/png",
    "Idempotency-Key":input.idemKey,"X-Asset-Metadata":JSON.stringify(input.body)};
  async function post(body=png,path=url) {
    const response=await fetch(path,{method:"POST",headers,body});
    const data=await response.json();
    expect(response.status).not.toBe(503);
    return {status:response.status,data,code:data.error?.code};
  }
  const root=repo.mediaRoot!;
  const files=()=>readdirSync(join(root,"quarantine"));
  const state=()=>db.prepare("SELECT validation_state FROM hosted_media_uploads").get()?.validation_state;
  return {post,headers,files,state,reads,url,site,root,count,db,repo,observed};
}

describe("asset preflight",()=>{
  afterEach(()=>{vi.restoreAllMocks();});
  const [A,B,U]=["studio.example","alt.example","untrusted.example"].map(host=>["https","://",host].join(""));
  const configured={appEnv:"production" as const,corsOrigins:[A,B]};
  const wildcard={appEnv:"development" as const,corsOrigins:["*"]};
  const full="authorization, content-type, idempotency-key, x-asset-metadata";
  const four="Content-Type, Authorization, If-Match, Idempotency-Key";
  const acMethod="Access-Control-Request-Method";
  const acHeaders="Access-Control-Request-Headers";
  const values=(raw:string[],name:string)=>raw.filter((_,i)=>i%2===1 && raw[i-1].toLowerCase()===name.toLowerCase());
  const names=(list:string)=>list.split(",").map(name=>name.replace(/^[ \t]+|[ \t]+$/g,"").toLowerCase());

  async function wire(url:string,method:string,headers:string[],body?:Buffer) {
    return new Promise<{status:number|undefined,raw:string[],body:Buffer}>((resolve,reject)=>{
      const target=new URL(url);
      const client=request(target,{method,agent:false,headers:["Host",target.host,...headers]},res=>{
        const chunks:Buffer[]=[];
        res.on("data",chunk=>chunks.push(chunk));
        res.on("error",reject);
        res.on("end",()=>resolve({status:res.statusCode,raw:res.rawHeaders,body:Buffer.concat(chunks)}));
      });
      client.on("error",reject);
      client.end(body);
    });
  }

  function assertCors(raw:string[],allowed:string,metadata:boolean) {
    const get=(name:string)=>values(raw,name);
    expect(get("Access-Control-Allow-Origin")).toEqual([allowed]);
    expect(get("Access-Control-Allow-Credentials")).toEqual(allowed==="*"?[]:["true"]);
    expect(get("Vary")).toEqual(allowed==="*"?[]:["Origin"]);
    expect(get("Access-Control-Allow-Methods")).toEqual(["GET, POST, PUT, PATCH, DELETE, OPTIONS"]);
    expect(get("Set-Cookie")).toEqual([]);
    expect(get("Location")).toEqual([]);
    const expected=metadata?four+", X-Asset-Metadata":four;
    const fields=get("Access-Control-Allow-Headers");
    expect(fields).toEqual([expected]);
    const actual=names(fields[0]);
    expect(actual).toEqual(names(expected));
    expect(actual).toHaveLength(metadata?5:4);
    expect(new Set(actual).size).toBe(actual.length);
    return actual;
  }

  async function preflights(options:Parameters<typeof dispatcher>[0]) {
    const {url,reads,db,repo,root,observed}=await dispatcher(options);
    const target=new URL(url);
    const path=target.pathname;
    const {existsSync}=await import("node:fs");
    const quarantine=join(root,"quarantine");
    const session=vi.spyOn(repo,"resolveSession");
    const route=vi.spyOn(await import("../src/modules/hosting/routes.js"),"handleHostingRoute");
    const intake=vi.spyOn(await import("../src/modules/hosting/mediaIntake.js"),"intakeAsset");
    const snapshot=()=>({
      changes:db.prepare("SELECT total_changes() AS n").get(),
      rows:["hosted_media_uploads","hosted_jobs","idempotency_keys","audit_logs"].map(table=>
        db.prepare("SELECT * FROM "+table+" ORDER BY rowid").all()),
      files:existsSync(quarantine)?readdirSync(quarantine,{recursive:true,encoding:"utf8"}).sort().map(file=>{
        const name=join(quarantine,file);
        return [file,statSync(name).isFile()?hash(readFileSync(name)):null];
      }):null,
      reads:[...reads],session:session.mock.calls.length,route:route.mock.calls.length,intake:intake.mock.calls.length,
    });
    const before=snapshot();
    expect(before.rows[3].length).toBeGreaterThan(0);
    async function check(origin:string|undefined,allowed:string,metadata:boolean,
      {resource=path,methods=["POST"],requested=full,uncovered=false}:
      {resource?:string,methods?:string[],requested?:string|null,uncovered?:boolean}={}) {
      const headers=[...(origin===undefined?[]:["Origin",origin]),...methods.flatMap(m=>[acMethod,m]),
        ...(requested===null?[]:[acHeaders,requested])];
      expect(snapshot()).toEqual(before);
      const reply=await wire(target.origin+resource,"OPTIONS",headers);
      expect(snapshot()).toEqual(before);
      expect(observed.splice(0)).toEqual([methods.map(m=>m.replace(/^[ \t]+|[ \t]+$/g,""))]);
      expect(reply.status).toBe(204);
      expect(reply.body.length).toBe(0);
      for(const name of ["Access-Control-Max-Age","Cache-Control","Expires","Last-Modified"])
        expect(values(reply.raw,name)).toEqual([]);
      const actual=assertCors(reply.raw,allowed,metadata);
      if(metadata && requested!==null)
        expect(names(requested).filter(name=>!actual.includes(name))).toEqual(uncovered?["x-unrelated-header"]:[]);
    }
    return {check,path,origin:target.origin};
  }

  for(const options of [configured,wildcard]) describe(options.appEnv,()=>{
    const allow=(origin:string)=>options===wildcard?"*":origin;
    for(const origin of [A,B]) it.each(["full","query","OWS","mixed","subset","absent"])(
      "eligible asset preflight "+origin+" %s",async variant=>{
        const {check,path}=await preflights(options);
        await check(origin,allow(origin),true,{
          resource:variant==="query"?path+"?probe=1":path,
          methods:[variant==="OWS"?" \tPOST\t ":"POST"],
          requested:variant==="mixed"?"X-Asset-Metadata, IDempotency-Key, Content-Type, Authorization":
            variant==="subset"?"content-type, x-asset-metadata":variant==="absent"?null:full,
        });
      });

    it("keeps resolver fallback and excludes opaque or absent origins",async()=>{
      const {check}=await preflights(options);
      await check(U,allow(A),options===wildcard);
      if(options===configured) await check(B.replace("alt","ALT"),A,false);
      for(const origin of [undefined,""," \t","null","NULL","NuLl"," \tnull\t "," NULL ","\tNuLl\t"])
        await check(origin,allow(A),false);
      await check(A,allow(A),true,{requested:full+", x-unrelated-header",uncovered:true});
    });

    it("isolates method and path controls from a preceding positive",async()=>{
      const {check,path}=await preflights(options);
      const prefix=path.slice(0,-"assets".length);
      const resources=[path.replace(/tenants\/[^/]+/,"tenants/"),path.replace("/"+siteId+"/","//"),
        path.replace("assets","Assets"),"/prefix"+path,path+"-extra",path+"/",path+"/ast_001",path+"/ast_001/extra",
        ...["releases","releases/rel_001/preview-access","releases/rel_001/preview","domains","jobs/job_001"].map(p=>prefix+p),
        "/api/v1/health","/"];
      const controls=[[],...[""," \t","GET","PUT","PATCH","DELETE","OPTIONS","post","Post","PO ST",
        "\u00a0POST\u00a0","POST, DELETE","POST, POST"].map(m=>[m]),["POST","POST"],["POST","DELETE"]];
      for(const methods of controls) {
        await check(A,allow(A),true);
        await check(B,allow(B),false,{methods});
      }
      for(const resource of resources) {
        await check(B,allow(B),true);
        await check(A,allow(A),false,{resource});
      }
    });
  });

  it("excludes even explicitly listed null origins",async()=>{
    const literals=["null","NULL","NuLl"];
    const {check}=await preflights({...configured,corsOrigins:[A,...literals]});
    for(const literal of literals) {
      await check(literal,literal,false);
      await check(" \t"+literal+"\t ",literal,false);
    }
  });

  for(const corsOrigins of [[],["*"]]) it("rejects production origins "+JSON.stringify(corsOrigins),async()=>{
    const {repo}=await setup();
    expect(()=>createBusinessHubServer({repo,appEnv:"production",corsOrigins})).toThrow(/SECURITY_MISCONFIGURATION/);
  });

  it("leaves the first IP rate slot available with and without OPTIONS",async()=>{
    const options={...configured,rateLimitPerMinute:1};
    for(const probe of [true,false]) {
      const start=Date.now();
      const fixture=await preflights(options);
      if(probe) await fixture.check(A,A,true);
      const health=fixture.origin+"/api/v1/health";
      for(const status of [200,429]) expect((await wire(health,"GET",[])).status).toBe(status);
      expect(Date.now()-start).toBeLessThan(60_000);
    }
  });

  it.each([202,422])("keeps four headers on JSON POST %i",async status=>{
    const {url,headers}=await dispatcher(configured);
    if(status===422) headers["Content-Type"]="text/plain";
    const reply=await wire(url,"POST",["Origin",B,...Object.entries(headers).flat()],png);
    expect(reply.status).toBe(status);
    assertCors(reply.raw,B,false);
    expect(values(reply.raw,"Content-Type")).toEqual(["application/json; charset=utf-8"]);
    const data=JSON.parse(reply.body.toString());
    if(status===202) expect(data.statusPath).toContain(data.jobId);
    else expect(data.error.code).toBe("VALIDATION_FAILED");
  });

});

describe("media HTTP",()=>{
  it("streams binary POST into private quarantine and enqueues validation",async()=>{
    const {post,site,root,state,count}=await dispatcher();
    const {status,data}=await post();
    expect(status).toBe(202);
    expect(data.statusPath).toContain(data.jobId);
    expect(state()).toBe("quarantined");
    expect(count("hosted_jobs")).toBe(1);
    expect(readFileSync(join(root,deriveQuarantineObjectKey(site,data.targetId)))).toEqual(png);
  });
  it("shares a verified disk object across two authorized references",async()=>{
    const {post,site,root,headers,repo,count}=await dispatcher();
    const storage=privateMediaStorage(root);
    const metadata=JSON.parse(headers["X-Asset-Metadata"]);
    for(const mediaRefId of ["a","b"]) {
      headers["X-Asset-Metadata"]=JSON.stringify({...metadata,mediaRefId});
      headers["Idempotency-Key"]=randomUUID();
      const {data,status}=await post();
      expect(status).toBe(202);
      expect(await executeAssetValidateJob(repo,{...site,jobId:data.jobId},storage,adapter)).toBe("succeeded");
    }
    expect(count("hosted_asset_objects")).toBe(1);
    expect(readdirSync(join(root,"verified"))).toHaveLength(1);
    expect(readFileSync(join(root,deriveVerifiedAssetObjectKey(site,hash(png))))).toEqual(png);
  });
  it("rejects oversized bytes and removes partial quarantine",async()=>{
    const {post,state,files}=await dispatcher();
    expect(await post(Buffer.alloc(maxBytes+1))).toMatchObject({status:413,code:"PAYLOAD_TOO_LARGE"});
    expect(state()).toBe("abandoned");
    expect(files()).toEqual([]);
  });
  it.each(["text/plain",""])("rejects wrong or absent Content-Type %s",async type=>{
    const {post,headers,reads,count}=await dispatcher();
    if(type) headers["Content-Type"]=type;
    else delete headers["Content-Type"];
    expect(await post()).toMatchObject({status:422,code:"VALIDATION_FAILED"});
    expect(count("hosted_media_uploads")).toBe(0);
    expect(reads).toEqual([]);
  });
  it("denies a viewer before subscribing to body bytes",async()=>{
    const {post,reads,db,count}=await dispatcher();
    db.exec("UPDATE memberships SET role='viewer'");
    expect(await post()).toMatchObject({status:403,code:"PERMISSION_DENIED"});
    expect(reads).toEqual([]);
    expect(count("hosted_media_uploads")).toBe(0);
  });
  it("removes a partially written object after client abort",async()=>{
    const {url,headers,files,state,root,count}=await dispatcher();
    const client=request(url,{method:"POST",headers});
    client.on("error",()=>{ /* Expected when disconnecting mid-body. */ });
    try {
      client.write(png);
      await vi.waitFor(()=>expect(statSync(join(root,"quarantine",files()[0])).size).toBe(png.length));
      expect(state()).toBe("reserved");
    } finally { client.destroy(); }
    await vi.waitFor(()=>{
      expect(state()).toBe("abandoned");
      expect(files()).toEqual([]);
    });
    expect(count("idempotency_keys")).toBe(0);
    expect(count("hosted_jobs")).toBe(0);
  });
  it("keeps binary on domain registration on the JSON reader",async()=>{
    const {url,post}=await dispatcher();
    expect(await post(png,url.replace(/assets$/,"domains"))).toMatchObject({status:400,code:"INVALID_JSON"});
  });
  it("returns 202 on replay without reading again or returning 503",async()=>{
    const {post,reads,count}=await dispatcher();
    const first=await post();
    expect(first.status).toBe(202);
    expect(reads.length).toBeGreaterThan(0);
    reads.length=0;
    expect(await post()).toEqual(first);
    expect(reads).toEqual([]);
    expect(count("hosted_jobs")).toBe(1);
  });
  it("requires idempotency before reading",async()=>{
    const {post,headers,reads}=await dispatcher();
    delete headers["Idempotency-Key"];
    expect(await post()).toMatchObject({status:400,code:"IDEMPOTENCY_KEY_REQUIRED"});
    expect(reads).toEqual([]);
  });
});
