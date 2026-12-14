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
});
