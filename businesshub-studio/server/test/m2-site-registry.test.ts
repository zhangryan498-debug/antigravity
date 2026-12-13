import { createListingTick } from "../src/modules/workspace/listingScheduler.js";
import type { AddressInfo } from "node:net";
import * as permissions from "../src/modules/workspace/permissions.js";
import { expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";

it("paginates authorized sites in stable name and id order with bounded limits", async () => {
  const repo = new SqliteRepository();
  const { tenant, user } = await repo.registerUserWithTenant({email:"owner@example.invalid", password:"test-password", displayName:"Owner", tenantName:"Sites"});
  const member = await repo.upsertMemberRole({tenantId:tenant.id, email:"member@example.invalid", password:"test-password", role:"viewer"});
  const ownerToken = await repo.createSession(user.id, tenant.id);
  const token = await repo.createSession(member.userId, tenant.id);
  const insert = repo.db.prepare("INSERT INTO sites (tenant_id,id,slug,name,lifecycle_status,listing_state,draft_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?, ?,?)");
  const grant = repo.db.prepare("INSERT INTO site_role_bindings (tenant_id,site_id,user_id,role,created_by,created_at,updated_at) VALUES (?,?,?,'viewer',?,'2026-01-01','2026-01-01')");
  repo.db.prepare("UPDATE sites SET name='A Default', listing_state='listed' WHERE tenant_id=? AND id='site-default'").run(tenant.id);
  for (let i = 0; i < 49; i++) {
    const id = `site-${String(i).padStart(2,"0")}`;
    insert.run(tenant.id,id,id,i < 30 ? "Duplicate" : `Name ${id}`,i % 2 ? "archived" : "draft",i % 2 ? "unlisted" : "listed","{}","2026-01-01","2026-01-01");
    if (i !== 48) grant.run(tenant.id,id,member.userId,user.id);
  }
  const server = createBusinessHubServer({repo, appEnv:"development"});
  await new Promise<void>(resolve => server.listen(0,"127.0.0.1",resolve));
  const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant.id}/sites`;
  const get = async (query = "", auth = token) => {
    const response = await fetch(root + query, {headers:{Authorization:`Bearer ${auth}`}});
    expect(response.status).toBe(200);
    return await response.json() as {sites:{id:string; name:string; listingState:string; lifecycleStatus:string}[]; nextCursor:string | null; traceId:string};
  };
  try {
    const first = await get();
    expect(first.sites).toHaveLength(25);
    expect(first.traceId).toEqual(expect.any(String));
    expect(first.nextCursor).toEqual(expect.any(String));
    expect(first.nextCursor).not.toContain(first.sites[24].id);
    const second = await get(`?cursor=${encodeURIComponent(first.nextCursor!)}`);
    expect(second.nextCursor).toBeNull();
    const ids = [...first.sites,...second.sites].map(site => site.id);
    expect(ids).toEqual(["site-default",...Array.from({length:48},(_,i) => `site-${String(i).padStart(2,"0")}`)]);
    expect(new Set(ids).size).toBe(49);
    expect(ids).not.toContain("site-48");
    const maximum = await get("?limit=50",ownerToken);
    expect(maximum.sites).toHaveLength(50);
    expect(maximum.nextCursor).toBeNull();
    const small = await get("?limit=2");
    expect(small.sites).toHaveLength(2);
    expect(small.nextCursor).toEqual(expect.any(String));
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await repo.close();
  }
});

it("filters the visible directory by query, listing state and lifecycle status", async () => {
  const repo = new SqliteRepository();
  const { tenant, user } = await repo.registerUserWithTenant({email:"owner@example.invalid", password:"test-password", displayName:"Owner", tenantName:"Sites"});
  const member = await repo.upsertMemberRole({tenantId:tenant.id, email:"member@example.invalid", password:"test-password", role:"viewer"});
  const token = await repo.createSession(member.userId,tenant.id);
  const insert = repo.db.prepare("INSERT INTO sites (tenant_id,id,slug,name,lifecycle_status,listing_state,draft_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?, ?,?)");
  for (const [id,name,lifecycle,listing] of [["match","Needle One","draft","listed"],["other-state","Needle Two","archived","unlisted"],["hidden","Needle Hidden","draft","listed"]]) {
    insert.run(tenant.id,id,id,name,lifecycle,listing,"{}","2026-01-01","2026-01-01");
    if (id !== "hidden") repo.db.prepare("INSERT INTO site_role_bindings (tenant_id,site_id,user_id,role,created_by,created_at,updated_at) VALUES (?,?,?,'viewer',?,'2026-01-01','2026-01-01')").run(tenant.id,id,member.userId,user.id);
  }
  const server = createBusinessHubServer({repo,appEnv:"development"});
  await new Promise<void>(resolve => server.listen(0,"127.0.0.1",resolve));
  try {
    const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant.id}/sites`;
    const ids = async (query:string) => {
      const response = await fetch(root + query,{headers:{Authorization:`Bearer ${token}`}});
      expect(response.status).toBe(200);
      const data = await response.json() as {sites:{id:string}[]};
      return data.sites.map(site => site.id);
    };
    expect(await ids("?q=Needle")).toEqual(["match","other-state"]);
    expect(await ids("?q=Needle&listingState=listed")).toEqual(["match"]);
    expect(await ids("?q=Needle&lifecycleStatus=archived")).toEqual(["other-state"]);
    expect(await ids("?q=Needle&listingState=listed&lifecycleStatus=archived")).toEqual([]);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await repo.close();
  }
});

async function registryFixture(run: (ctx: Awaited<ReturnType<typeof setupRegistry>>) => Promise<void>) {
  const ctx = await setupRegistry();
  try { await run(ctx); }
  finally {
    await new Promise<void>(resolve => ctx.server.close(() => resolve()));
    await ctx.repo.close();
  }
}

