import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const patterns = [
  /\bsk-(?:sp-)?[A-Za-z0-9_-]{12,}\b/g,
  /\bAIza[A-Za-z0-9_-]{20,}\b/g,
  /\bv1-ephemeral-[a-f\d]{48}\b/g,
  /\bBearer[ \t]+[A-Za-z0-9_.-]{16,}\b/g,
];
const samples = [
  ['sk', randomBytes(16).toString('hex')].join('-'),
  'AIza' + randomBytes(16).toString('hex'),
  ['v1', 'ephemeral', randomBytes(24).toString('hex')].join('-'),
  ['Bearer', randomBytes(16).toString('hex')].join(' '),
];
for (let i = 0; i < patterns.length; i++) assert.equal([...samples[i].matchAll(patterns[i])].length, 1);
let files = 0;
let hits = 0;
function scan(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) scan(path);
    else if (/\.(?:log|md|json|txt)$/i.test(entry.name)) {
      files++;
      const body = readFileSync(path, 'utf8');
      const count = patterns.reduce((sum, pattern) => sum + [...body.matchAll(pattern)].length, 0);
      hits += count;
      if (count) console.log(JSON.stringify({ file: entry.name, hits: count }));
    }
  }
}
scan(resolve(process.argv[2]));
console.log(`V1_SECRET_SCAN files=${files} hits=${hits} selfChecks=${samples.length}`);
process.exitCode = hits ? 1 : 0;
