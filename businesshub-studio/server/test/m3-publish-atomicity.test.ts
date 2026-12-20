import { createOutboxConsumer } from "../src/modules/hosting/outboxConsumer.js";
import type { HostedEnvironment } from "../src/contracts.js";
import { suspendDomain } from "../src/modules/hosting/domainVerifier.js";
import { capture } from "../src/modules/hosting/releaseService.js";
import { handleHostingRoute } from "../src/modules/hosting/routes.js";
import { activePolicyVersion, approvalDigest, parseTransition } from "../src/modules/hosting/publishService.js";
import { LocalHostingAdapter } from "../src/modules/hosting/localAdapter.js";
import { createHash, randomUUID } from "node:crypto";
import { afterEach, onTestFinished, expect, it, vi } from "vitest";
import { SqliteRepository } from "../src/db/repository.js";
import { createJobWorker } from "../src/modules/hosting/jobWorker.js";
import { fail, enqueueVerification } from "../src/modules/hosting/jobQueue.js";
import { intakeAsset } from "../src/modules/hosting/mediaIntake.js";
import { socketCounts } from "./v2-offline-guard.mjs";

const now = "2026-12-17T12:00:00.000Z";
const diagnostic = "private adapter diagnostic";
afterEach(() => {
  vi.useRealTimers();
  expect(socketCounts().attempts).toBe(0);
  expect(socketCounts().external).toBe(0);
});

function worker(repo: SqliteRepository, overrides: Partial<Parameters<typeof createJobWorker>[1]>) {
  const unexpected = vi.fn(async (): Promise<never> => { throw new Error("unexpected adapter"); });
  onTestFinished(() => { expect(unexpected).not.toHaveBeenCalled(); });
  return createJobWorker(repo, {
    release: unexpected,
    storage: { put: unexpected, remove: unexpected, async *read() { yield await unexpected(); } },
    assets: { tier: "tier1", scan: unexpected },
    hosting: { verifyDomain: unexpected },
    ...overrides,
  });
}

async function retryFixture(allowDomainEvent = false) {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(now));
  const repo = new SqliteRepository(":memory:");
  const { db } = repo;
  onTestFinished(() => db.close());
  const email = "retry@example.invalid";
  const { tenant, user } = await repo.registerUserWithTenant({
    email, displayName: "Owner", password: randomUUID(), tenantName: "Shop",
  });
  const site = { tenantId: tenant.id, siteId: "site-default" };
  const actor = { ...site, actorId: user.id, email, role: "owner" as const, traceId: "trace", now };
  const environments = () => db.prepare("SELECT * FROM site_environments ORDER BY environment").all();
  const before = environments();
  expect(before).toHaveLength(2);
  for (const table of ["hosted_releases", "hosted_release_checks", "hosted_activations",
    "hosted_failure_tasks", "site_environments", ...(allowDomainEvent ? [] : ["outbox_events", "hosted_site_event_streams"])]) {
    for (const op of ["INSERT", "UPDATE", "DELETE"]) {
      db.exec(`CREATE TEMP TRIGGER guard_${table}_${op} BEFORE ${op} ON ${table}
        BEGIN SELECT RAISE(ABORT, 'unexpected ${op} on ${table}'); END`);
    }
  }
  const transient = vi.fn(async () => { throw new Error(diagnostic); });
  function expectRetry(jobId: string) {
    expect(transient).toHaveBeenCalledTimes(1);
    const job = db.prepare("SELECT * FROM hosted_jobs WHERE job_id=?").get(jobId)!;
    expect(job).toMatchObject({
      status: "queued", stage: "queued", attempt: 1, lease_epoch: 1, lease_expires_at: null,
      next_run_at: "2026-12-17T12:00:01.000Z", safe_error_code: "ADAPTER_UNAVAILABLE",
    });
    expect(JSON.parse(String(job.progress_json))).toEqual({ attempt: 1, code: "ADAPTER_UNAVAILABLE" });
    expect(JSON.stringify(job)).not.toContain(diagnostic);
    expect(environments()).toEqual(before);
    expect(db.prepare("SELECT * FROM outbox_events").all()).toEqual([]);
  }
  return { repo, db, site, actor, transient, expectRetry };
}

async function assetFixture() {
  const f = await retryFixture();
  const { db, actor, repo } = f;
  const state = JSON.parse(String(db.prepare("SELECT state_json FROM tenant_workspaces").get()?.state_json));
  const product = state.products[0];
  product.media = [{ id: "a", order: 0, alt: "a" }];
  state.site.productIds = [product.id];
  db.prepare("UPDATE tenant_workspaces SET state_json=?").run(JSON.stringify(state));
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  const blobs = new Map<string, Buffer>();
  const storage = {
    async put(key: string, source: AsyncIterable<Uint8Array>) {
      const chunks: Uint8Array[] = [];
      for await (const chunk of source) chunks.push(chunk);
      blobs.set(key, Buffer.concat(chunks));
    },
    async *read(key: string) { yield blobs.get(key)!; },
    async remove(key: string) { blobs.delete(key); },
  };
  const input = { ...actor, method: "POST", subPath: "/sites/site-default/hosting/assets",
    query: new URLSearchParams(), reserved: [], action: "assets", id: "", idemKey: "first",
    body: { productId: product.id, mediaRefId: "a", consentConfirmed: true,
      inputSha256: createHash("sha256").update(png).digest("hex"), sourceRevision: 1 } };
  await intakeAsset(repo, input, (async function* () { yield png; })(), storage);
  const jobId = String(db.prepare("SELECT job_id FROM hosted_jobs WHERE operation='asset_validate'").get()?.job_id);
  return { ...f, jobId, storage, blobs, png };
}

it("asset_validate retries without publishing or removing quarantine", async () => {
  const { repo, db, jobId, storage, blobs, png, transient, expectRetry } = await assetFixture();
  const [key] = blobs.keys();
  const daemon = worker(repo, { storage, assets: { tier: "tier1", scan: transient } });
  expect(await daemon.poll()).toBe("queued");
  expect(await daemon.poll()).toBeUndefined();
  expectRetry(jobId);
  expect([...blobs]).toEqual([[key, png]]);
  expect(db.prepare("SELECT validation_state, sanitized_sha256 FROM hosted_media_uploads").all())
    .toEqual([{ validation_state: "quarantined", sanitized_sha256: null }]);
  expect(db.prepare("SELECT * FROM hosted_asset_objects").all()).toEqual([]);
});

async function domainFixture(code: string | null, allowDomainEvent = false) {
  const f = await retryFixture(allowDomainEvent);
  const { repo, db, site, actor } = f;
  const old = "2026-12-16T12:00:00.000Z";
  db.prepare(`INSERT INTO hosted_domains(tenant_id,site_id,id,environment,kind,hostname,is_primary,
    status,domain_generation,last_error_code,retry_count,created_by,created_at,updated_at)
    VALUES (?,?,'shop','production','custom','shop.merchant.example',1,?,7,?,2,?,?,?)`)
    .run(site.tenantId, site.siteId, code ? "suspended" : "pending_ownership", code, actor.actorId, old, old);
  const { jobId } = await repo.mediaTransaction(site, enqueueVerification(actor, "shop", 7));
  const domain = () => db.prepare("SELECT * FROM hosted_domains WHERE id='shop'").get()!;
  return { ...f, jobId, domain };
}

it.each([null, "DOMAIN_PROOF_EXPIRED", "DOMAIN_PROOF_SUSPENDED"])(
  "domain_verify retries preserving lifecycle error %s", async code => {
    const { repo, jobId, domain, transient, expectRetry } = await domainFixture(code);
    const before = domain();
    const daemon = worker(repo, { hosting: { verifyDomain: transient } });
    expect(await daemon.poll()).toBe("queued");
    expect(await daemon.poll()).toBeUndefined();
    expectRetry(jobId);
    expect(domain()).toEqual({ ...before, retry_count: 3, last_checked_at: now });
  });

const future = "2026-12-17T12:00:00.001Z";
const past = "2026-12-17T11:59:59.999Z";

function jobRow(db: SqliteRepository["db"]) {
  return db.prepare("SELECT * FROM hosted_jobs").get()!;
}

function expireLease(db: SqliteRepository["db"], exhausted = false) {
  db.prepare(`UPDATE hosted_jobs SET status='running', lease_epoch=5, lease_expires_at=?,
    attempt=CASE WHEN ?=1 THEN max_attempts ELSE 1 END`).run(now, Number(exhausted));
}

for (const kind of ["asset", "domain"] as const) {
  for (const outcome of ["fatal", "exhaustion", "success"] as const) {
    it(`${kind} commits ${outcome} once and ignores terminal work after restart`, async () => {
      const f = kind === "asset" ? await assetFixture() : await domainFixture(null, true);
      const { db, repo, jobId, transient } = f;
      if (outcome === "exhaustion") db.exec("UPDATE hosted_jobs SET attempt=max_attempts-1");
      const daemon = worker(repo, "storage" in f ? {
        storage: f.storage, assets: { tier: "tier1", scan: outcome === "exhaustion" ? transient :
          async data => outcome === "fatal" ? null : data },
      } : { hosting: { verifyDomain: outcome === "exhaustion" ? transient : async () => {
        if (outcome === "fatal") fail("DOMAIN_DNS_MISMATCH");
      } } });
      const status = outcome === "success" ? "succeeded" : outcome === "fatal" ? "failed" : "dead_letter";
      expect(await daemon.poll()).toBe(status);
      expect(jobRow(db)).toMatchObject({ status, lease_expires_at: null });
      if ("domain" in f) {
        expect(f.domain()).toMatchObject({ last_job_id: jobId, domain_generation: 8,
          status: outcome === "success" ? "ready" : "failed" });
        expect(db.prepare("SELECT event_type FROM outbox_events").all()).toEqual([{ event_type: "domain.v1.state_changed" }]);
        if (outcome === "success") vi.setSystemTime(new Date("2026-12-19T00:00:00Z"));
      } else {
        expect(db.prepare("SELECT * FROM hosted_media_uploads").get()).toMatchObject({
          validation_state: outcome === "success" ? "verified" : "rejected", last_job_id: jobId,
        });
        if (outcome !== "success") expect(f.blobs.size).toBe(0);
      }
      const changes = () => db.prepare("SELECT total_changes() AS n").get();
      const before = changes();
      expect(await worker(repo, {}).poll()).toBeUndefined();
      expect(changes()).toEqual(before);
    });
  }

  it.each(["epoch", "expiry"])(`${kind} discards a stale result after %s change`, async fence => {
    const f = kind === "asset" ? await assetFixture() : await domainFixture(null);
    const { repo, db } = f;
    let snapshot: unknown;
    const loseLease = vi.fn(async (): Promise<never> => {
      expect(db.isTransaction).toBe(false);
      db.exec(fence === "epoch" ? "UPDATE hosted_jobs SET lease_epoch=lease_epoch+1" :
        "UPDATE hosted_jobs SET lease_expires_at='" + now + "'");
      snapshot = db.prepare("SELECT total_changes() AS n").get();
      throw new Error(diagnostic);
    });
    const daemon = worker(repo, "storage" in f ? { storage: f.storage, assets: { tier: "tier1", scan: loseLease } }
      : { hosting: { verifyDomain: loseLease } });
    expect(await daemon.poll()).toBe("running");
    expect(loseLease).toHaveBeenCalledOnce();
    expect(db.prepare("SELECT total_changes() AS n").get()).toEqual(snapshot);
    if ("blobs" in f) expect(f.blobs.size).toBe(1);
  });

  it(`${kind} ignores live leases and reclaims at exact expiry`, async () => {
    const f = kind === "asset" ? await assetFixture() : await domainFixture(null);
    const { repo, db, transient } = f;
    expireLease(db);
    vi.setSystemTime(new Date(past));
    const daemon = worker(repo, "storage" in f ? { storage: f.storage, assets: { tier: "tier1", scan: transient } }
      : { hosting: { verifyDomain: transient } });
    expect(await daemon.poll()).toBeUndefined();
    vi.setSystemTime(new Date(now));
    expect(await daemon.poll()).toBe("queued");
    expect(jobRow(db)).toMatchObject({ lease_epoch: 6, attempt: 2 });
    expect(transient).toHaveBeenCalledOnce();
  });

  it(`${kind} reconciles exhausted unchanged work without another probe`, async () => {
    const f = kind === "asset" ? await assetFixture() : await domainFixture(null, true);
    expireLease(f.db, true);
    const daemon = worker(f.repo, "storage" in f ? { storage: f.storage } : {});
    expect(await daemon.poll()).toBe("dead_letter");
    expect(await daemon.poll()).toBeUndefined();
    if ("domain" in f) {
      expect(f.domain()).toMatchObject({ domain_generation: 8, status: "failed" });
      expect(f.db.prepare("SELECT event_type FROM outbox_events").all()).toEqual([{ event_type: "domain.v1.state_changed" }]);
    } else {
      expect(f.db.prepare("SELECT validation_state FROM hosted_media_uploads").get()).toEqual({ validation_state: "rejected" });
      expect(f.blobs.size).toBe(0);
    }
  });
}