async function setupRegistry() {
  const repo = new SqliteRepository();
  const {tenant,user} = await repo.registerUserWithTenant({email:"a@example.invalid",password:"test-password",displayName:"Owner",tenantName:"A"});
  const admin = await repo.upsertMemberRole({tenantId:tenant.id,email:"b@example.invalid",role:"admin",password:"test-password"});
  const owner = await repo.createSession(user.id,tenant.id);
  const second = await repo.createSession(admin.userId,tenant.id);
  const server = createBusinessHubServer({repo,appEnv:"development"});
  await new Promise<void>(resolve => server.listen(0,"127.0.0.1",resolve));
  const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/v1/tenants/";
  async function request(path = "", body?: unknown, key?: string, token = owner, tenantId = tenant.id) {
    const response = await fetch(base + tenantId + "/sites" + path,{
      method:body === undefined ? "GET" : "POST",
      headers:{Authorization:"Bearer " + token,"Content-Type":"application/json",...(key ? {"Idempotency-Key":key} : {})},
      body:body === undefined ? undefined : JSON.stringify(body),
    });
    return {status:response.status,data:await response.json()};
  }
  return {repo,server,tenant,user,owner,second,request};
}

it("shows create, archive and restore to a second client on its next read with list and detail fields", () =>
  registryFixture(async ({request,second}) => {
    const created = await request("",{name:"New site"},"create");
    expect(created.status).toBe(201);
    const {id} = created.data.site;
    const read = () => request("/"+id,undefined,undefined,second);
    const list = await request("?q=New",undefined,undefined,second);
    expect(list.data.sites).toEqual([expect.objectContaining({id,name:"New site",slug:id,lifecycleStatus:"draft",listingState:"unlisted",
      listingReason:"DRAFT_NOT_GENERATED",siteRevision:1,effectiveReadyProductCount:0,latestReleaseVersion:null,updatedAt:expect.any(String),capabilities:expect.any(Array)})]);
    expect((await read()).data).toMatchObject({site:{id},draft:{productIds:[],generated:false},effectiveProductIds:[],siteRevision:1,releases:[],restoreBackup:null,capabilities:expect.any(Array)});
    expect((await request("/"+id+"/archive",{expectedRevision:1})).status).toBe(200);
    expect((await read()).data.site).toMatchObject({lifecycleStatus:"archived",siteRevision:2});
    expect((await request("/"+id+"/restore",{expectedRevision:2})).status).toBe(200);
    expect((await read()).data.site).toMatchObject({lifecycleStatus:"draft",siteRevision:3});
    expect((await request("?limit=51")).status).toBe(400);
    expect((await request("?cursor=invalid")).status).toBe(400);
  }));

it("serializes concurrent keys at 49/50/51, replays at cap, frees archived slots and isolates tenants", () =>
  registryFixture(async ({repo,tenant,request}) => {
    const insert = repo.db.prepare("INSERT INTO sites (tenant_id,id,slug,name,draft_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?)");
    for (let i=0;i<48;i++) insert.run(tenant.id,"s"+i,"s"+i,"Site","{}","2026-01-01","2026-01-01");
    const body = {name:"Concurrent"};
    const attempts = await Promise.all(["first","second"].map(key => request("",body,key)));
    expect(attempts.map(a=>a.status).sort()).toEqual([201,422]);
    const index = attempts.findIndex(a=>a.status===201);
    expect(attempts[1-index].data.error.code).toBe("SITE_LIMIT_EXCEEDED");
    const key = ["first","second"][index];
    const id = attempts[index].data.site.id;
    expect((await request("",body,key)).data.site.id).toBe(id);
    const other = await repo.registerUserWithTenant({email:"other@example.invalid",displayName:"Owner",password:"test-password",tenantName:"B"});
    const token = await repo.createSession(other.user.id,other.tenant.id);
    expect((await request("",body,key,token,other.tenant.id)).status).toBe(201);
    expect((await request("/"+id+"/archive",{expectedRevision:1})).status).toBe(200);
    expect((await request("",body,"replacement")).status).toBe(201);
    expect((await request("/"+id+"/restore",{expectedRevision:2})).data.error.code).toBe("SITE_LIMIT_EXCEEDED");
    expect((await request("/"+id)).data.site.siteRevision).toBe(2);
  }));

it("rejects missing keys with 400 and changed actor or body with 409", () =>
  registryFixture(async ({request,second}) => {
    const body = {name:"Original"};
    expect(await request("",body)).toMatchObject({status:400,data:{error:{code:"MISSING_IDEMPOTENCY_KEY"}}});
    expect((await request("",body,"key")).status).toBe(201);
    for (const attempt of [await request("",{name:"Changed"},"key"),await request("",body,"key",second)])
      expect(attempt).toMatchObject({status:409,data:{error:{code:"IDEMPOTENCY_KEY_CONFLICT"}}});
  }));

it("returns identical 404s for missing, hidden and revoked sources, with no copied content on denied reads", () =>
  registryFixture(async ({repo,tenant,request}) => {
    const source = (await request("",{name:"Source"},"source")).data.site.id;
    const draft = (await request("/"+source)).data.draft;
    draft.headline = "Private source headline";
    repo.db.prepare("UPDATE sites SET draft_json=? WHERE tenant_id=? AND id=?").run(JSON.stringify(draft),tenant.id,source);
    const count = () => repo.db.prepare("SELECT COUNT(*) AS n FROM sites WHERE tenant_id=?").get(tenant.id)!.n;
    const body = {name:"Copy",sourceSiteId:source};
    const missing = await request("",{...body,sourceSiteId:"missing"},"missing");
    expect(missing).toMatchObject({status:404,data:{error:{code:"SITE_NOT_FOUND"}}});
    const real = permissions.siteProjection;
    const projection = vi.spyOn(permissions,"siteProjection");
    const deny = () => projection.mockImplementation((role,id,binding) => id === source ? undefined : real(role,id,binding));
    try {
      deny();
      const hidden = await request("",body,"copy");
      expect(hidden.status).toBe(404);
      expect(hidden.data.error).toEqual(missing.data.error);
      expect(JSON.stringify(hidden.data)).not.toContain(draft.headline);
      expect(count()).toBe(2);
      projection.mockImplementation(real);
      const copy = await request("",body,"copy");
      expect(copy.status).toBe(201);
      expect(copy.data.draft.headline).toBe(draft.headline);
      deny();
      const revoked = await request("",body,"copy");
      expect(revoked.status).toBe(404);
      expect(revoked.data.error).toEqual(missing.data.error);
      expect(JSON.stringify(revoked.data)).not.toContain(draft.headline);
      expect(count()).toBe(3);
    } finally { projection.mockRestore(); }
  }));

