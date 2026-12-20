import { createHmac, randomBytes } from "node:crypto";
import { TLSSocket } from "node:tls";
import type { Repository, Row, SqliteRepository } from "../../db/repository.js";
import type { HostingAdapter } from "./adapter.js";
import { fail, type Operation, type Scope } from "./jobQueue.js";
import { storefront, type PreviewSessionExchange } from "./serving.js";

type Access = Parameters<PreviewSessionExchange["authorize"]>[0];
type Binding = Access & {actorId:string;bundleKey16:string};
type Grant = {binding:Binding;exp:number};

export function* previewBinding(scope:Scope, releaseId:string, body:unknown):Operation<Binding> {
  const {tenantId,siteId,actorId} = scope;
  if (!body || typeof body!=="object" || Array.isArray(body) || Object.keys(body).length!==1 ||
      !("expectedPreviewGeneration" in body)) fail("VALIDATION_FAILED");
  const {expectedPreviewGeneration}=body;
  if (typeof expectedPreviewGeneration!=="number" || !Number.isSafeInteger(expectedPreviewGeneration) ||
      expectedPreviewGeneration<0) fail("VALIDATION_FAILED");
  const [row] = yield [`SELECT e.generation,e.current_release_id,e.active_domain_binding_id,e.active_domain_generation,
    e.active_bundle_key,e.active_content_manifest_sha256,r.bundle_key,r.content_manifest_sha256,
    d.id,d.domain_generation,d.hostname,d.status,d.ownership_verified_at,d.tls_verified_at,d.expires_at,d.last_error_code,
    EXISTS (SELECT 1 FROM hosted_content_revocations v WHERE v.tenant_id=r.tenant_id
      AND (v.site_id IS NULL OR v.site_id=r.site_id) AND (
        (v.target_kind='release' AND (v.target_id=r.id OR v.target_id=r.rollback_of_release_id OR EXISTS
          (SELECT 1 FROM hosted_releases b WHERE b.tenant_id=r.tenant_id AND b.site_id=r.site_id
            AND b.id=v.target_id AND b.bundle_key=r.bundle_key)))
        OR (v.target_kind='product' AND EXISTS (SELECT 1 FROM hosted_release_items i
          WHERE i.tenant_id=r.tenant_id AND i.site_id=r.site_id AND i.release_id=r.id
          AND i.item_kind='product' AND i.change_type!='removed' AND i.stable_item_id=v.target_id))
        OR (v.target_kind='asset' AND EXISTS (SELECT 1 FROM hosted_release_assets f
          WHERE f.tenant_id=r.tenant_id AND f.site_id=r.site_id AND f.release_id=r.id
          AND f.sanitized_sha256=v.target_id)))) AS revoked
    FROM hosted_releases r JOIN site_environments e USING(tenant_id,site_id)
    LEFT JOIN hosted_domains d ON d.tenant_id=e.tenant_id AND d.site_id=e.site_id AND d.environment=e.environment
      AND d.is_primary=1 AND d.kind='custom'
    WHERE r.tenant_id=? AND r.site_id=? AND r.id=? AND e.environment='preview'`,tenantId,siteId,releaseId];
  if (!row) fail("RELEASE_NOT_FOUND");
  if (row.current_release_id!==releaseId || Number(row.generation)!==expectedPreviewGeneration ||
      row.active_bundle_key!==row.bundle_key || row.active_content_manifest_sha256!==row.content_manifest_sha256)
    fail("VERSION_CONFLICT");
  if (row.status!=="ready" || !row.ownership_verified_at || !row.tls_verified_at || row.last_error_code)
    fail("PREVIEW_DOMAIN_NOT_READY");
  if (!(new Date(String(row.expires_at)).getTime()>Date.now())) fail("DOMAIN_PROOF_EXPIRED");
  if (row.id!==row.active_domain_binding_id || row.domain_generation!==row.active_domain_generation) fail("VERSION_CONFLICT");
  if (row.revoked) fail("RELEASE_CONTAINS_REVOKED_CONTENT");
  const bundleKey=String(row.bundle_key);
  return {tenantId,siteId,actorId,releaseId,bundleKey,bundleKey16:bundleKey.slice(0,16),environment:"preview",
    hostname:String(row.hostname),domainBindingId:String(row.id),domainGeneration:Number(row.domain_generation),
    previewGeneration:expectedPreviewGeneration};
}

function limiter(max:number) {
  const counts=new Map<string,number>();
  let minute=-1;
  return (...keys:string[])=>{
    const now=Math.floor(Date.now()/60000);
    if (minute!==now) {minute=now; counts.clear();}
    return keys.some(key=>{
      if (!counts.has(key) && counts.size>=10000) return true;
      const count=(counts.get(key)??0)+1;
      counts.set(key,count);
      return count>max;
    });
  };
}

const management=new WeakMap<Repository,ReturnType<typeof limiter>>();
const issuers=new WeakMap<Repository,(binding:Binding)=>string>();
export function limitManagement(repo:Repository,host:string,tenant:string) {
  const limited=management.get(repo)??limiter(600);
  management.set(repo,limited);
  if (limited("host:"+host,"tenant:"+tenant)) fail("RATE_LIMITED");
}

