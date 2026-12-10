import { Socket } from 'node:net';
import { isMainThread } from 'node:worker_threads';
import { expect, it } from 'vitest';

it.skipIf(process.env.V2_OFFLINE_GUARD !== '1')('blocks external sockets inside the Vitest worker', () => {
  expect(!isMainThread || typeof process.send === 'function').toBe(true);

  // A fake receiver keeps the unguarded path from reaching DNS or transport.
  expect(() => Socket.prototype.connect.call({} as Socket, { host: 'example.invalid', port: 1 }))
    .toThrow(/^V2 external socket blocked$/);
});