it("checks visibility before lifecycle permission and revision on archive and restore", () =>
  registryFixture(async ({repo,tenant,request}) => {
    const viewer = await repo.upsertMemberRole({tenantId:tenant.id,email:"viewer@example.invalid",role:"viewer",password:"test-password"});
    const token = await repo.createSession(viewer.userId,tenant.id);
    const created = await request("",{name:"Hidden sibling"},"hidden");
    expect(created.status).toBe(201);
    const sibling = created.data.site.id;
    const snapshot = () => ({
      sites:repo.db.prepare("SELECT id,lifecycle_status,site_revision,archived_at,updated_at FROM sites WHERE tenant_id=? ORDER BY id").all(tenant.id),
      workspace:repo.db.prepare("SELECT revision,updated_at FROM tenant_workspaces WHERE tenant_id=?").get(tenant.id),
      audit:repo.db.prepare("SELECT count(*) AS n FROM audit_logs WHERE tenant_id=?").get(tenant.id),
      outbox:repo.db.prepare("SELECT count(*) AS n FROM outbox_events WHERE tenant_id=?").get(tenant.id),
    });
    let revision = 1;
    for (const operation of ["archive","restore"]) {
      const before = snapshot();
      // A stale revision must not take precedence over visibility or permission.
      const denied = (id:string) => request("/"+id+"/"+operation,{expectedRevision:99},undefined,token);
      const missing = await denied("missing-sibling");
      const hidden = await denied(sibling);
      expect(missing).toMatchObject({status:404,data:{error:{code:"SITE_NOT_FOUND"}}});
      expect(hidden.status).toBe(404);
      expect(hidden.data.error).toEqual(missing.data.error);
      expect(await denied("site-default")).toMatchObject({status:403,data:{error:{code:"PERMISSION_DENIED"}}});
      expect(snapshot()).toEqual(before);
      const allowed = await request("/"+sibling+"/"+operation,{expectedRevision:revision});
      revision++;
      expect(allowed).toMatchObject({status:200,data:{siteRevision:revision,site:{lifecycleStatus:operation === "archive" ? "archived" : "draft"}}});
    }
  }));

it("treats a newly hidden cursor anchor like a nonexistent anchor with a later visible site", () =>
  registryFixture(async ({repo,tenant,user,request}) => {
    const viewer = await repo.upsertMemberRole({tenantId:tenant.id,email:"viewer@example.invalid",role:"viewer",password:"test-password"});
    const token = await repo.createSession(viewer.userId,tenant.id);
    const createVisible = async (name:string) => {
      const created = await request("",{name},name);
      expect(created.status).toBe(201);
      const id = created.data.site.id;
      await repo.siteGrant({tenantId:tenant.id,siteId:id,actorId:user.id,memberId:viewer.userId,method:"PUT",role:"viewer",revision:1,traceId:"grant-fixture"});
      return id;
    };
    const anchor = await createVisible("Cursor A");
    const later = await createVisible("Cursor B");
    const page = async (cursor?:string) => {
      const response = await request("?q=Cursor&limit=1"+(cursor ? "&cursor="+encodeURIComponent(cursor) : ""),undefined,undefined,token);
      expect(response.status).toBe(200);
      return {ids:response.data.sites.map((s:{id:string}) => s.id),nextCursor:response.data.nextCursor};
    };
    const first = await page();
    expect(first.ids).toEqual([anchor]);
    expect(first.nextCursor).toEqual(expect.any(String));
    expect(await page(first.nextCursor)).toEqual({ids:[later],nextCursor:null});
    await repo.siteGrant({tenantId:tenant.id,siteId:anchor,actorId:user.id,memberId:viewer.userId,method:"DELETE",revision:2,traceId:"revoke-fixture"});
    expect(await page()).toEqual({ids:[later],nextCursor:null});
    const absent = Buffer.from(JSON.stringify(["Cursor A","missing-sibling"])).toString("base64url");
    const noPage = await page(absent);
    expect(noPage).toEqual({ids:[],nextCursor:null});
    expect(await page(first.nextCursor)).toEqual(noPage);
  }));

