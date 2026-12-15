import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { privateSettings } from '../src/modules/ai/settings.js';
import { outboundFixture } from './helpers/outbound-fixture.js';
import { SqliteRepository } from '../src/db/repository.js';

type Scope = {tenantId:string; userId:string; configRef:string; revision:number; batchRef:string; itemIndex:number};
describe('batch retirement prerequisite', () => {
  let repo:SqliteRepository, dir:string, scope:Scope, other:{tenantId:string; userId:string};
  const keys = {activeVersion:'1', keys:{'1':randomUUID()}};
  const base = {protocol:'openai-compatible', baseUrl:'http://localhost:1234/v1'} as const;
  const call = (action:Parameters<SqliteRepository['customAi']>[0]['action']) => repo.customAi({tenantId:scope.tenantId,userId:scope.userId,action},keys);
  const inspect = (input=scope) => repo.inspectCustomBatchRetirement(input);
  const edit = (revision:number,name:string,apiKey:string|null|undefined) => call({kind:'edit',configRef:scope.configRef,revision,name,...base,apiKey});
  beforeEach(async () => {
    dir=mkdtempSync(join(tmpdir(),'s11-b8-')); const db=join(dir,'fixture.sqlite'); repo=new SqliteRepository(db);
    const owner=await repo.registerUserWithTenant({email:'owner@fixture.invalid',password:'synthetic-password',displayName:'Owner',tenantName:'Fixture'});
    const outsider=await repo.registerUserWithTenant({email:'other@fixture.invalid',password:'synthetic-password',displayName:'Other',tenantName:'Other'});
    other={tenantId:outsider.tenant.id,userId:outsider.user.id};
    scope={tenantId:owner.tenant.id,userId:owner.user.id,configRef:'',revision:1,batchRef:'a'.repeat(32),itemIndex:0};
    await call({kind:'policy',enabled:true,timezone:'UTC',ceilingMicros:null});
    scope.configRef=String((await call({kind:'create',name:'Initial',...base,apiKey:null})).configRef);
    await call({kind:'attempt',configRef:scope.configRef,revision:1,requested:'fixture',returned:'fixture',inputTokens:null,outputTokens:null,batch:{ref:scope.batchRef,index:0}});
    expect(repo.db.prepare('SELECT * FROM custom_ai_batch_entries WHERE batch_ref=? AND item_index=?').get(scope.batchRef,0)).toBeDefined();
    await repo.close(); repo=new SqliteRepository(db);
  });
  afterEach(async () => {await repo.close(); rmSync(dir,{recursive:true,force:true});});
  it('preserves linked revision after two renames and keyless edit', async () => {
    await edit(1,'First',undefined); await edit(2,'Second',null); expect(await inspect()).toEqual({causes:[]});
  });
  it('does not retire for a stale candidate', async () => {
    await edit(1,'Current',undefined); await expect(edit(1,'Stale','candidate')).rejects.toThrow('CONFIG_UNAVAILABLE');
    expect(await inspect()).toEqual({causes:[]});
  });
  it('records credential rotation through restoration', async () => {
    await edit(1,'One','synthetic-key-one'); await edit(2,'Two','synthetic-key-two'); await edit(3,'Restored','synthetic-key-one');
    await repo.close(); repo = new SqliteRepository(join(dir,'fixture.sqlite'));
    expect(await inspect()).toEqual({causes:['credential_replaced']});
  });
  it.each(['batchRef','itemIndex','tenantId','userId','configRef','revision'] as const)('rejects mismatched %s',async field => {
    const invalid={...scope,[field]:field==='itemIndex'||field==='revision'?99:field==='tenantId'?other.tenantId:field==='userId'?other.userId:'b'.repeat(32)};
    await expect(inspect(invalid)).rejects.toThrow('CONFIG_UNAVAILABLE');
  });
  it('rejects expired linked metadata',async () => {
    repo.db.prepare('UPDATE custom_ai_audit SET expires_at=? WHERE config_ref=?').run('2000-01-01T00:00:00.000Z',scope.configRef);
    await expect(inspect()).rejects.toThrow('CONFIG_UNAVAILABLE');
  });
  const prepareSettingsFixture = async () => {
    scope.configRef = String((await call({kind:'create', name:'Settings', protocol:'openai-compatible',
      baseUrl:'https://models.example.com/api', apiKey:'synthetic-key'})).configRef);
    scope.batchRef = 'c'.repeat(32);
    await call({kind:'attempt', configRef:scope.configRef, revision:1, requested:'fixture', returned:'fixture',
      inputTokens:null, outputTokens:null, batch:{ref:scope.batchRef,index:0}});
  };
  it('rejects a pointer whose restricted metadata was purged', async () => {
    repo.db.prepare('DELETE FROM custom_ai_audit WHERE config_ref=?').run(scope.configRef);
    await expect(inspect()).rejects.toThrow('CONFIG_UNAVAILABLE');
  });

  it.each([{baseUrl:'https://models.example.com/other'}, {protocol:'anthropic-messages'}])(
    'records committed recipient re-entry for %o across reopen', async change => {
      await prepareSettingsFixture();
      const wire = outboundFixture({chunks:[Buffer.from('{"data":[{"id":"fixture"}]}')]});
      await privateSettings(repo, scope.tenantId, scope.userId, 'PATCH',
        {configRef:scope.configRef,revision:1}, {...change,apiKey:'synthetic-key'}, wire.client, keys);
      expect(wire.calls).toHaveLength(1);
      await repo.close(); repo = new SqliteRepository(join(dir,'fixture.sqlite'));
      expect(await inspect()).toEqual({causes:['credential_replaced']});
    });

  it('discards a replacement candidate after failed discovery', async () => {
    await prepareSettingsFixture();
    const wire = outboundFixture({chunks:[Buffer.from('{"data":[]}')]});
    const target = {configRef:scope.configRef,revision:1};
    await expect(privateSettings(repo, scope.tenantId, scope.userId, 'PATCH', target,
      {apiKey:'failed-synthetic-key'}, wire.client, keys)).rejects.toMatchObject({code:'PROVIDER_MODEL_LIST_EMPTY'});
    expect(wire.calls).toHaveLength(1);
    expect(await call({kind:'resolve',...target})).toMatchObject({apiKey:'synthetic-key', revision:1});
    expect(await inspect()).toEqual({causes:[]});
  });

  it('persists overlapping privateSettings edit and membership removal causes', async () => {
    await prepareSettingsFixture();
    const original = repo.customAi.bind(repo);
    let began = false;
    vi.spyOn(repo, 'customAi').mockImplementation(async (input, credentialKeys) => {
      const result = await original(input, credentialKeys);
      if (input.action.kind === 'beginEdit') {
        began = true;
        await repo.removeMembership(scope.tenantId, scope.userId);
      }
      return result;
    });
    const wire = outboundFixture({chunks: []});
    await expect(privateSettings(repo, scope.tenantId, scope.userId, 'PATCH',
      {configRef:scope.configRef, revision:1}, {configName:'Renamed'}, wire.client, keys)).rejects.toThrow();
    expect(began).toBe(true);
    await repo.close(); repo = new SqliteRepository(join(dir,'fixture.sqlite'));
    expect(await inspect()).toEqual({causes:['membership_removed','non_halting_edit']});
    await expect(call({kind:'list'})).rejects.toThrow('PERMISSION_DENIED');
  });
  it('clears edit_pending without retirement when privateSettings save fails', async () => {
    await prepareSettingsFixture();
    const original = repo.customAi.bind(repo);
    let began = false;
    vi.spyOn(repo, 'customAi').mockImplementation(async (input, credentialKeys) => {
      if (input.action.kind === 'edit' && began) throw new Error('synthetic edit failure');
      const result = await original(input, credentialKeys);
      if (input.action.kind === 'beginEdit') began = true;
      return result;
    });
    const wire = outboundFixture({chunks: []});
    await expect(privateSettings(repo, scope.tenantId, scope.userId, 'PATCH',
      {configRef:scope.configRef, revision:1}, {configName:'Renamed'}, wire.client, keys)).rejects.toThrow('synthetic edit failure');
    expect(began).toBe(true);
    expect(repo.db.prepare('SELECT edit_pending FROM custom_ai_configs WHERE config_ref=?').get(scope.configRef)).toEqual({edit_pending:0});
    expect(await inspect()).toEqual({causes:[]});
  });
  it('retains both causes when membership is removed during reconnect with the saved credential', async () => {
    await prepareSettingsFixture();
    const wire = outboundFixture({chunks:[]});
    const began = Promise.withResolvers<void>();
    const response = Promise.withResolvers<Response>();
    vi.spyOn(wire.client, 'requestCustom').mockImplementationOnce(() => { began.resolve(); return response.promise; });
    const pending = privateSettings(repo, scope.tenantId, scope.userId, 'PATCH',
      {configRef:scope.configRef, revision:1}, {configName:'Renamed', reconnect:true}, wire.client, keys);
    const settled = pending.then(() => null, error => error);
    let error: unknown;
    try {
      await Promise.race([began.promise, settled.then(() => { throw new Error('discovery did not start'); })]);
      await repo.removeMembership(scope.tenantId, scope.userId);
    } finally {
      response.resolve(Response.json({data:[{id:'fixture'}]}));
      error = await settled;
    }
    expect(error).toMatchObject({code:'PERMISSION_DENIED'});
    await repo.close(); repo = new SqliteRepository(join(dir,'fixture.sqlite'));
    expect(await inspect()).toEqual({causes:['membership_removed','non_halting_edit']});
  });

  it('clears the non-halting marker after failed discovery', async () => {
    await prepareSettingsFixture();
    const wire = outboundFixture({chunks:[Buffer.from('{"data":[]}')]});
    await expect(privateSettings(repo, scope.tenantId, scope.userId, 'PATCH',
      {configRef:scope.configRef, revision:1}, {configName:'Renamed', reconnect:true}, wire.client, keys))
      .rejects.toMatchObject({code:'PROVIDER_MODEL_LIST_EMPTY'});
    expect(wire.calls).toHaveLength(1);
    expect(repo.db.prepare('SELECT edit_pending FROM custom_ai_configs WHERE config_ref=?').get(scope.configRef)).toEqual({edit_pending:0});
    expect(await inspect()).toEqual({causes:[]});
  });

  it('preserves discovery evidence across a concurrent revision bump and cleans up the stale request', async () => {
    await prepareSettingsFixture();
    const wire = outboundFixture();
    const began = Promise.withResolvers<void>();
    const response = Promise.withResolvers<Response>();
    vi.spyOn(wire.client, 'requestCustom').mockImplementationOnce(() => { began.resolve(); return response.promise; });
    const patch = (body:unknown) => privateSettings(repo, scope.tenantId, scope.userId, 'PATCH',
      {configRef:scope.configRef, revision:1}, body, wire.client, keys);
    const pending = patch({reconnect:true,configName:'Older'}).then(() => null, error => error);
    const marker = () => repo.db.prepare('SELECT edit_pending FROM custom_ai_configs WHERE config_ref=?').get(scope.configRef);
    try {
      await Promise.race([began.promise, pending.then(() => { throw new Error('discovery did not start'); })]);
      expect(await patch({configName:'Newer'})).toMatchObject({revision:2});
      expect(marker()).toEqual({edit_pending:1});
    } finally {
      response.resolve(Response.json({data:[{id:'fixture'}]}));
      await pending;
    }
    expect(await pending).toMatchObject({code:'CONFIG_UNAVAILABLE'});
    expect(marker()).toEqual({edit_pending:0});
  });

  it('keeps the marker until both overlapping discoveries settle', async () => {
    await prepareSettingsFixture();
    const wire = outboundFixture({chunks:[]});
    const began = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
    const response = [Promise.withResolvers<Response>(), Promise.withResolvers<Response>()];
    vi.spyOn(wire.client, 'requestCustom')
      .mockImplementationOnce(() => { began[0].resolve(); return response[0].promise; })
      .mockImplementationOnce(() => { began[1].resolve(); return response[1].promise; });
    const start = (name:string) => privateSettings(repo, scope.tenantId, scope.userId, 'PATCH',
      {configRef:scope.configRef, revision:1}, {configName:name, reconnect:true}, wire.client, keys);
    const first = start('First').then(() => null, error => error);
    const second = start('Second').then(() => null, error => error);
    let initial: unknown, intermediate: unknown, failure: unknown, final: unknown;
    try {
      await Promise.race([Promise.all(began.map(item => item.promise)),
        first.then(() => { throw new Error('first discovery did not start'); }),
        second.then(() => { throw new Error('second discovery did not start'); })]);
      initial = repo.db.prepare('SELECT edit_pending FROM custom_ai_configs WHERE config_ref=?').get(scope.configRef);
      response[0].resolve(Response.json({data:[]}));
      failure = await first;
      intermediate = repo.db.prepare('SELECT edit_pending FROM custom_ai_configs WHERE config_ref=?').get(scope.configRef);
    } finally {
      response[0].resolve(Response.json({data:[]}));
      response[1].resolve(Response.json({data:[]}));
      await Promise.all([first, second]);
      final = repo.db.prepare('SELECT edit_pending FROM custom_ai_configs WHERE config_ref=?').get(scope.configRef);
    }
    expect(failure).toMatchObject({code:'PROVIDER_MODEL_LIST_EMPTY'});
    expect(initial).toEqual({edit_pending:1});
    expect(intermediate).toEqual({edit_pending:1});
    expect(final).toEqual({edit_pending:0});
    expect(await inspect()).toEqual({causes:[]});
  });
  it('records an unreferenced edit overlapping membership removal across reopen', async () => {
    await prepareSettingsFixture();
    await call({kind:'beginEdit',configRef:scope.configRef,revision:1});
    await repo.removeMembership(scope.tenantId, scope.userId);
    await repo.close(); repo = new SqliteRepository(join(dir,'fixture.sqlite'));
    expect(await inspect()).toEqual({causes:['membership_removed','non_halting_edit']});
  });
  it('does not record an unreferenced edit cancelled before membership removal', async () => {
    await prepareSettingsFixture();
    await call({kind:'beginEdit',configRef:scope.configRef,revision:1});
    await call({kind:'cancelEdit',configRef:scope.configRef,revision:1});
    await repo.removeMembership(scope.tenantId, scope.userId);
    await repo.close(); repo = new SqliteRepository(join(dir,'fixture.sqlite'));
    expect(await inspect()).toEqual({causes:['membership_removed']});
  });
  it('retires only the implicit marker on commit and retains it on rollback', async () => {
    const target = {configRef:scope.configRef, revision:1};
    const explicit = randomUUID();
    await call({kind:'beginEdit',...target,editRef:explicit});
    await call({kind:'beginEdit',...target});
    await call({kind:'beginEdit',...target});
    const markers = () => repo.db.prepare("SELECT audit_ref FROM custom_ai_audit WHERE secondary_cause='pending_edit'").all();
    await expect(edit(1,'',undefined)).rejects.toThrow('VALIDATION_FAILED');
    expect(markers()).toHaveLength(2);
    await edit(1,'New name',undefined);
    expect(markers()).toEqual([{audit_ref:explicit}]);
    await call({kind:'cancelEdit',...target,editRef:explicit});
    expect(markers()).toHaveLength(0);
  });

  it('clears the implicit marker on connection close', async () => {
    await prepareSettingsFixture();
    const observer = new SqliteRepository(join(dir,'fixture.sqlite'));
    try {
      await call({kind:'beginEdit',configRef:scope.configRef,revision:1});
      await repo.close();
      repo = observer;
      expect(repo.db.prepare('SELECT edit_pending FROM custom_ai_configs WHERE config_ref=?').get(scope.configRef)).toEqual({edit_pending:0});
      await repo.removeMembership(scope.tenantId,scope.userId);
      expect(await inspect()).toEqual({causes:['membership_removed']});
    } finally {
      if (repo !== observer) await observer.close();
    }
  });

  const startDiscoveryChild = async () => {
    const script = `
      const { SqliteRepository } = await import('./dist/db/repository.js');
      const { privateSettings } = await import('./dist/modules/ai/settings.js');
      const { db, scope, keys } = JSON.parse(process.env.B8_FIXTURE);
      const repo = new SqliteRepository(db);
      const client = { requestCustom() {
        process.stdout.write('DISCOVERY_STARTED\\n');
        return new Promise(() => {});
      }};
      process.stdin.resume();
      privateSettings(repo, scope.tenantId, scope.userId, 'PATCH',
        {configRef:scope.configRef,revision:1}, {configName:'Renamed',reconnect:true}, client, keys)
        .catch(error => { console.error(error); process.exitCode = 1; process.stdin.destroy(); });
    `;
    const child = spawn(process.execPath, ['--import', './test/v2-offline-guard.mjs', '--input-type=module', '-e', script], {
      cwd: process.cwd(), env: {...process.env, B8_FIXTURE:JSON.stringify({db:join(dir,'fixture.sqlite'),scope,keys})},
      stdio:['pipe','pipe','pipe'],
    });
    let output = '', errors = '';
    child.stderr.on('data', chunk => { errors += chunk; });
    const exited = new Promise<{code:number|null; signal:NodeJS.Signals|null}>(resolve =>
      child.once('exit', (code, signal) => resolve({code,signal})));
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('child discovery timeout: ' + errors)), 10000);
        child.stdout.on('data', chunk => {
          output += chunk;
          if (output.includes('DISCOVERY_STARTED')) { clearTimeout(timer); resolve(); }
        });
        child.once('error', error => { clearTimeout(timer); reject(error); });
        child.once('exit', () => { clearTimeout(timer); reject(new Error('child exited before discovery: ' + errors)); });
      });
    } catch (error) { child.stdin.end(); await exited; throw error; }
    return {child,exited};
  };
  it('does not record non-halting edit when discovery owner exited before removal', async () => {
    await prepareSettingsFixture();
    const {child,exited} = await startDiscoveryChild();
    child.stdin.end();
    expect(await exited).toEqual({code:0,signal:null});
    await repo.close(); repo = new SqliteRepository(join(dir,'fixture.sqlite'));
    await repo.removeMembership(scope.tenantId, scope.userId);
    await repo.close(); repo = new SqliteRepository(join(dir,'fixture.sqlite'));
    expect(await inspect()).toEqual({causes:['membership_removed']});
  }, 20000);
  it('records non-halting edit when removal overlaps live discovery owner', async () => {
    await prepareSettingsFixture();
    const {child,exited} = await startDiscoveryChild();
    try {
      await repo.close(); repo = new SqliteRepository(join(dir,'fixture.sqlite'));
      expect(child.exitCode).toBeNull();
      await repo.removeMembership(scope.tenantId, scope.userId);
      expect(child.exitCode).toBeNull();
    } finally { child.stdin.end(); expect(await exited).toEqual({code:0,signal:null}); }
    await repo.close(); repo = new SqliteRepository(join(dir,'fixture.sqlite'));
    expect(await inspect()).toEqual({causes:['membership_removed','non_halting_edit']});
  }, 20000);
});
