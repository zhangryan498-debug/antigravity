import { randomUUID } from "node:crypto";
import {
  revocationLimitSchema, revocationCursorSchema, type HostingEnvironment, type HostedRevocation, type HostingRevocationInput,
} from "../../contracts.js";
import { type Actor, type Operation, fail } from "./jobQueue.js";

export type CacheTarget = {tenantId:string;siteId:string} & (
  | {bundleKey:string}
  | {environment:HostingEnvironment;domainBindingId:string;hostname:string}
);
// Retirement must be idempotent if a process stops between the callback and its receipt update.
export type RetireCaches = (target:CacheTarget)=>void|Promise<void>;

export function* listRevocations(tenantId:string,visible:string[],query:URLSearchParams):Operation<{
  revocations:HostedRevocation[];nextCursor:string|null;
}> {
  const filter = query.get("siteId");
  if (filter!==null && !visible.includes(filter)) fail("SITE_NOT_FOUND");
  const ids = filter===null ? visible : [filter];
  const limit = revocationLimitSchema.parse(query.get("limit")??25);
  const cursor = query.get("cursor");
  const after = cursor===null ? "" : Buffer.from(cursor,"base64url").toString();
  if (cursor!==null && (!revocationCursorSchema.safeParse(after).success || Buffer.from(after).toString("base64url")!==cursor)) fail("VALIDATION_FAILED");
  const rows = yield [`SELECT revocation_id AS "revocationId",site_id AS "siteId",target_kind AS "targetKind",
    target_id AS "targetId",reason,revoked_by AS "revokedBy",revoked_at AS "revokedAt"
    FROM hosted_content_revocations WHERE tenant_id=? AND revocation_id>? AND
    (site_id IS NULL OR site_id IN (${ids.map(()=>"?").join(",")||"NULL"})) ORDER BY revocation_id LIMIT ?`,
    tenantId,after,...ids,limit+1];
  return {revocations:rows.slice(0,limit) as HostedRevocation[],nextCursor:rows.length>limit ?
    Buffer.from(String(rows[limit-1].revocationId)).toString("base64url"):null};
}

export function* appendRevocation(actor:Actor, input:HostingRevocationInput):Operation<{body:HostedRevocation;caches:CacheTarget[]}> {
  const {tenantId,actorId,now} = actor;
  const {siteId,targetId,targetKind,reason} = input;
  const revocationId = randomUUID();
  yield [`INSERT INTO hosted_content_revocations
    (tenant_id,revocation_id,site_id,target_kind,target_id,reason,revoked_by,revoked_at)
    VALUES (?,?,?,?,?,?,?,?)`,tenantId,revocationId,siteId,targetKind,targetId,reason,actorId,now];
  // Only replaced production bundles retain a grace window. Unpublish ends it.
  const condition = {
    product:`EXISTS (SELECT 1 FROM hosted_release_items i WHERE i.tenant_id=r.tenant_id AND i.site_id=r.site_id
      AND i.release_id=r.id AND i.item_kind='product' AND i.change_type!='removed' AND i.stable_item_id=?)`,
    asset:`EXISTS (SELECT 1 FROM hosted_release_assets a WHERE a.tenant_id=r.tenant_id AND a.site_id=r.site_id
      AND a.release_id=r.id AND a.sanitized_sha256=?)`,
    release:`(r.id=? OR r.rollback_of_release_id=? OR r.bundle_key IN
      (SELECT bundle_key FROM hosted_releases WHERE tenant_id=r.tenant_id AND site_id=r.site_id AND id=?))`,
  }[targetKind];
  const rows = yield [`SELECT DISTINCT r.site_id,r.bundle_key FROM hosted_releases r
    JOIN site_environments e ON e.tenant_id=r.tenant_id AND e.site_id=r.site_id
    WHERE r.tenant_id=? ${siteId?"AND r.site_id=?":""} AND e.current_release_id IS NOT NULL AND
    (r.id=e.current_release_id OR (e.environment='production' AND EXISTS (
      SELECT 1 FROM hosted_activations a WHERE a.tenant_id=r.tenant_id AND a.site_id=r.site_id
      AND a.environment='production' AND a.previous_release_id=r.id AND a.operation IN ('publish','rollback')
      AND a.occurred_at>? AND NOT EXISTS (SELECT 1 FROM hosted_activations u WHERE u.tenant_id=a.tenant_id
        AND u.site_id=a.site_id AND u.environment=a.environment AND u.operation='unpublish' AND u.generation>a.generation)
    ))) AND ${condition}`,tenantId,...(siteId?[siteId]:[]),new Date(Date.parse(now)-86400000).toISOString(),
    ...(targetKind==="release"?[targetId,targetId,targetId]:[targetId])];
  return {body:{...input,revocationId,revokedBy:actorId,revokedAt:now},
    caches:rows.map(row=>({tenantId,siteId:String(row.site_id),bundleKey:String(row.bundle_key)}))};
}