it("exports exact manifest bytes with visibility, holds and highest same-site release", () =>
  registryFixture(async ({repo, server, tenant, user}) => {
    const viewer = await repo.upsertMemberRole({tenantId: tenant.id, email: "manifest@example.invalid", role: "viewer", password: "test-password"});
    const token = await repo.createSession(viewer.userId, tenant.id);
    const row = repo.db.prepare("SELECT state_json FROM tenant_workspaces WHERE tenant_id=?").get(tenant.id)!;
    const state = JSON.parse(String(row.state_json));
    const draft = {...state.site, generated: true, productIds: ["p-tote"]};
    const release = (siteId: string, id: string, version: number) => ({siteId, id, version, createdAt: "2026-01-01T00:00:00.000Z", site: draft, products: [state.products.find((p: {id: string}) => p.id === "p-tote")]});
    const insert = repo.db.prepare("INSERT INTO sites (tenant_id,id,slug,name,lifecycle_status,listing_state,listing_delist_source,auto_maintain_listing,draft_json,releases_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
    const grant = repo.db.prepare("INSERT INTO site_role_bindings (tenant_id,site_id,user_id,role,created_by,created_at,updated_at) VALUES (?,?,?,'viewer',?,'2026-01-01','2026-01-01')");
    for (const [id, slug, name, listing, source] of [
      ["z", "zulu", "Zulu", "listed", null],
      ["a", "alpha", "示例站点", "listed", null],
      ["hidden", "hidden", "Hidden", "listed", null],
      ["held", "held", "Held", "delisted", "manual"],
    ] as const) {
      const history = [release(id, `${id}-old`, 2), release(id, `${id}-new`, 10), release("other", "foreign", 99)];
      insert.run(tenant.id, id, slug, name, "active", listing, source, source ? 0 : 1, JSON.stringify(draft), JSON.stringify(history), "2026-01-01", "2026-01-01");
      if (id !== "hidden") grant.run(tenant.id, id, viewer.userId, user.id);
    }
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant.id}/sites/manifest`;
    const fetchManifest = (suffix = "") => fetch(url + suffix, {headers: {Authorization: `Bearer ${token}`}});
    const expected = Buffer.from('{"schemaVersion":1,"sites":[{"siteId":"a","slug":"alpha","name":"示例站点","releaseId":"a-new","releaseVersion":10},{"siteId":"z","slug":"zulu","name":"Zulu","releaseId":"z-new","releaseVersion":10}]}\n', "utf8");
    const response = await fetchManifest();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await response.arrayBuffer())).toEqual(expected);
    const download = await fetchManifest("?download=1");
    expect(download.status).toBe(200);
    expect(download.headers.get("cache-control")).toBe("private, no-store");
    expect(download.headers.get("content-disposition")).toMatch(/^attachment\s*;\s*filename="?sites-index\.json"?$/i);
    expect(Buffer.from(await download.arrayBuffer())).toEqual(expected);
    repo.db.prepare("INSERT INTO site_listing_sources (tenant_id,revision,sites_json,updated_at,updated_by) VALUES (?,1,?,?,?)")
      .run(tenant.id, JSON.stringify([{siteId: "a", allowListing: false}]), "2026-01-01", user.id);
    repo.db.prepare("INSERT INTO site_product_flags (tenant_id,site_id,product_id,publication_state) VALUES (?,?,?,'excluded')")
      .run(tenant.id, "z", "p-tote");
    const blocked = await fetchManifest();
    expect(blocked.status).toBe(200);
    expect(Buffer.from(await blocked.arrayBuffer())).toEqual(Buffer.from('{"schemaVersion":1,"sites":[]}\n'));
    repo.db.prepare("UPDATE site_listing_sources SET sites_json='[]' WHERE tenant_id=?").run(tenant.id);
    repo.db.prepare("UPDATE site_product_flags SET publication_state='assigned' WHERE tenant_id=?").run(tenant.id);
    repo.db.prepare("DELETE FROM site_role_bindings WHERE tenant_id=? AND user_id=?").run(tenant.id, viewer.userId);
    const empty = await fetchManifest();
    expect(empty.status).toBe(200);
    expect(Buffer.from(await empty.arrayBuffer())).toEqual(Buffer.from('{"schemaVersion":1,"sites":[]}\n', "utf8"));
  }));

it("listing source restricts reads and replacements to managers", () =>
  registryFixture(async ({repo, tenant, server, owner}) => {
    const viewer = await repo.upsertMemberRole({tenantId:tenant.id,email:"source-viewer@example.invalid",role:"viewer",password:"test-password"});
    const token = await repo.createSession(viewer.userId,tenant.id);
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant.id}/sites/listing-source`;
    const call = (auth:string, method = "GET", body?:string) => fetch(url,{method,headers:{Authorization:`Bearer ${auth}`,"Content-Type":"application/json"},body});
    const initial = await call(owner);
    expect(initial.status).toBe(200);
    expect(await initial.json()).toMatchObject({source:null});
    expect((await call(token)).status).toBe(403);
    expect((await call(token,"PUT",JSON.stringify({schemaVersion:1,revision:1,sites:[]}))).status).toBe(403);
  }));

