// Preloaded only by the offline V1 runner. Loopback supports the existing server suite.
const net = require('node:net');
const tls = require('node:tls');
const dns = require('node:dns');
const dgram = require('node:dgram');
const { syncBuiltinESMExports } = require('node:module');
const counts = { externalAttempts: 0, rejectedAttempts: 0, controlAttempts: 0, controlRejected: 0,
  unexpectedAttempts: 0, delegatedTransports: 0, externalDelegations: 0, externalConnections: 0, loopbackConnections: 0 };
let control = false;
const loopback = host => ['127.0.0.1', '::1', '[::1]', 'localhost'].includes(host);
function rejectExternal() {
  counts.externalAttempts++;
  counts.rejectedAttempts++;
  if (control) { counts.controlAttempts++; counts.controlRejected++; }
  else counts.unexpectedAttempts++;
  throw new Error('V1 external egress blocked');
}
function delegate(host, send) {
  counts.delegatedTransports++;
  // Independent safety floor: even a broken primary gate cannot send a control probe.
  if (!loopback(host)) { counts.externalDelegations++; throw new Error('V1 safety floor refused delegation'); }
  return send();
}
const nativeConnect = net.Socket.prototype.connect;
function guardedConnect(...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = (typeof first === 'object' ? first.host : typeof args[1] === 'string' ? args[1] : 'localhost') || 'localhost';
  if (!loopback(host)) return rejectExternal();
  return delegate(host, () => {
    this.once('connect', () => { if (loopback(host)) counts.loopbackConnections++; else counts.externalConnections++; });
    return nativeConnect.apply(this, args);
  });
}
net.Socket.prototype.connect = guardedConnect;
tls.connect = rejectExternal;
dgram.Socket.prototype.send = rejectExternal;
for (const name of ['resolve', 'resolve4', 'resolve6', 'resolveAny', 'reverse']) {
  if (typeof dns[name] === 'function') dns[name] = rejectExternal;
  if (typeof dns.promises[name] === 'function') dns.promises[name] = rejectExternal;
}
dns.lookup = (host, options, callback) => {
  if (!loopback(host)) return rejectExternal();
  if (typeof options === 'function') { callback = options; options = {}; }
  const address = host === '::1' ? '::1' : '127.0.0.1';
  const family = host === '::1' ? 6 : 4;
  if (options?.all) callback(null, [{ address, family }]);
  else callback(null, address, family);
};
dns.promises.lookup = async (host, options) => {
  if (!loopback(host)) return rejectExternal();
  const record = { address: host === '::1' ? '::1' : '127.0.0.1', family: host === '::1' ? 6 : 4 };
  return options?.all ? [record] : record;
};
const nativeFetch = globalThis.fetch;
function guardedFetch(input, init) {
  const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url);
  if (!loopback(url.hostname)) return rejectExternal();
  return delegate(url.hostname, () => nativeFetch(input, init));
}
globalThis.fetch = guardedFetch;
syncBuiltinESMExports();
module.exports = {
  snapshot: () => ({ ...counts }),
  installed: () => net.Socket.prototype.connect === guardedConnect && globalThis.fetch === guardedFetch,
  controlProbe: fn => { control = true; try { return fn(); } finally { control = false; } },
};
process.on('exit', () => {
  console.log('V1_EGRESS ' + JSON.stringify(counts));
  if (counts.externalDelegations || counts.externalConnections || counts.unexpectedAttempts) process.exitCode = 1;
});
