import { blockedSockets, socketCounts, setHarnessOrigin, harnessIngress } from './v2-offline-guard.mjs';
import { formatWithOptions } from 'node:util';
import { Socket } from 'node:net';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBusinessHubServer } from '../src/app.js';
import { SqliteRepository } from '../src/db/repository.js';
import { readAiStartupConfig } from '../src/startup-config.js';
import { resolveTenantAiCredential } from '../src/modules/ai/settings.js';
import { syntheticPricedModels } from './synthetic-model-prices.js';

const cleanup: Array<() => Promise<void>> = [];
const render = (...args: unknown[]) => formatWithOptions({ depth: null, maxArrayLength: null, maxStringLength: null, customInspect: false, getters: false }, ...args);
function assertNoSecrets(value: unknown, secrets: string[]) {
  expect(secrets.some(secret => render(value).includes(secret)), 'V2 plaintext exposure check').toBe(false);
}
afterEach(async () => {
  try { for (const close of cleanup.splice(0).reverse()) await close(); }
  finally { vi.restoreAllMocks(); }
});
const models = [{ modelId: 'v2-first', displayName: 'V2 first' }, { modelId: 'v2-second', displayName: 'V2 second' }];
const paths = ['/suggestions/generate', '/suggestions/batch-generate'];
const providers = ['openai', 'anthropic', 'gemini'] as const;
const input = (path: string) => ({ model: models[0].modelId, ...(path === paths[0]
  ? { target: { kind: 'site', field: 'headline' } } : { maxProducts: 2, fields: ['description'] }) });

