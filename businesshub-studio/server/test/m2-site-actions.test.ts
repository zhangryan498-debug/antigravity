import type { AddressInfo } from "node:net";
import { expect, it } from "vitest";
import { createBusinessHubServer, executeServerAutomationRun } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";

it("protects read-only and hidden sibling readiness tasks in legacy workspace writes", async () => {
  const repo = new SqliteRepository();
  const { tenant, user } = await repo.registerUserWithTenant({email:"owner@example.invalid", password:"test-password", displayName:"Owner", tenantName:"Sites"});
  const member = await repo.upsertMemberRole({tenantId:tenant.id, email:"member@example.invalid", password:"test-password", role:"editor"});
  const token = await repo.createSession(member.userId, tenant.id);
  const server = createBusinessHubServer({repo, appEnv:"development"});
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    for (const id of ["visible", "hidden"]) repo.db.prepare("INSERT INTO sites (tenant_id,id,slug,name,draft_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?)").run(tenant.id,id,id,id,"{}","now","now");
    repo.db.prepare("INSERT INTO site_role_bindings (tenant_id,site_id,user_id,role,created_by,created_at,updated_at) VALUES (?,'visible',?,'viewer',?,'now','now')").run(tenant.id,member.userId,user.id);
    const seeded = await repo.getWorkspace(tenant.id);
    for (const id of ["visible", "hidden"]) seeded.state.tasks.push({id:"task-"+id,title:"readiness-"+id,linkedSiteId:id,source:"fixture",state:"todo",priority:"normal"});
    await repo.saveWorkspace({tenantId:tenant.id,actorId:user.id,state:seeded.state,eventType:"fixture",traceId:"fixture"});
    const storedTasks = () => {
      const row = repo.db.prepare("SELECT state_json FROM tenant_workspaces WHERE tenant_id=?").get(tenant.id) as {state_json:string};
      return JSON.parse(row.state_json).tasks.filter((task:{id:string}) => task.id.startsWith("task-"));
    };
    const original = JSON.stringify(storedTasks());
    const url = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/v1/tenants/" + tenant.id + "/workspace";
    const call = (method:string, body?:unknown) => fetch(url,{method,headers:{Authorization:"Bearer " + token,"Content-Type":"application/json"},body:body === undefined ? undefined : JSON.stringify(body)});
    const get = async () => {
      const response = await call("GET");
      expect(response.status).toBe(200);
      return response.json();
    };
    const initial = await get();
    expect(initial.state.tasks.map((task:{id:string}) => task.id)).toContain("task-visible");
    expect(JSON.stringify(initial)).not.toContain("task-hidden");
    const put = (state:unknown, revision:number) => call("PUT",{state,expectedRevision:revision});
    expect((await put(initial.state,initial.revision)).status).toBe(200);
    expect(JSON.stringify(storedTasks())).toBe(original);
    const current = await get();
    const omitted = structuredClone(current.state);
    omitted.tasks = omitted.tasks.filter((task:{id:string}) => task.id !== "task-visible");
    expect((await put(omitted,current.revision)).status).toBe(200);
    expect(JSON.stringify(storedTasks())).toBe(original);
    const after = await get();
    for (const change of ["edit", "reassign", "hidden-edit", "hidden-reassign"]) {
      const state = structuredClone(after.state);
      const task = state.tasks.find((row:{id:string}) => row.id === "task-visible");
      if (change === "edit") task.title = "changed";
      else if (change === "reassign") task.linkedSiteId = "site-default";
      else {
        const hidden = structuredClone(storedTasks().find((row:{id:string}) => row.id === "task-hidden"));
        if (change === "hidden-edit") hidden.title = "changed";
        else hidden.linkedSiteId = "site-default";
        state.tasks.push(hidden);
      }
      expect((await put(state,after.revision)).status).toBe(403);
      expect(JSON.stringify(storedTasks())).toBe(original);
    }
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await repo.close();
  }
});