it.each([
  ["ready", future, now, now, "succeeded", null],
  ["ready", now, now, now, "failed", "DOMAIN_PROOF_EXPIRED"],
  ["ready", past, now, now, "failed", "DOMAIN_PROOF_EXPIRED"],
  ["ready", null, now, now, "failed", "DOMAIN_NOT_READY"],
  ["ready", future, null, now, "failed", "DOMAIN_NOT_READY"],
  ["ready", future, now, null, "failed", "DOMAIN_NOT_READY"],
  ["pending_ownership", null, null, null, "failed", "DOMAIN_NOT_READY"],
  ["verified_ownership", null, now, null, "failed", "DOMAIN_NOT_READY"],
  ["tls_pending", null, now, null, "failed", "DOMAIN_NOT_READY"],
  ["failed", null, null, null, "failed", "DOMAIN_NOT_READY"],
  ["suspended", null, null, null, "dead_letter", "DOMAIN_PROOF_SUSPENDED"],
  ["retired", null, null, null, "failed", "VERSION_CONFLICT"],
  ["competing", future, now, now, "failed", "VERSION_CONFLICT"],
])("reconciles %s expiry %s ownership %s TLS %s as %s", async (state, expiry, ownership, tls, status, code) => {
  const { db, repo, domain, jobId } = await domainFixture(null);
  expireLease(db, status === "dead_letter");
  db.prepare(`UPDATE hosted_domains SET domain_generation=8, last_job_id=?, status=?, is_primary=?,
    ownership_verified_at=?, tls_verified_at=?, expires_at=?, last_error_code=?`)
    .run(state === "competing" ? null : jobId, state === "competing" ? "ready" : state,
      Number(state !== "retired"), ownership, tls, expiry, state === "suspended" ? code : null);
  const before = domain();
  expect(await worker(repo, {}).poll()).toBe(status);
  expect(jobRow(db)).toMatchObject({ status, safe_error_code: code, lease_epoch: 6 });
  expect(domain()).toEqual(before);
});

it("preserves an exhausted rejected asset on restart", async () => {
  const { repo, db, jobId } = await assetFixture();
  expireLease(db, true);
  db.prepare("UPDATE hosted_media_uploads SET validation_state='rejected',last_job_id=?").run(jobId);
  const asset = () => db.prepare("SELECT * FROM hosted_media_uploads").get();
  const before = asset();
  expect(await worker(repo, {}).poll()).toBe("dead_letter");
  expect(asset()).toEqual(before);
});

it.each(["asset", "domain"])("%s daemon requires explicit start, retries once due and stops", async kind => {
  const f = kind === "asset" ? await assetFixture() : await domainFixture(null);
  const { repo, db, transient } = f;
  const daemon = worker(repo, "storage" in f ? { storage: f.storage, assets: { tier: "tier1", scan: transient } }
    : { hosting: { verifyDomain: transient } });
  const onError = vi.fn();
  await vi.advanceTimersByTimeAsync(1000);
  expect(jobRow(db).attempt).toBe(0);
  const stop = daemon.start(onError);
  try {
    await vi.advanceTimersByTimeAsync(999);
    expect(jobRow(db)).toMatchObject({ status: "queued", attempt: 1 });
    await vi.advanceTimersByTimeAsync(1);
    expect(jobRow(db)).toMatchObject({ status: "queued", attempt: 2, lease_epoch: 2 });
  } finally {
    stop();
  }
  await vi.advanceTimersByTimeAsync(3000);
  expect(transient).toHaveBeenCalledTimes(2);
  expect(onError).not.toHaveBeenCalled();
});

it("two pollers discovering the same job perform one probe", async () => {
  const { repo, transient, jobId, expectRetry } = await domainFixture(null);
  const deps = { hosting: { verifyDomain: transient } };
  await Promise.all([worker(repo, deps).poll(), worker(repo, deps).poll()]);
  expectRetry(jobId);
});

it("reconciles verified asset with matching persisted object without repeating storage I/O", async () => {
  const { repo, db, storage } = await assetFixture();
  expect(await worker(repo, { storage, assets: { tier: "tier1", scan: async data => data } }).poll()).toBe("succeeded");
  expireLease(db);
  expect(await worker(repo, {}).poll()).toBe("succeeded");
  expect(db.prepare("SELECT count(*) AS n FROM hosted_asset_objects").get()).toEqual({ n: 1 });
});

const releaseOps = ["preview_stage", "production_publish"] as const;
async function releaseFixture(operation: typeof releaseOps[number]) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(now));
  const repo = new SqliteRepository(":memory:");
  onTestFinished(() => repo.db.close());
  const bundle = "a".repeat(64), manifest = "b".repeat(64), until = "2026-12-17T12:05:00.000Z";
  const { db } = repo;
  const { tenant, user } = await repo.registerUserWithTenant({
    email: "switch@example.invalid", displayName: "Owner", password: randomUUID(), tenantName: "Shop",
  });
  const site = { tenantId: tenant.id, siteId: "site-default" };
  const preview = operation === "preview_stage";
  const environment = preview ? "preview" : "production";

  for (const name of ["preview", "production"]) {
    db.prepare(`INSERT INTO hosted_domains(tenant_id,site_id,id,environment,kind,hostname,is_primary,status,
      domain_generation,ownership_verified_at,tls_verified_at,expires_at,created_by,created_at,updated_at)
      VALUES (?,?,?,?,'custom',?,1,'ready',3,?,?,?,?,?,?)`)
      .run(tenant.id,site.siteId,name,name,name+".example",now,now,until,user.id,now,now);
  }
  for (const [index,id] of ["prior","live","next"].entries()) {
    db.prepare(`INSERT INTO hosted_releases(tenant_id,site_id,id,release_number,kind,status,version,base_generation,
      base_release_id,source_workspace_revision,source_site_revision,renderer_version,canonical_host,
      canonical_domain_environment,canonical_domain_binding_id,preview_only_host,frozen_input_json,
      frozen_input_sha256,bundle_key,content_manifest_json,content_manifest_sha256,artifact_count,
      artifact_total_bytes,diff_summary_json,preflight_json,created_by,created_at,updated_at)
      VALUES (?,?,?,?,'standard','draft',1,?,?,1,1,'1','production.example','production','production',0,
      '{}',?,?,'{}',?,1,1,'{}','{}',?,?,?)`)
      .run(tenant.id,site.siteId,id,index+1,id === 'next' ? 7 : 0,id === 'next' ? 'live' : null,bundle,bundle,manifest,user.id,now,now);
  }
  db.prepare(`UPDATE site_environments SET current_release_id=CASE environment WHEN 'preview' THEN 'prior' ELSE 'live' END,
    generation=CASE environment WHEN 'preview' THEN 4 ELSE 7 END,status='live',active_domain_binding_id=environment,
    active_domain_generation=3,active_bundle_key=?,active_content_manifest_sha256=?,health_status='healthy',
    health_source='pre_commit_probe',activated_at=?,updated_at=?`).run(manifest,bundle,now,now);
  if (!preview) {
    db.prepare(`UPDATE hosted_releases SET status='publishing',version=6,approved_by='reviewer',approved_at=?,
      approved_domain_environment='production',approved_domain_binding_id='production',approved_domain_generation=3,
      approved_policy_version='p',approval_digest=? WHERE id='next'`).run(now,manifest);
  }
  const expectedGeneration = preview ? 4 : 7, expectedPreviousReleaseId = preview ? "prior" : "live";
  db.prepare(`INSERT INTO hosted_jobs(tenant_id,site_id,job_id,operation,target_id,status,stage,expected_release_version,
    expected_generation,expected_previous_release_id,initiating_actor_id,max_attempts,next_run_at,trace_id,
    created_at,updated_at,lease_epoch,lease_expires_at)
    VALUES (?,?,'job',?,'next','queued','queued',?,?,?,?,2,?,'trace',?,?,0,NULL)`)
    .run(tenant.id,site.siteId,operation,preview ? 1 : 6,expectedGeneration,expectedPreviousReleaseId,
      user.id,now,now,now);
  const rows = (table: string) => db.prepare(`SELECT * FROM ${table}`).all();
  const snapshot = () => ["site_environments", "hosted_releases", "hosted_activations", "hosted_failure_tasks",
    "audit_logs", "hosted_site_event_streams", "outbox_events"].map(rows);
  const candidate = () => db.prepare("SELECT * FROM hosted_releases WHERE id='next'").get()!;
  const checks = () => rows("hosted_release_checks");
  function ledger(id: string, job: string) {
    if (job !== "job") db.exec(`INSERT INTO hosted_jobs(tenant_id,site_id,job_id,operation,target_id,status,stage,
      expected_release_version,expected_generation,initiating_actor_id,max_attempts,next_run_at,trace_id,created_at,updated_at)
      SELECT tenant_id,site_id,'other',operation,target_id,'succeeded','succeeded',1,expected_generation,
      initiating_actor_id,2,next_run_at,trace_id,created_at,updated_at FROM hosted_jobs WHERE job_id='job'`);
    db.prepare(`INSERT INTO hosted_activations(tenant_id,site_id,environment,generation,base_generation,operation,
      job_id,previous_release_id,new_release_id,domain_binding_id,domain_generation,policy_version,frozen_input_sha256,
      bundle_key,content_manifest_sha256,actor_id,approved_by,approved_domain_environment,approved_domain_binding_id,
      approved_domain_generation,approved_policy_version,approval_digest,occurred_at)
      SELECT tenant_id,site_id,?,?,?,?,?,?,?, ?,3,'p',frozen_input_sha256,bundle_key,content_manifest_sha256,created_by,
      approved_by,approved_domain_environment,approved_domain_binding_id,approved_domain_generation,approved_policy_version,
      approval_digest,? FROM hosted_releases WHERE id='next'`)
      .run(environment,expectedGeneration+1,expectedGeneration,preview ? "preview" : "publish",job,expectedPreviousReleaseId,
        id,environment,now);
    db.prepare("UPDATE site_environments SET generation=generation+1,current_release_id=? WHERE environment=?")
      .run(id,environment);
  }
  function enqueueAudit(jobId: string, email = user.email) {
    db.prepare(`INSERT INTO audit_logs(id,tenant_id,actor_id,actor_email,actor_role,action,resource_type,
      resource_id,trace_id,metadata_json,created_at)
      VALUES (?,?,?,?,'owner','hosting.publish','release','next','trace',?,?)`)
      .run(randomUUID(),tenant.id,user.id,email,JSON.stringify({ siteId: site.siteId, jobId }),now);
  }
  if (!preview) enqueueAudit("job");
  return { repo, db, rows, snapshot, candidate, checks, ledger, environment, preview, enqueueAudit, user, tenant };
}

it.each([
  ["failed", "RELEASE_CHECK_FAILED", 1],
  ["dead_letter", "ADAPTER_UNAVAILABLE", 2],
] as const)("finalizes %s once after membership removal", async (status, code, attempt) => {
  const { repo, db, rows, snapshot, candidate, checks, enqueueAudit, user, tenant } = await releaseFixture("production_publish");
  enqueueAudit("other", "decoy@example.invalid");
  db.exec("DELETE FROM memberships");
  const incumbent = rows("site_environments");
  const daemon = worker(repo, { release: async () => code });
  if (attempt === 2) {
    expect(await daemon.poll()).toBe("queued");
    vi.setSystemTime(Date.parse(now) + 1000);
  }
  expect(await daemon.poll()).toBe(status);
  expect(jobRow(db)).toMatchObject({ status, attempt, lease_expires_at: null, safe_error_code: code });
  expect(checks()).toHaveLength(attempt);
  expect(checks().filter(c => c.attempt === attempt)).toMatchObject([
    { job_id: "job", release_id: "next", check_stage: "preflight", passed: 0, detail_code: code },
  ]);
  expect(candidate()).toMatchObject({ status: "failed", version: 7, safe_error_code: code });
  expect(rows("hosted_failure_tasks")).toMatchObject([{ dedupe_key: "release-failed:site-default:next", safe_error_code: code }]);
  const audits = rows("audit_logs").filter(a => a.action === "hosting.publish_failed");
  expect(audits).toMatchObject([{ tenant_id: tenant.id, actor_id: user.id, actor_email: user.email, actor_role: "owner",
    resource_type: "release", resource_id: "next", trace_id: "trace" }]);
  expect(JSON.parse(String(audits[0].metadata_json))).toEqual({ siteId: "site-default", jobId: "job", generation: 7, code });
  expect(rows("outbox_events")).toMatchObject([{ event_type: "release.v1.failed", actor_id: user.id, trace_id: "trace" }]);
  expect(rows("site_environments")).toEqual(incumbent);
  const terminal = [snapshot(), checks(), jobRow(db)];
  vi.setSystemTime(Date.parse(now) + 120000);
  expect(await daemon.poll()).toBeUndefined();
  expect(await worker(repo, {}).poll()).toBeUndefined();
  expect([snapshot(), checks(), jobRow(db)]).toEqual(terminal);
});

it.each(["missing", "ambiguous"])("rejects %s enqueue evidence after membership removal", async scenario => {
  const { repo, db, snapshot, checks, enqueueAudit } = await releaseFixture("production_publish");
  db.exec("DELETE FROM memberships");
  if (scenario === "missing") db.exec("UPDATE hosted_jobs SET trace_id='unrelated'");
  else enqueueAudit("job", "duplicate@example.invalid");
  const before = snapshot();
  await expect(worker(repo, { release: async () => "RELEASE_CHECK_FAILED" }).poll()).rejects.toThrow("INVALID_STATE");
  expect(snapshot()).toEqual(before);
  expect(checks()).toEqual([]);
  expect(jobRow(db)).toMatchObject({ status: "running" });
});

