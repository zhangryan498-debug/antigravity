import { createHash, randomUUID } from "node:crypto";
import { crc32 } from "node:zlib";
import type { Repository, Row } from "../../db/repository.js";
import { fail, type Operation } from "./jobQueue.js";
import { deriveQuarantineObjectKey, deriveVerifiedAssetObjectKey, maxBytes, type PrivateStorage, type Site } from "./mediaIntake.js";

export type AssetSanitizerAndScanner = (data:Buffer)=>Promise<Buffer|null>;
export type AssetValidationAdapter = {tier:"tier1"|"tier2"; scan:AssetSanitizerAndScanner};
function requireValid(ok:unknown):asserts ok {
  if (!ok) fail("VALIDATION_FAILED");
}
function dimensions(mime:string,width:number,height:number) {
  requireValid(width && height && width<=16384 && height<=16384 && width*height<=40000000);
  return {mime,width,height};
}
function inspect(b:Buffer) {
  requireValid(b.length>=12 && b.length<=maxBytes);
  requireValid(!/<(?:!doctype|html|script|svg)\b/i.test(b.toString("latin1")) && !b.includes(Buffer.from("504b0304","hex")));
  if (b.subarray(0,8).toString("hex")==="89504e470d0a1a0a") {
    let data = false;
    for (let i=8;i+12<=b.length;) {
      const size = b.readUInt32BE(i), end = i+8+size;
      const tag = b.toString("latin1",i+4,i+8);
      requireValid(end+4<=b.length && crc32(b.subarray(i+4,end))===b.readUInt32BE(end));
      if (i===8) requireValid(tag==="IHDR" && size===13 && b[26]===0 && b[27]===0 && b[28]<=1);
      else if (tag==="IDAT") data ||= size>0;
      else if (tag==="IEND") {
        requireValid(data && size===0 && end+4===b.length);
        return dimensions("image/png",b.readUInt32BE(16),b.readUInt32BE(20));
      } else requireValid(["PLTE","tRNS","sRGB","gAMA","pHYs","cHRM","bKGD"].includes(tag));
      i=end+4;
    }
  } else if (b.toString("latin1",0,4)==="RIFF" && b.toString("latin1",8,12)==="WEBP") {
    requireValid(b.readUInt32LE(4)===b.length-8 && b.length>=26);
    let canvas = 0;
    for (let i=12;i+8<=b.length;) {
      const tag = b.toString("latin1",i,i+4), size = b.readUInt32LE(i+4), p=i+8;
      i=p+size+(size%2);
      requireValid(i<=b.length);
      if (tag==="VP8X") {
        requireValid(p===20 && size===10 && !(b[p]&2));
        dimensions("image/webp",1+b.readUIntLE(p+4,3),1+b.readUIntLE(p+7,3));
        canvas=p;
        continue;
      }
      if (tag==="ALPH" && canvas) continue;
      requireValid(i===b.length);
      let width:number,height:number;
      if (tag==="VP8L") {
        requireValid(size>5 && b[p]===47 && !(b[p+4]&224));
        const bits=b.readUInt32LE(p+1);
        width=1+(bits&16383); height=1+((bits>>>14)&16383);
      } else {
        requireValid(tag==="VP8 " && size>10 && !(b[p]&1) && b.readUIntBE(p+3,3)===0x9d012a);
        width=b.readUInt16LE(p+6)&16383; height=b.readUInt16LE(p+8)&16383;
      }
      if (canvas) requireValid(width===1+b.readUIntLE(canvas+4,3) && height===1+b.readUIntLE(canvas+7,3));
      return dimensions("image/webp",width,height);
    }
  } else if (b.readUInt16BE()===0xffd8) {
    let frame, scan=false;
    for (let i=2;i+1<b.length;) {
      requireValid(b[i++]===255);
      const tag=b[i++];
      if (tag===217) {
        requireValid(frame && scan && i===b.length);
        return frame;
      }
      requireValid(i+2<=b.length);
      const size=b.readUInt16BE(i);
      requireValid(size>=2 && i+size<=b.length);
      if ([192,193,194].includes(tag)) {
        requireValid(!frame && size>=11 && size===8+3*b[i+7]);
        frame=dimensions("image/jpeg",b.readUInt16BE(i+5),b.readUInt16BE(i+3));
      } else if (tag===218) {
        requireValid(frame && size>=8 && size===6+2*b[i+2]);
        scan=true;
        i+=size;
        const start=i;
        while (i<b.length) {
          if (b[i]!==255) i++;
          else if (b[i+1]===0 || (b[i+1]>=208 && b[i+1]<=215)) i+=2;
          else break;
        }
        requireValid(i>start);
        continue;
      } else requireValid([196,219,221,224,225,226,238].includes(tag));
      i+=size;
    }
  }
  fail("VALIDATION_FAILED");
}