it("restores a legacy release with assigned and unfeatured flags over HTTP", async () => {
  const repo = new SqliteRepository();
  const {tenant,user} = await repo.registerUserWithTenant({email:"legacy-release@example.invalid",password:"test-password",displayName:"Owner",tenantName:"Sites"});
  const token = await repo.createSession(user.id,tenant.id);
  const ws = await repo.getWorkspace(tenant.id);
  const site = {...ws.state.site,generated:true,productIds:["p-tote"]};
  const legacy = {id:"legacy",siteId:"legacy-site",version:1,createdAt:new Date().toISOString(),site,products:ws.state.products.filter(p => p.id === "p-tote")};
  repo.db.prepare("INSERT INTO sites (tenant_id,id,slug,name,draft_json,releases_json,created_at,updated_at) VALUES (?,'legacy-site','legacy-site','Legacy',?,?,'now','now')").run(tenant.id,JSON.stringify(site),JSON.stringify([legacy]));
  const server = createBusinessHubServer({repo,appEnv:"development"});
  await new Promise<void>(resolve => server.listen(0,"127.0.0.1",resolve));
  try {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant.id}/sites/legacy-site/releases/legacy/restore`;
    const response = await fetch(url,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify({expectedRevision:1})});
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.productFlags).toEqual([{productId:"p-tote",publicationState:"assigned",featured:false}]);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await repo.close();
  }
});

it("publishes and restores a sibling revision without changing default history or catalog", async () => {
  const repo = new SqliteRepository();
  try {
    const {tenant,user} = await repo.registerUserWithTenant({email:"release@example.invalid",password:"test-password",displayName:"Owner",tenantName:"Sites"});
    const ws = await repo.getWorkspace(tenant.id);
    const product = ws.state.products.find(p => p.status === "ready")!;
    const draft = {...ws.state.site,generated:true,productIds:[product.id]};
    repo.db.prepare("INSERT INTO sites (tenant_id,id,slug,name,draft_json,created_at,updated_at) VALUES (?,'a','a','A',?,'now','now')").run(tenant.id,JSON.stringify(draft));
    repo.db.prepare("INSERT INTO site_product_flags (tenant_id,site_id,product_id,publication_state,featured) VALUES (?,'a',?,'published',1)").run(tenant.id,product.id);
    const release = (revision:number,releaseId?:string,actorId=user.id) => repo.siteRegistry({tenantId:tenant.id,actorId,traceId:"test",action:{kind:"release",siteId:"a",revision,releaseId}});
    const member = await repo.upsertMemberRole({tenantId:tenant.id,email:"reader@example.invalid",password:"test-password",role:"viewer"});
    repo.db.prepare("INSERT INTO site_role_bindings (tenant_id,site_id,user_id,role,created_by,created_at,updated_at) VALUES (?,'a',?,'viewer',?,'now','now')").run(tenant.id,member.userId,user.id);
    await expect(release(1,undefined,member.userId)).rejects.toMatchObject({code:"PERMISSION_DENIED"});
    const first = await release(1);
    expect(first.siteRevision).toBe(2);
    const readHistory = () => JSON.parse(String((repo.db.prepare("SELECT releases_json FROM sites WHERE tenant_id=? AND id='a'").get(tenant.id))!.releases_json));
    const original = JSON.stringify(readHistory()[0]);
    const id = (first.release as {id:string}).id;
    await expect(release(1,id)).rejects.toBeInstanceOf(Error);
    repo.db.prepare("UPDATE sites SET draft_json=? WHERE tenant_id=? AND id='a'").run(JSON.stringify({...draft,headline:"prior draft"}),tenant.id);
    repo.db.prepare("UPDATE site_product_flags SET featured=0 WHERE tenant_id=? AND site_id='a'").run(tenant.id);
    const restored = await release(2,id);
    expect(restored.siteRevision).toBe(3);
    expect(restored.restoreBackup).toMatchObject({siteId:"a",site:{headline:"prior draft"},productFlags:[{featured:false}]});
    expect(restored.productFlags).toMatchObject([{featured:true,publicationState:"published"}]);
    expect(JSON.stringify(readHistory()[1])).toBe(original);
    expect(await repo.getWorkspace(tenant.id)).toEqual(ws);
  } finally { await repo.close(); }
});

it.each(["site-default", "sibling"])("publishes and restores complete selections over HTTP for %s", async siteId => {
  const repo = new SqliteRepository();
  const {tenant,user} = await repo.registerUserWithTenant({email:"http-release@example.invalid",password:"test-password",displayName:"Owner",tenantName:"Sites"});
  const token = await repo.createSession(user.id,tenant.id);
  const ws = await repo.getWorkspace(tenant.id);
  const draft = {...ws.state.site,generated:true,productIds:["p-candle","p-tote"]};
  ws.state.site = draft;
  await repo.saveWorkspace({tenantId:tenant.id,actorId:user.id,state:ws.state,eventType:"fixture",traceId:"fixture"});
  repo.db.prepare("INSERT INTO sites (tenant_id,id,slug,name,draft_json,created_at,updated_at) VALUES (?,'sibling','sibling','Sibling',?,'now','now')").run(tenant.id,JSON.stringify(draft));
  for (const id of ["site-default","sibling"]) {
    repo.db.prepare("DELETE FROM site_product_flags WHERE tenant_id=? AND site_id=?").run(tenant.id,id);
    repo.db.prepare("INSERT INTO site_product_flags (tenant_id,site_id,product_id,publication_state,featured) VALUES (?,?,'p-candle','excluded',1),(?,?,'p-tote','assigned',0)").run(tenant.id,id,tenant.id,id);
  }
  const server = createBusinessHubServer({repo,appEnv:"development"});
  await new Promise<void>(resolve => server.listen(0,"127.0.0.1",resolve));
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant.id}`;
    const call = async (method:string,path:string,body?:unknown) => {
      const response = await fetch(base+path,{method,headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:body === undefined ? undefined : JSON.stringify(body)});
      return {status:response.status,data:await response.json()};
    };
    const path = `/sites/${siteId}`;
    const other = siteId === "sibling" ? "site-default" : "sibling";
    const otherBytes = () => JSON.stringify([repo.db.prepare("SELECT * FROM sites WHERE tenant_id=? AND id=?").get(tenant.id,other),repo.db.prepare("SELECT * FROM site_product_flags WHERE tenant_id=? AND site_id=? ORDER BY product_id").all(tenant.id,other)]);
    await call("GET","/sites");
    const otherBefore = otherBytes();
    const initial = await call("GET",path);
    const publish = await call("POST",path+"/releases",{expectedRevision:initial.data.siteRevision});
    expect(publish.status).toBe(200);
    const historyRow = repo.db.prepare("SELECT releases_json FROM sites WHERE tenant_id=? AND id=?").get(tenant.id,siteId) as {releases_json:string};
    const publishedSnapshot = JSON.parse(historyRow.releases_json)[0];
    expect.soft(publishedSnapshot.site.productIds).toEqual(["p-tote"]);
    expect.soft(publishedSnapshot.products.map((p:{id:string}) => p.id)).toEqual(["p-tote"]);
    const releaseId = publish.data.release.id;
    const stale = await call("POST",path+`/releases/${releaseId}/restore`,{expectedRevision:initial.data.siteRevision});
    expect.soft(stale.status).toBe(409);
    expect.soft(stale.data.error.code).toBe("VERSION_CONFLICT");
    const current = await call("GET",path);
    const changed = await call("PATCH",path,{expectedRevision:current.data.siteRevision,draft:{...current.data.draft,headline:"changed",productIds:["p-tote"]},productFlags:[{productId:"p-tote",publicationState:"published",featured:true}]});
    expect(changed.status).toBe(200);
    const restored = await call("POST",path+`/releases/${releaseId}/restore`,{expectedRevision:changed.data.siteRevision});
    expect(restored.status).toBe(200);
    expect.soft(restored.data.draft.productIds).toEqual(["p-candle","p-tote"]);
    expect.soft(restored.data.productFlags).toEqual([{productId:"p-candle",publicationState:"excluded",featured:true},{productId:"p-tote",publicationState:"assigned",featured:false}]);
    expect.soft(restored.data.effectiveProductIds).toEqual(["p-tote"]);
    expect.soft(otherBytes()).toBe(otherBefore);
    const after = await repo.getWorkspace(tenant.id);
    const tampered = structuredClone(after.state);
    tampered.releases = [];
    if (after.state.releases.length) {
      const denied = await call("PUT","/workspace",{state:tampered,expectedRevision:after.revision});
      expect.soft(denied.status).toBe(403);
      expect.soft(denied.data.error.code).toBe("RELEASE_HISTORY_IMMUTABLE");
    }
    const row = repo.db.prepare("SELECT state_json FROM tenant_workspaces WHERE tenant_id=?").get(tenant.id) as {state_json:string};
    const catalog = JSON.parse(row.state_json);
    catalog.products.find((p:{id:string}) => p.id === "p-tote").status = "archived";
    repo.db.prepare("UPDATE tenant_workspaces SET state_json=? WHERE tenant_id=?").run(JSON.stringify(catalog),tenant.id);
    const snapshot = () => JSON.stringify(["tenant_workspaces","sites","site_product_flags","audit_logs","outbox_events"].map(table => repo.db.prepare(`SELECT * FROM ${table} WHERE tenant_id=? ORDER BY rowid`).all(tenant.id)));
    const beforeInvalid = snapshot();
    const invalid = await call("POST",path+`/releases/${releaseId}/restore`,{expectedRevision:restored.data.siteRevision});
    expect.soft(invalid.status).toBe(422);
    expect.soft(snapshot()).toBe(beforeInvalid);
    expect.soft(otherBytes()).toBe(otherBefore);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await repo.close();
  }
});