it.each(releaseOps)("%s backs off then exhausts exactly once", async operation => {
  const { repo, db, rows, snapshot, candidate, checks, preview } = await releaseFixture(operation);
  const before = snapshot();
  const transactions: boolean[] = [];
  const release = vi.fn(async () => {
    transactions.push(db.isTransaction);
    throw new Error(diagnostic);
  });
  const daemon = worker(repo, { release });
  expect(await daemon.poll()).toBe("queued");
  expect(jobRow(db)).toMatchObject({ attempt: 1, lease_epoch: 1, lease_expires_at: null,
    next_run_at: "2026-12-17T12:00:01.000Z", safe_error_code: "ADAPTER_UNAVAILABLE" });
  expect(snapshot()).toEqual(before);
  expect(checks()).toMatchObject([{ attempt: 1, passed: 0, detail_code: "ADAPTER_UNAVAILABLE" }]);
  expect(await daemon.poll()).toBeUndefined();
  vi.setSystemTime(Date.parse(now) + 1000);
  expect(await daemon.poll()).toBe("dead_letter");
  expect(await daemon.poll()).toBeUndefined();
  expect(transactions).toEqual([false, false]);
  expect(jobRow(db)).toMatchObject({ attempt: 2, lease_epoch: 2, lease_expires_at: null, status: "dead_letter" });
  expect(checks()).toMatchObject([{ attempt: 1 }, { attempt: 2, job_id: "job", release_id: "next" }]);
  expect(rows("site_environments")).toEqual(before[0]);
  if (preview) expect(snapshot()).toEqual(before);
  else {
    expect(candidate()).toMatchObject({ status: "failed", version: 7 });
    expect(rows("hosted_failure_tasks")).toMatchObject([{ dedupe_key: "release-failed:site-default:next",
      failed_at_production_generation: 7, safe_error_code: "ADAPTER_UNAVAILABLE" }]);
    expect(rows("audit_logs")).toHaveLength(before[4].length + 1);
    expect(rows("hosted_site_event_streams")).toMatchObject([{ last_site_seq: 1 }]);
    expect(rows("outbox_events")).toMatchObject([{ event_type: "release.v1.failed" }]);
    expect(JSON.parse(String(rows("outbox_events")[0].payload_json))).toMatchObject({ stream_seq: 1,
      data: { release_version: 7, status: "failed", generation: 7, previous_release_id: "live",
        safe_error_code: "ADAPTER_UNAVAILABLE" } });
  }
  expect(JSON.stringify([snapshot(), checks(), jobRow(db)])).not.toContain(diagnostic);
});

it.each(releaseOps)("%s fails a fatal check without retry", async operation => {
  const { repo, rows, snapshot, checks, preview, candidate } = await releaseFixture(operation);
  const before = snapshot();
  const daemon = worker(repo, { release: async () => "RELEASE_CHECK_FAILED" });
  expect(await daemon.poll()).toBe("failed");
  expect(await daemon.poll()).toBeUndefined();
  expect(checks()).toMatchObject([{ attempt: 1, detail_code: "RELEASE_CHECK_FAILED" }]);
  expect(rows("site_environments")).toEqual(before[0]);
  if (preview) expect(snapshot()).toEqual(before);
  else {
    expect(candidate()).toMatchObject({ status: "failed", version: 7, safe_error_code: "RELEASE_CHECK_FAILED" });
    expect(rows("hosted_failure_tasks")).toHaveLength(1);
    expect(rows("outbox_events")).toHaveLength(1);
    expect(rows("audit_logs")).toHaveLength(before[4].length + 1);
  }
});

it.each(["epoch", "expiry"])("discards a late publication result at the %s fence", async fence => {
  const { repo, db, snapshot, checks } = await releaseFixture("production_publish");
  const before = snapshot();
  let claimed: ReturnType<typeof rows> | undefined;
  const daemon = worker(repo, { release: async () => {
    if (fence === "epoch") db.exec("UPDATE hosted_jobs SET lease_epoch=lease_epoch+1");
    else vi.setSystemTime(Date.parse(now) + 60000);
    claimed = jobRow(db);
    return "RELEASE_CHECK_FAILED";
  } });
  expect(await daemon.poll()).toBe("running");
  expect(jobRow(db)).toEqual(claimed);
  expect(checks()).toEqual([]);
  expect(snapshot()).toEqual(before);
});

it("rolls back all production effects on outbox failure and recovers once", async () => {
  const { repo, db, snapshot, checks, rows } = await releaseFixture("production_publish");
  const before = snapshot();
  db.exec(`CREATE TEMP TRIGGER abort_event BEFORE INSERT ON outbox_events
    BEGIN SELECT RAISE(ABORT,'injected outbox failure'); END`);
  const daemon = worker(repo, { release: async () => "RELEASE_CHECK_FAILED" });
  await expect(daemon.poll()).rejects.toThrow("injected outbox failure");
  expect(snapshot()).toEqual(before);
  expect(checks()).toEqual([]);
  expect(jobRow(db)).toMatchObject({ status: "running", attempt: 1 });
  db.exec("DROP TRIGGER abort_event");
  vi.setSystemTime(Date.parse(now) + 60000);
  expect(await daemon.poll()).toBe("queued");
  vi.setSystemTime(Date.parse(now) + 61000);
  expect(await daemon.poll()).toBe("dead_letter");
  expect(rows("outbox_events")).toHaveLength(1);
  expect(rows("hosted_failure_tasks")).toHaveLength(1);
});

it.each(releaseOps)("%s reconciles the exact win before checking the current pair or budget", async operation => {
  const { repo, db, ledger, snapshot, checks } = await releaseFixture(operation);
  expireLease(db, true);
  ledger("next", "job");
  db.exec("UPDATE site_environments SET generation=generation+2");
  const before = snapshot();
  const daemon = worker(repo, {});
  expect(await daemon.poll()).toBe("succeeded");
  expect(await daemon.poll()).toBeUndefined();
  expect(jobRow(db)).toMatchObject({ lease_epoch: 6, lease_expires_at: null, attempt: 2, safe_error_code: null });
  expect(checks()).toEqual([]);
  expect(snapshot()).toEqual(before);
});

it.each([["next", "other"], ["prior", "job"], ["prior", "other"]])(
  "protects competing activation %s / %s", async (id, job) => {
    const { repo, db, ledger, rows, candidate, checks } = await releaseFixture("production_publish");
    expireLease(db);
    ledger(id, job);
    const winner = () => [rows("site_environments"), rows("hosted_activations"),
      db.prepare("SELECT * FROM hosted_releases WHERE id=?").get(id)];
    const before = winner();
    expect(await worker(repo, {}).poll()).toBe("failed");
    expect(checks()).toMatchObject([{ detail_code: "VERSION_CONFLICT" }]);
    expect(winner()).toEqual(before);
    if (id === "next") expect(rows("outbox_events")).toEqual([]);
    else {
      expect(candidate()).toMatchObject({ status: "failed", version: 7 });
      expect(rows("hosted_failure_tasks")).toMatchObject([{ safe_error_code: "VERSION_CONFLICT" }]);
      expect(rows("outbox_events")).toHaveLength(1);
    }
  });

it.each(["generation", "predecessor", "exhausted", "match"])(
  "reconciles absent activation with %s", async scenario => {
    const { repo, db, snapshot, checks, rows } = await releaseFixture("production_publish");
    expireLease(db, scenario === "exhausted");
    if (scenario === "generation") db.exec("UPDATE hosted_jobs SET expected_generation=6");
    if (scenario === "predecessor") db.exec("UPDATE hosted_jobs SET expected_previous_release_id=NULL");
    const before = snapshot();
    const status = await worker(repo, {}).poll();
    if (scenario === "match") {
      expect(status).toBe("queued");
      expect(snapshot()).toEqual(before);
      expect(jobRow(db)).toMatchObject({ attempt: 1, lease_epoch: 6, lease_expires_at: null });
    } else {
      expect(status).toBe(scenario === "exhausted" ? "dead_letter" : "failed");
      expect(checks()).toMatchObject([{ detail_code: "VERSION_CONFLICT" }]);
      expect(rows("site_environments")).toEqual(before[0]);
    }
  });

it("rechecks the ledger after uncertain I/O", async () => {
  const { repo, ledger, checks, rows } = await releaseFixture("preview_stage");
  expect(await worker(repo, { release: async () => {
    ledger("next", "job");
    return "uncertain";
  } }).poll()).toBe("succeeded");
  expect(checks()).toEqual([]);
  expect(rows("outbox_events")).toEqual([]);
});

it("dispatches production_rollback and queues one retry without switching traffic", async () => {
  const { repo, db, rows } = await releaseFixture("production_publish");
  db.exec("UPDATE hosted_jobs SET operation='production_rollback'");
  const before = rows("site_environments");
  const release = vi.fn(async () => "ADAPTER_UNAVAILABLE" as const);
  expect(await worker(repo, { release }).poll()).toBe("queued");
  expect(release).toHaveBeenCalledTimes(1);
  expect(release).toHaveBeenCalledWith(expect.objectContaining({ operation: "production_rollback", attempt: 1 }));
  expect(jobRow(db)).toMatchObject({
    status: "queued", attempt: 1, safe_error_code: "ADAPTER_UNAVAILABLE", lease_expires_at: null,
  });
  expect(rows("site_environments")).toEqual(before);
});

it("records a fresh terminal receipt when a competitor wins during backoff", async () => {
  const { repo, ledger, checks, db, rows } = await releaseFixture("production_publish");
  const release = vi.fn(async () => "ADAPTER_UNAVAILABLE" as const);
  const daemon = worker(repo, { release });
  expect(await daemon.poll()).toBe("queued");
  ledger("prior", "other");
  vi.setSystemTime(Date.parse(now) + 1000);
  await daemon.poll();
  expect(release).toHaveBeenCalledTimes(1);
  expect(checks()).toMatchObject([{ attempt: 1, detail_code: "ADAPTER_UNAVAILABLE" },
    { attempt: 2, detail_code: "VERSION_CONFLICT" }]);
  expect(db.prepare("SELECT attempt,safe_error_code FROM hosted_jobs WHERE job_id='job'").get())
    .toEqual({ attempt: 2, safe_error_code: "VERSION_CONFLICT" });
  expect(rows("outbox_events")).toHaveLength(1);
});

it("deduplicates an existing task while finalizing the job once", async () => {
  const { repo, db, rows } = await releaseFixture("production_publish");
  db.exec(`INSERT INTO hosted_failure_tasks(tenant_id,site_id,release_id,dedupe_key,status,
    failed_at_production_generation,safe_error_code,created_at)
    SELECT tenant_id,site_id,id,'release-failed:site-default:next','open',7,'RELEASE_CHECK_FAILED',created_at
    FROM hosted_releases WHERE id='next'`);
  const daemon = worker(repo, { release: async () => "RELEASE_CHECK_FAILED" });
  expect(await daemon.poll()).toBe("failed");
  expect(await daemon.poll()).toBeUndefined();
  expect(rows("hosted_failure_tasks")).toHaveLength(1);
  expect(rows("outbox_events")).toHaveLength(1);
});

it("claims a release once across overlapping polls", async () => {
  const { repo, checks } = await releaseFixture("preview_stage");
  const release = vi.fn(async () => "uncertain" as const);
  const daemon = worker(repo, { release });
  await Promise.all([daemon.poll(), daemon.poll()]);
  expect(release).toHaveBeenCalledTimes(1);
  expect(checks()).toMatchObject([{ attempt: 1, check_stage: "commit" }]);
});

async function productionFixture(empty = false, solo = false, preview = false) {
  const f = await releaseFixture(preview ? "preview_stage" : "production_publish");
  const { repo, db, tenant, user, rows } = f;
  const site = { tenantId: tenant.id, siteId: "site-default" };
  const state = JSON.parse(String(rows("tenant_workspaces")[0].state_json));
  const product = state.products[0];
  Object.assign(product, { status: "ready", media: [], sku: "offline" });
  state.site.productIds = [product.id];
  db.prepare("UPDATE tenant_workspaces SET state_json=?").run(JSON.stringify(state));
  if (empty) db.exec(`UPDATE site_environments SET status='unpublished',current_release_id=NULL,
    active_domain_binding_id=NULL,active_domain_generation=NULL,active_bundle_key=NULL,
    active_content_manifest_sha256=NULL,health_status='unobserved',health_source='none',activated_at=NULL
    WHERE environment='production'`);
  const previous = empty ? null : "live";
  const captured = await repo.mediaTransaction(site, capture({ ...site, actorId: user.id, role: "owner",
    email: user.email, now, traceId: "trace" }, { expectedWorkspaceRevision: 1, expectedSiteRevision: 1,
    expectedBaseGeneration: 7, expectedBaseReleaseId: previous, assetUploadIds: [] }));
  const id = String(captured.id);
  const candidate = () => db.prepare("SELECT * FROM hosted_releases WHERE id=?").get(id)!;
  function addMember(role: string) {
    db.prepare("INSERT INTO users SELECT 'reviewer','reviewer@example.invalid',display_name,password_hash,created_at FROM users WHERE id=?").run(user.id);
    db.prepare("INSERT INTO memberships(id,tenant_id,user_id,role,status,created_at) VALUES ('review',?,'reviewer',?,'active',?)")
      .run(tenant.id,role,now);
  }
  if (preview) {
    db.prepare("UPDATE hosted_jobs SET target_id=?").run(id);
  } else {
    if (!solo) addMember("reviewer");
    db.prepare(`UPDATE hosted_releases SET status='publishing',version=6,approved_by=?,approved_at=?,self_approved=?,
      approved_domain_environment='production',approved_domain_binding_id='production',approved_domain_generation=3,
      approved_policy_version='p',approval_digest=?,preview_verified_at=?,submitted_by=?,submitted_at=? WHERE id=?`)
      .run(solo ? user.id : "reviewer",now,Number(solo),"a".repeat(64),now,user.id,now,id);
    db.prepare("UPDATE hosted_releases SET approval_digest=? WHERE id=?").run(approvalDigest(candidate(),5),id);
    db.prepare("UPDATE hosted_jobs SET target_id=?,expected_previous_release_id=?").run(id,previous);
    db.prepare(`INSERT INTO audit_logs(id,tenant_id,actor_id,actor_email,actor_role,action,resource_type,
      resource_id,trace_id,metadata_json,created_at) VALUES (?,?,?,?,'owner','hosting.publish','release',?,'trace',?,?)`)
      .run(randomUUID(),tenant.id,user.id,user.email,id,JSON.stringify({ siteId: site.siteId, jobId: "job" }),now);
  }
  for (const [release,generation] of [["prior",7],["live",8],["next",4]] as const) {
    db.prepare(`INSERT INTO hosted_failure_tasks(tenant_id,site_id,release_id,dedupe_key,status,
      failed_at_production_generation,safe_error_code,created_at) VALUES (?,?,?,?, 'open',?,'VERSION_CONFLICT',?)`)
      .run(tenant.id,site.siteId,release,release,generation,now);
  }
  db.exec("UPDATE hosted_failure_tasks SET status='resolved',resolved_by_release_id='live',resolved_at_production_generation=6,resolved_at='earlier' WHERE release_id='next'");
  const paths: string[] = [];
  const adapter = new LocalHostingAdapter({ sqlitePath: ":memory:", hostedDataDir: "" },
    { async *read() { yield Buffer.alloc(0); } });
  const stage = vi.spyOn(adapter,"stageRelease");
  const transactionStates: boolean[] = [];
  onTestFinished(() => { expect(transactionStates).not.toContain(true); });
  const resolve = adapter.resolveServingMap.bind(adapter);
  vi.spyOn(adapter,"resolveServingMap").mockImplementation(input => {
    transactionStates.push(db.isTransaction);
    return resolve(input);
  });
  const stageRelease = LocalHostingAdapter.prototype.stageRelease.bind(adapter);
  stage.mockImplementation(input => { transactionStates.push(db.isTransaction); return stageRelease(input); });
  const control = { preview, policy: "p", corruptPath: "", beforeCommit: () => {} };
  const policyVersion = () => control.policy;
  const daemon = worker(repo, { production: { adapter, activePolicyVersion: policyVersion,
    async exchange(serve, host, path) {
      transactionStates.push(db.isTransaction);
      paths.push(path);
      const reply = serve(host,path,"GET");
      if (control.preview) {
        expect(host).toBe("preview.example");
        expect(reply.headers["cache-control"]).toBe("no-store");
        expect(reply.headers["x-robots-tag"]).toBe("noindex, nofollow");
      } else expect(host).toBe("production.example");
      if (path === control.corruptPath) return { ...reply, body: Buffer.alloc(reply.body.length) };
      if (paths.length === 1) control.beforeCommit();
      return reply;
    } } });
  async function detail(actor = user.id) {
    const result = await handleHostingRoute(repo, undefined, {
      tenantId: tenant.id, method: "GET", traceId: "detail", idemKey: "", reserved: [],
      query: new URLSearchParams(), subPath: "/sites/site-default/hosting/releases/"+id,
    }, async () => actor, async () => { throw new Error("unexpected GET body"); });
    expect(result?.status).toBe(200);
    return result!.body;
  }
  return { ...f, candidate, previous, id, daemon, paths, stage, control, addMember, policyVersion, detail };
}

