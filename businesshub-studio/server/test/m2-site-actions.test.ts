import type { AddressInfo } from "node:net";
import { expect, it } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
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
