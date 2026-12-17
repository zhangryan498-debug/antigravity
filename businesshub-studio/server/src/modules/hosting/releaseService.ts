import { randomUUID } from "node:crypto";
import { revocationLimitSchema, type StudioState, type RollbackPreview, type RevocationTarget } from "../../contracts.js";
import type { Row } from "../../db/repository.js";
import { type Scope, type Operation, fail } from "./jobQueue.js";
import { listDomains } from "./domainService.js";
import { buildManifest, canonical, imagePath, sha256, type Binding } from "./manifest.js";
import { sellerLink, slugify, type FrozenInput } from "./renderer.js";

const revision = (v:unknown):v is number=>typeof v==="number" && Number.isSafeInteger(v) && v>0;
export function parseCapture(value:unknown) {
  if (!value || typeof value!=="object" || Array.isArray(value) || Object.keys(value).length!==5) fail("VALIDATION_FAILED");
  const {expectedWorkspaceRevision,expectedSiteRevision,expectedBaseGeneration,expectedBaseReleaseId,assetUploadIds}=value as Row;
  if (!revision(expectedWorkspaceRevision) || !revision(expectedSiteRevision) ||
      !(expectedBaseGeneration===0 || revision(expectedBaseGeneration)) ||
      !(expectedBaseReleaseId===null || (typeof expectedBaseReleaseId==="string" && expectedBaseReleaseId.length)) ||
      !Array.isArray(assetUploadIds) || !assetUploadIds.every(id=>typeof id==="string" && id.length)) fail("VALIDATION_FAILED");
  return {expectedWorkspaceRevision,expectedSiteRevision,expectedBaseGeneration,expectedBaseReleaseId,assetUploadIds:assetUploadIds as string[]};
}
const parse = (v:unknown)=>typeof v==="string"?JSON.parse(v):v;

type Source = {draft:StudioState["site"];products:StudioState["products"];omissions:string[];workspace:number;site:number};
function* source({tenantId,siteId}:Scope):Operation<Source> {
  const [row] = yield [`SELECT w.state_json,w.revision,s.draft_json,s.site_revision,s.lifecycle_status
    FROM tenant_workspaces w JOIN sites s ON w.tenant_id=s.tenant_id WHERE w.tenant_id=? AND s.id=?`,tenantId,siteId];
  if (!row || row.lifecycle_status==="archived") fail("SITE_NOT_FOUND");
  const state:StudioState = parse(row.state_json);
  const draft:StudioState["site"] = siteId==="site-default"?state.site:parse(row.draft_json);
  const flags:Row[] = yield ["SELECT product_id FROM site_product_flags WHERE tenant_id=? AND site_id=? AND publication_state='excluded'",tenantId,siteId];
  const excluded = new Set(flags.map(r=>r.product_id));
  const ready = new Map(state.products.filter(p=>p.status==="ready" && !excluded.has(p.id)).map(p=>[p.id,p]));
  const products = draft.productIds.flatMap(id=>ready.get(id)??[]);
  const omissions = draft.productIds.filter(id=>!ready.has(id));
  return {draft,products,omissions,workspace:Number(row.revision),site:Number(row.site_revision)};
}

