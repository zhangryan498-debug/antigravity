import { rollbackPreview } from "./releaseService.js";
import { randomUUID } from "node:crypto";
import type { Role, StudioState } from "../../contracts.js";
import { commitEnvironmentSwitch, type Repository, type Row } from "../../db/repository.js";
import { hostedPermissions, siteProjection, WorkspaceChangeError } from "../workspace/permissions.js";
import type { HostingAdapter, StageInput } from "./adapter.js";
import { fail, type Scope, type Operation } from "./jobQueue.js";
import { canonical, sha256 } from "./manifest.js";
import { probeFixedTarget, type ProbeTarget } from "./serving.js";

type Target = { tenantId: string; siteId: string; releaseId: string };
export type Production = {
  adapter: Pick<HostingAdapter, "stageRelease" | "resolveServingMap">;
  activePolicyVersion?: () => string;
  exchange?: ProbeTarget["exchange"];
};
const parse = (value: unknown) => typeof value === "string" ? JSON.parse(value) : value;

// The approval writer uses the approved version. Publishing advances it exactly once.
export function approvalDigest(r: Row, approvedVersion: number) {
  return sha256(canonical([r.tenant_id, r.site_id, r.id, approvedVersion, r.frozen_input_sha256,
    r.bundle_key, r.content_manifest_sha256, r.base_generation, r.base_release_id, r.canonical_host,
    r.approved_domain_environment, r.approved_domain_binding_id, r.approved_domain_generation,
    r.approved_policy_version, r.approved_by, r.approved_at, Boolean(r.self_approved)]));
}

function* loadStage({ tenantId, siteId, releaseId }: Target): Operation<StageInput> {
  const key = [tenantId, siteId, releaseId];
  const [r] = yield [`SELECT * FROM hosted_releases WHERE tenant_id=? AND site_id=? AND id=?`, ...key];
  if (!r) fail("RELEASE_CHECK_FAILED");
  const assets = yield [`SELECT a.media_ref_id,a.sanitized_sha256,o.measured_mime,o.bytes
    FROM hosted_release_assets a JOIN hosted_asset_objects o USING(tenant_id,site_id,sanitized_sha256)
    WHERE a.tenant_id=? AND a.site_id=? AND a.release_id=?`, ...key];
  return { tenantId, siteId, releaseId, input: parse(r.frozen_input_json),
    manifestJson: canonical(parse(r.content_manifest_json)), contentManifestSha256: String(r.content_manifest_sha256),
    bindings: assets.map(a => ({ mediaRefId: String(a.media_ref_id), sanitizedSha256: String(a.sanitized_sha256),
      bytes: Number(a.bytes), mimeType: String(a.measured_mime),
      ext: a.measured_mime === "image/jpeg" ? "jpg" : String(a.measured_mime).slice(6) })) };
}

function* primaryDomain(tenantId: string, siteId: string, environment: string): Operation<{ domain?: Row }> {
  const [domain] = yield [`SELECT * FROM hosted_domains WHERE tenant_id=? AND site_id=?
    AND environment=? AND kind='custom' AND is_primary=1`, tenantId, siteId, environment];
  return { domain };
}

export async function probeRelease(repo: Repository, target: Target & { operation: "preview_stage" | "production_publish" | "production_rollback" }, production: Production) {
  const stage = await repo.mediaTransaction(target, loadStage(target));
  const manifest = JSON.parse(stage.manifestJson);
  const environment = target.operation === "preview_stage" ? "preview" : "production";
  const domain = environment === "preview"
    ? (await repo.mediaTransaction(target, primaryDomain(target.tenantId, target.siteId, environment))).domain : undefined;
  if (environment === "preview" && !domain) return "DOMAIN_NOT_READY" as const;
  const proof = { releaseId: target.releaseId, environment, bundle: manifest.bundleKey,
    host: domain ? String(domain.hostname) : manifest.canonicalHost,
    binding: domain?.id, domainGeneration: domain?.domain_generation,
    manifest: stage.contentManifestSha256, frozen: sha256(canonical(stage.input)) };
  if (target.operation === "production_rollback") {
    const { source } = await repo.mediaTransaction(target,(function* (): Operation<{source:string}> {
      const [row] = yield ["SELECT rollback_of_release_id FROM hosted_releases WHERE tenant_id=? AND site_id=? AND id=?",
        target.tenantId,target.siteId,target.releaseId];
      return {source:String(row.rollback_of_release_id)};
    })());
    await production.adapter.resolveServingMap({...stage,releaseId:source});
  }
  await production.adapter.stageRelease(stage);
  const files = await production.adapter.resolveServingMap(stage);
  try {
    await probeFixedTarget({ environment, hostname: proof.host, exchange: production.exchange }, manifest, files);
  } catch (error) {
    if (error instanceof WorkspaceChangeError && error.code === "RELEASE_CHECK_FAILED") return "health_probe_failed" as const;
    throw error;
  }
  return { ...proof, checkedAt: new Date().toISOString() };
}

export type Proof = Exclude<Awaited<ReturnType<typeof probeRelease>>, string>;