async function fixture() {
  const repo = new SqliteRepository();
  const {tenant,user} = await repo.registerUserWithTenant({
    email:"actions@example.invalid", password:"test-password", displayName:"Owner", tenantName:"Sites",
  });
  const token = await repo.createSession(user.id,tenant.id);
  const server = createBusinessHubServer({repo,appEnv:"development"});
  await new Promise<void>(resolve => server.listen(0,"127.0.0.1",resolve));
  const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/v1/tenants/" + tenant.id;
  const call = async (path:string, body:unknown, expected:number, auth=token) => {
    const response = await fetch(base+path,{method:"POST",headers:{Authorization:"Bearer "+auth,"Content-Type":"application/json"},body:JSON.stringify(body)});
    const result = await response.json();
    expect(response.status,JSON.stringify(result.error)).toBe(expected);
    return result;
  };
  const workspace = await repo.getWorkspace(tenant.id);
  const draft = {...workspace.state.site,generated:true,productIds:["p-tote"]};
  repo.db.prepare("INSERT INTO sites (tenant_id,id,slug,name,draft_json,created_at,updated_at) VALUES (?,'sibling','sibling','Sibling',?,'now','now')").run(tenant.id,JSON.stringify(draft));
  const generate = async (target:unknown) => (await call("/suggestions/generate",{provider:"mock",target},201)).suggestion;
  const close = async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await repo.close();
  };
  return {repo,tenant,user,call,generate,close,workspace,draft};
}

