import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire, isBuiltin } from 'node:module';
import { describe, expect, it } from "vitest";
import ts from "typescript";

// Partial P2: detect direct process-module imports without flagging unrelated exec methods.
function directProcessImports(source: string): string[] {
  const file = ts.createSourceFile("fixture.ts", source, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  function visit(node: ts.Node): void {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier) && /^(node:)?child_process$/.test(node.moduleSpecifier.text)) {
      found.push(node.moduleSpecifier.text);
    }
    if (ts.isCallExpression(node) && node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0]) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) && node.expression.text === "require")) &&
        /^(node:)?child_process$/.test(node.arguments[0].text)) {
      found.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return found;
}

describe("P2 direct process import controls (partial)", () => {
  it("detects imports, re-exports and literal dynamic loads", () => {
    for (const source of [
      'import { spawn as run } from "node:child_process"',
      'export * from "child_process"',
      'const cp = require("child_process")',
      'const cp = import("node:child_process")',
    ]) expect(directProcessImports(source)).toHaveLength(1);
  });

  it("permits benign RegExp and SQLite exec calls", () => {
    expect(directProcessImports('/x/.exec(value); db.exec("BEGIN"); this.db.exec("COMMIT");')).toEqual([]);
  });
});

// Partial P2 graph: local static imports and literal loads are followed transitively.
// Runtime package imports recorded at 021a2a814d9443b986e2beaa2affa28dc043a710.
const baselinePackages = new Set([
  'app.ts:zod', 'contracts.ts:zod', 'db/repository.ts:pg',
  'modules/ai/configuration.ts:zod', 'modules/ai/settings.ts:zod',
]);
function processGraph(files: Record<string, string>, entry: string): string[] {
  const visited = new Set<string>();
  const violations: string[] = [];
  function scan(name: string): void {
    if (visited.has(name)) return;
    visited.add(name);
    const source = files[name];
    if (source === undefined) { violations.push(`unresolved:${name}`); return; }
    const ast = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true);
    const host = ts.createCompilerHost({ noLib: true, noResolve: true });
    host.getSourceFile = fileName => fileName === name ? ast : undefined;
    host.fileExists = fileName => fileName === name;
    host.readFile = () => undefined;
    const checker = ts.createProgram([name], { noLib: true, noResolve: true }, host).getTypeChecker();
    const loaders = new Set<ts.Symbol>();
    const makers = new Set<ts.Symbol>();
    const moduleNamespaces = new Set<ts.Symbol>();
    const processes = new Set<ts.Symbol>();
    const dangerous = new Set(['kill', 'dlopen', 'getBuiltinModule']);
    const sym = (id: ts.Identifier): ts.Symbol | undefined => ts.isShorthandPropertyAssignment(id.parent) ? checker.getShorthandAssignmentValueSymbol(id.parent) : checker.getSymbolAtLocation(id);
    const globalName = (n: ts.Node, text: string): boolean => ts.isIdentifier(n) && n.text === text && !sym(n);
    const bound = (n: ts.Node, set: Set<ts.Symbol>): boolean => ts.isIdentifier(n) && !!sym(n) && set.has(sym(n)!);
    const isMaker = (n: ts.Node): boolean => bound(n, makers) || (ts.isPropertyAccessExpression(n) && bound(n.expression, moduleNamespaces) && n.name.text === 'createRequire') || (ts.isElementAccessExpression(n) && bound(n.expression, moduleNamespaces) && ts.isStringLiteral(n.argumentExpression) && n.argumentExpression.text === 'createRequire');
    const isProcess = (n: ts.Node): boolean => globalName(n, 'process') || bound(n, processes);
    function bind(n: ts.Node): void {
      if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) {
        const spec = n.moduleSpecifier.text.replace(/^node:/, '');
        const clause = n.importClause;
        if (!clause?.isTypeOnly && spec === 'process' && clause?.name && sym(clause.name)) processes.add(sym(clause.name)!);
        if (!clause?.isTypeOnly && spec === 'module' && clause?.namedBindings && ts.isNamespaceImport(clause.namedBindings) && sym(clause.namedBindings.name)) moduleNamespaces.add(sym(clause.namedBindings.name)!);
        if (spec === 'module' && clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
          for (const el of clause.namedBindings.elements) if (!el.isTypeOnly && (el.propertyName ?? el.name).text === 'createRequire' && sym(el.name)) makers.add(sym(el.name)!);
        }
      }
      if (ts.isVariableDeclaration(n) && n.initializer && ts.isIdentifier(n.name)) {
        const id = sym(n.name);
        if (id && (globalName(n.initializer, 'require') || bound(n.initializer, loaders) || (ts.isCallExpression(n.initializer) && isMaker(n.initializer.expression)))) loaders.add(id);
        if (id && isProcess(n.initializer)) processes.add(id);
        if (id && bound(n.initializer, moduleNamespaces)) moduleNamespaces.add(id);
        if (id && isMaker(n.initializer)) makers.add(id);
      }
      ts.forEachChild(n, bind);
    }
    let previous = -1;
    while (previous !== loaders.size + makers.size + processes.size + moduleNamespaces.size) {
      previous = loaders.size + makers.size + processes.size + moduleNamespaces.size;
      bind(ast);
    }
    function dependency(specifier: string): void {
      if (/^(node:)?(?:child_process|module)$/.test(specifier) || /(^|\/)local-worker(?:\.[^/]+)?(\/|$)/.test(specifier)) {
        violations.push(`${name}:${specifier}`);
      } else if (specifier.startsWith('.')) {
        const base = path.posix.normalize(path.posix.join(path.posix.dirname(name), specifier)).replace(/\.(js|mjs|cjs)$/, '');
        const resolved = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find(candidate => candidate in files);
        if (resolved) scan(resolved);
        else violations.push(`unresolved:${base}`);
      } else if (!isBuiltin(specifier)) {
        try {
          createRequire(path.resolve(process.cwd(), 'src', name)).resolve(specifier);
          if (!baselinePackages.has(`${name}:${specifier}`)) violations.push(`new package:${name}:${specifier}`);
        } catch {
          violations.push(`unresolved package:${name}:${specifier}`);
        }
      }
    }
    function visit(node: ts.Node): void {
      if (ts.isIdentifier(node) && globalName(node, 'require') && !(ts.isCallExpression(node.parent) && node.parent.expression === node && node.parent.arguments.length === 1 && ts.isStringLiteral(node.parent.arguments[0]))) violations.push(name + ':global require value');
      const capability = (n: ts.Node): boolean => globalName(n, 'require') || bound(n, loaders) || isMaker(n) || bound(n, moduleNamespaces);
      if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
        if (node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && /^(node:)?module$/.test(node.moduleSpecifier.text)) violations.push(name + ':exported loader capability');
        if (!node.moduleSpecifier && node.exportClause && ts.isNamedExports(node.exportClause))
          for (const el of node.exportClause.elements) if (!el.isTypeOnly && capability(el.propertyName ?? el.name)) violations.push(name + ':exported loader capability');
      }
      if (ts.isVariableStatement(node) && node.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword))
        for (const declaration of node.declarationList.declarations) if (ts.isIdentifier(declaration.name) && capability(declaration.name)) violations.push(name + ':exported loader capability');
      if (ts.isExportAssignment(node) && capability(node.expression)) violations.push(name + ':exported loader capability');
      if (ts.isElementAccessExpression(node) && bound(node.expression, moduleNamespaces) && !ts.isStringLiteral(node.argumentExpression)) violations.push(name + ':computed module access');
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier &&
          ts.isStringLiteral(node.moduleSpecifier) && !(ts.isImportDeclaration(node) && node.importClause?.isTypeOnly) &&
          !(ts.isExportDeclaration(node) && node.isTypeOnly)) dependency(node.moduleSpecifier.text);
      if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (globalName(node.expression, 'require') || bound(node.expression, loaders)))) {
        if (node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0])) dependency(node.arguments[0].text);
        else violations.push(`${name}:computed load`);
      }
      if (ts.isPropertyAccessExpression(node) && isProcess(node.expression) && dangerous.has(node.name.text)) violations.push(`${name}:process.${node.name.text}`);
      if (ts.isElementAccessExpression(node) && isProcess(node.expression) && ts.isStringLiteral(node.argumentExpression) && dangerous.has(node.argumentExpression.text)) violations.push(`${name}:process.${node.argumentExpression.text}`);
      if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer && isProcess(node.initializer)) {
        for (const el of node.name.elements) {
          const key = el.propertyName ?? el.name;
          if (ts.isIdentifier(key) && dangerous.has(key.text)) violations.push(`${name}:process.${key.text}`);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }
  scan(entry);
  return violations;
}

