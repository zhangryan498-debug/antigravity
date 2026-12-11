import type { AddressInfo } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { createBusinessHubServer } from '../src/app.js';
import { hashSessionToken, SqliteRepository } from '../src/db/repository.js';

async function fixture() {
  const repo = new SqliteRepository();
  try {
    const a = await repo.registerUserWithTenant({ email: 'a@example.invalid', password: 'synthetic-password', displayName: 'A', tenantName: 'A' });
    const b = await repo.registerUserWithTenant({ email: 'b@example.invalid', password: 'synthetic-password', displayName: 'B', tenantName: 'B' });
    await repo.upsertMemberRole({ tenantId: a.tenant.id, email: b.user.email, role: 'editor' });
    await repo.upsertMemberRole({ tenantId: b.tenant.id, email: a.user.email, role: 'editor' });
    return { repo, a, b };
  } catch (error) { await repo.close(); throw error; }
}

const model = { modelId: 'synthetic-model', displayName: 'Synthetic remembered model' };

describe('A1 B1 Role 1 r1 remediation (SQLite + real local HTTP, no provider calls)', () => {
  it.each(['viewer', 'reviewer'] as const)('keeps the configured default internal for %s login, available tenants and current user', async role => {
    const { repo, a, b } = await fixture();
    const outbound = vi.fn(async () => { throw new Error('External calls forbidden'); });
    const server = createBusinessHubServer({ repo, appEnv: 'development', providerConfig: {}, fetchImpl: outbound });
    try {
      await repo.upsertMemberRole({ tenantId: a.tenant.id, email: 'member@example.invalid', password: 'synthetic-password', role });
      await repo.upsertMemberRole({ tenantId: b.tenant.id, email: 'member@example.invalid', role });
      const baseline = [await repo.getTenant(a.tenant.id), await repo.getTenant(b.tenant.id)];
      await repo.setTenantDefaultModel(a.tenant.id, model.modelId);
      await repo.setTenantDefaultModel(b.tenant.id, 'synthetic-second-model');
      expect(await repo.getTenantDefaultModel(a.tenant.id)).toBe(model.modelId);
      expect(await repo.getTenantDefaultModel(b.tenant.id)).toBe('synthetic-second-model');
      expect(await repo.getTenant(a.tenant.id)).toEqual(baseline[0]);
      expect(await repo.getTenant(b.tenant.id)).toEqual(baseline[1]);
      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const login = await fetch(base + '/api/v1/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'member@example.invalid', password: 'synthetic-password', tenantId: a.tenant.id }) });
      expect(login.status).toBe(200);
      const body = await login.json();
      expect(body.role).toBe(role);
      expect(body.permissions).not.toContain('ai:generate');
      expect(body.tenant).toEqual(baseline[0]);
      expect(body.availableTenants).toHaveLength(2);
      for (const entry of body.availableTenants) {
        expect(entry.role).toBe(role);
        expect(entry.tenant).toEqual(baseline.find(tenant => tenant?.id === entry.tenant.id));
        expect(Object.keys(entry.tenant).sort()).toEqual(['id', 'name', 'slug', 'status', 'dailyBudgetUsdMicros', 'aiCircuitOpen', 'createdAt'].sort());
      }
      const me = await fetch(base + '/api/v1/auth/me', { headers: { Authorization: `Bearer ${body.token}` } });
      expect(me.status).toBe(200);
      expect((await me.json()).tenant).toEqual(baseline[0]);
      expect(outbound).not.toHaveBeenCalled();
    } finally {
      if (server.listening) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      await repo.close();
    }
  });

  it('retains session records, expires only departing-member sessions and never revives them on rejoin', async () => {
    const { repo, a, b } = await fixture();
    try {
      const scope = { tenantId: a.tenant.id, userId: a.user.id, provider: 'fixture', region: 'fixture' };
      const otherTenant = { ...scope, tenantId: b.tenant.id };
      const otherUser = { ...scope, userId: b.user.id };
      for (const tuple of [scope, { ...scope, region: 'other' }, otherTenant, otherUser]) await repo.acceptAiModelPreference({ ...tuple, model });
      const departed = [await repo.createSession(a.user.id, a.tenant.id), await repo.createSession(a.user.id, a.tenant.id)];
      const alreadyExpired = await repo.createSession(a.user.id, a.tenant.id, -1000);
      const otherTokens = [await repo.createSession(a.user.id, b.tenant.id), await repo.createSession(b.user.id, a.tenant.id)];
      const rows = () => repo.db.prepare('SELECT * FROM sessions ORDER BY token_hash').all();
      const before = rows();
      const read = (token: string) => rows().find(row => row.token_hash === hashSessionToken(token));
      await repo.removeMembership(a.tenant.id, a.user.id);
      expect(rows()).toHaveLength(before.length);
      for (const token of departed) {
        const old = before.find(row => row.token_hash === hashSessionToken(token))!;
        const retained = read(token)!;
        expect({ ...retained, expires_at: old.expires_at }).toEqual(old);
        expect(Date.parse(String(retained.expires_at))).toBeLessThanOrEqual(Date.now());
        expect(await repo.resolveSession(token)).toBeNull();
      }
      for (const token of [...otherTokens, alreadyExpired]) expect(read(token)).toEqual(before.find(row => row.token_hash === hashSessionToken(token)));
      expect(await repo.getAiModelPreference(scope)).toBeNull();
      expect(await repo.getAiModelPreference({ ...scope, region: 'other' })).toBeNull();
      expect(await repo.getAiModelPreference(otherTenant)).toEqual({ ...otherTenant, ...model });
      expect(await repo.getAiModelPreference(otherUser)).toEqual({ ...otherUser, ...model });
      await repo.upsertMemberRole({ tenantId: a.tenant.id, email: a.user.email, role: 'editor' });
      for (const token of [...departed, alreadyExpired]) expect(await repo.resolveSession(token)).toBeNull();
      for (const token of otherTokens) expect(await repo.resolveSession(token)).not.toBeNull();
      const newToken = await repo.createSession(a.user.id, a.tenant.id);
      expect((await repo.resolveSession(newToken))?.role).toBe('editor');
      expect(await repo.getAiModelPreference(scope)).toBeNull();
    } finally { await repo.close(); }
  });

  it('rolls membership, preference cleanup and session expiry back together if expiry fails', async () => {
    const { repo, a } = await fixture();
    try {
      const scope = { tenantId: a.tenant.id, userId: a.user.id, provider: 'fixture', region: 'fixture' };
      await repo.acceptAiModelPreference({ ...scope, model });
      const token = await repo.createSession(a.user.id, a.tenant.id);
      const sessions = repo.db.prepare('SELECT * FROM sessions').all();
      repo.db.exec("CREATE TRIGGER synthetic_expiry_failure BEFORE UPDATE OF expires_at ON sessions BEGIN SELECT RAISE(ABORT, 'synthetic expiry failure'); END;");
      await expect(repo.removeMembership(a.tenant.id, a.user.id)).rejects.toThrow('synthetic expiry failure');
      expect(await repo.getMembership(a.tenant.id, a.user.id)).not.toBeNull();
      expect(await repo.getAiModelPreference(scope)).toEqual({ ...scope, ...model });
      expect(repo.db.prepare('SELECT * FROM sessions').all()).toEqual(sessions);
      expect(await repo.resolveSession(token)).not.toBeNull();
    } finally { await repo.close(); }
  });
});
