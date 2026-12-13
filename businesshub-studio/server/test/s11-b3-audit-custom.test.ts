import { expect, it, vi } from 'vitest';
import { SqliteRepository } from '../src/db/repository.js';

it('records attempt failure independently of returned identity', async () => {
  const repo = new SqliteRepository();
  try {
    const owner = await repo.registerUserWithTenant({ email: 'owner@audit.invalid', password: 'synthetic-password', displayName: 'Owner', tenantName: 'Audit' });
    const actor = { tenantId: owner.tenant.id, userId: owner.user.id };
    await repo.customAi({ ...actor, action: { kind: 'policy', enabled: true, ceilingMicros: null, timezone: 'UTC' } });
    const created = await repo.customAi({ ...actor, action: { kind: 'create', name: 'Local', protocol: 'openai-compatible', baseUrl: 'http://localhost', apiKey: null } });
    const attempt = { kind: 'attempt', configRef: String(created.configRef), revision: 1, requested: 'requested',
      inputTokens: null, outputTokens: null } as const;
    for (const outcome of [
      { returned: 'returned', status: 'failed', errorCode: 'OUTPUT_SCHEMA_INVALID' },
      { returned: undefined, status: 'succeeded' }, { returned: '  ', status: 'succeeded' },
    ] as const) {
      const result = await repo.customAi({ ...actor, action: { ...attempt, ...outcome } });
      const saved = repo.db.prepare(`SELECT a.status, a.error_code, u.requested_id, u.returned_id, u.identity_status
        FROM ai_attempts a JOIN custom_ai_attempt_refs r ON r.attempt_id=a.id
        JOIN custom_ai_audit u ON u.audit_ref=r.audit_ref WHERE u.audit_ref=?`).get(String(result.auditRef));
      expect(saved).toEqual({ status: 'failed', error_code: 'errorCode' in outcome ? outcome.errorCode : null,
        requested_id: 'requested', returned_id: outcome.returned ?? null,
        identity_status: outcome.returned?.trim() ? 'unverified model identity' : null });
    }
  } finally {
    await repo.close();
  }
});

