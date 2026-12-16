import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { backupSqlite, migrateSqlite, sqliteMigrations } from '../src/db/migrations.js';
import { SqliteRepository } from '../src/db/repository.js';

const stamp = '2026-01-01T00:00:00.000Z';
const digest = 'a'.repeat(64);
const v10 = sqliteMigrations[9];
const pgSchema = readFileSync(new URL('../sql/postgres-schema.sql', import.meta.url), 'utf8');
const pgMigration = pgSchema.slice(pgSchema.indexOf('-- Migration 010:'));
const inventory = (sql: string) => [...sql.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map(match => match[1]).sort();
const tables = inventory(v10.sql);

function legacy(db: DatabaseSync, version: number) {
  migrateSqlite(db, sqliteMigrations.slice(0, 5));
  db.exec(`
    INSERT INTO users VALUES ('u','u@example.invalid','User','fixture','${stamp}');
    INSERT INTO tenants (id,name,slug,created_at,updated_at) VALUES ('t','Tenant','tenant','${stamp}','${stamp}');
    INSERT INTO tenant_workspaces VALUES ('t',7,'{ "site":{"brand":"Brand"}, "releases":[] }','u','${stamp}');
  `);
  migrateSqlite(db, sqliteMigrations.slice(0, version));
  if (version >= 6) db.exec(`
    UPDATE sites SET current_release_id='legacy';
    INSERT INTO sites (tenant_id,id,slug,name,lifecycle_status,draft_json,created_at,updated_at)
      VALUES ('t','old','old','Old','archived','{}','${stamp}','${stamp}');
  `);
  if (version >= 8) db.exec("INSERT INTO custom_ai_threshold_alerts VALUES ('t','2026-01-01',80,1)");
  if (version >= 9) db.exec(`INSERT INTO custom_ai_alert_acks VALUES ('t','u','2026-01-01',80,'${stamp}')`);
}

function integrity(db: DatabaseSync) {
  expect(db.prepare('PRAGMA integrity_check').all()).toEqual([{ integrity_check: 'ok' }]);
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
}

function seeds(db: DatabaseSync, count: number) {
  const sites = db.prepare('SELECT tenant_id,id AS site_id FROM sites ORDER BY tenant_id,id').all();
  expect(sites).toHaveLength(count);
  expect(db.prepare(`SELECT tenant_id,site_id,environment,current_release_id,generation,status,health_status,health_source
    FROM site_environments ORDER BY tenant_id,site_id,environment`).all()).toEqual(
    sites.flatMap(site => ['preview','production'].map(environment => ({
      ...site, environment, current_release_id: null, generation: 0, status: 'empty', health_status: 'unobserved', health_source: 'none',
    }))));
  expect(db.prepare('SELECT tenant_id,site_id,last_site_seq FROM hosted_site_event_streams ORDER BY tenant_id,site_id').all())
    .toEqual(sites.map(site => ({ ...site, last_site_seq: 0 })));
  expect(db.prepare('SELECT * FROM hosted_domains').all()).toEqual([]);
}

it('installs the locked 15-table inventory on a fresh database', () => {
  expect(createHash('sha256').update(v10.sql.replaceAll('\r\n','\n')).digest('hex'))
    .toBe('932c0c08074fa234f951e950e062fd563a58bddf024b4b1a6cbb2130bd70adcd');
  expect(new Set(tables).size).toBe(15);
  expect(inventory(pgMigration)).toEqual(tables);
  const db = new DatabaseSync(':memory:');
  try {
    migrateSqlite(db);
    expect(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND (name GLOB 'hosted_*' OR name='site_environments') ORDER BY name").all())
      .toEqual(tables.map(name => ({ name })));
    seeds(db, 0);
    integrity(db);
  } finally { db.close(); }
});

it.each([5,6,8,9])('preserves v%i data through upgrade and three restarts', version => {
  const dir = mkdtempSync(join(tmpdir(), 'm3-upgrade-'));
  const path = join(dir, 'db.sqlite');
  let db = new DatabaseSync(path);
  try {
    legacy(db, version);
    const prior = () => ['tenant_workspaces', ...(version >= 8 ? ['custom_ai_threshold_alerts'] : []),
      ...(version >= 9 ? ['custom_ai_alert_acks'] : [])].map(table => db.prepare('SELECT * FROM ' + table).all());
    const before = prior();
    migrateSqlite(db);
    for (let restart = 0; restart < 3; restart++) {
      db.close();
      db = new DatabaseSync(path);
      migrateSqlite(db);
      expect(db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map(row => row.version))
        .toEqual([1,2,3,4,5,6,7,8,9,10]);
      expect(db.prepare('SELECT name FROM schema_migrations WHERE version=10').get()?.name).toBe('hosted-publishing');
      expect(prior()).toEqual(before);
      seeds(db, version === 5 ? 1 : 2);
      if (version >= 6) expect(db.prepare("SELECT current_release_id FROM sites WHERE id='site-default'").get()?.current_release_id).toBe('legacy');
      integrity(db);
    }
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

it('rolls back a late failure and restores an independent v9 VACUUM INTO backup', () => {
  const dir = mkdtempSync(join(tmpdir(), 'm3-restore-'));
  const db = new DatabaseSync(join(dir,'db.sqlite'));
  try {
    legacy(db, 9);
    const snapshot = (conn: DatabaseSync) => ['schema_migrations','sites','tenant_workspaces','custom_ai_alert_acks','sqlite_master']
      .map(table => conn.prepare(table === 'sqlite_master'
        ? 'SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name'
        : 'SELECT * FROM ' + table + ' ORDER BY rowid').all());
    const before = snapshot(db);
    const backup = join(dir,'backup.sqlite');
    backupSqlite(db, backup);
    expect(() => migrateSqlite(db, [...sqliteMigrations.slice(0,9), { ...v10, sql: v10.sql + '\nSELECT * FROM missing_m3;' }])).toThrow(/missing_m3/);
    expect(snapshot(db)).toEqual(before);
    integrity(db);
    migrateSqlite(db);
    seeds(db, 2);
    const file = join(dir,'restored.sqlite');
    copyFileSync(backup, file);
    const restored = new DatabaseSync(file);
    try {
      expect(snapshot(restored)).toEqual(before);
      integrity(restored);
      migrateSqlite(restored);
      seeds(restored, 2);
      integrity(restored);
    } finally { restored.close(); }
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

it('registers, creates and clones atomically even on failure of the final seed', async () => {
  const repo = new SqliteRepository(':memory:');
  const db = repo.db;
  const fail = () => db.exec("CREATE TRIGGER stop_seed BEFORE INSERT ON hosted_site_event_streams BEGIN SELECT RAISE(ABORT,'stop seed'); END");
  const register = () => repo.registerUserWithTenant({ email:'m3@example.invalid', password:'fixture-password', displayName:'Owner', tenantName:'Tenant' });
  try {
    fail();
    await expect(register()).rejects.toThrow(/stop seed/);
    seeds(db, 0);
    expect(db.prepare('SELECT * FROM tenants').all()).toEqual([]);
    db.exec('DROP TRIGGER stop_seed');
    const { user, tenant } = await register();
    seeds(db, 1);
    for (const [i,body] of [{name:'Fresh'}, {name:'Copy',sourceSiteId:'site-default'}].entries()) {
      const create = () => repo.siteRegistry({ tenantId:tenant.id, actorId:user.id, traceId:'m3',
        action:{ kind:'create', body, key:body.name, digest, path:'/sites' } });
      fail();
      await expect(create()).rejects.toThrow(/stop seed/);
      seeds(db, i+1);
      db.exec('DROP TRIGGER stop_seed');
      await create();
      await create();
      seeds(db, i+2);
    }
    integrity(db);
  } finally { db.close(); }
});

const scope = { tenant_id:'t', site_id:'site-default' };
const times = { created_at:stamp, updated_at:stamp };
const domain = {
  ...scope, ...times, id:'prod', environment:'production', kind:'custom', hostname:'prod.example.invalid',
  is_primary:true, status:'ready', domain_generation:1, created_by:'author',
};
const release = {
  ...scope, ...times, id:'r', release_number:1, kind:'standard', status:'draft', version:1, base_generation:0,
  source_workspace_revision:7, source_site_revision:1, renderer_version:'1', canonical_host:domain.hostname,
  canonical_domain_environment:'production', canonical_domain_binding_id:domain.id, preview_only_host:false,
  frozen_input_json:'{}', frozen_input_sha256:digest, bundle_key:digest, content_manifest_json:'{}',
  content_manifest_sha256:digest, artifact_count:1, artifact_total_bytes:1, diff_summary_json:'{}', preflight_json:'{}',
  created_by:'author', approved_domain_environment:null,
};
const proof = {
  approved_by:'reviewer', approved_domain_environment:'production', approved_domain_binding_id:domain.id,
  approved_domain_generation:1, approved_policy_version:'v1', approval_digest:digest,
};
const reviewed = {
  ...release, ...proof, status:'approved', preview_verified_at:stamp, submitted_by:'author', submitted_at:stamp, approved_at:stamp,
};
const job = {
  ...scope, ...times, job_id:'j', operation:'production_publish', target_id:'r', status:'running', stage:'commit',
  expected_release_version:1, expected_generation:0, initiating_actor_id:'publisher', max_attempts:3, next_run_at:stamp, trace_id:'trace',
};
const activation = {
  ...scope, ...proof, environment:'production', generation:1, base_generation:0, operation:'publish',
  job_id:'j', new_release_id:'r', domain_binding_id:domain.id, domain_generation:1, policy_version:'v1',
  frozen_input_sha256:digest, bundle_key:digest, content_manifest_sha256:digest, actor_id:'publisher', occurred_at:stamp,
};

// Exercise the PostgreSQL mirror's actual CHECKs, indexes and foreign keys in SQLite.
// SQLite needs WHERE to disambiguate SELECT ... ON CONFLICT. This is not a native PG run.
const mirror = pgMigration.replaceAll('\nON CONFLICT', '\nWHERE true\nON CONFLICT');
describe.each(['SQLite 010', 'PostgreSQL DDL on SQLite'])('%s', dialect => {
  function fixture() {
    const db = new DatabaseSync(':memory:');
    legacy(db, 9);
    if (dialect === 'SQLite 010') migrateSqlite(db);
    else db.exec(mirror);
    const insert = (table: string, row: Record<string, string | number | boolean | null>) => {
      const keys = Object.keys(row);
      db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`)
        .run(...Object.values(row).map(value => typeof value === 'boolean' ? Number(value) : value));
    };
    return { db, insert };
  }

  it('preserves seeds on replay, restricts deletes and enforces tenant-scoped revocations', () => {
    const { db, insert } = fixture();
    try {
      seeds(db, 2);
      db.exec("UPDATE hosted_site_event_streams SET last_site_seq=5; UPDATE site_environments SET generation=3");
      if (dialect === 'SQLite 010') migrateSqlite(db);
      else db.exec(mirror);
      expect(db.prepare('SELECT * FROM hosted_site_event_streams WHERE last_site_seq=5').all()).toHaveLength(2);
      expect(db.prepare('SELECT * FROM site_environments WHERE generation=3').all()).toHaveLength(4);
      expect(() => db.exec("DELETE FROM sites WHERE id='old'")).toThrow(/FOREIGN KEY/);
      db.exec(`INSERT INTO tenants (id,name,slug,created_at,updated_at) VALUES ('other','Other','other','${stamp}','${stamp}')`);
      const revocation = { ...scope, revocation_id:'rev', target_kind:'product', target_id:'p', reason:'withdrawn', revoked_by:'u', revoked_at:stamp };
      expect(() => insert('hosted_content_revocations', { ...revocation, tenant_id:'other' })).toThrow(/FOREIGN KEY/);
      insert('hosted_content_revocations', revocation);
      insert('hosted_content_revocations', { ...revocation, revocation_id:'all', site_id:null });
      for (const table of tables) {
        const columns = db.prepare('PRAGMA table_info(' + table + ')').all().map(row => row.name);
        expect(columns.length).toBeGreaterThan(0);
        expect(columns.filter(name => /storage|quarantine.*key|object_key|file_path|bucket/i.test(String(name)))).toEqual([]);
      }
      integrity(db);
    } finally { db.close(); }
  });

  it('permits one custom primary and candidate per environment and reserves active hostnames globally', () => {
    const { db, insert } = fixture();
    try {
      for (const kind of ['subdomain','preview','operator_preview']) {
        expect(() => insert('hosted_domains', { ...domain, kind })).toThrow(/CHECK/);
      }
      insert('hosted_domains', domain);
      db.exec(`INSERT INTO tenants (id,name,slug,created_at,updated_at) VALUES ('other','Other','other','${stamp}','${stamp}');
        INSERT INTO sites (tenant_id,id,slug,name,draft_json,created_at,updated_at)
        VALUES ('other','s','s','S','{}','${stamp}','${stamp}')`);
      const other = { ...domain, tenant_id:'other', site_id:'s' };
      expect(() => insert('hosted_domains', other)).toThrow(/UNIQUE.*hostname/);
      const candidate = { ...domain, id:'new', hostname:'new.example.invalid' };
      expect(() => insert('hosted_domains', candidate)).toThrow(/UNIQUE.*environment/);
      insert('hosted_domains', { ...candidate, is_primary:false });
      const extra = { ...domain, id:'extra', hostname:'extra.example.invalid', is_primary:false };
      expect(() => insert('hosted_domains', extra)).toThrow(/UNIQUE.*environment/);
      insert('hosted_domains', { ...extra, environment:'preview' });
      db.exec("UPDATE hosted_domains SET status='retired',is_primary=FALSE WHERE id='prod'");
      insert('hosted_domains', other);
      integrity(db);
    } finally { db.close(); }
  });

  it('requires a positive expected domain generation exclusively for verification jobs', () => {
    const { db, insert } = fixture();
    try {
      const verify = { ...job, operation:'domain_verify', expected_release_version:null, expected_generation:null };
      for (const expected_domain_generation of [null,0]) {
        expect(() => insert('hosted_jobs', { ...verify, expected_domain_generation })).toThrow(/CHECK/);
      }
      expect(() => insert('hosted_jobs', { ...job, expected_domain_generation:1 })).toThrow(/CHECK/);
      expect(() => insert('hosted_jobs', { ...verify, operation:'asset_validate', expected_domain_generation:1 })).toThrow(/CHECK/);
      insert('hosted_jobs', { ...verify, expected_domain_generation:1 });
    } finally { db.close(); }
  });

  it('rejects a missing approved environment alone on a standard approved release', () => {
    const { db, insert } = fixture();
    try {
      insert('hosted_domains', domain);
      for (const key of Object.keys(proof)) {
        expect(() => insert('hosted_releases', { ...reviewed, [key]:null }), key).toThrow(/CHECK/);
      }
      insert('hosted_releases', reviewed);
      insert('hosted_releases', { ...release, id:'draft', release_number:2 });
      integrity(db);
    } finally { db.close(); }
  });

  it('rejects a missing approved environment alone on a publish activation', () => {
    const { db, insert } = fixture();
    try {
      insert('hosted_domains', domain);
      insert('hosted_releases', reviewed);
      insert('hosted_jobs', job);
      for (const key of Object.keys(proof)) {
        expect(() => insert('hosted_activations', { ...activation, [key]:null }), key).toThrow(/CHECK/);
      }
      insert('hosted_activations', activation);
      insert('hosted_activations', { ...scope, environment:'production', generation:2, base_generation:1,
        operation:'unpublish', previous_release_id:'r', policy_version:'v1', actor_id:'publisher',
        occurred_at:stamp, approved_domain_environment:null });
      integrity(db);
    } finally { db.close(); }
  });

  it('binds preview-only drafts, live environments and activations to matching domain environments', () => {
    const { db, insert } = fixture();
    try {
      insert('hosted_domains', domain);
      insert('hosted_domains', { ...domain, id:'prev', hostname:'prev.example.invalid', environment:'preview' });
      const preview = { ...release, preview_only_host:true, canonical_domain_environment:'preview',
        canonical_domain_binding_id:'prev', canonical_host:'prev.example.invalid' };
      expect(() => insert('hosted_releases', { ...preview, canonical_domain_binding_id:'prod' })).toThrow(/FOREIGN KEY/);
      expect(() => insert('hosted_releases', { ...preview, preview_only_host:false })).toThrow(/CHECK/);
      expect(() => insert('hosted_releases', { ...release, preview_only_host:true })).toThrow(/CHECK/);
      expect(() => insert('hosted_releases', { ...preview, status:'awaiting_review' })).toThrow(/CHECK/);
      insert('hosted_releases', preview);
      insert('hosted_jobs', { ...job, operation:'preview_stage' });
      const staged = { ...activation, operation:'preview', environment:'preview', approved_by:null, approval_digest:null,
        approved_domain_environment:null, approved_domain_binding_id:null, approved_domain_generation:null, approved_policy_version:null };
      expect(() => insert('hosted_activations', staged)).toThrow(/FOREIGN KEY/);
      insert('hosted_activations', { ...staged, domain_binding_id:'prev' });
      const live = db.prepare(`UPDATE site_environments SET status='live',current_release_id='r',generation=1,
        active_domain_binding_id=?,active_domain_generation=1,active_bundle_key='${digest}',active_content_manifest_sha256='${digest}',
        health_status='healthy',health_source='pre_commit_probe',activated_at='${stamp}'
        WHERE environment='preview' AND site_id='site-default'`);
      expect(() => live.run('prod')).toThrow(/FOREIGN KEY/);
      expect(live.run('prev').changes).toBe(1);
      integrity(db);
    } finally { db.close(); }
  });
});
