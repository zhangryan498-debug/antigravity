import { createHash } from "node:crypto";
import type { StagedFile } from "./adapter.js";
import { fail } from "./jobQueue.js";
import type { buildManifest } from "./manifest.js";
import type { DatabaseSync } from "node:sqlite";
import type { IncomingMessage, ServerResponse } from "node:http";
import { TLSSocket } from "node:tls";
import type { HostingAdapter, ReleaseRef } from "./adapter.js";

type Manifest = Pick<ReturnType<typeof buildManifest>, "bundleKey" | "files"> & { canonicalHost: string };
type Target = { environment: "preview" | "production"; hostname: string };
type Reply = { status: number; headers: Record<string, string>; body: Buffer };
export type FixedHandler = (host: string, path: string, method: string) => Reply;
export type ProbeTarget = Target & {
  exchange?: (serve: FixedHandler, host: string, path: string) => Promise<Reply>;
};

const security = {
  "content-security-policy": "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; script-src 'none'",
  "x-content-type-options": "nosniff",
};

function headersFor(environment: Target["environment"], mime: string, versioned: boolean) {
  const image = mime.startsWith("image/");
  const immutable = versioned && (image || mime === "text/css");
  return {
    ...security,
    "content-type": image ? mime : mime + "; charset=utf-8",
    ...environment === "preview" ? {
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
      "referrer-policy": "no-referrer",
      "cross-origin-resource-policy": "same-origin",
    } : { "cache-control": immutable ? "public, max-age=300, immutable" : "no-cache" },
  };
}

// Internal only. The caller selects one verified map before dispatch. No request can select a release.
export function fixedHandler({ environment, hostname }: Target, manifest: Manifest,
                             files: ReadonlyMap<string, StagedFile>): FixedHandler {
  if (!hostname || !["preview", "production"].includes(environment) ||
      (environment === "production" && hostname !== manifest.canonicalHost)) fail("RELEASE_CHECK_FAILED");
  const prefix = "/v/" + manifest.bundleKey.slice(0, 16) + "/";
  const deny = (status: number) => ({ status, headers: { ...security, "cache-control": "no-store" }, body: Buffer.alloc(0) });
  return (host, path, method) => {
    if (host !== hostname || !path.startsWith("/") || /[^a-zA-Z0-9_./-]|\.\./.test(path)) return deny(404);
    if (method !== "GET" && method !== "HEAD") return deny(405);
    const versioned = path.startsWith(prefix);
    const key = path === "/" ? "index.html" : path.slice(versioned ? prefix.length : 1);
    const file = files.get(key);
    if (!file || !manifest.files.some(entry => entry.path === key)) return deny(404);
    return { status: 200, headers: headersFor(environment, file.mimeType, versioned),
      body: method === "HEAD" ? Buffer.alloc(0) : file.body };
  };
}

export async function probeFixedTarget(target: ProbeTarget, manifest: Manifest,
                                       files: ReadonlyMap<string, StagedFile>) {
  const serve = fixedHandler(target, manifest, files);
  const prefix = "/v/" + manifest.bundleKey.slice(0, 16) + "/";
  for (const file of manifest.files) {
    const paths = ["/" + file.path, prefix + file.path];
    if (file.path === "index.html") paths.push("/");
    for (const path of paths) {
      const reply = target.exchange ? await target.exchange(serve, target.hostname, path)
        : serve(target.hostname, path, "GET");
      const expected = headersFor(target.environment, file.mimeType, path.startsWith(prefix));
      if (reply.status !== 200 || reply.body.length !== file.bytes ||
          createHash("sha256").update(reply.body).digest("hex") !== file.sha256 ||
          Object.entries(expected).some(([name, value]) => reply.headers[name] !== value)) {
        fail("RELEASE_CHECK_FAILED");
      }
    }
  }
}

type Access = Target & {
  tenantId: string; siteId: string; releaseId: string; bundleKey: string;
  domainBindingId: string; domainGeneration: number; previewGeneration: number;
};

export interface PreviewSessionExchange {
  // The exchange owns cookie parsing, fresh membership, site access and generation checks.
  authorize(access: Access, cookie: string): Promise<boolean>;
}