type Asset = Binding & {productId:string;uploadId:string};
function* freeze(scope:Scope,data:Source,ids:string[]):Operation<{input:FrozenInput;assets:Asset[]}> {
  const {brand,headline,description,template,density,radiusStyle,shippingPolicy,externalStoreUrl,faqItems} = data.draft;
  const site = {brand,headline,description,template,density,radiusStyle,shippingPolicy,
    externalStoreUrl:sellerLink(externalStoreUrl),faqItems:faqItems?.map(({q,a})=>({q,a}))};
  const key = (product:string,ref:string)=>JSON.stringify([product,ref]);
  const bindings = new Map<string,Asset>();
  const count = data.products.reduce((n,p)=>n+(p.media?.length??0),0);
  if (data.products.some(p=>(p.media?.length??0)>5)) fail("PAYLOAD_TOO_LARGE");
  if (ids.length!==count || new Set(ids).size!==count) fail("RELEASE_MEDIA_MISSING");
  for (const uploadId of ids) {
    const [r] = yield [`SELECT u.product_id,u.media_ref_id,o.sanitized_sha256,o.measured_mime,o.bytes
      FROM hosted_media_uploads u JOIN hosted_asset_objects o USING(tenant_id,site_id,sanitized_sha256)
      WHERE u.tenant_id=? AND u.site_id=? AND u.upload_id=? AND u.validation_state='verified' AND u.consent_recorded=TRUE`,
      scope.tenantId,scope.siteId,uploadId];
    if (!r || !/^[a-f0-9]{64}$/.test(String(r.sanitized_sha256))) fail("RELEASE_MEDIA_MISSING");
    const productId=String(r.product_id),mediaRefId=String(r.media_ref_id),mimeType=String(r.measured_mime);
    bindings.set(key(productId,mediaRefId),{productId,mediaRefId,uploadId,mimeType,bytes:Number(r.bytes),
      sanitizedSha256:String(r.sanitized_sha256),ext:mimeType==="image/jpeg"?"jpg":mimeType.slice(6)});
  }
  const assets:Asset[]=[];
  const products = data.products.map(({id,name,sku,priceCents,compareAtCents,description,palette,externalUrl,media})=>({
    name,sku,priceCents,compareAtCents,description,palette,externalUrl:sellerLink(externalUrl),
    media:[...media??[]].sort((a,b)=>a.order-b.order).map(ref=>{
      const k=key(id,ref.id), asset=bindings.get(k);
      if (!asset) fail("RELEASE_MEDIA_MISSING");
      bindings.delete(k);
      assets.push(asset);
      return {alt:ref.alt,path:imagePath(asset)};
    }),
  }));
  return {input:{site,products},assets};
}

function* pointer({tenantId,siteId}:Scope):Operation<{generation:number;id:string|null}> {
  const [row] = yield ["SELECT generation,current_release_id FROM site_environments WHERE tenant_id=? AND site_id=? AND environment='production'",tenantId,siteId];
  if (!row) fail("INVALID_STATE");
  return {generation:Number(row.generation),id:row.current_release_id as string|null};
}

type Snapshot = {kind:string;id:string;json:string};
function* items(scope:Scope,id:string|null):Operation<Snapshot[]> {
  if (id===null) return [];
  const rows = yield [`SELECT item_kind,stable_item_id,public_snapshot_json FROM hosted_release_items
    WHERE tenant_id=? AND site_id=? AND release_id=? AND change_type!='removed' ORDER BY ordinal`,scope.tenantId,scope.siteId,id];
  return rows.map(r=>({kind:String(r.item_kind),id:String(r.stable_item_id),json:canonical(parse(r.public_snapshot_json))}));
}

// Compare public snapshots. Versioned links change even when the product itself did not.
function changes(before:Snapshot[],after:Snapshot[]) {
  const key = (s:Snapshot)=>s.kind+":"+s.id;
  const previous = new Map(before.map(s=>[key(s),s]));
  const result = after.map(item=>{
    const old = previous.get(key(item));
    previous.delete(key(item));
    const change: keyof RollbackPreview["diff"] = !old?"added":old.json===item.json?"unchanged":"modified";
    return {...item,change};
  });
  return [...result,...Array.from(previous.values(),item=>({...item,change:"removed" as const}))];
}