it("applies suggestion decisions to their stored site and rejects archived default decisions atomically",async () => {
  const {repo,tenant,call,generate,close} = await fixture();
  try {
    const target = {kind:"site",field:"headline"};
    const original = await repo.getWorkspace(tenant.id);
    const sibling = await generate({...target,siteId:"sibling"});
    expect((await repo.getSuggestion(tenant.id,sibling.id))?.siteId).toBe("sibling");
    const decide = (id:string,decision:string,status=200) => call("/suggestions/"+id+"/"+decision,{},status);
    await decide(sibling.id,"accept");
    expect((await repo.getWorkspace(tenant.id)).state.site).toEqual(original.state.site);
    const legacy = await generate(target);
    repo.db.prepare("UPDATE suggestions SET target_site_id=NULL WHERE id=?").run(legacy.id);
    await decide(legacy.id,"accept");
    expect((await repo.getWorkspace(tenant.id)).state.site.headline).toBe(legacy.content);
    await decide(sibling.id,"revoke");
    await decide(sibling.id,"accept",409);
    const newer = await generate({...target,siteId:"sibling"});
    await decide(newer.id,"accept");
    repo.db.prepare("UPDATE sites SET draft_json=json_set(draft_json,'$.headline','subsequent edit') WHERE tenant_id=? AND id='sibling'").run(tenant.id);
    expect((await decide(newer.id,"revoke",409)).error.code).toBe("REVOKE_CONFLICT");
    await decide(legacy.id,"revoke");
    expect((await repo.getWorkspace(tenant.id)).state.site).toEqual(original.state.site);

    const pending = await generate(target);
    const accepted = await generate(target);
    await decide(accepted.id,"accept");
    const ws = await repo.getWorkspace(tenant.id);
    await call("/sites/site-default/archive",{expectedRevision:ws.revision},200);
    for (const legacyRow of [false,true]) {
      if (legacyRow) repo.db.prepare("UPDATE suggestions SET target_site_id=NULL WHERE tenant_id=? AND id IN (?,?)").run(tenant.id,pending.id,accepted.id);
      const before = await repo.getWorkspace(tenant.id);
      for (const [id,decision] of [[pending.id,"accept"],[accepted.id,"revoke"]]) {
        const saved = await repo.getSuggestion(tenant.id,id);
        await decide(id,decision,403);
        expect(await repo.getSuggestion(tenant.id,id)).toEqual(saved);
        expect(await repo.getWorkspace(tenant.id)).toEqual(before);
      }
    }
  } finally { await close(); }
});

