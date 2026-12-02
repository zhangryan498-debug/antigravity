import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn(), end: vi.fn() }));
vi.mock('pg', () => ({ default: { Pool: class {
  query = mock.query;
  end = mock.end;
  async connect() { return { query: mock.query, release: mock.release }; }
} } }));
import { PostgresRepository } from '../src/db/repository.js';

const scope = { tenantId: 'tenant', userId: 'user', provider: 'fixture', region: 'fixture' };
const model = { modelId: 'fixture-model', displayName: 'Remembered label' };
const tenant = { ai_circuit_open: false, daily_budget_usd_micros: 100 };
let repo: PostgresRepository;
beforeEach(async () => {
  vi.clearAllMocks();
  mock.query.mockImplementation(async (sql: string) => {
    if (sql.startsWith('SELECT t.*')) return { rows: [tenant] };
    if (sql.startsWith('SELECT COALESCE')) return { rows: [{ total: 0 }] };
    return { rows: [] };
  });
  repo = await PostgresRepository.connect('synthetic-offline-no-connection');
});
afterEach(async () => { await repo.close(); });

describe('A1 B1 PostgreSQL experimental mocked client (not a database pass)', () => {
  it.each(['single', 'whole batch'])('uses one client and one upsert or reset per %s acceptance', async () => {
    for (const selection of [model, undefined]) {
      mock.query.mockClear();
      await repo.acceptAiModelPreference({ ...scope, model: selection });
      const statements = mock.query.mock.calls.map(call => String(call[0]));
      expect(statements[0]).toBe('BEGIN'); expect(statements.at(-1)).toBe('COMMIT');
      expect(statements.filter(sql => /^(INSERT INTO|DELETE FROM) ai_model_preferences/.test(sql))).toHaveLength(1);
      expect(statements.filter(sql => /^(UPDATE|INSERT INTO|DELETE FROM) tenants/.test(sql))).toHaveLength(0);
      expect(statements.some(sql => sql.includes('FOR UPDATE OF t, m'))).toBe(true);
      const write = mock.query.mock.calls.find(call => /^(INSERT INTO|DELETE FROM) ai_model_preferences/.test(String(call[0])))!;
      expect(write[1]).toEqual(selection ? ['tenant', 'user', 'fixture', 'fixture', model.modelId, model.displayName] : ['tenant', 'user', 'fixture', 'fixture']);
    }
  });
  it.each(['MEMBERSHIP_REQUIRED', 'AI_CIRCUIT_OPEN', 'BUDGET_EXCEEDED'])('rolls back %s before a preference write', async code => {
    mock.query.mockImplementation(async (sql: string) => {
      if (sql.startsWith('SELECT t.*')) return { rows: code === 'MEMBERSHIP_REQUIRED' ? [] : [{ ...tenant, ai_circuit_open: code === 'AI_CIRCUIT_OPEN' }] };
      if (sql.startsWith('SELECT COALESCE')) return { rows: [{ total: 100 }] };
      return { rows: [] };
    });
    await expect(repo.acceptAiModelPreference({ ...scope, model })).rejects.toMatchObject({ code });
    const statements = mock.query.mock.calls.map(call => String(call[0]));
    expect(statements.at(-1)).toBe('ROLLBACK');
    expect(statements.filter(sql => /^(INSERT INTO|DELETE FROM) ai_model_preferences/.test(sql))).toHaveLength(0);
    expect(mock.release).toHaveBeenCalledOnce();
  });
  it('rolls back and releases after a failed commit', async () => {
    mock.query.mockImplementation(async (sql: string) => {
      if (sql === 'COMMIT') throw new Error('synthetic commit failure');
      if (sql.startsWith('SELECT t.*')) return { rows: [tenant] };
      if (sql.startsWith('SELECT COALESCE')) return { rows: [{ total: 0 }] };
      return { rows: [] };
    });
    await expect(repo.acceptAiModelPreference({ ...scope, model })).rejects.toThrow('synthetic commit failure');
    expect(mock.query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK'); expect(mock.release).toHaveBeenCalledOnce();
  });
  it('returns exactly the remembered ID and label, without mutation', async () => {
    mock.query.mockResolvedValue({ rows: [{ model_id: model.modelId, display_name: model.displayName }] });
    expect(await repo.getAiModelPreference(scope)).toEqual({ ...scope, ...model });
    expect(mock.query).toHaveBeenCalledOnce();
    expect(mock.query.mock.calls[0][1]).toEqual(['tenant', 'user', 'fixture', 'fixture']);
  });
});
