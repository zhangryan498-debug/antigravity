import { randomUUID } from "node:crypto";
import { hostingErrors, type HostedJob, type Role } from "../../contracts.js";
import type { Statement, Row } from "../../db/repository.js";
import { WorkspaceChangeError } from "../workspace/permissions.js";

export type Operation<T> = Generator<Statement,T,Row[]>;
export type Actor = {tenantId:string; actorId:string; email:string; role:Role; traceId:string; now:string};
export type Scope = Actor & {siteId:string};

export function fail(code:keyof typeof hostingErrors):never {
  throw new WorkspaceChangeError(hostingErrors[code], code, code);
}

export function* enqueueVerification(scope:Scope, targetId:string, generation:number):Operation<{jobId:string;targetId:string;statusPath:string}> {
  const {tenantId,siteId,actorId,traceId,now} = scope;
  const jobId = randomUUID();
  const rows = yield [`INSERT INTO hosted_jobs
    (tenant_id,site_id,job_id,operation,target_id,status,stage,expected_domain_generation,
     initiating_actor_id,max_attempts,next_run_at,trace_id,created_at,updated_at)
    VALUES (?,?,?,'domain_verify',?,'queued','queued',?,?,3,?,?,?,?)
    ON CONFLICT DO NOTHING RETURNING job_id`,tenantId,siteId,jobId,targetId,generation,actorId,now,traceId,now,now];
  if (!rows.length) fail("INVALID_STATE");
  const statusPath = `/api/v1/tenants/${encodeURIComponent(tenantId)}/sites/${encodeURIComponent(siteId)}/hosting/jobs/${jobId}`;
  return {jobId,targetId,statusPath};
}

export function* getJob(scope:Scope, id:string):Operation<HostedJob> {
  const [row] = yield [`SELECT job_id AS "jobId",target_id AS "targetId",stage,attempt,status,
    safe_error_code AS "safeErrorCode",trace_id AS "traceId" FROM hosted_jobs
    WHERE tenant_id=? AND site_id=? AND job_id=?`,scope.tenantId,scope.siteId,id];
  if (!row) fail("JOB_NOT_FOUND");
  return row as HostedJob;
}