it("reconciles product demotion across both listed sites", async () => {
  const {repo,tenant,user,call,generate,close,workspace,draft} = await fixture();
  try {
    workspace.state.site = draft;
    await repo.saveWorkspace({tenantId:tenant.id,actorId:user.id,state:workspace.state,eventType:"fixture",traceId:"fixture"});
    for (const siteId of ["site-default","sibling"]) {
      const detail = await repo.siteRegistry({tenantId:tenant.id,actorId:user.id,traceId:"fixture",action:{kind:"detail",siteId}});
      await call("/sites/"+siteId+"/releases",{expectedRevision:detail.siteRevision},200);
    }
    const rows = () => repo.db.prepare("SELECT listing_state FROM sites WHERE tenant_id=? ORDER BY id").all(tenant.id).map(row => row.listing_state);
    expect(rows()).toEqual(["listed","listed"]);
    const suggestion = await generate({kind:"product",productId:"p-tote",field:"description"});
    await call("/suggestions/"+suggestion.id+"/accept",{},200);
    expect(rows()).toEqual(["delisted","delisted"]);
    expect((await repo.getWorkspace(tenant.id)).state.products.find(p => p.id === "p-tote")?.status).toBe("review");
  } finally { await close(); }
});

it("consolidates readiness aliases and counts recovery once while retaining sibling tasks", async () => {
  const {repo,tenant,user,call,close,workspace} = await fixture();
  try {
    const state = workspace.state;
    state.site.generated = false;
    state.site.productIds = ["p-tote"];
    for (const workflow of state.workflows) workflow.enabled = workflow.id === "readiness";
    state.tasks = ["readiness","readiness:site","listing:site:sibling"].map(key => ({
      id:key,title:key,dedupeKey:key,priority:"normal",state:"todo",source:"fixture",
      ...(key.startsWith("listing") ? {linkedSiteId:"sibling"} : {}),
    }));
    repo.db.prepare("UPDATE sites SET draft_json=? WHERE tenant_id=? AND id='sibling'").run(JSON.stringify(state.site),tenant.id);
    repo.db.prepare("INSERT INTO sites (tenant_id,id,slug,name,lifecycle_status,draft_json,created_at,updated_at) VALUES (?,'archived','archived','Archived','archived',?,'now','now')").run(tenant.id,JSON.stringify(state.site));
    const save = () => repo.saveWorkspace({tenantId:tenant.id,actorId:user.id,state,eventType:"fixture",traceId:"fixture"});
    await save();
    const run = () => executeServerAutomationRun({repo,tenantId:tenant.id,actorId:user.id,triggerSource:"scheduler"});
    const first = await run();
    expect(first.scannedCount).toBe(2);
    expect(first.autoResolvedTasks).toBe(0);
    const second = await run();
    expect(second.autoResolvedTasks).toBe(0);
    expect(second.state.tasks).toEqual(first.state.tasks);
    const aliases = second.state.tasks.filter(t => t.dedupeKey === "readiness:site:site-default");
    expect(aliases.filter(t => t.state !== "done")).toHaveLength(1);
    expect(aliases.every(t => !t.autoResolvedAt)).toBe(true);
    const siblingTasks = second.state.tasks.filter(t => t.linkedSiteId === "sibling");
    expect(siblingTasks.map(t => t.dedupeKey).sort()).toEqual(["listing:site:sibling","readiness:site:sibling"]);
    second.state.site.generated = true;
    await repo.saveWorkspace({tenantId:tenant.id,actorId:user.id,state:second.state,eventType:"fixture",traceId:"fixture"});
    const recovered = await run();
    expect(recovered.autoResolvedTasks).toBe(1);
    expect(recovered.state.tasks.filter(t => t.autoResolvedAt)).toHaveLength(1);
    expect(recovered.state.tasks.filter(t => t.linkedSiteId === "sibling")).toEqual(siblingTasks);
    const member = await repo.upsertMemberRole({tenantId:tenant.id,email:"manual@example.invalid",password:"test-password",role:"operator"});
    const token = await repo.createSession(member.userId,tenant.id);
    const manual = await call("/scheduler/run-now",{},200,token);
    expect(JSON.stringify(manual.workspace)).not.toContain("readiness:site:sibling");
    expect((await repo.getWorkspace(tenant.id)).state.tasks.filter(t => t.linkedSiteId === "sibling")).toEqual(siblingTasks);
  } finally { await close(); }
});