it("listing source rejects malformed JSON, invalid schemas, duplicates and missing site IDs atomically", () =>
  registryFixture(async ({repo, tenant, server, owner}) => {
    const foreign = await repo.registerUserWithTenant({email:"foreign-source@example.invalid",password:"test-password",displayName:"Foreign",tenantName:"Foreign"});
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant.id}/sites/listing-source`;
    const put = (body:string) => fetch(url,{method:"PUT",headers:{Authorization:`Bearer ${owner}`,"Content-Type":"application/json"},body});
    const source = (sites:unknown[], extra:object = {}) => JSON.stringify({schemaVersion:1,revision:1,sites,...extra});
    for (const invalid of ["{","", "  "]) expect((await put(invalid)).status).toBe(400);
    for (const body of [source([],{extra:true}),source([{siteId:"site-default",allowListing:"false"}]),source([{siteId:"site-default",allowListing:false,extra:true}]),source([{siteId:"site-default",allowListing:false},{siteId:"site-default",allowListing:true}]),source([],{revision:0})]) {
      expect((await put(body)).status).toBe(422);
    }
    const missing = await put(source([{siteId:"missing-site",allowListing:false}]));
    repo.db.prepare("INSERT INTO sites (tenant_id,id,slug,name,lifecycle_status,listing_state,draft_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)").run(foreign.tenant.id,"foreign-site","foreign-site","Foreign site","draft","unlisted","{}","2026-01-01","2026-01-01");
    expect(missing.status).toBe(404);
    expect((await put(source([{siteId:"foreign-site",allowListing:false}]))).status).toBe(404);
    expect(repo.db.prepare("SELECT * FROM site_listing_sources WHERE tenant_id=?").get(tenant.id)).toBeUndefined();
  }));

function listingClient(ctx: Awaited<ReturnType<typeof setupRegistry>>) {
  const url = `http://127.0.0.1:${(ctx.server.address() as AddressInfo).port}/api/v1/tenants/${ctx.tenant.id}/sites/listing-source`;
  return async (revision?:number, sites:unknown[] = [], token = ctx.owner) => {
    const response = await fetch(url,{method:revision === undefined ? "GET" : "PUT",
      headers:{Authorization:"Bearer " + token,"Content-Type":"application/json"},
      body:revision === undefined ? undefined : JSON.stringify({schemaVersion:1,revision,sites})});
    return {status:response.status,data:await response.json()};
  };
}

it("listing source enforces consecutive revisions and preserves canonical replay provenance", () =>
  registryFixture(async ctx => {
    const call = listingClient(ctx);
    const created = await ctx.request("",{name:"Sibling"},"sibling");
    const sibling = created.data.site.id;
    const entries = [{siteId:"site-default",allowListing:true},{siteId:sibling,allowListing:false}];
    expect((await call(2)).status).toBe(409);
    expect((await call(1,entries)).status).toBe(200);
    const first = (await call()).data;
    expect(first).toMatchObject({source:{schemaVersion:1,revision:1},updatedBy:ctx.user.id,updatedAt:expect.any(String)});
    expect(Object.keys(first.source).sort()).toEqual(["revision","schemaVersion","sites"]);
    expect((await call(1,[{allowListing:false,siteId:sibling},{allowListing:true,siteId:"site-default"}],ctx.second)).data)
      .toMatchObject({revision:1,changedSites:0});
    expect((await call(1)).status).toBe(409);
    expect((await call(3)).status).toBe(409);
    expect((await call()).data).toMatchObject({source:first.source,updatedAt:first.updatedAt,updatedBy:first.updatedBy});
    expect((await call(2)).status).toBe(200);
    expect((await call(1)).status).toBe(409);
    const logs = ctx.repo.db.prepare("SELECT metadata_json FROM audit_logs WHERE action='site.listing-source.replaced'").all();
    expect(logs.map(row => JSON.parse(String(row.metadata_json)))).toEqual([1,2].map(revision =>
      ({revision,changedSites:expect.any(Number),outcome:"accepted"})));
  }));

it("listing source rolls back the snapshot, site, tasks and events on late audit failure", () =>
  registryFixture(async ctx => {
    const {db} = ctx.repo;
    const snapshot = () => ["site_listing_sources","sites","tenant_workspaces","outbox_events","audit_logs"].map(table =>
      db.prepare("SELECT * FROM " + table + " WHERE tenant_id=?").all(ctx.tenant.id));
    db.prepare("UPDATE sites SET listing_state='listed',auto_maintain_listing=1 WHERE tenant_id=?").run(ctx.tenant.id);
    const before = snapshot();
    db.exec("CREATE TRIGGER reject_source BEFORE INSERT ON audit_logs WHEN NEW.action='site.listing-source.replaced' BEGIN SELECT RAISE(ABORT,'test rollback'); END");
    expect((await listingClient(ctx)(1)).status).toBe(500);
    expect(snapshot()).toEqual(before);
  }));

it("listing source applies sparse veto immediately and keeps automatic and manual holds after clearing", () =>
  registryFixture(async ctx => {
    const {db} = ctx.repo;
    const tenantId = ctx.tenant.id;
    const {state} = await ctx.repo.getWorkspace(tenantId);
    const draft = {...state.site,generated:true,productIds:["p-tote"]};
    const insert = db.prepare("INSERT INTO sites (tenant_id,id,slug,name,lifecycle_status,listing_state,listing_delist_source,auto_maintain_listing,draft_json,releases_json,created_at,updated_at) VALUES (?,?,?,?,'active',?,?,?,?,?,'2026-01-01','2026-01-01')");
    for (const id of ["veto","manual","allowed"]) {
      insert.run(tenantId,id,id,id,id === "manual" ? "delisted" : "listed",id === "manual" ? "manual" : null,
        id === "manual" ? 0 : 1,JSON.stringify(draft),JSON.stringify([{siteId:id,id:"r",version:1}]));
    }
    const call = listingClient(ctx);
    const read = (id:string) => db.prepare("SELECT listing_state,listing_reason FROM sites WHERE tenant_id=? AND id=?").get(tenantId,id);
    expect((await call(1,[{siteId:"veto",allowListing:false}])).status).toBe(200);
    expect(read("veto")).toMatchObject({listing_state:"delisted",listing_reason:"SOURCE_BLOCKED"});
    expect(read("allowed")?.listing_state).toBe("listed");
    expect((await call(2)).status).toBe(200);
    expect(read("manual")).toMatchObject({listing_state:"delisted",listing_reason:"MANUAL_HOLD"});
    expect(read("veto")).toMatchObject({listing_state:"delisted",listing_reason:"RELIST_REQUIRED"});
    const events = () => db.prepare("SELECT * FROM outbox_events WHERE tenant_id=? AND event_type='site.listing.changed'").all(tenantId);
    const before = events();
    expect((await call(3)).data).toMatchObject({revision:3,changedSites:0});
    expect(events()).toEqual(before);
    const tasks = (await ctx.repo.getWorkspace(tenantId)).state.tasks;
    for (const id of ["manual","veto"]) expect(tasks.filter(t => t.dedupeKey === "listing:site:" + id))
      .toEqual([expect.objectContaining({linkedSiteId:id,state:"todo"})]);
  }));

it("initializes a migrated default on first authorized read without a source", () =>
  registryFixture(async ({repo,tenant,request}) => {
    const ws = await repo.getWorkspace(tenant.id);
    ws.state.site.generated = true;
    ws.state.site.productIds = ["p-tote"];
    ws.state.releases = [{id:"legacy",version:1,createdAt:"2026-01-01T00:00:00.000Z",site:{...ws.state.site},products:ws.state.products.filter(p => p.status === "ready")}];
    repo.db.prepare("UPDATE tenant_workspaces SET state_json=? WHERE tenant_id=?").run(JSON.stringify(ws.state),tenant.id);
    repo.db.prepare("UPDATE sites SET lifecycle_status='draft',listing_state=NULL,listing_reason=NULL,listing_delist_source=NULL,auto_maintain_listing=NULL,listed_at=NULL WHERE tenant_id=? AND id='site-default'").run(tenant.id);
    expect(repo.db.prepare("SELECT * FROM site_listing_sources WHERE tenant_id=?").get(tenant.id)).toBeUndefined();
    expect((await request("/site-default")).status).toBe(200);
    const row = () => repo.db.prepare("SELECT lifecycle_status,listing_state,listed_at,updated_at FROM sites WHERE tenant_id=? AND id='site-default'").get(tenant.id);
    expect(row()).toMatchObject({lifecycle_status:"active",listing_state:"listed",listed_at:expect.any(String)});
    const before = row();
    const counts = () => ["audit_logs","outbox_events"].map(table => repo.db.prepare("SELECT count(*) AS n FROM " + table + " WHERE tenant_id=?").get(tenant.id));
    const previous = counts();
    expect((await request("/site-default")).status).toBe(200);
    expect((await request("/site-default")).status).toBe(200);
    expect(row()).toEqual(before);
    expect(counts()).toEqual(previous);
  }));

it("rolls back workspace and listing changes when listing audit fails", () =>
  registryFixture(async ctx => {
    const {repo,tenant,user} = ctx;
    const ws = await repo.getWorkspace(tenant.id);
    ws.state.site.generated = true;
    ws.state.site.productIds = ["p-tote"];
    ws.state.releases = [{id:"legacy",version:1,createdAt:"2026-01-01T00:00:00.000Z",site:{...ws.state.site},products:ws.state.products.filter(p => p.status === "ready")}];
    await repo.saveWorkspace({tenantId:tenant.id,actorId:user.id,state:ws.state,eventType:"fixture",traceId:"fixture"});
    expect((await listingClient(ctx)(1)).status).toBe(200);
    expect(repo.db.prepare("SELECT listing_state FROM sites WHERE tenant_id=? AND id='site-default'").get(tenant.id)).toMatchObject({listing_state:"listed"});
    const snapshot = () => ["tenant_workspaces","sites","audit_logs","outbox_events"].map(table =>
      repo.db.prepare("SELECT * FROM " + table + " WHERE tenant_id=?").all(tenant.id));
    const before = snapshot();
    const changed = await repo.getWorkspace(tenant.id);
    changed.state.site.generated = false;
    repo.db.exec("CREATE TRIGGER reject_listing_audit BEFORE INSERT ON audit_logs WHEN NEW.action='site.listing.changed' BEGIN SELECT RAISE(ABORT,'test listing rollback'); END");
    await expect(repo.saveWorkspace({tenantId:tenant.id,expectedRevision:changed.revision,actorId:user.id,state:changed.state,eventType:"fixture.mutation",traceId:"fixture"})).rejects.toThrow("test listing rollback");
    expect(snapshot()).toEqual(before);
  }));

it("holds a listed default on committed draft mutation until a human confirms recovery", () =>
  registryFixture(async ctx => {
    const {repo,tenant,user,request} = ctx;
    const ws = await repo.getWorkspace(tenant.id);
    ws.state.site.generated = true;
    ws.state.site.productIds = ["p-tote"];
    ws.state.releases = [{id:"legacy",version:1,createdAt:"2026-01-01T00:00:00.000Z",site:{...ws.state.site},products:ws.state.products.filter(p => p.status === "ready")}];
    await repo.saveWorkspace({tenantId:tenant.id,actorId:user.id,state:ws.state,eventType:"fixture",traceId:"fixture"});
    expect((await listingClient(ctx)(1)).status).toBe(200);
    const row = () => repo.db.prepare("SELECT listing_state,listing_reason,listing_delist_source,listed_at FROM sites WHERE tenant_id=? AND id='site-default'").get(tenant.id);
    expect(row()).toMatchObject({listing_state:"listed"});
    const changed = await repo.getWorkspace(tenant.id);
    changed.state.site.generated = false;
    await repo.saveWorkspace({tenantId:tenant.id,expectedRevision:changed.revision,actorId:user.id,state:changed.state,eventType:"fixture.mutation",traceId:"fixture"});
    expect(row()).toMatchObject({listing_state:"delisted",listing_reason:"DRAFT_NOT_GENERATED",listing_delist_source:"auto",listed_at:null});
    expect((await request("/site-default")).data).toMatchObject({blockers:["DRAFT_NOT_GENERATED"],canRelist:false});
    const recovered = await repo.getWorkspace(tenant.id);
    recovered.state.site.generated = true;
    await repo.saveWorkspace({tenantId:tenant.id,expectedRevision:recovered.revision,actorId:user.id,state:recovered.state,eventType:"fixture.recovery",traceId:"fixture"});
    expect(row()).toMatchObject({listing_state:"delisted",listing_reason:"RELIST_REQUIRED",listing_delist_source:"auto"});
    const events = () => repo.db.prepare("SELECT * FROM outbox_events WHERE tenant_id=? AND event_type='site.listing.changed'").all(tenant.id);
    const before = events();
    expect((await listingClient(ctx)(2)).status).toBe(200);
    expect((await listingClient(ctx)(3)).status).toBe(200);
    expect(events()).toEqual(before);
    const tasks = (await repo.getWorkspace(tenant.id)).state.tasks.filter(t => t.dedupeKey === "listing:site:site-default");
    expect(tasks).toEqual([expect.objectContaining({linkedSiteId:"site-default",state:"todo"})]);
    expect((await request("/site-default")).data).toMatchObject({blockers:[],canRelist:true});
    const revision = (await repo.getWorkspace(tenant.id)).revision;
    expect((await request("/site-default/relist",{expectedRevision:revision,confirm:false})).status).toBe(422);
    expect(row()).toMatchObject({listing_state:"delisted"});
    expect((await request("/site-default/relist",{expectedRevision:revision,confirm:true})).status).toBe(200);
    expect(row()).toMatchObject({listing_state:"listed",listing_reason:null,listing_delist_source:null,listed_at:expect.any(String)});
  }));

it("denies explicit delist on an archived site without changing its hold or history", () =>
  registryFixture(async ({repo,tenant,request}) => {
    for (const listed of [false,true]) {
      const created = await request("",{name:"Archive " + listed},"archive-" + listed);
      const id = created.data.site.id;
      if (listed) repo.db.prepare("UPDATE sites SET listing_state='listed' WHERE tenant_id=? AND id=?").run(tenant.id,id);
      const archived = await request("/"+id+"/archive",{expectedRevision:1});
      expect(archived.status).toBe(200);
      const row = repo.db.prepare("SELECT listing_state,listing_delist_source FROM sites WHERE tenant_id=? AND id=?").get(tenant.id,id);
      expect(row).toEqual({listing_state:listed ? "delisted" : "unlisted",listing_delist_source:listed ? "auto" : null});
      const snapshot = () => ["sites","tenant_workspaces","audit_logs","outbox_events"].map(table =>
        repo.db.prepare("SELECT * FROM " + table + " WHERE tenant_id=? ORDER BY rowid").all(tenant.id));
      const before = snapshot();
      expect((await request("/"+id+"/delist",{expectedRevision:archived.data.siteRevision})).status).toBe(403);
      expect(snapshot()).toEqual(before);
    }
  }));

it("scans stored sources on startup, restart and UTC quarter boundaries with readiness disabled", () =>
  registryFixture(async ctx => {
    const {repo,tenant} = ctx;
    const other = await repo.registerUserWithTenant({email:"other@example.invalid", password:"test-password", displayName:"Other", tenantName:"Other"});
    expect((await listingClient(ctx)(1)).status).toBe(200);
    expect(await repo.listEnabledScheduledTenants()).toEqual([]);
    expect(await repo.listListingSourceTenants()).toEqual([tenant.id]);
    const scan = vi.spyOn(repo, "listListingSourceTenants");
    const apply = vi.spyOn(repo, "reconcileStoredListing");
    const tick = createListingTick(repo);
    const start = Date.parse("2026-12-12T12:14:00Z");
    const minute = 60_000;
    await tick(start);
    await tick(start);
    expect(scan).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls).toEqual([[tenant.id]]);

    // Simulate a newer durable snapshot and stale projection between ticks.
    const {state} = await repo.getWorkspace(tenant.id);
    state.site.generated = true;
    state.site.productIds = ["p-tote"];
    state.releases = [{id:"r", version:1, createdAt:new Date(start).toISOString(), site:state.site, products:state.products}];
    repo.db.prepare("UPDATE tenant_workspaces SET state_json=? WHERE tenant_id=?").run(JSON.stringify(state),tenant.id);
    repo.db.prepare("UPDATE sites SET listing_state='listed' WHERE tenant_id=?").run(tenant.id);
    repo.db.prepare("UPDATE site_listing_sources SET revision=2,sites_json=? WHERE tenant_id=?")
      .run(JSON.stringify([{siteId:"site-default",allowListing:false}]),tenant.id);
    await tick(start + minute);
    expect(repo.db.prepare("SELECT listing_reason FROM sites WHERE tenant_id=?").get(tenant.id)?.listing_reason).toBe("SOURCE_BLOCKED");
    const events = () => repo.db.prepare("SELECT * FROM outbox_events WHERE tenant_id=? AND actor_id='system:scheduler' ORDER BY rowid").all(tenant.id);
    const before = events();
    expect(before.length).toBeGreaterThan(0);
    await tick(start + 61 * minute);
    await tick(start + 62 * minute);
    await createListingTick(repo)(start + 63 * minute);
    expect(scan).toHaveBeenCalledTimes(4);
    expect(apply.mock.calls).toEqual(Array.from({length:4}, () => [tenant.id]));
    expect(events()).toEqual(before);
    expect(await repo.listListingSourceTenants()).not.toContain(other.tenant.id);
  }));

