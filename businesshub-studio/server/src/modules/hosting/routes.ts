import { emitRelease, failureTasks, removalCommand, removeOrRollback, parseTransition, transition } from "./publishService.js";
import { capture, parseCapture, readReleases } from "./releaseService.js";
import type { IncomingMessage } from "node:http";
import { intakeAsset, privateMediaStorage, readAsset, reserveAsset } from "./mediaIntake.js";
import { createHash, randomUUID } from "node:crypto";
import type { Repository, Row } from "../../db/repository.js";
import { hostingRevocationSchema, type Role } from "../../contracts.js";
import { previewBinding, issuePreview, limitManagement } from "./previewAccess.js";
import { hostedPermissions, WorkspaceChangeError } from "../workspace/permissions.js";
import { fail, getJob, type Operation } from "./jobQueue.js";
import { domainCommand, environments, listDomains, mutateDomain } from "./domainService.js";
import { appendRevocation, listRevocations, type CacheTarget, type RetireCaches } from "./revocationService.js";

type Request = {
  tenantId:string; method:string; subPath:string; traceId:string; idemKey:string; query:URLSearchParams;
  match?:string; reserved:string[];
};
export type HostingInput = Request & {actorId:string; siteId:string|null; action:string; id:string; body:unknown; policyVersion?:()=>string;retained?:string};
export type HostingResult = {status:number;body:Row;check?:import("./adapter.js").ReleaseRef;caches?:CacheTarget[]};

// Keep unfinished work private and durable in the same transaction as the mutation.
function receipt(body:Row, pending:CacheTarget[] = []) {
  return JSON.stringify(pending.length ? {body,pending} : body);
}

export type RetirementProgress = {
  tenantId:string; actorId:string; idemKey:string; before:string; after:string;
};

export function* saveRetirementProgress(progress:RetirementProgress):Operation<Row> {
  const {tenantId,actorId,idemKey,before,after} = progress;
  // A concurrent retry can only remove work. Never overwrite a newer receipt.
  yield [`UPDATE idempotency_keys SET response_json=?
    WHERE tenant_id=? AND actor_id=? AND idem_key=? AND response_json=?`,after,tenantId,actorId,idemKey,before];
  return {};
}

export async function handleHostingRoute(repo:Repository, upload:IncomingMessage|undefined, request:Request, authenticate:()=>Promise<string>,
  read:()=>Promise<unknown>, retireCaches?:RetireCaches, policyVersion?:()=>string, storage?:Pick<import("./adapter.js").HostingAdapter,"resolveServingMap">) {
  const {method,subPath} = request;
  limitManagement(repo,request.reserved.at(-1) ?? "",request.tenantId);
  const site = /^\/sites\/([^/]+)\/hosting\/(environments|domains|failure-tasks|jobs|assets|releases)(?:\/([^/]+)(?:\/(verify|promote|retire|diff|rollback-preview|preview-access|preview|submit|reject|approve|publish|rollback|unpublish))?)?$/.exec(subPath);
  let action:string;
  if (subPath==="/hosting/revocations" && ["GET","POST"].includes(method)) action="revocations";
  else if (site?.[2]==="releases" && method==="POST" && ["preview-access","preview","submit","reject","approve","publish","rollback"].includes(site[4])) action=site[4];
  else if (site?.[2]==="environments" && method==="POST" && site[4]==="unpublish" && ["production","preview"].includes(site[3])) action="unpublish";
  else if (site?.[2]==="releases" && method==="GET" && (!site[4] || ["diff","rollback-preview"].includes(site[4]))) action=site[4]??"releases";
  else if (site?.[2]==="releases" && method==="POST" && !site[3]) action="releases";
  else if (site && method==="GET" && !site[4] && (["jobs","assets"].includes(site[2]))===!!site[3]) action=site[2];
  else if (site && method==="POST" && site[2]==="domains" && site[4]!=="publish" && (!site[3] || ["verify","promote","retire"].includes(site[4]))) action=site[4]??"register";
  else if (site && method==="POST" && site[2]==="assets" && !site[3]) {
    action="assets";
  }
  else return;
  const actorId = await authenticate();
  if (action==="assets" && method==="POST" && site) {
    if (!upload || !/^image\/(?:png|jpeg|webp)$/i.test(upload.headers["content-type"]??"")) fail("VALIDATION_FAILED");
    const metadata = upload.headers["x-asset-metadata"];
    if (typeof metadata!=="string") fail("VALIDATION_FAILED");
    let body:unknown;
    try { body=JSON.parse(metadata); } catch { fail("VALIDATION_FAILED"); }
    // Keep the socket writable for 413 when the byte limit ends iteration early.
    return intakeAsset(repo,{...request,actorId,action,siteId:decodeURIComponent(site[1]),id:"",body},
      upload.iterator({destroyOnReturn:false}),privateMediaStorage(repo.mediaRoot));
  }
  const input:HostingInput = {...request,policyVersion,actorId,action,siteId:site?decodeURIComponent(site[1]):null,
    id:decodeURIComponent(site?.[3]??""),body:method==="POST"?await read():undefined};
  let result = await repo.hosting(input);
  if (result.check) {
    // Storage I/O stays outside the lock. Re-authorize and repeat all checks before insertion.
    if (!storage && !repo.mediaRoot) fail("ADAPTER_UNAVAILABLE");
    const adapter = storage ?? new (await import("./localAdapter.js")).LocalHostingAdapter(
      {sqlitePath:"disk",hostedDataDir:repo.mediaRoot!},privateMediaStorage(repo.mediaRoot));
    await adapter.resolveServingMap(result.check);
    result = await repo.hosting({...input,retained:result.check.contentManifestSha256});
    if (result.check) fail("VERSION_CONFLICT");
  }
  if (action==="preview-access") return issuePreview(repo,result.body);
  if (result.caches?.length) {
    // Local storage revalidates the live pointer on every read and has no response cache.
    if (!retireCaches && action==="unpublish" && repo.driver==="sqlite") retireCaches=()=>{};
    if (!retireCaches) fail("ADAPTER_UNAVAILABLE");
    const pending:CacheTarget[] = [];
    for (const target of result.caches) {
      try { await retireCaches({...target}); }
      catch { pending.push(target); }
    }
    if (pending.length < result.caches.length) {
      await repo.recordRetirementProgress({
        tenantId:request.tenantId,actorId,idemKey:request.idemKey,
        before:receipt(result.body,result.caches),after:receipt(result.body,pending),
      });
    }
    if (pending.length) fail("ADAPTER_UNAVAILABLE");
  }
  return result;
}

