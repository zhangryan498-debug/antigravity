import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { backupSqlite, migrateSqlite, sqliteMigrations } from '../src/db/migrations.js';
import { SqliteRepository } from '../src/db/repository.js';

describe('U-A2 atomic migration and backup recovery', () => {
  it('rolls all pending DDL and ledger entries back on failure, then retries successfully', () => {
    const db = new DatabaseSync(':memory:');
    try {
      expect(() => migrateSqlite(db, [
        ...sqliteMigrations,
        { version: sqliteMigrations.length + 1, name: 'synthetic-failure', sql: 'CREATE TABLE fixture_partial (id TEXT); SELECT * FROM fixture_missing;' },
      ])).toThrow();
      expect(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).toEqual([]);
      migrateSqlite(db);
      expect(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations').get()?.n).toBe(sqliteMigrations.length);
      expect(db.prepare("SELECT name FROM sqlite_master WHERE name='fixture_partial'").get()).toBeUndefined();
      expect(db.prepare('PRAGMA foreign_keys').get()?.foreign_keys).toBe(1);
    } finally { db.close(); }
  });

  it('retains already committed history and data if a later migration fails', () => {
    const db = new DatabaseSync(':memory:');
    try {
      migrateSqlite(db);
      const before = db.prepare('SELECT * FROM schema_migrations ORDER BY version').all();
      db.exec("INSERT INTO users VALUES ('fixture', 'fixture@example.invalid', 'Fixture', 'synthetic', '2026-01-01')");
      expect(() => migrateSqlite(db, [...sqliteMigrations,
        { version: sqliteMigrations.length + 1, name: 'synthetic-later-failure', sql: 'UPDATE users SET display_name=\'changed\'; SELECT * FROM fixture_missing;' },
      ])).toThrow();
      expect(db.prepare('SELECT * FROM schema_migrations ORDER BY version').all()).toEqual(before);
      expect(db.prepare('SELECT display_name FROM users').get()?.display_name).toBe('Fixture');
    } finally { db.close(); }
  });

  it('adopts the already-current unversioned schema without changing workspace or credentials', async () => {
    const repo = new SqliteRepository(':memory:');
    try {
      const identity = await repo.registerUserWithTenant({ email: 'synthetic@example.invalid', password: 'synthetic-pass-123', displayName: 'Fixture', tenantName: 'Fixture' });
      const before = await repo.getWorkspace(identity.tenant.id);
      const credential = repo.db.prepare('SELECT password_hash FROM users').get();
      repo.db.exec('DROP TABLE schema_migrations');
      migrateSqlite(repo.db);
      expect(await repo.getWorkspace(identity.tenant.id)).toEqual(before);
      expect(repo.db.prepare('SELECT password_hash FROM users').get()).toEqual(credential);
      expect(await repo.authenticateUser('synthetic@example.invalid', 'synthetic-pass-123')).not.toBe(null);
    } finally { await repo.close(); }
  });

  it('makes a standalone backup of WAL data and actually restores the pre-upgrade legacy database', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ua2-restore-'));
    const file = join(dir, 'legacy.sqlite');
    const backup = join(dir, 'before.sqlite');
    const restored = join(dir, 'restored.sqlite');
    const db = new DatabaseSync(file);
    let open = true;
    try {
      db.exec('PRAGMA journal_mode=WAL');
      db.exec(readFileSync(new URL('./fixtures/sqlite-v0.sql', import.meta.url), 'utf8'));
      db.exec("INSERT INTO users VALUES ('fixture', 'wal@example.invalid', 'WAL Fixture', 'synthetic', '2026-01-01')");
      const schema = db.prepare("SELECT name, sql FROM sqlite_master ORDER BY name").all();
      backupSqlite(db, backup);
      expect(() => backupSqlite(db, backup)).toThrow();
      expect(() => backupSqlite(db, ':memory:')).toThrow(/absolute/);
      // Restore to a separate temporary file and verify before any upgrade.
      copyFileSync(backup, restored);
      const verify = new DatabaseSync(restored);
      try {
        expect(verify.prepare('PRAGMA integrity_check').get()?.integrity_check).toBe('ok');
        expect(verify.prepare('SELECT email FROM users').get()?.email).toBe('wal@example.invalid');
        expect(verify.prepare('SELECT name, sql FROM sqlite_master ORDER BY name').all()).toEqual(schema);
      } finally { verify.close(); }
      migrateSqlite(db);
      expect(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations').get()?.n).toBe(sqliteMigrations.length);
      db.close();
      open = false;
      // Stop the upgraded writer, then restore its database from the verified backup.
      copyFileSync(backup, file);
      const rollback = new DatabaseSync(file);
      try {
        expect(rollback.prepare('PRAGMA integrity_check').get()?.integrity_check).toBe('ok');
        expect(rollback.prepare('SELECT email FROM users').get()?.email).toBe('wal@example.invalid');
        expect(rollback.prepare("SELECT name FROM sqlite_master WHERE name='schema_migrations'").get()).toBeUndefined();
        expect(rollback.prepare('PRAGMA table_info(suggestions)').all().some(row => row.name === 'previous_status')).toBe(false);
      } finally { rollback.close(); }
    } finally { if (open) db.close(); rmSync(dir, { recursive: true, force: true }); }
  });

  it('checks the declared sequence before opening a migration transaction', () => {
    const db = new DatabaseSync(':memory:');
    try {
      expect(() => migrateSqlite(db, [{ version: 2, name: 'synthetic-gap', sql: 'SELECT 1' }])).toThrow(/consecutive/);
      expect(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).toEqual([]);
    } finally { db.close(); }
  });
});


describe('B3-S3 additive pricing storage migration', () => {
  it('preserves historical costs without inventing rates across upgrade and restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'b3-pricing-upgrade-'));
    const file = join(dir, 'prior.sqlite');
    try {
      const prior = new SqliteRepository(file);
      const { tenant } = await prior.registerUserWithTenant({ email: 'historical@fixture.invalid', password: 'synthetic-password', displayName: 'History', tenantName: 'History' });
      await prior.recordAiAttempt({ tenantId: tenant.id, provider: 'openai', model: 'historical-model', status: 'succeeded', inputTokens: 13, outputTokens: 29, estimatedUsdMicros: 358 });
      // Reconstruct the previous schema only in this disposable synthetic database.
      prior.db.exec('ALTER TABLE ai_attempts DROP COLUMN pricing_json; DELETE FROM schema_migrations WHERE version = 5;');
      const history = prior.db.prepare('SELECT * FROM schema_migrations ORDER BY version').all();
      await prior.close();
      for (let restart = 0; restart < 2; restart++) {
        const upgraded = new SqliteRepository(file);
        try {
          expect(upgraded.db.prepare('SELECT * FROM schema_migrations WHERE version < 5 ORDER BY version').all()).toEqual(history);
          expect(upgraded.db.prepare('SELECT COUNT(*) AS n FROM schema_migrations WHERE version = 5').get()!.n).toBe(1);
          expect(upgraded.db.prepare('SELECT model, input_tokens, output_tokens, estimated_usd_micros, pricing_json FROM ai_attempts').get()).toMatchObject({ model: 'historical-model', input_tokens: 13, output_tokens: 29, estimated_usd_micros: 358, pricing_json: null });
        } finally { await upgraded.close(); }
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
