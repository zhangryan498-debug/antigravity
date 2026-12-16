import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { backupSqlite, migrateSqlite, sqliteMigrations } from '../src/db/migrations.js';
import { SqliteRepository } from '../src/db/repository.js';

const stamp = '2026-01-01T00:00:00.000Z';
const states = [
  '{ "site": { "brand": "First", "generated": true }, "releases": [{"id":"r1"}], "restoreBackup": {"x":1} }',
  '{ "site": { "brand": "", "generated": false }, "releases": [], "restoreBackup": null }',
];

function seedV5(db: DatabaseSync) {
  migrateSqlite(db, sqliteMigrations.slice(0, 5));
  for (let i = 0; i < 2; i++) {
    const id = String(i);
    db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)').run(`u${id}`, `u${id}@example.invalid`, id, 'fixture', stamp);
    db.prepare('INSERT INTO tenants (id, name, slug, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(`t${id}`, id, `tenant-${id}`, stamp, stamp);
    db.prepare("INSERT INTO memberships (id, tenant_id, user_id, role, status, created_at) VALUES (?, ?, ?, 'editor', 'active', ?)").run(`m${id}`, `t${id}`, `u${id}`, stamp);
    db.prepare('INSERT INTO tenant_workspaces VALUES (?, ?, ?, ?, ?)').run(`t${id}`, i + 7, states[i], `u${id}`, stamp);
    db.prepare('INSERT INTO audit_logs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(`a${id}`, `t${id}`, `u${id}`, `u${id}@example.invalid`, 'editor', 'fixture', 'workspace', id, null, `trace${id}`, '{ "fixture": true }', stamp);
  }
}

const workspaceRows = (db: DatabaseSync) => db.prepare('SELECT * FROM tenant_workspaces ORDER BY tenant_id').all();
const auditRows = (db: DatabaseSync) => db.prepare('SELECT * FROM audit_logs ORDER BY id').all();

describe('M2-S2 migration 006', () => {
  it('upgrades two tenants and preserves data across two reopenings', () => {
    const dir = mkdtempSync(join(tmpdir(), 'm2-upgrade-'));
    const file = join(dir, 'v5.sqlite');
    try {
      const before = new DatabaseSync(file);
      seedV5(before);
      const workspaces = workspaceRows(before);
      const audits = auditRows(before);
      before.close();
      for (let restart = 0; restart < 3; restart++) {
        const repo = new SqliteRepository(file);
        try {
          const db = repo.db;
          expect(workspaceRows(db)).toEqual(workspaces);
          expect(auditRows(db)).toEqual(audits);
          expect(db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map(row => row.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
          const sites = db.prepare('SELECT * FROM sites ORDER BY tenant_id').all();
          expect(sites).toHaveLength(2);
          for (let i = 0; i < 2; i++) {
            const state = JSON.parse(states[i]);
            expect(sites[i]).toMatchObject({ tenant_id: `t${i}`, id: 'site-default', slug: 'default-site', name: state.site.brand || '默认站点', site_revision: i + 7, listing_state: null, listing_reason: null, listing_delist_source: null, listed_at: null, auto_maintain_listing: null });
            expect(JSON.parse(String(sites[i].draft_json))).toEqual(state.site);
            expect(JSON.parse(String(sites[i].releases_json))).toEqual(state.releases);
            expect(sites[i].restore_backup_json === null ? null : JSON.parse(String(sites[i].restore_backup_json))).toEqual(state.restoreBackup);
          }
          if (restart === 0) {
            const insert = db.prepare('INSERT INTO site_role_bindings (tenant_id, site_id, user_id, role, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
            expect(() => insert.run('t0', 'site-default', 'u1', 'editor', 'u0', stamp, stamp)).toThrow();
            insert.run('t0', 'site-default', 'u0', 'editor', 'u0', stamp, stamp);
            db.prepare("UPDATE memberships SET status = 'inactive' WHERE tenant_id = 't0' AND user_id = 'u0'").run();
            expect(db.prepare('SELECT * FROM site_role_bindings').all()).toHaveLength(0);
          }
        } finally { repo.db.close(); }
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('rolls back a failing v6 and restores a v5 VACUUM snapshot', () => {
    const dir = mkdtempSync(join(tmpdir(), 'm2-rollback-'));
    const db = new DatabaseSync(join(dir, 'v5.sqlite'));
    try {
      seedV5(db);
      const workspaces = workspaceRows(db);
      const audits = auditRows(db);
      const backup = join(dir, 'backup.sqlite');
      backupSqlite(db, backup);
      const v6 = sqliteMigrations[5];
      expect(v6?.version).toBe(6);
      expect(() => migrateSqlite(db, [...sqliteMigrations.slice(0, 5), { ...v6, sql: `${v6.sql}\nSELECT * FROM fixture_missing;` }])).toThrow();
      expect(db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map(row => row.version)).toEqual([1, 2, 3, 4, 5]);
      expect(db.prepare("SELECT name FROM sqlite_master WHERE name='sites'").get()).toBeUndefined();
      expect(workspaceRows(db)).toEqual(workspaces);
      expect(auditRows(db)).toEqual(audits);
      migrateSqlite(db);
      const restoredPath = join(dir, 'restored.sqlite');
      copyFileSync(backup, restoredPath);
      const restored = new DatabaseSync(restoredPath);
      try {
        expect(restored.prepare('PRAGMA integrity_check').get()?.integrity_check).toBe('ok');
        expect(workspaceRows(restored)).toEqual(workspaces);
        expect(auditRows(restored)).toEqual(audits);
        expect(restored.prepare('SELECT MAX(version) AS version FROM schema_migrations').get()?.version).toBe(5);
      } finally { restored.close(); }
    } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
  });

  it('registers a default site atomically with a new tenant and workspace', async () => {
    const repo = new SqliteRepository(':memory:');
    try {
      const identity = await repo.registerUserWithTenant({ email: 'new@example.invalid', password: 'fixture-password', displayName: 'New', tenantName: 'New tenant' });
      const workspace = repo.db.prepare('SELECT revision, state_json FROM tenant_workspaces WHERE tenant_id = ?').get(identity.tenant.id)!;
      const sites = repo.db.prepare('SELECT * FROM sites WHERE tenant_id = ?').all(identity.tenant.id);
      expect(sites).toHaveLength(1);
      expect(sites[0]).toMatchObject({ id: 'site-default', slug: 'default-site', site_revision: workspace.revision, listing_state: null, listing_reason: null, listing_delist_source: null, listed_at: null, auto_maintain_listing: null });
      expect(JSON.parse(String(sites[0].draft_json))).toEqual(JSON.parse(String(workspace.state_json)).site);
      repo.db.exec("CREATE TRIGGER fixture_fail_site BEFORE INSERT ON sites BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
      const counts = ['users', 'tenants', 'memberships', 'tenant_workspaces', 'sites'].map(table => repo.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n);
      await expect(repo.registerUserWithTenant({ email: 'failure@example.invalid', password: 'fixture-password', displayName: 'Failure', tenantName: 'Failure' })).rejects.toThrow();
      expect(['users', 'tenants', 'memberships', 'tenant_workspaces', 'sites'].map(table => repo.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n)).toEqual(counts);
    } finally { await repo.close(); }
  });
});

describe('M2-S4 migration 007', () => {
  function seedV6(db: DatabaseSync) {
    seedV5(db);
    migrateSqlite(db, sqliteMigrations.slice(0, 6));
  }
  const prior = (db: DatabaseSync) => ({
    workspaces: workspaceRows(db), audits: auditRows(db),
    sites: db.prepare('SELECT * FROM sites ORDER BY tenant_id, id').all(),
    bindings: db.prepare('SELECT * FROM site_role_bindings ORDER BY tenant_id, site_id, user_id').all(),
    ledger: db.prepare('SELECT * FROM schema_migrations WHERE version <= 6 ORDER BY version').all(),
  });

  it('upgrades v6 twice preserving prior data and sparse flag defaults', () => {
    const db = new DatabaseSync(':memory:');
    try {
      seedV6(db);
      const before = prior(db);
      for (let i = 0; i < 2; i++) {
        migrateSqlite(db);
        expect(prior(db)).toEqual(before);
        expect(db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map(row => row.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        expect(db.prepare('SELECT name FROM schema_migrations WHERE version = 7').get()?.name).toBe('site-listing-and-assortment');
        expect(db.prepare('SELECT * FROM site_product_flags').all()).toHaveLength(0);
        expect(db.prepare('SELECT * FROM site_listing_sources').all()).toHaveLength(0);
      }
      db.prepare('INSERT INTO site_product_flags (tenant_id, site_id, product_id) VALUES (?, ?, ?)').run('t0', 'site-default', 'p1');
      expect(db.prepare('SELECT publication_state, featured FROM site_product_flags').get()).toMatchObject({ publication_state: 'assigned', featured: 0 });
    } finally { db.close(); }
  });

  it('rejects invalid foreign keys and check values in migration 007 tables', () => {
    const db = new DatabaseSync(':memory:');
    try {
      seedV6(db);
      migrateSqlite(db);
      const source = db.prepare('INSERT INTO site_listing_sources (tenant_id, revision, sites_json, updated_at, updated_by) VALUES (?, ?, ?, ?, ?)');
      expect(() => source.run('missing', 1, '[]', stamp, 'u0')).toThrow();
      expect(() => source.run('t0', 0, '[]', stamp, 'u0')).toThrow();
      expect(() => source.run('t0', 1, '{}', stamp, 'u0')).toThrow();
      expect(() => source.run('t0', 1, 'invalid', stamp, 'u0')).toThrow();
      source.run('t0', 1, '[]', stamp, 'u0');
      const flag = db.prepare('INSERT INTO site_product_flags (tenant_id, site_id, product_id, publication_state, featured) VALUES (?, ?, ?, ?, ?)');
      expect(() => flag.run('t0', 'missing', 'p1', 'assigned', 0)).toThrow();
      expect(() => flag.run('t0', 'site-default', 'p1', 'invalid', 0)).toThrow();
      expect(() => flag.run('t0', 'site-default', 'p1', 'assigned', 2)).toThrow();
      flag.run('t0', 'site-default', 'p1', 'published', 1);
    } finally { db.close(); }
  });

  it('rolls back injected v7 failure and preserves the v6 baseline', () => {
    const db = new DatabaseSync(':memory:');
    try {
      seedV6(db);
      const before = prior(db);
      const v7 = sqliteMigrations[6];
      expect(v7?.version).toBe(7);
      expect(() => migrateSqlite(db, [...sqliteMigrations.slice(0, 6), { ...v7, sql: `${v7.sql}\nSELECT * FROM fixture_missing;` }])).toThrow();
      expect(prior(db)).toEqual(before);
      expect(db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map(row => row.version)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(db.prepare("SELECT name FROM sqlite_master WHERE name IN ('site_listing_sources', 'site_product_flags')").all()).toHaveLength(0);
    } finally { db.close(); }
  });
});