export function issuePreview(repo:Repository,body:Row) {
  const mint=issuers.get(repo);
  if (!mint) fail("ADAPTER_UNAVAILABLE");
  return {status:201,body:{token:mint(body as Binding)}};
}

// Single-process offline composition. Only keyed digests survive a request.
export function previewStorefront(repo:SqliteRepository,adapter:HostingAdapter,origin:string,
                                  signingKey:Buffer,perMinute=600) {
  const studio=new URL(origin);
  if (studio.protocol!=="https:" || studio.origin!==origin || signingKey.length<32 ||
      !Number.isSafeInteger(perMinute) || perMinute<1) throw Error("Invalid preview configuration");
  const handoffs=new Map<string,Grant>(), sessions=new Map<string,Grant>();
  const digest=(value:string)=>createHmac("sha256",signingKey).update(value).digest("hex");
  function mint(store:Map<string,Grant>,binding:Binding,ttl:number) {
    const now=Date.now();
    for (const [id,g] of store) {
      if (g.exp>now) break;
      store.delete(id);
    }
    if (store.size>=10000) fail("RATE_LIMITED");
    const value=randomBytes(32).toString("base64url");
    store.set(digest(value),{binding,exp:now+ttl});
    return value;
  }
  management.set(repo,limiter(perMinute));
  issuers.set(repo,binding=>mint(handoffs,binding,60000));
  async function live(grant:Grant) {
    const {tenantId,siteId,actorId,releaseId,previewGeneration}=grant.binding;
    const result=await repo.hosting({tenantId,siteId,actorId,id:releaseId,action:"preview-access",method:"GET",
      body:{expectedPreviewGeneration:previewGeneration},query:new URLSearchParams(),traceId:"",subPath:"",idemKey:"",reserved:[]});
    return grant.exp>Date.now() && JSON.stringify(result.body)===JSON.stringify(grant.binding);
  }
  const serve=storefront(repo.db,adapter,{
    async authorize(access,cookie) {
      const values=cookie.split(/;\s*/).filter(v=>v.startsWith("__Host-preview="));
      if (values.length!==1) return false;
      const grant=sessions.get(digest(values[0].slice("__Host-preview=".length)));
      if (!grant || grant.exp<=Date.now()) return false;
      const binding=grant.binding;
      if (Object.entries(access).some(([k,v])=>binding[k as keyof Access]!==v)) return false;
      return live(grant);
    },
  },studio.hostname,perMinute);
  const limited=limiter(perMinute);
  const headers={
    "Content-Security-Policy":"default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; script-src 'none'",
    "X-Content-Type-Options":"nosniff","Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store",
    "X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer","Cross-Origin-Resource-Policy":"same-origin",
  };
  const handler:typeof serve=async(req,res)=>{
    if (req.method!=="POST" || req.url!=="/__preview-access") return serve(req,res);
    const deny=(status:number)=>{res.writeHead(status,headers);res.end();};
    try {
      const host=req.headers.host;
      if (!(req.socket instanceof TLSSocket) || !req.socket.encrypted || !host || host===studio.hostname ||
          !/^[a-z0-9.-]+$/.test(host) || !("servername" in req.socket) || req.socket.servername!==host ||
          req.headersDistinct.host?.length!==1 ||
          Object.keys(req.headers).some(k=>k==="forwarded" || k.startsWith("x-forwarded-"))) return deny(404);
      if (limited("ip:"+req.socket.remoteAddress,"host:"+host)) return deny(429);
      const domain=repo.db.prepare("SELECT tenant_id FROM hosted_domains WHERE hostname=? AND environment='preview' AND is_primary=1 AND kind='custom' AND status='ready'").get(host);
      if (!domain) return deny(404);
      if (limited("tenant:"+domain.tenant_id)) return deny(429);
      if (req.headers.origin!==origin || req.headersDistinct.origin?.length!==1 ||
          req.headers["sec-fetch-mode"]!=="navigate" || req.headers["sec-fetch-dest"]!=="document" ||
          req.headers["content-type"]!=="application/x-www-form-urlencoded") return deny(403);
      let raw="";
      for await (const chunk of req.iterator({destroyOnReturn:false})) {
        if (raw.length+chunk.length>128) return deny(400);
        raw+=chunk.toString("utf8");
      }
      if (!/^token=[A-Za-z0-9_-]{43}$/.test(raw)) return deny(400);
      const id=digest(raw.slice(6)), grant=handoffs.get(id);
      if (!grant || grant.binding.hostname!==host || grant.binding.tenantId!==domain.tenant_id) return deny(403);
      // Consume before yielding to another request.
      handoffs.delete(id);
      if (grant.exp<=Date.now() || !await live(grant)) return deny(403);
      const value=mint(sessions,grant.binding,900000);
      res.writeHead(200,{...headers,"Set-Cookie":"__Host-preview="+value+"; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=900"});
      res.end('<!doctype html><html lang="zh"><meta charset="utf-8"><title>预览</title><a href="/">继续预览</a></html>');
    } catch {deny(403);}
  };
  return handler;
}
