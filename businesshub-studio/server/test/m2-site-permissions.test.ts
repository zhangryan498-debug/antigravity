import type { AddressInfo } from "node:net";
import { expect, it } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";
import { siteProjection } from "../src/modules/workspace/permissions.js";

it("isolates every non-manager projection from shared and manager permissions", () => {
  const matrix = {
    viewer:["workspace:read"], reviewer:["workspace:read"], merchandiser:["workspace:read"],
    editor:["workspace:read","site:write","ai:generate","ai:accept"],
    operator:["workspace:read","site:write","site:list_manage","release:publish","ai:generate"],
  } as const;
  for (const role of Object.keys(matrix) as (keyof typeof matrix)[]) {
    expect(siteProjection(role,"site-default")?.permissions).toEqual(matrix[role]);
    expect(siteProjection(role,"other")).toBeUndefined();
    expect(siteProjection("viewer","other",role)?.permissions).toEqual(matrix[role]);
    expect(siteProjection("editor","site-default","viewer")?.permissions).toEqual(matrix.viewer);
  }
  for (const role of ["owner","admin"] as const) expect(siteProjection(role,"other","viewer")?.permissions).toHaveLength(16);
});

it("authorizes grants and preserves sibling tasks and runs on round-trip, omission and replay", async () => {
  const repo = new SqliteRepository();
  const {tenant,user} = await repo.registerUserWithTenant({email:"owner@example.invalid",password:"test-password",displayName:"Owner",tenantName:"Sites"});
  const member = await repo.upsertMemberRole({tenantId:tenant.id,email:"member@example.invalid",password:"test-password",role:"merchandiser"});
  const ownerToken = await repo.createSession(user.id,tenant.id);
  const token = await repo.createSession(member.userId,tenant.id);
  const server = createBusinessHubServer({repo,appEnv:"development"});
  await new Promise<void>(resolve => server.listen(0,"127.0.0.1",resolve));
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const root = "/api/v1/tenants/" + tenant.id;
  const call = (path:string, method="GET", body?:unknown, auth=token, headers:Record<string,string>={}) =>
    fetch(origin + path,{method,headers:{Authorization:"Bearer " + auth,"Content-Type":"application/json",...headers},body:JSON.stringify(body)});
  try {
    for (const id of ["visible","hidden"]) repo.db.prepare("INSERT INTO sites (tenant_id,id,slug,name,draft_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?)")
      .run(tenant.id,id,id,id,"{}","now","now");
    const grant = root + "/sites/visible/members/" + member.userId + "/role";
    expect((await call(grant)).status).toBe(403);
    expect((await call(grant.replace(member.userId,"foreign"),"GET",undefined,ownerToken)).status).toBe(404);
    expect((await call(grant.replace(member.userId,user.id),"PUT",{role:"viewer",expectedRevision:1},ownerToken)).status).toBe(422);
    expect((await call(grant,"PUT",{role:"owner",expectedRevision:1},ownerToken)).status).toBe(422);
    expect((await call(grant,"PUT",{role:"editor",expectedRevision:1},ownerToken)).status).toBe(200);
    expect(await (await call(grant,"GET",undefined,ownerToken)).json()).toMatchObject({binding:{role:"editor"},revision:2});
    expect((await (await call("/api/v1/auth/me")).json()).siteRoles.map((s:{siteId:string}) => s.siteId)).toEqual(["site-default","visible"]);
    expect((await call(root + "/suggestions/generate","POST",{target:{kind:"site",field:"headline"},provider:"mock"})).status).toBe(403);
    const base = await repo.getWorkspace(tenant.id);
    for (const id of ["visible","hidden"]) {
      base.state.tasks.push({id:"task-"+id,title:id,linkedSiteId:id,source:"fixture",state:"todo",priority:"normal"});
      base.state.runs.push({id:"run-"+id,title:id,taskIds:["task-"+id],workflowId:"stock",createdAt:"now",createdTasks:1});
    }
    await repo.saveWorkspace({tenantId:tenant.id,actorId:user.id,state:base.state,eventType:"fixture",traceId:"t"});
    const workspace = root + "/workspace";
    const projection = await (await call(workspace)).json();
    expect(JSON.stringify(projection)).not.toContain("hidden");
    const put = (state:unknown,revision:number,key?:string) => call(workspace,"PUT",{state,expectedRevision:revision},token,key ? {"Idempotency-Key":key} : {});
    expect((await put(projection.state,projection.revision,"echo")).status).toBe(200);
    const current = await repo.getWorkspace(tenant.id);
    for (const group of ["tasks","runs"] as const) {
      for (const mutation of ["edit","reassign","inject","hidden"]) {
        const state = structuredClone(projection.state);
        const row = state[group].find((r:{title:string}) => r.title === "visible");
        if (mutation === "edit") row.title = "changed";
        if (mutation === "reassign") {delete row.linkedSiteId; delete row.taskIds;}
        if (mutation === "inject") state[group].push({...row,id:"injected",linkedSiteId:"visible"});
        if (mutation === "hidden") state[group].push(current.state[group].find(r => r.title === "hidden"));
        expect((await put(state,current.revision)).status).toBe(403);
        expect(await repo.getWorkspace(tenant.id)).toEqual(current);
      }
    }
    const omitted = structuredClone(projection.state);
    for (const group of ["tasks","runs"]) omitted[group] = omitted[group].filter((r:{title:string}) => r.title !== "visible");
    expect((await put(omitted,current.revision)).status).toBe(200);
    const preserved = await repo.getWorkspace(tenant.id);
    expect(preserved.state).toEqual(current.state);
    expect((await call(grant,"DELETE",undefined,ownerToken,{"If-Match":'"2"'})).status).toBe(200);
    const replay = await put(projection.state,projection.revision,"echo");
    expect(await replay.text()).not.toMatch(/task-visible|run-visible|task-hidden|run-hidden/);
    expect(await repo.getWorkspace(tenant.id)).toEqual(preserved);
    expect((await repo.listAuditLogs(tenant.id)).filter(l => l.resourceType === "site")).toHaveLength(2);
    repo.db.prepare("UPDATE memberships SET status='inactive' WHERE user_id=?").run(member.userId);
    expect((await call("/api/v1/auth/me")).status).toBe(401);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await repo.close();
  }
});