export function* capture(scope:Scope,command:ReturnType<typeof parseCapture>):Operation<Row> {
  const {tenantId,siteId,actorId,now}=scope;
  const domains=(yield* listDomains(scope)).filter(d=>d.isPrimary && d.proofReady);
  const preview=domains.find(d=>d.environment==="preview");
  if (!preview) fail("PREVIEW_DOMAIN_NOT_READY");
  const host=domains.find(d=>d.environment==="production")??preview;
  const previewOnlyHost=host.environment==="preview";
  const base=yield* pointer(scope);
  const data=yield* source(scope);
  if (data.workspace!==command.expectedWorkspaceRevision || data.site!==command.expectedSiteRevision ||
      base.generation!==command.expectedBaseGeneration || base.id!==command.expectedBaseReleaseId) fail("VERSION_CONFLICT");
  if (!previewOnlyHost && !data.products.length) fail("RELEASE_CHECK_FAILED");
  const {input,assets}=yield* freeze(scope,data,command.assetUploadIds);
  const m=buildManifest(input,host.hostname,assets);
  const {bundleKey,contentManifestSha256}=m;
  const [collision]=yield [`SELECT 1 FROM hosted_releases WHERE tenant_id=? AND site_id=? AND substr(bundle_key,1,16)=?
    AND (bundle_key<>? OR content_manifest_sha256<>?) LIMIT 1`,tenantId,siteId,bundleKey.slice(0,16),bundleKey,contentManifestSha256];
  if (collision) fail("RELEASE_CHECK_FAILED");
  const [last]=yield ["SELECT MAX(release_number) AS n FROM hosted_releases WHERE tenant_id=? AND site_id=?",tenantId,siteId];
  const releaseNumber=Number(last.n)+1, id=randomUUID();
  const preflight={omissions:data.omissions,warnings:data.products.length?[]:["EMPTY_CATALOG"],blockingCodes:[]};
  const byPath=new Map(input.products.map((p,i)=>["products/"+slugify(p.sku)+".html",i]));
  const snapshots=m.files.map(file=>{
    const i=byPath.get(file.path);
    if (i!==undefined) return {kind:"product",id:data.products[i].id,json:canonical(input.products[i])};
    const kind=file.path.startsWith("images/")?"asset":file.path==="index.html"?"page":
      file.path==="assets/site.css"?"theme":file.path==="robots.txt"?"robots":"sitemap";
    return {kind,id:file.path,json:canonical(kind==="page"?{site:input.site,order:input.products.map(p=>p.sku)}:file)};
  });
  const diff=changes(yield* items(scope,base.id),snapshots);
  const diffSummary={added:0,modified:0,removed:0,unchanged:0};
  for (const item of diff) diffSummary[item.change]++;
  yield [`INSERT INTO hosted_releases(tenant_id,site_id,id,release_number,kind,status,version,base_release_id,base_generation,
    source_workspace_revision,source_site_revision,renderer_version,canonical_host,canonical_domain_environment,
    canonical_domain_binding_id,preview_only_host,frozen_input_json,frozen_input_sha256,bundle_key,content_manifest_json,
    content_manifest_sha256,artifact_count,artifact_total_bytes,diff_summary_json,preflight_json,created_by,created_at,updated_at)
    VALUES (?,?,?,?,'standard','draft',1,?,?,?,?,?,?,?,?,${previewOnlyHost?"TRUE":"FALSE"},?,?,?,?,?,?,?,?,?,?,?,?)`,
    tenantId,siteId,id,releaseNumber,base.id,base.generation,data.workspace,data.site,m.rendererVersion,host.hostname,host.environment,
    host.id,m.frozenInputJson,m.frozenInputSha256,bundleKey,m.manifestJson,contentManifestSha256,m.files.length,m.total,
    canonical(diffSummary),canonical(preflight),actorId,now,now];
  for (const [ordinal,item] of diff.entries()) {
    const file=m.files[ordinal];
    yield [`INSERT INTO hosted_release_items(tenant_id,site_id,release_id,item_kind,stable_item_id,ordinal,source_version,
      output_path,content_sha256,mime_type,bytes,change_type,public_snapshot_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      tenantId,siteId,id,item.kind,item.id,ordinal,String(data.workspace),file?.path??null,file?.sha256??null,
      file?.mimeType??null,file?.bytes??0,item.change,item.json];
  }
  for (const a of assets) yield [`INSERT INTO hosted_release_assets(tenant_id,site_id,release_id,product_id,media_ref_id,
    upload_id,sanitized_sha256) VALUES (?,?,?,?,?,?,?)`,tenantId,siteId,id,a.productId,a.mediaRefId,a.uploadId,a.sanitizedSha256];
  return {id,releaseNumber,version:1,baseReleaseId:base.id,baseGeneration:base.generation,canonicalHost:host.hostname,
    canonicalDomainEnvironment:host.environment,canonicalDomainBindingId:host.id,previewOnlyHost,bundleKey,contentManifestSha256,preflight,diffSummary};
}

export function* rollbackPreview(scope:Scope,target:Row):Operation<RollbackPreview> {
  const {tenantId,siteId}=scope;
  const targetId=String(target.id);
  const {id:incumbentReleaseId,generation:currentProductionGeneration}=yield* pointer(scope);
  const [history]=yield [`SELECT 1 FROM hosted_activations WHERE tenant_id=? AND site_id=? AND environment='production'
    AND new_release_id=? AND operation IN ('publish','rollback') LIMIT 1`,tenantId,siteId,targetId];
  if (!history || target.preview_only_host || targetId===incumbentReleaseId) fail("INVALID_STATE");
  const after=yield* items(scope,targetId);
  const products=after.filter(i=>i.kind==="product").map(i=>i.id);
  const current=new Set((yield* source(scope)).products.map(p=>p.id));
  const withdrawnProductIds=products.filter(id=>!current.has(id)).sort();
  const revokedTargets=(yield [`SELECT DISTINCT v.target_kind AS "targetKind",v.target_id AS "targetId"
    FROM hosted_content_revocations v WHERE v.tenant_id=? AND (v.site_id IS NULL OR v.site_id=?) AND (
    (v.target_kind='product' AND EXISTS (SELECT 1 FROM hosted_release_items i WHERE i.tenant_id=v.tenant_id AND i.site_id=?
      AND i.release_id=? AND i.item_kind='product' AND i.change_type!='removed' AND i.stable_item_id=v.target_id))
    OR (v.target_kind='asset' AND EXISTS (SELECT 1 FROM hosted_release_assets a WHERE a.tenant_id=v.tenant_id AND a.site_id=?
      AND a.release_id=? AND a.sanitized_sha256=v.target_id))
    OR (v.target_kind='release' AND (v.target_id=? OR EXISTS (SELECT 1 FROM hosted_releases r WHERE r.tenant_id=v.tenant_id
      AND r.site_id=? AND r.bundle_key=? AND r.id=v.target_id)))) ORDER BY 1,2`,
    tenantId,siteId,siteId,targetId,siteId,targetId,target.rollback_of_release_id as string|null,siteId,String(target.bundle_key)]) as RevocationTarget[];
  const withdrawalPolicy="8b-Permissive-Withdrawal";
  const rollbackPreviewDigest=sha256(canonical([tenantId,siteId,currentProductionGeneration,incumbentReleaseId,targetId,
    target.bundle_key,target.content_manifest_sha256,withdrawnProductIds,withdrawalPolicy]));
  const diff:RollbackPreview["diff"]={added:[],modified:[],unchanged:[],removed:[]};
  for (const item of changes(yield* items(scope,incumbentReleaseId),after)) diff[item.change].push(item.id);
  const ready=(yield* listDomains(scope)).some(d=>d.environment==="production" && d.isPrimary && d.proofReady &&
    d.id===target.canonical_domain_binding_id && d.hostname===target.canonical_host);
  return {currentProductionGeneration,incumbentReleaseId,targetReleaseId:targetId,withdrawnProductIds,revokedTargets,
    withdrawalPolicy,eligible:ready && !revokedTargets.length,rollbackPreviewDigest,diff};
}

const cursorFor=(n:number)=>Buffer.from(String(n)).toString("base64url");
export function* readReleases(scope:Scope,id:string,action:string,query:URLSearchParams):Operation<Row> {
  const {tenantId,siteId}=scope;
  const limit=revocationLimitSchema.parse(query.get("limit")??25);
  const cursor=query.get("cursor");
  const start=cursor===null?null:Number(Buffer.from(cursor,"base64url").toString());
  if (start!==null && (!Number.isSafeInteger(start)||start<0||cursorFor(start)!==cursor)) fail("VALIDATION_FAILED");
  const rows=yield [`SELECT r.*,(SELECT j.job_id FROM hosted_jobs j WHERE j.tenant_id=r.tenant_id AND j.site_id=r.site_id
    AND j.target_id=r.id AND j.operation IN ('preview_stage','production_publish','production_rollback')
    ORDER BY j.created_at DESC,j.job_id DESC LIMIT 1) AS job_id FROM hosted_releases r WHERE tenant_id=? AND site_id=?
    ${id?"AND id=?":start!==null?"AND release_number<?":""} ORDER BY release_number DESC LIMIT ?`,
    tenantId,siteId,...(id?[id]:start!==null?[start]:[]),limit+1];
  if (id && !rows.length) fail("RELEASE_NOT_FOUND");
  if (action==="rollback-preview") return yield* rollbackPreview(scope,rows[0]);
  if (action==="diff") {
    const entries=yield [`SELECT item_kind AS "itemKind",stable_item_id AS "stableItemId",change_type AS "changeType",
      output_path AS "outputPath",ordinal FROM hosted_release_items WHERE tenant_id=? AND site_id=? AND release_id=?
      AND ordinal>? ORDER BY ordinal LIMIT ?`,tenantId,siteId,id,start??-1,limit+1];
    return {baseReleaseId:rows[0].base_release_id,items:entries.slice(0,limit),...parse(rows[0].preflight_json),
      nextCursor:entries.length>limit?cursorFor(Number(entries[limit-1].ordinal)):null};
  }
  const releases=[];
  for (const r of rows.slice(0,limit)) {
    const checks=yield [`SELECT job_id AS "jobId",attempt,check_name AS "checkName",check_stage AS "checkStage",passed,
      detail_code AS "detailCode" FROM hosted_release_checks WHERE tenant_id=? AND site_id=? AND release_id=?
      ORDER BY recorded_at,job_id,attempt,check_name`,tenantId,siteId,String(r.id)];
    releases.push({id:r.id,releaseNumber:r.release_number,version:r.version,status:r.status,kind:r.kind,
      baseReleaseId:r.base_release_id,baseGeneration:r.base_generation,canonicalHost:r.canonical_host,
      canonicalDomainEnvironment:r.canonical_domain_environment,canonicalDomainBindingId:r.canonical_domain_binding_id,
      previewOnlyHost:Boolean(r.preview_only_host),bundleKey:r.bundle_key,contentManifestSha256:r.content_manifest_sha256,
      preflight:parse(r.preflight_json),diffSummary:parse(r.diff_summary_json),sourceWorkspaceRevision:r.source_workspace_revision,
      sourceSiteRevision:r.source_site_revision,approvedDomainBindingId:r.approved_domain_binding_id,
      approvedDomainGeneration:r.approved_domain_generation,approvedPolicyVersion:r.approved_policy_version,
      createdBy:r.created_by,submittedBy:r.submitted_by,approvedBy:r.approved_by,rejectedBy:r.rejected_by,
      publishedBy:r.published_by,jobId:r.job_id,checks:checks.map(c=>({...c,passed:Boolean(c.passed)}))});
  }
  return id?releases[0]:{releases,nextCursor:rows.length>limit?cursorFor(Number(rows[limit-1].release_number)):null};
}