async function fixture(provider: typeof providers[number]) {
  const socketBaseline = blockedSockets();
  const connectionBaseline = socketCounts();
  setHarnessOrigin('http://127.0.0.1:1');
  cleanup.push(async () => { setHarnessOrigin(undefined); });
  const dir = mkdtempSync(join(tmpdir(), 'v2-isolation-'));
  cleanup.push(async () => { rmSync(dir, { recursive: true, force: true }); });
  const dbPath = join(dir, 'v2.sqlite');
  let repo = new SqliteRepository(dbPath);
  const actors = [];
  for (const name of ['ordinary', 'token-plan', 'empty']) {
    const actor = await repo.registerUserWithTenant({ email: `${name}@v2.invalid`, password: 'synthetic-password', displayName: name, tenantName: name });
    actors.push({ ...actor, token: await repo.createSession(actor.user.id, actor.tenant.id), name });
    const workspace = await repo.getWorkspace(actor.tenant.id);
    for (const product of workspace.state.products) product.description = '';
    await repo.saveWorkspace({ tenantId: actor.tenant.id, state: workspace.state, actorId: actor.user.id, eventType: 'fixture', traceId: 'fixture' });
  }
  await repo.upsertMemberRole({ tenantId: actors[0].tenant.id, email: actors[1].user.email, role: 'viewer' });
  const keys = ['sk-' + randomBytes(24).toString('hex'), ['sk', 'sp', randomBytes(24).toString('hex')].join('-')];
  const encryption = randomBytes(32).toString('hex');
  const secrets = [...keys, encryption];
  const captures: string[] = [];
  const assertClean = (value: unknown) => assertNoSecrets(value, secrets);
  const output = console.log.bind(console);
  for (const method of ['log', 'warn', 'error', 'info', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => { captures.push(render(...args)); });
  }
  const startup = readAiStartupConfig({ [provider.toUpperCase() + '_MODEL']: models[0].modelId,
    AI_TENANT_ROUTES: JSON.stringify(Object.fromEntries(actors.map(actor => [actor.tenant.id, { provider, region: 'global' }]))),
    AI_CREDENTIAL_KEYS: JSON.stringify({ '1': encryption }) },
  [{ provider, region: 'global', models: syntheticPricedModels(provider, models) }]);
  const calls: Array<{ owner: number; provider: string; model: string }> = [];
  let denial = 0;
  let transportAttempts = 0;
  const transport: typeof fetch = async (url, init) => {
    transportAttempts++;
    const headers = new Headers(init?.headers);
    const owner = keys.findIndex(key => headers.get(provider === 'openai' ? 'Authorization' : provider === 'anthropic' ? 'x-api-key' : 'x-goog-api-key') === (provider === 'openai' ? `Bearer ${key}` : key));
    expect(owner >= 0).toBe(true);
    const body = JSON.parse(String(init?.body));
    let model;
    try { model = provider === 'gemini' ? decodeURIComponent(String(url).split('/models/')[1].split(':')[0]) : body.model; }
    catch { throw new Error('V2 invalid transport model'); }
    expect(String(url) === (provider === 'openai' ? 'https://api.openai.com/v1/chat/completions' : provider === 'anthropic' ? 'https://api.anthropic.com/v1/messages' : `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`)).toBe(true);
    assertClean(model);
    expect(model).toBe(models[0].modelId);
    calls.push({ owner, provider, model });
    // Deliberately hostile upstream body must never survive into application captures.
    if (denial) return new Response(`upstream credential ${keys[owner]}`, { status: denial });
    const content = JSON.stringify({ content: 'V2 offline result', rationale: 'Synthetic contract fixture' });
    return Response.json(provider === 'anthropic'
      ? { model, content: [{ type: 'text', text: content }], usage: { input_tokens: 10, output_tokens: 5 } }
      : provider === 'gemini'
        ? { modelVersion: model, candidates: [{ content: { parts: [{ text: content }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } }
        : { model, choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
  };
  let origin = '';
  let external = 0;
  const nativeFetch = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    let requestOrigin;
    try { requestOrigin = new URL(String(url)).origin; } catch { external++; throw new Error('V2 invalid fetch URL blocked'); }
    if (requestOrigin !== origin) { external++; throw new Error('V2 external fetch blocked'); }
    return nativeFetch(url, init);
  });
  let server = createBusinessHubServer({ repo, ...startup, fetchImpl: transport, providerConfig: { allowMockFallback: false } });
  const start = async () => {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    setHarnessOrigin(origin);
  };
  const stop = () => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
  await start();
  cleanup.push(async () => { await stop(); await repo.close(); });
  async function request(path: string, body?: unknown, actor = actors[0], tenant = actor.tenant.id, auth = actor.token) {
    const response = await harnessIngress(origin, () => fetch(`${origin}/api/v1/tenants/${tenant}${path}`, {
      method: body === undefined ? 'GET' : path === '/ai/settings' ? 'PATCH' : 'POST',
      headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }));
    const text = await response.text(); assertClean(text);
    captures.push(text); assertClean([...response.headers]);
    return { status: response.status, body: JSON.parse(text) };
  }
  function snapshot() {
    return Object.fromEntries(['tenant_ai_settings', 'ai_model_preferences', 'suggestions', 'ai_attempts', 'audit_logs', 'tenants'].map(table =>
      [table, repo.db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));
  }
  function scan() {
    let rows = 0;
    for (const { name } of repo.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) {
      const data = repo.db.prepare(`SELECT * FROM "${String(name).replaceAll('"', '""')}"`).all();
      rows += data.length; assertClean(data);
    }
    for (const file of readdirSync(dir)) {
      const bytes = readFileSync(join(dir, file));
      expect(secrets.some(secret => bytes.includes(Buffer.from(secret)))).toBe(false);
    }
    captures.forEach(assertClean); assertClean(calls);
    return { scannedRows: rows, scannedCaptures: captures.length, plaintextHits: 0 };
  }
  return { actors, keys, startup, calls, request, snapshot, scan, output, assertClean,
    get transportAttempts() { return transportAttempts; },
    get connections() { const now = socketCounts(); return Object.fromEntries(Object.entries(now).map(([key, value]) => [key, Number(value) - connectionBaseline[key as keyof typeof now]])); },
    get blockedExternalSockets() { return blockedSockets() - socketBaseline; }, get repo() { return repo; }, get external() { return external; }, set denial(value: number) { denial = value; },
    async restart() { await stop(); await repo.close(); repo = new SqliteRepository(dbPath);
      server = createBusinessHubServer({ repo, ...startup, fetchImpl: transport, providerConfig: { allowMockFallback: false } }); await start(); } };
}

describe('V2 real settings, SQLite restart and isolation (external sockets blocked)', () => {
  it('detects structured console markers with non-disclosing failure diagnostics', () => {
    const marker = 'harmless-structured-control-marker';
    const captures: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { captures.push(render(...args)); });
    console.log('control %o', { nested: { value: marker } });
    expect(captures.some(text => text.includes(marker))).toBe(true);
    let diagnostic = '';
    try { assertNoSecrets(captures, [marker]); } catch (error) { diagnostic = render(error); }
    expect(diagnostic.length > 0).toBe(true);
    expect(diagnostic.includes(marker)).toBe(false);
    assertNoSecrets(['harmless clean control'], [marker]);
  });

  it('counts and blocks unexpected local attempts before connecting, including the ingress port', () => {
    const before = socketCounts();
    setHarnessOrigin('http://127.0.0.1:1');
    try {
      expect(() => new Socket().connect({ host: '127.0.0.1', port: 1 })).toThrow('V2 unexpected local socket blocked');
      expect(() => harnessIngress('http://127.0.0.1:1', () => new Socket().connect({ host: '127.0.0.1', port: 2 }))).toThrow('V2 unexpected local socket blocked');
      const after = socketCounts();
      expect(after.attempts - before.attempts).toBe(2);
      expect(after.unexpectedLocal - before.unexpectedLocal).toBe(2);
      expect(after.ingress - before.ingress).toBe(0);
    } finally { setHarnessOrigin(undefined); }
  });

  it('blocks external sockets synchronously before any DNS or network activity', () => {
    const before = blockedSockets();
    expect(() => new Socket().connect({ host: 'egress-probe.invalid', port: 443 })).toThrow('V2 external socket blocked');
    expect(blockedSockets() - before).toBe(1);
  });

  it.each(providers)('%s/global: ordinary and Token Plan shapes have equal offline contracts', async provider => {
    const f = await fixture(provider);
    const lists: unknown[] = [];
    const statuses: number[] = [];
    const ciphertexts: string[] = [];
    const setupListConnections: unknown[] = [];
    for (const [i, actor] of f.actors.slice(0, 2).entries()) {
      const saved = await f.request('/ai/settings', { provider, region: 'global', apiKey: f.keys[i], defaultModel: models[0].modelId }, actor);
      statuses.push(saved.status); expect(saved.status).toBe(200);
      expect(saved.body.credential).toEqual({ configured: true, masked: '********' });
      const row = await f.repo.getTenantAiSettings(actor.tenant.id);
      expect(row?.encryptedCredential.startsWith('v2:1:')).toBe(true);
      expect(row?.encryptedCredential === f.keys[i]).toBe(false); f.assertClean(row);
      ciphertexts.push(row!.encryptedCredential);
      lists.push((await f.request('/ai/models', undefined, actor)).body.eligibleModels);
      expect(f.transportAttempts).toBe(0); expect(f.external).toBe(0);
      expect(f.connections.unexpectedLocal).toBe(0); expect(f.connections.external).toBe(0);
      setupListConnections.push({ shape: actor.name, ...f.connections, transportAttempts: f.transportAttempts });
    }
    expect(statuses).toEqual([200, 200]); expect(lists).toEqual([models, models]);
    expect(f.calls.length).toBe(0); expect(f.external).toBe(0); expect(f.blockedExternalSockets).toBe(0);
    await f.restart();
    for (const [i, actor] of f.actors.slice(0, 2).entries()) {
      const read = await f.request('/ai/settings', undefined, actor);
      expect(read.status).toBe(200); expect(read.body.credential).toEqual({ configured: true, masked: '********' });
      expect(read.body.eligibleModels).toEqual(models);
      expect((await f.repo.getTenantAiSettings(actor.tenant.id))?.encryptedCredential === ciphertexts[i]).toBe(true);
      const resolved = await resolveTenantAiCredential(f.repo, actor.tenant.id, f.startup.aiCredentialKeys, f.startup.aiConfiguredRoutes!);
      expect(resolved?.apiKey === f.keys[i]).toBe(true);
      expect(resolved?.provider).toBe(provider); expect(resolved?.region).toBe('global');
    }
    const empty = f.actors[2];
    expect((await resolveTenantAiCredential(f.repo, empty.tenant.id, f.startup.aiCredentialKeys, f.startup.aiConfiguredRoutes!)) === undefined).toBe(true);
    expect((await f.request('/ai/settings', undefined, empty)).body.credential).toEqual({ configured: false, masked: null });
    expect(f.calls.length).toBe(0); expect(f.external).toBe(0); expect(f.blockedExternalSockets).toBe(0);
    expect(f.transportAttempts).toBe(0); expect(f.connections.unexpectedLocal).toBe(0);
    const before = f.snapshot();
    for (const [i, actor] of f.actors.slice(0, 2).entries()) {
      const patch = { provider, region: 'global', apiKey: f.keys[i], defaultModel: null };
      const target = i === 0 ? f.actors[1] : empty;
      for (const path of ['/ai/settings', '/ai/models']) expect((await f.request(path, undefined, actor, target.tenant.id)).status).toBe(403);
      expect((await f.request('/ai/settings', patch, actor, target.tenant.id)).status).toBe(403);
      expect((await f.request('/ai/settings', patch, actor, actor.tenant.id, 'invalid-session')).status).toBe(401);
      for (const path of paths) expect((await f.request(path, input(path), actor, target.tenant.id)).status).toBe(403);
    }
    expect((await f.request('/ai/settings', { defaultModel: null }, f.actors[1], f.actors[0].tenant.id)).status).toBe(403);
    expect(JSON.stringify(f.snapshot()) === JSON.stringify(before)).toBe(true);
    expect(f.repo.db.prepare('SELECT COUNT(*) AS n FROM tenant_ai_settings').get()!.n).toBe(2);
    expect((await f.repo.getTenantAiSettings(empty.tenant.id)) === null).toBe(true);
    expect(f.calls.length).toBe(0);
    for (const [i, actor] of f.actors.slice(0, 2).entries()) {
      for (const path of paths) {
        const startCalls = f.calls.length;
        const result = await f.request(path, input(path), actor); expect(result.status).toBe(201);
        const suggestions = path === paths[0] ? [result.body.suggestion] : result.body.suggestions;
        expect(suggestions).toHaveLength(path === paths[0] ? 1 : 2);
        expect(suggestions.every((s: { content: string; generatedBy: string }) => s.content === 'V2 offline result' && s.generatedBy === `${provider}:${models[0].modelId}`)).toBe(true);
        expect(f.calls.slice(startCalls)).toEqual(Array.from({ length: suggestions.length }, () => ({ owner: i, provider, model: models[0].modelId })));
      }
      for (const denial of [401, 403]) for (const path of paths) {
        f.denial = denial;
        const startCalls = f.calls.length;
        const suggestionCount = f.repo.db.prepare('SELECT COUNT(*) AS n FROM suggestions').get()!.n;
        const result = await f.request(path, input(path), actor);
        expect(result.status).toBe(502); expect(result.body.error.code).toBe('PROVIDER_HTTP_ERROR');
        expect(result.body.suggestion).toBeUndefined(); expect(result.body.suggestions).toBeUndefined();
        expect(f.repo.db.prepare('SELECT COUNT(*) AS n FROM suggestions').get()!.n).toBe(suggestionCount);
        expect(f.calls.slice(startCalls)).toEqual([{ owner: i, provider, model: models[0].modelId }]);
      }
      f.denial = 0;
    }
    expect(f.external).toBe(0); expect(f.blockedExternalSockets).toBe(0);
    expect(f.connections.unexpectedLocal).toBe(0); expect(f.connections.ingress > 0).toBe(true);
    expect(f.calls).toHaveLength(14);
    for (const [i, actor] of f.actors.slice(0, 2).entries()) expect((await f.repo.getTenantAiSettings(actor.tenant.id))?.encryptedCredential === ciphertexts[i]).toBe(true);
    const scan = f.scan();
    f.output('V2_CASE ' + JSON.stringify({ provider, region: 'global', eligibleModels: models.map(m => m.modelId), generatedModel: models[0].modelId, shapes: ['ordinary', 'token-plan'], saveStatuses: statuses,
      setupListAttempts: setupListConnections, connections: f.connections, transportAttempts: f.transportAttempts, unauthorizedNewRows: 0, unauthorizedStateUnchanged: true, successfulSingle: 2, successfulBatch: 2,
      sanitizedDenials: 8, stubCalls: f.calls.length, externalCalls: f.external, blockedExternalSockets: f.blockedExternalSockets, substituteAttempts: 0, ...scan }));
  });
});
