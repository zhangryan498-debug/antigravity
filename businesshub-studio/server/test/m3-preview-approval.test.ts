import { randomUUID } from "node:crypto";
import { afterEach, expect, it } from "vitest";
import { commitEnvironmentSwitch, SqliteRepository, type EnvironmentSwitch } from "../src/db/repository.js";
import { socketCounts } from "./v2-offline-guard.mjs";

const now = "2026-12-17T11:00:00.000Z";
const until = "2026-12-17T11:05:00.000Z";
const bundle = "a".repeat(64), manifest = "b".repeat(64);
const conflict = { code: "VERSION_CONFLICT" };
let repo: SqliteRepository;
afterEach(async () => {
  await repo.close();
  expect(socketCounts().attempts).toBe(0);
});

type Operation = Exclude<EnvironmentSwitch["operation"], "unpublish">;
async function fixture(operation: Operation) {
  repo = new SqliteRepository();
  const { db } = repo;
  const { tenant, user } = await repo.registerUserWithTenant({
    email: "switch@example.invalid", displayName: "Owner", password: randomUUID(), tenantName: "Shop",
  });
  const site = { tenantId: tenant.id, siteId: "site-default" };
  const preview = operation === "preview_stage", rollback = operation === "production_rollback";
  const environment = preview ? "preview" : "production";
  const sibling = preview ? "production" : "preview";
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
  if (rollback) {
    db.prepare(`UPDATE hosted_releases SET status='publishing',kind='rollback',rollback_of_release_id='prior',
      confirmed_withdrawn_products_json='[]',confirmed_withdrawn_products_sha256=?,rollback_fast_path=1,
      fast_path_domain_generation=3,fast_path_policy_version='p',rollback_fast_path_digest=? WHERE id='next'`)
      .run(bundle,manifest);
  } else if (!preview) {
    db.prepare(`UPDATE hosted_releases SET status='publishing',version=6,approved_by='reviewer',approved_at=?,
      approved_domain_environment='production',approved_domain_binding_id='production',approved_domain_generation=3,
      approved_policy_version='p',approval_digest=? WHERE id='next'`).run(now,manifest);
  }
  const expectedGeneration = preview ? 4 : 7, expectedPreviousReleaseId = preview ? "prior" : "live";
  db.prepare(`INSERT INTO hosted_jobs(tenant_id,site_id,job_id,operation,target_id,status,stage,expected_release_version,
    expected_generation,expected_previous_release_id,initiating_actor_id,max_attempts,next_run_at,trace_id,
    created_at,updated_at,lease_epoch,lease_expires_at)
    VALUES (?,?,'job',?,'next','running','commit',?,?,?,?,1,?,'trace',?,?,2,?)`)
    .run(tenant.id,site.siteId,operation,preview || rollback ? 1 : 6,expectedGeneration,expectedPreviousReleaseId,
      user.id,now,now,now,until);
  const pair = { ...site, now, expectedGeneration, expectedPreviousReleaseId };
  const input = { ...pair, operation, jobId:"job", releaseId:"next", leaseEpoch:2, domainBindingId:environment,
    domainGeneration:3, bundleKey:bundle, contentManifestSha256:manifest, healthCheckedAt:now, healthFreshUntil:until };
  const remove = { ...pair, operation:"unpublish", environment } as const;
  const env = (name = environment) => db.prepare("SELECT * FROM site_environments WHERE environment=?").get(name)!;
  const snapshot = () => [env(),env(sibling)];
  const deny = async (request: EnvironmentSwitch) => {
    const before = snapshot();
    await expect(repo.commitEnvironmentSwitch(request)).rejects.toMatchObject(conflict);
    expect(snapshot()).toEqual(before);
  };
  return { db, input, remove, env, sibling, snapshot, deny };
}

const operations = ["preview_stage","production_publish","production_rollback"] as const;
it.each(operations)("switches only the selected pointer for %s", async operation => {
  const { input, env, sibling } = await fixture(operation);
  const other = env(sibling), generation = input.expectedGeneration + 1;
  await expect(repo.commitEnvironmentSwitch(input)).resolves.toEqual({ generation });
  expect(env()).toMatchObject({ generation, current_release_id:"next", status:"live",
    active_domain_binding_id:input.domainBindingId, active_domain_generation:3, active_bundle_key:bundle,
    active_content_manifest_sha256:manifest, health_status:"healthy", health_source:"pre_commit_probe",
    health_checked_at:now, health_fresh_until:until, health_checked_generation:generation,
    health_detail_code:null, activated_at:now, updated_at:now });
  expect(env(sibling)).toEqual(other);
});

