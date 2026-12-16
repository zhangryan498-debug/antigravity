import { randomUUID } from "node:crypto";
import {
  domainGenerationSchema, registerDomainSchema, promoteDomainSchema, versionedDomainSchema,
  type HostedDomain, type HostedEnvironment, type RegisterDomainInput, type PromoteDomainInput,
} from "../../contracts.js";
import type { CacheTarget } from "./revocationService.js";
import type { Row } from "../../db/repository.js";
import { enqueueVerification, fail, type Operation, type Scope } from "./jobQueue.js";

export function domainCommand(action:string, body:unknown, match:string|undefined, reserved:string[]) {
  if (action === "verify" || action === "retire") {
    const input = versionedDomainSchema.parse(body);
    const header = match === undefined ? undefined : domainGenerationSchema.parse(Number(/^"([1-9]\d*)"$/.exec(match)?.[1]));
    const expectedDomainGeneration = domainGenerationSchema.parse(input.expectedDomainGeneration ?? header);
    if (header !== undefined && header !== expectedDomainGeneration) fail("VERSION_CONFLICT");
    const args = {environment:input.environment,expectedDomainGeneration};
    return action==="verify" ? {action:"verify",...args} as const : {action:"retire",...args} as const;
  }
  if (match !== undefined) fail("VALIDATION_FAILED");
  const input = action === "register" ? registerDomainSchema.parse(body) : promoteDomainSchema.parse(body);
  if ((input.expectedIncumbentPrimaryId === null) !== (input.expectedIncumbentPrimaryGeneration === 0)) fail("VERSION_CONFLICT");
  if ("hostname" in input) {
    const host = input.hostname;
    const under = (suffix:string) => host === suffix || host.endsWith("." + suffix);
    if (under("myshopify.com")) fail("PLATFORM_MANAGED_DOMAIN_UNSUPPORTED_FOR_STUDIO_HOSTING");
    const labels = host.split(".");
    if (host.length > 253 || labels.length < 2 || !/^[a-z]/.test(labels.at(-1)!) ||
        labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
        ["localhost","local","internal","invalid","test","example","example.com","example.org","example.net",
          "arpa","onion","alt","home","lan",...reserved].some(under)) fail("VALIDATION_FAILED");
    return {action:"register",...input} as const;
  }
  return {action:"promote",...input} as const;
}

const date = (value:unknown) => value instanceof Date ? value.toISOString() : value as string|null;

function domain(row:Row, now:string):HostedDomain {
  const expiresAt = date(row.expires_at);
  const dnsVerified = row.status === "ready" && !!row.ownership_verified_at && row.last_error_code == null;
  return {
    id:String(row.id), environment:row.environment as HostedDomain["environment"], kind:"custom",
    hostname:String(row.hostname), isPrimary:Boolean(row.is_primary), domainGeneration:Number(row.domain_generation),
    status:row.status as HostedDomain["status"], ownershipVerifiedAt:date(row.ownership_verified_at),
    tlsVerifiedAt:date(row.tls_verified_at), lastCheckedAt:date(row.last_checked_at), expiresAt,
    challengeExpiresAt:date(row.challenge_expires_at), lastErrorCode:row.last_error_code as string|null,
    challengeInstructions:row.status === "pending_ownership" ? {type:"TXT",name:"_businesshub."+row.hostname} : null,
    dnsVerified, proofReady:dnsVerified && !!row.tls_verified_at && !!expiresAt && Date.parse(expiresAt)>Date.parse(now),
  };
}

export function* listDomains(scope:Scope):Operation<HostedDomain[]> {
  const rows = yield ["SELECT * FROM hosted_domains WHERE tenant_id=? AND site_id=? ORDER BY environment,id",scope.tenantId,scope.siteId];
  return rows.map(row=>domain(row,scope.now));
}

export function* environments(scope:Scope):Operation<HostedEnvironment[]> {
  const domains = yield* listDomains(scope);
  const rows = yield ["SELECT * FROM site_environments WHERE tenant_id=? AND site_id=? ORDER BY environment",scope.tenantId,scope.siteId];
  if (rows.length !== 2) fail("INVALID_STATE");
  return rows.map((r):HostedEnvironment => {
    const primary = domains.find(d=>d.environment===r.environment && d.isPrimary);
    const active = domains.find(d=>d.id===r.active_domain_binding_id);
    const freshUntil = date(r.health_fresh_until);
    const stale = !freshUntil || !(Date.parse(freshUntil)>=Date.parse(scope.now)) || r.generation!==r.health_checked_generation;
    return {
      environment:r.environment as HostedEnvironment["environment"], status:r.status as HostedEnvironment["status"],
      currentReleaseId:r.current_release_id as string|null, generation:Number(r.generation),
      activeDomainBindingId:r.active_domain_binding_id as string|null, activeDomainGeneration:r.active_domain_generation as number|null,
      activeBundleKey:r.active_bundle_key as string|null, activeContentManifestSha256:r.active_content_manifest_sha256 as string|null,
      activatedAt:date(r.activated_at), activeHostname:active?.hostname??null, primaryHostname:primary?.hostname??null,
      activeProofReady:active?.proofReady??false, primaryProofReady:primary?.proofReady??false,
      measuredHealth:!r.current_release_id ? {status:"unobserved",source:"none",checkedAt:null,freshUntil:null,generationChecked:null,detailCode:null} : {
        status:stale ? "stale" : r.health_status as HostedEnvironment["measuredHealth"]["status"],
        source:r.health_source as HostedEnvironment["measuredHealth"]["source"],checkedAt:date(r.health_checked_at),
        freshUntil,generationChecked:r.health_checked_generation as number|null,detailCode:r.health_detail_code as string|null,
      },
    };
  });
}