it("isolates a failed tenant and retries only that tenant on the next minute tick", async () => {
  const apply = vi.fn(async (_id:string) => {}).mockRejectedValueOnce(new Error("fixture"));
  const scan = vi.fn(async () => ["failed","healthy"]);
  const tick = createListingTick({listListingSourceTenants:scan,reconcileStoredListing:apply});
  await tick(0);
  expect(apply.mock.calls).toEqual([["failed"],["healthy"]]);
  await tick(60_000);
  await tick(120_000);
  expect(scan).toHaveBeenCalledTimes(1);
  expect(apply.mock.calls).toEqual([["failed"],["healthy"],["failed"]]);
});

it("reports ARCHIVED through archive and restore without automatic re-listing", () =>
  registryFixture(async ctx => {
    const {repo,tenant,user,request} = ctx;
    const ws = await repo.getWorkspace(tenant.id);
    ws.state.site.generated = true;
    ws.state.site.productIds = ["p-tote"];
    ws.state.releases = [{id:"r",version:1,createdAt:"2026-01-01T00:00:00.000Z",site:{...ws.state.site},products:ws.state.products.filter(p => p.status === "ready")}];
    await repo.saveWorkspace({tenantId:tenant.id,actorId:user.id,state:ws.state,eventType:"fixture",traceId:"fixture"});
    const before = await request("/site-default");
    expect(before.data.site.listingState).toBe("listed");
    expect((await request("/site-default/archive",{expectedRevision:before.data.siteRevision})).status).toBe(200);
    const archived = await request("/site-default");
    expect(archived.data).toMatchObject({site:{lifecycleStatus:"archived",listingState:"delisted",listingReason:"ARCHIVED"},blockers:["ARCHIVED"],canRelist:false});
    expect((await request("/site-default/restore",{expectedRevision:archived.data.siteRevision})).status).toBe(200);
    expect((await request("/site-default")).data).toMatchObject({site:{lifecycleStatus:"active",listingState:"delisted",listingReason:"RELIST_REQUIRED"},blockers:[],canRelist:true});
  }));