export async function validateAsset(source:AsyncIterable<Uint8Array>,expected:string,scan:AssetSanitizerAndScanner,
  tier:AssetValidationAdapter["tier"]) {
  if (tier!=="tier1") fail("ADAPTER_UNAVAILABLE");
  const hash=createHash("sha256");
  const data=Buffer.allocUnsafe(maxBytes);
  let size=0;
  for await (const chunk of source) {
    requireValid(size+chunk.length<=maxBytes);
    hash.update(chunk);
    data.set(chunk,size);
    size+=chunk.length;
    if (size>=12) requireValid(data.readUInt16BE()===0xffd8 || data.readUInt32BE()===0x89504e47 || data.readUInt32BE()===0x52494646);
    if (size>=24 && data.readUInt32BE()===0x89504e47) dimensions("image/png",data.readUInt32BE(16),data.readUInt32BE(20));
  }
  requireValid(hash.digest("hex")===expected);
  const input=data.subarray(0,size);
  inspect(input);
  const output=await scan(input);
  requireValid(output);
  return {...inspect(output),bytes:output.length,sha:createHash("sha256").update(output).digest("hex"),output};
}
type Job = Site & {jobId:string};
type Measurement = Awaited<ReturnType<typeof validateAsset>>;
type Result = {status:string; cleanup?:string; epoch?:number; id?:string; hash?:string};
function* transition(job:Job,epoch?:number,outcome?:Measurement|"fatal"|"retry"):Operation<Result> {
  const {tenantId,siteId,jobId}=job;
  const now=new Date().toISOString();
  const [j]=yield [`SELECT * FROM hosted_jobs WHERE tenant_id=? AND site_id=? AND job_id=? AND operation='asset_validate'`,
    tenantId,siteId,jobId];
  if (!j) fail("JOB_NOT_FOUND");
  const status=String(j.status);
  if (!["queued","running"].includes(status)) return {status};
  const active=status==="running" && Date.parse(String(j.lease_expires_at))>Date.parse(now);
  if (epoch===undefined ? active || (status==="queued" && Date.parse(String(j.next_run_at))>Date.parse(now))
    : !active || Number(j.lease_epoch)!==epoch) return {status};
  const id=String(j.target_id);
  const [u]=yield [`SELECT u.*,o.bytes FROM hosted_media_uploads u LEFT JOIN hosted_asset_objects o
    ON o.tenant_id=u.tenant_id AND o.site_id=u.site_id AND o.sanitized_sha256=u.sanitized_sha256
    WHERE u.tenant_id=? AND u.site_id=? AND u.upload_id=?`,tenantId,siteId,id];
  const pending=u?.validation_state==="quarantined";
  const exhausted=Number(j.attempt)>=Number(j.max_attempts);
  if (epoch===undefined && pending && !exhausted) {
    const [lease]=yield [`UPDATE hosted_jobs SET status='running',stage='validating',attempt=attempt+1,
      lease_epoch=lease_epoch+1,lease_expires_at=?,updated_at=? WHERE tenant_id=? AND site_id=? AND job_id=?
      AND status=? AND lease_epoch=? RETURNING lease_epoch`,new Date(Date.parse(now)+60000).toISOString(),
      now,tenantId,siteId,jobId,status,Number(j.lease_epoch)];
    if (!lease) fail("INVALID_STATE");
    return {status:"running",epoch:Number(lease.lease_epoch),id,hash:String(u.input_sha256)};
  }
  const measured=pending && typeof outcome==="object"?outcome:undefined;
  const verified=u?.validation_state==="verified" && u.last_job_id===jobId && u.bytes;
  const retry=pending && outcome==="retry" && !exhausted;
  const dead=exhausted && (pending || ["rejected","abandoned"].includes(String(u?.validation_state)));
  const next=measured || verified?"succeeded":retry?"queued":dead?"dead_letter":"failed";
  const code=next==="succeeded"?null:outcome==="retry"?"ADAPTER_UNAVAILABLE":"VALIDATION_FAILED";
  const due=retry?new Date(Date.parse(now)+1000*2**Math.min(10,Number(j.attempt)-1)).toISOString():now;
  const [changed]=yield [`UPDATE hosted_jobs SET status=?,stage=?,safe_error_code=?,progress_json=?,next_run_at=?,
    lease_expires_at=NULL,updated_at=? WHERE tenant_id=? AND site_id=? AND job_id=? AND status=? AND lease_epoch=?
    AND (?=0 OR lease_expires_at>?) RETURNING job_id`,next,next,code,JSON.stringify({attempt:j.attempt,code}),
    due,now,tenantId,siteId,jobId,status,Number(j.lease_epoch),epoch===undefined?0:1,now];
  if (!changed) return {status};
  if (retry) return {status:next};
  if (pending) {
    if (measured) yield [`INSERT INTO hosted_asset_objects(tenant_id,site_id,sanitized_sha256,measured_mime,
      width,height,bytes,validation_tier,metadata_stripped,scan_status,created_at)
      VALUES (?,?,?,?,?,?,?,'tier1_structural',0,'tier1_double_pass',?) ON CONFLICT DO NOTHING`,
      tenantId,siteId,measured.sha,measured.mime,measured.width,measured.height,measured.bytes,now];
    const [updated]=yield [`UPDATE hosted_media_uploads SET validation_state=?,sanitized_sha256=?,last_job_id=?,
      safe_error_code=?,updated_at=? WHERE tenant_id=? AND site_id=? AND upload_id=? AND validation_state='quarantined'
      RETURNING upload_id`,measured?"verified":"rejected",measured?.sha??null,jobId,code,now,tenantId,siteId,id];
    if (!updated) fail("INVALID_STATE");
  }
  yield [`INSERT INTO audit_logs(id,tenant_id,actor_id,actor_email,actor_role,action,resource_type,resource_id,
    trace_id,metadata_json,created_at) SELECT ?,?,u.id,u.email,m.role,'hosting.asset_validate','asset',?,?,?,?
    FROM users u JOIN memberships m ON m.user_id=u.id WHERE m.tenant_id=? AND u.id=?`,
    randomUUID(),tenantId,id,String(j.trace_id),JSON.stringify({jobId,status:next}),now,tenantId,String(j.initiating_actor_id)];
  return {status:next,cleanup:pending?id:undefined};
}

export async function executeAssetValidateJob(repo:Repository,job:Job,storage:PrivateStorage,adapter:AssetValidationAdapter) {
  let result=await repo.mediaTransaction(job,transition(job));
  if (result.epoch!==undefined && result.id && result.hash) {
    let outcome:Measurement|"retry"|"fatal";
    try {
      const measured=await validateAsset(storage.read(deriveQuarantineObjectKey(job,result.id)),result.hash,adapter.scan,adapter.tier);
      await storage.put(deriveVerifiedAssetObjectKey(job,measured.sha),(async function*(){yield measured.output;})());
      outcome=measured;
    } catch (error) {
      outcome=error instanceof Error && "code" in error && error.code==="VALIDATION_FAILED"?"fatal":"retry";
    }
    result=await repo.mediaTransaction(job,transition(job,result.epoch,outcome));
  }
  if (result.cleanup) await storage.remove(deriveQuarantineObjectKey(job,result.cleanup));
  return result.status;
}
