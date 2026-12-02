import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SqliteRepository, type AiModelPreferenceScope } from '../src/db/repository.js';

const model = { modelId: 'fixture-model', displayName: 'Last known fixture label' };
const newer = { modelId: 'fixture-model-2', displayName: 'Second label' };
const repos: SqliteRepository[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const repo of repos.splice(0)) await repo.close(); });
async function fixture() {
  const repo = new SqliteRepository(); repos.push(repo);
  const a = await repo.registerUserWithTenant({ email: 'a@example.invalid', password: 'synthetic-password', displayName: 'A', tenantName: 'A' });
  const b = await repo.registerUserWithTenant({ email: 'b@example.invalid', password: 'synthetic-password', displayName: 'B', tenantName: 'B' });
  await repo.upsertMemberRole({ tenantId: a.tenant.id, email: b.user.email, role: 'editor' });
  await repo.upsertMemberRole({ tenantId: b.tenant.id, email: a.user.email, role: 'editor' });
  const scope = { tenantId: a.tenant.id, userId: a.user.id, provider: 'fixture-provider', region: 'fixture-region' };
  return { repo, a, b, scope };
}

describe('A1 B1 SQLite acceptance gate (offline)', () => {
  it('upgrades legacy absence, preserves rows and last known labels across restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'a1-b1-')); const path = join(dir, 'legacy.sqlite');
    try {
      const legacy = new DatabaseSync(path);
      legacy.exec(readFileSync(new URL('./fixtures/sqlite-v0.sql', import.meta.url), 'utf8'));
      legacy.exec("INSERT INTO users VALUES ('u', 'legacy@example.invalid', 'Legacy', 'unused', '2026-01-01'); INSERT INTO tenants VALUES ('t','Legacy','legacy','active',2000000,0,'2026-01-01','2026-01-01'); INSERT INTO memberships VALUES ('m','t','u','owner','active','2026-01-01');"); legacy.close();
      const scope = { tenantId: 't', userId: 'u', provider: 'fixture', region: 'fixture' };
      for (let restart = 0; restart < 2; restart++) {
        const repo = new SqliteRepository(path);
        try {
          expect((await repo.getTenant('t'))?.defaultModel).toBeUndefined();
          expect(await repo.getAiModelPreference(scope)).toEqual(restart ? { ...scope, ...model } : null);
          if (!restart) await repo.acceptAiModelPreference({ ...scope, model });
        } finally { await repo.close(); }
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('isolates each dimension, replaces and resets twice, and keeps tenant defaults independent', async () => {
    const { repo, scope, b } = await fixture();
    const others = [{ ...scope, tenantId: b.tenant.id }, { ...scope, userId: b.user.id }, { ...scope, provider: 'other' }, { ...scope, region: 'other' }];
    await repo.setTenantDefaultModel(scope.tenantId, model.modelId);
    for (const tuple of [scope, ...others]) await repo.acceptAiModelPreference({ ...tuple, model });
    await repo.acceptAiModelPreference({ ...scope, model: newer });
    expect(await repo.getAiModelPreference(scope)).toEqual({ ...scope, ...newer });
    for (const tuple of others) expect(await repo.getAiModelPreference(tuple)).toEqual({ ...tuple, ...model });
    await repo.setTenantDefaultModel(scope.tenantId, newer.modelId);
    expect(await repo.getAiModelPreference(others[1])).toEqual({ ...others[1], ...model });
    await repo.acceptAiModelPreference(scope); await repo.acceptAiModelPreference(scope);
    expect(await repo.getAiModelPreference(scope)).toBeNull();
    expect((await repo.getTenant(scope.tenantId))?.defaultModel).toBe(newer.modelId);
    await repo.setTenantDefaultModel(scope.tenantId, undefined);
    expect((await repo.getTenant(scope.tenantId))?.defaultModel).toBeUndefined();
  });

  it.each(['single', 'whole batch'])('writes exactly once at %s acceptance, including an explicit default and absent reset', async () => {
    const { repo, scope } = await fixture(); await repo.setTenantDefaultModel(scope.tenantId, model.modelId);
    const tenant = await repo.getTenant(scope.tenantId);
    const prepare = repo.db.prepare.bind(repo.db); const sql: string[] = [];
    vi.spyOn(repo.db, 'prepare').mockImplementation(statement => { sql.push(statement); return prepare(statement); });
    for (const selection of [model, newer, undefined, undefined]) {
      sql.length = 0;
      await repo.acceptAiModelPreference({ ...scope, model: selection });
      expect(sql.filter(s => /^(INSERT INTO|DELETE FROM) ai_model_preferences/.test(s))).toHaveLength(1);
      expect(sql.filter(s => /^(UPDATE|INSERT INTO|DELETE FROM) tenants/.test(s))).toHaveLength(0);
    }
    expect(await repo.getTenant(scope.tenantId)).toEqual(tenant);
  });

  it('preserves a pin on budget, membership, validation, circuit and commit failure', async () => {
    const { repo, scope } = await fixture(); await repo.acceptAiModelPreference({ ...scope, model });
    await repo.updateTenantBudget(scope.tenantId, { dailyBudgetUsdMicros: 0 });
    await expect(repo.acceptAiModelPreference(scope)).rejects.toMatchObject({ code: 'BUDGET_EXCEEDED' });
    await repo.updateTenantBudget(scope.tenantId, { dailyBudgetUsdMicros: 2000000, aiCircuitOpen: true });
    await expect(repo.acceptAiModelPreference(scope)).rejects.toMatchObject({ code: 'AI_CIRCUIT_OPEN' });
    await repo.updateTenantBudget(scope.tenantId, { aiCircuitOpen: false });
    await expect(repo.acceptAiModelPreference({ ...scope, model: { modelId: '', displayName: 'bad' } })).rejects.toThrow(/Invalid/);
    await expect(repo.acceptAiModelPreference({ ...scope, userId: 'foreign', model })).rejects.toMatchObject({ code: 'MEMBERSHIP_REQUIRED' });
    const exec = repo.db.exec.bind(repo.db);
    const fault = vi.spyOn(repo.db, 'exec').mockImplementation(sql => { if (sql === 'COMMIT') throw new Error('synthetic commit failure'); exec(sql); });
    await expect(repo.acceptAiModelPreference({ ...scope, model: newer })).rejects.toThrow('synthetic commit failure');
    fault.mockRestore();
    expect(await repo.getAiModelPreference(scope)).toEqual({ ...scope, ...model });
  });

  it('cleans only the departed membership on removal or deactivation', async () => {
    const { repo, scope, b } = await fixture();
    const otherTenant = { ...scope, tenantId: b.tenant.id }; const otherUser = { ...scope, userId: b.user.id };
    for (const tuple of [scope, { ...scope, region: 'other' }, otherTenant, otherUser]) await repo.acceptAiModelPreference({ ...tuple, model });
    await repo.removeMembership(scope.tenantId, scope.userId);
    expect(await repo.getAiModelPreference(scope)).toBeNull();
    expect(await repo.getAiModelPreference({ ...scope, region: 'other' })).toBeNull();
    expect(await repo.getAiModelPreference(otherTenant)).not.toBeNull();
    expect(await repo.getAiModelPreference(otherUser)).not.toBeNull();
    repo.db.prepare("UPDATE memberships SET status = 'inactive' WHERE tenant_id = ? AND user_id = ?").run(otherUser.tenantId, otherUser.userId);
    expect(await repo.getAiModelPreference(otherUser)).toBeNull();
    expect(await repo.getAiModelPreference(otherTenant)).not.toBeNull();
  });

  it('keeps the later commit when accepted requests finish their responses in reverse order', async () => {
    const { repo, scope } = await fixture();
    let finishFirst!: () => void; let finishSecond!: () => void;
    const firstResponse = new Promise<void>(resolve => { finishFirst = resolve; });
    const secondResponse = new Promise<void>(resolve => { finishSecond = resolve; });
    async function request(tuple: AiModelPreferenceScope, selection: typeof model | undefined, response: Promise<void>) {
      await repo.acceptAiModelPreference({ ...tuple, model: selection }); await response;
    }
    const first = request(scope, model, firstResponse);
    const second = request(scope, newer, secondResponse);
    finishSecond(); await second;
    expect(await repo.getAiModelPreference(scope)).toEqual({ ...scope, ...newer });
    finishFirst(); await first;
    expect(await repo.getAiModelPreference(scope)).toEqual({ ...scope, ...newer });
    const reset = request(scope, undefined, Promise.resolve()); await reset;
    expect(await repo.getAiModelPreference(scope)).toBeNull();
  });
});

describe('A1 B1 PostgreSQL experimental', () => {
  it.skip('real PostgreSQL execution: no configured isolated local PostgreSQL service or client', () => {});
});