it.each([false,true])("publishes the full staged bundle atomically, empty predecessor %s", async empty => {
  const { db, rows, candidate, previous, id, daemon, paths, stage, user, tenant, snapshot } = await productionFixture(empty,empty);
  const r = candidate();
  const preview = rows("site_environments").find(e => e.environment === "preview");
  // An eligible task on a sibling site must stay open even with the same release ID.
  db.exec(`INSERT INTO sites(tenant_id,id,slug,name,draft_json,created_at,updated_at)
    SELECT tenant_id,'other','other','Other',draft_json,created_at,updated_at FROM sites`);
  for (const [table,where] of [["hosted_domains","id='production'"],["hosted_releases","id='prior'"],
    ["hosted_failure_tasks","release_id='prior'"]]) {
    const row = db.prepare("SELECT * FROM "+table+" WHERE "+where).get()!;
    row.site_id = "other";
    if (table === "hosted_domains") row.hostname = "other.example";
    if (table === "hosted_failure_tasks") row.dedupe_key = "other-prior";
    db.prepare("INSERT INTO "+table+" VALUES ("+Object.keys(row).map(() => "?").join(",")+")").run(...Object.values(row));
  }
  const tasks = rows("hosted_failure_tasks");
  db.exec("UPDATE tenant_workspaces SET revision=revision+1,state_json=json_set(state_json,'$.products[0].privateNotes','internal')");
  expect(await daemon.poll()).toBe("succeeded");
  expect(stage).toHaveBeenCalledOnce();
  const manifest = JSON.parse(String(r.content_manifest_json));
  expect(paths).toEqual(manifest.files.flatMap(({ path }: {path:string}) =>
    ["/"+path,"/v/"+manifest.bundleKey.slice(0,16)+"/"+path,...(path==="index.html"?["/"]:[])]));
  expect(rows("site_environments")).toContainEqual(preview);
  expect(rows("site_environments")).toContainEqual(expect.objectContaining({ environment: "production",
    generation: 8, current_release_id: id, status: "live", active_domain_binding_id: "production",
    active_domain_generation: 3, active_bundle_key: r.bundle_key, active_content_manifest_sha256: r.content_manifest_sha256,
    health_status: "healthy", health_source: "pre_commit_probe", health_checked_generation: 8 }));
  expect(candidate()).toMatchObject({ status: "published", version: 7, published_by: user.id, published_at: now });
  expect(rows("hosted_jobs")).toMatchObject([{ status: "succeeded", attempt: 1, lease_expires_at: null, safe_error_code: null }]);
  expect(rows("hosted_activations")).toMatchObject([{ environment: "production", operation: "publish", job_id: "job",
    generation: 8, base_generation: 7, new_release_id: id, previous_release_id: previous, actor_id: user.id,
    domain_binding_id: "production", domain_generation: 3, policy_version: "p", approved_by: r.approved_by,
    approved_domain_environment: "production", approved_domain_binding_id: "production", approved_domain_generation: 3,
    approved_policy_version: "p", approval_digest: r.approval_digest, bundle_key: r.bundle_key,
    frozen_input_sha256: r.frozen_input_sha256, content_manifest_sha256: r.content_manifest_sha256 }]);
  expect(rows("hosted_failure_tasks")).toEqual(tasks.map(t => t.site_id !== "site-default" || t.release_id !== "prior" ? t : {
    ...t, status: "resolved", resolved_by_release_id: id, resolved_at_production_generation: 8, resolved_at: now }));
  expect(rows("audit_logs").filter(a => a.action === "hosting.published")).toMatchObject([
    { actor_id: user.id, actor_role: "owner", actor_email: user.email, resource_id: id, trace_id: "trace" }]);
  expect(rows("hosted_site_event_streams")).toMatchObject([{ last_site_seq: 1 }]);
  const events = rows("outbox_events").filter(e => e.event_type === "release.v1.published");
  expect(events).toHaveLength(1);
  expect(JSON.parse(String(events[0].payload_json))).toEqual({ event_id: events[0].event_id, stream_seq: 1,
    type: "release.v1.published", version: 1, occurred_at: now, tenant_id: tenant.id, site_id: "site-default",
    actor_id: user.id, trace_id: "trace", resource: { type: "release", id },
    data: { release_id: id, release_number: 4, release_version: 7, status: "published", kind: "standard",
      environment: "production", generation: 8, previous_release_id: previous, bundle_key: r.bundle_key,
      content_manifest_sha256: r.content_manifest_sha256, approval_digest: r.approval_digest,
      domain_binding_id: "production", domain_generation: 3, hostname: "production.example", domain_status: "ready" } });
  const complete = snapshot();
  expect(await daemon.poll()).toBeUndefined();
  expect(snapshot()).toEqual(complete);
});

it.each(releaseOps.flatMap(operation => ["/index.html", "/products/offline.html"].map(path => ({ operation, path }))))(
  "records health_probe for $operation mismatch on $path", async ({ operation, path }) => {
    const preview = operation === "preview_stage";
    const { rows, daemon, control, paths, checks, detail, candidate, snapshot, id } = await productionFixture(false, false, preview);
    const incumbent = rows("site_environments");
    const before = snapshot();
    const code = "RELEASE_CHECK_FAILED";
    control.corruptPath = path;
    expect(await daemon.poll()).toBe("failed");
    expect(paths.at(-1)).toBe(path);
    expect(checks()).toMatchObject([{ release_id: id, check_stage: "health_probe", passed: 0, detail_code: code }]);
    expect(await detail()).toMatchObject({ id, checks: [{ checkStage: "health_probe", passed: false, detailCode: code }] });
    expect(rows("hosted_jobs")).toMatchObject([{ operation, safe_error_code: code }]);
    expect(rows("site_environments")).toEqual(incumbent);
    expect(rows("hosted_activations")).toEqual([]);
    if (preview) {
      expect(snapshot()).toEqual(before);
    } else {
      expect(candidate()).toMatchObject({ status: "failed", safe_error_code: code });
      expect(rows("hosted_failure_tasks")).toContainEqual(expect.objectContaining({ release_id: id, safe_error_code: code }));
      const events = rows("outbox_events");
      expect(events).toMatchObject([{ event_type: "release.v1.failed" }]);
      expect(JSON.parse(String(events[0].payload_json)).data).toMatchObject({ release_id: id, safe_error_code: code });
    }
  });

it.each([
  ["publisher", "PERMISSION_DENIED", "DELETE FROM memberships WHERE role='owner'"],
  ["approver", "PERMISSION_DENIED", "UPDATE memberships SET role='viewer' WHERE role='reviewer'"],
  ["reviewer", "SEPARATION_OF_DUTIES_REQUIRED"],
  ["operator", "SEPARATION_OF_DUTIES_REQUIRED"],
  ["policy", "APPROVAL_STALE_POLICY"],
  ["archived", "SITE_NOT_FOUND", "UPDATE sites SET lifecycle_status='archived'"],
  ["digest", "RELEASE_CHECK_FAILED", "UPDATE hosted_releases SET approval_digest=lower(hex(zeroblob(32))) WHERE release_number=4"],
  ["expired", "DOMAIN_PROOF_EXPIRED", "UPDATE hosted_domains SET expires_at=ownership_verified_at"],
  ["proof", "DOMAIN_NOT_READY", "UPDATE hosted_domains SET tls_verified_at=NULL"],
  ["renewed", "APPROVAL_STALE_DOMAIN", "UPDATE hosted_domains SET domain_generation=4"],
  ["host", "APPROVAL_STALE_DOMAIN", "UPDATE hosted_domains SET hostname='changed.example' WHERE environment='production'"],
  ["primary", "APPROVAL_STALE_DOMAIN", "UPDATE hosted_domains SET is_primary=0"],
  ["status", "VERSION_CONFLICT", "UPDATE hosted_releases SET status='approved' WHERE release_number=4"],
  ["binding", "APPROVAL_STALE_DOMAIN", `INSERT INTO hosted_domains(tenant_id,site_id,id,environment,kind,hostname,is_primary,status,
    domain_generation,ownership_verified_at,tls_verified_at,expires_at,created_by,created_at,updated_at)
    SELECT tenant_id,site_id,'other',environment,kind,'other.example',0,status,domain_generation,ownership_verified_at,
      tls_verified_at,expires_at,created_by,created_at,updated_at FROM hosted_domains WHERE id='production';
    UPDATE hosted_releases SET approved_domain_binding_id='other',canonical_domain_binding_id='other' WHERE release_number=4`],
  ["version", "VERSION_CONFLICT", "UPDATE hosted_releases SET version=7 WHERE release_number=4"],
  ["recorded generation", "VERSION_CONFLICT", "UPDATE hosted_releases SET base_generation=6 WHERE release_number=4"],
  ["recorded predecessor", "VERSION_CONFLICT", "UPDATE hosted_releases SET base_release_id='prior' WHERE release_number=4"],
  ["queued generation", "VERSION_CONFLICT", "UPDATE hosted_jobs SET expected_generation=6"],
  ["queued predecessor", "VERSION_CONFLICT", "UPDATE hosted_jobs SET expected_previous_release_id=NULL"],
  ["revoked", "RELEASE_CONTAINS_REVOKED_CONTENT", `INSERT INTO hosted_content_revocations
    SELECT tenant_id,'v',NULL,'product',stable_item_id,'withdraw','owner','now' FROM hosted_release_items WHERE item_kind='product'`],
  ["catalog", "RELEASE_CHECK_FAILED", "UPDATE tenant_workspaces SET revision=revision+1,state_json=json_set(state_json,'$.products[0].name','changed')"],
] as const)("protects incumbent on production final check %s", async (label, code, sql) => {
  const solo = label === "reviewer" || label === "operator";
  const { db, rows, daemon, control, addMember, checks } = await productionFixture(false,solo);
  const incumbent = rows("site_environments");
  let injected = false;
  control.beforeCommit = () => {
    if (sql) db.exec(sql);
    if (solo) addMember(label);
    if (label === "policy") control.policy = "new";
    injected = true;
  };
  expect(await daemon.poll()).toBe("failed");
  expect(injected).toBe(true);
  expect(checks()).toMatchObject([{ check_stage: "commit", detail_code: code, passed: 0 }]);
  expect(rows("site_environments")).toEqual(incumbent);
  expect(rows("hosted_activations")).toEqual([]);
  expect(rows("outbox_events").some(e => e.event_type === "release.v1.published")).toBe(false);
});

it.each(["expired","epoch","late write"].flatMap(label => [false,true].map(preview => ({ label, preview }))))("discards work on $label, preview $preview", async ({ label, preview }) => {
  const { db, snapshot, daemon, control, rows, checks } = await productionFixture(false,preview,preview);
  const before = snapshot();
  let claimed;
  control.beforeCommit = () => {
    if (label === "expired") vi.setSystemTime(Date.parse(now)+60000);
    if (label === "epoch") db.exec("UPDATE hosted_jobs SET lease_epoch=lease_epoch+1");
    if (label === "late write") db.exec(`CREATE TRIGGER abort_success BEFORE UPDATE ON hosted_jobs
      WHEN NEW.status='succeeded' BEGIN SELECT RAISE(ABORT,'late failure'); END`);
    claimed = rows("hosted_jobs");
  };
  if (label === "late write") await expect(daemon.poll()).rejects.toThrow("late failure");
  else expect(await daemon.poll()).toBe("running");
  expect(rows("hosted_jobs")).toEqual(claimed);
  expect(snapshot()).toEqual(before);
  expect(checks()).toEqual([]);
});

