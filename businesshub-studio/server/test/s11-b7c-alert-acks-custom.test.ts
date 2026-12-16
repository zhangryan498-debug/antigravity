import { request as rawRequest } from 'node:http';
import { compileFunction } from 'node:vm';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import ts from 'typescript';
import type { AddressInfo } from 'node:net';
import { createBusinessHubServer } from '../src/app.js';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { migrateSqlite, sqliteMigrations } from '../src/db/migrations.js';
import { PostgresRepository, SqliteRepository } from '../src/db/repository.js';

const day = '2026-06-01';
const stamp = '2026-06-02T05:59:59.000Z';
const unit = 10n ** 324n;

function seed(db: DatabaseSync) {
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?)').run('u', 'u@fixture.invalid', 'User', 'fixture', stamp);
  db.prepare('INSERT INTO tenants (id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)').run('t','Fixture','fixture',stamp,stamp);
  db.prepare('INSERT INTO memberships (id,tenant_id,user_id,role,status,created_at) VALUES (?,?,?,?,?,?)')
    .run('m','t','u','owner','active',stamp);
  db.prepare('INSERT INTO custom_ai_workspace VALUES (?,?,?,?)').run('t',1,100,'America/Denver');
  db.prepare('INSERT INTO custom_ai_daily_spend VALUES (?,?,?,?)').run('t','u',day,(100n * unit).toString());
  for (const threshold of [80,100])
    db.prepare('INSERT INTO custom_ai_threshold_alerts VALUES (?,?,?,?)').run('t',day,threshold,1);
}