it("reports NO_READY_PRODUCT and keeps the site blocked", () =>
  registryFixture(async ctx => {
    const {repo,tenant,user,request} = ctx;
    const ws = await repo.getWorkspace(tenant.id);
    ws.state.site.generated = true;
    ws.state.site.productIds = [];
    ws.state.releases = [{id:"r",version:1,createdAt:"2026-01-01T00:00:00.000Z",site:{...ws.state.site},products:[]}];
    await repo.saveWorkspace({tenantId:tenant.id,actorId:user.id,state:ws.state,eventType:"fixture",traceId:"fixture"});
    expect((await request("/site-default")).data).toMatchObject({site:{listingState:"unlisted",listingReason:"NO_READY_PRODUCT"},blockers:["NO_READY_PRODUCT"],canRelist:false});
  }));

it("reports NO_SAVED_RELEASE until the first saved release lists the eligible site", () =>
  registryFixture(async ctx => {
    const {repo,tenant,user,request} = ctx;
    const ws = await repo.getWorkspace(tenant.id);
    ws.state.site.generated = true;
    ws.state.site.productIds = ["p-tote"];
    ws.state.releases = [];
    await repo.saveWorkspace({tenantId:tenant.id,actorId:user.id,state:ws.state,eventType:"fixture",traceId:"fixture"});
    expect((await request("/site-default")).data).toMatchObject({site:{lifecycleStatus:"draft",listingState:"unlisted",listingReason:"NO_SAVED_RELEASE"},blockers:["NO_SAVED_RELEASE"],canRelist:false});
    const next = await repo.getWorkspace(tenant.id);
    next.state.releases = [{id:"first",version:1,createdAt:"2026-01-01T00:00:00.000Z",site:{...next.state.site},products:next.state.products.filter(p => p.status === "ready")}];
    await repo.saveWorkspace({tenantId:tenant.id,expectedRevision:next.revision,actorId:user.id,state:next.state,eventType:"fixture.release",traceId:"fixture"});
    expect((await request("/site-default")).data).toMatchObject({site:{lifecycleStatus:"active",listingState:"listed",listingReason:null},blockers:[]});
  }));

