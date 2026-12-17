import { randomUUID } from "node:crypto";
import { isIP } from "node:net";
import type { Repository, Row } from "../../db/repository.js";
import { WorkspaceChangeError } from "../workspace/permissions.js";
import type { HostingAdapter } from "./adapter.js";
import { fail, type Operation, type Scope } from "./jobQueue.js";
import type { Site } from "./mediaIntake.js";

type Target = Parameters<HostingAdapter["verifyDomain"]>[0];
export type DomainChecks = {
  expected(target: Target): { ownership: string; addresses: string[]; cname: string };
  txt(name: string): Promise<string[]>;
  ingress(host: string): Promise<{ addresses: string[]; cname?: string }>;
  tls(host: string): Promise<boolean>;
};

export async function verifyProof(target: Target, checks: DomainChecks) {
  const { hostname } = target;
  const expected = checks.expected(target);
  if (!expected.ownership || !(await checks.txt("_businesshub." + hostname)).includes(expected.ownership))
    fail("DOMAIN_NOT_READY");
  const { addresses, cname } = await checks.ingress(hostname);
  const normalize = (name: string) => name.toLowerCase().replace(/\.$/, "");
  if ((!addresses.length && !cname) || addresses.some(ip => !isIP(ip) || !expected.addresses.includes(ip)) ||
      (cname && (!expected.cname || normalize(cname) !== normalize(expected.cname))))
    fail("DOMAIN_DNS_MISMATCH");
  if (!await checks.tls(hostname)) fail("DOMAIN_NOT_READY");
}

type Job = Site & { jobId: string };
type Cause = "DOMAIN_PROOF_EXPIRED" | "DOMAIN_PROOF_SUSPENDED";
type Failure = "DOMAIN_NOT_READY" | "DOMAIN_DNS_MISMATCH" | "ADAPTER_UNAVAILABLE";
type Claim = { status: string; epoch?: number; target?: Target };
type Writer = Pick<Scope, "tenantId" | "siteId" | "actorId" | "traceId" | "now">;
const after = (now: string, seconds: number) => new Date(Date.parse(now) + seconds * 1000).toISOString();

