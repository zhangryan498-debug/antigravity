import { createHash } from 'node:crypto';
import { closeSync, openSync, readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

export interface SqliteMigration {
  version: number;
  name: string;
  sql: string;
}

export const sqliteMigrations: readonly SqliteMigration[] = [
  { version: 1, name: 'initial', sql: readFileSync(new URL('../../sql/migrations/sqlite/001-initial.sql', import.meta.url), 'utf8') },
  { version: 2, name: 'suggestion-previous-status', sql: readFileSync(new URL('../../sql/migrations/sqlite/002-suggestion-previous-status.sql', import.meta.url), 'utf8') },
  { version: 3, name: 'ai-model-preferences', sql: readFileSync(new URL('../../sql/migrations/sqlite/003-ai-model-preferences.sql', import.meta.url), 'utf8') },
  { version: 4, name: 'tenant-ai-settings', sql: readFileSync(new URL('../../sql/migrations/sqlite/004-tenant-ai-settings.sql', import.meta.url), 'utf8') },
  { version: 5, name: 'ai-attempt-pricing', sql: readFileSync(new URL('../../sql/migrations/sqlite/005-ai-attempt-pricing.sql', import.meta.url), 'utf8') },
  { version: 6, name: 'multi-site-and-site-roles', sql: readFileSync(new URL('../../sql/migrations/sqlite/006-multi-site-and-site-roles.sql', import.meta.url), 'utf8') },
  { version: 7, name: 'site-listing-and-assortment', sql: readFileSync(new URL('../../sql/migrations/sqlite/007-site-listing-and-assortment.sql', import.meta.url), 'utf8') },
  { version: 8, name: 'custom-ai-configs', sql: readFileSync(new URL('../../sql/migrations/sqlite/008-custom-ai-configs.sql', import.meta.url), 'utf8') },
  { version: 9, name: 'custom-ai-alert-acks', sql: readFileSync(new URL('../../sql/migrations/sqlite/009-custom-ai-alert-acks.sql', import.meta.url), 'utf8') },
  { version: 10, name: 'hosted-publishing', sql: readFileSync(new URL('../../sql/migrations/sqlite/010-hosted-publishing.sql', import.meta.url), 'utf8') },
];

function checksum(migration: SqliteMigration) {
  // Git checkout line endings must not change an immutable migration's identity.
  return createHash('sha256').update(`${migration.version}:${migration.name}\n${migration.sql.replace(/\r\n/g, '\n')}`).digest('hex');
}

export function migrateSqlite(db: DatabaseSync, migrations = sqliteMigrations): void {
  for (const [index, migration] of migrations.entries()) {
    if (migration.version !== index + 1) throw new Error('SQLite migrations must be consecutive from version 1');
  }
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL
    )`);
    const applied = db.prepare('SELECT version, name, checksum FROM schema_migrations ORDER BY version').all();
    for (const [index, row] of applied.entries()) {
      const migration = migrations[index];
      if (!migration || row.version !== migration.version || row.name !== migration.name || row.checksum !== checksum(migration)) {
        throw new Error('SQLite migration history is unknown, incomplete or changed; restore a compatible backup');
      }
    }
    for (const migration of migrations.slice(applied.length)) {
      // The baseline already creates this column in new databases; adopt legacy
      // databases without hiding unexpected ALTER TABLE or storage failures.
      const columnExists = migration.version === 2 && migration.name === 'suggestion-previous-status'
        && db.prepare('PRAGMA table_info(suggestions)').all().some(column => column.name === 'previous_status');
      const modelColumnExists = migration.version === 3 && migration.name === 'ai-model-preferences'
        && db.prepare('PRAGMA table_info(tenants)').all().some(column => column.name === 'default_model');
      const pricingColumnExists = migration.version === 5 && migration.name === 'ai-attempt-pricing'
        && db.prepare('PRAGMA table_info(ai_attempts)').all().some(column => column.name === 'pricing_json');
      let sql = migration.sql;
      if (modelColumnExists) sql = sql.replace('ALTER TABLE tenants ADD COLUMN default_model TEXT;', '');
      if (migration.version === 6 && migration.name === 'multi-site-and-site-roles') {
        // SQLite lacks ADD COLUMN IF NOT EXISTS. Adopt each pre-existing column independently.
        sql = sql.replace(/^ALTER TABLE (suggestions|idempotency_keys) ADD COLUMN (\w+) TEXT;$/gm,
          (statement, table: string, name: string) =>
            db.prepare(`PRAGMA table_info(${table})`).all().some(column => column.name === name) ? '' : statement);
      }
      if (!columnExists && !pricingColumnExists) db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)')
        .run(migration.version, migration.name, checksum(migration), new Date().toISOString());
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

// VACUUM INTO creates a consistent standalone snapshot, including WAL content,
// and refuses an existing destination. Restore only with all writers stopped.
export function backupSqlite(db: DatabaseSync, destination: string): void {
  if (!isAbsolute(destination)) throw new Error('SQLite backup requires an absolute filesystem path');
  closeSync(openSync(destination, 'wx', 0o600));
  db.prepare('VACUUM INTO ?').run(destination);
}