describe('P2 local dependency graph (partial)', () => {
  it('finds indirect reexports and aliased process calls', () => {
    const files = {
      'src/index.ts': 'import { run as go } from "./middle.js"; go();',
      'src/middle.ts': 'export { spawn as run } from "./leaf.js";',
      'src/leaf.ts': 'export { spawn } from "node:child_process";',
    };
    expect(processGraph(files, 'src/index.ts')).toContain('src/leaf.ts:node:child_process');
    expect(processGraph({ 'src/index.ts': 'import("./worker.js")', 'src/worker.ts': 'require("child_process").exec("x")' }, 'src/index.ts')).toContain('src/worker.ts:child_process');
  });

  it('reports unresolved and computed loads', () => {
    expect(processGraph({ 'src/index.ts': 'import "node:crypto"' }, 'src/index.ts')).toEqual([]);
    expect(processGraph({ 'src/index.ts': 'import "./local-worker.js"' }, 'src/index.ts')).toEqual(['src/index.ts:./local-worker.js']);
    expect(processGraph({ 'src/index.ts': 'import "./missing.js"' }, 'src/index.ts')).toEqual(['unresolved:src/missing']);
    expect(processGraph({ 'src/index.ts': 'import "unknown-package"' }, 'src/index.ts')).toEqual(['unresolved package:src/index.ts:unknown-package']);
    expect(processGraph({ 'src/index.ts': 'import "zod"' }, 'src/index.ts')).toEqual(['new package:src/index.ts:zod']);
    expect(processGraph({ 'src/index.ts': 'import(name)' }, 'src/index.ts')).toEqual(['src/index.ts:computed load']);
  });

  it('scans actual server source', () => {
    const root = path.resolve(process.cwd(), 'src');
    const files: Record<string, string> = {};
    function collect(dir: string): void {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const absolute = path.join(dir, entry.name);
        if (entry.isDirectory()) collect(absolute);
        else if (/\.tsx?$/.test(entry.name)) files[path.relative(root, absolute).split(path.sep).join('/')] = fs.readFileSync(absolute, 'utf8');
      }
    }
    collect(root);
    const all = Object.keys(files);
    expect(all.length).toBeGreaterThan(0);
    const violations = all.flatMap(file => processGraph(files, file));
    expect(violations).toEqual([]);
  }, 30_000);

  it('checks real benign exec controls independently', () => {
    const read = (name: string): string => fs.readFileSync(path.resolve(process.cwd(), 'src', name), 'utf8');
    expect(read('app.ts')).toMatch(/\/\.exec\(/);
    expect(read('modules/workspace/permissions.ts')).toMatch(/\/\.exec\(/);
    expect(read('db/migrations.ts')).toMatch(/\bdb\.exec\(/);
    expect(read('db/repository.ts')).toMatch(/this\.db\.exec\(/);
  });
});


describe('P2 cross-module loader controls', () => {
  it('rejects exported capabilities and computed namespace access', () => {
    for (const leaf of [
      'export { createRequire as maker } from "node:module"',
      'import { createRequire as make } from "node:module"; export { make as maker }',
      'import * as m from "node:module"; export { m as maker }',
      'import { createRequire } from "node:module"; export const load = createRequire(import.meta.url)',
      'import * as m from "node:module"; const key = "createRequire"; m[key](import.meta.url)',
    ]) expect(processGraph({ 'index.ts': 'import * as x from "./leaf.js"; x.maker', 'leaf.ts': leaf }, 'index.ts'), leaf).not.toEqual([]);
    expect(processGraph({ 'index.ts': 'export { value as renamed } from "./leaf.js"', 'leaf.ts': 'export const value = 1' }, 'index.ts')).toEqual([]);
  });
});

describe('P2 source loader escape controls', () => {
  it('rejects cross-file escapes and module loaders', () => {
    for (const source of ['export function get() { return require; }', 'export const box = { require };', 'export const x = consume(require);', 'import maker from "node:module"; export const x = maker.createRequire(import.meta.url);', 'import "module";', 'export * from "node:module";', 'const m = require("module");', 'const m = import("node:module");']) {
      expect(processGraph({ 'index.ts': 'import "./escape.js"', 'escape.ts': source }, 'index.ts').length).toBeGreaterThan(0);
    }
  });
  it('permits locally shadowed values across files', () => {
    for (const source of ['export function get(require: unknown) { return require; }', 'export function box(require: unknown) { return { require }; }', 'export function pass(require: unknown) { return consume(require); }']) {
      expect(processGraph({ 'index.ts': 'import "./safe.js"', 'safe.ts': source }, 'index.ts')).toEqual([]);
    }
  });
});
describe('P2 binding controls', () => {
  it('follows long alias chains and namespace makers', () => {
    for (const source of [
      'const a = b; const b = c; const c = d; const d = e; const e = require; a("child_process")',
      'import * as m from "node:module"; const make = m["createRequire"]; const load = make(import.meta.url); load("child_process")',
      'import * as m from "node:module"; const load = m.createRequire(import.meta.url); load("child_process")',
      'const p = process; p["kill"](1)',
    ]) expect(processGraph({ 'index.ts': source }, 'index.ts'), source).not.toEqual([]);
  });
  it('rejects aliased loaders and process launch references', () => {
    for (const source of [
      'const load = require; load("child_process")',
      'import { createRequire as make } from "node:module"; const load = make(import.meta.url); load("node:child_process")',
      'import process from "node:process"; const run = process.getBuiltinModule; run("child_process")',
      'const { dlopen: run } = process; run(module, "x")',
      'const kill = process.kill; kill(1)',
    ]) expect(processGraph({ 'index.ts': source }, 'index.ts'), source).not.toEqual([]);
  });

  it('permits shadowed and benign names', () => {
    expect(processGraph({ 'index.ts': 'function f(require: (x: string) => void, process: { kill(): void }) { require("safe"); process.kill(); } const exec = /x/.exec; db.exec("BEGIN")' }, 'index.ts')).toEqual([]);
  });
});
import { afterAll, vi } from 'vitest';

// Install before any subject imports; never delegate to the native operation.
const p6 = await vi.hoisted(async () => {
  const { createRequire, syncBuiltinESMExports } = await import('node:module');
  const require = createRequire(import.meta.url);
  const attempts: string[] = [];
  const installed = new Map<string, () => boolean>();
  const blocked = (name: string) => function () { attempts.push(name); throw new Error(`P6 blocked: ${name}`); };
  const originals: Array<() => void> = [];
  const guard = (object: Record<string, any>, name: string, label = name) => {
    if (typeof object[name] !== 'function') return;
    const original = object[name];
    const replacement = new Proxy(original, { apply: blocked(label), construct: blocked(label) });
    object[name] = replacement;
    installed.set(label, () => object[name] === replacement);
    originals.push(() => { object[name] = original; });
  };
  guard(require('node:sqlite'), 'DatabaseSync', 'sqlite.DatabaseSync');
  guard(require('pg'), 'Pool', 'pg.Pool');
  const child = require('node:child_process');
  for (const name of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) guard(child, name, `child_process.${name}`);
  for (const moduleName of ['http', 'https']) {
    const mod = require(`node:${moduleName}`);
    for (const name of ['request', 'get']) guard(mod, name, `${moduleName}.${name}`);
    guard(mod.Server.prototype, 'listen', `${moduleName}.listen`);
  }
  const dns = require('node:dns');
  for (const name of Object.keys(dns)) {
    if (/^(lookup|resolve|reverse)/.test(name)) {
      guard(dns, name, `dns.${name}`);
      guard(dns.promises, name, `dns.promises.${name}`);
    }
  }
  for (const resolver of [dns.Resolver, dns.promises.Resolver]) {
    for (const name of Object.getOwnPropertyNames(resolver.prototype)) {
      if (/^(resolve|reverse)/.test(name)) guard(resolver.prototype, name, `resolver.${name}`);
    }
  }
  const net = require('node:net');
  for (const name of ['connect', 'createConnection', 'createServer']) guard(net, name, `net.${name}`);
  guard(net.Socket.prototype, 'connect', 'socket.connect');
  guard(net.Server.prototype, 'listen', 'server.listen');
  guard(require('node:tls'), 'connect', 'tls.connect');
  const dgram = require('node:dgram');
  guard(dgram, 'createSocket', 'dgram.createSocket');
  for (const name of ['bind', 'connect', 'send']) guard(dgram.Socket.prototype, name, `dgram.${name}`);
  for (const [moduleName, names] of [
    ['net', ['Socket']], ['tls', ['TLSSocket', 'Server', 'createServer']],
    ['dgram', ['Socket']], ['http', ['ClientRequest']], ['child_process', ['ChildProcess']],
  ] as const) {
    const api = require('node:' + moduleName);
    for (const name of names) guard(api, name, moduleName + '.' + name);
  }
  const fetch = globalThis.fetch;
  const WebSocket = globalThis.WebSocket;
  globalThis.fetch = blocked('fetch') as typeof fetch;
  globalThis.WebSocket = blocked('WebSocket') as unknown as typeof WebSocket;
  const guardedFetch = globalThis.fetch;
  const guardedWebSocket = globalThis.WebSocket;
  installed.set('fetch', () => globalThis.fetch === guardedFetch);
  installed.set('WebSocket', () => globalThis.WebSocket === guardedWebSocket);
  syncBuiltinESMExports();
  return { require, attempts, installed, restore: () => {
    for (const restore of originals.reverse()) restore();
    globalThis.fetch = fetch;
    globalThis.WebSocket = WebSocket;
    syncBuiltinESMExports();
  } };
});

afterAll(async () => {
  const guards = await p6;
  try { expect(guards.attempts).toEqual([]); }
  finally { guards.restore(); }
});

describe('P6 offline guard controls', () => {
  it('blocks representative operations before native code runs', async () => {
    const { require, attempts, installed } = await p6;
    const child = require('node:child_process');
    const http = require('node:http');
    const https = require('node:https');
    const dns = require('node:dns');
    const net = require('node:net');
    const tls = require('node:tls');
    const dgram = require('node:dgram');
    const probes: Array<[string, () => unknown]> = [
      ['child_process.ChildProcess', () => new child.ChildProcess()],
      ['net.Socket', () => new net.Socket()],
      ['tls.TLSSocket', () => new tls.TLSSocket()],
      ['child_process.spawn', () => child.spawn('never-run')],
      ['http.request', () => http.request('http://127.0.0.1')],
      ['https.get', () => https.get('https://127.0.0.1')],
      ['dns.lookup', () => dns.lookup('localhost', () => {})],
      ['dns.promises.resolve', () => dns.promises.resolve('localhost')],
      ['net.connect', () => net.connect(1)],
      ['socket.connect', () => net.Socket.prototype.connect.call({}, 1)],
      ['server.listen', () => net.Server.prototype.listen.call({}, 1)],
      ['tls.connect', () => tls.connect(1)],
      ['dgram.createSocket', () => dgram.createSocket('udp4')],
      ['dgram.send', () => dgram.Socket.prototype.send.call({}, Buffer.alloc(0), 1)],
      ['fetch', () => fetch('http://127.0.0.1')],
      ['WebSocket', () => new WebSocket('ws://127.0.0.1')],
    ];
    for (const [name, probe] of probes) {
      expect(installed.get(name)?.(), `${name} installed`).toBe(true);
      expect(probe, name).toThrow(`P6 blocked: ${name}`);
      expect(attempts.splice(0), name).toEqual([name]);
    }
  });
});

describe('P6 subject under guards', () => {
  it('imports and constructs the server without offline attempts', async () => {
    const { attempts, require } = await p6;
    expect(attempts).toEqual([]);
    const { createBusinessHubServer } = await import('../src/app');
    expect(attempts).toEqual([]);
    const server = createBusinessHubServer({ repo: {} as never, appEnv: 'development' });
    expect(server).toBeInstanceOf(require('node:http').Server);
    expect(server.listening).toBe(false);
    expect(attempts).toEqual([]);
  }, 15_000);

  it('replays an OPTIONS request through the actual listener without offline attempts', async () => {
    const { attempts } = await p6;
    const { createBusinessHubServer } = await import('../src/app');
    const server = createBusinessHubServer({ repo: {} as never, appEnv: 'development' });
    const listeners = server.listeners('request');
    expect(listeners).toHaveLength(1);
    const response = { writeHead: vi.fn(), end: vi.fn() };
    await listeners[0]({ method: 'OPTIONS', url: '/api/v1/health', headers: {}, socket: {} }, response);
    expect(response.writeHead).toHaveBeenCalledWith(204, expect.any(Object));
    expect(response.end).toHaveBeenCalledOnce();
    expect(server.listening).toBe(false);
    expect(attempts).toEqual([]);
  });
});

// To admit a reviewed main change, freeze its Git tree and app.ts blob, then
// measure the guarded listener from that blob separately before adding a row.
// Reading the checkout bytes works with shallow pull-request merge checkouts.
const reviewedBaselines = [
  { commit: '021a2a814d9443b986e2beaa2affa28dc043a710', app: '4613526618aa62b01d178b630c06d2bee9b49644',
    src: '2f4726d01d1dbe67ac3bfe8c2aeb4c215c92e9a1', sql: 'e31904f8b4b6b0480e0eae91714c859d7de8e9d3', expectsPin: false, predicates: 46, rows: 52,
    digest: '5d1cbc7c0d4c74c019cb18c1cad2d6836aee6a2732400b481a845c1675337a0e' },
  { commit: '5f77f39652072033155be68bb3382bf6858ecf1f', app: 'c817f430f008a13af9aa4180a89b7e3e5f94a420',
    src: 'e073ca7eecb1330cc11815070414c96ebc8d668c', sql: 'e31904f8b4b6b0480e0eae91714c859d7de8e9d3', expectsPin: false, predicates: 47, rows: 53,
    digest: '95addbf4f6e62b458736709e074b2aa03f8493f5886a7045e0f57757d320cfc3' },
  { commit: '835f752368c5c5dff534406def50d3deb24cae43', app: 'ebdf4345acfefadca36505f0e148b3e8854b90f6',
    src: '455e163d62cd731ea3798a158eb7bbb63be7cd3b', sql: 'e31904f8b4b6b0480e0eae91714c859d7de8e9d3', expectsPin: true, predicates: 47, rows: 53,
    digest: '3f74fbecf1b43341c4574a434faf50c4141422113245144f4f4086a14096d799' },
  { commit: 'bdd93ec5bf1f7a3877ef9efbfc28b1001513ac7a', alias: '0ff736c38c497c810f20280b5630f5694845d93e', app: 'f42a628eca263f3652b7d27f73bc5c8e282f820c',
    src: '9fa78c9bbeacb8b62d32013cf7f7f1e30dd96ad2', sql: 'e31904f8b4b6b0480e0eae91714c859d7de8e9d3', expectsPin: true, predicates: 48, rows: 54,
    digest: '496c9f091d86ee1b9d400c8a8ca634d316dd4c2e6b3aee842a7216770873b169' },
  { commit: 'd4b1bd93a1f97fe8970aa6c4019becf6ade1c6bf', alias: 'fc5f34e152b183b5732861716f21e0455d0a5480', app: 'e1e52948337fe030d03b80da0927c0816f0f4d15',
    src: '0588c4831fa779abcb2717c77871164f45109fd5', sql: 'e31904f8b4b6b0480e0eae91714c859d7de8e9d3', expectsPin: true, predicates: 48, rows: 54,
    digest: '30104979df6c898d9b8f4b6ecaf11e1a2df592620ba1b34c76137f602b4c4c12' },
  { commit: 'b0f004e4eb3cc754f07e31f13a8909aa602417cf', app: 'd25593ae34eeea40e7358be63b8b653303fd4641',
    src: '200c38551e264be4a7fc4975286204f70ed303fb', sql: '53350c77c068838c2d57b9dd9bf558eda2f09c81', expectsPin: true,
    predicates: 50, rows: 56, digest: 'fdbf6fd28761b25b75138629f3e14579cffab77b9120de461703ac982eebf20f' },
  { commit: 'e0b08fe924b3b050fda2ed47f66eb0ce77457f7d', app: 'd25593ae34eeea40e7358be63b8b653303fd4641',
    src: 'c60145ddf4518d24760b6d514d58ebc658b9aad6', sql: '53350c77c068838c2d57b9dd9bf558eda2f09c81', expectsPin: true,
    predicates: 50, rows: 56, digest: 'fdbf6fd28761b25b75138629f3e14579cffab77b9120de461703ac982eebf20f' },
  { commit: 'd457ecee8254a0a0fa7e13cab73c1845765d2aec', app: 'd25593ae34eeea40e7358be63b8b653303fd4641',
    src: 'a676238ba546b38414769da204a03642a41dad73', sql: '019a19da2a41116e5324f9a4e1593dfe8f7added', expectsPin: true,
    predicates: 50, rows: 56, digest: 'fdbf6fd28761b25b75138629f3e14579cffab77b9120de461703ac982eebf20f' },
  { commit: '29dd385cecc5f5135495866c0a4c15704295b885', app: '8354d3af5d5a308ab7ea82c764ad16eafd937f88',
    src: '2506d10fa4c56d7a396bd7076ef885a46ed61134', sql: '019a19da2a41116e5324f9a4e1593dfe8f7added', expectsPin: true,
    predicates: 51, rows: 57, digest: '5e3991680ae308e9b235989f90b95006446020bcaef007f2ec19c1bd232ead1f' },
  { commit: '19de8fab57a5bd35f1be3e75a0277cd4f7841dd4', app: 'fa9902a925e8d366306b66c59fd1db0e92f03564',
    src: '8de4abaa1b539b60cbb3f3d2210e9eb2714cd5f6', sql: '019a19da2a41116e5324f9a4e1593dfe8f7added', expectsPin: true,
    predicates: 51, rows: 57, digest: 'f027c624678eb23c4a53f70504b272462f5d88569f35b92c231d9e81dfa0fb13' },
  { commit: '7bc5197134f360cab35cc7e0c25d11d60a44f1d6', app: 'fa9902a925e8d366306b66c59fd1db0e92f03564',
    src: '0d2f59c11af84c0bab9989011b6543a78d3680c0', sql: '019a19da2a41116e5324f9a4e1593dfe8f7added', expectsPin: true,
    predicates: 51, rows: 57, digest: 'f027c624678eb23c4a53f70504b272462f5d88569f35b92c231d9e81dfa0fb13' },
  { commit: '03c451915ce904709674034be27536b5c4bf309c', app: 'fa9902a925e8d366306b66c59fd1db0e92f03564',
    src: 'a341cdc43915607ab6f16edb3656006695f97493', sql: '019a19da2a41116e5324f9a4e1593dfe8f7added', expectsPin: true,
    predicates: 51, rows: 57, digest: 'f027c624678eb23c4a53f70504b272462f5d88569f35b92c231d9e81dfa0fb13' },
  { commit: '0e245a1548574a3282a39485f42acfebcf6394b3', app: 'fa9902a925e8d366306b66c59fd1db0e92f03564',
    src: '3cba5114a748f0fa1307afb12cd437ec95024bbe', sql: '019a19da2a41116e5324f9a4e1593dfe8f7added', expectsPin: true,
    predicates: 51, rows: 57, digest: 'f027c624678eb23c4a53f70504b272462f5d88569f35b92c231d9e81dfa0fb13' },
  { commit: '42e94cf321d7eb27c7930fe90815d4ee0041eea7', app: '70fcb233fd2ff7bad65fcbff3018d3d077e7a192',
    src: '34d7d2d9a2b53bd47187e23e769b79c4510da135', sql: '019a19da2a41116e5324f9a4e1593dfe8f7added', expectsPin: true,
    predicates: 51, rows: 57, digest: '2dd43af1daa52b0a5185e3727579fce60c5f5b17f9496b1311b3a45cdf6976bd' },
  { commit: 'a91923316e7b5dbf74d36410f833cf5a9908cbca', app: '70fcb233fd2ff7bad65fcbff3018d3d077e7a192',
    src: 'e7211151e79bfb1a972b8c3c1355d8cbb3bc5016', sql: '019a19da2a41116e5324f9a4e1593dfe8f7added', expectsPin: true,
    predicates: 51, rows: 57, digest: '2dd43af1daa52b0a5185e3727579fce60c5f5b17f9496b1311b3a45cdf6976bd' },
  { commit: 'f54ecbc35b82b6fa1d718c495912679802922d17', app: 'dfcb1c1aeddf23c14e29477b9c52e9c366505017',
    src: '751faedfb6a0701cdbb8bc7dc576adb2a58b2f11', sql: '019a19da2a41116e5324f9a4e1593dfe8f7added', expectsPin: true,
    predicates: 51, rows: 57, digest: '9937e0ed774668ccdcd9bf15df3fb49ae336d8b59677ad47a9b59b8386d2f890' },
  { commit: '6b3b4ba8f420c12ccee9d3d522955ad773b8774d', app: '1d8f9a256a67cfb0bb45a675badeb90d2753562a',
    src: '55107bd1e73198911aed6fd07b4523e978cfb40b', sql: '019a19da2a41116e5324f9a4e1593dfe8f7added', expectsPin: true,
    predicates: 51, rows: 57, digest: '865c67f800d709dc90a5606dbc3c100f1cedd593c3f46fee2e8e1933a7ee1a3d' },
] as const;

type Tuple = { app: string; src: string; sql: string; digest: string };

function resolveTuple(tuple: Tuple, rows: readonly (typeof reviewedBaselines[number])[] = reviewedBaselines) {
  const matches = rows.filter(row => row.app === tuple.app && row.src === tuple.src &&
    row.sql === tuple.sql && row.digest === tuple.digest);
  if (matches.length !== 1) throw new Error('Unknown or ambiguous protected tuple');
  return matches[0];
}

function digest(items: string[]) {
  return createHash('sha256').update(JSON.stringify(items)).digest('hex');
}

async function reviewedRuntime() {
  const { createBusinessHubServer } = await import('../src/app');
  const server = createBusinessHubServer({ repo: {} as never, appEnv: 'development' });
  const listeners = server.listeners('request');
  expect(listeners).toHaveLength(1);
  const source = Function.prototype.toString.call(listeners[0]);
  const rows = dispatchInventory(source);
  const files = diskTree(path.resolve(process.cwd(), 'src'));
  const baseline = resolveTuple({
    app: gitObject('blob', files['app.ts']).toString('hex'),
    src: treeHash(files),
    sql: treeHash(diskTree(path.resolve(process.cwd(), 'sql'))),
    digest: digest(rows),
  });
  return { baseline, rows, source };
}

function dispatchInventory(source: string): string[] {
  const ast = ts.createSourceFile('listener.js', `(${source})`, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const rows: string[] = [];
  const hash = (text: string) => createHash('sha256').update(text).digest('hex');
  function visit(node: ts.Node): void {
    if (ts.isIfStatement(node) && /\b(method|path|subPath|\w+Match)\b/.test(node.expression.getText(ast))) {
      rows.push(`if:${node.expression.getText(ast)}:${hash(node.thenStatement.getText(ast))}`);
    }
    if (ts.isVariableDeclaration(node) && node.initializer && /\.match\s*\(/.test(node.initializer.getText(ast))) {
      rows.push(`match:${node.getText(ast)}`);
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return rows;
}

describe('P3 frozen runtime dispatch inventory', () => {
  it('captures exactly one nested hosting dispatch inside the tenant branch', async () => {
    const { createBusinessHubServer } = await import('../src/app');
    const server = createBusinessHubServer({ repo: {} as never, appEnv: 'development' });
    const source = Function.prototype.toString.call(server.listeners('request')[0]);
    expect(source.match(/\bhandleHostingRoute\b/g)).toHaveLength(1);
    const before = dispatchInventory(source);
    const after = dispatchInventory(source.replace('handleHostingRoute', 'changedHostingRoute'));
    const changed = before.filter((row,index) => row !== after[index]);
    expect(changed.some(row => row.startsWith('if:tenantMatch:'))).toBe(true);
    expect(changed.some(row => row.startsWith('if:subPath.startsWith') && row.includes('/hosting/'))).toBe(true);
  });

  it('pins dispatch predicates and handler bodies and detects a disguised route', async () => {
    const { baseline, rows, source } = await reviewedRuntime();
    expect(rows.filter(row => row.startsWith('if:'))).toHaveLength(baseline.predicates);
    expect(rows).toHaveLength(baseline.rows);
    expect(rows.some(row => row.includes('method === "OPTIONS"'))).toBe(true);
    expect(rows.some(row => row.includes('/api/v1/health'))).toBe(true);
    expect(rows.some(row => row.includes('webhookMatch = path.match'))).toBe(true);
    expect(rows.some(row => row.includes('tenantMatch = path.match'))).toBe(true);
    expect(digest(rows)).toBe(baseline.digest);
    for (const other of reviewedBaselines.filter(row => row.app !== baseline.app))
      expect(digest(rows)).not.toBe(other.digest);
    const changed = source.replace('/api/v1/health', '/api/v1/healtH');
    expect(changed).not.toBe(source);
    expect(() => resolveTuple({ ...baseline, digest: digest(dispatchInventory(changed)) })).toThrow('Unknown or ambiguous protected tuple');
  });

  it('rejects a change to the health response status alone', async () => {
    const { baseline, rows, source } = await reviewedRuntime();
    const predicate = 'if:method === "GET" && path === "/api/v1/health"';
    const changed = source.replace(/("\/api\/v1\/health"\)\s*\{[^}]*?req, res, )200,/, '$1201,');
    const changedRows = dispatchInventory(changed);
    const bodyHash = (inventory: string[]) => {
      const healthRows = inventory.filter(row => row.startsWith(predicate + ':'));
      expect(healthRows).toHaveLength(1);
      const hash = healthRows[0].slice(predicate.length + 1);
      expect(hash).toMatch(/^[0-9a-f]{64}$/);
      return hash;
    };
    expect(bodyHash(changedRows)).not.toBe(bodyHash(rows));
    expect(() => resolveTuple({ ...baseline, digest: digest(changedRows) })).toThrow('Unknown or ambiguous protected tuple');
  });
});
describe('P5 non-CLI copy preservation (partial)', () => {
  it('preserves exact D4-06A in both client definitions', () => {
    const copy = '所选模型 {model} 不在当前租户、服务商与区域的已授权列表中；请从列表中改选可用模型后重试。';
    for (const name of ['modelSelectorWiring.ts', 'defaultModelSettings.ts']) {
      const source = fs.readFileSync(path.resolve(process.cwd(), '../app/src/domain', name), 'utf8');
      expect(source).toContain(`"D4-06A": "${copy}"`);
    }
  });
});

describe('P5 guarded custom acceptance', () => {
  it('accepts a valid request and refuses a disallowed model before transport', async () => {
    const { runAcceptedCustomGeneration } = await import('../src/modules/ai/acceptance');
    const { createDefaultStudioSeed } = await import('../src/contracts');
    const actor = { tenantId: 'tenant_fixture', userId: 'user_fixture' };
    const settings = { name: 'Fixture', baseUrl: 'https://gateway.example/v1', consentCategories: ['site'],
      defaultModelId: 'Vendor/Model', supportsReasoningEffort: false, prices: [], presetModels: [] };
    const { baseline } = await reviewedRuntime();
    const { expectsPin } = baseline;
    const actionOrder = ({ expectsPin }: { expectsPin: boolean }) => expectsPin ? ['settings', 'resolve', 'pin', 'attempt'] : ['settings', 'resolve', 'attempt'];
    const customAi = vi.fn(async ({ action }: { action: { kind: string } }) => {
      if (action.kind === 'settings') return settings;
      if (action.kind === 'resolve') return { protocol: 'openai-compatible', baseUrl: settings.baseUrl, apiKey: 'synthetic-key' };
      if (expectsPin && action.kind === 'pin') return;
      if (action.kind === 'attempt') return { spendMicros: 250000 };
      throw new Error('Unexpected action');
    });
    const requestCustom = vi.fn(async (_request: unknown) => Response.json({ model: 'Vendor/Model',
      choices: [{ message: { content: JSON.stringify({ content: 'Fixture', rationale: 'Synthetic' }) } }] }));
    const context = { target: { kind: 'site', field: 'headline' } as const, state: createDefaultStudioSeed() };
    const selection = { configRef: 'cfg_1', revision: 1, model: 'Vendor/Model' };
    const run = (model: string) => runAcceptedCustomGeneration({ customAi } as never, actor,
      { ...selection, model }, context, { requestCustom } as never);
    await expect(run('bad?model')).rejects.toMatchObject({ code: 'LLM_MODEL_NOT_ALLOWED' });
    expect(customAi).not.toHaveBeenCalled();
    expect(requestCustom).not.toHaveBeenCalled();
    await expect(run(selection.model)).resolves.toMatchObject({ requestedModel: selection.model,
      returnedModel: selection.model, output: { content: 'Fixture' }, spendCalculated: true, costUsd: 0.25 });
    const actions = customAi.mock.calls.map(([call]) => call.action.kind);
    const expectedActions = actionOrder(baseline);
    expect(actions).toEqual(expectedActions);
    if (baseline.commit === 'b0f004e4eb3cc754f07e31f13a8909aa602417cf' ||
        baseline.commit === 'e0b08fe924b3b050fda2ed47f66eb0ce77457f7d') {
      expect(baseline.expectsPin).toBe(true);
      expect(actions).not.toEqual(actionOrder({ ...baseline, expectsPin: false }));
    }
    expect(customAi.mock.calls[0][0]).toMatchObject({ ...actor, action: { kind: 'settings', configRef: 'cfg_1', revision: 1 } });
    if (expectsPin) {
      expect(customAi.mock.calls[2][0]).toEqual({ ...actor, action: { kind: 'pin', ...selection, effort: null } });
      expect(customAi.mock.invocationCallOrder[2]).toBeLessThan(requestCustom.mock.invocationCallOrder[0]);
    }
    expect(customAi.mock.calls[expectedActions.length - 1][0]).toMatchObject({ ...actor, action: { kind: 'attempt', requested: selection.model, returned: selection.model } });
    expect(requestCustom).toHaveBeenCalledOnce();
    expect(requestCustom.mock.calls[0][0]).toMatchObject({ baseUrl: settings.baseUrl, protocol: 'openai-compatible', action: 'generation', path: 'chat/completions' });
    expect((await p6).attempts).toEqual([]);
  });
});
describe('P5 guarded route rejection', () => {
  it('rejects an unlisted model for generation and settings', async () => {
    const { Readable } = await import('node:stream');
    const { randomBytes } = await import('node:crypto');
    const { createBusinessHubServer } = await import('../src/app');
    const { createDefaultStudioSeed } = await import('../src/contracts');
    const { readAiStartupConfig } = await import('../src/startup-config');
    const { syntheticPricedModels } = await import('./synthetic-model-prices');
    const actor = { user: { id: 'user_fixture', email: 'p5@fixture.invalid' }, tenant: { id: 'tenant_fixture', aiCircuitOpen: false, dailyBudgetUsdMicros: 10000000 } };
    const token = 'fixture-session';
    let settings: { provider: string; region: string; encryptedCredential: string } | null = null;
    const repo = {
      resolveSession: async (value: string) => value === token ? actor : null,
      getMembership: async () => ({ status: 'active', role: 'owner' }),
      getTenantAiSettings: async () => settings,
      saveTenantAiSettings: async (_tenant: string, value: NonNullable<typeof settings>) => { settings = value; },
      getTenantDefaultModel: async () => undefined,
      getAiModelPreference: async () => null,
      getSiteGenerationDraft: async () => undefined,
      getTenant: async () => actor.tenant,
      getTodayAiSpendMicros: async () => 0,
      getWorkspace: async () => ({ state: createDefaultStudioSeed() }),
      acceptAiModelPreference: async () => {},
      recordAiAttempt: async () => {},
      createSuggestion: async (value: object) => ({ id: 'suggestion_fixture', ...value }),
    };
    {
      const model = { modelId: 'fixture-model', displayName: 'Fixture' };
      const startup = readAiStartupConfig({ OPENAI_MODEL: model.modelId,
        AI_TENANT_ROUTES: JSON.stringify({ [actor.tenant.id]: { provider: 'openai', region: 'global' } }),
        AI_CREDENTIAL_KEYS: JSON.stringify({ '1': randomBytes(32).toString('hex') }) },
        [{ provider: 'openai', region: 'global', models: syntheticPricedModels('openai', [model]) }]);
      const transport = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => Response.json({ model: JSON.parse(String(init?.body)).model, choices: [{ message: { content: JSON.stringify({ content: 'Fixture', rationale: 'Synthetic' }) } }], usage: { prompt_tokens: 13, completion_tokens: 29 } }));
      const server = createBusinessHubServer({ repo: repo as never, ...startup, providerConfig: { allowMockFallback: false }, fetchImpl: transport });
      const listener = server.listeners('request')[0];
      async function request(method: string, suffix: string, body: unknown) {
        const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { method,
          url: `/api/v1/tenants/${actor.tenant.id}${suffix}`, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, socket: {} });
        let status = 0; let payload = '';
        const res = { writeHead: (value: number) => { status = value; }, end: (value: string) => { payload = value; } };
        await listener(req as never, res as never);
        return { status, body: JSON.parse(payload) };
      }
      expect((await request('PATCH', '/ai/settings', { provider: 'openai', region: 'global', apiKey: 'synthetic-key' })).status).toBe(200);
      const settings = await request('PATCH', '/ai/settings', { defaultModel: 'not-allowed' });
      expect(settings.status).toBe(422);
      expect(settings.body.error.code).toBe('LLM_MODEL_NOT_ALLOWED');
      const generation = await request('POST', '/suggestions/generate', { target: { kind: 'site', field: 'headline' }, model: 'not-allowed' });
      expect(generation.status).toBe(409);
      expect(generation.body.error.code).toBe('LLM_MODEL_NOT_ALLOWED');
      // Valid official model reaches the synthetic transport.
      const official = await request('POST', '/suggestions/generate', { target: { kind: 'site', field: 'headline' }, model: model.modelId });
      expect(official.status).toBe(201);
      expect(official.body.suggestion.content).toBe('Fixture');
      expect(transport).toHaveBeenCalledTimes(1);
      expect(JSON.parse(String(transport.mock.calls[0][1]?.body)).model).toBe(model.modelId);
      // Custom validation accepts the model; this route rejects custom provider input.
      const { validateCustomConfig, validateCustomGeneration } = await import('../src/modules/ai/custom');
      const config = validateCustomConfig({ configName: 'Fixture', baseUrl: 'https://api.example.com/v1', apiKey: 'fixture', defaultModelId: 'Vendor/Model' });
      expect(validateCustomGeneration({ configRef: 'cfg_1', revision: 1 }, config)).toEqual({ configRef: 'cfg_1', revision: 1, model: 'Vendor/Model' });
      const custom = await request('POST', '/suggestions/generate', { target: { kind: 'site', field: 'headline' }, provider: 'custom', configRef: 'cfg_1', revision: 1, model: 'Vendor/Model' });
      expect(custom.status).toBe(422);
      expect(transport).toHaveBeenCalledTimes(1);
      expect(server.listening).toBe(false);
      expect((await p6).attempts).toEqual([]);
    }
  });
});

// Hash text blobs and sorted tree entries with Git's object format.
function gitObject(kind: string, content: Buffer): Buffer {
  return createHash('sha1').update(Buffer.from(`${kind} ${content.length}\0`)).update(content).digest();
}
function treeHash(entries: Record<string, Buffer>): string {
  const build = (prefix: string): Buffer => {
    const names = new Set(Object.keys(entries).filter(name => name.startsWith(prefix)).map(name => name.slice(prefix.length).split('/')[0]));
    const parts = [...names].map(name => {
      const key = prefix + name;
      const directory = Object.keys(entries).some(item => item.startsWith(key + '/'));
      if (directory && key in entries) throw new Error(`file/directory collision: ${key}`);
      const data = directory ? build(key + '/') : gitObject('blob', entries[key]);
      return { sort: name + (directory ? '/' : ''), data: Buffer.concat([Buffer.from(`${directory ? '40000' : '100644'} ${name}\0`), data]) };
    }).sort((a, b) => Buffer.compare(Buffer.from(a.sort), Buffer.from(b.sort)));
    return gitObject('tree', Buffer.concat(parts.map(part => part.data)));
  };
  return build('').toString('hex');
}
function diskTree(root: string): Record<string, Buffer> {
  const files: Record<string, Buffer> = {};
  function visit(dir: string): void {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile()) {
        const bytes = fs.readFileSync(full);
        // Git autocrlf clean conversion for the frozen text trees.
        files[path.relative(root, full).split(path.sep).join('/')] = Buffer.from(bytes.toString('utf8').replace(/\r\n/g, '\n'));
      } else throw new Error(`unsupported tree entry: ${full}`);
    }
  }
  visit(root);
  return files;
}

describe('P1 and P4 frozen protected trees', () => {
  it('matches source and schema trees and detects synthetic additions, moves and edits', async () => {
    const { baseline } = await reviewedRuntime();
    const other = reviewedBaselines.find(row => row.sql !== baseline.sql)!;
    for (const field of ['app', 'src', 'sql'] as const) {
      expect(() => resolveTuple({ ...baseline, [field]: other[field] })).toThrow('Unknown or ambiguous protected tuple');
    }
    expect(() => resolveTuple(baseline, reviewedBaselines.filter(row => row !== baseline))).toThrow('Unknown or ambiguous protected tuple');
    expect(() => resolveTuple(baseline, [baseline, baseline])).toThrow('Unknown or ambiguous protected tuple');
    for (const dir of ['src', 'sql'] as const) {
      const files = diskTree(path.resolve(process.cwd(), dir));
      const expected = baseline[dir];
      expect(treeHash(files)).toBe(expected);
      const first = Object.keys(files)[0];
      expect(first).toBeDefined();
      expect(treeHash({ ...files, 'synthetic-added': Buffer.from('fixture') })).not.toBe(expected);
      expect(treeHash({ ...files, [first]: Buffer.concat([files[first], Buffer.from('fixture')]) })).not.toBe(expected);
      const moved: Record<string, Buffer> = { ...files, 'synthetic-moved': files[first] }; delete moved[first];
      expect(treeHash(moved)).not.toBe(expected);
    }
  });
});

// Worker runtime dependencies are closed to local worker modules and node:crypto.
function workerBoundary(files: Record<string, string>): string[] {
  const errors: string[] = [];
  for (const [name, source] of Object.entries(files)) {
    const ast = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true);
    function visit(node: ts.Node): void {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
        if (!ts.isStringLiteral(node.moduleSpecifier)) errors.push(`${name}:dynamic module`);
        else {
          const spec = node.moduleSpecifier.text;
          if (/(^|[/_-])(db|database|preferences?|d4|storage)([/_-]|\.|$)/i.test(spec)) errors.push(`${name}:forbidden module ${spec}`);
          if (spec.startsWith('./')) {
            const base = path.posix.normalize(path.posix.join(path.posix.dirname(name), spec)).replace(/\.(js|mjs|cjs)$/, '');
            if (![base, `${base}.ts`, `${base}/index.ts`].some(item => item in files)) errors.push(`${name}:unresolved ${spec}`);
          } else if (spec !== 'node:crypto') {
            const allowedSpawn = name === 'cliAdapters.ts' && spec === 'node:child_process' && ts.isImportDeclaration(node) &&
              !!node.importClause && !node.importClause.isTypeOnly && !node.importClause.name && !!node.importClause.namedBindings &&
              ts.isNamedImports(node.importClause.namedBindings) && node.importClause.namedBindings.elements.filter(el => !el.isTypeOnly).length === 1 &&
              node.importClause.namedBindings.elements.some(el => !el.isTypeOnly && !el.propertyName && el.name.text === 'spawn');
            const bindings = ts.isImportDeclaration(node) && node.importClause?.namedBindings;
            const allowedListener = name === 'httpServer.ts' && spec === 'node:http' && bindings &&
              ts.isNamedImports(bindings) && !node.importClause?.name &&
              bindings.elements.every(el => el.isTypeOnly || (!el.propertyName && el.name.text === 'createServer'));
            if (!allowedSpawn && !allowedListener) errors.push(name + ':forbidden module ' + spec);
          }
        }
      }
      if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) errors.push(`${name}:runtime load`);
      const startupEnv = name === 'httpServer.ts' && ts.isIdentifier(node) && node.text === 'process'
        && ts.isPropertyAccessExpression(node.parent) && node.parent.expression === node && node.parent.name.text === 'env';
      if (!startupEnv && ts.isIdentifier(node) && /^(localStorage|sessionStorage|indexedDB|cookie|cookies|document|globalThis|process)$/i.test(node.text)) errors.push(`${name}:forbidden access ${node.text}`);
      if (ts.isStringLiteral(node) && /^(localStorage|sessionStorage|indexedDB|cookie|cookies)$/i.test(node.text)) errors.push(`${name}:forbidden access ${node.text}`);
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }
  return errors;
}

