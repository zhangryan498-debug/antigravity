import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { SqliteRepository } from '../src/db/repository.js';

export async function setupCustomFixture(repo: SqliteRepository) {
  const keys = { activeVersion: '1', keys: { '1': randomUUID() } };
  const owner = await repo.registerUserWithTenant({ email: `${randomUUID()}@fixture.invalid`, password: randomUUID(), displayName: 'Owner', tenantName: 'Fixture' });
  const tenantId = owner.tenant.id;
  const userId = owner.user.id;
  const call = (action: Parameters<SqliteRepository['customAi']>[0]['action']) =>
    repo.customAi({ tenantId, userId, action }, keys);
  await call({ kind: 'policy', enabled: true, timezone: 'UTC', ceilingMicros: null });
  const configRef = String((await call({ kind: 'create', name: 'Fixture', protocol: 'openai-compatible', baseUrl: 'https://gateway.example/v1', apiKey: 'synthetic-key' })).configRef);
  const ref = { configRef, revision: 1 };
  await call({ kind: 'consent', ...ref, category: 'products' });
  await call({ kind: 'pin', ...ref, model: 'fixture', effort: null });
  return { tenantId, userId, keys, ref, call };
}

it('sets up a resolvable custom endpoint with consent and a pin', async () => {
  const repo = new SqliteRepository(':memory:');
  try {
    const { call, ref } = await setupCustomFixture(repo);
    expect(await call({ kind: 'resolve', ...ref })).toMatchObject({ revision: 1, apiKey: 'synthetic-key' });
    expect(await call({ kind: 'settings', ...ref })).toMatchObject({ consentCategories: ['products'], pin: { model_id: 'fixture' }, hasCredential: true });
  } finally {
    await repo.close();
  }
});