import { randomBytes } from 'node:crypto';
import net from 'node:net';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDefaultStudioSeed, providerOutputSchema, TARGET_FIELD_MAX_LENGTH } from '../src/contracts.js';
import { readAiRouteConfiguration } from '../src/modules/ai/configuration.js';
import { AiRequestBudget, LlmSuggestionError, runValidatedSuggestionGeneration, type ProviderEnvConfig } from '../src/modules/ai/providers.js';

const cases = [
  { provider: 'openai', model: 'gpt-4o-mini', region: 'global', url: 'https://api.openai.com/v1/chat/completions', auth: 'authorization' },
  { provider: 'anthropic', model: 'claude-3-5-haiku-latest', region: 'global', url: 'https://api.anthropic.com/v1/messages', auth: 'x-api-key' },
  { provider: 'gemini', model: 'gemini-2.5-flash', region: 'global', url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', auth: 'x-goog-api-key' },
] as const;
type Case = typeof cases[number];
const target = { kind: 'site', field: 'headline' } as const;
const maxChars = TARGET_FIELD_MAX_LENGTH['site.headline'];
const valid = { content: 'Offline contract result', rationale: 'Synthetic merchant facts' };
const protection = createRequire(import.meta.url)('./v1-egress.cjs') as {
  snapshot(): Record<string, number>; installed(): boolean; controlProbe(fn: () => void): void;
};
let baseline: Record<string, number>;
let stubCalls = 0;
let bailianTransports = 0;
beforeAll(() => { expect(protection.installed()).toBe(true); baseline = protection.snapshot(); });
afterAll(() => {
  const current = protection.snapshot();
  const observed = Object.fromEntries(Object.keys(current).map(key => [key, current[key] - baseline[key]]));
  expect(observed).toMatchObject({ externalAttempts: 2, rejectedAttempts: 2, controlAttempts: 2, controlRejected: 2,
    unexpectedAttempts: 0, delegatedTransports: 0, externalDelegations: 0, externalConnections: 0 });
  expect(bailianTransports).toBe(0);
  expect(stubCalls).toBe(45);
  console.log('V1_TARGETED ' + JSON.stringify({ ...observed, stubCalls, bailianTransports }));
});
function config(c: Case): ProviderEnvConfig {
  const route = readAiRouteConfiguration({}).find(r => r.provider === c.provider && r.region === c.region);
  const officialBase = c.provider === 'openai' ? 'https://api.openai.com/v1'
    : c.provider === 'anthropic' ? 'https://api.anthropic.com' : 'https://generativelanguage.googleapis.com/v1beta';
  expect(route?.baseUrl).toBe(officialBase);
  expect(route?.serverModel).toBe(c.model);
  if (!route) throw new Error('Expected production route missing');
  // Only arithmetic is synthetic. No fixture claims verified official pricing.
  return {
    [c.provider + 'ApiKey']: ['v1', 'ephemeral', randomBytes(24).toString('hex')].join('-'),
    [c.provider + 'BaseUrl']: route.baseUrl,
    [c.provider + 'Model']: route.serverModel,
    allowMockFallback: false,
    modelRegion: c.region,
    modelPrice: { provider: c.provider, region: c.region, modelId: c.model,
      inputUsdMicrosPerMillionTokens: 150_000, outputUsdMicrosPerMillionTokens: 600_000,
      evidence: { kind: 'synthetic', reference: 'V1 arithmetic fixture; not official pricing evidence' } },
  };
}
function envelope(c: Case, text = JSON.stringify(valid), identity: unknown = c.model): Record<string, unknown> {
  return c.provider === 'openai' ? { model: identity, choices: [{ message: { content: text } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }
    : c.provider === 'anthropic' ? { model: identity, content: [{ type: 'text', text }], usage: { input_tokens: 10, output_tokens: 5 } }
      : { modelVersion: identity, candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } };
}
async function run(c: Case, response: () => Response | Promise<Response>, cfg = config(c)) {
  let calls = 0;
  const transport: typeof fetch = async (url, init) => {
    calls++; stubCalls++;
    if (new URL(String(url)).hostname.includes('dashscope')) bailianTransports++;
    expect(String(url)).toBe(c.url);
    expect(init?.method).toBe('POST');
    // Boolean assertions keep authentication values out of failure diffs.
    expect(Boolean(new Headers(init?.headers).get(c.auth))).toBe(true);
    const body = JSON.parse(String(init?.body));
    expect(body).not.toHaveProperty('enable_thinking');
    if (c.provider !== 'gemini') expect(body.model).toBe(c.model);
    if (c.provider === 'openai') {
      expect(body.response_format).toEqual({ type: 'json_object' });
      expect(body.max_tokens).toBe(512);
      expect(body.messages.map((m: { content: string }) => m.content).join(' ')).toContain('JSON');
    } else if (c.provider === 'anthropic') {
      expect(new Headers(init?.headers).get('anthropic-version')).toBe('2023-06-01');
      expect(body.system).toContain('JSON');
      expect(body.max_tokens).toBe(512);
      expect(body.messages[0].role).toBe('user');
    } else {
      expect(body.systemInstruction.parts[0].text).toContain('JSON');
      expect(body.generationConfig).toMatchObject({ responseMimeType: 'application/json', maxOutputTokens: 512 });
      expect(body.contents[0].role).toBe('user');
    }
    return response();
  };
  const pending = runValidatedSuggestionGeneration(c.provider, target, createDefaultStudioSeed(), cfg,
    { tenantId: 'v1-offline', requestBudget: new AiRequestBudget(), fetchImpl: transport });
  try { return await pending; }
  finally { expect(calls).toBe(1); expect(protection.snapshot().unexpectedAttempts - baseline.unexpectedAttempts).toBe(0); }
}

describe('V1 production adapters, isolated transport; qualification pending', () => {
  it('blocks native network and default fetch before any connection', () => {
    expect(protection.installed()).toBe(true);
    protection.controlProbe(() => {
      const socket = new net.Socket();
      expect(() => socket.connect(443, 'example.invalid')).toThrow('V1 external egress blocked');
      socket.destroy();
      expect(() => globalThis.fetch('https://example.invalid')).toThrow('V1 external egress blocked');
    });
    const observed = protection.snapshot();
    expect(observed.controlAttempts - baseline.controlAttempts).toBe(2);
    expect(observed.controlRejected - baseline.controlRejected).toBe(2);
    expect(observed.externalDelegations - baseline.externalDelegations).toBe(0);
  });
  it.each(cases)('$provider/$model/$region exact identity, schema, length, usage and synthetic arithmetic', async c => {
    const result = await run(c, () => Response.json(envelope(c)));
    expect(result).toMatchObject({ provider: c.provider, model: c.model, generatedBy: `${c.provider}:${c.model}`,
      output: valid, inputTokens: 10, outputTokens: 5, estimatedUsdMicros: 5 });
    expect(providerOutputSchema.safeParse(result.output).success).toBe(true);
    expect(result.output.content.length).toBeLessThanOrEqual(maxChars);
  });
  const failures = ['401', '403', 'unknown-model-404', '429', '500', '503', 'timeout', 'identity-missing', 'identity-mismatch',
    'outer-json', 'inner-json', 'invalid-schema', 'too-long', 'missing-usage'] as const;
  it.each(cases.flatMap(c => failures.map(failure => ({ ...c, failure }))))('$provider $failure fails explicitly with one attempt and no text', async c => {
    const cfg = config(c);
    cfg.requestTimeoutMs = 5;
    let response: () => Response | Promise<Response> = () => Response.json(envelope(c));
    let code = 'OUTPUT_SCHEMA_INVALID';
    const status = c.failure === 'unknown-model-404' ? 404 : Number(c.failure);
    if (Number.isInteger(status)) { response = () => new Response('upstream denied', { status }); code = 'PROVIDER_HTTP_ERROR'; }
    else if (c.failure === 'timeout') { response = () => new Promise<Response>(() => {}); code = 'PROVIDER_TIMEOUT'; }
    else if (c.failure === 'identity-missing' || c.failure === 'identity-mismatch') {
      const body = envelope(c, JSON.stringify(valid), c.failure === 'identity-missing' ? null : 'different-upstream-model');
      if (c.failure === 'identity-missing') delete body[c.provider === 'gemini' ? 'modelVersion' : 'model'];
      response = () => Response.json(body); code = 'PROVIDER_IDENTITY_INVALID';
    } else if (c.failure === 'outer-json') response = () => new Response('{');
    else if (c.failure === 'inner-json') response = () => Response.json(envelope(c, '{'));
    else if (c.failure === 'invalid-schema') response = () => Response.json(envelope(c, JSON.stringify({ content: 7 })));
    else if (c.failure === 'too-long') response = () => Response.json(envelope(c, JSON.stringify({ ...valid, content: 'x'.repeat(maxChars + 1) })));
    else if (c.failure === 'missing-usage') {
      const body = envelope(c); delete body[c.provider === 'gemini' ? 'usageMetadata' : 'usage'];
      response = () => Response.json(body);
    }
    const error: unknown = await run(c, response, cfg).catch((value: unknown) => value);
    expect(error instanceof LlmSuggestionError).toBe(true);
    expect(error).toMatchObject({ errorCode: code, statusCode: c.failure === 'timeout' ? 504 : 502, attempt: { provider: c.provider, model: c.model } });
    expect(error).not.toHaveProperty('output');
    expect(error).not.toHaveProperty('content');
    expect(JSON.stringify(error).includes(String(cfg[c.provider + 'ApiKey' as keyof ProviderEnvConfig]))).toBe(false);
  });
  it.each(['cn-beijing', 'ap-southeast-1'])('Bailian/%s has no qualified model and sends no request', region => {
    const route = readAiRouteConfiguration({}).find(r => r.provider === 'bailian' && r.region === region);
    expect(route?.eligibleModels).toEqual([]);
    expect(protection.snapshot().unexpectedAttempts - baseline.unexpectedAttempts).toBe(0);
  });
});