describe('P4 worker storage and dependency boundary', () => {
  it('limits HTTP imports to the listener and process access to startup environment', () => {
    for (const source of ['import { request } from "node:http"', 'import * as http from "node:http"', 'process.exit()'])
      expect(workerBoundary({ 'httpServer.ts': source })).not.toEqual([]);
    expect(workerBoundary({ 'cliContract.ts': 'import { createServer } from "node:http"' })).not.toEqual([]);
  });
  it('allows only the named spawn runtime import in the adapter', () => {
    expect(workerBoundary({ 'cliAdapters.ts': 'import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process"' })).toEqual([]);
    for (const [name, source] of [
      ['other.ts', 'import { spawn } from "node:child_process"'],
      ['cliAdapters.ts', 'import { spawn as run } from "node:child_process"'],
      ['cliAdapters.ts', 'import { spawn, exec } from "node:child_process"'],
      ['cliAdapters.ts', 'export { spawn } from "node:child_process"'],
      ['cliAdapters.ts', 'import * as cp from "node:child_process"'],
      ['cliAdapters.ts', 'import { spawn } from "child_process"'],
    ]) expect(workerBoundary({ [name]: source }), source).not.toEqual([]);
  });
  it('checks all worker modules and rejects synthetic persistence paths', () => {
    const root = path.resolve(process.cwd(), '../local-worker');
    const files = Object.fromEntries(Object.entries(diskTree(root)).filter(([name]) => name.endsWith('.ts') && !name.startsWith('dist/')).map(([name, data]) => [name, data.toString('utf8')]));
    expect(Object.keys(files).length).toBeGreaterThan(0);
    expect(workerBoundary(files)).toEqual([]);
    for (const source of ['import "../server/src/db/repository"', 'import "./preferences"', 'import "node:fs"', 'require("sqlite")', 'localStorage.setItem("token", "x")', 'document.cookie = "x"', 'globalThis["indexedDB"]']) {
      expect(workerBoundary({ 'fixture.ts': source }), source).not.toEqual([]);
    }
  });
});

