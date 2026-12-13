import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SqliteRepository } from '../src/db/repository.js';
import { openCustomCredential } from '../src/modules/ai/settings.js';

describe('private custom settings', () => {
  let repo: SqliteRepository;
  let tenantId: string;
  let userId: string;
  let memberId: string;
  const keys = { activeVersion: '1', keys: { '1': randomUUID() } };
  const policy = { kind: 'policy', enabled: true, timezone: 'America/Denver', ceilingMicros: 100 } as const;
  const create = { kind: 'create', name: 'One', protocol: 'openai-compatible', baseUrl: 'https://fixture.invalid/v1', apiKey: randomUUID() } as const;
  const call = (action: Parameters<SqliteRepository['customAi']>[0]['action'], actor = userId) =>
    repo.customAi({ tenantId, userId: actor, action }, keys);
  beforeEach(async () => {
    repo = new SqliteRepository();
    const owner = await repo.registerUserWithTenant({ email: 'owner@fixture.invalid', password: randomUUID(), displayName: 'Owner', tenantName: 'Fixture' });
    tenantId = owner.tenant.id;
    userId = owner.user.id;
    const member = await repo.upsertMemberRole({ tenantId, email: 'editor@fixture.invalid', role: 'editor', password: randomUUID() });
    memberId = member.userId;
  });
  afterEach(async () => { vi.useRealTimers(); await repo.close(); });

  it('gates opt-in, isolates configs, pins and consent, and binds each credential field', async () => {
    await expect(call(create)).rejects.toThrow('PERMISSION_DENIED');
    await expect(call(policy, memberId)).rejects.toThrow('PERMISSION_DENIED');
    await call(policy);
    const configRef = String((await call(create)).configRef);
    await call({ ...create, name: 'Two' });
    expect((await call({ kind: 'list' })).rows).toHaveLength(2);
    expect((await call({ kind: 'list' }, memberId)).rows).toEqual([]);
    const ref = { configRef, revision: 1 };
    const context = { ...ref, userId, tenantId, baseUrl: create.baseUrl, protocol: create.protocol };
    const encrypted = String(repo.db.prepare('SELECT encrypted_credential FROM custom_ai_configs WHERE config_ref=?').get(configRef)?.encrypted_credential);
    for (const patch of [{ tenantId: 'other' }, { userId: memberId }, { configRef: 'other' }, { revision: 2 }, { baseUrl: 'https://other.invalid' }, { protocol: 'anthropic-messages' }]) {
      expect(() => openCustomCredential({ ...context, ...patch }, encrypted, keys)).toThrow('LLM_CREDENTIAL_UNAVAILABLE');
    }
    await expect(call({ kind: 'resolve', ...ref }, memberId)).rejects.toThrow('CONFIG_UNAVAILABLE');
    await call({ kind: 'consent', ...ref, category: 'products' });
    await call({ kind: 'pin', ...ref, model: 'fixture', effort: null });
    const edit = { ...create, ...ref, kind: 'edit', name: 'Renamed', apiKey: undefined } as const;
    for (const patch of [{ baseUrl: 'https://other.invalid' }, { protocol: 'anthropic-messages' }]) {
      await expect(call({ ...edit, ...patch })).rejects.toThrow('CREDENTIAL_REENTRY_REQUIRED');
    }
    await call(edit);
    expect((await call({ kind: 'resolve', configRef, revision: 2 })).apiKey).toBe(create.apiKey);
    expect(repo.db.prepare('SELECT * FROM custom_ai_pins').all()).toHaveLength(0);
    expect(repo.db.prepare('SELECT * FROM custom_ai_consents').all()).toHaveLength(1);
    await call({ ...edit, revision: 2, baseUrl: 'https://new.invalid', apiKey: randomUUID() });
    expect(repo.db.prepare('SELECT * FROM custom_ai_consents').all()).toHaveLength(0);
  });

  it('reads policy without writes and limits budget details by role', async () => {
    const read = { kind: 'readPolicy' } as const;
    const changes = () => repo.db.prepare('SELECT total_changes() AS n').get()?.n;
    const before = changes();
    expect(await call(read)).toEqual({ enabled: false, ceilingMicros: null, timezone: null });
    expect(changes()).toBe(before);
    await call(policy);
    const budget = { enabled: true, ceilingMicros: 100, timezone: 'America/Denver' };
    expect(await call(read)).toEqual(budget);
    for (const role of ['admin', 'editor', 'operator', 'merchandiser', 'viewer', 'reviewer'] as const) {
      const member = await repo.upsertMemberRole({ tenantId, email: role+'@fixture.invalid', role, password: randomUUID() });
      const initial = changes();
      if (role === 'viewer' || role === 'reviewer') {
        await expect(call(read, member.userId)).rejects.toThrow('PERMISSION_DENIED');
      } else {
        expect(await call(read, member.userId)).toEqual(role === 'admin' ? budget : { enabled: true, ceilingMicros: null, timezone: null });
      }
      expect(changes()).toBe(initial);
    }
    await expect(call(read, randomUUID())).rejects.toThrow('PERMISSION_DENIED');
  });

  it('lets the config owner inspect and revoke a disabled config', async () => {
    await call(policy);
    const ref = { configRef: String((await call(create, memberId)).configRef), revision: 1 };
    await call({ ...policy, enabled: false });
    const changes = () => repo.db.prepare('SELECT total_changes() AS n').get()?.n;
    const before = changes();
    const settings = await call({ kind: 'settings', ...ref }, memberId);
    expect(settings.hasCredential).toBe(true);
    expect(settings).not.toHaveProperty('apiKey');
    expect(settings).not.toHaveProperty('encrypted_credential');
    expect(JSON.stringify(settings)).not.toContain(create.apiKey);
    for (const action of [create, { ...create, kind: 'edit', ...ref }, { kind: 'resolve', ...ref },
      { kind: 'attempt', ...ref, requested: 'm', inputTokens: null, outputTokens: null },
      { kind: 'beginEdit', ...ref }, { kind: 'cancelEdit', ...ref }, { kind: 'pin', ...ref, model: 'm', effort: null },
      { kind: 'consent', ...ref, category: 'products' }, { kind: 'price', ...ref, model: 'm', input: 0, output: 0 }] as const) {
      await expect(call(action, memberId)).rejects.toThrow('PERMISSION_DENIED');
    }
    expect(changes()).toBe(before);
    await call({ kind: 'revoke', ...ref }, memberId);
    await expect(call({ kind: 'settings', ...ref }, memberId)).rejects.toThrow('CONFIG_UNAVAILABLE');
  });

  it('validates timezone, endpoint and pin effort', async () => {
    await expect(call({ ...policy, timezone: 'Invalid/Zone' })).rejects.toThrow('VALIDATION_FAILED');
    await call(policy);
    const ref = { configRef: String((await call(create)).configRef), revision: 1 };
    for (const action of [create, { ...create, ...ref, kind: 'edit' }] as const) {
      for (const patch of [{ baseUrl: 'http://fixture.invalid/v1' }, { baseUrl: 'malformed' }, { apiKey: null }]) {
        await expect(call({ ...action, ...patch })).rejects.toThrow('VALIDATION_FAILED');
      }
    }
    for (const host of ['localhost', '127.0.0.1', '[::1]']) {
      for (const apiKey of [null, create.apiKey]) {
        expect(await call({ ...create, baseUrl: 'http://'+host+'/v1', apiKey })).toHaveProperty('configRef');
      }
    }
    const pin = { kind: 'pin', ...ref, model: 'model' } as const;
    await expect(call({ ...pin, effort: 'high' })).rejects.toThrow('VALIDATION_FAILED');
    await call({ ...pin, effort: null });
    expect((await call({ kind: 'settings', ...ref })).pin).toMatchObject({ reasoning_effort: null });
  });

  it('round-trips owner settings and retires only revision-changing edits', async () => {
    await call(policy);
    const configRef = String((await call({ ...create, defaultModelId:'default', supportsReasoningEffort:true,
      reasoningEffort:'high', presetModels:['first'] })).configRef);
    const ref = { configRef, revision:1 };
    const edit = { ...create, ...ref, kind:'edit', apiKey:undefined } as const;
    const settings = { ...ref, kind:'settings' } as const;
    await expect(call(settings, memberId)).rejects.toThrow('CONFIG_UNAVAILABLE');
    await call({ ...ref, kind:'pin', model:'selected', effort:'low' });
    await call({ ...ref, kind:'consent', category:'products' });
    await call({ ...ref, kind:'price', model:'default', input:0, output:null });
    expect(await call({ ...edit, presetModels:['second'] })).toEqual(ref);
    const saved = await call(settings);
    expect(saved).toMatchObject({ name:create.name, defaultModelId:'default', supportsReasoningEffort:true,
      reasoningEffort:'high', presetModels:['second'], pin:{model_id:'selected', reasoning_effort:'low'},
      consentCategories:['products'], prices:[{model:'default',inputUsdPerMillion:0,outputUsdPerMillion:null}], hasCredential:true });
    expect(saved).not.toHaveProperty('apiKey');
    expect(saved).not.toHaveProperty('encrypted_credential');
    expect((await call({ ...edit, defaultModelId:'new' })).revision).toBe(2);
    await expect(call(settings)).rejects.toThrow('CONFIG_UNAVAILABLE');
    expect(await call({ ...settings, revision:2 })).toMatchObject({ defaultModelId:'new', pin:null, consentCategories:['products'] });
    expect((await call({ ...edit, revision:2, reasoningEffort:'medium' })).revision).toBe(3);
    expect(await call({ ...settings, revision:3 })).toMatchObject({ reasoningEffort:'medium' });
    await call({ ...edit, revision:3, baseUrl:'https://replacement.invalid', apiKey:create.apiKey });
    expect(await call({ ...settings, revision:4 })).toMatchObject({ prices:[], presetModels:[], consentCategories:[] });
  });

  it('crosses fractional spend thresholds at eight and ten tokens', async () => {
    await call({ ...policy, ceilingMicros:1 });
    const configRef = String((await call(create)).configRef);
    const ref = { configRef, revision:1 };
    await call({ ...ref, kind:'price', model:'fraction', input:0.1, output:0 });
    for (let i=1; i<=11; i++) {
      const result = await call({ ...ref, kind:'attempt', requested:'fraction', returned:'fraction', inputTokens:1, outputTokens:0 });
      expect(result.spendMicros).toBe(0.1);
      const expected = [{ threshold:80, total_usd_micros:0.8 }, { threshold:100, total_usd_micros:1 }].filter(a => i >= a.threshold/10);
      expect((await call({kind:'alerts'})).rows).toMatchObject(expected);
    }
  });

  it('retires pending edits and keyless configs on removal and prevents restoration', async () => {
    await call(policy);
    const configRef = String((await call(create, memberId)).configRef);
    await call({ ...create, baseUrl: 'http://localhost:8080/v1', apiKey: null }, memberId);
    await call({ kind: 'beginEdit', configRef, revision: 1 }, memberId);
    await repo.removeMembership(tenantId,memberId);
    expect(repo.db.prepare('SELECT * FROM custom_ai_configs').all()).toEqual([]);
    expect(repo.db.prepare('SELECT retirement_cause,secondary_cause FROM custom_ai_audit ORDER BY secondary_cause').all()).toEqual([
      { retirement_cause: 'membership_removed', secondary_cause: 'keyless' },
      { retirement_cause: 'membership_removed', secondary_cause: 'non_halting_edit' },
    ]);
    await repo.upsertMemberRole({ tenantId, email: 'editor@fixture.invalid', role: 'editor' });
    await expect(call({ ...create, kind: 'edit', configRef, revision: 1 }, memberId)).rejects.toThrow('CONFIG_UNAVAILABLE');
    const fresh = String((await call(create, memberId)).configRef);
    await call({ kind: 'revoke', configRef: fresh, revision: 1 }, memberId);
    const { rows } = await call({ kind: 'audit' });
    expect(Object.keys((rows as object[])[0]).sort()).toEqual(['audit_ref','config_ref','endpoint_origin','identity_status','requested_id','returned_id']);
    await expect(call({ kind: 'audit' },memberId)).rejects.toThrow('PERMISSION_DENIED');
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.now()+91*86400000));
    await repo.listListingSourceTenants();
    expect(repo.db.prepare('SELECT * FROM custom_ai_audit').all()).toEqual([]);
  });

  it('accounts per user and alerts once per workspace local day, preserving null and zero', async () => {
    await call(policy);
    const configRef = String((await call(create)).configRef);
    const ref = { configRef, revision: 1 };
    const attempt = { kind: 'attempt', ...ref, requested: 'synthetic', returned: 'synthetic', inputTokens: 1, outputTokens: 2 } as const;
    const price = { kind: 'price', ...ref, model: 'synthetic' } as const;
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-02T05:59:00Z'));
    await call({ ...price, input: 10, output: null });
    expect((await call(attempt)).spendMicros).toBeNull();
    await call({ ...price, input: 0, output: 0 });
    expect((await call(attempt)).spendMicros).toBe(0);
    await call({ ...price, input: 10, output: 16 });
    expect((await call(attempt)).spendMicros).toBe(42);
    const secondRef = String((await call(create,memberId)).configRef);
    await call({ ...price, configRef: secondRef, input: 10, output: 16 },memberId);
    await call({ ...attempt, configRef: secondRef },memberId);
    await call(attempt);
    await call(attempt);
    expect((await call({ kind: 'alerts' })).rows).toHaveLength(2);
    expect(repo.db.prepare('SELECT * FROM custom_ai_daily_spend').all()).toHaveLength(2);
    vi.setSystemTime(new Date('2026-07-02T06:00:00Z'));
    await call({ ...attempt, inputTokens: 100 });
    expect((await call({ kind: 'alerts' })).rows).toHaveLength(4);
    expect(repo.db.prepare('SELECT SUM(estimated_usd_micros) AS official FROM ai_attempts').get()?.official).toBe(0);
  });
});
