import { execFileSync } from "node:child_process";

import { fileURLToPath } from "node:url";
import { beforeAll, expect, it } from "vitest";

const testDir = fileURLToPath(new URL("./", import.meta.url));
let v1: Record<string, boolean | number>;
let v2: Record<string, boolean>;

function inspect<Result>(script: string): Result {
  const output = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd: testDir,
    encoding: "utf8",
    env: { ...process.env, NODE_OPTIONS: "" },
  });
  return JSON.parse(output.split("\n").find((line) => line.startsWith("RESULT "))!.slice(7));
}

beforeAll(() => {
  v1 = inspect(`
    import net from 'node:net'; import tls from 'node:tls'; import dns from 'node:dns';
    import dgram from 'node:dgram'; import { createRequire } from 'node:module';
    const original = [net.Socket.prototype.connect, tls.connect, dgram.Socket.prototype.send, dns.lookup, globalThis.fetch];
    let delegated = false; net.Socket.prototype.connect = function () { delegated = true; return this; };
    const require = createRequire(import.meta.url); const guard = require('./v1-egress.cjs');
    let nullThrows = false; try { net.Socket.prototype.connect.call({}, null); } catch (e) { nullThrows = e instanceof TypeError; }
    net.Socket.prototype.connect.call({ once() {} }, { hostname: 'localhost', port: 1 });
    let hostnameReads = 0;
    const options = { get hostname() { hostnameReads++; return '127.0.0.1'; }, port: 1 };
    net.Socket.prototype.connect.call({ once() {} }, options);
    const snapshot = guard.snapshot();
    const after = [net.Socket.prototype.connect, tls.connect, dgram.Socket.prototype.send, dns.lookup, globalThis.fetch];
    console.log('RESULT ' + JSON.stringify({ installed: guard.installed(), nullThrows, delegated, hostnameOnlyDelegations: snapshot.delegatedTransports, hostnameReads, allReplaced: original.every((fn, i) => fn !== after[i]), teardownMissing: !('restore' in guard) }));
  `);
  v2 = inspect(`
    import net from 'node:net'; import dns from 'node:dns'; import dgram from 'node:dgram';
    const original = [net.Socket.prototype.connect, dns.lookup, dgram.Socket.prototype.send];
    await import('./v2-offline-guard.mjs');
    console.log('RESULT ' + JSON.stringify({ socketReplaced: original[0] !== net.Socket.prototype.connect, dnsUnchanged: original[1] === dns.lookup, udpUnchanged: original[2] === dgram.Socket.prototype.send }));
  `);
});

it("V1 process-scoped guard replaces globals and exports no restore operation", () => {
  expect(v1.installed).toBe(true);
  expect(v1.allReplaced).toBe(true);
  expect(v1.teardownMissing).toBe(true);
});

it("V1 delegates localhost hostname-only and throws TypeError for null", () => {
  expect(v1.delegated).toBe(true);
  expect(v1.nullThrows).toBe(true);
});

it("V1 delegates hostname-only options to the stub using its localhost default", () => {
  expect(v1.hostnameOnlyDelegations).toBe(2);
  expect(v1.hostnameReads).toBe(0);
});

it("V2 replaces socket connect", () => {
  expect(v2.socketReplaced).toBe(true);
});

it.fails("W1-S10-F05: V2 must replace DNS lookup", () => {
  expect(v2.dnsUnchanged).toBe(false);
});

it.fails("W1-S10-F05: V2 must replace UDP send", () => {
  expect(v2.udpUnchanged).toBe(false);
});

it("W1-S10-F05: runner enables the worker guard and preloads the parent guard", () => {
  const result = inspect<{ args: string[]; nodeOptions: string; workerGuard?: string }>(`
    import child from 'node:child_process'; import { syncBuiltinESMExports } from 'node:module';
    const calls = []; child.spawnSync = (exe, args, options) => { calls.push({ args, env: options.env }); return { status: 0 }; };
    syncBuiltinESMExports(); await import('./v2-offline-run.mjs');
    const call = calls.find(x => x.args.includes('node_modules/vitest/vitest.mjs'));
    console.log('RESULT ' + JSON.stringify({ args: call.args, nodeOptions: call.env.NODE_OPTIONS || '', workerGuard: call.env.V2_OFFLINE_GUARD }));
  `);
  expect(result.args[0]).toBe("--import");
  expect(result.args[1]).toContain("v2-offline-guard.mjs");
  expect(result.args[2]).toBe("node_modules/vitest/vitest.mjs");
  expect(result.nodeOptions).not.toContain("v2-offline-guard");
  expect(result.workerGuard).toBe("1");
});