it.each([false,true])("switches preview independently of production, empty predecessor %s", async empty => {
  const { db, rows, candidate, id, daemon, paths, stage, user, tenant, snapshot } = await productionFixture(false,true,true);
  db.exec("UPDATE memberships SET role='editor'");
  if (empty) db.exec(`UPDATE site_environments SET status='unpublished',current_release_id=NULL,
    active_domain_binding_id=NULL,active_domain_generation=NULL,active_bundle_key=NULL,
    active_content_manifest_sha256=NULL,health_status='unobserved',health_source='none',activated_at=NULL
    WHERE environment='preview';
    UPDATE hosted_jobs SET expected_previous_release_id=NULL`);
  const previous = empty ? null : "prior";
  const r = candidate();
  expect(r).toMatchObject({ status: "draft", version: 1, base_generation: 7, base_release_id: "live",
    approved_by: null, approval_digest: null, canonical_host: "production.example" });
  const production = rows("site_environments").find(e => e.environment === "production");
  const tasks = rows("hosted_failure_tasks"), events = rows("outbox_events"), audits = rows("audit_logs");
  expect(await daemon.poll()).toBe("succeeded");
  expect(stage).toHaveBeenCalledOnce();
  const manifest = JSON.parse(String(r.content_manifest_json));
  expect(paths).toEqual(manifest.files.flatMap(({ path }: {path:string}) =>
    ["/"+path,"/v/"+manifest.bundleKey.slice(0,16)+"/"+path,...(path==="index.html"?["/"]:[])]));
  expect(rows("site_environments")).toContainEqual(production);
  expect(rows("site_environments")).toContainEqual(expect.objectContaining({ environment: "preview",
    generation: 5, current_release_id: id, status: "live", active_domain_binding_id: "preview",
    active_domain_generation: 3, active_bundle_key: r.bundle_key, active_content_manifest_sha256: r.content_manifest_sha256,
    health_status: "healthy", health_source: "pre_commit_probe", health_checked_generation: 5,
    health_checked_at: now, health_fresh_until: new Date(Date.parse(now)+300000).toISOString() }));
  expect(candidate()).toEqual({ ...r, preview_verified_at: now, version: 2, updated_at: now });
  expect(rows("hosted_jobs")).toMatchObject([{ status: "succeeded", attempt: 1, lease_expires_at: null, safe_error_code: null }]);
  expect(rows("hosted_activations")).toMatchObject([{ environment: "preview", operation: "preview", job_id: "job",
    generation: 5, base_generation: 4, new_release_id: id, previous_release_id: previous, actor_id: user.id,
    domain_binding_id: "preview", domain_generation: 3, policy_version: "p", approved_by: null,
    approval_digest: null, bundle_key: r.bundle_key, frozen_input_sha256: r.frozen_input_sha256,
    content_manifest_sha256: r.content_manifest_sha256 }]);
  expect(rows("hosted_failure_tasks")).toEqual(tasks);
  expect(rows("audit_logs")).toEqual([...audits,expect.objectContaining({ action: "hosting.preview_ready",
    actor_id: user.id, actor_role: "editor", resource_id: id, trace_id: "trace" })]);
  expect(rows("hosted_site_event_streams")).toMatchObject([{ last_site_seq: 1 }]);
  expect(rows("outbox_events")).toEqual([...events,expect.objectContaining({ event_type: "release.v1.preview_ready" })]);
  const event = rows("outbox_events")[events.length];
  expect(JSON.parse(String(event.payload_json))).toEqual({ event_id: event.event_id, stream_seq: 1,
    type: "release.v1.preview_ready", version: 1, occurred_at: now, tenant_id: tenant.id, site_id: "site-default",
    actor_id: user.id, trace_id: "trace", resource: { type: "release", id },
    data: { release_id: id, release_number: 4, release_version: 2, status: "draft", kind: "standard",
      environment: "preview", generation: 5, previous_release_id: previous, bundle_key: r.bundle_key,
      content_manifest_sha256: r.content_manifest_sha256, domain_binding_id: "preview", domain_generation: 3,
      hostname: "preview.example", domain_status: "ready" } });
  const complete = snapshot();
  expect(await daemon.poll()).toBeUndefined();
  expect(snapshot()).toEqual(complete);
});

it.each([
  ["permission", "PERMISSION_DENIED", "UPDATE memberships SET role='viewer'"],
  ["archived", "SITE_NOT_FOUND", "UPDATE sites SET lifecycle_status='archived'"],
  ["version", "VERSION_CONFLICT", "UPDATE hosted_releases SET version=2 WHERE release_number=4"],
  ["status", "VERSION_CONFLICT", "UPDATE hosted_releases SET status='awaiting_review' WHERE release_number=4"],
  ["generation", "VERSION_CONFLICT", "UPDATE site_environments SET generation=5 WHERE environment='preview'"],
  ["predecessor", "VERSION_CONFLICT", "UPDATE site_environments SET current_release_id='live' WHERE environment='preview'"],
  ["queued null", "VERSION_CONFLICT", "UPDATE hosted_jobs SET expected_previous_release_id=NULL"],
  ["queued generation", "VERSION_CONFLICT", "UPDATE hosted_jobs SET expected_generation=7"],
  ["expired", "DOMAIN_PROOF_EXPIRED", "UPDATE hosted_domains SET expires_at=ownership_verified_at WHERE id='preview'"],
  ["tls", "DOMAIN_NOT_READY", "UPDATE hosted_domains SET tls_verified_at=NULL WHERE id='preview'"],
  ["primary", "DOMAIN_NOT_READY", "UPDATE hosted_domains SET is_primary=0 WHERE id='preview'"],
  ["renewed", "VERSION_CONFLICT", "UPDATE hosted_domains SET domain_generation=4 WHERE id='preview'"],
  ["host", "VERSION_CONFLICT", "UPDATE hosted_domains SET hostname='changed.example' WHERE id='preview'"],
  ["binding", "VERSION_CONFLICT", `UPDATE hosted_domains SET hostname='old.example',is_primary=0 WHERE id='preview';
    INSERT INTO hosted_domains(tenant_id,site_id,id,environment,kind,hostname,is_primary,status,
      domain_generation,ownership_verified_at,tls_verified_at,expires_at,created_by,created_at,updated_at)
    SELECT tenant_id,site_id,'replacement',environment,kind,'preview.example',1,status,domain_generation,ownership_verified_at,
      tls_verified_at,expires_at,created_by,created_at,updated_at FROM hosted_domains WHERE id='preview'`],
  ["bundle", "RELEASE_CHECK_FAILED", "UPDATE hosted_releases SET bundle_key=lower(hex(zeroblob(32))) WHERE release_number=4"],
  ["manifest", "RELEASE_CHECK_FAILED", "UPDATE hosted_releases SET content_manifest_json='{}' WHERE release_number=4"]
] as const)("rejects preview drift %s without switching", async (label, code, sql) => {
  const { db, daemon, control, snapshot, checks } = await productionFixture(false,true,true);
  let before;
  control.beforeCommit = () => {
    if (sql) db.exec(sql);
    before = snapshot();
  };
  expect(await daemon.poll()).toBe("failed");
  expect(checks()).toMatchObject([{ check_stage: "commit", detail_code: code, passed: 0 }]);
  expect(snapshot()).toEqual(before);
});

async function httpFixture(empty = false, emptyProduction = false) {
  const f = await productionFixture(emptyProduction,false,true);
  const { db, repo, user, tenant, id, candidate, daemon, control, rows, snapshot } = f;
  db.exec("DELETE FROM hosted_jobs");
  control.policy = activePolicyVersion();
  if (empty) db.exec(`UPDATE site_environments SET status='unpublished',current_release_id=NULL,
    active_domain_binding_id=NULL,active_domain_generation=NULL,active_bundle_key=NULL,
    active_content_manifest_sha256=NULL,health_status='unobserved',health_source='none',activated_at=NULL
    WHERE environment='preview'`);
  const post = (action: string, body: unknown, key: string = randomUUID(), actor = user.id) =>
    handleHostingRoute(repo,undefined,{ tenantId: tenant.id, method: "POST", traceId: "trace", idemKey: key,
      query: new URLSearchParams(), reserved: [], subPath: "/sites/site-default/hosting/releases/"+id+"/"+action },
    async () => actor, async () => body, undefined, f.policyVersion);
  const preview = { expectedReleaseVersion: 1, expectedPreviewGeneration: 4, expectedPreviewReleaseId: empty ? null : "prior" };
  const submit = { expectedReleaseVersion: 2, bundleKey: candidate().bundle_key, contentManifestSha256: candidate().content_manifest_sha256 };
  const approve = { ...submit, expectedReleaseVersion: 3, expectedBaseGeneration: 7, expectedBaseReleaseId: f.previous,
    expectedDomainBindingId: "production", expectedDomainGeneration: 3, expectedPolicyVersion: activePolicyVersion() };
  const all = () => [...snapshot(),rows("hosted_jobs"),rows("idempotency_keys"),rows("hosted_release_checks")];
  async function stage() {
    const job = await post("preview",preview,"preview");
    expect(job).toMatchObject({ status: 202, body: { targetId: id, jobId: expect.any(String),
      statusPath: "/api/v1/tenants/"+tenant.id+"/sites/site-default/hosting/jobs/"+job?.body.jobId } });
    expect(rows("hosted_jobs")).toMatchObject([{ expected_generation: 4, expected_previous_release_id: preview.expectedPreviewReleaseId,
      expected_release_version: 1, job_id: job?.body.jobId, operation: "preview_stage" }]);
    expect(await daemon.poll()).toBe("succeeded");
    control.preview = false;
    return job;
  }
  return { ...f, post, preview, submit, approve, stage, all };
}

it.each([false,true])("handles preview through approval with replay, solo %s", async solo => {
  const { post, stage, addMember, candidate, rows, preview, submit, approve, all, user, id } = await httpFixture(solo);
  if (!solo) addMember("reviewer");
  const job = await stage();
  const submitted = await post("submit",submit,"submit");
  expect(submitted).toMatchObject({ status: 200, body: { id, status: "awaiting_review", version: 3 } });
  const actor = solo ? user.id : "reviewer";
  const result = await post("approve",approve,"approve",actor);
  const proof = approvalDigest(candidate(),4);
  expect(result).toMatchObject({ status: 200, body: { id, status: "approved", version: 4, approvalDigest: proof, selfApproved: solo } });
  expect(candidate()).toMatchObject({ approved_by: actor, submitted_by: user.id, approved_at: now, approved_domain_generation: 3,
    approved_domain_environment: "production", approved_domain_binding_id: "production", approved_policy_version: activePolicyVersion(),
    self_approved: Number(solo), approval_digest: proof });
  expect(JSON.parse(String(rows("audit_logs").at(-1)?.metadata_json))).toMatchObject({ self_approved: solo, version: 4 });
  expect(rows("outbox_events").slice(-3).map(e => JSON.parse(String(e.payload_json)))).toMatchObject([
    { stream_seq: 1, type: "release.v1.preview_ready", data: { release_version: 2 } },
    { stream_seq: 2, type: "release.v1.submitted", data: { release_version: 3, generation: 7, previous_release_id: "live" } },
    { stream_seq: 3, type: "release.v1.approved", data: { release_version: 4, status: "approved", approval_digest: proof } }
  ]);
  const before = all();
  expect(await post("preview",preview,"preview")).toEqual(job);
  expect(await post("submit",submit,"submit")).toEqual(submitted);
  expect(await post("approve",approve,"approve",actor)).toEqual(result);
  await expect(post("approve",{ ...approve, comment: "different" },"approve",actor)).rejects.toMatchObject({ code: "IDEMPOTENCY_KEY_CONFLICT" });
  await expect(post("submit",{ ...submit, expectedReleaseVersion: 4 })).rejects.toMatchObject({ code: "INVALID_STATE" });
  await expect(post("preview-access",{ expectedPreviewGeneration: 5 },"preview")).rejects.toMatchObject({ statusCode: 400 });
  expect(all()).toEqual(before);
});

it.each(["domain","policy"])("clears every stale approval field on %s recovery", async reason => {
  const { db, stage, post, submit, approve, candidate, control } = await httpFixture();
  await stage();
  await post("submit",submit);
  await post("approve",approve);
  if (reason === "domain") db.exec("UPDATE hosted_domains SET domain_generation=4 WHERE id='production'");
  else control.policy = "revised";
  await post("submit",{ ...submit, expectedReleaseVersion: 4 });
  expect(candidate()).toMatchObject({ status: "awaiting_review", version: 5, approved_by: null, approved_at: null,
    approved_domain_environment: null, approved_domain_binding_id: null, approved_domain_generation: null,
    approved_policy_version: null, approval_digest: null, self_approved: 0 });
});

const withdrawProduct = `INSERT INTO hosted_content_revocations SELECT tenant_id,'v',NULL,'product',stable_item_id,
  'withdraw','owner','now' FROM hosted_release_items WHERE item_kind='product'`;
