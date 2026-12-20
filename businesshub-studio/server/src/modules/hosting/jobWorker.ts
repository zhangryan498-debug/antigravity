import type { Production, Proof, publish } from "./publishService.js";
import { randomUUID } from "node:crypto";
import { fail, type Operation } from "./jobQueue.js";
import type { Repository } from "../../db/repository.js";
import type { HostingAdapter } from "./adapter.js";
import { executeAssetValidateJob, type AssetValidationAdapter } from "./assetValidator.js";
import { executeDomainVerifyJob } from "./domainVerifier.js";
import type { PrivateStorage } from "./mediaIntake.js";

type Dependencies = {
  storage: PrivateStorage;
  assets: AssetValidationAdapter;
  hosting: Pick<HostingAdapter, "verifyDomain">;
} & ({ production: Production; release?: ReleaseAdapter } | { production?: undefined; release: ReleaseAdapter });

export function createJobWorker(repo: Repository, deps: Dependencies) {
  // Discovery is advisory. Each executor rechecks eligibility and claims its own
  // epoch under the tenant lock before performing any adapter I/O.
  async function poll() {
    const job = await repo.nextHostedJob(new Date().toISOString());
    if (!job) return;
    switch (job.operation) {
      case "preview_stage":
      case "production_publish":
      case "production_rollback":
        return executeRelease(repo, job, deps);
      case "asset_validate":
        return executeAssetValidateJob(repo, job, deps.storage, deps.assets);
      case "domain_verify":
        return executeDomainVerifyJob(repo, job, deps.hosting);
    }
  }

  function start(onError: () => void) {
    let stopped = false;
    let timer: NodeJS.Timeout;
    async function tick() {
      try {
        await poll();
      } catch {
        onError();
      } finally {
        if (!stopped) timer = setTimeout(() => { pending = tick(); }, 1000).unref();
      }
    }
    let pending = tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
      return pending;
    };
  }

  return { poll, start };
}

type Job = { tenantId: string; siteId: string; jobId: string };
type Target = Job & { releaseId: string; operation: "preview_stage" | "production_publish" | "production_rollback"; attempt: number };
type Outcome = "DOMAIN_NOT_READY" | "ADAPTER_UNAVAILABLE" | "RELEASE_CHECK_FAILED" | "uncertain";
type ReleaseOutcome = Outcome | Proof | "health_probe_failed";
type ReleaseAdapter = (target: Target) => Promise<Outcome>;
type Claim = { status: string; probe?: { target: Target; epoch: number } };

async function executeRelease(repo: Repository, job: Job, deps: Dependencies) {
  const { probeRelease, publish } = await import("./publishService.js");
  const { status, probe } = await repo.mediaTransaction(job, advance(job));
  if (!probe) return status;
  let outcome: ReleaseOutcome;
  try {
    outcome = deps.production
      ? await probeRelease(repo, probe.target, deps.production)
      : await deps.release(probe.target);
  } catch (error) {
    outcome = (error as {code?: string} | null)?.code === "RELEASE_CHECK_FAILED" ? "RELEASE_CHECK_FAILED" : "ADAPTER_UNAVAILABLE";
  }
  return (await repo.mediaTransaction(job, advance(job, { epoch: probe.epoch, outcome, publish, production: deps.production }))).status;
}