function lookup(db: DatabaseSync, host: string, prefix: string | null) {
  return db.prepare(`SELECT d.tenant_id AS tenantId,d.site_id AS siteId,d.environment,d.hostname,
    d.id AS domainBindingId,d.domain_generation AS domainGeneration,d.expires_at AS expires,
    e.generation AS previewGeneration,e.current_release_id AS currentId,
    e.active_domain_binding_id AS binding,e.active_domain_generation AS proof,
    e.active_bundle_key AS activeKey,e.active_content_manifest_sha256 AS activeHash,
    r.id AS releaseId,r.bundle_key AS bundleKey,r.content_manifest_json AS manifestJson,
    r.content_manifest_sha256 AS contentManifestSha256,a.operation,a.occurred_at AS displaced,
    EXISTS (SELECT 1 FROM hosted_activations u WHERE u.tenant_id=d.tenant_id AND u.site_id=d.site_id
      AND u.environment=d.environment AND u.operation='unpublish' AND u.generation>a.generation) AS withdrawn,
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
    FROM hosted_domains d JOIN site_environments e USING(tenant_id,site_id,environment)
    JOIN hosted_releases r ON r.tenant_id=d.tenant_id AND r.site_id=d.site_id
    LEFT JOIN hosted_activations a ON a.tenant_id=d.tenant_id AND a.site_id=d.site_id
      AND a.environment=d.environment AND a.previous_release_id=r.id AND a.generation<=e.generation
    WHERE d.hostname=? AND d.status='ready' AND d.is_primary=1 AND d.kind='custom'
      AND d.ownership_verified_at IS NOT NULL AND d.tls_verified_at IS NOT NULL
      AND (r.id=e.current_release_id OR a.previous_release_id IS NOT NULL)
      AND (? IS NULL OR substr(r.bundle_key,1,16)=?)
    ORDER BY (r.id=e.current_release_id) DESC,a.generation DESC LIMIT 1`).get(host,prefix,prefix) as
      (Access & ReleaseRef & { expires: string; currentId: string | null; binding: string; proof: number;
        activeKey: string; activeHash: string; operation: string; displaced: string; withdrawn: number;
        revoked: number }) | undefined;
}

// Offline only. The caller owns TLS and the listener. No external provider or implicit startup.
export function storefront(db: DatabaseSync, adapter: HostingAdapter, sessions: PreviewSessionExchange,
                           workbenchHost: string, perMinute = 600) {
  const counts = new Map<string, number>();
  let minute = -1;
  return async (req: IncomingMessage, res: ServerResponse) => {
    const deny = (status: number) => {
      res.writeHead(status, headersFor("preview", "text/plain", false));
      res.end();
    };
    try {
      const host = req.headers.host;
      if (!(req.socket instanceof TLSSocket) || !req.socket.encrypted || !host ||
          host === workbenchHost.toLowerCase() || !/^[a-z0-9.-]+$/.test(host) ||
          !("servername" in req.socket) || req.socket.servername !== host ||
          req.headersDistinct.host?.length !== 1 ||
          Object.keys(req.headers).some(k => k === "forwarded" || k.startsWith("x-forwarded-"))) return deny(404);
      const now = Math.floor(Date.now()/60000);
      if (minute !== now) { minute = now; counts.clear(); }
      const limited = (key: string) => {
        if (!counts.has(key) && counts.size >= 10000) return true;
        const n = (counts.get(key) ?? 0) + 1;
        counts.set(key,n);
        return n > perMinute;
      };
      if (limited("ip:"+req.socket.remoteAddress) || limited("host:"+host)) return deny(429);
      const method = req.method;
      if (method !== "GET" && method !== "HEAD") return deny(405);
      const raw = req.url ?? "";
      if (!raw.startsWith("/") || /%2f/i.test(raw)) return deny(404);
      let path;
      try { path = decodeURIComponent(raw); } catch { return deny(404); }
      if (/[^a-zA-Z0-9_./-]|\.\.|\/\//.test(path)) return deny(404);
      const prefix = /^\/v\/([a-f0-9]{16})\//.exec(path)?.[1] ?? null;
      if (path.startsWith("/v/") && !prefix) return deny(404);
      const row = lookup(db,host,prefix);
      if (!row) return deny(404);
      if (limited("tenant:"+row.tenantId)) return deny(429);
      const {tenantId,siteId,releaseId,manifestJson,contentManifestSha256,environment,hostname,
        bundleKey,domainBindingId,domainGeneration,previewGeneration} = row;
      const ref = {tenantId,siteId,releaseId,manifestJson,contentManifestSha256};
      const retire = async () => { await adapter.retireCaches(ref); deny(410); };
      const active = row.currentId === releaseId;
      const valid = () => {
        if (row.revoked || !row.currentId || row.binding !== domainBindingId ||
            row.proof !== domainGeneration || !(Date.parse(row.expires) > Date.now())) return false;
        if (active) return row.activeKey === bundleKey && row.activeHash === contentManifestSha256;
        const age = Date.now() - Date.parse(row.displaced);
        return environment === "production" && prefix && !row.withdrawn &&
          (row.operation === "publish" || row.operation === "rollback") && age >= 0 && age < 86400000;
      };
      if (!valid()) return await retire();
      if (!active && !/^\/v\/[a-f0-9]{16}\/(assets\/site\.css|images\/[a-f0-9]{64}\.(jpg|png|webp))$/.test(path))
        return deny(404);
      const manifest: Manifest = JSON.parse(manifestJson);
      if (manifest.bundleKey !== bundleKey) return deny(404);

      if (environment === "preview" && !(await sessions.authorize({tenantId,siteId,releaseId,environment,
        hostname,bundleKey,domainBindingId,domainGeneration,previewGeneration},req.headers.cookie ?? ""))) return deny(403);
      const files = await adapter.resolveServingMap(ref);
      const reply = fixedHandler({environment,hostname},manifest,files)(host,path,method);
      if (reply.status !== 200) return deny(reply.status);
      // Do not send bytes across a pointer, proof or revocation change during asynchronous reads.
      if (!valid() || JSON.stringify(lookup(db,host,prefix)) !== JSON.stringify(row)) return await retire();
      res.writeHead(200,reply.headers);
      res.end(reply.body);
    } catch { deny(404); }
  };
}
