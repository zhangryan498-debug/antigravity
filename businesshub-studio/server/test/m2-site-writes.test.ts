import type { AddressInfo } from "node:net";
import { expect, it } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";

async function siteWritesFixture(run: (ctx: Awaited<ReturnType<typeof setupSiteWrites>>) => Promise<void>) {
  const ctx = await setupSiteWrites();
  try { await run(ctx); }
  finally {
    await new Promise<void>(resolve => ctx.server.close(() => resolve()));
    await ctx.repo.close();
  }
}

async function setupSiteWrites() {
  const repo = new SqliteRepository();
  const { tenant, user } = await repo.registerUserWithTenant({
    email: "owner@example.invalid", password: "test-password", displayName: "Owner", tenantName: "Sites",
  });
  const owner = await repo.createSession(user.id, tenant.id);
  const second = await repo.createSession(user.id, tenant.id);
  repo.db.prepare("UPDATE sites SET name=? WHERE tenant_id=? AND id='site-default'").run("A Default", tenant.id);
  repo.db.prepare("INSERT INTO sites (tenant_id,id,slug,name,draft_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?)")
    .run(tenant.id, "site-sibling", "site-sibling", "B Sibling", JSON.stringify({... (await repo.getWorkspace(tenant.id)).state.site, productIds:[]}), "2026-01-01", "2026-01-01");
  const server = createBusinessHubServer({ repo, appEnv: "development" });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant.id}`;
  async function request(method: "GET" | "PATCH" | "PUT", path: string, body?: unknown, token = owner) {
    const response = await fetch(base + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  }
  await request("GET","/sites");
  return { repo, server, tenant, user, owner, second, request };
}

it("shows both owner sessions the same ordered site directory", () =>
  siteWritesFixture(async ({ request, owner, second }) => {
    expect(second).not.toBe(owner);
    for (const token of [owner, second]) {
      const result = await request("GET", "/sites", undefined, token);
      expect(result.status).toBe(200);
      expect(result.data.sites.map((site: { id: string }) => site.id)).toEqual(["site-default", "site-sibling"]);
      expect(result.data.nextCursor).toBeNull();
    }
  }));

const sibling = "/sites/site-sibling";
const defaultSite = "/sites/site-default";
const flag = (productId:string, publicationState="published") => ({productId,publicationState,featured:true});

it("rejects unknown fields and serializes renames on one revision for both clients", () =>
  siteWritesFixture(async ({request,owner,second}) => {
    const {data:before} = await request("GET",sibling);
    const expectedRevision = before.siteRevision;
    expect((await request("PATCH",sibling,{expectedRevision,listingState:"listed"})).status).toBe(422);
    expect((await request("PATCH",sibling,{name:"0 First"})).status).toBe(400);
    const results = await Promise.all([owner,second].map((token,i) =>
      request("PATCH",sibling,{name:"0 First "+i,slug:"new-slug",expectedRevision},token)));
    expect(results.map(r => r.status).sort()).toEqual([200,409]);
    const winner = results.find(r => r.status === 200)!.data;
    expect(winner.siteRevision).toBe(expectedRevision+1);
    for (const token of [owner,second]) {
      const directory = await request("GET","/sites",undefined,token);
      expect(directory.data.sites.map((s:{id:string}) => s.id)).toEqual(["site-sibling","site-default"]);
      expect(directory.data.sites[0]).toMatchObject({name:winner.site.name,slug:"new-slug"});
    }
  }));

it("preserves a sibling edit racing a legacy default edit and synchronizes the default revision", () =>
  siteWritesFixture(async ({request,repo,tenant,second}) => {
    const ws = await repo.getWorkspace(tenant.id);
    ws.state.site.brand = "Legacy default";
    const b = (await request("GET",sibling)).data;
    const results = await Promise.all([
      request("PATCH",sibling,{draft:{...b.draft,brand:"Independent"},expectedRevision:b.siteRevision}),
      request("PUT","/workspace",{expectedRevision:ws.revision,state:ws.state},second),
    ]);
    expect(results.map(r=>r.status)).toEqual([200,200]);
    expect((await request("GET",sibling)).data.draft.brand).toBe("Independent");
    const d = (await request("GET",defaultSite)).data;
    expect(d.draft.brand).toBe("Legacy default");
    expect(d.siteRevision).toBe(ws.revision+1);
    expect((await request("PATCH",defaultSite,{name:"Default",expectedRevision:d.siteRevision})).status).toBe(200);
    expect((await repo.getWorkspace(tenant.id)).revision).toBe(d.siteRevision+1);
  }));

it("rejects invalid product additions and flags without changing the site", () =>
  siteWritesFixture(async ({request,repo}) => {
    const {tenant,user} = await repo.registerUserWithTenant({email:"foreign@example.invalid",password:"test-password",displayName:"Other",tenantName:"Other"});
    const foreign = await repo.getWorkspace(tenant.id);
    foreign.state.products[0].id = "foreign-ready";
    await repo.saveWorkspace({tenantId:tenant.id,actorId:user.id,state:foreign.state,eventType:"fixture",traceId:"fixture"});
    const before = (await request("GET",sibling)).data;
    for (const [ids, flags] of [
      [["p-tote","p-tote"],[]],[["foreign-ready"],[]],[["p-shirt"],[]],
      [["p-tote"],[flag("p-tote"),flag("p-tote")]],[["p-tote"],[flag("p-shirt")]],
      [["p-tote"],[flag("p-tote","invalid")]],[["p-tote"],[{...flag("p-tote"),featured:1}]],
      [["p-tote"],[{...flag("p-tote"),unknown:true}]],
    ]) {
      const response = await request("PATCH",sibling,{expectedRevision:before.siteRevision,name:"Rejected",
        draft:{...before.draft,productIds:ids},productFlags:flags});
      expect(response.status).toBe(422);
      expect(response.data.error.code).toBe("VALIDATION_FAILED");
    }
    expect((await request("GET",sibling)).data).toMatchObject({draft:before.draft,site:before.site,productFlags:[]});
  }));

type Fixture = Awaited<ReturnType<typeof setupSiteWrites>>;

async function seedListed(ctx:Fixture) {
  const {repo,tenant,user,request} = ctx;
  const ws = await repo.getWorkspace(tenant.id);
  ws.state.site.generated = true;
  ws.state.site.productIds = ["p-tote"];
  const release = {id:"release-default",version:1,createdAt:new Date().toISOString(),site:structuredClone(ws.state.site),products:[ws.state.products[0]]};
  ws.state.releases = [release];
  await repo.saveWorkspace({tenantId:tenant.id,actorId:user.id,state:ws.state,eventType:"fixture",traceId:"fixture"});
  repo.db.prepare("UPDATE sites SET releases_json=? WHERE tenant_id=? AND id='site-sibling'")
    .run(JSON.stringify([{...release,id:"release-b",siteId:"site-sibling"}]),tenant.id);
  for (const path of [defaultSite,sibling]) {
    const d = (await request("GET",path)).data;
    const patch = await request("PATCH",path,{expectedRevision:d.siteRevision,draft:ws.state.site,productFlags:[flag("p-tote")]});
    expect(patch.status).toBe(200);
    expect(patch.data.site.listingState).toBe("listed");
  }
}

function histories({repo,tenant}:Fixture) {
  return repo.db.prepare("SELECT id,releases_json FROM sites WHERE tenant_id=? ORDER BY id").all(tenant.id);
}

it("preserves draft order, isolated flags, historical bytes and listing hold across eligibility changes", () =>
  siteWritesFixture(async ctx => {
    const {request,repo,tenant} = ctx;
    await seedListed(ctx);
    const history = histories(ctx);
    const b = (await request("GET",sibling)).data;
    const ids = ["p-candle","p-tote"];
    const patched = await request("PATCH",sibling,{expectedRevision:b.siteRevision,draft:{...b.draft,productIds:ids},
      productFlags:[flag("p-candle","excluded")]});
    expect(patched.data.effectiveProductIds).toEqual(["p-tote"]);
    expect(patched.data.productFlags).toEqual([flag("p-candle","excluded"),flag("p-tote")]);
    expect((await request("GET",defaultSite)).data.productFlags).toEqual([flag("p-tote")]);
    for (const status of ["review","archived","ready"] as const) {
      const ws = await repo.getWorkspace(tenant.id);
      ws.state.products.find(p => p.id === "p-tote")!.status = status;
      expect((await request("PUT","/workspace",{state:ws.state,expectedRevision:ws.revision})).status).toBe(200);
      const current = (await request("GET",sibling)).data;
      expect(current.draft.productIds).toEqual(ids);
      expect(current.productFlags).toEqual(patched.data.productFlags);
      expect(current.effectiveProductIds).toEqual(status === "ready" ? ["p-tote"] : []);
      expect(current.site.listingState).toBe("delisted");
      expect(current.canRelist).toBe(status === "ready");
      expect(histories(ctx)).toEqual(history);
    }
  }));

it("rolls back interrupted pruning, then removes assignments once and invalidates stale sibling saves", () =>
  siteWritesFixture(async ctx => {
    const {repo,tenant,request} = ctx;
    await seedListed(ctx);
    repo.db.prepare("INSERT INTO sites (tenant_id,id,slug,name,draft_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?)")
      .run(tenant.id,"unaffected","unaffected","Unchanged",'{"productIds":[]}',"2026-01-01","2026-01-01");
    const unaffected = (await request("GET","/sites/unaffected")).data;
    const b = (await request("GET",sibling)).data;
    const d = (await request("GET",defaultSite)).data;
    const ws = await repo.getWorkspace(tenant.id);
    ws.state.products = ws.state.products.filter(p => p.id !== "p-tote");
    const save = () => request("PUT","/workspace",{state:ws.state,expectedRevision:ws.revision});
    const snapshot = () => ["tenant_workspaces","sites","site_product_flags","outbox_events"].map(table =>
      repo.db.prepare("SELECT * FROM "+table+" WHERE tenant_id=?").all(tenant.id));
    const before = snapshot();
    const history = histories(ctx);
    repo.db.exec("CREATE TRIGGER interrupt_prune BEFORE UPDATE OF draft_json ON sites WHEN OLD.id='site-sibling' BEGIN SELECT RAISE(ABORT,'injected prune failure'); END");
    expect((await save()).status).toBe(500);
    expect(snapshot()).toEqual(before);
    repo.db.exec("DROP TRIGGER interrupt_prune");
    expect((await save()).status).toBe(200);
    for (const [path,previous] of [[defaultSite,d],[sibling,b]] as const) {
      expect((await request("GET",path)).data).toMatchObject({draft:{productIds:[]},productFlags:[],siteRevision:previous.siteRevision+1});
    }
    expect(repo.db.prepare("SELECT product_id FROM site_product_flags WHERE tenant_id=?").all(tenant.id)).toEqual([]);
    expect((await request("GET","/sites/unaffected")).data.siteRevision).toBe(unaffected.siteRevision);
    expect((await request("PATCH",sibling,{name:"Stale",expectedRevision:b.siteRevision})).status).toBe(409);
    expect(histories(ctx)).toEqual(history);
  }));

function writeSnapshot({repo,tenant}:Fixture) {
  return ["tenant_workspaces","sites","site_product_flags","audit_logs","outbox_events"].map(table =>
    repo.db.prepare("SELECT * FROM "+table+" WHERE tenant_id=? ORDER BY rowid").all(tenant.id));
}

it.each([defaultSite,sibling])("keeps equivalent PATCH on %s unchanged and rejects stale revision", path =>
  siteWritesFixture(async ctx => {
    const {request} = ctx;
    const before = (await request("GET",path)).data;
    const snapshot = writeSnapshot(ctx);
    const result = await request("PATCH",path,{expectedRevision:before.siteRevision,name:before.site.name,
      slug:before.site.slug,draft:before.draft,productFlags:before.productFlags});
    expect.soft(result.status).toBe(200);
    expect.soft({...result.data,traceId:before.traceId}).toEqual(before);
    expect.soft(writeSnapshot(ctx)).toEqual(snapshot);
    const afterPatch = writeSnapshot(ctx);
    const stale = await request("PATCH",path,{expectedRevision:before.siteRevision-1,name:before.site.name});
    expect.soft(stale.status).toBe(409);
    expect.soft(writeSnapshot(ctx)).toEqual(afterPatch);
  }));

it.each(["duplicate","non-ready"])("rejects legacy PUT with %s selection atomically", kind =>
  siteWritesFixture(async ctx => {
    const {repo,tenant,request} = ctx;
    const initial = await repo.getWorkspace(tenant.id);
    initial.state.site.productIds = [];
    expect((await request("PUT","/workspace",{state:initial.state,expectedRevision:initial.revision})).status).toBe(200);
    const before = await repo.getWorkspace(tenant.id);
    const snapshot = writeSnapshot(ctx);
    const state = structuredClone(before.state);
    state.site.productIds = kind === "duplicate" ? ["p-tote","p-tote"] : ["p-ceramic"];
    const result = await request("PUT","/workspace",{state,expectedRevision:before.revision});
    expect.soft(result.status).toBe(422);
    expect.soft(await repo.getWorkspace(tenant.id)).toEqual(before);
    expect.soft(writeSnapshot(ctx)).toEqual(snapshot);
  }));

it("allows legacy PUT to retain a selected product that is demoted", () =>
  siteWritesFixture(async ({repo,tenant,request}) => {
    const before = await repo.getWorkspace(tenant.id);
    expect(before.state.site.productIds).toContain("p-tote");
    before.state.products.find(p => p.id === "p-tote")!.status = "review";
    const result = await request("PUT","/workspace",{state:before.state,expectedRevision:before.revision});
    expect(result.status).toBe(200);
    const after = await repo.getWorkspace(tenant.id);
    expect(after.revision).toBe(before.revision+1);
    expect(after.state.site.productIds).toContain("p-tote");
    expect(after.state.products.find(p => p.id === "p-tote")!.status).toBe("review");
  }));