export function* hostingOperation(input:HostingInput, rolesSql:string, project:(rows:Row[])=>{siteId:string;role:Role}[]):Operation<HostingResult> {
  const {tenantId,actorId,siteId,method,action,id,traceId,idemKey,query} = input;
  const [member] = yield [`SELECT m.role,u.email FROM memberships m JOIN users u ON u.id=m.user_id
    WHERE m.tenant_id=? AND m.user_id=? AND m.status='active'`,tenantId,actorId];
  if (!member) fail("SITE_NOT_FOUND");
  const roles = project(yield [rolesSql,tenantId,actorId]);
  const role = siteId===null ? member.role as Role : roles.find(r=>r.siteId===siteId)?.role;
  if (!role) fail("SITE_NOT_FOUND");
  const permission = action==="rollback" ? "hosting:rollback" : action==="unpublish" ? "hosting:unpublish" : action==="publish"?"hosting:publish":(action==="approve" || action==="reject")?"hosting:approve":action==="submit"?"hosting:submit":action==="preview"?"hosting:stage":
    action==="preview-access"?"hosting:preview":method==="GET"?"hosting:read":action==="releases"?"hosting:stage":action==="assets"?"hosting:upload":siteId===null?"hosting:revoke":"hosting:domain_manage";
  if (!hostedPermissions[role].includes(permission)) fail("PERMISSION_DENIED");
  const now = new Date().toISOString();
  const actor = {tenantId,actorId,role,traceId,now,email:String(member.email)};
  const scope = {...actor,siteId:siteId??""};
  if (action==="preview-access") {
    if (idemKey) throw new WorkspaceChangeError(400,"VALIDATION_FAILED","VALIDATION_FAILED");
    return {status:200,body:yield* previewBinding(scope,id,input.body)};
  }
  const visible = roles.map(r=>r.siteId);
  if (method==="GET") {
    if (["releases","diff","rollback-preview"].includes(action)) {
      const body = yield* readReleases(scope,id,action,query);
      if (action==="releases" && id && body.status==="approved" && hostedPermissions[role].includes("hosting:publish")) {
        const [approval] = yield [`SELECT approval_digest FROM hosted_releases
          WHERE tenant_id=? AND site_id=? AND id=? AND status='approved' AND version=?`,tenantId,scope.siteId,id,Number(body.version)];
        if (approval?.approval_digest) body.approvalDigest = approval.approval_digest;
      }
      return {status:200,body};
    }
    if (action==="failure-tasks") return {status:200,body:{tasks:yield* failureTasks(scope)}};
    if (action==="assets") return {status:200,body:yield* readAsset(scope,id)};
    if (action==="revocations") return {status:200,body:yield* listRevocations(tenantId,visible,query)};
    if (action==="domains") return {status:200,body:{domains:yield* listDomains(scope)}};
    if (action==="environments") return {status:200,body:{environments:yield* environments(scope)}};
    return {status:200,body:yield* getJob(scope,id)};
  }
  if (!idemKey) fail("IDEMPOTENCY_KEY_REQUIRED");
  if (action==="assets") return yield* reserveAsset(scope,input);
  const change = removalCommand(action,input.body) ?? parseTransition(action,input.body);
  const command = change ?? (action==="releases" ? parseCapture(input.body) : siteId===null ? hostingRevocationSchema.parse(input.body) : domainCommand(action,input.body,input.match,input.reserved));
  if ("siteId" in command && command.siteId!==null && !visible.includes(command.siteId)) fail("SITE_NOT_FOUND");
  const path = "/api/v1/tenants/"+encodeURIComponent(tenantId)+input.subPath.split("/").map(p=>encodeURIComponent(decodeURIComponent(p))).join("/");
  const digest = createHash("sha256").update(JSON.stringify(command)).digest("hex");
  const cutoff = new Date(Date.parse(now)-90*86400000).toISOString();
  const [cached] = yield ["SELECT * FROM idempotency_keys WHERE tenant_id=? AND idem_key=?",tenantId,idemKey];
  if (cached) {
    if (new Date(String(cached.created_at)).getTime()<=Date.parse(cutoff) &&
        /^\/api\/v1\/tenants\/[^/]+\/(?:sites\/[^/]+\/)?hosting\//.test(String(cached.path))) {
      yield ["DELETE FROM idempotency_keys WHERE tenant_id=? AND idem_key=? AND created_at<=?",tenantId,idemKey,cutoff];
    } else {
      if (cached.actor_id!==actorId || cached.method!==method || cached.path!==path || cached.request_digest!==digest)
        fail("IDEMPOTENCY_KEY_CONFLICT");
      const stored = typeof cached.response_json==="string" ? JSON.parse(cached.response_json) : cached.response_json;
      const status = Number(cached.status_code);
      return stored.pending ? {status,body:stored.body,caches:stored.pending} : {status,body:stored};
    }
  }
  const result:HostingResult = "removal" in command ? yield* removeOrRollback(scope,id,command,input.policyVersion,input.retained) :
    "expectedReleaseVersion" in command ? yield* transition(scope,id,command,input.policyVersion) :
    "assetUploadIds" in command ? {status:201,body:yield* capture(scope,command)} :
    "siteId" in command ? {status:201,...yield* appendRevocation(actor,command)} :
    {status:action==="register"?201:action==="verify"?202:200,...yield* mutateDomain(scope,id,command)};
  if (result.check) return result;
  if (action==="releases") {
    const r = result.body;
    yield* emitRelease(tenantId,scope.siteId,String(r.id),actorId,traceId,now,"created",{
      release_id:r.id,release_number:r.releaseNumber,release_version:r.version,status:"draft",kind:"standard",
      environment:r.canonicalDomainEnvironment,generation:r.baseGeneration,previous_release_id:r.baseReleaseId,
      bundle_key:r.bundleKey,content_manifest_sha256:r.contentManifestSha256,approval_digest:null,
      domain_binding_id:r.canonicalDomainBindingId,hostname:r.canonicalHost });
  }
  const [audit] = yield [`INSERT INTO audit_logs(id,tenant_id,actor_id,actor_email,actor_role,action,resource_type,resource_id,reason,trace_id,metadata_json,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,randomUUID(),tenantId,actorId,actor.email,role,"hosting."+action,change || action==="releases"?"release":siteId?"domain":"revocation",
    String(result.body.releaseId??result.body.revocationId??result.body.id??id),change && "reason" in change ? change.reason : result.body.reason as string??null,traceId,
    JSON.stringify({siteId:siteId??result.body.siteId,...(change ? {jobId:result.body.jobId,
      version:result.body.version,self_approved:result.body.selfApproved} : {})}),now];
  if (!audit) fail("INVALID_STATE");
  const [saved] = yield [`INSERT INTO idempotency_keys(tenant_id,idem_key,method,path,status_code,response_json,created_at,actor_id,request_digest,site_id)
    VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING idem_key`,tenantId,idemKey,method,path,result.status,receipt(result.body,result.caches),now,actorId,digest,siteId];
  if (!saved) fail("INVALID_STATE");
  return result;
}