// Runtime mocks resolve the real client paths without loading UI types.
const p7 = vi.hoisted(() => ({ calls: [] as string[], senders: ['getAiModels', 'listSuggestions', 'generateSuggestion', 'batchGenerateSuggestions'] }));
vi.mock('../../app/src/domain/cloudClient.ts', () => Object.fromEntries(p7.senders.map(name =>
  [name, vi.fn(() => { p7.calls.push(name); throw new Error(`P7 blocked: ${name}`); })])));
vi.mock('../../app/src/cloudFeatures.tsx', () => {
  p7.calls.push('cloudFeatures evaluation');
  return {};
});

describe('P7 named sender positive controls', () => {
  it('resolves module traps and checks the refresh closure', async () => {
    const clientPath = path.resolve(process.cwd(), '../app/src/domain/cloudClient.ts');
    const client = await import(clientPath);
    for (const name of p7.senders) {
      expect(() => client[name]()).toThrow(`P7 blocked: ${name}`);
      expect(p7.calls.splice(0)).toEqual([name]);
    }
    const uiPath = path.resolve(process.cwd(), '../app/src/cloudFeatures.tsx');
    await import(uiPath);
    expect(p7.calls.splice(0)).toEqual(['cloudFeatures evaluation']);
    vi.doUnmock(uiPath);
    vi.resetModules();
    vi.doMock(uiPath, () => { p7.calls.push('cloudFeatures evaluation'); return {}; });
    const source = fs.readFileSync(path.resolve(process.cwd(), '../app/src/cloudFeatures.tsx'), 'utf8');
    expect(source).toMatch(/const refreshTenantResources\s*=\s*async\s*\(/);
    expect(source).toMatch(/const refreshTenantResources[\s\S]*?listSuggestions\(activeSession\)/);
    // Direct UI callback and browser batch proof are deferred to F5.
  });
});


describe('P7 standalone worker operations under the fetch guard', () => {
  it('covers success, refusal, failure, individual units and quota', async () => {
    expect(p7.calls).toEqual([]);
    const { createBridge } = await import('../../local-worker/cliBridge');
    const { cliCatalog } = await import('../../local-worker/cliCatalog');
    const { attempts, installed } = await p6;
    expect(installed.get('fetch')?.()).toBe(true);
    expect(() => fetch('http://fixture.invalid')).toThrow('P6 blocked: fetch');
    expect(attempts.splice(0)).toEqual(['fetch']);
    const session = { activeSiteId: 'site', sitePermissions: ['ai:generate'], sessionEpoch: 'one', userId: 'u', tenantId: 't',
      localAccountId: 'a', permissions: ['ai:generate'], workspaceRole: 'owner', activeMode: 'cli' } as const;
    const dispatch = vi.fn(async (unit: import('../../local-worker/cliContract').Request) => {
      if (unit.op === 'readQuota') return { cli: unit.cli, op: unit.op, requestId: unit.requestId, ok: true as const, reading: {
        outputSource: 'none' as const, status: 'unreadable' as const, unreadableReason: 'missing_data' as const,
        submissionBlocked: false as const, refreshedAt: '2026-12-01T00:00:00Z' } };
      if (unit.requestId === 'failure') return { cli: unit.cli, op: unit.op, requestId: unit.requestId,
        ok: false as const, error: { code: 'CLI_PROCESS_ERROR' as const } };
      return { cli: unit.cli, op: unit.op, requestId: unit.requestId, ok: true as const,
        modelResolution: 'cli_default' as const, requestedModel: null, outputSource: 'native_structured' as const,
        suggestion: { content: 'fixture' } };
    });
    const bridge = createBridge({ bootstrapCode: 'fixture', localAccountId: session.localAccountId }, {}, 'ipv4', { catalog: cliCatalog.map(entry => ({ ...entry,
        nativeInvokeSupported: true, nativeQuotaSupported: true })), dispatch });
    const { token } = bridge.pair('fixture', session, 'local');
    const invoke = { cli: 'codex', op: 'invoke', prompt: { target: { kind: 'site', field: 'headline' }, maxChars: 160 } };
    try {
      for (const requestId of ['success', 'unit-one', 'unit-two']) {
        await expect(bridge.operate(token, { ...session, targetOwned: true }, 'local', { ...invoke, requestId })).resolves.toMatchObject({ ok: true, requestId });
        expect(attempts).toEqual([]);
      }
      await expect(bridge.operate(token, { ...session, targetOwned: true }, 'local', { ...invoke, requestId: 'refusal', model: 'unlisted' }))
        .rejects.toMatchObject({ code: 'LLM_MODEL_NOT_ALLOWED' });
      expect(attempts).toEqual([]);
      await expect(bridge.operate(token, { ...session, targetOwned: true }, 'local', { ...invoke, requestId: 'failure' }))
        .resolves.toMatchObject({ ok: false, error: { code: 'CLI_PROCESS_ERROR' } });
      expect(attempts).toEqual([]);
      await expect(bridge.operate(token, session, 'local', { cli: 'codex', op: 'readQuota', requestId: 'quota', trigger: 'manual' }))
        .resolves.toMatchObject({ ok: true, reading: { unreadableReason: 'missing_data' } });
      expect(attempts).toEqual([]);
      expect(dispatch.mock.calls.map(([unit]) => unit.requestId)).toEqual(['success', 'unit-one', 'unit-two', 'failure', 'quota']);
      expect(p7.calls).toEqual([]);
    } finally { bridge.revoke(token, session, 'local'); }
    expect(p7.calls).toEqual([]);
  });
});
