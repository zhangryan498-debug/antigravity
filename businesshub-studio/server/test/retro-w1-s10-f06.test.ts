import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { Server, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as migrations from '../src/db/migrations.js';
import { PostgresRepository, SqliteRepository } from '../src/db/repository.js';

const query = vi.hoisted(() => vi.fn(async (_sql: string) => {}));
vi.mock('pg', () => ({
  default: {
    Pool: class {
      query = query;
      async end() {}
    },
  },
}));

const schemaPath = fileURLToPath(new URL('../sql/postgres-schema.sql', import.meta.url));
const postgresSchema = readFileSync(schemaPath, 'utf8');

beforeAll(() => {
  const reject = () => { throw new Error('W1-S10-F06 must run without network access'); };
  vi.spyOn(Server.prototype, 'listen').mockImplementation(reject);
  vi.spyOn(Socket.prototype, 'connect').mockImplementation(reject);
  vi.spyOn(globalThis, 'fetch').mockImplementation(reject);
});

afterAll(() => {
  try {
    expect(Server.prototype.listen).not.toHaveBeenCalled();
    expect(Socket.prototype.connect).not.toHaveBeenCalled();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
  }
});

describe('W1-S10-F06 (a) reproduced: a failed SQLite backup leaves a zero-byte file', () => {
  let leftoverBytes: number | undefined;
  let successfulBytes: number;

  beforeAll(() => {
    const dir = mkdtempSync(join(tmpdir(), 'retro-b6-backup-'));
    const db = new DatabaseSync(':memory:');
    try {
      const failed = join(dir, 'failed.sqlite');
      db.exec('BEGIN');
      expect(() => migrations.backupSqlite(db, failed)).toThrow(/cannot VACUUM from within a transaction/i);
      leftoverBytes = readdirSync(dir).includes('failed.sqlite') ? statSync(failed).size : undefined;
      db.exec('ROLLBACK');

      const successful = join(dir, 'successful.sqlite');
      migrations.backupSqlite(db, successful);
      successfulBytes = statSync(successful).size;
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('observes the empty artifact and verifies that a successful backup writes bytes', () => {
    expect(leftoverBytes).toBe(0);
    expect(successfulBytes).toBeGreaterThan(0);
  });

  it.fails('removes the reserved destination when VACUUM INTO fails', () => {
    expect(leftoverBytes).toBeUndefined();
  });
});

it('W1-S10-F06 (b) reproduced as intended: the SQLite startup repository migrates without an automatic backup', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'retro-b6-startup-'));
  const filename = join(dir, 'legacy.sqlite');
  const backup = vi.spyOn(migrations, 'backupSqlite');
  try {
    const legacy = new DatabaseSync(filename);
    try {
      legacy.exec(readFileSync(new URL('./fixtures/sqlite-v0.sql', import.meta.url), 'utf8'));
    } finally {
      legacy.close();
    }

    const repo = new SqliteRepository(filename);
    try {
      expect(repo.db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map(row => row.version))
        .toEqual(migrations.sqliteMigrations.map(migration => migration.version));
      expect(backup).not.toHaveBeenCalled();
    } finally {
      await repo.close();
    }
    expect(readdirSync(dir)).toEqual(['legacy.sqlite']);
  } finally {
    backup.mockRestore();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('W1-S10-F06 (c) reproduced as a schema difference: PostgreSQL JSONB and SQLite TEXT', async () => {
  expect(postgresSchema).toMatch(/ALTER TABLE ai_attempts ADD COLUMN IF NOT EXISTS pricing_json JSONB\s*;/i);
  const repo = new SqliteRepository();
  try {
    expect(repo.db.prepare('PRAGMA table_info(ai_attempts)').all().find(row => row.name === 'pricing_json'))
      .toMatchObject({ type: 'TEXT', notnull: 0 });
  } finally {
    await repo.close();
  }
});

describe('W1-S10-F06 (d) reproduced: PostgreSQL startup reconnects replay trigger DDL', () => {
  const statementsByConnect: string[][] = [];
  const drop = /DROP TRIGGER IF EXISTS clear_inactive_member_model_preferences ON memberships\s*;/i;
  const create = /CREATE TRIGGER clear_inactive_member_model_preferences AFTER UPDATE OF status ON memberships\b/i;

  beforeAll(async () => {
    for (let startup = 0; startup < 2; startup++) {
      const start = query.mock.calls.length;
      const repo = await PostgresRepository.connect('synthetic-offline-no-connection', schemaPath);
      await repo.close();
      statementsByConnect.push(query.mock.calls.slice(start).map(([sql]) => sql));
    }
  });

  it('submits the bundled DROP and CREATE in order on the first connect', () => {
    const [firstConnect] = statementsByConnect;
    expect(firstConnect).toHaveLength(1);
    expect(firstConnect[0]).toBe(postgresSchema);
    expect(postgresSchema).toMatch(drop);
    expect(postgresSchema).toMatch(create);
    expect(postgresSchema.search(drop)).toBeLessThan(postgresSchema.search(create));
  });

  it('skips bootstrap when connect receives no schema path', async () => {
    const count = query.mock.calls.length;
    const repo = await PostgresRepository.connect('synthetic-offline-no-connection');
    await repo.close();
    expect(query).toHaveBeenCalledTimes(count);
  });

  it.fails('avoids resubmitting the trigger DROP and CREATE on a second startup connect', () => {
    const [, secondConnect] = statementsByConnect;
    expect(secondConnect.filter(sql => drop.test(sql) || create.test(sql))).toHaveLength(0);
  });
});
