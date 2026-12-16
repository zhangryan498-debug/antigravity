import { createReadStream } from "node:fs";
import { mkdir, open, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import type { Repository, Row } from "../../db/repository.js";
import type { StudioState } from "../../contracts.js";
import { fail, type Operation, type Scope } from "./jobQueue.js";
import type { HostingInput, HostingResult } from "./routes.js";

export const maxBytes = 5 * 1024 * 1024;
export type Site = {tenantId:string; siteId:string};
export type PrivateStorage = {
  put(key:string, data:AsyncIterable<Uint8Array>):Promise<void>;
  read(key:string):AsyncIterable<Uint8Array>;
  remove(key:string):Promise<void>;
};
export function privateMediaStorage(root = join(homedir(), ".businesshub", "hosted-media")):PrivateStorage {
  return {
    async put(key, data) {
      const path = join(root,key);
      await mkdir(dirname(path),{recursive:true,mode:0o700});
      // Publish complete verified objects atomically, including repeated hashes.
      const target = key.startsWith("verified/") ? path+"."+randomUUID() : path;
      const file = await open(target,"wx",0o600);
      try {
        try { await file.writeFile(data); }
        finally { await file.close(); }
        if (target!==path) await rename(target,path);
      } catch (error) {
        if (target!==path) await rm(target,{force:true});
        throw error;
      }
    },
    read: key => createReadStream(join(root,key)),
    remove: key => rm(join(root,key),{force:true}),
  };
}

function key(kind:string, site:Site, id:string) {
  return kind+"/"+createHash("sha256").update(JSON.stringify([site.tenantId,site.siteId,id])).digest("hex");
}
export const deriveQuarantineObjectKey = (site:Site,id:string)=>key("quarantine",site,id);
export const deriveVerifiedAssetObjectKey = (site:Site,sha:string)=>key("verified",site,sha);

const metadataFields = ["productId","mediaRefId","sourceRevision","consentConfirmed","inputSha256"] as const;

function parseMetadata(value:unknown) {
  if (!value || typeof value!=="object" || Array.isArray(value) ||
      Reflect.ownKeys(value).length!==metadataFields.length || !metadataFields.every(key=>Object.hasOwn(value,key)))
    fail("VALIDATION_FAILED");
  const {productId,mediaRefId,sourceRevision,consentConfirmed,inputSha256} = value as Record<typeof metadataFields[number],unknown>;
  if (typeof productId!=="string" || !productId || typeof mediaRefId!=="string" || !mediaRefId ||
      typeof sourceRevision!=="number" || !Number.isSafeInteger(sourceRevision) || sourceRevision<1 ||
      consentConfirmed!==true || typeof inputSha256!=="string" || !/^[a-f0-9]{64}$/.test(inputSha256))
    fail("VALIDATION_FAILED");
  // Preserve the original field order for idempotency digests, regardless of input order.
  return {productId,mediaRefId,sourceRevision,consentConfirmed,inputSha256};
}

function* checkBinding(site:Site, productId:string, ref:string, revision?:number):Operation<void> {
  const [row] = yield [`SELECT w.state_json,w.revision,s.site_revision,s.draft_json FROM tenant_workspaces w
    JOIN sites s ON s.tenant_id=w.tenant_id WHERE w.tenant_id=? AND s.id=?`,site.tenantId,site.siteId];
  if (!row) fail("SITE_NOT_FOUND");
  const parse = (v:unknown) => typeof v==="string"?JSON.parse(v):v;
  const state:StudioState = parse(row.state_json);
  const primary = site.siteId==="site-default";
  const draft:StudioState["site"] = primary?state.site:parse(row.draft_json);
  if (!draft.productIds.includes(productId) || !state.products.find(p=>p.id===productId)?.media?.some(m=>m.id===ref))
    fail("ASSET_NOT_FOUND");
  if (revision!==undefined && revision!==Number(primary?row.revision:row.site_revision)) fail("VERSION_CONFLICT");
}

export function* readAsset(site:Site,id:string):Operation<Row> {
  const [row] = yield [`SELECT u.validation_state AS "validationState",u.product_id AS "productId",
    u.media_ref_id AS "mediaRefId",u.input_sha256 AS "inputSha256",o.sanitized_sha256 AS "sanitizedSha256",
    o.measured_mime AS "measuredMime",o.width,o.height,o.bytes FROM hosted_media_uploads u
    LEFT JOIN hosted_asset_objects o ON o.tenant_id=u.tenant_id AND o.site_id=u.site_id AND
    o.sanitized_sha256=u.sanitized_sha256 AND u.validation_state='verified'
    WHERE u.tenant_id=? AND u.site_id=? AND u.upload_id=?`,site.tenantId,site.siteId,id];
  if (!row) fail("ASSET_NOT_FOUND");
  yield* checkBinding(site,String(row.productId),String(row.mediaRefId));
  return row;
}

export function* reserveAsset(scope:Scope,input:HostingInput):Operation<HostingResult> {
  const {tenantId,siteId,actorId,now} = scope;
  const metadata = parseMetadata(input.body);
  const {productId,mediaRefId,inputSha256,sourceRevision} = metadata;
  yield* checkBinding(scope,productId,mediaRefId,sourceRevision);
  const digest = createHash("sha256").update(JSON.stringify(metadata)).digest("hex");
  const path = `/api/v1/tenants/${encodeURIComponent(tenantId)}/sites/${encodeURIComponent(siteId)}/hosting/assets`;
  const [prior] = yield ["SELECT * FROM idempotency_keys WHERE tenant_id=? AND idem_key=?",tenantId,input.idemKey];
  if (prior) {
    if (prior.actor_id!==actorId || prior.path!==path || prior.method!=="POST" || prior.request_digest!==digest)
      fail("IDEMPOTENCY_KEY_CONFLICT");
    if (Number(prior.status_code)!==202) fail("INVALID_STATE");
    return {status:202,body:typeof prior.response_json==="string"?JSON.parse(prior.response_json):prior.response_json as Row};
  }
  const [used] = yield [`SELECT (SELECT COALESCE(SUM(bytes),0) FROM hosted_asset_objects WHERE tenant_id=?) +
    (SELECT COUNT(*) FROM hosted_media_uploads WHERE tenant_id=? AND validation_state IN ('reserved','quarantined')) * ? AS total`,
    tenantId,tenantId,maxBytes];
  if (Number(used.total)+maxBytes>1024**3) fail("PAYLOAD_TOO_LARGE");
  const uploadId = randomUUID();
  yield [`INSERT INTO hosted_media_uploads(tenant_id,site_id,upload_id,product_id,media_ref_id,source_revision,
    input_sha256,consent_recorded,validation_state,uploaded_by,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,1,'reserved',?,?,?)`,tenantId,siteId,uploadId,productId,mediaRefId,sourceRevision,inputSha256,actorId,now,now];
  yield [`INSERT INTO idempotency_keys(tenant_id,idem_key,method,path,status_code,response_json,created_at,actor_id,request_digest,site_id)
    VALUES (?,?,'POST',?,409,?,?,?,?,?)`,tenantId,input.idemKey,path,JSON.stringify({uploadId}),now,actorId,digest,siteId];
  return {status:100,body:{uploadId,inputSha256}};
}

function* finish(input:HostingInput & Site,id:string,bytes:number|null):Operation<Row> {
  const {tenantId,siteId,actorId,idemKey,traceId} = input;
  const now = new Date().toISOString();
  const [row] = yield [`UPDATE hosted_media_uploads SET validation_state=?,raw_bytes_received=?,updated_at=?
    WHERE tenant_id=? AND site_id=? AND upload_id=? AND validation_state='reserved' AND uploaded_by=? RETURNING upload_id`,
    bytes===null?"abandoned":"quarantined",bytes,now,tenantId,siteId,id,actorId];
  if (!row) return {};
  if (bytes===null) {
    yield [`DELETE FROM idempotency_keys WHERE tenant_id=? AND idem_key=? AND actor_id=? AND status_code=409 AND site_id=?`,
      tenantId,idemKey,actorId,siteId];
    return {abandoned:true};
  }
  const jobId = randomUUID();
  yield [`INSERT INTO hosted_jobs(tenant_id,site_id,job_id,operation,target_id,status,stage,initiating_actor_id,
    max_attempts,next_run_at,trace_id,created_at,updated_at) VALUES (?,?,?,'asset_validate',?,'queued','queued',?,3,?,?,?,?)`,
    tenantId,siteId,jobId,id,actorId,now,traceId,now,now];
  const body = {jobId,targetId:id,statusPath:`/api/v1/tenants/${encodeURIComponent(tenantId)}/sites/${encodeURIComponent(siteId)}/hosting/jobs/${jobId}`};
  const [saved] = yield [`UPDATE idempotency_keys SET status_code=202,response_json=? WHERE tenant_id=? AND idem_key=?
    AND actor_id=? AND site_id=? AND status_code=409 RETURNING idem_key`,JSON.stringify(body),tenantId,idemKey,actorId,siteId];
  if (!saved) fail("INVALID_STATE");
  return body;
}

export async function intakeAsset(repo:Repository,input:HostingInput & Site,source:AsyncIterable<Uint8Array>,storage:PrivateStorage) {
  const request = {...input,action:"assets",method:"POST"};
  const result = await repo.hosting(request);
  if (result.status===202) return result;
  const id = String(result.body.uploadId);
  const locator = deriveQuarantineObjectKey(input,id);
  let size = 0, complete = false;
  async function* bounded() {
    const digest = createHash("sha256");
    for await (const chunk of source) {
      size += chunk.length;
      if (size>maxBytes) fail("PAYLOAD_TOO_LARGE");
      digest.update(chunk);
      yield chunk;
    }
    if (!size || digest.digest("hex")!==result.body.inputSha256) fail("VALIDATION_FAILED");
    complete = true;
  }
  try {
    await storage.put(locator,bounded());
    if (!complete) fail("ADAPTER_UNAVAILABLE");
    const body = await repo.mediaTransaction(input,finish(input,id,size));
    if (!body.jobId) fail("INVALID_STATE");
    return {status:202,body};
  } catch (error) {
    const state = await repo.mediaTransaction(input,finish(input,id,null));
    if (state.abandoned) await storage.remove(locator);
    throw error;
  }
}