// Mirror capture's public fields only. Unrelated workspace edits cannot invalidate approval.
function* catalogMatches(r: Row, site: Row): Operation<boolean> {
  const key = [String(r.tenant_id), String(r.site_id)];
  const state: StudioState = parse(site.state_json);
  const draft: StudioState["site"] = r.site_id === "site-default" ? state.site : parse(site.draft_json);
  const excluded = yield ["SELECT product_id FROM site_product_flags WHERE tenant_id=? AND site_id=? AND publication_state='excluded'", ...key];
  const blocked = new Set(excluded.map(x => x.product_id));
  const ready = new Map(state.products.filter(p => p.status === "ready" && !blocked.has(p.id)).map(p => [p.id,p]));
  const items = yield [`SELECT stable_item_id,public_snapshot_json FROM hosted_release_items WHERE tenant_id=? AND site_id=?
    AND release_id=? AND item_kind='product' AND change_type!='removed'`, ...key, String(r.id)];
  const snapshots = new Map(items.map(i => [i.stable_item_id, canonical(parse(i.public_snapshot_json))]));
  const assets = yield [`SELECT a.product_id,a.media_ref_id,a.sanitized_sha256,o.measured_mime
    FROM hosted_release_assets a JOIN hosted_asset_objects o USING(tenant_id,site_id,sanitized_sha256)
    WHERE a.tenant_id=? AND a.site_id=? AND a.release_id=?`, ...key, String(r.id)];
  const { brand, headline, description, template, density, radiusStyle, shippingPolicy, externalStoreUrl, faqItems } = draft;
  const products = [];
  for (const id of draft.productIds) {
    const p = ready.get(id);
    if (!p) continue;
    const { name, sku, priceCents, compareAtCents, description, palette, externalUrl } = p;
    const media = [];
    for (const ref of [...p.media ?? []].sort((a,b) => a.order-b.order)) {
      const a = assets.find(a => a.product_id === id && a.media_ref_id === ref.id);
      if (!a) return false;
      const ext = a.measured_mime === "image/jpeg" ? "jpg" : String(a.measured_mime).slice(6);
      media.push({ alt: ref.alt, path: "images/" + a.sanitized_sha256 + "." + ext });
    }
    const product = { name, sku, priceCents, compareAtCents, description, palette,
      externalUrl: externalUrl?.trim() || undefined, media };
    if (canonical(product) !== snapshots.get(id)) return false;
    products.push(product);
  }
  return products.length > 0 && products.length === items.length && sha256(canonical({ products,
    site: { brand, headline, description, template, density, radiusStyle, shippingPolicy,
      externalStoreUrl: externalStoreUrl?.trim() || undefined, faqItems: faqItems?.map(({q,a}) => ({q,a})) }
  })) === r.frozen_input_sha256;
}