it.each([
  ["preview","permission","PERMISSION_DENIED","UPDATE memberships SET role='viewer'"],
  ["preview","proof","DOMAIN_PROOF_EXPIRED","UPDATE hosted_domains SET expires_at=updated_at WHERE id='preview'"],
  ["preview","generation","VERSION_CONFLICT","UPDATE site_environments SET generation=6 WHERE environment='preview'"],
  ["preview","previous","VERSION_CONFLICT","UPDATE site_environments SET current_release_id='live' WHERE environment='preview'"],
  ["preview","version","VERSION_CONFLICT","UPDATE hosted_releases SET version=2 WHERE release_number=4"],
  ["preview","status","INVALID_STATE","UPDATE hosted_releases SET status='awaiting_review' WHERE release_number=4"],
  ["submit","preview only","PRODUCTION_DOMAIN_NOT_READY",`UPDATE hosted_releases SET preview_only_host=1,
    canonical_domain_environment='preview',canonical_domain_binding_id='preview',canonical_host='preview.example' WHERE release_number=4`],
  ["submit","blocking","RELEASE_CHECK_FAILED",`UPDATE hosted_releases SET preflight_json='{"blockingCodes":["blocked"]}' WHERE release_number=4`],
  ["preview","invalid","VALIDATION_FAILED","",{ expectedPreviewReleaseId: 0 }],
  ["submit","permission","PERMISSION_DENIED","UPDATE memberships SET role='reviewer'"],
  ["submit","proof","DOMAIN_PROOF_EXPIRED","UPDATE hosted_domains SET expires_at=updated_at WHERE id='production'"],
  ["submit","host","DOMAIN_NOT_READY","UPDATE hosted_domains SET hostname='different.example' WHERE id='production'"],
  ["submit","preview","RELEASE_CHECK_FAILED","UPDATE hosted_releases SET preview_verified_at=NULL"],
  ["submit","catalog","RELEASE_CHECK_FAILED","UPDATE tenant_workspaces SET state_json=json_set(state_json,'$.site.productIds',json('[]'))"],
  ["submit","revocation","RELEASE_CONTAINS_REVOKED_CONTENT",withdrawProduct],
  ["submit","bundle","VERSION_CONFLICT","",{ bundleKey: "0".repeat(64) }],
  ["submit","manifest","VERSION_CONFLICT","",{ contentManifestSha256: "0".repeat(64) }],
  ["approve","permission","PERMISSION_DENIED","UPDATE memberships SET role='editor'"],
  ["approve","revocation","RELEASE_CONTAINS_REVOKED_CONTENT",withdrawProduct],
  ["approve","proof","DOMAIN_PROOF_EXPIRED","UPDATE hosted_domains SET expires_at=updated_at WHERE id='production'"],
  ["approve","base","VERSION_CONFLICT","UPDATE site_environments SET generation=8 WHERE environment='production'"],
  ["approve","previous","VERSION_CONFLICT","",{ expectedBaseReleaseId: null }],
  ["approve","domain","APPROVAL_STALE_DOMAIN","",{ expectedDomainGeneration: 2 }],
  ["approve","policy","APPROVAL_STALE_POLICY","",{ expectedPolicyVersion: "other" }],
  ["approve","creator","SEPARATION_OF_DUTIES_REQUIRED","UPDATE hosted_releases SET submitted_by='reviewer' WHERE release_number=4"],
  ["approve","submitter","SEPARATION_OF_DUTIES_REQUIRED","UPDATE hosted_releases SET created_by='reviewer' WHERE release_number=4"]
] as const)("rejects %s %s without partial writes", async (action,label,code,sql,patch) => {
  const f = await httpFixture();
  if (action !== "preview") await f.stage();
  if (action === "approve") await f.post("submit",f.submit);
  if (label === "creator" || label === "submitter") f.addMember("reviewer");
  if (sql) f.db.exec(sql);
  const before = f.all();
  await expect(f.post(action,{ ...f[action], ...patch })).rejects.toMatchObject({ code });
  expect(f.all()).toEqual(before);
});

it.each(["preview","submit","approve"] as const)("rolls back %s on late receipt failure", async action => {
  const f = await httpFixture();
  if (action !== "preview") await f.stage();
  if (action === "approve") await f.post("submit",f.submit);
  f.db.exec("CREATE TRIGGER abort_save BEFORE INSERT ON idempotency_keys BEGIN SELECT RAISE(ABORT,'late receipt'); END");
  const before = f.all();
  await expect(f.post(action,f[action])).rejects.toThrow("late receipt");
  expect(f.all()).toEqual(before);
});

it("lets the owner reload and activate an admin-approved release", async () => {
  const f = await httpFixture();
  const admin = "reviewer"; // addMember uses this user ID for every role.
  f.addMember("admin");
  await f.stage();
  await f.post("submit", f.submit);
  expect((await f.post("approve", f.approve, "approve", admin))?.status).toBe(200);
  const before = f.all();
  const detail = await f.detail(f.user.id);
  expect(detail).toMatchObject({ id: f.id, status: "approved", approvedBy: admin,
    approvalDigest: expect.stringMatching(/^[a-f0-9]{64}$/) });
  const publish = { expectedReleaseVersion: detail.version, expectedProductionGeneration: detail.baseGeneration,
    expectedPreviousReleaseId: detail.baseReleaseId, approvalDigest: detail.approvalDigest, reason: "release catalog" };
  await expect(f.post("publish", publish, "admin-pub", admin)).rejects.toMatchObject({
    statusCode: 403, code: "SEPARATION_OF_DUTIES_REQUIRED" });
  expect(f.all()).toEqual(before);
  expect(await f.post("publish", publish, "owner-pub", f.user.id)).toMatchObject({ status: 202 });
  expect(await f.daemon.poll()).toBe("succeeded");
  expect(f.candidate()).toMatchObject({ status: "published", approved_by: admin, published_by: f.user.id });
  expect(f.rows("site_environments").find(e => e.environment === "production"))
    .toMatchObject({ current_release_id: f.id, generation: 8 });
  expect(await f.detail()).not.toHaveProperty("approvalDigest");
});

async function approvedFixture(empty = false, independent = false) {
  const f = await httpFixture(false,empty);
  if (independent) f.addMember("reviewer");
  await f.stage();
  await f.post("submit",f.submit);
  await f.post("approve",f.approve,"approve",independent ? "reviewer" : f.user.id);
  if (independent) expect(await f.detail("reviewer")).not.toHaveProperty("approvalDigest");
  const publish = { expectedReleaseVersion: 4, expectedProductionGeneration: 7,
    expectedPreviousReleaseId: f.previous, approvalDigest: (await f.detail()).approvalDigest, reason: "release catalog" };
  return { ...f, publish };
}

it.each([false,true])("publishes via handler and worker with replay, empty production %s", async empty => {
  const { post, publish, candidate, rows, id, user, tenant, previous, daemon, all, addMember } = await approvedFixture(empty,!empty);
  if (empty) addMember("viewer");
  const result = await post("publish",publish,"pub");
  const jobId = result?.body.jobId;
  expect(result).toEqual({ status: 202, body: { targetId: id, jobId: expect.any(String),
    statusPath: "/api/v1/tenants/"+tenant.id+"/sites/site-default/hosting/jobs/"+jobId } });
  expect(candidate()).toMatchObject({ status: "publishing", version: 5 });
  expect(rows("hosted_jobs").filter(j => j.operation === "production_publish")).toMatchObject([{
    status: "queued", job_id: jobId, tenant_id: tenant.id, site_id: "site-default", target_id: id,
    expected_release_version: 5, expected_generation: 7, expected_previous_release_id: previous,
    expected_domain_generation: null, initiating_actor_id: user.id, trace_id: "trace", created_at: now }]);
  const audits = rows("audit_logs").filter(a => a.action === "hosting.publish");
  expect(audits).toMatchObject([{ tenant_id: tenant.id, actor_id: user.id, actor_email: user.email,
    actor_role: "owner", resource_type: "release", resource_id: id, reason: publish.reason, trace_id: "trace", created_at: now }]);
  expect(JSON.parse(String(audits[0].metadata_json))).toEqual({ siteId: "site-default", jobId });
  const queued = all();
  expect(await post("publish",publish,"pub")).toEqual(result);
  await expect(post("publish",{ ...publish, reason: "changed" },"pub")).rejects.toMatchObject({ code: "IDEMPOTENCY_KEY_CONFLICT" });
  expect(all()).toEqual(queued);
  expect(await daemon.poll()).toBe("succeeded");
  expect(candidate()).toMatchObject({ status: "published", version: 6 });
  expect(rows("hosted_activations").filter(a => a.environment === "production")).toMatchObject([{
    generation: 8, previous_release_id: previous, new_release_id: id, job_id: jobId, approval_digest: publish.approvalDigest }]);
  const done = all();
  expect(await post("publish",publish,"pub")).toEqual(result);
  expect(all()).toEqual(done);
});

it.each([
  ["blank", "VALIDATION_FAILED", { reason: " \t" }],
  ["missing", "VALIDATION_FAILED", { reason: undefined }],
  ["extra", "VALIDATION_FAILED", { policyVersion: "new" }],
  ["missing pair", "VALIDATION_FAILED", { expectedPreviousReleaseId: undefined }],
  ["generation", "VERSION_CONFLICT", { expectedProductionGeneration: 8 }],
  ["predecessor", "VERSION_CONFLICT", { expectedPreviousReleaseId: null }],
  ["version", "VERSION_CONFLICT", { expectedReleaseVersion: 3 }],
  ["digest", "VERSION_CONFLICT", { approvalDigest: "a".repeat(64) }],
  ["recomputed", "RELEASE_CHECK_FAILED", {}, "UPDATE hosted_releases SET approved_at='changed' WHERE status='approved'"],
  ["permission", "PERMISSION_DENIED", {}, "UPDATE memberships SET role='reviewer'"],
  ["state", "INVALID_STATE", {}, "UPDATE hosted_releases SET status='publishing' WHERE status='approved'"],
  ["key", "IDEMPOTENCY_KEY_REQUIRED", {}],
] as const)("rejects publish %s atomically", async (label,code,patch,sql) => {
  const f = await approvedFixture();
  if (sql) f.db.exec(sql);
  const before = f.all();
  await expect(f.post("publish",{ ...f.publish, ...patch },label === "key" ? "" : "pub")).rejects.toMatchObject({ code });
  expect(f.all()).toEqual(before);
});

it("rolls back publishing, job and audit on late receipt failure", async () => {
  const f = await approvedFixture();
  f.db.exec("CREATE TRIGGER abort_save BEFORE INSERT ON idempotency_keys BEGIN SELECT RAISE(ABORT,'late receipt'); END");
  const before = f.all();
  await expect(f.post("publish",f.publish)).rejects.toThrow("late receipt");
  expect(f.all()).toEqual(before);
});

const publishDrift = [
  ["generation","VERSION_CONFLICT","UPDATE site_environments SET generation=8 WHERE environment='production'"],
  ["predecessor","VERSION_CONFLICT","UPDATE site_environments SET current_release_id='prior' WHERE environment='production'"],
  ["empty again","VERSION_CONFLICT","UPDATE site_environments SET generation=9 WHERE environment='production'"],
  ["expired","DOMAIN_PROOF_EXPIRED","UPDATE hosted_domains SET expires_at='"+now+"' WHERE id='production'"],
  ["revocation","RELEASE_CONTAINS_REVOKED_CONTENT",withdrawProduct],
  ["reviewer","SEPARATION_OF_DUTIES_REQUIRED",""],
  ["operator","SEPARATION_OF_DUTIES_REQUIRED",""],
] as const;

it.each(publishDrift.flatMap(([label,code,sql]) => [false,true].map(commit => ({ label, code, sql, commit }))))(
  "blocks $label drift, commit $commit", async ({ label, code, sql, commit }) => {
  const f = await approvedFixture(label === "empty again");
  if (commit) await f.post("publish",f.publish);
  if (sql) f.db.exec(sql);
  else f.addMember(label);
  if (!commit) {
    const before = f.all();
    await expect(f.post("publish",f.publish)).rejects.toMatchObject({ code,
      ...(code === "SEPARATION_OF_DUTIES_REQUIRED" ? { statusCode: 403 } : {}) });
    expect(f.all()).toEqual(before);
    return;
  }
  const incumbent = f.rows("site_environments");
  expect(await f.daemon.poll()).toBe("failed");
  expect(f.candidate()).toMatchObject({ status: "failed", version: 6 });
  expect(f.checks().at(-1)).toMatchObject({ detail_code: code, passed: 0 });
  expect(f.rows("site_environments")).toEqual(incumbent);
  expect(f.rows("hosted_activations")).toMatchObject([{ environment: "preview" }]);
});

it.each(["domain","policy"])("recovers stale %s approval through real activation", async cause => {
  const { db, control, all, post, publish, submit, approve, candidate, daemon, rows, id, detail } = await approvedFixture();
  const domain = cause === "domain";
  if (domain) db.exec("UPDATE hosted_domains SET domain_generation=4 WHERE id='production'");
  else control.policy = "revised";
  const before = all();
  await expect(post("publish",publish,"pub")).rejects.toMatchObject({ statusCode: 409,
    code: domain ? "APPROVAL_STALE_DOMAIN" : "APPROVAL_STALE_POLICY" });
  expect(candidate().status).toBe("approved");
  expect(all()).toEqual(before);
  await post("submit",{ ...submit, expectedReleaseVersion: 4 });
  expect(candidate()).toMatchObject({ status: "awaiting_review", version: 5, approved_by: null, approved_at: null,
    approved_domain_environment: null, approved_domain_binding_id: null, approved_domain_generation: null,
    approved_policy_version: null, approval_digest: null, self_approved: 0 });
  expect(await detail()).not.toHaveProperty("approvalDigest");
  const generation = domain ? 4 : 3;
  await post("approve",{ ...approve, expectedReleaseVersion: 5, expectedDomainGeneration: generation, expectedPolicyVersion: control.policy });
  const proof = (await detail()).approvalDigest;
  expect(proof).toBe(approvalDigest(candidate(),6));
  expect(proof).not.toBe(publish.approvalDigest);
  expect(await post("publish",{ ...publish, expectedReleaseVersion: 6, approvalDigest: proof },"pub")).toMatchObject({ status: 202 });
  expect(await daemon.poll()).toBe("succeeded");
  expect(candidate()).toMatchObject({ status: "published", version: 8 });
  expect(rows("site_environments").find(e => e.environment === "production")).toMatchObject({ current_release_id: id, generation: 8 });
  expect(rows("hosted_activations").find(a => a.environment === "production")).toMatchObject({
    new_release_id: id, approved_domain_generation: generation, approved_policy_version: control.policy, approval_digest: proof });
});