it.each([
  {excluded:false, reason:"NO_SAVED_RELEASE"},
  {excluded:true, reason:"NO_READY_PRODUCT"},
])("initializes the copied listing reason at revision one (excluded=$excluded)", ({excluded,reason}) =>
  registryFixture(async ctx => {
    const {repo,tenant,user,request} = ctx;
    const ws = await repo.getWorkspace(tenant.id);
    ws.state.site.generated = true;
    ws.state.site.productIds = ["p-tote"];
    ws.state.releases = [{id:"source",version:1,createdAt:"2026-01-01T00:00:00.000Z",site:{...ws.state.site},products:ws.state.products.filter(p => p.status === "ready")}];
    await repo.saveWorkspace({tenantId:tenant.id,actorId:user.id,state:ws.state,eventType:"fixture",traceId:"fixture"});
    if (excluded) repo.db.prepare("INSERT INTO site_product_flags (tenant_id,site_id,product_id,publication_state) VALUES (?,'site-default','p-tote','excluded')").run(tenant.id);
    const source = listingClient(ctx);
    expect((await source(1)).status).toBe(200);
    const copy = () => request("",{name:"Copy",sourceSiteId:"site-default"},"copy");
    const receipt = await copy();
    expect(receipt.status).toBe(201);
    const {id,updatedAt} = receipt.data.site;
    const site = {id,updatedAt,listingReason:reason,siteRevision:1};
    const detail = {site,releases:[],blockers:excluded ? ["NO_READY_PRODUCT","NO_SAVED_RELEASE"] : ["NO_SAVED_RELEASE"]};
    expect(receipt.data).toMatchObject(detail);
    expect((await copy()).data).toMatchObject(detail);
    expect((await request("?q=Copy")).data.sites).toMatchObject([site]);
    const read = () => request("/"+id);
    expect((await read()).data).toMatchObject(detail);
    const events = () => repo.db.prepare("SELECT COUNT(*) AS n FROM outbox_events WHERE tenant_id=? AND event_type='site.listing.changed'").get(tenant.id)?.n;
    const before = events();
    expect((await source(2)).data).toMatchObject({changedSites:0});
    await createListingTick(repo)(Date.now());
    expect((await read()).data).toMatchObject(detail);
    expect(events()).toBe(before);
  }));

it("rejects blocked re-list with the actual blocker and preserves the hold", () =>
  registryFixture(async ctx => {
    const {repo,tenant,request} = ctx;
    repo.db.prepare("UPDATE sites SET listing_state='delisted',listing_delist_source='auto',auto_maintain_listing=1 WHERE tenant_id=? AND id='site-default'").run(tenant.id);
    const before = await request("/site-default");
    expect(before.data).toMatchObject({site:{listingState:"delisted"},canRelist:false});
    expect(before.data.blockers).toContain("NO_SAVED_RELEASE");
    const rejected = await request("/site-default/relist",{expectedRevision:before.data.siteRevision,confirm:true});
    expect(rejected.status).toBe(422);
    expect(rejected.data).toMatchObject({error:{code:"SITE_NOT_ELIGIBLE_FOR_LISTING",blockers:expect.arrayContaining(["NO_SAVED_RELEASE"])}});
    expect((await request("/site-default")).data).toMatchObject({site:{listingState:"delisted"},canRelist:false});
  }));