it('keeps batch history opaque across revisions and audit expiry', async () => {
  const repo = new SqliteRepository();
  try {
    const owner = await repo.registerUserWithTenant({ email: 'owner@audit.invalid', password: 'synthetic-password', displayName: 'Owner', tenantName: 'Audit' });
    const admin = await repo.registerUserWithTenant({ email: 'admin@audit.invalid', password: 'synthetic-password', displayName: 'Admin', tenantName: 'Other' });
    const outsider = await repo.registerUserWithTenant({ email: 'outsider@audit.invalid', password: 'synthetic-password', displayName: 'Outsider', tenantName: 'Outside' });
    await repo.upsertMemberRole({ tenantId: owner.tenant.id, email: admin.user.email, role: 'admin' });
    vi.useFakeTimers();
    await expect(repo.customAi({ tenantId: owner.tenant.id, userId: outsider.user.id, action: { kind: 'readPolicy' } })).rejects.toThrow('PERMISSION_DENIED');
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const tenantId = owner.tenant.id;
    const userId = owner.user.id;
    await repo.customAi({ tenantId, userId, action: { kind: 'policy', enabled: true, ceilingMicros: null, timezone: 'UTC' } });
    const created = await repo.customAi({ tenantId, userId, action: { kind: 'create', name: 'Local', protocol: 'openai-compatible', baseUrl: 'http://localhost:1234/v1', apiKey: null } });
    const configRef = String(created.configRef);
    const batch = 'a'.repeat(32);
    await repo.customAi({ tenantId, userId, action: { kind: 'attempt', configRef, revision: 1, requested: 'requested-one', returned: 'returned-one', inputTokens: null, outputTokens: null, batch: { ref: batch, index: 0 } } });
    const before = repo.db.prepare('SELECT * FROM ai_attempts ORDER BY id').all();
    await repo.customAi({ tenantId, userId, action: { kind: 'edit', configRef, revision: 1, name: 'Local 2', protocol: 'anthropic-messages', baseUrl: 'http://localhost:5678/v1', apiKey: null } });
    expect(repo.db.prepare('SELECT * FROM ai_attempts ORDER BY id').all()).toEqual(before);
    await repo.customAi({ tenantId, userId, action: { kind: 'attempt', configRef, revision: 2, requested: 'requested-two', returned: 'returned-two', inputTokens: null, outputTokens: null, batch: { ref: batch, index: 1 } } });
    const attempts = repo.db.prepare('SELECT * FROM ai_attempts ORDER BY id').all();
    const entries = repo.db.prepare('SELECT * FROM custom_ai_batch_entries ORDER BY item_index').all();
    const refs = repo.db.prepare('SELECT * FROM custom_ai_attempt_refs ORDER BY attempt_id').all();
    expect(attempts).toHaveLength(2);
    expect.soft(attempts.map(row => row.provider).sort()).toEqual(['custom:anthropic-messages', 'custom:openai-compatible']);
    expect.soft(attempts.map(row => row.model)).toEqual(['custom', 'custom']);
    expect(entries).toHaveLength(2);
    expect(new Set(entries.map(row => row.audit_ref)).size).toBe(2);
    expect(JSON.stringify([attempts, entries])).not.toMatch(/requested-one|returned-one|requested-two|returned-two|localhost/);
    const ownerAudit = await repo.customAi({ tenantId, userId, action: { kind: 'audit' } });
    const adminAudit = await repo.customAi({ tenantId, userId: admin.user.id, action: { kind: 'audit' } });
    expect(adminAudit).toEqual(ownerAudit);
    expect(ownerAudit.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ config_ref: configRef, endpoint_origin: 'http://localhost:1234', requested_id: 'requested-one', returned_id: 'returned-one', identity_status: 'unverified model identity' }),
      expect.objectContaining({ config_ref: configRef, endpoint_origin: 'http://localhost:5678', requested_id: 'requested-two', returned_id: 'returned-two', identity_status: 'unverified model identity' }),
    ]));
    await expect(repo.customAi({ tenantId, userId: outsider.user.id, action: { kind: 'audit' } })).rejects.toThrow();
    vi.setSystemTime(new Date('2026-04-01T00:00:00.000Z'));
    expect(repo.db.prepare('SELECT * FROM custom_ai_audit').all()).toHaveLength(2);
    const changes = () => Number(repo.db.prepare('SELECT total_changes() AS n').get()?.n);
    const beforeReads = changes();
    await repo.customAi({ tenantId, userId, action: { kind: 'list' } });
    expect.soft(changes()).toBe(beforeReads);
    await repo.customAi({ tenantId, userId, action: { kind: 'alerts' } });
    expect.soft(changes()).toBe(beforeReads);
    const expiredAudit = await repo.customAi({ tenantId, userId, action: { kind: 'audit' } });
    expect.soft(expiredAudit.rows).toEqual([]);
    expect.soft(JSON.stringify(expiredAudit)).not.toMatch(/localhost|requested-one|returned-one|requested-two|returned-two/);
    expect.soft(changes()).toBe(beforeReads);
    await repo.customAi({ tenantId, userId, action: { kind: 'resolve', configRef, revision: 2 } });
    expect.soft(changes()).toBe(beforeReads);
    expect.soft(repo.db.prepare('SELECT * FROM custom_ai_audit').all()).toHaveLength(2);
    await repo.listListingSourceTenants();
    expect(repo.db.prepare('SELECT * FROM custom_ai_audit').all()).toEqual([]);
    expect(repo.db.prepare('SELECT * FROM ai_attempts ORDER BY id').all()).toEqual(attempts);
    expect(repo.db.prepare('SELECT * FROM custom_ai_batch_entries ORDER BY item_index').all()).toEqual(entries);
    expect(repo.db.prepare('SELECT * FROM custom_ai_attempt_refs ORDER BY attempt_id').all()).toEqual(refs);
  } finally {
    vi.useRealTimers();
    await repo.close();
  }
});