it("attributes exactly one terminal failure after the enqueued publisher loses membership", async () => {
  const { post, publish, db, all, rows, daemon, user, tenant, id, candidate } = await approvedFixture(false,true);
  const job = await post("publish",publish);
  const incumbent = rows("site_environments");
  db.exec("DELETE FROM memberships WHERE role='owner'");
  expect(await daemon.poll()).toBe("failed");
  expect(candidate()).toMatchObject({ status: "failed", version: 6 });
  expect(rows("site_environments")).toEqual(incumbent);
  expect(rows("hosted_jobs").filter(j => j.operation === "production_publish")).toMatchObject([{
    job_id: job?.body.jobId, status: "failed", safe_error_code: "PERMISSION_DENIED" }]);
  const audit = rows("audit_logs").filter(a => a.action === "hosting.publish_failed");
  expect(audit).toMatchObject([{ actor_id: user.id, actor_email: user.email, actor_role: "owner", tenant_id: tenant.id,
    resource_id: id, resource_type: "release", trace_id: "trace" }]);
  expect(JSON.parse(String(audit[0].metadata_json))).toMatchObject({ jobId: job?.body.jobId, siteId: "site-default", code: "PERMISSION_DENIED" });
  expect(rows("hosted_failure_tasks").filter(a => a.release_id === id)).toHaveLength(1);
  expect(rows("outbox_events").filter(e => e.event_type === "release.v1.failed")).toHaveLength(1);
  const done = all();
  expect(await daemon.poll()).toBeUndefined();
  expect(all()).toEqual(done);
});

it.each(["generation","predecessor"])("rejects changed %s even when request matches current production", async field => {
  const f = await approvedFixture();
  const generation = field === "generation";
  f.db.exec(generation ? "UPDATE site_environments SET generation=8 WHERE environment='production'" :
    "UPDATE site_environments SET current_release_id='prior' WHERE environment='production'");
  const before = f.all();
  await expect(f.post("publish",{ ...f.publish, expectedProductionGeneration: generation ? 8 : 7,
    expectedPreviousReleaseId: generation ? "live" : "prior" })).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
  expect(f.all()).toEqual(before);
});

it("accepts a distinct operator with publish permission after solo approval", async () => {
  const f = await approvedFixture();
  f.addMember("operator");
  expect(await f.post("publish",f.publish,"pub","reviewer")).toMatchObject({ status: 202 });
  expect(await f.daemon.poll()).toBe("succeeded");
  expect(f.candidate()).toMatchObject({ status: "published", approved_by: f.user.id, published_by: "reviewer" });
});

function offlineAdapters() {
  return {
    scan: vi.fn(async (data: Buffer) => data),
    checks: {
      expected: () => ({ ownership: "offline", addresses: ["192.0.2.1"], cname: "" }),
      txt: vi.fn(async () => ["offline"]),
      ingress: vi.fn(async () => ({ addresses: ["192.0.2.1"] })),
      tls: vi.fn(async () => true),
    },
  };
}

it("imports the entry and worker without loading database migrations, app, timers or listeners", async () => {
  const { Server } = await import("node:net");
  vi.useFakeTimers();
  const listen = vi.spyOn(Server.prototype, "listen").mockImplementation(() => { throw new Error("listener"); });
  const signals = [process.listenerCount("SIGINT"), process.listenerCount("SIGTERM")];
  const forbidden = vi.fn(() => { throw new Error("unexpected startup import"); });
  vi.resetModules();
  vi.doMock("../src/db/repository.js", forbidden);
  vi.doMock("../src/app.js", forbidden);
  try {
    await import("../src/index.js");
    await import("../src/modules/hosting/jobWorker.js");
    expect(forbidden).not.toHaveBeenCalled();
    expect(listen).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect([process.listenerCount("SIGINT"), process.listenerCount("SIGTERM")]).toEqual(signals);
  } finally {
    listen.mockRestore();
    vi.doUnmock("../src/db/repository.js");
    vi.doUnmock("../src/app.js");
    vi.resetModules();
  }
});

it("leaves queued work untouched by default and rejects incomplete offline adapters before discovery", async () => {
  const { startHostingDaemon } = await import("../src/index.js");
  const { repo, db } = await domainFixture(null);
  const discover = vi.spyOn(repo, "nextHostedJob");
  const before = jobRow(db);
  expect(await startHostingDaemon(repo, ":memory:")).toBeUndefined();
  const adapters = offlineAdapters();
  for (const missing of [{ scan: undefined }, { checks: { ...adapters.checks, tls: undefined } }]) {
    await expect(startHostingDaemon(repo, ":memory:", Object.assign(offlineAdapters(), missing))).rejects.toThrow("Tier 1");
  }
  await vi.advanceTimersByTimeAsync(3000);
  expect(discover).not.toHaveBeenCalled();
  expect(jobRow(db)).toEqual(before);
  expect(vi.getTimerCount()).toBe(0);
});

