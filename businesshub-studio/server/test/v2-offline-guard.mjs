import { Socket } from 'node:net';
import { syncBuiltinESMExports } from 'node:module';

// Deny outbound sockets before DNS or transport; HTTP fixture requests use loopback only.
const original = Socket.prototype.connect;
let blocked = 0;
Socket.prototype.connect = function (...args) {
  const options = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = typeof options === 'object' ? options.host : typeof args[1] === 'string' ? args[1] : undefined;
  if (!['127.0.0.1', '::1', 'localhost'].includes(host)) {
    blocked++;
    throw new Error('V2 external socket blocked');
  }
  return Reflect.apply(original, this, args);
};
syncBuiltinESMExports();
export const blockedSockets = () => blocked;
