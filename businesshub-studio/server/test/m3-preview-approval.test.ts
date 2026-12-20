import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { request, type IncomingMessage } from "node:http";
import { createServer, request as secureRequest } from "node:https";
import { once } from "node:events";
import { vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import * as access from "../src/modules/hosting/previewAccess.js";
import { hostedPermissions } from "../src/modules/workspace/permissions.js";

import { randomUUID } from "node:crypto";
import { afterEach, expect, it } from "vitest";
import { commitEnvironmentSwitch, SqliteRepository, type EnvironmentSwitch } from "../src/db/repository.js";
import { socketCounts } from "./v2-offline-guard.mjs";

const now = "2026-12-17T11:00:00.000Z";
const until = "2026-12-17T11:05:00.000Z";
const bundle = "a".repeat(64), manifest = "b".repeat(64);
const conflict = { code: "VERSION_CONFLICT" };
let repo: SqliteRepository;
afterEach(async () => {
  await repo.close();
  expect(socketCounts().external).toBe(0);
  expect(socketCounts().attempts).toBe(loopback);
});

type Operation = Exclude<EnvironmentSwitch["operation"], "unpublish">;
async function fixture(operation: Operation) {
  repo = new SqliteRepository();
  const { db } = repo;
  const { tenant, user } = await repo.registerUserWithTenant({
    email: "switch@example.invalid", displayName: "Owner", password: randomUUID(), tenantName: "Shop",
  });
  const site = { tenantId: tenant.id, siteId: "site-default" };
  const preview = operation === "preview_stage", rollback = operation === "production_rollback";
  const environment = preview ? "preview" : "production";
  const sibling = preview ? "production" : "preview";
  for (const name of ["preview", "production"]) {
    db.prepare(`INSERT INTO hosted_domains(tenant_id,site_id,id,environment,kind,hostname,is_primary,status,
      domain_generation,ownership_verified_at,tls_verified_at,expires_at,created_by,created_at,updated_at)
      VALUES (?,?,?,?,'custom',?,1,'ready',3,?,?,?,?,?,?)`)
      .run(tenant.id,site.siteId,name,name,name+".example",now,now,until,user.id,now,now);
  }
  for (const [index,id] of ["prior","live","next"].entries()) {
    db.prepare(`INSERT INTO hosted_releases(tenant_id,site_id,id,release_number,kind,status,version,base_generation,
      base_release_id,source_workspace_revision,source_site_revision,renderer_version,canonical_host,
      canonical_domain_environment,canonical_domain_binding_id,preview_only_host,frozen_input_json,
      frozen_input_sha256,bundle_key,content_manifest_json,content_manifest_sha256,artifact_count,
      artifact_total_bytes,diff_summary_json,preflight_json,created_by,created_at,updated_at)
      VALUES (?,?,?,?,'standard','draft',1,?,?,1,1,'1','production.example','production','production',0,
      '{}',?,?,'{}',?,1,1,'{}','{}',?,?,?)`)
      .run(tenant.id,site.siteId,id,index+1,id === 'next' ? 7 : 0,id === 'next' ? 'live' : null,bundle,bundle,manifest,user.id,now,now);
  }
  db.prepare(`UPDATE site_environments SET current_release_id=CASE environment WHEN 'preview' THEN 'prior' ELSE 'live' END,
    generation=CASE environment WHEN 'preview' THEN 4 ELSE 7 END,status='live',active_domain_binding_id=environment,
    active_domain_generation=3,active_bundle_key=?,active_content_manifest_sha256=?,health_status='healthy',
    health_source='pre_commit_probe',activated_at=?,updated_at=?`).run(manifest,bundle,now,now);
  if (rollback) {
    db.prepare(`UPDATE hosted_releases SET status='publishing',kind='rollback',rollback_of_release_id='prior',
      confirmed_withdrawn_products_json='[]',confirmed_withdrawn_products_sha256=?,rollback_fast_path=1,
      fast_path_domain_generation=3,fast_path_policy_version='p',rollback_fast_path_digest=? WHERE id='next'`)
      .run(bundle,manifest);
  } else if (!preview) {
    db.prepare(`UPDATE hosted_releases SET status='publishing',version=6,approved_by='reviewer',approved_at=?,
      approved_domain_environment='production',approved_domain_binding_id='production',approved_domain_generation=3,
      approved_policy_version='p',approval_digest=? WHERE id='next'`).run(now,manifest);
  }
  const expectedGeneration = preview ? 4 : 7, expectedPreviousReleaseId = preview ? "prior" : "live";
  db.prepare(`INSERT INTO hosted_jobs(tenant_id,site_id,job_id,operation,target_id,status,stage,expected_release_version,
    expected_generation,expected_previous_release_id,initiating_actor_id,max_attempts,next_run_at,trace_id,
    created_at,updated_at,lease_epoch,lease_expires_at)
    VALUES (?,?,'job',?,'next','running','commit',?,?,?,?,1,?,'trace',?,?,2,?)`)
    .run(tenant.id,site.siteId,operation,preview || rollback ? 1 : 6,expectedGeneration,expectedPreviousReleaseId,
      user.id,now,now,now,until);
  const pair = { ...site, now, expectedGeneration, expectedPreviousReleaseId };
  const input = { ...pair, operation, jobId:"job", releaseId:"next", leaseEpoch:2, domainBindingId:environment,
    domainGeneration:3, bundleKey:bundle, contentManifestSha256:manifest, healthCheckedAt:now, healthFreshUntil:until };
  const remove = { ...pair, operation:"unpublish", environment } as const;
  const env = (name = environment) => db.prepare("SELECT * FROM site_environments WHERE environment=?").get(name)!;
  const snapshot = () => [env(),env(sibling)];
  const deny = async (request: EnvironmentSwitch) => {
    const before = snapshot();
    await expect(repo.commitEnvironmentSwitch(request)).rejects.toMatchObject(conflict);
    expect(snapshot()).toEqual(before);
  };
  return { user, db, input, remove, env, sibling, snapshot, deny };
}

const operations = ["preview_stage","production_publish","production_rollback"] as const;
it.each(operations)("switches only the selected pointer for %s", async operation => {
  const { input, env, sibling } = await fixture(operation);
  const other = env(sibling), generation = input.expectedGeneration + 1;
  await expect(repo.commitEnvironmentSwitch(input)).resolves.toEqual({ generation });
  expect(env()).toMatchObject({ generation, current_release_id:"next", status:"live",
    active_domain_binding_id:input.domainBindingId, active_domain_generation:3, active_bundle_key:bundle,
    active_content_manifest_sha256:manifest, health_status:"healthy", health_source:"pre_commit_probe",
    health_checked_at:now, health_fresh_until:until, health_checked_generation:generation,
    health_detail_code:null, activated_at:now, updated_at:now });
  expect(env(sibling)).toEqual(other);
});

it.each(operations)("fences stale requests, job, release and incumbent for %s", async operation => {
  const { input, db, deny } = await fixture(operation);
  await deny({ ...input, expectedGeneration:0 });
  await deny({ ...input, expectedPreviousReleaseId:null });
  await deny({ ...input, leaseEpoch:1 });
  await deny({ ...input, domainGeneration:2 });
  await deny({ ...input, contentManifestSha256:bundle });
  await deny({ ...input, now:until });
  const stale = async (sql: string) => {
    db.exec(sql);
    await deny(input);
  };
  await stale("UPDATE hosted_jobs SET expected_generation=0");
  db.prepare("UPDATE hosted_jobs SET expected_generation=?").run(input.expectedGeneration);
  await stale("UPDATE hosted_jobs SET expected_release_version=9");
  db.prepare("UPDATE hosted_jobs SET expected_release_version=?").run(operation === "production_publish" ? 6 : 1);
  await stale("UPDATE hosted_jobs SET expected_previous_release_id=NULL");
  db.prepare("UPDATE hosted_jobs SET expected_previous_release_id=?").run(input.expectedPreviousReleaseId);
  await stale("UPDATE site_environments SET current_release_id='next'");
  db.prepare("UPDATE site_environments SET current_release_id=?").run(input.expectedPreviousReleaseId);
  await stale("UPDATE site_environments SET generation=generation+1");
  db.exec("UPDATE site_environments SET generation=generation-1");
  if (operation === "preview_stage") {
    await stale("UPDATE hosted_releases SET status='awaiting_review' WHERE id='next'");
  } else {
    await stale("UPDATE hosted_releases SET base_generation=8 WHERE id='next'");
    await stale("UPDATE hosted_releases SET base_generation=7,base_release_id=NULL WHERE id='next'");
    if (operation === "production_rollback") {
      db.exec("UPDATE hosted_jobs SET expected_release_version=2");
      await stale("UPDATE hosted_releases SET base_release_id='live',version=2 WHERE id='next'");
    }
  }
});

it.each(operations)("restores incumbent traffic after a later transaction failure for %s", async operation => {
  const { input, remove, snapshot } = await fixture(operation);
  const before = snapshot();
  for (const request of [input,remove]) {
    await expect(repo.mediaTransaction(input,(function* () {
      yield* commitEnvironmentSwitch(request);
      throw new Error("after switch");
    })())).rejects.toThrow("after switch");
    expect(snapshot()).toEqual(before);
  }
});

it.each(operations)("clears degraded traffic without proof or job and accepts a higher empty generation for %s",
  async operation => {
    const { input, remove, db, deny, env, sibling } = await fixture(operation);
    const other = env(sibling);
    db.exec("UPDATE hosted_jobs SET status='failed'; UPDATE hosted_domains SET status='suspended'");
    db.prepare(`UPDATE site_environments SET status='degraded',health_status='degraded',health_source='domain_monitor',
      health_checked_at=?,health_fresh_until=?,health_checked_generation=generation,health_detail_code='DOMAIN_PROOF_EXPIRED'
      WHERE environment=?`).run(now,until,remove.environment);
    await deny({ ...remove, expectedGeneration:0 });
    await deny({ ...remove, expectedPreviousReleaseId:null });
    const generation = input.expectedGeneration+1;
    await expect(repo.commitEnvironmentSwitch(remove)).resolves.toEqual({ generation });
    expect(env()).toMatchObject({ generation, status:"unpublished", current_release_id:null,
      active_domain_binding_id:null, active_domain_generation:null, active_bundle_key:null,
      active_content_manifest_sha256:null, health_status:"unobserved", health_source:"none",
      health_checked_at:null, health_fresh_until:null, health_checked_generation:null, health_detail_code:null,
      activated_at:null, updated_at:now });
    expect(env(sibling)).toEqual(other);
    db.exec("UPDATE hosted_domains SET status='ready'");
    db.prepare("UPDATE hosted_jobs SET status='running',expected_generation=?,expected_previous_release_id=NULL").run(generation);
    const next = { ...input, expectedGeneration:generation, expectedPreviousReleaseId:null };
    if (operation !== "preview_stage") {
      await deny(next);
      db.prepare("UPDATE hosted_releases SET base_generation=?,base_release_id=NULL WHERE id='next'").run(generation);
    }
    await expect(repo.commitEnvironmentSwitch(next)).resolves.toEqual({ generation:generation+1 });
    expect(env(sibling)).toEqual(other);
  });

it("stages a preview-only draft without a ready production domain", async () => {
  const { db, input, env } = await fixture("preview_stage");
  db.exec(`UPDATE hosted_domains SET status='suspended' WHERE environment='production';
    UPDATE hosted_releases SET canonical_domain_environment='preview', canonical_domain_binding_id='preview',
      canonical_host='preview.example', preview_only_host=1 WHERE id='next'`);
  await expect(repo.commitEnvironmentSwitch(input)).resolves.toEqual({ generation:5 });
  expect(env().current_release_id).toBe("next");
});

it("compares a null predecessor at a nonzero generation for synchronous removal", async () => {
  const { remove, deny } = await fixture("production_publish");
  await repo.commitEnvironmentSwitch(remove);
  await deny({ ...remove, expectedGeneration:8 });
  await expect(repo.commitEnvironmentSwitch({ ...remove, expectedGeneration:8, expectedPreviousReleaseId:null }))
    .resolves.toEqual({ generation:9 });
});

const preview="preview.example", production="production.example";
// Small self-signed Ed25519 fixture. No persisted private key, subprocess or trust-store changes.
function credentials() {
  const {publicKey, privateKey} = generateKeyPairSync("ed25519");
  function der(tag: number, ...parts: Buffer[]) {
    const body = Buffer.concat(parts);
    const n = body.length;
    return Buffer.concat([Buffer.from([tag,...(n < 128 ? [n] : n < 256 ? [129,n] : [130,n >> 8,n])]),body]);
  }
  const seq = (...parts: Buffer[]) => der(48,...parts);
  const alg = seq(der(6,Buffer.from("2b6570","hex")));
  const name = seq(der(49,seq(der(6,Buffer.from("550403","hex")),der(12,Buffer.from(production)))));
  const names = seq(...[production,preview].map(host => der(130,Buffer.from(host))));
  const san = seq(der(6,Buffer.from("551d11","hex")),der(4,names));
  const tbs = seq(der(160,der(2,Buffer.from([2]))),der(2,Buffer.from([1])),alg,name,
    seq(der(23,Buffer.from("240101000000Z")),der(23,Buffer.from("491231235959Z"))),name,
    publicKey.export({format:"der",type:"spki"}),der(163,seq(san)));
  const cert = seq(tbs,alg,der(3,Buffer.from([0]),sign(null,tbs,privateKey)));
  return {key: privateKey.export({format:"pem",type:"pkcs8"}),
    cert: "-----BEGIN CERTIFICATE-----\n"+cert.toString("base64")+"\n-----END CERTIFICATE-----\n"};
}

let loopback=0;
const origin="https://studio.example";
function assertHostingHeaders(raw:string[],issuance:boolean) {
  expect(raw.length%2).toBe(0);
  const get=(name:string)=>raw.filter((_,i)=>i%2===1 && raw[i-1].toLowerCase()===name);
  const one=(name:string,value:string)=>expect(get(name)).toEqual([value]);
  one("cache-control",issuance?"no-store":"private, no-store");
  expect(get("pragma")).toEqual(issuance?["no-cache"]:[]);
  expect(get("referrer-policy")).toEqual(issuance?["no-referrer"]:[]);
  one("content-type","application/json; charset=utf-8");
  expect(get("x-trace-id")).toEqual([expect.stringMatching(/^[^,\s]+$/)]);
  one("access-control-allow-origin",origin);
  one("access-control-allow-credentials","true");
  one("vary","Origin");
  one("access-control-allow-headers","Content-Type, Authorization, If-Match, Idempotency-Key");
  one("access-control-allow-methods","GET, POST, PUT, PATCH, DELETE, OPTIONS");
  expect(get("set-cookie").length+get("location").length).toBe(0);
}

type Wire={status:number;raw:string[];headers:IncomingMessage["headers"];text:string};
async function withAccess(check:(api:ReturnType<typeof clients>)=>Promise<void>,limit=600) {
  const {user,input,db}=await fixture("preview_stage");
  const token=await repo.createSession(user.id,input.tenantId);
  const prefix="/v/"+bundle.slice(0,16)+"/";
  const files=new Map([["index.html",{mimeType:"text/html",body:Buffer.from("page")}],
    ["assets/site.css",{mimeType:"text/css",body:Buffer.from("body{}")}]]);
  db.prepare("UPDATE site_environments SET active_bundle_key=?,active_content_manifest_sha256=?").run(bundle,manifest);
  db.prepare("UPDATE hosted_domains SET expires_at=?").run(new Date(Date.now()+3600000).toISOString());
  db.prepare("UPDATE hosted_releases SET content_manifest_json=? WHERE id='prior'")
    .run(JSON.stringify({bundleKey:bundle,files:[...files.keys()].map(path=>({path}))}));
  const tls=credentials();
  const management=createBusinessHubServer({repo,appEnv:"development",corsOrigin:origin,retireCaches:async()=>{}});
  const signingKey=randomBytes(32);
  const secrets=[token,signingKey.toString("hex"),signingKey.toString("base64"),String(tls.key)];
  const sinks:string[]=[];
  const shop=createServer(tls,access.previewStorefront(repo,{
    resolveServingMap:async()=>files,retireCaches:async()=>{},stageRelease:vi.fn(),probeStagedRelease:vi.fn(),verifyDomain:vi.fn(),
  },origin,signingKey,limit));
  const minted=vi.spyOn(access,"issuePreview");
  const prepare=vi.spyOn(db,"prepare");
  const exec=vi.spyOn(db,"exec");
  const stdout=vi.spyOn(process.stdout,"write").mockImplementation(()=>true);
  const stderr=vi.spyOn(process.stderr,"write").mockImplementation(()=>true);
  function clients() {
    async function send(secure:boolean,path:string,method:string,headers:Record<string,string>,body?:string,servername=preview) {
      const address=(secure?shop:management).address();
      if (!address || typeof address==="string") throw Error("listener unavailable");
      loopback++;
      const reply=await new Promise<Wire>((resolve,reject)=>{
        const options={host:"127.0.0.1",port:address.port,agent:false as const,path,method,headers};
        const receive=(res:IncomingMessage)=>{
          let text="";
          res.setEncoding("utf8").on("data",chunk=>{text+=chunk;}).on("error",reject)
            .on("end",()=>resolve({status:res.statusCode!,headers:res.headers,raw:res.rawHeaders,text}));
        };
        const req=secure?secureRequest({...options,servername,ca:tls.cert},receive):request(options,receive);
        req.on("error",reject).end(body);
      });
      const issued=!secure && path.endsWith("/preview-access") && reply.status===201;
      const set=reply.headers["set-cookie"];
      if (issued) {
        const payload=JSON.parse(reply.text);
        expect(Object.keys(payload)).toEqual(["token"]);
        expect(/^[A-Za-z0-9_-]{43}$/.test(payload.token)).toBe(true);
        secrets.push(payload.token);
      } else sinks.push(reply.text);
      if (set) {
        expect(secure && method==="POST" && path==="/__preview-access" && reply.status===200).toBe(true);
        expect(set.length===1 && /^__Host-preview=[\w-]{43}; Secure; HttpOnly; SameSite=Strict; Path=\/; Max-Age=900$/.test(set[0])).toBe(true);
        secrets.push(set[0].slice("__Host-preview=".length).split(";")[0]);
      }
      sinks.push(path,JSON.stringify(reply.raw.filter((_,i)=>i%2===0 || reply.raw[i-1].toLowerCase()!=="set-cookie")));
      return reply;
    }
    const base="/sites/site-default/hosting";
    const issue=base+"/releases/prior/preview-access";
    const api=async(path=issue,body:unknown={expectedPreviewGeneration:4},key?:string,auth=true,method="POST")=>{
      const before=minted.mock.calls.length;
      const queries=prepare.mock.calls.length, commands=exec.mock.calls.length;
      const result=await send(false,"/api/v1/tenants/"+input.tenantId+path,method,{host:"api.example",origin,
        "content-type":"application/json",...(auth?{authorization:"Bearer "+token}:{}),
        ...(key===undefined?{}:{"idempotency-key":key})},method==="GET"?undefined:JSON.stringify(body));
      if (path.endsWith("/preview-access")) {
        expect(minted.mock.calls.length-before).toBe(result.status===201?1:0);
        const sql=[...prepare.mock.calls.slice(queries),...exec.mock.calls.slice(commands)];
        expect(sql.some(([q])=>/idempotency_keys/i.test(q))).toBe(false);
        if (result.status!==201) expect(/"token"|[\w-]{43}/.test(result.text)).toBe(false);
      }
      return result;
    };
    const exchange=(value:string,extra:Record<string,string>={},name=preview)=>
      send(true,"/__preview-access","POST",{host:name,origin,"sec-fetch-mode":"navigate","sec-fetch-dest":"document",
        "content-type":"application/x-www-form-urlencoded",...extra},"token="+value,name);
    const get=(cookie:string,path="/",method="GET")=>send(true,path,method,{host:preview,cookie});
    return {api,exchange,get,db,issue,base,user,input,asset:prefix+"assets/site.css"};
  }
  try {
    for (const server of [management,shop]) {
      server.listen(0,"127.0.0.1");
      await once(server,"listening");
    }
    await check(clients());
    sinks.push(...[...stdout.mock.calls,...stderr.mock.calls].map(([chunk])=>String(chunk)));
    for (const {name} of db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all()) {
      sinks.push(JSON.stringify(db.prepare('SELECT * FROM "' + name + '"').all()));
    }
    expect(sinks.some(s=>secrets.some(secret=>s.includes(secret)) ||
      /__Host-preview=|token=[\w-]{43}|BEGIN PRIVATE KEY|quarantine\/|verified\/|private-fixture-marker/.test(s))).toBe(false);
  } finally {
    vi.restoreAllMocks();
    await Promise.all([management,shop].map(server=>new Promise<void>(resolve=>server.close(()=>resolve()))));
  }
}

it("isolates issuance headers and rejects keys before receipt access",()=>withAccess(async({api,db,base,issue})=>{
  for (const path of [base+"/releases",base+"/environments"]) {
    const reply=await api(path,null,undefined,true,"GET");
    expect(reply.status).toBe(200);
    assertHostingHeaders(reply.raw,false);
  }
  const key=randomUUID();
  const registration=await api(base+"/domains",{environment:"preview",hostname:"candidate.merchant.org",
    expectedEnvironmentGeneration:4,expectedIncumbentPrimaryId:"preview",expectedIncumbentPrimaryGeneration:3},key);
  expect(registration.status).toBe(201);
  assertHostingHeaders(registration.raw,false);
  const verify=await api(base+"/domains/"+JSON.parse(registration.text).id+"/verify",
    {environment:"preview",expectedDomainGeneration:1},randomUUID());
  expect(verify.status).toBe(202);
  assertHostingHeaders(verify.raw,false);
  db.exec("UPDATE hosted_domains SET status='suspended' WHERE environment='production'; UPDATE tenant_workspaces SET state_json=json_set(state_json,'$.site.productIds',json('[]'))");
  const capture=await api(base+"/releases",{expectedWorkspaceRevision:1,expectedSiteRevision:1,
    expectedBaseGeneration:7,expectedBaseReleaseId:"live",assetUploadIds:[]},randomUUID());
  expect(capture.status).toBe(201);
  assertHostingHeaders(capture.raw,false);
  const revoke=await api("/hosting/revocations",{targetKind:"product",targetId:"p",reason:"withdraw"},randomUUID());
  expect(revoke.status).toBe(201);
  assertHostingHeaders(revoke.raw,false);
  for (const result of [await api(issue,null,undefined,true,"GET"),await api(issue+"/extra")]) expect(result.status).toBe(404);
  const keylessSubmit=await api(issue.replace("preview-access","submit"));
  expect(keylessSubmit.status).toBe(400);
  expect(JSON.parse(keylessSubmit.text).error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");
  expect((await api(issue,{expectedPreviewGeneration:4,extra:"private-fixture-marker"})).status).toBe(422);
  const denied=await api(issue,undefined,key);
  expect(denied.status).toBe(400);
  expect(JSON.parse(denied.text).error.code).toBe("VALIDATION_FAILED");
  expect(denied.text.includes(key)).toBe(false);
  const values=new Set<string>();
  for (const supplied of [undefined,"","   "]) {
    const reply=await api(issue,undefined,supplied);
    expect(reply.status).toBe(201);
    assertHostingHeaders(reply.raw,true);
    const body=JSON.parse(reply.text);
    expect(Object.keys(body)).toEqual(["token"]);
    values.add(body.token);
  }
  expect(values.size).toBe(3);
  expect((await api(issue,undefined,undefined,false)).status).toBe(401);
  expect((await api(issue.replace("site-default","missing"))).status).toBe(404);
  expect((await api(issue.replace("prior","missing"))).status).toBe(404);
  expect((await api(issue,{expectedPreviewGeneration:3})).status).toBe(409);
  const original=hostedPermissions.owner;
  try {hostedPermissions.owner=["hosting:read"];expect((await api()).status).toBe(403);}
  finally {hostedPermissions.owner=original;}
  db.exec("UPDATE hosted_domains SET expires_at='2000-01-01'");
  expect((await api()).status).toBe(409);
  db.exec("UPDATE hosted_domains SET status='suspended'");
  expect((await api()).status).toBe(422);
}));

it("consumes once on trusted HTTPS and fences preview pages and assets",()=>withAccess(async({api,exchange,get,db,asset})=>{
  const issue=async()=>JSON.parse((await api()).text).token;
  const value=await issue();
  for (const reply of [await exchange(value,{origin:"https://wrong.example"}),await exchange(value,{},production),
    await exchange(value,{host:production}),await exchange(value,{"x-forwarded-host":preview}),
    await exchange(value,{"sec-fetch-dest":"iframe"})]) {
    expect([403,404]).toContain(reply.status);
    expect(Boolean(reply.headers["set-cookie"])).toBe(false);
  }
  const pair=await Promise.all([exchange(value),exchange(value)]);
  expect(pair.map(r=>r.status).sort()).toEqual([200,403]);
  expect((await exchange(value)).status).toBe(403);
  const ok=pair.find(r=>r.status===200)!;
  expect(ok.headers.location).toBeUndefined();
  expect(ok.headers["content-security-policy"]).toBe("default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; script-src 'none'");
  expect(ok.headers["cache-control"]).toBe("no-store");
  expect(ok.headers["referrer-policy"]).toBe("no-referrer");
  expect(ok.headers["x-robots-tag"]).toBe("noindex, nofollow");
  expect(ok.headers["cross-origin-resource-policy"]).toBe("same-origin");
  expect(ok.headers["x-content-type-options"]).toBe("nosniff");
  expect(ok.headers["content-type"]).toBe("text/html; charset=utf-8");
  expect(ok.text.includes('<a href="/">')).toBe(true);
  expect(/<(script|style)|style\s*=/i.test(ok.text)||ok.text.includes(value)).toBe(false);
  const set=ok.headers["set-cookie"]!;
  expect(set.length).toBe(1);
  expect(/^__Host-preview=[\w-]{43}; Secure; HttpOnly; SameSite=Strict; Path=\/; Max-Age=900$/.test(set[0])).toBe(true);
  const cookie=set[0].split(";")[0];
  const check=async(allow:boolean,key=cookie)=>{
    for (const path of ["/",asset]) for (const method of ["GET","HEAD"]) {
      const reply=await get(key,path,method);
      expect(allow?[200]:[401,403,404,410]).toContain(reply.status);
    }
  };
  await check(true);
  await check(false,cookie+"; "+cookie);
  for (const mutation of [
    "UPDATE site_environments SET generation=5 WHERE environment='preview'",
    "UPDATE site_environments SET current_release_id='next' WHERE environment='preview'",
    "UPDATE hosted_domains SET expires_at='2000-01-01'",
    "UPDATE hosted_domains SET hostname='rotated.example' WHERE id='preview'",
    "UPDATE hosted_domains SET is_primary=0 WHERE id='preview'",
    "UPDATE sites SET lifecycle_status='archived'",
    "UPDATE hosted_releases SET bundle_key=substr(bundle_key,1,63)||'c'; UPDATE site_environments SET active_bundle_key=substr(active_bundle_key,1,63)||'c'",
  ]) {
    db.exec("SAVEPOINT change_binding; "+mutation);
    await check(false);
    db.exec("ROLLBACK TO change_binding; RELEASE change_binding");
  }
  expect((await get(cookie,"/other","POST")).status).toBe(405);
  db.exec("UPDATE memberships SET status='revoked'");
  await check(false);
  db.exec("UPDATE memberships SET status='active'; UPDATE hosted_domains SET domain_generation=4; UPDATE site_environments SET active_domain_generation=4");
  await check(false);
  const fresh=await exchange(await issue());
  expect(fresh.status).toBe(200);
  const renewed=fresh.headers["set-cookie"]![0].split(";")[0];
  await check(true,renewed);
  db.prepare("INSERT INTO hosted_content_revocations (tenant_id,revocation_id,site_id,target_kind,target_id,reason,revoked_by,revoked_at) SELECT tenant_id,?,NULL,'release',id,'withdrawn',created_by,? FROM hosted_releases WHERE id='prior'").run(randomUUID(),now);
  await check(false,renewed);
  db.exec("UPDATE hosted_content_revocations SET site_id='site-default'");
  await check(false,renewed);
  const denied=await api();
  expect(denied.status).toBe(422);
  expect(JSON.parse(denied.text).error.code).toBe("RELEASE_CONTAINS_REVOKED_CONTENT");
}));

it("bounds handoff and session lifetimes",()=>withAccess(async({api,exchange,get})=>{
  const time=Date.now();
  const clock=vi.spyOn(Date,"now").mockReturnValue(time);
  const first=await exchange(JSON.parse((await api()).text).token);
  const second=JSON.parse((await api()).text).token;
  clock.mockReturnValue(time+60000);
  expect((await exchange(second)).status).toBe(403);
  clock.mockReturnValue(time+900000);
  expect((await get(first.headers["set-cookie"]![0].split(";")[0])).status).toBe(403);
}));

it("limits management, exchange and serving",()=>withAccess(async({api,exchange,get})=>{
  vi.spyOn(Date,"now").mockReturnValue(Date.now());
  const value=JSON.parse((await api()).text).token;
  expect((await api()).status).toBe(429);
  expect((await exchange(value)).status).toBe(200);
  expect((await exchange(value)).status).toBe(429);
  await get("");
  expect((await get("")).status).toBe(429);
},1));
