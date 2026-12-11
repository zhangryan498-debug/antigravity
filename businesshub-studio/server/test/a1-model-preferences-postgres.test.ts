import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ query: vi.fn(), clientQuery: vi.fn(), release: vi.fn(), end: vi.fn() }));
vi.mock('pg', () => ({ default: { Pool: class {
  query = mock.query;
  end = mock.end;
  async connect() { return { query: mock.clientQuery, release: mock.release }; }
} } }));
import { hashPassword, PostgresRepository } from '../src/db/repository.js';

const scope = { tenantId: 'tenant', userId: 'user', provider: 'fixture', region: 'fixture' };
const model = { modelId: 'fixture-model', displayName: 'Remembered label' };
const tenant = { ai_circuit_open: false, daily_budget_usd_micros: 100 };
let repo: PostgresRepository;
beforeEach(async () => {
  vi.clearAllMocks();
  mock.clientQuery.mockImplementation((...args: unknown[]) => mock.query(...args));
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


describe('A1 B1 Role 1 r1 PostgreSQL remediation (mocked client only)', () => {
  it.each(['viewer', 'reviewer'])('reads the default internally without including it in %s generic identity mapping', async role => {
    const configured = { id: 'tenant', name: 'Tenant', slug: 'tenant', status: 'active', daily_budget_usd_micros: 100, ai_circuit_open: false, default_model: 'internal-only-model', created_at: '2026-01-01T00:00:00.000Z', role };
    const user = { id: 'user', email: 'synthetic@example.invalid', display_name: 'Synthetic', password_hash: hashPassword('synthetic-password'), created_at: configured.created_at };
    mock.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM users')) return { rows: [user] };
      if (sql.includes('SELECT s.expires_at')) return { rows: [{ ...configured, expires_at: '2099-01-01', m_role: role, m_status: 'active', u_id: user.id, u_email: user.email, u_name: user.display_name, u_created: user.created_at }] };
      return { rows: [configured] };
    });
    expect(await repo.getTenantDefaultModel('tenant')).toBe('internal-only-model');
    const expected = { id: 'tenant', name: 'Tenant', slug: 'tenant', status: 'active', dailyBudgetUsdMicros: 100, aiCircuitOpen: false, createdAt: configured.created_at };
    expect(await repo.getTenant('tenant')).toEqual(expected);
    const auth = await repo.authenticateUser(user.email, 'synthetic-password');
    expect(auth?.memberships).toEqual([{ tenant: expected, role }]);
    const session = await repo.resolveSession('synthetic-session');
    expect(session?.tenant).toEqual(expected);
    expect(session?.role).toBe(role);
  });

  it('expires only matching sessions and removes membership on one transaction client without deleting session records', async () => {
    await repo.removeMembership('tenant', 'user');
    const calls = mock.clientQuery.mock.calls;
    expect(calls.map(call => call[0])).toEqual([
      'BEGIN',
      'DELETE FROM memberships WHERE tenant_id = $1 AND user_id = $2',
      'UPDATE sessions SET expires_at = $1 WHERE tenant_id = $2 AND user_id = $3 AND expires_at > $1',
      'COMMIT',
    ]);
    expect(calls[1][1]).toEqual(['tenant', 'user']);
    expect(calls[2][1].slice(1)).toEqual(['tenant', 'user']);
    expect(Date.parse(calls[2][1][0])).toBeLessThanOrEqual(Date.now());
    expect(mock.query.mock.calls.map(call => String(call[0])).some(sql => sql.startsWith('DELETE FROM sessions'))).toBe(false);
    expect(mock.release).toHaveBeenCalledOnce();
  });

  it('W1-S9-F02 removes the member’s model preferences via the PostgreSQL cascade', async () => {
    await repo.removeMembership(scope.tenantId, scope.userId);
    expect(mock.clientQuery).toHaveBeenCalledWith(
      'DELETE FROM memberships WHERE tenant_id = $1 AND user_id = $2',
      [scope.tenantId, scope.userId],
    );

    const schema = readFileSync(new URL('../sql/postgres-schema.sql', import.meta.url), 'utf8');
    const preferencesTable = schema.match(/CREATE TABLE IF NOT EXISTS ai_model_preferences \(([\s\S]*?)\r?\n\);/);
    expect(preferencesTable?.[1].split(/\r?\n/).map(line => line.trim())).toContain(
      'FOREIGN KEY (tenant_id, user_id) REFERENCES memberships(tenant_id, user_id) ON DELETE CASCADE',
    );
  });

  it.each(['expiry', 'commit'])('rolls membership/session transaction back on %s failure and releases its client', async step => {
    mock.query.mockImplementation(async (sql: string) => {
      if ((step === 'expiry' && sql.startsWith('UPDATE sessions')) || (step === 'commit' && sql === 'COMMIT')) throw new Error('synthetic failure');
      return { rows: [] };
    });
    await expect(repo.removeMembership('tenant', 'user')).rejects.toThrow('synthetic failure');
    expect(mock.clientQuery.mock.calls[0][0]).toBe('BEGIN');
    expect(mock.clientQuery.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
    expect(mock.release).toHaveBeenCalledOnce();
  });
});