// Reclaim without spending another attempt until the ledger has ruled out a win.
function* advance(job: Job, result?: { epoch: number; outcome: ReleaseOutcome; publish: typeof publish; production?: Production }): Operation<Claim> {
  const { tenantId, siteId, jobId } = job;
  const now = new Date().toISOString();
  const key = [tenantId, siteId, jobId];
  const [j] = yield [`SELECT * FROM hosted_jobs WHERE tenant_id=? AND site_id=? AND job_id=?
    AND operation IN ('preview_stage','production_publish','production_rollback')`, ...key];
  if (!j) fail("JOB_NOT_FOUND");
  const status = String(j.status);
  let epoch = Number(j.lease_epoch);
  const expiration = new Date(Date.parse(now) + 60000).toISOString();
  if (result) {
    if (status !== "running" || result.epoch !== epoch || !j.lease_expires_at || Date.parse(String(j.lease_expires_at)) <= Date.parse(now))
      return { status };
  } else {
    const [lease] = yield [`UPDATE hosted_jobs SET status='running',lease_epoch=lease_epoch+1,
      lease_expires_at=?,updated_at=? WHERE tenant_id=? AND site_id=? AND job_id=? AND lease_epoch=?
      AND ((status='queued' AND next_run_at<=?) OR (status='running' AND
      (lease_expires_at IS NULL OR lease_expires_at<=?))) RETURNING lease_epoch`, expiration, now, ...key, epoch, now, now];
    if (!lease) return { status };
    epoch = Number(lease.lease_epoch);
  }
  const operation = j.operation as Target["operation"];
  const environment = operation === "preview_stage" ? "preview" : "production";
  const releaseId = String(j.target_id), generation = Number(j.expected_generation);
  const [winner] = yield [`SELECT new_release_id,job_id FROM hosted_activations
    WHERE tenant_id=? AND site_id=? AND environment=? AND generation=?`, tenantId, siteId, environment, generation + 1];
  const attempt = Number(j.attempt), exhausted = attempt >= Number(j.max_attempts);
  let code: string | null = "VERSION_CONFLICT";
  if (winner) {
    if (winner.new_release_id === releaseId && winner.job_id === jobId) code = null;
  } else {
    const [env] = yield [`SELECT generation,current_release_id FROM site_environments
      WHERE tenant_id=? AND site_id=? AND environment=?`, tenantId, siteId, environment];
    if (env && Number(env.generation) === generation && env.current_release_id === j.expected_previous_release_id) {
      if (!result && status === "queued" && !exhausted) {
        const [started] = yield [`UPDATE hosted_jobs SET attempt=attempt+1,stage='preflight',safe_error_code=NULL
          WHERE tenant_id=? AND site_id=? AND job_id=? AND status='running' AND lease_epoch=?
          AND lease_expires_at>? RETURNING attempt`, ...key, epoch, now];
        if (!started) return { status };
        return { status: "running", probe: { epoch, target: { ...job, releaseId, operation, attempt: attempt + 1 } } };
      }
      if (typeof result?.outcome === "object" && result.production)
        code = yield* result.publish(j, result.outcome, result.production, now);
      else if (result?.outcome === "health_probe_failed") code = "RELEASE_CHECK_FAILED";
      else if (result?.outcome === "RELEASE_CHECK_FAILED" || result?.outcome === "DOMAIN_NOT_READY") code = result.outcome;
      else if (!exhausted || result?.outcome === "ADAPTER_UNAVAILABLE") code = "ADAPTER_UNAVAILABLE";
    }
  }
  // A queued conflict is a new preflight. An expired running job already owns its attempt.
  const receiptAttempt = code && status === "queued" && !exhausted ? attempt + 1 : attempt;
  const retry = code === "ADAPTER_UNAVAILABLE" && !exhausted;
  const next = !code ? "succeeded" : retry ? "queued" : exhausted ? "dead_letter" : "failed";
  const due = retry ? new Date(Date.parse(now) + 1000 * 2 ** Math.min(10, attempt - 1)).toISOString() : now;
  const [changed] = yield [`UPDATE hosted_jobs SET status=?,stage=?,safe_error_code=?,next_run_at=?,attempt=?,
    lease_expires_at=NULL,updated_at=? WHERE tenant_id=? AND site_id=? AND job_id=? AND status='running'
    AND lease_epoch=? AND lease_expires_at>? RETURNING job_id`, next, next, code, due, receiptAttempt, now, ...key, epoch, now];
  if (!changed && !winner && !code) fail("VERSION_CONFLICT");
  if (!changed) return { status };
  if (!code) return { status: next };
  const stage = code === "VERSION_CONFLICT" || typeof result?.outcome !== "string" || result.outcome === "uncertain"
    ? "commit" : result.outcome === "health_probe_failed" ? "health_probe" : "preflight";
  yield [`INSERT INTO hosted_release_checks(tenant_id,site_id,release_id,job_id,attempt,check_name,
    check_stage,passed,detail_code,recorded_at) VALUES (?,?,?,?,?,'release_attempt',?,0,?,?)`,
    tenantId, siteId, releaseId, jobId, Math.max(1, receiptAttempt), stage, code, now];
  if (!retry && environment === "production" && winner?.new_release_id !== releaseId) {
    yield* failPublication(job, releaseId, Number(j.expected_release_version), String(j.initiating_actor_id),
      String(j.trace_id), code, now);
  }
  return { status: next };
}

