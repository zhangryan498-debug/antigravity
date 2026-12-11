import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const projectUrl = new URL('../../../../../../', import.meta.url);
const project = fileURLToPath(projectUrl);
const providerPath = 'server/src/modules/ai/providers.ts';
const fixture = readFileSync(new URL('server/test/v1-adapter-contract.test.ts', projectUrl), 'utf8');
assert.match(fixture, /prompt_tokens: 10, completion_tokens: 5/);
assert.match(fixture, /input_tokens: 10, output_tokens: 5/);
assert.match(fixture, /promptTokenCount: 10, candidatesTokenCount: 5/);
const round = (input, output, inRate, outRate) =>
  Number((BigInt(input) * BigInt(inRate) + BigInt(output) * BigInt(outRate) + 500000n) / 1000000n);
assert.equal(round(10, 5, 150000, 600000), 5);
assert.equal(round(10, 5, 300000, 2500000), 16);
// Historical Haiku 3.5 family rates; this does not establish an alias mapping.
assert.equal(round(10, 5, 800000, 4000000), 28);
assert.equal(10n * 800000n + 5n * 4000000n, 28000000n);
assert.equal(round(1, 1, 250000, 250000), 1);
assert.equal(round(1, 1, 200000, 200000), 0);
assert.equal(10n * 150000n + 5n * 600000n, 4500000n);
assert.equal(10n * 300000n + 5n * 2500000n, 15500000n);
assert.equal(Math.max(1, Math.round(25 / 1000 * 500)), 13);
assert.equal(Math.max(1, Math.round(25 / 1000 * 800)), 20);
assert.equal(Math.max(1, Math.round(25 / 1000 * 350)), 9);
const git = (...args) => execFileSync('git', args, { cwd: project, encoding: 'utf8', windowsHide: true }).trim();
for (const path of [providerPath, 'server/src/modules/ai/configuration.ts', 'server/src/modules/ai/acceptance.ts', 'server/src/app.ts', 'server/src/index.ts', 'server/src/startup-config.ts']) {
  const relative = `businesshub-studio/${path}`;
  assert.equal(git('rev-parse', `473428f:${relative}`), git('rev-parse', `21114bf:${relative}`));
  assert.equal(git('rev-parse', `21114bf:${relative}`), git('hash-object', path));
}
assert.match(readFileSync(new URL('server/src/modules/ai/configuration.ts', projectUrl), 'utf8'), /const qualifiedModels: readonly QualifiedModelList\[\] = \[\]/);
console.log('V1_S2_ARITHMETIC PASS: usage=10/5; OpenAI=4.5 -> 5 micros; Gemini replacement=15.5 -> 16 micros; Anthropic historical family=28 micros (alias unqualified); legacy=13/20/9; source blobs unchanged');