it('enforces the migration 009 ledger, constraints, foreign keys and ordered indexes', () => {
  const db = new DatabaseSync(':memory:');
  try {
    migrateSqlite(db);
    const ledger = db.prepare('SELECT version,name,checksum FROM schema_migrations ORDER BY version').all();
    expect(ledger.map(row => row.version)).toEqual([1,2,3,4,5,6,7,8,9,10]);
    const checksum = createHash('sha256').update('9:custom-ai-alert-acks\n' + sqliteMigrations[8].sql.replaceAll('\r\n','\n')).digest('hex');
    expect(ledger[8]).toEqual({ version: 9, name: 'custom-ai-alert-acks', checksum });
    const columns = db.prepare('PRAGMA table_info(custom_ai_alert_acks)').all();
    expect(columns.map(row => [row.name,row.notnull,row.pk])).toEqual([
      ['tenant_id',1,1],['user_id',1,2],['local_day',1,3],['threshold',1,4],['acknowledged_at',1,0],
    ]);
    for (const [suffix, keys] of [['event',['tenant_id','local_day','threshold']],['user',['user_id']]] as const) {
      expect(db.prepare(`PRAGMA index_info(custom_ai_alert_acks_${suffix}_idx)`).all().map(row => row.name)).toEqual(keys);
    }
    const foreign = db.prepare('PRAGMA foreign_key_list(custom_ai_alert_acks)').all();
    expect(foreign.map(row => [row.table,row.from,row.to,row.on_delete])).toEqual(expect.arrayContaining([
      ['users','user_id','id','CASCADE'], ...['tenant_id','local_day','threshold'].map(key => ['custom_ai_threshold_alerts',key,key,'CASCADE']),
    ]));
    expect(foreign).toHaveLength(4);
    seed(db);
    const insert = db.prepare('INSERT INTO custom_ai_alert_acks VALUES (?,?,?,?,?)');
    const valid = ['t','u',day,80,stamp];
    insert.run(...valid);
    expect(() => insert.run(...valid)).toThrow(/UNIQUE/);
    for (const [index,value,error] of [[1,'missing',/FOREIGN KEY/],[2,'2026-06-03',/FOREIGN KEY/],
      [2,'short',/CHECK/],[3,81,/CHECK/],[4,'',/CHECK/]] as const) {
      const args = [...valid]; args[index] = value;
      expect(() => insert.run(...args)).toThrow(error);
    }
    for (let i = 0; i < valid.length; i++)
      expect(() => insert.run(...valid.map((value,index) => index === i ? null : value))).toThrow(/NOT NULL/);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally { db.close(); }
});

it('rolls back a failing 009 and preserves seeded 008 spend and events across reopenings', async () => {
  const dir = mkdtempSync(join(tmpdir(),'b7c-upgrade-'));
  const file = join(dir,'fixture.sqlite');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(stamp));
  try {
    const before = new DatabaseSync(file);
    const ledgerSql = 'SELECT * FROM schema_migrations WHERE version < 9 ORDER BY version';
    const earlier = sqliteMigrations.slice(0,8);
    const oldLedger = (() => {
      try {
        migrateSqlite(before,earlier);
        seed(before);
        const original = before.prepare(ledgerSql).all();
        const broken = { ...sqliteMigrations[8], sql: sqliteMigrations[8].sql + '; SELECT * FROM missing_fixture;' };
        expect(() => migrateSqlite(before,[...earlier,broken])).toThrow(/missing_fixture/);
        expect(before.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'custom_ai_alert_acks%'").all()).toEqual([]);
        expect(before.prepare('SELECT version FROM schema_migrations WHERE version=9').all()).toEqual([]);
        return original;
      } finally { before.close(); }
    })();
    for (let restart = 0; restart < 2; restart++) {
      const repo = new SqliteRepository(file);
      try {
        expect(repo.db.prepare(ledgerSql).all()).toEqual(oldLedger);
        expect(repo.db.prepare('SELECT * FROM custom_ai_alert_acks').all()).toEqual([]);
        expect((await repo.customAi({ tenantId:'t',userId:'u',action:{kind:'alertsSummary'} })).alerts)
          .toEqual([80,100].map(threshold => ({ threshold,localDay:day,totalUsdMicros:100 })));
      } finally { await repo.close(); }
    }
  } finally { vi.useRealTimers(); rmSync(dir,{ recursive:true,force:true }); }
});

it('claims each threshold once per manager, uses exact spend and enforces local midnight', async () => {
  const repo = new SqliteRepository();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(stamp));
  try {
    seed(repo.db);
    const ack = (threshold: 80 | 100, localDay = day, userId = 'u') =>
      repo.customAi({ tenantId:'t',userId,action:{kind:'ackAlert',localDay,threshold} });
    const read = async (userId = 'u') => {
      const changes = () => repo.db.prepare('SELECT total_changes() AS count').get()?.count;
      const before = changes();
      repo.db.exec('PRAGMA query_only=ON');
      try { return (await repo.customAi({ tenantId:'t',userId,action:{kind:'alertsSummary'} })).alerts; }
      finally { repo.db.exec('PRAGMA query_only=OFF'); expect(changes()).toBe(before); }
    };
    const spend = (units: bigint) => repo.db.prepare('UPDATE custom_ai_daily_spend SET spend_units=?').run(units.toString());
    for (const threshold of [80,100] as const) {
      spend(BigInt(threshold)*unit - 1n);
      expect(await read()).toEqual([]);
      await expect(ack(threshold)).rejects.toMatchObject({ code:'ALERT_NOT_ACTIVE' });
      spend(BigInt(threshold)*unit);
      const alert = {localDay:day, threshold,totalUsdMicros:threshold};
      expect(await read()).toEqual([alert]);
      expect(await ack(threshold)).toEqual({claimed:true,alert});
      expect(await read()).toEqual([]);
      expect(await ack(threshold)).toEqual({claimed:false,alert:null});
    }
    const admin = await repo.upsertMemberRole({ tenantId:'t',email:'admin@fixture.invalid',role:'editor',password:'fixture-password' });
    await expect(ack(80,day,admin.userId)).rejects.toMatchObject({code:'PERMISSION_DENIED'});
    await repo.upsertMemberRole({tenantId:'t',email:'admin@fixture.invalid',role:'admin'});
    expect(await read(admin.userId)).toHaveLength(2);
    expect(await ack(80,day,admin.userId)).toMatchObject({claimed:true});
    repo.db.prepare("DELETE FROM memberships WHERE user_id=?").run(admin.userId);
    expect(repo.db.prepare('SELECT threshold FROM custom_ai_alert_acks WHERE user_id=?').all(admin.userId)).toEqual([{threshold:80}]);
    await expect(ack(80,day,admin.userId)).rejects.toMatchObject({code:'PERMISSION_DENIED'});
    await repo.upsertMemberRole({tenantId:'t',email:'admin@fixture.invalid',role:'admin'});
    expect(await ack(80,day,admin.userId)).toEqual({claimed:false,alert:null});
    expect(await ack(100,day,admin.userId)).toMatchObject({claimed:true});
    repo.db.prepare('DELETE FROM custom_ai_threshold_alerts WHERE threshold=80').run();
    expect(repo.db.prepare('SELECT user_id,threshold FROM custom_ai_alert_acks ORDER BY user_id').all())
      .toEqual(['u',admin.userId].sort().map(user_id=>({user_id,threshold:100})));
    repo.db.prepare('DELETE FROM users WHERE id=?').run(admin.userId);
    expect(repo.db.prepare('SELECT user_id FROM custom_ai_alert_acks').all()).toEqual([{user_id:'u'}]);
    vi.setSystemTime(new Date('2026-06-02T06:00:00Z'));
    await expect(ack(80)).rejects.toMatchObject({code:'ALERT_NOT_ACTIVE'});
    expect(await read()).toEqual([]);
    repo.db.prepare('DELETE FROM custom_ai_threshold_alerts WHERE threshold=80').run();
    expect(repo.db.prepare('SELECT threshold FROM custom_ai_alert_acks').all()).toEqual([{threshold:100}]);
    expect(repo.db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally { vi.useRealTimers(); await repo.close(); }
});

it('matches PostgreSQL DDL and serializes PostgreSQL claims with bound recipient keys', async () => {
  const normalize = (sql: string) => sql.replace(/\s+/g,' ').trim();
  expect(normalize(readFileSync('sql/postgres-schema.sql','utf8'))).toContain(normalize(sqliteMigrations[8].sql));
  function ddl(sql: string) {
    const statements = sql.match(/CREATE (?:TABLE|INDEX) IF NOT EXISTS custom_ai_alert_acks(?:_\w+)?\s+[^;]+;/gi);
    expect(statements).toHaveLength(3);
    const db = new DatabaseSync(':memory:');
    try {
      db.exec(statements!.join('\n'));
      return {
        columns: db.prepare('PRAGMA table_info(custom_ai_alert_acks)').all(),
        foreignKeys: db.prepare('PRAGMA foreign_key_list(custom_ai_alert_acks)').all(),
        indexes: ['event','user'].map(key => db.prepare('PRAGMA index_info(custom_ai_alert_acks_'+key+'_idx)').all()),
        checks: normalize(statements![0]).match(/CHECK \((?:[^()]|\([^()]*\))*\)/g),
      };
    } finally { db.close(); }
  }
  const parsed = ddl(sqliteMigrations[8].sql);
  expect(parsed.checks).toHaveLength(3);
  expect(parsed.columns.map(row => row.type)).toEqual(['TEXT','TEXT','TEXT','INTEGER','TEXT']);
  expect(ddl(readFileSync('sql/postgres-schema.sql','utf8'))).toEqual(parsed);
  let signalCommit!: () => void;
  let rejectCommit!: (reason: Error) => void;
  const committing = new Promise<void>(resolve => { signalCommit = resolve; });
  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    if (sql.includes('JOIN tenants')) return { rows: [{role:'admin'}] };
    if (sql.includes('FROM custom_ai_workspace')) return { rows: [{enabled:1,timezone:'America/Denver',ceiling_usd_micros:100}] };
    if (sql.includes('NOT EXISTS')) {
      expect(sql.replace(/\s+/g,' ')).toMatch(/tenant_id = \$1 AND a.local_day = \$2.*k.user_id = \$3/);
      expect(params).toEqual(['t',day,'u']);
      return {rows:[{threshold:80}]};
    }
    if (sql.includes('SELECT spend_units')) return {rows:[{spend_units:String(90n*unit)}]};
    if (sql.includes('INSERT INTO custom_ai_alert_acks')) {
      expect(params).toEqual(['t','u',day,80,stamp]);
      expect(sql).toMatch(/RETURNING threshold/);
      return {rows:inserted};
    }
    if (sql === 'COMMIT' && failCommit) {
      signalCommit();
      await new Promise<void>((_,reject) => { rejectCommit = reject; });
    }
    return {rows:[]};
  });
  let inserted = [{threshold:80}];
  let failCommit = false;
  const release = vi.fn();
  const repo = Object.assign(Object.create(PostgresRepository.prototype), { pool:{connect: async () => ({query,release})} }) as PostgresRepository;
  vi.useFakeTimers({toFake:['Date']});
  vi.setSystemTime(new Date(stamp));
  try {
    const actor = {tenantId:'t',userId:'u'};
    await repo.customAi({...actor,action:{kind:'alertsSummary'}});
    const antiJoin = query.mock.calls.filter(([sql])=>sql.includes('NOT EXISTS'));
    expect(antiJoin).toHaveLength(1);
    expect(normalize(antiJoin[0][0])).toContain('NOT EXISTS ( SELECT 1 FROM custom_ai_alert_acks k WHERE k.tenant_id = a.tenant_id AND k.user_id = $3 AND k.local_day = a.local_day AND k.threshold = a.threshold ) ORDER BY a.threshold');
    expect(query.mock.calls[0]).toEqual(['BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY']);
    expect(query.mock.calls.at(-1)).toEqual(['COMMIT']);
    expect(release).toHaveBeenCalledTimes(1);
    expect(query.mock.calls.map(([sql]) => sql).join(' ')).not.toMatch(/FOR UPDATE|INSERT|DELETE|UPDATE /);
    const claim = () => repo.customAi({...actor,action:{kind:'ackAlert',localDay:day,threshold:80}});
    query.mockClear();
    expect(await claim()).toEqual({claimed:true,alert:{localDay:day,threshold:80,totalUsdMicros:90}});
    expect(query.mock.calls.slice(0,4)).toEqual([
      ['BEGIN'],
      ['SELECT id FROM tenants WHERE id=$1 FOR UPDATE',['t']],
      ['SELECT role FROM memberships WHERE tenant_id=$1 AND user_id=$2 FOR UPDATE',['t','u']],
      ['SELECT revision FROM tenant_workspaces WHERE tenant_id=$1 FOR UPDATE',['t']],
    ]);
    expect(release).toHaveBeenCalledTimes(2);
    expect(query.mock.calls.at(-1)?.[0]).toBe('COMMIT');
    inserted=[];
    expect(await claim()).toEqual({claimed:false,alert:null});
    expect(query.mock.calls.at(-1)).toEqual(['COMMIT']);
    expect(release).toHaveBeenCalledTimes(3);
    for (const rows of [[{threshold:100}],[{threshold:80},{threshold:80}]]) {
      inserted=rows;
      await expect(claim()).rejects.toMatchObject({code:'ALERTS_UNAVAILABLE'});
      expect(query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
    }
    inserted=[{threshold:80}];
    failCommit=true;
    let settled = false;
    const pending = claim().finally(() => { settled = true; });
    await committing;
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(settled).toBe(false);
    expect(release).toHaveBeenCalledTimes(5);
    rejectCommit(new Error('commit fixture'));
    await expect(pending).rejects.toThrow('commit fixture');
    expect(query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
    expect(release).toHaveBeenCalledTimes(6);
  } finally { vi.useRealTimers(); }
});

it('validates POST before claiming and arbitrates independent authenticated connections', async () => {
  const dir = mkdtempSync(join(tmpdir(),'b7c-race-'));
  const repos = [0,1].map(() => new SqliteRepository(join(dir,'race.sqlite')));
  const servers = repos.map(repo => createBusinessHubServer({repo, corsOrigins:["http://trusted.invalid"]}));
  vi.useFakeTimers({toFake:['Date']});
  vi.setSystemTime(new Date(stamp));
  try {
    seed(repos[0].db);
    const tokens = await Promise.all(repos.map(repo => repo.createSession('u','t')));
    const urls = await Promise.all(servers.map(async server => {
      await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve));
      return 'http://127.0.0.1:'+ (server.address() as AddressInfo).port + '/api/v1/tenants/t/ai/custom-alerts';
    }));
    const valid = {localDay:day,threshold:80};
    async function request(index: number, body?: string, type='application/json', token=tokens[index], query='') {
      const headers = new Headers();
      if (type) headers.set('content-type',type);
      if (token) headers.set('authorization','Bearer '+token);
      const res = await fetch(urls[index]+(body === undefined ? '' : '/ack')+query,{
        method:body === undefined ? 'GET':'POST',headers,body:body === undefined ? undefined : Buffer.from(body),
      });
      expect(res.headers.get('cache-control')).toBe('private, no-store');
      return {status:res.status,body:await res.json()};
    }
    const messages: Record<string,string> = {
      SESSION_EXPIRED:'登录会话无效或已过期，请重新登录', UNAUTHENTICATED:'请先登录服务端会话',
      TENANT_ACCESS_DENIED:'拒绝访问：你没有该商家租户的成员权限', SERVER_BUSY:'Insufficient memory to process requests',
    };
    async function error(result: ReturnType<typeof request>, status: number, code: string, message = messages[code] ?? code) {
      const res = await result;
      expect(res.status).toBe(status);
      expect(res.body).toEqual({error:{code,message}});
    }
    for (const type of ['', 'text/plain']) await error(request(0,'{}',type),415,'UNSUPPORTED_MEDIA_TYPE');
    for (const body of ['', '  ', '{']) await error(request(0,body),400,'INVALID_JSON');
    for (const value of [null,[],{}, {...valid,userId:'u'}, {...valid,configRef:'private'}, {...valid,amount:0}, {...valid,acknowledgedAt:stamp}, {threshold:80}, {...valid,threshold:90}, {...valid,threshold:'80'}, {...valid,threshold:80.5},
      {...valid,localDay:'2026-02-30'}, {...valid,localDay:stamp}]) {
      await error(request(0,JSON.stringify(value)),422,'VALIDATION_FAILED');
      await expect(repos[0].customAi({tenantId:'t',userId:'u',action:{kind:'ackAlert',...value} as never})).rejects.toMatchObject({code:'VALIDATION_FAILED'});
      expect(repos[0].db.prepare('SELECT threshold FROM custom_ai_alert_acks').all()).toEqual([]);
    }
    await expect(repos[0].customAi({tenantId:'t',userId:'u',action:{kind:'ackAlert',...valid,threshold:80,extra:true} as never}))
      .rejects.toMatchObject({code:'VALIDATION_FAILED'});
    for (const body of [undefined,'{']) {
      await error(request(0,body,'application/json','','?invalid'),401,'UNAUTHENTICATED');
      await error(request(0,body,'application/json',tokens[0],'?invalid'),422,'INVALID_AI_CONTEXT');
    }
    const bare = await new Promise<unknown>((resolve,reject) => {
      const url = new URL(urls[0]);
      const req = rawRequest({hostname:url.hostname,port:url.port,path:url.pathname+'/ack?',method:'POST',
        headers:{authorization:'Bearer '+tokens[0],'content-type':'application/json'}}, res => {
        let bytes = '';
        res.setEncoding('utf8').on('data', chunk => { bytes += chunk; }).on('end', () => {
          resolve([res.statusCode,res.headers['cache-control'],JSON.parse(bytes)]);
        }).on('error',reject);
      });
      req.on('error',reject).end('{');
    });
    expect(bare).toEqual([422,'private, no-store',{error:{code:'INVALID_AI_CONTEXT',message:'INVALID_AI_CONTEXT'}}]);
    const expired = await repos[0].createSession('u','t');
    repos[0].db.prepare("UPDATE sessions SET expires_at=? WHERE token_hash=?").run('2000-01-01',createHash('sha256').update(expired).digest('hex'));
    const foreign = await repos[0].registerUserWithTenant({email:'foreign@fixture.invalid',password:'fixture-password',displayName:'Foreign',tenantName:'Other'});
    const foreignToken = await repos[0].createSession(foreign.user.id,foreign.tenant.id);
    for (const body of [undefined,'{']) {
      await error(request(0,body,'application/json',expired),401,'SESSION_EXPIRED');
      await error(request(0,body,'application/json',foreignToken,'?invalid'),403,'TENANT_ACCESS_DENIED');
      for (const role of ['viewer','editor']) {
        repos[0].db.prepare("UPDATE memberships SET role=? WHERE id='m'").run(role);
        await error(request(0,body,'application/json',tokens[0],'?invalid'),403,'PERMISSION_DENIED',`权限不足：当前角色「${role}」缺少动作权限「tenant:manage」`);
      }
      repos[0].db.exec("UPDATE memberships SET role='owner' WHERE id='m'");
    }
    await repos[0].upsertMemberRole({tenantId:'t',email:foreign.user.email,role:'admin'});
    for (const mode of ['inactive member','inactive tenant','suspended tenant']) {
      if (mode === 'inactive member') repos[0].db.prepare("UPDATE memberships SET status='inactive' WHERE tenant_id='t' AND user_id=?").run(foreign.user.id);
      else repos[0].db.prepare("UPDATE tenants SET status=? WHERE id='t'").run(mode === 'suspended tenant' ? 'suspended' : 'inactive');
      for (const body of [undefined,'{']) await error(request(0,body,'application/json',foreignToken,'?invalid'),403,'TENANT_ACCESS_DENIED',
        mode === 'inactive member' ? messages.TENANT_ACCESS_DENIED : 'Active tenant required');
      repos[0].db.prepare("UPDATE memberships SET status='active' WHERE tenant_id='t' AND user_id=?").run(foreign.user.id);
      repos[0].db.exec("UPDATE tenants SET status='active' WHERE id='t'");
    }
    const csrf = await fetch(urls[0]+'/ack',{method:'POST',headers:{cookie:'bhs_session='+tokens[0],origin:'http://other.invalid'},body:'{'});
    expect(csrf.headers.get('cache-control')).toBe('private, no-store');
    expect(csrf.status).toBe(403);
    expect(await csrf.json()).toEqual({error:{code:'CSRF_ORIGIN_MISMATCH',message:'拒绝跨站状态变更请求：Origin 不在受信任白名单内'}});
    const post = (index: number) => request(index,JSON.stringify(valid),'Application/Json; Charset=UTF-8');
    for (const stale of ['2026-05-31','2026-06-02'])
      await error(request(0,JSON.stringify({...valid,localDay:stale})),409,'ALERT_NOT_ACTIVE');
    const db = repos[0].db;
    const invoke = repos[0].customAi.bind(repos[0]);
    for (const body of [undefined,JSON.stringify(valid)]) {
      vi.spyOn(repos[0],'customAi').mockImplementationOnce(async input => {
        db.exec("UPDATE memberships SET role='viewer' WHERE id='m'");
        return invoke(input);
      });
      await error(request(0,body),403,'PERMISSION_DENIED');
      await expect(invoke({tenantId:'t',userId:'u',action:{kind:'ackAlert',...valid,threshold:80}})).rejects.toMatchObject({code:'PERMISSION_DENIED'});
      db.exec("UPDATE memberships SET role='owner' WHERE id='m'");
    }
    db.exec("UPDATE memberships SET role='admin' WHERE id='m'");
    for (const setup of [
      'DELETE FROM custom_ai_workspace',
      'UPDATE custom_ai_workspace SET ceiling_usd_micros=NULL',
      'DELETE FROM custom_ai_threshold_alerts WHERE threshold=80',
    ]) {
      db.exec(setup);
      const view = await readOnly(0);
      expect(view.status).toBe(200);
      expect(view.body.alerts.map((item:{threshold:number})=>item.threshold)).toEqual(setup.includes('threshold=80') ? [100] : []);
      await error(post(0),409,'ALERT_NOT_ACTIVE');
      db.exec("INSERT OR REPLACE INTO custom_ai_workspace VALUES ('t',1,100,'America/Denver')");
      db.prepare('INSERT OR IGNORE INTO custom_ai_threshold_alerts VALUES (?,?,80,1)').run('t',day);
    }
    db.exec('UPDATE custom_ai_workspace SET enabled=0');
    await error(post(0),409,'ALERT_NOT_ACTIVE');
    db.exec('UPDATE custom_ai_workspace SET enabled=1,ceiling_usd_micros=200');
    await error(post(0),409,'ALERT_NOT_ACTIVE');
    db.exec('UPDATE custom_ai_workspace SET ceiling_usd_micros=100');
    expect(db.prepare('SELECT * FROM custom_ai_alert_acks').all()).toEqual([]);
    async function readOnly(index: number) {
      const connection = repos[index].db;
      const snapshot = () => ['sessions','custom_ai_audit','custom_ai_threshold_alerts','custom_ai_alert_acks','custom_ai_daily_spend'].map(table =>
        connection.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
      const before = snapshot();
      const changes = () => connection.prepare('SELECT total_changes() AS n').get()?.n;
      const count = changes();
      const exec = vi.spyOn(connection,'exec');
      connection.exec('PRAGMA query_only=ON');
      try {
        const result = await request(index);
        expect(exec.mock.calls.map(([sql])=>sql).filter(sql=>/^BEGIN/i.test(sql))).toEqual(['BEGIN']);
        expect(snapshot()).toEqual(before);
        expect(changes()).toBe(count);
        return result;
      } finally { exec.mockRestore(); connection.exec('PRAGMA query_only=OFF'); }
    }
    async function checkReads(thresholds: number[], totalUsdMicros: number) {
      const expected = {status:200,body:{enabled:true,ceilingMicros:100,timezone:'America/Denver',localDay:day,
        alerts:thresholds.map(threshold=>({localDay:day,threshold,totalUsdMicros}))}};
      const reads = await Promise.all([readOnly(0),readOnly(1)]);
      expect(reads).toEqual([expected,expected]);
      return reads[0].body;
    }
    for (const [units,thresholds,total] of [
      [80n*unit-1n,[],80],[80n*unit,[80],80],[100n*unit-1n,[80],100],[100n*unit,[80,100],100],
    ] as const) {
      db.prepare('UPDATE custom_ai_daily_spend SET spend_units=?').run(String(units));
      await checkReads([...thresholds],total);
    }
    const staleView = await checkReads([80,100],100);
    db.exec("UPDATE memberships SET role='owner' WHERE id='m'");
    await checkReads([80,100],100);
    db.prepare('UPDATE custom_ai_daily_spend SET spend_units=?').run(String(105n*unit));
    const held = new DatabaseSync(join(dir,'race.sqlite'),{readOnly:true});
    const results = await (async () => {
      try {
        held.exec('BEGIN');
        const rows = held.prepare('SELECT threshold FROM custom_ai_alert_acks');
        expect(rows.all()).toEqual([]);
        const race = await Promise.all([post(0),post(1)]);
        expect(rows.all()).toEqual([]);
        held.exec('COMMIT');
        expect(rows.all()).toEqual([{threshold:80}]);
        return race;
      } finally { held.close(); }
    })();
    expect(results.map(r=>r.status)).toEqual([200,200]);
    expect(results.map(r=>r.body)).toEqual(expect.arrayContaining([
      {claimed:true,alert:{...valid,totalUsdMicros:105}},{claimed:false,alert:null},
    ]));
    expect(staleView.alerts[0]).toEqual({...valid,totalUsdMicros:100});
    const winner = results.findIndex(result => result.body.claimed);
    expect((await post(winner)).body).toEqual({claimed:false,alert:null});
    expect(db.prepare('SELECT threshold,acknowledged_at FROM custom_ai_alert_acks').all()).toEqual([{threshold:80,acknowledged_at:stamp}]);
    await checkReads([100],105);
    db.exec("UPDATE memberships SET role='admin' WHERE id='m'");
    const high = JSON.stringify({...valid,threshold:100});
    db.exec("CREATE TEMP TRIGGER fail_ack BEFORE INSERT ON custom_ai_alert_acks BEGIN SELECT RAISE(ABORT,'fixture'); END");
    await error(request(0,high),503,'ALERTS_UNAVAILABLE');
    expect(db.prepare('SELECT threshold FROM custom_ai_alert_acks').all()).toEqual([{threshold:80}]);
    db.exec('DROP TRIGGER fail_ack');
    expect((await request(0,high)).body).toEqual({claimed:true,alert:{localDay:day,threshold:100,totalUsdMicros:105}});
    await checkReads([],105);
    vi.setSystemTime(new Date('2026-06-02T05:59:59.500Z'));
    for (const policy of ['enabled=0','enabled=1,ceiling_usd_micros=200']) {
      db.exec('UPDATE custom_ai_workspace SET '+policy);
      for (const result of await Promise.all([post(0),post(1)])) {
        expect(result).toEqual({status:200,body:{claimed:false,alert:null}});
      }
    }
    db.exec('UPDATE custom_ai_workspace SET ceiling_usd_micros=100');
    expect(db.prepare('SELECT acknowledged_at FROM custom_ai_alert_acks WHERE threshold=80').all()).toEqual([{acknowledged_at:stamp}]);
    const reopened = new SqliteRepository(join(dir,'race.sqlite'));
    const limited = createBusinessHubServer({repo:reopened,rateLimitPerMinute:1});
    try {
      const fresh = await reopened.createSession('u','t');
      await new Promise<void>(done => limited.listen(0,'127.0.0.1',done));
      const url = 'http://127.0.0.1:'+(limited.address() as AddressInfo).port+'/api/v1/tenants/t/ai/custom-alerts/ack';
      const send = () => fetch(url,{method:'POST',headers:{authorization:'Bearer '+fresh,'content-type':'application/json'},body:JSON.stringify(valid)});
      const duplicate = await send();
      expect(duplicate.headers.get('cache-control')).toBe('private, no-store');
      expect(duplicate.status).toBe(200);
      expect(await duplicate.json()).toEqual({claimed:false,alert:null});
      const limitedResponse = await send();
      expect(limitedResponse.headers.get('cache-control')).toBe('private, no-store');
      expect(limitedResponse.status).toBe(429);
      const limitedBody = {error:{code:'RATE_LIMITED',message:'请求过于频繁，请稍后再试'}};
      expect(await limitedResponse.json()).toEqual(limitedBody);
      const limitedGet = await fetch(url.slice(0,-4),{headers:{authorization:'Bearer '+fresh}});
      expect(limitedGet.status).toBe(429);
      expect(limitedGet.headers.get('cache-control')).toBe('private, no-store');
      expect(await limitedGet.json()).toEqual(limitedBody);
    } finally {
      await new Promise<void>(done => {limited.close(()=>done());limited.closeAllConnections();});
      await reopened.close();
    }
    const mock=vi.spyOn(repos[0],'customAi');
    for (const bad of [{claimed:true,alert:null},{claimed:false,alert:valid},{claimed:false,alert:null,extra:true},
      {claimed:true,alert:{...valid,threshold:100,totalUsdMicros:105}},
      {claimed:true,alert:{...valid,localDay:'2026-06-02',totalUsdMicros:105}},
      {claimed:true,alert:{...valid,totalUsdMicros:105,userId:'private'}}]) {
      mock.mockResolvedValueOnce(bad);
      await error(post(0),503,'ALERTS_UNAVAILABLE');
    }
    const summary = (await request(0)).body;
    mock.mockResolvedValueOnce({...summary,configRef:'private fixture'});
    await error(request(0),503,'ALERTS_UNAVAILABLE');
    const logs = [vi.spyOn(console,'warn'),vi.spyOn(console,'error'),vi.spyOn(console,'log')];
    const markers = ['fixture-user-id','fixture-config-ref','fixture-credential','fixture-personal-spend'];
    for (const body of [undefined,JSON.stringify(valid)]) {
      mock.mockRejectedValueOnce(new Error(markers.join(' ')));
      await error(request(0,body),503,'ALERTS_UNAVAILABLE');
    }
    for (const log of logs) for (const marker of markers) expect(JSON.stringify(log.mock.calls)).not.toContain(marker);
    vi.spyOn(process,'availableMemory').mockReturnValueOnce(0);
    await error(post(0),503,'SERVER_BUSY');
  } finally {
    vi.restoreAllMocks();
    vi.useRealTimers();
    await Promise.all(servers.map(server => new Promise<void>(resolve => { server.close(()=>resolve()); server.closeAllConnections(); })));
    await Promise.all(repos.map(repo => repo.close()));
    rmSync(dir,{recursive:true,force:true});
  }
});


// Run each edited module in memory against the matching build's dependencies.
function mutatedModule<T>(name: string, before: string, after: string): T {
  const source = readFileSync('src/' + name + '.ts', 'utf8').replaceAll('\r\n','\n');
  expect(source.split(before)).toHaveLength(2);
  const { outputText } = ts.transpileModule(source.replace(before, after), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const filename = resolve('dist', name + '.js');
  const exports = {};
  compileFunction(outputText, ['require', 'exports'], { filename })(createRequire(filename), exports);
  return exports as T;
}

it.each([
  ['removed suppression', 'k.tenant_id = a.tenant_id AND k.user_id = ?', '0 AND k.user_id = ?'],
  ['cross-user suppression', 'k.user_id = ?', '? IS NOT NULL'],
  ['duplicate winner', 'return customSpendAlertAckResponseSchema.parse({ claimed: false, alert: null });\n      }',
    'return { claimed: true, alert: { localDay, threshold: action.threshold, totalUsdMicros: 100 } };\n      }'],
  ['rounded display', 'totalUnits * 100n >= ceilingUnits * BigInt(threshold)',
    'Math.round(Number(totalUnits.toString() + "e-324")) * 100 >= ceilingMicros * threshold'],
])('detects the %s mutation in a disposable database', async (kind, before, replacement) => {
  const { SqliteRepository: Mutant } = mutatedModule<typeof import('../src/db/repository.js')>('db/repository', before, replacement);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(stamp));
  try {
    for (const Repository of [SqliteRepository, Mutant]) {
      const repo = new Repository();
      try {
        seed(repo.db);
        const claim = () => repo.customAi({ userId:'u',tenantId:'t',action:{ kind:'ackAlert',localDay:day,threshold:80 } });
        const visible = async (userId = 'u') => (await repo.customAi({
          tenantId: 't', userId, action: { kind: 'alertsSummary' },
        })).alerts.map((item: {threshold:number}) => item.threshold);
        await claim();
        let actual: unknown;
        let expected: unknown;
        if (kind === 'duplicate winner') {
          actual = await claim();
          expected = { claimed: false, alert: null };
        } else if (kind === 'cross-user suppression') {
          const admin = await repo.upsertMemberRole({ tenantId:'t',email:'other@fixture.invalid',role:'admin',password:'fixture-password' });
          actual = await visible(admin.userId);
          expected = [80,100];
        } else if (kind === 'rounded display') {
          repo.db.prepare('UPDATE custom_ai_daily_spend SET spend_units=?').run(String(100n * unit - 1n));
          actual = await visible();
          expected = [];
        } else {
          actual = await visible();
          expected = [100];
        }
        if (Repository === Mutant) expect(actual).not.toEqual(expected);
        else expect(actual).toEqual(expected);
      } finally { await repo.close(); }
    }
  } finally { vi.useRealTimers(); }
});

it('detects fallthrough in the route status mapper', () => {
  const app = readFileSync('src/app.ts', 'utf8');
  const ast = ts.createSourceFile('app.ts', app, ts.ScriptTarget.Latest, true);
  const mapper = ast.statements.find(statement => ts.isFunctionDeclaration(statement) && statement.name?.text === 'aiSettingsStatus')!;
  const source = ts.transpile(mapper.getText(ast));
  const inactiveCase = 'case "ALERT_NOT_ACTIVE":';
  expect(source.split(inactiveCase)).toHaveLength(2);
  const status = (body: string) => compileFunction(body + '; return aiSettingsStatus(code);', ['code'])('ALERT_NOT_ACTIVE');
  expect(status(source)).toBe(409);
  expect(status(source.replace(inactiveCase, ''))).toBe(503);
});

it('isolates tenant claims and restores suppression across role and policy-day changes', async () => {
  const repo = new SqliteRepository();
  vi.useFakeTimers({toFake:['Date']});
  vi.setSystemTime(new Date(stamp));
  try {
    const db = repo.db;
    seed(db);
    db.prepare('INSERT INTO tenants (id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)').run('other','Other','other',stamp,stamp);
    db.prepare('INSERT INTO memberships (id,tenant_id,user_id,role,status,created_at) VALUES (?,?,?,?,?,?)')
      .run('m2','other','u','admin','active',stamp);
    db.exec("INSERT INTO custom_ai_workspace SELECT 'other',enabled,ceiling_usd_micros,timezone FROM custom_ai_workspace");
    db.prepare('INSERT INTO custom_ai_threshold_alerts VALUES (?,?,?,?)').run('other',day,80,1);
    db.prepare('INSERT INTO custom_ai_daily_spend VALUES (?,?,?,?)').run('other','u',day,String(100n*unit));
    const call = (tenantId: string, action: Parameters<typeof repo.customAi>[0]['action']) => repo.customAi({tenantId,userId:'u',action});
    const claim = (tenant: string, localDay = day) => call(tenant,{kind:'ackAlert',threshold:80,localDay});
    const history = await call('t',{kind:'alerts'});
    for (const tenant of ['t','other']) expect(await claim(tenant)).toMatchObject({claimed:true});
    db.exec("UPDATE memberships SET role='editor' WHERE id='m'");
    await expect(claim('t')).rejects.toMatchObject({code:'PERMISSION_DENIED'});
    db.exec("UPDATE memberships SET role='admin' WHERE id='m'");
    db.exec("UPDATE custom_ai_workspace SET ceiling_usd_micros=200 WHERE tenant_id='t'");
    db.exec("UPDATE custom_ai_workspace SET ceiling_usd_micros=100 WHERE tenant_id='t'");
    expect(await claim('t')).toEqual({claimed:false,alert:null});
    db.exec("UPDATE custom_ai_workspace SET timezone='UTC' WHERE tenant_id='t'");
    await expect(claim('t')).rejects.toMatchObject({code:'ALERT_NOT_ACTIVE'});
    db.exec("UPDATE custom_ai_workspace SET timezone='America/Denver' WHERE tenant_id='t'");
    expect(await claim('t')).toEqual({claimed:false,alert:null});
    expect(await call('t',{kind:'alerts'})).toEqual(history);
    vi.setSystemTime(new Date('2026-06-02T06:00:00Z'));
    await expect(claim('t')).rejects.toMatchObject({code:'ALERT_NOT_ACTIVE'});
    db.prepare('INSERT INTO custom_ai_threshold_alerts VALUES (?,?,?,?)').run('t','2026-06-02',80,1);
    db.prepare('INSERT INTO custom_ai_daily_spend VALUES (?,?,?,?)').run('t','u','2026-06-02',String(80n*unit));
    expect(await claim('t','2026-06-02')).toMatchObject({claimed:true});
    for (const [instant,expected] of [
      ['2026-03-08T08:59:59Z','2026-03-08'],['2026-03-08T09:00:00Z','2026-03-08'],
      ['2026-11-01T07:59:59Z','2026-11-01'],['2026-11-01T08:00:00Z','2026-11-01'],
    ]) {
      vi.setSystemTime(new Date(instant));
      expect((await call('t',{kind:'alertsSummary'})).localDay).toBe(expected);
    }
    db.exec("DELETE FROM tenants WHERE id='t'");
    expect(db.prepare('SELECT tenant_id,user_id,threshold FROM custom_ai_alert_acks').all()).toEqual([{tenant_id:'other',user_id:'u',threshold:80}]);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally {vi.useRealTimers();await repo.close();}
});
