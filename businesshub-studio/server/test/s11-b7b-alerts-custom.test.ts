import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { get as rawGet } from "node:http";
import { customSpendAlertsResponseSchema } from "../src/contracts.js";
import { expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";

it("authorizes custom alert reads before validating any query and returns a private aggregate", async () => {
  const repo = new SqliteRepository();
  const server = createBusinessHubServer({ repo });
  try {
    const owner = await repo.registerUserWithTenant({ email: "owner-alerts@fixture.invalid", password: randomUUID(), displayName: "Owner", tenantName: "Alerts" });
    const foreign = await repo.registerUserWithTenant({ email: "foreign-alerts@fixture.invalid", password: randomUUID(), displayName: "Foreign", tenantName: "Other" });
    const member = await repo.upsertMemberRole({ tenantId: owner.tenant.id, email: "member-alerts@fixture.invalid", role: "viewer", password: randomUUID() });
    const ownerToken = await repo.createSession(owner.user.id, owner.tenant.id);
    const foreignToken = await repo.createSession(foreign.user.id, foreign.tenant.id);
    const memberToken = await repo.createSession(member.userId, owner.tenant.id);
    await repo.customAi({ tenantId: owner.tenant.id, userId: owner.user.id, action: { kind: "policy", enabled: true, ceilingMicros: 200, timezone: "UTC" } });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/tenants/${owner.tenant.id}/ai/custom-alerts`;
    const get = (suffix = "", token = "") => fetch(base + suffix, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    expect((await get("?userId=someone")).status).toBe(401);
    const denied = await get("?userId=someone", foreignToken);
    expect(denied.status).toBe(403);
    expect((await denied.json()).error.code).toBe("TENANT_ACCESS_DENIED");
    await repo.upsertMemberRole({ tenantId: owner.tenant.id, email: foreign.user.email, role: "admin" });
    expect((await get("", foreignToken)).status).toBe(200);
    repo.db.prepare("UPDATE memberships SET status='inactive' WHERE tenant_id=? AND user_id=?").run(owner.tenant.id, foreign.user.id);
    const inactive = await get("?x", foreignToken);
    expect(inactive.status).toBe(403);
    expect((await inactive.json()).error.code).toBe("TENANT_ACCESS_DENIED");
    const readAs = (userId: string) => repo.customAi({ tenantId: owner.tenant.id, userId, action: { kind: "alertsSummary" } });
    for (const id of [foreign.user.id, member.userId]) await expect(readAs(id)).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
    const forbidden = await get("?userId=someone", memberToken);
    expect(forbidden.status).toBe(403);
    expect((await forbidden.json()).error.code).toBe("PERMISSION_DENIED");
    // Preserve a literal trailing question mark on the wire.
    const getError = async (suffix: string, token: string) => {
      const url = new URL(base);
      const res = await new Promise<import("node:http").IncomingMessage>((resolve, reject) => {
        rawGet({ hostname: url.hostname, port: url.port, path: url.pathname + suffix, headers: { Authorization: `Bearer ${token}` } }, resolve)
          .on("error", reject);
      });
      let body = "";
      for await (const chunk of res.setEncoding("utf8")) body += chunk;
      return { status: res.statusCode, code: JSON.parse(body).error?.code };
    };
    for (const query of ["?", "?foo=1", "?userId=someone"]) {
      expect(await getError(query, ownerToken)).toEqual({ status: 422, code: "INVALID_AI_CONTEXT" });
    }
    const response = await get("", ownerToken);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("private");
    expect(response.headers.get("cache-control")).toContain("no-store");
    const body = await response.json();
    expect(body).toEqual({ enabled: true, ceilingMicros: 200, timezone: "UTC", localDay: new Date().toISOString().slice(0, 10), alerts: [] });

    await repo.upsertMemberRole({ tenantId: foreign.tenant.id, email: owner.user.email, role: "viewer" });
    const crossTenantOwnerToken = await repo.createSession(owner.user.id, foreign.tenant.id);
    repo.db.prepare("UPDATE memberships SET status='active' WHERE tenant_id=? AND user_id=?").run(owner.tenant.id, foreign.user.id);
    repo.db.prepare("UPDATE tenants SET status='inactive' WHERE id=?").run(owner.tenant.id);
    for (const [userId, token] of [[owner.user.id, crossTenantOwnerToken], [foreign.user.id, foreignToken]]) {
      await expect(readAs(userId)).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
      for (const suffix of ["", "?", "?foo=1"]) {
        expect.soft(await getError(suffix, token)).toEqual({ status: 403, code: "TENANT_ACCESS_DENIED" });
      }
    }
  } finally {
    await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    await repo.close();
  }
});

it.each([
  [true, 100], [false, 100], [true, null], [false, null],
] as const)("returns policy enabled=%s ceiling=%s without inventing alerts", async (enabled, ceilingMicros) => {
  const repo = new SqliteRepository();
  try {
    const { tenant, user } = await repo.registerUserWithTenant({ email: "policy-alerts@fixture.invalid", password: randomUUID(), displayName: "Owner", tenantName: "Alerts" });
    const actor = { tenantId: tenant.id, userId: user.id };
    await repo.customAi({ ...actor, action: { kind: "policy", enabled, ceilingMicros, timezone: "UTC" } });
    const action = { kind: "alertsSummary" } as const;
    const result = await repo.customAi({ ...actor, action });
    expect(result).toEqual({ enabled, ceilingMicros, timezone: "UTC", localDay: new Date().toISOString().slice(0, 10), alerts: [] });
  } finally { await repo.close(); }
});
it("filters recorded thresholds by exact current workspace spend and policy-local day", async () => {
  const repo = new SqliteRepository();
  try {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-02T05:59:59Z"));
    const { tenant, user } = await repo.registerUserWithTenant({ email: "summary@fixture.invalid", password: randomUUID(), displayName: "Owner", tenantName: "Alerts" });
    const actor = { tenantId: tenant.id, userId: user.id };
    const call = (action: Parameters<typeof repo.customAi>[0]["action"]) => repo.customAi({ ...actor, action });
    const changes = () => repo.db.prepare("SELECT total_changes() AS n").get()?.n;
    const read = async () => {
      const before = changes();
      const result = await call({ kind: "alertsSummary" });
      expect(changes()).toBe(before);
      return result;
    };
    expect(await read()).toEqual({ enabled: false, ceilingMicros: null, timezone: null, localDay: null, alerts: [] });
    const timezone = "America/Denver";
    const localDay = "2026-06-01";
    const policy = (ceilingMicros: number) => call({ kind: "policy", enabled: true, ceilingMicros, timezone });
    const unit = 10n ** 324n;
    const spend = (userId: string, units: bigint) => repo.db.prepare("INSERT OR REPLACE INTO custom_ai_daily_spend VALUES (?,?,?,?)")
      .run(tenant.id, userId, localDay, units.toString());
    const record = (threshold: number, total: number) => repo.db.prepare("INSERT INTO custom_ai_threshold_alerts VALUES (?,?,?,?)")
      .run(tenant.id, localDay, threshold, total);
    const item = (threshold: number, totalUsdMicros: number) => ({ localDay, threshold, totalUsdMicros });
    await policy(100);
    spend(user.id, 80n * unit);
    record(80, 80);
    expect((await read()).alerts).toEqual([item(80, 80)]);
    await policy(200);
    expect((await read()).alerts).toEqual([]);
    spend("second-user", 80n * unit - 1n);
    expect((await read()).alerts).toEqual([]);
    spend("second-user", 80n * unit);
    expect((await read()).alerts).toEqual([item(80, 160)]);
    spend("second-user", 805n * unit / 10n);
    expect((await read()).alerts).toEqual([item(80, 160.5)]);
    await policy(100);
    expect((await read()).alerts).toEqual([item(80, 160.5)]);
    await policy(200);
    spend("second-user", 120n * unit);
    record(100, 200);
    const summary = await read();
    expect(summary).toEqual({ enabled: true, ceilingMicros: 200, timezone, localDay, alerts: [item(80, 200), item(100, 200)] });
    expect(customSpendAlertsResponseSchema.safeParse({ ...summary, configRef: "private" }).success).toBe(false);
    expect(customSpendAlertsResponseSchema.safeParse({ ...summary, alerts: [{ ...item(80, 200), userId: user.id }] }).success).toBe(false);
    vi.setSystemTime(new Date("2026-06-02T06:00:00Z"));
    expect(await read()).toEqual({ enabled: true, ceilingMicros: 200, timezone, localDay: "2026-06-02", alerts: [] });
    expect(await call({ kind: "alerts" })).toEqual({ rows: [
      { local_day: localDay, threshold: 80, total_usd_micros: 80 },
      { local_day: localDay, threshold: 100, total_usd_micros: 200 },
    ] });
  } finally { vi.useRealTimers(); await repo.close(); }
});