it("keeps default row, catalog and prior release bytes unchanged for sibling AI decisions", async () => {
  const repo = new SqliteRepository();
  const {tenant,user} = await repo.registerUserWithTenant({email:"isolation@example.invalid",password:"test-password",displayName:"Owner",tenantName:"Sites"});
  const token = await repo.createSession(user.id,tenant.id);
  const server = createBusinessHubServer({repo,appEnv:"development"});
  await new Promise<void>(resolve => server.listen(0,"127.0.0.1",resolve));
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant.id}`;
    const post = async (path:string,body:unknown,key?:string) => {
      const response = await fetch(base+path,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json",...(key ? {"Idempotency-Key":key} : {})},body:JSON.stringify(body)});
      return {status:response.status,data:await response.json()};
    };
    const created = await post("/sites",{name:"Site A"},"create-a");
    expect(created.status).toBe(201);
    const siteId = created.data.site.id;
    const stateRow = repo.db.prepare("SELECT state_json FROM tenant_workspaces WHERE tenant_id=?").get(tenant.id) as {state_json:string};
    const state = JSON.parse(stateRow.state_json);
    const release = {id:"prior-release",version:1,createdAt:new Date().toISOString(),site:structuredClone(state.site),products:[state.products[0]]};
    state.releases = [release];
    repo.db.prepare("UPDATE tenant_workspaces SET state_json=? WHERE tenant_id=?").run(JSON.stringify(state),tenant.id);
    repo.db.prepare("UPDATE sites SET releases_json=? WHERE tenant_id=? AND id='site-default'").run(JSON.stringify([release]),tenant.id);
    const snapshot = () => {
      const row = repo.db.prepare("SELECT * FROM sites WHERE tenant_id=? AND id='site-default'").get(tenant.id);
      const stateRow = repo.db.prepare("SELECT state_json FROM tenant_workspaces WHERE tenant_id=?").get(tenant.id) as {state_json:string};
      const state = JSON.parse(stateRow.state_json);
      return {row, catalog:JSON.stringify(state.products), releases:JSON.stringify(state.releases)};
    };
    const before = snapshot();
    expect(JSON.parse(before.releases)).toHaveLength(1);
    const generated = await post("/suggestions/generate",{provider:"mock",target:{kind:"site",siteId,field:"headline"}});
    expect(generated.status).toBe(201);
    expect.soft(snapshot()).toEqual(before);
    const accepted = await post(`/suggestions/${generated.data.suggestion.id}/accept`,{});
    expect(accepted.status).toBe(200);
    expect.soft(snapshot()).toEqual(before);
    const revoked = await post(`/suggestions/${generated.data.suggestion.id}/revoke`,{});
    expect(revoked.status).toBe(200);
    expect.soft(snapshot()).toEqual(before);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await repo.close();
  }
});

it("hides absent and inaccessible AI targets while denying visible read-only targets", async () => {
  const repo = new SqliteRepository();
  const {tenant,user} = await repo.registerUserWithTenant({email:"targets@example.invalid",password:"test-password",displayName:"Owner",tenantName:"Sites"});
  const editor = await repo.upsertMemberRole({tenantId:tenant.id,email:"hidden@example.invalid",password:"test-password",role:"editor"});
  const viewer = await repo.upsertMemberRole({tenantId:tenant.id,email:"viewer@example.invalid",password:"test-password",role:"viewer"});
  const ownerToken = await repo.createSession(user.id,tenant.id);
  const editorToken = await repo.createSession(editor.userId,tenant.id);
  const viewerToken = await repo.createSession(viewer.userId,tenant.id);
  const server = createBusinessHubServer({repo,appEnv:"development"});
  await new Promise<void>(resolve => server.listen(0,"127.0.0.1",resolve));
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${tenant.id}`;
    const post = async (path:string,body:unknown,token:string,key?:string) => {
      const response = await fetch(base+path,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json",...(key ? {"Idempotency-Key":key} : {})},body:JSON.stringify(body)});
      return {status:response.status,data:await response.json()};
    };
    const created = await post("/sites",{name:"Site A"},ownerToken,"create-a");
    expect(created.status).toBe(201);
    const siteId = created.data.site.id;
    repo.db.prepare("INSERT INTO site_role_bindings (tenant_id,site_id,user_id,role,created_by,created_at,updated_at) VALUES (?,?,?,'viewer',?,'now','now')").run(tenant.id,siteId,viewer.userId,user.id);
    const count = () => (repo.db.prepare("SELECT count(*) AS n FROM suggestions WHERE tenant_id=?").get(tenant.id) as {n:number}).n;
    const before = count();
    for (const [token,target,status,code] of [[editorToken,siteId,404,"SITE_NOT_FOUND"],[ownerToken,"absent-site",404,"SITE_NOT_FOUND"],[viewerToken,siteId,403,"PERMISSION_DENIED"]] as const) {
      const result = await post("/suggestions/generate",{provider:"mock",target:{kind:"site",siteId:target,field:"headline"}},token);
      expect.soft(result.status).toBe(status);
      expect.soft(result.data.error?.code).toBe(code);
      expect.soft(count()).toBe(before);
    }
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await repo.close();
  }
});
