import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { sqliteMigrations } from '../src/db/migrations.js';
import { SqliteRepository } from '../src/db/repository.js';

const ledgerSql = `CREATE TABLE schema_migrations (
  version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL
)`;

function historyExists(db: DatabaseSync) {
  return Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations'").get());
}

describe('U-A2 startup migration regression on temporary SQLite', () => {
  it('records immutable versions on a fresh database', async () => {
    const repo = new SqliteRepository(':memory:');
    try {
      expect(historyExists(repo.db), 'versioned migration history exists').toBe(true);
      const rows = repo.db.prepare('SELECT version, name, checksum FROM schema_migrations ORDER BY version').all();
      expect(rows.map(row => row.version)).toEqual(sqliteMigrations.map(migration => migration.version));
      for (const row of rows) expect(row.checksum).toMatch(/^[a-f0-9]{64}$/);
    } finally { await repo.close(); }
  });

  it('upgrades a legacy database, preserves synthetic rows and restarts without reapplying versions', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ua2-legacy-'));
    const file = join(dir, 'legacy.sqlite');
    try {
      const legacy = new DatabaseSync(file);
      legacy.exec(readFileSync(new URL('./fixtures/sqlite-v0.sql', import.meta.url), 'utf8'));
      legacy.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)').run('fixture-user', 'legacy@example.invalid', 'Legacy', 'synthetic-unused-hash', '2026-01-01');
      legacy.close();
      let firstHistory: unknown;
      for (let restart = 0; restart < 2; restart++) {
        const repo = new SqliteRepository(file);
        try {
          expect(repo.db.prepare('SELECT email FROM users WHERE id=?').get('fixture-user')?.email).toBe('legacy@example.invalid');
          expect(repo.db.prepare('PRAGMA table_info(suggestions)').all().some(row => row.name === 'previous_status')).toBe(true);
          expect(historyExists(repo.db), 'legacy upgrade records completed versions').toBe(true);
          const history = repo.db.prepare('SELECT * FROM schema_migrations ORDER BY version').all();
          if (restart === 0) firstHistory = history;
          else expect(history).toEqual(firstHistory);
        } finally { await repo.close(); }
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it.each([
    [999, 'future', 'synthetic-future'],
    [1, 'initial', 'synthetic-changed-checksum'],
    [2, 'suggestion-previous-status', 'synthetic-missing-predecessor'],
  ])('refuses unknown, changed or incomplete migration history (version %i)', (version, name, hash) => {
    const dir = mkdtempSync(join(tmpdir(), 'ua2-history-'));
    const file = join(dir, 'history.sqlite');
    try {
      const db = new DatabaseSync(file);
      db.exec(ledgerSql);
      db.prepare('INSERT INTO schema_migrations VALUES (?, ?, ?, ?)').run(version, name, hash, 'synthetic-time');
      db.close();
      let opened: SqliteRepository | undefined;
      try {
        expect(() => { opened = new SqliteRepository(file); }).toThrow(/migration history/i);
      } finally { opened?.db.close(); }
      const inspect = new DatabaseSync(file);
      try {
        expect(inspect.prepare('SELECT version FROM schema_migrations').get()?.version).toBe(version);
        expect(inspect.prepare("SELECT name FROM sqlite_master WHERE name='users'").get()).toBeUndefined();
      } finally { inspect.close(); }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