// The job fence and all proof, health, audit and stream writes share one transaction.
function* persist(scope: Writer, d: Row, code: Failure | Cause | null, jobId?: string): Operation<{ changed: boolean }> {
  const { tenantId, siteId, actorId, traceId, now } = scope;
  const id = String(d.id), environment = String(d.environment);
  const status = !jobId ? "suspended" : code ? "failed" : "ready";
  const [updated] = yield [`UPDATE hosted_domains SET status=?,last_error_code=?,last_checked_at=?,updated_at=?,
    domain_generation=domain_generation+1,last_job_id=COALESCE(?,last_job_id)
    ${code ? "" : ",ownership_verified_at=?,tls_verified_at=?,expires_at=?"}
    WHERE tenant_id=? AND site_id=? AND environment=? AND id=? AND domain_generation=? AND status=?
    RETURNING domain_generation,is_primary,hostname`, status,code,now,now,jobId ?? null,
    ...(code ? [] : [now,now,after(now,86400)]),tenantId,siteId,environment,id,Number(d.domain_generation),String(d.status)];
  if (!updated) {
    if (jobId) fail("VERSION_CONFLICT");
    return { changed:false };
  }
  const generation = Number(updated.domain_generation);
  const [env] = yield [`SELECT status,health_source FROM site_environments WHERE tenant_id=? AND site_id=?
    AND environment=? AND active_domain_binding_id=? AND status IN ('live','degraded')`,tenantId,siteId,environment,id];
  if (env) {
    const preserve = env.status === "degraded" && env.health_source !== "domain_monitor";
    const [changed] = yield [`UPDATE site_environments SET active_domain_generation=?,updated_at=?
      ${preserve ? "" : `,status=?,health_status=?,health_source='domain_monitor',health_checked_at=?,
        health_fresh_until=?,health_checked_generation=generation,health_detail_code=?`}
      WHERE tenant_id=? AND site_id=? AND environment=? AND active_domain_binding_id=? AND status=? AND health_source=?
      RETURNING generation`,generation,now,...(preserve ? [] : [code ? "degraded" : "live",code ? "degraded" : "healthy",
        now,after(now,300),code]),tenantId,siteId,environment,id,String(env.status),String(env.health_source)];
    if (!changed) fail("VERSION_CONFLICT");
  }
  let [actor] = yield [`SELECT u.email,m.role FROM users u JOIN memberships m ON m.user_id=u.id
    WHERE m.tenant_id=? AND u.id=?`,tenantId,actorId];
  if (!actor && jobId) {
    // Membership can disappear during a probe. Only the matching enqueue can attest the original actor.
    const requests = yield [`SELECT a.actor_email AS email,a.actor_role AS role FROM audit_logs a
      JOIN hosted_jobs j ON j.tenant_id=a.tenant_id AND j.site_id=(a.metadata_json->>'siteId')
        AND j.target_id=a.resource_id AND j.initiating_actor_id=a.actor_id AND j.trace_id=a.trace_id
        AND j.created_at=a.created_at
      WHERE j.tenant_id=? AND j.site_id=? AND j.job_id=? AND a.action='hosting.verify'
        AND a.resource_type='domain' AND a.resource_id=? AND a.actor_id=? AND a.trace_id=? LIMIT 2`,
      tenantId,siteId,jobId,id,actorId,traceId];
    if (requests.length===1) actor = requests[0];
  }
  if (!actor) fail("INVALID_STATE");
  const [audit] = yield [`INSERT INTO audit_logs(id,tenant_id,actor_id,actor_email,actor_role,action,resource_type,
    resource_id,trace_id,metadata_json,created_at) VALUES (?,?,?,?,?,?,'domain',?,?,?,?) RETURNING id`,
    randomUUID(),tenantId,actorId,String(actor.email),String(actor.role),jobId ? "hosting.domain_verify" : "hosting.domain_monitor",
    id,traceId,JSON.stringify({siteId,environment,jobId,generation,status,code}),now];
  if (!audit) fail("INVALID_STATE");
  const [stream] = yield [`UPDATE hosted_site_event_streams SET last_site_seq=last_site_seq+1,updated_at=?
    WHERE tenant_id=? AND site_id=? RETURNING last_site_seq`,now,tenantId,siteId];
  if (!stream) fail("INVALID_STATE");
  const event = {
    event_id:randomUUID(),stream_seq:Number(stream.last_site_seq),type:"domain.v1.state_changed",version:1,
    occurred_at:now,tenant_id:tenantId,site_id:siteId,actor_id:actorId,trace_id:traceId,resource:{type:"domain",id},
    data:{environment,domain_binding_id:id,hostname:updated.hostname,domain_status:status,
      domain_generation:generation,is_primary:Boolean(updated.is_primary),reason_code:code},
  };
  yield [`INSERT INTO outbox_events(event_id,tenant_id,event_type,version,actor_id,trace_id,payload_json,occurred_at)
    VALUES (?,?,?,1,?,?,?,?)`,event.event_id,tenantId,event.type,actorId,traceId,JSON.stringify(event),now];
  return { changed:true };
}

export function* suspendDomain(scope: Writer, id: string, generation: number, cause: Cause): Operation<{changed:boolean}> {
  const [d] = yield [`SELECT * FROM hosted_domains WHERE tenant_id=? AND site_id=? AND id=?
    AND domain_generation=? AND status='ready'`,scope.tenantId,scope.siteId,id,generation];
  if (!d || (cause === "DOMAIN_PROOF_EXPIRED" && !(Date.parse(String(d.expires_at)) <= Date.parse(scope.now))))
    return {changed:false};
  return yield* persist(scope,d,cause);
}

function reconcile(d: Row | undefined, job: Row, now: string, exhausted: boolean) {
  if (!d || d.last_job_id !== job.job_id || Number(d.domain_generation) !== Number(job.expected_domain_generation)+1 ||
      d.status === "retired") return {status:"failed",code:"VERSION_CONFLICT"};
  if (d.status === "failed" || d.status === "suspended")
    return {status:exhausted ? "dead_letter" : "failed",code:String(d.last_error_code ?? "DOMAIN_NOT_READY")};
  if (d.status !== "ready" || !d.ownership_verified_at || !d.tls_verified_at || !d.expires_at)
    return {status:"failed",code:"DOMAIN_NOT_READY"};
  return Date.parse(String(d.expires_at)) > Date.parse(now) ? {status:"succeeded",code:null}
    : {status:"failed",code:"DOMAIN_PROOF_EXPIRED"};
}

