import { Socket } from 'node:net';
import { syncBuiltinESMExports } from 'node:module';
import { AsyncLocalStorage } from 'node:async_hooks';

// Deny outbound sockets before DNS or transport; HTTP fixture requests use loopback only.
const original = Socket.prototype.connect;
let blocked = 0;
let attempts = 0;
let ingress = 0;
let unexpectedLocal = 0;
let fixtureOrigin;
const harness = new AsyncLocalStorage();
Socket.prototype.connect = function (...args) {
  attempts++;
  const options = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = typeof options === 'object' ? options.host : typeof args[1] === 'string' ? args[1] : undefined;
  const port = typeof options === 'object' ? options.port : options;
  if (!['127.0.0.1', '::1', 'localhost'].includes(host)) {
    blocked++;
    throw new Error('V2 external socket blocked');
  }
  if (fixtureOrigin) {
    const expected = new URL(fixtureOrigin);
    if (harness.getStore() !== fixtureOrigin || host !== expected.hostname || String(port) !== expected.port) {
      unexpectedLocal++;
      throw new Error('V2 unexpected local socket blocked');
    }
    ingress++;
  }
  return Reflect.apply(original, this, args);
};
syncBuiltinESMExports();
export const blockedSockets = () => blocked;
export const socketCounts = () => ({ attempts, ingress, unexpectedLocal, external: blocked });
export const setHarnessOrigin = origin => { fixtureOrigin = origin; };
export const harnessIngress = (origin, task) => harness.run(origin, task);