function* failPublication({ tenantId, siteId, jobId }: Job, id: string, version: number,
  actorId: string, traceId: string, code: string, now: string): Operation<void> {
  const [release] = yield [`UPDATE hosted_releases SET status='failed',version=version+1,
    safe_error_code=?,failed_at=?,updated_at=? WHERE tenant_id=? AND site_id=? AND id=?
    AND kind IN ('standard','rollback') AND status='publishing' AND version=? RETURNING *`, code, now, now, tenantId, siteId, id, version];
  if (!release) return;
  const generation = Number(release.base_generation);
  yield [`INSERT INTO hosted_failure_tasks(tenant_id,site_id,release_id,dedupe_key,status,
    failed_at_production_generation,safe_error_code,created_at) VALUES (?,?,?,?,'open',?,?,?)
    ON CONFLICT (tenant_id,dedupe_key) DO NOTHING`, tenantId, siteId, id, `release-failed:${siteId}:${id}`,
    generation, code, now];
  let [actor] = yield [`SELECT u.email,m.role FROM users u JOIN memberships m ON m.user_id=u.id
    WHERE m.tenant_id=? AND u.id=?`, tenantId, actorId];
  if (!actor) {
    // POST /publish must atomically record one hosting.publish audit with the job's created_at,
    // actor email/role and identifiers below. This snapshot attributes failure only, never activation.
    const requests = yield [`SELECT actor_email AS email,actor_role AS role FROM audit_logs
      WHERE tenant_id=? AND actor_id=? AND action IN ('hosting.publish','hosting.rollback') AND resource_type='release'
      AND resource_id=? AND trace_id=? AND (metadata_json->>'siteId')=? AND (metadata_json->>'jobId')=?
      AND created_at=(SELECT created_at FROM hosted_jobs WHERE tenant_id=? AND site_id=? AND job_id=?) LIMIT 2`,
      tenantId, actorId, id, traceId, siteId, jobId, tenantId, siteId, jobId];
    if (requests.length !== 1) fail("INVALID_STATE");
    actor = requests[0];
  }
  if (!actor.email || !actor.role) fail("INVALID_STATE");
  const [audit] = yield [`INSERT INTO audit_logs(id,tenant_id,actor_id,actor_email,actor_role,action,resource_type,
    resource_id,trace_id,metadata_json,created_at) VALUES (?,?,?,?,?,'hosting.publish_failed','release',?,?,?,?) RETURNING id`,
    randomUUID(), tenantId, actorId, String(actor.email), String(actor.role), id, traceId,
    JSON.stringify({ siteId, jobId, generation, code }), now];
  if (!audit) fail("INVALID_STATE");
  const [stream] = yield [`UPDATE hosted_site_event_streams SET last_site_seq=last_site_seq+1,updated_at=?
    WHERE tenant_id=? AND site_id=? RETURNING last_site_seq`, now, tenantId, siteId];
  if (!stream) fail("INVALID_STATE");
  const event = {
    event_id: randomUUID(), stream_seq: Number(stream.last_site_seq), type: "release.v1.failed", version: 1,
    occurred_at: now, tenant_id: tenantId, site_id: siteId, actor_id: actorId, trace_id: traceId,
    resource: { type: "release", id },
    data: { release_id: id, release_number: Number(release.release_number), release_version: Number(release.version),
      status: release.status, kind: release.kind, environment: "production", generation,
      previous_release_id: release.base_release_id, bundle_key: release.bundle_key,
      content_manifest_sha256: release.content_manifest_sha256, approval_digest: release.approval_digest,
      safe_error_code: code },
  };
  yield [`INSERT INTO outbox_events(event_id,tenant_id,event_type,version,actor_id,trace_id,payload_json,occurred_at)
    VALUES (?,?,?,1,?,?,?,?)`, event.event_id, tenantId, event.type, actorId, traceId, JSON.stringify(event), now];
}