it("drains an in-flight asset scan and commits once without scheduling another poll", async () => {
  const { startHostingDaemon } = await import("../src/index.js");
  const { repo, db, storage } = await assetFixture();
  const discover = vi.spyOn(repo, "nextHostedJob");
  const gate = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  const stop = await startHostingDaemon(repo, ":memory:", { ...offlineAdapters(), storage,
    async scan(data) { started.resolve(); await gate.promise; return data; } });
  await started.promise;
  const drained = vi.fn();
  const pending = stop!().then(drained);
  await vi.advanceTimersByTimeAsync(3000);
  expect(drained).not.toHaveBeenCalled();
  expect(jobRow(db).status).toBe("running");
  gate.resolve();
  await pending;
  expect(jobRow(db).status).toBe("succeeded");
  await vi.advanceTimersByTimeAsync(3000);
  expect(discover).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it("discovers a domain on the next tick and verifies all offline proofs before stopping", async () => {
  const { startHostingDaemon } = await import("../src/index.js");
  const { repo, db, domain } = await domainFixture(null, true);
  db.prepare("UPDATE hosted_jobs SET next_run_at=?").run(future);
  const adapters = offlineAdapters();
  const stop = await startHostingDaemon(repo, ":memory:", adapters);
  await vi.advanceTimersByTimeAsync(999);
  expect(jobRow(db).attempt).toBe(0);
  await vi.advanceTimersByTimeAsync(1);
  await stop!();
  expect(adapters.checks.txt).toHaveBeenCalledWith("_businesshub.shop.merchant.example");
  expect(adapters.checks.ingress).toHaveBeenCalledWith("shop.merchant.example");
  expect(adapters.checks.tls).toHaveBeenCalledWith("shop.merchant.example");
  expect(domain().status).toBe("ready");
  expect(jobRow(db).status).toBe("succeeded");
  expect(vi.getTimerCount()).toBe(0);
});

it("runs preview_stage and production_publish through local staging with the routes' policy", async () => {
  const { startHostingDaemon } = await import("../src/index.js");
  const f = await httpFixture();
  await f.post("preview", f.preview);
  const stop = await startHostingDaemon(f.repo, ":memory:", offlineAdapters());
  await stop!();
  expect(f.candidate().preview_verified_at).toBe(now);
  await f.post("submit", f.submit);
  await f.post("approve", f.approve);
  await f.post("publish", { expectedReleaseVersion: 4, expectedProductionGeneration: 7,
    expectedPreviousReleaseId: f.previous, approvalDigest: (await f.detail()).approvalDigest, reason: "release catalog" });
  const restart = await startHostingDaemon(f.repo, ":memory:", offlineAdapters());
  await restart!();
  expect(f.candidate()).toMatchObject({ status: "published", approved_policy_version: "m3-r8" });
  expect(f.rows("hosted_jobs")).toEqual(expect.arrayContaining(["preview_stage", "production_publish"].map(operation =>
    expect.objectContaining({ operation, status: "succeeded" }))));
});

it.each([false, true])("server shutdown drains hosting before SQLite close, enabled %s", async enabled => {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("SQLITE_PATH", ":memory:");
  vi.stubEnv("APP_ENV", "development");
  vi.stubEnv("NODE_ENV", "test");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  const { Server } = await import("node:net");
  const { SqliteRepository: SQLite } = await import("../src/db/repository.js");
  const { main } = await import("../src/index.js");
  const gate = Promise.withResolvers<void>();
  const discover = vi.spyOn(SQLite.prototype, "nextHostedJob").mockImplementation(async () => {
    await gate.promise;
    return undefined;
  });
  const close = vi.spyOn(SQLite.prototype, "close");
  const listing = vi.spyOn(SQLite.prototype, "listListingSourceTenants");
  const listen = vi.spyOn(Server.prototype, "listen").mockReturnThis();
  const exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
  const signals = ["SIGINT", "SIGTERM"] as const;
  const before = signals.flatMap(signal => process.listeners(signal));
  const added = (signal: typeof signals[number]) => process.listeners(signal).filter(fn => !before.includes(fn));
  try {
    await main(enabled ? offlineAdapters() : undefined);
    expect(listen).toHaveBeenCalledTimes(1);
    expect(listing).toHaveBeenCalledTimes(1);
    expect(discover).toHaveBeenCalledTimes(enabled ? 1 : 0);
    for (const signal of signals) {
      expect(added(signal)).toHaveLength(1);
      added(signal)[0](signal);
    }
    await vi.advanceTimersByTimeAsync(1000);
    if (enabled) expect(close).not.toHaveBeenCalled();
    gate.resolve();
    await vi.advanceTimersByTimeAsync(60000);
    expect(discover).toHaveBeenCalledTimes(enabled ? 1 : 0);
    expect(close).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    gate.resolve();
    for (const signal of signals) {
      for (const fn of added(signal)) process.removeListener(signal, fn);
    }
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  }
});

async function readEnvironments(f: Awaited<ReturnType<typeof httpFixture>>, actor = f.user.id, site = "site-default") {
  const result = await handleHostingRoute(f.repo, undefined, {
    tenantId: f.tenant.id, method: "GET", traceId: "health", idemKey: "", reserved: [],
    query: new URLSearchParams(), subPath: "/sites/"+site+"/hosting/environments",
  }, async () => actor, async () => { throw new Error("unexpected GET body"); });
  expect(result?.status).toBe(200);
  const pair = result?.body.environments as HostedEnvironment[];
  expect(pair.map(e => e.environment)).toEqual(["preview", "production"]);
  return pair;
}

it("returns unobserved before freshness checks for empty and unpublished environments", async () => {
  const f = await httpFixture(true, true);
  f.db.exec("UPDATE site_environments SET status='empty',generation=0 WHERE environment='preview'");
  const pair = await readEnvironments(f);
  expect(pair.map(e => e.status)).toEqual(["empty", "unpublished"]);
  for (const env of pair) {
    expect(env.currentReleaseId).toBeNull();
    expect(env.measuredHealth).toEqual({ status: "unobserved", source: "none", checkedAt: null,
      freshUntil: null, generationChecked: null, detailCode: null });
  }
});

it("keeps worker health fresh through the deadline only for the checked generation", async () => {
  const f = await approvedFixture();
  await f.post("publish", f.publish);
  expect(await f.daemon.poll()).toBe("succeeded");
  const freshUntil = "2026-12-17T12:05:00.000Z";
  const health = { status: "healthy", source: "pre_commit_probe", checkedAt: now,
    freshUntil, generationChecked: 8, detailCode: null };
  const [preview, production] = await readEnvironments(f);
  expect(production).toMatchObject({ status: "live", generation: 8, currentReleaseId: f.id });
  expect(production.measuredHealth).toEqual(health);
  expect(preview.measuredHealth).toEqual({ ...health, generationChecked: 5 });
  f.db.exec("UPDATE site_environments SET health_checked_generation=4 WHERE environment='preview'");
  vi.setSystemTime(Date.parse(freshUntil));
  const [mismatch, boundary] = await readEnvironments(f);
  expect(mismatch.measuredHealth).toEqual({ ...health, generationChecked: 4, status: "stale" });
  expect(boundary.measuredHealth).toEqual(health);
  vi.setSystemTime(Date.parse(freshUntil)+1);
  expect((await readEnvironments(f))[1].measuredHealth).toEqual({ ...health, status: "stale" });
});

it("exposes production proof loss only to authorized readers without reversing activation", async () => {
  const f = await approvedFixture();
  const { db, repo, tenant, user, rows } = f;
  await f.post("publish", f.publish);
  expect(await f.daemon.poll()).toBe("succeeded");
  f.addMember("viewer");
  db.exec(`INSERT INTO sites(tenant_id,id,slug,name,draft_json,created_at,updated_at)
    SELECT tenant_id,'other','other','Other',draft_json,created_at,updated_at FROM sites;
    INSERT INTO site_environments(tenant_id,site_id,environment,generation,status,health_status,health_source,updated_at)
    SELECT tenant_id,'other',environment,0,'empty','unobserved','none',updated_at FROM site_environments`);
  const other = await readEnvironments(f, user.id, "other");
  const [preview, incumbent] = await readEnvironments(f);
  const history = rows("hosted_activations");
  expect(history).toHaveLength(2);
  expect(incumbent).toMatchObject({ status: "live", currentReleaseId: f.id, generation: 8,
    activeDomainGeneration: 3, activeProofReady: true, primaryProofReady: true });
  const checkedAt = "2026-12-17T12:00:01.000Z";
  vi.setSystemTime(Date.parse(checkedAt));
  const site = { tenantId: tenant.id, siteId: "site-default" };
  const actor = { ...site, actorId: user.id, traceId: "loss", now: checkedAt };
  const detailCode = "DOMAIN_PROOF_SUSPENDED";
  const suspend = () => repo.mediaTransaction(site, suspendDomain(actor, "production", 3, detailCode));
  expect(await suspend()).toEqual({ changed: true });
  expect(await suspend()).toEqual({ changed: false });
  const measuredHealth = { status: "degraded", source: "domain_monitor", checkedAt,
    freshUntil: "2026-12-17T12:05:01.000Z", generationChecked: 8, detailCode };
  const degraded = { ...incumbent, status: "degraded", activeDomainGeneration: 4,
    activeProofReady: false, primaryProofReady: false, measuredHealth };
  expect(await readEnvironments(f, "reviewer")).toEqual([preview, degraded]);
  expect(await readEnvironments(f, user.id, "other")).toEqual(other);
  await expect(readEnvironments(f, "reviewer", "other")).rejects.toMatchObject({ code: "SITE_NOT_FOUND" });
  db.exec("UPDATE memberships SET status='inactive' WHERE user_id='reviewer'");
  await expect(readEnvironments(f, "reviewer")).rejects.toMatchObject({ code: "SITE_NOT_FOUND" });
  vi.setSystemTime(Date.parse(measuredHealth.freshUntil)+1);
  expect((await readEnvironments(f))[1]).toEqual({ ...degraded, measuredHealth: { ...measuredHealth, status: "stale" } });
  expect(rows("hosted_activations")).toEqual(history);
  expect(rows("hosted_jobs").map(j => j.status)).toEqual(["succeeded", "succeeded"]);
});

function projectionFixture(repo: SqliteRepository, consumer = "catalog") {
  const db = repo.db;
  const deliver = createOutboxConsumer(repo, consumer);
  const snapshot = () => ({
    cursors: db.prepare("SELECT * FROM hosted_event_consumer_cursors ORDER BY consumer_id,tenant_id,site_id").all(),
    receipts: db.prepare("SELECT * FROM hosted_event_consumer_receipts ORDER BY consumer_id,event_id").all(),
  });
  function read(site = "site-default") {
    const row = db.prepare("SELECT * FROM hosted_event_consumer_cursors WHERE consumer_id=? AND site_id=?").get(consumer, site)!;
    return { cursor: row.last_applied_site_seq, ...JSON.parse(String(row.resource_watermarks_json)) };
  }
  return { deliver, snapshot, read };
}

function releaseDelivery(tenant: string, seq: number, version = seq) {
  return { tenant_id: tenant, site_id: "site-default", occurred_at: now, version: 1, event_id: randomUUID(), stream_seq: seq,
    type: ["", "release.v1.created", "release.v1.submitted", "release.v1.approved"][seq],
    data: { release_id: "draft", release_number: 1, release_version: version, kind: "standard",
      status: ["", "draft", "awaiting_review", "approved"][seq], generation: 0, environment: "production",
      previous_release_id: null, bundle_key: "a".repeat(64), content_manifest_sha256: "b".repeat(64) } };
}

it("outbox orders generation zero by sequence and deduplicates before reading scope", async () => {
  const { repo, site, db } = await retryFixture(true);
  const f = projectionFixture(repo);
  const events = [1,2,3].map(seq => releaseDelivery(site.tenantId, seq));
  for (const event of events) {
    expect(await f.deliver(event)).toEqual({ outcome: "contiguous" });
    expect(f.read().projection.releases.draft.status).toBe(event.data.status);
  }
  expect(f.read()).toMatchObject({ cursor: 3, releases: { draft: [3,3] },
    projection: { releases: { draft: { status: "approved", release_version: 3 } }, environments: {} } });
  const before = f.snapshot();
  expect(before.receipts).toHaveLength(3);
  const restored = projectionFixture(repo);
  expect(await restored.deliver({ ...events[0], site_id: "missing", stream_seq: 50 })).toEqual({ outcome: "duplicate" });
  expect(restored.snapshot()).toEqual(before);
  const second = projectionFixture(repo, "second");
  await second.deliver(events[0]);
  db.exec(`INSERT INTO sites(tenant_id,id,slug,name,draft_json,created_at,updated_at)
    SELECT tenant_id,'other','other','Other',draft_json,created_at,updated_at FROM sites`);
  await restored.deliver({ ...releaseDelivery(site.tenantId, 1), site_id: "other" });
  expect(second.read().cursor).toBe(1);
  expect(restored.read("other").projection.releases.draft.status).toBe("draft");
  expect(restored.read().cursor).toBe(3);
});

async function publishedStream() {
  const f = await approvedFixture();
  await f.post("publish", f.publish);
  expect(await f.daemon.poll()).toBe("succeeded");
  const suspend = async () => {
    const site = { tenantId: f.tenant.id, siteId: "site-default" };
    const actor = { ...site, actorId: f.user.id, traceId: "loss", now: "2026-12-17T12:00:01.000Z" };
    await f.repo.mediaTransaction(site, suspendDomain(actor, "production", 3, "DOMAIN_PROOF_SUSPENDED"));
  };
  const events = () => f.rows("outbox_events").map(row => JSON.parse(String(row.payload_json)));
  return { ...f, ...projectionFixture(f.repo), suspend, events };
}

it.each(["contiguous", "gap"])("outbox rolls back a late %s failure and replays once", async path => {
  const f = await publishedStream();
  const { db, deliver, snapshot, id } = f;
  await f.suspend();
  const events = f.events();
  await deliver(events[0]);
  const event = path === "gap" ? events[4] : events[1];
  const before = snapshot();
  db.exec(`CREATE TEMP TRIGGER abort_projection AFTER UPDATE ON hosted_event_consumer_cursors
    WHEN NEW.last_applied_site_seq > OLD.last_applied_site_seq
      AND json_extract(NEW.resource_watermarks_json,'$.projection') <> json_extract(OLD.resource_watermarks_json,'$.projection')
      AND json_extract(NEW.resource_watermarks_json,'$.releases') <> json_extract(OLD.resource_watermarks_json,'$.releases')
      AND EXISTS (SELECT 1 FROM hosted_event_consumer_receipts WHERE stream_seq=NEW.last_applied_site_seq)
    BEGIN SELECT RAISE(ABORT,'after projection'); END`);
  await expect(deliver(event)).rejects.toThrow("after projection");
  expect(snapshot()).toEqual(before);
  db.exec("DROP TRIGGER abort_projection");
  const restored = projectionFixture(f.repo);
  expect(await restored.deliver(event)).toEqual({ outcome: path });
  const after = snapshot();
  expect(after.receipts).toHaveLength(2);
  expect(await deliver(event)).toEqual({ outcome: "duplicate" });
  expect(snapshot()).toEqual(after);
  const state = restored.read();
  expect(state.cursor).toBe(event.stream_seq);
  if (path === "gap") {
    expect(state.releases[id]).toEqual([6,5]);
    expect(state.domains.production).toBe(4);
    expect(state.environments).toEqual({ preview: 5, production: 8 });
    expect(state.projection.releases[id]).toMatchObject({ status: "published" });
    expect(state.projection.domains.production).toMatchObject({ reason_code: "DOMAIN_PROOF_SUSPENDED", domain_status: "suspended" });
    expect(state.projection.environments.production).toMatchObject({ current_release_id: id, status: "degraded" });
    expect(Object.values(state.projection.activations)).toHaveLength(2);
    expect(state.projection.failures.prior).toMatchObject({ status: "resolved", resolved_by_release_id: id });
    await deliver(events[1]);
    expect(restored.read()).toEqual(state);
  } else {
    expect(state.releases[id]).toEqual([3,2]);
    expect(state.projection.releases[id].status).toBe("awaiting_review");
  }
});

it("outbox accepts only newer late release pairs and never moves the cursor back", async () => {
  const { repo, site } = await retryFixture(true);
  const { read, deliver, snapshot } = projectionFixture(repo);
  for (const seq of [1,2,3]) await deliver(releaseDelivery(site.tenantId,seq));
  for (const [seq, version, expected] of [[1,4,[4,1]], [2,4,[4,2]], [1,4,[4,2]], [3,3,[4,2]]] as const) {
    expect(await deliver(releaseDelivery(site.tenantId,seq,version))).toEqual({ outcome: "late" });
    expect(read().cursor).toBe(3);
    expect(read().releases.draft).toEqual(expected);
  }
  expect(read().projection.releases.draft.status).toBe("awaiting_review");
  expect(snapshot().receipts).toHaveLength(7);
});

it.each(["domain_monitor", "post_commit_monitor"])("outbox refreshes complete %s health and converges with gap recovery", async source => {
  const f = await publishedStream();
  for (const event of f.events()) await f.deliver(event);
  expect(f.read().projection.environments.production).toMatchObject({ status: "live", active_domain_generation: 3 });
  await f.suspend();
  f.db.prepare("UPDATE site_environments SET health_source=? WHERE environment='production'").run(source);
  const loss = f.events()[4];
  await f.deliver(loss);
  const gap = projectionFixture(f.repo, "repair");
  await gap.deliver(loss);
  const auth = f.rows("site_environments").find(row => row.environment === "production");
  expect(f.read().projection.environments.production).toEqual(auth);
  expect(gap.read().projection.environments.production).toEqual(auth);
  expect(f.read().projection.domains.production).toEqual(gap.read().projection.domains.production);
  const before = f.read();
  await f.deliver({ ...loss, event_id: randomUUID(), data: { ...loss.data, reason_code: null } });
  expect(f.read()).toEqual(before);
  await f.deliver({ ...loss, event_id: randomUUID(), stream_seq: 2,
    data: { ...loss.data, domain_generation: 5, domain_status: "ready", reason_code: null } });
  expect(f.read()).toMatchObject({ cursor: 5, domains: { production: 5 },
    projection: { domains: { production: { reason_code: null } } } });
});

it.each(["binding", "generation", "release", "unchanged", "late"])("outbox fences domain refresh by %s", async fence => {
  const f = await publishedStream();
  for (const event of f.events()) await f.deliver(event);
  const before = f.read().projection.environments.production;
  await f.suspend();
  const loss = f.events()[4];
  if (fence === "binding") loss.data.domain_binding_id = "sibling";
  if (fence === "generation") f.db.exec("UPDATE site_environments SET generation=9 WHERE environment='production'");
  if (fence === "release") f.db.exec("UPDATE site_environments SET current_release_id='live' WHERE environment='production'");
  if (fence === "unchanged") f.db.exec("UPDATE site_environments SET active_domain_generation=3 WHERE environment='production'");
  if (fence === "late") loss.stream_seq = 2;
  await f.deliver(loss);
  expect(f.read().domains[loss.data.domain_binding_id]).toBe(4);
  if (fence === "late") {
    expect(f.read().cursor).toBe(4);
    expect(f.read().projection.environments.production).toMatchObject({ status: "degraded", active_domain_generation: 4 });
  } else expect(f.read().projection.environments.production).toEqual(before);
});

it("outbox advances past covered switches while guarding release and pointer independently", async () => {
  const f = await publishedStream();
  const events = f.events();
  for (const event of events) await f.deliver(event);
  const before = f.read();
  const published = events[3];
  await f.deliver({ ...published, event_id: randomUUID(), stream_seq: 5,
    data: { ...published.data, release_version: 5, generation: 7, release_id: f.id, status: "publishing" } });
  expect(f.read()).toEqual({ ...before, cursor: 5 });
  expect(f.snapshot().receipts).toHaveLength(5);
  await f.deliver({ ...published, event_id: randomUUID(), stream_seq: 6,
    data: { ...published.data, release_version: 7, domain_generation: 9 } });
  expect(f.read().releases[f.id]).toEqual([7,6]);
  expect(f.read().projection.environments).toEqual(before.projection.environments);
});

it("validates transition commands before hashing in canonical key order", () => {
  const submit = { expectedReleaseVersion: 1, bundleKey: "a".repeat(64), contentManifestSha256: "b".repeat(64) };
  const approve = { ...submit, expectedBaseGeneration: 0, expectedBaseReleaseId: null, expectedDomainBindingId: "d",
    expectedDomainGeneration: 1, expectedPolicyVersion: "v", comment: "" };
  const reversed = Object.fromEntries(Object.entries(approve).reverse());
  expect(JSON.stringify(parseTransition("approve", reversed))).toBe(JSON.stringify(approve));
  expect(JSON.stringify(parseTransition("submit", submit))).toBe(JSON.stringify(submit));
  for (const change of [{ extra: 1 }, { expectedReleaseVersion: 0 }, { expectedDomainGeneration: 1.5 },
    { expectedBaseGeneration: 2 ** 53 }, { expectedBaseReleaseId: "" }, { expectedPolicyVersion: "" },
    { bundleKey: "A".repeat(64) }, { contentManifestSha256: "a".repeat(63) }, { comment: null }])
    expect(() => parseTransition("approve", { ...approve, ...change })).toThrow("VALIDATION_FAILED");
  expect(() => parseTransition("submit", approve)).toThrow("VALIDATION_FAILED");
});

it("rejects malformed projection fields atomically and persists only release fields", async () => {
  const { repo, site } = await retryFixture(true);
  const f = projectionFixture(repo);
  const event = releaseDelivery(site.tenantId, 1);
  const before = f.snapshot();
  const domain = { environment: "preview", domain_binding_id: "d", hostname: "example.invalid",
    domain_generation: 1, domain_status: "ready", is_primary: true, reason_code: null };
  for (const data of [{ ...domain, domain_status: "unknown" }, { ...domain, reason_code: undefined },
    { ...domain, is_primary: 1 }, { ...domain, environment: "other" }])
    await expect(f.deliver({ ...event, type: "domain.v1.state_changed", data })).rejects.toMatchObject({ code: "INVALID_STATE" });
  for (const change of [{ release_number: 0 }, { release_version: 2 ** 53 }, { approval_digest: "" },
    { safe_error_code: 3 }, { generation: -1 }, { domain_generation: 0 }, { environment: "other" }])
    await expect(f.deliver({ ...event, type: "release.v1.published",
      data: { ...event.data, domain_binding_id: "d", domain_generation: 1, ...change } })).rejects.toMatchObject({ code: "INVALID_STATE" });
  expect(f.snapshot()).toEqual(before);
  await f.deliver(event);
  expect(f.read().projection.releases.draft).toEqual({ release_id: "draft", release_number: 1, release_version: 1,
    status: "draft", kind: "standard", bundle_key: event.data.bundle_key, content_manifest_sha256: event.data.content_manifest_sha256,
    approval_digest: null, safe_error_code: null });
});