function* transition(job: Job, result?: {epoch:number; error:Failure|null}): Operation<Claim> {
  const {tenantId,siteId,jobId} = job;
  const now = new Date().toISOString();
  const [j] = yield [`SELECT * FROM hosted_jobs WHERE tenant_id=? AND site_id=? AND job_id=? AND operation='domain_verify'`,
    tenantId,siteId,jobId];
  if (!j) fail("JOB_NOT_FOUND");
  const status = String(j.status);
  if (status !== "queued" && status !== "running") return {status};
  let epoch = Number(j.lease_epoch);
  const active = status === "running" && Date.parse(String(j.lease_expires_at)) > Date.parse(now);
  if (result ? !active || result.epoch !== epoch : active ||
      (status === "queued" && Date.parse(String(j.next_run_at)) > Date.parse(now))) return {status};

  const id = String(j.target_id), expected = Number(j.expected_domain_generation);
  const [d] = yield ["SELECT * FROM hosted_domains WHERE tenant_id=? AND site_id=? AND id=?",tenantId,siteId,id];
  const unchanged = d && Number(d.domain_generation) === expected && d.status !== "retired";
  const exhausted = Number(j.attempt) >= Number(j.max_attempts);
  if (!result) {
    // Reclaim expired work even for job-only reconciliation. Never count a replay as another probe.
    const probe = unchanged && !exhausted;
    const [lease] = yield [`UPDATE hosted_jobs SET status='running',stage='verifying',attempt=attempt+?,
      lease_epoch=lease_epoch+1,lease_expires_at=?,updated_at=? WHERE tenant_id=? AND site_id=? AND job_id=?
      AND status=? AND lease_epoch=? RETURNING lease_epoch`,probe ? 1 : 0,after(now,60),now,tenantId,siteId,jobId,status,epoch];
    if (!lease) return {status};
    epoch = Number(lease.lease_epoch);
    if (probe) return {status:"running",epoch,target:{tenantId,siteId,
      hostname:String(d.hostname),environment:d.environment as Target["environment"]}};
  }

  const error = result ? result.error : "ADAPTER_UNAVAILABLE";
  const retry = error === "ADAPTER_UNAVAILABLE" && !exhausted;
  const next = unchanged ? {status:!error ? "succeeded" : retry ? "queued" : exhausted ? "dead_letter" : "failed",code:error}
    : reconcile(d,j,now,exhausted);
  const due = next.status === "queued" ? after(now,2 ** Math.min(10,Number(j.attempt)-1)) : now;
  const [changed] = yield [`UPDATE hosted_jobs SET status=?,stage=?,safe_error_code=?,progress_json=?,next_run_at=?,
    lease_expires_at=NULL,updated_at=? WHERE tenant_id=? AND site_id=? AND job_id=? AND status='running'
    AND lease_epoch=? AND lease_expires_at>? RETURNING job_id`,next.status,next.status,next.code,
    JSON.stringify({attempt:j.attempt,code:next.code}),due,now,tenantId,siteId,jobId,epoch,now];
  if (!changed) return {status};
  if (unchanged && retry) {
    const [checked] = yield [`UPDATE hosted_domains SET retry_count=retry_count+1,last_checked_at=?
      WHERE tenant_id=? AND site_id=? AND id=? AND domain_generation=? AND status=? RETURNING id`,
      now,tenantId,siteId,id,expected,String(d.status)];
    if (!checked) fail("VERSION_CONFLICT");
  } else if (unchanged) {
    yield* persist({tenantId,siteId,actorId:String(j.initiating_actor_id),traceId:String(j.trace_id),now},d,error,jobId);
  }
  return {status:next.status};
}

export async function executeDomainVerifyJob(repo: Repository, job: Job, adapter: Pick<HostingAdapter,"verifyDomain">) {
  const claim = await repo.mediaTransaction(job,transition(job));
  if (!claim.target || claim.epoch === undefined) return claim.status;
  let error: Failure | null = null;
  try {
    await adapter.verifyDomain(claim.target);
  } catch (e) {
    error = e instanceof WorkspaceChangeError && (e.code === "DOMAIN_NOT_READY" || e.code === "DOMAIN_DNS_MISMATCH")
      ? e.code : "ADAPTER_UNAVAILABLE";
  }
  return (await repo.mediaTransaction(job,transition(job,{epoch:claim.epoch,error}))).status;
}