export function* publish(j: Row, proof: Proof, production: Production, now: string): Operation<string | null> {
  const tenantId = String(j.tenant_id), siteId = String(j.site_id), jobId = String(j.job_id);
  const id = String(j.target_id), actorId = String(j.initiating_actor_id), trace = String(j.trace_id);
  const key = [tenantId, siteId];
  const [r] = yield [`SELECT * FROM hosted_releases WHERE tenant_id=? AND site_id=? AND id=?`, ...key, id];
  const preview = j.operation === "preview_stage";
  const environment = preview ? "preview" : "production";
  const rollback = j.operation === "production_rollback";
  if (!r || r.kind !== (rollback ? "rollback" : "standard") || r.status !== (preview ? "draft" : "publishing") ||
      r.version !== j.expected_release_version || proof.releaseId !== id || proof.environment !== environment)
    return "VERSION_CONFLICT";
  if (!preview && (
      r.base_generation !== j.expected_generation || r.base_release_id !== j.expected_previous_release_id ||
      r.preview_only_host || Boolean(r.rollback_fast_path) !== rollback || r.canonical_domain_environment !== "production" ||
      (!rollback && r.approved_domain_environment !== "production"))) return "VERSION_CONFLICT";
  const [site] = yield [`SELECT s.draft_json,w.state_json FROM sites s JOIN tenant_workspaces w USING(tenant_id)
    WHERE s.tenant_id=? AND s.id=? AND s.lifecycle_status<>'archived'`, ...key];
  if (!site) return "SITE_NOT_FOUND";
  const live = yield* liveMembers(tenantId, siteId);
  const actor = live.find(m => m.id === actorId && m.permissions.includes(rollback ? "hosting:rollback" : preview ? "hosting:stage" : "hosting:publish"));
  if (!actor) return rollback ? "PERMISSION_REVOKED" : "PERMISSION_DENIED";
  if (!preview && !rollback) {
    const denied = activatorError(live, actorId, r.approved_by);
    if (denied) return denied;
  }
  const { domain } = yield* primaryDomain(tenantId, siteId, environment);
  if (!domain) return preview ? "DOMAIN_NOT_READY" : "APPROVAL_STALE_DOMAIN";
  if (preview) {
    if (domain.id !== proof.binding || domain.hostname !== proof.host || domain.domain_generation !== proof.domainGeneration)
      return "VERSION_CONFLICT";
  } else if (rollback) {
    if (domain.id !== r.canonical_domain_binding_id || domain.hostname !== r.canonical_host ||
        domain.domain_generation !== r.fast_path_domain_generation) return "APPROVAL_STALE_DOMAIN";
    if (r.version !== 1 || j.expected_domain_generation !== null || r.approved_by !== null || r.approval_digest !== null ||
        actorId !== r.created_by || !nonempty(r.reason) || !r.reason.trim()) return "RELEASE_CHECK_FAILED";
    let accepted, ids;
    try {
      accepted = parse(j.progress_json)?.accepted?.rollbackPreviewDigest;
      ids = parse(r.confirmed_withdrawn_products_json);
    } catch { accepted = undefined; } // Check Class 4 before reporting corrupt disclosure.
    try {
      const target = yield* disclosure({tenantId,siteId,actorId,now,traceId:trace,email:actor.email,role:actor.role},
        String(r.rollback_of_release_id),Number(j.expected_generation),j.expected_previous_release_id as string|null,ids,accepted);
      if (target.bundle_key !== r.bundle_key || target.content_manifest_sha256 !== r.content_manifest_sha256 ||
          target.canonical_host !== domain.hostname || target.canonical_domain_binding_id !== domain.id ||
          target.frozen_input_sha256 !== r.frozen_input_sha256) return "RELEASE_CHECK_FAILED";
    } catch (err) {
      if (err instanceof WorkspaceChangeError) return err.code;
      throw err;
    }
    if (sha256(canonical(ids)) !== r.confirmed_withdrawn_products_sha256) return staleDisclosure;
    if (fastDigest(r) !== r.rollback_fast_path_digest) return "RELEASE_CHECK_FAILED";
  } else if (staleDomain(r, domain)) return "APPROVAL_STALE_DOMAIN";
  const error = domainError(domain, now);
  if (error) return error;
  const policy = (production.activePolicyVersion ?? activePolicyVersion)();
  if (rollback && (!policy || policy !== r.fast_path_policy_version)) return "APPROVAL_STALE_POLICY";
  if (!preview && !rollback && (!r.approved_policy_version || policy !== r.approved_policy_version))
    return "APPROVAL_STALE_POLICY";
  if (proof.bundle !== r.bundle_key || (!preview && proof.host !== r.canonical_host) || proof.manifest !== r.content_manifest_sha256 ||
      proof.frozen !== r.frozen_input_sha256 || sha256(canonical(parse(r.content_manifest_json))) !== proof.manifest ||
      sha256(canonical(parse(r.frozen_input_json))) !== proof.frozen ||
      (!preview && !rollback && r.approval_digest !== approvalDigest(r, Number(r.version)-1))) return "RELEASE_CHECK_FAILED";
  if (!preview && !rollback) {
    const blocked = yield* contentError(r, site);
    if (blocked) return blocked;
  }
  const previous = j.expected_previous_release_id as string | null, base = Number(j.expected_generation);
  const binding = String(domain.id), domainGeneration = Number(domain.domain_generation);
  const { generation } = yield* commitEnvironmentSwitch({ tenantId, siteId, operation: preview ? "preview_stage" : rollback ? "production_rollback" : "production_publish",
    expectedGeneration: base, expectedPreviousReleaseId: previous, now, jobId, leaseEpoch: Number(j.lease_epoch),
    releaseId: id, domainBindingId: binding, domainGeneration, bundleKey: proof.bundle,
    contentManifestSha256: proof.manifest, healthCheckedAt: proof.checkedAt,
    healthFreshUntil: new Date(Date.parse(proof.checkedAt) + 300000).toISOString() });
  let displaced: number | null = null;
  let updated: Row;
  if (preview) {
    [updated] = yield [`UPDATE hosted_releases SET preview_verified_at=?,version=version+1,updated_at=?
      WHERE tenant_id=? AND site_id=? AND id=? AND status='draft' AND version=? RETURNING version`,
      now, now, ...key, id, Number(r.version)];
    if (!updated) fail("VERSION_CONFLICT");
    const [activation] = yield [`INSERT INTO hosted_activations(tenant_id,site_id,environment,generation,base_generation,
      operation,job_id,previous_release_id,new_release_id,domain_binding_id,domain_generation,policy_version,
      frozen_input_sha256,bundle_key,content_manifest_sha256,actor_id,occurred_at)
      VALUES (?,?,'preview',?,?,'preview',?,?,?,?,?,?,?,?,?,?,?) RETURNING generation`,
      ...key, generation, base, jobId, previous, id, binding, domainGeneration, policy,
      proof.frozen, proof.bundle, proof.manifest, actorId, now];
    if (!activation) fail("INVALID_STATE");
  } else {
    [updated] = yield [`UPDATE hosted_releases SET status='published',version=version+1,published_by=?,
      published_at=?,updated_at=? WHERE tenant_id=? AND site_id=? AND id=? AND status='publishing' AND version=?
      RETURNING version`, actorId, now, now, ...key, id, Number(r.version)];
    if (!updated) fail("VERSION_CONFLICT");
    if (rollback) {
      if (previous !== null) {
        const [old] = yield [`UPDATE hosted_releases SET status='rolled_back',version=version+1,updated_at=?
          WHERE tenant_id=? AND site_id=? AND id=? AND status='published' RETURNING version`,now,...key,previous];
        if (!old) fail("VERSION_CONFLICT");
        displaced = Number(old.version);
      }
      yield [`INSERT INTO hosted_activations(tenant_id,site_id,environment,generation,base_generation,operation,job_id,
        previous_release_id,new_release_id,domain_binding_id,domain_generation,policy_version,frozen_input_sha256,bundle_key,
        content_manifest_sha256,actor_id,rollback_of_release_id,displaced_by_rollback,fast_path_digest,reason,occurred_at)
        VALUES (?,?,'production',?,?,'rollback',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,...key,generation,base,jobId,previous,id,
        binding,domainGeneration,policy,proof.frozen,proof.bundle,proof.manifest,actorId,String(r.rollback_of_release_id),
        Number(previous !== null),String(r.rollback_fast_path_digest),String(r.reason),now];
    } else {
      const [activation] = yield [`INSERT INTO hosted_activations(tenant_id,site_id,environment,generation,base_generation,
        operation,job_id,previous_release_id,new_release_id,domain_binding_id,domain_generation,policy_version,
        frozen_input_sha256,bundle_key,content_manifest_sha256,actor_id,approved_by,approved_domain_environment,
        approved_domain_binding_id,approved_domain_generation,approved_policy_version,approval_digest,occurred_at)
        SELECT tenant_id,site_id,'production',?,base_generation,'publish',?,base_release_id,id,approved_domain_binding_id,
        approved_domain_generation,approved_policy_version,frozen_input_sha256,bundle_key,content_manifest_sha256,?,
        approved_by,approved_domain_environment,approved_domain_binding_id,approved_domain_generation,approved_policy_version,
        approval_digest,? FROM hosted_releases WHERE tenant_id=? AND site_id=? AND id=? RETURNING generation`,
        generation, jobId, actorId, now, ...key, id];
      if (!activation) fail("INVALID_STATE");
    }
    yield [`UPDATE hosted_failure_tasks SET status='resolved',resolved_by_release_id=?,resolved_at_production_generation=?,
      resolved_at=? WHERE tenant_id=? AND site_id=? AND status='open' AND failed_at_production_generation<=?`,
      id, generation, now, ...key, base];
  }
  const action = preview ? "preview_ready" : "published";
  const [audit] = yield [`INSERT INTO audit_logs(id,tenant_id,actor_id,actor_email,actor_role,action,resource_type,
    resource_id,trace_id,metadata_json,created_at) VALUES (?,?,?,?,?,?,'release',?,?,?,?) RETURNING id`,
    randomUUID(), tenantId, actorId, actor.email, actor.role, "hosting." + action, id, trace, JSON.stringify({ siteId, jobId, generation }), now];
  if (!audit) fail("INVALID_STATE");
  const data = {
    release_id: id, release_number: Number(r.release_number), release_version: Number(updated.version),
      status: preview ? "draft" : "published", kind: r.kind, environment, generation, previous_release_id: previous,
      bundle_key: r.bundle_key, content_manifest_sha256: proof.manifest, ...(rollback ? {fast_path_digest:r.rollback_fast_path_digest,rollback_of_release_id:r.rollback_of_release_id} : preview ? {} : { approval_digest: r.approval_digest }),
      domain_binding_id: binding, domain_generation: domainGeneration, hostname: domain.hostname, domain_status: domain.status };
  yield* emitRelease(tenantId,siteId,id,actorId,trace,now,action,data);
  if (rollback) yield* emitRelease(tenantId,siteId,id,actorId,trace,now,"rolled_back",
    {...data,displaced_release_id:previous,displaced_release_version:displaced});
  return null;
}

export const activePolicyVersion = () => "m3-r8";

function* liveMembers(tenantId: string, siteId: string): Operation<{id: unknown; email: string; role: Role; permissions: typeof hostedPermissions[Role]}[]> {
  const members = yield [`SELECT m.user_id,m.role,u.email,b.role AS binding FROM memberships m JOIN users u ON u.id=m.user_id
    LEFT JOIN site_role_bindings b ON b.tenant_id=m.tenant_id AND b.user_id=m.user_id AND b.site_id=?
    WHERE m.tenant_id=? AND m.status='active'`, siteId, tenantId];
  const live = members.flatMap(m => {
    const role = siteProjection(m.role as Role, siteId, m.binding as Role | undefined)?.role;
    return role ? [{ id: m.user_id, email: String(m.email), role, permissions: hostedPermissions[role] }] : [];
  });
  return live;
}

function activatorError(live: {id: unknown; permissions: typeof hostedPermissions[Role]}[], actorId: string, approvedBy: unknown) {
  const approvers = live.filter(m => m.permissions.includes("hosting:approve"));
  const publishers = live.filter(m => m.permissions.includes("hosting:publish"));
  if (!approvers.some(m => m.id === approvedBy)) return "PERMISSION_DENIED";
  if (actorId === approvedBy && (approvers.length >= 2 || publishers.some(m => m.id !== actorId)))
    return "SEPARATION_OF_DUTIES_REQUIRED";
}

function staleDomain(r: Row, domain: Row | undefined) {
  return !domain || domain.id !== r.approved_domain_binding_id || domain.id !== r.canonical_domain_binding_id ||
    domain.hostname !== r.canonical_host || domain.domain_generation !== r.approved_domain_generation;
}

function domainError(domain: Row, now: string) {
  if (domain.status === "suspended") return domain.last_error_code === "DOMAIN_PROOF_EXPIRED" ?
    "DOMAIN_PROOF_EXPIRED" : "DOMAIN_PROOF_SUSPENDED";
  if (domain.status !== "ready" || !domain.ownership_verified_at || !domain.tls_verified_at || domain.last_error_code)
    return "DOMAIN_NOT_READY";
  if (!(Date.parse(String(domain.expires_at)) > Date.parse(now))) return "DOMAIN_PROOF_EXPIRED";
}

function* contentError(r: Row, site: Row): Operation<"RELEASE_CONTAINS_REVOKED_CONTENT" | "RELEASE_CHECK_FAILED" | null> {
  const siteId = String(r.site_id), id = String(r.id), key = [String(r.tenant_id), siteId];
  const [revoked] = yield [`SELECT 1 FROM hosted_content_revocations v WHERE v.tenant_id=?
    AND (v.site_id IS NULL OR v.site_id=?) AND (
      (v.target_kind='release' AND EXISTS (SELECT 1 FROM hosted_releases b WHERE b.tenant_id=v.tenant_id
        AND b.site_id=? AND b.id=v.target_id AND b.bundle_key=?))
      OR (v.target_kind='product' AND EXISTS (SELECT 1 FROM hosted_release_items i WHERE i.tenant_id=v.tenant_id
        AND i.site_id=? AND i.release_id=? AND i.item_kind='product' AND i.change_type!='removed' AND i.stable_item_id=v.target_id))
      OR (v.target_kind='asset' AND EXISTS (SELECT 1 FROM hosted_release_assets a WHERE a.tenant_id=v.tenant_id
        AND a.site_id=? AND a.release_id=? AND a.sanitized_sha256=v.target_id))) LIMIT 1`,
    ...key, siteId, String(r.bundle_key), siteId, id, siteId, id];
  if (revoked) return "RELEASE_CONTAINS_REVOKED_CONTENT";
  if (!(yield* catalogMatches(r, site))) return "RELEASE_CHECK_FAILED";
  return null;
}

export function* failureTasks({tenantId, siteId}: Scope): Operation<Row[]> {
  const rows = yield [`SELECT release_id,failed_at_production_generation,safe_error_code,created_at
    FROM hosted_failure_tasks WHERE tenant_id=? AND site_id=? AND status='open'
    ORDER BY created_at DESC,release_id`,tenantId,siteId];
  return rows.map(r => ({siteId, releaseId:r.release_id, status:"open",
    failedAtProductionGeneration:r.failed_at_production_generation, safeErrorCode:r.safe_error_code, createdAt:r.created_at}));
}

export function* emitRelease(tenantId: string, siteId: string, id: string, actorId: string, trace: string,
  now: string, action: string, data: Row): Operation<void> {
  const [stream] = yield [`UPDATE hosted_site_event_streams SET last_site_seq=last_site_seq+1,updated_at=?
    WHERE tenant_id=? AND site_id=? RETURNING last_site_seq`, now, tenantId, siteId];
  if (!stream) fail("INVALID_STATE");
  const event = { event_id: randomUUID(), stream_seq: Number(stream.last_site_seq), type: "release.v1." + action,
    version: 1, occurred_at: now, tenant_id: tenantId, site_id: siteId, actor_id: actorId, trace_id: trace,
    resource: { type: "release", id },
    data };
  const [sent] = yield [`INSERT INTO outbox_events(event_id,tenant_id,event_type,version,actor_id,trace_id,payload_json,occurred_at)
    VALUES (?,?,?,1,?,?,?,?) RETURNING event_id`, event.event_id, tenantId, event.type, actorId, trace, JSON.stringify(event), now];
  if (!sent) fail("INVALID_STATE");
}

const nonempty = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const predecessor = (v: unknown): v is string | null => v === null || nonempty(v);
const digest = (v: unknown): v is string => nonempty(v) && /^[a-f0-9]{64}$/.test(v);
const generation = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

// Construct fields in hash order and reject any deviation from the command's key set.
function strictCommand<T extends Row>(body: object, command: T): T {
  const keys = Object.keys(body);
  if (keys.length !== Object.keys(command).length || keys.some(key => !Object.hasOwn(command, key)))
    fail("VALIDATION_FAILED");
  return command;
}

type Submit = { expectedReleaseVersion: number; bundleKey: string; contentManifestSha256: string };
type Command =
  | { expectedReleaseVersion: number; reason: string }
  | { expectedReleaseVersion: number; expectedPreviewGeneration: number; expectedPreviewReleaseId: string | null }
  | { expectedReleaseVersion: number; expectedProductionGeneration: number; expectedPreviousReleaseId: string | null;
      approvalDigest: string; reason: string }
  | Submit
  | (Submit & { expectedBaseGeneration: number; expectedBaseReleaseId: string | null; expectedDomainBindingId: string;
      expectedDomainGeneration: number; expectedPolicyVersion: string; comment?: string });

export function parseTransition(action: string, body: unknown): Command | undefined {
  if (!["preview", "submit", "reject", "approve", "publish"].includes(action)) return;
  if (!body || typeof body !== "object" || Array.isArray(body)) fail("VALIDATION_FAILED");
  const input = body as Row;
  const { expectedReleaseVersion } = input;
  if (!generation(expectedReleaseVersion) || !expectedReleaseVersion) fail("VALIDATION_FAILED");
  if (action === "reject") {
    if (typeof input.reason !== "string" || !/\S/.test(input.reason)) fail("VALIDATION_FAILED");
    return strictCommand(body, { expectedReleaseVersion, reason: input.reason });
  }
  if (action === "preview") {
    const { expectedPreviewGeneration, expectedPreviewReleaseId } = input;
    if (!generation(expectedPreviewGeneration) || !predecessor(expectedPreviewReleaseId)) fail("VALIDATION_FAILED");
    return strictCommand(body, { expectedReleaseVersion, expectedPreviewGeneration, expectedPreviewReleaseId });
  }
  if (action === "publish") {
    const { expectedProductionGeneration, expectedPreviousReleaseId, approvalDigest, reason } = input;
    if (!generation(expectedProductionGeneration) || !predecessor(expectedPreviousReleaseId) ||
      !digest(approvalDigest) || typeof reason !== "string" || !/\S/.test(reason)) fail("VALIDATION_FAILED");
    return strictCommand(body, { expectedReleaseVersion, expectedProductionGeneration, expectedPreviousReleaseId,
      approvalDigest, reason });
  }
  const { bundleKey, contentManifestSha256 } = input;
  if (!digest(bundleKey) || !digest(contentManifestSha256)) fail("VALIDATION_FAILED");
  const submit = { expectedReleaseVersion, bundleKey, contentManifestSha256 };
  if (action === "submit") return strictCommand(body, submit);
  const { expectedBaseGeneration, expectedBaseReleaseId, expectedDomainBindingId, expectedDomainGeneration,
    expectedPolicyVersion, comment } = input;
  if (!generation(expectedBaseGeneration) || !predecessor(expectedBaseReleaseId) ||
    !nonempty(expectedDomainBindingId) || !generation(expectedDomainGeneration) || !expectedDomainGeneration ||
    !nonempty(expectedPolicyVersion) || (comment !== undefined && typeof comment !== "string")) fail("VALIDATION_FAILED");
  return strictCommand(body, { ...submit, expectedBaseGeneration, expectedBaseReleaseId, expectedDomainBindingId,
    expectedDomainGeneration, expectedPolicyVersion, ...(Object.hasOwn(input, "comment") ? { comment } : {}) });
}

export function* transition(scope: Scope, id: string, command: Command, policyVersion = activePolicyVersion): Operation<{status: number; body: Row}> {
  const { tenantId, siteId, actorId, traceId, now } = scope;
  const key = [tenantId, siteId];
  const [site] = yield [`SELECT s.draft_json,w.state_json FROM sites s JOIN tenant_workspaces w USING(tenant_id)
    WHERE s.tenant_id=? AND s.id=? AND s.lifecycle_status<>'archived'`, ...key];
  if (!site) fail("SITE_NOT_FOUND");
  const [r] = yield ["SELECT * FROM hosted_releases WHERE tenant_id=? AND site_id=? AND id=?", ...key, id];
  if (!r) fail("RELEASE_NOT_FOUND");
  if (r.version !== command.expectedReleaseVersion) fail("VERSION_CONFLICT");
  if (r.kind !== "standard" || r.rollback_fast_path) fail("INVALID_STATE");
  if ("reason" in command && !("expectedProductionGeneration" in command)) {
    if (r.status !== "awaiting_review") fail("INVALID_STATE");
    const rows = yield [`UPDATE hosted_releases SET status='draft',version=version+1,
      approved_by=NULL,approved_at=NULL,approved_domain_environment=NULL,approved_domain_binding_id=NULL,
      approved_domain_generation=NULL,approved_policy_version=NULL,approval_digest=NULL,self_approved=FALSE,
      rejected_by=?,rejected_at=?,updated_at=?
      WHERE tenant_id=? AND site_id=? AND id=? AND status='awaiting_review' AND version=? RETURNING *`,
      actorId, now, now, ...key, id, command.expectedReleaseVersion];
    if (rows.length !== 1) fail("VERSION_CONFLICT");
    const [draft] = rows;
    yield* emitRelease(tenantId, siteId, id, actorId, traceId, now, "rejected", {
      release_id:id, release_number:draft.release_number, release_version:draft.version, status:draft.status,
      kind:draft.kind, environment:draft.canonical_domain_environment, generation:draft.base_generation,
      previous_release_id:draft.base_release_id, bundle_key:draft.bundle_key,
      content_manifest_sha256:draft.content_manifest_sha256, approval_digest:null });
    return {status:200, body:{id, version:draft.version, status:"draft", selfApproved:false, approvalDigest:null}};
  }
  const preview = "expectedPreviewGeneration" in command;
  if (!preview && (r.preview_only_host || r.canonical_domain_environment !== "production")) fail("PRODUCTION_DOMAIN_NOT_READY");
  const environment = preview ? "preview" : "production";
  const { domain } = yield* primaryDomain(tenantId, siteId, environment);
  const publishing = "expectedProductionGeneration" in command;
  if (publishing) {
    if (r.status !== "approved") fail("INVALID_STATE");
    if (r.approved_domain_environment !== "production" || staleDomain(r, domain)) fail("APPROVAL_STALE_DOMAIN");
  }
  if (!domain) fail("DOMAIN_NOT_READY");
  const error = domainError(domain, now);
  if (error) fail(error);
  const [current] = yield [`SELECT generation,current_release_id FROM site_environments
    WHERE tenant_id=? AND site_id=? AND environment=?`, ...key, environment];
  if (preview && r.status !== "draft") fail("INVALID_STATE");
  if (preview || publishing) {
    const operation = preview ? "preview_stage" : "production_publish";
    const base = preview ? command.expectedPreviewGeneration : command.expectedProductionGeneration;
    const previous = preview ? command.expectedPreviewReleaseId : command.expectedPreviousReleaseId;
    if (current?.generation !== base || current.current_release_id !== previous) fail("VERSION_CONFLICT");
    let queuedVersion = command.expectedReleaseVersion;
    if (publishing) {
      if (r.base_generation !== base || r.base_release_id !== previous) fail("VERSION_CONFLICT");
      if (r.approval_digest !== command.approvalDigest) fail("VERSION_CONFLICT");
      if (approvalDigest(r, queuedVersion) !== command.approvalDigest) fail("RELEASE_CHECK_FAILED");
      const denied = activatorError(yield* liveMembers(tenantId, siteId), actorId, r.approved_by);
      if (denied) fail(denied);
      if (!r.approved_policy_version || policyVersion() !== r.approved_policy_version) fail("APPROVAL_STALE_POLICY");
      const blocked = yield* contentError(r, site);
      if (blocked) fail(blocked);
      const [updated] = yield [`UPDATE hosted_releases SET status='publishing',version=version+1,updated_at=?
        WHERE tenant_id=? AND site_id=? AND id=? AND status='approved' AND version=? RETURNING version`,
        now, ...key, id, queuedVersion];
      if (!updated) fail("VERSION_CONFLICT");
      queuedVersion = Number(updated.version);
    }
    const jobId = randomUUID();
    const [job] = yield [`INSERT INTO hosted_jobs(tenant_id,site_id,job_id,operation,target_id,status,stage,
      expected_release_version,expected_generation,expected_previous_release_id,initiating_actor_id,max_attempts,
      next_run_at,trace_id,created_at,updated_at) VALUES (?,?,?,?,?,'queued','queued',?,?,?,?,3,?,?,?,?)
      ON CONFLICT DO NOTHING RETURNING job_id`, ...key, jobId, operation, id, queuedVersion,
      base, previous, actorId, now, traceId, now, now];
    if (!job) fail("INVALID_STATE");
    const statusPath = "/api/v1/tenants/"+encodeURIComponent(tenantId)+"/sites/"+encodeURIComponent(siteId)+"/hosting/jobs/"+jobId;
    return { status: 202, body: { jobId, targetId: id, statusPath } };
  }
  const policy = policyVersion();
  if (!policy) fail("APPROVAL_STALE_POLICY");
  const approve = "expectedBaseGeneration" in command;
  const stale = r.status === "approved" && (domain.domain_generation !== r.approved_domain_generation ||
    policy !== r.approved_policy_version);
  if (approve ? r.status !== "awaiting_review" : r.status !== "draft" && !stale) fail("INVALID_STATE");
  if (domain.id !== r.canonical_domain_binding_id || domain.hostname !== r.canonical_host) fail("DOMAIN_NOT_READY");
  if (r.bundle_key !== command.bundleKey || r.content_manifest_sha256 !== command.contentManifestSha256)
    fail("VERSION_CONFLICT");
  const [verified] = yield [`SELECT 1 FROM hosted_activations WHERE tenant_id=? AND site_id=? AND new_release_id=?
    AND environment='preview' AND operation='preview' AND bundle_key=? AND content_manifest_sha256=?
    AND frozen_input_sha256=? AND occurred_at=?`, ...key, id, command.bundleKey, command.contentManifestSha256,
    String(r.frozen_input_sha256), String(r.preview_verified_at)];
  const manifest = parse(r.content_manifest_json);
  const blocks = parse(r.preflight_json)?.blockingCodes;
  if (!r.preview_verified_at || !verified || !Array.isArray(blocks) || blocks.length ||
      manifest?.canonicalHost !== domain.hostname || manifest.bundleKey !== r.bundle_key ||
      sha256(canonical(manifest)) !== r.content_manifest_sha256 ||
      sha256(canonical(parse(r.frozen_input_json))) !== r.frozen_input_sha256) fail("RELEASE_CHECK_FAILED");
  const blocked = yield* contentError(r, site);
  if (blocked) fail(blocked);
  let written: Row;
  if (approve) {
    if (r.base_generation !== command.expectedBaseGeneration || r.base_release_id !== command.expectedBaseReleaseId ||
        current?.generation !== r.base_generation || current.current_release_id !== r.base_release_id) fail("VERSION_CONFLICT");
    if (domain.id !== command.expectedDomainBindingId || domain.domain_generation !== command.expectedDomainGeneration)
      fail("APPROVAL_STALE_DOMAIN");
    if (command.expectedPolicyVersion !== policy) fail("APPROVAL_STALE_POLICY");
    const approvers = (yield* liveMembers(tenantId, siteId)).filter(m => m.permissions.includes("hosting:approve"));
    const self = actorId === r.created_by || actorId === r.submitted_by;
    if (self && approvers.length !== 1) fail("SEPARATION_OF_DUTIES_REQUIRED");
    const proof = approvalDigest({ ...r, approved_by: actorId, approved_at: now, self_approved: self,
      approved_domain_environment: "production", approved_domain_binding_id: domain.id,
      approved_domain_generation: domain.domain_generation, approved_policy_version: policy }, command.expectedReleaseVersion + 1);
    [written] = yield [`UPDATE hosted_releases SET status='approved',version=version+1,updated_at=?,approved_by=?,
      approved_at=?,approved_domain_environment='production',approved_domain_binding_id=?,approved_domain_generation=?,
      approved_policy_version=?,approval_digest=?,self_approved=${self ? "TRUE" : "FALSE"}
      WHERE tenant_id=? AND site_id=? AND id=? AND status='awaiting_review' AND version=? RETURNING *`,
      now, actorId, now, command.expectedDomainBindingId, command.expectedDomainGeneration, policy, proof,
      ...key, id, command.expectedReleaseVersion];
  } else {
    [written] = yield [`UPDATE hosted_releases SET status='awaiting_review',version=version+1,updated_at=?,
      submitted_by=?,submitted_at=?,approved_by=NULL,approved_at=NULL,approved_domain_environment=NULL,
      approved_domain_binding_id=NULL,approved_domain_generation=NULL,approved_policy_version=NULL,
      approval_digest=NULL,self_approved=FALSE WHERE tenant_id=? AND site_id=? AND id=? AND status=? AND version=? RETURNING *`,
      now, actorId, now, ...key, id, String(r.status), command.expectedReleaseVersion];
  }
  if (!written) fail("VERSION_CONFLICT");
  yield* emitRelease(tenantId, siteId, id, actorId, traceId, now, approve ? "approved" : "submitted", {
    release_id: id, release_number: written.release_number, release_version: written.version, status: written.status,
    kind: written.kind, environment, generation: written.base_generation, previous_release_id: written.base_release_id,
    bundle_key: written.bundle_key, content_manifest_sha256: written.content_manifest_sha256,
    domain_binding_id: domain.id, domain_generation: domain.domain_generation, hostname: domain.hostname,
    domain_status: domain.status, approval_digest: written.approval_digest });
  return { status: 200, body: { id, version: written.version, status: written.status,
    selfApproved: Boolean(written.self_approved), approvalDigest: written.approval_digest } };
}

type Removal = { expectedPreviousReleaseId: string | null; reason: string } & (
  | { removal: "unpublish"; expectedGeneration: number }
  | { removal: "rollback"; expectedProductionGeneration: number; confirmedWithdrawnProductIds: unknown; rollbackPreviewDigest: unknown });

export function removalCommand(action: string, body: unknown): Removal | undefined {
  if (action !== "rollback" && action !== "unpublish") return;
  if (!body || typeof body !== "object" || Array.isArray(body)) fail("VALIDATION_FAILED");
  const { expectedPreviousReleaseId, reason, expectedGeneration, expectedProductionGeneration,
    confirmedWithdrawnProductIds, rollbackPreviewDigest } = body as Row;
  if (!predecessor(expectedPreviousReleaseId) || !nonempty(reason) || !reason.trim()) fail("VALIDATION_FAILED");
  if (action === "unpublish") {
    if (!generation(expectedGeneration)) fail("VALIDATION_FAILED");
    return { removal: action, ...strictCommand(body, { expectedGeneration, expectedPreviousReleaseId, reason }) };
  }
  if (!generation(expectedProductionGeneration)) fail("VALIDATION_FAILED");
  return { removal: action, ...strictCommand({ confirmedWithdrawnProductIds, rollbackPreviewDigest, ...body },
    { expectedProductionGeneration, expectedPreviousReleaseId, reason, confirmedWithdrawnProductIds, rollbackPreviewDigest }) };
}

function fastDigest(r: Row) {
  return sha256(canonical([r.created_by, r.reason, r.rollback_of_release_id, r.base_release_id,
    [r.bundle_key, r.content_manifest_sha256], r.canonical_domain_binding_id,
    [r.fast_path_domain_generation, r.base_generation], r.fast_path_policy_version, r.confirmed_withdrawn_products_sha256]));
}

const staleDisclosure = "ROLLBACK_WITHDRAWAL_DISCLOSURE_STALE";
function* disclosure(scope: Scope, targetId: string, base: number, previous: string | null,
  ids: unknown, accepted: unknown): Operation<Row> {
  const [target] = yield [`SELECT r.*,a.bundle_key AS ledger_bundle,a.content_manifest_sha256 AS ledger_manifest,
    a.frozen_input_sha256 AS ledger_input FROM hosted_releases r LEFT JOIN hosted_activations a
    ON a.tenant_id=r.tenant_id AND a.site_id=r.site_id AND a.new_release_id=r.id
    AND a.environment='production' AND a.operation IN ('publish','rollback') WHERE r.tenant_id=? AND r.site_id=? AND r.id=?`,
    scope.tenantId,scope.siteId,targetId];
  if (!target) fail("RELEASE_NOT_FOUND");
  if (!target.ledger_bundle || target.preview_only_host || target.canonical_domain_environment !== "production") fail("INVALID_STATE");
  const view = yield* rollbackPreview(scope,target);
  if (view.revokedTargets.length) fail("ROLLBACK_CONTAINS_REVOKED_CONTENT");
  if (view.currentProductionGeneration !== base || view.incumbentReleaseId !== previous) fail("VERSION_CONFLICT");
  if (!Array.isArray(ids) || canonical(ids) !== canonical(view.withdrawnProductIds) ||
      !digest(accepted) || view.rollbackPreviewDigest !== accepted) fail(staleDisclosure);
  if (target.bundle_key !== target.ledger_bundle || target.content_manifest_sha256 !== target.ledger_manifest ||
      target.frozen_input_sha256 !== target.ledger_input) fail("RELEASE_CHECK_FAILED");
  return target;
}

export function* removeOrRollback(scope: Scope, id: string, command: Removal, policyVersion = activePolicyVersion,
  retained?: string): Operation<import("./routes.js").HostingResult> {
  const { tenantId,siteId,actorId,traceId,now } = scope;
  const { expectedPreviousReleaseId: previous, reason } = command;
  const key = [tenantId,siteId];
  const policy = policyVersion();
  if (command.removal === "unpublish") {
    if (id !== "preview" && id !== "production") fail("VALIDATION_FAILED");
    const [old] = yield [`SELECT r.*,d.hostname,d.status AS domain_status,e.active_domain_binding_id,e.active_domain_generation
      FROM site_environments e JOIN hosted_releases r ON r.tenant_id=e.tenant_id AND r.site_id=e.site_id AND r.id=e.current_release_id
      LEFT JOIN hosted_domains d ON d.tenant_id=e.tenant_id AND d.site_id=e.site_id AND d.id=e.active_domain_binding_id
      WHERE e.tenant_id=? AND e.site_id=? AND e.environment=?`,...key,id];
    if (!old || !previous) fail("VERSION_CONFLICT");
    const { generation } = yield* commitEnvironmentSwitch({tenantId,siteId,environment:id,operation:"unpublish",
      expectedGeneration:command.expectedGeneration,expectedPreviousReleaseId:previous,now});
    yield [`INSERT INTO hosted_activations(tenant_id,site_id,environment,generation,base_generation,operation,
      previous_release_id,policy_version,actor_id,reason,occurred_at) VALUES (?,?,?,?,?,'unpublish',?,?,?,?,?)`,
      ...key,id,generation,command.expectedGeneration,previous,policy,actorId,reason,now];
    yield* emitRelease(tenantId,siteId,previous,actorId,traceId,now,"unpublished",{
      release_id:previous,release_number:old.release_number,release_version:old.version,kind:old.kind,
      environment:id,generation,previous_release_id:previous,status:"unpublished",bundle_key:old.bundle_key,
      content_manifest_sha256:old.content_manifest_sha256,domain_binding_id:old.active_domain_binding_id,
      domain_generation:old.active_domain_generation,hostname:old.hostname,domain_status:old.domain_status });
    return {status:200,body:{environment:id,generation,status:"unpublished",releaseId:previous},
      caches:[{tenantId,siteId,environment:id,domainBindingId:String(old.active_domain_binding_id),hostname:String(old.hostname)}]};
  }
  const { expectedProductionGeneration:base,confirmedWithdrawnProductIds:ids,rollbackPreviewDigest } = command;
  const target = yield* disclosure(scope,id,base,previous,ids,rollbackPreviewDigest);
  const { domain } = yield* primaryDomain(tenantId,siteId,"production");
  if (!domain || target.canonical_domain_binding_id !== domain.id || target.canonical_host !== domain.hostname)
    fail("APPROVAL_STALE_DOMAIN");
  const error = domainError(domain,now);
  if (error) fail(error);
  if (!policy) fail("APPROVAL_STALE_POLICY");
  const manifestJson = canonical(parse(target.content_manifest_json));
  const contentManifestSha256 = String(target.content_manifest_sha256);
  if (sha256(manifestJson) !== contentManifestSha256 || sha256(canonical(parse(target.frozen_input_json))) !== target.frozen_input_sha256)
    fail("RELEASE_CHECK_FAILED");
  if (!retained) return {status:0,body:{},check:{tenantId,siteId,releaseId:id,manifestJson,contentManifestSha256}};
  if (retained !== contentManifestSha256) fail("VERSION_CONFLICT");
  const releaseId = randomUUID(), jobId = randomUUID(), list = canonical(ids), hash = sha256(list);
  const domainGeneration = Number(domain.domain_generation);
  const fast = fastDigest({...target,created_by:actorId,reason,rollback_of_release_id:id,base_release_id:previous,
    fast_path_domain_generation:domainGeneration,base_generation:base,fast_path_policy_version:policy,confirmed_withdrawn_products_sha256:hash});
  const [last] = yield ["SELECT MAX(release_number) AS n FROM hosted_releases WHERE tenant_id=? AND site_id=?",...key];
  const releaseNumber = Number(last.n)+1;
  const fields = `source_workspace_revision,source_site_revision,renderer_version,canonical_host,canonical_domain_environment,
    canonical_domain_binding_id,preview_only_host,frozen_input_json,frozen_input_sha256,bundle_key,content_manifest_json,
    content_manifest_sha256,artifact_count,artifact_total_bytes,diff_summary_json,preflight_json`;
  yield [`INSERT INTO hosted_releases(tenant_id,site_id,id,release_number,kind,status,version,base_release_id,base_generation,
    rollback_of_release_id,confirmed_withdrawn_products_json,confirmed_withdrawn_products_sha256,rollback_fast_path,
    fast_path_domain_generation,fast_path_policy_version,rollback_fast_path_digest,reason,created_by,created_at,updated_at,${fields})
    SELECT tenant_id,site_id,?,?,'rollback','publishing',1,?,?,id,?,?,1,?,?,?,?,?,?,?,${fields}
    FROM hosted_releases WHERE tenant_id=? AND site_id=? AND id=?`,
    releaseId,releaseNumber,previous,base,list,hash,domainGeneration,policy,fast,reason,actorId,now,now,...key,id];
  for (const [table,columns] of [
    ["hosted_release_items","item_kind,stable_item_id,ordinal,source_version,output_path,content_sha256,mime_type,bytes,change_type,public_snapshot_json"],
    ["hosted_release_assets","product_id,media_ref_id,upload_id,sanitized_sha256"]]) {
    yield [`INSERT INTO ${table}(tenant_id,site_id,release_id,${columns}) SELECT tenant_id,site_id,?,${columns}
      FROM ${table} WHERE tenant_id=? AND site_id=? AND release_id=?`,releaseId,...key,id];
  }
  yield [`INSERT INTO hosted_jobs(tenant_id,site_id,job_id,operation,target_id,status,stage,expected_release_version,
    expected_generation,expected_previous_release_id,initiating_actor_id,max_attempts,next_run_at,trace_id,created_at,updated_at,progress_json)
    VALUES (?,?,?,'production_rollback',?,'queued','queued',1,?,?,?,3,?,?,?,?,?)`,...key,jobId,releaseId,base,previous,actorId,
    now,traceId,now,now,JSON.stringify({accepted:{rollbackPreviewDigest}})];
  const statusPath = "/api/v1/tenants/"+encodeURIComponent(tenantId)+"/sites/"+encodeURIComponent(siteId)+"/hosting/jobs/"+jobId;
  return {status:202,body:{releaseId,releaseNumber,version:1,jobId,statusPath}};
}