function* emit(scope:Scope, d:HostedDomain):Operation<void> {
  const {tenantId,siteId,now,actorId,traceId} = scope;
  const [stream] = yield [`UPDATE hosted_site_event_streams SET last_site_seq=last_site_seq+1,updated_at=?
    WHERE tenant_id=? AND site_id=? RETURNING last_site_seq`,now,tenantId,siteId];
  if (!stream) fail("INVALID_STATE");
  const event = {
    event_id:randomUUID(),stream_seq:Number(stream.last_site_seq),type:"domain.v1.state_changed",version:1,
    occurred_at:now,tenant_id:tenantId,site_id:siteId,actor_id:actorId,trace_id:traceId,resource:{type:"domain",id:d.id},
    data:{environment:d.environment,domain_binding_id:d.id,hostname:d.hostname,domain_status:d.status,
      domain_generation:d.domainGeneration,is_primary:d.isPrimary,reason_code:d.lastErrorCode},
  };
  yield [`INSERT INTO outbox_events(event_id,tenant_id,event_type,version,actor_id,trace_id,payload_json,occurred_at)
    VALUES (?,?,?,1,?,?,?,?)`,event.event_id,tenantId,event.type,actorId,traceId,JSON.stringify(event),now];
}

function* change(scope:Scope, d:HostedDomain, primary:boolean):Operation<HostedDomain> {
  const [row] = yield [`UPDATE hosted_domains SET domain_generation=domain_generation+1,updated_at=?,last_error_code=NULL,
    is_primary=${primary?"TRUE":"FALSE"},status=${primary?"'ready'":"'retired'"}
    WHERE tenant_id=? AND site_id=? AND id=? AND domain_generation=? AND status=? AND is_primary=${d.isPrimary?"TRUE":"FALSE"}
    RETURNING *`,scope.now,scope.tenantId,scope.siteId,d.id,d.domainGeneration,d.status];
  if (!row) fail("VERSION_CONFLICT");
  const updated = domain(row,scope.now);
  yield* emit(scope,updated);
  return updated;
}

export function* mutateDomain(scope:Scope, id:string, input:ReturnType<typeof domainCommand>):Operation<{body:Row;caches?:CacheTarget[]}> {
  const {tenantId,siteId,actorId,now} = scope;
  const {environment} = input;
  const [env] = yield ["SELECT * FROM site_environments WHERE tenant_id=? AND site_id=? AND environment=?",tenantId,siteId,environment];
  if (!env) fail("INVALID_STATE");
  const domains = yield* listDomains(scope);
  const primary = domains.find(d=>d.environment===environment && d.isPrimary);
  function checkBase(expected:PromoteDomainInput|RegisterDomainInput) {
    if (Number(env.generation)!==expected.expectedEnvironmentGeneration ||
        (primary?.id??null)!==expected.expectedIncumbentPrimaryId ||
        (primary?.domainGeneration??0)!==expected.expectedIncumbentPrimaryGeneration) fail("VERSION_CONFLICT");
  }
  if (input.action==="register") {
    checkBase(input);
    const [row] = yield [`INSERT INTO hosted_domains
      (tenant_id,site_id,id,environment,kind,hostname,is_primary,status,domain_generation,created_by,created_at,updated_at)
      VALUES (?,?,?,?,'custom',?,FALSE,'pending_ownership',1,?,?,?) ON CONFLICT DO NOTHING RETURNING *`,
      tenantId,siteId,randomUUID(),environment,input.hostname,actorId,now,now];
    if (!row) {
      const collision = yield ["SELECT 1 FROM hosted_domains WHERE hostname=? AND status!='retired'",input.hostname];
      fail(collision.length?"HOSTNAME_IN_USE":"DOMAIN_SLOT_OCCUPIED");
    }
    const created = domain(row,now);
    yield* emit(scope,created);
    return {body:created};
  }
  const d = domains.find(item=>item.id===id);
  if (!d) fail("DOMAIN_NOT_FOUND");
  if (d.environment!==environment) fail("DOMAIN_ENVIRONMENT_MISMATCH");
  if (d.status==="retired") fail("DOMAIN_ALREADY_RETIRED");
  if (d.domainGeneration!==input.expectedDomainGeneration) fail("VERSION_CONFLICT");
  if (input.action==="verify") return {body:yield* enqueueVerification(scope,id,d.domainGeneration)};
  if (input.action==="retire") {
    if (d.isPrimary || env.active_domain_binding_id===id) fail("DOMAIN_RETIRE_FORBIDDEN_PRIMARY_OR_ACTIVE");
    return {body:yield* change(scope,d,false)};
  }
  if (env.current_release_id!==null) fail("LIVE_RELEASE_HOST_MISMATCH");
  checkBase(input);
  if (d.isPrimary) fail("VERSION_CONFLICT");
  if (d.lastErrorCode==="DOMAIN_PROOF_EXPIRED" || (d.expiresAt && Date.parse(d.expiresAt)<=Date.parse(now))) fail("DOMAIN_PROOF_EXPIRED");
  if (d.status==="suspended") fail("DOMAIN_PROOF_SUSPENDED");
  if (!d.proofReady) fail("DOMAIN_NOT_READY");
  if (primary) yield* change(scope,primary,false);
  const body = yield* change(scope,d,true);
  if (!primary) return {body};
  return {body,caches:[{tenantId,siteId,environment,domainBindingId:primary.id,hostname:primary.hostname}]};
}
