import { execFileSync } from 'node:child_process';
import { Socket } from 'node:net';
import { isMainThread } from 'node:worker_threads';
import { expect, it } from 'vitest';

it('characterizes V2 CLI preload inheritance in the actual Vitest worker', () => {
  const mode = isMainThread && typeof process.send === 'function' ? 'forks' : !isMainThread ? 'threads' : 'unknown';
  expect(['forks', 'threads']).toContain(mode);
  if (process.env.B7_EXPECTED_POOL) expect(mode).toBe(process.env.B7_EXPECTED_POOL);
  const probe = () => {
    try { Socket.prototype.connect.call({}, { host: 'example.invalid', port: 1 }); return 'no error'; }
    catch (error) { return (error as Error).message; }
  };
  const negative = execFileSync(process.execPath, ['-e', `try { require('node:net').Socket.prototype.connect.call({}, { host: 'example.invalid', port: 1 }); } catch (e) { console.log(e.message); }`], { encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } }).trim();
  expect(negative).toBe('self._undestroy is not a function');
  const positive = execFileSync(process.execPath, ['--import', './test/v2-offline-guard.mjs', '-e', `try { require('node:net').Socket.prototype.connect.call({}, { host: 'example.invalid', port: 1 }); } catch (e) { console.log(e.message); }`], { encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } }).trim();
  expect(positive).toBe('V2 external socket blocked');
  const result = probe();
  console.log(`B7 worker=${mode} guard=${result}`);
  // Characterize the observed missing preload in both worker pools.
  expect(result).toBe(negative);
});