it.each(operations)("fences stale requests, job, release and incumbent for %s", async operation => {
  const { input, db, deny } = await fixture(operation);
  await deny({ ...input, expectedGeneration:0 });
  await deny({ ...input, expectedPreviousReleaseId:null });
  await deny({ ...input, leaseEpoch:1 });
  await deny({ ...input, domainGeneration:2 });
  await deny({ ...input, contentManifestSha256:bundle });
  await deny({ ...input, now:until });
  const stale = async (sql: string) => {
    db.exec(sql);
    await deny(input);
  };
  await stale("UPDATE hosted_jobs SET expected_generation=0");
  db.prepare("UPDATE hosted_jobs SET expected_generation=?").run(input.expectedGeneration);
  await stale("UPDATE hosted_jobs SET expected_release_version=9");
  db.prepare("UPDATE hosted_jobs SET expected_release_version=?").run(operation === "production_publish" ? 6 : 1);
  await stale("UPDATE hosted_jobs SET expected_previous_release_id=NULL");
  db.prepare("UPDATE hosted_jobs SET expected_previous_release_id=?").run(input.expectedPreviousReleaseId);
  await stale("UPDATE site_environments SET current_release_id='next'");
  db.prepare("UPDATE site_environments SET current_release_id=?").run(input.expectedPreviousReleaseId);
  await stale("UPDATE site_environments SET generation=generation+1");
  db.exec("UPDATE site_environments SET generation=generation-1");
  if (operation === "preview_stage") {
    await stale("UPDATE hosted_releases SET status='awaiting_review' WHERE id='next'");
  } else {
    await stale("UPDATE hosted_releases SET base_generation=8 WHERE id='next'");
    await stale("UPDATE hosted_releases SET base_generation=7,base_release_id=NULL WHERE id='next'");
    if (operation === "production_rollback") {
      db.exec("UPDATE hosted_jobs SET expected_release_version=2");
      await stale("UPDATE hosted_releases SET base_release_id='live',version=2 WHERE id='next'");
    }
  }
});

it.each(operations)("restores incumbent traffic after a later transaction failure for %s", async operation => {
  const { input, remove, snapshot } = await fixture(operation);
  const before = snapshot();
  for (const request of [input,remove]) {
    await expect(repo.mediaTransaction(input,(function* () {
      yield* commitEnvironmentSwitch(request);
      throw new Error("after switch");
    })())).rejects.toThrow("after switch");
    expect(snapshot()).toEqual(before);
  }
});

it.each(operations)("clears degraded traffic without proof or job and accepts a higher empty generation for %s",
  async operation => {
    const { input, remove, db, deny, env, sibling } = await fixture(operation);
    const other = env(sibling);
    db.exec("UPDATE hosted_jobs SET status='failed'; UPDATE hosted_domains SET status='suspended'");
    db.prepare(`UPDATE site_environments SET status='degraded',health_status='degraded',health_source='domain_monitor',
      health_checked_at=?,health_fresh_until=?,health_checked_generation=generation,health_detail_code='DOMAIN_PROOF_EXPIRED'
      WHERE environment=?`).run(now,until,remove.environment);
    await deny({ ...remove, expectedGeneration:0 });
    await deny({ ...remove, expectedPreviousReleaseId:null });
    const generation = input.expectedGeneration+1;
    await expect(repo.commitEnvironmentSwitch(remove)).resolves.toEqual({ generation });
    expect(env()).toMatchObject({ generation, status:"unpublished", current_release_id:null,
      active_domain_binding_id:null, active_domain_generation:null, active_bundle_key:null,
      active_content_manifest_sha256:null, health_status:"unobserved", health_source:"none",
      health_checked_at:null, health_fresh_until:null, health_checked_generation:null, health_detail_code:null,
      activated_at:null, updated_at:now });
    expect(env(sibling)).toEqual(other);
    db.exec("UPDATE hosted_domains SET status='ready'");
    db.prepare("UPDATE hosted_jobs SET status='running',expected_generation=?,expected_previous_release_id=NULL").run(generation);
    const next = { ...input, expectedGeneration:generation, expectedPreviousReleaseId:null };
    if (operation !== "preview_stage") {
      await deny(next);
      db.prepare("UPDATE hosted_releases SET base_generation=?,base_release_id=NULL WHERE id='next'").run(generation);
    }
    await expect(repo.commitEnvironmentSwitch(next)).resolves.toEqual({ generation:generation+1 });
    expect(env(sibling)).toEqual(other);
  });

it("stages a preview-only draft without a ready production domain", async () => {
  const { db, input, env } = await fixture("preview_stage");
  db.exec(`UPDATE hosted_domains SET status='suspended' WHERE environment='production';
    UPDATE hosted_releases SET canonical_domain_environment='preview', canonical_domain_binding_id='preview',
      canonical_host='preview.example', preview_only_host=1 WHERE id='next'`);
  await expect(repo.commitEnvironmentSwitch(input)).resolves.toEqual({ generation:5 });
  expect(env().current_release_id).toBe("next");
});

it("compares a null predecessor at a nonzero generation for synchronous removal", async () => {
  const { remove, deny } = await fixture("production_publish");
  await repo.commitEnvironmentSwitch(remove);
  await deny({ ...remove, expectedGeneration:8 });
  await expect(repo.commitEnvironmentSwitch({ ...remove, expectedGeneration:8, expectedPreviousReleaseId:null }))
    .resolves.toEqual({ generation:9 });
});
